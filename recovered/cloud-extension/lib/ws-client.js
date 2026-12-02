'use strict';

const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Zero-dependency RFC 6455 WebSocket client over Node http/https.
 * Supports Bearer auth headers, self-signed TLS override, binary/text frames, ping/pong, close.
 */
class ClientWebSocket {
	constructor(sock, head) {
		this.sock = sock;
		this.buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
		this.frags = [];
		this.fragOp = 2;
		this.closed = false;
		this.handlers = Object.create(null);

		try { sock.setNoDelay(true); } catch { }
		sock.on('data', (chunk) => {
			if (this.closed) return;
			this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
			this._parse();
		});
		sock.on('close', () => {
			if (this.closed) return;
			this.closed = true;
			this._emit('close');
		});
		sock.on('error', (err) => {
			this._emit('error', err);
		});
		if (this.buf.length) {
			setImmediate(() => this._parse());
		}
	}

	on(event, fn) {
		if (!this.handlers[event]) this.handlers[event] = [];
		this.handlers[event].push(fn);
		return this;
	}

	_emit(event, ...args) {
		const list = this.handlers[event];
		if (!list) return;
		for (const fn of list) {
			try { fn(...args); } catch { }
		}
	}

	_parse() {
		while (!this.closed) {
			const b = this.buf;
			if (b.length < 2) return;
			const fin = (b[0] & 0x80) !== 0;
			const op = b[0] & 0x0f;
			const masked = (b[1] & 0x80) !== 0;
			let len = b[1] & 0x7f;
			let off = 2;
			if (len === 126) {
				if (b.length < 4) return;
				len = b.readUInt16BE(2);
				off = 4;
			} else if (len === 127) {
				if (b.length < 10) return;
				const big = b.readBigUInt64BE(2);
				if (big > BigInt(64 * 1024 * 1024)) {
					this.close(1009, 'Frame too large');
					return;
				}
				len = Number(big);
				off = 10;
			}
			const maskLen = masked ? 4 : 0;
			if (b.length < off + maskLen + len) return;

			const payload = Buffer.allocUnsafe(len);
			b.copy(payload, 0, off + maskLen, off + maskLen + len);
			if (masked) {
				const m = b.subarray(off, off + 4);
				for (let i = 0; i < len; i++) payload[i] ^= m[i & 3];
			}
			this.buf = b.subarray(off + maskLen + len);

			if (op === 8) { this.close(); return; }
			if (op === 9) { this._sendFrame(10, payload); continue; }
			if (op === 10) { this._emit('pong', payload); continue; }
			if (op !== 0) this.fragOp = op;
			this.frags.push(payload);
			if (fin) {
				const full = this.frags.length === 1 ? this.frags[0] : Buffer.concat(this.frags);
				this.frags = [];
				this._emit('message', full, this.fragOp === 1);
			}
		}
	}

	_sendFrame(op, data) {
		if (this.closed || this.sock.destroyed) return false;
		const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
		const len = buf.length;
		const mask = crypto.randomBytes(4);
		let header;
		if (len < 126) {
			header = Buffer.allocUnsafe(6);
			header[0] = 0x80 | op;
			header[1] = 0x80 | len;
			mask.copy(header, 2);
		} else if (len < 65536) {
			header = Buffer.allocUnsafe(8);
			header[0] = 0x80 | op;
			header[1] = 0x80 | 126;
			header.writeUInt16BE(len, 2);
			mask.copy(header, 4);
		} else {
			header = Buffer.allocUnsafe(14);
			header[0] = 0x80 | op;
			header[1] = 0x80 | 127;
			header.writeBigUInt64BE(BigInt(len), 2);
			mask.copy(header, 10);
		}
		const masked = Buffer.allocUnsafe(len);
		const m0 = mask[0], m1 = mask[1], m2 = mask[2], m3 = mask[3];
		for (let i = 0; i < len; i++) {
			masked[i] = buf[i] ^ ((i & 3) === 0 ? m0 : (i & 3) === 1 ? m1 : (i & 3) === 2 ? m2 : m3);
		}
		return this.sock.write(Buffer.concat([header, masked]));
	}

	send(data) {
		if (typeof data === 'string') return this._sendFrame(1, Buffer.from(data, 'utf8'));
		return this._sendFrame(2, data);
	}

	ping(data = Buffer.alloc(0)) {
		return this._sendFrame(9, data);
	}

	close(code, reason) {
		if (this.closed) return;
		this.closed = true;
		try {
			if (code) {
				const rb = Buffer.from(String(reason || ''), 'utf8');
				const payload = Buffer.allocUnsafe(2 + rb.length);
				payload.writeUInt16BE(code, 0);
				rb.copy(payload, 2);
				this._sendFrame(8, payload);
			} else {
				this._sendFrame(8, Buffer.alloc(0));
			}
			this.sock.end();
			this.sock.destroy();
		} catch { }
		this._emit('close');
	}
}

function connectWebSocket(urlStr, { headers = {}, allowInsecureTls = false, timeoutMs = 15000 } = {}) {
	return new Promise((resolve, reject) => {
		const u = new URL(urlStr);
		const isTls = u.protocol === 'https:' || u.protocol === 'wss:';
		const mod = isTls ? https : http;
		const key = crypto.randomBytes(16).toString('base64');
		const expectedAccept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');

		let settled = false;
		const fail = (err) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(err);
		};

		const req = mod.request({
			hostname: u.hostname,
			port: u.port || (isTls ? 443 : 80),
			path: u.pathname + u.search,
			method: 'GET',
			headers: {
				Connection: 'Upgrade',
				Upgrade: 'websocket',
				'Sec-WebSocket-Key': key,
				'Sec-WebSocket-Version': '13',
				...headers
			},
			...(isTls ? { rejectUnauthorized: !allowInsecureTls } : {})
		});

		const timer = setTimeout(() => {
			try { req.destroy(); } catch { }
			fail(new Error('WebSocket upgrade timed out'));
		}, timeoutMs);
		timer.unref?.();

		req.on('upgrade', (res, sock, head) => {
			const accept = String(res.headers['sec-websocket-accept'] || '').trim();
			if (accept !== expectedAccept) {
				sock.destroy();
				return fail(new Error('Invalid Sec-WebSocket-Accept from server'));
			}
			if (settled) { sock.destroy(); return; }
			settled = true;
			clearTimeout(timer);
			resolve(new ClientWebSocket(sock, head));
		});

		req.on('response', (res) => {
			const chunks = [];
			res.on('data', (c) => chunks.push(c));
			res.on('end', () => {
				fail(new Error(`WebSocket upgrade failed: HTTP ${res.statusCode} ${Buffer.concat(chunks).toString('utf8').slice(0, 200)}`));
			});
		});

		req.on('error', fail);
		req.end();
	});
}

module.exports = { ClientWebSocket, connectWebSocket };

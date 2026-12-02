'use strict';

const crypto = require('node:crypto');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Minimal, dependency-free RFC 6455 WebSocket server connection.
 * Supports binary/text frames, fragmentation, ping/pong, close, and backpressure.
 */
class ServerWebSocket {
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
				const m0 = b[off], m1 = b[off + 1], m2 = b[off + 2], m3 = b[off + 3];
				for (let i = 0; i < len; i++) {
					payload[i] ^= (i & 3) === 0 ? m0 : (i & 3) === 1 ? m1 : (i & 3) === 2 ? m2 : m3;
				}
			}
			this.buf = b.subarray(off + maskLen + len);

			if (op === 8) {
				this.close();
				return;
			}
			if (op === 9) {
				this._sendFrame(10, payload);
				continue;
			}
			if (op === 10) {
				this._emit('pong', payload);
				continue;
			}
			if (op !== 0) {
				this.fragOp = op;
			}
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
		let header;
		if (len < 126) {
			header = Buffer.from([0x80 | op, len]);
		} else if (len < 65536) {
			header = Buffer.allocUnsafe(4);
			header[0] = 0x80 | op;
			header[1] = 126;
			header.writeUInt16BE(len, 2);
		} else {
			header = Buffer.allocUnsafe(10);
			header[0] = 0x80 | op;
			header[1] = 127;
			header.writeBigUInt64BE(BigInt(len), 2);
		}
		return this.sock.write(Buffer.concat([header, buf]));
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
				if (!this.sock.destroyed) {
					const header = Buffer.from([0x88, payload.length]);
					this.sock.write(Buffer.concat([header, payload]));
				}
			} else if (!this.sock.destroyed) {
				this.sock.write(Buffer.from([0x88, 0]));
			}
			this.sock.end();
			this.sock.destroy();
		} catch { }
		this._emit('close');
	}
}

function acceptWebSocket(req, sock, head) {
	const key = String(req.headers['sec-websocket-key'] || '').trim();
	if (!key) {
		sock.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
		return null;
	}
	const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
	sock.write(
		'HTTP/1.1 101 Switching Protocols\r\n' +
		'Upgrade: websocket\r\n' +
		'Connection: Upgrade\r\n' +
		`Sec-WebSocket-Accept: ${accept}\r\n` +
		'\r\n'
	);
	return new ServerWebSocket(sock, head);
}

module.exports = { ServerWebSocket, acceptWebSocket, WS_GUID };

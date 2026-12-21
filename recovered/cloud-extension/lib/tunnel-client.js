'use strict';

const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { connectWebSocket } = require('./ws-client.js');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * Minimal RFC 6455 server-side WebSocket frame codec for local loopback BrowserSocketFactory
 * connections (`skipWebSocketFrames=false` from Electron's renderer `new WebSocket(...)`).
 * Unmasks client frames into raw payload Buffers and wraps outgoing server chunks into
 * binary WebSocket frames (opcode 0x02 so Chromium delivers Blob to FileReader).
 */
class LocalLoopbackServerWs {
	constructor(sock, initialBuf) {
		this.sock = sock;
		this.buf = initialBuf && initialBuf.length ? Buffer.from(initialBuf) : Buffer.alloc(0);
		this.frags = [];
		this.fragOp = 2;
		this.closed = false;
		this.handlers = Object.create(null);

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
		sock.on('error', (err) => this._emit('error', err));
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
		for (const fn of this.handlers[event] || []) {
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
					this.close();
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

			if (op === 8) { this.close(); return; }
			if (op === 9) { this._sendFrame(10, payload); continue; }
			if (op === 10) continue;
			if (op !== 0) this.fragOp = op;
			this.frags.push(payload);
			if (fin) {
				const full = this.frags.length === 1 ? this.frags[0] : Buffer.concat(this.frags);
				this.frags = [];
				this._emit('message', full);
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

	sendBinary(data) {
		return this._sendFrame(2, data);
	}

	close() {
		if (this.closed) return;
		this.closed = true;
		try {
			if (!this.sock.destroyed) {
				this.sock.write(Buffer.from([0x88, 0]));
				this.sock.end();
			}
			this.sock.destroy();
		} catch { }
		this._emit('close');
	}
}

function isLoopbackHost(hostname) {
	const h = String(hostname || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
	return h === '127.0.0.1' || h === 'localhost' || h === '::1';
}

function isTransientTunnelError(err) {
	if (!err) return false;
	const code = String(err.code || '');
	if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EPIPE' || code === 'ECONNABORTED') return true;
	const msg = String(err.message || err);
	return /ECONNREFUSED|ECONNRESET|EPIPE|socket hang up| premature close/i.test(msg);
}

function cloudRequestOnce(serverUrl, reqPath, { method = 'GET', token = '', headers = {}, body = null, allowInsecureTls = false, timeoutMs = 45000 } = {}) {
	return new Promise((resolve, reject) => {
		const base = new URL(serverUrl);
		const fullUrl = new URL(reqPath.replace(/^\/+/, ''), base.href.endsWith('/') ? base.href : base.href + '/');
		const isTls = fullUrl.protocol === 'https:';
		const mod = isTls ? https : http;
		const reqHeaders = { 'Accept-Encoding': 'gzip', ...headers };
		if (token) reqHeaders.Authorization = `Bearer ${token}`;
		if (body !== null && body !== undefined) {
			const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
			if (!reqHeaders['Content-Length']) reqHeaders['Content-Length'] = buf.length;
			body = buf;
		}
		const effectiveTimeout = body && body.length > 1024 * 1024
			? Math.max(timeoutMs, 30000 + Math.ceil(body.length / (64 * 1024)) * 1000)
			: timeoutMs;
		const req = mod.request({
			hostname: fullUrl.hostname,
			port: fullUrl.port || (isTls ? 443 : 80),
			path: fullUrl.pathname + fullUrl.search,
			method,
			headers: reqHeaders,
			...(isTls ? { rejectUnauthorized: !allowInsecureTls } : {})
		}, (res) => {
			const chunks = [];
			res.on('data', (c) => chunks.push(c));
			res.on('end', () => {
				let rawBody = Buffer.concat(chunks);
				if ((res.headers['content-encoding'] || '').toLowerCase() === 'gzip' && rawBody.length > 0) {
					try { rawBody = zlib.gunzipSync(rawBody); } catch (e) { return reject(e); }
				}
				resolve({
					status: res.statusCode || 0,
					headers: res.headers,
					body: rawBody
				});
			});
		});
		const timer = setTimeout(() => {
			req.destroy(new Error(`Request timed out: ${method} ${reqPath}`));
		}, effectiveTimeout);
		timer.unref?.();
		req.on('close', () => clearTimeout(timer));
		req.on('error', reject);
		if (body !== null && body !== undefined) req.write(body);
		req.end();
	});
}

async function cloudRequest(serverUrl, reqPath, opts = {}) {
	let parsedHost = '';
	try { parsedHost = new URL(serverUrl).hostname; } catch { }
	const defaultRetries = isLoopbackHost(parsedHost) ? 5 : 1;
	const maxRetries = opts.retries !== undefined ? Math.max(0, Math.trunc(Number(opts.retries) || 0)) : defaultRetries;
	const retryDelays = [350, 700, 1200, 2000, 3000];
	let preparedBody = opts.body;
	if (preparedBody !== null && preparedBody !== undefined && !Buffer.isBuffer(preparedBody)) {
		preparedBody = Buffer.from(preparedBody);
	}
	let lastErr;
	for (let attempt = 0; attempt <= maxRetries; attempt++) {
		try {
			const activeUrl = attempt > 0 && typeof opts.resolveServerUrl === 'function'
				? (await opts.resolveServerUrl()) || serverUrl
				: serverUrl;
			return await cloudRequestOnce(activeUrl, reqPath, { ...opts, body: preparedBody });
		} catch (err) {
			lastErr = err;
			if (attempt >= maxRetries || !isTransientTunnelError(err)) throw err;
			const waitMs = retryDelays[Math.min(attempt, retryDelays.length - 1)];
			await new Promise((r) => setTimeout(r, waitMs));
		}
	}
	throw lastErr;
}

async function cloudJson(serverUrl, reqPath, opts = {}) {
	const headers = { ...(opts.headers || {}) };
	let body = opts.body;
	if (body && typeof body === 'object' && !Buffer.isBuffer(body)) {
		body = Buffer.from(JSON.stringify(body), 'utf8');
		headers['Content-Type'] = 'application/json';
		if (opts.gzip && body.length > 1024) {
			body = zlib.gzipSync(body);
			headers['Content-Encoding'] = 'gzip';
		}
	}
	const resp = await cloudRequest(serverUrl, reqPath, { ...opts, headers, body });
	let json = null;
	try { json = JSON.parse(resp.body.toString('utf8')); } catch { }
	if (resp.status < 200 || resp.status >= 300) {
		const err = new Error((json && json.error) || `HTTP ${resp.status}`);
		err.status = resp.status;
		err.data = json;
		throw err;
	}
	return json;
}

function parseRawHttpHead(headerText) {
	const lines = headerText.split('\r\n');
	const reqLine = lines[0] || '';
	const parts = reqLine.split(' ');
	const method = parts[0] || 'GET';
	const rawTarget = parts[1] || '/';
	const headers = Object.create(null);
	for (let i = 1; i < lines.length; i++) {
		const idx = lines[i].indexOf(':');
		if (idx <= 0) continue;
		const k = lines[i].slice(0, idx).trim().toLowerCase();
		const v = lines[i].slice(idx + 1).trim();
		headers[k] = v;
	}
	let pathname = rawTarget;
	let query = '';
	if (/^[a-z]+:\/\//i.test(rawTarget)) {
		try {
			const u = new URL(rawTarget);
			pathname = u.pathname;
			query = u.search ? u.search.slice(1) : '';
		} catch { }
	} else {
		const qIdx = rawTarget.indexOf('?');
		if (qIdx >= 0) {
			pathname = rawTarget.slice(0, qIdx);
			query = rawTarget.slice(qIdx + 1);
		}
	}
	return { method, rawTarget, pathname, query, headers };
}

/**
 * Local loopback TCP bridge (`127.0.0.1:0`) that forwards desktop AllDe's
 * VS Code Remote connections over authenticated HTTPS/WSS to the cloud server.
 */
function createLocalTunnelBridge({ serverUrl, resolveServerUrl = null, token, clientCommit, allowInsecureTls = false, log = () => {} }) {
	const sockets = new Set();
	let currentServerUrl = serverUrl;

	async function effectiveServerUrl(refresh = false) {
		if (refresh && typeof resolveServerUrl === 'function') {
			try {
				const fresh = await resolveServerUrl();
				if (fresh) currentServerUrl = fresh;
			} catch { }
		}
		return currentServerUrl;
	}

	function handleTcpSocket(sock) {
		sockets.add(sock);
		try { sock.setNoDelay(true); } catch { }
		sock.on('close', () => sockets.delete(sock));
		sock.on('error', () => { });

		let headBuf = Buffer.alloc(0);
		let handled = false;

		const onInitialData = (chunk) => {
			if (handled) return;
			headBuf = Buffer.concat([headBuf, chunk]);
			const idx = headBuf.indexOf('\r\n\r\n');
			if (idx === -1) {
				if (headBuf.length > 65536) sock.destroy();
				return;
			}
			handled = true;
			sock.removeListener('data', onInitialData);
			const headerText = headBuf.subarray(0, idx).toString('utf8');
			const rest = headBuf.subarray(idx + 4);
			const parsed = parseRawHttpHead(headerText);

			if ((parsed.headers.upgrade || '').toLowerCase() === 'websocket') {
				void bridgeWebSocketTunnel(sock, parsed, rest);
			} else {
				void bridgeHttpRequest(sock, parsed, rest);
			}
		};

		sock.on('data', onInitialData);
	}

	async function bridgeWebSocketTunnel(sock, parsed, initialRest) {
		const wsKey = parsed.headers['sec-websocket-key'] || '';
		const earlyChunks = initialRest && initialRest.length ? [initialRest] : [];
		const onEarlyData = (c) => earlyChunks.push(c);
		sock.on('data', onEarlyData);

		let ws;
		try {
			const retryWaits = [350, 800, 1500, 2500];
			let lastWsErr;
			for (let attempt = 0; attempt <= retryWaits.length; attempt++) {
				const base = new URL(await effectiveServerUrl(attempt > 0));
				const wsUrl = new URL('__oc_cloud/vscode-tunnel', base.href.endsWith('/') ? base.href : base.href + '/');
				wsUrl.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
				if (clientCommit) wsUrl.searchParams.set('clientCommit', clientCommit);
				wsUrl.searchParams.set('path', parsed.pathname);
				wsUrl.searchParams.set('query', parsed.query);
				try {
					ws = await connectWebSocket(wsUrl.href, {
						headers: token ? { Authorization: `Bearer ${token}` } : {},
						allowInsecureTls
					});
					lastWsErr = null;
					break;
				} catch (err) {
					lastWsErr = err;
					if (attempt >= retryWaits.length || !isTransientTunnelError(err) || sock.destroyed) {
						throw err;
					}
					await new Promise((r) => setTimeout(r, retryWaits[attempt]));
				}
			}
			if (lastWsErr) throw lastWsErr;
		} catch (err) {
			sock.removeListener('data', onEarlyData);
			log(`[cloud-tunnel] failed to open WSS tunnel: ${err.message}`);
			try { sock.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'); } catch { }
			return;
		}
		sock.removeListener('data', onEarlyData);

		if (sock.destroyed) {
			ws.close();
			return;
		}

		const accept = crypto.createHash('sha1').update(wsKey + WS_GUID).digest('base64');
		sock.write(
			'HTTP/1.1 101 Switching Protocols\r\n' +
			'Upgrade: websocket\r\n' +
			'Connection: Upgrade\r\n' +
			`Sec-WebSocket-Accept: ${accept}\r\n` +
			'\r\n'
		);

		const qp = new URLSearchParams(parsed.query || '');
		const skipFrames = qp.get('skipWebSocketFrames') === 'true';

		if (skipFrames) {
			for (const chunk of earlyChunks) {
				if (chunk.length && !ws.closed) ws.send(chunk);
			}
			sock.on('data', (chunk) => {
				if (!ws.closed) ws.send(chunk);
			});
			ws.on('message', (data) => {
				if (!sock.destroyed) sock.write(data);
			});
			sock.on('close', () => ws.close());
			sock.on('error', () => ws.close());
			ws.on('close', () => { try { sock.destroy(); } catch { } });
			ws.on('error', () => { try { sock.destroy(); } catch { } });
		} else {
			const initialBuf = earlyChunks.length ? Buffer.concat(earlyChunks) : Buffer.alloc(0);
			const localWs = new LocalLoopbackServerWs(sock, initialBuf);
			localWs.on('message', (payload) => {
				if (!ws.closed) ws.send(payload);
			});
			ws.on('message', (data) => {
				localWs.sendBinary(data);
			});
			localWs.on('close', () => ws.close());
			localWs.on('error', () => ws.close());
			ws.on('close', () => localWs.close());
			ws.on('error', () => localWs.close());
		}
	}

	async function bridgeHttpRequest(sock, parsed, initialRest) {
		try {
			const contentLen = Number(parsed.headers['content-length'] || 0);
			const bodyChunks = initialRest && initialRest.length ? [initialRest] : [];
			let received = initialRest ? initialRest.length : 0;
			if (contentLen > received) {
				await new Promise((resolve, reject) => {
					const onChunk = (c) => {
						bodyChunks.push(c);
						received += c.length;
						if (received >= contentLen) {
							sock.removeListener('data', onChunk);
							sock.removeListener('error', onErr);
							sock.removeListener('close', onClose);
							resolve();
						}
					};
					const onErr = (e) => { sock.removeListener('data', onChunk); sock.removeListener('close', onClose); reject(e); };
					const onClose = () => { sock.removeListener('data', onChunk); sock.removeListener('error', onErr); resolve(); };
					sock.on('data', onChunk);
					sock.once('error', onErr);
					sock.once('close', onClose);
				});
			}
			const fullReqBody = bodyChunks.length ? Buffer.concat(bodyChunks) : null;
			const outHeaders = { ...parsed.headers };
			delete outHeaders.host;
			delete outHeaders.connection;
			if (token) outHeaders.authorization = `Bearer ${token}`;
			outHeaders.connection = 'close';

			const retryWaits = [350, 800, 1500];
			let lastHttpErr = null;
			for (let attempt = 0; attempt <= retryWaits.length; attempt++) {
				if (sock.destroyed) return;
				const base = new URL(await effectiveServerUrl(attempt > 0));
				const sub = parsed.pathname.replace(/^\/+/, '');
				const target = new URL(`__oc_cloud/vscode-http/${sub}`, base.href.endsWith('/') ? base.href : base.href + '/');
				if (parsed.query) target.search = '?' + parsed.query;
				const isTls = target.protocol === 'https:';
				const mod = isTls ? https : http;
				try {
					const upstream = await new Promise((resolve, reject) => {
						const req = mod.request({
							hostname: target.hostname,
							port: target.port || (isTls ? 443 : 80),
							path: target.pathname + target.search,
							method: parsed.method,
							headers: outHeaders,
							...(isTls ? { rejectUnauthorized: !allowInsecureTls } : {})
						}, (res) => {
							const chunks = [];
							res.on('data', (c) => chunks.push(c));
							res.on('end', () => resolve({ res, body: Buffer.concat(chunks) }));
							res.on('error', reject);
						});
						req.on('error', reject);
						if (fullReqBody && fullReqBody.length) req.write(fullReqBody);
						req.end();
					});
					if (sock.destroyed) return;
					const { res, body } = upstream;
					let head = `HTTP/1.1 ${res.statusCode || 200} ${res.statusMessage || 'OK'}\r\n`;
					for (let i = 0; i < res.rawHeaders.length; i += 2) {
						const k = res.rawHeaders[i], v = res.rawHeaders[i + 1];
						if (/^transfer-encoding$/i.test(k) && /chunked/i.test(v)) continue;
						if (/^connection$/i.test(k)) continue;
						head += `${k}: ${v}\r\n`;
					}
					if (!/^content-length:/im.test(head)) head += `Content-Length: ${body.length}\r\n`;
					head += 'Connection: close\r\n\r\n';
					sock.write(head);
					sock.end(body);
					lastHttpErr = null;
					break;
				} catch (err) {
					lastHttpErr = err;
					if (attempt >= retryWaits.length || !isTransientTunnelError(err)) break;
					await new Promise((r) => setTimeout(r, retryWaits[attempt]));
				}
			}
			if (lastHttpErr) {
				log(`[cloud-tunnel] HTTP proxy error: ${lastHttpErr.message}`);
				try { sock.end('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n'); } catch { }
			}
		} catch (err) {
			log(`[cloud-tunnel] HTTP bridge error: ${err.message}`);
			try { sock.end('HTTP/1.1 500 Internal Server Error\r\nConnection: close\r\n\r\n'); } catch { }
		}
	}

	const server = net.createServer(handleTcpSocket);

	return {
		async start() {
			await new Promise((resolve, reject) => {
				server.once('error', reject);
				server.listen(0, '127.0.0.1', () => {
					server.removeListener('error', reject);
					resolve();
				});
			});
			const addr = server.address();
			return { host: '127.0.0.1', port: addr.port };
		},
		async close() {
			for (const s of sockets) {
				try { s.destroy(); } catch { }
			}
			sockets.clear();
			await new Promise((resolve) => server.close(() => resolve()));
		}
	};
}

module.exports = { cloudRequest, cloudJson, createLocalTunnelBridge };

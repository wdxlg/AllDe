'use strict';

const http = require('node:http');
const net = require('node:net');
const crypto = require('node:crypto');
const { acceptWebSocket } = require('./ws.cjs');

const ROOT_PREFIX_RE = /^\/[A-Za-z0-9_-]*-[0-9a-f]{40}(?=\/|$|\?)/;

function rewriteRootPath(rawPath, quality, serverCommit) {
	const prefix = `/${quality || 'stable'}-${serverCommit}`;
	if (ROOT_PREFIX_RE.test(rawPath)) {
		return rawPath.replace(ROOT_PREFIX_RE, prefix);
	}
	if (rawPath === '/' || rawPath === '') return prefix;
	return prefix + (rawPath.startsWith('/') ? rawPath : '/' + rawPath);
}

/**
 * In-place 40-byte commit & 20-byte auth token replacement in initial VS Code handshake packets.
 * Same exact byte length so VS Code PersistentProtocol frame lengths stay 100% intact.
 */
function patchHandshakeBuffer(buf, { clientCommit, serverCommit, serverToken }) {
	if (!Buffer.isBuffer(buf) || !buf.length) return buf;
	let out = null;
	const replaceSameLen = (fromStr, toStr) => {
		if (!fromStr || !toStr || fromStr === toStr) return;
		const from = Buffer.from(fromStr, 'utf8');
		const to = Buffer.from(toStr, 'utf8');
		if (from.length !== to.length) return;
		let pos = 0;
		const target = out || buf;
		while (true) {
			const idx = target.indexOf(from, pos);
			if (idx === -1) break;
			if (!out) out = Buffer.from(buf);
			to.copy(out, idx);
			pos = idx + to.length;
		}
	};
	if (serverCommit && serverCommit.length === 40) {
		if (clientCommit && clientCommit.length === 40) {
			replaceSameLen(`"commit":"${clientCommit}"`, `"commit":"${serverCommit}"`);
		}
		const commitKey = Buffer.from('"commit":"', 'utf8');
		const scanTarget = out || buf;
		let pos = 0;
		while (true) {
			const idx = scanTarget.indexOf(commitKey, pos);
			if (idx === -1 || idx + commitKey.length + 41 > scanTarget.length) break;
			if (scanTarget[idx + commitKey.length + 40] === 0x22) {
				const hexCand = scanTarget.subarray(idx + commitKey.length, idx + commitKey.length + 40).toString('ascii');
				if (/^[0-9a-f]{40}$/i.test(hexCand) && hexCand !== serverCommit) {
					if (!out) out = Buffer.from(buf);
					Buffer.from(serverCommit, 'utf8').copy(out, idx + commitKey.length);
				}
			}
			pos = idx + commitKey.length;
		}
	}
	if (serverToken && serverToken.length === 20) {
		replaceSameLen('"auth":"00000000000000000000"', `"auth":"${serverToken}"`);
		const authKey = Buffer.from('"auth":"', 'utf8');
		const scanTarget = out || buf;
		let pos = 0;
		while (true) {
			const idx = scanTarget.indexOf(authKey, pos);
			if (idx === -1 || idx + authKey.length + 21 > scanTarget.length) break;
			if (scanTarget[idx + authKey.length + 20] === 0x22) {
				const tokCand = scanTarget.subarray(idx + authKey.length, idx + authKey.length + 20).toString('ascii');
				if (/^[A-Za-z0-9]{20}$/.test(tokCand) && tokCand !== serverToken) {
					if (!out) out = Buffer.from(buf);
					Buffer.from(serverToken, 'utf8').copy(out, idx + authKey.length);
				}
			}
			pos = idx + authKey.length;
		}
	}
	return out || buf;
}

function createVscodeTunnel({ vscodeServer, log, overrideTargetPort }) {
	let activeTunnels = 0;
	const cleanups = new Set();

	function targetInfo() {
		const st = vscodeServer.status();
		return {
			port: overrideTargetPort || st.port,
			commit: st.commit,
			quality: st.quality || 'stable',
			token: vscodeServer.getServerToken()
		};
	}

	async function proxyHttp(req, res, subPath, queryString) {
		if (!overrideTargetPort) {
			const ok = await vscodeServer.waitForReady(30000);
			if (!ok) {
				res.writeHead(503, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Cloud VS Code Server is not ready yet' }));
				return;
			}
		}
		const info = targetInfo();
		let effectiveQs = queryString || '';
		if (effectiveQs && info.token) {
			const qp = new URLSearchParams(effectiveQs);
			if (qp.has('tkn')) {
				qp.set('tkn', info.token);
				effectiveQs = qp.toString();
			}
		}
		const targetPath = rewriteRootPath(subPath || '/', info.quality, info.commit) + (effectiveQs ? `?${effectiveQs}` : '');
		const headers = { ...req.headers };
		delete headers.authorization;
		delete headers['x-oc-cloud-token'];
		delete headers.host;
		headers.host = `127.0.0.1:${info.port}`;
		const existingCookie = headers.cookie ? headers.cookie + '; ' : '';
		headers.cookie = existingCookie + `vscode-tkn=${info.token}`;

		const proxyReq = http.request({
			host: '127.0.0.1',
			port: info.port,
			method: req.method,
			path: targetPath,
			headers
		}, (proxyRes) => {
			res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
			proxyRes.pipe(res);
		});
		proxyReq.on('error', (err) => {
			if (!res.headersSent) {
				res.writeHead(502, { 'Content-Type': 'application/json' });
				res.end(JSON.stringify({ error: 'Failed to reach cloud VS Code Server: ' + err.message }));
			}
		});
		req.pipe(proxyReq);
	}

	async function handleTunnelUpgrade(req, sock, head, urlObj) {
		if (!overrideTargetPort) {
			const ok = await vscodeServer.waitForReady(30000);
			if (!ok) {
				sock.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
				return;
			}
		}
		const ws = acceptWebSocket(req, sock, head);
		if (!ws) return;

		const info = targetInfo();
		const clientCommit = String(urlObj.searchParams.get('clientCommit') || '').trim();
		const origPath = String(urlObj.searchParams.get('path') || '/');
		const origQuery = String(urlObj.searchParams.get('query') || '');
		const qp = new URLSearchParams(origQuery);
		qp.set('skipWebSocketFrames', 'true');
		if (info.token) qp.set('tkn', info.token);

		const targetPath = rewriteRootPath(origPath, info.quality, info.commit) + '?' + qp.toString();
		const upstream = net.connect(info.port, '127.0.0.1');
		try { upstream.setNoDelay(true); } catch { }

		activeTunnels++;
		let closed = false;
		let handshakeDone = false;
		let upstreamHeaderBuf = Buffer.alloc(0);
		let pendingClientChunks = [];
		let clientPacketCount = 0;

		const cleanup = () => {
			if (closed) return;
			closed = true;
			cleanups.delete(cleanup);
			activeTunnels = Math.max(0, activeTunnels - 1);
			clearInterval(pingTimer);
			try { upstream.destroy(); } catch { }
			try { ws.close(); } catch { }
		};
		cleanups.add(cleanup);

		const pingTimer = setInterval(() => {
			if (!closed) ws.ping();
		}, 25000);
		pingTimer.unref?.();

		const wsKey = crypto.randomBytes(16).toString('base64');
		upstream.on('connect', () => {
			const lines = [
				`GET ${targetPath} HTTP/1.1`,
				`Host: 127.0.0.1:${info.port}`,
				'Connection: Upgrade',
				'Upgrade: websocket',
				`Sec-WebSocket-Key: ${wsKey}`,
				'Sec-WebSocket-Version: 13',
				`Cookie: vscode-tkn=${info.token}`
			];
			upstream.write(lines.join('\r\n') + '\r\n\r\n');
		});

		upstream.on('data', (chunk) => {
			if (closed) return;
			if (!handshakeDone) {
				upstreamHeaderBuf = Buffer.concat([upstreamHeaderBuf, chunk]);
				const idx = upstreamHeaderBuf.indexOf('\r\n\r\n');
				if (idx === -1) return;
				const headerText = upstreamHeaderBuf.subarray(0, idx).toString('utf8');
				if (!/^HTTP\/1\.1\s+101\b/i.test(headerText)) {
					log(`[vscode-tunnel] upstream rejected upgrade: ${headerText.split('\r\n')[0]}`);
					cleanup();
					return;
				}
				handshakeDone = true;
				const rest = upstreamHeaderBuf.subarray(idx + 4);
				upstreamHeaderBuf = Buffer.alloc(0);
				if (rest.length) ws.send(rest);
				for (const queued of pendingClientChunks) {
					upstream.write(queued);
				}
				pendingClientChunks = [];
				return;
			}
			ws.send(chunk);
		});

		ws.on('message', (data) => {
			if (closed) return;
			let buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
			clientPacketCount++;
			if (clientPacketCount <= 30) {
				buf = patchHandshakeBuffer(buf, {
					clientCommit,
					serverCommit: info.commit,
					serverToken: info.token
				});
			}
			if (!handshakeDone) {
				pendingClientChunks.push(buf);
			} else {
				upstream.write(buf);
			}
		});

		upstream.on('error', (err) => {
			log(`[vscode-tunnel] upstream error: ${err.message}`);
			clearInterval(pingTimer);
			cleanup();
		});
		upstream.on('close', () => {
			clearInterval(pingTimer);
			cleanup();
		});
		ws.on('close', () => {
			clearInterval(pingTimer);
			cleanup();
		});
		ws.on('error', () => {
			clearInterval(pingTimer);
			cleanup();
		});
	}

	return {
		proxyHttp,
		handleTunnelUpgrade,
		closeAll() {
			for (const fn of [...cleanups]) fn();
		},
		getActiveTunnelCount: () => activeTunnels
	};
}

module.exports = { rewriteRootPath, patchHandshakeBuffer, createVscodeTunnel };

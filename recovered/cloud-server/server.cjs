#!/usr/bin/env node
'use strict';

/**
 * AllDe Cloud Server
 *
 * Runs AllDe's Remote Extension Host (VS Code Server 1.136.1 + AllDe extension)
 * and the Real-Time Project Sync Gateway on any Linux / Windows / macOS cloud server.
 *
 * Local desktop AllDe connects natively over a single HTTPS/WSS port (with Bearer token),
 * offloading all heavy compute (AI loops, MCP, collaboration, builds, terminals) to the server
 * while keeping local files synchronized in real time.
 */

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const https = require('node:https');
const zlib = require('node:zlib');
const { loadConfig, createAuthGuard } = require('./lib/config.cjs');
const { createVscodeServerManager } = require('./lib/vscode-server.cjs');
const { createVscodeTunnel } = require('./lib/vscode-tunnel.cjs');
const { createSyncService } = require('./lib/sync-service.cjs');
const { createEnvSyncService } = require('./lib/env-sync.cjs');
const { createCloudTestStation } = require('./lib/test-station.cjs');

function readRequestBody(req, maxBytes) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let total = 0;
		req.on('data', (chunk) => {
			total += chunk.length;
			if (total > maxBytes) {
				const err = new Error('Payload too large');
				err.status = 413;
				reject(err);
				req.destroy();
				return;
			}
			chunks.push(chunk);
		});
		req.on('end', () => {
			let buf = Buffer.concat(chunks);
			if ((req.headers['content-encoding'] || '').toLowerCase() === 'gzip' && buf.length > 0) {
				try {
					buf = zlib.gunzipSync(buf, { maxOutputLength: maxBytes });
				} catch (e) {
					const err = new Error('Invalid gzip request body: ' + e.message);
					err.status = 400;
					return reject(err);
				}
			}
			resolve(buf);
		});
		req.on('error', reject);
	});
}

function sendJson(res, status, data, req = null) {
	let body = Buffer.from(JSON.stringify(data), 'utf8');
	const headers = {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store'
	};
	if (req && body.length >= 2048 && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) {
		body = zlib.gzipSync(body);
		headers['Content-Encoding'] = 'gzip';
	}
	headers['Content-Length'] = body.length;
	res.writeHead(status, headers);
	res.end(body);
}

function createCloudServer(options = {}) {
	const state = options.state || loadConfig(options.argv || [], options.env || process.env);
	const { cfg, home, logFile } = state;
	const startedAt = Date.now();

	const log = options.log || ((msg) => {
		const line = `${new Date().toISOString()} ${msg}`;
		if (!options.silent) console.log(line);
		try { fs.appendFileSync(logFile, line + '\n'); } catch { }
	});

	const auth = createAuthGuard(cfg.token);
	const vscodeServer = createVscodeServerManager({
		baseDir: state.baseDir,
		home,
		cfg,
		serverToken: state.serverToken,
		serverTokenFile: state.serverTokenFile,
		log
	});
	const tunnel = createVscodeTunnel({
		vscodeServer,
		log,
		overrideTargetPort: options.overrideVscodePort || 0
	});
	const sync = createSyncService({ home, cfg, log });
	const envSync = createEnvSyncService({ home, cfg, log, alldeHomeOverride: options.alldeHomeOverride || process.env.ALLDE_CLOUD_ALLDE_HOME || '' });
	const continuity = require('./lib/continuity.cjs').createContinuity(home);
	const testStation = createCloudTestStation({
		getToken: () => cfg.testStationToken,
		isEnabled: () => cfg.testStationEnabled !== false,
		dataDir: path.join(home, 'test-station'),
		log
	});
	let activeListenPort = cfg.port;
	let activeListenProto = 'http';
	const homeDiscoveryFile = path.join(home, 'test-station-discovery.json');
	const tmpDiscoveryFile = process.platform !== 'win32' ? '/tmp/allde-cloud-test-station.json' : '';

	function writeTestStationDiscovery(port, proto) {
		if (cfg.testStationEnabled === false || !cfg.testStationToken) return;
		const payload = JSON.stringify({
			schema: 1,
			protocol: 1,
			enabled: true,
			pid: process.pid,
			port,
			proto,
			token: cfg.testStationToken,
			baseUrl: `${proto}://127.0.0.1:${port}/lab/${cfg.testStationToken}/`,
			home,
			updated: Date.now()
		}, null, 2) + '\n';
		for (const f of [homeDiscoveryFile, tmpDiscoveryFile].filter(Boolean)) {
			try { fs.writeFileSync(f, payload, { mode: 0o600 }); } catch {}
		}
	}

	function removeTestStationDiscovery() {
		for (const f of [homeDiscoveryFile, tmpDiscoveryFile].filter(Boolean)) {
			try { fs.rmSync(f, { force: true }); } catch {}
		}
	}

	function telemetry() {
		const totalMem = os.totalmem();
		const freeMem = os.freemem();
		return {
			ok: true,
			service: 'allde-cloud-server',
			version: '1.0.0',
			platform: process.platform,
			arch: process.arch,
			hostname: os.hostname(),
			nodeVersion: process.version,
			uptimeSec: Math.round((Date.now() - startedAt) / 1000),
			cpus: os.cpus().length,
			loadAvg: os.loadavg(),
			memory: {
				totalBytes: totalMem,
				usedBytes: totalMem - freeMem,
				freeBytes: freeMem,
				usedPercent: Math.round(((totalMem - freeMem) / Math.max(1, totalMem)) * 100)
			},
			projectsRoot: cfg.projectsRoot,
			projectsCount: sync.listProjects().length,
			activeTunnels: tunnel.getActiveTunnelCount(),
			...continuity.status(),
			envSync: envSync.getStatus(),
			vscodeServer: vscodeServer.status(),
			testStation: {
				enabled: cfg.testStationEnabled !== false,
				localUrl: cfg.testStationEnabled !== false && cfg.testStationToken ? `${activeListenProto}://127.0.0.1:${activeListenPort}/lab/${cfg.testStationToken}/` : '',
				results: testStation.count()
			}
		};
	}

	async function handleRequest(req, res) {
		const urlObj = new URL(req.url || '/', 'http://localhost');
		const p = urlObj.pathname;

		// Public liveness probe (no secrets leaked)
		if (p === '/healthz' && req.method === 'GET') {
			return sendJson(res, 200, { ok: true, service: 'allde-cloud-server' });
		}

		// 内置 /lab/<令牌>/ 测试站（令牌本身鉴权，与桌面版 AllDe 完全一致，供同机 ArenaCloudServer 与远程评测直连）
		if (testStation.handle(req, res)) return;

		// All /__oc_cloud/* endpoints require Bearer token authentication
		const authResult = auth.check(req, urlObj);
		if (!authResult.ok) {
			return sendJson(res, authResult.status, { error: authResult.error });
		}

		try {
			if (p === '/__oc_cloud/health' && req.method === 'GET') {
				return sendJson(res, 200, telemetry());
			}
			if (p === '/__oc_cloud/vault' && (req.method === 'POST' || req.method === 'GET')) {
				const body = req.method === 'POST' ? JSON.parse((await readRequestBody(req, 150 * 1024 * 1024)).toString('utf8')) : null;
				return sendJson(res, 200, continuity.vault(body));
			}

			if (p === '/__oc_cloud/env/status' && req.method === 'GET') {
				return sendJson(res, 200, { ok: true, ...envSync.getStatus() });
			}
			if (p === '/__oc_cloud/env/pull' && req.method === 'GET') {
				return sendJson(res, 200, envSync.exportPull());
			}
			if (p === '/__oc_cloud/env/push' && req.method === 'POST') {
				const raw = await readRequestBody(req, 40 * 1024 * 1024);
				const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
				return sendJson(res, 200, envSync.applyPush(body));
			}

			if (p === '/__oc_cloud/session' && req.method === 'GET') {
				const st = vscodeServer.status();
				return sendJson(res, 200, {
					ok: true,
					platform: process.platform,
					arch: process.arch,
					serverCommit: st.commit,
					serverQuality: st.quality,
					serverVersion: st.version,
					connectionToken: vscodeServer.getServerToken(),
					vscodeReady: st.ready,
					projectsRoot: cfg.projectsRoot
				});
			}

			if (p === '/__oc_cloud/projects' && req.method === 'GET') {
				return sendJson(res, 200, { projects: sync.listProjects(), projectsRoot: cfg.projectsRoot });
			}

			if (p === '/__oc_cloud/projects/ensure' && req.method === 'POST') {
				const raw = await readRequestBody(req, 64 * 1024);
				const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
				const project = sync.ensureProject(body);
				return sendJson(res, 200, { ok: true, project });
			}

			if (p === '/__oc_cloud/sync/manifest' && req.method === 'GET') {
				const projectId = urlObj.searchParams.get('project') || '';
				const extraIgnore = (urlObj.searchParams.get('ignore') || '').split(',').map((s) => s.trim()).filter(Boolean);
				const respectGitignore = urlObj.searchParams.get('gitignore') !== '0';
				const manifest = sync.scanManifest(projectId, extraIgnore, { respectGitignore });
				return sendJson(res, 200, manifest, req);
			}

			if (p === '/__oc_cloud/sync/batch-push' && req.method === 'POST') {
				const projectId = urlObj.searchParams.get('project') || '';
				const raw = await readRequestBody(req, 64 * 1024 * 1024);
				const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
				const out = sync.applyBatchPush(projectId, body);
				return sendJson(res, 200, { ok: true, ...out }, req);
			}

			if (p === '/__oc_cloud/sync/batch-pull' && req.method === 'POST') {
				const projectId = urlObj.searchParams.get('project') || '';
				const raw = await readRequestBody(req, 4 * 1024 * 1024);
				const body = raw.length ? JSON.parse(raw.toString('utf8')) : {};
				const out = sync.readBatchFiles(projectId, body.paths, body.maxBatchBytes);
				return sendJson(res, 200, { ok: true, ...out }, req);
			}

			if (p === '/__oc_cloud/sync/file') {
				const projectId = urlObj.searchParams.get('project') || '';
				const relPath = urlObj.searchParams.get('path') || '';
				if (req.method === 'GET') {
					const file = sync.readFile(projectId, relPath);
					res.writeHead(200, {
						'Content-Type': 'application/octet-stream',
						'Content-Length': file.size,
						'X-File-Sha256': file.sha256,
						'X-File-Mtime': String(file.mtimeMs),
						'Cache-Control': 'no-store'
					});
					return res.end(file.data);
				}
				if (req.method === 'PUT') {
					const buf = await readRequestBody(req, cfg.maxFileBytes || (25 * 1024 * 1024));
					const expectedSha256 = req.headers['x-expected-sha256'];
					const clientId = String(req.headers['x-oc-client-id'] || '');
					const mtimeMs = req.headers['x-file-mtime'];
					const result = sync.writeFile(projectId, relPath, buf, { expectedSha256, clientId, mtimeMs });
					return sendJson(res, 200, { ok: true, ...result });
				}
				if (req.method === 'DELETE') {
					const expectedSha256 = req.headers['x-expected-sha256'];
					const clientId = String(req.headers['x-oc-client-id'] || '');
					const result = sync.deleteFile(projectId, relPath, { expectedSha256, clientId });
					return sendJson(res, 200, { ok: true, ...result });
				}
			}

			if (p === '/__oc_cloud/sync/events' && req.method === 'GET') {
				const projectId = urlObj.searchParams.get('project') || '';
				return sync.subscribeEvents(projectId, req, res);
			}

			if (p.startsWith('/__oc_cloud/vscode-http/')) {
				const subPath = '/' + p.slice('/__oc_cloud/vscode-http/'.length);
				const qs = urlObj.search ? urlObj.search.slice(1) : '';
				return await tunnel.proxyHttp(req, res, subPath, qs);
			}

			return sendJson(res, 404, { error: 'Not found' });
		} catch (err) {
			const status = Number(err && err.status) || 500;
			const payload = { error: err && err.message ? err.message : String(err) };
			if (err && err.current) payload.current = err.current;
			return sendJson(res, status, payload);
		}
	}

	function handleUpgrade(req, sock, head) {
		sock.on('error', () => { });
		const urlObj = new URL(req.url || '/', 'http://localhost');
		const authResult = auth.check(req, urlObj);
		if (!authResult.ok) {
			sock.end(`HTTP/1.1 ${authResult.status} Unauthorized\r\nConnection: close\r\n\r\n`);
			return;
		}
		if (urlObj.pathname === '/__oc_cloud/vscode-tunnel') {
			void tunnel.handleTunnelUpgrade(req, sock, head, urlObj);
			return;
		}
		sock.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
	}

	function tlsOptions() {
		const h = cfg.https || {};
		if (h.cert && h.key) return { cert: fs.readFileSync(h.cert), key: fs.readFileSync(h.key) };
		if (h.pfx) return { pfx: fs.readFileSync(h.pfx), passphrase: h.passphrase || '' };
		return null;
	}

	const tls = tlsOptions();
	const httpServer = tls ? https.createServer(tls, handleRequest) : http.createServer(handleRequest);
	httpServer.on('upgrade', handleUpgrade);

	async function start() {
		if (!cfg.disableVscodeServer) {
			void vscodeServer.start();
		}
		await new Promise((resolve, reject) => {
			httpServer.once('error', reject);
			httpServer.listen(cfg.port, cfg.host, () => {
				httpServer.removeListener('error', reject);
				resolve();
			});
		});
		const addr = httpServer.address();
		const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
		const proto = tls ? 'https' : 'http';
		activeListenPort = port;
		activeListenProto = proto;
		try { fs.writeFileSync(state.pidFile, String(process.pid)); } catch { }
		writeTestStationDiscovery(port, proto);
		log(`[cloud-server] listening on ${proto}://${cfg.host}:${port} (projects=${cfg.projectsRoot})`);
		if (cfg.testStationEnabled !== false && cfg.testStationToken) {
			log(`[cloud-server] test-station ready at ${proto}://127.0.0.1:${port}/lab/${cfg.testStationToken}/`);
		}
		return { port, host: cfg.host, proto, token: cfg.token, home };
	}

	async function stop() {
		testStation.stop();
		removeTestStationDiscovery();
		sync.stopAllWatchers();
		tunnel.closeAll();
		vscodeServer.stop();
		if (typeof httpServer.closeIdleConnections === 'function') httpServer.closeIdleConnections();
		if (typeof httpServer.closeAllConnections === 'function') httpServer.closeAllConnections();
		await new Promise((resolve) => httpServer.close(() => resolve()));
		try { fs.rmSync(state.pidFile, { force: true }); } catch { }
	}

	return {
		start,
		stop,
		server: httpServer,
		state,
		vscodeServer,
		sync,
		envSync,
		telemetry
	};
}

if (require.main === module) {
	const state = loadConfig(process.argv.slice(2), process.env);
	if (state.flags.has('print-token')) {
		console.log(state.cfg.token);
		process.exit(0);
	}
	if (state.flags.has('stop')) {
		const cp = require('node:child_process');
		const killPid = (pidFile) => {
			try {
				const pid = Number(fs.readFileSync(pidFile, 'utf8').trim());
				if (pid && Number.isInteger(pid) && pid > 0) {
					if (process.platform === 'win32') {
						cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true });
					} else {
						process.kill(pid, 'SIGTERM');
					}
					fs.rmSync(pidFile, { force: true });
					return pid;
				}
			} catch { }
			return 0;
		};
		killPid(path.join(state.home, 'vscode-server.pid'));
		const stoppedPid = killPid(state.pidFile);
		if (stoppedPid) {
			console.log(`Stopped AllDe Cloud Server (pid ${stoppedPid}).`);
		} else {
			console.log('AllDe Cloud Server is not running.');
		}
		process.exit(0);
	}

	const instance = createCloudServer({ state });
	instance.start().then((info) => {
		const displayHost = info.host === '0.0.0.0' || info.host === '::' ? os.hostname() : info.host;
		console.log('');
		console.log('============================================================');
		console.log(' AllDe Cloud Server is running');
		console.log(` URL:   ${info.proto}://${displayHost}:${info.port}`);
		console.log(` Token: ${info.token}`);
		console.log(` Home:  ${info.home}`);
		console.log('============================================================');
		console.log('');
	}).catch((err) => {
		console.error('[cloud-server] fatal start error:', err && err.message ? err.message : err);
		process.exit(1);
	});

	const shutdown = () => {
		instance.stop().finally(() => process.exit(0));
	};
	process.on('SIGINT', shutdown);
	process.on('SIGTERM', shutdown);
	process.on('SIGHUP', shutdown);
}

module.exports = { createCloudServer };

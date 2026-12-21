'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const cp = require('node:child_process');
const { readJsonSafe, writeJsonAtomic } = require('./config.cjs');

function isAlpineLinux() {
	try {
		return process.platform === 'linux' && fs.existsSync('/etc/alpine-release');
	} catch {
		return false;
	}
}

/**
 * Resolve official VS Code Server target slug for the current OS/arch.
 * Uses the `-web` flavor because it is a strict superset that supports both
 * native desktop Remote Extension Host connections AND browser access.
 */
function resolveServerTarget(platform = process.platform, arch = process.arch, alpine = isAlpineLinux()) {
	if (platform === 'linux') {
		if (alpine) {
			if (arch === 'arm64') {
				return { slug: 'server-alpine-arm64-web', fallbackSlug: 'server-linux-arm64-web', folder: 'vscode-server-linux-arm64-web', filename: 'vscode-server-linux-alpine-arm64-web.tar.gz', archive: 'tar.gz' };
			}
			return { slug: 'server-linux-alpine-web', fallbackSlug: 'server-linux-x64-web', folder: 'vscode-server-linux-x64-web', filename: 'vscode-server-linux-alpine-web.tar.gz', archive: 'tar.gz' };
		}
		if (arch === 'arm64') return { slug: 'server-linux-arm64-web', folder: 'vscode-server-linux-arm64-web', filename: 'vscode-server-linux-arm64-web.tar.gz', archive: 'tar.gz' };
		return { slug: 'server-linux-x64-web', folder: 'vscode-server-linux-x64-web', filename: 'vscode-server-linux-x64-web.tar.gz', archive: 'tar.gz' };
	}
	if (platform === 'win32') {
		if (arch === 'arm64') return { slug: 'server-win32-arm64-web', fallbackSlug: 'server-win32-x64-web', folder: 'vscode-server-win32-arm64-web', filename: 'vscode-server-win32-arm64-web.zip', archive: 'zip' };
		return { slug: 'server-win32-x64-web', folder: 'vscode-server-win32-x64-web', filename: 'vscode-server-win32-x64-web.zip', archive: 'zip' };
	}
	if (platform === 'darwin') {
		if (arch === 'arm64') return { slug: 'server-darwin-arm64-web', folder: 'vscode-server-darwin-arm64-web', filename: 'vscode-server-darwin-arm64-web.tar.gz', archive: 'tar.gz' };
		return { slug: 'server-darwin-x64-web', folder: 'vscode-server-darwin-x64-web', filename: 'vscode-server-darwin-x64-web.tar.gz', archive: 'tar.gz' };
	}
	throw new Error(`Unsupported platform for VS Code Server: ${platform}/${arch}`);
}

function findBundledAllDeExtension(baseDir) {
	const candidates = [
		path.join(baseDir, 'extensions', 'allde'),
		path.join(baseDir, '..', 'resources', 'app', 'extensions', 'allde'),
		path.join(baseDir, '..', '..', 'allde', 'resources', 'app', 'extensions', 'allde')
	];
	for (const dir of candidates) {
		if (fs.existsSync(path.join(dir, 'package.json'))) return path.resolve(dir);
	}
	return '';
}

const DEFAULT_ALLDE_PROPOSALS = [
	'defaultChatParticipant',
	'chatParticipantAdditions',
	'chatParticipantPrivate',
	'chatReferenceBinaryData',
	'chatPromptFiles',
	'chatProvider',
	'languageModelThinkingPart',
	'browser'
];

/**
 * Ensure the downloaded stock VS Code Server whitelists allde.allde's enabledApiProposals
 * inside serverDir/product.json so native Chat, custom model providers, and tools activate
 * with full desktop parity in the remote extension host.
 */
function patchServerProductProposals(serverDir, ocExtDir, log = () => {}) {
	const productFile = path.join(serverDir, 'product.json');
	if (!fs.existsSync(productFile)) {
		return { ok: false, count: 0, proposals: [] };
	}
	const product = readJsonSafe(productFile, null);
	if (!product || typeof product !== 'object') {
		return { ok: false, count: 0, proposals: [] };
	}
	let extPkg = null;
	if (ocExtDir) {
		extPkg = readJsonSafe(path.join(ocExtDir, 'package.json'), null);
	}
	const extId = extPkg && extPkg.publisher && extPkg.name
		? `${extPkg.publisher}.${extPkg.name}`
		: 'allde.allde';
	const desired = Array.isArray(extPkg && extPkg.enabledApiProposals) && extPkg.enabledApiProposals.length
		? extPkg.enabledApiProposals.filter((x) => typeof x === 'string' && x.trim())
		: DEFAULT_ALLDE_PROPOSALS;

	const map = product.extensionEnabledApiProposals && typeof product.extensionEnabledApiProposals === 'object'
		? { ...product.extensionEnabledApiProposals }
		: {};
	const prev = Array.isArray(map[extId]) ? map[extId] : [];
	const merged = [...new Set([...prev, ...desired])];
	const changed = merged.length !== prev.length || merged.some((p, i) => prev[i] !== p);
	if (changed) {
		map[extId] = merged;
		product.extensionEnabledApiProposals = map;
		writeJsonAtomic(productFile, product);
		log(`[vscode-server] enabled ${merged.length} proposed APIs for ${extId} in product.json`);
	}
	return { ok: true, count: merged.length, proposals: merged, changed };
}

/**
 * Official Microsoft VS Code Server bundles proprietary `node_modules/vsda` handshake validation,
 * whereas AllDe Desktop is a Code-OSS build without `vsda`. Neutralizing `vsda` in the server
 * makes `AbstractSignService` fall back cleanly to standard Code-OSS token validation (`id: ""`).
 */
function disableServerVsda(serverDir, log = () => {}) {
	let disabled = false;
	for (const rel of [['node_modules', 'vsda'], ['node_modules.asar.unpacked', 'vsda']]) {
		const target = path.join(serverDir, ...rel);
		if (!fs.existsSync(target)) continue;
		const backup = target + '.oss-disabled';
		try {
			if (fs.existsSync(backup)) {
				fs.rmSync(target, { recursive: true, force: true });
			} else {
				fs.renameSync(target, backup);
			}
			disabled = true;
			log(`[vscode-server] neutralized ${rel.join('/')} for AllDe Code-OSS client compatibility`);
		} catch (e) {
			log(`[vscode-server] warning: could not neutralize ${target}: ${e.message}`);
		}
	}
	return disabled;
}

function linkExtension(srcDir, extDir) {
	const pkg = readJsonSafe(path.join(srcDir, 'package.json'), null);
	if (!pkg || !pkg.publisher || !pkg.name || !pkg.version) return false;
	const id = `${pkg.publisher}.${pkg.name}`.toLowerCase();
	const targetName = `${pkg.publisher}.${pkg.name}-${pkg.version}`;
	fs.mkdirSync(extDir, { recursive: true });
	for (const entry of fs.readdirSync(extDir)) {
		if (entry.toLowerCase().startsWith(id + '-') && entry !== targetName) {
			const full = path.join(extDir, entry);
			try { fs.rmSync(full, { recursive: true, force: true }); } catch { try { fs.unlinkSync(full); } catch { } }
		}
	}
	const linkPath = path.join(extDir, targetName);
	if (fs.existsSync(linkPath)) return false;
	try {
		fs.symlinkSync(srcDir, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
		return true;
	} catch {
		fs.cpSync(srcDir, linkPath, { recursive: true });
		return true;
	}
}

function createVscodeServerManager({ baseDir, home, cfg, serverToken, serverTokenFile, log }) {
	const target = resolveServerTarget();
	const serverDir = path.resolve(cfg.vscodeServerDir || path.join(home, 'server', target.folder));
	const extDir = path.join(home, 'server-ext');
	const serverDataDir = path.join(home, 'server-data');
	const pidFile = path.join(home, 'vscode-server.pid');
	const serverLogFile = path.join(home, 'vscode-server.log');
	const port = cfg.port > 0 ? cfg.port + 1 : 0;

	let child = null;
	let actualPort = port;
	let stopping = false;
	let ready = false;
	let phase = cfg.disableVscodeServer ? 'disabled' : 'idle';
	let downloadPct = 0;
	let downloadedBytes = 0;
	let totalBytes = 0;
	let alldeLinked = false;
	let proposedApiReady = false;
	let proposedApiCount = 0;
	let lastError = '';
	let restarts = [];
	let readyWaiters = [];

	function resolveReady(val) {
		ready = val;
		const list = readyWaiters;
		readyWaiters = [];
		for (const r of list) r(val);
	}

	function waitForReady(timeoutMs = 30000) {
		if (ready) return Promise.resolve(true);
		if (cfg.disableVscodeServer) return Promise.resolve(false);
		return new Promise((resolve) => {
			let settled = false;
			const timer = setTimeout(() => {
				if (!settled) { settled = true; resolve(false); }
			}, timeoutMs);
			timer.unref?.();
			readyWaiters.push((v) => {
				if (!settled) { settled = true; clearTimeout(timer); resolve(v); }
			});
		});
	}

	function serverProduct() {
		return readJsonSafe(path.join(serverDir, 'product.json'), {});
	}

	function linkBundledExtensions() {
		disableServerVsda(serverDir, log);
		fs.mkdirSync(extDir, { recursive: true });
		const ocExt = findBundledAllDeExtension(baseDir);
		if (ocExt) {
			try {
				linkExtension(ocExt, extDir);
				alldeLinked = true;
				log(`[vscode-server] linked AllDe extension from ${ocExt}`);
			} catch (e) {
				alldeLinked = false;
				log(`[vscode-server] failed to link AllDe extension: ${e.message}`);
			}
			try {
				const patched = patchServerProductProposals(serverDir, ocExt, log);
				proposedApiReady = !!patched.ok;
				proposedApiCount = patched.count || 0;
			} catch (e) {
				proposedApiReady = false;
				log(`[vscode-server] failed to patch proposed APIs in product.json: ${e.message}`);
			}
		} else {
			alldeLinked = false;
			proposedApiReady = false;
			log('[vscode-server] warning: bundled AllDe extension not found; remote will start without allde extension');
		}
	}

	async function downloadFirstAvailableToFile(urls, destFile) {
		const errs = [];
		for (const url of urls) {
			downloadedBytes = 0;
			totalBytes = 0;
			downloadPct = 0;
			const ctrl = new AbortController();
			let stallTimer = null;
			const armStall = (ms) => {
				if (stallTimer) clearTimeout(stallTimer);
				stallTimer = setTimeout(() => ctrl.abort(new Error('download stalled')), ms);
				stallTimer.unref?.();
			};
			try {
				log(`[vscode-server] downloading from ${url}`);
				armStall(45000);
				const resp = await fetch(url, { redirect: 'follow', signal: ctrl.signal });
				if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
				totalBytes = Number(resp.headers.get('content-length') || 0) || 0;
				const tmpFile = `${destFile}.part`;
				try { fs.rmSync(tmpFile, { force: true }); } catch { }
				const out = fs.createWriteStream(tmpFile);
				try {
					if (resp.body && typeof resp.body.getReader === 'function') {
						const reader = resp.body.getReader();
						while (true) {
							armStall(45000);
							const { done, value } = await reader.read();
							if (done) break;
							const chunk = Buffer.from(value);
							downloadedBytes += chunk.length;
							if (totalBytes > 0) downloadPct = Math.min(99, Math.round((downloadedBytes / totalBytes) * 100));
							if (!out.write(chunk)) {
								await new Promise((resolve, reject) => {
									out.once('drain', resolve);
									out.once('error', reject);
								});
							}
						}
					} else {
						const buf = Buffer.from(await resp.arrayBuffer());
						downloadedBytes = buf.length;
						out.write(buf);
					}
					await new Promise((resolve, reject) => {
						out.on('error', reject);
						out.end(resolve);
					});
				} catch (streamErr) {
					try { out.destroy(); } catch { }
					try { fs.rmSync(tmpFile, { force: true }); } catch { }
					throw streamErr;
				}
				const stat = fs.statSync(tmpFile);
				if (stat.size < 1024 * 1024) {
					try { fs.rmSync(tmpFile, { force: true }); } catch { }
					throw new Error(`Truncated archive (${stat.size} bytes)`);
				}
				downloadPct = 100;
				fs.renameSync(tmpFile, destFile);
				return stat.size;
			} catch (err) {
				errs.push(`${url} -> ${err && err.message ? err.message : err}`);
			} finally {
				if (stallTimer) clearTimeout(stallTimer);
			}
		}
		throw new Error(`Failed to download VS Code Server (${errs.join('; ')})`);
	}

	function extractArchiveToDir(archiveFile, extractStage) {
		fs.mkdirSync(extractStage, { recursive: true });
		if (target.archive === 'tar.gz') {
			cp.execFileSync('tar', ['-xzf', archiveFile, '-C', extractStage], { windowsHide: true });
			return;
		}
		try {
			cp.execFileSync('tar', ['-xf', archiveFile, '-C', extractStage], { windowsHide: true });
		} catch (tarErr) {
			if (process.platform === 'win32') {
				cp.execFileSync('powershell.exe', [
					'-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
					'-Command', `Expand-Archive -LiteralPath '${archiveFile.replace(/'/g, "''")}' -DestinationPath '${extractStage.replace(/'/g, "''")}' -Force`
				], { windowsHide: true });
			} else {
				throw tarErr;
			}
		}
	}

	async function ensureInstalled() {
		if (cfg.disableVscodeServer) return false;
		if (fs.existsSync(path.join(serverDir, 'out', 'server-main.js'))) return true;
		if (cfg.vscodeServerDir || !cfg.autoDownloadServer) {
			lastError = `VS Code Server not found at ${serverDir}`;
			log(`[vscode-server] ${lastError}`);
			return false;
		}
		const commit = cfg.vscodeServerCommit;
		const preferCnCdn = /^(CST|Asia\/Shanghai|Asia\/Chongqing|Asia\/Beijing)$/i.test(String(process.env.TZ || '').trim());
		const cnMirror = target.filename ? [`https://vscode.cdn.azure.cn/stable/${commit}/${target.filename}`] : [];
		const candidateUrls = [
			...(preferCnCdn ? cnMirror : []),
			`https://update.code.visualstudio.com/commit:${commit}/${target.slug}/stable`,
			...(target.filename ? [`https://vscode.download.prss.microsoft.com/dbazure/download/stable/${commit}/${target.filename}`] : []),
			...(!preferCnCdn ? cnMirror : []),
			...(target.fallbackSlug ? [`https://update.code.visualstudio.com/commit:${commit}/${target.fallbackSlug}/stable`] : [])
		];
		const parentDir = path.dirname(serverDir);
		fs.mkdirSync(parentDir, { recursive: true });
		const archiveFile = path.join(parentDir, `download-${commit.slice(0, 8)}-${process.pid}.${target.archive}`);
		const extractStage = path.join(parentDir, `.extract-${commit.slice(0, 8)}-${process.pid}`);
		fs.rmSync(extractStage, { recursive: true, force: true });
		phase = 'downloading';
		await downloadFirstAvailableToFile(candidateUrls, archiveFile);
		try {
			phase = 'extracting';
			extractArchiveToDir(archiveFile, extractStage);
			let extractedRoot = extractStage;
			if (!fs.existsSync(path.join(extractedRoot, 'out', 'server-main.js'))) {
				const entries = fs.readdirSync(extractStage, { withFileTypes: true }).filter((e) => e.isDirectory());
				for (const d of entries) {
					const sub = path.join(extractStage, d.name);
					if (fs.existsSync(path.join(sub, 'out', 'server-main.js'))) {
						extractedRoot = sub;
						break;
					}
				}
			}
			if (!fs.existsSync(path.join(extractedRoot, 'out', 'server-main.js'))) {
				lastError = `Extracted VS Code Server missing out/server-main.js in ${extractStage}`;
				throw new Error(lastError);
			}
			fs.rmSync(serverDir, { recursive: true, force: true });
			try {
				fs.renameSync(extractedRoot, serverDir);
			} catch {
				fs.cpSync(extractedRoot, serverDir, { recursive: true });
			}
		} finally {
			try { fs.rmSync(archiveFile, { force: true }); } catch { }
			try { fs.rmSync(extractStage, { recursive: true, force: true }); } catch { }
		}
		const ok = fs.existsSync(path.join(serverDir, 'out', 'server-main.js'));
		if (!ok) {
			lastError = `Extracted VS Code Server missing out/server-main.js in ${serverDir}`;
			throw new Error(lastError);
		}
		const sp = serverProduct();
		log(`[vscode-server] installed ${sp.version || '?'} (${String(sp.commit || '').slice(0, 8)}) at ${serverDir}`);
		return true;
	}

	function pickFreePort() {
		return new Promise((resolve, reject) => {
			const s = net.createServer();
			s.unref();
			s.on('error', reject);
			s.listen(0, '127.0.0.1', () => {
				const p = s.address().port;
				s.close(() => resolve(p));
			});
		});
	}

	function isPortAvailable(p) {
		if (!p || p <= 0) return Promise.resolve(false);
		return new Promise((resolve) => {
			const s = net.createServer();
			s.unref();
			s.once('error', () => resolve(false));
			s.listen(p, '127.0.0.1', () => {
				s.close(() => resolve(true));
			});
		});
	}

	async function cleanupStaleServerPid() {
		try {
			if (!fs.existsSync(pidFile)) return;
			const oldPid = Number(fs.readFileSync(pidFile, 'utf8').trim());
			fs.rmSync(pidFile, { force: true });
			if (!oldPid || !Number.isInteger(oldPid) || oldPid <= 0 || oldPid === process.pid) return;
			try {
				if (process.platform === 'win32') {
					cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(oldPid)], { stdio: 'ignore', windowsHide: true });
				} else {
					process.kill(oldPid, 'SIGTERM');
					for (let i = 0; i < 12; i++) {
						try { process.kill(oldPid, 0); } catch { break; }
						await new Promise((r) => setTimeout(r, 100));
					}
				}
			} catch { }
		} catch { }
	}

	function probeListening(me) {
		const started = Date.now();
		const tick = () => {
			if (child !== me || stopping) return;
			const sock = net.connect(actualPort, '127.0.0.1');
			sock.once('connect', () => {
				sock.destroy();
				phase = 'ready';
				log(`[vscode-server] listening on 127.0.0.1:${actualPort} (${Date.now() - started} ms)`);
				resolveReady(true);
			});
			sock.once('error', () => {
				sock.destroy();
				if (Date.now() - started > 60000) {
					lastError = 'Timed out waiting for VS Code Server to listen';
					phase = 'error';
					resolveReady(false);
					return;
				}
				const t = setTimeout(tick, 100);
				t.unref?.();
			});
		};
		tick();
	}

	async function start() {
		if (cfg.disableVscodeServer) {
			phase = 'disabled';
			log('[vscode-server] disabled by configuration');
			return;
		}
		try {
			const installed = await ensureInstalled();
			if (!installed) {
				phase = 'error';
				return;
			}
		} catch (e) {
			lastError = e.message || String(e);
			phase = 'error';
			log(`[vscode-server] setup error: ${lastError}`);
			return;
		}
		phase = 'starting';
		linkBundledExtensions();
		await cleanupStaleServerPid();
		actualPort = (port && await isPortAvailable(port)) ? port : await pickFreePort();
		fs.mkdirSync(serverDataDir, { recursive: true });

		const env = { ...process.env };
		for (const k of Object.keys(env)) {
			if (/^(VSCODE_|ELECTRON_RUN_AS_NODE)/.test(k)) delete env[k];
		}
		env.ALLDE_CLOUD_SERVER = '1';
		env.ALLDE_DATA_ROOT = env.ALLDE_DATA_ROOT || path.join(home, 'allde-data');
		fs.mkdirSync(env.ALLDE_DATA_ROOT, { recursive: true });

		const bundledNode = fs.existsSync(path.join(serverDir, 'node.exe'))
			? path.join(serverDir, 'node.exe')
			: fs.existsSync(path.join(serverDir, 'node'))
				? path.join(serverDir, 'node')
				: process.execPath;

		const extraPathDirs = [
			path.join(baseDir, 'node-runtime', 'bin'),
			path.join(baseDir, 'node-runtime'),
			path.dirname(process.execPath),
			path.dirname(bundledNode)
		].filter((d, idx, arr) => d && arr.indexOf(d) === idx && fs.existsSync(d));
		if (extraPathDirs.length) {
			const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') || 'PATH';
			env[pathKey] = [...extraPathDirs, env[pathKey] || ''].filter(Boolean).join(path.delimiter);
		}

		const args = [
			path.join(serverDir, 'out', 'server-main.js'),
			'--host', '127.0.0.1',
			'--port', String(actualPort),
			'--connection-token-file', serverTokenFile,
			'--accept-server-license-terms',
			'--telemetry-level', 'off',
			'--server-data-dir', serverDataDir,
			'--extensions-dir', extDir
		];

		const logFd = fs.openSync(serverLogFile, 'a');
		ready = false;
		lastError = '';
		child = cp.spawn(bundledNode, args, { env, stdio: ['ignore', logFd, logFd], windowsHide: true });
		try { fs.closeSync(logFd); } catch { }
		fs.writeFileSync(pidFile, String(child.pid));
		log(`[vscode-server] spawned pid=${child.pid} port=127.0.0.1:${actualPort}`);

		const me = child;
		probeListening(me);
		child.on('exit', (code, signal) => {
			log(`[vscode-server] exited code=${code} signal=${signal || ''}`);
			if (child !== me || stopping) return;
			child = null;
			ready = false;
			const now = Date.now();
			restarts = restarts.filter((t) => now - t < 120000);
			restarts.push(now);
			if (restarts.length > 4) {
				lastError = 'VS Code Server crashed repeatedly; see vscode-server.log';
				log(`[vscode-server] ${lastError}`);
				return;
			}
			const t = setTimeout(() => { if (!child && !stopping) void start(); }, 2000);
			t.unref?.();
		});
	}

	function stop() {
		stopping = true;
		ready = false;
		if (child) {
			try {
				if (process.platform === 'win32') {
					cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true });
				} else {
					child.kill('SIGTERM');
				}
			} catch { }
			child = null;
		}
		try { fs.rmSync(pidFile, { force: true }); } catch { }
	}

	function status() {
		const sp = serverProduct();
		return {
			enabled: !cfg.disableVscodeServer,
			running: !!child,
			ready,
			phase,
			downloadPct,
			downloadedBytes,
			totalBytes,
			alldeLinked,
			proposedApiReady,
			proposedApiCount,
			port: actualPort,
			commit: sp.commit || cfg.vscodeServerCommit,
			quality: sp.quality || 'stable',
			version: sp.version || '1.136.1',
			serverDir,
			lastError
		};
	}

	return {
		start,
		stop,
		status,
		waitForReady,
		getPort: () => actualPort,
		getServerToken: () => serverToken,
		getProduct: serverProduct
	};
}

module.exports = { resolveServerTarget, findBundledAllDeExtension, patchServerProductProposals, disableServerVsda, createVscodeServerManager };

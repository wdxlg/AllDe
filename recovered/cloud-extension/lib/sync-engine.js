'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { cloudRequest, cloudJson } = require('./tunnel-client.js');

const DEFAULT_IGNORE_DIRS = [
	'.git',
	'node_modules',
	'.allde-cloud-sync',
	'.allde-packages',
	'.update-stage',
	'.update-backup',
	'dist',
	'build',
	'out',
	'.next',
	'.nuxt',
	'.turbo',
	'target',
	'__pycache__',
	'.venv',
	'venv',
	'.cache',
	'generated'
];

function sha256Buffer(buf) {
	return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath) {
	const hash = crypto.createHash('sha256');
	const fd = fs.openSync(filePath, 'r');
	try {
		const buf = Buffer.allocUnsafe(256 * 1024);
		let n = 0;
		while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
			hash.update(n === buf.length ? buf : buf.subarray(0, n));
		}
	} finally {
		fs.closeSync(fd);
	}
	return hash.digest('hex');
}

function globToRegExp(glob) {
	let re = '';
	for (let i = 0; i < glob.length; i++) {
		const ch = glob[i];
		if (ch === '*') {
			if (glob[i + 1] === '*') {
				if (glob[i + 2] === '/') { re += '(?:.*/)?'; i += 2; }
				else { re += '.*'; i += 1; }
			} else {
				re += '[^/]*';
			}
		} else if (ch === '?') {
			re += '[^/]';
		} else if (/[.+^${}()|[\]\\]/.test(ch)) {
			re += '\\' + ch;
		} else {
			re += ch;
		}
	}
	return new RegExp('^' + re + '$');
}

function parseGitignoreLines(content) {
	const rules = [];
	for (const rawLine of String(content || '').split(/\r?\n/)) {
		const trimmed = rawLine.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const negated = trimmed.startsWith('!');
		let pat = negated ? trimmed.slice(1).trim() : trimmed;
		if (!pat) continue;
		const dirOnly = pat.endsWith('/');
		if (dirOnly) pat = pat.replace(/\/+$/, '');
		const anchored = pat.startsWith('/');
		if (anchored) pat = pat.replace(/^\/+/, '');
		if (!pat) continue;
		const hasSlash = pat.includes('/');
		rules.push({
			negated,
			dirOnly,
			anchored: anchored || hasSlash,
			regex: globToRegExp(pat)
		});
	}
	return rules;
}

function createGitignoreMatcher(rootDir) {
	let content = '';
	try {
		const file = path.join(rootDir, '.gitignore');
		if (fs.existsSync(file)) content = fs.readFileSync(file, 'utf8');
	} catch { }
	const rules = parseGitignoreLines(content);
	if (!rules.length) return () => false;
	return (relPath, isDir = false) => {
		const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
		if (!clean) return false;
		const parts = clean.split('/');
		let ignored = false;
		for (const r of rules) {
			let matched = false;
			if (r.anchored) {
				if (r.dirOnly) {
					for (let i = 1; i <= (isDir ? parts.length : parts.length - 1); i++) {
						if (r.regex.test(parts.slice(0, i).join('/'))) { matched = true; break; }
					}
				} else {
					matched = r.regex.test(clean);
					if (!matched) {
						for (let i = 1; i < parts.length; i++) {
							if (r.regex.test(parts.slice(0, i).join('/'))) { matched = true; break; }
						}
					}
				}
			} else {
				const maxIdx = r.dirOnly && !isDir ? parts.length - 1 : parts.length;
				for (let i = 0; i < maxIdx; i++) {
					if (r.regex.test(parts[i])) { matched = true; break; }
				}
			}
			if (matched) ignored = !r.negated;
		}
		return ignored;
	};
}

function shouldIgnore(relPath, ignoreSet, gitignoreMatcher = null, isDir = false) {
	if (!relPath) return true;
	const parts = relPath.split('/');
	for (const part of parts) {
		if (!part || part === '.' || part === '..') return true;
		if (ignoreSet.has(part)) return true;
		if (part.includes('.oc-sync-') && part.endsWith('.tmp')) return true;
		if (part.includes('.local-conflict-')) return true;
	}
	if (gitignoreMatcher && gitignoreMatcher(relPath, isDir)) return true;
	return false;
}

function readJsonSafe(file, fallback) {
	try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, obj) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n');
	fs.renameSync(tmp, file);
}

function conflictBackupName(absFile) {
	const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
	const dir = path.dirname(absFile);
	const ext = path.extname(absFile);
	const base = path.basename(absFile, ext);
	return path.join(dir, `${base}.local-conflict-${stamp}${ext}`);
}

/**
 * Real-time bidirectional 3-way incremental project sync engine.
 * Runs on the local PC while AllDe & the project execute on the cloud server.
 */
function createSyncEngine({
	localDir,
	serverUrl,
	token,
	projectId,
	baselineFile,
	syncMode = 'bidirectional',
	ignoreDirs = DEFAULT_IGNORE_DIRS,
	respectGitignore = true,
	reconcileIntervalMs = 15000,
	maxFileBytes = 25 * 1024 * 1024,
	allowInsecureTls = false,
	onStatus = () => {},
	onEvent = () => {},
	log = () => {}
}) {
	const rootAbs = path.resolve(localDir);
	const ignoreSet = new Set(Array.isArray(ignoreDirs) && ignoreDirs.length ? ignoreDirs : DEFAULT_IGNORE_DIRS);
	const clientId = 'cli-' + crypto.randomBytes(8).toString('hex');
	let gitignoreMatcher = respectGitignore ? createGitignoreMatcher(rootAbs) : null;
	const refreshGitignore = () => {
		gitignoreMatcher = respectGitignore ? createGitignoreMatcher(rootAbs) : null;
	};

	let mode = syncMode;
	let running = false;
	let syncing = false;
	let watcher = null;
	let reconcileTimer = null;
	let sseReq = null;
	let sseReconnectTimer = null;
	let lastSyncAt = 0;
	let lastError = '';
	let syncedFileCount = 0;
	const recentPulls = new Map(); // rel -> { sha256, at }
	const pendingLocalRels = new Set();
	let localDebounceTimer = null;
	const history = [];

	function pushHistory(entry) {
		const item = { ts: Date.now(), ...entry };
		history.unshift(item);
		if (history.length > 80) history.length = 80;
		onEvent(item);
	}

	function emitStatus() {
		onStatus(getStatus());
	}

	function getStatus() {
		return {
			running,
			syncing,
			mode,
			projectId,
			localDir: rootAbs,
			lastSyncAt,
			lastError,
			syncedFileCount,
			history: history.slice(0, 30)
		};
	}

	function loadBaseline() {
		if (!baselineFile) return {};
		const raw = readJsonSafe(baselineFile, {});
		return raw && typeof raw.files === 'object' ? raw.files : {};
	}

	function saveBaseline(filesMap) {
		if (!baselineFile) return;
		writeJsonAtomic(baselineFile, { projectId, updatedAt: Date.now(), files: filesMap });
	}

	function scanLocal() {
		refreshGitignore();
		const files = Object.create(null);
		if (!fs.existsSync(rootAbs)) return files;
		function walk(dir, prefix) {
			let entries;
			try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
			for (const e of entries) {
				if (e.isSymbolicLink()) continue;
				const rel = prefix ? `${prefix}/${e.name}` : e.name;
				if (shouldIgnore(rel, ignoreSet, gitignoreMatcher, e.isDirectory())) continue;
				const full = path.join(dir, e.name);
				if (e.isDirectory()) {
					walk(full, rel);
				} else if (e.isFile()) {
					try {
						const st = fs.statSync(full);
						if (st.size > maxFileBytes) continue;
						files[rel] = { size: st.size, mtimeMs: Math.round(st.mtimeMs), sha256: sha256File(full) };
					} catch { }
				}
			}
		}
		walk(rootAbs, '');
		return files;
	}

	function localPathOf(rel) {
		const abs = path.resolve(rootAbs, rel);
		const chkRoot = process.platform === 'win32' ? rootAbs.toLowerCase() : rootAbs;
		const chkAbs = process.platform === 'win32' ? abs.toLowerCase() : abs;
		if (!chkAbs.startsWith(chkRoot + path.sep)) throw new Error(`Path escapes localDir: ${rel}`);
		return abs;
	}

	async function pullFile(rel, baseline) {
		const q = new URLSearchParams({ project: projectId, path: rel });
		const resp = await cloudRequest(serverUrl, `/__oc_cloud/sync/file?${q.toString()}`, {
			method: 'GET',
			token,
			allowInsecureTls
		});
		if (resp.status === 404) {
			deleteLocalFile(rel, baseline);
			return;
		}
		if (resp.status < 200 || resp.status >= 300) {
			throw new Error(`Download failed (${resp.status}) for ${rel}`);
		}
		const sha = String(resp.headers['x-file-sha256'] || sha256Buffer(resp.body));
		const mtimeMs = Number(resp.headers['x-file-mtime'] || 0);
		const abs = localPathOf(rel);
		fs.mkdirSync(path.dirname(abs), { recursive: true });
		recentPulls.set(rel, { sha256: sha, at: Date.now() });
		const tmp = path.join(path.dirname(abs), `.oc-sync-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
		fs.writeFileSync(tmp, resp.body);
		if (mtimeMs > 0) {
			const d = new Date(mtimeMs);
			try { fs.utimesSync(tmp, d, d); } catch { }
		}
		fs.renameSync(tmp, abs);
		baseline[rel] = sha;
		pushHistory({ action: 'pull', rel, bytes: resp.body.length });
	}

	function deleteLocalFile(rel, baseline) {
		const abs = localPathOf(rel);
		recentPulls.set(rel, { sha256: '', at: Date.now() });
		if (fs.existsSync(abs)) {
			fs.rmSync(abs, { force: true });
			let dir = path.dirname(abs);
			while (dir !== rootAbs && dir.startsWith(rootAbs + path.sep)) {
				try {
					if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
					else break;
				} catch { break; }
				dir = path.dirname(dir);
			}
			pushHistory({ action: 'delete-local', rel });
		}
		delete baseline[rel];
	}

	async function pushFile(rel, baseline, { force = false } = {}) {
		const abs = localPathOf(rel);
		if (!fs.existsSync(abs)) return;
		const st = fs.statSync(abs);
		if (!st.isFile() || st.size > maxFileBytes) return;
		const data = fs.readFileSync(abs);
		const localSha = sha256Buffer(data);
		const expectedSha = force ? '*' : (baseline[rel] !== undefined ? baseline[rel] : '');
		const q = new URLSearchParams({ project: projectId, path: rel });
		const resp = await cloudRequest(serverUrl, `/__oc_cloud/sync/file?${q.toString()}`, {
			method: 'PUT',
			token,
			allowInsecureTls,
			headers: {
				'Content-Type': 'application/octet-stream',
				'X-Expected-Sha256': expectedSha,
				'X-OC-Client-Id': clientId,
				'X-File-Mtime': String(Math.round(st.mtimeMs))
			},
			body: data
		});
		if (resp.status === 409) {
			// Cloud changed concurrently! Save local copy to conflict backup and pull cloud version.
			const backup = conflictBackupName(abs);
			fs.copyFileSync(abs, backup);
			log(`[sync] conflict on ${rel}: local copy saved to ${path.basename(backup)}, pulling cloud version`);
			pushHistory({ action: 'conflict', rel, backup: path.relative(rootAbs, backup).replace(/\\/g, '/') });
			await pullFile(rel, baseline);
			return 'conflict';
		}
		if (resp.status < 200 || resp.status >= 300) {
			throw new Error(`Upload failed (${resp.status}) for ${rel}`);
		}
		baseline[rel] = localSha;
		pushHistory({ action: 'push', rel, bytes: data.length });
		return 'pushed';
	}

	async function deleteCloudFile(rel, baseline, { force = false } = {}) {
		const q = new URLSearchParams({ project: projectId, path: rel });
		const expectedSha = force ? '*' : (baseline[rel] || '*');
		const resp = await cloudRequest(serverUrl, `/__oc_cloud/sync/file?${q.toString()}`, {
			method: 'DELETE',
			token,
			allowInsecureTls,
			headers: {
				'X-Expected-Sha256': expectedSha,
				'X-OC-Client-Id': clientId
			}
		});
		if (resp.status === 409) {
			await pullFile(rel, baseline);
			return;
		}
		if (resp.status >= 200 && resp.status < 300) {
			delete baseline[rel];
			pushHistory({ action: 'delete-cloud', rel });
		}
	}

	async function reconcile({ strategy = 'auto' } = {}) {
		if (syncing) return { skipped: true };
		syncing = true;
		lastError = '';
		emitStatus();
		const stats = { pushed: 0, pulled: 0, deletedLocal: 0, deletedCloud: 0, conflicts: 0 };
		try {
			fs.mkdirSync(rootAbs, { recursive: true });
			const q = new URLSearchParams({ project: projectId, ignore: [...ignoreSet].join(','), gitignore: respectGitignore ? '1' : '0' });
			const remoteManifest = await cloudJson(serverUrl, `/__oc_cloud/sync/manifest?${q.toString()}`, {
				token,
				allowInsecureTls
			});
			const cloudFiles = remoteManifest.files || {};
			const localFiles = scanLocal();
			const baseline = loadBaseline();
			const allPaths = new Set([...Object.keys(localFiles), ...Object.keys(cloudFiles), ...Object.keys(baseline)]);

			const effectiveMode = strategy === 'auto' ? mode : strategy;

			for (const rel of [...allPaths].sort()) {
				if (shouldIgnore(rel, ignoreSet, gitignoreMatcher, false)) continue;
				const l = localFiles[rel] || null;
				const c = cloudFiles[rel] || null;
				const b = baseline[rel] || null;

				if (effectiveMode === 'push-all') {
					if (l && (!c || c.sha256 !== l.sha256)) {
						await pushFile(rel, baseline, { force: true });
						stats.pushed++;
					} else if (!l && c) {
						await deleteCloudFile(rel, baseline, { force: true });
						stats.deletedCloud++;
					} else if (l && c && l.sha256 === c.sha256) {
						baseline[rel] = l.sha256;
					} else {
						delete baseline[rel];
					}
					continue;
				}

				if (effectiveMode === 'pull-all' || effectiveMode === 'pull-only') {
					if (c && (!l || l.sha256 !== c.sha256)) {
						await pullFile(rel, baseline);
						stats.pulled++;
					} else if (!c && l && (effectiveMode === 'pull-all' || (b && b === l.sha256))) {
						deleteLocalFile(rel, baseline);
						stats.deletedLocal++;
					} else if (l && c && l.sha256 === c.sha256) {
						baseline[rel] = c.sha256;
					} else if (!l && !c) {
						delete baseline[rel];
					}
					continue;
				}

				// 3-way bidirectional reconcile
				if (l && c) {
					if (l.sha256 === c.sha256) {
						baseline[rel] = l.sha256;
					} else if (b && l.sha256 === b && c.sha256 !== b) {
						await pullFile(rel, baseline);
						stats.pulled++;
					} else if (b && c.sha256 === b && l.sha256 !== b) {
						const r = await pushFile(rel, baseline);
						if (r === 'conflict') stats.conflicts++;
						else stats.pushed++;
					} else {
						// Both sides changed or initial divergent files -> backup local & pull cloud
						const abs = localPathOf(rel);
						const backup = conflictBackupName(abs);
						fs.copyFileSync(abs, backup);
						log(`[sync] 3-way conflict on ${rel}: local backed up to ${path.basename(backup)}, pulling cloud version`);
						pushHistory({ action: 'conflict', rel, backup: path.relative(rootAbs, backup).replace(/\\/g, '/') });
						await pullFile(rel, baseline);
						stats.conflicts++;
					}
				} else if (l && !c) {
					if (b && b === l.sha256) {
						// Deleted on cloud while unchanged locally
						deleteLocalFile(rel, baseline);
						stats.deletedLocal++;
					} else {
						// New or modified locally
						const r = await pushFile(rel, baseline, { force: !b });
						if (r === 'conflict') stats.conflicts++;
						else stats.pushed++;
					}
				} else if (!l && c) {
					if (b && b === c.sha256) {
						// Deleted locally while unchanged on cloud
						await deleteCloudFile(rel, baseline);
						stats.deletedCloud++;
					} else {
						// New or modified on cloud
						await pullFile(rel, baseline);
						stats.pulled++;
					}
				} else {
					delete baseline[rel];
				}
			}

			saveBaseline(baseline);
			syncedFileCount = Object.keys(baseline).length;
			lastSyncAt = Date.now();
			return stats;
		} catch (err) {
			lastError = err && err.message ? err.message : String(err);
			log(`[sync] reconcile error: ${lastError}`);
			pushHistory({ action: 'error', message: lastError });
			throw err;
		} finally {
			syncing = false;
			emitStatus();
		}
	}

	async function flushLocalQueue() {
		if (!running || mode !== 'bidirectional' || syncing) return;
		const rels = [...pendingLocalRels];
		pendingLocalRels.clear();
		if (!rels.length) return;
		const baseline = loadBaseline();
		let dirty = false;
		for (const rel of rels) {
			if (rel === '.gitignore') refreshGitignore();
			if (shouldIgnore(rel, ignoreSet, gitignoreMatcher, false)) continue;
			const recent = recentPulls.get(rel);
			const abs = localPathOf(rel);
			let exists = false;
			try { exists = fs.existsSync(abs) && fs.statSync(abs).isFile(); } catch { }
			if (recent && Date.now() - recent.at < 2500) {
				if (!exists && recent.sha256 === '') continue;
				if (exists) {
					try { if (sha256File(abs) === recent.sha256) continue; } catch { }
				}
			}
			try {
				if (exists) {
					const curSha = sha256File(abs);
					if (baseline[rel] === curSha) continue;
					await pushFile(rel, baseline);
					dirty = true;
				} else if (baseline[rel]) {
					await deleteCloudFile(rel, baseline);
					dirty = true;
				}
			} catch (err) {
				lastError = err.message || String(err);
				log(`[sync] local push failed (${rel}): ${lastError}`);
			}
		}
		if (dirty) {
			saveBaseline(baseline);
			syncedFileCount = Object.keys(baseline).length;
			lastSyncAt = Date.now();
			emitStatus();
		}
	}

	function startLocalWatcher() {
		if (watcher || mode !== 'bidirectional') return;
		try {
			fs.mkdirSync(rootAbs, { recursive: true });
			watcher = fs.watch(rootAbs, { recursive: true }, (_ev, filename) => {
				if (!filename || mode !== 'bidirectional') return;
				const rel = String(filename).replace(/\\/g, '/').replace(/^\/+/, '');
				if (rel === '.gitignore') refreshGitignore();
				if (!rel || shouldIgnore(rel, ignoreSet, gitignoreMatcher, false)) return;
				pendingLocalRels.add(rel);
				clearTimeout(localDebounceTimer);
				localDebounceTimer = setTimeout(() => { void flushLocalQueue(); }, 250);
				localDebounceTimer.unref?.();
			});
			watcher.on('error', (err) => log(`[sync] local watcher error: ${err.message}`));
		} catch (err) {
			log(`[sync] local recursive watcher unavailable: ${err.message}`);
		}
	}

	async function handleCloudEvent(ev) {
		if (!running || mode === 'manual') return;
		if (!ev || !ev.rel || ev.originClientId === clientId) return;
		if (ev.rel === '.gitignore') refreshGitignore();
		if (shouldIgnore(ev.rel, ignoreSet, gitignoreMatcher, false)) return;
		const baseline = loadBaseline();
		try {
			if (ev.type === 'delete') {
				const abs = localPathOf(ev.rel);
				if (fs.existsSync(abs) && baseline[ev.rel] && sha256File(abs) !== baseline[ev.rel]) {
					// Local file was modified since baseline; keep local file & let reconcile resolve
					return;
				}
				deleteLocalFile(ev.rel, baseline);
			} else if (ev.type === 'change') {
				const abs = localPathOf(ev.rel);
				if (fs.existsSync(abs)) {
					const localSha = sha256File(abs);
					if (localSha === ev.sha256) {
						baseline[ev.rel] = ev.sha256;
						saveBaseline(baseline);
						return;
					}
					if (baseline[ev.rel] && localSha !== baseline[ev.rel]) {
						const backup = conflictBackupName(abs);
						fs.copyFileSync(abs, backup);
						pushHistory({ action: 'conflict', rel: ev.rel, backup: path.relative(rootAbs, backup).replace(/\\/g, '/') });
					}
				}
				await pullFile(ev.rel, baseline);
			}
			saveBaseline(baseline);
			syncedFileCount = Object.keys(baseline).length;
			lastSyncAt = Date.now();
			emitStatus();
		} catch (err) {
			lastError = err.message || String(err);
			log(`[sync] cloud event apply failed (${ev.rel}): ${lastError}`);
			emitStatus();
		}
	}

	function connectCloudSse() {
		if (!running || mode === 'manual') return Promise.resolve();
		return new Promise((resolveHello) => {
			let resolved = false;
			const doneHello = () => {
				if (resolved) return;
				resolved = true;
				clearTimeout(helloTimer);
				resolveHello();
			};
			const helloTimer = setTimeout(doneHello, 2000);
			helloTimer.unref?.();

			const base = new URL(serverUrl);
			const sseUrl = new URL(`__oc_cloud/sync/events?project=${encodeURIComponent(projectId)}`, base.href.endsWith('/') ? base.href : base.href + '/');
			const isTls = sseUrl.protocol === 'https:';
			const mod = isTls ? https : http;
			const req = mod.request({
				hostname: sseUrl.hostname,
				port: sseUrl.port || (isTls ? 443 : 80),
				path: sseUrl.pathname + sseUrl.search,
				method: 'GET',
				headers: {
					Accept: 'text/event-stream',
					...(token ? { Authorization: `Bearer ${token}` } : {})
				},
				...(isTls ? { rejectUnauthorized: !allowInsecureTls } : {})
			}, (res) => {
				if (res.statusCode !== 200) {
					res.resume();
					doneHello();
					scheduleSseReconnect();
					return;
				}
				let buf = '';
				res.setEncoding('utf8');
				res.on('data', (chunk) => {
					buf += chunk;
					let idx;
					while ((idx = buf.indexOf('\n\n')) !== -1) {
						const rawBlock = buf.slice(0, idx);
						buf = buf.slice(idx + 2);
						let eventName = '';
						const dataLines = [];
						for (const line of rawBlock.split(/\r?\n/)) {
							if (line.startsWith('event:')) eventName = line.slice(6).trim();
							else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
						}
						if (eventName === 'hello') {
							doneHello();
						} else if (eventName === 'sync' && dataLines.length) {
							try {
								const payload = JSON.parse(dataLines.join('\n'));
								void handleCloudEvent(payload);
							} catch { }
						}
					}
				});
				res.on('end', () => { doneHello(); scheduleSseReconnect(); });
				res.on('error', () => { doneHello(); scheduleSseReconnect(); });
			});
			req.on('error', () => { doneHello(); scheduleSseReconnect(); });
			req.end();
			sseReq = req;
		});
	}

	function scheduleSseReconnect() {
		sseReq = null;
		if (!running || mode === 'manual') return;
		clearTimeout(sseReconnectTimer);
		sseReconnectTimer = setTimeout(() => { void connectCloudSse(); }, 3000);
		sseReconnectTimer.unref?.();
	}

	async function start({ initialStrategy = 'auto' } = {}) {
		if (running) return;
		running = true;
		emitStatus();
		if (mode !== 'manual') {
			await reconcile({ strategy: initialStrategy }).catch(() => {});
			startLocalWatcher();
			await connectCloudSse();
			if (reconcileIntervalMs >= 2000) {
				reconcileTimer = setInterval(() => {
					if (running && !syncing && mode !== 'manual') {
						void reconcile({ strategy: 'auto' }).catch(() => {});
					}
				}, reconcileIntervalMs);
				reconcileTimer.unref?.();
			}
		}
		emitStatus();
	}

	function stop() {
		running = false;
		clearTimeout(localDebounceTimer);
		clearTimeout(sseReconnectTimer);
		clearInterval(reconcileTimer);
		reconcileTimer = null;
		if (watcher) {
			try { watcher.close(); } catch { }
			watcher = null;
		}
		if (sseReq) {
			try { sseReq.destroy(); } catch { }
			sseReq = null;
		}
		emitStatus();
	}

	function setMode(nextMode) {
		mode = nextMode;
		if (running) {
			stop();
			void start({ initialStrategy: 'auto' });
		} else {
			emitStatus();
		}
	}

	return {
		start,
		stop,
		setMode,
		getStatus,
		syncNow: () => reconcile({ strategy: 'bidirectional' }),
		pushAll: () => reconcile({ strategy: 'push-all' }),
		pullAll: () => reconcile({ strategy: 'pull-all' }),
		clientId
	};
}

module.exports = { DEFAULT_IGNORE_DIRS, createSyncEngine, sha256Buffer, sha256File, parseGitignoreLines, createGitignoreMatcher };

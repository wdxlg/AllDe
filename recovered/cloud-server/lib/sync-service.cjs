'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DEFAULT_IGNORE_DIRS, readJsonSafe, writeJsonAtomic } = require('./config.cjs');

const PROJECT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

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

function normalizeRelPath(rel) {
	const raw = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
	if (!raw || raw.includes('\0')) throw new Error('Invalid relative path');
	const parts = raw.split('/');
	for (const p of parts) {
		if (!p || p === '.' || p === '..') throw new Error(`Path traversal rejected: ${rel}`);
	}
	return parts.join('/');
}

function sanitizeProjectId(raw) {
	const s = String(raw || '').trim().replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 64);
	if (!s || !PROJECT_ID_RE.test(s)) throw new Error(`Invalid project id: ${raw}`);
	return s;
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
					// Matches directory itself or anything inside it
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
	const parts = relPath.split('/');
	for (const part of parts) {
		if (ignoreSet.has(part)) return true;
		if (part.endsWith('.tmp') && part.includes('.oc-sync-')) return true;
	}
	if (gitignoreMatcher && gitignoreMatcher(relPath, isDir)) return true;
	return false;
}

function toVscodeRemotePath(fsPath) {
	let p = path.resolve(fsPath).replace(/\\/g, '/');
	if (/^[A-Za-z]:\//.test(p)) {
		p = '/' + p[0].toLowerCase() + p.slice(1);
	} else if (!p.startsWith('/')) {
		p = '/' + p;
	}
	return p;
}

function createSyncService({ home, cfg, log }) {
	const projectsRoot = path.resolve(cfg.projectsRoot);
	const registryFile = path.join(home, 'projects.json');
	const ignoreSet = new Set(Array.isArray(cfg.ignoreDirs) && cfg.ignoreDirs.length ? cfg.ignoreDirs : DEFAULT_IGNORE_DIRS);
	const maxFileBytes = Number(cfg.maxFileBytes) || (25 * 1024 * 1024);

	fs.mkdirSync(projectsRoot, { recursive: true });

	// projectId -> { watcher, clients: Set<res>, pollTimer, snapshot: Map<rel, sig>, recentClientWrites: Map<rel, { clientId, sha256, at }> }
	const watchRooms = new Map();
	// projectId -> Map<rel, { size, mtimeMs, sha256 }>
	const manifestHashCaches = new Map();

	function loadRegistry() {
		const data = readJsonSafe(registryFile, { projects: {} });
		return data && typeof data.projects === 'object' ? data : { projects: {} };
	}

	function saveRegistry(data) {
		writeJsonAtomic(registryFile, data);
	}

	function ensureProject({ id, name, localPath } = {}) {
		const projectId = sanitizeProjectId(id || name || 'workspace');
		const reg = loadRegistry();
		let entry = reg.projects[projectId];
		const dir = entry && entry.dir && path.resolve(entry.dir).startsWith(projectsRoot + path.sep)
			? path.resolve(entry.dir)
			: path.join(projectsRoot, projectId);
		fs.mkdirSync(dir, { recursive: true });
		entry = {
			id: projectId,
			name: String(name || entry?.name || projectId),
			dir,
			remotePath: toVscodeRemotePath(dir),
			localPathHint: String(localPath || entry?.localPathHint || ''),
			updatedAt: new Date().toISOString()
		};
		reg.projects[projectId] = entry;
		saveRegistry(reg);
		return entry;
	}

	function getProject(id) {
		const projectId = sanitizeProjectId(id);
		const reg = loadRegistry();
		const entry = reg.projects[projectId];
		if (entry && fs.existsSync(entry.dir)) {
			return { ...entry, remotePath: toVscodeRemotePath(entry.dir) };
		}
		const fallbackDir = path.join(projectsRoot, projectId);
		if (fs.existsSync(fallbackDir)) {
			return ensureProject({ id: projectId, name: projectId });
		}
		return null;
	}

	function listProjects() {
		const reg = loadRegistry();
		const out = [];
		for (const p of Object.values(reg.projects)) {
			if (!p || !p.id) continue;
			const exists = fs.existsSync(p.dir);
			out.push({
				id: p.id,
				name: p.name || p.id,
				dir: p.dir,
				remotePath: toVscodeRemotePath(p.dir),
				exists,
				updatedAt: p.updatedAt || ''
			});
		}
		return out.sort((a, b) => a.id.localeCompare(b.id));
	}

	function resolveProjectFile(project, relPath) {
		const clean = normalizeRelPath(relPath);
		if (shouldIgnore(clean, ignoreSet)) {
			const err = new Error(`Ignored path: ${clean}`);
			err.status = 400;
			throw err;
		}
		const rootAbs = path.resolve(project.dir);
		const abs = path.resolve(rootAbs, clean);
		const checkRoot = process.platform === 'win32' ? rootAbs.toLowerCase() : rootAbs;
		const checkAbs = process.platform === 'win32' ? abs.toLowerCase() : abs;
		if (!checkAbs.startsWith(checkRoot + path.sep)) {
			const err = new Error('Path escapes project directory');
			err.status = 403;
			throw err;
		}
		return { abs, rel: clean };
	}

	function scanManifest(projectId, extraIgnores = [], { respectGitignore = true } = {}) {
		const project = getProject(projectId) || ensureProject({ id: projectId });
		const combinedIgnore = extraIgnores.length ? new Set([...ignoreSet, ...extraIgnores]) : ignoreSet;
		const files = Object.create(null);
		const rootAbs = path.resolve(project.dir);
		const gitignoreMatcher = respectGitignore ? createGitignoreMatcher(rootAbs) : null;
		const scanNow = Date.now();
		let projCache = manifestHashCaches.get(project.id);
		if (!projCache) {
			projCache = new Map();
			manifestHashCaches.set(project.id, projCache);
		}

		function walk(dir, relPrefix) {
			let entries;
			try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
			for (const e of entries) {
				if (e.isSymbolicLink()) continue;
				const rel = relPrefix ? `${relPrefix}/${e.name}` : e.name;
				if (shouldIgnore(rel, combinedIgnore, gitignoreMatcher, e.isDirectory())) continue;
				const full = path.join(dir, e.name);
				if (e.isDirectory()) {
					walk(full, rel);
				} else if (e.isFile()) {
					try {
						const st = fs.statSync(full);
						if (st.size > maxFileBytes) continue;
						const mtimeMs = Math.round(st.mtimeMs);
						const cached = projCache.get(rel);
						let sha256;
						if (cached && cached.size === st.size && cached.mtimeMs === mtimeMs && cached.sha256 && (scanNow - mtimeMs >= 1500)) {
							sha256 = cached.sha256;
						} else {
							sha256 = sha256File(full);
							projCache.set(rel, { size: st.size, mtimeMs, sha256 });
						}
						files[rel] = {
							size: st.size,
							mtimeMs,
							sha256
						};
					} catch { }
				}
			}
		}

		walk(rootAbs, '');
		for (const k of projCache.keys()) {
			if (!(k in files)) projCache.delete(k);
		}
		return {
			projectId: project.id,
			remotePath: project.remotePath,
			files,
			serverTime: Date.now()
		};
	}

	function readFile(projectId, relPath) {
		const project = getProject(projectId);
		if (!project) { const e = new Error('Project not found'); e.status = 404; throw e; }
		const { abs, rel } = resolveProjectFile(project, relPath);
		let st;
		try { st = fs.statSync(abs); } catch { const e = new Error('File not found'); e.status = 404; throw e; }
		if (!st.isFile()) { const e = new Error('Not a regular file'); e.status = 400; throw e; }
		if (st.size > maxFileBytes) { const e = new Error('File exceeds max sync size'); e.status = 413; throw e; }
		const data = fs.readFileSync(abs);
		return {
			rel,
			data,
			size: data.length,
			mtimeMs: Math.round(st.mtimeMs),
			sha256: sha256Buffer(data)
		};
	}

	function writeFile(projectId, relPath, buf, { expectedSha256, clientId, mtimeMs } = {}) {
		const project = getProject(projectId) || ensureProject({ id: projectId });
		const { abs, rel } = resolveProjectFile(project, relPath);
		if (buf.length > maxFileBytes) {
			const e = new Error('File exceeds max sync size');
			e.status = 413;
			throw e;
		}
		const newSha = sha256Buffer(buf);
		let currentSha = '';
		let currentMtime = 0;
		if (fs.existsSync(abs)) {
			const st = fs.statSync(abs);
			if (st.isFile()) {
				currentSha = sha256File(abs);
				currentMtime = Math.round(st.mtimeMs);
			}
		}
		// Optimistic concurrency check: reject if server diverged from client's known baseline.
		if (expectedSha256 !== undefined && expectedSha256 !== '*' && expectedSha256 !== null) {
			const exp = String(expectedSha256);
			if (exp === '') {
				if (currentSha && currentSha !== newSha) {
					const e = new Error('Conflict: file already exists on cloud with different content');
					e.status = 409;
					e.current = { sha256: currentSha, mtimeMs: currentMtime };
					throw e;
				}
			} else if (currentSha && currentSha !== exp && currentSha !== newSha) {
				const e = new Error('Conflict: cloud file changed since last sync');
				e.status = 409;
				e.current = { sha256: currentSha, mtimeMs: currentMtime };
				throw e;
			}
		}

		fs.mkdirSync(path.dirname(abs), { recursive: true });
		if (currentSha !== newSha) {
			const tmp = path.join(path.dirname(abs), `.oc-sync-${process.pid}-${crypto.randomBytes(4).toString('hex')}.tmp`);
			fs.writeFileSync(tmp, buf);
			if (mtimeMs && Number.isFinite(Number(mtimeMs))) {
				const t = new Date(Number(mtimeMs));
				try { fs.utimesSync(tmp, t, t); } catch { }
			}
			fs.renameSync(tmp, abs);
		}
		const st = fs.statSync(abs);
		const result = {
			rel,
			size: st.size,
			mtimeMs: Math.round(st.mtimeMs),
			sha256: newSha
		};
		recordAndBroadcast(project.id, 'change', result, clientId || '');
		return result;
	}

	function deleteFile(projectId, relPath, { expectedSha256, clientId } = {}) {
		const project = getProject(projectId);
		if (!project) { const e = new Error('Project not found'); e.status = 404; throw e; }
		const { abs, rel } = resolveProjectFile(project, relPath);
		if (!fs.existsSync(abs)) {
			return { rel, deleted: false };
		}
		const st = fs.statSync(abs);
		if (st.isFile() && expectedSha256 && expectedSha256 !== '*') {
			const curSha = sha256File(abs);
			if (curSha !== String(expectedSha256)) {
				const e = new Error('Conflict: cloud file changed before delete');
				e.status = 409;
				e.current = { sha256: curSha, mtimeMs: Math.round(st.mtimeMs) };
				throw e;
			}
		}
		fs.rmSync(abs, { force: true });
		// Prune empty parent directories up to project root
		let dir = path.dirname(abs);
		const rootAbs = path.resolve(project.dir);
		while (dir !== rootAbs && dir.startsWith(rootAbs + path.sep)) {
			try {
				if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
				else break;
			} catch { break; }
			dir = path.dirname(dir);
		}
		recordAndBroadcast(project.id, 'delete', { rel }, clientId || '');
		return { rel, deleted: true };
	}

	function applyBatchPush(projectId, body = {}) {
		const clientId = String(body.clientId || '');
		const writes = Array.isArray(body.writes) ? body.writes.slice(0, 500) : [];
		const deletes = Array.isArray(body.deletes) ? body.deletes.slice(0, 500) : [];
		const results = [];
		const deleteResults = [];

		for (const item of writes) {
			if (!item || typeof item.rel !== 'string' || typeof item.dataBase64 !== 'string') continue;
			const buf = Buffer.from(item.dataBase64, 'base64');
			try {
				const res = writeFile(projectId, item.rel, buf, {
					expectedSha256: item.expectedSha256,
					clientId,
					mtimeMs: item.mtimeMs
				});
				results.push({ rel: res.rel, status: 'ok', sha256: res.sha256, size: res.size, mtimeMs: res.mtimeMs });
			} catch (err) {
				if (err && err.status === 409) {
					results.push({ rel: item.rel, status: 'conflict', current: err.current || null });
				} else {
					throw err;
				}
			}
		}

		for (const item of deletes) {
			if (!item || typeof item.rel !== 'string') continue;
			try {
				const res = deleteFile(projectId, item.rel, {
					expectedSha256: item.expectedSha256,
					clientId
				});
				deleteResults.push({ rel: item.rel, status: res.deleted ? 'deleted' : 'missing' });
			} catch (err) {
				if (err && err.status === 409) {
					deleteResults.push({ rel: item.rel, status: 'conflict', current: err.current || null });
				} else {
					throw err;
				}
			}
		}

		return { results, deleteResults };
	}

	function readBatchFiles(projectId, paths = [], maxBatchBytes = 12 * 1024 * 1024) {
		const list = Array.isArray(paths) ? paths.slice(0, 500) : [];
		const budget = Math.max(256 * 1024, Math.min(24 * 1024 * 1024, Number(maxBatchBytes) || (12 * 1024 * 1024)));
		const files = [];
		let remaining = [];
		let usedBytes = 0;

		for (let i = 0; i < list.length; i++) {
			const rel = list[i];
			if (typeof rel !== 'string' || !rel) continue;
			try {
				const file = readFile(projectId, rel);
				if (files.length > 0 && usedBytes + file.size > budget) {
					remaining = list.slice(i);
					break;
				}
				usedBytes += file.size;
				files.push({
					rel: file.rel,
					status: 'ok',
					size: file.size,
					mtimeMs: file.mtimeMs,
					sha256: file.sha256,
					dataBase64: file.data.toString('base64')
				});
			} catch (err) {
				if (err && err.status === 404) {
					files.push({ rel, status: 'missing' });
				} else {
					throw err;
				}
			}
		}

		return { files, remaining };
	}

	function recordAndBroadcast(projectId, type, payload, originClientId) {
		const room = watchRooms.get(projectId);
		if (!room) return;
		const rel = payload.rel;
		if (originClientId) {
			room.recentClientWrites.set(rel, {
				clientId: originClientId,
				sha256: payload.sha256 || '',
				at: Date.now()
			});
		}
		if (type === 'delete') {
			room.snapshot.delete(rel);
		} else {
			room.snapshot.set(rel, `${payload.size}:${payload.mtimeMs}:${payload.sha256}`);
		}
		const data = JSON.stringify({ type, projectId, ...payload, originClientId, ts: Date.now() });
		for (const client of room.clients) {
			try {
				client.write(`event: sync\ndata: ${data}\n\n`);
			} catch { }
		}
	}

	function checkFileChange(project, room, rel) {
		if (!rel || shouldIgnore(rel, ignoreSet, room.gitignoreMatcher, false)) return;
		const rootAbs = path.resolve(project.dir);
		const abs = path.join(rootAbs, rel);
		const recent = room.recentClientWrites.get(rel);
		if (recent && Date.now() - recent.at > 4000) {
			room.recentClientWrites.delete(rel);
		}
		let st = null;
		try { st = fs.lstatSync(abs); } catch { }
		if (!st) {
			if (room.snapshot.has(rel)) {
				const origin = recent && recent.sha256 === '' && (Date.now() - recent.at < 3000) ? recent.clientId : '';
				recordAndBroadcast(project.id, 'delete', { rel }, origin);
			}
			return;
		}
		if (!st.isFile() || st.isSymbolicLink() || st.size > maxFileBytes) return;
		const sha256 = sha256File(abs);
		const sig = `${st.size}:${Math.round(st.mtimeMs)}:${sha256}`;
		if (room.snapshot.get(rel) === sig) return;
		const origin = recent && recent.sha256 === sha256 && (Date.now() - recent.at < 3000) ? recent.clientId : '';
		recordAndBroadcast(project.id, 'change', { rel, size: st.size, mtimeMs: Math.round(st.mtimeMs), sha256 }, origin);
	}

	function pollRoom(project, room) {
		const rootAbs = path.resolve(project.dir);
		room.gitignoreMatcher = createGitignoreMatcher(rootAbs);
		const seen = new Set();
		function walk(dir, prefix) {
			let entries;
			try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
			for (const e of entries) {
				if (e.isSymbolicLink()) continue;
				const rel = prefix ? `${prefix}/${e.name}` : e.name;
				if (shouldIgnore(rel, ignoreSet, room.gitignoreMatcher, e.isDirectory())) continue;
				const full = path.join(dir, e.name);
				if (e.isDirectory()) walk(full, rel);
				else if (e.isFile()) {
					seen.add(rel);
					try {
						const st = fs.statSync(full);
						if (st.size > maxFileBytes) continue;
						const quickPrev = room.snapshot.get(rel);
						const quickPrefix = `${st.size}:${Math.round(st.mtimeMs)}:`;
						if (!quickPrev || !quickPrev.startsWith(quickPrefix)) {
							checkFileChange(project, room, rel);
						}
					} catch { }
				}
			}
		}
		walk(rootAbs, '');
		for (const prevRel of [...room.snapshot.keys()]) {
			if (!seen.has(prevRel)) {
				checkFileChange(project, room, prevRel);
			}
		}
	}

	function ensureWatchRoom(project) {
		let room = watchRooms.get(project.id);
		if (room) return room;
		const snapshot = new Map();
		const manifest = scanManifest(project.id);
		for (const [rel, meta] of Object.entries(manifest.files)) {
			snapshot.set(rel, `${meta.size}:${meta.mtimeMs}:${meta.sha256}`);
		}
		room = {
			project,
			clients: new Set(),
			snapshot,
			recentClientWrites: new Map(),
			gitignoreMatcher: createGitignoreMatcher(path.resolve(project.dir)),
			watcher: null,
			pollTimer: null,
			pingTimer: null
		};
		try {
			// Recursive fs.watch works natively on Windows, macOS, and Node 20+ Linux.
			room.watcher = fs.watch(project.dir, { recursive: true }, (_event, filename) => {
				if (!filename) return;
				const rel = String(filename).replace(/\\/g, '/').replace(/^\/+/, '');
				if (rel === '.gitignore') {
					room.gitignoreMatcher = createGitignoreMatcher(path.resolve(project.dir));
				}
				if (!rel || shouldIgnore(rel, ignoreSet, room.gitignoreMatcher, false)) return;
				setTimeout(() => checkFileChange(project, room, rel), 80).unref?.();
			});
			room.watcher.on('error', (err) => log(`[sync] watcher error (${project.id}): ${err.message}`));
		} catch (e) {
			log(`[sync] recursive fs.watch unavailable for ${project.id}, falling back to polling: ${e.message}`);
		}
		// Lightweight safety poll catches nested directory events on older Linux kernels
		room.pollTimer = setInterval(() => pollRoom(project, room), 2500);
		room.pollTimer.unref?.();
		room.pingTimer = setInterval(() => {
			for (const c of room.clients) {
				try { c.write(': ping\n\n'); } catch { }
			}
		}, 20000);
		room.pingTimer.unref?.();
		watchRooms.set(project.id, room);
		return room;
	}

	function teardownWatchRoom(projectId) {
		const room = watchRooms.get(projectId);
		if (!room) return;
		try { room.watcher?.close(); } catch { }
		clearInterval(room.pollTimer);
		clearInterval(room.pingTimer);
		for (const c of room.clients) {
			try { c.end(); } catch { }
		}
		room.clients.clear();
		watchRooms.delete(projectId);
	}

	function subscribeEvents(projectId, req, res) {
		const project = getProject(projectId) || ensureProject({ id: projectId });
		const room = ensureWatchRoom(project);
		res.writeHead(200, {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-store',
			'Connection': 'keep-alive',
			'X-Accel-Buffering': 'no'
		});
		res.write(`event: hello\ndata: ${JSON.stringify({ projectId: project.id, remotePath: project.remotePath, serverTime: Date.now() })}\n\n`);
		room.clients.add(res);
		req.on('close', () => {
			room.clients.delete(res);
			if (room.clients.size === 0) {
				teardownWatchRoom(project.id);
			}
		});
	}

	function stopAllWatchers() {
		for (const id of [...watchRooms.keys()]) {
			teardownWatchRoom(id);
		}
	}

	return {
		ensureProject,
		getProject,
		listProjects,
		scanManifest,
		readFile,
		writeFile,
		deleteFile,
		applyBatchPush,
		readBatchFiles,
		subscribeEvents,
		stopAllWatchers,
		toVscodeRemotePath
	};
}

module.exports = {
	sha256Buffer,
	sha256File,
	normalizeRelPath,
	sanitizeProjectId,
	toVscodeRemotePath,
	parseGitignoreLines,
	createGitignoreMatcher,
	createSyncService
};

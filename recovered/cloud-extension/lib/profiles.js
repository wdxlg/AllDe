'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

function defaultStateDir() {
	return path.join(os.homedir(), '.opencode', 'cloud-mode');
}

function readJsonSafe(file, fallback) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return fallback;
	}
}

function writeJsonAtomic(file, obj, mode) {
	fs.mkdirSync(path.dirname(file), { recursive: true });
	const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
	fs.writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', mode ? { mode } : undefined);
	fs.renameSync(tmp, file);
}

function normalizeServerUrl(raw) {
	const s = String(raw || '').trim().replace(/\/+$/, '');
	if (!s) return '';
	let u;
	try { u = new URL(s); } catch {
		try { u = new URL('http://' + s); } catch { return ''; }
	}
	if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
	return u.origin + u.pathname.replace(/\/+$/, '');
}

function deriveProjectId(localPath) {
	const abs = path.resolve(String(localPath || 'workspace'));
	const base = path.basename(abs).replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[^A-Za-z0-9]+/, '').slice(0, 40) || 'project';
	const suffix = crypto.createHash('sha256').update(abs.toLowerCase()).digest('hex').slice(0, 8);
	return `${base}-${suffix}`;
}

function normalizeLocalKey(localPath) {
	const abs = path.resolve(String(localPath || ''));
	return process.platform === 'win32' ? abs.toLowerCase() : abs;
}

function createProfileStore({ stateDir = defaultStateDir(), secrets = null } = {}) {
	fs.mkdirSync(stateDir, { recursive: true });
	const stateFile = path.join(stateDir, 'state.json');
	const fallbackSecretsFile = path.join(stateDir, 'tokens.json');

	function load() {
		const raw = readJsonSafe(stateFile, {});
		return {
			activeProfileId: typeof raw.activeProfileId === 'string' ? raw.activeProfileId : 'default',
			profiles: raw.profiles && typeof raw.profiles === 'object' ? raw.profiles : {},
			mappings: raw.mappings && typeof raw.mappings === 'object' ? raw.mappings : {}
		};
	}

	function save(data) {
		writeJsonAtomic(stateFile, data);
	}

	function getProfile(id = 'default') {
		const st = load();
		const key = String(id || st.activeProfileId || 'default');
		return st.profiles[key] || null;
	}

	function upsertProfile({ id = 'default', name = '默认云服务器', serverUrl, allowInsecureTls = false }) {
		const norm = normalizeServerUrl(serverUrl);
		if (!norm) throw new Error('云服务器地址无效，请输入 http:// 或 https:// 开头的地址');
		const st = load();
		const key = String(id || 'default').replace(/[^A-Za-z0-9._-]+/g, '-') || 'default';
		st.profiles[key] = {
			id: key,
			name: String(name || key),
			serverUrl: norm,
			allowInsecureTls: !!allowInsecureTls,
			updatedAt: new Date().toISOString()
		};
		st.activeProfileId = key;
		save(st);
		return st.profiles[key];
	}

	async function setToken(profileId, token) {
		const key = `opencode.cloud.token.${profileId || 'default'}`;
		const val = String(token || '').trim();
		if (secrets && typeof secrets.store === 'function') {
			if (val) await secrets.store(key, val);
			else await secrets.delete(key);
		}
		// Keep a mode-0600 local fallback so headless / cross-window resolver always finds it
		const map = readJsonSafe(fallbackSecretsFile, {});
		if (val) map[profileId || 'default'] = val;
		else delete map[profileId || 'default'];
		writeJsonAtomic(fallbackSecretsFile, map, 0o600);
	}

	async function getToken(profileId) {
		const key = `opencode.cloud.token.${profileId || 'default'}`;
		if (secrets && typeof secrets.get === 'function') {
			try {
				const v = await secrets.get(key);
				if (v) return v;
			} catch { }
		}
		const map = readJsonSafe(fallbackSecretsFile, {});
		return String(map[profileId || 'default'] || '');
	}

	function setMapping({ localPath, profileId, projectId, remotePath }) {
		const st = load();
		const key = normalizeLocalKey(localPath);
		const entry = {
			localPath: path.resolve(localPath),
			profileId: String(profileId || 'default'),
			projectId: String(projectId),
			remotePath: String(remotePath),
			updatedAt: new Date().toISOString()
		};
		st.mappings[key] = entry;
		save(st);
		return entry;
	}

	function findMappingByLocal(localPath) {
		const st = load();
		return st.mappings[normalizeLocalKey(localPath)] || null;
	}

	function findMappingByRemote(profileId, remotePath) {
		const st = load();
		const normRemote = String(remotePath || '').replace(/\/+$/, '').toLowerCase();
		for (const m of Object.values(st.mappings)) {
			if (!m) continue;
			if (profileId && m.profileId !== profileId) continue;
			const mr = String(m.remotePath || '').replace(/\/+$/, '').toLowerCase();
			if (mr === normRemote) return m;
		}
		return null;
	}

	function listMappings() {
		const st = load();
		return Object.values(st.mappings).filter(Boolean);
	}

	function baselinePath(projectId) {
		const safe = String(projectId || 'default').replace(/[^A-Za-z0-9._-]+/g, '_');
		return path.join(stateDir, 'baselines', `${safe}.json`);
	}

	return {
		stateDir,
		load,
		getProfile,
		upsertProfile,
		setToken,
		getToken,
		setMapping,
		findMappingByLocal,
		findMappingByRemote,
		listMappings,
		baselinePath
	};
}

module.exports = {
	defaultStateDir,
	normalizeServerUrl,
	deriveProjectId,
	createProfileStore
};

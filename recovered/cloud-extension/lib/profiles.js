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

	function listProfiles() {
		const st = load();
		return Object.values(st.profiles || {})
			.filter(Boolean)
			.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
	}

	function setActiveProfile(id) {
		const st = load();
		const key = String(id || 'default');
		if (st.profiles[key] || key === 'default') {
			st.activeProfileId = key;
			save(st);
		}
		return st.profiles[key] || null;
	}

	function deleteProfile(id) {
		const st = load();
		const key = String(id || '');
		if (!key || !st.profiles[key]) return false;
		delete st.profiles[key];
		const remaining = Object.keys(st.profiles);
		if (st.activeProfileId === key) {
			st.activeProfileId = remaining[0] || 'default';
		}
		save(st);
		return true;
	}

	function upsertProfile(input = {}) {
		const st = load();
		const key = String(input.id || 'default').replace(/[^A-Za-z0-9._-]+/g, '-') || 'default';
		const prev = st.profiles[key] || {};
		const transport = input.transport || prev.transport || (input.sshHost ? 'ssh-tunnel' : 'direct');
		const sshHost = input.sshHost !== undefined ? String(input.sshHost).trim() : (prev.sshHost || '');
		const sshPort = input.sshPort !== undefined ? (Math.max(1, Math.min(65535, Number(input.sshPort) || 22))) : (prev.sshPort || 22);
		const sshUser = input.sshUser !== undefined ? (String(input.sshUser).trim() || 'root') : (prev.sshUser || 'root');
		const sshAuthType = input.sshAuthType || prev.sshAuthType || 'password';
		const sshKeyPath = input.sshKeyPath !== undefined ? String(input.sshKeyPath).trim() : (prev.sshKeyPath || '');
		const remoteDir = input.remoteDir !== undefined ? (String(input.remoteDir).trim() || '/opt/opencode-cloud') : (prev.remoteDir || '/opt/opencode-cloud');
		const remotePort = input.remotePort !== undefined ? (Math.max(1024, Math.min(65530, Number(input.remotePort) || 8760))) : (prev.remotePort || 8760);

		let serverUrl = input.serverUrl !== undefined ? normalizeServerUrl(input.serverUrl) : (prev.serverUrl || '');
		if (transport === 'direct' && !serverUrl && sshHost) {
			serverUrl = normalizeServerUrl(`http://${sshHost}:${remotePort}`);
		}
		if (transport === 'direct' && !serverUrl) {
			throw new Error('直连模式需要有效的云服务器地址（http:// 或 https:// 开头）');
		}
		if (transport === 'ssh-tunnel' && !sshHost) {
			throw new Error('SSH 隧道模式需要填写云服务器 IP 或域名');
		}

		st.profiles[key] = {
			id: key,
			name: String(input.name || prev.name || '默认云服务器'),
			transport,
			serverUrl,
			allowInsecureTls: input.allowInsecureTls !== undefined ? !!input.allowInsecureTls : !!prev.allowInsecureTls,
			sshHost,
			sshPort,
			sshUser,
			sshAuthType,
			sshKeyPath,
			remoteDir,
			remotePort,
			updatedAt: new Date().toISOString()
		};
		st.activeProfileId = key;
		save(st);
		return st.profiles[key];
	}

	async function setSecret(profileId, kind, value) {
		const pid = profileId || 'default';
		const storeKey = `opencode.cloud.${kind}.${pid}`;
		const fileKey = kind === 'token' ? pid : `${pid}:${kind}`;
		const val = String(value || '').trim();
		if (secrets && typeof secrets.store === 'function') {
			if (val) await secrets.store(storeKey, val);
			else await secrets.delete(storeKey);
		}
		const map = readJsonSafe(fallbackSecretsFile, {});
		if (val) map[fileKey] = val;
		else delete map[fileKey];
		writeJsonAtomic(fallbackSecretsFile, map, 0o600);
	}

	async function getSecret(profileId, kind) {
		const pid = profileId || 'default';
		const storeKey = `opencode.cloud.${kind}.${pid}`;
		const fileKey = kind === 'token' ? pid : `${pid}:${kind}`;
		if (secrets && typeof secrets.get === 'function') {
			try {
				const v = await secrets.get(storeKey);
				if (v) return v;
			} catch { }
		}
		const map = readJsonSafe(fallbackSecretsFile, {});
		return String(map[fileKey] || '');
	}

	async function setToken(profileId, token) {
		return setSecret(profileId, 'token', token);
	}

	async function getToken(profileId) {
		return getSecret(profileId, 'token');
	}

	async function setSshPassword(profileId, password) {
		return setSecret(profileId, 'sshpass', password);
	}

	async function getSshPassword(profileId) {
		return getSecret(profileId, 'sshpass');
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
		listProfiles,
		setActiveProfile,
		deleteProfile,
		upsertProfile,
		setToken,
		getToken,
		setSshPassword,
		getSshPassword,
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

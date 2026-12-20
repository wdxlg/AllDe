'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

function defaultStateDir() {
	return path.join(os.homedir(), '.allde', 'cloud-mode');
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

const SERVER_PRESETS = {
	'linux-root': {
		id: 'linux-root',
		label: 'Linux 通用 (LightNode / 腾讯 / 阿里 / Vultr)',
		serverPlatform: 'linux',
		sshUser: 'root',
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud'
	},
	'windows-admin': {
		id: 'windows-admin',
		label: 'Windows 云服务器 (LightNode / 腾讯 / 阿里)',
		serverPlatform: 'windows',
		sshUser: 'Administrator',
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: 'C:/AllDe-Cloud'
	},
	'linux-ubuntu': {
		id: 'linux-ubuntu',
		label: 'Ubuntu 非 root (腾讯云 Ubuntu / GCP)',
		serverPlatform: 'linux',
		sshUser: 'ubuntu',
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud'
	},
	'aws-ec2': {
		id: 'aws-ec2',
		label: 'AWS EC2 / Lightsail (ubuntu + 私钥)',
		serverPlatform: 'linux',
		sshUser: 'ubuntu',
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud'
	},
	'oracle-oci': {
		id: 'oracle-oci',
		label: 'Oracle 甲骨文云 (opc / ARM & x64)',
		serverPlatform: 'linux',
		sshUser: 'opc',
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud'
	},
	'macos-server': {
		id: 'macos-server',
		label: 'macOS 主机 (Mac mini / Apple Silicon & Intel)',
		serverPlatform: 'macos',
		sshUser: 'admin',
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '~/allde-cloud'
	}
};

/**
 * Parse flexible user-pasted SSH target strings such as:
 *   "1.2.3.4"
 *   "root@1.2.3.4:2222"
 *   "ssh -p 2222 ubuntu@1.2.3.4"
 *   "http://1.2.3.4:8760/"
 *   "[2001:db8::1]:22"
 */
function parseSshEndpointInput(rawHost, fallbackUser = '', fallbackPort = 0) {
	let s = String(rawHost || '').trim();
	let parsedUser = '';
	let parsedPort = 0;
	if (!s) {
		return { host: '', user: fallbackUser, port: fallbackPort };
	}
	if (/^ssh\s+/i.test(s)) {
		s = s.replace(/^ssh\s+/i, '').trim();
		const portFlag = /(?:^|\s)-p\s*(\d+)(?:\s|$)/.exec(s);
		if (portFlag) {
			parsedPort = Number(portFlag[1]) || 0;
			s = s.replace(portFlag[0], ' ').trim();
		}
		const tokens = s.split(/\s+/).filter((t) => t && !t.startsWith('-'));
		s = tokens[tokens.length - 1] || s;
	}
	if (/^https?:\/\//i.test(s)) {
		try {
			const u = new URL(s);
			if (u.username) parsedUser = decodeURIComponent(u.username);
			s = u.hostname.includes(':') ? `[${u.hostname}]` : u.hostname;
		} catch { }
	} else {
		s = s.replace(/\/+.*$/, '').trim();
		const at = s.lastIndexOf('@');
		if (at > 0) {
			parsedUser = s.slice(0, at).trim();
			s = s.slice(at + 1).trim();
		}
		const v6 = /^\[([^\]]+)\](?::(\d+))?$/.exec(s);
		if (v6) {
			s = v6[1];
			if (v6[2]) parsedPort = Number(v6[2]) || parsedPort;
		} else {
			const colonCount = (s.match(/:/g) || []).length;
			if (colonCount === 1) {
				const idx = s.indexOf(':');
				const maybePort = s.slice(idx + 1);
				if (/^\d{1,5}$/.test(maybePort)) {
					const p = Number(maybePort);
					// Only treat as SSH port if not the HTTP cloud-server port 8760 pasted by mistake, unless explicitly small/SSH port
					if (p !== 8760 && p >= 1 && p <= 65535) {
						parsedPort = p;
					}
					s = s.slice(0, idx);
				}
			}
		}
	}
	return {
		host: s.trim(),
		user: parsedUser || fallbackUser,
		port: parsedPort || fallbackPort
	};
}

function normalizeServerPlatform(val, sshUser = '', remoteDir = '') {
	const v = String(val || '').trim().toLowerCase();
	if (v === 'windows' || v === 'linux' || v === 'macos') return v;
	if (/^administrator$/i.test(String(sshUser || '').trim()) || /^[A-Za-z]:[\\/]/.test(String(remoteDir || '').trim())) {
		return 'windows';
	}
	return 'auto';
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
		const providerPreset = input.providerPreset !== undefined ? String(input.providerPreset || '').trim() : (prev.providerPreset || '');
		const presetDef = SERVER_PRESETS[providerPreset] || null;

		const rawHostInput = input.sshHost !== undefined ? String(input.sshHost).trim() : (prev.sshHost || '');
		const parsedEndpoint = parseSshEndpointInput(rawHostInput);
		const sshHost = parsedEndpoint.host;

		const defaultUser = presetDef ? presetDef.sshUser : (prev.sshUser || 'root');
		const sshUser = parsedEndpoint.user
			|| (input.sshUser !== undefined ? (String(input.sshUser).trim() || defaultUser) : defaultUser);
		const sshPort = parsedEndpoint.port
			|| (input.sshPort !== undefined ? (Math.max(1, Math.min(65535, Number(input.sshPort) || 22))) : (prev.sshPort || (presetDef ? presetDef.sshPort : 22)));
		const sshAuthType = input.sshAuthType || prev.sshAuthType || (presetDef ? presetDef.sshAuthType : 'password');
		const sshKeyPath = input.sshKeyPath !== undefined ? String(input.sshKeyPath).trim() : (prev.sshKeyPath || '');

		const serverPlatform = normalizeServerPlatform(
			input.serverPlatform !== undefined ? input.serverPlatform : (presetDef ? presetDef.serverPlatform : prev.serverPlatform),
			sshUser,
			input.remoteDir !== undefined ? input.remoteDir : prev.remoteDir
		);
		const defaultRemoteDir = serverPlatform === 'windows' ? 'C:/AllDe-Cloud' : serverPlatform === 'macos' ? '~/allde-cloud' : '/opt/allde-cloud';
		let remoteDir = input.remoteDir !== undefined ? String(input.remoteDir).trim() : (prev.remoteDir || '');
		if (!remoteDir || (serverPlatform === 'windows' && (remoteDir === '/opt/allde-cloud' || remoteDir === '~/allde-cloud')) || (serverPlatform === 'linux' && (/^C:\/AllDe-Cloud$/i.test(remoteDir) || remoteDir === '~/allde-cloud')) || (serverPlatform === 'macos' && (remoteDir === '/opt/allde-cloud' || /^C:\/AllDe-Cloud$/i.test(remoteDir)))) {
			remoteDir = defaultRemoteDir;
		}
		const remotePort = input.remotePort !== undefined ? (Math.max(1024, Math.min(65530, Number(input.remotePort) || 8760))) : (prev.remotePort || 8760);
		const rdpPort = input.rdpPort !== undefined ? (Math.max(1, Math.min(65535, Number(input.rdpPort) || 3389))) : (prev.rdpPort || 3389);

		let serverUrl = input.serverUrl !== undefined ? normalizeServerUrl(input.serverUrl) : (prev.serverUrl || '');
		if (transport === 'direct' && !serverUrl && sshHost) {
			const bracketHost = sshHost.includes(':') && !sshHost.startsWith('[') ? `[${sshHost}]` : sshHost;
			serverUrl = normalizeServerUrl(`http://${bracketHost}:${remotePort}`);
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
			providerPreset,
			serverPlatform,
			serverUrl,
			allowInsecureTls: input.allowInsecureTls !== undefined ? !!input.allowInsecureTls : !!prev.allowInsecureTls,
			sshHost,
			sshPort,
			sshUser,
			sshAuthType,
			sshKeyPath,
			remoteDir,
			remotePort,
			rdpPort,
			updatedAt: new Date().toISOString()
		};
		st.activeProfileId = key;
		save(st);
		return st.profiles[key];
	}

	async function setSecret(profileId, kind, value) {
		const pid = profileId || 'default';
		const storeKey = `allde.cloud.${kind}.${pid}`;
		const fileKey = kind === 'token' ? pid : `${pid}:${kind}`;
		const val = String(value || '').trim();
		if (secrets && typeof secrets.store === 'function') {
			if (val) await secrets.store(storeKey, val);
			else await secrets.delete(storeKey);
			// Purge any legacy plaintext copy from fallback file once safely stored in OS keychain
			if (fs.existsSync(fallbackSecretsFile)) {
				const map = readJsonSafe(fallbackSecretsFile, {});
				if (Object.prototype.hasOwnProperty.call(map, fileKey)) {
					delete map[fileKey];
					writeJsonAtomic(fallbackSecretsFile, map, 0o600);
				}
			}
			return;
		}
		const map = readJsonSafe(fallbackSecretsFile, {});
		if (val) map[fileKey] = val;
		else delete map[fileKey];
		writeJsonAtomic(fallbackSecretsFile, map, 0o600);
	}

	async function getSecret(profileId, kind) {
		const pid = profileId || 'default';
		const storeKey = `allde.cloud.${kind}.${pid}`;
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
		const norm = (v) => {
			let s = String(v || '');
			try { s = decodeURIComponent(s); } catch { }
			return s.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
		};
		const normRemote = norm(remotePath);
		for (const m of Object.values(st.mappings)) {
			if (!m) continue;
			if (profileId && m.profileId !== profileId) continue;
			if (norm(m.remotePath) === normRemote) return m;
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
	SERVER_PRESETS,
	defaultStateDir,
	normalizeServerUrl,
	parseSshEndpointInput,
	normalizeServerPlatform,
	deriveProjectId,
	createProfileStore
};

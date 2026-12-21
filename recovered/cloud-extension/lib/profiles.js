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

const PROVIDER_GROUPS = [
	{ id: 'cn', label: '国内云' },
	{ id: 'global', label: '海外 / VPS' },
	{ id: 'custom', label: '系统 / 直连' }
];

const SERVER_PRESETS = {
	aliyun: {
		id: 'aliyun',
		group: 'cn',
		mirrorRegion: 'cn',
		shortLabel: '阿里云',
		label: '阿里云 ECS / 轻量应用服务器',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'ecs-user', 'ubuntu', 'admin'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '阿里云默认放行 22 端口；部署自动优先走国内 npmmirror 镜像加速 Node 下载，非 root 镜像（ecs-user/ubuntu）会自动识别。'
	},
	tencent: {
		id: 'tencent',
		group: 'cn',
		mirrorRegion: 'cn',
		shortLabel: '腾讯云',
		label: '腾讯云 CVM / 轻量应用服务器',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'ubuntu',
		winUser: 'Administrator',
		fallbackUsers: ['ubuntu', 'lighthouse', 'root', 'debian'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '腾讯云支持 Ubuntu (ubuntu)、轻量 (lighthouse) 与 CentOS/Debian (root) 自动切换；国内镜像优先加速，支持一键切换 Windows Server。'
	},
	huawei: {
		id: 'huawei',
		group: 'cn',
		mirrorRegion: 'cn',
		shortLabel: '华为云',
		label: '华为云 ECS / 耀客服务器',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'linux', 'ubuntu'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '华为云 Linux 默认 root 登录；鲲鹏 ARM64 实例会自动识别 aarch64 并优先通过国内镜像安装 ARM64 Node 与远程宿主。'
	},
	volcengine: {
		id: 'volcengine',
		group: 'cn',
		mirrorRegion: 'cn',
		shortLabel: '火山引擎',
		label: '字节火山引擎 ECS',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'ubuntu', 'debian'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '火山引擎 ECS 默认支持 root SSH 登录，部署脚本会自动走国内镜像加速并注册 systemd 开机自启。'
	},
	lightnode: {
		id: 'lightnode',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: 'LightNode',
		label: 'LightNode 全球节点（Linux / Windows）',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'ubuntu', 'debian', 'centos', 'admin'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: 'LightNode 支持 Ubuntu 20.04+/Debian 10+/Alma·Rocky 8+/Alpine 3.16+ 与 Windows Server 2016–2025（1C2G 自动配 2GB Swap 防 OOM；注意勿选 CentOS 7/Ubuntu 18.04 等 glibc<2.28 旧镜像）。'
	},
	'aws-ec2': {
		id: 'aws-ec2',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: 'AWS EC2',
		label: 'AWS EC2 / Lightsail（私钥登录）',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'ubuntu',
		winUser: 'Administrator',
		fallbackUsers: ['ubuntu', 'ec2-user', 'admin', 'rocky', 'debian', 'root'],
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud',
		tip: '直接选择下载的 .pem 私钥即可（自动修复 Windows 私钥权限报错）；Ubuntu/Amazon Linux/Debian/Rocky 默认用户与 Graviton ARM64 全自动识别。'
	},
	'oracle-oci': {
		id: 'oracle-oci',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: '甲骨文 OCI',
		label: 'Oracle 甲骨文云（opc / ARM64 & x64）',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'opc',
		winUser: 'Administrator',
		fallbackUsers: ['opc', 'ubuntu', 'root'],
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud',
		tip: '甲骨文云 Oracle Linux (opc) 与 Ubuntu (ubuntu) 均自动识别，自动修复 .key 私钥权限；永久免费 ARM64 与 1GB 机型自动配 Swap。'
	},
	gcp: {
		id: 'gcp',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: 'Google GCP',
		label: 'Google Cloud Compute Engine',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'ubuntu',
		winUser: 'Administrator',
		fallbackUsers: ['ubuntu', 'debian', 'root'],
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud',
		tip: 'GCP 默认使用 SSH 私钥登录，请将 SSH 用户改为你在控制台配置的用户名并选择私钥（自动处理 Windows 权限）。'
	},
	azure: {
		id: 'azure',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: 'Azure',
		label: 'Microsoft Azure 虚拟机',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'azureuser',
		winUser: 'azureuser',
		fallbackUsers: ['azureuser', 'ubuntu', 'adminuser', 'root'],
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '/opt/allde-cloud',
		tip: 'Azure 虚拟机默认管理员常为 azureuser（非 root），部署脚本会自动处理 sudo / systemd-user 与私钥权限。'
	},
	'vultr-do': {
		id: 'vultr-do',
		group: 'global',
		mirrorRegion: 'global',
		shortLabel: 'Vultr / DO',
		label: 'Vultr / DigitalOcean / 搬瓦工等海外 VPS',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'ubuntu', 'linuxuser', 'debian'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '标准海外 VPS 填 IP 与密码/密钥即可一键部署；1GB–2GB 低配自动配 Swap，搬瓦工请改为后台自定义 SSH 端口。'
	},
	'linux-root': {
		id: 'linux-root',
		group: 'custom',
		mirrorRegion: 'global',
		shortLabel: 'Linux 通用',
		label: 'Linux 通用（Ubuntu / Debian / Alma / Alpine）',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: ['root', 'ubuntu', 'debian', 'ec2-user', 'opc', 'admin'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '支持 64 位 x64/ARM64（Ubuntu 20.04+/Debian 10+/Alma·Rocky 8+/openSUSE/Arch/Alpine 3.16+），自动补齐依赖、Swap 与开机自启。'
	},
	'windows-admin': {
		id: 'windows-admin',
		group: 'custom',
		mirrorRegion: 'global',
		shortLabel: 'Windows Server',
		label: 'Windows Server（2016 / 2019 / 2022 / 2025）',
		serverPlatform: 'windows',
		transport: 'ssh-tunnel',
		sshUser: 'Administrator',
		winUser: 'Administrator',
		fallbackUsers: ['Administrator', 'azureuser'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: 'C:/AllDe-Cloud',
		tip: '新开 Windows 服务器点一次「打开远程桌面并复制初始化命令」（PowerShell/CMD 通用编码命令，无乱码）启用 OpenSSH，之后全自动一键部署与开机自启。'
	},
	'macos-server': {
		id: 'macos-server',
		group: 'custom',
		mirrorRegion: 'global',
		shortLabel: 'macOS 主机',
		label: 'macOS 主机（Mac mini / Apple Silicon & Intel）',
		serverPlatform: 'macos',
		transport: 'ssh-tunnel',
		sshUser: 'admin',
		winUser: 'admin',
		fallbackUsers: ['admin', 'ec2-user', 'root'],
		sshPort: 22,
		sshAuthType: 'key',
		remoteDir: '~/allde-cloud',
		tip: '需在「系统设置 → 通用 → 共享」开启远程登录；部署会自动探测 Homebrew 路径并注册 launchd 开机自启。'
	},
	'direct-https': {
		id: 'direct-https',
		group: 'custom',
		mirrorRegion: 'global',
		shortLabel: 'Docker / 直连',
		label: 'Docker / Nginx / Cloudflare Tunnel 直连',
		serverPlatform: 'auto',
		transport: 'direct',
		sshUser: 'root',
		winUser: 'Administrator',
		fallbackUsers: [],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: '适用于通过 Docker、Nginx/Caddy HTTPS 反代、Cloudflare Tunnel 或 Tailscale 暴露的服务，填地址与 Token 即可直连。'
	},
	// Backwards-compatible alias for older saved profiles
	'linux-ubuntu': {
		id: 'linux-ubuntu',
		hidden: true,
		group: 'cn',
		mirrorRegion: 'cn',
		shortLabel: 'Ubuntu',
		label: 'Ubuntu 非 root（ubuntu）',
		serverPlatform: 'linux',
		transport: 'ssh-tunnel',
		sshUser: 'ubuntu',
		winUser: 'Administrator',
		fallbackUsers: ['ubuntu', 'root'],
		sshPort: 22,
		sshAuthType: 'password',
		remoteDir: '/opt/allde-cloud',
		tip: 'Ubuntu 非 root 账号预设，无免密 sudo 时自动安装至用户主目录并配置 systemd-user/cron 自启。'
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
function isPlaceholderHost(raw) {
	const s = String(raw || '').trim();
	return !s || s === '0.0.0.0' || s === '::' || s === '[::]';
}

function parseSshEndpointInput(rawHost, fallbackUser = '', fallbackPort = 0) {
	let s = String(rawHost || '').trim();
	let parsedUser = '';
	let parsedPort = 0;
	if (isPlaceholderHost(s)) {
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
		host: isPlaceholderHost(s) ? '' : s.trim(),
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

	function sanitizeLoadedProfile(p) {
		if (!p || typeof p !== 'object') return null;
		if (isPlaceholderHost(p.sshHost)) {
			return { ...p, sshHost: '' };
		}
		return p;
	}

	function getProfile(id = 'default') {
		const st = load();
		const key = String(id || st.activeProfileId || 'default');
		return sanitizeLoadedProfile(st.profiles[key] || null);
	}

	function listProfiles() {
		const st = load();
		return Object.values(st.profiles || {})
			.map(sanitizeLoadedProfile)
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
		if (transport === 'direct' && !serverUrl && !input.allowEmptyHost) {
			throw new Error('直连模式需要有效的云服务器地址（http:// 或 https:// 开头）');
		}
		if (transport === 'ssh-tunnel' && !sshHost && !input.allowEmptyHost) {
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

	async function setResidentKey(profileId, key) {
		return setSecret(profileId, 'residentKey', key);
	}

	async function getResidentKey(profileId) {
		return getSecret(profileId, 'residentKey');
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
		setResidentKey,
		getResidentKey,
		setMapping,
		findMappingByLocal,
		findMappingByRemote,
		listMappings,
		baselinePath
	};
}

module.exports = {
	PROVIDER_GROUPS,
	SERVER_PRESETS,
	defaultStateDir,
	isPlaceholderHost,
	normalizeServerUrl,
	parseSshEndpointInput,
	normalizeServerPlatform,
	deriveProjectId,
	createProfileStore
};

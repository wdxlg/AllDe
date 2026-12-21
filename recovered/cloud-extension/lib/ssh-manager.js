'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const net = require('node:net');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { parseSshEndpointInput, SERVER_PRESETS, defaultStateDir } = require('./profiles.js');

const NODE_LTS_VERSION = 'v22.14.0';

function isCnMirrorPreferred(cfg, envInfo = null) {
	const preset = cfg && cfg.providerPreset ? SERVER_PRESETS[cfg.providerPreset] : null;
	if (preset && preset.mirrorRegion === 'cn') return true;
	if (envInfo && envInfo.remoteTz && /^(CST|\+0800|Asia\/Shanghai|Asia\/Chongqing|Asia\/Beijing)$/i.test(String(envInfo.remoteTz).trim())) {
		return true;
	}
	return false;
}

/**
 * Windows OpenSSH strictly rejects downloaded `.pem`/`.key` files whose inherited ACLs
 * allow `Users` or `Authenticated Users`. Copy into `~/.allde/cloud-mode/keys/` and lock
 * down permissions (without altering the user's original key file).
 */
function prepareSafeSshKey(rawKeyPath, stateDir = defaultStateDir()) {
	const orig = String(rawKeyPath || '').trim();
	if (!orig) return '';
	let st;
	try {
		st = fs.statSync(orig);
		if (!st.isFile()) return orig;
	} catch {
		return orig;
	}
	try {
		const keysDir = path.join(stateDir, 'keys');
		fs.mkdirSync(keysDir, { recursive: true, mode: 0o700 });
		const digest = crypto.createHash('sha256').update(path.resolve(orig)).digest('hex').slice(0, 16);
		const staged = path.join(keysDir, `${digest}.key`);
		let needWrite = true;
		try {
			const sst = fs.statSync(staged);
			if (sst.isFile() && sst.size === st.size && Math.abs(sst.mtimeMs - st.mtimeMs) < 1500) {
				needWrite = false;
			}
		} catch { }
		if (needWrite) {
			if (fs.existsSync(staged)) {
				try { fs.chmodSync(staged, 0o600); } catch { }
				if (process.platform === 'win32') {
					try {
						const who = process.env.USERNAME || os.userInfo().username;
						cp.spawnSync('icacls.exe', [staged, '/grant:r', `${who}:F`], { stdio: 'ignore', windowsHide: true });
					} catch { }
				}
			}
			const content = fs.readFileSync(orig);
			fs.writeFileSync(staged, content, { mode: 0o600 });
			try { fs.utimesSync(staged, st.atime, st.mtime); } catch { }
		}
		if (process.platform === 'win32') {
			const user = process.env.USERDOMAIN && process.env.USERNAME
				? `${process.env.USERDOMAIN}\\${process.env.USERNAME}`
				: (process.env.USERNAME || os.userInfo().username);
			const res = cp.spawnSync('icacls.exe', [staged, '/inheritance:r', '/grant:r', `${user}:F`], {
				stdio: 'ignore',
				windowsHide: true
			});
			if (res.status !== 0 && process.env.USERNAME) {
				cp.spawnSync('icacls.exe', [staged, '/inheritance:r', '/grant:r', `${process.env.USERNAME}:F`], {
					stdio: 'ignore',
					windowsHide: true
				});
			}
		} else {
			fs.chmodSync(staged, 0o600);
		}
		return staged;
	} catch {
		return orig;
	}
}

function extractCloudInitRedirectUser(text) {
	const m = /Please login as the user ["']?([A-Za-z0-9._-]+)["']? rather than/i.exec(String(text || ''));
	return m ? m[1] : '';
}

function parseGlibcVersion(raw) {
	const m = /(\d+)\.(\d+)/.exec(String(raw || ''));
	if (!m) return null;
	return { major: Number(m[1]), minor: Number(m[2]), text: `${m[1]}.${m[2]}` };
}

function validatePosixPreflight(envInfo) {
	if (!envInfo || envInfo.kind !== 'posix') return { warnings: [] };
	const warnings = [];
	const osName = String(envInfo.remoteOs || '');
	const arch = String(envInfo.remoteArch || '');
	if (osName !== 'Linux' && osName !== 'Darwin') {
		throw new Error(`检测到不支持的远端系统（${osName || '未知'}）。AllDe 云服务器支持 64 位 Linux（Ubuntu / Debian / AlmaLinux / Rocky / Alpine 等）、Windows Server（2016–2025）与 macOS。`);
	}
	if (!/^(x86_64|amd64|aarch64|arm64)$/i.test(arch)) {
		throw new Error(`检测到不支持的 CPU 架构（${arch || '未知'}）。VS Code Remote 宿主仅支持 64 位 x86_64 (amd64) 与 ARM64 (aarch64)。`);
	}
	if (osName === 'Linux' && !envInfo.isAlpine && envInfo.glibcVer) {
		const gv = parseGlibcVersion(envInfo.glibcVer);
		if (gv && (gv.major < 2 || (gv.major === 2 && gv.minor < 28))) {
			const distroLabel = envInfo.remoteDistro || '当前 Linux 镜像';
			throw new Error(`${distroLabel} 的 glibc 版本为 ${gv.text}（低于 2.28），Node.js 22 与 VS Code 远程宿主均要求 glibc ≥ 2.28。请在云厂商后台重装为 Ubuntu 20.04/22.04/24.04、Debian 10/11/12、AlmaLinux/Rocky 8/9、Alpine 3.16+ 或 Windows Server 2016–2025。`);
		}
	}
	if (Number.isFinite(envInfo.diskFreeMb) && envInfo.diskFreeMb > 0 && envInfo.diskFreeMb < 600) {
		throw new Error(`服务器剩余磁盘空间不足（仅剩 ${envInfo.diskFreeMb} MB，至少需要 600 MB 用于部署云端服务与 VS Code 远程宿主）。请清理空间或扩容磁盘后重试。`);
	}
	if (Number.isFinite(envInfo.memMb) && envInfo.memMb > 0 && envInfo.memMb < 768) {
		warnings.push(`服务器物理内存仅 ${envInfo.memMb} MB（建议 ≥ 2 GB），运行大型项目或 AI 扩展时可能触发 OOM。`);
	}
	return { warnings };
}

function findLocalSshKeys() {
	const sshDir = path.join(os.homedir(), '.ssh');
	const names = ['id_ed25519', 'id_rsa', 'id_ecdsa', 'id_dsa'];
	const found = [];
	try {
		for (const n of names) {
			const full = path.join(sshDir, n);
			try {
				if (fs.existsSync(full) && fs.statSync(full).isFile()) found.push(full);
			} catch { }
		}
		if (fs.existsSync(sshDir)) {
			for (const entry of fs.readdirSync(sshDir)) {
				if (/\.(pem|key)$/i.test(entry)) {
					const full = path.join(sshDir, entry);
					try {
						if (fs.statSync(full).isFile() && !found.includes(full)) found.push(full);
					} catch { }
				}
			}
		}
	} catch { }
	return found;
}

function findSshBinary() {
	if (process.platform === 'win32') {
		const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
		if (fs.existsSync(sys)) return sys;
	}
	return 'ssh';
}

function findSshKeygenBinary() {
	if (process.platform === 'win32') {
		const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh-keygen.exe');
		if (fs.existsSync(sys)) return sys;
	}
	return 'ssh-keygen';
}

function findTarBinary() {
	if (process.platform === 'win32') {
		const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
		if (fs.existsSync(sys)) return sys;
	}
	return 'tar';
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

function waitPortOpen(port, timeoutMs = 35000, isAlive = () => true) {
	const started = Date.now();
	return new Promise((resolve, reject) => {
		const probe = () => {
			if (!isAlive()) return reject(new Error('SSH 隧道进程提前退出，请检查服务器地址、用户名、密码或密钥'));
			const sock = net.connect(port, '127.0.0.1');
			sock.once('connect', () => {
				sock.destroy();
				resolve();
			});
			sock.once('error', () => {
				sock.destroy();
				if (Date.now() - started > timeoutMs) {
					return reject(new Error('等待 SSH 加密隧道就绪超时'));
				}
				setTimeout(probe, 120);
			});
		};
		probe();
	});
}

/**
 * Create an ephemeral SSH_ASKPASS helper script that prints process.env.ALLDE_SSH_PASS
 * using Node.js — handles every special character cleanly and never writes the password to disk.
 */
function createAskpassHelper(nodeExe = process.execPath) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-askpass-'));
	const isWin = process.platform === 'win32';
	const file = path.join(dir, isWin ? 'askpass.cmd' : 'askpass.sh');
	const expr = "process.stdout.write((process.env.ALLDE_SSH_PASS||process.env.OPENCODE_SSH_PASS||'')+'\\n')";
	if (isWin) {
		const script = `@echo off\r\n"${nodeExe}" -e "${expr}"\r\n`;
		fs.writeFileSync(file, script, { mode: 0o700 });
	} else {
		const script = `#!/bin/sh\nexec "${nodeExe}" -e "${expr}"\n`;
		fs.writeFileSync(file, script, { mode: 0o700 });
	}
	return {
		file,
		cleanup() {
			try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
		}
	};
}

function normalizeSshTarget(cfg) {
	const parsed = parseSshEndpointInput(cfg.sshHost, String(cfg.sshUser || 'root').trim() || 'root', Number(cfg.sshPort) || 22);
	const host = parsed.host;
	const user = parsed.user || 'root';
	const port = Math.max(1, Math.min(65535, Number(parsed.port) || 22));
	return { host, user, port };
}

function isPrivateOrBypassedHost(rawHost, extraBypass = '') {
	const host = String(rawHost || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
	if (!host || host === 'localhost' || host === '0.0.0.0' || host === '::1' || host === '::' || host.endsWith('.local') || host.endsWith('.localhost')) {
		return true;
	}
	const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
	if (ipv4) {
		const a = Number(ipv4[1]);
		const b = Number(ipv4[2]);
		if (a === 127 || a === 10 || a === 0) return true;
		if (a === 192 && b === 168) return true;
		if (a === 169 && b === 254) return true;
		if (a === 172 && b >= 16 && b <= 31) return true;
		if (a === 100 && b >= 64 && b <= 127) return true; // Tailscale / CGNAT
	}
	if (host.includes(':')) {
		if (host === '::1' || host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
			return true;
		}
	}
	if (extraBypass) {
		const rules = String(extraBypass).split(/[,;]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
		for (const rawRule of rules) {
			if (rawRule === '*') return true;
			if (rawRule === '<local>') {
				if (!host.includes('.') && !host.includes(':')) return true;
				continue;
			}
			const rule = !rawRule.startsWith('[') && (rawRule.match(/:/g) || []).length === 1
				? rawRule.replace(/:\d+$/, '')
				: rawRule.replace(/^\[|\]$/g, '');
			if (!rule) continue;
			if (rule.startsWith('.') && !rule.includes('*')) {
				if (host === rule.slice(1) || host.endsWith(rule)) return true;
				continue;
			}
			if (rule.includes('*')) {
				const reStr = '^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$';
				try {
					if (new RegExp(reStr, 'i').test(host)) return true;
				} catch { }
				continue;
			}
			if (host === rule || host.endsWith('.' + rule)) return true;
		}
	}
	return false;
}

function parseProxySpec(raw, defaultProtocol = 'http') {
	let spec = String(raw || '').trim();
	if (!spec) return null;
	let protoHint = defaultProtocol;
	if (spec.includes('=') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(spec)) {
		const map = {};
		for (const part of spec.split(';')) {
			const eq = part.indexOf('=');
			if (eq > 0) {
				const k = part.slice(0, eq).trim().toLowerCase();
				const v = part.slice(eq + 1).trim();
				if (k && v) map[k] = v;
			}
		}
		if (map.https) { spec = map.https; protoHint = 'http'; }
		else if (map.http) { spec = map.http; protoHint = 'http'; }
		else if (map.socks5) { spec = map.socks5; protoHint = 'socks5'; }
		else if (map.socks) { spec = map.socks; protoHint = 'socks5'; }
		else return null;
	}
	if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(spec)) {
		spec = `${protoHint}://${spec}`;
	}
	let u;
	try {
		u = new URL(spec);
	} catch {
		return null;
	}
	const scheme = String(u.protocol || '').replace(/:$/, '').toLowerCase();
	let protocol = '';
	if (scheme === 'http' || scheme === 'https') protocol = 'http';
	else if (scheme === 'socks5' || scheme === 'socks5h' || scheme === 'socks') protocol = 'socks5';
	else return null;

	const host = String(u.hostname || '').replace(/^\[|\]$/g, '').trim();
	const port = Number(u.port);
	if (!host || !Number.isInteger(port) || port < 1 || port > 65535) return null;
	const username = u.username ? decodeURIComponent(u.username) : '';
	const password = u.password ? decodeURIComponent(u.password) : '';
	return {
		protocol,
		host,
		port,
		username,
		password,
		label: `${protocol}://${host}:${port}`
	};
}

let cachedWinRegProxy = { ts: 0, value: null };
function readWindowsRegistryProxy() {
	if (process.platform !== 'win32') return null;
	const now = Date.now();
	if (now - cachedWinRegProxy.ts < 15000) {
		return cachedWinRegProxy.value;
	}
	let value = null;
	try {
		const res = cp.spawnSync('reg.exe', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'], {
			encoding: 'utf8',
			timeout: 2500,
			windowsHide: true
		});
		if (res && res.status === 0 && res.stdout) {
			const out = res.stdout;
			const enabled = /^\s*ProxyEnable\s+REG_DWORD\s+(?:0x0*1|1)\s*$/im.test(out);
			const srvMatch = /^\s*ProxyServer\s+REG_SZ\s+([^\r\n]+)/im.exec(out);
			const ovrMatch = /^\s*ProxyOverride\s+REG_SZ\s+([^\r\n]+)/im.exec(out);
			if (enabled && srvMatch && srvMatch[1].trim()) {
				value = {
					enabled: true,
					server: srvMatch[1].trim(),
					override: ovrMatch ? ovrMatch[1].trim() : ''
				};
			}
		}
	} catch { }
	cachedWinRegProxy = { ts: now, value };
	return value;
}

function detectSystemProxyForHost(rawTargetHost, { env = process.env, platform = process.platform, winRegReader = null } = {}) {
	const targetHost = String(rawTargetHost || '').trim().replace(/^\[|\]$/g, '');
	if (!targetHost) return null;
	const noProxy = [env.NO_PROXY, env.no_proxy].filter(Boolean).join(',');
	if (isPrivateOrBypassedHost(targetHost, noProxy)) return null;

	const envRaw = env.ALLDE_SSH_PROXY || env.ALL_PROXY || env.all_proxy || env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy || '';
	if (envRaw) {
		const lowered = String(envRaw).trim().toLowerCase();
		if (lowered === 'direct' || lowered === 'none' || lowered === 'off' || lowered === '0') return null;
		const parsed = parseProxySpec(envRaw, 'http');
		if (parsed && parsed.host.toLowerCase() !== targetHost.toLowerCase()) {
			return { ...parsed, source: 'env' };
		}
	}

	if (platform === 'win32') {
		const reg = winRegReader ? winRegReader() : readWindowsRegistryProxy();
		if (reg && reg.enabled && reg.server) {
			const combinedBypass = [noProxy, reg.override || ''].filter(Boolean).join(';');
			if (isPrivateOrBypassedHost(targetHost, combinedBypass)) return null;
			const parsed = parseProxySpec(reg.server, 'http');
			if (parsed && parsed.host.toLowerCase() !== targetHost.toLowerCase()) {
				return { ...parsed, source: 'win-registry' };
			}
		}
	}
	return null;
}

function buildProxyBridgeSource(cfgObj) {
	return [
		"'use strict';",
		"const net = require('node:net');",
		`const CFG = ${JSON.stringify(cfgObj)};`,
		"const targetHost = String(process.argv[2] || '').trim();",
		"const targetPort = Number(process.argv[3]) || 22;",
		"if (!targetHost) process.exit(1);",
	"const rawAuth = String(process.env.ALLDE_PROXY_AUTH || '');",
	"let authUser = '', authPass = '';",
	"if (rawAuth) { const idx = rawAuth.indexOf(':'); if (idx >= 0) { authUser = rawAuth.slice(0, idx); authPass = rawAuth.slice(idx + 1); } else { authUser = rawAuth; } }",
	"let committedSock = null;",
	"let activeTrySock = null;",
	"let stdinEnded = false;",
	"let remoteClosing = false;",
	"let exitTimer = null;",
	"const clientInitChunks = [];",
	"function scheduleGracefulExit(ms) {",
	"  if (stdinEnded) process.exit(0);",
	"  if (!exitTimer) { exitTimer = setTimeout(() => process.exit(0), ms); if (exitTimer.unref) exitTimer.unref(); }",
	"}",
	"process.stdin.on('data', (chunk) => {",
	"  if (committedSock) {",
	"    if (!remoteClosing && committedSock.writable && !committedSock.destroyed) {",
	"      try { if (!committedSock.write(chunk)) process.stdin.pause(); } catch {}",
	"    }",
	"  } else {",
	"    if (clientInitChunks.length < 64) clientInitChunks.push(chunk);",
	"    if (activeTrySock && activeTrySock.tunnelHandshakeDone && !activeTrySock.destroyed) {",
	"      try { activeTrySock.write(chunk); } catch {}",
	"    }",
	"  }",
	"});",
	"process.stdin.on('end', () => {",
	"  stdinEnded = true;",
	"  if (committedSock && !committedSock.destroyed) { try { committedSock.end(); } catch {} }",
	"  if (remoteClosing) process.exit(0);",
	"});",
	"process.stdin.on('close', () => { stdinEnded = true; if (remoteClosing) process.exit(0); });",
	"process.stdin.on('error', () => process.exit(0));",
	"process.stdout.on('error', () => process.exit(0));",
	"",
	"function commitSocket(sock, initialServerData) {",
	"  committedSock = sock;",
	"  activeTrySock = null;",
	"  sock.setTimeout(0);",
	"  try { sock.setNoDelay(true); sock.setKeepAlive(true, 10000); } catch {}",
	"  sock.on('drain', () => { if (!remoteClosing) process.stdin.resume(); });",
	"  process.stdout.on('drain', () => { if (!sock.destroyed) sock.resume(); });",
	"  if (initialServerData && initialServerData.length) {",
	"    if (!process.stdout.write(initialServerData)) sock.pause();",
	"  }",
	"  sock.on('data', (chunk) => {",
	"    if (!process.stdout.write(chunk)) sock.pause();",
	"  });",
	"  const beginTeardown = (graceMs) => {",
	"    if (remoteClosing) return;",
	"    remoteClosing = true;",
	"    try { process.stdout.end(); } catch {}",
	"    try { process.stdin.resume(); } catch {}",
	"    scheduleGracefulExit(graceMs);",
	"  };",
	"  sock.on('end', () => beginTeardown(800));",
	"  sock.on('close', () => beginTeardown(500));",
	"  sock.on('error', () => beginTeardown(350));",
	"  if (stdinEnded) { try { sock.end(); } catch {} }",
	"}",
	"",
	"function tryHttpProxy() {",
	"  return new Promise((resolve, reject) => {",
	"    const sock = net.connect({ host: CFG.host, port: CFG.port, allowHalfOpen: true });",
	"    activeTrySock = sock;",
	"    let done = false, stage = 'hdr', buf = Buffer.alloc(0);",
	"    const fail = (err) => { if (done) return; done = true; clearTimeout(timer); sock.removeAllListeners(); sock.on('error', () => {}); try { sock.destroy(); } catch {} reject(err); };",
	"    const timer = setTimeout(() => fail(new Error('Proxy timeout')), CFG.timeoutMs || 6000);",
	"    sock.once('connect', () => {",
	"      const fmtHost = targetHost.includes(':') && !targetHost.startsWith('[') ? `[${targetHost}]` : targetHost;",
	"      const authHdr = authUser ? ('Proxy-Authorization: Basic ' + Buffer.from(`${authUser}:${authPass}`).toString('base64') + '\\r\\n') : '';",
	"      sock.write(`CONNECT ${fmtHost}:${targetPort} HTTP/1.1\\r\\nHost: ${fmtHost}:${targetPort}\\r\\nProxy-Connection: keep-alive\\r\\n${authHdr}\\r\\n`);",
	"    });",
	"    sock.on('data', (c) => {",
	"      if (done) return;",
	"      if (stage === 'hdr') {",
	"        buf = buf.length ? Buffer.concat([buf, c]) : c;",
	"        const idx = buf.indexOf('\\r\\n\\r\\n');",
	"        if (idx === -1) { if (buf.length > 16384) fail(new Error('Proxy header overflow')); return; }",
	"        const head = buf.subarray(0, idx).toString('utf8');",
	"        const rest = buf.subarray(idx + 4);",
	"        buf = Buffer.alloc(0);",
	"        const statusLine = head.split('\\r\\n')[0] || '';",
	"        if (!/^HTTP\\/1\\.[01]\\s+200\\b/i.test(statusLine)) return fail(new Error('Proxy rejected: ' + statusLine));",
	"        sock.tunnelHandshakeDone = true;",
	"        if (clientInitChunks.length) sock.write(Buffer.concat(clientInitChunks));",
	"        if (rest.length > 0) {",
	"          done = true; clearTimeout(timer); sock.removeAllListeners(); resolve({ sock, initialServerData: rest });",
	"        } else {",
	"          stage = 'banner';",
	"        }",
	"      } else {",
	"        if (c.length > 0) {",
	"          done = true; clearTimeout(timer); sock.removeAllListeners(); resolve({ sock, initialServerData: c });",
	"        }",
	"      }",
	"    });",
	"    sock.once('error', fail);",
	"    sock.once('end', () => fail(new Error('Proxy closed before banner')));",
	"    sock.once('close', () => fail(new Error('Proxy closed')));",
	"  });",
	"}",
	"",
	"function trySocks5Proxy() {",
	"  return new Promise((resolve, reject) => {",
	"    const sock = net.connect({ host: CFG.host, port: CFG.port, allowHalfOpen: true });",
	"    activeTrySock = sock;",
	"    let done = false, stage = 'greet', buf = Buffer.alloc(0);",
	"    const fail = (err) => { if (done) return; done = true; clearTimeout(timer); sock.removeAllListeners(); sock.on('error', () => {}); try { sock.destroy(); } catch {} reject(err); };",
	"    const timer = setTimeout(() => fail(new Error('SOCKS5 timeout')), CFG.timeoutMs || 6000);",
	"    const sendConnect = () => {",
	"      const ipKind = net.isIP(targetHost);",
	"      let addrBuf;",
	"      if (ipKind === 4) {",
	"        addrBuf = Buffer.from([0x01, ...targetHost.split('.').map((x) => Number(x))]);",
	"      } else {",
	"        const db = Buffer.from(targetHost, 'utf8');",
	"        addrBuf = Buffer.concat([Buffer.from([0x03, db.length]), db]);",
	"      }",
	"      const portBuf = Buffer.from([(targetPort >> 8) & 0xff, targetPort & 0xff]);",
	"      stage = 'req';",
	"      sock.write(Buffer.concat([Buffer.from([0x05, 0x01, 0x00]), addrBuf, portBuf]));",
	"    };",
	"    sock.once('connect', () => {",
	"      sock.write(authUser ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]));",
	"    });",
	"    sock.on('data', (c) => {",
	"      if (done) return;",
	"      if (stage === 'banner') {",
	"        if (c.length > 0) { done = true; clearTimeout(timer); sock.removeAllListeners(); resolve({ sock, initialServerData: c }); }",
	"        return;",
	"      }",
	"      buf = buf.length ? Buffer.concat([buf, c]) : c;",
	"      while (!done) {",
	"        if (stage === 'greet') {",
	"          if (buf.length < 2) return;",
	"          if (buf[0] !== 0x05) return fail(new Error('Bad SOCKS5 version'));",
	"          const m = buf[1]; buf = buf.subarray(2);",
	"          if (m === 0x00) { sendConnect(); }",
	"          else if (m === 0x02 && authUser) {",
	"            const ub = Buffer.from(authUser, 'utf8'), pb = Buffer.from(authPass, 'utf8');",
	"            stage = 'auth';",
	"            sock.write(Buffer.concat([Buffer.from([0x01, ub.length]), ub, Buffer.from([pb.length]), pb]));",
	"          } else return fail(new Error('SOCKS5 auth unsupported'));",
	"        } else if (stage === 'auth') {",
	"          if (buf.length < 2) return;",
	"          const ok = buf[1] === 0x00; buf = buf.subarray(2);",
	"          if (!ok) return fail(new Error('SOCKS5 auth rejected'));",
	"          sendConnect();",
	"        } else if (stage === 'req') {",
	"          if (buf.length < 5) return;",
	"          if (buf[1] !== 0x00) return fail(new Error('SOCKS5 connect rejected: ' + buf[1]));",
	"          const atyp = buf[3];",
	"          const need = atyp === 1 ? 10 : atyp === 4 ? 22 : atyp === 3 ? (7 + buf[4]) : -1;",
	"          if (need < 0) return fail(new Error('SOCKS5 bad atyp'));",
	"          if (buf.length < need) return;",
	"          const rest = buf.subarray(need); buf = Buffer.alloc(0);",
	"          sock.tunnelHandshakeDone = true;",
	"          if (clientInitChunks.length) sock.write(Buffer.concat(clientInitChunks));",
	"          if (rest.length > 0) {",
	"            done = true; clearTimeout(timer); sock.removeAllListeners(); resolve({ sock, initialServerData: rest });",
	"            return;",
	"          }",
	"          stage = 'banner';",
	"          return;",
	"        } else return;",
	"      }",
	"    });",
	"    sock.once('error', fail);",
	"    sock.once('end', () => fail(new Error('SOCKS5 closed before banner')));",
	"    sock.once('close', () => fail(new Error('SOCKS5 closed')));",
	"  });",
	"}",
	"",
	"function connectDirect() {",
	"  return new Promise((resolve, reject) => {",
	"    const sock = net.connect({ host: targetHost, port: targetPort, allowHalfOpen: true });",
	"    activeTrySock = sock;",
	"    let done = false;",
	"    const fail = (err) => { if (done) return; done = true; clearTimeout(timer); sock.removeAllListeners(); sock.on('error', () => {}); try { sock.destroy(); } catch {} reject(err); };",
	"    const timer = setTimeout(() => fail(new Error('Direct connect timeout')), 28000);",
	"    sock.once('connect', () => {",
	"      done = true; clearTimeout(timer); sock.removeAllListeners();",
	"      if (clientInitChunks.length) sock.write(Buffer.concat(clientInitChunks));",
	"      clientInitChunks.length = 0;",
	"      resolve({ sock, initialServerData: null });",
	"    });",
	"    sock.once('error', fail);",
	"    sock.once('close', () => fail(new Error('Direct socket closed')));",
	"  });",
	"}",
	"",
	"(async () => {",
	"  try {",
	"    const res = CFG.protocol === 'socks5' ? await trySocks5Proxy() : await tryHttpProxy();",
	"    clientInitChunks.length = 0;",
	"    commitSocket(res.sock, res.initialServerData);",
	"  } catch (proxyErr) {",
	"    if (CFG.allowDirectFallback === false) {",
	"      process.stderr.write((proxyErr && proxyErr.message ? proxyErr.message : String(proxyErr)) + '\\n');",
	"      process.exit(1);",
	"      return;",
	"    }",
	"    try {",
	"      const direct = await connectDirect();",
	"      commitSocket(direct.sock, direct.initialServerData);",
	"    } catch (directErr) {",
		"      process.stderr.write((directErr && directErr.message ? directErr.message : String(directErr)) + '\\n');",
		"      process.exit(1);",
		"    }",
		"  }",
		"})();"
	].join('\n');
}

function createProxyBridgeHelper(proxyInfo, { nodeExe = process.execPath, allowDirectFallback = true, timeoutMs = 6000 } = {}) {
	if (!proxyInfo || !proxyInfo.host || !proxyInfo.port) return null;
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-ssh-proxy-'));
	const scriptFile = path.join(dir, 'bridge.js');
	const cfgObj = {
		protocol: proxyInfo.protocol || 'http',
		host: proxyInfo.host,
		port: Number(proxyInfo.port),
		allowDirectFallback: allowDirectFallback !== false,
		timeoutMs: Number(timeoutMs) || 6000
	};
	fs.writeFileSync(scriptFile, buildProxyBridgeSource(cfgObj), { mode: 0o700 });
	const exeFwd = String(nodeExe).replace(/\\/g, '/');
	const scriptFwd = scriptFile.replace(/\\/g, '/');
	const proxyCommand = `"${exeFwd}" "${scriptFwd}" %h %p`;
	const proxyAuth = proxyInfo.username ? `${proxyInfo.username}:${proxyInfo.password || ''}` : '';
	return {
		file: scriptFile,
		proxyCommand,
		proxyAuth,
		proxyInfo,
		cleanup() {
			try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
		}
	};
}

function prepareSshProxyHelper(cfg, opts = {}) {
	if (!cfg || opts.disableProxy === true) return null;
	let host = '';
	try {
		host = normalizeSshTarget(cfg).host;
	} catch {
		return null;
	}
	if (!host) return null;
	const explicitOverride = opts.proxyOverride || (cfg && cfg.proxyOverride) || null;
	if (!explicitOverride && cfg.useSystemProxy === false) return null;
	const proxyInfo = explicitOverride || detectSystemProxyForHost(host);
	if (!proxyInfo) return null;
	return createProxyBridgeHelper(proxyInfo, {
		nodeExe: opts.nodeExe || process.execPath,
		allowDirectFallback: opts.allowDirectFallback !== false,
		timeoutMs: opts.proxyTimeoutMs || 6000
	});
}

function buildSshArgs(cfg, extra = [], { proxyCommand = '' } = {}) {
	const { host, user, port } = normalizeSshTarget(cfg);
	if (!host) throw new Error('请填写云服务器 IP 或域名');
	const args = [
		'-p', String(port),
		'-o', cfg.requireKnownHost === true ? 'StrictHostKeyChecking=yes' : 'StrictHostKeyChecking=accept-new',
		'-o', 'ServerAliveInterval=15',
		'-o', 'ServerAliveCountMax=12',
		'-o', 'ConnectTimeout=30',
		'-o', 'ConnectionAttempts=2',
		'-o', 'TCPKeepAlive=yes',
		'-o', 'IPQoS=none',
		'-o', 'Compression=no'
	];
	if (proxyCommand) {
		args.push('-o', `ProxyCommand=${proxyCommand}`);
	}
	if (cfg.sshAuthType === 'key') {
		args.push('-o', 'BatchMode=yes');
		if (cfg.sshKeyPath) {
			const safeKey = prepareSafeSshKey(String(cfg.sshKeyPath).trim());
			args.push('-i', safeKey);
		}
	} else {
		args.push('-o', 'PreferredAuthentications=password,keyboard-interactive,publickey');
		args.push('-o', 'PubkeyAuthentication=no');
	}
	args.push(...extra);
	args.push(`${user}@${host}`);
	return args;
}

function buildSshEnv(cfg, password, askpassFile, proxyAuth = '') {
	const env = { ...process.env };
	env.ELECTRON_RUN_AS_NODE = '1';
	if (proxyAuth) {
		env.ALLDE_PROXY_AUTH = proxyAuth;
	} else {
		delete env.ALLDE_PROXY_AUTH;
	}
	if (cfg.sshAuthType !== 'key' && password && askpassFile) {
		env.SSH_ASKPASS = askpassFile;
		env.SSH_ASKPASS_REQUIRE = 'force';
		env.DISPLAY = env.DISPLAY || 'allde:0';
		env.ALLDE_SSH_PASS = password;
	}
	return env;
}

function formatSshFailure(code, stderr, stdout, cfg) {
	const combined = `${stderr || ''}\n${stdout || ''}`.trim();
	const redirectUser = extractCloudInitRedirectUser(combined);
	if (redirectUser) {
		return `该镜像禁止以 ${cfg?.sshUser || 'root'} 登录，要求改用用户名「${redirectUser}」登录`;
	}
	if (/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(combined)) {
		return `SSH 主机指纹发生变化（常见于服务器重装系统后），请点击「重置主机指纹」后再点部署（${cfg?.sshHost || ''}）`;
	}
	if (/UNPROTECTED PRIVATE KEY FILE|bad permissions/i.test(combined)) {
		return `SSH 私钥文件权限过宽被 OpenSSH 拒绝：请确认私钥文件存在且可读，或将其复制到 ~/.ssh/ 目录后重试`;
	}
	if (/Enter passphrase for key|passphrase/i.test(combined)) {
		return `SSH 私钥设置了密码短语，当前非交互部署暂不支持带口令私钥；请改用无口令私钥或先使用 ssh-agent 加载`;
	}
	if (/no matching (host key type|key exchange method|cipher)/i.test(combined)) {
		return `远端 SSH 服务端算法过旧（常见于极老旧镜像），与本机新版 OpenSSH 握手失败；建议升级系统镜像（如 Ubuntu 22.04+ / Debian 11+）`;
	}
	if (/Permission denied/i.test(combined)) {
		return `SSH 认证被拒绝：请核对用户名（如 Linux 常见 root / ubuntu / debian / ec2-user / opc / lighthouse，Windows 为 Administrator）以及密码或私钥是否正确`;
	}
	if (/Connection refused/i.test(combined)) {
		const isWinHint = cfg?.serverPlatform === 'windows' || /^administrator$/i.test(String(cfg?.sshUser || ''));
		if (isWinHint) {
			return `服务器 22 端口未开启（Windows 云服务器默认未启用 SSH）：请先按上方引导复制 PowerShell 初始化命令在服务器粘贴执行一次`;
		}
		return `连接被拒绝（端口 ${cfg?.sshPort || 22}）：请检查 IP、SSH 端口及云厂商安全组`;
	}
	if (/Operation timed out|Connection timed out/i.test(combined)) {
		return `连接云服务器超时（${cfg?.sshHost || ''}:${cfg?.sshPort || 22}）：请检查公网 IP 是否正确、机器是否已开机及防火墙/安全组`;
	}
	if (/not responding|kex_exchange_identification|Connection reset|Broken pipe|client_loop|send disconnect/i.test(combined)) {
		return `SSH 网络连接闪断（${cfg?.sshHost || ''}:${cfg?.sshPort || 22}）：跨境或代理链路瞬时中断（${combined.slice(-240)}）`;
	}
	if (combined.length > 900) {
		const keyLine = combined.split(/\r?\n/).find((l) => /\b(SyntaxError|TypeError|ReferenceError|RangeError|ERR_[A-Z0-9_]+|Error):/.test(l)) || '';
		const tail = combined.slice(-700);
		return `SSH 执行失败（退出码 ${code}）：${keyLine && !tail.includes(keyLine) ? keyLine.trim() + ' | ' : ''}${tail}`;
	}
	return `SSH 执行失败（退出码 ${code}）：${combined}`;
}

function isTransientSshError(err) {
	const msg = String((err && err.message) || err || '');
	if (/SSH 认证被拒绝|主机指纹发生变化|私钥|该镜像禁止以|端口未开启|连接被拒绝|算法过旧/.test(msg)) return false;
	return /退出码 255|client_loop|send disconnect|Unknown error|banner exchange|mux_|not responding|kex_exchange_identification|Connection reset|Broken pipe|Connection closed by|SSH 命令超时|连接云服务器超时|SSH 网络连接|Operation timed out|Connection timed out/i.test(msg);
}

/**
 * Remove stale host key entries from ~/.ssh/known_hosts after a VPS OS reinstall.
 */
function clearKnownHostEntry(rawHost, rawPort = 22) {
	const { host, port } = normalizeSshTarget({ sshHost: rawHost, sshPort: rawPort });
	if (!host) throw new Error('请先填写服务器 IP 或域名');
	const targets = [host];
	if (port && port !== 22) targets.push(`[${host}]:${port}`);
	else targets.push(`[${host}]:22`);

	const keygen = findSshKeygenBinary();
	for (const t of targets) {
		try {
			cp.spawnSync(keygen, ['-R', t], { stdio: 'ignore', windowsHide: true });
		} catch { }
	}
	// Fallback direct filter in case ssh-keygen was unavailable or locked
	const knownHosts = path.join(os.homedir(), '.ssh', 'known_hosts');
	try {
		if (fs.existsSync(knownHosts)) {
			const lines = fs.readFileSync(knownHosts, 'utf8').split(/\r?\n/);
			const lowerTargets = targets.map((t) => t.toLowerCase());
			const kept = lines.filter((line) => {
				const trimmed = line.trim();
				if (!trimmed || trimmed.startsWith('#')) return true;
				const firstField = trimmed.split(/\s+/)[0].toLowerCase();
				const hostsInLine = firstField.split(',');
				return !hostsInLine.some((h) => lowerTargets.includes(h));
			});
			fs.writeFileSync(knownHosts, kept.join('\n'));
		}
	} catch { }
	return targets[0];
}

/**
 * Encode a PowerShell script into UTF-16LE Base64 for `powershell.exe -EncodedCommand`.
 * Automatically Deflate-compresses larger scripts so the resulting command line always stays
 * well below Windows cmd.exe's 8191-character limit even for multi-KB deployment scripts,
 * while keeping stdin completely untouched for binary tar.gz streaming!
 */
function encodePowerShellCommand(psScript) {
	const wrapped = [
		"$ErrorActionPreference = 'Stop'",
		"$ProgressPreference = 'SilentlyContinue'",
		'[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
		'[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12',
		psScript
	].join('\n');
	let payload = wrapped;
	if (wrapped.length > 1000) {
		const deflatedB64 = zlib.deflateRawSync(Buffer.from(wrapped, 'utf8')).toString('base64');
		payload = `$z=[Convert]::FromBase64String('${deflatedB64}');$m=[IO.MemoryStream]::new($z);$d=[IO.Compression.DeflateStream]::new($m,[IO.Compression.CompressionMode]::Decompress);$sr=[IO.StreamReader]::new($d,[Text.Encoding]::UTF8);Invoke-Expression $sr.ReadToEnd()`;
	}
	const b64 = Buffer.from(payload, 'utf16le').toString('base64');
	return `powershell.exe -NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand ${b64}`;
}

/**
 * Build a one-line encoded PowerShell bootstrap command for brand-new Windows Cloud Servers
 * (LightNode, Tencent Cloud, Alibaba Cloud, AWS, Vultr, RackNerd, Hostwinds — 2016/2019/2022/2025 EN & CN).
 * Encoded with `-EncodedCommand` so pasting into PowerShell (Admin), CMD (Admin), or Win+R works identically
 * with zero `$var` interpolation or quote-escaping breakage, writes `sshd_config` WITHOUT UTF-8 BOM, validates
 * downloaded ZIP magic bytes (`PK`), fixes the Windows Administrators authorized_keys trap, and opens Firewall.
 */
function buildWindowsBootstrapCommand({ sshPort = 22, mirrorRegion = 'global' } = {}) {
	const port = Math.max(1, Math.min(65535, Number(sshPort) || 22));
	const ghUrl = 'https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.5.0.0p1-Beta/OpenSSH-$a.zip';
	const mirrors = mirrorRegion === 'cn'
		? [
			`"https://ghfast.top/${ghUrl}"`,
			`"https://gh-proxy.com/${ghUrl}"`,
			`"${ghUrl}"`
		]
		: [
			`"${ghUrl}"`,
			`"https://ghfast.top/${ghUrl}"`,
			`"https://gh-proxy.com/${ghUrl}"`
		];
	const ps = [
		"$ErrorActionPreference = 'Stop'",
		"$ProgressPreference = 'SilentlyContinue'",
		'[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
		'[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12',
		`$p = ${port}`,
		'if (-not (Get-Service sshd -ErrorAction SilentlyContinue)) {',
		'  Write-Host "[AllDe] 正在安装 Windows OpenSSH Server..." -ForegroundColor Cyan',
		'  $a = if ($env:PROCESSOR_ARCHITECTURE -match "ARM64") { "ARM64" } else { "Win64" }',
		'  $z = "$env:TEMP\\allde-openssh.zip"; $d = "$env:ProgramFiles\\OpenSSH"; $ok = $false',
		`  foreach ($u in @(${mirrors.join(', ')})) {`,
		'    try {',
		'      Remove-Item -LiteralPath $z -Force -ErrorAction SilentlyContinue',
		'      if (Get-Command curl.exe -ErrorAction SilentlyContinue) { & curl.exe -fSL --connect-timeout 10 --max-time 90 -o $z $u }',
		'      if (-not (Test-Path -LiteralPath $z) -or (Get-Item -LiteralPath $z).Length -lt 500KB) { Invoke-WebRequest -Uri $u -OutFile $z -UseBasicParsing -TimeoutSec 60 }',
		'      if ((Test-Path -LiteralPath $z) -and (Get-Item -LiteralPath $z).Length -gt 500KB) {',
		'        $hdr = [IO.File]::ReadAllBytes($z); if ($hdr.Length -ge 2 -and $hdr[0] -eq 0x50 -and $hdr[1] -eq 0x4B) { $ok = $true; break }',
		'      }',
		'    } catch {}',
		'  }',
		'  if ($ok) {',
		'    $ex = "$env:TEMP\\allde-ossh-$PID"; Remove-Item -LiteralPath $ex -Recurse -Force -ErrorAction SilentlyContinue',
		'    Expand-Archive -LiteralPath $z -DestinationPath $ex -Force',
		'    $sub = (Get-ChildItem -LiteralPath $ex -Directory | Select-Object -First 1).FullName',
		'    New-Item -ItemType Directory -Force -Path $d | Out-Null; Copy-Item "$sub\\*" $d -Recurse -Force',
		'    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$d\\install-sshd.ps1"',
		'    Remove-Item -LiteralPath $z, $ex -Recurse -Force -ErrorAction SilentlyContinue',
		'  } elseif (Get-Command Add-WindowsCapability -ErrorAction SilentlyContinue) {',
		'    Add-WindowsCapability -Online -Name OpenSSH.Server~~~~0.0.1.0 | Out-Null',
		'  } else {',
		'    throw "未能自动下载 Win32-OpenSSH，且系统不支持 Add-WindowsCapability，请检查服务器外网连通性"',
		'  }',
		'}',
		'Start-Service sshd -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 800',
		'$cfg = "$env:ProgramData\\ssh\\sshd_config"',
		'if (Test-Path -LiteralPath $cfg) {',
		'  $txt = [IO.File]::ReadAllText($cfg).TrimStart([char]0xFEFF)',
		'  $txt = [regex]::Replace($txt, "(?m)^#?\\s*Port\\s+\\d+", "Port $p"); if ($txt -notmatch "(?m)^Port\\s+") { $txt = "Port $p`r`n" + $txt }',
		'  $txt = [regex]::Replace($txt, "(?m)^#?\\s*PasswordAuthentication\\s+\\S+", "PasswordAuthentication yes")',
		'  $txt = [regex]::Replace($txt, "(?m)^#?\\s*PubkeyAuthentication\\s+\\S+", "PubkeyAuthentication yes")',
		'  $txt = [regex]::Replace($txt, "(?m)^(\\s*Match\\s+Group\\s+administrators)", "# $1")',
		'  $txt = [regex]::Replace($txt, "(?m)^(\\s*AuthorizedKeysFile\\s+__PROGRAMDATA__/ssh/administrators_authorized_keys)", "# $1")',
		'  [IO.File]::WriteAllText($cfg, $txt, [Text.UTF8Encoding]::new($false))',
		'}',
		'Set-Service -Name sshd -StartupType Automatic; Restart-Service sshd',
		'if (Get-Command New-NetFirewallRule -ErrorAction SilentlyContinue) {',
		'  Remove-NetFirewallRule -DisplayName "AllDe-OpenSSH" -ErrorAction SilentlyContinue',
		'  New-NetFirewallRule -DisplayName "AllDe-OpenSSH" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow | Out-Null',
		'} else {',
		'  & netsh.exe advfirewall firewall delete rule name="AllDe-OpenSSH" 2>$null | Out-Null',
		'  & netsh.exe advfirewall firewall add rule name="AllDe-OpenSSH" dir=in action=allow protocol=TCP localport=$p | Out-Null',
		'}',
		'Write-Host "`n[OK] Windows OpenSSH 已启动并设为开机自启 (端口: $p, 用户: $env:USERNAME)。现在请回到 AllDe 点击「一键部署并连接」！`n" -ForegroundColor Green'
	].join('\n');
	const deflatedB64 = zlib.deflateRawSync(Buffer.from(ps, 'utf8'), { level: 9 }).toString('base64');
	return `powershell -NoProfile -ExecutionPolicy Bypass -Command "iex ([IO.StreamReader]::new([IO.Compression.DeflateStream]::new([IO.MemoryStream]::new([Convert]::FromBase64String('${deflatedB64}')),[IO.Compression.CompressionMode]::Decompress),[Text.Encoding]::UTF8).ReadToEnd())"`;
}

/**
 * Launch local Windows Remote Desktop (`mstsc.exe`) pre-authenticated via `cmdkey`
 * so the user doesn't have to manually type IP, Administrator, or password.
 */
function openWindowsRdpSession({ host, rdpPort = 3389, user = 'Administrator', password = '' } = {}) {
	if (process.platform !== 'win32') {
		throw new Error('仅在 Windows 本机上支持直接拉起 mstsc 远程桌面');
	}
	const parsed = parseSshEndpointInput(host, user, 22);
	const cleanHost = String(parsed.host || '').trim();
	if (!cleanHost || cleanHost === '0.0.0.0' || !/^[A-Za-z0-9._:\-[\]]+$/.test(cleanHost)) {
		throw new Error('请先填写有效的云服务器公网 IP 或域名');
	}
	const port = Math.max(1, Math.min(65535, Number(rdpPort) || 3389));
	const target = port === 3389 ? cleanHost : `${cleanHost}:${port}`;
	const loginUser = String(user || 'Administrator').trim() || 'Administrator';
	if (password) {
		try {
			cp.execFileSync('cmdkey.exe', [`/generic:TERMSRV/${cleanHost}`, `/user:${loginUser}`, `/pass:${password}`], {
				stdio: 'ignore',
				windowsHide: true
			});
			if (port !== 3389) {
				cp.execFileSync('cmdkey.exe', [`/generic:TERMSRV/${target}`, `/user:${loginUser}`, `/pass:${password}`], {
					stdio: 'ignore',
					windowsHide: true
				});
			}
		} catch { }
	}
	const child = cp.spawn('mstsc.exe', [`/v:${target}`], {
		detached: true,
		stdio: 'ignore',
		windowsHide: false
	});
	child.unref();
	return { target, user: loginUser };
}

function runSshCommandOnce(cfg, password, remoteCommand, { stdinStream = null, onStdout = null, onStderr = null, timeoutMs = 180000, disableProxy = false, successMarker = '' } = {}) {
	return new Promise((resolve, reject) => {
		const sshExe = findSshBinary();
		const useAskpass = cfg.sshAuthType !== 'key' && !!password;
		const askpass = useAskpass ? createAskpassHelper() : null;
		const proxyHelper = prepareSshProxyHelper(cfg, { disableProxy });
		let args;
		try {
			args = buildSshArgs(cfg, ['-T'], { proxyCommand: proxyHelper ? proxyHelper.proxyCommand : '' });
		} catch (e) {
			if (askpass) askpass.cleanup();
			if (proxyHelper) proxyHelper.cleanup();
			return reject(e);
		}
		args.push(remoteCommand);
		const env = buildSshEnv(cfg, password, askpass ? askpass.file : '', proxyHelper ? proxyHelper.proxyAuth : '');

		const child = cp.spawn(sshExe, args, {
			env,
			stdio: [stdinStream ? 'pipe' : 'ignore', 'pipe', 'pipe'],
			windowsHide: true
		});

		let stdout = '';
		let stderr = '';
		let done = false;
		const finish = (err, res) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			if (askpass) askpass.cleanup();
			if (proxyHelper) proxyHelper.cleanup();
			if (err) reject(err);
			else resolve(res);
		};

		const timer = setTimeout(() => {
			try { child.kill(); } catch { }
			finish(new Error(`SSH 命令超时（${Math.round(timeoutMs / 1000)} 秒）`));
		}, timeoutMs);
		timer.unref?.();

		child.stdout.on('data', (c) => {
			const txt = c.toString('utf8');
			stdout += txt;
			if (onStdout) onStdout(txt);
		});
		child.stderr.on('data', (c) => {
			const txt = c.toString('utf8');
			stderr += txt;
			if (onStderr) onStderr(txt);
		});
		child.on('error', (err) => finish(new Error(`无法启动 ssh：${err.message}`)));
		child.on('close', (code) => {
			if (code === 0) {
				finish(null, { code, stdout, stderr });
			} else if (
				code === 255 &&
				successMarker &&
				stdout.includes(successMarker) &&
				/client_loop:\s*send disconnect/i.test(stderr) &&
				!/Permission denied|Host key verification failed|REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(stderr)
			) {
				finish(null, { code: 0, stdout, stderr });
			} else {
				finish(new Error(formatSshFailure(code, stderr, stdout, cfg)));
			}
		});

		if (stdinStream) {
			stdinStream.pipe(child.stdin);
			stdinStream.on('error', (e) => {
				try { child.kill(); } catch { }
				finish(e);
			});
			child.stdin.on('error', () => { });
		}
	});
}

async function runSshCommand(cfg, password, remoteCommand, opts = {}) {
	const defaultRetries = opts.stdinStream ? 0 : 3;
	const retries = opts.stdinStream
		? 0
		: Math.max(0, Math.min(4, opts.retries !== undefined ? Math.trunc(Number(opts.retries)) : defaultRetries));
	const retryDelayMs = Number(opts.retryDelayMs) > 0 ? Number(opts.retryDelayMs) : 1200;
	let currentCfg = cfg;
	let lastErr;
	for (let attempt = 0; attempt <= retries; attempt++) {
		try {
			return await runSshCommandOnce(currentCfg, password, remoteCommand, opts);
		} catch (err) {
			lastErr = err;
			if (attempt >= retries || !isTransientSshError(err)) throw err;
			if (currentCfg && typeof currentCfg.onProxyFailure === 'function') {
				try {
					const nextCfg = await currentCfg.onProxyFailure(currentCfg);
					if (nextCfg) currentCfg = nextCfg;
				} catch { }
			}
			await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
		}
	}
	throw lastErr;
}

function locateLocalCloudAssets(appRoot) {
	const installRoot = path.resolve(appRoot, '..', '..');
	const cloudCandidates = [
		path.join(installRoot, 'cloud-server'),
		path.join(installRoot, '..', 'recovered', 'cloud-server')
	];
	const cloudDir = cloudCandidates.find((d) => fs.existsSync(path.join(d, 'server.cjs'))) || '';
	const extDir = path.join(appRoot, 'extensions', 'allde');
	return {
		cloudDir,
		extDir: fs.existsSync(path.join(extDir, 'dist', 'extension.js')) ? extDir : ''
	};
}

/**
 * Create a clean temporary staging directory combining cloud-server + compiled allde extension
 * tailored to the target platform (excluding Windows-only binaries when deploying to Linux/macOS,
 * plus source maps, bundled Windows git/proxy-core, and tests) ready to stream as .tar.gz over SSH.
 */
function shouldIncludeCloudBaseEntry(b) {
	return !/^(node_modules|\.git|data)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b);
}

function shouldIncludeExtEntry(rel, b, isPosixTarget) {
	if (/^(\.git|node_modules\.cache)$/.test(b)) return false;
	// Always strip desktop-only git/proxy bundles, source maps, raw TS sources and test fixtures
	if (rel.startsWith('runtime/git/') || rel === 'runtime/git') return false;
	if (rel.startsWith('proxy-core/') || rel === 'proxy-core') return false;
	if (rel === 'src' || rel.startsWith('src/') || rel === 'test' || rel.startsWith('test/') || rel === 'tests' || rel.startsWith('tests/')) return false;
	if (/\.(?:js|cjs|mjs|ts|css)\.map$/i.test(b) || /\.d\.[cm]?ts$/i.test(b) || /\.pdb$/i.test(b)) return false;
	if (isPosixTarget) {
		// Exclude Windows-only binaries & native addons that cannot run on Linux/macOS
		if (
			rel === 'runtime/bin' || rel.startsWith('runtime/bin/') ||
			rel === 'runtime/brush' || rel.startsWith('runtime/brush/') ||
			rel === 'runtime/winctl' || rel.startsWith('runtime/winctl/') ||
			rel === 'runtime/hark-asr' || rel.startsWith('runtime/hark-asr/') ||
			rel === 'defaults/rea-backend/vendor/native/windows' || rel.startsWith('defaults/rea-backend/vendor/native/windows/') ||
			rel.startsWith('defaults/rea-backend/node_modules/@lydell/node-pty-win32-')
		) return false;
		if (/\.(exe|dll|pdb|cmd|bat|vbs|ps1)$/i.test(b)) return false;
	}
	return true;
}

function buildTempDeployBundle({ appRoot, targetKind = 'all', onLog = () => {} }) {
	const { cloudDir, extDir } = locateLocalCloudAssets(appRoot);
	if (!cloudDir) throw new Error('未找到内置 cloud-server 组件，请先重新打包 AllDe');
	const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-cloud-stage-'));
	let count = 0;
	let totalBytes = 0;
	const isPosixTarget = targetKind === 'posix';
	const filterBase = (s) => {
		const b = path.basename(s);
		const keep = shouldIncludeCloudBaseEntry(b) && !fs.lstatSync(s).isSymbolicLink();
		if (keep && fs.statSync(s).isFile()) { count++; totalBytes += fs.statSync(s).size; }
		return keep;
	};
	fs.cpSync(cloudDir, stageDir, { recursive: true, filter: filterBase });
	const release = require('./releases.js').desktopRelease(appRoot);
	if (release.id) fs.writeFileSync(path.join(stageDir, 'desktop-build.txt'), release.id, 'utf8');
	fs.writeFileSync(path.join(stageDir, 'desktop-built-at.txt'), String(release.builtAt), 'utf8');
	if (extDir) {
		fs.cpSync(extDir, path.join(stageDir, 'extensions', 'allde'), {
			recursive: true,
			filter: (s) => {
				const rel = path.relative(extDir, s).replace(/\\/g, '/');
				const b = path.basename(s);
				if (fs.lstatSync(s).isSymbolicLink() || !shouldIncludeExtEntry(rel, b, isPosixTarget)) return false;
				const st = fs.statSync(s);
				if (st.isFile()) { count++; totalBytes += st.size; }
				return true;
			}
		});
	}
	const mb = (totalBytes / (1024 * 1024)).toFixed(1);
	onLog(`已准备好${isPosixTarget ? '精简' : ''}云端部署包（共 ${count} 个文件，约 ${mb} MB）`);
	return {
		stageDir,
		count,
		totalBytes,
		cleanup() {
			try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch { }
		}
	};
}

/**
 * Non-blocking async variant of buildTempDeployBundle so large (~95 MB / 6,000+ file) deployments
 * never freeze the VS Code Extension Host main thread or starve UI commands / save participants.
 */
async function buildTempDeployBundleAsync({ appRoot, targetKind = 'all', onLog = () => {} }) {
	const { cloudDir, extDir } = locateLocalCloudAssets(appRoot);
	if (!cloudDir) throw new Error('未找到内置 cloud-server 组件，请先重新打包 AllDe');
	const stageDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'oc-cloud-stage-'));
	let count = 0;
	let totalBytes = 0;
	const isPosixTarget = targetKind === 'posix';
	let lastYield = Date.now();
	const maybeYield = async () => {
		const now = Date.now();
		if (now - lastYield >= 10) {
			await new Promise((r) => setImmediate(r));
			lastYield = Date.now();
		}
	};
	const copyTreeAsync = async (srcRoot, dstRoot, shouldKeep) => {
		await fs.promises.mkdir(dstRoot, { recursive: true });
		const entries = await fs.promises.readdir(srcRoot, { withFileTypes: true });
		for (const entry of entries) {
			await maybeYield();
			if (entry.isSymbolicLink()) continue;
			const srcPath = path.join(srcRoot, entry.name);
			const dstPath = path.join(dstRoot, entry.name);
			if (!shouldKeep(srcPath, entry.name)) continue;
			if (entry.isDirectory()) {
				await copyTreeAsync(srcPath, dstPath, shouldKeep);
			} else if (entry.isFile()) {
				const st = await fs.promises.stat(srcPath);
				await fs.promises.copyFile(srcPath, dstPath);
				count++;
				totalBytes += st.size;
			}
		}
	};
	try {
		await copyTreeAsync(cloudDir, stageDir, (_srcPath, b) => shouldIncludeCloudBaseEntry(b));
		const release = require('./releases.js').desktopRelease(appRoot);
		if (release.id) await fs.promises.writeFile(path.join(stageDir, 'desktop-build.txt'), release.id, 'utf8');
		await fs.promises.writeFile(path.join(stageDir, 'desktop-built-at.txt'), String(release.builtAt), 'utf8');
		if (extDir) {
			await copyTreeAsync(extDir, path.join(stageDir, 'extensions', 'allde'), (srcPath, b) => {
				const rel = path.relative(extDir, srcPath).replace(/\\/g, '/');
				return shouldIncludeExtEntry(rel, b, isPosixTarget);
			});
		}
	} catch (err) {
		try { await fs.promises.rm(stageDir, { recursive: true, force: true }); } catch { }
		throw err;
	}
	const mb = (totalBytes / (1024 * 1024)).toFixed(1);
	onLog(`已准备好${isPosixTarget ? '精简' : ''}云端部署包（共 ${count} 个文件，约 ${mb} MB）`);
	return {
		stageDir,
		count,
		totalBytes,
		cleanup() {
			fs.promises.rm(stageDir, { recursive: true, force: true }).catch(() => { });
		}
	};
}

function shQuote(s) {
	return "'" + String(s || '').replace(/'/g, "'\\''") + "'";
}

function psQuote(s) {
	return "'" + String(s || '').replace(/'/g, "''") + "'";
}

function sha256FileSync(filePath) {
	const h = crypto.createHash('sha256');
	const fd = fs.openSync(filePath, 'r');
	try {
		const buf = Buffer.allocUnsafe(256 * 1024);
		let n = 0;
		while ((n = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
			h.update(n === buf.length ? buf : buf.subarray(0, n));
		}
	} finally {
		fs.closeSync(fd);
	}
	return h.digest('hex');
}

function computeDirectoryContentDigest(rootDir) {
	const entries = [];
	function walk(dir, prefix) {
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			if (e.isSymbolicLink()) continue;
			const rel = prefix ? `${prefix}/${e.name}` : e.name;
			const full = path.join(dir, e.name);
			if (e.isDirectory()) walk(full, rel);
			else if (e.isFile()) entries.push({ rel, full });
		}
	}
	walk(rootDir, '');
	entries.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
	const overall = crypto.createHash('sha256');
	for (const item of entries) {
		const st = fs.statSync(item.full);
		overall.update(`${item.rel}\0${st.size}\0${sha256FileSync(item.full)}\n`);
	}
	return overall.digest('hex');
}

const REMOTE_CHUNK_RECEIVER_B64 = Buffer.from([
	"const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');",
	"const partPath=process.argv[1],totalBytes=Number(process.argv[2]),fullExpected=String(process.argv[3]||'').toLowerCase(),isStripe=process.argv[4]==='stripe';",
	"fs.mkdirSync(path.dirname(partPath),{recursive:true});",
	"let curSize=0;try{const st=fs.statSync(partPath);if(st.isFile())curSize=st.size;}catch{}",
	"if(!isStripe&&curSize>totalBytes){fs.truncateSync(partPath,0);curSize=0;}",
	"const fd=fs.openSync(partPath,(isStripe||curSize>0)?'r+':'w+');",
	"process.stdout.write('OC_READY '+curSize+'\\n');",
	"let buf=Buffer.alloc(0),mode='line',hdr=null,finished=false;",
	"function verifyAndExit(){",
	"  try{fs.fsyncSync(fd);}catch{}try{fs.closeSync(fd);}catch{}",
	"  const h=crypto.createHash('sha256'),rfd=fs.openSync(partPath,'r');",
	"  try{const tmp=Buffer.allocUnsafe(262144);let n=0,tot=0;while((n=fs.readSync(rfd,tmp,0,tmp.length,null))>0){tot+=n;h.update(n===tmp.length?tmp:tmp.subarray(0,n));}",
	"    const actual=h.digest('hex');",
	"    if(tot!==totalBytes||actual!==fullExpected){try{fs.closeSync(rfd);}catch{}try{fs.unlinkSync(partPath);}catch{}process.stderr.write('SHA256 mismatch '+actual+' vs '+fullExpected+'\\n');process.exit(42);}",
	"  }finally{try{fs.closeSync(rfd);}catch{}}",
	"  process.stdout.write('OC_FILE_VERIFIED\\n');process.exit(0);",
	"}",
	"function pump(){",
	"  while(!finished){",
	"    if(mode==='line'){",
	"      const nl=buf.indexOf(10);",
	"      if(nl===-1){if(buf.length>4096){process.stderr.write('Header overflow\\n');process.exit(41);}return;}",
	"      const line=buf.subarray(0,nl).toString('utf8').replace(/\\r$/,'');buf=buf.subarray(nl+1);",
	"      if(line==='STRIPE_DONE'){finished=true;try{fs.fsyncSync(fd);}catch{}try{fs.closeSync(fd);}catch{}process.stdout.write('OC_STRIPE_DONE\\n');process.exit(0);return;}",
	"      if(line==='DONE'){finished=true;verifyAndExit();return;}",
	"      const m=/^CHUNK (\\d+) (\\d+) ([0-9a-f]{64})$/i.exec(line);",
	"      if(!m){process.stderr.write('Bad frame '+line+'\\n');process.exit(41);}",
	"      hdr={offset:Number(m[1]),len:Number(m[2]),sha:m[3].toLowerCase()};mode='body';",
	"    }else{",
	"      if(buf.length<hdr.len)return;",
	"      const chunk=buf.subarray(0,hdr.len);buf=buf.subarray(hdr.len);",
	"      const sha=crypto.createHash('sha256').update(chunk).digest('hex');",
	"      if(sha!==hdr.sha){process.stderr.write('Chunk sha mismatch\\n');process.exit(43);}",
	"      if(!isStripe){const stSz=fs.fstatSync(fd).size;if(stSz>hdr.offset)fs.ftruncateSync(fd,hdr.offset);}",
	"      let w=0;while(w<chunk.length)w+=fs.writeSync(fd,chunk,w,chunk.length-w,hdr.offset+w);",
	"      const nextOff=hdr.offset+hdr.len;hdr=null;mode='line';",
	"      process.stdout.write('OC_ACK '+nextOff+'\\n');",
	"    }",
	"  }",
	"}",
	"process.stdin.on('data',c=>{buf=buf.length?Buffer.concat([buf,c]):c;pump();});",
	"process.stdin.on('end',()=>{if(!finished){try{fs.closeSync(fd);}catch{}process.exit(44);}});"
].join('\n'), 'utf8').toString('base64');

function runSingleFramedUploadAttempt({
	archivePath,
	archiveSize,
	archiveSha256,
	spawnReceiver,
	chunkBytes = 1024 * 1024,
	initialChunkBytes = 0,
	chunkTimeoutMs = 120000,
	maxInflight = 4,
	rangeStart = null,
	rangeEnd = null,
	isStripe = false,
	onProgressOffset = () => {}
}) {
	return new Promise((resolve, reject) => {
		const session = spawnReceiver();
		const { child, cleanup } = session;
		let lineBuf = '';
		let stderr = '';
		let settled = false;
		let stepTimer = null;
		let waitMatcher = null;
		const inflight = [];
		let ackedOffset = 0;
		let pipelineErr = null;
		let wakeSender = null;
		const chunkSizesUsed = [];
		const maxChunk = Math.max(16 * 1024, Number(chunkBytes) || (1024 * 1024));
		const minChunk = Math.min(maxChunk, 64 * 1024);
		let curChunk = initialChunkBytes > 0
			? Math.min(maxChunk, Math.max(minChunk, initialChunkBytes))
			: Math.min(maxChunk, 128 * 1024);

		const armTimer = (ms, label) => {
			if (stepTimer) clearTimeout(stepTimer);
			stepTimer = setTimeout(() => {
				try { child.kill(); } catch { }
				const err = new Error(`上传分块响应超时（${label}，${Math.round(ms / 1000)} 秒）`);
				err.isChunkTimeout = true;
				if (wakeSender) { const w = wakeSender; wakeSender = null; w(); }
				finish(err);
			}, ms);
			stepTimer.unref?.();
		};

		const finish = (err, val) => {
			if (settled) return;
			settled = true;
			if (stepTimer) clearTimeout(stepTimer);
			if (cleanup) cleanup();
			if (err) reject(err);
			else resolve(val);
		};

		const awaitLine = (re, ms, label) => new Promise((res, rej) => {
			armTimer(ms, label);
			waitMatcher = { re, res, rej };
			checkLines();
		});

		const checkLines = () => {
			let nl;
			while ((nl = lineBuf.indexOf('\n')) !== -1) {
				const line = lineBuf.slice(0, nl).replace(/\r$/, '').trim();
				lineBuf = lineBuf.slice(nl + 1);
				if (inflight.length > 0) {
					const am = /^OC_ACK (\d+)$/.exec(line);
					if (am) {
						const gotOff = Number(am[1]);
						const head = inflight.shift();
						if (gotOff !== head.expectedEnd) {
							pipelineErr = new Error(`分块确认偏移异常：期望 ${head.expectedEnd}，实际 ${gotOff}`);
							if (wakeSender) { const w = wakeSender; wakeSender = null; w(); }
							finish(pipelineErr);
							return;
						}
						ackedOffset = gotOff;
						const elapsed = Date.now() - head.startedAt;
						if (elapsed < 2200 && curChunk < maxChunk) curChunk = Math.min(maxChunk, curChunk * 2);
						else if (elapsed > 12000 && curChunk > minChunk) curChunk = Math.max(minChunk, Math.floor(curChunk / 2));
						onProgressOffset(ackedOffset, false);
						if (inflight.length > 0) {
							armTimer(chunkTimeoutMs, `偏移 ${(inflight[0].offset / 1048576).toFixed(1)}MB 分块`);
						} else if (stepTimer) {
							clearTimeout(stepTimer);
							stepTimer = null;
						}
						if (wakeSender) { const w = wakeSender; wakeSender = null; w(); }
						continue;
					}
				}
				if (waitMatcher) {
					const m = waitMatcher.re.exec(line);
					if (m) {
						const cur = waitMatcher;
						waitMatcher = null;
						if (stepTimer) { clearTimeout(stepTimer); stepTimer = null; }
						cur.res(m);
					}
				}
			}
		};

		child.stdout.on('data', (c) => {
			lineBuf += c.toString('utf8');
			checkLines();
		});
		child.stderr.on('data', (c) => {
			stderr = (stderr + c.toString('utf8')).slice(-1500);
		});
		child.on('error', (e) => {
			const err = new Error(`无法启动上传会话：${e.message}`);
			pipelineErr = err;
			if (wakeSender) { const w = wakeSender; wakeSender = null; w(); }
			if (waitMatcher) { const w = waitMatcher; waitMatcher = null; w.rej(err); }
			finish(err);
		});
		child.on('close', (code) => {
			if (settled) return;
			if (code === 0) {
				finish(null, { ok: true, offset: ackedOffset, chunkSizesUsed });
			} else {
				const err = new Error(`SSH 上传通道中断（退出码 ${code}）：${stderr.trim()}`);
				err.exitCode = code;
				err.stderr = stderr;
				pipelineErr = err;
				if (wakeSender) { const w = wakeSender; wakeSender = null; w(); }
				if (waitMatcher) { const w = waitMatcher; waitMatcher = null; w.rej(err); }
				finish(err);
			}
		});
		child.stdin.on('error', () => { });

		const writeBuffer = (buf) => new Promise((res, rej) => {
			if (settled || child.stdin.destroyed) return rej(pipelineErr || new Error('SSH stdin closed'));
			if (child.stdin.write(buf)) return res();
			const onDrain = () => { child.stdin.removeListener('error', onErr); res(); };
			const onErr = (e) => { child.stdin.removeListener('drain', onDrain); rej(e); };
			child.stdin.once('drain', onDrain);
			child.stdin.once('error', onErr);
		});

		const waitInflightBelow = (limit) => new Promise((res) => {
			if (settled || pipelineErr || inflight.length <= limit) return res();
			wakeSender = res;
		});

		(async () => {
			let rfd = -1;
			try {
				const readyMatch = await awaitLine(/^OC_READY (\d+)$/, 60000, '握手就绪');
				const targetEnd = rangeEnd !== null ? Math.min(archiveSize, rangeEnd) : archiveSize;
				let sendOffset = rangeStart !== null
					? Math.min(targetEnd, Math.max(0, rangeStart))
					: Math.min(targetEnd, Math.max(0, Number(readyMatch[1]) || 0));
				ackedOffset = sendOffset;
				onProgressOffset(ackedOffset, true);

				const effInflight = Math.max(1, Number(maxInflight) || 4);
				rfd = fs.openSync(archivePath, 'r');
				const readBuf = Buffer.allocUnsafe(maxChunk);
				while (sendOffset < targetEnd) {
					if (pipelineErr) throw pipelineErr;
					const curInflightLimit = isStripe || curChunk >= maxChunk ? effInflight : 1;
					if (inflight.length >= curInflightLimit) {
						await waitInflightBelow(curInflightLimit - 1);
						if (pipelineErr || settled) throw (pipelineErr || new Error('Upload aborted'));
					}
					const len = Math.min(curChunk, targetEnd - sendOffset);
					chunkSizesUsed.push(len);
					let got = 0;
					while (got < len) {
						const n = fs.readSync(rfd, readBuf, got, len - got, sendOffset + got);
						if (n <= 0) break;
						got += n;
					}
					const slice = Buffer.from(readBuf.subarray(0, got));
					const sha = crypto.createHash('sha256').update(slice).digest('hex');
					const item = { offset: sendOffset, len: got, expectedEnd: sendOffset + got, startedAt: Date.now() };
					inflight.push(item);
					if (inflight.length === 1) {
						armTimer(chunkTimeoutMs, `偏移 ${(sendOffset / 1048576).toFixed(1)}MB 分块 ${Math.round(got / 1024)}KB`);
					}
					sendOffset += got;
					await writeBuffer(Buffer.from(`CHUNK ${item.offset} ${got} ${sha}\n`, 'utf8'));
					await writeBuffer(slice);
				}
				fs.closeSync(rfd);
				rfd = -1;
				await waitInflightBelow(0);
				if (pipelineErr) throw pipelineErr;
				await writeBuffer(Buffer.from(isStripe ? 'STRIPE_DONE\n' : 'DONE\n', 'utf8'));
				child.stdin.end();
				await awaitLine(isStripe ? /^OC_STRIPE_DONE$/ : /^OC_FILE_VERIFIED$/, 60000, '完整性校验');
				finish(null, { ok: true, offset: ackedOffset, chunkSizesUsed });
			} catch (err) {
				try { child.kill(); } catch { }
				finish(err);
			} finally {
				if (rfd >= 0) { try { fs.closeSync(rfd); } catch { } }
			}
		})();
	});
}

function sha256FileAsync(filePath) {
	return new Promise((resolve, reject) => {
		const h = crypto.createHash('sha256');
		const rs = fs.createReadStream(filePath, { highWaterMark: 256 * 1024 });
		rs.on('data', (chunk) => h.update(chunk));
		rs.on('error', reject);
		rs.on('end', () => resolve(h.digest('hex')));
	});
}

async function computeDirectoryContentDigestAsync(rootDir) {
	const entries = [];
	let lastYield = Date.now();
	const maybeYield = async () => {
		const now = Date.now();
		if (now - lastYield >= 10) {
			await new Promise((r) => setImmediate(r));
			lastYield = Date.now();
		}
	};
	async function walk(dir, prefix) {
		for (const e of await fs.promises.readdir(dir, { withFileTypes: true })) {
			await maybeYield();
			if (e.isSymbolicLink()) continue;
			const rel = prefix ? `${prefix}/${e.name}` : e.name;
			const full = path.join(dir, e.name);
			if (e.isDirectory()) await walk(full, rel);
			else if (e.isFile()) entries.push({ rel, full });
		}
	}
	await walk(rootDir, '');
	entries.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
	const overall = crypto.createHash('sha256');
	for (const item of entries) {
		await maybeYield();
		const st = await fs.promises.stat(item.full);
		const fileSha = st.size <= 64 * 1024
			? crypto.createHash('sha256').update(await fs.promises.readFile(item.full)).digest('hex')
			: await sha256FileAsync(item.full);
		overall.update(`${item.rel}\0${st.size}\0${fileSha}\n`);
	}
	return overall.digest('hex');
}

function execFileAsync(bin, args, opts) {
	return new Promise((resolve, reject) => {
		cp.execFile(bin, args, opts, (err, stdout, stderr) => {
			if (err) {
				err.stdout = stdout;
				err.stderr = stderr;
				return reject(err);
			}
			resolve({ stdout, stderr });
		});
	});
}

async function buildCachedTgzArchive(sourceDir, cacheTag, keepNamesSet = null) {
	const tarExe = findTarBinary();
	const contentDigest = await computeDirectoryContentDigestAsync(sourceDir);
	const cachePrefix = 'oc-cloud-pkgcache-';
	const cachedArchiveName = `${cachePrefix}${cacheTag}-${contentDigest.slice(0, 24)}.tgz`;
	const archivePath = path.join(os.tmpdir(), cachedArchiveName);
	if (keepNamesSet) keepNamesSet.add(cachedArchiveName);
	let existingSize = 0;
	try { existingSize = (await fs.promises.stat(archivePath)).size; } catch { existingSize = 0; }
	if (existingSize < 128) {
		const tmpTgz = `${archivePath}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
		try {
			await execFileAsync(tarExe, ['-czf', tmpTgz, '-C', sourceDir, '.'], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
			await fs.promises.rename(tmpTgz, archivePath);
		} finally {
			try { await fs.promises.rm(tmpTgz, { force: true }); } catch { }
		}
	}
	const archiveSize = (await fs.promises.stat(archivePath)).size;
	if (archiveSize < 128) throw new Error(`本地生成的云端部署压缩包异常为空 (${cacheTag})`);
	const archiveSha256 = await sha256FileAsync(archivePath);
	return { contentDigest, cachedArchiveName, archivePath, archiveSize, archiveSha256 };
}

function pruneLocalArchiveCache(keepNamesSet) {
	const cachePrefix = 'oc-cloud-pkgcache-';
	try {
		for (const name of fs.readdirSync(os.tmpdir())) {
			if (name.startsWith(cachePrefix) && (!keepNamesSet || !keepNamesSet.has(name))) {
				try { fs.rmSync(path.join(os.tmpdir(), name), { force: true }); } catch { }
			}
		}
	} catch { }
}

function makeDefaultSshReceiverSpawner({ cfg, password, targetKind, remoteDir, winDir, partName, archiveSize, archiveSha256, disableProxy = false, isStripe = false }) {
	const sshExe = findSshBinary();
	const useAskpass = cfg.sshAuthType !== 'key' && !!password;
	const askpass = useAskpass ? createAskpassHelper() : null;
	const proxyHelper = prepareSshProxyHelper(cfg, { disableProxy });
	let remoteCmd;
	if (targetKind === 'windows') {
		const recvPs = [
			`$dir = ${psQuote(winDir)}`,
			`$part = Join-Path $dir ${psQuote(partName)}`,
			'$nodeBin = @((Join-Path $dir "node-runtime\\node.exe"), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1',
			'if (-not $nodeBin) { throw "远端缺少 node.exe 接收组件" }',
			`& $nodeBin -e "eval(Buffer.from('${REMOTE_CHUNK_RECEIVER_B64}','base64').toString('utf8'))" $part '${archiveSize}' '${archiveSha256}'${isStripe ? " 'stripe'" : ''}`,
			'exit $LASTEXITCODE'
		].join('\n');
		remoteCmd = encodePowerShellCommand(recvPs);
	} else {
		remoteCmd = [
			'set -e',
			'export PATH="/opt/allde-cloud/node-runtime/bin:$HOME/.allde-cloud/node-runtime/bin:$HOME/allde-cloud/node-runtime/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
			`DIR=${shQuote(remoteDir)}`,
			'NODE_BIN=$( [ -x "$DIR/node-runtime/bin/node" ] && echo "$DIR/node-runtime/bin/node" || command -v node )',
			`exec "$NODE_BIN" -e "eval(Buffer.from('${REMOTE_CHUNK_RECEIVER_B64}','base64').toString('utf8'))" "$DIR/${partName}" '${archiveSize}' '${archiveSha256}'${isStripe ? " 'stripe'" : ''}`
		].join('\n');
	}
	let args;
	try {
		args = buildSshArgs(cfg, ['-T'], { proxyCommand: proxyHelper ? proxyHelper.proxyCommand : '' });
	} catch (err) {
		if (askpass) askpass.cleanup();
		if (proxyHelper) proxyHelper.cleanup();
		throw err;
	}
	args.push(remoteCmd);
	const env = buildSshEnv(cfg, password, askpass ? askpass.file : '', proxyHelper ? proxyHelper.proxyAuth : '');
	const child = cp.spawn(sshExe, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
	return {
		child,
		cleanup: () => {
			if (askpass) askpass.cleanup();
			if (proxyHelper) proxyHelper.cleanup();
		}
	};
}

async function transferArchiveWithReconnects({
	archivePath,
	archiveSize,
	archiveSha256,
	partName,
	labelPrefix = '',
	cfg,
	password,
	targetKind,
	remoteDir,
	winDir,
	chunkBytes = 1024 * 1024,
	chunkTimeoutMs = 120000,
	maxReconnects = 8,
	onProgress = () => {},
	customTransport = null
}) {
	const totalMb = (archiveSize / (1024 * 1024)).toFixed(1);
	let lastKnownOffset = 0;
	let reconnects = 0;
	let stalledReconnects = 0;
	let nextInitialChunk = 0;
	let lastAttemptResult = null;
	let lastProgressEmitAt = 0;

	// Dynamic work-stealing multi-node parallel upload for >= 1 MB POSIX archives to saturate cross-border upload bandwidth!
	if (!customTransport && targetKind === 'posix' && archiveSize >= 1024 * 1024) {
		let fh = null;
		try {
			const blockSize = Math.min(
				Math.max(128 * 1024, Number(chunkBytes) || 512 * 1024),
				archiveSize < 4 * 1024 * 1024 ? 256 * 1024 : 512 * 1024
			);
			const pendingChunks = [];
			for (let off = 0; off < archiveSize; off += blockSize) {
				pendingChunks.push({ offset: off, len: Math.min(blockSize, archiveSize - off) });
			}
			const stripeProxies = Array.isArray(cfg?.stripeProxies) && cfg.stripeProxies.length > 0 ? cfg.stripeProxies : null;
			const workerCount = Math.min(pendingChunks.length, stripeProxies ? Math.max(2, Math.min(4, stripeProxies.length)) : 3);

			const initCmd = [
				'set -e',
				'export PATH="/opt/allde-cloud/node-runtime/bin:$HOME/.allde-cloud/node-runtime/bin:$HOME/allde-cloud/node-runtime/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
				`DIR=${shQuote(remoteDir)}; PART="$DIR/${partName}"`,
				'mkdir -p "$DIR"',
				'NODE_BIN=$( [ -x "$DIR/node-runtime/bin/node" ] && echo "$DIR/node-runtime/bin/node" || command -v node )',
				`"$NODE_BIN" -e 'const fs=require("fs"),f=process.argv[1],sz=Number(process.argv[2]); if(!fs.existsSync(f)){const fd=fs.openSync(f,"w+");fs.ftruncateSync(fd,sz);fs.closeSync(fd);}else{const st=fs.statSync(f);if(st.size!==sz){const fd=fs.openSync(f,"w+");fs.ftruncateSync(fd,sz);fs.closeSync(fd);}} console.log("OC_STRIPE_INIT_OK");' "$PART" '${archiveSize}'`
			].join('\n');
			await runSshCommand(cfg, password, initCmd, { timeoutMs: 30000, retries: 2, successMarker: 'OC_STRIPE_INIT_OK' });

			fh = await fs.promises.open(archivePath, 'r');
			let completedBytes = 0;
			let aliveWorkers = workerCount;
			let fatalErr = null;
			const uploadStartedAt = Date.now();
			let lastParallelEmit = 0;

			const emitProgress = () => {
				const now = Date.now();
				if (completedBytes >= archiveSize || now - lastParallelEmit >= 180) {
					lastParallelEmit = now;
					const pct = Math.min(100, Math.round((completedBytes / archiveSize) * 100));
					const doneMb = (completedBytes / 1048576).toFixed(1);
					const elapsedSec = Math.max(0.2, (now - uploadStartedAt) / 1000);
					const speedMb = (completedBytes / 1048576 / elapsedSec).toFixed(2);
					const prefix = labelPrefix ? `${labelPrefix} ` : '';
					onProgress(`  [上传进度] ${prefix}${pct}% (${doneMb} / ${totalMb} MB · ${speedMb} MB/s)`);
				}
			};

			const runWorkStealingClient = async (workerCfg, readBuf) => {
				const session = makeDefaultSshReceiverSpawner({
					cfg: workerCfg,
					password,
					targetKind,
					remoteDir,
					winDir,
					partName,
					archiveSize,
					archiveSha256,
					isStripe: true
				});
				const { child, cleanup } = session;
				let lineBuf = '';
				let stderr = '';
				let closedErr = null;
				let waiter = null;

				const pumpLines = () => {
					if (!waiter) return;
					let nl;
					while ((nl = lineBuf.indexOf('\n')) !== -1) {
						const line = lineBuf.slice(0, nl).replace(/\r$/, '').trim();
						lineBuf = lineBuf.slice(nl + 1);
						if (waiter && waiter.re.test(line)) {
							const cur = waiter;
							waiter = null;
							clearTimeout(cur.timer);
							cur.resolve(line);
							return;
						}
					}
				};
				child.stdout.on('data', (c) => { lineBuf += c.toString('utf8'); pumpLines(); });
				child.stderr.on('data', (c) => { stderr = (stderr + c.toString('utf8')).slice(-800); });
				child.stdin.on('error', () => {});
				const onChildDead = (err) => {
					if (closedErr) return;
					closedErr = err;
					if (waiter) {
						const cur = waiter;
						waiter = null;
						clearTimeout(cur.timer);
						cur.reject(err);
					}
				};
				child.on('error', (e) => onChildDead(e));
				child.on('close', (code) => {
					if (code !== 0) onChildDead(new Error(`stripe exit ${code}: ${stderr.trim()}`));
					else onChildDead(new Error('stripe closed'));
				});

				const waitLine = (re, ms) => new Promise((resolve, reject) => {
					if (closedErr) return reject(closedErr);
					const timer = setTimeout(() => {
						waiter = null;
						try { child.kill(); } catch {}
						reject(new Error(`stripe timeout (${Math.round(ms / 1000)}s)`));
					}, ms);
					timer.unref?.();
					waiter = { re, timer, resolve, reject };
					pumpLines();
				});

				const writeBuf = (b) => new Promise((resolve, reject) => {
					if (closedErr || child.stdin.destroyed) return reject(closedErr || new Error('stdin destroyed'));
					if (child.stdin.write(b)) return resolve();
					const onDrain = () => { child.stdin.removeListener('error', onErr); resolve(); };
					const onErr = (e) => { child.stdin.removeListener('drain', onDrain); reject(e); };
					child.stdin.once('drain', onDrain);
					child.stdin.once('error', onErr);
				});

				try {
					await waitLine(/^OC_READY \d+$/, 25000);
					while (!fatalErr && pendingChunks.length > 0) {
						const job = pendingChunks.shift();
						let got = 0;
						while (got < job.len) {
							const { bytesRead } = await fh.read(readBuf, got, job.len - got, job.offset + got);
							if (bytesRead <= 0) break;
							got += bytesRead;
						}
						const slice = Buffer.from(readBuf.subarray(0, got));
						const sha = crypto.createHash('sha256').update(slice).digest('hex');
						try {
							await writeBuf(Buffer.from(`CHUNK ${job.offset} ${got} ${sha}\n`, 'utf8'));
							await writeBuf(slice);
							await waitLine(new RegExp(`^OC_ACK ${job.offset + got}$`), 25000);
							completedBytes += got;
							emitProgress();
						} catch (chunkErr) {
							pendingChunks.unshift(job);
							throw chunkErr;
						}
					}
					if (!fatalErr) {
						await writeBuf(Buffer.from('STRIPE_DONE\n', 'utf8'));
						child.stdin.end();
						await waitLine(/^OC_STRIPE_DONE$/, 20000);
					}
				} finally {
					try { child.kill(); } catch {}
					if (cleanup) cleanup();
				}
			};

			await Promise.all(Array.from({ length: workerCount }, async (_, idx) => {
				let workerCfg = stripeProxies ? { ...cfg, proxyOverride: stripeProxies[idx % stripeProxies.length] } : cfg;
				let drops = 0;
				const readBuf = Buffer.allocUnsafe(blockSize);
				try {
					while (!fatalErr && pendingChunks.length > 0) {
						const beforeRemaining = pendingChunks.length;
						try {
							await runWorkStealingClient(workerCfg, readBuf);
							if (pendingChunks.length === 0) break;
						} catch (wErr) {
							if (pendingChunks.length < beforeRemaining) drops = 0;
							else drops++;
							if (drops >= 2 && stripeProxies && stripeProxies[0]) {
								workerCfg = { ...cfg, proxyOverride: stripeProxies[0] };
							}
							if (drops >= 4) {
								if (aliveWorkers > 1) break;
								fatalErr = wErr;
								break;
							}
							await new Promise((r) => setTimeout(r, 350 * drops));
						}
					}
				} finally {
					aliveWorkers--;
				}
			}));

			await fh.close();
			fh = null;
			if (fatalErr || pendingChunks.length > 0) {
				throw fatalErr || new Error('Parallel work-stealing upload incomplete');
			}

			const verifyCmd = [
				'set -e',
				'export PATH="/opt/allde-cloud/node-runtime/bin:$HOME/.allde-cloud/node-runtime/bin:$HOME/allde-cloud/node-runtime/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
				`DIR=${shQuote(remoteDir)}; PART="$DIR/${partName}"`,
				'NODE_BIN=$( [ -x "$DIR/node-runtime/bin/node" ] && echo "$DIR/node-runtime/bin/node" || command -v node )',
				`"$NODE_BIN" -e 'const fs=require("fs"),crypto=require("crypto"),f=process.argv[1],sz=Number(process.argv[2]),exp=process.argv[3]; const h=crypto.createHash("sha256"),fd=fs.openSync(f,"r"),b=Buffer.allocUnsafe(262144); let n=0,t=0; while((n=fs.readSync(fd,b,0,b.length,null))>0){t+=n;h.update(n===b.length?b:b.subarray(0,n));} fs.closeSync(fd); const act=h.digest("hex"); if(t!==sz||act!==exp){try{fs.unlinkSync(f);}catch{} throw Error("SHA256 mismatch");} console.log("OC_PARALLEL_VERIFIED=1");' "$PART" '${archiveSize}' '${archiveSha256}'`
			].join('\n');
			await runSshCommand(cfg, password, verifyCmd, { timeoutMs: 45000, retries: 2, successMarker: 'OC_PARALLEL_VERIFIED=1' });
			return { reconnects: 0, chunkSizesUsed: [blockSize], activeCfg: cfg, parallel: true };
		} catch {
			if (fh) { try { await fh.close(); } catch {} fh = null; }
			// Clean incomplete pre-allocated stripe file before falling back to sequential resumable stream
			await runSshCommand(cfg, password, `rm -f ${shQuote(`${remoteDir}/${partName}`)} 2>/dev/null || true`, { timeoutMs: 15000, retries: 1 }).catch(() => {});
		}
	}

	const seqStartedAt = Date.now();
	while (true) {
		const attemptStartOffset = lastKnownOffset;
		const forceDirectRetry = !customTransport && stalledReconnects >= 6 && lastKnownOffset === 0;
		const spawnReceiver = () => {
			if (customTransport && customTransport.spawnReceiver) {
				return customTransport.spawnReceiver({ partName, archiveSize, archiveSha256, receiverB64: REMOTE_CHUNK_RECEIVER_B64 });
			}
			return makeDefaultSshReceiverSpawner({
				cfg,
				password,
				targetKind,
				remoteDir,
				winDir,
				partName,
				archiveSize,
				archiveSha256,
				disableProxy: forceDirectRetry
			});
		};
		try {
			lastAttemptResult = await runSingleFramedUploadAttempt({
				archivePath,
				archiveSize,
				archiveSha256,
				spawnReceiver,
				chunkBytes,
				initialChunkBytes: nextInitialChunk,
				chunkTimeoutMs,
				onProgressOffset: (off, isInitial) => {
					lastKnownOffset = off;
					const pct = Math.min(100, Math.round((off / archiveSize) * 100));
					const doneMb = (off / (1024 * 1024)).toFixed(1);
					if (isInitial) {
						if (off > 0 && off < archiveSize) {
							onProgress(`  已定位远端${labelPrefix}断点：${doneMb} / ${totalMb} MB (${pct}%)，继续传输剩余分块...`);
						}
					} else {
						const now = Date.now();
						if (off >= archiveSize || now - lastProgressEmitAt >= 180) {
							lastProgressEmitAt = now;
							const prefix = labelPrefix ? `${labelPrefix} ` : '';
							const sec = Math.max(0.2, (now - seqStartedAt) / 1000);
							const spd = off > 0 ? ` · ${(off / 1048576 / sec).toFixed(2)} MB/s` : '';
							onProgress(`  [上传进度] ${prefix}${pct}% (${doneMb} / ${totalMb} MB${spd})`);
						}
					}
				}
			});
			return { reconnects, chunkSizesUsed: lastAttemptResult ? lastAttemptResult.chunkSizesUsed : [], activeCfg: cfg };
		} catch (err) {
			const detail = String((err && err.stderr) || (err && err.message) || '');
			if (/Permission denied|HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(detail)) {
				throw new Error(formatSshFailure(err.exitCode || 255, detail, '', cfg));
			}
			if (err && err.isChunkTimeout) {
				nextInitialChunk = 64 * 1024;
			}
			reconnects++;
			const advancedThisAttempt = lastKnownOffset > attemptStartOffset;
			if (advancedThisAttempt) {
				stalledReconnects = 0;
			} else {
				stalledReconnects++;
			}
			if (stalledReconnects > maxReconnects) {
				throw err;
			}
			const savedMb = (lastKnownOffset / (1024 * 1024)).toFixed(1);
			const rawReason = String((err && err.message) || detail || '').replace(/\s+/g, ' ').trim();
			const shortReason = rawReason.length > 96 ? `${rawReason.slice(0, 96)}...` : rawReason;
			onProgress(`  检测到网络抖动中断（已保存 ${savedMb} / ${totalMb} MB${shortReason ? '；' + shortReason : ''}），正在自动重连续传 (${advancedThisAttempt ? `已推进 +${((lastKnownOffset - attemptStartOffset) / 1048576).toFixed(1)} MB` : `${stalledReconnects}/${maxReconnects}`})...`);
			if (!customTransport && cfg && typeof cfg.onProxyFailure === 'function' && (!advancedThisAttempt || reconnects % 2 === 0)) {
				try {
					const nextCfg = await cfg.onProxyFailure(cfg, onProgress);
					if (nextCfg) cfg = nextCfg;
				} catch { }
			}
			await new Promise((r) => setTimeout(r, advancedThisAttempt ? 400 : Math.min(4000, 1000 * stalledReconnects)));
		}
	}
}

const WINDOWS_UNTAR_INLINE_JS = "const fs=require('fs'),p=require('path'),z=require('zlib');const b=z.gunzipSync(fs.readFileSync(process.argv[1]));const out=process.argv[2];let o=0,longName='';while(o+512<=b.length){const h=b.subarray(o,o+512);if(h.every(x=>x===0))break;const read=(s,l)=>h.subarray(s,s+l).toString('utf8').replace(/\\0.*$/,'');const rawName=read(0,100),pfx=read(345,155),type=String.fromCharCode(h[156]);const sz=parseInt(read(124,12).trim(),8)||0;o+=512;const data=b.subarray(o,o+sz);o+=Math.ceil(sz/512)*512;if(type==='L'){longName=data.toString('utf8').replace(/\\0.*$/,'');continue;}if(type==='x'||type==='g'){const m=/path=([^\\n]+)/.exec(data.toString('utf8'));if(m)longName=m[1];continue;}let name=(longName||(pfx?pfx+'/'+rawName:rawName)).replace(/^\\.\\//,'');longName='';if(!name||name.includes('..'))continue;const dst=p.resolve(out,name);if(!dst.toLowerCase().startsWith(p.resolve(out).toLowerCase()+p.sep))continue;if(type==='5'){fs.mkdirSync(dst,{recursive:true});}else if(type==='0'||type==='\\0'){fs.mkdirSync(p.dirname(dst),{recursive:true});fs.writeFileSync(dst,data);}}";

async function uploadSplitLayersOverSsh({
	stageDir,
	reaSubDir,
	cfg,
	password,
	targetKind,
	remoteDir,
	remoteDataDir,
	winDir = '',
	winData = '',
	onProgress = () => {},
	beforeUpload = null,
	chunkBytes = 1024 * 1024,
	chunkTimeoutMs = 120000,
	maxReconnects = 8,
	customTransport = null
}) {
	const reaTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-cloud-rea-'));
	const reaStageTarget = path.join(reaTempDir, 'rea-backend');
	fs.renameSync(reaSubDir, reaStageTarget);

	const keepCacheNames = new Set();
	let corePkg = null;
	let reaPkg = null;
	let coreDone = false;
	let reaDone = false;

	try {
		corePkg = await buildCachedTgzArchive(stageDir, 'core', keepCacheNames);
		reaPkg = await buildCachedTgzArchive(reaStageTarget, 'rea', keepCacheNames);
		pruneLocalArchiveCache(keepCacheNames);

		const corePart = `.allde-upload-core-${corePkg.archiveSha256.slice(0, 16)}.tgz.part`;
		const reaPart = `.allde-upload-rea-${reaPkg.archiveSha256.slice(0, 16)}.tgz.part`;
		const coreMb = (corePkg.archiveSize / (1024 * 1024)).toFixed(1);
		const reaMb = (reaPkg.archiveSize / (1024 * 1024)).toFixed(1);

		if (beforeUpload) await beforeUpload();

		const execRemote = customTransport
			? customTransport.runCommand
			: (cmd, opts) => runSshCommand(cfg, password, cmd, opts);

		// 1. Single SSH round-trip checks both core & rea-backend digests and cleans unrelated .part files
		let coreUpToDate = false;
		let reaUpToDate = false;
		if (targetKind === 'windows') {
			const prePs = [
				`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}`,
				'New-Item -ItemType Directory -Force -Path $dir, $data | Out-Null',
				`Get-ChildItem -LiteralPath $dir -Filter ".allde-upload-*.tgz.part" -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ${psQuote(corePart)} -and $_.Name -ne ${psQuote(reaPart)} } | Remove-Item -Force -ErrorAction SilentlyContinue`,
				'$coreOk = 0; $reaOk = 0',
				'$coreShaFile = Join-Path $dir ".allde-core-sha256"',
				'if ((Test-Path -LiteralPath $coreShaFile) -and (Test-Path -LiteralPath (Join-Path $dir "server.cjs")) -and (Test-Path -LiteralPath (Join-Path $dir "lib\\env-sync.cjs")) -and (Test-Path -LiteralPath (Join-Path $dir "extensions\\allde\\dist\\extension.js"))) {',
				`  if ((Get-Content -LiteralPath $coreShaFile -Raw).Trim().ToLower() -eq '${corePkg.contentDigest}') { $coreOk = 1 }`,
				'}',
				'$reaShaFile = Join-Path $dir ".allde-rea-sha256"',
				'if ((Test-Path -LiteralPath $reaShaFile) -and (Test-Path -LiteralPath (Join-Path $dir "extensions\\allde\\defaults\\rea-backend\\catalog.json"))) {',
				`  if ((Get-Content -LiteralPath $reaShaFile -Raw).Trim().ToLower() -eq '${reaPkg.contentDigest}') { $reaOk = 1 }`,
				'}',
				'Write-Output ("OC_LAYER_STATUS CORE=" + $coreOk + " REA=" + $reaOk)'
			].join('\n');
			const pre = await execRemote(encodePowerShellCommand(prePs), { timeoutMs: 45000, retries: 3, successMarker: 'OC_LAYER_STATUS ' });
			const m = /OC_LAYER_STATUS CORE=(\d) REA=(\d)/.exec(pre.stdout);
			if (m) { coreUpToDate = m[1] === '1'; reaUpToDate = m[2] === '1'; }
		} else {
			const preSh = [
				'set -e',
				`dir=${shQuote(remoteDir)}; data=${shQuote(remoteDataDir)}`,
				'mkdir -p "$dir" "$data"',
				'cd "$dir"',
				`for f in .allde-upload-*.tgz.part; do [ -e "$f" ] && [ "$f" != ${shQuote(corePart)} ] && [ "$f" != ${shQuote(reaPart)} ] && rm -f "$f" || true; done`,
				'CORE_OK=0; REA_OK=0',
				`if [ -f .allde-core-sha256 ] && [ "$(tr -d ' \\r\\n' <.allde-core-sha256)" = ${shQuote(corePkg.contentDigest)} ] && [ -s server.cjs ] && [ -s lib/env-sync.cjs ] && [ -s extensions/allde/dist/extension.js ]; then CORE_OK=1; fi`,
				`if [ -f .allde-rea-sha256 ] && [ "$(tr -d ' \\r\\n' <.allde-rea-sha256)" = ${shQuote(reaPkg.contentDigest)} ] && [ -s extensions/allde/defaults/rea-backend/catalog.json ]; then REA_OK=1; fi`,
				'echo "OC_LAYER_STATUS CORE=$CORE_OK REA=$REA_OK"'
			].join('\n');
			const pre = await execRemote(preSh, { timeoutMs: 45000, retries: 3, successMarker: 'OC_LAYER_STATUS ' });
			const m = /OC_LAYER_STATUS CORE=(\d) REA=(\d)/.exec(pre.stdout);
			if (m) { coreUpToDate = m[1] === '1'; reaUpToDate = m[2] === '1'; }
		}

		if (coreUpToDate && reaUpToDate) {
			coreDone = true;
			reaDone = true;
			onProgress('  远端核心服务包与 AI 运行库均已是最新版本（内容哈希一致），跳过重复上传。');
			return {
				skipped: true,
				coreSkipped: true,
				reaSkipped: true,
				coreDigest: corePkg.contentDigest,
				reaDigest: reaPkg.contentDigest,
				reconnects: 0
			};
		}

		let totalReconnects = 0;

		// 2. Upload & swap Core layer (~3.8 MB) if changed, preserving existing rea-backend in-place
		if (coreUpToDate) {
			coreDone = true;
		} else {
			if (reaUpToDate) {
				onProgress(`  远端 AI 运行库层（${reaMb} MB）已命中缓存免重传，仅增量上传核心服务包（约 ${coreMb} MB）...`);
			} else {
				onProgress(`  正在分层上传 [1/2] 核心服务包（约 ${coreMb} MB，128 KB 起步自适应断点续传）...`);
			}
			const coreTransfer = await transferArchiveWithReconnects({
				archivePath: corePkg.archivePath,
				archiveSize: corePkg.archiveSize,
				archiveSha256: corePkg.archiveSha256,
				partName: corePart,
				labelPrefix: '核心服务包',
				cfg,
				password,
				targetKind,
				remoteDir,
				winDir,
				chunkBytes,
				chunkTimeoutMs,
				maxReconnects,
				onProgress,
				customTransport
			});
			totalReconnects += coreTransfer.reconnects;
			if (coreTransfer.activeCfg) cfg = coreTransfer.activeCfg;

			if (targetKind === 'windows') {
				const swapCorePs = [
					`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}`,
					`$tgz = Join-Path $dir ${psQuote(corePart)}`,
					'$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString() + "-" + $PID',
					'$stage = Join-Path $dir (".allde-stage-" + $stamp)',
					'$old = Join-Path $dir (".allde-previous-" + $stamp)',
					'try {',
					'  if (-not (Test-Path -LiteralPath $tgz) -or (Get-Item -LiteralPath $tgz).Length -lt 128) { throw "远端核心服务包文件缺失" }',
					'  New-Item -ItemType Directory -Force -Path $stage | Out-Null',
					'  if (Get-Command tar.exe -ErrorAction SilentlyContinue) {',
					'    & tar.exe -xzf $tgz -C $stage',
					'    if ($LASTEXITCODE -ne 0) { throw "tar 解压核心包失败 ($LASTEXITCODE)" }',
					'  } else {',
					'    $nodeEx = @((Join-Path $dir "node-runtime\\node.exe"), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1',
					'    if (-not $nodeEx) { throw "缺少 tar.exe 且未找到 node.exe" }',
					`    $untarJs = "${WINDOWS_UNTAR_INLINE_JS.replace(/"/g, '`"')}"`,
					'    & $nodeEx -e $untarJs $tgz $stage',
					'    if ($LASTEXITCODE -ne 0) { throw "Node 解压核心包失败 ($LASTEXITCODE)" }',
					'  }',
					'  foreach ($req in @("server.cjs", "lib\\env-sync.cjs", "extensions\\allde\\dist\\extension.js")) {',
					'    if (-not (Test-Path -LiteralPath (Join-Path $stage $req))) { throw ("核心包缺少关键文件: " + $req) }',
					'  }',
					'  foreach ($pf in @((Join-Path $data "vscode-server.pid"), (Join-Path $data "cloud-server.pid"))) {',
					'    if (Test-Path -LiteralPath $pf) { try { $kpid = [int](Get-Content -LiteralPath $pf -Raw).Trim(); if ($kpid -gt 0) { & taskkill.exe /F /T /PID $kpid 2>$null | Out-Null }; Remove-Item -LiteralPath $pf -Force -ErrorAction SilentlyContinue } catch {} }',
					'  }',
					'  $existingRea = Join-Path $dir "extensions\\allde\\defaults\\rea-backend"',
					'  if (Test-Path -LiteralPath $existingRea) {',
					'    $stageDefaults = Join-Path $stage "extensions\\allde\\defaults"',
					'    New-Item -ItemType Directory -Force -Path $stageDefaults | Out-Null',
					'    $stageRea = Join-Path $stageDefaults "rea-backend"',
					'    Remove-Item -LiteralPath $stageRea -Recurse -Force -ErrorAction SilentlyContinue',
					'    Move-Item -LiteralPath $existingRea -Destination $stageRea -Force',
					'  }',
					'  Get-ChildItem -LiteralPath $dir -Directory -Filter ".allde-previous-*" -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue',
					'  New-Item -ItemType Directory -Force -Path (Join-Path $dir "extensions"), (Join-Path $old "extensions") | Out-Null',
					'  foreach ($part in @("lib", "extensions\\allde", "desktop-build.txt", "desktop-built-at.txt", "server.cjs")) {',
					'    $cur = Join-Path $dir $part; $st = Join-Path $stage $part; $bk = Join-Path $old $part',
					'    if (Test-Path -LiteralPath $cur) { Move-Item -LiteralPath $cur -Destination $bk -Force }',
					'    if (Test-Path -LiteralPath $st) { Move-Item -LiteralPath $st -Destination $cur -Force }',
					'  }',
					'  Get-ChildItem -LiteralPath $stage -File | ForEach-Object { Move-Item -LiteralPath $_.FullName -Destination (Join-Path $dir $_.Name) -Force }',
					`  [IO.File]::WriteAllText((Join-Path $dir ".allde-core-sha256"), "${corePkg.contentDigest}", [Text.UTF8Encoding]::new($false))`,
					'  Remove-Item -LiteralPath (Join-Path $dir ".allde-bundle-sha256") -Force -ErrorAction SilentlyContinue',
					'  Write-Output "OC_CORE_SWAP_OK"',
					'} finally {',
					'  Remove-Item -LiteralPath $tgz -Force -ErrorAction SilentlyContinue',
					'  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue',
					'}'
				].join('\n');
				const extRes = await execRemote(encodePowerShellCommand(swapCorePs), { timeoutMs: 180000, retries: 2, successMarker: 'OC_CORE_SWAP_OK' });
				if (!extRes.stdout.includes('OC_CORE_SWAP_OK')) {
					throw new Error(`Windows 核心服务包解压未确认成功：${extRes.stderr}`);
				}
			} else {
				const swapCoreSh = [
					'set -eu',
					`dir=${shQuote(remoteDir)}`,
					`mkdir -p "$dir" ${shQuote(remoteDataDir)}`,
					'cd "$dir"',
					'rmdir .allde-install-lock 2>/dev/null || true; mkdir .allde-install-lock',
					`trap 'rmdir .allde-install-lock 2>/dev/null || :' EXIT`,
					`tgz=${shQuote(corePart)}`,
					'test -s "$tgz" || exit 39',
					'stage=$(mktemp -d ./.allde-stage.XXXXXX)',
					'chmod 755 "$stage" 2>/dev/null || true',
					'tar -xzf "$tgz" -C "$stage"',
					'test -s "$stage/server.cjs" && test -s "$stage/lib/env-sync.cjs" && test -s "$stage/extensions/allde/dist/extension.js" || { rm -rf "$stage"; exit 40; }',
					'if [ -d extensions/allde/defaults/rea-backend ]; then',
					'  mkdir -p "$stage/extensions/allde/defaults"',
					'  rm -rf "$stage/extensions/allde/defaults/rea-backend" 2>/dev/null || true',
					'  mv extensions/allde/defaults/rea-backend "$stage/extensions/allde/defaults/rea-backend"',
					'fi',
					'rm -rf ./.allde-previous.* 2>/dev/null || true',
					'old=$(mktemp -d ./.allde-previous.XXXXXX)',
					'mkdir -p extensions "$old/extensions"',
					'for part in lib extensions/allde desktop-build.txt desktop-built-at.txt server.cjs; do',
					'  if [ -e "$part" ]; then mv "$part" "$old/$part"; fi',
					'  if [ -e "$stage/$part" ]; then mv "$stage/$part" "$part"; fi',
					'done',
					'for item in "$stage"/*; do if [ -f "$item" ]; then mv "$item" ./; fi; done',
					`printf '%s\\n' ${shQuote(corePkg.contentDigest)} >.allde-core-sha256`,
					'rm -f "$tgz" .allde-bundle-sha256',
					'rm -rf "$stage" 2>/dev/null || :',
					'echo OC_CORE_SWAP_OK'
				].join('\n');
				const extRes = await execRemote(swapCoreSh, { timeoutMs: 180000, retries: 2, successMarker: 'OC_CORE_SWAP_OK' });
				if (!extRes.stdout.includes('OC_CORE_SWAP_OK')) {
					throw new Error(`核心服务包解压未确认成功：${extRes.stderr}`);
				}
			}
			coreDone = true;
		}

		// 3. Upload & swap Rea-backend layer (~16.7 MB) ONLY on first install or when rea-backend changes
		if (reaUpToDate) {
			reaDone = true;
		} else {
			if (coreUpToDate) {
				onProgress(`  远端核心服务包已命中缓存，正在续传 [2/2] AI 运行库层（约 ${reaMb} MB）...`);
			} else {
				onProgress(`  核心服务包已部署，正在上传 [2/2] AI 运行库层（约 ${reaMb} MB，首次完成后后续更新免重传）...`);
			}
			const reaTransfer = await transferArchiveWithReconnects({
				archivePath: reaPkg.archivePath,
				archiveSize: reaPkg.archiveSize,
				archiveSha256: reaPkg.archiveSha256,
				partName: reaPart,
				labelPrefix: 'AI 运行库',
				cfg,
				password,
				targetKind,
				remoteDir,
				winDir,
				chunkBytes,
				chunkTimeoutMs,
				maxReconnects,
				onProgress,
				customTransport
			});
			totalReconnects += reaTransfer.reconnects;
			if (reaTransfer.activeCfg) cfg = reaTransfer.activeCfg;

			if (targetKind === 'windows') {
				const swapReaPs = [
					`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}`,
					`$tgz = Join-Path $dir ${psQuote(reaPart)}`,
					'$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString() + "-" + $PID',
					'$stage = Join-Path $dir (".allde-rea-stage-" + $stamp)',
					'try {',
					'  if (-not (Test-Path -LiteralPath $tgz) -or (Get-Item -LiteralPath $tgz).Length -lt 128) { throw "远端 AI 运行库包缺失" }',
					'  New-Item -ItemType Directory -Force -Path $stage | Out-Null',
					'  if (Get-Command tar.exe -ErrorAction SilentlyContinue) {',
					'    & tar.exe -xzf $tgz -C $stage',
					'    if ($LASTEXITCODE -ne 0) { throw "tar 解压运行库失败 ($LASTEXITCODE)" }',
					'  } else {',
					'    $nodeEx = @((Join-Path $dir "node-runtime\\node.exe"), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1',
					'    if (-not $nodeEx) { throw "缺少 tar.exe 且未找到 node.exe" }',
					`    $untarJs = "${WINDOWS_UNTAR_INLINE_JS.replace(/"/g, '`"')}"`,
					'    & $nodeEx -e $untarJs $tgz $stage',
					'    if ($LASTEXITCODE -ne 0) { throw "Node 解压运行库失败 ($LASTEXITCODE)" }',
					'  }',
					'  if (-not (Test-Path -LiteralPath (Join-Path $stage "catalog.json"))) { throw "AI 运行库缺少 catalog.json" }',
					'  foreach ($pf in @((Join-Path $data "vscode-server.pid"), (Join-Path $data "cloud-server.pid"))) {',
					'    if (Test-Path -LiteralPath $pf) { try { $kpid = [int](Get-Content -LiteralPath $pf -Raw).Trim(); if ($kpid -gt 0) { & taskkill.exe /F /T /PID $kpid 2>$null | Out-Null }; Remove-Item -LiteralPath $pf -Force -ErrorAction SilentlyContinue } catch {} }',
					'  }',
					'  $defaultsDir = Join-Path $dir "extensions\\allde\\defaults"',
					'  New-Item -ItemType Directory -Force -Path $defaultsDir | Out-Null',
					'  $dstRea = Join-Path $defaultsDir "rea-backend"',
					'  if (Test-Path -LiteralPath $dstRea) { Remove-Item -LiteralPath $dstRea -Recurse -Force }',
					'  Move-Item -LiteralPath $stage -Destination $dstRea -Force',
					`  [IO.File]::WriteAllText((Join-Path $dir ".allde-rea-sha256"), "${reaPkg.contentDigest}", [Text.UTF8Encoding]::new($false))`,
					'  Write-Output "OC_REA_SWAP_OK"',
					'} finally {',
					'  Remove-Item -LiteralPath $tgz -Force -ErrorAction SilentlyContinue',
					'  if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }',
					'}'
				].join('\n');
				const extRes = await execRemote(encodePowerShellCommand(swapReaPs), { timeoutMs: 180000, retries: 2, successMarker: 'OC_REA_SWAP_OK' });
				if (!extRes.stdout.includes('OC_REA_SWAP_OK')) {
					throw new Error(`Windows AI 运行库解压未确认成功：${extRes.stderr}`);
				}
			} else {
				const swapReaSh = [
					'set -eu',
					`dir=${shQuote(remoteDir)}`,
					'cd "$dir"',
					'rmdir .allde-install-lock 2>/dev/null || true; mkdir .allde-install-lock',
					`trap 'rmdir .allde-install-lock 2>/dev/null || :' EXIT`,
					`tgz=${shQuote(reaPart)}`,
					'test -s "$tgz" || exit 39',
					'stage=$(mktemp -d ./.allde-rea-stage.XXXXXX)',
					'chmod 755 "$stage" 2>/dev/null || true',
					'tar -xzf "$tgz" -C "$stage"',
					'test -s "$stage/catalog.json" || { rm -rf "$stage"; exit 40; }',
					'mkdir -p extensions/allde/defaults',
					'if [ -e extensions/allde/defaults/rea-backend ]; then',
					'  prev=$(mktemp -d ./.allde-rea-prev.XXXXXX)',
					'  mv extensions/allde/defaults/rea-backend "$prev/rea-backend"',
					'  rm -rf "$prev" 2>/dev/null || true',
					'fi',
					'mv "$stage" extensions/allde/defaults/rea-backend',
					`printf '%s\\n' ${shQuote(reaPkg.contentDigest)} >.allde-rea-sha256`,
					'rm -f "$tgz"',
					'echo OC_REA_SWAP_OK'
				].join('\n');
				const extRes = await execRemote(swapReaSh, { timeoutMs: 180000, retries: 2, successMarker: 'OC_REA_SWAP_OK' });
				if (!extRes.stdout.includes('OC_REA_SWAP_OK')) {
					throw new Error(`AI 运行库解压未确认成功：${extRes.stderr}`);
				}
			}
			reaDone = true;
		}

		onProgress('上传与原子解压完成。');
		return {
			skipped: false,
			coreSkipped: coreUpToDate,
			reaSkipped: reaUpToDate,
			coreDigest: corePkg.contentDigest,
			reaDigest: reaPkg.contentDigest,
			reconnects: totalReconnects
		};
	} finally {
		// Restore reaSubDir back into stageDir if stageDir still exists so callers inspecting stageDir stay consistent
		try {
			if (fs.existsSync(reaStageTarget) && fs.existsSync(path.dirname(reaSubDir)) && !fs.existsSync(reaSubDir)) {
				fs.renameSync(reaStageTarget, reaSubDir);
			}
		} catch { }
		try { fs.rmSync(reaTempDir, { recursive: true, force: true }); } catch { }
		if (corePkg && (coreDone || customTransport)) {
			try { fs.rmSync(corePkg.archivePath, { force: true }); } catch { }
		}
		if (reaPkg && (reaDone || customTransport)) {
			try { fs.rmSync(reaPkg.archivePath, { force: true }); } catch { }
		}
	}
}

async function uploadBundleResumableOverSsh({
	stageDir,
	cfg,
	password,
	targetKind,
	remoteDir,
	remoteDataDir,
	winDir = '',
	winData = '',
	onProgress = () => {},
	beforeUpload = null,
	chunkBytes = 1024 * 1024,
	chunkTimeoutMs = 120000,
	maxReconnects = 8,
	splitLayers = undefined,
	customTransport = null
}) {
	const reaSubDir = path.join(stageDir, 'extensions', 'allde', 'defaults', 'rea-backend');
	const useSplitLayers = splitLayers !== undefined
		? Boolean(splitLayers)
		: (!customTransport && fs.existsSync(path.join(reaSubDir, 'catalog.json')));
	if (useSplitLayers && fs.existsSync(reaSubDir)) {
		return uploadSplitLayersOverSsh({
			stageDir,
			reaSubDir,
			cfg,
			password,
			targetKind,
			remoteDir,
			remoteDataDir,
			winDir,
			winData,
			onProgress,
			beforeUpload,
			chunkBytes,
			chunkTimeoutMs,
			maxReconnects,
			customTransport
		});
	}

	const keepCache = new Set();
	const pkg = await buildCachedTgzArchive(stageDir, 'full', keepCache);
	pruneLocalArchiveCache(keepCache);
	const { contentDigest, archivePath, archiveSize, archiveSha256 } = pkg;
	let uploadCompleted = false;
	try {
		const totalMb = (archiveSize / (1024 * 1024)).toFixed(1);
		const partName = `.allde-upload-${archiveSha256.slice(0, 16)}.tgz.part`;

		if (beforeUpload) await beforeUpload();

		const execRemote = customTransport
			? customTransport.runCommand
			: (cmd, opts) => runSshCommand(cfg, password, cmd, opts);

		// 1. Fast remote content-digest deduplication check & stale partial cleanup
		if (targetKind === 'windows') {
			const prePs = [
				`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}`,
				'New-Item -ItemType Directory -Force -Path $dir, $data | Out-Null',
				`Get-ChildItem -LiteralPath $dir -Filter ".allde-upload-*.tgz.part" -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -ne ${psQuote(partName)} } | Remove-Item -Force -ErrorAction SilentlyContinue`,
				'$shaFile = Join-Path $dir ".allde-bundle-sha256"',
				'if ((Test-Path -LiteralPath $shaFile) -and (Test-Path -LiteralPath (Join-Path $dir "server.cjs")) -and (Test-Path -LiteralPath (Join-Path $dir "lib\\env-sync.cjs")) -and (Test-Path -LiteralPath (Join-Path $dir "extensions\\allde\\dist\\extension.js"))) {',
				`  if ((Get-Content -LiteralPath $shaFile -Raw).Trim().ToLower() -eq '${contentDigest}') { Write-Output "OC_BUNDLE_UP_TO_DATE"; exit 0 }`,
				'}',
				'Write-Output "OC_BUNDLE_NEED_UPLOAD"'
			].join('\n');
			const pre = await execRemote(encodePowerShellCommand(prePs), { timeoutMs: 45000, retries: 1 });
			if (pre.stdout.includes('OC_BUNDLE_UP_TO_DATE')) {
				uploadCompleted = true;
				onProgress('  远端部署包已是最新版本（内容哈希一致），跳过重复上传。');
				return { skipped: true, contentDigest, archiveSha256, archiveSize, reconnects: 0 };
			}
		} else {
			const preSh = [
				'set -e',
				`dir=${shQuote(remoteDir)}; data=${shQuote(remoteDataDir)}`,
				'mkdir -p "$dir" "$data"',
				'cd "$dir"',
				`for f in .allde-upload-*.tgz.part; do [ -e "$f" ] && [ "$f" != ${shQuote(partName)} ] && rm -f "$f" || true; done`,
				`if [ -f .allde-bundle-sha256 ] && [ "$(tr -d ' \\r\\n' <.allde-bundle-sha256)" = ${shQuote(contentDigest)} ] && [ -s server.cjs ] && [ -s lib/env-sync.cjs ] && [ -s extensions/allde/dist/extension.js ]; then`,
				'  echo OC_BUNDLE_UP_TO_DATE; exit 0;',
				'fi',
				'echo OC_BUNDLE_NEED_UPLOAD'
			].join('\n');
			const pre = await execRemote(preSh, { timeoutMs: 45000, retries: 1 });
			if (pre.stdout.includes('OC_BUNDLE_UP_TO_DATE')) {
				uploadCompleted = true;
				onProgress('  远端部署包已是最新版本（内容哈希一致），跳过重复上传。');
				return { skipped: true, contentDigest, archiveSha256, archiveSize, reconnects: 0 };
			}
		}

		onProgress(`  压缩后传输大小约 ${totalMb} MB（启用 128 KB 起步自适应分块校验与断点续传）...`);

		// 2. Adaptive ACK-paced upload with automatic resume on transient WAN drops
		const { reconnects, chunkSizesUsed, activeCfg } = await transferArchiveWithReconnects({
			archivePath,
			archiveSize,
			archiveSha256,
			partName,
			labelPrefix: '',
			cfg,
			password,
			targetKind,
			remoteDir,
			winDir,
			chunkBytes,
			chunkTimeoutMs,
			maxReconnects,
			onProgress,
			customTransport
		});
		if (activeCfg) cfg = activeCfg;

		// 3. Atomic remote extraction, verification & previous-backup rotation
		if (targetKind === 'windows') {
			const extractPs = [
				`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}`,
				`$tgz = Join-Path $dir ${psQuote(partName)}`,
				'$stamp = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds().ToString() + "-" + $PID',
				'$stage = Join-Path $dir (".allde-stage-" + $stamp)',
				'$old = Join-Path $dir (".allde-previous-" + $stamp)',
				'try {',
				'  if (-not (Test-Path -LiteralPath $tgz) -or (Get-Item -LiteralPath $tgz).Length -lt 128) { throw "远端部署包文件缺失" }',
				'  New-Item -ItemType Directory -Force -Path $stage | Out-Null',
				'  if (Get-Command tar.exe -ErrorAction SilentlyContinue) {',
				'    & tar.exe -xzf $tgz -C $stage',
				'    if ($LASTEXITCODE -ne 0) { throw "tar 解压失败 ($LASTEXITCODE)" }',
				'  } else {',
				'    $nodeEx = @((Join-Path $dir "node-runtime\\node.exe"), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe") | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1',
				'    if (-not $nodeEx) { throw "缺少 tar.exe 且未找到 node.exe 解压部署包" }',
				`    $untarJs = "${WINDOWS_UNTAR_INLINE_JS.replace(/"/g, '`"')}"`,
				'    & $nodeEx -e $untarJs $tgz $stage',
				'    if ($LASTEXITCODE -ne 0) { throw "Node 解压部署包失败 ($LASTEXITCODE)" }',
				'  }',
				'  foreach ($req in @("server.cjs", "lib\\env-sync.cjs", "extensions\\allde\\dist\\extension.js")) {',
				'    if (-not (Test-Path -LiteralPath (Join-Path $stage $req))) { throw ("部署包缺少关键文件: " + $req) }',
				'  }',
				'  foreach ($pf in @((Join-Path $data "vscode-server.pid"), (Join-Path $data "cloud-server.pid"))) {',
				'    if (Test-Path -LiteralPath $pf) {',
				'      try { $kpid = [int](Get-Content -LiteralPath $pf -Raw).Trim(); if ($kpid -gt 0) { & taskkill.exe /F /T /PID $kpid 2>$null | Out-Null }; Remove-Item -LiteralPath $pf -Force -ErrorAction SilentlyContinue } catch {}',
				'    }',
				'  }',
				'  Get-ChildItem -LiteralPath $dir -Directory -Filter ".allde-previous-*" -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue',
				'  New-Item -ItemType Directory -Force -Path (Join-Path $dir "extensions"), (Join-Path $old "extensions") | Out-Null',
				'  foreach ($part in @("lib", "extensions\\allde", "desktop-build.txt", "desktop-built-at.txt", "server.cjs")) {',
				'    $cur = Join-Path $dir $part; $st = Join-Path $stage $part; $bk = Join-Path $old $part',
				'    if (Test-Path -LiteralPath $cur) { Move-Item -LiteralPath $cur -Destination $bk -Force }',
				'    if (Test-Path -LiteralPath $st) { Move-Item -LiteralPath $st -Destination $cur -Force }',
				'  }',
				'  Get-ChildItem -LiteralPath $stage -File | ForEach-Object { Move-Item -LiteralPath $_.FullName -Destination (Join-Path $dir $_.Name) -Force }',
				`  [IO.File]::WriteAllText((Join-Path $dir ".allde-bundle-sha256"), "${contentDigest}", [Text.UTF8Encoding]::new($false))`,
				'  Write-Output "OC_UPLOAD_OK"',
				'} finally {',
				'  Remove-Item -LiteralPath $tgz -Force -ErrorAction SilentlyContinue',
				'  Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue',
				'}'
			].join('\n');
			const extRes = await execRemote(encodePowerShellCommand(extractPs), { timeoutMs: 180000, retries: 1 });
			if (!extRes.stdout.includes('OC_UPLOAD_OK')) {
				throw new Error(`Windows 云端解压替换未确认成功：${extRes.stderr}`);
			}
		} else {
			const extractSh = [
				'set -eu',
				`dir=${shQuote(remoteDir)}`,
				`mkdir -p "$dir" ${shQuote(remoteDataDir)}`,
				'cd "$dir"',
				'rmdir .allde-install-lock 2>/dev/null || true; mkdir .allde-install-lock',
				`trap 'rmdir .allde-install-lock 2>/dev/null || :' EXIT`,
				`tgz=${shQuote(partName)}`,
				'test -s "$tgz" || exit 39',
				'stage=$(mktemp -d ./.allde-stage.XXXXXX)',
				'chmod 755 "$stage" 2>/dev/null || true',
				'tar -xzf "$tgz" -C "$stage"',
				'test -s "$stage/server.cjs" && test -s "$stage/lib/env-sync.cjs" && test -s "$stage/extensions/allde/dist/extension.js" || { rm -rf "$stage"; exit 40; }',
				'rm -rf ./.allde-previous.* 2>/dev/null || true',
				'old=$(mktemp -d ./.allde-previous.XXXXXX)',
				'mkdir -p extensions "$old/extensions"',
				'for part in lib extensions/allde desktop-build.txt desktop-built-at.txt server.cjs; do',
				'  if [ -e "$part" ]; then mv "$part" "$old/$part"; fi',
				'  if [ -e "$stage/$part" ]; then mv "$stage/$part" "$part"; fi',
				'done',
				'for item in "$stage"/*; do if [ -f "$item" ]; then mv "$item" ./; fi; done',
				`printf '%s\\n' ${shQuote(contentDigest)} >.allde-bundle-sha256`,
				'rm -f "$tgz"',
				'rm -rf "$stage" 2>/dev/null || :',
				'echo OC_UPLOAD_OK'
			].join('\n');
			const extRes = await execRemote(extractSh, { timeoutMs: 180000, retries: 1 });
			if (!extRes.stdout.includes('OC_UPLOAD_OK')) {
				throw new Error(`上传解压未确认成功：${extRes.stderr}`);
			}
		}
		uploadCompleted = true;
		onProgress('上传与原子解压完成。');
		return { skipped: false, contentDigest, archiveSha256, archiveSize, reconnects, chunkSizesUsed };
	} finally {
		if (uploadCompleted || customTransport) {
			try { fs.rmSync(archivePath, { force: true }); } catch { }
		}
	}
}

async function probePosixRemote(cfg, password) {
	const probeScript = [
		'export PATH="/opt/allde-cloud/node-runtime/bin:$HOME/.allde-cloud/node-runtime/bin:$HOME/allde-cloud/node-runtime/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
		'OS=$(uname -s 2>/dev/null || echo unknown)',
		'ARCH=$(uname -m 2>/dev/null || echo unknown)',
		'ALPINE=0; [ -f /etc/alpine-release ] && ALPINE=1',
		'GLIBC=""',
		'if [ "$OS" = "Linux" ] && [ "$ALPINE" = "0" ] && command -v ldd >/dev/null 2>&1; then GLIBC=$(ldd --version 2>&1 | sed -n "1s/.* \\([0-9][0-9]*\\.[0-9][0-9]*\\).*/\\1/p"); fi',
		'SUDO=0; command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 && SUDO=1',
		'GIT_OK=0; command -v git >/dev/null 2>&1 && GIT_OK=1',
		'DOCKER_OK=0; command -v docker >/dev/null 2>&1 && DOCKER_OK=1',
		'MEM_MB=$(awk "/^MemTotal:/{printf \\"%d\\", \\$2/1024}" /proc/meminfo 2>/dev/null || (sysctl -n hw.memsize 2>/dev/null | awk "{printf \\"%d\\", \\$1/1048576}") || echo 0)',
		'SWAP_MB=$(awk "/^SwapTotal:/{printf \\"%d\\", \\$2/1024}" /proc/meminfo 2>/dev/null || echo 0)',
		'DISK_MB=$(df -Pm "${HOME:-/}" 2>/dev/null | awk "NR==2{print \\$4}" || echo 0)',
		'TZ_OFF=$(date +%z 2>/dev/null || true)',
		'NODE_BIN=$(command -v node 2>/dev/null || true)',
		'NODE_VER=""',
		'if [ -n "$NODE_BIN" ]; then NODE_VER=$("$NODE_BIN" -v 2>/dev/null || true); fi',
		'DISTRO=$(awk -F= "/^PRETTY_NAME=/{gsub(/^\\"|\\"$/, \\"\\", \\$2); print \\$2; exit}" /etc/os-release 2>/dev/null || sw_vers -productName 2>/dev/null || echo "$OS")',
		'echo "OC_PROBE OS=$OS ARCH=$ARCH ALPINE=$ALPINE GLIBC=${GLIBC:-none} SUDO=$SUDO GIT=$GIT_OK DOCKER=$DOCKER_OK MEM=${MEM_MB:-0} SWAP=${SWAP_MB:-0} DISK=${DISK_MB:-0} TZ=${TZ_OFF:-none} NODE=$NODE_BIN VER=$NODE_VER UID=$(id -u 2>/dev/null || echo 1000) HOME_DIR=$HOME"',
		'echo "OC_DISTRO=$DISTRO"'
	].join('; ');
	const probe = await runSshCommand(cfg, password, probeScript, { timeoutMs: 45000, retries: 3, successMarker: 'OC_PROBE ' });
	const redirectUser = extractCloudInitRedirectUser(`${probe.stdout}\n${probe.stderr}`);
	if (redirectUser && redirectUser !== normalizeSshTarget(cfg).user) {
		return { kind: 'redirect', redirectUser };
	}
	const m = /OC_PROBE OS=(\S+) ARCH=(\S+) ALPINE=(\d) GLIBC=(\S+) SUDO=(\d) GIT=(\d) DOCKER=(\d) MEM=(\d+) SWAP=(\d+) DISK=(\d+) TZ=(\S+) NODE=(\S*) VER=(\S*) UID=(\S+) HOME_DIR=(.+)/.exec(probe.stdout);
	if (!m) return null;
	const osName = m[1];
	if (/^(MINGW|MSYS|CYGWIN|Windows)/i.test(osName)) return null;
	const dm = /^OC_DISTRO=(.+)$/m.exec(probe.stdout);
	return {
		kind: 'posix',
		remoteOs: osName,
		remoteArch: m[2],
		isAlpine: m[3] === '1',
		glibcVer: m[4] === 'none' ? '' : m[4],
		hasPasswordlessSudo: m[5] === '1',
		hasGit: m[6] === '1',
		hasDocker: m[7] === '1',
		memMb: Number(m[8]) || 0,
		swapMb: Number(m[9]) || 0,
		diskFreeMb: Number(m[10]) || 0,
		remoteTz: m[11] === 'none' ? '' : m[11],
		remoteNode: m[12],
		remoteNodeVer: m[13],
		remoteUid: m[14],
		remoteHome: m[15].trim(),
		remoteDistro: dm ? dm[1].trim() : osName
	};
}

async function probeWindowsRemote(cfg, password) {
	const ps = [
		'$arch = if ($env:PROCESSOR_ARCHITECTURE -match "ARM64") { "arm64" } else { "x64" }',
		'$isAdmin = if (([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { "1" } else { "0" }',
		'$nodeBin = ""',
		'$nodeVer = ""',
		'foreach ($c in @((Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe", "C:\\AllDe-Cloud\\node-runtime\\node.exe")) {',
		'  if ($c -and (Test-Path -LiteralPath $c)) { try { $v = (& $c -v 2>$null).Trim(); if ($v) { $nodeBin = $c; $nodeVer = $v; break } } catch {} }',
		'}',
		'$localApp = if ($env:LOCALAPPDATA) { $env:LOCALAPPDATA } else { Join-Path $HOME "AppData\\Local" }',
		'Write-Output ("OC_WIN_PROBE ARCH=" + $arch + " ADMIN=" + $isAdmin + " VER=" + $nodeVer + " LOCALAPP=" + $localApp)'
	].join('\n');
	const probe = await runSshCommand(cfg, password, encodePowerShellCommand(ps), { timeoutMs: 45000, retries: 3, successMarker: 'OC_WIN_PROBE ' });
	const m = /OC_WIN_PROBE ARCH=(\S+) ADMIN=(\d) VER=(\S*) LOCALAPP=(.+)/.exec(probe.stdout);
	if (!m) return null;
	return {
		kind: 'windows',
		remoteOs: 'Windows_NT',
		remoteArch: m[1],
		isAdmin: m[2] === '1',
		remoteNodeVer: m[3] || '',
		remoteUid: m[2] === '1' ? '0' : '1000',
		localAppData: m[4].trim()
	};
}

async function probeOnceWithUser(cfg, password) {
	const preferWin = cfg.serverPlatform === 'windows'
		|| /^administrator$/i.test(String(cfg.sshUser || '').trim())
		|| /^[A-Za-z]:[\\/]/.test(String(cfg.remoteDir || '').trim());

	if (preferWin) {
		try {
			const win = await probeWindowsRemote(cfg, password);
			if (win) return win;
		} catch (winErr) {
			if (/SSH 认证被拒绝|服务器 22 端口未开启|连接被拒绝|连接云服务器超时|主机指纹发生变化|该镜像禁止以|私钥/.test(winErr.message)) {
				throw winErr;
			}
		}
		const posix = await probePosixRemote(cfg, password);
		if (posix) return posix;
		throw new Error('无法识别远端服务器系统环境，请确认服务器已开启 SSH (Linux / macOS / Windows OpenSSH)');
	}

	let firstErr = null;
	try {
		const posix = await probePosixRemote(cfg, password);
		if (posix) return posix;
	} catch (err) {
		if (/SSH 认证被拒绝|服务器 22 端口未开启|连接被拒绝|连接云服务器超时|主机指纹发生变化|该镜像禁止以|私钥/.test(err.message)) {
			throw err;
		}
		firstErr = err;
	}
	try {
		const win = await probeWindowsRemote(cfg, password);
		if (win) return win;
	} catch (winErr) {
		if (!firstErr) firstErr = winErr;
	}
	throw firstErr || new Error('无法识别远端服务器系统环境');
}

function candidateFallbackUsers(cfg) {
	const current = normalizeSshTarget(cfg).user;
	const preset = cfg.providerPreset ? SERVER_PRESETS[cfg.providerPreset] : null;
	const pool = Array.isArray(preset && preset.fallbackUsers) && preset.fallbackUsers.length
		? preset.fallbackUsers
		: (cfg.serverPlatform === 'windows' ? ['Administrator', 'azureuser'] : ['root', 'ubuntu', 'debian', 'ec2-user', 'opc', 'admin']);
	const maxTries = cfg.sshAuthType === 'key' ? 4 : 2;
	return pool.filter((u) => u && u !== current).slice(0, maxTries);
}

async function detectRemoteEnvironment(cfg, password, onProgress = () => {}) {
	const initialUser = normalizeSshTarget(cfg).user;
	try {
		const res = await probeOnceWithUser(cfg, password);
		if (res && res.kind === 'redirect' && res.redirectUser) {
			onProgress(`  检测到该镜像要求使用账号「${res.redirectUser}」登录，正在自动切换重连...`);
			const altCfg = { ...cfg, sshUser: res.redirectUser };
			const retried = await probeOnceWithUser(altCfg, password);
			if (retried && retried.kind !== 'redirect') {
				return { ...retried, resolvedSshUser: res.redirectUser };
			}
		}
		return { ...res, resolvedSshUser: initialUser };
	} catch (err) {
		const redirectMatch = /要求改用用户名「([A-Za-z0-9._-]+)」/.exec(err && err.message ? err.message : '');
		if (redirectMatch && redirectMatch[1] !== initialUser) {
			const nextUser = redirectMatch[1];
			onProgress(`  检测到该镜像要求使用账号「${nextUser}」登录，正在自动切换重连...`);
			const altCfg = { ...cfg, sshUser: nextUser };
			const retried = await probeOnceWithUser(altCfg, password);
			if (retried && retried.kind !== 'redirect') {
				return { ...retried, resolvedSshUser: nextUser };
			}
		}
		// Safe bounded fallback when a vendor's image uses a different default SSH username (e.g. ubuntu vs root vs lighthouse vs ec2-user)
		if (cfg.autoFallbackUser !== false && /SSH 认证被拒绝/.test(err && err.message ? err.message : '')) {
			const fallbacks = candidateFallbackUsers(cfg);
			for (const altUser of fallbacks) {
				onProgress(`  账号「${initialUser}」认证未通过，正在尝试该厂商常见镜像账号「${altUser}」...`);
				try {
					const altCfg = { ...cfg, sshUser: altUser };
					const retried = await probeOnceWithUser(altCfg, password);
					if (retried && retried.kind === 'redirect' && retried.redirectUser) {
						const r2 = await probeOnceWithUser({ ...cfg, sshUser: retried.redirectUser }, password);
						if (r2 && r2.kind !== 'redirect') return { ...r2, resolvedSshUser: retried.redirectUser };
					}
					if (retried && retried.kind !== 'redirect') {
						onProgress(`  已自动适配该镜像 SSH 账号为「${altUser}」`);
						return { ...retried, resolvedSshUser: altUser };
					}
				} catch { /* try next fallback */ }
			}
		}
		throw err;
	}
}

function resolveWindowsRemoteDirs(cfg, envInfo) {
	let rawDir = String(cfg.remoteDir || '').trim();
	if (!rawDir || rawDir.startsWith('/')) {
		rawDir = envInfo.isAdmin ? 'C:/AllDe-Cloud' : path.win32.join(envInfo.localAppData || 'C:\\AllDe-Cloud', 'AllDe-Cloud').replace(/\\/g, '/');
	}
	const winDir = rawDir.replace(/\//g, '\\').replace(/\\+$/, '');
	const rawData = String(cfg.remoteDataDir || '').trim();
	const winData = (!rawData || rawData.startsWith('/'))
		? `${winDir}\\data`
		: rawData.replace(/\//g, '\\').replace(/\\+$/, '');
	return {
		remoteDir: winDir.replace(/\\/g, '/'),
		remoteDataDir: winData.replace(/\\/g, '/'),
		winDir,
		winData
	};
}

async function deployWindowsCloudServer({ appRoot, cfg, password, envInfo, remotePort, bindHost, onProgress, beforeUpload }) {
	const { remoteDir, remoteDataDir, winDir, winData } = resolveWindowsRemoteDirs(cfg, envInfo);
	const major = envInfo.remoteNodeVer ? Number(envInfo.remoteNodeVer.replace(/^v/, '').split('.')[0]) : 0;

	if (!major || major < 20) {
		onProgress(`[1.5/5] 远端缺少 Node.js 20+，正在自动下载免安装 Node.js ${NODE_LTS_VERSION} (Windows ${envInfo.remoteArch})...`);
		const arch = envInfo.remoteArch === 'arm64' ? 'arm64' : 'x64';
		const winNodeUrls = isCnMirrorPreferred(cfg, envInfo)
			? [
				`"https://npmmirror.com/mirrors/node/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-win-${arch}.zip"`,
				`"https://nodejs.org/dist/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-win-${arch}.zip"`
			]
			: [
				`"https://nodejs.org/dist/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-win-${arch}.zip"`,
				`"https://npmmirror.com/mirrors/node/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-win-${arch}.zip"`
			];
		const nodePs = [
			`$dir = ${psQuote(winDir)}`,
			'$nodeHome = Join-Path $dir "node-runtime"',
			'$nodeExe = Join-Path $nodeHome "node.exe"',
			'if (-not (Test-Path -LiteralPath $nodeExe)) {',
			'  New-Item -ItemType Directory -Force -Path $dir | Out-Null',
			`  $urls = @(${winNodeUrls.join(', ')})`,
			'  $zip = Join-Path $env:TEMP ("allde-node-" + $PID + ".zip")',
			'  $ok = $false',
			'  foreach ($u in $urls) {',
			'    try {',
			'      Write-Output ("Downloading " + $u)',
			'      if (Get-Command curl.exe -ErrorAction SilentlyContinue) {',
			'        & curl.exe -fSL --connect-timeout 15 --speed-limit 20480 --speed-time 15 --max-time 210 -o $zip $u',
			'        if ($LASTEXITCODE -eq 0 -and (Test-Path $zip) -and (Get-Item $zip).Length -gt 5MB) { $ok = $true; break }',
			'      }',
			'      Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing -TimeoutSec 210',
			'      if ((Test-Path $zip) -and (Get-Item $zip).Length -gt 5MB) { $ok = $true; break }',
			'    } catch {}',
			'  }',
			'  if (-not $ok) { throw "下载 Windows Node.js 22 LTS 失败，请检查服务器外网连通性" }',
			'  $ex = Join-Path $env:TEMP ("allde-node-ex-" + $PID)',
			'  Remove-Item -LiteralPath $ex -Recurse -Force -ErrorAction SilentlyContinue',
			'  New-Item -ItemType Directory -Force -Path $ex | Out-Null',
			'  try {',
			'    if (Get-Command tar.exe -ErrorAction SilentlyContinue) { & tar.exe -xf $zip -C $ex } else { Expand-Archive -LiteralPath $zip -DestinationPath $ex -Force }',
			'    $sub = Get-ChildItem -LiteralPath $ex -Directory | Select-Object -First 1',
			'    if (-not $sub) { throw "解压 Node.js 失败" }',
			'    Remove-Item -LiteralPath $nodeHome -Recurse -Force -ErrorAction SilentlyContinue',
			'    Move-Item -LiteralPath $sub.FullName -Destination $nodeHome -Force',
			'  } finally {',
			'    Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue',
			'    Remove-Item -LiteralPath $ex -Recurse -Force -ErrorAction SilentlyContinue',
			'  }',
			'}',
			'& $nodeExe -v'
		].join('\n');
		const ni = await runSshCommand(cfg, password, encodePowerShellCommand(nodePs), {
			timeoutMs: 300000,
			retries: 1,
			onStdout: (s) => { const t = s.trim(); if (t) onProgress(`  ${t}`); }
		});
		onProgress(`云端 Node.js 已就绪：${ni.stdout.trim().split(/\r?\n/).pop()}`);
	}

	onProgress('[2/5] 正在打包本机最新版云端服务与 AllDe 扩展...');
	const bundle = await buildTempDeployBundleAsync({ appRoot, targetKind: 'windows', onLog: (msg) => onProgress(`  ${msg}`) });

	try {
		onProgress(`[3/5] 正在通过 SSH 加密流上传并原子更新到 ${winDir} ...`);
		await uploadBundleResumableOverSsh({
			stageDir: bundle.stageDir,
			cfg,
			password,
			targetKind: 'windows',
			remoteDir,
			remoteDataDir,
			winDir,
			winData,
			onProgress,
			beforeUpload
		});
	} finally {
		bundle.cleanup();
	}

	onProgress('[4/5] 正在注册 Windows 开机自启后台服务并获取连接令牌...');
	const startPs = [
		`$dir = ${psQuote(winDir)}`,
		`$data = ${psQuote(winData)}`,
		`$proj = Join-Path $data "projects"`,
		`$port = ${remotePort}`,
		`$bind = ${psQuote(bindHost)}`,
		'New-Item -ItemType Directory -Force -Path $data, $proj | Out-Null',
		'$nodeCandidates = @((Join-Path $dir "node-runtime\\node.exe"), (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue), "C:\\Program Files\\nodejs\\node.exe")',
		'$nodeBin = ""',
		'foreach ($c in $nodeCandidates) { if ($c -and (Test-Path -LiteralPath $c)) { try { $v = (& $c -v 2>$null).Trim(); if ($v -match "^v(\\d+)\\." -and [int]$Matches[1] -ge 20) { $nodeBin = $c; break } } catch {} } }',
		'if (-not $nodeBin) { throw "未找到可用的 Node.js 20+ 运行时" }',
		'$srv = Join-Path $dir "server.cjs"',
		'$runner = Join-Path $dir "run-daemon.cmd"',
		'$lines = @("@echo off", "chcp 65001 >nul", "setlocal", "set `"PATH=%~dp0node-runtime;%PATH%`"", ("set `"ALLDE_CLOUD_HOME=" + $data + "`""), ("set `"ALLDE_CLOUD_PROJECTS=" + $proj + "`""), ("set `"ALLDE_CLOUD_HOST=" + $bind + "`""), ("set `"ALLDE_CLOUD_PORT=" + $port + "`""), ("`"" + $nodeBin + "`" `"" + $srv + "`" >> `"" + $data + "\\stdout.log`" 2>&1"))',
		'[IO.File]::WriteAllLines($runner, $lines, [Text.UTF8Encoding]::new($false))',
		'$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)',
		'$mode = "wmi"',
		'if ($isAdmin) {',
		'  $tn = "AllDeCloudServer"',
		'  & schtasks.exe /End /TN $tn 2>$null | Out-Null',
		'  & schtasks.exe /Delete /TN $tn /F 2>$null | Out-Null',
		'  $s4uOk = $false',
		'  try {',
		'    if (Get-Command Register-ScheduledTask -ErrorAction SilentlyContinue) {',
		'      $act = New-ScheduledTaskAction -Execute "cmd.exe" -Argument ("/c `"" + $runner + "`"") -WorkingDirectory $dir',
		'      $trig = New-ScheduledTaskTrigger -AtStartup',
		'      $acct = if ($env:USERDOMAIN) { "$env:USERDOMAIN\\$env:USERNAME" } else { $env:USERNAME }',
		'      $princ = New-ScheduledTaskPrincipal -UserId $acct -LogonType S4U -RunLevel Highest',
		'      $set = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)',
		'      Register-ScheduledTask -TaskName $tn -Action $act -Trigger $trig -Principal $princ -Settings $set -Force | Out-Null',
		'      Start-ScheduledTask -TaskName $tn | Out-Null',
		'      $s4uOk = $true; $mode = "schtasks-user"',
		'    }',
		'  } catch { $s4uOk = $false }',
		'  if (-not $s4uOk) {',
		'    & schtasks.exe /Create /TN $tn /SC ONSTART /RU SYSTEM /RL HIGHEST /TR ("`"" + $runner + "`"") /F | Out-Null',
		'    & schtasks.exe /Run /TN $tn | Out-Null',
		'    $mode = "schtasks-system"',
		'  }',
		'  if ($bind -eq "0.0.0.0") {',
		'    Remove-NetFirewallRule -DisplayName "AllDe Cloud Server" -ErrorAction SilentlyContinue',
		'    New-NetFirewallRule -DisplayName "AllDe Cloud Server" -Direction Inbound -Protocol TCP -LocalPort $port -Action Allow | Out-Null',
		'  }',
		'} else {',
		'  Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ("cmd.exe /c `"" + $runner + "`"") } | Out-Null',
		'}',
		'$ready = $false',
		'for ($i = 0; $i -lt 20; $i++) {',
		'  try {',
		'    $r = Invoke-WebRequest -Uri ("http://127.0.0.1:" + $port + "/healthz") -UseBasicParsing -TimeoutSec 2',
		'    if ($r.StatusCode -eq 200) { $ready = $true; break }',
		'  } catch {}',
		'  Start-Sleep -Seconds 1',
		'}',
		'if (-not $ready) {',
		'  # Fallback detached WMI launch if scheduled task took longer or policy blocked SYSTEM run',
		'  Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ("cmd.exe /c `"" + $runner + "`"") } | Out-Null',
		'  for ($j = 0; $j -lt 12; $j++) {',
		'    try { $r = Invoke-WebRequest -Uri ("http://127.0.0.1:" + $port + "/healthz") -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ready = $true; break } } catch {}',
		'    Start-Sleep -Seconds 1',
		'  }',
		'}',
		'$env:ALLDE_CLOUD_HOME = $data',
		'$tok = (& $nodeBin $srv --home $data --print-token).Trim()',
		'Write-Output ("OC_DEPLOY_RESULT MODE=" + $mode + " PORT=" + $port + " TOKEN=" + $tok)'
	].join('\n');

	const started = await runSshCommand(cfg, password, encodePowerShellCommand(startPs), { timeoutMs: 120000, retries: 3, successMarker: 'OC_DEPLOY_RESULT ' });
	const resMatch = /OC_DEPLOY_RESULT MODE=(\S+) PORT=(\d+) TOKEN=(\S+)/.exec(started.stdout);
	if (!resMatch) {
		throw new Error('Windows 云端服务启动未返回有效回执，请检查服务器日志');
	}
	const [, serviceMode, deployedPort, token] = resMatch;
	onProgress(`[5/5] Windows 云端服务已启动（模式：${serviceMode}，端口：${deployedPort}），正在建立本机加密连接...`);
	return {
		serviceMode,
		remotePort: Number(deployedPort),
		remoteDir,
		remoteDataDir,
		token,
		remoteOs: 'Windows_NT',
		remoteArch: envInfo.remoteArch,
		remoteUid: envInfo.remoteUid,
		resolvedSshUser: envInfo.resolvedSshUser || normalizeSshTarget(cfg).user,
		serverPlatform: 'windows'
	};
}

/**
 * One-click fully automated cloud server deployment over SSH — all inside AllDe.
 * Supports:
 *  - Windows Server 2016/2019/2022/2025 (LightNode, Tencent, Aliyun, AWS, Vultr, RackNerd, etc.)
 *  - Linux glibc >= 2.28 & Alpine musl (x64 & arm64; Ubuntu, Debian, Alma, Rocky, Oracle OCI, AWS EC2, openSUSE, Arch, Alpine)
 *  - macOS (x64 & Apple Silicon arm64)
 *  - Root AND non-root SSH users with cloud-init redirect & vendor fallback detection
 *  - Low-RAM VPS (1GB–3GB RAM) automatic 2GB swapfile provisioning to prevent OOM kills
 *  - Domestic China & global mirror auto-ordering with fast stall failover
 */
async function deployCloudServerOverSsh({ appRoot, cfg, password, onProgress = () => {}, beforeUpload }) {
	const remotePort = Math.max(1024, Math.min(65530, Number(cfg.remotePort) || 8760));
	const bindHost = cfg.transport === 'ssh-tunnel' ? '127.0.0.1' : '0.0.0.0';

	if (cfg && cfg.proxyOverride && cfg.proxyOverride.nodeName) {
		const lat = cfg.proxyOverride.latencyMs ? ` · ${cfg.proxyOverride.latencyMs}ms` : '';
		onProgress(`[1/5] 正在连接云服务器并自动识别系统环境（已从导入节点池自动择优：「${cfg.proxyOverride.nodeName}」${lat}）...`);
	} else if (cfg && cfg.resolvedProxyNode === '直连') {
		const lat = cfg.resolvedProxyLatencyMs ? ` · ${cfg.resolvedProxyLatencyMs}ms` : '';
		onProgress(`[1/5] 正在连接云服务器并自动识别系统环境（已与导入节点池测速比对：直连最快${lat}）...`);
	} else {
		const detectedProxy = cfg && cfg.useSystemProxy !== false ? detectSystemProxyForHost(normalizeSshTarget(cfg).host) : null;
		if (detectedProxy) {
			onProgress(`[1/5] 正在连接云服务器并自动识别系统环境（已复用本机系统代理 ${detectedProxy.host}:${detectedProxy.port} 加速跨境连接）...`);
		} else {
			onProgress('[1/5] 正在连接云服务器并自动识别系统环境...');
		}
	}
	const envInfo = await detectRemoteEnvironment(cfg, password, onProgress);
	const effectiveCfg = envInfo.resolvedSshUser && envInfo.resolvedSshUser !== normalizeSshTarget(cfg).user
		? { ...cfg, sshUser: envInfo.resolvedSshUser }
		: cfg;

	if (envInfo.kind === 'windows') {
		onProgress(`已连接服务器：Windows Server / ${envInfo.remoteArch}（Node: ${envInfo.remoteNodeVer || '未安装'}，管理员: ${envInfo.isAdmin ? '是' : '否'}）`);
		return deployWindowsCloudServer({ appRoot, cfg: effectiveCfg, password, envInfo, remotePort, bindHost, onProgress, beforeUpload });
	}

	const memDesc = envInfo.memMb ? `${envInfo.memMb} MB RAM / ${envInfo.swapMb || 0} MB Swap` : '未知内存';
	const diskDesc = envInfo.diskFreeMb ? `剩余磁盘 ${(envInfo.diskFreeMb / 1024).toFixed(1)} GB` : '';
	const libcDesc = envInfo.isAlpine ? 'Alpine musl' : (envInfo.glibcVer ? `glibc ${envInfo.glibcVer}` : envInfo.remoteOs);
	onProgress(`已连接服务器：${envInfo.remoteDistro || envInfo.remoteOs} / ${envInfo.remoteArch}（${libcDesc}，${memDesc}${diskDesc ? '，' + diskDesc : ''}，Node: ${envInfo.remoteNodeVer || '未安装'}）`);

	const preflight = validatePosixPreflight(envInfo);
	for (const w of preflight.warnings) {
		onProgress(`  [提示] ${w}`);
	}

	const { remoteOs, remoteArch, isAlpine, hasPasswordlessSudo, remoteNodeVer, remoteUid, remoteHome } = envInfo;
	let remoteDir = String(effectiveCfg.remoteDir || (remoteOs === 'Darwin' ? '~/allde-cloud' : '/opt/allde-cloud')).trim() || '/opt/allde-cloud';
	if (/^[A-Za-z]:[\\/]/.test(remoteDir)) {
		remoteDir = remoteOs === 'Darwin' ? '~/allde-cloud' : '/opt/allde-cloud';
	}
	if (remoteDir.startsWith('~/') && remoteHome) {
		remoteDir = `${remoteHome.replace(/\/+$/, '')}/${remoteDir.slice(2)}`;
	} else if (remoteDir === '~' && remoteHome) {
		remoteDir = `${remoteHome.replace(/\/+$/, '')}/allde-cloud`;
	}
	const isRoot = remoteUid === '0';
	// Adapt default /opt/allde-cloud for non-root users (ubuntu, opc, ec2-user, macOS admin, etc.)
	if (!isRoot && remoteDir === '/opt/allde-cloud' && (!hasPasswordlessSudo || remoteOs === 'Darwin') && remoteHome) {
		remoteDir = `${remoteHome.replace(/\/+$/, '')}/.allde-cloud`;
		onProgress(`  当前为非 root 账号，安装目录已自动适配为 ${remoteDir}`);
	}
	const remoteDataDir = String(effectiveCfg.remoteDataDir && !/^[A-Za-z]:[\\/]/.test(effectiveCfg.remoteDataDir) ? effectiveCfg.remoteDataDir : `${remoteDir}/data`).trim();

	// Ensure base directory exists, install missing core deps (tar, gzip, curl/wget; plus Alpine compat libs; git best-effort),
	// and auto-provision 2GB swap on low-RAM (<= 3GB) Linux VPS with < 1GB swap so VS Code Server never OOM-kills.
	const wantAutoSwap = remoteOs === 'Linux' && (isRoot || hasPasswordlessSudo) && envInfo.memMb > 0 && envInfo.memMb <= 3072 && envInfo.swapMb < 1024 && envInfo.diskFreeMb >= 4096;
	if (wantAutoSwap) {
		onProgress(`  检测到低内存实例（${envInfo.memMb} MB RAM，当前 Swap ${envInfo.swapMb} MB），将尝试自动配置 2 GB Swap 防止 OOM 崩溃...`);
	}
	const prepDirCmd = [
		'set -e',
		'export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
		`DIR=${shQuote(remoteDir)}; DATA=${shQuote(remoteDataDir)}`,
		'if mkdir -p "$DIR" "$DATA" 2>/dev/null && [ -w "$DIR" ]; then :;',
		'elif command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then',
		'  sudo -n mkdir -p "$DIR" "$DATA" && sudo -n chown -R "$(id -u):$(id -g)" "$DIR" "$DATA";',
		'else',
		'  echo "ERROR: cannot write to $DIR" >&2; exit 1;',
		'fi',
		'SUDO_PFX=""; [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 && SUDO_PFX="sudo -n"',
		'CAN_PKG=0; { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO_PFX" ]; } && CAN_PKG=1',
		'if [ -f /etc/alpine-release ] && [ "$CAN_PKG" = "1" ] && command -v apk >/dev/null 2>&1; then',
		'  $SUDO_PFX apk add --no-cache tar gzip curl ca-certificates git bash libstdc++ libgcc gcompat >/dev/null 2>&1 || $SUDO_PFX apk add --no-cache tar gzip curl ca-certificates git bash libstdc++ libgcc || true',
		'elif [ "$CAN_PKG" = "1" ] && { ! command -v tar >/dev/null 2>&1 || ! command -v gzip >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1 || { ! command -v curl >/dev/null 2>&1 && ! command -v wget >/dev/null 2>&1; }; }; then',
		'  if command -v apt-get >/dev/null 2>&1; then',
		'    DEBIAN_FRONTEND=noninteractive $SUDO_PFX apt-get -o DPkg::Lock::Timeout=60 update -y >/dev/null 2>&1 || true',
		'    DEBIAN_FRONTEND=noninteractive $SUDO_PFX apt-get -o DPkg::Lock::Timeout=60 install -y --no-install-recommends tar gzip curl ca-certificates git >/dev/null 2>&1 || DEBIAN_FRONTEND=noninteractive $SUDO_PFX apt-get -o DPkg::Lock::Timeout=60 install -y tar gzip curl ca-certificates || true',
		'  elif command -v dnf >/dev/null 2>&1; then $SUDO_PFX dnf install -y tar gzip curl ca-certificates git >/dev/null 2>&1 || $SUDO_PFX dnf install -y tar gzip curl ca-certificates || true;',
		'  elif command -v yum >/dev/null 2>&1; then $SUDO_PFX yum install -y tar gzip curl ca-certificates git >/dev/null 2>&1 || $SUDO_PFX yum install -y tar gzip curl ca-certificates || true;',
		'  elif command -v zypper >/dev/null 2>&1; then $SUDO_PFX zypper --non-interactive install -y tar gzip curl ca-certificates git >/dev/null 2>&1 || $SUDO_PFX zypper --non-interactive install -y tar gzip curl ca-certificates || true;',
		'  elif command -v pacman >/dev/null 2>&1; then $SUDO_PFX pacman -Sy --noconfirm --needed tar gzip curl ca-certificates git >/dev/null 2>&1 || true;',
		'  fi',
		'fi',
		'command -v tar >/dev/null 2>&1 || { echo "ERROR: missing tar on remote server" >&2; exit 1; }',
		'command -v gzip >/dev/null 2>&1 || { echo "ERROR: missing gzip on remote server" >&2; exit 1; }',
		'command -v curl >/dev/null 2>&1 || command -v wget >/dev/null 2>&1 || { echo "ERROR: missing curl and wget on remote server" >&2; exit 1; }',
		...(wantAutoSwap ? [
			'if [ ! -f /swapfile ] && ! grep -q "^/swapfile " /proc/swaps 2>/dev/null; then',
			'  if { $SUDO_PFX fallocate -l 2G /swapfile 2>/dev/null || $SUDO_PFX dd if=/dev/zero of=/swapfile bs=1M count=2048 2>/dev/null; } && $SUDO_PFX chmod 600 /swapfile && $SUDO_PFX mkswap /swapfile >/dev/null 2>&1 && $SUDO_PFX swapon /swapfile >/dev/null 2>&1; then',
			'    grep -q "^/swapfile " /etc/fstab 2>/dev/null || echo "/swapfile none swap sw 0 0" | $SUDO_PFX tee -a /etc/fstab >/dev/null 2>&1 || true',
			'    echo "OC_SWAP_OK"',
			'  else',
			'    $SUDO_PFX rm -f /swapfile 2>/dev/null || true',
			'    echo "OC_SWAP_SKIP"',
			'  fi',
			'fi'
		] : [])
	].join('\n');
	const prepRes = await runSshCommand(effectiveCfg, password, prepDirCmd, { timeoutMs: 210000, retries: 3 });
	if (prepRes.stdout.includes('OC_SWAP_OK')) {
		onProgress('  已自动开启 2 GB Swap 并写入开机挂载。');
	} else if (prepRes.stdout.includes('OC_SWAP_SKIP')) {
		onProgress('  当前虚拟化/容器环境不允许内核挂载 Swap，已自动跳过。');
	}

	const major = remoteNodeVer ? Number(remoteNodeVer.replace(/^v/, '').split('.')[0]) : 0;
	let nodeBinExpr = 'node';
	if (!major || major < 20) {
		const preferCn = isCnMirrorPreferred(effectiveCfg, envInfo);
		onProgress(`[1.5/5] 远端缺少 Node.js 20+，正在自动下载免安装 Node.js ${NODE_LTS_VERSION}${preferCn ? '（优先国内镜像）' : ''}...`);
		const archSlug = /^(aarch64|arm64)$/i.test(remoteArch) ? 'arm64' : 'x64';
		const osSlug = remoteOs === 'Darwin' ? 'darwin' : 'linux';
		const urls = isAlpine
			? [
				`https://unofficial-builds.nodejs.org/download/release/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-linux-${archSlug}-musl.tar.gz`
			]
			: preferCn
				? [
					`https://npmmirror.com/mirrors/node/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-${osSlug}-${archSlug}.tar.gz`,
					`https://nodejs.org/dist/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-${osSlug}-${archSlug}.tar.gz`
				]
				: [
					`https://nodejs.org/dist/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-${osSlug}-${archSlug}.tar.gz`,
					`https://npmmirror.com/mirrors/node/${NODE_LTS_VERSION}/node-${NODE_LTS_VERSION}-${osSlug}-${archSlug}.tar.gz`
				];
		const urlListSh = urls.map(shQuote).join(' ');
		const nodeInstallCmd = [
			'set -e',
			`NODE_HOME=${shQuote(remoteDir + '/node-runtime')}`,
			'mkdir -p "$NODE_HOME"',
			'if [ ! -x "$NODE_HOME/bin/node" ]; then',
			'  OK=0',
			`  for URL in ${urlListSh}; do`,
			'    echo "Downloading $URL ..."',
			'    if command -v curl >/dev/null 2>&1; then',
			'      if curl -fsSL --connect-timeout 15 --speed-limit 20480 --speed-time 15 --max-time 210 "$URL" | tar -xz --strip-components=1 -C "$NODE_HOME"; then OK=1; break; fi',
			'    elif command -v wget >/dev/null 2>&1; then',
			'      if wget -T 30 -qO- "$URL" | tar -xz --strip-components=1 -C "$NODE_HOME"; then OK=1; break; fi',
			'    fi',
			'  done',
			'  if [ "$OK" -ne 1 ] && command -v apk >/dev/null 2>&1; then',
			'    SUDO_PFX=""; [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 && SUDO_PFX="sudo -n"',
			'    $SUDO_PFX apk add --no-cache nodejs && mkdir -p "$NODE_HOME/bin" && ln -sf "$(command -v node)" "$NODE_HOME/bin/node" 2>/dev/null || true',
			'    [ -x "$(command -v node)" ] && OK=1',
			'  fi',
			'  if [ "$OK" -ne 1 ]; then echo "ERROR: failed to download Node.js 22 LTS" >&2; exit 1; fi',
			'fi',
			'if [ -x "$NODE_HOME/bin/node" ]; then "$NODE_HOME/bin/node" -v; else node -v; fi'
		].join('\n');
		const ni = await runSshCommand(effectiveCfg, password, nodeInstallCmd, {
			timeoutMs: 300000,
			retries: 1,
			onStdout: (s) => { const t = s.trim(); if (t) onProgress(`  ${t}`); }
		});
		onProgress(`云端 Node.js 已就绪：${ni.stdout.trim().split(/\r?\n/).pop()}`);
		nodeBinExpr = `[ -x ${shQuote(remoteDir + '/node-runtime/bin/node')} ] && echo ${shQuote(remoteDir + '/node-runtime/bin/node')} || command -v node`;
	}

	onProgress('[2/5] 正在打包精简版云端服务与 AllDe 扩展...');
	const bundle = await buildTempDeployBundleAsync({ appRoot, targetKind: 'posix', onLog: (msg) => onProgress(`  ${msg}`) });

	try {
		onProgress(`[3/5] 正在通过 SSH 上传并解压到 ${remoteDir} ...`);
		await uploadBundleResumableOverSsh({
			stageDir: bundle.stageDir,
			cfg: effectiveCfg,
			password,
			targetKind: 'posix',
			remoteDir,
			remoteDataDir,
			onProgress,
			beforeUpload
		});
	} finally {
		bundle.cleanup();
	}

	onProgress('[4/5] 正在启动云端常驻服务并获取连接令牌...');
	const startScript = [
		'set -e',
		'export PATH="/opt/allde-cloud/node-runtime/bin:$HOME/.allde-cloud/node-runtime/bin:$HOME/allde-cloud/node-runtime/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
		`DIR=${shQuote(remoteDir)}`,
		`DATA=${shQuote(remoteDataDir)}`,
		`PROJ=${shQuote(remoteDataDir + '/projects')}`,
		`PORT=${remotePort}`,
		`BIND=${shQuote(bindHost)}`,
		`NODE_BIN=$(${nodeBinExpr === 'node' ? 'command -v node' : nodeBinExpr})`,
		'NODE_DIR=$(dirname "$NODE_BIN")',
		'SVC_PATH="$DIR/node-runtime/bin:$NODE_DIR:/opt/homebrew/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"',
		'RUN_USER=$(id -un)',
		'mkdir -p "$DATA" "$PROJ"',
		'SUDO=""',
		'if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1; then SUDO="sudo -n"; fi',
		'if [ "$(uname -s)" = "Darwin" ] && command -v launchctl >/dev/null 2>&1; then',
		'  mkdir -p "$HOME/Library/LaunchAgents"',
		'  PLIST="$HOME/Library/LaunchAgents/com.allde.cloud-server.plist"',
		'  cat >"$PLIST" <<EOF',
		'<?xml version="1.0" encoding="UTF-8"?>',
		'<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
		'<plist version="1.0"><dict>',
		'  <key>Label</key><string>com.allde.cloud-server</string>',
		'  <key>ProgramArguments</key><array><string>$NODE_BIN</string><string>$DIR/server.cjs</string></array>',
		'  <key>WorkingDirectory</key><string>$DIR</string>',
		'  <key>EnvironmentVariables</key><dict>',
		'    <key>PATH</key><string>$SVC_PATH</string>',
		'    <key>ALLDE_CLOUD_HOME</key><string>$DATA</string>',
		'    <key>ALLDE_CLOUD_PROJECTS</key><string>$PROJ</string>',
		'    <key>ALLDE_CLOUD_HOST</key><string>$BIND</string>',
		'    <key>ALLDE_CLOUD_PORT</key><string>$PORT</string>',
		'  </dict>',
		'  <key>RunAtLoad</key><true/>',
		'  <key>KeepAlive</key><true/>',
		'  <key>StandardOutPath</key><string>$DATA/stdout.log</string>',
		'  <key>StandardErrorPath</key><string>$DATA/stdout.log</string>',
		'</dict></plist>',
		'EOF',
		'  launchctl bootout "gui/$(id -u)/com.allde.cloud-server" >/dev/null 2>&1 || launchctl unload "$PLIST" >/dev/null 2>&1 || true',
		'  launchctl bootstrap "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl load -w "$PLIST"',
		'  MODE=launchd',
		'elif command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
		'  if ! $SUDO systemctl is-active --quiet allde-cloud.service 2>/dev/null; then ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --stop >/dev/null 2>&1 || true; fi',
		'  $SUDO tee /etc/systemd/system/allde-cloud.service >/dev/null <<EOF',
		'[Unit]',
		'Description=AllDe Cloud Server',
		'After=network-online.target',
		'Wants=network-online.target',
		'[Service]',
		'Type=simple',
		'User=$RUN_USER',
		'WorkingDirectory=$DIR',
		'Environment="PATH=$SVC_PATH"',
		'Environment=ALLDE_CLOUD_HOME=$DATA',
		'Environment=ALLDE_CLOUD_PROJECTS=$PROJ',
		'Environment=ALLDE_CLOUD_HOST=$BIND',
		'Environment=ALLDE_CLOUD_PORT=$PORT',
		'ExecStart="$NODE_BIN" "$DIR/server.cjs"',
		'Restart=always',
		'RestartSec=3',
		'[Install]',
		'WantedBy=multi-user.target',
		'EOF',
		'  $SUDO systemctl daemon-reload',
		'  $SUDO systemctl enable allde-cloud.service >/dev/null 2>&1 || true',
		'  $SUDO systemctl restart allde-cloud.service',
		'  MODE=systemd',
		'elif command -v rc-service >/dev/null 2>&1 && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
		'  $SUDO tee /etc/init.d/allde-cloud >/dev/null <<EOF',
		'#!/sbin/openrc-run',
		'name="AllDe Cloud Server"',
		'command="$NODE_BIN"',
		'command_args="$DIR/server.cjs"',
		'command_background=true',
		'pidfile="/run/allde-cloud.pid"',
		'directory="$DIR"',
		'export PATH="$SVC_PATH" ALLDE_CLOUD_HOME="$DATA" ALLDE_CLOUD_PROJECTS="$PROJ" ALLDE_CLOUD_HOST="$BIND" ALLDE_CLOUD_PORT="$PORT"',
		'EOF',
		'  $SUDO chmod +x /etc/init.d/allde-cloud',
		'  $SUDO rc-update add allde-cloud default >/dev/null 2>&1 || true',
		'  $SUDO rc-service allde-cloud restart',
		'  MODE=openrc',
		'elif command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; then',
		'  mkdir -p "$HOME/.config/systemd/user"',
		'  cat >"$HOME/.config/systemd/user/allde-cloud.service" <<EOF',
		'[Unit]',
		'Description=AllDe Cloud Server (User)',
		'After=network-online.target',
		'[Service]',
		'Type=simple',
		'WorkingDirectory=$DIR',
		'Environment="PATH=$SVC_PATH"',
		'Environment=ALLDE_CLOUD_HOME=$DATA',
		'Environment=ALLDE_CLOUD_PROJECTS=$PROJ',
		'Environment=ALLDE_CLOUD_HOST=$BIND',
		'Environment=ALLDE_CLOUD_PORT=$PORT',
		'ExecStart="$NODE_BIN" "$DIR/server.cjs"',
		'Restart=always',
		'RestartSec=3',
		'[Install]',
		'WantedBy=default.target',
		'EOF',
		'  systemctl --user daemon-reload',
		'  systemctl --user enable allde-cloud.service >/dev/null 2>&1 || true',
		'  systemctl --user restart allde-cloud.service',
		'  command -v loginctl >/dev/null 2>&1 && loginctl enable-linger "$RUN_USER" >/dev/null 2>&1 || true',
		'  MODE=systemd-user',
		'else',
		'  ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --stop >/dev/null 2>&1 || true',
		'  sleep 1',
		'  nohup env PATH="$SVC_PATH" ALLDE_CLOUD_HOME="$DATA" ALLDE_CLOUD_PROJECTS="$PROJ" ALLDE_CLOUD_HOST="$BIND" ALLDE_CLOUD_PORT="$PORT" "$NODE_BIN" "$DIR/server.cjs" >"$DATA/stdout.log" 2>&1 </dev/null &',
		'  MODE=nohup',
		'  if command -v crontab >/dev/null 2>&1; then',
		'    CRON_LINE="@reboot PATH=$SVC_PATH ALLDE_CLOUD_HOME=$DATA ALLDE_CLOUD_PROJECTS=$PROJ ALLDE_CLOUD_HOST=$BIND ALLDE_CLOUD_PORT=$PORT $NODE_BIN $DIR/server.cjs >>$DATA/stdout.log 2>&1 # allde-cloud-autostart"',
		'    ( crontab -l 2>/dev/null | grep -v "# allde-cloud-autostart" || true; echo "$CRON_LINE" ) | crontab - >/dev/null 2>&1 && MODE=nohup-cron || true',
		'  fi',
		'fi',
		'# Open host firewall automatically in direct mode (Oracle Cloud firewalld / Ubuntu ufw)',
		'if [ "$BIND" = "0.0.0.0" ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
		'  if command -v firewall-cmd >/dev/null 2>&1 && $SUDO firewall-cmd --state >/dev/null 2>&1; then',
		'    $SUDO firewall-cmd --permanent --add-port="${PORT}/tcp" >/dev/null 2>&1 || true',
		'    $SUDO firewall-cmd --reload >/dev/null 2>&1 || true',
		'  elif command -v ufw >/dev/null 2>&1 && $SUDO ufw status 2>/dev/null | grep -qi "Status: active"; then',
		'    $SUDO ufw allow "${PORT}/tcp" >/dev/null 2>&1 || true',
		'  fi',
		'fi',
		'READY=0',
		'for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do',
		'  if "$NODE_BIN" -e "fetch(\'http://127.0.0.1:\'+process.argv[1]+\'/healthz\').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" "$PORT"; then READY=1; break; fi',
		'  sleep 1',
		'done',
		'if [ "$READY" -ne 1 ]; then',
		'  echo "ERROR: cloud-server failed healthz on port $PORT" >&2',
		'  [ -f "$DATA/cloud-server.log" ] && tail -n 30 "$DATA/cloud-server.log" >&2 || true',
		'  [ -f "$DATA/stdout.log" ] && tail -n 30 "$DATA/stdout.log" >&2 || true',
		'  exit 45',
		'fi',
		'TOKEN=$(ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --print-token)',
		'echo "OC_DEPLOY_RESULT MODE=$MODE PORT=$PORT TOKEN=$TOKEN"'
	].join('\n');

	const started = await runSshCommand(effectiveCfg, password, startScript, { timeoutMs: 120000, retries: 3, successMarker: 'OC_DEPLOY_RESULT ' });
	const resMatch = /OC_DEPLOY_RESULT MODE=(\S+) PORT=(\d+) TOKEN=(\S+)/.exec(started.stdout);
	if (!resMatch) {
		throw new Error('云端服务启动未返回有效回执，请检查服务器日志');
	}
	const [, serviceMode, deployedPort, token] = resMatch;
	onProgress(`[5/5] 云端服务已启动（模式：${serviceMode}，端口：${deployedPort}），正在建立本机加密连接...`);

	return {
		serviceMode,
		remotePort: Number(deployedPort),
		remoteDir,
		remoteDataDir,
		token,
		remoteOs,
		remoteArch,
		remoteUid,
		resolvedSshUser: envInfo.resolvedSshUser || normalizeSshTarget(effectiveCfg).user,
		serverPlatform: remoteOs === 'Darwin' ? 'macos' : 'linux'
	};
}

async function controlRemoteService({ cfg, password, action }) {
	const remotePort = Math.max(1024, Math.min(65530, Number(cfg.remotePort) || 8760));
	const bindHost = cfg.transport === 'ssh-tunnel' ? '127.0.0.1' : '0.0.0.0';
	const envInfo = await detectRemoteEnvironment(cfg, password);
	const effectiveCfg = envInfo.resolvedSshUser && envInfo.resolvedSshUser !== normalizeSshTarget(cfg).user
		? { ...cfg, sshUser: envInfo.resolvedSshUser }
		: cfg;

	if (envInfo.kind === 'windows') {
		const { winDir, winData } = resolveWindowsRemoteDirs(effectiveCfg, envInfo);
		if (action === 'logs') {
			const ps = [
				`$log1 = ${psQuote(winData + '\\cloud-server.log')}`,
				`$log2 = ${psQuote(winData + '\\stdout.log')}`,
				'if (Test-Path -LiteralPath $log1) { Get-Content -LiteralPath $log1 -Tail 120 -Encoding UTF8 }',
				'elseif (Test-Path -LiteralPath $log2) { Get-Content -LiteralPath $log2 -Tail 120 -Encoding UTF8 }',
				'else { Write-Output "(暂无日志)" }'
			].join('\n');
			const r = await runSshCommand(effectiveCfg, password, encodePowerShellCommand(ps), { timeoutMs: 25000 });
			return r.stdout;
		}
		if (action === 'stop') {
			const ps = [
				`& schtasks.exe /End /TN "AllDeCloudServer" 2>$null | Out-Null`,
				`$data = ${psQuote(winData)}`,
				'foreach ($pf in @((Join-Path $data "vscode-server.pid"), (Join-Path $data "cloud-server.pid"))) {',
				'  if (Test-Path -LiteralPath $pf) { try { $p = [int](Get-Content -LiteralPath $pf -Raw).Trim(); if ($p -gt 0) { & taskkill.exe /F /T /PID $p 2>$null | Out-Null }; Remove-Item -LiteralPath $pf -Force -ErrorAction SilentlyContinue } catch {} }',
				'}',
				'Write-Output "STOPPED"'
			].join('\n');
			await runSshCommand(effectiveCfg, password, encodePowerShellCommand(ps), { timeoutMs: 25000 });
			return 'Windows 云端服务已停止';
		}
		if (action === 'restart') {
			const ps = [
				`$dir = ${psQuote(winDir)}; $data = ${psQuote(winData)}; $runner = Join-Path $dir "run-daemon.cmd"`,
				'& schtasks.exe /End /TN "AllDeCloudServer" 2>$null | Out-Null',
				'foreach ($pf in @((Join-Path $data "vscode-server.pid"), (Join-Path $data "cloud-server.pid"))) {',
				'  if (Test-Path -LiteralPath $pf) { try { $p = [int](Get-Content -LiteralPath $pf -Raw).Trim(); if ($p -gt 0) { & taskkill.exe /F /T /PID $p 2>$null | Out-Null }; Remove-Item -LiteralPath $pf -Force -ErrorAction SilentlyContinue } catch {} }',
				'}',
				'Start-Sleep -Milliseconds 600',
				'& schtasks.exe /Query /TN "AllDeCloudServer" 2>$null | Out-Null',
				'if ($LASTEXITCODE -eq 0) { & schtasks.exe /Run /TN "AllDeCloudServer" | Out-Null }',
				'elseif (Test-Path -LiteralPath $runner) { Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = ("cmd.exe /c `"" + $runner + "`"") } | Out-Null }',
				'Write-Output "RESTARTED"'
			].join('\n');
			await runSshCommand(effectiveCfg, password, encodePowerShellCommand(ps), { timeoutMs: 30000 });
			return 'Windows 云端服务已重启';
		}
		throw new Error(`Unknown action: ${action}`);
	}

	let remoteDir = String(effectiveCfg.remoteDir || (envInfo.remoteOs === 'Darwin' ? '~/allde-cloud' : '/opt/allde-cloud')).trim() || '/opt/allde-cloud';
	if (/^[A-Za-z]:[\\/]/.test(remoteDir)) remoteDir = envInfo.remoteOs === 'Darwin' ? '~/allde-cloud' : '/opt/allde-cloud';
	if (remoteDir.startsWith('~/') && envInfo.remoteHome) {
		remoteDir = `${envInfo.remoteHome.replace(/\/+$/, '')}/${remoteDir.slice(2)}`;
	}
	if (envInfo.remoteUid !== '0' && remoteDir === '/opt/allde-cloud' && (!envInfo.hasPasswordlessSudo || envInfo.remoteOs === 'Darwin') && envInfo.remoteHome) {
		remoteDir = `${envInfo.remoteHome.replace(/\/+$/, '')}/.allde-cloud`;
	}
	const remoteDataDir = String(effectiveCfg.remoteDataDir && !/^[A-Za-z]:[\\/]/.test(effectiveCfg.remoteDataDir) ? effectiveCfg.remoteDataDir : `${remoteDir}/data`).trim();

	if (action === 'logs') {
		const cmd = `if [ -f ${shQuote(remoteDataDir + '/cloud-server.log')} ]; then tail -n 120 ${shQuote(remoteDataDir + '/cloud-server.log')}; elif [ -f ${shQuote(remoteDataDir + '/stdout.log')} ]; then tail -n 120 ${shQuote(remoteDataDir + '/stdout.log')}; else echo "(暂无日志)"; fi`;
		const r = await runSshCommand(effectiveCfg, password, cmd, { timeoutMs: 25000 });
		return r.stdout;
	}
	if (action === 'stop') {
		const cmd = [
			'export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
			'SUDO=""; [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 && SUDO="sudo -n"',
			'if [ "$(uname -s)" = "Darwin" ] && [ -f "$HOME/Library/LaunchAgents/com.allde.cloud-server.plist" ]; then launchctl bootout "gui/$(id -u)/com.allde.cloud-server" >/dev/null 2>&1 || launchctl unload "$HOME/Library/LaunchAgents/com.allde.cloud-server.plist" >/dev/null 2>&1 || true; fi',
			'if command -v systemctl >/dev/null 2>&1 && [ -f /etc/systemd/system/allde-cloud.service ]; then $SUDO systemctl stop allde-cloud.service || true; fi',
			'if command -v systemctl >/dev/null 2>&1 && [ -f "$HOME/.config/systemd/user/allde-cloud.service" ]; then systemctl --user stop allde-cloud.service >/dev/null 2>&1 || true; fi',
			'if command -v rc-service >/dev/null 2>&1 && [ -f /etc/init.d/allde-cloud ]; then $SUDO rc-service allde-cloud stop || true; fi',
			`NODE_BIN=$( [ -x ${shQuote(remoteDir + '/node-runtime/bin/node')} ] && echo ${shQuote(remoteDir + '/node-runtime/bin/node')} || command -v node || true )`,
			`if [ -n "$NODE_BIN" ] && [ -f ${shQuote(remoteDir + '/server.cjs')} ]; then ALLDE_CLOUD_HOME=${shQuote(remoteDataDir)} "$NODE_BIN" ${shQuote(remoteDir + '/server.cjs')} --stop || true; fi`,
			'echo STOPPED'
		].join('\n');
		await runSshCommand(effectiveCfg, password, cmd, { timeoutMs: 25000 });
		return '云端服务已停止';
	}
	if (action === 'restart') {
		const cmd = [
			'set -e',
			'export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"',
			`DIR=${shQuote(remoteDir)}`,
			`DATA=${shQuote(remoteDataDir)}`,
			`PROJ=${shQuote(remoteDataDir + '/projects')}`,
			'SUDO=""; [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1 && sudo -n true >/dev/null 2>&1 && SUDO="sudo -n"',
			'if [ "$(uname -s)" = "Darwin" ] && [ -f "$HOME/Library/LaunchAgents/com.allde.cloud-server.plist" ]; then',
			'  PLIST="$HOME/Library/LaunchAgents/com.allde.cloud-server.plist"',
			'  launchctl bootout "gui/$(id -u)/com.allde.cloud-server" >/dev/null 2>&1 || launchctl unload "$PLIST" >/dev/null 2>&1 || true',
			'  launchctl bootstrap "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl load -w "$PLIST"',
			'elif command -v systemctl >/dev/null 2>&1 && [ -f /etc/systemd/system/allde-cloud.service ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'  $SUDO systemctl restart allde-cloud.service',
			'elif command -v rc-service >/dev/null 2>&1 && [ -f /etc/init.d/allde-cloud ] && { [ "$(id -u)" -eq 0 ] || [ -n "$SUDO" ]; }; then',
			'  $SUDO rc-service allde-cloud restart',
			'elif command -v systemctl >/dev/null 2>&1 && [ -f "$HOME/.config/systemd/user/allde-cloud.service" ] && systemctl --user show-environment >/dev/null 2>&1; then',
			'  systemctl --user restart allde-cloud.service',
			'else',
			`  NODE_BIN=$( [ -x "$DIR/node-runtime/bin/node" ] && echo "$DIR/node-runtime/bin/node" || command -v node )`,
			'  ALLDE_CLOUD_HOME="$DATA" "$NODE_BIN" "$DIR/server.cjs" --stop >/dev/null 2>&1 || true',
			'  sleep 1',
			`  nohup env ALLDE_CLOUD_HOME="$DATA" ALLDE_CLOUD_PROJECTS="$PROJ" ALLDE_CLOUD_HOST=${shQuote(bindHost)} ALLDE_CLOUD_PORT=${remotePort} "$NODE_BIN" "$DIR/server.cjs" >"$DATA/stdout.log" 2>&1 </dev/null &`,
			'fi',
			'echo RESTARTED'
		].join('\n');
		await runSshCommand(effectiveCfg, password, cmd, { timeoutMs: 30000 });
		return '云端服务已重启';
	}
	throw new Error(`Unknown action: ${action}`);
}

/**
 * Maintains an encrypted SSH local port forward:
 *   127.0.0.1:<localPort> -> remote 127.0.0.1:<remotePort>
 * Zero extra cloud firewall ports required! Auto-reconnects on the SAME localPort on transient drops
 * so open VS Code Remote & sync connections recover seamlessly without reloading the window.
 */
function createSshTunnelManager({ log = () => {}, onReconnected = null, spawnSshOverride = null, waitPortTimeoutMs = 35000 } = {}) {
	let active = null; // { key, cfg, password, localPort, child, askpass, proxyHelper, ready, everReady, readyPromise, stopped, reconnectTimer, attempts, stderr }
	let stopGeneration = 0;

	function tunnelKey(cfg) {
		const { host, user, port } = normalizeSshTarget(cfg);
		const proxyKey = cfg && cfg.proxyOverride && cfg.proxyOverride.port
			? `${cfg.proxyOverride.host || '127.0.0.1'}:${cfg.proxyOverride.port}`
			: (cfg && cfg.useSystemProxy === false ? 'direct' : 'sys');
		return JSON.stringify([host, port, user, cfg.sshAuthType, cfg.sshKeyPath || '', cfg.remotePort || 8760, proxyKey]);
	}

	function teardownActive() {
		if (!active) return;
		const rec = active;
		active = null;
		rec.stopped = true;
		rec.ready = false;
		rec.readyPromise = null;
		if (rec.reconnectTimer) { clearTimeout(rec.reconnectTimer); rec.reconnectTimer = null; }
		try { rec.child?.kill(); } catch { }
		if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
		if (rec.proxyHelper) { rec.proxyHelper.cleanup(); rec.proxyHelper = null; }
	}

	function startBackgroundReconnect(rec) {
		if (active !== rec || rec.stopped) return Promise.reject(new Error('SSH 隧道已停止'));
		if (rec.reconnectTimer) {
			clearTimeout(rec.reconnectTimer);
			rec.reconnectTimer = null;
		}
		if (rec.readyPromise) return rec.readyPromise;
		const p = (async () => {
			if (rec.attempts >= 2 && rec.cfg && typeof rec.cfg.onProxyFailure === 'function') {
				try {
					const nextCfg = await rec.cfg.onProxyFailure(rec.cfg);
					if (nextCfg && active === rec && !rec.stopped) {
						rec.cfg = { ...nextCfg };
						rec.key = tunnelKey(rec.cfg);
					}
				} catch { }
			}
			if (active !== rec || rec.stopped) throw new Error('SSH 隧道已停止');
			spawnForwardProcess(rec);
			await waitPortOpen(rec.localPort, Math.min(25000, waitPortTimeoutMs), () => !rec.stopped && rec.child && rec.child.exitCode === null);
			if (active !== rec || rec.stopped) throw new Error('SSH 隧道已停止');
			rec.ready = true;
			rec.attempts = 0;
			if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
			log(`[ssh-tunnel] auto-reconnected on http://127.0.0.1:${rec.localPort}`);
			if (typeof onReconnected === 'function') {
				try { onReconnected({ localPort: rec.localPort, serverUrl: `http://127.0.0.1:${rec.localPort}` }); } catch { }
			}
			return `http://127.0.0.1:${rec.localPort}`;
		})().finally(() => {
			if (rec.readyPromise === p) rec.readyPromise = null;
		});
		rec.readyPromise = p;
		p.catch(() => { });
		return p;
	}

	function spawnForwardProcess(rec) {
		const remotePort = Math.max(1, Math.min(65535, Number(rec.cfg.remotePort) || 8760));
		const sshExe = findSshBinary();
		const useAskpass = !spawnSshOverride && rec.cfg.sshAuthType !== 'key' && !!rec.password;
		const askpass = useAskpass ? createAskpassHelper() : null;
		const proxyHelper = spawnSshOverride ? null : prepareSshProxyHelper(rec.cfg);
		const args = buildSshArgs(rec.cfg, [
			'-N',
			'-T',
			'-o', 'ExitOnForwardFailure=yes',
			'-L', `127.0.0.1:${rec.localPort}:127.0.0.1:${remotePort}`
		], { proxyCommand: proxyHelper ? proxyHelper.proxyCommand : '' });
		const env = buildSshEnv(rec.cfg, rec.password, askpass ? askpass.file : '', proxyHelper ? proxyHelper.proxyAuth : '');

		const proxyDesc = proxyHelper
			? ` (via ${proxyHelper.proxyInfo.nodeName ? `imported node "${proxyHelper.proxyInfo.nodeName}" @ ` : 'proxy '}${proxyHelper.proxyInfo.host}:${proxyHelper.proxyInfo.port})`
			: '';
		log(`[ssh-tunnel] starting 127.0.0.1:${rec.localPort} -> ${rec.cfg.sshHost}:${remotePort}${proxyDesc}`);
		const child = spawnSshOverride
			? spawnSshOverride(args, { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true })
			: cp.spawn(sshExe, args, { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
		rec.child = child;
		rec.ready = false;
		rec.askpass = askpass;
		rec.proxyHelper = proxyHelper;
		rec.stderr = '';

		child.stderr.on('data', (c) => {
			rec.stderr = (rec.stderr + c.toString('utf8')).slice(-1000);
		});
		child.on('exit', (code, signal) => {
			if (rec.child === child) rec.ready = false;
			log(`[ssh-tunnel] exited code=${code} signal=${signal || ''} ${rec.stderr.trim()}`);
			if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
			if (rec.proxyHelper) { rec.proxyHelper.cleanup(); rec.proxyHelper = null; }
			if (active !== rec || rec.stopped) return;
			if (!rec.everReady) return;
			if (/Permission denied|HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(rec.stderr)) {
				rec.stopped = true;
				return;
			}
			rec.attempts = (rec.attempts || 0) + 1;
			const delay = rec.attempts === 1 ? 350 : Math.min(10000, Math.round(700 * Math.pow(1.6, Math.min(rec.attempts - 1, 5))));
			log(`[ssh-tunnel] transient drop detected; auto-reconnecting on 127.0.0.1:${rec.localPort} in ${Math.round(delay)}ms`);
			rec.reconnectTimer = setTimeout(() => {
				rec.reconnectTimer = null;
				if (active !== rec || rec.stopped) return;
				void startBackgroundReconnect(rec);
			}, delay);
			rec.reconnectTimer.unref?.();
		});
	}

	async function ensureTunnel(cfg, password) {
		const { host } = normalizeSshTarget(cfg);
		if (!host) throw new Error('请先填写有效的云服务器 IP 或域名');
		const myGen = stopGeneration;
		let key = tunnelKey(cfg);
		if (active && active.key === key && !active.stopped) {
			if (active.ready && active.child && active.child.exitCode === null) {
				return `http://127.0.0.1:${active.localPort}`;
			}
			if (active.reconnectTimer) {
				try {
					return await startBackgroundReconnect(active);
				} catch { /* fall through */ }
			} else if (active.readyPromise) {
				try {
					await active.readyPromise;
					if (active && active.key === key && !active.stopped && active.ready && active.child && active.child.exitCode === null) {
						return `http://127.0.0.1:${active.localPort}`;
					}
				} catch { /* fall through */ }
			}
		}
		if (myGen !== stopGeneration) throw new Error('SSH 隧道已停止');
		teardownActive();

		let lastErr = null;
		for (let attempt = 0; attempt < 2; attempt++) {
			if (myGen !== stopGeneration) throw new Error('SSH 隧道已停止');
			const localPort = await pickFreePort();
			if (myGen !== stopGeneration) throw new Error('SSH 隧道已停止');
			const rec = {
				key,
				cfg: { ...cfg },
				password,
				localPort,
				child: null,
				ready: false,
				everReady: false,
				readyPromise: null,
				askpass: null,
				proxyHelper: null,
				stopped: false,
				reconnectTimer: null,
				attempts: 0,
				stderr: ''
			};
			active = rec;
			spawnForwardProcess(rec);

			const initPromise = waitPortOpen(localPort, waitPortTimeoutMs, () => !rec.stopped && rec.child && rec.child.exitCode === null);
			rec.readyPromise = initPromise;
			initPromise.catch(() => { });

			try {
				await initPromise;
				if (myGen !== stopGeneration || active !== rec || rec.stopped) {
					throw new Error('SSH 隧道已停止');
				}
				if (rec.readyPromise === initPromise) rec.readyPromise = null;
				rec.ready = true;
				rec.everReady = true;
				if (rec.askpass) { rec.askpass.cleanup(); rec.askpass = null; }
				log(`[ssh-tunnel] ready on http://127.0.0.1:${localPort}`);
				return `http://127.0.0.1:${localPort}`;
			} catch (err) {
				if (rec.readyPromise === initPromise) rec.readyPromise = null;
				if (myGen !== stopGeneration) {
					throw new Error('SSH 隧道已停止');
				}
				const detail = rec.stderr.trim();
				teardownActive();
				if (/REMOTE HOST IDENTIFICATION HAS CHANGED|Host key verification failed/i.test(detail)) {
					throw new Error(`SSH 主机指纹发生变化（常见于重装系统后），请点击「重置主机指纹」后重试`);
				}
				lastErr = new Error(detail ? `${err.message}（${detail.slice(-300)}）` : err.message);
				if (attempt === 0 && !/Permission denied/i.test(detail)) {
					log(`[ssh-tunnel] initial open failed (${lastErr.message}), retrying once...`);
					if (cfg && typeof cfg.onProxyFailure === 'function') {
						try {
							const nextCfg = await cfg.onProxyFailure(cfg);
							if (nextCfg) {
								cfg = nextCfg;
								key = tunnelKey(cfg);
							}
						} catch { }
					}
					await new Promise((r) => setTimeout(r, 1200));
					continue;
				}
				throw lastErr;
			}
		}
		throw lastErr;
	}

	function stopTunnel() {
		stopGeneration++;
		teardownActive();
	}

	function getStatus() {
		if (!active || active.stopped) {
			return { active: false, localPort: 0 };
		}
		const alive = !!(active.ready && active.child && active.child.exitCode === null);
		return {
			active: alive || !!active.reconnectTimer || !!active.readyPromise,
			localPort: active.localPort,
			reconnecting: !alive && (!!active.reconnectTimer || !!active.readyPromise)
		};
	}

	return { ensureTunnel, stopTunnel, getStatus };
}

module.exports = {
	runSshCommand,
	formatSshFailure,
	isTransientSshError,
	findLocalSshKeys,
	findSshBinary,
	findTarBinary,
	prepareSafeSshKey,
	extractCloudInitRedirectUser,
	validatePosixPreflight,
	isCnMirrorPreferred,
	isPrivateOrBypassedHost,
	parseProxySpec,
	detectSystemProxyForHost,
	createProxyBridgeHelper,
	prepareSshProxyHelper,
	createAskpassHelper,
	buildSshArgs,
	clearKnownHostEntry,
	encodePowerShellCommand,
	buildWindowsBootstrapCommand,
	openWindowsRdpSession,
	locateLocalCloudAssets,
	buildTempDeployBundle,
	buildTempDeployBundleAsync,
	transferArchiveWithReconnects,
	uploadBundleResumableOverSsh,
	deployCloudServerOverSsh,
	controlRemoteService,
	createSshTunnelManager
};

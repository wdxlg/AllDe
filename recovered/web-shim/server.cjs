#!/usr/bin/env node
// AllDe web: the desktop workbench in a browser tab.
//
//   node web-shim/server.cjs [--port 8750] [--host 127.0.0.1] [--allow-remote] [--https-cert f --https-key f |
//        --https-pfx f [--https-passphrase p] | --https self-signed] [--server <vscode-server-web dir>] [--home <dir>]
//        [--folder <dir>] [--locale zh-cn] [--no-loopback-login] [--open] [--stop] [--print-token]
//        [--reconnection-grace-time <seconds>]
//   --reconnection-grace-time: how long the VS Code server keeps a closed tab's remote extension host (terminals,
//        Bridge, workers) waiting for the page to reconnect; web-shim.json "reconnectionGraceSeconds", default 900
//        (the VS Code server's own default is 3 hours). impl-remote-20261210
//   --open: open the page in the default browser once listening (or right away when this home already runs)
//
// Settings live in <home>/web-shim.json (created on first start, CLI flags win). One origin serves:
//   /                    the page: Electron-preload stand-in (web/shim.js), then the desktop bundle unchanged
//   /__login /__logout   sign-in (access token from web-shim.json, or the desktop web-remote password)
//   /__app/...           the desktop build (allde/resources/app, read-only, incl. node_modules.asar)
//   /__shim/... /__overlay/...   shim files and the web-only customisation layer
//   /__shim/events       server-sent events: desktop build / extension / overlay changed
//   /__webview/...       webview pre/ (on <id>.localhost:<port> locally, or on <host>:<webview port> remotely)
//   /__ipc  (ws)         Electron main/shared-process IPC emulation
//   (also reachable through the AllDe web remote on the bridge origin, which proxies everything outside
//    /web/, /mcp/, /healthz/ here with x-oc-proxy; there webviews use /__webview/<id>/ on this same origin)
//   everything else      proxied (http + ws) to an official VS Code server (remote extension host, file system,
//                        terminals, search) on 127.0.0.1:<port+1>, protected by a connection token only this
//                        process knows
'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const cp = require('child_process');
const zlib = require('zlib');
const { encode, decode } = require('./ipc-codec.cjs');
const { createChannels } = require('./channels.cjs');
const { createSecrets } = require('./lib/secrets.cjs');
const { createAuth, isLoopbackAddr } = require('./lib/auth.cjs');
const { createDesktop } = require('./lib/desktop.cjs');
const { createNls, readJsonc } = require('./lib/nls.cjs');
const { createCustomize, webviewIndex } = require('./lib/customize.cjs');

// ---------- args / paths ----------
const argv = process.argv.slice(2);
const has = (k) => argv.includes('--' + k);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const SHIM = __dirname;
// published layout: allde/web-shim next to allde/resources/app; source layout: recovered/web-shim
const APP = path.resolve(arg('app', fs.existsSync(path.join(SHIM, '..', 'resources', 'app', 'product.json'))
	? path.join(SHIM, '..', 'resources', 'app')
	: path.join(SHIM, '..', '..', 'allde', 'resources', 'app')));
const OC_ROOT = path.resolve(APP, '..', '..');
const { resolveDataRoot } = require('./lib/data-root.cjs');
const OC_DATA_ROOT = resolveDataRoot(OC_ROOT);
const HOME = path.resolve(arg('home', path.join(OC_DATA_ROOT, 'web-shim')));
fs.mkdirSync(HOME, { recursive: true });
const LOG_FILE = path.join(HOME, 'web-shim.log');
const log = (s) => { const l = new Date().toISOString() + ' ' + s; console.log(l); try { fs.appendFileSync(LOG_FILE, l + '\n'); } catch { } };
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const OFFICIAL_SERVER_COMMIT = 'a44adf7f53e00964ab890f9f8758a334f1fc15bc'; // VS Code 1.136.1 stable

// ---------- config file ----------
const CFG_FILE = path.join(HOME, 'web-shim.json');
let fileCfg = {};
try { fileCfg = readJsonc(CFG_FILE); } catch { }
const defaults = {
	host: '127.0.0.1', port: 8750, allowRemote: false, loopbackAutoLogin: true,
	token: crypto.randomBytes(18).toString('base64url'),
	https: { cert: '', key: '', pfx: '', passphrase: '', selfSigned: false },
	server: '', serverCommit: OFFICIAL_SERVER_COMMIT, autoDownloadServer: true, locale: '', folder: '',
	reconnectionGraceSeconds: 900
};
const cfg = { ...defaults, ...fileCfg, https: { ...defaults.https, ...(fileCfg.https || {}) } };
if (!fileCfg.token) { fs.writeFileSync(CFG_FILE, JSON.stringify({ ...cfg, _help: 'host 127.0.0.1 = this PC only. Other interfaces need allowRemote:true and should use https (cert/key, pfx, or selfSigned:true). Sign in with token or the desktop web-remote password.' }, null, '\t'), { mode: 0o600 }); }
if (arg('host')) { cfg.host = arg('host'); }
if (arg('port')) { cfg.port = Number(arg('port')); }
if (has('allow-remote')) { cfg.allowRemote = true; }
if (has('no-loopback-login')) { cfg.loopbackAutoLogin = false; }
if (arg('https-cert')) { cfg.https.cert = arg('https-cert'); cfg.https.key = arg('https-key', ''); }
if (arg('https-pfx')) { cfg.https.pfx = arg('https-pfx'); cfg.https.passphrase = arg('https-passphrase', ''); }
if (arg('https') === 'self-signed') { cfg.https.selfSigned = true; }
if (arg('server')) { cfg.server = arg('server'); }
if (arg('locale')) { cfg.locale = arg('locale'); }
if (arg('folder')) { cfg.folder = arg('folder'); }
// impl-remote-20261210: reconnection grace (CLI > ALLDE_WEB_GRACE > web-shim.json > 900 s)
if (process.env.ALLDE_WEB_GRACE) { cfg.reconnectionGraceSeconds = Number(process.env.ALLDE_WEB_GRACE); }
if (arg('reconnection-grace-time')) { cfg.reconnectionGraceSeconds = Number(arg('reconnection-grace-time')); }
const GRACE_SECONDS = (() => { const n = Math.round(Number(cfg.reconnectionGraceSeconds)); return Number.isFinite(n) && n > 0 ? n : defaults.reconnectionGraceSeconds; })();
const PORT = cfg.port, SPORT = PORT + 1, WVPORT = PORT + 2;
const SERVER = path.resolve(cfg.server || path.join(HOME, 'server', 'vscode-server-win32-x64-web'));
// hark-webfix2: with no folder configured, open the folder the desktop app had open last (its storage.json), not the
// whole user profile: opening C:/Users/<name> made git, the file watcher and search crawl everything (CPU at 100%).
function desktopFolder() {
	try {
		const j = JSON.parse(fs.readFileSync(path.join(OC_DATA_ROOT, 'user-data', 'User', 'globalStorage', 'storage.json'), 'utf8'));
		const ws = j.windowsState || {};
		const uris = [ws.lastActiveWindow && ws.lastActiveWindow.folder].concat((ws.openedWindows || []).map((w) => w && w.folder));
		for (const u of uris) {
			if (typeof u !== 'string' || !u.startsWith('file:')) { continue; }
			const p = require('url').fileURLToPath(u);
			if (fs.statSync(p).isDirectory()) { return p; }
		}
	} catch { }
	return '';
}
const FOLDER_FIXED = cfg.folder || '';
const folderDefault = () => FOLDER_FIXED || desktopFolder() || os.homedir();
const NO_SERVER = has('no-server');
const PID_FILE = path.join(HOME, 'web-shim.pid');

if (has('print-token')) { console.log(cfg.token); process.exit(0); }
function pageUrl() {
	const tlsOn = !!(cfg.https.cert || cfg.https.pfx || cfg.https.selfSigned);
	const h = cfg.host === '127.0.0.1' || cfg.host === '::1' || cfg.host === '0.0.0.0' || cfg.host === '::' ? 'localhost' : cfg.host;
	return `${tlsOn ? 'https' : 'http'}://${h}:${PORT}/`;
}
function openBrowser(url) {
	try {
		const [c, a] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
		cp.spawn(c, a, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
	} catch (e) { log('could not open a browser: ' + e.message); }
}
if (has('print-url')) { console.log(pageUrl()); process.exit(0); }
if (has('stop')) { stopRunning(); process.exit(0); }
function stopRunning() {
	for (const f of ['web-shim.pid', 'vscode-server.pid']) {
		const p = path.join(HOME, f);
		try {
			const pid = Number(fs.readFileSync(p, 'utf8'));
			if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }); } else { process.kill(pid); }
			console.log('stopped ' + f.replace('.pid', '') + ' (pid ' + pid + ')');
		} catch { }
		try { fs.rmSync(p, { force: true }); } catch { }
	}
}

// never serve the workbench unauthenticated beyond this machine
const isLoopbackBind = (h) => h === 'localhost' || h === '::1' || /^127\./.test(h);
if (!isLoopbackBind(cfg.host) && !cfg.allowRemote) {
	console.error(`Refusing to listen on ${cfg.host}: binding a non-loopback interface needs --allow-remote (or "allowRemote": true in ${CFG_FILE}). Sign-in is always required there.`);
	process.exit(2);
}

const USER_DATA = path.join(HOME, 'user-data');
for (const d of [USER_DATA, path.join(USER_DATA, 'User'), path.join(USER_DATA, 'logs'), path.join(HOME, 'local-ext')]) { fs.mkdirSync(d, { recursive: true }); }

// ---------- web profile settings ----------
// Seeded once from the desktop user settings; the keys below are required in a browser tab (no native
// title bar, menus or dialogs) and are re-applied on every start.
const WEB_REQUIRED = {
	'window.titleBarStyle': 'custom', 'window.menuStyle': 'custom', 'window.dialogStyle': 'custom',
	'files.simpleDialog.enable': true, 'update.mode': 'none', 'telemetry.telemetryLevel': 'off',
	'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false
};
function prepareSettings() {
	const userDir = path.join(USER_DATA, 'User');
	const file = path.join(userDir, 'settings.json');
	const desk = path.join(OC_DATA_ROOT, 'user-data', 'User');
	let cur = null;
	if (!fs.existsSync(file)) {
		cur = { 'security.workspace.trust.enabled': false, 'allde.bridge.persistentMode': false };
		try { cur = { ...readJsonc(path.join(desk, 'settings.json')), ...cur }; log('web settings seeded from the desktop user settings'); } catch { }
		for (const f of ['keybindings.json']) { try { if (!fs.existsSync(path.join(userDir, f))) { fs.copyFileSync(path.join(desk, f), path.join(userDir, f)); } } catch { } }
	} else { try { cur = readJsonc(file); } catch { log('web settings.json is not valid JSON; required web keys not enforced'); return; } }
	let changed = !fs.existsSync(file);
	for (const [k, v] of Object.entries(WEB_REQUIRED)) { if (cur[k] !== v) { cur[k] = v; changed = true; } }
	if (changed) { fs.writeFileSync(file, JSON.stringify(cur, null, '\t')); }
}
prepareSettings();

// ---------- secrets / tokens ----------
const secrets = createSecrets(HOME, log);
const SERVER_TOKEN_FILE = path.join(HOME, 'server-token');
// exactly 20 characters: the client's handshake placeholder ("000…0", 20 chars) is swapped in place (web/shim.js)
let SERVER_TOKEN = '';
try { SERVER_TOKEN = fs.readFileSync(SERVER_TOKEN_FILE, 'utf8').trim(); } catch { }
if (!/^[A-Za-z0-9]{20}$/.test(SERVER_TOKEN)) {
	const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	SERVER_TOKEN = [...crypto.randomBytes(20)].map(b => abc[b % abc.length]).join('');
	fs.writeFileSync(SERVER_TOKEN_FILE, SERVER_TOKEN, { mode: 0o600 });
}
const auth = createAuth({ home: HOME, token: cfg.token, alldeRoot: OC_ROOT, loopbackAutoLogin: cfg.loopbackAutoLogin !== false, log });
const desktop = createDesktop({ app: APP, alldeRoot: OC_ROOT, log });
process.on('exit', () => { try { desktop.close(); } catch { } });
const nls = createNls({ app: APP, alldeRoot: OC_ROOT, cacheDir: path.join(HOME, 'clp'), locale: cfg.locale, log });
// web-only customisation point (what the web hides): overlay/customize.json
const customize = createCustomize({ file: path.join(SHIM, 'overlay', 'customize.json'), log });

// ---------- product / window configuration ----------
const jsonCache = new Map();
function readJsonCached(p) {
	const st = fs.statSync(p);
	const sig = st.size + ':' + st.mtimeMs;
	const hit = jsonCache.get(p);
	if (hit && hit.sig === sig) { return hit.val; }
	const val = JSON.parse(fs.readFileSync(p, 'utf8'));
	jsonCache.set(p, { sig, val });
	return val;
}
function serverProduct() { try { return readJsonCached(path.join(SERVER, 'product.json')); } catch { return {}; } }
let cachedMachineId = null;
function machineId() {
	if (cachedMachineId) { return cachedMachineId; }
	const f = path.join(HOME, 'machineid');
	if (!fs.existsSync(f)) { fs.writeFileSync(f, crypto.randomBytes(32).toString('hex')); }
	cachedMachineId = fs.readFileSync(f, 'utf8').trim();
	return cachedMachineId;
}
const fileUri = (p) => { let s = p.replace(/\\/g, '/'); if (!s.startsWith('/')) { s = '/' + s; } return { $mid: 1, scheme: 'file', authority: '', path: s }; };
const join = (u, ...seg) => ({ ...u, path: [u.path.replace(/\/$/, ''), ...seg].join('/') });

function windowConfig(query, proxied) {
	// cached by mtime, so a desktop rebuild (update.cjs) is picked up immediately by a reload
	const product = { ...readJsonCached(path.join(APP, 'product.json')) };
	const pkg = readJsonCached(path.join(APP, 'package.json'));
	const sp = serverProduct();
	product.version = product.version || pkg.version;
	// The window reports AllDe's own commit/version. The official server checks the client commit in the
	// remote handshake and serves resources under /<quality>-<commit>/; web/shim.js swaps the commit in the
	// handshake and proxyHttp() maps the path prefix, so nothing else needs the server's commit.
	product.updateUrl = undefined; // never look for desktop updates from a browser tab
	const userHome = fileUri(path.join(USER_DATA, 'User'));
	const profile = {
		id: '__default__profile__', isDefault: true, name: 'Default',
		location: userHome,
		globalStorageHome: join(userHome, 'globalStorage'),
		settingsResource: join(userHome, 'settings.json'),
		keybindingsResource: join(userHome, 'keybindings.json'),
		tasksResource: join(userHome, 'tasks.json'),
		snippetsHome: join(userHome, 'snippets'),
		promptsHome: join(userHome, 'prompts'),
		extensionsResource: join(fileUri(path.join(HOME, 'local-ext')), 'extensions.json'),
		mcpResource: join(userHome, 'mcp.json'),
		languageModelsResource: join(userHome, 'chatLanguageModels.json'),
		agentPluginsHome: fileUri(path.join(HOME, 'agent-plugins')),
		cacheHome: fileUri(path.join(USER_DATA, 'CachedProfilesData', '__default__profile__')),
		isTransient: false
	};
	const folder = (query.get('folder') || folderDefault());
	const wsId = crypto.createHash('md5').update(folder.toLowerCase()).digest('hex');
	const remotePath = '/' + folder.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase() + ':');
	return {
		windowId: 1,
		appRoot: APP,
		userEnv: {},
		product,
		nls: nlsRef(),
		zoomLevel: 0,
		_: [],
		'user-data-dir': USER_DATA,
		'extensions-dir': path.join(HOME, 'local-ext'),
		logsPath: path.join(USER_DATA, 'logs', new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)),
		mainPid: process.pid,
		machineId: machineId(), sqmId: '', devDeviceId: '', isPortable: false,
		execPath: process.execPath,
		backupPath: path.join(USER_DATA, 'Backups', wsId),
		profiles: { home: join(userHome, 'profiles'), all: [profile], profile },
		homeDir: os.homedir(),
		tmpDir: os.tmpdir(),
		userDataDir: USER_DATA,
		workspace: { id: wsId, uri: { $mid: 1, scheme: 'vscode-remote', authority: '__AUTHORITY__', path: remotePath } },
		remoteAuthority: '__AUTHORITY__',
		isInitialStartup: true,
		logLevel: 3,
		loggers: [],
		fullscreen: false, maximized: false, accessibilitySupport: false,
		colorScheme: { dark: true, highContrast: false },
		autoDetectHighContrast: false, autoDetectColorScheme: false,
		perfMarks: [],
		os: { release: os.release(), hostname: os.hostname(), arch: os.arch() },
		desktopVersion: product.version,
		_shim: {
			platform: process.platform, arch: process.arch, node: process.versions.node,
			commit: product.commit || '', serverCommit: sp.commit || '', serverToken: SERVER_TOKEN,
			webviewPort: WVPORT, sameOriginWebviews: !!proxied, sigs: monitor.sigs(), folder,
			customize: customize.load(),
			assetUrls: assetUrls()
		}
	};
}

// The UI message table (~23k strings, ~1 MB) is served once per language-pack/build version under its own
// immutable URL; web/shim.js fetches it and puts it back into the configuration as nls.messages.
const BR_TEXT_OPTS = { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT } };
let nlsCache = null;
function nlsPayload() {
	const v = nls.resolve();
	if (!nlsCache || nlsCache.v !== v) {
		const body = Buffer.from(JSON.stringify(v.messages), 'utf8');
		nlsCache = { v, body, id: md5(body).slice(0, 16), gz: zlib.gzipSync(body, { level: 6 }), br: zlib.brotliCompressSync(body, BR_TEXT_OPTS) };
	}
	return nlsCache;
}
function nlsRef() { const n = nlsPayload(); return { language: n.v.language, messagesUrl: '/__shim/nls/' + n.id + '.json' }; }

// ---------- change monitor: desktop build, AllDe extension, overlay ----------
const OC_EXT = path.join(APP, 'extensions', 'allde');
const monitor = (() => {
	const st = (f) => { try { const s = fs.statSync(f); return s.size + ':' + Math.round(s.mtimeMs); } catch { return '-'; } };
	const extMain = () => { try { const p = readJson(path.join(OC_EXT, 'package.json')); return path.join(OC_EXT, p.main || 'extension.js'); } catch { return ''; } };
	const groups = {
		build: () => ['out/vs/workbench/workbench.desktop.main.js', 'out/vs/workbench/workbench.desktop.main.css', 'product.json', 'out/nls.messages.json'].map(f => st(path.join(APP, f))).join(','),
		extension: () => [st(path.join(OC_EXT, 'package.json')), st(extMain())].join(','),
		overlay: () => { try { return fs.readdirSync(path.join(SHIM, 'overlay')).map(f => f + '=' + st(path.join(SHIM, 'overlay', f))).join(','); } catch { return '-'; } },
		shim: () => st(path.join(SHIM, 'web', 'shim.js')),
		customize: () => customize.load().hash
	};
	const hash = (s) => crypto.createHash('md5').update(s).digest('hex').slice(0, 12);
	let cur = Object.fromEntries(Object.entries(groups).map(([k, f]) => [k, hash(f())]));
	const clients = new Set();
	const lastChange = {};
	setInterval(() => {
		for (const [k, f] of Object.entries(groups)) {
			const h = hash(f());
			if (h !== cur[k]) {
				// wait until the files stop changing (publish writes many files)
				if (lastChange[k] !== h) { lastChange[k] = h; continue; }
				cur[k] = h; delete lastChange[k];
				log('changed: ' + k);
				if (k === 'extension') { onExtensionChanged(); }
				if (k === 'build') { warmWorkbench(); }
				for (const c of clients) { c.write(`event: change\ndata: ${JSON.stringify({ kind: k, sig: h, sigs: cur })}\n\n`); }
			}
		}
	}, 1500).unref();
	setInterval(() => { for (const c of clients) { c.write(': ping\n\n'); } }, 25000).unref();
	return { sigs: () => ({ ...cur }), clients };
})();

// ---------- channels ----------
let kbd = { layoutInfo: null, mapping: {} };
try { kbd = readJson(path.join(SHIM, 'web', 'kbd-win-us.json')); } catch { }
let lastConfig = null;
const channels = createChannels({ home: HOME, userDataDir: USER_DATA, kbd, logFile: LOG_FILE, secrets, serverToken: SERVER_TOKEN, get windowConfig() { return lastConfig || (lastConfig = windowConfig(new URLSearchParams())); } });
process.on('exit', () => dumpStubs());
function dumpStubs() {
	const rows = [...channels.stubbed.entries()].sort();
	try { fs.writeFileSync(path.join(HOME, 'stubbed-calls.json'), JSON.stringify(Object.fromEntries(rows), null, 1)); } catch { }
}
setInterval(dumpStubs, 5000).unref();

// ---------- minimal websocket server (RFC 6455) ----------
class MiniWS {
	constructor(sock, head) {
		this.sock = sock; this.buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0); this.frags = []; this.op = 2; this.handlers = {};
		sock.setNoDelay(true);
		sock.on('data', d => { this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d; this.parse(); });
		sock.on('close', () => this.emit('close'));
		sock.on('error', () => { });
		if (this.buf.length) { setImmediate(() => this.parse()); }
	}
	on(e, f) { this.handlers[e] = f; }
	emit(e, ...a) { const f = this.handlers[e]; if (f) { f(...a); } }
	parse() {
		for (; ;) {
			const b = this.buf;
			if (b.length < 2) { return; }
			const fin = b[0] & 0x80, op = b[0] & 0x0f, masked = b[1] & 0x80;
			let len = b[1] & 0x7f, off = 2;
			if (len === 126) { if (b.length < 4) { return; } len = b.readUInt16BE(2); off = 4; }
			else if (len === 127) { if (b.length < 10) { return; } len = Number(b.readBigUInt64BE(2)); off = 10; }
			const ml = masked ? 4 : 0;
			if (b.length < off + ml + len) { return; }
			let p = Buffer.from(b.subarray(off + ml, off + ml + len));
			if (masked) { const m = b.subarray(off, off + 4); for (let i = 0; i < p.length; i++) { p[i] ^= m[i & 3]; } }
			this.buf = b.subarray(off + ml + len);
			if (op === 8) { this.close(); return; }
			if (op === 9) { this.frame(10, p); continue; }
			if (op === 10) { continue; }
			if (op !== 0) { this.op = op; }
			this.frags.push(p);
			if (fin) { const data = this.frags.length === 1 ? this.frags[0] : Buffer.concat(this.frags); this.frags = []; this.emit('message', data, this.op === 1); }
		}
	}
	frame(op, data) {
		if (this.sock.destroyed) { return; }
		const len = data.length; let h;
		if (len < 126) { h = Buffer.from([0x80 | op, len]); }
		else if (len < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | op; h[1] = 126; h.writeUInt16BE(len, 2); }
		else { h = Buffer.alloc(10); h[0] = 0x80 | op; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
		this.sock.write(Buffer.concat([h, data]));
	}
	send(d) { if (typeof d === 'string') { this.frame(1, Buffer.from(d)); } else { this.frame(2, Buffer.from(d)); } }
	close() { try { this.frame(8, Buffer.alloc(0)); this.sock.end(); } catch { } }
}
function wsAccept(req, sock, head) {
	const acc = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
	sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + acc + '\r\n\r\n');
	return new MiniWS(sock, head);
}

// ---------- IPC channel server over one websocket ----------
function serveIpc(ws, kind) {
	const listeners = new Map();
	const conn = { kind };
	ws.send(encode([200])); // Initialize
	ws.on('message', async (data) => {
		let msg;
		try { msg = decode(data); } catch (e) { log('[ipc ' + kind + '] decode error ' + e.message); return; }
		const h = msg.header;
		if (!Array.isArray(h)) { return; } // initial ctx string
		const type = h[0], id = h[1];
		if (type === 100) {
			const [, , ch, name] = h;
			try {
				const r = await channels.call(ch, name, msg.body, conn);
				ws.send(encode([201, id], r));
			} catch (e) {
				ws.send(encode([202, id], { message: e && e.message || String(e), name: e && e.name || 'Error', stack: (e && e.stack || '').split('\n') }));
			}
		} else if (type === 102) {
			const [, , ch, name] = h;
			const dispose = channels.listen(ch, name, msg.body, (v) => ws.send(encode([204, id], v)), conn);
			listeners.set(id, dispose);
		} else if (type === 103) {
			const d = listeners.get(id); listeners.delete(id); if (typeof d === 'function') { d(); }
		}
	});
	ws.on('close', () => {
		for (const d of listeners.values()) { if (typeof d === 'function') { d(); } }
		listeners.clear();
		if (conn.watcher) { conn.watcher.dispose(); conn.watcher = null; }
	});
}

// ---------- asar reader for node_modules.asar ----------
const asar = (() => {
	const file = path.join(APP, 'node_modules.asar');
	let hdr = null, base = 0, sig = '';
	function load() {
		const s = fs.statSync(file); const k = s.size + ':' + s.mtimeMs;
		if (hdr && sig === k) { return; }
		const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(16); fs.readSync(fd, b, 0, 16, 0);
		const hs = b.readUInt32LE(4); const jl = b.readUInt32LE(12); const j = Buffer.alloc(jl); fs.readSync(fd, j, 0, jl, 16); fs.closeSync(fd);
		hdr = JSON.parse(j.toString()); base = 8 + hs; sig = k;
	}
	return {
		read(rel) {
			try { load(); } catch { return null; }
			let n = hdr;
			for (const seg of rel.split('/').filter(Boolean)) { n = n.files && n.files[seg]; if (!n) { return null; } }
			if (n.unpacked) { return { file: path.join(APP, 'node_modules.asar.unpacked', ...rel.split('/')) }; }
			if (n.size === undefined) { return null; }
			return { file, start: base + Number(n.offset), size: n.size, sig };
		}
	};
})();

// ---------- static serving ----------
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.cjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.ttf': 'font/ttf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.map': 'application/json', '.txt': 'text/plain', '.md': 'text/markdown', '.ico': 'image/x-icon', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
function within(root, p) { let r = path.resolve(root); let f = path.resolve(p); if (process.platform === 'win32') { r = r.toLowerCase(); f = f.toLowerCase(); } return f === r || f.startsWith(r + path.sep); }
const acceptsGzip = (req) => /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
const acceptsBr = (req) => /\bbr\b/i.test(String(req.headers['accept-encoding'] || ''));
const isCompressible = (ct) => /^(text\/|application\/json|image\/svg|application\/wasm)/.test(String(ct || ''));
const isLongCacheExt = (ext) => ext === '.ttf' || ext === '.woff' || ext === '.woff2' || ext === '.ico';
const shimCompCache = new Map();
function cacheSetBounded(map, key, val, max = 240) {
	map.delete(key);
	map.set(key, val);
	if (map.size > max) { map.delete(map.keys().next().value); }
}
function versionMatches(req, etag, extraSigs) {
	try {
		const qi = req.url.indexOf('?');
		if (qi < 0) { return false; }
		const v = new URLSearchParams(req.url.slice(qi + 1)).get('v');
		if (!v) { return false; }
		if (etag && v === etag.replace(/"/g, '')) { return true; }
		if (extraSigs && extraSigs.includes(v)) { return true; }
		const s = monitor.sigs();
		return v === s.build || v === s.overlay || v === s.shim;
	} catch { return false; }
}
function assetUrls() {
	const s = monitor.sigs();
	const wbFile = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.js');
	const wbEntry = wbCache.get(wbFile);
	const wbSig = wbEntry ? wbEntry.etag.replace(/"/g, '') : s.build;
	return {
		workbenchJs: '/__app/out/vs/workbench/workbench.desktop.main.js?v=' + encodeURIComponent(wbSig),
		workbenchCss: '/__app/out/vs/workbench/workbench.desktop.main.css?v=' + encodeURIComponent(s.build),
		shimJs: '/__shim/shim.js?v=' + encodeURIComponent(s.shim),
		overlayCss: '/__overlay/web.css?v=' + encodeURIComponent(s.overlay),
		overlayJs: '/__overlay/web.js?v=' + encodeURIComponent(s.overlay)
	};
}
function sendCompressedBuffer(req, res, status, buf, headers) {
	const h = { ...headers };
	const ct = h['Content-Type'] || '';
	if (buf.length > 1024 && isCompressible(ct)) {
		h.Vary = 'Accept-Encoding';
		if (acceptsBr(req)) {
			const out = zlib.brotliCompressSync(buf, BR_TEXT_OPTS);
			h['Content-Encoding'] = 'br';
			h['Content-Length'] = out.length;
			res.writeHead(status, h);
			return res.end(req.method === 'HEAD' ? undefined : out);
		}
		if (acceptsGzip(req)) {
			const out = zlib.gzipSync(buf, { level: 6 });
			h['Content-Encoding'] = 'gzip';
			h['Content-Length'] = out.length;
			res.writeHead(status, h);
			return res.end(req.method === 'HEAD' ? undefined : out);
		}
	}
	h['Content-Length'] = buf.length;
	res.writeHead(status, h);
	return res.end(req.method === 'HEAD' ? undefined : buf);
}
function sendFile(req, res, file, extra = {}) {
	fs.stat(file, (err, st) => {
		if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
		const ext = path.extname(file).toLowerCase();
		const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
		const defaultCC = versionMatches(req, etag) ? 'private, max-age=31536000, immutable' : isLongCacheExt(ext) ? 'private, max-age=86400' : 'no-cache';
		const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': defaultCC, 'ETag': etag, ...extra };
		if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
		// hark-shimgz: text/css/js/json/svg/wasm assets go out brotli/gzip-compressed and cached
		const enc = isCompressible(headers['Content-Type']) && st.size > 1024 && st.size < 64 * 1048576
			? (acceptsBr(req) ? 'br' : acceptsGzip(req) ? 'gzip' : '')
			: '';
		if (enc) {
			headers.Vary = 'Accept-Encoding';
			const ck = file + '|' + enc;
			const hit = shimCompCache.get(ck);
			const done = (out) => { headers['Content-Encoding'] = enc; headers['Content-Length'] = out.length; res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : out); };
			if (hit && hit.etag === etag) { return done(hit.out); }
			return fs.readFile(file, (e2, buf) => {
				if (e2) { res.writeHead(500); return res.end(); }
				const cb = (e3, out) => {
					if (e3) { headers['Content-Length'] = buf.length; res.writeHead(200, headers); return res.end(req.method === 'HEAD' ? undefined : buf); }
					cacheSetBounded(shimCompCache, ck, { etag, out });
					done(out);
				};
				if (enc === 'br') { zlib.brotliCompress(buf, BR_TEXT_OPTS, cb); } else { zlib.gzip(buf, { level: 6 }, cb); }
			});
		}
		headers['Content-Length'] = st.size;
		res.writeHead(200, headers);
		if (req.method === 'HEAD') { return res.end(); }
		fs.createReadStream(file).pipe(res);
	});
}
// The desktop workbench asks "connect directly to <host>:<port>?" for a non-loopback remote authority
// (_resolveAuthority -> _confirmDirectRemoteConnection) and holds the extension-service lock ("_initialize")
// until answered, so explorer/search stay empty. Here the remote is the same server the signed-in page came
// from, so the question is skipped by serving the workbench with that check turned off.
const WB_MAIN = /^out\/vs\/(workbench\/workbench|sessions\/sessions)\.desktop\.main\.js$/;
// The patched bundle (~40 MB) is kept on disk (<home>/cache/workbench, keyed by the source's size + mtime) so a
// server restart does not re-read and re-patch it, and is served gzip-compressed: smaller than Chromium's
// per-entry HTTP cache limit, so revalidation (ETag, 304) keeps the browser's copy and its compiled code cache.
const WB_CACHE_DIR = path.join(HOME, 'cache', 'workbench');
const WB_PATCH_V = '3'; // bump when patchWorkbench() changes
const wbCache = new Map();
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
// Hooks for the web-only customisation (overlay/customize.json): each calls window.__ocWebHide (set by web/shim.js
// before the bundle loads) and is a no-op without it. [name, pattern, replacement]
const H = 'globalThis.__ocWebHide';
const WB_HOOKS = [
	// menus, toolbars, context menus and the command palette (MenuRegistry.getMenuItems)
	['menus', /(this\._appendImplicitItems\((\w+)\);\s*\}\s*)return \2;(\s*\}\s*_appendImplicitItems\()/,
		`$1return ${H} ? ${H}.menuItems(arguments[0], $2) : $2;$3`],
	// status bar entries (StatusbarPart.addEntry)
	['statusbar', /(\n(\s*)addEntry\((\w+), (\w+), alignment, priorityOrLocation = 0\) \{)(\s*let priority;)/,
		`$1\n$2  if (${H} && ${H}.statusbar($3, $4)) { return ${H}.noEntry(); }$5`],
	// views (ViewsRegistry.registerViews2)
	['views', /(\n\s*registerViews2\((\w+)\) \{)/, `$1 if (${H}) { $2 = ${H}.viewGroups($2); }`],
	// Settings editor (DefaultSettings.getRegisteredGroups)
	['settings', /(getRegisteredGroups\(\) \{\s*const (\w+) = Registry\.as\(\w+\.Configuration\);\s*const (\w+) = \{ \.\.\.\2\.getConfigurationProperties\(\) \};)/,
		`$1 if (${H}) { ${H}.settings($3); }`],
	// AllDe settings editor sections (AICustomizationWorkspaceService)
	['sections', /(this\.managementSections = )(\[\s*AICustomizationManagementSection\.[\s\S]*?\]);/, `$1${H} ? ${H}.sections($2) : $2;`],
	// tab title of the AllDe settings editor (AICustomizationManagementEditorInput, desktop: "MCP")
	['editorNames', /(getName\(\) \{[^{}]{0,200}?)return "MCP";/, `$1return ${H} ? ${H}.editorName(this.typeId, "MCP") : "MCP";`],
	// editors that never open in the web (EditorGroupView.doOpenEditor: every open route ends there)
	['editors', /(async doOpenEditor\((\w+), \w+, \w+\) \{\s*if \(!\2 \|\| \2\.isDisposed\(\))\)/, `$1 || ${H} && ${H}.blockEditor($2))`],
	// ... nor come back with the last session's tabs (EditorGroupModel deserialize)
	['editorRestore', /(const editorSerializer = )(\w+)(\.getEditorSerializer\()(\w+)(\.id\);)/, `$1${H} && ${H}.blockEditor($4.id) ? void 0 : $2$3$4$5`],
	// commands that run another command in the web (CommandService.executeCommand: palette, menus, keybindings, the extension)
	['redirects', /(async executeCommand\((\w+), \.\.\.(\w+)\) \{\s*this\._logService\.trace\("CommandService#executeCommand", \2\);)/,
		`$1 if (${H}) { const r = ${H}.redirect($2); if (r) { $2 = r[0]; $3 = r.slice(1); } }`]
];
function patchWorkbench(file, t) {
	const re = /if \(!isLoopbackHost\(host\)\) \{(\s*await this\._confirmDirectRemoteConnection\(host, port\);)/;
	if (re.test(t)) { t = t.replace(re, 'if (false && !isLoopbackHost(host)) {$1'); } else if (/_confirmDirectRemoteConnection\(/.test(t)) { log('workbench: direct-remote confirmation not patched (' + path.basename(file) + '); non-localhost hosts may wait on a dialog'); }
	if (/workbench\.desktop\.main\.js$/.test(file)) {
		const missed = [];
		for (const [name, rx, to] of WB_HOOKS) { if (rx.test(t)) { t = t.replace(rx, to); } else { missed.push(name); } }
		if (missed.length) { log('workbench: customisation hooks not found (' + missed.join(', ') + '); overlay/customize.json cannot hide those'); }
	}
	return t;
}
function loadWorkbench(file, st) {
	const key = st.size + ':' + st.mtimeMs;
	let c = wbCache.get(file);
	if (c && c.key === key) { return c; }
	const name = path.basename(file, '.js');
	const base = path.join(WB_CACHE_DIR, name + '-' + md5(WB_PATCH_V + '|' + path.resolve(file).toLowerCase() + '|' + key).slice(0, 16));
	let buf = null, etag = '';
	try { etag = fs.readFileSync(base + '.etag', 'utf8'); buf = fs.readFileSync(base + '.js'); } catch { buf = null; }
	if (!buf || !etag) {
		const t0 = Date.now();
		buf = Buffer.from(patchWorkbench(file, fs.readFileSync(file, 'utf8')), 'utf8');
		etag = '"wb-' + md5(buf).slice(0, 12) + '"';
		try {
			fs.mkdirSync(WB_CACHE_DIR, { recursive: true });
			for (const n of fs.readdirSync(WB_CACHE_DIR)) { if (n.startsWith(name + '-') && !n.startsWith(path.basename(base) + '.')) { fs.rmSync(path.join(WB_CACHE_DIR, n), { force: true }); } }
			fs.writeFileSync(base + '.js', buf); fs.writeFileSync(base + '.etag', etag); // .etag last: marks the entry complete
		} catch (e) { log('workbench cache not written: ' + e.message); }
		log(`workbench: ${name} patched in ${Date.now() - t0} ms`);
	}
	c = { key, buf, etag, gz: null, br: null, gzPromise: null, brPromise: null };
	try { c.gz = fs.readFileSync(base + '.js.gz'); } catch { }
	try { c.br = fs.readFileSync(base + '.js.br'); } catch { }
	if (!c.gz) {
		const t0 = Date.now();
		c.gzPromise = new Promise((resolve) => {
			zlib.gzip(buf, { level: 6 }, (err, gz) => {
				if (err || wbCache.get(file) !== c) { return resolve(null); }
				c.gz = gz;
				try { fs.writeFileSync(base + '.js.gz.tmp', gz); fs.renameSync(base + '.js.gz.tmp', base + '.js.gz'); } catch { }
				log(`workbench: ${name} gzip ${Math.round(buf.length / 1048576)} -> ${(gz.length / 1048576).toFixed(2)} MB in ${Date.now() - t0} ms`);
				resolve(gz);
			});
		});
	}
	if (!c.br) {
		const startBr = () => {
			const t0 = Date.now();
			c.brPromise = new Promise((resolve) => {
				zlib.brotliCompress(buf, BR_TEXT_OPTS, (err, br) => {
					if (err || wbCache.get(file) !== c) { return resolve(null); }
					c.br = br;
					try { fs.writeFileSync(base + '.js.br.tmp', br); fs.renameSync(base + '.js.br.tmp', base + '.js.br'); } catch { }
					log(`workbench: ${name} brotli ${Math.round(buf.length / 1048576)} -> ${(br.length / 1048576).toFixed(2)} MB in ${Date.now() - t0} ms`);
					resolve(br);
				});
			});
		};
		if (c.gzPromise) { c.gzPromise.then(startBr); } else { startBr(); }
	}
	wbCache.set(file, c);
	return c;
}
// read + patch (or load from the disk cache) before the first page asks for it
function warmWorkbench() {
	const f = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.js');
	fs.stat(f, (err, st) => { if (!err && st.isFile()) { try { loadWorkbench(f, st); } catch (e) { log('workbench warm-up failed: ' + e.message); } } });
	// pre-compress workbench.desktop.main.css (~2 MB) for both br & gzip
	const cssFile = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.css');
	fs.stat(cssFile, (err, st) => {
		if (err || !st.isFile()) { return; }
		const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '"';
		fs.readFile(cssFile, (e2, buf) => {
			if (e2) { return; }
			zlib.brotliCompress(buf, BR_TEXT_OPTS, (e3, out) => { if (!e3) { cacheSetBounded(shimCompCache, cssFile + '|br', { etag, out }); } });
			zlib.gzip(buf, { level: 6 }, (e3, out) => { if (!e3) { cacheSetBounded(shimCompCache, cssFile + '|gzip', { etag, out }); } });
		});
	});
}
function sendWorkbench(req, res, file) {
	fs.stat(file, async (err, st) => {
		if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
		let c;
		try { c = loadWorkbench(file, st); } catch (e) { res.writeHead(500); return res.end(String(e && e.message || e)); }
		const cc = versionMatches(req, c.etag) ? 'private, max-age=31536000, immutable' : 'no-cache';
		const headers = { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': cc, ETag: c.etag, Vary: 'Accept-Encoding' };
		if (req.headers['if-none-match'] === c.etag) { res.writeHead(304, headers); return res.end(); }
		const wantBr = acceptsBr(req), wantGz = acceptsGzip(req);
		// never accidentally send 38 MB raw over the wire when gzip compression (~0.6s) is still finishing
		if ((wantBr || wantGz) && !c.br && !c.gz && c.gzPromise) {
			try { await c.gzPromise; } catch { }
		}
		let body = c.buf;
		if (wantBr && c.br) { body = c.br; headers['Content-Encoding'] = 'br'; }
		else if (wantGz && c.gz) { body = c.gz; headers['Content-Encoding'] = 'gzip'; }
		res.writeHead(200, { ...headers, 'Content-Length': body.length });
		res.end(req.method === 'HEAD' ? undefined : body);
	});
}
const asarCompCache = new Map();
function safeDecodeUri(s) { try { return decodeURIComponent(s); } catch { return null; } }
function serveApp(req, res, rel) {
	const dec = safeDecodeUri(rel);
	if (dec === null || dec.includes('\0')) { res.writeHead(400); return res.end('bad path'); }
	rel = dec.replace(/\\/g, '/');
	const m = /^(?:out\/\.\.\/)?node_modules(?:\.asar)?\/(.*)$/.exec(path.posix.normalize(rel));
	if (m) {
		const ent = asar.read(m[1]);
		if (!ent) { const f = path.join(APP, 'node_modules', m[1]); if (within(APP, f) && fs.existsSync(f)) { return sendFile(req, res, f); } res.writeHead(404); return res.end(); }
		if (ent.start === undefined) { return sendFile(req, res, ent.file); }
		const ct = MIME[path.extname(m[1]).toLowerCase()] || 'application/octet-stream';
		const etag = '"asar-' + crypto.createHash('md5').update(ent.sig + ':' + ent.start).digest('hex').slice(0, 10) + '-' + ent.size + '"';
		const headers = { 'Content-Type': ct, 'Cache-Control': 'private, max-age=86400', ETag: etag };
		if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
		const enc = isCompressible(ct) && ent.size > 1024 && ent.size < 16 * 1048576
			? (acceptsBr(req) ? 'br' : acceptsGzip(req) ? 'gzip' : '')
			: '';
		if (enc) {
			headers.Vary = 'Accept-Encoding';
			const ck = etag + '|' + enc;
			const hit = asarCompCache.get(ck);
			const done = (out) => { headers['Content-Encoding'] = enc; headers['Content-Length'] = out.length; res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : out); };
			if (hit) { return done(hit); }
			const chunks = [];
			const rs = fs.createReadStream(ent.file, { start: ent.start, end: ent.start + ent.size - 1 });
			rs.on('data', (d) => chunks.push(d));
			rs.on('error', () => { if (!res.headersSent) { res.writeHead(500); res.end(); } });
			rs.on('end', () => {
				const raw = Buffer.concat(chunks);
				const cb = (e3, out) => {
					if (e3) { headers['Content-Length'] = raw.length; res.writeHead(200, headers); return res.end(req.method === 'HEAD' ? undefined : raw); }
					cacheSetBounded(asarCompCache, ck, out, 160);
					done(out);
				};
				if (enc === 'br') { zlib.brotliCompress(raw, BR_TEXT_OPTS, cb); } else { zlib.gzip(raw, { level: 6 }, cb); }
			});
			return;
		}
		res.writeHead(200, { ...headers, 'Content-Length': ent.size });
		if (req.method === 'HEAD') { return res.end(); }
		return fs.createReadStream(ent.file, { start: ent.start, end: ent.start + ent.size - 1 }).pipe(res);
	}
	const f = path.join(APP, rel);
	if (!within(APP, f)) { res.writeHead(403); return res.end(); }
	if (WB_MAIN.test(path.posix.normalize(rel))) { return sendWorkbench(req, res, f); }
	sendFile(req, res, f);
}
const WEBVIEW_PRE = path.join(APP, 'out', 'vs', 'workbench', 'contrib', 'webview', 'browser', 'pre');
// Remote webview port: every webview shares one origin (<host>:<port+2>), so pre/index.html's check that the hostname is the
// webview's parent-origin hash (true for <hash>.localhost locally) always fails and the inner frame never loads. There the
// webview identity is the /__webview/<hash>/ path instead: accept that too, and re-hash the inline script for its CSP.
// The web-only customisation (overlay/customize.json, "webviews") is put into the same script (lib/customize.cjs).
const preIndex = new Map(); // remote flag -> { key, html }
function webviewIndexHtml(file, remote) {
	const st = fs.statSync(file);
	const cz = customize.load();
	const key = st.size + ':' + st.mtimeMs + ':' + cz.hash;
	const c = preIndex.get(remote);
	if (c && c.key === key) { return c.html; }
	let html = fs.readFileSync(file, 'utf8');
	const CHECK = "hostname.startsWith(parentOriginHash + '.'))";
	const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
	const sc = remote && scripts.find((x) => x[1].includes(CHECK));
	if (sc) {
		const hash = (t) => "'sha256-" + require('crypto').createHash('sha256').update(t, 'utf8').digest('base64') + "'";
		const body = sc[1].replace(CHECK, "hostname.startsWith(parentOriginHash + '.') || location.pathname.startsWith('/__webview/' + parentOriginHash + '/'))");
		if (html.includes(hash(sc[1]))) { html = html.replace(sc[0], sc[0].replace(sc[1], () => body)).replace(hash(sc[1]), hash(body)); }
	}
	const before = html;
	html = webviewIndex(html, cz.webviews);
	if (html === before && Object.keys(cz.webviews).length) { log('webview: customisation not applied to pre/index.html (script not recognised)'); }
	preIndex.set(remote, { key, html });
	return html;
}
function serveWebview(req, res, rel, remote) {
	const dec = safeDecodeUri(rel);
	if (dec === null || dec.includes('\0')) { res.writeHead(400); return res.end('bad path'); }
	const f = path.join(WEBVIEW_PRE, dec);
	if (!within(WEBVIEW_PRE, f)) { res.writeHead(403); return res.end(); }
	if (path.basename(f) === 'index.html') {
		let html; try { html = webviewIndexHtml(f, !!remote); } catch { res.writeHead(404); return res.end('not found'); }
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/__webview/', 'Cross-Origin-Resource-Policy': 'cross-origin' });
		return res.end(req.method === 'HEAD' ? undefined : html);
	}
	return sendFile(req, res, f, { 'Service-Worker-Allowed': '/__webview/', 'Cross-Origin-Resource-Policy': 'cross-origin' });
}

// ---------- sign-in page ----------
function loginPage(res, msg, status = 200) {
	const html = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AllDe 登录</title><link rel="icon" href="/favicon.ico" type="image/x-icon">
<style>html,body{height:100%;margin:0;background:#1f1f1f;color:#ccc;font:14px system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
form{max-width:320px;margin:18vh auto 0;padding:24px;background:#252526;border:1px solid #333;border-radius:8px}
h1{font-size:16px;font-weight:600;margin:0 0 16px;color:#eee}input{box-sizing:border-box;width:100%;padding:8px 10px;margin:0 0 12px;background:#1f1f1f;color:#eee;border:1px solid #3c3c3c;border-radius:4px;font-size:14px}
button{width:100%;padding:8px;background:#0e639c;color:#fff;border:0;border-radius:4px;font-size:14px;cursor:pointer}p{color:#f48771;margin:0 0 12px;min-height:1em}</style></head>
<body><form method="post" action="/__login"><h1>AllDe</h1><p>${msg || ''}</p><input type="password" name="password" autocomplete="current-password" placeholder="访问密码" autofocus><button type="submit">登录</button></form>
<script>/* hark-webacl */(function(){var f=document.querySelector('form'),m=document.querySelector('p');f.addEventListener('submit',function(e){e.preventDefault();var pw=f.password.value;m.textContent='';fetch('/__login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({password:pw})}).then(function(r){return r.json().catch(function(){return {};}).then(function(d){if(d.ok){location.href='/';return;}if(d.lite){return fetch('/web/api/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-OC-Web':'1'},body:JSON.stringify({password:pw})}).then(function(r2){if(r2.ok){location.href='/web/?lite=1';}else{m.textContent='登录简化网页端失败。';}});}m.textContent=d.error||'登录失败。';});}).catch(function(){m.textContent='连不上电脑。';});});})();</script></body></html>`;
	res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' });
	res.end(html);
}
function readBody(req, max) {
	return new Promise((resolve) => { let b = ''; req.on('data', d => { b += d; if (b.length > max) { req.destroy(); } }); req.on('end', () => resolve(b)); });
}

// ---------- request handling ----------
let firstPageAt = 0;
function handle(req, res) {
	const u = new URL(req.url, 'http://x');
	const p = u.pathname;
	const host = (req.headers.host || '').split(':')[0];
	if (/\.localhost$/i.test(host) && host !== 'localhost') {
		// webview origins (<id>.localhost) only get the webview pre/ files
		if (p.startsWith('/__webview/')) { return serveWebview(req, res, p.slice(11)); }
		res.writeHead(404); return res.end();
	}
	res.setHeader('X-Content-Type-Options', 'nosniff');
	if (p === '/__login') {
		if (req.method === 'POST') {
			if (!auth.sameOrigin(req)) { res.writeHead(403); return res.end(); }
			return readBody(req, 4096).then((b) => {
				let pw = '';
				try { pw = /json/.test(req.headers['content-type'] || '') ? JSON.parse(b).password : new URLSearchParams(b).get('password'); } catch { }
				const r = auth.login(req, res, pw);
				// hark-webacl: the sign-in page posts with fetch (Accept: application/json) so a lite-only account can be signed
				// in to the lite web (/web/, same origin through the web remote) without typing the password again
				if (/json/.test(req.headers.accept || '')) {
					const msg = r.status === 429 ? `尝试次数过多，请 ${Math.ceil(r.wait / 60)} 分钟后再试。` : r.status === 503 ? '暂时读不到电脑上的访问密码，请稍后再试。' : r.status === 403 ? (auth.isTrustedProxy(req) ? '' : '这个访问账号没有完整网页端权限。') : '访问密码不对。';
					res.writeHead(r.status === 403 && auth.isTrustedProxy(req) ? 200 : r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
					return res.end(JSON.stringify(r.status === 200 ? { ok: true } : r.status === 403 && auth.isTrustedProxy(req) ? { lite: true } : { error: msg }));
				}
				if (r.status === 403) { return loginPage(res, '这个访问账号没有完整网页端权限，请用简化网页端（/web/?lite=1）。', 403); }
				if (r.status === 200) { res.writeHead(303, { Location: '/' }); return res.end(); }
				return loginPage(res, r.status === 429 ? `尝试次数过多，请 ${Math.ceil(r.wait / 60)} 分钟后再试。` : r.status === 503 ? '暂时读不到电脑上的访问密码，请稍后再试。' : '访问密码不对。', r.status);
			});
		}
		if (req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate' && auth.check(req, res)) {
			res.writeHead(303, { Location: '/', 'Cache-Control': 'no-store' });
			return res.end();
		}
		return loginPage(res, '');
	}
	// browser tab icon: AllDe's own product icon from the desktop build (resources/win32/code.ico, the icon of
	// AllDe.exe); no session needed, so the sign-in page has it too
	if (p === '/favicon.ico') { return sendFile(req, res, path.join(APP, 'resources', 'win32', 'code.ico'), { 'Cache-Control': 'no-cache' }); }
	if (p === '/__logout') { auth.logout(req); res.writeHead(303, { Location: '/__login', 'Set-Cookie': `${auth.COOKIE}=; Path=/; Max-Age=0` }); return res.end(); }
	const tkn = u.searchParams.get('tkn');
	if (tkn && req.method === 'GET' && (p === '/' || p === '/index.html')) {
		if (auth.passwordOk(tkn, auth.tunnelOf ? auth.tunnelOf(req) : '')) {
			auth.login(req, res, tkn);
			u.searchParams.delete('tkn');
			res.writeHead(303, { Location: '/' + (u.searchParams.toString() ? '?' + u.searchParams : '') }); return res.end();
		}
	}
	// through the web remote proxy (one origin, no webview port): /__webview/<id>/... exactly like the webview port, which
	// serves these static pre/ files without a session too (the service worker script request carries no cookie)
	const wm = p.startsWith('/__webview/') && auth.isTrustedProxy(req) && /^\/__webview\/[a-z0-9]+\/(.*)$/.exec(p);
	if (wm) { return serveWebview(req, res, wm[1], true); }
	// loopback sessions are only issued with the page itself, not for every cookie-less asset request
	if (!auth.check(req, p === '/' || p === '/index.html' ? res : null)) {
		if (p === '/' || p === '/index.html') { res.writeHead(303, { Location: '/__login' }); return res.end(); }
		// hark-web-r4-20261129: the page's reconnect logic tells "signed out" from "network down" by this header
		res.writeHead(401, { 'X-OC-Session': 'revoked', 'Cache-Control': 'no-store' }); return res.end('sign in at /__login');
	}
	if (p === '/__shim/session') { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); } // hark-web-r4-20261129: signed-in probe
	if (p === '/' || p === '/index.html') {
		firstPageAt = Date.now();
		lastConfig = windowConfig(u.searchParams, auth.isTrustedProxy(req));
		const urls = (lastConfig._shim && lastConfig._shim.assetUrls) || assetUrls();
		const tplPath = path.join(SHIM, 'web', 'index.html');
		let tpl = '';
		try { tpl = fs.readFileSync(tplPath, 'utf8'); } catch { res.writeHead(500); return res.end('index.html missing'); }
		const nlsUrl = lastConfig.nls && lastConfig.nls.messagesUrl ? lastConfig.nls.messagesUrl : '';
		const preloads = [
			nlsUrl ? `<link rel="preload" href="${nlsUrl}" as="fetch" crossorigin>` : '',
			`<link rel="stylesheet" href="${urls.overlayCss}" data-oc-overlay-css="1">`,
			`<link rel="preload" href="${urls.overlayJs}" as="script">`
		].filter(Boolean).join('\n\t\t');
		const safeCfg = JSON.stringify(lastConfig).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
		const html = tpl
			.replace('<!-- __OC_PRELOAD__ -->', () => preloads)
			.replace('__WB_CSS_URL__', () => urls.workbenchCss)
			.replace('__WB_JS_URL__', () => urls.workbenchJs)
			.replace('__SHIM_JS_URL__', () => urls.shimJs)
			.replace('<!-- __OC_BOOT_CONFIG__ -->', () => `<script>window.__OC_BOOT_CONFIG__=${safeCfg};</script>`);
		return sendCompressedBuffer(req, res, 200, Buffer.from(html, 'utf8'), {
			'Content-Type': 'text/html; charset=utf-8',
			'Cache-Control': 'no-store',
			'Content-Security-Policy': "frame-ancestors 'self'"
		});
	}
	if (p === '/__shim/config.json') {
		lastConfig = windowConfig(u.searchParams, auth.isTrustedProxy(req));
		return sendCompressedBuffer(req, res, 200, Buffer.from(JSON.stringify(lastConfig), 'utf8'), {
			'Content-Type': 'application/json; charset=utf-8',
			'Cache-Control': 'no-store'
		});
	}
	if (p.startsWith('/__shim/nls/')) {
		const n = nlsPayload();
		if (p !== '/__shim/nls/' + n.id + '.json') { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); }
		const enc = acceptsBr(req) && n.br ? 'br' : acceptsGzip(req) ? 'gzip' : '';
		const body = enc === 'br' ? n.br : enc === 'gzip' ? n.gz : n.body;
		res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=31536000, immutable', Vary: 'Accept-Encoding', ...(enc ? { 'Content-Encoding': enc } : {}), 'Content-Length': body.length });
		return res.end(req.method === 'HEAD' ? undefined : body);
	}
	if (p === '/__shim/events') {
		res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
		res.write(`event: hello\ndata: ${JSON.stringify({ sigs: monitor.sigs() })}\n\n`);
		monitor.clients.add(res);
		req.on('close', () => monitor.clients.delete(res));
		return;
	}
	if (p === '/__shim/report' && req.method === 'POST') {
		return readBody(req, 200000).then((b) => { fs.appendFileSync(path.join(HOME, 'browser-report.log'), new Date().toISOString() + ' ' + b + '\n'); res.end('ok'); });
	}
	// hark-web-desktop: computer screen viewer & direct remote control endpoints
	if (p === '/__shim/desktop/me' && req.method === 'GET') {
		const dp = auth.desktopPerms(req);
		res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
		return res.end(JSON.stringify({ ok: true, supported: desktop.available(), canView: dp.canView, canControl: dp.canControl }));
	}
	if (p === '/__shim/desktop/screen' && req.method === 'GET') {
		const dp = auth.desktopPerms(req);
		if (!dp.canView) { res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ error: '没有「查看电脑」权限。' })); }
		const monitor = String(u.searchParams.get('monitor') || 'primary').slice(0, 64);
		const maxWidth = Math.max(320, Math.min(3840, Number(u.searchParams.get('maxWidth') || 1280) || 1280));
		const quality = Math.max(25, Math.min(95, Number(u.searchParams.get('quality') || 72) || 72));
		const cursor = u.searchParams.get('cursor') !== '0';
		return desktop.capture({ monitor, maxWidth, quality, cursor }).then((frame) => {
			if (!frame || !frame.buffer) {
				res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
				return res.end(JSON.stringify({ error: (frame && frame.error) || '获取电脑画面失败。' }));
			}
			const meta = { monitor: frame.monitor, x: frame.x, y: frame.y, width: frame.width, height: frame.height, imgW: frame.imgW, imgH: frame.imgH, cursorX: frame.cursorX, cursorY: frame.cursorY, foreground: frame.foreground.slice(0, 160), monitors: frame.monitors, canControl: dp.canControl };
			res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': String(frame.buffer.length), 'Cache-Control': 'no-store', 'X-OC-Screen-Meta': encodeURIComponent(JSON.stringify(meta)) });
			return res.end(frame.buffer);
		}).catch((e) => {
			res.writeHead(500, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
			return res.end(JSON.stringify({ error: (e && e.message) || String(e) }));
		});
	}
	if (p === '/__shim/desktop/input' && req.method === 'POST') {
		if (!auth.sameOrigin(req)) { res.writeHead(403); return res.end(); }
		const dp = auth.desktopPerms(req);
		if (!dp.canControl) { res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify({ error: '没有「控制电脑」权限。' })); }
		return readBody(req, 65536).then((raw) => {
			let body = {};
			try { body = JSON.parse(raw || '{}'); } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'JSON 格式错误' })); }
			return desktop.input(body).then((r) => {
				if (!r || !r.ok) { res.writeHead(500, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: (r && r.error) || '操控电脑失败' })); }
				res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
				return res.end(JSON.stringify({ ok: true }));
			});
		}).catch((e) => {
			res.writeHead(500, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify({ error: (e && e.message) || String(e) }));
		});
	}
	if (p.startsWith('/__shim/')) { const f = path.join(SHIM, 'web', p.slice(8)); return within(path.join(SHIM, 'web'), f) ? sendFile(req, res, f) : (res.writeHead(403), res.end()); }
	if (p.startsWith('/__overlay/')) { const f = path.join(SHIM, 'overlay', p.slice(11)); return within(path.join(SHIM, 'overlay'), f) ? sendFile(req, res, f) : (res.writeHead(403), res.end()); }
	if (p.startsWith('/__app/')) { return serveApp(req, res, p.slice(7)); }
	if (p.startsWith('/__webview/')) { return serveWebview(req, res, p.slice(11)); }
	if (p.startsWith('/__vscode-file/')) {
		// rewritten vscode-file://vscode-app/<abs path> (only files of the app build)
		let f = safeDecodeUri(p.slice('/__vscode-file/'.length));
		if (f === null || f.includes('\0')) { res.writeHead(400); return res.end('bad path'); }
		if (/^[a-zA-Z]:/.test(f)) { f = f.replace(/\//g, '\\'); } else if (process.platform !== 'win32') { f = '/' + f; }
		if (!within(APP, f)) { log('403 vscode-file outside app: ' + f); res.writeHead(403); return res.end(); }
		return serveApp(req, res, f.slice(path.resolve(APP).length).replace(/^[\\/]+/, '').split('\\').join('/'));
	}
	return proxyHttp(req, res);
}
// webview port (remote access): only the webview pre/ files, under /__webview/<id>/...
function handleWebviewPort(req, res) {
	const p = new URL(req.url, 'http://x').pathname;
	const m = /^\/__webview\/[a-z0-9]+\/(.*)$/.exec(p);
	if (!m) { res.writeHead(404); return res.end(); }
	return serveWebview(req, res, m[1], true);
}

// ---------- proxy to the VS Code server ----------
const ROOT_RE = /^\/[a-z]+-[0-9a-f]{40}(?=\/|$)/;
function serverRoot() { const sp = serverProduct(); return `/${sp.quality || 'oss'}-${sp.commit || 'dev'}`; }
function proxyHeaders(rawHeaders) {
	const h = {};
	let cookie = '';
	for (let i = 0; i < rawHeaders.length; i += 2) {
		const k = rawHeaders[i], v = rawHeaders[i + 1];
		if (/^cookie$/i.test(k)) { cookie += (cookie ? '; ' : '') + v; continue; }
		if (/^x-oc-(proxy|client-ip|tunnel|local)$/i.test(k)) { continue; }
		h[k] = v;
	}
	h.Cookie = (cookie ? cookie + '; ' : '') + 'vscode-tkn=' + SERVER_TOKEN;
	return h;
}
function proxyPath(url) { return url.replace(ROOT_RE, serverRoot()); }
// the page can be open before the VS Code server listens (the launcher opens the browser as soon as this server
// listens): hold proxied requests until it does instead of failing them
let serverUp = Promise.resolve();
function watchServerUp(me) {
	const t0 = Date.now();
	serverUp = new Promise((resolve) => {
		const probe = () => {
			if (child !== me || stopping) { return resolve(); }
			const s = net.connect(SPORT, '127.0.0.1');
			s.once('connect', () => { s.destroy(); log(`vscode server listening after ${Date.now() - t0} ms`); resolve(); });
			s.once('error', () => { s.destroy(); if (Date.now() - t0 > 60000) { return resolve(); } setTimeout(probe, 40); });
		};
		probe();
	});
}
const vscodeAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
function proxyHttp(req, res) { serverUp.then(() => proxyHttpNow(req, res)); }
function proxyHttpNow(req, res) {
	const pr = http.request({ host: '127.0.0.1', port: SPORT, agent: vscodeAgent, method: req.method, path: proxyPath(req.url), headers: proxyHeaders(req.rawHeaders) }, (r) => {
		res.writeHead(r.statusCode, r.headers); r.pipe(res);
	});
	pr.on('error', (e) => { res.writeHead(502); res.end('vscode server unavailable: ' + e.message); });
	req.pipe(pr);
}
function proxyUpgrade(req, sock, head) { sock.pause(); serverUp.then(() => { sock.resume(); proxyUpgradeNow(req, sock, head); }); }
function proxyUpgradeNow(req, sock, head) {
	if (sock.destroyed) { return; }
	const up = net.connect(SPORT, '127.0.0.1', () => {
		let h = `${req.method} ${proxyPath(req.url)} HTTP/1.1\r\n`;
		for (const [k, v] of Object.entries(proxyHeaders(req.rawHeaders))) { h += `${k}: ${v}\r\n`; }
		up.write(h + '\r\n'); if (head && head.length) { up.write(head); }
		up.pipe(sock); sock.pipe(up);
	});
	up.setNoDelay(true); sock.setNoDelay(true);
	up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy());
	up.on('close', () => sock.destroy()); sock.on('close', () => up.destroy());
}
const liveSockets = new Map(); // socket -> session key
// hark-web-r4-20261129: a WebSocket whose session ended gets a close frame with code 4401 first, so the page stops reconnecting
// and goes to the sign-in page instead of retrying forever (the frame is best effort; the socket is destroyed right after).
function closeRevoked(sock) { try { const reason = Buffer.from('session ended'); sock.write(Buffer.concat([Buffer.from([0x88, 2 + reason.length, 0x11, 0x31]), reason])); } catch { } setTimeout(() => { try { sock.destroy(); } catch { } }, 200).unref?.(); }
// hark-r5-web-20261129: traffic from the browser on an open socket counts as activity for the 7-day idle limit (bytesRead grows),
// so a page in use is not dropped while an abandoned one is; an unreadable password no longer closes connections (auth.validKey).
const liveRead = new WeakMap();
function sweepLive() { for (const [sock, key] of liveSockets) { if (sock.destroyed) { liveSockets.delete(sock); continue; } try { const br = sock.bytesRead || 0; if (br !== liveRead.get(sock)) { liveRead.set(sock, br); auth.touchKey && auth.touchKey(key); } } catch { } let ok = true; try { ok = auth.validKey(key); } catch { ok = false; } if (!ok) { liveSockets.delete(sock); log('[auth] session ended (password changed / account revoked / idle limit): closing a live connection'); closeRevoked(sock); } } }
setInterval(sweepLive, 5000).unref();
function onUpgrade(req, sock, head) {
	sock.on('error', () => { });
	if (!auth.sameOrigin(req) || !auth.check(req, null)) { sock.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return; }
	// hark-web-r3-20261129: remember which session opened this socket; the sweep below closes it once that session ends
	const sessKey = auth.sessionKey ? auth.sessionKey(req) : '';
	if (sessKey) { liveSockets.set(sock, sessKey); sock.on('close', () => liveSockets.delete(sock)); }
	const u = new URL(req.url, 'http://x');
	if (u.pathname === '/__ipc') { serveIpc(wsAccept(req, sock, head), u.searchParams.get('kind') || 'main'); return; }
	proxyUpgrade(req, sock, head);
}

// ---------- HTTPS ----------
function tlsOptions() {
	const h = cfg.https;
	if (h.cert && h.key) { return { cert: fs.readFileSync(h.cert), key: fs.readFileSync(h.key) }; }
	if (h.pfx) { return { pfx: fs.readFileSync(h.pfx), passphrase: h.passphrase || '' }; }
	if (h.selfSigned) {
		const pfx = path.join(HOME, 'tls-self-signed.pfx'), pwf = path.join(HOME, 'tls-self-signed.pass');
		if (!fs.existsSync(pfx)) {
			if (process.platform !== 'win32') { throw new Error('self-signed certificates are generated with PowerShell (Windows only); pass --https-cert/--https-key'); }
			const pw = crypto.randomBytes(18).toString('base64url');
			const names = [...new Set([os.hostname(), 'localhost', ...Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4').map(i => i.address)])];
			const san = names.map(n => (/^\d+\.\d+\.\d+\.\d+$/.test(n) ? 'IPAddress=' : 'DNS=') + n).join('&');
			const ps = `$ErrorActionPreference='Stop';$c=New-SelfSignedCertificate -Subject 'CN=AllDe web' -TextExtension @('2.5.29.17={text}${san}') -CertStoreLocation Cert:\\CurrentUser\\My -NotAfter (Get-Date).AddYears(3) -KeyExportPolicy Exportable -KeyAlgorithm RSA -KeyLength 2048 -FriendlyName 'AllDe web-shim';` +
				`$p=ConvertTo-SecureString -String '${pw}' -Force -AsPlainText;try{Export-PfxCertificate -Cert $c -FilePath '${pfx}' -Password $p -CryptoAlgorithmOption AES256_SHA256 | Out-Null}catch{Export-PfxCertificate -Cert $c -FilePath '${pfx}' -Password $p | Out-Null};Remove-Item ('Cert:\\CurrentUser\\My\\'+$c.Thumbprint)`;
			cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, stdio: 'pipe', timeout: 60000 });
			fs.writeFileSync(pwf, pw, { mode: 0o600 });
			log('generated a self-signed certificate for ' + names.join(', '));
		}
		return { pfx: fs.readFileSync(pfx), passphrase: fs.readFileSync(pwf, 'utf8').trim() };
	}
	return null;
}

// ---------- VS Code server ----------
let child = null, stopping = false, restarts = [];
function linkExtension(srcDir, extDir) {
	const pkg = readJson(path.join(srcDir, 'package.json'));
	const id = `${pkg.publisher}.${pkg.name}`.toLowerCase();
	const name = `${pkg.publisher}.${pkg.name}-${pkg.version}`;
	for (const n of fs.readdirSync(extDir)) {
		// drop links to older versions of the same extension
		if (n.toLowerCase().startsWith(id + '-') && n !== name) { try { fs.rmSync(path.join(extDir, n), { recursive: false, force: true }); } catch { try { fs.unlinkSync(path.join(extDir, n)); } catch { } } }
	}
	const link = path.join(extDir, name);
	if (!fs.existsSync(link)) { fs.symlinkSync(srcDir, link, 'junction'); return true; }
	return false;
}
function linkExtensions() {
	const extDir = path.join(HOME, 'server-ext');
	fs.mkdirSync(extDir, { recursive: true });
	let changed = false;
	// the repo's AllDe extension and the UI language pack, visible to the remote extension host (junctions, no copy)
	try { changed = linkExtension(OC_EXT, extDir) || changed; } catch (e) { log('allde extension link failed: ' + e.message); }
	try { const lp = nls.packDir(); if (lp) { changed = linkExtension(lp, extDir) || changed; } } catch (e) { log('language pack link failed: ' + e.message); }
	return { extDir, changed };
}
async function ensureServer() {
	if (fs.existsSync(path.join(SERVER, 'out', 'server-main.js'))) { return true; }
	if (cfg.server || !cfg.autoDownloadServer) { log('VS Code server not found at ' + SERVER); return false; }
	const url = `https://update.code.visualstudio.com/commit:${cfg.serverCommit}/server-win32-x64-web/stable`;
	const dir = path.dirname(SERVER);
	fs.mkdirSync(dir, { recursive: true });
	const zip = path.join(dir, 'download-' + cfg.serverCommit.slice(0, 8) + '.zip');
	log('downloading the official VS Code server (' + cfg.serverCommit.slice(0, 8) + ') from ' + url);
	const r = await fetch(url, { redirect: 'follow' });
	if (!r.ok) { throw new Error('server download failed: HTTP ' + r.status); }
	fs.writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
	cp.execFileSync('tar', ['-xf', zip, '-C', dir], { windowsHide: true });
	fs.rmSync(zip, { force: true });
	const sp = serverProduct();
	log(`VS Code server ${sp.version} (${String(sp.commit).slice(0, 8)}) installed in ${SERVER}`);
	return fs.existsSync(path.join(SERVER, 'out', 'server-main.js'));
}
function startServer() {
	const { extDir } = linkExtensions();
	const sp = serverProduct();
	let appVersion = '';
	try { appVersion = readJson(path.join(APP, 'product.json')).version; } catch { }
	if (appVersion && sp.version && appVersion !== sp.version) { log(`WARNING: VS Code server ${sp.version} does not match the desktop base ${appVersion}; set "serverCommit" in ${CFG_FILE} to the official ${appVersion} commit and delete ${SERVER}`); }
	const prof = path.join(HOME, 'profile');
	const env = { ...process.env };
	for (const k of Object.keys(env)) { if (/^(VSCODE_|ELECTRON_RUN_AS_NODE)/.test(k)) { delete env[k]; } }
	// same isolation as allde/Start-Isolated.cmd
	env.ALLDE_SHARED_LOCALAPPDATA = env.ALLDE_SHARED_LOCALAPPDATA || env.LOCALAPPDATA || '';
	env.ALLDE_AUTOMATION_HOME = env.ALLDE_AUTOMATION_HOME || path.join(env.ALLDE_SHARED_LOCALAPPDATA, 'AllDe', 'shared-automation');
	env.USERPROFILE = path.join(prof, 'home'); env.HOME = env.USERPROFILE;
	env.APPDATA = path.join(prof, 'roaming'); env.LOCALAPPDATA = path.join(prof, 'local');
	for (const d of [env.USERPROFILE, env.APPDATA, env.LOCALAPPDATA]) { fs.mkdirSync(d, { recursive: true }); }
	const nodeExe = fs.existsSync(path.join(SERVER, 'node.exe')) ? path.join(SERVER, 'node.exe') : path.join(SERVER, 'node');
	const args = [path.join(SERVER, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', String(SPORT),
		'--connection-token-file', SERVER_TOKEN_FILE, '--accept-server-license-terms', '--telemetry-level', 'off',
		'--server-data-dir', path.join(HOME, 'server-data'), '--extensions-dir', extDir,
		'--reconnection-grace-time', String(GRACE_SECONDS)];
	const out = fs.openSync(path.join(HOME, 'vscode-server.log'), 'a');
	child = cp.spawn(nodeExe, args, { env, stdio: ['ignore', out, out], windowsHide: true });
	fs.writeFileSync(path.join(HOME, 'vscode-server.pid'), String(child.pid));
	log(`vscode server ${sp.version || '?'} pid ${child.pid} on 127.0.0.1:${SPORT} (reconnection grace ${GRACE_SECONDS}s)`);
	const me = child;
	watchServerUp(me);
	child.on('exit', (c) => {
		log('vscode server exited ' + c);
		if (child !== me || stopping) { return; }
		child = null;
		const t = Date.now(); restarts = restarts.filter(x => t - x < 120000); restarts.push(t);
		if (restarts.length > 4) { log('VS Code server keeps exiting; not restarting it again (see vscode-server.log)'); return; }
		setTimeout(() => { if (!child && !stopping) { startServer(); } }, 2000);
	});
}
function restartServer(reason) {
	if (!child) { return; }
	log('restarting the VS Code server: ' + reason);
	const old = child; child = null;
	old.once('exit', () => setTimeout(startServer, 300));
	if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(old.pid)], { stdio: 'ignore', windowsHide: true }); } else { old.kill(); }
}
function onExtensionChanged() {
	// a new extension version needs a new link and a server restart (the server only scans its extensions at
	// start); same version: a page reload starts a fresh remote extension host that loads the new code
	try { if (linkExtensions().changed) { restartServer('AllDe extension version changed'); } } catch (e) { log('relink failed: ' + e.message); }
}
function stop() { stopping = true; try { if (child) { if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true }); } else { child.kill(); } } } catch { } dumpStubs(); try { fs.rmSync(PID_FILE, { force: true }); } catch { } process.exit(0); }
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop);

// ---------- start ----------
function isOurServer(pid) {
	try { process.kill(pid, 0); } catch { return false; }
	if (process.platform !== 'win32') { return true; }
	try {
		const cl = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
		return cl.includes('server-main.js') && cl.toLowerCase().includes(HOME.toLowerCase());
	} catch { return false; }
}
// hark-webfix: a pid file left by a killed server (e.g. the updater closing it) can name a pid Windows has since
// given to another process; that must not block the start ("already running", exit 3) forever.
function isShimProcess(pid) {
	try {
		const cl = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
		return /server.cjs/i.test(cl);
	} catch { return true; }
}
function alreadyRunning() {
	try { const pid = Number(fs.readFileSync(PID_FILE, 'utf8')); if (pid && pid !== process.pid) { process.kill(pid, 0); if (process.platform === 'win32' && !isShimProcess(pid)) { return 0; } return pid; } } catch { }
	return 0;
}
(async () => {
	const running = alreadyRunning();
	if (running) {
		if (has('open')) { openBrowser(pageUrl()); console.log(`already running (pid ${running}); opened ${pageUrl()}`); process.exit(0); }
		console.log(`already running (pid ${running}); stop it with --stop`); process.exit(3);
	}
	let tls = null;
	try { tls = tlsOptions(); } catch (e) { console.error('HTTPS setup failed: ' + e.message); process.exit(2); }
	if (!isLoopbackBind(cfg.host) && !tls) { log(`WARNING: serving ${cfg.host} over plain http. Sign-in is required, but the password and session travel unencrypted unless the network itself is encrypted (e.g. Tailscale); browsers also disable clipboard and webviews (service workers) on non-https origins other than localhost.`); }
	// a VS Code server left over from a run that was killed without cleanup (e.g. console closed hard)
	try { const old = Number(fs.readFileSync(path.join(HOME, 'vscode-server.pid'), 'utf8')); if (old && isOurServer(old)) { log('stopping a leftover VS Code server (pid ' + old + ')'); if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(old)], { stdio: 'ignore', windowsHide: true }); } else { process.kill(old); } } } catch { }
	if (!NO_SERVER) {
		try { if (await ensureServer()) { startServer(); } } catch (e) { log('VS Code server unavailable: ' + e.message); }
	}
	const mk = (h) => tls ? https.createServer(tls, h) : http.createServer(h);
	const main = mk(handle);
	main.on('upgrade', onUpgrade);
	const wv = mk(handleWebviewPort);
	main.on('error', (e) => { console.error('cannot listen on ' + cfg.host + ':' + PORT + ': ' + e.message); stop(); });
	wv.on('error', (e) => log('webview port ' + WVPORT + ' unavailable (' + e.message + '); webviews only work through localhost'));
	main.listen(PORT, cfg.host, () => {
		fs.writeFileSync(PID_FILE, String(process.pid));
		const proto = tls ? 'https' : 'http';
		const shown = cfg.host === '127.0.0.1' || cfg.host === '::1' ? 'localhost' : cfg.host === '0.0.0.0' || cfg.host === '::' ? os.hostname() : cfg.host;
		log(`AllDe web on ${proto}://${shown}:${PORT}/  (bound ${cfg.host}; app=${APP}; home=${HOME})`);
		if (has('open')) { openBrowser(pageUrl()); }
		warmWorkbench();
		setImmediate(() => { try { nlsPayload(); } catch (e) { log('nls warm-up failed: ' + e.message); } });
		if (!isLoopbackBind(cfg.host)) { log(`sign in with the access token (node "${__filename}" --print-token) or the desktop web-remote password; or open ${proto}://${shown}:${PORT}/?tkn=<token>`); }
	});
	wv.listen(WVPORT, cfg.host);
})();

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
const { Worker } = require('node:worker_threads');
const { pipeline } = require('node:stream/promises');
const { encode, decode } = require('./ipc-codec.cjs');
const { createChannels } = require('./channels.cjs');
const { createSecrets } = require('./lib/secrets.cjs');
const { createAuth, isLoopbackAddr } = require('./lib/auth.cjs');
const { createDesktop } = require('./lib/desktop.cjs');
const { createNls, readJsonc } = require('./lib/nls.cjs');
const { readAllDe, prepareExtensionProfile } = require('./lib/extension-profile.cjs');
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
const SAME_ORIGIN_WEBVIEWS = has('same-origin-webviews') || cfg.sameOriginWebviews === true;
const FULL_FEATURES = has('full-features') || cfg.fullFeatures === true;
const TOKEN_FILE = arg('token-file', cfg.tokenFile || '');
const READY_MARKER = arg('ready-marker', cfg.readyMarker || '');
function resolveServerTarget() {
	if (process.platform === 'linux') {
		const isAlpine = fs.existsSync('/etc/alpine-release');
		if (process.arch === 'arm64') {
			return isAlpine
				? { slug: 'server-alpine-arm64-web', folder: 'vscode-server-linux-arm64-web', archive: 'tar.gz' }
				: { slug: 'server-linux-arm64-web', folder: 'vscode-server-linux-arm64-web', archive: 'tar.gz' };
		}
		return isAlpine
			? { slug: 'server-linux-alpine-web', folder: 'vscode-server-linux-x64-web', archive: 'tar.gz' }
			: { slug: 'server-linux-x64-web', folder: 'vscode-server-linux-x64-web', archive: 'tar.gz' };
	}
	if (process.platform === 'darwin') {
		return process.arch === 'arm64'
			? { slug: 'server-darwin-arm64-web', folder: 'vscode-server-darwin-arm64-web', archive: 'tar.gz' }
			: { slug: 'server-darwin-x64-web', folder: 'vscode-server-darwin-x64-web', archive: 'tar.gz' };
	}
	return process.arch === 'arm64'
		? { slug: 'server-win32-arm64-web', folder: 'vscode-server-win32-arm64-web', archive: 'zip' }
		: { slug: 'server-win32-x64-web', folder: 'vscode-server-win32-x64-web', archive: 'zip' };
}
const SERVER_TARGET = resolveServerTarget();
const SERVER = path.resolve(cfg.server || path.join(HOME, 'server', SERVER_TARGET.folder));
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
const LAST_FOLDER_FILE = path.join(HOME, 'last-folder.json');
function normalizeFolderInput(raw) {
	let s = String(raw || '').trim();
	if (!s) { return ''; }
	if (s === '~') { s = os.homedir(); }
	else if (s.startsWith('~/') || s.startsWith('~\\')) { s = path.join(os.homedir(), s.slice(2)); }
	if (process.platform === 'win32') {
		s = s.replace(/^\/+([A-Za-z]:)/, '$1');
		return path.resolve(s);
	}
	s = s.replace(/\\/g, '/').replace(/^\/+/, '/');
	return path.resolve(s);
}
function toRemotePath(folder) {
	const norm = String(folder || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/^([A-Za-z]):/, (_, d) => d.toLowerCase() + ':');
	return '/' + norm;
}
const FOLDER_FIXED = normalizeFolderInput(cfg.folder || '');
if (FOLDER_FIXED && !fs.existsSync(FOLDER_FIXED)) {
	try { fs.mkdirSync(FOLDER_FIXED, { recursive: true }); } catch { }
}
function readLastFolder() {
	try {
		const j = JSON.parse(fs.readFileSync(LAST_FOLDER_FILE, 'utf8'));
		if (j && typeof j.folder === 'string' && (j.base || '') === FOLDER_FIXED) {
			const saved = normalizeFolderInput(j.folder);
			if (saved && fs.statSync(saved).isDirectory()) { return saved; }
		}
	} catch { }
	return '';
}
function persistLastFolder(folder) {
	try {
		const norm = normalizeFolderInput(folder);
		if (norm && fs.statSync(norm).isDirectory()) {
			fs.writeFileSync(LAST_FOLDER_FILE, JSON.stringify({ base: FOLDER_FIXED, folder: norm }) + '\n', { mode: 0o600 });
		}
	} catch { }
}
const folderDefault = () => readLastFolder() || (FOLDER_FIXED && fs.existsSync(FOLDER_FIXED) ? FOLDER_FIXED : '') || desktopFolder() || os.homedir();
const NO_SERVER = has('no-server');
let remoteState = NO_SERVER ? 'disabled' : 'installing';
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
		cur = { 'security.workspace.trust.enabled': false, 'workbench.colorTheme': 'Dark 2026', 'allde.bridge.persistentMode': false };
		try { cur = { ...cur, ...readJsonc(path.join(desk, 'settings.json')), 'security.workspace.trust.enabled': false, 'allde.bridge.persistentMode': false }; log('web settings seeded from the desktop user settings'); } catch { }
		for (const f of ['keybindings.json']) { try { if (!fs.existsSync(path.join(userDir, f))) { fs.copyFileSync(path.join(desk, f), path.join(userDir, f)); } } catch { } }
	} else { try { cur = readJsonc(file); } catch { log('web settings.json is not valid JSON; required web keys not enforced'); return; } }
	let changed = !fs.existsSync(file);
	if (!cur['workbench.colorTheme']) { cur['workbench.colorTheme'] = 'Dark 2026'; changed = true; }
	if (cur['security.workspace.trust.enabled'] !== false) { cur['security.workspace.trust.enabled'] = false; changed = true; }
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
const auth = createAuth({ home: HOME, token: cfg.token, tokenFile: TOKEN_FILE, alldeRoot: OC_ROOT, loopbackAutoLogin: cfg.loopbackAutoLogin !== false, log });
const desktop = createDesktop({ app: APP, alldeRoot: OC_ROOT, log });
process.on('exit', () => { try { desktop.close(); } catch { } });
const nls = createNls({ app: APP, alldeRoot: OC_ROOT, cacheDir: path.join(HOME, 'clp'), locale: cfg.locale, log });
// web-only customisation point (what the web hides): overlay/customize.json
// Standalone resident servers pass --full-features so MCP, Bridge, Theme Studio & all top-bar pages stay enabled.
const emptyCustomize = { commands: [], commandTitles: [], menus: [], statusbar: [], views: [], settings: [], sections: [], css: [], editors: [], webviews: {}, editorNames: {}, redirects: {}, renames: {}, hash: 'full-features' };
const customize = FULL_FEATURES
	? { load: () => emptyCustomize }
	: createCustomize({ file: path.join(SHIM, 'overlay', 'customize.json'), log });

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
	const requestedFolder = normalizeFolderInput(query.get('folder') || '');
	let folder = folderDefault();
	if (requestedFolder) {
		try {
			if (fs.statSync(requestedFolder).isDirectory()) {
				folder = requestedFolder;
				persistLastFolder(requestedFolder);
			}
		} catch { }
	}
	const wsId = crypto.createHash('md5').update(process.platform === 'win32' ? folder.toLowerCase() : folder).digest('hex');
	const remotePath = toRemotePath(folder);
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
		'disable-extension': ['github.copilot', 'github.copilot-chat'],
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
			remoteState,
			platform: process.platform, arch: process.arch, node: process.versions.node,
			commit: product.commit || '', serverCommit: sp.commit || '', serverToken: SERVER_TOKEN,
			webviewPort: WVPORT, sameOriginWebviews: !!proxied || SAME_ORIGIN_WEBVIEWS, hasLiteWeb: !!proxied, sigs: monitor.sigs(), folder,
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
		nlsCache = { v, body, id: md5(body).slice(0, 16), compressed: new Map() };
	}
	return nlsCache;
}
function nlsRef() { const n = nlsPayload(); return { language: n.v.language, messagesUrl: '/__shim/nls/' + n.id + '.json' }; }

// ---------- change monitor: desktop build, AllDe extension, overlay ----------
const OC_EXT = path.join(APP, 'extensions', 'allde');
const monitor = (() => {
	const st = (f) => { try { const s = fs.statSync(f); return s.size + ':' + Math.round(s.mtimeMs); } catch { return '-'; } };
	const extMain = () => { try { const p = readJsonCached(path.join(OC_EXT, 'package.json')); return path.join(OC_EXT, p.main || 'extension.js'); } catch { return ''; } };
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
if (process.platform === 'linux') {
	kbd = { ...kbd, layoutInfo: { model: 'pc105', group: 0, layout: 'us', variant: '', options: '', rules: 'evdev' } };
} else if (process.platform === 'darwin') {
	kbd = { ...kbd, layoutInfo: { id: 'com.apple.keylayout.US', lang: 'en' } };
}
let lastConfig = null;
const channels = createChannels({ home: HOME, userDataDir: USER_DATA, kbd, logFile: LOG_FILE, secrets, serverToken: SERVER_TOKEN, get windowConfig() { return lastConfig || (lastConfig = windowConfig(new URLSearchParams())); } });
process.on('exit', () => dumpStubs());
let lastStubs = '';
function dumpStubs() {
	const body = JSON.stringify(Object.fromEntries([...channels.stubbed.entries()].sort()), null, 1);
	if (body === lastStubs) { return; }
	try { fs.writeFileSync(path.join(HOME, 'stubbed-calls.json'), body); lastStubs = body; } catch { }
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
function acceptsEncoding(req, name) {
	return String(req.headers['accept-encoding'] || '').toLowerCase().split(',').some(entry => {
		const [enc, weight] = entry.trim().split(/\s*;\s*q\s*=\s*/);
		return enc === name && (weight === undefined || Number(weight) > 0);
	});
}
const acceptsGzip = req => acceptsEncoding(req, 'gzip');
const acceptsBr = req => acceptsEncoding(req, 'br');
const isCompressible = (ct) => /^(text\/|application\/json|image\/svg|application\/wasm)/.test(String(ct || ''));
const isLongCacheExt = (ext) => ext === '.ttf' || ext === '.woff' || ext === '.woff2' || ext === '.ico';
const shimCompCache = new Map();
const overlayCache = new Map();
// Bound each of the file and asar caches by bytes as well as entry count. A single
// source map or extension bundle must not crowd out the small assets used on every load.
const cacheSizes = new WeakMap();
function cacheSetBounded(map, key, val, max = 240) {
	const size = entry => (entry.out || entry).byteLength;
	if (size(val) > 4 * 1048576) { return; }
	let bytes = cacheSizes.get(map) || 0;
	if (map.has(key)) { bytes -= size(map.get(key)); map.delete(key); }
	map.set(key, val);
	bytes += size(val);
	while (map.size > max || bytes > 16 * 1048576) {
		const first = map.keys().next().value;
		bytes -= size(map.get(first)); map.delete(first);
	}
	cacheSizes.set(map, bytes);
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
	// Same URL on cold and warm loads. Do not advertise the previous bundle during a rebuild.
	let wbSig = s.build;
	try { wbSig = workbenchVersion(wbFile, fs.statSync(wbFile)); } catch { }
	return {
		workbenchJs: '/__app/out/vs/workbench/workbench.desktop.main.js?v=' + encodeURIComponent(wbSig),
		workbenchCss: '/__app/out/vs/workbench/workbench.desktop.main.css?v=' + encodeURIComponent(s.build),
		shimJs: '/__shim/shim.js?v=' + encodeURIComponent(s.shim),
		overlayCss: '/__overlay/web.css?v=' + encodeURIComponent(s.overlay),
		overlayJs: '/__overlay/web.js?v=' + encodeURIComponent(s.overlay)
	};
}
async function sendCompressedBuffer(req, res, status, buf, headers, cache) {
	const h = { ...headers };
	const ct = h['Content-Type'] || '';
	if (buf.length > 1024 && isCompressible(ct)) {
		h.Vary = 'Accept-Encoding';
		const enc = acceptsBr(req) ? 'br' : acceptsGzip(req) ? 'gzip' : '';
		if (enc) {
			let pending = cache?.get(enc);
			if (!pending) {
				pending = new Promise((resolve, reject) => {
					const done = (err, out) => err ? reject(err) : resolve(out);
					if (enc === 'br') { zlib.brotliCompress(buf, BR_TEXT_OPTS, done); }
					else { zlib.gzip(buf, { level: 7 }, done); }
				});
				cache?.set(enc, pending);
			}
			try { buf = await pending; h['Content-Encoding'] = enc; }
			catch { cache?.delete(enc); } // Raw payload remains usable on compressor failure.
		}
	}
	if (res.destroyed) { return; }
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
const WB_CSS = /^out\/vs\/workbench\/workbench\.desktop\.main\.css$/;
// Keep only the requested representation on disk. Large buffers are shared by concurrent requests,
// not retained for the lifetime of the server. A cache miss must not block login, IPC or heartbeats.
const WB_CACHE_DIR = path.join(HOME, 'cache', 'workbench');
const wbCompiler = path.join(SHIM, 'lib', 'workbench-bundle.cjs');
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const WB_PATCH_V = sha256(fs.readFileSync(wbCompiler));
const wbPending = new Map();
let wbQueue = Promise.resolve();
const md5 = (b) => crypto.createHash('md5').update(b).digest('hex');
// A different --app or a rolling update must never get an older bundle. Check
// the desktop file once per version, sharing the read across encoding variants.
let checkedSource;
let checkedCssSource;
const verifiedPrebuilt = new Map(); // key -> { file, size }
async function sourceDigest(file) {
	const hash = crypto.createHash('sha256');
	for await (const chunk of fs.createReadStream(file)) { hash.update(chunk); }
	return hash.digest('hex');
}
async function packagedWorkbenchFile(file, version, encoding) {
	if (!encoding || path.basename(file) !== 'workbench.desktop.main.js') { return null; }
	const ck = `js|${version}|${encoding}`;
	if (verifiedPrebuilt.has(ck)) { return verifiedPrebuilt.get(ck); }
	const dir = path.join(SHIM, 'prebuilt');
	try {
		const manifest = readJsonCached(path.join(dir, 'workbench.json'));
		if (manifest.compiler !== WB_PATCH_V || !manifest[encoding]) { return null; }
		if (checkedSource?.version !== version) { checkedSource = { version, digest: sourceDigest(file) }; }
		if (await checkedSource.digest !== manifest.source) { return null; }
		const pbFile = path.join(dir, 'workbench.js.' + encoding);
		const bytes = await fs.promises.readFile(pbFile);
		if (sha256(bytes) !== manifest[encoding]) { return null; }
		const entry = { file: pbFile, size: bytes.length };
		verifiedPrebuilt.set(ck, entry);
		return entry;
	} catch { return null; }
}
async function packagedWorkbenchCssFile(file, st, encoding) {
	if (!encoding) { return null; }
	const sig = `${st.size}:${st.mtimeMs}`;
	const ck = `css|${sig}|${encoding}`;
	if (verifiedPrebuilt.has(ck)) { return verifiedPrebuilt.get(ck); }
	const dir = path.join(SHIM, 'prebuilt');
	try {
		const manifest = readJsonCached(path.join(dir, 'workbench.json'));
		const expected = encoding === 'br' ? manifest.cssBr : manifest.cssGzip;
		if (!manifest.cssSource || !expected) { return null; }
		if (checkedCssSource?.sig !== sig) { checkedCssSource = { sig, digest: sourceDigest(file) }; }
		if (await checkedCssSource.digest !== manifest.cssSource) { return null; }
		const pbFile = path.join(dir, 'workbench.css.' + encoding);
		const bytes = await fs.promises.readFile(pbFile);
		if (sha256(bytes) !== expected) { return null; }
		const entry = { file: pbFile, size: bytes.length };
		verifiedPrebuilt.set(ck, entry);
		return entry;
	} catch { return null; }
}
function workbenchVersion(file, st) {
	return 'wb-' + md5([WB_PATCH_V, file, st.size, st.mtimeMs].join('|')).slice(0, 16);
}
function prepareWorkbench(file, version, encoding) {
	const name = path.basename(file, '.js');
	const target = path.join(WB_CACHE_DIR, `${name}-${version}.js${encoding ? '.' + encoding : ''}`);
	if (wbPending.has(target)) { return wbPending.get(target); }
	const job = fs.promises.readFile(target).catch(async () => {
		const build = wbQueue.then(() => new Promise((resolve, reject) => {
			const worker = new Worker(wbCompiler, {
				workerData: { file, encoding, name, version, target }
			});
			const timer = setTimeout(() => { void worker.terminate(); reject(new Error('bundle worker timeout')); }, 60000);
			worker.once('error', reject);
			worker.once('exit', code => { clearTimeout(timer); reject(new Error('bundle worker exited without payload: ' + code)); });
			worker.once('message', ({ bytes, warnings }) => {
				clearTimeout(timer);
				for (const warning of warnings) { log('workbench: ' + warning); }
				resolve(bytes);
			});
		}));
		wbQueue = build.then(() => {}, () => {});
		return build;
	}).finally(() => wbPending.delete(target));
	wbPending.set(target, job);
	return job;
}
function sendWorkbench(req, res, file) {
	fs.stat(file, async (err, st) => {
		if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
		const version = workbenchVersion(file, st);
		const enc = acceptsBr(req) ? 'br' : acceptsGzip(req) ? 'gzip' : '';
		const etag = `"${version}-${enc || 'raw'}"`;
		const cc = new URL(req.url, 'http://x').searchParams.get('v') === version ? 'private, max-age=31536000, immutable' : 'no-cache';
		const headers = { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': cc, ETag: etag, Vary: 'Accept-Encoding' };
		if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
		// Fast path: stream verified prebuilt gzip/br directly with zero per-request hashing or RAM copy
		const prebuilt = await packagedWorkbenchFile(file, version, enc);
		if (prebuilt) {
			if (res.destroyed) { return; }
			headers['Content-Encoding'] = enc;
			headers['Content-Length'] = prebuilt.size;
			res.writeHead(200, headers);
			if (req.method === 'HEAD') { return res.end(); }
			return fs.createReadStream(prebuilt.file).pipe(res);
		}
		let body;
		try { body = await prepareWorkbench(file, version, enc); }
		catch (e) { log('workbench load failed: ' + e.message); res.writeHead(503, { 'Cache-Control': 'no-store' }); return res.end('workbench unavailable'); }
		if (res.destroyed) { return; }
		if (enc) { headers['Content-Encoding'] = enc; }
		res.writeHead(200, { ...headers, 'Content-Length': body.length });
		res.end(req.method === 'HEAD' ? undefined : body);
	});
}
function sendWorkbenchCss(req, res, file) {
	fs.stat(file, async (err, st) => {
		if (err || !st.isFile()) { res.writeHead(404); return res.end('not found'); }
		const enc = acceptsBr(req) ? 'br' : acceptsGzip(req) ? 'gzip' : '';
		const prebuilt = await packagedWorkbenchCssFile(file, st, enc);
		if (!prebuilt) { return sendFile(req, res, file); }
		const etag = '"' + st.size.toString(36) + '-' + Math.round(st.mtimeMs).toString(36) + '-' + enc + '"';
		const cc = versionMatches(req, etag) ? 'private, max-age=31536000, immutable' : 'private, max-age=3600';
		const headers = { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': cc, ETag: etag, Vary: 'Accept-Encoding', 'Content-Encoding': enc, 'Content-Length': prebuilt.size };
		if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
		if (res.destroyed) { return; }
		res.writeHead(200, headers);
		if (req.method === 'HEAD') { return res.end(); }
		return fs.createReadStream(prebuilt.file).pipe(res);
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
	const normRel = path.posix.normalize(rel);
	if (WB_MAIN.test(normRel)) { return sendWorkbench(req, res, f); }
	if (WB_CSS.test(normRel)) { return sendWorkbenchCss(req, res, f); }
	sendFile(req, res, f, versionMatches(req, '') ? {} : { 'Cache-Control': 'private, max-age=3600' });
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
	const key = st.size + ':' + st.mtimeMs + ':' + cz.hash + ':httpwv9';
	const c = preIndex.get(remote);
	if (c && c.key === key) { return c.html; }
	let html = fs.readFileSync(file, 'utf8');
	const CHECK = "hostname.startsWith(parentOriginHash + '.'))";
	const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
	const sc = remote && scripts.find((x) => x[1].includes(CHECK));
	if (sc) {
		const hash = (t) => "'sha256-" + require('crypto').createHash('sha256').update(t, 'utf8').digest('base64') + "'";
		let body = sc[1].replace(CHECK, "hostname.startsWith(parentOriginHash + '.') || location.pathname.startsWith('/__webview/' + parentOriginHash + '/'))");
		// Plain-HTTP non-localhost fallback (when serving directly over VPS IP without HTTPS):
		// browsers disable navigator.serviceWorker and crypto.subtle outside secure contexts.
		// In same-origin /__webview/ mode, bypass SW/crypto.subtle and route vscode-resource URLs
		// through authenticated same-origin /__wv-res/<scheme>/<authority><path>.
		// Note: vscode.Uri.toString() encodes '+' in the host as '%2B', so match both '+' and '%2B'.
		if (SAME_ORIGIN_WEBVIEWS) {
			const rewriteHelperFn = function __ocRewriteVscodeRes(str, rba) {
				const s = String(str || '');
				if (!rba || !s.includes(rba)) return s;
				const orig = location.origin;
				const esc = String(rba).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
				const re = new RegExp('https://([a-z0-9-]+)(?:\\+|%2b)([^/\\s"\'<>)]*?)\\.' + esc + '(/[^\\s"\'<>)]*)', 'gi');
				return s.replace(re, (_, sch, auth, p) => orig + '/__wv-res/' + encodeURIComponent(sch) + '/' + encodeURIComponent(auth || '_') + p);
			}.toString();
			const innerRwFn = function __ocInstallWvResHook(rba) {
				const orig = location.origin;
				const esc = String(rba || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
				const re = new RegExp('https://([a-z0-9-]+)(?:\\+|%2b)([^/\\s"\'<>)]*?)\\.' + esc + '(/[^\\s"\'<>)]*)', 'gi');
				const rw = (v) => typeof v === 'string' && v.includes(rba)
					? v.replace(re, (_, s, a, p) => orig + '/__wv-res/' + encodeURIComponent(s) + '/' + encodeURIComponent(a || '_') + p)
					: v;
				const nf = window.fetch && window.fetch.bind(window);
				if (nf) {
					window.fetch = (i, o) => nf(typeof i === 'string' ? rw(i) : (i instanceof URL ? rw(i.href) : i), o);
				}
				const sa = Element.prototype.setAttribute;
				Element.prototype.setAttribute = function (n, v) {
					if (n === 'src' || n === 'href') { v = rw(v); }
					return sa.call(this, n, v);
				};
				for (const [C, p] of [[HTMLScriptElement, 'src'], [HTMLImageElement, 'src'], [HTMLLinkElement, 'href'], [HTMLSourceElement, 'src'], [HTMLMediaElement, 'src'], [HTMLIFrameElement, 'src']]) {
					const d = Object.getOwnPropertyDescriptor(C.prototype, p);
					if (d && d.set) {
						Object.defineProperty(C.prototype, p, { ...d, set(v) { d.set.call(this, rw(v)); } });
					}
				}
			}.toString();
			body = body.replace(
				"const disableServiceWorker = searchParams.has('disableServiceWorker');",
				() => "const disableServiceWorker = searchParams.has('disableServiceWorker') || !navigator.serviceWorker;"
			);
			body = body.replace(
				'if (!crypto.subtle) {',
				() => "if (!crypto.subtle) { if (location.origin === parentOrigin && location.pathname.startsWith('/__webview/')) { return start(parentOrigin); }"
			);
			body = body.replace(
				'const text = data.contents;',
				() => [
					'const __ocNoSw = !navigator.serviceWorker;',
					"const __ocRba = searchParams.get('vscode-resource-base-authority') || 'vscode-resource.vscode-cdn.net';",
					rewriteHelperFn,
					'const text = __ocNoSw ? __ocRewriteVscodeRes(data.contents, __ocRba) : data.contents;'
				].join('\n\t\t\t')
			);
			body = body.replace(
				'defaultScript.textContent = getVsCodeApiScript(options.allowMultipleAPIAcquire, data.state);',
				() => `defaultScript.textContent = getVsCodeApiScript(options.allowMultipleAPIAcquire, data.state); if (__ocNoSw) { defaultScript.textContent += '\\n;(' + ${JSON.stringify(innerRwFn)} + ')(' + JSON.stringify(__ocRba) + ');'; if (data.cspSource) { const m = /\\bnonce\\s*=\\s*["']([^"']+)["']/i.exec(text); if (m) { defaultScript.setAttribute('nonce', m[1]); } } }`
			);
			body = body.replace(
				"csp.setAttribute('content', newCsp);",
				() => "let __ocCsp = newCsp; if (__ocNoSw) { __ocCsp = __ocCsp.replace(/((?:default|script|style|img|font|connect|media|frame|child|worker)-src\\s+)(?!'none')/gi, '$1' + location.origin + ' '); } csp.setAttribute('content', __ocCsp);"
			);
		}
		if (html.includes(hash(sc[1]))) { html = html.replace(sc[0], () => sc[0].replace(sc[1], () => body)).replace(hash(sc[1]), () => hash(body)); }
	}
	const before = html;
	html = webviewIndex(html, cz.webviews);
	if (html === before && Object.keys(cz.webviews).length) { log('webview: customisation not applied to pre/index.html (script not recognised)'); }
	preIndex.set(remote, { key, html });
	return html;
}
function serveWebviewResource(req, res, rel) {
	const parts = String(rel || '').split('/');
	if (parts.length < 3) { res.writeHead(400); return res.end('bad resource'); }
	const rawPath = '/' + parts.slice(2).join('/');
	let dec = safeDecodeUri(rawPath);
	if (dec === null || dec.includes('\0')) { res.writeHead(400); return res.end('bad path'); }
	if (process.platform === 'win32' && /^\/[a-zA-Z]:/.test(dec)) { dec = dec.slice(1).replace(/\//g, '\\'); }
	let filePath = path.resolve(dec);
	try { filePath = fs.realpathSync(filePath); } catch { }
	const realOrAbs = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
	const allowedRoots = [
		APP,
		SERVER,
		path.join(HOME, 'extensions'),
		path.join(HOME, 'local-ext'),
		path.join(HOME, 'server-ext'),
		path.join(HOME, 'server'),
		path.join(HOME, 'server-data', 'data', 'User', 'globalStorage'),
		path.join(USER_DATA, 'User', 'globalStorage'),
		path.join(os.homedir(), '.allde', 'media'),
		path.join(os.homedir(), '.allde', 'images'),
		os.tmpdir(),
		folderDefault(),
		...(FOLDER_FIXED ? [FOLDER_FIXED] : []),
		...(lastConfig && lastConfig._shim && lastConfig._shim.folder ? [lastConfig._shim.folder] : [])
	].filter(Boolean).map(realOrAbs);
	const baseName = path.basename(filePath).toLowerCase();
	if (baseName === 'web.key' || baseName === 'secret.key' || baseName === 'host.json' || baseName === 'sessions.json' || baseName === 'web-shim.json' || baseName === 'server-token' || baseName === 'application.json') {
		res.writeHead(403); return res.end('forbidden');
	}
	if (!allowedRoots.some((r) => within(r, filePath))) {
		res.writeHead(403); return res.end('forbidden');
	}
	return sendFile(req, res, filePath, { 'Cross-Origin-Resource-Policy': 'cross-origin' });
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
	const safeMsg = String(msg || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AllDe · 常驻工作台</title>
<link rel="icon" href="/favicon.ico" type="image/x-icon">
<style>
:root{
  color-scheme:dark light;
  --bg:#191d27;
  --surface:#141720;
  --input-bg:#1e222e;
  --input-focus:#191d27;
  --fg:#e4e8ef;
  --fg-strong:#f2f5fa;
  --muted:#959eae;
  --faint:#6e7787;
  --line:rgba(255,255,255,.08);
  --line-hover:rgba(255,255,255,.16);
  --accent:#52b2dc;
  --btn-bg:#297aa0;
  --btn-hover:#318cb6;
  --ok:#73c991;
  --err:#f48771;
  --card-shadow:0 8px 28px rgba(0,0,0,.35);
  --tag-bg:rgba(255,255,255,.045);
  --font:"Segoe UI Variable Text","Segoe UI","HarmonyOS Sans SC","PingFang SC","Microsoft YaHei UI",system-ui,sans-serif;
  --mono:"Cascadia Code","Cascadia Mono",Consolas,"Courier New",monospace;
}
@media (prefers-color-scheme: light){
  :root{
    --bg:#e6ecf5;
    --surface:#ffffff;
    --input-bg:#f6f8fc;
    --input-focus:#ffffff;
    --fg:#191d24;
    --fg-strong:#11141a;
    --muted:#5e6675;
    --faint:#858d9d;
    --line:rgba(0,0,0,.09);
    --line-hover:rgba(0,0,0,.18);
    --accent:#0067c0;
    --btn-bg:#0067c0;
    --btn-hover:#005ba8;
    --ok:#2e8b57;
    --err:#c42b1c;
    --card-shadow:0 10px 30px rgba(15,28,52,.10);
    --tag-bg:rgba(0,0,0,.04);
  }
}
*,*::before,*::after{box-sizing:border-box}
html,body{height:100%;margin:0;background:var(--bg);color:var(--fg);font:13px/1.45 var(--font);-webkit-font-smoothing:antialiased}
body{display:flex;align-items:center;justify-content:center;padding:24px}
.shell{width:100%;max-width:380px}
.card{
  background:var(--surface);
  border:1px solid var(--line);
  border-radius:10px;
  box-shadow:var(--card-shadow);
  overflow:hidden;
}
.head{
  display:flex;align-items:center;justify-content:space-between;gap:10px;
  padding:16px 20px;
  border-bottom:1px solid var(--line);
}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.brand img{width:22px;height:22px;border-radius:5px;flex:none;display:block}
.brand-name{font-size:14px;font-weight:600;color:var(--fg-strong);letter-spacing:-.01em}
.brand-tag{
  font-size:11px;color:var(--muted);padding:1px 7px;border-radius:4px;
  background:var(--tag-bg);border:1px solid var(--line);
}
.host-pill{
  display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:165px;
  font:11.5px/1 var(--mono);color:var(--muted);
}
.dot{width:7px;height:7px;border-radius:50%;background:var(--ok);flex:none}
.host-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.body{padding:20px}
.label-row{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
.label-row label{font-size:12.5px;color:var(--fg-strong);font-weight:500}
.label-hint{font-size:11.5px;color:var(--muted)}
.input-wrap{
  display:flex;align-items:center;gap:2px;
  background:var(--input-bg);
  border:1px solid var(--line);
  border-radius:6px;
  padding:0 6px 0 10px;
  transition:border-color 140ms cubic-bezier(.2,0,0,1),background 140ms cubic-bezier(.2,0,0,1);
}
.input-wrap:hover{border-color:var(--line-hover)}
.input-wrap:focus-within{border-color:var(--accent);background:var(--input-focus)}
.ico{width:14px;height:14px;stroke:currentColor;stroke-width:1.3;fill:none;stroke-linecap:round;stroke-linejoin:round;flex:none}
.lock-ico{color:var(--muted);margin-right:6px}
input{
  flex:1;min-width:0;height:36px;border:0;outline:0;background:transparent;
  color:var(--fg-strong);font:13px var(--mono);
}
input::placeholder{color:var(--faint);font-family:var(--font)}
.tool-btn{
  border:0;background:transparent;color:var(--muted);cursor:pointer;
  height:26px;padding:0 7px;border-radius:4px;font:12px var(--font);
  display:inline-flex;align-items:center;justify-content:center;
  transition:background 120ms ease,color 120ms ease;
}
.tool-btn:hover{background:rgba(255,255,255,.07);color:var(--fg-strong)}
.msg{min-height:18px;margin:10px 0 12px;font-size:12px;color:var(--muted)}
.msg:empty{margin:6px 0 10px;min-height:4px}
.msg.is-err{color:var(--err)}
.msg.is-info{color:var(--accent)}
.submit-btn{
  width:100%;height:36px;border:0;border-radius:6px;cursor:pointer;
  background:var(--btn-bg);color:#fff;font:500 13px var(--font);
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  transition:background 140ms cubic-bezier(.2,0,0,1),opacity 140ms ease;
}
.submit-btn:hover:not(:disabled){background:var(--btn-hover)}
.submit-btn:disabled{opacity:.65;cursor:wait}
.spin{
  width:13px;height:13px;border-radius:50%;
  border:1.8px solid rgba(255,255,255,.32);border-top-color:#fff;
  animation:sp .7s linear infinite;display:none;
}
.submit-btn.loading .spin{display:inline-block}
@keyframes sp{to{transform:rotate(360deg)}}
.foot{
  display:flex;align-items:center;justify-content:space-between;gap:8px;
  padding:11px 20px;
  border-top:1px solid var(--line);
  background:rgba(255,255,255,.018);
  font-size:11.5px;color:var(--muted);
}
@media (max-width:420px){.head,.body,.foot{padding-left:16px;padding-right:16px}.host-pill{max-width:130px}}
</style>
</head>
<body>
<main class="shell">
  <form class="card" id="loginForm" method="post" action="/__login" autocomplete="on">
    <div class="head">
      <div class="brand">
        <img src="/favicon.ico" alt="AllDe" onerror="this.style.display='none'">
        <span class="brand-name">AllDe</span>
        <span class="brand-tag">常驻工作台</span>
      </div>
      <div class="host-pill" title="服务器在线">
        <span class="dot"></span>
        <span class="host-text" id="epHost"></span>
      </div>
    </div>

    <div class="body">
      <div class="label-row">
        <label for="pwInput">访问口令</label>
        <span class="label-hint">48 位私有口令</span>
      </div>
      <div class="input-wrap" id="inputWrap">
        <svg class="ico lock-ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
        <input id="pwInput" type="password" name="password" autocomplete="current-password" placeholder="粘贴访问口令或密码" autofocus required>
        <button class="tool-btn" id="pasteBtn" type="button" title="粘贴剪贴板口令">粘贴</button>
        <button class="tool-btn" id="eyeBtn" type="button" title="显示或隐藏口令" aria-label="显示或隐藏口令">
          <svg class="ico" viewBox="0 0 24 24"><path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.8"/></svg>
        </button>
      </div>

      <div class="msg${safeMsg ? ' is-err' : ''}" id="msgBox" role="alert">${safeMsg}</div>

      <button class="submit-btn" id="submitBtn" type="submit">
        <span class="spin" aria-hidden="true"></span>
        <span id="btnLabel">进入工作台</span>
      </button>
    </div>

    <div class="foot">
      <span>私有会话隔离</span>
      <span>服务器常驻 · 关机可访问</span>
    </div>
  </form>
</main>
<script>/* hark-webacl */
const form = document.getElementById('loginForm');
const pw = document.getElementById('pwInput');
const msg = document.getElementById('msgBox');
const btn = document.getElementById('submitBtn');
const btnLabel = document.getElementById('btnLabel');
const eyeBtn = document.getElementById('eyeBtn');
const pasteBtn = document.getElementById('pasteBtn');
document.getElementById('epHost').textContent = location.host || location.hostname;

function setMsg(text, kind) {
  msg.textContent = text || '';
  msg.className = 'msg' + (kind === 'err' ? ' is-err' : kind === 'info' ? ' is-info' : '');
}

eyeBtn.addEventListener('click', () => {
  const show = pw.type === 'password';
  pw.type = show ? 'text' : 'password';
  eyeBtn.style.color = show ? 'var(--accent)' : '';
  pw.focus();
});

pasteBtn.addEventListener('click', async () => {
  if (navigator.clipboard && navigator.clipboard.readText) {
    try {
      const txt = (await navigator.clipboard.readText()).trim();
      if (txt) {
        pw.value = txt;
        setMsg('已粘贴口令，正在验证…', 'info');
        form.requestSubmit ? form.requestSubmit() : btn.click();
        return;
      }
    } catch {}
  }
  pw.focus();
  setMsg('请直接按 Ctrl+V 粘贴口令', 'info');
});

form.addEventListener('submit', async e => {
  e.preventDefault();
  if (btn.disabled) return;
  const val = pw.value.trim();
  if (!val) { setMsg('请输入访问口令', 'err'); pw.focus(); return; }
  btn.disabled = true;
  btn.classList.add('loading');
  btnLabel.textContent = '正在验证…';
  setMsg('', '');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 20000);
  const init = {
    method: 'POST', credentials: 'same-origin', signal: controller.signal,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ password: val })
  };
  try {
    const result = await (await fetch('/__login', init)).json();
    if (result.ok) {
      btnLabel.textContent = '正在进入…';
      location.href = '/';
      return;
    }
    if (result.lite) {
      init.headers['X-OC-Web'] = '1';
      const lite = await fetch('/web/api/login', init);
      if (lite.ok) { location.href = '/web/?lite=1'; return; }
      setMsg('登录简化网页端失败。', 'err');
      return;
    }
    setMsg(result.error || '访问口令不正确，请核对后重试。', 'err');
    pw.select();
  } catch {
    setMsg(controller.signal.aborted ? '连接超时，请稍后重试。' : '无法连接到服务器，请检查网络或服务状态。', 'err');
  } finally {
    clearTimeout(timer);
    btn.disabled = false;
    btn.classList.remove('loading');
    if (btnLabel.textContent === '正在验证…') btnLabel.textContent = '进入工作台';
  }
});
</script>
</body>
</html>`;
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
	if (p === '/ready' && req.method === 'GET') {
		res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
		return res.end(READY_MARKER || 'allde-web-v1');
	}
	if (p === '/web' || p === '/web/') {
		res.writeHead(302, { Location: '/', 'Cache-Control': 'no-store' });
		return res.end();
	}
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
	if (p === '/favicon.ico') {
		const ico = [path.join(APP, 'resources', 'win32', 'code.ico'), path.join(APP, 'resources', 'linux', 'code.png')].find(f => fs.existsSync(f));
		if (!ico) { res.writeHead(204); return res.end(); }
		return sendFile(req, res, ico, { 'Cache-Control': 'no-cache' });
	}
	if (p === '/__logout') { auth.logout(req); res.writeHead(303, { Location: '/__login', 'Set-Cookie': `${auth.COOKIE}=; Path=/; Max-Age=0` }); return res.end(); }
	const tkn = u.searchParams.get('tkn');
	if (tkn && req.method === 'GET' && (p === '/' || p === '/index.html')) {
		if (auth.passwordOk(tkn, auth.tunnelOf ? auth.tunnelOf(req) : '')) {
			auth.login(req, res, tkn);
			u.searchParams.delete('tkn');
			res.writeHead(303, { Location: '/' + (u.searchParams.toString() ? '?' + u.searchParams : '') }); return res.end();
		}
	}
	// through the web remote proxy or same-origin single-port mode: /__webview/<id>/... serves static pre/ files
	// without a session (the service worker script request carries no cookie)
	const wm = p.startsWith('/__webview/') && (auth.isTrustedProxy(req) || SAME_ORIGIN_WEBVIEWS) && /^\/__webview\/[a-z0-9]+\/(.*)$/.exec(p);
	if (wm) { return serveWebview(req, res, wm[1], true); }
	// loopback sessions are only issued with the page itself, not for every cookie-less asset request
	if (!auth.check(req, p === '/' || p === '/index.html' ? res : null)) {
		if (p === '/' || p === '/index.html') { res.writeHead(303, { Location: '/__login' }); return res.end(); }
		// hark-web-r4-20261129: the page's reconnect logic tells "signed out" from "network down" by this header
		res.writeHead(401, { 'X-OC-Session': 'revoked', 'Cache-Control': 'no-store' }); return res.end('sign in at /__login');
	}
	if (p === '/__shim/session') { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); } // hark-web-r4-20261129: signed-in probe
	if (p === '/__shim/remote-status') {
		// Only reached after the same access checks as config.json. No process details or credentials.
		res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
		return res.end(JSON.stringify({ state: remoteState, commit: remoteState === 'ready' ? serverProduct().commit : undefined }));
	}
	if (p === '/' || p === '/index.html') {
		firstPageAt = Date.now();
		lastConfig = windowConfig(u.searchParams, auth.isTrustedProxy(req));
		const urls = (lastConfig._shim && lastConfig._shim.assetUrls) || assetUrls();
		const tplPath = path.join(SHIM, 'web', 'index.html');
		let tpl = '';
		try { tpl = fs.readFileSync(tplPath, 'utf8'); } catch { res.writeHead(500); return res.end('index.html missing'); }
		const nlsUrl = lastConfig.nls && lastConfig.nls.messagesUrl ? lastConfig.nls.messagesUrl : '';
		const preloads = [
			`<link rel="preload" href="${urls.shimJs}" as="script" fetchpriority="high">`,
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
		return sendCompressedBuffer(req, res, 200, n.body, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=31536000, immutable' }, n.compressed);
	}
	if (p === '/__shim/events') {
		res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
		res.write(`event: hello\ndata: ${JSON.stringify({ sigs: monitor.sigs() })}\n\n`);
		monitor.clients.add(res);
		res.once('close', () => monitor.clients.delete(res));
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
			if (res.destroyed) { return; }
			if (!auth.desktopPerms(req).canView) { res.writeHead(403, { 'Cache-Control': 'no-store' }); return res.end(); }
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
			if (res.destroyed) { return; }
			if (!auth.desktopPerms(req).canControl) { res.writeHead(403, { 'Cache-Control': 'no-store' }); return res.end(); }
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
	// Reuse the versioned overlay URLs. Their signature includes both files.
	// Only static floatball assets. No Electron preload, desktop credentials or /fb/api proxy.
	const ballFile = /^\/__overlay\/floatball\/(panel\.html|panel\.css|panel\.js|oc-model-picker\.js|ink-editor\.js|codicon\.ttf)$/.exec(p)?.[1];
	if (ballFile) {
		const file = ballFile === 'codicon.ttf' ? path.join(APP, 'out', 'media', ballFile) : path.join(APP, 'extensions', 'allde', 'media', 'floatball', ballFile);
		const type = { '.ttf': 'font/ttf', '.css': 'text/css', '.js': 'text/javascript', '.html': 'text/html' }[path.extname(file)];
		return fs.promises.readFile(file).then(bytes => sendCompressedBuffer(req, res, 200, bytes, {
			'Content-Type': type === 'font/ttf' ? type : type + '; charset=utf-8', 'Cache-Control': 'no-cache',
			'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
			'X-Frame-Options': 'SAMEORIGIN'
		})).catch(() => { if (!res.headersSent) res.writeHead(404); res.end(); });
	}
	if (p === '/__overlay/web.js' || p === '/__overlay/web.css') {
		const ext = path.extname(p);
		const sig = monitor.sigs().overlay;
		const cc = versionMatches(req, `"${sig}"`) ? 'private, max-age=31536000, immutable' : 'no-cache';
		const etag = `"overlay-${sig}${ext}"`;
		if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': cc }); return res.end(); }
		const ck = `${ext}|${sig}`;
		let entry = overlayCache.get(ck);
		if (!entry) {
			overlayCache.clear();
			const load = name => fs.promises.readFile(path.join(SHIM, 'overlay', name + ext));
			const inkScript = ext === '.js' && fs.promises.readFile(path.join(APP, 'extensions', 'allde', 'media', 'floatball', 'ink-editor.js'));
			entry = {
				bufPromise: Promise.all([load('web'), load('desktop-controls'), inkScript]).then(([page, controls, ink]) =>
					Buffer.concat(ext === '.js' ? [ink, Buffer.from('\n;\n'), controls, Buffer.from('\n;\n'), page] : [page, Buffer.from('\n'), controls])
				),
				compressed: new Map()
			};
			overlayCache.set(ck, entry);
		}
		return entry.bufPromise.then(buf => sendCompressedBuffer(req, res, 200, buf, { 'Content-Type': MIME[ext] + '; charset=utf-8', 'Cache-Control': cc, ETag: etag }, entry.compressed)).catch(() => { overlayCache.delete(ck); if (!res.headersSent) res.writeHead(500); res.end(); });
	}
	if (p.startsWith('/__overlay/')) { const f = path.join(SHIM, 'overlay', p.slice(11)); return within(path.join(SHIM, 'overlay'), f) ? sendFile(req, res, f) : (res.writeHead(403), res.end()); }
	if (p.startsWith('/__app/')) { return serveApp(req, res, p.slice(7)); }
	if (p.startsWith('/__wv-res/')) { return serveWebviewResource(req, res, p.slice(10)); }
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
let serverUp = Promise.resolve(false);
function watchServerUp(me) {
	const t0 = Date.now();
	const expected = serverProduct().commit || '';
	serverUp = new Promise((resolve) => {
		const probe = () => {
			if (child !== me || stopping) { return resolve(false); }
			// A listening TCP socket alone can be a leftover service. Wait for
			// this server's actual HTTP handler and the matching build instead.
			let settled = false;
			const finish = ok => {
				if (settled) { return; }
				settled = true;
				clearTimeout(timer);
				if (child !== me || stopping) { return resolve(false); }
				if (ok) {
					remoteState = 'ready';
					log(`vscode server ready after ${Date.now() - t0} ms`);
					return resolve(true);
				}
				if (Date.now() - t0 > 60000) { remoteState = 'failed'; log('VS Code server readiness timed out'); return resolve(false); }
				setTimeout(probe, Date.now() - t0 < 2000 ? 80 : 500);
			};
			const req = http.get({ host: '127.0.0.1', port: SPORT, path: '/version', agent: false }, res => {
				let body = '';
				res.setEncoding('utf8');
				res.on('data', chunk => { if (body.length < 128) { body += chunk; } });
				res.on('end', () => finish(res.statusCode === 200 && body.trim() === expected));
				res.on('error', () => finish(false));
			});
			const timer = setTimeout(() => { req.destroy(); finish(false); }, 2000);
			req.once('error', () => finish(false));
		};
		probe();
	});
}
const vscodeAgent = new http.Agent({ keepAlive: true, maxSockets: 64, keepAliveMsecs: 30000 });
function proxyHttp(req, res) {
	serverUp.then(ready => {
		if (res.destroyed) { return; }
		if (!ready || remoteState !== 'ready') { res.writeHead(503, { 'Cache-Control': 'no-store', 'Retry-After': '2' }); return res.end('remote service not ready'); }
		proxyHttpNow(req, res);
	});
}
function proxyHttpNow(req, res) {
	const pr = http.request({ host: '127.0.0.1', port: SPORT, agent: vscodeAgent, method: req.method, path: proxyPath(req.url), headers: proxyHeaders(req.rawHeaders) }, (r) => {
		r.on('error', () => res.destroy());
		res.writeHead(r.statusCode, r.headers); r.pipe(res);
	});
	res.once('close', () => { if (!res.writableFinished) { pr.destroy(); } });
	pr.on('error', (e) => { if (res.destroyed) { return; } if (res.headersSent) { return res.destroy(); } res.writeHead(502); res.end('vscode server unavailable: ' + e.message); });
	req.pipe(pr);
}
function proxyUpgrade(req, sock, head) {
	sock.pause();
	serverUp.then(ready => {
		if (sock.destroyed) { return; }
		if (!ready || remoteState !== 'ready') { return sock.destroy(); }
		proxyUpgradeNow(req, sock, head);
	});
}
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
// The official server creates a separate extension host, but every socket
// allowed into it has already passed full-account authentication. The desktop
// accepts a short lease only while at least one such connection is still live.
// No HTTP route, cookie, provider credential or login token is exported here.
const modelSockets = new Map();
const modelLeaseFile = path.join(HOME, 'full-model-access.json');
let modelEpoch = '';
function renewModelAccess() {
	try {
		const modes = new Set();
		for (const [sock, mode] of modelSockets) {
			const key = liveSockets.get(sock);
			if (sock.destroyed || !key || !auth.validKey(key)) { modelSockets.delete(sock); continue; }
			modes.add(mode);
		}
		if (!modes.size) {
			if (modelEpoch) fs.rmSync(modelLeaseFile, { force: true });
			modelEpoch = '';
			return;
		}
		modelEpoch ||= crypto.randomBytes(24).toString('hex');
		const data = JSON.stringify({ epoch: modelEpoch, modes: [...modes], expires: Date.now() + 15000 });
		const proof = crypto.createHmac('sha256', cfg.token).update('allde:full-models:1:' + data).digest('hex');
		const tmp = modelLeaseFile + '.' + process.pid + '.tmp';
		fs.writeFileSync(tmp, JSON.stringify({ data, proof }), { mode: 0o600 });
		fs.renameSync(tmp, modelLeaseFile);
	} catch { /* a failed renewal expires closed */ }
}
setInterval(renewModelAccess, 5000).unref();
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
	if (sessKey && u.pathname === '/__ipc') {
		// Bridge intentionally omits the tunnel header for trusted local clients.
		// Use the same classification as sign-in, including the validated tunnel list.
		const mode = auth.isDirectLoopback(req) || !auth.isTrustedProxy(req) ? 'direct' : auth.tunnelOf(req);
		if (mode) {
			modelSockets.set(sock, mode);
			sock.once('close', () => { modelSockets.delete(sock); renewModelAccess(); });
			renewModelAccess();
		}
	}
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
let child = null, stopping = false, restarts = [], activeManifest = '';
function patchServerForAllDe(serverDir, ocExtDir) {
	// 1. Neutralize proprietary vsda so Code-OSS web client handshake succeeds cleanly
	for (const rel of [['node_modules', 'vsda'], ['node_modules.asar.unpacked', 'vsda']]) {
		const t = path.join(serverDir, ...rel);
		if (!fs.existsSync(t)) { continue; }
		const b = t + '.oss-disabled';
		try {
			if (fs.existsSync(b)) { fs.rmSync(t, { recursive: true, force: true }); }
			else { fs.renameSync(t, b); }
		} catch { }
	}
	// 2. Whitelist allde.allde proposed APIs inside server product.json
	try {
		const pf = path.join(serverDir, 'product.json');
		if (!fs.existsSync(pf)) { return; }
		const prod = JSON.parse(fs.readFileSync(pf, 'utf8'));
		let desired = ['defaultChatParticipant', 'chatParticipantAdditions', 'chatParticipantPrivate', 'chatReferenceBinaryData', 'chatPromptFiles', 'chatProvider', 'languageModelThinkingPart', 'browser'];
		try {
			const pkg = JSON.parse(fs.readFileSync(path.join(ocExtDir, 'package.json'), 'utf8'));
			if (Array.isArray(pkg.enabledApiProposals) && pkg.enabledApiProposals.length) { desired = pkg.enabledApiProposals; }
		} catch { }
		const map = prod.extensionEnabledApiProposals && typeof prod.extensionEnabledApiProposals === 'object' ? { ...prod.extensionEnabledApiProposals } : {};
		const prev = Array.isArray(map['allde.allde']) ? map['allde.allde'] : [];
		const merged = [...new Set([...prev, ...desired])];
		if (merged.length !== prev.length || merged.some((v, i) => prev[i] !== v)) {
			map['allde.allde'] = merged;
			prod.extensionEnabledApiProposals = map;
			fs.writeFileSync(pf, JSON.stringify(prod, null, 2) + '\n');
		}
	} catch (e) { log('patch server product.json warning: ' + e.message); }
}

async function ensureServer() {
	if (fs.existsSync(path.join(SERVER, 'out', 'server-main.js'))) {
		patchServerForAllDe(SERVER, OC_EXT);
		return true;
	}
	// Reuse existing Cloud Server's downloaded vscode-server on Linux if present (instant zero-download boot!)
	if (!cfg.server && process.platform === 'linux') {
		const sharedServer = path.join('/opt/allde-cloud/data/server', SERVER_TARGET.folder);
		if (fs.existsSync(path.join(sharedServer, 'out', 'server-main.js'))) {
			fs.mkdirSync(path.dirname(SERVER), { recursive: true });
			try {
				fs.cpSync(sharedServer, SERVER, { recursive: true });
				patchServerForAllDe(SERVER, OC_EXT);
				log('reused pre-installed VS Code server from ' + sharedServer);
				return true;
			} catch (e) { log('reuse shared VS Code server skipped: ' + e.message); }
		}
	}
	if (cfg.server || !cfg.autoDownloadServer) { log('VS Code server not found at ' + SERVER); return false; }
	const urls = [
		`https://update.code.visualstudio.com/commit:${cfg.serverCommit}/${SERVER_TARGET.slug}/stable`,
		`https://vscode.cdn.azure.cn/stable/${cfg.serverCommit}/${SERVER_TARGET.folder}.${SERVER_TARGET.archive}`
	];
	const dir = path.dirname(SERVER);
	fs.mkdirSync(dir, { recursive: true });
	const ext = SERVER_TARGET.archive === 'zip' ? '.zip' : '.tar.gz';
	const archive = path.join(dir, 'download-' + cfg.serverCommit.slice(0, 8) + ext);
	let lastErr = null;
	for (const url of urls) {
		log('downloading the official VS Code server (' + cfg.serverCommit.slice(0, 8) + ') from ' + url);
		const signal = AbortSignal.timeout(180000);
		try {
			const r = await fetch(url, { redirect: 'follow', signal });
			if (!r.ok || !r.body) { throw new Error('server download failed: HTTP ' + r.status); }
			await pipeline(r.body, fs.createWriteStream(archive), { signal });
			if (SERVER_TARGET.archive === 'tar.gz') {
				const extractTmp = path.join(dir, 'extract-' + process.pid);
				fs.rmSync(extractTmp, { recursive: true, force: true });
				fs.mkdirSync(extractTmp, { recursive: true });
				await new Promise((resolve, reject) => cp.execFile('tar', ['-xzf', archive, '-C', extractTmp], { windowsHide: true, timeout: 60000 }, err => err ? reject(err) : resolve()));
				const inner = fs.readdirSync(extractTmp).map(n => path.join(extractTmp, n)).find(p => fs.existsSync(path.join(p, 'out', 'server-main.js')));
				if (!inner) { throw new Error('extracted archive missing out/server-main.js'); }
				fs.rmSync(SERVER, { recursive: true, force: true });
				fs.renameSync(inner, SERVER);
				fs.rmSync(extractTmp, { recursive: true, force: true });
			} else {
				await new Promise((resolve, reject) => cp.execFile('tar', ['-xf', archive, '-C', dir], { windowsHide: true, timeout: 45000 }, err => err ? reject(err) : resolve()));
			}
			lastErr = null;
			break;
		} catch (e) {
			lastErr = e;
			log('server download attempt failed: ' + e.message);
		} finally {
			fs.rmSync(archive, { force: true });
		}
	}
	if (lastErr) { throw lastErr; }
	patchServerForAllDe(SERVER, OC_EXT);
	const sp = serverProduct();
	log(`VS Code server ${sp.version} (${String(sp.commit).slice(0, 8)}) installed in ${SERVER}`);
	return fs.existsSync(path.join(SERVER, 'out', 'server-main.js'));
}
function startServer() {
	if (stopping || NO_SERVER) { return; }
	remoteState = 'starting';
	try { launchServer(); }
	catch (e) { remoteState = 'failed'; log('VS Code server unavailable: ' + e.message); }
}
function launchServer() {
	const extDir = path.join(HOME, 'server-ext');
	const app = readAllDe(OC_EXT);
	let languagePack;
	try { languagePack = nls.packDir(); } catch (e) { log('language pack lookup failed: ' + e.message); }
	prepareExtensionProfile(extDir, app, languagePack, fileUri, log);
	activeManifest = JSON.stringify(app.manifest);
	const sp = serverProduct();
	let appVersion = '';
	try { appVersion = readJson(path.join(APP, 'product.json')).version; } catch { }
	if (appVersion && sp.version && appVersion !== sp.version) { log(`WARNING: VS Code server ${sp.version} does not match the desktop base ${appVersion}; set "serverCommit" in ${CFG_FILE} to the official ${appVersion} commit and delete ${SERVER}`); }
	const prof = path.join(HOME, 'profile');
	const env = { ...process.env };
	for (const k of Object.keys(env)) { if (/^(VSCODE_|ELECTRON_RUN_AS_NODE)/.test(k)) { delete env[k]; } }
	// same isolation as allde/Start-Isolated.cmd
	// Only this authenticated full-workbench server launches the model client.
	// No provider, credential or session token goes into windowConfig or the environment.
	env.ALLDE_FULL_WEB_MODEL_HOME = HOME;
	if (process.platform === 'win32') {
		env.ALLDE_SHARED_LOCALAPPDATA = env.ALLDE_SHARED_LOCALAPPDATA || env.LOCALAPPDATA || '';
		env.ALLDE_AUTOMATION_HOME = env.ALLDE_AUTOMATION_HOME || path.join(env.ALLDE_SHARED_LOCALAPPDATA, 'AllDe', 'shared-automation');
		env.USERPROFILE = path.join(prof, 'home'); env.HOME = env.USERPROFILE;
		env.APPDATA = path.join(prof, 'roaming'); env.LOCALAPPDATA = path.join(prof, 'local');
		for (const d of [env.USERPROFILE, env.APPDATA, env.LOCALAPPDATA]) { fs.mkdirSync(d, { recursive: true }); }
	} else {
		env.ALLDE_AUTOMATION_HOME = env.ALLDE_AUTOMATION_HOME || path.join(HOME, 'automation');
		fs.mkdirSync(env.ALLDE_AUTOMATION_HOME, { recursive: true });
	}
	const nodeExe = [path.join(SERVER, 'node.exe'), path.join(SERVER, 'node'), process.execPath].find(p => fs.existsSync(p));
	const args = [path.join(SERVER, 'out', 'server-main.js'), '--host', '127.0.0.1', '--port', String(SPORT),
		'--connection-token-file', SERVER_TOKEN_FILE, '--accept-server-license-terms', '--telemetry-level', 'off',
		'--server-data-dir', path.join(HOME, 'server-data'), '--extensions-dir', extDir,
		'--reconnection-grace-time', String(GRACE_SECONDS)];
	const out = fs.openSync(path.join(HOME, 'vscode-server.log'), 'a');
	try { child = cp.spawn(nodeExe, args, { env, stdio: ['ignore', out, out], windowsHide: true }); }
	finally { fs.closeSync(out); }
	child.once('error', e => { log('VS Code server error: ' + e.message); });
	if (!child.pid) { child = null; remoteState = 'failed'; return; }
	fs.writeFileSync(path.join(HOME, 'vscode-server.pid'), String(child.pid));
	log(`vscode server ${sp.version || '?'} pid ${child.pid} on 127.0.0.1:${SPORT} (reconnection grace ${GRACE_SECONDS}s)`);
	const me = child;
	watchServerUp(me);
	child.on('exit', (c) => {
		log('vscode server exited ' + c);
		if (child !== me || stopping) { return; }
		child = null;
		const t = Date.now(); restarts = restarts.filter(x => t - x < 120000); restarts.push(t);
		if (restarts.length > 4) { remoteState = 'failed'; log('VS Code server keeps exiting; not restarting it again (see vscode-server.log)'); return; }
		remoteState = 'starting';
		setTimeout(() => { if (!child && !stopping) { startServer(); } }, 2000);
	});
}
function restartServer(reason) {
	if (!child) { return; }
	remoteState = 'starting';
	log('restarting the VS Code server: ' + reason);
	const old = child; child = null;
	old.once('exit', () => setTimeout(startServer, 300));
	if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(old.pid)], { stdio: 'ignore', windowsHide: true }); } else { old.kill(); }
}
function onExtensionChanged() {
	// Local builds often keep the same version. Rescan changed contributions, but
	// let page reloads pick up code-only updates without interrupting other tabs.
	if (!child) { return; }
	try {
		if (JSON.stringify(readAllDe(OC_EXT).manifest) !== activeManifest) { restartServer('AllDe extension manifest changed'); }
	} catch (e) { log('extension update not ready: ' + e.message); }
}
function stop() { stopping = true; try { if (child) { if (process.platform === 'win32') { cp.spawnSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore', windowsHide: true }); } else { child.kill(); } } } catch { } dumpStubs(); try { fs.rmSync(PID_FILE, { force: true }); } catch { } process.exit(0); }
process.on('SIGINT', stop); process.on('SIGTERM', stop); process.on('SIGHUP', stop);

// ---------- start ----------
function isOurServer(pid) {
	try { process.kill(pid, 0); } catch { return false; }
	if (process.platform === 'linux') {
		try {
			const cl = fs.readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8').replace(/\0/g, ' ');
			return cl.includes('server-main.js') && cl.includes(HOME);
		} catch { return false; }
	}
	if (process.platform !== 'win32') { return true; }
	try {
		const cl = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
		return cl.includes('server-main.js') && cl.toLowerCase().includes(HOME.toLowerCase());
	} catch { return false; }
}
// hark-webfix: a pid file left by a killed server (e.g. the updater closing it) can name a pid the OS has since
// given to another process; that must not block the start ("already running", exit 3) forever.
function isShimProcess(pid) {
	if (process.platform === 'linux') {
		try {
			const cl = fs.readFileSync(`/proc/${Number(pid)}/cmdline`, 'utf8').replace(/\0/g, ' ');
			return /server\.cjs/i.test(cl);
		} catch { return false; }
	}
	try {
		const cl = cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
		return /server.cjs/i.test(cl);
	} catch { return true; }
}
function alreadyRunning() {
	try { const pid = Number(fs.readFileSync(PID_FILE, 'utf8')); if (pid && pid !== process.pid) { process.kill(pid, 0); if ((process.platform === 'win32' || process.platform === 'linux') && !isShimProcess(pid)) { return 0; } return pid; } } catch { }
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
	const mk = (h) => tls ? https.createServer(tls, h) : http.createServer(h);
	const main = mk(handle);
	// Keep browser HTTP/1.1 connections warm across login -> assets -> WS on high-latency WAN links
	main.keepAliveTimeout = 65000;
	main.headersTimeout = 70000;
	main.on('upgrade', onUpgrade);
	const wv = SAME_ORIGIN_WEBVIEWS ? null : mk(handleWebviewPort);
	main.on('error', (e) => { console.error('cannot listen on ' + cfg.host + ':' + PORT + ': ' + e.message); stop(); });
	if (wv) { wv.on('error', (e) => log('webview port ' + WVPORT + ' unavailable (' + e.message + '); webviews only work through localhost')); }
	main.listen(PORT, cfg.host, () => {
		fs.writeFileSync(PID_FILE, String(process.pid));
		// Pre-warm NLS table and prebuilt workbench verification so the first browser load has ~0ms server TTFB
		setImmediate(() => {
			try {
				const n = nlsPayload();
				for (const enc of ['gzip', 'br']) {
					if (!n.compressed.has(enc)) {
						n.compressed.set(enc, new Promise((resolve, reject) => {
							const done = (e, out) => e ? reject(e) : resolve(out);
							if (enc === 'br') { zlib.brotliCompress(n.body, BR_TEXT_OPTS, done); } else { zlib.gzip(n.body, { level: 7 }, done); }
						}));
					}
				}
				const wbJs = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.js');
				const wbCss = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.css');
				try { const st = fs.statSync(wbJs); const v = workbenchVersion(wbJs, st); void packagedWorkbenchFile(wbJs, v, 'gzip'); void packagedWorkbenchFile(wbJs, v, 'br'); } catch { }
				try { const st = fs.statSync(wbCss); void packagedWorkbenchCssFile(wbCss, st, 'gzip'); void packagedWorkbenchCssFile(wbCss, st, 'br'); } catch { }
			} catch { }
		});
		// Serve the signed-in shell and begin transferring assets while the official
		// server is being prepared. The workbench handshake still waits for readiness.
		if (!NO_SERVER) {
			void ensureServer().then(found => {
				if (!found) { remoteState = 'failed'; return; }
				startServer();
			}).catch(e => { remoteState = 'failed'; log('VS Code server unavailable: ' + e.message); });
		}
		const proto = tls ? 'https' : 'http';
		const shown = cfg.host === '127.0.0.1' || cfg.host === '::1' ? 'localhost' : cfg.host === '0.0.0.0' || cfg.host === '::' ? os.hostname() : cfg.host;
		log(`AllDe web on ${proto}://${shown}:${PORT}/  (bound ${cfg.host}; app=${APP}; home=${HOME})`);
		if (has('open')) { openBrowser(pageUrl()); }
		if (!isLoopbackBind(cfg.host)) { log(`sign in with the access token (node "${__filename}" --print-token) or the desktop web-remote password; or open ${proto}://${shown}:${PORT}/?tkn=<token>`); }
	});
	if (wv) { wv.listen(WVPORT, cfg.host); }
})();

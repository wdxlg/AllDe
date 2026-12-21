// AllDe web-shim: emulation of the Electron main / shared process channels that the
// desktop workbench (workbench.desktop.main.js) talks to. Real implementations where the
// node side can do the job (local file system, storage, keyboard layout), stubs elsewhere.
// Every call that falls through to a stub is recorded so the gaps stay visible.
'use strict';
const { WatchSet } = require('./lib/watch.cjs');

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const net = require('net');

const FT = { Unknown: 0, File: 1, Directory: 2, SymbolicLink: 64 };

function createChannels(ctx) {
	// ctx: { home, userDataDir, kbd, logFile, windowConfig, secrets, serverToken }
	const stubbed = new Map(); // "channel.method" -> count
	const note = (c, m) => { const k = c + '.' + m; stubbed.set(k, (stubbed.get(k) || 0) + 1); };

	// ---------- helpers ----------
	function uriToPath(u) {
		if (!u) { throw new Error('missing uri'); }
		if (typeof u === 'string') { return u; }
		let p = u.path || '';
		try { p = decodeURIComponent(p); } catch { }
		if (u.authority && u.scheme === 'file') { return '\\\\' + u.authority + p.replace(/\//g, '\\'); }
		if (process.platform === 'win32') {
			if (/^\/[a-zA-Z]:/.test(p)) { p = p.slice(1); }
			p = p.replace(/\//g, '\\');
			if (/^[a-zA-Z]:$/.test(p)) { p += '\\'; }
		}
		return p;
	}
	function fsError(e) {
		const map = { ENOENT: 'EntryNotFound', ENOTDIR: 'EntryNotADirectory', EISDIR: 'EntryIsADirectory', EEXIST: 'EntryExists', EPERM: 'NoPermissions', EACCES: 'NoPermissions', EBUSY: 'Unavailable' };
		const code = map[e && e.code] || 'Unknown';
		const err = new Error(e && e.message || String(e));
		err.name = code + ' (FileSystemError)';
		err.code = code;
		return err;
	}
	async function statOf(p) {
		let lst = await fsp.lstat(p);
		let type = FT.Unknown;
		if (lst.isSymbolicLink()) {
			try { const st = await fsp.stat(p); type = FT.SymbolicLink | (st.isDirectory() ? FT.Directory : FT.File); lst = st; }
			catch { type = FT.SymbolicLink; }
		} else {
			type = lst.isDirectory() ? FT.Directory : lst.isFile() ? FT.File : FT.Unknown;
		}
		return { type, ctime: Math.round(lst.birthtimeMs || lst.ctimeMs), mtime: Math.round(lst.mtimeMs), size: lst.size };
	}
	const fds = new Map();
	let fdSeq = 1;

	// ---------- storage (JSON files per scope) ----------
	const storageDir = path.join(ctx.userDataDir, 'web-shim-storage');
	fs.mkdirSync(storageDir, { recursive: true });
	const stores = new Map();
	function scopeKey(arg) {
		if (arg && arg.workspace && arg.workspace.id) { return 'ws-' + arg.workspace.id; }
		if (arg && arg.profile && arg.profile.id && !arg.profile.isDefault) { return 'profile-' + arg.profile.id; }
		return 'application';
	}
	function store(arg) {
		const k = scopeKey(arg).replace(/[^a-zA-Z0-9_.-]/g, '_');
		if (!stores.has(k)) {
			const file = path.join(storageDir, k + '.json');
			let data = {};
			try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { }
			const s = { file, data, timer: null };
			s.save = () => { clearTimeout(s.timer); s.timer = setTimeout(() => fs.writeFile(file, JSON.stringify(s.data), () => { }), 300); };
			stores.set(k, s);
		}
		return stores.get(k);
	}

	// ---------- logger ----------
	function log(line) { try { fs.appendFileSync(ctx.logFile, new Date().toISOString() + ' ' + line + '\n'); } catch { } }

	// ---------- channel handlers: (method, arg, listener?) ----------
	const H = {};

	H.localFilesystem = async (m, a) => {
		try {
			switch (m) {
				case 'stat': return await statOf(uriToPath(a[0]));
				case 'realpath': return await fsp.realpath(uriToPath(a[0]));
				case 'readdir': {
					const dir = uriToPath(a[0]);
					const ents = await fsp.readdir(dir, { withFileTypes: true });
					return ents.map(e => [e.name, e.isSymbolicLink() ? FT.SymbolicLink : e.isDirectory() ? FT.Directory : e.isFile() ? FT.File : FT.Unknown]);
				}
				case 'readFile': return await fsp.readFile(uriToPath(a[0]));
				case 'writeFile': {
					const p = uriToPath(a[0]); const o = a[2] || {};
					if (!o.create || !o.overwrite) {
						const exists = fs.existsSync(p);
						if (exists && !o.overwrite) { throw Object.assign(new Error('exists'), { code: 'EEXIST' }); }
						if (!exists && !o.create) { throw Object.assign(new Error('not found'), { code: 'ENOENT' }); }
					}
					if (o.append) { await fsp.appendFile(p, a[1]); } else { await fsp.writeFile(p, a[1]); }
					return;
				}
				case 'open': {
					const p = uriToPath(a[0]);
					const fd = await fsp.open(p, a[1] && a[1].create ? (a[1].append ? 'a' : 'w') : 'r');
					const id = fdSeq++; fds.set(id, fd); return id;
				}
				case 'close': { const fd = fds.get(a[0]); fds.delete(a[0]); if (fd) { await fd.close(); } return; }
				case 'read': {
					const fd = fds.get(a[0]); const buf = Buffer.alloc(a[2]);
					if (!fd) { throw Object.assign(new Error('bad file descriptor'), { code: 'ENOENT' }); }
					const { bytesRead } = await fd.read(buf, 0, a[2], a[1]);
					return [buf.subarray(0, bytesRead), bytesRead];
				}
				case 'write': {
					const fd = fds.get(a[0]);
					if (!fd) { throw Object.assign(new Error('bad file descriptor'), { code: 'ENOENT' }); }
					const { bytesWritten } = await fd.write(a[2], a[3], a[4], a[1]);
					return bytesWritten;
				}
				case 'mkdir': await fsp.mkdir(uriToPath(a[0])); return;
				case 'delete': await fsp.rm(uriToPath(a[0]), { recursive: !!(a[1] && a[1].recursive), force: false }); return;
				case 'rename': {
					const from = uriToPath(a[0]); const to = uriToPath(a[1]);
					if (!(a[2] && a[2].overwrite) && fs.existsSync(to)) { throw Object.assign(new Error('exists'), { code: 'EEXIST' }); }
					await fsp.rename(from, to); return;
				}
				case 'copy':
				case 'cloneFile': await fsp.cp(uriToPath(a[0]), uriToPath(a[1]), { recursive: true, force: m === 'cloneFile' || !!(a[2] && a[2].overwrite) }); return;
				case 'watch': { // [sessionId, req, resource, opts]
					const [sid, req, res, o] = a;
					const ws = fcw(sid);
					ws.reqs.set(req, { path: uriToPath(res), recursive: !!(o && o.recursive), excludes: (o && o.excludes) || [], correlationId: o && o.correlationId });
					ws.set.set([...ws.reqs.values()]);
					return;
				}
				case 'unwatch': {
					const ws = fileChangeWatchers.get(a[0]);
					if (ws) { ws.reqs.delete(a[1]); ws.set.set([...ws.reqs.values()]); }
					return;
				}
			}
		} catch (e) { throw fsError(e); }
		note('localFilesystem', m);
	};
	H.localFilesystem.listen = (m, a, emit) => {
		if (m === 'readFileStream') {
			let p; try { p = uriToPath(a[0]); } catch (e) { emit(errObj(fsError(e))); return; }
			const o = a[1] || {};
			const opts = {};
			if (typeof o.position === 'number') { opts.start = o.position; }
			if (typeof o.length === 'number') { opts.end = (opts.start || 0) + o.length - 1; }
			const s = fs.createReadStream(p, opts);
			s.on('data', d => emit(d));
			s.on('error', e => { emit(errObj(fsError(e))); emit('end'); });
			s.on('end', () => emit('end'));
			return () => s.destroy();
		}
		if (m === 'fileChange') {
			const sid = Array.isArray(a) ? a[0] : a;
			const ws = fcw(sid);
			ws.emit = emit;
			ws.set.emit = emit;
			return () => { if (ws.emit === emit) { ws.disposed = true; ws.set.dispose(); fileChangeWatchers.delete(sid); } };
		}
		note('localFilesystem', 'event:' + m);
	};
	const fileChangeWatchers = new Map(); // DiskFileSystemProviderClient sessionId -> watches
	const fcw = (sid) => { let w = fileChangeWatchers.get(sid); if (!w || w.disposed) { w = { reqs: new Map(), set: new WatchSet(() => { }), emit: null, disposed: false }; fileChangeWatchers.set(sid, w); } return w; };

	H.storage = async (m, a) => {
		switch (m) {
			case 'getItems': return Object.entries(store(a).data);
			case 'updateItems': {
				const s = store(a);
				for (const [k, v] of (a.insert || [])) { s.data[k] = v; }
				for (const k of (a.delete || [])) { delete s.data[k]; }
				s.save(); return;
			}
			case 'isUsed': return false;
			case 'optimize': case 'close': return;
		}
		note('storage', m);
	};

	H.keyboardLayout = async (m) => {
		if (m === 'getKeyboardLayoutData') { return { keyboardLayoutInfo: ctx.kbd.layoutInfo, keyboardMapping: ctx.kbd.mapping }; }
		note('keyboardLayout', m);
	};

	H.logger = async (m, a) => {
		if (m === 'log' && Array.isArray(a)) {
			const [file, messages] = a;
			for (const [level, msg] of (messages || [])) { if (level >= 4) { log('[renderer-log ' + (file && file.path ? path.basename(file.path) : '') + '] ' + String(msg).slice(0, 2000)); } }
			return;
		}
		if (m === 'consoleLog') { return; }
		return; // createLogger / setLogLevel / registerLogger ...: accepted silently
	};

	H.sign = async (m, a) => {
		// No vsda here: see 'sign'.
		switch (m) {
			// ProxyChannel services receive their arguments as an array
			case 'createNewMessage': return { id: String(Date.now()), data: Array.isArray(a) ? a[0] : a };
			case 'validate': return true;
			// The server runs with a connection token; it accepts the token as the signed handshake data.
			case 'sign': return ctx.serverToken || (Array.isArray(a) ? a[0] : a);
		}
		note('sign', m);
	};

	const wc = () => ctx.windowConfig;
	H.nativeHost = async (m, a) => {
		switch (m) {
			case 'getWindows': return [{ id: 1, workspace: wc().workspace, title: 'AllDe', dirty: false }];
			case 'getWindowCount': return 1;
			case 'getActiveWindowId': return 1;
			case 'getActiveWindowPosition': return { x: 0, y: 0, width: 1600, height: 1000 };
			case 'getNativeWindowHandle': return undefined;
			case 'isFullScreen': case 'isMaximized': case 'isWindowAlwaysOnTop': case 'isAdmin':
			case 'isRunningUnderARM64Translation': case 'hasWSLFeatureInstalled': case 'isOnBatteryPower':
			case 'hasClipboard': return false;
			case 'getOSProperties': return { type: os.type(), release: os.release(), arch: os.arch(), platform: process.platform, cpus: os.cpus() };
			case 'getOSStatistics': return { totalmem: os.totalmem(), freemem: os.freemem(), loadavg: os.loadavg() };
			case 'getOSVirtualMachineHint': return 0;
			case 'getOSColorScheme': return { dark: true, highContrast: false };
			case 'getProcessId': return process.pid;
			case 'getSystemIdleState': return 'active';
			case 'getSystemIdleTime': return 0;
			case 'getCurrentThermalState': return 'nominal';
			case 'readClipboardText': case 'readClipboardFindText': return '';
			case 'readClipboardBuffer': return Buffer.alloc(0);
			case 'readImage': return Buffer.alloc(0);
			case 'resolveProxy': case 'lookupKerberosAuthorization': return undefined;
			case 'loadCertificates': return [];
			case 'exists': try { return fs.existsSync(a[1]); } catch { return false; }
			case 'findFreePort': return await freePort();
			case 'showMessageBox': note('nativeHost', m); return { response: (a[1] && a[1].cancelId) || 0, checkboxChecked: false };
			case 'showOpenDialog': case 'showSaveDialog': note('nativeHost', m); return { canceled: true, filePaths: [] };
			case 'getCursorScreenPoint': return { point: { x: 0, y: 0 }, display: { x: 0, y: 0, width: 1920, height: 1080 } };
			case 'getScreenshot': return undefined;
			case 'killProcess': return;
			case 'syncSystemWideKeybindings': return { failed: [] };
		}
		note('nativeHost', m); // window management, menus, focus, title ...: no-op in a browser tab
		return undefined;
	};

	H.workspaces = async (m) => {
		switch (m) {
			case 'getRecentlyOpened': return { workspaces: [], files: [] };
			case 'getDirtyWorkspaces': return [];
		}
		note('workspaces', m);
	};
	H.update = async (m) => { if (m === '_getInitialState') { return { type: 'disabled', reason: 0 }; } note('update', m); };
	H.userDataProfiles = async (m) => { note('userDataProfiles', m); };
	H.extensionHostStarter = async (m) => {
		switch (m) {
			case 'createExtensionHost': return { id: '1' };
			case 'start': return { pid: 0 };
			case 'enableInspectPort': return false;
			case 'getInspectPort': return undefined;
			case 'kill': case 'waitForExit': return;
		}
		note('extensionHostStarter', m);
	};
	H.utilityProcessWorker = async (m) => {
		if (m === 'createWorker') { return new Promise(() => { }); } // resolves on worker exit = never
		note('utilityProcessWorker', m);
	};
	H.encryption = async (m, a) => {
		switch (m) {
			// AES-256-GCM with a DPAPI-protected machine-local key (lib/secrets.cjs)
			case 'encrypt': return ctx.secrets.encrypt(Array.isArray(a) ? a[0] : a);
			case 'decrypt': return ctx.secrets.decrypt(Array.isArray(a) ? a[0] : a);
			case 'isEncryptionAvailable': return true;
			case 'getKeyStorageProvider': return ctx.secrets.provider() === 'dpapi' ? 'dpapi' : 'basic_text';
		}
		note('encryption', m);
	};
	H.policy = async (m) => { if (m === 'updatePolicyDefinitions') { return {}; } note('policy', m); };
	H.nativeManagedSettings = async (m) => { note('nativeManagedSettings', m); return undefined; };
	H.fileManagedSettings = async (m) => { note('fileManagedSettings', m); return undefined; };

	// shared process channels
	H.extensions = async (m) => {
		switch (m) {
			case 'getInstalled': return [];
			case 'getExtensionsControlManifest': return { malicious: [], deprecated: {}, search: [] };
			case 'getTargetPlatform': return process.platform === 'win32'
				? (process.arch === 'arm64' ? 'win32-arm64' : 'win32-x64')
				: process.platform === 'darwin'
					? (process.arch === 'arm64' ? 'darwin-arm64' : 'darwin-x64')
					: (process.arch === 'arm64' ? 'linux-arm64' : 'linux-x64');
		}
		note('extensions', m);
	};
	H.checksum = async (m, a) => {
		if (m === 'checksum') {
			// same digest as the desktop ChecksumService: sha256, base64 without padding
			const p = uriToPath(Array.isArray(a) ? a[0] : a);
			const h = require('crypto').createHash('sha256').update(await fsp.readFile(p)).digest('base64').replace(/=+$/, '');
			return h;
		}
		note('checksum', m);
	};
	H.externalTerminal = async (m) => {
		if (m === 'getDefaultTerminalForPlatforms') { return { windows: process.env.ComSpec || 'cmd.exe', linux: 'xterm', osx: 'Terminal.app' }; }
		note('externalTerminal', m);
	};
	H.userDataSync = async (m) => { if (m === '_getInitialData') { return ['idle', [], undefined]; } note('userDataSync', m); };
	H.userDataSyncAccount = async (m) => { note('userDataSyncAccount', m); return undefined; };
	H.tunnelHost = async (m) => { if (m === 'getStatus') { return { active: false }; } note('tunnelHost', m); };
	H.browserView = async (m) => { if (m === 'getBrowserViews') { return []; } note('browserView', m); };
	H.mcpManagement = async (m) => { if (m === 'getInstalled') { return []; } note('mcpManagement', m); };
	H.extensionTipsService = async (m) => { if (/^get/.test(m)) { return []; } note('extensionTipsService', m); };
	H.extensionGalleryManifest = async (m) => { note('extensionGalleryManifest', m); return null; };
	H.mcpGalleryManifest = async (m) => { note('mcpGalleryManifest', m); return null; };
	// universal file watcher (utility process `watcher` channel): one WatchSet per connection
	H.watcher = async (m, a, conn) => {
		if (conn && !conn.watcher) { conn.watcher = new WatchSet(() => { }); }
		const w = conn && conn.watcher;
		switch (m) {
			case 'watch': if (w) { w.set(Array.isArray(a) && Array.isArray(a[0]) ? a[0] : a); } return;
			case 'stop': if (w) { w.set([]); } return;
			case 'setVerboseLogging': return;
		}
		note('watcher', m);
	};
	H.watcher.listen = (m, a, emit, conn) => {
		if (m === 'onDidChangeFile' && conn) {
			conn.watcher = conn.watcher || new WatchSet(emit);
			conn.watcher.emit = emit;
			return () => { if (conn.watcher) { conn.watcher.dispose(); conn.watcher = null; } };
		}
		return undefined; // onDidLogMessage / onDidError: nothing to report
	};
	H.localPty = H.ptyHost = async (m) => {
		switch (m) {
			case 'getProfiles': case 'listProcesses': case 'getLatency': case 'getRevivedPtyNewId': case 'getPerformanceMarks': return [];
			case 'getDefaultSystemShell': return process.platform === 'win32' ? (process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe') : (process.env.SHELL || '/bin/bash');
			case 'getEnvironment': return {};
			case 'getShellEnvironment': return {};
		}
		note('ptyHost', m);
	};

	function errObj(e) { return { message: e.message, name: e.name, stack: e.stack, code: e.code }; }

	function freePort() {
		return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); s.on('error', () => res(0)); });
	}

	async function call(channel, method, arg, conn) {
		const h = H[channel];
		if (!h) { note(channel, method); return undefined; }
		return h(method, arg, conn);
	}
	function listen(channel, event, arg, emit, conn) {
		const h = H[channel];
		if (h && h.listen) { return h.listen(event, arg, emit, conn); }
		return undefined; // events that never fire
	}
	return { call, listen, stubbed, log };
}

module.exports = { createChannels };

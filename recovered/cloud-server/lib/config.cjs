'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const OFFICIAL_SERVER_COMMIT = 'a44adf7f53e00964ab890f9f8758a334f1fc15bc'; // VS Code 1.136.1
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

function parseArgs(argv) {
	const flags = new Set();
	const opts = Object.create(null);
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (!a.startsWith('--')) continue;
		const eq = a.indexOf('=');
		if (eq > 0) {
			opts[a.slice(2, eq)] = a.slice(eq + 1);
		} else {
			const k = a.slice(2);
			const next = argv[i + 1];
			if (next !== undefined && !next.startsWith('--')) {
				opts[k] = next;
				i++;
			} else {
				flags.add(k);
			}
		}
	}
	return { flags, opts };
}

function readJsonSafe(file, fallback = {}) {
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

function generateToken() {
	return 'occ_' + crypto.randomBytes(27).toString('base64url');
}

function generateServerToken() {
	const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
	const bytes = crypto.randomBytes(20);
	let out = '';
	for (let i = 0; i < 20; i++) out += abc[bytes[i] % abc.length];
	return out;
}

function safeEqual(a, b) {
	const ba = Buffer.from(String(a || ''), 'utf8');
	const bb = Buffer.from(String(b || ''), 'utf8');
	if (!ba.length || ba.length !== bb.length) return false;
	return crypto.timingSafeEqual(ba, bb);
}

function loadConfig(argv = process.argv.slice(2), env = process.env) {
	const { flags, opts } = parseArgs(argv);
	const baseDir = path.resolve(__dirname, '..');
	const defaultHome = env.ALLDE_CLOUD_HOME
		? path.resolve(env.ALLDE_CLOUD_HOME)
		: path.join(os.homedir(), '.allde-cloud-server');
	const home = path.resolve(opts.home || defaultHome);
	fs.mkdirSync(home, { recursive: true });

	const cfgFile = path.join(home, 'cloud-server.json');
	const existing = readJsonSafe(cfgFile, {});
	const defaults = {
		host: '0.0.0.0',
		port: 8760,
		token: '',
		projectsRoot: path.join(home, 'projects'),
		vscodeServerDir: '',
		vscodeServerCommit: OFFICIAL_SERVER_COMMIT,
		autoDownloadServer: true,
		disableVscodeServer: false,
		testStationEnabled: true,
		testStationToken: '',
		maxFileBytes: 25 * 1024 * 1024,
		ignoreDirs: DEFAULT_IGNORE_DIRS,
		https: { cert: '', key: '', pfx: '', passphrase: '' }
	};

	const cfg = {
		...defaults,
		...existing,
		https: { ...defaults.https, ...(existing.https || {}) }
	};

	let dirty = !fs.existsSync(cfgFile);
	if (!cfg.token || flags.has('rotate-token')) {
		cfg.token = env.ALLDE_CLOUD_TOKEN || generateToken();
		dirty = true;
	}
	if (!/^[a-f0-9]{24}$/.test(String(cfg.testStationToken || ''))) {
		cfg.testStationToken = crypto.randomBytes(12).toString('hex');
		dirty = true;
	}
	if (env.ALLDE_CLOUD_HOST) cfg.host = env.ALLDE_CLOUD_HOST;
	if (env.ALLDE_CLOUD_PORT !== undefined && env.ALLDE_CLOUD_PORT !== '') {
		const ep = Number(env.ALLDE_CLOUD_PORT);
		if (Number.isFinite(ep)) cfg.port = ep;
	}
	if (env.ALLDE_CLOUD_PROJECTS) cfg.projectsRoot = path.resolve(env.ALLDE_CLOUD_PROJECTS);
	if (env.ALLDE_CLOUD_TOKEN && !existing.token) cfg.token = env.ALLDE_CLOUD_TOKEN;
	if (env.ALLDE_CLOUD_HTTPS_CERT) cfg.https.cert = env.ALLDE_CLOUD_HTTPS_CERT;
	if (env.ALLDE_CLOUD_HTTPS_KEY) cfg.https.key = env.ALLDE_CLOUD_HTTPS_KEY;
	if (env.ALLDE_CLOUD_VSCODE_SERVER) cfg.vscodeServerDir = env.ALLDE_CLOUD_VSCODE_SERVER;
	if (env.ALLDE_CLOUD_DISABLE_VSCODE === '1') cfg.disableVscodeServer = true;
	if (env.ALLDE_CLOUD_TEST_STATION === '0' || env.ALLDE_CLOUD_TEST_STATION === 'false') cfg.testStationEnabled = false;
	if (env.ALLDE_CLOUD_TEST_STATION_TOKEN && /^[a-f0-9]{24}$/.test(env.ALLDE_CLOUD_TEST_STATION_TOKEN)) {
		cfg.testStationToken = env.ALLDE_CLOUD_TEST_STATION_TOKEN;
		dirty = true;
	}

	if (opts.host) cfg.host = opts.host;
	if (opts.port !== undefined) {
		const op = Number(opts.port);
		if (Number.isFinite(op)) cfg.port = op;
	}
	if (opts.projects) cfg.projectsRoot = path.resolve(opts.projects);
	if (opts.token) { cfg.token = opts.token; dirty = true; }
	if (opts.server) cfg.vscodeServerDir = path.resolve(opts.server);
	if (opts.commit) cfg.vscodeServerCommit = opts.commit;
	if (opts['https-cert']) cfg.https.cert = opts['https-cert'];
	if (opts['https-key']) cfg.https.key = opts['https-key'];
	if (opts['https-pfx']) cfg.https.pfx = opts['https-pfx'];
	if (opts['https-passphrase']) cfg.https.passphrase = opts['https-passphrase'];
	if (flags.has('no-vscode-server')) cfg.disableVscodeServer = true;
	if (flags.has('no-auto-download')) cfg.autoDownloadServer = false;
	if (flags.has('no-test-station')) cfg.testStationEnabled = false;
	if (opts['test-station-token'] && /^[a-f0-9]{24}$/.test(opts['test-station-token'])) {
		cfg.testStationToken = opts['test-station-token'];
		dirty = true;
	}

	const parsedPort = Number(cfg.port);
	cfg.port = Number.isFinite(parsedPort) ? Math.max(0, Math.min(65535, Math.trunc(parsedPort))) : 8760;
	cfg.projectsRoot = path.resolve(cfg.projectsRoot);
	fs.mkdirSync(cfg.projectsRoot, { recursive: true });

	if (dirty) {
		writeJsonAtomic(cfgFile, cfg, 0o600);
	}

	const serverTokenFile = path.join(home, 'vscode-server-token');
	let serverToken = '';
	try { serverToken = fs.readFileSync(serverTokenFile, 'utf8').trim(); } catch { }
	if (!/^[A-Za-z0-9]{20}$/.test(serverToken)) {
		serverToken = generateServerToken();
		fs.writeFileSync(serverTokenFile, serverToken, { mode: 0o600 });
	}

	return {
		baseDir,
		home,
		cfgFile,
		cfg,
		flags,
		opts,
		serverToken,
		serverTokenFile,
		pidFile: path.join(home, 'cloud-server.pid'),
		logFile: path.join(home, 'cloud-server.log')
	};
}

function createAuthGuard(token) {
	const failures = new Map(); // ip -> { count, resetAt }
	const WINDOW_MS = 10 * 60 * 1000;
	const MAX_FAILS = 30;

	function clientIp(req) {
		const raw = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : 'unknown';
		return String(raw).replace(/^::ffff:/, '');
	}

	function extractToken(req, urlObj) {
		const auth = String(req.headers.authorization || '');
		const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
		if (m) return m[1].trim();
		const hdr = req.headers['x-oc-cloud-token'];
		if (typeof hdr === 'string' && hdr.trim()) return hdr.trim();
		if (urlObj) {
			const q = urlObj.searchParams.get('token') || urlObj.searchParams.get('tkn');
			if (q) return q.trim();
		}
		return '';
	}

	function check(req, urlObj) {
		const ip = clientIp(req);
		const now = Date.now();
		const rec = failures.get(ip);
		if (rec && rec.resetAt > now && rec.count >= MAX_FAILS) {
			return { ok: false, status: 429, error: 'Too many failed authentication attempts; retry later.' };
		}
		const supplied = extractToken(req, urlObj);
		if (supplied && safeEqual(supplied, token)) {
			if (rec) failures.delete(ip);
			return { ok: true };
		}
		if (!rec || rec.resetAt <= now) {
			failures.set(ip, { count: 1, resetAt: now + WINDOW_MS });
		} else {
			rec.count++;
		}
		return { ok: false, status: 401, error: 'Unauthorized: invalid or missing Bearer token.' };
	}

	return { check, extractToken };
}

module.exports = {
	OFFICIAL_SERVER_COMMIT,
	DEFAULT_IGNORE_DIRS,
	parseArgs,
	readJsonSafe,
	writeJsonAtomic,
	generateToken,
	generateServerToken,
	safeEqual,
	loadConfig,
	createAuthGuard
};

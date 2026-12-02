// OpenCode web-shim: access control.
// - Sign-in with the access token from <home>/web-shim.json, or with the desktop OpenCode "web remote"
//   access password (read-only from opencode/data/user-data/User/globalStorage/state.vscdb), so the
//   phone web UI and this page share one password.
// - `?tkn=<token>` in a page URL signs in too (VS Code server style), then redirects without it.
// - Direct loopback requests (no proxy headers, Host = localhost / 127.0.0.1 / ::1) are signed in
//   automatically unless loopbackAutoLogin is false. Everything that arrives through another interface
//   or a reverse proxy must sign in.
// - The OpenCode web remote (bridge HTTP server, /web/ + tunnel) may proxy this page on its own origin. It
//   proves itself with header x-oc-proxy = access token over loopback; such requests are never treated as
//   direct loopback (they carry x-forwarded-for) and the client address for rate limiting is its x-oc-client-ip.
// Sessions: random 256-bit ids in an HttpOnly SameSite=Strict cookie; only their SHA-256 is kept on
// disk (<home>/sessions.json) so a restart does not sign phones out.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const COOKIE = 'oc_shim_sid';
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;
const IDLE_MS = 7 * 24 * 3600 * 1000;
const norm = (v) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
function safeEqual(a, b) { const x = Buffer.from(sha(String(a))), y = Buffer.from(sha(String(b))); return crypto.timingSafeEqual(x, y); }
function parseCookies(h) { const o = {}; for (const p of String(h || '').split(';')) { const i = p.indexOf('='); if (i > 0) { const k = p.slice(0, i).trim(), v = p.slice(i + 1).trim(); try { o[k] = decodeURIComponent(v); } catch { o[k] = v; } } } return o; }
const LOOP_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
function hostName(h) { h = String(h || '').toLowerCase(); if (h.startsWith('[')) { return h.slice(0, h.indexOf(']') + 1); } return h.split(':')[0]; }
function isLoopbackAddr(a) { a = String(a || ''); return a === '::1' || a.startsWith('127.') || a.startsWith('::ffff:127.'); }

function createAuth({ home, token, opencodeRoot, loopbackAutoLogin, log }) {
	const file = path.join(home, 'sessions.json');
	let sessions = new Map();
	try { for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')))) { sessions.set(k, v); } } catch { }
	let saveT = null;
	const save = () => { clearTimeout(saveT); saveT = setTimeout(() => { try { fs.writeFileSync(file, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 }); } catch { } }, 500); };
	const failures = new Map(); // tunnel|ip -> [times]
	// hark-r5-web-20261129: failed sign-in records are bounded — entries expire after the 10-minute window and the map keeps at
	// most FAIL_KEYS keys (oldest dropped first), so a flood of attempts from many addresses cannot grow memory without limit.
	const FAIL_KEYS = 2000, FAIL_WINDOW = 10 * 60000;
	function pruneFailures(t = Date.now()) { for (const [k, l] of failures) { const keep = l.filter((x) => t - x < FAIL_WINDOW); if (keep.length) { failures.set(k, keep); } else { failures.delete(k); } } }
	function noteFailure(k) { const t = Date.now(); const l = (failures.get(k) || []).filter((x) => t - x < FAIL_WINDOW); l.push(t); failures.delete(k); failures.set(k, l.slice(-16)); if (failures.size > FAIL_KEYS) { pruneFailures(t); while (failures.size > FAIL_KEYS) { failures.delete(failures.keys().next().value); } } }

	let sqlite;
	// hark-web-per-tunnel-20261128: requests proxied by the desktop web remote say which tunnel they came through
	// (x-oc-tunnel, trusted only together with x-oc-proxy); password, accounts and sessions are kept per tunnel.
	const { resolveDataRoot } = require('./data-root.cjs');
	const dataRootOf = () => resolveDataRoot(opencodeRoot);
	const TUNNELS = new Set(['cloudflare', 'cloudflare-named', 'ngrok', 'tailscale']);
	// hark-web-r3-20261129: a direct (not proxied) request uses the access password / accounts of the tunnel the desktop web
	// remote is currently set to (written by the extension to data/web-remote-tunnel.json), never the legacy global password.
	let dtCache = null;
	function directTunnel() {
		const t = Date.now(); if (dtCache && t - dtCache.at < 3000) { return dtCache.v; }
		let v = 'cloudflare';
		try { const j = JSON.parse(fs.readFileSync(path.join(dataRootOf(), 'web-remote-tunnel.json'), 'utf8')); if (j && TUNNELS.has(j.mode)) { v = j.mode; } } catch { }
		dtCache = { at: t, v }; return v;
	}
	const pwTunnel = (t) => t || directTunnel();
	function tunnelOf(req) { if (!req || !isTrustedProxy(req) || isTrustedLocalProxy(req)) { return ''; } const t = String(req.headers['x-oc-tunnel'] || ''); return TUNNELS.has(t) ? t : ''; }
	// hark-web-r4-20261129: { ok, v } — ok=false means the password could not be read (database locked / corrupt, no sqlite):
	// that is not the same as "no password", and signed-in password sessions are then treated as invalid (fail closed).
	function desktopPasswordRead(tunnel) {
		const db0 = path.join(dataRootOf(), 'user-data', 'User', 'globalStorage', 'state.vscdb');
		if (!fs.existsSync(db0)) { return { ok: true, v: '' }; }
		if (sqlite === undefined) { const w = process.emitWarning; process.emitWarning = () => { }; try { sqlite = require('node:sqlite'); } catch { sqlite = null; } finally { process.emitWarning = w; } }
		if (!sqlite) { return { ok: false, v: '' }; }
		for (let attempt = 0; attempt < 3; attempt++) { // the desktop may be writing the database at this moment (SQLITE_BUSY): retry briefly
			let db;
			try {
				db = new sqlite.DatabaseSync(db0, { readOnly: true });
				const row = db.prepare('SELECT value FROM ItemTable WHERE key = ?').get('opencode.opencode');
				const v = row && JSON.parse(String(row.value));
				const t = pwTunnel(tunnel);
				return { ok: true, v: norm(v && v['opencode.webRemote.password.' + t] || '') };
			} catch { if (attempt < 2) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40 * (attempt + 1)); } catch { } } } finally { try { db && db.close(); } catch { } }
		}
		return { ok: false, v: '' };
	}
	function desktopPassword(tunnel) { return desktopPasswordRead(tunnel).v; }
	// hark-webacl: extra access accounts (<opencode>/data/web-access.json, managed in the desktop web remote settings).
	// Only an enabled account with the "full" permission gets the full web; others are told to use the lite web.
	const accCache = new Map();
	function accounts(tunnel) {
		// hark-web-r3-20261129: per-tunnel accounts file; until the extension has created it, the legacy shared file is what it will be copied from
		let f = path.join(dataRootOf(), 'web-access.' + pwTunnel(tunnel) + '.json');
		let st = null; try { st = fs.statSync(f); } catch { }
		if (!st) { f = path.join(dataRootOf(), 'web-access.json'); try { st = fs.statSync(f); } catch { } }
		if (!st) { return []; }
		let c = accCache.get(f);
		if (!c || c.mt !== st.mtimeMs) { c = { mt: st.mtimeMs, data: null }; try { c.data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { } accCache.set(f, c); }
		return c.data && Array.isArray(c.data.accounts) ? c.data.accounts.filter((a) => a && typeof a.id === 'string' && a.enabled !== false) : [];
	}
	function accountByPassword(given, tunnel) { const g = norm(given); if (!g) { return null; } return accounts(tunnel).find((a) => norm(a.password) && safeEqual(g, norm(a.password))) || null; }
	const isFull = (a) => !!a && Array.isArray(a.perms) && a.perms.includes('full');
	// hark-web-desktop: per-tunnel view/control desktop switches written by desktop web-remote.mjs to data/web-desktop-perms.json
	let dpCache = null;
	function tunnelDesktopPerms(tunnel) {
		const f = path.join(dataRootOf(), 'web-desktop-perms.json');
		let st = null; try { st = fs.statSync(f); } catch { }
		if (!st) { return { allowView: true, allowControl: true }; }
		if (!dpCache || dpCache.mt !== st.mtimeMs) {
			let data = null;
			try { data = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { }
			dpCache = { mt: st.mtimeMs, data };
		}
		const t = pwTunnel(tunnel);
		const entry = dpCache.data && dpCache.data.tunnels && dpCache.data.tunnels[t];
		if (!entry || typeof entry !== 'object') { return { allowView: true, allowControl: true }; }
		return { allowView: entry.allowView !== false, allowControl: entry.allowControl !== false };
	}
	function desktopPerms(req) {
		// 本机直连（含经本机 Bridge 可信代理转发的本机直连）固定为完整权限，不受远程隧道开关或子账号限制
		if (loopbackAutoLogin && isDirectLoopback(req)) { return { canView: true, canControl: true }; }
		const s = sessionOf(req);
		if (!s) { return { canView: false, canControl: false }; }
		const t = s.tunnel || tunnelOf(req);
		const globalP = tunnelDesktopPerms(t);
		let canView = globalP.allowView;
		let canControl = globalP.allowControl;
		if (s.acct) {
			const a = accounts(t).find((x) => x.id === s.acct);
			const ps = a && Array.isArray(a.perms) ? a.perms : [];
			const hasFull = ps.includes('full');
			canView = canView && (hasFull || ps.includes('desktop.view'));
			canControl = canControl && (hasFull || ps.includes('desktop.control'));
		}
		return { canView, canControl };
	}
	// hark-web-tunnel-fix-20261129: a session signed in with a tunnel's access password ends when that tunnel's password changes
	// (the desktop "regenerate password" button). pwh = hash of the password it signed in with; old sessions without pwh are kept.
	const pwCache = new Map();
	function currentPw(tunnel) { tunnel = pwTunnel(tunnel); const t = Date.now(), c = pwCache.get(tunnel); if (c && t - c.at < 3000) { return c.r; } const r = desktopPasswordRead(tunnel); pwCache.set(tunnel, { at: t, r }); return r; }
	// hark-web-r3-20261129: a password session from before pwh existed cannot be checked against the tunnel's password, so it is
	// no longer accepted (sign in once more); loopback and account sessions are checked by their own rules.
	// hark-web-r4-20261129: true = still valid, false = ended (password changed or removed), null = cannot tell right now (password
	// unreadable). hark-r5-web-20261129: null no longer ends or refuses an existing session — a momentary read failure (database
	// busy / being rewritten) used to send every open desktop web page of that tunnel to the sign-in page. Only a definite change
	// or removal ends a session; while the password cannot be read, NEW sign-ins are refused (503) instead.
	function passwordStillOk(s) { if (s.kind === 'loopback' || s.kind === 'account') { return true; } if (!s.pwh) { return false; } if (s.pwh === 'token') { return true; } const d = currentPw(s.tunnel || ''); if (!d.ok) { return null; } return !!d.v && sha(d.v) === s.pwh; }
	function accountOk(s) { if (!s.acct) { return true; } const a = accounts(s.tunnel || '').find((x) => x.id === s.acct); return !!a && isFull(a) && (Number(a.pv) || 0) === (Number(s.apv) || 0); }
	function passwordOk(given, tunnel) {
		const g = norm(given);
		if (!g) { return false; }
		if (safeEqual(g, norm(token))) { return true; }
		const d = desktopPassword(tunnel || '');
		return !!d && safeEqual(g, d);
	}
	function isTrustedProxy(req) {
		const v = req.headers['x-oc-proxy'];
		return !!v && typeof v === 'string' && isLoopbackAddr(req.socket.remoteAddress) && safeEqual(v, token);
	}
	function clientIp(req) {
		if (isTrustedProxy(req)) { const x = String(req.headers['x-oc-client-ip'] || '').trim(); if (x) { return x; } }
		return req.socket.remoteAddress;
	}
	const PROXY_HEADERS = ['x-forwarded-for', 'forwarded', 'x-real-ip', 'x-forwarded-host', 'x-forwarded-proto', 'tailscale-user-login', 'tailscale-funnel-request', 'cf-connecting-ip', 'cf-ray', 'ngrok-trace-id', 'x-ngrok-trace-id', 'true-client-ip', 'via'];
	function hasProxyHeaders(req) {
		const h = req && req.headers || {};
		for (const k of PROXY_HEADERS) { if (h[k]) { return true; } }
		return false;
	}
	function isTrustedLocalProxy(req) {
		return isTrustedProxy(req) && req.headers['x-oc-local'] === '1' && !hasProxyHeaders(req) && LOOP_HOSTS.has(hostName(req.headers.host));
	}
	function isDirectLoopback(req) {
		if (isTrustedLocalProxy(req)) { return true; }
		if (!isLoopbackAddr(req.socket.remoteAddress)) { return false; }
		if (hasProxyHeaders(req)) { return false; }
		return LOOP_HOSTS.has(hostName(req.headers.host));
	}
	function sessionOf(req) {
		const sid = parseCookies(req.headers.cookie)[COOKIE];
		if (!sid) { return null; }
		const k = sha(sid), s = sessions.get(k), t = Date.now();
		if (!s) { return null; }
		if (s.kind === 'loopback' && !isDirectLoopback(req)) { return null; }
		if ((s.tunnel || '') !== tunnelOf(req)) { return null; }
		const pw = passwordStillOk(s);
		if (t - s.created > MAX_AGE_MS || t - s.last > IDLE_MS || !accountOk(s) || pw === false) { sessions.delete(k); save(); return null; }
		if (t - s.last > 60000) { s.last = t; save(); }
		return s;
	}
	function issue(res, req, kind, acct, pwh) {
		const sid = crypto.randomBytes(32).toString('base64url');
		const t = Date.now();
		sessions.set(sha(sid), { created: t, last: t, kind, ip: clientIp(req), acct: acct ? acct.id : '', apv: acct ? Number(acct.pv) || 0 : 0, tunnel: tunnelOf(req), ...(pwh ? { pwh } : {}) });
		while (sessions.size > 200) { sessions.delete(sessions.keys().next().value); }
		save();
		const secure = req.socket.encrypted || (isTrustedProxy(req) && req.headers['x-forwarded-proto'] === 'https') ? '; Secure' : '';
		const c = `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(MAX_AGE_MS / 1000)}${secure}`;
		const prev = res.getHeader('Set-Cookie');
		res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : c);
		log && log(`session issued (${kind}) for ${clientIp(req)}`);
	}
	// hark-web-tunnel-fix-20261129: failed sign-ins are counted per tunnel + client, so one tunnel's lockout does not lock the others
	function blocked(ip) { const t = Date.now(); const l = (failures.get(ip) || []).filter(x => t - x < FAIL_WINDOW); if (l.length) { failures.set(ip, l); } else { failures.delete(ip); } return l.length >= 8 ? Math.ceil((l[l.length - 8] + FAIL_WINDOW - t) / 1000) : 0; }
	function sameOrigin(req) {
		const o = req.headers.origin;
		if (!o) { return true; }
		try { return new URL(o).host.toLowerCase() === String(req.headers.host || '').toLowerCase(); } catch { return false; }
	}
	/** returns true when the request may proceed (authenticated); may set a cookie on res */
	function check(req, res) {
		if (loopbackAutoLogin && isDirectLoopback(req)) {
			const cur = sessionOf(req);
			if (res && (!cur || cur.kind !== 'loopback')) { issue(res, req, 'loopback'); }
			return true;
		}
		if (sessionOf(req)) { return true; }
		return false;
	}
	// hark-web-r3-20261129: open WebSockets re-check their session periodically (server.cjs), so a password change or a
	// revoked account ends live connections too, not just the next request.
	function sessionKey(req) { if (loopbackAutoLogin && isDirectLoopback(req)) { return 'loopback'; } const sid = parseCookies(req.headers.cookie)[COOKIE]; if (sid) { const k = sha(sid); if (sessions.has(k)) { return k; } } return ''; }
	function validKey(k) {
		if (k === 'loopback') { return true; }
		const s = k && sessions.get(k), t = Date.now();
		if (!s) { return false; }
		const pw = passwordStillOk(s);
		// hark-r5-web-20261129: open connections are held to the same 7-day idle limit as page loads (activity on the socket
		// counts, see touchKey); an unreadable password (pw === null) keeps them.
		if (t - s.created > MAX_AGE_MS || t - s.last > IDLE_MS || !accountOk(s) || pw === false) { sessions.delete(k); save(); return false; }
		return true;
	}
	function touchKey(k) { const s = k && k !== 'loopback' && sessions.get(k), t = Date.now(); if (s && t - s.last > 60000 && t - s.last <= IDLE_MS) { s.last = t; save(); } }
	function logout(req) { const sid = parseCookies(req.headers.cookie)[COOKIE]; if (sid) { sessions.delete(sha(sid)); save(); } }
	function login(req, res, given) {
		const ip = clientIp(req), fk = tunnelOf(req) + '|' + ip;
		const wait = blocked(fk);
		if (wait) { return { status: 429, wait }; }
		let acct = null;
		if (!passwordOk(given, tunnelOf(req))) {
			acct = accountByPassword(given, tunnelOf(req));
			if (!acct && !desktopPasswordRead(tunnelOf(req)).ok) { log && log('login from ' + ip + ': access password temporarily unreadable'); return { status: 503 }; }
			if (!acct) { noteFailure(fk); log && log('login failed from ' + ip); return { status: 401 }; }
			if (!isFull(acct)) { failures.delete(fk); log && log(`login from ${ip}: account ${acct.name} has no full-web permission`); return { status: 403, lite: true }; }
		}
		failures.delete(fk);
		pwCache.delete(pwTunnel(tunnelOf(req)));
		const g = norm(given);
		issue(res, req, acct ? 'account' : 'password', acct, acct ? '' : (safeEqual(g, norm(token)) ? 'token' : sha(g)));
		return { status: 200 };
	}
	return { check, login, logout, sessionKey, validKey, touchKey, failureKeys: () => failures.size, sameOrigin, isDirectLoopback, isTrustedProxy, passwordOk, desktopPasswordAvailable: (req) => !!desktopPassword(tunnelOf(req)), tunnelOf, desktopPerms, COOKIE };
}
module.exports = { createAuth, isLoopbackAddr, hostName };

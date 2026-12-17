// AllDe web-shim headless smoke test (headless Chromium via playwright-core; no UI automation on the user's screen).
//   node recovered/web-shim/test/smoke.cjs --url http://localhost:8770/ --home <web-shim home> --folder <sample dir> --out <dir>
//        [--url2 http://127.0.0.2:8780/ --home2 <home of that instance>] [--chrome <exe>] [--pw <playwright-core dir>]
// --url  : an instance on 127.0.0.1 (loopback auto sign-in, webviews on <id>.localhost)
// --url2 : optional instance bound to another loopback address (sign-in required, "remote" webview mode)
// --read-only-app: skip the auto-follow checks that touch the build's file times
// --proxy: optional test/webremote-proxy.cjs in front of the --url instance (the AllDe web remote's full-web proxy:
//          /web/ redirect rules, sign-in through the proxy, SCM view, same-origin webviews); --only proxy runs just that
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const URL_ = arg('url', 'http://localhost:8750/');
const URL2 = arg('url2');
const HOME = arg('home');
const HOME2 = arg('home2');
const OUT = path.resolve(arg('out', '.'));
const FOLDER = arg('folder');
const SHIM = path.resolve(__dirname, '..');
const APP = path.resolve(arg('app', fs.existsSync(path.join(SHIM, '..', 'resources', 'app')) ? path.join(SHIM, '..', 'resources', 'app') : path.join(SHIM, '..', '..', 'allde', 'resources', 'app')));
const PW = arg('pw', path.join(os.homedir(), 'hark-pw', 'node_modules', 'playwright-core'));
const { chromium } = require(PW);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const ok = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); try { fs.writeFileSync(path.join(OUT, 'smoke-progress.json'), JSON.stringify(results, null, 1)); } catch { } console.log((pass ? 'PASS ' : 'FAIL ') + name + (detail ? ' - ' + String(detail).slice(0, 400) : '')); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function waitFor(page, fn, ms, a) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.evaluate(fn, a); if (v) { return v; } } catch { } await sleep(250); } return false; }
async function step(name, fn, ms = 120000) { try { const r = await Promise.race([fn().then(() => 'done'), sleep(ms).then(() => 'timeout')]); if (r === 'timeout') { ok(name, false, 'step timed out'); } } catch (e) { ok(name, false, 'error: ' + (e && e.message || e)); } }
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
function req(url, { method = 'GET', headers = {}, body } = {}) {
	return new Promise((resolve) => {
		const u = new URL(url);
		const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers }, (res) => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => { const buf = Buffer.concat(c); resolve({ status: res.statusCode, headers: res.headers, body: buf.toString(), buf }); }); });
		r.on('error', (e) => resolve({ status: 0, error: e.message }));
		if (body) { r.write(body); }
		r.end();
	});
}
function upgrade(url, headers) {
	return new Promise((resolve) => {
		const u = new URL(url);
		const r = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, headers: { Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': crypto.randomBytes(16).toString('base64'), ...headers } });
		r.on('upgrade', (res, sock) => { sock.destroy(); resolve(101); });
		r.on('response', (res) => resolve(res.statusCode));
		r.on('error', () => resolve(0));
		r.end();
	});
}
// open preview.md in the Markdown preview (Ctrl+K V) and load pic.png inside that webview: the request goes
// webview -> service worker -> workbench -> remote file system, like every webview resource
const withTimeout = (ms, pr) => Promise.race([pr, new Promise((r) => setTimeout(() => r(null), ms))]);
async function previewImage(p, quick) {
	await quick('preview.md'); // opens straight into the preview when *.md is associated with it
	await sleep(1500);
	if (p.frames().length < 2) { await p.keyboard.press('Control+Shift+V'); }
	for (let i = 0; i < 20; i++) {
		await sleep(500);
		for (const f of p.frames()) {
			if (f === p.mainFrame()) { continue; }
			try {
				const r = await withTimeout(12000, f.evaluate(async () => {
					if (!/web-shim preview text/.test(document.body ? document.body.innerText : '')) { return null; }
					const u = new URL('pic.png', document.baseURI).href;
					const t = performance.now();
					const ac = new AbortController(); setTimeout(() => ac.abort(), 8000);
					try {
						const r = await fetch(u, { signal: ac.signal });
						const bm = await createImageBitmap(await r.blob());
						return { img: bm.width === 8, origin: location.origin, detail: `${u.slice(0, 100)} -> ${r.status} ${r.headers.get('content-type')} ${bm.width}x${bm.height} ${Math.round(performance.now() - t)} ms; preview <img> ${(document.querySelector('img') || { naturalWidth: -1 }).naturalWidth}px` };
					} catch (e) { return { img: false, origin: location.origin, detail: u.slice(0, 100) + ' ' + e.message }; }
				}));
				if (r) { return r; }
			} catch { }
		}
	}
	return null;
}
// Source Control view: AllDe's "AI 改动" provider (ai-review) and, for a git folder, the git changes
async function scmCheck(p, label) {
	await p.keyboard.press('Control+Shift+G').catch(() => { });
	const isGit = !!FOLDER && fs.existsSync(path.join(FOLDER, '.git'));
	// wait for the git extension's first scan too (changed.txt / untracked.txt), not only the view
	const r = await waitFor(p, (git) => {
		const v = document.querySelector('.scm-view, .part.sidebar .scm-provider, .part.sidebar [id="workbench.scm"]');
		const t = (document.querySelector('.part.sidebar') || {}).innerText || '';
		if (!v || !/AI 改动/.test(t) || (git && !/changed\.txt|untracked\.txt/.test(t))) { return false; }
		return { text: t.replace(/\s+/g, ' ').slice(0, 400), commitBox: !!document.querySelector('.scm-editor, .scm-input'), rows: document.querySelectorAll('.part.sidebar .monaco-list-row').length };
	}, 60000, isGit);
	ok(`${label}: Source Control shows AllDe "AI 改动" provider${isGit ? ' and git changes' : ''}`, !!r, JSON.stringify(r));
	await p.screenshot({ path: path.join(OUT, `shot-scm-${label}.png`) }).catch(() => { });
	return r;
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR4nGP4z8DwHx9mGBkKAMLXf4EvceABAAAAAElFTkSuQmCC', 'base64');

(async () => {
	if (FOLDER) {
		try { fs.rmSync(path.join(FOLDER, 'ws42.txt'), { force: true }); } catch { }
		fs.writeFileSync(path.join(FOLDER, 'pic.png'), PNG);
		fs.writeFileSync(path.join(FOLDER, 'preview.md'), '# preview\n\nweb-shim preview text\n\n![pic](pic.png)\n');
	}
	if (arg('proxy')) { await proxyChecks(arg('proxy')); if (arg('only') === 'proxy') { const failed = results.filter(r => !r.pass).length; console.log(`SUMMARY ${results.length - failed}/${results.length} passed`); process.exit(failed ? 1 : 0); } }
	const desktopProduct = readJson(path.join(APP, 'product.json'));
	const cfgFile = HOME && path.join(HOME, 'web-shim.json');
	const token = cfgFile && fs.existsSync(cfgFile) ? readJson(cfgFile).token : '';
	const origin = new URL(URL_).origin;

	// ---------- 1 security (plain HTTP, no browser) ----------
	await step('security', async () => {
		const far = { 'X-Forwarded-For': '203.0.113.7' }; // what a reverse proxy / tunnel adds: never auto signed in
		const r1 = await req(URL_, { headers: far });
		ok('auth: page through a proxy redirects to sign-in', r1.status === 303 && /__login/.test(r1.headers.location || ''), r1.status + ' ' + r1.headers.location);
		const r1b = await req(URL_, { headers: { Host: 'attacker.example' } });
		ok('auth: foreign Host header (DNS rebinding) is not auto signed in', r1b.status === 303, String(r1b.status));
		const r2 = await req(origin + '/__shim/config.json', { headers: far });
		ok('auth: config / IPC data need a session', r2.status === 401, String(r2.status));
		const r2b = await req(origin + '/__app/product.json', { headers: far });
		ok('auth: desktop build files need a session', r2b.status === 401, String(r2b.status));
		ok('auth: IPC websocket refused without a session', await upgrade(origin + '/__ipc?kind=main', far) === 401);
		ok('auth: remote-server websocket refused without a session', await upgrade(origin + '/?reconnectionToken=x&reconnection=false&skipWebSocketFrames=false', far) === 401);
		ok('auth: cross-origin websocket refused (even on loopback)', await upgrade(origin + '/__ipc?kind=main', { Origin: 'http://attacker.example' }) === 401);
		const r3 = await req(origin + '/__login', { method: 'POST', headers: { ...far, 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin }, body: 'password=wrong' });
		ok('auth: wrong password rejected', r3.status === 401, String(r3.status));
		const r3b = await req(origin + '/__login', { method: 'POST', headers: { ...far, 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'http://attacker.example' }, body: 'password=' + token });
		ok('auth: cross-site login post rejected', r3b.status === 403, String(r3b.status));
		if (token) {
			const r4 = await req(origin + '/__login', { method: 'POST', headers: { ...far, 'Content-Type': 'application/x-www-form-urlencoded', Origin: origin }, body: 'password=' + encodeURIComponent(token) });
			const cookie = String(r4.headers['set-cookie'] || '').split(';')[0];
			ok('auth: access token signs in (HttpOnly SameSite=Strict cookie)', r4.status === 303 && /oc_shim_sid=/.test(cookie) && /HttpOnly/.test(String(r4.headers['set-cookie'])) && /SameSite=Strict/.test(String(r4.headers['set-cookie'])), r4.status + ' ' + String(r4.headers['set-cookie']).replace(/=[^;]{8}[^;]*/, '=…'));
			const r5 = await req(origin + '/__shim/config.json', { headers: { ...far, Cookie: cookie } });
			ok('auth: session cookie grants access', r5.status === 200, String(r5.status));
			const r6 = await req(URL_ + '?tkn=' + encodeURIComponent(token), { headers: far });
			ok('auth: ?tkn=<token> link signs in and strips the token', r6.status === 303 && !/tkn=/.test(r6.headers.location || '') && /oc_shim_sid=/.test(String(r6.headers['set-cookie'])), r6.status + ' ' + r6.headers.location);
			if (r5.status === 200) {
				const c = JSON.parse(r5.body);
				const sp = Number(new URL(URL_).port) + 1;
				const r7 = await req(`http://127.0.0.1:${sp}/vscode-remote-resource?path=${encodeURIComponent(FOLDER ? path.join(FOLDER, 'hello.ts') : 'c:/windows/win.ini')}`);
				ok('auth: VS Code server needs its connection token (direct access refused)', r7.status === 403 || r7.status === 401, String(r7.status));
				ok('commit: window reports AllDe\'s own commit/version', c.product.commit === desktopProduct.commit && c.product.version === desktopProduct.version, `${c.product.commit} ${c.product.version} (server ${c._shim.serverCommit})`);
				ok('update: no update URL in the web window', !c.product.updateUrl, String(c.product.updateUrl));
				const rn = c.nls.messagesUrl ? await req(origin + c.nls.messagesUrl, { headers: { ...far, Cookie: cookie } }) : { status: 0, body: '[]', headers: {} };
				const msgs = rn.status === 200 ? JSON.parse(rn.body) : [];
				ok('language: matches desktop (language pack resolved)', c.nls.language !== 'en' ? msgs.length > 1000 : true, `${c.nls.language} (${msgs.length} messages from ${c.nls.messagesUrl})`);
				ok('startup: UI messages on an immutable URL, not inline in config.json', rn.status === 200 && /immutable/.test(rn.headers['cache-control'] || '') && !c.nls.messages && r5.body.length < 200000, `config ${r5.body.length} B, messages ${rn.status} ${rn.headers['cache-control']}`);
			}
		}
		if (HOME) {
			const { createSecrets } = require(path.join(SHIM, 'lib', 'secrets.cjs'));
			const s = createSecrets(HOME);
			const enc = s.encrypt('secret-value-123');
			const key = fs.readFileSync(path.join(HOME, 'secret.key'), 'utf8');
			ok('secrets: AES-GCM ciphertext, key protected at rest', enc.startsWith('ocw1:') && !enc.includes('secret-value') && s.decrypt(enc) === 'secret-value-123' && (process.platform !== 'win32' || key.startsWith('dpapi:')), `provider ${s.provider()}, key ${key.slice(0, 6)}…`);
		}
	});

	let serverLogStart = 0;
	try { serverLogStart = fs.statSync(path.join(HOME, 'vscode-server.log')).size; } catch { }
	const exe = arg('chrome');
	const browser = await chromium.launch({ headless: true, executablePath: exe || undefined, args: ['--no-first-run'] });
	const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
	await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
	const page = await ctx.newPage();
	const consoleLines = [];
	page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { consoleLines.push(`[${m.type()}] ${m.text()}`.slice(0, 1500)); } });
	page.on('pageerror', e => consoleLines.push('[pageerror] ' + (e.stack || e.message).slice(0, 1500)));
	const t0 = Date.now();
	await page.goto(URL_ + (FOLDER ? '?folder=' + encodeURIComponent(FOLDER) : ''), { waitUntil: 'domcontentloaded' });
	const quick = async (text) => { await page.keyboard.press('Control+P'); await sleep(600); await page.keyboard.type(text); await sleep(1200); await page.keyboard.press('Enter'); await sleep(1500); };
	const command = async (text) => { await page.keyboard.press('F1'); await sleep(500); await page.keyboard.type('>' + text); await sleep(900); await page.keyboard.press('Enter'); await sleep(800); };

	// ---------- base: render, remote connection, editor, terminal ----------
	const rendered = await waitFor(page, () => !!(document.querySelector('.monaco-workbench .part.editor') && document.querySelector('.monaco-workbench .part.statusbar')), 60000);
	const timing = await page.evaluate(() => window.__ocShim && { tImported: window.__ocShim.tImported, tFirstRender: window.__ocShim.tFirstRender });
	ok('workbench renders', rendered, timing ? `import ${Math.round(timing.tImported || 0)} ms, first render ${Math.round(timing.tFirstRender || 0)} ms (wall ${Date.now() - t0} ms)` : '');
	const connectedAddress = await page.evaluate(() => {
		const c = window.vscode?.context?.configuration();
		const port = location.port || (location.protocol === 'https:' ? '443' : '80');
		return c?.remoteAuthority === `${location.hostname}:${port}` && c.workspace?.uri?.authority === c.remoteAuthority;
	});
	ok('workspace and remote host share the explicit public port, including 443 and 80', connectedAddress);
	const explorer = await waitFor(page, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].some(r => /hello\.ts/.test(r.textContent)), 45000);
	const explorerAt = Date.now();
	ok('explorer lists remote folder (token + commit handshake)', explorer);
	// ---------- startup time: first load, then a reload with the browser cache warm ----------
	// (own persistent profile: a real browser keeps a disk cache; the test context above is in-memory only)
	await step('startup', async () => {
		const tFirst = explorerAt - t0;
		const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-shim-startup-'));
		const pctx = await chromium.launchPersistentContext(prof, { headless: true, executablePath: exe || undefined, args: ['--no-first-run'], viewport: { width: 1400, height: 900 } });
		try {
			const sp = pctx.pages()[0] || await pctx.newPage();
			const ready = () => waitFor(sp, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].some(r => /hello\.ts/.test(r.textContent)), 45000);
			const res = () => sp.evaluate(() => { const e = performance.getEntriesByType('resource').find(x => /workbench\.desktop\.main\.js/.test(x.name)) || {}; const n = performance.getEntriesByType('resource').find(x => /\/__shim\/nls\//.test(x.name)) || {}; return { xfer: e.transferSize, enc: e.encodedBodySize, dec: e.decodedBodySize, nlsXfer: n.transferSize }; });
			const tA = Date.now();
			await sp.goto(URL_ + (FOLDER ? '?folder=' + encodeURIComponent(FOLDER) : ''), { waitUntil: 'domcontentloaded' });
			const r1 = await ready(); const tCold = Date.now() - tA; const first = await res();
			await sleep(2000);
			const tB = Date.now();
			await sp.reload({ waitUntil: 'domcontentloaded' });
			const r2 = await ready(); const tReload = Date.now() - tB; const second = await res();
			const tm = await sp.evaluate(() => window.__ocShim && { imp: Math.round(window.__ocShim.tImported || 0), render: Math.round(window.__ocShim.tFirstRender || 0) });
			const LIMIT_FIRST = Number(arg('max-first-ms', 15000)), LIMIT_RELOAD = Number(arg('max-reload-ms', 6000));
			ok('startup: workbench bundle sent compressed (gzip) on first load', first.enc > 0 && first.enc < first.dec / 2, JSON.stringify(first));
			ok('startup: reload reuses the cached bundle + messages (304 / cache, not re-downloaded)', r2 && second.xfer < 1000000 && second.nlsXfer < 100000, JSON.stringify(second));
			ok(`startup: explorer ready within ${LIMIT_FIRST} ms (first) / ${LIMIT_RELOAD} ms (reload)`, explorer && r1 && r2 && tFirst < LIMIT_FIRST && tCold < LIMIT_FIRST && tReload < LIMIT_RELOAD, `first ${tFirst} ms (main page), new profile ${tCold} ms, reload ${tReload} ms (import ${tm && tm.imp} ms, render ${tm && tm.render} ms)`);
		} finally { await pctx.close().catch(() => { }); try { fs.rmSync(prof, { recursive: true, force: true }); } catch { } }
	});
	await sleep(3000);
	await quick('hello.ts');
	const editor = await waitFor(page, () => [...document.querySelectorAll('.editor-instance .view-lines')].some(v => /greet/.test(v.textContent)), 20000);
	const tokens = await page.evaluate(() => { const s = new Set(); document.querySelectorAll('.editor-instance .view-lines span').forEach(e => { const m = /\bmtk(\d+)\b/.exec(e.className); if (m) { s.add('mtk' + m[1]); } }); return [...s]; });
	ok('editor opens file', editor);
	ok('syntax highlighting (>2 token colours)', tokens.length > 2, tokens.join(','));
	await step('terminal', async () => {
		await page.keyboard.press('Control+Backquote').catch(() => { });
		let term = await waitFor(page, () => !!document.querySelector('.terminal-wrapper .xterm, .xterm-screen'), 8000);
		if (!term) { await command('Terminal: Create New Terminal'); term = await waitFor(page, () => !!document.querySelector('.terminal-wrapper .xterm, .xterm-screen'), 15000); }
		if (term) { await page.click('.terminal-wrapper .xterm, .xterm-screen').catch(() => { }); await sleep(3000); await page.keyboard.type(`node -e "require('fs').writeFileSync('ws'+6*7+'.txt','ok')"`); await page.keyboard.press('Enter'); }
		const termOut = term && await waitFor(page, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].some(r => /ws42\.txt/.test(r.textContent)), 20000);
		ok('terminal runs a command (remote pty, file seen in explorer)', termOut);
	});
	await page.screenshot({ path: path.join(OUT, 'shot-editor-terminal.png') }).catch(() => { });

	// ---------- 2 remote extension host runs (no version-mismatch exits) ----------
	await step('exthost', async () => {
		// AllDe's extension puts its status bar items up (AI n | 队列) on start: proof that the remote extension host runs it
		// (its settings page "MCP", which it also opens on start, never opens in the web: overlay/customize.json "mcp-page")
		const ocView = await waitFor(page, () => [...document.querySelectorAll('.part.statusbar .statusbar-item')].some(e => /AI \d+ \| 队列/.test(e.innerText || '')), 20000);
		const notes = await page.evaluate(() => [...document.querySelectorAll('.notification-toast, .notifications-center .notification-list-item')].map(n => n.innerText.replace(/\s+/g, ' ')).join(' | '));
		let exits = -1;
		try { exits = fs.readFileSync(path.join(HOME, 'vscode-server.log'), 'utf8').slice(serverLogStart).split('\n').filter(l => /Extension Host Process exited with code: 55/.test(l)).length; } catch { }
		ok('remote extension host runs AllDe (no version-mismatch exits)', ocView && exits === 0 && !/意外终止|terminated unexpectedly/.test(notes), `exits=${exits} ${notes.slice(0, 200)}`);
	});

	// ---------- web-only customisation (overlay/customize.json): Bridge MCP connection + AllDe's MCP page hidden, other MCP UI stays ----------
	await step('mcpconn', () => mcpConnectionChecks(page, command, origin), 180000);
	await step('mcppage', () => mcpPageChecks(page, origin), 180000);
	await step('favicon', () => faviconChecks(page, origin), 60000);

	await step('scm', () => scmCheck(page, 'direct'));
	await page.keyboard.press('Control+Shift+E').catch(() => { });

	// ---------- 5 language ----------
	await step('language', async () => {
		const l = await page.evaluate(() => ({ lang: document.documentElement.lang, explorer: (document.querySelector('.part.sidebar .title-label h2, .part.sidebar .composite.title h2') || {}).textContent || '' }));
		const want = (await (await page.request.get(origin + '/__shim/config.json')).json()).nls.language; // (messages: nls.messagesUrl)
		ok('UI language follows desktop', l.lang === want && (want === 'en' || /[\u4e00-\u9fff]/.test(l.explorer)), JSON.stringify(l));
	});

	// ---------- 4 menus, title, dialogs, clipboard, external links, new windows ----------
	await step('menus', async () => {
		const n = await page.evaluate(() => document.querySelectorAll('.part.titlebar .menubar .menubar-menu-button').length);
		await page.click('.part.titlebar .menubar .menubar-menu-button').catch(() => { });
		const open = await waitFor(page, () => !!document.querySelector('.monaco-menu-container .monaco-menu .action-item'), 4000);
		await page.keyboard.press('Escape');
		ok('menus: custom title bar menu opens in the page', n > 2 && open, `${n} top-level menus`);
	});
	await step('title', async () => {
		const want = FOLDER ? path.basename(FOLDER) : 'sample';
		const t = await waitFor(page, (w) => document.title.includes(w) && /AllDe/.test(document.title) ? document.title : '', 5000, want);
		ok('window title shown on the browser tab', !!t, t || (await page.title()));
	});
	await step('dialogs', async () => {
		await page.keyboard.press('Control+K'); await page.keyboard.press('Control+O');
		const simple = await waitFor(page, () => { const q = document.querySelector('.quick-input-widget'); return q && q.style.display !== 'none' && (q.querySelector('input') || {}).value; }, 6000);
		await page.keyboard.press('Escape');
		ok('dialogs: Open Folder uses the in-page path picker', !!simple, String(simple));
	});
	await step('clipboard', async () => {
		await quick('hello.ts');
		await page.click('.editor-instance .view-lines').catch(() => { });
		await command('Copy Path of Active File');
		const clip = await page.evaluate(() => navigator.clipboard.readText().catch(e => 'ERR ' + e.message));
		const calls = await page.evaluate(() => window.__ocShim.localCalls);
		ok('clipboard: workbench copy goes to the browser clipboard', /hello\.ts/.test(clip) && calls.writeClipboardText > 0, clip);
		await page.evaluate(() => navigator.clipboard.writeText('PASTE_MARK_42'));
		await page.click('.editor-instance .view-lines').catch(() => { });
		await page.keyboard.press('Control+End');
		await page.keyboard.press('Control+V');
		const pasted = await waitFor(page, () => [...document.querySelectorAll('.editor-instance .view-lines')].some(v => /PASTE_MARK_42/.test(v.textContent)), 4000);
		let how = 'Ctrl+V (native browser paste)';
		if (!pasted) {
			// headless Chromium does not map Ctrl+V to its paste command; use the workbench Paste command (nativeHost.triggerPaste)
			await command('Paste');
			how = 'Paste command (triggerPaste)';
		}
		const pasted2 = pasted || await waitFor(page, () => [...document.querySelectorAll('.editor-instance .view-lines')].some(v => /PASTE_MARK_42/.test(v.textContent)), 4000);
		ok('clipboard: paste from the browser clipboard into the editor', pasted2, how);
		await page.keyboard.press('Control+Z'); await page.keyboard.press('Control+Z');
	});
	await step('external', async () => {
		const pop = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
		await page.evaluate((o) => window.__ocShim.local.openExternal([1, o + '/__login?external-link']) && null, origin);
		const p = await pop;
		if (p) { await p.waitForLoadState('domcontentloaded').catch(() => { }); }
		ok('external links: open in a new browser tab', p && /external-link/.test(p.url()), p && p.url());
		if (p) { await p.close().catch(() => { }); }
		const pop2 = ctx.waitForEvent('page', { timeout: 6000 }).catch(() => null);
		await page.evaluate((f) => window.__ocShim.local.openWindow([1, [{ folderUri: { scheme: 'vscode-remote', path: '/' + f.replace(/\\/g, '/') } }]]), FOLDER || 'c:/');
		const p2 = await pop2;
		if (p2) { await p2.waitForLoadState('domcontentloaded').catch(() => { }); }
		ok('new window: opens a new tab with that folder', p2 && /folder=/.test(p2.url()), p2 && p2.url());
		if (p2) { await p2.close().catch(() => { }); }
	});

	// ---------- 3 file watching: web user settings changed on disk ----------
	await step('watch', async () => {
		if (!HOME) { ok('file watching (settings.json)', false, 'needs --home'); return; }
		const sf = path.join(HOME, 'user-data', 'User', 'settings.json');
		const orig = fs.readFileSync(sf, 'utf8');
		const fontOf = () => page.evaluate(() => { const v = document.querySelector('.editor-instance .view-lines'); return v ? getComputedStyle(v).fontSize : ''; });
		const before = await fontOf();
		const s = JSON.parse(orig); s['editor.fontSize'] = 23;
		fs.writeFileSync(sf, JSON.stringify(s, null, '\t'));
		const changed = await waitFor(page, () => { const v = document.querySelector('.editor-instance .view-lines'); return v && getComputedStyle(v).fontSize === '23px'; }, 8000);
		fs.writeFileSync(sf, orig);
		const back = await waitFor(page, (b) => { const v = document.querySelector('.editor-instance .view-lines'); return v && getComputedStyle(v).fontSize === b; }, 8000, before);
		ok('file watching: settings.json edited on disk applies live', changed && back, `${before} -> 23px -> ${before}`);
	});

	// ---------- 6 webviews, images, icons ----------
	await step('webview', async () => {
		const info = await previewImage(page, quick);
		ok('webview: markdown preview renders', !!info, JSON.stringify(info));
		ok('webview: workspace image loads through the webview service worker', info && info.img, info && info.detail);
		const icons = await page.evaluate(async () => {
			await document.fonts.ready;
			const fams = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, ''));
			const broken = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src && !i.src.startsWith('data:')).map(i => i.src.slice(0, 120));
			return { fams: [...new Set(fams)], broken };
		});
		ok('icons: codicon + file icon fonts loaded, no broken images', icons.fams.includes('codicon') && icons.fams.some(f => /seti/i.test(f)) && icons.broken.length === 0, JSON.stringify(icons));
	});

	// ---------- 7 auto-follow ----------
	await step('autofollow', async () => {
		const ov = path.join(SHIM, 'overlay', 'web.css');
		const css0 = fs.readFileSync(ov, 'utf8');
		fs.writeFileSync(ov, css0 + '\n.oc-web .oc-web-badge { outline: 1px solid rgb(1, 2, 3); }\n');
		const live = await waitFor(page, () => { const b = document.querySelector('.oc-web-badge'); return b && /rgb\(1, 2, 3\)/.test(getComputedStyle(b).outlineColor); }, 10000);
		fs.writeFileSync(ov, css0);
		ok('auto-follow: overlay CSS change applies live', live);
		// --read-only-app: the build belongs to a running install (e.g. the user's), so do not touch its file times
		if (argv.includes('--read-only-app')) { console.log('SKIP auto-follow build/extension checks (--read-only-app)'); return; }
		const pj = path.join(APP, 'product.json');
		const st = fs.statSync(pj);
		fs.utimesSync(pj, st.atime, new Date());
		const bar = await waitFor(page, () => { const b = document.querySelector('.oc-web-update'); return b && b.textContent; }, 12000);
		fs.utimesSync(pj, st.atime, st.mtime);
		ok('auto-follow: desktop build change shows the one-click reload bar', !!bar, String(bar));
		const ep = path.join(APP, 'extensions', 'allde', 'package.json');
		const st2 = fs.statSync(ep);
		await page.evaluate(() => { const b = document.querySelector('.oc-web-update'); if (b) { b.remove(); } });
		fs.utimesSync(ep, st2.atime, new Date());
		const bar2 = await waitFor(page, () => { const b = document.querySelector('.oc-web-update'); return b && /扩展/.test(b.textContent) && b.textContent; }, 12000);
		fs.utimesSync(ep, st2.atime, st2.mtime);
		ok('auto-follow: AllDe extension change shows the reload bar', !!bar2, String(bar2));
		await sleep(4000); // let the restored signatures settle
		const etag0 = (await page.request.get(origin + '/__app/out/vs/workbench/workbench.desktop.main.css')).headers().etag;
		await page.click('.oc-web-update button').catch(() => page.reload());
		await page.waitForLoadState('domcontentloaded');
		const again = await waitFor(page, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].some(r => /hello\.ts/.test(r.textContent)), 45000);
		const noBar = await page.evaluate(() => !document.querySelector('.oc-web-update'));
		ok('auto-follow: reload re-reads the build (ETag revalidation) and reconnects a fresh extension host', again && noBar && !!etag0, 'etag ' + etag0);
	});

	// ---------- save (fake local extension host answers $participateInSave with []) ----------
	if (FOLDER) {
		await step('save', async () => {
			const f = path.join(FOLDER, 'save-test.txt'); fs.writeFileSync(f, 'line1\n');
			const mark = consoleLines.length;
			await page.keyboard.press('Escape').catch(() => { });
			await page.keyboard.press('Control+P'); await sleep(700); await page.keyboard.type('save-test.txt'); await sleep(1500); await page.keyboard.press('Enter'); await sleep(2500);
			await page.keyboard.press('Control+End'); await page.keyboard.type('saved-by-smoke'); await sleep(400);
			await page.keyboard.press('Control+S');
			let disk = ''; for (let i = 0; i < 24; i++) { await sleep(250); disk = fs.readFileSync(f, 'utf8'); if (/saved-by-smoke/.test(disk)) { break; } }
			await sleep(1000);
			const errs = consoleLines.slice(mark).filter(l => /reading 'every'|listener failed/.test(l)).map(l => l.slice(0, 200));
			ok('save: Ctrl+S writes the file, save participants answer (no values.every error)', /saved-by-smoke/.test(disk) && !errs.length, JSON.stringify({ disk, errs }));
			await page.keyboard.press('Control+W').catch(() => { });
		});
	}

	await page.keyboard.press('Escape').catch(() => { });
	await page.screenshot({ path: path.join(OUT, 'shot.png') }).catch(() => { });
	const overlay = await page.evaluate(() => ({ cls: document.documentElement.classList.contains('oc-web'), badge: !!document.querySelector('.oc-web-badge') }));
	ok('overlay applied (.oc-web scope)', overlay.cls && overlay.badge, JSON.stringify(overlay));
	const shim = await page.evaluate(() => ({ errors: window.__ocShim.errors, unhandled: window.__ocShim.unhandled, localCalls: window.__ocShim.localCalls }));
	const notifications = await page.evaluate(() => [...document.querySelectorAll('.notification-toast, .notifications-center .notification-list-item')].map(n => n.innerText.replace(/\s+/g, ' ').slice(0, 300)));
	await ctx.close();

	// ---------- 1 + 6 second instance: sign-in page, "remote" webview mode ----------
	if (URL2) {
		await step('instance2', async () => {
			const ctx2 = await browser.newContext({ viewport: { width: 1400, height: 900 } });
			const p = await ctx2.newPage();
			await p.goto(URL2 + (FOLDER ? '?folder=' + encodeURIComponent(FOLDER) : ''), { waitUntil: 'domcontentloaded' });
			const onLogin = /__login/.test(p.url()) && await p.locator('input[type=password]').count() === 1;
			ok('sign-in page shown on a non-localhost address', onLogin, p.url());
			const tok2 = HOME2 ? readJson(path.join(HOME2, 'web-shim.json')).token : token;
			await p.fill('input[type=password]', 'wrong-password'); await p.click('button[type=submit]'); await p.waitForLoadState('domcontentloaded');
			const err = await p.locator('form p').innerText().catch(() => '');
			await p.fill('input[type=password]', tok2); await p.click('button[type=submit]');
			const in2 = await waitFor(p, () => !!document.querySelector('.monaco-workbench .part.statusbar'), 60000);
			ok('sign-in with the access token opens the workbench', !!err && in2, 'error text: ' + err);
			const ex2 = await waitFor(p, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].some(r => /preview\.md/.test(r.textContent)), 45000);
			ok('non-localhost host: explorer lists the remote folder (no direct-connection prompt stalls the extension service)', ex2);
			await sleep(2500);
			const info = await previewImage(p, async (t) => { await p.keyboard.press('Control+P'); await sleep(600); await p.keyboard.type(t); await sleep(1200); await p.keyboard.press('Enter'); await sleep(1500); });
			const wvSrc = await p.evaluate(() => [...document.querySelectorAll('iframe.webview')].map(f => f.src.slice(0, 60)));
			ok('remote mode: webview on the webview port renders with its image', ex2 && info && info.img, JSON.stringify({ info, wvSrc }));
			await p.screenshot({ path: path.join(OUT, 'shot-remote.png') }).catch(() => { });
			await ctx2.close();
		});
	}

	fs.writeFileSync(path.join(OUT, 'console-errors.log'), consoleLines.join('\n') + '\n');
	let stubs = {};
	try { stubs = readJson(path.join(HOME, 'stubbed-calls.json')); } catch { }
	fs.writeFileSync(path.join(OUT, 'smoke-result.json'), JSON.stringify({ results, timing, shim, notifications, tokens, stubs }, null, 2));
	console.log('notifications:', JSON.stringify(notifications));
	console.log('shim:', JSON.stringify(shim).slice(0, 1500));
	const failed = results.filter(r => !r.pass).length;
	console.log(`SUMMARY ${results.length - failed}/${results.length} passed`);
	await browser.close();
	process.exit(failed ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(2); });

// ---------- web hides the Bridge MCP connection (overlay/customize.json, feature "mcp-connection"); other MCP UI stays; desktop untouched ----------
async function mcpConnectionChecks(page, command, origin) {
	const visible = (sel, re) => page.evaluate(([sel, re]) => [...document.querySelectorAll(sel)].filter(e => e.offsetParent || e.getClientRects().length).map(e => ((e.getAttribute('aria-label') || '') + ' ' + (e.innerText || '')).replace(/\s+/g, ' ').trim()).filter(t => new RegExp(re, 'i').test(t)), [sel, re]);
	const cfg = await (await page.request.get(origin + '/__shim/config.json')).json();
	const cz = cfg._shim && cfg._shim.customize || {};
	const wbFile = path.join(APP, 'out', 'vs', 'workbench', 'workbench.desktop.main.js');
	const served = await (await page.request.get(origin + '/__app/out/vs/workbench/workbench.desktop.main.js')).text();
	const desk = fs.readFileSync(wbFile, 'utf8');
	ok('customize: hooks only in the bundle served to the web; desktop build file unchanged', served.includes('__ocWebHide') && !desk.includes('__ocWebHide') && cz.commands && cz.commands.length > 0, `served ${served.length} B, desktop ${desk.length} B, ${(cz.commands || []).length} command ids`);
	ok('customize: no broad "*mcp*" pattern, only explicit ids', !['commands', 'commandTitles', 'menus', 'statusbar', 'views', 'settings', 'sections', 'css'].some(k => (cz[k] || []).some(x => /\*[^*]*mcp|mcp[^*]*\*/i.test(x))) && !Object.keys(cz.editorNames || {}).length, JSON.stringify(cz).slice(0, 300));
	// hidden: Bridge MCP endpoint (connection) UI
	const sb = await visible('.part.statusbar .statusbar-item', 'MCP: ');
	const sbAi = await page.evaluate(() => [...document.querySelectorAll('.part.statusbar .statusbar-item')].some(e => /AI \d+ \| 队列/.test(e.innerText || '')));
	ok('connection hidden: status bar has no Bridge MCP mode item (other AllDe items stay)', !sb.length && sbAi, JSON.stringify(sb));
	const bridgeBars = await visible('.part.titlebar .action-item, .composite-bar .action-item, .part.auxiliarybar .action-item, .part.sidebar .pane-header, .part.panel .action-item', '^Bridge\\b|\\bBridge$');
	ok('connection hidden: no Bridge (MCP clients) page in title bar / activity bars / view headers', !bridgeBars.length, JSON.stringify(bridgeBars));
	// palette: Bridge connection commands gone, MCP commands (MCP servers) stay
	const palette = async (q) => { await page.keyboard.press('Escape'); await page.keyboard.press('F1'); await sleep(500); await page.keyboard.type('>' + q); await sleep(1500); const r = await page.evaluate(() => [...document.querySelectorAll('.quick-input-list .monaco-list-row')].map(e => (e.getAttribute('aria-label') || e.innerText).replace(/\s+/g, ' '))); await page.keyboard.press('Escape'); return r; };
	const real = (t) => !/在聊天中提问|>/.test(t);
	const palBridge = (await palette('Bridge')).filter(real).filter(t => /Start Bridge|Stop Bridge|Bridge Tunnel|Bridge Health|Bridge Endpoint|Bridge Session|Switch to Bridge|切换 Bridge|AllDe：Bridge/i.test(t));
	const palScope = (await palette('切换 MCP 模式')).filter(real).filter(t => /切换 MCP 模式（/.test(t));
	ok('connection hidden: command palette has no Bridge start/stop/tunnel/endpoint/mode command', !palBridge.length && !palScope.length, JSON.stringify(palBridge.concat(palScope)));
	const palMcp = await palette('MCP');
	ok('MCP visible: command palette keeps MCP commands (MCP servers)', palMcp.filter(t => /MCP/i.test(t)).length >= 3, JSON.stringify(palMcp.slice(0, 8)));
	await page.keyboard.press('Control+Comma'); await sleep(2500); await page.keyboard.type('chat.mcp'); await sleep(2500);
	const st = await page.evaluate(() => [...document.querySelectorAll('.settings-editor .setting-item-label, .settings-editor .settings-toc-entry')].map(e => e.innerText).filter(t => /\bmcp\b/i.test(t)));
	await page.keyboard.press('Control+W'); await sleep(800);
	ok('MCP visible: Settings editor lists MCP settings', st.length > 0, JSON.stringify(st.slice(0, 5)));
	// the MCP page's own commands: see mcpPageChecks
	ok('MCP page hidden: palette has no "Skill 与 MCP 管理页" / Open Customizations command', !palMcp.some(t => /Skill 与 MCP 管理页|Open Customizations|打开自定义/.test(t)), JSON.stringify(palMcp.filter(t => /Skill|Customiz|自定义/.test(t))));
	// webviews of the AllDe extension: market MCP tab, collaboration MCP tools button
	const inFrames = async (fn, ms) => { for (let i = 0; i < ms / 500; i++) { await sleep(500); for (const f of page.frames()) { if (f === page.mainFrame()) { continue; } try { const v = await f.evaluate(fn); if (v) { return v; } } catch { } } } return null; };
	await page.keyboard.press('Control+Shift+X'); await sleep(1500);
	const market = await inFrames(() => { const t = document.querySelector("#tabs .tab[data-t='mcp']"); return t && { mcpTab: getComputedStyle(t).display, sheets: document.adoptedStyleSheets.length, tabs: [...document.querySelectorAll('#tabs .tab')].filter(x => x.offsetParent).map(x => x.innerText) }; }, 20000);
	ok('MCP visible: market webview keeps its MCP 服务 tab', market && market.mcpTab !== 'none' && market.tabs.some(x => /MCP/i.test(x)), JSON.stringify(market));
	await command('多智能体协作');
	const collab = await inFrames(() => { const c = document.querySelector('#tc-send'); return c && { mcpButton: !!document.querySelector('#tc-mcp'), sheets: document.adoptedStyleSheets.length }; }, 20000);
	ok('collaboration webview has no MCP tools button (removed) and the webview hide sheet is still injected', collab && !collab.mcpButton && collab.sheets > 0, JSON.stringify(collab));
	const hidden = await page.evaluate(() => { const h = window.__ocShim.hidden || {}; return Object.fromEntries(Object.entries(h).map(([k, v]) => [k, [...v]])); });
	const hc = hidden.commands || [];
	ok('filter: Bridge endpoint + MCP page commands/view/status item hidden; VS Code MCP commands, Skill commands, settings and sections not',
		['allde.bridge.start', 'allde.bridge.stop', 'allde.bridge.checkTunnel', 'workbench.action.chat.openAllDeBridgeSession', 'allde.pageToggle.mcp', 'allde.mcp.open'].every(c => hc.includes(c)) && (hidden.views || []).includes('allde.bridgePage.view') && (hidden.statusbar || []).length > 0
		&& !hc.some(c => /^(workbench\.mcp\.|allde\.skills\.)/.test(c)) && !(hidden.settings || []).length && !(hidden.sections || []).length && !(hidden.views || []).some(v => /^workbench\.views\.mcp\./.test(v)),
		Object.entries(hidden).map(([k, v]) => k + ' ' + v.length + (k === 'commands' ? '' : ' ' + v.join('|'))).join(', '));
	await page.screenshot({ path: path.join(OUT, 'shot-mcp-connection.png') }).catch(() => { });
	await page.keyboard.press('Control+Shift+E').catch(() => { });
}

// ---------- AllDe's "MCP" page (settings editor) never opens in the web and nothing shows a button for it (feature "mcp-page") ----------
async function mcpPageChecks(page, origin) {
	const PAGE = 'workbench.input.aiCustomizationManagement';
	const cfg = await (await page.request.get(origin + '/__shim/config.json')).json();
	const cz = cfg._shim && cfg._shim.customize || {};
	const served = await (await page.request.get(origin + '/__app/out/vs/workbench/workbench.desktop.main.js')).text();
	ok('MCP page: config blocks the page editor + its commands, Skill commands redirect to the market Skill tab',
		(cz.editors || []).includes(PAGE) && ['aiCustomization.openManagementEditor', 'allde.mcp.open', 'allde.pageToggle.mcp'].every(c => (cz.commands || []).includes(c))
		&& JSON.stringify((cz.redirects || {})['allde.skills.center']) === '["allde.openMarket","skill"]', JSON.stringify({ editors: cz.editors, redirects: cz.redirects, renames: cz.renames }));
	ok('MCP page: open / restore / redirect hooks are in the served bundle',
		/isDisposed\(\) \|\| globalThis\.__ocWebHide && globalThis\.__ocWebHide\.blockEditor\(\w+\)\)/.test(served) && /globalThis\.__ocWebHide\.blockEditor\(\w+\.id\) \? void 0 : \w+\.getEditorSerializer\(/.test(served) && /globalThis\.__ocWebHide\.redirect\(\w+\)/.test(served),
		`${served.length} B`);
	const pageOpen = () => page.evaluate(() => ({ tabs: [...document.querySelectorAll('.tabs-container .tab')].map(e => e.getAttribute('aria-label') || '').filter(t => /^MCP\b/.test(t)), bridge: !!document.querySelector('.allde-bridge, .ai-customization-management-editor') }));
	// the extension / startup page runner open it on start: refused (recorded), no tab, no page in the DOM
	const tried = await waitFor(page, () => [...((window.__ocShim.hidden || {}).editors || [])].length > 0, 20000);
	const p1 = await pageOpen();
	ok('MCP page: not open after start although AllDe opened it (open refused)', tried && !p1.tabs.length && !p1.bridge, JSON.stringify({ refused: await page.evaluate(() => [...((window.__ocShim.hidden || {}).editors || [])]), ...p1 }));
	// no button for it anywhere: title bar, activity bars, view / panel toolbars, editor toolbars, status bar
	const buttons = await page.evaluate(() => [...document.querySelectorAll('.part.titlebar .action-item, .composite-bar .action-item, .title-actions .action-item, .pane-header .actions .action-item, .editor-actions .action-item, .part.statusbar .statusbar-item, .agent-sessions-toolbar .action-item')]
		.filter(e => e.offsetParent || e.getClientRects().length)
		.map(e => { const l = e.querySelector('.action-label, a') || e; return { t: ((l.getAttribute('aria-label') || '') + ' ' + (l.getAttribute('title') || '') + ' ' + (e.innerText || '')).replace(/\s+/g, ' ').trim(), mcpIcon: !!e.querySelector('.codicon-mcp') || e.classList.contains('codicon-mcp') || /\bcodicon-mcp\b/.test(l.className || '') }; })
		.filter(x => x.mcpIcon || /^MCP\b|关闭MCP|Skill 与 MCP|Open Customizations/.test(x.t)));
	ok('MCP page: no MCP button in title bar / activity bars / toolbars / status bar', !buttons.length, JSON.stringify(buttons));
	// "打开 Skill 页" (allde.skills.center, renamed) opens the market page on its Skill tab
	const inFrames = async (fn, ms) => { for (let i = 0; i < ms / 500; i++) { await sleep(500); for (const f of page.frames()) { if (f === page.mainFrame()) { continue; } try { const v = await f.evaluate(fn); if (v) { return v; } } catch { } } } return null; };
	await page.keyboard.press('Escape'); await page.keyboard.press('F1'); await sleep(500); await page.keyboard.type('>打开 Skill 页'); await sleep(1500);
	const rows = await page.evaluate(() => [...document.querySelectorAll('.quick-input-list .monaco-list-row')].map(e => (e.getAttribute('aria-label') || e.innerText).replace(/\s+/g, ' ')));
	await page.keyboard.press('Enter'); await sleep(1500);
	const skillTab = await inFrames(() => { const t = document.querySelector('#tabs .tab.on'); return t && t.getAttribute('data-t') === 'skill' && { on: t.getAttribute('data-t'), text: t.innerText }; }, 20000);
	const p2 = await pageOpen();
	ok('MCP page: "打开 Skill 页" (allde.skills.center) opens the market Skill tab, not the MCP page', rows.some(t => /打开 Skill 页/.test(t)) && !!skillTab && !p2.tabs.length && !p2.bridge && await page.evaluate(() => [...((window.__ocShim.hidden || {}).redirects || [])].includes('allde.skills.center')), JSON.stringify({ rows: rows.slice(0, 3), skillTab, ...p2 }));
	// a reload (last session's tabs restored) brings no MCP page back
	await page.reload({ waitUntil: 'domcontentloaded' });
	await waitFor(page, () => !!(document.querySelector('.monaco-workbench .part.editor') && document.querySelector('.monaco-workbench .part.statusbar')), 60000);
	await waitFor(page, () => [...document.querySelectorAll('.part.statusbar .statusbar-item')].some(e => /AI \d+ \| 队列/.test(e.innerText || '')), 30000);
	await sleep(4000);
	const p3 = await pageOpen();
	ok('MCP page: still not open after a reload (restore refused too)', !p3.tabs.length && !p3.bridge, JSON.stringify(p3));
	await page.screenshot({ path: path.join(OUT, 'shot-mcp-page.png') }).catch(() => { });
}

// ---------- browser tab icon: AllDe's product icon (desktop build resources/win32/code.ico = AllDe.exe's icon) ----------
async function faviconChecks(page, origin) {
	const md5f = (f) => { try { return crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex'); } catch { return null; } };
	const src = md5f(path.join(APP, 'resources', 'win32', 'code.ico'));
	const exe = md5f(path.join(APP, '..', '..', 'AllDe.ico'));
	const repo = md5f(path.join(SHIM, '..', '..', 'assets', 'resources', 'app', 'resources', 'win32', 'code.ico'));
	const r = await req(origin + '/favicon.ico');
	const got = r.buf ? crypto.createHash('md5').update(r.buf).digest('hex') : null;
	ok('favicon: /favicon.ico served (no session needed) as image/x-icon', r.status === 200 && /image\/x-icon/.test(r.headers['content-type'] || ''), r.status + ' ' + r.headers['content-type']);
	ok('favicon: is the AllDe icon (md5 = build resources/win32/code.ico' + (exe ? ' = AllDe.ico' : '') + (repo ? ' = repo assets code.ico' : '') + ')', got && got === src && (!exe || exe === src) && (!repo || repo === src), JSON.stringify({ got, src, exe, repo }));
	const link = await page.evaluate(() => { const l = document.querySelector('link[rel~="icon"]'); return l && l.href; });
	ok('favicon: web page links it (link rel=icon)', link && new URL(link).pathname === '/favicon.ico', String(link));
	const lp = await req(origin + '/__login');
	ok('favicon: sign-in page links it too', /<link rel="icon" href="\/favicon\.ico"/.test(lp.body || ''), String(lp.status));
}

// ---------- web remote full-web proxy (test/webremote-proxy.cjs in front of the --url instance) ----------
async function proxyChecks(P) {
	const po = new URL(P).origin;
	const desk = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36' };
	const phone = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148' };
	const a = await req(po + '/web/', { headers: desk });
	ok('proxy: desktop browser /web/ -> / (desktop-identical web UI)', a.status === 302 && a.headers.location === '/', a.status + ' ' + a.headers.location);
	const b = await req(po + '/web/', { headers: phone });
	ok('proxy: phone /web/ keeps the phone UI', b.status === 200 && /LITE-UI/.test(b.body), String(b.status));
	const c = await req(po + '/web/?lite=1', { headers: desk });
	const liteCookie = String(c.headers['set-cookie'] || '');
	const c2 = await req(po + '/web/', { headers: { ...desk, Cookie: 'oc_web_lite=1' } });
	ok('proxy: /web/?lite=1 keeps the phone UI and remembers it', c.status === 200 && /oc_web_lite=1/.test(liteCookie) && c2.status === 200, `${c.status} ${liteCookie} ${c2.status}`);
	const d = await req(po + '/mcp/abc', { headers: desk });
	ok('proxy: bridge paths (/mcp/) are not proxied', /bridge 404/.test(d.body || ''), String(d.status));
	const e = await req(po + '/', { headers: desk });
	ok('proxy: page through the proxy needs sign-in even on loopback', e.status === 303 && /__login/.test(e.headers.location || ''), e.status + ' ' + e.headers.location);
	const f = await req(po + '/__shim/config.json', { headers: { ...desk, 'x-oc-proxy': 'forged' } });
	ok('proxy: no data without a session', f.status === 401, String(f.status));
	const tok = HOME ? readJson(path.join(HOME, 'web-shim.json')).token : '';
	const browser = await chromium.launch({ headless: true, executablePath: arg('chrome') || undefined, args: ['--no-first-run'] });
	const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
	const p = await ctx.newPage();
	const plog = [];
	p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') { plog.push(`[${m.type()}] ${m.text()}`.slice(0, 800)); } });
	try {
		await p.goto(po + '/web/' + (FOLDER ? '?x=1' : ''), { waitUntil: 'domcontentloaded' });
		const onLogin = /__login/.test(p.url()) && await p.locator('input[type=password]').count() === 1;
		ok('proxy: old /web/ link lands on the sign-in of the desktop-identical UI', onLogin, p.url());
		await p.fill('input[type=password]', tok); await p.click('button[type=submit]');
		if (FOLDER) { await sleep(500); await p.goto(po + '/?folder=' + encodeURIComponent(FOLDER), { waitUntil: 'domcontentloaded' }); }
		const inWb = await waitFor(p, () => !!document.querySelector('.monaco-workbench .part.statusbar'), 60000);
		const ex = await waitFor(p, () => [...document.querySelectorAll('.explorer-folders-view .monaco-list-row')].length > 0, 45000);
		ok('proxy: workbench renders through the proxy (IPC + remote websockets)', inWb && ex);
		await sleep(3000);
		await scmCheck(p, 'proxy');
		const sb = await p.evaluate(() => [...document.querySelectorAll('.part.statusbar .statusbar-item')].filter(e => e.offsetParent).map(e => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
		fs.writeFileSync(path.join(OUT, 'proxy-statusbar.json'), JSON.stringify(sb, null, 1));
		ok('proxy: status bar has the AllDe items (AI | 队列) and no Bridge MCP mode item (web hides the MCP connection)', sb.some(t => /AI \d+ \| 队列/.test(t)) && !sb.some(t => /MCP: /.test(t)), sb.join(' · ').slice(0, 300));
		await p.keyboard.press('Control+Shift+E').catch(() => { });
		if (FOLDER) {
			const info = await previewImage(p, async (t) => { await p.keyboard.press('Control+P'); await sleep(600); await p.keyboard.type(t); await sleep(1200); await p.keyboard.press('Enter'); await sleep(1500); });
			ok('proxy: webview renders on the same origin (/__webview/<id>/) with its image', info && info.img && info.origin === po, JSON.stringify(info));
		}
		await p.screenshot({ path: path.join(OUT, 'shot-proxy.png') }).catch(() => { });
	} catch (err) { ok('proxy: browser flow', false, String(err && err.message || err)); }
	fs.writeFileSync(path.join(OUT, 'proxy-console.log'), plog.join('\n') + '\n');
	await browser.close();
}

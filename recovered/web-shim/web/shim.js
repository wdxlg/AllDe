/* AllDe web-shim: stands in for Electron's preload (src/vs/base/parts/sandbox/electron-browser/preload.ts)
 * and for workbench.js, then imports the desktop workbench bundle unchanged.
 * Classic script on purpose: it must install the import map and URL hooks before any module loads. */
(function () {
	'use strict';
	// Plain-HTTP non-localhost support (e.g. http://<vps-ip>:17891/):
	// Browsers omit window.crypto.subtle outside secure contexts, which breaks VS Code's
	// webview parentOriginHash() before the iframe even mounts. Polyfill SHA-256 digest cleanly.
	if (typeof crypto !== 'undefined' && !crypto.subtle) {
		const K = new Uint32Array([
			0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
			0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
			0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
			0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
			0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
			0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
			0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
			0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
		]);
		const sha256 = (data) => {
			const src = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(0);
			const len = src.length, bitLen = len * 8;
			const padLen = ((len + 9 + 63) >> 6) << 6;
			const buf = new Uint8Array(padLen);
			buf.set(src); buf[len] = 0x80;
			const dv = new DataView(buf.buffer);
			dv.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
			dv.setUint32(padLen - 4, bitLen >>> 0, false);
			let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a, h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
			const w = new Uint32Array(64);
			for (let off = 0; off < padLen; off += 64) {
				for (let i = 0; i < 16; i++) { w[i] = dv.getUint32(off + i * 4, false); }
				for (let i = 16; i < 64; i++) {
					const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
					const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
					w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
				}
				let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
				for (let i = 0; i < 64; i++) {
					const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
					const ch = (e & f) ^ (~e & g);
					const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
					const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
					const maj = (a & b) ^ (a & c) ^ (b & c);
					const t2 = (S0 + maj) >>> 0;
					h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
				}
				h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
				h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
			}
			const out = new ArrayBuffer(32), odv = new DataView(out);
			[h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => odv.setUint32(i * 4, v, false));
			return out;
		};
		try {
			Object.defineProperty(crypto, 'subtle', {
				configurable: true,
				value: {
					digest(alg, data) {
						const name = (typeof alg === 'string' ? alg : alg && alg.name || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
						if (name !== 'SHA256') { return Promise.reject(new Error('Unsupported digest algorithm: ' + name)); }
						return Promise.resolve(sha256(data));
					}
				}
			});
		} catch { }
	}
	const T0 = performance.now();
	const origin = location.origin;
	// Browsers omit :443 / :80 from location.host, but the desktop resolver
	// requires host:port. The public origin is authoritative even behind a proxy.
	const publicPort = location.port || (location.protocol === 'https:' ? '443' : '80');
	const authority = `${location.hostname}:${publicPort}`;
	const errors = [];
	window.__ocShim = { t0: T0, errors, unhandled: {} };
	const note = (k) => { window.__ocShim.unhandled[k] = (window.__ocShim.unhandled[k] || 0) + 1; };
	function recordError(message) {
		if (errors.length >= 50) { errors.shift(); }
		errors.push(String(message).slice(0, 600));
	}
	window.addEventListener('error', e => recordError(e.message || e.error));
	window.addEventListener('unhandledrejection', e => recordError('unhandledrejection: ' + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));

	// ---- vscode-file:// and vscode-webview:// are Electron protocols; map them onto this origin ----
	let shimCfg = null; // config._shim once loaded
	// webviews: locally on <id>.localhost (own origin per webview); remotely (no wildcard DNS) on the
	// webview port of the same host, under /__webview/<id>/ (an origin separate from the workbench)
	const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
	let wvPort = Number(publicPort) + 2;
	// through the AllDe web remote proxy (tunnel, one origin) webviews stay on this origin under /__webview/<id>/
	const wvOrigin = () => shimCfg && shimCfg.sameOriginWebviews ? location.origin : `${location.protocol}//${location.hostname}:${wvPort}`;
	const VF = 'vscode-file://vscode-app/';
	const VR = 'vscode-remote-resource://';
	const rw = (u) => {
		if (typeof u !== 'string') { return u; }
		if (u.startsWith(VF)) { return origin + '/__vscode-file/' + u.slice(VF.length); }
		if (u.startsWith(VR)) { return location.protocol + '//' + u.slice(VR.length); }
		const m = /^vscode-webview:\/\/([^/]+)\/(.*)$/.exec(u);
		if (m) {
			if (shimCfg && shimCfg.sameOriginWebviews) { return `${location.origin}/__webview/${m[1]}/${m[2]}`; }
			return LOCAL ? `${location.protocol}//${m[1]}.localhost:${publicPort}/__webview/${m[2]}` : `${wvOrigin()}/__webview/${m[1]}/${m[2]}`;
		}
		return u;
	};
	// values may be TrustedScriptURL objects (AMD loader for xterm etc.), so compare their string form
	const rwAny = (v) => { if (v == null || (typeof v !== 'string' && typeof v !== 'object')) { return v; } const s = String(v); const r = rw(s); return r !== s ? r : v; };
	// New pages declare the map before modulepreload. Keep older templates usable.
	if (!document.getElementById('oc-file-imports')) {
		const im = document.createElement('script');
		im.type = 'importmap';
		im.textContent = JSON.stringify({ imports: { [VF]: origin + '/__vscode-file/' } });
		document.head.appendChild(im);
	}
	for (const [C, prop] of [[HTMLIFrameElement, 'src'], [HTMLImageElement, 'src'], [HTMLScriptElement, 'src'], [HTMLLinkElement, 'href'], [HTMLSourceElement, 'src'], [HTMLMediaElement, 'src']]) {
		const d = Object.getOwnPropertyDescriptor(C.prototype, prop);
		if (d && d.set) { Object.defineProperty(C.prototype, prop, { ...d, set(v) { d.set.call(this, rwAny(v)); } }); }
	}
	const setAttr = Element.prototype.setAttribute;
	Element.prototype.setAttribute = function (n, v) { if (n === 'src' || n === 'href') { v = rwAny(v); } return setAttr.call(this, n, v); };
	// URLs inside CSS text (font-face rules, icon backgrounds) use the same Electron schemes
	// (also the CSS-escaped form the workbench emits: vscode-file\:\/\/vscode-app\/...)
	const reVF = /vscode-file\\?:\\?\/\\?\/vscode-app\\?\//g, reVR = /vscode-remote-resource\\?:\\?\/\\?\//g;
	const rwCss = (t) => typeof t === 'string' && (t.includes('vscode-file') || t.includes('vscode-remote-resource')) ? t.replace(reVF, origin + '/__vscode-file/').replace(reVR, location.protocol + '//') : t;
	for (const prop of ['textContent', 'innerHTML', 'innerText']) {
		const d = Object.getOwnPropertyDescriptor(prop === 'textContent' ? Node.prototype : prop === 'innerText' ? HTMLElement.prototype : Element.prototype, prop);
		Object.defineProperty(HTMLStyleElement.prototype, prop, { ...d, set(v) { d.set.call(this, v == null ? v : rwCss(String(v))); } });
	}
	const ir = CSSStyleSheet.prototype.insertRule;
	CSSStyleSheet.prototype.insertRule = function (r, i) { return ir.call(this, rwCss(String(r)), i); };
	const NFF = window.FontFace;
	window.FontFace = function (f, src, d) { return new NFF(f, typeof src === 'string' ? rwCss(src) : src, d); };
	window.FontFace.prototype = NFF.prototype;
	const rpl = CSSStyleSheet.prototype.replace;
	CSSStyleSheet.prototype.replace = function (t) { return rpl.call(this, rwCss(t)); };
	const rs = CSSStyleSheet.prototype.replaceSync;
	CSSStyleSheet.prototype.replaceSync = function (t) { return rs.call(this, rwCss(t)); };
	const sp = CSSStyleDeclaration.prototype.setProperty;
	CSSStyleDeclaration.prototype.setProperty = function (n, v, p) { return sp.call(this, n, rwCss(v), p); };
	for (const prop of ['cssText', 'background', 'backgroundImage', 'maskImage', 'webkitMaskImage', 'mask', 'webkitMask', 'listStyleImage', 'content', 'borderImage', 'cursor']) {
		const d = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, prop);
		if (d && d.set) { Object.defineProperty(CSSStyleDeclaration.prototype, prop, { ...d, set(v) { d.set.call(this, rwCss(v)); } }); }
	}
	const appendData = Text.prototype.appendData;
	Text.prototype.appendData = function (t) { return appendData.call(this, rwCss(t)); };
	// Workers: the workbench starts them from a blob bootstrap that import()s a vscode-file:// URL.
	// Import maps do not apply inside workers, so rewrite the bootstrap text and patch fetch there too.
	const NW = window.Worker;
	const workerPrelude = `{const VF=${JSON.stringify(VF)},VR=${JSON.stringify(VR)},O=${JSON.stringify(origin)},P=${JSON.stringify(location.protocol)};` +
		`const rw=u=>typeof u!=='string'?u:u.startsWith(VF)?O+'/__vscode-file/'+u.slice(VF.length):u.startsWith(VR)?P+'//'+u.slice(VR.length):u;` +
		`const f=self.fetch.bind(self);self.fetch=(i,o)=>f(typeof i==='string'?rw(i):(i instanceof URL?rw(i.href):i),o);}\n`;
	window.Worker = function (u, o) {
		let s = typeof u === 'string' ? u : (u instanceof URL ? u.href : String(u));
		if (s.startsWith('blob:')) {
			try {
				const x = new XMLHttpRequest(); x.open('GET', s, false); x.send();
				s = URL.createObjectURL(new Blob([workerPrelude + rwCss(x.responseText)], { type: 'text/javascript' }));
			} catch (e) { console.warn('[web-shim] worker bootstrap rewrite failed', e); }
		} else { s = rw(s); }
		return new NW(s, o);
	};
	window.Worker.prototype = NW.prototype;
	// Catch-all for markup/attributes produced by other paths (innerHTML, markdown, ...)
	const fixAttr = (el, name) => {
		const value = el.getAttribute(name);
		if (!value || !value.includes('vscode-')) { return; }
		const next = name === 'style' ? rwCss(value) : rw(value);
		if (next !== value) { setAttr.call(el, name, next); }
	};
	const fixEl = (el) => {
		fixAttr(el, 'src'); fixAttr(el, 'href'); fixAttr(el, 'style');
		if (el.tagName === 'STYLE') {
			// --vscode-* variables are not URLs. Even assigning identical text creates a new
			// text node and would keep the mutation microtask queue alive forever.
			const text = el.textContent, next = rwCss(text);
			if (next !== text) { el.textContent = next; }
		}
	};
	const urlSelector = '[src^="vscode-"],[href^="vscode-"],[style*="vscode-file"],[style*="vscode-remote-resource"],style';
	new MutationObserver((recs) => {
		const added = new Set(), styles = new Set();
		for (const r of recs) {
			if (r.type === 'attributes') {
				if (r.attributeName === 'style') { styles.add(r.target); }
				else if (r.target.isConnected) { fixAttr(r.target, r.attributeName); }
				continue;
			}
			if (r.target.tagName === 'STYLE') { added.add(r.target); continue; }
			for (const n of r.addedNodes) { if (n.nodeType === 1) { added.add(n); } }
		}
		for (const el of styles) { if (el.isConnected && !added.has(el)) { fixAttr(el, 'style'); } }
		// A single render can attach both a container and hundreds of its descendants.
		for (const el of added) {
			if (!el.isConnected) { continue; }
			let parent = el.parentElement;
			while (parent && !added.has(parent)) { parent = parent.parentElement; }
			if (parent) { continue; }
			fixEl(el);
			if (el.childElementCount) {
				for (const child of el.querySelectorAll(urlSelector)) { fixEl(child); }
			}
		}
	}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'href', 'style'] });
	const nf = window.fetch.bind(window);
	window.fetch = (i, o) => nf(typeof i === 'string' ? rw(i) : (i instanceof URL ? rw(i.href) : i), o);

	// Webview iframes now live on http://<hash>.localhost:<port>; the host checks their messages against
	// the Electron origin vscode-webview://<hash>, so report that origin for messages from those frames.
	const mo = Object.getOwnPropertyDescriptor(MessageEvent.prototype, 'origin');
	Object.defineProperty(MessageEvent.prototype, 'origin', {
		...mo, get() {
			const o = mo.get.call(this);
			const m = /^https?:\/\/([a-z0-9]+)\.localhost(?::\d+)?$/.exec(o);
			if (m) { return 'vscode-webview://' + m[1]; }
			if ((!LOCAL || (shimCfg && shimCfg.sameOriginWebviews)) && o === wvOrigin() && this.source) {
				for (const f of document.querySelectorAll('iframe')) {
					if (f.contentWindow === this.source) { const x = /\/__webview\/([a-z0-9]+)\//.exec(f.src); if (x) { return 'vscode-webview://' + x[1]; } }
				}
			}
			return o;
		}
	});

	// ---- remote handshake: the official server runs with a connection token and checks the client commit.
	// The workbench (no resolver) sends the placeholder token "000…0" and AllDe's own commit; swap both in
	// place (same length) in the first messages of each remote socket. Nothing else is touched.
	const TE = new TextEncoder(), TD = new TextDecoder();
	function patchBytes(u8, from, to) {
		const f = TE.encode(from), t = TE.encode(to);
		if (f.length !== t.length) { return false; }
		outer: for (let i = 0; i <= u8.length - f.length; i++) { for (let j = 0; j < f.length; j++) { if (u8[i + j] !== f[j]) { continue outer; } } u8.set(t, i); return true; }
		return false;
	}
	const wsSend = WebSocket.prototype.send;
	WebSocket.prototype.send = function (d) {
		// handshake (auth, connectionType) and the extension host init data (also checks the commit)
		if (shimCfg && !this.__ocDone && !String(this.url).includes('/__ipc')) {
			this.__ocN = (this.__ocN || 0) + 1;
			const u8 = d instanceof ArrayBuffer ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength) : null;
			if (u8) {
				const head = u8.subarray(0, 4096);
				const c = new Uint8Array(head);
				let ch = false;
				if (shimCfg.serverToken && !this.__ocAuth) { if (patchBytes(c, '"auth":"00000000000000000000"', `"auth":"${shimCfg.serverToken}"`)) { ch = true; this.__ocAuth = true; } }
				if (shimCfg.commit && shimCfg.serverCommit && shimCfg.commit !== shimCfg.serverCommit) { ch = patchBytes(c, `"commit":"${shimCfg.commit}"`, `"commit":"${shimCfg.serverCommit}"`) || ch; }
				if (ch) { const n = new Uint8Array(u8.length); n.set(u8); n.set(c, 0); d = n; }
			}
			if (this.__ocN >= 40) { this.__ocDone = true; }
		}
		return wsSend.call(this, d);
	};

	// ---- browser-side main-process calls: clipboard, external links, new windows, dialogs (fallbacks).
	// These must act on the browser's machine, not on the server, so they are answered in the page.
	function vqlW(out, n) { do { let b = n & 0x7f; n = n >>> 7; if (n) { b |= 0x80; } out.push(b); } while (n); }
	function serW(out, v) {
		if (v === undefined) { out.push(0); }
		else if (typeof v === 'string') { const b = TE.encode(v); out.push(1); vqlW(out, b.length); for (const x of b) { out.push(x); } }
		else if (v instanceof Uint8Array) { out.push(3); vqlW(out, v.length); for (const x of v) { out.push(x); } }
		else if (Array.isArray(v)) { out.push(4); vqlW(out, v.length); for (const e of v) { serW(out, e); } }
		else if (typeof v === 'number' && (v | 0) === v && v >= 0) { out.push(6); vqlW(out, v); }
		else { const b = TE.encode(JSON.stringify(v === null ? null : v)); out.push(5); vqlW(out, b.length); for (const x of b) { out.push(x); } }
	}
	function encodeMsg(header, body) { const out = []; serW(out, header); serW(out, body); return new Uint8Array(out); }
	function decodeMsg(u8) {
		let o = 0;
		const vql = () => { let v = 0; for (let n = 0; ; n += 7) { const x = u8[o++]; v |= (x & 0x7f) << n; if (!(x & 0x80)) { return v; } } };
		const des = () => {
			const t = u8[o++];
			switch (t) {
				case 0: return undefined;
				case 1: { const l = vql(); const s = TD.decode(u8.subarray(o, o + l)); o += l; return s; }
				case 2: case 3: { const l = vql(); const b = u8.slice(o, o + l); o += l; return b; }
				case 4: { const n = vql(); const a = []; for (let i = 0; i < n; i++) { a.push(des()); } return a; }
				case 5: { const l = vql(); const s = TD.decode(u8.subarray(o, o + l)); o += l; return JSON.parse(s); }
				case 6: return vql();
				default: throw new Error('ipc type ' + t);
			}
		};
		const header = des();
		return { header, body: o < u8.length ? des() : undefined };
	}
	const mem = { text: '', find: '', buffers: new Map() };
	async function clipWrite(text) {
		mem.text = text;
		try { await navigator.clipboard.writeText(text); return; } catch { }
		const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
		const prev = document.activeElement; document.body.appendChild(ta); ta.select();
		try { document.execCommand('copy'); } catch { } ta.remove(); if (prev && prev.focus) { prev.focus(); }
	}
	async function clipRead() { try { return await navigator.clipboard.readText(); } catch { return mem.text; } }
	function uriToFolderParam(u) {
		if (!u) { return ''; }
		let p = decodeURIComponent(u.path || '').replace(/^\/+/, '/');
		if (/^\/[a-zA-Z]:/.test(p)) { p = p.slice(1); }
		return p;
	}
	const openTab = (url) => { const w = window.open(url, '_blank', 'noopener'); return !!w; };
	const LOCAL_HOST = {
		writeClipboardText: (a) => clipWrite(String(a[1] ?? '')),
		readClipboardText: () => clipRead(),
		writeClipboardFindText: (a) => { mem.find = String(a[1] ?? ''); },
		readClipboardFindText: () => mem.find,
		writeClipboardBuffer: (a) => { mem.buffers.set(a[1], a[2]); },
		readClipboardBuffer: (a) => mem.buffers.get(a[1]) || new Uint8Array(0),
		hasClipboard: (a) => mem.buffers.has(a[1]),
		async readImage() {
			try {
				for (const it of await navigator.clipboard.read()) { const t = it.types.find(x => x.startsWith('image/')); if (t) { return new Uint8Array(await (await it.getType(t)).arrayBuffer()); } }
			} catch { }
			return new Uint8Array(0);
		},
		async triggerPaste() {
			// menu "Paste": deliver the clipboard text as a paste event to the focused element
			const text = await clipRead();
			const el = document.activeElement || document.body;
			const dt = new DataTransfer(); dt.setData('text/plain', text);
			el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
		},
		openExternal: (a) => { const url = String(a[1] || ''); if (!/^(https?|mailto|ftp):/i.test(url)) { return false; } openTab(url); return true; },
		showItemInFolder: () => undefined,
		openWindow: (a) => {
			const toOpen = Array.isArray(a[1]) ? a[1] : [];
			const opts = a[2] || {};
			const forceNew = !!opts.forceNewWindow && !opts.forceReuseWindow;
			const urls = [];
			for (const o of toOpen) {
				const f = uriToFolderParam(o && (o.folderUri || o.workspaceUri));
				if (f) { urls.push('/?folder=' + encodeURIComponent(f)); }
			}
			if (!urls.length) {
				if (forceNew) { if (!openTab('/')) { location.assign('/'); } }
				else { location.assign('/'); }
				return;
			}
			if (!forceNew && urls.length === 1) {
				location.assign(urls[0]);
				return;
			}
			for (let i = 0; i < urls.length; i++) {
				if (!openTab(urls[i]) && i === 0) { location.assign(urls[i]); }
			}
		},
		newWindowTab: () => { openTab('/'); },
		reload: () => { location.reload(); },
		relaunch: () => { location.reload(); },
		closeWindow: () => { window.close(); },
		quit: () => { window.close(); },
		showMessageBox: (a) => {
			const o = a[1] || {};
			const text = [o.title, o.message, o.detail].filter(Boolean).join('\n\n');
			const buttons = o.buttons || [];
			if (buttons.length <= 1) { window.alert(text); return { response: 0, checkboxChecked: false }; }
			const yes = window.confirm(text + '\n\n[' + buttons[0] + ']');
			const cancel = typeof o.cancelId === 'number' ? o.cancelId : buttons.length - 1;
			return { response: yes ? 0 : cancel, checkboxChecked: false };
		},
		showOpenDialog: (a) => {
			const o = a[1] || {};
			const p = window.prompt(o.title || o.message || 'Path', o.defaultPath || '');
			return p ? { canceled: false, filePaths: [p] } : { canceled: true, filePaths: [] };
		},
		showSaveDialog: (a) => {
			const o = a[1] || {};
			const p = window.prompt(o.title || o.message || 'Save as', o.defaultPath || '');
			return p ? { canceled: false, filePath: p } : { canceled: true };
		},
		toggleDevTools: () => undefined, openDevTools: () => undefined,
		setDocumentEdited: () => undefined, setRepresentedFilename: () => undefined
	};
	window.__ocShim.local = LOCAL_HOST;
	function interceptMain(u8) {
		// [Array(4), Int 100 (request) ...] — peek before decoding anything
		if (u8.length < 4 || u8[0] !== 4 || u8[2] !== 6 || u8[3] !== 100) { return false; }
		let msg;
		try { msg = decodeMsg(u8); } catch { return false; }
		const [, id, ch, name] = msg.header;
		if (ch !== 'nativeHost' || !Object.prototype.hasOwnProperty.call(LOCAL_HOST, name)) { return false; }
		window.__ocShim.localCalls[name] = (window.__ocShim.localCalls[name] || 0) + 1;
		Promise.resolve().then(() => LOCAL_HOST[name](Array.isArray(msg.body) ? msg.body : [undefined, msg.body]))
			.then((r) => fire('vscode:message', encodeMsg([201, id], r)),
				(e) => fire('vscode:message', encodeMsg([202, id], { message: String(e && e.message || e), name: 'Error', stack: [] })));
		return true;
	}
	window.__ocShim.localCalls = {};

	// Ctrl+V / Shift+Insert in text fields: let the browser paste natively (the desktop keybinding would ask
	// the main process to paste, which cannot reach the browser's clipboard without a permission prompt)
	window.addEventListener('keydown', (e) => {
		const paste = (e.key === 'v' || e.key === 'V') && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey || e.key === 'Insert' && e.shiftKey && !e.ctrlKey;
		if (!paste) { return; }
		const t = e.target;
		if (t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable || (t.classList && t.classList.contains('native-edit-context')))) { e.stopImmediatePropagation(); }
	}, true);

	// ---- ipcRenderer ----
	const listeners = new Map();
	const fire = (ch, ...a) => { for (const f of [...(listeners.get(ch) || [])]) { try { f({ sender: undefined, ports: [] }, ...a); } catch (e) { console.error('[web-shim] listener', ch, e); } } };
	const wsUrl = (kind) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/__ipc?kind=${encodeURIComponent(kind)}`;
	let mainWs = null; const mainQueue = [];
	// hark-web-reconnect-r3-20261129 / hark-web-r4-20261129: the main IPC socket reconnects with backoff when the tunnel / proxy
	// drops it. On reconnect: the initial context message, the active listen subscriptions and the active file watches
	// (localFilesystem watch / universal watcher) are sent again, so file changes keep arriving; only idempotent reads that were
	// still waiting are re-sent. A write / delete / rename / other call that may or may not have run is never re-sent: it fails
	// with "result unknown" so nothing is done twice. A file read stream cut by the drop ends with an error. If the session was
	// revoked (close code 4401, or /__shim/session answers 401/403) the page stops reconnecting and goes to the sign-in page.
	/* ipc-replay:begin */
	const ipcReplay = (function () {
		const te = new TextEncoder(), td = new TextDecoder();
		// header of a VS Code IPC message ([type, id, channel?, name?]) without decoding the body; null if not a request header
		function header(u8) {
			try {
				let o = 0;
				const vq = () => { let v = 0; for (let n = 0; n < 35; n += 7) { const x = u8[o++]; if (x === undefined) { throw 0; } v |= (x & 0x7f) << n; if (!(x & 0x80)) { return v >>> 0; } } throw 0; };
				if (u8[o++] !== 4) { return null; }
				const n = vq(), out = [];
				for (let i = 0; i < n && i < 4; i++) {
					const t = u8[o++];
					if (t === 6) { out.push(vq()); } else if (t === 1) { const l = vq(); if (o + l > u8.length) { return null; } out.push(td.decode(u8.subarray(o, o + l))); o += l; } else if (t === 0) { out.push(undefined); } else { return null; }
				}
				return { h: out, end: n <= 4 ? o : -1 };
			} catch { return null; }
		}
		// reads that can safely run twice (anything else might have changed something already)
		const READS = {
			localFilesystem: /^(stat|readdir|readFile|realpath|watch|unwatch)$/,
			watcher: /^(watch|stop|setVerboseLogging)$/
		};
		const GENERIC_READ = /^(get|read|list|has|is|resolve|stat|exists|lookup|query|find|search|fetch)([A-Z_]|$)/;
		function replayable(ch, name) {
			if (typeof ch !== 'string' || typeof name !== 'string') { return false; }
			if (READS[ch]) { return READS[ch].test(name); }
			return GENERIC_READ.test(name);
		}
		function vqlW(out, n) { do { let b = n & 0x7f; n = n >>> 7; if (n) { b |= 0x80; } out.push(b); } while (n); }
		function ser(out, v) {
			if (v === undefined) { out.push(0); } else if (typeof v === 'string') { const b = te.encode(v); out.push(1); vqlW(out, b.length); for (const x of b) { out.push(x); } } else if (Array.isArray(v)) { out.push(4); vqlW(out, v.length); for (const e of v) { ser(out, e); } } else if (typeof v === 'number' && (v | 0) === v && v >= 0) { out.push(6); vqlW(out, v); } else { const b = te.encode(JSON.stringify(v === null ? null : v)); out.push(5); vqlW(out, b.length); for (const x of b) { out.push(x); } }
		}
		const msg = (hdr, body) => { const out = []; ser(out, hdr); ser(out, body); return new Uint8Array(out); };
		const UNKNOWN = '与 AllDe 的连接中断，这个操作的结果未知（没有自动重做，避免重复写入/删除/改名），请检查后再试。';
		const errorReply = (id, text) => msg([202, id], { message: text || UNKNOWN, name: 'Error', stack: [] });
		const streamEnd = (id) => [msg([204, id], { message: '连接中断，文件读取未完成', name: 'Unavailable (FileSystemError)', stack: '', code: 'Unavailable' }), msg([204, id], 'end')];
		// st = { calls: Map(id -> {u8, ch, name}), listens: Map(id -> {u8, ch, name}), watches: Map(key -> {u8, id}) }
		// -> { send: [u8] to the new socket, local: [u8] answered to the workbench, swallow: Set(ids whose replies to drop) }
		function planReplay(st) {
			const send = [], local = [], swallow = new Set();
			for (const [id, l] of [...st.listens]) {
				if (l.ch === 'localFilesystem' && l.name === 'readFileStream') { st.listens.delete(id); local.push(...streamEnd(id)); continue; }
				send.push(l.u8);
			}
			for (const w of st.watches.values()) { if (!st.calls.has(w.id)) { send.push(w.u8); swallow.add(w.id); } }
			for (const [id, c] of [...st.calls]) {
				if (replayable(c.ch, c.name)) { send.push(c.u8); continue; }
				st.calls.delete(id); local.push(errorReply(id));
			}
			return { send, local, swallow };
		}
		// hark-r5-web-20261129: every reply that settles a call — 201 PromiseSuccess, 202 PromiseError and 203 PromiseErrorObj
		// (an error thrown as a plain value) — ends the pending call; 203 used to be missed, so such a call stayed "pending" and was
		// replayed or answered a second time ("result unknown") after a reconnect.
		function settledId(u8) {
			if (!(u8 && u8.length >= 4 && u8[0] === 4 && u8[2] === 6 && (u8[3] === 201 || u8[3] === 202 || u8[3] === 203))) { return undefined; }
			const p = header(u8); return p && p.h.length >= 2 && (p.h[0] === 201 || p.h[0] === 202 || p.h[0] === 203) ? p.h[1] : undefined;
		}
		return { header, replayable, planReplay, errorReply, streamEnd, msg, settledId };
	})();
	/* ipc-replay:end */
	let mainCtx = null, mainOpened = false, mainClosing = false, mainRetry = 0, mainTimer = 0, mainSwallow = new Set();
	const mainListens = new Map(), mainCalls = new Map(), mainWatches = new Map();
	function trackOut(u8) {
		if (mainCtx === null && !(u8.length > 1 && u8[0] === 4)) { mainCtx = u8; return; }
		const p = ipcReplay.header(u8); if (!p || p.h.length < 2) { return; }
		const [t, id, ch, name] = p.h;
		if (t === 100) {
			mainCalls.set(id, { u8, ch, name });
			// remember active file watches: they are calls that resolve at once, but must be set up again on a new connection
			if ((ch === 'localFilesystem' && (name === 'watch' || name === 'unwatch')) || (ch === 'watcher' && (name === 'watch' || name === 'stop'))) {
				let body; try { body = decodeMsg(u8).body; } catch { body = undefined; }
				if (ch === 'watcher') { if (name === 'watch') { mainWatches.set('watcher', { u8, id }); } else { mainWatches.delete('watcher'); } }
				else if (Array.isArray(body)) { const key = 'fs|' + body[0] + '|' + body[1]; if (name === 'watch') { mainWatches.set(key, { u8, id }); } else { mainWatches.delete(key); } }
			}
		} else if (t === 102) { mainListens.set(id, { u8, ch, name }); }
		else if (t === 103) { mainListens.delete(id); }
	}
	function mainBanner(text) {
		let bar = document.querySelector('.oc-web-reconnect');
		if (!text) { if (bar) { bar.remove(); } return; }
		if (!bar) { bar = document.createElement('div'); bar.className = 'oc-web-reconnect'; Object.assign(bar.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 100000, padding: '6px 14px', borderRadius: '4px', background: 'var(--vscode-notifications-background, #252526)', color: 'var(--vscode-notifications-foreground, #ccc)', border: '1px solid var(--vscode-notifications-border, #444)', font: '12px system-ui, "Microsoft YaHei", sans-serif' }); document.body.appendChild(bar); }
		bar.textContent = text;
	}
	// hark-web-r4-20261129: 401/403 from the session probe = signed out / web turned off for this address (x-oc-session: revoked)
	async function sessionGone() {
		try { const r = await fetch('/__shim/session', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) }); return r.status === 401 || r.status === 403 || r.headers.get('x-oc-session') === 'revoked'; } catch { return false; }
	}
	function toLogin() { mainClosing = true; clearTimeout(mainTimer); mainTimer = 0; mainBanner('登录已失效或网页端已关闭，正在转到登录页…'); location.href = '/__login'; }
	function scheduleMain() {
		if (mainClosing || mainTimer) { return; }
		const wait = Math.min(30000, 1000 * Math.pow(2, Math.min(mainRetry, 5)));
		mainRetry++;
		mainBanner('与 AllDe 的连接中断，正在重连…');
		mainTimer = setTimeout(async () => { const gone = await sessionGone(); mainTimer = 0; if (mainClosing) { return; } if (gone) { toLogin(); return; } openMain(); }, wait);
	}
	function openMain() {
		const ws = new WebSocket(wsUrl('main'));
		mainWs = ws;
		ws.binaryType = 'arraybuffer';
		const again = mainOpened;
		let initSeen = false;
		ws.onopen = () => {
			mainRetry = 0; mainBanner('');
			if (again) {
				if (mainCtx) { ws.send(mainCtx); }
				const plan = ipcReplay.planReplay({ calls: mainCalls, listens: mainListens, watches: mainWatches });
				for (const id of plan.swallow) { mainSwallow.add(id); }
				for (const u8 of plan.send) { ws.send(u8); }
				for (const u8 of plan.local) { fire('vscode:message', u8); }
			}
			mainOpened = true;
			while (mainQueue.length) { const u8 = mainQueue.shift(); trackOut(u8); ws.send(u8); }
		};
		ws.onmessage = (e) => {
			const u8 = new Uint8Array(e.data);
			if (u8.length >= 4 && u8[0] === 4 && u8[2] === 6) {
				if (u8[3] === 200 && again && !initSeen) { initSeen = true; return; } // second Initialize after a reconnect
				const id = ipcReplay.settledId(u8); if (id !== undefined) { mainCalls.delete(id); if (mainSwallow.delete(id)) { return; } }
			}
			fire('vscode:message', u8);
		};
		ws.onclose = (e) => {
			if (mainWs !== ws) { return; }
			console.warn('[web-shim] main IPC socket closed', e && e.code); recordError('main IPC socket closed');
			if (e && (e.code === 4401 || e.code === 4403)) { toLogin(); return; } // session ended on the server: do not reconnect
			if (!mainClosing) { scheduleMain(); }
		};
	}
	const toU8 = (b) => b instanceof Uint8Array ? b : new Uint8Array(b);
	const ipcRenderer = {
		send(ch, ...a) {
			switch (ch) {
				case 'vscode:hello': openMain(); return;
				case 'vscode:message': { const u8 = toU8(a[0]); if (interceptMain(u8)) { return; } if (mainWs && mainWs.readyState === 1) { trackOut(u8); mainWs.send(u8); } else { mainQueue.push(u8); } return; }
				case 'vscode:reloadWindow': location.reload(); return;
				case 'vscode:disconnect': mainClosing = true; if (mainWs) { mainWs.close(); } return;
			}
			note('send:' + ch); // e.g. port requests (answered in ipcMessagePort.acquire), devtools toggles
		},
		invoke(ch, ...a) {
			switch (ch) {
				case 'vscode:fetchShellEnv': return Promise.resolve({});
				case 'vscode:notifyZoomLevel': return Promise.resolve();
				case 'vscode:registerAuxiliaryWindow': return Promise.resolve(1000 + Math.floor(Math.random() * 1000));
			}
			note('invoke:' + ch);
			return Promise.resolve(undefined);
		},
		on(ch, f) { if (!listeners.has(ch)) { listeners.set(ch, []); } listeners.get(ch).push(f); return this; },
		once(ch, f) { const w = (...a) => { this.removeListener(ch, w); f(...a); }; return this.on(ch, w); },
		removeListener(ch, f) { const l = listeners.get(ch); if (l) { const i = l.indexOf(f); if (i >= 0) { l.splice(i, 1); } } return this; },
	};
	ipcRenderer.off = ipcRenderer.removeListener;

	// ---- MessagePorts (shared process, pty host, utility workers, local extension host) ----
	function bridgePort(port, kind) {
		const ws = new WebSocket(wsUrl(kind));
		ws.binaryType = 'arraybuffer';
		const q = [];
		ws.onopen = () => { while (q.length) { ws.send(q.shift()); } };
		ws.onmessage = (e) => port.postMessage(new Uint8Array(e.data));
		port.onmessage = (e) => { const u8 = toU8(e.data); if (ws.readyState === 1) { ws.send(u8); } else { q.push(u8); } };
		port.start();
	}
	// The desktop workbench always starts a local (Node) extension host. In the browser there is none:
	// this fake host completes the Ready/Initialized handshake and answers every RPC with an empty reply,
	// so nothing waits on it. Real extensions (incl. AllDe) run in the remote/server extension host.
	// Calls the main thread makes on every extension host and whose reply it reads as an array
// (e.g. ExtHostSaveParticipant: values.every(...)); everything else gets an empty reply.
const FAKE_REPLIES = { $participateInSave: '[]' };
// request layout: type u8, req u32, rpcId u8, method (u8 length + utf8), args
const rpcMethod = (d) => d.length > 7 ? new TextDecoder().decode(d.subarray(7, 7 + d[6])) : '';
const replyJson = (req, js) => { const b = new TextEncoder().encode(js); const o = new Uint8Array(9 + b.length); o[0] = 9; o.set(req, 1); new DataView(o.buffer).setUint32(5, b.length); o.set(b, 9); return o; };
function fakeExtHost(port) {
		let gotInit = false;
		port.onmessage = (e) => {
			const d = toU8(e.data);
			if (!gotInit) { gotInit = true; port.postMessage(Uint8Array.of(1)); return; } // Initialized
			const t = d[0];
			if (t >= 1 && t <= 4 && d.length >= 5) {
				const req = d.subarray(1, 5);
				port.postMessage(Uint8Array.of(5, ...req)); // Acknowledged
				const js = FAKE_REPLIES[rpcMethod(d)]; port.postMessage(js === undefined ? Uint8Array.of(7, ...req) : replyJson(req, js)); // ReplyOKEmpty / ReplyOKJSON
			}
		};
		port.start();
		setTimeout(() => port.postMessage(Uint8Array.of(2)), 0); // Ready
	}
	const ipcMessagePort = {
		acquire(responseChannel, nonce) {
			const mc = new MessageChannel();
			if (responseChannel === 'vscode:startExtensionHostMessagePortResult') { fakeExtHost(mc.port2); }
			else { bridgePort(mc.port2, responseChannel.replace(/^vscode:/, '')); }
			setTimeout(() => window.postMessage(nonce, '*', [mc.port1]), 0);
		}
	};

	function hideSplash() {
		const sp = document.getElementById('oc-boot-splash');
		if (!sp) { return; }
		sp.classList.add('done');
		setTimeout(() => { try { sp.remove(); } catch { } }, 180);
	}
	async function readBootJson(url, timeout) {
		const controller = new AbortController();
		const timer = setTimeout(() => controller.abort(), timeout);
		try {
			const r = await fetch(url, { credentials: 'same-origin', signal: controller.signal });
			if (!r.ok) { throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status }); }
			return await r.json();
		} finally { clearTimeout(timer); }
	}
	async function loadMessages(nls) {
		if (!nls?.messagesUrl) { return nls; }
		try {
			const messages = await readBootJson(nls.messagesUrl, 45000);
			if (!Array.isArray(messages) || !messages.length) { throw new Error('empty message table'); }
			return { messages, language: nls.language };
		} catch (e) {
			if (e.status === 401 || e.status === 403) { throw e; }
			// A publish or locale change can invalidate the table between HTML and fetch.
			recordError('UI messages fallback: ' + e.message);
			const messages = await readBootJson('/__app/out/nls.messages.json', 30000);
			if (!Array.isArray(messages) || !messages.length) { throw new Error('界面语言资源不可用'); }
			return { messages, language: 'en' };
		}
	}
	async function waitForRemote(sh) {
		if (!sh.remoteState || sh.remoteState === 'ready' || sh.remoteState === 'disabled') { return; }
		const end = Date.now() + 180000;
		const message = document.querySelector('#oc-boot-splash .message');
		let delay = 250;
		while (Date.now() < end) {
			if (message) { message.textContent = sh.remoteState === 'installing' ? '正在准备首次运行需要的远程扩展服务…' : '正在连接远程扩展服务…'; }
			let status;
			try {
				status = await readBootJson('/__shim/remote-status', 10000);
			} catch (error) {
				// Allow short proxy outages during an update, but never retry a
				// revoked session or a permanent protocol failure.
				if (![502, 503, 504].includes(error.status) && error.name !== 'AbortError' && !(error instanceof TypeError)) { throw error; }
				status = { state: 'starting' };
			}
			if (status.state === 'ready') {
				sh.serverCommit = status.commit || sh.serverCommit;
				return;
			}
			if (status.state === 'failed') { throw new Error('远程扩展服务未能启动，请检查主机上的 web-shim.log 和 vscode-server.log 后重试。'); }
			sh.remoteState = status.state;
			await new Promise(resolve => setTimeout(resolve, delay));
			delay = Math.min(delay * 2, 2000);
		}
		throw new Error('等待远程扩展服务超时，请检查主机网络和服务状态。');
	}
	async function boot() {
		let cfgRaw = window.__OC_BOOT_CONFIG__;
		if (cfgRaw !== undefined) {
			try { delete window.__OC_BOOT_CONFIG__; } catch { window.__OC_BOOT_CONFIG__ = undefined; }
		} else {
			cfgRaw = await readBootJson('/__shim/config.json' + location.search, 30000);
		}
		const cfg = typeof cfgRaw === 'string' ? JSON.parse(cfgRaw) : cfgRaw;
		cfg.remoteAuthority = authority;
		if (cfg.workspace?.uri?.scheme === 'vscode-remote') { cfg.workspace.uri.authority = authority; }
		const sh = cfg._shim || {};
		const urls = sh.assetUrls || {};
		const wbJsUrl = urls.workbenchJs || '/__app/out/vs/workbench/workbench.desktop.main.js';
		[cfg.nls] = await Promise.all([loadMessages(cfg.nls), waitForRemote(sh)]);
		shimCfg = sh;
		if (sh.webviewPort) { wvPort = sh.webviewPort; }
		const env = {};
		window.vscode = {
			ipcRenderer,
			ipcMessagePort,
			webFrame: { setZoomLevel(level) { document.documentElement.style.zoom = String(Math.pow(1.2, level || 0)); } },
			webUtils: { getPathForFile() { return ''; } },
			process: {
				platform: sh.platform || 'win32', arch: sh.arch || 'x64', env, type: 'renderer', execPath: cfg.execPath,
				versions: { node: sh.node || '22', chrome: (/Chrome\/([\d.]+)/.exec(navigator.userAgent) || [])[1] || '', electron: 'web-shim' },
				cwd() { return cfg.homeDir; },
				shellEnv() { return Promise.resolve({ ...env }); },
				getProcessMemoryInfo() { return Promise.resolve({ private: 0, residentSet: 0, shared: 0 }); },
				on() { }
			},
			context: { configuration() { return cfg; }, resolveConfiguration() { return Promise.resolve(cfg); } }
		};
		Object.defineProperty(window, 'vscodeWindowId', { get: () => cfg.windowId });

		// what workbench.js does before importing the bundle
		globalThis._VSCODE_NLS_MESSAGES = cfg.nls.messages;
		globalThis._VSCODE_NLS_LANGUAGE = cfg.nls.language;
		document.documentElement.setAttribute('lang', cfg.nls.language || 'en');
		// same root as desktop (vscode-file://vscode-app/<appRoot>/out/), so FileAccess.asFileUri() still
		// yields real file paths (builtin extensions, appRoot); browser loads are mapped by rw()/import map
		globalThis._VSCODE_FILE_ROOT = VF + cfg.appRoot.replace(/\\/g, '/').replace(/^\//, '') + '/out/';
		globalThis._VSCODE_PRODUCT_JSON = { ...cfg.product };
		document.documentElement.classList.add('oc-web');
		document.body.classList.add('oc-web');
		installCustomize(sh.customize);

		performance.mark('code/willLoadWorkbenchMain');
		const wb = await import(wbJsUrl);
		performance.mark('code/didLoadWorkbenchMain');
		window.__ocShim.tImported = performance.now() - T0;
		// DesktopMain.open resolves after Workbench.startup; propagate rejection instead of
		// polling for optional DOM parts every 20 ms (forever on a failed startup).
		await wb.main(cfg);
		window.__ocShim.tFirstRender = performance.now() - T0;
		hideSplash();

		// web-only overlay (customisation layer); never shipped to the desktop app
		let css = document.querySelector('link[data-oc-overlay-css]');
		if (!css) {
			css = document.createElement('link'); css.rel = 'stylesheet'; css.href = urls.overlayCss || '/__overlay/web.css';
			document.head.appendChild(css);
		}
		const js = document.createElement('script'); js.src = urls.overlayJs || '/__overlay/web.js'; document.body.appendChild(js);
		watchChanges(css, sh.sigs || {});

		report();
	}
	// web-only customisation (overlay/customize.json, flattened by the server): window.__ocWebHide answers the hooks
	// server.cjs puts into the served bundle (menus + command palette, status bar, views, Settings editor, AllDe
	// settings sections, editors that never open, command redirects and renames); css selectors go into a constructed
	// stylesheet before the workbench renders
	function installCustomize(c) {
		if (!c) { return; }
		const glob = (list) => {
			const l = (list || []).filter(x => typeof x === 'string' && x);
			return l.length ? new RegExp('^(?:' + l.map(p => p.split('*').map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')).join('|') + ')$', 'i') : null;
		};
		const cmd = glob(c.commands), title = glob(c.commandTitles), menu = glob(c.menus), sb = glob(c.statusbar), view = glob(c.views), setting = glob(c.settings), section = glob(c.sections), editor = glob(c.editors);
		const lower = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k.toLowerCase(), v]));
		const redirects = lower(c.redirects), renames = lower(c.renames);
		const hasRenames = Object.keys(renames).length > 0;
		const hit = (re, s) => !!re && typeof s === 'string' && re.test(s);
		const label = (t) => typeof t === 'string' ? t : t && typeof t === 'object' ? t.value : undefined;
		const names = Object.entries(c.editorNames || {}).map(([p, n]) => [glob([p]), n]);
		const hidden = { commands: new Set(), menus: new Set(), statusbar: new Set(), views: new Set(), settings: new Set(), sections: new Set(), editors: new Set(), redirects: new Set() };
		const no = (kind, id) => { hidden[kind].add(id); return false; };
		window.__ocShim.hidden = hidden;
		window.__ocWebHide = {
			menuItems(id, items) {
				if (!cmd && !title && !menu && !hasRenames) { return items; }
				if (id && hit(menu, id.id)) { hidden.menus.add(id.id); return []; }
				const kept = items.filter(it => {
					if (it.command && (hit(cmd, it.command.id) || hit(title, label(it.command.title)) || hit(title, label(it.command.shortTitle)))) { return no('commands', it.command.id); }
					if (it.submenu && hit(menu, it.submenu.id)) { return no('menus', it.submenu.id); }
					return true;
				});
				if (!hasRenames) { return kept; }
				return kept.map(it => {
					const t = it.command && typeof it.command.id === 'string' && renames[it.command.id.toLowerCase()];
					return typeof t === 'string' ? { ...it, command: { ...it.command, title: { value: t, original: t } } } : it;
				});
			},
			// an editor (EditorInput or its type id) that never opens in the web
			blockEditor(e) {
				const t = typeof e === 'string' ? e : e && e.typeId;
				if (hit(editor, t)) { hidden.editors.add(t); return true; }
				return false;
			},
			// false stops a desktop-only action; preserve callers targeting the model manager.
			redirect(id, args) {
				if (hit(cmd, id)) {
					if (id === 'aiCustomization.openManagementEditor' && args?.[0] === 'models') { return ['allde.manageProviders']; }
					if (/^(?:aiCustomization\.openManagementEditor|allde\.(?:mcp\.|bridgePage\.|bridge\.|pageToggle\.mcp$)|workbench\.action\.chat\.openAllDeBridgeSession$)/i.test(id)) { return false; }
				}
				const r = typeof id === 'string' && redirects[id.toLowerCase()];
				if (!Array.isArray(r)) { return undefined; }
				hidden.redirects.add(id);
				return r;
			},
			statusbar(entry, id) {
				const c = entry && entry.command;
				const cid = typeof c === 'string' ? c : c && c.id;
				if (hit(sb, id) || hit(sb, entry && entry.name) || hit(cmd, cid)) { hidden.statusbar.add(id); return true; }
				return false;
			},
			noEntry() { return { update() { }, dispose() { } }; },
			viewGroups(groups) {
				if (!view) { return groups; }
				return groups.map(g => {
					const all = hit(view, g.viewContainer && g.viewContainer.id);
					return { ...g, views: g.views.filter(v => !(all || hit(view, v.id)) || no('views', v.id)) };
				}).filter(g => g.views.length);
			},
			settings(props) { if (setting) { for (const k of Object.keys(props)) { if (hit(setting, k)) { hidden.settings.add(k); delete props[k]; } } } },
			editorName(typeId, name) { for (const [re, n] of names) { if (hit(re, typeId) && typeof n === 'string') { return n; } } return name; },
			sections(list) { return section ? list.filter(s => !hit(section, s) || no('sections', s)) : list; }
		};
		const css = (c.css || []).filter(x => typeof x === 'string' && x);
		if (css.length) {
			// one rule per selector: a selector the browser does not understand only drops its own rule
			const sheet = new CSSStyleSheet();
			sheet.replaceSync(css.map(s => s + ' { display: none !important; }').join('\n'));
			document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
		}
	}
	// desktop build / AllDe extension / overlay changed on disk (update.cjs publish): overlay CSS is
	// swapped live; the rest needs a reload (which also starts a fresh remote extension host)
	function watchChanges(css, sigs) {
		let es;
		const msg = { build: '桌面端已更新，刷新页面即可使用新版本。', extension: 'AllDe 扩展已更新，刷新页面以重启扩展宿主。', overlay: '网页端定制层已更新，刷新页面生效。' };
		msg.customize = msg.overlay;
		const show = (kind) => {
			window.__ocShim.pendingReload = kind;
			let bar = document.querySelector('.oc-web-update');
			if (!bar) {
				bar = document.createElement('div'); bar.className = 'oc-web-update';
				const t = document.createElement('span'); const b = document.createElement('button'); b.textContent = '刷新'; b.onclick = () => location.reload();
				const x = document.createElement('button'); x.textContent = '×'; x.className = 'oc-web-update-close'; x.onclick = () => bar.remove();
				bar.append(t, b, x); document.body.appendChild(bar);
			}
			bar.firstChild.textContent = msg[kind] || msg.build;
		};
		const onSigs = (s, fromHello) => {
			for (const k of ['build', 'extension', 'customize']) { if (s[k] && sigs[k] && s[k] !== sigs[k]) { show(k); } }
			if (s.overlay && sigs.overlay && s.overlay !== sigs.overlay) { css.href = '/__overlay/web.css?v=' + s.overlay; if (!fromHello) { show('overlay'); } }
			Object.assign(sigs, s);
		};
		const open = () => {
			es = new EventSource('/__shim/events');
			es.addEventListener('hello', (e) => { try { onSigs(JSON.parse(e.data).sigs || {}, true); } catch { } });
			es.addEventListener('change', (e) => { try { const d = JSON.parse(e.data); if (d.kind === 'overlay') { css.href = '/__overlay/web.css?v=' + d.sig; sigs.overlay = d.sig; } else { onSigs(d.sigs || {}); } } catch { } });
		};
		open();
		window.__ocShim.events = () => es && es.readyState;
	}
	function report() {
		try { navigator.sendBeacon('/__shim/report', JSON.stringify({ t: window.__ocShim, url: location.href })); } catch { }
	}
	boot().catch(e => {
		if (e?.status === 401 || e?.status === 403) { toLogin(); return; }
		recordError('boot: ' + (e && e.stack || e));
		console.error('[web-shim] boot failed', e);
		const splash = document.getElementById('oc-boot-splash');
		if (splash) { splash.classList.add('failed'); splash.querySelector('.message').textContent = '加载失败：' + (e.message || e); }
		report();
	});
})();

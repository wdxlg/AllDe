// Web-only customisation point: overlay/customize.json (see the comments there).
// load() flattens the enabled feature groups into one object that travels to the page in config.json (_shim.customize);
// web/shim.js applies it (window.__ocWebHide, used by hooks server.cjs puts into the served workbench bundle) and
// webviewIndex() puts the webview part into the webview host page (pre/index.html). The desktop app never sees any of it.
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const { readJsonc } = require('./nls.cjs');

const LISTS = ['commands', 'commandTitles', 'menus', 'statusbar', 'views', 'settings', 'sections', 'css', 'editors'];

function createCustomize({ file, log }) {
	let memo = null;
	function load() {
		let key = '-';
		try { const st = fs.statSync(file); key = st.size + ':' + st.mtimeMs; } catch { }
		if (memo && memo.key === key) { return memo.value; }
		const value = Object.fromEntries(LISTS.map(k => [k, []]));
		value.webviews = {};
		value.editorNames = {};
		value.redirects = {};
		value.renames = {};
		if (key !== '-') {
			try {
				const c = readJsonc(file);
				const feats = c.features || {};
				for (const id of Array.isArray(c.hide) ? c.hide : []) {
					const f = feats[id];
					if (!f) { log('customize: unknown feature "' + id + '" in hide'); continue; }
					for (const k of LISTS) { for (const v of Array.isArray(f[k]) ? f[k] : []) { if (typeof v === 'string' && v && !value[k].includes(v)) { value[k].push(v); } } }
					for (const [p, n] of Object.entries(f.editorNames || {})) { if (typeof n === 'string') { value.editorNames[p] = n; } }
					for (const [id, to] of Object.entries(f.redirects || {})) { if (Array.isArray(to) && typeof to[0] === 'string' && to[0]) { value.redirects[id] = to; } }
					for (const [id, t] of Object.entries(f.renames || {})) { if (typeof t === 'string' && t) { value.renames[id] = t; } }
					for (const [ext, sels] of Object.entries(f.webviews || {})) {
						const l = value.webviews[ext] || (value.webviews[ext] = []);
						for (const s of Array.isArray(sels) ? sels : []) { if (typeof s === 'string' && s && !l.includes(s)) { l.push(s); } }
					}
				}
			} catch (e) { log('customize: ' + file + ' not applied: ' + e.message); }
		}
		value.hash = crypto.createHash('md5').update(JSON.stringify(value)).digest('hex').slice(0, 12);
		memo = { key, value };
		return value;
	}
	return { load };
}

// webview host page (pre/index.html): hide the configured elements inside the extension's content document with a
// constructed stylesheet (no inline style, so the content's CSP does not apply); the edited inline script is re-hashed
// for the page's own CSP
const HOOK_AT = 'contentDocument.close();';
const globSource = (p) => '^' + String(p).split('*').map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$';
function webviewIndex(html, webviews) {
	if (!webviews || !Object.keys(webviews).length) { return html; }
	const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
	const sc = scripts.find((x) => x[1].includes(HOOK_AT) && x[1].includes('const searchParams'));
	if (!sc) { return html; }
	// [[extension id pattern as a RegExp source, CSS text], ...]
	const rules = Object.entries(webviews).map(([p, sels]) => [globSource(p), sels.map(x => x + ' { display: none !important; }').join('\n')]);
	const lib = `
		// web-shim customisation (overlay/customize.json, webviews)
		const ocWebHideCss = ${JSON.stringify(rules)}.filter(r => new RegExp(r[0], 'i').test(searchParams.get('extensionId') || '')).map(r => r[1]).join('\\n');
		function ocWebHide(doc) {
			if (!ocWebHideCss) { return; }
			try { const s = new doc.defaultView.CSSStyleSheet(); s.replaceSync(ocWebHideCss); doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, s]; } catch (e) { console.warn('web-shim customize', e); }
		}
`;
	let body = sc[1].replace(/(\n\s*const searchParams = [^\n]*\n)/, (m) => m + lib);
	body = body.split(HOOK_AT).join(HOOK_AT + ' ocWebHide(contentDocument);');
	if (body === sc[1] || !body.includes('ocWebHide(contentDocument)')) { return html; }
	const hash = (t) => "'sha256-" + crypto.createHash('sha256').update(t, 'utf8').digest('base64') + "'";
	if (!html.includes(hash(sc[1]))) { return html; }
	return html.replace(sc[0], () => sc[0].replace(sc[1], () => body)).replace(hash(sc[1]), hash(body));
}

module.exports = { createCustomize, webviewIndex, globSource };

// OpenCode web-shim: UI language. Resolves the same language the desktop app uses (argv.json `locale`,
// else the OS UI language) and builds the workbench message table from the matching language pack
// (built-in `vscode-language-pack-*` or one installed in opencode/data/extensions), the way the desktop
// main process does (nls.keys.json + nls.messages.json + translations/main.i18n.json). Cached by mtimes.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
function readJsonc(p) {
	const t = fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '');
	let out = '', i = 0, str = false;
	while (i < t.length) {
		const c = t[i], n = t[i + 1];
		if (str) { out += c; if (c === '\\') { out += n; i += 2; continue; } if (c === '"') { str = false; } i++; continue; }
		if (c === '"') { str = true; out += c; i++; continue; }
		if (c === '/' && n === '/') { while (i < t.length && t[i] !== '\n') { i++; } continue; }
		if (c === '/' && n === '*') { i = t.indexOf('*/', i + 2); i = i < 0 ? t.length : i + 2; continue; }
		out += c; i++;
	}
	return JSON.parse(out.replace(/,(\s*[}\]])/g, '$1'));
}

function osLocale() {
	try { return Intl.DateTimeFormat().resolvedOptions().locale || 'en'; } catch { return 'en'; }
}

function desktopLocale(opencodeRoot, override) {
	if (override) { return override.toLowerCase(); }
	try { const a = readJsonc(path.join(require('./data-root.cjs').resolveDataRoot(opencodeRoot), 'argv.json')); if (a.locale) { return String(a.locale).toLowerCase(); } } catch { }
	return osLocale().toLowerCase();
}

// scanning every extension's package.json takes tens of ms; reuse the result while the directories are unchanged
const packMemo = new Map();
function findPack(dirs, locale) {
	const sig = locale + '|' + dirs.map(d => { try { return d + ':' + fs.statSync(d).mtimeMs; } catch { return d + ':-'; } }).join('|');
	const m = packMemo.get(sig);
	if (m !== undefined && (!m || fs.existsSync(m.main))) { return m; }
	const r = scanPacks(dirs, locale);
	packMemo.clear(); packMemo.set(sig, r);
	return r;
}
function scanPacks(dirs, locale) {
	const cands = [locale];
	if (locale.includes('-')) { cands.push(locale.split('-')[0]); }
	if (locale === 'zh-hans' || locale === 'zh-sg') { cands.push('zh-cn'); }
	if (locale === 'zh-hant' || locale === 'zh-hk') { cands.push('zh-tw'); }
	let best = null;
	for (const dir of dirs) {
		let names = [];
		try { names = fs.readdirSync(dir); } catch { continue; }
		for (const n of names) {
			let pkg;
			try { pkg = readJson(path.join(dir, n, 'package.json')); } catch { continue; }
			for (const l of (pkg.contributes && pkg.contributes.localizations) || []) {
				const id = String(l.languageId || '').toLowerCase();
				const rank = cands.indexOf(id);
				if (rank < 0) { continue; }
				const tr = (l.translations || []).find(t => t.id === 'vscode');
				if (!tr) { continue; }
				if (!best || rank < best.rank) { best = { rank, languageId: id, dir: path.join(dir, n), main: path.join(dir, n, tr.path), name: n }; }
			}
		}
	}
	return best;
}

function createNls({ app, opencodeRoot, cacheDir, locale: override, log }) {
	let memo = null;
	return {
		packDir() { const l = desktopLocale(opencodeRoot, override); const p = findPack([path.join(app, 'extensions'), path.join(require('./data-root.cjs').resolveDataRoot(opencodeRoot), 'extensions')], l); return p && p.dir; },
		resolve() {
			const keysFile = path.join(app, 'out', 'nls.keys.json');
			const msgFile = path.join(app, 'out', 'nls.messages.json');
			const locale = desktopLocale(opencodeRoot, override);
			const pack = locale === 'en' || locale.startsWith('en-') ? null : findPack([path.join(app, 'extensions'), path.join(require('./data-root.cjs').resolveDataRoot(opencodeRoot), 'extensions')], locale);
			const sig = [locale, ...[keysFile, msgFile, pack && pack.main].map(f => { try { const s = fs.statSync(f); return f + ':' + s.size + ':' + s.mtimeMs; } catch { return '-'; } })].join('|');
			if (memo && memo.sig === sig) { return memo.value; }
			let defaults = [];
			try { defaults = readJson(msgFile); } catch { }
			let value = { messages: defaults, language: pack ? locale : 'en' };
			if (pack) {
				const cacheFile = path.join(cacheDir, crypto.createHash('md5').update(sig).digest('hex') + '.' + locale + '.json');
				try { value = { messages: readJson(cacheFile), language: locale }; }
				catch {
					try {
						const keys = readJson(keysFile);
						const tr = readJson(pack.main).contents || {};
						const out = [];
						let i = 0;
						for (const [mod, ks] of keys) { const t = tr[mod] || {}; for (const k of ks) { out.push(typeof t[k] === 'string' ? t[k] : defaults[i]); i++; } }
						fs.mkdirSync(cacheDir, { recursive: true });
						fs.writeFileSync(cacheFile, JSON.stringify(out));
						value = { messages: out, language: locale };
						log && log(`nls: ${locale} from ${pack.name} (${out.length} messages)`);
					} catch (e) { log && log('nls: language pack failed, using default: ' + e.message); }
				}
			}
			memo = { sig, value };
			return value;
		}
	};
}
module.exports = { createNls, readJsonc, desktopLocale };

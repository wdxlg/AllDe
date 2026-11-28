// OpenCode web-shim: file watching for the desktop workbench's local file system
// (universal watcher channel `watcher` and DiskFileSystemProvider `fileChange` events).
// Node fs.watch (recursive on Windows/macOS), coalesced into IFileChange batches:
// { type: 0 UPDATED | 1 ADDED | 2 DELETED, resource: UriComponents, cId? }.
'use strict';
const fs = require('fs');
const path = require('path');

function toUri(p) { let s = p.replace(/\\/g, '/'); if (!s.startsWith('/')) { s = '/' + s; } return { $mid: 1, scheme: 'file', authority: '', path: s }; }
function excluded(p, excludes) {
	const n = p.replace(/\\/g, '/').toLowerCase();
	for (const g of excludes || []) {
		const s = String(g).replace(/^\*\*\//, '').replace(/\/\*\*$/, '').toLowerCase();
		if (!s || /[*?{[]/.test(s)) { continue; }
		if (n.includes('/' + s + '/') || n.endsWith('/' + s)) { return true; }
	}
	return false;
}

class WatchSet {
	constructor(emit) { this.emit = emit; this.watches = new Map(); this.pending = new Map(); this.timer = null; }
	key(r) { return [r.path, !!r.recursive, r.correlationId ?? '', (r.excludes || []).join('|')].join('\u0000'); }
	set(requests) {
		const want = new Map();
		for (const r of requests || []) { if (r && typeof r.path === 'string') { want.set(this.key(r), r); } }
		for (const [k, w] of this.watches) { if (!want.has(k)) { w.close(); this.watches.delete(k); } }
		for (const [k, r] of want) { if (!this.watches.has(k)) { this.add(k, r); } }
	}
	add(k, r) {
		const p = path.resolve(r.path);
		let isDir = false;
		try { isDir = fs.statSync(p).isDirectory(); } catch { /* missing: watch the parent for its creation */ }
		const dir = isDir ? p : path.dirname(p);
		const only = isDir ? null : path.basename(p).toLowerCase();
		let fsw;
		try {
			fsw = fs.watch(dir, { recursive: isDir && !!r.recursive, persistent: false }, (ev, name) => {
				if (!name) { return; }
				name = name.toString();
				if (only && name.toLowerCase() !== only) { return; }
				const full = path.join(dir, name);
				if (excluded(full, r.excludes)) { return; }
				this.queue(full, ev, r.correlationId);
			});
			fsw.on('error', () => { try { fsw.close(); } catch { } });
		} catch { return; }
		this.watches.set(k, { close: () => { try { fsw.close(); } catch { } } });
	}
	queue(full, ev, cId) {
		const k = full.toLowerCase() + '\u0000' + (cId ?? '');
		const prev = this.pending.get(k);
		this.pending.set(k, { full, cId, rename: (prev && prev.rename) || ev === 'rename', existed: prev ? prev.existed : undefined });
		if (!this.timer) { this.timer = setTimeout(() => this.flush(), 75); }
	}
	flush() {
		this.timer = null;
		const out = [];
		for (const { full, cId, rename } of this.pending.values()) {
			let exists = true;
			try { fs.statSync(full); } catch { exists = false; }
			const type = !exists ? 2 : rename ? 1 : 0;
			const c = { type, resource: toUri(full) };
			if (cId !== undefined && cId !== '') { c.cId = cId; }
			out.push(c);
		}
		this.pending.clear();
		if (out.length) { try { this.emit(out); } catch { } }
	}
	dispose() { for (const w of this.watches.values()) { w.close(); } this.watches.clear(); clearTimeout(this.timer); this.pending.clear(); }
}
module.exports = { WatchSet, toUri };

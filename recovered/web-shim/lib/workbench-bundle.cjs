// A short-lived worker owns all large, intermediate workbench strings and compression buffers.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { workerData, parentPort } = require('node:worker_threads');
const { file, encoding, hooks, name, version, target } = workerData;
const warnings = [];

function patchWorkbench(source) {
	// All hooks match disjoint regions in the original source. Assemble once rather than
	// repeatedly flattening a new 40 MB string for the next regexp.
	const edits = [];
	function add(rx, replacement) {
		const match = rx.exec(source);
		if (!match) { return false; }
		edits.push({ start: match.index, end: match.index + match[0].length, text: match[0].replace(rx, replacement) });
		return true;
	}
	const re = /if \(!isLoopbackHost\(host\)\) \{(\s*await this\._confirmDirectRemoteConnection\(host, port\);)/;
	if (!add(re, 'if (false && !isLoopbackHost(host)) {$1') && source.includes('_confirmDirectRemoteConnection(')) {
		warnings.push('direct-remote confirmation not patched: ' + name);
	}
	if (name === 'workbench.desktop.main') {
		for (const [key, rx, replacement] of hooks) {
			if (!add(rx, replacement)) { warnings.push('customisation hook not found: ' + key); }
		}
	}
	let start = 0;
	const parts = [];
	for (const edit of edits.sort((a, b) => a.start - b.start)) {
		if (edit.start < start) { throw new Error('overlapping workbench hooks'); }
		parts.push(source.slice(start, edit.start), edit.text);
		start = edit.end;
	}
	parts.push(source.slice(start));
	return parts.join('');
}

const source = patchWorkbench(fs.readFileSync(file, 'utf8'));
const bytes = encoding === 'br' ? zlib.brotliCompressSync(source, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
	: encoding === 'gzip' ? zlib.gzipSync(source, { level: 4 }) : Buffer.from(source);
const dir = path.dirname(target), tmp = target + '.' + process.pid + '.tmp';
try {
	fs.mkdirSync(dir, { recursive: true });
	fs.writeFileSync(tmp, bytes);
	fs.renameSync(tmp, target);
	for (const n of fs.readdirSync(dir)) {
		if (n.startsWith(name + '-') && !n.startsWith(`${name}-${version}.`) && !n.endsWith('.tmp')) {
			fs.rmSync(path.join(dir, n), { force: true });
		}
	}
} catch (e) {
	warnings.push('cache not written: ' + e.message);
	try { fs.rmSync(tmp, { force: true }); } catch { }
}
// Only transfer an owned backing store; pooled buffers cannot be transferred on Node 22.
parentPort.postMessage({ bytes, warnings }, bytes.buffer.byteLength === bytes.byteLength && bytes.length >= 8192 ? [bytes.buffer] : []);

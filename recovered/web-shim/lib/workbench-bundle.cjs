// A short-lived worker owns all large, intermediate workbench strings and compression buffers.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { workerData, parentPort } = require('node:worker_threads');
// Shared by packaging and the fallback worker. Keep customisation policy in the
// signed-in page: these hooks only delegate to its existing overlay.
const H = 'globalThis.__ocWebHide';
const hooks = [
	['menus', /(this\._appendImplicitItems\((\w+)\)(?:;\s*\}\s*return\s+|,\s*))\2(;?\s*\}\s*_appendImplicitItems\()/,
		`$1(${H} ? ${H}.menuItems(arguments[0], $2) : $2)$3`],
	['statusbar', /((?:^|[\n;}])\s*addEntry\((\w+),\s*(\w+),\s*alignment,\s*priorityOrLocation\s*=\s*0\)\s*\{)(\s*let priority;)/,
		`$1if (${H} && ${H}.statusbar($2, $3)) { return ${H}.noEntry(); }$4`],
	['views', /((?:^|[\n;}])\s*registerViews2\((\w+)\)\s*\{)/, `$1if (${H}) { $2 = ${H}.viewGroups($2); }`],
	['settings', /(getRegisteredGroups\(\)\s*\{\s*(?:const|let) (\w+)\s*=\s*Registry\.as\(\w+\.Configuration\)(?:;\s*(?:const|let) |,\s*)(\w+)\s*=\s*\{\s*\.\.\.\2\.getConfigurationProperties\(\)\s*\}(?:,[^;]+)?;\s*)/,
		`$1if (${H}) { ${H}.settings($3); }`],
	['sections', /(this\.managementSections\s*=\s*)(\[\s*AICustomizationManagementSection\.[\s\S]*?\])(?=[;,])/, `$1(${H} ? ${H}.sections($2) : $2)`],
	['editorNames', /(getName\(\)\s*\{[^{}]{0,200}?)return\s*"MCP";?/, `$1return ${H} ? ${H}.editorName(this.typeId, "MCP") : "MCP";`],
	['editors', /(async doOpenEditor\((\w+),\s*\w+,\s*\w+\)\s*\{\s*if\s*\(!\2\s*\|\|\s*\2\.isDisposed\(\))\)/, `$1 || ${H} && ${H}.blockEditor($2))`],
	['editorRestore', /((?:(?:const|let) |,\s*)editorSerializer\s*=\s*)(\w+)(\.getEditorSerializer\()(\w+)(\.id\))(?=[;,])/, `$1(${H} && ${H}.blockEditor($4.id) ? void 0 : $2$3$4$5)`],
	['redirects', /(async executeCommand\((\w+),\s*\.\.\.(\w+)\)\s*\{\s*this\._logService\.trace\("CommandService#executeCommand",\s*\2\);)/,
		`$1if (${H}) { const r = ${H}.redirect($2, $3); if (r === false) { return; } if (r) { $2 = r[0]; $3 = r.slice(1); } }`]
];

function patchWorkbench(source, name, warnings) {
	// All hooks match disjoint regions in the original source. Assemble once rather than
	// repeatedly flattening a new 40 MB string for the next regexp.
	const edits = [];
	function add(rx, replacement) {
		const match = rx.exec(source);
		if (!match) { return false; }
		edits.push({ start: match.index, end: match.index + match[0].length, text: match[0].replace(rx, replacement) });
		return true;
	}
	const reIf = /if\s*\(\s*!isLoopbackHost\(host\)\s*\)\s*(\{?\s*await this\._confirmDirectRemoteConnection\(host,\s*port\);)/;
	const reOr = /isLoopbackHost\(host\)\s*\|\|\s*(await this\._confirmDirectRemoteConnection\(host,\s*port\))/;
	if (!add(reIf, 'if (false && !isLoopbackHost(host)) $1') && !add(reOr, '(true || isLoopbackHost(host)) || $1') && source.includes('_confirmDirectRemoteConnection(')) {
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

module.exports = { patchWorkbench };
if (!parentPort || !workerData?.file) { return; }
const { file, encoding, name, version, target } = workerData;
const warnings = [];
const source = patchWorkbench(fs.readFileSync(file, 'utf8'), name, warnings);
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

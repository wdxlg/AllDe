#!/usr/bin/env node
// Export a self-contained, cross-platform OpenCode Cloud Server bundle ready to upload
// to any Linux (Docker / systemd) or Windows cloud server.
//
// Usage: node scripts/export-cloud-server.cjs [--out <folder>]
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = process.env.OPENCODE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (flag) => {
	const i = args.indexOf(flag);
	return i >= 0 && args[i + 1] ? args[i + 1] : '';
};

const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const outDir = path.resolve(opt('--out') || path.join(path.dirname(root), `OpenCode-Cloud-Server-${stamp}`));

const cloudSrc = path.join(root, 'recovered', 'cloud-server');
if (!fs.existsSync(path.join(cloudSrc, 'server.cjs'))) {
	console.error('[export-cloud] missing recovered/cloud-server/server.cjs');
	process.exit(1);
}

// Find latest compiled opencode extension (prefer staged verified package, then <repo>/opencode, then generated/source-build)
function findCompiledExtension() {
	try {
		const receipt = JSON.parse(fs.readFileSync(path.join(root, 'reports', 'runtime-update.json'), 'utf8'));
		if (receipt && receipt.stagedAt) {
			const p = path.join(receipt.stagedAt, 'resources', 'app', 'extensions', 'opencode');
			if (fs.existsSync(path.join(p, 'dist', 'extension.js'))) return p;
		}
	} catch { }
	for (const base of [path.join(root, 'opencode'), path.join(root, 'generated', 'source-build')]) {
		const p = path.join(base, 'resources', 'app', 'extensions', 'opencode');
		if (fs.existsSync(path.join(p, 'dist', 'extension.js'))) return p;
	}
	return '';
}

const extSrc = findCompiledExtension();
if (!extSrc) {
	console.error('[export-cloud] compiled opencode extension not found; run 打包.cmd (node scripts/update.cjs) first.');
	process.exit(1);
}

if (fs.existsSync(outDir) && fs.readdirSync(outDir).length) {
	console.error('[export-cloud] output directory already exists and is not empty: ' + outDir);
	process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });
let files = 0;
const filter = (s) => {
	const b = path.basename(s);
	const keep = !/^(node_modules|\.git|data)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b) && !fs.lstatSync(s).isSymbolicLink();
	if (keep && fs.statSync(s).isFile()) files++;
	return keep;
};

fs.cpSync(cloudSrc, outDir, { recursive: true, filter });
fs.cpSync(extSrc, path.join(outDir, 'extensions', 'opencode'), {
	recursive: true,
	filter: (s) => {
		const rel = path.relative(extSrc, s).replace(/\\/g, '/');
		// Skip Windows-only bundled git/proxy binaries if unneeded? Keep defaults/dist/package.json intact for both Windows & Linux!
		const b = path.basename(s);
		if (/^(\.git|node_modules\.cache)$/.test(b) || fs.lstatSync(s).isSymbolicLink()) return false;
		if (rel.startsWith('runtime/git/')) return false;
		if (fs.statSync(s).isFile()) files++;
		return true;
	}
});

const summary = {
	success: true,
	exportedAt: new Date().toISOString(),
	outDir,
	extensionSource: extSrc,
	files
};
fs.writeFileSync(path.join(outDir, 'CLOUD-BUNDLE.json'), JSON.stringify(summary, null, 2) + '\n');
console.log('[export-cloud] exported standalone OpenCode Cloud Server bundle:');
console.log(JSON.stringify(summary, null, 2));

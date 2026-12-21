#!/usr/bin/env node
// Export a self-contained, cross-platform AllDe Cloud Server bundle ready to upload
// to any Linux (Docker / systemd) or Windows cloud server.
//
// Usage: node scripts/export-cloud-server.cjs [--out <folder>]
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = process.env.ALLDE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const opt = (flag) => {
	const i = args.indexOf(flag);
	return i >= 0 && args[i + 1] ? args[i + 1] : '';
};

const platformTarget = String(opt('--platform') || 'all').toLowerCase();
const isPosixOnly = platformTarget === 'linux' || platformTarget === 'posix' || platformTarget === 'macos';
const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const outDir = path.resolve(opt('--out') || path.join(path.dirname(root), `AllDe-Cloud-Server-${stamp}`));

const cloudSrc = path.join(root, 'recovered', 'cloud-server');
if (!fs.existsSync(path.join(cloudSrc, 'server.cjs'))) {
	console.error('[export-cloud] missing recovered/cloud-server/server.cjs');
	process.exit(1);
}

// Find latest compiled allde extension (prefer staged verified package, then <repo>/allde, then generated/source-build)
function findCompiledExtension() {
	try {
		const receipt = JSON.parse(fs.readFileSync(path.join(root, 'reports', 'runtime-update.json'), 'utf8'));
		if (receipt && receipt.stagedAt) {
			const p = path.join(receipt.stagedAt, 'resources', 'app', 'extensions', 'allde');
			if (fs.existsSync(path.join(p, 'dist', 'extension.js'))) return p;
		}
	} catch { }
	for (const base of [path.join(root, 'allde'), path.join(root, 'generated', 'source-build')]) {
		const p = path.join(base, 'resources', 'app', 'extensions', 'allde');
		if (fs.existsSync(path.join(p, 'dist', 'extension.js'))) return p;
	}
	return '';
}

const extSrc = findCompiledExtension();
if (!extSrc) {
	console.error('[export-cloud] compiled allde extension not found; run 打包.cmd (node scripts/update.cjs) first.');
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
fs.cpSync(extSrc, path.join(outDir, 'extensions', 'allde'), {
	recursive: true,
	filter: (s) => {
		const rel = path.relative(extSrc, s).replace(/\\/g, '/');
		// Skip Windows-only bundled git/proxy binaries if unneeded? Keep defaults/dist/package.json intact for both Windows & Linux!
		const b = path.basename(s);
		if (/^(\.git|node_modules\.cache)$/.test(b) || fs.lstatSync(s).isSymbolicLink()) return false;
		if (rel === 'runtime/git' || rel.startsWith('runtime/git/')) return false;
		if (rel === 'proxy-core' || rel.startsWith('proxy-core/')) return false;
		if (rel === 'src' || rel.startsWith('src/') || rel === 'test' || rel.startsWith('test/') || rel === 'tests' || rel.startsWith('tests/')) return false;
		if (/\.(?:js|cjs|mjs|ts|css)\.map$/i.test(b) || /\.d\.[cm]?ts$/i.test(b) || /\.pdb$/i.test(b)) return false;
		if (isPosixOnly) {
			if (
				rel === 'runtime/bin' || rel.startsWith('runtime/bin/') ||
				rel === 'runtime/brush' || rel.startsWith('runtime/brush/') ||
				rel === 'runtime/winctl' || rel.startsWith('runtime/winctl/') ||
				rel === 'runtime/hark-asr' || rel.startsWith('runtime/hark-asr/') ||
				rel === 'defaults/rea-backend/vendor/native/windows' || rel.startsWith('defaults/rea-backend/vendor/native/windows/') ||
				rel.startsWith('defaults/rea-backend/node_modules/@lydell/node-pty-win32-') ||
				/\.(exe|dll|pdb|cmd|bat|vbs|ps1)$/i.test(b)
			) return false;
		}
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
console.log('[export-cloud] exported standalone AllDe Cloud Server bundle:');
console.log(JSON.stringify(summary, null, 2));

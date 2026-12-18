// Additive publish step (update.cjs, after verify-build): ships the Cloud Server & Desktop Cloud Mode extension.
//   recovered/cloud-server    -> <build>/cloud-server
//   recovered/cloud-extension -> <build>/resources/app/extensions/allde-cloud
//   Start-Cloud-Server.cmd / Stop-Cloud-Server.cmd -> <build>/
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const root = process.env.ALLDE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const target = path.join(root, 'generated', 'source-build');
const srvSrc = path.join(root, 'recovered', 'cloud-server');
const extSrc = path.join(root, 'recovered', 'cloud-extension');

if (!fs.existsSync(target)) {
	console.log('[cloud-runtime] nothing to copy (no generated/source-build)');
	process.exit(0);
}

let copied = 0;
const filter = (s) => {
	const b = path.basename(s);
	const keep = !/^(node_modules|\.git|data)$/.test(b) && !/\.(log|bak|orig|tmp)$/i.test(b) && !fs.lstatSync(s).isSymbolicLink();
	if (keep && fs.statSync(s).isFile()) copied++;
	return keep;
};

if (fs.existsSync(path.join(srvSrc, 'server.cjs'))) {
	const srvDst = path.join(target, 'cloud-server');
	fs.rmSync(srvDst, { recursive: true, force: true });
	fs.cpSync(srvSrc, srvDst, { recursive: true, filter });
	// Also identify standalone exports that do not have the desktop receipt.
	try {
		const rev = require('node:child_process').execFileSync('git', ['rev-parse','HEAD'], {cwd:root,encoding:'utf8',windowsHide:true}).trim();
		if (/^[a-f0-9]{40,64}$/i.test(rev)) fs.writeFileSync(path.join(srvDst, 'desktop-build.txt'), rev);
	} catch { console.warn('[cloud-runtime] source revision unavailable'); }
	for (const f of ['Start-Cloud-Server.cmd', 'Stop-Cloud-Server.cmd']) {
		const srcFile = path.join(srvSrc, f);
		if (fs.existsSync(srcFile)) {
			fs.copyFileSync(srcFile, path.join(target, f));
			copied++;
		}
	}
}

if (fs.existsSync(path.join(extSrc, 'package.json'))) {
	const extDst = path.join(target, 'resources', 'app', 'extensions', 'allde-cloud');
	fs.rmSync(extDst, { recursive: true, force: true });
	fs.cpSync(extSrc, extDst, { recursive: true, filter });
}

console.log(`[cloud-runtime] copied ${copied} files into ${path.relative(root, target)} (cloud-server/, resources/app/extensions/allde-cloud/)`);

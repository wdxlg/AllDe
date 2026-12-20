// Additive publish step (update.cjs, after verify-build): ships the Cloud Server & Desktop Cloud Mode extension.
//   recovered/cloud-server    -> <build>/cloud-server
//   recovered/cloud-extension -> <build>/resources/app/extensions/allde-cloud
//   Start-Cloud-Server.cmd / Stop-Cloud-Server.cmd -> <build>/
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = process.env.ALLDE_RECOVERY_ROOT || path.resolve(__dirname, '..');
const target = path.join(root, 'generated', 'source-build');
const srvSrc = path.join(root, 'recovered', 'cloud-server');
const extSrc = path.join(root, 'recovered', 'cloud-extension');

function validateCloudSources() {
	const checkJsDir = (dir) => {
		if (!fs.existsSync(dir)) return;
		for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
			if (/^(node_modules|\.git|data)$/.test(ent.name)) continue;
			const full = path.join(dir, ent.name);
			if (ent.isDirectory()) checkJsDir(full);
			else if (/\.(js|cjs)$/i.test(ent.name)) {
				const code = fs.readFileSync(full, 'utf8').replace(/^#!.*\n/, '');
				try {
					new vm.Script(code, { filename: path.relative(root, full) });
				} catch (err) {
					throw new Error(`[cloud-runtime] JS syntax error in ${path.relative(root, full)}: ${err.message}`);
				}
			}
		}
	};
	checkJsDir(srvSrc);
	checkJsDir(extSrc);

	const panelFile = path.join(extSrc, 'lib', 'panel.js');
	if (fs.existsSync(panelFile)) {
		delete require.cache[require.resolve(panelFile)];
		const { buildPanelHtml } = require(panelFile);
		if (typeof buildPanelHtml !== 'function') {
			throw new Error('[cloud-runtime] panel.js must export buildPanelHtml for build-time webview verification');
		}
		const html = buildPanelHtml('verify-nonce', { profileId: 'default', profiles: [] });
		const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
		if (!scripts.length) throw new Error('[cloud-runtime] panel.js rendered HTML contains no <script> tag');
		const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
		scripts.forEach((m, idx) => {
			try {
				new vm.Script(m[1], { filename: `allde-cloud/panel.js#script${idx + 1}` });
			} catch (err) {
				throw new Error(`[cloud-runtime] Cloud Server webview <script> syntax error: ${err.message}`);
			}
			for (const idMatch of m[1].matchAll(/\$\('([^']+)'\)/g)) {
				if (!htmlIds.has(idMatch[1])) {
					throw new Error(`[cloud-runtime] Cloud Server webview references missing DOM id #${idMatch[1]}`);
				}
			}
		});
	}
}

validateCloudSources();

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

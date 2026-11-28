// OpenCode web-shim: at-rest encryption for the workbench secret storage (the Electron `encryption`
// channel, i.e. safeStorage). AES-256-GCM with a random machine-local key; on Windows the key file is
// itself protected with DPAPI (CurrentUser scope, via PowerShell once per start), elsewhere it is a
// 0600 file. Values from the prototype (identity "encryption") are still readable and get re-encrypted
// the next time the workbench stores them.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const cp = require('child_process');

const PREFIX = 'ocw1:';

function dpapi(op, b64) {
	const ps = `Add-Type -AssemblyName System.Security;$b=[Convert]::FromBase64String('${b64}');` +
		`$r=[System.Security.Cryptography.ProtectedData]::${op}($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);` +
		`[Convert]::ToBase64String($r)`;
	return cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { encoding: 'utf8', windowsHide: true, timeout: 30000 }).trim();
}

function loadKey(home, log) {
	const file = path.join(home, 'secret.key');
	const win = process.platform === 'win32';
	try {
		if (fs.existsSync(file)) {
			const txt = fs.readFileSync(file, 'utf8').trim();
			if (txt.startsWith('dpapi:')) { return { key: Buffer.from(dpapi('Unprotect', txt.slice(6)), 'base64'), provider: 'dpapi' }; }
			if (txt.startsWith('raw:')) { return { key: Buffer.from(txt.slice(4), 'base64'), provider: 'machine_key' }; }
		}
	} catch (e) { log && log('secret key unreadable (' + e.message + '); secrets stored before cannot be decrypted'); fs.renameSync(file, file + '.unreadable-' + Date.now()); }
	const key = crypto.randomBytes(32);
	let provider = 'machine_key', txt = 'raw:' + key.toString('base64');
	if (win) { try { txt = 'dpapi:' + dpapi('Protect', key.toString('base64')); provider = 'dpapi'; } catch (e) { log && log('DPAPI unavailable, using a plain machine-local key file: ' + e.message); } }
	fs.writeFileSync(file, txt, { mode: 0o600 });
	return { key, provider };
}

function createSecrets(home, log) {
	let k = null;
	const get = () => (k = k || loadKey(home, log));
	return {
		provider: () => get().provider,
		encrypt(plain) {
			const iv = crypto.randomBytes(12);
			const c = crypto.createCipheriv('aes-256-gcm', get().key, iv);
			const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
			return PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
		},
		decrypt(value) {
			const s = String(value);
			if (!s.startsWith(PREFIX)) { return s; } // stored by the prototype (identity)
			const b = Buffer.from(s.slice(PREFIX.length), 'base64');
			const d = crypto.createDecipheriv('aes-256-gcm', get().key, b.subarray(0, 12));
			d.setAuthTag(b.subarray(12, 28));
			return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
		}
	};
}
module.exports = { createSecrets, PREFIX };

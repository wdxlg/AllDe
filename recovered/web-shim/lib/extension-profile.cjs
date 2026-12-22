'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

// The server scans extensions.json, not just the folders in --extensions-dir.
// A junction without a profile entry is treated as uninstalled on the next start.
function readIndex(file, fallback) {
	try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
	catch (error) { if (error.code === 'ENOENT') { return fallback; } throw error; }
}

function writeIndex(file, data) {
	const temp = `${file}.${randomUUID()}.tmp`;
	try {
		fs.writeFileSync(temp, JSON.stringify(data), { flag: 'wx' });
		fs.renameSync(temp, file);
	} finally { fs.rmSync(temp, { force: true }); }
}

function readExtension(dir) {
	const manifest = readIndex(path.join(dir, 'package.json'), null);
	const { publisher, name, version } = manifest || {};
	if (![publisher, name, version].every(v => typeof v === 'string' && /^[\w.-][\w.+-]*$/.test(v))) {
		throw new Error(`Invalid extension manifest in ${dir}`);
	}
	return { dir, id: `${publisher}.${name}`.toLowerCase(), folder: `${publisher}.${name}-${version}`, version, manifest };
}

function readAllDe(dir) {
	const extension = readExtension(dir);
	const main = extension.manifest.main;
	if (extension.id !== 'allde.allde' || !main || !fs.statSync(path.resolve(dir, main)).isFile()) {
		throw new Error(`Missing AllDe extension entry in ${dir}`);
	}
	return extension;
}

function ensureJunction(link, target) {
	const existing = fs.lstatSync(link, { throwIfNoEntry: false });
	if (existing) {
		if (!existing.isSymbolicLink()) { throw new Error(`Not replacing a real extension directory: ${link}`); }
		if (fs.existsSync(link) && path.relative(fs.realpathSync(link), fs.realpathSync(target)) === '') { return; }
		fs.unlinkSync(link); // dangling junction or another installation, never its target
	}
	fs.symlinkSync(target, link, process.platform === 'win32' ? 'junction' : 'dir');
}

// Only call while the managed server is stopped: it owns the profile while running.
function prepareExtensionProfile(extDir, app, languagePack, fileUri, log) {
	fs.mkdirSync(extDir, { recursive: true });
	const profileFile = path.join(extDir, 'extensions.json');
	const obsoleteFile = path.join(extDir, '.obsolete');
	const profile = readIndex(profileFile, []);
	const obsolete = readIndex(obsoleteFile, {});
	if (!Array.isArray(profile) || !obsolete || typeof obsolete !== 'object' || Array.isArray(obsolete)) {
		throw new Error(`Invalid extension profile in ${extDir}`);
	}
	const managed = [];
	let newestManifestMtime = 0;
	function include(extension) {
		const { dir, id, folder, version } = extension;
		const link = path.join(extDir, folder);
		ensureJunction(link, dir);
		try {
			const mt = fs.statSync(path.join(dir, 'package.json')).mtimeMs;
			if (mt > newestManifestMtime) { newestManifestMtime = mt; }
		} catch { }
		managed.push({ identifier: { id }, version, location: fileUri(link), relativeLocation: folder });
	}
	include(app);
	if (languagePack) {
		try { include(readExtension(languagePack)); }
		catch (error) { log('language pack link failed: ' + error.message); }
	}
	const ids = new Set(managed.map(entry => entry.identifier.id));
	const next = profile.filter(entry => {
		const id = entry?.identifier?.id?.toLowerCase();
		if (ids.has(id)) { return false; }
		// Ignore the retired, broken pre-rename link without touching user extensions.
		return !(id === 'opencode.opencode' && /^opencode\.opencode-[\w.+-]+$/i.test(entry.relativeLocation)
			&& !fs.existsSync(path.join(extDir, entry.relativeLocation, 'package.json')));
	});
	next.push(...managed);
	let profileStale = JSON.stringify(next) !== JSON.stringify(profile);
	if (!profileStale && newestManifestMtime > 0) {
		try {
			const profMtime = fs.statSync(profileFile).mtimeMs;
			if (profMtime < newestManifestMtime) { profileStale = true; }
		} catch { profileStale = true; }
	}
	if (profileStale) { writeIndex(profileFile, next); }
	const current = new Set(managed.map(entry => entry.relativeLocation.toLowerCase()));
	let repaired = false;
	for (const key of Object.keys(obsolete)) {
		if (current.has(key.toLowerCase())) { delete obsolete[key]; repaired = true; }
	}
	if (repaired) { writeIndex(obsoleteFile, obsolete); }
	log(`Registered ${app.id}@${app.version} in web extension profile`);
}

module.exports = { readAllDe, prepareExtensionProfile };

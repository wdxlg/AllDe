'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./config.cjs');

const MAX_ENV_BYTES = 32 * 1024 * 1024;
const MAX_ENV_FILES = 2000;

const ALLOWED_ALLDE_HOME_FILES = new Set([
	'AGENTS.md',
	'ai-plugins.json',
	'inline-ai.json'
]);

const ALLOWED_ALLDE_HOME_DIRS = new Set([
	'rules',
	'skills'
]);

const ALLOWED_VSCODE_USER_FILES = new Set([
	'mcp.json',
	'chatLanguageModels.json',
	'keybindings.json'
]);

// Local-machine-specific settings that must NEVER overwrite the remote server's settings.
const LOCAL_ONLY_SETTING_PREFIXES = [
	'allde.data.storagePath',
	'allde.cloud.',
	'terminal.integrated.defaultProfile.windows',
	'terminal.integrated.profiles.windows',
	'git.path',
	'python.defaultInterpreterPath'
];

function isLocalOnlySettingKey(key) {
	const k = String(key || '');
	return LOCAL_ONLY_SETTING_PREFIXES.some((p) => (p.endsWith('.') ? k.startsWith(p) : k === p));
}

function normalizeSafeRel(rel) {
	const clean = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
	if (!clean || clean.includes('\0')) throw new Error(`Invalid relative path: ${rel}`);
	const parts = clean.split('/');
	for (const p of parts) {
		if (!p || p === '.' || p === '..') throw new Error(`Path traversal rejected: ${rel}`);
	}
	return parts.join('/');
}

function assertInside(rootDir, targetFile) {
	const rootAbs = path.resolve(rootDir);
	const abs = path.resolve(targetFile);
	const r = process.platform === 'win32' ? rootAbs.toLowerCase() : rootAbs;
	const a = process.platform === 'win32' ? abs.toLowerCase() : abs;
	if (!a.startsWith(r + path.sep)) throw new Error('Path escapes allowed sync root');
	return abs;
}

function writeFileAtomic(destPath, buf, mode) {
	fs.mkdirSync(path.dirname(destPath), { recursive: true });
	const tmp = `${destPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
	fs.writeFileSync(tmp, buf, mode ? { mode } : undefined);
	fs.renameSync(tmp, destPath);
}

function walkFiles(baseDir, maxBytes, maxFiles) {
	const out = [];
	if (!fs.existsSync(baseDir)) return out;
	let totalBytes = 0;
	function walk(dir, prefix) {
		let entries;
		try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
		for (const e of entries) {
			if (out.length >= maxFiles) return;
			if (e.isSymbolicLink()) continue;
			if (e.name === '.git' || e.name === 'node_modules' || e.name === '.DS_Store') continue;
			const rel = prefix ? `${prefix}/${e.name}` : e.name;
			const full = path.join(dir, e.name);
			if (e.isDirectory()) {
				walk(full, rel);
			} else if (e.isFile()) {
				try {
					const st = fs.statSync(full);
					if (st.size > 4 * 1024 * 1024) continue;
					if (totalBytes + st.size > maxBytes) continue;
					totalBytes += st.size;
					out.push({ rel, data: fs.readFileSync(full).toString('base64'), size: st.size });
				} catch { }
			}
		}
	}
	walk(baseDir, '');
	return out;
}

function filterMachineSettings(rawSettings) {
	if (!rawSettings || typeof rawSettings !== 'object' || Array.isArray(rawSettings)) return {};
	const out = {};
	for (const [k, v] of Object.entries(rawSettings)) {
		if (isLocalOnlySettingKey(k)) continue;
		// Skip Windows drive-letter absolute paths (e.g. C:\...) when targeting POSIX servers
		if (process.platform !== 'win32' && typeof v === 'string' && /^[A-Za-z]:[\\/]/.test(v)) continue;
		out[k] = v;
	}
	return out;
}

function createEnvSyncService({ home, cfg, log = () => {}, alldeHomeOverride = '' } = {}) {
	const alldeDataRoot = path.resolve(process.env.ALLDE_DATA_ROOT || path.join(home, 'allde-data'));
	const automationDir = path.join(alldeDataRoot, 'shared-automation');
	const rulesFile = path.join(automationDir, 'rules-and-collaboration.v1.json');
	const alldeHome = path.resolve(alldeHomeOverride || path.join(os.homedir(), '.allde'));
	const serverUserDir = path.join(home, 'server-data', 'data', 'User');
	const serverMachineDir = path.join(home, 'server-data', 'data', 'Machine');
	const metaFile = path.join(home, 'env-sync-meta.json');

	function getStatus() {
		let hasRulesAndPersonas = false;
		let rulesGroupsCount = 0;
		let personasCount = 0;
		try {
			if (fs.existsSync(rulesFile)) {
				const parsed = JSON.parse(fs.readFileSync(rulesFile, 'utf8'));
				hasRulesAndPersonas = true;
				rulesGroupsCount = Array.isArray(parsed.presets) ? parsed.presets.length : 0;
				personasCount = Array.isArray(parsed.personaLibrary) ? parsed.personaLibrary.length : 0;
			}
		} catch { }

		const countDirEntries = (subDir, dirsOnly = false) => {
			try {
				const full = path.join(alldeHome, subDir);
				if (!fs.existsSync(full)) return 0;
				return fs.readdirSync(full, { withFileTypes: true })
					.filter((e) => !e.name.startsWith('.') && (dirsOnly ? e.isDirectory() : e.isFile()))
					.length;
			} catch { return 0; }
		};

		const meta = readJsonSafe(metaFile, {});
		return {
			hasRulesAndPersonas,
			rulesGroupsCount,
			personasCount,
			globalRulesCount: countDirEntries('rules', false),
			userSkillsCount: countDirEntries('skills', true),
			hasAgentsMd: fs.existsSync(path.join(alldeHome, 'AGENTS.md')),
			hasMcpJson: fs.existsSync(path.join(serverUserDir, 'mcp.json')),
			hasChatModelsJson: fs.existsSync(path.join(serverUserDir, 'chatLanguageModels.json')),
			hasMachineSettings: fs.existsSync(path.join(serverMachineDir, 'settings.json')),
			lastSyncedAt: meta.lastSyncedAt || 0,
			lastSourceHost: meta.sourceHost || ''
		};
	}

	function applyPush(body) {
		if (!body || typeof body !== 'object') {
			const e = new Error('Invalid environment sync payload');
			e.status = 400;
			throw e;
		}
		let totalBytes = 0;
		let fileCount = 0;
		const counts = {
			rulesAndPersonas: false,
			alldeHomeFiles: 0,
			skillsFiles: 0,
			rulesFiles: 0,
			vscodeUserFiles: 0,
			machineSettingsKeys: 0
		};

		// 1. Rules Center + Personas + Collaboration presets
		if (typeof body.rulesAndPersonasJson === 'string' && body.rulesAndPersonasJson.trim()) {
			const buf = Buffer.from(body.rulesAndPersonasJson, 'utf8');
			totalBytes += buf.length;
			if (totalBytes > MAX_ENV_BYTES) { const e = new Error('Payload too large'); e.status = 413; throw e; }
			let parsed;
			try { parsed = JSON.parse(body.rulesAndPersonasJson); } catch {
				const e = new Error('Invalid rules-and-collaboration JSON');
				e.status = 400;
				throw e;
			}
			if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
				const e = new Error('Invalid rules-and-collaboration object');
				e.status = 400;
				throw e;
			}
			fs.mkdirSync(automationDir, { recursive: true, mode: 0o700 });
			if (fs.existsSync(rulesFile)) {
				try { fs.copyFileSync(rulesFile, rulesFile + '.pre-sync.bak'); } catch { }
			}
			writeFileAtomic(rulesFile, buf, 0o600);
			counts.rulesAndPersonas = true;
			fileCount++;
		}

		// 2. ~/.allde/ global files & directories (rules/**, skills/**, AGENTS.md, ai-plugins.json, inline-ai.json)
		if (Array.isArray(body.alldeHomeFiles)) {
			for (const item of body.alldeHomeFiles) {
				if (!item || typeof item.rel !== 'string' || typeof item.data !== 'string') continue;
				if (++fileCount > MAX_ENV_FILES) { const e = new Error('Too many environment files'); e.status = 400; throw e; }
				const rel = normalizeSafeRel(item.rel);
				const top = rel.split('/')[0];
				const allowed = ALLOWED_ALLDE_HOME_FILES.has(rel) || (rel.includes('/') && ALLOWED_ALLDE_HOME_DIRS.has(top));
				if (!allowed) continue;
				const buf = Buffer.from(item.data, 'base64');
				totalBytes += buf.length;
				if (totalBytes > MAX_ENV_BYTES) { const e = new Error('Payload too large'); e.status = 413; throw e; }
				const dest = assertInside(alldeHome, path.join(alldeHome, rel));
				writeFileAtomic(dest, buf, 0o600);
				counts.alldeHomeFiles++;
				if (top === 'skills') counts.skillsFiles++;
				if (top === 'rules') counts.rulesFiles++;
			}
		}

		// 3. VS Code Server User config files (mcp.json, chatLanguageModels.json, keybindings.json)
		if (Array.isArray(body.vscodeUserFiles)) {
			for (const item of body.vscodeUserFiles) {
				if (!item || typeof item.name !== 'string' || typeof item.data !== 'string') continue;
				if (!ALLOWED_VSCODE_USER_FILES.has(item.name)) continue;
				if (++fileCount > MAX_ENV_FILES) { const e = new Error('Too many environment files'); e.status = 400; throw e; }
				const buf = Buffer.from(item.data, 'base64');
				totalBytes += buf.length;
				if (totalBytes > MAX_ENV_BYTES) { const e = new Error('Payload too large'); e.status = 413; throw e; }
				const dest = assertInside(serverUserDir, path.join(serverUserDir, item.name));
				writeFileAtomic(dest, buf, 0o600);
				counts.vscodeUserFiles++;
			}
		}

		// 4. Remote Machine settings.json (merged with safe cross-platform filtering)
		if (body.machineSettings && typeof body.machineSettings === 'object' && !Array.isArray(body.machineSettings)) {
			const filtered = filterMachineSettings(body.machineSettings);
			const keys = Object.keys(filtered);
			if (keys.length) {
				const dest = path.join(serverMachineDir, 'settings.json');
				const existing = readJsonSafe(dest, {});
				const merged = { ...existing, ...filtered };
				writeJsonAtomic(dest, merged, 0o600);
				counts.machineSettingsKeys = keys.length;
			}
		}

		const meta = {
			lastSyncedAt: Date.now(),
			sourceHost: String(body.sourceHost || '').slice(0, 120),
			counts
		};
		writeJsonAtomic(metaFile, meta, 0o600);
		log(`[env-sync] pushed environment from ${meta.sourceHost || 'client'}: ${JSON.stringify(counts)}`);
		return { ok: true, counts, status: getStatus() };
	}

	function exportPull() {
		let rulesAndPersonasJson = '';
		try {
			if (fs.existsSync(rulesFile)) rulesAndPersonasJson = fs.readFileSync(rulesFile, 'utf8');
		} catch { }

		const alldeHomeFiles = [];
		for (const name of ALLOWED_ALLDE_HOME_FILES) {
			const full = path.join(alldeHome, name);
			try {
				if (fs.existsSync(full) && fs.statSync(full).isFile()) {
					alldeHomeFiles.push({ rel: name, data: fs.readFileSync(full).toString('base64') });
				}
			} catch { }
		}
		for (const dirName of ALLOWED_ALLDE_HOME_DIRS) {
			const files = walkFiles(path.join(alldeHome, dirName), MAX_ENV_BYTES / 2, MAX_ENV_FILES / 2);
			for (const f of files) {
				alldeHomeFiles.push({ rel: `${dirName}/${f.rel}`, data: f.data });
			}
		}

		const vscodeUserFiles = [];
		for (const name of ALLOWED_VSCODE_USER_FILES) {
			const full = path.join(serverUserDir, name);
			try {
				if (fs.existsSync(full) && fs.statSync(full).isFile()) {
					vscodeUserFiles.push({ name, data: fs.readFileSync(full).toString('base64') });
				}
			} catch { }
		}

		const machineSettings = readJsonSafe(path.join(serverMachineDir, 'settings.json'), {});
		return {
			ok: true,
			serverHost: os.hostname(),
			exportedAt: Date.now(),
			rulesAndPersonasJson,
			alldeHomeFiles,
			vscodeUserFiles,
			machineSettings
		};
	}

	return {
		getStatus,
		applyPush,
		exportPull,
		paths: { alldeDataRoot, automationDir, rulesFile, alldeHome, serverUserDir, serverMachineDir }
	};
}

module.exports = {
	createEnvSyncService,
	filterMachineSettings,
	isLocalOnlySettingKey,
	ALLOWED_ALLDE_HOME_FILES,
	ALLOWED_ALLDE_HOME_DIRS,
	ALLOWED_VSCODE_USER_FILES
};

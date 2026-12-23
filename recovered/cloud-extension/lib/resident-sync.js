'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { resolveLocalAutomationDir } = require('./env-sync-client.js');

const WEB_REQUIRED_SETTINGS = {
	'window.titleBarStyle': 'custom',
	'window.menuStyle': 'custom',
	'window.dialogStyle': 'custom',
	'files.simpleDialog.enable': true,
	'update.mode': 'none',
	'telemetry.telemetryLevel': 'off',
	'extensions.autoUpdate': false,
	'extensions.autoCheckUpdates': false
};

const SKIPPED_SETTING_KEYS = new Set([
	'allde.data.storagePath',
	'allde.bridge.persistentMode',
	'allde.bridge.tunnelProvider',
	'allde.bridge.ngrokDomain',
	'allde.bridge.tailscaleDomain',
	'terminal.integrated.defaultProfile.windows',
	'terminal.integrated.profiles.windows',
	'terminal.integrated.automationProfile.windows',
	'php.validate.executablePath',
	'python.defaultInterpreterPath',
	'git.path'
]);

const WIN_PATH_RE = /^[A-Za-z]:[\\/]/;
const WIN_BIN_EXT_RE = /\.(?:exe|dll|cmd|bat|vbs|ps1|msi|node)$/i;

function stripJsonComments(raw) {
	let out = '';
	let inStr = false;
	let esc = false;
	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i];
		const next = raw[i + 1];
		if (inStr) {
			out += ch;
			if (esc) esc = false;
			else if (ch === '\\') esc = true;
			else if (ch === '"') inStr = false;
			continue;
		}
		if (ch === '"') { inStr = true; out += ch; continue; }
		if (ch === '/' && next === '/') {
			while (i < raw.length && raw[i] !== '\n') i++;
			out += '\n';
			continue;
		}
		if (ch === '/' && next === '*') {
			i += 2;
			while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i++;
			i++;
			continue;
		}
		out += ch;
	}
	return out.replace(/,\s*([}\]])/g, '$1');
}

function readJsoncSafe(file) {
	try {
		if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return null;
		return JSON.parse(stripJsonComments(fs.readFileSync(file, 'utf8')));
	} catch {
		return null;
	}
}

function resolveVscodeUserDir(context) {
	try {
		if (context && context.globalStorageUri && context.globalStorageUri.scheme === 'file') {
			return path.dirname(path.dirname(context.globalStorageUri.fsPath));
		}
	} catch { }
	try {
		const ptrFile = process.platform === 'win32'
			? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'AllDe', 'data-location.json')
			: process.platform === 'darwin'
				? path.join(os.homedir(), 'Library', 'Application Support', 'AllDe', 'data-location.json')
				: path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'AllDe', 'data-location.json');
		if (fs.existsSync(ptrFile)) {
			const ptr = JSON.parse(fs.readFileSync(ptrFile, 'utf8'));
			if (ptr && typeof ptr.dataRoot === 'string' && ptr.dataRoot.trim()) {
				const candidate = path.join(path.resolve(ptr.dataRoot.trim()), 'user-data', 'User');
				if (fs.existsSync(candidate)) return candidate;
			}
		}
	} catch { }
	return '';
}

function readDesktopVscdbFallback(vscodeUserDir) {
	const result = { globalState: {}, colorTheme: '' };
	if (!vscodeUserDir) return result;
	const dbPath = path.join(vscodeUserDir, 'globalStorage', 'state.vscdb');
	if (!fs.existsSync(dbPath)) return result;
	let db = null;
	try {
		const { DatabaseSync } = require('node:sqlite');
		db = new DatabaseSync(dbPath, { open: true, readOnly: true });
		const extRow = db.prepare("SELECT value FROM ItemTable WHERE key = 'allde.allde'").get();
		if (extRow && typeof extRow.value === 'string') {
			const parsed = JSON.parse(extRow.value);
			if (parsed && typeof parsed === 'object') {
				for (const k of [
					'allde.providers.v1',
					'allde.providers.active',
					'allde.modelGroups.v1',
					'allde.tools.disabled.v1',
					'allde.lastChatModel',
					'allde.arena.autosync.skip.v1'
				]) {
					if (parsed[k] !== undefined) result.globalState[k] = parsed[k];
				}
			}
		}
		const themeRow = db.prepare("SELECT value FROM ItemTable WHERE key = 'colorThemeData'").get();
		if (themeRow && typeof themeRow.value === 'string') {
			const td = JSON.parse(themeRow.value);
			if (td && typeof td.settingsId === 'string' && td.settingsId.trim()) {
				result.colorTheme = td.settingsId.trim();
			}
		}
	} catch { }
	finally {
		try { if (db) db.close(); } catch { }
	}
	return result;
}

function sanitizeMcpServersObject(obj) {
	if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
	const clone = JSON.parse(JSON.stringify(obj));
	for (const mapKey of ['servers', 'mcpServers']) {
		const map = clone[mapKey];
		if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
		for (const [name, entry] of Object.entries(map)) {
			if (!entry || typeof entry !== 'object') continue;
			const cmd = String(entry.command || '').trim();
			const argsStr = Array.isArray(entry.args) ? entry.args.join(' ') : '';
			if (
				WIN_PATH_RE.test(cmd) ||
				/\.(?:exe|cmd|bat|ps1)$/i.test(cmd) ||
				/^(?:powershell|pwsh|cmd)(?:\.exe)?$/i.test(cmd) ||
				/windows-mcp/i.test(name) ||
				/windows-mcp/i.test(cmd) ||
				WIN_PATH_RE.test(argsStr)
			) {
				delete map[name];
			}
		}
	}
	return clone;
}

function sanitizeDesktopSettingsForResident(rawSettings, colorTheme) {
	const out = {};
	if (rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)) {
		for (const [k, v] of Object.entries(rawSettings)) {
			if (SKIPPED_SETTING_KEYS.has(k) || /\.windows$/i.test(k)) continue;
			if (typeof v === 'string' && WIN_PATH_RE.test(v.trim())) continue;
			out[k] = v;
		}
	}
	out['workbench.colorTheme'] = String(colorTheme || out['workbench.colorTheme'] || 'Dark 2026').trim() || 'Dark 2026';
	out['security.workspace.trust.enabled'] = false;
	out['allde.bridge.persistentMode'] = false;
	for (const [k, v] of Object.entries(WEB_REQUIRED_SETTINGS)) {
		out[k] = v;
	}
	return out;
}

function sanitizeWorkBoard(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const clone = JSON.parse(JSON.stringify(raw));
	if (Array.isArray(clone.projects)) {
		for (const p of clone.projects) {
			if (p && typeof p.folder === 'string' && WIN_PATH_RE.test(p.folder)) p.folder = '';
		}
	}
	if (Array.isArray(clone.items)) {
		for (const it of clone.items) {
			if (it && typeof it.folder === 'string' && WIN_PATH_RE.test(it.folder)) it.folder = null;
		}
	}
	return clone;
}

function sanitizeCollabTeams(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const list = Array.isArray(raw.list)
		? raw.list.filter((t) => t && (t.id === 'global' || !WIN_PATH_RE.test(String(t.root || ''))))
		: [];
	if (!list.some((t) => t.id === 'global')) {
		list.unshift({ id: 'global', name: '默认团队', root: '', createdAt: new Date().toISOString() });
	}
	const currentOk = list.some((t) => t.id === raw.current);
	return {
		...raw,
		list,
		current: currentOk ? raw.current : 'global'
	};
}

function sanitizeCollabGlobal(raw) {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
	const clone = JSON.parse(JSON.stringify(raw));
	if (clone.chatRoots && typeof clone.chatRoots === 'object') {
		for (const [k, v] of Object.entries(clone.chatRoots)) {
			if (typeof v === 'string' && WIN_PATH_RE.test(v)) delete clone.chatRoots[k];
		}
	}
	return clone;
}

function copyFilteredDir(srcDir, dstDir, budget, { maxFileBytes = 2 * 1024 * 1024 } = {}) {
	if (!srcDir || !fs.existsSync(srcDir)) return 0;
	let copied = 0;
	function walk(curSrc, curDst) {
		let entries;
		try { entries = fs.readdirSync(curSrc, { withFileTypes: true }); } catch { return; }
		for (const e of entries) {
			if (budget.files >= budget.maxFiles || budget.bytes >= budget.maxBytes) return;
			if (e.isSymbolicLink()) continue;
			if (e.name === '.git' || e.name === 'node_modules' || e.name === '.DS_Store' || e.name.endsWith('.bak') || e.name.endsWith('.tmp')) continue;
			const sFull = path.join(curSrc, e.name);
			const dFull = path.join(curDst, e.name);
			if (e.isDirectory()) {
				walk(sFull, dFull);
			} else if (e.isFile()) {
				if (WIN_BIN_EXT_RE.test(e.name)) continue;
				try {
					const st = fs.statSync(sFull);
					if (st.size > maxFileBytes || budget.bytes + st.size > budget.maxBytes) continue;
					fs.mkdirSync(path.dirname(dFull), { recursive: true });
					fs.copyFileSync(sFull, dFull);
					budget.files += 1;
					budget.bytes += st.size;
					copied += 1;
				} catch { }
			}
		}
	}
	walk(srcDir, dstDir);
	return copied;
}

function writeJsonFile(dest, obj, budget) {
	const raw = JSON.stringify(obj, null, 2) + '\n';
	const bytes = Buffer.byteLength(raw, 'utf8');
	if (budget.bytes + bytes > budget.maxBytes) return false;
	fs.mkdirSync(path.dirname(dest), { recursive: true });
	fs.writeFileSync(dest, raw, { mode: 0o600 });
	budget.files += 1;
	budget.bytes += bytes;
	return true;
}

async function buildResidentEnvSeedDir(stageDir, {
	vscode = null,
	context = null,
	automationDirOverride = '',
	homeDirOverride = '',
	vscodeUserDirOverride = '',
	stateOverride = null
} = {}) {
	fs.mkdirSync(stageDir, { recursive: true, mode: 0o700 });
	const budget = { files: 0, bytes: 0, maxFiles: 1200, maxBytes: 16 * 1024 * 1024 };

	const automationDir = automationDirOverride || resolveLocalAutomationDir();
	const homeDir = homeDirOverride || os.homedir();
	const vscodeUserDir = vscodeUserDirOverride || resolveVscodeUserDir(context);

	let exported = stateOverride;
	if (!exported && vscode && vscode.commands && typeof vscode.commands.executeCommand === 'function') {
		try {
			exported = await vscode.commands.executeCommand('_allde.internal.exportResidentState');
		} catch {
			exported = null;
		}
	}
	const vscdbFallback = readDesktopVscdbFallback(vscodeUserDir);
	const mergedGlobalState = {
		...vscdbFallback.globalState,
		...(exported && exported.globalState && typeof exported.globalState === 'object' ? exported.globalState : {})
	};
	const secrets = exported && exported.secrets && typeof exported.secrets === 'object' ? { ...exported.secrets } : {};
	const rawDesktopSettings = vscodeUserDir ? readJsoncSafe(path.join(vscodeUserDir, 'settings.json')) : null;
	const settingsTheme = rawDesktopSettings && typeof rawDesktopSettings['workbench.colorTheme'] === 'string'
		? rawDesktopSettings['workbench.colorTheme'].trim()
		: '';
	const effectiveTheme = settingsTheme
		|| vscdbFallback.colorTheme
		|| (exported && typeof exported.colorTheme === 'string' ? exported.colorTheme.trim() : '')
		|| 'Dark 2026';

	const stats = {
		rulesAndPersonas: false,
		staff: false,
		workBoard: false,
		automations: false,
		workflows: 0,
		skillsAndHomeFiles: 0,
		collabFiles: 0,
		providers: Array.isArray(mergedGlobalState['allde.providers.v1']) ? mergedGlobalState['allde.providers.v1'].length : 0,
		colorTheme: effectiveTheme
	};

	// 1. Shared Automation (Rules Center, Personas, Collaboration Members, Work Kanban, Automations, Workflows, Memory)
	if (automationDir && fs.existsSync(automationDir)) {
		const rulesObj = readJsoncSafe(path.join(automationDir, 'rules-and-collaboration.v1.json'));
		if (rulesObj && writeJsonFile(path.join(stageDir, 'automation', 'rules-and-collaboration.v1.json'), rulesObj, budget)) {
			stats.rulesAndPersonas = true;
		}
		const staffObj = readJsoncSafe(path.join(automationDir, 'staff', 'employees-and-teams.v1.json'));
		if (staffObj && writeJsonFile(path.join(stageDir, 'automation', 'staff', 'employees-and-teams.v1.json'), staffObj, budget)) {
			stats.staff = true;
		}
		const workObj = sanitizeWorkBoard(readJsoncSafe(path.join(automationDir, 'work', 'work-board.v1.json')));
		if (workObj && writeJsonFile(path.join(stageDir, 'automation', 'work', 'work-board.v1.json'), workObj, budget)) {
			stats.workBoard = true;
		}
		const autoObj = readJsoncSafe(path.join(automationDir, 'autopilot', 'automations.v1.json'));
		if (autoObj && Array.isArray(autoObj.automations)) {
			const cleanAuto = JSON.parse(JSON.stringify(autoObj));
			for (const a of cleanAuto.automations) {
				if (a && typeof a.folder === 'string' && WIN_PATH_RE.test(a.folder)) a.folder = '';
			}
			if (writeJsonFile(path.join(stageDir, 'automation', 'autopilot', 'automations.v1.json'), cleanAuto, budget)) {
				stats.automations = true;
			}
		}
		for (const wfName of ['workflows.v1.json', 'layouts.v1.json']) {
			const wfObj = readJsoncSafe(path.join(automationDir, 'workflows', wfName));
			if (wfObj && writeJsonFile(path.join(stageDir, 'automation', 'workflows', wfName), wfObj, budget)) {
				stats.workflows += 1;
			}
		}
		copyFilteredDir(
			path.join(automationDir, 'scratch-memory'),
			path.join(stageDir, 'automation', 'scratch-memory'),
			budget,
			{ maxFileBytes: 512 * 1024 }
		);
	}

	// 2. ~/.allde, ~/.agents/skills, ~/.claude/skills
	const alldeHome = path.join(homeDir, '.allde');
	if (fs.existsSync(alldeHome)) {
		for (const fName of ['AGENTS.md', 'ai-plugins.json', 'inline-ai.json', 'subagents.json', 'global-skills.json', 'shared-skills.json']) {
			const src = path.join(alldeHome, fName);
			try {
				if (fs.existsSync(src) && fs.statSync(src).isFile()) {
					const st = fs.statSync(src);
					if (st.size <= 512 * 1024 && budget.bytes + st.size <= budget.maxBytes) {
						const dst = path.join(stageDir, 'allde-home', fName);
						fs.mkdirSync(path.dirname(dst), { recursive: true });
						fs.copyFileSync(src, dst);
						budget.files += 1;
						budget.bytes += st.size;
						stats.skillsAndHomeFiles += 1;
					}
				}
			} catch { }
		}
		for (const mcpName of ['mcp.json', 'external-mcp.json']) {
			const cleanMcp = sanitizeMcpServersObject(readJsoncSafe(path.join(alldeHome, mcpName)));
			if (cleanMcp && writeJsonFile(path.join(stageDir, 'allde-home', mcpName), cleanMcp, budget)) {
				stats.skillsAndHomeFiles += 1;
			}
		}
		for (const subDir of ['rules', 'skills', 'commands', 'tools', 'plugins']) {
			stats.skillsAndHomeFiles += copyFilteredDir(
				path.join(alldeHome, subDir),
				path.join(stageDir, 'allde-home', subDir),
				budget
			);
		}
	}
	stats.skillsAndHomeFiles += copyFilteredDir(
		path.join(homeDir, '.agents', 'skills'),
		path.join(stageDir, 'agents-skills'),
		budget
	);
	stats.skillsAndHomeFiles += copyFilteredDir(
		path.join(homeDir, '.claude', 'skills'),
		path.join(stageDir, 'claude-skills'),
		budget
	);

	// 3. Collaboration Canvas / Teams / Blueprint (globalStorage/allde.allde)
	if (vscodeUserDir) {
		const gsAllDe = path.join(vscodeUserDir, 'globalStorage', 'allde.allde');
		const ctDir = path.join(gsAllDe, 'collab-team');
		if (fs.existsSync(ctDir)) {
			const layoutObj = readJsoncSafe(path.join(ctDir, 'canvas-layout.json'));
			if (layoutObj && writeJsonFile(path.join(stageDir, 'global-storage', 'collab-team', 'canvas-layout.json'), layoutObj, budget)) {
				stats.collabFiles += 1;
			}
			const teamsObj = sanitizeCollabTeams(readJsoncSafe(path.join(ctDir, 'teams.json')));
			if (teamsObj && writeJsonFile(path.join(stageDir, 'global-storage', 'collab-team', 'teams.json'), teamsObj, budget)) {
				stats.collabFiles += 1;
			}
			const globalObj = sanitizeCollabGlobal(readJsoncSafe(path.join(ctDir, 'global.json')));
			if (globalObj && writeJsonFile(path.join(stageDir, 'global-storage', 'collab-team', 'global.json'), globalObj, budget)) {
				stats.collabFiles += 1;
			}
		}
		stats.collabFiles += copyFilteredDir(
			path.join(gsAllDe, 'blueprint'),
			path.join(stageDir, 'global-storage', 'blueprint'),
			budget
		);
	}

	// 4. VS Code User Config (settings.json with desktop theme, keybindings, snippets, mcp.json, chatLanguageModels.json)
	const cleanSettings = sanitizeDesktopSettingsForResident(rawDesktopSettings, effectiveTheme);
	writeJsonFile(path.join(stageDir, 'vscode-user', 'settings.json'), cleanSettings, budget);
	if (vscodeUserDir) {
		for (const fName of ['keybindings.json', 'chatLanguageModels.json']) {
			const src = path.join(vscodeUserDir, fName);
			try {
				if (fs.existsSync(src) && fs.statSync(src).isFile()) {
					const st = fs.statSync(src);
					if (st.size <= 512 * 1024 && budget.bytes + st.size <= budget.maxBytes) {
						const dst = path.join(stageDir, 'vscode-user', fName);
						fs.mkdirSync(path.dirname(dst), { recursive: true });
						fs.copyFileSync(src, dst);
						budget.files += 1;
						budget.bytes += st.size;
					}
				}
			} catch { }
		}
		const cleanUserMcp = sanitizeMcpServersObject(readJsoncSafe(path.join(vscodeUserDir, 'mcp.json')));
		if (cleanUserMcp) {
			writeJsonFile(path.join(stageDir, 'vscode-user', 'mcp.json'), cleanUserMcp, budget);
		}
		copyFilteredDir(
			path.join(vscodeUserDir, 'snippets'),
			path.join(stageDir, 'vscode-user', 'snippets'),
			budget,
			{ maxFileBytes: 256 * 1024 }
		);
	}

	// 5. Web-shim storage state (providers, modelGroups, disabled tools, lastChatModel, provider secrets, theme)
	writeJsonFile(path.join(stageDir, 'web-shim-state.json'), {
		version: 1,
		colorTheme: effectiveTheme,
		globalState: mergedGlobalState,
		secrets
	}, budget);

	return { stats, files: budget.files, bytes: budget.bytes };
}

/**
 * Self-contained applier function source (used both directly in local Node/E2E tests
 * and inside the remote `run_as_resident /usr/bin/node` step during residentDeploy).
 */
function applyResidentEnvSeed({ seedDir, residentHome, residentUserHome, appRoot }) {
	const fs2 = require('node:fs');
	const path2 = require('node:path');

	const copyTree = (src, dst) => {
		if (!fs2.existsSync(src)) return;
		const st = fs2.lstatSync(src);
		if (st.isSymbolicLink()) return;
		if (st.isDirectory()) {
			fs2.mkdirSync(dst, { recursive: true, mode: 0o700 });
			for (const name of fs2.readdirSync(src)) {
				copyTree(path2.join(src, name), path2.join(dst, name));
			}
		} else if (st.isFile()) {
			fs2.mkdirSync(path2.dirname(dst), { recursive: true, mode: 0o700 });
			const tmp = dst + '.tmp.' + process.pid;
			fs2.copyFileSync(src, tmp);
			try { fs2.chmodSync(tmp, 0o600); } catch { }
			fs2.renameSync(tmp, dst);
		}
	};

	const shimHome = path2.join(residentHome, 'web-shim');
	const autoHome = path2.join(residentHome, 'automation');
	const userDataUser = path2.join(shimHome, 'user-data', 'User');
	const serverDataUser = path2.join(shimHome, 'server-data', 'data', 'User');

	// 1. Automation store
	copyTree(path2.join(seedDir, 'automation'), autoHome);

	// 2. ~/.allde, ~/.agents/skills, ~/.claude/skills
	copyTree(path2.join(seedDir, 'allde-home'), path2.join(residentUserHome, '.allde'));
	copyTree(path2.join(seedDir, 'agents-skills'), path2.join(residentUserHome, '.agents', 'skills'));
	copyTree(path2.join(seedDir, 'claude-skills'), path2.join(residentUserHome, '.claude', 'skills'));

	// 3. Collaboration & Blueprint globalStorage (both remote server extHost & local user-data)
	copyTree(path2.join(seedDir, 'global-storage'), path2.join(serverDataUser, 'globalStorage', 'allde.allde'));
	copyTree(path2.join(seedDir, 'global-storage'), path2.join(userDataUser, 'globalStorage', 'allde.allde'));

	// 4. VS Code User settings & files
	const seedSettingsFile = path2.join(seedDir, 'vscode-user', 'settings.json');
	let seedSettings = {};
	try { seedSettings = JSON.parse(fs2.readFileSync(seedSettingsFile, 'utf8')); } catch { }
	for (const targetUserDir of [userDataUser, serverDataUser]) {
		fs2.mkdirSync(targetUserDir, { recursive: true, mode: 0o700 });
		const dstSettingsFile = path2.join(targetUserDir, 'settings.json');
		let curSettings = {};
		try {
			if (fs2.existsSync(dstSettingsFile)) {
				curSettings = JSON.parse(fs2.readFileSync(dstSettingsFile, 'utf8'));
			}
		} catch { curSettings = {}; }
		const mergedSettings = { ...curSettings, ...seedSettings };
		fs2.writeFileSync(dstSettingsFile, JSON.stringify(mergedSettings, null, '\t') + '\n', { mode: 0o600 });

		for (const sub of ['keybindings.json', 'chatLanguageModels.json', 'mcp.json', 'snippets']) {
			copyTree(path2.join(seedDir, 'vscode-user', sub), path2.join(targetUserDir, sub));
		}
	}

	// 5. Merge providers, modelGroups, secrets & theme into web-shim-storage/application.json
	const stateFile = path2.join(seedDir, 'web-shim-state.json');
	if (fs2.existsSync(stateFile)) {
		const state = JSON.parse(fs2.readFileSync(stateFile, 'utf8'));
		const storageDir = path2.join(shimHome, 'user-data', 'web-shim-storage');
		fs2.mkdirSync(storageDir, { recursive: true, mode: 0o700 });
		const appJsonFile = path2.join(storageDir, 'application.json');
		let appData = {};
		try {
			if (fs2.existsSync(appJsonFile)) {
				appData = JSON.parse(fs2.readFileSync(appJsonFile, 'utf8')) || {};
			}
		} catch { appData = {}; }

		let extState = {};
		try {
			if (typeof appData['allde.allde'] === 'string') {
				extState = JSON.parse(appData['allde.allde']) || {};
			}
		} catch { extState = {}; }

		const incomingGs = state.globalState && typeof state.globalState === 'object' ? state.globalState : {};
		if (Array.isArray(incomingGs['allde.providers.v1'])) {
			const existingProviders = Array.isArray(extState['allde.providers.v1']) ? extState['allde.providers.v1'] : [];
			const incomingIds = new Set(incomingGs['allde.providers.v1'].map((p) => p && p.id).filter(Boolean));
			const keptServerOnly = existingProviders.filter((p) => p && p.id && !incomingIds.has(p.id));
			extState['allde.providers.v1'] = [...incomingGs['allde.providers.v1'], ...keptServerOnly];
		}
		if (Array.isArray(incomingGs['allde.modelGroups.v1'])) {
			const existingGroups = Array.isArray(extState['allde.modelGroups.v1']) ? extState['allde.modelGroups.v1'] : [];
			const incomingGroupIds = new Set(incomingGs['allde.modelGroups.v1'].map((g) => g && g.id).filter(Boolean));
			const keptGroups = existingGroups.filter((g) => g && g.id && !incomingGroupIds.has(g.id));
			extState['allde.modelGroups.v1'] = [...incomingGs['allde.modelGroups.v1'], ...keptGroups];
		}
		for (const k of ['allde.providers.active', 'allde.tools.disabled.v1', 'allde.lastChatModel', 'allde.arena.autosync.skip.v1']) {
			if (incomingGs[k] !== undefined) extState[k] = incomingGs[k];
		}
		appData['allde.allde'] = JSON.stringify(extState);

		// Clear stale cached colorThemeData if theme changed so browser workbench applies the synced theme immediately
		if (state.colorTheme) {
			try {
				if (typeof appData.colorThemeData === 'string') {
					const cachedTheme = JSON.parse(appData.colorThemeData);
					if (!cachedTheme || cachedTheme.settingsId !== state.colorTheme) {
						delete appData.colorThemeData;
					}
				}
			} catch {
				delete appData.colorThemeData;
			}
		}

		// Encrypt secrets with the server's own web-shim secret.key
		const secretsModuleCandidates = [
			path2.join(appRoot, 'web-shim', 'lib', 'secrets.cjs'),
			path2.join(appRoot, '..', 'recovered', 'web-shim', 'lib', 'secrets.cjs')
		];
		const secretsModPath = secretsModuleCandidates.find((p) => fs2.existsSync(p));
		const incomingSecrets = state.secrets && typeof state.secrets === 'object' ? state.secrets : {};
		if (secretsModPath && Object.keys(incomingSecrets).length > 0) {
			fs2.mkdirSync(shimHome, { recursive: true, mode: 0o700 });
			const { createSecrets } = require(secretsModPath);
			const cipher = createSecrets(shimHome);
			for (const [sKey, sVal] of Object.entries(incomingSecrets)) {
				if (typeof sVal !== 'string' || !sVal.trim()) continue;
				const storageKey = 'secret://' + JSON.stringify({ extensionId: 'allde.allde', key: sKey });
				appData[storageKey] = cipher.encrypt(sVal);
			}
		}

		const tmpApp = appJsonFile + '.tmp.' + process.pid;
		fs2.writeFileSync(tmpApp, JSON.stringify(appData), { mode: 0o600 });
		fs2.renameSync(tmpApp, appJsonFile);
	}
}

function buildApplyResidentEnvRemoteUserScript(seedDigest) {
	const fnSource = applyResidentEnvSeed.toString();
	return [
		'SEED_FILE="$1"',
		'if [ -n "$SEED_FILE" ] && [ -f "$SEED_FILE" ]; then',
		'  seed_stage="$(mktemp -d "$HOME/.allde-seed.XXXXXXXX")"',
		'  chmod 700 "$seed_stage"',
		'  cp -f "$SEED_FILE" "$seed_stage/seed.tgz"',
		`  echo '${seedDigest}  seed.tgz' | (cd "$seed_stage" && sha256sum -c -)`,
		'  mkdir -p "$seed_stage/unpacked"',
		'  tar --no-same-owner -xzf "$seed_stage/seed.tgz" -C "$seed_stage/unpacked"',
		`  /usr/bin/node -e ${"'" + (`(${fnSource})({ seedDir: process.argv[1], residentHome: process.env.HOME + "/.allde-resident", residentUserHome: process.env.HOME, appRoot: process.env.HOME + "/allde-resident" });`).replace(/'/g, "'\\''") + "'"} "$seed_stage/unpacked"`,
		'  rm -rf -- "$seed_stage"',
		'fi'
	].join('\n');
}

module.exports = {
	buildResidentEnvSeedDir,
	applyResidentEnvSeed,
	buildApplyResidentEnvRemoteUserScript,
	sanitizeDesktopSettingsForResident,
	sanitizeMcpServersObject,
	sanitizeCollabTeams
};

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { cloudJson } = require('./tunnel-client.js');

const MAX_TOTAL_BYTES = 28 * 1024 * 1024;
const MAX_FILES = 1500;

const ALLDE_HOME_FILES = ['AGENTS.md', 'ai-plugins.json', 'inline-ai.json'];
const ALLDE_HOME_DIRS = ['rules', 'skills'];
const VSCODE_USER_FILES = ['mcp.json', 'chatLanguageModels.json', 'keybindings.json'];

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
		if (!fs.existsSync(file)) return null;
		const txt = fs.readFileSync(file, 'utf8');
		return JSON.parse(stripJsonComments(txt));
	} catch {
		return null;
	}
}

/**
 * Resolve AllDe's local shared-automation directory using the exact same priority
 * chain as AutomationService (ALLDE_AUTOMATION_HOME -> ALLDE_DATA_ROOT -> data-location.json -> default).
 */
function resolveLocalAutomationDir() {
	const custom = String(process.env.ALLDE_AUTOMATION_HOME || '').trim();
	if (custom && path.isAbsolute(custom)) return path.resolve(custom);
	const hubEnv = String(process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE || '').trim();
	if (hubEnv) return path.join(path.resolve(hubEnv), 'shared-automation');
	try {
		const ptrFile = process.platform === 'win32'
			? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'AllDe', 'data-location.json')
			: process.platform === 'darwin'
				? path.join(os.homedir(), 'Library', 'Application Support', 'AllDe', 'data-location.json')
				: path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'AllDe', 'data-location.json');
		if (fs.existsSync(ptrFile)) {
			const ptr = JSON.parse(fs.readFileSync(ptrFile, 'utf8'));
			if (ptr && typeof ptr.dataRoot === 'string' && ptr.dataRoot.trim()) {
				return path.join(path.resolve(ptr.dataRoot.trim()), 'shared-automation');
			}
		}
	} catch { }
	const userRoot = process.platform === 'win32'
		? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'))
		: (process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'));
	const legacy = path.join(userRoot, 'AllDe', 'shared-automation');
	return fs.existsSync(legacy) ? legacy : path.join(userRoot, 'AllDe', 'Data', 'shared-automation');
}

function resolveVscodeUserDir(context) {
	try {
		if (context && context.globalStorageUri && context.globalStorageUri.scheme === 'file') {
			const globalDir = path.dirname(context.globalStorageUri.fsPath);
			return path.dirname(globalDir);
		}
	} catch { }
	return '';
}

function walkDirBase64(baseDir, budget) {
	const out = [];
	if (!fs.existsSync(baseDir)) return out;
	function walk(dir, prefix) {
		let entries;
		try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
		for (const e of entries) {
			if (budget.files >= MAX_FILES) return;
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
					if (budget.bytes + st.size > MAX_TOTAL_BYTES) continue;
					budget.bytes += st.size;
					budget.files += 1;
					out.push({ rel, data: fs.readFileSync(full).toString('base64') });
				} catch { }
			}
		}
	}
	walk(baseDir, '');
	return out;
}

function collectLocalEnvPayload({
	context = null,
	includeVscodeConfig = true,
	automationDirOverride = '',
	alldeHomeOverride = '',
	vscodeUserDirOverride = ''
} = {}) {
	const automationDir = automationDirOverride || resolveLocalAutomationDir();
	const alldeHome = alldeHomeOverride || path.join(os.homedir(), '.allde');
	const vscodeUserDir = vscodeUserDirOverride || resolveVscodeUserDir(context);
	const budget = { bytes: 0, files: 0 };

	let rulesAndPersonasJson = '';
	const rulesFile = path.join(automationDir, 'rules-and-collaboration.v1.json');
	try {
		if (fs.existsSync(rulesFile) && fs.statSync(rulesFile).isFile()) {
			const txt = fs.readFileSync(rulesFile, 'utf8');
			JSON.parse(txt); // ensure valid JSON before shipping
			rulesAndPersonasJson = txt;
			budget.bytes += Buffer.byteLength(txt, 'utf8');
			budget.files += 1;
		}
	} catch { }

	const alldeHomeFiles = [];
	for (const name of ALLDE_HOME_FILES) {
		const full = path.join(alldeHome, name);
		try {
			if (fs.existsSync(full) && fs.statSync(full).isFile()) {
				const buf = fs.readFileSync(full);
				if (budget.bytes + buf.length <= MAX_TOTAL_BYTES) {
					budget.bytes += buf.length;
					budget.files += 1;
					alldeHomeFiles.push({ rel: name, data: buf.toString('base64') });
				}
			}
		} catch { }
	}
	for (const dirName of ALLDE_HOME_DIRS) {
		const files = walkDirBase64(path.join(alldeHome, dirName), budget);
		for (const f of files) {
			alldeHomeFiles.push({ rel: `${dirName}/${f.rel}`, data: f.data });
		}
	}

	const vscodeUserFiles = [];
	let machineSettings = {};
	if (includeVscodeConfig && vscodeUserDir) {
		for (const name of VSCODE_USER_FILES) {
			const full = path.join(vscodeUserDir, name);
			try {
				if (fs.existsSync(full) && fs.statSync(full).isFile()) {
					const buf = fs.readFileSync(full);
					if (budget.bytes + buf.length <= MAX_TOTAL_BYTES) {
						budget.bytes += buf.length;
						budget.files += 1;
						vscodeUserFiles.push({ name, data: buf.toString('base64') });
					}
				}
			} catch { }
		}
		const rawSettings = readJsoncSafe(path.join(vscodeUserDir, 'settings.json'));
		if (rawSettings && typeof rawSettings === 'object' && !Array.isArray(rawSettings)) {
			machineSettings = rawSettings;
		}
	}

	return {
		sourceHost: os.hostname(),
		rulesAndPersonasJson,
		alldeHomeFiles,
		vscodeUserFiles,
		machineSettings,
		summary: {
			hasRulesAndPersonas: !!rulesAndPersonasJson,
			alldeHomeFilesCount: alldeHomeFiles.length,
			vscodeUserFilesCount: vscodeUserFiles.length,
			settingsKeysCount: Object.keys(machineSettings).length
		}
	};
}

function writeFileAtomic(dest, buf) {
	fs.mkdirSync(path.dirname(dest), { recursive: true });
	const tmp = `${dest}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
	fs.writeFileSync(tmp, buf, { mode: 0o600 });
	fs.renameSync(tmp, dest);
}

function formatPushSummary(counts) {
	const parts = [];
	if (counts.rulesAndPersonas) parts.push('规则与人设库');
	if (counts.skillsFiles) parts.push(`${counts.skillsFiles} 个 Skills 文件`);
	if (counts.rulesFiles) parts.push(`${counts.rulesFiles} 个全局规则文件`);
	const otherHome = (counts.alldeHomeFiles || 0) - (counts.skillsFiles || 0) - (counts.rulesFiles || 0);
	if (otherHome > 0) parts.push(`${otherHome} 项全局指令/插件配置`);
	if (counts.vscodeUserFiles) parts.push(`${counts.vscodeUserFiles} 项工作台/MCP/模型文件`);
	if (counts.machineSettingsKeys) parts.push(`${counts.machineSettingsKeys} 项设置`);
	return parts.length ? `已将本机 AllDe 环境同步到云端（${parts.join('、')}）` : '本机暂无可同步的 AllDe 配置项';
}

async function pushLocalEnvToCloud({ context, conn, includeVscodeConfig = true } = {}) {
	const payload = collectLocalEnvPayload({ context, includeVscodeConfig });
	const hasAny = payload.summary.hasRulesAndPersonas
		|| payload.summary.alldeHomeFilesCount > 0
		|| payload.summary.vscodeUserFilesCount > 0
		|| payload.summary.settingsKeysCount > 0;
	if (!hasAny) {
		return { ok: true, empty: true, message: '本机未发现自定义规则、Skills 或工作台配置，无需同步。' };
	}
	const resp = await cloudJson(conn.serverUrl, '/__oc_cloud/env/push', {
		method: 'POST',
		token: conn.token,
		allowInsecureTls: conn.allowInsecureTls,
		timeoutMs: 120000,
		body: {
			sourceHost: payload.sourceHost,
			rulesAndPersonasJson: payload.rulesAndPersonasJson,
			alldeHomeFiles: payload.alldeHomeFiles,
			vscodeUserFiles: payload.vscodeUserFiles,
			machineSettings: payload.machineSettings
		}
	});
	return {
		ok: true,
		counts: resp.counts || {},
		status: resp.status || null,
		message: formatPushSummary(resp.counts || {})
	};
}

async function pullCloudEnvToLocal({ context, conn, automationDirOverride = '', alldeHomeOverride = '', vscodeUserDirOverride = '' } = {}) {
	const data = await cloudJson(conn.serverUrl, '/__oc_cloud/env/pull', {
		method: 'GET',
		token: conn.token,
		allowInsecureTls: conn.allowInsecureTls,
		timeoutMs: 120000
	});
	const automationDir = automationDirOverride || resolveLocalAutomationDir();
	const alldeHome = alldeHomeOverride || path.join(os.homedir(), '.allde');
	const vscodeUserDir = vscodeUserDirOverride || resolveVscodeUserDir(context);

	let written = 0;
	const parts = [];
	if (typeof data.rulesAndPersonasJson === 'string' && data.rulesAndPersonasJson.trim()) {
		JSON.parse(data.rulesAndPersonasJson);
		const dest = path.join(automationDir, 'rules-and-collaboration.v1.json');
		if (fs.existsSync(dest)) {
			try { fs.copyFileSync(dest, dest + '.pre-pull.bak'); } catch { }
		}
		writeFileAtomic(dest, Buffer.from(data.rulesAndPersonasJson, 'utf8'));
		written++;
		parts.push('规则与人设库');
	}
	let homeCount = 0;
	for (const item of Array.isArray(data.alldeHomeFiles) ? data.alldeHomeFiles : []) {
		if (!item || typeof item.rel !== 'string' || typeof item.data !== 'string') continue;
		const clean = item.rel.replace(/\\/g, '/').replace(/^\/+/, '');
		if (!clean || clean.split('/').some((p) => !p || p === '.' || p === '..')) continue;
		const top = clean.split('/')[0];
		if (!ALLDE_HOME_FILES.includes(clean) && !ALLDE_HOME_DIRS.includes(top)) continue;
		const dest = path.resolve(alldeHome, clean);
		if (!dest.toLowerCase().startsWith(path.resolve(alldeHome).toLowerCase() + path.sep)) continue;
		writeFileAtomic(dest, Buffer.from(item.data, 'base64'));
		homeCount++;
		written++;
	}
	if (homeCount) parts.push(`${homeCount} 个规则/Skills 文件`);

	let userCount = 0;
	if (vscodeUserDir) {
		for (const item of Array.isArray(data.vscodeUserFiles) ? data.vscodeUserFiles : []) {
			if (!item || !VSCODE_USER_FILES.includes(item.name) || typeof item.data !== 'string') continue;
			const dest = path.join(vscodeUserDir, item.name);
			if (fs.existsSync(dest)) {
				try { fs.copyFileSync(dest, dest + '.pre-pull.bak'); } catch { }
			}
			writeFileAtomic(dest, Buffer.from(item.data, 'base64'));
			userCount++;
			written++;
		}
	}
	if (userCount) parts.push(`${userCount} 项工作台配置`);

	return {
		ok: true,
		written,
		message: written
			? `已从云端拉取 AllDe 环境到本机（${parts.join('、')}，原文件已留存 .pre-pull.bak 备份）`
			: '云端尚无已同步的 AllDe 环境配置。'
	};
}

module.exports = {
	resolveLocalAutomationDir,
	collectLocalEnvPayload,
	pushLocalEnvToCloud,
	pullCloudEnvToLocal
};

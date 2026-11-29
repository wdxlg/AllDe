'use strict';
// Unified Data Hub resolver for web-shim (desktop parity + isolated test compatibility).
const fs = require('fs');
const path = require('path');
const os = require('os');

function pointerFilePath() {
	if (process.platform === 'win32') {
		return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenCode', 'data-location.json');
	}
	if (process.platform === 'darwin') {
		return path.join(os.homedir(), 'Library', 'Application Support', 'OpenCode', 'data-location.json');
	}
	return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'OpenCode', 'data-location.json');
}

function defaultDataRoot() {
	if (process.platform === 'win32') {
		return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'OpenCode', 'Data');
	}
	if (process.platform === 'darwin') {
		return path.join(os.homedir(), 'Library', 'Application Support', 'OpenCode', 'Data');
	}
	return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'OpenCode', 'Data');
}

function resolveDataRoot(opencodeRoot) {
	const localData = opencodeRoot ? path.join(opencodeRoot, 'data') : '';
	if (opencodeRoot && (fs.existsSync(path.join(opencodeRoot, '.portable-isolated')) || process.env.OPENCODE_ISOLATED === '1')) {
		return localData;
	}
	// Preserve scratch-root unit test fixtures (e.g. test/webremote-proxy.cjs) where OpenCode.exe is absent and ROOT/data exists
	if (opencodeRoot && !process.env.OPENCODE_DATA_ROOT && !fs.existsSync(path.join(opencodeRoot, 'OpenCode.exe')) && !fs.existsSync(path.join(opencodeRoot, 'resources', 'app')) && fs.existsSync(localData)) {
		return localData;
	}
	const envHub = (process.env.OPENCODE_DATA_ROOT || process.env.VSCODE_PORTABLE || '').trim();
	if (envHub) return path.resolve(envHub);
	try {
		const pf = pointerFilePath();
		if (fs.existsSync(pf)) {
			const parsed = JSON.parse(fs.readFileSync(pf, 'utf8'));
			if (parsed && typeof parsed.dataRoot === 'string' && parsed.dataRoot.trim()) {
				return path.resolve(parsed.dataRoot.trim());
			}
		}
	} catch { }
	const def = defaultDataRoot();
	if (fs.existsSync(def) || !localData || !fs.existsSync(localData)) return def;
	return localData;
}

module.exports = { resolveDataRoot };

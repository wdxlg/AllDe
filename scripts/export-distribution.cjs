#!/usr/bin/env node
// OpenCode: export a copy of the published runtime (<源码>/opencode) that can be handed to
// someone else. It contains exactly the files listed in OPENCODE-RELEASE.json (no data/),
// plus the owner's settings as first-run defaults:
//   data/user-data/User/settings.json, keybindings.json, snippets/  (UI and Bridge settings)
//   data/user-data/floatball/config.json                            (floating ball)
//   data/seed/rules-and-collaboration.v1.json                       (rules, presets, roles,
//        personas, task categories; applied on first start when that machine has no rules yet)
// Never exported: accounts, API keys and secrets, chat sessions, history, logs, caches,
// workspaces, tasks, collaboration events, MCP credentials, tunnel/proxy credentials.
//
// Usage: node scripts/export-distribution.cjs [--out <empty or new folder>] [--verify]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');

const root = path.resolve(__dirname, '..');
const runtime = path.join(root, 'opencode');
const args = process.argv.slice(2);
const flag = name => args.includes(name);
const option = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const stamp = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 13);
const out = path.resolve(option('--out') || path.join(path.dirname(root), 'OpenCode-分发版-' + stamp));
const verify = flag('--verify');

function fail(message) { console.error('[export] ' + message); process.exit(1); }
function inside(base, rel) {
  if (typeof rel !== 'string' || !rel || path.isAbsolute(rel) || rel.split(/[\\/]/).some(p => !p || p === '.' || p === '..')) fail('Unsafe path in release receipt: ' + rel);
  const file = path.resolve(base, rel);
  if (!file.startsWith(path.resolve(base) + path.sep)) fail('Path escapes its root: ' + rel);
  return file;
}
function readJsonc(file) {
  const text = fs.readFileSync(file, 'utf8');
  try { return JSON.parse(text); } catch {}
  // settings.json allows comments and trailing commas.
  const stripped = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str || '').replace(/,(\s*[}\]])/g, '$1');
  return JSON.parse(stripped);
}
const machinePath = value => typeof value === 'string' && (/^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\]/.test(value) || value.includes(os.userInfo().username));
const hasMachinePath = value => machinePath(value) || (!!value && typeof value === 'object' && Object.values(value).some(hasMachinePath));
const secretKey = key => /(token|secret|password|passwd|apikey|api_key|api-key|credential|cookie|authorization|private.?key)/i.test(key);

// ---------------------------------------------------------------- checks
const receiptFile = path.join(runtime, 'OPENCODE-RELEASE.json');
if (!fs.existsSync(receiptFile)) fail('No published runtime at ' + runtime + '; run 打包.cmd first.');
const receipt = JSON.parse(fs.readFileSync(receiptFile, 'utf8'));
if (!Array.isArray(receipt.files) || !receipt.files.length) fail('Release receipt has no files.');
if (receipt.files.some(f => /^(data|\.recovery-profile)([\\/]|$)/i.test(f.path))) fail('Release receipt lists user data; refusing.');
if (fs.existsSync(out) && fs.readdirSync(out).length) fail('Output folder is not empty: ' + out);
if (path.resolve(out).startsWith(path.resolve(runtime) + path.sep) || path.resolve(out) === path.resolve(runtime)) fail('Output folder must be outside the runtime.');

// ---------------------------------------------------------------- program files
const started = Date.now();
let bytes = 0, copied = 0;
fs.mkdirSync(out, { recursive: true });
for (const entry of receipt.files) {
  const from = inside(runtime, entry.path), to = inside(out, entry.path);
  const st = fs.lstatSync(from);
  if (!st.isFile() || st.isSymbolicLink()) fail('Not a regular file: ' + entry.path);
  if (entry.bytes !== undefined && st.size !== entry.bytes) fail('Runtime differs from its receipt (size): ' + entry.path + ' — rebuild with 打包.cmd.');
  if (verify && crypto.createHash('sha256').update(fs.readFileSync(from)).digest('hex') !== entry.sha256) fail('Runtime differs from its receipt (sha256): ' + entry.path);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  bytes += st.size; copied++;
}
fs.copyFileSync(receiptFile, path.join(out, 'OPENCODE-RELEASE.json'));

// ---------------------------------------------------------------- owner's settings as defaults
const resolveOwnerDataHub = () => {
  const envHub = (process.env.OPENCODE_DATA_ROOT || '').trim();
  if (envHub && fs.existsSync(envHub)) return path.resolve(envHub);
  try {
    const ptrFile = process.platform === 'win32'
      ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'OpenCode', 'data-location.json')
      : process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Application Support', 'OpenCode', 'data-location.json')
        : path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'OpenCode', 'data-location.json');
    if (fs.existsSync(ptrFile)) {
      const ptr = JSON.parse(fs.readFileSync(ptrFile, 'utf8'));
      if (ptr && typeof ptr.dataRoot === 'string' && ptr.dataRoot.trim() && fs.existsSync(ptr.dataRoot.trim())) {
        return path.resolve(ptr.dataRoot.trim());
      }
    }
  } catch {}
  const defHub = process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'OpenCode', 'Data')
    : path.join(os.homedir(), '.local', 'share', 'OpenCode', 'Data');
  if (fs.existsSync(defHub)) return defHub;
  return path.join(runtime, 'data');
};
const srcData = resolveOwnerDataHub();
const dstData = path.join(out, 'data');
const report = { settings: [], droppedSettings: [], seed: null, seedNotes: [] };
fs.mkdirSync(path.join(dstData, 'user-data', 'User'), { recursive: true });

const settingsFile = path.join(srcData, 'user-data', 'User', 'settings.json');
if (fs.existsSync(settingsFile)) {
  const settings = readJsonc(settingsFile), kept = {};
  for (const [key, value] of Object.entries(settings)) {
    const text = JSON.stringify(value);
    if (secretKey(key) || /MCP_URL_BASE64=|MCP_URL=https?:|\/mcp\/[0-9a-f]{32}|trycloudflare\.com\/mcp\/|\bsk-[A-Za-z0-9]{20,}/.test(text)) { report.droppedSettings.push(key + ' (credential)'); continue; }
    if (hasMachinePath(value)) { report.droppedSettings.push(key + ' (path on this PC)'); continue; }
    kept[key] = value;
  }
  fs.writeFileSync(path.join(dstData, 'user-data', 'User', 'settings.json'), JSON.stringify(kept, null, 4) + '\n');
  report.settings = Object.keys(kept);
}
for (const name of ['keybindings.json']) {
  const file = path.join(srcData, 'user-data', 'User', name);
  if (fs.existsSync(file)) { fs.copyFileSync(file, path.join(dstData, 'user-data', 'User', name)); report.settings.push(name); }
}
const snippets = path.join(srcData, 'user-data', 'User', 'snippets');
if (fs.existsSync(snippets) && fs.readdirSync(snippets).length) { fs.cpSync(snippets, path.join(dstData, 'user-data', 'User', 'snippets'), { recursive: true }); report.settings.push('snippets/'); }
const floatball = path.join(srcData, 'user-data', 'floatball', 'config.json');
if (fs.existsSync(floatball)) {
  fs.mkdirSync(path.join(dstData, 'user-data', 'floatball'), { recursive: true });
  fs.copyFileSync(floatball, path.join(dstData, 'user-data', 'floatball', 'config.json'));
  report.settings.push('floatball/config.json');
}
const argv = path.join(srcData, 'argv.json');
if (fs.existsSync(argv)) {
  try {
    const value = readJsonc(argv); delete value['crash-reporter-id'];
    fs.writeFileSync(path.join(dstData, 'argv.json'), JSON.stringify(value, null, 4) + '\n');
    report.settings.push('argv.json (without crash-reporter-id)');
  } catch { /* the app recreates it */ }
}

// Rules, presets, roles: the shared store lives outside the program folder.
const custom = process.env.OPENCODE_AUTOMATION_HOME?.trim();
const userRoot = process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local')) : (process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'));
const hubRulesCandidate = path.join(srcData, 'shared-automation', 'rules-and-collaboration.v1.json');
const store = custom
  ? path.join(custom, 'rules-and-collaboration.v1.json')
  : (fs.existsSync(hubRulesCandidate) ? hubRulesCandidate : path.join(userRoot, 'OpenCode', 'shared-automation', 'rules-and-collaboration.v1.json'));
if (fs.existsSync(store)) {
  const state = JSON.parse(fs.readFileSync(store, 'utf8'));
  if (state.format !== 'opencode.rules-and-collaboration') fail('Unknown rules store format: ' + store);
  // Runtime and per-machine records start empty on the new PC; everything else is configuration.
  const empty = { bindings: {}, workspaces: {}, agents: {}, tasks: [], events: [], messages: [], messageSequence: 0 };
  const seed = { ...state, ...Object.fromEntries(Object.keys(empty).filter(k => k in state).map(k => [k, empty[k]])), revision: 1 };
  const text = JSON.stringify(seed, null, 2) + '\n';
  for (const m of text.matchAll(/[A-Za-z]:[\\/]{1,2}[^"\s]{0,60}/g)) report.seedNotes.push(m[0]);
  fs.mkdirSync(path.join(dstData, 'seed'), { recursive: true });
  fs.writeFileSync(path.join(dstData, 'seed', 'rules-and-collaboration.v1.json'), text);
  report.seed = {
    rules: (seed.ruleLibrary || []).length, presets: (seed.presets || []).length, roles: (seed.roles || []).length,
    personas: (seed.personaLibrary || []).length, taskCategories: (seed.taskCategories || []).length,
    collaborationEnabled: seed.collaborationEnabled === true,
  };
}

fs.writeFileSync(path.join(out, '分发说明.txt'), [
  'OpenCode 分发版（' + (receipt.sourceCommit ? '源码提交 ' + String(receipt.sourceCommit).slice(0, 8) + '，' : '') + '导出于 ' + new Date().toLocaleString('zh-CN') + '）',
  '',
  '使用：把整个文件夹放到任意位置（可含中文路径），双击 OpenCode.exe。',
  '首次启动会套用导出者的设置、规则、预设和角色；本机已有规则时不会覆盖。',
  '不包含：导出者的账号、API 密钥、聊天记录、历史、日志、缓存、工作区和任务。模型与账号需自行登录配置。',
  'Windows-MCP（桌面操作）首次连接会自动下载 Python 3.14 与依赖（约 300MB），需要联网。',
  ''
].join('\r\n'), 'utf8');

const summary = { success: true, out, files: copied, megabytes: Math.round(bytes / 1048576), verified: verify, seconds: Math.round((Date.now() - started) / 1000), ...report };
console.log('EXPORT ' + JSON.stringify(summary));

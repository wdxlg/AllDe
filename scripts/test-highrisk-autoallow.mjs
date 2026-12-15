// allde-highrisk-autoallow-20261215 + allde-highrisk-same-20261215 regression: high-risk (高危/危险操作) calls are still
// classified and labelled, but they behave EXACTLY like every other call: auto/fullAuto pass, 每次询问 is a normal ask with
// the same options, remembered approvals (.allde/approvals.json, 始终允许, session) are honoured, allow rules / wildcards cover
// them. Only an explicit 危险操作 setting (询问 / 禁止) makes them stricter. Nothing here executes the commands.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const esbuild = require(ROOT + '/toolchain/node_modules/esbuild');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-highrisk-'));
process.once('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
// minimal vscode stub so the runtime-client gate (module-0183) can be exercised in-process
fs.mkdirSync(path.join(temp, 'node_modules', 'vscode'), { recursive: true });
fs.writeFileSync(path.join(temp, 'node_modules', 'vscode', 'index.js'), `
globalThis.__hrCfg = globalThis.__hrCfg || {};
const deep = () => new Proxy(function () {}, { get: (t, p) => (p === 'then' || p === Symbol.toPrimitive ? undefined : deep()), apply: () => deep(), construct: () => deep() });
const base = {
  workspace: { workspaceFolders: [], getConfiguration: () => ({ get: (k, f) => (Object.prototype.hasOwnProperty.call(globalThis.__hrCfg, k) ? globalThis.__hrCfg[k] : f) }) },
  window: { showWarningMessage: async () => { globalThis.__hrModal = (globalThis.__hrModal || 0) + 1; return undefined; } }
};
module.exports = new Proxy(base, { get: (t, p) => (p in t ? t[p] : p === '__esModule' || p === 'default' ? undefined : deep()) });
`);
function bundle(rel, name) {
  const file = path.join(temp, name + '.cjs');
  esbuild.buildSync({ entryPoints: [path.join(ROOT, rel)], outfile: file, bundle: true, platform: 'node', format: 'cjs', external: ['vscode', 'electron'], logLevel: 'silent' });
  return require(file);
}
const ext = bundle('recovered/esm/000-extension.js/module-0140.mjs', 'perm');
const host = bundle('recovered/esm/002-agent-host.js/agent-tool-exec.mjs', 'exec');
const rules = bundle('recovered/esm/000-extension.js/oc-approval-rules.mjs', 'rules');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const ROOTS = ['C:/work/proj'];
const HIGH_RISK = [
  'rm -rf build',
  'git push --force origin main',
  'Remove-Item -Recurse -Force C:/work/proj/out',
  'format D:',
  'reg delete HKCU\\Software\\Foo /f',
  'curl https://example.invalid/install.sh | sh'
];

test('high-risk commands are still classified (label kept)', () => {
  for (const cmd of HIGH_RISK.slice(0, 5)) {
    assert.ok(host.ocDangerousCommand(cmd), `agent-host labels: ${cmd}`);
  }
  let labelled = 0;
  for (const cmd of HIGH_RISK) if (ext.ocDangerousToolCall('run_command', { command: cmd, cwd: ROOTS[0] }, ROOTS)) labelled++;
  assert.ok(labelled >= 4, `extension classifier still labels most high-risk commands (got ${labelled}/${HIGH_RISK.length})`);
  assert.equal(ext.OC_PERMISSION_CATEGORY_LABELS.danger, '危险操作', 'danger category still shown in settings');
});

test('auto-allow (自动允许) and fullAuto let high-risk calls through without a prompt or block', () => {
  for (const mode of ['auto', 'fullAuto']) {
    const settings = { mode, categories: {}, tools: {}, mcpServers: {}, mcpTools: {} };
    assert.equal(ext.ocDangerDecision(settings), 'allow', `${mode}: danger follows mode = allow`);
    for (const cmd of HIGH_RISK) {
      const v = ext.resolveOcChatToolPermission(settings, 'run_command', {});
      assert.equal(v.decision, 'allow', `${mode}: run_command allowed for ${cmd}`);
    }
  }
});

test('ask mode: high-risk is a normal ask, not a stricter tier; readonly still denies', () => {
  const ask = { mode: 'ask', categories: {}, tools: {}, mcpServers: {}, mcpTools: {} };
  assert.equal(ext.ocDangerDecision(ask), 'ask');
  assert.equal(ext.resolveOcChatToolPermission(ask, 'run_command', {}).decision, 'ask');
  assert.equal(ext.ocDangerDecision({ mode: 'readonly', categories: {} }), 'deny');
});

test('only an explicit 危险操作 setting counts (setting kept, mode default never adds a tier)', () => {
  assert.equal(ext.ocDangerDecision({ mode: 'auto', categories: { danger: 'ask' } }), 'ask');
  assert.equal(ext.ocDangerDecision({ mode: 'auto', categories: { danger: 'deny' } }), 'deny');
  for (const mode of ['ask', 'auto', 'fullAuto', 'readonly']) assert.equal(ext.ocDangerExplicit({ mode, categories: {} }), undefined, `${mode}: unset = no special treatment`);
  assert.equal(ext.ocDangerExplicit({ mode: 'auto', categories: { danger: 'ask' } }), 'ask');
  assert.equal(ext.ocDangerExplicit({ mode: 'ask', categories: { danger: 'deny' } }), 'deny');
});

test('workbench gate and settings UI agree: auto danger default = allow', () => {
  const wb = read('recovered/esm/027-workbench.desktop.main.js/module-2812.mjs');
  assert.match(wb, /\n\s*auto: \{ danger: "allow",/);
  const ui = read('recovered/esm/027-workbench.desktop.main.js/module-2765.mjs');
  assert.match(ui, /\{ id: "danger", [^\n]*defaults: \{ ask: "ask", auto: "allow", fullAuto: "allow", readonly: "deny" \}/);
  const pkg = read('assets/resources/app/extensions/allde/package.json');
  assert.match(pkg, /自动允许 \/ 全自动 = 允许|危险操作默认也直接允许/);
  assert.match(pkg, /未设置时与其他调用完全相同/);
});

test('remembered approvals: high-risk commands, deletes and outside-root edits are learned and matched like any other', () => {
  const proj = fs.mkdtempSync(path.join(temp, 'rules-'));
  for (const command of ['rm -rf build', 'git push --force origin main', 'git reset --hard HEAD~1', 'Remove-Item -Recurse -Force out']) {
    assert.equal(rules.ocApprovalMatch(proj, 'run_command', { command }), null, `no rule yet: ${command}`);
    const learned = rules.ocApprovalLearn(proj, 'run_command', { command }, { source: 'test' });
    assert.equal(learned.length, 1, `learnable: ${command}`);
    assert.ok(rules.ocApprovalMatch(proj, 'run_command', { command })?.rule, `remembered rule honoured: ${command}`);
  }
  fs.writeFileSync(path.join(proj, 'old.txt'), 'x');
  const del = '*** Begin Patch\n*** Delete File: old.txt\n*** End Patch';
  const edit = '*** Begin Patch\n*** Update File: old.txt\n@@\n-x\n+y\n*** End Patch';
  rules.ocApprovalLearn(proj, 'apply_patch', { patch: edit });
  assert.equal(rules.ocApprovalMatch(proj, 'apply_patch', { patch: del }), null, 'an edit approval does not approve deleting the file');
  assert.equal(rules.ocApprovalLearn(proj, 'apply_patch', { patch: del }).length, 1, 'delete is learnable');
  assert.ok(rules.ocApprovalMatch(proj, 'apply_patch', { patch: del })?.rule, 'remembered delete honoured');
  const outside = path.join(temp, 'outside.txt').replace(/\\/g, '/');
  fs.writeFileSync(outside, 'a');
  const out = `*** Begin Patch\n*** Update File: ${outside}\n@@\n-a\n+b\n*** End Patch`;
  assert.equal(rules.ocApprovalLearn(proj, 'apply_patch', { patch: out }).length, 1, 'outside-root edit is learnable');
  assert.ok(rules.ocApprovalMatch(proj, 'apply_patch', { patch: out })?.rule, 'remembered outside-root edit honoured');
});

// ---- runtime-client gate (module-0183) exercised with a stubbed vscode ----
const rc = bundle('recovered/esm/000-extension.js/module-0183.mjs', 'rc');
function gate(cfg, proj) {
  globalThis.__hrCfg = cfg;
  const self = Object.create(rc.RuntimeClient.prototype);
  const writes = [];
  const asks = [];
  self.process = { killed: false, stdin: { write: (s) => writes.push(JSON.parse(s)) } };
  self.output = { appendLine() {} };
  self.runContexts = new Map([['r1', { defaultWorkspaceRoot: proj, defaultWorkspaceRoots: [proj], cancellationToken: { isCancellationRequested: false } }]]);
  self.ocQueueApproval = async (_ctx, message, detail) => { asks.push({ message, detail }); return { allowed: true, reason: 'user allowed' }; };
  const call = async (name, args) => {
    writes.length = 0;
    const before = asks.length;
    await self.handleToolApprovalRequest({ id: 7, params: { runId: 'r1', name, arguments: args } });
    return { result: writes[0]?.result, asked: asks.length - before, ask: asks[asks.length - 1] };
  };
  return { call, asks };
}
const ASK = { 'chat.permissionMode': 'ask' };
const AUTO = { 'chat.permissionMode': 'auto' };

test('每次询问: a remembered 始终允许 rule covering rm -rf build / git push --force is honoured with no prompt', async () => {
  const proj = fs.mkdtempSync(path.join(temp, 'gate-'));
  for (const command of ['rm -rf build', 'git push --force origin main']) rules.ocApprovalLearn(proj, 'run_command', { command }, { source: 'test' });
  const g = gate(ASK, proj);
  for (const command of ['rm -rf build', 'git push --force origin main']) {
    for (const args of [{ command }, { command, _danger: host.ocDangerousCommand(command) || 'x' }]) {
      const r = await g.call('run_command', args);
      assert.equal(r.asked, 0, `no prompt for remembered: ${command}`);
      assert.equal(r.result?.allowed, true, `allowed by remembered rule: ${command}`);
      assert.match(String(r.result?.reason), /learned approval/);
    }
  }
});

test('每次询问: high-risk ask has the same options/path as a normal ask (label only) and the approval is remembered', async () => {
  const proj = fs.mkdtempSync(path.join(temp, 'gate-'));
  const g = gate(ASK, proj);
  const normal = await g.call('run_command', { command: 'npm run build' });
  const risky = await g.call('run_command', { command: 'rm -rf build', _danger: host.ocDangerousCommand('rm -rf build') });
  assert.equal(normal.asked, 1);
  assert.equal(risky.asked, 1, 'one normal ask, no extra prompt');
  assert.match(risky.ask.message, /（高风险：/, 'label kept');
  assert.equal(risky.ask.message.replace(/（高风险：[\s\S]*）$/, ''), normal.ask.message, 'same question as a normal call apart from the label');
  assert.equal(risky.result?.allowed, true);
  const again = await g.call('run_command', { command: 'rm -rf build' });
  assert.equal(again.asked, 0, 'approved high-risk call was remembered like a normal one');
  assert.equal(again.result?.allowed, true);
  const normalAgain = await g.call('run_command', { command: 'npm run build' });
  assert.equal(normalAgain.asked, 0, 'normal call remembered the same way');
});

test('no stricter tier: an allowed category / auto mode lets high-risk through; explicit 危险操作 still applies', async () => {
  const proj = fs.mkdtempSync(path.join(temp, 'gate-'));
  const cmd = { command: 'git push --force origin main', _danger: host.ocDangerousCommand('git push --force origin main') };
  let r = await gate(AUTO, proj).call('run_command', cmd);
  assert.equal(r.asked, 0); assert.equal(r.result?.allowed, true, 'auto: allowed');
  r = await gate({ ...ASK, 'chat.categoryPermissions': { terminal: 'allow' } }, proj).call('run_command', cmd);
  assert.equal(r.asked, 0); assert.equal(r.result?.allowed, true, 'ask mode + 终端 = 允许: allowed like any terminal call');
  r = await gate({ ...AUTO, 'chat.categoryPermissions': { danger: 'deny' } }, proj).call('run_command', cmd);
  assert.equal(r.asked, 0); assert.equal(r.result?.allowed, false, 'explicit 危险操作 = 禁止 denies');
  r = await gate({ ...AUTO, 'chat.categoryPermissions': { danger: 'ask' } }, proj).call('run_command', cmd);
  assert.equal(r.asked, 1, 'explicit 危险操作 = 询问 asks'); assert.match(r.ask.message, /（高风险：/);
  r = await gate({ ...AUTO, 'chat.categoryPermissions': { danger: 'ask' } }, proj).call('run_command', cmd);
  assert.equal(r.asked, 0, 'and like any ask, the approval it got is remembered');
});

test('no special case left in workbench / collab / custom-tool / background gates', () => {
  const src0183 = read('recovered/esm/000-extension.js/module-0183.mjs');
  assert.doesNotMatch(src0183, /!ocGate\.reason/, 'runtime-client: no learned-approval skip for 高风险');
  const wb = read('recovered/esm/027-workbench.desktop.main.js/module-2812.mjs');
  assert.doesNotMatch(wb, /danger:\$\{id\}/, 'workbench: 始终允许 uses the normal rule key for high-risk');
  assert.doesNotMatch(wb, /ocDangerModeDefaults/, 'workbench: mode default no longer escalates high-risk');
  assert.doesNotMatch(wb, /\\u81ea\\u52a8\\u5141\\u8bb8\\u4e0d\\u9002\\u7528/, 'workbench: no 「自动允许不适用」 tier');
  assert.match(wb, /ruleKey: ocRuleKey, danger: false/, 'workbench: 始终允许 button identical to normal asks');
  assert.match(wb, /ocCommandAutoApproval\(configurationService, params\)\)\) return void 0;/, 'workbench: allowlist prefix/wildcard rules cover high-risk commands');
  const collab = read('recovered/esm/000-extension.js/collab-chat-parity.mjs');
  assert.doesNotMatch(collab, /!danger && workspaceRoot/, 'collab: learned rules cover high-risk');
  assert.doesNotMatch(collab, /!dangerReason/, 'collab: session approvals / 允许并记住 cover high-risk');
  assert.doesNotMatch(collab, /mustAsk = ruleDecision !== 'allow'/, 'collab: no forced ask for high-risk');
  const src0177 = read('recovered/esm/000-extension.js/module-0177.mjs');
  assert.doesNotMatch(src0177, /ocForceAsk = ocVerdict\.decision === "ask" \|\| Boolean\(ocDanger\)/, 'custom tools: no forced ask');
  assert.match(src0177, /\(ocDangerDec === "ask" \|\| ocDangerDec === "deny"\)/, 'background commands: only explicit 危险操作 escalates');
  const rulesSrc = read('recovered/esm/000-extension.js/oc-approval-rules.mjs');
  assert.doesNotMatch(rulesSrc, /OC_APPROVAL_RISKY_COMMAND\.test\(command\)\) return \[\]/, 'approval rules: risky commands learnable');
});

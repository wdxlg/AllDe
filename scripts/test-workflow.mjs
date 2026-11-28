// 工作流（workflow-store）检查：定义校验、变量替换、条件、执行引擎（重试 / 超时 / 失败继续 / 条件分支 / 人工确认 / 取消 / 续跑 / 循环上限）、存储与 Bridge 工具摘要。
// 纯本地、确定性：临时目录与临时 OPENCODE_AUTOMATION_HOME；执行器全部为测试替身，不启动应用、不联网、不读真实用户数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'opencode-workflow-'));
process.once('exit', () => fs.rmSync(temp, { recursive: true, force: true }));
process.env.OPENCODE_AUTOMATION_HOME = path.join(temp, 'automation-default');
const F = await import(pathToFileURL(path.join(root, 'recovered/shared/workflow-store.mjs')).href);
const { WorkflowStore, normalizeWorkflow, interpolate, evaluateCondition, runWorkflow, contextFor, summarizeRun, WORKFLOW_TOOL_NAMES } = F;

const folder = path.resolve(temp, 'project');
const codeOf = fn => { try { fn(); } catch (error) { return error.code; } return null; };
let seq = 0;
const store = () => new WorkflowStore({ directory: path.join(temp, 'store-' + (++seq)) });
const fakeExecutors = (overrides = {}) => ({
  ai: async (step, prompt) => ({ output: 'AI:' + prompt }),
  command: async (step, command) => ({ output: 'ran ' + command, exitCode: 0 }),
  tool: async (step, name, args) => ({ output: name + ' ' + JSON.stringify(args), result: args }),
  approval: async () => ({ approved: true, comment: 'ok' }),
  ...overrides
});
async function run(def, executors = fakeExecutors(), { inputs = {}, signal } = {}) {
  const s = store(); const w = s.save({ folder, ...def }); const r = s.createRun(w, { inputs });
  const updates = [];
  const out = await runWorkflow({ workflow: w, run: r, executors, signal, onUpdate: x => { updates.push(x.status); s.saveRunState(x); } });
  return { s, w, run: out, updates };
}

test('变量替换与条件', () => {
  const ctx = { inputs: { name: 'polo', n: '12' }, steps: { a: { output: 'build OK\nwarning: x', exitCode: 0 } } };
  assert.equal(interpolate('hi {{inputs.name}} / {{ steps.a.exitCode }} / {{steps.zz.output}}', ctx), 'hi polo / 0 / ');
  assert.equal(evaluateCondition('{{steps.a.exitCode}} == 0', ctx), true);
  assert.equal(evaluateCondition('{{inputs.n}} > 9', ctx), true); // 数字比较而不是字符串比较
  assert.equal(evaluateCondition('{{steps.a.output}} contains OK', ctx), true);
  assert.equal(evaluateCondition('{{steps.a.output}} not_contains error', ctx), true);
  assert.equal(evaluateCondition('{{steps.a.output}} matches ^warning:', ctx), true);
  assert.equal(evaluateCondition('{{steps.zz.output}} empty', ctx), true);
  assert.equal(evaluateCondition('{{inputs.name}} == "polo" && {{inputs.n}} < 5', ctx), false);
  assert.equal(evaluateCondition('{{inputs.name}} == other || {{inputs.n}} >= 12', ctx), true);
  assert.equal(evaluateCondition('{{inputs.name}}', ctx), true);
  assert.equal(evaluateCondition('{{steps.zz.output}}', ctx), false);
  assert.deepEqual(JSON.parse(F.interpolateJson('{"p":"{{inputs.win}}\\\\x","q":"{{inputs.quote}}"}', { inputs: { win: 'C:\\Users\\a', quote: 'say "hi"\nnext' } })), { p: 'C:\\Users\\a\\x', q: 'say "hi"\nnext' });
  assert.equal(codeOf(() => evaluateCondition('  ', ctx)), 'WORKFLOW_CONDITION_EMPTY');
});

test('定义校验', () => {
  const ok = normalizeWorkflow({ name: 'x', folder, inputs: [{ name: 'target', default: 'E:/godot' }], steps: [{ type: 'command', command: 'ls' }, { id: 'check', type: 'condition', expr: '{{steps.step1.exitCode}} == 0', then: 'end', else: 'fail' }] });
  assert.equal(ok.steps[0].id, 'step1'); assert.equal(ok.steps[0].next, 'next'); assert.equal(ok.steps[1].then, 'end');
  assert.equal(codeOf(() => normalizeWorkflow({ name: '', folder, steps: [{ type: 'ai', prompt: 'p' }] })), 'WORKFLOW_NAME_REQUIRED');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder: 'relative', steps: [{ type: 'ai', prompt: 'p' }] })), 'WORKFLOW_FOLDER_REQUIRED');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, steps: [] })), 'WORKFLOW_STEPS_REQUIRED');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, steps: [{ type: 'nope' }] })), 'WORKFLOW_STEP_TYPE_INVALID');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, steps: [{ id: 'a', type: 'ai', prompt: 'p' }, { id: 'a', type: 'ai', prompt: 'p' }] })), 'WORKFLOW_STEP_ID_DUPLICATE');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, steps: [{ type: 'ai', prompt: 'p', next: 'ghost' }] })), 'WORKFLOW_TARGET_UNKNOWN');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, steps: [{ type: 'tool', tool: 'read_files', args: '{bad' }] })), 'WORKFLOW_STEP_ARGS_INVALID');
  assert.equal(normalizeWorkflow({ name: 'x', folder, steps: [{ type: 'tool', tool: 'read_files', args: '{"files":[{"path":"{{inputs.p}}"}]}' }] }).steps[0].tool, 'read_files');
  assert.equal(codeOf(() => normalizeWorkflow({ name: 'x', folder, inputs: [{ name: '1bad' }], steps: [{ type: 'ai', prompt: 'p' }] })), 'WORKFLOW_INPUT_INVALID');
});

test('存储：revision 冲突、重名、复制、删除', () => {
  const s = store();
  const w = s.save({ name: '导出', folder, steps: [{ type: 'ai', prompt: 'p' }] });
  assert.equal(w.revision, 1);
  const w2 = s.save({ ...w, expected_revision: 1, description: 'd' }); assert.equal(w2.revision, 2);
  assert.equal(codeOf(() => s.save({ ...w, expected_revision: 1 })), 'WORKFLOW_REVISION_CONFLICT');
  assert.equal(codeOf(() => s.save({ name: '导出', folder, steps: [{ type: 'ai', prompt: 'p' }] })), 'WORKFLOW_NAME_DUPLICATE');
  const copy = s.duplicate(w.id); assert.equal(copy.name, '导出 副本');
  assert.equal(s.get('导出').id, w.id);
  s.remove(copy.id); assert.equal(s.list().length, 1);
  assert.equal(codeOf(() => s.get('ghost')), 'WORKFLOW_UNKNOWN');
});

test('顺序执行并在步骤间传递输出', async () => {
  const { run: r, s } = await run({ name: 'seq', inputs: [{ name: 'who', default: 'world' }], steps: [
    { id: 'a', type: 'ai', prompt: 'hello {{inputs.who}}' },
    { id: 'b', type: 'command', command: 'echo "{{steps.a.output}}"' },
    { id: 'c', type: 'tool', tool: 'read_files', args: '{"files":[{"path":"{{workflow.folder}}/x"}]}' }
  ] });
  assert.equal(r.status, 'ok');
  assert.equal(r.steps.a.output, 'AI:hello world');
  assert.equal(r.steps.b.output, 'ran echo "AI:hello world"');
  assert.deepEqual(r.steps.c.result, { files: [{ path: folder + '/x' }] });
  assert.equal(s.readRunState(r.id).status, 'ok');
  assert.equal(summarizeRun(r).steps.length, 3);
});

test('命令退出码、重试、失败后继续', async () => {
  let calls = 0;
  const ex = fakeExecutors({ command: async step => { if (step.id === 'flaky') { calls++; return { output: 'x', exitCode: calls < 3 ? 1 : 0 }; } return { output: 'boom', exitCode: 2 }; } });
  const { run: r } = await run({ name: 'retry', steps: [
    { id: 'flaky', type: 'command', command: 'x', retries: 2 },
    { id: 'bad', type: 'command', command: 'y', onError: 'continue' },
    { id: 'allowed', type: 'command', command: 'z', okExitCodes: '0,2' },
    { id: 'after', type: 'ai', prompt: 'bad exit was {{steps.bad.exitCode}} / {{steps.bad.status}}' }
  ] }, ex);
  assert.equal(r.status, 'ok');
  assert.equal(r.steps.flaky.attempts, 3);
  assert.equal(r.steps.bad.status, 'failed');
  assert.equal(r.steps.allowed.status, 'ok');
  assert.equal(r.steps.after.output, 'AI:bad exit was 2 / failed');
  const stop = await run({ name: 'stop', steps: [{ id: 'bad', type: 'command', command: 'y' }, { id: 'never', type: 'ai', prompt: 'p' }] }, ex);
  assert.equal(stop.run.status, 'failed'); assert.equal(stop.run.reason, 'step_failed'); assert.equal(stop.run.cursor, 'bad'); assert.equal(stop.run.steps.never, undefined);
});

test('条件分支、fail 目标与循环上限', async () => {
  const yes = await run({ name: 'br', inputs: [{ name: 'mode', default: 'fast' }], steps: [
    { id: 'c', type: 'condition', expr: '{{inputs.mode}} == fast', then: 'fast', else: 'slow' },
    { id: 'slow', type: 'ai', prompt: 'slow', next: 'end' },
    { id: 'fast', type: 'ai', prompt: 'fast' }
  ] });
  assert.equal(yes.run.status, 'ok'); assert.equal(yes.run.steps.slow, undefined); assert.equal(yes.run.steps.fast.output, 'AI:fast');
  const no = await run({ name: 'br2', steps: [{ id: 'c', type: 'condition', expr: '1 == 2', then: 'end', else: 'fail' }] });
  assert.equal(no.run.status, 'failed'); assert.equal(no.run.reason, 'condition_fail');
  const loop = await run({ name: 'loop', steps: [{ id: 'a', type: 'ai', prompt: 'p' }, { id: 'c', type: 'condition', expr: '1 == 1', then: 'a', else: 'end' }] });
  assert.equal(loop.run.status, 'failed'); assert.equal(loop.run.reason, 'loop_limit');
});

test('人工确认：通过 / 打回，等待时状态为 waiting', async () => {
  let release;
  const gate = new Promise(r => { release = r; });
  const ex = fakeExecutors({ approval: async () => gate });
  const s = store(); const w = s.save({ folder, name: 'appr', steps: [{ id: 'ok', type: 'approval', message: '发布 {{inputs.v}}？' }, { id: 'go', type: 'ai', prompt: 'go' }] });
  const r = s.createRun(w, { inputs: { v: '1.0' } });
  const seen = [];
  const p = runWorkflow({ workflow: w, run: r, executors: ex, onUpdate: x => seen.push(x.status) });
  await new Promise(res => setTimeout(res, 20));
  assert.equal(r.status, 'waiting'); assert.equal(r.steps.ok.message, '发布 1.0？');
  release({ approved: true, comment: '可以' });
  const out = await p; assert.equal(out.status, 'ok'); assert.equal(out.steps.ok.approved, true); assert.ok(seen.includes('waiting'));
  const rej = await run({ name: 'rej', steps: [{ id: 'ok', type: 'approval' }, { id: 'go', type: 'ai', prompt: 'go' }] }, fakeExecutors({ approval: async () => ({ approved: false, comment: '再改改' }) }));
  assert.equal(rej.run.status, 'failed'); assert.equal(rej.run.reason, 'rejected'); assert.match(rej.run.detail, /再改改/); assert.equal(rej.run.steps.go, undefined);
});

test('步骤超时与取消', async () => {
  const slow = fakeExecutors({ ai: (step, prompt, ctx, { signal }) => new Promise((resolve, reject) => { signal.addEventListener('abort', () => reject(new Error('aborted'))); }) });
  const s = store(); const w = s.save({ folder, name: 'cancel', steps: [{ id: 'a', type: 'ai', prompt: 'p' }] });
  const ctl = new AbortController(); const r = s.createRun(w);
  const p = runWorkflow({ workflow: w, run: r, executors: slow, signal: ctl.signal });
  setTimeout(() => ctl.abort(), 20);
  const out = await p; assert.equal(out.status, 'cancelled'); assert.equal(out.steps.a.status, 'cancelled');
});

test('必填输入与从失败步骤续跑（前面步骤的结果保留）', async () => {
  const s = store();
  const w = s.save({ folder, name: 'resume', inputs: [{ name: 'tag', required: true }], steps: [{ id: 'a', type: 'ai', prompt: 'A {{inputs.tag}}' }, { id: 'b', type: 'command', command: 'use {{steps.a.output}}' }] });
  assert.equal(codeOf(() => s.createRun(w, {})), 'WORKFLOW_INPUT_REQUIRED');
  let fixed = false, aCalls = 0;
  const ex = fakeExecutors({ ai: async (st, p) => { aCalls++; return { output: 'out:' + p }; }, command: async (st, c) => ({ output: c, exitCode: fixed ? 0 : 1 }) });
  const first = s.createRun(w, { inputs: { tag: 'v1' } });
  const r1 = await runWorkflow({ workflow: w, run: first, executors: ex, onUpdate: x => s.saveRunState(x) });
  assert.equal(r1.status, 'failed'); assert.equal(r1.cursor, 'b');
  fixed = true;
  const second = s.createRun(w, { resumeFrom: { runId: r1.id } });
  assert.equal(second.steps.a.reused, true); assert.equal(second.inputs.tag, 'v1');
  const r2 = await runWorkflow({ workflow: w, run: second, executors: ex, onUpdate: x => s.saveRunState(x) });
  assert.equal(r2.status, 'ok'); assert.equal(aCalls, 1); assert.equal(r2.steps.b.output, 'use out:A v1');
  assert.equal(contextFor(w, r2).steps.b.status, 'ok');
});

test('运行历史与中断恢复', () => {
  const s = store(); const w = s.save({ folder, name: 'hist', steps: [{ id: 'a', type: 'ai', prompt: 'p' }] });
  const r = s.createRun(w); r.steps.a = { id: 'a', status: 'running' }; s.saveRunState(r);
  s.appendRun({ id: r.id, workflowId: w.id, status: 'running', startedAt: r.startedAt });
  s.recoverInterrupted(() => false);
  assert.equal(s.runs()[0].status, 'failed'); assert.equal(s.runs()[0].reason, 'interrupted');
  assert.equal(s.readRunState(r.id).steps.a.status, 'failed');
  assert.ok(WORKFLOW_TOOL_NAMES.has('workflow_run'));
});

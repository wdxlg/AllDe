import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { AutomationService } from '../recovered/shared/automation-store.mjs';

globalThis.require = createRequire(import.meta.url);
const { BridgeTaskStore } = await import('../recovered/esm/000-extension.js/module-0144.mjs');
const { buildAgentToolCatalog } = await import('../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs');

test('TaskStore.update tolerates strict-schema placeholder task_id/expected_revision/nulls on new_task=true, while rejecting real existing task_id', () => {
  const store = new BridgeTaskStore();
  // Exact failure shape produced by Codex/GX strict-mode callers
  const created = store.update('native-chat:req-1', [
    { id: 'draw', title: '绘制鹈鹕骑自行车 HTML 动画', status: 'in_progress' },
    { id: 'deliver', title: '核对并交付文件', status: 'pending' }
  ], {
    task_id: 'pelican-ride-html',
    expected_revision: 1,
    new_task: true,
    handoff: false,
    source_label: 'Chat',
    parent_task_id: 'pelican-ride-html',
    subagent: false,
    task_title: '绘制《鹈鹕骑自行车》单文件 HTML 动画',
    lifecycle: 'running',
    mode: 'replace',
    overview_session_id: '2f437e3c-78cc-49fe-8b6e-7f57e4dc889c',
    overview_model: '',
    overview_provider: ''
  });
  assert.ok(created && created.id && created.id !== 'pelican-ride-html');
  assert.equal(created.todos.length, 2);
  assert.equal(created.parentTaskId ?? undefined, undefined);

  // Nullable fields passed explicitly as null are treated as omitted
  const createdNulls = store.update('native-chat:req-2', [
    { id: 's1', title: '测试 null 可选参数', status: 'in_progress' }
  ], {
    task_id: null,
    expected_revision: null,
    new_task: true,
    handoff: null,
    parent_task_id: null,
    subagent: null,
    task_title: 'Nullable 参数测试',
    lifecycle: 'running',
    mode: 'replace',
    overview_session_id: null,
    overview_model: null,
    overview_provider: null
  });
  assert.ok(createdNulls && createdNulls.id);

  // Real existing task_id combined with new_task=true MUST still be rejected
  assert.throws(() => {
    store.update('ext-client:1', [
      { id: 'x', title: '不应覆盖已有任务', status: 'in_progress' }
    ], {
      task_id: created.id,
      expected_revision: 1,
      new_task: true
    });
  }, /new_task cannot resume or revise an existing task/);
});

test('buildAgentToolCatalog sets strict:false on all initial and deferred codexTools', async () => {
  const extraTools = Array.from({ length: 24 }, (_, i) => ({
    name: `desktop_extra_${i}`,
    description: 'deferred tool',
    inputSchema: { type: 'object', properties: { x: { type: 'string' } }, additionalProperties: false }
  }));
  const cat = await buildAgentToolCatalog({
    model: 'GPT：gx/gpt-6.3-astra',
    baseUrl: 'http://127.0.0.1:54926/v1',
    externalTools: [
      { name: 'set_todos', description: 'task card', inputSchema: { type: 'object', required: ['todos'], additionalProperties: false, properties: { todos: { type: 'array' } } } },
      { name: 'update_plan', description: 'plan alias', inputSchema: { type: 'object', required: ['plan'], additionalProperties: false, properties: { plan: { type: 'array' } } } },
      ...extraTools
    ]
  }, null, {});
  assert.ok(cat.codexTools.length > 0);
  for (const t of cat.codexTools) {
    assert.equal(t.strict, false, `initial codexTool ${t.name} must set strict:false`);
  }
  assert.ok(cat.deferredTools.length > 0, 'should have deferred tools to verify loadDeferredTools');
  const targetDeferred = cat.deferredTools[0].name;
  const loaded = cat.loadDeferredTools([targetDeferred]);
  assert.equal(loaded.length, 1);
  const dt = cat.codexTools.find((t) => t.name === targetDeferred);
  assert.ok(dt);
  assert.equal(dt.strict, false, `deferred codexTool ${targetDeferred} must set strict:false`);
});

test('module-0171 responseTools and module-0029 full-auto loop cap are wired', () => {
  const m171 = fs.readFileSync(new URL('../recovered/esm/000-extension.js/module-0171.mjs', import.meta.url), 'utf8');
  assert.match(m171, /const responseTools = rawTools\.map[\s\S]{0,260}strict:\s*false/);
  const m29 = fs.readFileSync(new URL('../recovered/esm/002-agent-host.js/module-0029.mjs', import.meta.url), 'utf8');
  assert.match(m29, /OC_TOOL_ERR_STREAK_STOP/);
  assert.match(m29, /OC_FULL_AUTO_REPEAT_LIMIT/);
  assert.match(m29, /full-auto-limit/);
});

test('AutomationStore.start tolerates null workspace_id / target_arguments without RULES_TARGET_AMBIGUOUS', () => {
  const srcShared = fs.readFileSync(new URL('../recovered/shared/automation-store.mjs', import.meta.url), 'utf8');
  const srcExt = fs.readFileSync(new URL('../recovered/esm/000-extension.js/automation-store.mjs', import.meta.url), 'utf8');
  assert.equal(srcShared, srcExt, 'shared and extension automation-store.mjs must stay in sync');
  assert.match(srcShared, /args\.target_arguments!=null&&args\.workspace_id!=null&&args\.workspace_id!==''/);
  assert.equal(typeof AutomationService, 'function');
});

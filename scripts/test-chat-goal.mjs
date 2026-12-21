import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

globalThis.__filename = fileURLToPath(import.meta.url);
globalThis.__dirname = path.dirname(globalThis.__filename);
globalThis.require = createRequire(import.meta.url);

const { installChatGoals, hasExplicitGoalSetIntent, isGoalSetupOnlyPrompt } = await import('../recovered/esm/000-extension.js/chat-goal-mode.mjs');
const { createChatGoal, normalizeGoalSteps, GOAL_TOOL } = await import('../recovered/esm/002-agent-host.js/agent-chat-goal.mjs');
const { buildAgentToolCatalog } = await import('../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs');
const { runOpenAICompatibleAgent, gxSlimFallbackRoutes } = await import('../recovered/esm/002-agent-host.js/module-0029.mjs');
const { explicitFolderTargets } = await import('../recovered/esm/000-extension.js/module-0182.mjs');
const { BridgeTaskStore } = await import('../recovered/esm/000-extension.js/module-0144.mjs');
const { formatGoalChipPresentation, renderGoalHoverDetails, createGoalChip } = await import('../recovered/esm/027-workbench.desktop.main.js/chat-goal-chip.mjs');

function createMockVsCodeEnv() {
  const store = new Map();
  const commands = new Map();
  const changed = [];
  const context = {
    subscriptions: [],
    workspaceState: {
      get: (k) => store.get(k),
      update: async (k, v) => {
        if (v === undefined) store.delete(k);
        else store.set(k, v);
      }
    }
  };
  commands.set('allde.chat.goalChanged', (id) => { changed.push(id); });
  const api = {
    commands: {
      registerCommand: (name, fn) => {
        commands.set(name, fn);
        return { dispose() { commands.delete(name); } };
      },
      executeCommand: async (name, ...args) => commands.get(name)?.(...args)
    },
    window: {
      showWarningMessage: async () => '关闭'
    },
    CancellationTokenSource: class {
      constructor() {
        this._listeners = [];
        this.token = {
          isCancellationRequested: false,
          onCancellationRequested: (cb) => {
            this._listeners.push(cb);
            return { dispose() {} };
          }
        };
      }
      cancel() {
        if (this.token.isCancellationRequested) return;
        this.token.isCancellationRequested = true;
        for (const cb of this._listeners) cb();
      }
      dispose() {}
    }
  };
  const makeToken = () => {
    const src = new api.CancellationTokenSource();
    return { token: src.token, cancel: () => src.cancel() };
  };
  return { store, commands, changed, context, api, makeToken };
}

function makeSseResponsesStream(events) {
  const payload = events.map((ev) => `event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`).join('');
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(encoder.encode(payload));
      controller.close();
    }
  });
  return new Response(stream, {
    status: 200,
    headers: { 'content-type': 'text/event-stream' }
  });
}

function responsesFunctionCalls(calls, respId = 'resp_1') {
  const output = calls.map((c, idx) => ({
    id: `fc_${idx + 1}`,
    type: 'function_call',
    call_id: c.id || `call_${idx + 1}`,
    name: c.name,
    arguments: typeof c.arguments === 'string' ? c.arguments : JSON.stringify(c.arguments),
    status: 'completed'
  }));
  return makeSseResponsesStream([
    { type: 'response.completed', response: { id: respId, status: 'completed', output, usage: { input_tokens: 120, output_tokens: 30, total_tokens: 150 } } }
  ]);
}

function responsesTextReply(text, respId = 'resp_txt') {
  return makeSseResponsesStream([
    { type: 'response.output_text.delta', delta: text },
    {
      type: 'response.completed',
      response: {
        id: respId,
        status: 'completed',
        output: [{ type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text }] }],
        usage: { input_tokens: 120, output_tokens: 20, total_tokens: 140 }
      }
    }
  ]);
}

test('natural-language goal-setting intent & setup-only detection cover real Rust rewrite prompts', () => {
  assert.equal(hasExplicitGoalSetIntent('现在更新了一个目标模式，你把你的目标就设为完成这个项目'), true);
  assert.equal(hasExplicitGoalSetIntent('那你先先定目标'), true);
  assert.equal(hasExplicitGoalSetIntent('开启目标模式，目标是1:1重写整个项目'), true);
  assert.equal(hasExplicitGoalSetIntent('什么是目标模式'), false);
  assert.equal(hasExplicitGoalSetIntent('帮我看下 README.md'), false);

  assert.equal(isGoalSetupOnlyPrompt('那你先先定目标'), true);
  assert.equal(isGoalSetupOnlyPrompt('先把目标设好，等我确认再开始'), true);
  assert.equal(isGoalSetupOnlyPrompt('先定目标，然后立即开始开发'), false);
  assert.equal(isGoalSetupOnlyPrompt('现在更新了一个目标模式，你把你的目标就设为完成这个项目'), false);
});

test('installChatGoals auto-engages on explicit prompt, auto-resumes paused goals on next message, and never throws stale-run error', async () => {
  const env = createMockVsCodeEnv();
  const goals = installChatGoals(env.context, env.api);
  const sess = 'vscode-chat-session://local/rust-allde';

  // 1. Ordinary chat without goal mode: available=true, enabled=false, nothing persisted
  const t0 = env.makeToken();
  const r0 = goals.begin(sess, '先告诉我能否用 Rust 重写', t0.token);
  assert.equal(r0.input.enabled, false);
  assert.equal(r0.input.available, true);
  assert.equal(r0.input.routeSet, false);
  await r0.release();
  assert.equal(await env.api.commands.executeCommand('allde.chat.goalStatus', { sessionResource: sess }), undefined);

  // 2. Explicit natural-language goal prompt WITHOUT clicking "+ -> 目标模式" first: auto-enables & routes Step 1
  const t1 = env.makeToken();
  const r1 = goals.begin(sess, '现在更新了一个目标模式，你把你的目标就设为完成这个项目', t1.token);
  assert.equal(r1.input.enabled, true);
  assert.equal(r1.input.routeSet, true);
  const rec = r1.trace({
    status: 'active',
    objective: '完整使用 Rust 重写整个项目，UI 与全部功能等价且每次提交打包校验通过。',
    reason: '按用户指示设定总目标。'
  });
  assert.equal(rec.changed, true);

  // Simulate user hitting Stop on Turn 1 -> status becomes 'paused'
  t1.cancel();
  await r1.release();
  const pausedDesc = await env.api.commands.executeCommand('allde.chat.goalStatus', { sessionResource: sess });
  assert.equal(pausedDesc.status, 'paused');
  assert.match(pausedDesc.objective, /完整使用 Rust 重写整个项目/);

  // 3. Next turn user sends "继续" or "那你现在开始做吧": MUST auto-resume paused -> active!
  const t2 = env.makeToken();
  const r2 = goals.begin(sess, '那你现在开始做吧', t2.token);
  assert.equal(r2.input.enabled, true, 'paused goal must auto-resume when user sends a new turn');
  assert.equal(r2.input.routeSet, false, 'existing objective is preserved');
  assert.match(r2.input.objective, /完整使用 Rust 重写整个项目/);

  // 4. Starting a replacement turn before r2.release() finishes must supersede cleanly, never throw
  const t3 = env.makeToken();
  const r3 = goals.begin(sess, '继续', t3.token);
  assert.ok(r3);
  assert.equal(r3.input.enabled, true);
  await r2.release();
  await r3.release();
});

test('buildAgentToolCatalog preserves full allde_update_goal parameters (objective, reason, standby) under slimming', async () => {
  const manyTools = Array.from({ length: 40 }, (_, i) => ({
    name: `mcp_extra_tool_${i}`,
    alwaysLoad: true,
    description: `Verbose tool description number ${i} that pushes the catalog past tight slimming budgets so requiredOnly tiers activate.`,
    inputSchema: {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string', description: 'identifier' },
        optionalDetail: { type: 'string', description: 'optional detail field' }
      }
    }
  }));
  const catalog = await buildAgentToolCatalog({
    model: 'GPT：gx/gpt-6.3-astra',
    baseUrl: 'http://127.0.0.1:54926/v1',
    slimToolsBudget: 1000,
    chatGoal: { enabled: false, available: true, status: 'off', origin: '', objective: '', reason: '' },
    externalTools: manyTools
  }, null, {});

  const codexGoalTool = catalog.codexTools.find((t) => t.name === GOAL_TOOL);
  assert.ok(codexGoalTool, 'allde_update_goal must be advertised in native chat');
  assert.equal(codexGoalTool.strict, false);
  assert.ok(codexGoalTool.parameters?.properties?.objective, 'objective parameter must never be stripped by slimming');
  assert.ok(codexGoalTool.parameters?.properties?.steps, 'steps parameter must be preserved under slimming');
  assert.ok(codexGoalTool.parameters?.properties?.task_title, 'task_title parameter must be preserved under slimming');
  assert.ok(codexGoalTool.parameters?.properties?.reason, 'reason parameter must be preserved');
  assert.ok(codexGoalTool.parameters?.properties?.standby, 'standby parameter must be preserved');
});

test('setup-only prompt ("那你先先定目标") sets active goal and ends reply cleanly without hanging in continueAfterText', async () => {
  let stepCount = 0;
  const goalEvents = [];
  const res = await runOpenAICompatibleAgent({
    protocol: 'openai-responses',
    baseUrl: 'http://127.0.0.1:59999/v1',
    apiKey: 'test-key',
    model: 'GPT：gx/gpt-6.3-astra',
    workspaceRoot: process.cwd(),
    prompt: '那你先先定目标',
    chatGoal: {
      enabled: true,
      available: true,
      status: 'active',
      origin: '那你先先定目标',
      objective: '',
      reason: '',
      routeSet: true,
      setupOnly: true
    },
    externalToolsOnly: true,
    externalTools: [],
    onTrace: (ev) => {
      if (ev.type === 'chat_goal') goalEvents.push(ev.data);
    }
  }, {
    workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
    fetch: async (_url, init) => {
      stepCount += 1;
      const body = JSON.parse(init.body);
      if (stepCount === 1) {
        assert.deepEqual(body.tool_choice, { type: 'function', name: GOAL_TOOL });
        return responsesFunctionCalls([{
          id: 'call_goal_set',
          name: GOAL_TOOL,
          arguments: {
            action: 'set',
            objective: '完成 Arena 模型助手的 Windows 原生 Rust 全量重写，23 种模式与原生 UI 100% 对齐并通过编译打包验证。'
            // reason intentionally omitted to verify tolerant default
          }
        }], 'resp_s1');
      }
      assert.deepEqual(body.tools ?? [], [], 'standby after setup-only set must stop further tool calls for this reply');
      return responsesTextReply('已正式设定总目标并保持启用，等待你发出开始指令。', 'resp_s2');
    }
  });

  assert.equal(stepCount, 2);
  assert.equal(res.status, 'completed');
  assert.match(res.answer, /已正式设定总目标/);
  assert.equal(goalEvents.length, 1);
  assert.equal(goalEvents[0].status, 'active');
  assert.match(goalEvents[0].objective, /23 种模式/);
});

test('Codex Responses run: supports allde_update_goal inside bridge_batch, ignores premature task-card blocked/completed stops, blocks alpha excuses, and drives across milestones to true completion', async () => {
  const requests = [];
  const goalTraces = [];
  let stepNum = 0;

  const result = await runOpenAICompatibleAgent({
    protocol: 'openai-responses',
    baseUrl: 'http://127.0.0.1:59999/v1',
    apiKey: 'test-key',
    model: 'GPT：gx/gpt-6.3-astra',
    workspaceRoot: process.cwd(),
    prompt: '继续做完整个 Rust 重写项目',
    chatGoal: {
      enabled: true,
      available: true,
      status: 'active',
      origin: '用 Rust 完整重写整个项目',
      objective: '',
      reason: '',
      routeSet: true,
      setupOnly: false
    },
    externalToolsOnly: true,
    externalTools: [
      {
        name: 'bridge_batch',
        alwaysLoad: true,
        description: 'Batch bridge calls',
        inputSchema: { type: 'object', properties: { calls: { type: 'array' } } }
      },
      {
        name: 'set_todos',
        alwaysLoad: true,
        description: 'Task card',
        inputSchema: { type: 'object', properties: { lifecycle: { type: 'string' }, todos: { type: 'array' } } }
      },
      {
        name: 'handoff',
        alwaysLoad: true,
        description: 'Handoff',
        inputSchema: { type: 'object', properties: { action: { type: 'string' } } }
      },
      {
        name: 'run_command',
        alwaysLoad: true,
        description: 'Run bash',
        inputSchema: { type: 'object', properties: { command: { type: 'string' } } }
      },
      {
        name: 'apply_patch',
        alwaysLoad: true,
        description: 'Edit files',
        inputSchema: { type: 'object', properties: { patch: { type: 'string' } } }
      }
    ],
    executeExternalTool: async (name, args) => {
      if (name === 'bridge_batch') {
        const subCalls = args.calls || [];
        let cardReceipt;
        for (const c of subCalls) {
          if (c.tool === 'set_todos') {
            const todos = c.arguments?.todos || [];
            const done = todos.filter((d) => d.status === 'completed').length;
            cardReceipt = {
              id: 'card-1',
              revision: 2,
              lifecycle: c.arguments?.lifecycle || 'running',
              completed: done,
              total: todos.length || 2
            };
          }
        }
        return {
          isError: false,
          ...(cardReceipt ? { taskCard: cardReceipt } : {}),
          text: `bridge_batch 已完成 ${subCalls.length}/${subCalls.length} 项（成功 ${subCalls.length}，失败 0）。`
        };
      }
      if (name === 'apply_patch') {
        return { isError: false, text: 'Updated 1 file.' };
      }
      return { isError: false, text: 'ok' };
    },
    onTrace: (ev) => {
      if (ev.type === 'chat_goal') goalTraces.push(ev.data);
    }
  }, {
    workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
    fetch: async (_url, init) => {
      stepNum += 1;
      const body = JSON.parse(init.body);
      requests.push(body);

      if (stepNum === 1) {
        // Codex wraps allde_update_goal inside bridge_batch alongside set_todos!
        return responsesFunctionCalls([{
          id: 'call_step1',
          name: 'bridge_batch',
          arguments: {
            calls: [
              {
                id: 'set_goal',
                tool: GOAL_TOOL,
                arguments: {
                  action: 'set',
                  objective: '完整用 Rust 重写全部核心模块（模块 A 与模块 B），保持原版 UI 一致并通过编译打包校验。',
                  reason: '锁定全项目重写目标'
                }
              },
              {
                id: 'phase1_card',
                tool: 'set_todos',
                arguments: {
                  lifecycle: 'running',
                  todos: [
                    { id: 'a', title: '迁移模块 A 并提交打包', status: 'in_progress' },
                    { id: 'b', title: '验证模块 A', status: 'pending' }
                  ]
                }
              }
            ]
          }
        }], 'resp_1');
      }

      if (stepNum === 2) {
        // Idempotent re-set of same objective must NOT return an error + finish Phase 1 with git commit, handoff(save), AND set_todos(lifecycle='blocked')!
        return responsesFunctionCalls([
          {
            id: 'call_idem',
            name: GOAL_TOOL,
            arguments: {
              action: 'set',
              objective: '完整用 Rust 重写全部核心模块（模块 A 与模块 B），保持原版 UI 一致并通过编译打包校验。',
              reason: '确认同一目标不报错'
            }
          },
          {
            id: 'call_phase1_done',
            name: 'bridge_batch',
            arguments: {
              calls: [
                { id: 'commit1', tool: 'run_command', arguments: { command: 'git commit -m "feat: module A"' } },
                { id: 'save1', tool: 'handoff', arguments: { action: 'save' } },
                {
                  id: 'close_card_blocked',
                  tool: 'set_todos',
                  arguments: {
                    lifecycle: 'blocked',
                    todos: [
                      { id: 'a', title: '迁移模块 A 并提交打包', status: 'completed' },
                      { id: 'b', title: '剩余模块尚未实现', status: 'pending' }
                    ]
                  }
                }
              ]
            }
          }
        ], 'resp_2');
      }

      if (stepNum === 3) {
        // Verify tools were NOT stripped by set_todos(lifecycle='blocked') and milestone anchor was injected!
        assert.ok(Array.isArray(body.tools) && body.tools.length > 0, 'tools must remain enabled after phase card blocked in Goal Mode');
        const lastOutput = body.input.filter((x) => x.type === 'function_call_output').at(-1)?.output || '';
        assert.match(lastOutput, /阶段检查点已记录/, 'milestone continuation reminder must be attached after commit/handoff/card-close');
        assert.match(lastOutput, /模块 A 与模块 B/, 'milestone reminder must embed the active objective');
        // Now Codex tries to stop by outputting an interim delivery report with no tool calls!
        return responsesTextReply('已完成模块 A 的提交与打包。当前仍是 Alpha 预览版，模块 B 尚未迁移。', 'resp_3');
      }

      if (stepNum === 4) {
        // continueAfterText caught Step 3! Now Codex tries two premature excuses (alpha complete + unwritten-modules blocked)
        const lastUser = body.input.filter((x) => x.type === 'message' && x.role === 'user').at(-1);
        const lastUserText = JSON.stringify(lastUser);
        assert.match(lastUserText, /未达终点自动续跑/, 'continueAfterText must push Chinese goal continuation reminder');
        return responsesFunctionCalls([{
          id: 'call_fake_complete',
          name: GOAL_TOOL,
          arguments: {
            action: 'complete',
            reason: '模块 A 已打包，但整体项目尚未全部完成，现在仍然是 Alpha 预览版。'
          }
        }], 'resp_4');
      }

      if (stepNum === 5) {
        const prevToolOut = body.input.filter((x) => x.type === 'function_call_output').at(-1)?.output || '';
        assert.match(prevToolOut, /验收被拒绝/, 'premature Alpha completion claim must be rejected');
        return responsesFunctionCalls([{
          id: 'call_fake_blocked',
          name: GOAL_TOOL,
          arguments: {
            action: 'blocked',
            reason: '剩余模块尚未全部编写完成，暂停本轮。'
          }
        }], 'resp_5');
      }

      if (stepNum === 6) {
        const prevToolOut = body.input.filter((x) => x.type === 'function_call_output').at(-1)?.output || '';
        assert.match(prevToolOut, /不属于阻塞/, 'unwritten-modules excuse for blocked must be rejected');
        // Now Codex actually implements Module B!
        return responsesFunctionCalls([
          { id: 'call_patch_b', name: 'apply_patch', arguments: { patch: '*** Add File: src/module_b.rs\n+pub fn b() {}\n' } },
          {
            id: 'call_card_b',
            name: 'bridge_batch',
            arguments: {
              calls: [{
                id: 'done_b',
                tool: 'set_todos',
                arguments: {
                  lifecycle: 'completed',
                  todos: [
                    { id: 'a', title: '迁移模块 A 并提交打包', status: 'completed' },
                    { id: 'b', title: '迁移模块 B 并全量打包校验', status: 'completed' }
                  ]
                }
              }]
            }
          }
        ], 'resp_6');
      }

      if (stepNum === 7) {
        // Now genuinely complete the Goal!
        return responsesFunctionCalls([{
          id: 'call_real_complete',
          name: GOAL_TOOL,
          arguments: {
            action: 'complete',
            reason: '模块 A 与模块 B 已 100% 用 Rust 实现，原版 UI 对照一致，Release 编译与压缩包 SHA-256 校验全部通过。'
          }
        }], 'resp_7');
      }

      // Step 8: terminal summary (tools stripped)
      assert.deepEqual(body.tools ?? [], [], 'tools must stop after genuine complete');
      return responsesTextReply('全项目 Rust 重写已 100% 完成并通过全部构建与打包验收。', 'resp_8');
    }
  });

  assert.equal(stepNum, 8);
  assert.equal(result.status, 'completed');
  assert.match(result.answer, /100% 完成/);
  assert.equal(goalTraces.at(-1)?.status, 'completed');

  // Verify KV-cache prefix stability: system instructions include <allde_goal> authority, and first user message keeps <allde_goal> even after Step 4 appended a <system-reminder> user message!
  assert.match(requests[0].instructions, /<allde_goal>/, 'Codex instructions must grant system-level authority to <allde_goal>');
  const firstUserAtStep3 = requests[2].input.find((x) => x.type === 'message' && x.role === 'user');
  const firstUserAtStep5 = requests[4].input.find((x) => x.type === 'message' && x.role === 'user');
  assert.deepEqual(firstUserAtStep3, firstUserAtStep5, 'opening user message with <allde_goal> must remain byte-identical across mid-turn <system-reminder>s to preserve upstream KV cache');
});

test('on-demand goal activation in ordinary chat + context compaction pins <active_goal_pin>', async () => {
  const goalEvents = [];
  let stepNum = 0;
  let capturedPostCompactBody = null;

  const res = await runOpenAICompatibleAgent({
    protocol: 'openai-responses',
    baseUrl: 'http://127.0.0.1:59999/v1',
    apiKey: 'test-key',
    model: 'GPT：gx/gpt-6.3-astra',
    workspaceRoot: process.cwd(),
    contextWindow: 12000,
    maxOutputTokens: 1024,
    tokenOpt: { staleDrop: false },
    contextCompaction: { auto: true, threshold: 2500, keepRecentTokens: 400 },
    history: [
      { role: 'user', content: '早期需求调研记录：必须完整保留所有 23 种模式与原生界面细节。\n'.repeat(80) },
      { role: 'assistant', content: '已完成原版目录盘点与架构对照。\n'.repeat(80) }
    ],
    prompt: '把这个大工程盯死直到全部迁完，目标先立起来然后做完',
    // Ordinary turn where enabled started as false, available=true
    chatGoal: {
      enabled: false,
      available: true,
      status: 'off',
      origin: '把这个大工程盯死直到全部迁完',
      objective: '',
      reason: '',
      routeSet: false,
      setupOnly: false
    },
    externalToolsOnly: true,
    externalTools: [{
      name: 'read_files',
      alwaysLoad: true,
      description: 'Read files',
      inputSchema: { type: 'object', properties: { files: { type: 'array' } } }
    }],
    executeExternalTool: async () => ({
      isError: false,
      // Large payload triggers threshold compaction on the next step
      text: 'FILE_CONTENT: ' + 'fn rust_port_module() { /* implementation details */ }\n'.repeat(260)
    }),
    onTrace: (ev) => {
      if (ev.type === 'chat_goal') goalEvents.push(ev.data);
    }
  }, {
    workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
    fetch: async (_url, init) => {
      const body = JSON.parse(init.body);
      // Detect compaction summarization request (tools omitted or compaction prompt at end)
      const lastInputStr = JSON.stringify(body.input?.at(-1) || '');
      if (lastInputStr.includes('context-compaction') || lastInputStr.includes('Additional focus requested by the user: Active conversation goal')) {
        assert.match(lastInputStr, /Active conversation goal/, 'compaction prompt must include active conversation goal focus');
        return responsesTextReply('<summary>已完成前期调研，剩余核心模块待完成。</summary>', 'resp_compact');
      }
      stepNum += 1;
      if (stepNum === 1) {
        // Model activates Goal Mode on-demand in an ordinary chat AND reads a large file; report input_tokens above dsh threshold (8780) to trigger compaction before Step 2
        return makeSseResponsesStream([
          {
            type: 'response.completed',
            response: {
              id: 'resp_od1',
              status: 'completed',
              output: [
                {
                  id: 'fc_goal',
                  type: 'function_call',
                  call_id: 'c_goal',
                  name: GOAL_TOOL,
                  arguments: JSON.stringify({
                    action: 'set',
                    objective: '完成全部 10 个核心模块的 Rust 迁移并通过全量测试与打包校验。',
                    reason: '按用户要求锁定全工程目标'
                  }),
                  status: 'completed'
                },
                {
                  id: 'fc_read',
                  type: 'function_call',
                  call_id: 'c_read',
                  name: 'read_files',
                  arguments: JSON.stringify({ files: [{ path: 'src/lib.rs' }] }),
                  status: 'completed'
                }
              ],
              usage: { input_tokens: 9200, output_tokens: 60, total_tokens: 9260 }
            }
          }
        ]);
      }
      if (stepNum === 2) {
        capturedPostCompactBody = body;
        return responsesFunctionCalls([{
          id: 'c_done',
          name: GOAL_TOOL,
          arguments: {
            action: 'complete',
            reason: '全部 10 个核心模块均已迁移为原生 Rust 并通过单元测试与打包完整性校验。'
          }
        }], 'resp_od2');
      }
      return responsesTextReply('全部 10 个模块已完成迁移与验收。', 'resp_od3');
    }
  });

  assert.equal(res.status, 'completed');
  assert.equal(goalEvents[0]?.status, 'active', 'on-demand set must activate Goal Mode');
  assert.equal(goalEvents.at(-1)?.status, 'completed');
  assert.ok(capturedPostCompactBody, 'post-compaction step must have executed');
  const postCompactInputStr = JSON.stringify(capturedPostCompactBody.input);
  assert.match(postCompactInputStr, /active_goal_pin/, 'checkpoint summary after compaction must pin <active_goal_pin>');
  assert.match(postCompactInputStr, /全部 10 个核心模块/, 'pinned goal must retain verbatim objective after compaction');
});

test('chat-goal-chip presentation & hover DOM render overall task right below goal and obey AllDe UI design system', async () => {
  assert.equal(formatGoalChipPresentation(undefined), null);
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '', pending: false }).label, '目标·待定');
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '', pending: true }).label, '目标·整理中');
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '完成重写' }).label, '目标');
  const activeWithSteps = formatGoalChipPresentation({
    status: 'active',
    objective: '完整实现 Rust 重写并通过全量验收',
    taskTitle: 'Rust 全量迁移总任务',
    steps: [
      { id: 's1', title: '梳理原工程模块边界', status: 'completed' },
      { id: 's2', title: '实现核心协议与状态存储', status: 'in_progress' },
      { id: 's3', title: '迁移桌面 UI 与快捷键', status: 'pending' },
      { id: 's4', title: '补齐自动化测试', status: 'pending' },
      { id: 's5', title: '全量打包校验', status: 'pending' }
    ]
  });
  assert.equal(activeWithSteps.label, '目标 1/5');
  assert.equal(activeWithSteps.completedSteps, 1);
  assert.equal(activeWithSteps.totalSteps, 5);
  assert.equal(activeWithSteps.ratio, 0.2);

  const paused = formatGoalChipPresentation({
    status: 'paused',
    objective: '完成重写',
    reason: '用户已停止',
    steps: [
      { id: 's1', title: '步骤一', status: 'completed' },
      { id: 's2', title: '步骤二', status: 'in_progress' }
    ]
  });
  assert.equal(paused.label, '目标·已暂停 1/2');
  assert.equal(paused.resumable, true);
  assert.equal(formatGoalChipPresentation({ status: 'blocked', objective: '完成重写', reason: '需确认' }).label, '目标·待确认');
  assert.equal(formatGoalChipPresentation({ status: 'completed', objective: '完成重写', reason: '已验收' }).label, '目标·已完成');

  // Verify structured hover DOM puts Goal (.agd-goal) above Overall Task (.agd-task) and live-updates on goalChanged
  class FakeNode {
    constructor(tag, ns = '') {
      this.tag = tag;
      this.ns = ns;
      this.className = '';
      this.textContent = '';
      this.hidden = false;
      this.parent = null;
      this.children = [];
      this.attrs = new Map();
      this.listeners = new Map();
      const self = this;
      this.classList = {
        _set() { return new Set(String(self.className || '').split(/\s+/).filter(Boolean)); },
        add(...names) { const s = this._set(); names.forEach(n => s.add(n)); self.className = [...s].join(' '); },
        remove(...names) { const s = this._set(); names.forEach(n => s.delete(n)); self.className = [...s].join(' '); },
        contains(n) { return this._set().has(n); }
      };
    }
    get firstChild() { return this.children[0] || null; }
    get isConnected() { return true; }
    appendChild(child) {
      if (child.parent) child.parent.removeChild(child);
      child.parent = this;
      this.children.push(child);
      return child;
    }
    append(...nodes) { nodes.forEach(n => this.appendChild(n)); }
    prepend(child) {
      if (child.parent) child.parent.removeChild(child);
      child.parent = this;
      this.children.unshift(child);
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) { this.children.splice(idx, 1); child.parent = null; }
    }
    remove() { if (this.parent) this.parent.removeChild(this); }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    removeEventListener() {}
    contains(target) {
      if (target === this) return true;
      return this.children.some(c => c.contains?.(target));
    }
    querySelector(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : '';
      const visit = node => {
        if (cls && node.classList.contains(cls)) return node;
        for (const ch of node.children) {
          const hit = visit(ch);
          if (hit) return hit;
        }
        return null;
      };
      return visit(this);
    }
    querySelectorAll(sel) {
      const cls = sel.startsWith('.') ? sel.slice(1) : '';
      const hits = [];
      const visit = node => {
        if (cls && node.classList.contains(cls)) hits.push(node);
        for (const ch of node.children) visit(ch);
      };
      visit(this);
      return hits;
    }
  }
  const fakeHead = new FakeNode('head');
  const fakeDoc = {
    head: fakeHead,
    createElement: tag => new FakeNode(tag),
    createElementNS: (ns, tag) => new FakeNode(tag, ns),
    getElementById: id => fakeHead.children.find(c => c.id === id) || null
  };
  const box = new FakeNode('div');
  renderGoalHoverDetails(fakeDoc, box, activeWithSteps, { resume: () => {}, removeGoal: () => {} });
  assert.deepEqual(box.children.map(c => c.className), ['agd-top', 'agd-goal', 'agd-task'], 'hover card must render Header -> Goal -> Overall Task underneath');
  assert.equal(box.querySelector('.agd-task-title')?.textContent, 'Rust 全量迁移总任务');
  assert.equal(box.querySelector('.agd-task-count')?.textContent, '1 / 5');
  assert.equal(box.querySelectorAll('.agd-step').length, 5);
  assert.equal(box.querySelectorAll('.agd-step')[0].getAttribute('data-step-status'), 'completed');
  assert.equal(box.querySelectorAll('.agd-step')[1].getAttribute('data-step-status'), 'in_progress');

  // Verify live hover refresh via createGoalChip when step count expands 1/5 -> 2/8
  let currentGoalState = {
    status: 'active',
    objective: '完整实现 Rust 重写并通过全量验收',
    taskTitle: 'Rust 全量迁移总任务',
    steps: activeWithSteps.steps
  };
  let changeHandler = null;
  let delayedHoverProvider = null;
  const container = new FakeNode('div');
  container.ownerDocument = fakeDoc;
  const widget = createGoalChip(
    container,
    { executeCommand: async (cmd) => cmd === 'allde.chat.goalStatus' ? currentGoalState : undefined },
    { registerCommand: (_cmd, fn) => { changeHandler = fn; return { dispose() {} }; } },
    {
      setupDelayedHover: (_el, provider) => { delayedHoverProvider = provider; return { dispose() {} }; },
      showInstantHover: () => {},
      hideHover: () => {}
    }
  );
  widget.bind('vscode-chat-session://local/live-hover');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(container.querySelector('.agc-label')?.textContent, '目标 1/5');
  const hoverSpec = delayedHoverProvider();
  assert.equal(hoverSpec.content.querySelector('.agd-task-count')?.textContent, '1 / 5');

  currentGoalState = {
    ...currentGoalState,
    steps: Array.from({ length: 8 }, (_, idx) => ({
      id: `s${idx + 1}`,
      title: `修订后第 ${idx + 1} 步`,
      status: idx < 2 ? 'completed' : idx === 2 ? 'in_progress' : 'pending'
    }))
  };
  changeHandler?.(null, 'vscode-chat-session://local/live-hover');
  await new Promise(r => setTimeout(r, 10));
  assert.equal(container.querySelector('.agc-label')?.textContent, '目标 2/8', 'chip label must update live to 2/8');
  assert.equal(hoverSpec.content.querySelector('.agd-task-count')?.textContent, '2 / 8', 'open hover card must update live to 2/8');
  assert.equal(hoverSpec.content.querySelectorAll('.agd-step').length, 8);
  widget.dispose();

  const chipSrc = fs.readFileSync(new URL('../recovered/esm/027-workbench.desktop.main.js/chat-goal-chip.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(chipSrc, /--vscode-focusBorder/, 'chat-goal-chip must not use blue --vscode-focusBorder');
  assert.doesNotMatch(chipSrc, /--vscode-button-border/, 'chat-goal-chip must not use --vscode-button-border');
  assert.doesNotMatch(chipSrc, /border-radius:\s*2px/, 'chat-goal-chip must not use 2px radius');
});

test('Goal overall task supports free step count/text revisions (1/5 -> 2/8 -> 3/4), blocks premature complete, and falls back to session task card', async () => {
  const traces = [];
  const goal = createChatGoal({
    chatGoal: { enabled: true, available: true, status: 'active', origin: '重构整个系统', objective: '', reason: '', steps: [] }
  }, ev => traces.push(ev));

  // 1. Set initial goal with 1/5 steps
  const setRes = goal.update({
    action: 'set',
    objective: '完成整个系统模块化重构并通过全量测试与打包校验。',
    task_title: '系统重构整体任务',
    steps: [
      { id: 's1', title: '梳理依赖图', status: 'completed' },
      { id: 's2', title: '旧版粗粒度改造', status: 'in_progress' },
      { id: 's3', title: '模块三', status: 'pending' },
      { id: 's4', title: '模块四', status: 'pending' },
      { id: 's5', title: '最终打包', status: 'pending' }
    ],
    reason: '初始化目标与整体任务'
  }, 1);
  assert.equal(setRes.ok, true);
  assert.equal(setRes.step_progress, '1/5');

  // 2. Freely expand 1/5 -> 2/8 and rewrite inaccurate step text without burning objective edit limit
  for (let round = 0; round < 7; round++) {
    const prog = goal.update({
      action: 'progress',
      steps: [
        { id: 's1', title: '梳理依赖图与边界', status: 'completed' },
        { id: 's2', title: '拆分核心传输层（已修正原错误假设）', status: 'completed' },
        { id: 's3', title: `实现子模块批次 ${round + 1}`, status: 'in_progress' },
        { id: 's4', title: '迁移状态持久化', status: 'pending' },
        { id: 's5', title: '迁移命令调度器', status: 'pending' },
        { id: 's6', title: '迁移桌面悬停交互', status: 'pending' },
        { id: 's7', title: '端到端回归测试', status: 'pending' },
        { id: 's8', title: '提交并生产打包', status: 'pending' }
      ]
    }, 2 + round);
    assert.equal(prog.ok, true, `step revision #${round + 1} must not trigger objective rewrite pause`);
    assert.equal(prog.step_progress, '2/8');
  }
  assert.equal(goal.steps[1].title, '拆分核心传输层（已修正原错误假设）');

  // 3. Freely shrink 2/8 -> 3/5 via replace, then delete an obsolete step via mode=patch + remove_ids -> 3/4
  const shrunk = goal.update({
    action: 'revise',
    steps: [
      { id: 's1', title: '梳理依赖图与边界', status: 'completed' },
      { id: 's2', title: '完成传输层与状态持久化合并改造', status: 'completed' },
      { id: 's3', title: '完成命令调度与悬停交互改造', status: 'completed' },
      { id: 's4', title: '已废弃的兼容垫片步骤', status: 'pending' },
      { id: 's5', title: '执行回归测试并提交打包', status: 'in_progress' }
    ]
  }, 10);
  assert.equal(shrunk.ok, true);
  assert.equal(shrunk.step_progress, '3/5');

  const patched = goal.update({
    action: 'progress',
    mode: 'patch',
    remove_ids: ['s4'],
    steps: [{ id: 's5', title: '执行全量回归测试并提交打包', status: 'in_progress' }]
  }, 11);
  assert.equal(patched.ok, true);
  assert.equal(patched.step_progress, '3/4');
  assert.deepEqual(goal.steps.map(s => s.id), ['s1', 's2', 's3', 's5']);

  // 4. Premature complete while 3/4 is rejected
  const premature = goal.update({
    action: 'complete',
    reason: '所有模块重构均已实现并通过单元测试与打包校验。'
  }, 12);
  assert.match(premature.error, /目标整体任务仍有未完成步骤（3\/4/);

  // 5. Complete with final 4/4 completed steps succeeds
  const done = goal.update({
    action: 'complete',
    steps: goal.steps.map(s => ({ ...s, status: 'completed' })),
    reason: '全部 4 项整体任务与验收条件均已实现并通过测试与打包校验。'
  }, 13);
  assert.equal(done.ok, true);
  assert.equal(done.status, 'completed');
  assert.equal(done.step_progress, '4/4');

  // 6. Verify installChatGoals persists steps & falls back to BridgeTaskStore when goal steps are not yet written
  const env = createMockVsCodeEnv();
  const taskStore = new BridgeTaskStore(24, () => 1000);
  const sess = 'vscode-chat-session://local/fallback-check';
  const owner = 'native-chat:12345678-1234-4abc-8def-123456789abc';
  taskStore.ensureNativeChat(owner, 'gpt-test', '重构任务');
  taskStore.noteChatRequest(owner, 'req_fb_1', sess);
  taskStore.update(owner, [
    { id: 't1', title: '定位问题', status: 'completed' },
    { id: 't2', title: '编写修复', status: 'in_progress' }
  ], { task_title: '普通任务卡回退步骤' });

  const goals = installChatGoals(env.context, env.api, { dispatcher: { taskStore } });
  const t = env.makeToken();
  const run = goals.begin(sess, '把你的目标设为完成这次修复', t.token);
  run.trace({ status: 'active', objective: '彻底修复任务修订与悬停体验', reason: '用户要求' });
  const fallbackDesc = await env.api.commands.executeCommand('allde.chat.goalStatus', { sessionResource: sess });
  assert.equal(fallbackDesc.stepsSource, 'task_card');
  assert.equal(fallbackDesc.steps.length, 2);

  run.trace({
    status: 'active',
    objective: '彻底修复任务修订与悬停体验',
    taskTitle: '目标专属整体任务',
    steps: [
      { id: 'g1', title: '修复普通任务修订', status: 'completed' },
      { id: 'g2', title: '升级目标模式整体任务', status: 'completed' },
      { id: 'g3', title: '重构悬停卡片', status: 'in_progress' }
    ],
    reason: '写入专属整体任务'
  });
  const ownDesc = await env.api.commands.executeCommand('allde.chat.goalStatus', { sessionResource: sess });
  assert.equal(ownDesc.stepsSource, 'goal');
  assert.equal(ownDesc.taskTitle, '目标专属整体任务');
  assert.equal(ownDesc.steps.length, 3);
  await run.release();
});

test('Ordinary tasks (BridgeTaskStore + normalizeBridgeAliases + bridge_batch) freely expand/shrink step counts and rewrite step text across turns', () => {
  let now = 20000;
  const store = new BridgeTaskStore(24, () => (now += 100));
  const uuid = '99999999-aaaa-4bbb-8ccc-dddddddddddd';
  const owner = `native-chat:${uuid}`;
  const sess = 'vscode-chat-session://local/ordinary-edit';

  // Turn 1 starts with 1/5 steps
  const c0 = store.ensureNativeChat(owner, 'gpt-test', '初始五步任务');
  store.noteChatRequest(owner, 'req_ord_1', sess);
  const c1 = store.update(owner, [
    { id: 's1', title: '第一步：探索代码', status: 'completed' },
    { id: 's2', title: '第二步：原定粗略修改', status: 'in_progress' },
    { id: 's3', title: '第三步', status: 'pending' },
    { id: 's4', title: '第四步', status: 'pending' },
    { id: 's5', title: '第五步', status: 'pending' }
  ], { task_title: '普通任务自由修订测试', overview_session_id: uuid });
  store.noteSeen(owner, c1);
  assert.equal(c1.id, c0.id);
  assert.equal(c1.todos.length, 5);

  // Turn 1 settles (bumps revision behind the AI's back to rev=3, state='interrupted')
  store.finishNativeChat(owner, c1.id, c1.revision, true, 'req_ord_1');
  assert.equal(store.tasks.get(c1.id).revision, c1.revision + 1);

  // Turn 2: AI expands 1/5 -> 2/8 and rewrites step titles via mode='replace' WITHOUT expected_revision
  store.noteChatRequest(owner, 'req_ord_2', sess);
  const expanded = store.update(owner, Array.from({ length: 8 }, (_, idx) => ({
    id: `s${idx + 1}`,
    title: idx === 1 ? '第二步：重写后的精确架构改造' : `扩展后第 ${idx + 1} 步`,
    status: idx < 2 ? 'completed' : idx === 2 ? 'in_progress' : 'pending'
  })), { task_id: c1.id, mode: 'replace' });
  store.noteSeen(owner, expanded);
  assert.equal(expanded.todos.length, 8, 'ordinary task must freely expand from 1/5 to 2/8');
  assert.equal(expanded.todos[1].title, '第二步：重写后的精确架构改造');

  // Same owner passing a stale expected_revision (e.g. inside bridge_batch without overview_session_id) also succeeds
  const staleRev = expanded.revision - 1;
  const shrunkPatch = store.update(owner, [
    { id: 's3', title: '第三步：已完成合并实现', status: 'completed' },
    { id: 's7', title: '第七步：开始回归测试', status: 'in_progress' }
  ], {
    task_id: c1.id,
    expected_revision: staleRev,
    mode: 'patch',
    remove_ids: ['s4', 's5', 's6']
  });
  assert.equal(shrunkPatch.todos.length, 5, 'mode=patch with remove_ids must shrink 8 steps to 5 steps');
  assert.deepEqual(shrunkPatch.todos.map(t => t.id), ['s1', 's2', 's3', 's7', 's8']);

  // Verify module-0183 injects overview_session_id into bridge_batch sub-calls
  const mod183 = fs.readFileSync(new URL('../recovered/esm/000-extension.js/module-0183.mjs', import.meta.url), 'utf8');
  assert.match(mod183, /name === "bridge_batch" && Array\.isArray\(args\?\.calls\)/, 'module-0183 must inject task identity into bridge_batch set_todos/update_plan sub-calls');
});

test('gx/ model pad-capacity refusal recovers via focused step nudge while keeping GX early-abort protection intact', async () => {
  gxSlimFallbackRoutes.clear();
  const seenPolicies = [];
  let reqIdx = 0;
  const goalEvents = [];
  const res = await runOpenAICompatibleAgent({
    protocol: 'openai-responses',
    baseUrl: 'http://127.0.0.1:58426/v1',
    apiKey: 'arena-test-key',
    model: 'GPT：gx/gpt-6.3-astra',
    workspaceRoot: process.cwd(),
    prompt: '继续推进剩余模块并完成目标',
    chatGoal: {
      enabled: true,
      available: true,
      status: 'active',
      origin: '完整用 Rust 重写项目',
      objective: '完成最后一个模块并通过验收',
      steps: [{ id: 's1', title: '完成收尾模块', status: 'in_progress' }],
      reason: '执行中'
    },
    externalToolsOnly: true,
    externalTools: [{
      name: 'mock_build',
      alwaysLoad: true,
      description: 'Run build check',
      inputSchema: { type: 'object', properties: { target: { type: 'string' } } }
    }],
    executeExternalTool: async (name) => ({ text: `${name}: BUILD_OK`, isError: false }),
    onTrace: (item) => {
      if (item.type === 'chat_goal') goalEvents.push(item.data);
    }
  }, {
    workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
    fetch: async (_url, init) => {
      reqIdx += 1;
      const hdrs = init?.headers || {};
      seenPolicies.push(hdrs['X-GX-Policy'] ?? hdrs['x-gx-policy'] ?? null);
      if (reqIdx === 1) {
        return responsesTextReply('当前工具接口强制要求每次调用附带 1,920 个校验标签（gx_local_stream_protocol），超出可用的单次输出容量。需要宿主移除这项额外传输要求，才能恢复实际开发。', 'resp_gx_1');
      }
      if (reqIdx === 2) {
        return responsesFunctionCalls([{ id: 'c_build', name: 'mock_build', arguments: { target: 'release' } }], 'resp_gx_2');
      }
      if (reqIdx === 3) {
        return responsesFunctionCalls([{
          id: 'c_goal',
          name: GOAL_TOOL,
          arguments: {
            action: 'complete',
            steps: [{ id: 's1', title: '完成收尾模块', status: 'completed' }],
            reason: '已在切换精简传输后完成构建与全部模块验证（BUILD_OK）。'
          }
        }], 'resp_gx_3');
      }
      return responsesTextReply('已全部完成并通过验收。', 'resp_gx_4');
    }
  });

  assert.equal(res.status, 'completed');
  assert.equal(seenPolicies[0], null, 'initial request uses default gx policy');
  assert.equal(seenPolicies[1], null, 'retry NEVER disables GX quota protection with slim_only');
  assert.equal(seenPolicies[2], null, 'subsequent steps keep GX early-abort protection intact');
  assert.equal(goalEvents.at(-1)?.status, 'completed', 'goal completes without pausing on text refusal');
  gxSlimFallbackRoutes.clear();

  // Verify t:persistent on gx/gpt-6.3-astra promotes reasoning.effort to 'high' (avoiding disabled zero-thinking & pad refusal)
  // while keeping GX quota protection active (no X-GX-Policy=slim_only) and injecting unblock reminder when history had pad refusal!
  const proactivePolicies = [];
  let proactiveBodies = [];
  const resProactive = await runOpenAICompatibleAgent({
    protocol: 'openai-responses',
    baseUrl: 'http://127.0.0.1:58427/v1',
    apiKey: 'arena-test-key',
    model: 'GPT：gx/gpt-6.3-astra',
    reasoningEffort: 't:persistent',
    workspaceRoot: process.cwd(),
    prompt: '继续',
    history: [
      { role: 'user', content: '继续' },
      { role: 'assistant', content: '当前仍无法在本轮输出容量内完成工具要求的强制传输填充，因此没有取得新的执行回执。' }
    ],
    chatGoal: {
      enabled: true,
      available: true,
      status: 'active',
      origin: '重写 AllDe',
      objective: '完成 Rust 重写',
      steps: [{ id: 's1', title: '核验归档并继续开发', status: 'in_progress' }],
      reason: '执行中'
    },
    externalToolsOnly: true,
    externalTools: [{
      name: 'mock_check',
      alwaysLoad: true,
      description: 'Check archive',
      inputSchema: { type: 'object', properties: {} }
    }],
    executeExternalTool: async () => ({ text: 'ARCHIVE_OK', isError: false })
  }, {
    workspaceToolClient: { listTools: async () => ({ tools: [] }), close: async () => {} },
    fetch: async (_url, init) => {
      const hdrs = init?.headers || {};
      proactivePolicies.push(hdrs['X-GX-Policy'] ?? hdrs['x-gx-policy'] ?? null);
      proactiveBodies.push(String(init?.body ?? ''));
      if (proactivePolicies.length === 1) {
        return responsesFunctionCalls([
          { id: 'c_chk', name: 'mock_check', arguments: {} },
          { id: 'c_done', name: GOAL_TOOL, arguments: { action: 'complete', steps: [{ id: 's1', title: '核验归档并继续开发', status: 'completed' }], reason: '归档核验通过且全部重写功能已完成（ARCHIVE_OK）。' } }
        ], 'resp_p1');
      }
      return responsesTextReply('已全部完成。', 'resp_p2');
    }
  });
  assert.equal(resProactive.status, 'completed');
  assert.equal(proactivePolicies[0], null, 't:persistent on gx/gpt-6.3-astra NEVER sends X-GX-Policy=slim_only');
  assert.equal(JSON.parse(proactiveBodies[0])?.reasoning?.effort, 'high', 't:persistent on gx/gpt-6.3-astra promotes reasoning.effort to high to prevent zero-thinking degradation and pad refusal');
  assert.match(proactiveBodies[0], /GX early-abort protection remains enabled/, 'injects GX-preserving unblock reminder when history had prior pad-capacity refusal');
  gxSlimFallbackRoutes.clear();
});

test('explicitFolderTargets resolves Chinese prompts with glued paths, punctuation, and child-folder creation phrases', async (t) => {
  const os = await import('node:os');
  const base = fs.mkdtempSync(path.join(os.default.tmpdir(), 'allde-cjk-folder-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));

  const arenaParent = path.join(base, 'Arena模型助手-源码-fyb-0.1.2');
  const rustChild = path.join(arenaParent, 'Rust-arena模型助手');
  const rustAllde = path.join(base, 'Rust-Allde-source');
  fs.mkdirSync(arenaParent, { recursive: true });
  fs.mkdirSync(rustAllde, { recursive: true });

  // 1. Comma/CJK immediately adjacent to Windows path
  const r1 = await explicitFolderTargets(`更新我的项目，${arenaParent}，每次更新提交打包`, base);
  assert.equal(r1[0], fs.realpathSync(arenaParent));

  // 2. Child folder creation BEFORE child folder exists falls back to existing parent (not homedir!)
  const r2Before = await explicitFolderTargets(`你就在${arenaParent}\\下加一个Rust-arena模型助手，把源码都放进去`, base);
  assert.equal(r2Before[0], fs.realpathSync(arenaParent));

  // 3. Child folder creation AFTER child folder exists resolves directly to child folder
  fs.mkdirSync(rustChild, { recursive: true });
  const r2After = await explicitFolderTargets(`你就在${arenaParent}\\下加一个Rust-arena模型助手，把源码都放进去`, base);
  assert.equal(r2After[0], fs.realpathSync(rustChild));

  // 4. Glued Chinese postpositions ("里的代码继续写完") without space
  const r3 = await explicitFolderTargets(`把${rustAllde}里的代码继续写完并打包`, base);
  assert.equal(r3[0], fs.realpathSync(rustAllde));
});

test('allde_update_goal accepts description/text aliases on set', () => {
  const events = [];
  const goal = createChatGoal({
    chatGoal: { enabled: true, available: true, status: 'active', origin: '', objective: '', reason: '' }
  }, (ev) => events.push(ev));
  const out = goal.update({
    action: 'set',
    description: '完整用 Rust 重写模型助手并通过构建与打包校验',
    steps: [{ title: '阶段一：核心网关重写', status: 'in_progress' }]
  }, 1);
  assert.equal(out.ok, true);
  assert.match(goal.objective, /完整用 Rust 重写模型助手/);
});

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
const { createChatGoal, GOAL_TOOL } = await import('../recovered/esm/002-agent-host.js/agent-chat-goal.mjs');
const { buildAgentToolCatalog } = await import('../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs');
const { runOpenAICompatibleAgent } = await import('../recovered/esm/002-agent-host.js/module-0029.mjs');
const { formatGoalChipPresentation } = await import('../recovered/esm/027-workbench.desktop.main.js/chat-goal-chip.mjs');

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

test('chat-goal-chip presentation reflects distinct goal states and obeys AllDe UI design system', () => {
  assert.equal(formatGoalChipPresentation(undefined), null);
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '', pending: false }).label, '目标·待定');
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '', pending: true }).label, '目标·整理中');
  assert.equal(formatGoalChipPresentation({ status: 'active', objective: '完成重写' }).label, '目标');
  const paused = formatGoalChipPresentation({ status: 'paused', objective: '完成重写', reason: '用户已停止' });
  assert.equal(paused.label, '目标·已暂停');
  assert.equal(paused.resumable, true);
  assert.equal(formatGoalChipPresentation({ status: 'blocked', objective: '完成重写', reason: '需确认' }).label, '目标·待确认');
  assert.equal(formatGoalChipPresentation({ status: 'completed', objective: '完成重写', reason: '已验收' }).label, '目标·已完成');

  const chipSrc = fs.readFileSync(new URL('../recovered/esm/027-workbench.desktop.main.js/chat-goal-chip.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(chipSrc, /--vscode-focusBorder/, 'chat-goal-chip must not use blue --vscode-focusBorder');
  assert.doesNotMatch(chipSrc, /--vscode-button-border/, 'chat-goal-chip must not use --vscode-button-border');
  assert.doesNotMatch(chipSrc, /border-radius:\s*2px/, 'chat-goal-chip must not use 2px radius');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const realRequire = createRequire(import.meta.url);
const vscodeStub = new Proxy(function () {}, {
  get: (_t, k) => (k === 'then' ? undefined : vscodeStub),
  apply: () => vscodeStub,
  construct: () => vscodeStub
});
globalThis.require = Object.assign((id) => (id === 'vscode' ? vscodeStub : realRequire(id)), realRequire);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
globalThis.__filename ??= __filename;
globalThis.__dirname ??= __dirname;
const root = path.resolve(__dirname, '..');

const { validateToolInput } = await import('../recovered/esm/000-extension.js/module-0041.mjs');
const { validateToolInput: validateMcpToolInput } = await import('../recovered/esm/003-mcp-server.js/module-0099.mjs');
const { normalizeFileToolInput } = await import('../recovered/esm/000-extension.js/module-0035.mjs');
const { normalizeFileToolInput: normalizeMcpFileToolInput } = await import('../recovered/esm/003-mcp-server.js/module-0093.mjs');
const { applyPatch } = await import('../recovered/esm/000-extension.js/module-0031.mjs');
const { applyPatch: applyMcpPatch } = await import('../recovered/esm/003-mcp-server.js/module-0089.mjs');
const { BridgeTaskStore } = await import('../recovered/esm/000-extension.js/module-0144.mjs');
const { executeMemoryTool } = await import('../recovered/shared/project-memory.mjs');
const {
  ocNormalizeSubagentShortName,
  ocParseToolArgumentsJson,
  runOpenAICompatibleAgent
} = await import('../recovered/esm/002-agent-host.js/module-0029.mjs');
const { isRecoverableMidBuildDrift } = realRequire('./update.cjs');

test('validateToolInput strips optional null properties in both extension and mcp-server while enforcing required fields', () => {
  const schema = {
    type: 'object',
    required: ['command'],
    additionalProperties: false,
    properties: {
      command: { type: 'string', minLength: 1 },
      timeout_ms: { type: 'integer', minimum: 1000, maximum: 120000 },
      wait_for: { type: 'string', minLength: 1 },
      nullable_field: { type: ['string', 'null'] },
      versions: {
        type: 'object',
        additionalProperties: { type: 'string', pattern: '^sha256:' }
      }
    }
  };

  for (const fn of [validateToolInput, validateMcpToolInput]) {
    const input = {
      command: 'echo ok',
      timeout_ms: null,
      wait_for: null,
      extra_null: null,
      nullable_field: null,
      versions: { 'a.js': 'sha256:1234', 'b.js': null }
    };
    assert.doesNotThrow(() => fn('run_command', schema, input));
    assert.equal('timeout_ms' in input, false);
    assert.equal('wait_for' in input, false);
    assert.equal('extra_null' in input, false);
    assert.equal(input.nullable_field, null);
    assert.equal('b.js' in input.versions, false);

    assert.throws(
      () => fn('run_command', schema, { command: null }),
      /INVALID_ARGUMENT: run_command\.command must be string; received null\./
    );
  }
});

test('normalizeFileToolInput clamps bounds, wraps string globs, strips null aliases, and prefixes bare sha256 versions', () => {
  const bareHex = 'a'.repeat(64);
  for (const norm of [normalizeFileToolInput, normalizeMcpFileToolInput]) {
    const s = norm('search_files', {
      pattern: 'needle',
      query: null,
      paths: null,
      include: '*.mjs',
      exclude: 'vendor/**',
      context_lines: 99,
      max_results: 5000,
      max_matches_per_file: 999
    });
    assert.equal(s.pattern, 'needle');
    assert.deepEqual(s.include, ['*.mjs']);
    assert.deepEqual(s.exclude, ['vendor/**']);
    assert.equal(s.context_lines, 20);
    assert.equal(s.max_results, 500);
    assert.equal(s.max_matches_per_file, 100);

    const f = norm('find_files', { pattern: '**/*.ts', max_results: 2000 });
    assert.deepEqual(f.patterns, ['**/*.ts']);
    assert.equal(f.max_results, 500);

    const r = norm('read_files', { path: 'a.js', paths: null, start_line: null, end_line: 20 });
    assert.deepEqual(r.files, [{ path: 'a.js', end_line: 20 }]);

    const p = norm('apply_patch', {
      diff: '*** Begin Patch\n*** End Patch',
      expected_versions: {
        'src/a.js': bareHex.toUpperCase(),
        'src/empty.js': '',
        'src/null.js': null
      }
    });
    assert.equal(p.patch, '*** Begin Patch\n*** End Patch');
    assert.deepEqual(p.expected_versions, { 'src/a.js': `sha256:${bareHex}` });
  }
});

test('BridgeToolDispatcher normalizes handoff.note/content, update_plan.mode=replace, run_command timeout_ms, and bridge_batch aliases + tool_search', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-disp-resilience-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const esbuild = realRequire(path.join(root, 'toolchain/node_modules/esbuild'));
  const bundleOut = path.join(tmp, 'dispatcher.cjs');
  await esbuild.build({
    entryPoints: [path.join(root, 'recovered/esm/000-extension.js/module-0143.mjs')],
    outfile: bundleOut,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    logLevel: 'silent',
    plugins: [{
      name: 'stub-vscode',
      setup(b) {
        b.onResolve({ filter: /^vscode$/ }, () => ({ path: 'vscode', namespace: 'stub' }));
        b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
          contents: 'const p = new Proxy(function(){}, { get: (_t, k) => k === "then" ? undefined : p, apply: () => p, construct: () => p }); module.exports = p;',
          loader: 'js'
        }));
      }
    }]
  });
  const { BridgeToolDispatcher } = realRequire(bundleOut);

  let capturedRunArgs = null;
  let capturedHandoffArgs = null;
  const dispatcher = new BridgeToolDispatcher({
    log: () => {},
    workspaceRoots: () => [tmp],
    invokeIdeTool: async (name, args) => {
      if (name === 'run_command') {
        capturedRunArgs = args;
        return {
          text: '=== RUN_COMMAND BEGIN ===\ncommand_id: cmd_test\nstatus: completed\nexit_code: 0\n--- OUTPUT ---\nhi\n=== RUN_COMMAND END ===',
          structuredContent: { command_id: 'cmd_test', status: 'completed', exit_code: 0 },
          isError: false
        };
      }
      if (name === 'desktop_inspect') {
        return { text: `inspect max_chars=${args.max_chars}`, isError: false };
      }
      return { text: 'ok', isError: false };
    },
    automation: {
      forCaller() { return this; },
      resolveMemoryRootTarget: () => null,
      bindTaskMemory: () => {},
      sourceIdentityFor: () => null,
      recordAutoHandoff: () => {},
      hasTool: (n) => n === 'handoff',
      handleTool: async (n, args) => {
        capturedHandoffArgs = args;
        const out = await executeMemoryTool(n, args, {
          owner: 'bridge:test',
          workspaceRoots: [tmp],
          scratchDirectory: path.join(tmp, 'scratch')
        });
        return { content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out };
      },
      guard: async () => {},
      currentWorkspaceId: () => 'ws_test',
      rulesAckState: () => ({ acknowledged: true, rules_hash: 'h1' })
    }
  });

  // 1. update_plan tolerates mode="replace" and rejects mode="patch" with clear guidance
  const planOk = await dispatcher.dispatch('update_plan', {
    new_task: true,
    mode: 'replace',
    plan: [{ step: '验证计划更新容错', status: 'in_progress' }]
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.notEqual(planOk.isError, true, planOk.content?.[0]?.text);
  assert.equal(planOk.structuredContent.plan.length, 1);

  const planPatchErr = await dispatcher.dispatch('update_plan', {
    task_id: planOk.structuredContent.task_id,
    expected_revision: planOk.structuredContent.task_revision,
    mode: 'patch',
    plan: [{ step: '不应支持 patch', status: 'completed' }]
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.equal(planPatchErr.isError, true);
  assert.match(planPatchErr.content[0].text, /only supports replace/);

  // 2. handoff maps note/content -> text and defaults action="note" when text is given alone
  const hoRes = await dispatcher.dispatch('handoff', {
    note: '记录一条重要踩坑说明'
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.notEqual(hoRes.isError, true);
  assert.equal(capturedHandoffArgs.action, 'note');
  assert.equal(capturedHandoffArgs.text, '记录一条重要踩坑说明');

  // 3. run_command clamps timeout_ms > 120000 and maps workdir -> cwd
  const rcRes = await dispatcher.dispatch('run_command', {
    command: 'echo hi',
    workdir: tmp,
    timeout_ms: 540000,
    wait_for: null,
    retries: null
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.notEqual(rcRes.isError, true, rcRes.content?.[0]?.text);
  assert.equal(capturedRunArgs.timeout_ms, 120000);
  assert.equal(capturedRunArgs.cwd, tmp);

  // 4. bridge_batch normalizes _s1, null fields, name/args, hoisted args, and executes tool_search inside batch
  fs.writeFileSync(path.join(tmp, 'sample.txt'), 'hello resilience world\n', 'utf8');
  const batchRes = await dispatcher.dispatch('bridge_batch', {
    _s1: 'meta-ignored',
    host_step: null,
    reset_step_counter: null,
    parallel_readonly: null,
    calls: [
      { name: 'tool_search', args: { query: '检查点' } },
      { tool: 'search_files', pattern: 'resilience', is_regex: false }
    ]
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.notEqual(batchRes.isError, true, batchRes.content?.[0]?.text);
  assert.equal(batchRes.structuredContent.succeeded, 2);
  assert.match(batchRes.content[0].text, /bridge_checkpoints/);
  assert.match(batchRes.content[0].text, /sample\.txt/);

  // 5. desktop_inspect max_chars < 200 (e.g. 180) is clamped to 200 instead of failing schema validation
  const diRes = await dispatcher.dispatch('desktop_inspect', {
    view: 'status',
    max_chars: 180
  }, { commandOwnerId: 'native-chat:s1', taskOwnerId: 'native-chat:s1' });
  assert.doesNotMatch(String(diRes.content?.[0]?.text ?? ''), /INVALID_ARGUMENT: desktop_inspect\.max_chars/);
});

test('Subagent shortName normalization, JSON arg repair, and mixed host/Bridge bridge_batch interception in Agent Host', async () => {
  assert.equal(ocNormalizeSubagentShortName('retry_code'), 'retry-code');
  assert.equal(ocNormalizeSubagentShortName('Bridge_Scope_Now'), 'bridge-scope-now');
  assert.equal(ocNormalizeSubagentShortName('1-worker'), 'a-1-worker');
  assert.equal(ocNormalizeSubagentShortName('lead'), 'agent-lead');
  assert.equal(ocNormalizeSubagentShortName('桌面子代理'), '');

  const parsedFence = ocParseToolArgumentsJson('```json\n{\n  "command": "echo a, }",\n  "timeout_ms": 5000,\n}\n```');
  assert.deepEqual(parsedFence, { command: 'echo a, }', timeout_ms: 5000 });
  assert.throws(() => ocParseToolArgumentsJson('{"command": "truncated'));

  // Mock SSE stream for runOpenAICompatibleAgent to verify bridge_batch mixing set_todos + tool_search + subagent + read_history + allde_update_goal
  let turnCall = 0;
  const sseReply = (messageObj) => {
    const delta = messageObj.tool_calls
      ? { ...messageObj, tool_calls: messageObj.tool_calls.map((tc, i) => ({ index: i, ...tc })) }
      : messageObj;
    const chunk = {
      id: 'chatcmpl-test',
      choices: [{ index: 0, delta, finish_reason: messageObj.tool_calls ? 'tool_calls' : 'stop' }]
    };
    const body = `data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`;
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };

  const seenExternalCalls = [];
  const mockWsClient = {
    async listTools() {
      return { tools: [{ name: 'read_files', description: 'Read files', inputSchema: { type: 'object', properties: {} } }] };
    },
    async close() {}
  };
  const runResult = await runOpenAICompatibleAgent({
    protocol: 'chat-completions',
    baseUrl: 'http://127.0.0.1:9/v1',
    apiKey: 'sk-test',
    model: 'test-model',
    prompt: 'Run mixed batch test',
    chatGoal: { enabled: true, available: true, status: 'active', origin: 'Run mixed batch test', objective: '', reason: '', steps: [] },
    subagents: true,
    subagentModelMode: 'follow',
    history: [
      { role: 'user', content: 'Earlier user message about alpha-token' },
      { role: 'assistant', content: 'Earlier assistant reply' }
    ],
    externalTools: [
      { name: 'bridge_batch', description: 'batch', inputSchema: { type: 'object', properties: { calls: { type: 'array' } } } },
      { name: 'set_todos', description: 'todos', inputSchema: { type: 'object', properties: { todos: { type: 'array' } } } },
      ...Array.from({ length: 26 }, (_, i) => ({
        name: `desktop_mock_${i}`,
        description: `Mock deferred desktop tool ${i}`,
        inputSchema: { type: 'object', properties: {} }
      }))
    ],
    executeExternalTool: async (name, args) => {
      seenExternalCalls.push({ name, args });
      if (name === 'bridge_batch') {
        const subNames = (args.calls || []).map((c) => c.tool);
        if (subNames.some((n) => ['tool_search', 'subagent', 'read_history', 'allde_update_goal'].includes(n))) {
          return { isError: true, text: `Unknown Bridge tool: ${subNames.join(',')}` };
        }
        return {
          isError: false,
          taskCard: { id: 'card-1', revision: 2, state: 'completed', total: 1, completed: 1 },
          text: 'bridge_batch 已完成 1/1 项（成功 1，失败 0）。\n\n=== [1/1] set_todos [OK] ===\n已更新任务卡 card-1'
        };
      }
      return { isError: false, text: 'ok' };
    }
  }, {
    workspaceToolClient: mockWsClient,
    fetch: async (_url, init) => {
      const reqBody = JSON.parse(init.body);
      const isChildSubagent = Array.isArray(reqBody.messages) && reqBody.messages.some((m) => typeof m.content === 'string' && m.content.includes('<subagent_task>'));
      if (isChildSubagent) {
        return sseReply({ role: 'assistant', content: 'Subagent finished quick check.' });
      }
      turnCall += 1;
      if (turnCall === 1) {
        return sseReply({
          role: 'assistant',
          content: '',
          tool_calls: [{
            id: 'call_batch_1',
            type: 'function',
            function: {
              name: 'bridge_batch',
              arguments: JSON.stringify({
                calls: [
                  { tool: 'set_todos', arguments: { new_task: true, lifecycle: 'completed', todos: [{ id: '1', title: '完成测试', status: 'completed' }] } },
                  { name: 'tool_search', args: { query: 'desktop' } },
                  { tool: 'read_history', arguments: { query: 'alpha-token' } },
                  { tool: 'subagent', arguments: { name: 'retry_code', prompt: 'Check status quickly' } },
                  { tool: 'allde_update_goal', arguments: { action: 'set', objective: 'Mixed batch goal', reason: 'init' } }
                ]
              })
            }
          }]
        });
      }
      if (turnCall === 2) {
        // Verify none of the sub-calls failed with Unknown Bridge tool!
        const toolMsg = reqBody.messages.find((m) => m.role === 'tool' && m.tool_call_id === 'call_batch_1');
        assert.ok(toolMsg, 'batch tool response should exist');
        assert.doesNotMatch(toolMsg.content, /Unknown Bridge tool/);
        assert.match(toolMsg.content, /=== \[1\/5\] set_todos \[OK\] ===/);
        assert.match(toolMsg.content, /=== \[2\/5\] tool_search \[OK\] ===/);
        assert.match(toolMsg.content, /=== \[3\/5\] read_history \[OK\] ===/);
        assert.match(toolMsg.content, /=== \[4\/5\] subagent \[OK\] ===/, toolMsg.content);
        assert.match(toolMsg.content, /Started subagent retry-code/);
        assert.match(toolMsg.content, /=== \[5\/5\] allde_update_goal \[OK\] ===/);
        return sseReply({
          role: 'assistant',
          content: '',
          tool_calls: [
            { id: 'call_wait', type: 'function', function: { name: 'wait_agent', arguments: '{"timeout_ms": 10000}' } }
          ]
        });
      }
      if (turnCall === 3) {
        return sseReply({
          role: 'assistant',
          content: '',
          tool_calls: [
            { id: 'call_goal_done', type: 'function', function: { name: 'allde_update_goal', arguments: JSON.stringify({ action: 'complete', reason: 'All done' }) } }
          ]
        });
      }
      return sseReply({ role: 'assistant', content: 'All mixed batch checks succeeded.' });
    }
  });

  assert.equal(runResult.status, 'completed', JSON.stringify(runResult.interruption || runResult.answer));
  assert.equal(seenExternalCalls.length, 1);
  assert.deepEqual(seenExternalCalls[0].args.calls.map((c) => c.tool), ['set_todos']);
});

test('applyPatch merges multi-section Update File on same path, tolerates blank hunk lines/code fences, and disambiguates via @@ anchor/line hints', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-patch-resilience-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  for (const [idx, patchFn] of [applyPatch, applyMcpPatch].entries()) {
    const file = path.join(dir, `target-${idx}.js`);
    const initial = [
      'function alpha() {',
      '  const value = 1;   ',
      '',
      '  return value;',
      '}',
      ...Array.from({ length: 50 }, (_, i) => `// spacer ${i}`),
      'function beta() {',
      '  const value = 1;',
      '',
      '  return value;',
      '}',
      ''
    ].join('\n');
    fs.writeFileSync(file, initial, 'utf8');

    const rawShaHex = realRequire('node:crypto').createHash('sha256').update(Buffer.from(initial, 'utf8')).digest('hex');

    // Uses: outer ```diff fence + two *** Update File sections for the same file + unprefixed interior blank line + trailing whitespace mismatch + @@ anchor disambiguation + bare hex expected_versions!
    const patchText = [
      '```diff',
      '*** Begin Patch',
      `*** Update File: target-${idx}.js`,
      '@@ function alpha() {',
      '   const value = 1;',
      '',
      '-  return value;',
      '+  return value + 10;',
      '',
      `*** Update File: ./target-${idx}.js`,
      '@@ -57,4 +57,4 @@ function beta() {',
      '   const value = 1;',
      '',
      '-  return value;',
      '+  return value + 20;',
      '',
      '*** End Patch',
      '```'
    ].join('\n');

    const res = await patchFn(
      { patch: patchText, expected_versions: { [`target-${idx}.js`]: rawShaHex, 'ignored.js': null } },
      { workspaceRoots: [dir] }
    );
    assert.equal(res.status, 'success');
    const updated = fs.readFileSync(file, 'utf8');
    assert.match(updated, /return value \+ 10;/);
    assert.match(updated, /return value \+ 20;/);

    // Genuinely ambiguous hunk without anchor or distant line hint must STILL throw PATCH_CONTEXT_AMBIGUOUS
    const dupFile = path.join(dir, `dup-${idx}.js`);
    fs.writeFileSync(dupFile, 'const x = 1;\nconst y = 2;\nconst x = 1;\nconst y = 2;\n', 'utf8');
    await assert.rejects(
      () => patchFn({
        patch: `*** Begin Patch\n*** Update File: dup-${idx}.js\n@@\n const x = 1;\n-const y = 2;\n+const y = 3;\n*** End Patch`
      }, { workspaceRoots: [dir] }),
      /PATCH_CONTEXT_AMBIGUOUS/
    );
  }
});

test('BridgeTaskStore heals off-by-N self-revision in both directions and reopens same native-chat completed cards on follow-up turns', () => {
  const store = new BridgeTaskStore();

  // 1. Upward & downward expected_revision drift on own active card heals cleanly, while cross-owner still throws
  const card = store.update('bridge:owner-1', [
    { id: 's1', title: '步骤一', status: 'in_progress' },
    { id: 's2', title: '步骤二', status: 'pending' }
  ], { new_task: true, task_title: '修订号容错测试' });
  assert.equal(card.revision, 1);

  // LLM hallucinates expected_revision: 5 (> 1) on its own card
  const rev2 = store.update('bridge:owner-1', [
    { id: 's1', title: '步骤一', status: 'completed' },
    { id: 's2', title: '步骤二', status: 'in_progress' }
  ], { task_id: card.id, expected_revision: 5, mode: 'patch' });
  assert.equal(rev2.revision, 2);

  // Cross-owner without handoff=true MUST still fail
  assert.throws(() => {
    store.update('bridge:owner-2', [
      { id: 's2', title: '恶意覆盖', status: 'completed' }
    ], { task_id: card.id, expected_revision: 2, mode: 'patch' });
  }, /different client session/);

  // External MCP completed card remains sealed without handoff=true
  const finishedExt = store.update('bridge:owner-1', [
    { id: 's1', title: '步骤一', status: 'completed' },
    { id: 's2', title: '步骤二', status: 'completed' }
  ], { task_id: card.id, expected_revision: 1, lifecycle: 'completed' });
  assert.equal(finishedExt.state, 'completed');
  assert.throws(() => {
    store.update('bridge:owner-1', [
      { id: 's3', title: '外部已完成卡续写应拒绝', status: 'in_progress' }
    ], { task_id: card.id, expected_revision: finishedExt.revision, mode: 'patch' });
  }, /已结束任务卡不能续写或重新打开/);

  // 2. Native Chat follow-up turn in the SAME conversation can reopen its own completed card even if revision bumped
  const chatOwner = 'native-chat:12345678-1234-4abc-8def-123456789abc';
  const chatCard = store.update(chatOwner, [
    { id: 'c1', title: '首轮工作', status: 'completed' }
  ], { new_task: true, lifecycle: 'completed', task_title: '多轮对话卡片' });
  assert.equal(chatCard.state, 'completed');

  const reopened = store.update(chatOwner, [
    { id: 'c2', title: '第二轮追加修复', status: 'in_progress' }
  ], { task_id: chatCard.id, expected_revision: 99, mode: 'patch', lifecycle: 'running' });
  assert.equal(reopened.id, chatCard.id);
  assert.equal(reopened.state, 'running');
  assert.equal(reopened.todos.length, 2);
});

test('update.cjs isRecoverableMidBuildDrift distinguishes concurrent source drift from real integrity errors', () => {
  assert.equal(isRecoverableMidBuildDrift(['Source changed since build: 027-workbench.desktop.main.js']), true);
  assert.equal(isRecoverableMidBuildDrift(['Standalone source changed: resources/app/out/main.js', 'Static asset differs: resources/app/product.json']), true);
  assert.equal(isRecoverableMidBuildDrift([]), false);
  assert.equal(isRecoverableMidBuildDrift(['Source changed since build: 000-extension.js', 'Missing packaged relative extension dependency: ./foo.mjs']), false);
});

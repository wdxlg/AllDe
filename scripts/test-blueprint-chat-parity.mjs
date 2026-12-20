import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Module, { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const ROOT = path.resolve(import.meta.dirname, '..');
const realRequire = createRequire(import.meta.url);

function installVscodeMock() {
  const vscodeMock = {
    workspace: {
      isTrusted: true,
      workspaceFolders: [],
      getConfiguration: () => ({
        get: (_k, def) => def
      })
    },
    window: {
      showWarningMessage: async () => '重新规划',
      showErrorMessage: async () => undefined
    }
  };
  const origLoad = Module._load;
  Module._load = function (request, parent, isMain) {
    if (request === 'vscode') return vscodeMock;
    return origLoad.call(this, request, parent, isMain);
  };
  globalThis.require = (id) => (id === 'vscode' ? vscodeMock : realRequire(id));
  return vscodeMock;
}

const vscodeMock = installVscodeMock();
const {
  createBlueprint,
  BLUEPRINT_STATUS_IN_PROGRESS,
  BLUEPRINT_STATUS_NEEDS_INPUT,
  BLUEPRINT_STATUS_COMPLETED
} = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/blueprint.mjs')).href);

test('static verification: Blueprint node chat uses full native ChatWidget and hides process/tool/step UI', () => {
  const html = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/workflows.html'), 'utf8');
  const bpJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  const mod2565 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2565.mjs'), 'utf8');
  const mod2372 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2372.mjs'), 'utf8');
  const mod2204 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2204.mjs'), 'utf8');
  const mod0177 = fs.readFileSync(path.join(ROOT, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');

  // 1. Webview no longer renders custom chat bubbles, parked question cards, queues, or 执行节点/暂停节点 buttons
  assert.ok(html.includes('id="bp-chat-slot"'), 'workflows.html must provide full-pane #bp-chat-slot for ChatWidget');
  assert.ok(!html.includes('id="bp-send"'), 'legacy #bp-send button must be absent');
  assert.ok(!html.includes('id="bp-interact"'), 'custom webview #bp-interact card must be absent');
  assert.ok(!html.includes('id="bp-queue"'), 'custom webview #bp-queue bar must be absent');
  assert.ok(!html.includes('执行节点') && !html.includes('暂停节点'), 'legacy 执行节点 / 暂停节点 buttons must be absent');
  assert.ok(!bpJs.includes('执行节点') && !bpJs.includes('暂停节点'), 'blueprint.js must not reference 执行节点 / 暂停节点');
  assert.ok(!bpJs.includes('function chatHistory('), 'blueprint.js must not render custom fake chat bubbles');
  assert.ok(bpJs.includes("const slot = ui(home ? 'goal-slot' : 'chat-slot');"), 'blueprint.js must mount ChatWidget into full #bp-chat-slot');

  // 2. Workbench mounts full ChatWidget (listContainer visible in node slot, input docked at bottom) and manages node ChatModel sessions
  assert.ok(mod2565.includes('setListVisible(isNode)'), 'module-2565 must show ChatWidget listContainer when slot === "node"');
  assert.ok(mod2565.includes('.allde-blueprint-input[data-slot="node"] .interactive-session > .interactive-list'), 'module-2565 must force .interactive-list visible in node slot even when empty');
  assert.ok(mod2565.includes('margin: auto 10px 0 !important'), 'module-2565 must dock .interactive-input-part at bottom in node slot');
  assert.ok(mod2565.includes('CommandsRegistry.registerCommand("allde.chat.blueprintNodeSession"'), 'module-2565 must register blueprintNodeSession command');

  // 3. Process suppression in ChatListItemRenderer, ChatInputPart, and extension handleTurn
  assert.ok(mod2372.includes('isBlueprintSession(sessionResource)'), 'ChatListItemRenderer must detect Blueprint sessions');
  assert.ok(mod2372.includes('content2.kind === "thinking"') && mod2372.includes('content2.kind === "progressTask"'), 'ChatListItemRenderer must suppress thinking and progressTask in Blueprint');
  assert.ok(mod2204.includes('_ocTemporaryState?.blueprint'), 'ChatInputPart must suppress todo list widget in Blueprint');
  assert.ok(mod0177.includes('bpHiddenStepTools = bpTurn ? new Set(["set_todos", "update_plan", "report_progress", "progress_widget", "allde_update_goal"])'), 'handleTurn must strip step/task tools in Blueprint node turns');
});

test('E2E: Blueprint node runs on native Chat engine, collects silent files/tools, syncs ask/pause/persist, and schedules DAG', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-bp-native-chat-'));
  const projectRoot = path.join(tmpDir, 'workspace');
  fs.mkdirSync(projectRoot, { recursive: true });
  vscodeMock.workspace.workspaceFolders = [{ uri: { fsPath: projectRoot } }];

  const stateStore = new Map();
  const context = {
    storageUri: { fsPath: path.join(tmpDir, 'storage') },
    globalStorageUri: { fsPath: path.join(tmpDir, 'global-storage') },
    workspaceState: {
      get: (k, def) => (stateStore.has(k) ? stateStore.get(k) : def),
      update: async (k, v) => { stateStore.set(k, v); }
    }
  };

  const sessionCalls = [];
  const exportedSessions = new Map();
  let turnHooks = {};
  let latestGoalSubmit = null;
  let lastLayoutSpec = null;

  const bridge = {
    blueprintChat: {
      setNodeTurnHooks(hooks) {
        turnHooks = hooks || {};
      },
      async layout(spec, submit) {
        lastLayoutSpec = spec;
        if (!spec.root) latestGoalSubmit = submit;
        return true;
      },
      async nodeSession(spec) {
        sessionCalls.push(spec);
        if (spec.op === 'export') {
          return exportedSessions.get(spec.key) || JSON.stringify({ version: 3, sessionId: 'sess-1', requests: [{ requestId: 'r1' }] });
        }
        return { ok: true, resource: `vscode-chat-session://local/${encodeURIComponent(spec.key)}` };
      }
    }
  };

  const service = {
    read: () => ({ personaLibrary: [], personaSelection: {} }),
    requireCollaboration: () => true
  };

  const statuses = [];
  const bp = createBlueprint({
    context,
    bridge,
    service,
    output: { appendLine: () => {} },
    workspaceRootPath: () => projectRoot,
    modelOptions: async () => [{ vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' }],
    notify: () => {},
    onStatusChange: s => statuses.push(s),
    panelOpen: true
  });

  try {
    // 1. Mount home goal composer and create a Plan blueprint
    await bp.handle({
      op: 'input',
      id: '',
      mode: 'plan',
      box: { left: 0.2, top: 0.3, width: 0.6, height: 0.2, clipTop: 0, clipBottom: 0 }
    });
    assert.equal(typeof latestGoalSubmit, 'function');

    await latestGoalSubmit({
      root: projectRoot,
      prompt: '设计并实现一个俄罗斯方块小游戏',
      goalResource: 'vscode-chat-session://local/goal-1',
      model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' },
      config: { perm: { mode: 'ask', sandbox: false }, persona: '' },
      permissions: { mode: 'ask', categories: {} },
      subagents: { enabled: false },
      mcp: [],
      modeInstructions: '',
      modelConfig: {},
      payload: { images: [], promptBlock: '', names: [] }
    }, () => true);

    const snap1 = await bp.handle({ op: 'state' });
    const projId = snap1.current.id;
    const planNode = snap1.current.nodes[0];
    const planKey = `${projId}:${planNode.id}`;

    // Verify native Chat send was dispatched with goal prompt and goalResource attachment transfer
    const firstSend = sessionCalls.find(c => c.op === 'send' && c.key === planKey);
    assert.ok(firstSend, 'creating blueprint must start first node via native Chat nodeSession');
    assert.equal(firstSend.prompt, '设计并实现一个俄罗斯方块小游戏');
    assert.equal(firstSend.fromGoalResource, 'vscode-chat-session://local/goal-1');

    // 2. Simulate native handleTurn starting on planNode, asking a clarifying question, and pausing
    const turn1 = turnHooks.beginTurn(planKey, {
      request: { prompt: '设计并实现一个俄罗斯方块小游戏', model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' } }
    });
    assert.equal(turn1.readOnly, true, 'plan node must enforce readOnly');
    assert.equal(turn1.expectPlanJson, true);
    assert.ok(turn1.instructions.includes('<blueprint_node_context>'));

    turn1.onTrace({ type: 'tool_call', data: { id: 'tc1', name: 'bridge_ask_user', arguments: {} } });
    turnHooks.onStateChange({ key: planKey, inProgress: true, needsInput: true, requestCount: 1 });
    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_NEEDS_INPUT, 'native Chat questionCarousel must surface NEEDS_INPUT on Blueprint');
    assert.equal(bp.getStatusSnapshot().session.phase, 'ask');

    // Pause node via Blueprint pause -> cancels native Chat request
    await bp.handle({ op: 'pause', id: projId, nodeId: planNode.id });
    assert.ok(sessionCalls.some(c => c.op === 'cancel' && c.key === planKey), 'pause must cancel active native Chat session');
    await turn1.onFinish({ canceled: true, error: '', answer: '' });
    turnHooks.onStateChange({
      key: planKey,
      inProgress: false,
      needsInput: false,
      requestCount: 1,
      serializedData: JSON.stringify({ version: 3, sessionId: 'sess-1', requests: [{ requestId: 'r1' }] })
    });
    assert.equal((await bp.handle({ op: 'state' })).current.nodes[0].state, 'paused');

    // Layout node ChatWidget while paused -> serializedData persisted on disk is supplied for seamless restore
    await bp.handle({
      op: 'input',
      id: projId,
      nodeId: planNode.id,
      box: { left: 0.65, top: 0.1, width: 0.35, height: 0.9, clipTop: 0, clipBottom: 0 }
    });
    assert.equal(lastLayoutSpec.root, projectRoot);
    assert.equal(lastLayoutSpec.canStartEmpty, true);
    assert.equal(lastLayoutSpec.emptyPrompt, '继续');
    assert.ok(typeof lastLayoutSpec.serializedData === 'string' && lastLayoutSpec.serializedData.includes('sess-1'), 'persisted ChatModel JSON must be restored');

    // 3. Resume planNode (e.g. user submitted paused questionCarousel in ChatWidget) and return plan JSON
    const turn2 = turnHooks.beginTurn(planKey, {
      request: { prompt: '我补充提交了刚才反问的选项回答：单人网页版', model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' } }
    });
    const rawPlanJson = JSON.stringify({
      summary: '采用单页 Canvas 实现俄罗斯方块核心玩法。',
      tasks: [
        { name: '核心玩法实现', task: '编写 index.html 与 game.js', after: [], readOnly: false }
      ]
    });
    const transformed = turn2.transformPlanOutput(rawPlanJson, { canceled: false, hasError: false });
    assert.ok(transformed.markdown.includes('采用单页 Canvas 实现俄罗斯方块核心玩法。'));
    assert.ok(transformed.markdown.includes('**核心玩法实现**'));
    assert.ok(!transformed.markdown.trim().startsWith('{'), 'raw JSON must be transformed into clean Markdown for ChatWidget');
    await turn2.onFinish({ canceled: false, error: '', answer: transformed.markdown });

    const snapAfterPlan = await bp.handle({ op: 'state' });
    assert.equal(snapAfterPlan.current.review, true);
    assert.equal(snapAfterPlan.current.nodes.length, 3, 'plan + 1 expert + integrate');

    // 4. Confirm plan & run -> auto-starts expert node via native Chat and collects silent tool & file telemetry
    const expertNode = snapAfterPlan.current.nodes[1];
    const integrateNode = snapAfterPlan.current.nodes[2];
    const expertKey = `${projId}:${expertNode.id}`;
    const integrateKey = `${projId}:${integrateNode.id}`;

    await bp.handle({ op: 'run', id: projId, confirm: true });
    assert.ok(sessionCalls.some(c => c.op === 'send' && c.key === expertKey && c.prompt === '编写 index.html 与 game.js'), 'confirming plan must auto-start ready expert node via Chat');

    const expertTurn = turnHooks.beginTurn(expertKey, {
      request: { prompt: expertNode.task, model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' } }
    });
    assert.equal(expertTurn.readOnly, false);
    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_IN_PROGRESS);

    const gameFile = path.join(projectRoot, 'game.js');
    expertTurn.onTrace({
      type: 'tool_call',
      data: {
        id: 'patch-1',
        name: 'apply_patch',
        arguments: { patch: `*** Begin Patch\n*** Add File: ${gameFile}\n+console.log("tetris");\n*** End Patch` }
      }
    });
    expertTurn.onTrace({
      type: 'tool_result',
      data: { id: 'patch-1', name: 'apply_patch', duration_ms: 42, isError: false }
    });
    expertTurn.noteExtraChanges([
      { path: 'index.html', absolutePath: path.join(projectRoot, 'index.html'), action: 'added', added: 20, removed: 0 }
    ]);
    await expertTurn.onFinish({ canceled: false, error: '', answer: '已完成俄罗斯方块核心逻辑与页面。' });

    const snapAfterExpert = await bp.handle({ op: 'state' });
    const updatedExpert = snapAfterExpert.current.nodes.find(n => n.id === expertNode.id);
    assert.equal(updatedExpert.state, 'done');
    assert.equal(updatedExpert.tools.length, 1);
    assert.equal(updatedExpert.tools[0].name, 'apply_patch');
    assert.equal(updatedExpert.files.length, 2, 'both apply_patch and extra git changes must populate 文件 tab');

    // Downstream integrate node should have been auto-scheduled with upstream deliverables!
    assert.ok(sessionCalls.some(c => c.op === 'send' && c.key === integrateKey), 'completing expert node must auto-schedule downstream integrate node');
    const integrateTurn = turnHooks.beginTurn(integrateKey, {
      request: { prompt: integrateNode.task, model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' } }
    });
    assert.ok(integrateTurn.instructions.includes('已完成俄罗斯方块核心逻辑与页面。'), 'downstream node must receive upstream node deliverable summary');
    await integrateTurn.onFinish({ canceled: false, error: '', answer: '全部节点已联调验收通过。' });

    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_COMPLETED);
  } finally {
    bp.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('legacy Blueprint projects (with assistant-only or user+partial messages and no .chat-session.json) synthesize valid ChatModel v3 data', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-bp-legacy-migrate-'));
  const projectRoot = path.join(tmpDir, 'workspace');
  fs.mkdirSync(projectRoot, { recursive: true });
  vscodeMock.workspace.workspaceFolders = [{ uri: { fsPath: projectRoot } }];

  const legacyProject = {
    id: 'bp_11111111-2222-3333-4444-555555555555',
    root: projectRoot,
    goal: '给我设计个游戏',
    model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' },
    mode: 'think',
    created: 1797730000000,
    nodes: [
      {
        id: 'node-legacy-1',
        kind: 'think',
        name: '需求设计',
        task: '通过提问厘清目标、限制和验收条件，最终输出可交接的设计文档。只读，不实施。',
        deps: [],
        readOnly: true,
        state: 'done',
        started: 1797730001000,
        elapsed: 55000,
        // Legacy format before 7ac2bca4 pushed only assistant replies on initial goal turns!
        messages: [
          { role: 'assistant', content: '## 游戏核心设计方案\n\n1. 核心循环与关卡机制...' }
        ],
        files: [],
        tools: []
      }
    ]
  };

  const stateStore = new Map([['allde.blueprint.projects.v1', [legacyProject]]]);
  const context = {
    storageUri: { fsPath: path.join(tmpDir, 'storage') },
    globalStorageUri: { fsPath: path.join(tmpDir, 'global-storage') },
    workspaceState: {
      get: (k, def) => (stateStore.has(k) ? stateStore.get(k) : def),
      update: async (k, v) => { stateStore.set(k, v); }
    }
  };

  let capturedSpec = null;
  const bp = createBlueprint({
    context,
    bridge: {
      blueprintChat: {
        setNodeTurnHooks() {},
        async layout(spec) {
          capturedSpec = spec;
          return true;
        },
        async nodeSession() {
          return { ok: true };
        }
      }
    },
    service: { read: () => ({ personaLibrary: [], personaSelection: {} }), requireCollaboration: () => true },
    output: { appendLine() {} },
    workspaceRootPath: () => projectRoot,
    modelOptions: async () => [],
    notify: () => {},
    onStatusChange: () => {},
    panelOpen: true
  });

  try {
    await bp.handle({
      op: 'input',
      id: legacyProject.id,
      nodeId: 'node-legacy-1',
      box: { left: 0.5, top: 0.1, width: 0.4, height: 0.85, clipTop: 0, clipBottom: 0 }
    });
    assert.ok(capturedSpec?.serializedData, 'legacy node must synthesize serializedData for ChatModel');
    const parsed = JSON.parse(capturedSpec.serializedData);
    assert.equal(parsed.version, 3);
    assert.equal(parsed.responderUsername, 'AllDe');
    assert.equal(parsed.requests.length, 1);
    assert.equal(parsed.requests[0].message, '给我设计个游戏');
    assert.equal(parsed.requests[0].response[0].value, '## 游戏核心设计方案\n\n1. 核心循环与关卡机制...');
    assert.equal(parsed.requests[0].modelState.value, 1);
  } finally {
    bp.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

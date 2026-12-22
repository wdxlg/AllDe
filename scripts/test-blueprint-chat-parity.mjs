import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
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
  PROPOSE_NODES_TOOL_NAME,
  PASS_NOTE_TOOL_NAME,
  BLUEPRINT_STATUS_IN_PROGRESS,
  BLUEPRINT_STATUS_NEEDS_INPUT,
  BLUEPRINT_STATUS_COMPLETED
} = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/blueprint.mjs')).href);

test('static verification: Blueprint shares AllDeUnifiedCanvas with Collaboration, uses native ChatWidget, and injects propose_nodes/pass_note', () => {
  const html = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/workflows.html'), 'utf8');
  const bpJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  const mod2565 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2565.mjs'), 'utf8');
  const mod2372 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2372.mjs'), 'utf8');
  const mod2204 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2204.mjs'), 'utf8');
  const mod2212 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2212.mjs'), 'utf8');
  const mod0177 = fs.readFileSync(path.join(ROOT, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');

  // 1. Webview shares AllDeUnifiedCanvas with Collaboration and provides full-pane #bp-chat-slot without legacy clutter
  assert.ok(html.includes('id="bp-chat-slot"'), 'workflows.html must provide full-pane #bp-chat-slot for ChatWidget');
  assert.ok(html.includes('href="unified-canvas.css"') && html.includes('src="unified-canvas.js"'), 'workflows.html must share unified-canvas.css and unified-canvas.js with Collaboration');
  assert.ok(!html.includes('id="bp-send"'), 'legacy #bp-send button must be absent');
  assert.ok(!html.includes('id="bp-node-run"'), 'node detail #bp-node-run start button must be removed');
  assert.ok(!bpJs.includes("ui('node-run')"), 'blueprint.js must not bind removed #bp-node-run button');
  assert.ok(!mod2565.includes('visibility: visible !important'), 'module-2565 must not set visibility: visible !important on .interactive-list (leaks across hidden webview tabs)');
  assert.ok(mod2565.includes('isWebviewVisible') && mod2565.includes('syncHostVisibility'), 'module-2565 must hide Blueprint ChatWidget host when tab switches away');
  assert.ok(mod0177.includes('const parallelScope = { updateTicket: ticket, bpTurn, rawStream };'), 'module-0177 must pass rawStream in parallelScope so propose_nodes/pass_note never throw ReferenceError');
  assert.ok(bpJs.includes('onNodeMiddleClick') && bpJs.includes('blueprintOpenStandalone'), 'blueprint.js must open standalone conversation tabs on middle-click');
  const collabJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js'), 'utf8');
  const collabCss = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/collaboration-native.css'), 'utf8');
  const bpCss = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/blueprint.css'), 'utf8');
  const wfJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/workflows.js'), 'utf8');
  const autoWb = fs.readFileSync(path.join(ROOT, 'recovered/shared/automation-workbench.mjs'), 'utf8');
  const mod4041 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-4041.mjs'), 'utf8');
  const mod4152 = fs.readFileSync(path.join(ROOT, 'recovered/esm/018-sessions.desktop.main.js/module-4152.mjs'), 'utf8');
  const mod1116 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-1116.mjs'), 'utf8');
  const badgeMjs = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs'), 'utf8');
  assert.ok(collabJs.includes('teamOpenStandaloneChat') && !collabJs.includes('tc-standalone-nodes-btn') && !collabJs.includes('tc-standalone-resizer'), 'collaboration.js must reuse native .tc-head tabs without bespoke standalone split hacks');
  assert.ok(!collabCss.includes('.tc-standalone-resizer') && !collabCss.includes('.tc-standalone .tc-head { display: none'), 'collaboration-native.css must keep native 38px .tc-head in standalone mode and remove custom resizer');
  assert.ok(!collabCss.includes('var(--ci, none)') && !collabCss.includes('var(--nci, none)'), 'collaboration-native.css must never use mask: none fallback (renders solid square)');
  assert.ok(!bpCss.includes('body.bp-standalone-project .bp-bar > .wk-tabs-inline') && wfJs.includes('isStandaloneBpProject'), 'standalone Blueprint project pages must keep Process Replay tab scoped to the current blueprint');
  assert.ok(bpCss.includes('.bp-resizer:hover:not(.is-dragging)::after') && bpCss.includes('.bp-resizer.is-dragging::after'), 'blueprint.css .bp-resizer must use 1px --ad-line-hover on hover and accent only while dragging');
  assert.ok(html.includes('.codicon-extensions:before{content:"\\eae6"}') && html.includes('.codicon-loading:before{content:"\\eb19"}'), 'workflows.html must define all used codicon glyphs');
  assert.ok(mod4041.includes('(?:\\.[a-zA-Z0-9_.-]+)?)$/.test(alldeViewType)') && mod4152.includes('(?:\\.[a-zA-Z0-9_.-]+)?)$/.test(alldeViewType)'), 'both workbench and sessions webview hosts must whitelist standalone sub-viewTypes for _alldeUiStyles and Fluent tooltips');
  assert.ok(mod1116.includes('isSurfaceStatusViewType') && badgeMjs.includes('allde.workbench.syncSurfaceStatus') && badgeMjs.includes('__ocSurfaceStateColor'), 'WebviewInput and taskbar badge engine must share 4-color Chat status across main and standalone Blueprint & Collaboration tabs');
  assert.ok(autoWb.includes('standaloneCollabPanels') && autoWb.includes('resolveCollabConvTitle') && autoWb.includes('buildCollabConvStatesForTeam') && autoWb.includes('allde.collaboration.conv.'), 'automation-workbench.mjs must host per-tab standalone collaboration panels with 4-color conversation status');
  assert.ok(!html.includes('id="bp-interact"'), 'custom webview #bp-interact card must be absent');
  assert.ok(!html.includes('id="bp-queue"'), 'custom webview #bp-queue bar must be absent');
  assert.ok(!html.includes('id="bp-watch"') && !html.includes('id="bp-watch-node"'), 'clutter replay buttons must be absent');
  assert.ok(!html.includes('id="bp-back-canvas"'), 'redundant 返回蓝图 button must be absent from replay header');
  assert.ok(!html.includes('执行节点') && !html.includes('暂停节点'), 'legacy 执行节点 / 暂停节点 buttons must be absent');
  assert.ok(!bpJs.includes('执行节点') && !bpJs.includes('暂停节点'), 'blueprint.js must not reference 执行节点 / 暂停节点');
  assert.ok(!bpJs.includes('function chatHistory('), 'blueprint.js must not render custom fake chat bubbles');
  assert.ok(bpJs.includes('UC.createGraphStage(') && bpJs.includes('keepSelectedOnClick: true'), 'blueprint.js must mount shared AllDeUnifiedCanvas stage');
  assert.ok(bpJs.includes("const slot = ui(home ? 'goal-slot' : 'chat-slot');"), 'blueprint.js must mount ChatWidget into full #bp-chat-slot');
  assert.ok(bpJs.includes("inspect(nodeId, selected ? tab : 'chat')"), 'single-clicking a .tc-node must immediately open its Chat');

  // 2. Workbench mounts full ChatWidget and preserves serializedData on switchVersion reset
  assert.ok(mod2565.includes('setListVisible(isNode)'), 'module-2565 must show ChatWidget listContainer when slot === "node"');
  assert.ok(mod2565.includes('.allde-blueprint-input[data-slot="node"] .interactive-session > .interactive-list'), 'module-2565 must force .interactive-list visible in node slot even when empty');
  assert.ok(mod2565.includes('margin: auto 10px 0 !important'), 'module-2565 must dock .interactive-input-part at bottom in node slot');
  assert.ok(mod2565.includes('CommandsRegistry.registerCommand("allde.chat.blueprintNodeSession"'), 'module-2565 must register blueprintNodeSession command');
  assert.ok(mod2565.includes('serializedData: spec.serializedData'), 'module-2565 reset must forward spec.serializedData for version switching');
  assert.ok(!mod2565.includes('ensureBlueprintNodeSession(accessor'), 'ensureBlueprintNodeSession must NEVER receive a transient ServicesAccessor across async or cached editor calls');
  assert.ok(mod2565.includes('ensureBlueprintNodeSession(nodeServices'), 'ensureBlueprintNodeSession must use pre-resolved nodeServices');
  assert.ok(mod2565.includes('function buildBlueprintSlotClipPath(') && mod2565.includes('function findBlueprintWebview('), 'module-2565 must keep Blueprint ChatWidget visible across overlays and tab switches');
  assert.ok(mod2565.includes('scope.createKey("alldeInBlueprintChat", true)'), 'module-2565 must mark Blueprint ChatWidget context so forkToBlueprint hides inside Blueprint');
  assert.ok(mod2212.includes('workbench.action.chat.allde.forkToBlueprint') && mod2212.includes('allde.blueprint.forkFromChat'), 'module-2212 must contribute Main Chat -> Blueprint fork action');
  assert.ok(!mod2565.includes('host.style.visibility = "hidden"'), 'module-2565 must not hide host via visibility:hidden waiting for async bind');

  // 3. Process suppression, native customTools registration, and outer result declaration in handleTurn
  assert.ok(mod0177.includes('const ocDutySubLeases = [];\n    let result;\n    try {'), 'module-0177 must declare let result outside outer try{} so catch(error2) never throws ReferenceError: result is not defined');
  assert.ok(mod2372.includes('isBlueprintSession(sessionResource)'), 'ChatListItemRenderer must detect Blueprint sessions');
  assert.ok(mod2372.includes('content2.kind === "thinking"') && mod2372.includes('content2.kind === "progressTask"'), 'ChatListItemRenderer must suppress thinking and progressTask in Blueprint');
  assert.ok(mod2204.includes('_ocTemporaryState?.blueprint'), 'ChatInputPart must suppress todo list widget in Blueprint');
  assert.ok(mod0177.includes('bpHiddenStepTools = bpTurn ? new Set(["set_todos", "update_plan", "report_progress", "progress_widget", "allde_update_goal"])'), 'handleTurn must strip step/task tools in Blueprint node turns');
  assert.ok(mod0177.includes('bpTurn?.customTools?.length'), 'module-0177 must register Blueprint native customTools (propose_nodes & pass_note)');
});

test('E2E: Blueprint 2.0 propose_nodes, .blueprint/ file system, pass_note wakeup & auto-reply, parallel execution, move, and versions', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-bp-v2-e2e-'));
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
          return exportedSessions.get(spec.key) || JSON.stringify({
            version: 3,
            sessionId: 'sess-' + spec.key,
            requests: [{ requestId: 'r1', message: 'hi', response: [{ value: 'ok' }] }]
          });
        }
        return { ok: true, resource: `vscode-chat-session://local/${encodeURIComponent(spec.key)}` };
      }
    }
  };

  const service = {
    read: () => ({ personaLibrary: [], personaSelection: {} }),
    requireCollaboration: () => true
  };

  const bp = createBlueprint({
    context,
    bridge,
    service,
    output: { appendLine: () => {} },
    workspaceRootPath: () => projectRoot,
    modelOptions: async () => [{ vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' }],
    notify: () => {},
    onStatusChange: () => {},
    panelOpen: true
  });

  try {
    // 1. Mount home goal composer and create a Plan blueprint (N0)
    await bp.handle({
      op: 'input',
      id: '',
      mode: 'plan',
      box: { left: 0.2, top: 0.3, width: 0.6, height: 0.2, clipTop: 0, clipBottom: 0 }
    });
    assert.equal(typeof latestGoalSubmit, 'function');

    await latestGoalSubmit({
      root: projectRoot,
      prompt: '构建一个带后端 API 的待办看板应用',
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
    const n0 = snap1.current.nodes[0];
    assert.equal(n0.number, 'N0', 'first node must be numbered N0');
    assert.equal(n0.readOnly, true);
    assert.equal(n0.name, '帮我分工');
    const n0Key = `${projId}:${n0.id}`;

    // Verify .blueprint/分工表.md and .blueprint/节点/N0.md were generated on disk
    assert.ok(fs.existsSync(path.join(projectRoot, '.blueprint', '分工表.md')), '.blueprint/分工表.md must exist');
    assert.ok(fs.existsSync(path.join(projectRoot, '.blueprint', '节点', 'N0.md')), '.blueprint/节点/N0.md must exist');

    // 2. Start N0 turn -> verify live streaming (expectPlanJson === false) & customTools (propose_nodes, pass_note)
    const turn1 = turnHooks.beginTurn(n0Key, {
      request: { prompt: '构建一个带后端 API 的待办看板应用', model: { vendor: 'allde', id: 'deepseek-v4', name: 'DeepSeek V4' } }
    });
    assert.equal(turn1.readOnly, true);
    assert.equal(turn1.expectPlanJson, false, 'Blueprint 2.0 streams replies live instead of blocking output');
    const toolNames = turn1.customTools.map(t => t.definition.name);
    assert.deepEqual(toolNames, [PROPOSE_NODES_TOOL_NAME, PASS_NOTE_TOOL_NAME]);

    // Simulate questionCarousel -> surfaces NEEDS_INPUT and adds to Inbox
    turn1.onTrace({ type: 'tool_call', data: { id: 'tc1', name: 'bridge_ask_user', arguments: {} } });
    turnHooks.onStateChange({ key: n0Key, inProgress: true, needsInput: true, requestCount: 1 });
    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_NEEDS_INPUT);
    assert.ok((await bp.handle({ op: 'state' })).pending.some(i => i.channel === n0.id));

    // N0 calls propose_nodes tool with common LLM quirks (new node with node:"N1", sibling after:"N1", array after:["N0"], title/prompt aliases)
    const proposeTool = turn1.customTools.find(t => t.definition.name === PROPOSE_NODES_TOOL_NAME);
    const propStreamChunks = [];
    const propRes = await proposeTool.execute({
      summary: '拆分为 N1 后端接口与 N2 前端看板两个节点并行协同。',
      nodes: [
        { key: 'api', node: 'N1', title: '后端接口', prompt: '在 server.js 实现 CRUD 接口', after: ['N0'] },
        { key: 'ui', name: '前端看板', description: '实现看板前端页面', brief: '在 app.js 对接 /api/todos', after: 'N0 · 帮我分工' }
      ]
    }, { stream: { markdown: chunk => propStreamChunks.push(chunk) } });
    assert.equal(propRes.isError, false);
    assert.ok(propRes.text.includes('N1') && propRes.text.includes('N2'));
    assert.ok(propStreamChunks.join('').includes('已向画布提交节点方案'));

    await turn1.onFinish({ canceled: false, error: '', answer: '我已将 N1、N2 分工方案摆在左侧画布，请确认。' });

    const snapProp = await bp.handle({ op: 'state' });
    assert.equal(snapProp.current.proposals.length, 1, 'pending gray proposal must be stored on project');
    assert.equal(snapProp.current.proposals[0].nodes.length, 2);
    assert.equal(snapProp.current.proposals[0].fromNodeId, n0.id);

    // 3. Confirm proposal & auto-start -> creates N1 & N2 WITHOUT forced integrate bloat and launches BOTH in parallel!
    await bp.handle({ op: 'proposalConfirm', id: projId, proposalId: snapProp.current.proposals[0].id, autoStart: true });
    const snapConfirmed = await bp.handle({ op: 'state' });
    assert.equal(snapConfirmed.current.proposals.length, 0);
    assert.equal(snapConfirmed.current.nodes.length, 3, 'must contain N0, N1, N2 only (no forced integrate bloat)');
    const [, n1, n2] = snapConfirmed.current.nodes;
    assert.equal(n1.number, 'N1');
    assert.equal(n2.number, 'N2');
    assert.equal(n1.parent, n0.id);
    assert.equal(n2.parent, n0.id);

    const n1Key = `${projId}:${n1.id}`;
    const n2Key = `${projId}:${n2.id}`;
    assert.ok(sessionCalls.some(c => c.op === 'send' && c.key === n1Key), 'N1 must auto-start');
    assert.ok(sessionCalls.some(c => c.op === 'send' && c.key === n2Key), 'N2 must auto-start in parallel without global lock');

    // 4. Test pass_note between N2 -> N1 while N1 is busy, plus automatic 【纸条回话】 back to N2!
    const n1Turn1 = turnHooks.beginTurn(n1Key, {
      request: { prompt: n1.brief, model: { vendor: 'allde', id: 'deepseek-v4' } }
    });
    const n2Turn1 = turnHooks.beginTurn(n2Key, {
      request: { prompt: n2.brief, model: { vendor: 'allde', id: 'deepseek-v4' } }
    });
    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_IN_PROGRESS);

    // N2 sends a note to N1 (which is currently running!) asking about response schema with reply: true
    const n2PassNote = n2Turn1.customTools.find(t => t.definition.name === PASS_NOTE_TOOL_NAME);
    const noteRes = await n2PassNote.execute({
      to: 'N1',
      text: '请问 GET /api/todos 返回数组还是 { items: [] }？',
      reply: true
    }, {});
    assert.equal(noteRes.isError, false);
    assert.ok(noteRes.text.includes('队列'), 'note to running node must queue cleanly');
    await n2Turn1.onFinish({ canceled: false, error: '', answer: '已给 N1 递纸条确认接口格式，等待回话。' });

    // Now N1 finishes its initial turn -> queued note from N2 must immediately dispatch to N1!
    const sendCountBeforeN1Finish = sessionCalls.filter(c => c.op === 'send' && c.key === n1Key).length;
    const serverFile = path.join(projectRoot, 'server.js');
    n1Turn1.onTrace({
      type: 'tool_call',
      data: { id: 'p1', name: 'apply_patch', arguments: { patch: `*** Begin Patch\n*** Add File: ${serverFile}\n+export const ok = 1;\n*** End Patch` } }
    });
    n1Turn1.onTrace({ type: 'tool_result', data: { id: 'p1', name: 'apply_patch', duration_ms: 15, isError: false } });
    await n1Turn1.onFinish({ canceled: false, error: '', answer: '已完成 server.js 基础结构。' });

    const noteSendToN1 = sessionCalls.filter(c => c.op === 'send' && c.key === n1Key).at(-1);
    assert.equal(sessionCalls.filter(c => c.op === 'send' && c.key === n1Key).length, sendCountBeforeN1Finish + 1, 'queued note must auto-dispatch to N1 upon turn completion');
    assert.ok(noteSendToN1.prompt.includes('【纸条】') && noteSendToN1.prompt.includes('N2「前端看板」递来一张纸条'));
    assert.ok(noteSendToN1.prompt.includes('【纸条要回】'));
    assert.equal(noteSendToN1.peerMeta.replyToNodeId, n2.id);

    // N1 runs the note turn and answers -> must automatically deliver 【纸条回话】 back to wake N2!
    const sendCountBeforeReply = sessionCalls.filter(c => c.op === 'send' && c.key === n2Key).length;
    const n1NoteTurn = turnHooks.beginTurn(n1Key, {
      request: { prompt: noteSendToN1.prompt, model: { vendor: 'allde', id: 'deepseek-v4' } }
    });
    await n1NoteTurn.onFinish({ canceled: false, error: '', answer: '返回结构统一为 { items: Todo[], total: number }。' });

    const replySendToN2 = sessionCalls.filter(c => c.op === 'send' && c.key === n2Key).at(-1);
    assert.equal(sessionCalls.filter(c => c.op === 'send' && c.key === n2Key).length, sendCountBeforeReply + 1, 'reply: true must automatically wake sender N2 with 【纸条回话】');
    assert.ok(replySendToN2.prompt.includes('【纸条回话】') && replySendToN2.prompt.includes('{ items: Todo[], total: number }'));

    // Finish N2's woken turn
    const n2ReplyTurn = turnHooks.beginTurn(n2Key, {
      request: { prompt: replySendToN2.prompt, model: { vendor: 'allde', id: 'deepseek-v4' } }
    });
    await n2ReplyTurn.onFinish({ canceled: false, error: '', answer: '已按 { items, total } 完成前端看板联调。' });
    const doneSnap = bp.getStatusSnapshot();
    assert.equal(doneSnap.session.status, BLUEPRINT_STATUS_COMPLETED);
    assert.ok(doneSnap.sessions.some(s => s.resource === `allde-blueprint://project/${projId}` && s.status === BLUEPRINT_STATUS_COMPLETED), 'project surface session must report COMPLETED');
    assert.ok(doneSnap.sessions.some(s => s.resource === `allde-blueprint://node/${projId}/${n2.id}` && s.status === BLUEPRINT_STATUS_COMPLETED), 'node surface session must report COMPLETED for standalone node tabs');
    assert.equal((await bp.handle({ op: 'state' })).recent.find(r => r.id === projId)?.stateColor, 'green', 'unread completed blueprint must show green in switcher');
    bp.markSeen([{ resource: `allde-blueprint://project/${projId}`, lastRequestId: doneSnap.session.lastRequestId }]);
    assert.equal((await bp.handle({ op: 'state' })).recent.find(r => r.id === projId)?.stateColor, '', 'viewing completed blueprint must clear green unread state');

    // 5. Test tree move (reparent N2 under N1), mark, and version archive/switch!
    let snapMoved = await bp.handle({ op: 'move', id: projId, nodeId: n2.id, parent: n1.id, order: 0 });
    assert.equal(snapMoved.current.nodes.find(x => x.id === n2.id).parent, n1.id);
    // Next turn on N2 must receive 【结构变了】
    const n2StructTurn = turnHooks.beginTurn(n2Key, { request: { prompt: '检查一下' } });
    assert.ok(n2StructTurn.instructions.includes('【结构变了】'), 'reparenting tree must notify existing node with 【结构变了】');
    await n2StructTurn.onFinish({ canceled: false, error: '', answer: '结构已确认。' });

    // Export as SKILL.md
    const expSkill = await bp.handle({ op: 'exportSkill', id: projId, name: 'todo-kanban-bp' });
    assert.ok(expSkill.exportedSkill?.file && fs.existsSync(expSkill.exportedSkill.file));

    // Reset N1 -> archives v1 and increments currentVersion to 2, then switchVersion back to v1!
    let snapReset = await bp.handle({ op: 'reset', id: projId, nodeId: n1.id });
    const resetN1 = snapReset.current.nodes.find(x => x.id === n1.id);
    assert.equal(resetN1.currentVersion, 2);
    assert.equal(resetN1.versions.length, 1);
    assert.equal(resetN1.messages.length, 0);

    let snapSwitchedVer = await bp.handle({ op: 'switchVersion', id: projId, nodeId: n1.id, version: 1 });
    const restoredN1 = snapSwitchedVer.current.nodes.find(x => x.id === n1.id);
    assert.equal(restoredN1.currentVersion, 1);
    assert.ok(restoredN1.messages.length > 0, 'switching back to v1 must restore historical messages and ChatModel session');

    // Verify workspace root freedom: switching VS Code workspaceFolders to another folder does NOT lock out p.root!
    const otherWs = path.join(tmpDir, 'other-ws');
    fs.mkdirSync(otherWs, { recursive: true });
    vscodeMock.workspace.workspaceFolders = [{ uri: { fsPath: otherWs } }];
    const snapOtherWs = await bp.handle({ op: 'state' });
    assert.equal(snapOtherWs.rootAvailable, true, 'Blueprint bound folder must remain accessible even when IDE switches workspace');
  } finally {
    bp.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('legacy Blueprint projects (with assistant-only or user+partial messages and no .chat-session.json) synthesize valid ChatModel v3 data and migrate to N# numbers', async () => {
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
    const snap = await bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes[0].number, 'N0', 'legacy node must automatically receive N0 number');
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

test('UI VM interaction: single-clicking or double-clicking any .tc-node on shared AllDeUnifiedCanvas immediately opens right-hand ChatWidget workspace', async () => {
  class MockElem {
    constructor(tag, id = '') {
      this.tagName = tag.toUpperCase();
      this.id = id;
      this.className = '';
      this.textContent = '';
      this.hidden = false;
      this.open = false;
      this.disabled = false;
      this.checked = false;
      this.value = '';
      this.dataset = {};
      this.attrs = {};
      this.children = [];
      this.parentElement = null;
      this.listeners = {};
      this.onclick = null;
      this.oninput = null;
      this.onsubmit = null;
      this.onchange = null;
      this.onkeydown = null;
      this.style = {
        transform: '',
        left: '',
        top: '',
        setProperty: (k, v) => { this.style[k] = v; },
        removeProperty: (k) => { delete this.style[k]; }
      };
      this.classList = {
        add: (...cls) => {
          const set = new Set(this.className.split(/\s+/).filter(Boolean));
          for (const c of cls) set.add(c);
          this.className = [...set].join(' ');
        },
        remove: (...cls) => {
          const rm = new Set(cls);
          this.className = this.className.split(/\s+/).filter(c => c && !rm.has(c)).join(' ');
        },
        contains: (c) => this.className.split(/\s+/).includes(c),
        toggle: (c, force) => {
          const has = this.className.split(/\s+/).includes(c);
          const next = force === undefined ? !has : Boolean(force);
          if (next) this.classList.add(c); else this.classList.remove(c);
          return next;
        }
      };
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'class') this.className = String(v);
    }
    getAttribute(k) { return this.attrs[k]; }
    removeAttribute(k) { delete this.attrs[k]; }
    append(...kids) {
      for (const k of kids) {
        if (k == null) continue;
        const node = typeof k === 'string' ? { textContent: k } : k;
        if (Array.isArray(node.__fragKids)) {
          this.append(...node.__fragKids);
        } else {
          node.parentElement = this;
          this.children.push(node);
        }
      }
    }
    replaceChildren(...kids) {
      this.children = [];
      this.append(...kids);
    }
    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.children.indexOf(this);
        if (idx >= 0) this.parentElement.children.splice(idx, 1);
      }
    }
    setPointerCapture() {}
    releasePointerCapture() {}
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) {
      if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter(f => f !== fn);
    }
    dispatch(type, ev = {}) {
      const e = {
        type,
        button: 0,
        pointerId: 1,
        clientX: 120,
        clientY: 80,
        target: ev.target || this,
        stopPropagation() {},
        preventDefault() {},
        ...ev
      };
      for (const fn of [...(this.listeners[type] || [])]) fn(e);
      if (type === 'click' && typeof this.onclick === 'function') this.onclick(e);
    }
    matchesSelectorSingle(sel) {
      const s = sel.trim();
      if (!s) return false;
      if (s === 'button') return this.tagName === 'BUTTON';
      const dataMatch = s.match(/^\[data-([a-z-]+)="([^"]+)"\]$/i);
      if (dataMatch) return (this.attrs[`data-${dataMatch[1]}`] || this.dataset[dataMatch[1]]) === dataMatch[2];
      if (s.startsWith('.')) {
        const req = s.split('.').filter(Boolean);
        const cur = new Set(this.className.split(/\s+/).filter(Boolean));
        return req.every(c => cur.has(c));
      }
      return false;
    }
    matches(sel) {
      return String(sel || '').split(',').some(part => this.matchesSelectorSingle(part));
    }
    closest(sel) {
      if (this.matches(sel)) return this;
      return this.parentElement?.closest ? this.parentElement.closest(sel) : null;
    }
    focus() {}
    select() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    showPopover() {}
    hidePopover() {}
    getTotalLength() { return 100; }
    getPointAtLength() { return { x: 50, y: 50 }; }
    getBoundingClientRect() { return { left: 100, top: 60, right: 520, bottom: 660, width: 420, height: 600 }; }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) if (c?.findAll) c.findAll(pred, out);
      return out;
    }
    querySelectorAll(sel) {
      if (sel === '[data-tab]') return this.findAll(el => el.dataset && el.dataset.tab);
      if (sel === 'button') return this.findAll(el => el.tagName === 'BUTTON');
      return this.findAll(el => el.matches?.(sel));
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  const byId = new Map();
  const ensureId = (id, tag = 'div') => {
    if (!byId.has(id)) byId.set(id, new MockElem(tag, id));
    return byId.get(id);
  };
  for (const id of [
    'bp-app', 'bp-home', 'bp-project', 'bp-pane', 'bp-canvas', 'bp-resizer', 'bp-detail',
    'bp-name', 'bp-node-run', 'bp-edit', 'bp-reset', 'bp-close',
    'bp-chat-tab', 'bp-files-tab', 'bp-file-count',
    'bp-chat-slot', 'bp-log', 'bp-goal-slot',
    'bp-create', 'bp-modes', 'bp-back', 'bp-home-blank',
    'bp-actions', 'bp-recent', 'bp-recent-label', 'bp-new', 'bp-work-chip',
    'bp-alert', 'bp-proj-tools', 'bp-title', 'bp-info', 'bp-prop-reject',
    'bp-add', 'bp-save-skill', 'bp-stop-all', 'bp-run', 'bp-hint',
    'bp-dialog', 'bp-heading', 'bp-desc', 'bp-fields', 'bp-role-label', 'bp-role',
    'bp-task-wrap', 'bp-task', 'bp-member-wrap', 'bp-member', 'bp-switches-wrap', 'bp-inherit-wrap', 'bp-inherit', 'bp-ro',
    'bp-form', 'bp-dialog-close', 'bp-dismiss', 'bp-ok',
    'bp-switcher', 'bp-switch-q', 'bp-switch-list', 'bp-pop-new', 'bp-pop-blank', 'bp-pop-folder',
    'bp-ver-pop', 'bp-ver-title', 'bp-ver-list', 'bp-ver-reset'
  ]) {
    ensureId(id, 'div');
  }
  ensureId('bp-ro').parentElement = new MockElem('label');
  byId.get('bp-detail').hidden = true;
  for (const t of ['chat', 'files']) {
    const tabBtn = byId.get(`bp-${t}-tab`);
    tabBtn.dataset.tab = t;
    byId.get('bp-detail').append(tabBtn);
  }

  const rpcCalls = [];
  const sampleBoard = {
    revision: 1,
    root: '/workspace/demo',
    rootAvailable: true,
    storageError: '',
    pending: [],
    collabMembers: [{ id: 'm_arch', name: '系统架构师', roleName: '架构设计' }],
    recent: [{ id: 'bp_1', title: '测试蓝图', goal: '测试蓝图', root: '/workspace/demo', nodeCount: 2 }],
    current: {
      id: 'bp_1',
      title: '测试蓝图',
      goal: '测试蓝图',
      root: '/workspace/demo',
      workItemId: 'w_1',
      workItemNumber: 12,
      nextSeq: 3,
      model: { vendor: 'allde', id: 'gpt-main', name: 'GPT Main' },
      collapsed: [],
      positions: {},
      groups: [],
      proposals: [
        {
          id: 'F1',
          fromNodeId: 'id_n0',
          fromNumber: 'N0',
          summary: '建议增加联调节点',
          nodes: [{ key: 'e2e', number: 'N2', name: '端到端联调', task: '验证全链路', afterNumber: 'N1', readOnly: false }]
        }
      ],
      nodes: [
        { id: 'id_n0', number: 'N0', name: '规划分工', task: '规划结构', readOnly: true, parent: null, order: 0, deps: [], state: 'done', files: [], tools: [], notes: [], versions: [] },
        { id: 'id_n1', number: 'N1', name: '核心实现', task: '编写核心代码', collabMemberId: 'm_arch', collabMemberName: '系统架构师', parent: 'id_n0', order: 0, deps: ['id_n0'], state: 'ready', files: [], tools: [], notes: [], versions: [] }
      ]
    }
  };

  const winListeners = {};
  const sandbox = {
    window: null,
    innerWidth: 1280,
    innerHeight: 800,
    Option: class {
      constructor(text, value) { this.text = text; this.value = value; }
    },
    CSS: { escape: s => String(s) },
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (fn) => setTimeout(fn, 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    addEventListener: (t, fn) => { (winListeners[t] ||= []).push(fn); },
    removeEventListener: (t, fn) => {
      if (winListeners[t]) winListeners[t] = winListeners[t].filter(f => f !== fn);
    },
    document: {
      hidden: false,
      body: new MockElem('body'),
      fonts: { ready: Promise.resolve(), addEventListener() {} },
      getElementById: id => ensureId(id),
      querySelector: () => null,
      querySelectorAll: sel => {
        if (String(sel).includes('dialog[open]') && byId.get('bp-dialog').open) return [byId.get('bp-dialog')];
        return [];
      },
      createElement: tag => new MockElem(tag),
      createElementNS: (_ns, tag) => new MockElem(tag),
      createTextNode: t => ({ textContent: String(t) }),
      createDocumentFragment: () => {
        const f = { __fragKids: [], append(...k) { this.__fragKids.push(...k); } };
        return f;
      },
      addEventListener() {}
    }
  };
  sandbox.window = sandbox;

  const ucSrc = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/unified-canvas.js'), 'utf8');
  const bpSrc = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  vm.runInNewContext(ucSrc, sandbox, { filename: 'unified-canvas.js' });
  vm.runInNewContext(bpSrc, sandbox, { filename: 'blueprint.js' });

  const mounted = sandbox.window.mountBlueprint({
    $: id => ensureId(id),
    el: (tag, cls, txt) => {
      const node = new MockElem(tag);
      if (cls) node.className = cls;
      if (txt !== undefined && txt !== null) node.textContent = String(txt);
      return node;
    },
    svg: (tag, attrs) => {
      const node = new MockElem(tag);
      for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
      return node;
    },
    icon: nm => new MockElem('span', 'ic_' + nm),
    call: async (action, input) => {
      rpcCalls.push({ action, input });
      if (action === 'blueprint' && input?.op === 'input') return true;
      return sampleBoard;
    },
    openBlueprint: async () => sampleBoard,
    toast: () => {},
    openFile: () => {},
    dur: () => '10ms',
    showCanvas: () => {},
    selectTab: () => {},
    taskProgress: () => ({ box: new MockElem('div') }),
    onProjectChange: () => {},
    showReplay: () => {},
    canvasViews: {},
    persist: () => {}
  });

  await new Promise(r => setTimeout(r, 25));

  // Verify shared AllDeUnifiedCanvas rendered 3 .tc-node SVG cards (N0, N1, and pending proposal propnode_N2)
  const canvasEl = byId.get('bp-canvas');
  const renderedNodes = canvasEl.findAll(el => el.tagName === 'G' && /\btc-node\b/.test(el.className));
  assert.equal(renderedNodes.length, 3, 'AllDeUnifiedCanvas must render N0, N1, and pending proposal node N2');
  assert.ok(renderedNodes.every(el => /\bcompact\b/.test(el.className)), 'All Blueprint canvas nodes must render in slim compact mode');
  const chipsOverlay = canvasEl.findAll(el => /\bcv-chips\b/.test(el.className))[0];
  assert.equal(chipsOverlay?.hidden, true, 'Filter chips overlay must stay hidden on small (<6 node) Blueprint canvases');
  const minimapOverlay = canvasEl.findAll(el => /\btc-minimap\b/.test(el.className))[0];
  assert.equal(minimapOverlay?.hidden, true, 'Minimap overlay must stay hidden on small (<6 node) Blueprint canvases');
  assert.equal(renderedNodes.filter(el => /\bpending\b/.test(el.className)).length, 1, 'N2 must render as .tc-node.pending dashed card');
  assert.equal(canvasEl.findAll(el => el.tagName === 'PATH' && /\btc-edge\b/.test(el.className) && /\bpending\b/.test(el.className)).length, 1, 'proposal edge must render as .tc-edge.pending');
  assert.equal(byId.get('bp-alert').hidden, false, 'Inbox alert button must be visible when items exist');
  assert.equal(byId.get('bp-prop-reject').hidden, false, 'Proposal reject button must be visible');
  assert.equal(byId.get('bp-run').textContent, '确认分工并执行');
  assert.equal(byId.get('bp-detail').hidden, true, 'Initially no node is selected');

  // 1st click on N1 .tc-node -> must immediately open right-hand ChatWidget workspace!
  const n1Card = renderedNodes.find(c => c.attrs['data-id'] === 'id_n1');
  assert.ok(n1Card, 'N1 .tc-node must exist');
  n1Card.dispatch('pointerdown', { button: 0, clientX: 200, clientY: 200 });
  n1Card.dispatch('pointerup', { button: 0, clientX: 200, clientY: 200 });

  await new Promise(r => setTimeout(r, 20));
  assert.equal(byId.get('bp-detail').hidden, false, 'Single-clicking N1 must immediately open #bp-detail');
  assert.equal(byId.get('bp-name').textContent, 'N1 · 核心实现');
  assert.equal(byId.get('bp-name').dataset.state, 'ready');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'openChat' && c.input?.nodeId === 'id_n1'), 'must ensure node Chat session on click');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'input' && c.input?.nodeId === 'id_n1'), 'must mount native ChatWidget onto #bp-chat-slot');

  // 2nd click within 450ms on re-rendered N1 .tc-node (double-click!) -> must NOT deselect N1 and must focus ChatWidget!
  const n1CardAfterDraw = canvasEl.findAll(el => el.tagName === 'G' && el.attrs['data-id'] === 'id_n1')[0];
  assert.ok(n1CardAfterDraw && /\bselected\b/.test(n1CardAfterDraw.className), 'N1 must stay selected after draw()');
  rpcCalls.length = 0;
  n1CardAfterDraw.dispatch('pointerdown', { button: 0, clientX: 200, clientY: 200 });
  n1CardAfterDraw.dispatch('pointerup', { button: 0, clientX: 200, clientY: 200 });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(byId.get('bp-detail').hidden, false, 'Double-clicking N1 must keep #bp-detail open (never toggle off)');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'input' && c.input?.nodeId === 'id_n1' && c.input?.focus === true), 'Double-clicking N1 must focus native ChatWidget');

  // Click Inbox alert button -> single inbox item jumps straight to N0 Chat!
  byId.get('bp-alert').dispatch('click');
  await new Promise(r => setTimeout(r, 20));
  assert.equal(byId.get('bp-name').textContent, 'N0 · 规划分工', 'Clicking Inbox must jump straight to N0 Chat');
  assert.equal(byId.get('bp-name').dataset.state, 'review');

  // Switch to + 新建蓝图 (#bp-home) and then receive a newly created 1-node Blueprint -> must atomically hide #bp-home and mount #bp-chat-slot on N0!
  rpcCalls.length = 0;
  byId.get('bp-new').dispatch('click');
  assert.equal(byId.get('bp-home').hidden, false, 'Clicking + 新建蓝图 must show #bp-home');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'input' && !c.input?.nodeId), 'must immediately switch slot to #bp-goal-slot');

  rpcCalls.length = 0;
  mounted.receive({
    revision: 2,
    root: '/workspace/demo',
    rootAvailable: true,
    storageError: '',
    pending: [],
    recent: [{ id: 'bp_2', title: '给我设计个邮箱', goal: '给我设计个邮箱', root: '/workspace/demo', nodeCount: 1 }],
    current: {
      id: 'bp_2',
      title: '给我设计个邮箱',
      goal: '给我设计个邮箱',
      root: '/workspace/demo',
      nextSeq: 1,
      model: { vendor: 'allde', id: 'deepseek-v4.1-flash', name: 'WorkBuddy: gx/deepseek-v4.1-flash' },
      collapsed: [],
      positions: {},
      groups: [],
      peers: [],
      ports: null,
      proposals: [],
      inbox: [],
      nodes: [
        { id: 'id_new_n0', number: 'N0', kind: 'think', type: 'expert', master: 'think', name: '想清楚', task: '围绕目标厘清核心问题', parent: null, order: 0, deps: [], state: 'running', files: [], tools: [], notes: [], versions: [] }
      ]
    }
  });
  await new Promise(r => setTimeout(r, 20));
  assert.equal(byId.get('bp-home').hidden, true, 'Receiving newly created blueprint must hide #bp-home');
  assert.equal(byId.get('bp-detail').hidden, false, 'Receiving newly created blueprint must immediately open #bp-detail for N0');
  assert.equal(byId.get('bp-name').textContent, 'N0 · 想清楚');
  assert.equal(byId.get('bp-name').dataset.state, 'running');
  const inputCallsAfterCreate = rpcCalls.filter(c => c.action === 'blueprint' && c.input?.op === 'input');
  assert.ok(inputCallsAfterCreate.length >= 1 && inputCallsAfterCreate.every(c => c.input?.nodeId === 'id_new_n0'), 'All input layout calls after creating bp_2 must bind directly to N0 without empty/goal flicker');

  // Opening #bp-dialog (编辑分工 on completed N0) must NOT hide or clear #bp-chat-slot (must keep box present with modalBlocked & cutouts)!
  mounted.receive({
    revision: 3,
    root: '/workspace/demo',
    rootAvailable: true,
    storageError: '',
    pending: [],
    recent: [{ id: 'bp_2', title: '给我设计个邮箱', goal: '给我设计个邮箱', root: '/workspace/demo', nodeCount: 1 }],
    current: {
      id: 'bp_2',
      title: '给我设计个邮箱',
      goal: '给我设计个邮箱',
      root: '/workspace/demo',
      nextSeq: 1,
      model: { vendor: 'allde', id: 'deepseek-v4.1-flash', name: 'WorkBuddy: gx/deepseek-v4.1-flash' },
      collapsed: [],
      positions: {},
      groups: [],
      peers: [],
      ports: null,
      proposals: [],
      inbox: [],
      nodes: [
        { id: 'id_new_n0', number: 'N0', kind: 'think', type: 'expert', master: 'think', name: '想清楚', task: '围绕目标厘清核心问题', parent: null, order: 0, deps: [], state: 'done', files: [], tools: [], notes: [], versions: [] }
      ]
    }
  });
  rpcCalls.length = 0;
  byId.get('bp-edit').dispatch('click');
  byId.get('bp-app').dispatch('dummy'); // trigger syncInput(true) directly via dialog open
  mounted.show(true);
  await new Promise(r => setTimeout(r, 20));
  assert.equal(byId.get('bp-dialog').open, true, 'Clicking edit on completed N0 must open #bp-dialog');
  assert.equal(byId.get('bp-detail').hidden, false, '#bp-detail must stay open when #bp-dialog opens');
  const dialogInputCalls = rpcCalls.filter(c => c.action === 'blueprint' && c.input?.op === 'input');
  assert.ok(dialogInputCalls.length >= 1 && dialogInputCalls.every(c => c.input?.box && c.input?.nodeId === 'id_new_n0' && c.input?.modalBlocked === true && Array.isArray(c.input?.box?.cutouts)), 'Opening #bp-dialog must keep ChatWidget box alive with cutouts & modalBlocked instead of hiding it');

  // Switching to 过程回放 (hide()) and back to 画布 (show()) MUST expose replayState() AND restore ChatWidget box (never stuck blank)!
  assert.equal(mounted.replayState()?.current?.id, 'bp_2', 'mounted.replayState() must return live Blueprint state for 过程回放');
  byId.get('bp-dialog').close();
  mounted.hide();
  rpcCalls.length = 0;
  mounted.show(true);
  await new Promise(r => setTimeout(r, 20));
  const afterReplayReturnCalls = rpcCalls.filter(c => c.action === 'blueprint' && c.input?.op === 'input' && c.input?.box && c.input?.nodeId === 'id_new_n0');
  assert.ok(afterReplayReturnCalls.length >= 1, 'Returning from 过程回放 via show() must immediately re-mount ChatWidget instead of staying blank');
  mounted.hide();
});

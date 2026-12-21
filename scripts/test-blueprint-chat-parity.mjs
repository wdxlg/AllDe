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

test('static verification: Blueprint 2.0 uses native ChatWidget, injects propose_nodes/pass_note, and strips ComfyUI bloat', () => {
  const html = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/workflows.html'), 'utf8');
  const bpJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  const mod2565 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2565.mjs'), 'utf8');
  const mod2372 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2372.mjs'), 'utf8');
  const mod2204 = fs.readFileSync(path.join(ROOT, 'recovered/esm/027-workbench.desktop.main.js/module-2204.mjs'), 'utf8');
  const mod0177 = fs.readFileSync(path.join(ROOT, 'recovered/esm/000-extension.js/module-0177.mjs'), 'utf8');

  // 1. Webview provides full-pane #bp-chat-slot and pure Blueprint 2.0 elements without legacy/ComfyUI clutter
  assert.ok(html.includes('id="bp-chat-slot"'), 'workflows.html must provide full-pane #bp-chat-slot for ChatWidget');
  assert.ok(!html.includes('unified-canvas.js') && !html.includes('unified-canvas.css'), 'workflows.html must not load ComfyUI unified-canvas');
  assert.ok(!html.includes('id="bp-send"'), 'legacy #bp-send button must be absent');
  assert.ok(!html.includes('id="bp-interact"'), 'custom webview #bp-interact card must be absent');
  assert.ok(!html.includes('id="bp-queue"'), 'custom webview #bp-queue bar must be absent');
  assert.ok(!html.includes('执行节点') && !html.includes('暂停节点'), 'legacy 执行节点 / 暂停节点 buttons must be absent');
  assert.ok(!bpJs.includes('执行节点') && !bpJs.includes('暂停节点'), 'blueprint.js must not reference 执行节点 / 暂停节点');
  assert.ok(!bpJs.includes('function chatHistory('), 'blueprint.js must not render custom fake chat bubbles');
  assert.ok(bpJs.includes("const slot = ui(home ? 'goal-slot' : 'chat-slot');"), 'blueprint.js must mount ChatWidget into full #bp-chat-slot');
  assert.ok(bpJs.includes("inspect(n.id, 'chat')"), 'single-clicking a card must immediately open its Chat');

  // 2. Workbench mounts full ChatWidget and preserves serializedData on switchVersion reset
  assert.ok(mod2565.includes('setListVisible(isNode)'), 'module-2565 must show ChatWidget listContainer when slot === "node"');
  assert.ok(mod2565.includes('.allde-blueprint-input[data-slot="node"] .interactive-session > .interactive-list'), 'module-2565 must force .interactive-list visible in node slot even when empty');
  assert.ok(mod2565.includes('margin: auto 10px 0 !important'), 'module-2565 must dock .interactive-input-part at bottom in node slot');
  assert.ok(mod2565.includes('CommandsRegistry.registerCommand("allde.chat.blueprintNodeSession"'), 'module-2565 must register blueprintNodeSession command');
  assert.ok(mod2565.includes('serializedData: spec.serializedData'), 'module-2565 reset must forward spec.serializedData for version switching');

  // 3. Process suppression & native customTools registration in handleTurn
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
    assert.equal(n0.master, 'plan');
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
    assert.ok((await bp.handle({ op: 'state' })).current.inbox.some(i => i.nodeId === n0.id));

    // N0 calls propose_nodes tool to propose N1 (API) and N2 (UI)
    const proposeTool = turn1.customTools.find(t => t.definition.name === PROPOSE_NODES_TOOL_NAME);
    const propStreamChunks = [];
    const propRes = await proposeTool.execute({
      summary: '拆分为 N1 后端接口与 N2 前端看板两个节点并行协同。',
      nodes: [
        { key: 'api', name: '后端接口', type: 'agent', description: '实现 /api/todos 接口', brief: '在 server.js 实现 CRUD 接口', after: 'N0' },
        { key: 'ui', name: '前端看板', type: 'agent', description: '实现看板前端页面', brief: '在 app.js 对接 /api/todos', after: 'N0' }
      ]
    }, { stream: { markdown: chunk => propStreamChunks.push(chunk) } });
    assert.equal(propRes.isError, false);
    assert.ok(propRes.text.includes('N1') && propRes.text.includes('N2'));
    assert.ok(propStreamChunks.join('').includes('已向画布提交节点方案'));

    await turn1.onFinish({ canceled: false, error: '', answer: '我已将 N1、N2 分工方案摆在左侧画布，请确认。' });

    const snapProp = await bp.handle({ op: 'state' });
    assert.equal(snapProp.current.proposals.length, 1, 'pending gray proposal must be stored on project');
    assert.equal(snapProp.current.proposals[0].nodes.length, 2);
    assert.equal(snapProp.current.inbox.some(i => i.kind === 'proposal'), true, 'proposal must appear in Inbox');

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
    assert.equal(bp.getStatusSnapshot().session.status, BLUEPRINT_STATUS_COMPLETED);

    // 5. Test tree move (reparent N2 under N1), mark, and version archive/switch!
    let snapMoved = await bp.handle({ op: 'move', id: projId, nodeId: n2.id, parent: n1.id, order: 0 });
    assert.equal(snapMoved.current.nodes.find(x => x.id === n2.id).parent, n1.id);
    // Next turn on N2 must receive 【结构变了】
    const n2StructTurn = turnHooks.beginTurn(n2Key, { request: { prompt: '检查一下' } });
    assert.ok(n2StructTurn.instructions.includes('【结构变了】'), 'reparenting tree must notify existing node with 【结构变了】');
    await n2StructTurn.onFinish({ canceled: false, error: '', answer: '结构已确认。' });

    // Mark flag cycle
    snapMoved = await bp.handle({ op: 'mark', id: projId, nodeId: n1.id });
    assert.equal(snapMoved.current.nodes.find(x => x.id === n1.id).mark, 'yellow');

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

test('UI VM interaction: single-clicking any .bp-card or Inbox item immediately opens right-hand ChatWidget workspace', async () => {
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
    setAttribute(k, v) { this.attrs[k] = String(v); }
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
        this.parentElement.children = this.parentElement.children.filter(c => c !== this);
      }
    }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener(type, fn) {
      if (this.listeners[type]) this.listeners[type] = this.listeners[type].filter(f => f !== fn);
    }
    dispatch(type, ev = {}) {
      const e = {
        type,
        button: 0,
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
    closest(sel) {
      if (sel === 'button' && this.tagName === 'BUTTON') return this;
      if (sel === '.wk-field' && this.className.includes('wk-field')) return this;
      if (sel.includes('.bp-card') && this.className.includes('bp-card')) return this;
      return this.parentElement?.closest ? this.parentElement.closest(sel) : null;
    }
    matches() { return false; }
    focus() {}
    select() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
    showPopover() {}
    hidePopover() {}
    getBoundingClientRect() { return { left: 100, top: 60, right: 520, bottom: 660, width: 420, height: 600 }; }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) if (c?.findAll) c.findAll(pred, out);
      return out;
    }
    querySelectorAll(sel) {
      if (sel === '[data-tab]') return this.findAll(el => el.dataset && el.dataset.tab);
      if (sel === 'button') return this.findAll(el => el.tagName === 'BUTTON');
      if (sel === '[data-tpl]') return this.findAll(el => el.dataset && el.dataset.tpl);
      return [];
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  const byId = new Map();
  const ensureId = (id, tag = 'div') => {
    if (!byId.has(id)) byId.set(id, new MockElem(tag, id));
    return byId.get(id);
  };
  for (const id of [
    'bp-app', 'bp-home', 'bp-project', 'bp-canvas', 'bp-viewport', 'bp-world', 'bp-edges', 'bp-nodes',
    'bp-inbox', 'bp-proposal-bar', 'bp-canvas-bar', 'bp-resizer', 'bp-detail', 'bp-node-badge', 'bp-name',
    'bp-node-toggle', 'bp-edit', 'bp-reset', 'bp-close', 'bp-chat-tab', 'bp-info-tab', 'bp-files-tab',
    'bp-tools-tab', 'bp-file-count', 'bp-note-count', 'bp-task-bar', 'bp-chat-slot', 'bp-log', 'bp-goal-slot',
    'bp-create', 'bp-modes', 'bp-back', 'bp-home-starters', 'bp-home-folder', 'bp-home-recent', 'bp-brand',
    'bp-tab', 'bp-recent', 'bp-recent-dot', 'bp-recent-label', 'bp-new', 'bp-open-folder', 'bp-live',
    'bp-alert', 'bp-proj-tools', 'bp-title', 'bp-info', 'bp-proj-model', 'bp-dir', 'bp-stop-all', 'bp-run',
    'bp-run-label', 'bp-hint', 'bp-add', 'bp-zoom-in', 'bp-zoom-out', 'bp-zoom-pct', 'bp-fit', 'bp-dialog',
    'bp-heading', 'bp-desc', 'bp-fields', 'bp-modal-types', 'bp-master-wrap', 'bp-master', 'bp-role',
    'bp-task', 'bp-brief', 'bp-modal-model', 'bp-inherit-wrap', 'bp-inherit', 'bp-ro', 'bp-form',
    'bp-dialog-close', 'bp-dismiss', 'bp-ok', 'bp-switcher', 'bp-switch-q', 'bp-switch-list', 'bp-pop-new',
    'bp-pop-blank', 'bp-pop-folder', 'bp-live-pop', 'bp-live-list', 'bp-ver-pop', 'bp-ver-title',
    'bp-ver-list', 'bp-ver-reset'
  ]) {
    ensureId(id, id.endsWith('slot') ? 'div' : 'div');
  }
  byId.get('bp-detail').hidden = true;
  for (const t of ['chat', 'info', 'files', 'tools']) {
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
    recent: [{ id: 'bp_1', title: '测试蓝图', goal: '测试蓝图', root: '/workspace/demo', nodeCount: 2 }],
    current: {
      id: 'bp_1',
      title: '测试蓝图',
      goal: '测试蓝图',
      root: '/workspace/demo',
      direction: 'vertical',
      nextSeq: 3,
      model: { vendor: 'allde', id: 'gpt-main', name: 'GPT Main' },
      collapsed: [],
      proposals: [
        {
          id: 'F1',
          fromNodeId: 'id_n0',
          fromNumber: 'N0',
          summary: '建议增加联调节点',
          nodes: [{ key: 'e2e', number: 'N2', name: '端到端联调', type: 'agent', task: '验证全链路', afterNumber: 'N1', readOnly: false }]
        }
      ],
      inbox: [
        { id: 'reply:id_n0', nodeId: 'id_n0', number: 'N0', nodeName: '规划分工', kind: 'question', text: '请确认端口是否用 3000？' }
      ],
      nodes: [
        { id: 'id_n0', number: 'N0', kind: 'plan', type: 'expert', master: 'plan', name: '规划分工', task: '规划结构', parent: null, order: 0, deps: [], state: 'done', files: [], tools: [], notes: [], versions: [] },
        { id: 'id_n1', number: 'N1', kind: 'expert', type: 'agent', master: '', name: '核心实现', task: '编写核心代码', parent: 'id_n0', order: 0, deps: ['id_n0'], state: 'ready', files: [], tools: [], notes: [], versions: [] }
      ]
    }
  };

  const winListeners = {};
  const sandbox = {
    window: null,
    innerWidth: 1280,
    innerHeight: 800,
    CSS: { escape: s => String(s) },
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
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
      querySelectorAll: () => [],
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

  const bpSrc = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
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
    onProjectChange: () => {},
    showReplay: () => {},
    canvasViews: {},
    persist: () => {}
  });

  await new Promise(r => setTimeout(r, 20));

  // Verify initial render created 3 cards (N0, N1, and dashed gray proposal N2), Inbox, and Proposal Bar
  const renderedCards = byId.get('bp-nodes').children.filter(c => c.className?.includes('bp-card'));
  assert.equal(renderedCards.length, 3, 'must render N0, N1, and gray proposal card N2');
  assert.equal(renderedCards.filter(c => c.className.includes('is-proposal')).length, 1, 'N2 must render as dashed gray proposal card');
  assert.equal(byId.get('bp-inbox').hidden, false, 'Inbox must be visible when items exist');
  assert.equal(byId.get('bp-proposal-bar').hidden, false, 'Proposal action bar must be visible');
  assert.equal(byId.get('bp-detail').hidden, true, 'Initially no node is selected');

  // Single-click N1 card -> must immediately open right-hand ChatWidget workspace!
  const n1Card = renderedCards.find(c => c.dataset.id === 'id_n1');
  assert.ok(n1Card, 'N1 card must exist');
  n1Card.dispatch('pointerdown', { button: 0, clientX: 200, clientY: 200 });
  for (const fn of [...(winListeners.pointerup || [])]) fn({ clientX: 200, clientY: 200 });

  await new Promise(r => setTimeout(r, 15));
  assert.equal(byId.get('bp-detail').hidden, false, 'Single-clicking N1 must immediately open #bp-detail');
  assert.equal(byId.get('bp-node-badge').textContent, 'AGENT · N1');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'openChat' && c.input?.nodeId === 'id_n1'), 'must ensure node Chat session on click');
  assert.ok(rpcCalls.some(c => c.action === 'blueprint' && c.input?.op === 'input' && c.input?.nodeId === 'id_n1'), 'must mount native ChatWidget onto #bp-chat-slot');

  // Click Inbox item for N0 -> must immediately switch right-hand ChatWidget to N0!
  const inboxRows = byId.get('bp-inbox').findAll(x => x.className === 'bp-inbox-item');
  assert.equal(inboxRows.length, 1);
  inboxRows[0].dispatch('click');
  await new Promise(r => setTimeout(r, 15));
  assert.equal(byId.get('bp-node-badge').textContent, 'PLAN · N0', 'Clicking Inbox row must jump straight to N0 Chat');
  mounted.hide();
});

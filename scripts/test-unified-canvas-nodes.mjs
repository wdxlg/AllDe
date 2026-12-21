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
  globalThis.require = id => (id === 'vscode' ? vscodeMock : realRequire(id));
  return vscodeMock;
}

const vscodeMock = installVscodeMock();

const graphCore = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/node-graph-core.mjs')).href);
const { createBlueprint } = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/blueprint.mjs')).href);

test('node-graph-core: shared groups, layout, peer edges, ports, feeds, workspace locks, and prompt layer', () => {
  const nodes = [
    { id: 'n1', name: '架构师', kind: 'api', enabled: true },
    { id: 'n2', name: '前端开发', kind: 'api', enabled: true },
    { id: 'n3', name: '后端开发', kind: 'api', enabled: true }
  ];
  const validIds = new Set(nodes.map(n => n.id));

  // Legacy Blueprint ids[] group migration + standard group normalization
  const migratedGroups = graphCore.cleanGraphGroups(
    [
      ['n1', 'n2'],
      { id: 'g_custom', title: '服务端组', color: '#4e9a5b', x: 320, y: 80, w: 300, h: 220 }
    ],
    { n1: { x: 40, y: 84 }, n2: { x: 384, y: 84 } }
  );
  assert.equal(migratedGroups.length, 2);
  assert.equal(migratedGroups[0].title, '分组 1');
  assert.ok(migratedGroups[0].w > 224);
  assert.equal(migratedGroups[1].id, 'g_custom');

  // Auto layout & peer edges
  const autoPos = graphCore.autoLayoutGraphNodes(nodes, [
    { from: 'n1', to: 'n2', type: 'manage' },
    { from: 'n1', to: 'n3', type: 'manage' }
  ]);
  assert.ok(autoPos.n1.x < autoPos.n2.x, 'downstream nodes must be placed in later columns');
  assert.notEqual(autoPos.n2.y, autoPos.n3.y, 'sibling downstream nodes must not stack at identical y');

  const peers = graphCore.cleanPeerEdges([
    { from: 'n2', to: 'n3' },
    { from: 'n3', to: 'n2' },
    { from: 'n2', to: 'n2' }
  ], validIds);
  assert.equal(peers.length, 1, 'duplicate bidirectional peer edges and self-loops must be deduplicated');

  // Provider nodes, feeds, reroutes, and board entries
  const ports = graphCore.loadPortsState({});
  const portCtx = { validMemberIds: validIds, nodeExists: id => validIds.has(id) };
  const pRules = graphCore.mutateGraphPorts(ports, portCtx, 'portProvider', {
    type: 'rules',
    name: '统一编码规范',
    x: 20,
    y: 20,
    config: { text: '严禁使用 any；所有模块必须附带单元测试。' }
  });
  const pBoard = graphCore.mutateGraphPorts(ports, portCtx, 'portProvider', {
    type: 'board',
    name: '接口契约看板',
    x: 20,
    y: 180,
    config: { topic: '前后端 API 约定' }
  });

  const fRules = graphCore.mutateGraphPorts(ports, portCtx, 'portFeed', {
    from: pRules.id,
    to: 'n2',
    port: 'rules'
  });
  assert.ok(fRules.feed?.id);

  graphCore.mutateGraphPorts(ports, portCtx, 'portFeedVia', {
    id: fRules.feed.id,
    via: [{ x: 150, y: 110 }]
  });
  assert.equal(ports.feeds[0].via.length, 1);

  graphCore.mutateGraphPorts(ports, portCtx, 'portFeed', {
    from: pBoard.id,
    to: 'n2',
    port: 'board'
  });
  graphCore.mutateGraphPorts(ports, portCtx, 'portFeed', {
    from: 'n1',
    to: 'n2',
    port: 'knowledge',
    out: 'conclusion'
  });

  const preEffective = graphCore.resolveEffectiveGraphNode(nodes[1], ports, {
    members: nodes,
    peers,
    root: '/repo'
  });
  const boardRes = graphCore.applyReplyBoardAndEvents(
    ports,
    preEffective.node,
    '接口已对齐。\n#看板 GET /api/items 返回分页列表'
  );
  assert.equal(boardRes.boardCount, 1);
  assert.equal(ports.board[pBoard.id].length, 1);

  const effective = graphCore.resolveEffectiveGraphNode(nodes[1], ports, {
    members: nodes,
    peers,
    root: '/repo',
    resolveConclusion: src => (src?.id === 'n1' ? '采用模块化状态树' : '')
  });
  assert.ok(effective.promptLayer.includes('严禁使用 any'), 'rules provider must inject into promptLayer');
  assert.ok(effective.promptLayer.includes('采用模块化状态树'), 'upstream conclusion feed must inject into promptLayer');
  assert.ok(effective.promptLayer.includes('GET /api/items'), 'board entries must inject into promptLayer');
  assert.ok(effective.promptLayer.includes('画布同级协作伙伴') && effective.promptLayer.includes('后端开发'), 'peer edges must inject collaboration context');

  // Sticky Note provider node: creation, resizing, recoloring, formatting preservation, non-wiring, bypass immunity, reload
  assert.equal(graphCore.PROVIDER_TYPES.note?.label, '便签');
  assert.equal(graphCore.PROVIDER_TYPES.note?.port, null);
  assert.equal(graphCore.PROVIDER_TYPES.note?.standalone, true);

  const pNote = graphCore.mutateGraphPorts(ports, portCtx, 'portProvider', {
    type: 'note',
    x: 60,
    y: 360
  });
  assert.ok(pNote.id);
  assert.equal(pNote.provider.name, '便签');
  assert.equal(pNote.provider.config.w, graphCore.NOTE_DEFAULT_W);
  assert.equal(pNote.provider.config.h, graphCore.NOTE_DEFAULT_H);
  assert.equal(pNote.provider.config.color, graphCore.NOTE_COLORS[0]);
  assert.equal(pNote.provider.config.text, '');

  graphCore.mutateGraphPorts(ports, portCtx, 'portProvider', {
    id: pNote.id,
    name: '架构待办',
    config: { text: '  1. 确认鉴权\n  2. 压测并发  ', color: '#4cbb5e', w: 1200, h: 50 }
  });
  assert.equal(ports.providers[pNote.id].name, '架构待办');
  assert.equal(ports.providers[pNote.id].config.text, '  1. 确认鉴权\n  2. 压测并发  ');
  assert.equal(ports.providers[pNote.id].config.color, '#4cbb5e');
  assert.equal(ports.providers[pNote.id].config.w, 960, 'note width must clamp to max 960');
  assert.equal(ports.providers[pNote.id].config.h, 112, 'note height must clamp to min 112');

  assert.throws(
    () => graphCore.mutateGraphPorts(ports, portCtx, 'portFeed', { from: pNote.id, to: 'n2', port: 'knowledge' }),
    /画布便签节点，不需要连线/,
    'note provider must reject feed wiring'
  );

  graphCore.mutateGraphPorts(ports, portCtx, 'portProviderFlags', { ids: [pNote.id], bypass: true });
  assert.equal(ports.providers[pNote.id].bypass, undefined, 'note provider must ignore bypass flag');

  const reloadedPorts = graphCore.loadPortsState(ports);
  assert.equal(reloadedPorts.providers[pNote.id].type, 'note');
  assert.equal(reloadedPorts.providers[pNote.id].config.color, '#4cbb5e');
  assert.equal(reloadedPorts.providers[pNote.id].config.w, 960);
});

test('Blueprint E2E: unified node customization, subagents, peer edges, providers, feeds, groups, collapse, and turn execution', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'allde-unified-bp-'));
  const projectRoot = path.join(tmpDir, 'workspace');
  fs.mkdirSync(path.join(projectRoot, 'packages', 'ui'), { recursive: true });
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

  let turnHooks = {};
  let latestGoalSubmit = null;
  const bridge = {
    blueprintChat: {
      setNodeTurnHooks(hooks) { turnHooks = hooks || {}; },
      async layout(spec, submit) {
        if (!spec.root) latestGoalSubmit = submit;
        return true;
      },
      async nodeSession(spec) {
        return { ok: true, resource: `vscode-chat-session://local/${encodeURIComponent(spec.key)}` };
      }
    }
  };
  const service = {
    read: () => ({ personaLibrary: [{ id: 'p_strict', name: '严谨工程师', prompt: '保持高标准' }], personaSelection: {} }),
    requireCollaboration: () => true
  };

  const bp = createBlueprint({
    context,
    bridge,
    service,
    output: { appendLine: () => {} },
    workspaceRootPath: () => projectRoot,
    modelOptions: async () => [
      { vendor: 'allde', id: 'gpt-main', name: 'GPT Main' },
      { vendor: 'allde', id: 'gpt-fast', name: 'GPT Fast' }
    ],
    notify: () => {},
    onStatusChange: () => {},
    panelOpen: true
  });

  try {
    await bp.handle({
      op: 'input',
      id: '',
      mode: 'plan',
      box: { left: 0.2, top: 0.2, width: 0.6, height: 0.2, clipTop: 0, clipBottom: 0 }
    });
    await latestGoalSubmit({
      root: projectRoot,
      prompt: '构建统一节点系统',
      goalResource: 'vscode-chat-session://local/goal-u1',
      model: { vendor: 'allde', id: 'gpt-main', name: 'GPT Main' },
      config: { perm: { mode: 'auto', sandbox: false }, persona: '' },
      permissions: { mode: 'auto', categories: {} },
      subagents: { enabled: false },
      mcp: ['github'],
      modeInstructions: '',
      modelConfig: {},
      payload: { images: [], promptBlock: '', names: [] }
    }, () => true);

    let snap = await bp.handle({ op: 'state' });
    const projId = snap.current.id;
    const planNode = snap.current.nodes[0];

    // Finish plan node with 2 expert tasks
    const planTurn = turnHooks.beginTurn(`${projId}:${planNode.id}`, {
      request: { prompt: '构建统一节点系统', model: { vendor: 'allde', id: 'gpt-main' } }
    });
    const transformed = planTurn.transformPlanOutput(JSON.stringify({
      summary: '拆分为前端与后端两个协作节点。',
      tasks: [
        { name: '前端节点', task: '实现画布 UI', after: [], readOnly: false },
        { name: '后端节点', task: '实现共享接口', after: [], readOnly: false }
      ]
    }), { canceled: false, hasError: false });
    await planTurn.onFinish({ canceled: false, error: '', answer: transformed.markdown });

    snap = await bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes.length, 3, 'Blueprint 2.0 creates N0 + 2 peer nodes without forced integrate bloat');
    const [, feNode, beNode] = snap.current.nodes;

    // 1. Test unified nodeCustom, nodeSubagents, nodeEnabled
    snap = await bp.handle({
      op: 'nodeCustom',
      id: projId,
      nodeId: feNode.id,
      patch: {
        personaId: 'p_strict',
        goal: '交付零闪烁 SVG 节点',
        backstory: '精通 SVG 与图形编辑器',
        tools: ['read', 'write'],
        writeScope: ['packages/ui'],
        confirm: ['delete'],
        modelConfig: { reasoningEffort: 'high' },
        modelConfigSummary: '高'
      }
    });
    const updatedFe = snap.current.nodes.find(n => n.id === feNode.id);
    assert.equal(updatedFe.goal, '交付零闪烁 SVG 节点');
    assert.equal(updatedFe.modelConfigSummary, '高');
    assert.deepEqual(updatedFe.allowedTools, ['read', 'write']);
    assert.deepEqual(updatedFe.tools, [], 'runtime tool trace array must stay intact and separate from allowedTools');

    snap = await bp.handle({
      op: 'nodeSubagents',
      id: projId,
      nodeId: feNode.id,
      allowSubagents: true,
      maxSubagents: 4
    });
    assert.equal(snap.current.nodes.find(n => n.id === feNode.id).allowSubagents, true);

    snap = await bp.handle({
      op: 'nodeEnabled',
      id: projId,
      ids: [beNode.id],
      enabled: false
    });
    assert.equal(snap.current.nodes.find(n => n.id === beNode.id).skipped, true);
    assert.equal(snap.current.nodes.find(n => n.id === beNode.id).enabled, false);
    snap = await bp.handle({
      op: 'nodeEnabled',
      id: projId,
      ids: [beNode.id],
      enabled: true
    });
    assert.equal(snap.current.nodes.find(n => n.id === beNode.id).skipped, false);

    // 2. Test peer collaboration edges, layout positions, groups, collapse
    snap = await bp.handle({
      op: 'peerEdges',
      id: projId,
      from: feNode.id,
      to: [beNode.id]
    });
    assert.equal(snap.current.peers.length, 1);

    snap = await bp.handle({
      op: 'layout',
      id: projId,
      nodes: { [feNode.id]: { x: 420, y: 120 }, [beNode.id]: { x: 420, y: 320 } }
    });
    assert.deepEqual(snap.current.positions[feNode.id], { x: 420, y: 120 });

    snap = await bp.handle({
      op: 'groups',
      id: projId,
      groups: [{ id: 'g1', title: '核心研发组', color: '#4a7fc4', x: 390, y: 60, w: 280, h: 440 }]
    });
    assert.equal(snap.current.groups.length, 1);
    assert.equal(snap.current.groups[0].title, '核心研发组');

    snap = await bp.handle({
      op: 'collapse',
      id: projId,
      ids: [beNode.id],
      collapsed: true
    });
    assert.deepEqual(snap.current.collapsed, [beNode.id]);

    // 3. Test Provider nodes & Feeds in Blueprint (workspace + board + model + upstream conclusion)
    await bp.handle({
      op: 'portProvider',
      id: projId,
      type: 'workspace',
      name: 'UI 子目录',
      x: 100,
      y: 120,
      config: { dir: 'packages/ui' }
    });
    snap = await bp.handle({ op: 'state' });
    const wsProvId = Object.keys(snap.current.ports.providers)[0];
    await bp.handle({
      op: 'portFeed',
      id: projId,
      from: wsProvId,
      to: feNode.id,
      port: 'workspace'
    });

    await bp.handle({
      op: 'portProvider',
      id: projId,
      type: 'board',
      name: '研发共享看板',
      x: 100,
      y: 260,
      config: { topic: '联调进度' }
    });
    snap = await bp.handle({ op: 'state' });
    const boardProvId = Object.keys(snap.current.ports.providers).find(k => snap.current.ports.providers[k].type === 'board');
    await bp.handle({
      op: 'portFeed',
      id: projId,
      from: boardProvId,
      to: feNode.id,
      port: 'board'
    });

    await bp.handle({
      op: 'portFeed',
      id: projId,
      from: planNode.id,
      to: feNode.id,
      port: 'knowledge',
      out: 'conclusion'
    });

    snap = await bp.handle({
      op: 'portProvider',
      id: projId,
      type: 'note',
      name: '发布检查清单',
      x: 520,
      y: 80,
      config: { text: '- 检查暗/亮色主题\n- 验证打包产物', color: '#4f8cff', w: 300, h: 200 }
    });
    const noteProvId = Object.keys(snap.current.ports.providers).find(k => snap.current.ports.providers[k].type === 'note');
    assert.ok(noteProvId, 'Blueprint must persist note provider node');
    assert.equal(snap.current.ports.providers[noteProvId].name, '发布检查清单');
    assert.equal(snap.current.ports.providers[noteProvId].config.color, '#4f8cff');
    assert.equal(snap.current.ports.providers[noteProvId].config.w, 300);
    assert.equal(snap.current.ports.providers[noteProvId].config.h, 200);

    // 4. Confirm review & verify beginTurn applies unified effective settings
    await bp.handle({ op: 'run', id: projId, confirm: true });
    const feTurn = turnHooks.beginTurn(`${projId}:${feNode.id}`, {
      request: { prompt: '实现画布 UI', model: { vendor: 'allde', id: 'gpt-main' } }
    });

    assert.equal(feTurn.effectiveRoot, path.join(projectRoot, 'packages', 'ui'), 'workspace provider must set effectiveRoot');
    assert.equal(feTurn.personaId, 'p_strict', 'nodeCustom personaId must propagate to turn');
    assert.equal(feTurn.modelConfig?.reasoningEffort, 'high', 'nodeCustom modelConfig must propagate to turn');
    assert.equal(feTurn.subagentOpts?.enabled, true, 'nodeSubagents must enable subagentOpts on turn');
    assert.equal(feTurn.allowTool('read_files'), true, 'allowed tool category must pass');
    assert.equal(feTurn.allowTool('run_command'), false, 'excluded command tool category must be blocked');
    assert.ok(feTurn.instructions.includes('交付零闪烁 SVG 节点'), 'goal must be injected into blueprint node instructions');
    assert.ok(feTurn.instructions.includes('后端节点'), 'peer collaboration node must be injected into instructions');
    assert.ok(feTurn.instructions.includes('#看板'), 'board instructions must be injected');

    await feTurn.onFinish({
      canceled: false,
      error: '',
      answer: '画布节点已统一。\n#看板 前端节点已完成组件对齐'
    });

    snap = await bp.handle({ op: 'state' });
    assert.equal(snap.current.ports.board[boardProvId].length, 1, 'Blueprint node reply #看板 must write to shared board');
    assert.equal(snap.current.ports.board[boardProvId][0].text, '前端节点已完成组件对齐');

    // 5. Verify Collaboration-aligned edit & nodeEnabled work on completed/root nodes too
    await bp.handle({ op: 'pause', id: projId });
    snap = await bp.handle({
      op: 'edit',
      id: projId,
      nodeId: feNode.id,
      name: '前端主程',
      task: '画布节点与协作保持完全一致',
      readOnly: false
    });
    assert.equal(snap.current.nodes.find(n => n.id === feNode.id).name, '前端主程');
    snap = await bp.handle({
      op: 'nodeEnabled',
      id: projId,
      ids: [planNode.id],
      enabled: false
    });
    assert.equal(snap.current.nodes.find(n => n.id === planNode.id).skipped, true);
    snap = await bp.handle({
      op: 'nodeEnabled',
      id: projId,
      ids: [planNode.id],
      enabled: true
    });
    assert.equal(snap.current.nodes.find(n => n.id === planNode.id).skipped, false);
  } finally {
    bp.dispose();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Unified frontend parity: both Collaboration and Blueprint load unified-canvas and render identical SVG node anatomy', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'recovered/workbench-assets.json'), 'utf8'));
  assert.ok(manifest.static.includes('resources/app/extensions/allde/media/task-workbench/unified-canvas.css'));
  assert.ok(manifest.scripts.includes('resources/app/extensions/allde/media/task-workbench/unified-canvas.js'));

  const collabHtml = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/collaboration.html'), 'utf8');
  const workflowsHtml = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/workflows.html'), 'utf8');
  const collabJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js'), 'utf8');
  const blueprintJs = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');

  assert.ok(collabHtml.includes('href="unified-canvas.css"') && collabHtml.includes('src="unified-canvas.js"'));
  assert.ok(workflowsHtml.includes('href="unified-canvas.css"') && workflowsHtml.includes('src="unified-canvas.js"'), 'Blueprint must share unified-canvas.css and unified-canvas.js with Collaboration');
  assert.ok(workflowsHtml.includes('id="bp-proj-tools"') && workflowsHtml.includes('id="bp-inbox-pop"') && workflowsHtml.includes('id="bp-ver-pop"'));
  assert.ok(collabJs.includes('UC.renderNode('), 'collaboration.js must continue rendering nodes via AllDeUnifiedCanvas.renderNode');
  assert.ok(collabJs.includes('tc-note-node') && collabJs.includes('tc-note-area') && collabJs.includes('tc-note-resize') && collabJs.includes('新建便签'), 'collaboration.js must support sticky note nodes');
  assert.ok(blueprintJs.includes('UC.createGraphStage(') && blueprintJs.includes("primaryWidgetLabel: '岗位'") && blueprintJs.includes('compactNode: true') && blueprintJs.includes('liteStage: true') && blueprintJs.includes('keepSelectedOnClick: true'), 'blueprint.js must mount shared AllDeUnifiedCanvas.createGraphStage in compact lite mode');
  const ucCss = fs.readFileSync(path.join(ROOT, 'assets/resources/app/extensions/allde/media/task-workbench/unified-canvas.css'), 'utf8');
  assert.ok(ucCss.includes('.tc-note-node') && ucCss.includes('.tc-note-area') && ucCss.includes('.tc-note-resize'), 'unified-canvas.css must style sticky note nodes');
  assert.ok(ucCss.includes('.tc-node.pending .tc-node-box') && ucCss.includes('.tc-edge.pending'), 'unified-canvas.css must style pending proposal nodes/edges');

  // Execute unified-canvas.js in a minimal DOM mock and verify rendered SVG node anatomy
  class MockNode {
    constructor(tag) {
      this.tagName = tag;
      this.attrs = {};
      this.children = [];
      this.className = '';
      this.textContent = '';
      this.style = { setProperty(k, v) { this[k] = v; } };
      this.listeners = {};
    }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'class') this.className = String(v);
    }
    getAttribute(k) { return this.attrs[k]; }
    append(...kids) {
      for (const k of kids) if (k) this.children.push(k);
    }
    replaceChildren(...kids) {
      this.children = [];
      this.append(...kids);
    }
    addEventListener(type, fn) {
      (this.listeners[type] ||= []).push(fn);
    }
    findAll(pred, out = []) {
      if (pred(this)) out.push(this);
      for (const c of this.children) if (c?.findAll) c.findAll(pred, out);
      return out;
    }
  }

  const sandbox = {
    window: {},
    document: {
      createElement: tag => new MockNode(tag),
      createElementNS: (_ns, tag) => new MockNode(tag),
      createTextNode: text => ({ textContent: String(text) }),
      addEventListener: () => {}
    },
    CSS: { escape: s => String(s) },
    ResizeObserver: class { observe() {} },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    innerWidth: 1280,
    innerHeight: 800
  };
  sandbox.window = sandbox;

  const ucSource = fs.readFileSync(path.join(ROOT, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/unified-canvas.js'), 'utf8');
  vm.runInNewContext(ucSource, sandbox, { filename: 'unified-canvas.js' });
  const UC = sandbox.window.AllDeUnifiedCanvas;
  assert.ok(UC, 'window.AllDeUnifiedCanvas must be exported');
  assert.equal(UC.NODE_W, 224);
  assert.equal(UC.NODE_H, 146);
  assert.equal(UC.COMPACT_NODE_H, 62);
  assert.equal(UC.NOTE_DEFAULT_W, 240);
  assert.equal(UC.NOTE_DEFAULT_H, 168);
  assert.equal(UC.NOTE_COLORS.length, 8);
  assert.ok(ucSource.includes('tc-note-node') && ucSource.includes('tc-note-area') && ucSource.includes('tc-note-resize') && ucSource.includes('新建便签'), 'unified-canvas.js must implement sticky note nodes');

  const sampleSpec = {
    id: 'node_1',
    name: '需求设计',
    x: 100,
    y: 120,
    tone: 'running',
    statusText: '工作中',
    enabled: true,
    onToggleEnabled: () => {},
    allowSubagents: true,
    onToggleSubagents: () => {},
    primaryWidget: { label: '岗位', value: '规划 / 协调', editable: true, onClick: () => {} },
    modelWidget: { label: '模型', value: 'GPT: gx/gpt-6.3-astra', editable: true, onClick: () => {} },
    customized: true,
    onOpenMore: () => {},
    ports: { inLinked: true, outLinked: true, leftLinked: false, rightLinked: true, onPortDown: () => {} },
    outPorts: { show: true, artifactLinked: true, conclusionLinked: false, onOutPortDown: () => {} },
    portRows: {
      rows: ['rules', 'board'],
      catalogPorts: { rules: { label: '规范', kind: 'list' }, board: { label: '看板', kind: 'list' } },
      feeds: [{ id: 'f1', from: 'p1', to: 'node_1', port: 'rules', mode: 'merge' }]
    },
    subagents: [{ id: 's1', name: '检索助手', status: 'running', task: '扫描仓库' }]
  };

  const rendered = UC.renderNode(sampleSpec);
  assert.equal(rendered.attrs['data-id'], 'node_1');
  assert.equal(rendered.attrs['data-tone'], 'running');
  const nodeBox = rendered.findAll(n => n.tagName === 'rect' && /\btc-node-box\b/.test(n.className))[0];
  assert.equal(nodeBox?.attrs.rx, '4', 'node card must use Collaboration 4px corner radius');
  const widgetBox = rendered.findAll(n => n.tagName === 'rect' && /\btc-widget-box\b/.test(n.className))[0];
  assert.equal(widgetBox?.attrs.rx, '4', 'widget box must use Collaboration 4px corner radius');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-wtoggle\b/.test(n.className)).length, 2, 'must render 启用 and 子代理 switches');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-widget\b/.test(n.className)).length, 2, 'must render 岗位 and 模型 widgets');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-wmore\b/.test(n.className)).length, 1, 'must render centered 更多 pill');
  assert.equal(rendered.findAll(n => n.tagName === 'text' && /\btc-node-badge\b/.test(n.className)).length, 1, 'must render Collaboration ⑂ subagent badge');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-node-act\b/.test(n.className)).length, 0, 'must NOT render extra footer action buttons');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-node-fold\b/.test(n.className)).length, 0, 'must NOT render header fold chevron clutter');
  assert.equal(rendered.findAll(n => n.tagName === 'text' && /\btc-node-meta\b/.test(n.className)).length, 0, 'must NOT render footer meta text clutter');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-port-(in|out|left|right)\b/.test(n.className)).length, 4, 'must render 4 main ports (上级/下级/左右协作)');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-oport\b/.test(n.className)).length, 2, 'must render 产物 and 结论 diamond outputs');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-prow\b/.test(n.className)).length, 2, 'must render connected dynamic input port rows');
  assert.equal(rendered.findAll(n => n.tagName === 'g' && /\btc-pill-node\b/.test(n.className)).length, 1, 'must render subagent pill');
  const pendingRendered = UC.renderNode({ ...sampleSpec, pending: true });
  assert.ok(/\bpending\b/.test(pendingRendered.className), 'UC.renderNode({ pending: true }) must apply .pending class');

  const compactRendered = UC.renderNode({ ...sampleSpec, compact: true });
  assert.ok(/\bcompact\b/.test(compactRendered.className), 'UC.renderNode({ compact: true }) must apply .compact class');
  const compactBox = compactRendered.findAll(n => n.tagName === 'rect' && /\btc-node-box\b/.test(n.className))[0];
  assert.equal(compactBox?.attrs.height, '62', 'compact Blueprint node must render 62px card height');
  assert.equal(compactRendered.findAll(n => n.tagName === 'text' && /\btc-node-desc\b/.test(n.className)).length, 1, 'compact Blueprint node must render 1-line summary .tc-node-desc');
  assert.equal(compactRendered.findAll(n => n.tagName === 'g' && /\btc-wtoggle\b/.test(n.className)).length, 0, 'compact Blueprint node must omit switch clutter');
  assert.equal(compactRendered.findAll(n => n.tagName === 'g' && /\btc-widget\b/.test(n.className)).length, 0, 'compact Blueprint node must omit duplicate dropdown widget clutter');
  assert.equal(compactRendered.findAll(n => n.tagName === 'g' && /\btc-oport\b/.test(n.className)).length, 0, 'compact Blueprint node must omit diamond output port clutter');
  assert.equal(compactRendered.findAll(n => n.tagName === 'g' && /\btc-port-(in|out|left|right)\b/.test(n.className)).length, 2, 'compact Blueprint node must render only in/out dependency ports by default');
});

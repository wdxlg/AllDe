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
const { createBlueprint, PROPOSE_NODES_TOOL_NAME } = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/blueprint.mjs')).href);
const { WorkStore } = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/work-store.mjs')).href);
const { skillGraph } = await import(pathToFileURL(path.join(ROOT, 'recovered/shared/skill-graph.mjs')).href);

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

test('Blueprint E2E: lean prompt context, Collaboration member binding, Chat fork, Work board sync, and Skill export', async () => {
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
  const bridge = {
    blueprintChat: {
      setNodeTurnHooks(hooks) { turnHooks = hooks || {}; },
      async layout() { return true; },
      async nodeSession(spec) {
        return { ok: true, resource: `vscode-chat-session://local/${encodeURIComponent(spec.key)}` };
      }
    }
  };
  const service = {
    read: () => ({
      personaLibrary: [{ id: 'p_strict', name: '严谨工程师', prompt: '保持高标准' }],
      personaSelection: {}
    }),
    staff: {
      snapshot: () => ({
        employees: [
          {
            id: 'staff_fe',
            name: '前端架构师',
            roleId: 'r_fe',
            prompt: '交付零闪烁、高帧率的节点画布',
            personaId: 'p_strict',
            allowSubagents: true,
            model: { vendor: 'allde', id: 'gpt-fast', name: 'GPT Fast' },
            modelConfig: { reasoningEffort: 'high' }
          }
        ]
      })
    },
    requireCollaboration: () => true
  };
  const workStore = new WorkStore({ directory: path.join(tmpDir, 'automation') });

  const bp = createBlueprint({
    context,
    bridge,
    service,
    workStore,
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
    // 1. Main Chat -> Blueprint forkFromChat creates completed root N0 with persisted session
    const chatSerialized = JSON.stringify({
      version: 3,
      sessionId: 'chat-main-1',
      requests: [{ requestId: 'r1', message: '帮我调研并设计蓝图重构方案', response: [{ value: '核心结论：保留共享画布底座，精简提示词与节点协议。' }] }]
    });
    let snap = await bp.handle({
      op: 'forkFromChat',
      title: '蓝图架构重构',
      goal: '帮我调研并设计蓝图重构方案',
      root: projectRoot,
      serializedData: chatSerialized,
      lastAnswer: '核心结论：保留共享画布底座，精简提示词与节点协议。',
      requestCount: 1,
      model: { vendor: 'allde', id: 'gpt-main', name: 'GPT Main' }
    });
    assert.equal(snap.current.nodes.length, 1);
    assert.equal(snap.current.nodes[0].number, 'N0');
    assert.equal(snap.current.nodes[0].state, 'done', 'forked Chat session must land as completed root node N0');
    assert.ok(snap.current.nodes[0].summary.includes('核心结论'), 'forked N0 must retain concise conclusion summary');
    assert.equal(snap.collabMembers.length, 1, 'state snapshot must expose existing Collaboration staff members');

    // 2. Work Board <-> Blueprint bidirectional linkage + Collaboration member binding
    const workItem = workStore.create({
      title: '重构精简版蓝图并打通四方联动',
      description: '去掉重复配置，打通对话、协作、工作与 Skill 沉淀。',
      status: 'todo',
      folder: projectRoot
    });
    snap = await bp.handle({ op: 'fromWorkItem', workItemId: workItem.id });
    const projId = snap.current.id;
    assert.equal(snap.current.workItemId, workItem.id);
    assert.equal(snap.current.workItem?.number, workItem.number);
    const linkedWork = workStore.get(workItem.id);
    assert.equal(linkedWork.blueprintId, projId, 'Work item must record blueprintId');
    assert.equal(linkedWork.status, 'in_progress', 'Opening todo Work item in Blueprint must advance status to in_progress');

    const planNode = snap.current.nodes[0];
    const planTurn = turnHooks.beginTurn(`${projId}:${planNode.id}`, {
      request: { prompt: snap.current.goal, model: { vendor: 'allde', id: 'gpt-main' } }
    });
    assert.ok(planTurn.instructions.includes('<blueprint_context>') && !planTurn.instructions.includes('#看板'), 'Blueprint prompt must be lean <blueprint_context> without legacy bloat');
    assert.ok(planTurn.instructions.length < 900, 'Lean Blueprint prompt must stay compact (<900 chars)');

    // Propose 2 downstream nodes, binding N1 directly to Collaboration member "前端架构师" by name
    const proposeTool = planTurn.customTools.find(t => t.definition.name === PROPOSE_NODES_TOOL_NAME);
    const propRes = await proposeTool.execute({
      summary: '拆分为前端与后端两个节点。',
      nodes: [
        { key: 'fe', name: '画布精简', task: '实现 62px 紧凑卡片', after: 'N0', member: '前端架构师' },
        { key: 'be', name: '引擎联动', task: '实现 Work 与 Skill 互通', after: 'N0' }
      ]
    }, {});
    assert.equal(propRes.isError, false);
    await planTurn.onFinish({ canceled: false, error: '', answer: '已提出 N1、N2 分工。' });

    snap = await bp.handle({ op: 'state' });
    await bp.handle({ op: 'proposalConfirm', id: projId, proposalId: snap.current.proposals[0].id, autoStart: false });
    snap = await bp.handle({ op: 'state' });
    assert.equal(snap.current.nodes.length, 3);
    const [, feNode, beNode] = snap.current.nodes;
    assert.equal(feNode.collabMemberId, 'staff_fe', 'propose_nodes member name must bind Collaboration staff member');
    assert.equal(feNode.collabMemberName, '前端架构师');

    // Convert a Blueprint node into a standalone Work todo item
    const subWorkRes = await bp.handle({ op: 'nodeToWorkItem', id: projId, nodeId: beNode.id });
    assert.ok(subWorkRes.createdWorkItem?.id && subWorkRes.createdWorkItem.title.includes('N2'), 'nodeToWorkItem must create a Work item from Blueprint node');

    // Canvas layout, groups, collapse, and nodeEnabled still work seamlessly on shared graph
    snap = await bp.handle({
      op: 'layout',
      id: projId,
      nodes: { [feNode.id]: { x: 420, y: 120 }, [beNode.id]: { x: 420, y: 240 } }
    });
    assert.deepEqual(snap.current.positions[feNode.id], { x: 420, y: 120 });
    snap = await bp.handle({
      op: 'groups',
      id: projId,
      groups: [{ id: 'g1', title: '核心组', color: '#4a7fc4', x: 390, y: 80, w: 280, h: 280 }]
    });
    assert.equal(snap.current.groups.length, 1);
    snap = await bp.handle({ op: 'collapse', id: projId, ids: [beNode.id], collapsed: true });
    assert.deepEqual(snap.current.collapsed, [beNode.id]);

    // 3. Verify bound Collaboration member injects persona, modelConfig, subagents, and role prompt on beginTurn
    const feTurn = turnHooks.beginTurn(`${projId}:${feNode.id}`, {
      request: { prompt: feNode.task, model: { vendor: 'allde', id: 'gpt-fast' } }
    });
    assert.equal(feTurn.personaId, 'p_strict', 'bound Collaboration member personaId must apply to Blueprint turn');
    assert.equal(feTurn.modelConfig?.reasoningEffort, 'high', 'bound Collaboration member modelConfig must apply');
    assert.equal(feTurn.subagentOpts?.enabled, true, 'bound Collaboration member allowSubagents must apply');
    assert.ok(feTurn.instructions.includes('前端架构师') && feTurn.instructions.includes('交付零闪烁'), 'bound Collaboration member role instructions must apply');
    await feTurn.onFinish({ canceled: false, error: '', answer: '已完成 62px 紧凑卡片渲染。' });

    const beTurn = turnHooks.beginTurn(`${projId}:${beNode.id}`, {
      request: { prompt: beNode.task, model: { vendor: 'allde', id: 'gpt-main' } }
    });
    await beTurn.onFinish({ canceled: false, error: '', answer: '已完成 Work 看板与 Skill 导出联动。' });

    // Completing all active Blueprint nodes must auto-transition linked Work item to in_review with delivery summary!
    const completedWork = workStore.get(workItem.id);
    assert.equal(completedWork.status, 'in_review', 'Finishing all Blueprint nodes must transition linked Work item to in_review');
    assert.ok(completedWork.comments.some(c => c.body.includes('已完成全部') && c.body.includes('N1')), 'Work item must receive Blueprint delivery summary comment');

    // 4. Export Blueprint as reusable SKILL.md with explicit ```flow JSON graph
    const exported = await bp.handle({ op: 'exportSkill', id: projId, name: 'blueprint-refactor-flow' });
    assert.ok(exported.exportedSkill?.file && fs.existsSync(exported.exportedSkill.file), 'exportSkill must write SKILL.md on disk');
    const skillMd = fs.readFileSync(exported.exportedSkill.file, 'utf8');
    const parsedSkill = skillGraph(skillMd);
    assert.equal(parsedSkill.explicit, true, 'exported SKILL.md must contain explicit ```flow graph');
    assert.equal(parsedSkill.steps.length, 3, 'exported flow graph must preserve all 3 Blueprint nodes');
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
  assert.ok(workflowsHtml.includes('id="bp-proj-tools"') && workflowsHtml.includes('id="bp-save-skill"') && workflowsHtml.includes('id="bp-work-chip"') && workflowsHtml.includes('id="bp-ver-pop"'));
  assert.ok(collabJs.includes('UC.renderNode('), 'collaboration.js must continue rendering nodes via AllDeUnifiedCanvas.renderNode');
  assert.ok(collabJs.includes('tc-note-node') && collabJs.includes('tc-note-area') && collabJs.includes('tc-note-resize') && collabJs.includes('新建便签'), 'collaboration.js must support sticky note nodes');
  assert.ok(blueprintJs.includes('UC.createGraphStage(') && blueprintJs.includes('compactNode: true') && blueprintJs.includes('liteStage: true') && blueprintJs.includes('keepSelectedOnClick: true'), 'blueprint.js must mount shared AllDeUnifiedCanvas.createGraphStage in compact lite mode');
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

// Verify Blueprint 4-color session status uses the exact same pipeline as Chat sessions:
// allde-chat-taskbar-badge.mjs (sessionStateColor, SEEN, SHARED_TRACKER, taskbar badge,
// STATE_LISTENERS) + WebviewInput (module-1116.mjs) + blueprint.mjs (computeBlueprintSessionState).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wbDir = path.join(root, 'recovered', 'esm', '027-workbench.desktop.main.js');

// ---- Mock workbench primitives so we can load the REAL production modules in Node ----
const registeredCommands = new Map();
const badgeHistory = [];
const mockWindow = {
  devicePixelRatio: 1,
  _focused: true,
  document: {
    visibilityState: 'visible',
    hasFocus: () => mockWindow._focused,
    getElementById: () => null,
    createElement: (tag) => {
      if (tag === 'canvas') {
        return {
          width: 16,
          height: 16,
          getContext: () => ({ putImageData: () => {} }),
          toDataURL: () => 'data:image/png;base64,MOCK'
        };
      }
      return { id: '', textContent: '' };
    },
    head: { appendChild: () => {} },
    querySelectorAll: () => [],
    addEventListener: () => {},
    removeEventListener: () => {}
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  matchMedia: () => null,
  setTimeout: (...args) => globalThis.setTimeout(...args),
  clearTimeout: (...args) => globalThis.clearTimeout(...args),
  setInterval: () => 1,
  clearInterval: () => {},
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
};
mockWindow.document.defaultView = mockWindow;
globalThis.ImageData = class ImageData {
  constructor(data, w, h) { this.data = data; this.width = w; this.height = h; }
};

class MockEmitter {
  constructor() { this._ls = new Set(); this.event = (fn) => { this._ls.add(fn); return { dispose: () => this._ls.delete(fn) }; }; }
  fire(v) { for (const fn of [...this._ls]) fn(v); }
  dispose() { this._ls.clear(); }
}

const mockStubs = {
  './module-0000.mjs': `export const __decorateClass = (_, target) => target; export const __decorateParam = () => () => {};`,
  './module-0002.mjs': `export const mainWindow = globalThis.__TEST_MOCK_WIN;`,
  './module-0012.mjs': `
    export class Disposable {
      constructor() { this._ds = []; this._disposed = false; }
      _register(d) { if (d) this._ds.push(d); return d; }
      isDisposed() { return this._disposed; }
      dispose() { this._disposed = true; for (const d of this._ds.splice(0)) d?.dispose?.(); }
    }
    export const toDisposable = (fn) => ({ dispose: fn });
  `,
  './module-0032.mjs': `export const URI = { from: (p) => ({ ...p, toString: () => p.scheme + ':' + p.path }) };`,
  './module-0033.mjs': `export const Schemas = { webviewPanel: 'webview-panel' };`,
  './module-0052.mjs': `export const autorun = () => ({ dispose() {} });`,
  './module-0075.mjs': `export const getWindows = () => [{ window: globalThis.__TEST_MOCK_WIN }]; export const onDidRegisterWindow = () => ({ dispose() {} });`,
  './module-0085.mjs': `export const Codicon = { loading: { id: 'loading' } };`,
  './module-0086.mjs': `export const ThemeIcon = { isThemeIcon: (v) => Boolean(v && typeof v === 'object' && typeof v.id === 'string') };`,
  './module-0087.mjs': `
    export const ICommandService = Symbol('ICommandService');
    export const CommandsRegistry = {
      registerCommand: (id, fn) => { globalThis.__TEST_COMMANDS.set(id, fn); return { dispose() { globalThis.__TEST_COMMANDS.delete(id); } }; }
    };
  `,
  './module-0190.mjs': `let i = 0; export const generateUuid = () => 'uuid-' + (++i);`,
  './module-0247.mjs': `export const isDark = () => true;`,
  './module-0287.mjs': `export const IThemeService = Symbol('IThemeService');`,
  './module-0870.mjs': `export const WorkbenchPhase = { Eventually: 4 }; export const registerWorkbenchContribution2 = () => {};`,
  './module-0928.mjs': `
    export class EditorInput {
      constructor() {
        this._ds = []; this._disposed = false;
        this._labelListeners = new Set();
        this._onDidChangeLabel = {
          fire: () => { this._labelFireCount = (this._labelFireCount || 0) + 1; for (const fn of this._labelListeners) fn(); },
          event: (fn) => { this._labelListeners.add(fn); return { dispose: () => this._labelListeners.delete(fn) }; }
        };
      }
      _register(d) { if (d) this._ds.push(d); return d; }
      isDisposed() { return this._disposed; }
      dispose() { this._disposed = true; for (const d of this._ds.splice(0)) d?.dispose?.(); }
      getLabelExtraClasses() { return []; }
      matches(other) { return other === this; }
    }
  `,
  './module-0934.mjs': `export const IEditorService = Symbol('IEditorService');`,
  './module-0972.mjs': `export const IChatService = Symbol('IChatService');`,
  './module-0981.mjs': `export const IChatWidgetService = Symbol('IChatWidgetService');`,
  './module-1117.mjs': `export const IHostService = Symbol('IHostService');`,
  './module-1464.mjs': `export const IAgentSessionsService = Symbol('IAgentSessionsService');`,
  './module-2591.mjs': `export const INativeHostService = Symbol('INativeHostService');`,
  './allde-round-preview.mjs': `
    export const roundVisible = (k) => Boolean(globalThis.__TEST_ROUND_VISIBLE?.has(String(k)));
    export const syncedRoundRead = () => undefined;
  `
};

globalThis.__TEST_MOCK_WIN = mockWindow;
globalThis.__TEST_COMMANDS = registeredCommands;
globalThis.__TEST_ROUND_VISIBLE = new Set();

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL && context.parentURL.includes('027-workbench.desktop.main.js') && mockStubs[specifier]) {
      return { shortCircuit: true, url: `mock-wb://${specifier.slice(2)}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('mock-wb://')) {
      const key = './' + url.slice('mock-wb://'.length);
      return { shortCircuit: true, format: 'module', source: mockStubs[key] };
    }
    return nextLoad(url, context);
  }
});

// Provide minimal `vscode` stub so recovered/shared/blueprint.mjs imports cleanly.
const realRequire = createRequire(import.meta.url);
const fakeVscode = {
  workspace: {
    getConfiguration: () => ({ get: () => undefined }),
    workspaceFolders: [],
    isTrusted: true
  },
  window: { showWarningMessage: async () => undefined },
  commands: { executeCommand: async () => undefined },
  CancellationTokenSource: class { constructor() { this.token = { isCancellationRequested: false }; } cancel() { this.token.isCancellationRequested = true; } dispose() {} }
};
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'vscode') return fakeVscode;
  return origLoad.call(this, request, parent, isMain);
};
globalThis.require = (id) => id === 'vscode' ? fakeVscode : realRequire(id);

const blueprintMod = await import(pathToFileURL(path.join(root, 'recovered', 'shared', 'blueprint.mjs')).href);
const badgeMod = await import(pathToFileURL(path.join(wbDir, 'allde-chat-taskbar-badge.mjs')).href);
const webviewInputMod = await import(pathToFileURL(path.join(wbDir, 'module-1116.mjs')).href);

const {
  computeBlueprintSessionState,
  BLUEPRINT_STATUS_FAILED,
  BLUEPRINT_STATUS_COMPLETED,
  BLUEPRINT_STATUS_IN_PROGRESS,
  BLUEPRINT_STATUS_NEEDS_INPUT
} = blueprintMod;
const { AllDeChatTaskbarBadge, setBlueprintStatus } = badgeMod;
const { WebviewInput } = webviewInputMod;

// ---- Build live AllDeChatTaskbarBadge + WebviewInput harness ----
const sessionsChanged = new MockEmitter();
const activeEditorChanged = new MockEmitter();
const visibleEditorsChanged = new MockEmitter();
const hostFocusChanged = new MockEmitter();

let mockChatSessions = [];
let mockChatModels = [];
let blueprintPaneVisible = false;
const mockBlueprintContainer = {
  isConnected: true,
  ownerDocument: mockWindow.document,
  getBoundingClientRect: () => ({ width: 800, height: 600 })
};

const themeService = {
  onDidColorThemeChange: () => ({ dispose() {} }),
  getColorTheme: () => ({ type: 'dark' })
};
const normalIcon = { dark: { scheme: 'file', path: '/icons/workflows-dark.svg' }, light: { scheme: 'file', path: '/icons/workflows-light.svg' } };
const blueprintInput = new WebviewInput(
  { viewType: 'mainThreadWebview-allde.workflows', providedId: 'allde.workflows', name: '蓝图', iconPath: normalIcon },
  { dispose() {} },
  themeService
);

const agentSessionsService = {
  model: {
    get sessions() { return mockChatSessions; },
    onDidChangeSessions: sessionsChanged.event
  },
  getSession: (res) => mockChatSessions.find(s => String(s.resource) === String(res))
};
const nativeHostService = {
  setApplicationBadge: (badge) => { badgeHistory.push(badge); return Promise.resolve(); }
};
const chatWidgetService = {
  getAllWidgets: () => [],
  onDidAddWidget: () => ({ dispose() {} })
};
const chatService = {
  chatModels: { get: () => mockChatModels },
  getSession: (res) => mockChatModels.find(m => String(m.sessionResource) === String(res))
};
const commandService = {
  executeCommand: async () => undefined
};
const hostService = {
  get hasFocus() { return mockWindow._focused; },
  onDidChangeFocus: hostFocusChanged.event
};
const editorService = {
  get visibleEditorPanes() {
    return blueprintPaneVisible ? [{ input: blueprintInput, getContainer: () => mockBlueprintContainer }] : [];
  },
  onDidActiveEditorChange: activeEditorChanged.event,
  onDidVisibleEditorsChange: visibleEditorsChanged.event
};

const badgeController = new AllDeChatTaskbarBadge(
  agentSessionsService,
  nativeHostService,
  chatWidgetService,
  chatService,
  commandService,
  hostService,
  editorService
);

function syncNow() {
  badgeController._update();
  return {
    color: blueprintInput.ocBlueprintStateColor(),
    running: blueprintInput.ocBlueprintIsRunning(),
    classes: blueprintInput.getLabelExtraClasses(),
    icon: blueprintInput.getIcon(),
    badge: badgeHistory.at(-1)
  };
}

// =========================================================================
// 1. computeBlueprintSessionState priority & semantics
// =========================================================================
test('computeBlueprintSessionState: priority matches Chat (ask/confirm/review > running > error > idle > done)', () => {
  const baseNodes = [
    { id: 'n1', kind: 'expert', state: 'error' },
    { id: 'n2', kind: 'expert', state: 'running' }
  ];
  const runningOverError = computeBlueprintSessionState({
    current: { id: 'bp_1', goal: '并行任务', nodes: baseNodes, runSeq: 2 }
  });
  assert.equal(runningOverError.phase, 'running');
  assert.equal(runningOverError.status, BLUEPRINT_STATUS_IN_PROGRESS);

  const askOverRunning = computeBlueprintSessionState({
    current: { id: 'bp_1', goal: '并行任务', nodes: baseNodes, runSeq: 2 },
    pending: [{ id: 'q1', kind: 'question', channel: 'n2' }]
  });
  assert.equal(askOverRunning.phase, 'ask');
  assert.equal(askOverRunning.status, BLUEPRINT_STATUS_NEEDS_INPUT);

  const confirmOverRunning = computeBlueprintSessionState({
    current: { id: 'bp_1', goal: '并行任务', nodes: baseNodes, runSeq: 2 },
    pending: [{ id: 'c1', kind: 'confirm', channel: 'n2' }]
  });
  assert.equal(confirmOverRunning.phase, 'confirm');
  assert.equal(confirmOverRunning.status, BLUEPRINT_STATUS_NEEDS_INPUT);

  // Plan review: live in this launch -> NEEDS_INPUT (amber); restored from old launch -> undefined.
  const reviewProj = {
    id: 'bp_plan',
    goal: '架构设计',
    review: true,
    nodes: [{ id: 'p', kind: 'plan', state: 'done' }, { id: 'w1', kind: 'expert', state: 'ready' }]
  };
  assert.equal(computeBlueprintSessionState({ current: reviewProj, liveReviewIds: new Set(['bp_plan']) }).status, BLUEPRINT_STATUS_NEEDS_INPUT);
  assert.equal(computeBlueprintSessionState({ current: reviewProj, liveReviewIds: new Set() }).status, undefined);

  // Single-node manual completion with remaining ready nodes -> COMPLETED when lastOutcome === 'done'.
  const singleDone = computeBlueprintSessionState({
    current: {
      id: 'bp_single',
      goal: '单步执行',
      nodes: [{ id: 'n1', kind: 'expert', state: 'done' }, { id: 'n2', kind: 'expert', state: 'ready' }],
      lastOutcome: 'done',
      lastRequestEnded: Date.now()
    }
  });
  assert.equal(singleDone.phase, 'ready');
  assert.equal(singleDone.status, BLUEPRINT_STATUS_COMPLETED);

  // Graph edit resets lastOutcome -> no spurious completion.
  const edited = computeBlueprintSessionState({
    current: {
      id: 'bp_single',
      goal: '单步执行',
      nodes: [{ id: 'n1', kind: 'expert', state: 'done' }, { id: 'n2', kind: 'expert', state: 'ready' }],
      lastOutcome: 'idle',
      lastRequestEnded: Date.now()
    }
  });
  assert.equal(edited.status, undefined);

  // All non-skipped nodes done -> COMPLETED; all skipped -> undefined; paused -> undefined.
  assert.equal(computeBlueprintSessionState({
    current: { id: 'bp_all', goal: '全完成', nodes: [{ id: 'n1', state: 'done' }, { id: 'n2', state: 'ready', skipped: true }] }
  }).status, BLUEPRINT_STATUS_COMPLETED);
  assert.equal(computeBlueprintSessionState({
    current: { id: 'bp_skip', goal: '全跳过', nodes: [{ id: 'n1', state: 'ready', skipped: true }] }
  }).status, undefined);
  assert.equal(computeBlueprintSessionState({
    current: { id: 'bp_pause', goal: '已暂停', nodes: [{ id: 'n1', state: 'paused' }] }
  }).status, undefined);
});

// =========================================================================
// 2. Unified Chat <-> Blueprint pipeline end-to-end tests
// =========================================================================
test('restored Blueprint from before launch stays uncoloured on tab and taskbar', () => {
  mockChatSessions = [];
  mockChatModels = [];
  blueprintPaneVisible = false;
  mockWindow._focused = true;

  const oldTs = Date.now() - 3600_000;
  registeredCommands.get('allde.blueprint.syncStatus')(null, {
    panelOpen: true,
    session: computeBlueprintSessionState({
      current: {
        id: 'bp_history_old',
        goal: '昨天的已完成蓝图',
        nodes: [{ id: 'n1', state: 'done' }],
        created: oldTs,
        lastRequestStarted: oldTs,
        lastRequestEnded: oldTs,
        runSeq: 1
      }
    })
  });
  const s = syncNow();
  assert.equal(s.color, undefined);
  assert.equal(s.running, false);
  assert.deepEqual(s.classes, []);
  assert.equal(s.icon, normalIcon.dark);
  assert.equal(s.badge, undefined);
});

test('Blueprint running -> amber -> background green -> foreground view clears green -> switch away keeps cleared', () => {
  mockChatSessions = [];
  mockChatModels = [];
  blueprintPaneVisible = false;
  mockWindow._focused = true;

  const now = Date.now() + 100;
  const project = {
    id: 'bp_live_1',
    goal: '实现新模块',
    nodes: [{ id: 'n1', kind: 'direct', state: 'running' }],
    created: now,
    lastRequestStarted: now,
    lastRequestEnded: 0,
    runSeq: 1,
    lastOutcome: 'running'
  };

  // 1) Running (yellow + spinning Codicon.loading + taskbar yellow)
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  let s = syncNow();
  assert.equal(s.color, 'yellow');
  assert.equal(s.running, true);
  assert.deepEqual(s.classes, ['oc-session-state-yellow', 'oc-session-running']);
  assert.equal(s.icon.id, 'loading');
  assert.equal(s.badge?.count, 1);
  assert.match(s.badge?.description || '', /正在进行/);

  // 2) Needs input (amber, stops spinner even when visible in foreground)
  blueprintPaneVisible = true;
  setBlueprintStatus({
    panelOpen: true,
    session: computeBlueprintSessionState({ current: project, pending: [{ id: 'q1', kind: 'question', channel: 'n1' }] })
  });
  s = syncNow();
  assert.equal(s.color, 'amber');
  assert.equal(s.running, false);
  assert.deepEqual(s.classes, ['oc-session-state-amber']);
  assert.equal(s.icon, normalIcon.dark);
  assert.match(s.badge?.description || '', /等待回复/);

  // 3) User switches to another tab, then Blueprint completes -> GREEN on tab & taskbar
  blueprintPaneVisible = false;
  project.nodes[0].state = 'done';
  project.lastRequestEnded = Date.now() + 200;
  project.lastOutcome = 'done';
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  s = syncNow();
  assert.equal(s.color, 'green');
  assert.equal(s.running, false);
  assert.deepEqual(s.classes, ['oc-session-state-green']);
  assert.equal(s.icon, normalIcon.dark);
  assert.equal(s.badge?.count, 1);
  assert.match(s.badge?.description || '', /已完成/);

  // 4) User clicks Blueprint tab in foreground -> IMMEDIATELY clears green on tab AND taskbar
  blueprintPaneVisible = true;
  activeEditorChanged.fire();
  s = syncNow();
  assert.equal(s.color, undefined);
  assert.deepEqual(s.classes, []);
  assert.equal(s.badge, undefined);

  // 5) User switches away again -> green MUST NOT come back
  blueprintPaneVisible = false;
  activeEditorChanged.fire();
  s = syncNow();
  assert.equal(s.color, undefined);
  assert.equal(s.badge, undefined);
});

test('Blueprint finishing while ALREADY in foreground never gets stuck green', () => {
  mockChatSessions = [];
  mockChatModels = [];
  blueprintPaneVisible = true;
  mockWindow._focused = true;

  const now = Date.now() + 300;
  const project = {
    id: 'bp_fg_done',
    goal: '前台直接看完成',
    nodes: [{ id: 'n1', kind: 'direct', state: 'running' }],
    created: now,
    lastRequestStarted: now,
    lastRequestEnded: 0,
    runSeq: 1
  };
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  assert.equal(syncNow().color, 'yellow');

  project.nodes[0].state = 'done';
  project.lastRequestEnded = now + 50;
  project.lastOutcome = 'done';
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  const s = syncNow();
  assert.equal(s.color, undefined);
  assert.deepEqual(s.classes, []);
  assert.equal(s.badge, undefined);

  // Switching away afterward still stays uncoloured
  blueprintPaneVisible = false;
  assert.equal(syncNow().color, undefined);
});

test('Blueprint error in background shows red, clears on foreground view, returns on next error, and combines with Chat taskbar counts', () => {
  mockChatModels = [
    // Temporary Blueprint draft ChatModel must be ignored even if present in chatModels.
    { sessionResource: 'vscode-chat-session://local/bp-draft', _ocTemporaryState: {}, timing: { created: Date.now() + 400, lastRequestEnded: Date.now() + 400 }, getRequests: () => [{ id: 'r_draft', response: { isComplete: true } }] }
  ];
  const chatRunning = {
    resource: 'vscode-chat-session://local/chat-1',
    status: BLUEPRINT_STATUS_IN_PROGRESS,
    timing: { created: Date.now() + 400, lastRequestStarted: Date.now() + 400 },
    isArchived: () => false,
    isRead: () => false,
    setRead: () => {}
  };
  mockChatSessions = [chatRunning];
  blueprintPaneVisible = false;
  mockWindow._focused = true;

  const now = Date.now() + 500;
  const project = {
    id: 'bp_err_1',
    goal: '错误处理测试',
    nodes: [{ id: 'n1', kind: 'direct', state: 'running' }],
    created: now,
    lastRequestStarted: now,
    lastRequestEnded: 0,
    runSeq: 1
  };
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  // Chat yellow + Blueprint yellow -> taskbar yellow count = 2
  let s = syncNow();
  assert.equal(s.color, 'yellow');
  assert.equal(s.badge?.count, 2);
  assert.match(s.badge?.description || '', /2 个对话正在进行/);

  // Blueprint fails -> tab turns red; taskbar prioritizes red over Chat's yellow!
  project.nodes[0].state = 'error';
  project.lastRequestEnded = now + 100;
  project.lastOutcome = 'error';
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  s = syncNow();
  assert.equal(s.color, 'red');
  assert.equal(s.badge?.count, 1);
  assert.match(s.badge?.description || '', /1 个对话出错/);

  // User views Blueprint in foreground -> Blueprint red clears; taskbar drops back to Chat's yellow count = 1
  blueprintPaneVisible = true;
  activeEditorChanged.fire();
  s = syncNow();
  assert.equal(s.color, undefined);
  assert.equal(s.badge?.count, 1);
  assert.match(s.badge?.description || '', /1 个对话正在进行/);

  // User switches away and a NEW failure happens (runSeq advances) -> red comes back!
  blueprintPaneVisible = false;
  project.runSeq = 2;
  project.lastRequestEnded = now + 200;
  setBlueprintStatus({ panelOpen: true, session: computeBlueprintSessionState({ current: project }) });
  s = syncNow();
  assert.equal(s.color, 'red');

  // Closing Blueprint panel clears taskbar red cleanly (no orphaned badge)
  mockChatSessions = [];
  setBlueprintStatus({ panelOpen: false, session: null });
  s = syncNow();
  assert.equal(s.color, undefined);
  assert.equal(s.badge, undefined);
});

test('source update suppresses Blueprint tint and spinner identically to Chat', () => {
  mockChatSessions = [];
  mockChatModels = [];
  blueprintPaneVisible = false;
  const now = Date.now() + 800;
  setBlueprintStatus({
    panelOpen: true,
    session: computeBlueprintSessionState({
      current: { id: 'bp_upd', goal: '更新中', nodes: [{ id: 'n1', state: 'running' }], created: now, lastRequestStarted: now, runSeq: 1 }
    })
  });
  assert.equal(syncNow().color, 'yellow');

  globalThis.__ocSourceUpdateActive = true;
  try {
    const s = syncNow();
    assert.equal(s.color, undefined);
    assert.equal(s.running, false);
    assert.equal(s.badge, undefined);
  } finally {
    globalThis.__ocSourceUpdateActive = false;
  }
});

test('webview frontend no longer uses separate allde.blueprintStatus tint shortcut and fixes projectState priority', () => {
  const bpJs = fs.readFileSync(path.join(root, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js'), 'utf8');
  const wfJs = fs.readFileSync(path.join(root, 'recovered/standalone/resources/app/extensions/allde/media/task-workbench/workflows.js'), 'utf8');
  assert.ok(!bpJs.includes('reportTint'), 'blueprint.js should not report tint separately from iframe');
  assert.ok(!wfJs.includes('allde.blueprintStatus'), 'workflows.js should not post allde.blueprintStatus');
  const fnStart = bpJs.indexOf('function projectState()');
  const fnBody = bpJs.slice(fnStart, bpJs.indexOf('function updateTab', fnStart));
  assert.ok(fnBody.indexOf("'review'") < fnBody.indexOf("'error'"), 'review must outrank error in projectState()');
  assert.ok(fnBody.indexOf("'running'") < fnBody.indexOf("'error'"), 'running must outrank error in projectState()');
  assert.ok(fnBody.indexOf("'stopping'") < fnBody.indexOf("'error'"), 'stopping must outrank error in projectState()');
});

test.after(() => {
  badgeController.dispose();
  blueprintInput.dispose();
});

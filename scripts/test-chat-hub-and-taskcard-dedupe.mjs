import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import Module, { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wbDir = path.join(root, 'recovered', 'esm', '027-workbench.desktop.main.js');

const localStorageMap = new Map();
const mockWindow = {
  devicePixelRatio: 1,
  _focused: true,
  document: {
    visibilityState: 'visible',
    hasFocus: () => true,
    getElementById: () => null,
    createElement: (tag) => {
      if (tag === 'canvas') {
        return { width: 16, height: 16, getContext: () => ({ putImageData: () => {} }), toDataURL: () => 'data:image/png;base64,MOCK' };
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
  localStorage: {
    getItem: (k) => localStorageMap.get(k) ?? null,
    setItem: (k, v) => localStorageMap.set(k, String(v)),
    removeItem: (k) => localStorageMap.delete(k)
  }
};
mockWindow.document.defaultView = mockWindow;
globalThis.ImageData = class ImageData {
  constructor(data, w, h) { this.data = data; this.width = w; this.height = h; }
};
globalThis.__TEST_MOCK_WIN = mockWindow;

const mockStubs = {
  './module-0000.mjs': `export const __decorateClass = (_, target) => target; export const __decorateParam = () => () => {};`,
  './module-0001.mjs': `export const localize = (_k, fb) => fb || 'Chat';`,
  './module-0002.mjs': `export const mainWindow = globalThis.__TEST_MOCK_WIN;`,
  './module-0012.mjs': `
    export class Disposable {
      constructor() { this._store = { add: (d) => d }; this._ds = []; }
      _register(d) { if (d) this._ds.push(d); return d; }
      dispose() { for (const d of this._ds.splice(0)) d?.dispose?.(); }
    }
    export const toDisposable = (fn) => ({ dispose: fn });
  `,
  './module-0017.mjs': `
    export class Emitter {
      constructor() { this._ls = new Set(); this.event = (fn) => { this._ls.add(fn); return { dispose: () => this._ls.delete(fn) }; }; }
      fire(v) { for (const fn of [...this._ls]) fn(v); }
      dispose() { this._ls.clear(); }
    }
  `,
  './module-0032.mjs': `
    export const URI = {
      parse: (s) => ({ scheme: String(s).split(':')[0], fsPath: String(s).replace(/^file:\\/\\//, ''), path: String(s), toString: () => String(s) }),
      revive: (v) => v
    };
  `,
  './module-0034.mjs': `
    export const joinPath = (base, ...parts) => {
      const b = typeof base === 'string' ? base : base.path;
      const p = [b, ...parts].join('/').replace(/\\/+/g, '/');
      return { path: p, fsPath: p, toString: () => p };
    };
    export const basename2 = (u) => String(u?.path ?? u).split('/').pop() || '';
    export const dirname2 = (u) => { const s = String(u?.path ?? u); const p = s.slice(0, s.lastIndexOf('/')) || '/'; return { path: p, fsPath: p, toString: () => p }; };
    export const isEqual2 = (a, b) => String(a?.path ?? a) === String(b?.path ?? b);
  `,
  './module-0036.mjs': `
    export class Sequencer {
      constructor() { this._p = Promise.resolve(); }
      queue(fn) { this._p = this._p.then(fn, fn); return this._p; }
    }
  `,
  './module-0038.mjs': `
    export const VSBuffer = {
      fromString: (s) => ({ value: Buffer.from(String(s)), byteLength: Buffer.byteLength(String(s)), toString: () => String(s) })
    };
  `,
  './module-0052.mjs': `export const autorun = () => ({ dispose() {} });`,
  './module-0075.mjs': `export const getWindows = () => [{ window: globalThis.__TEST_MOCK_WIN }]; export const onDidRegisterWindow = () => ({ dispose() {} });`,
  './module-0087.mjs': `export const ICommandService = Symbol('ICommandService'); export const CommandsRegistry = { registerCommand: () => ({ dispose() {} }) };`,
  './module-0093.mjs': `export const ITelemetryService = Symbol('ITelemetryService');`,
  './module-0094.mjs': `export const toErrorMessage = (e) => String(e?.message || e);`,
  './module-0095.mjs': `export const ILogService = Symbol('ILogService');`,
  './module-0132.mjs': `export const IConfigurationService = Symbol('IConfigurationService');`,
  './module-0265.mjs': `export const revive = (v) => v;`,
  './module-0267.mjs': `export const IDialogService = Symbol('IDialogService');`,
  './module-0269.mjs': `export const IFileService = Symbol('IFileService'); export const toFileOperationResult = () => 1;`,
  './module-0272.mjs': `export const IOpenerService = Symbol('IOpenerService');`,
  './module-0462.mjs': `export class MarkdownString { constructor(v) { this.value = v; } }`,
  './module-0508.mjs': `export const IEnvironmentService = Symbol('IEnvironmentService');`,
  './module-0509.mjs': `export const IWorkspaceContextService = Symbol('IWorkspaceContextService'); export const isEmptyWorkspaceIdentifier = () => true;`,
  './module-0511.mjs': `export const IUserDataProfilesService = Symbol('IUserDataProfilesService');`,
  './module-0512.mjs': `export const IStorageService = Symbol('IStorageService');`,
  './module-0868.mjs': `export const ILifecycleService = Symbol('ILifecycleService');`,
  './module-0870.mjs': `export const WorkbenchPhase = { Eventually: 4 }; export const registerWorkbenchContribution2 = () => {};`,
  './module-0934.mjs': `export const IEditorService = Symbol('IEditorService');`,
  './module-0961.mjs': `
    export const LocalChatSessionUri = {
      forSession: (id) => ({ scheme: 'vscode-chat-session', path: '/local/' + id, toString: () => 'vscode-chat-session://local/' + Buffer.from(id).toString('base64url') }),
      parseLocalSessionId: (u) => {
        const s = String(u?.toString?.() ?? u ?? '');
        const m = /^vscode-chat-session:\\/\\/local\\/([A-Za-z0-9_=-]+)$/.exec(s);
        if (m) return Buffer.from(m[1], 'base64url').toString('utf8');
        return u?.path?.startsWith('/local/') ? u.path.slice(7) : undefined;
      },
      isLocalSession: (u) => String(u?.toString?.() ?? u ?? '').startsWith('vscode-chat-session://local/')
    };
    export const getChatSessionStorageResource = (root2, id, ext) => {
      const p = (typeof root2 === 'string' ? root2 : root2.path) + '/' + id + ext;
      return { path: p, fsPath: p, toString: () => p };
    };
  `,
  './module-0972.mjs': `export const IChatService = Symbol('IChatService');`,
  './module-0981.mjs': `export const IChatWidgetService = Symbol('IChatWidgetService');`,
  './module-1117.mjs': `export const IHostService = Symbol('IHostService');`,
  './module-1188.mjs': `export const awaitStatsForSession = async () => undefined; export const currentSessionStats = () => undefined;`,
  './module-1193.mjs': `
    export class ChatModel {}
    export const firstChatTitleLine = (s) => typeof s === 'string' ? s.trim().split(/\\r?\\n/)[0] : '';
    export const normalizeSerializableChatData = (v) => v;
  `,
  './module-1314.mjs': `export const IWorkspaceEditingService = Symbol('IWorkspaceEditingService');`,
  './module-1464.mjs': `export const IAgentSessionsService = Symbol('IAgentSessionsService');`,
  './module-2499.mjs': `export const stringifyEntryWithFallback = (v) => JSON.stringify(v);`,
  './module-2500.mjs': `
    export class ChatSessionOperationLog {
      read(buf) { return JSON.parse(Buffer.isBuffer(buf) ? buf.toString('utf8') : String(buf?.toString?.() ?? buf)); }
      createInitialFromSerialized(s) { const str = JSON.stringify(s); return { value: Buffer.from(str), byteLength: Buffer.byteLength(str), toString: () => str }; }
    }
  `,
  './module-2591.mjs': `export const INativeHostService = Symbol('INativeHostService');`,
  './allde-round-preview.mjs': `export const roundVisible = () => false; export const syncedRoundRead = () => undefined;`
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL && context.parentURL.includes('027-workbench.desktop.main.js') && mockStubs[specifier]) {
      return { shortCircuit: true, url: `mock-dedupe://${specifier.slice(2)}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith('mock-dedupe://')) {
      const key = './' + url.slice('mock-dedupe://'.length);
      return { shortCircuit: true, format: 'module', source: mockStubs[key] };
    }
    return nextLoad(url, context);
  }
});

const realRequire = createRequire(import.meta.url);
Module._load = ((orig) => function (request, parent, isMain) {
  if (request === 'vscode') return {};
  return orig.call(this, request, parent, isMain);
})(Module._load);
globalThis.require = realRequire;

const { ChatSessionStore } = await import(pathToFileURL(path.join(wbDir, 'module-2501.mjs')).href);
const { AllDeChatTaskbarBadge, selectReplyTasksForTurn } = await import(pathToFileURL(path.join(wbDir, 'allde-chat-taskbar-badge.mjs')).href);
const { ModelRequestTimeoutController } = await import(pathToFileURL(path.join(root, 'recovered', 'esm', '002-agent-host.js', 'module-0029.mjs')).href);
const { BridgeTaskStore } = await import(pathToFileURL(path.join(root, 'recovered', 'esm', '000-extension.js', 'module-0144.mjs')).href);

function createInMemoryFileService() {
  const files = new Map();
  let clock = 1_700_000_000_000;
  const norm = (u) => String(u?.path ?? u).replace(/\/+/g, '/');
  const write = (p, text, mtime = (clock += 100)) => {
    const str = typeof text === 'string' ? text : JSON.stringify(text);
    files.set(norm(p), { content: str, mtime, size: Buffer.byteLength(str) });
  };
  return {
    files,
    write,
    exists: async (u) => files.has(norm(u)),
    del: async (u) => { files.delete(norm(u)); },
    createFolder: async () => {},
    watch: () => ({ dispose() {} }),
    onDidFilesChange: () => ({ dispose() {} }),
    readFile: async (u) => {
      const rec = files.get(norm(u));
      if (!rec) {
        const err = new Error('ENOENT: ' + norm(u));
        err.code = 'FileNotFound';
        throw err;
      }
      return { value: Buffer.from(rec.content, 'utf8') };
    },
    writeFile: async (u, buf) => {
      const str = typeof buf?.toString === 'function' ? buf.toString() : String(buf);
      write(norm(u), str);
    },
    resolve: async (u) => {
      const dir = norm(u);
      if (files.has(dir)) {
        const f = files.get(dir);
        return { isDirectory: false, mtime: f.mtime, size: f.size, resource: { path: dir, fsPath: dir, toString: () => dir } };
      }
      const prefix = dir.endsWith('/') ? dir : dir + '/';
      const children = [];
      for (const [k, f] of files.entries()) {
        if (!k.startsWith(prefix)) continue;
        const rest = k.slice(prefix.length);
        if (!rest || rest.includes('/')) continue;
        children.push({
          name: rest,
          isDirectory: false,
          mtime: f.mtime,
          size: f.size,
          resource: { path: k, fsPath: k, toString: () => k }
        });
      }
      return { isDirectory: true, children };
    }
  };
}

function makeChatSessionStore(fsMock) {
  const storageMap = new Map();
  const store = Object.create(ChatSessionStore.prototype);
  store.fileService = fsMock;
  store.environmentService = { appSharedDataHome: { path: '/app/shared-data', toString: () => '/app/shared-data' } };
  store.logService = { info() {}, warn() {}, error() {}, trace() {} };
  store.storageService = {
    get: (k) => storageMap.get(k),
    store: (k, v) => storageMap.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  };
  store.configurationService = { getValue: (k) => k === 'chat.useLogSessionStorage' ? true : undefined };
  store.storageRoot = { path: '/app/user-data/User/globalStorage/emptyWindowChatSessions', toString: () => '/app/user-data/User/globalStorage/emptyWindowChatSessions' };
  store.storeQueue = { queue: (fn) => Promise.resolve().then(fn) };
  store.shuttingDown = false;
  store.ocDeleted = new Set();
  store.ocDeletedAt = new Map();
  store._ocSelfWriteAt = new Map();
  store._ocLocalGeneratingIds = new Set();
  store._ocLatestHubSnapshots = new Map();
  store._ocHubResourceBySessionId = new Map();
  store._ocHubFileState = new Map();
  store._ocWinFileState = new Map();
  store._ocSessionFileState = new Map();
  store._ocPrevStreamingHubKeys = new Set();
  store._ocSharedMetaMtime = 0;
  store._ocSharedMetaSize = -1;
  store._ocHubMetaCacheLoaded = false;
  store._ocHubMetaCacheDirty = false;
  store._ocSyncPollRunning = false;
  store.indexCache = { version: 1, entries: {} };
  store.internalGetIndex = () => store.indexCache;
  store._onDidChangeSharedIndex = { fire() {} };
  store.reportError = () => {};
  return store;
}

test('ChatSessionStore purges legacy poisoned _hub-meta-cache.v1.json and never treats local window Hub writes as remote streaming', async () => {
  const fsMock = createInMemoryFileService();
  const store = makeChatSessionStore(fsMock);
  const sessionId = 'e183a031-8005-4d18-9d2a-e99918f42ea0';
  const sessionRes = `vscode-chat-session://local/${Buffer.from(sessionId).toString('base64url')}`;
  const hubKey = 'fdeab5ebd4dd7a1ec0e17fc20721ebeb3c180ca5107dced18504d25d2df5733c';
  const localWinId = '11111111-2222-4333-8444-555555555555';

  globalThis.__ocLocalHubWindowId = localWinId;
  globalThis.__ocLocalOwnedHubFiles = new Map();
  globalThis.__ocLocalOwnedSessionIds = new Map();

  // Seed a poisoned v1 cache on disk (the exact bug condition from previous versions).
  fsMock.write('/app/user-data/User/globalStorage/emptyWindowChatSessions/_hub-meta-cache.v1.json', {
    version: 1,
    files: {
      [`${hubKey}.json`]: {
        mtime: 1_700_000_050_000,
        size: 999,
        meta: { sessionId, active: true, generating: true, hasData: true, empty: false, recSeq: 112, updatedMs: 1_700_000_010_000, lastMsgMs: 1_700_000_010_000 }
      }
    }
  }, 1_700_000_050_000);

  // Local window heartbeat lists hubKey as active during streaming.
  fsMock.write(`/app/shared-data/workspace-hub/windows/${localWinId}.json`, {
    version: 1,
    windowId: localWinId,
    updatedAt: Date.now(),
    activeChats: [hubKey]
  }, Date.now());

  // Mid-stream partial Hub snapshot (12 steps, no final answer yet, active: true).
  const partialData = {
    version: 3,
    sessionId,
    creationDate: 1_700_000_000_000,
    lastMessageDate: 1_700_000_010_000,
    requests: [{
      requestId: 'request_turn_2',
      message: { text: '你到底在干什么呢，到现在都没开始搜' },
      timestamp: 1_700_000_005_000,
      response: [{ kind: 'toolInvocationSerialized', toolId: 'web_search', isComplete: true }]
    }]
  };
  fsMock.write(`/app/shared-data/workspace-hub/chats/${hubKey}.json`, {
    version: 1,
    key: hubKey,
    sessionId,
    sessionResource: sessionRes,
    ownerWindowId: localWinId,
    revision: 112,
    active: true,
    updatedAt: 1_700_000_010_000,
    lastMessageAt: 1_700_000_010_000,
    title: '下载动漫共和国官方最新版',
    data: partialData
  }, 1_700_000_010_000);

  // Poll while streaming (even before __ocLocalOwnedHubFiles was populated).
  await store.ocPollExternalSessions();
  assert.equal(fsMock.files.has('/app/user-data/User/globalStorage/emptyWindowChatSessions/_hub-meta-cache.v1.json'), false);
  assert.equal(store.ocGetLatestExternalSnapshot(sessionId), undefined);

  // Turn 2 finishes: writes completed .jsonl on disk and finished Hub record (active: false).
  const completedData = {
    version: 3,
    sessionId,
    creationDate: 1_700_000_000_000,
    lastMessageDate: 1_700_000_060_000,
    requests: [{
      requestId: 'request_turn_2',
      message: { text: '你到底在干什么呢，到现在都没开始搜' },
      timestamp: 1_700_000_005_000,
      responseTimestamp: 1_700_000_060_000,
      modelState: { value: 1, completedAt: 1_700_000_060_000 },
      result: { metadata: { allde: true } },
      response: ['已完成安装包下载与 SHA256 校验，文件保存在 Downloads 目录。']
    }]
  };
  fsMock.write(`/app/user-data/User/globalStorage/emptyWindowChatSessions/${sessionId}.jsonl`, completedData, 1_700_000_060_000);
  fsMock.write(`/app/shared-data/workspace-hub/chats/${hubKey}.json`, {
    version: 1,
    key: hubKey,
    sessionId,
    sessionResource: sessionRes,
    ownerWindowId: localWinId,
    revision: 145,
    active: false,
    updatedAt: 1_700_000_060_000,
    lastMessageAt: 1_700_000_060_000,
    title: '下载动漫共和国官方最新版',
    data: completedData
  }, 1_700_000_060_000);

  store._ocMarkLocalGenerating(sessionId, false);
  await store.ocPollExternalSessions();

  // Even if a stale remote snapshot somehow existed in memory, readSession must NOT let it override a completed turn on disk.
  store._ocLatestHubSnapshots.set(sessionId, {
    data: partialData,
    updatedMs: 1_700_000_010_000,
    sequence: 112,
    isRemoteStreaming: true,
    title: '下载动漫共和国官方最新版'
  });
  globalThis.__ocLocalOwnedSessionIds.delete(sessionId);

  const restored = await store.readSession(sessionId);
  assert.ok(restored?.value);
  const lastReq = restored.value.requests.at(-1);
  assert.equal(lastReq.modelState.value, 1);
  assert.equal(lastReq.response[0].value, '已完成安装包下载与 SHA256 校验，文件保存在 Downloads 目录。');
});

test('ModelRequestTimeoutController enforces totalMs deadline even when periodic stream chunks reset idleTimer', async () => {
  const ctrl = new ModelRequestTimeoutController({ firstTokenMs: 500, idleMs: 500, totalMs: 60 }, 1, undefined);
  ctrl.markFirstToken();
  const keepAlive = setInterval(() => ctrl.markActivity(), 15);
  try {
    await new Promise((resolve) => setTimeout(resolve, 110));
    assert.equal(ctrl.signal.aborted, true);
    assert.equal(ctrl.signal.reason?.timeoutKind, 'total');
  } finally {
    clearInterval(keepAlive);
    ctrl.dispose();
  }
});

test('selectReplyTasksForTurn deletes old task card from earlier turns and replyTaskCache even when Turn 1 renders before Turn 2', () => {
  localStorageMap.clear();
  const sessKey = 'vscode-chat-session://local/conv-dedupe';
  const requestOrder = new Map([['req_1', 0], ['req_2', 1]]);

  let now = 10_000;
  const store = new BridgeTaskStore(24, () => now);
  const owner = 'native-chat:aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb';

  // Turn 1 creates and finishes card 17962175, caching it under req_1.
  store.noteChatRequest(owner, 'req_1', sessKey);
  const t1Card = store.update(owner, [
    { id: '1', title: '搜索官方源', status: 'completed' },
    { id: '2', title: '下载安装包', status: 'completed' },
    { id: '3', title: '校验文件完整性并交付路径', status: 'completed' }
  ], { new_task: true, task_title: '寻找并下载正版动漫共和国最新版', lifecycle: 'completed' });
  store.finishNativeChat(owner, t1Card.id, t1Card.revision, true, 'req_1');

  const cache = {};
  const snap1 = store.snapshot();
  const res1Initial = selectReplyTasksForTurn({
    sessKey,
    requestId: 'req_1',
    snapTasks: snap1.tasks,
    replyArchive: snap1.replyArchive,
    cache,
    requestOrder
  });
  assert.equal(res1Initial.list.length, 1);
  cache.req_1 = { tasks: res1Initial.list, sig: JSON.stringify(res1Initial.list), at: now };

  // Turn 2 reopens and finishes the SAME task card (same id).
  now += 5000;
  store.noteChatRequest(owner, 'req_2', sessKey);
  store.update(owner, [
    { id: '1', title: '搜索官方源', status: 'completed' },
    { id: '2', title: '下载安装包', status: 'in_progress' },
    { id: '3', title: '校验文件完整性并交付路径', status: 'pending' }
  ], { task_id: t1Card.id, lifecycle: 'running' });
  store.update(owner, [
    { id: '1', title: '搜索官方源', status: 'completed' },
    { id: '2', title: '下载安装包', status: 'completed' },
    { id: '3', title: '校验文件完整性并交付路径', status: 'completed' }
  ], { task_id: t1Card.id, lifecycle: 'completed' });
  store.finishNativeChat(owner, t1Card.id, store.tasks.get(t1Card.id).revision, true, 'req_2');

  const snap2 = store.snapshot();
  // DOM renders in top-to-bottom order: req_1 FIRST, req_2 SECOND!
  const turn1After = selectReplyTasksForTurn({
    sessKey,
    requestId: 'req_1',
    snapTasks: snap2.tasks,
    replyArchive: snap2.replyArchive,
    cache,
    requestOrder
  });
  const turn2After = selectReplyTasksForTurn({
    sessKey,
    requestId: 'req_2',
    snapTasks: snap2.tasks,
    replyArchive: snap2.replyArchive,
    cache,
    requestOrder
  });

  assert.equal(turn1After.list.length, 0, 'Old card in Turn 1 must be removed immediately');
  assert.equal(cache.req_1, undefined, 'Stale cached card in Turn 1 must be evicted from cache');
  assert.equal(turn2After.list.length, 1, 'Newest card must render in Turn 2');
  assert.equal(turn2After.list[0].id, t1Card.id);
});

test('AllDeChatTaskbarBadge clears legacy v1/v2 replyTaskCache keys and keeps distinct task cards in their own turns', () => {
  localStorageMap.clear();
  localStorageMap.set('allde.chat.replyTaskCache.v1', '{"req_old":{"tasks":[{"id":"dup"}]}}');
  localStorageMap.set('allde.chat.replyTaskCache.v2', '{"req_1":{"tasks":[{"id":"dup"}]}}');

  const badge = Object.create(AllDeChatTaskbarBadge.prototype);
  badge._replyTaskCache = undefined;
  const loaded = badge._loadReplyTaskCache();
  assert.deepEqual(loaded, {});
  assert.equal(localStorageMap.has('allde.chat.replyTaskCache.v1'), false);
  assert.equal(localStorageMap.has('allde.chat.replyTaskCache.v2'), false);
});

test('ChatSessionStore recovers empty disk session from Hub even when cached/owned by same window and self-heals disk', async () => {
  const fsMock = createInMemoryFileService();
  const store = makeChatSessionStore(fsMock);
  const sessionId = '7f3df6e5-0a84-4954-8e82-4a2a57855d5d';
  const sessionRes = `vscode-chat-session://local/${Buffer.from(sessionId).toString('base64url')}`;
  const hubKey = '33a9c90448b0f5ad2a98153cc2bfb74ce24137640f69276af530686c5eac3e49';
  const localWinId = '31ce992d-8de8-4a14-b0d2-ca0827a35974';

  globalThis.__ocLocalHubWindowId = localWinId;
  globalThis.__ocLocalOwnedHubFiles = new Map();
  globalThis.__ocLocalOwnedSessionIds = new Map([[sessionId, { at: 1_797_959_923_965, active: false }]]);

  const hubPath = `/app/shared-data/workspace-hub/chats/${hubKey}.json`;
  const hubRecord = {
    version: 1,
    sessionId,
    sessionResource: sessionRes,
    ownerWindowId: localWinId,
    revision: 4,
    active: false,
    deleted: false,
    updatedAt: 1_797_959_923_965,
    lastMessageAt: 1_797_959_923_964,
    title: 'hi',
    data: {
      version: 3,
      sessionId,
      creationDate: 1_797_959_908_830,
      initialLocation: 'panel',
      requests: [{
        requestId: 'request_86f0844a',
        timestamp: 1_797_959_915_324,
        message: { text: 'hi', parts: [{ kind: 'text', text: 'hi' }] },
        response: [{ value: 'Hi！有什么可以帮你的吗？' }],
        modelState: { value: 1, completedAt: 1_797_959_923_964 },
        modelId: 'allde/test-model'
      }]
    }
  };
  fsMock.write(hubPath, hubRecord, 1_797_959_923_967);

  // Simulate _hub-meta-cache.v2.json already matching hub mtime/size (post-restart state where poll skips unchanged files)
  const hubFileEntry = fsMock.files.get(hubPath);
  fsMock.write('/app/user-data/User/globalStorage/emptyWindowChatSessions/_hub-meta-cache.v2.json', {
    version: 2,
    files: {
      [`${hubKey}.json`]: {
        mtime: hubFileEntry.mtime,
        size: hubFileEntry.size,
        meta: {
          sessionId,
          ownerWindowId: localWinId,
          deleted: false,
          hasData: true,
          empty: false,
          updatedMs: 1_797_959_923_965,
          lastMsgMs: 1_797_959_923_964,
          recSeq: 4,
          active: false,
          generating: false,
          rawTitle: 'hi'
        }
      }
    }
  });

  // Corrupted disk .jsonl has requests: [] and a NEWER mtime than the Hub file, plus customTitle & inputState
  const diskPath = `/app/user-data/User/globalStorage/emptyWindowChatSessions/${sessionId}.jsonl`;
  fsMock.write(diskPath, {
    version: 3,
    creationDate: 1_797_959_908_830,
    customTitle: '简单问候',
    initialLocation: 'panel',
    sessionId,
    requests: [],
    inputState: { inputText: '', selectedModel: { identifier: 'allde/test-model' } }
  }, 1_797_959_957_289);

  store.indexCache.entries[sessionId] = {
    sessionId,
    title: 'hi',
    lastMessageDate: 1_797_959_923_964,
    isEmpty: false,
    isExternal: false
  };

  await store.ocPollExternalSessions();
  // Even though poll skipped the unchanged cached file AND it belonged to localWinId, readSession must recover it!
  const restored = await store.readSession(sessionId);
  assert.ok(restored?.value, 'readSession must return recovered session data');
  assert.equal(restored.value.requests.length, 1, 'readSession must recover the 1 request from Hub');
  assert.equal(restored.value.requests[0].requestId, 'request_86f0844a');
  assert.equal(restored.value.customTitle, '简单问候', 'recovery must preserve customTitle from disk');
  assert.equal(restored.value.inputState?.selectedModel?.identifier, 'allde/test-model', 'recovery must preserve inputState from disk');

  // Verify disk .jsonl was immediately self-healed!
  const healedRaw = JSON.parse(fsMock.files.get(diskPath).content);
  assert.equal(healedRaw.requests.length, 1, 'disk .jsonl must be self-healed with recovered request');
  assert.equal(healedRaw.requests[0].requestId, 'request_86f0844a');
  assert.equal(await store.ocHasStoredRequests(sessionId), true);
});

test('ChatSessionStore ignores disposed models in writeSession/updateAndFlushIndexSync and never overwrites non-empty disk sessions with empty requests', async () => {
  const fsMock = createInMemoryFileService();
  const store = makeChatSessionStore(fsMock);
  const sessionId = '3635c504-b5b8-4daa-a17a-f53616047b93';
  const diskPath = `/app/user-data/User/globalStorage/emptyWindowChatSessions/${sessionId}.jsonl`;
  const goodPayload = {
    version: 3,
    sessionId,
    requests: [{ requestId: 'request_33608fe4', message: { text: 'hi' } }]
  };
  fsMock.write(diskPath, goodPayload, 1_797_959_915_500);
  store.indexCache.entries[sessionId] = {
    sessionId,
    title: 'hi',
    lastMessageDate: 1_797_959_915_288,
    isEmpty: false,
    isExternal: false
  };

  // 1. Disposed model queued behind disposal must be completely ignored
  const disposedModel = {
    sessionId,
    sessionResource: { toString: () => `vscode-chat-session://local/${Buffer.from(sessionId).toString('base64url')}` },
    _isDisposed: true,
    _store: { isDisposed: true },
    getRequests: () => [],
    inputModel: { state: { get: () => ({}) }, toJSON: () => ({}) },
    lastMessageDate: 1_797_959_877_987,
    timing: { created: 1_797_959_877_987, updated: 1_797_959_877_987 },
    initialLocation: 'panel',
    title: ''
  };
  await store.writeSession(disposedModel);
  store.updateAndFlushIndexSync([disposedModel], []);
  assert.equal(JSON.parse(fsMock.files.get(diskPath).content).requests.length, 1, 'disposed model must NOT overwrite disk .jsonl');
  assert.equal(store.indexCache.entries[sessionId].isEmpty, false, 'disposed model must NOT overwrite index isEmpty');

  // 2. Non-disposed but empty session object must NOT overwrite non-empty disk file
  const emptySnapshot = {
    sessionId,
    requests: [],
    creationDate: 1_797_959_877_987,
    initialLocation: 'panel'
  };
  await store.writeSession(emptySnapshot);
  assert.equal(JSON.parse(fsMock.files.get(diskPath).content).requests.length, 1, 'empty snapshot must NOT clobber non-empty disk .jsonl');

  // 3. Truly empty ghost session (no disk requests and no Hub requests, even with stale index isEmpty:false) must return false from ocHasStoredRequests
  const ghostId = '11111111-1111-4111-8111-111111111111';
  fsMock.write(`/app/user-data/User/globalStorage/emptyWindowChatSessions/${ghostId}.jsonl`, { version: 3, sessionId: ghostId, requests: [] });
  store.indexCache.entries[ghostId] = { sessionId: ghostId, title: 'ghost', lastMessageDate: 1_797_959_900_000, isEmpty: false, isExternal: false };
  assert.equal(await store.ocHasStoredRequests(ghostId), false, 'ghost session with neither disk nor Hub requests must return false so it does not loop disappear/reappear');
});

test('Static guardrails: ChatModel.dispose marks _isDisposed and ChatService auto-persist drops disposed models in both workbench and sessions bundles', () => {
  for (const [bundle, modelFile, svcFile, storeFile] of [
    ['027-workbench.desktop.main.js', 'module-1193.mjs', 'module-2506.mjs', 'module-2501.mjs'],
    ['018-sessions.desktop.main.js', 'module-1193.mjs', 'module-2480.mjs', 'module-2475.mjs']
  ]) {
    const dir = path.join(root, 'recovered', 'esm', bundle);
    const modelSrc = fs.readFileSync(path.join(dir, modelFile), 'utf8');
    const svcSrc = fs.readFileSync(path.join(dir, svcFile), 'utf8');
    const storeSrc = fs.readFileSync(path.join(dir, storeFile), 'utf8');
    assert.ok(modelSrc.includes('dispose() {\n    this._isDisposed = true;'), `${bundle}/${modelFile} must mark _isDisposed at start of ChatModel.dispose()`);
    assert.ok(svcSrc.includes('this._ocDirtyLocal?.delete(model)'), `${bundle}/${svcFile} must evict disposed model from _ocDirtyLocal`);
    assert.ok(svcSrc.includes('session._isDisposed || session._store?.isDisposed'), `${bundle}/${svcFile} must reject disposed models in shouldStoreSession`);
    assert.ok(storeSrc.includes('session._isDisposed || session._store?.isDisposed || session.isDeleted'), `${bundle}/${storeFile} must reject disposed models in writeSession and updateAndFlushIndexSync`);
    assert.ok(storeSrc.includes('skip overwriting non-empty chat session'), `${bundle}/${storeFile} must refuse overwriting non-empty disk session with empty requests`);
  }
});

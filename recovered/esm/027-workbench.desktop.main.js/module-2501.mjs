// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/model/chatSessionStore.ts
import { olderActivity, sessionModelLabel, snapshotActivity } from "./allde-session-activity.mjs";
import { Disposable } from "./module-0012.mjs";
import { Sequencer } from "./module-0036.mjs";
import { basename2, dirname2, isEqual2, joinPath } from "./module-0034.mjs";
import { Emitter } from "./module-0017.mjs";
import { localize } from "./module-0001.mjs";
import { IWorkspaceContextService, isEmptyWorkspaceIdentifier } from "./module-0509.mjs";
import { IFileService, toFileOperationResult } from "./module-0269.mjs";
import { URI } from "./module-0032.mjs";
import { LocalChatSessionUri, getChatSessionStorageResource } from "./module-0961.mjs";
import { stringifyEntryWithFallback } from "./module-2499.mjs";
import { VSBuffer } from "./module-0038.mjs";
import { revive } from "./module-0265.mjs";
import { ChatModel, firstChatTitleLine, normalizeSerializableChatData } from "./module-1193.mjs";
import { ChatSessionOperationLog } from "./module-2500.mjs";
import { toErrorMessage } from "./module-0094.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IEnvironmentService } from "./module-0508.mjs";
import { ILogService } from "./module-0095.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IStorageService } from "./module-0512.mjs";
import { ILifecycleService } from "./module-0868.mjs";
import { IUserDataProfilesService } from "./module-0511.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IWorkspaceEditingService } from "./module-1314.mjs";
import { IDialogService } from "./module-0267.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { awaitStatsForSession, currentSessionStats } from "./module-1188.mjs";


// src/vs/workbench/contrib/chat/common/model/chatSessionStore.ts
function ocStubSessionSelectedModel(modelId, modelLabel) {
  if (typeof modelId !== "string" || !modelId.trim()) return void 0;
  const identifier = modelId.trim();
  const slash = identifier.indexOf("/");
  const vendor = slash > 0 ? identifier.slice(0, slash) : "allde";
  const rawId = slash > 0 ? identifier.slice(slash + 1) : identifier;
  let fallbackName = typeof modelLabel === "string" && modelLabel.trim() ? modelLabel.trim() : "";
  if (!fallbackName) {
    const sep = rawId.indexOf("::");
    let tail = sep >= 0 ? rawId.slice(sep + 2) : rawId;
    try { tail = decodeURIComponent(tail); } catch {}
    fallbackName = tail || identifier;
  }
  return {
    identifier,
    metadata: {
      extension: { value: "allde.allde", _lower: "allde.allde" },
      name: fallbackName,
      id: rawId,
      vendor,
      version: "1",
      family: rawId,
      maxInputTokens: 128e3,
      maxOutputTokens: 16384,
      isUserSelectable: true,
      isDefaultForLocation: {},
      modelPickerCategory: void 0,
      capabilities: { agentMode: true, toolCalling: true }
    }
  };
}
function ocBackfillSessionInputState(chatData, fallbackInputState) {
  if (!chatData || typeof chatData !== "object") return chatData;
  if (!chatData.inputState && fallbackInputState && typeof fallbackInputState === "object") {
    chatData.inputState = fallbackInputState;
  }
  if (!chatData.inputState?.selectedModel?.identifier && Array.isArray(chatData.requests) && chatData.requests.length > 0) {
    for (let i = chatData.requests.length - 1; i >= 0; i -= 1) {
      const req = chatData.requests[i];
      if (typeof req?.modelId === "string" && req.modelId.trim()) {
        const stub = ocStubSessionSelectedModel(req.modelId, req.ocModelLabel);
        if (stub) {
          chatData.inputState = {
            inputText: "",
            attachments: [],
            mode: { id: "agent", kind: "agent" },
            selections: [],
            contrib: {},
            ...(chatData.inputState && typeof chatData.inputState === "object" ? chatData.inputState : {}),
            selectedModel: stub
          };
        }
        break;
      }
    }
  }
  return chatData;
}
var maxPersistedSessions = 400;

var ChatIndexStorageKey = "chat.ChatSessionStore.index";

var ChatTransferIndexStorageKey = "ChatSessionStore.transferIndex";

var ChatSessionStore = class extends Disposable {
  constructor(fileService, environmentService, logService, workspaceContextService, telemetryService, storageService, lifecycleService, userDataProfilesService, configurationService, workspaceEditingService, dialogService, openerService) {
    super();
    this.fileService = fileService;
    this.environmentService = environmentService;
    this.logService = logService;
    this.workspaceContextService = workspaceContextService;
    this.telemetryService = telemetryService;
    this.storageService = storageService;
    this.lifecycleService = lifecycleService;
    this.userDataProfilesService = userDataProfilesService;
    this.configurationService = configurationService;
    this.workspaceEditingService = workspaceEditingService;
    this.dialogService = dialogService;
    this.openerService = openerService;
    this.storeQueue = new Sequencer();
    this.shuttingDown = false;
    this._didReportIssue = false;
    const workspace = this.workspaceContextService.getWorkspace();
    const isEmptyWindow = !workspace.configuration && workspace.folders.length === 0;
    const workspaceId = this.workspaceContextService.getWorkspace().id;
    // AllDe unified-sessions: 所有窗口共用一个对话库（不再按工作区分开存）
    this.storageRoot = this.ocResolveEmptyWindowSessionsRoot();
    this.ocDeleted = new Set();
    this.ocDeletedAt = new Map();
    this._ocSelfWriteAt = new Map();
    this._ocLocalGeneratingIds = new Set();
    this._ocLatestHubSnapshots = new Map();
    this._ocHubResourceBySessionId = new Map();
    this._ocHubFileState = new Map();
    this._ocWinFileState = new Map();
    this._ocSessionFileState = new Map();
    this._ocPrevStreamingHubKeys = new Set();
    this._ocSharedMetaMtime = 0;
    this._ocSharedMetaSize = -1;
    this._ocApplyingSharedStorage = false;
    this._ocSharedMetaTimer = null;
    this._ocHubMetaCacheLoaded = false;
    this._ocHubMetaCacheDirty = false;
    this._ocHubMetaSaveTimer = null;
    this._ocSyncPollRunning = false;
    this._onDidChangeSharedIndex = this._register(new Emitter());
    this.onDidChangeSharedIndex = this._onDidChangeSharedIndex.event;
    void this.storeQueue.queue(async () => {
      await this.ocMergeLegacyStores();
      await this.ocRecoverOrphanSessions();
      await this.ocStartExternalRealtimeSync();
    });
    this.previousEmptyWindowStorageRoot = isEmptyWindow ? joinPath(this.environmentService.workspaceStorageHome, "no-workspace", "chatSessions") : void 0;
    this.transferredSessionStorageRoot = joinPath(this.userDataProfilesService.defaultProfile.globalStorageHome, "transferredChatSessions");
    this._register(this.workspaceEditingService.onDidEnterWorkspace((event) => {
      const transitionPromise = this.storeQueue.queue(() => this.handleWorkspaceTransition(event.oldWorkspace, event.newWorkspace));
      event.join(transitionPromise);
    }));
    this._register(this.lifecycleService.onWillShutdown((e) => {
      e.join((async () => {
        try { await this.ocBeforeShutdownFlush?.(); } catch {}
        try { if (this.storeTask) await this.storeTask; } catch {}
        this.shuttingDown = true;
      })(), {
        id: "join.chatSessionStore",
        label: localize(12997, null)
      });
    }));
  }
  ocResolveEmptyWindowSessionsRoot() {
    const sharedHome = this.environmentService.appSharedDataHome;
    if (sharedHome && basename2(sharedHome) === "shared-data") {
      return joinPath(dirname2(sharedHome), "user-data", "User", "globalStorage", "emptyWindowChatSessions");
    }
    return joinPath(this.userDataProfilesService.defaultProfile.globalStorageHome, "emptyWindowChatSessions");
  }
  _ocMarkLocalGenerating(sessionId, active) {
    if (!sessionId) return;
    const now = Date.now();
    try {
      const ownedSessions = globalThis.__ocLocalOwnedSessionIds ??= /* @__PURE__ */ new Map();
      ownedSessions.set(sessionId, { at: now, active: Boolean(active) });
    } catch {}
    this._ocLatestHubSnapshots?.delete(sessionId);
    if (active) {
      this._ocLocalGeneratingIds.add(sessionId);
      this._ocSelfWriteAt.set(sessionId, now);
    } else {
      this._ocLocalGeneratingIds.delete(sessionId);
      this._ocSelfWriteAt.set(sessionId, now);
    }
  }
  ocGetLatestExternalSnapshot(sessionId) {
    return this._ocLatestHubSnapshots?.get(sessionId);
  }
  ocPruneLiveSnapshotPayloads(keepId) {
    if (!this._ocLatestHubSnapshots) return;
    let kept = 0;
    const entries = [...this._ocLatestHubSnapshots.entries()].reverse();
    for (const [sid, snap] of entries) {
      if (!snap?.data) continue;
      const isOpen = Boolean(globalThis.__ocIsLocalSessionOpen?.(sid));
      if (sid === keepId || (snap.isRemoteStreaming && kept < 3) || (isOpen && kept < 3)) {
        kept++;
        continue;
      }
      snap.data = void 0;
    }
  }
  async ocLoadExternalSnapshotData(sessionId) {
    const snap = this._ocLatestHubSnapshots?.get(sessionId);
    if (!snap) return void 0;
    if (snap.data) return snap;
    if (!snap.hubResource) return void 0;
    try {
      const parsed = JSON.parse((await this.fileService.readFile(snap.hubResource)).value.toString());
      if (parsed?.data && typeof parsed.data === "object") {
        if (snap.isRemoteStreaming || globalThis.__ocIsLocalSessionOpen?.(sessionId)) {
          snap.data = parsed.data;
          this.ocPruneLiveSnapshotPayloads(sessionId);
        }
        return { ...snap, data: parsed.data };
      }
    } catch {}
    return void 0;
  }
  ocTrackHubResource(sessionId, hubResource, updatedMs = 0) {
    if (!sessionId || !hubResource) return;
    if (!this._ocHubResourceBySessionId) this._ocHubResourceBySessionId = new Map();
    const prev = this._ocHubResourceBySessionId.get(sessionId);
    if (!prev || updatedMs >= (prev.updatedMs || 0)) {
      this._ocHubResourceBySessionId.set(sessionId, { hubResource, updatedMs });
    }
  }
  async ocFindHubResourceForSession(sessionId) {
    if (!sessionId) return void 0;
    const snap = this._ocLatestHubSnapshots?.get(sessionId);
    if (snap?.hubResource) return snap.hubResource;
    const tracked = this._ocHubResourceBySessionId?.get(sessionId);
    if (tracked?.hubResource) return tracked.hubResource;
    await this.ocLoadHubMetaCache();
    const afterCache = this._ocHubResourceBySessionId?.get(sessionId);
    if (afterCache?.hubResource) return afterCache.hubResource;
    if (!this.environmentService?.appSharedDataHome) return void 0;
    try {
      const hubChatsDir = joinPath(this.environmentService.appSharedDataHome, "workspace-hub", "chats");
      const chatDirStat = await this.fileService.resolve(hubChatsDir, { resolveMetadata: true });
      let bestResource;
      let bestUpdated = -1;
      for (const ch of chatDirStat.children || []) {
        if (ch.isDirectory || !ch.name.endsWith(".json") || ch.name.startsWith("_")) continue;
        const prevH = this._ocHubFileState.get(ch.name);
        let meta = prevH?.meta;
        const unchanged = Boolean(prevH && prevH.mtime === (ch.mtime || 0) && prevH.size === (ch.size ?? -1) && meta);
        if (!unchanged) {
          try {
            const rec = JSON.parse((await this.fileService.readFile(ch.resource)).value.toString());
            meta = this.ocExtractHubRecordMeta(rec, ch.mtime || Date.now());
            if (meta) {
              this._ocHubFileState.set(ch.name, { mtime: ch.mtime || 0, size: ch.size ?? -1, meta });
              this._ocHubMetaCacheDirty = true;
            }
          } catch {
            continue;
          }
        }
        if (meta && !meta.deleted && !meta.empty && meta.sessionId) {
          this.ocTrackHubResource(meta.sessionId, ch.resource, meta.updatedMs || ch.mtime || 0);
          if (meta.sessionId === sessionId && (meta.updatedMs || ch.mtime || 0) >= bestUpdated) {
            bestUpdated = meta.updatedMs || ch.mtime || 0;
            bestResource = ch.resource;
          }
        }
      }
      if (this._ocHubMetaCacheDirty) this.ocScheduleSaveHubMetaCache();
      return bestResource;
    } catch {
      return void 0;
    }
  }
  async ocHubHasRequests(sessionId) {
    const snap = this._ocLatestHubSnapshots?.get(sessionId);
    if (snap?.hasRequests || (Array.isArray(snap?.data?.requests) && snap.data.requests.length > 0)) return true;
    const hubResource = await this.ocFindHubResourceForSession(sessionId);
    if (!hubResource) return false;
    try {
      const parsed = JSON.parse((await this.fileService.readFile(hubResource)).value.toString());
      return Boolean(!parsed?.deleted && Array.isArray(parsed?.data?.requests) && parsed.data.requests.length > 0);
    } catch {
      return false;
    }
  }
  async ocLoadHubMetaCache() {
    if (this._ocHubMetaCacheLoaded) return;
    this._ocHubMetaCacheLoaded = true;
    try {
      const legacyCacheUri = joinPath(this.storageRoot, "_hub-meta-cache.v1.json");
      if (await this.fileService.exists(legacyCacheUri)) {
        await this.fileService.del(legacyCacheUri).catch(() => {});
      }
      const cacheUri = joinPath(this.storageRoot, "_hub-meta-cache.v2.json");
      if (!await this.fileService.exists(cacheUri)) return;
      const raw = JSON.parse((await this.fileService.readFile(cacheUri)).value.toString());
      const hubChatsDir = this.environmentService?.appSharedDataHome
        ? joinPath(this.environmentService.appSharedDataHome, "workspace-hub", "chats")
        : void 0;
      if (raw?.version === 2 && raw.files && typeof raw.files === "object") {
        for (const [fileName, entry] of Object.entries(raw.files)) {
          if (entry && typeof entry === "object" && typeof entry.mtime === "number" && entry.meta && typeof entry.meta === "object") {
            this._ocHubFileState.set(fileName, { mtime: entry.mtime, size: entry.size ?? -1, meta: entry.meta });
            if (hubChatsDir && !entry.meta.deleted && !entry.meta.empty && entry.meta.sessionId) {
              this.ocTrackHubResource(entry.meta.sessionId, joinPath(hubChatsDir, fileName), entry.meta.updatedMs || entry.mtime || 0);
            }
          }
        }
      }
    } catch {}
  }
  ocScheduleSaveHubMetaCache() {
    if (this.shuttingDown || !this._ocHubMetaCacheDirty || this._ocHubMetaSaveTimer) return;
    this._ocHubMetaSaveTimer = setTimeout(() => {
      this._ocHubMetaSaveTimer = null;
      void this.ocSaveHubMetaCacheNow();
    }, 1200);
  }
  async ocSaveHubMetaCacheNow() {
    if (this.shuttingDown || !this._ocHubMetaCacheDirty) return;
    this._ocHubMetaCacheDirty = false;
    try {
      const files = Object.create(null);
      for (const [fileName, entry] of this._ocHubFileState.entries()) {
        if (entry?.meta) files[fileName] = { mtime: entry.mtime, size: entry.size, meta: entry.meta };
      }
      const cacheUri = joinPath(this.storageRoot, "_hub-meta-cache.v2.json");
      await this.fileService.writeFile(cacheUri, VSBuffer.fromString(JSON.stringify({ version: 2, updatedAt: Date.now(), files })));
    } catch {}
  }
  ocExtractHubRecordMeta(rec, fallbackMtime) {
    if (!rec || typeof rec !== "object") return null;
    let sessionId = typeof rec.sessionId === "string" && rec.sessionId ? rec.sessionId : "";
    if (!sessionId && typeof rec.sessionResource === "string" && rec.sessionResource) {
      try { sessionId = LocalChatSessionUri.parseLocalSessionId(URI.parse(rec.sessionResource)) || ""; } catch {}
    }
    if (!sessionId && typeof rec.chatId === "string" && rec.chatId) {
      if (rec.chatId.includes("://")) {
        try { sessionId = LocalChatSessionUri.parseLocalSessionId(URI.parse(rec.chatId)) || ""; } catch {}
      } else {
        sessionId = rec.chatId;
      }
    }
    if (!sessionId && typeof rec.data?.sessionId === "string") sessionId = rec.data.sessionId;
    const parseTs = (v, fb = 0) => typeof v === "number" && Number.isFinite(v) ? v : (typeof v === "string" ? (Date.parse(v) || fb) : fb);
    const updatedMs = parseTs(rec.updatedAt, fallbackMtime || Date.now());
    const lastMsgMs = parseTs(rec.lastMessageAt);
    if (rec.deleted) {
      return { sessionId, deleted: true, updatedMs, lastMsgMs };
    }
    const data = rec.data && typeof rec.data === "object" ? rec.data : null;
    const reqs = Array.isArray(data?.requests) ? data.requests : [];
    const empty = !data || reqs.length === 0;
    const last = reqs.length ? reqs[reqs.length - 1] : void 0;
    const sel = data?.inputState?.selectedModel;
    const dataStub = data ? {
      creationDate: data.creationDate,
      lastMessageDate: data.lastMessageDate,
      ocModelLabel: data.ocModelLabel,
      initialLocation: data.initialLocation,
      inputState: sel ? { selectedModel: { identifier: sel.identifier, metadata: sel.metadata ? { id: sel.metadata.id, name: sel.metadata.name } : void 0 } } : void 0,
      requests: last ? [{
        requestId: last.requestId,
        timestamp: last.timestamp,
        responseTimestamp: last.responseTimestamp,
        modelState: last.modelState ? { value: last.modelState.value, completedAt: last.modelState.completedAt } : void 0,
        isCanceled: last.isCanceled,
        modelId: last.modelId,
        modelMetadata: last.modelMetadata?.name ? { name: last.modelMetadata.name } : void 0,
        result: last.result?.errorDetails ? { errorDetails: { code: last.result.errorDetails.code || "err" } } : void 0,
        responseErrorDetails: last.responseErrorDetails ? { code: last.responseErrorDetails.code || "err" } : void 0
      }] : []
    } : null;
    return {
      sessionId,
      ownerWindowId: typeof rec.ownerWindowId === "string" ? rec.ownerWindowId : "",
      deleted: false,
      hasData: Boolean(data),
      empty,
      updatedMs,
      lastMsgMs,
      recSeq: Number(rec.revision ?? rec.sourceSequence ?? rec.sequence ?? 0),
      active: Boolean(rec.active),
      generating: Boolean(rec.generating),
      rawTitle: firstChatTitleLine(rec.title) || (data ? storedChatTitle(data) : ""),
      wsUri: typeof rec.workspace?.uri === "string" ? rec.workspace.uri : (typeof rec.workspaceUri === "string" ? rec.workspaceUri : ""),
      wsLabel: rec.workspace?.name || rec.workspace?.label || rec.workspaceLabel || "",
      initialLocation: data?.initialLocation || "panel",
      dataStub
    };
  }
  ocSchedulePublishSharedMeta() {
    if (this.shuttingDown || this._ocApplyingSharedStorage) return;
    if (this._ocSharedMetaTimer) return;
    this._ocSharedMetaTimer = setTimeout(() => {
      this._ocSharedMetaTimer = null;
      void this.ocPublishSharedMetaNow();
    }, 800);
  }
  async ocPublishSharedMetaNow() {
    if (this.shuttingDown || !this.indexCache) return;
    const metaUri = joinPath(this.storageRoot, "_shared-meta.v1.json");
    try {
      let prev = { version: 1, entries: {}, deleted: {}, sessionWorkspaces: {}, recentWorkspaces: [], sessionConfig: {} };
      try {
        if (await this.fileService.exists(metaUri)) {
          const raw = await this.fileService.readFile(metaUri);
          const parsed = JSON.parse(raw.value.toString());
          if (parsed && typeof parsed === "object") prev = { ...prev, ...parsed };
        }
      } catch {}
      const mergedDeleted = { ...(prev.deleted || {}) };
      for (const [id, ts] of this.ocDeletedAt.entries()) {
        mergedDeleted[id] = Math.max(Number(mergedDeleted[id] || 0), ts);
      }
      const mergedEntries = { ...(prev.entries || {}) };
      for (const [id, entry] of Object.entries(this.indexCache.entries || {})) {
        if (!entry) continue;
        const delTs = Number(mergedDeleted[id] || 0);
        if (delTs > (entry.lastMessageDate || 0)) continue;
        delete mergedDeleted[id];
        const old = mergedEntries[id];
        if (!olderActivity(entry, old)) {
          mergedEntries[id] = entry;
        }
      }
      for (const [id, delTs] of Object.entries(mergedDeleted)) {
        const cur = mergedEntries[id];
        if (cur && Number(delTs) >= (cur.lastMessageDate || 0)) {
          delete mergedEntries[id];
        }
      }
      const readJsonStorage = (key, fb) => {
        try {
          const raw = this.storageService.get(key, -1 /* APPLICATION */);
          return raw ? JSON.parse(raw) : fb;
        } catch {
          return fb;
        }
      };
      const localWs = readJsonStorage("allde.chat.sessionWorkspaces", {});
      const mergedWs = { ...(prev.sessionWorkspaces || {}) };
      for (const [k, v] of Object.entries(localWs || {})) {
        if (!v || typeof v !== "object") continue;
        const pv = mergedWs[k];
        if (!pv || Number(v.updated || 0) >= Number(pv.updated || 0)) mergedWs[k] = v;
      }
      const localCfg = readJsonStorage("allde.chat.sessionConfig.v1", {});
      const mergedCfg = { ...(prev.sessionConfig || {}) };
      for (const [k, v] of Object.entries(localCfg || {})) {
        if (!v || typeof v !== "object") continue;
        const pv = mergedCfg[k];
        if (!pv || Number(v.updated || 0) >= Number(pv.updated || 0)) mergedCfg[k] = v;
      }
      const localRecent = readJsonStorage("allde.chat.recentWorkspaces", []);
      const mergedRecent = Array.isArray(localRecent) && localRecent.length > 0 ? localRecent : (prev.recentWorkspaces || []);
      const payload = JSON.stringify({
        version: 1,
        updatedAt: Date.now(),
        entries: mergedEntries,
        deleted: mergedDeleted,
        sessionWorkspaces: mergedWs,
        recentWorkspaces: mergedRecent,
        sessionConfig: mergedCfg
      });
      this._ocLastSharedMetaWriteAt = Date.now();
      await this.fileService.writeFile(metaUri, VSBuffer.fromString(payload));
      this._ocLastSharedMetaWriteAt = Date.now();
      try {
        const st = await this.fileService.resolve(metaUri, { resolveMetadata: true });
        this._ocSharedMetaMtime = st.mtime || Date.now();
        this._ocSharedMetaSize = typeof st.size === "number" ? st.size : payload.length;
      } catch {}
    } catch {}
  }
  async ocStartExternalRealtimeSync() {
    if (this.shuttingDown) return;
    this.internalGetIndex();
    const hubRoot = joinPath(this.environmentService.appSharedDataHome, "workspace-hub");
    const hubChatsDir = joinPath(hubRoot, "chats");
    const hubWindowsDir = joinPath(hubRoot, "windows");
    try { await this.fileService.createFolder(this.storageRoot); } catch {}
    try { await this.fileService.createFolder(hubChatsDir); } catch {}

    this._ocDirtyScopes = { meta: true, windows: true, chats: true, disk: true };
    this._ocOtherLiveWindowsCount = 0;
    this._ocHasRemoteActiveChats = false;
    this._ocLastFullPollAt = 0;

    let debounce = null;
    let fallbackTimer = null;
    const triggerSoon = (delay = 350) => {
      if (this.shuttingDown || debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        void this.ocPollExternalSessions();
      }, delay);
    };
    const scheduleNextFallbackPoll = () => {
      if (this.shuttingDown) return;
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      const hidden = typeof globalThis.document !== "undefined" && globalThis.document?.visibilityState === "hidden";
      const intervalMs = hidden ? 30000 : this._ocHasRemoteActiveChats ? 2000 : this._ocOtherLiveWindowsCount > 0 ? 8000 : 15000;
      fallbackTimer = setTimeout(() => {
        fallbackTimer = null;
        if (this.shuttingDown) return;
        const now = Date.now();
        const dueFull = now - (this._ocLastFullPollAt || 0) >= 60000;
        const dirty = this._ocDirtyScopes ?? (this._ocDirtyScopes = { meta: false, windows: false, chats: false, disk: false });
        dirty.windows = true;
        if (this._ocHasRemoteActiveChats) dirty.chats = true;
        if (this._ocOtherLiveWindowsCount > 0 || dueFull) dirty.meta = true;
        if (dueFull) {
          dirty.chats = true;
          dirty.disk = true;
          this._ocLastFullPollAt = now;
        }
        void this.ocPollExternalSessions().finally(() => scheduleNextFallbackPoll());
      }, intervalMs);
    };
    this._ocScheduleNextFallbackPoll = scheduleNextFallbackPoll;

    const normPathLower = (u) => String(u?.path || u?.fsPath || u || "").replace(/\\/g, "/").toLowerCase();
    const storageRootPrefix = normPathLower(this.storageRoot).replace(/\/$/, "") + "/";
    const hubChatsPrefix = normPathLower(hubChatsDir).replace(/\/$/, "") + "/";
    const hubWindowsPrefix = normPathLower(hubWindowsDir).replace(/\/$/, "") + "/";

    try {
      this._register(this.fileService.watch(this.storageRoot));
      this._register(this.fileService.watch(hubChatsDir));
      this._register(this.fileService.watch(hubWindowsDir));
      this._register(this.fileService.onDidFilesChange((e) => {
        const affectsStorage = e.affects(this.storageRoot);
        const affectsChats = e.affects(hubChatsDir);
        const affectsWindows = e.affects(hubWindowsDir);
        if (!affectsStorage && !affectsChats && !affectsWindows) return;

        const dirty = this._ocDirtyScopes ?? (this._ocDirtyScopes = { meta: false, windows: false, chats: false, disk: false });
        const rawList = [];
        for (const arr of [e.rawAdded, e.rawUpdated, e.rawDeleted]) {
          if (Array.isArray(arr)) for (const u of arr) rawList.push(u);
        }
        if (rawList.length > 0) {
          const now = Date.now();
          const localHubWindowId = typeof globalThis.__ocLocalHubWindowId === "string" ? globalThis.__ocLocalHubWindowId.toLowerCase() : "";
          const ownedHubMap = globalThis.__ocLocalOwnedHubFiles instanceof Map ? globalThis.__ocLocalOwnedHubFiles : void 0;
          let anyExternal = false;
          for (const uri of rawList) {
            const p = normPathLower(uri);
            if (p.endsWith(".tmp")) continue;
            if (p.startsWith(hubWindowsPrefix)) {
              const name = p.slice(hubWindowsPrefix.length);
              if (name.includes("/") || !name.endsWith(".json")) continue;
              if (localHubWindowId && name === `${localHubWindowId}.json`) continue;
              dirty.windows = true;
              anyExternal = true;
              continue;
            }
            if (p.startsWith(hubChatsPrefix)) {
              const name = p.slice(hubChatsPrefix.length);
              if (name.includes("/") || !name.endsWith(".json") || name.startsWith("_")) continue;
              const owned = ownedHubMap?.get(name);
              const ownedSid = owned?.sessionId || "";
              if (owned && (this._ocLocalGeneratingIds.has(ownedSid) || now - (owned.at || 0) < 5000)) continue;
              dirty.chats = true;
              anyExternal = true;
              continue;
            }
            if (p.startsWith(storageRootPrefix)) {
              const name = p.slice(storageRootPrefix.length);
              if (name.includes("/")) continue;
              if (name === "_shared-meta.v1.json") {
                if (now - (this._ocLastSharedMetaWriteAt || 0) < 2500) continue;
                dirty.meta = true;
                anyExternal = true;
                continue;
              }
              if (name.startsWith("_") || name.startsWith(".")) continue;
              const sid = name.endsWith(".jsonl") ? name.slice(0, -6) : name.endsWith(".json") ? name.slice(0, -5) : "";
              if (!sid) continue;
              if (this._ocLocalGeneratingIds.has(sid) || now - (this._ocSelfWriteAt.get(sid) || 0) < 3500) continue;
              dirty.disk = true;
              anyExternal = true;
            }
          }
          if (!anyExternal) return;
          triggerSoon(350);
          return;
        }
        if (affectsWindows) dirty.windows = true;
        if (affectsChats) dirty.chats = true;
        if (affectsStorage) {
          dirty.meta = true;
          dirty.disk = true;
        }
        triggerSoon(350);
      }));
    } catch {}

    this._register(this.storageService.onDidChangeValue(-1 /* APPLICATION */, void 0, this._store)((e) => {
      if (this._ocApplyingSharedStorage) return;
      if (e.key === "allde.chat.sessionWorkspaces" || e.key === "allde.chat.recentWorkspaces" || e.key === "allde.chat.sessionConfig.v1") {
        this.ocSchedulePublishSharedMeta();
      }
    }));

    const onVisChange = () => {
      if (this.shuttingDown) return;
      if (globalThis.document?.visibilityState === "visible") {
        const dirty = this._ocDirtyScopes ?? (this._ocDirtyScopes = { meta: false, windows: false, chats: false, disk: false });
        dirty.windows = true;
        if (this._ocOtherLiveWindowsCount > 0) dirty.meta = true;
        triggerSoon(200);
      }
      scheduleNextFallbackPoll();
    };
    try {
      globalThis.document?.addEventListener?.("visibilitychange", onVisChange);
    } catch {}
    this._register({ dispose: () => {
      if (debounce) clearTimeout(debounce);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      if (this._ocSharedMetaTimer) clearTimeout(this._ocSharedMetaTimer);
      if (this._ocHubMetaSaveTimer) clearTimeout(this._ocHubMetaSaveTimer);
      try { globalThis.document?.removeEventListener?.("visibilitychange", onVisChange); } catch {}
    } });

    // The initial Hub scan can involve thousands of JSON files. A restored
    // local index is immediately usable; don't hold storeQueue behind that scan.
    this._ocLastFullPollAt = Date.now();
    const initialPoll = this.ocPollExternalSessions().finally(() => scheduleNextFallbackPoll());
    if (!Object.keys(this.indexCache?.entries || {}).length) await initialPoll;
  }
  ocMergeStorageMapKey(storageKey, incomingMap) {
    if (!incomingMap || typeof incomingMap !== "object") return false;
    try {
      const raw = this.storageService.get(storageKey, -1 /* APPLICATION */);
      const local = raw ? JSON.parse(raw) : {};
      let changed = false;
      const next = { ...(local && typeof local === "object" ? local : {}) };
      for (const [k, v] of Object.entries(incomingMap)) {
        if (!v || typeof v !== "object") continue;
        const cur = next[k];
        if (!cur || Number(v.updated || 0) > Number(cur.updated || 0)) {
          next[k] = v;
          changed = true;
        }
      }
      if (changed) {
        this.storageService.store(storageKey, JSON.stringify(next), -1 /* APPLICATION */, 1 /* MACHINE */);
      }
      return changed;
    } catch {
      return false;
    }
  }
  async ocPollExternalSessions() {
    if (this.shuttingDown) return;
    if (this._ocSyncPollRunning) {
      this._ocPollAgain = true;
      return;
    }
    const scopes = this._ocDirtyScopes
      ? { ...this._ocDirtyScopes }
      : { meta: true, windows: true, chats: true, disk: true };
    if (this._ocDirtyScopes) {
      this._ocDirtyScopes.meta = false;
      this._ocDirtyScopes.windows = false;
      this._ocDirtyScopes.chats = false;
      this._ocDirtyScopes.disk = false;
    }
    if (!scopes.meta && !scopes.windows && !scopes.chats && !scopes.disk) return;

    this._ocSyncPollRunning = true;
    try {
      const index = this.internalGetIndex();
      const updatedIds = new Set();
      const deletedIds = new Set();
      const hiddenIds = new Set();
      let indexChanged = false;

      if (scopes.meta) {
      const metaUri = joinPath(this.storageRoot, "_shared-meta.v1.json");
      try {
        const metaStat = await this.fileService.resolve(metaUri, { resolveMetadata: true });
        if ((metaStat.mtime || 0) !== this._ocSharedMetaMtime || (metaStat.size ?? -1) !== this._ocSharedMetaSize) {
          const rawMeta = JSON.parse((await this.fileService.readFile(metaUri)).value.toString());
          if (rawMeta && typeof rawMeta === "object") {
            this._ocSharedMetaMtime = metaStat.mtime || 0;
            this._ocSharedMetaSize = metaStat.size ?? -1;
            if (rawMeta.deleted && typeof rawMeta.deleted === "object") {
              for (const [id, delTsRaw] of Object.entries(rawMeta.deleted)) {
                const delTs = Number(delTsRaw || 0);
                if (this._ocLocalGeneratingIds.has(id)) continue;
                const cur = index.entries[id];
                if (delTs > 0 && (!cur || delTs >= (cur.lastMessageDate || 0))) {
                  this.ocDeleted.add(id);
                  this.ocDeletedAt.set(id, Math.max(delTs, this.ocDeletedAt.get(id) || 0));
                  if (cur) {
                    delete index.entries[id];
                    deletedIds.add(id);
                    indexChanged = true;
                  }
                }
              }
            }
            if (rawMeta.entries && typeof rawMeta.entries === "object") {
              for (const [id, inc] of Object.entries(rawMeta.entries)) {
                if (!isChatSessionEntryMetadata(inc) || this._ocLocalGeneratingIds.has(id)) continue;
                const delTs = this.ocDeletedAt.get(id) || 0;
                if (delTs > (inc.lastMessageDate || 0)) continue;
                this.ocDeleted.delete(id);
                const cur = index.entries[id];
                if (olderActivity(inc, cur)) continue;
                const newer = !cur || inc.lastMessageDate !== cur.lastMessageDate ||
                  (inc.ocLastRequestId && inc.ocLastRequestId !== cur.ocLastRequestId);
                const title = firstChatTitleLine(inc.title) ? inc.title : cur?.title ?? "";
                if (newer || title !== cur.title || (inc.ocModelLabel && inc.ocModelLabel !== cur.ocModelLabel)) {
                  // Metadata-only writes must not replace a running/finished state
                  // or replay a cached transcript into an already open editor.
                  const next = newer ? { ...cur, ...inc, title } : { ...cur, title };
                  next.sessionId = id;
                  next.timing ??= { created: next.lastMessageDate, lastRequestEnded: next.lastMessageDate };
                  next.ocModelLabel = inc.ocModelLabel || cur?.ocModelLabel;
                  index.entries[id] = next;
                  if (newer) updatedIds.add(id);
                  indexChanged = true;
                }
              }
            }
            this._ocApplyingSharedStorage = true;
            try {
              this.ocMergeStorageMapKey("allde.chat.sessionWorkspaces", rawMeta.sessionWorkspaces);
              this.ocMergeStorageMapKey("allde.chat.sessionConfig.v1", rawMeta.sessionConfig);
              if (Array.isArray(rawMeta.recentWorkspaces) && rawMeta.recentWorkspaces.length > 0) {
                const curRecentRaw = this.storageService.get("allde.chat.recentWorkspaces", -1 /* APPLICATION */);
                if (!curRecentRaw || curRecentRaw === "[]") {
                  this.storageService.store("allde.chat.recentWorkspaces", JSON.stringify(rawMeta.recentWorkspaces), -1 /* APPLICATION */, 1 /* MACHINE */);
                }
              }
            } finally {
              this._ocApplyingSharedStorage = false;
            }
          }
        }
      } catch {}
      }

      const hubRoot = joinPath(this.environmentService.appSharedDataHome, "workspace-hub");
      const hubWindowsDir = joinPath(hubRoot, "windows");
      const hubChatsDir = joinPath(hubRoot, "chats");
      const activeHubChatKeys = new Set();
      const localHubWindowId = typeof globalThis.__ocLocalHubWindowId === "string" ? globalThis.__ocLocalHubWindowId : "";
      const parseHubTs = (v, fb = 0) => typeof v === "number" && Number.isFinite(v) ? v : (typeof v === "string" ? (Date.parse(v) || fb) : fb);
      if (scopes.windows || scopes.chats) {
      let otherLiveCount = 0;
      try {
        const winDirStat = await this.fileService.resolve(hubWindowsDir, { resolveMetadata: true });
        for (const ch of winDirStat.children || []) {
          if (ch.isDirectory || !ch.name.endsWith(".json")) continue;
          if (localHubWindowId && ch.name === `${localHubWindowId}.json`) continue;
          const prevW = this._ocWinFileState.get(ch.name);
          let winObj = prevW?.data;
          if (!prevW || prevW.mtime !== (ch.mtime || 0) || prevW.size !== (ch.size ?? -1)) {
            try {
              winObj = JSON.parse((await this.fileService.readFile(ch.resource)).value.toString());
              this._ocWinFileState.set(ch.name, { mtime: ch.mtime || 0, size: ch.size ?? -1, data: winObj });
            } catch {
              continue;
            }
          }
          if (!winObj || typeof winObj !== "object") continue;
          if (localHubWindowId && winObj.windowId === localHubWindowId) continue;
          const beatAge = Date.now() - parseHubTs(winObj.updatedAt, 0);
          if (beatAge <= 25000) {
            otherLiveCount++;
            if (Array.isArray(winObj.activeChats)) {
              for (const k of winObj.activeChats) activeHubChatKeys.add(String(k));
            }
          }
        }
      } catch {}
      this._ocOtherLiveWindowsCount = otherLiveCount;
      this._ocHasRemoteActiveChats = activeHubChatKeys.size > 0;
      if (activeHubChatKeys.size > 0 || this._ocPrevStreamingHubKeys.size > 0) {
        scopes.chats = true;
      }
      }

      const nextStreamingKeys = new Set();
      const emptyHubIds = new Set();
      if (scopes.chats) {
      await this.ocLoadHubMetaCache();
      try {
        const chatDirStat = await this.fileService.resolve(hubChatsDir, { resolveMetadata: true });
        const seenHubFiles = new Set();
        let yieldAt = Date.now();
        for (const ch of chatDirStat.children || []) {
          if (ch.isDirectory || !ch.name.endsWith(".json") || ch.name.startsWith("_")) continue;
          seenHubFiles.add(ch.name);
          const fileKey = ch.name.slice(0, -5);
          const prevH = this._ocHubFileState.get(ch.name);
          const isKeyActive = activeHubChatKeys.has(fileKey);
          const wasKeyStreaming = this._ocPrevStreamingHubKeys.has(fileKey);
          if (prevH?.meta && !prevH.meta.deleted && !prevH.meta.empty && prevH.meta.sessionId) {
            this.ocTrackHubResource(prevH.meta.sessionId, ch.resource, prevH.meta.updatedMs || ch.mtime || 0);
          }
          const fileChanged = !prevH || prevH.mtime !== (ch.mtime || 0) || prevH.size !== (ch.size ?? -1);
          if (!fileChanged && !isKeyActive && !wasKeyStreaming) continue;

          const owned = globalThis.__ocLocalOwnedHubFiles instanceof Map ? globalThis.__ocLocalOwnedHubFiles.get(ch.name) : void 0;
          const knownSid = owned?.sessionId || prevH?.meta?.sessionId || "";
          if (knownSid && (this._ocLocalGeneratingIds.has(knownSid) || (owned && Date.now() - owned.at < 8000))) {
            // Stamp current mtime/size with local ownership metadata instead of deleting cache entry,
            // so we don't re-read and JSON.parse our own multi-MB Hub snapshot 8s later only to discard it.
            this._ocHubFileState.set(ch.name, {
              mtime: ch.mtime || 0,
              size: ch.size ?? -1,
              meta: {
                ...(prevH?.meta || {}),
                sessionId: knownSid,
                ownerWindowId: localHubWindowId || prevH?.meta?.ownerWindowId || "",
                active: false,
                generating: false,
                empty: false,
                hasData: true,
                deleted: false,
                updatedMs: ch.mtime || Date.now()
              }
            });
            this._ocLatestHubSnapshots.delete(knownSid);
            continue;
          }

          let meta = prevH?.meta;
          let parsedData;
          if (fileChanged || !meta) {
            if (Date.now() - yieldAt > 14) {
              await new Promise((r) => setTimeout(r, 0));
              if (this.shuttingDown) break;
              yieldAt = Date.now();
            }
            try {
              const rec = JSON.parse((await this.fileService.readFile(ch.resource)).value.toString());
              meta = this.ocExtractHubRecordMeta(rec, ch.mtime || Date.now());
              parsedData = rec?.data;
              if (meta) {
                this._ocHubFileState.set(ch.name, { mtime: ch.mtime || 0, size: ch.size ?? -1, meta });
                this._ocHubMetaCacheDirty = true;
              }
            } catch {
              continue;
            }
          }
          if (!meta) continue;
          const sessionId = meta.sessionId;
          if (!sessionId || this._ocLocalGeneratingIds.has(sessionId)) continue;

          const updatedMs = meta.updatedMs;
          const lastMsgMs = meta.lastMsgMs;
          if (meta.deleted) {
            this._ocHubResourceBySessionId?.delete(sessionId);
            const cur = index.entries[sessionId];
            if (cur && updatedMs >= (cur.lastMessageDate || 0) - 2000) {
              delete index.entries[sessionId];
              this.ocDeleted.add(sessionId);
              this.ocDeletedAt.set(sessionId, updatedMs);
              this._ocLatestHubSnapshots.delete(sessionId);
              deletedIds.add(sessionId);
              indexChanged = true;
            }
            continue;
          }

          if (!meta.hasData) continue;
          /* hark-empty-hub-20261206: 没有任何消息的共享记录是旧版启动导入时把空对话也发布出去造成的。
             不再把它写进对话列表（原来会以「新对话」显示，悬停预览为空，点开也进不去）；
             之前已经写进列表的，等本轮所有共享记录看完后再决定是否隐藏（见下方）。 */
          if (meta.empty) {
            emptyHubIds.add(sessionId);
            continue;
          }
          const delTs = this.ocDeletedAt.get(sessionId) || 0;
          if (delTs > updatedMs + 1000) continue;
          this.ocDeleted.delete(sessionId);
          this.ocTrackHubResource(sessionId, ch.resource, updatedMs);

          const ownedByThisWindow = Boolean(
            (localHubWindowId && meta.ownerWindowId && meta.ownerWindowId === localHubWindowId) ||
            this._ocLocalGeneratingIds.has(sessionId) ||
            (owned && owned.sessionId === sessionId) ||
            globalThis.__ocLocalOwnedSessionIds?.has?.(sessionId)
          );
          if (ownedByThisWindow) {
            this._ocLatestHubSnapshots.delete(sessionId);
            continue;
          }
          const isRemoteStreaming = Boolean((meta.active || meta.generating) && isKeyActive);
          if (isRemoteStreaming) nextStreamingKeys.add(fileKey);

          const recSeq = meta.recSeq;
          const prevSnap = this._ocLatestHubSnapshots.get(sessionId);
          if (prevSnap?.isRemoteStreaming && !isRemoteStreaming) {
            this._ocLatestHubSnapshots.set(sessionId, {
              ...prevSnap,
              data: parsedData ?? prevSnap.data,
              updatedMs,
              sequence: Math.max(recSeq || 0, prevSnap.sequence || 0),
              isRemoteStreaming: false
            });
            updatedIds.add(sessionId);
          }
          const cur = index.entries[sessionId];
          const activity = snapshotActivity(meta.dataStub || { requests: [] }, isRemoteStreaming, cur, lastMsgMs);
          if (olderActivity(activity, cur) && !(isRemoteStreaming && activity.ocLastRequestId && activity.ocLastRequestId === cur?.ocLastRequestId &&
              (!prevSnap || recSeq > prevSnap.sequence || updatedMs > prevSnap.updatedMs))) continue;
          if (prevSnap?.sequence && recSeq && (prevSnap.sequence > recSeq ||
              (prevSnap.sequence === recSeq && prevSnap.updatedMs > updatedMs))) continue;
          const snapChanged = !prevSnap || prevSnap.updatedMs !== updatedMs || prevSnap.sequence !== recSeq || prevSnap.isRemoteStreaming !== isRemoteStreaming;
          if (!snapChanged && firstChatTitleLine(cur?.title) && !updatedIds.has(sessionId)) continue;
          const resolvedTitle = firstChatTitleLine(meta.rawTitle) || firstChatTitleLine(cur?.title) || "新对话";
          if (snapChanged) {
            const keepLivePayload = Boolean(parsedData && (isRemoteStreaming || globalThis.__ocIsLocalSessionOpen?.(sessionId)));
            this._ocLatestHubSnapshots.set(sessionId, {
              data: keepLivePayload ? parsedData : void 0,
              hubResource: ch.resource,
              hasRequests: true,
              updatedMs,
              sequence: recSeq,
              isRemoteStreaming,
              title: resolvedTitle
            });
            if (keepLivePayload) this.ocPruneLiveSnapshotPayloads(sessionId);
            updatedIds.add(sessionId);
          }

          const wsUri = meta.wsUri;
          const wsLabel = meta.wsLabel;
          if (wsUri && wsUri.startsWith("file://")) {
            try {
              const wsFsPath = URI.parse(wsUri).fsPath;
              const sessUriStr = LocalChatSessionUri.forSession(sessionId).toString();
              let ocWsExisting; try { ocWsExisting = (JSON.parse(this.storageService.get("allde.chat.sessionWorkspaces", -1 /* APPLICATION */) || "{}") || {})[sessUriStr]; } catch {}
              if (wsFsPath && !ocWsExisting) { /* hark-listfix-20261206: 共享记录里的工作区是发布它的窗口的工作区，只在对话还没有工作区时补上，不再覆盖，分类数量不再跳 */
                this._ocApplyingSharedStorage = true;
                try {
                  this.ocMergeStorageMapKey("allde.chat.sessionWorkspaces", {
                    [sessUriStr]: { kind: "folder", path: wsFsPath, name: (String(wsFsPath).replace(/[\\/]+$/, "").split(/[\\/]/).pop() || wsLabel), snap: 1, updated: updatedMs }
                  });
                } finally {
                  this._ocApplyingSharedStorage = false;
                }
              }
            } catch {}
          }

          if (!cur || cur.isEmpty || cur.title !== resolvedTitle || activityChanged(cur, activity)) {
            index.entries[sessionId] = {
              ...cur,
              sessionId,
              title: resolvedTitle,
              ...activity,
              initialLocation: cur?.initialLocation || meta.initialLocation || "panel",
              hasPendingEdits: false,
              isEmpty: false,
              isExternal: false
            };
            updatedIds.add(sessionId);
            indexChanged = true;
          }
        }
        for (const cachedName of [...this._ocHubFileState.keys()]) {
          if (!seenHubFiles.has(cachedName)) {
            const removedSid = this._ocHubFileState.get(cachedName)?.meta?.sessionId;
            if (removedSid) {
              const tracked = this._ocHubResourceBySessionId?.get(removedSid);
              if (tracked && basename2(tracked.hubResource) === cachedName) {
                this._ocHubResourceBySessionId.delete(removedSid);
              }
            }
            this._ocHubFileState.delete(cachedName);
            this._ocHubMetaCacheDirty = true;
          }
        }
        if (this._ocHubMetaCacheDirty) this.ocScheduleSaveHubMetaCache();
      } catch {}
      this._ocPrevStreamingHubKeys = nextStreamingKeys;
      /* hark-empty-hub-20261206: 只有空共享记录、没有带消息的共享记录、本机对话文件里也没有消息的列表条目，
         标成空对话隐藏（只改列表标记，不删除任何文件；以后有了消息会自动重新显示）。 */
      try {
        for (const emptyId of emptyHubIds) {
          const emptyCur = index.entries[emptyId];
          if (!emptyCur || emptyCur.isEmpty === true || this._ocLocalGeneratingIds.has(emptyId)) continue;
          const snapEntry = this._ocLatestHubSnapshots.get(emptyId);
          if (snapEntry?.hasRequests || (Array.isArray(snapEntry?.data?.requests) && snapEntry.data.requests.length > 0)) continue;
          if (await this.ocDiskHasRequests(emptyId)) continue;
          index.entries[emptyId] = { ...emptyCur, isEmpty: true };
          hiddenIds.add(emptyId);
          indexChanged = true;
        }
      } catch {}
      }

      if (scopes.disk) {
      try {
        const dirStat = await this.fileService.resolve(this.storageRoot, { resolveMetadata: true });
        const seenDiskIds = new Set();
        for (const ch of dirStat.children || []) {
          if (ch.isDirectory || ch.name.startsWith("_") || ch.name.startsWith(".")) continue;
          let sessionId = "";
          if (ch.name.endsWith(".jsonl")) sessionId = ch.name.slice(0, -6);
          else if (ch.name.endsWith(".json")) sessionId = ch.name.slice(0, -5);
          if (!sessionId) continue;
          seenDiskIds.add(sessionId);
          const prevF = this._ocSessionFileState.get(sessionId);
          const fMtime = ch.mtime || 0;
          const fSize = ch.size ?? -1;
          if (prevF && prevF.mtime === fMtime && prevF.size === fSize) continue;
          if (!prevF && firstChatTitleLine(index.entries[sessionId]?.title)) {
            this._ocSessionFileState.set(sessionId, { mtime: fMtime, size: fSize });
            continue;
          }
          if (this._ocLocalGeneratingIds.has(sessionId)) continue;
          if (Date.now() - (this._ocSelfWriteAt.get(sessionId) || 0) < 3000) continue;
          this._ocSessionFileState.set(sessionId, { mtime: fMtime, size: fSize });
          const delTs = this.ocDeletedAt.get(sessionId) || 0;
          if (delTs > fMtime + 1000) continue;

          const hubSnap = this._ocLatestHubSnapshots.get(sessionId);
          if (hubSnap && (hubSnap.isRemoteStreaming || hubSnap.updatedMs >= fMtime)) continue;

          const loc = this.getStorageLocation(sessionId);
          const parsed = await this.readSessionFromLocation(loc.flat, loc.log, sessionId);
          const normContent = parsed?.value;
          if (this._ocLocalGeneratingIds.has(sessionId) || this.ocDeleted.has(sessionId)) continue;
          if (!normContent || ((!normContent.requests || normContent.requests.length === 0) && !normContent.customTitle)) continue;

          const cur = index.entries[sessionId];
          const activity = snapshotActivity(normContent, false, cur);
          if (olderActivity(activity, cur)) continue;
          const resolvedTitle = storedChatTitle(normContent, cur?.title);
          const keepDiskLive = Boolean(globalThis.__ocIsLocalSessionOpen?.(sessionId));
          this._ocLatestHubSnapshots.set(sessionId, {
            data: keepDiskLive ? normContent : void 0,
            hasRequests: Boolean(normContent.requests?.length),
            updatedMs: fMtime || Date.now(),
            sequence: 0,
            isRemoteStreaming: false,
            title: resolvedTitle
          });
          if (keepDiskLive) this.ocPruneLiveSnapshotPayloads(sessionId);
          if (!cur || activityChanged(cur, activity) || cur.title !== resolvedTitle) {
            index.entries[sessionId] = {
              ...index.entries[sessionId],
              sessionId,
              title: resolvedTitle,
              ...activity,
              initialLocation: normContent.initialLocation || "panel",
              hasPendingEdits: false,
              isEmpty: false,
              isExternal: false
            };
            indexChanged = true;
          }
          updatedIds.add(sessionId);
        }
        for (const trackedId of [...this._ocSessionFileState.keys()]) {
          if (!seenDiskIds.has(trackedId)) {
            // An atomic save can briefly remove the file between two renames.
            // Only explicit tombstones take effect without a second observation.
            const tracked = this._ocSessionFileState.get(trackedId);
            if (!tracked.missingSince) {
              this._ocSessionFileState.set(trackedId, { missingSince: Date.now() });
              continue;
            }
            if (Date.now() - tracked.missingSince < 900) continue;
            this._ocSessionFileState.delete(trackedId);
            if (!this._ocLocalGeneratingIds.has(trackedId) && Date.now() - (this._ocSelfWriteAt.get(trackedId) || 0) > 3000) {
              const snap = this._ocLatestHubSnapshots.get(trackedId);
              if (!snap?.isRemoteStreaming && index.entries[trackedId]) {
                delete index.entries[trackedId];
                this._ocLatestHubSnapshots.delete(trackedId);
                deletedIds.add(trackedId);
                indexChanged = true;
              }
            }
          }
        }
      } catch {}
      }

      if (indexChanged) {
        this._ocApplyingSharedStorage = true;
        try {
          this.storageService.store(ChatIndexStorageKey, index, this.getIndexStorageScope(), 1 /* MACHINE */);
        } finally {
          this._ocApplyingSharedStorage = false;
        }
      }
      if (indexChanged || updatedIds.size > 0 || deletedIds.size > 0 || hiddenIds.size > 0) {
        this._onDidChangeSharedIndex.fire({
          indexChanged,
          updatedIds: [...updatedIds],
          deletedIds: [...deletedIds],
          hiddenIds: [...hiddenIds]
        });
      }
    } catch {} finally {
      this._ocSyncPollRunning = false;
      if (this._ocPollAgain && !this.shuttingDown) {
        this._ocPollAgain = false;
        void this.ocPollExternalSessions();
      }
    }
  }
  async handleWorkspaceTransition(oldWorkspace, newWorkspace) {
    const wasEmptyWindow = isEmptyWorkspaceIdentifier(oldWorkspace);
    const isNewWorkspaceEmpty = isEmptyWorkspaceIdentifier(newWorkspace);
    const oldWorkspaceId = oldWorkspace.id;
    const newWorkspaceId = newWorkspace.id;
    this.logService.info(`ChatSessionStore: Workspace transition from ${oldWorkspaceId} to ${newWorkspaceId}`);
    const oldStorageRoot = wasEmptyWindow ? this.ocResolveEmptyWindowSessionsRoot() : joinPath(this.environmentService.workspaceStorageHome, oldWorkspaceId, "chatSessions");
    const newStorageRoot = isNewWorkspaceEmpty ? this.ocResolveEmptyWindowSessionsRoot() : joinPath(this.environmentService.workspaceStorageHome, newWorkspaceId, "chatSessions");
    if (isEqual2(oldStorageRoot, newStorageRoot) || true) {
      // AllDe unified-sessions: 切换工作区不再搬对话
      return;
    }
    this.storageRoot = newStorageRoot;
    await this.migrateSessionsToNewWorkspace(oldStorageRoot, wasEmptyWindow, isNewWorkspaceEmpty);
  }
  async migrateSessionsToNewWorkspace(oldStorageRoot, wasEmptyWindow, isNewWorkspaceEmpty) {
    try {
      const oldStorageExists = await this.fileService.exists(oldStorageRoot);
      if (!oldStorageExists) {
        this.logService.info(`ChatSessionStore: Old storage location does not exist, skipping migration`);
        return;
      }
      const oldDirectory = await this.fileService.resolve(oldStorageRoot);
      if (!oldDirectory.children) {
        this.logService.info(`ChatSessionStore: No children in old storage location, skipping migration`);
        return;
      }
      this.logService.info(`ChatSessionStore: Found ${oldDirectory.children.length} files in old storage location`);
      let migratedCount = 0;
      for (const child of oldDirectory.children) {
        if (!child.isDirectory && (child.name.endsWith(".json") || child.name.endsWith(".jsonl"))) {
          const oldFilePath = child.resource;
          const newFilePath = joinPath(this.storageRoot, child.name);
          try {
            await this.fileService.copy(oldFilePath, newFilePath, false);
            migratedCount++;
          } catch (e) {
            if (toFileOperationResult(e) === 4 /* FILE_MOVE_CONFLICT */) {
              this.logService.trace(`ChatSessionStore: Session file ${child.name} already exists at target, skipping`);
            } else {
              this.reportError("sessionMigration", `Error migrating chat session file ${child.name}`, e);
            }
          }
        }
      }
      this.logService.info(`ChatSessionStore: Copied ${migratedCount} chat session files from ${wasEmptyWindow ? "empty window" : oldStorageRoot.toString()} to ${isNewWorkspaceEmpty ? "empty window" : this.storageRoot.toString()} (originals preserved at old location)`);
      this.indexCache = void 0;
      try {
        await this.flushIndex();
      } catch (e) {
        this.reportError("migrateWorkspace", "Error flushing chat session index after workspace migration", e);
      }
    } catch (e) {
      this.reportError("migrateWorkspace", "Error migrating chat sessions to new workspace", e);
    }
  }
  async storeSessions(sessions) {
    if (this.shuttingDown) {
      return;
    }
    const pendingIds = sessions.map((s) => s?.sessionId).filter(Boolean);
    const pendingMap = this._ocPendingWriteBySession ?? (this._ocPendingWriteBySession = new Map());
    let taskPromise;
    try {
      taskPromise = this.storeQueue.queue(async () => {
        try {
          await Promise.all(sessions.map((session) => this.writeSession(session)));
          await this.trimEntries();
          await this.flushIndex();
        } catch (e) {
          this.reportError("storeSessions", "Error storing chat sessions", e);
        }
      });
      this.storeTask = taskPromise;
      for (const sid of pendingIds) pendingMap.set(sid, taskPromise);
      await taskPromise;
    } finally {
      for (const sid of pendingIds) {
        if (pendingMap.get(sid) === taskPromise) pendingMap.delete(sid);
      }
      if (this.storeTask === taskPromise) this.storeTask = void 0;
    }
  }
  async storeSessionsMetadataOnly(sessions) {
    if (this.shuttingDown) {
      return;
    }
    try {
      this.storeTask = this.storeQueue.queue(async () => {
        try {
          await Promise.all(sessions.map((session) => this.writeSessionMetadataOnly(session)));
          await this.flushIndex();
        } catch (e) {
          this.reportError("storeSessions", "Error storing chat sessions", e);
        }
      });
      await this.storeTask;
    } finally {
      this.storeTask = void 0;
    }
  }
  async storeTransferSession(transferData, session) {
    const index2 = this.getTransferredSessionIndex();
    const workspaceKey = transferData.toWorkspace.toString();
    const existingTransfer = index2[workspaceKey];
    if (existingTransfer) {
      try {
        const existingSessionResource = URI.revive(existingTransfer.sessionResource);
        if (existingSessionResource && LocalChatSessionUri.parseLocalSessionId(existingSessionResource)) {
          const existingStorageLocation = this.getTransferredSessionStorageLocation(existingSessionResource);
          await this.fileService.del(existingStorageLocation);
        }
      } catch (e) {
        if (toFileOperationResult(e) !== 1 /* FILE_NOT_FOUND */) {
          this.reportError("storeTransferSession", "Error deleting old transferred session file", e);
        }
      }
    }
    try {
      const content2 = stringifyEntryWithFallback(session);
      const storageLocation = this.getTransferredSessionStorageLocation(session.sessionResource);
      await this.fileService.writeFile(storageLocation, VSBuffer.fromString(content2));
    } catch (e) {
      this.reportError("sessionWrite", "Error writing chat session", e);
      return;
    }
    index2[workspaceKey] = transferData;
    try {
      this.storageService.store(ChatTransferIndexStorageKey, index2, 0 /* PROFILE */, 1 /* MACHINE */);
    } catch (e) {
      this.reportError("storeTransferSession", "Error storing chat transfer session", e);
    }
  }
  getTransferredSessionIndex() {
    try {
      const data = this.storageService.getObject(ChatTransferIndexStorageKey, 0 /* PROFILE */, {});
      return data;
    } catch (e) {
      this.reportError("getTransferredSessionIndex", "Error reading chat transfer index", e);
      return {};
    }
  }
  static {
    this.TRANSFER_EXPIRATION_MS = 60 * 1e3 * 5;
  }
  getTransferredSessionData() {
    try {
      const index2 = this.getTransferredSessionIndex();
      const workspaceFolders = this.workspaceContextService.getWorkspace().folders;
      if (workspaceFolders.length !== 1) {
        return void 0;
      }
      const workspaceKey = workspaceFolders[0].uri.toString();
      const transferredSessionForWorkspace = index2[workspaceKey];
      if (!transferredSessionForWorkspace) {
        return void 0;
      }
      const revivedTransferData = revive(transferredSessionForWorkspace);
      if (Date.now() - transferredSessionForWorkspace.timestampInMilliseconds > ChatSessionStore.TRANSFER_EXPIRATION_MS) {
        this.logService.info("ChatSessionStore: Transferred session has expired");
        this.cleanupTransferredSession(revivedTransferData.sessionResource);
        return void 0;
      }
      return !!LocalChatSessionUri.parseLocalSessionId(revivedTransferData.sessionResource) && revivedTransferData.sessionResource;
    } catch (e) {
      this.reportError("getTransferredSession", "Error getting transferred chat session URI", e);
      return void 0;
    }
  }
  async readTransferredSession(sessionResource) {
    try {
      const storageLocation = this.getTransferredSessionStorageLocation(sessionResource);
      const sessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
      if (!sessionId) {
        return void 0;
      }
      const sessionData = await this.readSessionFromLocation(storageLocation, void 0, sessionId);
      await this.cleanupTransferredSession(sessionResource);
      return sessionData;
    } catch (e) {
      this.reportError("getTransferredSession", "Error getting transferred chat session", e);
      return void 0;
    }
  }
  async cleanupTransferredSession(sessionResource) {
    try {
      const index2 = this.getTransferredSessionIndex();
      const workspaceFolders = this.workspaceContextService.getWorkspace().folders;
      if (workspaceFolders.length === 1) {
        const workspaceKey = workspaceFolders[0].uri.toString();
        delete index2[workspaceKey];
        this.storageService.store(ChatTransferIndexStorageKey, index2, 0 /* PROFILE */, 1 /* MACHINE */);
      }
      const storageLocation = this.getTransferredSessionStorageLocation(sessionResource);
      await this.fileService.del(storageLocation);
    } catch (e) {
      if (toFileOperationResult(e) !== 1 /* FILE_NOT_FOUND */) {
        this.reportError("cleanupTransferredSession", "Error cleaning up transferred session", e);
      }
    }
  }
  async writeSession(session) {
    try {
      if (!session || session._isDisposed || session._store?.isDisposed || session.isDeleted) return;
      if (this.ocDeleted?.has(session.sessionId)) return;
      const reqCount = session instanceof ChatModel ? session.getRequests().length : (Array.isArray(session.requests) ? session.requests.length : 0);
      if (reqCount === 0 && await this.ocDiskHasRequests(session.sessionId)) {
        this.logService?.warn?.(`[AllDe] skip overwriting non-empty chat session ${session.sessionId} with empty requests`);
        return;
      }
      this._ocSelfWriteAt?.set(session.sessionId, Date.now());
      if (!session._ocRemoteStreaming) {
        const staleSnap = this._ocLatestHubSnapshots?.get(session.sessionId);
        if (staleSnap && (staleSnap.isRemoteStreaming || !session._ocSyncedFromExternal)) {
          this._ocLatestHubSnapshots.delete(session.sessionId);
        }
      }
      const index2 = this.internalGetIndex();
      const storageLocation = this.getStorageLocation(session.sessionId);
      if (storageLocation.log) {
        if (session instanceof ChatModel) {
          if (!session.dataSerializer) {
            session.dataSerializer = new ChatSessionOperationLog();
          }
          let op;
          let data;
          try {
            ({ op, data } = session.dataSerializer.write(session));
          } catch (e) {
            if (!this._didReportIssue) {
              this._didReportIssue = true;
              this.dialogService.prompt({
                custom: true,
                // so text is copyable
                title: localize(12995, null),
                message: localize(12996, null, e.stack || toErrorMessage(e)),
                buttons: [
                  { label: localize(12999, null), run: () => this.openerService.open("https://github.com/microsoft/vscode/issues/new?template=bug_report.md") }
                ]
              });
            }
            throw e;
          }
          if (data.byteLength > 0) {
            await this.fileService.writeFile(storageLocation.log, data, { append: op === "append" });
          }
          session.dataSerializer.confirmWrite();
        } else {
          const content2 = new ChatSessionOperationLog().createInitialFromSerialized(session);
          await this.fileService.writeFile(storageLocation.log, content2);
        }
      } else {
        await this.fileService.writeFile(storageLocation.flat, VSBuffer.fromString(stringifyEntryWithFallback(session)));
      }
      const newMetadata = await getSessionMetadata(session);
      index2.entries[session.sessionId] = newMetadata;
    } catch (e) {
      this.reportError("sessionWrite", "Error writing chat session", e);
    }
  }
  async writeSessionMetadataOnly(session) {
    if (LocalChatSessionUri.parseLocalSessionId(session.sessionResource)) {
      return;
    }
    try {
      const index2 = this.internalGetIndex();
      const externalSessionId = session.sessionResource.toString();
      index2.entries[externalSessionId] = await getSessionMetadata(session);
    } catch (e) {
      this.reportError("sessionMetadataWrite", "Error writing chat session metadata", e);
    }
  }
  async flushIndex() {
    const index2 = this.internalGetIndex();
    this.ocMergeStoredIndex(index2);
    try {
      this.storageService.store(ChatIndexStorageKey, index2, this.getIndexStorageScope(), 1 /* MACHINE */);
      if (!this._ocApplyingSharedStorage) {
        this.ocSchedulePublishSharedMeta();
      }
    } catch (e) {
      this.reportError("indexWrite", "Error writing index", e);
    }
  }
  getIndexStorageScope() {
    const workspace = this.workspaceContextService.getWorkspace();
    const isEmptyWindow = !workspace.configuration && workspace.folders.length === 0;
    return -1 /* APPLICATION */;
  }
  // AllDe unified-sessions: 合并其它窗口写入的索引，避免多窗口互相覆盖
  ocMergeStoredIndex(index2) {
    try {
      const raw = this.storageService.get(ChatIndexStorageKey, -1 /* APPLICATION */, void 0);
      if (!raw) return;
      const stored = JSON.parse(raw);
      for (const [k, v] of Object.entries(stored?.entries || {})) {
        if (!(k in index2.entries) && !this.ocDeleted?.has(k) && isChatSessionEntryMetadata(v)) index2.entries[k] = v;
      }
    } catch {}
  }
  // AllDe unified-sessions: 一次性把旧的按工作区保存的对话并入统一库（原文件保留）
  async ocMergeLegacyStores() {
    const DONE_KEY = "allde.chat.unifiedStore.mergedDirs";
    const WS_KEY = "allde.chat.sessionWorkspaces";
    try {
      let done;
      try { done = new Set(JSON.parse(this.storageService.get(DONE_KEY, -1, "[]"))); } catch { done = new Set(); }
      const wsHome = this.environmentService.workspaceStorageHome;
      if (!await this.fileService.exists(wsHome)) return;
      const dirs = (await this.fileService.resolve(wsHome)).children || [];
      const index2 = this.internalGetIndex();
      let wsMap = {};
      try { wsMap = JSON.parse(this.storageService.get(WS_KEY, -1, "{}")) || {}; } catch {}
      let added = 0, mapChanged = false, doneChanged = false;
      for (const d of dirs) {
        if (!d.isDirectory || done.has(d.name)) continue;
        const root = joinPath(d.resource, "chatSessions");
        let folder;
        try {
          const wj = JSON.parse((await this.fileService.readFile(joinPath(d.resource, "workspace.json"))).value.toString());
          if (wj && typeof wj.folder === "string") folder = URI.parse(wj.folder);
        } catch {}
        if (await this.fileService.exists(root)) {
          const st = await this.fileService.resolve(root);
          const byId = new Map();
          for (const c of st.children || []) {
            const m = !c.isDirectory && /^(.+)\.(jsonl|json)$/.exec(c.name);
            if (!m) continue;
            const e = byId.get(m[1]) || {};
            e[m[2]] = c.resource;
            byId.set(m[1], e);
          }
          for (const [id2, files] of byId) {
            if (index2.entries[id2]) continue;
            const read = await this.readSessionFromLocation(files.json || joinPath(root, id2 + ".json"), files.jsonl, id2);
            const data = read?.value;
            if (!data || !Array.isArray(data.requests) || data.requests.length === 0) continue;
            let ok = true;
            for (const src of [files.jsonl, files.json]) {
              if (!src) continue;
              const target = joinPath(this.storageRoot, src.path.split("/").pop());
              try { if (!await this.fileService.exists(target)) await this.fileService.copy(src, target, false); } catch (e) { ok = false; this.reportError("ocMerge", "copy failed " + id2, e); }
            }
            if (!ok) continue;
            const meta = await getSessionMetadata(data);
            meta.sessionId = id2;
            index2.entries[id2] = meta;
            added++;
            if (folder && folder.scheme === "file") {
              const key = LocalChatSessionUri.forSession(id2).toString();
              if (!wsMap[key]) {
                const p = folder.fsPath;
                wsMap[key] = { kind: "folder", path: p, name: p.split(/[\\/]/).filter(Boolean).pop() || p, updated: meta.lastMessageDate || Date.now() };
                mapChanged = true;
              }
            }
          }
        }
        done.add(d.name);
        doneChanged = true;
      }
      if (added) {
        this.logService.info(`ChatSessionStore: merged ${added} sessions from per-workspace stores`);
        await this.flushIndex();
      }
      if (mapChanged) this.storageService.store(WS_KEY, JSON.stringify(wsMap), -1, 1);
      if (doneChanged) this.storageService.store(DONE_KEY, JSON.stringify([...done]), -1, 1);
    } catch (e) {
      this.reportError("ocMerge", "merge legacy chat stores failed", e);
    }
  }
  // AllDe chat-persist-guard: 自动找回会话目录中已落盘但索引未来得及刷入 state.vscdb 的孤立对话文件
  async ocRecoverOrphanSessions() {
    try {
      if (!await this.fileService.exists(this.storageRoot)) return;
      const st = await this.fileService.resolve(this.storageRoot);
      const index2 = this.internalGetIndex();
      this.ocMergeStoredIndex(index2);
      const byId = new Map();
      for (const c of st.children || []) {
        if (c.name.startsWith("_") || c.name.startsWith(".")) continue;
        const m = !c.isDirectory && /^([0-9a-fA-F-]{8,}|[A-Za-z0-9_-]{8,})\.(jsonl|json)$/.exec(c.name);
        if (!m) continue;
        const e = byId.get(m[1]) || {};
        e[m[2]] = c.resource;
        byId.set(m[1], e);
      }
      let recovered = 0;
      for (const [id2, files] of byId) {
        const existing = index2.entries[id2];
        if (this.ocDeleted?.has(id2) || existing?.isExternal || firstChatTitleLine(existing?.title)) continue;
        try {
          const read = await this.readSessionFromLocation(files.json || joinPath(this.storageRoot, id2 + ".json"), files.jsonl, id2);
          const data = read?.value;
          if (!data || (!data.requests?.length && !firstChatTitleLine(data.customTitle))) continue;
          if (this.ocDeleted?.has(id2) || index2.entries[id2] !== existing) continue;
          if (existing) {
            // Older versions indexed a lone CR. Repair only the title, never stats or activity.
            if (firstChatTitleLine(existing.title)) continue;
            existing.title = storedChatTitle(data);
          } else {
            index2.entries[id2] = { ...await getSessionMetadata(data), sessionId: id2 };
          }
          recovered++;
        } catch {}
      }
      if (recovered > 0) {
        this.logService.info(`ChatSessionStore: recovered ${recovered} session index entries or titles from disk`);
        await this.flushIndex();
        try { await this.storageService.flush(); } catch {}
      }
    } catch (e) {
      this.reportError("ocRecover", "recover orphan chat sessions failed", e);
    }
  }
  async trimEntries() {
    const index2 = this.internalGetIndex();
    const entries2 = Object.entries(index2.entries).filter(([_id, entry]) => !entry.isExternal).sort((a, b) => b[1].lastMessageDate - a[1].lastMessageDate).map(([id2]) => id2);
    if (entries2.length > maxPersistedSessions) {
      const entriesToDelete = entries2.slice(maxPersistedSessions);
      for (const entry of entriesToDelete) {
        delete index2.entries[entry];
      }
      this.logService.trace(`ChatSessionStore: Trimmed ${entriesToDelete.length} old chat sessions from index`);
    }
  }
  async internalDeleteSession(sessionId) {
    this.ocDeleted?.add(sessionId);
    this.ocDeletedAt?.set(sessionId, Date.now());
    this._ocLatestHubSnapshots?.delete(sessionId);
    const index2 = this.internalGetIndex();
    if (!index2.entries[sessionId]) {
      return;
    }
    let storageLocation;
    try {
      storageLocation = this.getStorageLocation(sessionId);
    } catch (e) {
      this.reportError("invalidSessionId", `Removing invalid chat session from index: ${sessionId}`, e);
      delete index2.entries[sessionId];
      this.ocDeleted?.add(sessionId);
      return;
    }
    this.ocDeleted?.add(sessionId);
    for (const uri5 of [storageLocation.flat, storageLocation.log]) {
      try {
        if (uri5) {
          await this.fileService.del(uri5);
        }
      } catch (e) {
        if (toFileOperationResult(e) !== 1 /* FILE_NOT_FOUND */) {
          this.reportError("sessionDelete", "Error deleting chat session", e);
        }
      }
      delete index2.entries[sessionId];
    }
  }
  hasSessions() {
    return Object.keys(this.internalGetIndex().entries).length > 0;
  }
  // AllDe：被丢弃的“空”模型可能只是还没加载完的已有对话（例如重启后在别的工作区窗口里恢复上次对话）。
  // 磁盘上已有带请求的会话内容时，不能当成空对话删除并写入删除标记。
  async ocHasStoredRequests(sessionId) {
    if (this._ocLocalGeneratingIds?.has(sessionId)) return true;
    if (await this.ocDiskHasRequests(sessionId)) return true;
    if (await this.ocHubHasRequests(sessionId)) return true;
    return false;
  }
  // AllDe：只看本机对话文件里是否已有消息（不看列表标记）；先读前 64KB，避免把 60MB+ 会话全量读入内存
  async ocDiskHasRequests(sessionId) {
    let loc;
    try { loc = this.getStorageLocation(sessionId); } catch { return false; }
    const PROBE_BYTES = 65536;
    for (const uri of [loc.log, loc.flat]) {
      if (!uri) continue;
      try {
        const head = await this.fileService.readFile(uri, { length: PROBE_BYTES });
        if (head.value.toString().includes('"requestId"')) return true;
        if (head.value.byteLength < PROBE_BYTES) continue;
        const full = await this.fileService.readFile(uri);
        if (full.value.toString().includes('"requestId"')) return true;
      } catch {}
    }
    return false;
  }
  isSessionEmpty(sessionId) {
    const index2 = this.internalGetIndex();
    return index2.entries[sessionId]?.isEmpty ?? true;
  }
  async deleteSession(sessionId) {
    await this.storeQueue.queue(async () => {
      await this.internalDeleteSession(sessionId);
      await this.flushIndex();
    });
  }
  async clearAllSessions() {
    await this.storeQueue.queue(async () => {
      const index2 = this.internalGetIndex();
      const entries2 = Object.keys(index2.entries);
      this.logService.info(`ChatSessionStore: Clearing ${entries2.length} chat sessions`);
      await Promise.all(entries2.map((entry) => this.internalDeleteSession(entry)));
      await this.flushIndex();
    });
  }
  async setSessionTitle(sessionId, title) {
    if (!firstChatTitleLine(title)) return;
    await this.storeQueue.queue(async () => {
      const index2 = this.internalGetIndex();
      const entry = index2.entries[sessionId];
      if (entry) {
        entry.title = title;
        await this.flushIndex();
      }
    });
  }
  reportError(reasonForTelemetry, message, error) {
    const fileOperationReason = error && toFileOperationResult(error);
    if (fileOperationReason === 1 /* FILE_NOT_FOUND */) {
      this.logService.trace(`ChatSessionStore: ` + message, toErrorMessage(error));
    } else {
      this.logService.error(`ChatSessionStore: ` + message, toErrorMessage(error));
    }
    this.telemetryService.publicLog2("chatSessionStoreError", {
      reason: reasonForTelemetry,
      fileOperationReason: fileOperationReason ?? -1
    });
  }
  internalGetIndex() {
    if (this.indexCache) {
      return this.indexCache;
    }
    const data = this.storageService.get(ChatIndexStorageKey, this.getIndexStorageScope(), void 0);
    if (!data) {
      this.indexCache = { version: 1, entries: {} };
      return this.indexCache;
    }
    try {
      const index2 = JSON.parse(data);
      if (isChatSessionIndex(index2)) {
        this.indexCache = index2;
      } else {
        this.reportError("invalidIndexFormat", `Invalid index format: ${data}`);
        this.indexCache = { version: 1, entries: {} };
      }
    } catch (e) {
      this.reportError("invalidIndexJSON", `Index corrupt: ${data}`, e);
      this.indexCache = { version: 1, entries: {} };
    }
    for (const entry of Object.values(this.indexCache.entries)) {
      entry.timing ??= {
        created: entry.lastMessageDate,
        lastRequestStarted: void 0,
        lastRequestEnded: entry.lastMessageDate
      };
      entry.lastResponseState ??= entry.lastResponseState === 0 /* Pending */ || entry.lastResponseState === 4 /* NeedsInput */ ? 1 /* Complete */ : entry.lastResponseState || 1 /* Complete */;
    }
    return this.indexCache;
  }
  async getIndex() {
    return this.storeQueue.queue(async () => {
      return this.internalGetIndex().entries;
    });
  }
  getMetadataForSessionSync(sessionResource) {
    const index2 = this.internalGetIndex();
    return index2.entries[this.getIndexKey(sessionResource)];
  }
  getIndexKey(sessionResource) {
    const sessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    return sessionId ?? sessionResource.toString();
  }
  logIndex() {
    const data = this.storageService.get(ChatIndexStorageKey, this.getIndexStorageScope(), void 0);
    this.logService.info("ChatSessionStore index: ", data);
  }
  async migrateDataIfNeeded(getInitialData) {
    await this.storeQueue.queue(async () => {
      const data = this.storageService.get(ChatIndexStorageKey, this.getIndexStorageScope(), void 0);
      const needsMigrationFromStorageService = !data;
      if (needsMigrationFromStorageService) {
        const initialData = getInitialData();
        if (initialData) {
          await this.migrate(initialData);
        }
      }
    });
  }
  async migrate(initialData) {
    const numSessions = Object.keys(initialData).length;
    this.logService.info(`ChatSessionStore: Migrating ${numSessions} chat sessions from storage service to file system`);
    await Promise.all(Object.values(initialData).map(async (session) => {
      await this.writeSession(session);
    }));
    await this.flushIndex();
  }
  async readSession(sessionId) {
    // Only wait for an in-flight write targeting THIS exact session rather than blocking
    // behind the global storeQueue (other sessions' writes / index flushes / startup scans).
    const pendingWrite = this._ocPendingWriteBySession?.get(sessionId);
    if (pendingWrite) {
      try { await pendingWrite; } catch {}
    }
    const snap = this._ocLatestHubSnapshots?.get(sessionId);
    let storageLocation;
    try {
      storageLocation = this.getStorageLocation(sessionId);
    } catch (e) {
      this.reportError("invalidSessionId", `Ignoring invalid chat session from index: ${sessionId}`, e);
      const index2 = this.internalGetIndex();
      if (index2.entries[sessionId]) {
        delete index2.entries[sessionId];
        await this.storeQueue.queue(() => this.flushIndex());
      }
      return void 0;
    }
    const diskRes = await this.readSessionFromLocation(storageLocation.flat, storageLocation.log, sessionId);
    const diskReqLen = diskRes?.value?.requests?.length || 0;
    let snapData = snap?.data;
    const hubFallback = this._ocHubResourceBySessionId?.get(sessionId);
    let hubResource = snap?.hubResource || hubFallback?.hubResource;
    if (!snapData && !hubResource && diskReqLen === 0) {
      hubResource = await this.ocFindHubResourceForSession(sessionId);
    }
    const hubUpdatedMs = snap?.updatedMs || hubFallback?.updatedMs || 0;
    if (!snapData && hubResource) {
      const diskMtime = this._ocSessionFileState?.get(sessionId)?.mtime || 0;
      if (!diskRes?.value || diskReqLen === 0 || snap?.isRemoteStreaming || hubUpdatedMs > diskMtime + 500) {
        try {
          const parsedHub = JSON.parse((await this.fileService.readFile(hubResource)).value.toString());
          if (!parsedHub?.deleted && parsedHub?.data && typeof parsedHub.data === "object") snapData = parsedHub.data;
        } catch {}
      }
    }
    if (snapData) {
      try {
        const clonedSnap = snap?.data ? (typeof structuredClone === "function" ? structuredClone(snapData) : JSON.parse(JSON.stringify(snapData))) : snapData;
        const revived = revive(clonedSnap);
        if (Array.isArray(revived?.requests)) {
          for (const request2 of revived.requests) {
            if (Array.isArray(request2.response)) {
              request2.response = request2.response.map((response) => typeof response === "string" ? new MarkdownString(response) : response);
            } else if (typeof request2.response === "string") {
              request2.response = [new MarkdownString(request2.response)];
            }
          }
        }
        const snapNorm = normalizeSerializableChatData(revived);
        const snapReqLen = snapNorm?.requests?.length || 0;
        const ownedLocally = Boolean(
          this._ocLocalGeneratingIds?.has?.(sessionId) ||
          globalThis.__ocLocalOwnedSessionIds?.has?.(sessionId)
        );
        const effectiveRemoteStreaming = Boolean(snap?.isRemoteStreaming && !ownedLocally);
        const fromHub = snapshotActivity(snapNorm, effectiveRemoteStreaming);
        const onDisk = diskRes?.value && snapshotActivity(diskRes.value, false);
        const diskLastReq = diskRes?.value?.requests?.at?.(-1);
        const diskLastState = diskLastReq?.modelState?.value;
        const diskTurnCompleted = Boolean(
          diskLastReq &&
          onDisk?.ocLastRequestId &&
          onDisk.ocLastRequestId === fromHub.ocLastRequestId &&
          (diskLastState === 1 || diskLastState === 2 || diskLastState === 3 || diskLastReq.isCanceled || diskLastReq.result)
        );
        const sameActiveTurn = Boolean(effectiveRemoteStreaming && !diskTurnCompleted && fromHub.ocLastRequestId && fromHub.ocLastRequestId === onDisk?.ocLastRequestId);
        if (!onDisk || (diskReqLen === 0 && snapReqLen > 0) || sameActiveTurn || (!diskTurnCompleted && !olderActivity(fromHub, onDisk) &&
            (fromHub.lastMessageDate > onDisk.lastMessageDate || effectiveRemoteStreaming || snapReqLen > diskReqLen ||
              (hubUpdatedMs > (this._ocSessionFileState?.get(sessionId)?.mtime || 0) + 500 && snapReqLen >= diskReqLen)))) {
          ocBackfillSessionInputState(snapNorm, diskRes?.value?.inputState);
          if (!snapNorm.customTitle && diskRes?.value?.customTitle) {
            snapNorm.customTitle = diskRes.value.customTitle;
          }
          if (diskReqLen === 0 && snapReqLen > 0 && !this.ocDeleted?.has(sessionId)) {
            try {
              if (storageLocation.log) {
                const healedBuf = new ChatSessionOperationLog().createInitialFromSerialized(snapNorm);
                await this.fileService.writeFile(storageLocation.log, healedBuf);
              } else {
                await this.fileService.writeFile(storageLocation.flat, VSBuffer.fromString(stringifyEntryWithFallback(snapNorm)));
              }
              this._ocSelfWriteAt?.set(sessionId, Date.now());
              this.logService?.info?.(`[AllDe] recovered empty disk chat session ${sessionId} (${snapReqLen} request(s)) from workspace hub`);
            } catch {}
            return { value: snapNorm, serializer: new ChatSessionOperationLog() };
          }
          return { value: snapNorm, serializer: diskRes?.serializer || new ChatSessionOperationLog() };
        }
      } catch {}
    }
    if (diskRes?.value) {
      ocBackfillSessionInputState(diskRes.value, void 0);
    }
    return diskRes;
  }
  async readSessionFromLocation(flatStorageLocation, logStorageLocation, sessionId) {
    let fromLocation = flatStorageLocation;
    let rawData;
    if (logStorageLocation) {
      try {
        rawData = (await this.fileService.readFile(logStorageLocation)).value;
        fromLocation = logStorageLocation;
      } catch (e) {
        this.reportError("sessionReadFile", `Error reading log chat session file ${sessionId}`, e);
      }
    }
    if (!rawData) {
      try {
        rawData = (await this.fileService.readFile(flatStorageLocation)).value;
        fromLocation = flatStorageLocation;
      } catch (e) {
        this.reportError("sessionReadFile", `Error reading flat chat session file ${sessionId}`, e);
        if (toFileOperationResult(e) === 1 /* FILE_NOT_FOUND */ && this.previousEmptyWindowStorageRoot) {
          rawData = await this.readSessionFromPreviousLocation(sessionId);
        }
      }
    }
    if (!rawData) {
      return void 0;
    }
    try {
      let session;
      const log4 = new ChatSessionOperationLog();
      if (fromLocation === logStorageLocation) {
        session = revive(log4.read(rawData));
      } else {
        session = revive(JSON.parse(rawData.toString()));
      }
      for (const request2 of session.requests) {
        if (Array.isArray(request2.response)) {
          request2.response = request2.response.map((response) => {
            if (typeof response === "string") {
              return new MarkdownString(response);
            }
            return response;
          });
        } else if (typeof request2.response === "string") {
          request2.response = [new MarkdownString(request2.response)];
        }
      }
      return { value: normalizeSerializableChatData(session), serializer: log4 };
    } catch (err) {
      this.reportError("malformedSession", `Malformed session data in ${fromLocation.fsPath}: [${rawData.slice(0, 20).toString()}${rawData.byteLength > 20 ? "..." : ""}]`, err);
      return void 0;
    }
  }
  async readSessionFromPreviousLocation(sessionId) {
    let rawData;
    if (this.previousEmptyWindowStorageRoot) {
      const storageLocation2 = getChatSessionStorageResource(this.previousEmptyWindowStorageRoot, sessionId, ".json");
      try {
        rawData = (await this.fileService.readFile(storageLocation2)).value;
        this.logService.info(`ChatSessionStore: Read chat session ${sessionId} from previous location`);
      } catch (e) {
        this.reportError("sessionReadFile", `Error reading chat session file ${sessionId} from previous location`, e);
        return void 0;
      }
    }
    return rawData;
  }
  getStorageLocation(chatSessionId) {
    return {
      flat: getChatSessionStorageResource(this.storageRoot, chatSessionId, ".json"),
      // todo@connor4312: remove after stabilizing
      log: this.configurationService.getValue("chat.useLogSessionStorage") !== false ? getChatSessionStorageResource(this.storageRoot, chatSessionId, ".jsonl") : void 0
    };
  }
  getTransferredSessionStorageLocation(sessionResource) {
    const sessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    if (!sessionId) {
      throw new Error(`Invalid local chat session resource: ${sessionResource.toString()}`);
    }
    return getChatSessionStorageResource(this.transferredSessionStorageRoot, sessionId, ".json");
  }
  /**
   * Synchronously update the in-memory index entries for the given sessions
   * and flush the index to storage. This ensures the index is persisted
   * even when called from a synchronous `onWillSaveState` handler where
   * async file-write work would complete after the storage service has
   * already flushed.
   */
  updateAndFlushIndexSync(localSessions, externalSessions) {
    const index2 = this.internalGetIndex();
    this.ocMergeStoredIndex(index2);
    for (const session of localSessions) {
      if (!session || session._isDisposed || session._store?.isDisposed || session.isDeleted) continue;
      const nextMeta = getSessionMetadataSync(session);
      const prevMeta = index2.entries[session.sessionId];
      if (nextMeta.isEmpty && prevMeta && prevMeta.isEmpty === false) continue;
      index2.entries[session.sessionId] = nextMeta;
    }
    for (const session of externalSessions) {
      if (!session || session._isDisposed || session._store?.isDisposed || session.isDeleted) continue;
      const externalSessionId = session.sessionResource.toString();
      index2.entries[externalSessionId] = getSessionMetadataSync(session);
    }
    try {
      this.storageService.store(ChatIndexStorageKey, index2, this.getIndexStorageScope(), 1 /* MACHINE */);
    } catch (e) {
      this.reportError("indexWrite", "Error writing index synchronously", e);
    }
  }
  getChatStorageFolder() {
    return this.storageRoot;
  }
};

ChatSessionStore = __decorateClass([
  __decorateParam(0, IFileService),
  __decorateParam(1, IEnvironmentService),
  __decorateParam(2, ILogService),
  __decorateParam(3, IWorkspaceContextService),
  __decorateParam(4, ITelemetryService),
  __decorateParam(5, IStorageService),
  __decorateParam(6, ILifecycleService),
  __decorateParam(7, IUserDataProfilesService),
  __decorateParam(8, IConfigurationService),
  __decorateParam(9, IWorkspaceEditingService),
  __decorateParam(10, IDialogService),
  __decorateParam(11, IOpenerService)
], ChatSessionStore);

function isChatSessionEntryMetadata(obj) {
  return !!obj && typeof obj === "object" && typeof obj.sessionId === "string" && typeof obj.title === "string" && typeof obj.lastMessageDate === "number";
}

function isChatSessionIndex(data) {
  if (typeof data !== "object" || data === null) {
    return false;
  }
  const index2 = data;
  if (index2.version !== 1) {
    return false;
  }
  if (typeof index2.entries !== "object" || index2.entries === null) {
    return false;
  }
  for (const key3 in index2.entries) {
    if (!isChatSessionEntryMetadata(index2.entries[key3])) {
      return false;
    }
  }
  return true;
}

function activityChanged(cur, next) {
  return cur.lastMessageDate !== next.lastMessageDate || cur.lastResponseState !== next.lastResponseState ||
    cur.ocLastRequestId !== next.ocLastRequestId || cur.ocModelLabel !== next.ocModelLabel ||
    cur.timing?.lastRequestStarted !== next.timing.lastRequestStarted || cur.timing?.lastRequestEnded !== next.timing.lastRequestEnded ||
    cur.timing?.updated !== next.timing.updated;
}

function getSessionMetadataSync(session) {
  const title = session.customTitle || session.title;
  let lastResponseState = session.lastRequest?.response?.state ?? 1 /* Complete */;
  if (lastResponseState === 0 /* Pending */ || lastResponseState === 4 /* NeedsInput */) {
    lastResponseState = 2 /* Cancelled */;
  }
  const isExternal = !LocalChatSessionUri.parseLocalSessionId(session.sessionResource);
  const selected = session.inputModel.state.get()?.selectedModel, last = session.lastRequest;
  const ocModelLabel = sessionModelLabel(selected, last, session.ocModelLabel);
  const rawInputState = isExternal ? session.inputModel.toJSON() : void 0;
  const inputState = rawInputState ? { ...rawInputState, attachments: [] } : void 0;
  return {
    sessionId: session.sessionId,
    title: title || localize(12998, null),
    lastMessageDate: session.lastMessageDate,
    timing: session.timing,
    initialLocation: session.initialLocation,
    hasPendingEdits: session.editingSession?.entries.get().some((e) => e.state.get() === 0 /* Modified */) ?? false,
    stats: currentSessionStats(session),
    isEmpty: session.getRequests().length === 0,
    isExternal,
    lastResponseState,
    ocModelLabel,
    ocLastRequestId: last?.id,
    permissionLevel: session.inputModel.state.get()?.permissionLevel,
    inputState,
    workingDirectory: session.workingDirectory?.toString()
  };
}

function storedChatTitle(session, previousTitle) {
  if (firstChatTitleLine(session.customTitle)) return session.customTitle;
  if (firstChatTitleLine(previousTitle)) return previousTitle;
  return ChatModel.getDefaultTitle(session.requests) || localize(12998, null);
}

async function getSessionMetadata(session) {
  if (session instanceof ChatModel) {
    const metadata = getSessionMetadataSync(session);
    metadata.stats = await awaitStatsForSession(session);
    return metadata;
  }
  return {
    sessionId: session.sessionId,
    title: storedChatTitle(session),
    ...snapshotActivity(session, false),
    initialLocation: session.initialLocation,
    hasPendingEdits: false,
    isEmpty: session.requests.length === 0,
    isExternal: false
  };
}
export { isChatSessionEntryMetadata, isChatSessionIndex, getSessionMetadataSync, getSessionMetadata, maxPersistedSessions, ChatIndexStorageKey, ChatTransferIndexStorageKey, ChatSessionStore };

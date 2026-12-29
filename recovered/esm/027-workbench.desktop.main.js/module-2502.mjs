// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chatService/allDeSharedChat.ts
import { sessionModelLabel } from "./allde-session-activity.mjs";
import { Disposable, DisposableStore } from "./module-0012.mjs";
import { RunOnceScheduler } from "./module-0036.mjs";
import { autorun } from "./module-0052.mjs";
import { LocalChatSessionUri } from "./module-0961.mjs";
import { stringifyEntryWithFallback } from "./module-2499.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ILogService } from "./module-0095.mjs";


// src/vs/workbench/contrib/chat/common/chatService/allDeSharedChat.ts
var ALLDE_SHARED_CHAT_SETTING = "allde.chat.sharedHistory";
var OC_HUB_SOFT_TRIM_CHARS = 3 * 1024 * 1024;
var OC_HUB_HARD_MAX_BYTES = 120 * 1024 * 1024;
var ocHubCompletedPartCache = /* @__PURE__ */ new WeakMap();

function isSharedChatBlockingError(err) {
  const msg = String(err?.message || err || "");
  return /另一个窗口|正在同步最新内容|共享记录已删除/.test(msg);
}

function ocTrimStringsDeep(val, maxStr = 4096, depth = 0) {
  if (typeof val === "string") return val.length > maxStr ? val.slice(0, maxStr) + "…" : val;
  if (!val || typeof val !== "object" || depth > 5) return val;
  if (Array.isArray(val)) {
    const cap = val.length > 64 ? val.slice(0, 64) : val;
    let changed = cap !== val;
    const out = cap.map((v2) => {
      const n = ocTrimStringsDeep(v2, maxStr, depth + 1);
      if (n !== v2) changed = true;
      return n;
    });
    return changed ? out : val;
  }
  let changed = false;
  const out = {};
  for (const k of Object.keys(val)) {
    const cur = val[k];
    const next = ocTrimStringsDeep(cur, maxStr, depth + 1);
    if (next !== cur) changed = true;
    out[k] = next;
  }
  return changed ? out : val;
}

function ocTrimResponsePartForHub(rawPart, compactToolPayloads) {
  const plain = rawPart && typeof rawPart.toJSON === "function" ? rawPart.toJSON() : rawPart;
  if (!plain || typeof plain !== "object") return plain;
  if (!compactToolPayloads) return plain;
  let next = plain;
  if (plain.toolSpecificData && typeof plain.toolSpecificData === "object") {
    const td = ocTrimStringsDeep(plain.toolSpecificData, 3072);
    if (td !== plain.toolSpecificData) next = { ...next, toolSpecificData: td };
  }
  if (plain.resultDetails && typeof plain.resultDetails === "object") {
    const rd = ocTrimStringsDeep(plain.resultDetails, 3072);
    if (rd !== plain.resultDetails) next = { ...(next === plain ? plain : next), resultDetails: rd };
  }
  if (typeof plain.value === "string" && plain.value.length > 32768) {
    next = { ...(next === plain ? plain : next), value: plain.value.slice(0, 32768) + "\n…[已省略较早长内容]" };
  }
  return next;
}

function ocTrimRequestObjectForHub(req, compactAllParts) {
  if (!req || typeof req !== "object") return req;
  let out = req;
  if (req.result && typeof req.result === "object" && req.result.metadata && typeof req.result.metadata === "object") {
    const meta = req.result.metadata;
    if ("toolContext" in meta || "alldeToolContext" in meta || "alldeToolReplay" in meta || "alldeReplay" in meta) {
      const cleanMeta = { ...meta };
      delete cleanMeta.toolContext;
      delete cleanMeta.alldeToolContext;
      delete cleanMeta.alldeToolReplay;
      delete cleanMeta.alldeReplay;
      out = { ...out, result: { ...req.result, metadata: cleanMeta } };
    }
  }
  if (Array.isArray(req.response) && (compactAllParts || req.response.length > 8)) {
    const respLen = req.response.length;
    const fullTail = compactAllParts ? 0 : 6;
    let changed = false;
    const nextResp = new Array(respLen);
    for (let pIdx = 0; pIdx < respLen; pIdx++) {
      const partObj = req.response[pIdx];
      const shouldCompact = compactAllParts || pIdx < respLen - fullTail;
      if (shouldCompact && partObj && typeof partObj === "object" && (partObj.kind === "toolInvocationSerialized" || partObj.isComplete === true)) {
        let cached = ocHubCompletedPartCache.get(partObj);
        if (!cached) {
          cached = ocTrimResponsePartForHub(partObj, true);
          ocHubCompletedPartCache.set(partObj, cached);
        }
        if (cached !== partObj) changed = true;
        nextResp[pIdx] = cached;
      } else {
        const trimmed = ocTrimResponsePartForHub(partObj, shouldCompact);
        if (trimmed !== partObj) changed = true;
        nextResp[pIdx] = trimmed;
      }
    }
    if (changed) out = { ...(out === req ? req : out), response: nextResp };
  }
  return out;
}

function ocFinalizeSharedChatData(data, extraPatch) {
  if (extraPatch) extraPatch(data);
  delete data.inputState;
  delete data.pendingRequests;
  if (Array.isArray(data.requests) && data.requests.length > 0) {
    const keepFull = Math.min(1, data.requests.length);
    const cutoff = data.requests.length - keepFull;
    for (let i = 0; i < data.requests.length; i++) {
      data.requests[i] = ocTrimRequestObjectForHub(data.requests[i], i < cutoff);
    }
  }
  let serialized = stringifyEntryWithFallback(data);
  if (serialized.length > 60 * 1024 * 1024) {
    let total = 0;
    const budget = 80 * 1024 * 1024;
    serialized = JSON.stringify(data, (_k, val) => {
      if (typeof val === "string") {
        if (val.length > 65536) {
          const s = val.slice(0, 65536) + "…";
          total += s.length;
          return s;
        }
        if (total + val.length > budget) return "…";
        total += val.length;
      }
      return val;
    });
  }
  return serialized;
}

function serializeSharedChatSnapshot(rawStr, extraPatch) {
  let data = typeof rawStr === "string" ? JSON.parse(rawStr) : rawStr;
  return ocFinalizeSharedChatData(data, extraPatch);
}

var AllDeSharedChat = class extends Disposable {
  constructor(models, sessionStore, commands, configuration2, log4) {
    super();
    this.sessionStore = sessionStore;
    this.commands = commands;
    this.configuration = configuration2;
    this.log = log4;
    this.tracked = /* @__PURE__ */ new Map();
    this.flushing = false;
    this.lastWarning = "";
    // perf-20261229: coalesce streaming Hub publishes to 1200ms baseline (with size/cost backoff) so
    // renderer main thread doesn't stringify multi-MB transcripts 5x/sec while streaming.
    this.scheduler = this._register(new RunOnceScheduler(() => {
      void this.flush();
    }, 1200));
    this.flushCost = 0;
    this.flushFailed = false;
    this._register(autorun((reader) => {
      const live = [...models.read(reader)];
      const keys = new Set(live.map((m) => m.sessionResource.toString()));
      for (const [key3, item] of this.tracked) if (!keys.has(key3)) {
        item.listeners.dispose();
        this.tracked.delete(key3);
      }
      for (const model of live) {
        if (!LocalChatSessionUri.isLocalSession(model.sessionResource) || model.isReadOnly.get()) continue;
        const key3 = model.sessionResource.toString();
        if (this.tracked.has(key3)) continue;
        const item = this.item(model);
        this.attachResponses(item);
        if (!model._ocRestoredFromDisk && !model._ocSyncedFromExternal && !model._ocRemoteStreaming) {
          this.dirty(item);
        }
      }
    }));
    this._register(configuration2.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration(ALLDE_SHARED_CHAT_SETTING)) this.scheduler.schedule();
    }));
    this.hubWindowIdPromise = Promise.resolve(this.commands.executeCommand("allde.workspaceHub.windowId")).then((wid) => {
      if (typeof wid === "string" && wid) globalThis.__ocLocalHubWindowId = wid;
      return wid;
    }).catch(() => "");
    void this.importHistory().catch((e) => this.warn(e));
  }
  get enabled() {
    return this.configuration.getValue(ALLDE_SHARED_CHAT_SETTING) === true;
  }
  dirty(item) {
    item.dirty = true;
    if (!this.scheduler.isScheduled()) this.scheduler.schedule();
  }
  attachResponses(item) {
    for (const request2 of item.model.getRequests()) {
      if (!request2.response || item.responseIds.has(request2.response.id)) continue;
      item.responseIds.add(request2.response.id);
      item.listeners.add(request2.response.onDidChange(() => {
        if (!item.model._ocSuppressSyncPublish && !item.model._ocRemoteStreaming) this.dirty(item);
      }));
    }
  }
  item(model) {
    const key3 = model.sessionResource.toString();
    let value2 = this.tracked.get(key3);
    if (!value2) {
      value2 = { model, listeners: new DisposableStore(), responseIds: /* @__PURE__ */ new Set(), sealedReqCache: /* @__PURE__ */ new Map(), hubKeyPromise: null, hubFileName: "", sequence: 0, dirty: false };
      this.tracked.set(key3, value2);
      const item = value2;
      item.listeners.add(model.onDidChange(() => {
        if (model._ocSuppressSyncPublish || model._ocRemoteStreaming) return;
        model._ocLocallyTouched = true;
        this.attachResponses(item);
        this.dirty(item);
      }));
      this.attachResponses(item);
    }
    return value2;
  }
  markLocalHubWrite(item, sessionId, active = Boolean(item?.model?._ocLocalGenerating)) {
    try {
      const now = Date.now();
      if (sessionId) {
        const ownedSessions = globalThis.__ocLocalOwnedSessionIds ??= /* @__PURE__ */ new Map();
        ownedSessions.set(sessionId, { at: now, active });
      }
      const map = globalThis.__ocLocalOwnedHubFiles ??= /* @__PURE__ */ new Map();
      if (item.hubFileName) {
        map.set(item.hubFileName, { sessionId, at: now, active });
      } else if (!item.hubKeyPromise) {
        const resStr = item.model.sessionResource.toString();
        item.hubKeyPromise = Promise.resolve(this.commands.executeCommand("allde.workspaceHub.chatKey", resStr)).then((k) => {
          if (typeof k === "string" && k) {
            item.hubFileName = `${k}.json`;
            map.set(item.hubFileName, { sessionId, at: Date.now(), active: Boolean(item.model?._ocLocalGenerating) });
          }
          return k;
        }).catch(() => "");
      }
    } catch {}
  }
  async ensureLocalHubOwnership(item, sessionId, active) {
    this.markLocalHubWrite(item, sessionId, active);
    try {
      if (!globalThis.__ocLocalHubWindowId && this.hubWindowIdPromise) await this.hubWindowIdPromise;
      if (!item.hubFileName && item.hubKeyPromise) await item.hubKeyPromise;
      if (item.hubFileName) {
        const map = globalThis.__ocLocalOwnedHubFiles ??= /* @__PURE__ */ new Map();
        map.set(item.hubFileName, { sessionId, at: Date.now(), active });
      }
    } catch {}
  }
  frame(item, generation = item.generation) {
    const model = item.model;
    const sessionId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
    const label = sessionModelLabel(model.inputModel.state.get()?.selectedModel, model.lastRequest, model.ocModelLabel);
    let data;
    if (typeof model.toExport === "function" && Array.isArray(model.getRequests?.())) {
      const liveReqs = model.getRequests();
      const keepFull = Math.min(1, liveReqs.length);
      const cutoff = liveReqs.length - keepFull;
      const exportedReqs = new Array(liveReqs.length);
      for (let i = 0; i < liveReqs.length; i++) {
        const r2 = liveReqs[i];
        const st = r2?.response?.stateT?.value;
        const isSealed = st === 1 || st === 2 || st === 3;
        const cacheMode = i < cutoff ? "compact" : "full";
        const cached = isSealed && r2?.id ? item.sealedReqCache.get(r2.id) : void 0;
        if (cached && cached.mode === cacheMode && cached.vote === r2.response?.vote) {
          exportedReqs[i] = cached.value;
          continue;
        }
        const single = {
          requestId: r2.id,
          message: { ...r2.message, parts: r2.message.parts.map((p) => p && "toJSON" in p ? p.toJSON() : p) },
          variableData: r2.variableData?.variables ? { variables: r2.variableData.variables.map((v2) => v2 && typeof v2.toJSON === "function" ? v2.toJSON() : v2) } : r2.variableData,
          response: r2.response ? r2.response.entireResponse.value.filter((it) => it.kind !== "voiceProgress").map((it) => it.kind === "treeData" ? it.treeData : it.kind === "markdownContent" ? it.content : it) : void 0,
          shouldBeRemovedOnSend: r2.shouldBeRemovedOnSend,
          agent: r2.response?.agent && "toJSON" in r2.response.agent ? r2.response.agent.toJSON() : r2.response?.agent ? { ...r2.response.agent } : void 0,
          timestamp: r2.requestTimestamp,
          confirmation: r2.confirmation,
          editedFileEvents: r2.editedFileEvents,
          modelId: r2.modelId,
          modeInfo: r2.modeInfo,
          isSystemInitiated: r2.isSystemInitiated || void 0,
          hiddenFromTranscript: r2.isHiddenFromTranscript || void 0,
          systemInitiatedLabel: r2.systemInitiatedLabel,
          terminalExecutionId: r2.terminalExecutionId,
          ...(r2.response?.toJSON() || {})
        };
        const trimmed = ocTrimRequestObjectForHub(single, i < cutoff);
        if (isSealed && r2?.id) {
          item.sealedReqCache.set(r2.id, { mode: cacheMode, vote: r2.response?.vote, value: trimmed });
          if (item.sealedReqCache.size > 256) item.sealedReqCache.delete(item.sealedReqCache.keys().next().value);
        }
        exportedReqs[i] = trimmed;
      }
      data = {
        version: 3,
        requesterUsername: model.requesterUsername,
        responderUsername: model.responderUsername,
        initialLocation: model.initialLocation,
        requests: exportedReqs,
        sessionId: model.sessionId,
        creationDate: model.timestamp,
        updatedAt: model.lastMessageDate,
        customTitle: model.hasCustomTitle ? model.title : void 0,
        workingDirectory: model.workingDirectory?.toString(),
        ocModelLabel: label
      };
      let serialized = stringifyEntryWithFallback(data);
      if (serialized.length > 60 * 1024 * 1024) serialized = ocFinalizeSharedChatData(data);
      item.lastFrameChars = serialized.length;
      this.markLocalHubWrite(item, sessionId);
      return { sessionId, sessionResource: model.sessionResource.toString(), serialized, sequence: ++item.sequence, generation, ocCleanData: true };
    }
    const rawStr = stringifyEntryWithFallback(model);
    const serialized = serializeSharedChatSnapshot(rawStr, (d) => {
      d.ocModelLabel = label;
    });
    item.lastFrameChars = serialized.length;
    this.markLocalHubWrite(item, sessionId);
    return { sessionId, sessionResource: model.sessionResource.toString(), serialized, sequence: ++item.sequence, generation, ocCleanData: true };
  }
  warn(error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== this.lastWarning) {
      this.lastWarning = message;
      this.log.warn("[AllDe shared chat]", message);
    }
  }
  async flush() {
    if (!this.enabled || this.flushing || globalThis.__ocSourceUpdateActive === true) return;
    this.flushing = true;
    let maxFrameChars = 0;
    try {
      this.flushFailed = false;
      for (const item of this.tracked.values()) {
        if (globalThis.__ocSourceUpdateActive === true) break;
        if (item.model._isDeleted) {
          item.dirty = false;
          continue;
        }
        if (!item.dirty || !item.model.getRequests().length) continue;
        item.dirty = false;
        try {
          const t0 = Date.now();
          const frame = this.frame(item);
          this.flushCost = Date.now() - t0;
          if (frame.serialized.length > maxFrameChars) maxFrameChars = frame.serialized.length;
          if (frame.serialized.length > OC_HUB_HARD_MAX_BYTES) continue;
          await this.ensureLocalHubOwnership(item, frame.sessionId, Boolean(item.model?._ocLocalGenerating));
          await this.commands.executeCommand("allde.workspaceHub.publishChat", frame);
        } catch (e) {
          const msg = String(e?.message || e || "");
          if (!/exceeds .* MiB|invalid/i.test(msg)) {
            item.dirty = true;
          }
          this.flushFailed = true;
          this.warn(e);
        }
      }
    } finally {
      this.flushing = false;
      if ([...this.tracked.values()].some((v2) => v2.dirty)) {
        const costBackoff = this.flushCost > 25 ? Math.min(6000, this.flushCost * 12) : 0;
        const sizeBackoff = maxFrameChars > 8 * 1024 * 1024 ? 5000 : maxFrameChars > 2 * 1024 * 1024 ? 2500 : maxFrameChars > 512 * 1024 ? 1500 : 1200;
        const delay = this.flushFailed ? 2000 : Math.max(costBackoff, sizeBackoff);
        this.scheduler.schedule(delay);
      }
    }
  }
  async begin(model) {
    if (model._ocTemporaryState) return void 0;
    const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
    model._ocLocalGenerating = true;
    model._ocRemoteStreaming = false;
    model._ocLocallyTouched = true;
    if (localId) this.sessionStore._ocMarkLocalGenerating?.(localId, true);
    try {
      if (!this.enabled || !LocalChatSessionUri.isLocalSession(model.sessionResource)) return void 0;
      const item = this.item(model);
      const frame = this.frame(item);
      if (frame.serialized.length > OC_HUB_HARD_MAX_BYTES) return void 0;
      await this.ensureLocalHubOwnership(item, frame.sessionId, true);
      const generation = await this.commands.executeCommand("allde.workspaceHub.beginChat", frame);
      if (typeof generation !== "string" || !generation) return void 0;
      item.generation = generation;
      this.dirty(item);
      return generation;
    } catch (err) {
      if (isSharedChatBlockingError(err)) {
        model._ocLocalGenerating = false;
        if (localId) this.sessionStore._ocMarkLocalGenerating?.(localId, false);
        throw err;
      }
      this.warn(err);
      return void 0;
    }
  }
  async finish(model, generation) {
    const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
    try {
      if (model._isDeleted || !model.getRequests().length) {
        return;
      }
      const item = this.item(model);
      const frame = this.frame(item, generation);
      await this.ensureLocalHubOwnership(item, frame.sessionId, false);
      if (frame.serialized.length <= OC_HUB_HARD_MAX_BYTES) {
        await this.commands.executeCommand("allde.workspaceHub.finishChat", frame);
      }
    } finally {
      model._ocLocalGenerating = false;
      if (localId) {
        this.sessionStore._ocMarkLocalGenerating?.(localId, false);
        try {
          const item = this.tracked.get(model.sessionResource.toString());
          if (item) this.markLocalHubWrite(item, localId, false);
        } catch {}
      }
    }
  }
  async remove(resource) {
    if (this.enabled && LocalChatSessionUri.isLocalSession(resource)) await this.commands.executeCommand("allde.workspaceHub.deleteChat", resource.toString());
  }
  async removeWorkspaceHistory() {
    if (!this.enabled) return;
    for (const id2 of Object.keys(await this.sessionStore.getIndex())) if (!id2.includes("://")) await this.remove(LocalChatSessionUri.forSession(id2));
  }
  async importHistory() {
    if (!this.enabled) return;
    const existing = new Set(await this.commands.executeCommand("allde.workspaceHub.importedKeys"));
    const index = await this.sessionStore.getIndex();
    for (const id2 of Object.keys(index)) {
      if (id2.includes("://")) continue;
      if (index[id2]?.isEmpty === true) continue; /* hark-empty-hub-20261206 */
      const resource = LocalChatSessionUri.forSession(id2).toString();
      const key3 = await this.commands.executeCommand("allde.workspaceHub.chatKey", resource);
      if (!key3 || existing.has(key3)) continue;
      const stored = await this.sessionStore.readSession(id2);
      if (!stored) continue;
      /* hark-empty-hub-20261206: 没发过消息的空对话不发布到共享记录，否则其它窗口会把它当成「新对话」列出来 */
      if (!(Array.isArray(stored.value?.requests) && stored.value.requests.length > 0)) continue;
      const storedData = { ...stored.value, inputState: void 0, pendingRequests: void 0 };
      const label = sessionModelLabel(stored.value.inputState?.selectedModel, stored.value.requests.at(-1), index[id2]?.ocModelLabel);
      try {
        const serialized = serializeSharedChatSnapshot(storedData, (d) => { d.ocModelLabel = label; });
        if (serialized.length <= OC_HUB_HARD_MAX_BYTES) {
          await this.commands.executeCommand("allde.workspaceHub.publishChat", { sessionId: id2, sessionResource: resource, serialized, sequence: 0 }, true);
        }
      } catch (e) {
        this.warn(e);
      }
    }
  }
  dispose() {
    for (const item of this.tracked.values()) item.listeners.dispose();
    this.tracked.clear();
    super.dispose();
  }
};

AllDeSharedChat = __decorateClass([
  __decorateParam(2, ICommandService),
  __decorateParam(3, IConfigurationService),
  __decorateParam(4, ILogService)
], AllDeSharedChat);
export { ALLDE_SHARED_CHAT_SETTING, AllDeSharedChat };

// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chatService/allDeSharedChat.ts
import { Disposable, DisposableStore } from "./module-0012.mjs";
import { RunOnceScheduler } from "./module-0036.mjs";
import { autorun } from "./module-0052.mjs";
import { LocalChatSessionUri } from "./module-0962.mjs";
import { stringifyEntryWithFallback } from "./module-2473.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ILogService } from "./module-0095.mjs";


// src/vs/workbench/contrib/chat/common/chatService/allDeSharedChat.ts
var ALLDE_SHARED_CHAT_SETTING = "allde.chat.sharedHistory";
var OC_HUB_SOFT_TRIM_CHARS = 3 * 1024 * 1024;
var OC_HUB_HARD_MAX_BYTES = 120 * 1024 * 1024;

function isSharedChatBlockingError(err) {
  const msg = String(err?.message || err || "");
  return /另一个窗口|正在同步最新内容|共享记录已删除/.test(msg);
}

function serializeSharedChatSnapshot(rawStr) {
  let data = typeof rawStr === "string" ? JSON.parse(rawStr) : rawStr;
  delete data.inputState;
  delete data.pendingRequests;
  if (Array.isArray(data.requests) && data.requests.length > 1) {
    const keepFull = Math.min(2, data.requests.length);
    const cutoff = data.requests.length - keepFull;
    for (let i = 0; i < cutoff; i++) {
      const req = data.requests[i];
      if (!req || typeof req !== "object") continue;
      if (req.result && typeof req.result === "object" && req.result.metadata && typeof req.result.metadata === "object") {
        const meta = { ...req.result.metadata };
        delete meta.alldeToolContext;
        delete meta.alldeToolReplay;
        delete meta.alldeReplay;
        req.result = { ...req.result, metadata: meta };
      }
      if (Array.isArray(req.response)) {
        for (const part of req.response) {
          if (!part || typeof part !== "object") continue;
          if (part.toolSpecificData && typeof part.toolSpecificData === "object") {
            const td = { ...part.toolSpecificData };
            for (const k of Object.keys(td)) {
              if (typeof td[k] === "string" && td[k].length > 4096) td[k] = td[k].slice(0, 4096) + "…";
            }
            part.toolSpecificData = td;
          }
          if (typeof part.value === "string" && part.value.length > 32768) {
            part.value = part.value.slice(0, 32768) + "\n…[已省略较早长内容]";
          }
        }
      }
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
    this.scheduler = this._register(new RunOnceScheduler(() => {
      void this.flush();
    }, 300));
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
        this.dirty(item);
      }
    }));
    this._register(configuration2.onDidChangeConfiguration((e4) => {
      if (e4.affectsConfiguration(ALLDE_SHARED_CHAT_SETTING)) this.scheduler.schedule();
    }));
    void this.importHistory().catch((e4) => this.warn(e4));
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
      item.listeners.add(request2.response.onDidChange(() => this.dirty(item)));
    }
  }
  item(model) {
    const key3 = model.sessionResource.toString();
    let value2 = this.tracked.get(key3);
    if (!value2) {
      value2 = { model, listeners: new DisposableStore(), responseIds: /* @__PURE__ */ new Set(), sequence: 0, dirty: false };
      this.tracked.set(key3, value2);
      const item = value2;
      item.listeners.add(model.onDidChange(() => {
        this.attachResponses(item);
        this.dirty(item);
      }));
      this.attachResponses(item);
    }
    return value2;
  }
  frame(item, generation = item.generation) {
    const raw = typeof item.model.toJSON === "function" ? item.model.toJSON() : stringifyEntryWithFallback(item.model);
    const serialized = serializeSharedChatSnapshot(raw);
    return { sessionId: LocalChatSessionUri.parseLocalSessionId(item.model.sessionResource), sessionResource: item.model.sessionResource.toString(), serialized, sequence: ++item.sequence, generation, ocCleanData: true };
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
    try {
      for (const item of this.tracked.values()) {
        if (globalThis.__ocSourceUpdateActive === true) break;
        if (!item.dirty || !item.model.getRequests().length) continue;
        item.dirty = false;
        try {
          const frame = this.frame(item);
          if (frame.serialized.length > OC_HUB_HARD_MAX_BYTES) continue;
          await this.commands.executeCommand("allde.workspaceHub.publishChat", frame);
        } catch (e4) {
          if (!/exceeds .* MiB|invalid/i.test(String(e4?.message || e4 || ""))) {
            item.dirty = true;
          }
          this.warn(e4);
        }
      }
    } finally {
      this.flushing = false;
      if ([...this.tracked.values()].some((v2) => v2.dirty)) this.scheduler.schedule(1500);
    }
  }
  async begin(model) {
    if (!this.enabled || !LocalChatSessionUri.isLocalSession(model.sessionResource)) return void 0;
    try {
      const item = this.item(model);
      const frame = this.frame(item);
      if (frame.serialized.length > OC_HUB_HARD_MAX_BYTES) return void 0;
      const generation = await this.commands.executeCommand("allde.workspaceHub.beginChat", frame);
      if (typeof generation !== "string" || !generation) return void 0;
      item.generation = generation;
      this.dirty(item);
      return generation;
    } catch (err) {
      if (isSharedChatBlockingError(err)) throw err;
      this.warn(err);
      return void 0;
    }
  }
  async finish(model, generation) {
    const item = this.item(model);
    const frame = this.frame(item, generation);
    if (frame.serialized.length <= OC_HUB_HARD_MAX_BYTES) {
      await this.commands.executeCommand("allde.workspaceHub.finishChat", frame);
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
      /* hark-empty-hub-20261206: 没发过消息的空对话不发布到共享记录 */
      if (!(Array.isArray(stored.value?.requests) && stored.value.requests.length > 0)) continue;
      try {
        const serialized = serializeSharedChatSnapshot({ ...stored.value, inputState: void 0, pendingRequests: void 0 });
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

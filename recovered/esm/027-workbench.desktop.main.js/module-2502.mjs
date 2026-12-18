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
    // webui-smooth-20261124: publish ~every 200ms while a reply streams (was effectively ~1.3s), back off when serializing is slow or publishing fails
    this.scheduler = this._register(new RunOnceScheduler(() => {
      void this.flush();
    }, 200));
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
      value2 = { model, listeners: new DisposableStore(), responseIds: /* @__PURE__ */ new Set(), sequence: 0, dirty: false };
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
  frame(item, generation = item.generation) {
    const data = JSON.parse(stringifyEntryWithFallback(item.model));
    data.ocModelLabel = sessionModelLabel(item.model.inputModel.state.get()?.selectedModel, item.model.lastRequest, item.model.ocModelLabel);
    delete data.inputState;
    delete data.pendingRequests;
    return { sessionId: LocalChatSessionUri.parseLocalSessionId(item.model.sessionResource), sessionResource: item.model.sessionResource.toString(), serialized: JSON.stringify(data), sequence: ++item.sequence, generation };
  }
  warn(error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== this.lastWarning) {
      this.lastWarning = message;
      this.log.warn("[AllDe shared chat]", message);
    }
  }
  async flush() {
    if (!this.enabled || this.flushing) return;
    this.flushing = true;
    try {
      this.flushFailed = false;
      for (const item of this.tracked.values()) {
        if (!item.dirty || !item.model.getRequests().length) continue;
        item.dirty = false;
        try {
          const t0 = Date.now();
          const frame = this.frame(item);
          this.flushCost = Date.now() - t0;
          await this.commands.executeCommand("allde.workspaceHub.publishChat", frame);
        } catch (e) {
          item.dirty = true;
          this.flushFailed = true;
          this.warn(e);
        }
      }
    } finally {
      this.flushing = false;
      if ([...this.tracked.values()].some((v2) => v2.dirty)) this.scheduler.schedule(this.flushFailed ? 1e3 : this.flushCost > 40 ? 800 : this.flushCost > 15 ? 400 : 200);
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
      const generation = await this.commands.executeCommand("allde.workspaceHub.beginChat", this.frame(item));
      if (typeof generation !== "string" || !generation) throw new Error("共享聊天组件未就绪，未开始执行任务。");
      item.generation = generation;
      this.dirty(item);
      return generation;
    } catch (err) {
      model._ocLocalGenerating = false;
      if (localId) this.sessionStore._ocMarkLocalGenerating?.(localId, false);
      throw err;
    }
  }
  async finish(model, generation) {
    const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
    try {
      const item = this.item(model);
      await this.commands.executeCommand("allde.workspaceHub.finishChat", this.frame(item, generation));
    } finally {
      model._ocLocalGenerating = false;
      if (localId) this.sessionStore._ocMarkLocalGenerating?.(localId, false);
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
      const data = { ...stored.value, inputState: void 0, pendingRequests: void 0 };
      data.ocModelLabel = sessionModelLabel(stored.value.inputState?.selectedModel, data.requests.at(-1), index[id2]?.ocModelLabel);
      await this.commands.executeCommand("allde.workspaceHub.publishChat", { sessionId: id2, sessionResource: resource, serialized: JSON.stringify(data), sequence: 0 }, true);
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

// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/agentSessions/localAgentSessionsController.ts
import { Disposable, DisposableResourceMap } from "./module-0012.mjs";
import { IChatSessionsService, localChatSessionType } from "./module-0960.mjs";
import { Emitter } from "./module-0017.mjs";
import { ResourceMap, ResourceSet } from "./module-0008.mjs";
import { getChatSessionType } from "./module-0961.mjs";
import { CancellationToken } from "./module-0025.mjs";
import { observableSignalFromEvent } from "./module-0062.mjs";
import { autorun } from "./module-0052.mjs";
import { currentSessionStats } from "./module-1188.mjs";
import { sessionModelLabel } from "./allde-session-activity.mjs";
import { localize } from "./module-0001.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IChatService, convertLegacyChatSessionTiming } from "./module-0972.mjs";
import { Codicon } from "./module-0085.mjs";
import { getInProgressSessionDescription } from "./module-1465.mjs";
import { chatResponseStateToSessionStatus, getSessionStatusForModel } from "./module-1478.mjs";
import { Schemas } from "./module-0033.mjs";
import { isEqual2 } from "./module-0034.mjs";
import { equals4 } from "./module-0098.mjs";


// src/vs/workbench/contrib/chat/browser/agentSessions/localAgentSessionsController.ts
var LocalAgentsSessionsController = class extends Disposable {
  constructor(chatService, chatSessionsService) {
    super();
    this.chatService = chatService;
    this.chatSessionsService = chatSessionsService;
    this.chatSessionType = localChatSessionType;
    this._onDidChangeChatSessionItems = this._register(new Emitter());
    this.onDidChangeChatSessionItems = this._onDidChangeChatSessionItems.event;
    this._modelListeners = this._register(new DisposableResourceMap());
    this._isDisposed = false;
    this._refreshRevision = 0;
    this._items = new ResourceMap();
    this._register(this.chatSessionsService.registerChatSessionItemController(this.chatSessionType, this));
    this.registerListeners();
  }
  static {
    this.ID = "workbench.contrib.localAgentsSessionsController";
  }
  dispose() {
    this._isDisposed = true;
    super.dispose();
  }
  get items() {
    return Array.from(this._items.values());
  }
  async refresh(token) {
    if (token.isCancellationRequested || this._isDisposed) return;
    const revision = ++this._refreshRevision;
    let history;
    try {
      history = await this.chatService.getHistorySessionItems();
    } catch {
      // A failed read is not an empty index. Keep the current list.
      return;
    }
    if (this._isDisposed || token.isCancellationRequested || revision !== this._refreshRevision) return;
    // Sample live state *after* the asynchronous read. A stale history result
    // cannot replace a row that was opened or updated while the read ran.
    const newItems = [];
    for (const model of this.chatService.chatModels.get()) {
      const item = this.liveItem(model);
      if (item) newItems.push(item);
    }
    for (const detail of history) {
      if (!this.chatService.getSession(detail.sessionResource)) newItems.push(new LocalChatSessionItem(detail));
    }
    const newResources = new ResourceSet(newItems.map((i2) => i2.resource));
    const addedOrUpdated = [];
    const removed = [];
    for (const item of newItems) {
      const prev = this._items.get(item.resource);
      if (!prev || !prev.isEqual(item)) {
        addedOrUpdated.push(item);
      }
    }
    for (const resource of this._items.keys()) {
      if (!newResources.has(resource)) {
        removed.push(resource);
      }
    }
    for (const resource of removed) this._items.delete(resource);
    for (const item of addedOrUpdated) {
      this._items.set(item.resource, item);
    }
    if (addedOrUpdated.length > 0 || removed.length > 0) {
      this._onDidChangeChatSessionItems.fire({
        ...addedOrUpdated.length > 0 ? { addedOrUpdated } : void 0,
        ...removed.length > 0 ? { removed } : void 0
      });
    }
  }
  registerListeners() {
    const addModelListeners = (model) => {
      if (getChatSessionType(model.sessionResource) !== this.chatSessionType) {
        return;
      }
      const requestChangeListener = model.lastRequestObs.map((last) => last?.response && observableSignalFromEvent("chatSessions.modelRequestChangeListener", last.response.onDidChange));
      const modelChangeListener = observableSignalFromEvent("chatSessions.modelChangeListener", model.onDidChange);
      const selectedModel = model.inputModel.state.map(s => s?.selectedModel);
      this._modelListeners.set(model.sessionResource, autorun((reader) => {
        model.requestInProgress?.read?.(reader);
        model.requestNeedsInput?.read?.(reader);
        selectedModel.read(reader);
        requestChangeListener.read(reader)?.read(reader);
        modelChangeListener.read(reader);
        this.tryUpdateLiveSessionItem(model, reader);
      }));
    };
    this._register(this.chatService.onDidCreateModel((model) => addModelListeners(model)));
    for (const model of this.chatService.chatModels.get()) {
      addModelListeners(model);
    }
    this._register(this.chatService.onDidDisposeSession((e) => {
      for (const sessionResource of e.sessionResources) {
        this._modelListeners.deleteAndDispose(sessionResource);
      }
      const removedSessionResources = e.sessionResources.filter((resource) => getChatSessionType(resource) === this.chatSessionType);
      if (removedSessionResources.length) {
        // AllDe sessions-close-1740: 模型被释放（例如关闭编辑器标签页）≠ 会话被删除。
        // ChatService 在触发本事件前已把有内容的会话写入历史（willDisposeModel → storeSessions），
        // 因此这里重新读取历史：仍在历史中的会话原地保留（换成历史条目），只有真正删除/空会话才从列表移除。
        void this.refresh(CancellationToken.None);
      }
    }));
    if (this.chatService.onDidChangeSharedHistory) {
      this._register(this.chatService.onDidChangeSharedHistory(() => {
        if (!this._isDisposed) {
          void this.refresh(CancellationToken.None);
        }
      }));
    }
  }
  tryUpdateLiveSessionItem(model, reader) {
    if (this._isDisposed) return;
    const updated = this.liveItem(model, reader);
    if (!updated) {
      if (this._items.has(model.sessionResource)) {
        this._items.delete(model.sessionResource);
        this._onDidChangeChatSessionItems.fire({ removed: [model.sessionResource] });
      }
      return;
    }
    const existing = this._items.get(updated.resource);
    if (existing?.isEqual(updated)) {
      return;
    }
    this._items.set(updated.resource, updated);
    this._onDidChangeChatSessionItems.fire({ addedOrUpdated: [updated] });
  }
  liveItem(model, reader) {
    if (!model.hasRequests || !this.chatService.shouldBeInHistory(model)) return;
    const prev = this._items.get(model.sessionResource);
    return new LocalChatSessionItem({
      sessionResource: model.sessionResource,
      title: model.title || localize(12941, null),
      timing: model.timing,
      stats: currentSessionStats(model, reader),
      lastResponseState: model.lastRequest?.response?.state ?? 0,
      workingDirectory: model.workingDirectory,
      ocModelLabel: model.ocModelLabel || (prev?.timing.lastRequestStarted === model.timing.lastRequestStarted ? prev?.metadata.ocModelLabel : void 0)
    }, model);
  }
};

LocalAgentsSessionsController = __decorateClass([
  __decorateParam(0, IChatService),
  __decorateParam(1, IChatSessionsService)
], LocalAgentsSessionsController);

var LocalChatSessionItem = class {
  constructor(chatDetail, model) {
    this.iconPath = Codicon.chatSparkle;
    this.resource = chatDetail.sessionResource;
    this.label = chatDetail.title;
    this.description = model ? getInProgressSessionDescription(model) : void 0;
    this.status = (model && getSessionStatusForModel(model)) ?? chatResponseStateToSessionStatus(chatDetail.lastResponseState);
    this.timing = convertLegacyChatSessionTiming(chatDetail.timing);
    this.changes = chatDetail.stats ? {
      insertions: chatDetail.stats.added,
      deletions: chatDetail.stats.removed,
      files: chatDetail.stats.fileCount
    } : void 0;
    const workingDirectoryPath = chatDetail.workingDirectory?.scheme === Schemas.file ? chatDetail.workingDirectory.fsPath : void 0;
    const selected = model?.inputModel.state.get()?.selectedModel || chatDetail.inputState?.selectedModel, last = model?.lastRequest;
    const label = sessionModelLabel(selected, last, chatDetail.ocModelLabel);
    this.metadata = { ...(workingDirectoryPath ? { workingDirectoryPath } : {}), ...(typeof label === "string" && label ? { ocModelLabel: label.slice(0, 220) } : {}) };
  }
  isEqual(other) {
    return isEqual2(this.resource, other.resource) && this.label === other.label && this.description === other.description && this.status === other.status && this.timing.created === other.timing.created && this.timing.lastRequestStarted === other.timing.lastRequestStarted && this.timing.lastRequestEnded === other.timing.lastRequestEnded && this.timing.updated === other.timing.updated && equals4(this.changes, other.changes) && equals4(this.metadata, other.metadata);
  }
};
export { LocalAgentsSessionsController, LocalChatSessionItem };

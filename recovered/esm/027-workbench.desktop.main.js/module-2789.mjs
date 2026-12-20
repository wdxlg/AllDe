// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chatNotification.ts
import { Disposable, DisposableMap, toDisposable } from "./module-0012.mjs";
import { isWindows, isElectron } from "./module-0014.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { isEqual2 } from "./module-0034.mjs";
import { RunOnceScheduler } from "./module-0036.mjs";
import { autorunDelta } from "./module-0052.mjs";
import { derived } from "./module-0054.mjs";
import { getWindow } from "./module-0075.mjs";
import { mainWindow } from "./module-0002.mjs";

// src/vs/workbench/contrib/chat/common/chatNotification.ts
function getChatNotificationDedupeKey(sessionResource, kind) {
  return `chat-session:${sessionResource.toString()}:${kind}`;
}
function isSubagentSessionUri(resource) {
  if (!resource) { return false; }
  const raw = typeof resource === "string" ? resource : typeof resource.toString === "function" ? resource.toString() : "";
  if (!raw) { return false; }
  const pathStr = typeof resource === "object" && typeof resource.path === "string" ? resource.path : raw.split(/[?#]/, 1)[0];
  const queryStr = typeof resource === "object" && typeof resource.query === "string" ? resource.query : raw.includes("?") ? raw.slice(raw.indexOf("?") + 1) : "";
  return /(?:^|\/)subagent(?:\/|$)/i.test(pathStr) || /(?:^|&)subagentChatResource=/i.test(queryStr);
}
function isSubagentChatNotificationTarget(resource, model, request) {
  if (isSubagentSessionUri(resource ?? model?.sessionResource)) { return true; }
  if (model?.isSubagentSession === true || model?.session?.isSubagentSession === true || Boolean(model?.parentSessionResource)) { return true; }
  const req = request ?? model?.lastRequest;
  const resMeta = req?.response?.result?.metadata;
  if (resMeta?.alldeChildTurn || resMeta?.alldeChild || resMeta?.isSubagent === true || req?.isSubagent === true) { return true; }
  return false;
}
const usesWindowsChatReplyToasts = isWindows && isElectron;

function isDisplayedChat(widget) {
  const node = widget.domNode;
  return widget.visible === true && node?.isConnected && node.getClientRects().length > 0 &&
    (!node.checkVisibility || node.checkVisibility({ visibilityProperty: true }));
}

// Both a sidebar and an editor (possibly in a floating window) can display the same session.
class WindowsChatReplyNotifier extends Disposable {
  constructor(widgets, host, config) {
    super();
    this.widgets = widgets;
    this.host = host;
    this.config = config;
    this.lifetime = new CancellationTokenSource();
    this._register(toDisposable(() => this.lifetime.dispose(true)));
    const bindings = this._register(new DisposableMap());
    const refresh = this._register(new RunOnceScheduler(() => this.publishVisibleSessions(), 0));
    const schedule = () => refresh.schedule();
    const add = widget => { bindings.set(widget, widget.onDidChangeViewModel(schedule)); schedule(); };
    for (const widget of widgets.getAllWidgets()) { add(widget); }
    this._register(widgets.onDidAddWidget(add));
    this._register(widgets.onDidRemoveWidget(widget => { bindings.deleteAndDispose(widget); schedule(); }));
    this._register(widgets.onDidChangeWidgetVisibility(schedule));
    this._register(host.onDidChangeFocus(schedule));
    this.publishVisibleSessions();
  }
  publishVisibleSessions() {
    const rows = this.widgets.getAllWidgets().filter(w => w.viewModel?.sessionResource && isDisplayedChat(w))
      .map(w => [getWindow(w.domNode).vscodeWindowId, w.viewModel.sessionResource.toString()]);
    const snapshot = JSON.stringify(rows);
    if (snapshot === this.lastSnapshot) { return this.visibilityReady; }
    this.lastSnapshot = snapshot;
    return this.visibilityReady = this.host.setVisibleChatSessions(rows).catch(() => {
      if (this.lastSnapshot === snapshot) { this.lastSnapshot = undefined; }
    });
  }
  track(model) {
    // Observe the actual in-flight request, not whether the entire session/queue stayed idle.
    // Restoring a previously complete transcript does not create a pending -> terminal edge.
    const pending = derived(reader => {
      const request = model.lastRequestObs.read(reader);
      return request?.response?.isIncomplete.read(reader) ? request : undefined;
    });
    return autorunDelta(pending, ({ lastValue: request }) => {
      if (request?.response?.isComplete) {
        void this.notify(model, request).catch(error => console.warn("[AllDe] chat completion toast failed", error));
      }
    });
  }
  async notify(model, request) {
    if (globalThis.__ocSourceUpdateActive) { return; }
    if (isSubagentChatNotificationTarget(model?.sessionResource, model, request)) { return; }
    const resMeta = request?.response?.result?.metadata;
    if (resMeta?.alldeUpdateCheckpoint || resMeta?.alldeUpdateDutyTask || resMeta?.agentCheckpointReason === "update_restart") { return; }
    const mode = this.config?.getValue("chat.notifyWindowOnResponseReceived") ?? "windowNotFocused";
    if (mode === "off") { return; }
    const resource = model.sessionResource;
    const matches = this.widgets.getAllWidgets().filter(w => isEqual2(w.viewModel?.sessionResource, resource));
    const widget = matches.find(isDisplayedChat) ?? matches[0];
    const target = widget?.domNode?.isConnected ? getWindow(widget.domNode) : mainWindow;
    // The main process checks the actual focused BrowserWindow; DOM focus can lag Alt+Tab.
    await this.publishVisibleSessions();
    if (!target.closed && !target.document.hasFocus()) {
      await this.host.focus(target, { mode: 1 /* Notify */ });
    }
    const response = request.response;
    const error = response.result?.errorDetails;
    const heading = response.isCanceled ? "AI 任务已停止" : error ? "AI 任务失败" : "AI 回复已完成";
    const result = await this.host.showToast({
      title: model.title ? `${heading}：${model.title}` : heading,
      body: String(error?.message || (response.isCanceled ? "这一轮已停止。" : "打开对话查看这轮回复。")),
      actions: ["打开对话"],
      chatCompletionSession: resource.toString(),
      forceShow: mode === "always",
      dedupeKey: getChatNotificationDedupeKey(resource, `reply:${request.id}:${request.attempt ?? 0}`),
      keepAliveMs: 30 * 60 * 1000
    }, this.lifetime.token);
    if (result.clicked || typeof result.actionIndex === "number") {
      await this.host.focus(target.closed ? mainWindow : target, { mode: 2 /* Force */ });
      (await this.widgets.openSession(resource))?.focusInput();
    }
  }
}
export { getChatNotificationDedupeKey, isSubagentSessionUri, isSubagentChatNotificationTarget, usesWindowsChatReplyToasts, WindowsChatReplyNotifier };

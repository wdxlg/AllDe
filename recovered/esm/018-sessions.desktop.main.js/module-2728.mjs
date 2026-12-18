// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionHoverWidget.ts
import { Disposable, toDisposable } from "./module-0012.mjs";
import { $, append, clearNode } from "./module-0075.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { renderIcon } from "./module-0467.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { RunOnceScheduler } from "./module-0036.mjs";
import { SESSION_META_EHCLI_ADOPTABLE_KEY } from "./module-1008.mjs";
import { ChatViewModel } from "./module-0979.mjs";
import { ChatListWidget } from "./module-2351.mjs";
import { AgentSessionProviders, getAgentSessionProvider, getAgentSessionProviderIcon, getAgentSessionProviderName } from "./module-0983.mjs";
import { fromNow, getDurationString } from "./module-0120.mjs";
import { autorun } from "./module-0052.mjs";
import { getAgentChangesSummary, hasValidDiff } from "./module-1462.mjs";
import { localize } from "./module-0001.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IChatService } from "./module-0973.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IChatWidgetService } from "./module-0982.mjs";
import { IAgentSessionsService } from "./module-1463.mjs";
import { IHoverService } from "./module-0520.mjs";
import { ICommandService } from "./module-0087.mjs";
import { partitionBridgeTaskDisplay } from "./module-2738.mjs";
import { registerRoundPreview, selectHoverTasks, hoverTaskKey, styleHoverTask, taskColors } from "./allde-round-preview.mjs";


// src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionHoverWidget.ts
function ocFormatHoverSessionTime(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
  const d = new Date(ms), now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (d.getFullYear() === now.getFullYear() ? "" : d.getFullYear() + "-") + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());
}
var HEADER_HEIGHT2 = 60;

var CHAT_LIST_HEIGHT = 240;

var CHAT_HOVER_WIDTH = 500;

// The sessions window has no workbench taskbar. Coalesce requests across rapid hovers.
let hoverTasks = [], hoverFetch, hoverFetchAt = 0;
function loadHoverTasks(inst) {
  if (hoverFetch) return hoverFetch;
  if (Date.now() - hoverFetchAt < 2000) return Promise.resolve();
  hoverFetchAt = Date.now();
  hoverFetch = Promise.resolve().then(() => inst.invokeFunction(a => a.get(ICommandService).executeCommand("allde.bridge.getStatus")))
    .then(snapshot => { if (Array.isArray(snapshot?.tasks)) hoverTasks = snapshot.tasks; })
    .catch(() => {}).finally(() => { hoverFetch = undefined; });
  return hoverFetch;
}

function renderSessionHoverTasks(area, tasks) {
  clearNode(area);
  area.hidden = !tasks.length;
  let current;
  for (const task of tasks) {
    const group = append(area, $("section"));
    const done = task.todos.filter(step => step?.status === "completed").length;
    const head = append(group, $("div"));
    head.style.cssText = "font-weight:600;padding:6px 0;overflow-wrap:anywhere";
    const tag = append(head, $("span", void 0, task.hoverLabel));
    tag.style.cssText = "display:inline-block;font-size:11px;line-height:16px;padding:0 6px;border-radius:3px;margin-right:6px";
    styleHoverTask(tag, task);
    append(head, $("span", void 0, `${task.title || "当前任务"}  ${done}/${task.todos.length}`));
    task.todos.forEach((step, index) => {
      const status = step?.status;
      const active = !task.hoverStopped && status === "in_progress";
      const icon = status === "completed" ? "pass-filled" : active ? "loading.codicon-modifier-spin" : status === "blocked" ? "warning" : status === "in_progress" ? "circle-slash" : "circle-large-outline";
      const row = append(group, $("div"));
      row.style.cssText = "display:flex;gap:6px;align-items:center;padding:2px 0;overflow-wrap:anywhere";
      if (active) row.style.backgroundColor = `color-mix(in srgb, ${taskColors.running} 10%, transparent)`;
      if (status === "completed") row.style.color = taskColors.stopped;
      const mark = append(row, $(`span.codicon.codicon-${icon}`, { "aria-hidden": "true" }));
      mark.style.color = status === "completed" ? taskColors.done : active ? taskColors.running : status === "blocked" ? taskColors.awaiting : taskColors.stopped;
      append(row, $("span", void 0, `${index + 1}. ${step?.title || step?.id || ""}`));
      const time = status === "completed" ? step?.completedAt : status === "pending" ? undefined : step?.startedAt;
      if (Number.isFinite(time) && time > 0) row.title = new Date(time).toLocaleString();
      if (active) current ??= row;
    });
  }
  area.scrollTop = current && current.offsetTop + current.offsetHeight > area.clientHeight ? current.offsetTop - 28 : 0;
}

var AgentSessionHoverWidget = class extends Disposable {
  constructor(session, chatService, instantiationService, chatWidgetService, agentSessionsService) {
    super();
    this.session = session;
    this.chatService = chatService;
    this.instantiationService = instantiationService;
    this.chatWidgetService = chatWidgetService;
    this.agentSessionsService = agentSessionsService;
    this.domNode = $(".agent-session-hover.interactive-session");
    this.domNode.style.width = `${CHAT_HOVER_WIDTH}px`;
    this.domNode.style.height = "auto";
    this.domNode.style.maxHeight = "max(240px, calc(85vh - 16px))";
    this.domNode.style.overflow = "hidden";
    this.preview = append(this.domNode, $(".agent-session-hover-preview"));
    this.preview.style.cssText = `display:flex;flex-direction:column;overflow:hidden;height:${HEADER_HEIGHT2 + CHAT_LIST_HEIGHT}px`;
    this.cts = new CancellationTokenSource();
    this._register(toDisposable(() => this.cts.cancel()));
    this.buildHeader();
    this.contentElement = append(this.preview, $(".agent-session-hover-content"));
    this.loadingElement = append(this.contentElement, $(".agent-session-hover-loading"));
    append(this.loadingElement, renderIcon(ThemeIcon.modify(Codicon.loading, "spin")));
    this.taskArea = append(this.domNode, $(".agent-session-hover-tasks", { role: "region", "aria-label": "当前对话任务", tabindex: "0" }));
    this.taskArea.style.cssText = "position:relative;flex:none;max-height:min(230px,35vh);overflow-y:auto;overscroll-behavior:contain;padding:0 10px 6px;border-top:1px solid var(--vscode-widget-border);font-size:12px";
    this.taskArea.hidden = true;
    this._register(toDisposable(() => clearInterval(this.taskTimer)));
    this.renderScheduler = this._register(new RunOnceScheduler(() => this.render(), 200));
  }
  refreshTasks() {
    if (!this.domNode.isConnected || this._store.isDisposed || !this.showing) return;
    const tasks = selectHoverTasks(hoverTasks, this.session.resource, this.model, partitionBridgeTaskDisplay);
    const key = hoverTaskKey(tasks);
    if (this.taskKey === key) return;
    this.taskKey = key;
    renderSessionHoverTasks(this.taskArea, tasks);
  }
  onRendered() {
    this.showing = true;
    this.refreshTasks();
    const refresh = () => loadHoverTasks(this.instantiationService).then(() => this.refreshTasks());
    refresh();
    clearInterval(this.taskTimer);
    this.taskTimer = setInterval(refresh, 3000);
    this.modelRef ??= this.loadModel();
    if (this.listWidget) {
      this.listWidget.layout(CHAT_LIST_HEIGHT, this.contentElement.clientWidth || CHAT_HOVER_WIDTH);
      this.listWidget.refresh();
      return;
    }
    this.renderScheduler.schedule();
  }
  onHidden() {
    this.showing = false;
    clearInterval(this.taskTimer);
    this.renderScheduler.cancel();
  }
  async loadModel() {
    if (this.session.metadata?.[SESSION_META_EHCLI_ADOPTABLE_KEY] === true) {
      this.loadingElement.remove();
      const tooltip = this.buildFallbackTooltip(this.session);
      this.preview.textContent = typeof tooltip === "string" ? tooltip : tooltip.value;
      return;
    }
    const modelRef = await this.chatService.acquireOrLoadSession(this.session.resource, "panel" /* Chat */, this.cts.token, "AgentSessionHoverWidget#loadModel").catch(() => undefined);
    if (this._store.isDisposed) {
      modelRef?.dispose();
      return;
    }
    if (!modelRef) {
      this.loadingElement.remove();
      const tooltip = this.buildFallbackTooltip(this.session);
      this.preview.textContent = typeof tooltip === "string" ? tooltip : tooltip.value;
      return;
    }
    this._register(modelRef);
    this.model = modelRef.object;
    this.refreshTasks();
    return modelRef.object;
  }
  async render() {
    this.modelRef ??= this.loadModel();
    const model = await this.modelRef;
    if (!model || this._store.isDisposed || !this.domNode.isConnected) {
      return;
    }
    if (this.listWidget) {
      this.listWidget.layout(CHAT_LIST_HEIGHT, this.contentElement.clientWidth || CHAT_HOVER_WIDTH);
      this.listWidget.refresh();
      return;
    }
    this.loadingElement.remove();
    const viewModel = this._register(this.instantiationService.createInstance(
      ChatViewModel,
      model,
      { maxVisibleItems: 2 }
    ));
    const container2 = append(this.contentElement, $(".interactive-list"));
    const listWidget = this._register(this.instantiationService.createInstance(
      ChatListWidget,
      container2,
      {
        rendererOptions: {
          renderStyle: "compact",
          noHeader: true,
          editable: false
        },
        currentChatMode: () => "ask" /* Ask */
      }
    ));
    this.listWidget = listWidget;
    listWidget.layout(CHAT_LIST_HEIGHT, this.contentElement.clientWidth || CHAT_HOVER_WIDTH);
    listWidget.setScrollLock(true);
    listWidget.setViewModel(viewModel);
    listWidget.refresh();
    const viewModelScheduler = this._register(new RunOnceScheduler(() => {
      if (this.domNode.isConnected) {
        listWidget.refresh();
      }
    }, 500));
    this._register(viewModel.onDidChange(() => {
      if (this.domNode.isConnected && !viewModelScheduler.isScheduled()) {
        viewModelScheduler.schedule();
      }
    }));
    this._register(listWidget.onDidClickFollowup(async (followup) => {
      const widget = await this.chatWidgetService.openSession(model.sessionResource);
      if (widget) {
        widget.acceptInput(followup.message);
      }
    }));
  }
  buildHeader() {
    const session = this.session;
    const header2 = append(this.preview, $(".agent-session-hover-header"));
    const titleRow = append(header2, $(".agent-session-hover-title"));
    append(titleRow, $("span", void 0, session.label));
    const detailsRow = append(header2, $(".agent-session-hover-details"));
    const providerType = getAgentSessionProvider(session.providerType);
    const provider = providerType ?? AgentSessionProviders.Local;
    const providerIcon = getAgentSessionProviderIcon(provider);
    append(detailsRow, renderIcon(providerIcon));
    append(detailsRow, $("span", void 0, getAgentSessionProviderName(provider)));
    append(detailsRow, $("span.separator", void 0, "\u2022"));
    if (session.timing.lastRequestEnded && session.timing.lastRequestStarted) {
      const duration = this.toDuration(session.timing.lastRequestStarted, session.timing.lastRequestEnded, true);
      if (duration) {
        append(detailsRow, $("span", void 0, duration));
      }
    } else {
      const updTime = Math.max(session.timing.updated ?? 0, session.timing.lastRequestEnded ?? 0, session.timing.lastRequestStarted ?? 0, session.timing.created ?? 0);
      append(detailsRow, $("span", void 0, ocFormatHoverSessionTime(updTime)));
    }
    const diffSeparator = append(detailsRow, $("span.separator", void 0, "\u2022"));
    const diffContainer = append(detailsRow, $(".agent-session-hover-diff"));
    diffSeparator.style.display = "none";
    diffContainer.style.display = "none";
    const observed = this.agentSessionsService.model.observeSession(session.resource);
    this._register(autorun((reader) => {
      const latest = observed.read(reader) ?? session;
      const diff4 = getAgentChangesSummary(latest.changes);
      clearNode(diffContainer);
      if (diff4 && hasValidDiff(latest.changes)) {
        diffSeparator.style.display = "";
        diffContainer.style.display = "";
        if (diff4.files > 0) {
          append(diffContainer, $("span", void 0, diff4.files === 1 ? localize(9065, null) : localize(9066, null, diff4.files)));
        }
        if (diff4.insertions >= 0 && (diff4.insertions || diff4.deletions)) {
          append(diffContainer, $("span.insertions", void 0, `+${diff4.insertions}`));
        }
        if (diff4.deletions >= 0 && (diff4.insertions || diff4.deletions)) {
          append(diffContainer, $("span.deletions", void 0, `-${diff4.deletions}`));
        }
      } else {
        diffSeparator.style.display = "none";
        diffContainer.style.display = "none";
      }
    }));
    if (session.status !== 1 /* Completed */) {
      append(detailsRow, $("span.separator", void 0, "\u2022"));
      append(detailsRow, $("span", void 0, this.toStatusLabel(session.status)));
    }
    if (session.isArchived()) {
      append(detailsRow, $("span.separator", void 0, "\u2022"));
      append(detailsRow, renderIcon(Codicon.archive));
      append(detailsRow, $("span", void 0, localize(9064, null)));
    }
  }
  buildFallbackTooltip(session) {
    const lines = [];
    lines.push(`**${session.label}**`);
    if (session.tooltip) {
      const tooltip = typeof session.tooltip === "string" ? session.tooltip : session.tooltip.value;
      lines.push(tooltip);
    } else {
      if (session.description) {
        const description = typeof session.description === "string" ? session.description : session.description.value;
        lines.push(description);
      }
      if (session.badge) {
        const badge = typeof session.badge === "string" ? session.badge : session.badge.value;
        lines.push(badge);
      }
    }
    const details = [];
    const providerType = getAgentSessionProvider(session.providerType);
    const provider = providerType ?? AgentSessionProviders.Local;
    const providerIcon = getAgentSessionProviderIcon(provider);
    const providerName = getAgentSessionProviderName(provider);
    let timeLabel;
    const updTime = Math.max(session.timing.updated ?? 0, session.timing.lastRequestEnded ?? 0, session.timing.lastRequestStarted ?? 0, session.timing.created ?? 0);
    if (session.timing.lastRequestEnded && session.timing.lastRequestStarted) {
      const duration = this.toDuration(session.timing.lastRequestStarted, session.timing.lastRequestEnded, true);
      timeLabel = duration ? `${duration} · ${ocFormatHoverSessionTime(updTime)}` : ocFormatHoverSessionTime(updTime);
    } else {
      timeLabel = ocFormatHoverSessionTime(updTime);
    }
    details.push(`$(${providerIcon.id}) ${providerName} \u2022 ${timeLabel}`);
    const diff4 = getAgentChangesSummary(session.changes);
    if (diff4 && hasValidDiff(session.changes)) {
      const diffParts = [];
      if (diff4.files > 0) {
        diffParts.push(diff4.files === 1 ? localize(9065, null) : localize(9066, null, diff4.files));
      }
      if (diff4.insertions >= 0 && (diff4.insertions || diff4.deletions)) {
        diffParts.push(`+${diff4.insertions}`);
      }
      if (diff4.deletions >= 0 && (diff4.insertions || diff4.deletions)) {
        diffParts.push(`-${diff4.deletions}`);
      }
      if (diffParts.length > 0) {
        details.push(diffParts.join(" "));
      }
    }
    if (session.status !== 1 /* Completed */) {
      details.push(this.toStatusLabel(session.status));
    }
    lines.push(details.join(" \u2022 "));
    if (session.isArchived()) {
      lines.push(`$(archive) ${localize(9064, null)}`);
    }
    return new MarkdownString(lines.join("\n\n"), { supportThemeIcons: true });
  }
  toDuration(startTime, endTime, useFullTimeWords) {
    const elapsed = Math.round((endTime - startTime) / 1e3) * 1e3;
    if (elapsed < 1e3) {
      return void 0;
    }
    return getDurationString(elapsed, useFullTimeWords);
  }
  toStatusLabel(status2) {
    let statusLabel;
    switch (status2) {
      case 3 /* NeedsInput */:
        statusLabel = localize(9063, null);
        break;
      case 2 /* InProgress */:
        statusLabel = localize(9062, null);
        break;
      case 0 /* Failed */:
        statusLabel = localize(9061, null);
        break;
      default:
        statusLabel = localize(9060, null);
    }
    return statusLabel;
  }
};

AgentSessionHoverWidget = __decorateClass([
  __decorateParam(1, IChatService),
  __decorateParam(2, IInstantiationService),
  __decorateParam(3, IChatWidgetService),
  __decorateParam(4, IAgentSessionsService)
], AgentSessionHoverWidget);
registerRoundPreview(AgentSessionHoverWidget, IAgentSessionsService, IHoverService);
export { HEADER_HEIGHT2, CHAT_LIST_HEIGHT, CHAT_HOVER_WIDTH, AgentSessionHoverWidget };

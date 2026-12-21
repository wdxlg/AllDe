// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionHoverWidget.ts
import { Disposable, toDisposable } from "./module-0012.mjs";
import { $, append, clearNode } from "./module-0075.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { renderIcon } from "./module-0467.mjs";
import { Codicon } from "./module-0085.mjs";
import { SESSION_META_EHCLI_ADOPTABLE_KEY } from "./module-1007.mjs";
import { ChatViewModel } from "./module-0978.mjs";
import { renderSessionHoverTasks } from "./module-2372.mjs";
import { ChatListWidget } from "./module-2376.mjs";
import { partitionBridgeTaskDisplay } from "./module-2763.mjs";
import { AgentSessionProviders, getAgentSessionProvider, getAgentSessionProviderIcon, getAgentSessionProviderName } from "./module-0982.mjs";
import { fromNow, getDurationString } from "./module-0120.mjs";
import { autorun } from "./module-0052.mjs";
import { getAgentChangesSummary, hasValidDiff } from "./module-1463.mjs";
import { localize } from "./module-0001.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IChatService } from "./module-0972.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { IAgentSessionsService } from "./module-1464.mjs";
import { IHoverService } from "./module-0520.mjs";
import { registerRoundPreview, selectHoverTasks, hoverTaskKey, RoundPreviewBody } from "./allde-round-preview.mjs";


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

function getSessionHoverTasks(resource, model) {
  const snap = globalThis.__ocBridgeStatusSnapshot;
  const primary = selectHoverTasks(snap?.tasks, resource, model, partitionBridgeTaskDisplay);
  if (primary.length) return primary;
  const archived = selectHoverTasks(snap?.replyArchive, resource, model, partitionBridgeTaskDisplay, { allowArchived: true });
  if (archived.length) return archived;
  const reqs = typeof model?.getRequests === "function" ? model.getRequests() : [];
  const key = String(resource);
  for (let i = reqs.length - 1; i >= 0; i--) {
    const reqId = reqs[i]?.id;
    if (!reqId) continue;
    const turnTasks = globalThis.__ocBridgeTaskListForTurn?.(key, reqId);
    if (!Array.isArray(turnTasks) || !turnTasks.length) continue;
    const matched = selectHoverTasks(turnTasks, resource, model, partitionBridgeTaskDisplay, { allowArchived: true });
    if (matched.length) return matched;
  }
  return [];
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
    this.preview.style.cssText = `display:flex;flex-direction:column;overflow:hidden;flex:0 1 ${HEADER_HEIGHT2 + CHAT_LIST_HEIGHT}px;height:${HEADER_HEIGHT2 + CHAT_LIST_HEIGHT}px;min-height:160px`;
    this.cts = new CancellationTokenSource();
    this._register(toDisposable(() => this.cts.cancel()));
    this.buildHeader();
    this.contentElement = append(this.preview, $(".agent-session-hover-content"));
    this.body = this._register(new RoundPreviewBody(this.contentElement, session, () => this.loadModel(), model => this.createList(model)));
    this.taskArea = append(this.domNode, $(".agent-session-hover-tasks", { role: "region", "aria-label": "当前对话任务", tabindex: "0" }));
    this.taskArea.hidden = true;
    this.taskListeners = globalThis.__ocBridgeTasksListeners ??= new Set();
    this.refreshTasks = () => {
      if (!this.domNode.isConnected || this._store.isDisposed) return;
      const tasks = getSessionHoverTasks(this.session.resource, this.model);
      const key = hoverTaskKey(tasks);
      if (key === this.taskKey) return;
      this.taskKey = key;
      renderSessionHoverTasks(this.taskArea, tasks);
    };
    this._register(toDisposable(() => this.taskListeners.delete(this.refreshTasks)));
  }
  onRendered() {
    this.body.show();
    this.taskListeners.add(this.refreshTasks);
    this.refreshTasks();
    // 先显示已有快照，再按任务栏的节流策略刷新；快速划过多行不会逐行强制请求。
    globalThis.__ocRefreshBridgeTasksNow?.(false);
  }
  onHidden() {
    this.body.hide();
    this.taskListeners.delete(this.refreshTasks);
    this.taskKey = void 0;
    this.taskArea.hidden = true;
    clearNode(this.taskArea);
  }
  async loadModel() {
    if (this.session.metadata?.[SESSION_META_EHCLI_ADOPTABLE_KEY] === true) return;
    const modelRef = await this.chatService.acquireOrLoadSession(this.session.resource, "panel", this.cts.token, "AgentSessionHoverWidget#loadModel");
    if (this._store.isDisposed) {
      modelRef?.dispose();
      return;
    }
    if (!modelRef) return;
    this._register(modelRef);
    this.model = modelRef.object;
    let lastReqCount = this.model.getRequests?.().length ?? 0;
    this._register(this.model.onDidChange(() => {
      const nextCount = this.model?.getRequests?.().length ?? 0;
      if (nextCount !== lastReqCount) {
        lastReqCount = nextCount;
        this.refreshTasks();
      }
    }));
    this.refreshTasks();
    return modelRef.object;
  }
  createList(model) {
    const viewModel = this._register(this.instantiationService.createInstance(
      ChatViewModel,
      model,
      { maxVisibleItems: 2 }
    ));
    const container3 = append(this.contentElement, $(".interactive-list"));
    const listWidget = this._register(this.instantiationService.createInstance(
      ChatListWidget,
      container3,
      {
        rendererOptions: {
          renderStyle: "compact",
          noHeader: true,
          hideReplyTasks: true,
          editable: false
        },
        currentChatMode: () => "ask" /* Ask */
      }
    ));
    this._register(listWidget.onDidClickFollowup(async (followup) => {
      const widget = await this.chatWidgetService.openSession(model.sessionResource);
      if (widget) {
        widget.acceptInput(followup.message);
      }
    }));
    return { listWidget, viewModel, container: container3 };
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
    if (typeof session.isArchived === "function" && session.isArchived()) {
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

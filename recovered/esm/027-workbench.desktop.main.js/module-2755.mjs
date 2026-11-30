// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionsViewer.ts
import { Disposable, DisposableStore, MutableDisposable } from "./module-0012.mjs";
import { clearNode, h, isHTMLElement } from "./module-0075.mjs";
import { asCssVariable } from "./module-0226.mjs";
import { createPixelSpinner } from "./module-2010.mjs";
import { ThemeIcon, themeColorFromId } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { Emitter } from "./module-0017.mjs";
import { ServiceCollection } from "./module-0440.mjs";
import { IContextKeyService, RawContextKey } from "./module-0089.mjs";
import { MenuWorkbenchToolBar } from "./module-0519.mjs";
import { MenuId } from "./module-0092.mjs";
import { IconLabel } from "./module-0640.mjs";
import { AgentSessionProviders } from "./module-0982.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { renderAsPlaintext } from "./module-0468.mjs";
import { createMatches } from "./module-0453.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { localize } from "./module-0001.mjs";
import { autorun } from "./module-0052.mjs";
import { IChatSessionsService, isSessionInProgressStatus } from "./module-0960.mjs";
import { getAgentChangesSummary, hasValidDiff, isAgentSession, isAgentSessionSection, isAgentSessionShowLess, isAgentSessionShowMore, isAgentSessionsModel } from "./module-1463.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { allowedChatMarkdownHtmlTags } from "./module-2144.mjs";
import { fromNow, getDurationString } from "./module-0120.mjs";
import { IntervalTimer } from "./module-0036.mjs";
import { AgentSessionHoverWidget } from "./module-2753.mjs";
import { BugIndicatingError } from "./module-0004.mjs";
import { Button } from "./module-0546.mjs";
import { defaultButtonStyles } from "./module-0513.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IMarkdownRendererService } from "./module-0541.mjs";
import { IProductService } from "./module-0873.mjs";
import { IHoverService } from "./module-0520.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IAccessibilityService } from "./module-0104.mjs";
import { IVoicePlaybackService } from "./module-2073.mjs";
import { compareIgnoreCase } from "./module-0030.mjs";
import { NotSelectableGroupId } from "./module-0454.mjs";
import { coalesce } from "./module-0007.mjs";
import { fillEditorsDragData } from "./module-1381.mjs";


// src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionsViewer.ts
var AgentSessionStatusIcon = class _AgentSessionStatusIcon extends Disposable {
  constructor(container3, getIcon, accessibilityService) {
    super();
    this.container = container3;
    this.getIcon = getIcon;
    this.accessibilityService = accessibilityService;
    this.spinner = this._register(new MutableDisposable());
    this._register(this.accessibilityService.onDidChangeReducedMotion(() => {
      if (this._lastSession) {
        this.render(this._lastSession);
      }
    }));
  }
  static {
    this.PIXEL_SPINNER_GRID_KEY = "__pixel_spinner_grid__";
  }
  static {
    this.PIXEL_SPINNER_RING_KEY = "__pixel_spinner_ring__";
  }
  setStatus(session) {
    this._lastSession = session;
    this.render(session);
  }
  reset() {
    this._currentCacheKey = void 0;
    this._lastSession = void 0;
    this.spinner.clear();
    clearNode(this.container);
  }
  render(session) {
    this.container.className = `agent-session-icon${session.status === 3 /* NeedsInput */ ? " needs-input" : ""}`;
    this.container.style.color = "";
    if ((session.status === 2 /* InProgress */ || session.status === 3 /* NeedsInput */) && !this.accessibilityService.isMotionReduced()) {
      const isNeedsInput = session.status === 3 /* NeedsInput */;
      const cacheKey3 = isNeedsInput ? _AgentSessionStatusIcon.PIXEL_SPINNER_RING_KEY : _AgentSessionStatusIcon.PIXEL_SPINNER_GRID_KEY;
      const color3 = isNeedsInput ? asCssVariable("list.warningForeground") : asCssVariable("charts.yellow"); // OpenCode sessions-click-1717: 进行中 = 黄色
      if (this._currentCacheKey === cacheKey3) {
        this.updateActiveIconColor(color3);
        return;
      }
      this._currentCacheKey = cacheKey3;
      this.spinner.clear();
      clearNode(this.container);
      const spinner = createPixelSpinner(void 0, { variant: isNeedsInput ? "ring" : "grid" });
      this.spinner.value = spinner;
      spinner.element.style.color = color3;
      this.container.appendChild(spinner.element);
      return;
    }
    const icon2 = this.getIcon(session);
    const cacheKey2 = ThemeIcon.asCSSSelector(icon2);
    const color2 = icon2.color ? asCssVariable(icon2.color.id) : "";
    if (this._currentCacheKey === cacheKey2) {
      this.updateActiveIconColor(color2);
      return;
    }
    this._currentCacheKey = cacheKey2;
    this.spinner.clear();
    clearNode(this.container);
    const iconElement = h(`span${cacheKey2}`).root;
    iconElement.style.color = color2;
    this.container.appendChild(iconElement);
  }
  updateActiveIconColor(color2) {
    const activeIcon = this.container.firstElementChild;
    if (isHTMLElement(activeIcon)) {
      activeIcon.style.color = color2;
    }
  }
};

function getAgentSessionStatusIcon(session) {
  if (session.status === 2 /* InProgress */) {
    return { ...Codicon.sessionInProgress, color: themeColorFromId("charts.yellow") }; // OpenCode sessions-click-1717: 进行中 = 黄色
  }
  if (session.status === 3 /* NeedsInput */) {
    return { ...Codicon.circleFilled, color: themeColorFromId("list.warningForeground") };
  }
  if (session.status === 0 /* Failed */) {
    return { ...Codicon.error, color: themeColorFromId("errorForeground") };
  }
  if (session.isArchived()) {
    return { ...Codicon.passFilled, color: themeColorFromId("agentSessionReadIndicator.foreground") };
  }
  // OpenCode sessions-click-1717: 已完成 = 绿色（未读仍用实心大圆点区分）
  const ocDone = session.status === 1 /* Completed */;
  if (!session.isRead()) {
    return { ...Codicon.circleFilled, color: themeColorFromId(ocDone ? "charts.green" : "textLink.foreground") };
  }
  return { ...Codicon.circleSmallFilled, color: themeColorFromId(ocDone ? "charts.green" : "agentSessionReadIndicator.foreground") };
}

var AgentSessionRenderer = class extends Disposable {
  constructor(options3, _approvalModel, _activeSessionResource, markdownRendererService, productService, hoverService, instantiationService, contextKeyService, chatSessionsService, accessibilityService, voicePlaybackService) {
    super();
    this.options = options3;
    this._approvalModel = _approvalModel;
    this._activeSessionResource = _activeSessionResource;
    this.markdownRendererService = markdownRendererService;
    this.productService = productService;
    this.hoverService = hoverService;
    this.instantiationService = instantiationService;
    this.contextKeyService = contextKeyService;
    this.chatSessionsService = chatSessionsService;
    this.accessibilityService = accessibilityService;
    this.voicePlaybackService = voicePlaybackService;
    this.templateId = AgentSessionRenderer.TEMPLATE_ID;
    this.sessionHover = this._register(new MutableDisposable());
    this._onDidChangeItemHeight = this._register(new Emitter());
    this.onDidChangeItemHeight = this._onDidChangeItemHeight.event;
  }
  static {
    this.TEMPLATE_ID = "agent-session";
  }
  static {
    this.APPROVAL_ROW_MAX_LINES = 3;
  }
  static {
    this._APPROVAL_ROW_LINE_HEIGHT = 18;
  }
  static {
    this._APPROVAL_ROW_OVERHEAD = 14;
  }
  // 4px margin-top + 4px padding-top + 4px padding-bottom + 2px border
  static getApprovalRowHeight(label3) {
    const lineCount = Math.min(label3.split(/\r?\n/).length, AgentSessionRenderer.APPROVAL_ROW_MAX_LINES);
    return lineCount * AgentSessionRenderer._APPROVAL_ROW_LINE_HEIGHT + AgentSessionRenderer._APPROVAL_ROW_OVERHEAD;
  }
  renderTemplate(container3) {
    ensureOcAgentSessionsBatchStyles(container3.ownerDocument);
    const disposables = new DisposableStore();
    const elementDisposable = disposables.add(new DisposableStore());
    container3.closest(".monaco-list-row")?.classList.add("agent-session-list-row", "agent-session-item-row");
    const elements = h(
      "div.agent-session-item@item",
      [
        h("div.agent-session-icon-col", [
          h("div.oc-session-batch-checkbox@batchCheckbox", [
            h("span.codicon@batchCheckboxIcon")
          ]),
          h("div.agent-session-icon@icon")
        ]),
        h("div.agent-session-main-col", [
          h("div.agent-session-title-row", [
            h("div.agent-session-title@title"),
            h("div.agent-session-pinned-indicator@pinnedIndicator"),
            h("div.agent-session-pending-voice-indicator@pendingVoiceIndicator"),
            h("div.agent-session-title-toolbar@titleToolbar")
          ]),
          h("div.agent-session-details-row", [
            h("div.agent-session-details-icon@detailsIcon"),
            h("div.agent-session-badge@badge"),
            h("span.agent-session-separator@separator"),
            h(
              "div.agent-session-diff-container@diffContainer",
              [
                h("span.agent-session-diff-added@addedSpan"),
                h("span.agent-session-diff-removed@removedSpan")
              ]
            ),
            h("div.agent-session-description@description"),
            h("div.agent-session-status@statusContainer", [
              h("span.agent-session-status-time@statusTime")
            ])
          ]),
          h("div.agent-session-approval-row@approvalRow", [
            h("span.agent-session-approval-label@approvalLabel"),
            h("div.agent-session-approval-button@approvalButtonContainer")
          ])
        ])
      ]
    );
    const contextKeyService = disposables.add(this.contextKeyService.createScoped(elements.item));
    const scopedInstantiationService = disposables.add(this.instantiationService.createChild(new ServiceCollection([IContextKeyService, contextKeyService])));
    const titleToolbar = disposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, elements.titleToolbar, MenuId.AgentSessionItemToolbar, {
      menuOptions: { shouldForwardArgs: true }
    }));
    container3.appendChild(elements.item);
    return {
      element: elements.item,
      batchCheckbox: elements.batchCheckbox,
      batchCheckboxIcon: elements.batchCheckboxIcon,
      icon: elements.icon,
      statusIcon: disposables.add(new AgentSessionStatusIcon(elements.icon, (session) => this.getIcon(session), this.accessibilityService)),
      title: disposables.add(new IconLabel(elements.title, { supportHighlights: true, supportIcons: true })),
      pinnedIndicator: elements.pinnedIndicator,
      pendingVoiceIndicator: elements.pendingVoiceIndicator,
      titleToolbar,
      detailsIcon: elements.detailsIcon,
      badge: elements.badge,
      separator: elements.separator,
      diffContainer: elements.diffContainer,
      diffAddedSpan: elements.addedSpan,
      diffRemovedSpan: elements.removedSpan,
      description: elements.description,
      statusContainer: elements.statusContainer,
      statusTime: elements.statusTime,
      approvalRow: elements.approvalRow,
      approvalLabel: elements.approvalLabel,
      approvalButtonContainer: elements.approvalButtonContainer,
      contextKeyService,
      elementDisposable,
      disposables
    };
  }
  renderElement(session, index2, template2, details) {
    template2.elementDisposable.clear();
    template2.element.closest(".monaco-list-row")?.classList.add("agent-session-list-row", "agent-session-item-row");
    template2.diffAddedSpan.textContent = "";
    template2.diffRemovedSpan.textContent = "";
    template2.badge.textContent = "";
    template2.description.textContent = "";
    template2.element.classList.toggle("archived", session.element.isArchived());
    // OpenCode: 按对话状态叠加颜色（红=失败/等待输入，黄=回复中，绿=已完成未查看；与任务栏圆点一致）
    const ocStateColor = globalThis.__ocSessionStateColor?.(session.element, template2.element);
    for (const ocColor of ["red", "amber", "yellow", "green"]) {
      template2.element.classList.toggle(`oc-session-state-${ocColor}`, ocStateColor === ocColor);
    }
    if (this.options.isGroupedByRepository?.()) {
      const repoName = getRepositoryName(session.element);
      if (repoName) {
        template2.element.setAttribute("data-section-label", repoName);
      } else {
        template2.element.removeAttribute("data-section-label");
      }
    } else {
      template2.element.removeAttribute("data-section-label");
    }
    if (this.options.useStatusOnlyIcons) {
      template2.statusIcon.setStatus(session.element);
      if (session.element.providerType === AgentSessionProviders.Background) {
        template2.detailsIcon.className = "agent-session-details-icon";
      } else {
        template2.detailsIcon.className = `agent-session-details-icon ${ThemeIcon.asClassName(session.element.icon)}`;
        template2.detailsIcon.classList.add("visible");
      }
    } else {
      template2.statusIcon.setStatus(session.element);
      template2.detailsIcon.className = "agent-session-details-icon";
    }
    const markdownTitle = new MarkdownString(session.element.label);
    template2.title.setLabel(renderAsPlaintext(markdownTitle), void 0, { matches: createMatches(session.filterData) });
    ChatContextKeys.isArchivedAgentSession.bindTo(template2.contextKeyService).set(session.element.isArchived());
    ChatContextKeys.isPinnedAgentSession.bindTo(template2.contextKeyService).set(session.element.isPinned());
    ChatContextKeys.isReadAgentSession.bindTo(template2.contextKeyService).set(session.element.isRead());
    ChatContextKeys.agentSessionType.bindTo(template2.contextKeyService).set(session.element.providerType);
    ocSectionSupportsWorkspaceKey.bindTo(template2.contextKeyService).set(typeof globalThis.__ocBatchPickSessionsWorkspace === "function");
    const batchCtrl = this.options.getBatchController?.();
    const syncItemBatch = () => {
      const isBatch = Boolean(batchCtrl?.isBatchMode?.());
      const checked = isBatch && Boolean(batchCtrl?.isSessionSelected?.(session.element));
      template2.batchCheckbox.classList.toggle("checked", checked);
      template2.batchCheckbox.setAttribute("role", "checkbox");
      template2.batchCheckbox.setAttribute("aria-checked", checked ? "true" : "false");
      template2.batchCheckboxIcon.className = checked ? "codicon codicon-check" : "codicon";
      template2.element.classList.toggle("oc-batch-selected", checked);
    };
    syncItemBatch();
    const onItemCheckboxClick = (e4) => {
      e4.preventDefault();
      e4.stopPropagation();
      batchCtrl?.toggleSession?.(session.element, Boolean(e4.shiftKey));
    };
    template2.batchCheckbox.addEventListener("click", onItemCheckboxClick);
    template2.batchCheckbox.addEventListener("mousedown", (e4) => e4.stopPropagation());
    template2.elementDisposable.add({ dispose: () => template2.batchCheckbox.removeEventListener("click", onItemCheckboxClick) });
    if (batchCtrl?.onDidChangeBatchState) {
      template2.elementDisposable.add(batchCtrl.onDidChangeBatchState(syncItemBatch));
    }
    template2.titleToolbar.context = session.element;
    const isPinned = session.element.isPinned();
    template2.pinnedIndicator.className = "agent-session-pinned-indicator " + ThemeIcon.asClassName(Codicon.pinned);
    template2.pinnedIndicator.classList.toggle("visible", isPinned);
    const sessionResource = session.element.resource;
    template2.pendingVoiceIndicator.className = "agent-session-pending-voice-indicator " + ThemeIcon.asClassName(Codicon.unmute);
    template2.pendingVoiceIndicator.title = localize(9184, null);
    const updatePendingVoice = () => {
      template2.pendingVoiceIndicator.classList.toggle("visible", this.voicePlaybackService.hasPendingResponse(sessionResource));
    };
    template2.elementDisposable.add(autorun((reader) => {
      this.voicePlaybackService.pendingResponseVersion.read(reader);
      updatePendingVoice();
    }));
    const hasBadge = this.renderBadge(session, template2);
    let hasDiff = false;
    const { changes: diff4 } = session.element;
    if (!isSessionInProgressStatus(session.element.status) && diff4 && hasValidDiff(diff4)) {
      if (this.renderDiff(session, template2)) {
        hasDiff = true;
      }
    }
    let hasAgentSessionChanges = false;
    if (session.element.providerType === AgentSessionProviders.Background || session.element.providerType === AgentSessionProviders.Cloud) {
      hasAgentSessionChanges = Array.isArray(diff4) && diff4.length > 0;
    } else {
      hasAgentSessionChanges = hasDiff;
    }
    ChatContextKeys.hasAgentSessionChanges.bindTo(template2.contextKeyService).set(hasAgentSessionChanges);
    const hasDescription = this.renderDescription(session, template2);
    const hasStatus = this.renderStatus(session, template2);
    const hideDetails = hasDescription && isSessionInProgressStatus(session.element.status);
    template2.badge.classList.toggle("has-badge", hasBadge && !hideDetails);
    template2.diffContainer.classList.toggle("has-diff", hasDiff && !hideDetails);
    template2.statusContainer.classList.toggle("hidden", !hasStatus);
    template2.separator.classList.toggle("has-separator", !hideDetails && hasBadge && hasDiff);
    template2.description.classList.toggle("has-separator", hasDescription && !hideDetails && (hasBadge || hasDiff));
    template2.statusContainer.classList.toggle("has-separator", hasStatus && (hasDescription || (!hideDetails && (hasBadge || hasDiff))));
    // OpenCode: 列表项显示该对话的工作区名称
    const ocWsName = !hideDetails && !hasBadge && (session.element.isArchived() || session.element.isPinned()) ? globalThis.__ocSessionWorkspaceLabel?.(session.element.resource) : "";
    if (ocWsName) {
      template2.badge.textContent = ocWsName;
      template2.badge.classList.add("has-badge");
      template2.description.classList.toggle("has-separator", hasDescription);
      template2.statusContainer.classList.toggle("has-separator", hasStatus);
    }
    this.renderHover(session, template2);
    if (this._approvalModel) {
      this.renderApprovalRow(session, template2);
    }
    this.triggerResolve(session, template2);
  }
  triggerResolve(session, template2) {
    const cts = new CancellationTokenSource();
    template2.elementDisposable.add({ dispose() {
      cts.dispose(true);
    } });
    this.chatSessionsService.resolveChatSessionItem(session.element.providerType, session.element.resource, cts.token).catch(() => {
    });
  }
  renderBadge(session, template2) {
    if (this.options.hideSessionBadge) {
      return false;
    }
    const badge = session.element.badge;
    if (!badge) {
      return false;
    }
    if (this.options.isGroupedByRepository?.() && !session.element.isArchived() && !session.element.isPinned()) {
      const raw = typeof badge === "string" ? badge : badge.value;
      const match2 = raw.match(/^\$\((?:repo|folder|worktree)\)\s*(.+)/);
      if (match2) {
        const badgeName = match2[1].trim();
        const repoName = getRepositoryName(session.element);
        if (badgeName === repoName) {
          return false;
        }
      }
    }
    const normalisedBadge = this.stripCodicons(badge);
    const badgeValue = typeof normalisedBadge === "string" ? normalisedBadge : normalisedBadge.value;
    if (!badgeValue) {
      return false;
    }
    this.renderMarkdownOrText(normalisedBadge, template2.badge, template2.elementDisposable);
    return true;
  }
  stripCodicons(content2) {
    const raw = typeof content2 === "string" ? content2 : content2.value;
    const stripped = raw.replace(/\$\([a-z0-9\-]+\)\s*/gi, "").trim();
    if (typeof content2 === "string") {
      return stripped;
    }
    return MarkdownString.lift({ ...content2, value: stripped });
  }
  renderMarkdownOrText(content2, container3, disposables) {
    if (typeof content2 === "string") {
      container3.textContent = content2;
    } else {
      disposables.add(this.markdownRendererService.render(content2, {
        sanitizerConfig: {
          replaceWithPlaintext: true,
          allowedTags: {
            override: allowedChatMarkdownHtmlTags
          },
          allowedLinkSchemes: { augment: [this.productService.urlProtocol] }
        }
      }, container3));
    }
  }
  renderDiff(session, template2) {
    const diff4 = getAgentChangesSummary(session.element.changes);
    if (!diff4) {
      return false;
    }
    if (diff4.insertions === 0 && diff4.deletions === 0) {
      return false;
    }
    if (diff4.insertions >= 0) {
      template2.diffAddedSpan.textContent = `+${diff4.insertions}`;
    }
    if (diff4.deletions >= 0) {
      template2.diffRemovedSpan.textContent = `-${diff4.deletions}`;
    }
    return true;
  }
  getIcon(session) {
    return getAgentSessionStatusIcon(session);
  }
  renderDescription(session, template2) {
    const description = session.element.description;
    if (description) {
      this.renderMarkdownOrText(description, template2.description, template2.elementDisposable);
      return true;
    }
    if (session.element.status === 2 /* InProgress */) {
      template2.description.textContent = localize(9178, null);
      return true;
    } else if (session.element.status === 3 /* NeedsInput */) {
      template2.description.textContent = localize(9179, null);
      return true;
    } else if (session.element.status === 0 /* Failed */) {
      template2.description.textContent = localize(9177, null);
      return true;
    }
    template2.description.textContent = "";
    return false;
  }
  toDuration(startTime, endTime, useFullTimeWords, disallowNow) {
    const elapsed = Math.max(
      Math.round((endTime - startTime) / 1e3) * 1e3,
      1e3
      /* clamp to 1s */
    );
    if (!disallowNow && elapsed < 6e4) {
      return localize(9185, null);
    }
    return getDurationString(elapsed, useFullTimeWords);
  }
  renderStatus(session, template2) {
    const repoPrefix = session.element.isPinned() && this.options.isGroupedByRepository?.() ? getRepositoryName(session.element) : void 0;
    const updateStatusNode = (session2) => {
      const ts = this.options.isSortedByUpdated?.() === false ? session2.timing.created : ocGetSessionUpdatedMs(session2);
      const formatted = ocFormatActualSessionTime(ts);
      const timeLabel = formatted.text;
      template2.statusTime.textContent = repoPrefix && timeLabel ? `${repoPrefix} \xB7 ${timeLabel}` : (timeLabel || repoPrefix || "");
      template2.statusTime.title = formatted.full ? `更改时间: ${formatted.full}` : "";
    };
    updateStatusNode(session.element);
    const timer = template2.elementDisposable.add(new IntervalTimer());
    timer.cancelAndSet(
      () => updateStatusNode(session.element),
      60 * 1e3
    );
    return true;
  }
  renderHover(session, template2) {
    if (this.options.disableHover) {
      return;
    }
    if (!isSessionInProgressStatus(session.element.status) && session.element.isRead()) {
      return;
    }
    const reducedDelay = session.element.status === 3 /* NeedsInput */;
    template2.elementDisposable.add(
      this.hoverService.setupDelayedHover(template2.element, () => this.buildHoverContent(session.element), { groupId: "agent.sessions", reducedDelay })
    );
  }
  buildHoverContent(session) {
    if (this.sessionHover.value?.session.resource.toString() !== session.resource.toString()) {
      this.sessionHover.value = this.instantiationService.createInstance(AgentSessionHoverWidget, session);
    }
    const widget = this.sessionHover.value;
    let pauseDisposable;
    return {
      id: `agent.session.hover.${session.resource.toString()}`,
      content: widget.domNode,
      style: 1 /* Pointer */,
      onDidShow: () => {
        const previousPauseDisposable = pauseDisposable;
        pauseDisposable = this.options.pauseSessionUpdates?.();
        previousPauseDisposable?.dispose();
        widget.onRendered();
      },
      onDidHide: () => {
        widget.onHidden();
        pauseDisposable?.dispose();
        pauseDisposable = void 0;
      },
      position: {
        hoverPosition: this.options.getHoverPosition()
      }
    };
  }
  renderApprovalRow(session, template2) {
    if (this._approvalModel === void 0) {
      throw new BugIndicatingError("Approval model is required to render approval row");
    }
    const approvalModel = this._approvalModel;
    const initialInfo = approvalModel.getApproval(session.element.resource).get();
    let wasVisible = !!initialInfo;
    template2.approvalRow.classList.toggle("visible", wasVisible);
    const buttonStore = template2.elementDisposable.add(new DisposableStore());
    template2.elementDisposable.add(autorun((reader) => {
      buttonStore.clear();
      const info = approvalModel.getApproval(session.element.resource).read(reader);
      const visible = !!info;
      template2.approvalRow.classList.toggle("visible", visible);
      if (info) {
        const lines = info.label.split("\n");
        const maxLines = AgentSessionRenderer.APPROVAL_ROW_MAX_LINES;
        const visibleLines = lines.slice(0, maxLines);
        if (lines.length > maxLines) {
          visibleLines[maxLines - 1] = `${visibleLines[maxLines - 1]} \u2026`;
        }
        const langId = info.languageId ?? "json";
        const labelContent = new MarkdownString();
        for (const line of visibleLines) {
          labelContent.appendCodeblock(langId, line);
        }
        this.renderMarkdownOrText(labelContent, template2.approvalLabel, buttonStore);
        const fullContent = new MarkdownString().appendCodeblock(info.languageId ?? "json", info.label);
        buttonStore.add(this.hoverService.setupDelayedHover(template2.approvalLabel, {
          content: fullContent,
          style: 1 /* Pointer */,
          position: { hoverPosition: 2 /* BELOW */ }
        }));
        template2.approvalButtonContainer.textContent = "";
        const isActive2 = this._activeSessionResource.read(reader)?.toString() === session.element.resource.toString();
        const button = buttonStore.add(new Button(template2.approvalButtonContainer, {
          title: localize(9176, null),
          secondary: isActive2,
          ...defaultButtonStyles
        }));
        button.label = localize(9175, null);
        buttonStore.add(button.onDidClick(() => info.confirm()));
      }
      if (wasVisible !== visible) {
        wasVisible = visible;
        this._onDidChangeItemHeight.fire(session.element);
      }
    }));
  }
  renderCompressedElements(node, index2, templateData, details) {
    throw new Error("Should never happen since session is incompressible");
  }
  disposeElement(element, index2, template2, details) {
    template2.elementDisposable.clear();
  }
  disposeTemplate(templateData) {
    templateData.disposables.dispose();
  }
};

AgentSessionRenderer = __decorateClass([
  __decorateParam(3, IMarkdownRendererService),
  __decorateParam(4, IProductService),
  __decorateParam(5, IHoverService),
  __decorateParam(6, IInstantiationService),
  __decorateParam(7, IContextKeyService),
  __decorateParam(8, IChatSessionsService),
  __decorateParam(9, IAccessibilityService),
  __decorateParam(10, IVoicePlaybackService)
], AgentSessionRenderer);

function toStatusLabel(status2) {
  let statusLabel;
  switch (status2) {
    case 3 /* NeedsInput */:
      statusLabel = localize(9157, null);
      break;
    case 2 /* InProgress */:
      statusLabel = localize(9155, null);
      break;
    case 0 /* Failed */:
      statusLabel = localize(9154, null);
      break;
    default:
      statusLabel = localize(9153, null);
  }
  return statusLabel;
}

const OC_BATCH_STYLE_ID = "oc-agent-sessions-batch-styles";
function ensureOcAgentSessionsBatchStyles(doc) {
  if (!doc || doc.getElementById(OC_BATCH_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = OC_BATCH_STYLE_ID;
  style.textContent = `
.oc-session-batch-checkbox,
.oc-section-batch-checkbox {
  display: none;
  width: 15px;
  height: 15px;
  border-radius: 3px;
  border: 1px solid var(--vscode-checkbox-border, rgba(128, 128, 128, 0.65));
  background: var(--vscode-checkbox-background, transparent);
  color: var(--vscode-checkbox-foreground, #ffffff);
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-sizing: border-box;
  cursor: pointer;
  user-select: none;
  transition: background-color 0.1s ease, border-color 0.1s ease;
}
.oc-session-batch-checkbox {
  margin-right: 5px;
}
.oc-section-batch-checkbox {
  margin-right: 6px;
}
.oc-session-batch-checkbox:hover,
.oc-section-batch-checkbox:hover {
  border-color: var(--vscode-focusBorder, #007fd4);
}
.oc-session-batch-checkbox.checked,
.oc-section-batch-checkbox.checked,
.oc-section-batch-checkbox.indeterminate {
  background: var(--vscode-checkbox-selectBackground, var(--vscode-button-background, #0078d4));
  border-color: var(--vscode-checkbox-selectBorder, var(--vscode-button-background, #0078d4));
  color: var(--vscode-button-foreground, #ffffff);
}
.oc-session-batch-checkbox .codicon,
.oc-section-batch-checkbox .codicon {
  font-size: 11px !important;
  line-height: 1 !important;
}
.agent-sessions-viewer.oc-batch-mode .oc-session-batch-checkbox,
.agent-sessions-viewer.oc-batch-mode .oc-section-batch-checkbox {
  display: inline-flex;
}
.agent-sessions-viewer.oc-batch-mode .agent-session-icon-col {
  display: flex;
  align-items: center;
}
/* OpenCode: 悬停态与选中态高对比度区分（适配 .modern-ui > .monaco-tl-row 圆角卡片与普通行） */
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(.selected) > .monaco-tl-row,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(.oc-batch-selected)) > .monaco-tl-row {
  background-color: transparent !important;
  outline: none !important;
  box-shadow: none !important;
}
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(.selected):hover > .monaco-tl-row,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(.oc-batch-selected)):hover > .monaco-tl-row {
  background-color: rgba(128, 128, 128, 0.11) !important;
  outline: none !important;
  box-shadow: none !important;
}
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)).selected > .monaco-tl-row,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):has(.oc-batch-selected) > .monaco-tl-row {
  background-color: rgba(55, 148, 255, 0.25) !important;
  background-color: color-mix(in srgb, var(--vscode-focusBorder, #3794ff) 25%, transparent) !important;
  box-shadow: inset 3.5px 0 0 0 var(--vscode-focusBorder, #3794ff), inset 0 0 0 1px color-mix(in srgb, var(--vscode-focusBorder, #3794ff) 72%, transparent) !important;
  outline: none !important;
}
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)).selected:hover > .monaco-tl-row,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):has(.oc-batch-selected):hover > .monaco-tl-row {
  background-color: rgba(55, 148, 255, 0.34) !important;
  background-color: color-mix(in srgb, var(--vscode-focusBorder, #3794ff) 34%, transparent) !important;
  box-shadow: inset 3.5px 0 0 0 var(--vscode-focusBorder, #3794ff), inset 0 0 0 1px var(--vscode-focusBorder, #3794ff) !important;
  outline: none !important;
}
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(> .monaco-tl-row)):not(.selected):hover,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(> .monaco-tl-row)):not(:has(.oc-batch-selected)):hover {
  background-color: rgba(128, 128, 128, 0.11) !important;
  outline: none !important;
  box-shadow: none !important;
}
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(> .monaco-tl-row)).selected,
.agent-sessions-viewer.oc-batch-mode .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)):not(:has(> .monaco-tl-row)):has(.oc-batch-selected) {
  background-color: rgba(55, 148, 255, 0.25) !important;
  background-color: color-mix(in srgb, var(--vscode-focusBorder, #3794ff) 25%, transparent) !important;
  box-shadow: inset 3.5px 0 0 0 var(--vscode-focusBorder, #3794ff), inset 0 0 0 1px color-mix(in srgb, var(--vscode-focusBorder, #3794ff) 72%, transparent) !important;
  outline: none !important;
}
.agent-sessions-viewer.oc-batch-mode .agent-session-item.oc-batch-selected .agent-session-title,
.agent-sessions-viewer:not(.oc-batch-mode) .monaco-list-row:is(.agent-session-item-row, :has(.agent-session-item)).selected .agent-session-title {
  color: var(--vscode-list-activeSelectionForeground, #ffffff) !important;
  font-weight: 600;
}
.oc-sessions-batch-bar {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 6px 8px;
  border-bottom: 1px solid var(--vscode-sideBarSectionHeader-border, rgba(128, 128, 128, 0.25));
  background: var(--vscode-sideBarSectionHeader-background, var(--vscode-sideBar-background));
  box-sizing: border-box;
  flex-shrink: 0;
}
.oc-sessions-batch-bar[hidden] {
  display: none !important;
}
.oc-batch-bar-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 20px;
}
.oc-batch-bar-count {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--vscode-foreground);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.oc-batch-bar-quick,
.oc-batch-bar-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px;
}
.oc-batch-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 6px;
  height: 22px;
  font-size: 11px;
  line-height: 1;
  border-radius: 3px;
  border: 1px solid var(--vscode-button-border, rgba(128, 128, 128, 0.3));
  background: var(--vscode-button-secondaryBackground, rgba(128, 128, 128, 0.16));
  color: var(--vscode-button-secondaryForeground, var(--vscode-foreground));
  cursor: pointer;
  user-select: none;
  box-sizing: border-box;
}
.oc-batch-btn:hover:not(:disabled) {
  background: var(--vscode-button-secondaryHoverBackground, rgba(128, 128, 128, 0.28));
}
.oc-batch-btn:disabled {
  opacity: 0.45;
  cursor: default;
}
.oc-batch-btn .codicon {
  font-size: 12px !important;
}
.oc-batch-btn.oc-batch-btn-ghost {
  background: transparent;
  border-color: transparent;
  padding: 2px 5px;
}
.oc-batch-btn.oc-batch-btn-ghost:hover:not(:disabled) {
  background: var(--vscode-toolbar-hoverBackground, rgba(128, 128, 128, 0.2));
}
.oc-batch-btn.oc-batch-btn-danger {
  background: color-mix(in srgb, var(--vscode-errorForeground, #f14c4c) 16%, transparent);
  border-color: color-mix(in srgb, var(--vscode-errorForeground, #f14c4c) 45%, transparent);
  color: var(--vscode-errorForeground, #f14c4c);
}
.oc-batch-btn.oc-batch-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--vscode-errorForeground, #f14c4c) 28%, transparent);
}
`;
  (doc.head || doc.documentElement).appendChild(style);
}
const ocSectionIsWsFolderKey = new RawContextKey("agentSessionSectionIsWsFolder", false);
const ocSectionHasWsBindingKey = new RawContextKey("agentSessionSectionHasWsBinding", false);
const ocSectionHasPinnedKey = new RawContextKey("agentSessionSectionHasPinned", false);
const ocSectionSupportsWorkspaceKey = new RawContextKey("agentSessionSectionSupportsWorkspace", false);

var AgentSessionSectionRenderer = class {
  constructor(sectionOptions, instantiationService, contextKeyService) {
    this.sectionOptions = sectionOptions;
    this.instantiationService = instantiationService;
    this.contextKeyService = contextKeyService;
    this.templateId = AgentSessionSectionRenderer.TEMPLATE_ID;
  }
  static {
    this.TEMPLATE_ID = "agent-session-section";
  }
  renderTemplate(container3) {
    ensureOcAgentSessionsBatchStyles(container3.ownerDocument);
    const disposables = new DisposableStore();
    const elementDisposable = disposables.add(new DisposableStore());
    container3.closest(".monaco-list-row")?.classList.add("agent-session-list-row", "agent-session-section-row");
    const elements = h(
      "div.agent-session-section@container",
      [
        h("div.oc-section-batch-checkbox@batchCheckbox", [
          h("span.codicon@batchCheckboxIcon")
        ]),
        h("span.agent-session-section-label@label"),
        h("span.agent-session-section-count@count"),
        h("div.agent-session-section-toolbar@toolbar")
      ]
    );
    const contextKeyService = disposables.add(this.contextKeyService.createScoped(elements.container));
    const scopedInstantiationService = disposables.add(this.instantiationService.createChild(new ServiceCollection([IContextKeyService, contextKeyService])));
    const toolbar = disposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, elements.toolbar, MenuId.AgentSessionSectionToolbar, {
      menuOptions: { shouldForwardArgs: true }
    }));
    container3.appendChild(elements.container);
    return {
      container: elements.container,
      batchCheckbox: elements.batchCheckbox,
      batchCheckboxIcon: elements.batchCheckboxIcon,
      label: elements.label,
      count: elements.count,
      toolbar,
      contextKeyService,
      elementDisposable,
      disposables
    };
  }
  renderElement(element, index2, template2, details) {
    template2.elementDisposable.clear();
    const sectionObj = element.element;
    template2.label.textContent = element.element.label;
    if (this.sectionOptions.hideSectionCount) {
      template2.count.textContent = "";
    } else {
      template2.count.textContent = String(element.element.sessions.length);
    }
    ChatContextKeys.agentSessionSection.bindTo(template2.contextKeyService).set(element.element.section);
    ocSectionIsWsFolderKey.bindTo(template2.contextKeyService).set(Boolean(sectionObj.ocWsEntry?.kind === "folder" && sectionObj.ocWsEntry?.path));
    ocSectionHasWsBindingKey.bindTo(template2.contextKeyService).set(Boolean(sectionObj.ocWsKey && sectionObj.ocWsKey !== "~none"));
    ocSectionHasPinnedKey.bindTo(template2.contextKeyService).set(sectionObj.sessions.some((s) => s.isPinned()));
    ocSectionSupportsWorkspaceKey.bindTo(template2.contextKeyService).set(typeof globalThis.__ocBatchPickSessionsWorkspace === "function");
    template2.toolbar.context = element.element;
    const batchCtrl = this.sectionOptions.getBatchController?.();
    const syncSectionBatch = () => {
      const state = batchCtrl?.getSectionCheckState?.(sectionObj) ?? "none";
      template2.batchCheckbox.classList.toggle("checked", state === "all");
      template2.batchCheckbox.classList.toggle("indeterminate", state === "some");
      template2.batchCheckbox.setAttribute("role", "checkbox");
      template2.batchCheckbox.setAttribute("aria-checked", state === "all" ? "true" : state === "some" ? "mixed" : "false");
      template2.batchCheckbox.title = state === "all" ? "取消选择此分类全部对话" : "选择此分类全部对话";
      template2.batchCheckboxIcon.className = state === "all" ? "codicon codicon-check" : state === "some" ? "codicon codicon-chrome-minimize" : "codicon";
    };
    syncSectionBatch();
    const onCheckboxClick = (e4) => {
      e4.preventDefault();
      e4.stopPropagation();
      batchCtrl?.toggleSection?.(sectionObj);
    };
    template2.batchCheckbox.addEventListener("click", onCheckboxClick);
    template2.batchCheckbox.addEventListener("mousedown", (e4) => e4.stopPropagation());
    template2.elementDisposable.add({ dispose: () => template2.batchCheckbox.removeEventListener("click", onCheckboxClick) });
    if (batchCtrl?.onDidChangeBatchState) {
      template2.elementDisposable.add(batchCtrl.onDidChangeBatchState(syncSectionBatch));
    }
  }
  renderCompressedElements(node, index2, templateData, details) {
    throw new Error("Should never happen since section header is incompressible");
  }
  disposeElement(element, index2, template2, details) {
    template2.elementDisposable.clear();
  }
  disposeTemplate(templateData) {
    templateData.disposables.dispose();
  }
};

AgentSessionSectionRenderer = __decorateClass([
  __decorateParam(1, IInstantiationService),
  __decorateParam(2, IContextKeyService)
], AgentSessionSectionRenderer);

var AgentSessionShowMoreRenderer = class _AgentSessionShowMoreRenderer {
  constructor(options3) {
    this.options = options3;
    this.templateId = _AgentSessionShowMoreRenderer.TEMPLATE_ID;
  }
  static {
    this.TEMPLATE_ID = "agent-session-show-more";
  }
  static {
    this.HEIGHT = 26;
  }
  static {
    this.COLLAPSED_HEIGHT = 1;
  }
  renderTemplate(container3) {
    const disposables = new DisposableStore();
    const elements = h(
      "div.agent-session-show-more@container",
      [h("span.agent-session-show-more-label@label")]
    );
    container3.appendChild(elements.container);
    return {
      container: elements.container,
      label: elements.label,
      disposables
    };
  }
  renderElement(element, _index, template2) {
    template2.label.textContent = this.options?.compactLabel ? localize(9167, null, element.element.remainingCount) : localize(9166, null, element.element.remainingCount);
    template2.container.setAttribute("data-section-label", element.element.sectionLabel);
  }
  renderCompressedElements() {
    throw new Error("Should never happen since show-more is incompressible");
  }
  disposeElement() {
  }
  disposeTemplate(templateData) {
    templateData.disposables.dispose();
  }
};

var AgentSessionShowLessRenderer = class _AgentSessionShowLessRenderer {
  constructor() {
    this.templateId = _AgentSessionShowLessRenderer.TEMPLATE_ID;
  }
  static {
    this.TEMPLATE_ID = "agent-session-show-less";
  }
  static {
    this.HEIGHT = AgentSessionShowMoreRenderer.HEIGHT;
  }
  renderTemplate(container3) {
    const disposables = new DisposableStore();
    const elements = h(
      "div.agent-session-show-more@container",
      [h("span.agent-session-show-more-label@label")]
    );
    container3.appendChild(elements.container);
    return {
      container: elements.container,
      label: elements.label,
      disposables
    };
  }
  renderElement(element, _index, template2) {
    template2.label.textContent = localize(9165, null);
    template2.container.setAttribute("data-section-label", element.element.sectionLabel);
  }
  renderCompressedElements() {
    throw new Error("Should never happen since show-less is incompressible");
  }
  disposeElement() {
  }
  disposeTemplate(templateData) {
    templateData.disposables.dispose();
  }
};

var AgentSessionsListDelegate = class _AgentSessionsListDelegate {
  constructor(_approvalModel, _compactShowMore, _getItemHeight = () => _AgentSessionsListDelegate.ITEM_HEIGHT, _getSectionHeight = () => _AgentSessionsListDelegate.SECTION_HEIGHT) {
    this._approvalModel = _approvalModel;
    this._compactShowMore = _compactShowMore;
    this._getItemHeight = _getItemHeight;
    this._getSectionHeight = _getSectionHeight;
  }
  static {
    this.ITEM_HEIGHT = 54;
  }
  static {
    this.COMPACT_ITEM_HEIGHT = 52;
  }
  static {
    this.SECTION_HEIGHT = 26;
  }
  static {
    this.SPACED_SECTION_HEIGHT = 30;
  }
  getHeight(element) {
    if (isAgentSessionSection(element)) {
      return this._getSectionHeight();
    }
    if (isAgentSessionShowMore(element) || isAgentSessionShowLess(element)) {
      return this._compactShowMore ? AgentSessionShowMoreRenderer.COLLAPSED_HEIGHT : AgentSessionShowMoreRenderer.HEIGHT;
    }
    let height = this._getItemHeight();
    const approval = this._approvalModel?.getApproval(element.resource).get();
    if (approval) {
      height += AgentSessionRenderer.getApprovalRowHeight(approval.label);
    }
    return height;
  }
  hasDynamicHeight(element) {
    if (isAgentSessionShowMore(element) || isAgentSessionShowLess(element)) {
      return true;
    }
    return !!this._approvalModel && isAgentSession(element);
  }
  getTemplateId(element) {
    if (isAgentSessionSection(element)) {
      return AgentSessionSectionRenderer.TEMPLATE_ID;
    }
    if (isAgentSessionShowMore(element)) {
      return AgentSessionShowMoreRenderer.TEMPLATE_ID;
    }
    if (isAgentSessionShowLess(element)) {
      return AgentSessionShowLessRenderer.TEMPLATE_ID;
    }
    return AgentSessionRenderer.TEMPLATE_ID;
  }
};

var AgentSessionsAccessibilityProvider = class {
  getWidgetRole() {
    return "list";
  }
  getRole(element) {
    return "listitem";
  }
  getWidgetAriaLabel() {
    return localize(9158, null);
  }
  getAriaLabel(element) {
    if (isAgentSessionSection(element)) {
      const count2 = element.sessions.length;
      if (count2 === 1) {
        return localize(9172, null, element.label, count2);
      }
      return localize(9171, null, element.label, count2);
    }
    if (isAgentSessionShowMore(element)) {
      return localize(9174, null, element.remainingCount);
    }
    if (isAgentSessionShowLess(element)) {
      return localize(9173, null);
    }
    return localize(9156, null, element.providerLabel, element.label, toStatusLabel(element.status), new Date(element.timing.created).toLocaleString());
  }
};

var AgentSessionsDataSource = class _AgentSessionsDataSource extends Disposable {
  constructor(filter2, sorter3, repositoryGroupLimit) {
    super();
    this.filter = filter2;
    this.sorter = sorter3;
    this.repositoryGroupLimit = repositoryGroupLimit ?? 10;
    this._onDidGetChildren = this._register(new Emitter());
    this.onDidGetChildren = this._onDidGetChildren.event;
    this._onDidExpandRepositoryGroup = this._register(new Emitter());
    this.onDidExpandRepositoryGroup = this._onDidExpandRepositoryGroup.event;
    this.expandedRepositoryGroups = /* @__PURE__ */ new Set();
    if (this.filter) {
      let previousCapped = this.filter.getExcludes().repositoryGroupCapped;
      this._register(this.filter.onDidChange(() => {
        const currentCapped = this.filter.getExcludes().repositoryGroupCapped;
        if (currentCapped && !previousCapped) {
          this.expandedRepositoryGroups.clear();
        }
        previousCapped = currentCapped;
      }));
    }
  }
  static {
    this.CAPPED_SESSIONS_LIMIT = 3;
  }
  static {
    this.REPOSITORY_GROUP_LIMIT = 5;
  }
  expandRepositoryGroup(sectionLabel) {
    this.expandedRepositoryGroups.add(sectionLabel);
    this._onDidExpandRepositoryGroup.fire();
  }
  collapseRepositoryGroup(sectionLabel) {
    this.expandedRepositoryGroups.delete(sectionLabel);
    this._onDidExpandRepositoryGroup.fire();
  }
  hasChildren(element) {
    if (isAgentSessionsModel(element)) {
      return true;
    } else if (isAgentSessionSection(element)) {
      return element.sessions.length > 0;
    } else {
      return false;
    }
  }
  getChildren(element) {
    if (isAgentSessionsModel(element)) {
      let filteredSessions = element.sessions.filter((session) => !this.filter?.exclude(session));
      const limitResultsCount = this.filter?.limitResults?.();
      if (!this.filter?.groupResults?.() || typeof limitResultsCount === "number") {
        filteredSessions.sort(this.sorter.compare.bind(this.sorter));
      }
      if (typeof limitResultsCount === "number") {
        filteredSessions = filteredSessions.slice(0, limitResultsCount);
      }
      this.filter?.notifyResults?.(filteredSessions.length);
      this._onDidGetChildren.fire(filteredSessions.length);
      if (this.filter?.groupResults?.()) {
        return this.groupSessionsIntoSections(filteredSessions);
      }
      return filteredSessions;
    } else if (isAgentSessionSection(element)) {
      const isCappingEnabled = this.repositoryGroupLimit && this.filter?.getExcludes().repositoryGroupCapped;
      if (isCappingEnabled && element.section === "repository" /* Repository */ && element.sessions.length > this.repositoryGroupLimit) {
        if (!this.expandedRepositoryGroups.has(element.label)) {
          const visible = element.sessions.slice(0, this.repositoryGroupLimit);
          const remainingCount = element.sessions.length - this.repositoryGroupLimit;
          return [...visible, { showMore: true, sectionLabel: element.label, remainingCount }];
        } else {
          return [...element.sessions, { showLess: true, sectionLabel: element.label }];
        }
      }
      return element.sessions;
    } else {
      return [];
    }
  }
  groupSessionsIntoSections(sessions) {
    const isCapped = this.filter?.groupResults?.() === "capped" /* Capped */;
    const sorter3 = this.sorter;
    const sortedSessions = sorter3 instanceof AgentSessionsSorter ? sessions.sort((a, b) => sorter3.compare(
      a,
      b,
      true
      /* prioritize active sessions to keep in-progress/needs-input ones top within each group */
    )) : sessions.sort(sorter3.compare.bind(sorter3));
    if (isCapped) {
      if (this.filter?.getExcludes().read) {
        return sortedSessions;
      }
      return this.ocGroupSessionsByWorkspace(sortedSessions);
    } else if (this.filter?.groupResults?.() === "repository" /* Repository */) {
      return this.groupSessionsByRepository(sortedSessions);
    } else {
      return this.ocGroupSessionsByWorkspace(sortedSessions);
    }
  }
  // OpenCode ws-groups: 按对话所属工作区分组（当前工作区最前，其余按最近使用），置顶在最上，已归档在最下
  ocGroupSessionsByWorkspace(sortedSessions) {
    const getWs = globalThis.__ocSessionWorkspace;
    let cur; try { cur = globalThis.__ocCurrentWorkspace?.(); } catch {}
    const keyOf = (ws) => ws ? (ws.kind === "home" ? "~home" : String(ws.path || "").toLowerCase()) : "~none";
    const curKey = cur ? keyOf(cur) : "";
    const pinned = [], archived = [], groups = new Map();
    for (const session of sortedSessions) {
      if (session.isArchived()) { archived.push(session); continue; }
      if (session.isPinned()) { pinned.push(session); continue; }
      let ws; try { ws = getWs?.(session.resource); } catch {}
      if (ws && ws.kind !== "home" && !ws.path) ws = void 0;
      const key = keyOf(ws);
      let g = groups.get(key);
      const sTime = ocGetSessionUpdatedMs(session);
      if (!g) { g = { key, ws, sessions: [], maxTime: sTime }; groups.set(key, g); }
      else if (sTime > g.maxTime) { g.maxTime = sTime; }
      g.sessions.push(session);
    }
    const base = (p) => { const t = String(p || "").replace(/[\\/]+$/, ""); const i = Math.max(t.lastIndexOf("/"), t.lastIndexOf("\\")); return i >= 0 ? t.slice(i + 1) || t : t; };
    const nameOf = (g) => g.key === "~none" ? "\u672a\u6307\u5b9a\u5de5\u4f5c\u533a" : g.key === "~home" ? "\u7528\u6237\u76ee\u5f55" : (g.ws.name || base(g.ws.path));
    const list = [...groups.values()];
    list.sort((a, b) => (a.key === curKey ? -1 : b.key === curKey ? 1 : 0) || (a.key === "~none" ? 1 : b.key === "~none" ? -1 : 0) || ((b.maxTime || 0) - (a.maxTime || 0)));
    const counts = new Map();
    for (const g of list) { const n = nameOf(g); counts.set(n, (counts.get(n) || 0) + 1); }
    const result = [];
    if (pinned.length > 0) {
      result.push({ section: "pinned" /* Pinned */, label: AgentSessionSectionLabels["pinned" /* Pinned */], sessions: pinned });
    }
    list.forEach((g, i) => {
      let label3 = nameOf(g);
      if (counts.get(label3) > 1 && g.ws?.path) {
        const parent = base(String(g.ws.path).replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, ""));
        label3 = label3 + " \u00b7 " + (parent || g.ws.path);
      }
      result.push({ section: "repository" /* Repository */, label: label3, sessions: g.sessions, ocWsKey: g.key, ocWsEntry: g.ws, ocCurrent: g.key === curKey, ocFirst: i === 0 });
    });
    if (archived.length > 0) {
      result.push({ section: "archived" /* Archived */, label: AgentSessionSectionLabels["archived" /* Archived */], sessions: archived });
    }
    return result;
  }
  groupSessionsCapped(sortedSessions) {
    const result = [];
    const firstArchivedIndex = sortedSessions.findIndex((session) => session.isArchived());
    const nonArchivedCount = firstArchivedIndex === -1 ? sortedSessions.length : firstArchivedIndex;
    const nonArchivedSessions = sortedSessions.slice(0, nonArchivedCount);
    const archivedSessions = sortedSessions.slice(nonArchivedCount);
    const pinnedSessions = nonArchivedSessions.filter((session) => session.isPinned());
    const unpinnedSessions = nonArchivedSessions.filter((session) => !session.isPinned());
    const topUnpinned = unpinnedSessions.slice(0, _AgentSessionsDataSource.CAPPED_SESSIONS_LIMIT);
    const remainingUnpinned = unpinnedSessions.slice(_AgentSessionsDataSource.CAPPED_SESSIONS_LIMIT);
    result.push(...pinnedSessions, ...topUnpinned);
    if (remainingUnpinned.length > 0) {
      result.push({
        section: "more" /* More */,
        label: AgentSessionSectionLabels["more" /* More */],
        sessions: remainingUnpinned
      });
    }
    if (archivedSessions.length > 0) {
      result.push({
        section: "archived" /* Archived */,
        label: AgentSessionSectionLabels["archived" /* Archived */],
        sessions: archivedSessions
      });
    }
    return result;
  }
  groupSessionsByDate(sortedSessions) {
    const result = [];
    const sortBy = this.filter?.sortResults?.();
    const groupedSessions = groupAgentSessionsByDate(sortedSessions, sortBy);
    for (const { sessions, section, label: label3 } of groupedSessions.values()) {
      if (sessions.length === 0) {
        continue;
      }
      result.push({ section, label: label3, sessions });
    }
    return result;
  }
  groupSessionsByRepository(sortedSessions) {
    const repoMap = /* @__PURE__ */ new Map();
    const pinnedSessions = [];
    const archivedSessions = [];
    const otherSessions = [];
    for (const session of sortedSessions) {
      if (session.isArchived()) {
        archivedSessions.push(session);
        continue;
      }
      if (session.isPinned()) {
        pinnedSessions.push(session);
        continue;
      }
      const repoName = getRepositoryName(session);
      if (repoName) {
        let group2 = repoMap.get(repoName);
        if (!group2) {
          group2 = { label: repoName, sessions: [] };
          repoMap.set(repoName, group2);
        }
        group2.sessions.push(session);
      } else {
        otherSessions.push(session);
      }
    }
    const result = [];
    result.push(...pinnedSessions);
    const sortedRepoGroups = [...repoMap.values()].sort((a, b) => compareIgnoreCase(a.label, b.label));
    for (const { label: label3, sessions } of sortedRepoGroups) {
      result.push({
        section: "repository" /* Repository */,
        label: label3,
        sessions
      });
    }
    if (otherSessions.length > 0) {
      result.push({
        section: "repository" /* Repository */,
        label: AgentSessionSectionLabels["repository" /* Repository */],
        sessions: otherSessions
      });
    }
    if (archivedSessions.length > 0) {
      result.push({
        section: "archived" /* Archived */,
        label: AgentSessionSectionLabels["archived" /* Archived */],
        sessions: archivedSessions
      });
    }
    return result;
  }
};

function getRepositoryName(session) {
  const metadata = session.metadata;
  if (metadata) {
    const remoteAgentHost = metadata.remoteAgentHost;
    if (remoteAgentHost) {
      const workingDir = metadata.workingDirectoryPath;
      if (workingDir) {
        const folderName = extractRepoNameFromPath(workingDir);
        if (folderName) {
          return `${folderName} [${remoteAgentHost}]`;
        }
      }
      return remoteAgentHost;
    }
    const owner = metadata.owner;
    const name = metadata.name;
    if (owner && name) {
      return name;
    }
    const nwo = metadata.repositoryNwo;
    if (nwo && nwo.includes("/")) {
      return nwo.split("/").pop();
    }
    const repository = metadata.repository;
    if (repository) {
      const repoName = parseRepositoryName(repository);
      if (repoName) {
        return repoName;
      }
    }
    const repositoryUrl = metadata.repositoryUrl;
    if (repositoryUrl) {
      const repoName = parseRepositoryName(repositoryUrl);
      if (repoName) {
        return repoName;
      }
    }
    const repositoryPath = metadata.repositoryPath;
    if (repositoryPath) {
      const repoName = extractRepoNameFromPath(repositoryPath);
      if (repoName) {
        return repoName;
      }
    }
    const worktreePath = metadata.worktreePath;
    if (worktreePath) {
      const repoName = extractRepoNameFromPath(worktreePath);
      if (repoName) {
        return repoName;
      }
    }
    const workingDirectoryPath = metadata.workingDirectoryPath;
    if (workingDirectoryPath) {
      const repoName = extractRepoNameFromPath(workingDirectoryPath);
      if (repoName) {
        return repoName;
      }
    }
  }
  const badge = session.badge;
  if (badge) {
    const raw = typeof badge === "string" ? badge : badge.value;
    const badgeMatch = raw.match(/\$\((?:repo|folder|worktree)\)\s*(.+)/);
    if (badgeMatch) {
      return badgeMatch[1].trim();
    }
  }
  return void 0;
}

function parseRepositoryName(value2) {
  if (value2.includes("/") && !value2.includes("://") && !value2.startsWith("git@")) {
    let repoSegment = value2.split("/").filter(Boolean).pop();
    if (repoSegment?.endsWith(".git")) {
      repoSegment = repoSegment.slice(0, -4);
    }
    return repoSegment || void 0;
  }
  try {
    const url = new URL(value2);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length >= 2) {
      let repoSegment = parts[1];
      if (repoSegment.endsWith(".git")) {
        repoSegment = repoSegment.slice(0, -4);
      }
      return repoSegment || void 0;
    }
  } catch {
  }
  if (value2.startsWith("git@")) {
    const colonIndex = value2.indexOf(":");
    if (colonIndex !== -1 && colonIndex < value2.length - 1) {
      const pathPart = value2.substring(colonIndex + 1);
      let repoSegment = pathPart.split("/").filter(Boolean).pop();
      if (repoSegment?.endsWith(".git")) {
        repoSegment = repoSegment.slice(0, -4);
      }
      return repoSegment || void 0;
    }
  }
  return void 0;
}

function extractRepoNameFromPath(dirPath) {
  const segments = dirPath.split(/[/\\]/).filter(Boolean);
  if (segments.length < 2) {
    return segments[0];
  }
  const parent = segments[segments.length - 2];
  if (parent.endsWith(".worktrees")) {
    return parent.slice(0, -".worktrees".length) || void 0;
  }
  return segments[segments.length - 1];
}

var AgentSessionSectionLabels = {
  ["pinned" /* Pinned */]: localize(9164, null),
  ["today" /* Today */]: localize(9168, null),
  ["yesterday" /* Yesterday */]: localize(9170, null),
  ["week" /* Week */]: localize(9169, null),
  ["older" /* Older */]: localize(9163, null),
  ["archived" /* Archived */]: localize(9159, null),
  ["more" /* More */]: localize(9161, null),
  ["repository" /* Repository */]: localize(9162, null)
};

var DAY_THRESHOLD = 24 * 60 * 60 * 1e3;

var WEEK_THRESHOLD = 7 * DAY_THRESHOLD;

function groupAgentSessionsByDate(sessions, sortBy) {
  const now = Date.now();
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const startOfYesterday = startOfToday - DAY_THRESHOLD;
  const weekThreshold = now - WEEK_THRESHOLD;
  const pinnedSessions = [];
  const todaySessions = [];
  const yesterdaySessions = [];
  const weekSessions = [];
  const olderSessions = [];
  const archivedSessions = [];
  for (const session of sessions) {
    if (session.isArchived()) {
      archivedSessions.push(session);
    } else if (session.isPinned()) {
      pinnedSessions.push(session);
    } else {
      const sessionTime = sortBy === "updated" /* Updated */ ? session.timing.lastRequestEnded ?? session.timing.created : session.timing.created;
      if (sessionTime >= startOfToday) {
        todaySessions.push(session);
      } else if (sessionTime >= startOfYesterday) {
        yesterdaySessions.push(session);
      } else if (sessionTime >= weekThreshold) {
        weekSessions.push(session);
      } else {
        olderSessions.push(session);
      }
    }
  }
  return /* @__PURE__ */ new Map([
    ["pinned" /* Pinned */, { section: "pinned" /* Pinned */, label: AgentSessionSectionLabels["pinned" /* Pinned */], sessions: pinnedSessions }],
    ["today" /* Today */, { section: "today" /* Today */, label: AgentSessionSectionLabels["today" /* Today */], sessions: todaySessions }],
    ["yesterday" /* Yesterday */, { section: "yesterday" /* Yesterday */, label: AgentSessionSectionLabels["yesterday" /* Yesterday */], sessions: yesterdaySessions }],
    ["week" /* Week */, { section: "week" /* Week */, label: AgentSessionSectionLabels["week" /* Week */], sessions: weekSessions }],
    ["older" /* Older */, { section: "older" /* Older */, label: AgentSessionSectionLabels["older" /* Older */], sessions: olderSessions }],
    ["archived" /* Archived */, { section: "archived" /* Archived */, label: AgentSessionSectionLabels["archived" /* Archived */], sessions: archivedSessions }]
  ]);
}

function sessionDateFromNow(sessionTime, appendAgoLabel) {
  const now = Date.now();
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const startOfYesterday = startOfToday - DAY_THRESHOLD;
  const startOfTwoDaysAgo = startOfYesterday - DAY_THRESHOLD;
  if (sessionTime < startOfToday && sessionTime >= startOfYesterday) {
    return appendAgoLabel ? localize(9183, null) : localize(9182, null);
  }
  if (sessionTime < startOfYesterday && sessionTime >= startOfTwoDaysAgo) {
    return appendAgoLabel ? localize(9181, null) : localize(9180, null);
  }
  return fromNow(sessionTime, appendAgoLabel);
}

var AgentSessionsIdentityProvider = class {
  getId(element) {
    if (isAgentSessionSection(element)) {
      return `section-${element.section}-${element.label}`;
    }
    if (isAgentSessionShowMore(element)) {
      return `show-more-${element.sectionLabel}`;
    }
    if (isAgentSessionShowLess(element)) {
      return `show-less-${element.sectionLabel}`;
    }
    if (isAgentSession(element)) {
      return element.resource.toString();
    }
    return "agent-sessions-id";
  }
  getGroupId(element) {
    if (isAgentSessionSection(element) || isAgentSessionsModel(element)) {
      return NotSelectableGroupId;
    }
    return 1;
  }
};

var AgentSessionsCompressionDelegate = class {
  isIncompressible(element) {
    return true;
  }
};


function ocGetSessionUpdatedMs(session) {
  const t = session?.timing;
  if (!t) return 0;
  return Math.max(t.updated ?? 0, t.lastRequestEnded ?? 0, t.lastRequestStarted ?? 0, t.created ?? 0);
}

function ocFormatActualSessionTime(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) {
    return { text: "", full: "" };
  }
  const d = new Date(ms);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const full = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const text = d.getFullYear() === now.getFullYear()
    ? `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
    : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return { text, full };
}

var AgentSessionsSorter = class {
  constructor(getSortBy) {
    this.getSortBy = getSortBy ?? (() => "updated" /* Updated */);
  }
  compare(sessionA, sessionB, prioritizeActiveSessions = false) {
    if (prioritizeActiveSessions) {
      const aNeedsInput = sessionA.status === 3 /* NeedsInput */;
      const bNeedsInput = sessionB.status === 3 /* NeedsInput */;
      if (aNeedsInput && !bNeedsInput) {
        return -1;
      }
      if (!aNeedsInput && bNeedsInput) {
        return 1;
      }
    }
    const aArchived = sessionA.isArchived();
    const bArchived = sessionB.isArchived();
    if (!aArchived && bArchived) {
      return -1;
    }
    if (aArchived && !bArchived) {
      return 1;
    }
    const aPinned = !aArchived && sessionA.isPinned();
    const bPinned = !bArchived && sessionB.isPinned();
    if (aPinned && !bPinned) {
      return -1;
    }
    if (!aPinned && bPinned) {
      return 1;
    }
    const sortBy = this.getSortBy();
    const timeA = sortBy === "created" /* Created */ ? sessionA.timing.created : ocGetSessionUpdatedMs(sessionA);
    const timeB = sortBy === "created" /* Created */ ? sessionB.timing.created : ocGetSessionUpdatedMs(sessionB);
    return timeB - timeA;
  }
};

var AgentSessionsKeyboardNavigationLabelProvider = class {
  getKeyboardNavigationLabel(element) {
    if (isAgentSessionSection(element)) {
      return element.label;
    }
    if (isAgentSessionShowMore(element)) {
      return element.sectionLabel;
    }
    if (isAgentSessionShowLess(element)) {
      return element.sectionLabel;
    }
    return element.label;
  }
  getCompressedNodeKeyboardNavigationLabel(elements) {
    return void 0;
  }
};

var AgentSessionsDragAndDrop = class extends Disposable {
  constructor(instantiationService) {
    super();
    this.instantiationService = instantiationService;
  }
  onDragStart(data, originalEvent) {
    const elements = data.getData().filter((e) => isAgentSession(e));
    const uris = coalesce(elements.map((e) => e.resource));
    this.instantiationService.invokeFunction((accessor) => fillEditorsDragData(accessor, uris, originalEvent));
  }
  getDragURI(element) {
    if (isAgentSessionSection(element) || isAgentSessionShowMore(element) || isAgentSessionShowLess(element)) {
      return null;
    }
    return element.resource.toString();
  }
  getDragLabel(elements, originalEvent) {
    const sessions = elements.filter((e) => isAgentSession(e));
    if (sessions.length === 1) {
      return sessions[0].label;
    }
    return localize(9160, null, sessions.length);
  }
  onDragOver(data, targetElement, targetIndex, targetSector, originalEvent) {
    return false;
  }
  drop(data, targetElement, targetIndex, targetSector, originalEvent) {
  }
};

AgentSessionsDragAndDrop = __decorateClass([
  __decorateParam(0, IInstantiationService)
], AgentSessionsDragAndDrop);
export { getAgentSessionStatusIcon, toStatusLabel, getRepositoryName, parseRepositoryName, extractRepoNameFromPath, groupAgentSessionsByDate, sessionDateFromNow, AgentSessionStatusIcon, AgentSessionRenderer, AgentSessionSectionRenderer, AgentSessionShowMoreRenderer, AgentSessionShowLessRenderer, AgentSessionsListDelegate, AgentSessionsAccessibilityProvider, AgentSessionsDataSource, AgentSessionSectionLabels, DAY_THRESHOLD, WEEK_THRESHOLD, AgentSessionsIdentityProvider, AgentSessionsCompressionDelegate, AgentSessionsSorter, AgentSessionsKeyboardNavigationLabelProvider, AgentSessionsDragAndDrop };

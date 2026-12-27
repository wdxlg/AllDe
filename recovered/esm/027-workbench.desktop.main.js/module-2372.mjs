import { recordedTurnStats } from "./module-1188.mjs";
import { isMessageQuote, renderSentQuotes, bindReplyQuotes } from './chat-message-quotes.mjs';
// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatListRenderer.ts
import { styleHoverTask } from "./allde-round-preview.mjs";
import { renderAllDeAiPeerRequestBadge, isAiPeerInternalVariable } from "./allde-workbench-bridge.mjs";
import { $, DisposableResizeObserver, EventType, WindowIntervalTimer, addDisposableListener, addStandardDisposableListener, append, clearNode, findParentWithClass, getActiveElement, getWindow, hide, isAncestorOfActiveElement, isHTMLElement, reset, scheduleAtNextAnimationFrame, show } from "./module-0075.mjs";
import { MarkdownString, escapeMarkdownSyntaxTokens } from "./module-0462.mjs";
import { URI } from "./module-0032.mjs";
import { basename2, isEqual2 } from "./module-0034.mjs";
import { localize } from "./module-0001.mjs";
import { formatChatRequestTimestamp, formatChatResponseDetails, formatChatResponseElapsedTime, formatChatResponseFooterTiming, formatRealDuration, formatDshTurnDuration, formatDshStatsDuration, formatDshLiveDuration } from "./module-2211.mjs";
import { clamp, formatTokenCount } from "./module-0040.mjs";
import { isChatTurnStatusPillsEnabled } from "./module-2265.mjs";
import { IChatService, IChatToolInvocation, isChatFollowup } from "./module-0972.mjs";
import { getChatSessionType } from "./module-0961.mjs";
import { AgentSessionProviders } from "./module-0982.mjs";
import { parseRemoteAgentHostSessionTypeAuthority } from "./module-0958.mjs";
import { IChatSessionsService, SessionType, isAgentHostTarget, localChatSessionType } from "./module-0960.mjs";
import { IStorageService } from "./module-0512.mjs";
import { IAgentSessionsService } from "./module-1464.mjs";
import { CancellationToken } from "./module-0025.mjs";
import { Disposable, DisposableMap, DisposableStore, MutableDisposable, dispose, toDisposable } from "./module-0012.mjs";
import { ResourceMap } from "./module-0008.mjs";
import { Emitter, Event2 } from "./module-0017.mjs";
import { observableValue } from "./module-0048.mjs";
import { ChatContentMarkdownRenderer } from "./module-2144.mjs";
import { ChatMarkdownDecorationsRenderer } from "./module-2275.mjs";
import { DiffEditorPool, EditorPool } from "./module-2301.mjs";
import { ChatTreeContentPart, TreePool } from "./module-2368.mjs";
import { ChatUsedReferencesListContentPart, CollapsibleListPool } from "./module-2154.mjs";
import { InlineTextModelCollection } from "./module-2302.mjs";
import { ChatCodeBlockContentProvider } from "./module-2278.mjs";
import { Iterable } from "./module-0011.mjs";
import { getStickyScrollTargetItem, isPendingDividerVM, isRequestVM, isResponseVM } from "./module-0978.mjs";
import { ServiceCollection } from "./module-0440.mjs";
import { IContextKeyService } from "./module-0089.mjs";
import { MenuWorkbenchToolBar } from "./module-0519.mjs";
import { MenuId, MenuItemAction } from "./module-0092.mjs";
import { RestoreCheckpointActionId, StartOverActionId } from "./module-2056.mjs";
import { ChatRestoreCheckpointActionViewItem } from "./module-2249.mjs";
import { ForkConversationActionId } from "./module-2212.mjs";
import { ChatForkActionViewItem } from "./module-2248.mjs";
import { CodiconActionViewItem } from "./module-1924.mjs";
import { MarkHelpfulActionId } from "./module-2213.mjs";
import { MenuEntryActionViewItem, createActionViewItem } from "./module-0516.mjs";
import { ChatModelFeedbackSurveyWidget } from "./module-2219.mjs";
import { focusChatModelFeedbackSurveyAction } from "./module-2218.mjs";
import { ChatAgentHover, getChatAgentHoverOptions } from "./module-2251.mjs";
import { getDefaultHoverDelegate } from "./module-0448.mjs";
import { StandardKeyboardEvent } from "./module-0022.mjs";
import { AgentHostSnapshotController } from "./module-2247.mjs";
import { coalesce, distinct } from "./module-0007.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { checkModeOption } from "./module-1188.mjs";
import { autorun } from "./module-0052.mjs";
import { chatSubcommandLeader } from "./module-0987.mjs";
import { renderFormattedText } from "./module-0597.mjs";
import { Codicon } from "./module-0085.mjs";
import { FileAccess, Schemas } from "./module-0033.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { getCompactCodicon } from "./module-2040.mjs";
import { isDark } from "./module-0247.mjs";
import { annotateSpecialMarkdownContent, extractSubAgentInvocationIdFromText, hasCodeblockUriTag, hasEditCodeblockUriTag } from "./module-2210.mjs";
import { canceledName } from "./module-0004.mjs";
import { isAskQuestionsToolInvocation, isMcpToolInvocation } from "./module-2285.mjs";
import { ChatThinkingContentPart, getEffectiveThinkingDisplayMode } from "./module-2288.mjs";
import { ChatProgressContentPart, ChatWorkingProgressContentPart } from "./module-2289.mjs";
import { getExplicitFileOrImageAttachmentSummary, isExplicitFileOrImageVariableEntry, isPasteVariableEntry } from "./module-0979.mjs";
import { ChatRequestOriginPart } from "./module-2318.mjs";
import { ChatAgentCommandContentPart } from "./module-2252.mjs";
import { parseAgentMergePrompt } from "./module-2206.mjs";
import { ChatAgentMergeContentPart } from "./module-2207.mjs";
import { ChatSystemNotificationContentPart } from "./module-2320.mjs";
import { ChatMarkdownContentPart, codeblockHasClosingBackticks } from "./module-2298.mjs";
import { ChatCollapsibleContentPart } from "./module-2143.mjs";
import { getNWords } from "./module-0977.mjs";
import { isCreateChatTool, isCreateSessionTool, isSendMessageTool } from "./module-2029.mjs";
import { ChatSubagentContentPart } from "./module-2367.mjs";
import { CHAT_OPEN_AGENT_HOST_CHAT_COMMAND_ID } from "./module-0964.mjs";
import { ChatToolInvocationPart3 } from "./module-2366.mjs";
import { ChatCommandButtonContentPart } from "./module-2268.mjs";
import { ChatErrorContentPart } from "./module-2308.mjs";
import { ChatMcpAuthenticationContentPart } from "./module-2311.mjs";
import { ChatMcpServersStartingContentPart } from "./module-2312.mjs";
import { ChatWorkspaceEditContentPart } from "./module-2369.mjs";
import { ChatAutoModeResolutionContentPart } from "./module-2256.mjs";
import { alert } from "./module-0076.mjs";
import { toErrorMessage } from "./module-0094.mjs";
import { ChatQuotaExceededPart } from "./module-2316.mjs";
import { ChatAnonymousRateLimitedPart } from "./module-2253.mjs";
import { ChatErrorConfirmationContentPart } from "./module-2309.mjs";
import { ChatMultiDiffContentPart } from "./module-2314.mjs";
import { ChatCodeCitationContentPart } from "./module-2267.mjs";
import { ChatExtensionsContentPart } from "./module-2284.mjs";
import { ChatHookContentPart } from "./module-2371.mjs";
import { ChatPullRequestContentPart } from "./module-2315.mjs";
import { ChatTaskContentPart } from "./module-2319.mjs";
import { ChatConfirmationContentPart } from "./module-2300.mjs";
import { ChatElicitationContentPart } from "./module-2307.mjs";
import { ChatQuestionCarouselData } from "./module-1192.mjs";
import { ChatQuestionCarouselPart } from "./module-2147.mjs";
import { AccessibilitySignal, IAccessibilitySignalService } from "./module-0445.mjs";
import { ChatPlanReviewData } from "./module-1191.mjs";
import { ChatPlanReviewPart } from "./module-2145.mjs";
import { ChatCheckpointFileChangesSummaryContentPart, ChatOcArtifactsContentPart, ocCollectTurnEdits, ocCollectTurnArtifacts, ocCollectTurnRelatedFiles, ocCollectTurnWebSources } from "./module-2259.mjs";
import { ChatTurnPillsContentPart } from "./module-2266.mjs";
import { ChatAttachmentsContentPart } from "./module-2034.mjs";
import { ChatTextEditContentPart } from "./module-2321.mjs";
import { ChatExternalEditContentPart } from "./module-2370.mjs";
import { ChatMcpServersInteractionContentPart } from "./module-2310.mjs";
import { ChatDisabledClaudeHooksContentPart } from "./module-2313.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ILogService } from "./module-0095.mjs";
import { IThemeService } from "./module-0287.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IHoverService } from "./module-0520.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { IChatEntitlementService } from "./module-0953.mjs";
import { IChatBranchService } from "./module-2015.mjs";
import { IAccessibilityService } from "./module-0104.mjs";
import { IWorkbenchEnvironmentService } from "./module-0935.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { CachedListVirtualDelegate } from "./module-0454.mjs";


// src/vs/workbench/contrib/chat/browser/widget/chatListRenderer.ts
var $55 = $;

var COPILOT_USERNAME = "GitHub Copilot";

var WORKING_CAUGHT_UP_DEBOUNCE_MS = 750;

var DEFAULT_CHAT_ITEM_HORIZONTAL_PADDING = 40;

function escapeMarkdownLinkLabel2(label3) {
  return label3.replace(/\\/g, "\\\\").replace(/\]/g, "\\]");
}

function buildPlanReviewProgressContent(review, message) {
  const renderedAsUsed = !!review.isUsed;
  const data = renderedAsUsed && !review.data?.rejected ? review.data : void 0;
  const overall = data?.feedbackOverall?.trim();
  const inlineMd = data?.feedbackInlineMarkdown?.trim();
  const feedbackMarkdown = [overall, inlineMd].filter((value2) => !!value2).join("\n\n") || data?.feedback?.trim();
  const content2 = new MarkdownString(void 0, { supportThemeIcons: true });
  content2.appendText(message);
  if (feedbackMarkdown) {
    content2.appendMarkdown("\n\n");
    content2.appendMarkdown(feedbackMarkdown);
  }
  if (renderedAsUsed) {
    const reviewContent = review.content.trim();
    const planUri = review.planUri ? URI.revive(review.planUri) : void 0;
    if (reviewContent || planUri) {
      content2.appendMarkdown("\n\n");
      if (reviewContent) {
        content2.appendMarkdown(reviewContent);
      }
      if (planUri) {
        if (reviewContent) {
          content2.appendMarkdown("\n\n");
        }
        const planFileName = basename2(planUri);
        const label3 = planFileName ? localize(12367, null, planFileName) : localize(12366, null);
        const planWidgetUri = planUri.with({ query: planUri.query ? `${planUri.query}&vscodeLinkType=file` : "vscodeLinkType=file" });
        content2.appendMarkdown(`[${escapeMarkdownLinkLabel2(label3)}](${planWidgetUri.toString(true)})`);
      }
    }
  }
  return content2;
}

function shouldScheduleInitialHeightChange(normalizedHeight, allocatedHeight) {
  return typeof allocatedHeight !== "number" || normalizedHeight > allocatedHeight;
}


var OC_JSON_AUTO_TITLE_STORAGE_KEY = "allde.chat.jsonAutoTitleState.v1";
var OC_JSON_AUTO_TITLE_MEM = /* @__PURE__ */ new Map();

function ocReadJsonAutoTitleMap(storageService) {
  try {
    const raw = storageService?.get?.(OC_JSON_AUTO_TITLE_STORAGE_KEY, 0 /* PROFILE */);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    }
  } catch {
  }
  return {};
}

function ocGetJsonAutoTitleEntry(storageService, stateKey) {
  if (OC_JSON_AUTO_TITLE_MEM.has(stateKey)) {
    return OC_JSON_AUTO_TITLE_MEM.get(stateKey);
  }
  const map = ocReadJsonAutoTitleMap(storageService);
  return map[stateKey];
}

function ocSetJsonAutoTitleEntry(storageService, stateKey, value) {
  OC_JSON_AUTO_TITLE_MEM.set(stateKey, value);
  try {
    const map = ocReadJsonAutoTitleMap(storageService);
    map[stateKey] = { ...value, at: Date.now() };
    const keys = Object.keys(map);
    if (keys.length > 400) {
      keys.sort((a, b) => (map[a]?.at || 0) - (map[b]?.at || 0));
      for (let i = 0; i < keys.length - 400; i++) {
        delete map[keys[i]];
      }
    }
    storageService?.store?.(OC_JSON_AUTO_TITLE_STORAGE_KEY, JSON.stringify(map), 0 /* PROFILE */, 0 /* USER */);
  } catch {
  }
}

function ocCanonicalDrawModelName(raw) {
  const s = String(raw || "").trim();
  if (!s || s.toLowerCase() === "null") return s;
  const atCut = s.split("@")[0].trim();
  const effortMatch = atCut.match(/^(.*?)\s*\((none|minimal|low|medium|high|xhigh|max|thinking)\)$/i);
  const effortSuffix = effortMatch ? ` (${({ none: "None", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "xHigh", max: "Max", thinking: "Thinking" })[effortMatch[2].toLowerCase()] || effortMatch[2]})` : "";
  const base = (effortMatch ? effortMatch[1] : atCut).trim();
  let id = base.replace(/[\s_]+/g, "-").toLowerCase()
    .replace(/^claude-haiku-4-5-20251001$/, "claude-haiku-4.5")
    .replace(/^(claude-(?:haiku|sonnet|opus|fable)-)(\d+)-(\d+)$/, "$1$2.$3");
  const brands = { gpt: "GPT", claude: "Claude", gemini: "Gemini", grok: "Grok", glm: "GLM", kimi: "Kimi", deepseek: "DeepSeek", minimax: "MiniMax", mimo: "MiMo", step: "Step", seed: "Seed", muse: "Muse", mistral: "Mistral", inkling: "Inkling", solar: "Solar", gemma: "Gemma", llama: "Llama", ernie: "ERNIE", hy3: "HY3", hy4: "HY4" };
  let formatted;
  if (id.startsWith("qwen")) {
    formatted = id.replace(/^qwen/, "Qwen").replace(/-/g, " ").replace(/\b(max|flash|omni|plus|pro|next|coder|preview|instruct|thinking|vl)\b/gi, (w) => w.toLowerCase() === "vl" ? "VL" : w[0].toUpperCase() + w.slice(1).toLowerCase());
  } else if (id.startsWith("hy4-")) {
    formatted = "HY4 " + id.slice(4).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  } else {
    const parts = id.split("-").filter(Boolean);
    const brand = brands[parts[0]];
    if (!brand) formatted = base;
    else if (parts.length === 1) formatted = brand;
    else {
      const words = parts.slice(1).map((p) => /^(?:\d|[kvm]\d)/i.test(p) ? p.replace(/^[kvm]/i, (c) => c.toUpperCase()) : p[0].toUpperCase() + p.slice(1));
      formatted = brand + (brand === "GPT" ? "-" : " ") + words.join(" ");
    }
  }
  return formatted + effortSuffix;
}

function ocExtractDutySeatFromChat(sessionResource, chatService) {
  try {
    const model = chatService?.getSession?.(sessionResource);
    const pickSeat = (v) => {
      const s = String(v || "").trim();
      const idx = s.toLowerCase().indexOf("oc-duty:");
      return idx >= 0 ? s.slice(idx + 8).trim() : "";
    };
    const sel = model?.inputModel?.state?.get?.()?.selectedModel;
    for (const c of [sel?.identifier, sel?.metadata?.id, sel?.metadata?.name]) {
      const hit = pickSeat(c);
      if (hit) return hit;
    }
    const reqs = typeof model?.getRequests === "function" ? model.getRequests() : [];
    for (let i = reqs.length - 1; i >= 0; i--) {
      const r = reqs[i];
      for (const c of [r?.modelId, r?.modelMetadata?.id, r?.modelMetadata?.identifier, r?.modelMetadata?.name]) {
        const hit = pickSeat(c);
        if (hit) return hit;
      }
    }
  } catch {}
  return "";
}

function ocExtractMathematicianJsonReply(element) {
  if (!element || !element.isComplete || element.isCanceled) {
    return void 0;
  }
  const parts = element.response?.value;
  if (!Array.isArray(parts) || parts.length === 0) {
    return void 0;
  }
  const startIdx = getFinalResponseStartIndex(parts);
  if (startIdx === void 0) {
    return void 0;
  }
  let combined = "";
  for (let i = startIdx; i < parts.length; i++) {
    const p = parts[i];
    if (p.kind === "markdownContent") {
      combined += p.content?.value ?? "";
    }
  }
  let text = combined.trim();
  if (!text || text.length > 2400) {
    return void 0;
  }
  const fenceMatch = text.match(/^```(?:[a-zA-Z0-9_-]+)?\s*([\s\S]*?)\s*```$/);
  if (fenceMatch) {
    text = fenceMatch[1].trim();
  }
  if (!text.startsWith("{") || !text.endsWith("}") || !text.includes("\u6982\u7387") || !text.includes("\u6570\u5B66\u5BB6")) {
    return void 0;
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    return void 0;
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return void 0;
  }
  const keys = Object.keys(obj);
  if (keys.length !== 2 || !Object.prototype.hasOwnProperty.call(obj, "\u6982\u7387") || !Object.prototype.hasOwnProperty.call(obj, "\u6570\u5B66\u5BB6")) {
    return void 0;
  }
  const prob = obj["\u6982\u7387"];
  const mathVal = obj["\u6570\u5B66\u5BB6"];
  const validProb = prob === null || (typeof prob === "number" && Number.isFinite(prob)) || (typeof prob === "string" && prob.trim() !== "" && Number.isFinite(Number(prob)));
  const validMath = mathVal === null || typeof mathVal === "string";
  if (!validProb || !validMath) {
    return void 0;
  }
  const baseName = mathVal === null ? "null" : (ocCanonicalDrawModelName(mathVal.trim()) || "null");
  return { baseName, rawMath: mathVal, rawProb: prob };
}

async function ocResolveUniqueMathematicianTitle(baseName, sessionResource, chatService, agentSessionsService) {
  const existing = /* @__PURE__ */ new Set();
  const selfStr = sessionResource?.toString?.() ?? "";
  try {
    const live = await chatService.getLiveSessionItems();
    for (const item of live || []) {
      if (item?.sessionResource?.toString?.() === selfStr) continue;
      const t = String(item?.title ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {
  }
  try {
    const hist = await chatService.getHistorySessionItems();
    for (const item of hist || []) {
      if (item?.sessionResource?.toString?.() === selfStr) continue;
      const t = String(item?.title ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {
  }
  try {
    const sessions = agentSessionsService?.model?.sessions;
    if (Array.isArray(sessions)) {
      for (const s of sessions) {
        if (s?.resource?.toString?.() === selfStr) continue;
        const t = String(s?.label ?? "").trim();
        if (t) existing.add(t);
      }
    }
  } catch {
  }
  if (!existing.has(baseName)) {
    return baseName;
  }
  for (let n = 1; n < 1e5; n++) {
    const candidate = `${baseName}${n}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `${baseName}${Date.now()}`;
}

var ChatOcJsonRenameContentPart = class extends Disposable {
  constructor(content2, instantiationService, chatService, onDidChangeHeight) {
    super();
    this.content = content2;
    this.instantiationService = instantiationService;
    this.chatService = chatService;
    this._onDidChangeHeight = onDidChangeHeight;
    this.domNode = $(".oc-json-rename-card");
    this._render();
  }
  hasSameContent(other) {
    return other.kind === "ocJsonRename" && other.stateKey === this.content.stateKey && other.baseName === this.content.baseName;
  }
  _getServices() {
    let storageService, chatSessionsService, agentSessionsService, commandService;
    try {
      this.instantiationService.invokeFunction((accessor) => {
        try { storageService = accessor.get(IStorageService); } catch {}
        try { chatSessionsService = accessor.get(IChatSessionsService); } catch {}
        try { agentSessionsService = accessor.get(IAgentSessionsService); } catch {}
        try { commandService = accessor.get(ICommandService); } catch {}
      });
    } catch {
    }
    return { storageService, chatSessionsService, agentSessionsService, commandService };
  }
  _render() {
    clearNode(this.domNode);
    const { storageService, chatSessionsService, agentSessionsService, commandService } = this._getServices();
    const saved = ocGetJsonAutoTitleEntry(storageService, this.content.stateKey);
    if (saved?.status === "dismissed") {
      this.domNode.classList.add("hidden");
      return;
    }
    this.domNode.classList.remove("hidden");
    if (saved?.status === "accepted") {
      this.domNode.classList.add("is-accepted");
      const iconEl = append(this.domNode, $("span.oc-json-rename-icon.codicon.codicon-check"));
      iconEl.setAttribute("aria-hidden", "true");
      const msgEl = append(this.domNode, $("span.oc-json-rename-text"));
      msgEl.textContent = `已将对话名设为「${saved.title || this.content.baseName}」`;
      return;
    }
    this.domNode.classList.remove("is-accepted");
    const iconEl = append(this.domNode, $("span.oc-json-rename-icon.codicon.codicon-tag"));
    iconEl.setAttribute("aria-hidden", "true");
    const msgEl = append(this.domNode, $("span.oc-json-rename-text"));
    msgEl.textContent = `检测到数学家映射结果，是否自动将对话名设为「${this.content.baseName}」？`;
    void ocResolveUniqueMathematicianTitle(this.content.baseName, this.content.sessionResource, this.chatService, agentSessionsService).then((previewTitle) => {
      if (!this.domNode.isConnected || this.domNode.classList.contains("is-accepted") || this.domNode.classList.contains("hidden")) {
        return;
      }
      if (previewTitle !== this.content.baseName) {
        msgEl.textContent = `检测到数学家映射结果，是否自动将对话名设为「${previewTitle}」（已自动去重）？`;
      }
    });
    const actionsEl = append(this.domNode, $(".oc-json-rename-actions"));
    const acceptBtn = append(actionsEl, $("button.oc-json-rename-btn.primary", { type: "button" }, "设为对话名"));
    const cancelBtn = append(actionsEl, $("button.oc-json-rename-btn.secondary", { type: "button" }, "忽略"));
    let busy = false;
    this._register(addDisposableListener(acceptBtn, EventType.CLICK, async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      if (busy) return;
      busy = true;
      acceptBtn.disabled = true;
      try {
        const finalTitle = await ocResolveUniqueMathematicianTitle(this.content.baseName, this.content.sessionResource, this.chatService, agentSessionsService);
        const sessionType = getChatSessionType(this.content.sessionResource);
        if (sessionType === localChatSessionType || this.chatService.getSession(this.content.sessionResource)) {
          await this.chatService.setChatSessionTitle(this.content.sessionResource, finalTitle);
        } else if (chatSessionsService?.renameChatSession) {
          await chatSessionsService.renameChatSession(this.content.sessionResource, finalTitle, CancellationToken.None);
        } else {
          await this.chatService.setChatSessionTitle(this.content.sessionResource, finalTitle);
        }
        try {
          await agentSessionsService?.model?.resolve?.(sessionType);
        } catch {
        }
        if (this.content.baseName && this.content.baseName.toLowerCase() !== "null") {
          try {
            const seatName = ocExtractDutySeatFromChat(this.content.sessionResource, this.chatService);
            await commandService?.executeCommand("allde.duty.setSeatModel", {
              seatName,
              sessionResource: this.content.sessionResource?.toString?.() ?? "",
              model: this.content.baseName,
              title: finalTitle
            });
          } catch {}
        }
        ocSetJsonAutoTitleEntry(storageService, this.content.stateKey, { status: "accepted", title: finalTitle });
        this._render();
        this._onDidChangeHeight?.();
      } catch {
        busy = false;
        acceptBtn.disabled = false;
      }
    }));
    this._register(addDisposableListener(cancelBtn, EventType.CLICK, (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      ocSetJsonAutoTitleEntry(storageService, this.content.stateKey, { status: "dismissed" });
      this._render();
      this._onDidChangeHeight?.();
    }));
  }
};

function getFinalResponseStartIndex(content2) {
  let index2 = content2.length - 1;
  while (index2 >= 0) {
    const part = content2[index2];
    if (part.kind === "markdownContent" && part.content.value.length) {
      break;
    }
    index2--;
  }
  if (index2 < 0) {
    return void 0;
  }
  while (index2 > 0 && content2[index2 - 1].kind === "markdownContent") {
    index2--;
  }
  return index2;
}

function isResponseOutcomeTool(part) {
  return (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && (part.toolSpecificData?.kind === "sessionCreated" || part.toolSpecificData?.kind === "generatedImage");
}

function getFinalResponseStartIndexAfterMovingResponseOutcomeTools(content2) {
  const finalResponseStartIndex = getFinalResponseStartIndex(content2);
  if (finalResponseStartIndex === void 0) {
    return void 0;
  }
  let movedToolCount = 0;
  for (let index2 = 0; index2 < finalResponseStartIndex; index2++) {
    if (isResponseOutcomeTool(content2[index2])) {
      movedToolCount++;
    }
  }
  return finalResponseStartIndex - movedToolCount;
}

function isFinalResponseRendered(content2, finalResponseStartIndex) {
  return finalResponseStartIndex !== void 0 && content2[finalResponseStartIndex]?.kind === "markdownContent";
}

function moveResponseOutcomeToolsAfterFinalResponse(content2) {
  const outcomeTools = content2.filter(isResponseOutcomeTool);
  if (outcomeTools.length === 0) {
    return [...content2];
  }
  const finalResponseStartIndex = getFinalResponseStartIndexAfterMovingResponseOutcomeTools(content2);
  if (finalResponseStartIndex === void 0) {
    return [...content2];
  }
  const reordered = content2.filter((part) => !isResponseOutcomeTool(part));
  let insertionIndex = finalResponseStartIndex;
  while (reordered[insertionIndex]?.kind === "markdownContent") {
    insertionIndex++;
  }
  reordered.splice(insertionIndex, 0, ...outcomeTools);
  return reordered;
}

var ocResponseDisclosureOpenState = /* @__PURE__ */ new Map();

function rememberOcDisclosureOpen(key, open) {
  if (!key) return;
  ocResponseDisclosureOpenState.delete(key);
  ocResponseDisclosureOpenState.set(key, Boolean(open));
  if (ocResponseDisclosureOpenState.size > 500) {
    const first = ocResponseDisclosureOpenState.keys().next().value;
    if (first !== void 0) ocResponseDisclosureOpenState.delete(first);
  }
}

// 看不见的非 step 节点（空占位、已隐藏的部件）不应把相邻 step 分成多组
// allde-scroll-longtask-20261217：结果按节点存 WeakMap，一次折叠计算（updateCompletedResponseDisclosure）内只算一次；
//   以前同一节点在一次计算里最多算 3 次，且夹在移动节点 / 改 class 之间，每次 getComputedStyle 都强制重算样式。
//   先判断有没有内容（文本用 TreeWalker 找到第一个非空白字符即停，不拼整棵子树的 textContent），没内容直接算不可见，
//   只有有内容的节点才读计算样式；判定结果与以前相同。
var ocInvisibleChronoCache = /* @__PURE__ */ new WeakMap();
var ocInvisibleChronoGen = 0;
function ocHasNonBlankText(node) {
  const doc = node.ownerDocument;
  if (!doc?.createTreeWalker) return Boolean(String(node.textContent || "").trim());
  const w = doc.createTreeWalker(node, 4 /* SHOW_TEXT */);
  for (let t = w.nextNode(); t; t = w.nextNode()) if (/\S/.test(t.data)) return true;
  return false;
}
function ocIsInvisibleChronoNodeNow(node) {
  try {
    if (!node) return true;
    if (node.nodeType === 3) return !String(node.textContent || "").trim();
    if (node.nodeType !== 1) return true;
    if (node.hidden) return true;
    const hasContent = ocHasNonBlankText(node) || !!node.querySelector("img,video,audio,canvas,svg,iframe,input,textarea,button,select,.codicon");
    if (!hasContent) return true;
    const win = node.ownerDocument?.defaultView;
    const cs = win?.getComputedStyle ? win.getComputedStyle(node) : void 0;
    if (cs && (cs.display === "none" || cs.visibility === "hidden")) return true;
    return false;
  } catch { return false; }
}
function ocIsInvisibleChronoNode(node) {
  if (!node || typeof node !== "object") return ocIsInvisibleChronoNodeNow(node);
  const hit = ocInvisibleChronoCache.get(node);
  if (hit && hit.g === ocInvisibleChronoGen) return hit.v;
  const v = ocIsInvisibleChronoNodeNow(node);
  ocInvisibleChronoCache.set(node, { g: ocInvisibleChronoGen, v });
  return v;
}

// allde-visibility-cache-20261217：已完成回复的折叠可见性按内容部件缓存。
//   虚拟列表把行滚出视口后回收 DOM，滚回来时整条回复重建，折叠计算要再读一遍每个顶层节点的可见性；
//   第一次 getComputedStyle 会把刚插入的整行提前做一次完整样式计算（一轮滚动约 300ms，之后改 DOM 又要重算）。
//   现在对 element.isComplete 的回复，按 回复 id + 落在该节点里的部件（序号 / 类型 / id / 内容 hash）缓存判定结果，
//   重建时直接用缓存，不读计算样式；命中后在空闲时（样式已算好、读取很便宜）校验一次（同一键 30 秒内不重复），
//   结果真的变了才更新缓存并重算折叠。还在生成中的回复、对不上部件的节点仍走原来的实时判定。
var OC_VIS_PART_CACHE = /* @__PURE__ */ new Map();
var OC_VIS_PART_CACHE_MAX = 6000;
var OC_VIS_PART_CHECKED = /* @__PURE__ */ new Map();
var OC_VIS_PART_RECHECK_MS = 10 * 60e3;
function ocVisHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + "." + str.length;
}
function ocVisPartSig(part, idx) {
  if (!part || typeof part !== "object") return idx + ":?";
  const kind = String(part.kind || "");
  const id = String(part.toolCallId || part.subAgentInvocationId || part.id || "");
  const bits = [];
  try {
    for (const k of Object.keys(part)) {
      const v = part[k];
      if (v === null || v === void 0) continue;
      const t = typeof v;
      if (t === "string" || t === "number" || t === "boolean") bits.push(k + "=" + v);
      else if (t === "object" && typeof v.value === "string") bits.push(k + "~" + v.value);
      else if (t === "object" && Array.isArray(v)) bits.push(k + "#" + v.length);
    }
    if (kind === "markdownContent") bits.push(String(part.content?.value ?? ""));
  } catch { }
  return idx + ":" + kind + ":" + id + ":" + ocVisHash(bits.join("\u0001"));
}
// 只在真正空闲时校验（不设超时，滚动期间不插队），按剩余空闲时间分批，读不完的留到下一个空闲期。
function ocVisIdle(win, fn) {
  if (typeof win?.requestIdleCallback === "function") win.requestIdleCallback(fn);
  else setTimeout(() => fn(void 0), 200);
}
// 在读可见性之前调用：命中的节点直接写入本代缓存；返回 { keys, hits } 供读完后回填 / 空闲校验。
function ocVisPrimeFromPartCache(element, content2, templateData, allTopNodes, findRootInValue) {
  if (!element?.isComplete) return void 0;
  const rid = String(element.model?.id || element.id || "");
  if (!rid) return void 0;
  const sigByRoot = /* @__PURE__ */ new Map();
  for (let idx = 0; idx < content2.length; idx++) {
    const domNode = templateData.renderedParts?.[idx]?.domNode;
    if (!domNode) continue;
    const root = findRootInValue(domNode);
    if (!root) continue;
    let arr = sigByRoot.get(root);
    if (!arr) sigByRoot.set(root, arr = []);
    arr.push(ocVisPartSig(content2[idx], idx));
  }
  const keys = /* @__PURE__ */ new Map();
  const hits = [];
  for (let k = 0; k < allTopNodes.length; k++) {
    const node = allTopNodes[k];
    const arr = sigByRoot.get(node);
    let key;
    if (arr) key = rid + "|" + arr.join("|");
    else if (node.nodeType === 1) {
      // 对不上部件的节点（如重渲染后换了 DOM 的正文）：按 位置 + 标签 / 类名 / 子元素数 / 文本 hash 作键。
      const text = String(node.textContent || "");
      key = rid + "|u" + k + ":" + node.tagName + "." + String(node.className || "") + ":" + node.childElementCount + ":" + ocVisHash(text);
    } else continue;
    keys.set(node, key);
    const v = OC_VIS_PART_CACHE.get(key);
    if (v === void 0) continue;
    ocInvisibleChronoCache.set(node, { g: ocInvisibleChronoGen, v });
    hits.push([node, key, v]);
  }
  return { keys, hits };
}
function ocVisStorePartCache(primed) {
  if (!primed) return;
  for (const [node, key] of primed.keys) {
    const hit = ocInvisibleChronoCache.get(node);
    if (!hit || hit.g !== ocInvisibleChronoGen) continue;
    OC_VIS_PART_CACHE.delete(key);
    OC_VIS_PART_CACHE.set(key, hit.v);
  }
  while (OC_VIS_PART_CACHE.size > OC_VIS_PART_CACHE_MAX) OC_VIS_PART_CACHE.delete(OC_VIS_PART_CACHE.keys().next().value);
}
function ocVisRevalidateLater(primed, templateData, onChanged) {
  if (!primed?.hits.length) return;
  const now = Date.now();
  const todo = primed.hits.filter(([, key]) => !(now - (OC_VIS_PART_CHECKED.get(key) || 0) < OC_VIS_PART_RECHECK_MS));
  if (!todo.length) return;
  for (const [, key] of todo) OC_VIS_PART_CHECKED.set(key, now);
  if (OC_VIS_PART_CHECKED.size > OC_VIS_PART_CACHE_MAX) OC_VIS_PART_CHECKED.delete(OC_VIS_PART_CHECKED.keys().next().value);
  const win = templateData.value?.ownerDocument?.defaultView;
  let i = 0;
  let changed = false;
  const step = (deadline) => {
    for (; i < todo.length; i++) {
      if (deadline && deadline.timeRemaining() < 4 && !deadline.didTimeout) { ocVisIdle(win, step); return; }
      const [node, key, v] = todo[i];
      if (!node.isConnected) { OC_VIS_PART_CHECKED.delete(key); continue; }
      const real = ocIsInvisibleChronoNodeNow(node);
      if (real !== v) { OC_VIS_PART_CACHE.set(key, real); changed = true; }
    }
    if (changed) onChanged();
  };
  ocVisIdle(win, step);
}

function formatCompletedResponseDisclosureLabel(stepCount, elapsedMs) {
  const elapsed = formatChatResponseElapsedTime(elapsedMs);
  if (stepCount === 1) {
    return elapsed ? localize(12376, null, elapsed) : localize(12375, null);
  }
  return elapsed ? localize(12378, null, stepCount, elapsed) : localize(12377, null, stepCount);
}

function formatLiveResponseDisclosureLabel(stepCount, elapsedMs) {
  const elapsed = formatChatResponseElapsedTime(elapsedMs);
  if (stepCount === 1) {
    return elapsed ? `Running 1 step in ${elapsed}` : "Running 1 step";
  }
  return elapsed ? `Running ${stepCount} steps in ${elapsed}` : `Running ${stepCount} steps`;
}

function getVisibleCompletedResponseItemCount(nodes) {
  let visibleItemCount = 0;
  for (const node of nodes) {
    // 复用本次布局的可见性结果；隐藏的原生工具副本、空进度占位不算第二步。
    if (ocIsInvisibleChronoNode(node)) continue;
    if (isHTMLElement(node) && node.classList.contains("oc-thought-only")) {
      continue;
    }
    visibleItemCount++;
  }
  return visibleItemCount;
}

function formatResponseTokenStats(modelTotals, completedAt) {
  modelTotals = Array.isArray(modelTotals) ? modelTotals.filter((t) => (t?.inputTokens ?? 0) > 0 || (t?.outputTokens ?? 0) > 0 || (t?.cachedTokens ?? 0) > 0) : void 0;
  if (!modelTotals?.length) {
    return void 0;
  }
  const title = localize(12384, null);
  const markdown = new MarkdownString();
  markdown.appendMarkdown(`**${escapeMarkdownSyntaxTokens(title)}**

`);
  const formatInputTokens = (count2) => localize(12381, null, count2);
  const formatOutputTokens = (count2) => localize(12383, null, count2);
  const formatCachedInputTokens = (count2) => localize(12379, null, count2);
  const tokenDetailsAriaParts = [];
  const completion = formatChatRequestTimestamp(completedAt);
  let completed;
  if (completion) {
    completed = localize(12380, null, completion.fullText);
    markdown.appendMarkdown(`${escapeMarkdownSyntaxTokens(completed)}

`);
  }
  for (const total of modelTotals) {
    const model = localize(12382, null, total.model);
    const input = formatInputTokens(formatTokenCount(total.inputTokens));
    markdown.appendMarkdown(`${escapeMarkdownSyntaxTokens(model)}

`);
    markdown.appendMarkdown(`- ${escapeMarkdownSyntaxTokens(input)}
`);
    const exactInput = formatInputTokens(total.inputTokens);
    tokenDetailsAriaParts.push(model, exactInput);
    if (total.cachedTokens > 0) {
      const cachedInput = formatCachedInputTokens(formatTokenCount(total.cachedTokens));
      const exactCachedInput = formatCachedInputTokens(total.cachedTokens);
      markdown.appendMarkdown(`- ${escapeMarkdownSyntaxTokens(cachedInput)}
`);
      tokenDetailsAriaParts.push(exactCachedInput);
    }
    const output = formatOutputTokens(formatTokenCount(total.outputTokens));
    const exactOutput = formatOutputTokens(total.outputTokens);
    markdown.appendMarkdown(`- ${escapeMarkdownSyntaxTokens(output)}
`);
    tokenDetailsAriaParts.push(exactOutput);
    markdown.appendMarkdown("\n");
  }
  const footerAriaLabel = [title, ...tokenDetailsAriaParts].join(". ");
  const markdownNotSupportedFallback = [title, completed, ...tokenDetailsAriaParts].filter((value2) => value2 !== void 0).join(". ");
  return { markdown, markdownNotSupportedFallback, footerAriaLabel };
}

function shouldCollapseCompletedResponsePart(part) {
  if (part.kind === "questionCarousel" || part.kind === "confirmation" || part.kind === "elicitation" || part.kind === "planReview") {
    return false;
  }
  if (part.kind === "toolInvocation" && !IChatToolInvocation.isComplete(part) && part.toolSpecificData?.kind === "simpleToolInvocation") {
    if (part.toolSpecificData.presentationKind === "progress" || (Array.isArray(part.toolSpecificData.metrics) && part.toolSpecificData.metrics.some((m) => String(m?.label || "").startsWith("__tp_")))) {
      return false;
    }
  }
  return part.kind !== "toolInvocation" && part.kind !== "toolInvocationSerialized" || !toolInvocationHasMcpAppData(part);
}

function getCompletedResponseCollapseEndIndex(content2, finalResponseStartIndex) {
  for (let index2 = 0; index2 < finalResponseStartIndex; index2++) {
    if (!shouldCollapseCompletedResponsePart(content2[index2])) {
      return index2;
    }
  }
  return finalResponseStartIndex;
}

function reconcileChatItemHeight(normalizedHeight, currentRenderedHeight, isBeingRendered, allocatedHeight) {
  if (normalizedHeight === currentRenderedHeight) {
    return { nextRenderedHeight: currentRenderedHeight, kind: "none", height: normalizedHeight };
  }
  if (isBeingRendered) {
    return { nextRenderedHeight: currentRenderedHeight, kind: "deferReMeasure", height: normalizedHeight };
  }
  if (typeof currentRenderedHeight === "number") {
    return { nextRenderedHeight: normalizedHeight, kind: "fire", height: normalizedHeight };
  }
  if (!shouldScheduleInitialHeightChange(normalizedHeight, allocatedHeight)) {
    return { nextRenderedHeight: normalizedHeight, kind: "none", height: normalizedHeight };
  }
  return { nextRenderedHeight: normalizedHeight, kind: "scheduleInitial", height: normalizedHeight };
}

function renderChatResponseDetails(container3, details, completedAt, elapsedMs, verbose, tokenStatsAriaLabel, fallbackDurationMs) {
  clearNode(container3);
  container3.classList.remove("chat-response-flip-active", "chat-response-flip-down", "chat-response-flip-reset");
  // allde-footer-duration-20261226: 默认显示本轮用时，悬停时原地平滑切换为完成时间（无悬停提示框）。算不出用时才退回显示完成时间。
  const timing = formatChatResponseFooterTiming(completedAt, elapsedMs, fallbackDurationMs);
  if (timing?.kind === "duration") {
    if (timing.fullText) {
      const swapEl = append(container3, $55("span.chat-response-elapsed.allde-timing-swap", { tabindex: "0" }));
      append(swapEl, $55("span.allde-timing-default", void 0, timing.text));
      append(swapEl, $55("time.allde-timing-completed", timing.dateTime ? { datetime: timing.dateTime } : void 0, timing.fullText));
      if (timing.dateTime) swapEl.dataset.ocCompletedAt = timing.dateTime;
    } else {
      const el = append(container3, $55("span.chat-response-elapsed", void 0, timing.text));
      if (timing.dateTime) el.dataset.ocCompletedAt = timing.dateTime;
    }
  } else if (timing) {
    const timingWrap = append(container3, $55("span.chat-response-timing"));
    append(timingWrap, $55("time.chat-response-completed-at", { datetime: timing.dateTime }, timing.text));
  }
  if (timing && details) {
    append(container3, $55("span.chat-response-details-separator", { "aria-hidden": "true" }, "\u2022"));
  }
  if (details) {
    append(container3, $55("span.chat-response-model-details", void 0, details));
  }
  const accessibleTiming = timing?.fullText ? localize(12391, null, timing.fullText) : void 0;
  const accessibleElapsed = timing?.elapsed ? localize(12392, null, timing.elapsed) : void 0;
  container3.ariaLabel = [accessibleElapsed, accessibleTiming, details, tokenStatsAriaLabel].filter(Boolean).join(", ");
  const shown = !!(timing || details);
  container3.classList.toggle("hidden", !shown);
  container3.tabIndex = shown ? 0 : -1;
  return void 0;
}

// AllDe turn usage (dsh TurnUsagePanel / RunningStatus style): compact pill in the footer details,
// full breakdown in a hover panel; values come from result.metadata.alldeTurnUsage written by the extension.
function allDeUsageNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}
// AllDe dsh-metrics: dsh formatTokens (517 / 12.2K / 517K / 1.2M)
function formatAllDeCompactTokens(value) {
  const n = Math.round(allDeUsageNumber(value));
  const scaled = (c) => c >= 100 ? String(Math.round(c)) : String(Math.round(c * 10) / 10);
  if (n < 1e3) return String(n);
  if (n < 1e6) return `${scaled(n / 1e3)}K`;
  return `${scaled(n / 1e6)}M`;
}
// AllDe dsh-metrics: dsh formatTokensPerSecond (>=10 whole, else one decimal)
function formatAllDeTps(value) {
  const c = Math.max(0, typeof value === "number" && Number.isFinite(value) ? value : 0);
  return c >= 10 ? String(Math.round(c)) : String(Math.round(c * 10) / 10);
}
function formatAllDeExactTokens(value) {
  return `${Math.round(allDeUsageNumber(value)).toLocaleString("en-US")} tok`;
}
// dsh-timing-ui: 本轮用时 = dsh formatRunDuration（至少 1 秒，同 dsh TurnProcessNodeView）
function formatAllDeDuration(ms) {
  return formatDshTurnDuration(allDeUsageNumber(ms));
}
// AllDe dsh-metrics: dsh formatDuration (<60s -> one decimal seconds, else rounded m/s)
function formatAllDeShortDuration(ms) {
  return formatDshStatsDuration(allDeUsageNumber(ms));
}
// AllDe dsh-metrics: verbatim port of dsh-client-ui-chat formatCacheHitPercent (CHAT:6719-6773)
function ocRoundedPercentUnits(cacheReadTokens, denominator, decimalPlaces) {
  const scale = (decimalPlaces === 0 ? 1 : 10) * 100;
  const doubledScale = scale * 2;
  const denominatorQuotient = Math.floor(denominator / doubledScale);
  const denominatorRemainder = denominator % doubledScale;
  let lower = 0;
  let upper = scale;
  while (lower < upper) {
    const candidate = Math.floor((lower + upper + 1) / 2);
    const factor = candidate * 2 - 1;
    if (cacheReadTokens >= factor * denominatorQuotient + Math.ceil(factor * denominatorRemainder / doubledScale)) lower = candidate;
    else upper = candidate - 1;
  }
  return lower;
}
function ocDisplayPercentUnits(units, decimalPlaces) {
  if (decimalPlaces === 0) return String(units);
  const whole = Math.floor(units / 10);
  const tenths = units % 10;
  return tenths === 0 ? String(whole) : `${whole}.${tenths}`;
}
function ocFormatCacheHitPercent(cacheReadTokens, promptTokens, decimalPlaces = 0) {
  if (promptTokens === 0) return null;
  const missedInputTokens = promptTokens - cacheReadTokens;
  if (missedInputTokens === 0) return "100";
  const roundedUnits = ocRoundedPercentUnits(cacheReadTokens, promptTokens, decimalPlaces);
  if (roundedUnits < (decimalPlaces === 0 ? 100 : 1e3)) return ocDisplayPercentUnits(roundedUnits, decimalPlaces);
  let distinguishingPlaces = 1;
  let scaledDoubleGap = missedInputTokens * 200;
  const denominatorTens = Math.floor(promptTokens / 10);
  while (scaledDoubleGap <= denominatorTens) {
    scaledDoubleGap *= 10;
    distinguishingPlaces += 1;
  }
  const denominatorOnes = promptTokens % 10;
  let roundedLoss = 5;
  for (let loss = 1; loss < 5; loss += 1) {
    const factor = loss * 2 + 1;
    const threshold = factor * denominatorTens + Math.floor(factor * denominatorOnes / 10);
    if (scaledDoubleGap <= threshold) {
      roundedLoss = loss;
      break;
    }
  }
  return `99.${"9".repeat(distinguishingPlaces - 1)}${10 - roundedLoss}`;
}
function allDeValidTps(usage) {
  if (!usage || typeof usage !== "object") return void 0;
  const tps = usage.tps;
  if (typeof tps !== "number" || !Number.isFinite(tps) || tps <= 0 || tps > 5e3) return void 0;
  if (typeof usage.speedMs === "number" && Number.isFinite(usage.speedMs) && usage.speedMs < 100) return void 0;
  return tps;
}
function allDeSessionTps(session) {
  if (!session || typeof session !== "object") return void 0;
  const tok = allDeUsageNumber(session.speedTokens);
  const ms = allDeUsageNumber(session.speedMs);
  if (tok <= 0 || ms < 100) return void 0;
  const tps = tok / (ms / 1e3);
  return Number.isFinite(tps) && tps > 0 && tps <= 5e3 ? tps : void 0;
}
function allDeCacheHit(usage, places = 1) {
  const prompt = allDeUsageNumber(usage?.input) + allDeUsageNumber(usage?.cacheRead) + allDeUsageNumber(usage?.cacheWrite);
  const p = ocFormatCacheHitPercent(Math.round(allDeUsageNumber(usage?.cacheRead)), Math.round(prompt), places);
  return p === null ? void 0 : `${p}%`;
}
function allDeUsageRows(dl, rows) {
  for (const [label, value, extra] of rows) {
    if (value === void 0 || value === "") continue;
    append(dl, $55("dt", void 0, label));
    const dd = append(dl, $55("dd", void 0, value));
    if (extra) append(dd, $55("span.allde-usage-panel-sub", void 0, extra));
  }
}
function allDeHasReportedTokens(usage) {
  return !!usage && typeof usage === "object" && !usage.duty && allDeUsageNumber(usage.reportedSteps) > 0 && allDeUsageNumber(usage.total) > 0;
}
function cleanAllDeModelLabel(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  s = s.replace(/^(?:managed|group|custom)-[a-z0-9_-]+:/i, "").replace(/^[a-z0-9_-]+::/i, "");
  if (/%[0-9a-f]{2}/i.test(s)) {
    try { s = decodeURIComponent(s); } catch {}
  }
  return s.replace(/^[^/：:]+[：:]/, (m) => m.replace(/[：:]$/, " / "));
}
function buildAllDeUsagePanel(usage, cost) {
  const panel = $55(".allde-usage-panel");
  const reported = allDeHasReportedTokens(usage);
  const models = Array.isArray(usage.models) ? usage.models.filter((model) => typeof model === "string" && model).map(cleanAllDeModelLabel).filter(Boolean).join(", ") : "";
  const prov = usage.provider && !/^managed-[a-z0-9_-]+$/i.test(String(usage.provider)) ? String(usage.provider) : "";
  const route = models ? (prov && !models.startsWith(prov + " /") ? `${prov} / ${models}` : models) : prov;
  if (reported) {
    const title = append(panel, $55(".allde-usage-panel-title"));
    const titleLabel = append(title, $55("span.allde-usage-panel-title-label"));
    append(titleLabel, $55("span.codicon.codicon-database"));
    append(titleLabel, $55("span", void 0, "\u672C\u8F6E\u7528\u91CF"));
    append(title, $55("span.allde-usage-panel-title-value", void 0, `${usage.estimatedTokens ? "\u2248" : ""}${formatAllDeExactTokens(usage.total)}`));
    append(panel, $55(".allde-usage-panel-rule"));
    allDeUsageRows(append(panel, $55("dl.allde-usage-panel-details")), [
      ["\u63D0\u4F9B\u65B9 / \u6A21\u578B", route],
      ["Token 回报", usage.estimatedTokens ? "网关估算（上游未返回官方计数）" : usage.steps > usage.reportedSteps ? `${usage.reportedSteps} / ${usage.steps} 步` : usage.partial ? "仅包含已回报的分项" : void 0],
      ["\u7F13\u5B58\u547D\u4E2D", allDeCacheHit(usage)],
      ["\u672A\u7F13\u5B58\u8F93\u5165", allDeUsageNumber(usage.input) > 0 ? formatAllDeExactTokens(usage.input) : void 0],
      ["\u7F13\u5B58\u8BFB\u53D6", allDeUsageNumber(usage.cacheRead) > 0 ? formatAllDeExactTokens(usage.cacheRead) : void 0],
      ["\u7F13\u5B58\u5199\u5165", allDeUsageNumber(usage.cacheWrite) > 0 ? formatAllDeExactTokens(usage.cacheWrite) : void 0],
      ["\u8F93\u51FA", allDeUsageNumber(usage.output) > 0 ? formatAllDeExactTokens(usage.output) : void 0, allDeUsageNumber(usage.reasoning) > 0 ? `\uFF08\u5176\u4E2D\u63A8\u7406 ${formatAllDeExactTokens(usage.reasoning)}\uFF09` : void 0]
    ]);
  }
  if (allDeHasCost(cost)) {
    if (reported) {
      append(panel, $55(".allde-usage-panel-section", void 0, String(cost.title || "\u5B9E\u9645\u6D88\u8017")));
    } else {
      const title = append(panel, $55(".allde-usage-panel-title"));
      const titleLabel = append(title, $55("span.allde-usage-panel-title-label"));
      append(titleLabel, $55("span", void 0, String(cost.title || "\u5B9E\u9645\u6D88\u8017")));
      append(title, $55("span.allde-usage-panel-title-value", void 0, allDeCostLabel(cost)));
      append(panel, $55(".allde-usage-panel-rule"));
    }
    const costRows = [
      reported ? ["\u6D88\u8017", allDeCostLabel(cost)] : void 0,
      ["\u63D0\u4F9B\u65B9", cost.provider ? String(cost.provider) : void 0],
      ["\u6570\u636E\u6765\u6E90", cost.source ? String(cost.source) : void 0],
      ["\u8BA1\u91CF\u7A97\u53E3", cost.window ? String(cost.window) : void 0]
    ].filter(Boolean);
    for (const r of Array.isArray(cost.rows) ? cost.rows : []) {
      if (Array.isArray(r) && r[0] && r[1]) costRows.push([String(r[0]), String(r[1]), r[2] ? `\uFF08${String(r[2])}\uFF09` : void 0]);
    }
    costRows.push(["\u72B6\u6001", cost.final && !cost.pending ? "\u5DF2\u5B9A\u7A3F" : cost.pending ? "\u5F85\u6A21\u578B\u52A9\u624B\u590D\u6838\u786E\u8BA4" : "\u8BFB\u6570\u66F4\u65B0\u4E2D"]);
    allDeUsageRows(append(panel, $55("dl.allde-usage-panel-details")), costRows);
    if (cost.note) append(panel, $55(".allde-usage-panel-sub", void 0, String(cost.note)));
  }
  const validTps = reported ? allDeValidTps(usage) : void 0;
  const perfRows = [
    ["\u8F93\u51FA\u901F\u5EA6", validTps !== void 0 ? `${formatAllDeTps(validTps)} tok/s` : void 0],
    ["\u9996 token", usage.ttftMs !== void 0 && usage.ttftMs !== null && allDeUsageNumber(usage.ttftMs) > 0 ? `${formatAllDeShortDuration(usage.ttftMs)}${allDeUsageNumber(usage.ttftCount) > 1 ? "\uFF08\u5E73\u5747\uFF09" : ""}` : void 0],
    ["\u6A21\u578B\u7528\u65F6", allDeUsageNumber(usage.llmMs) > 0 ? formatAllDeShortDuration(usage.llmMs) : void 0],
    ["\u5DE5\u5177\u8C03\u7528\u7528\u65F6", allDeUsageNumber(usage.toolMs) > 0 ? formatAllDeShortDuration(usage.toolMs) : void 0],
    ["\u672C\u8F6E\u7528\u65F6", allDeUsageNumber(usage.durationMs) > 0 ? formatAllDeDuration(usage.durationMs) : void 0],
    ["\u6B65\u6570", allDeUsageNumber(usage.steps) > 0 ? String(usage.steps) : void 0]
  ];
  if (perfRows.some(([, v]) => v !== void 0 && v !== "")) {
    append(panel, $55(".allde-usage-panel-section", void 0, "\u6027\u80FD"));
    allDeUsageRows(append(panel, $55("dl.allde-usage-panel-details")), perfRows);
  }
  const session = !usage.duty && usage.session && typeof usage.session === "object" ? usage.session : void 0;
  if (session && allDeUsageNumber(session.turns) > 0) {
    const sessionReported = allDeUsageNumber(session.reportedSteps) > 0 && allDeUsageNumber(session.total) > 0;
    const sessionTps = sessionReported ? allDeSessionTps(session) : void 0;
    append(panel, $55(".allde-usage-panel-section", void 0, "\u4F1A\u8BDD\u7EDF\u8BA1"));
    allDeUsageRows(append(panel, $55("dl.allde-usage-panel-details")), [
      ["\u8F6E\u6B21", allDeUsageNumber(session.steps) > 0 ? `${session.turns} \u8F6E \xB7 ${allDeUsageNumber(session.steps)} \u6B65` : `${session.turns} \u8F6E`],
      ["Token \u7528\u91CF", sessionReported ? formatAllDeExactTokens(session.total) : void 0],
      ["未缓存输入", session.input > 0 ? formatAllDeExactTokens(session.input) : void 0],
      ["缓存读取", session.cacheRead > 0 ? formatAllDeExactTokens(session.cacheRead) : void 0],
      ["缓存写入", session.cacheWrite > 0 ? formatAllDeExactTokens(session.cacheWrite) : void 0],
      ["输出中的推理", session.reasoning > 0 ? formatAllDeExactTokens(session.reasoning) : void 0],
      ["已回报费用", session.costSteps > 0 ? `$${Number(session.costUsd).toLocaleString("en-US", { maximumSignificantDigits: 6 })}` : void 0, `（${session.costSteps} / ${session.steps} 步）`],
      ["\u7F13\u5B58\u547D\u4E2D", sessionReported ? allDeCacheHit(session, 0) : void 0],
      ["\u8F93\u51FA", sessionReported && allDeUsageNumber(session.output) > 0 ? formatAllDeExactTokens(session.output) : void 0],
      ["\u8F93\u51FA\u901F\u5EA6", sessionTps !== void 0 ? `${formatAllDeTps(sessionTps)} tok/s` : void 0],
      ["\u9996 token", allDeUsageNumber(session.ttftCount) > 0 && allDeUsageNumber(session.ttftMsTotal) > 0 ? `${formatAllDeShortDuration(allDeUsageNumber(session.ttftMsTotal) / session.ttftCount)}\uFF08\u5E73\u5747\uFF09` : void 0],
      ["\u6A21\u578B\u7528\u65F6", allDeUsageNumber(session.llmMs) > 0 ? formatAllDeShortDuration(session.llmMs) : void 0],
      ["\u5DE5\u5177\u8C03\u7528\u7528\u65F6", allDeUsageNumber(session.toolMs) > 0 ? formatAllDeShortDuration(session.toolMs) : void 0]
    ]);
  }
  return panel;
}
// watch-no-tok-20261128: 这一轮是不是值守模型（oc-duty:*）回的——看请求选的模型、会话当前选中模型，或扩展回报过 duty 的请求
function ocWatchIsDutyResponse(element) {
  try {
    if (element?.requestId && globalThis.__ocWatchDutyRequests?.has(element.requestId)) return true;
    if (element?.result?.metadata?.alldeTurnUsage?.duty) return true;
    const req = element?.model?.request;
    const sel = !element?.isComplete ? element?.model?.session?.inputModel?.state?.get?.()?.selectedModel : void 0;
    return [req?.modelId, req?.modelMetadata?.id, req?.modelMetadata?.identifier, sel?.identifier, sel?.metadata?.id].some((id) => String(id || "").includes("oc-duty:"));
  } catch {
    return false;
  }
}
function ocWatchMarkDuty(requestId) {
  if (!requestId) return;
  const set = globalThis.__ocWatchDutyRequests ??= /* @__PURE__ */ new Set();
  set.add(requestId);
  if (set.size > 200) set.delete(set.values().next().value);
}
function ocWatchFooterUsage(element, usage) {
  if (!ocWatchIsDutyResponse(element)) return usage;
  const ms = allDeUsageNumber(usage?.durationMs);
  return { duty: true, ...(ms > 0 ? { durationMs: ms } : {}) };
}
// hark-turn-cost-20261214: token 后面的「实际消耗」。扩展端只给真实读数（响应回报的花费 / Codex 响应头已用百分比 / 号池或余额前后差），
// 读不到就没有 cost 字段，这里也就不显示；「≈」表示同一账号同时有别的对话在跑，差值可能包含它们。
function allDeHasCost(cost) {
  return !!cost && typeof cost === "object" && typeof cost.text === "string" && cost.text.trim() !== "";
}
function allDeCostLabel(cost) {
  return `${cost.approx && !cost.pending ? "\u2248" : ""}${cost.text}`;
}
function buildAllDeCostPanel(cost) {
  const panel = $55(".allde-usage-panel");
  const title = append(panel, $55(".allde-usage-panel-title"));
  const titleLabel = append(title, $55("span.allde-usage-panel-title-label"));
  append(titleLabel, $55("span.codicon.codicon-credit-card"));
  append(titleLabel, $55("span", void 0, String(cost.title || "\u5B9E\u9645\u6D88\u8017")));
  append(title, $55("span.allde-usage-panel-title-value", void 0, allDeCostLabel(cost)));
  append(panel, $55(".allde-usage-panel-rule"));
  const rows = [
    ["\u63D0\u4F9B\u65B9", cost.provider ? String(cost.provider) : void 0],
    ["\u6570\u636E\u6765\u6E90", cost.source ? String(cost.source) : void 0],
    ["\u8BA1\u91CF\u7A97\u53E3", cost.window ? String(cost.window) : void 0]
  ];
  for (const r of Array.isArray(cost.rows) ? cost.rows : []) {
    if (Array.isArray(r) && r[0] && r[1]) rows.push([String(r[0]), String(r[1]), r[2] ? `\uFF08${String(r[2])}\uFF09` : void 0]);
  }
  rows.push(["\u72B6\u6001", cost.final && !cost.pending ? "\u5DF2\u5B9A\u7A3F" : cost.pending ? "\u5F85\u6A21\u578B\u52A9\u624B\u590D\u6838\u786E\u8BA4" : "\u8BFB\u6570\u66F4\u65B0\u4E2D"]);
  allDeUsageRows(append(panel, $55("dl.allde-usage-panel-details")), rows);
  if (cost.note) append(panel, $55(".allde-usage-panel-sub", void 0, String(cost.note)));
  return panel;
}
function allDeRenderTurnCost(container3, usage, hoverService, opts) {
  const hoverRef = opts?.hover;
  hoverRef?.clear();
  const requestId = typeof opts?.requestId === "string" ? opts.requestId : "";
  const cache = globalThis.__allDeTurnCostCache ??= /* @__PURE__ */ new Map();
  const cached = requestId ? cache.get(requestId) : void 0;
  const cachedFinal = !!(cached?.final && !cached.cost?.pending);
  let cost = cachedFinal ? cached.cost : allDeHasCost(usage.cost) ? usage.cost : void 0;
  if (!usage.costTracked && !cost) return;
  const el = append(container3, $55("span.allde-usage-pill.allde-turn-cost", { tabindex: "0", role: "button" }));
  const label = append(el, $55("span.allde-usage-pill-label"));
  const paint = () => {
    const show = allDeHasCost(cost);
    el.style.display = show ? "" : "none";
    const text = show ? `\xB7 ${allDeCostLabel(cost)}` : "";
    if (label.textContent !== text) label.textContent = text;
    el.ariaLabel = show ? `${cost.title || "\u5B9E\u9645\u6D88\u8017"} ${allDeCostLabel(cost)}` : "";
  };
  paint();
  if (hoverRef && hoverService) hoverRef.value = hoverService.setupManagedHover(getDefaultHoverDelegate("element"), el, { element: () => allDeHasCost(cost) ? buildAllDeCostPanel(cost) : $55("span") });
  if (!requestId || typeof opts?.fetch !== "function" || (!usage.costTracked && !cost?.pending) || cachedFinal) return;
  // 完成时写进回复的是当时的读数；最终确认读数由扩展端 allde.turnCost 持续同步，确认定稿后才缓存，不再查
  let tries = 0;
  let longWait = !!cost?.pending;
  const poll = () => {
    if ((tries && !el.isConnected) || tries++ > (longWait ? 85 : 15)) return;
    Promise.resolve(opts.fetch(requestId)).then((res) => {
      if (!res || typeof res !== "object") return;
      const isFinal = !!res.final && !res.cost?.pending;
      longWait = !!res.longWait || !!res.cost?.pending;
      if (isFinal || allDeHasCost(res.cost)) cost = res.cost;
      if (isFinal) {
        cache.set(requestId, { cost: cost ?? null, final: true });
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      }
      if (!el.isConnected) return;
      paint();
      if (!isFinal) setTimeout(poll, tries <= 12 ? 2e3 : 3e3);
    }, () => {
    });
  };
  poll();
}
function renderAllDeTurnUsage(container3, usage, hoverRef, hoverService, costOpts) {
  if (!usage || typeof usage !== "object") {
    hoverRef.clear();
    costOpts?.hover?.clear();
    return;
  }
  hoverRef.clear();
  costOpts?.hover?.clear();
  const hasElapsed = !!container3.querySelector?.(".chat-response-elapsed");
  const reported = allDeHasReportedTokens(usage);
  const requestId = typeof costOpts?.requestId === "string" ? costOpts.requestId : "";
  const cache = globalThis.__allDeTurnCostCache ??= /* @__PURE__ */ new Map();
  const cached = requestId ? cache.get(requestId) : void 0;
  const cachedFinal = !!(cached?.final && !cached.cost?.pending);
  const costTracked = !usage.duty && (!!usage.costTracked || !!usage.cost?.pending);
  let cost = !usage.duty ? (cachedFinal ? cached.cost : allDeHasCost(usage.cost) ? usage.cost : void 0) : void 0;
  const validTps = reported ? allDeValidTps(usage) : void 0;
  const fallbackDuration = !hasElapsed && allDeUsageNumber(usage.durationMs) > 0 ? formatAllDeDuration(usage.durationMs) : "";
  // no-unreported-tok-20261129: 值守或既无 token 也无额度追踪时，仅保留真实用时兜底
  if (!reported && !costTracked && !allDeHasCost(cost)) {
    if (fallbackDuration) {
      if (container3.childElementCount > 0) append(container3, $55("span.chat-response-details-separator", { "aria-hidden": "true" }, "\u2022"));
      append(container3, $55("span.allde-usage-meta", void 0, fallbackDuration));
      container3.classList.remove("hidden");
    }
    return;
  }
  // allde-unified-usage-pill-20261226: token / tok/s / 花费额度合并进同一胶囊，去掉图标与「用量/已回报」等冗余前缀
  const sep = container3.childElementCount > 0 ? append(container3, $55("span.chat-response-details-separator", { "aria-hidden": "true" }, "\u2022")) : null;
  const pill = append(container3, $55("span.allde-usage-pill", { tabindex: "0", role: "button" }));
  const label = append(pill, $55("span.allde-usage-pill-label"));
  const paint = () => {
    const parts = [];
    if (reported) parts.push(`${usage.estimatedTokens ? "\u2248" : ""}${formatAllDeCompactTokens(usage.total)} tok`);
    if (validTps !== void 0) parts.push(`${formatAllDeTps(validTps)} tok/s`);
    if (allDeHasCost(cost)) parts.push(allDeCostLabel(cost));
    if (fallbackDuration) parts.push(fallbackDuration);
    const show = parts.length > 0;
    pill.style.display = show ? "" : "none";
    if (sep) sep.style.display = show ? "" : "none";
    const text = parts.join(" \xB7 ");
    if (label.textContent !== text) label.textContent = text;
    pill.ariaLabel = show ? parts.join(", ") : "";
    if (show) container3.classList.remove("hidden");
  };
  paint();
  if (hoverService) {
    hoverRef.value = hoverService.setupManagedHover(getDefaultHoverDelegate("element"), pill, { element: () => buildAllDeUsagePanel(usage, cost) });
  }
  if (!costTracked || !requestId || typeof costOpts?.fetch !== "function" || cachedFinal) return;
  let tries = 0;
  let longWait = !!cost?.pending;
  const poll = () => {
    if ((tries && !pill.isConnected) || tries++ > (longWait ? 85 : 15)) return;
    Promise.resolve(costOpts.fetch(requestId)).then((res) => {
      if (!res || typeof res !== "object") return;
      const isFinal = !!res.final && !res.cost?.pending;
      longWait = !!res.longWait || !!res.cost?.pending;
      if (isFinal || allDeHasCost(res.cost)) cost = res.cost;
      if (isFinal) {
        cache.set(requestId, { cost: cost ?? null, final: true });
        if (cache.size > 300) cache.delete(cache.keys().next().value);
      }
      if (!pill.isConnected) return;
      paint();
      if (!isFinal) setTimeout(poll, tries <= 12 ? 2e3 : 3e3);
    }, () => {
    });
  };
  poll();
}

function renderChatRequestTimestamp(container3, timestamp) {
  const formatted = formatChatRequestTimestamp(timestamp);
  if (!formatted) {
    return void 0;
  }
  if (!formatted.isRelative) {
    const element2 = append(container3, $55("time.chat-request-timestamp", {
      datetime: formatted.dateTime,
      "aria-label": localize(12390, null, formatted.fullText),
      tabindex: 0
    }, formatted.text));
    return { element: element2, hoverText: formatted.fullText };
  }
  const element = append(container3, $55("span.chat-request-timestamp", {
    "aria-label": localize(12390, null, formatted.fullText),
    tabindex: 0
  }));
  const timing = append(element, $55("span.chat-request-timing.has-alternate"));
  append(timing, $55("time.chat-request-relative", { datetime: formatted.dateTime }, formatted.text));
  append(timing, $55("time.chat-request-full-date", { datetime: formatted.dateTime }, formatted.fullText));
  return { element };
}

function shouldRenderInitialProgressiveContentImmediately(isComplete, hasMarkdownParts, hasRenderData) {
  return !isComplete && hasMarkdownParts && !hasRenderData;
}

function shouldStartNewCollapsedThinkingGroup(displayMode, existingGroup, incomingGroup) {
  return displayMode === "collapsed" /* Collapsed */ && existingGroup !== incomingGroup;
}

function shouldCreateGroupedThinkingPart(collapsedToolsMode, separatedFromReasoning) {
  return collapsedToolsMode === "always" /* Always */ || separatedFromReasoning;
}

function shouldShowFileChangesSummaryForSettings(isComplete, isLocalSession, showFileChanges) {
  return isComplete && isLocalSession && showFileChanges;
}

function shouldShowPillsSummaryForSettings(isComplete, isAgentHostSession2, turnStatusPills) {
  return isComplete && isAgentHostSession2 && isChatTurnStatusPillsEnabled(turnStatusPills);
}

function shouldPinToolInvocationToThinking(state, hasConfirmationMessages, hasMcpAppData) {
  return !hasMcpAppData && state !== IChatToolInvocation.StateKind.WaitingForConfirmation && state !== IChatToolInvocation.StateKind.WaitingForPostApproval && state !== IChatToolInvocation.StateKind.WaitingForAuthentication && !hasConfirmationMessages;
}

function toolInvocationHasMcpAppData(toolInvocation) {
  return toolInvocation.toolSpecificData?.kind === "input" && !!toolInvocation.toolSpecificData.mcpAppData;
}

function isGeneratedImageResultOwner(toolInvocation, content2) {
  for (let index2 = content2.length - 1; index2 >= 0; index2--) {
    const part = content2[index2];
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && part.toolSpecificData?.kind === "generatedImage") {
      return part.toolCallId === toolInvocation.toolCallId;
    }
  }
  return false;
}

var forceVerboseLayoutTracing = false;

var mostRecentResponseClassName = "chat-most-recent-response";

import { syncBrowserDisclosure } from './allde-companion.mjs';
import { IViewsService as CompanionViewsService } from './module-1246.mjs';
var OC_REPLY_TASK_BAR_CSS = `
.oc-reply-task-slot {
  position: relative;
  margin: 2px 0 4px 0;
}
.oc-reply-task-slot.hidden {
  display: none !important;
}
.oc-reply-task-slot > .oc-reply-task-card + .oc-reply-task-card {
  margin-top: 4px;
}
.oc-reply-task-card {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.28));
  border-radius: 6px;
  background: var(--vscode-editorWidget-background, #252526);
}
.oc-reply-task-card.is-awaiting {
  border-color: color-mix(in srgb, #e68214 50%, var(--vscode-widget-border, rgba(128, 128, 128, 0.28)));
}
.oc-reply-task-head {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 32px;
  padding: 0 10px;
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  line-height: 18px;
  color: var(--vscode-foreground, #cccccc);
}
.oc-reply-task-head:hover {
  background: var(--vscode-list-hoverBackground, rgba(90, 93, 94, 0.18));
}
.oc-reply-task-head:focus-visible {
  outline: 1px solid var(--vscode-focusBorder, #007fd4);
  outline-offset: -1px;
}
.oc-reply-task-icon {
  flex: none;
  font-size: 14px !important;
  color: #e2b93d;
}
.oc-reply-task-card.is-awaiting .oc-reply-task-icon { color: #e68214; }
.oc-reply-task-card.is-done .oc-reply-task-icon { color: #3fb950; }
.oc-reply-task-card.is-stopped .oc-reply-task-icon,
.oc-reply-task-card.is-stopped .oc-reply-task-tag { color: var(--vscode-descriptionForeground, #9d9d9d); }
.oc-reply-task-tag {
  flex: none;
  font-size: 11px;
  line-height: 16px;
  padding: 0 6px;
  border-radius: 3px;
  font-weight: 600;
  color: #e2b93d;
  background: color-mix(in srgb, #e2b93d 14%, transparent);
}
.oc-reply-task-card.is-awaiting .oc-reply-task-tag { color: #e68214; background: color-mix(in srgb, #e68214 16%, transparent); }
.oc-reply-task-card.is-done .oc-reply-task-tag { color: #3fb950; background: color-mix(in srgb, #3fb950 14%, transparent); }
.oc-reply-task-current {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-reply-task-meter {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.oc-reply-task-track {
  width: 40px;
  height: 3px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--vscode-foreground, #cccccc) 16%, transparent);
  overflow: hidden;
}
.oc-reply-task-fill {
  height: 100%;
  border-radius: 2px;
  background: #e2b93d;
  transition: width 180ms ease;
}
.oc-reply-task-card.is-awaiting .oc-reply-task-fill { background: #e68214; }
.oc-reply-task-card.is-done .oc-reply-task-fill { background: #3fb950; }
.oc-reply-task-count {
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.oc-reply-task-chevron {
  flex: none;
  font-size: 12px !important;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  transition: transform 140ms ease;
}
.oc-reply-task-card.expanded .oc-reply-task-chevron { transform: rotate(180deg); }
.oc-reply-task-body {
  display: none;
  max-height: 240px;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 4px 6px 6px 6px;
  border-top: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.22));
}
.oc-reply-task-card.expanded .oc-reply-task-body { display: block; }
.oc-reply-task-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 4px 4px 4px;
  font-size: 11px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.oc-reply-task-title-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
}
.oc-reply-task-item {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 3px 4px;
  border-radius: 4px;
  font-size: 12px;
  line-height: 17px;
  color: var(--vscode-foreground, #cccccc);
}
.oc-reply-task-item.status-in_progress { background: color-mix(in srgb, #e2b93d 10%, transparent); }
.oc-reply-task-item.status-completed { color: var(--vscode-descriptionForeground, #9d9d9d); }
.oc-reply-task-item .codicon { flex: none; margin-top: 2px; font-size: 13px !important; }
.oc-reply-task-item.status-completed .codicon { color: #3fb950; }
.oc-reply-task-item.status-in_progress .codicon { color: #e2b93d; }
.oc-reply-task-item.status-blocked .codicon { color: #e68214; }
.oc-reply-task-item.status-pending .codicon { color: var(--vscode-descriptionForeground, #8a8a8a); }
.oc-reply-task-item-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow-wrap: anywhere;
  word-break: break-word;
}
.agent-session-hover-tasks {
  position: relative;
  flex: none;
  box-sizing: border-box;
  max-height: min(230px, 35vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 8px 6px;
  border-top: 1px solid var(--vscode-widget-border, rgba(128, 128, 128, 0.25));
}
.agent-session-hover-tasks .oc-reply-task-title-row {
  position: sticky;
  top: 0;
  z-index: 1;
  padding: 7px 4px;
  background: var(--vscode-editorHoverWidget-background, var(--vscode-editorWidget-background));
}
.agent-session-hover-tasks .oc-reply-task-title-text {
  flex: 1;
  color: var(--vscode-foreground);
  font-size: 12px;
}
/* 工具调用行：压缩行高和行间距 */
.interactive-item-container .value .chat-tool-invocation-part.allde-chat-card-tool {
  margin: 0 !important;
  padding: 0 !important;
}
.interactive-item-container .value .allde-chat-activity {
  margin: 0 !important;
}
.interactive-item-container .value .allde-chat-activity[open] {
  margin: 2px 0 !important;
}
.interactive-item-container .value .allde-chat-activity-header {
  min-height: 22px;
  padding: 2px 6px;
  gap: 6px;
  line-height: 18px;
}
.interactive-item-container .value .allde-chat-activity-labels {
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
}
.interactive-item-container .value .allde-chat-activity-title {
  flex: 0 1 auto;
  min-width: 0;
}
.interactive-item-container .value .allde-chat-activity-subtitle {
  flex: 1 1 0;
  min-width: 0;
}
.interactive-item-container .value .allde-chat-activity-body {
  gap: 6px;
  padding: 2px 8px 6px 30px;
}
.interactive-item-container > .value .chat-thinking-box.chat-used-context {
  margin-bottom: 4px;
}
/* AllDe compact-chat-spacing: 收紧回复区蓝字、步数折叠、task 与段落间距 */
.chat-list-at-bottom .chat-progress-reservable > .value:has(> .rendered-markdown:last-child) {
  padding-bottom: 4px !important;
}
.interactive-item-container .allde-run-clock.active {
  margin-top: 2px !important;
  height: 18px !important;
}
.interactive-item-container .completed-response-disclosure {
  margin-bottom: 3px !important;
}
.interactive-item-container .completed-response-disclosure:not([open]) {
  margin-bottom: 4px !important;
}
.interactive-item-container .completed-response-disclosure[open] .completed-response-summary {
  padding-bottom: 2px !important;
}
.interactive-item-container > .value .chat-used-context {
  margin-bottom: 4px !important;
}
.interactive-item-container .value > .rendered-markdown p,
.interactive-item-container .value > .completed-response-disclosure > .rendered-markdown p {
  margin: 0 0 8px 0;
}
.interactive-item-container .value > .rendered-markdown > :last-child {
  margin-bottom: 4px;
}
.interactive-item-container .value > :last-child.rendered-markdown > :last-child {
  margin-bottom: 0;
}
`;

function installOcReplyTaskBarStyle(doc) {
  if (!doc || doc.getElementById("oc-reply-task-bar-style")) return;
  const style = doc.createElement("style");
  style.id = "oc-reply-task-bar-style";
  style.textContent = OC_REPLY_TASK_BAR_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

function renderOcTaskMeter(parent, doneCount, totalCount) {
  const meter = append(parent, $55(".oc-reply-task-meter"));
  const track = append(meter, $55(".oc-reply-task-track"));
  const fill = append(track, $55(".oc-reply-task-fill"));
  fill.style.width = `${totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0}%`;
  append(meter, $55("span.oc-reply-task-count", void 0, `${doneCount}/${totalCount}`));
  return fill;
}

function renderOcTaskSteps(body, todos, isStopped = false) {
  todos.forEach((td, idx) => {
    const rawSt = String(td?.status || "pending");
    const st = isStopped && rawSt === "in_progress" ? "pending" : rawSt;
    const item = append(body, $55(`.oc-reply-task-item.status-${st}`));
    const time = rawSt === "completed" ? td?.completedAt : rawSt === "pending" ? undefined : td?.startedAt;
    if (Number.isFinite(time) && time > 0) {
      item.dataset.ocAppearedAt = String(time);
      // The session preview is outside the message list and has no chat hover badge.
      if (!body.closest(".oc-reply-task-card")) item.title = ocFormatSecondTimestamp(time, false);
    }
    const itemIcon = st === "completed" ? "span.codicon.codicon-pass-filled" : st === "in_progress" ? "span.codicon.codicon-loading.codicon-modifier-spin" : st === "blocked" ? "span.codicon.codicon-warning" : isStopped && rawSt === "in_progress" ? "span.codicon.codicon-circle-slash" : "span.codicon.codicon-circle-large-outline";
    append(item, $55(itemIcon, { "aria-hidden": "true" }));
    append(item, $55("span.oc-reply-task-item-label", void 0, `${idx + 1}. ${String(td?.title || td?.id || "")}`));
  });
}

// 悬停预览只复用任务的展示部分，不触发回复卡的展开状态、历史缓存和自动结算。
export function renderSessionHoverTasks(container, tasks) {
  clearNode(container);
  container.hidden = !tasks.length;
  if (!tasks.length) return;
  installOcReplyTaskBarStyle(container.ownerDocument);
  for (const task of tasks) {
    const group = append(container, $55("section"));
    const head = append(group, $55(".oc-reply-task-title-row"));
    const title = String(task.title || "当前任务");
    const tag = append(head, $55("span.oc-reply-task-tag", void 0, task.hoverLabel));
    append(head, $55("span.oc-reply-task-title-text", { title }, title));
    const fill = renderOcTaskMeter(head, task.todos.filter((td) => td?.status === "completed").length, task.todos.length);
    styleHoverTask(tag, task, fill);
    renderOcTaskSteps(group, task.todos, task.hoverStopped);
  }
  const current = container.querySelector(".status-in_progress");
  container.scrollTop = current && current.offsetTop + current.offsetHeight > container.clientHeight
    ? current.offsetTop - current.parentElement.firstElementChild.offsetHeight : 0;
}

function shouldHideChatUserIdentity(username, sessionResource, isResponse, isSessionsWindow, isSystemInitiatedRequest) {
  const sessionType = getChatSessionType(sessionResource);
  return username === COPILOT_USERNAME || isResponse && isAgentHostCopilotSessionType(sessionType) || isSessionsWindow || isSystemInitiatedRequest;
}

function isAgentHostCopilotSessionType(sessionType) {
  return sessionType === AgentSessionProviders.AgentHostCopilot || parseRemoteAgentHostSessionTypeAuthority(sessionType, SessionType.CopilotCLI) !== void 0;
}

function upvoteAnimationSettingToEnum(value2) {
  switch (value2) {
    case "confetti":
      return 1 /* Confetti */;
    case "floatingThumbs":
      return 2 /* FloatingIcons */;
    case "pulseWave":
      return 3 /* PulseWave */;
    case "radiantLines":
      return 4 /* RadiantLines */;
    default:
      return void 0;
  }
}


// AllDe chat-hover-second-time: 悬停在任意思考块、工具调用、中途回复段落、消息气泡、任务栏或状态行上时，在侧边显示精确到秒的出现时间
var OC_CHAT_BLOCK_TIME_CACHE = /* @__PURE__ */ new Map();
var OC_CHAT_HOVER_DOCS = /* @__PURE__ */ new WeakSet();
var OC_MD_BLOCK_TAGS = new Set(["P", "UL", "OL", "PRE", "BLOCKQUOTE", "TABLE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "DETAILS"]);
function ocIsMarkdownBlockChild(ch) {
  if (!ch || !ch.tagName) return false;
  if (ch.style?.display === "none" || ch.hidden) return false;
  if (OC_MD_BLOCK_TAGS.has(ch.tagName)) return true;
  const cls = ch.classList;
  if (!cls) return false;
  return cls.contains("code") ||
    cls.contains("interactive-result-code-block") ||
    cls.contains("chat-codeblock") ||
    cls.contains("chat-codeblock-pill-widget") ||
    cls.contains("collapsed-code-block") ||
    cls.contains("rendered-markdown-table-scroll-wrapper") ||
    cls.contains("monaco-scrollable-element") ||
    cls.contains("chat-extensions-content-part");
}

function ocPad2(n) {
  return n < 10 ? "0" + n : String(n);
}
function ocFormatSecondTimestamp(ms, full) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n);
  const now = new Date();
  const hms = ocPad2(d.getHours()) + ":" + ocPad2(d.getMinutes()) + ":" + ocPad2(d.getSeconds());
  if (full) {
    return d.getFullYear() + "-" + ocPad2(d.getMonth() + 1) + "-" + ocPad2(d.getDate()) + " " + hms;
  }
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
    return hms;
  }
  if (d.getFullYear() === now.getFullYear()) {
    return ocPad2(d.getMonth() + 1) + "-" + ocPad2(d.getDate()) + " " + hms;
  }
  return d.getFullYear() + "-" + ocPad2(d.getMonth() + 1) + "-" + ocPad2(d.getDate()) + " " + hms;
}

function ocCacheBlockTime(key, fallbackTs) {
  let v = OC_CHAT_BLOCK_TIME_CACHE.get(key);
  if (!v) {
    v = fallbackTs || Date.now();
    OC_CHAT_BLOCK_TIME_CACHE.set(key, v);
    if (OC_CHAT_BLOCK_TIME_CACHE.size > 8000) {
      const it = OC_CHAT_BLOCK_TIME_CACHE.keys();
      for (let i = 0; i < 1000; i++) {
        const k = it.next().value;
        if (k === void 0) break;
        OC_CHAT_BLOCK_TIME_CACHE.delete(k);
      }
    }
  }
  return v;
}

function ocStampMarkdownBlocks(partRoot, ownerId, partIdx, blockTimes, partTs, isComplete, isRequest, listTimes) {
  if (!partRoot) return;
  const ownerKey = ownerId !== null && ownerId !== void 0
    ? ownerId + ":" + partIdx
    : (partRoot.dataset?.ocOwnerKey || "resp:0");
  const resolvedPartTs = Number(partTs) > 0 ? Number(partTs) : (Number(partRoot.dataset?.ocPartTs) || Date.now());
  const reqMode = Boolean(isRequest ?? (partRoot.dataset?.ocIsRequest === "1" || partRoot.closest?.(".interactive-request")));
  if (partRoot.dataset) {
    partRoot.dataset.ocOwnerKey = ownerKey;
    partRoot.dataset.ocPartTs = String(resolvedPartTs);
    partRoot.dataset.ocStreaming = isComplete ? "0" : "1";
    partRoot.dataset.ocIsRequest = reqMode ? "1" : "0";
    if (partRoot !== partRoot.querySelector?.(".rendered-markdown") && !partRoot.classList?.contains("rendered-markdown")) {
      delete partRoot.dataset.ocAppearedAt;
    }
  }
  if (Array.isArray(blockTimes)) {
    partRoot._ocBlockTimes = blockTimes;
  } else if (!blockTimes && Array.isArray(partRoot._ocBlockTimes)) {
    blockTimes = partRoot._ocBlockTimes;
  }
  if (listTimes && typeof listTimes === "object") {
    partRoot._ocListTimes = listTimes;
  } else if (!listTimes && partRoot._ocListTimes && typeof partRoot._ocListTimes === "object") {
    listTimes = partRoot._ocListTimes;
  }
  const md = partRoot.classList?.contains("rendered-markdown") ? partRoot : partRoot.querySelector?.(".rendered-markdown");
  if (!md) return;
  md.dataset.ocOwnerKey = ownerKey;
  md.dataset.ocPartTs = String(resolvedPartTs);
  md.dataset.ocStreaming = isComplete ? "0" : "1";
  if (Array.isArray(blockTimes)) md._ocBlockTimes = blockTimes;
  if (listTimes && typeof listTimes === "object") md._ocListTimes = listTimes;
  if (reqMode) {
    md.dataset.ocAppearedAt = String(resolvedPartTs);
    const reqStamped = md.querySelectorAll?.("[data-oc-appeared-at]") ?? [];
    for (let k = 0; k < reqStamped.length; k++) {
      if (reqStamped[k] !== md) delete reqStamped[k].dataset.ocAppearedAt;
    }
    return;
  }
  delete md.dataset.ocAppearedAt;
  const kids = md.children;
  let stamped = 0;
  for (let b = 0; b < kids.length; b++) {
    const ch = kids[b];
    if (!ocIsMarkdownBlockChild(ch)) {
      if (ch?.dataset && ch.style?.display !== "none" && !ch.hidden && (ch.textContent || "").trim().length > 0) {
        const fbKey = ownerKey + ":md:" + b;
        const fbComplete = Array.isArray(blockTimes) && blockTimes.length > 0
          ? (blockTimes[Math.min(b, blockTimes.length - 1)] || resolvedPartTs)
          : resolvedPartTs;
        ch.dataset.ocAppearedAt = String(ocCacheBlockTime(fbKey, isComplete ? fbComplete : Date.now()));
        stamped++;
      }
      continue;
    }
    stamped++;
    const explicitTs = Array.isArray(blockTimes) && typeof blockTimes[b] === "number" && blockTimes[b] > 0 ? blockTimes[b] : 0;
    const completeFallback = Array.isArray(blockTimes) && blockTimes.length > 0
      ? (blockTimes[Math.min(b, blockTimes.length - 1)] || resolvedPartTs)
      : resolvedPartTs;
    const key = ownerKey + ":md:" + b;
    const ts = explicitTs ? (OC_CHAT_BLOCK_TIME_CACHE.set(key, explicitTs), explicitTs) : ocCacheBlockTime(key, isComplete ? completeFallback : Date.now());
    if (ch.tagName === "UL" || ch.tagName === "OL") {
      const nestedLists = ch.querySelectorAll?.("ul, ol") ?? [];
      for (let nl = 0; nl < nestedLists.length; nl++) delete nestedLists[nl].dataset.ocAppearedAt;
      const lis = ch.querySelectorAll?.("li") ?? [];
      if (lis.length) {
        delete ch.dataset.ocAppearedAt;
        const liTimes = listTimes && Array.isArray(listTimes[b]) ? listTimes[b] : null;
        for (let liIdx = 0; liIdx < lis.length; liIdx++) {
          const liExplicit = liTimes && typeof liTimes[liIdx] === "number" && liTimes[liIdx] > 0 ? liTimes[liIdx] : 0;
          const liCompleteFallback = liTimes && liTimes.length > 0
            ? (liTimes[Math.min(liIdx, liTimes.length - 1)] || ts)
            : ts;
          const liKey = key + ":li:" + liIdx;
          const liTs = liExplicit
            ? (OC_CHAT_BLOCK_TIME_CACHE.set(liKey, liExplicit), liExplicit)
            : ocCacheBlockTime(liKey, isComplete ? liCompleteFallback : Date.now());
          lis[liIdx].dataset.ocAppearedAt = String(liTs);
        }
        continue;
      }
    }
    if (ch.tagName === "DETAILS") {
      const sum = ch.querySelector?.(":scope > summary");
      if (sum) sum.dataset.ocAppearedAt = String(ts);
      if (ch.open) {
        delete ch.dataset.ocAppearedAt;
        continue;
      }
    }
    ch.dataset.ocAppearedAt = String(ts);
  }
  if (stamped === 0 && kids.length > 0) {
    for (let b = 0; b < kids.length; b++) {
      if (kids[b]?.dataset && kids[b].style?.display !== "none" && !kids[b].hidden && !kids[b].dataset.ocAppearedAt) {
        kids[b].dataset.ocAppearedAt = String(resolvedPartTs);
      }
    }
  }
}
globalThis.__ocRestampMarkdownDom = (domNode) => {
  if (!domNode?.dataset?.ocOwnerKey) return;
  ocStampMarkdownBlocks(
    domNode,
    null,
    null,
    domNode._ocBlockTimes,
    Number(domNode.dataset.ocPartTs) || Date.now(),
    domNode.dataset.ocStreaming !== "1",
    domNode.dataset.ocIsRequest === "1",
    domNode._ocListTimes
  );
};

// Visible tool content, not the enclosing disclosure or its action toolbar.
var OC_TOOL_TIME_LEAVES = ".chat-confirmation-widget-title, .chat-tool-invocation-part .progress-container, .chat-collapsible-io-part > *, .allde-chat-activity-section, .allde-chat-activity-metrics, .allde-chat-mini-diff-header, .allde-chat-mini-diff-code, .chat-collapsible-hover-container > .monaco-button";
var OC_SUB_ITEM_SELECTOR = "details.allde-chat-activity, .allde-chat-activity-item, .oc-activity-inline-visual, .oc-artifact-card, .oc-chat-artifact, .oc-chat-changes-header, .oc-chat-changes-row, .oc-web-sources-bar, .oc-web-source-row, .oc-related-bar, .oc-related-pill, .oc-vsc-progress-widget, details.oc-qa-receipt, .oc-qa-receipt-header, .oc-qa-receipt-row, .chat-question-carousel-container, .chat-tool-invocation-part, " + OC_TOOL_TIME_LEAVES;
var OC_HOVER_CONTAINER_EXCLUDE = ".interactive-item-container, .interactive-response, .interactive-request, .value, .header, .interactive-response .chat-markdown-part, .interactive-response .rendered-markdown, .chat-thinking-box, .chat-used-context, .chat-used-context-label:not(summary), .chat-thinking-collapsible, .chat-used-context-list, .chat-thinking-tool-wrapper, .chat-collapsible-hover-container, .oc-reply-task-slot, .oc-reply-task-card.expanded, .oc-reply-task-body, .oc-turn-files, .oc-chat-changes, .oc-chat-changes-list, .oc-chat-artifacts, .oc-chat-web-sources, .oc-web-sources-list, .oc-chat-related, .oc-related-list, .allde-chat-card-tool, .allde-chat-activity-body, .oc-tool-batch-items, .oc-qa-receipt-body, details.completed-response-disclosure, details.oc-tool-batch-group, details.allde-chat-activity, details.oc-qa-receipt[open], details[open]:not(.completed-response-disclosure):not(.oc-tool-batch-group):not(.allde-chat-activity)";
var OC_HOVER_BOX_CARDS = ".interactive-request .value .rendered-markdown, .chat-request-bubble, .rendered-markdown > .code, .interactive-result-code-block, .chat-codeblock, .chat-codeblock-pill-widget, .collapsed-code-block, .rendered-markdown-table-scroll-wrapper, pre, table, blockquote, hr, .oc-artifact-card, .oc-chat-artifact, .oc-vsc-file, .oc-art-frameless-media, .oc-chat-changes-header, .oc-chat-changes-row, .oc-web-sources-bar, .oc-web-source-row, .oc-related-bar, .oc-related-pill, .oc-vsc-progress-widget, .oc-activity-inline-visual, .oc-qa-receipt-header, .oc-qa-receipt-row, details.oc-qa-receipt:not([open]), .chat-question-carousel-container, .oc-reply-task-head, .oc-reply-task-title-row, .oc-reply-task-item, .allde-chat-activity-item, details.allde-chat-activity > summary, summary.completed-response-summary, summary.oc-tool-batch-summary, .chat-used-context-label > .monaco-button, .chat-attached-context-attachment, .oc-pasted-chip, .oc-json-rename-card, .chat-notification-widget";
var OC_LAZY_STAMP_SELECTOR = ".interactive-request .value .rendered-markdown, .interactive-response .rendered-markdown > p, .interactive-response .rendered-markdown > h1, .interactive-response .rendered-markdown > h2, .interactive-response .rendered-markdown > h3, .interactive-response .rendered-markdown > h4, .interactive-response .rendered-markdown > h5, .interactive-response .rendered-markdown > h6, .interactive-response .rendered-markdown li, .interactive-response .rendered-markdown > pre, .interactive-response .rendered-markdown > blockquote, .interactive-response .rendered-markdown > table, .interactive-response .rendered-markdown > hr, .interactive-response .rendered-markdown > .code, .interactive-response .rendered-markdown > .interactive-result-code-block, .interactive-response .rendered-markdown > .chat-codeblock, .interactive-response .rendered-markdown > .chat-codeblock-pill-widget, .interactive-response .rendered-markdown > .collapsed-code-block, .interactive-response .rendered-markdown > .rendered-markdown-table-scroll-wrapper, .interactive-response .rendered-markdown > .monaco-scrollable-element, .interactive-response .rendered-markdown > details > summary, .chat-used-context-label > .monaco-button, .chat-thinking-item:not(.chat-thinking-spinner-item), summary.completed-response-summary, summary.oc-tool-batch-summary, details.allde-chat-activity > summary, .allde-chat-activity-item, .oc-activity-inline-visual, .oc-chat-artifact, .oc-artifact-card, .oc-chat-changes-header, .oc-chat-changes-row, .oc-web-sources-bar, .oc-web-source-row, .oc-related-bar, .oc-related-pill, .oc-vsc-progress-widget, .oc-qa-receipt-header, .oc-qa-receipt-row, .chat-question-carousel-container, .oc-reply-task-head, .oc-reply-task-item, .chat-request-bubble, .chat-attached-context-attachment, .oc-pasted-chip, .oc-json-rename-card, .chat-notification-widget, " + OC_TOOL_TIME_LEAVES;

function ocStampDisclosureAndBatches(valueEl, ownerId, fallbackTs) {
  if (!valueEl) return;
  const discs = valueEl.querySelectorAll?.(":scope > details.completed-response-disclosure") ?? [];
  for (let dIdx = 0; dIdx < discs.length; dIdx++) {
    const disc = discs[dIdx];
    const batches = disc.querySelectorAll?.(":scope > details.oc-tool-batch-group") ?? [];
    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      const grp = batches[bIdx];
      let minTs = 0;
      const innerStamped = grp.querySelectorAll?.(".oc-tool-batch-items [data-oc-appeared-at]") ?? [];
      for (let k = 0; k < innerStamped.length; k++) {
        const v = Number(innerStamped[k].dataset.ocAppearedAt);
        if (v > 0 && (minTs === 0 || v < minTs)) minTs = v;
      }
      const grpTs = minTs || ocCacheBlockTime(ownerId + ":d" + dIdx + ":batch:" + bIdx, fallbackTs);
      const bSum = grp.querySelector?.(":scope > summary.oc-tool-batch-summary, :scope > summary");
      if (bSum) bSum.dataset.ocAppearedAt = String(grpTs);
      delete grp.dataset.ocAppearedAt;
    }
    const discSum = disc.querySelector?.(":scope > summary.completed-response-summary, :scope > summary");
    let earliest = 0;
    const allInner = disc.querySelectorAll?.("[data-oc-appeared-at]") ?? [];
    for (let k = 0; k < allInner.length; k++) {
      if (allInner[k] === discSum) continue;
      const v = Number(allInner[k].dataset.ocAppearedAt);
      if (v > 0 && (earliest === 0 || v < earliest)) earliest = v;
    }
    const discTs = earliest || ocCacheBlockTime(ownerId + ":disclosure:" + dIdx, fallbackTs);
    if (discSum) discSum.dataset.ocAppearedAt = String(discTs);
    delete disc.dataset.ocAppearedAt;
  }
}

function ocStampChatResponseTimestamps(element, contentList, renderedParts, templateData, dirtyParts) {
  if (!templateData?.rowContainer || !element) return;
  // allde-scroll-longtask-20261217：renderChatContentDiff 逐个部件渲染期间不再每渲染一个部件就把整条回复重标一遍（O(部件数²) 的 querySelectorAll），
  //   渲染完后统一标一次（renderChatContentDiff 末尾本来就会调用）。
  if (templateData.ocStampDeferred) { templateData.ocStampPending = true; return; }
  delete templateData.rowContainer.dataset.ocAppearedAt;
  if (templateData.value?.dataset) delete templateData.value.dataset.ocAppearedAt;
  const baseTs = typeof element.model?.timestamp === "number" && element.model.timestamp > 0 ? element.model.timestamp : Date.now();
  const doneTs = typeof element.model?.completedAt === "number" && element.model.completedAt > 0 ? element.model.completedAt : Date.now();
  const isDone = Boolean(element.isComplete || element.isCanceled);
  const ownerId = String(element.id || element.requestId || "resp");
  templateData.rowContainer.dataset.ocRowTs = String(baseTs);
  templateData.rowContainer.dataset.ocOwnerId = ownerId;
  if (templateData.header) {
    delete templateData.header.dataset.ocAppearedAt;
    const headerUser = templateData.header.querySelector?.(".user") || null;
    if (headerUser) delete headerUser.dataset.ocAppearedAt;
  }
  if (templateData.allDeRunClock) delete templateData.allDeRunClock.dataset.ocAppearedAt;
  if (templateData.allDeReplyTaskSlot && !templateData.allDeReplyTaskSlot.classList.contains("hidden")) {
    const slotTs = ocCacheBlockTime(ownerId + ":taskSlot", isDone ? baseTs : Date.now());
    delete templateData.allDeReplyTaskSlot.dataset.ocAppearedAt;
    const taskCard = templateData.allDeReplyTaskSlot.querySelector?.(".oc-reply-task-card");
    if (taskCard) delete taskCard.dataset.ocAppearedAt;
    const slotHdr = templateData.allDeReplyTaskSlot.querySelector?.(".oc-reply-task-head, :scope > .oc-reply-task-header, :scope > .oc-reply-task-summary, :scope > .monaco-button");
    if (slotHdr) slotHdr.dataset.ocAppearedAt = String(slotTs);
  }
  const parts = Array.isArray(renderedParts) ? renderedParts : [];
  const contents = Array.isArray(contentList) ? contentList : [];
  const stampState = isDone ? "done" : "live";
  const hasDirtyMask = Array.isArray(dirtyParts);
  const seenThinkingDoms = /* @__PURE__ */ new Set();
  for (let i = 0; i < parts.length; i++) {
    const rp = parts[i];
    const cp = contents[i];
    const dom = rp?.domNode;
    if (!dom || !dom.dataset) continue;
    const isThinkingPart = cp?.kind === "thinking" || dom.classList?.contains("chat-thinking-box");
    if (hasDirtyMask && dirtyParts[i] === null && i < parts.length - 1 && dom.dataset.ocStampedState === stampState && dom.dataset.ocPartTs) {
      if (isThinkingPart) seenThinkingDoms.add(dom);
      continue;
    }
    const isOutcome = cp?.kind === "ocArtifacts" || cp?.kind === "ocJsonRename" || cp?.kind === "changesSummary" || cp?.kind === "turnPills" || dom.classList?.contains("oc-turn-files");
    const partTs = typeof cp?.ocAppearedAt === "number" && cp.ocAppearedAt > 0
      ? cp.ocAppearedAt
      : ocCacheBlockTime(ownerId + ":part:" + i + ":" + (cp?.kind || "u"), isOutcome ? doneTs : (isDone ? baseTs : Date.now()));
    const isMdPart = cp?.kind === "markdownContent" || dom.classList?.contains("chat-markdown-part") || dom.classList?.contains("rendered-markdown");
    if (isThinkingPart && seenThinkingDoms.has(dom)) {
      continue;
    }
    dom.dataset.ocPartTs = String(partTs);
    dom.dataset.ocStampedState = stampState;
    if (isMdPart) {
      delete dom.dataset.ocAppearedAt;
      ocStampMarkdownBlocks(dom, ownerId, i, cp?.ocBlockTimes, partTs, isDone, false, cp?.ocListTimes);
      continue;
    }
    if (isThinkingPart) {
      seenThinkingDoms.add(dom);
      delete dom.dataset.ocAppearedAt;
      dom.dataset.ocPartTs = String(partTs);
      dom.dataset.ocStreaming = isDone ? "0" : "1";
      const hdrBtn = dom.querySelector?.(":scope > .chat-used-context-label > .monaco-button, :scope > .chat-collapsible-hover-container > .monaco-button, :scope > .monaco-button");
      if (hdrBtn) hdrBtn.dataset.ocAppearedAt = String(partTs);
      const rows = dom.querySelectorAll?.(".chat-thinking-item:not(.chat-thinking-spinner-item)") ?? [];
      for (let r = 0; r < rows.length; r++) {
        const rowEl = rows[r];
        if (rowEl.dataset.ocOwnerKey || Array.isArray(rowEl._ocBlockTimes)) {
          const ownPartTs = Number(rowEl.dataset.ocPartTs) || (Array.isArray(rowEl._ocBlockTimes) && rowEl._ocBlockTimes[0] > 0 ? rowEl._ocBlockTimes[0] : partTs);
          rowEl.dataset.ocStreaming = isDone ? "0" : "1";
          if (rowEl.querySelector?.(".rendered-markdown")) {
            ocStampMarkdownBlocks(rowEl, null, null, rowEl._ocBlockTimes, ownPartTs, isDone, false, rowEl._ocListTimes);
          }
          rowEl.dataset.ocAppearedAt = String(ownPartTs);
          continue;
        }
        const expTs = Array.isArray(cp?.ocBlockTimes) && cp.ocBlockTimes[r] > 0 ? cp.ocBlockTimes[r] : 0;
        const rKey = ownerId + ":" + i + ":th:" + r;
        const rawRowTs = Number(rowEl.dataset.ocAppearedAt) || 0;
        const validExisting = rawRowTs > 0 && (!isDone || rawRowTs <= doneTs + 2000) ? rawRowTs : 0;
        const rTs = expTs ? (OC_CHAT_BLOCK_TIME_CACHE.set(rKey, expTs), expTs) : validExisting || ocCacheBlockTime(rKey, isDone ? partTs : Date.now());
        if (rowEl.querySelector?.(".rendered-markdown")) {
          const rowBlocks = rows.length === 1 ? cp?.ocBlockTimes : void 0;
          const rowLists = rows.length === 1 ? cp?.ocListTimes : void 0;
          ocStampMarkdownBlocks(rowEl, ownerId, i + ":th:" + r, rowBlocks, rTs, isDone, false, rowLists);
        }
        rowEl.dataset.ocAppearedAt = String(rTs);
      }
      const nestedMds = dom.querySelectorAll?.(".rendered-markdown") ?? [];
      for (let mIdx = 0; mIdx < nestedMds.length; mIdx++) {
        if (!nestedMds[mIdx].closest(".chat-thinking-item")) {
          const mTs = ocCacheBlockTime(ownerId + ":" + i + ":thmd:" + mIdx, isDone ? partTs : Date.now());
          ocStampMarkdownBlocks(nestedMds[mIdx], ownerId, i + "_th" + mIdx, void 0, mTs, isDone, false);
        }
      }
      continue;
    }
    if (dom.classList?.contains("chat-used-context")) {
      delete dom.dataset.ocAppearedAt;
      dom.dataset.ocPartTs = String(partTs);
      const ctxBtn = dom.querySelector?.(":scope > .chat-used-context-label > .monaco-button");
      if (ctxBtn) ctxBtn.dataset.ocAppearedAt = String(partTs);
    }
    const subItems = dom.querySelectorAll?.(OC_SUB_ITEM_SELECTOR) ?? [];
    if (subItems.length > 0) {
      if (!dom.matches?.(OC_SUB_ITEM_SELECTOR) || dom.matches?.(OC_HOVER_CONTAINER_EXCLUDE)) {
        delete dom.dataset.ocAppearedAt;
      } else {
        dom.dataset.ocAppearedAt = String(partTs);
      }
      for (let sIdx = 0; sIdx < subItems.length; sIdx++) {
        const sub = subItems[sIdx];
        const subTs = Number(sub.dataset.ocAppearedAt) || ocCacheBlockTime(ownerId + ":" + i + ":sub:" + sIdx, partTs);
        if (sub.tagName === "DETAILS") {
          const sum = sub.querySelector?.(":scope > summary");
          if (sum && !sum.dataset.ocAppearedAt) sum.dataset.ocAppearedAt = String(subTs);
          if (sub.matches?.(OC_HOVER_CONTAINER_EXCLUDE) || sub.open) delete sub.dataset.ocAppearedAt;
          else sub.dataset.ocAppearedAt = String(subTs);
        } else if (!sub.dataset.ocAppearedAt) {
          sub.dataset.ocAppearedAt = String(subTs);
        }
      }
    } else if (dom.matches?.(OC_HOVER_CONTAINER_EXCLUDE)) {
      delete dom.dataset.ocAppearedAt;
    } else if ((dom.textContent || "").trim().length > 0 || dom.matches?.(OC_SUB_ITEM_SELECTOR)) {
      dom.dataset.ocAppearedAt = String(partTs);
    } else {
      delete dom.dataset.ocAppearedAt;
    }
  }
  ocStampDisclosureAndBatches(templateData.value, ownerId, baseTs);
}

function ocStampChatRequestTimestamps(element, templateData) {
  if (!templateData?.rowContainer || !element) return;
  const reqTs = typeof element.requestTimestamp === "number" && element.requestTimestamp > 0 ? element.requestTimestamp : Date.now();
  const ownerId = "req:" + String(element.id || reqTs);
  templateData.rowContainer.dataset.ocRowTs = String(reqTs);
  templateData.rowContainer.dataset.ocOwnerId = ownerId;
  delete templateData.rowContainer.dataset.ocAppearedAt;
  if (templateData.header) {
    delete templateData.header.dataset.ocAppearedAt;
    const headerUser = templateData.header.querySelector?.(".user") || null;
    if (headerUser) delete headerUser.dataset.ocAppearedAt;
  }
  if (templateData.value) {
    delete templateData.value.dataset.ocAppearedAt;
    const children = templateData.value.children;
    for (let i = 0; i < children.length; i++) {
      const ch = children[i];
      if (!ch?.dataset) continue;
      const bubble = ch.classList?.contains("chat-request-bubble") ? ch : ch.querySelector?.(".chat-request-bubble");
      if (bubble?.dataset) bubble.dataset.ocAppearedAt = String(reqTs);
      if (ch.classList?.contains("chat-markdown-part") || ch.classList?.contains("rendered-markdown") || ch.querySelector?.(".rendered-markdown")) {
        if (ch !== bubble) delete ch.dataset.ocAppearedAt;
        ocStampMarkdownBlocks(ch, ownerId, i, void 0, reqTs, true, true);
      } else if (ch.matches?.(OC_HOVER_CONTAINER_EXCLUDE)) {
        delete ch.dataset.ocAppearedAt;
      } else {
        ch.dataset.ocAppearedAt = String(reqTs);
      }
    }
  }
  const reqMds = templateData.value?.querySelectorAll?.(".rendered-markdown") ?? [];
  for (let m = 0; m < reqMds.length; m++) {
    reqMds[m].dataset.ocAppearedAt = String(reqTs);
  }
  if (templateData.requestTimestampContainer?.dataset) {
    delete templateData.requestTimestampContainer.dataset.ocAppearedAt;
  }
  const atts = templateData.rowContainer.querySelectorAll?.(".chat-attached-context-attachment, .oc-pasted-chip") ?? [];
  for (let a = 0; a < atts.length; a++) {
    if (atts[a]?.dataset) atts[a].dataset.ocAppearedAt = String(reqTs);
  }
}

function ocMeasureHoverTargetRect(doc, targetEl) {
  if (!targetEl || typeof targetEl.getBoundingClientRect !== "function") return null;
  const box = targetEl.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  if (targetEl.matches?.(OC_HOVER_BOX_CARDS)) {
    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height, hitLeft: box.left };
  }
  try {
    const rng = doc.createRange();
    const subList = targetEl.tagName === "LI" ? targetEl.querySelector?.(":scope > ul, :scope > ol") : null;
    if (subList) {
      rng.setStart(targetEl, 0);
      rng.setEndBefore(subList);
    } else {
      rng.selectNodeContents(targetEl);
    }
    const tr = rng.getBoundingClientRect();
    if (tr.width > 0 && tr.height > 0) {
      const isLi = targetEl.tagName === "LI";
      const left = isLi ? Math.min(box.left, tr.left) - 18 : Math.max(box.left, tr.left - 2);
      const hitLeft = isLi ? Math.min(box.left, tr.left) - 28 : left;
      const right = Math.min(box.right, tr.right + 4);
      const top = Math.max(box.top, tr.top - 2);
      const bottom = Math.min(box.bottom, tr.bottom + 2);
      if (right > left && bottom > top) {
        return { left, right, top, bottom, width: right - left, height: bottom - top, hitLeft };
      }
    }
  } catch {}
  const hitLeft = targetEl.tagName === "LI" ? box.left - 28 : box.left;
  return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height, hitLeft };
}

function installOcChatHoverTime(doc) {
  if (!doc || OC_CHAT_HOVER_DOCS.has(doc)) return;
  OC_CHAT_HOVER_DOCS.add(doc);
  const st = doc.createElement("style");
  st.id = "oc-chat-hover-second-time-style";
  st.textContent = [
    ".oc-chat-hover-time-badge { position: fixed; pointer-events: none !important; z-index: 2147483640; height: 20px; line-height: 18px; padding: 0 6px; border-radius: 4px; font-family: var(--monaco-monospace-font, Consolas, monospace); font-variant-numeric: tabular-nums; font-size: 11px; letter-spacing: 0.2px; white-space: nowrap; box-sizing: border-box; opacity: 0; visibility: hidden; transition: opacity 85ms ease; background: color-mix(in srgb, var(--vscode-editorWidget-background, #252526) 95%, transparent); color: var(--vscode-descriptionForeground, #9da5b4); border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.35)); box-shadow: 0 2px 8px rgba(0,0,0,0.28); }",
    ".oc-chat-hover-time-badge.visible { opacity: 1 !important; visibility: visible !important; }",
    ".interactive-item-container .oc-chat-time-hovered { border-radius: 3px; box-shadow: -2px 0 0 0 color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 60%, transparent); }",
    ".interactive-item-container.interactive-request .value .rendered-markdown.oc-chat-time-hovered { box-shadow: 0 0 0 1px color-mix(in srgb, var(--vscode-focusBorder, #007fd4) 50%, transparent); }",
    ".chat-response-elapsed.allde-timing-swap { position: relative; display: inline-grid; align-items: center; overflow: hidden; vertical-align: middle; cursor: default; }",
    ".chat-response-elapsed.allde-timing-swap > .allde-timing-default, .chat-response-elapsed.allde-timing-swap > .allde-timing-completed { grid-area: 1 / 1; white-space: nowrap; overflow: hidden; transition: opacity 180ms cubic-bezier(0.22, 1, 0.36, 1), transform 180ms cubic-bezier(0.22, 1, 0.36, 1), max-width 220ms cubic-bezier(0.22, 1, 0.36, 1); }",
    ".chat-response-elapsed.allde-timing-swap > .allde-timing-default { opacity: 1; transform: translateY(0); max-width: 160px; }",
    ".chat-response-elapsed.allde-timing-swap > .allde-timing-completed { opacity: 0; transform: translateY(6px); max-width: 0; pointer-events: none; font-variant-numeric: tabular-nums; }",
    ".chat-response-elapsed.allde-timing-swap:hover > .allde-timing-default, .chat-response-elapsed.allde-timing-swap:focus-visible > .allde-timing-default { opacity: 0; transform: translateY(-6px); max-width: 0; }",
    ".chat-response-elapsed.allde-timing-swap:hover > .allde-timing-completed, .chat-response-elapsed.allde-timing-swap:focus-visible > .allde-timing-completed { opacity: 1; transform: translateY(0); max-width: 220px; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
  const badge = doc.createElement("div");
  badge.className = "oc-chat-hover-time-badge";
  (doc.querySelector?.(".monaco-workbench") || doc.body || doc.documentElement).appendChild(badge);
  const win = doc.defaultView || globalThis;
  let currentEl = null;
  let hoverRaf = 0;
  let pendingHover = null;
  let cachedHit = null;
  let cachedStamp = "";
  let cachedRect = null;
  let cachedRowRect = null;
  let cachedAt = 0;

  const clearMeasureCache = () => {
    cachedHit = null;
    cachedStamp = "";
    cachedRect = null;
    cachedRowRect = null;
    cachedAt = 0;
  };

  const cancelHoverRaf = () => {
    if (hoverRaf && typeof win.cancelAnimationFrame === "function") {
      win.cancelAnimationFrame(hoverRaf);
      hoverRaf = 0;
    }
    pendingHover = null;
  };

  const hideBadge = () => {
    clearMeasureCache();
    if (currentEl) {
      currentEl.classList.remove("oc-chat-time-hovered");
      currentEl = null;
    }
    badge.classList.remove("visible");
  };

  const resolveHoverItem = (rawTarget, clientX, clientY) => {
    const targetEl = rawTarget?.nodeType === 1 ? rawTarget : rawTarget?.parentElement;
    if (!targetEl || typeof targetEl.closest !== "function") return null;
    const row = targetEl.closest(".interactive-item-container");
    if (!row) return null;
    if (row.getAttribute("aria-hidden") === "true" && row.parentElement?.classList?.contains("chat-transcript-progress")) return null;
    // allde-hover-time-scope-20261226: 仅针对对话内部内容（正文、工具/思考、附件及内部任务卡），不作用于底栏、用量胶囊、计时器、头像栏与外部控件
    if (targetEl.closest(".chat-footer-toolbar, .chat-footer-details, .allde-run-clock, .allde-usage-pill, .chat-request-timestamp-container, .header, .checkpoint-container, .checkpoint-restore-container, .chat-feedback-survey-widget, .chat-followups, .monaco-toolbar")) return null;
    if (!targetEl.closest(".value, .oc-reply-task-slot, .oc-reply-task-card, .chat-attached-context")) return null;
    // Monaco renders filenames as <a class="label-name"> without href. Skip that
    // decoration so the filename and icon resolve to the same enclosing action.
    if (targetEl.closest("input,textarea,select,[contenteditable=true]")) return null;
    const action = targetEl.closest("button, a[href], a:not(.label-name), [role=button], [role=link]");
    // The disclosure itself belongs to the timed header, unlike Review/Copy/Retry.
    if (action && !action.matches(OC_LAZY_STAMP_SELECTOR) && !action.matches(".oc-chat-changes-header > .oc-chat-changes-toggle, .oc-art-html-card > .oc-art-html-head")) return null;
    // Lazy-stamp any newly morphed markdown block under cursor during live streaming
    const mdParent = targetEl.closest(".interactive-response .rendered-markdown");
    if (mdParent?.dataset.ocOwnerKey && targetEl !== mdParent) {
      let cur = targetEl;
      while (cur && cur.parentElement !== mdParent) cur = cur.parentElement;
      if (cur && cur.parentElement === mdParent && !cur.dataset.ocAppearedAt && ocIsMarkdownBlockChild(cur)) {
        const idx = Array.prototype.indexOf.call(mdParent.children, cur);
        const ownerKey = mdParent.dataset.ocOwnerKey || mdParent.parentElement?.dataset?.ocOwnerKey || ((row.dataset.ocOwnerId || "resp") + ":md");
        const pTs = Number(mdParent.dataset.ocPartTs || mdParent.parentElement?.dataset?.ocPartTs || row.dataset.ocRowTs) || Date.now();
        const streaming = (mdParent.dataset.ocStreaming || mdParent.parentElement?.dataset?.ocStreaming) === "1";
        const blkArr = Array.isArray(mdParent._ocBlockTimes) ? mdParent._ocBlockTimes : mdParent.parentElement?._ocBlockTimes;
        const lstMap = mdParent._ocListTimes || mdParent.parentElement?._ocListTimes;
        const expBT = Array.isArray(blkArr) && typeof blkArr[idx] === "number" && blkArr[idx] > 0 ? blkArr[idx] : 0;
        const bKey = ownerKey + ":md:" + idx;
        const bTs = expBT ? (OC_CHAT_BLOCK_TIME_CACHE.set(bKey, expBT), expBT) : ocCacheBlockTime(bKey, streaming ? Date.now() : pTs);
        if (cur.tagName === "UL" || cur.tagName === "OL") {
          const lis = cur.querySelectorAll?.("li") ?? [];
          if (lis.length) {
            const liArr = lstMap && Array.isArray(lstMap[idx]) ? lstMap[idx] : null;
            for (let liIdx = 0; liIdx < lis.length; liIdx++) {
              if (!lis[liIdx].dataset.ocAppearedAt) {
                const expLi = liArr && typeof liArr[liIdx] === "number" && liArr[liIdx] > 0 ? liArr[liIdx] : 0;
                const liKey = bKey + ":li:" + liIdx;
                const liTs = expLi ? (OC_CHAT_BLOCK_TIME_CACHE.set(liKey, expLi), expLi) : ocCacheBlockTime(liKey, streaming ? Date.now() : bTs);
                lis[liIdx].dataset.ocAppearedAt = String(liTs);
              }
            }
          } else {
            cur.dataset.ocAppearedAt = String(bTs);
          }
        } else if (cur.tagName === "DETAILS") {
          const sum = cur.querySelector?.(":scope > summary");
          if (sum && !sum.dataset.ocAppearedAt) sum.dataset.ocAppearedAt = String(bTs);
          if (!cur.open) cur.dataset.ocAppearedAt = String(bTs);
        } else {
          cur.dataset.ocAppearedAt = String(bTs);
        }
      }
    }
    // Pending steps and old cards must not inherit the reply's timestamp.
    const taskStep = targetEl.closest(".oc-reply-task-item");
    if (taskStep && !taskStep.dataset.ocAppearedAt) return null;
    let hit = taskStep || targetEl.closest("[data-oc-appeared-at]");
    while (hit && row.contains(hit) && hit.matches?.(OC_HOVER_CONTAINER_EXCLUDE)) {
      hit = hit.parentElement?.closest?.("[data-oc-appeared-at]") || null;
    }
    let inheritedTs = 0;
    if (!hit || !row.contains(hit) || hit.matches(".chat-thinking-item, .chat-tool-invocation-part, .chat-question-carousel-container")) {
      const leaf = targetEl.closest(OC_LAZY_STAMP_SELECTOR);
      if (leaf && row.contains(leaf) && (!hit || !row.contains(hit) || hit.contains(leaf)) && !leaf.matches(OC_HOVER_CONTAINER_EXCLUDE)) {
        // Late-mounted tool details inherit their nearest tool/step time, not the
        // time of this mousemove. Do not persist a fallback over a later real stamp.
        const source = leaf.closest("[data-oc-appeared-at], [data-oc-part-ts]");
        inheritedTs = Number(source?.dataset.ocAppearedAt) || Number(source?.dataset.ocPartTs) || Number(row.dataset.ocRowTs);
        hit = leaf;
      }
    }
    if (!hit || !row.contains(hit)) return null;
    if ((hit.textContent || "").trim().length === 0 && !hit.matches?.("hr, img, video, canvas, svg, .rendered-markdown > .code, .interactive-result-code-block, .oc-artifact-card, .oc-chat-artifact, .oc-art-frameless-media, .oc-activity-inline-visual, .chat-attached-context-attachment")) return null;
    const ts = inheritedTs || Number(hit.dataset.ocAppearedAt);
    if (!Number.isFinite(ts) || ts <= 0) return null;
    const now = Date.now();
    const stampKey = `${ts}:${row.dataset.ocStreaming || ""}`;
    let rect;
    let rowRect;
    if (hit === cachedHit && stampKey === cachedStamp && cachedRect && cachedRowRect && now - cachedAt < 180) {
      rect = cachedRect;
      rowRect = cachedRowRect;
    } else {
      rect = ocMeasureHoverTargetRect(doc, hit);
      if (!rect) return null;
      rowRect = row.getBoundingClientRect();
      cachedHit = hit;
      cachedStamp = stampKey;
      cachedRect = rect;
      cachedRowRect = rowRect;
      cachedAt = now;
    }
    // Reject hovers over blank horizontal/vertical whitespace outside the actual rendered content bounds
    if (Number.isFinite(clientX) && Number.isFinite(clientY)) {
      const minX = (typeof rect.hitLeft === "number" ? rect.hitLeft : rect.left) - 10;
      if (clientX < minX || clientX > rect.right + 18 || clientY < rect.top - 6 || clientY > rect.bottom + 6) {
        return null;
      }
    }
    return { hit, row, ts, rect, rowRect };
  };

  const runHoverUpdate = (target, clientX, clientY) => {
    const res = resolveHoverItem(target, clientX, clientY);
    if (!res) {
      hideBadge();
      return;
    }
    const { hit, row, ts, rect: r, rowRect } = res;
    if (badge.parentElement === doc.body) {
      const wb = row.closest(".monaco-workbench");
      if (wb && win.getComputedStyle?.(wb)?.transform === "none") {
        wb.appendChild(badge);
      }
    }
    const label = ocFormatSecondTimestamp(ts, false);
    if (!label) {
      hideBadge();
      return;
    }
    let bw = badge._ocCachedWidth || 62;
    if (badge.textContent !== label) {
      badge.textContent = label;
      bw = Math.max(58, badge.offsetWidth || 62);
      badge._ocCachedWidth = bw;
    }
    if (currentEl !== hit) {
      if (currentEl) currentEl.classList.remove("oc-chat-time-hovered");
      currentEl = hit;
      currentEl.classList.add("oc-chat-time-hovered");
    }
    const bh = 20;
    const vw = win.innerWidth || 1920;
    const vh = win.innerHeight || 1080;
    let left;
    // Place right beside the hovered content's tight right edge when space allows;
    // if flush to the right edge of the pane/window, place beside its left edge;
    // otherwise tuck cleanly at the right edge of the content.
    if (r.right + bw + 10 <= vw && (r.right + bw + 4 <= rowRect.right + 4 || vw - rowRect.right >= bw + 8)) {
      left = Math.round(r.right + 6);
    } else if (r.left >= bw + 10 && rowRect.left >= bw + 6) {
      left = Math.round(r.left - bw - 6);
    } else {
      left = Math.round(Math.max(6, Math.min(vw - bw - 6, r.right - bw - 4)));
    }
    let rawTop;
    if (r.height <= 36) {
      rawTop = r.top + (r.height - bh) / 2;
    } else if (r.height <= 88 && r.top >= 4) {
      rawTop = r.top + 2;
    } else {
      rawTop = Math.max(r.top + 2, Math.min(r.bottom - bh - 2, clientY - bh / 2));
    }
    const top = Math.round(Math.max(4, Math.min(vh - bh - 4, rawTop)));
    if (Math.abs(clientY - (top + bh / 2)) > Math.max(96, r.height + 16)) {
      hideBadge();
      return;
    }
    badge.style.left = left + "px";
    badge.style.top = top + "px";
    badge.classList.add("visible");
  };

  const updateAtEvent = (e) => {
    if ((typeof e.buttons === "number" && e.buttons !== 0) || globalThis.__ocSashDragging > 0) {
      cancelHoverRaf();
      hideBadge();
      return;
    }
    const targetEl = e.target?.nodeType === 1 ? e.target : e.target?.parentElement;
    if (!currentEl && !targetEl?.closest?.(".interactive-item-container")) {
      cancelHoverRaf();
      return;
    }
    if (typeof win.requestAnimationFrame !== "function") {
      runHoverUpdate(e.target, e.clientX, e.clientY);
      return;
    }
    pendingHover = { target: e.target, clientX: e.clientX, clientY: e.clientY };
    if (!hoverRaf) {
      hoverRaf = win.requestAnimationFrame(() => {
        hoverRaf = 0;
        const p = pendingHover;
        pendingHover = null;
        if (p) runHoverUpdate(p.target, p.clientX, p.clientY);
      });
    }
  };

  const onInterrupt = () => {
    cancelHoverRaf();
    hideBadge();
  };

  doc.addEventListener(win.PointerEvent ? "pointermove" : "mousemove", updateAtEvent, { capture: true, passive: true });
  doc.addEventListener("scroll", onInterrupt, { capture: true, passive: true });
  doc.addEventListener("mousedown", onInterrupt, { capture: true, passive: true });
  doc.addEventListener("mouseleave", onInterrupt, { passive: true });
}

const ocLiveProgressTracker = /* @__PURE__ */ new Map();
// live-bind: 终端命令实时进度缓存（command_id → 扩展 allde.terminal.liveProgress 返回的进度和状态）。命令结束后不再拉取。
const ocTermLiveCache = /* @__PURE__ */ new Map();
function ocTermLiveGet(commandService, cmdId, minGapMs) {
  let e = ocTermLiveCache.get(cmdId);
  if (!e) {
    e = { data: void 0, at: 0, busy: false, final: false, unsupported: false };
    ocTermLiveCache.set(cmdId, e);
    if (ocTermLiveCache.size > 200) ocTermLiveCache.delete(ocTermLiveCache.keys().next().value);
  }
  const t = Date.now();
  if (!e.final && !e.busy && !e.unsupported && commandService && t - e.at >= (minGapMs || 600)) {
    e.busy = true;
    e.at = t;
    Promise.resolve(commandService.executeCommand("allde.terminal.liveProgress", cmdId)).then((r) => {
      if (!r || typeof r !== "object") return;
      if (r.status === "gone") {
        if (e.data && e.data.status === "running") e.data = { ...e.data, status: "ended", eta: "", endedAt: Date.now() };
        else if (!e.data) e.data = { status: "gone" };
        e.final = true;
      } else {
        e.data = r;
        if (r.status !== "running") e.final = true;
      }
    }, () => { e.unsupported = true; }).finally(() => { e.busy = false; });
  }
  return e.data;
}
function ocFmtElapsedSec(ms) { const s = Math.max(0, Math.floor((ms || 0) / 1000)), m = Math.floor(s / 60), r = s % 60; return m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`; }
function ensureAllDeLiveProgressCss(doc) {
  if (!doc || !doc.head || doc.getElementById("allde-live-progress-slot-css")) return;
  const st = doc.createElement("style");
  st.id = "allde-live-progress-slot-css";
  st.textContent = [
    ".oc-reply-live-progress-slot { display: none; margin: 6px 0 2px 0; transition: margin 380ms ease; }",
    ".oc-reply-live-progress-slot.has-progress { display: flex; flex-direction: column; gap: 6px; }",
    ".oc-reply-live-progress-slot.is-fading-out { margin: 0 !important; }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget { margin: 0 !important; padding: 8px 11px; border-radius: 8px; border: 1px solid var(--vscode-widget-border, rgba(128,128,128,0.22)); background: var(--vscode-editorWidget-background, rgba(128,128,128,0.06)); max-width: 560px; max-height: 120px; overflow: hidden; opacity: 1; transform: translateY(0); transition: opacity 380ms ease, max-height 420ms ease, padding 420ms ease, border-width 420ms ease, transform 380ms ease; }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.is-fading-out { opacity: 0; max-height: 0; padding-top: 0 !important; padding-bottom: 0 !important; border-width: 0 !important; transform: translateY(-4px); pointer-events: none; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-top { display: flex; align-items: center; gap: 6px; font-size: 12px; line-height: 1.35; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-ico { font-size: 13px; flex: 0 0 auto; color: var(--vscode-progressBar-background, #0078d4); }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-completed .oc-vsc-prog-ico { color: var(--vscode-testing-iconPassed, #22c55e); }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-error .oc-vsc-prog-ico { color: var(--vscode-testing-iconFailed, #f85149); }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-title { font-weight: 500; color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; min-width: 0; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-meta, .oc-reply-live-progress-slot .oc-vsc-prog-clock { font-size: 11px; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; flex: 0 0 auto; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-track { margin-top: 6px; height: 4px; border-radius: 999px; background: rgba(128,128,128,0.18); overflow: hidden; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-fill { height: 100%; border-radius: 999px; background: var(--vscode-progressBar-background, #0078d4); width: 0%; transition: width 180ms ease-out, background-color 180ms ease; }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-fill.is-indeterminate { width: 32%; animation: ocVscIndet 1.2s ease-in-out infinite; }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-completed .oc-vsc-prog-fill { background: var(--vscode-testing-iconPassed, #22c55e); }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-error .oc-vsc-prog-fill { background: var(--vscode-testing-iconFailed, #f85149); }",
    ".oc-reply-live-progress-slot .oc-vsc-prog-msg { margin-top: 5px; font-size: 11px; color: var(--vscode-descriptionForeground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-ended .oc-vsc-prog-ico { color: var(--vscode-descriptionForeground); }",
    ".oc-reply-live-progress-slot .oc-vsc-progress-widget.state-ended .oc-vsc-prog-fill { background: rgba(128,128,128,0.5); }",
    "@keyframes ocVscIndet { 0% { transform: translateX(-110%); } 100% { transform: translateX(340%); } }"
  ].join("\n");
  doc.head.appendChild(st);
}
var ChatListItemRenderer = class extends Disposable {
  constructor(editorOptions2, rendererOptions, delegate, overflowWidgetsDomNode, viewModel, instantiationService, configService, logService, contextKeyService, themeService, commandService, hoverService, chatWidgetService, chatEntitlementService, chatService, chatBranchService, accessibilitySignalService, accessibilityService, environmentService, telemetryService) {
    super();
    this.rendererOptions = rendererOptions;
    this.delegate = delegate;
    this.viewModel = viewModel;
    this.instantiationService = instantiationService;
    this.configService = configService;
    this.logService = logService;
    this.contextKeyService = contextKeyService;
    this.themeService = themeService;
    this.commandService = commandService;
    if (commandService?.executeCommand) {
      globalThis.__ocOpenAiBusSession ??= (targetSpec) => commandService.executeCommand("allde.aiBus.openSession", targetSpec);
    }
    this.hoverService = hoverService;
    this.chatWidgetService = chatWidgetService;
    this.chatEntitlementService = chatEntitlementService;
    this.chatService = chatService;
    this.chatBranchService = chatBranchService;
    this.accessibilitySignalService = accessibilitySignalService;
    this.accessibilityService = accessibilityService;
    this.environmentService = environmentService;
    this.telemetryService = telemetryService;
    this.codeBlocksByResponseId = /* @__PURE__ */ new Map();
    this.codeBlocksByEditorUri = new ResourceMap();
    this.fileTreesByResponseId = /* @__PURE__ */ new Map();
    this.focusedFileTreesByResponseId = /* @__PURE__ */ new Map();
    this.templateDataByRequestId = /* @__PURE__ */ new Map();
    this.responseTemplateDataByRequestId = /* @__PURE__ */ new Map();
    this.stickyScrollTemplateDataByRequestId = /* @__PURE__ */ new Map();
    this.hoveredRequestBubbleByRequestId = /* @__PURE__ */ new Map();
    this.stickyScrollSourceWidthRatioByRequestId = /* @__PURE__ */ new Map();
    this.appliedStickyScrollWidthRatioByBubble = /* @__PURE__ */ new WeakMap();
    this.stickyScrollSourceRangesByRequestId = /* @__PURE__ */ new Map();
    this.stickyScrollRequestContentById = /* @__PURE__ */ new Map();
    this.pendingStickyScrollSourceRangeRefresh = this._register(new MutableDisposable());
    this.pendingStickyScrollStateRefresh = this._register(new MutableDisposable());
    this.templateDataByRow = /* @__PURE__ */ new WeakMap();
    /** Track pending question carousels by session resource for auto-skip on chat submission */
    this.pendingQuestionCarousels = new ResourceMap();
    this._notifiedQuestionCarousels = /* @__PURE__ */ new Set();
    this.workingProgressConfirmationEndListeners = /* @__PURE__ */ new WeakSet();
    this._onDidClickFollowup = this._register(new Emitter());
    this.onDidClickFollowup = this._onDidClickFollowup.event;
    this._onDidClickRerunWithAgentOrCommandDetection = this._register(new Emitter());
    this.onDidClickRerunWithAgentOrCommandDetection = this._onDidClickRerunWithAgentOrCommandDetection.event;
    this._onDidClickRequest = this._register(new Emitter());
    this.onDidClickRequest = this._onDidClickRequest.event;
    this._onDidRerender = this._register(new Emitter());
    this.onDidRerender = this._onDidRerender.event;
    this._onDidDispose = this._register(new Emitter());
    this.onDidDispose = this._onDidDispose.event;
    this._onDidFocusOutside = this._register(new Emitter());
    this.onDidFocusOutside = this._onDidFocusOutside.event;
    this._onDidChangeItemHeight = this._register(new Emitter());
    this.onDidChangeItemHeight = this._onDidChangeItemHeight.event;
    this._onDidUpdateViewModel = this._register(new Emitter());
    this._currentLayoutWidth = observableValue(this, 0);
    this._isVisible = true;
    this._onDidChangeVisibility = this._register(new Emitter());
    /** Whether we have already logged the incremental-rendering telemetry event for this renderer instance. */
    this._incrementalRenderingTelemetryLogged = false;
    /**
     * Prevents re-announcement of already rendered chat progress
     * by screen readers
     */
    this._announcedToolProgressKeys = /* @__PURE__ */ new Set();
    this.chatContentMarkdownRenderer = this.instantiationService.createInstance(ChatContentMarkdownRenderer);
    this.markdownDecorationsRenderer = this._register(this.instantiationService.createInstance(ChatMarkdownDecorationsRenderer));
    this._editorPool = this._register(this.instantiationService.createInstance(EditorPool, editorOptions2, delegate, overflowWidgetsDomNode, true));
    this._toolEditorPool = this._register(this.instantiationService.createInstance(EditorPool, editorOptions2, delegate, overflowWidgetsDomNode, true));
    this._diffEditorPool = this._register(this.instantiationService.createInstance(DiffEditorPool, editorOptions2, delegate, overflowWidgetsDomNode, true));
    this._treePool = this._register(this.instantiationService.createInstance(TreePool, this._onDidChangeVisibility.event));
    this._contentReferencesListPool = this._register(this.instantiationService.createInstance(CollapsibleListPool, this._onDidChangeVisibility.event, void 0, void 0));
    this._inlineTextModels = this._register(this.instantiationService.createInstance(InlineTextModelCollection));
    this._register(this.instantiationService.createInstance(ChatCodeBlockContentProvider));
    this._register(this.chatService.onDidSubmitRequest((e) => {
      const carousels = this.pendingQuestionCarousels.get(e.chatSessionResource);
      if (carousels) {
        for (const carousel of carousels) {
          carousel.skip();
        }
        carousels.clear();
      }
    }));
    this._register(this.configService.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("chat.autoReply" /* AutoReply */) && this.configService.getValue("chat.autoReply" /* AutoReply */)) {
        for (const [, carousels] of this.pendingQuestionCarousels) {
          for (const carousel of carousels) {
            carousel.skip();
          }
          carousels.clear();
        }
      }
    }));
    this._ocActiveTaskTemplates = /* @__PURE__ */ new Set();
    this._ocExpandedTaskIds = /* @__PURE__ */ new Set();
    this._ocPinnedTaskSyncRaf = 0;
    const schedulePinnedSync = () => this.scheduleSyncAllDePinnedTaskBars();
    if (typeof this.delegate?.onDidScroll === "function") {
      this._register(this.delegate.onDidScroll(schedulePinnedSync));
    }
    if (this.delegate?.container) {
      this._register(addDisposableListener(this.delegate.container, "scroll", schedulePinnedSync, { capture: true, passive: true }));
    }
    this._register(toDisposable(() => {
      if (this._ocPinnedTaskSyncRaf) {
        const win = this.delegate?.container?.ownerDocument?.defaultView || globalThis;
        if (typeof win.cancelAnimationFrame === "function") win.cancelAnimationFrame(this._ocPinnedTaskSyncRaf);
        this._ocPinnedTaskSyncRaf = 0;
      }
    }));
    const ocBridgeListeners = globalThis.__ocBridgeTasksListeners ??= /* @__PURE__ */ new Set();
    const ocOnBridgeTasks = () => {
      for (const tpl of [...this._ocActiveTaskTemplates]) {
        if (tpl.currentElement && isResponseVM(tpl.currentElement)) {
          this.updateAllDeReplyTaskBar(tpl.currentElement, tpl);
        }
      }
    };
    ocBridgeListeners.add(ocOnBridgeTasks);
    this._register(toDisposable(() => ocBridgeListeners.delete(ocOnBridgeTasks)));
  }
  static {
    this.ID = "item";
  }
  set pendingDragController(controller) {
    this._pendingDragController = controller;
  }
  updateOptions(options3) {
    this.rendererOptions = { ...this.rendererOptions, ...options3 };
  }
  get templateId() {
    return ChatListItemRenderer.ID;
  }
  editorsInUse() {
    return Iterable.concat(this._editorPool.inUse(), this._toolEditorPool.inUse());
  }
  traceLayout(method, message) {
    if (forceVerboseLayoutTracing) {
      this.logService.info(`ChatListItemRenderer#${method}: ${message}`);
    } else {
      this.logService.trace(`ChatListItemRenderer#${method}: ${message}`);
    }
  }
  fireItemHeightChange(template2, measuredHeight) {
    if (!template2.currentElement || !template2.rowContainer.isConnected) {
      return;
    }
    if (findParentWithClass(template2.rowContainer, "monaco-tree-sticky-row")) {
      return;
    }
    if (isRequestVM(template2.currentElement) && !(globalThis.__ocSashDragging > 0)) {
      this.scheduleStickyScrollSourceRangeRefresh();
    }
    const height = measuredHeight ?? template2.rowContainer.getBoundingClientRect().height;
    if (height === 0 || !height) {
      return;
    }
    const normalizedHeight = Math.ceil(height);
    const element = template2.currentElement;
    const update = reconcileChatItemHeight(
      normalizedHeight,
      element.currentRenderedHeight,
      element === this._elementBeingRendered,
      template2.allocatedHeight
    );
    element.currentRenderedHeight = update.nextRenderedHeight;
    if (update.kind === "fire") {
      this._onDidChangeItemHeight.fire({ element, height: update.height });
    } else if (update.kind === "scheduleInitial") {
      const scheduledHeight = update.height;
      scheduleAtNextAnimationFrame(getWindow(template2.rowContainer), () => {
        if (template2.currentElement !== element || element.currentRenderedHeight !== scheduledHeight) {
          return;
        }
        this._onDidChangeItemHeight.fire({ element, height: scheduledHeight });
      });
    } else if (update.kind === "deferReMeasure") {
      scheduleAtNextAnimationFrame(getWindow(template2.rowContainer), () => {
        if (template2.currentElement === element && element !== this._elementBeingRendered) {
          this.fireItemHeightChange(template2);
        }
      });
    }
  }
  /**
   * Compute a rate to render at in words/s.
   */
  getProgressiveRenderRate(element) {
    let Rate;
    ((Rate2) => {
      Rate2[Rate2["Min"] = 40] = "Min";
      Rate2[Rate2["Max"] = 2e3] = "Max";
    })(Rate || (Rate = {}));
    const minAfterComplete = 80;
    const rate = element.contentUpdateTimings?.impliedWordLoadRate;
    if (element.isComplete) {
      if (typeof rate === "number") {
        return clamp(rate, minAfterComplete, 2e3 /* Max */);
      } else {
        return minAfterComplete;
      }
    }
    if (typeof rate === "number") {
      return clamp(rate, 40 /* Min */, 2e3 /* Max */);
    }
    return 8;
  }
  getCodeBlockInfosForResponse(response) {
    const codeBlocks = this.codeBlocksByResponseId.get(response.id);
    return codeBlocks ?? [];
  }
  getStickyScrollSourceRange(element, defaultRange) {
    if (!isRequestVM(element) || this.isSystemInitiatedRequestVM(element) || !!element.confirmation || !this.requestHasStickyScrollContent(element)) {
      return void 0;
    }
    const sourceRange = this.stickyScrollSourceRangesByRequestId.get(element.id);
    if (sourceRange) {
      return sourceRange;
    }
    return this.stickyScrollSourceRangesByRequestId.has(element.id) ? void 0 : { ...defaultRange, estimated: true };
  }
  refreshStickyScrollSourceRanges(invalidateRejected = false) {
    if (!this.delegate.isStickyScrollEnabled()) {
      this.stickyScrollSourceRangesByRequestId.clear();
      this.stickyScrollSourceWidthRatioByRequestId.clear();
      return;
    }
    if (invalidateRejected) {
      for (const [requestId, sourceRange] of this.stickyScrollSourceRangesByRequestId) {
        if (sourceRange === null) {
          this.stickyScrollSourceRangesByRequestId.delete(requestId);
        }
      }
    }
    for (const templateData of this.templateDataByRequestId.values()) {
      if (isRequestVM(templateData.currentElement)) {
        this.updateStickyScrollSourceRange(templateData.currentElement, templateData);
      }
    }
    for (const templateData of this.stickyScrollTemplateDataByRequestId.values()) {
      if (isRequestVM(templateData.currentElement)) {
        this.updateStickyScrollSourceRange(templateData.currentElement, templateData);
      }
    }
  }
  updateViewModel(viewModel) {
    this.viewModel = viewModel;
    this._announcedToolProgressKeys.clear();
    this._notifiedQuestionCarousels.clear();
    this.codeBlocksByEditorUri.clear();
    this.codeBlocksByResponseId.clear();
    this.fileTreesByResponseId.clear();
    this.focusedFileTreesByResponseId.clear();
    this.responseTemplateDataByRequestId.clear();
    this.templateDataByRequestId.clear();
    this.stickyScrollTemplateDataByRequestId.clear();
    this.hoveredRequestBubbleByRequestId.clear();
    this.stickyScrollSourceWidthRatioByRequestId.clear();
    this.stickyScrollSourceRangesByRequestId.clear();
    this.stickyScrollRequestContentById.clear();
    this._onDidUpdateViewModel.fire();
    this._editorPool.clear();
    this._toolEditorPool.clear();
    this._diffEditorPool.clear();
    this._treePool.clear();
    this._contentReferencesListPool.clear();
  }
  getCodeBlockInfoForEditor(uri5) {
    return this.codeBlocksByEditorUri.get(uri5);
  }
  getFileTreeInfosForResponse(response) {
    const fileTrees = this.fileTreesByResponseId.get(response.id);
    return fileTrees ?? [];
  }
  getLastFocusedFileTreeForResponse(response) {
    const fileTrees = this.fileTreesByResponseId.get(response.id);
    const lastFocusedFileTreeIndex = this.focusedFileTreesByResponseId.get(response.id);
    if (fileTrees?.length && lastFocusedFileTreeIndex !== void 0 && lastFocusedFileTreeIndex < fileTrees.length) {
      return fileTrees[lastFocusedFileTreeIndex];
    }
    return void 0;
  }
  getTemplateDataForRequestId(requestId) {
    if (!requestId) {
      return void 0;
    }
    const templateData = this.templateDataByRequestId.get(requestId);
    if (templateData && templateData.currentElement?.id === requestId) {
      return templateData;
    }
    if (templateData) {
      this.templateDataByRequestId.delete(requestId);
    }
    return void 0;
  }
  setVisible(visible) {
    this._isVisible = visible;
    this._onDidChangeVisibility.fire(visible);
  }
  layout(width2) {
    const newWidth = width2 - (this.rendererOptions.contentHorizontalPadding ?? DEFAULT_CHAT_ITEM_HORIZONTAL_PADDING);
    if (newWidth !== this._currentLayoutWidth.get()) {
      if (globalThis.__ocSashDragging > 0) {
        this._ocDeferredLayoutWidth = width2;
        if (!this._ocSashLayoutListener) {
          this._ocSashLayoutListener = true;
          const onEnd = () => {
            this._ocSashLayoutListener = false;
            const pending = this._ocDeferredLayoutWidth;
            this._ocDeferredLayoutWidth = void 0;
            if (typeof pending === "number") {
              try { this.layout(pending); } catch {}
            }
          };
          globalThis.addEventListener?.("oc-sash-drag-end", onEnd, { once: true });
        }
        return;
      }
      this._currentLayoutWidth.set(newWidth, void 0);
      for (const editor of this._editorPool.inUse()) {
        editor.layout(newWidth);
      }
      for (const toolEditor of this._toolEditorPool.inUse()) {
        toolEditor.layout(newWidth);
      }
      for (const diffEditor of this._diffEditorPool.inUse()) {
        diffEditor.layout(newWidth);
      }
      this.stickyScrollSourceWidthRatioByRequestId.clear();
      this.stickyScrollSourceRangesByRequestId.clear();
      this.scheduleStickyScrollSourceRangeRefresh();
    }
  }
  /**
   * Returns the currently rendered chat item containing the node.
   */
  getElementFromNode(node) {
    let current = node;
    while (current && this.delegate.container.contains(current)) {
      const element = this.templateDataByRow.get(current)?.currentElement;
      if (element) {
        return element;
      }
      current = current.parentElement;
    }
    return void 0;
  }
  renderTemplate(container3) {
    installOcReplyTaskBarStyle(container3.ownerDocument);
    installOcChatHoverTime(container3.ownerDocument);
    const templateDisposables = new DisposableStore();
    const disabledOverlay = append(container3, $55(".chat-row-disabled-overlay"));
    const rowContainer = append(container3, $55(".interactive-item-container"));
    if (this.rendererOptions.renderStyle === "compact") {
      rowContainer.classList.add("interactive-item-compact");
    }
    let headerParent = rowContainer;
    let valueParent = rowContainer;
    let detailContainerParent;
    if (this.rendererOptions.renderStyle === "minimal") {
      rowContainer.classList.add("interactive-item-compact");
      rowContainer.classList.add("minimal");
      const lhsContainer = append(rowContainer, $55(".column.left"));
      const rhsContainer = append(rowContainer, $55(".column.right"));
      headerParent = lhsContainer;
      detailContainerParent = rhsContainer;
      valueParent = rhsContainer;
    }
    const header2 = append(headerParent, $55(".header"));
    const contextKeyService = templateDisposables.add(this.contextKeyService.createScoped(rowContainer));
    const scopedInstantiationService = templateDisposables.add(this.instantiationService.createChild(new ServiceCollection([IContextKeyService, contextKeyService])));
    const requestHover = append(rowContainer, $55(".request-hover"));
    let titleToolbar;
    if (this.rendererOptions.noHeader) {
      header2.classList.add("hidden");
    } else {
      titleToolbar = templateDisposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, requestHover, MenuId.ChatMessageTitle, {
        menuOptions: {
          shouldForwardArgs: true
        },
        toolbarOptions: {
          shouldInlineSubmenu: (submenu) => submenu.actions.length <= 1
        }
      }));
    }
    this.hoverHidden(requestHover);
    const checkpointContainer = append(rowContainer, $55(".checkpoint-container"));
    append(checkpointContainer, $55(".checkpoint-line-left"));
    const checkpointToolbar = templateDisposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, checkpointContainer, MenuId.ChatMessageCheckpoint, {
      actionViewItemProvider: (action, options3) => {
        if (action instanceof MenuItemAction) {
          if (action.item.id === RestoreCheckpointActionId || action.item.id === StartOverActionId) {
            const isStartOver = action.item.id === StartOverActionId;
            const cancelLabel = isStartOver ? localize(12387, null) : localize(12385, null);
            const confirmTooltip = isStartOver ? localize(12388, null) : localize(12386, null);
            return this.instantiationService.createInstance(ChatRestoreCheckpointActionViewItem, action, { hoverDelegate: options3.hoverDelegate }, (context2) => this.discardEditsActionNeedsConfirmation(context2), cancelLabel, confirmTooltip);
          }
          if (action.item.id === ForkConversationActionId) {
            return this.instantiationService.createInstance(ChatForkActionViewItem, action, { hoverDelegate: options3.hoverDelegate });
          }
          return this.instantiationService.createInstance(CodiconActionViewItem, action, { hoverDelegate: options3.hoverDelegate });
        }
        return void 0;
      },
      renderDropdownAsChildElement: true,
      menuOptions: {
        shouldForwardArgs: true
      },
      toolbarOptions: {
        shouldInlineSubmenu: (submenu) => submenu.actions.length <= 1
      }
    }));
    append(checkpointContainer, $55(".checkpoint-line-right"));
    const user = append(header2, $55(".user"));
    const avatarContainer = append(user, $55(".avatar-container"));
    const username = append(user, $55("h3.username"));
    username.tabIndex = 0;
    const detailContainer = append(detailContainerParent ?? user, $55("span.detail-container"));
    const detail2 = append(detailContainer, $55("span.detail"));
    append(detailContainer, $55("span.chat-animated-ellipsis"));
    const allDeReplyTaskSlot = this.rendererOptions.hideReplyTasks ? void 0 : append(valueParent, $55(".oc-reply-task-slot.hidden"));
    const value2 = append(valueParent, $55(".value"));
    const requestTimestampContainer = append(valueParent, $55(".chat-request-timestamp-container"));
    const elementDisposables = templateDisposables.add(new DisposableStore());
    const completedResponseDisclosureDisposables = templateDisposables.add(new DisposableStore());
    const responseTokenStatsHover = templateDisposables.add(new MutableDisposable());
    const allDeUsageHover = templateDisposables.add(new MutableDisposable());
    const allDeCostHover = templateDisposables.add(new MutableDisposable()); // hark-turn-cost-20261214
    const allDeRunClockTimer = templateDisposables.add(new MutableDisposable());
    const allDeReplyTaskDisposables = templateDisposables.add(new DisposableStore());
    const allDeLiveProgressSlot = append(rowContainer, $55(".oc-reply-live-progress-slot"));
    const allDeLiveProgressTimer = templateDisposables.add(new MutableDisposable());
    const allDeRunClock = append(rowContainer, $55(".allde-run-clock"));
    const footerToolbarContainer = append(rowContainer, $55(".chat-footer-toolbar"));
    if (this.rendererOptions.noFooter) {
      footerToolbarContainer.classList.add("hidden");
    }
    const footerToolbar = templateDisposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, footerToolbarContainer, MenuId.ChatMessageFooter, {
      menuOptions: { shouldForwardArgs: true, renderShortTitle: true },
      toolbarOptions: { shouldInlineSubmenu: (submenu) => submenu.actions.length <= 1 },
      actionViewItemProvider: (action, options3) => {
        if (action instanceof MenuItemAction && action.item.id === MarkHelpfulActionId) {
          const animation = upvoteAnimationSettingToEnum(this.configService.getValue("chat.upvoteAnimation"));
          return scopedInstantiationService.createInstance(MenuEntryActionViewItem, action, { ...options3, onClickAnimation: animation });
        }
        return createActionViewItem(scopedInstantiationService, action, options3);
      }
    }));
    const footerDetailsContainer = append(footerToolbar.getElement(), $55(".chat-footer-details"));
    footerDetailsContainer.tabIndex = 0;
    const feedbackSurveyContainer = append(rowContainer, $55(".chat-feedback-survey-widget.hidden"));
    const feedbackSurveyWidget = templateDisposables.add(scopedInstantiationService.createInstance(ChatModelFeedbackSurveyWidget, feedbackSurveyContainer, () => focusChatModelFeedbackSurveyAction(footerToolbar)));
    const checkpointRestoreContainer = append(rowContainer, $55(".checkpoint-restore-container"));
    append(checkpointRestoreContainer, $55(".checkpoint-line-left"));
    const label3 = append(checkpointRestoreContainer, $55("span.checkpoint-label-text"));
    label3.textContent = localize(12393, null);
    const dot = append(checkpointRestoreContainer, $55("span.checkpoint-dot-separator"));
    dot.textContent = "\xB7";
    dot.setAttribute("aria-hidden", "true");
    const checkpointRestoreToolbar = templateDisposables.add(scopedInstantiationService.createInstance(MenuWorkbenchToolBar, checkpointRestoreContainer, MenuId.ChatMessageRestoreCheckpoint, {
      actionViewItemProvider: (action, options3) => {
        if (action instanceof MenuItemAction) {
          return this.instantiationService.createInstance(CodiconActionViewItem, action, { hoverDelegate: options3.hoverDelegate });
        }
        return void 0;
      },
      renderDropdownAsChildElement: true,
      menuOptions: {
        shouldForwardArgs: true
      },
      toolbarOptions: {
        shouldInlineSubmenu: (submenu) => submenu.actions.length <= 1
      }
    }));
    append(checkpointRestoreContainer, $55(".checkpoint-line-right"));
    const agentHover = templateDisposables.add(this.instantiationService.createInstance(ChatAgentHover));
    const hoverContent2 = () => {
      if (isResponseVM(template2.currentElement) && template2.currentElement.agent && !template2.currentElement.agent.isDefault) {
        agentHover.setAgent(template2.currentElement.agent.id);
        return agentHover.domNode;
      }
      return void 0;
    };
    const hoverOptions = getChatAgentHoverOptions(() => isResponseVM(template2.currentElement) ? template2.currentElement.agent : void 0, this.commandService);
    templateDisposables.add(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), user, hoverContent2, hoverOptions));
    templateDisposables.add(addDisposableListener(user, EventType.KEY_DOWN, (e) => {
      const ev = new StandardKeyboardEvent(e);
      if (ev.equals(10 /* Space */) || ev.equals(3 /* Enter */)) {
        const content2 = hoverContent2();
        if (content2) {
          this.hoverService.showInstantHover({ content: content2, target: user, trapFocus: true, actions: hoverOptions.actions }, true);
        }
      } else if (ev.equals(9 /* Escape */)) {
        this.hoverService.hideHover();
      }
    }));
    const connectionObserver = document.createElement("connection-observer");
    append(container3, connectionObserver);
    const template2 = { header: header2, avatarContainer, requestHover, username, detail: detail2, allDeReplyTaskSlot, allDeReplyTaskDisposables, value: value2, requestTimestampContainer, rowContainer, elementDisposables, templateDisposables, contextKeyService, instantiationService: scopedInstantiationService, agentHover, titleToolbar, footerToolbar, footerToolbarContainer, footerDetailsContainer, disabledOverlay, checkpointToolbar, checkpointRestoreToolbar, checkpointContainer, checkpointRestoreContainer, completedResponseDisclosureDisposables, responseTokenStatsHover, feedbackSurveyWidget, allDeUsageHover, allDeCostHover, allDeRunClockTimer, allDeRunClock, allDeLiveProgressSlot, allDeLiveProgressTimer };
    this.templateDataByRow.set(rowContainer, template2);
    templateDisposables.add(this._onDidUpdateViewModel.event(() => {
      if (!template2.currentElement || !this.viewModel?.sessionResource || !isEqual2(template2.currentElement.sessionResource, this.viewModel.sessionResource)) {
        this.clearRenderedParts(template2);
      }
    }));
    templateDisposables.add(addDisposableListener(disabledOverlay, EventType.CLICK, (e) => {
      if (!this.viewModel?.editing) {
        return;
      }
      const current = template2.currentElement;
      if (!current || current.id === this.viewModel.editing.id) {
        return;
      }
      if (disabledOverlay.classList.contains("disabled")) {
        e.preventDefault();
        e.stopPropagation();
        this._onDidFocusOutside.fire();
      }
    }));
    const resizeObserver = templateDisposables.add(new DisposableResizeObserver("ChatListItemRenderer.itemHeight", (entries2) => {
      const entry = entries2[0];
      if (entry) {
        this.fireItemHeightChange(template2, entry.borderBoxSize.at(0)?.blockSize);
      }
    }));
    const resizeObservation = templateDisposables.add(new MutableDisposable());
    connectionObserver.onDidConnect = () => {
      resizeObservation.value = resizeObserver.observe(rowContainer);
    };
    connectionObserver.onDidDisconnect = () => {
      template2.renderedPartsMounted = false;
      resizeObservation.clear();
    };
    if (rowContainer.isConnected) {
      connectionObserver.onDidConnect();
    }
    return template2;
  }
  /**
   * Determines whether an action at the given chat item would discard file
   * edits that the user should confirm in-place.
   */
  discardEditsActionNeedsConfirmation(context2) {
    if (!isRequestVM(context2) && !isResponseVM(context2)) {
      return false;
    }
    const requestId = isRequestVM(context2) ? context2.id : context2.requestId;
    const model = this.chatService.getSession(context2.sessionResource);
    const session = model?.editingSession;
    if (!model || !(session instanceof AgentHostSnapshotController)) {
      return false;
    }
    const requests = model.getRequests();
    const index2 = requests.findIndex((request2) => request2.id === requestId);
    if (index2 === -1) {
      return false;
    }
    return requests.slice(index2).some((request2) => session.hasEditsInRequest(request2.id));
  }
  renderElement(node, index2, templateData, details) {
    templateData.allocatedHeight = details?.height;
    this._elementBeingRendered = node.element;
    try {
      this.renderChatTreeItem(node.element, index2, templateData);
    } finally {
      this._elementBeingRendered = void 0;
    }
  }
  /**
   * Live elapsed clock under a response that is still running (dsh RunningStatus):
   * ticks once a second from the response start and hides itself on completion.
   */
  updateAllDeRunClock(element, templateData, onComplete) {
    const clock = templateData.allDeRunClock;
    if (!clock) {
      return;
    }
    templateData.allDeRunClockTimer.clear();
    clearNode(clock);
    clock.classList.remove("active");
    const isClockFinished = () => {
      if (!isResponseVM(element) || element.isComplete || element.isCanceled) {
        return true;
      }
      const sessModel = this.chatService?.getSession?.(element.sessionResource);
      const latestReq = sessModel?.getRequests?.().at(-1);
      if (latestReq && latestReq.id !== element.requestId && !this.chatBranchService?.getRowInfo?.(element.sessionResource, element.id)) {
        return true;
      }
      return false;
    };
    if (isClockFinished()) {
      return;
    }
    const startedAt = typeof element.model.timestamp === "number" ? element.model.timestamp : Date.now();
    const effectiveStartedAt = () => {
      const adj = element.model.confirmationAdjustedTimestamp?.get?.();
      return typeof adj === "number" && Number.isFinite(adj) ? adj : startedAt;
    };
    append(clock, $55("span.allde-run-clock-dot", { "aria-hidden": "true" }));
    const label3 = append(clock, $55("span.allde-run-clock-label"));
    // AllDe: 只有拿到真实 token 用量时才在「运行中，用时」后面显示实时 token 与悬停清单；值守或未返回 token 时绝不显示「0 tok」或「未返回」悬停框
    const ocTok = append(clock, $55("span.allde-usage-pill.allde-run-clock-tokens", { tabindex: "0", role: "button" }));
    const ocLiveCache = globalThis.__allDeLiveUsageCache ??= /* @__PURE__ */ new Map();
    let ocLiveUsage = ocLiveCache.get(element.requestId);
    const ocWatchDuty = ocWatchIsDutyResponse(element);
    const ocIsDuty = (u) => !!u?.duty || ocWatchIsDutyResponse(element);
    const ocEstTok = (u) => !!(u?.estimatedTokens || allDeUsageNumber(u?.estimatedOutput) > 0);
    let ocShowTok = !ocWatchDuty && !ocIsDuty(ocLiveUsage) && allDeHasReportedTokens(ocLiveUsage);
    const ocTokLabel = append(ocTok, $55("span.allde-usage-pill-label", void 0, ocShowTok ? `${ocEstTok(ocLiveUsage) ? "\u2248" : ""}${formatAllDeCompactTokens(ocLiveUsage.total)} tok` : ""));
    ocTok.style.display = ocShowTok ? "" : "none";
    if (ocShowTok) ocTok.ariaLabel = `\u672C\u8F6E\u7528\u91CF ${formatAllDeExactTokens(ocLiveUsage.total)}`;
    let ocLivePending = false;
    const ocHover = this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), ocTok, { element: () => ocShowTok && allDeHasReportedTokens(ocLiveUsage) ? buildAllDeUsagePanel({ ...ocLiveUsage, durationMs: Math.max(allDeUsageNumber(ocLiveUsage.durationMs), Date.now() - effectiveStartedAt()) }) : $55("span") });
    templateData.elementDisposables.add(ocHover);
    // hark-turn-cost-20261214: token 后面的实际消耗（无实时 token 时也可独立显示额度消耗），随 allde.liveTurnUsage 一起刷新
    const ocCost = append(clock, $55("span.allde-usage-pill.allde-run-clock-tokens.allde-run-clock-cost", { tabindex: "0", role: "button" }));
    const ocCostText = append(ocCost, $55("span.allde-usage-pill-label"));
    let ocCostNow = allDeHasCost(ocLiveUsage?.cost) ? ocLiveUsage.cost : void 0;
    const ocCanShowCost = () => !ocWatchDuty && !ocIsDuty(ocLiveUsage) && allDeHasCost(ocCostNow);
    const ocPaintCost = () => {
      const show = ocCanShowCost();
      ocCost.style.display = show ? "" : "none";
      const text = show ? allDeCostLabel(ocCostNow) : "";
      if (ocCostText.textContent !== text) ocCostText.textContent = text;
      ocCost.ariaLabel = show ? `${ocCostNow.title || "\u5B9E\u9645\u6D88\u8017"} ${text}` : "";
      if (ocShowTok && ocLiveUsage) {
        const tokText = `${ocEstTok(ocLiveUsage) ? "\u2248" : ""}${formatAllDeCompactTokens(ocLiveUsage.total)} tok${show ? " \xB7" : ""}`;
        if (ocTokLabel.textContent !== tokText) ocTokLabel.textContent = tokText;
      }
    };
    ocPaintCost();
    templateData.elementDisposables.add(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), ocCost, { element: () => ocCanShowCost() ? buildAllDeCostPanel(ocCostNow) : $55("span") }));
    const ocPaintClock = () => {
      const text = `\u8FD0\u884C\u4E2D\uFF0C\u7528\u65F6 ${formatDshLiveDuration(Math.max(0, Date.now() - effectiveStartedAt()))}${ocShowTok || ocCanShowCost() ? " \xB7" : ""}`;
      if (label3.textContent !== text) label3.textContent = text;
    };
    const ocFetchLive = () => {
      if (ocLivePending || element.isComplete) return;
      ocLivePending = true;
      Promise.resolve(this.commandService.executeCommand("allde.liveTurnUsage", element.requestId)).then((usage) => {
        if (usage && typeof usage === "object") {
          ocLiveUsage = usage;
          if (usage.editStats && element.requestId) {
            try { globalThis.__ocSetLiveEditStats?.(element.requestId, usage.editStats); } catch {}
          }
          if (ocWatchDuty || ocIsDuty(usage)) {
            ocWatchMarkDuty(element.requestId);
            ocShowTok = false;
            ocTok.style.display = "none";
            ocCostNow = void 0;
            ocPaintCost();
            ocLiveCache.set(element.requestId, usage);
            ocPaintClock();
            return;
          }
          ocLiveCache.delete(element.requestId);
          ocLiveCache.set(element.requestId, usage);
          if (ocLiveCache.size > 50) ocLiveCache.delete(ocLiveCache.keys().next().value);
          if (allDeHasReportedTokens(usage)) {
            ocShowTok = true;
            ocTok.style.display = "";
            ocTokLabel.textContent = `${ocEstTok(usage) ? "\u2248" : ""}${formatAllDeCompactTokens(usage.total)} tok`;
            ocTok.ariaLabel = `\u672C\u8F6E\u7528\u91CF ${formatAllDeExactTokens(usage.total)}`;
          } else {
            ocShowTok = false;
            ocTok.style.display = "none";
          }
          ocCostNow = allDeHasCost(usage.cost) ? usage.cost : void 0;
          ocPaintCost();
          ocPaintClock();
        }
      }, () => {
        ocShowTok = false;
        ocTok.style.display = "none";
        ocCostNow = void 0;
        ocPaintCost();
        ocPaintClock();
      }).finally(() => {
        ocLivePending = false;
      });
    };
    clock.classList.add("active");
    const targetWindow = getWindow(clock);
    let handle;
    // dsh-timing-ui: 运行中计时按帧刷新（requestAnimationFrame，约 50ms 写一次、文字不变不写，秒带一位小数），不再 1 秒一跳；
    // 窗口隐藏时 rAF 自动暂停，回复结束或这一行被回收（stop）即停，不空转。用量仍约每 2 秒取一次。
    // 微光与圆点动画按全局时钟对齐相位：流式重绘重建这一行时不会从头重播、不跳。
    const ocPhaseNow = targetWindow.performance.now();
    clock.style.setProperty("--oc-run-phase", `${-(ocPhaseNow % 1500)}ms`);
    clock.style.setProperty("--oc-dot-phase", `${-(ocPhaseNow % 1200)}ms`);
    let ocLastFetch = -1;
    const ownerDoc = clock.ownerDocument;
    const stop = () => {
      if (handle !== void 0) {
        targetWindow.clearTimeout(handle);
        handle = void 0;
      }
    };
    const tick = () => {
      handle = void 0;
      if (isClockFinished()) {
        stop();
        clock.classList.remove("active");
        clearNode(clock);
        const isUpdateRestartTurn = Boolean(globalThis.__ocSourceUpdateActive === true || element?.result?.metadata?.alldeUpdateCheckpoint || element?.result?.metadata?.alldeUpdateDutyTask || element?.result?.metadata?.agentCheckpointReason === "update_restart");
        if (element.requestId && !isUpdateRestartTurn) globalThis.__ocSettleCompletedReplyTask?.(element.requestId, !element.isCanceled && !element.errorDetails && !!element.isComplete);
        onComplete();
        return;
      }
      const docHidden = ownerDoc?.visibilityState === "hidden";
      if (!docHidden && clock.isConnected) {
        const r = clock.getBoundingClientRect();
        const vh = targetWindow.innerHeight || 1080;
        if (r.bottom >= -40 && r.top <= vh + 40) {
          ocPaintClock();
        }
        const now = targetWindow.performance.now();
        if (ocLastFetch < 0 || now - ocLastFetch >= 3e3) {
          ocLastFetch = now;
          ocFetchLive();
        }
      }
      const focused = !docHidden && (ownerDoc?.hasFocus?.() !== false);
      handle = targetWindow.setTimeout(tick, focused ? 250 : 1000);
    };
    tick();
    templateData.allDeRunClockTimer.value = toDisposable(stop);
    templateData.elementDisposables.add(toDisposable(() => templateData.allDeRunClockTimer.clear()));
  }
  syncAllDePinnedTaskBarOne(templateData) {
    // 任务条只放在这次回复的最上面，跟着回复一起滚动，不固定在窗口顶部。
    const card = templateData?.allDeReplyTaskSlot?.firstElementChild;
    if (card) {
      if (card.style.transform) card.style.transform = "";
      card.classList.remove("is-pinned");
    }
    templateData?.rowContainer?.classList?.remove("oc-has-pinned-task");
  }
  scheduleSyncAllDePinnedTaskBars() {
    if (!this._ocActiveTaskTemplates.size || this._ocPinnedTaskSyncRaf) return;
    const win = this.delegate?.container?.ownerDocument?.defaultView || globalThis;
    if (typeof win.requestAnimationFrame !== "function") {
      this.syncAllDePinnedTaskBars();
      return;
    }
    this._ocPinnedTaskSyncRaf = win.requestAnimationFrame(() => {
      this._ocPinnedTaskSyncRaf = 0;
      this.syncAllDePinnedTaskBars();
    });
  }
  syncAllDePinnedTaskBars() {
    for (const tpl of this._ocActiveTaskTemplates) {
      this.syncAllDePinnedTaskBarOne(tpl);
    }
  }
  hideAllDeReplyTaskBar(templateData, notifyHeight = false) {
    const slot = templateData?.allDeReplyTaskSlot;
    if (!slot) return;
    const wasVisible = !slot.classList.contains("hidden");
    templateData.allDeReplyTaskDisposables?.clear();
    templateData.rowContainer?.classList?.remove("oc-has-pinned-task");
    slot.classList.add("hidden");
    delete slot.dataset.ocTaskRenderKey;
    clearNode(slot);
    if (wasVisible && notifyHeight) {
      this.fireItemHeightChange(templateData);
    }
  }
  isBlueprintSession(sessionResource) {
    return !!(sessionResource && this.chatService?.getSession?.(sessionResource)?._ocTemporaryState?.blueprint);
  }
  isSystemInitiatedRequestVM(element) {
    return !!(isRequestVM(element) && element.isSystemInitiated && !(this.isBlueprintSession(element.sessionResource) && element.systemInitiatedLabel === void 0));
  }
  updateAllDeReplyTaskBar(element, templateData) {
    const slot = templateData?.allDeReplyTaskSlot;
    if (!slot) return;
    if (this.isBlueprintSession(element?.sessionResource)) {
      this._ocActiveTaskTemplates.delete(templateData);
      this.hideAllDeReplyTaskBar(templateData, false);
      return;
    }
    const isStickyRow = !!findParentWithClass(templateData.rowContainer, "monaco-tree-sticky-row");
    if (!isResponseVM(element) || isStickyRow) {
      this._ocActiveTaskTemplates.delete(templateData);
      this.hideAllDeReplyTaskBar(templateData, false);
      return;
    }
    if (!this._ocActiveTaskTemplates.has(templateData)) {
      this._ocActiveTaskTemplates.add(templateData);
      templateData.elementDisposables.add(toDisposable(() => {
        this._ocActiveTaskTemplates.delete(templateData);
      }));
    }
    if (!element.isComplete) {
      globalThis.__ocRefreshBridgeTasksNow?.();
    }
    const items = this.viewModel?.getItems() ?? [];
    let lastResp;
    for (let i = items.length - 1; i >= 0; i--) {
      if (isResponseVM(items[i])) { lastResp = items[i]; break; }
    }
    const isCurrentReply = lastResp === element || !element.isComplete;
    const sessKey = String(element.sessionResource?.toString?.() ?? element.sessionResource ?? "");
    syncBrowserDisclosure(templateData, element, sessKey, isCurrentReply,
      () => this.fireItemHeightChange(templateData), id => this.instantiationService.invokeFunction(a => a.get(CompanionViewsService).openView(id,true)));
    const agentLabel = String(element.username || element.agent?.fullName || element.agent?.name || "").trim();
    // 任务完成后仍留在这次回复顶部：每条回复都查它自己的任务（含已保存的完成记录）。
    // 按需多卡：这次回复里新开的、接手的每一张任务卡都显示，按出现顺序排列。
    const taskList = (globalThis.__ocBridgeTaskListForTurn?.(sessKey, element.requestId) ?? [globalThis.__ocBridgeTasksForTurn?.(sessKey, element.requestId, agentLabel, isCurrentReply)])
      .filter((t) => t && Array.isArray(t.todos) && t.todos.length > 0);
    if (!taskList.length) {
      this.hideAllDeReplyTaskBar(templateData, true);
      return;
    }
    this._ocSettledTaskCollapsed ??= /* @__PURE__ */ new Set();
    const isUpdateRestartMeta = Boolean(globalThis.__ocSourceUpdateActive === true || element?.result?.metadata?.alldeUpdateCheckpoint || element?.result?.metadata?.alldeUpdateDutyTask || element?.result?.metadata?.agentCheckpointReason === "update_restart");
    let needSettle = false;
    const views = taskList.map((task) => {
      const todos = task.todos;
      const hasActiveTodo = todos.some((td) => td?.status === "in_progress" || td?.status === "blocked");
      const pendingQuestion = Array.isArray(task.questions) ? task.questions.find((q) => q?.status === "pending") : void 0;
      const isAwaiting = Boolean(task.state === "awaiting_user" || pendingQuestion);
      if (element.isComplete && !isUpdateRestartMeta && element.requestId && !isAwaiting && (task.state === "running" || hasActiveTodo)) needSettle = true;
      const doneCount = todos.filter((td) => td?.status === "completed").length;
      const totalCount = todos.length;
      const allDone = doneCount === totalCount && totalCount > 0 && !isAwaiting;
      const isStopped = !allDone && !isAwaiting && !isUpdateRestartMeta && (element.isComplete || task.state === "interrupted" || task.state === "blocked" || task.state === "cancelled");
      if (element.isComplete && !isUpdateRestartMeta && (allDone || isStopped) && !this._ocSettledTaskCollapsed.has(task.id)) {
        this._ocSettledTaskCollapsed.add(task.id);
        this._ocExpandedTaskIds.delete(task.id);
      } else if ((!element.isComplete || isUpdateRestartMeta) && !allDone && !isStopped) {
        this._ocSettledTaskCollapsed.delete(task.id);
      }
      const expanded = this._ocExpandedTaskIds.has(task.id);
      const activeStep = todos.find((td) => td?.status === "in_progress") ?? todos.find((td) => td?.status === "blocked") ?? todos.find((td) => td?.status === "pending") ?? todos[todos.length - 1];
      const headline = isAwaiting && pendingQuestion?.question ? `\u7B49\u5F85\u56DE\u590D\uFF1A${pendingQuestion.question}` : String(activeStep?.title || task.title || "\u6B63\u5728\u6267\u884C\u4EFB\u52A1");
      const key = `${task.id}:${task.revision ?? 0}:${task.state}:${isStopped ? 1 : 0}:${expanded ? 1 : 0}:${isAwaiting ? 1 : 0}:${headline}:${todos.map((t) => `${t.id}:${t.status}:${t.startedAt ?? ""}:${t.completedAt ?? ""}:${t.title}`).join("|")}`;
      return { task, todos, isAwaiting, doneCount, totalCount, allDone, isStopped, expanded, headline, key };
    });
    if (needSettle) {
      globalThis.__ocSettleCompletedReplyTask?.(element.requestId, !element.isCanceled && !element.errorDetails);
    }
    const renderKey = views.map((v) => v.key).join("||");
    const wasHidden = slot.classList.contains("hidden");
    if (!wasHidden && slot.dataset.ocTaskRenderKey === renderKey) {
      this.syncAllDePinnedTaskBarOne(templateData);
      return;
    }
    const prevCount = wasHidden ? 0 : slot.childElementCount;
    slot.dataset.ocTaskRenderKey = renderKey;
    templateData.allDeReplyTaskDisposables.clear();
    clearNode(slot);
    slot.classList.remove("hidden");
    for (const { task, todos, isAwaiting, doneCount, totalCount, allDone, isStopped, expanded, headline } of views) {
      const card = append(slot, $55(".oc-reply-task-card"));
      card.dataset.ocTaskId = String(task.id);
      card.classList.toggle("expanded", expanded);
      card.classList.toggle("is-awaiting", isAwaiting);
      card.classList.toggle("is-done", allDone);
      card.classList.toggle("is-stopped", isStopped);
      const head = append(card, $55(".oc-reply-task-head", { role: "button", tabindex: "0", "aria-expanded": String(expanded) }));
      const iconCls = isAwaiting ? "span.codicon.codicon-comment-discussion.oc-reply-task-icon" : allDone ? "span.codicon.codicon-pass-filled.oc-reply-task-icon" : isStopped ? "span.codicon.codicon-circle-slash.oc-reply-task-icon" : "span.codicon.codicon-loading.codicon-modifier-spin.oc-reply-task-icon";
      append(head, $55(iconCls, { "aria-hidden": "true" }));
      append(head, $55("span.oc-reply-task-tag", void 0, isAwaiting ? "\u5F85\u56DE\u590D" : allDone ? "\u5DF2\u5B8C\u6210" : isStopped ? (task.state === "cancelled" ? "\u5DF2\u53D6\u6D88" : "\u672A\u5B8C\u6210") : "\u8FDB\u884C\u4E2D"));
      const currentEl = append(head, $55("span.oc-reply-task-current", void 0, headline));
      currentEl.title = headline;
      renderOcTaskMeter(head, doneCount, totalCount);
      append(head, $55("span.codicon.codicon-chevron-down.oc-reply-task-chevron", { "aria-hidden": "true" }));
      const body = append(card, $55(".oc-reply-task-body"));
      if (task.title) {
        const titleRow = append(body, $55(".oc-reply-task-title-row"));
        append(titleRow, $55("span.oc-reply-task-title-text", void 0, String(task.title)));
        append(titleRow, $55("span", void 0, `${doneCount}/${totalCount}`));
      }
      renderOcTaskSteps(body, todos, isStopped);
      const toggleExpand = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (this._ocExpandedTaskIds.has(task.id)) this._ocExpandedTaskIds.delete(task.id);
        else this._ocExpandedTaskIds.add(task.id);
        this.updateAllDeReplyTaskBar(element, templateData);
        this.fireItemHeightChange(templateData);
      };
      templateData.allDeReplyTaskDisposables.add(addDisposableListener(head, EventType.CLICK, toggleExpand));
      templateData.allDeReplyTaskDisposables.add(addDisposableListener(head, EventType.KEY_DOWN, (e) => {
        if (e.key === "Enter" || e.key === " ") toggleExpand(e);
      }));
    }
    this.syncAllDePinnedTaskBarOne(templateData);
    if (!wasHidden && prevCount !== slot.childElementCount) {
      this.fireItemHeightChange(templateData);
    }
    if (wasHidden) {
      this.fireItemHeightChange(templateData);
    }
  }
  /**
   * Renders the branch variant badge (模型 · 分支 i/N · 主线) into the response
   * footer details line. Called after `renderChatResponseDetails` so the badge
   * is re-created whenever the details line is refreshed.
   */
  renderAllDeBranchVariantBadge(container3, rowInfo, isResponse) {
    if (!rowInfo || !isResponse || rowInfo.variantCount <= 1) {
      return;
    }
    const parts = [];
    if (rowInfo.modelId) {
      parts.push(rowInfo.modelId);
    }
    const allDeRoleLabel = { critic: "\u5BA1\u67E5\u8005", alternative: "\u66FF\u4EE3\u65B9\u6848", minimal: "\u6700\u5C0F\u6539\u52A8", verifier: "\u9A8C\u8BC1\u4F18\u5148" }[rowInfo.role ?? ""];
    if (allDeRoleLabel) {
      parts.push(allDeRoleLabel);
    }
    parts.push(rowInfo.variantKind === "merge" ? localize(12406, null) : localize(12407, null, rowInfo.variantIndex + 1, rowInfo.variantCount));
    if (rowInfo.isCanonical) {
      parts.push(localize(12405, null));
    }
    if (container3.childElementCount > 0) {
      append(container3, $55("span.chat-response-details-separator", { "aria-hidden": "true" }, "\u2022"));
    }
    append(container3, $55("span.allde-branch-badge", void 0, parts.join(" \xB7 ")));
    container3.classList.remove("hidden");
  }
  /**
   * Dispose the rendered parts in the template, which aren't done in disposeElement
   * so they can be reused when a new render is started.
   */
  clearRenderedParts(templateData) {
    this.removeCompletedResponseDisclosure(templateData);
    this.hideAllDeReplyTaskBar(templateData, false);
    templateData.allDeRunClockTimer?.clear();
    templateData.allDeLiveProgressTimer?.clear();
    if (templateData.allDeLiveProgressSlot) { templateData.allDeLiveProgressSlot.classList.remove("has-progress", "is-fading-out"); delete templateData.allDeLiveProgressSlot.dataset.ocProgKey; delete templateData.allDeLiveProgressSlot.dataset.ocProgTimerKey; clearNode(templateData.allDeLiveProgressSlot); }
    if (templateData.allDeRunClock) {
      templateData.allDeRunClock.classList.remove("active");
      clearNode(templateData.allDeRunClock);
    }
    if (templateData.renderedParts) {
      dispose(coalesce(templateData.renderedParts));
      templateData.renderedParts = void 0;
      templateData.renderedContent = void 0;
      clearNode(templateData.value);
    } else if (isPendingDividerVM(templateData.currentElement)) {
      clearNode(templateData.value);
    }
    templateData.stickyScrollSource = void 0;
    templateData.movedOutToolParts?.dispose();
    templateData.movedOutToolParts = void 0;
    if (templateData.titleToolbar) {
      templateData.titleToolbar.context = void 0;
    }
    templateData.footerToolbar.context = void 0;
    templateData.checkpointToolbar.context = void 0;
    templateData.checkpointRestoreToolbar.context = void 0;
    templateData.currentElement = void 0;
    templateData.completedResponseDisclosureOpen = void 0;
    templateData.completedResponseCollapseEndIndex = void 0;
    templateData.wasResponseComplete = void 0;
  }
  renderChatTreeItem(element, index2, templateData) {
    if (templateData.currentElement && templateData.currentElement.id !== element.id) {
      this.traceLayout("renderChatTreeItem", `Rendering a different element into the template, index=${index2}`);
      const mappedTemplateData = this.templateDataByRequestId.get(templateData.currentElement.id);
      if (mappedTemplateData && mappedTemplateData.currentElement?.id !== templateData.currentElement.id) {
        this.templateDataByRequestId.delete(templateData.currentElement.id);
      }
      this.clearRenderedParts(templateData);
    }
    if (templateData.currentElement !== element) templateData.alldeQuoteFlash?.cancel();
    templateData.currentElement = element;
    const isStickyScrollRow = !!findParentWithClass(templateData.rowContainer, "monaco-tree-sticky-row");
    const group = !isStickyScrollRow && this.rendererOptions.renderStyle !== "minimal" && isRequestVM(element) && this.delegate.getRequestGroup?.(element.id);
    if (group) templateData.rowContainer.dataset.ocRequestGroup = group;
    else delete templateData.rowContainer.dataset.ocRequestGroup;
    if (!isStickyScrollRow) {
      this.templateDataByRequestId.set(element.id, templateData);
    }
    templateData.rowContainer.classList.remove("pending-item", "pending-divider", "pending-request", "chat-pending-dragging", "terminal-command-request", "oc-ai-peer-request");
    templateData.dragHandle?.remove();
    templateData.dragHandle = void 0;
    delete templateData.rowContainer.dataset.pendingRequestId;
    delete templateData.rowContainer.dataset.pendingKind;
    if (isPendingDividerVM(element)) {
      this.hideAllDeReplyTaskBar(templateData, false);
      templateData.allDeRunClockTimer?.clear();
      if (templateData.allDeRunClock) {
        templateData.allDeRunClock.classList.remove("active");
        clearNode(templateData.allDeRunClock);
      }
      this.renderPendingDivider(element, templateData);
      return;
    }
    const kind = isRequestVM(element) ? "request" : isResponseVM(element) ? "response" : isPendingDividerVM(element) ? "pendingDivider" : "welcome";
    this.traceLayout("renderElement", `${kind}, index=${index2}`);
    ChatContextKeys.isResponse.bindTo(templateData.contextKeyService).set(isResponseVM(element));
    ChatContextKeys.itemId.bindTo(templateData.contextKeyService).set(element.id);
    ChatContextKeys.isRequest.bindTo(templateData.contextKeyService).set(isRequestVM(element));
    ChatContextKeys.isFirstRequest.bindTo(templateData.contextKeyService).set(isRequestVM(element) && this.viewModel?.model.getRequests()[0]?.id === element.id);
    ChatContextKeys.isPendingRequest.bindTo(templateData.contextKeyService).set(isRequestVM(element) && !!element.pendingKind);
    const canUndoBeforeReplyKey = ChatContextKeys.requestCanUndoBeforeReply.bindTo(templateData.contextKeyService);
    const computeCanUndoBeforeReply = () => {
      if (!isRequestVM(element)) {
        return false;
      }
      if (element.pendingKind) {
        return true;
      }
      const res = element._model?.response;
      if (!res) {
        return true;
      }
      if (res.isComplete || res.isCanceled || res.result) {
        return false;
      }
      const parts = res.response?.value;
      if (!Array.isArray(parts) || parts.length === 0) {
        return true;
      }
      for (const part of parts) {
        if (!part) {
          continue;
        }
        const k = part.kind;
        if (k === "progressMessage" || k === "undoStop" || k === "autoModeResolution" || k === "prepareToolInvocation") {
          continue;
        }
        if (k === "markdownContent") {
          const val = typeof part.content === "string" ? part.content : part.content?.value;
          if (val && val.trim().length > 0) {
            return false;
          }
          continue;
        }
        if (k === "thinking") {
          const val = Array.isArray(part.value) ? part.value.join("") : typeof part.value === "string" ? part.value : "";
          if (val && val.trim().length > 0) {
            return false;
          }
          continue;
        }
        return false;
      }
      return true;
    };
    const syncCanUndoBeforeReply = () => canUndoBeforeReplyKey.set(computeCanUndoBeforeReply());
    syncCanUndoBeforeReply();
    if (isRequestVM(element)) {
      let trackedRes = void 0;
      const resListener = templateData.elementDisposables.add(new MutableDisposable());
      const bindResponse = () => {
        const res = element._model?.response;
        if (res !== trackedRes) {
          trackedRes = res;
          resListener.value = res?.onDidChange ? res.onDidChange(syncCanUndoBeforeReply) : void 0;
        }
        syncCanUndoBeforeReply();
      };
      bindResponse();
      if (this.viewModel?.model?.onDidChange) {
        templateData.elementDisposables.add(this.viewModel.model.onDidChange(bindResponse));
      }
    }
    ChatContextKeys.responseDetectedAgentCommand.bindTo(templateData.contextKeyService).set(isResponseVM(element) && element.agentOrSlashCommandDetected);
    const allDeBranchRowInfo = this.viewModel ? this.chatBranchService.getRowInfo(this.viewModel.sessionResource, element.id) : void 0;
    ChatContextKeys.allDeBranchVariant.bindTo(templateData.contextKeyService).set(!!allDeBranchRowInfo);
    ChatContextKeys.allDeBranchCanMerge.bindTo(templateData.contextKeyService).set(allDeBranchRowInfo?.canMerge ?? false);
    ChatContextKeys.allDeBranchCanAdopt.bindTo(templateData.contextKeyService).set(allDeBranchRowInfo?.canAdopt ?? false);
    ChatContextKeys.allDeBranchCanDelete.bindTo(templateData.contextKeyService).set(allDeBranchRowInfo?.canDelete ?? false);
    ChatContextKeys.allDeBranchHasPrev.bindTo(templateData.contextKeyService).set(allDeBranchRowInfo?.hasPrev ?? false);
    ChatContextKeys.allDeBranchHasNext.bindTo(templateData.contextKeyService).set(allDeBranchRowInfo?.hasNext ?? false);
    const allDeLastResponse = this.viewModel && isResponseVM(element) ? this.viewModel.getItems().filter(isResponseVM).at(-1) : void 0;
    ChatContextKeys.allDeBranchCanRunAll.bindTo(templateData.contextKeyService).set(!!allDeLastResponse && allDeLastResponse.id === element.id && !allDeBranchRowInfo?.group.mergedRequestId);
    ChatContextKeys.allDeBranchCanCompare.bindTo(templateData.contextKeyService).set(isResponseVM(element) && (allDeBranchRowInfo?.group.variants.filter((variant) => !variant.canceled).length ?? 0) >= 2);
    if (isResponseVM(element)) {
      ChatContextKeys.responseSupportsIssueReporting.bindTo(templateData.contextKeyService).set(!!element.agent?.metadata.supportIssueReporting);
      ChatContextKeys.responseVote.bindTo(templateData.contextKeyService).set(element.vote === 1 /* Up */ ? "up" : element.vote === 0 /* Down */ ? "down" : "");
      templateData.feedbackSurveyWidget.render(element);
    } else {
      ChatContextKeys.responseVote.bindTo(templateData.contextKeyService).set("");
      templateData.feedbackSurveyWidget.render(void 0);
    }
    if (templateData.titleToolbar) {
      templateData.titleToolbar.context = element;
    }
    templateData.footerToolbar.context = element;
    const responseTimingListeners = templateData.elementDisposables.add(new MutableDisposable());
    const updateResponseDetails = () => {
      const details = isResponseVM(element) ? element.result?.details : void 0;
      const tokenStats = isResponseVM(element) && !ocWatchIsDutyResponse(element) ? formatResponseTokenStats(element.model.usage?.modelTotals, element.model.completionTimestamp) : void 0;
      const footerUsage = isResponseVM(element) && element.isComplete ? ocWatchFooterUsage(element, element.result?.metadata?.alldeTurnUsage) : void 0;
      const timingHover = renderChatResponseDetails(
        templateData.footerDetailsContainer,
        details,
        isResponseVM(element) ? element.model.completionTimestamp : void 0,
        isResponseVM(element) ? element.model.elapsedMs : void 0,
        isResponseVM(element) && this.configService.getValue("chat.verbose" /* Verbose */),
        tokenStats?.footerAriaLabel,
        footerUsage && typeof footerUsage === "object" ? footerUsage.durationMs : (isResponseVM(element) ? element.result?.metadata?.durationMs : void 0)
      );
      const tokenStatsHover = templateData.responseTokenStatsHover;
      const hasAllDeUsagePill = !!(footerUsage && typeof footerUsage === "object" && (allDeHasReportedTokens(footerUsage) || (!footerUsage.duty && (footerUsage.costTracked || allDeHasCost(footerUsage.cost)))));
      if (!tokenStats || hasAllDeUsagePill) {
        tokenStatsHover.clear();
      } else if (tokenStatsHover.value) {
        tokenStatsHover.value.update(tokenStats);
      } else {
        tokenStatsHover.value = this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), templateData.footerDetailsContainer, tokenStats);
      }
      this.renderAllDeBranchVariantBadge(templateData.footerDetailsContainer, allDeBranchRowInfo, isResponseVM(element));
      renderAllDeTurnUsage(templateData.footerDetailsContainer, footerUsage, templateData.allDeUsageHover, this.hoverService, { hover: templateData.allDeCostHover, requestId: isResponseVM(element) ? element.requestId : void 0, fetch: (id) => this.commandService.executeCommand("allde.turnCost", id) });
      // allde-footer-duration-20261215: 悬停用时（或退回显示的时间）时用工作台 hover 显示完整完成时间，去掉 title 免得两个提示叠在一起
      if (!timingHover) {
        responseTimingListeners.clear();
        return;
      }
      const listeners = new DisposableStore();
      responseTimingListeners.value = listeners;
      timingHover.element.removeAttribute("title");
      listeners.add(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), timingHover.element, timingHover.hoverText));
    };
    updateResponseDetails();
    this.updateAllDeReplyTaskBar(element, templateData);
    this.updateAllDeRunClock(element, templateData, () => {
      updateResponseDetails();
      this.updateAllDeReplyTaskBar(element, templateData);
    });
    ChatContextKeys.responseHasError.bindTo(templateData.contextKeyService).set(isResponseVM(element) && !!element.errorDetails);
    const isFiltered = !!(isResponseVM(element) && element.errorDetails?.responseIsFiltered);
    ChatContextKeys.responseIsFiltered.bindTo(templateData.contextKeyService).set(isFiltered);
    const location2 = this.chatWidgetService.getWidgetBySessionResource(element.sessionResource)?.location;
    templateData.rowContainer.classList.toggle("editing-session", location2 === "panel" /* Chat */);
    templateData.rowContainer.classList.toggle("interactive-request", isRequestVM(element));
    templateData.rowContainer.classList.toggle("interactive-response", isResponseVM(element));
    const progressMessageAtBottomOfResponse = checkModeOption(this.delegate.currentChatMode(), this.rendererOptions.progressMessageAtBottomOfResponse);
    templateData.rowContainer.classList.toggle("show-detail-progress", isResponseVM(element) && !element.isComplete && !element.progressMessages.length && !progressMessageAtBottomOfResponse);
    templateData.rowContainer.classList.toggle("chat-progress-reservable", isResponseVM(element) && !element.isComplete && !!progressMessageAtBottomOfResponse);
    const updateContainerCheckmarks = () => templateData.rowContainer.classList.toggle("show-checkmarks", !!this.configService.getValue("accessibility.chat.showCheckmarks" /* ShowChatCheckmarks */));
    updateContainerCheckmarks();
    const updateVerboseDetails = () => templateData.rowContainer.classList.toggle("show-verbose-details", !!this.configService.getValue("chat.verbose" /* Verbose */));
    updateVerboseDetails();
    templateData.elementDisposables.add(this.configService.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("accessibility.chat.showCheckmarks" /* ShowChatCheckmarks */)) {
        updateContainerCheckmarks();
      }
      if (e.affectsConfiguration("chat.verbose" /* Verbose */)) {
        updateVerboseDetails();
        updateResponseDetails();
      }
      if (e.affectsConfiguration("chat.agent.collapseCompletedResponses" /* CollapseCompletedResponses */) && isResponseVM(element)) {
        this.updateCompletedResponseDisclosure(element, templateData.renderedContent ?? [], templateData, false);
      }
    }));
    if (!this.rendererOptions.noHeader) {
      this.renderAvatar(element, templateData);
    }
    const isSystemInitiatedRequest = this.isSystemInitiatedRequestVM(element);
    templateData.username.textContent = element.username;
    const hideChatUserIdentity = shouldHideChatUserIdentity(element.username, element.sessionResource, isResponseVM(element), this.environmentService.isSessionsWindow, isSystemInitiatedRequest);
    templateData.username.classList.toggle("hidden", hideChatUserIdentity);
    templateData.avatarContainer.classList.toggle("hidden", hideChatUserIdentity);
    this.hoverHidden(templateData.requestHover);
    clearNode(templateData.detail);
    clearNode(templateData.requestTimestampContainer);
    if (isResponseVM(element)) {
      this.renderDetail(element, templateData);
    }
    templateData.checkpointToolbar.context = element;
    const checkpointEnabled = false;
    const isPendingRequest = isRequestVM(element) && !!element.pendingKind;
    templateData.checkpointContainer.classList.add("hidden");
    templateData.footerToolbar.refresh();
    templateData.checkpointToolbar.refresh();
    templateData.checkpointRestoreToolbar.refresh();
    if (isResponseVM(element)) {
      this.responseTemplateDataByRequestId.set(element.requestId, templateData);
      templateData.elementDisposables.add(toDisposable(() => this.responseTemplateDataByRequestId.delete(element.requestId)));
    }
    if (!isPendingRequest) {
      const setGroupHover = (hovered) => {
        const requestId = isRequestVM(element) ? element.id : isResponseVM(element) ? element.requestId : void 0;
        if (!requestId) {
          return;
        }
        const reqData = this.templateDataByRequestId.get(requestId);
        const resData = this.responseTemplateDataByRequestId.get(requestId);
        reqData?.rowContainer.classList.toggle("group-hovered", hovered);
        resData?.rowContainer.classList.toggle("group-hovered", hovered);
      };
      const hoverTargets = isResponseVM(element) ? [templateData.value, templateData.footerToolbarContainer] : [templateData.rowContainer];
      const isHoverTarget = (target) => isHTMLElement(target) && hoverTargets.some((hoverTarget) => hoverTarget.contains(target));
      for (const hoverTarget of hoverTargets) {
        templateData.elementDisposables.add(addDisposableListener(hoverTarget, EventType.MOUSE_ENTER, () => setGroupHover(true)));
        templateData.elementDisposables.add(addDisposableListener(hoverTarget, EventType.MOUSE_LEAVE, (e) => {
          if (!isHoverTarget(e.relatedTarget)) {
            setGroupHover(false);
          }
        }));
      }
      templateData.elementDisposables.add(toDisposable(() => setGroupHover(false)));
    }
    templateData.checkpointRestoreContainer.classList.add("hidden");
    const editing = !isStickyScrollRow && element.id === this.viewModel?.editing?.id;
    const isInput = this.configService.getValue("chat.editRequests") === "input";
    templateData.elementDisposables.add(autorun((r2) => {
      const shouldBeBlocked = element.shouldBeBlocked.read(r2);
      templateData.disabledOverlay.classList.toggle("disabled", shouldBeBlocked && !editing && this.viewModel?.editing !== void 0);
    }));
    templateData.rowContainer.classList.toggle("editing", editing && !isInput);
    templateData.rowContainer.classList.toggle("editing-input", editing && isInput);
    templateData.requestHover.classList.toggle("editing", editing && isInput);
    templateData.requestHover.classList.toggle("hidden", !!this.viewModel?.editing && !editing || isResponseVM(element) || !this.rendererOptions.editable || isSystemInitiatedRequest);
    templateData.requestHover.classList.toggle("expanded", this.configService.getValue("chat.editRequests") === "hover");
    templateData.requestHover.classList.toggle("checkpoints-enabled", checkpointEnabled);
    templateData.elementDisposables.add(addStandardDisposableListener(templateData.rowContainer, EventType.CLICK, (e) => {
      const current = templateData.currentElement;
      if (current && this.viewModel?.editing && current.id !== this.viewModel.editing.id) {
        e.stopPropagation();
        e.preventDefault();
        this._onDidFocusOutside.fire();
      }
    }));
    const rowRoot = templateData.rowContainer.parentElement?.parentElement?.parentElement;
    rowRoot?.classList.toggle("request", isRequestVM(element));
    rowRoot?.classList.toggle("response", isResponseVM(element));
    templateData.rowContainer.classList.toggle(mostRecentResponseClassName, index2 === this.delegate.getListLength() - 1);
    templateData.rowContainer.classList.toggle("confirmation-message", isRequestVM(element) && !!element.confirmation);
    const isStickyScrollTargetItem = getStickyScrollTargetItem(this.viewModel?.getItems() ?? []) === element;
    const shouldShowHeader = isResponseVM(element) && !this.rendererOptions.noHeader && !isSystemInitiatedRequest;
    templateData.header?.classList.toggle("header-disabled", !shouldShowHeader);
    if (isRequestVM(element) && element.confirmation) {
      this.renderConfirmationAction(element, templateData);
    }
    const incrementalRendering = this.configService.getValue("chat.experimental.incrementalRendering.enabled" /* IncrementalRendering */);
    if (isResponseVM(element) && isStickyScrollTargetItem && (!element.isComplete || element.renderData)) {
      this.traceLayout("renderElement", `start progressive render, index=${index2}`);
      if (incrementalRendering && !element.renderData) {
        this.logIncrementalRenderingTelemetry();
        this.doIncrementalRender(element, index2, templateData);
      } else {
        const timer = templateData.elementDisposables.add(new WindowIntervalTimer());
        const runProgressiveRender = (initial) => {
          try {
            if (this.doNextProgressiveRender(element, index2, templateData, !!initial)) {
              timer.cancel();
            }
          } catch (err) {
            timer.cancel();
            this.logService.error(err);
          }
        };
        timer.cancelAndSet(runProgressiveRender, 50, getWindow(templateData.rowContainer));
        runProgressiveRender(true);
      }
    } else {
      if (isResponseVM(element)) {
        if (incrementalRendering) {
          const rate = this.getProgressiveRenderRate(element);
          this._updateMorpherRate(templateData, rate, true);
        }
        this.renderChatResponseBasic(element, index2, templateData);
      } else if (isRequestVM(element)) {
        this.renderChatRequest(element, index2, templateData);
        this.updateStickyScrollSourceRange(element, templateData);
      }
    }
    templateData.renderedPartsMounted = true;
  }
  renderPendingDivider(element, templateData) {
    templateData.rowContainer.classList.add("pending-item");
    templateData.rowContainer.classList.add("pending-divider");
    templateData.rowContainer.classList.remove("interactive-request", "interactive-response", "pending-request");
    templateData.avatarContainer.classList.add("hidden");
    templateData.username.classList.add("hidden");
    templateData.requestHover.classList.add("hidden");
    templateData.checkpointContainer.classList.add("hidden");
    templateData.checkpointRestoreContainer.classList.add("hidden");
    templateData.footerToolbar.getElement().classList.add("hidden");
    if (templateData.titleToolbar) {
      templateData.titleToolbar.getElement().classList.add("hidden");
    }
    this.hideAllDeReplyTaskBar(templateData, false);
    clearNode(templateData.value);
    clearNode(templateData.detail);
    clearNode(templateData.requestTimestampContainer);
    const dividerContent = $(".pending-divider-content");
    const label3 = append(dividerContent, $("span.pending-divider-label"));
    if (element.dividerKind === "steering" /* Steering */) {
      if (element.isSystemInitiated) {
        label3.textContent = localize(12410, null);
        label3.title = localize(12411, null);
      } else {
        label3.textContent = localize(12408, null);
        label3.title = localize(12409, null);
      }
    } else {
      label3.textContent = localize(12401, null);
      label3.title = localize(12402, null);
    }
    templateData.value.appendChild(dividerContent);
  }
  renderDetail(element, templateData) {
    clearNode(templateData.detail);
    if (element.agentOrSlashCommandDetected) {
      const msg = element.slashCommand ? localize(12413, null, `${chatSubcommandLeader}${element.slashCommand.name}`) : localize(12412, null);
      reset(templateData.detail, renderFormattedText(msg, {
        actionHandler: {
          disposables: templateData.elementDisposables,
          callback: (content2) => {
            this._onDidClickRerunWithAgentOrCommandDetection.fire(element);
          }
        }
      }, $55("span.agentOrSlashCommandDetected")));
    } else if (this.rendererOptions.renderStyle !== "minimal" && !element.isComplete && !checkModeOption(this.delegate.currentChatMode(), this.rendererOptions.progressMessageAtBottomOfResponse)) {
      templateData.detail.textContent = localize(12414, null);
    }
  }
  renderConfirmationAction(element, templateData) {
    clearNode(templateData.detail);
    if (element.confirmation) {
      append(templateData.detail, $55("span.codicon.codicon-check", { "aria-hidden": "true" }));
      append(templateData.detail, $55("span.confirmation-text", void 0, localize(12389, null, element.confirmation)));
      templateData.header?.classList.remove("header-disabled");
      templateData.header?.classList.add("partially-disabled");
    }
  }
  renderAvatar(element, templateData) {
    if (isPendingDividerVM(element)) {
      return;
    }
    let icon2;
    if (isResponseVM(element)) {
      icon2 = this.getAgentIcon(element.agent?.metadata);
    } else if (isRequestVM(element)) {
      icon2 = element.avatarIcon ?? Codicon.account;
    } else {
      icon2 = Codicon.account;
    }
    if (icon2 instanceof URI) {
      const avatarIcon = $("img.icon");
      const ocSrc = FileAccess.uriToBrowserUri(icon2).toString(true);
      // AllDe p21: 头像图片偶尔加载失败（扩展资源尚未就绪等）会显示破图：先重试两次，仍失败就换成默认图标
      let ocTries = 0;
      avatarIcon.onerror = () => {
        if (ocTries++ < 2) {
          setTimeout(() => {
            if (avatarIcon.isConnected) avatarIcon.src = ocSrc + (ocSrc.includes("?") ? "&" : "?") + "oc_r=" + ocTries;
          }, 400 * ocTries);
          return;
        }
        try {
          const fb = $(ThemeIcon.asCSSSelector(Codicon.chatSparkle));
          if (avatarIcon.parentElement) avatarIcon.parentElement.replaceWith($(".avatar.codicon-avatar", void 0, fb));
        } catch {
        }
      };
      avatarIcon.src = ocSrc;
      templateData.avatarContainer.replaceChildren($(".avatar", void 0, avatarIcon));
    } else {
      const avatarIcon = $(ThemeIcon.asCSSSelector(templateData.rowContainer.classList.contains("interactive-item-compact") ? getCompactCodicon(icon2) : icon2));
      templateData.avatarContainer.replaceChildren($(".avatar.codicon-avatar", void 0, avatarIcon));
    }
  }
  getAgentIcon(agent) {
    if (agent?.themeIcon) {
      return agent.themeIcon;
    } else if (agent?.iconDark && isDark(this.themeService.getColorTheme().type)) {
      return agent.iconDark;
    } else if (agent?.icon) {
      return agent.icon;
    } else {
      return Codicon.chatSparkle;
    }
  }
  renderChatResponseBasic(element, index2, templateData) {
    templateData.rowContainer.classList.toggle("chat-response-loading", isResponseVM(element) && !element.isComplete);
    this.finalizeCompletedResponseParts(element, templateData);
    const content2 = [];
    const isFiltered = !!element.errorDetails?.responseIsFiltered;
    if (!isFiltered) {
      content2.push({ kind: "references", references: element.contentReferences });
      const responseContent = annotateSpecialMarkdownContent(element.response.value);
      content2.push(...element.isComplete ? moveResponseOutcomeToolsAfterFinalResponse(responseContent) : responseContent);
      if (element.codeCitations.length) {
        content2.push({ kind: "codeCitations", citations: element.codeCitations });
      }
    }
    if (element.model.response === element.model.entireResponse && !element.isCanceled && element.errorDetails?.message && element.errorDetails.message !== canceledName) {
      content2.push({ kind: "errorDetails", errorDetails: element.errorDetails, isLast: getStickyScrollTargetItem(this.viewModel?.getItems() ?? []) === element });
    }
    const ocJsonRenamePart = this.getChatOcJsonRenamePart(element);
    if (ocJsonRenamePart) {
      content2.push(ocJsonRenamePart);
    }
    const ocArtifactsPart = this.getChatOcArtifactsPart(element);
    if (ocArtifactsPart) {
      content2.push(ocArtifactsPart);
    }
    const fileChangesSummaryPart = this.getChatFileChangesSummaryPart(element);
    if (fileChangesSummaryPart) {
      content2.push(fileChangesSummaryPart);
    }
    const turnPillsPart = this.getChatTurnPillsPart(element);
    if (turnPillsPart) {
      content2.push(turnPillsPart);
    }
    const workingProgress = this.shouldShowWorkingProgress(element, content2, false, templateData);
    if (workingProgress) {
      content2.push(workingProgress);
    }
    const diff4 = this.diff(templateData.renderedParts ?? [], content2, element);
    this.renderChatContentDiff(diff4, content2, element, index2, templateData);
    this.finalizeCompletedResponseParts(element, templateData);
  }
  finalizeCompletedResponseParts(element, templateData) {
    if (!element.isComplete && !element.isCanceled) {
      return;
    }
    const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
    if (lastThinking?.domNode && lastThinking.getIsActive()) {
      lastThinking.finalizeTitleIfDefault();
      lastThinking.markAsInactive();
    }
    this.finalizeAllSubagentParts(templateData, true);
  }
  shouldShowWorkingProgress(element, partsToRender, moreContentAvailable, templateData) {
    if (element.agentOrSlashCommandDetected || this.rendererOptions.renderStyle === "minimal" || element.isComplete || !checkModeOption(this.delegate.currentChatMode(), this.rendererOptions.progressMessageAtBottomOfResponse)) {
      return void 0;
    }
    if (partsToRender.some((part) => part.kind === "planReview" && !part.isUsed)) {
      return void 0;
    }
    if (endsWithActiveSubagentContent(partsToRender)) {
      return void 0;
    }
    if (isResponseVM(element)) {
      const widget = this.chatWidgetService.getWidgetBySessionResource(element.sessionResource);
      if (widget?.inputPart.hasActiveToolConfirmationCarousel) {
        const nonSubagentConfirmationCount = this.getPendingToolConfirmationCount(partsToRender, false);
        if (nonSubagentConfirmationCount > 0) {
          return {
            kind: "working",
            content: new MarkdownString().appendText(this.getConfirmationPendingLabel(nonSubagentConfirmationCount))
          };
        }
        if (this.getPendingToolConfirmationCount(partsToRender, true) > 0) {
          return void 0;
        }
        return {
          kind: "working",
          content: new MarkdownString().appendText(this.getConfirmationPendingLabel(1))
        };
      }
    }
    if (isWaitingForMcpServers(partsToRender)) {
      return void 0;
    }
    // AllDe: 「正在工作」之类的提示去掉，只留底部「运行中，用时 · token」一行（待确认的工具仍会提示）
    if (templateData?.allDeRunClock) {
      return void 0;
    }
    const workingParts = getWorkingProgressRelevantParts(partsToRender);
    const lastPart = findLastMeaningfulPart(workingParts);
    const endsWithCompletedQuestion = endsWithCompletedQuestionInteraction(workingParts);
    if (workingParts.some((part) => part.kind === "toolInvocation" && IChatToolInvocation.isStreaming(part))) {
      return void 0;
    }
    if (workingParts.some((part) => part.kind === "toolInvocation" && !IChatToolInvocation.isComplete(part) && isMcpToolInvocation(part))) {
      return void 0;
    }
    const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
    if (lastThinking && !endsWithCompletedQuestion) {
      return void 0;
    }
    if (lastPart && (lastPart.kind === "toolInvocation" || lastPart.kind === "toolInvocationSerialized")) {
      if (lastPart.isAttachedToThinking) {
        return void 0;
      }
      const isEffectivelyHiddenToolInvocation = IChatToolInvocation.isEffectivelyHidden(lastPart);
      const collapsedToolsMode = this.configService.getValue("chat.agent.thinking.collapsedTools");
      if (!isEffectivelyHiddenToolInvocation && collapsedToolsMode !== "off" /* Off */ && this.shouldPinPart(lastPart, isResponseVM(element) ? element : void 0)) {
        return void 0;
      }
    }
    const hasRenderedThinkingPart = (templateData.renderedParts ?? []).some((part) => part instanceof ChatThinkingContentPart);
    const hasEditPillMarkdown = workingParts.some((part) => part.kind === "markdownContent" && this.hasEditCodeblockUri(part));
    if (hasRenderedThinkingPart && hasEditPillMarkdown) {
      return void 0;
    }
    if (!lastPart || lastPart.kind === "references" || lastPart.kind === "markdownContent" && !moreContentAvailable && this.hasBeenCaughtUpLongEnough(element) || (lastPart.kind === "toolInvocation" || lastPart.kind === "toolInvocationSerialized") && (IChatToolInvocation.isComplete(lastPart) || IChatToolInvocation.isEffectivelyHidden(lastPart)) || (lastPart.kind === "textEditGroup" || lastPart.kind === "notebookEditGroup") && lastPart.done && !workingParts.some((part) => part.kind === "toolInvocation" && !IChatToolInvocation.isComplete(part)) || lastPart.kind === "externalEdit" && !workingParts.some((part) => part.kind === "toolInvocation" && !IChatToolInvocation.isComplete(part)) || lastPart.kind === "progressTask" && lastPart.deferred.isSettled || endsWithCompletedQuestion || lastPart.kind === "mcpServersStarting" || lastPart.kind === "mcpAuthenticationRequired" || lastPart.kind === "mcpServersStartingSlow" || lastPart.kind === "disabledClaudeHooks" || lastPart.kind === "hook") {
      return { kind: "working" };
    }
    return void 0;
  }
  getPendingToolConfirmationCount(parts, includeSubagentConfirmations) {
    return parts.filter((part) => {
      if (part.kind !== "toolInvocation") {
        return false;
      }
      const state = part.state.get();
      return state.type === IChatToolInvocation.StateKind.WaitingForConfirmation && !!state.confirmationMessages?.title && part.presentation !== "hidden" && part.source.type !== "mcp" && isSubagentToolInvocation(part) === includeSubagentConfirmations;
    }).length;
  }
  getConfirmationPendingLabel(count2) {
    return count2 === 1 ? localize(12394, null) : localize(12395, null, count2);
  }
  removeWorkingProgressContentPart(templateData) {
    const renderedParts = templateData.renderedParts;
    if (!renderedParts) {
      return;
    }
    for (let i2 = renderedParts.length - 1; i2 >= 0; i2--) {
      const part = renderedParts[i2];
      if (part instanceof ChatWorkingProgressContentPart) {
        part.dispose();
        part.domNode?.remove();
        renderedParts.splice(i2, 1);
        this.fireItemHeightChange(templateData);
        return;
      }
    }
  }
  updateWorkingProgressForPendingConfirmations(templateData) {
    const originalElement = templateData.currentElement;
    queueMicrotask(() => {
      if (templateData.currentElement !== originalElement) {
        return;
      }
      this.doUpdateWorkingProgressForPendingConfirmations(templateData);
    });
  }
  doUpdateWorkingProgressForPendingConfirmations(templateData) {
    const element = templateData.currentElement;
    if (!isResponseVM(element)) {
      return;
    }
    const pendingConfirmationCount = this.getPendingToolConfirmationCount(element.response.value, false);
    if (pendingConfirmationCount === 0) {
      this.removeWorkingProgressContentPart(templateData);
      return;
    }
    const workingProgressPart = this.getWorkingProgressContentPart(templateData);
    if (workingProgressPart) {
      workingProgressPart.updateWorkingContent(new MarkdownString().appendText(this.getConfirmationPendingLabel(pendingConfirmationCount)));
    }
  }
  getWorkingProgressContentPart(templateData) {
    const renderedParts = templateData.renderedParts;
    if (!renderedParts) {
      return void 0;
    }
    for (let i2 = renderedParts.length - 1; i2 >= 0; i2--) {
      const part = renderedParts[i2];
      if (part instanceof ChatWorkingProgressContentPart) {
        return part;
      }
    }
    return void 0;
  }
  createUpdateWorkingProgressOnConfirmationEnd(toolInvocation, templateData) {
    if (this.workingProgressConfirmationEndListeners.has(toolInvocation)) {
      return void 0;
    }
    this.workingProgressConfirmationEndListeners.add(toolInvocation);
    let wasWaitingForConfirmation = false;
    const disposable = autorun((reader) => {
      const currentState = toolInvocation.state.read(reader);
      const isWaitingForConfirmation = currentState.type === IChatToolInvocation.StateKind.WaitingForConfirmation;
      if (wasWaitingForConfirmation && !isWaitingForConfirmation) {
        this.updateWorkingProgressForPendingConfirmations(templateData);
        this.workingProgressConfirmationEndListeners.delete(toolInvocation);
        disposable.dispose();
      }
      wasWaitingForConfirmation = isWaitingForConfirmation;
    });
    return toDisposable(() => {
      this.workingProgressConfirmationEndListeners.delete(toolInvocation);
      disposable.dispose();
    });
  }
  hasBeenCaughtUpLongEnough(element) {
    const lastRenderTime = element.renderData?.lastRenderTime;
    if (typeof lastRenderTime !== "number" || lastRenderTime === 0) {
      return false;
    }
    return Date.now() - lastRenderTime >= WORKING_CAUGHT_UP_DEBOUNCE_MS;
  }
  /**
   * Returns the last part that visually contributes to the response, skipping
   * empty markdown placeholders.
   */
  /**
   * True while we have caught up to streamed markdown but are still within the
   * {@link WORKING_CAUGHT_UP_DEBOUNCE_MS} window before the working indicator
   * should appear. The progressive render loop keeps polling in this state so
   * the indicator can still surface after a genuine pause, instead of being
   * dropped when the loop would otherwise stop (the debounce itself avoids
   * flicker during normal token streaming).
   */
  isWorkingProgressDebouncePending(element, partsToRender) {
    if (element.isComplete) {
      return false;
    }
    if (partsToRender.some((part) => part.kind === "working")) {
      return false;
    }
    return findLastMeaningfulPart(getWorkingProgressRelevantParts(partsToRender))?.kind === "markdownContent" && !this.hasBeenCaughtUpLongEnough(element);
  }
  getChatFileChangesSummaryPart(element) {
    if (this.isBlueprintSession(element?.sessionResource)) {
      return void 0;
    }
    if (this.shouldShowPillsSummary(element) || !this.shouldShowFileChangesSummary(element)) {
      return void 0;
    }
    const sessionType = getChatSessionType(element.sessionResource);
    if (!isAgentHostTarget(sessionType) && !element.model.entireResponse.value.some((part) => part.kind === "textEditGroup" || part.kind === "notebookEditGroup")) {
      return void 0;
    }
    return { kind: "changesSummary", requestId: element.requestId, sessionResource: element.sessionResource };
  }
  /** allde chat-artifacts v2: 回复完成后，在底部显示本轮改动的文件（Cursor 式）与本轮生成的产物（WorkBuddy 式）。 */
  getChatOcJsonRenamePart(element) {
    const parsed = ocExtractMathematicianJsonReply(element);
    if (!parsed) {
      return void 0;
    }
    const stateKey = `${element.sessionResource.toString()}::${element.id}`;
    return {
      kind: "ocJsonRename",
      stateKey,
      baseName: parsed.baseName,
      requestId: element.requestId,
      sessionResource: element.sessionResource
    };
  }
  getChatOcArtifactsPart(element) {
    if (!element.isComplete || element.isCanceled || this.configService.getValue("allde.chat.showArtifacts") === false) {
      return void 0;
    }
    const edits = ocCollectTurnEdits(element);
    const artifacts = ocCollectTurnArtifacts(element);
    const webSources = ocCollectTurnWebSources(element);
    const related = ocCollectTurnRelatedFiles(element);
    const editReceipt = recordedTurnStats(element.model ?? element);
    if (!editReceipt && !edits.length && !artifacts.length && !webSources.length && !related.uris.length && !related.candidates.length) {
      return void 0;
    }
    return { kind: "ocArtifacts", requestId: element.requestId, sessionResource: element.sessionResource, text: "", edits, editReceipt, artifacts, webSources, relatedUris: related.uris, candidates: related.candidates, turnStartMs: related.turnStartMs };
  }
  getChatTurnPillsPart(element) {
    if (this.isBlueprintSession(element?.sessionResource)) {
      return void 0;
    }
    if (!this.shouldShowPillsSummary(element)) {
      return void 0;
    }
    return {
      kind: "turnPills",
      requestId: element.requestId,
      sessionResource: element.sessionResource,
      isLastTurn: element.session.model.lastRequest?.id === element.requestId
    };
  }
  renderChatRequest(element, index2, templateData) {
    templateData.stickyScrollSource = void 0;
    templateData.rowContainer.classList.toggle("chat-response-loading", false);
    templateData.rowContainer.classList.toggle("pending-request", !!element.pendingKind);
    const isSystemInitiated = this.isSystemInitiatedRequestVM(element);
    templateData.rowContainer.classList.toggle("system-initiated-request", isSystemInitiated);
    templateData.rowContainer.classList.toggle("terminal-command-request", !isSystemInitiated && element.isTerminalCommand);
    if (isSystemInitiated) {
      this.renderSystemInitiatedRequest(element, templateData);
      return;
    }
    if (element.pendingKind && this._pendingDragController) {
      templateData.rowContainer.dataset.pendingRequestId = element.id;
      templateData.rowContainer.dataset.pendingKind = element.pendingKind;
      const sameKindCount = (this.viewModel?.model.getPendingRequests() ?? []).filter((p) => p.kind === element.pendingKind).length;
      if (sameKindCount > 1) {
        const handle2 = $(".chat-pending-drag-handle" + ThemeIcon.asCSSSelector(Codicon.gripper));
        templateData.rowContainer.prepend(handle2);
        templateData.dragHandle = handle2;
        this._pendingDragController.attachDragHandle(element, handle2, templateData.rowContainer, templateData.elementDisposables);
      }
    }
    const isStickyScrollRow = !!findParentWithClass(templateData.rowContainer, "monaco-tree-sticky-row");
    if (element.id === this.viewModel?.editing?.id && !isStickyScrollRow) {
      this._onDidRerender.fire(templateData);
    }
    if (this.configService.getValue("chat.editRequests") !== "none" && this.rendererOptions.editable) {
      templateData.elementDisposables.add(addDisposableListener(templateData.rowContainer, EventType.KEY_DOWN, (e) => {
        const ev = new StandardKeyboardEvent(e);
        if (ev.equals(10 /* Space */) || ev.equals(3 /* Enter */)) {
          if (this.viewModel?.editing?.id !== element.id) {
            ev.preventDefault();
            ev.stopPropagation();
            this._onDidClickRequest.fire(templateData);
          }
        }
      }));
    }
    let content2 = [];
    const explicitFileOrImageVariables = element.variables.filter(isExplicitFileOrImageVariableEntry);
    const explicitImageVariables = explicitFileOrImageVariables.filter((variable) => variable.kind === "image");
    const explicitFileOrDirectoryVariables = element.variables.filter((variable) => variable.kind === "file" || variable.kind === "directory" || (isPasteVariableEntry(variable) && !isMessageQuote(variable)));
    const otherVariables = element.variables.filter((variable) => !isExplicitFileOrImageVariableEntry(variable) && !isPasteVariableEntry(variable) && !isAiPeerInternalVariable(variable));
    const isStickyAndEditing = !element.confirmation && isStickyScrollRow && element.id === this.viewModel?.editing?.id;
    if (!element.confirmation && !isStickyAndEditing) {
      const requestMarkdown = this.getRequestMarkdown(element, explicitFileOrImageVariables);
      if (requestMarkdown) {
        content2 = [{ content: new MarkdownString(requestMarkdown), kind: "markdownContent" }];
      }
      if (this.rendererOptions.renderStyle === "minimal" && !element.isComplete) {
        templateData.value.classList.add("inline-progress");
        templateData.elementDisposables.add(toDisposable(() => templateData.value.classList.remove("inline-progress")));
        content2.push({ content: new MarkdownString("<span></span>", { supportHtml: true }), kind: "markdownContent" });
      } else {
        templateData.value.classList.remove("inline-progress");
      }
    }
    clearNode(templateData.value);
    if (!isStickyScrollRow) {
      try {
        this._ocAiPeerStorage ??= this.instantiationService.invokeFunction((accessor) => accessor.get(IStorageService));
      } catch {}
      renderAllDeAiPeerRequestBadge(templateData.rowContainer, templateData.value, element, this._ocAiPeerStorage, this.commandService);
    }
    const isFirstRequest = this.viewModel?.model.getRequests()[0]?.id === element.id;
    if (!isStickyScrollRow && (element.origin || this.environmentService.isSessionsWindow && isFirstRequest)) {
      const requestOriginPart = this.instantiationService.createInstance(ChatRequestOriginPart, element.sessionResource, element.origin);
      templateData.value.appendChild(requestOriginPart.domNode);
      templateData.elementDisposables.add(requestOriginPart);
    }
    const parts = [];
    if (!isStickyScrollRow) {
      renderSentQuotes(templateData.value, this.delegate.getQuoteWidget?.(), element);
      const explicitImageAttachmentsPart = explicitImageVariables.length ? this.renderAttachments(explicitImageVariables, element.contentReferences, element.modelId, templateData, element.resolvedModelId) : void 0;
      if (explicitImageAttachmentsPart?.domNode) {
        explicitImageAttachmentsPart.domNode.classList.add("chat-request-attachment-cards", "chat-request-image-attachments");
        explicitImageAttachmentsPart.domNode.style.display = "flex";
        explicitImageAttachmentsPart.domNode.style.flexDirection = "column";
        explicitImageAttachmentsPart.domNode.style.alignItems = "flex-end";
        explicitImageAttachmentsPart.domNode.style.flexWrap = "nowrap";
        templateData.value.appendChild(explicitImageAttachmentsPart.domNode);
        templateData.elementDisposables.add(explicitImageAttachmentsPart);
      }
      const explicitFileAttachmentsPart = explicitFileOrDirectoryVariables.length ? this.renderAttachments(explicitFileOrDirectoryVariables, element.contentReferences, element.modelId, templateData) : void 0;
      if (explicitFileAttachmentsPart?.domNode) {
        explicitFileAttachmentsPart.domNode.classList.add("chat-request-attachment-cards", "chat-request-file-attachments");
        explicitFileAttachmentsPart.domNode.style.display = "flex";
        explicitFileAttachmentsPart.domNode.style.flexDirection = "column";
        explicitFileAttachmentsPart.domNode.style.alignItems = "flex-end";
        explicitFileAttachmentsPart.domNode.style.flexWrap = "nowrap";
        templateData.value.appendChild(explicitFileAttachmentsPart.domNode);
        templateData.elementDisposables.add(explicitFileAttachmentsPart);
      }
      if (otherVariables.length) {
        const otherAttachmentsPart = this.renderAttachments(otherVariables, element.contentReferences, element.modelId, templateData);
        if (otherAttachmentsPart.domNode) {
          templateData.value.appendChild(otherAttachmentsPart.domNode);
        }
        templateData.elementDisposables.add(otherAttachmentsPart);
      }
    }
    const contentContainer = templateData.value;
    if (isStickyAndEditing) {
      const store = new DisposableStore();
      templateData.elementDisposables.add(store);
      const editingText = this.delegate.getEditingValue?.() || "";
      const editingTextContent = $("span", void 0, editingText);
      const container3 = $(".rendered-markdown");
      const innerContent = $(".chat-request-text");
      innerContent.classList.add("sticky-editing");
      innerContent.appendChild(editingTextContent);
      container3.appendChild(innerContent);
      if (this.rendererOptions.renderStyle === "minimal" && !element.isComplete) {
        templateData.value.classList.add("inline-progress");
        templateData.elementDisposables.add(toDisposable(() => templateData.value.classList.remove("inline-progress")));
        container3.appendChild($("span"));
      } else {
        templateData.value.classList.remove("inline-progress");
      }
      container3.tabIndex = 0;
      if (this.configService.getValue("chat.editRequests") === "inline" && this.rendererOptions.editable) {
        container3.classList.add("clickable");
        store.add(addDisposableListener(container3, EventType.CLICK, (e) => {
          if (this.viewModel?.editing?.id === element.id) {
            return;
          }
          const selection = getWindow(templateData.rowContainer).getSelection();
          if (selection && !selection.isCollapsed && selection.toString().length > 0) {
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          this._onDidClickRequest.fire(templateData);
        }));
        store.add(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), container3, localize(12404, null), { trapFocus: true }));
      }
      store.add(addDisposableListener(container3, EventType.FOCUS, () => {
        this.hoverVisible(templateData.requestHover);
      }));
      store.add(addDisposableListener(container3, EventType.BLUR, () => {
        this.hoverHidden(templateData.requestHover);
      }));
      contentContainer.appendChild(container3);
      templateData.stickyScrollSource = container3;
      const editingTextPart = {
        domNode: container3,
        hasSameContent: (other) => other.kind === "markdownContent",
        dispose: () => store.dispose(),
        addDisposable: (disposable) => store.add(disposable)
      };
      parts.push(editingTextPart);
    }
    let inlineSlashCommandRendered = false;
    let codeBlockStartIndex = 0;
    content2.forEach((data, contentIndex) => {
      const context2 = {
        element,
        elementIndex: index2,
        contentIndex,
        content: content2,
        container: templateData.rowContainer,
        editorPool: this._editorPool,
        diffEditorPool: this._diffEditorPool,
        currentWidth: this._currentLayoutWidth,
        onDidChangeVisibility: this._onDidChangeVisibility.event,
        inlineTextModels: this._inlineTextModels,
        codeBlockStartIndex,
        treeStartIndex: 0
        // no trees in requests
      };
      const newPart = this.renderChatContentPart(data, templateData, context2);
      if (newPart) {
        if (data.kind === "markdownContent" && newPart.domNode) {
          templateData.stickyScrollSource ??= newPart.domNode;
        }
        if (isStickyScrollRow && data.kind === "markdownContent" && newPart.domNode) {
          const firstBlock = newPart.domNode.firstElementChild;
          newPart.domNode.classList.toggle("chat-request-has-more", !!firstBlock?.nextElementSibling);
        }
        if (!isStickyScrollRow && this.rendererOptions.renderDetectedCommandsWithRequest && !inlineSlashCommandRendered && element.agentOrSlashCommandDetected && element.slashCommand && data.kind === "markdownContent") {
          if (newPart.domNode) {
            newPart.domNode.style.display = "inline-flex";
          }
          const cmdPart = this.instantiationService.createInstance(ChatAgentCommandContentPart, element.slashCommand, () => this._onDidClickRerunWithAgentOrCommandDetection.fire({ sessionResource: element.sessionResource, requestId: element.id }));
          contentContainer.appendChild(cmdPart.domNode);
          parts.push(cmdPart);
          inlineSlashCommandRendered = true;
        }
        if (newPart.domNode && !newPart.domNode.parentElement) {
          contentContainer.appendChild(newPart.domNode);
        }
        parts.push(newPart);
        codeBlockStartIndex += newPart.codeblocks?.length ?? 0;
      }
    });
    if (templateData.renderedParts) {
      dispose(templateData.renderedParts);
    }
    templateData.renderedParts = parts;
    ocStampChatRequestTimestamps(element, templateData);
    if (isStickyScrollRow && this.stickyScrollTemplateDataByRequestId.get(element.id) !== templateData) {
      this.stickyScrollTemplateDataByRequestId.set(element.id, templateData);
      templateData.elementDisposables.add(toDisposable(() => {
        if (this.stickyScrollTemplateDataByRequestId.get(element.id) === templateData) {
          this.stickyScrollTemplateDataByRequestId.delete(element.id);
        }
      }));
    }
    const stickyScrollSourcePart = parts.find((part) => part.domNode === templateData.stickyScrollSource);
    if (stickyScrollSourcePart?.addDisposable && templateData.stickyScrollSource?.classList.contains("clickable")) {
      stickyScrollSourcePart.addDisposable(this.registerSynchronizedRequestBubbleHover(element.id, templateData, templateData.stickyScrollSource));
    }
    if (!isStickyScrollRow && !element.pendingKind && !element.confirmation && this.rendererOptions.renderStyle !== "minimal" && templateData.value.childElementCount > 0) {
      const timestamp = renderChatRequestTimestamp(templateData.requestTimestampContainer, element.requestTimestamp);
      if (timestamp?.hoverText) {
        templateData.elementDisposables.add(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), timestamp.element, timestamp.hoverText));
      } else if (timestamp) {
        let requestTimingBounds;
        templateData.elementDisposables.add(addDisposableListener(timestamp.element, EventType.MOUSE_OVER, (e) => {
          const target = isHTMLElement(e.target) ? e.target.closest(".chat-request-relative") : void 0;
          if (!isHTMLElement(target) || !timestamp.element.contains(target)) {
            return;
          }
          const bounds = target.getBoundingClientRect();
          requestTimingBounds = bounds;
          timestamp.element.classList.add("chat-request-flip-reset");
          timestamp.element.classList.remove("chat-request-flip-active");
          timestamp.element.classList.toggle("chat-request-flip-down", e.clientY < bounds.top + bounds.height / 2);
          void timestamp.element.offsetWidth;
          timestamp.element.classList.remove("chat-request-flip-reset");
          void timestamp.element.offsetWidth;
          timestamp.element.classList.add("chat-request-flip-active");
        }));
        templateData.elementDisposables.add(addDisposableListener(timestamp.element, EventType.MOUSE_MOVE, (e) => {
          if (requestTimingBounds && (e.clientX < requestTimingBounds.left || e.clientX > requestTimingBounds.right || e.clientY < requestTimingBounds.top || e.clientY > requestTimingBounds.bottom)) {
            requestTimingBounds = void 0;
            timestamp.element.classList.remove("chat-request-flip-active");
          }
        }));
        templateData.elementDisposables.add(addDisposableListener(timestamp.element, EventType.MOUSE_LEAVE, () => {
          requestTimingBounds = void 0;
          timestamp.element.classList.remove("chat-request-flip-active");
        }));
        templateData.elementDisposables.add(addDisposableListener(timestamp.element, EventType.FOCUS, () => {
          timestamp.element.classList.remove("chat-request-flip-active", "chat-request-flip-down");
        }));
      }
    }
  }
  getRequestMarkdown(element, explicitFileOrImageVariables = element.variables.filter(isExplicitFileOrImageVariableEntry)) {
    const markdown = isChatFollowup(element.message) ? element.message.message : this.markdownDecorationsRenderer.convertParsedRequestToMarkdown(element.sessionResource, element.message);
    const attachmentSummary = !element.messageText.trim() && !explicitFileOrImageVariables.length ? getExplicitFileOrImageAttachmentSummary(element.variables) : void 0;
    return markdown.trim() ? markdown : attachmentSummary;
  }
  requestHasStickyScrollContent(element) {
    const isEditing = element.id === this.viewModel?.editing?.id;
    const editingValue = isEditing ? this.delegate.getEditingValue?.() ?? "" : void 0;
    const contentKey = isEditing ? `editing:${editingValue}` : element.dataId;
    const cached = this.stickyScrollRequestContentById.get(element.id);
    if (cached?.contentKey === contentKey) {
      return cached.hasContent;
    }
    const hasContent = isEditing ? !!editingValue?.trim() : !!this.getRequestMarkdown(element)?.trim();
    this.stickyScrollRequestContentById.set(element.id, { contentKey, hasContent });
    this.stickyScrollSourceWidthRatioByRequestId.delete(element.id);
    this.stickyScrollSourceRangesByRequestId.delete(element.id);
    return hasContent;
  }
  updateStickyScrollSourceRange(element, templateData) {
    if (!this.delegate.isStickyScrollEnabled() || templateData.currentElement !== element) {
      return;
    }
    const stickyScrollRow = findParentWithClass(templateData.rowContainer, "monaco-tree-sticky-row");
    const isStickyScrollRow = !!stickyScrollRow;
    const requestBubble = templateData.stickyScrollSource;
    if (!requestBubble?.textContent?.trim()) {
      this.rejectStickyScrollSourceRange(element.id, isStickyScrollRow);
      return;
    }
    if (isStickyScrollRow && !templateData.rowContainer.isConnected) {
      templateData.elementDisposables.add(scheduleAtNextAnimationFrame(getWindow(templateData.rowContainer), () => {
        if (templateData.currentElement === element && templateData.rowContainer.isConnected) {
          this.updateStickyScrollSourceRange(element, templateData);
        }
      }));
      return;
    }
    if (isStickyScrollRow) {
      this.updateStickyScrollRequestWidth(element.id, requestBubble);
    }
    const requestBounds = requestBubble.getBoundingClientRect();
    if (isStickyScrollRow) {
      const stickyRowBounds = stickyScrollRow.getBoundingClientRect();
      const visibleWidth = Math.min(requestBounds.right, stickyRowBounds.right) - Math.max(requestBounds.left, stickyRowBounds.left);
      const visibleHeight = Math.min(requestBounds.bottom, stickyRowBounds.bottom) - Math.max(requestBounds.top, stickyRowBounds.top);
      if (visibleHeight <= 0 || visibleWidth <= 0) {
        this.rejectStickyScrollSourceRange(element.id, true);
        return;
      }
      const previousRange = this.stickyScrollSourceRangesByRequestId.get(element.id);
      const stickyNodeHeight2 = this.delegate.stickyScrollTopPadding + requestBounds.height;
      if (!previousRange || previousRange.stickyNodeHeight !== stickyNodeHeight2) {
        this.stickyScrollSourceRangesByRequestId.set(element.id, {
          start: previousRange?.start ?? 0,
          end: previousRange?.end ?? this.delegate.stickyScrollTopPadding + requestBounds.height,
          stickyNodeHeight: stickyNodeHeight2
        });
        this.scheduleStickyScrollStateRefresh();
      }
      return;
    }
    this.updateStickyScrollSourceWidthRatio(element.id, requestBubble, requestBounds.width);
    const rowBounds = templateData.rowContainer.getBoundingClientRect();
    const start = Math.max(0, requestBounds.top - rowBounds.top - this.delegate.stickyScrollTopPadding);
    const end = requestBounds.bottom - rowBounds.top;
    if (requestBounds.height <= 0 || end <= start) {
      return;
    }
    const stickyNodeHeight = this.stickyScrollSourceRangesByRequestId.get(element.id)?.stickyNodeHeight;
    this.stickyScrollSourceRangesByRequestId.set(element.id, { start, end, stickyNodeHeight });
  }
  updateStickyScrollRequestWidth(requestId, requestBubble) {
    const widthRatio = this.stickyScrollSourceWidthRatioByRequestId.get(requestId);
    if (widthRatio !== void 0) {
      if (this.appliedStickyScrollWidthRatioByBubble.get(requestBubble) !== widthRatio) {
        requestBubble.style.boxSizing = "border-box";
        requestBubble.style.width = `${widthRatio * 100}%`;
        requestBubble.style.maxWidth = "none";
        this.appliedStickyScrollWidthRatioByBubble.set(requestBubble, widthRatio);
      }
    } else if (this.appliedStickyScrollWidthRatioByBubble.delete(requestBubble)) {
      requestBubble.style.removeProperty("box-sizing");
      requestBubble.style.removeProperty("width");
      requestBubble.style.removeProperty("max-width");
    }
  }
  updateStickyScrollSourceWidthRatio(requestId, requestBubble, requestWidth) {
    const requestParentWidth = requestBubble.parentElement?.getBoundingClientRect().width;
    if (requestWidth > 0 && requestParentWidth && requestParentWidth > 0) {
      this.stickyScrollSourceWidthRatioByRequestId.set(requestId, requestWidth / requestParentWidth);
    } else {
      this.stickyScrollSourceWidthRatioByRequestId.delete(requestId);
    }
  }
  registerSynchronizedRequestBubbleHover(requestId, templateData, requestBubble) {
    const disposables = new DisposableStore();
    const setHovered = (hovered) => {
      if (hovered) {
        this.hoveredRequestBubbleByRequestId.set(requestId, requestBubble);
      } else if (this.hoveredRequestBubbleByRequestId.get(requestId) === requestBubble) {
        this.hoveredRequestBubbleByRequestId.delete(requestId);
      } else {
        return;
      }
      this.updateSynchronizedRequestBubbleHover(requestId);
    };
    disposables.add(addDisposableListener(requestBubble, EventType.MOUSE_ENTER, () => setHovered(true)));
    disposables.add(addDisposableListener(requestBubble, EventType.MOUSE_LEAVE, () => setHovered(false)));
    if (requestBubble.matches(":hover")) {
      setHovered(true);
    } else {
      this.updateSynchronizedRequestBubbleHover(requestId);
    }
    disposables.add(toDisposable(() => {
      setHovered(false);
      templateData.rowContainer.classList.remove("request-bubble-hovered");
    }));
    return disposables;
  }
  updateSynchronizedRequestBubbleHover(requestId) {
    const hovered = this.hoveredRequestBubbleByRequestId.has(requestId);
    this.templateDataByRequestId.get(requestId)?.rowContainer.classList.toggle("request-bubble-hovered", hovered);
    this.stickyScrollTemplateDataByRequestId.get(requestId)?.rowContainer.classList.toggle("request-bubble-hovered", hovered);
  }
  rejectStickyScrollSourceRange(requestId, refreshStickyScroll) {
    const alreadyRejected = this.stickyScrollSourceRangesByRequestId.get(requestId) === null;
    this.stickyScrollSourceRangesByRequestId.set(requestId, null);
    if (refreshStickyScroll && !alreadyRejected) {
      this.scheduleStickyScrollStateRefresh();
    }
  }
  scheduleStickyScrollSourceRangeRefresh() {
    if (!this.delegate.isStickyScrollEnabled()) {
      return;
    }
    this.pendingStickyScrollSourceRangeRefresh.value = scheduleAtNextAnimationFrame(getWindow(this.delegate.container), () => {
      this.refreshStickyScrollSourceRanges();
      this.delegate.refreshStickyScroll();
    });
  }
  scheduleStickyScrollStateRefresh() {
    this.pendingStickyScrollStateRefresh.value = scheduleAtNextAnimationFrame(getWindow(this.delegate.container), () => {
      this.delegate.refreshStickyScroll();
    });
  }
  renderSystemInitiatedRequest(element, templateData) {
    clearNode(templateData.value);
    if (templateData.renderedParts) {
      dispose(templateData.renderedParts);
    }
    templateData.renderedParts = [];
    const agentMerge = element.systemInitiatedLabel === void 0 ? parseAgentMergePrompt(element.messageText) : void 0;
    if (agentMerge) {
      const agentMergePart = this.instantiationService.createInstance(ChatAgentMergeContentPart, agentMerge, element.sessionResource, this.chatContentMarkdownRenderer);
      templateData.elementDisposables.add(agentMergePart);
      templateData.value.appendChild(agentMergePart.domNode);
      return;
    }
    const label3 = element.systemInitiatedLabel ?? element.messageText;
    const notificationPart = this.instantiationService.createInstance(
      ChatSystemNotificationContentPart,
      { kind: "systemNotification", content: new MarkdownString(label3) },
      this.chatContentMarkdownRenderer
    );
    templateData.elementDisposables.add(notificationPart);
    templateData.value.appendChild(notificationPart.domNode);
  }
  /**
   * Smooth streaming render path — event-driven, rAF-batched.
   *
   * Does a render pass that feeds the full content through
   * `getNextProgressiveRenderContent` → `diff` → `renderChatContentDiff`,
   * where the morpher intercepts markdown appends and schedules
   * rAF-batched re-renders through the standard markdown pipeline.
   *
   * Called on every `renderElement` invocation (which fires each time
   * the model changes). On completion/cancellation the morpher's
   * content is already correctly rendered, so we do a final diff pass
   * (not a destructive re-render) to finalize non-markdown parts like
   * thinking indicators, error details, and code citations.
   */
  doIncrementalRender(element, index2, templateData) {
    if (!this._isVisible) {
      return;
    }
    const rate = this.getProgressiveRenderRate(element);
    this._updateMorpherRate(templateData, rate, element.isComplete || element.isCanceled);
    if (element.isCanceled || element.isComplete) {
      element.renderData = void 0;
      templateData.rowContainer.classList.toggle("chat-response-loading", false);
      this.renderChatResponseBasic(element, index2, templateData);
      return;
    }
    templateData.rowContainer.classList.toggle("chat-response-loading", true);
    const contentForThisTurn = this.getNextProgressiveRenderContent(element, templateData);
    const partsToRender = this.diff(templateData.renderedParts ?? [], contentForThisTurn.content, element);
    const contentIsAlreadyRendered = partsToRender.every((part) => part === null);
    if (!contentIsAlreadyRendered) {
      this.renderChatContentDiff(partsToRender, contentForThisTurn.content, element, index2, templateData);
    }
  }
  /**
   * Propagate the stream's word-rate estimate to any active morpher's
   * word buffer so it reveals content at the model's speed.
   */
  _updateMorpherRate(templateData, rate, isComplete) {
    const renderedParts = templateData.renderedParts;
    if (!renderedParts) {
      return;
    }
    for (const part of renderedParts) {
      if (part instanceof ChatMarkdownContentPart) {
        part.updateStreamRate(rate, isComplete);
      }
    }
  }
  logIncrementalRenderingTelemetry() {
    if (this._incrementalRenderingTelemetryLogged) {
      return;
    }
    this._incrementalRenderingTelemetryLogged = true;
    this.telemetryService.publicLog2("chatIncrementalRenderingSettings", {
      animationStyle: this.configService.getValue("chat.experimental.incrementalRendering.animationStyle" /* IncrementalRenderingStyle */) ?? "none",
      buffering: this.configService.getValue("chat.experimental.incrementalRendering.buffering" /* IncrementalRenderingBuffering */) ?? "word"
    });
  }
  /**
   *	@returns true if progressive rendering should be considered complete- the element's data is fully rendered or the view is not visible
   */
  doNextProgressiveRender(element, index2, templateData, isInRenderElement) {
    if (!this._isVisible) {
      return true;
    }
    if (element.isCanceled) {
      this.traceLayout("doNextProgressiveRender", `canceled, index=${index2}`);
      element.renderData = void 0;
      this.renderChatResponseBasic(element, index2, templateData);
      return true;
    }
    templateData.rowContainer.classList.toggle("chat-response-loading", true);
    this.traceLayout("doNextProgressiveRender", `START progressive render, index=${index2}`);
    const contentForThisTurn = this.getNextProgressiveRenderContent(element, templateData);
    const partsToRender = this.diff(templateData.renderedParts ?? [], contentForThisTurn.content, element);
    const contentIsAlreadyRendered = partsToRender.every((part) => part === null);
    if (contentIsAlreadyRendered) {
      if (contentForThisTurn.moreContentAvailable) {
        this.traceLayout("doNextProgressiveRender", "not rendering any new content this tick, but more available");
        return false;
      } else if (element.isComplete) {
        this.traceLayout("doNextProgressiveRender", `END progressive render, index=${index2} and clearing renderData, response is complete`);
        element.renderData = void 0;
        this.renderChatResponseBasic(element, index2, templateData);
        return true;
      } else if (this.isWorkingProgressDebouncePending(element, contentForThisTurn.content)) {
        return false;
      } else {
        return true;
      }
    }
    this.traceLayout("doNextProgressiveRender", `doing progressive render, ${partsToRender.length} parts to render`);
    this.renderChatContentDiff(partsToRender, contentForThisTurn.content, element, index2, templateData);
    return false;
  }
  renderChatContentDiff(partsToRender, contentForThisTurn, element, elementIndex, templateData) {
    const renderedParts = templateData.renderedParts ?? [];
    templateData.renderedParts = renderedParts;
    templateData.renderedContent = contentForThisTurn;
    const batchedSubagentParts = /* @__PURE__ */ new Set();
    let codeBlockStartIndex = 0;
    let treeStartIndex = 0;
    let displacedWorkingPart;
    const renderParts = () => partsToRender.forEach((partToRender, contentIndex) => {
      if (contentIndex > 0) {
        const prevPart = renderedParts[contentIndex - 1];
        if (prevPart) {
          codeBlockStartIndex += prevPart.codeblocks?.length ?? 0;
          if (prevPart instanceof ChatTreeContentPart) {
            treeStartIndex++;
          }
        }
      }
      const alreadyRenderedPart = templateData.renderedParts?.[contentIndex];
      if (!partToRender) {
        if (!templateData.renderedPartsMounted) {
          alreadyRenderedPart?.onDidRemount?.();
        }
        return;
      }
      if (partToRender.kind === "working" && displacedWorkingPart?.hasSameContent(partToRender, contentForThisTurn.slice(contentIndex + 1), element)) {
        renderedParts[contentIndex] = displacedWorkingPart;
        displacedWorkingPart = void 0;
        return;
      }
      const preserveWorkingPart = alreadyRenderedPart instanceof ChatWorkingProgressContentPart && partToRender.kind !== "working" && contentForThisTurn.slice(contentIndex + 1).some((part) => part.kind === "working");
      if (alreadyRenderedPart) {
        if (partToRender.kind === "thinking" && alreadyRenderedPart instanceof ChatThinkingContentPart) {
          if (!Array.isArray(partToRender.value)) {
            alreadyRenderedPart.updateThinking(partToRender);
          }
          renderedParts[contentIndex] = alreadyRenderedPart;
          ocStampChatResponseTimestamps(element, contentForThisTurn, renderedParts, templateData);
          return;
        } else if (alreadyRenderedPart instanceof ChatThinkingContentPart && this.shouldPinPart(partToRender, element)) {
          renderedParts[contentIndex] = alreadyRenderedPart;
          ocStampChatResponseTimestamps(element, contentForThisTurn, renderedParts, templateData);
          return;
        }
        if (partToRender.kind === "markdownContent" && alreadyRenderedPart instanceof ChatMarkdownContentPart && this.configService.getValue("chat.experimental.incrementalRendering.enabled" /* IncrementalRendering */)) {
          if (alreadyRenderedPart.tryIncrementalUpdate(partToRender)) {
            renderedParts[contentIndex] = alreadyRenderedPart;
            ocStampChatResponseTimestamps(element, contentForThisTurn, renderedParts, templateData);
            return;
          }
        }
        if (preserveWorkingPart) {
          displacedWorkingPart = alreadyRenderedPart;
        } else {
          alreadyRenderedPart.dispose();
        }
        if (alreadyRenderedPart.domNode) {
          const thinkingToolWrapper = findParentWithClass(alreadyRenderedPart.domNode, "chat-thinking-tool-wrapper");
          if (thinkingToolWrapper) {
            thinkingToolWrapper.replaceWith(alreadyRenderedPart.domNode);
          }
        }
      }
      const context2 = {
        element,
        elementIndex,
        content: contentForThisTurn,
        contentIndex,
        container: templateData.rowContainer,
        editorPool: this._editorPool,
        diffEditorPool: this._diffEditorPool,
        currentWidth: this._currentLayoutWidth,
        onDidChangeVisibility: this._onDidChangeVisibility.event,
        inlineTextModels: this._inlineTextModels,
        codeBlockStartIndex,
        treeStartIndex
      };
      const lastThinking = this.getLastThinkingPart(renderedParts);
      if (lastThinking && (partToRender.kind === "toolInvocation" || partToRender.kind === "toolInvocationSerialized" || partToRender.kind === "markdownContent" || partToRender.kind === "textEditGroup" || partToRender.kind === "externalEdit" || partToRender.kind === "hook") && this.shouldPinPart(partToRender, element)) {
        if (alreadyRenderedPart instanceof ChatMarkdownContentPart) {
          lastThinking.removeEditPillByPartId(alreadyRenderedPart.codeblocksPartId);
        }
        const newPart2 = this.renderChatContentPart(partToRender, templateData, context2, batchedSubagentParts);
        if (newPart2) {
          renderedParts[contentIndex] = newPart2;
          alreadyRenderedPart?.domNode?.remove();
        }
        ocStampChatResponseTimestamps(element, contentForThisTurn, renderedParts, templateData);
        return;
      }
      const newPart = this.renderChatContentPart(partToRender, templateData, context2, batchedSubagentParts);
      if (newPart) {
        renderedParts[contentIndex] = newPart;
        try {
          if (alreadyRenderedPart?.domNode) {
            if (newPart.domNode) {
              if (preserveWorkingPart) {
                alreadyRenderedPart.domNode.before(newPart.domNode);
              } else {
                alreadyRenderedPart.domNode.replaceWith(newPart.domNode);
              }
            } else {
              if (!preserveWorkingPart) {
                alreadyRenderedPart.domNode.remove();
              }
            }
          } else if (newPart.domNode && !newPart.domNode.parentElement) {
            templateData.value.appendChild(newPart.domNode);
          }
        } catch (err) {
          this.logService.error("ChatListItemRenderer#renderChatContentDiff: error replacing part", err);
        }
      } else {
        alreadyRenderedPart?.domNode?.remove();
      }
    });
    try {
      templateData.ocStampDeferred = true;
      renderParts();
    } finally {
      templateData.ocStampDeferred = false;
      for (const subagentPart of batchedSubagentParts) {
        try {
          subagentPart.endToolPresentationBatch();
        } catch (error) {
          this.logService.error("ChatListItemRenderer#renderChatContentDiff: error flushing subagent presentation", error);
        }
      }
    }
    displacedWorkingPart?.dispose();
    displacedWorkingPart?.domNode?.remove();
    for (let i2 = partsToRender.length; i2 < renderedParts.length; i2++) {
      const part = renderedParts[i2];
      if (part) {
        part.dispose();
        part.domNode?.remove();
        delete renderedParts[i2];
      }
    }
    const animateCollapse = templateData.wasResponseComplete === false && element.isComplete;
    this.updateCompletedResponseDisclosure(element, contentForThisTurn, templateData, animateCollapse);
    templateData.wasResponseComplete = element.isComplete;
    ocStampChatResponseTimestamps(element, contentForThisTurn, renderedParts, templateData, partsToRender);
  }
  updateAllDeLiveProgressSlot(element, content2, templateData) {
    const slot = templateData?.allDeLiveProgressSlot;
    if (!slot) return;
    if (!slot.isConnected && templateData.renderedPartsMounted) {
      templateData.allDeLiveProgressTimer?.clear();
      return;
    }
    ensureAllDeLiveProgressCss(slot.ownerDocument);
    const HOLD_MS = 2200, FADE_MS = 440;
    const msgTxt = (m2) => typeof m2 === "string" ? m2 : m2?.value || "";
    const hideSlot = (notify) => {
      templateData.allDeLiveProgressTimer?.clear();
      const had = slot.classList.contains("has-progress");
      slot.classList.remove("has-progress", "is-fading-out");
      delete slot.dataset.ocProgKey;
      delete slot.dataset.ocProgTimerKey;
      clearNode(slot);
      if (notify && had) this.fireItemHeightChange(templateData);
    };
    if (!isResponseVM(element) || this.isBlueprintSession(element.sessionResource) || !Array.isArray(content2) || !content2.length) { hideSlot(false); return; }
    const now = Date.now();
    const $h = $55;
    const cands = [];
    // live-bind: 同一条命令只出一根进度条；needPoll = 还有绑定的命令在跑，回复结束后也继续拉取它的实时进度。
    const seenCmds = /* @__PURE__ */ new Set();
    let needPoll = false;
    for (let i = 0; i < content2.length; i++) {
      const part = content2[i];
      if (!part || (part.kind !== "toolInvocation" && part.kind !== "toolInvocationSerialized")) continue;
      const data = part.toolSpecificData;
      // AllDe: 工作台把扩展卡片数据还原成 simpleToolInvocation（module-1212），旧代码只认 "alldeCard"，进度槽从未命中，终端/任务进度因此一直不显示。
      if (!data || !(data.kind === "alldeCard" || (data.kind === "simpleToolInvocation" && data.presentationStyle === "allde"))) continue;
      const pk = data.presentationKind;
      if (pk !== "terminal" && pk !== "progress") continue;
      const metrics = Array.isArray(data.metrics) ? data.metrics : [];
      const gm = (k) => { const m2 = metrics.find((x) => x && x.label === k); return m2 ? String(m2.value || "") : ""; };
      let pctS = "", step = "", speed = "", size = "", eta = "", stage = "", detail = "", startedAt = now;
      // display: temporary（默认）= 显示在触发它的那一步里（工具卡位置），完成后停留约 2 秒淡出；pinned = 固定在回复底部，完成后保留。
      // 终端命令由 run_command.progress_display 决定，report_progress 由 display 决定，都由 AI 选择。
      let display = "temporary";
      let key = element.id + ":" + (part.toolCallId || i);
      let termState = "", termLabel = "", termSub, termDurMs, termHasProg = false, termTitle = "";
      if (pk === "terminal") {
        if (data.isError || !metrics.length) continue;
        pctS = gm("__tp_percent"); step = gm("__tp_step"); speed = gm("__tp_speed"); size = gm("__tp_size"); eta = gm("__tp_eta"); stage = gm("__tp_stage");
        startedAt = Number(gm("__tp_startedAt")) || now;
        display = gm("__tp_display") === "pinned" ? "pinned" : "temporary";
        const cmdId = gm("__tp_cmd"), cardStatus = gm("__tp_status");
        let title = gm("__tp_title"), st = IChatToolInvocation.isComplete(part) ? cardStatus || "completed" : "running", exitCode = null, endedAt = 0;
        if (cmdId) {
          if (seenCmds.has(cmdId)) continue;
          seenCmds.add(cmdId);
          key = element.id + ":cmd:" + cmdId;
          // live-bind: 按 command_id 直接向扩展取这条命令的实时进度。工具调用已返回、命令转入后台、回复已结束都照常更新，直到命令真正结束。
          const live = ocTermLiveGet(this.commandService, cmdId, ocLiveProgressTracker.get(key)?.sawProgress ? 600 : 1500);
          const ent = ocTermLiveCache.get(cmdId);
          if (ent && !ent.final && !ent.unsupported) needPoll = true;
          if (live && live.status === "gone") st = cardStatus === "completed" ? "completed" : "ended";
          else if (live) {
            st = String(live.status || st);
            if (live.percent !== null && live.percent !== void 0) pctS = String(live.percent);
            if (live.step) step = live.step;
            if (live.speed) speed = live.speed;
            if (live.size) size = live.size;
            eta = live.eta || "";
            if (live.stage) stage = live.stage;
            if (live.title) title = live.title;
            if (live.startedAt) startedAt = live.startedAt;
            exitCode = live.exitCode ?? null;
            endedAt = live.endedAt || 0;
          }
        }
        termHasProg = Boolean(pctS || step || speed || size || eta);
        if (!termHasProg && !ocLiveProgressTracker.get(key)?.sawProgress) continue;
        const running = st === "running";
        termState = running ? "running" : st === "completed" && !exitCode ? "completed" : st === "failed" || st === "completed" ? "error" : "ended";
        termDurMs = endedAt && startedAt ? Math.max(0, endedAt - startedAt) : data.durationMs;
        const base = title || "运行命令";
        termTitle = base;
        termLabel = running ? base : termState === "completed" ? `${base} · 已完成` : termState === "error" ? `${base} · 失败${exitCode !== null && exitCode !== void 0 ? `（退出码 ${exitCode}）` : ""}` : `${base} · ${st === "cancelled" ? "已取消" : st === "killed" ? "已终止" : "已结束"}`;
        const subParts = [size, speed ? `速度 ${speed}` : "", running && eta ? `剩余 ${eta}` : ""].filter(Boolean);
        termSub = subParts.length ? subParts.join(" · ") : stage && stage !== base ? stage : "";
      } else {
        pctS = gm("percent"); step = gm("step");
        startedAt = Number(gm("startedAt")) || now;
        stage = msgTxt(part.pastTenseMessage) || msgTxt(part.invocationMessage) || "";
        detail = data.summary || "";
        display = gm("display") === "pinned" ? "pinned" : "temporary";
      }
      // progress-state: report_progress 的工具调用一返回就是“已完成”，真实状态看参数里的 status（metrics.state），否则进度条会提前显示满格。
      const progState = pk === "progress" ? gm("state") : "";
      const isDone = pk === "terminal" ? termState !== "running" : progState ? progState !== "running" || element.isComplete : IChatToolInvocation.isComplete(part);
      const rec = ocLiveProgressTracker.get(key);
      const pctOf = (fallback) => pctS !== "" && Number.isFinite(Number(pctS)) ? Math.max(0, Math.min(100, Number(pctS))) : fallback;
      if (!isDone) {
        const stAt = rec?.startedAt || startedAt;
        cands.push({ key, display, host: part.toolCallId, state: "running", pct: pctOf(void 0), step, speed, size, eta, stage, detail, label: termLabel, sub: termSub, startedAt: stAt, durationMs: data.durationMs });
        ocLiveProgressTracker.set(key, { seenRunning: true, dismissed: false, completedAt: 0, startedAt: stAt, sawProgress: Boolean(rec?.sawProgress || termHasProg) });
        continue;
      }
      const endState = pk === "terminal" ? termState : data.isError || progState === "failed" ? "error" : "completed";
      const endCand = { key, display, host: part.toolCallId, state: endState, pct: endState === "completed" ? 100 : pctOf(endState === "ended" ? void 0 : 100), step, speed, size, eta: "", stage, detail, label: termLabel, sub: termSub, startedAt: rec?.startedAt || startedAt, durationMs: pk === "terminal" ? termDurMs : data.durationMs };
      if (pk === "terminal") {
        // 只为真正跑过一阵、有过实时进度的命令保留进度条，避免 df 之类输出里带 % 的瞬时命令也留一根。
        if (Number.isFinite(endCand.durationMs) && endCand.durationMs < 1500) continue;
        // 没亲眼看到过实时进度的（例如重新打开对话后的历史），只给下载 / 安装 / 构建这类命令保留。
        if (!rec?.sawProgress && !(gm("__tp_status") === "completed" && /^(?:下载|安装依赖|构建|git |处理媒体|压缩)/.test(termTitle))) continue;
      }
      if (display === "pinned") { endCand.pinned = true; cands.push(endCand); continue; }
      if (rec && rec.seenRunning && !rec.dismissed) {
        if (!rec.completedAt) rec.completedAt = now;
        if (now - rec.completedAt >= HOLD_MS + FADE_MS) { rec.dismissed = true; continue; }
        endCand.fadeAt = rec.completedAt + HOLD_MS;
        endCand.goneAt = rec.completedAt + HOLD_MS + FADE_MS;
        cands.push(endCand);
      }
    }
    // inline-temp: 临时进度条画在触发它的那一步里（工具卡留的 .oc-progress-inline-host 占位），找不到占位（步骤被折叠/未渲染）才退回回复底部。
    const rowRoot = slot.parentElement;
    const hostOf = (c) => {
      if (c.display !== "temporary" || !c.host || !rowRoot) return null;
      try { return rowRoot.querySelector(`.oc-progress-inline-host[data-oc-prog-host="${CSS.escape(String(c.host))}"]`); } catch { return null; }
    };
    const inlineGroups = new Map();
    const slotCands = [];
    for (const c of cands) {
      const h = hostOf(c);
      if (h) { if (!inlineGroups.has(h)) inlineGroups.set(h, []); inlineGroups.get(h).push(c); }
      else slotCands.push(c);
    }
    const shown = slotCands.slice(-6);
    // live-slot 诊断：仅显式开启调试开关时输出，避免长任务流式期间每 2 秒向 renderer.log 刷屏与全量遍历部件。
    if (globalThis.__ocDebugLiveSlot === true) try {
      const ocDiag = globalThis.__ocLiveSlotDiag ??= /* @__PURE__ */ new Map();
      const ocKey = String(element.id), ocAt = Date.now(), ocPrev = ocDiag.get(ocKey);
      if (!ocPrev || ocAt - ocPrev.at > 2000 || ocPrev.shown !== shown.length) {
        ocDiag.set(ocKey, { at: ocAt, shown: shown.length });
        if (ocDiag.size > 50) ocDiag.delete(ocDiag.keys().next().value);
        const ocTools = (Array.isArray(content2) ? content2 : []).filter((p) => p && (p.kind === "toolInvocation" || p.kind === "toolInvocationSerialized")).slice(-4).map((p) => { const d = p.toolSpecificData; const ms = Array.isArray(d?.metrics) ? d.metrics : []; return `${p.toolId}:${d?.kind ?? "-"}/${d?.presentationStyle ?? "-"}/${d?.presentationKind ?? "-"}/m${ms.length}/tp${ms.find((m) => m?.label === "__tp_percent")?.value ?? "-"}/done${IChatToolInvocation.isComplete(p) ? 1 : 0}`; });
        this.logService.info(`[live-slot] el=${ocKey.slice(-8)} complete=${element.isComplete ? 1 : 0} parts=${Array.isArray(content2) ? content2.length : -1} cands=${cands.length} shown=${shown.length} inDom=${slot.isConnected ? 1 : 0} hasProg=${slot.classList.contains("has-progress") ? 1 : 0} kids=${slot.childElementCount} tools=${ocTools.join(",") || "none"}`);
      }
    } catch {}
    // live-poll: 回复未结束且节点仍在 DOM 中时定时从实时回复内容重新取进度；离屏节点在重新挂载时由列表自动刷新。
    const liveContent = () => Array.isArray(element.response?.value) ? element.response.value : (templateData.renderedContent ?? content2);
    const repoll = () => {
      if (!slot.isConnected) { templateData.allDeLiveProgressTimer?.clear(); return; }
      if (!templateData.currentElement || templateData.currentElement === element) this.updateAllDeLiveProgressSlot(element, liveContent(), templateData);
    };
    const win = getWindow(slot);
    let anyRunning = false, nextAt = Infinity, heightChanged = false;
    const paint = (container, list) => {
      const beforeCount = container.childElementCount;
      const keep = new Set(list.map((c) => c.key));
      for (const el of [...container.children]) if (!keep.has(el.dataset?.ocProgKey)) el.remove();
      let prev = null;
      for (const cand of list) {
        let root = [...container.children].find((el) => el.dataset?.ocProgKey === cand.key);
        let fresh = false;
        if (!root) {
          fresh = true;
          root = append(container, $h("div.oc-vsc-progress-widget"));
          root.dataset.ocProgKey = cand.key;
          const top = append(root, $h(".oc-vsc-prog-top"));
          append(top, $h("span.oc-vsc-prog-ico"));
          append(top, $h("span.oc-vsc-prog-title"));
          append(top, $h("span.oc-vsc-prog-meta"));
          append(top, $h("span.oc-vsc-prog-clock"));
          append(append(root, $h(".oc-vsc-prog-track")), $h(".oc-vsc-prog-fill"));
          append(root, $h(".oc-vsc-prog-msg"));
        }
        if (prev ? prev.nextElementSibling !== root : container.firstElementChild !== root) { if (prev) prev.after(root); else container.prepend(root); }
        prev = root;
        root.classList.remove("state-running", "state-completed", "state-error", "state-failed", "state-ended");
        root.classList.add("state-" + cand.state);
        root.classList.toggle("is-pinned", !!cand.pinned);
        const ico = root.querySelector(".oc-vsc-prog-ico");
        if (ico) ico.className = cand.state === "running" ? "oc-vsc-prog-ico codicon codicon-loading codicon-modifier-spin" : cand.state === "error" ? "oc-vsc-prog-ico codicon codicon-error" : cand.state === "ended" ? "oc-vsc-prog-ico codicon codicon-circle-slash" : "oc-vsc-prog-ico codicon codicon-check";
        const titleEl = root.querySelector(".oc-vsc-prog-title");
        if (titleEl) titleEl.textContent = cand.label || cand.stage || (cand.state === "completed" ? "已完成" : cand.state === "error" ? "执行失败" : cand.state === "ended" ? "已结束" : "执行中…");
        const metaEl = root.querySelector(".oc-vsc-prog-meta");
        if (metaEl) metaEl.textContent = [cand.step, cand.pct !== void 0 ? Math.round(cand.pct) + "%" : ""].filter(Boolean).join(" · ");
        root.dataset.ocProgRunning = cand.state === "running" ? "1" : "";
        root.dataset.ocProgStartedAt = String(cand.startedAt);
        const clockEl = root.querySelector(".oc-vsc-prog-clock");
        if (clockEl) clockEl.textContent = "用时 " + ocFmtElapsedSec(cand.state === "running" ? now - cand.startedAt : (cand.durationMs ?? now - cand.startedAt));
        const fill = root.querySelector(".oc-vsc-prog-fill");
        if (fill) {
          // 新建（含工具卡重绘后重建占位）的进度条直接画到当前宽度，不从 0 过渡，避免回弹。
          if (fresh) fill.style.transition = "none";
          fill.classList.remove("is-indeterminate"); if (cand.state === "completed") fill.style.width = "100%"; else if (cand.pct !== void 0) fill.style.width = cand.pct + "%"; else if (cand.state === "running") fill.classList.add("is-indeterminate"); else fill.style.width = "100%";
          if (fresh) win.requestAnimationFrame(() => { fill.style.transition = ""; });
        }
        const msgEl = root.querySelector(".oc-vsc-prog-msg");
        if (msgEl) { const sub = cand.sub !== void 0 ? cand.sub : cand.detail || [cand.size, cand.speed ? "速度 " + cand.speed : "", cand.eta && cand.state === "running" ? "剩余 " + cand.eta : ""].filter(Boolean).join(" · "); msgEl.textContent = sub; msgEl.style.display = sub ? "" : "none"; }
        const fading = cand.fadeAt !== void 0 && now >= cand.fadeAt;
        root.classList.toggle("is-fading-out", fading);
        if (cand.state === "running") anyRunning = true;
        if (cand.fadeAt !== void 0) nextAt = Math.min(nextAt, fading ? cand.goneAt : cand.fadeAt);
      }
      container.classList.remove("is-fading-out");
      const wasHidden = !container.classList.contains("has-progress");
      container.classList.toggle("has-progress", list.length > 0);
      if ((list.length > 0 && wasHidden) || (!list.length && !wasHidden) || beforeCount !== container.childElementCount) heightChanged = true;
    };
    for (const [host, list] of inlineGroups) paint(host, list);
    if (rowRoot) for (const host of rowRoot.querySelectorAll(".oc-progress-inline-host")) if (!inlineGroups.has(host) && host.childElementCount) paint(host, []);
    if (shown.length) paint(slot, shown);
    else {
      templateData.allDeLiveProgressTimer?.clear();
      if (slot.classList.contains("has-progress")) heightChanged = true;
      slot.classList.remove("has-progress", "is-fading-out");
      delete slot.dataset.ocProgKey;
      delete slot.dataset.ocProgTimerKey;
      clearNode(slot);
    }
    if (heightChanged) this.fireItemHeightChange(templateData);
    const disposers = [];
    if (anyRunning) {
      const tid = win.setInterval(() => {
        const roots = [slot, ...inlineGroups.keys()];
        for (const box of roots) for (const el of box.querySelectorAll(":scope > .oc-vsc-progress-widget")) {
          if (el.dataset.ocProgRunning !== "1") continue;
          const c = el.querySelector(".oc-vsc-prog-clock");
          if (c) c.textContent = "用时 " + ocFmtElapsedSec(Date.now() - (Number(el.dataset.ocProgStartedAt) || Date.now()));
        }
      }, 250);
      disposers.push(() => win.clearInterval(tid));
    }
    if (slot.isConnected && (!element.isComplete || needPoll)) nextAt = Math.min(nextAt, Date.now() + 700);
    if (nextAt !== Infinity) {
      const t = win.setTimeout(repoll, Math.max(40, nextAt - Date.now()));
      disposers.push(() => win.clearTimeout(t));
    }
    templateData.allDeLiveProgressTimer.value = disposers.length ? toDisposable(() => { for (const d of disposers) d(); }) : void 0;
  }
  updateCompletedResponseDisclosure(element, content2, templateData, _animateCollapse) {
    this.updateAllDeLiveProgressSlot(element, content2, templateData);
    if (this.isBlueprintSession(element?.sessionResource) || this.configService.getValue("chat.agent.collapseCompletedResponses" /* CollapseCompletedResponses */) === false) {
      this.removeCompletedResponseDisclosure(templateData);
      templateData.completedResponseDisclosureOpen = void 0;
      return;
    }
    const isComplete = Boolean(element.isComplete);
    const hasStepLikePart = content2.some((part) =>
      part.kind === "thinking" ||
      part.kind === "toolInvocation" ||
      part.kind === "toolInvocationSerialized" ||
      part.kind === "progressMessage" ||
      part.kind === "textEditGroup" ||
      part.kind === "externalEdit" ||
      part.kind === "hook" ||
      part.kind === "subagent" ||
      part.kind === "mcpServersStarting"
    );
    if (!hasStepLikePart) {
      this.removeCompletedResponseDisclosure(templateData);
      return;
    }
    if (isComplete) {
      const responseContent = annotateSpecialMarkdownContent(element.response.value);
      const responseFinalStartIndex = getFinalResponseStartIndexAfterMovingResponseOutcomeTools(responseContent);
      if (responseFinalStartIndex !== void 0) {
        const candidateIdx = responseFinalStartIndex + 1;
        if (isFinalResponseRendered(content2, candidateIdx)) {
          const finalResponsePart = templateData.renderedParts?.[candidateIdx];
          if (finalResponsePart instanceof ChatMarkdownContentPart && !finalResponsePart.isRenderComplete) {
            templateData.completedResponseDisclosureDisposables.add(Event2.once(finalResponsePart.onDidFinishRendering)(() => {
              this.updateCompletedResponseDisclosure(element, content2, templateData, false);
              ocStampChatResponseTimestamps(element, content2, templateData.renderedParts, templateData);
            }));
          }
        }
      }
    }
    const stateKey = String(element.requestId || element.id || "");
    let existingDisclosures = Array.isArray(templateData.completedResponseDisclosures)
      ? templateData.completedResponseDisclosures.filter((d) => d && d.parentElement === templateData.value)
      : (templateData.completedResponseDisclosure ? [templateData.completedResponseDisclosure] : []);
    let existingRunningGroups = Array.isArray(templateData.ocRunningTaskGroups)
      ? templateData.ocRunningTaskGroups.filter((d) => d && d.parentElement === templateData.value)
      : [];
    if (existingDisclosures.some((d) => d._ocStateKey !== stateKey) || existingRunningGroups.some((d) => d._ocStateKey !== stateKey)) {
      this.removeCompletedResponseDisclosure(templateData);
      existingDisclosures = [];
      existingRunningGroups = [];
    }
    const existingSet = new Set(existingDisclosures);
    const existingRunningSet = new Set(existingRunningGroups);
    const findRootInValue = (node) => {
      let cur = node;
      while (cur && cur.parentElement && cur.parentElement !== templateData.value && !existingSet.has(cur.parentElement) && !existingRunningSet.has(cur.parentElement)) {
        if (cur.parentElement.classList.contains("oc-tool-batch-items") || cur.parentElement.classList.contains("oc-running-tasks-items")) return cur;
        cur = cur.parentElement;
      }
      if (!cur || (cur.parentElement !== templateData.value && !existingSet.has(cur.parentElement) && !existingRunningSet.has(cur.parentElement))) {
        return void 0;
      }
      return cur;
    };
    const outsideRoots = /* @__PURE__ */ new Set();
    for (let idx = 0; idx < content2.length; idx++) {
      const part = content2[idx];
      // 只有真正需要外露的条目（正文 markdown、反问/确认卡片、产物/改动/相关文件、报错、MCP App、结果工具）留在外面；
      // 不再因为 idx >= finalResponseStartIndex 把最后一段文字之后的工具步骤（Read/Edit/Terminal 等）错误甩到步骤折叠外。
      const isOutsideKind =
        isResponseOutcomeTool(part) ||
        part.kind === "questionCarousel" ||
        part.kind === "confirmation" ||
        part.kind === "elicitation" ||
        part.kind === "planReview" ||
        (part.kind === "markdownContent" && String(part.content?.value || "").trim().length > 0) ||
        part.kind === "working" ||
        part.kind === "errorDetails" ||
        part.kind === "ocJsonRename" ||
        part.kind === "ocArtifacts" ||
        part.kind === "changesSummary" ||
        part.kind === "turnPills" ||
        part.kind === "codeCitations" ||
        !shouldCollapseCompletedResponsePart(part);
      if (isOutsideKind) {
        const domNode = templateData.renderedParts?.[idx]?.domNode;
        const rootNode = domNode ? findRootInValue(domNode) : void 0;
        if (rootNode) {
          outsideRoots.add(rootNode);
        }
      }
    }
    // Flatten logically first. Replacing live <summary> nodes during pointer down/up loses clicks.
    const allTopNodes = [];
    const collect = (child) => {
      if (child.nodeType === 1 && child.matches("details.oc-tool-batch-group")) {
        const items = child.querySelector(":scope > .oc-tool-batch-items");
        if (items) { allTopNodes.push(...items.childNodes); return; }
      }
      if (child.nodeType === 1 && child.matches("details.oc-running-tasks-group")) {
        const items = child.querySelector(":scope > .oc-running-tasks-items");
        if (items) { allTopNodes.push(...items.childNodes); return; }
      }
      allTopNodes.push(child);
    };
    for (const child of templateData.value.childNodes) {
      if (existingSet.has(child)) {
        for (const nested of child.childNodes) if (nested !== child.firstElementChild) collect(nested);
      } else collect(child);
    }
    for (const node of allTopNodes) {
      if (isHTMLElement(node) && (
        node.classList.contains("chat-question-carousel-container") ||
        node.classList.contains("oc-qa-receipt") ||
        node.classList.contains("chat-confirmation-widget") ||
        node.querySelector?.(".chat-question-carousel-container, .oc-qa-receipt, .chat-confirmation-widget")
      )) {
        outsideRoots.add(node);
      }
    }
    // 正文始终是步骤分界。后续工具（包括补交任务卡）不能把先前的回答变成过程消息。
    // allde-scroll-longtask-20261217：先在改 DOM 之前一次读完所有节点的可见性（只触发一次样式计算），后面的分组 / 包装只读缓存。
    ocInvisibleChronoGen++;
    // allde-visibility-cache-20261217：已完成回复先用按部件缓存的结果，命中的节点不再读计算样式。
    const ocVisPrimed = ocVisPrimeFromPartCache(element, content2, templateData, allTopNodes, findRootInValue);
    for (const n of allTopNodes) ocIsInvisibleChronoNode(n);
    ocVisStorePartCache(ocVisPrimed);
    ocVisRevalidateLater(ocVisPrimed, templateData, () => {
      if (templateData.currentElement === element && templateData.renderedContent) {
        this.updateCompletedResponseDisclosure(element, templateData.renderedContent, templateData, false);
        this.fireItemHeightChange(templateData);
      }
    });
    const layout = allTopNodes.map((node) => {
      const tool = ocBatchActivity(node);
      const running = ocIsRunningTaskNode(node);
      const group = tool && !tool.open && !tool.classList.contains("state-running") && !tool.classList.contains("state-error")
        ? (tool.classList.contains("kind-terminal") ? "terminal" : (tool.classList.contains("kind-files") || tool.classList.contains("kind-search") || tool.classList.contains("kind-lsp") || tool.classList.contains("kind-diagnostics")) ? "explore" : "") : "";
      return { node, outside: outsideRoots.has(node), running, group, error: !!tool?.classList.contains("state-error"), inv: outsideRoots.has(node) && ocIsInvisibleChronoNode(node) };
    });
    const prevLayout = templateData._ocChronoToolLayout;
    const layoutChanged = !prevLayout || prevLayout.length !== layout.length || layout.some((n, i) => {
      const p = prevLayout[i]; return p.node !== n.node || p.outside !== n.outside || p.running !== n.running || p.group !== n.group || p.error !== n.error || p.inv !== n.inv;
    });
    if (layoutChanged) {
      ocUnwrapToolBatchGroups(templateData.value);
      for (const d of existingDisclosures) ocUnwrapToolBatchGroups(d);
    }
    // Preserve strict chronological order: each contiguous run of collapsible steps gets its own
    // <details class="completed-response-disclosure">, contiguous running tasks collapse into
    // Antigravity-style "N task(s) running" groups, while mid-turn questions/replies stay in place.
    const segments = [];
    let run = [];
    let runningRun = [];
    let invisibleTail = [];
    const flushRun = () => {
      if (run.length) {
        const sc = getVisibleCompletedResponseItemCount(run);
        if (sc >= 1) segments.push({ type: "disclosure", nodes: run, stepCount: sc });
        else for (const n of run) segments.push({ type: "outside", node: n });
      }
      for (const n of invisibleTail) segments.push({ type: "outside", node: n });
      run = [];
      invisibleTail = [];
    };
    const flushRunning = () => {
      if (!runningRun.length) return;
      segments.push({ type: "runningTasks", nodes: runningRun });
      runningRun = [];
    };
    for (const node of allTopNodes) {
      if (ocIsRunningTaskNode(node) && run.length && ocIsInvisibleChronoNode(node)) {
        invisibleTail.push(node);
      } else if (ocIsRunningTaskNode(node)) {
        flushRun();
        runningRun.push(node);
      } else if (outsideRoots.has(node) && run.length && ocIsInvisibleChronoNode(node)) {
        invisibleTail.push(node);
      } else if (outsideRoots.has(node)) {
        flushRun();
        flushRunning();
        segments.push({ type: "outside", node });
      } else {
        flushRunning();
        run.push(node);
      }
    }
    flushRun();
    flushRunning();
    const discSegs = segments.filter((s) => s.type === "disclosure");
    const runningSegs = segments.filter((s) => s.type === "runningTasks");
    if (discSegs.length < 1 && runningSegs.length < 1) {
      this.removeCompletedResponseDisclosure(templateData);
      return;
    }
    if (runningSegs.length > 0) ocEnsureRunningTasksStyle(templateData.value.ownerDocument);
    const startedAt = typeof element.model?.timestamp === "number" ? element.model.timestamp : Date.now();
    const effectiveStartedAt = () => {
      const adj = element.model?.confirmationAdjustedTimestamp?.get?.();
      return typeof adj === "number" && Number.isFinite(adj) ? adj : startedAt;
    };
    const computeLabel = (count2, segDone) => {
      if (element.isComplete || segDone) {
        return formatCompletedResponseDisclosureLabel(count2, element.isComplete ? element.model.elapsedMs : void 0);
      }
      const liveMs = Math.max(0, Date.now() - effectiveStartedAt());
      return formatLiveResponseDisclosureLabel(count2, liveMs);
    };
    let didAutoCollapseOnComplete = false;
    const nextDisclosures = [];
    const nextRunningGroups = [];
    let discIndex = 0;
    let runningIndex = 0;
    const orderedTopElements = [];
    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      if (seg.type === "outside") {
        orderedTopElements.push(seg.node);
        continue;
      }
      if (seg.type === "runningTasks") {
        const rtIdx = runningIndex++;
        const rtKey = stateKey ? `${stateKey}:rt:${rtIdx}` : `rt:${rtIdx}`;
        let rtDet = existingRunningGroups[rtIdx];
        if (!rtDet) {
          rtDet = document.createElement("details");
          rtDet.className = "oc-running-tasks-group";
          rtDet._ocStateKey = stateKey;
          rtDet.dataset.ocRtKey = rtKey;
          rtDet.open = ocRunningTasksOpenState.get(rtKey) === true;
          const rtSum = document.createElement("summary");
          rtSum.className = "oc-running-tasks-summary";
          const rtSpin = document.createElement("span");
          rtSpin.className = "codicon codicon-loading codicon-modifier-spin oc-rt-spin";
          rtSpin.setAttribute("aria-hidden", "true");
          const rtLabel = document.createElement("span");
          rtLabel.className = "oc-rt-label";
          const rtChev = document.createElement("span");
          rtChev.className = "codicon codicon-chevron-right oc-rt-chev";
          rtChev.setAttribute("aria-hidden", "true");
          rtSum.append(rtSpin, rtLabel, rtChev);
          const rtItems = document.createElement("div");
          rtItems.className = "oc-running-tasks-items";
          rtDet.append(rtSum, rtItems);
          rtDet._ocRtLabel = rtLabel;
          rtDet._ocRtItems = rtItems;
          rtDet._ocRtSum = rtSum;
          rtSum.setAttribute("aria-expanded", String(rtDet.open));
          templateData.completedResponseDisclosureDisposables.add(addDisposableListener(rtSum, EventType.CLICK, (event) => {
            event.preventDefault(); event.stopPropagation();
            rtDet.open = !rtDet.open;
            rtSum.setAttribute("aria-expanded", String(rtDet.open));
            ocRunningTasksOpenState.set(rtDet.dataset.ocRtKey || rtKey, rtDet.open);
            rtDet.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
            this.fireItemHeightChange(templateData);
          }));
          templateData.completedResponseDisclosureDisposables.add(addDisposableListener(rtDet, "toggle", () => {
            rtSum.setAttribute("aria-expanded", String(rtDet.open));
            ocRunningTasksOpenState.set(rtDet.dataset.ocRtKey || rtKey, rtDet.open);
          }));
        } else {
          rtDet.dataset.ocRtKey = rtKey;
        }
        const rtCount = seg.nodes.length;
        const rtText = rtCount === 1 ? "1 task running" : `${rtCount} tasks running`;
        if (rtDet._ocRtLabel && rtDet._ocRtLabel.textContent !== rtText) rtDet._ocRtLabel.textContent = rtText;
        if (layoutChanged && rtDet._ocRtItems) {
          let rCursor = rtDet._ocRtItems.firstChild;
          for (const node of seg.nodes) {
            if (node !== rCursor) rtDet._ocRtItems.insertBefore(node, rCursor);
            else rCursor = node.nextSibling;
          }
        }
        nextRunningGroups.push(rtDet);
        orderedTopElements.push(rtDet);
        continue;
      }
      const segIdx = discIndex++;
      const segDone = isComplete || sIdx < segments.length - 1;
      const phaseKey = stateKey ? `${stateKey}:${segIdx}:${segDone ? "done" : "live"}` : "";
      const legacyKey = segIdx === 0 && stateKey ? `${stateKey}:${isComplete ? "done" : "live"}` : "";
      const savedPhaseOpen = phaseKey && ocResponseDisclosureOpenState.has(phaseKey)
        ? ocResponseDisclosureOpenState.get(phaseKey)
        : (legacyKey && ocResponseDisclosureOpenState.has(legacyKey) ? ocResponseDisclosureOpenState.get(legacyKey) : void 0);
      const defaultPhaseOpen = !segDone;
      let details = existingDisclosures[segIdx];
      if (!details) {
        details = document.createElement("details");
        details.classList.add("completed-response-disclosure");
        details._ocStateKey = stateKey;
        details._ocPhaseKey = phaseKey;
        const summary = details.appendChild(document.createElement("summary"));
        summary.classList.add("completed-response-summary", "chat-used-context-label");
        const button = summary.appendChild($55("span.monaco-button.monaco-text-button.monaco-icon-button"));
        const label3 = button.appendChild($55("span.monaco-button-mdlabel"));
        const chevron = button.appendChild($55("span.chat-collapsible-hover-chevron", { "aria-hidden": "true" }));
        chevron.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
        details._ocLabelEl = label3;
        details._ocChevronEl = chevron;
        details._ocSummaryEl = summary;
        const initialOpen = savedPhaseOpen ?? defaultPhaseOpen;
        if (segIdx === 0) templateData.completedResponseDisclosureOpen = initialOpen;
        if (details.open !== initialOpen) {
          details._ocExpectedOpen = initialOpen;
          details.open = initialOpen;
        }
        const updateExpansionState = () => {
          summary.setAttribute("aria-expanded", String(details.open));
          chevron.classList.toggle("expanded", details.open);
        };
        details._ocUpdateExpansion = updateExpansionState;
        updateExpansionState();
        templateData.completedResponseDisclosureDisposables.add(addDisposableListener(details, "toggle", () => {
          updateExpansionState();
          ocStampDisclosureAndBatches(templateData.value, String(element.id || element.requestId || "resp"), startedAt);
          if (details._ocExpectedOpen === details.open) {
            details._ocExpectedOpen = void 0;
            return;
          }
          details._ocExpectedOpen = void 0;
          if (segIdx === 0) templateData.completedResponseDisclosureOpen = details.open;
          if (details._ocPhaseKey) {
            rememberOcDisclosureOpen(details._ocPhaseKey, details.open);
          }
          this.fireItemHeightChange(templateData);
        }));
        templateData.completedResponseDisclosureDisposables.add(addDisposableListener(summary, EventType.CLICK, (event) => {
          event.preventDefault(); event.stopPropagation();
          details._ocExpectedOpen = void 0;
          details.open = !details.open;
          updateExpansionState();
          if (details._ocPhaseKey) rememberOcDisclosureOpen(details._ocPhaseKey, details.open);
          details.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
        }));
      } else if (details._ocPhaseKey !== phaseKey) {
        details._ocPhaseKey = phaseKey;
        const nextOpen = savedPhaseOpen ?? defaultPhaseOpen;
        if (segIdx === 0) templateData.completedResponseDisclosureOpen = nextOpen;
        if (details.open !== nextOpen) {
          details._ocExpectedOpen = nextOpen;
          details.open = nextOpen;
          details._ocUpdateExpansion?.();
          didAutoCollapseOnComplete = true;
        }
      }
      details._ocStepCount = seg.stepCount;
      details._ocSegDone = segDone;
      if (layoutChanged) {
        let cursor = details.firstElementChild?.nextSibling ?? null;
        for (const node of seg.nodes) {
          if (node !== cursor) details.insertBefore(node, cursor);
          cursor = node.nextSibling;
        }
        ocGroupConsecutiveToolNodes(details, stateKey + ":" + segIdx);
      }
      const nextLabel = computeLabel(seg.stepCount, segDone);
      if (details._ocLabelEl && details._ocLabelEl.textContent !== nextLabel) {
        details._ocLabelEl.textContent = nextLabel;
      }
      if (!segDone && !details._ocStopTimer) {
        const targetWin = getWindow(details);
        const timerId = targetWin.setInterval(() => {
          if (!details.isConnected || element.isComplete || details._ocSegDone) {
            if (details._ocStopTimer) details._ocStopTimer();
            return;
          }
          const liveCount = details._ocStepCount || seg.stepCount;
          const lbl = computeLabel(liveCount, false);
          if (details._ocLabelEl && details._ocLabelEl.textContent !== lbl) {
            details._ocLabelEl.textContent = lbl;
          }
        }, 1e3);
        const stopTimer = () => {
          targetWin.clearInterval(timerId);
          details._ocStopTimer = null;
        };
        details._ocStopTimer = stopTimer;
        templateData.completedResponseDisclosureDisposables.add(toDisposable(stopTimer));
      } else if (segDone && details._ocStopTimer) {
        details._ocStopTimer();
      }
      nextDisclosures.push(details);
      orderedTopElements.push(details);
    }
    for (let extra = discSegs.length; extra < existingDisclosures.length; extra++) {
      const old = existingDisclosures[extra];
      if (old._ocStopTimer) old._ocStopTimer();
      old.remove();
    }
    for (let extra = runningSegs.length; extra < existingRunningGroups.length; extra++) {
      const old = existingRunningGroups[extra];
      old.remove();
    }
    let topCursor = templateData.value.firstChild;
    for (const el of orderedTopElements) {
      if (el.parentElement !== templateData.value || el !== topCursor) {
        templateData.value.insertBefore(el, topCursor);
      } else {
        topCursor = el.nextSibling;
      }
    }
    if (layoutChanged) templateData._ocChronoToolLayout = layout;
    templateData.completedResponseDisclosures = nextDisclosures;
    templateData.completedResponseDisclosure = nextDisclosures[0];
    templateData.ocRunningTaskGroups = nextRunningGroups;
    ocStampDisclosureAndBatches(templateData.value, String(element.id || element.requestId || "resp"), typeof element.model?.timestamp === "number" && element.model.timestamp > 0 ? element.model.timestamp : Date.now());
    templateData.completedResponseCollapseEndIndex = discSegs.reduce((sum, s) => sum + s.nodes.length, 0);
    if (didAutoCollapseOnComplete) {
      this.fireItemHeightChange(templateData);
      const anchorEl = nextDisclosures[0] || nextRunningGroups[0] || templateData.value;
      const targetWin2 = getWindow(anchorEl);
      templateData.completedResponseDisclosureDisposables.add(scheduleAtNextAnimationFrame(targetWin2, () => {
        if (templateData.currentElement === element) {
          this.fireItemHeightChange(templateData);
        }
      }));
    } else if (layoutChanged) {
      this.fireItemHeightChange(templateData);
    }
  }
  removeCompletedResponseDisclosure(templateData) {
    templateData.completedResponseDisclosureDisposables.clear();
    const list = Array.isArray(templateData.completedResponseDisclosures) ? [...templateData.completedResponseDisclosures] : [];
    if (templateData.completedResponseDisclosure && !list.includes(templateData.completedResponseDisclosure)) {
      list.push(templateData.completedResponseDisclosure);
    }
    for (const details of list) {
      if (!details) continue;
      if (details._ocStopTimer) details._ocStopTimer();
      while (details.childNodes.length > 1) {
        details.before(details.childNodes[1]);
      }
      details.remove();
    }
    const rList = Array.isArray(templateData.ocRunningTaskGroups) ? [...templateData.ocRunningTaskGroups] : [];
    for (const rt of rList) {
      if (!rt) continue;
      const box = rt.querySelector(":scope > .oc-running-tasks-items");
      if (box) {
        while (box.firstChild) rt.before(box.firstChild);
      }
      rt.remove();
    }
    templateData.ocRunningTaskGroups = void 0;
    templateData.completedResponseDisclosures = void 0;
    templateData.completedResponseDisclosure = void 0;
    templateData._ocChronoToolLayout = void 0;
    templateData.completedResponseCollapseEndIndex = void 0;
  }
  /**
   * Returns all content parts that should be rendered, and trimmed markdown content. We will diff this with the current rendered set.
   */
  getNextProgressiveRenderContent(element, templateData) {
    const data = this.getDataForProgressiveRender(element);
    const incrementalRendering = this.configService.getValue("chat.experimental.incrementalRendering.enabled" /* IncrementalRendering */) === true;
    const responseContent = annotateSpecialMarkdownContent(element.response.value);
    const renderableResponse = element.isComplete ? moveResponseOutcomeToolsAfterFinalResponse(responseContent) : responseContent;
    this.traceLayout("getNextProgressiveRenderContent", `Want to render ${data.numWordsToRender} at ${data.rate} words/s, counting...`);
    let numNeededWords = data.numWordsToRender;
    const partsToRender = [];
    partsToRender.push({ kind: "references", references: element.contentReferences });
    let moreContentAvailable = false;
    for (let i2 = 0; i2 < renderableResponse.length; i2++) {
      const part = renderableResponse[i2];
      if (part.kind === "markdownContent" && !incrementalRendering) {
        const wordCountResult = getNWords(part.content.value, numNeededWords);
        this.traceLayout("getNextProgressiveRenderContent", `  Chunk ${i2}: Want to render ${numNeededWords} words and found ${wordCountResult.returnedWordCount} words. Total words in chunk: ${wordCountResult.totalWordCount}`);
        numNeededWords -= wordCountResult.returnedWordCount;
        if (wordCountResult.isFullString) {
          partsToRender.push(part);
          for (const nextPart of renderableResponse.slice(i2 + 1)) {
            if (nextPart.kind !== "markdownContent") {
              i2++;
              partsToRender.push(nextPart);
            } else {
              break;
            }
          }
        } else {
          moreContentAvailable = true;
          partsToRender.push({ ...part, content: new MarkdownString(wordCountResult.value, part.content) });
        }
        if (numNeededWords <= 0) {
          if (renderableResponse.slice(i2 + 1).some((part2) => part2.kind === "markdownContent")) {
            moreContentAvailable = true;
          }
          break;
        }
      } else {
        partsToRender.push(part);
      }
    }
    const lastWordCount = element.contentUpdateTimings?.lastWordCount ?? 0;
    const newRenderedWordCount = data.numWordsToRender - numNeededWords;
    const bufferWords = lastWordCount - newRenderedWordCount;
    this.traceLayout("getNextProgressiveRenderContent", `Want to render ${data.numWordsToRender} words. Rendering ${newRenderedWordCount} words. Buffer: ${bufferWords} words`);
    if (newRenderedWordCount > 0 && newRenderedWordCount !== element.renderData?.renderedWordCount) {
      element.renderData = { lastRenderTime: Date.now(), renderedWordCount: newRenderedWordCount, renderedParts: partsToRender };
    }
    const workingProgress = this.shouldShowWorkingProgress(element, partsToRender, moreContentAvailable, templateData);
    if (workingProgress) {
      partsToRender.push(workingProgress);
    }
    const ocJsonRenamePart = this.getChatOcJsonRenamePart(element);
    if (ocJsonRenamePart) {
      partsToRender.push(ocJsonRenamePart);
    }
    const ocArtifactsPart = this.getChatOcArtifactsPart(element);
    if (ocArtifactsPart) {
      partsToRender.push(ocArtifactsPart);
    }
    const fileChangesSummaryPart = this.getChatFileChangesSummaryPart(element);
    if (fileChangesSummaryPart) {
      partsToRender.push(fileChangesSummaryPart);
    }
    const turnPillsPart = this.getChatTurnPillsPart(element);
    if (turnPillsPart) {
      partsToRender.push(turnPillsPart);
    }
    return { content: partsToRender, moreContentAvailable };
  }
  shouldShowFileChangesSummary(element) {
    const sessionType = getChatSessionType(element.sessionResource);
    const isLocalSession = sessionType === localChatSessionType || isAgentHostTarget(sessionType);
    return shouldShowFileChangesSummaryForSettings(
      element.isComplete,
      isLocalSession,
      this.configService.getValue("chat.checkpoints.showFileChanges")
    );
  }
  shouldShowPillsSummary(element) {
    return shouldShowPillsSummaryForSettings(
      element.isComplete,
      isAgentHostTarget(getChatSessionType(element.sessionResource)),
      this.configService.getValue("chat.turnStatusPills" /* TurnStatusPills */)
    );
  }
  getDataForProgressiveRender(element) {
    const hasMarkdownParts = element.response.value.some((part) => part.kind === "markdownContent" && part.content.value.trim().length > 0);
    if (shouldRenderInitialProgressiveContentImmediately(element.isComplete, hasMarkdownParts, element.renderData !== void 0)) {
      return {
        numWordsToRender: Number.MAX_SAFE_INTEGER,
        rate: Number.MAX_SAFE_INTEGER
      };
    }
    const renderData = element.renderData ?? { lastRenderTime: 0, renderedWordCount: 0 };
    const rate = this.getProgressiveRenderRate(element);
    const numWordsToRender = renderData.lastRenderTime === 0 ? 1 : renderData.renderedWordCount + // Additional words to render beyond what's already rendered
    Math.floor((Date.now() - renderData.lastRenderTime) / 1e3 * rate);
    return {
      numWordsToRender,
      rate
    };
  }
  diff(renderedParts, contentToRender, element) {
    const diff4 = [];
    for (let i2 = 0; i2 < contentToRender.length; i2++) {
      const content2 = contentToRender[i2];
      const renderedPart = renderedParts[i2];
      if (!renderedPart || !renderedPart.hasSameContent(content2, contentToRender.slice(i2 + 1), element)) {
        diff4.push(content2);
      } else {
        diff4.push(null);
      }
    }
    return diff4;
  }
  hasEditCodeblockUri(part) {
    if (part.kind !== "markdownContent") {
      return false;
    }
    return hasEditCodeblockUriTag(part.content.value);
  }
  isCodeblockComplete(part, element) {
    if (part.kind !== "markdownContent") {
      return true;
    }
    return !isResponseVM(element) || element.isComplete || codeblockHasClosingBackticks(part.content.value);
  }
  // todo @justschen initially split up each of the checks to easily see what should be pinned/not pinned, we can probably consolidate this down by a lot once we're more confident in the logic.
  shouldPinPart(part, element) {
    const collapsedToolsMode = this.configService.getValue("chat.agent.thinking.collapsedTools");
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && part.toolSpecificData?.kind === "simpleToolInvocation" && part.toolSpecificData.presentationStyle === "allde") {
      return false;
    }
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && part.toolId.startsWith("allde_") && this.configService.getValue("allde.chat.bridgeStyleUI") !== false) {
      return false;
    }
    if (part.kind === "thinking" || part.kind === "working") {
      return true;
    }
    if (part.kind === "undoStop") {
      return true;
    }
    if (part.kind === "hook") {
      if (part.subAgentInvocationId) {
        return false;
      }
      return part.hookType === "PreToolUse" /* PreToolUse */ || part.hookType === "PostToolUse" /* PostToolUse */;
    }
    if (collapsedToolsMode === "off" /* Off */) {
      return false;
    }
    if (this.hasEditCodeblockUri(part) || part.kind === "textEditGroup" || part.kind === "externalEdit") {
      return true;
    }
    const isMcpTool = (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && isMcpToolInvocation(part);
    if (isMcpTool) {
      return false;
    }
    const isMermaidTool = (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && part.toolId.toLowerCase().includes("mermaid");
    if (isMermaidTool) {
      return false;
    }
    const isAskQuestionsTool = (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && isAskQuestionsToolInvocation(part);
    if (isAskQuestionsTool) {
      return false;
    }
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && isSubagentToolInvocation(part)) {
      return false;
    }
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && (isCreateSessionTool(part.toolId) || isCreateChatTool(part.toolId) || isSendMessageTool(part.toolId))) {
      return false;
    }
    if ((part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && (part.toolId === "image_gen.imagegen" || part.toolSpecificData?.kind === "generatedImage")) {
      return false;
    }
    const isTerminalTool = (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") && part.toolSpecificData?.kind === "terminal";
    const isContributedTerminalToolInvocation = element && (element.sessionResource.scheme !== Schemas.vscodeChatInput && getChatSessionType(element.sessionResource) !== localChatSessionType) && part.kind === "toolInvocationSerialized" && part.toolSpecificData?.kind === "terminal";
    if (isTerminalTool && !isContributedTerminalToolInvocation) {
      if (part.kind === "toolInvocation" && IChatToolInvocation.getConfirmationMessages(part)) {
        return false;
      }
      const terminalToolsInThinking = this.configService.getValue("chat.agent.thinking.terminalTools" /* TerminalToolsInThinking */);
      return !!terminalToolsInThinking;
    }
    if (part.kind === "toolInvocation") {
      const state = part.state.get();
      return shouldPinToolInvocationToThinking(state.type, !!IChatToolInvocation.getConfirmationMessages(part), toolInvocationHasMcpAppData(part));
    }
    if (part.kind === "toolInvocationSerialized") {
      return !toolInvocationHasMcpAppData(part);
    }
    return false;
  }
  getLastThinkingPart(renderedParts) {
    if (!renderedParts || renderedParts.length === 0) {
      return void 0;
    }
    for (let i2 = renderedParts.length - 1; i2 >= 0; i2--) {
      const part = renderedParts[i2];
      if (part instanceof ChatThinkingContentPart && part.getIsActive()) {
        return part;
      }
    }
    return void 0;
  }
  getLastThinkingPartForGroupedItem(context2, templateData) {
    const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
    const displayMode = getEffectiveThinkingDisplayMode(this.configService, this.contextKeyService);
    if (lastThinking?.hasReasoningContent() && shouldStartNewCollapsedThinkingGroup(displayMode, "reasoning", "items")) {
      this.finalizeCurrentThinkingPart(context2, templateData);
      return { part: void 0, separatedFromReasoning: true };
    }
    return { part: lastThinking, separatedFromReasoning: false };
  }
  /**
   * Determines if a thinking part at the given content index is "look-ahead complete".
   * A thinking part is look-ahead complete if there are subsequent parts that will NOT
   * be pinned to it, meaning we know this thinking part is already done even though
   * the overall response is still in progress.
   */
  isThinkingLookAheadComplete(context2, element) {
    if (element?.isComplete) {
      return true;
    }
    for (let i2 = context2.contentIndex + 1; i2 < context2.content.length; i2++) {
      const nextPart = context2.content[i2];
      if (!this.shouldPinPart(nextPart, element)) {
        return true;
      }
    }
    return false;
  }
  getSubagentPart(renderedParts, subAgentInvocationId) {
    if (!renderedParts || renderedParts.length === 0) {
      return void 0;
    }
    for (let i2 = renderedParts.length - 1; i2 >= 0; i2--) {
      const part = renderedParts[i2];
      if (part instanceof ChatSubagentContentPart) {
        if (subAgentInvocationId && part.subAgentInvocationId === subAgentInvocationId) {
          return part;
        }
        if (!subAgentInvocationId && part.getIsActive()) {
          return part;
        }
      }
    }
    return void 0;
  }
  finalizeAllSubagentParts(templateData, force = false) {
    if (!templateData.renderedParts) {
      return;
    }
    for (const part of templateData.renderedParts) {
      if (part instanceof ChatSubagentContentPart && part.getIsActive() && (force || !part.shouldRemainActive()) && (force || !part.hasToolsWaitingForConfirmation)) {
        part.markAsInactive(force);
      }
    }
  }
  handleSubagentToolGrouping(toolInvocation, subagentId, context2, templateData, codeBlockStartIndex, batchedSubagentParts) {
    this.finalizeCurrentThinkingPart(context2, templateData);
    const lastSubagent = this.getSubagentPart(templateData.renderedParts, subagentId);
    if (lastSubagent) {
      this.beginSubagentToolPresentationBatch(lastSubagent, batchedSubagentParts);
      this.maybeRouteSubagentToolToCarousel(toolInvocation, lastSubagent, context2, templateData, codeBlockStartIndex);
      if (!isParentSubagentTool(toolInvocation)) {
        lastSubagent.appendToolInvocation(toolInvocation, codeBlockStartIndex);
        return this.renderNoContent((other) => (other.kind === "toolInvocation" || other.kind === "toolInvocationSerialized") && other.toolCallId === toolInvocation.toolCallId);
      }
      return lastSubagent;
    }
    const subagentPart = this.instantiationService.createInstance(
      ChatSubagentContentPart,
      subagentId,
      toolInvocation,
      context2,
      this.chatContentMarkdownRenderer,
      this._contentReferencesListPool,
      this._toolEditorPool,
      () => this._currentLayoutWidth.get(),
      this._announcedToolProgressKeys
    );
    this.beginSubagentToolPresentationBatch(subagentPart, batchedSubagentParts);
    this.maybeRouteSubagentToolToCarousel(toolInvocation, subagentPart, context2, templateData, codeBlockStartIndex);
    if (!isParentSubagentTool(toolInvocation)) {
      subagentPart.appendToolInvocation(toolInvocation, codeBlockStartIndex);
    }
    return subagentPart;
  }
  beginSubagentToolPresentationBatch(subagentPart, batchedSubagentParts) {
    if (batchedSubagentParts && !batchedSubagentParts.has(subagentPart)) {
      batchedSubagentParts.add(subagentPart);
      subagentPart.beginToolPresentationBatch();
    }
  }
  /** Routes subagent confirmations to the input carousel and leaves a placeholder inline. */
  maybeRouteSubagentToolToCarousel(toolInvocation, subagentPart, context2, templateData, codeBlockStartIndex) {
    if (!this.configService.getValue("chat.tools.confirmationCarousel.enabled" /* ToolConfirmationCarousel */)) {
      return;
    }
    if (toolInvocation.kind !== "toolInvocation" || !isResponseVM(context2.element)) {
      return;
    }
    if (isParentSubagentTool(toolInvocation) || toolInvocation.presentation === "hidden" || toolInvocation.source.type === "mcp") {
      return;
    }
    if (!!this.viewModel?.editing) {
      return;
    }
    const widget = this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource);
    if (!widget) {
      return;
    }
    const subAgentInvocationId = subagentPart.subAgentInvocationId;
    const subagentTitle = subagentPart.getSubagentTitle();
    const revealSubagent = (targetSubAgentId) => {
      const currentTemplateData = this.getTemplateDataForRequestId(context2.element.id);
      const currentSubagentPart = this.getSubagentPart(currentTemplateData?.renderedParts, targetSubAgentId) ?? subagentPart;
      const chatResource = currentSubagentPart.getChatResource();
      if (this.environmentService.isSessionsWindow && chatResource) {
        void this.commandService.executeCommand(CHAT_OPEN_AGENT_HOST_CHAT_COMMAND_ID, { chatResource });
      } else {
        currentSubagentPart.domNode.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    };
    const revealSubagentLabel = this.environmentService.isSessionsWindow ? localize(12400, null, subagentTitle) : void 0;
    const navigateToCarousel = (targetSubAgentId) => {
      widget.inputPart.activateCarouselForSubagent(targetSubAgentId);
    };
    const factory = (tool) => this.instantiationService.createInstance(
      ChatToolInvocationPart3,
      tool,
      context2,
      this.chatContentMarkdownRenderer,
      this._contentReferencesListPool,
      this._toolEditorPool,
      () => this._currentLayoutWidth.get(),
      this._announcedToolProgressKeys,
      codeBlockStartIndex
    );
    const addToolToCarousel = (tool) => {
      widget.inputPart.addToolToConfirmationCarousel(tool, factory, subAgentInvocationId, subagentTitle, revealSubagent, revealSubagentLabel);
      const listener = this.createUpdateWorkingProgressOnConfirmationEnd(tool, templateData);
      if (listener) {
        templateData.elementDisposables.add(listener);
      }
    };
    const shouldUseCarouselForTool = (tool, state) => this.configService.getValue("chat.tools.confirmationCarousel.enabled" /* ToolConfirmationCarousel */) && !this.viewModel?.editing && tool.presentation !== "hidden" && tool.source.type !== "mcp" && state.type === IChatToolInvocation.StateKind.WaitingForConfirmation && !!state.confirmationMessages?.title;
    subagentPart.enableCarouselMode(navigateToCarousel, addToolToCarousel, shouldUseCarouselForTool, widget.inputPart.onDidChangeActiveConfirmationSubagent);
    subagentPart.setConfirmationActive(widget.inputPart.activeConfirmationSubagentId === subAgentInvocationId);
    const toolState = toolInvocation.state.get();
    if (toolState.type === IChatToolInvocation.StateKind.WaitingForConfirmation && toolState.confirmationMessages?.title) {
      addToolToCarousel(toolInvocation);
    }
  }
  finalizeCurrentThinkingPart(context2, templateData) {
    const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
    if (!lastThinking) {
      return;
    }
    const style = getEffectiveThinkingDisplayMode(this.configService, this.contextKeyService);
    if (style === "collapsedPreview" /* CollapsedPreview */) {
      lastThinking.collapseContent();
    }
    lastThinking.finalizeTitleIfDefault();
    lastThinking.resetId();
    lastThinking.markAsInactive();
  }
  renderChatContentPart(content2, templateData, context2, batchedSubagentParts) {
    try {
      if (this.isBlueprintSession(context2.element?.sessionResource)) {
        if (
          content2.kind === "thinking" ||
          content2.kind === "progressMessage" ||
          content2.kind === "progressTask" ||
          content2.kind === "progressTaskSerialized" ||
          content2.kind === "textEditGroup" ||
          content2.kind === "workspaceEdit" ||
          content2.kind === "externalEdit" ||
          content2.kind === "references" ||
          content2.kind === "changesSummary" ||
          content2.kind === "turnPills" ||
          content2.kind === "mcpServersStarting" ||
          content2.kind === "mcpServersStartingSlow" ||
          content2.kind === "disabledClaudeHooks" ||
          (content2.kind === "hook" && !content2.stopReason) ||
          content2.kind === "toolInvocationSerialized"
        ) {
          return this.renderNoContent((other) => other.kind === content2.kind);
        }
        if (content2.kind === "toolInvocation") {
          const st = content2.state?.get?.();
          const needsConfirm = st && (st.type === IChatToolInvocation.StateKind.WaitingForConfirmation || st.type === IChatToolInvocation.StateKind.WaitingForPostApproval);
          if (!needsConfirm) {
            return this.renderNoContent((other) => (other.kind === "toolInvocation" || other.kind === "toolInvocationSerialized") && other.toolCallId === content2.toolCallId);
          }
          const codeBlockStartIndex = context2.codeBlockStartIndex;
          const confirmPart = this.instantiationService.createInstance(ChatToolInvocationPart3, content2, context2, this.chatContentMarkdownRenderer, this._contentReferencesListPool, this._toolEditorPool, () => this._currentLayoutWidth.get(), this._announcedToolProgressKeys, codeBlockStartIndex);
          confirmPart.addDisposable(autorun((reader) => {
            const curState = content2.state.read(reader);
            const waiting = curState.type === IChatToolInvocation.StateKind.WaitingForConfirmation || curState.type === IChatToolInvocation.StateKind.WaitingForPostApproval;
            if (waiting) show(confirmPart.domNode);
            else hide(confirmPart.domNode);
          }));
          return confirmPart;
        }
      }
      if (content2.kind === "thinking" && (Array.isArray(content2.value) ? content2.value.length === 0 : content2.value === "")) {
        const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
        lastThinking?.resetId();
        return this.renderNoContent((other) => content2.kind === other.kind);
      }
      const isResponseElement = isResponseVM(context2.element);
      const shouldPin = this.shouldPinPart(content2, isResponseElement ? context2.element : void 0);
      if (context2.element.isComplete && !shouldPin) {
        const elementTemplateData = this.getTemplateDataForRequestId(context2.element.id);
        if (elementTemplateData?.renderedParts) {
          const lastThinking = this.getLastThinkingPart(elementTemplateData.renderedParts);
          if (lastThinking?.getIsActive()) {
            this.finalizeCurrentThinkingPart(context2, elementTemplateData);
          }
        }
      }
      const isSubagentContent = (content2.kind === "toolInvocation" || content2.kind === "toolInvocationSerialized") && isSubagentToolInvocation(content2);
      if (context2.element.isComplete && !isSubagentContent) {
        const elementTemplateData = this.getTemplateDataForRequestId(context2.element.id);
        if (elementTemplateData) {
          this.finalizeAllSubagentParts(elementTemplateData);
        }
      }
      if (content2.kind === "treeData") {
        return this.renderTreeData(content2, templateData, context2);
      } else if (content2.kind === "multiDiffData") {
        return this.renderMultiDiffData(content2, templateData, context2);
      } else if (content2.kind === "progressMessage") {
        return this.instantiationService.createInstance(ChatProgressContentPart, content2, this.chatContentMarkdownRenderer, context2, void 0, void 0, void 0, void 0, content2.shimmer);
      } else if (content2.kind === "systemNotification") {
        return this.instantiationService.createInstance(ChatSystemNotificationContentPart, content2, this.chatContentMarkdownRenderer);
      } else if (content2.kind === "working") {
        return this.instantiationService.createInstance(ChatWorkingProgressContentPart, content2, this.chatContentMarkdownRenderer, context2);
      } else if (content2.kind === "progressTask" || content2.kind === "progressTaskSerialized") {
        return this.renderProgressTask(content2, templateData, context2);
      } else if (content2.kind === "command") {
        return this.instantiationService.createInstance(ChatCommandButtonContentPart, content2, context2);
      } else if (content2.kind === "textEditGroup") {
        return this.renderTextEdit(context2, content2, templateData);
      } else if (content2.kind === "confirmation") {
        return this.renderConfirmation(context2, content2, templateData);
      } else if (content2.kind === "warning") {
        return this.instantiationService.createInstance(ChatErrorContentPart, 1 /* Warning */, content2.content, content2, this.chatContentMarkdownRenderer);
      } else if (content2.kind === "info") {
        return this.instantiationService.createInstance(ChatErrorContentPart, 0 /* Info */, content2.content, content2, this.chatContentMarkdownRenderer);
      } else if (content2.kind === "hook") {
        return this.renderHookPart(content2, context2, templateData, batchedSubagentParts);
      } else if (content2.kind === "markdownContent") {
        return this.renderMarkdown(content2, templateData, context2);
      } else if (content2.kind === "references") {
        if (isResponseVM(context2.element) && context2.element.agent?.isDefault && !context2.element.agent.modes.includes("ask" /* Ask */)) {
          return this.renderNoContent((other) => other.kind === content2.kind);
        }
        return this.renderContentReferencesListData(content2, void 0, context2, templateData);
      } else if (content2.kind === "codeCitations") {
        return this.renderCodeCitations(content2, context2, templateData);
      } else if (content2.kind === "toolInvocation" || content2.kind === "toolInvocationSerialized") {
        return this.renderToolInvocation(content2, context2, templateData, batchedSubagentParts);
      } else if (content2.kind === "extensions") {
        return this.renderExtensionsContent(content2, context2, templateData);
      } else if (content2.kind === "pullRequest") {
        return this.renderPullRequestContent(content2, context2, templateData);
      } else if (content2.kind === "undoStop") {
        return this.renderUndoStop(content2);
      } else if (content2.kind === "errorDetails") {
        return this.renderChatErrorDetails(context2, content2, templateData);
      } else if (content2.kind === "elicitation2" || content2.kind === "elicitationSerialized") {
        return this.renderElicitation(context2, content2, templateData);
      } else if (content2.kind === "questionCarousel") {
        return this.renderQuestionCarousel(context2, content2, templateData);
      } else if (content2.kind === "planReview") {
        return this.renderPlanReview(context2, content2, templateData);
      } else if (content2.kind === "changesSummary") {
        return this.renderChangesSummary(content2, context2, templateData);
      } else if (content2.kind === "ocJsonRename") {
        return new ChatOcJsonRenameContentPart(content2, this.instantiationService, this.chatService, () => this.fireItemHeightChange(templateData));
      } else if (content2.kind === "ocArtifacts") {
        const ocArtPart = this.instantiationService.createInstance(ChatOcArtifactsContentPart, content2, context2);
        ocArtPart.addDisposable(ocArtPart.onDidChangeHeight(() => this.fireItemHeightChange(templateData)));
        return ocArtPart;
      } else if (content2.kind === "turnPills") {
        return this.renderTurnPills(content2, context2);
      } else if (content2.kind === "mcpServersStarting") {
        return this.renderMcpServersInteractionRequired(content2, context2, templateData);
      } else if (content2.kind === "mcpAuthenticationRequired") {
        return this.instantiationService.createInstance(ChatMcpAuthenticationContentPart, content2);
      } else if (content2.kind === "mcpServersStartingSlow") {
        return this.instantiationService.createInstance(ChatMcpServersStartingContentPart, content2, {
          onDidFinishStarting: () => this.showWorkingProgressAfterMcp(context2, templateData)
        });
      } else if (content2.kind === "disabledClaudeHooks") {
        return this.renderDisabledClaudeHooks(content2, context2);
      } else if (content2.kind === "thinking") {
        return this.renderThinkingPart(content2, context2, templateData);
      } else if (content2.kind === "workspaceEdit") {
        return this.instantiationService.createInstance(ChatWorkspaceEditContentPart, content2, context2, this.chatContentMarkdownRenderer);
      } else if (content2.kind === "externalEdit") {
        return this.renderExternalEdit(content2, context2, templateData);
      } else if (content2.kind === "autoModeResolution") {
        if (!content2.resolved && context2.element.isComplete) {
          return this.renderNoContent((other) => other.kind === content2.kind && !other.resolved);
        }
        return this.instantiationService.createInstance(ChatAutoModeResolutionContentPart, content2, context2);
      }
      return this.renderNoContent((other) => content2.kind === other.kind);
    } catch (err) {
      alert(`Chat error: ${toErrorMessage(err, false)}`);
      this.logService.error("ChatListItemRenderer#renderChatContentPart: error rendering content", toErrorMessage(err, true));
      const errorPart = this.instantiationService.createInstance(ChatErrorContentPart, 2 /* Error */, new MarkdownString(localize(12403, null) + `: ${toErrorMessage(err, false)}`), content2, this.chatContentMarkdownRenderer);
      return {
        dispose: () => errorPart.dispose(),
        domNode: errorPart.domNode,
        hasSameContent: ((other) => content2.kind === other.kind)
      };
    }
  }
  showWorkingProgressAfterMcp(context2, templateData) {
    const originalElement = context2.element;
    const originalRenderedParts = templateData.renderedParts;
    queueMicrotask(() => {
      if (!isResponseVM(originalElement) || templateData.currentElement !== originalElement || originalElement.isComplete || originalElement.isCanceled) {
        return;
      }
      if (!originalRenderedParts || templateData.renderedParts !== originalRenderedParts || originalRenderedParts.some((part) => part instanceof ChatWorkingProgressContentPart)) {
        return;
      }
      this.renderChatResponseBasic(originalElement, context2.elementIndex, templateData);
      this.fireItemHeightChange(templateData);
    });
  }
  dispose() {
    this._announcedToolProgressKeys.clear();
    super.dispose();
  }
  renderChatErrorDetails(context2, content2, templateData) {
    if (!isResponseVM(context2.element)) {
      return this.renderNoContent((other) => content2.kind === other.kind);
    }
    const isLast = content2.isLast;
    if (content2.errorDetails.isQuotaExceeded) {
      const renderedError = this.instantiationService.createInstance(ChatQuotaExceededPart, context2.element, content2, this.chatContentMarkdownRenderer);
      return renderedError;
    } else if (content2.errorDetails.isRateLimited && this.chatEntitlementService.anonymous) {
      const renderedError = this.instantiationService.createInstance(ChatAnonymousRateLimitedPart, content2);
      return renderedError;
    } else if (content2.errorDetails.confirmationButtons && isLast) {
      const level = content2.errorDetails.level ?? 2 /* Error */;
      const errorConfirmation = this.instantiationService.createInstance(ChatErrorConfirmationContentPart, level, new MarkdownString(content2.errorDetails.message), content2, content2.errorDetails.confirmationButtons, this.chatContentMarkdownRenderer, context2);
      return errorConfirmation;
    } else {
      const level = content2.errorDetails.level ?? 2 /* Error */;
      return this.instantiationService.createInstance(ChatErrorContentPart, level, new MarkdownString(content2.errorDetails.message), content2, this.chatContentMarkdownRenderer);
    }
  }
  renderUndoStop(content2) {
    return this.renderNoContent((other) => other.kind === content2.kind && other.id === content2.id);
  }
  renderNoContent(equals5) {
    return {
      dispose: () => {
      },
      domNode: void 0,
      hasSameContent: equals5
    };
  }
  renderTreeData(content2, templateData, context2) {
    const data = content2.treeData;
    const treePart = this.instantiationService.createInstance(ChatTreeContentPart, data, this._treePool);
    if (isResponseVM(context2.element)) {
      const fileTreeFocusInfo = {
        treeDataId: data.uri.toString(),
        treeIndex: context2.treeStartIndex,
        focus() {
          treePart.domFocus();
        }
      };
      treePart.addDisposable(treePart.onDidFocus(() => {
        this.focusedFileTreesByResponseId.set(context2.element.id, fileTreeFocusInfo.treeIndex);
      }));
      const fileTrees = this.fileTreesByResponseId.get(context2.element.id) ?? [];
      fileTrees.push(fileTreeFocusInfo);
      this.fileTreesByResponseId.set(context2.element.id, distinct(fileTrees, (v2) => v2.treeDataId));
      treePart.addDisposable(toDisposable(() => this.fileTreesByResponseId.set(context2.element.id, fileTrees.filter((v2) => v2.treeDataId !== data.uri.toString()))));
    }
    return treePart;
  }
  renderMultiDiffData(content2, templateData, context2) {
    const multiDiffPart = this.instantiationService.createInstance(ChatMultiDiffContentPart, content2, context2.element);
    return multiDiffPart;
  }
  renderContentReferencesListData(references, labelOverride, context2, templateData) {
    const referencesPart = this.instantiationService.createInstance(ChatUsedReferencesListContentPart, references.references, labelOverride, context2, this._contentReferencesListPool, { expandedWhenEmptyResponse: checkModeOption(this.delegate.currentChatMode(), this.rendererOptions.referencesExpandedWhenEmptyResponse) });
    return referencesPart;
  }
  renderCodeCitations(citations, context2, templateData) {
    const citationsPart = this.instantiationService.createInstance(ChatCodeCitationContentPart, citations, context2);
    return citationsPart;
  }
  handleRenderedCodeblocks(element, part, codeBlockStartIndex) {
    if (!part.addDisposable || part.codeblocksPartId === void 0) {
      return;
    }
    const codeBlocksByResponseId = this.codeBlocksByResponseId.get(element.id) ?? [];
    this.codeBlocksByResponseId.set(element.id, codeBlocksByResponseId);
    part.addDisposable(toDisposable(() => {
      const codeBlocksByResponseId2 = this.codeBlocksByResponseId.get(element.id);
      if (codeBlocksByResponseId2) {
        part.codeblocks?.forEach((info, i2) => {
          const codeblock = codeBlocksByResponseId2[codeBlockStartIndex + i2];
          if (codeblock?.ownerMarkdownPartId === part.codeblocksPartId) {
            delete codeBlocksByResponseId2[codeBlockStartIndex + i2];
          }
        });
      }
    }));
    part.codeblocks?.forEach((info, i2) => {
      codeBlocksByResponseId[codeBlockStartIndex + i2] = info;
      const uri5 = info.uri;
      if (uri5) {
        this.codeBlocksByEditorUri.set(uri5, info);
        part.addDisposable(toDisposable(() => {
          const codeblock = this.codeBlocksByEditorUri.get(uri5);
          if (codeblock?.ownerMarkdownPartId === part.codeblocksPartId) {
            this.codeBlocksByEditorUri.delete(uri5);
          }
        }));
      }
    });
  }
  renderToolInvocation(toolInvocation, context2, templateData, batchedSubagentParts) {
    if ((toolInvocation.toolId === "workspace_changes" || String(toolInvocation.toolCallId ?? "").startsWith("allde-card:turn-ws-changes-")) && !toolInvocation.isError && !toolInvocation.toolSpecificData?.isError) {
      return this.renderNoContent((other) => (other.kind === "toolInvocation" || other.kind === "toolInvocationSerialized") && other.toolCallId === toolInvocation.toolCallId);
    }
    if (IChatToolInvocation.isComplete(toolInvocation) && IChatToolInvocation.isEffectivelyHidden(toolInvocation)) {
      const msg = toolInvocation.pastTenseMessage ?? toolInvocation.invocationMessage;
      const text2 = typeof msg === "string" ? msg : msg?.value;
      if (!text2 || text2.trim().length === 0) {
        return this.renderNoContent((other) => (other.kind === "toolInvocation" || other.kind === "toolInvocationSerialized") && other.toolCallId === toolInvocation.toolCallId);
      }
    }
    if (context2.element.isComplete && toolInvocation.toolSpecificData?.kind === "generatedImage" && !isGeneratedImageResultOwner(toolInvocation, context2.content)) {
      return this.renderNoContent((other) => (other.kind === "toolInvocation" || other.kind === "toolInvocationSerialized") && other.toolCallId === toolInvocation.toolCallId);
    }
    if (this.configService.getValue("chat.agent.thinking.collapsedTools") === "off" /* Off */) {
      this.finalizeCurrentThinkingPart(context2, templateData);
    }
    const codeBlockStartIndex = context2.codeBlockStartIndex;
    let lazilyCreatedPart = void 0;
    const createToolPart = () => {
      lazilyCreatedPart = this.instantiationService.createInstance(ChatToolInvocationPart3, toolInvocation, context2, this.chatContentMarkdownRenderer, this._contentReferencesListPool, this._toolEditorPool, () => this._currentLayoutWidth.get(), this._announcedToolProgressKeys, codeBlockStartIndex);
      lazilyCreatedPart.addDisposable(lazilyCreatedPart.onDidChangeHeight(() => {
        if (isResponseVM(context2.element) && templateData.currentElement === context2.element && templateData.renderedContent) {
          this.updateCompletedResponseDisclosure(context2.element, templateData.renderedContent, templateData, false);
        }
        this.fireItemHeightChange(templateData);
      }));
      this.handleRenderedCodeblocks(context2.element, lazilyCreatedPart, codeBlockStartIndex);
      return { domNode: lazilyCreatedPart.domNode, disposable: lazilyCreatedPart, part: lazilyCreatedPart };
    };
    const collapsedToolsMode = this.configService.getValue("chat.agent.thinking.collapsedTools");
    if (isResponseVM(context2.element) && collapsedToolsMode !== "off" /* Off */) {
      const { part: lastThinking, separatedFromReasoning } = this.getLastThinkingPartForGroupedItem(context2, templateData);
      if (!lastThinking && !IChatToolInvocation.isEffectivelyHidden(toolInvocation) && this.shouldPinPart(toolInvocation, context2.element) && shouldCreateGroupedThinkingPart(collapsedToolsMode, separatedFromReasoning)) {
        const thinkingPart = this.renderThinkingPart({
          kind: "thinking"
        }, context2, templateData);
        if (thinkingPart instanceof ChatThinkingContentPart) {
          toolInvocation.isAttachedToThinking = true;
          thinkingPart.appendItem(createToolPart, toolInvocation.toolId, toolInvocation, templateData.value);
          this.setupConfirmationTransitionWatcher(toolInvocation, thinkingPart, () => lazilyCreatedPart, createToolPart, context2, templateData);
        }
        return thinkingPart;
      }
      if (this.shouldPinPart(toolInvocation, context2.element)) {
        if (lastThinking && !IChatToolInvocation.isEffectivelyHidden(toolInvocation)) {
          toolInvocation.isAttachedToThinking = true;
          lastThinking.appendItem(createToolPart, toolInvocation.toolId, toolInvocation, templateData.value);
          this.setupConfirmationTransitionWatcher(toolInvocation, lastThinking, () => lazilyCreatedPart, createToolPart, context2, templateData);
          return this.renderNoContent((other, followingContent, element) => lazilyCreatedPart ? lazilyCreatedPart.hasSameContent(other, followingContent, element) : toolInvocation.kind === other.kind);
        }
      } else {
        this.finalizeCurrentThinkingPart(context2, templateData);
      }
    }
    const subagentId = getSubagentId(toolInvocation);
    if (subagentId && isResponseVM(context2.element) && !IChatToolInvocation.isEffectivelyHidden(toolInvocation)) {
      return this.handleSubagentToolGrouping(toolInvocation, subagentId, context2, templateData, codeBlockStartIndex, batchedSubagentParts);
    }
    const { part } = createToolPart();
    if (this.configService.getValue("chat.tools.confirmationCarousel.enabled" /* ToolConfirmationCarousel */) && toolInvocation.kind === "toolInvocation" && isResponseVM(context2.element) && toolInvocation.source.type !== "mcp" && !this.viewModel?.editing) {
      const widget = this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource);
      if (widget) {
        const factory = (tool) => this.instantiationService.createInstance(
          ChatToolInvocationPart3,
          tool,
          context2,
          this.chatContentMarkdownRenderer,
          this._contentReferencesListPool,
          this._toolEditorPool,
          () => this._currentLayoutWidth.get(),
          this._announcedToolProgressKeys,
          codeBlockStartIndex
        );
        const routePartToCarousel = () => {
          widget.inputPart.addToolToConfirmationCarousel(toolInvocation, factory);
          hide(part.domNode);
          return true;
        };
        let hasScheduledCarouselRoute = false;
        const scheduleRoutePartToCarousel = () => {
          if (hasScheduledCarouselRoute) {
            return;
          }
          hasScheduledCarouselRoute = true;
          part.addDisposable(scheduleAtNextAnimationFrame(getWindow(part.domNode), () => {
            hasScheduledCarouselRoute = false;
            const state = toolInvocation.state.get();
            if (state.type === IChatToolInvocation.StateKind.WaitingForConfirmation && state.confirmationMessages?.title && toolInvocation.presentation !== "hidden" && toolInvocation.source.type !== "mcp" && !this.viewModel?.editing) {
              routePartToCarousel();
            }
          }));
        };
        part.addDisposable(autorun((reader) => {
          const state = toolInvocation.state.read(reader);
          const isCarouselConfirmation = state.type === IChatToolInvocation.StateKind.WaitingForConfirmation && !!state.confirmationMessages?.title && toolInvocation.presentation !== "hidden" && toolInvocation.source.type !== "mcp" && !this.viewModel?.editing;
          if (isCarouselConfirmation) {
            if (!routePartToCarousel()) {
              hide(part.domNode);
              scheduleRoutePartToCarousel();
            }
          } else if (IChatToolInvocation.isEffectivelyHidden(toolInvocation, reader)) {
            this.updateWorkingProgressForPendingConfirmations(templateData);
            hide(part.domNode);
          } else {
            this.updateWorkingProgressForPendingConfirmations(templateData);
            show(part.domNode);
          }
        }));
      }
    }
    return part;
  }
  // watch for confirmation part transition when tool invocation is streaming
  setupConfirmationTransitionWatcher(toolInvocation, thinkingPart, getCreatedPart, createToolPart, context2, templateData) {
    if (toolInvocation.kind !== "toolInvocation") {
      return;
    }
    const moveConfirmationWidgetOutOfThinking = () => {
      const createdPart = getCreatedPart();
      toolInvocation.isAttachedToThinking = false;
      let part;
      if (createdPart?.domNode) {
        part = createdPart;
        const wrapper = createdPart.domNode.parentElement;
        if (wrapper?.classList.contains("chat-thinking-tool-wrapper")) {
          wrapper.remove();
        }
        templateData.value.appendChild(createdPart.domNode);
        thinkingPart.removeMaterializedItem(toolInvocation.toolCallId);
        (templateData.movedOutToolParts ??= new DisposableMap()).set(toolInvocation.toolCallId, createdPart);
      } else {
        thinkingPart.removeLazyItem(toolInvocation.toolId);
        const { domNode, part: createdPart2 } = createToolPart();
        part = createdPart2;
        (templateData.movedOutToolParts ??= new DisposableMap()).set(toolInvocation.toolCallId, createdPart2);
        templateData.value.appendChild(domNode);
      }
      this.finalizeCurrentThinkingPart(context2, templateData);
      if (thinkingPart.isEffectivelyEmpty()) {
        thinkingPart.domNode?.remove();
        thinkingPart.dispose();
      }
      return part;
    };
    const isWorkingState = (type) => type === IChatToolInvocation.StateKind.Streaming || type === IChatToolInvocation.StateKind.Executing;
    const tryRouteConfirmationToCarousel = () => {
      if (!this.configService.getValue("chat.tools.confirmationCarousel.enabled" /* ToolConfirmationCarousel */) || !isResponseVM(context2.element) || this.viewModel?.editing || toolInvocation.presentation === "hidden" || toolInvocation.source.type === "mcp") {
        return false;
      }
      const state = toolInvocation.state.get();
      if (state.type !== IChatToolInvocation.StateKind.WaitingForConfirmation || !state.confirmationMessages?.title) {
        return false;
      }
      const widget = this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource);
      if (!widget) {
        return false;
      }
      const part = moveConfirmationWidgetOutOfThinking();
      const factory = (tool) => this.instantiationService.createInstance(
        ChatToolInvocationPart3,
        tool,
        context2,
        this.chatContentMarkdownRenderer,
        this._contentReferencesListPool,
        this._toolEditorPool,
        () => this._currentLayoutWidth.get(),
        this._announcedToolProgressKeys,
        context2.codeBlockStartIndex
      );
      part.addDisposable(autorun((reader) => {
        const currentState2 = toolInvocation.state.read(reader);
        if (currentState2.type === IChatToolInvocation.StateKind.WaitingForConfirmation && currentState2.confirmationMessages?.title) {
          widget.inputPart.addToolToConfirmationCarousel(toolInvocation, factory);
          hide(part.domNode);
        } else if (IChatToolInvocation.isEffectivelyHidden(toolInvocation, reader)) {
          this.updateWorkingProgressForPendingConfirmations(templateData);
          hide(part.domNode);
        } else {
          this.updateWorkingProgressForPendingConfirmations(templateData);
          show(part.domNode);
        }
      }));
      return true;
    };
    const currentState = toolInvocation.state.get();
    if (toolInvocationHasMcpAppData(toolInvocation)) {
      moveConfirmationWidgetOutOfThinking();
      return;
    }
    if (currentState.type === IChatToolInvocation.StateKind.WaitingForConfirmation) {
      if (!tryRouteConfirmationToCarousel()) {
        moveConfirmationWidgetOutOfThinking();
      }
      return;
    }
    if (currentState.type === IChatToolInvocation.StateKind.WaitingForPostApproval) {
      moveConfirmationWidgetOutOfThinking();
      return;
    }
    if (!isWorkingState(currentState.type)) {
      return;
    }
    let didMoveToolOut = false;
    const disposable = autorun((reader) => {
      const state = toolInvocation.state.read(reader);
      toolInvocation.toolSpecificDataKind.read(reader);
      if (toolInvocationHasMcpAppData(toolInvocation)) {
        if (didMoveToolOut) {
          return;
        }
        didMoveToolOut = true;
        disposable.dispose();
        moveConfirmationWidgetOutOfThinking();
        return;
      }
      if (state.type === IChatToolInvocation.StateKind.WaitingForConfirmation || state.type === IChatToolInvocation.StateKind.WaitingForPostApproval) {
        if (didMoveToolOut) {
          return;
        }
        didMoveToolOut = true;
        disposable.dispose();
        if (state.type !== IChatToolInvocation.StateKind.WaitingForConfirmation || !tryRouteConfirmationToCarousel()) {
          moveConfirmationWidgetOutOfThinking();
        }
      }
    });
    thinkingPart.addDisposable(disposable);
  }
  renderExtensionsContent(extensionsContent, context2, templateData) {
    const part = this.instantiationService.createInstance(ChatExtensionsContentPart, extensionsContent);
    return part;
  }
  renderHookPart(hookPart, context2, templateData, batchedSubagentParts) {
    if (!(hookPart.stopReason || hookPart.systemMessage)) {
      return this.renderNoContent((other) => other.kind === "hook" && other.hookType === hookPart.hookType);
    }
    if (hookPart.subAgentInvocationId) {
      const subagentPart = this.getSubagentPart(templateData.renderedParts, hookPart.subAgentInvocationId);
      if (subagentPart) {
        this.beginSubagentToolPresentationBatch(subagentPart, batchedSubagentParts);
        subagentPart.appendHookItem(() => {
          const part2 = this.instantiationService.createInstance(ChatHookContentPart, hookPart, context2);
          return { domNode: part2.domNode, disposable: part2 };
        }, hookPart);
        return this.renderNoContent((other) => other.kind === "hook" && other.hookType === hookPart.hookType && other.subAgentInvocationId === hookPart.subAgentInvocationId);
      }
    }
    const shouldPinToThinking = hookPart.hookType === "PreToolUse" /* PreToolUse */ || hookPart.hookType === "PostToolUse" /* PostToolUse */;
    if (shouldPinToThinking) {
      const hookTitle = hookPart.stopReason ? hookPart.toolDisplayName ? localize(12396, null, hookPart.toolDisplayName) : localize(12397, null) : hookPart.toolDisplayName ? localize(12398, null, hookPart.toolDisplayName) : localize(12399, null);
      let { part: thinkingPart } = this.getLastThinkingPartForGroupedItem(context2, templateData);
      if (!thinkingPart) {
        const newThinking = this.renderThinkingPart({ kind: "thinking" }, context2, templateData);
        if (newThinking instanceof ChatThinkingContentPart) {
          thinkingPart = newThinking;
        }
      }
      if (thinkingPart) {
        thinkingPart.appendItem(() => {
          const part2 = this.instantiationService.createInstance(ChatHookContentPart, hookPart, context2);
          return { domNode: part2.domNode, disposable: part2 };
        }, hookTitle, void 0, templateData.value);
        return thinkingPart;
      }
    }
    const part = this.instantiationService.createInstance(ChatHookContentPart, hookPart, context2);
    return part;
  }
  renderPullRequestContent(pullRequestContent, context2, templateData) {
    const part = this.instantiationService.createInstance(ChatPullRequestContentPart, pullRequestContent);
    return part;
  }
  renderProgressTask(task, templateData, context2) {
    if (!isResponseVM(context2.element)) {
      return;
    }
    this.finalizeCurrentThinkingPart(context2, templateData);
    const taskPart = this.instantiationService.createInstance(ChatTaskContentPart, task, this._contentReferencesListPool, this.chatContentMarkdownRenderer, context2);
    return taskPart;
  }
  renderConfirmation(context2, confirmation, templateData) {
    const part = this.instantiationService.createInstance(ChatConfirmationContentPart, confirmation, context2);
    return part;
  }
  renderElicitation(context2, elicitation, templateData) {
    if (elicitation.kind === "elicitationSerialized" ? elicitation.isHidden : elicitation.isHidden?.get()) {
      return this.renderNoContent((other) => elicitation.kind === other.kind);
    }
    this.finalizeCurrentThinkingPart(context2, templateData);
    const part = this.instantiationService.createInstance(ChatElicitationContentPart, elicitation, context2);
    return part;
  }
  renderQuestionCarousel(context2, carousel, templateData) {
    this.finalizeCurrentThinkingPart(context2, templateData);
    this._notifyOnQuestionCarousel(context2, carousel);
    if (!carousel.terminalId && isResponseVM(context2.element)) {
      const responseElement = context2.element;
      const model = this.chatService.getSession(responseElement.sessionResource);
      const request2 = model?.getRequests().find((r2) => r2.id === responseElement.requestId);
      if (request2?.terminalExecutionId) {
        carousel.terminalId = request2.terminalExecutionId;
        this.logService.trace(`ChatListItemRenderer#renderQuestionCarousel: backfilled terminalId=${carousel.terminalId} for request=${responseElement.requestId}`);
      } else {
        this.logService.trace(`ChatListItemRenderer#renderQuestionCarousel: no terminalExecutionId to backfill for request=${responseElement.requestId}`);
      }
    }
    const sessStr = isResponseVM(context2.element) ? context2.element.sessionResource?.toString?.() : void 0;
    const allWidgets = isResponseVM(context2.element) ? (this.chatWidgetService.getAllWidgets?.() ?? []).filter((w) => w?.viewModel?.sessionResource?.toString?.() === sessStr) : [];
    const ownWidget = isResponseVM(context2.element) ? (this.chatWidgetService.getAllWidgets?.() ?? []).find((w) => w?.domNode && (w.domNode.contains(templateData.rowContainer) || (this.delegate?.container && w.domNode.contains(this.delegate.container)))) : void 0;
    const widget = ownWidget ?? allWidgets[0] ?? (isResponseVM(context2.element) ? this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource) : void 0);
    const clearAllSessionCarousels = (reqIdArg, keyArg) => {
      const targets = new Set([...allWidgets, ...(widget ? [widget] : [])]);
      for (const w of targets) {
        try { w?.input?.clearQuestionCarousel?.(reqIdArg, keyArg); } catch {}
      }
    };
    const notifyAnswerStateChanged = () => {
      try { context2.element?.model?._onDidChange?.fire?.({ reason: "questionAnswered" }); } catch {}
      try { context2.element?.model?.confirmationAdjustedTimestamp?.get?.(); } catch {}
      try { globalThis.__ocRefreshBridgeTasksNow?.(); } catch {}
      try { globalThis.__ocRefreshSessionStateColors?.(); } catch {}
    };
    const shouldAutoFocus = !carousel.isUsed && !!widget && isAncestorOfActiveElement(widget.domNode) && widget.getInput() === "";
    const responseId = isResponseVM(context2.element) ? context2.element.requestId : void 0;
    const carouselKey = carousel.resolveId ?? `${responseId ?? ""}_${context2.contentIndex}`;
    // Always clear any duplicate input-docked carousel so the inline persistent card is the single source of truth
    clearAllSessionCarousels(void 0, carouselKey);

    const ocCanonicalAnswersSig = (record, partInstance) => {
      const obj = record && typeof record === "object" ? record : {};
      const normOne = (q, val) => {
        if (val === void 0 || val === null || val === "") return "__UNANSWERED__";
        if (typeof val === "string") return "S:" + val.trim();
        if (typeof val === "object") {
          const free = typeof val.freeformValue === "string" && val.freeformValue.trim() ? val.freeformValue.trim() : "";
          if (Array.isArray(val.selectedValues)) {
            const arr = val.selectedValues.map((x) => String(x)).sort();
            if (!arr.length && !free) return "__UNANSWERED__";
            return "M:" + JSON.stringify(arr) + "|F:" + free;
          }
          const sel = val.selectedValue !== void 0 && val.selectedValue !== null ? String(val.selectedValue) : "";
          if (!sel && !free) return "__UNANSWERED__";
          return "O:" + sel + "|F:" + free;
        }
        if (q && partInstance && typeof partInstance.formatAnswerForSummary === "function") {
          try { return "F:" + String(partInstance.formatAnswerForSummary(q, val)).trim(); } catch {}
        }
        return "R:" + String(val);
      };
      const entries = [];
      const seen = new Set();
      for (const q of carousel.questions || []) {
        if (!q?.id) continue;
        seen.add(q.id);
        entries.push([q.id, normOne(q, obj[q.id])]);
      }
      for (const k of Object.keys(obj).sort()) {
        if (seen.has(k)) continue;
        entries.push([k, normOne(null, obj[k])]);
      }
      return JSON.stringify(entries);
    };

    const deliverUpdatedAnswersToAi = async (answers, partInstance, isModification) => {
      if (!isResponseVM(context2.element)) {
        return;
      }
      const isEmptyAnswers = !answers || answers.size === 0;
      if (isEmptyAnswers && isModification) {
        return;
      }
      try { globalThis.__ocClearInlineAskCache?.(sessStr); } catch {}
      const followUpPrompt = isEmptyAnswers
        ? "我跳过了刚才的反问，请按最稳妥的默认方案继续处理。"
        : (() => {
            const lines = carousel.questions.map((q, idx) => {
              const ans = answers.get(q.id);
              const fullMsg = typeof q.message === "string" && q.message.trim() ? q.message : (typeof q.message?.value === "string" && q.message.value.trim() ? q.message.value : "");
              const rawTitle = fullMsg || (typeof q.title === "string" && q.title.trim() ? q.title : `问题 ${idx + 1}`);
              const cleanTitle = String(rawTitle).replace(/\s+/g, " ").replace(/^\s*\d+[\.\)、]\s*/, "").replace(/[:：\s]+$/, "").trim() || `问题 ${idx + 1}`;
              const formatted = ans !== void 0 && partInstance && typeof partInstance.formatAnswerForSummary === "function"
                ? partInstance.formatAnswerForSummary(q, ans)
                : (ans === void 0 ? "未作答" : String(ans));
              return `${idx + 1}. ${cleanTitle}：${formatted}`;
            });
            const prefix = isModification
              ? "我重新修改了反问的选项回答，请按以下最新选择处理："
              : "我补充提交了刚才反问的选项回答，请按以下选择继续处理：";
            return `${prefix}\n${lines.join("\n")}`;
          })();
      const targetWidget = ownWidget ?? allWidgets[0] ?? this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource);
      const sessionModel = this.chatService.getSession(context2.element.sessionResource);
      try {
        if (targetWidget && typeof targetWidget.acceptInput === "function") {
          await targetWidget.acceptInput(followUpPrompt, { preserveInput: true, storeToHistory: false, cancelCurrentRequest: true });
        } else {
          if (sessionModel?.requestInProgress?.get?.() || sessionModel?.requestNeedsInput?.get?.()) {
            await this.chatService.cancelCurrentRequestForSession(context2.element.sessionResource, "questionAnswerModified");
          }
          await this.chatService.sendRequest(context2.element.sessionResource, followUpPrompt);
        }
      } catch (err) {
        this.logService.error("ChatListItemRenderer#renderQuestionCarousel: failed to send updated answers to AI", err);
      }
    };

    const handleSubmit = async (answers, part2, submitMeta) => {
      const wasAlreadyUsed = carousel.isUsed === true || submitMeta?.reopened === true;
      const responseAlreadyComplete = isResponseVM(context2.element) && context2.element.isComplete;
      const answersRecord = answers ? Object.fromEntries(answers) : void 0;
      const answerChanged = !wasAlreadyUsed || ocCanonicalAnswersSig(carousel.data ?? {}, part2) !== ocCanonicalAnswersSig(answersRecord ?? {}, part2);
      if (wasAlreadyUsed && !answerChanged) {
        return;
      }
      carousel.data = answersRecord ?? {};
      carousel.isUsed = true;
      if (!wasAlreadyUsed) {
        if (carousel instanceof ChatQuestionCarouselData) {
          carousel.draftAnswers = void 0;
          carousel.draftCurrentIndex = void 0;
          carousel.completion.complete({ answers: answersRecord });
        }
        if (isResponseVM(context2.element) && carousel.resolveId) {
          this.chatService.notifyQuestionCarouselAnswer(context2.element.requestId, carousel.resolveId, answersRecord);
        }
      }
      this.removeCarouselFromTracking(context2, part2);
      clearAllSessionCarousels(void 0, carouselKey);
      notifyAnswerStateChanged();
      if ((wasAlreadyUsed || responseAlreadyComplete) && (answerChanged || (!wasAlreadyUsed && responseAlreadyComplete))) {
        await deliverUpdatedAnswersToAi(answers, part2, wasAlreadyUsed);
      }
    };

    const inlinePart = this.instantiationService.createInstance(ChatQuestionCarouselPart, carousel, context2, {
      shouldAutoFocus,
      onSubmit: async (answers, submitMeta) => handleSubmit(answers, inlinePart, submitMeta)
    });
    if (isResponseVM(context2.element) && carousel.allowSkip && !carousel.isUsed) {
      let carousels = this.pendingQuestionCarousels.get(context2.element.sessionResource);
      if (!carousels) {
        carousels = /* @__PURE__ */ new Set();
        this.pendingQuestionCarousels.set(context2.element.sessionResource, carousels);
      }
      if (!carousels.has(inlinePart)) {
        carousels.add(inlinePart);
        inlinePart.addDisposable({ dispose: () => this.removeCarouselFromTracking(context2, inlinePart) });
      }
    }
    return inlinePart;
  }
  _getCarouselStableKey(context2, carousel) {
    const requestId = isResponseVM(context2.element) ? context2.element.requestId : void 0;
    if (!requestId || !carousel.resolveId) {
      return void 0;
    }
    return `${requestId}::${carousel.resolveId}`;
  }
  _notifyOnQuestionCarousel(context2, carousel) {
    if (carousel.isUsed) {
      return;
    }
    const stableKey = this._getCarouselStableKey(context2, carousel);
    if (stableKey ? this._notifiedQuestionCarousels.has(stableKey) : false) {
      return;
    }
    const questionCount = carousel.questions.length;
    const question = carousel.questions.length > 0 && carousel.questions[0].message ? carousel.questions[0].message : localize(12372, null);
    const stringQuestion = typeof question === "string" ? question : question.value;
    const alertMessage = questionCount === 1 ? localize(12371, null, stringQuestion) : localize(12370, null, questionCount, stringQuestion);
    this.accessibilityService.alert(alertMessage);
    if (stableKey) {
      this._notifiedQuestionCarousels.add(stableKey);
    }
    const signalMessage = questionCount === 1 ? localize(12374, null) : localize(12373, null, questionCount);
    this.accessibilitySignalService.playSignal(AccessibilitySignal.chatUserActionRequired, { allowManyInParallel: true, customAlertMessage: signalMessage });
  }
  renderPlanReview(context2, review, templateData) {
    const widget = isResponseVM(context2.element) ? this.chatWidgetService.getWidgetBySessionResource(context2.element.sessionResource) : void 0;
    const responseId = isResponseVM(context2.element) ? context2.element.requestId : void 0;
    const reviewKey = review.resolveId ?? `${responseId ?? ""}_${context2.contentIndex}`;
    this.finalizeCurrentThinkingPart(context2, templateData);
    const handleSubmit = (result) => {
      review.data = result;
      review.isUsed = true;
      if (review instanceof ChatPlanReviewData) {
        review.completion.complete(result);
      }
      widget?.input.clearPlanReview(void 0, reviewKey);
    };
    const responseIsComplete = isResponseVM(context2.element) && context2.element.isComplete;
    if (responseIsComplete && !review.isUsed) {
      review.isUsed = true;
      if (review instanceof ChatPlanReviewData) {
        review.completion.complete(void 0);
      }
    }
    if (responseIsComplete && responseId) {
      widget?.input.clearPlanReview(responseId);
    }
    const renderProgress = () => {
      const message = this.getPlanReviewProgressMessage(review);
      if (!message) {
        return this.renderNoContent((other) => other.kind === "planReview");
      }
      const renderedAsUsed = !!review.isUsed;
      const isPending = !renderedAsUsed;
      const content2 = buildPlanReviewProgressContent(review, message);
      const progressPart = this.instantiationService.createInstance(
        ChatProgressContentPart,
        { content: content2 },
        this.chatContentMarkdownRenderer,
        context2,
        /* forceShowSpinner */
        isPending,
        /* forceShowMessage */
        true,
        /* icon */
        isPending ? void 0 : Codicon.check,
        void 0,
        /* shimmer */
        isPending
      );
      return {
        domNode: progressPart.domNode,
        dispose: () => progressPart.dispose(),
        hasSameContent: (other, _followingContent, _element) => {
          if (other.kind !== "planReview") {
            return false;
          }
          if (!!review.isUsed !== renderedAsUsed) {
            return false;
          }
          if (review.resolveId && other.resolveId) {
            return review.resolveId === other.resolveId;
          }
          return other === review;
        }
      };
    };
    if (review.isUsed) {
      return renderProgress();
    }
    const isEditing = !!this.viewModel?.editing;
    const dockedPart = isEditing ? void 0 : widget?.input.renderPlanReview(review, context2, {
      onSubmit: handleSubmit
    });
    if (!dockedPart) {
      const fallbackPart = this.instantiationService.createInstance(ChatPlanReviewPart, review, context2, {
        onSubmit: handleSubmit
      });
      return fallbackPart;
    }
    return renderProgress();
  }
  getPlanReviewProgressMessage(review) {
    if (!review.isUsed) {
      return localize(12369, null);
    }
    const result = review.data;
    if (!result) {
      return void 0;
    }
    if (result.rejected) {
      return localize(12368, null);
    }
    if (result.feedback) {
      return localize(12365, null);
    }
    return localize(12363, null);
  }
  removeCarouselFromTracking(context2, part) {
    if (isResponseVM(context2.element)) {
      const carousels = this.pendingQuestionCarousels.get(context2.element.sessionResource);
      if (carousels) {
        carousels.delete(part);
      }
    }
  }
  renderChangesSummary(content2, context2, templateData) {
    const part = this.instantiationService.createInstance(ChatCheckpointFileChangesSummaryContentPart, content2, context2);
    return part;
  }
  renderTurnPills(content2, context2) {
    return this.instantiationService.createInstance(ChatTurnPillsContentPart, content2, context2);
  }
  renderAttachments(variables, contentReferences, modelId, templateData, resolvedModelId) {
    return this.instantiationService.createInstance(ChatAttachmentsContentPart, {
      variables,
      contentReferences,
      modelId,
      resolvedModelId,
      domNode: void 0
    });
  }
  renderTextEdit(context2, chatTextEdit, templateData) {
    const textEditPart = this.instantiationService.createInstance(ChatTextEditContentPart, chatTextEdit, context2, this.rendererOptions, this._diffEditorPool, this._currentLayoutWidth.get());
    return textEditPart;
  }
  renderExternalEdit(content2, context2, templateData) {
    const editPart = this.instantiationService.createInstance(ChatExternalEditContentPart, content2, context2);
    const collapsedToolsMode = this.configService.getValue("chat.agent.thinking.collapsedTools");
    if (isResponseVM(context2.element) && collapsedToolsMode !== "off" /* Off */ && this.shouldPinPart(content2, context2.element)) {
      const partId = `externalEdit-${content2.uri.toString()}-${content2.undoStopId ?? ""}`;
      const { part: lastThinking, separatedFromReasoning } = this.getLastThinkingPartForGroupedItem(context2, templateData);
      if (!lastThinking && shouldCreateGroupedThinkingPart(collapsedToolsMode, separatedFromReasoning)) {
        const thinkingPart = this.renderThinkingPart({ kind: "thinking" }, context2, templateData);
        if (thinkingPart instanceof ChatThinkingContentPart) {
          thinkingPart.appendItem(
            () => ({ domNode: editPart.domNode, disposable: editPart }),
            partId,
            content2,
            templateData.value,
            editPart.onDidChangeDiff,
            editPart
          );
        }
        return thinkingPart;
      }
      if (lastThinking) {
        lastThinking.appendItem(
          () => ({ domNode: editPart.domNode, disposable: editPart }),
          partId,
          content2,
          templateData.value,
          editPart.onDidChangeDiff,
          editPart
        );
        return this.renderNoContent((other) => other.kind === content2.kind);
      }
    }
    return editPart;
  }
  renderMarkdown(markdown, templateData, context2) {
    const element = context2.element;
    const isBlankMarkdown = !markdown.content.value.trim();
    const hasPendingEditCodeblock = isResponseVM(element) && !element.isComplete && hasCodeblockUriTag(markdown.content.value) && !codeblockHasClosingBackticks(markdown.content.value);
    if (!this.hasEditCodeblockUri(markdown) && !isBlankMarkdown && !hasPendingEditCodeblock) {
      this.finalizeCurrentThinkingPart(context2, templateData);
    }
    const fillInIncompleteTokens2 = isResponseVM(element) && (!element.isComplete || element.isCanceled || element.errorDetails?.responseIsFiltered || element.errorDetails?.responseIsIncomplete || !!element.renderData);
    const codeBlockStartIndex = context2.codeBlockStartIndex;
    const markdownPart = templateData.instantiationService.createInstance(ChatMarkdownContentPart, markdown, context2, this._editorPool, fillInIncompleteTokens2, codeBlockStartIndex, this.chatContentMarkdownRenderer, void 0, this._currentLayoutWidth.get(), { codeBlockRenderOptions: this.rendererOptions.codeBlockRenderOptions });
    markdownPart.addDisposable(markdownPart.onDidChangeHeight(() => this.fireItemHeightChange(templateData)));
    if (isResponseVM(element) && this.delegate.getQuoteWidget) {
      markdownPart.addDisposable(bindReplyQuotes(markdownPart.domNode, this.delegate.getQuoteWidget(), element, () => this.fireItemHeightChange(templateData)));
    }
    if (isRequestVM(element)) {
      markdownPart.domNode.tabIndex = 0;
      if (this.configService.getValue("chat.editRequests") === "inline" && this.rendererOptions.editable) {
        markdownPart.domNode.classList.add("clickable");
        markdownPart.addDisposable(addDisposableListener(markdownPart.domNode, EventType.CLICK, (e) => {
          if (this.viewModel?.editing?.id === element.id) {
            return;
          }
          const clickedElement = e.target;
          if (clickedElement.tagName === "A") {
            return;
          }
          const selection = getWindow(templateData.rowContainer).getSelection();
          if (selection && !selection.isCollapsed && selection.toString().length > 0) {
            return;
          }
          const monacoEditor = findParentWithClass(clickedElement, "monaco-editor");
          if (monacoEditor) {
            const editorPart = Array.from(this.editorsInUse()).find((editor) => editor.element.contains(monacoEditor));
            if (editorPart?.editor.getSelection()?.isEmpty() === false) {
              return;
            }
          }
          e.preventDefault();
          e.stopPropagation();
          this._onDidClickRequest.fire(templateData);
        }));
        markdownPart.addDisposable(this.hoverService.setupManagedHover(getDefaultHoverDelegate("element"), markdownPart.domNode, localize(12404, null), { trapFocus: true }));
      }
      markdownPart.addDisposable(addDisposableListener(markdownPart.domNode, EventType.FOCUS, () => {
        this.hoverVisible(templateData.requestHover);
      }));
      markdownPart.addDisposable(addDisposableListener(markdownPart.domNode, EventType.BLUR, () => {
        this.hoverHidden(templateData.requestHover);
      }));
    }
    if (!findParentWithClass(templateData.rowContainer, "monaco-tree-sticky-row")) {
      this.handleRenderedCodeblocks(element, markdownPart, codeBlockStartIndex);
    }
    const collapsedToolsMode = this.configService.getValue("chat.agent.thinking.collapsedTools");
    if (isResponseVM(context2.element) && collapsedToolsMode !== "off" /* Off */) {
      const isComplete = this.isCodeblockComplete(markdown, context2.element);
      const subAgentInvocationId = extractSubAgentInvocationIdFromText(markdown.content.value);
      if (subAgentInvocationId) {
        const subagentPart = this.getSubagentPart(templateData.renderedParts, subAgentInvocationId);
        if (subagentPart && markdownPart?.domNode && isComplete) {
          subagentPart.appendMarkdownItem(
            () => ({ domNode: markdownPart.domNode, disposable: markdownPart }),
            markdownPart.codeblocksPartId,
            markdown,
            templateData.value,
            markdownPart
          );
          return this.renderNoContent((other) => other.kind === "markdownContent" && other.content.value === markdown.content.value && extractSubAgentInvocationIdFromText(other.content.value) === subAgentInvocationId);
        }
      }
      const shouldPin = this.shouldPinPart(markdown, context2.element);
      if (markdownPart?.domNode && shouldPin && isComplete) {
        const { part: lastThinking, separatedFromReasoning } = this.getLastThinkingPartForGroupedItem(context2, templateData);
        if (!lastThinking && shouldCreateGroupedThinkingPart(collapsedToolsMode, separatedFromReasoning)) {
          const thinkingPart = this.renderThinkingPart({
            kind: "thinking"
          }, context2, templateData);
          if (thinkingPart instanceof ChatThinkingContentPart) {
            thinkingPart.appendItem(
              () => ({ domNode: markdownPart.domNode, disposable: markdownPart }),
              markdownPart.codeblocksPartId,
              markdown,
              templateData.value,
              markdownPart.onDidChangeDiff,
              markdownPart
            );
          }
          return thinkingPart;
        }
        if (lastThinking) {
          lastThinking.appendItem(
            () => ({ domNode: markdownPart.domNode, disposable: markdownPart }),
            markdownPart.codeblocksPartId,
            markdown,
            templateData.value,
            markdownPart.onDidChangeDiff
          );
        }
      } else if (!shouldPin && !isBlankMarkdown && !hasPendingEditCodeblock) {
        this.finalizeCurrentThinkingPart(context2, templateData);
      }
    }
    return markdownPart;
  }
  renderThinkingPart(content2, context2, templateData) {
    if (!content2.id) {
      content2.id = Date.now().toString();
    }
    const element = isResponseVM(context2.element) ? context2.element : void 0;
    const streamingCompleted = this.isThinkingLookAheadComplete(context2, element);
    const lastThinkingPart = this.getLastThinkingPart(templateData.renderedParts);
    if (lastThinkingPart?.hasGroupedItems() && shouldStartNewCollapsedThinkingGroup(getEffectiveThinkingDisplayMode(this.configService, this.contextKeyService), "items", "reasoning")) {
      this.finalizeCurrentThinkingPart(context2, templateData);
    }
    if (Array.isArray(content2.value)) {
      if (content2.value.length < 1) {
        const lastThinking = this.getLastThinkingPart(templateData.renderedParts);
        lastThinking?.finalizeTitleIfDefault();
        return this.renderNoContent((other) => content2.kind === other.kind);
      }
      let lastPart;
      for (const item of content2.value) {
        if (item) {
          const lastThinkingPart2 = lastPart instanceof ChatThinkingContentPart && lastPart.getIsActive() ? lastPart : void 0;
          if (lastThinkingPart2) {
            lastThinkingPart2.setupThinkingContainer({ ...content2, value: item });
          } else {
            const itemContent = { ...content2, value: item };
            const itemPart = templateData.instantiationService.createInstance(ChatThinkingContentPart, itemContent, context2, this.chatContentMarkdownRenderer, streamingCompleted);
            lastPart = itemPart;
          }
        }
      }
      return lastPart ?? this.renderNoContent((other) => content2.kind === other.kind);
    } else {
      const lastActiveThinking = this.getLastThinkingPart(templateData.renderedParts);
      if (lastActiveThinking) {
        lastActiveThinking.setupThinkingContainer(content2);
        return lastActiveThinking;
      } else {
        const part = templateData.instantiationService.createInstance(ChatThinkingContentPart, content2, context2, this.chatContentMarkdownRenderer, streamingCompleted);
        return part;
      }
    }
  }
  disposeElement(node, index2, templateData, details) {
    templateData.alldeQuoteFlash?.cancel();
    this.traceLayout("disposeElement", `Disposing element, index=${index2}`);
    this._ocActiveTaskTemplates.delete(templateData);
    this.hideAllDeReplyTaskBar(templateData, false);
    templateData.elementDisposables.clear();
    const ownsElementMappings = this.templateDataByRequestId.get(node.element.id) === templateData;
    if (templateData.currentElement && !this.viewModel?.editing) {
      const mapped = this.templateDataByRequestId.get(templateData.currentElement.id);
      if (mapped === templateData) {
        this.templateDataByRequestId.delete(templateData.currentElement.id);
      }
    }
    if (ownsElementMappings) {
      const codeBlocks = this.codeBlocksByResponseId.get(node.element.id);
      if (codeBlocks) {
        for (const info of codeBlocks) {
          if (info?.uri) {
            this.codeBlocksByEditorUri.delete(info.uri);
          }
        }
        this.codeBlocksByResponseId.delete(node.element.id);
      }
    }
    this.fileTreesByResponseId.delete(node.element.id);
    this.focusedFileTreesByResponseId.delete(node.element.id);
    if (isRequestVM(node.element) && node.element.id === this.viewModel?.editing?.id && details?.onScroll) {
      this._onDidDispose.fire(templateData);
    }
    if (templateData.titleToolbar) {
      templateData.titleToolbar.context = void 0;
    }
    templateData.footerToolbar.context = void 0;
    templateData.checkpointToolbar.context = void 0;
    templateData.checkpointRestoreToolbar.context = void 0;
    templateData.responseTokenStatsHover.clear();
  }
  renderMcpServersInteractionRequired(content2, context2, templateData) {
    return this.instantiationService.createInstance(ChatMcpServersInteractionContentPart, content2, context2);
  }
  renderDisabledClaudeHooks(content2, context2) {
    return this.instantiationService.createInstance(ChatDisabledClaudeHooksContentPart, context2);
  }
  disposeTemplate(templateData) {
    this.clearRenderedParts(templateData);
    templateData.templateDisposables.dispose();
  }
  hoverVisible(requestHover) {
    requestHover.style.opacity = "1";
  }
  hoverHidden(requestHover) {
    requestHover.style.opacity = "0";
  }
};

ChatListItemRenderer = __decorateClass([
  __decorateParam(5, IInstantiationService),
  __decorateParam(6, IConfigurationService),
  __decorateParam(7, ILogService),
  __decorateParam(8, IContextKeyService),
  __decorateParam(9, IThemeService),
  __decorateParam(10, ICommandService),
  __decorateParam(11, IHoverService),
  __decorateParam(12, IChatWidgetService),
  __decorateParam(13, IChatEntitlementService),
  __decorateParam(14, IChatService),
  __decorateParam(15, IChatBranchService),
  __decorateParam(16, IAccessibilitySignalService),
  __decorateParam(17, IAccessibilityService),
  __decorateParam(18, IWorkbenchEnvironmentService),
  __decorateParam(19, ITelemetryService)
], ChatListItemRenderer);

var ChatListDelegate = class extends CachedListVirtualDelegate {
  constructor(defaultElementHeight) {
    super();
    this.defaultElementHeight = defaultElementHeight;
  }
  estimateHeight(element) {
    return element.currentRenderedHeight ?? this.defaultElementHeight;
  }
  getTemplateId(element) {
    return ChatListItemRenderer.ID;
  }
  hasDynamicHeight(element) {
    return true;
  }
  getMeasuredHeight(element) {
    return this.getCachedHeight(element);
  }
};

function isParentSubagentTool(invocation) {
  return invocation.toolSpecificData?.kind === "subagent" && !invocation.subAgentInvocationId;
}

function getSubagentId(invocation) {
  if (isParentSubagentTool(invocation)) {
    return invocation.toolCallId;
  }
  return invocation.subAgentInvocationId;
}

function isSubagentToolInvocation(invocation) {
  return !!getSubagentId(invocation);
}

function getWorkingProgressRelevantParts(parts) {
  return parts.filter((part) => {
    if (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") {
      return !isSubagentToolInvocation(part);
    }
    if (part.kind === "hook") {
      return !part.subAgentInvocationId;
    }
    return part.kind !== "markdownContent" || !extractSubAgentInvocationIdFromText(part.content.value);
  });
}

function endsWithActiveSubagentContent(parts) {
  const lastPart = findLastMeaningfulPart(parts.filter((part) => !isNestedSubagentContent(part)));
  if (!lastPart || lastPart.kind !== "toolInvocation" && lastPart.kind !== "toolInvocationSerialized") {
    return false;
  }
  if (!isParentSubagentTool(lastPart)) {
    return false;
  }
  return lastPart.toolSpecificData?.kind === "subagent" && (lastPart.toolSpecificData.isActive ?? !IChatToolInvocation.isComplete(lastPart));
}

function isNestedSubagentContent(part) {
  if (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized") {
    return !!part.subAgentInvocationId;
  }
  if (part.kind === "hook") {
    return !!part.subAgentInvocationId;
  }
  return part.kind === "markdownContent" && !!extractSubAgentInvocationIdFromText(part.content.value);
}

function endsWithCompletedQuestionInteraction(parts) {
  const lastPart = findLastMeaningfulPart(parts);
  if (!lastPart) {
    return false;
  }
  if (lastPart.kind === "questionCarousel") {
    return !!lastPart.isUsed;
  }
  return (lastPart.kind === "toolInvocation" || lastPart.kind === "toolInvocationSerialized") && isAskQuestionsToolInvocation(lastPart) && IChatToolInvocation.isComplete(lastPart);
}

function isWaitingForMcpServers(parts) {
  return parts.some((part) => part.kind === "mcpServersStartingSlow" && part.servers.get().length > 0);
}

function findLastMeaningfulPart(parts) {
  for (let i2 = parts.length - 1; i2 >= 0; i2--) {
    const part = parts[i2];
    if (part.kind !== "markdownContent" || part.content.value.trim().length > 0) {
      return part;
    }
  }
  return void 0;
}

var ocToolBatchGroupOpenState = /* @__PURE__ */ new Map();
// 终端卡多一层进度容器；只合并无可见进度、预览和确认控件的卡片。
function ocBatchActivity(node) {
  if (!node.classList?.contains("allde-chat-card-tool") || node.querySelector(".oc-collab-member-step, .oc-activity-inline-visual, .oc-progress-inline-host.has-progress, .chat-confirmation-widget")) return null;
  return node.querySelector(":scope > details.allde-chat-activity, :scope > .allde-chat-activity-wrap > details.allde-chat-activity");
}
var ocRunningTasksOpenState = /* @__PURE__ */ new Map();
function ocIsRunningTaskNode(node) {
  if (!isHTMLElement(node)) return false;
  if (node.matches(".oc-collab-member-step") || node.querySelector(":scope > .oc-collab-member-step")) return false;
  if (node.querySelector(".chat-confirmation-widget, .chat-question-carousel-container, .oc-qa-receipt, .oc-activity-inline-visual")) return false;
  if (node.matches("details.allde-chat-activity.state-running")) return true;
  return !!node.querySelector(":scope > details.allde-chat-activity.state-running, :scope > .allde-chat-activity-wrap > details.allde-chat-activity.state-running");
}
function ocEnsureRunningTasksStyle(doc) {
  if (!doc || doc.getElementById("oc-running-tasks-group-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-running-tasks-group-style";
  st.textContent = [
    "details.oc-running-tasks-group { margin: 2px 0; }",
    "details.oc-running-tasks-group > summary.oc-running-tasks-summary { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 6px; margin-left: -6px; border-radius: 5px; font-size: 12.5px; color: var(--vscode-descriptionForeground); cursor: pointer; list-style: none; user-select: none; transition: background 100ms ease, color 100ms ease; }",
    "details.oc-running-tasks-group > summary.oc-running-tasks-summary::-webkit-details-marker { display: none; }",
    "details.oc-running-tasks-group > summary.oc-running-tasks-summary:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    "details.oc-running-tasks-group > summary .oc-rt-spin { font-size: 12px !important; opacity: 0.85; }",
    "details.oc-running-tasks-group > summary .oc-rt-chev { font-size: 11px !important; opacity: 0.6; transition: transform 120ms ease, opacity 120ms ease; }",
    "details.oc-running-tasks-group > summary:hover .oc-rt-chev { opacity: 1; }",
    "details.oc-running-tasks-group[open] > summary .oc-rt-chev { transform: rotate(90deg); opacity: 0.9; }",
    "details.oc-running-tasks-group > .oc-running-tasks-items { padding-left: 12px; margin-top: 2px; border-left: 1px solid rgba(128,128,128,0.22); display: flex; flex-direction: column; gap: 2px; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
}
function ocEnsureToolBatchStyle(doc) {
  if (!doc || doc.getElementById("oc-tool-batch-group-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-tool-batch-group-style";
  st.textContent = [
    "details.oc-tool-batch-group { margin: 2px 0; }",
    "details.oc-tool-batch-group > summary.oc-tool-batch-summary { display: flex; align-items: center; gap: 6px; height: 24px; max-width: 100%; padding: 0 6px; border-radius: 5px; font-size: 12px; color: var(--vscode-descriptionForeground); cursor: pointer; list-style: none; user-select: none; overflow: hidden; transition: background 100ms ease, color 100ms ease; }",
    "details.oc-tool-batch-group > summary.oc-tool-batch-summary::-webkit-details-marker { display: none; }",
    "details.oc-tool-batch-group > summary.oc-tool-batch-summary:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    "details.oc-tool-batch-group > summary .oc-batch-chev { flex: none; font-size: 11px; transition: transform 120ms ease; }",
    "details.oc-tool-batch-group[open] > summary .oc-batch-chev { transform: rotate(90deg); }",
    "details.oc-tool-batch-group > summary .oc-batch-label { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    "details.oc-tool-batch-group > summary .oc-batch-count { flex: none; font-size: 11px; opacity: 0.68; white-space: nowrap; }",
    "details.oc-tool-batch-group > summary .oc-search-header-favicons { display: inline-flex; align-items: center; flex: none; }",
    "details.oc-tool-batch-group > summary .oc-search-header-favicon { width: 15px; height: 15px; border-radius: 50%; background: var(--vscode-editor-background, #18181b); border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.34)) 80%, transparent); display: inline-flex; align-items: center; justify-content: center; overflow: hidden; margin-left: -4px; flex: none; font-size: 9px; color: var(--vscode-descriptionForeground); }",
    "details.oc-tool-batch-group > summary .oc-search-header-favicon:first-child { margin-left: 0; }",
    "details.oc-tool-batch-group > summary .oc-search-header-favicon img { width: 11px; height: 11px; border-radius: 2px; object-fit: contain; display: block; }",
    "details.oc-tool-batch-group > summary .oc-batch-err { font-size: 10.5px; padding: 0 5px; border-radius: 4px; background: rgba(248,81,73,0.16); color: #f85149; font-weight: 500; }",
    "details.oc-tool-batch-group > .oc-tool-batch-items { padding-left: 14px; margin-top: 2px; border-left: 1px solid rgba(128,128,128,0.18); display: flex; flex-direction: column; gap: 2px; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
}
function ocUnwrapToolBatchGroups(container) {
  if (!container) return;
  for (const grp of Array.from(container.querySelectorAll(":scope > details.oc-tool-batch-group"))) {
    if (grp.dataset.ocBatchKey) ocToolBatchGroupOpenState.set(grp.dataset.ocBatchKey, grp.open);
    const itemsBox = grp.querySelector(":scope > .oc-tool-batch-items");
    if (itemsBox) {
      while (itemsBox.firstChild) container.insertBefore(itemsBox.firstChild, grp);
    }
    grp.remove();
  }
}
function ocGroupConsecutiveToolNodes(existingDisclosure, stateKey) {
  if (!existingDisclosure) return;
  const doc = existingDisclosure.ownerDocument;
  ocEnsureToolBatchStyle(doc);
  ocUnwrapToolBatchGroups(existingDisclosure);
  const children = Array.from(existingDisclosure.children).filter((el) => el.tagName !== "SUMMARY" && !el.matches(".allde-chat-native-tool:not(.has-confirmation)"));
  const classify = (el) => {
    const det = ocBatchActivity(el);
    // antigravity-parity-20261217: Never hide running, user-opened, or failed (state-error) cards inside a collapsed stage batch.
    if (!det || det.open || det.classList.contains("state-running") || det.classList.contains("state-error")) return "";
    if (det.classList.contains("kind-terminal")) return "terminal";
    if (det.classList.contains("kind-files") || det.classList.contains("kind-search") || det.classList.contains("kind-lsp") || det.classList.contains("kind-diagnostics")) return "explore";
    return "";
  };
  const exploreSummary = (batchNodes) => {
    let nFiles = 0, nSearch = 0, nLsp = 0, nDiag = 0;
    for (const n of batchNodes) {
      const d = ocBatchActivity(n);
      if (!d) continue;
      if (d.classList.contains("kind-search")) nSearch++;
      else if (d.classList.contains("kind-lsp")) nLsp++;
      else if (d.classList.contains("kind-diagnostics")) nDiag++;
      else nFiles++;
    }
    const count = batchNodes.length;
    const kinds = (nFiles > 0 ? 1 : 0) + (nSearch > 0 ? 1 : 0) + (nLsp > 0 ? 1 : 0) + (nDiag > 0 ? 1 : 0);
    if (kinds <= 1) {
      if (nSearch > 0) {
        const favHosts = [];
        const names = [];
        let nameChars = 0;
        let totalNames = 0;
        for (const n of batchNodes) {
          const d = ocBatchActivity(n);
          if (!d) continue;
          for (const fEl of d.querySelectorAll(".oc-search-header-favicon[title]")) {
            const h = String(fEl.getAttribute("title") || "").trim();
            if (h && !favHosts.includes(h) && favHosts.length < 4) favHosts.push(h);
          }
          const titleEl = d.querySelector(".allde-chat-activity-title");
          const raw = String(titleEl?.textContent || "").trim();
          const stripped = raw.replace(/^(?:搜索到|已抓取|正在搜索|正在抓取|搜索)\s*/, "").trim();
          if (stripped && !/^\d+\s*条网页结果$/.test(stripped) && stripped !== "联网搜索完成" && stripped !== "抓取网页完成") {
            const pieces = stripped.split("、").map((s) => s.replace(/…+$/, "").trim()).filter(Boolean);
            for (let p of pieces) {
              totalNames++;
              if (p.length > 12) p = `${p.slice(0, 12)}…`;
              if (names.includes(p)) continue;
              if (names.length === 0 || (names.length < 3 && nameChars + p.length <= 30)) {
                names.push(p);
                nameChars += p.length;
              }
            }
          }
        }
        const preview = names.length ? `${names.join("、")}${totalNames > names.length ? "…" : ""}` : "";
        return {
          icon: "codicon-search",
          text: preview ? `\u5DF2\u641C\u7D22 ${preview}` : `\u5DF2\u641C\u7D22 ${count} \u6B21`,
          countBadge: preview ? `${count} \u6B21` : "",
          favHosts
        };
      }
      if (nLsp > 0) return { icon: "codicon-symbol-class", text: `\u5DF2\u5206\u6790 ${count} \u6B21\u4EE3\u7801\u7B26\u53F7` };
      if (nDiag > 0) return { icon: "codicon-check", text: `\u5DF2\u68C0\u67E5 ${count} \u6B21\u8BCA\u65AD` };
      return { icon: "codicon-eye", text: `\u5DF2\u63A2\u7D22 ${count} \u4E2A\u6587\u4EF6` };
    }
    const parts = [];
    if (nFiles > 0) parts.push(`\u6587\u4EF6 ${nFiles}`);
    if (nSearch > 0) parts.push(`\u641C\u7D22 ${nSearch}`);
    if (nLsp > 0) parts.push(`\u4EE3\u7801\u5206\u6790 ${nLsp}`);
    if (nDiag > 0) parts.push(`\u8BCA\u65AD ${nDiag}`);
    return { icon: "codicon-eye", text: `\u5DF2\u63A2\u7D22 ${count} \u6B65\uFF08${parts.join(" \xB7 ")}\uFF09` };
  };
  let i = 0, grpSeq = 0;
  while (i < children.length) {
    const k = classify(children[i]);
    if (!k) { i++; continue; }
    let j = i + 1;
    while (j < children.length && classify(children[j]) === k) j++;
    const count = j - i;
    if (count >= 2) {
      const batchNodes = children.slice(i, j);
      const grpKey = `${stateKey}:batch:${k}:${grpSeq++}`;
      const det = doc.createElement("details");
      det.className = "oc-tool-batch-group";
      det.dataset.ocBatchKey = grpKey;
      det.open = ocToolBatchGroupOpenState.get(grpKey) === true;
      det.addEventListener("toggle", () => ocToolBatchGroupOpenState.set(grpKey, det.open));
      const sum = doc.createElement("summary");
      sum.className = "oc-tool-batch-summary";
      sum.addEventListener("click", (event) => {
        event.preventDefault(); event.stopPropagation(); det.open = !det.open;
        ocToolBatchGroupOpenState.set(grpKey, det.open);
        det.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
      });
      const chev = doc.createElement("span");
      chev.className = "oc-batch-chev codicon codicon-chevron-right";
      const meta = k === "terminal" ? { icon: "codicon-terminal", text: `\u5DF2\u8FD0\u884C ${count} \u6761\u547D\u4EE4` } : exploreSummary(batchNodes);
      sum.append(chev);
      if (meta.favHosts && meta.favHosts.length > 0) {
        const favStack = doc.createElement("span");
        favStack.className = "oc-search-header-favicons";
        for (const host of meta.favHosts) {
          const chip = doc.createElement("span");
          chip.className = "oc-search-header-favicon";
          chip.title = host;
          const img = doc.createElement("img");
          img.alt = "";
          img.referrerPolicy = "no-referrer";
          let triedBackup = false;
          img.onerror = () => {
            if (!triedBackup) {
              triedBackup = true;
              img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
              return;
            }
            img.remove();
            chip.classList.add("codicon", "codicon-globe");
          };
          img.src = `https://${host}/favicon.ico`;
          chip.appendChild(img);
          favStack.appendChild(chip);
        }
        sum.append(favStack);
      } else {
        const ico = doc.createElement("span");
        ico.className = "codicon " + meta.icon;
        sum.append(ico);
      }
      const lbl = doc.createElement("span");
      lbl.className = "oc-batch-label";
      lbl.textContent = meta.text;
      sum.append(lbl);
      if (meta.countBadge) {
        const cnt = doc.createElement("span");
        cnt.className = "oc-batch-count";
        cnt.textContent = meta.countBadge;
        sum.append(cnt);
      }
      const itemsWrap = doc.createElement("div");
      itemsWrap.className = "oc-tool-batch-items";
      existingDisclosure.insertBefore(det, batchNodes[0]);
      for (const n of batchNodes) itemsWrap.appendChild(n);
      det.append(sum, itemsWrap);
    }
    i = j;
  }
}

export { escapeMarkdownLinkLabel2, buildPlanReviewProgressContent, shouldScheduleInitialHeightChange, getFinalResponseStartIndex, isResponseOutcomeTool, getFinalResponseStartIndexAfterMovingResponseOutcomeTools, isFinalResponseRendered, moveResponseOutcomeToolsAfterFinalResponse, formatCompletedResponseDisclosureLabel, getVisibleCompletedResponseItemCount, formatResponseTokenStats, shouldCollapseCompletedResponsePart, getCompletedResponseCollapseEndIndex, reconcileChatItemHeight, renderChatResponseDetails, renderChatRequestTimestamp, shouldRenderInitialProgressiveContentImmediately, shouldStartNewCollapsedThinkingGroup, shouldCreateGroupedThinkingPart, shouldShowFileChangesSummaryForSettings, shouldShowPillsSummaryForSettings, shouldPinToolInvocationToThinking, toolInvocationHasMcpAppData, isGeneratedImageResultOwner, shouldHideChatUserIdentity, isAgentHostCopilotSessionType, upvoteAnimationSettingToEnum, isParentSubagentTool, getSubagentId, isSubagentToolInvocation, getWorkingProgressRelevantParts, endsWithActiveSubagentContent, isNestedSubagentContent, endsWithCompletedQuestionInteraction, isWaitingForMcpServers, findLastMeaningfulPart, $55, COPILOT_USERNAME, WORKING_CAUGHT_UP_DEBOUNCE_MS, DEFAULT_CHAT_ITEM_HORIZONTAL_PADDING, forceVerboseLayoutTracing, mostRecentResponseClassName, ChatListItemRenderer, ChatListDelegate };

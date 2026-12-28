// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chatService/chatServiceImpl.ts
import { observableValue } from "./module-0048.mjs";
import { quoteContextForSession, withReplySources } from './chat-quote-sources.mjs';
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { ILanguageModelToolsService, ToolAndToolSetEnablementMap } from "./module-0990.mjs";
import { Disposable, DisposableResourceMap, DisposableStore, MutableDisposable, toDisposable } from "./module-0012.mjs";
import { ResourceMap } from "./module-0008.mjs";
import { Emitter } from "./module-0017.mjs";
import { ChatModelStore } from "./module-2497.mjs";
import { LocalChatSessionUri, chatSessionResourceToId, getChatSessionType, isUntitledChatSession } from "./module-0961.mjs";
import { ChatModel, ChatRequestModel, logChangesToStateModel, normalizeSerializableChatData, toChatHistoryContent, updateRanges } from "./module-1193.mjs";
import { ChatPerfMark, clearChatMarks, markChat } from "./module-0973.mjs";
import { ChatRequestTelemetry, ChatServiceTelemetry } from "./module-2498.mjs";
import { ChatSessionStore } from "./module-2501.mjs";
import { derived } from "./module-0054.mjs";
import { Iterable } from "./module-0011.mjs";
import { BugIndicatingError, ErrorNoTelemetry } from "./module-0004.mjs";
import { ALLDE_SHARED_CHAT_SETTING, AllDeSharedChat } from "./module-2502.mjs";
import { isDefined } from "./module-0010.mjs";
import { revive } from "./module-0265.mjs";
import { MarkdownString, createMarkdownCommandLink } from "./module-0462.mjs";
import { URI } from "./module-0032.mjs";
import { generateUuid } from "./module-0190.mjs";
import { isEqual2 } from "./module-0034.mjs";
import { ChatSessionOperationLog } from "./module-2500.mjs";
import { DeferredPromise, raceCancellationError, raceTimeout } from "./module-0036.mjs";
import { findLast } from "./module-0006.mjs";
import { ChatMode } from "./module-1470.mjs";
import { IChatSessionsService, isAgentHostTarget, isTerminalCommandPrompt, localChatSessionType } from "./module-0960.mjs";
import { ChatRequestParser } from "./module-0991.mjs";
import { ChatRequestAgentPart, ChatRequestAgentSubcommandPart, ChatRequestSlashCommandPart, ChatRequestTextPart, chatAgentLeader, chatSubcommandLeader, getPromptText } from "./module-0987.mjs";
import { OffsetRange } from "./module-0144.mjs";
import { CancellationToken, CancellationTokenSource } from "./module-0025.mjs";
import { ChatMcpServersStarting, ChatPendingRequestChangeEventName, ChatStopCancellationNoopEventName } from "./module-0972.mjs";
import { autorun } from "./module-0052.mjs";
import { chatEditingSessionIsReady } from "./module-1081.mjs";
import { ChatRequestVariableSet, IChatRequestVariableEntry, isExplicitFileOrImageVariableEntry, isPromptTextVariableEntry } from "./module-0979.mjs";
import { isVirtualWorkspace } from "./module-0936.mjs";
import { AGENT_DEBUG_LOG_FILE_LOGGING_ENABLED_SETTING, COPILOT_SKILL_URI_SCHEME, TROUBLESHOOT_COMMAND_NAME, TROUBLESHOOT_SKILL_PATH } from "./module-0985.mjs";
import { localize } from "./module-0001.mjs";
import { mergeHooks } from "./module-1011.mjs";
import { AICustomizationManagementCommands, getCustomizationMigrationHintDismissedStorageKey } from "./module-0995.mjs";
import { ComputeAutomaticInstructions } from "./module-2505.mjs";
import { StopWatch } from "./module-0016.mjs";
import { Codicon } from "./module-0085.mjs";
import { Progress } from "./module-0446.mjs";
import { toErrorMessage } from "./module-0094.mjs";
import { equals4 } from "./module-0098.mjs";
import { IStorageService } from "./module-0512.mjs";
import { ILogService } from "./module-0095.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IExtensionService } from "./module-0887.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IWorkspaceContextService } from "./module-0509.mjs";
import { IChatSlashCommandService } from "./module-0988.mjs";
import { IChatAgentService } from "./module-0974.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IChatTransferService } from "./module-2504.mjs";
import { IMcpService } from "./module-1206.mjs";
import { IPromptsService } from "./module-0986.mjs";
import { IChatEntitlementService } from "./module-0953.mjs";
import { ILanguageModelsService } from "./module-0967.mjs";
import { IChatDebugService } from "./module-1456.mjs";
import { awaitStatsForSession } from "./module-1188.mjs";


// src/vs/workbench/contrib/chat/common/chatService/chatServiceImpl.ts
var serializedChatKey = "interactive.sessions";

var OC_WB_SOFT_ERROR_RE = /(?:批量打开\s*0\s*个|失败\s*[1-9]\d*\s*个|ERR_[A-Z0-9_]+|控制通道不可达|已关闭或不再共享|停止共享|^\s*Error:|"ok"\s*:\s*false)/i;
var OC_WB_REDACT_BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
var OC_WB_REDACT_DATA_URL = /data:[^;,\s]+;base64,[A-Za-z0-9+/=]+/gi;
var OC_WB_REDACT_ASSIGN = /(["']?(?:api[-_]?key|authorization|cookie|password|passwd|secret|access[-_]?token|refresh[-_]?token|private[-_]?key)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;

function ocWbRedact(value) {
  return String(value ?? "")
    .replace(OC_WB_REDACT_BEARER, "Bearer [redacted]")
    .replace(OC_WB_REDACT_DATA_URL, "[redacted data URL]")
    .replace(OC_WB_REDACT_ASSIGN, "$1[redacted]");
}

function ocWbClip(value, maxLen) {
  const s = ocWbRedact(value).replace(/\s+/g, " ").trim();
  if (!s) return "";
  return s.length > maxLen ? `${s.slice(0, Math.max(0, maxLen - 1))}…` : s;
}

function ocWbTextOf(val) {
  if (!val) return "";
  if (typeof val === "string") return val;
  if (typeof val.value === "string") return val.value;
  if (Array.isArray(val)) return val.map(ocWbTextOf).filter(Boolean).join("\n");
  return "";
}

function ocHasWorkbenchToolOrThinkingParts(parts) {
  if (!Array.isArray(parts) || !parts.length) return false;
  for (const p of parts) {
    if (!p || typeof p !== "object") continue;
    if (p.kind === "toolInvocation" || p.kind === "toolInvocationSerialized" || p.kind === "thinking" || p.toolId || p.toolName) {
      return true;
    }
  }
  return false;
}

// cancel-summary-20261229: VS Code's toChatHistoryContent() and ExtHost ChatResponsePart.toContent()
// strip toolInvocation / toolInvocationSerialized / thinking before history reaches extensions.
// For canceled or unfinished turns without alldeReplay, synthesize a compact, redacted summary
// directly from the raw response parts while they are still intact in the workbench model.
function ocBuildWorkbenchInterruptedSummary(parts, isCanceled, errorDetails) {
  if (!Array.isArray(parts) || !parts.length) return "";
  const counts = /* @__PURE__ */ new Map();
  const recentActions = [];
  const failedActions = [];
  const seenFailed = /* @__PURE__ */ new Set();
  const seenCardIds = /* @__PURE__ */ new Set();
  let lastThink = "";
  const textParts = [];
  for (const part of parts) {
    if (!part || typeof part !== "object") continue;
    if (part.kind === "thinking") {
      const tv = ocWbTextOf(part.value);
      if (tv.trim()) lastThink = tv.replace(/\s+/g, " ").trim();
      continue;
    }
    if (part.kind === "toolInvocation" || part.kind === "toolInvocationSerialized" || part.toolId || part.toolName) {
      const rawName = String(part.toolName || part.toolId || "").trim();
      if (!rawName) continue;
      const canonical = rawName.startsWith("allde_") ? rawName.slice(6) : rawName;
      const cid = typeof part.toolCallId === "string" ? part.toolCallId.replace(/^allde-card:/, "") : "";
      if (rawName.startsWith("allde_") && counts.has(canonical)) {
        const richIn = typeof part.resultDetails?.input === "string" ? ocWbClip(part.resultDetails.input, 110) : "";
        if (richIn && recentActions.length && !recentActions[recentActions.length - 1].includes("[ERROR]")) {
          recentActions[recentActions.length - 1] = `${canonical}: ${richIn}`;
        }
        continue;
      }
      if (cid && seenCardIds.has(cid)) continue;
      if (cid) seenCardIds.add(cid);
      counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
      const st = typeof part.state?.get === "function" ? part.state.get() : void 0;
      let rawIn = "";
      if (typeof part.resultDetails?.input === "string" && part.resultDetails.input.trim()) rawIn = part.resultDetails.input;
      else if (typeof part.toolSpecificData?.input === "string" && part.toolSpecificData.input.trim()) rawIn = part.toolSpecificData.input;
      else if (part.toolSpecificData?.input && typeof part.toolSpecificData.input === "object") {
        try { rawIn = JSON.stringify(part.toolSpecificData.input); } catch {}
      } else if (part.parameters && typeof part.parameters === "object") {
        try { rawIn = JSON.stringify(part.parameters); } catch {}
      } else {
        rawIn = ocWbTextOf(part.pastTenseMessage) || ocWbTextOf(part.invocationMessage);
      }
      let rawOut = "";
      if (typeof part.toolSpecificData?.output === "string") rawOut = part.toolSpecificData.output;
      else if (Array.isArray(part.toolSpecificData?.output)) rawOut = part.toolSpecificData.output.map((x) => x?.text || x?.value || "").filter(Boolean).join("\n");
      else if (typeof part.errorMessage === "string") rawOut = part.errorMessage;
      else if (Array.isArray(part.resultDetails?.output)) rawOut = part.resultDetails.output.map((x) => x?.value || x?.text || "").filter(Boolean).join("\n");
      else if (Array.isArray(st?.resultDetails?.output)) rawOut = st.resultDetails.output.map((x) => x?.value || x?.text || "").filter(Boolean).join("\n");
      const isCancelledTool = st?.type === 3 || part.isConfirmed?.type === 0 || part.isConfirmed?.type === 5;
      const isErr = part.toolSpecificData?.isError === true || part.isError === true || Boolean(part.errorMessage) || part.resultDetails?.isError === true || st?.resultDetails?.isError === true || OC_WB_SOFT_ERROR_RE.test(rawOut.slice(0, 400));
      const inClip = ocWbClip(rawIn, 110);
      const outClip = isErr ? ocWbClip(rawOut, 110) : "";
      const line = isErr
        ? `${canonical} [ERROR]: ${inClip || "(no input)"}${outClip ? ` => ${outClip}` : ""}`
        : isCancelledTool
          ? `${canonical} [cancelled]: ${inClip || "(no input)"}`
          : inClip ? `${canonical}: ${inClip}` : canonical;
      recentActions.push(line);
      if (isErr) {
        const key = `${canonical}|${outClip || inClip}`;
        if (!seenFailed.has(key)) {
          seenFailed.add(key);
          failedActions.push(line);
        }
      }
      continue;
    }
    if (part.kind === "markdownContent" || (!part.kind && typeof part.value === "string")) {
      const t = ocWbTextOf(part.content ?? part.value);
      if (t.trim()) textParts.push(t.trim());
    }
  }
  const totalTools = [...counts.values()].reduce((a, b) => a + b, 0);
  const partialAnswer = textParts.join("\n").trim();
  const errMsg = ocWbClip(errorDetails?.message || "", 220);
  if (!totalTools && !partialAnswer && !lastThink && !errMsg) return "";
  const countLine = [...counts.entries()].map(([k, v]) => `${k}×${v}`).join(", ");
  const lines = [
    isCanceled
      ? "[Previous assistant turn was interrupted/stopped by the user before completing a final reply.]"
      : "[Previous assistant turn ended before completing a final reply.]"
  ];
  if (totalTools) lines.push(`Executed ${totalTools} tool call(s): ${countLine}.`);
  if (failedActions.length) {
    lines.push("Failed/errored tool call(s):");
    for (const act of failedActions.slice(-4)) lines.push(`- ${act}`);
  }
  if (recentActions.length) {
    lines.push("Most recent actions:");
    for (const act of recentActions.slice(-8)) lines.push(`- ${act}`);
  }
  if (errMsg) lines.push(`Stop error: ${errMsg}`);
  if (lastThink) {
    const snippet = lastThink.length > 260 ? `…${lastThink.slice(-260)}` : lastThink;
    lines.push(`Last reasoning state: ${ocWbRedact(snippet)}`);
  }
  if (partialAnswer) {
    const answerSnippet = partialAnswer.length > 1200
      ? `${partialAnswer.slice(0, 420)}\n…[middle omitted]…\n${partialAnswer.slice(-720)}`
      : partialAnswer;
    lines.push(`Partial visible reply (ended here when stopped):\n${ocWbRedact(answerSnippet)}`);
  }
  lines.push("Do NOT restart exploration from scratch or repeat already-written output. CRITICAL: Compare the user's next message against the actions and failures above—if the user is correcting, rejecting, or redirecting what you did, briefly acknowledge the mistake and STRICTLY follow their requested target/method (NEVER silently fall back to an approach they rejected; if their requested tool fails, STOP and report the exact error clearly). Only continue seamlessly if the user asks to continue.");
  const maxTotal = partialAnswer ? 3400 : 2180;
  const joined = lines.join("\n");
  if (joined.length <= maxTotal) return joined;
  const footer = lines[lines.length - 1];
  const headBudget = Math.max(200, maxTotal - footer.length - 2);
  return `${lines.slice(0, -1).join("\n").slice(0, headBudget)}\n${footer}`;
}

var customizationMigrationHintShownStateKey = "customizationMigrationHintShown";

function hasDraftInput(model) {
  const state = model.inputModel.state.get();
  if (!state) {
    return false;
  }
  if (state.inputText.trim().length > 0) {
    return true;
  }
  return state.attachments.length > 0;
}

var CancellableRequest = class {
  constructor(cancellationTokenSource, requestId, responseCompletePromise, sendOptions, toolsService) {
    this.cancellationTokenSource = cancellationTokenSource;
    this.requestId = requestId;
    this.responseCompletePromise = responseCompletePromise;
    this.sendOptions = sendOptions;
    this.toolsService = toolsService;
    this._yieldRequested = observableValue(this, false);
  }
  get yieldRequested() {
    return this._yieldRequested;
  }
  dispose() {
    if (this.requestId) {
      this.toolsService.cancelToolCallsForRequest(this.requestId);
    }
    this.cancellationTokenSource.dispose();
  }
  cancel() {
    if (this.requestId) {
      this.toolsService.cancelToolCallsForRequest(this.requestId);
    }
    this.cancellationTokenSource.cancel();
  }
  setYieldRequested() {
    this._yieldRequested.set(true, void 0);
  }
  resetYieldRequested() {
    this._yieldRequested.set(false, void 0);
  }
};

CancellableRequest = __decorateClass([
  __decorateParam(4, ILanguageModelToolsService)
], CancellableRequest);

var EMPTY_REFERENCES = Object.freeze([]);

var EMPTY_TOOL_ENABLEMENT_MAP = ToolAndToolSetEnablementMap.fromEntries([]);

function backfillRestoredPickerState(stateToApply, savedState, defaultAgentModeId) {
  if (!stateToApply || !savedState) {
    return stateToApply;
  }
  const mode = stateToApply.mode.id === defaultAgentModeId && savedState.mode.id !== defaultAgentModeId ? savedState.mode : stateToApply.mode;
  if (mode === stateToApply.mode) {
    return stateToApply;
  }
  return { ...stateToApply, mode };
}

function backfillTransferredModel(transferredState, historyModel) {
  if (!transferredState || transferredState.selectedModel || !historyModel) {
    return transferredState;
  }
  return { ...transferredState, selectedModel: historyModel };
}

var ChatService = class extends Disposable {
  constructor(storageService, logService, telemetryService, extensionService, instantiationService, workspaceContextService, chatSlashCommandService, chatAgentService, configurationService, chatTransferService, chatSessionService, mcpService, promptsService, chatEntitlementService, languageModelsService, chatDebugService) {
    super();
    this.storageService = storageService;
    this.logService = logService;
    this.telemetryService = telemetryService;
    this.extensionService = extensionService;
    this.instantiationService = instantiationService;
    this.workspaceContextService = workspaceContextService;
    this.chatSlashCommandService = chatSlashCommandService;
    this.chatAgentService = chatAgentService;
    this.configurationService = configurationService;
    this.chatTransferService = chatTransferService;
    this.chatSessionService = chatSessionService;
    this.mcpService = mcpService;
    this.promptsService = promptsService;
    this.chatEntitlementService = chatEntitlementService;
    this.languageModelsService = languageModelsService;
    this.chatDebugService = chatDebugService;
    this._pendingRequests = this._register(new DisposableResourceMap());
    this._queuedRequestDeferreds = /* @__PURE__ */ new Map();
    /** Pending requests that are synthetic streamed-turn trackers (not real in-flight requests). */
    this._syntheticPendingRequests = /* @__PURE__ */ new WeakSet();
    /**
     * In-flight untitled→real materializations, keyed by the original untitled
     * chat session resource. A first send to an untitled contributed session
     * stores the promise that resolves to the newly minted real resource (or
     * `undefined` on failure). A concurrent second send for the same untitled
     * resource awaits this instead of materializing a second real session.
     *
     * The committed (settled) untitled→real mapping is owned by
     * {@link IChatSessionsService} (published via `setMaterializedSessionResource`
     * and read via `getMaterializedSessionResource`); this map only tracks the
     * transient in-flight serialization.
     */
    this._inFlightUntitledMaterializations = new ResourceMap();
    this._saveModelsEnabled = true;
    this._onDidSubmitRequest = this._register(new Emitter());
    this.onDidSubmitRequest = this._onDidSubmitRequest.event;
    this._onDidPerformUserAction = this._register(new Emitter());
    this.onDidPerformUserAction = this._onDidPerformUserAction.event;
    this._onDidReceiveQuestionCarouselAnswer = this._register(new Emitter());
    this.onDidReceiveQuestionCarouselAnswer = this._onDidReceiveQuestionCarouselAnswer.event;
    this._onDidDisposeSession = this._register(new Emitter());
    this.onDidDisposeSession = this._onDidDisposeSession.event;
    this._onDidChangeSharedHistory = this._register(new Emitter());
    this.onDidChangeSharedHistory = this._onDidChangeSharedHistory.event;
    this._sessionFollowupCancelTokens = this._register(new DisposableResourceMap());
    this._sessionModels = this._register(instantiationService.createInstance(ChatModelStore, {
      createModel: (props) => this._startSession(props),
      willDisposeModel: async (model) => {
        const localSessionId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
        if (localSessionId && this.shouldStoreSession(model)) {
          if (model.getRequests().length === 0 && !model.customTitle) {
            logChangesToStateModel(model.inputModel, `disposing session ${model.sessionResource} (${localSessionId}) without title, deleting from storage`, void 0, void 0, this.logService);
            if (await this._chatSessionStore.ocHasStoredRequests?.(localSessionId)) {
              this.logService.warn(`[AllDe] skip deleting chat session ${localSessionId}: model is empty but stored session has requests`);
            } else {
              await this._chatSessionStore.deleteSession(localSessionId);
            }
          } else if (this._saveModelsEnabled && this.shouldWriteLocalModel(model)) {
            logChangesToStateModel(model.inputModel, `disposing session ${model.sessionResource} (${localSessionId}) with title, storing to storage`, void 0, void 0, this.logService);
            await this._chatSessionStore.storeSessions([model]);
          }
        } else if (!localSessionId && this.shouldStoreExternalSession(model) && (model.getRequests().length > 0 || hasDraftInput(model))) {
          logChangesToStateModel(model.inputModel, `disposing external session ${model.sessionResource} with requests or draft input, storing metadata to storage`, void 0, void 0, this.logService);
          await this._chatSessionStore.storeSessionsMetadataOnly([model]);
        }
      }
    }));
    this._register(this._sessionModels.onDidDisposeModel((model) => {
      this._ocDirtyLocal?.delete(model);
      this._ocDirtyExternal?.delete(model);
      clearChatMarks(model.sessionResource);
      this.chatDebugService.endSession(model.sessionResource);
      this._sessionFollowupCancelTokens.get(model.sessionResource)?.cancel();
      this._sessionFollowupCancelTokens.deleteAndDispose(model.sessionResource);
      this.chatSessionService.clearMaterializedSessionResource(model.sessionResource);
      this._onDidDisposeSession.fire({ sessionResources: [model.sessionResource], reason: "cleared" });
    }));
    this._chatServiceTelemetry = this.instantiationService.createInstance(ChatServiceTelemetry);
    globalThis.__ocIsLocalSessionOpen = (sessionId) => {
      try {
        return Boolean(sessionId && this._sessionModels.get(LocalChatSessionUri.forSession(sessionId)));
      } catch {
        return false;
      }
    };
    this._chatSessionStore = this._register(this.instantiationService.createInstance(ChatSessionStore));
    if (this._chatSessionStore.onDidChangeSharedIndex) {
      this._register(this._chatSessionStore.onDidChangeSharedIndex((evt) => {
        this.ocHandleExternalSharedIndexChange(evt);
      }));
    }
    this._chatSessionStore.migrateDataIfNeeded(() => this.migrateData());
    const transferredData = this._chatSessionStore.getTransferredSessionData();
    if (transferredData) {
      this.trace("constructor", `Transferred session ${transferredData}`);
      this._transferredSessionResource = transferredData;
    }
    this._register(storageService.onWillSaveState(() => this.saveState()));
    // 临时会话仍可凭资源访问，但不参与公共列表、共享同步或自动保存的模型枚举。
    this.chatModels = derived(this, (reader) => [...this._sessionModels.observable.read(reader).values()].filter((m) => !m._ocTemporaryState));
    this.requestInProgressObs = derived((reader) => {
      const models = this._sessionModels.observable.read(reader).values();
      return Iterable.some(models, (model) => model.requestInProgress.read(reader));
    });
    this.sharedChatSync();
    this.ocSetupAutoPersist();
  }
  get transferredSessionResource() {
    return this._transferredSessionResource;
  }
  get onDidCreateModel() {
    return this._sessionModels.onDidCreateModel;
  }
  /**
   * For test use only
   */
  setSaveModelsEnabled(enabled) {
    this._saveModelsEnabled = enabled;
  }
  /**
   * For test use only
   */
  waitForModelDisposals() {
    return this._sessionModels.waitForModelDisposals();
  }
  registerCustomizationMigrationHintProvider(provider) {
    if (this._customizationMigrationHintProvider) {
      throw new BugIndicatingError("A customization migration hint provider is already registered");
    }
    this._customizationMigrationHintProvider = provider;
    return toDisposable(() => {
      if (this._customizationMigrationHintProvider === provider) {
        this._customizationMigrationHintProvider = void 0;
      }
    });
  }
  get isEmptyWindow() {
    const workspace = this.workspaceContextService.getWorkspace();
    return !workspace.configuration && workspace.folders.length === 0;
  }
  sharedChatSync() {
    if (!this._allDeSharedChat && this.configurationService.getValue(ALLDE_SHARED_CHAT_SETTING) === true) {
      this._allDeSharedChat = this._register(this.instantiationService.createInstance(AllDeSharedChat, this.chatModels, this._chatSessionStore));
    }
    return this._allDeSharedChat;
  }
  get editingSessions() {
    return [...this._sessionModels.values()].map((v2) => v2.editingSession).filter(isDefined);
  }
  getPendingRequestSessionTypes() {
    const sessionTypes = new Set(Array.from(this._inFlightUntitledMaterializations.keys(), getChatSessionType));
    for (const model of this._sessionModels.values()) {
      if (model.requestInProgress.get() && !model._ocRemoteStreaming) {
        sessionTypes.add(getChatSessionType(model.sessionResource));
      }
    }
    return Array.from(sessionTypes);
  }
  isEnabled(location2) {
    return this.chatAgentService.getContributedDefaultAgent(location2) !== void 0;
  }
  migrateData() {
    const sessionData = this.storageService.get(serializedChatKey, this.isEmptyWindow ? -1 /* APPLICATION */ : 1 /* WORKSPACE */, "");
    if (sessionData) {
      const persistedSessions = this.deserializeChats(sessionData);
      const countsForLog = Object.keys(persistedSessions).length;
      if (countsForLog > 0) {
        this.info("migrateData", `Restored ${countsForLog} persisted sessions`);
      }
      return persistedSessions;
    }
    return;
  }
  ocSetupAutoPersist() {
    this._ocDirtyLocal = /* @__PURE__ */ new Set();
    this._ocDirtyExternal = /* @__PURE__ */ new Set();
    this._ocUrgentSaveTimer = null;
    this._ocStreamSaveTimer = null;
    this._ocNeedStorageFlush = false;
    this._ocLastStorageFlushAt = 0;
    this._ocPersistingPromise = null;
    const tracked = /* @__PURE__ */ new Map();
    this._chatSessionStore.ocBeforeShutdownFlush = () => this.ocFlushAutoPersist(true);
    const markDirty = (model, urgent) => {
      if (!this._saveModelsEnabled || model.isDeleted || model._isDisposed || model._store?.isDisposed || model._ocSuppressSyncPublish || model._ocRemoteStreaming) return;
      model._ocLocallyTouched = true;
      if (this.shouldStoreSession(model)) {
        if (model.getRequests().length === 0 && !model.customTitle) return;
        this._ocDirtyLocal.add(model);
      } else if (this.shouldStoreExternalSession(model)) {
        if (model.getRequests().length === 0) return;
        this._ocDirtyExternal.add(model);
      } else {
        return;
      }
      if (urgent) {
        this._ocNeedStorageFlush = true;
        if (this._ocUrgentSaveTimer === null) {
          this._ocUrgentSaveTimer = setTimeout(() => {
            this._ocUrgentSaveTimer = null;
            void this.ocFlushAutoPersist(false);
          }, 250);
        }
      } else if (this._ocUrgentSaveTimer === null && this._ocStreamSaveTimer === null) {
        this._ocStreamSaveTimer = setTimeout(() => {
          this._ocStreamSaveTimer = null;
          void this.ocFlushAutoPersist(false);
        }, 2500);
      }
    };
    const attachResponses = (entry) => {
      for (const req of entry.model.getRequests()) {
        const resp = req.response;
        if (!resp || entry.respIds.has(resp.id)) continue;
        entry.respIds.add(resp.id);
        let wasDone = Boolean(resp.isComplete || resp.isCanceled);
        entry.store.add(resp.onDidChange(() => {
          if (entry.model._ocSuppressSyncPublish || entry.model._ocRemoteStreaming) return;
          const nowDone = Boolean(resp.isComplete || resp.isCanceled);
          const finishedNow = nowDone && !wasDone;
          wasDone = nowDone;
          markDirty(entry.model, finishedNow);
        }));
      }
    };
    this._register(autorun((reader) => {
      const live = [...this.chatModels.read(reader)];
      const liveKeys = new Set(live.map((m) => m.sessionResource.toString()));
      for (const [k, entry] of tracked) {
        if (!liveKeys.has(k)) {
          this._ocDirtyLocal?.delete(entry.model);
          this._ocDirtyExternal?.delete(entry.model);
          entry.store.dispose();
          tracked.delete(k);
        }
      }
      for (const model of live) {
        if (model.isReadOnly.get()) continue;
        const k = model.sessionResource.toString();
        if (tracked.has(k)) continue;
        const entry = { model, store: new DisposableStore(), respIds: /* @__PURE__ */ new Set() };
        tracked.set(k, entry);
        attachResponses(entry);
        entry.store.add(model.onDidChange(() => {
          if (model._ocSuppressSyncPublish || model._ocRemoteStreaming) return;
          attachResponses(entry);
          markDirty(model, true);
        }));
        if (!model._ocRestoredFromDisk && !model._ocSyncedFromExternal && (model.getRequests().length > 0 || model.customTitle)) {
          markDirty(model, true);
        }
      }
    }));
    const onHideOrUnload = () => {
      this.saveState();
      try { void this.storageService.flush(); } catch {}
    };
    if (typeof globalThis.addEventListener === "function") {
      const onVis = () => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") onHideOrUnload();
      };
      globalThis.addEventListener("visibilitychange", onVis);
      globalThis.addEventListener("pagehide", onHideOrUnload);
      globalThis.addEventListener("beforeunload", onHideOrUnload);
      this._register(toDisposable(() => {
        globalThis.removeEventListener("visibilitychange", onVis);
        globalThis.removeEventListener("pagehide", onHideOrUnload);
        globalThis.removeEventListener("beforeunload", onHideOrUnload);
      }));
    }
    this._register(toDisposable(() => {
      if (this._ocUrgentSaveTimer !== null) clearTimeout(this._ocUrgentSaveTimer);
      if (this._ocStreamSaveTimer !== null) clearTimeout(this._ocStreamSaveTimer);
      for (const entry of tracked.values()) entry.store.dispose();
      tracked.clear();
    }));
  }
  async ocFlushAutoPersist(forceAll = false) {
    if (!this._saveModelsEnabled) return;
    if (this._ocUrgentSaveTimer !== null) {
      clearTimeout(this._ocUrgentSaveTimer);
      this._ocUrgentSaveTimer = null;
    }
    if (forceAll && this._ocStreamSaveTimer !== null) {
      clearTimeout(this._ocStreamSaveTimer);
      this._ocStreamSaveTimer = null;
    }
    const localBatch = Array.from(forceAll ? this._sessionModels.values() : this._ocDirtyLocal)
      .filter((s) => this._sessionModels.get(s.sessionResource) === s && !s._isDisposed && !s._store?.isDisposed && this.shouldWriteLocalModel(s) && (s.getRequests().length > 0 || s.customTitle));
    const extBatch = forceAll
      ? Array.from(this._sessionModels.values()).filter((s) => !s._isDisposed && !s._store?.isDisposed && this.shouldStoreExternalSession(s) && s.getRequests().length > 0)
      : Array.from(this._ocDirtyExternal).filter((s) => this._sessionModels.get(s.sessionResource) === s && !s.isDeleted && !s._isDisposed && !s._store?.isDisposed && this.shouldStoreExternalSession(s) && s.getRequests().length > 0);
    this._ocDirtyLocal.clear();
    this._ocDirtyExternal.clear();
    const shouldFlushDb = forceAll || this._ocNeedStorageFlush || (Date.now() - this._ocLastStorageFlushAt > 8e3);
    this._ocNeedStorageFlush = false;
    if (localBatch.length === 0 && extBatch.length === 0) return;
    try {
      this._chatSessionStore.updateAndFlushIndexSync(localBatch, extBatch);
      const tasks = [];
      if (localBatch.length > 0) tasks.push(this._chatSessionStore.storeSessions(localBatch));
      if (extBatch.length > 0) tasks.push(this._chatSessionStore.storeSessionsMetadataOnly(extBatch));
      await Promise.all(tasks);
      if (shouldFlushDb) {
        this._ocLastStorageFlushAt = Date.now();
        await this.storageService.flush();
      }
    } catch (err) {
      this.logService.error("ChatService#ocFlushAutoPersist failed", err);
    }
  }
  ocHandleExternalSharedIndexChange(evt) {
    try {
      const deletedIds = evt?.deletedIds || [];
      const updatedIds = evt?.updatedIds || [];
      for (const delId of deletedIds) {
        const res = LocalChatSessionUri.forSession(delId);
        const openModel = this._sessionModels.get(res);
        if (openModel && !openModel._ocLocalGenerating) {
          this._onDidDisposeSession.fire({ sessionResources: [res], reason: "cleared" });
        }
      }
      for (const updId of updatedIds) {
        const res = LocalChatSessionUri.forSession(updId);
        const openModel = this._sessionModels.get(res);
        if (openModel && !openModel._ocLocalGenerating && !this._pendingRequests.has(res)) {
          const ownedLocally = Boolean(
            this._chatSessionStore._ocLocalGeneratingIds?.has?.(updId) ||
            globalThis.__ocLocalOwnedSessionIds?.has?.(updId)
          );
          const canApplyExternal = (payload, remoteFlag) => {
            const incomingLastId = payload?.requests?.at?.(-1)?.requestId;
            const localLast = openModel.lastRequest;
            const localDoneSameReq = Boolean(incomingLastId && localLast?.id === incomingLastId && localLast.response?.isComplete);
            const streamMode = Boolean(remoteFlag && !ownedLocally && !localDoneSameReq);
            if (localDoneSameReq && !streamMode && (payload?.requests?.length || 0) <= openModel.getRequests().length) {
              if (openModel._ocRemoteStreaming) openModel._ocRemoteStreaming = false;
              return;
            }
            openModel.ocApplyExternalSnapshot?.(payload, streamMode);
          };
          const snap = this._chatSessionStore.ocGetLatestExternalSnapshot?.(updId);
          if (snap?.data) {
            canApplyExternal(snap.data, snap.isRemoteStreaming);
          } else if (snap?.hubResource && typeof this._chatSessionStore.ocLoadExternalSnapshotData === "function") {
            void this._chatSessionStore.ocLoadExternalSnapshotData(updId).then((loaded) => {
              if (loaded?.data && this._sessionModels.get(res) === openModel && !openModel._ocLocalGenerating && !this._pendingRequests.has(res)) {
                canApplyExternal(loaded.data, loaded.isRemoteStreaming);
              }
            }).catch(() => {});
          } else {
            void this._chatSessionStore.readSession(updId).then((diskRes) => {
              const raw = diskRes?.value || diskRes;
              if (raw && this._sessionModels.get(res) === openModel && !openModel._ocLocalGenerating && !this._pendingRequests.has(res) && !this._chatSessionStore.ocGetLatestExternalSnapshot?.(updId)) {
                openModel.ocApplyExternalSnapshot?.(typeof raw.toJSON === "function" ? raw.toJSON() : raw, false);
              }
            }).catch(() => {});
          }
        }
      }
      // Streaming frames still update open transcripts, without rebuilding the history list.
      if (evt?.indexChanged !== false || deletedIds.length || evt?.hiddenIds?.length) this._onDidChangeSharedHistory.fire();
    } catch {}
  }
  saveState() {
    if (!this._saveModelsEnabled) {
      return;
    }
    if (this._ocDirtyLocal) this._ocDirtyLocal.clear();
    if (this._ocDirtyExternal) this._ocDirtyExternal.clear();
    const liveLocalChats = Array.from(this._sessionModels.values()).filter((session) => this.shouldWriteLocalModel(session));
    const liveNonLocalChats = Array.from(this._sessionModels.values()).filter((session) => this.shouldStoreExternalSession(session));
    this._chatSessionStore.updateAndFlushIndexSync(liveLocalChats, liveNonLocalChats);
    this._chatSessionStore.storeSessions(liveLocalChats);
    this._chatSessionStore.storeSessionsMetadataOnly(liveNonLocalChats);
  }
  shouldWriteLocalModel(model) {
    if (!this.shouldStoreSession(model) || model._ocRemoteStreaming) return false;
    if (model._ocLocallyTouched) return true;
    if (model._ocSyncedFromExternal) return false;
    return !model._ocRestoredFromDisk || model.inputModel.state.get() !== model._ocInitialInputState;
  }
  /**
   * Only persist local sessions from chat that are not imported.
   */
  shouldStoreSession(session) {
    if (session._ocTemporaryState || session.isDeleted || session._isDisposed || session._store?.isDisposed) {
      return false;
    }
    if (!LocalChatSessionUri.parseLocalSessionId(session.sessionResource)) {
      return false;
    }
    return session.initialLocation === "panel" /* Chat */ && !session.isImported;
  }
  /**
   * Only persist external (provider-backed) sessions that belong to chat.
   * Transient surfaces such as inline chat and terminal chat create throwaway
   * sessions that must never show up in chat history.
   */
  shouldStoreExternalSession(session) {
    if (session.isDeleted || session._isDisposed || session._store?.isDisposed) {
      return false;
    }
    if (LocalChatSessionUri.parseLocalSessionId(session.sessionResource)) {
      return false;
    }
    return session.initialLocation === "panel" /* Chat */;
  }
  notifyUserAction(action) {
    this._chatServiceTelemetry.notifyUserAction(action);
    this._onDidPerformUserAction.fire(action);
    if (action.action.kind === "chatEditingSessionAction") {
      const model = this._sessionModels.get(action.sessionResource);
      if (model) {
        model.notifyEditingAction(action.action);
      }
    }
  }
  notifyQuestionCarouselAnswer(requestId, resolveId, answers) {
    this._onDidReceiveQuestionCarouselAnswer.fire({ requestId, resolveId, answers });
  }
  async setChatSessionTitle(sessionResource, title) {
    const model = this._sessionModels.get(sessionResource);
    if (model) {
      model.setCustomTitle(title);
    }
    const localSessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    if (localSessionId) {
      await this._chatSessionStore.setSessionTitle(localSessionId, title);
      this.saveState();
    }
  }
  trace(method, message) {
    if (message) {
      this.logService.trace(`ChatService#${method}: ${message}`);
    } else {
      this.logService.trace(`ChatService#${method}`);
    }
  }
  info(method, message) {
    if (message) {
      this.logService.info(`ChatService#${method}: ${message}`);
    } else {
      this.logService.info(`ChatService#${method}`);
    }
  }
  error(method, message) {
    this.logService.error(`ChatService#${method} ${message}`);
  }
  deserializeChats(sessionData) {
    try {
      const arrayOfSessions = revive(JSON.parse(sessionData));
      if (!Array.isArray(arrayOfSessions)) {
        throw new Error("Expected array");
      }
      const sessions = arrayOfSessions.reduce((acc, session) => {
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
        acc[session.sessionId] = normalizeSerializableChatData(session);
        return acc;
      }, {});
      return sessions;
    } catch (err) {
      this.error("deserializeChats", `Malformed session data: ${err}. [${sessionData.substring(0, 20)}${sessionData.length > 20 ? "..." : ""}]`);
      return {};
    }
  }
  /**
   * Returns an array of chat details for all persisted chat sessions that have at least one request.
   * Chat sessions that have already been loaded into the chat view are excluded from the result.
   * Imported chat sessions are also excluded from the result.
   * TODO this is only used by the old "show chats" command which can be removed when the pre-agents view
   * options are removed.
   */
  async getLocalSessionHistory() {
    const liveSessionItems = await this.getLiveSessionItems();
    const historySessionItems = await this.getHistorySessionItems();
    return [...liveSessionItems, ...historySessionItems];
  }
  /**
   * Returns an array of chat details for all local live chat sessions.
   */
  async getLiveSessionItems() {
    return await Promise.all(Array.from(this._sessionModels.values()).filter((session) => this.shouldBeInHistory(session)).map(chatModelToChatDetail));
  }
  /**
   * Returns an array of chat details for all local chat sessions in history (not currently loaded).
   */
  async getHistorySessionItems() {
    const index2 = await this._chatSessionStore.getIndex();
    return Object.values(index2).filter((entry) => !entry.isExternal).filter((entry) => !this._sessionModels.has(LocalChatSessionUri.forSession(entry.sessionId)) && entry.initialLocation === "panel" /* Chat */ && !entry.isEmpty).map((entry) => {
      const sessionResource = LocalChatSessionUri.forSession(entry.sessionId);
      const { workingDirectory: workingDirectoryStr, ...rest } = entry;
      return {
        ...rest,
        sessionResource,
        isActive: this._sessionModels.has(sessionResource),
        workingDirectory: workingDirectoryStr ? URI.parse(workingDirectoryStr) : void 0
      };
    });
  }
  async getMetadataForSession(sessionResource) {
    const index2 = await this._chatSessionStore.getIndex();
    const metadata = index2[sessionResource.toString()];
    if (metadata) {
      const { workingDirectory: workingDirectoryStr, ...rest } = metadata;
      return {
        ...rest,
        sessionResource,
        isActive: this._sessionModels.has(sessionResource),
        workingDirectory: workingDirectoryStr ? URI.parse(workingDirectoryStr) : void 0
      };
    }
    return void 0;
  }
  shouldBeInHistory(entry) {
    return this.shouldStoreSession(entry);
  }
  async removeHistoryEntry(sessionResource) {
    await this.sharedChatSync()?.remove(sessionResource);
    await this._chatSessionStore.deleteSession(this.toLocalSessionId(sessionResource));
    const model = this._sessionModels.get(sessionResource);
    if (model) {
      model.markDeleted();
    }
    this._onDidDisposeSession.fire({ sessionResources: [sessionResource], reason: "cleared" });
  }
  async clearAllHistoryEntries() {
    await this.sharedChatSync()?.removeWorkspaceHistory();
    await this._chatSessionStore.clearAllSessions();
  }
  startNewLocalSession(location2, options3) {
    this.trace("startNewLocalSession");
    const sessionResource = LocalChatSessionUri.forSession(generateUuid());
    return this._sessionModels.acquireOrCreate({
      initialData: void 0,
      location: location2,
      sessionResource,
      canUseTools: options3?.canUseTools ?? true,
      temporary: options3?.temporary === true,
      disableBackgroundKeepAlive: options3?.disableBackgroundKeepAlive,
      sessionTypeSelectionReason: options3?.sessionTypeSelectionReason
    }, options3?.debugOwner ?? "ChatService#startNewLocalSession");
  }
  _startSession(props) {
    const { initialData, location: location2, sessionResource, canUseTools, transferEditingSession, disableBackgroundKeepAlive, inputState, isReadOnly: isReadOnly2, sessionTypeSelectionReason } = props;
    const model = this.instantiationService.createInstance(ChatModel, initialData, { initialLocation: location2, canUseTools, resource: sessionResource, disableBackgroundKeepAlive, inputState, isReadOnly: isReadOnly2, sessionTypeSelectionReason });
    // 必须早于 ChatModelStore 注册；临时会话不创建可恢复的编辑快照。
    if (props.temporary) {
      model._ocTemporaryState = {};
    } else if (location2 === "panel" /* Chat */) {
      model.startEditingSession(true, transferEditingSession);
    }
    this.initializeSession(model);
    return model;
  }
  initializeSession(model) {
    this.trace("initializeSession", `Initialize session ${model.sessionResource}`);
    this.activateDefaultAgent(model.initialLocation).catch((e) => this.logService.error(e));
  }
  async activateDefaultAgent(location2) {
    await this.extensionService.whenInstalledExtensionsRegistered();
    const defaultAgentData = this.chatAgentService.getContributedDefaultAgent(location2) ?? this.chatAgentService.getContributedDefaultAgent("panel" /* Chat */);
    if (!defaultAgentData) {
      throw new ErrorNoTelemetry("No default agent contributed");
    }
    if (!defaultAgentData.isCore) {
      await this.extensionService.activateById(defaultAgentData.extensionId, {
        activationEvent: `onChatParticipant:${defaultAgentData.id}`,
        extensionId: defaultAgentData.extensionId,
        startup: false
      });
    }
    const defaultAgent = this.chatAgentService.getActivatedAgents().find((agent) => agent.id === defaultAgentData.id);
    if (!defaultAgent) {
      throw new ErrorNoTelemetry("No default agent registered");
    }
  }
  getSession(sessionResource) {
    return this._sessionModels.get(sessionResource);
  }
  acquireExistingSession(sessionResource, debugOwner) {
    return this._sessionModels.acquireExisting(sessionResource, debugOwner ?? "ChatService#acquireExistingSession");
  }
  getChatModelReferenceDebugInfo() {
    return this._sessionModels.getReferenceDebugSnapshot();
  }
  async acquireOrRestoreLocalSession(sessionResource, debugOwner) {
    this.trace("acquireOrRestoreSession", `${sessionResource}`);
    const existingRef = this.acquireExistingSession(sessionResource, debugOwner);
    if (existingRef) {
      return existingRef;
    }
    let sessionData;
    if (isEqual2(this.transferredSessionResource, sessionResource)) {
      this._transferredSessionResource = void 0;
      sessionData = await this._chatSessionStore.readTransferredSession(sessionResource);
    } else {
      const localSessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
      if (localSessionId) {
        sessionData = await this._chatSessionStore.readSession(localSessionId);
      }
    }
    if (!sessionData) {
      return void 0;
    }
    const sessionRef = this._sessionModels.acquireOrCreate({
      initialData: sessionData,
      location: sessionData.value.initialLocation ?? "panel" /* Chat */,
      sessionResource,
      canUseTools: true
    }, debugOwner ?? "ChatService#acquireOrRestoreLocalSession");
    const restoredLocalId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    if (restoredLocalId) {
      const restoredModel = sessionRef.object;
      const ownedLocally = Boolean(
        this._pendingRequests.has(sessionResource) ||
        restoredModel?._ocLocalGenerating ||
        this._chatSessionStore._ocLocalGeneratingIds?.has?.(restoredLocalId) ||
        globalThis.__ocLocalOwnedSessionIds?.has?.(restoredLocalId)
      );
      const liveSnap = !ownedLocally ? this._chatSessionStore.ocGetLatestExternalSnapshot?.(restoredLocalId) : void 0;
      if (liveSnap?.isRemoteStreaming) {
        const applyIfActiveRemote = (payload) => {
          if (!payload) return;
          const incLastId = payload?.requests?.at?.(-1)?.requestId;
          const curLast = restoredModel?.lastRequest;
          if (incLastId && curLast?.id === incLastId && curLast.response?.isComplete) return;
          restoredModel?.ocApplyExternalSnapshot?.(payload, true);
        };
        if (liveSnap.data) {
          applyIfActiveRemote(liveSnap.data);
        } else if (liveSnap.hubResource && typeof this._chatSessionStore.ocLoadExternalSnapshotData === "function") {
          const loaded = await this._chatSessionStore.ocLoadExternalSnapshotData(restoredLocalId).catch(() => void 0);
          if (loaded?.data && loaded.isRemoteStreaming) applyIfActiveRemote(loaded.data);
        }
      } else if (restoredModel && !this._pendingRequests.has(sessionResource) && !restoredModel._ocRemoteStreaming && restoredModel.requestInProgress.get()) {
        for (const req of restoredModel.getRequests()) {
          if (req.response && !req.response.isComplete) req.response.cancel();
        }
      }
    }
    return sessionRef;
  }
  // There are some cases where this returns a real string. What happens if it doesn't?
  // This had titles restored from the index, so just return titles from index instead, sync.
  getSessionTitle(sessionResource) {
    const sessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    if (!sessionId) {
      return void 0;
    }
    return this._sessionModels.get(sessionResource)?.title ?? this._chatSessionStore.getMetadataForSessionSync(sessionResource)?.title;
  }
  loadSessionFromData(data, debugOwner, sessionTypeSelectionReason, options3) {
    const sessionId = data.sessionId ?? generateUuid();
    const sessionResource = LocalChatSessionUri.forSession(sessionId);
    return this._sessionModels.acquireOrCreate({
      initialData: { value: data, serializer: new ChatSessionOperationLog() },
      location: data.initialLocation ?? "panel" /* Chat */,
      sessionResource,
      canUseTools: true,
      temporary: options3?.temporary === true,
      sessionTypeSelectionReason
    }, debugOwner ?? "ChatService#loadSessionFromData");
  }
  async acquireOrLoadSession(sessionResource, location2, token, debugOwner, sessionTypeSelectionReason) {
    if (LocalChatSessionUri.isLocalSession(sessionResource)) {
      return this.acquireOrRestoreLocalSession(sessionResource, debugOwner);
    } else {
      return this.loadRemoteSession(sessionResource, location2, token, debugOwner, sessionTypeSelectionReason);
    }
  }
  async loadRemoteSession(sessionResource, location2, token, debugOwner, sessionTypeSelectionReason) {
    this.trace("loadRemoteSession", `start ${sessionResource.toString()}`);
    {
      const existingRef = this.acquireExistingSession(sessionResource, debugOwner);
      if (existingRef) {
        this.trace("loadRemoteSession", `reused existing model for ${sessionResource.toString()}`);
        return existingRef;
      }
    }
    if (!await raceCancellationError(this.chatSessionService.canResolveChatSession(getChatSessionType(sessionResource)), token)) {
      return void 0;
    }
    const providedSession = await this.chatSessionService.getOrCreateChatSession(sessionResource, token);
    this.trace("loadRemoteSession", `session content resolved for ${sessionResource.toString()} with ${providedSession.history.length} history item(s)`);
    {
      const existingRef = this.acquireExistingSession(sessionResource, debugOwner);
      if (existingRef) {
        return existingRef;
      }
    }
    const chatSessionType = getChatSessionType(sessionResource);
    const modelId = findLast(providedSession.history.filter((m) => m.type === "request"), (req) => req.modelId)?.modelId;
    const agentUri = findLast(providedSession.history.filter((m) => m.type === "request"), (req) => req.modeInstructions?.uri)?.modeInstructions?.uri;
    const storedMetadata = this._chatSessionStore.getMetadataForSessionSync(sessionResource);
    const storedPermissionLevel = storedMetadata?.permissionLevel;
    const storedInputState = storedMetadata?.inputState;
    let initialData = void 0;
    let historySelectedModel = void 0;
    let historyDerivedModel = void 0;
    if (modelId || agentUri) {
      const mode = agentUri ? { kind: "agent" /* Agent */, id: agentUri.toString() } : { kind: "agent" /* Agent */, id: ChatMode.Agent.id };
      const modelMetadata = modelId ? this.languageModelsService.lookupLanguageModel(modelId) : void 0;
      const storedModelConfiguration = storedInputState?.selectedModel?.modelConfiguration ?? storedInputState?.modelConfiguration;
      const modelConfiguration = storedInputState?.selectedModel?.identifier === modelId ? storedModelConfiguration : void 0;
      const storedSelectedModel = storedInputState?.selectedModel;
      const selectedModel = modelId && modelMetadata ? { identifier: modelId, metadata: modelMetadata, modelConfiguration } : modelId && storedSelectedModel && storedSelectedModel.identifier === modelId ? { ...storedSelectedModel, modelConfiguration } : void 0;
      historySelectedModel = selectedModel?.identifier;
      historyDerivedModel = selectedModel;
      initialData = {
        serializer: new ChatSessionOperationLog(),
        value: {
          creationDate: Date.now(),
          initialLocation: void 0,
          customTitle: void 0,
          requests: [],
          responderUsername: "",
          sessionId: "",
          version: 3,
          inputState: {
            attachments: [],
            contrib: {},
            inputText: "",
            mode,
            selectedModel,
            selections: [],
            permissionLevel: storedPermissionLevel
          },
          pendingRequests: void 0,
          repoData: void 0
        }
      };
    }
    const restoredDraft = storedInputState ? { ...storedInputState, selectedModel: historyDerivedModel } : void 0;
    const transferredInputState = providedSession.transferredState?.inputState;
    const stateToApply = transferredInputState ? backfillTransferredModel(transferredInputState, historyDerivedModel) : restoredDraft;
    const inputState = backfillRestoredPickerState(stateToApply, storedInputState, ChatMode.Agent.id);
    const modelRef = this._sessionModels.acquireOrCreate({
      initialData,
      location: location2,
      sessionResource,
      canUseTools: false,
      transferEditingSession: providedSession.transferredState?.editingSession,
      inputState,
      isReadOnly: providedSession.isReadOnly,
      sessionTypeSelectionReason
    }, debugOwner ?? "ChatService#loadRemoteSession");
    if (modelId && !historySelectedModel) {
      modelRef.object.inputModel.setIntendedModel({ modelId, reason: "sessionRestore" /* SessionRestore */ });
    }
    logChangesToStateModel(modelRef.object.inputModel, `loadRemoteSession inputState source: session=${sessionResource.toString()}, chatSessionType=${chatSessionType}, historyModelId=${modelId}, agentUri=${agentUri?.toString()}, historySelectedModel=${historySelectedModel}, transferredSelectedModel=${providedSession.transferredState?.inputState?.selectedModel?.identifier}, storedSelectedModel=${storedInputState?.selectedModel?.identifier}, finalSelectedModel=${modelRef.object.inputModel.state.get()?.selectedModel?.identifier}, hasTransferredInputState=${!!providedSession.transferredState?.inputState}, hasStoredInputState=${!!storedInputState}, hasInitialData=${!!initialData}`, modelRef.object.inputModel.state.get(), void 0, this.logService);
    if (storedPermissionLevel && !initialData && !storedInputState) {
      modelRef.object.inputModel.setState({ permissionLevel: storedPermissionLevel });
    }
    if (providedSession.title) {
      modelRef.object.setCustomTitle(providedSession.title);
    }
    const model = modelRef.object;
    const disposables = new DisposableStore();
    disposables.add(modelRef.object.onDidDispose(() => {
      disposables.dispose();
      providedSession.dispose();
    }));
    const isAgentHostSession2 = isAgentHostTarget(chatSessionType);
    const requestParser = isAgentHostSession2 ? this.instantiationService.createInstance(ChatRequestParser) : void 0;
    const parseAgentHostHistoryPrompt = (text2, agent) => {
      if (requestParser) {
        try {
          const attachmentCapabilities = this.getAttachmentCapabilitiesForParser(chatSessionType, agent);
          const parsed = requestParser.parseChatRequestWithReferences(
            EMPTY_REFERENCES,
            EMPTY_TOOL_ENABLEMENT_MAP,
            text2,
            location2,
            { sessionType: chatSessionType, forcedAgent: agent, attachmentCapabilities }
          );
          if (parsed.parts.length > 0) {
            return parsed;
          }
        } catch (e) {
          this.logService.warn(`ChatService#loadRemoteSession: failed to re-parse historical prompt for ${chatSessionType}`, e);
        }
      }
      return {
        text: text2,
        parts: [new ChatRequestTextPart(
          new OffsetRange(0, text2.length),
          { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: text2.length + 1 },
          text2
        )]
      };
    };
    let lastRequest2;
    let lastResponseCompletedAt;
    const completeLastResponse = () => {
      if (Number.isFinite(lastResponseCompletedAt)) {
        lastRequest2?.response?.complete(lastResponseCompletedAt);
      } else {
        lastRequest2?.response?.completeWithoutTimestamp();
      }
      lastResponseCompletedAt = void 0;
    };
    for (const message of providedSession.history) {
      if (message.type === "request") {
        if (lastRequest2) {
          completeLastResponse();
        }
        const requestText = message.prompt;
        const agent = message.participant ? this.chatAgentService.getAgent(message.participant) : this.chatAgentService.getAgent(chatSessionType);
        const parsedRequest = parseAgentHostHistoryPrompt(requestText, agent);
        const modeInfo = message.modeInstructions ? {
          kind: "agent" /* Agent */,
          isBuiltin: message.modeInstructions.isBuiltin ?? false,
          modeInstructions: message.modeInstructions,
          telemetryModeId: "custom",
          applyCodeBlockSuggestionId: void 0
        } : void 0;
        lastRequest2 = model.addRequest(
          parsedRequest,
          message.variableData ?? { variables: [] },
          0,
          // attempt
          modeInfo,
          agent,
          void 0,
          // slashCommand
          void 0,
          // confirmation
          void 0,
          // locationData
          void 0,
          // attachments
          false,
          // Do not treat as requests completed, else edit pills won't show.
          message.modelId,
          void 0,
          message.id,
          message.isSystemInitiated,
          message.systemInitiatedLabel,
          void 0,
          // terminalExecutionId
          message.isTerminalRequest,
          message.timestamp ?? null,
          message.isHidden,
          message.origin
        );
      } else {
        if (lastRequest2) {
          for (const part of message.parts) {
            model.acceptResponseProgress(lastRequest2, part);
          }
          if (lastRequest2.response && (message.details || message.errorDetails)) {
            lastRequest2.response.setResult({
              ...message.details ? { details: message.details } : {},
              ...message.errorDetails ? { errorDetails: message.errorDetails } : {}
            });
          }
          if (lastRequest2.response && typeof message.elapsedMs === "number") {
            lastRequest2.response.setElapsedMs(message.elapsedMs);
          }
          lastResponseCompletedAt = message.completedAt;
        }
      }
    }
    this.trace("loadRemoteSession", `history applied to model for ${sessionResource.toString()}: ${model.getRequests().length} request(s)`);
    const hasProgressStreaming = providedSession.progressObs && providedSession.interruptActiveResponseCallback;
    if (hasProgressStreaming) {
      let lastProgressLength = 0;
      const cancellationListener = disposables.add(new MutableDisposable());
      const createCancellationListener = (token2) => {
        return token2.onCancellationRequested(() => {
          providedSession.interruptActiveResponseCallback?.().then((userConfirmedInterruption) => {
            if (!userConfirmedInterruption) {
              trackNewCancellableRequest();
            }
          });
        });
      };
      const trackNewCancellableRequest = () => {
        const cancellableRequest = this.instantiationService.createInstance(CancellableRequest, new CancellationTokenSource(), void 0, void 0, void 0);
        this._syntheticPendingRequests.add(cancellableRequest);
        this._pendingRequests.set(model.sessionResource, cancellableRequest);
        this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "add", source: "remoteSession", chatSessionId: chatSessionResourceToId(model.sessionResource) });
        cancellationListener.value = createCancellationListener(cancellableRequest.cancellationTokenSource.token);
      };
      const ensureCancellationTracking = () => {
        if (!this._pendingRequests.has(model.sessionResource)) {
          trackNewCancellableRequest();
        }
      };
      if (lastRequest2 && !providedSession.isCompleteObs?.get()) {
        trackNewCancellableRequest();
      }
      if (providedSession.onDidStartServerRequest) {
        disposables.add(providedSession.onDidStartServerRequest(({ id: id2, prompt, variableData, timestamp, isSystemInitiated, isHidden, systemInitiatedLabel, isTerminalRequest, resume, origin }) => {
          if (resume) {
            const request2 = model.getRequests().find((request3) => request3.id === id2);
            if (!request2?.response) {
              throw new Error(`Cannot resume missing chat request: ${id2}`);
            }
            request2.response.reopen();
            lastRequest2 = request2;
            lastProgressLength = 0;
            ensureCancellationTracking();
            return;
          }
          if (lastRequest2?.response && !lastRequest2.response.isComplete) {
            completeLastResponse();
          }
          const agent = this.chatAgentService.getAgent(chatSessionType);
          const parsedRequest = parseAgentHostHistoryPrompt(prompt, agent);
          lastRequest2 = model.addRequest(
            parsedRequest,
            variableData ?? { variables: [] },
            0,
            // attempt
            void 0,
            // modeInfo
            agent,
            void 0,
            // slashCommand
            void 0,
            // confirmation
            void 0,
            // locationData
            void 0,
            // attachments
            void 0,
            // isCompleteAddedRequest
            void 0,
            // modelId
            void 0,
            // userSelectedTools
            id2,
            isSystemInitiated,
            systemInitiatedLabel,
            void 0,
            // terminalExecutionId
            isTerminalRequest,
            timestamp,
            isHidden,
            origin
          );
          lastProgressLength = 0;
          ensureCancellationTracking();
        }));
      }
      if (!this._isServerManagedQueue(model.sessionResource)) {
        let dispatchingImmediateSteer = false;
        const canImmediatelyDispatch = () => {
          if (!model.getPendingRequests().some((r2) => r2.kind === "steering" /* Steering */)) {
            return false;
          }
          const pending = this._pendingRequests.get(model.sessionResource);
          return !pending || this._syntheticPendingRequests.has(pending);
        };
        disposables.add(model.onDidChangePendingRequests(() => {
          if (dispatchingImmediateSteer || !canImmediatelyDispatch()) {
            return;
          }
          dispatchingImmediateSteer = true;
          queueMicrotask(() => {
            dispatchingImmediateSteer = false;
            if (this._sessionModels.get(model.sessionResource) !== model || !canImmediatelyDispatch()) {
              return;
            }
            if (this._pendingRequests.has(model.sessionResource)) {
              this._pendingRequests.deleteAndDispose(model.sessionResource);
            }
            this.processNextPendingRequest(model);
            this._pendingRequests.get(model.sessionResource)?.responseCompletePromise?.finally(() => {
              if (this._sessionModels.get(model.sessionResource) === model && !(providedSession.isCompleteObs?.get() ?? false)) {
                ensureCancellationTracking();
              }
            });
          });
        }));
      }
      disposables.add(autorun((reader) => {
        const progressArray = providedSession.progressObs?.read(reader) ?? [];
        const isComplete = providedSession.isCompleteObs?.read(reader) ?? false;
        if (!isComplete) {
          ensureCancellationTracking();
        }
        if (lastRequest2 && progressArray.length > lastProgressLength) {
          const newProgress = progressArray.slice(lastProgressLength);
          for (const progress of newProgress) {
            model?.acceptResponseProgress(lastRequest2, progress);
          }
          lastProgressLength = progressArray.length;
        }
        if (isComplete && lastRequest2) {
          this._pendingRequests.deleteAndDispose(model.sessionResource);
          cancellationListener.clear();
          completeLastResponse();
          this.processPendingRequests(model.sessionResource);
        }
      }));
    } else {
      if (providedSession.isCompleteObs?.get()) {
        completeLastResponse();
      }
      this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "notCancelable", source: "remoteSession", chatSessionId: chatSessionResourceToId(model.sessionResource) });
      if (lastRequest2 && model.editingSession) {
        await chatEditingSessionIsReady(model.editingSession);
        completeLastResponse();
      }
    }
    return modelRef;
  }
  async resendRequest(request2, options3, preserveRequestId = false) {
    const model = this._sessionModels.get(request2.session.sessionResource);
    if (!model || model !== request2.session) {
      throw new Error(`Unknown session: ${request2.session.sessionResource}`);
    }
    // Checkpoint recovery must never cancel a newer request or degrade to remove/add.
    if (options3?.allDeResumeLease !== void 0 && (!preserveRequestId || !options3.allDeResumeLease ||
        !(request2 instanceof ChatRequestModel) || model.getRequests().at(-1) !== request2 ||
        !request2.response?.isComplete || model.isReadOnly.get() || this._pendingRequests.has(model.sessionResource) ||
        model.getPendingRequests().length || options3.agentId !== 'allde.agent' || request2.allDeBranchIntent)) {
      throw new Error('原请求已变化或有其他请求正在执行，未启动续接。');
    }
    if (model.isReadOnly.get()) {
      return;
    }
    const cts = this._pendingRequests.get(request2.session.sessionResource);
    if (cts) {
      this.trace("resendRequest", `Session ${request2.session.sessionResource} already has a pending request, cancelling...`);
      cts.cancel();
    }
    const location2 = options3?.location ?? model.initialLocation;
    const attempt = options3?.attempt ?? 0;
    const enableCommandDetection = !options3?.noCommandDetection;
    const requestedAgentId = options3?.agentId ?? options3?.agentIdSilent;
    const requestedAgent = requestedAgentId ? this.chatAgentService.getAgent(requestedAgentId) : void 0;
    if (requestedAgentId && !requestedAgent) {
      throw new Error("Unknown agent: " + requestedAgentId);
    }
    const defaultAgent = requestedAgent ?? this.chatAgentService.getDefaultAgent(location2, options3?.modeInfo?.kind);
    const preservedRequest = preserveRequestId && request2 instanceof ChatRequestModel ? request2 : void 0;
    if (!preservedRequest) {
      model.removeRequest(request2.id, 1 /* Resend */);
    }
    // A one-use checkpoint must not be retained in telemetry, pending options or another resend.
    const { allDeResumeLease, ...resendOptions } = {
      ...options3,
      // A retried branch/merge answer must keep its round intent, otherwise
      // the extension treats it as a brand new question and opens a new
      // branch group (the question appears twice instead of one question
      // with several answers in a mergeable container).
      allDeBranchIntent: options3?.allDeBranchIntent ?? request2.allDeBranchIntent,
      locationData: request2.locationData,
      attachedContext: request2.attachedContext
    };
    await this._sendRequestAsync(model, model.sessionResource, request2.message, attempt, enableCommandDetection, defaultAgent, location2, resendOptions, preservedRequest, preserveRequestId ? request2.id : void 0, allDeResumeLease).responseCompletePromise;
  }
  queuePendingRequest(model, sessionResource, request2, options3) {
    const location2 = options3.location ?? model.initialLocation;
    const parsedRequest = this.parseChatRequest(sessionResource, request2, location2, options3);
    const requestModel = new ChatRequestModel({
      session: model,
      message: parsedRequest,
      variableData: { variables: options3.attachedContext ?? [] },
      timestamp: Date.now(),
      modeInfo: options3.modeInfo,
      locationData: options3.locationData,
      attachedContext: options3.attachedContext,
      modelId: options3.userSelectedModelId,
      userSelectedTools: options3.userSelectedTools?.get(),
      isSystemInitiated: options3.isSystemInitiated,
      isHiddenFromTranscript: options3.hideFromTranscript,
      systemInitiatedLabel: options3.systemInitiatedLabel,
      terminalExecutionId: options3.terminalExecutionId,
      allDeBranchIntent: options3.allDeBranchIntent
    });
    const deferred = new DeferredPromise();
    this._queuedRequestDeferreds.set(requestModel.id, deferred);
    model.addPendingRequest(requestModel, options3.queue ?? "queued" /* Queued */, { ...options3, queue: void 0 });
    if (options3.queue === "steering" /* Steering */) {
      this.setYieldRequested(sessionResource);
    }
    this.trace("sendRequest", `Queued message for session ${sessionResource}`);
    return { kind: "queued", deferred: deferred.p };
  }
  async sendRequest(sessionResource, request2, options3) {
    this.trace("sendRequest", `sessionResource: ${sessionResource.toString()}, message: ${request2.substring(0, 20)}${request2.length > 20 ? "[...]" : ""}}`);
    const hasExplicitFileOrImageAttachment = [...options3?.attachedContext ?? [], ...options3?.resolvedVariables ?? []].some(isExplicitFileOrImageVariableEntry);
    if (!request2.trim() && !hasExplicitFileOrImageAttachment && !options3?.slashCommand && !options3?.agentId && !options3?.agentIdSilent && !options3?.allDeBranchIntent) {
      this.trace("sendRequest", "Rejected empty message");
      return { kind: "rejected", reason: "Empty message" };
    }
    let newSessionResource;
    const materializedReal = this.chatSessionService.getMaterializedSessionResource(sessionResource);
    if (materializedReal) {
      sessionResource = materializedReal;
      newSessionResource = materializedReal;
    }
    let model = this._sessionModels.get(sessionResource);
    if (!model) {
      throw new Error(`Unknown session: ${sessionResource}`);
    }
    if (model.isReadOnly.get()) {
      return {
        kind: "rejected",
        reason: "Session is read-only",
        ...newSessionResource ? { newSessionResource } : {}
      };
    }
    if (!model.hasRequests && isUntitledChatSession(sessionResource) && getChatSessionType(sessionResource) !== localChatSessionType) {
      const materialized = await this._materializeUntitledSession(sessionResource, request2, options3, model);
      if (materialized) {
        model = materialized.model;
        sessionResource = materialized.sessionResource;
        newSessionResource = materialized.newSessionResource;
      }
    }
    if (model.isReadOnly.get()) {
      return { kind: "rejected", reason: "Session is read-only", newSessionResource };
    }
    const hasPendingRequest = this._pendingRequests.has(sessionResource);
    if (options3?.queue) {
      const queued = this.queuePendingRequest(model, sessionResource, request2, options3);
      if (!options3.pauseQueue) {
        this.processPendingRequests(sessionResource);
      }
      return queued;
    } else if (hasPendingRequest) {
      this.trace("sendRequest", `Session ${sessionResource} already has a pending request`);
      return { kind: "rejected", reason: "Request already in progress" };
    }
    const requests = model.getRequests();
    for (let i2 = requests.length - 1; i2 >= 0; i2 -= 1) {
      const request3 = requests[i2];
      if (request3.shouldBeRemovedOnSend) {
        if (request3.shouldBeRemovedOnSend.afterUndoStop) {
          request3.response?.finalizeUndoState();
        } else {
          await this.removeRequest(sessionResource, request3.id);
        }
      }
    }
    const location2 = options3?.location ?? model.initialLocation;
    const attempt = options3?.attempt ?? 0;
    const defaultAgent = this.chatAgentService.getDefaultAgent(location2, options3?.modeInfo?.kind);
    if (!defaultAgent) {
      this.logService.warn("sendRequest", `No default agent for location ${location2}`);
      return { kind: "rejected", reason: "No default agent available" };
    }
    const parsedRequest = this.parseChatRequest(sessionResource, request2, location2, options3);
    const silentAgent = options3?.agentIdSilent ? this.chatAgentService.getAgent(options3.agentIdSilent) : void 0;
    const agent = silentAgent ?? parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentPart)?.agent ?? defaultAgent;
    const agentSlashCommandPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentSubcommandPart);
    return {
      kind: "sent",
      newSessionResource,
      data: {
        ...this._sendRequestAsync(model, sessionResource, parsedRequest, attempt, !options3?.noCommandDetection, silentAgent ?? defaultAgent, location2, options3),
        agent,
        slashCommand: agentSlashCommandPart?.command
      }
    };
  }
  /**
   * Converts an untitled contributed chat session into its real session on the
   * first send and returns the real model/resource so the caller can re-target
   * the request. Serialized per untitled resource: a first send stores an
   * in-flight promise, and a concurrent second send awaits it and converges on
   * the same real session (where the caller's pending-request check then rejects
   * the duplicate) instead of minting a second real session.
   *
   * Returns `undefined` when no conversion happened — either there is no
   * `newChatSessionItem` handler / the handler declined, or a concurrent
   * materialization failed — in which case the caller keeps using the untitled
   * session (the original behavior).
   */
  async _materializeUntitledSession(untitledResource, request2, options3, untitledModel) {
    const inFlight = this._inFlightUntitledMaterializations.get(untitledResource);
    if (inFlight) {
      const realResource = await inFlight;
      if (!realResource) {
        this.trace("materializeUntitledSession", `In-flight materialization of ${untitledResource.toString()} produced no real session; keeping untitled`);
        return void 0;
      }
      const realModel = this._sessionModels.get(realResource);
      if (!realModel) {
        this.info("materializeUntitledSession", `Joined in-flight materialization of ${untitledResource.toString()} but real model ${realResource.toString()} is missing; keeping untitled`);
        return void 0;
      }
      this.trace("materializeUntitledSession", `Concurrent send joined in-flight materialization ${untitledResource.toString()} -> ${realResource.toString()}`);
      return { model: realModel, sessionResource: realResource, newSessionResource: realResource };
    }
    const materialized = new DeferredPromise();
    this._inFlightUntitledMaterializations.set(untitledResource, materialized.p);
    try {
      const parsedRequest = this.parseChatRequest(untitledResource, request2, options3?.location ?? untitledModel.initialLocation, options3);
      const commandPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestSlashCommandPart);
      const requestText = getPromptText(parsedRequest).message;
      const initialSessionOptions = this.chatSessionService.getSessionOptions(untitledResource);
      const newItem = await this.chatSessionService.createNewChatSessionItem(getChatSessionType(untitledResource), { prompt: requestText, command: commandPart?.text, initialSessionOptions, untitledResource }, CancellationToken.None);
      if (!newItem) {
        materialized.complete(void 0);
        return void 0;
      }
      this.chatSessionService.registerSessionResourceAlias(untitledResource, newItem.resource);
      const tempRef = await this.loadRemoteSession(newItem.resource, untitledModel.initialLocation, CancellationToken.None, void 0, untitledModel.sessionTypeSelectionReason);
      const realModel = tempRef?.object;
      if (!realModel) {
        throw new Error(`Failed to load session for resource: ${newItem.resource}`);
      }
      if (initialSessionOptions) {
        this.chatSessionService.updateSessionOptions(realModel.sessionResource, initialSessionOptions);
      }
      realModel.inputModel.setIntendedModel(untitledModel.inputModel.intendedModel);
      this.chatSessionService.setMaterializedSessionResource(untitledResource, newItem.resource);
      materialized.complete(newItem.resource);
      this.info("materializeUntitledSession", `Materialized untitled session ${untitledResource.toString()} into real session ${newItem.resource.toString()}`);
      return { model: realModel, sessionResource: newItem.resource, newSessionResource: newItem.resource };
    } catch (err) {
      materialized.complete(void 0);
      throw err;
    } finally {
      if (this._inFlightUntitledMaterializations.get(untitledResource) === materialized.p) {
        this._inFlightUntitledMaterializations.delete(untitledResource);
      }
    }
  }
  getAttachmentCapabilitiesForParser(chatSessionType, agent) {
    return this.chatSessionService.getCapabilitiesForSessionType(chatSessionType) ?? agent?.capabilities;
  }
  parseChatRequest(sessionResource, request2, location2, options3) {
    let parserContext = options3?.parserContext;
    let contextAgent = parserContext?.forcedAgent ?? parserContext?.selectedAgent;
    if (options3?.agentId) {
      const agent = this.chatAgentService.getAgent(options3.agentId);
      if (!agent) {
        throw new Error(`Unknown agent: ${options3.agentId}`);
      }
      contextAgent = agent;
      parserContext = { ...parserContext, selectedAgent: agent, mode: options3.modeInfo?.kind };
      const commandPart = options3.slashCommand ? ` ${chatSubcommandLeader}${options3.slashCommand}` : "";
      request2 = `${chatAgentLeader}${agent.name}${commandPart} ${request2}`;
    } else if (options3?.agentIdSilent && !parserContext?.forcedAgent) {
      const silentAgent = this.chatAgentService.getAgent(options3.agentIdSilent);
      if (silentAgent) {
        contextAgent = silentAgent;
        parserContext = { ...parserContext, forcedAgent: silentAgent };
      }
    }
    const attachmentCapabilities = parserContext?.attachmentCapabilities ?? this.getAttachmentCapabilitiesForParser(getChatSessionType(sessionResource), contextAgent);
    if (attachmentCapabilities) {
      parserContext = { ...parserContext, attachmentCapabilities };
    }
    const parsedRequest = this.instantiationService.createInstance(ChatRequestParser).parseChatRequest(sessionResource, request2, location2, parserContext);
    return parsedRequest;
  }
  refreshFollowupsCancellationToken(sessionResource) {
    this._sessionFollowupCancelTokens.get(sessionResource)?.cancel();
    const newTokenSource = new CancellationTokenSource();
    this._sessionFollowupCancelTokens.set(sessionResource, newTokenSource);
    return newTokenSource.token;
  }
  _sendRequestAsync(model, sessionResource, parsedRequest, attempt, enableCommandDetection, defaultAgent, location2, options3, preservedRequest, requestId, resumeLease) {
    const followupsCancelToken = this.refreshFollowupsCancellationToken(sessionResource);
    let request2;
    const agentPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentPart);
    const agentSlashCommandPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentSubcommandPart);
    const commandPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestSlashCommandPart);
    if (resumeLease !== void 0 && (typeof resumeLease !== 'string' || !resumeLease || !preservedRequest ||
        commandPart || agentSlashCommandPart || options3?.allDeBranchIntent || enableCommandDetection ||
        (agentPart?.agent ?? defaultAgent)?.id !== 'allde.agent')) {
      throw new Error('续接不能转为其他命令、分支或参与者。');
    }
    const requests = model.getRequests().filter((request3) => request3 !== preservedRequest);
    const isTerminalCommand = isTerminalCommandPrompt(parsedRequest.text, this.chatSessionService.getCapabilitiesForSessionType(getChatSessionType(sessionResource))?.terminalCommandPrefix);
    const requestTelemetry = this.instantiationService.createInstance(ChatRequestTelemetry, {
      agent: agentPart?.agent ?? defaultAgent,
      agentSlashCommandPart,
      commandPart,
      sessionResource: model.sessionResource,
      requestIndex: requests.length,
      sessionTypeSelectionReason: model.sessionTypeSelectionReason,
      location: model.initialLocation,
      options: options3,
      enableCommandDetection,
      isVirtualWorkspace: isVirtualWorkspace(this.workspaceContextService.getWorkspace()),
      settingDefaultToCopilotHarness: this.configurationService.getValue("chat.defaultToCopilotHarness" /* DefaultToCopilotHarness */) ?? false,
      settingPreferCopilotHarness: this.configurationService.getValue("chat.editor.preferCopilotHarness" /* EditorPreferCopilotHarness */) ?? false,
      settingLocalAgentEnabled: this.configurationService.getValue("chat.editor.localAgent.enabled" /* EditorLocalAgentEnabled */) ?? true
    });
    let gotProgress = false;
    const requestType = commandPart ? "slashCommand" : "string";
    const responseCreated = new DeferredPromise();
    let responseCreatedComplete = false;
    function completeResponseCreated() {
      if (!responseCreatedComplete && request2?.response) {
        responseCreated.complete(request2.response);
        responseCreatedComplete = true;
      }
    }
    const store = new DisposableStore();
    const source = store.add(new CancellationTokenSource());
    const token = source.token;
    const sendRequestInternal = async () => {
      let sharedGeneration;
      const progressCallback = (progress) => {
        if (token.isCancellationRequested) {
          return;
        }
        if (!gotProgress) {
          markChat(sessionResource, ChatPerfMark.FirstToken);
        }
        gotProgress = true;
        for (let i2 = 0; i2 < progress.length; i2++) {
          const isLast = i2 === progress.length - 1;
          const progressItem = progress[i2];
          if (progressItem.kind === "markdownContent") {
            this.trace("sendRequest", `Provider returned progress for session ${model.sessionResource}, ${progressItem.content.value.length} chars`);
          } else {
            this.trace("sendRequest", `Provider returned progress: ${JSON.stringify(progressItem)}`);
          }
          if (request2) {
            model.acceptResponseProgress(request2, progressItem, !isLast);
          }
        }
        completeResponseCreated();
      };
      let detectedAgent;
      let detectedCommand;
      {
        const fileLoggingEnabled = this.configurationService.getValue(AGENT_DEBUG_LOG_FILE_LOGGING_ENABLED_SETTING);
        if (!fileLoggingEnabled) {
          const isTroubleshootCommand = agentSlashCommandPart?.command.name === TROUBLESHOOT_COMMAND_NAME;
          const hasTroubleshootSkill = options3?.attachedContext?.some((v2) => {
            const uri5 = IChatRequestVariableEntry.toUri(v2);
            return uri5 && (uri5.scheme === COPILOT_SKILL_URI_SCHEME || uri5.path.includes(TROUBLESHOOT_SKILL_PATH));
          });
          if (isTroubleshootCommand || hasTroubleshootSkill) {
            request2 = model.addRequest(parsedRequest, { variables: [] }, attempt, options3?.modeInfo);
            completeResponseCreated();
            const settingsArg = encodeURIComponent(JSON.stringify(AGENT_DEBUG_LOG_FILE_LOGGING_ENABLED_SETTING));
            model.acceptResponseProgress(request2, {
              kind: "markdownContent",
              content: new MarkdownString(localize(
                12934,
                null,
                TROUBLESHOOT_COMMAND_NAME,
                AGENT_DEBUG_LOG_FILE_LOGGING_ENABLED_SETTING,
                settingsArg
              ), { isTrusted: { enabledCommands: ["workbench.action.openSettings"] } })
            });
            model.setResponse(request2, {});
            request2.response?.complete();
            store.dispose();
            return;
          }
        }
      }
      const collectHooks = async () => {
        let collectedHooks;
        let hasDisabledClaudeHooks = false;
        try {
          const hooksInfo = await this.promptsService.getHooks(token);
          if (hooksInfo) {
            collectedHooks = hooksInfo.hooks;
            hasDisabledClaudeHooks = hooksInfo.hasDisabledClaudeHooks;
          }
        } catch (error) {
          this.logService.warn("[ChatService] Failed to collect hooks:", error);
        }
        const agentName = options3?.modeInfo?.modeInstructions?.name;
        if (agentName) {
          try {
            const agents = await this.promptsService.getCustomAgents(token);
            const customAgent = agents.find((a) => a.name === agentName && a.enabled);
            if (customAgent?.hooks) {
              collectedHooks = mergeHooks(collectedHooks, customAgent.hooks);
            }
          } catch (error) {
            this.logService.warn("[ChatService] Failed to collect agent hooks:", error);
          }
        }
        return { hooks: collectedHooks, hasDisabledClaudeHooks };
      };
      const collectCustomizationMigrationHint = async () => {
        const sessionType = getChatSessionType(sessionResource);
        const hintMode = this.configurationService.getValue("chat.customizations.migrationHint" /* ChatCustomizationsMigrationHint */);
        const hintAlreadyShown = model.inputModel.state.get()?.contrib[customizationMigrationHintShownStateKey] === true;
        if (!isAgentHostTarget(sessionType) || hintMode !== "once" /* Once */ && hintMode !== "always" /* Always */ || this.storageService.getBoolean(getCustomizationMigrationHintDismissedStorageKey(sessionType), 1 /* WORKSPACE */) || hintMode === "once" /* Once */ && hintAlreadyShown || !this._customizationMigrationHintProvider) {
          return void 0;
        }
        try {
          const message = await this._customizationMigrationHintProvider(sessionResource);
          if (message && !token.isCancellationRequested) {
            return message;
          }
          return void 0;
        } catch (error) {
          this.logService.warn("[ChatService] Failed to compute customization migration hint:", error);
          return void 0;
        }
      };
      const collectInstructions = async () => {
        const ctx = options3?.instructionContext;
        if (!ctx) {
          return [];
        }
        if (this.configurationService.getValue("chat.experimental.collectInstructionsInExtension" /* CollectInstructionsInExtension */) === true) {
          return [];
        }
        markChat(sessionResource, ChatPerfMark.WillCollectInstructions);
        try {
          const variableSet = new ChatRequestVariableSet(options3?.attachedContext);
          const computer = this.instantiationService.createInstance(ComputeAutomaticInstructions, ctx.modeKind, ctx.enabledTools, ctx.enabledSubAgents, getChatSessionType(sessionResource));
          await computer.collect(variableSet, token);
          const originalIds = new Set((options3?.attachedContext ?? []).map((v2) => v2.id));
          return variableSet.asArray().filter((v2) => !originalIds.has(v2.id));
        } catch (err) {
          this.logService.error("[ChatService] Failed to collect instructions:", err);
          return [];
        } finally {
          markChat(sessionResource, ChatPerfMark.DidCollectInstructions);
        }
      };
      const stopWatch = new StopWatch(false);
      store.add(token.onCancellationRequested(() => {
        this.trace("sendRequest", `Request for session ${model.sessionResource} was cancelled`);
        if (!request2) {
          return;
        }
        requestTelemetry.complete({
          timeToFirstProgress: void 0,
          result: "cancelled",
          // Normally timings happen inside the EH around the actual provider. For cancellation we can measure how long the user waited before cancelling
          totalTime: stopWatch.elapsed(),
          requestType,
          detectedAgent,
          request: request2
        });
        model.cancelRequest(request2);
      }));
      try {
        let rawResult;
        let agentOrCommandFollowups = void 0;
        if (agentPart || defaultAgent && !commandPart) {
          const initialAgent = agentPart?.agent ?? defaultAgent;
          const initialCommand = agentSlashCommandPart?.command;
          const initVariableData = { variables: [] };
          request2 = preservedRequest ?? model.addRequest(parsedRequest, initVariableData, attempt, options3?.modeInfo, initialAgent, initialCommand, options3?.confirmation, options3?.locationData, options3?.attachedContext, void 0, options3?.userSelectedModelId, options3?.userSelectedTools?.get(), requestId, options3?.isSystemInitiated, options3?.systemInitiatedLabel, options3?.terminalExecutionId, isTerminalCommand, void 0, options3?.hideFromTranscript, void 0, options3?.allDeBranchIntent);
          if (preservedRequest) {
            preservedRequest.response?.reopen(Boolean(options3?.preserveResponseContent));
            model.notifyRequestReopened?.(preservedRequest);
          }
          const thisRequest = request2;
          completeResponseCreated();
          try {
            sharedGeneration = await this.sharedChatSync()?.begin(model);
          } catch (syncErr) {
            if (/另一个窗口|正在同步最新内容|共享记录已删除/.test(String(syncErr?.message || syncErr))) throw syncErr;
            this.logService.warn("[AllDe shared chat] begin skipped", syncErr);
          }
          if (token.isCancellationRequested) return;
          const [hooksResult, instructionEntries, customizationMigrationHint] = await Promise.all([
            collectHooks(),
            collectInstructions(),
            collectCustomizationMigrationHint()
          ]);
          const collectedHooks = hooksResult.hooks;
          const hasDisabledClaudeHooks = hooksResult.hasDisabledClaudeHooks;
          const allContext = this.prepareContext(quoteContextForSession(request2.attachedContext, model.sessionResource));
          if (instructionEntries.length > 0) {
            allContext.push(...instructionEntries);
          }
          const storedVariables = allContext.filter((v2) => !(isPromptTextVariableEntry(v2) && v2.automaticallyAdded));
          model.updateRequest(request2, { variables: storedVariables });
          let variableData = { variables: allContext };
          if (options3?.resolvedVariables?.length) {
            variableData = { variables: [...variableData.variables, ...options3.resolvedVariables] };
          }
          const promptTextResult = getPromptText(request2.message);
          variableData = updateRanges(variableData, promptTextResult.diff);
          const message = promptTextResult.message;
          const buildAgentRequest = (agent2, command5, enableCommandDetection2, isParticipantDetected) => {
            const agentRequest = {
              sessionResource: model.sessionResource,
              requestId: thisRequest.id,
              agentId: agent2.id,
              message,
              command: command5?.name,
              variables: variableData,
              enableCommandDetection: enableCommandDetection2,
              isParticipantDetected,
              attempt,
              location: location2,
              locationData: thisRequest.locationData,
              acceptedConfirmationData: options3?.acceptedConfirmationData,
              rejectedConfirmationData: options3?.rejectedConfirmationData,
              agentHostSessionConfig: options3?.agentHostSessionConfig,
              userSelectedModelId: options3?.userSelectedModelId,
              modelConfiguration: options3?.userSelectedModelConfiguration ?? (options3?.userSelectedModelId ? this.languageModelsService.getModelConfiguration(options3.userSelectedModelId) : void 0),
              userSelectedTools: options3?.userSelectedTools?.get(),
              modeInstructions: options3?.modeInfo?.modeInstructions,
              permissionLevel: options3?.modeInfo?.permissionLevel,
              editedFileEvents: thisRequest.editedFileEvents,
              hooks: collectedHooks,
              hasHooksEnabled: !!collectedHooks && Object.values(collectedHooks).some((arr) => arr.length > 0),
              isVoiceModeInput: options3?.isVoiceModeInput,
              isSystemInitiated: options3?.isSystemInitiated,
              hideFromTranscript: options3?.hideFromTranscript,
              allDeBranchIntent: options3?.allDeBranchIntent,
              workingDirectory: model.workingDirectory
            };
            let isInitialTools = true;
            store.add(autorun((reader) => {
              const tools = options3?.userSelectedTools?.read(reader);
              if (isInitialTools) {
                isInitialTools = false;
                return;
              }
              if (tools && request2) {
                this.chatAgentService.setRequestTools(agent2.id, request2.id, tools);
                agentRequest.userSelectedTools = tools;
              }
            }));
            return agentRequest;
          };
          if (this.configurationService.getValue("chat.detectParticipant.enabled") !== false && this.chatAgentService.hasChatParticipantDetectionProviders() && !agentPart && !commandPart && !agentSlashCommandPart && enableCommandDetection && location2 !== "editor" /* EditorInline */ && options3?.modeInfo?.kind !== "agent" /* Agent */ && options3?.modeInfo?.kind !== "edit" /* Edit */ && !options3?.agentId && !options3?.agentIdSilent) {
            const defaultAgentHistory = this.getHistoryEntriesFromModel(requests, location2, defaultAgent.id);
            const chatAgentRequest = buildAgentRequest(defaultAgent, void 0, enableCommandDetection, false);
            const result = await this.chatAgentService.detectAgentOrCommand(chatAgentRequest, defaultAgentHistory, { location: location2 }, token);
            if (result && this.chatAgentService.getAgent(result.agent.id)?.locations?.includes(location2)) {
              request2?.response?.setAgent(result.agent, result.command);
              detectedAgent = result.agent;
              detectedCommand = result.command;
            }
          }
          const agent = detectedAgent ?? agentPart?.agent ?? defaultAgent;
          const command4 = detectedCommand ?? agentSlashCommandPart?.command;
          await this.extensionService.activateByEvent(`onChatParticipant:${agent.id}`);
          const history = this.getHistoryEntriesFromModel(requests, location2, agent.id);
          const requestProps = buildAgentRequest(agent, command4, enableCommandDetection, !!detectedAgent);
          if (!model._ocTemporaryState) this.generateInitialChatTitleIfNeeded(model, requestProps, defaultAgent, token);
          const pendingRequest = this._pendingRequests.get(sessionResource);
          if (pendingRequest) {
            store.add(autorun((reader) => {
              const yieldRequested = pendingRequest.yieldRequested.read(reader);
              if (request2) {
                this.chatAgentService.setYieldRequested(agent.id, request2.id, yieldRequested);
              }
            }));
            pendingRequest.requestId ??= requestProps.requestId;
            if (pendingRequest.requestId) {
              this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "add", source: "sendRequestId", requestId: pendingRequest.requestId, chatSessionId: chatSessionResourceToId(sessionResource) });
            }
          }
          const hintMode = this.configurationService.getValue("chat.customizations.migrationHint" /* ChatCustomizationsMigrationHint */);
          const hintAlreadyShown = model.inputModel.state.get()?.contrib[customizationMigrationHintShownStateKey] === true;
          if (customizationMigrationHint && !token.isCancellationRequested && (hintMode !== "once" /* Once */ || !hintAlreadyShown)) {
            if (hintMode === "once" /* Once */) {
              model.inputModel.setState({
                contrib: { ...model.inputModel.state.get()?.contrib, [customizationMigrationHintShownStateKey]: true }
              });
            }
            const reviewLink = createMarkdownCommandLink({
              id: AICustomizationManagementCommands.OpenEditor,
              text: localize(12938, null),
              tooltip: localize(12939, null)
            });
            const dismissLink = createMarkdownCommandLink({
              id: AICustomizationManagementCommands.DismissMigrationHint,
              text: localize(12936, null),
              tooltip: localize(12937, null)
            });
            progressCallback([{
              kind: "systemNotification",
              content: new MarkdownString(
                localize(12935, null, customizationMigrationHint, reviewLink, dismissLink),
                { isTrusted: { enabledCommands: [AICustomizationManagementCommands.OpenEditor, AICustomizationManagementCommands.DismissMigrationHint] } }
              ),
              icon: Codicon.info
            }]);
          }
          const disabledClaudeHooksDismissedKey = "chat.disabledClaudeHooks.notification";
          if (hasDisabledClaudeHooks && !this.storageService.getBoolean(disabledClaudeHooksDismissedKey, 1 /* WORKSPACE */)) {
            this.storageService.store(disabledClaudeHooksDismissedKey, true, 1 /* WORKSPACE */, 0 /* USER */);
            progressCallback([{ kind: "disabledClaudeHooks" }]);
          }
          if (model.canUseTools) {
            const autostartResult = new ChatMcpServersStarting(this.mcpService.autostart(token));
            if (!autostartResult.isEmpty) {
              progressCallback([autostartResult]);
              await autostartResult.wait();
            }
            // AllDe: 发送前门槛——MCP 守护里正在启动的服务器最多再等几秒；没连上也照常发送，并提示哪一个未连接
            try {
              const ready = await this.mcpService.ensureReady?.(token);
              if (ready?.enabled && ready.notReady?.length && !token.isCancellationRequested) {
                progressCallback([{
                  kind: "warning",
                  content: new MarkdownString(`MCP 尚未连接：${ready.notReady.join("、")}。本次只发送已连接服务器的工具，守护会继续在后台重连。`)
                }]);
              }
            } catch (err) {
              this.logService?.warn?.("[MCP 发送前] ensureReady 出错", err);
            }
          }
          // Bind only this invocation. Never put the one-use value in chat history,
          // prompt text, title generation, followups, or another participant's request.
          if (resumeLease !== void 0) {
            if (token.isCancellationRequested) return;
            if (agent.id !== 'allde.agent' || command4 || request2 !== preservedRequest ||
                model !== this._sessionModels.get(sessionResource) || model.getRequests().at(-1) !== request2 || model.isReadOnly.get()) {
              throw new Error('续接目标已变化，未重放任务。');
            }
          }
          const invocation = resumeLease ? { ...requestProps, allDeResumeLease: resumeLease } : requestProps;
          const agentResult = await this.chatAgentService.invokeAgent(agent.id, invocation, progressCallback, history, token);
          rawResult = agent.id === 'allde.agent' ? withReplySources(agentResult, request2, requests) : agentResult;
          agentOrCommandFollowups = this.chatAgentService.getFollowups(agent.id, requestProps, agentResult, history, followupsCancelToken);
        } else if (commandPart && this.chatSlashCommandService.hasCommand(commandPart.slashCommand.command, getChatSessionType(model.sessionResource))) {
          if (commandPart.slashCommand.silent !== true) {
            request2 = model.addRequest(parsedRequest, { variables: [] }, attempt, options3?.modeInfo);
            completeResponseCreated();
            try {
              sharedGeneration = await this.sharedChatSync()?.begin(model);
            } catch (syncErr) {
              if (/另一个窗口|正在同步最新内容|共享记录已删除/.test(String(syncErr?.message || syncErr))) throw syncErr;
              this.logService.warn("[AllDe shared chat] begin skipped", syncErr);
            }
            if (token.isCancellationRequested) return;
          }
          const history = [];
          for (const modelRequest of model.getRequests()) {
            if (!modelRequest.response) {
              continue;
            }
            history.push({ role: 1 /* User */, content: [{ type: "text", value: modelRequest.message.text }] });
            history.push({ role: 2 /* Assistant */, content: [{ type: "text", value: modelRequest.response.response.toString() }] });
          }
          const message = parsedRequest.text;
          const commandResult = await this.chatSlashCommandService.executeCommand(commandPart.slashCommand.command, message.substring(commandPart.slashCommand.command.length + 1).trimStart(), new Progress((p) => {
            progressCallback([p]);
          }), history, location2, model.sessionResource, token, options3);
          agentOrCommandFollowups = Promise.resolve(commandResult?.followUp);
          rawResult = {};
        } else {
          throw new Error(`Cannot handle request`);
        }
        if (token.isCancellationRequested && !rawResult) {
          return;
        } else if (!request2) {
          shouldProcessPending = !token.isCancellationRequested;
          return;
        } else if (model._isDeleted || !model.getRequests().includes(request2)) {
          return;
        } else {
          if (!rawResult) {
            this.trace("sendRequest", `Provider returned no response for session ${model.sessionResource}`);
            rawResult = { errorDetails: { message: localize(12940, null) } };
          }
          const result = rawResult.errorDetails?.responseIsFiltered ? "filtered" : rawResult.errorDetails && gotProgress ? "errorWithOutput" : rawResult.errorDetails ? "error" : "success";
          requestTelemetry.complete({
            timeToFirstProgress: rawResult.timings?.firstProgress,
            totalTime: rawResult.timings?.totalElapsed,
            result,
            requestType,
            detectedAgent,
            request: request2
          });
          model.setResponse(request2, rawResult);
          completeResponseCreated();
          this.trace("sendRequest", `Provider returned response for session ${model.sessionResource}`);
          if (rawResult.errorDetails?.isRateLimited) {
            this.chatEntitlementService.markAnonymousRateLimited();
          }
          shouldProcessPending = !rawResult.errorDetails && !token.isCancellationRequested && !request2.response?.response.value.some((v2) => v2.kind === "confirmation" && !v2.isUsed);
          request2.response?.complete();
          if (agentOrCommandFollowups) {
            const completedRequest = request2;
            agentOrCommandFollowups.then((followups) => {
              model.setFollowups(completedRequest, followups);
              const commandForTelemetry = agentSlashCommandPart ? agentSlashCommandPart.command.name : commandPart?.slashCommand.command;
              this._chatServiceTelemetry.retrievedFollowups(model.sessionResource, agentPart?.agent.id ?? "", commandForTelemetry, followups?.length ?? 0);
            });
          }
        }
      } catch (err) {
        this.logService.error(`Error while handling chat request: ${toErrorMessage(err, true)}`);
        if (request2 && !model._isDeleted && model.getRequests().includes(request2)) {
          requestTelemetry.complete({
            timeToFirstProgress: void 0,
            totalTime: void 0,
            result: "error",
            requestType,
            detectedAgent,
            request: request2
          });
          const rawResult = { errorDetails: { message: err.message } };
          model.setResponse(request2, rawResult);
          completeResponseCreated();
          request2.response?.complete();
        }
      } finally {
        if (sharedGeneration) {
          try {
            if (model._isDeleted || !model.getRequests().length) {
              model._ocLocalGenerating = false;
              const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
              if (localId) this._chatSessionStore._ocMarkLocalGenerating?.(localId, false);
            } else {
              await this._allDeSharedChat?.finish(model, sharedGeneration);
            }
          } catch (error) {
            this.logService.warn("[AllDe shared chat] final save failed", error);
          }
        } else if (model._ocLocalGenerating) {
          model._ocLocalGenerating = false;
          const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
          if (localId) this._chatSessionStore._ocMarkLocalGenerating?.(localId, false);
        }
        store.dispose();
      }
    };
    let shouldProcessPending = false;
    const rawResponsePromise = sendRequestInternal();
    const cancellableRequest = this.instantiationService.createInstance(CancellableRequest, source, void 0, rawResponsePromise, options3);
    this._pendingRequests.set(model.sessionResource, cancellableRequest);
    this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "add", source: "sendRequest", chatSessionId: chatSessionResourceToId(model.sessionResource) });
    rawResponsePromise.finally(() => {
      markChat(sessionResource, ChatPerfMark.RequestComplete);
      clearChatMarks(sessionResource);
      if (this._pendingRequests.get(model.sessionResource) === cancellableRequest) {
        this._pendingRequests.deleteAndDispose(model.sessionResource);
        this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "remove", source: "sendRequestComplete", requestId: cancellableRequest.requestId, chatSessionId: chatSessionResourceToId(model.sessionResource) });
      }
      if (shouldProcessPending) {
        this.processNextPendingRequest(model);
      }
    });
    if (options3?.userSelectedModelId && !options3.isSystemInitiated) {
      this.languageModelsService.addToRecentlyUsedList(options3.userSelectedModelId);
    }
    this._onDidSubmitRequest.fire({ chatSessionResource: model.sessionResource, message: parsedRequest, attachedContext: options3?.attachedContext });
    return {
      responseCreatedPromise: responseCreated.p,
      responseCompletePromise: rawResponsePromise
    };
  }
  processPendingRequests(sessionResource) {
    const model = this._sessionModels.get(sessionResource);
    if (model && !this._pendingRequests.has(sessionResource)) {
      this.processNextPendingRequest(model);
    }
  }
  /**
   * Returns true if the session is backed by an agent host server, which
   * controls queued-message dequeuing on the server side.
   */
  _isServerManagedQueue(sessionResource) {
    return this.chatSessionService.getChatSessionContribution(getChatSessionType(sessionResource))?.agentHostProviderId !== void 0;
  }
  /**
   * Process the next pending request from the model's queue, if any.
   * Called after a request completes to continue processing queued requests.
   * Multiple consecutive steering requests are combined into a single request.
   */
  processNextPendingRequest(model) {
    if (this._isServerManagedQueue(model.sessionResource)) {
      return;
    }
    const steeringRequests = model.dequeueAllSteeringRequests();
    const nextQueued = steeringRequests.length === 0 ? model.dequeuePendingRequest() : void 0;
    const allRequests = steeringRequests.length > 0 ? steeringRequests : nextQueued ? [nextQueued] : [];
    if (allRequests.length === 0) {
      return;
    }
    this.trace("processNextPendingRequest", `Processing ${allRequests.length} queued request(s) for session ${model.sessionResource}`);
    const deferreds = [];
    for (const req of allRequests) {
      const deferred = this._queuedRequestDeferreds.get(req.request.id);
      this._queuedRequestDeferreds.delete(req.request.id);
      if (deferred) {
        deferreds.push(deferred);
      }
    }
    const firstRequest = allRequests[0];
    const terminalIds = new Set(allRequests.map((req) => req.sendOptions.terminalExecutionId).filter((id2) => !!id2));
    if (terminalIds.size > 1) {
      this.info("processNextPendingRequest", `Dropping terminalExecutionId: ${terminalIds.size} conflicting terminal IDs (${[...terminalIds].join(", ")})`);
    }
    const mergedTerminalExecutionId = terminalIds.size === 1 ? [...terminalIds][0] : void 0;
    const sendOptions = {
      ...firstRequest.sendOptions,
      terminalExecutionId: mergedTerminalExecutionId,
      attachedContext: allRequests.flatMap((req) => req.request.variableData.variables.slice())
    };
    const location2 = sendOptions.location ?? sendOptions.locationData?.type ?? model.initialLocation;
    const defaultAgent = this.chatAgentService.getDefaultAgent(location2, sendOptions.modeInfo?.kind);
    if (!defaultAgent) {
      this.logService.warn("processNextPendingRequest", `No default agent for location ${location2}`);
      for (const deferred of deferreds) {
        deferred.complete({ kind: "rejected", reason: "No default agent available" });
      }
      return;
    }
    let parsedRequest;
    try {
      if (allRequests.length > 1) {
        const combinedText = allRequests.map((req) => req.request.message.text).join("\n\n");
        parsedRequest = this.parseChatRequest(model.sessionResource, combinedText, location2, {
          ...sendOptions,
          agentId: void 0,
          slashCommand: void 0
        });
      } else {
        parsedRequest = firstRequest.request.message;
      }
    } catch (err) {
      this.logService.error("processNextPendingRequest: failed to parse combined chat request", err);
      const reason = toErrorMessage(err);
      for (const deferred of deferreds) {
        deferred.complete({ kind: "rejected", reason });
      }
      return;
    }
    const silentAgent = sendOptions.agentIdSilent ? this.chatAgentService.getAgent(sendOptions.agentIdSilent) : void 0;
    const agent = silentAgent ?? parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentPart)?.agent ?? defaultAgent;
    const agentSlashCommandPart = parsedRequest.parts.find((r2) => r2 instanceof ChatRequestAgentSubcommandPart);
    const responseState = this._sendRequestAsync(model, model.sessionResource, parsedRequest, firstRequest.request.attempt, !sendOptions.noCommandDetection, silentAgent ?? defaultAgent, location2, sendOptions);
    const result = {
      kind: "sent",
      data: {
        ...responseState,
        agent,
        slashCommand: agentSlashCommandPart?.command
      }
    };
    for (const deferred of deferreds) {
      deferred.complete(result);
    }
  }
  generateInitialChatTitleIfNeeded(model, request2, defaultAgent, token) {
    if (model.getRequests().length !== 1 || model.customTitle) {
      return;
    }
    const singleEntryHistory = [{
      request: request2,
      response: [],
      result: {}
    }];
    const generate2 = async () => {
      const title = await this.chatAgentService.getChatTitle(defaultAgent.id, singleEntryHistory, token);
      if (title && !model.customTitle) {
        model.setCustomTitle(title);
      }
    };
    void generate2();
  }
  prepareContext(attachedContextVariables) {
    attachedContextVariables ??= [];
    attachedContextVariables.sort((a, b) => {
      if (!a.range && !b.range) {
        return 0;
      }
      if (!a.range) {
        return 1;
      }
      if (!b.range) {
        return -1;
      }
      return b.range.start - a.range.start;
    });
    return attachedContextVariables;
  }
  getHistoryEntriesFromModel(requests, location2, forAgentId) {
    const history = [];
    const agent = this.chatAgentService.getAgent(forAgentId);
    for (const request2 of requests) {
      if (!request2.response) {
        continue;
      }
      if (forAgentId !== request2.response.agent?.id && !agent?.isDefault && !agent?.canAccessPreviousChatHistory) {
        continue;
      }
      if (location2 === "editor" /* EditorInline */) {
        continue;
      }
      const promptTextResult = getPromptText(request2.message);
      const historyRequest = {
        sessionResource: request2.session.sessionResource,
        requestId: request2.id,
        agentId: request2.response.agent?.id ?? "",
        message: promptTextResult.message,
        command: request2.response.slashCommand?.name,
        variables: updateRanges(request2.variableData, promptTextResult.diff),
        // TODO bit of a hack
        location: "panel" /* Chat */,
        editedFileEvents: request2.editedFileEvents,
        modeInstructions: request2.modeInfo?.modeInstructions,
        allDeBranchIntent: request2.allDeBranchIntent
      };
      const rawResponseParts = request2.response.response.value;
      const rawResult = request2.response.result ?? {};
      const isCanceledTurn = Boolean(request2.response.isCanceled || rawResult?.metadata?.canceled === true || rawResult?.errorDetails?.code === "canceled");
      const hasReplay = Boolean(rawResult?.metadata?.alldeReplay?.messages?.length);
      let historyResult = rawResult;
      if (!hasReplay && (isCanceledTurn || ocHasWorkbenchToolOrThinkingParts(rawResponseParts))) {
        const wbSummary = ocBuildWorkbenchInterruptedSummary(rawResponseParts, isCanceledTurn, rawResult?.errorDetails);
        if (isCanceledTurn || wbSummary) {
          historyResult = {
            ...rawResult,
            metadata: {
              ...(rawResult.metadata && typeof rawResult.metadata === "object" ? rawResult.metadata : {}),
              ...(isCanceledTurn ? { canceled: true } : {}),
              ...(wbSummary ? { alldeWorkbenchInterruptedSummary: wbSummary } : {})
            }
          };
        }
      }
      history.push({ request: historyRequest, response: toChatHistoryContent(rawResponseParts), result: historyResult });
    }
    return history;
  }
  async removeRequest(sessionResource, requestId) {
    const model = this._sessionModels.get(sessionResource);
    if (!model) {
      throw new Error(`Unknown session: ${sessionResource}`);
    }
    const pendingRequest = this._pendingRequests.get(sessionResource);
    if (pendingRequest?.requestId === requestId) {
      pendingRequest.cancel();
      this._pendingRequests.deleteAndDispose(sessionResource);
      this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "remove", source: "removeRequest", requestId, chatSessionId: chatSessionResourceToId(model.sessionResource) });
    }
    model.removeRequest(requestId);
    if (!model.requestInProgress.get() && model._ocLocalGenerating) {
      model._ocLocalGenerating = false;
      const localId = LocalChatSessionUri.parseLocalSessionId(model.sessionResource);
      if (localId) this._chatSessionStore._ocMarkLocalGenerating?.(localId, false);
    }
    if (LocalChatSessionUri.isLocalSession(sessionResource) && !model._ocTemporaryState && !model._isDeleted && model.getRequests().length > 0 && this.shouldWriteLocalModel(model)) {
      this._chatSessionStore.updateAndFlushIndexSync([model], []);
      void this._chatSessionStore.storeSessions([model]);
    }
  }
  async adoptRequest(sessionResource, request2) {
    if (!(request2 instanceof ChatRequestModel)) {
      throw new TypeError("Can only adopt requests of type ChatRequestModel");
    }
    const target = this._sessionModels.get(sessionResource);
    if (!target) {
      throw new Error(`Unknown session: ${sessionResource}`);
    }
    const oldOwner = request2.session;
    target.adoptRequest(request2);
    if (request2.response && !request2.response.isComplete) {
      const cts = this._pendingRequests.deleteAndLeak(oldOwner.sessionResource);
      if (cts) {
        cts.requestId = request2.id;
        this._pendingRequests.set(target.sessionResource, cts);
        this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "remove", source: "adoptRequest", requestId: request2.id, chatSessionId: chatSessionResourceToId(oldOwner.sessionResource) });
        this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "add", source: "adoptRequest", requestId: request2.id, chatSessionId: chatSessionResourceToId(target.sessionResource) });
      }
    }
  }
  async addCompleteRequest(sessionResource, message, variableData, attempt, response) {
    this.trace("addCompleteRequest", `message: ${message}`);
    const model = this._sessionModels.get(sessionResource);
    if (!model) {
      throw new Error(`Unknown session: ${sessionResource}`);
    }
    const parsedRequest = typeof message === "string" ? this.instantiationService.createInstance(ChatRequestParser).parseChatRequest(sessionResource, message) : message;
    const request2 = model.addRequest(parsedRequest, variableData || { variables: [] }, attempt ?? 0, void 0, void 0, void 0, void 0, void 0, void 0, true);
    if (typeof response.message === "string") {
      model.acceptResponseProgress(request2, { content: new MarkdownString(response.message), kind: "markdownContent" });
    } else {
      for (const part of response.message) {
        model.acceptResponseProgress(request2, part, true);
      }
    }
    model.setResponse(request2, response.result || {});
    if (response.followups !== void 0) {
      model.setFollowups(request2, response.followups);
    }
    request2.response?.complete();
  }
  async cancelCurrentRequestForSession(sessionResource, source) {
    this.trace("cancelCurrentRequestForSession", `session: ${sessionResource}`);
    const pendingRequest = this._pendingRequests.get(sessionResource);
    if (!pendingRequest) {
      const extCancel = this._sessionModels.get(sessionResource)?._ocBlueprintCancel;
      if (typeof extCancel === "function") {
        await extCancel(source);
        return;
      }
      if (source !== "archive") {
        const model = this._sessionModels.get(sessionResource);
        if (model && (model.requestInProgress.get() || model._ocRemoteStreaming || model.getRequests().some((r) => r.response && !r.response.isComplete))) {
          model._ocRemoteStreaming = false;
          model._ocLocalGenerating = false;
          const orphanSid = LocalChatSessionUri.parseLocalSessionId(sessionResource);
          if (orphanSid) {
            this._chatSessionStore?._ocMarkLocalGenerating?.(orphanSid, false);
            const ghostSnap = this._chatSessionStore?.ocGetLatestExternalSnapshot?.(orphanSid);
            if (ghostSnap?.isRemoteStreaming) ghostSnap.isRemoteStreaming = false;
          }
          for (const req of model.getRequests()) {
            if (req.response && !req.response.isComplete) {
              req.response.cancel();
            }
          }
          if (orphanSid && this.shouldWriteLocalModel(model)) {
            void this._chatSessionStore.storeSessions([model]);
          }
          this.info("cancelCurrentRequestForSession", `Settled orphaned in-progress model state for session ${sessionResource}`);
          return;
        }
        const requestInProgress = model?.requestInProgress.get();
        const pendingRequestsCount = model?.getPendingRequests().length ?? 0;
        const lastRequest2 = model?.lastRequest;
        this.telemetryService.publicLog2(ChatStopCancellationNoopEventName, {
          source: source ?? "chatService",
          reason: "noPendingRequest",
          requestInProgress: requestInProgress === void 0 ? "unknown" : requestInProgress ? "true" : "false",
          pendingRequests: pendingRequestsCount,
          sessionScheme: sessionResource.scheme,
          lastRequestId: lastRequest2?.id,
          chatSessionId: chatSessionResourceToId(sessionResource)
        });
        this.info("cancelCurrentRequestForSession", `No pending request was found for session ${sessionResource}. requestInProgress=${requestInProgress ?? "unknown"}, pendingRequests=${pendingRequestsCount}`);
      }
      return;
    }
    const responseCompletePromise = pendingRequest.responseCompletePromise;
    pendingRequest.cancel();
    this._pendingRequests.deleteAndDispose(sessionResource);
    this.telemetryService.publicLog2(ChatPendingRequestChangeEventName, { action: "remove", source: source ?? "cancelRequest", requestId: pendingRequest.requestId, chatSessionId: chatSessionResourceToId(sessionResource) });
    if (responseCompletePromise) {
      await raceTimeout(responseCompletePromise, 1e3);
    }
  }
  setYieldRequested(sessionResource) {
    const pendingRequest = this._pendingRequests.get(sessionResource);
    if (pendingRequest) {
      pendingRequest.setYieldRequested();
    }
  }
  migrateRequests(originalResource, targetResource) {
    const model = this._sessionModels.get(originalResource);
    if (!model) {
      return;
    }
    const pendingRequests = [...model.getPendingRequests()];
    if (pendingRequests.length === 0) {
      return;
    }
    for (const pending of pendingRequests) {
      this.removePendingRequest(originalResource, pending.request.id);
    }
    for (const pending of pendingRequests) {
      void this.sendRequest(targetResource, pending.request.message.text, {
        ...pending.sendOptions,
        queue: pending.kind
      });
    }
  }
  removePendingRequest(sessionResource, requestId) {
    const model = this._sessionModels.get(sessionResource);
    if (model) {
      model.removePendingRequest(requestId);
      const hasSteeringRequests = model.getPendingRequests().some((r2) => r2.kind === "steering" /* Steering */);
      if (!hasSteeringRequests) {
        const pendingRequest = this._pendingRequests.get(sessionResource);
        pendingRequest?.resetYieldRequested();
      }
    }
    const deferred = this._queuedRequestDeferreds.get(requestId);
    if (deferred) {
      deferred.complete({ kind: "rejected", reason: "Request was removed from queue" });
      this._queuedRequestDeferreds.delete(requestId);
    }
  }
  setPendingRequests(sessionResource, requests) {
    const model = this._sessionModels.get(sessionResource);
    if (model) {
      model.setPendingRequests(requests);
    }
  }
  syncPendingRequestsFromRemote(sessionResource, requests) {
    const model = this._sessionModels.get(sessionResource);
    if (!model) {
      return;
    }
    const existing = model.getPendingRequests();
    const existingById = new Map(existing.map((request2) => [request2.request.id, request2]));
    const reconciled = requests.map((remote) => {
      const variableData = remote.variableData ?? { variables: [] };
      const local = existingById.get(remote.id);
      if (local && local.request.message.text === remote.message && equals4(local.request.variableData, variableData)) {
        return local.kind === remote.kind ? local : { ...local, kind: remote.kind };
      }
      const parsedRequest = this.parseChatRequest(sessionResource, remote.message, model.initialLocation, void 0);
      const requestModel = new ChatRequestModel({
        session: model,
        message: parsedRequest,
        variableData,
        timestamp: remote.timestamp,
        attachedContext: variableData.variables.slice(),
        restoredId: remote.id
      });
      return { request: requestModel, kind: remote.kind, sendOptions: local?.sendOptions ?? {} };
    });
    if (existing.length === reconciled.length && reconciled.every((request2, index2) => existing[index2] === request2)) {
      return;
    }
    const reconciledIds = new Set(reconciled.map((request2) => request2.request.id));
    model.replacePendingRequests(reconciled);
    for (const local of existing) {
      if (reconciledIds.has(local.request.id)) {
        continue;
      }
      const deferred = this._queuedRequestDeferreds.get(local.request.id);
      if (deferred) {
        deferred.complete({ kind: "rejected", reason: "Request was removed from queue" });
        this._queuedRequestDeferreds.delete(local.request.id);
      }
    }
    if (!reconciled.some((request2) => request2.kind === "steering" /* Steering */)) {
      this._pendingRequests.get(sessionResource)?.resetYieldRequested();
    }
  }
  async sendPendingRequestImmediately(sessionResource, requestId) {
    const model = this._sessionModels.get(sessionResource);
    if (!model) {
      return;
    }
    const pendingRequests = model.getPendingRequests();
    const target = pendingRequests.find((r2) => r2.request.id === requestId);
    if (!target) {
      return;
    }
    if (this._isServerManagedQueue(sessionResource)) {
      const message = target.request.message.text;
      const attachedContext = target.request.variableData.variables.slice();
      const sendOptions = {
        ...target.sendOptions,
        queue: void 0,
        attachedContext
      };
      this.removePendingRequest(sessionResource, requestId);
      await this.cancelCurrentRequestForSession(sessionResource, "queueRunNext");
      let result;
      try {
        result = await this.sendRequest(sessionResource, message, sendOptions);
      } catch (err) {
        this.logService.error("sendPendingRequestImmediately: re-send failed", err);
      }
      if (!result || result.kind === "rejected") {
        this.info("sendPendingRequestImmediately", `Re-send was not accepted (${result?.kind ?? "error"}); restoring pending message to the queue`);
        await this.sendRequest(sessionResource, message, { ...sendOptions, attachedContext, queue: target.kind });
      }
      return;
    }
    const reordered = [
      { requestId: target.request.id, kind: target.kind },
      ...pendingRequests.filter((r2) => r2.request.id !== requestId).map((r2) => ({ requestId: r2.request.id, kind: r2.kind }))
    ];
    this.setPendingRequests(sessionResource, reordered);
    await this.cancelCurrentRequestForSession(sessionResource, "queueRunNext");
    this.processPendingRequests(sessionResource);
  }
  hasSessions() {
    return this._chatSessionStore.hasSessions();
  }
  async transferChatSession(transferredSessionResource, toWorkspace) {
    if (!LocalChatSessionUri.isLocalSession(transferredSessionResource)) {
      throw new Error(`Can only transfer local chat sessions. Invalid session: ${transferredSessionResource}`);
    }
    const model = this._sessionModels.get(transferredSessionResource);
    if (!model) {
      throw new Error(`Failed to transfer session. Unknown session: ${transferredSessionResource}`);
    }
    if (model.initialLocation !== "panel" /* Chat */) {
      throw new Error(`Can only transfer chat sessions located in the Chat view. Session ${transferredSessionResource} has location=${model.initialLocation}`);
    }
    await this._chatSessionStore.storeTransferSession({
      sessionResource: model.sessionResource,
      timestampInMilliseconds: Date.now(),
      toWorkspace
    }, model);
    this.chatTransferService.addWorkspaceToTransferred(toWorkspace);
    this.trace("transferChatSession", `Transferred session ${model.sessionResource} to workspace ${toWorkspace.toString()}`);
  }
  getChatStorageFolder() {
    return this._chatSessionStore.getChatStorageFolder();
  }
  logChatIndex() {
    this._chatSessionStore.logIndex();
  }
  setSessionTitle(sessionResource, title) {
    this._sessionModels.get(sessionResource)?.setCustomTitle(title);
  }
  appendProgress(request2, progress) {
    const model = this._sessionModels.get(request2.session.sessionResource);
    if (!(request2 instanceof ChatRequestModel)) {
      throw new BugIndicatingError("Can only append progress to requests of type ChatRequestModel");
    }
    model?.acceptResponseProgress(request2, progress);
  }
  toLocalSessionId(sessionResource) {
    const localSessionId = LocalChatSessionUri.parseLocalSessionId(sessionResource);
    if (!localSessionId) {
      throw new Error(`Invalid local chat session resource: ${sessionResource}`);
    }
    return localSessionId;
  }
};

ChatService = __decorateClass([
  __decorateParam(0, IStorageService),
  __decorateParam(1, ILogService),
  __decorateParam(2, ITelemetryService),
  __decorateParam(3, IExtensionService),
  __decorateParam(4, IInstantiationService),
  __decorateParam(5, IWorkspaceContextService),
  __decorateParam(6, IChatSlashCommandService),
  __decorateParam(7, IChatAgentService),
  __decorateParam(8, IConfigurationService),
  __decorateParam(9, IChatTransferService),
  __decorateParam(10, IChatSessionsService),
  __decorateParam(11, IMcpService),
  __decorateParam(12, IPromptsService),
  __decorateParam(13, IChatEntitlementService),
  __decorateParam(14, ILanguageModelsService),
  __decorateParam(15, IChatDebugService)
], ChatService);

async function chatModelToChatDetail(model) {
  const title = model.title || localize(12941, null);
  return {
    sessionResource: model.sessionResource,
    title,
    lastMessageDate: model.lastMessageDate,
    timing: model.timing,
    isActive: true,
    stats: await awaitStatsForSession(model),
    lastResponseState: model.lastRequest?.response?.state ?? 0 /* Pending */,
    workingDirectory: model.workingDirectory
  };
}
export { hasDraftInput, backfillRestoredPickerState, backfillTransferredModel, chatModelToChatDetail, serializedChatKey, customizationMigrationHintShownStateKey, CancellableRequest, EMPTY_REFERENCES, EMPTY_TOOL_ENABLEMENT_MAP, ChatService };

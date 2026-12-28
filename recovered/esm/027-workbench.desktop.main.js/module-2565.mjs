// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widgetHosts/editor/chatEditor.ts
import { AbstractEditorWithViewState } from "./module-1090.mjs";
import { ChatEditorInput } from "./module-1111.mjs";
import { $, Dimension, append } from "./module-0075.mjs";
import { clearChatEditor } from "./module-2564.mjs";
import { ServiceCollection } from "./module-0440.mjs";
import { IContextKeyService } from "./module-0089.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { ChatWidget, MIN_LIST_HEIGHT } from "./module-2394.mjs";
import { editorBackground, editorForeground } from "./module-0229.mjs";
import { EDITOR_DRAG_AND_DROP_BACKGROUND } from "./module-0912.mjs";
import { inputBackground } from "./module-0233.mjs";
import { renderIcon } from "./module-0467.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { IChatSessionsService, localChatSessionType } from "./module-0960.mjs";
import { localize } from "./module-0001.mjs";
import { raceCancellationError } from "./module-0036.mjs";
import { setModelPreservingInputTypedWhileLoading } from "./module-0981.mjs";
import { isEqual2 } from "./module-0034.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IThemeService } from "./module-0287.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IStorageService } from "./module-0512.mjs";
import { IChatService } from "./module-0972.mjs";
import { ITextResourceConfigurationService } from "./module-0204.mjs";
import { IEditorService } from "./module-0934.mjs";
import { IEditorGroupsService } from "./module-0933.mjs";
import { createOpenCodeEditorOverflowDomNode, installAllDeChatSessionControls } from "./module-2765.mjs";
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { DisposableStore, toDisposable } from "./module-0012.mjs";
import { autorun } from "./module-0052.mjs";
import { revive } from "./module-0265.mjs";
import { ILanguageModelsService } from "./module-0967.mjs";
import { stringifyEntryWithFallback } from "./module-2499.mjs";
import { buildAiPeerAttachment, recordAiPeerTurnMeta, extractResponseMarkdown } from "./allde-workbench-bridge.mjs";

// Both editor surfaces own a real ChatWidget. Keep input contributions, context
// actions, paste/drop, model configuration and the native send path together.
function createEditorChat(owner, parent, options) {
  parent.classList.add("chat-editor-relative");
  const scope = owner._register(owner.contextKeyService.createScoped(parent));
  if (options?.inBlueprintSlot) {
    scope.createKey("alldeInBlueprintChat", true);
  }
  if (options?.inCollabSlot) {
    scope.createKey("alldeInCollabChat", true);
  }
  const services = owner._register(owner.instantiationService.createChild(new ServiceCollection([IContextKeyService, scope])));
  ChatContextKeys.inChatEditor.bindTo(scope).set(true);
  const widget = owner._register(services.createInstance(ChatWidget, "panel", void 0, {
    autoScroll: mode => mode !== "ask",
    readOnlyBannerAtTop: true, renderFollowups: true, supportsFileReferences: true, enableFind: true,
    rendererOptions: {
      renderTextEditsAsSummary: () => true,
      referencesExpandedWhenEmptyResponse: false,
      progressMessageAtBottomOfResponse: mode => mode !== "ask"
    },
    editorOverflowWidgetsDomNode: createOpenCodeEditorOverflowDomNode(owner, parent),
    enableImplicitContext: true, enableWorkingSet: "explicit", supportsChangingModes: true,
    dndContainer: parent, ...options
  }, {
    listForeground: editorForeground, listBackground: editorBackground,
    overlayBackground: EDITOR_DRAG_AND_DROP_BACKGROUND, inputEditorBackground: inputBackground,
    resultEditorBackground: editorBackground
  }));
  return { widget, scope };
}

// The workflow page lives in a sandboxed iframe. Its only input here is the
// position of a slot; the widget is a workbench-owned sibling, never iframe HTML.
const blueprintEditors = new Map();
const blueprintNodeSessions = new Map();
const goalSubmissions = new Map();
const pendingSlotUiRestore = new Map();
globalThis.__ocBlueprintNodeSessions = blueprintNodeSessions;
const BLUEPRINT_CHAT_STYLE_ID = "allde-blueprint-chat-slot-styles";

function applyPendingSlotUi(widget, key) {
  const saved = key ? pendingSlotUiRestore.get(key) : void 0;
  if (!saved || !widget) return;
  pendingSlotUiRestore.delete(key);
  try {
    const input = widget.inputPart ?? widget.input;
    if (saved.draft && input && !String(input.inputEditor?.getValue?.() || widget.getInput?.() || "").trim()) {
      try { input.setValue?.(saved.draft, false); } catch { try { widget.setInput?.(saved.draft); } catch {} }
    }
    setTimeout(() => {
      try {
        const list = widget.tree ?? widget.list;
        if (!list) return;
        if (saved.atBottom) {
          list.scrollTop = Math.max(0, (list.scrollHeight || 0) - (list.renderHeight || 0));
        } else if (typeof saved.scrollTop === "number" && Number.isFinite(saved.scrollTop)) {
          list.scrollTop = Math.max(0, saved.scrollTop);
        }
      } catch {}
    }, 280);
  } catch {}
}

function ensureBlueprintChatStyles(doc) {
  if (!doc || doc.getElementById(BLUEPRINT_CHAT_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = BLUEPRINT_CHAT_STYLE_ID;
  style.textContent = `
.monaco-workbench .allde-blueprint-input .chat-welcome-view-container,
.monaco-workbench .allde-blueprint-input .chat-getting-started-tip-container {
  display: none !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="goal"] .interactive-session {
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  height: auto !important;
  min-height: 0 !important;
  max-width: none !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="goal"] .interactive-session > .interactive-input-part {
  margin: 0 !important;
  padding: 0 !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="goal"] .interactive-session > .interactive-list,
.monaco-workbench .allde-blueprint-input[data-slot="goal"] .interactive-session > .chat-suggest-next-widget {
  display: none !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="node"] .interactive-session {
  display: flex !important;
  flex-direction: column !important;
  justify-content: flex-start !important;
  height: 100% !important;
  min-height: 100% !important;
  max-width: none !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="node"] .interactive-session > .interactive-list {
  display: block !important;
  flex: 1 1 0 !important;
  min-height: 0 !important;
  position: relative !important;
  overflow: hidden !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="node"] .interactive-session > .chat-suggest-next-widget:empty,
.monaco-workbench .allde-blueprint-input[data-slot="node"] .interactive-session > .chat-suggest-next-widget:not(:has(*)) {
  display: none !important;
}
.monaco-workbench .allde-blueprint-input[data-slot="node"] .interactive-session > .interactive-input-part {
  flex: none !important;
  margin: 0 10px !important;
  padding: 4px 0 8px !important;
}
.monaco-workbench .allde-collab-chat-host .allde-quota-chip {
  display: none !important;
}
`;
  doc.head?.appendChild(style);
}

function selectBlueprintLanguageModel(modelsService, modelSpec) {
  if (!modelsService || !modelSpec?.vendor || !modelSpec?.id) return void 0;
  for (const identifier of modelsService.getLanguageModelIds()) {
    const metadata = modelsService.lookupLanguageModel(identifier);
    if (!metadata || metadata.isUserSelectable === false) continue;
    if (metadata.vendor === modelSpec.vendor && (metadata.id === modelSpec.id || identifier === modelSpec.id)) {
      return { identifier, metadata };
    }
  }
  return void 0;
}

function buildBlueprintOfflineModelStub(modelSpec) {
  if (!modelSpec?.vendor || !modelSpec?.id) return void 0;
  const vendor = String(modelSpec.vendor);
  const rawId = String(modelSpec.id);
  const identifier = rawId.startsWith(vendor + "/") ? rawId : `${vendor}/${rawId}`;
  let name = typeof modelSpec.name === "string" && modelSpec.name.trim() ? modelSpec.name.trim() : "";
  if (!name) {
    const sep = rawId.indexOf("::");
    let tail = sep >= 0 ? rawId.slice(sep + 2) : rawId;
    try { tail = decodeURIComponent(tail); } catch {}
    name = tail || rawId;
  }
  return {
    identifier,
    metadata: {
      extension: { value: "allde.allde", _lower: "allde.allde" },
      name,
      id: rawId,
      vendor,
      version: "1",
      family: rawId,
      maxInputTokens: 128e3,
      maxOutputTokens: 16384,
      isUserSelectable: true,
      isDefaultForLocation: {},
      modelPickerCategory: void 0,
      capabilities: { agentMode: true, toolCalling: true }
    }
  };
}

function describeBlueprintNodeModel(entry, modelsService) {
  const sel = entry?.ref?.object?.inputModel?.state?.get?.()?.selectedModel;
  const meta = sel?.metadata || (sel?.identifier && modelsService ? modelsService.lookupLanguageModel(sel.identifier) : void 0);
  if (meta?.vendor && meta?.id) {
    return { vendor: meta.vendor, id: meta.id, name: meta.name || meta.id };
  }
  return null;
}

async function ensureBlueprintNodeSession(services, spec) {
  const { chat, commands, modelsService } = services;
  const { key, root, config, model, serializedData } = spec;
  const isCollab = spec?.surface === "collab";
  const surface = isCollab ? "collab" : "blueprint";
  const bindCmd = isCollab ? "allde.collab.bindSessionResource" : "allde.blueprint.bindNodeResource";
  const stateCmd = isCollab ? "allde.collab.sessionState" : "allde.blueprint.nodeSessionState";
  const debugOwner = isCollab ? "AllDe#collab" : "AllDe#blueprint";
  let entry = blueprintNodeSessions.get(key);
  let parsedSerialized = null;
  if (typeof serializedData === "string" && serializedData.trim()) {
    try {
      const revived = revive(JSON.parse(serializedData));
      if (revived && typeof revived === "object" && Array.isArray(revived.requests) && revived.requests.length > 0) {
        parsedSerialized = revived;
      }
    } catch {}
  }
  const canHydrateEmpty = Boolean(
    entry &&
    !entry.ref.object.isDisposed &&
    entry.ref.object.getRequests().length === 0 &&
    !entry.ref.object.requestInProgress.get() &&
    parsedSerialized
  );
  if (!entry || entry.ref.object.isDisposed || canHydrateEmpty) {
    const replacedEmpty = canHydrateEmpty;
    entry?.store?.dispose?.();
    let ref;
    if (parsedSerialized) {
      try {
        ref = chat.loadSessionFromData(parsedSerialized, debugOwner, void 0, { temporary: true });
      } catch {}
    }
    if (!ref) {
      ref = chat.startNewLocalSession("panel", { canUseTools: true, temporary: true, debugOwner });
    }
    ref.object._ocTemporaryState = Object.assign(ref.object._ocTemporaryState || {}, isCollab ? { collab: true, key } : { blueprint: true, key });
    const resource = ref.object.sessionResource.toString();
    const subStore = new DisposableStore();
    subStore.add(ref);
    entry = {
      key,
      surface,
      ref,
      resource,
      store: subStore,
      root: "",
      configSig: "",
      modelKey: "",
      emptyPrompt: "",
      canStartEmpty: false,
      lastStateSig: "",
      wasInProgress: false
    };
    blueprintNodeSessions.set(key, entry);
    await commands.executeCommand(bindCmd, { key, resource }).catch(() => {});
    const emitState = (forceExport = false) => {
      if (subStore.isDisposed || blueprintNodeSessions.get(key) !== entry) return;
      const m = entry.ref.object;
      const inProgress = !!m.requestInProgress.get();
      const reqs = m.getRequests();
      const lastReq = reqs.length ? reqs[reqs.length - 1] : void 0;
      const lastResp = lastReq?.response;
      const pendingTokens = [];
      if (lastResp && !lastResp.isComplete && Array.isArray(lastResp.response?.value)) {
        lastResp.response.value.forEach((p, idx) => {
          if (!p) return;
          if ((p.kind === "questionCarousel" || p.kind === "confirmation" || p.kind === "planReview") && !p.isUsed) {
            pendingTokens.push(`${p.kind}:${p.resolveId || p.id || idx}`);
          } else if ((p.kind === "elicitation2" || p.kind === "elicitation") && p.state?.get?.() === "pending") {
            pendingTokens.push(`${p.kind}:${p.id || idx}`);
          } else if (p.kind === "toolInvocation") {
            const st = p.state?.get?.()?.type;
            if (st === 1 || st === 3 || st === 6) pendingTokens.push(`tool:${p.toolCallId || idx}:${st}`);
          }
        });
      }
      const hasLiveWait = Boolean(lastResp && !lastResp.isComplete && (
        lastResp.isPendingConfirmation?.get?.() || pendingTokens.length > 0
      ));
      const needsInput = !!m.requestNeedsInput.get() || hasLiveWait;
      const requestCount = reqs.length;
      const currentModel = describeBlueprintNodeModel(entry, modelsService);
      const justCompleted = entry.wasInProgress && !inProgress;
      entry.wasInProgress = inProgress;
      const sig = JSON.stringify([inProgress, needsInput, pendingTokens.join(","), requestCount, currentModel?.vendor || "", currentModel?.id || ""]);
      if (sig === entry.lastStateSig && !forceExport && !justCompleted) return;
      entry.lastStateSig = sig;
      let exportedData;
      let cleared = false;
      if (!inProgress && requestCount > 0 && (justCompleted || forceExport)) {
        try {
          exportedData = stringifyEntryWithFallback(m.toJSON());
        } catch {}
      } else if (!inProgress && requestCount === 0 && forceExport) {
        cleared = true;
      }
      void commands.executeCommand(stateCmd, {
        key,
        resource,
        inProgress,
        needsInput,
        requestCount,
        model: currentModel,
        ...(cleared ? { cleared: true } : {}),
        ...(exportedData ? { serializedData: exportedData } : {})
      }).catch(() => {});
    };
    subStore.add(autorun((reader) => {
      entry.ref.object.requestInProgress.read(reader);
      entry.ref.object.requestNeedsInput.read(reader);
      entry.ref.object.inputModel.state.read(reader);
      const reqs = entry.ref.object.getRequests();
      const lastResp = reqs.length ? reqs[reqs.length - 1]?.response : void 0;
      lastResp?.isPendingConfirmation?.read?.(reader);
      emitState(false);
    }));
    subStore.add(entry.ref.object.onDidChange((ev) => emitState(ev?.kind === "completedRequest" || ev?.kind === "removeRequest" || ev?.kind === "changedRequest")));
    if (replacedEmpty) {
      for (const host of blueprintEditors.values()) host.rebindResetNode?.(key, entry);
    }
  } else {
    await commands.executeCommand(bindCmd, { key, resource: entry.resource }).catch(() => {});
  }
  if (!isCollab && root && entry.root !== root) {
    entry.root = root;
    await commands.executeCommand("allde.chat.webWorkspace", { action: "set", sessionResource: entry.resource, entry: { kind: "folder", path: root } }).catch(() => {});
  } else if (isCollab && spec.legacyRoot && entry.ref.object.getRequests().length > 0 && !globalThis.__ocHasCollabSessionWorkspace?.(key) && entry.root !== spec.legacyRoot) {
    entry.root = spec.legacyRoot;
    await commands.executeCommand("allde.chat.webWorkspace", { action: "set", sessionResource: entry.resource, entry: { kind: "folder", path: spec.legacyRoot } }).catch(() => {});
  }
  if (config) {
    const cfgSig = JSON.stringify(config);
    if (entry.configSig !== cfgSig) {
      entry.configSig = cfgSig;
      await commands.executeCommand("allde.chat.sessionConfig", { op: "set", sessionResource: entry.resource, patch: config }).catch(() => {});
    }
  }
  if (model?.vendor && model?.id && entry.modelKey !== model.vendor + ":" + model.id && !entry.ref.object.requestInProgress.get()) {
    if (!modelsService.hasResolvedVendor?.(model.vendor)) {
      try { await modelsService.selectLanguageModels?.({ vendor: model.vendor }); } catch {}
    }
    const selected = selectBlueprintLanguageModel(modelsService, model) ?? buildBlueprintOfflineModelStub(model);
    if (selected) {
      entry.ref.object.inputModel.setState({ selectedModel: selected, mode: { kind: "agent", id: "agent" }, ...(spec.modelConfig ? { modelConfiguration: spec.modelConfig } : {}) });
      entry.modelKey = model.vendor + ":" + model.id;
    }
  }
  if (typeof spec.emptyPrompt === "string") entry.emptyPrompt = spec.emptyPrompt;
  if (spec.canStartEmpty !== void 0) {
    entry.canStartEmpty = !!spec.canStartEmpty;
    entry.ref.object.setOcBlueprintCanStartEmpty?.(entry.canStartEmpty);
  }
  return entry;
}

function disposeBlueprintNodeSession(key) {
  const entry = blueprintNodeSessions.get(key);
  if (!entry) return false;
  blueprintNodeSessions.delete(key);
  entry.ref.object.setOcBlueprintCanStartEmpty?.(false);
  entry.store.dispose();
  return true;
}

// slot-anchor-20261224: 槽位带像素边距时按「左/上像素 + 到右/下边的像素」定位：网页视图被拉宽拉窄（拖编辑器分栏、窗口缩放）时
// 原生对话跟网页里的布局同一帧变化，不用等网页把新位置发回来；没带像素时仍按比例
function blueprintSlotRect(box) {
  const px = box && box.px;
  if (px && [px.l, px.t, px.r, px.b].every(Number.isFinite)) {
    return { left: px.l + "px", top: px.t + "px", width: `calc(100% - ${px.l + px.r}px)`, height: `calc(100% - ${px.t + px.b}px)` };
  }
  return { left: box.left * 100 + "%", top: box.top * 100 + "%", width: box.width * 100 + "%", height: box.height * 100 + "%" };
}

function buildBlueprintSlotClipPath(box) {
  const ct = Math.max(0, Math.min(1, Number(box.clipTop) || 0)) * 100;
  const cb = Math.max(0, Math.min(1, Number(box.clipBottom) || 0)) * 100;
  const y0 = ct;
  const y1 = Math.max(y0, 100 - cb);
  const rawCutouts = Array.isArray(box.cutouts) ? box.cutouts : [];
  const holes = [];
  for (const c of rawCutouts) {
    if (!c || typeof c !== "object") continue;
    const x1 = Math.max(0, Math.min(100, Number(c.l) * 100));
    const cy1 = Math.max(y0, Math.min(y1, Number(c.t) * 100));
    const x2 = Math.max(0, Math.min(100, Number(c.r) * 100));
    const cy2 = Math.max(y0, Math.min(y1, Number(c.b) * 100));
    if (Number.isFinite(x1) && Number.isFinite(cy1) && Number.isFinite(x2) && Number.isFinite(cy2) && x2 > x1 && cy2 > cy1) {
      const rxRaw = Number(c.rx) * 100;
      const ryRaw = Number(c.ry) * 100;
      const rx = Number.isFinite(rxRaw) && rxRaw > 0 ? Math.min(rxRaw, (x2 - x1) / 2) : 0;
      const ry = Number.isFinite(ryRaw) && ryRaw > 0 ? Math.min(ryRaw, (cy2 - cy1) / 2) : 0;
      const rc = c.rc == null ? 15 : (Number(c.rc) | 0);
      holes.push([x1, cy1, x2, cy2, rx, ry, rc]);
    }
  }
  if (!holes.length) {
    return `inset(${ct}% 0 ${cb}% 0)`;
  }
  const y0s = y0.toFixed(3), y1s = y1.toFixed(3);
  const pts = [`0% ${y0s}%`, `100% ${y0s}%`, `100% ${y1s}%`, `0% ${y1s}%`, `0% ${y0s}%`];
  const fmt = (x, y) => `${x.toFixed(3)}% ${y.toFixed(3)}%`;
  const pushArc = (cx, cy, rx, ry, a0, a1) => {
    for (let i = 0; i <= 4; i++) {
      const a = a0 + (a1 - a0) * (i / 4);
      pts.push(fmt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry));
    }
  };
  for (const [x1, cy1, x2, cy2, rx, ry, rc] of holes) {
    if (rx > 0 && ry > 0 && rc) {
      const startIdx = pts.length;
      if (rc & 1) pushArc(x1 + rx, cy1 + ry, rx, ry, Math.PI, Math.PI * 1.5);
      else pts.push(fmt(x1, cy1));
      if (rc & 2) pushArc(x2 - rx, cy1 + ry, rx, ry, -Math.PI * 0.5, 0);
      else pts.push(fmt(x2, cy1));
      if (rc & 4) pushArc(x2 - rx, cy2 - ry, rx, ry, 0, Math.PI * 0.5);
      else pts.push(fmt(x2, cy2));
      if (rc & 8) pushArc(x1 + rx, cy2 - ry, rx, ry, Math.PI * 0.5, Math.PI);
      else pts.push(fmt(x1, cy2));
      pts.push(pts[startIdx], `0% ${y0s}%`);
    } else {
      const x1s = x1.toFixed(3), y1h = cy1.toFixed(3), x2s = x2.toFixed(3), y2h = cy2.toFixed(3);
      pts.push(`${x1s}% ${y1h}%`, `${x2s}% ${y1h}%`, `${x2s}% ${y2h}%`, `${x1s}% ${y2h}%`, `${x1s}% ${y1h}%`, `0% ${y0s}%`);
    }
  }
  return `polygon(evenodd, ${pts.join(", ")})`;
}

function findBlueprintWebview(accessor, panelKey) {
  const editorService = accessor.get(IEditorService);
  const targetViewType = "mainThreadWebview-" + (typeof panelKey === "string" && panelKey ? panelKey : "allde.workflows");
  const visiblePane = editorService.visibleEditorPanes.find(p => p.input?.viewType === targetViewType);
  if (visiblePane?.input?.webview && !visiblePane.input.webview.isDisposed) return visiblePane.input.webview;
  for (const ed of editorService.editors || []) {
    if (ed?.viewType === targetViewType && ed.webview && !ed.webview.isDisposed) {
      return ed.webview;
    }
  }
  if (!panelKey || panelKey === "allde.workflows") {
    for (const wv of blueprintEditors.keys()) {
      if (wv && !wv.isDisposed) return wv;
    }
  }
  return undefined;
}

function mountBlueprintEditor(accessor, webview, mountOpts) {
  const isCollabPanel = mountOpts?.surface === "collab";
  const store = new DisposableStore();
  const owner = {
    instantiationService: accessor.get(IInstantiationService),
    contextKeyService: accessor.get(IContextKeyService),
    _register: value => store.add(value)
  };
  const chat = accessor.get(IChatService), commands = accessor.get(ICommandService), modelsService = accessor.get(ILanguageModelsService), editorService = accessor.get(IEditorService);
  const nodeServices = { chat, commands, modelsService };
  const host = append(webview.container, $(".allde-blueprint-input"));
  if (isCollabPanel) host.classList.add("allde-collab-chat-host");
  host.style.cssText = "position:absolute;z-index:2;display:none;overflow:hidden;pointer-events:auto;background:transparent";
  store.add(toDisposable(() => { host.remove(); blueprintEditors.delete(webview); }));
  store.add(webview.onDidDispose(() => store.dispose()));
  const goalDrafts = new Map();
  const nodeDrafts = new Map();
  let active, visible = false, wantVisible = false, lastModalBlocked = false, focusAfterBind = false, layoutSeq = 0;
  let lastFitW = 0, lastFitH = 0, lastFitDraft = null, lastFitSlot = "";
  const isWebviewVisible = () => !webview.isDisposed && editorService.visibleEditorPanes.some(p => p.input?.webview === webview);
  try {
    const { widget } = createEditorChat(owner, host, {
      inBlueprintSlot: !isCollabPanel,
      inCollabSlot: isCollabPanel,
      isolateDraft: true,
      clear: () => { widget.setInput(""); widget.attachmentModel.clear(); },
      // Goal slot creates the blueprint project; node slot runs natively on ChatWidget!
      submitHandler: async (inputValue2, _modeKind, attachedContext2, _isVoice, options3) => {
        if (!visible || !active?.bound || active.ref.object !== widget.viewModel?.model) return true;
        if (active.slot === "goal") {
          const rawText = widget.getInput();
          const curModel = widget.input.currentLanguageModel;
          active.submitted = { text: rawText, attachments: [...widget.attachmentModel.attachments] };
          goalSubmissions.set(active.resource, {
            text: rawText,
            attachedContext: [...(attachedContext2 || [])],
            modelIdentifier: curModel,
            modelConfig: curModel ? widget.input.getModelConfiguration(curModel) : void 0
          });
          return false;
        }
        const rawText = widget.getInput();
        const isEmpty = !String(inputValue2 || rawText || "").trim() && !(attachedContext2?.length || widget.attachmentModel.attachments.length);
        if (isEmpty && active.nodeEntry?.canStartEmpty && active.nodeEntry.emptyPrompt && !active.ref.object.requestInProgress.get() && !widget.viewModel?.editing && !options3?.preserveInput) {
          if (options3 && typeof options3 === "object") {
            options3.overrideQueryText = active.nodeEntry.emptyPrompt;
            options3.noCommandDetection = true;
            options3.storeToHistory = false;
          }
        }
        if (isCollabPanel && !isEmpty && Array.isArray(active.pinnedMentions) && active.pinnedMentions.length && !widget.viewModel?.editing && !options3?.preserveInput) {
          const baseText = String(options3?.overrideQueryText ?? inputValue2 ?? rawText ?? "");
          const missing = active.pinnedMentions.filter((name) => {
            const esc = String(name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            return !new RegExp(`(^|\\s)@${esc}(?=$|[\\s,，。.:：;；!！?？])`).test(baseText);
          });
          if (missing.length && options3 && typeof options3 === "object") {
            const prefix = missing.map((n) => "@" + n).join(" ");
            options3.overrideQueryText = baseText.trim() ? `${prefix} ${baseText.trimStart()}` : prefix;
          }
        }
        return false;
      }
    });
    ensureBlueprintChatStyles(host.ownerDocument);
    widget.render(host);
    // Never show the full-screen Copilot/AllDe welcome splash inside Blueprint slots.
    widget.welcomeMessageContainer.style.setProperty("display", "none", "important");
    widget.welcomeMessageContainer.style.setProperty("position", "absolute", "important");
    widget.welcomeMessageContainer.style.setProperty("visibility", "hidden", "important");
    widget.input.options.suppressModelPersistence = true;
    const controls = installAllDeChatSessionControls(owner, widget, host, { hidePersona: isCollabPanel, collabConfig: isCollabPanel ? { getKey: () => active?.key } : void 0 });
    if (!isCollabPanel) controls.ocSessionStarted = resource => !!(resource ?? widget.viewModel?.sessionResource);
    const setListVisible = (showList) => {
      if (showList) {
        widget.listContainer.style.setProperty("display", "block", "important");
        widget.listContainer.style.removeProperty("position");
        widget.listContainer.style.removeProperty("visibility");
      } else {
        if (widget.listContainer) {
          widget.listContainer.style.setProperty("display", "none", "important");
          widget.listContainer.style.setProperty("position", "absolute", "important");
          widget.listContainer.style.setProperty("visibility", "hidden", "important");
        }
      }
    };
    const fitInput = () => {
      if (!visible || store.isDisposed) return;
      const { clientHeight: height, clientWidth: width } = host;
      if (!height || !width) {
        scheduleFit();
        return;
      }
      const slot = host.dataset.slot || "";
      if (width !== lastFitW || height !== lastFitH || active !== lastFitDraft || slot !== lastFitSlot) {
        // slot-resize-fast-20261224: 同一会话只是宽度变了（拖动分隔条）只重新 layout，不再整表重渲染，拖动才能跟手；
        // 换会话/换槽位、高度变化或从 0 尺寸恢复时仍按 86bdd782 整表重渲染，避免列表折叠、输入框置顶
        const sizeOnly = active === lastFitDraft && slot === lastFitSlot && lastFitW > 0 && lastFitH > 0 && height === lastFitH;
        lastFitW = width; lastFitH = height; lastFitDraft = active; lastFitSlot = slot;
        widget.setInputPartMaxHeightOverride(slot === "node" ? void 0 : Math.max(height, 260) + MIN_LIST_HEIGHT);
        widget.layout(height, width);
        if (slot === "node" && !sizeOnly) {
          widget.onDidChangeItems?.(true);
          widget.layout(height, width);
        }
      }
      host.style.removeProperty("visibility");
      if (focusAfterBind && active?.bound) {
        focusAfterBind = false;
        widget.focusInput();
      }
    };
    const win = host.ownerDocument.defaultView;
    let fitFrame;
    const scheduleFit = () => {
      if (!visible || fitFrame !== undefined) return;
      fitFrame = win.requestAnimationFrame(() => {
        fitFrame = undefined;
        fitInput();
      });
    };
    const resize = new ResizeObserver(scheduleFit);
    resize.observe(host);
    if (webview.container) resize.observe(webview.container);
    const inputResize = new ResizeObserver(() => {
      if (!visible || store.isDisposed || host.dataset.slot !== "node") return;
      lastFitH = 0;
      scheduleFit();
    });
    if (widget.inputPart?.element) inputResize.observe(widget.inputPart.element);
    if (widget.listContainer) inputResize.observe(widget.listContainer);
    const syncHostVisibility = () => {
      if (store.isDisposed) return;
      const wasVisible = visible;
      const show = wantVisible && isWebviewVisible();
      visible = show;
      if (show) {
        host.style.display = "block";
        host.style.pointerEvents = lastModalBlocked ? "none" : "auto";
        widget.setVisible(true);
        if (host.clientWidth && host.clientHeight) {
          if (!wasVisible && host.clientWidth === lastFitW && host.clientHeight === lastFitH && active === lastFitDraft && (host.dataset.slot || "") === lastFitSlot) {
            widget.layout(host.clientHeight, host.clientWidth);
            host.style.removeProperty("visibility");
          } else {
            fitInput();
          }
        } else {
          lastFitW = lastFitH = 0;
          scheduleFit();
        }
      } else {
        host.style.display = "none";
        host.style.pointerEvents = "none";
        widget.setVisible(false);
      }
    };
    store.add(editorService.onDidVisibleEditorsChange(syncHostVisibility));
    store.add(editorService.onDidActiveEditorChange(syncHostVisibility));
    store.add(toDisposable(() => {
      resize.disconnect();
      inputResize.disconnect();
      if (fitFrame !== undefined) win.cancelAnimationFrame(fitFrame);
    }));
    const hide = () => {
      wantVisible = false;
      visible = false;
      focusAfterBind = false;
      widget.setVisible(false);
      host.style.display = "none";
      host.style.pointerEvents = "none";
    };
    const syncCollabPinnedMentions = (draftObj, nextMentions, prevMentions) => {
      if (!isCollabPanel) return;
      const cur = typeof widget.getInput === "function" ? String(widget.getInput() ?? "") : "";
      const known = [...new Set([...(Array.isArray(prevMentions) ? prevMentions : []), ...nextMentions].map((s) => String(s || "").trim()).filter(Boolean))];
      let rest = cur;
      if (known.length) {
        const sorted = [...known].sort((a, b) => b.length - a.length);
        let changed = true;
        while (changed) {
          changed = false;
          for (const name of sorted) {
            const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            const m = rest.match(new RegExp(`^\\s*@${esc}(?:\\s+|$)`));
            if (m) {
              rest = rest.slice(m[0].length);
              changed = true;
              break;
            }
          }
        }
      }
      const prefix = nextMentions.length ? nextMentions.map((n) => "@" + n).join(" ") + " " : "";
      const nextVal = rest.trim() ? `${prefix}${rest}` : prefix;
      if (nextVal !== cur) {
        widget.setInput(nextVal);
        const edModel = widget.inputEditor?.getModel?.();
        if (edModel) {
          const lastLine = edModel.getLineCount();
          const lastCol = edModel.getLineMaxColumn(lastLine);
          widget.inputEditor.setPosition({ lineNumber: lastLine, column: lastCol });
        }
      }
      draftObj.pinnedMentions = nextMentions;
      draftObj.pinnedSig = nextMentions.join("\u0000");
    };
    const layout = async spec => {
      const mySeq = ++layoutSeq;
      if (!spec?.box) { hide(); return; }
      const { key, box, root, model, config } = spec;
      if (![box.left, box.top, box.width, box.height, box.clipTop, box.clipBottom].every(Number.isFinite) || box.width <= 0 || box.height <= 0) { hide(); return; }
      const isNode = spec.surface === "collab" || !!root;
      const targetSlot = isNode ? "node" : "goal";
      const nextPlaceholder = typeof spec.placeholder === "string" && spec.placeholder
        ? spec.placeholder
        : (isNode ? "输入消息、@引用上下文，或直接回车…" : "描述蓝图目标，或添加上下文…");
      const nextPinnedMentions = isCollabPanel && Array.isArray(spec.pinnedMentions)
        ? spec.pinnedMentions.map((s) => String(s || "").trim()).filter(Boolean)
        : [];
      const nextPinnedSig = nextPinnedMentions.join("\u0000");
      // Fast synchronous path for pure geometry / cutout / modalBlocked updates on the already-active session.
      // Avoids an async executeCommand round-trip so webview hover tooltips and menus never clip or lag.
      if (isNode && active && active.slot === "node" && active.key === key && active.bound
        && active.ref === blueprintNodeSessions.get(key)?.ref
        && widget.viewModel?.model === active.ref.object
        && active.placeholder === nextPlaceholder
        && (!isCollabPanel || active.pinnedSig === nextPinnedSig)
        && (!root || active.nodeEntry?.root === root)
        && (!config || active.nodeEntry?.configSig === JSON.stringify(config))
        && (!model?.vendor || !model?.id || active.nodeEntry?.modelKey === model.vendor + ":" + model.id)
        && (spec.emptyPrompt === void 0 || active.nodeEntry?.emptyPrompt === spec.emptyPrompt)
        && (spec.canStartEmpty === void 0 || active.nodeEntry?.canStartEmpty === !!spec.canStartEmpty)) {
        const wasVisible = visible;
        wantVisible = true;
        lastModalBlocked = !!spec.modalBlocked;
        if (spec.focus) focusAfterBind = true;
        const paneVisible = isWebviewVisible();
        Object.assign(host.style, {
          display: paneVisible ? "block" : "none",
          ...blueprintSlotRect(box),
          overflow: "hidden",
          pointerEvents: (paneVisible && !lastModalBlocked) ? "auto" : "none",
          background: "var(--vscode-editor-background)",
          clipPath: buildBlueprintSlotClipPath(box)
        });
        host.style.removeProperty("visibility");
        host.dataset.slot = "node";
        visible = paneVisible;
        widget.setVisible(paneVisible);
        if (host.clientWidth && host.clientHeight) {
          if (!wasVisible && paneVisible && host.clientWidth === lastFitW && host.clientHeight === lastFitH && active === lastFitDraft && (host.dataset.slot || "") === lastFitSlot) {
            widget.layout(host.clientHeight, host.clientWidth);
          }
          fitInput();
        } else scheduleFit();
        if (wantVisible && !paneVisible) win.requestAnimationFrame(syncHostVisibility);
        return active.resource;
      }
      // slot-geometry-20261224: 只带位置的轻量请求走不了快速路径时直接退回，由扩展补发完整请求（不在这里用缺数据的 spec 建会话）
      if (spec.geometryOnly) return void 0;
      if (host.dataset.slot && host.dataset.slot !== targetSlot) {
        host.style.display = "none";
      }
      let draft;
      if (isNode) {
        const nodeEntry = await ensureBlueprintNodeSession(nodeServices, spec);
        if (store.isDisposed || mySeq !== layoutSeq) return;
        const cached = nodeDrafts.get(key);
        draft = cached && cached.ref === nodeEntry.ref
          ? cached
          : { slot: "node", key, ref: nodeEntry.ref, resource: nodeEntry.resource, nodeEntry, bound: true, placeholder: "" };
        nodeDrafts.set(key, draft);
      } else {
        draft = goalDrafts.get(key);
        if (!draft) {
          const ref = store.add(chat.startNewLocalSession("panel", { canUseTools: true, temporary: true, debugOwner: "AllDe#blueprintGoal" }));
          if (ref.object._ocTemporaryState && typeof ref.object._ocTemporaryState === "object") {
            ref.object._ocTemporaryState.blueprint = true;
          }
          draft = { slot: "goal", key, ref, resource: ref.object.sessionResource.toString(), bound: true, placeholder: "" };
          goalDrafts.set(key, draft);
        }
      }
      if (store.isDisposed || mySeq !== layoutSeq) return;
      if (isNode) {
        const holders = [...blueprintEditors.values()].filter(o => o !== entry && o.getActive?.()?.key === key);
        if (!spec.focus && holders.some(o => o.isShown?.())) { hide(); return void 0; }
        for (const o of holders) o.release?.(key);
        if (active === draft && widget.viewModel?.model !== draft.ref.object) active = undefined;
      }
      draft.bound = true;
      wantVisible = true;
      lastModalBlocked = !!spec.modalBlocked;
      const paneVisible = isWebviewVisible();
      const needsGoalClip = !isNode && (
        (Array.isArray(box.cutouts) && box.cutouts.length > 0) ||
        Number(box.clipTop) > 0 ||
        Number(box.clipBottom) > 0
      );
      Object.assign(host.style, {
        display: paneVisible ? "block" : "none",
        ...blueprintSlotRect(box),
        overflow: isNode ? "hidden" : "visible",
        pointerEvents: (paneVisible && !lastModalBlocked) ? "auto" : "none",
        background: isNode ? "var(--vscode-editor-background)" : "transparent",
        clipPath: (isNode || needsGoalClip) ? buildBlueprintSlotClipPath(box) : "none"
      });
      host.style.removeProperty("visibility");
      host.dataset.slot = isNode ? "node" : "goal";
      setListVisible(isNode);
      widget.container.style.setProperty("justify-content", "flex-start", "important");
      widget.container.style.height = isNode ? "100%" : "";
      widget.container.style.minHeight = isNode ? "100%" : "";
      if (isNode) {
        widget.inputPart.element.style.setProperty("margin-top", "0", "important");
      } else {
        widget.inputPart.element.style.setProperty("margin-top", "0", "important");
        widget.inputPart.element.style.setProperty("margin-bottom", "0", "important");
      }
      visible = paneVisible;
      focusAfterBind ||= !!spec.focus;
      widget.setVisible(paneVisible);
      if (active !== draft) {
        if (active) {
          widget.inputPart.flushInputStateToModel();
          active.submitted = undefined;
        }
        active = draft;
        widget.setModel(draft.ref.object);
        if (Array.isArray(spec.keep)) {
          for (const [oldKey, old] of goalDrafts) if (old !== active && !spec.keep.includes(oldKey)) {
            goalDrafts.delete(oldKey);
            goalSubmissions.delete(old.resource);
            store.delete(old.ref);
          }
          const keepSurface = spec.surface === "collab" ? "collab" : "blueprint";
          for (const [oldKey, oldEntry] of blueprintNodeSessions) if (oldEntry !== draft.nodeEntry && oldEntry.surface === keepSurface && !spec.keep.includes(oldKey) && !oldEntry.ref.object.requestInProgress.get()) {
            disposeBlueprintNodeSession(oldKey);
          }
        }
        draft.placeholder = nextPlaceholder;
        widget.setInputPlaceholder(nextPlaceholder);
        widget.inputEditor?.updateOptions?.({ placeholder: nextPlaceholder });
        if (isCollabPanel) {
          if (draft.pinnedSig !== nextPinnedSig) {
            syncCollabPinnedMentions(draft, nextPinnedMentions, draft.pinnedMentions);
          } else {
            draft.pinnedMentions = nextPinnedMentions;
            draft.pinnedSig = nextPinnedSig;
          }
        }
        controls.ocMountInputChips();
        controls.ocRefreshWorkspaceUi(true);
        applyPendingSlotUi(widget, key);
      } else {
        if (draft.placeholder !== nextPlaceholder) {
          draft.placeholder = nextPlaceholder;
          widget.setInputPlaceholder(nextPlaceholder);
          widget.inputEditor?.updateOptions?.({ placeholder: nextPlaceholder });
        }
        if (isCollabPanel && draft.pinnedSig !== nextPinnedSig) {
          syncCollabPinnedMentions(draft, nextPinnedMentions, draft.pinnedMentions);
        }
      }
      if (model && draft.model !== model.vendor + ":" + model.id && !draft.ref.object.requestInProgress.get()) {
        const selected = widget.input.getModels().find(m => m.metadata.vendor === model.vendor && m.metadata.id === model.id) ?? buildBlueprintOfflineModelStub(model);
        if (selected) {
          widget.input.setCurrentLanguageModel(selected, false, false);
          draft.model = model.vendor + ":" + model.id;
        }
      }
      if (host.clientWidth && host.clientHeight) fitInput();
      else scheduleFit();
      if (wantVisible && !paneVisible) {
        win.requestAnimationFrame(syncHostVisibility);
      }
      return draft.resource;
    };
    const entry = {
      layout, hide,
      widget,
      getActive() { return active; },
      isShown() { return visible && wantVisible; },
      release(key) {
        if (!active || active.key !== key) return;
        try { widget.inputPart.flushInputStateToModel(); } catch {}
        active.bound = false;
        active = undefined;
        widget.setModel(void 0);
        hide();
      },
      rebindResetNode(key, newEntry) {
        nodeDrafts.delete(key);
        if (!active || active.slot !== "node" || active.key !== key) return;
        const nextDraft = { slot: "node", key, ref: newEntry.ref, resource: newEntry.resource, nodeEntry: newEntry, bound: true, placeholder: active.placeholder };
        nodeDrafts.set(key, nextDraft);
        active = nextDraft;
        widget.setModel(newEntry.ref.object);
        controls.ocMountInputChips();
        controls.ocRefreshWorkspaceUi(true);
        if (visible) fitInput();
      },
      restore(resource) {
        if (active?.resource !== resource || !active?.submitted || widget.viewModel?.model !== active.ref.object) return;
        const { text, attachments } = active.submitted;
        active.submitted = undefined;
        goalSubmissions.delete(resource);
        if (widget.getInput() || widget.attachmentModel.attachments.length) return;
        if (text) widget.setInput(text);
        if (attachments.length) widget.attachmentModel.clearAndSetContext(...attachments);
      },
      bind(resource) {
        if (!wantVisible || active?.resource !== resource) return false;
        active.bound = true;
        if (visible && (host.style.visibility === "hidden" || focusAfterBind)) fitInput();
        return true;
      },
      async submit(resource) {
        if (!visible || !active?.bound || active.resource !== resource || widget.viewModel?.model !== active.ref.object) return false;
        await widget.acceptInput(void 0, { noCommandDetection: true });
        return true;
      }
    };
    blueprintEditors.set(webview, entry);
    return entry;
  } catch (err) { store.dispose(); throw err; }
}
CommandsRegistry.registerCommand("allde.chat.blueprintNodeSession", async (accessor, spec) => {
  if (!spec || typeof spec !== "object") return null;
  const chat = accessor.get(IChatService);
  const commands = accessor.get(ICommandService);
  const modelsService = accessor.get(ILanguageModelsService);
  const storage = accessor.get(IStorageService);
  const nodeServices = { chat, commands, modelsService };
  if (spec.op === "ensure") {
    const entry = await ensureBlueprintNodeSession(nodeServices, spec);
    return {
      resource: entry.resource,
      requestCount: entry.ref.object.getRequests().length,
      inProgress: !!entry.ref.object.requestInProgress.get(),
      needsInput: !!entry.ref.object.requestNeedsInput.get(),
      model: describeBlueprintNodeModel(entry, modelsService)
    };
  }
  if (spec.op === "send") {
    const entry = await ensureBlueprintNodeSession(nodeServices, spec);
    const goalSub = spec.fromGoalResource ? goalSubmissions.get(spec.fromGoalResource) : null;
    if (spec.fromGoalResource) goalSubmissions.delete(spec.fromGoalResource);
    if (spec.cancelCurrent && entry.ref.object.requestInProgress.get()) {
      await chat.cancelCurrentRequestForSession(entry.ref.object.sessionResource, "blueprintSend");
      for (let w = 0; w < 12 && entry.ref.object.requestInProgress.get(); w++) {
        await new Promise((r) => setTimeout(r, 25));
      }
    }
    const promptText = String(spec.prompt ?? "").trim();
    if (!promptText) return { ok: false };
    if (spec.model?.vendor && !modelsService.hasResolvedVendor?.(spec.model.vendor)) {
      try { await modelsService.selectLanguageModels?.({ vendor: spec.model.vendor }); } catch {}
    }
    const selected = selectBlueprintLanguageModel(modelsService, spec.model) ?? buildBlueprintOfflineModelStub(spec.model);
    const modelId = goalSub?.modelIdentifier || selected?.identifier || entry.ref.object.inputModel.state.get()?.selectedModel?.identifier;
    const modelConfig = goalSub?.modelConfig || spec.modelConfig || (modelId ? entry.ref.object.inputModel.state.get()?.modelConfiguration : void 0);
    const attachedContext = [...(goalSub?.attachedContext || [])];
    const peerAttachment = buildAiPeerAttachment(spec.peerMeta);
    if (peerAttachment) {
      recordAiPeerTurnMeta(storage, entry.resource, "", promptText, spec.peerMeta);
      attachedContext.push(peerAttachment);
    }
    const beforeCount = entry.ref.object.getRequests().length;
    const stillInProgress = entry.ref.object.requestInProgress.get() || entry.ref.object.hasActiveRequest?.get?.();
    const sent = await chat.sendRequest(entry.ref.object.sessionResource, promptText, {
      ...(modelId ? { userSelectedModelId: modelId } : {}),
      ...(modelConfig ? { userSelectedModelConfiguration: modelConfig } : {}),
      ...(attachedContext.length ? { attachedContext } : {}),
      ...(spec.isSystemInitiated ? { isSystemInitiated: true } : {}),
      ...(stillInProgress ? { queue: spec.queue === "queued" ? "queued" : "steering" } : {}),
      location: "panel",
      modeInfo: { isBuiltin: true, telemetryModeId: "agent", kind: "agent" },
      parserContext: { mode: "agent" }
    });
    if (!sent || sent.kind === "rejected") {
      throw new Error(sent?.reason || "无法向蓝图节点发送消息。");
    }
    const newReq = entry.ref.object.getRequests().at(-1);
    if (spec.peerMeta && newReq?.id) {
      recordAiPeerTurnMeta(storage, entry.resource, newReq.id, promptText, spec.peerMeta);
    }
    if (spec.waitForReply) {
      if (sent.data?.responseCompletePromise) {
        await sent.data.responseCompletePromise;
      } else {
        const deadline = Date.now() + (Number(spec.timeoutMs) || 10 * 60 * 1000);
        while (Date.now() < deadline) {
          if (!entry.ref.object.requestInProgress.get() && entry.ref.object.getRequests().length > beforeCount) break;
          await new Promise((r) => setTimeout(r, 120));
        }
      }
      const finalReq = (newReq?.id && entry.ref.object.getRequests().find((r) => r.id === newReq.id)) || entry.ref.object.getRequests().at(-1);
      return { ok: true, resource: entry.resource, reply: extractResponseMarkdown(finalReq) };
    }
    return { ok: true, resource: entry.resource };
  }
  if (spec.op === "cancel") {
    const entry = blueprintNodeSessions.get(spec.key);
    if (!entry) return false;
    await chat.cancelCurrentRequestForSession(entry.ref.object.sessionResource, "blueprintPause");
    return true;
  }
  if (spec.op === "reset") {
    const oldEntry = blueprintNodeSessions.get(spec.key);
    if (oldEntry && oldEntry.ref.object.requestInProgress.get()) {
      await chat.cancelCurrentRequestForSession(oldEntry.ref.object.sessionResource, "blueprintReset").catch(() => {});
    }
    if (spec.clearConfig && typeof spec.key === "string" && spec.key.startsWith("collab:")) {
      globalThis.__ocClearCollabSessionState?.(spec.key);
    }
    disposeBlueprintNodeSession(spec.key);
    if (spec.recreate && (spec.root || spec.surface === "collab")) {
      const fresh = await ensureBlueprintNodeSession(nodeServices, { ...spec, serializedData: spec.serializedData });
      for (const host of blueprintEditors.values()) host.rebindResetNode(spec.key, fresh);
      return { resource: fresh.resource };
    }
    return true;
  }
  if (spec.op === "dispose") {
    const keys = Array.isArray(spec.keys) ? spec.keys : spec.key ? [spec.key] : [];
    for (const k of keys) {
      const e = blueprintNodeSessions.get(k);
      if (e && e.ref.object.requestInProgress.get()) {
        await chat.cancelCurrentRequestForSession(e.ref.object.sessionResource, "blueprintDispose").catch(() => {});
      }
      if (spec.clearConfig && typeof k === "string" && k.startsWith("collab:")) {
        globalThis.__ocClearCollabSessionState?.(k);
      }
      disposeBlueprintNodeSession(k);
    }
    return true;
  }
  if (spec.op === "export") {
    const entry = blueprintNodeSessions.get(spec.key);
    if (!entry) return null;
    try {
      for (const host of blueprintEditors.values()) {
        if (host.getActive?.()?.nodeEntry === entry) {
          host.widget?.inputPart?.flushInputStateToModel?.();
        }
      }
      return stringifyEntryWithFallback(entry.ref.object.toJSON());
    } catch {
      return null;
    }
  }
  if (spec.op === "flushAll") {
    for (const host of blueprintEditors.values()) {
      try { host.widget?.inputPart?.flushInputStateToModel?.(); } catch {}
    }
    let flushed = 0;
    for (const [k, entry] of blueprintNodeSessions.entries()) {
      const m = entry?.ref?.object;
      if (!m || m.isDisposed) continue;
      let exportedData;
      try {
        exportedData = stringifyEntryWithFallback(m.toJSON());
      } catch {}
      if (!exportedData) continue;
      const stateCmd = entry.surface === "collab" ? "allde.collab.sessionState" : "allde.blueprint.nodeSessionState";
      try {
        await commands.executeCommand(stateCmd, {
          key: k,
          resource: entry.resource,
          inProgress: !!m.requestInProgress.get(),
          needsInput: !!m.requestNeedsInput.get(),
          requestCount: m.getRequests().length,
          model: describeBlueprintNodeModel(entry, modelsService),
          serializedData: exportedData,
          forcePersist: true
        });
        flushed += 1;
      } catch {}
    }
    return { ok: true, flushed };
  }
  if (spec.op === "captureSlots") {
    const slots = [];
    const seen = new Set();
    for (const host of blueprintEditors.values()) {
      try {
        const act = host.getActive?.();
        const w = host.widget;
        if (!act?.key || !w || seen.has(act.key)) continue;
        seen.add(act.key);
        const input = w.inputPart ?? w.input;
        const draft = String(input?.inputEditor?.getValue?.() || w.getInput?.() || "");
        const list = w.tree ?? w.list;
        const scrollTop = typeof list?.scrollTop === "number" && Number.isFinite(list.scrollTop) ? Math.round(list.scrollTop) : void 0;
        const scrollHeight = typeof list?.scrollHeight === "number" && Number.isFinite(list.scrollHeight) ? Math.round(list.scrollHeight) : void 0;
        const renderHeight = typeof list?.renderHeight === "number" && Number.isFinite(list.renderHeight) ? Math.round(list.renderHeight) : void 0;
        const atBottom = scrollTop !== void 0 && scrollHeight !== void 0 && renderHeight !== void 0
          ? (scrollHeight - (scrollTop + renderHeight)) <= 48
          : true;
        slots.push({
          key: act.key,
          surface: act.nodeEntry?.surface || (String(act.key).startsWith("collab:") ? "collab" : "blueprint"),
          resource: act.resource || "",
          draft: draft.slice(0, 16000),
          scrollTop,
          atBottom
        });
      } catch {}
    }
    return slots;
  }
  if (spec.op === "restoreSlotUi") {
    const items = Array.isArray(spec.slots) ? spec.slots : [];
    for (const s of items) {
      if (!s || typeof s.key !== "string" || !s.key) continue;
      pendingSlotUiRestore.set(s.key, {
        draft: typeof s.draft === "string" ? s.draft : "",
        scrollTop: typeof s.scrollTop === "number" ? s.scrollTop : void 0,
        atBottom: s.atBottom !== false
      });
      for (const host of blueprintEditors.values()) {
        if (host.getActive?.()?.key === s.key && host.widget) {
          applyPendingSlotUi(host.widget, s.key);
        }
      }
    }
    return { ok: true, count: items.length };
  }
  return null;
});
CommandsRegistry.registerCommand("allde.chat.blueprintInput", (accessor, spec) => {
  if (!spec?.box && !spec?.bind && !spec?.submit && !spec?.restore) {
    if (spec?.panelKey) {
      const targetWv = findBlueprintWebview(accessor, spec.panelKey);
      if (targetWv) blueprintEditors.get(targetWv)?.hide();
      return;
    }
    for (const host of blueprintEditors.values()) host.hide();
    return;
  }
  const webview = findBlueprintWebview(accessor, spec.panelKey);
  if (!webview) return;
  if (spec.bind) return blueprintEditors.get(webview)?.bind(spec.bind);
  if (spec.restore) return blueprintEditors.get(webview)?.restore(spec.restore);
  if (spec.submit) return blueprintEditors.get(webview)?.submit(spec.submit);
  return (blueprintEditors.get(webview) ?? mountBlueprintEditor(accessor, webview, { surface: spec.surface })).layout(spec);
});


// src/vs/workbench/contrib/chat/browser/widgetHosts/editor/chatEditor.ts
var ChatEditor = class extends AbstractEditorWithViewState {
  constructor(group2, telemetryService, themeService, instantiationService, storageService, chatSessionsService, contextKeyService, chatService, textResourceConfigurationService, editorService, editorGroupService) {
    super(ChatEditorInput.EditorID, group2, ChatEditor.VIEW_STATE_KEY, telemetryService, instantiationService, storageService, textResourceConfigurationService, themeService, editorService, editorGroupService);
    this.chatSessionsService = chatSessionsService;
    this.contextKeyService = contextKeyService;
    this.chatService = chatService;
    this.dimension = new Dimension(0, 0);
  }
  static {
    this.VIEW_STATE_KEY = "chatEditorViewState";
  }
  get widget() {
    return this._widget;
  }
  get scopedContextKeyService() {
    return this._scopedContextKeyService;
  }
  async clear(resolvedSessionType) {
    if (this.input) {
      return this.instantiationService.invokeFunction(clearChatEditor, this.input, resolvedSessionType);
    }
  }
  createEditor(parent) {
    this._editorContainer = parent;
    const { widget, scope } = createEditorChat(this, parent, { clear: type => this.clear(type) });
    this._widget = widget;
    this._scopedContextKeyService = scope;
    this._register(this.widget.onDidSubmitAgent(() => {
      this.group.pinEditor(this.input);
    }));
    this._register(this.widget.onDidChangeViewModel((e) => {
      if (e.currentSessionResource && this.input instanceof ChatEditorInput) {
        const newModel = this.chatService.getSession(e.currentSessionResource);
        if (newModel) {
          this.input.updateModel(newModel);
        }
      }
    }));
    this.widget.render(parent);
    this.widget.setVisible(true);
    this._ocSessionControls = installAllDeChatSessionControls(this, this.widget, parent);
  }
  setEditorVisible(visible) {
    super.setEditorVisible(visible);
    this.widget?.setVisible(visible);
    if (visible && this.widget) {
      this.widget.layout(this.dimension.height, this.dimension.width);
    }
    globalThis.__ocRefreshSessionStateColors?.();
  }
  focus() {
    super.focus();
    this.widget?.focusInput();
  }
  clearInput() {
    super.clearInput();
    this.widget.setModel(void 0);
    if (this._editorContainer) {
      delete this._editorContainer.dataset.boundChatResource;
    }
  }
  showLoadingInChatWidget(message) {
    if (!this._editorContainer) {
      return;
    }
    if (this._loadingContainer) {
      const existingText = this._loadingContainer.querySelector(".chat-loading-content span");
      if (existingText) {
        existingText.textContent = message;
        return;
      }
      this.hideLoadingInChatWidget();
    }
    this._editorContainer.setAttribute("aria-busy", "true");
    this._loadingContainer = append(this._editorContainer, $(".chat-loading-overlay"));
    this._loadingContainer.setAttribute("role", "status");
    this._loadingContainer.setAttribute("aria-live", "polite");
    this._loadingContainer.tabIndex = -1;
    const loadingContent = append(this._loadingContainer, $(".chat-loading-content"));
    const spinner = renderIcon(ThemeIcon.modify(Codicon.loading, "spin"));
    spinner.setAttribute("aria-hidden", "true");
    loadingContent.appendChild(spinner);
    const text2 = append(loadingContent, $("span"));
    text2.textContent = message;
  }
  hideLoadingInChatWidget() {
    if (this._loadingContainer) {
      this._loadingContainer.remove();
      this._loadingContainer = void 0;
    }
    if (this._editorContainer) {
      this._editorContainer.removeAttribute("aria-busy");
    }
  }
  async setInput(input, options3, context2, token) {
    const inputBeforeLoad = this.widget?.getInput() ?? "";
    let isContributedChatSession = false;
    const chatSessionType = input.getSessionType();
    if (chatSessionType !== localChatSessionType) {
      const loadingMessage = localize(12678, null);
      this.showLoadingInChatWidget(loadingMessage);
    }
    await super.setInput(input, options3, context2, token);
    if (token.isCancellationRequested) {
      this.hideLoadingInChatWidget();
      return;
    }
    if (!this.widget) {
      throw new Error("ChatEditor lifecycle issue: no editor widget");
    }
    if (chatSessionType !== localChatSessionType) {
      try {
        await raceCancellationError(this.chatSessionsService.canResolveChatSession(chatSessionType), token);
        const contributions = this.chatSessionsService.getAllChatSessionContributions();
        const contribution = contributions.find((c) => c.type === chatSessionType);
        if (contribution) {
          this.widget.lockToCodingAgent(contribution.name, contribution.displayName, contribution.type, contribution.agentHostProviderId);
          isContributedChatSession = true;
        } else {
          this.widget.unlockFromCodingAgent();
        }
      } catch (error) {
        this.hideLoadingInChatWidget();
        throw error;
      }
    } else {
      this.widget.unlockFromCodingAgent();
    }
    try {
      const editorModel = await raceCancellationError(input.resolve(), token);
      if (!editorModel) {
        throw new Error(`Failed to get model for chat editor. resource: ${input.sessionResource}`);
      }
      if (chatSessionType !== localChatSessionType) {
        this.hideLoadingInChatWidget();
      }
      if (options3?.modelInputState) {
        editorModel.model.inputModel.setState(options3.modelInputState);
      }
      setModelPreservingInputTypedWhileLoading(this.widget, inputBeforeLoad, () => this.updateModel(editorModel.model));
      const viewState = this.loadEditorViewState(input, context2);
      if (viewState) {
        this._widget.restoreViewState(viewState);
      }
      if (isContributedChatSession && options3?.title?.preferred && input.sessionResource) {
        this.chatService.setChatSessionTitle(input.sessionResource, options3.title.preferred);
      }
    } catch (error) {
      this.hideLoadingInChatWidget();
      throw error;
    }
  }
  updateModel(model) {
    this.widget.setModel(model);
    if (this._editorContainer) {
      this._editorContainer.dataset.boundChatResource = model.sessionResource.toString();
    }
    this._ocSessionControls?.ocMountInputChips?.();
    this._ocSessionControls?.ocRefreshWorkspaceUi?.(true);
    globalThis.__ocRefreshSessionStateColors?.();
  }
  computeEditorViewState(resource) {
    if (!this._widget || !isEqual2(this._widget.viewModel?.sessionResource, resource)) {
      return void 0;
    }
    return this._widget.getViewState();
  }
  tracksEditorViewState(input) {
    return input instanceof ChatEditorInput;
  }
  toEditorViewStateResource(input) {
    return input.sessionResource;
  }
  layout(dimension, position2) {
    this.dimension = dimension;
    if (this.widget) {
      this.widget.layout(dimension.height, dimension.width);
    }
  }
};

ChatEditor = __decorateClass([
  __decorateParam(1, ITelemetryService),
  __decorateParam(2, IThemeService),
  __decorateParam(3, IInstantiationService),
  __decorateParam(4, IStorageService),
  __decorateParam(5, IChatSessionsService),
  __decorateParam(6, IContextKeyService),
  __decorateParam(7, IChatService),
  __decorateParam(8, ITextResourceConfigurationService),
  __decorateParam(9, IEditorService),
  __decorateParam(10, IEditorGroupsService)
], ChatEditor);
export { ChatEditor };

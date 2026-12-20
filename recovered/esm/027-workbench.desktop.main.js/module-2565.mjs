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

// Both editor surfaces own a real ChatWidget. Keep input contributions, context
// actions, paste/drop, model configuration and the native send path together.
function createEditorChat(owner, parent, options) {
  parent.classList.add("chat-editor-relative");
  const scope = owner._register(owner.contextKeyService.createScoped(parent));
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
function mountBlueprintEditor(accessor, webview) {
  const store = new DisposableStore();
  const owner = {
    instantiationService: accessor.get(IInstantiationService),
    contextKeyService: accessor.get(IContextKeyService),
    _register: value => store.add(value)
  };
  const chat = accessor.get(IChatService), commands = accessor.get(ICommandService);
  const host = append(webview.container, $(".allde-blueprint-input"));
  host.style.cssText = "position:absolute;z-index:2;display:none;overflow:auto;pointer-events:auto;background:transparent";
  store.add(toDisposable(() => { host.remove(); blueprintEditors.delete(webview); }));
  store.add(webview.onDidDispose(() => store.dispose()));
  const drafts = new Map();
  let active, visible = false, focusAfterBind = false;
  let lastFitW = 0, lastFitH = 0, lastFitDraft = null, lastFitSlot = "";
  try {
    const { widget } = createEditorChat(owner, host, {
      renderInputOnTop: true, isolateDraft: true,
      clear: () => { widget.setInput(""); widget.attachmentModel.clear(); },
      // The participant receives the original ChatRequest, including resolved
      // variables. Never let an unbound or hidden draft send to ordinary Chat.
      submitHandler: async (inputValue2, _modeKind, attachedContext2, _isVoice, options3) => {
        if (!visible || !active?.bound || active.ref.object !== widget.viewModel?.model) return true;
        const rawText = widget.getInput();
        const mode = options3?.cancelCurrentRequest ? "stopAndSend" : options3?.queue === "steering" ? "steer" : options3?.queue === "queued" ? "queue" : active.nodeRunning ? "stopAndSend" : "send";
        const emptyRun = !String(inputValue2 || rawText || "").trim() && !(attachedContext2?.length || widget.attachmentModel.attachments.length) && !!active.canStartEmpty && !active.nodeRunning;
        active.submitted = { text: emptyRun ? "" : rawText, attachments: [...widget.attachmentModel.attachments] };
        active.submitMeta = { mode, emptyRun };
        if (options3 && typeof options3 === "object") {
          options3._ocBypassLocalQueue = true;
          options3.queue = void 0;
          options3.cancelCurrentRequest = false;
          if (emptyRun) {
            options3.overrideQueryText = "<<blueprint:empty-run>>";
            options3.noCommandDetection = true;
            options3.storeToHistory = false;
          }
        }
        return false;
      }
    });
    widget.render(host);
    // A fresh session can toggle welcome visibility after the first layout.
    // Keep its reserved list height out of the input's flow in this host only.
    for (const panel of [widget.welcomeMessageContainer, widget.listContainer]) {
      panel.style.setProperty("display", "none", "important");
      panel.style.setProperty("position", "absolute", "important");
      panel.style.setProperty("visibility", "hidden", "important");
    }
    widget.input.options.suppressModelPersistence = true;
    const controls = installAllDeChatSessionControls(owner, widget, host);
    // Blueprint drafts are scoped from the start: using their menus must not
    // mutate the defaults or the draft in the right-hand Chat pane.
    controls.ocSessionStarted = resource => !!(resource ?? widget.viewModel?.sessionResource);
    // The webview sends fractions. Its host can still be hidden or changing
    // size when Chat mounts, even if those fractions never change again.
    const fitInput = () => {
      if (!visible || store.isDisposed) return;
      const { clientHeight: height, clientWidth: width } = host;
      if (!height || !width) return;
      const slot = host.dataset.slot || "";
      if (width !== lastFitW || height !== lastFitH || active !== lastFitDraft || slot !== lastFitSlot) {
        lastFitW = width; lastFitH = height; lastFitDraft = active; lastFitSlot = slot;
        widget.setInputPartMaxHeightOverride(height + MIN_LIST_HEIGHT);
        widget.layout(height, width);
      }
      // The widget lives outside the webview. A measurable box alone does
      // not mean the correct draft has been bound by the extension yet.
      if (!active?.bound) return;
      host.style.removeProperty("visibility");
      if (focusAfterBind) {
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
    store.add(toDisposable(() => {
      resize.disconnect();
      if (fitFrame !== undefined) win.cancelAnimationFrame(fitFrame);
    }));
    const hide = () => {
      visible = false;
      focusAfterBind = false;
      lastFitW = lastFitH = 0;
      lastFitDraft = null;
      lastFitSlot = "";
      host.style.visibility = "hidden";
      if (active) active.bound = false;
      widget.setVisible(false);
      host.style.display = "none";
    };
    const layout = async spec => {
      if (!spec?.box) { hide(); return; }
      const { key, box, root, model, config } = spec;
      if (![box.left, box.top, box.width, box.height, box.clipTop, box.clipBottom].every(Number.isFinite) || box.width <= 0 || box.height <= 0) { hide(); return; }
      let draft = drafts.get(key);
      if (!draft) hide();
      else if (draft !== active) {
        if (active) active.bound = false;
        host.style.visibility = "hidden";
      }
      if (!draft) {
        const ref = store.add(chat.startNewLocalSession("panel", { canUseTools: true, temporary: true, debugOwner: "AllDe#blueprint" }));
        if (ref.object._ocTemporaryState && typeof ref.object._ocTemporaryState === "object") {
          ref.object._ocTemporaryState.blueprint = true;
        }
        draft = { ref, resource: ref.object.sessionResource.toString(), bound: false, nodeRunning: false, canStartEmpty: false, placeholder: "" };
        ref.object._ocBlueprintCancel = async (source) => {
          if (source === "acceptInput-stopAndSend") return;
          await commands.executeCommand("allde.blueprint.composerCancel", { resource: draft.resource, source }).catch(() => {});
        };
        if (root) {
          await commands.executeCommand("allde.chat.webWorkspace", { action: "set", sessionResource: draft.resource, entry: { kind: "folder", path: root } });
          if (config) await commands.executeCommand("allde.chat.sessionConfig", { op: "set", sessionResource: draft.resource, patch: config });
        }
        drafts.set(key, draft);
      }
      if (store.isDisposed) return;
      draft.nodeRunning = !!spec.running;
      draft.canStartEmpty = !!spec.canStartEmpty;
      draft.ref.object.setOcExternalActive?.(draft.nodeRunning);
      draft.ref.object.setOcBlueprintCanStartEmpty?.(draft.canStartEmpty);
      Object.assign(host.style, { display: "block", left: box.left * 100 + "%", top: box.top * 100 + "%", width: box.width * 100 + "%", height: box.height * 100 + "%" });
      host.dataset.slot = root ? "node" : "goal";
      host.style.background = "transparent";
      host.style.clipPath = `inset(${100 * box.clipTop}% 0 ${100 * box.clipBottom}% 0)`;
      // The same ChatWidget serves the centered goal and the docked node composer.
      // Dock the node composer to the bottom edge while keeping overflow scrollable.
      widget.container.style.setProperty("justify-content", "flex-start", "important");
      widget.container.style.height = root ? "100%" : "";
      widget.container.style.minHeight = root ? "100%" : "";
      widget.inputPart.element.style.setProperty("margin-top", root ? "auto" : "0", "important");
      widget.inputPart.element.style.setProperty("margin-bottom", "0", "important");
      const nextPlaceholder = typeof spec.placeholder === "string" && spec.placeholder ? spec.placeholder : (root ? "补充要求，或添加上下文…" : "描述蓝图目标，或添加上下文…");
      if (active !== draft) {
        if (active) {
          widget.inputPart.flushInputStateToModel();
          active.submitted = undefined;
        }
        active = draft;
        widget.setModel(draft.ref.object);
        for (const [oldKey, old] of drafts) if (old !== active && !spec.keep.includes(oldKey)) {
          old.ref.object.setOcExternalActive?.(false);
          old.ref.object.setOcBlueprintCanStartEmpty?.(false);
          drafts.delete(oldKey);
          store.delete(old.ref);
        }
        draft.placeholder = nextPlaceholder;
        widget.setInputPlaceholder(nextPlaceholder);
        widget.inputEditor?.updateOptions?.({ placeholder: nextPlaceholder });
        controls.ocMountInputChips();
        controls.ocRefreshWorkspaceUi(true);
      } else if (draft.placeholder !== nextPlaceholder) {
        draft.placeholder = nextPlaceholder;
        widget.setInputPlaceholder(nextPlaceholder);
        widget.inputEditor?.updateOptions?.({ placeholder: nextPlaceholder });
      }
      if (model && draft.model !== model.vendor + ":" + model.id) {
        const selected = widget.input.getModels().find(m => m.metadata.vendor === model.vendor && m.metadata.id === model.id);
        if (selected) {
          widget.input.setCurrentLanguageModel(selected, false, false);
          draft.model = model.vendor + ":" + model.id;
        }
      }
      visible = true;
      focusAfterBind ||= !!spec.focus;
      widget.setVisible(true);
      if (host.clientWidth && host.clientHeight) fitInput();
      else scheduleFit();
      return draft.resource;
    };
    const entry = {
      layout, hide,
      hasResource(resource) {
        return [...drafts.values()].some(d => d.resource === resource);
      },
      takeSubmitMeta(resource) {
        const target = [...drafts.values()].find(d => d.resource === resource);
        if (!target) return null;
        const meta = target.submitMeta || null;
        target.submitMeta = undefined;
        return meta;
      },
      snapshot(resource) {
        const target = [...drafts.values()].find(d => d.resource === resource);
        if (!target) return null;
        const cur = active === target ? widget.input.currentLanguageModel : void 0;
        const meta = cur ? widget.input.getModels().find(m => m.identifier === cur)?.metadata : void 0;
        return {
          resource,
          model: meta?.vendor && meta?.id ? { vendor: meta.vendor, id: meta.id, name: meta.name || meta.id } : null
        };
      },
      restore(resource) {
        if (active?.resource !== resource || !active?.submitted || widget.viewModel?.model !== active.ref.object) return;
        const { text, attachments } = active.submitted;
        active.submitted = undefined;
        // A newer edit always wins over a late rejection or dismissed replan.
        if (widget.getInput() || widget.attachmentModel.attachments.length) return;
        if (text) widget.setInput(text);
        if (attachments.length) widget.attachmentModel.clearAndSetContext(...attachments);
      },
      bind(resource) {
        if (!visible || active?.resource !== resource) return false;
        active.bound = true;
        if (host.style.visibility === "hidden" || focusAfterBind) fitInput();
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
CommandsRegistry.registerCommand("allde.chat.blueprintInput", (accessor, spec) => {
  if (spec?.takeSubmitMeta) {
    for (const host of blueprintEditors.values()) if (host.hasResource(spec.takeSubmitMeta)) return host.takeSubmitMeta(spec.takeSubmitMeta);
    return null;
  }
  if (spec?.snapshot) {
    for (const host of blueprintEditors.values()) if (host.hasResource(spec.snapshot)) return host.snapshot(spec.snapshot);
    return null;
  }
  if (!spec?.box && !spec?.bind && !spec?.submit && !spec?.restore) { for (const host of blueprintEditors.values()) host.hide(); return; }
  const pane = accessor.get(IEditorService).visibleEditorPanes.find(p => p.input?.viewType === "mainThreadWebview-allde.workflows");
  const webview = pane?.input?.webview;
  if (!webview) return;
  if (spec.bind) return blueprintEditors.get(webview)?.bind(spec.bind);
  if (spec.restore) return blueprintEditors.get(webview)?.restore(spec.restore);
  if (spec.submit) return blueprintEditors.get(webview)?.submit(spec.submit);
  return (blueprintEditors.get(webview) ?? mountBlueprintEditor(accessor, webview)).layout(spec);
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

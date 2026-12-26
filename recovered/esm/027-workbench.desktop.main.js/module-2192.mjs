// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/input/modelPicker/modelPickerWidget.ts
import { Disposable, DisposableStore, MutableDisposable } from "./module-0012.mjs";
import { ocClaimExclusivePopup, ocAnimatedRemove } from "./module-0471.mjs"; // AllDe popup-exclusive-20261217
import { Emitter } from "./module-0017.mjs";
import { ModelPickerConfiguration } from "./module-2191.mjs";
import { disposableTimeout } from "./module-0036.mjs";
import { autorun } from "./module-0052.mjs";
import { getModelPickerUnavailableReason, isAutoModel, modelPickerRequiresSetup, shouldShowCacheBreakHint } from "./module-2097.mjs";
import { localize } from "./module-0001.mjs";
import { CHAT_SETUP_ACTION_ID } from "./module-1476.mjs";
import { $, EventHelper, EventType, addDisposableGenericMouseDownListener, addDisposableListener, append, getActiveElement, getWindow, isHTMLElement, reset } from "./module-0075.mjs";
import { getBaseLayerHoverDelegate } from "./module-0472.mjs";
import { getDefaultHoverDelegate } from "./module-0448.mjs";
import { StandardKeyboardEvent } from "./module-0022.mjs";
import { URI } from "./module-0032.mjs";
import { TelemetryTrustedValue } from "./module-0885.mjs";
import { buildModelToProviderGroupMap, getProviderGroupForModel } from "./module-2188.mjs";
import { buildModelPickerItems, createManageModelsAction, createAllDeModelSetupItems, getModelPickerAccessibilityProvider, getModelPickerControlModels, shouldShowManageModelsAction } from "./module-2190.mjs";
import { GitHubPaths, IDefaultAccountService } from "./module-0741.mjs";
import { readModelChannelOrder } from "./module-2185.mjs";
import { AgentHostAllowSignedOutWhenUsableSettingId } from "./module-1107.mjs";
import { withChatInputPickerMotion } from "./module-2096.mjs";
import { Codicon } from "./module-0085.mjs";
import { ModelPickerSection } from "./module-2189.mjs";
import { renderIcon } from "./module-0467.mjs";
import { getLanguageModelDisplayNameWithSubscriptionSource } from "./module-2187.mjs";
import { getCompactModelPickerIcon } from "./module-2134.mjs";
import { getCompactCodicon } from "./module-2040.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IActionWidgetService } from "./module-0553.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { ILanguageModelsService } from "./module-0967.mjs";
import { IProductService } from "./module-0873.mjs";
import { IChatEntitlementService } from "./module-0953.mjs";
import { IUpdateService } from "./module-1181.mjs";
import { IUriIdentityService } from "./module-0510.mjs";
import { IWorkspaceTrustManagementService, IWorkspaceTrustRequestService } from "./module-0854.mjs";
import { IStorageService } from "./module-0512.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IInstantiationService } from "./module-0077.mjs";


// src/vs/workbench/contrib/chat/browser/widget/input/modelPicker/modelPickerWidget.ts
var CACHE_BREAK_HINT_DISMISSED_STORAGE_KEY = "chat.cacheBreakHintDismissed";

// AllDe model-picker-unify-20261218: Chat 模型列表的分组规则与条目数据，_showAllDePicker、共享入口 allde.chat.listModels、悬浮球、远程网页共用这一份
function ocPickerGroupLabel(model, groupMap, vendorNames) {
  const entry = groupMap.get(model.identifier);
  const meta = model.metadata;
  const vendorName = vendorNames.get(meta.vendor);
  return meta.version === "group" ? "\u6a21\u578b\u7ec4"
    : meta.version === "duty" || String(meta.id || "").startsWith("oc-duty:") ? "\u503c\u5b88"
    : entry?.groupName && entry.groupName !== vendorName ? entry.groupName
    : meta.vendor === "allde" && meta.version === "configured" && meta.detail ? meta.detail : entry?.groupName || vendorName || meta.vendor || "\u5176\u4ed6";
}
function ocPickerModelEntries(languageModelsService, models) {
  let groupMap = new Map(), vendorNames = new Map();
  try { groupMap = buildModelToProviderGroupMap(languageModelsService); } catch {}
  try { vendorNames = new Map(languageModelsService.getVendors().map((v) => [v.vendor, v.displayName])); } catch {}
  return models.filter((m) => m?.metadata && typeof m.metadata.id === "string").map((model) => {
    const meta = model.metadata;
    const duty = String(meta.id || "").startsWith("oc-duty:") || meta.version === "duty";
    const dutyStatus = duty ? String(meta.infoText?.dutyStatus || (String(meta.detail || "").includes("\u65ad\u7ebf") ? "\u65ad\u7ebf\u7b49\u5f85\u4e2d" : "\u503c\u5b88\u4e2d")).trim() : "";
    const rateBadge = !duty ? String(meta.infoText?.rateBadge || "").trim() : "";
    const rateFree = !duty && meta.infoText?.rateFree === true;
    return {
      identifier: String(model.identifier || ""), vendor: String(meta.vendor || ""), id: meta.id, name: String(meta.name || meta.id), family: String(meta.family || ""),
      version: String(meta.version || ""), detail: String(meta.detail || ""), tooltip: typeof meta.tooltip === "string" ? meta.tooltip : "", vision: meta.capabilities?.vision === true,
      group: ocPickerGroupLabel(model, groupMap, vendorNames), duty, dutyStatus, dutyInUse: duty && (dutyStatus.startsWith("\u4f7f\u7528\u4e2d") || dutyStatus.startsWith("\u65ad\u7ebf \u00b7 \u4f7f\u7528\u4e2d")),
      rateBadge, rateFree
    };
  });
}
var ModelPickerWidget = class extends Disposable {
  constructor(_delegate2, _actionWidgetService, _commandService, _openerService, _telemetryService, _languageModelsService, _productService, _entitlementService, _updateService, _uriIdentityService, _defaultAccountService, _workspaceTrustManagementService, _workspaceTrustRequestService, _storageService, _configurationService, instantiationService) {
    super();
    this._delegate = _delegate2;
    this._actionWidgetService = _actionWidgetService;
    this._commandService = _commandService;
    this._openerService = _openerService;
    this._telemetryService = _telemetryService;
    this._languageModelsService = _languageModelsService;
    this._productService = _productService;
    this._entitlementService = _entitlementService;
    this._updateService = _updateService;
    this._uriIdentityService = _uriIdentityService;
    this._defaultAccountService = _defaultAccountService;
    this._workspaceTrustManagementService = _workspaceTrustManagementService;
    this._workspaceTrustRequestService = _workspaceTrustRequestService;
    this._storageService = _storageService;
    this._configurationService = _configurationService;
    this._onDidChangeSelection = this._register(new Emitter());
    this.onDidChangeSelection = this._onDidChangeSelection.event;
    this._workspaceTrustInitialized = false;
    this._activatingAfterTrust = false;
    this._activatingTimer = this._register(new MutableDisposable());
    this._configuration = instantiationService.createInstance(ModelPickerConfiguration, {
      getSelectedModel: () => {
        const m = this._selectedModel;
        if (!m) {
          return m;
        }
        const liveMeta = this._languageModelsService.lookupLanguageModel(m.identifier);
        return liveMeta?.configurationSchema ? { ...m, metadata: { ...m.metadata, ...liveMeta, configurationSchema: liveMeta.configurationSchema } } : m;
      },
      getConfigurationAccess: () => this._delegate.modelConfiguration ?? this._languageModelsService,
      isDisabled: () => !!this._domNode?.classList.contains("disabled"),
      shouldShowCacheBreakHint: () => this.shouldShowCacheBreakHint(
        /* excludeAutoModel */
        false
      ),
      getCacheBreakLearnMoreLink: () => this.getCacheBreakLearnMoreLink(),
      dismissCacheBreakHint: () => this.dismissCacheBreakHint()
    });
    this._register(this._languageModelsService.onDidChangeLanguageModels(() => {
      if (this._activatingAfterTrust && this._delegate.getModels().length > 0) {
        this._clearActivating();
      }
      this._renderLabel();
    }));
    this._register(this._workspaceTrustManagementService.onDidChangeTrust((trusted) => {
      if (trusted && this._delegate.getPresentationOptions().showAutoModel && this._delegate.getModels().length === 0) {
        this._activatingAfterTrust = true;
        this._activatingTimer.value = disposableTimeout(() => {
          this._activatingAfterTrust = false;
          this._renderLabel();
        }, 15e3);
      } else {
        this._clearActivating();
      }
      this._renderLabel();
    }));
    this._workspaceTrustManagementService.workspaceTrustInitialized.then(() => {
      if (this._store.isDisposed) {
        return;
      }
      this._workspaceTrustInitialized = true;
      this._renderLabel();
    });
    this._register(this._entitlementService.onDidChangeUsageBasedBilling(() => {
      this._renderLabel();
    }));
    this._register(this._entitlementService.onDidChangeEntitlement(() => this._renderLabel()));
    this._register(this._entitlementService.onDidChangeSentiment(() => this._renderLabel()));
    this._register(this._entitlementService.onDidChangeAnonymous(() => this._renderLabel()));
    if (this._delegate.modelConfiguration?.onDidChange) {
      this._register(this._delegate.modelConfiguration.onDidChange(() => {
        this._renderLabel();
      }));
    }
  }
  get selectedModel() {
    return this._selectedModel;
  }
  get domNode() {
    return this._domNode;
  }
  get nameButton() {
    return this._nameButton;
  }
  setCompact(compact2) {
    this._compact = compact2;
    this._register(autorun((reader) => {
      const isCompact = compact2.read(reader);
      if (this._domNode) {
        this._domNode.classList.toggle("compact", isCompact);
      }
      this._renderLabel();
    }));
  }
  setSelectedModel(model) {
    this._selectedModel = model;
    this._renderLabel();
  }
  setEnabled(enabled) {
    if (this._domNode) {
      this._domNode.classList.toggle("disabled", !enabled);
      this._domNode.setAttribute("aria-disabled", String(!enabled));
    }
  }
  setBadge(badge) {
    this._badge = badge;
    this._updateBadge();
  }
  /**
   * Why the picker currently has no model to offer (untrusted vs. needs
   * sign-in/setup), or `undefined` when a model is available. See
   * {@link getModelPickerUnavailableReason}.
   */
  _unavailableReason() {
    return getModelPickerUnavailableReason({
      trustInitialized: this._workspaceTrustInitialized,
      trusted: this._workspaceTrustManagementService.isWorkspaceTrusted(),
      pickerModels: this._getPickerModels(),
      liveModelIds: this._languageModelsService.getLanguageModelIds(),
      requiresSetup: this._requiresSetup()
    });
  }
  _usesAllDeProviders() {
    const allDeVendors = /* @__PURE__ */ new Set(["allde"]);
    return this._productService.applicationName === "allde" || this._languageModelsService.getVendors().some((vendor) => allDeVendors.has(vendor.vendor));
  }
  _getPickerModels() {
    const models = this._delegate.getModels();
    const allDeVendors = /* @__PURE__ */ new Set(["allde"]);
    return this._usesAllDeProviders() ? models.filter((model) => allDeVendors.has(model.metadata.vendor)) : models;
  }
  _requiresSetup() {
    if (this._usesAllDeProviders()) {
      return false;
    }
    return modelPickerRequiresSetup({
      entitlement: this._entitlementService.entitlement,
      anonymous: this._entitlementService.anonymous,
      hasByokModels: this._entitlementService.hasByokModels
    });
  }
  /**
   * Whether the picker has no usable model specifically because the workspace
   * is untrusted (Restricted Mode disables the chat model providers).
   */
  isRestrictedMode() {
    return this._unavailableReason() === "restricted" /* Restricted */;
  }
  /**
   * Whether the picker has no usable model because Chat still needs sign-in /
   * setup (and the workspace is trusted, so it is not Restricted Mode). BYOK
   * and anonymous access never report this state.
   */
  isSetupRequired() {
    return this._unavailableReason() === "setupRequired" /* SetupRequired */;
  }
  _clearActivating() {
    this._activatingAfterTrust = false;
    this._activatingTimer.clear();
  }
  /**
   * Prompts the user to trust the workspace. On grant, providers register their
   * models and `onDidChangeLanguageModels` refreshes the picker.
   */
  async _requestWorkspaceTrust() {
    await this._workspaceTrustRequestService.requestWorkspaceTrust({
      message: localize(12626, null)
    });
  }
  /**
   * Starts the Chat setup / sign-in flow (same command as the title-bar Sign In
   * affordance). On completion the entitlement and model registry change, which
   * refreshes the picker.
   */
  _requestSetup() {
    this._commandService.executeCommand(CHAT_SETUP_ACTION_ID);
  }
  render(container3) {
    this._domNode = append(container3, $("div.action-label.model-picker-split"));
    this._domNode.setAttribute("role", "group");
    this._domNode.tabIndex = -1;
    if (this._compact?.get()) {
      this._domNode.classList.toggle("compact", true);
    }
    this._nameButton = append(this._domNode, $("a.model-picker-section.model-picker-name"));
    this._nameButton.tabIndex = 0;
    this._nameButton.setAttribute("role", "button");
    this._nameButton.setAttribute("aria-haspopup", "true");
    this._nameButton.setAttribute("aria-expanded", "false");
    this._configButton = append(this._domNode, $("a.model-picker-section.model-picker-config"));
    this._configButton.tabIndex = 0;
    this._configButton.setAttribute("role", "button");
    this._configButton.setAttribute("aria-haspopup", "true");
    this._configButton.setAttribute("aria-expanded", "false");
    this._configButton.style.display = "none";
    this._badgeIcon = $("span.model-picker-badge");
    this._updateBadge();
    this._renderLabel();
    this._registerButtonAction(this._nameButton, () => this.show());
    // AllDe effort-click-20261217: 「思考强度」改为 click 打开（与权限 / 人设等 actionWidget 下拉一致）；按下即打开时松手那一下会把下拉关掉，只能按住选
    this._registerButtonAction(this._configButton, () => this._configuration.show(this._configButton), true);
    this._register(getBaseLayerHoverDelegate().setupManagedHover(
      getDefaultHoverDelegate("mouse"),
      this._configButton,
      () => this._configButton?.ariaLabel || localize(12622, null)
    ));
  }
  /**
   * Registers mouse-down and Enter/Space key handlers on a button element.
   */
  _registerButtonAction(element, action, openOnClick = false) {
    if (openOnClick) {
      this._register(addDisposableListener(element, EventType.CLICK, (e) => {
        if (e.button !== 0) {
          return;
        }
        EventHelper.stop(e, true);
        action();
      }));
    }
    this._register(addDisposableGenericMouseDownListener(element, (e) => {
      if (e.button !== 0) {
        return;
      }
      if (openOnClick) {
        e.preventDefault();
        return;
      }
      EventHelper.stop(e, true);
      action();
    }));
    this._register(addDisposableListener(element, EventType.KEY_DOWN, (e) => {
      const event = new StandardKeyboardEvent(e);
      if (event.equals(3 /* Enter */) || event.equals(10 /* Space */)) {
        EventHelper.stop(e, true);
        action();
      }
    }));
  }
  /** The "Learn more" header link for cache-break hints; `undefined` when the product has no URL. */
  getCacheBreakLearnMoreLink() {
    const url = this._productService.defaultChatAgent?.optimizeUsageDocumentationUrl;
    return url ? { label: localize(12615, null), uri: URI.parse(url) } : void 0;
  }
  isCacheBreakHintDismissed() {
    return this._storageService.getBoolean(CACHE_BREAK_HINT_DISMISSED_STORAGE_KEY, -1 /* APPLICATION */, false);
  }
  dismissCacheBreakHint() {
    this._storageService.store(CACHE_BREAK_HINT_DISMISSED_STORAGE_KEY, true, -1 /* APPLICATION */, 0 /* USER */);
  }
  /**
   * The picker's current availability, derived once so the label states and the "nothing to switch
   * to" hint suppression (#325185) cannot disagree.
   */
  _availability() {
    const reason = this._unavailableReason();
    const empty = this._getPickerModels().length === 0;
    const activating = reason === void 0 && empty && this._activatingAfterTrust;
    const genericNoModels = reason === void 0 && !activating && empty && (this._usesAllDeProviders() || !this._delegate.getPresentationOptions().showAutoModel);
    return { reason, activating, genericNoModels, noModels: reason !== void 0 || activating || genericNoModels };
  }
  /** Thin wrapper over {@link computeShouldShowCacheBreakHint} that supplies this picker's live state. */
  shouldShowCacheBreakHint(excludeAutoModel) {
    return shouldShowCacheBreakHint({
      dismissed: this.isCacheBreakHintDismissed(),
      cacheWarm: this._delegate.isCacheWarm?.() ?? false,
      noModelsAvailable: this._availability().noModels,
      excludeAutoModel,
      selectedModelIsAuto: !!this._selectedModel && isAutoModel(this._selectedModel)
    });
  }
  show(anchor) {
    const anchorElement = anchor ?? this._domNode;
    if (!anchorElement || this._domNode?.classList.contains("disabled")) {
      return;
    }
    if (this._ocPicker) {
      this._ocPicker.dispose();
      return;
    }
    if (this._nameButton?.getAttribute("aria-expanded") === "true") {
      this._actionWidgetService.hide(true);
      return;
    }
    const previousModel = this._selectedModel;
    const onSelect = (model) => {
      this._telemetryService.publicLog2("chat.modelChange", {
        fromModel: previousModel?.metadata.vendor === "copilot" ? new TelemetryTrustedValue(previousModel.identifier) : "unknown",
        toModel: model.metadata.vendor === "copilot" ? new TelemetryTrustedValue(model.identifier) : "unknown",
        chatSessionId: this._delegate.getChatSessionId?.()
      });
      this._selectedModel = model;
      this._renderLabel();
      this._onDidChangeSelection.fire(model);
    };
    const onConfigure = (model, group2) => {
      onSelect(model);
      this._actionWidgetService.hide();
      this._configuration.show(this._configButton, group2);
    };
    const hasAllDeProvider = this._usesAllDeProviders();
    const models = this._getPickerModels();
    // 共享选择框的策略项不能丢，也不能用第二个 ActionWidget 替换父菜单。
    if (this._delegate.pickerTitle) {
      this._showAllDePicker(anchorElement, this.isRestrictedMode() ? [] : models, onSelect);
      return;
    }
    // AllDe model-picker-unify-20261218: 多选模式（delegate.multiSelect）只有这一个列表能多选，始终走它
    if ((hasAllDeProvider && !this.isRestrictedMode()) || this._delegate.multiSelect) {
      this._showAllDePicker(anchorElement, models, onSelect); // AllDe: 按供应商分类的模型选择（参考 DSH）
      return;
    }
    const currentModel = hasAllDeProvider ? models.find((model) => model.identifier === this._selectedModel?.identifier) : void 0;
    const currentChannel = currentModel ? getProviderGroupForModel(currentModel, buildModelToProviderGroupMap(this._languageModelsService), this._languageModelsService).channelLabel : void 0;
    const delegatePresentation = this._delegate.getPresentationOptions();
    const presentation2 = hasAllDeProvider ? {
      ...delegatePresentation,
      useGroupedModelPicker: false,
      groupAllDeChannels: true,
      showManageModelsAction: false,
      showUnavailableFeatured: false,
      showFeatured: false,
      showAutoModel: false
    } : delegatePresentation;
    const manifest = this._languageModelsService.getModelsControlManifest();
    const controlModelsForTier = getModelPickerControlModels(manifest, this._entitlementService.entitlement, models);
    const canShowManageModelsAction = presentation2.showManageModelsAction && shouldShowManageModelsAction(this._entitlementService);
    const manageModelsAction = canShowManageModelsAction ? createManageModelsAction(this._commandService) : void 0;
    const logModelPickerInteraction = (interaction) => {
      this._telemetryService.publicLog2("chat.modelPickerInteraction", { interaction });
    };
    const manageSettingsUrl = this._defaultAccountService.resolveGitHubUrl(GitHubPaths.copilotSettings);
    const onTogglePin = (modelIdentifier, pinned) => {
      if (pinned) {
        this._languageModelsService.pinModel(modelIdentifier);
      } else {
        this._languageModelsService.unpinModel(modelIdentifier);
      }
      this._actionWidgetService.hide();
      this.show(anchorElement);
    };
    const showAllDeSetup = hasAllDeProvider && models.length === 0 && !this.isRestrictedMode();
    const items = showAllDeSetup ? createAllDeModelSetupItems(this._commandService) : buildModelPickerItems({
      models,
      selectedModelId: this._selectedModel?.identifier,
      recentModelIds: this._languageModelsService.getRecentlyUsedModelIds().filter((id2) => !this._languageModelsService.isModelHidden(id2)),
      pinnedModelIds: this._languageModelsService.getPinnedModelIds().filter((id2) => !this._languageModelsService.isModelHidden(id2)),
      channelOrder: readModelChannelOrder(this._storageService),
      controlModels: controlModelsForTier,
      currentVSCodeVersion: this._productService.version,
      updateStateType: this._updateService.state.type,
      manageSettingsUrl,
      manageModelsAction,
      chatEntitlementService: this._entitlementService,
      languageModelsService: this._languageModelsService,
      openerService: this._openerService,
      presentation: {
        ...presentation2,
        restrictedMode: this.isRestrictedMode(),
        setupRequired: this.isSetupRequired(),
        showManageModelsInSetupRequired: this._configurationService.getValue(AgentHostAllowSignedOutWhenUsableSettingId) === true,
        isUBB: !!this._entitlementService.quotas.usageBasedBilling
      },
      actions: {
        onSelect,
        onTogglePin,
        onConfigure,
        onRequestTrust: () => {
          void this._requestWorkspaceTrust();
        },
        onRequestSetup: () => {
          this._requestSetup();
        }
      }
    });
    const hoverDisposables = new DisposableStore();
    for (const item of items) {
      if (item.hover?.disposable) {
        hoverDisposables.add(item.hover.disposable);
      }
    }
    const unavailable = this.isRestrictedMode() || this.isSetupRequired();
    const showCacheBreakHint = this.shouldShowCacheBreakHint(
      /* excludeAutoModel */
      true
    );
    const listOptions = withChatInputPickerMotion({
      className: "chat-model-picker-dropdown",
      headerText: showCacheBreakHint ? localize(12621, null) : void 0,
      headerIcon: showCacheBreakHint ? Codicon.info : void 0,
      headerLink: showCacheBreakHint ? this.getCacheBreakLearnMoreLink() : void 0,
      headerDismiss: showCacheBreakHint ? () => this.dismissCacheBreakHint() : void 0,
      showFilter: !unavailable && !showAllDeSetup,
      secondaryHeading: currentChannel ? localize(12627, null, currentChannel) : void 0,
      filterPlaceholder: localize(12625, null),
      focusFilterOnOpen: true,
      collapsedByDefault: /* @__PURE__ */ new Set([ModelPickerSection.Other]),
      onDidToggleSection: (section, collapsed2) => {
        if (section === ModelPickerSection.Other) {
          logModelPickerInteraction(collapsed2 ? "otherModelsCollapsed" : "otherModelsExpanded");
        }
      },
      linkHandler: (uri5) => {
        if (uri5.scheme === "command" && uri5.path === "workbench.action.chat.upgradePlan") {
          logModelPickerInteraction("premiumModelUpgradePlanClicked");
        } else if (manageSettingsUrl && this._uriIdentityService.extUri.isEqual(uri5, URI.parse(manageSettingsUrl))) {
          logModelPickerInteraction("disabledModelContactAdminClicked");
        }
        void this._openerService.open(uri5, { allowCommands: true });
      },
      minWidth: 200,
      // A provider's verbose description is not a reason to stretch the menu
      // across the editor. Preserve room for the search field on small windows.
      maxWidth: Math.max(200, Math.min(560, getWindow(anchorElement).innerWidth - 32))
    });
    const previouslyFocusedElement = getActiveElement();
    const delegate = {
      onSelect: (action) => {
        this._actionWidgetService.hide();
        action.run();
      },
      onHide: () => {
        hoverDisposables.dispose();
        this._delegate.onPickerClose?.();
        this._nameButton?.setAttribute("aria-expanded", "false");
        if (isHTMLElement(previouslyFocusedElement)) {
          previouslyFocusedElement.focus();
        }
      }
    };
    this._nameButton?.setAttribute("aria-expanded", "true");
    this._actionWidgetService.show(
      "ChatModelPicker",
      false,
      items,
      delegate,
      anchorElement,
      void 0,
      [],
      getModelPickerAccessibilityProvider(),
      listOptions
    );
  }
  /**
   * Subagents open a dedicated conversation. Other tabs select a chat route.
   */
  _showAllDePicker(anchorElement, models, onSelect, initialQuery = "", saved = {}) {
    const doc = anchorElement.ownerDocument;
    const win = getWindow(anchorElement);
    // AllDe: 主题色变量只定义在 .monaco-workbench 上，下拉必须挂在工作台容器内，否则变量全部未定义（透明背景、黑字）
    const parentMenu = this._delegate.parentMenu;
    const toolsOnly = Array.isArray(this._delegate.toolItems);
    const selectOnly = !!this._delegate.pickerTitle;
    const host = parentMenu ?? anchorElement.closest?.(".monaco-workbench") ?? doc.querySelector(".monaco-workbench") ?? doc.body;
    doc.getElementById("oc-model-picker-style")?.remove();
    doc.getElementById("oc-model-picker-style-v2")?.remove();
    doc.getElementById("oc-model-picker-style-v3")?.remove();
    doc.getElementById("oc-model-picker-style-v4")?.remove();
    doc.getElementById("oc-model-picker-style-v5")?.remove();
    doc.getElementById("oc-model-picker-style-v6")?.remove();
    doc.getElementById("oc-model-picker-style-v7")?.remove();
    doc.getElementById("oc-model-picker-style-v8")?.remove();
    if (!doc.getElementById("oc-model-picker-style-v9")) {
      const style = doc.createElement("style");
      style.id = "oc-model-picker-style-v9";
      style.textContent = `
.oc-mp{
  --oc-bg:var(--vscode-quickInput-background,var(--vscode-menu-background,var(--vscode-editorWidget-background,#191d27)));
  --oc-fg:var(--vscode-quickInput-foreground,var(--vscode-menu-foreground,var(--vscode-foreground,#e6eaf2)));
  --oc-muted:var(--vscode-descriptionForeground,var(--oc-fg));
  --oc-line:var(--vscode-menu-separatorBackground,var(--vscode-widget-border,color-mix(in srgb,var(--oc-fg) 9%,transparent)));
  --oc-accent:var(--vscode-focusBorder,var(--vscode-button-background,#4daafc));
  --oc-hover:var(--vscode-list-hoverBackground,color-mix(in srgb,var(--oc-fg) 7.5%,transparent));
  position:fixed;z-index:2600;display:flex;flex-direction:column;overflow:hidden;
  width:min(400px,calc(100vw - 16px));font-family:var(--vscode-font-family,inherit);font-size:13px;line-height:1.4;
  color:var(--oc-fg);background:var(--oc-bg);border:1px solid var(--vscode-contrastBorder,color-mix(in srgb,var(--oc-fg) 10%,transparent));
  box-shadow:0 14px 36px var(--vscode-widget-shadow,rgba(0,0,0,.32)),0 2px 8px rgba(0,0,0,.14);border-radius:11px
}
.oc-mp,.oc-mp *{box-sizing:border-box}
.oc-mp .oc-mp-hide,.oc-mp [hidden]{display:none!important}
.oc-mp button{display:inline-flex;align-items:center;justify-content:center;gap:5px;min-width:0;cursor:pointer;font:inherit;color:inherit;background:none;border:0;padding:0;border-radius:6px;transition:background-color 110ms ease,color 110ms ease}
.oc-mp button:hover{background:var(--oc-hover);color:var(--vscode-list-hoverForeground,var(--oc-fg))}
.oc-mp button:focus-visible,.oc-mp-foot:focus-visible{outline:1px solid color-mix(in srgb,var(--oc-fg) 22%,transparent);outline-offset:-1px}
.oc-mp .codicon{font-size:14px;flex:none;color:inherit}
.oc-mp-nav{display:flex;align-items:stretch;flex:none;border-bottom:1px solid var(--oc-line);padding:0 8px;gap:2px}
.oc-mp-nav button{flex:1 1 auto;position:relative;height:36px;padding:0 6px;border-radius:0;white-space:nowrap;color:var(--oc-muted);font-size:12px}
.oc-mp-nav button:hover{background:transparent;color:var(--oc-fg)}
.oc-mp-nav small,.oc-mp-count{font-size:11px;opacity:.82;font-weight:400;font-variant-numeric:tabular-nums}
.oc-mp-nav button[aria-pressed=true]{color:var(--oc-fg);font-weight:600}
.oc-mp-nav button[aria-pressed=true]::after{content:"";position:absolute;height:2px;border-radius:999px;bottom:0;left:10px;right:10px;background:var(--vscode-panelTitle-activeBorder,var(--oc-accent))}
.oc-mp-search{display:flex;align-items:center;flex:none;gap:6px;margin:8px 8px 6px;padding:0 9px;height:30px;border-radius:6px;
  background:color-mix(in srgb,var(--oc-fg) 4.5%,var(--oc-bg));color:var(--vscode-input-foreground,var(--oc-fg));border:1px solid color-mix(in srgb,var(--oc-fg) 9%,transparent);transition:border-color 120ms ease,background-color 120ms ease}
.oc-mp-search:hover,.oc-mp-search:focus-within{border-color:color-mix(in srgb,var(--oc-fg) 20%,transparent);background:color-mix(in srgb,var(--oc-fg) 6.5%,var(--oc-bg))}
.oc-mp-search .codicon{color:var(--vscode-icon-foreground,var(--oc-muted))}
.oc-mp-search input,.oc-mp-search input:focus{min-width:0;flex:1;outline:none!important;box-shadow:none;border:0;margin:0;padding:0;background:none;color:inherit;font:inherit}
.oc-mp-search input::placeholder{color:var(--vscode-input-placeholderForeground,var(--oc-muted))}
.oc-mp-search button{width:20px;height:20px;border-radius:5px}
.oc-mp-filters{display:grid;gap:4px;flex:none;padding:0 8px 8px;max-height:114px;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;border-bottom:1px solid var(--oc-line)}
.oc-mp-filters>div{display:flex;position:relative;min-width:0;flex-wrap:wrap;gap:4px;padding-left:38px}
.oc-mp-filters>div>span{position:absolute;left:3px;top:0;line-height:23px;color:var(--oc-muted);font-size:12px}
.oc-mp-filters button{max-width:100%;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;border-radius:6px;line-height:23px;padding:0 8px;font-size:12px}
.oc-mp-filters button[aria-pressed=true]{background:var(--vscode-inputOption-activeBackground,color-mix(in srgb,var(--oc-accent) 16%,transparent));color:var(--vscode-inputOption-activeForeground,var(--oc-fg));outline:1px solid color-mix(in srgb,var(--oc-accent) 36%,transparent);outline-offset:-1px}
.oc-mp-list{position:relative;flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;scroll-padding-top:26px;padding:2px 0 6px}
.oc-mp-h{display:flex;align-items:center;position:sticky;top:0;z-index:1;background:var(--oc-bg);height:26px;gap:6px;padding:0 14px;color:var(--vscode-quickInputList-groupForeground,var(--oc-muted));font-size:11px;font-weight:600;letter-spacing:.02em}
.oc-mp-h>span:first-child,.oc-mp-name,.oc-mp-duty,.oc-mp-badge{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.oc-mp-count{margin-left:auto}
.oc-mp-row{display:flex;align-items:center;gap:7px;cursor:pointer;height:28px;margin:1px 6px;padding:0 10px;border-radius:6px;transition:background-color 90ms ease,color 90ms ease}
.oc-mp-row:hover{background:var(--oc-hover)}
.oc-mp-row .codicon{width:14px}
.oc-mp-duty,.oc-mp-badge,.oc-mp-gone-tag{font-size:11.5px;color:var(--oc-muted);margin-left:auto;flex:none;max-width:44%}
.oc-mp-badge{max-width:24%}
.oc-mp-rate{flex:none;font-size:10.5px;line-height:16px;padding:0 5px;border-radius:4px;font-variant-numeric:tabular-nums;font-weight:500;white-space:nowrap;color:var(--oc-muted);background:color-mix(in srgb,var(--oc-fg) 7%,transparent);border:1px solid color-mix(in srgb,var(--oc-fg) 10%,transparent)}
.oc-mp-rate.is-free{color:var(--vscode-charts-green,#4ec990);background:color-mix(in srgb,var(--vscode-charts-green,#4ec990) 14%,transparent);border-color:color-mix(in srgb,var(--vscode-charts-green,#4ec990) 28%,transparent)}
.oc-mp-row.focused .oc-mp-rate{color:inherit;background:color-mix(in srgb,currentColor 12%,transparent);border-color:color-mix(in srgb,currentColor 22%,transparent);opacity:.95}
.oc-mp-row.focused .oc-mp-rate.is-free{color:var(--vscode-charts-green,#72cc9c)}
.oc-mp-tool{display:grid;grid-template-columns:14px minmax(0,1fr) fit-content(42%);gap:2px 6px;height:auto;min-height:32px;padding-block:5px}
.oc-mp-tool .oc-mp-badge{max-width:100%}
.oc-mp-tool .oc-mp-summary{grid-column:2/-1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;color:var(--oc-muted)}
.oc-mp-row.selected{background:color-mix(in srgb,var(--oc-accent) 13%,transparent);color:var(--vscode-list-inactiveSelectionForeground,inherit);box-shadow:inset 2.5px 0 0 var(--oc-accent)}
.oc-mp-row.selected .oc-mp-name{font-weight:600}
.oc-mp-row.oc-mp-in-use .oc-mp-duty{color:var(--vscode-editorWarning-foreground,var(--oc-muted))}
.oc-mp-row.oc-mp-gone{opacity:.8}
.oc-mp-gone-tag,.model-picker-split.oc-model-gone .chat-input-picker-label{color:var(--vscode-errorForeground,#f14c4c)}
.oc-mp-row.focused{background:var(--vscode-quickInputList-focusBackground,color-mix(in srgb,var(--oc-fg) 11%,transparent));color:var(--vscode-quickInputList-focusForeground,var(--oc-fg));outline:1px solid var(--vscode-contrastActiveBorder,color-mix(in srgb,var(--oc-fg) 16%,transparent));outline-offset:-1px}
.oc-mp-row.focused :is(.oc-mp-badge,.oc-mp-duty,small,b){color:inherit;opacity:.9}
.oc-mp-agent{height:auto;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 12px;margin:2px 6px;padding:7px 10px;border-radius:7px}
.oc-mp-agent small{grid-column:1/-1;font-size:12px;color:var(--oc-muted);line-height:17px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.oc-mp-agent b{font-size:11.5px;font-weight:400;color:var(--oc-muted)}
.oc-mp-agent.is-running b{color:var(--vscode-charts-green,#72cc9c)}
.oc-mp-empty{padding:12px 14px;color:var(--oc-muted)}
.oc-mp .oc-mp-foot{display:flex;flex:none;align-items:center;justify-content:flex-start;gap:7px;height:32px;padding:0 14px;border-radius:0;border-top:1px solid var(--oc-line);font-size:12px}
.oc-mp-footbar{display:flex;flex:none;border-top:1px solid var(--oc-line)}
.oc-mp .oc-mp-footbar .oc-mp-foot{border-top:0;flex:1 1 auto}
.oc-mp .oc-mp-footbar .oc-mp-done{flex:0 0 auto;justify-content:center;padding:0 14px;border-radius:0;font-weight:600;color:var(--vscode-textLink-foreground,var(--oc-accent))}
.oc-mp-ord{flex:none;min-width:14px;text-align:center;font-size:11px;color:var(--oc-muted);font-variant-numeric:tabular-nums}
.oc-mp-row.focused .oc-mp-ord{color:inherit}
@media(max-width:395px){.oc-mp-nav .codicon{display:none}.oc-mp-nav button{gap:3px;padding-inline:2px}}
@media(max-height:500px){.oc-mp-filters{max-height:56px}.oc-mp-nav button{height:28px}.oc-mp-search{margin:4px 8px}.oc-mp .oc-mp-foot{height:26px}}
`;
      (doc.head || doc.documentElement).appendChild(style);
    }
    const groupMap = toolsOnly ? void 0 : buildModelToProviderGroupMap(this._languageModelsService);
    const vendorNames = toolsOnly ? void 0 : new Map(this._languageModelsService.getVendors().map((v) => [v.vendor, v.displayName]));
    const groups = new Map();
    // AllDe model-picker-unify-20261218: 多选模式（同一个列表）：delegate.multiSelect = { get(): 已选 identifier（按点击顺序）, set(ids) }，点一行切换勾选，「完成」或点外部 / Esc 关闭
    const ocMulti = this._delegate.multiSelect;
    const ocMultiIds = () => ocMulti ? (ocMulti.get() || []) : [];
    // 调用方的特殊选项（如「跟随对话模型」「默认」「无」），作为同一个列表顶部的「选项」分组；单选模式才有
    const ocExtras = toolsOnly ? this._delegate.toolItems : !ocMulti && Array.isArray(this._delegate.extraItems) ? this._delegate.extraItems.filter((ex) => ex && typeof ex.key === "string" && ex.label) : [];
    const selectedGone = !ocMulti && this._selectedModel && !models.some((m) => m.identifier === this._selectedModel.identifier) ? this._selectedModel : void 0;
    if (selectedGone) {
      groups.set("\u5F53\u524D\u5BF9\u8BDD\u539F\u6A21\u578B\uFF08\u5DF2\u4E0D\u53EF\u7528\uFF09", [selectedGone]);
    }
    for (const model of models) {
      const label3 = ocPickerGroupLabel(model, groupMap, vendorNames);
      if (!groups.has(label3)) groups.set(label3, []);
      groups.get(label3).push(model);
    }
    // AllDe prefix-order-20261224: 同一提供商里按前缀排序（无前缀在前，gx/ 等同前缀的排在一起），不拆分组
    const ocVendorOrModeRe = /^(?:openai|anthropic|google|deepseek|qwen|zai|xai|x-ai|meta|meta-llama|mistral|mistralai|moonshot|minimax|perplexity|cohere|amazon|aws|azure|nvidia|microsoft|baidu|bytedance|tencent|alibaba|zhipu|stepfun|yi|01-ai|spark|hunyuan|doubao|abacus|serpentai|augment|zed|github|amp|trae|factory|mira|poe|workbuddy|kiro|qoder|lingxi|devin|cursor|infinall|dia|hark|gpt2api|chatgpt2api|antigravity|official|sesame|duck|runninghub|plugin|external|模型池|官方|反重力|豆包|灵犀)$/i;
    const ocVariantPrefix = (raw) => { const vm = /^(?:[^：:/]{1,32}[：:]\s*)?([a-z0-9._-]{1,24})\//i.exec(String(raw || "")); return vm && !/^(?:text|image|video|audio|voice|speech|music|embedding|rerank|chat|vision|code|tts|stt|search|multimodal)$/i.test(vm[1]) && !ocVendorOrModeRe.test(vm[1]) ? vm[1] : ""; };
    { const vpOf = (m) => ocVariantPrefix(m?.metadata?.family || m?.family || m?.metadata?.name || m?.name || ""); for (const [gk, arr] of groups) { const ord = [""]; for (const m of arr) { const p = vpOf(m); if (!ord.includes(p)) ord.push(p); } if (ord.length > 1) groups.set(gk, ord.flatMap((p) => arr.filter((m) => vpOf(m) === p))); } }
    const root = doc.createElement("div");
    root.className = "oc-mp";
    root.tabIndex = -1;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-label", this._delegate.pickerTitle || (ocMulti ? "选择多个模型（按勾选顺序）" : "选择模型或子代理"));
    const nav = doc.createElement("div"), filters = doc.createElement("div");
    nav.className = "oc-mp-nav";
    filters.className = "oc-mp-filters";
    // AllDe: 顶部搜索框，按模型名称/ID 过滤所有供应商的模型（实时刷新时保留输入）
    const searchBox = doc.createElement("div");
    searchBox.className = "oc-mp-search";
    const search = doc.createElement("input");
    search.type = "text";
    search.placeholder = "\u641C\u7D22\u6A21\u578B";
    search.spellcheck = false;
    search.setAttribute("autocomplete", "off");
    search.setAttribute("aria-label", "\u641C\u7D22\u6A21\u578B");
    search.value = initialQuery || "";
    searchBox.appendChild(search);
    const list = doc.createElement("div");
    list.className = "oc-mp-list";
    const foot = doc.createElement("button");
    foot.className = "oc-mp-foot";
    foot.append(renderIcon(Codicon.settingsGear), doc.createTextNode("\u914D\u7F6E\u4F9B\u5E94\u5546"));
    let ocDone, footBar = foot;
    if (ocMulti) {
      ocDone = doc.createElement("button");
      ocDone.className = "oc-mp-foot oc-mp-done";
      ocDone.title = "\u5B8C\u6210\u9009\u62E9\uFF08Ctrl+Enter\uFF09";
      ocDone.append(renderIcon(Codicon.check), doc.createTextNode("\u5B8C\u6210"));
      footBar = doc.createElement("div");
      footBar.className = "oc-mp-footbar";
      footBar.append(foot, ocDone);
    }
    list.setAttribute("role", "listbox");
    const glass = doc.createElement("span");
    glass.className = "codicon codicon-search";
    searchBox.prepend(glass);
    const clear = doc.createElement("button");
    clear.className = "codicon codicon-close";
    clear.title = "清空搜索";
    clear.setAttribute("aria-label",clear.title);
    clear.onclick = () => { search.value = ""; resetView(); };
    searchBox.append(clear);
    root.append(nav, searchBox, filters, list);
    if (!toolsOnly) root.append(footBar);
    const headers = [];
    const rows = [];
    let visibleRows = rows;
    let selectedRow;
    if (ocExtras.length) {
      const h = doc.createElement("div");
      h.className = "oc-mp-h";
      const t = doc.createElement("span");
      t.textContent = toolsOnly ? this._delegate.pickerTitle : "\u9009\u9879";
      const c = doc.createElement("span");
      c.className = "oc-mp-count";
      c.hidden = toolsOnly;
      c.textContent = String(ocExtras.length);
      h.append(t, c);
      list.appendChild(h);
      const header = { el: h, label: "\u9009\u9879", count: ocExtras.length, countEl: c, rows: [], hidden: false };
      headers.push(header);
      for (const ex of ocExtras) {
        const row = doc.createElement("div");
        const selected = this._delegate.extraSelected === ex.key && !this._selectedModel;
        row.className = "oc-mp-row" + (selected ? " selected" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(selected));
        if (toolsOnly) row.classList.add("oc-mp-tool");
        row.title = [ex.label, toolsOnly && ex.badge && `模型：${ex.badge}`, ex.description].filter(Boolean).join("\n");
        const name = doc.createElement("span");
        name.className = "oc-mp-name";
        name.textContent = ex.label;
        row.append(renderIcon(selected ? Codicon.check : Codicon.blank), name);
        if (ex.badge) {
          const badge = doc.createElement("small");
          badge.className = "oc-mp-badge";
          badge.textContent = ex.badge;
          row.append(badge);
        }
        if (toolsOnly && ex.description) {
          const summary = doc.createElement("small");
          summary.className = "oc-mp-summary";
          summary.textContent = ex.description;
          row.append(summary);
        }
        row.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
        row.addEventListener("click", () => { close(); this._delegate.onExtra?.(ex.key); });
        row.addEventListener("mousemove", () => focusRow(visibleRows.indexOf(row), false));
        list.appendChild(row);
        rows.push(row);
        header.rows.push(row);
        row._kind = "models";
        row._type = "\u9009\u9879";
        row._provider = "\u9009\u9879";
        row._ocSearch = [ex.label, ex.alias, ex.description, ex.badge].filter(Boolean).join("\n").toLowerCase();
        if (selected) selectedRow = row;
      }
    }
    for (const [label3, groupModels] of groups) {
      const h = doc.createElement("div");
      h.className = "oc-mp-h";
      const t = doc.createElement("span");
      t.textContent = label3;
      t.title = label3;
      const c = doc.createElement("span");
      c.className = "oc-mp-count";
      c.textContent = String(groupModels.length);
      h.append(t, c);
      list.appendChild(h);
      const header = { el: h, label: label3, count: groupModels.length, countEl: c, rows: [], hidden: false };
      headers.push(header);
      for (const model of groupModels) {
        const row = doc.createElement("div");
        const selected = ocMulti ? ocMultiIds().includes(model.identifier) : model.identifier === this._selectedModel?.identifier;
        const isGoneRow = model === selectedGone;
        const isDutyModel = !isGoneRow && (String(model.metadata?.id || "").startsWith("oc-duty:") || model.metadata?.version === "duty");
        const rawDutyStatus = isDutyModel ? String(model.metadata?.infoText?.dutyStatus || (String(model.metadata?.detail || "").includes("断线") ? "断线等待中" : "值守中")).trim() : "";
        const dutyInUse = isDutyModel && (rawDutyStatus.startsWith("使用中") || rawDutyStatus.startsWith("断线 · 使用中"));
        const formatDutyShort = (s) => {
          const cps = Array.from(String(s || "").trim());
          return cps.length > 26 ? cps.slice(0, 26).join("") + "..." : cps.join("");
        };
        row.className = "oc-mp-row" + (selected ? " selected" : "") + (isGoneRow ? " oc-mp-gone" : "") + (dutyInUse ? " oc-mp-in-use" : "");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(selected));
        row.title = isGoneRow ? `${model.metadata.name}（该模型已不存在或已下线；切换到其他模型后此项自动消失）` : (model.metadata.tooltip || (rawDutyStatus ? `${model.metadata.name} · ${rawDutyStatus}` : model.metadata.name));
        const name = doc.createElement("span");
        name.className = "oc-mp-name";
        name.textContent = model.metadata.name;
        row.append(renderIcon(selected ? Codicon.check : Codicon.blank), name);
        if (isGoneRow) {
          const tag = doc.createElement("span");
          tag.className = "oc-mp-gone-tag";
          tag.textContent = "\u5DF2\u4E0B\u7EBF/\u4E0D\u5B58\u5728";
          row.appendChild(tag);
        } else if (isDutyModel && rawDutyStatus) {
          const dutyTag = doc.createElement("span");
          dutyTag.className = "oc-mp-duty";
          dutyTag.textContent = formatDutyShort(rawDutyStatus);
          row.appendChild(dutyTag);
        }
        row.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
        // AllDe dropdown-unify-20261210: 与「思考强度」一致，选完不关：原位改勾选，点外部或 Esc 关闭
        row._ocId = model.identifier;
        row.addEventListener("click", () => { if (ocMulti) { ocToggle(model); return; } markSelected(row); onSelect(model); });
        row.addEventListener("mousemove", () => focusRow(visibleRows.indexOf(row), false));
        list.appendChild(row);
        rows.push(row);
        header.rows.push(row);
        row._kind = isDutyModel ? "duty" : model.metadata.version === "group" || label3 === "模型分组" ? "groups" : "models";
        const raw = String(model.metadata.family || model.metadata.name);
        const prefix = raw.match(/^(?:[^：:]+[：:]\s*)?(text|image|video|audio|voice|speech|music|embedding|rerank|chat|vision|code|tts|stt|search|multimodal)\//i)?.[1]?.toLowerCase();
        const rawHead = raw.match(/^([^：:/]{1,32})[：:/]/)?.[1] || "";
        row._type = ({text:"文本",chat:"文本",search:"搜索",image:"图片",video:"视频",audio:"音频",voice:"语音",speech:"语音",music:"音乐",embedding:"向量",rerank:"重排",vision:"视觉",code:"代码",tts:"语音合成",stt:"语音识别",multimodal:"多模态"})[prefix] || (rawHead && !ocVendorOrModeRe.test(rawHead) ? rawHead : "通用");
        row._provider = label3;
        const rateBadge = !isGoneRow && !isDutyModel ? String(model.metadata?.infoText?.rateBadge || "").trim() : "";
        const rateFree = !isGoneRow && !isDutyModel && model.metadata?.infoText?.rateFree === true;
        if (row._kind === "models") {
          if (rateBadge) {
            const rateTag = doc.createElement("span");
            rateTag.className = "oc-mp-rate" + (rateFree ? " is-free" : "");
            rateTag.textContent = rateBadge;
            { const rm = /(\d+(?:\.\d+)?)/.exec(rateBadge); const rn = rateFree ? 0 : (rm ? Number(rm[1]) : NaN); if (Number.isFinite(rn)) { const rh = rn <= 1 ? 120 - 60 * rn : Math.max(0, 60 - 60 * Math.log10(Math.min(rn, 10))); const rc = "hsl(" + Math.round(rh) + " 78% 56%)"; rateTag.style.setProperty("color", rc, "important"); rateTag.style.setProperty("border-color", "color-mix(in srgb, " + rc + " 45%, transparent)", "important"); rateTag.style.setProperty("background", "color-mix(in srgb, " + rc + " 14%, transparent)", "important"); } }
            row.append(rateTag);
          }
          const typeLabel = doc.createElement("small");
          typeLabel.className = "oc-mp-badge";
          typeLabel.textContent = ocVariantPrefix(raw) || row._type;
          row.append(typeLabel);
          name.textContent = String(model.metadata.name).replace(/^(text|image|video|audio|music|embedding|rerank|voice|speech|chat|code|vision|tts|stt|search|multimodal)\//i,"");
        }
        row._ocSearch = [label3, row._type, raw, model.metadata.name, model.metadata.id, model.identifier, rawDutyStatus, rateBadge, rateFree ? "\u514D\u8D39 free" : ""].filter(Boolean).join("\n").toLowerCase();
        if (selected) selectedRow = row;
      }
    }
    const ocPaintMulti = () => {
      if (!ocMulti) return;
      const ids = ocMultiIds();
      for (const r of rows) {
        const i = ids.indexOf(r._ocId), on = i >= 0;
        r.classList.toggle("selected", on);
        r.setAttribute("aria-selected", String(on));
        r.firstChild?.replaceWith(renderIcon(on ? Codicon.check : Codicon.blank));
        let ord = r.querySelector(".oc-mp-ord");
        if (on && ids.length > 1) {
          if (!ord) { ord = doc.createElement("small"); ord.className = "oc-mp-ord"; r.children[1]?.after(ord); }
          ord.textContent = String(i + 1);
          ord.title = "\u7B2C " + (i + 1) + " \u4E2A";
        } else ord?.remove();
      }
      ocDone.lastChild.textContent = ids.length ? "\u5B8C\u6210\uFF08" + ids.length + "\uFF09" : "\u5B8C\u6210";
    };
    const ocToggle = (model) => {
      const ids = ocMultiIds().slice();
      const i = ids.indexOf(model.identifier);
      if (i >= 0) ids.splice(i, 1); else ids.push(model.identifier);
      ocMulti.set(ids);
      ocPaintMulti();
    };
    ocPaintMulti();
    if (!toolsOnly && !this.isRestrictedMode() && rows.length <= ocExtras.length && !this._languageModelsService.hasResolvedVendor?.("allde")) {
      void this._languageModelsService.selectLanguageModels({ vendor: "allde" }).catch(() => void 0);
    }
    const markSelected = (row) => {
      if (selectedRow && selectedRow !== row) {
        selectedRow.classList.remove("selected");
        selectedRow.setAttribute("aria-selected", "false");
        selectedRow.firstChild?.replaceWith(renderIcon(Codicon.blank));
      }
      if (selectedRow !== row) {
        row.classList.add("selected");
        row.setAttribute("aria-selected", "true");
        row.firstChild?.replaceWith(renderIcon(Codicon.check));
      }
      selectedRow = row;
    };
    let focusIndex = -1;
    const focusRow = (index, reveal) => {
      if (!visibleRows.length) { focusIndex = -1; rows.forEach((r) => r.classList.remove("focused")); return; }
      focusIndex = Math.max(0, Math.min(visibleRows.length - 1, index));
      [...rows,...agentRows].forEach((r) => r.classList.toggle("focused", r === visibleRows[focusIndex]));
      if (reveal) visibleRows[focusIndex].scrollIntoView({ block: "nearest" });
    };
    // AllDe: 搜索过滤——不匹配的模型隐藏，没有匹配模型的分类整组隐藏，分类计数显示匹配数
    let noMatch, kind = saved.kind || selectedRow?._kind || "models";
    // AllDe: 来源/类型筛选已删除，不再读取以前保存的筛选值（否则会悄悄只显示某个来源）
    let provider = "", type = "", agents = [], agentRows = [];
    let agentsReady=false, agentsFailed=false;
    const agentCount = () => agentsReady ? agents.filter(a=>a.running).length + "/" + agents.length : agentsFailed ? "!" : "…";
    const kindIcons = { agents:Codicon.organization, duty:Codicon.radioTower, models:Codicon.hubot, groups:Codicon.layers };
    const kinds = { agents:"子代理", duty:"值守", models:"模型", groups:"组" };
    const refreshFilters = () => {
      if (selectOnly) {
        nav.hidden = filters.hidden = true;
        search.placeholder = toolsOnly ? "搜索工具名称或描述" : "搜索模型、分类或提供商";
        search.setAttribute("aria-label", search.placeholder);
        return;
      }
      nav.replaceChildren();
      for (const [key, label] of Object.entries(kinds)) {
        const btn = doc.createElement("button"), count = doc.createElement("small");
        const icon = renderIcon(kindIcons[key]);
        icon.setAttribute("aria-hidden","true");
        btn.append(icon,doc.createTextNode(label));
        btn.title = label + " · Alt+" + (nav.childElementCount + 1);
        count.textContent = String(key === "agents" ? agentCount() : rows.filter(r => r._kind === key).length);
        if(key==="agents")btn.title+=" · 运行中 / 会话总数";
        btn.append(count);
        btn.setAttribute("aria-pressed", String(kind === key));
        btn.onclick = () => { kind = key; search.value = ""; resetView(); };
        nav.append(btn);
      }
      search.placeholder = kind === "agents" ? "搜索名字、任务或模型" : "搜索" + kinds[kind] + "、分类或提供商";
      search.setAttribute("aria-label",search.placeholder);
      filters.replaceChildren();
      const normal = rows.filter(r => r._kind === "models");
      const sources = [...new Set(normal.map(r => r._provider))];
      if (!sources.includes(provider)) provider = "";
      const types = [...new Set(normal.filter(r => !provider || r._provider === provider).map(r => r._type))];
      if (!types.includes(type)) type = "";
      const facets = (title, values, current, change) => {
        if (values.length < 2) return;
        const band = doc.createElement("div"), label = doc.createElement("span");
        const shorten = key => key.replace(/^(Arena\s*)?模型助手\s*[·•]\s*/i,"");
        const shortLabels = values.map(shorten);
        band.setAttribute("role","group");
        band.setAttribute("aria-label",title);
        label.textContent = title;
        band.append(label);
        for (const key of ["", ...values]) {
          const b = doc.createElement("button");
          const short = shorten(key);
          b.textContent = !key ? "不限" : short && shortLabels.indexOf(short) === shortLabels.lastIndexOf(short) ? short : key;
          b.title = key || "不限" + title;
          b.setAttribute("aria-pressed", String(current === key));
          b.onclick = () => { change(key); resetView(); };
          band.append(b);
        }
        filters.append(band);
        const reveal = band.querySelector("[aria-pressed=true]");
        if (reveal) band.scrollTop = Math.max(0, reveal.offsetTop - 2);
      };
      // 来源 / 类型 两行筛选按用户要求删除，只保留搜索框
      filters.classList.add("oc-mp-hide");
    };
    const resetView = () => {
      refreshFilters(); applyFilter(); list.scrollTop = 0;
      focusRow(Math.max(0,visibleRows.indexOf(selectedRow)),true); search.focus();
    };
    const applyFilter = () => {
      clear.hidden = !search.value;
      const q = search.value.trim().toLowerCase();
      visibleRows = [];
      for (const h of headers) {
        let n = 0;
        for (const r of h.rows) {
          const show = (selectOnly || r._kind === kind) && (kind !== "models" || ((!provider || r._provider === provider) && (!type || r._type === type))) && (!q || r._ocSearch.includes(q));
          r.classList.toggle("oc-mp-hide", !show);
          if (show) { n++; visibleRows.push(r); }
        }
        h.hidden = n === 0;
        h.el.classList.toggle("oc-mp-hide", h.hidden);
        h.count = n;
        h.countEl.textContent = String(n);
      }
      for (const row of agentRows) {
        const show = kind === "agents" && (!q || row._ocSearch.includes(q));
        row.classList.toggle("oc-mp-hide", !show);
        if (show) visibleRows.push(row);
      }
      if (!visibleRows.length) {
        if (!noMatch) { noMatch = doc.createElement("div"); noMatch.className = "oc-mp-empty"; list.appendChild(noMatch); }
        noMatch.textContent = toolsOnly ? "没有匹配的工具" : q ? "没有匹配的" + kinds[kind] : ({
          agents:!agentsReady?(agentsFailed?"暂时无法读取子代理，正在重试…":"正在读取子代理…"):"尚未创建子代理。主对话或协作成员派出任务后，会在这里显示。",
          duty:"暂无值守中的 AI", groups:"暂无模型组，可在配置中创建",
          models:!this._languageModelsService.hasResolvedVendor?.("allde") ? "正在加载模型…" : "暂无可用模型，请先配置提供商"
        })[kind];
        noMatch.classList.remove("oc-mp-hide");
      } else noMatch?.classList.add("oc-mp-hide");
    };
    const disposables = new DisposableStore();
    let ocRelease;
    const close = () => {
      if (this._ocPicker !== handle) return;
      this._ocPicker = void 0;
      ocRelease?.();
      disposables.dispose();
      if (parentMenu) {
        if (anchorElement.hasAttribute("aria-haspopup")) anchorElement.setAttribute("aria-expanded", "false");
        if (root.contains(doc.activeElement)) anchorElement.closest(".monaco-list")?.focus({ preventScroll: true });
      }
      ocAnimatedRemove(root); // AllDe motion-20261217: 轻微淡出
      this._nameButton?.setAttribute("aria-expanded", "false");
      this._delegate.onPickerClose?.();
    };
    const handle = { dispose: close };
    this._ocPicker = handle;
    // 子层留在父 context-view 内，共享它的外部点击、焦点跟踪和互斥生命周期。
    if (parentMenu) anchorElement.setAttribute("aria-expanded", "true");
    else ocRelease = ocClaimExclusivePopup(close, this);
    let polling = false;
    const loadAgents = async () => {
      if (polling) return;
      polling = true;
      try {
        const next = await this._commandService.executeCommand("allde.subagents.list");
        if (this._ocPicker !== handle) return;
        if (!Array.isArray(next)) throw Error("Missing agent list");
        if (agentsReady && JSON.stringify(agents) === JSON.stringify(next)) return;
        agentsReady=true;agentsFailed=false;
        const activeId = visibleRows[focusIndex]?._agentId;
        agents = next;
        for (const r of agentRows) r.remove();
        agentRows = agents.map(a => {
          const row = doc.createElement("div"), name = doc.createElement("span"), status = doc.createElement("b"), task = doc.createElement("small");
          row.className = "oc-mp-row oc-mp-agent"; row.setAttribute("role","option");
          name.className = "oc-mp-name"; name.textContent = a.name;
          status.textContent = a.status + "  ›";
          row.classList.toggle("is-running",!!a.running);
          task.textContent = [a.source,a.model,a.tool,a.task].filter(Boolean).join(" · ");
          row.title = name.textContent + " · " + task.textContent + " · 打开对话";
          row._ocSearch = row.title.toLowerCase(); row._agentId = a.id;
          row.append(name,status,task); list.append(row);
          row.onmousemove = () => focusRow(visibleRows.indexOf(row),false);
          row.onclick = () => { close(); void this._commandService.executeCommand("allde.subagents.open",a.id); };
          return row;
        });
        nav.firstChild.lastChild.textContent = agentCount();
        applyFilter();
        if (kind === "agents") focusRow(Math.max(0,visibleRows.findIndex(r => r._agentId === activeId)),false);
      } catch {
        if(this._ocPicker===handle && !agentsReady){
          agentsFailed=true; nav.firstChild.lastChild.textContent=agentCount(); applyFilter();
        }
      } finally { polling = false; }
    };
    if (!selectOnly) {
      const timer = win.setInterval(loadAgents, 950);
      disposables.add({ dispose: () => win.clearInterval(timer) });
    }
    foot.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
    foot.addEventListener("click", () => {
      close();
      void this._commandService.executeCommand("allde.manageProviders");
    });
    if (ocDone) {
      ocDone.addEventListener("mousedown", (e) => { e.preventDefault(); e.stopPropagation(); });
      ocDone.addEventListener("click", () => close());
    }
    root.addEventListener("keydown", (e) => {
      if (selectOnly) e.stopPropagation();
      if (!selectOnly && e.altKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); nav.children[Number(e.key)-1].click(); return; }
      if (e.isComposing || (e.key !== "Escape" && ["SELECT","BUTTON"].includes(e.target.tagName))) return;
      if (ocMulti && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); close(); return; }
      if (e.key === "Escape") { e.preventDefault(); close(); if (!parentMenu) anchorElement.focus?.(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); focusRow(focusIndex + 1, true); }
      else if (e.key === "ArrowUp") { e.preventDefault(); focusRow(focusIndex - 1, true); }
      else if ((e.key === "Enter" || (e.key === " " && !search.value)) && focusIndex >= 0 && visibleRows[focusIndex]) { e.preventDefault(); visibleRows[focusIndex].click(); }
    });
    search.addEventListener("input", () => {
      applyFilter();
      if (search.value.trim()) { list.scrollTop = 0; focusRow(0, false); }
      else {
        const sel = selectedRow && visibleRows.indexOf(selectedRow);
        focusRow(sel >= 0 ? sel : 0, true);
      }
    });
    const outside = (e) => {
      if (parentMenu && anchorElement.contains(e.target)) return;
      if (!root.contains(e.target) && !this._domNode?.contains(e.target)) close();
    };
    disposables.add(addDisposableListener(doc, "mousedown", outside, true));
    // AllDe popup-exclusive-20261217: 工具栏按钮在 pointerdown 里 preventDefault 时浏览器不再派发 mousedown，点外部也要能关
    disposables.add(addDisposableListener(doc, "pointerdown", outside, true));
    // AllDe oc-mp-esc-global: 焦点不在弹窗里（例如还没有模型、搜索框没拿到焦点）时 Esc 也能关闭
    disposables.add(addDisposableListener(doc, "keydown", (e) => {
      if (e.key !== "Escape" || root.contains(doc.activeElement)) return;
      e.preventDefault(); e.stopPropagation(); close();
    }, true));
    disposables.add(addDisposableListener(win, "resize", () => close()));
    disposables.add(addDisposableListener(win, "blur", () => close()));
    // AllDe: 打开期间模型列表变化（扩展晚于界面完成加载）时原位刷新
    if (!toolsOnly) disposables.add(this._languageModelsService.onDidChangeLanguageModels(() => {
      if (this._ocPicker !== handle) return;
      const query = search.value, scroll = list.scrollTop;
      close();
      if (anchorElement.isConnected) this._showAllDePicker(anchorElement, this.isRestrictedMode() ? [] : this._getPickerModels(), onSelect, query, {kind, provider, type, scroll});
    }));
    host.appendChild(root);
    if (selectOnly && root.showPopover) {
      // 顶层绘制，不受弹窗/菜单过渡动画的 transform 或裁剪影响，DOM 归属保持不变。
      root.popover = "manual";
      Object.assign(root.style, { inset: "auto", margin: "0", padding: "0" });
      root.showPopover();
    }
    const place = () => {
      const field = parentMenu && anchorElement.querySelector(".title");
      const rect = (field || anchorElement).getBoundingClientRect();
      const aboveRoom = rect.top - 12, belowRoom = win.innerHeight - rect.bottom - 12;
      const above = selectOnly ? belowRoom < 300 && aboveRoom > belowRoom : aboveRoom >= 250 || aboveRoom >= belowRoom;
      root.style.maxHeight = Math.max(0, Math.min(502, above ? aboveRoom : belowRoom)) + "px";
      root.style.left = Math.max(8, Math.min(rect.left, win.innerWidth - root.offsetWidth - 8)) + "px";
      root.style.bottom = above ? win.innerHeight - rect.top + 4 + "px" : "auto";
      root.style.top = above ? "auto" : rect.bottom + 4 + "px";
      root.style.transformOrigin = above ? "bottom left" : "top left";
    };
    place();
    if (parentMenu) {
      const watch = new win.MutationObserver(() => {
        if (!anchorElement.isConnected || !anchorElement.classList.contains("oc-km-select")) close();
        else place();
      });
      watch.observe(anchorElement.closest(".action-widget"), { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
      disposables.add({ dispose: () => watch.disconnect() });
    }
    refreshFilters(); applyFilter(); if (!selectOnly) void loadAgents();
    if (search.value.trim()) {
      list.scrollTop = 0;
      focusRow(0, false);
    } else if (selectOnly && ocExtras.length) {
      // 策略项在列表顶部；不要让回车键选中屏幕外的原模型。
      focusRow(Math.max(0, visibleRows.indexOf(selectedRow)), !!selectedRow);
    } else if (visibleRows.includes(selectedRow)) {
      list.scrollTop = Math.max(0, selectedRow.offsetTop - (list.clientHeight - selectedRow.offsetHeight) / 2);
      focusRow(visibleRows.indexOf(selectedRow), false);
    }
    if (saved.scroll != null) list.scrollTop = saved.scroll;
    this._nameButton?.setAttribute("aria-expanded", "true");
    // AllDe: 打开即聚焦搜索框，方向键/回车/Esc 由 root 的 keydown 统一处理
    search.focus();
    search.setSelectionRange(search.value.length, search.value.length);
  }
  _updateBadge() {
    if (this._badgeIcon) {
      if (this._badge) {
        const icon2 = this._badge === "info" ? Codicon.info : Codicon.warningCompact;
        reset(this._badgeIcon, renderIcon(icon2));
        this._badgeIcon.style.display = "";
        this._badgeIcon.classList.toggle("info", this._badge === "info");
        this._badgeIcon.classList.toggle("warning", this._badge === "warning");
      } else {
        this._badgeIcon.style.display = "none";
      }
    }
  }
  _renderLabel() {
    if (!this._domNode || !this._nameButton) {
      return;
    }
    const name = this._selectedModel ? getLanguageModelDisplayNameWithSubscriptionSource(this._selectedModel) : void 0;
    const pickerModelsNow = this._getPickerModels();
    const isSelectedGone = Boolean(this._selectedModel && !pickerModelsNow.some((m) => m.identifier === this._selectedModel.identifier) && (this._languageModelsService.hasResolvedVendor?.(this._selectedModel.metadata?.vendor ?? "allde") !== false));
    // AllDe keep-gone-model: 绝不因模型下线/提供商变更而自动切到同名或其它提供商的模型；保留原模型并标记不可用
    const { reason, activating, genericNoModels, noModels: noModelsAvailable } = this._availability();
    const restrictedMode = reason === "restricted" /* Restricted */;
    const setupRequired = reason === "setupRequired" /* SetupRequired */;
    const unavailable = reason !== void 0;
    const nameChildren = [];
    const modelIcon = this._selectedModel ? this._delegate.getPresentationOptions().showModelIcon ? getCompactModelPickerIcon(this._selectedModel) : this._selectedModel.metadata.statusIcon ? getCompactCodicon(this._selectedModel.metadata.statusIcon) : void 0 : void 0;
    const compact2 = this._compact?.get() ?? false;
    if (modelIcon && (!noModelsAvailable || isSelectedGone)) {
      nameChildren.push(renderIcon(modelIcon));
    }
    const modelLabel = unavailable ? localize(12623, null) : activating ? localize(12616, null) : (genericNoModels && !name) ? (this._usesAllDeProviders() ? localize(12628, null) : localize(12624, null)) : name ?? localize(12620, null);
    const allDeLabel = this._usesAllDeProviders(); // AllDe: 始终显示当前所选模型名称
    const showModelLabel = !compact2 || !modelIcon || noModelsAvailable || allDeLabel;
    if (showModelLabel) {
      const labelEl = $("span.chat-input-picker-label", void 0, modelLabel);
      if (allDeLabel) {
        labelEl.style.maxWidth = "200px";
        labelEl.style.overflow = "hidden";
        labelEl.style.textOverflow = "ellipsis";
        labelEl.style.whiteSpace = "nowrap";
        const selectedRate = String(this._selectedModel?.metadata?.infoText?.rateBadge || "").trim();
        labelEl.title = this._selectedModel ? (isSelectedGone ? `${modelLabel} \xB7 该模型已不存在或已下线（点击可切换到其他模型）` : `${modelLabel}${selectedRate ? " \xB7 " + selectedRate : ""}${this._selectedModel.metadata.detail ? " \xB7 " + this._selectedModel.metadata.detail : ""}`) : modelLabel;
      }
      nameChildren.push(labelEl);
    }
    if (this._badgeIcon) {
      nameChildren.push(this._badgeIcon);
    }
    reset(this._nameButton, ...nameChildren);
    this._domNode.classList.toggle("icon-only", !showModelLabel);
    this._domNode.classList.toggle("oc-model-gone", isSelectedGone);
    if (this._configButton) {
      this._configuration.renderButton(this._configButton, compact2, noModelsAvailable);
    }
    const ariaLabel = restrictedMode ? localize(12618, null) : setupRequired ? localize(12619, null) : localize(12617, null, modelLabel);
    this._domNode.ariaLabel = ariaLabel;
    this._nameButton.ariaLabel = ariaLabel;
  }
};

ModelPickerWidget = __decorateClass([
  __decorateParam(1, IActionWidgetService),
  __decorateParam(2, ICommandService),
  __decorateParam(3, IOpenerService),
  __decorateParam(4, ITelemetryService),
  __decorateParam(5, ILanguageModelsService),
  __decorateParam(6, IProductService),
  __decorateParam(7, IChatEntitlementService),
  __decorateParam(8, IUpdateService),
  __decorateParam(9, IUriIdentityService),
  __decorateParam(10, IDefaultAccountService),
  __decorateParam(11, IWorkspaceTrustManagementService),
  __decorateParam(12, IWorkspaceTrustRequestService),
  __decorateParam(13, IStorageService),
  __decorateParam(14, IConfigurationService),
  __decorateParam(15, IInstantiationService)
], ModelPickerWidget);
export { CACHE_BREAK_HINT_DISMISSED_STORAGE_KEY, ModelPickerWidget, ocPickerGroupLabel, ocPickerModelEntries };

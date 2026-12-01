// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/input/chatQueuePickerActionItem.ts
import { ActionViewItem, BaseActionViewItem } from "./module-0476.mjs";
import { Action } from "./module-0082.mjs";
import { localize } from "./module-0001.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { $, EventType, ModifierKeyEmitter, addDisposableListener, append } from "./module-0075.mjs";
import { ChatAskInSideChatAction, ChatQueueMessageAction, ChatSteerWithMessageAction, ChatStopAndSendAction } from "./module-2574.mjs";
import { StandardKeyboardEvent } from "./module-0022.mjs";
import { ChatSubmitAction } from "./module-2062.mjs";
import { coalesce } from "./module-0007.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IActionWidgetService } from "./module-0553.mjs";
import { IKeybindingService } from "./module-0352.mjs";
import { IContextKeyService } from "./module-0089.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { IChatSideChatService } from "./module-2317.mjs";
import { ActionWidgetDropdownActionViewItem } from "./module-2059.mjs";
import { Disposable } from "./module-0012.mjs";
import { MenuId, SubmenuItemAction } from "./module-0092.mjs";
import { IActionViewItemService } from "./module-0518.mjs";


// src/vs/workbench/contrib/chat/browser/widget/input/chatQueuePickerActionItem.ts
/* ocsm:picker */
// OpenCode chat-send-menu-20261124: while a reply is in progress this is the ONLY send/stop button (core Cancel button is hidden then).
// Primary click = default action (Stop and Send; or Steer / Add to Queue per chat.requestQueuing.defaultAction);
// with an empty input it stops the reply. Dropdown: Stop and Send / Add to Queue / Steer with Message / Stop,
// each with its keybinding.
var ChatQueuePickerActionItem = class extends BaseActionViewItem {
  constructor(action, _options, commandService, configurationService, actionWidgetService, keybindingService, contextKeyService, telemetryService, chatWidgetService, chatSideChatService) {
    super(void 0, action);
    this.commandService = commandService;
    this.configurationService = configurationService;
    this.keybindingService = keybindingService;
    this.contextKeyService = contextKeyService;
    this.chatWidgetService = chatWidgetService;
    this.chatSideChatService = chatSideChatService;
    this._altKeyPressed = false;
    this._primaryActionAction = this._register(new Action(
      "chat.queuePickerPrimary",
      localize(12511, null),
      ThemeIcon.asClassName(Codicon.arrowUpCompact),
      true,
      () => this._runDefaultAction()
    ));
    this._primaryAction = this._register(new ActionViewItem(void 0, this._primaryActionAction, { icon: true, label: false }));
    this._updatePrimaryAction();
    const ocWatchedKeys = /* @__PURE__ */ new Set([ChatContextKeys.editingRequestType.key, ChatContextKeys.inputHasText.key, ChatContextKeys.requestInProgress.key]);
    this._register(this.contextKeyService.onDidChangeContext((e) => {
      if (e.affectsSome(ocWatchedKeys)) {
        this._updatePrimaryAction();
      }
    }));
    const dropdownAction = this._register(new Action("chat.queuePickerDropdown", localize(12508, null)));
    this._dropdown = this._register(new ChevronActionWidgetDropdown(
      dropdownAction,
      {
        actionProvider: { getActions: () => this._getDropdownActions() },
        showItemKeybindings: true
      },
      actionWidgetService,
      this.keybindingService,
      this.contextKeyService,
      telemetryService
    ));
    this._register(this.configurationService.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("chat.requestQueuing.defaultAction")) {
        this._updatePrimaryAction();
      }
    }));
    this._register(ModifierKeyEmitter.getInstance().event((status2) => {
      if (this._altKeyPressed !== status2.altKey) {
        this._altKeyPressed = status2.altKey;
        this._updatePrimaryAction();
      }
    }));
  }
  _defaultMode() {
    const value = this.configurationService.getValue("chat.requestQueuing.defaultAction");
    return value === "steer" ? "steer" : value === "queue" ? "queue" : "stopAndSend";
  }
  _isSteerDefault() {
    return this._defaultMode() === "steer";
  }
  _hasText() {
    return !!this.contextKeyService.getContextKeyValue(ChatContextKeys.inputHasText.key);
  }
  _isEditingPendingRequest() {
    const editing = this.contextKeyService.getContextKeyValue(ChatContextKeys.editingRequestType.key);
    return editing === ChatContextKeys.EditingRequestType.Queue || editing === ChatContextKeys.EditingRequestType.Steer;
  }
  _effectiveMode() {
    const editing = this.contextKeyService.getContextKeyValue(ChatContextKeys.editingRequestType.key);
    const mode = editing === ChatContextKeys.EditingRequestType.Steer ? "steer" : editing === ChatContextKeys.EditingRequestType.Queue ? "queue" : this._defaultMode();
    // Alt held: show what Alt+Enter does (Add to Queue; Steer when queue is the default)
    return this._altKeyPressed ? mode === "queue" ? "steer" : "queue" : mode;
  }
  _isEffectiveSteer() {
    return this._effectiveMode() === "steer";
  }
  _isStopOnly() {
    return !this._hasText() && !this._isEditingPendingRequest();
  }
  _updatePrimaryAction() {
    const a = this._primaryActionAction;
    if (!a) {
      return;
    }
    if (this._isStopOnly()) {
      a.label = localize(14432, null);
      a.class = ThemeIcon.asClassName(Codicon.stopCircle);
      a.enabled = true;
      return;
    }
    const mode = this._effectiveMode();
    a.enabled = this._hasText();
    if (this._isEditingPendingRequest()) {
      a.label = mode === "steer" ? localize(12510, null) : localize(12509, null);
      a.class = ThemeIcon.asClassName(Codicon.arrowUpCompact);
      return;
    }
    a.label = mode === "steer" ? localize(12513, null) : mode === "queue" ? localize(12506, null) : localize(12511, null);
    a.class = ThemeIcon.asClassName(mode === "steer" ? Codicon.newLine : mode === "queue" ? Codicon.add : Codicon.arrowUpCompact);
  }
  _pickerOwner() {
    const widgets = this.chatWidgetService.getAllWidgets();
    const host = this._ocPickerHost;
    const byDom = host && widgets.filter((w) => w.domNode?.contains(host));
    const widget = byDom?.find((w) => !byDom.some((other) => other !== w && w.domNode.contains(other.domNode)))
      ?? widgets.find((w) => w.scopedContextKeyService === this.contextKeyService);
    const sessionResource = widget?.viewModel?.sessionResource;
    return sessionResource ? { widget, sessionResource } : undefined;
  }
  _runForOwner(id, owner) {
    if (!owner || this._pickerOwner()?.widget !== owner.widget || owner.widget.viewModel?.sessionResource?.toString() !== owner.sessionResource.toString()) return;
    return this.commandService.executeCommand(id, owner);
  }
  _runDefaultAction() {
    if (this._isStopOnly()) {
      this._runForOwner("workbench.action.chat.cancel", this._pickerOwner());
      return;
    }
    const mode = this._effectiveMode();
    const actionId = mode === "steer" ? ChatSteerWithMessageAction.ID : mode === "queue" ? ChatQueueMessageAction.ID : ChatStopAndSendAction.ID;
    this._runForOwner(actionId, this._pickerOwner());
  }
  render(container3) {
    super.render(container3);
    this._ocPickerHost = container3;
    container3.classList.add("monaco-dropdown-with-default", "oc-chat-send-menu");
    const primaryContainer = $(".action-container");
    this._primaryAction.render(append(container3, primaryContainer));
    this._register(addDisposableListener(primaryContainer, EventType.KEY_DOWN, (e) => {
      const event = new StandardKeyboardEvent(e);
      if (event.equals(17 /* RightArrow */)) {
        this._primaryAction.blur();
        this._dropdown.focus();
        event.stopPropagation();
      }
    }));
    const dropdownContainer = $(".dropdown-action-container");
    this._dropdown.render(append(container3, dropdownContainer));
    this._register(addDisposableListener(dropdownContainer, EventType.KEY_DOWN, (e) => {
      const event = new StandardKeyboardEvent(e);
      if (event.equals(15 /* LeftArrow */)) {
        this._dropdown.setFocusable(false);
        this._primaryAction.focus();
        event.stopPropagation();
      }
    }));
  }
  focus(fromRight) {
    if (fromRight) {
      this._dropdown.focus();
    } else {
      this._primaryAction.focus();
    }
  }
  blur() {
    this._primaryAction.blur();
    this._dropdown.blur();
  }
  setFocusable(focusable) {
    this._primaryAction.setFocusable(focusable);
    this._dropdown.setFocusable(focusable);
  }
  _getDropdownActions() {
    const mode = this._defaultMode();
    const hasText = this._hasText();
    const lookupContext = this.contextKeyService.createOverlay([
      [ChatContextKeys.inputHasText.key, true],
      [ChatContextKeys.inChatInput.key, true],
      [ChatContextKeys.requestInProgress.key, true],
      [ChatContextKeys.hasActiveRequest.key, true]
    ]);
    const lookup = (id) => this.keybindingService.lookupKeybinding(id, lookupContext, true);
    const owner = this._pickerOwner();
    const run = (id) => () => this._runForOwner(id, owner);
    const sendAction = {
      id: ChatStopAndSendAction.ID,
      label: localize(12511, null),
      tooltip: "",
      enabled: hasText,
      checked: mode === "stopAndSend",
      icon: Codicon.arrowRight,
      class: void 0,
      keybinding: lookup(ChatStopAndSendAction.ID),
      hover: {
        content: localize(12512, null)
      },
      run: run(ChatStopAndSendAction.ID)
    };
    const queueAction = {
      id: ChatQueueMessageAction.ID,
      label: localize(12506, null),
      tooltip: "",
      enabled: hasText,
      checked: mode === "queue",
      icon: Codicon.add,
      class: void 0,
      keybinding: lookup(ChatQueueMessageAction.ID),
      hover: {
        content: localize(12507, null)
      },
      run: run(ChatQueueMessageAction.ID)
    };
    const steerAction = {
      id: ChatSteerWithMessageAction.ID,
      label: localize(12513, null),
      tooltip: "",
      enabled: hasText,
      checked: mode === "steer",
      icon: Codicon.newLine,
      class: void 0,
      keybinding: lookup(ChatSteerWithMessageAction.ID),
      hover: {
        content: localize(12514, null)
      },
      run: run(ChatSteerWithMessageAction.ID)
    };
    const stopAction = {
      id: "workbench.action.chat.cancel",
      label: localize(14432, null),
      tooltip: "",
      enabled: true,
      icon: Codicon.stopCircle,
      class: void 0,
      keybinding: lookup("workbench.action.chat.cancel"),
      run: run("workbench.action.chat.cancel")
    };
    const askInSideChatAction = hasText && this._canAskInSideChat() ? {
      id: ChatAskInSideChatAction.ID,
      label: localize(12504, null),
      tooltip: "",
      enabled: true,
      icon: Codicon.commentDiscussion,
      class: void 0,
      hover: {
        content: localize(12505, null)
      },
      run: run(ChatAskInSideChatAction.ID)
    } : void 0;
    return coalesce([sendAction, queueAction, steerAction, stopAction, askInSideChatAction]);
  }
  /**
   * Side chats are provided by the layer hosting the conversation (today the
   * Agents window), so the entry is offered only once a provider reports the
   * current conversation can branch one.
   */
  _canAskInSideChat() {
    const sessionResource = this._pickerOwner()?.sessionResource;
    return !!sessionResource && this.chatSideChatService.canAskInSideChat(sessionResource);
  }
};

ChatQueuePickerActionItem = __decorateClass([
  __decorateParam(2, ICommandService),
  __decorateParam(3, IConfigurationService),
  __decorateParam(4, IActionWidgetService),
  __decorateParam(5, IKeybindingService),
  __decorateParam(6, IContextKeyService),
  __decorateParam(7, ITelemetryService),
  __decorateParam(8, IChatWidgetService),
  __decorateParam(9, IChatSideChatService)
], ChatQueuePickerActionItem);

var ChevronActionWidgetDropdown = class extends ActionWidgetDropdownActionViewItem {
  renderLabel(element) {
    element.classList.add("codicon", "codicon-chevron-down");
    return null;
  }
};

var ChatQueuePickerRendering = class extends Disposable {
  static {
    this.ID = "chat.queuePickerRendering";
  }
  constructor(actionViewItemService) {
    super();
    this._register(actionViewItemService.register(MenuId.ChatExecute, MenuId.ChatExecuteQueue, (action, options3, instantiationService) => {
      if (!(action instanceof SubmenuItemAction)) {
        return void 0;
      }
      return instantiationService.createInstance(ChatQueuePickerActionItem, action, options3);
    }));
  }
};

ChatQueuePickerRendering = __decorateClass([
  __decorateParam(0, IActionViewItemService)
], ChatQueuePickerRendering);
export { ChatQueuePickerActionItem, ChevronActionWidgetDropdown, ChatQueuePickerRendering };

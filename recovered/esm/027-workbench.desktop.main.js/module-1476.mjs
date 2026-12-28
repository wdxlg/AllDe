// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/actions/chatActions.ts
import { AllDeBridgeSessionView as OcBridgeSessionView } from "./module-2764.mjs";
import { Disposable } from "./module-0012.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { registerWorkbenchContribution2, WorkbenchPhase } from "./module-0870.mjs";
import { CompositeDragAndDropObserver, DraggedEditorIdentifier } from "./module-1381.mjs";
import { LocalSelectionTransfer } from "./module-0273.mjs";
import { IEditorGroupsService } from "./module-0933.mjs";
import { EditorPane } from "./module-1089.mjs";
import { EditorPaneDescriptor } from "./module-1084.mjs";
import { EditorExtensions } from "./module-0925.mjs";
import { Registry } from "./module-0090.mjs";
import { SyncDescriptor } from "./module-0134.mjs";
import { EditorInput } from "./module-0928.mjs";
import { IEditorService } from "./module-0934.mjs";
import { IThemeService } from "./module-0287.mjs";
import { IStorageService } from "./module-0512.mjs";
import { localize, localize2 } from "./module-0001.mjs";
import { product_default } from "./module-0139.mjs";
import { Action2, MenuId, MenuRegistry, registerAction2 } from "./module-0092.mjs";
import { Codicon } from "./module-0085.mjs";
import { ContextKeyExpr, RawContextKey, IContextKeyService } from "./module-0089.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { IChatService, IChatToolInvocation } from "./module-0972.mjs";
import { ChatViewId, IChatWidgetService, isIChatViewViewContext } from "./module-0981.mjs";
import { ILanguageModelToolsService, ToolAndToolSetEnablementMap, isToolSet } from "./module-0990.mjs";
import { IHostService } from "./module-1117.mjs";
import { IChatAgentService } from "./module-0974.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IFileService } from "./module-0269.mjs";
import { ILanguageModelsService } from "./module-0967.mjs";
import { ISCMService } from "./module-1080.mjs";
import { ILogService } from "./module-0095.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { isAncestorOfActiveElement } from "./module-0075.mjs";
import { convertBufferToScreenshotVariable } from "./module-1475.mjs";
import { URI } from "./module-0032.mjs";
import { basename2 } from "./module-0034.mjs";
import { SCMHistoryItemChangeRangeContentProvider } from "./module-1467.mjs";
import { Event2 } from "./module-0017.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { timeout } from "./module-0036.mjs";
import { getDefaultNewChatSessionTypeAndReason } from "./module-0964.mjs";
import { getChatSessionType, getNewChatSessionResource } from "./module-0961.mjs";
import { ChatMode } from "./module-1470.mjs";
import { IWorkbenchLayoutService } from "./module-1118.mjs";
import { IViewsService } from "./module-1246.mjs";
import { IViewDescriptorService, Extensions13, defaultViewIcon } from "./module-1093.mjs";
import { ViewPane } from "./module-1335.mjs";
import { ViewPaneContainer } from "./module-1382.mjs";
import { ServiceCollection } from "./module-0440.mjs";
import { IEditorProgressService } from "./module-0446.mjs";
import { IWebviewWorkbenchService } from "./module-1120.mjs";
import { asWebviewUri } from "./module-1911.mjs";
import { getWindows as ocPreviewGetWindows, onDidRegisterWindow as ocPreviewOnDidRegisterWindow } from "./module-0075.mjs";
import { FileAccess } from "./module-0033.mjs";
import { renderMarkdownDocument, DEFAULT_MARKDOWN_STYLES } from "./module-2746.mjs";
import { IExtensionService } from "./module-0887.mjs";
import { IHoverService as ocAe12IHoverService } from "./module-0520.mjs";
import { getDefaultHoverDelegate as ocDockHoverDelegate, createInstantHoverDelegate as ocDockInstantHover } from "./module-0448.mjs";
import { WorkbenchToolBar as OcWorkbenchToolBar } from "./module-0519.mjs";
import { prepareActions as ocPrepareActions } from "./module-0477.mjs";
import { createActionViewItem as ocCreateActionViewItem } from "./module-0516.mjs";
import { toAction as ocToAction, Separator as OcSeparator } from "./module-0082.mjs";
import { IKeybindingService as OcKeybindingService } from "./module-0352.mjs";
import { ILanguageService } from "./module-0133.mjs";
import { WebviewInput } from "./module-1116.mjs";
import { ActiveEditorContext } from "./module-0949.mjs";
import { ChatEditorInput, showClearEditingSessionConfirmation } from "./module-1111.mjs";
import { ACTIVE_GROUP, AUX_WINDOW_GROUP, SIDE_GROUP } from "./module-0934.mjs";
import { IChatWidgetHistoryService } from "./module-1471.mjs";
import { EditorAction2 } from "./module-0097.mjs";
import { IsLinuxContext, IsWindowsContext } from "./module-0635.mjs";
import { alert } from "./module-0076.mjs";
import { IChatInputNoticeHubService } from "./module-1469.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { IChatEntitlementService } from "./module-0953.mjs";
import { IDialogService } from "./module-0267.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { safeIntl } from "./module-0120.mjs";
import { language } from "./module-0014.mjs";
import { coalesce } from "./module-0007.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { ILanguageModelToolsConfirmationService } from "./module-1474.mjs";
import { INotificationService } from "./module-0336.mjs";
import { IQuickInputService as OcWsIQuickInputService } from "./module-0536.mjs";
import { IPreferencesService } from "./module-1294.mjs";
import { AICustomizationManagementCommands2 } from "./module-1472.mjs";
import { isRequestVM } from "./module-0978.mjs";
import { localChatSessionType } from "./module-0960.mjs";
import { generateUuid } from "./module-0190.mjs";
import { IEditorResolverService as OcEditorResolverService } from "./module-1113.mjs";
import { IWebviewService as OcWebviewService } from "./module-1042.mjs";
import { CodeEditorWidget as OcCodeEditorWidget } from "./module-0441.mjs";
import { ITextModelService as OcTextModelService } from "./module-0081.mjs";
import { EditorExtensionsRegistry as OcEditorExtensionsRegistry } from "./module-0097.mjs";
import { Dimension as OcDimension } from "./module-0075.mjs";
import { CancellationToken as OcCancellationToken } from "./module-0025.mjs";


// src/vs/workbench/contrib/chat/browser/actions/chatActions.ts
var CHAT_CATEGORY = localize2(8516, "Chat");

var ACTION_ID_NEW_CHAT = `workbench.action.chat.newChat`;

var ACTION_ID_NEW_EDIT_SESSION = `workbench.action.chat.newEditSession`;

var ACTION_ID_OPEN_CHAT = "workbench.action.openChat";

var CHAT_OPEN_ACTION_ID = "workbench.action.chat.open";

var CHAT_SETUP_ACTION_ID = "workbench.action.chat.triggerSetup";

var CHAT_SETUP_SUPPORT_ANONYMOUS_ACTION_ID = "workbench.action.chat.triggerSetupSupportAnonymousAction";

var TOGGLE_CHAT_ACTION_ID = "workbench.action.chat.toggle";

var GENERATE_AGENT_INSTRUCTIONS_COMMAND_ID = "workbench.action.chat.generateAgentInstructions";

var GENERATE_ON_DEMAND_INSTRUCTIONS_COMMAND_ID = "workbench.action.chat.generateOnDemandInstructions";

var GENERATE_PROMPT_COMMAND_ID = "workbench.action.chat.generatePrompt";

var GENERATE_SKILL_COMMAND_ID = "workbench.action.chat.generateSkill";

var GENERATE_AGENT_COMMAND_ID = "workbench.action.chat.generateAgent";

var GENERATE_HOOK_COMMAND_ID = "workbench.action.chat.generateHook";

var INSERT_FORK_CONVERSATION_COMMAND_ID = "workbench.action.chat.insertForkConversationCommand";

var INSERT_TROUBLESHOOT_COMMAND_ID = "workbench.action.chat.insertTroubleshootCommand";

var defaultChat = {
  provider: product_default.defaultChatAgent?.provider ?? { enterprise: { id: "" } },
  completionsAdvancedSetting: product_default.defaultChatAgent?.completionsAdvancedSetting ?? "",
  completionsMenuCommand: product_default.defaultChatAgent?.completionsMenuCommand ?? ""
};

var OPEN_CHAT_QUOTA_EXCEEDED_DIALOG = "workbench.action.chat.openQuotaExceededDialog";

var OpenChatGlobalAction = class extends Action2 {
  constructor(overrides, mode) {
    super({
      ...overrides,
      icon: Codicon.chatSparkle,
      f1: true,
      category: CHAT_CATEGORY,
      precondition: ContextKeyExpr.and(
        ChatContextKeys.Setup.hidden.negate(),
        ChatContextKeys.Setup.disabledInWorkspace.negate()
      )
    });
    this.mode = mode;
  }
  async run(accessor, opts) {
    opts = typeof opts === "string" ? { query: opts } : opts;
    const chatService = accessor.get(IChatService);
    const widgetService = accessor.get(IChatWidgetService);
    const toolsService = accessor.get(ILanguageModelToolsService);
    const hostService = accessor.get(IHostService);
    const chatAgentService = accessor.get(IChatAgentService);
    const instaService = accessor.get(IInstantiationService);
    const commandService = accessor.get(ICommandService);
    const fileService = accessor.get(IFileService);
    const languageModelService = accessor.get(ILanguageModelsService);
    const scmService = accessor.get(ISCMService);
    const logService = accessor.get(ILogService);
    const configurationService = accessor.get(IConfigurationService);
    let chatWidget = widgetService.lastFocusedWidget;
    if (!this.mode || !chatWidget || !isAncestorOfActiveElement(chatWidget.domNode)) {
      chatWidget = await widgetService.revealWidget();
    }
    if (!chatWidget) {
      return;
    }
    const switchToMode = opts?.mode ? chatWidget.input.currentChatModesObs.get().findModeByName(opts.mode) : this.mode;
    if (switchToMode) {
      await this.handleSwitchToMode(switchToMode, chatWidget, instaService, commandService);
    }
    if (opts?.modelSelector) {
      const ids = await languageModelService.selectLanguageModels(opts.modelSelector);
      const id2 = ids.sort().at(0);
      if (!id2) {
        throw new Error(`No language models found matching selector: ${JSON.stringify(opts.modelSelector)}.`);
      }
      const model = languageModelService.lookupLanguageModel(id2);
      if (!model) {
        throw new Error(`Language model not loaded: ${id2}.`);
      }
      chatWidget.input.setCurrentLanguageModel({ metadata: model, identifier: id2 }, true);
    }
    if (opts?.toolsInclude || opts?.toolsExclude) {
      const model = chatWidget.input.selectedLanguageModel.get()?.metadata;
      const allTools = Array.from(toolsService.getTools(model));
      const allToolSets = Array.from(toolsService.getToolSetsForModel(model));
      const result = computeToolEnablementMap({
        allTools,
        allToolSets,
        toolsInclude: opts.toolsInclude,
        toolsExclude: opts.toolsExclude
      });
      for (const identifier2 of result.unknownIdentifiers) {
        logService.warn(`Tool filtering: Unknown identifier '${identifier2}' - no matching tool or toolset found.`);
      }
      chatWidget.input.selectedToolsModel.set(result.enablementMap, true);
    }
    if (opts?.previousRequests?.length && chatWidget.viewModel) {
      for (const { request: request2, response } of opts.previousRequests) {
        chatService.addCompleteRequest(chatWidget.viewModel.sessionResource, request2, void 0, 0, { message: response });
      }
    }
    if (opts?.attachScreenshot) {
      const screenshot = await hostService.getScreenshot();
      if (screenshot) {
        chatWidget.attachmentModel.addContext(convertBufferToScreenshotVariable(screenshot));
      }
    }
    if (opts?.attachFiles) {
      for (const file of opts.attachFiles) {
        const uri5 = file instanceof URI ? file : file.uri;
        const range2 = file instanceof URI ? void 0 : file.range;
        if (await fileService.exists(uri5)) {
          chatWidget.attachmentModel.addFile(uri5, range2);
        }
      }
    }
    if (opts?.attachHistoryItemChanges) {
      for (const historyItemChange of opts.attachHistoryItemChanges) {
        const repository = scmService.getRepository(URI.file(historyItemChange.uri.path));
        const historyProvider = repository?.provider.historyProvider.get();
        if (!historyProvider) {
          continue;
        }
        const historyItem = await historyProvider.resolveHistoryItem(historyItemChange.historyItemId);
        if (!historyItem) {
          continue;
        }
        chatWidget.attachmentModel.addContext({
          id: historyItemChange.uri.toString(),
          name: `${basename2(historyItemChange.uri)}`,
          value: historyItemChange.uri,
          historyItem,
          kind: "scmHistoryItemChange"
        });
      }
    }
    if (opts?.attachHistoryItemChangeRanges) {
      for (const historyItemChangeRange of opts.attachHistoryItemChangeRanges) {
        const repository = scmService.getRepository(URI.file(historyItemChangeRange.end.uri.path));
        const historyProvider = repository?.provider.historyProvider.get();
        if (!repository || !historyProvider) {
          continue;
        }
        const [historyItemStart, historyItemEnd] = await Promise.all([
          historyProvider.resolveHistoryItem(historyItemChangeRange.start.historyItemId),
          historyProvider.resolveHistoryItem(historyItemChangeRange.end.historyItemId)
        ]);
        if (!historyItemStart || !historyItemEnd) {
          continue;
        }
        const uri5 = historyItemChangeRange.end.uri.with({
          scheme: SCMHistoryItemChangeRangeContentProvider.scheme,
          query: JSON.stringify({
            repositoryId: repository.id,
            start: historyItemStart.id,
            end: historyItemChangeRange.end.historyItemId
          })
        });
        chatWidget.attachmentModel.addContext({
          id: uri5.toString(),
          name: `${basename2(uri5)}`,
          value: uri5,
          historyItemChangeStart: {
            uri: historyItemChangeRange.start.uri,
            historyItem: historyItemStart
          },
          historyItemChangeEnd: {
            uri: historyItemChangeRange.end.uri,
            historyItem: {
              ...historyItemEnd,
              displayId: historyItemChangeRange.end.historyItemId
            }
          },
          kind: "scmHistoryItemChangeRange"
        });
      }
    }
    let resp;
    if (opts?.query) {
      if (opts.isPartialQuery) {
        chatWidget.input.showScrollbarUntilAccept();
        chatWidget.setInput(opts.query);
      } else {
        if (!chatWidget.viewModel) {
          await Event2.toPromise(chatWidget.onDidChangeViewModel);
        }
        await waitForDefaultAgent(chatAgentService, chatWidget.input.currentModeKind);
        if (opts.preserveInput) {
          resp = chatWidget.acceptInput(opts.query, { preserveInput: true });
        } else {
          chatWidget.setInput(opts.query);
          resp = chatWidget.acceptInput();
        }
      }
    }
    if (opts?.toolIds && opts.toolIds.length > 0) {
      for (const toolId of opts.toolIds) {
        const tool = toolsService.getTool(toolId);
        if (tool) {
          chatWidget.attachmentModel.addContext({
            id: tool.id,
            name: tool.displayName,
            fullName: tool.displayName,
            value: void 0,
            icon: ThemeIcon.isThemeIcon(tool.icon) ? tool.icon : void 0,
            kind: "tool"
          });
        }
      }
    }
    chatWidget.focusInput();
    if (opts?.blockOnResponse) {
      const response = await resp;
      if (response) {
        const autoReplyEnabled = configurationService.getValue("chat.autoReply" /* AutoReply */);
        await new Promise((resolve3) => {
          const d = response.onDidChange(async () => {
            if (response.isComplete) {
              d.dispose();
              resolve3();
              return;
            }
            const pendingConfirmation = response.isPendingConfirmation.get();
            if (pendingConfirmation) {
              const hasPendingQuestionCarousel = response.response.value.some(
                (part) => part.kind === "questionCarousel" && !part.isUsed
              );
              if (autoReplyEnabled && hasPendingQuestionCarousel) {
                return;
              }
              d.dispose();
              resolve3();
            }
          });
        });
        const confirmationInfo = getPendingConfirmationInfo(response);
        if (confirmationInfo) {
          return { ...response.result, ...confirmationInfo };
        }
        return { ...response.result };
      }
    }
    return void 0;
  }
  async handleSwitchToMode(switchToMode, chatWidget, instaService, commandService) {
    const currentMode = chatWidget.input.currentModeKind;
    if (switchToMode) {
      const model = chatWidget.viewModel?.model;
      const chatModeCheck = model ? await instaService.invokeFunction(handleModeSwitch, currentMode, switchToMode.kind, model.getRequests().length, model) : { needToClearSession: false };
      if (!chatModeCheck) {
        return;
      }
      chatWidget.input.setChatMode(switchToMode.id, true, true);
      if (chatModeCheck.needToClearSession) {
        await commandService.executeCommand(ACTION_ID_NEW_CHAT);
      }
    }
  }
};

async function waitForDefaultAgent(chatAgentService, mode) {
  const defaultAgent = chatAgentService.getDefaultAgent("panel" /* Chat */, mode);
  if (defaultAgent) {
    return;
  }
  await Promise.race([
    Event2.toPromise(Event2.filter(chatAgentService.onDidChangeAgents, () => {
      const defaultAgent2 = chatAgentService.getDefaultAgent("panel" /* Chat */, mode);
      return Boolean(defaultAgent2);
    })),
    timeout(6e4).then(() => {
      throw new Error("Timed out waiting for default agent");
    })
  ]);
}

function getPendingConfirmationInfo(response) {
  for (const part of response.response.value) {
    if (part.kind === "toolInvocation") {
      const state = part.state.get();
      if (state.type === IChatToolInvocation.StateKind.WaitingForConfirmation) {
        return {
          type: "confirmation",
          kind: "toolInvocation",
          toolId: part.toolId
        };
      }
      if (state.type === IChatToolInvocation.StateKind.WaitingForPostApproval) {
        return {
          type: "confirmation",
          kind: "toolPostApproval",
          toolId: part.toolId
        };
      }
    }
    if (part.kind === "confirmation" && !part.isUsed) {
      return {
        type: "confirmation",
        kind: "confirmation",
        title: part.title,
        data: part.data
      };
    }
    if (part.kind === "questionCarousel" && !part.isUsed) {
      return {
        type: "confirmation",
        kind: "questionCarousel",
        questions: part.questions
      };
    }
    if (part.kind === "elicitation2" && part.state.get() === "pending" /* Pending */) {
      const title = part.title;
      return {
        type: "confirmation",
        kind: "elicitation",
        title: typeof title === "string" ? title : title.value
      };
    }
  }
  return void 0;
}

var PrimaryOpenChatGlobalAction = class extends OpenChatGlobalAction {
  constructor() {
    super({
      id: CHAT_OPEN_ACTION_ID,
      title: localize2(8559, "Open Chat"),
      keybinding: {
        weight: 200 /* WorkbenchContrib */,
        primary: 2048 /* CtrlCmd */ | 512 /* Alt */ | 39 /* KeyI */,
        mac: {
          primary: 2048 /* CtrlCmd */ | 256 /* WinCtrl */ | 39 /* KeyI */
        }
      },
      menu: [{
        id: MenuId.ChatTitleBarMenu,
        group: "a_open",
        order: 1
      }]
    });
  }
};

function getOpenChatActionIdForMode(mode) {
  return `workbench.action.chat.open${mode.name.get()}`;
}

var ModeOpenChatGlobalAction = class extends OpenChatGlobalAction {
  constructor(mode, keybinding) {
    super({
      id: getOpenChatActionIdForMode(mode),
      title: localize2(8563, "Open Chat ({0})", mode.label.get()),
      keybinding
    }, mode);
  }
};

function registerChatActions() {
  function getNewChatEditorInput(accessor) {
    const resolved = getDefaultNewChatSessionTypeAndReason(accessor);
    return {
      resource: getNewChatSessionResource(resolved.sessionType),
      options: { pinned: true, sessionTypeSelectionReason: resolved.selectionReason }
    };
  }
  registerAction2(PrimaryOpenChatGlobalAction);
  registerAction2(class extends ModeOpenChatGlobalAction {
    constructor() {
      super(ChatMode.Ask);
    }
  });
  registerAction2(class extends ModeOpenChatGlobalAction {
    constructor() {
      super(ChatMode.Agent, {
        when: ContextKeyExpr.has(`config.${"chat.agent.enabled" /* AgentEnabled */}`),
        weight: 200 /* WorkbenchContrib */,
        primary: 2048 /* CtrlCmd */ | 1024 /* Shift */ | 39 /* KeyI */,
        linux: {
          primary: 2048 /* CtrlCmd */ | 512 /* Alt */ | 1024 /* Shift */ | 39 /* KeyI */
        }
      });
    }
  });
  registerAction2(class extends ModeOpenChatGlobalAction {
    constructor() {
      super(ChatMode.Edit);
    }
  });
  registerAction2(class ToggleChatAction extends Action2 {
    constructor() {
      super({
        id: TOGGLE_CHAT_ACTION_ID,
        title: localize2(8573, "Toggle Chat"),
        category: CHAT_CATEGORY
      });
    }
    async run(accessor) {
      const layoutService = accessor.get(IWorkbenchLayoutService);
      const viewsService = accessor.get(IViewsService);
      const viewDescriptorService = accessor.get(IViewDescriptorService);
      const widgetService = accessor.get(IChatWidgetService);
      const chatLocation = viewDescriptorService.getViewLocationById(ChatViewId);
      const chatVisible = viewsService.isViewVisible(ChatViewId);
      if (chatVisible) {
        this.updatePartVisibility(layoutService, chatLocation, false);
      } else {
        this.updatePartVisibility(layoutService, chatLocation, true);
        (await widgetService.revealWidget())?.focusInput();
      }
    }
    updatePartVisibility(layoutService, location2, visible) {
      let part;
      switch (location2) {
        case 1 /* Panel */:
          part = "workbench.parts.panel" /* PANEL_PART */;
          break;
        case 0 /* Sidebar */:
          part = "workbench.parts.sidebar" /* SIDEBAR_PART */;
          break;
        case 2 /* AuxiliaryBar */:
          part = "workbench.parts.auxiliarybar" /* AUXILIARYBAR_PART */;
          break;
      }
      if (part) {
        layoutService.setPartHidden(!visible, part);
      }
    }
  });
  registerAction2(class NewChatEditorAction extends Action2 {
    constructor() {
      super({
        id: ACTION_ID_OPEN_CHAT,
        title: localize2(8554, "New Chat Editor"),
        icon: Codicon.plus,
        f1: true,
        category: CHAT_CATEGORY,
        precondition: ChatContextKeys.enabled,
        keybinding: {
          weight: 200 /* WorkbenchContrib */,
          primary: 2048 /* CtrlCmd */ | 44 /* KeyN */,
          when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.inChatEditor)
        },
        menu: [{
          id: MenuId.ChatTitleBarMenu,
          group: "b_new",
          order: 0
        }, {
          id: MenuId.ChatNewMenu,
          group: "2_new",
          order: 2
        }, {
          id: MenuId.EditorTitle,
          group: "navigation",
          when: ContextKeyExpr.and(ActiveEditorContext.isEqualTo(ChatEditorInput.EditorID), ChatContextKeys.newChatButtonExperimentIcon.notEqualsTo("new-session"), ChatContextKeys.newChatButtonExperimentIcon.notEqualsTo("comment")),
          order: 1
        }]
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const input = getNewChatEditorInput(accessor);
      await widgetService.openSession(input.resource, ACTIVE_GROUP, input.options);
    }
  });
  registerAction2(class NewChatEditorNewSessionIconAction extends Action2 {
    constructor() {
      super({
        id: ACTION_ID_OPEN_CHAT + ".newSessionIcon",
        title: localize2(8554, "New Chat Editor"),
        icon: Codicon.newSession,
        f1: false,
        category: CHAT_CATEGORY,
        precondition: ChatContextKeys.enabled,
        menu: [{
          id: MenuId.EditorTitle,
          group: "navigation",
          when: ContextKeyExpr.and(ActiveEditorContext.isEqualTo(ChatEditorInput.EditorID), ChatContextKeys.newChatButtonExperimentIcon.isEqualTo("new-session")),
          order: 1
        }]
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const input = getNewChatEditorInput(accessor);
      await widgetService.openSession(input.resource, ACTIVE_GROUP, input.options);
    }
  });
  registerAction2(class NewChatEditorCommentIconAction extends Action2 {
    constructor() {
      super({
        id: ACTION_ID_OPEN_CHAT + ".commentIcon",
        title: localize2(8554, "New Chat Editor"),
        icon: Codicon.comment,
        f1: false,
        category: CHAT_CATEGORY,
        precondition: ChatContextKeys.enabled,
        menu: [{
          id: MenuId.EditorTitle,
          group: "navigation",
          when: ContextKeyExpr.and(ActiveEditorContext.isEqualTo(ChatEditorInput.EditorID), ChatContextKeys.newChatButtonExperimentIcon.isEqualTo("comment")),
          order: 1
        }]
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const input = getNewChatEditorInput(accessor);
      await widgetService.openSession(input.resource, ACTIVE_GROUP, input.options);
    }
  });
  registerAction2(class NewChatEditorToSideAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.openChatToSide",
        title: localize2(8555, "New Chat Editor to the Side"),
        f1: true,
        category: CHAT_CATEGORY,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const input = getNewChatEditorInput(accessor);
      await widgetService.openSession(input.resource, SIDE_GROUP, input.options);
    }
  });
  registerAction2(class NewChatWindowAction extends Action2 {
    constructor() {
      super({
        id: `workbench.action.newChatWindow`,
        title: localize2(8552, "New Chat Window"),
        f1: true,
        category: CHAT_CATEGORY,
        precondition: ChatContextKeys.enabled,
        menu: [{
          id: MenuId.ChatTitleBarMenu,
          group: "b_new",
          order: 1
        }, {
          id: MenuId.ChatNewMenu,
          group: "2_new",
          order: 3
        }]
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const input = getNewChatEditorInput(accessor);
      await widgetService.openSession(input.resource, AUX_WINDOW_GROUP, { ...input.options, auxiliary: { compact: true, bounds: { width: 640, height: 640 } } });
    }
  });
  registerAction2(class ClearChatInputHistoryAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.clearInputHistory",
        title: localize2(8545, "Clear Input History"),
        precondition: ChatContextKeys.enabled,
        category: CHAT_CATEGORY,
        f1: true
      });
    }
    async run(accessor, ...args2) {
      const historyService = accessor.get(IChatWidgetHistoryService);
      historyService.clearHistory();
    }
  });
  registerAction2(class FocusChatAction extends EditorAction2 {
    constructor() {
      super({
        id: "chat.action.focus",
        title: localize2(8511, "Focus Chat List"),
        precondition: ContextKeyExpr.and(ChatContextKeys.inChatInput),
        category: CHAT_CATEGORY,
        keybinding: [
          // On mac, require that the cursor is at the top of the input, to avoid stealing cmd+up to move the cursor to the top
          {
            when: ContextKeyExpr.and(ChatContextKeys.inputCursorAtTop, ChatContextKeys.inQuickChat.negate()),
            primary: 2048 /* CtrlCmd */ | 16 /* UpArrow */,
            weight: 100 /* EditorContrib */
          },
          // On win/linux, ctrl+up can always focus the chat list
          {
            when: ContextKeyExpr.and(ContextKeyExpr.or(IsWindowsContext, IsLinuxContext), ChatContextKeys.inQuickChat.negate()),
            primary: 2048 /* CtrlCmd */ | 16 /* UpArrow */,
            weight: 100 /* EditorContrib */
          },
          {
            when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.inQuickChat),
            primary: 2048 /* CtrlCmd */ | 18 /* DownArrow */,
            weight: 200 /* WorkbenchContrib */
          }
        ]
      });
    }
    runEditorCommand(accessor, editor) {
      const editorUri = editor.getModel()?.uri;
      if (editorUri) {
        const widgetService = accessor.get(IChatWidgetService);
        widgetService.getWidgetByInputUri(editorUri)?.focusResponseItem();
      }
    }
  });
  registerAction2(class FocusMostRecentlyFocusedChatAction extends EditorAction2 {
    constructor() {
      super({
        id: "workbench.chat.action.focusLastFocused",
        title: localize2(8512, "Focus Last Focused Chat List Item"),
        precondition: ContextKeyExpr.and(ChatContextKeys.inChatInput),
        category: CHAT_CATEGORY,
        keybinding: [
          // On mac, require that the cursor is at the top of the input, to avoid stealing cmd+up to move the cursor to the top
          {
            when: ContextKeyExpr.and(ChatContextKeys.inputCursorAtTop, ChatContextKeys.inQuickChat.negate()),
            primary: 2048 /* CtrlCmd */ | 16 /* UpArrow */ | 1024 /* Shift */,
            weight: 100 /* EditorContrib */ + 1
          },
          // On win/linux, ctrl+up can always focus the chat list
          {
            when: ContextKeyExpr.and(ContextKeyExpr.or(IsWindowsContext, IsLinuxContext), ChatContextKeys.inQuickChat.negate()),
            primary: 2048 /* CtrlCmd */ | 16 /* UpArrow */ | 1024 /* Shift */,
            weight: 100 /* EditorContrib */ + 1
          },
          {
            when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.inQuickChat),
            primary: 2048 /* CtrlCmd */ | 18 /* DownArrow */ | 1024 /* Shift */,
            weight: 200 /* WorkbenchContrib */ + 1
          }
        ]
      });
    }
    runEditorCommand(accessor, editor) {
      const editorUri = editor.getModel()?.uri;
      if (editorUri) {
        const widgetService = accessor.get(IChatWidgetService);
        widgetService.getWidgetByInputUri(editorUri)?.focusResponseItem(true);
      }
    }
  });
  registerAction2(class FocusChatInputAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.focusInput",
        title: localize2(8547, "Focus Chat Input"),
        f1: false,
        keybinding: [
          {
            primary: 2048 /* CtrlCmd */ | 18 /* DownArrow */,
            weight: 200 /* WorkbenchContrib */,
            when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.inChatInput.negate(), ChatContextKeys.inQuickChat.negate())
          },
          {
            when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.inChatInput.negate(), ChatContextKeys.inQuickChat),
            primary: 2048 /* CtrlCmd */ | 16 /* UpArrow */,
            weight: 200 /* WorkbenchContrib */
          }
        ]
      });
    }
    run(accessor, ...args2) {
      const widgetService = accessor.get(IChatWidgetService);
      widgetService.lastFocusedWidget?.focusInput();
    }
  });
  registerAction2(class FocusTodosViewAction extends Action2 {
    static {
      this.ID = "workbench.action.chat.focusTodosView";
    }
    constructor() {
      super({
        id: FocusTodosViewAction.ID,
        title: localize2(8551, "Toggle Focus Between TODOs and Input"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.chatModeKind.isEqualTo("agent" /* Agent */),
        keybinding: [{
          weight: 200 /* WorkbenchContrib */ + 1,
          primary: 2048 /* CtrlCmd */ | 1024 /* Shift */ | 50 /* KeyT */,
          when: ContextKeyExpr.or(
            ContextKeyExpr.and(ChatContextKeys.inChatInput, ChatContextKeys.chatModeKind.isEqualTo("agent" /* Agent */)),
            ContextKeyExpr.and(ChatContextKeys.inChatTodoList, ChatContextKeys.chatModeKind.isEqualTo("agent" /* Agent */))
          )
        }]
      });
    }
    run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const widget = widgetService.lastFocusedWidget;
      if (!widget || !widget.toggleTodosViewFocus()) {
        alert(localize(8522, null));
      }
    }
  });
  registerAction2(class FocusQuestionCarouselAction extends Action2 {
    static {
      this.ID = "workbench.action.chat.focusQuestionCarousel";
    }
    constructor() {
      super({
        id: FocusQuestionCarouselAction.ID,
        title: localize2(8549, "Chat: Toggle Focus Between Question and Input"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.inChatSession,
        keybinding: [{
          weight: 200 /* WorkbenchContrib */,
          primary: 2048 /* CtrlCmd */ | 1024 /* Shift */ | 31 /* KeyA */,
          when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasQuestionCarousel)
        }]
      });
    }
    run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const widget = widgetService.lastFocusedWidget;
      if (!widget || !widget.toggleQuestionCarouselFocus()) {
        alert(localize(8520, null));
      }
    }
  });
  registerAction2(class PreviousQuestionCarouselQuestionAction extends Action2 {
    static {
      this.ID = "workbench.action.chat.previousQuestion";
    }
    constructor() {
      super({
        id: PreviousQuestionCarouselQuestionAction.ID,
        title: localize2(8556, "Chat: Previous Question"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasQuestionCarousel),
        keybinding: [{
          weight: 200 /* WorkbenchContrib */,
          primary: 512 /* Alt */ | 46 /* KeyP */,
          when: ContextKeyExpr.and(ChatContextKeys.inChatQuestionCarousel, ChatContextKeys.Editing.hasQuestionCarousel)
        }]
      });
    }
    run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      widgetService.lastFocusedWidget?.navigateToPreviousQuestion();
    }
  });
  registerAction2(class NextQuestionCarouselQuestionAction extends Action2 {
    static {
      this.ID = "workbench.action.chat.nextQuestion";
    }
    constructor() {
      super({
        id: NextQuestionCarouselQuestionAction.ID,
        title: localize2(8553, "Chat: Next Question"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasQuestionCarousel),
        keybinding: [{
          weight: 200 /* WorkbenchContrib */,
          primary: 512 /* Alt */ | 44 /* KeyN */,
          when: ContextKeyExpr.and(ChatContextKeys.inChatQuestionCarousel, ChatContextKeys.Editing.hasQuestionCarousel)
        }]
      });
    }
    run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      widgetService.lastFocusedWidget?.navigateToNextQuestion();
    }
  });
  registerAction2(class FocusQuestionCarouselTerminalAction extends Action2 {
    static {
      this.ID = "workbench.action.chat.focusQuestionCarouselTerminal";
    }
    constructor() {
      super({
        id: FocusQuestionCarouselTerminalAction.ID,
        title: localize2(8550, "Chat: Focus Terminal from Question Carousel"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasQuestionCarousel, ChatContextKeys.chatQuestionCarouselHasTerminal),
        keybinding: [{
          weight: 200 /* WorkbenchContrib */,
          primary: 512 /* Alt */ | 50 /* KeyT */,
          when: ContextKeyExpr.and(ChatContextKeys.inChatQuestionCarousel, ChatContextKeys.Editing.hasQuestionCarousel, ChatContextKeys.chatQuestionCarouselHasTerminal)
        }]
      });
    }
    run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      widgetService.lastFocusedWidget?.focusQuestionCarouselTerminal();
    }
  });
  registerAction2(class FocusNoticeAction extends Action2 {
    static {
      // Kept as `focusTip` so existing keybindings and user settings continue to work.
      this.ID = "workbench.action.chat.focusTip";
    }
    constructor() {
      super({
        id: FocusNoticeAction.ID,
        title: localize2(8548, "Chat: Toggle Focus Between Notice and Input"),
        category: CHAT_CATEGORY,
        f1: true,
        // The Agents composer is not a chat widget, so it never sets
        // `inChatSession`; it reports its own focus instead.
        precondition: ContextKeyExpr.or(ChatContextKeys.inChatSession, ChatContextKeys.inChatComposer),
        keybinding: [{
          weight: 200 /* WorkbenchContrib */,
          primary: 2048 /* CtrlCmd */ | 1024 /* Shift */ | 90 /* Slash */,
          when: ContextKeyExpr.or(
            ChatContextKeys.inChatSession,
            ChatContextKeys.inChatTip,
            ChatContextKeys.inChatComposer
          )
        }]
      });
    }
    run(accessor) {
      if (!accessor.get(IChatInputNoticeHubService).toggleNoticeFocus()) {
        alert(localize(8519, null));
      }
    }
  });
  registerAction2(class ShowContextUsageAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.showContextUsage",
        title: localize2(8557, "Show Context Window Usage"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const widgetService = accessor.get(IChatWidgetService);
      const widget = widgetService.lastFocusedWidget ?? await widgetService.revealWidget();
      widget?.input.showContextUsageDetails();
    }
  });
  registerAction2(class ToggleShowContextUsageAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.toggleShowContextUsage",
        title: localize2(8521, "Show Context Usage"),
        category: CHAT_CATEGORY,
        toggled: ContextKeyExpr.equals(`config.${"chat.contextUsage.enabled" /* ChatContextUsageEnabled */}`, true),
        menu: {
          id: MenuId.ChatWelcomeContext,
          group: "1_display",
          order: 1,
          when: ChatContextKeys.inChatEditor.negate()
        }
      });
    }
    async run(accessor) {
      const configurationService = accessor.get(IConfigurationService);
      const currentValue = configurationService.getValue("chat.contextUsage.enabled" /* ChatContextUsageEnabled */);
      await configurationService.updateValue("chat.contextUsage.enabled" /* ChatContextUsageEnabled */, !currentValue);
    }
  });
  registerAction2(class ShowQuotaExceededDialogAction extends Action2 {
    constructor() {
      super({
        id: OPEN_CHAT_QUOTA_EXCEEDED_DIALOG,
        title: localize(8574, null)
      });
    }
    async run(accessor) {
      const chatEntitlementService = accessor.get(IChatEntitlementService);
      const commandService = accessor.get(ICommandService);
      const dialogService = accessor.get(IDialogService);
      const telemetryService = accessor.get(ITelemetryService);
      let message;
      const chatQuotaExceeded = chatEntitlementService.quotas.chat?.percentRemaining === 0;
      const completionsQuotaExceeded = chatEntitlementService.quotas.completions?.percentRemaining === 0;
      if (chatQuotaExceeded && !completionsQuotaExceeded) {
        message = localize(8525, null);
      } else if (completionsQuotaExceeded && !chatQuotaExceeded) {
        message = localize(8526, null);
      } else {
        message = localize(8524, null);
      }
      if (chatEntitlementService.quotas.resetDate) {
        const dateFormatter2 = chatEntitlementService.quotas.resetDateHasTime ? safeIntl.DateTimeFormat(language, { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "numeric" }) : safeIntl.DateTimeFormat(language, { year: "numeric", month: "long", day: "numeric" });
        const quotaResetDate = new Date(chatEntitlementService.quotas.resetDate);
        message = [message, localize(8566, null, dateFormatter2.value.format(quotaResetDate))].join(" ");
      }
      const free = chatEntitlementService.entitlement === 5 /* Free */;
      const upgradeToPro = free ? localize(8577, null) : void 0;
      await dialogService.prompt({
        type: "none",
        message: localize(8528, null),
        cancelButton: {
          label: localize(8529, null),
          run: () => {
          }
        },
        buttons: [
          {
            label: free ? localize(8576, null) : localize(8575, null),
            run: () => {
              const commandId = "workbench.action.chat.upgradePlan";
              telemetryService.publicLog2("workbenchActionExecuted", { id: commandId, from: "chat-dialog" });
              commandService.executeCommand(commandId);
            }
          }
        ],
        custom: {
          icon: Codicon.warning,
          markdownDetails: coalesce([
            { markdown: new MarkdownString(message, true) },
            upgradeToPro ? { markdown: new MarkdownString(upgradeToPro, true) } : void 0
          ])
        }
      });
    }
  });
  registerAction2(class ResetTrustedToolsAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.resetTrustedTools",
        title: localize2(8567, "Reset Tool Confirmations"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    run(accessor) {
      accessor.get(ILanguageModelToolsConfirmationService).resetToolAutoConfirmation();
      accessor.get(INotificationService).info(localize(8568, null));
    }
  });
  registerAction2(class GenerateInstructionsAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_AGENT_INSTRUCTIONS_COMMAND_ID,
        title: localize2(8535, "Generate Agent Instructions"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/init",
        isPartialQuery: false
      });
    }
  });
  registerAction2(class GenerateInstructionAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_ON_DEMAND_INSTRUCTIONS_COMMAND_ID,
        title: localize2(8536, "Generate On-Demand Instructions"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/create-instructions ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class GeneratePromptAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_PROMPT_COMMAND_ID,
        title: localize2(8537, "Generate Prompt File"),
        shortTitle: localize2(8538, "Generate Prompt"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/create-prompt ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class GenerateSkillAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_SKILL_COMMAND_ID,
        title: localize2(8539, "Generate Skill"),
        shortTitle: localize2(8540, "Generate Skill"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/create-skill ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class GenerateAgentAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_AGENT_COMMAND_ID,
        title: localize2(8530, "Generate Custom Agent"),
        shortTitle: localize2(8531, "Generate Agent"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/create-agent ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class GenerateHookAction extends Action2 {
    constructor() {
      super({
        id: GENERATE_HOOK_COMMAND_ID,
        title: localize2(8533, "Generate Hook"),
        shortTitle: localize2(8534, "Generate Hook"),
        category: CHAT_CATEGORY,
        icon: Codicon.sparkle,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        mode: "agent",
        query: "/create-hook ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class InsertForkConversationSlashCommandAction extends Action2 {
    constructor() {
      super({
        id: INSERT_FORK_CONVERSATION_COMMAND_ID,
        title: localize2(8541, "Insert Fork Command"),
        shortTitle: localize2(8542, "Insert /fork"),
        category: CHAT_CATEGORY,
        icon: Codicon.repoForked,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        query: "/fork ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class InsertTroubleshootSlashCommandAction extends Action2 {
    constructor() {
      super({
        id: INSERT_TROUBLESHOOT_COMMAND_ID,
        title: localize2(8543, "Insert Troubleshoot Command"),
        shortTitle: localize2(8544, "Insert /troubleshoot"),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.enabled
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      await commandService.executeCommand("workbench.action.chat.open", {
        query: "/troubleshoot ",
        isPartialQuery: true
      });
    }
  });
  registerAction2(class OpenChatFeatureSettingsAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.openFeatureSettings",
        title: localize2(8561, "Chat Settings"),
        shortTitle: localize(8562, null),
        category: CHAT_CATEGORY,
        f1: true,
        precondition: ChatContextKeys.enabled,
        menu: [
          {
            id: MenuId.ViewTitle,
            when: ContextKeyExpr.and(ChatContextKeys.enabled, ContextKeyExpr.equals("view", ChatViewId)),
            order: 15,
            group: "3_configure"
          }
        ]
      });
    }
    async run(accessor) {
      const preferencesService = accessor.get(IPreferencesService);
      preferencesService.openSettings({ query: "@feature:chat " });
    }
  });
  registerAction2(class EnterAllDeBridgeModeAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.openAllDeBridgeSession",
        title: localize2(8564, "Switch to Bridge"),
        shortTitle: localize(8565, null),
        category: CHAT_CATEGORY,
        icon: Codicon.radioTower,
        f1: true
        // AllDe: 视图标题栏不再单独显示 Chat/Bridge 切换按钮，改为点击左侧标题切换
      });
    }
    async run(accessor) {
      await accessor.get(ICommandService).executeCommand("allde.bridge.openSession");
    }
  });
  registerAction2(class ReturnToAllDeChatModeAction extends Action2 {
    constructor() {
      super({
        id: "workbench.action.chat.returnFromAllDeBridgeSession",
        title: localize2(8569, "Switch to Chat"),
        shortTitle: localize(8570, null),
        category: CHAT_CATEGORY,
        icon: Codicon.commentDiscussion,
        f1: true
        // AllDe: 视图标题栏不再单独显示 Chat/Bridge 切换按钮，改为点击左侧标题切换
      });
    }
    async run(accessor) {
      await accessor.get(ICommandService).executeCommand("_allde.bridge.showChat");
    }
  });
  // AllDe page-toggle: 「MCP」按钮改由 allde.pageToggle.mcp 提供（点开/再点关、打开时蓝色）
  false && MenuRegistry.appendMenuItem(MenuId.ViewTitle, {
    command: {
      id: AICustomizationManagementCommands2.OpenEditor,
      // AllDe: 对话视图右上角齿轮按钮直接叫「MCP」（打开 Bridge / MCP 设置页）
      title: { value: "MCP", original: "MCP" },
      category: CHAT_CATEGORY,
      // AllDe p19: MCP 按钮用 codicon「mcp」图标，不再用齿轮
      icon: Codicon.mcp ?? Codicon.server
    },
    group: "navigation",
    when: ContextKeyExpr.and(
      ChatContextKeys.enabled,
      ContextKeyExpr.equals("view", ChatViewId)
    ),
    order: 6
  });
  // AllDe: 标题栏「任务」面板开关（状态存 localStorage，按钮按下=面板显示）。
  registerAction2(class AllDeToggleTaskShelfAction extends Action2 {
    constructor() {
      super({
        id: OC_TOGGLE_TASK_SHELF_COMMAND,
        title: { value: "\u663E\u793A/\u9690\u85CF\u4EFB\u52A1\u9762\u677F", original: "Toggle Tasks Panel" },
        category: CHAT_CATEGORY,
        icon: Codicon.checklist,
        f1: true,
        toggled: { condition: OC_TASK_SHELF_HIDDEN_CONTEXT.negate(), title: "\u9690\u85CF\u4EFB\u52A1\u9762\u677F" },
        menu: [{ id: MenuId.CommandCenter, group: "navigation", order: 12, when: ContextKeyExpr.notEquals("config.allde.titleBar.buttons.tasks", false) }]
      });
    }
    run(accessor) {
      const next = !ocReadTaskShelfHidden();
      try { globalThis.localStorage?.setItem(OC_TASK_SHELF_HIDDEN_STORAGE_KEY, next ? "1" : "0"); } catch {}
      OC_TASK_SHELF_HIDDEN_CONTEXT.bindTo(accessor.get(IContextKeyService)).set(next);
      try { globalThis.dispatchEvent(new CustomEvent("allde-task-shelf-visibility", { detail: { hidden: next } })); } catch {}
    }
  });
  registerAction2(class AllDeSyncTaskShelfContextAction extends Action2 {
    constructor() {
      super({ id: "allde.chat.syncTaskShelfContext", title: { value: "Sync Tasks Panel State", original: "Sync Tasks Panel State" }, f1: false });
    }
    run(accessor) {
      OC_TASK_SHELF_HIDDEN_CONTEXT.bindTo(accessor.get(IContextKeyService)).set(ocReadTaskShelfHidden());
    }
  });
  // AllDe p38: 命令面板入口「浮出侧栏」，把当前侧栏/右侧栏的视图容器浮成窗内浮窗（也供 UI 回归测试用）
  registerAction2(class AllDeFloatSideBarAction extends Action2 {
    constructor() {
      super({ id: "allde.layout.floatSideBar", title: { value: "\u6D6E\u51FA\u4FA7\u680F\uFF08\u7A97\u5185\u6D6E\u7A97\uFF09", original: "Float Side Bar In Window" }, f1: true });
    }
    async run(accessor, location) {
      const g = OC_PAGE_DOCK_GUIDE;
      if (!g) return false;
      const locs = typeof location === "number" ? [location] : [0, 2];
      for (const loc of locs) {
        const c = g.viewsService?.getVisibleViewContainer?.(loc);
        if (c?.id) return ocAeFloatContainer(g, c.id);
      }
      g.notificationService?.info?.("\u6CA1\u6709\u53EF\u6D6E\u51FA\u7684\u4FA7\u680F\u89C6\u56FE");
      return false;
    }
  });
}

var OC_TOGGLE_TASK_SHELF_COMMAND = "allde.chat.toggleTaskShelf";
var OC_TASK_SHELF_HIDDEN_STORAGE_KEY = "allde.chat.taskShelfHidden";
var OC_TASK_SHELF_HIDDEN_CONTEXT = new RawContextKey("alldeTaskShelfHidden", false);
function ocReadTaskShelfHidden() {
  try { return globalThis.localStorage?.getItem(OC_TASK_SHELF_HIDDEN_STORAGE_KEY) === "1"; } catch { return false; }
}
function stringifyItem(item, includeName = true) {
  if (isRequestVM(item)) {
    return (includeName ? `${item.username}: ` : "") + item.messageText;
  } else {
    return (includeName ? `${item.username}: ` : "") + item.response.toString();
  }
}

function computeToolEnablementMap(options3) {
  const { allTools, allToolSets, toolsInclude, toolsExclude } = options3;
  const enablementMap = /* @__PURE__ */ new Map();
  const matchedIdentifiers = /* @__PURE__ */ new Set();
  const toolMatches = (tool, identifiers2) => {
    if (identifiers2.has(tool.id)) {
      matchedIdentifiers.add(tool.id);
      return true;
    }
    if (tool.toolReferenceName && identifiers2.has(tool.toolReferenceName)) {
      matchedIdentifiers.add(tool.toolReferenceName);
      return true;
    }
    return false;
  };
  const toolSetMatches = (toolSet, identifiers2) => {
    if (identifiers2.has(toolSet.id)) {
      matchedIdentifiers.add(toolSet.id);
      return true;
    }
    if (identifiers2.has(toolSet.referenceName)) {
      matchedIdentifiers.add(toolSet.referenceName);
      return true;
    }
    return false;
  };
  const explicitlyIncludedTools = /* @__PURE__ */ new Set();
  if (toolsInclude) {
    const includeSet = new Set(toolsInclude);
    for (const toolSet of allToolSets) {
      if (toolSetMatches(toolSet, includeSet)) {
        for (const tool of toolSet.getTools()) {
          enablementMap.set(tool, true);
        }
      }
    }
    for (const tool of allTools) {
      if (toolMatches(tool, includeSet)) {
        enablementMap.set(tool, true);
        explicitlyIncludedTools.add(tool);
      } else if (!enablementMap.has(tool)) {
        enablementMap.set(tool, false);
      }
    }
    for (const toolSet of allToolSets) {
      for (const tool of toolSet.getTools()) {
        if (toolMatches(tool, includeSet)) {
          enablementMap.set(tool, true);
          explicitlyIncludedTools.add(tool);
        } else if (!enablementMap.has(tool)) {
          enablementMap.set(tool, false);
        }
      }
    }
  } else {
    for (const tool of allTools) {
      enablementMap.set(tool, true);
    }
    for (const toolSet of allToolSets) {
      for (const tool of toolSet.getTools()) {
        enablementMap.set(tool, true);
      }
    }
  }
  if (toolsExclude) {
    const excludeSet = new Set(toolsExclude);
    for (const toolSet of allToolSets) {
      if (toolSetMatches(toolSet, excludeSet)) {
        for (const tool of toolSet.getTools()) {
          if (!explicitlyIncludedTools.has(tool)) {
            enablementMap.set(tool, false);
          }
        }
      }
    }
    for (const tool of allTools) {
      if (toolMatches(tool, excludeSet)) {
        enablementMap.set(tool, false);
      }
    }
    for (const toolSet of allToolSets) {
      for (const tool of toolSet.getTools()) {
        if (toolMatches(tool, excludeSet)) {
          enablementMap.set(tool, false);
        }
      }
    }
  }
  const allIdentifiers = /* @__PURE__ */ new Set([...toolsInclude ?? [], ...toolsExclude ?? []]);
  const unknownIdentifiers = [];
  for (const identifier2 of allIdentifiers) {
    if (!matchedIdentifiers.has(identifier2)) {
      unknownIdentifiers.push(identifier2);
    }
  }
  const enabledToolCount = Array.from(enablementMap.entries()).filter(([item, enabled]) => enabled && !isToolSet(item)).length;
  if (enabledToolCount === 0) {
    throw new Error("Tool filtering resulted in zero enabled tools. At least one tool must be enabled.");
  }
  for (const toolSet of allToolSets) {
    const toolSetTools = Array.from(toolSet.getTools());
    const allToolsEnabled = toolSetTools.length > 0 && toolSetTools.every((t2) => enablementMap.get(t2) === true);
    enablementMap.set(toolSet, allToolsEnabled);
  }
  return { enablementMap: ToolAndToolSetEnablementMap.fromMap(enablementMap), unknownIdentifiers };
}

async function handleCurrentEditingSession(model, phrase, dialogService) {
  return showClearEditingSessionConfirmation(model, dialogService, { messageOverride: phrase });
}

async function handleModeSwitch(accessor, fromMode, toMode, requestCount, model) {
  if (!model?.editingSession || fromMode === toMode) {
    return { needToClearSession: false };
  }
  const dialogService = accessor.get(IDialogService);
  const needToClearEdits = (fromMode === "edit" /* Edit */ || toMode === "edit" /* Edit */) && requestCount > 0;
  if (needToClearEdits) {
    const phrase = localize(8572, null);
    const currentEdits = model.editingSession.entries.get();
    const undecidedEdits = currentEdits.filter((edit3) => edit3.state.get() === 0 /* Modified */);
    if (undecidedEdits.length > 0) {
      if (!await handleCurrentEditingSession(model, phrase, dialogService)) {
        return false;
      }
      return { needToClearSession: true };
    } else {
      const confirmation = await dialogService.confirm({
        title: localize(8513, null),
        message: localize(8515, null),
        primaryButton: localize(8514, null),
        type: "info"
      });
      if (!confirmation.confirmed) {
        return false;
      }
      return { needToClearSession: true };
    }
  }
  return { needToClearSession: false };
}

async function clearChatSessionPreservingType(accessor, widget, sessionType) {
  const viewsService = accessor.get(IViewsService);
  const currentResource = widget.viewModel?.model.sessionResource;
  const currentSessionType = currentResource ? getChatSessionType(currentResource) : void 0;
  const resolvedSessionType = getDefaultNewChatSessionTypeAndReason(accessor, { explicitOverride: sessionType, currentSessionType });
  const newSessionType = resolvedSessionType.sessionType;
  if (isIChatViewViewContext(widget.viewContext)) {
    const targetViewId = widget.viewContext.viewId || ChatViewId;
    const view = viewsService.getViewWithId(targetViewId) ?? await viewsService.openView(targetViewId, false);
    if (newSessionType !== localChatSessionType) {
      await view.loadSession(URI.from({ scheme: newSessionType, path: `/untitled-${generateUuid()}` }), resolvedSessionType.selectionReason);
    } else {
      await view.startNewLocalSession(resolvedSessionType.selectionReason);
    }
  } else {
    await widget.clear(resolvedSessionType);
  }
}

MenuRegistry.appendMenuItem(MenuId.EditorContext, {
  submenu: MenuId.ChatTextEditorMenu,
  group: "1_chat",
  order: 5,
  title: localize(8532, null),
  when: ContextKeyExpr.and(
    ChatContextKeys.Setup.hidden.negate(),
    ChatContextKeys.Setup.disabledInWorkspace.negate()
  )
});

registerAction2(class ToggleDefaultVisibilityAction extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.toggleDefaultVisibility",
      title: localize2(8523, "Show View by Default"),
      toggled: ContextKeyExpr.equals("config.workbench.secondarySideBar.defaultVisibility", "hidden").negate(),
      f1: false,
      menu: {
        id: MenuId.ViewTitle,
        when: ContextKeyExpr.and(
          ContextKeyExpr.equals("view", ChatViewId),
          ChatContextKeys.panelLocation.isEqualTo(2 /* AuxiliaryBar */)
        ),
        order: 0,
        group: "5_configure"
      }
    });
  }
  async run(accessor) {
    const configurationService = accessor.get(IConfigurationService);
    const currentValue = configurationService.getValue("workbench.secondarySideBar.defaultVisibility");
    configurationService.updateValue("workbench.secondarySideBar.defaultVisibility", currentValue !== "hidden" ? "hidden" : "visible");
  }
});

registerAction2(class EditToolApproval extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.editToolApproval",
      title: localize2(8518, "Manage Tool Approval"),
      metadata: {
        description: localize2(8517, "Edit/manage the tool approval and confirmation preferences for AI chat agents.")
      },
      precondition: ChatContextKeys.enabled,
      f1: true,
      category: CHAT_CATEGORY
    });
  }
  async run(accessor, scope) {
    const confirmationService = accessor.get(ILanguageModelToolsConfirmationService);
    const toolsService = accessor.get(ILanguageModelToolsService);
    confirmationService.manageConfirmationPreferences([...toolsService.getAllToolsIncludingDisabled()], scope ? { defaultScope: scope } : void 0);
  }
});

// AllDe ae-dock-step01: AE 式停靠引导——拖动任意视图/面板标题（或活动栏图标）时，窗口中央出现上/下/左/右停靠罗盘，
// 悬停预览目标区域，松手即把该视图（或整个视图容器）移到对应位置。原有拖放目标保持不变。
// dock-unify D（2026-11-22）：停靠系统只有一份状态（globalThis.__ocDockState），替代原来分散的
// __ocAe6Saved / __ocAe4TopDock / __ocAe7BottomDock / __ocAe6Center / __ocAe6PanelH / __ocAe5SideW（外沿并入旧逻辑，已删除）
// 以及 __ocAeReqIndex / __ocAe6Closing / __ocAe9Edges / __ocAeFloats / __ocAe9LastPerf / __ocAe12Openers / __ocPartPages / __ocAe14Menu。
//   hosted   : 容器 id → 搬走的窗口记录（外沿格子或页面宿主里；一个容器同时只在一个宿主里）
//   homes    : 从别的视图组里单独拆出来的视图组 id → { viewId, containerId }（放回原处时回去）
//   floats   : 窗内浮窗；partPages：旧式整块区域页面（只为兼容）；openers：页面期间隐藏的重复入口
//   reqIndex : 图标排插入位置（移动视图到区域时用一次）；closing：窗口正在关闭（不自动收起区域）
// 跨模块约定只剩：__ocPagedContainers、__ocPaneCompositeBars（module-1601）、__ocDomDockDrag（module-1585 / 2764）。
var OC_DOCK_STATE = globalThis.__ocDockState ??= {};
OC_DOCK_STATE.homes ??= /* @__PURE__ */ new Map();
OC_DOCK_STATE.hosted ??= /* @__PURE__ */ new Map();
OC_DOCK_STATE.floats ??= /* @__PURE__ */ new Map();
OC_DOCK_STATE.partPages ??= /* @__PURE__ */ new Map();
OC_DOCK_STATE.openers ??= /* @__PURE__ */ new Set();
var OC_DOCK_STYLE_ID = "oc-ae-dock-style";
var OC_DOCK_CSS = `
.oc-ae-dock{position:absolute;inset:0;z-index:2600;pointer-events:none;display:none}
.oc-ae-dock.visible{display:block}
.oc-ae-dock.visible.oc-ae-native{display:none}
.oc-ae-dock-preview{position:absolute;background:color-mix(in srgb,var(--vscode-focusBorder,#297aa0) 16%,transparent);border:1.5px solid var(--vscode-focusBorder,#297aa0);border-radius:10px;box-sizing:border-box;opacity:0;transition:opacity .12s cubic-bezier(.2,0,0,1),left .12s cubic-bezier(.2,0,0,1),top .12s cubic-bezier(.2,0,0,1),width .12s cubic-bezier(.2,0,0,1),height .12s cubic-bezier(.2,0,0,1);pointer-events:none}
.oc-ae-dock-preview.visible{opacity:1}
.oc-ae-dock-label{position:absolute;left:50%;top:calc(50% + 92px);transform:translateX(-50%);padding:4px 12px;border-radius:8px;background:color-mix(in srgb,var(--vscode-editorWidget-background,#1f2432) 86%,transparent);backdrop-filter:blur(18px) saturate(145%);-webkit-backdrop-filter:blur(18px) saturate(145%);border:1px solid var(--vscode-widget-border,rgba(128,128,128,.28));box-shadow:0 8px 24px rgba(0,0,0,.32);font-size:12px;color:var(--vscode-foreground);white-space:nowrap;opacity:0;transition:opacity .12s ease}
.oc-ae-dock-label.visible{opacity:1}
.oc-ae-dock-compass{position:absolute;left:50%;top:50%;width:156px;height:156px;transform:translate(-50%,-50%);pointer-events:none;display:none;z-index:5}
.oc-ae-dock-compass.visible{display:block}
.oc-ae-dock-tile{position:absolute;width:48px;height:48px;border-radius:10px;box-sizing:border-box;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--vscode-editorWidget-background,#1f2432) 86%,transparent);backdrop-filter:blur(18px) saturate(145%);-webkit-backdrop-filter:blur(18px) saturate(145%);border:1px solid var(--vscode-widget-border,rgba(128,128,128,.28));box-shadow:0 8px 24px rgba(0,0,0,.34);color:var(--vscode-foreground);font-size:11px;transition:background .12s ease,border-color .12s ease,transform .12s cubic-bezier(.2,0,0,1)}
.oc-ae-dock-tile.oc-off{display:none}
.oc-ae-dock-tile .oc-ae-dock-glyph{position:relative;width:26px;height:26px;border:1.5px solid currentColor;border-radius:3px;opacity:.75;box-sizing:border-box}
.oc-ae-dock-tile .oc-ae-dock-glyph::after{content:"";position:absolute;background:currentColor;opacity:.85}
.oc-ae-dock-tile[data-zone=left] .oc-ae-dock-glyph::after{left:0;top:0;bottom:0;width:9px}
.oc-ae-dock-tile[data-zone=right] .oc-ae-dock-glyph::after{right:0;top:0;bottom:0;width:9px}
.oc-ae-dock-tile[data-zone=top] .oc-ae-dock-glyph::after{left:0;right:0;top:0;height:9px}
.oc-ae-dock-tile[data-zone=bottom] .oc-ae-dock-glyph::after{left:0;right:0;bottom:0;height:9px}
.oc-ae-dock-tile[data-zone=left]{left:0;top:54px}
.oc-ae-dock-tile[data-zone=right]{right:0;top:54px}
.oc-ae-dock-tile[data-zone=top]{left:54px;top:0}
.oc-ae-dock-tile[data-zone=bottom]{left:54px;bottom:0}
.oc-ae-dock-tile[data-zone=float]{left:54px;top:54px}
.oc-ae-dock-tile[data-zone=float] .oc-ae-dock-glyph{border-style:dashed}
.oc-ae-dock-tile[data-zone=float] .oc-ae-dock-glyph::after{left:6px;top:6px;width:13px;height:11px;border-radius:2px}
.oc-ae-dock-tile.active{background:var(--vscode-button-background,#0e639c);border-color:var(--vscode-focusBorder,#0078d4);color:var(--vscode-button-foreground,#fff)}
.oc-ae-dock-tile.active .oc-ae-dock-glyph{opacity:1}
`;
var OC_PART_IDS = ["workbench.parts.sidebar", "workbench.parts.panel", "workbench.parts.auxiliarybar"];
var AllDeAeDockGuide = class extends Disposable {
  // AllDe ae-dock-step08: 去掉罗盘按钮，改成 AE 式——拖到哪个区域（编辑区分组、侧栏、右侧栏、底部面板），
  // 哪里就自动出现蓝色预览框；靠近分组边缘=在那一侧拆分，中间=放进去；拖出窗口=独立窗口。所有可拖的东西同一套规则。
  static {
    this.ID = "workbench.contrib.alldeAeDockGuide";
  }
  constructor(viewDescriptorService, layoutService, logService, commandService, notificationService, editorGroupsService, editorService, viewsService, instantiationService) {
    super();
    this.viewsService = viewsService;
    this.instantiationService = instantiationService;
    OC_PAGE_DOCK_GUIDE = this;
    // AllDe ae-fix25: 切到/切离停靠页面时重新排版（停靠页面没有标题行，高度要跟着变）
    try {
      this._register(viewsService.onDidChangeViewContainerVisibility(() => {
        const w = globalThis;
        w.requestAnimationFrame?.(() => { try { layoutService.layout(); } catch {} });
      }));
    } catch {
    }
    this.editorGroupsService = editorGroupsService;
    this.editorService = editorService;
    try {
      for (const id of ocReadViewPageHidden()) ocSetViewVisibleInContainer(viewDescriptorService, id, true);
      ocWriteViewPageHidden([]);
    } catch {
    }
    this.commandService = commandService;
    this.notificationService = notificationService;
    this.viewDescriptorService = viewDescriptorService;
    this.layoutService = layoutService;
    this.logService = logService;
    this.dragKind = void 0;
    this.dragId = void 0;
    this.target = void 0;
    this.dropped = false;
    try {
      this.install();
    } catch (error) {
      this.logService?.warn?.("[AllDe] AE dock guide failed to install", error);
    }
    try {
      this.ocInstallAutoHide();
    } catch {
    }
    try {
      this.ocWatchEmptyParts();
    } catch {
    }
    try {
      this.ocInstallTildeMaximize();
    } catch {
    }
    try {
      this.ocRelaxPartSizes();
    } catch {
    }
    try {
      this.ocInstallWatermarkGate();
    } catch {
    }
    try {
      ocTextDockRestore(this);
    } catch (error) {
      this.logService?.warn?.("[AllDe] text dock restore failed", error);
    }
  }
  // AllDe free-size: 侧栏/右侧栏 170px、底部面板 300px 的最小宽度改为 80px（仍可抓住），最大值本来就不限
  ocRelaxPartSizes() {
    const ls = this.layoutService;
    const MIN = 80;
    const list = [[ls.sideBarPartView, ["minimumWidth"]], [ls.auxiliaryBarPartView, ["minimumWidth"]], [ls.panelPartView, ["minimumWidth", "minimumHeight"]]];
    let changed = false;
    for (const [v, keys] of list) {
      if (!v) continue;
      for (const k of keys) {
        try {
          if (typeof v[k] === "number" && v[k] > MIN) {
            v[k] = MIN;
            changed = true;
          }
        } catch {
        }
      }
    }
    if (changed) {
      try {
        ls.layout?.();
      } catch {
      }
    }
  }
  // AllDe watermark-gate: 空编辑区的大 logo + 快捷键提示，只在所有区域都隐藏时显示
  // （没有打开的编辑器/页面、侧栏、底部面板、右侧栏都收起、也没有浮窗）
  ocInstallWatermarkGate() {
    const doc = this.doc ?? document;
    const win = doc.defaultView ?? globalThis;
    if (!doc.getElementById("oc-wm-gate-style")) {
      const st = doc.createElement("style");
      st.id = "oc-wm-gate-style";
      st.textContent = "html:not(.oc-wm-allow) .monaco-workbench .part.editor .editor-group-watermark{display:none!important}";
      doc.head.appendChild(st);
    }
    const ls = this.layoutService, egs = this.editorGroupsService;
    const compute = () => {
      try {
        if (OC_PART_PAGES.size) return false;
        for (const g of egs.getGroups(1)) if (!g.isEmpty) return false;
        for (const p of ["workbench.parts.sidebar", "workbench.parts.panel", "workbench.parts.auxiliarybar"]) if (ls.isVisible(p)) return false;
        for (const s of OC_DOCK_STATE.floats?.values?.() ?? []) if (s?.frame?.isConnected && s.frame.style.display !== "none") return false;
        return true;
      } catch {
        return false;
      }
    };
    let t = 0;
    const refresh = () => {
      if (t) return;
      t = win.setTimeout(() => {
        t = 0;
        doc.documentElement.classList.toggle("oc-wm-allow", compute());
      }, 30);
    };
    OC_DOCK_STATE.wmRefresh = refresh;
    for (const ev of [ls.onDidChangePartVisibility, egs.onDidAddGroup, egs.onDidRemoveGroup, egs.onDidChangeActiveGroup, this.editorService?.onDidEditorsChange, this.editorService?.onDidVisibleEditorsChange]) {
      try {
        if (typeof ev === "function") this._register(ev(refresh));
      } catch {
      }
    }
    // 兜底（仅在存在浮窗且文档可见时低频兜底，常规变化已由上方事件即时驱动）
    const iv = win.setInterval(() => {
      if (doc.visibilityState === "hidden") return;
      if (!OC_DOCK_STATE.floats?.size && !doc.documentElement.classList.contains("oc-wm-allow")) return;
      refresh();
    }, 4000);
    this._register({ dispose: () => win.clearInterval(iv) });
    refresh();
  }
  // ae-dock-step17: 像 AE 一样按 `（波浪号键）把鼠标所在的区域最大化，再按一次还原。
  // 正在输入（光标在同一区域的编辑器/输入框/终端里）时不拦截，照常打出 ` 字符。
  ocInstallTildeMaximize() {
    const doc = this.doc ?? document;
    const win = doc.defaultView ?? globalThis;
    let mx = -1, my = -1;
    doc.addEventListener("mousemove", (e) => {
      mx = e.clientX;
      my = e.clientY;
    }, { capture: true, passive: true });
    const isEditable = (el) => !!el && (el.matches?.("input, textarea, select, [contenteditable=''], [contenteditable='true']") || !!el.closest?.(".monaco-editor, .xterm"));
    const onKey = (e) => {
      if (e.key !== "`" || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
      if (mx < 0) return;
      const hit = doc.elementFromPoint(mx, my);
      if (!hit || hit.closest(".oc-ae-dock, .quick-input-widget, .monaco-dialog-box, .context-view")) return;
      const region = hit.closest(".editor-group-container, .part.panel, .part.auxiliarybar, .part.sidebar");
      const restoring = !!this.ocMaxState;
      if (!region && !restoring) return;
      const active = doc.activeElement;
      if (isEditable(active) && (region ? region.contains(active) : true)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      try {
        this.ocToggleMaximize(region);
      } catch (error) {
        this.logService?.warn?.("[AllDe] tilde maximize failed", error);
      }
    };
    doc.addEventListener("keydown", onKey, true);
    this._register({ dispose: () => doc.removeEventListener("keydown", onKey, true) });
    void win;
  }
  ocToggleMaximize(region) {
    const ls = this.layoutService;
    const SIDE = "workbench.parts.sidebar", PANEL = "workbench.parts.panel", AUX = "workbench.parts.auxiliarybar", EDITOR = "workbench.parts.editor";
    const st = this.ocMaxState;
    if (st) {
      this.ocMaxState = void 0;
      try {
        if (st.kind === "panel" && ls.isPanelMaximized?.()) ls.toggleMaximizedPanel();
        if (st.kind === "aux" && ls.isAuxiliaryBarMaximized?.()) ls.toggleMaximizedAuxiliaryBar();
        if (st.kind === "group" && st.groupMax) this.commandService.executeCommand("workbench.action.toggleMaximizeEditorGroup").catch(() => void 0);
      } catch {
      }
      for (const part of st.hidden) {
        try {
          ls.setPartHidden(false, part);
        } catch {
        }
      }
      return;
    }
    const hideVisible = (parts) => {
      const hidden = [];
      for (const part of parts) {
        try {
          if (ls.isVisible(part)) {
            ls.setPartHidden(true, part);
            hidden.push(part);
          }
        } catch {
        }
      }
      return hidden;
    };
    if (region.classList.contains("editor-group-container")) {
      const groups = this.editorGroupsService.getGroups(1);
      const group2 = groups.find((g) => g.element === region || g.element?.contains?.(region));
      if (group2) this.editorGroupsService.activateGroup(group2);
      const hidden = hideVisible([SIDE, PANEL, AUX]);
      let groupMax = false;
      if (groups.filter((g) => g.windowId === group2?.windowId).length > 1) {
        groupMax = true;
        this.commandService.executeCommand("workbench.action.toggleMaximizeEditorGroup").catch(() => void 0);
      }
      this.ocMaxState = { kind: "group", hidden, groupMax };
      return;
    }
    if (region.classList.contains("panel")) {
      const hidden = hideVisible([SIDE, AUX]);
      if (!ls.isPanelMaximized?.()) {
        try {
          ls.toggleMaximizedPanel();
        } catch {
        }
      }
      this.ocMaxState = { kind: "panel", hidden };
      return;
    }
    if (region.classList.contains("auxiliarybar")) {
      if (!ls.isAuxiliaryBarMaximized?.()) ls.toggleMaximizedAuxiliaryBar();
      this.ocMaxState = { kind: "aux", hidden: [] };
      return;
    }
    if (region.classList.contains("sidebar")) {
      const hidden = hideVisible([PANEL, AUX, EDITOR]);
      this.ocMaxState = { kind: "side", hidden };
    }
  }
  // ae-dock-step13: 侧栏/面板一旦变成空白（显示「将视图拖动到此处显示」），立刻收起；拖动中只保留鼠标正悬停的那一个
  ocWatchEmptyParts() {
    const doc = this.doc ?? document;
    const sels = [".part.sidebar", ".part.panel", ".part.auxiliarybar"];
    let pending = false;
    // ae-fix6: 窗口关闭（含发布脚本关闭 AllDe）时视图逐个注销，侧栏/面板会短暂变空；这时不能把它们收起，否则下次启动布局只剩编辑区
    try {
      const win = doc.defaultView ?? globalThis;
      if (!win.__ocAe6UnloadHook) {
        win.__ocAe6UnloadHook = true;
        win.addEventListener("beforeunload", () => {
          OC_DOCK_STATE.closing = true;
          // 关闭被取消（例如未保存提示里点了取消）：几秒后窗口还在就恢复自动收起
          setTimeout(() => {
            OC_DOCK_STATE.closing = false;
          }, 8e3);
        });
        win.addEventListener("pagehide", () => {
          OC_DOCK_STATE.closing = true;
        });
      }
    } catch {
    }
    const check = () => {
      pending = false;
      if (OC_DOCK_STATE.closing) return;
      if (globalThis.__ocSashDragging > 0) {
        setTimeout(schedule, 240);
        return;
      }
      if (typeof this.layoutService.isRestored === "function" && !this.layoutService.isRestored()) {
        if (!this.ocAe6WaitRestored) {
          this.ocAe6WaitRestored = true;
          Promise.resolve(this.layoutService.whenRestored).then(() => {
            this.ocAe6WaitRestored = false;
            setTimeout(schedule, 300);
          }, () => {
            this.ocAe6WaitRestored = false;
          });
        }
        return;
      }
      if (Date.now() - OC_AE6_BOOT < OC_AE6_BOOT_GRACE) {
        setTimeout(schedule, OC_AE6_BOOT_GRACE - (Date.now() - OC_AE6_BOOT) + 200);
        return;
      }
      for (let loc = 0; loc < 3; loc++) {
        const el = this.partElement(loc);
        if (!el || !el.classList.contains("empty")) continue;
        if (this.dragKind && this.ocHoveredLoc === loc) continue;
        const part = OC_PART_IDS[loc];
        try {
          this.layoutService.setPartHidden(true, part);
          if (this.dragKind && this.ocTempHidden && !this.ocTempHidden.includes(part)) this.ocTempHidden.push(part);
        } catch {
        }
      }
    };
    const schedule = () => {
      if (pending) return;
      pending = true;
      setTimeout(check, 60);
    };
    this.ocCheckEmptyDom = schedule;
    const mo = new MutationObserver(schedule);
    const attach = () => {
      let n = 0;
      for (const s of sels) {
        const el = doc.querySelector(".monaco-workbench " + s);
        if (el) {
          mo.observe(el, { attributes: true, attributeFilter: ["class", "style"] });
          n++;
        }
      }
      return n;
    };
    if (attach() < 3) setTimeout(attach, 1500);
    this._register({ dispose: () => mo.disconnect() });
    schedule();
  }
  install() {
    const container = this.layoutService.mainContainer ?? document.body;
    const doc = container.ownerDocument ?? document;
    this.doc = doc;
    if (!doc.getElementById(OC_DOCK_STYLE_ID)) {
      const style = doc.createElement("style");
      style.id = OC_DOCK_STYLE_ID;
      style.textContent = OC_DOCK_CSS + ".oc-ae-dock{position:fixed}.oc-ae-dock-preview{transition:none}.oc-ae-dock-label{top:auto;left:0;transform:none}";
      doc.head.appendChild(style);
    }
    const root = doc.createElement("div");
    root.className = "oc-ae-dock";
    this.preview = doc.createElement("div");
    this.preview.className = "oc-ae-dock-preview";
    root.appendChild(this.preview);
    this.label = doc.createElement("div");
    this.label.className = "oc-ae-dock-label";
    root.appendChild(this.label);
    // dock-compass: 拖动时窗口中央的方块（中 = 浮动窗口，上/下/左/右 = 停靠到窗口最外沿，和拖到外沿白线完全同一个目标）
    this.compass = ocDockCompassCreate(doc, root);
    ocAeMotionStyle(doc);
    if (!doc.getElementById("oc-ae-dock-drag-style")) {
      const s2 = doc.createElement("style");
      s2.id = "oc-ae-dock-drag-style";
      // 拖动时让网页类页面（MCP、Bridge 等 iframe/webview）不吞掉拖拽事件，才能停靠到它们上面
      s2.textContent = ".oc-ae-dock-label{z-index:10}.oc-ae-dock-preview{z-index:1}.oc-ae-dragging .drop-block-overlay{display:none!important}.oc-ae-dragging iframe,.oc-ae-dragging webview,.oc-ae-dragging .webview{pointer-events:none!important}";
      doc.head.appendChild(s2);
    }
    container.appendChild(root);
    this.root = root;
    this._register({ dispose: () => root.remove() });
    const observer = CompositeDragAndDropObserver.INSTANCE;
    this._register(observer.onDragStart.event((e) => {
      const data = e?.dragAndDropData?.getData?.();
      if (data && (data.type === "view" || data.type === "composite")) {
        this.show(data.type, data.id);
        // AllDe bar-item-drag: 拖的是图标栏里的单个图标（资源管理器、搜索…）时只搬这一个容器；拖标题/空白处仍搬整块区域
        try {
          const src0 = e?.eventData?.target;
          this.ocBarItemDrag = data.type === "composite" && !!src0?.closest?.(".composite-bar .action-item, .activitybar .action-item");
          ocRecordDragOrigin(this, e?.eventData);
        } catch {
          this.ocBarItemDrag = false;
        }
      }
    }));
    // AllDe empty-slot-reclaim: 网格每次重排后检查搬进编辑区的区域是否又被显示成空槽位（右侧大块暗色空白），是就收回
    try {
      const ls0 = this.layoutService;
      for (const ev of [ls0.onDidLayoutMainContainer, ls0.onDidChangePartVisibility]) {
        if (typeof ev === "function") this._register(ev.call(ls0, () => this.ocReclaimEmptySlots()));
      }
    } catch {
    }
    const onDragStart = (ev) => {
      // AllDe ae-model-v3: 记下真正按住拖动的那个标签（名字、是否属于多选），放下时只搬它，不会把当前选中的另一个页面搬走
      try {
        const tab = ev?.target?.closest?.(".tab");
        this.ocDragTabName = tab ? (tab.querySelector(".label-name")?.textContent ?? "").trim() || void 0 : void 0;
        const strip = tab?.parentElement;
        this.ocDragTabMulti = !!tab && tab.classList.contains("selected") && (strip?.querySelectorAll(".tab.selected").length ?? 0) > 1;
      } catch {
        this.ocDragTabName = void 0;
        this.ocDragTabMulti = false;
      }
      if (globalThis.__ocDomDockDrag) {
        this.show("dom", globalThis.__ocDomDockDrag.id);
        ocRecordDragOrigin(this, ev);
        return;
      }
      try {
        if (LocalSelectionTransfer.getInstance().hasData(DraggedEditorIdentifier.prototype)) {
          this.show("editor");
          ocRecordDragOrigin(this, ev);
        }
      } catch {
      }
    };
    const onOver = (e) => {
      // AllDe ae-dock-p20: 记录最近一次拖拽事件时间，供“卡住罗盘”检测判断拖动是否真的已结束
      this.ocLastDragEvt = Date.now();
      if (!this.dragKind && globalThis.__ocDomDockDrag && e.type === "dragenter") {
        this.show("dom", globalThis.__ocDomDockDrag.id);
        ocRecordDragOrigin(this, { target: globalThis.__ocDomDockDrag.element });
      }
      if (!this.dragKind) return;
      // AllDe shift-native-drop: 按住 Shift 时让出给编辑区自带的分屏放置，不显示也不接管蓝框
      // 只有编辑器标签能用自带分屏放置；视图/面板（聊天等）原生编辑区不接收，Shift 下仍用蓝框
      const ocNative = !!e.shiftKey && this.dragKind === "editor";
      this.root?.classList.toggle("oc-ae-native", ocNative);
      if (ocNative) {
        this.setTarget(void 0);
        return;
      }
      // ae-fix9: 拖动卡顿：dragover 每秒触发几十次，每次都 elementsFromPoint + 大量 getBoundingClientRect 并改预览框样式（读写交替排版抖动）。
      // 改为每帧最多算一次（requestAnimationFrame，鼠标没动就不算），预览框只在目标变化时才改样式；这次事件按上一帧算好的目标决定能否放下
      const target = ocAe9OverTarget(this, e);
      if (!target) {
        // AllDe unified-dnd: 标签拖到自己所在分组的中间（无效位置）时也不让编辑区自带的放置遮罩出现，两种拖动看到的反馈一致
        if (e.target?.closest?.(".oc-ae-dock-tile") || this.ocAe9Swallow) {
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
        }
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      // 放下不会有任何变化（拖到非条带的原位区域）：不显示预览，光标显示不能放；条带内同位拖动保持 move 光标以支持丝滑归位
      if (e.dataTransfer) e.dataTransfer.dropEffect = target.type === "ae14-noop" ? "none" : "move";
    };
    const onDrop = (e) => {
      if (!this.dragKind) return;
      const target = e.shiftKey && this.dragKind === "editor" ? void 0 : this.computeTarget(e);
      if (!target) {
        // 原生区域（标签栏、活动栏等）自己处理放下
        this.dropped = true;
        ocClearLiveDragVisuals(this, true);
        this.setTarget(void 0);
        // ae-fix12: 原生区域放下后若收不到 dragend（拖动源被移走），也把蓝框/白线/提示收掉
        setTimeout(() => {
          if (this.dragKind && this.dropped) this.hide();
        }, 700);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      this.dropped = true;
      if (target.noop) {
        ocClearLiveDragVisuals(this, false);
        this.hide();
        return;
      }
      ocClearLiveDragVisuals(this, true);
      this.logService?.info?.("[AllDe] ae drop " + this.dragKind + " -> " + target.type + (target.zone ? "/" + target.zone : "") + (target.location !== void 0 ? " loc" + target.location : "") + (target.side ? " " + target.side : "") + (this.dragKind === "editor" && this.ocDragTabName ? " tab=" + this.ocDragTabName : ""));
      try {
        this.apply(target);
      } catch (error) {
        this.logService?.warn?.("[AllDe] AE dock failed", error);
      }
      this.hide();
    };
    const onEnd = (e) => {
      if (this.dragKind && !this.dropped && this.dragKind !== "editor" && this.isOutsideWindow(e)) {
        try {
          this.apply({ type: "float" });
          this.dropped = true;
        } catch (error) {
          this.logService?.warn?.("[AllDe] AE float failed", error);
        }
      }
      // 拖拽被取消（Esc 或松手在无效位置）：先把拖拽预览立即复原，再把临时收起的侧栏放回并刷新工作台网格，杜绝延迟复原覆盖新宽度
      const tempHidden = this.ocTempHidden ?? [];
      this.ocTempHidden = [];
      this.hide(tempHidden.length > 0);
      if (!this.dropped && tempHidden.length) {
        for (const part of tempHidden) {
          try {
            this.layoutService.setPartHidden(false, part);
          } catch {
          }
        }
        try {
          this.layoutService.layout?.();
        } catch {
        }
      }
      globalThis.__ocDomDockDrag = void 0;
      this.ocCheckEmptyParts?.();
    };
    doc.addEventListener("dragstart", onDragStart, false);
    doc.addEventListener("dragenter", onOver, true);
    doc.addEventListener("dragover", onOver, true);
    doc.addEventListener("drop", onDrop, true);
    doc.addEventListener("dragend", onEnd, true);
    // AllDe ae-float-p17: 拖动源在放下时被移走（任务放回聊天等）收不到 dragend，罗盘会卡住：松手后鼠标一动就收起
    const onStale = (e) => {
      // ae-dock-p20: Windows 上拖动刚开始时会冒出一个 buttons=0 的 mousemove，旧逻辑会把正在进行的拖动当成结束，
      // 导致罗盘方块和停靠区失效。只有拖动开始超过 400ms、且 300ms 内没有任何 dragover 时才认定拖动已卡住。
      if (!this.dragKind || e.buttons) return;
      const now = Date.now();
      if (now - (this.ocShowAt ?? 0) < 400 || now - (this.ocLastDragEvt ?? 0) < 300) return;
      this.logService?.info?.("[AllDe] ae stale drag reset " + this.dragKind);
      onEnd(e);
    };
    doc.addEventListener("mousemove", onStale, true);
    this._register({ dispose: () => doc.removeEventListener("mousemove", onStale, true) });
    this._register({ dispose: () => {
      doc.removeEventListener("dragstart", onDragStart, false);
      doc.removeEventListener("dragenter", onOver, true);
      doc.removeEventListener("dragover", onOver, true);
      doc.removeEventListener("drop", onDrop, true);
      doc.removeEventListener("dragend", onEnd, true);
    } });
  }
  show(kind, id) {
    ocDockInstallCleanupWatch(this);
    ocDockCleanup(this, "drag start");
    ocAe12StripTitles(this.doc, true);
    this.ocShowAt = Date.now();
    ocAe9ResetDrag(this);
    this.ocAe7W = void 0;
    this.ocAe7Logged = false;
    this.ocLastDragEvt = Date.now();
    ocResetLiveDragSession(this);
    ocAeLiveDragStyle(this.doc);
    this.dragKind = kind;
    this.dragId = id;
    this.dropped = false;
    this.ocTempHidden = [];
    this.setTarget(void 0);
    this.root.classList.add("visible");
    this.doc.body.classList.add("oc-ae-dragging");
    ocInstallDropOverlayWatchdog(this.doc);
    try {
      ocDockCompassShow(this);
    } catch (error) {
      this.logService?.warn?.("[AllDe] dock compass failed", error);
    }
  }
  hide(forceImmediate) {
    try {
      ocAe9EndDrag(this);
    } catch {
    }
    ocClearLiveDragVisuals(this, !!(this.dropped || forceImmediate));
    ocResetLiveDragSession(this);
    this.dragKind = void 0;
    this.dragId = void 0;
    this.ocBarItemDrag = false;
    this.setTarget(void 0);
    this.root?.classList.remove("visible");
    this.root?.classList.remove("oc-ae-native");
    ocDockCompassHide(this);
    this.doc?.body?.classList.remove("oc-ae-dragging");
    ocClearStaleDropOverlays(this.doc);
    ocDockCleanupSoon(this, "drag end");
    ocAe12Schedule();
  }
  isOutsideWindow(e) {
    const win = this.doc.defaultView ?? globalThis;
    if (e.dataTransfer && e.dataTransfer.dropEffect !== "none") return false;
    const x = e.screenX, y = e.screenY;
    if (!x && !y) return false;
    return x < win.screenX || y < win.screenY || x > win.screenX + win.outerWidth || y > win.screenY + win.outerHeight;
  }
  partLocation(el) {
    if (!el) return void 0;
    const cl = el.classList;
    return cl.contains("sidebar") ? 0 : cl.contains("panel") ? 1 : cl.contains("auxiliarybar") ? 2 : void 0;
  }
  partElement(location) {
    const sel = location === 0 ? ".part.sidebar" : location === 1 ? ".part.panel" : ".part.auxiliarybar";
    const el = this.doc.querySelector(`.monaco-workbench ${sel}`);
    // AllDe empty-slot-drop: 区域被搬进编辑区当页面时，它在原位置其实是空的；不能再当成「原位置有区域」，否则窗口右边缘停靠失效
    if (el && OC_PART_PAGES.has(OC_PART_IDS[location]) && el.closest(".part.editor")) return void 0;
    return el && el.offsetWidth > 0 && el.offsetHeight > 0 ? el : void 0;
  }
  draggedEditor() {
    try {
    try {
      const transfer = LocalSelectionTransfer.getInstance();
      if (transfer.hasData(DraggedEditorIdentifier.prototype)) {
        const all = (transfer.getData(DraggedEditorIdentifier.prototype) ?? []).map((d) => d?.identifier).filter((i) => i?.editor);
        if (all.length) {
          const one = ocAe3PickDragged(this, all);
          if (one.length === 1 && one[0] !== all[0]) {
            const source = this.editorGroupsService.getGroup(one[0].groupId);
            if (source) return { source, editor: one[0].editor };
          }
        }
      }
    } catch {
    }
    } catch {
    }
    try {
      const transfer = LocalSelectionTransfer.getInstance();
      if (!transfer.hasData(DraggedEditorIdentifier.prototype)) return void 0;
      const identifier = transfer.getData(DraggedEditorIdentifier.prototype)?.[0]?.identifier;
      const source = identifier && this.editorGroupsService.getGroup(identifier.groupId);
      return source && identifier.editor ? { source, editor: identifier.editor } : void 0;
    } catch {
      return void 0;
    }
  }
  draggedViewLocation() {
    try {
      if (this.dragKind === "view") return this.viewDescriptorService.getViewLocationById(this.dragId);
      if (this.dragKind === "composite") {
        const c = this.viewDescriptorService.getViewContainerById(this.dragId);
        return c ? this.viewDescriptorService.getViewContainerLocation(c) : void 0;
      }
    } catch {
    }
    return void 0;
  }
  // dock-unify D: 一个目标判定（ocDockResolveTarget 里按顺序：外沿 → 外沿格子 → 编辑区缝隙 → 标签条插入 → 图标排/标题行 →
  // 分组拆分 → 区域分区/叠放 → 空槽位 → 区域内容），所有可拖的东西（视图、视图组、聊天、终端、页面、任务栏等 DOM 项）都走它
  computeTarget(e) {
    let hit;
    try {
      hit = this.doc.elementsFromPoint(e.clientX, e.clientY).find((el) => !this.root.contains(el) && !el.classList?.contains("drop-block-overlay"));
    } catch {
    }
    // 中央方块下面是什么都不影响方块（方块之间的空隙不拦截，照常判定下面的区域）
    const onTile = !!ocDockCompassZoneAt(this, e.clientX, e.clientY);
    if (!hit && !onTile) return void 0;
    // 浮窗、弹出层、对话框里由它们自己处理
    if (!onTile && hit.closest(".quick-input-widget, .monaco-dialog-box, .context-view, .oc-ae-float")) return void 0;
    const wb = (onTile ? this.compassWb : void 0) ?? hit?.closest(".monaco-workbench");
    if (!wb) return void 0;
    hit ??= wb;
    // ae-fix29: 任务（DOM 面板）在自己原来的窗口上松手 = 不动；已停靠的任务拖回原来的聊天窗口 = 放回聊天（优先于叠放/拆分）
    try {
      const kind0 = this.dragKind;
      const info0 = kind0 === "dom" ? globalThis.__ocDomDockDrag : (kind0 === "view" || kind0 === "composite") ? ocDomDockEntryFor(this.dragId) ?? ocDomDockEntryInContainer(this, kind0, this.dragId) : kind0 === "editor" ? ocDomDockEntryForEditor(this) : void 0;
      const home0 = info0?.home;
      if (home0?.isConnected && !onTile) {
        const pane0 = home0.closest(".pane") ?? home0;
        if (pane0.contains(hit) || (info0.element && info0.element.contains(hit))) {
          const docked0 = kind0 !== "dom" || !!info0.element?.dataset?.ocDocked;
          if (!docked0) return { type: "ae14-noop" };
          const pr = pane0.getBoundingClientRect();
          if (pr.width > 0 && pr.height > 0) return { type: "home", entry: info0, rect: [pr.left, pr.top, pr.width, pr.height], label: "\u653E\u56DE\u804A\u5929" };
        }
      }
    } catch {
    }
    let t;
    try {
      t = ocDockResolveTarget(this, e, hit, wb);
    } catch (error) {
      this.logService?.warn?.("[AllDe] dock target failed", error);
    }
    return t && t !== "native" ? t : void 0;
  }
  ocSwallowNativeEditorOverlay(e) {
    if (this.dragKind !== "editor") return false;
    try {
      const hit = this.doc.elementsFromPoint(e.clientX, e.clientY).find((el) => !this.root.contains(el) && !el.classList?.contains("drop-block-overlay"));
      if (!hit || hit.closest(".tabs-and-actions-container, .title.tabs, .editor-group-watermark-letterpress")) return false;
      return !!hit.closest(".editor-group-container");
    } catch {
      return false;
    }
  }
  ocGroupTarget(group2, groupEl, side, baseRect) {
    if (this.dragKind === "editor") {
      const d = this.draggedEditor();
      if (!d) return void 0;
      if (d.source.id === group2.id && (side === "center" || d.source.count <= 1)) return void 0;
    }
    const br = baseRect ?? ocGroupBaseRect(this, groupEl);
    const [bl, bt, bw, bh] = br;
    const rect = side === "left" ? [bl, bt, bw / 2, bh] : side === "right" ? [bl + bw / 2, bt, bw / 2, bh] : side === "top" ? [bl, bt, bw, bh / 2] : side === "bottom" ? [bl, bt + bh / 2, bw, bh / 2] : [bl, bt, bw, bh];
    const label = side === "center" ? "\u653E\u8FDB\u8FD9\u4E2A\u533A\u57DF" : { left: "\u5728\u5DE6\u4FA7\u62C6\u5206", right: "\u5728\u53F3\u4FA7\u62C6\u5206", top: "\u5728\u4E0A\u65B9\u62C6\u5206", bottom: "\u5728\u4E0B\u65B9\u62C6\u5206" }[side];
    const liveSplit = side !== "center" ? { kind: "group", existingEl: groupEl, hostEl: groupEl?.parentElement, baseRect: br, side, label } : void 0;
    return { type: "group", group: group2, side, rect, label, liveSplit };
  }
  makePartTarget(location, rect, partEl) {
    const kind = this.dragKind;
    const name = location === 0 ? "\u505C\u9760\u5230\u4FA7\u680F" : location === 1 ? "\u505C\u9760\u5230\u5E95\u90E8\u9762\u677F" : "\u505C\u9760\u5230\u53F3\u4FA7\u680F";
    if (kind === "editor") {
      const d = this.draggedEditor();
      if (!d || !ocAe7Win(this)) return void 0;
    }
    if (kind === "view" || kind === "composite") {
      const domEntry = ocDomDockEntryFor(this.dragId);
      if (domEntry && partEl && partEl.contains(domEntry.home)) {
        const pane = domEntry.home.closest(".pane") ?? partEl;
        const pr = pane.getBoundingClientRect();
        return { type: "home", entry: domEntry, rect: [pr.left, pr.top, pr.width, pr.height], label: "\u653E\u56DE\u804A\u5929" };
      }
      if (this.draggedViewLocation() === location) {
        // 原来的位置已在拖动中临时收起：靠回原边缘就显示「放回原位」
        if (!partEl && (this.ocTempHidden ?? []).includes(OC_PART_IDS[location])) return { type: "part", location, rect, label: "\u653E\u56DE\u539F\u4F4D", restoreOnly: true };
        // dock-fix2: 同一块区域里、和别的视图分在一个组里的视图：叠放 = 拆出来单独成为这块区域的一个标签（以前这里不给目标，放下没反应）
        if (!(kind === "view" && partEl && ocDockStripSubject(this, kind, this.dragId) === void 0)) return void 0;
      }
    }
    if (kind === "dom" && partEl) {
      const info = globalThis.__ocDomDockDrag;
      if (info?.home && partEl.contains(info.home)) {
        if (!info.element?.dataset?.ocDocked) return void 0;
        const pane = info.home.closest(".pane") ?? partEl;
        const pr = pane.getBoundingClientRect();
        return { type: "home", entry: info, rect: [pr.left, pr.top, pr.width, pr.height], label: "\u653E\u56DE\u804A\u5929" };
      }
    }
    return { type: "part", location, rect, label: name };
  }
  setTarget(target) {
    this.target = target;
    let bar;
    try {
      bar = ocAe2Bar(this);
    } catch {
    }
    if (!target) {
      bar?.classList.remove("visible");
      this.preview.classList.remove("visible");
      this.label.classList.remove("visible");
      ocUpdateLiveDragVisuals(this, void 0, this.ocAe9Pt);
      return;
    }
    if (target.liveStrip || target.liveSplit) {
      bar?.classList.remove("visible");
      if (bar) {
        bar.style.width = "0px";
        bar.style.height = "0px";
      }
      this.preview.classList.remove("visible");
      this.label.classList.remove("visible");
      return;
    }
    if (target && target.bar && bar) {
      this.target = target;
      this.preview.classList.remove("visible");
      const [l, t, w, h] = target.rect;
      Object.assign(bar.style, { left: l + "px", top: t + "px", width: Math.max(2, w) + "px", height: Math.max(2, h) + "px" });
      bar.classList.add("visible");
      this.label.textContent = target.label ?? "";
      const win = this.doc.defaultView ?? globalThis;
      const lx = Math.min(Math.max(l + w / 2, 80), (win.innerWidth || 1e4) - 80);
      const ly = h > w ? Math.min(t + h / 2, (win.innerHeight || 1e4) - 40) : t + h + 8 > (win.innerHeight || 1e4) - 40 ? t - 30 : t + h + 8;
      Object.assign(this.label.style, { left: (h > w ? l + w + 10 > (win.innerWidth || 1e4) - 160 ? l - 150 : l + w + 10 : lx - 0) + "px", top: ly + "px", transform: h > w ? "none" : "translateX(-50%)" });
      this.label.classList.add("visible");
      return;
    }
    bar?.classList.remove("visible");
    if (!target || !target.rect) {
      this.preview.classList.remove("visible");
      this.label.classList.remove("visible");
      return;
    }
    const [l, t, w, h] = target.rect;
    Object.assign(this.preview.style, { left: l + 3 + "px", top: t + 3 + "px", width: Math.max(0, w - 6) + "px", height: Math.max(0, h - 6) + "px" });
    this.preview.classList.add("visible");
    this.label.textContent = target.label ?? "";
    if (target.compass && this.compass?.classList.contains("visible")) {
      // 方块的提示放在方块下方，不被方块挡住
      const cr = this.compass.getBoundingClientRect();
      Object.assign(this.label.style, { left: cr.left + cr.width / 2 + "px", top: cr.bottom + 14 + "px", transform: "translateX(-50%)" });
    } else {
      Object.assign(this.label.style, { left: l + w / 2 + "px", top: t + h / 2 - 12 + "px", transform: "translateX(-50%)" });
    }
    this.label.classList.add("visible");
  }
  groupFor(target) {
    if (target.side === "center") return target.group;
    const g = this.editorGroupsService.addGroup(target.group, { top: 0, bottom: 1, left: 2, right: 3 }[target.side]);
    try {
      ocAe3TrackGroup(this, g);
    } catch {
    }
    return g;
  }
  // dock-unify D: 一个放下分派。外沿格子/收起区域/新列 → 外沿；ae-* → 网格与图标排插入（ocApplyLayout）；
  // 其余（放回聊天、浮出、编辑区分组、区域）→ ocApplyPlace。从宿主（外沿格子、页面）拖出来的窗口先从宿主拿出来再放
  apply(target) {
    if (!target) return;
    const kind = this.dragKind, id = this.dragId;
    try {
      switch (target.type) {
        case "ae14-noop":
          return;
        case "ae14-cell": {
          const cell = ocAe14CellById(target.cell);
          if (!cell) return;
          if (kind === "dom") {
            this.ocDomToEdge({ side: cell.side, size: 0, into: cell });
            return;
          }
          let d;
          try {
            if (kind === "editor") d = this.draggedEditor();
          } catch {
          }
          ocAe9EdgeDrop(this, { side: cell.side, size: 0, into: cell }, kind, id, d).catch((error) => this.logService?.warn?.("[AllDe] cell drop failed", error));
          return;
        }
        case "ae9-edge-col": {
          if (kind === "dom") {
            this.ocDomToEdge(target);
            return;
          }
          let d;
          try {
            if (kind === "editor") d = this.draggedEditor();
          } catch {
          }
          ocAe9EdgeDrop(this, target, kind, id, d).catch((error) => this.logService?.warn?.("[AllDe] edge drop failed", error));
          return;
        }
        case "ae11-part":
          ocAe11PartDrop(this, target, kind, id, (t) => this.ocApplyPlaced(t));
          return;
        case "ae-strip":
          // 格子的图标排：格子里的窗口换位置不能先被拆出来
          if (target.cell !== void 0) {
            ocDockStripDock(this, target, kind, id);
            return;
          }
          break;
      }
      // 从外沿格子/页面宿主拖走：先从宿主拿出来（网格把空间还回去、页面关掉），再按落点放
      if (kind === "composite" && OC_AE9_EDGES.has(id)) {
        try {
          ocAe9Undock(this, id);
        } catch (error) {
          this.logService?.warn?.("[AllDe] host release failed", error);
        }
      }
      this.ocApplyPlaced(target);
    } finally {
      ocDockCleanupSoon(this, "drop");
      ocAe12Schedule();
    }
  }
  // DOM 项（任务栏等）：先变成它的停靠视图，再走和窗口完全相同的外沿格子
  ocDomToEdge(edge) {
    const info = globalThis.__ocDomDockDrag;
    globalThis.__ocDomDockDrag = void 0;
    if (!info) return;
    ocDomDock(this, info, { edge }).catch((error) => this.logService?.warn?.("[AllDe] dom edge dock failed", error));
  }
  ocApplyPlaced(target) {
    try {
      ocAe3EnsureCloseWatch(this);
    } catch {
    }
    try {
      if (String(target.type).startsWith("ae-")) this.ocApplyLayout(target);
      else this.ocApplyPlace(target);
    } finally {
      // 每次放下都重新排版（包括目标已在原位、插入新区域的情况），尺寸立即刷新
      ocAe3Relayout(this);
    }
  }
  ocApplyLayout(target) {
    const kind = this.dragKind, id = this.dragId;
    this.ocBarItemDrag = false;
    const placeInGroup = (group) => this.ocApplyPlace({ type: "group", group, side: "center" });
    const dropEmpty = (g) => setTimeout(() => {
      try {
        if (g.isEmpty && this.editorGroupsService.count > 1) this.editorGroupsService.removeGroup(g);
      } catch {
      }
    }, 2500);
    switch (target.type) {
      case "ae-tab": {
        const group = target.group;
        if (kind === "editor") {
          let ids = [];
          try {
            ids = (LocalSelectionTransfer.getInstance().getData(DraggedEditorIdentifier.prototype) ?? []).map((d) => d.identifier).filter((i) => i?.editor);
          } catch {
          }
          ids = ocAe3PickDragged(this, ids);
          let index = target.index;
          for (const ident of ids) {
            const src = this.editorGroupsService.getGroup(ident.groupId);
            if (!src) continue;
            if (ident.editor instanceof AllDeViewEditorInput && src.windowId !== group.windowId) {
              ocReopenViewPage(this, ident.editor, group);
              continue;
            }
            let to = index;
            if (src.id === group.id) {
              const cur = src.getIndexOfEditor(ident.editor);
              if (cur >= 0 && cur < to) to--;
            }
            src.moveEditor(ident.editor, group, { index: to });
            index = to + 1;
          }
          this.editorGroupsService.activateGroup(group);
          return;
        }
        const before = new Set(group.editors);
        placeInGroup(group);
        ocAe2MoveNewEditorToIndex(group, before, target.index);
        return;
      }
      case "ae-strip": {
        // ae-fix8: 窗口（视图/视图容器/DOM架）放进图标栏/标签栏：变成这一排里的图标按钮
        if (kind === "dom") {
          const info = globalThis.__ocDomDockDrag;
          globalThis.__ocDomDockDrag = void 0;
          if (!info) return;
          const cellObj = target.cell ? ocAe14CellById(target.cell) : void 0;
          ocDomDock(this, info, cellObj ? { edge: { side: cellObj.side, size: 0, into: cellObj } } : { location: target.location, index: target.index }).then(() => {
            const vid = ocDomDockViewId(info.id);
            const vc = this.viewDescriptorService.getViewContainerByViewId(vid);
            if (vc) {
              if (cellObj) ocDockHostPlace(cellObj, vc.id, target.beforeId, target.afterId);
              else ocDockBarPlace(this, target.location, vc.id, target.beforeId, target.afterId);
            }
            ocAe3Relayout(this);
          }).catch((error) => this.logService?.warn?.("[AllDe] dom strip dock failed", error));
          return;
        }
        if (kind === "view" || kind === "composite") {
          try {
            ocDockStripDock(this, target, kind, id);
          } catch (error) {
            this.logService?.warn?.("[AllDe] strip dock failed", error);
          }
          return;
        }
        const d = this.draggedEditor();
        if (!d) return;
        // ae-fix7: 所有能变成窗口的页面统一处理：变回窗口后插进这一排图标的这个位置
        {
          const idx = target.index;
          ocAe7ToWindow(this, d, target.location, idx).then((w) => {
            if (!w) return;
            // 变回窗口后和拖窗口进图标排走同一个放下
            ocDockStripDock(this, target, w.kind, w.id);
            ocAe3Relayout(this);
          }).catch((error) => this.logService?.warn?.("[AllDe] ae7 page strip failed", error));
          return;
        }
        OC_DOCK_STATE.reqIndex = target.index;
        if (d.editor instanceof AllDeViewEditorInput && d.editor.containerId) {
          const vc = this.viewDescriptorService.getViewContainerById(d.editor.containerId);
          if (vc && this.viewDescriptorService.getViewContainerLocation(vc) !== target.location) this.viewDescriptorService.moveViewContainerToLocation(vc, target.location, ocAeTakeReqIndex(), "dnd");
        }
        this.ocApplyPlace({ type: "part", location: target.location });
        setTimeout(() => {
          OC_DOCK_STATE.reqIndex = void 0;
        }, 3e3);
        return;
      }
      case "ae-gap-editor": {
        const g = ocAe2InsertGroup(this, target.rootSide ? { rootSide: target.rootSide } : { path: target.path, index: target.index });
        ocAe3TrackGroup(this, g);
        placeInGroup(g);
        dropEmpty(g);
        return;
      }
      case "ae-section": {
        if (target.noop) return;
        const { containerId, beforeViewId, location } = target;
        if (kind === "dom") {
          const info = globalThis.__ocDomDockDrag;
          globalThis.__ocDomDockDrag = void 0;
          if (!info) return;
          ocDomDock(this, info, { location }).then(() => {
            ocAe2MoveViewToSection(this, ocDomDockViewId(info.id), containerId, beforeViewId);
            ocAe3Relayout(this);
          }).catch((error) => this.logService?.warn?.("[AllDe] dom section dock failed", error));
          return;
        }
        if (kind === "view") {
          ocAe2MoveViewToSection(this, id, containerId, beforeViewId);
          return;
        }
        if (kind === "composite") {
          const vds = this.viewDescriptorService;
          const src = vds.getViewContainerById(id);
          const views = src ? [...vds.getViewContainerModel(src).visibleViewDescriptors] : [];
          for (const v of views) ocAe2MoveViewToSection(this, v.id, containerId, beforeViewId);
          return;
        }
        if (kind === "editor") {
          const d = this.draggedEditor();
          if (!d) return;
          ocAe7ToWindow(this, d, location).then((w) => {
            if (!w) return;
            if (w.kind === "view") ocAe2MoveViewToSection(this, w.id, containerId, beforeViewId);
            else {
              const vds = this.viewDescriptorService;
              const src = vds.getViewContainerById(w.id);
              const views = src ? [...vds.getViewContainerModel(src).visibleViewDescriptors] : [];
              for (const v of views) ocAe2MoveViewToSection(this, v.id, containerId, beforeViewId);
            }
            ocAe3Relayout(this);
          }).catch((error) => this.logService?.warn?.("[AllDe] ae2 page section failed", error));
        }
        return;
      }
    }
  }
  ocApplyPlace(target) {
    const kind = this.dragKind;
    if (target.type === "home") {
      const viewId = target.entry.viewId ?? ocDomDockViewId(target.entry.id);
      ocDomUndock(this, viewId, true);
      return;
    }
    if (kind === "dom") {
      const info = globalThis.__ocDomDockDrag;
      globalThis.__ocDomDockDrag = void 0;
      if (!info) return;
      const place = target.type === "float" ? { float: true } : target.type === "part" ? { location: target.location } : { group: this.groupFor(target) };
      ocDomDock(this, info, place).catch((error) => this.logService?.warn?.("[AllDe] dom dock failed", error));
      return;
    }
    if (kind === "editor") {
      const d = this.draggedEditor();
      if (!d) return;
      const { source, editor } = d;
      if (target.type === "float") {
        if (editor instanceof AllDeViewEditorInput) {
          // AllDe p26: 视图页拖到浮窗时也用窗内浮动面板，不再弹独立窗口；拿不到容器时才退回独立窗口
          const ocCid = editor.hostCid ?? editor.containerId ?? (editor.viewId && !String(editor.viewId).startsWith("part:") ? this.viewDescriptorService.getViewContainerByViewId(editor.viewId)?.id : void 0);
          if (editor.hostCid) ocAe9Undock(this, editor.hostCid, { keepPage: true });
          if (ocCid && typeof ocAeFloatContainer === "function") {
            Promise.resolve(source.closeEditor(editor)).then(() => ocAeFloatContainer(this, ocCid)).then((ok) => ok || ocReopenViewPage(this, editor, AUX_WINDOW_GROUP)).catch((error) => {
              this.logService?.warn?.("[AllDe] page in-window float failed", error);
              ocReopenViewPage(this, editor, AUX_WINDOW_GROUP);
            });
          } else {
            ocReopenViewPage(this, editor, AUX_WINDOW_GROUP);
          }
        } else {
          Promise.resolve(source.openEditor(editor)).then(() => this.commandService.executeCommand("workbench.action.moveEditorToNewWindow")).catch((error) => this.logService?.warn?.("[AllDe] page float failed", error));
        }
        return;
      }
      if (target.type === "group" && editor instanceof AllDeViewEditorInput && target.group.id !== source.id) {
        const dest0 = this.groupFor(target);
        if (dest0.windowId === source.windowId) {
          source.moveEditor(editor, dest0);
          this.editorGroupsService.activateGroup(dest0);
        } else {
          ocReopenViewPage(this, editor, dest0);
        }
        return;
      }
      if (target.type === "group") {
        const dest = this.groupFor(target);
        if (dest.id !== source.id) source.moveEditor(editor, dest);
        this.editorGroupsService.activateGroup(dest);
        return;
      }
      if (target.type === "part") {
        // ae-fix7: 所有页面统一：先变回窗口（区域页/容器页/视图页/聊天/终端/网页/文本/其他页面），再放进这块区域
        ocAe7ToWindow(this, d, target.location).then((w) => {
          if (!w) return;
          if (w.kind === "composite") this.moveContainerToLocationAndOpen(w.id, target.location);
          else this.moveViewToLocationAndOpen(w.id, target.location);
          ocAe3Relayout(this);
        }).catch((error) => this.logService?.warn?.("[AllDe] ae7 page dock failed", error));
      }
      return;
    }
    const id = this.dragId;
    if (!id) return;
    const pageViewId = ocPageDockViewIdFrom(id);
    const isWebPage = pageViewId && OC_PAGE_DOCK.has(pageViewId);
    if (target.type === "float") {
      if (isWebPage) {
        // AllDe ae-float-p16: 网页类页面也浮成窗内面板
        const pc = this.viewDescriptorService.getViewContainerByViewId(pageViewId)?.id;
        (pc ? ocAeFloatContainer(this, pc) : Promise.resolve(false)).then((ok) => ok || ocUndockPage(this, pageViewId, AUX_WINDOW_GROUP)).catch(() => ocUndockPage(this, pageViewId, AUX_WINDOW_GROUP).catch(() => void 0));
      }
      else this.floatOut(id, kind);
      return;
    }
    if (target.type === "group") {
      const dest = this.groupFor(target);
      if (isWebPage) {
        ocUndockPage(this, pageViewId, dest).catch((error) => this.logService?.warn?.("[AllDe] page undock failed", error));
      } else if (!this.openViewAsPage(id, kind, dest)) {
        if (dest !== target.group && dest.isEmpty) this.editorGroupsService.removeGroup(dest);
        this.notificationService?.info?.("\u8FD9\u4E2A\u9762\u677F\u5305\u542B\u591A\u4E2A\u89C6\u56FE\uFF0C\u8BF7\u62D6\u52A8\u5176\u4E2D\u5355\u4E2A\u89C6\u56FE\u7684\u6807\u9898\u3002");
      }
      return;
    }
    if (target.type === "part" && target.restoreOnly) {
      const part = OC_PART_IDS[target.location];
      this.ocTempHidden = (this.ocTempHidden ?? []).filter((p2) => p2 !== part);
      this.layoutService.setPartHidden(false, part);
      return;
    }
    if (target.type === "part" && OC_PART_PAGES.has(OC_PART_IDS[target.location])) {
      ocClosePartPage(this, OC_PART_IDS[target.location]);
    }
    if (target.type === "part") {
      if (kind === "view") {
        // 已经在这块区域里（和别的视图分在一个组）：拆出来单独一个标签；其余照旧
        if (this.viewDescriptorService.getViewLocationById(id) === target.location) ocDockViewToOwnTab(this, id, target.location);
        else this.moveViewToLocationAndOpen(id, target.location);
      } else {
        const viewContainer = this.viewDescriptorService.getViewContainerById(id);
        if (!viewContainer) return;
        ocSetContainerPaged(viewContainer.id, false);
        if (this.viewDescriptorService.getViewContainerLocation(viewContainer) !== target.location) {
          this.viewDescriptorService.moveViewContainerToLocation(viewContainer, target.location, void 0, "dnd");
        }
        this.viewsService.openViewContainer(viewContainer.id, true).catch(() => void 0);
      }
    }
  }
  moveContainerToLocationAndOpen(containerId, location) {
    const vc = this.viewDescriptorService.getViewContainerById(containerId);
    if (!vc) return;
    ocSetContainerPaged(containerId, false);
    if (this.viewDescriptorService.getViewContainerLocation(vc) !== location) this.viewDescriptorService.moveViewContainerToLocation(vc, location, void 0, "dnd");
    this.viewsService.openViewContainer(vc.id, true).catch(() => void 0);
  }
  moveViewToLocationAndOpen(viewId, location) {
    const descriptor = this.viewDescriptorService.getViewDescriptorById(viewId);
    if (!descriptor) return;
    const ownC = this.viewDescriptorService.getViewContainerByViewId(viewId);
    if (ownC) ocSetContainerPaged(ownC.id, false);
    if (this.viewDescriptorService.getViewLocationById(viewId) !== location && descriptor.canMoveView === false && ownC) {
      // 这个视图不能单独移动（比如「运行和调试」）：整组一起移过去
      this.moveContainerToLocationAndOpen(ownC.id, location);
      return;
    }
    if (this.viewDescriptorService.getViewLocationById(viewId) !== location && descriptor.canMoveView !== false) {
      this.viewDescriptorService.moveViewToLocation(descriptor, location, "dnd");
    }
    ocSetViewVisibleInContainer(this.viewDescriptorService, viewId, true);
    this.viewsService.openView(viewId, true).catch(() => void 0);
  }
  // AllDe ae-dock-step09: 侧栏/右侧栏/底部面板里没有任何视图了就自动收起，不留空白
  ocInstallAutoHide() {
    const check = () => {
      if (this.ocAutoHideTimer) clearTimeout(this.ocAutoHideTimer);
      this.ocAutoHideTimer = setTimeout(() => {
        this.ocAutoHideTimer = 0;
        this.hideEmptyParts();
        // AllDe ae-dock-step10: 布局动画/延迟注册结束后再查一次，空出来的位置立刻收掉
        setTimeout(() => this.hideEmptyParts(), 600);
      }, 120);
    };
    const vds = this.viewDescriptorService;
    for (const ev of [vds.onDidChangeContainerLocation, vds.onDidChangeLocation, vds.onDidChangeViewContainers]) {
      if (typeof ev === "function") this._register(ev(check));
    }
    this._register(CompositeDragAndDropObserver.INSTANCE.onDragEnd.event(check));
    this.ocCheckEmptyParts = check;
  }
  hideEmptyParts() {
    if (OC_DOCK_STATE.closing) return;
    if (globalThis.__ocSashDragging > 0) {
      this.ocCheckEmptyParts?.();
      return;
    }
    if (typeof this.layoutService.isRestored === "function" && !this.layoutService.isRestored()) {
      if (!this.ocAe6BootRestoredHook) {
        this.ocAe6BootRestoredHook = true;
        Promise.resolve(this.layoutService.whenRestored).then(() => {
          this.ocAe6BootRestoredHook = false;
          setTimeout(() => {
            try {
              this.hideEmptyParts();
            } catch {
            }
          }, 300);
        }, () => {
          this.ocAe6BootRestoredHook = false;
        });
      }
      return;
    }
    if (Date.now() - OC_AE6_BOOT < OC_AE6_BOOT_GRACE) {
      if (!this.ocAe6BootRecheck) {
        this.ocAe6BootRecheck = true;
        setTimeout(() => {
          try {
            this.hideEmptyParts();
          } catch {
          }
        }, OC_AE6_BOOT_GRACE - (Date.now() - OC_AE6_BOOT) + 300);
      }
      return;
    }
    try {
      this.ocReclaimEmptySlots();
    } catch {
    }
    const parts = ["workbench.parts.sidebar", "workbench.parts.panel", "workbench.parts.auxiliarybar"];
    for (const loc of [0, 1, 2]) {
      const part = parts[loc];
      try {
        if (!this.layoutService.isVisible(part)) continue;
        const vds = this.viewDescriptorService;
        const has = vds.getViewContainersByLocation(loc).some((c) => vds.getViewContainerModel(c).visibleViewDescriptors.length > 0);
        if (!has) this.layoutService.setPartHidden(true, part);
      } catch {
      }
    }
    // 编辑区里拖拽拆分后留下的空分组也一起收掉（至少保留一个）
    try {
      if (this.dragKind) return;
      const svc = this.editorGroupsService;
      const groups = svc.mainPart?.getGroups?.(1) ?? svc.getGroups(1);
      let count = groups.length;
      for (const g of groups) {
        if (count <= 1) break;
        if (g.isEmpty && !g.isLocked) {
          svc.removeGroup(g);
          count--;
        }
      }
    } catch {
    }
  }
  floatOut(id, kind) {
    // AllDe ae-float-p14: AE 式浮动面板——视图整组搬进一个只带标签头的小浮窗（同一窗口内）；做不成就变成当前分组里的页面
    if (!id) return;
    const vcId = kind === "view" ? this.viewDescriptorService.getViewContainerByViewId(id)?.id : id;
    const fallback = () => this.openViewAsPage(id, kind);
    if (!vcId) {
      fallback();
      return;
    }
    ocAeFloatContainer(this, vcId).then((ok) => {
      if (!ok) fallback();
    }, (error) => {
      this.logService?.warn?.("[AllDe] ae float panel failed", error);
      fallback();
    });
  }
  openViewAsPage(id, kind, group2 = AUX_WINDOW_GROUP) {
    // dock-unify B/D: 所有窗口（聊天、终端、资源管理器、任何视图或视图组）放进编辑区都走同一条路：
    // 视图先落到只有它自己的视图组（和别的视图共用时单独拆出来，记下老家），再把原区域里那一份整体搬进页面宿主。
    // 窗口实例不能跨窗口搬：要求独立窗口时改为在当前窗口的活动分组里打开（窗内浮动另由 ocAeFloatContainer 负责）
    this.ocBarItemDrag = false;
    if (!group2 || group2 === AUX_WINDOW_GROUP || typeof group2 !== "object") group2 = this.editorGroupsService.activeGroup;
    const cid = ocDockResolveContainer(this, kind, id);
    if (!cid) return false;
    const vc = this.viewDescriptorService.getViewContainerById(cid);
    if (!vc) return false;
    ocDockOpenHostPage(this, cid, group2);
    return true;
  }
  // AllDe empty-slot-drop: 鼠标在窗口里、却不在任何编辑器分组或侧栏/面板上（例如右边原来右侧栏留下的空白），
  // 按它在编辑区的哪一侧决定：停靠到那一侧的侧栏/面板，普通编辑器标签则在编辑区那一侧拆分。蓝框画在这块空白上。
  ocEmptySlotTarget(x, y, hit, wb) {
    if (!hit || !wb) return void 0;
    if (hit.closest(".part.titlebar, .part.statusbar, .part.activitybar, .part.banner, .monaco-sash, .oc-ae-float")) return void 0;
    const editorEl = wb.querySelector(".part.editor");
    if (!editorEl) return void 0;
    const er = editorEl.getBoundingClientRect(), wr = wb.getBoundingClientRect();
    let side;
    if (x >= er.right) side = "right";
    else if (x <= er.left) side = "left";
    else if (y >= er.bottom) side = "bottom";
    else return void 0;
    let rect;
    const slot = hit.closest(".split-view-view");
    if (slot && !slot.contains(editorEl) && !slot.querySelector(".part")) {
      const sr = slot.getBoundingClientRect();
      if (sr.width > 8 && sr.height > 8) rect = [sr.left, sr.top, sr.width, sr.height];
    }
    if (!rect) {
      rect = side === "right" ? [er.right, er.top, wr.right - er.right, er.height] : side === "left" ? [wr.left, er.top, er.left - wr.left, er.height] : [er.left, er.bottom, er.width, wr.bottom - er.bottom];
      if (rect[2] < 8 || rect[3] < 8) return void 0;
    }
    const location = side === "bottom" ? 1 : this.zoneLocation(side);
    const pt = this.makePartTarget(location, rect, void 0);
    if (pt) return pt;
    if (this.dragKind !== "editor") return void 0;
    // 普通编辑器标签：取离这块空白最近的分组，在它那一侧拆分
    let best, bd = Infinity;
    for (const g of this.editorGroupsService.getGroups(1)) {
      const el = g.element;
      if (!el?.isConnected || !wb.contains(el)) continue;
      const r = el.getBoundingClientRect();
      const d = side === "right" ? x - r.right : side === "left" ? r.left - x : y - r.bottom;
      const ov = side === "bottom" ? x < r.left || x > r.right : y < r.top || y > r.bottom;
      const score = d + (ov ? 1e5 : 0);
      if (d >= -2 && score < bd) {
        bd = score;
        best = g;
      }
    }
    if (!best) return void 0;
    const gt = this.ocGroupTarget(best, best.element, side);
    if (gt) gt.rect = rect;
    return gt;
  }
  // AllDe empty-slot-reclaim: 页面打开期间它原来的网格槽位被重新显示出来（边缘吸附拖出、恢复布局等）就立即收回给编辑区
  ocReclaimEmptySlots() {
    if (this.dragKind) return;
    for (const rec of OC_PART_PAGES.values()) {
      try {
        if (rec.ls?.workbenchGrid?.isViewVisible?.(rec.view)) ocReclaimPartSlot(rec);
      } catch {
      }
    }
  }
  zoneLocation(zone) {
    const sideBarLeft = (this.layoutService.getSideBarPosition?.() ?? 0) === 0;
    return zone === "left" ? (sideBarLeft ? 0 : 2) : zone === "right" ? (sideBarLeft ? 2 : 0) : 1;
  }
};
AllDeAeDockGuide = __decorateClass([
  __decorateParam(0, IViewDescriptorService),
  __decorateParam(1, IWorkbenchLayoutService),
  __decorateParam(2, ILogService),
  __decorateParam(3, ICommandService),
  __decorateParam(4, INotificationService),
  __decorateParam(5, IEditorGroupsService),
  __decorateParam(6, IEditorService),
  __decorateParam(7, IViewsService),
  __decorateParam(8, IInstantiationService)
], AllDeAeDockGuide);
// AllDe ae-model-v2: AE 式统一停靠（页面=编辑器标签、窗口=视图 用同一套判定/外观/结果）。
//  白条 = 插入：标签栏（编辑器标签栏、侧栏/面板/右侧栏图标栏）精确插到两个标签之间；窗口最外沿、区域之间的缝隙插成一整条新区域。
//  蓝框 = 拆分/叠放：鼠标在某个区域（编辑器分组、侧栏/面板里的某个视图）上，中间=叠成标签，上下左右=把这块一分为二。
//  不再有罗盘。拖出窗口 = 浮动（不变）。
var OC_AE2_CSS = `
.oc-ae-dock-bar{position:absolute;z-index:8;pointer-events:none;background:#fff;border-radius:2px;box-shadow:0 0 0 1px rgba(0,0,0,.45),0 0 8px rgba(255,255,255,.6);display:none}
.oc-ae-dock-bar.visible{display:block}
.oc-ae-dragging .composite-bar{--insert-border-color:#fff!important}
`;
var OC_AE2_EDGE = 8;
// ae-fix6: 窗口刚启动时视图还在陆续注册，侧栏/面板会短暂显示为空：启动后 10 秒内不自动收起（之后再查一次）
var OC_AE6_BOOT = Date.now();
var OC_AE6_BOOT_GRACE = 1e4;
var OC_AE3_EDGE_SIDE = 32;
var OC_AE3_EDGE_TOP = 20;
var OC_AE2_GAP = 5;
var OC_AE2_SPLIT_LABEL = { left: "\u5728\u5DE6\u4FA7\u62C6\u5206", right: "\u5728\u53F3\u4FA7\u62C6\u5206", top: "\u5728\u4E0A\u65B9\u62C6\u5206", bottom: "\u5728\u4E0B\u65B9\u62C6\u5206" };
function ocAeTakeReqIndex() {
  const v = OC_DOCK_STATE.reqIndex;
  OC_DOCK_STATE.reqIndex = void 0;
  return typeof v === "number" ? v : void 0;
}
function ocAe2Bar(guide) {
  if (guide.ocAe2BarEl?.isConnected) return guide.ocAe2BarEl;
  const doc = guide.doc;
  if (!doc.getElementById("oc-ae2-style")) {
    const s = doc.createElement("style");
    s.id = "oc-ae2-style";
    s.textContent = OC_AE2_CSS;
    doc.head.appendChild(s);
  }
  const bar = doc.createElement("div");
  bar.className = "oc-ae-dock-bar";
  guide.root.appendChild(bar);
  guide.ocAe2BarEl = bar;
  return bar;
}
function ocAe2Rect(el) {
  const r = el.getBoundingClientRect();
  return [r.left, r.top, r.width, r.height];
}
function ocAe2Half(r, side) {
  const [l, t, w, h] = r;
  return side === "left" ? [l, t, w / 2, h] : side === "right" ? [l + w / 2, t, w / 2, h] : side === "top" ? [l, t, w, h / 2] : side === "bottom" ? [l, t + h / 2, w, h / 2] : r;
}
function ocAe2Side(r, x, y) {
  const fx = (x - r[0]) / r[2], fy = (y - r[1]) / r[3];
  const m = Math.min(fx, 1 - fx, fy, 1 - fy);
  if (m >= 0.25) return "center";
  return m === fx ? "left" : m === 1 - fx ? "right" : m === fy ? "top" : "bottom";
}
function ocAe2Visible(el) {
  return !!el && el.offsetWidth > 0 && el.offsetHeight > 0;
}
// 工作区（去掉标题栏和状态栏）的矩形
function ocAe2WorkArea(wb) {
  const wr = wb.getBoundingClientRect();
  let t = wr.top, b = wr.bottom;
  const tb = wb.querySelector(".part.titlebar");
  if (ocAe2Visible(tb)) t = Math.max(t, tb.getBoundingClientRect().bottom);
  const sb = wb.querySelector(".part.statusbar");
  if (ocAe2Visible(sb)) b = Math.min(b, sb.getBoundingClientRect().top);
  return { l: wr.left, r: wr.right, t, b };
}
// 一排标签里的插入位置：返回 { index, bar }
function ocAe2StripIndex(items, x, y, vertical, stripRect) {
  let row = items;
  if (!vertical) {
    const same = items.filter((it) => {
      const r = it.getBoundingClientRect();
      return y >= r.top && y <= r.bottom;
    });
    if (same.length) row = same;
  }
  const T = 3;
  for (let i = 0; i < row.length; i++) {
    const r = row[i].getBoundingClientRect();
    if (vertical ? y < r.top + r.height / 2 : x < r.left + r.width / 2) {
      const index = items.indexOf(row[i]);
      return { index, bar: vertical ? [r.left, r.top - T / 2, r.width, T] : [r.left - T / 2, r.top, T, r.height] };
    }
  }
  const last = row[row.length - 1];
  if (!last) {
    return { index: 0, bar: vertical ? [stripRect[0], stripRect[1], stripRect[2], T] : [stripRect[0] + 2, stripRect[1], T, stripRect[3]] };
  }
  const r = last.getBoundingClientRect();
  return { index: items.indexOf(last) + 1, bar: vertical ? [r.left, r.bottom - T / 2, r.width, T] : [r.right - T / 2, r.top, T, r.height] };
}
function ocAe2EditorDockable(guide) {
  const d = guide.draggedEditor();
  return !!d && !!ocAe7Win(guide);
}
// 编辑区网格：鼠标在两个分组之间的缝隙上 → { path, index, rect }
function ocAe2EditorGap(guide, x, y) {
  const part = guide.editorGroupsService.mainPart;
  const gw = part?.gridWidget;
  if (!gw?.element?.isConnected) return void 0;
  const o = gw.element.getBoundingClientRect();
  let found;
  const walk = (node, path, orientation) => {
    if (found || !node.children) return;
    const kids = node.children;
    for (let i = 1; i < kids.length; i++) {
      const b = kids[i].box;
      if (orientation === 1) {
        const pos = o.left + b.left;
        if (Math.abs(x - pos) <= OC_AE2_GAP && y >= o.top + node.box.top && y <= o.top + node.box.top + node.box.height) {
          found = { path, index: i, rect: [pos - 1.5, o.top + node.box.top, 3, node.box.height] };
          return;
        }
      } else {
        const pos = o.top + b.top;
        if (Math.abs(y - pos) <= OC_AE2_GAP && x >= o.left + node.box.left && x <= o.left + node.box.left + node.box.width) {
          found = { path, index: i, rect: [o.left + node.box.left, pos - 1.5, node.box.width, 3] };
          return;
        }
      }
    }
    kids.forEach((k, i) => walk(k, [...path, i], orientation === 1 ? 0 : 1));
  };
  try {
    walk(gw.getViews(), [], gw.orientation);
  } catch {
  }
  return found;
}
// 在编辑区网格里插入一个新分组：path/index = 某个分支里的位置；rootSide = 整个编辑区的最外侧（整宽/整高）
function ocAe2InsertGroup(guide, spec) {
  const part = guide.editorGroupsService.mainPart;
  const gw = part.gridWidget;
  const anchor = part.activeGroup ?? part.groups?.[0];
  const ser = gw.serialize();
  const g = part.addGroup(anchor, 3);
  try {
    const leaf = { type: "leaf", data: { id: g.id }, size: 0 };
    const shrink = (branch, f) => {
      const vis = branch.data.filter((c) => c.visible !== false);
      const total = vis.reduce((s, c) => s + (c.size || 0), 0) || 1;
      for (const c of vis) c.size = (c.size || 0) * (1 - f);
      return total * f;
    };
    if (spec.rootSide) {
      const want = spec.rootSide === "left" || spec.rootSide === "right" ? 1 : 0;
      const atStart = spec.rootSide === "left" || spec.rootSide === "top";
      const f = 0.3;
      if (ser.orientation === want) {
        leaf.size = shrink(ser.root, f);
        if (atStart) ser.root.data.unshift(leaf);
        else ser.root.data.push(leaf);
      } else {
        const along = want === 1 ? ser.width : ser.height;
        const other = want === 1 ? ser.height : ser.width;
        const old = { type: "branch", data: ser.root.data, size: along * (1 - f) };
        leaf.size = along * f;
        ser.root = { type: "branch", data: atStart ? [leaf, old] : [old, leaf], size: other };
        ser.orientation = want;
      }
    } else {
      let branch = ser.root;
      for (const i of spec.path) branch = branch.data[i];
      if (!branch || branch.type !== "branch") throw new Error("bad gap path");
      leaf.size = shrink(branch, 1 / (branch.data.length + 1));
      branch.data.splice(spec.index, 0, leaf);
    }
    const order = [];
    const collect = (n) => {
      if (n.type === "branch") n.data.forEach(collect);
      else order.push(n.data?.id === g.id ? g : part.getGroup(n.data?.id));
    };
    collect(ser.root);
    if (order.some((v) => !v) || order.length !== part.count) throw new Error("group map mismatch");
    part.doApplyGridState(ser, g.id, order);
    guide.logService?.info?.("[AllDe] ae2 insert group " + (spec.rootSide ? "root-" + spec.rootSide : "gap " + spec.path.join(".") + "@" + spec.index));
  } catch (error) {
    guide.logService?.warn?.("[AllDe] ae2 insert group fell back to plain split", error);
  }
  return g;
}
function ocAe2PartSide(guide, location) {
  if (location === 1) return guide.layoutService.getPanelPosition?.() === 3 ? "top" : "bottom";
  return guide.zoneLocation("left") === location ? "left" : "right";
}
// 侧栏/面板里的视图区（PaneView）：返回 { pv, vertical, views }
function ocAe2PaneView(hit, partEl) {
  const pv = hit?.closest?.(".monaco-pane-view") ?? partEl?.querySelector?.(":scope > .content .monaco-pane-view");
  if (!pv || !partEl.contains(pv)) return void 0;
  const sv = pv.querySelector(":scope > .monaco-split-view2");
  // AllDe ae-fix31b: 这一版 split-view 外面包了一层滚动容器，以前找不到分区，多分区时也只能整块拆分
  const cont = sv?.querySelector(":scope > .split-view-container, :scope > .monaco-scrollable-element > .split-view-container");
  if (!cont) return void 0;
  const views = [...cont.children].filter((c) => c.classList.contains("split-view-view") && (ocAe2Visible(c) || OC_PAGE_DOCK_GUIDE?.ocBoxCache?.has(c)));
  return { pv, vertical: !sv.classList.contains("horizontal"), views };
}
function ocAe2ContainerOf(guide, location) {
  try {
    return guide.viewsService.getVisibleViewContainer(location);
  } catch {
    return void 0;
  }
}
// 拖动的东西能否作为一个视图插进某个视图容器里（上下/左右分区）
function ocAe2CanSection(guide, containerId) {
  const kind = guide.dragKind, vds = guide.viewDescriptorService;
  if (kind === "view") {
    const d = vds.getViewDescriptorById(guide.dragId);
    if (!d) return false;
    if (vds.getViewContainerByViewId(guide.dragId)?.id === containerId) return true;
    return d.canMoveView !== false;
  }
  if (kind === "composite") return guide.dragId !== containerId;
  // AllDe ae-fix31c: 任务这类 DOM 面板也能直接插进别的窗口的分区之间（白条）
  if (kind === "dom") return !!globalThis.__ocDomDockDrag && !String(containerId).startsWith("allde.domDockC.");
  if (kind === "editor") {
    const d = guide.draggedEditor();
    if (!d) return false;
    const w = ocAe7Win(guide);
    if (!w) return false;
    if (w.kind === "composite") return w.id !== containerId;
    return true;
  }
  return false;
}
// dock-fix2: 同一个视图组里换分区位置，结果和现在一样 = 不动（不显示预览）
function ocAe2SectionNoop(guide, vc, visDescs, beforeViewId) {
  if (guide.dragKind !== "view") return false;
  const id = guide.dragId;
  try {
    if (guide.viewDescriptorService.getViewContainerByViewId(id)?.id !== vc.id) return false;
  } catch {
    return false;
  }
  const vis = visDescs.map((d) => d?.id);
  if (!vis.includes(id)) return false;
  if (beforeViewId === id) return true;
  const rest = vis.filter((i) => i !== id);
  let p = beforeViewId ? rest.indexOf(beforeViewId) : rest.length;
  if (p < 0) p = rest.length;
  rest.splice(p, 0, id);
  return rest.join("\n") === vis.join("\n");
}
function ocAe2MoveViewToSection(guide, viewId, containerId, beforeViewId) {
  const vds = guide.viewDescriptorService;
  const desc = vds.getViewDescriptorById(viewId);
  const vc = vds.getViewContainerById(containerId);
  if (!desc || !vc) return false;
  const own = vds.getViewContainerByViewId(viewId);
  if (own?.id !== vc.id) {
    if (desc.canMoveView === false) return false;
    if (own) ocSetContainerPaged(own.id, false);
    vds.moveViewsToContainer([desc], vc, void 0, "dnd");
  }
  ocSetViewVisibleInContainer(vds, viewId, true);
  // AllDe ae-model-v3: 搬进别的容器后视图要过一会儿才出现在新容器的列表里；以前立刻排序会找不到它而跳过，
  // 结果总是排在最后（拖到左/上半边却出现在右/下边）。现在等它出现再排到正确位置。
  let tries = 0;
  // AllDe ae-fix31: 按面板真实顺序排（以前只改了视图模型的顺序，面板没跟着动，结果“上方拆分”跑到下面、“下方拆分”跑到上面）
  const reorder = () => {
    try {
      if (beforeViewId === viewId) return;
      const pvc = guide.viewsService.getActiveViewPaneContainerWithId?.(vc.id);
      const items = pvc?.paneItems;
      const ids = items ? items.map((i) => i.pane.id) : [];
      const from = ids.indexOf(viewId);
      if (!items || from < 0) {
        if (++tries < 40) setTimeout(reorder, 80);
        return;
      }
      let target;
      if (!beforeViewId || ids.indexOf(beforeViewId) < 0) target = ids.length - 1;
      else {
        const b = ids.indexOf(beforeViewId);
        target = from < b ? b - 1 : b;
      }
      if (target === from || target < 0) return;
      const fromPane = items[from].pane, toPane = items[target].pane;
      const [item] = items.splice(from, 1);
      items.splice(target, 0, item);
      pvc.paneview?.movePane(fromPane, toPane);
      try {
        vds.getViewContainerModel(vc).move(viewId, toPane.id);
      } catch {
      }
      pvc.updateTitleArea?.();
    } catch (error) {
      guide.logService?.warn?.("[AllDe] ae2 section reorder failed", error);
    }
  };
  reorder();
  guide.viewsService.openViewContainer(vc.id, true).catch(() => void 0);
  guide.viewsService.openView(viewId, true).catch(() => void 0);
  return true;
}
function ocAe2MoveNewEditorToIndex(group, before, index) {
  let tries = 0;
  const tick = () => {
    try {
      const ne = group.editors.find((e) => !before.has(e));
      if (ne) {
        group.moveEditor(ne, group, { index: Math.min(index, group.count - 1) });
        return;
      }
    } catch {
      return;
    }
    if (++tries < 25) setTimeout(tick, 100);
  };
  setTimeout(tick, 60);
}
// dock-unify D: 唯一的目标判定，按顺序：
//  1 窗口最外沿（收起区域白线 ae11-part / 外沿新列新行 ae9-edge-col / DOM 项进区域 ae-edge / 普通页面放到编辑区最外侧）
//  2 外沿格子（放进格子 ae14-cell；格子里的东西拖到自己格子上 = 不动）
//  3 编辑区分组之间、编辑区与侧栏/面板之间的缝隙（ae-gap-editor）
//  4 编辑器标签条插入（ae-tab）  5 区域图标排/标题行插入（ae-strip）
//  6 编辑器分组：中间叠放、四边拆分（group）  7 区域里视图之间/四边（ae-section）、中间叠放（part）
//  8 空槽位（ocEmptySlotTarget）  9 区域内容（放进这块区域，单独一个图标，不交给原生合并）
function ocDockResolveTarget(guide, e, hit, wb) {
  const x = e.clientX, y = e.clientY, kind = guide.dragKind;
  // 0. 中央方块（中 = 浮动窗口；上/下/左/右 = 返回 1 里那一侧最外沿的同一个目标）
  {
    const zone = ocDockCompassZoneAt(guide, x, y);
    ocDockCompassHighlight(guide, zone);
    if (zone) return ocDockCompassTarget(guide, zone, wb) ?? "native";
  }
  if (hit.closest(".part.titlebar, .part.statusbar, .part.banner")) return void 0;
  // 1. 窗口最外沿（白条，整条新区域）
  // ae-fix9: 窗口工作区在一次拖动中不变，拖动开始后只量一次
  const a = guide.ocAe9WA ??= ocAe2WorkArea(wb);
  {
    // 侧栏/面板里分区的标题行（如资源管理器底部收起的「大纲」「时间线」）贴着窗口底边：外沿只留 8px，
    // 其余仍判定为插进这些分区之间（以前 32px 外沿盖住它们，只能「新开一行」，界面一缩又落到「停靠到侧栏」）
    const te = ocDockEdgeTarget(guide, a, x, y, !!hit.closest(OC_AE8_STRIP_SEL) || ocDockPointInPaneHeader(guide, hit, wb, x, y));
    if (te !== false) return te;
  }
  // 2. 外沿格子（图标排/标题行 = 和侧栏图标排同一个插入判定；其余部分 = 放进格子）
  {
    if (hit.closest(OC_DOCK_CELL_STRIP_SEL)) {
      const ts = ocDockStripTarget(guide, hit, x, y, kind);
      if (ts !== false) return ts;
    }
    const t14 = ocAe14Target(guide, e, void 0, true);
    if (t14) return t14;
  }
  const t = ocDockResolveInner(guide, e, hit, wb, a);
  if (t) return t;
  // 8. 空槽位  9. 区域内容
  return guide.ocEmptySlotTarget(x, y, hit, wb) ?? ocAe14Target(guide, e, void 0, false);
}
// dock-compass: 窗口最外沿的判定（ocDockResolveTarget 第 1 步；中央方块的上/下/左/右也调用它，取那一侧最外一像素的结果）。
// 返回 false = 不在外沿，继续往下判定；其余（目标 / "native" / undefined）就是最终结果
function ocDockEdgeTarget(guide, a, x, y, inStrip) {
  const kind = guide.dragKind;
  if (!(x >= a.l && x <= a.r && y >= a.t && y <= a.b)) return false;
  // AllDe ae-fix3: 拖的是窗口（视图/整块视图组）时，外沿判定区加宽（左右下 32px、上 20px，上沿避开编辑器标签行），
  // 并直接停靠进那一侧真正的区域（左=主侧栏、右=右侧栏、上/下=面板放到上/下并通栏），绝不变成编辑区页面、也不会弹回
  // ae-fix7: 页面（编辑区标签）能变成窗口时，和视图完全同一套外沿判定区、同一个整高/整宽停靠目标
  const winDrag = kind === "view" || kind === "composite" || kind === "dom" || kind === "editor" && !!ocAe7Win(guide);
  // 鼠标在编辑器标签行上时，上沿只留 8px（页面和窗口一样），标签行其余部分仍可插入为标签
  // ae-fix8: 图标栏、侧栏/面板/右侧栏标题行（标签栏）同样只留 8px 外沿，其余部分是这一排的插入白线（以前 32px 外沿盖住了活动栏和标题行里的图标）
  const ES = winDrag && !inStrip ? OC_AE3_EDGE_SIDE : OC_AE2_EDGE;
  const ET = winDrag && !inStrip ? OC_AE3_EDGE_TOP : OC_AE2_EDGE;
  const side = x - a.l < ES ? "left" : a.r - x < ES ? "right" : y - a.t < ET ? "top" : a.b - y < ES ? "bottom" : void 0;
  if (side && winDrag) {
    // panel-unify + live-edge: 外沿统一为「新开一列/一行」实时推开窗口预览，不再唤醒已收起的旧底部面板/侧栏
    const t9 = ocAe9EdgeColTarget(guide, side, a);
    return t9 ?? "native";
  }
  if (side) {
    // 走到这里的只有不能变成窗口的普通编辑器页面（设置页等）：放到编辑区最外侧
    if (kind === "editor") {
      const lbl = "\u653E\u5230\u7F16\u8F91\u533A" + { top: "\u6700\u4E0A\u65B9", bottom: "\u6700\u4E0B\u65B9", left: "\u6700\u5DE6\u4FA7", right: "\u6700\u53F3\u4FA7" }[side];
      const W = a.r - a.l, H = a.b - a.t;
      const sz = side === "left" || side === "right" ? Math.round(Math.min(340, W * 0.38)) : Math.round(Math.min(260, H * 0.38));
      const liveSplit = ocBuildEdgeLiveSplit(guide, side, a, sz, lbl, "group");
      return { type: "ae-gap-editor", rootSide: side, rect: liveSplit.ghostRect, label: lbl, liveSplit };
    }
    return void 0;
  }
  return false;
}
function ocDockResolveInner(guide, e, hit, wb, a) {
  const x = e.clientX, y = e.clientY, kind = guide.dragKind;
  const editorPart = wb.querySelector(".part.editor");
  const gridCell = editorPart ? hit.closest(".grid-view-view") : null;
  const groupEl = hit.closest(".editor-group-container") ?? (gridCell && editorPart.contains(gridCell) ? gridCell.querySelector(":scope > .editor-group-container") : editorPart?.contains(hit) && (guide.editorGroupsService?.count ?? 1) === 1 ? editorPart.querySelector(".editor-group-container") : void 0);
  // 3b. 多分组时编辑区最外侧边缘：跨越整个编辑区拆出新栏，同样使用无损实时分屏预览（单分组时直接交给第 6 步分组四边拆分，避免白条闪断）
  if (ocAe2Visible(editorPart) && (guide.editorGroupsService?.count ?? 1) > 1 && !hit.closest(".editor-group-container > .title")) {
    const edContent = editorPart.querySelector(":scope > .content") ?? editorPart;
    const er = ocPaneBaseRect(guide, edContent);
    const near = (v, p) => Math.abs(v - p) <= OC_AE2_GAP;
    let side;
    if (y >= er[1] && y <= er[1] + er[3]) side = near(x, er[0]) ? "left" : near(x, er[0] + er[2]) ? "right" : void 0;
    if (!side && x >= er[0] && x <= er[0] + er[2]) side = near(y, er[1]) && er[1] - a.t > OC_AE2_EDGE ? "top" : near(y, er[1] + er[3]) ? "bottom" : void 0;
    if (side) {
      const lbl = OC_AE2_SPLIT_LABEL[side];
      const liveSplit = { kind: "group", existingEl: edContent, hostEl: editorPart, baseRect: er, side, label: lbl };
      return { type: "ae-gap-editor", rootSide: side, rect: ocAe2Half(er, side), label: lbl, liveSplit };
    }
  }
  // 4. 编辑器标签栏（实时入位与让位动画）
  let titleEl = hit.closest(".editor-group-container > .title");
  if (!titleEl && groupEl && guide.ocSplitState?.existingEl === groupEl && guide.ocSplitState.titleRect && ocPointInBox(x, y, guide.ocSplitState.titleRect)) {
    titleEl = groupEl.querySelector(":scope > .title");
  }
  if (groupEl && titleEl && !hit.closest(".oc-editor-dock-grip")) {
    const group = guide.editorGroupsService.getGroups(1).find((g) => g.element === groupEl);
    if (!group) return void 0;
    const tr = titleEl.querySelector(".tabs-container") ?? titleEl;
    const clipEl = titleEl.querySelector(".tabs-and-actions-container") ?? titleEl;
    const tabs = [...titleEl.querySelectorAll(".tabs-container > .tab")].filter((el) => ocAe2Visible(el) || el === guide.ocDragOrigin?.itemEl);
    let sameIdx = -1;
    if (kind === "editor") {
      if (guide.ocDragOrigin?.stripEl === tr && guide.ocDragOrigin.fromIdx >= 0) sameIdx = tabs.indexOf(guide.ocDragOrigin.itemEl);
      if (sameIdx < 0) {
        const d = guide.draggedEditor();
        if (d && d.source.id === group.id) sameIdx = d.source.getIndexOfEditor(d.editor);
      }
    }
    const rs = ocResolveStripSlot(guide, { stripKind: "tab-strip", stripEl: tr, clipEl, items: tabs, vertical: false, x, y, sameStripFromIdx: sameIdx });
    const idx = !tabs.length ? group.count : rs.applyIndex;
    return { type: "ae-tab", group, index: idx, slot: rs.slot, rect: rs.barRect, liveStrip: rs.liveStrip, noop: sameIdx >= 0 && rs.slot === sameIdx };
  }
  // 5. 侧栏/面板/右侧栏/活动栏的图标栏和标题行（实时入位与让位动画）
  {
    const ts = ocDockStripTarget(guide, hit, x, y, kind);
    if (ts !== false) return ts;
  }
  // 6. 编辑器分组（中间叠放，四边实时无损分屏预览）
  if (groupEl) {
    const group = guide.editorGroupsService.getGroups(1).find((g) => g.element === groupEl || g.element?.contains?.(groupEl));
    if (!group) return void 0;
    const baseR = ocGroupBaseRect(guide, groupEl);
    const side = ocAe2Side(baseR, x, y);
    return guide.ocGroupTarget(group, groupEl, side, baseR);
  }
  // 7. 侧栏/面板/右侧栏里的某个视图（四边实时无损分屏预览；侧栏左/右边缘停靠则新建平级侧栏）
  const partEl = hit.closest(".part.sidebar, .part.panel, .part.auxiliarybar");
  if (partEl) {
    const location = guide.partLocation(partEl);
    if (location === void 0) return void 0;
    if ((location === 0 || location === 2) && ocAe9Allowed(guide, kind, id)) {
      const pr0 = partEl.getBoundingClientRect();
      if (pr0.width >= 96 && y >= pr0.top + 36 && y <= pr0.bottom) {
        const nearL = x >= pr0.left && x - pr0.left <= 18;
        const nearR = x <= pr0.right && pr0.right - x <= 18;
        if (nearL || nearR) {
          const partId0 = location === 0 ? "workbench.parts.sidebar" : "workbench.parts.auxiliarybar";
          const anchorView0 = ocPartGridView(guide.layoutService, partId0);
          const edEl0 = wb.querySelector(".part.editor");
          const edR0 = edEl0 ? edEl0.getBoundingClientRect() : null;
          const midX0 = edR0 && edR0.width > 0 ? (edR0.left + edR0.right) / 2 : (a.l + a.r) / 2;
          const barSide0 = (pr0.left + pr0.right) / 2 <= midX0 ? "left" : "right";
          if (anchorView0) {
            return ocBuildSidebarSideColTarget(guide, pr0, barSide0, anchorView0, nearR);
          }
        }
      }
    }
    const vc = ocAe2ContainerOf(guide, location);
    let info = ocAe2PaneView(hit, partEl);
    const partRect = ocAe2Rect(partEl);
    // AllDe ae-model-v3: 只有一个窗口的区域（终端、对话等）没有视图分区结构时，也把整块内容当成一个窗口来判定四边
    if (vc && (!info || !info.views.length)) {
      const content = partEl.querySelector(":scope > .content") ?? partEl;
      const cBase = ocPaneBaseRect(guide, content);
      if ((ocAe2Visible(content) || guide.ocSplitState?.existingEl === content) && (content.contains(hit) || ocPointInBox(x, y, cBase))) {
        const pp = guide.layoutService.getPanelPosition?.();
        info = { pv: content, vertical: location !== 1 || pp === 0 || pp === 1, views: [content] };
      }
    }
    if (vc && info && info.views.length) {
      const visDescs = ocAe3PaneOrder(guide, vc, info.views);
      const contentEl = partEl.querySelector(":scope > .content") ?? info.pv;
      const cBase = ocPaneBaseRect(guide, contentEl);
      const paneRects = info.views.map((v) => ocPaneBaseRect(guide, v));
      const secStrip = ocResolvePaneSectionTarget(guide, info, vc, location, visDescs, paneRects, cBase, hit, x, y);
      if (secStrip) return secStrip;
      let idx = info.views.findIndex((v) => v.contains(hit));
      if (idx < 0) idx = paneRects.findIndex((r) => ocPointInBox(x, y, r));
      if (idx < 0 && paneRects.length) {
        let best = 0, bestD = Infinity;
        for (let i = 0; i < paneRects.length; i++) {
          const r = paneRects[i];
          const c = info.vertical ? r[1] + r[3] / 2 : r[0] + r[2] / 2;
          const d = Math.abs((info.vertical ? y : x) - c);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        }
        idx = best;
      }
      const paneEl = info.views[idx];
      if (paneEl) {
        const innerPane = paneEl.classList?.contains("split-view-view") ? paneEl.querySelector(":scope > .pane") ?? paneEl : paneEl;
        const pr = paneRects[idx] ?? ocPaneBaseRect(guide, innerPane);
        const hdrEl = paneEl.classList?.contains("split-view-view") ? innerPane.querySelector?.(":scope > .pane-header") : null;
        const hdrOff = info.vertical && hdrEl && ocAe2Visible(hdrEl) ? Math.min(36, Math.max(18, ocPaneBaseRect(guide, hdrEl)[3] || 22)) : 0;
        const spanAlong = info.vertical ? pr[3] : pr[2];
        let side = "center";
        if (spanAlong >= 72) {
          if (info.vertical) {
            const bt = pr[1] + hdrOff, bh = Math.max(1, pr[1] + pr[3] - bt);
            const fy = (y - bt) / bh;
            side = fy < 0.26 ? "top" : fy > 0.74 ? "bottom" : "center";
          } else {
            const fx = (x - pr[0]) / Math.max(1, pr[2]);
            side = fx < 0.26 ? "left" : fx > 0.74 ? "right" : "center";
          }
        }
        const targetViewId = visDescs[idx]?.id;
        const selfPane = kind === "view" && targetViewId === guide.dragId;
        if (side !== "center" && !selfPane && ocAe2CanSection(guide, vc.id)) {
          const first = side === "top" || side === "left";
          const before = first ? targetViewId : visDescs[idx + 1]?.id;
          if (ocAe2SectionNoop(guide, vc, visDescs, before)) return { type: "ae14-noop" };
          const lbl = OC_AE2_SPLIT_LABEL[side];
          const liveSplit = { kind: "pane", existingEl: innerPane, hostEl: paneEl, baseRect: pr, side, label: lbl };
          return { type: "ae-section", location, containerId: vc.id, beforeViewId: before, rect: ocAe2Half(pr, side), side, label: lbl, liveSplit };
        }
        // 拖到自己身上：什么都不会变，不给预览
        if (selfPane) return { type: "ae14-noop" };
        // 中间：叠成这一块的一个标签
        const pt = guide.makePartTarget(location, partRect, partEl);
        if (pt) return { ...pt, rect: spanAlong >= 72 ? pr : cBase, label: "\u53E0\u653E\u4E3A\u6807\u7B7E" };
        return void 0;
      }
    }
    const pt = guide.makePartTarget(location, partRect, partEl);
    if (pt) return { ...pt, label: "\u53E0\u653E\u4E3A\u6807\u7B7E" };
    if (kind === "editor") {
      const g = ocAe2InsertGroupPreview(guide, location);
      return g;
    }
    return void 0;
  }
  return void 0;
}
// 普通页面（设置页等不能变成视图的）拖到侧栏/面板上：放到编辑区靠这一侧，整高/整宽
function ocAe2InsertGroupPreview(guide, location) {
  const side = ocAe2PartSide(guide, location);
  const partEl = guide.partElement(location);
  const rect = partEl ? ocAe2Rect(partEl) : void 0;
  if (!rect) return void 0;
  const lbl = "\u653E\u5230\u7F16\u8F91\u533A" + { top: "\u6700\u4E0A\u65B9", bottom: "\u6700\u4E0B\u65B9", left: "\u6700\u5DE6\u4FA7", right: "\u6700\u53F3\u4FA7" }[side];
  const editorPart = guide.doc?.querySelector?.(".monaco-workbench .part.editor");
  const edContent = editorPart?.querySelector?.(":scope > .content") ?? editorPart;
  const liveSplit = edContent && ocAe2Visible(editorPart) ? { kind: "group", existingEl: edContent, hostEl: editorPart, baseRect: ocPaneBaseRect(guide, edContent), side, label: lbl } : void 0;
  return { type: "ae-gap-editor", rootSide: side, rect, label: lbl, liveSplit };
}
// AllDe ae-fix8（2026-11-22）：标签栏/图标栏 = 纯插入目标（白线）；窗口放进去变成图标按钮
var OC_AE8_LINE = 3;
var OC_AE8_PART_TITLE_SEL = ".part.activitybar, .part.sidebar > .title, .part.panel > .title, .part.auxiliarybar > .title, .part.sidebar > .header-or-footer, .part.panel > .header-or-footer, .part.auxiliarybar > .header-or-footer";
// dock-fix2: 外沿格子的图标排/标题行和侧栏/面板/右侧栏的图标排/标题行是同一种东西（同一个判定、同一个白线、同一个放下）
var OC_DOCK_CELL_STRIP_SEL = ".oc-ae9-edge[data-oc-ae14-cell] > .oc-dock-host-tabs, .oc-ae9-edge[data-oc-ae14-cell] > .oc-dock-host-title";
var OC_AE8_STRIP_SEL = ".composite-bar, .editor-group-container > .title, " + OC_AE8_PART_TITLE_SEL + ", " + OC_DOCK_CELL_STRIP_SEL;
// dock-fix2（2026-11-23）：所有「一排窗口图标」只有一套：侧栏/面板/右侧栏/活动栏的图标排（.composite-bar）和外沿格子的图标排
// （.oc-dock-host-tabs）用同一个判定（ocDockStripTarget）、同一个白线、同一个放下（ocDockStripDock）。
// 以前格子的图标排不算图标排，整个格子只给一个蓝框（右侧外沿格子和左侧栏看起来不一样）；同一排里拖图标只会「打开」不会换位置。
// 返回 false = 不在任何图标排上；undefined = 在图标排上但这次拖的东西放不进来；ae14-noop = 放下也不会有变化（不显示预览）
function ocDockStripTarget(guide, hit, x, y, kind) {
  let strip, host, loc, cell;
  const cellEl = hit.closest(".oc-ae9-edge[data-oc-ae14-cell]");
  if (cellEl && hit.closest(OC_DOCK_CELL_STRIP_SEL)) {
    cell = ocAe14CellById(Number(cellEl.dataset.ocAe14Cell));
    if (!cell?.tabs) return false;
    strip = cell.tabs;
    host = cell.tabs;
  } else {
    const bar = hit.closest(".composite-bar");
    const titleRow = bar ? void 0 : hit.closest(OC_AE8_PART_TITLE_SEL);
    if (!bar && !titleRow) return false;
    host = bar ?? titleRow;
    const partEl0 = host.closest(".part.sidebar, .part.panel, .part.auxiliarybar");
    loc = partEl0 ? guide.partLocation(partEl0) : 0;
    if (loc === void 0) return void 0;
    strip = bar ?? [...host.querySelectorAll(".composite-bar")].find(ocAe2Visible);
  }
  const id = guide.dragId;
  if (cell) {
    if (!ocAe9Allowed(guide, kind, id)) return { type: "ae14-noop", cell: cell.id };
  } else if (kind === "editor") {
    if (!ocAe2EditorDockable(guide)) return void 0;
  } else if (kind === "dom") {
    if (!globalThis.__ocDomDockDrag) return void 0;
  } else if (kind !== "view" && kind !== "composite") return void 0;
  const ents = ocDockStripEntries(guide, strip, cell);
  const items = ents.map((en) => en.el);
  const vertical = items.length > 1 ? Math.abs(ocNaturalBox(items[1]).top - ocNaturalBox(items[0]).top) > 4 : !!host.closest(".part.activitybar");
  const subj = ocDockStripSubject(guide, kind, id);
  let sameIdx = -1;
  if (subj) {
    const cur = ents.findIndex((en) => en.id === subj);
    const here = cell ? cur >= 0 : cur >= 0 && guide.viewDescriptorService.getViewContainerLocation(guide.viewDescriptorService.getViewContainerById(subj)) === loc && !OC_AE9_EDGES.has(subj);
    if (here) sameIdx = cur;
  }
  const stripEl = strip ?? host;
  const rs = ocResolveStripSlot(guide, { stripKind: cell ? "cell-strip" : "composite-strip", stripEl, clipEl: host, items, vertical, x, y, sameStripFromIdx: sameIdx });
  const ai = rs.applyIndex;
  return { type: "ae-strip", location: loc, cell: cell?.id, index: ai, slot: rs.slot, beforeId: ents[ai]?.id, afterId: ai > 0 ? ents[ai - 1]?.id : void 0, rect: rs.barRect, liveStrip: rs.liveStrip, noop: sameIdx >= 0 && rs.slot === sameIdx };
}
// 这一排里的图标（DOM 顺序）和它们对应的视图组 id
function ocDockStripEntries(guide, strip, cell) {
  if (cell) {
    const tabs = [...cell.tabs.children];
    return cell.items.map((r) => ({ id: r.containerId, el: tabs.find((t) => t.dataset.ocAe14Cid === r.containerId) })).filter((en) => en.el && ocAe2Visible(en.el));
  }
  if (!strip) return [];
  const byEl = /* @__PURE__ */ new Map();
  let owner;
  for (const b of globalThis.__ocPaneCompositeBars ?? []) {
    const ab = b?.compositeBar?.compositeSwitcherBar;
    const dn = ab?.domNode;
    if (!dn || !(strip === dn || strip.contains(dn))) continue;
    owner = b;
    for (const vi of ab.viewItems ?? []) {
      const el = vi?.element;
      const aid = vi?.action?.id ?? vi?._action?.id;
      if (el && aid) byEl.set(el, aid);
    }
  }
  const els = [...strip.querySelectorAll(".action-item")].filter((li) => ocAe2Visible(li) && !/overflow|additional/i.test(li.className) && !li.querySelector(".codicon-more, .codicon-ellipsis"));
  const out = els.map((el) => ({ el, id: byEl.get(el) }));
  if (out.some((en) => !en.id) && owner) {
    try {
      const ids = owner.getPaneCompositeIds?.() ?? [];
      const vis = ids.filter((cid) => !globalThis.__ocPagedContainers?.has(cid));
      if (vis.length === out.length) out.forEach((en, i) => en.id ??= vis[i]);
    } catch {
    }
  }
  return out;
}
// 这次拖动整体搬的是哪个视图组（拖单个视图、它所在的组里只有它自己时 = 那个组）；会被拆出来的视图返回 undefined
function ocDockStripSubject(guide, kind, id) {
  const vds = guide.viewDescriptorService;
  try {
    if (kind === "composite") return id;
    if (kind === "view") {
      const own = vds.getViewContainerByViewId(id);
      if (!own) return void 0;
      const n = vds.getViewContainerModel(own)?.visibleViewDescriptors?.length ?? 0;
      const d = vds.getViewDescriptorById(id);
      return n <= 1 || d?.canMoveView === false ? own.id : void 0;
    }
  } catch {
  }
  return void 0;
}
// 图标排里按 id 摆位置（beforeId 前面，或 afterId 后面）；新放进来的视图组要过一会儿才出现在图标排里，等它出现再摆
function ocDockBarPlace(guide, loc, cid, beforeId, afterId) {
  if (!cid || beforeId === void 0 && afterId === void 0) return;
  let tries = 0;
  const run = () => {
    let seen = false;
    for (const b of globalThis.__ocPaneCompositeBars ?? []) {
      const cb = b?.compositeBar;
      if (b?.location !== loc || !cb) continue;
      let ids = [];
      try {
        ids = (cb.getCompositeBarItems?.() ?? []).map((i) => i.id);
      } catch {
      }
      if (!ids.includes(cid)) continue;
      seen = true;
      try {
        if (beforeId && beforeId !== cid && ids.includes(beforeId)) cb.move(cid, beforeId, true);
        else if (afterId && afterId !== cid && ids.includes(afterId)) cb.move(cid, afterId, false);
      } catch (error) {
        guide.logService?.warn?.("[AllDe] strip reorder failed " + cid, error);
      }
    }
    if (!seen && ++tries < 20) setTimeout(run, 60);
  };
  run();
}
// 外沿格子里换图标顺序（同一个宿主里的窗口）
function ocDockHostMoveItem(guide, host, rec, index) {
  const from = host.items.indexOf(rec);
  if (from < 0) return;
  let to = Math.max(0, Math.min(index, host.items.length));
  if (from < to) to--;
  if (to !== from) {
    host.items.splice(from, 1);
    host.items.splice(to, 0, rec);
  }
  ocDockHostActivate(guide, host, rec);
  guide.logService?.info?.("[AllDe] strip reorder cell " + host.id + " " + rec.containerId + " " + from + "->" + to);
}
// 放进图标排：格子和区域同一个入口
function ocDockStripDock(guide, target, kind, id) {
  const vds = guide.viewDescriptorService;
  if (target.cell !== void 0) {
    const cell = ocAe14CellById(target.cell);
    if (!cell) return;
    const subj = ocDockStripSubject(guide, kind, id);
    const rec = subj ? cell.items.find((r) => r.containerId === subj) : void 0;
    if (rec) {
      ocDockHostMoveItem(guide, cell, rec, target.index);
      return;
    }
    const edge = { side: cell.side, size: 0, into: cell, index: target.index };
    if (kind === "dom") {
      guide.ocDomToEdge(edge);
      return;
    }
    let d;
    try {
      if (kind === "editor") d = guide.draggedEditor();
    } catch {
    }
    ocAe9EdgeDrop(guide, edge, kind, id, d).catch((error) => guide.logService?.warn?.("[AllDe] cell strip drop failed", error));
    guide.logService?.info?.("[AllDe] strip dock " + kind + " " + id + " -> cell " + cell.id + "@" + target.index);
    return;
  }
  const loc = target.location, idx = target.index;
  let cid = ocDockStripSubject(guide, kind, id);
  if (cid) {
    const vc = vds.getViewContainerById(cid);
    if (!vc) return;
    if (OC_AE9_EDGES.has(cid)) {
      try {
        ocAe9Undock(guide, cid);
      } catch {
      }
    }
    try {
      ocSetContainerPaged(vc.id, false);
    } catch {
    }
    if (vds.getViewContainerLocation(vc) !== loc) vds.moveViewContainerToLocation(vc, loc, idx, "dnd");
    guide.viewsService.openViewContainer(vc.id, true).catch(() => void 0);
  } else {
    cid = ocDockViewToOwnTab(guide, id, loc);
  }
  ocDockBarPlace(guide, loc, cid, target.beforeId, target.afterId);
  guide.logService?.info?.("[AllDe] strip dock " + kind + " " + id + " -> " + (cid ?? "?") + " loc" + loc + "@" + idx);
}
// 视图单独成为这块区域里的一个图标（它所在的组里还有别的视图时把它拆出来，同一块区域里也一样）
function ocDockViewToOwnTab(guide, viewId, loc) {
  const vds = guide.viewDescriptorService;
  const desc = vds.getViewDescriptorById(viewId);
  if (!desc) return void 0;
  const own = vds.getViewContainerByViewId(viewId);
  if (own) ocSetContainerPaged(own.id, false);
  const n = own ? vds.getViewContainerModel(own)?.visibleViewDescriptors?.length ?? 0 : 0;
  if (own && (n <= 1 || desc.canMoveView === false)) {
    guide.moveContainerToLocationAndOpen(own.id, loc);
    return own.id;
  }
  // 原来的那个组还空着、就在这块区域里：回到它（原来的图标和名字），否则新开一个
  let def;
  try {
    def = vds.getDefaultContainerById?.(viewId);
  } catch {
  }
  try {
    if (def && def.id !== own?.id && vds.getViewContainerLocation(def) === loc && !(vds.getViewContainerModel(def)?.visibleViewDescriptors?.length)) vds.moveViewsToContainer([desc], def, void 0, "dnd");
    else vds.moveViewToLocation(desc, loc, "dnd");
  } catch (error) {
    guide.logService?.warn?.("[AllDe] view to own tab failed " + viewId, error);
  }
  ocSetViewVisibleInContainer(vds, viewId, true);
  const cid = vds.getViewContainerByViewId(viewId)?.id;
  if (cid) guide.viewsService.openViewContainer(cid, true).catch(() => void 0);
  guide.viewsService.openView(viewId, true).catch(() => void 0);
  return cid;
}
// AllDe ae-fix4: 面板放到上/下并两端通栏。底层布局在面板已在顶部时再改「两端对齐」会把面板挤到编辑区右边，
// 所以先在底部设好两端对齐，再移到目标位置（实测：两端对齐状态下移到顶部是整宽的）
// ae-fix5: 去最下方时，面板若已在底部/顶部而对齐不是两端对齐，直接改对齐会让面板跑到右边竖排；
// 改为「改两端对齐 → 移到顶部 → 移回底部」重新摆放，并记下原来的面板高度、移完后还原
// ae-fix6: 去顶部也走同一顺序（改两端对齐→顶部→底部→顶部），并可指定要还原的高度
function ocAe5PanelHeight(ls) {
  try {
    const pp = ls.getPanelPosition?.();
    if ((pp === 2 || pp === 3) && ls.isVisible?.("workbench.parts.panel") !== false) {
      const h = ls.getSize?.("workbench.parts.panel")?.height;
      if (h && h >= 80) return h;
    }
  } catch {
  }
  return void 0;
}
function ocAe5RestoreHeight(ls, h) {
  if (!h) return;
  const fix = () => {
    try {
      if (ls.getPanelPosition?.() !== 2 && ls.getPanelPosition?.() !== 3) return;
      if (ls.isVisible?.("workbench.parts.panel") === false) return;
      const cur = ls.getSize?.("workbench.parts.panel");
      if (cur && Math.abs(cur.height - h) > 2) ls.setSize("workbench.parts.panel", { width: cur.width, height: h });
    } catch {
    }
  };
  fix();
  setTimeout(fix, 120);
  setTimeout(fix, 450);
  setTimeout(fix, 900);
}
// 拖动数据里可能同时带着「当前选中的页面」和「真正拖动的标签」：不是多选拖动时只保留真正拖动的那个
function ocAe3PickDragged(guide, ids) {
  if (!ids || !ids.length || guide.ocDragTabMulti || !guide.ocDragTabName) return ids;
  const name = guide.ocDragTabName;
  const named = (ed) => {
    try {
      return ed?.getName?.() === name;
    } catch {
      return false;
    }
  };
  const hit = ids.find((i) => named(i.editor));
  if (hit) return [hit];
  // 拖动数据里只有当前选中的页面、没有真正按住的那个标签：到同一分组（再到所有分组）里按标签名找回它
  try {
    const groups = guide.editorGroupsService.getGroups(1);
    const first = guide.editorGroupsService.getGroup(ids[0].groupId);
    for (const g of first ? [first, ...groups.filter((x) => x !== first)] : groups) {
      const ed = g.editors.find(named);
      if (ed) return [{ groupId: g.id, editor: ed }];
    }
  } catch {
  }
  return ids;
}
function ocAe3PaneOrder(guide, vc, viewEls) {
  let model = [];
  try {
    model = guide.viewDescriptorService.getViewContainerModel(vc).visibleViewDescriptors;
  } catch {
  }
  try {
    const vpc = guide.viewsService.getActiveViewPaneContainerWithId?.(vc.id) ?? guide.viewsService.getViewPaneContainer?.(vc.id);
    const panes = vpc?.panes ?? [];
    if (panes.length) {
      const out = viewEls.map((el) => {
        const pane = panes.find((p) => p?.element && el.contains(p.element));
        return pane ? { id: pane.id } : void 0;
      });
      if (out.every(Boolean)) return out;
    }
  } catch {
  }
  return model;
}
function ocAe3TrackGroup(guide, g) {
  if (!g) return;
  (guide.ocAe3Groups ??= /* @__PURE__ */ new Set()).add(g.id);
}
function ocAe3Relayout(guide) {
  const run = () => {
    if (guide.dragKind) return;
    try {
      guide.layoutService.layout?.();
    } catch {
    }
    try {
      guide.ocReclaimEmptySlots?.();
    } catch {
    }
    for (const rec of OC_PART_PAGES.values()) {
      try {
        ocLayoutPartRec(rec, void 0, true);
      } catch {
      }
    }
  };
  setTimeout(run, 0);
  setTimeout(run, 300);
  setTimeout(() => {
    try {
      if (!guide.dragKind) guide.hideEmptyParts?.();
    } catch {
    }
    run();
  }, 700);
}
function ocAe3SweepGroups(guide) {
  const svc = guide.editorGroupsService;
  const ids = guide.ocAe3Groups;
  if (!ids || !ids.size) return false;
  let changed = false;
  for (const gid of [...ids]) {
    try {
      const g = svc.getGroup(gid);
      if (!g) {
        ids.delete(gid);
        continue;
      }
      if (g.isEmpty && !g.isLocked && svc.count > 1) {
        svc.removeGroup(g);
        ids.delete(gid);
        changed = true;
      }
    } catch {
    }
  }
  return changed;
}
function ocAe3EnsureCloseWatch(guide) {
  if (guide.ocAe3CloseWatch) return;
  guide.ocAe3CloseWatch = true;
  const ev = guide.editorService?.onDidCloseEditor;
  if (typeof ev !== "function") return;
  guide._register(ev.call(guide.editorService, (e) => {
    setTimeout(() => {
      const ed = e?.editor;
      // 整块区域做成的页面被关掉：一定放回原处（不依赖输入对象的销毁事件）
      try {
        if (ed instanceof AllDeViewEditorInput && ed.partId) {
          const rec = OC_PART_PAGES.get(ed.partId);
          const still = guide.editorGroupsService.getGroups(1).some((g) => g.contains?.(ed));
          if (rec && !still) {
            ocRestorePartRec(rec);
            guide.logService?.info?.("[AllDe] ae3 part page closed, restored " + ed.partId);
          }
        }
      } catch (error) {
        guide.logService?.warn?.("[AllDe] ae3 restore on close failed", error);
      }
      // 宿主页面（搬进页面的窗口）被关掉：窗口放回原处（同一个实例）
      try {
        if (ed instanceof AllDeViewEditorInput && ed.hostCid) {
          const rec = OC_AE9_EDGES.get(ed.hostCid);
          if (rec && rec.page && rec.input === ed && !ocAe12EditorOpen(guide, ed)) ocDockReturnHome(guide, ed.hostCid);
        }
      } catch (error) {
        guide.logService?.warn?.("[AllDe] page host return failed", error);
      }
      const swept = ocAe3SweepGroups(guide);
      if (swept || ed instanceof AllDeViewEditorInput) ocAe3Relayout(guide);
    }, 30);
  }));
}

function ocAe7Win(guide) {
  if (guide.dragKind !== "editor") return void 0;
  if (guide.ocAe7W !== void 0) return guide.ocAe7W || void 0;
  let w = null;
  try {
    const d = guide.draggedEditor();
    w = d ? ocAe7WinOf(guide, d.editor) ?? null : null;
    if (w || !guide.ocAe7Logged) guide.logService?.info?.("[AllDe] ae7 drag page " + (d?.editor?.typeId ?? "?") + " -> " + (w ? w.how + " " + w.id : "none"));
    guide.ocAe7Logged = true;
  } catch (error) {
    guide.logService?.warn?.("[AllDe] ae7 win failed", error);
    w = null;
  }
  // 只缓存成功结果：拖动刚开始时拖动数据可能还没准备好，下一次 dragover 再判断
  if (w) guide.ocAe7W = w;
  return w || void 0;
}
function ocAe7WinOf(guide, editor) {
  if (!editor) return void 0;
  const vds = guide.viewDescriptorService;
  if (editor instanceof AllDeViewEditorInput) {
    if (editor.hostCid) return { how: "host", kind: "composite", id: editor.hostCid };
    if (editor.partId) {
      const loc = OC_PART_IDS.indexOf(editor.partId);
      let cid;
      try {
        cid = guide.viewsService.getVisibleViewContainer?.(loc)?.id;
      } catch {
      }
      if (!cid) {
        try {
          cid = vds.getViewContainersByLocation(loc).find((c) => vds.getViewContainerModel(c).visibleViewDescriptors.length > 0)?.id;
        } catch {
        }
      }
      return cid ? { how: "part", kind: "composite", id: cid, partId: editor.partId } : void 0;
    }
    if (editor.containerId) return { how: "container", kind: "composite", id: editor.containerId };
    if (editor.viewId && !String(editor.viewId).startsWith("container:")) return { how: "view", kind: "view", id: editor.viewId };
    return void 0;
  }
  if (editor instanceof ChatEditorInput) return { how: "chat", kind: "view", id: ChatViewId };
  if (editor.typeId === "workbench.editors.terminal") return { how: "terminal", kind: "view", id: "terminal" };
  if (editor instanceof WebviewInput && editor.webview) return { how: "webview", kind: "view", id: "allde.pageDock.__new" };
  if (ocIsTextDockable(editor)) return { how: "text", kind: "view", id: "allde.pageDock.__new" };
  if (ocPaneDockable(editor)) return { how: "pane", kind: "view", id: "allde.pageDock.__new" };
  return void 0;
}
async function ocAe7ToWindow(guide, d, location, reqIndex) {
  const { source, editor } = d;
  const w = ocAe7WinOf(guide, editor);
  if (!w) return void 0;
  const settle = (ms) => new Promise((r) => setTimeout(r, ms));
  guide.logService?.info?.("[AllDe] ae7 page -> window " + w.how + " " + w.id + " loc" + location);
  switch (w.how) {
    case "host": {
      // 宿主页面：先把窗口从页面里拿出来（不回原处），再关掉页面，按落点重新放
      ocAe9Undock(guide, w.id, { keepPage: true });
      await source.closeEditor(editor, { preserveFocus: true });
      await settle(60);
      return { kind: "composite", id: w.id };
    }
    case "part": {
      // 整块区域做成的页面：关掉页面，区域回到原位，再按落点搬它当前的容器
      ocClosePartPage(guide, w.partId);
      await settle(80);
      return { kind: "composite", id: w.id };
    }
    case "container":
    case "view": {
      await source.closeEditor(editor, { preserveFocus: true });
      await settle(60);
      return { kind: w.kind, id: w.id };
    }
    case "chat": {
      // 聊天页：用自带的「移到侧栏」把这段会话放回对话视图（会话、输入内容原样保留）
      try {
        guide.editorGroupsService.activateGroup(source);
      } catch {
      }
      await source.openEditor(editor, { preserveFocus: false });
      await guide.commandService.executeCommand("workbench.action.chat.openInSidebar");
      await settle(80);
      return { kind: "view", id: ChatViewId };
    }
    case "terminal": {
      // 终端页：用自带的「移到终端面板」（同一个进程），不触发我们关页面时的放回逻辑
      editor.ocAe3Returning = true;
      try {
        guide.editorGroupsService.activateGroup(source);
      } catch {
      }
      await source.openEditor(editor, { preserveFocus: false });
      await guide.commandService.executeCommand("workbench.action.terminal.moveToTerminalPanel");
      try {
        guide.layoutService.setPartHidden(false, "workbench.parts.panel");
      } catch {
      }
      await settle(80);
      return { kind: "view", id: "terminal" };
    }
    default: {
      if (reqIndex !== void 0) OC_DOCK_STATE.reqIndex = reqIndex;
      const before = new Set(OC_PAGE_DOCK.keys());
      if (w.how === "pane") await ocDockPaneToLocation(guide, source, editor, location);
      else await ocDockPageToLocation(guide, source, editor, location);
      OC_DOCK_STATE.reqIndex = void 0;
      for (const k of OC_PAGE_DOCK.keys()) if (!before.has(k)) return { kind: "view", id: k };
      return void 0;
    }
  }
}
// 其他页面（MCP、设置等普通编辑器页面）：停靠窗口里直接放这个页面本身的编辑器（同一个页面对象，状态不丢）；拖回编辑区就重新作为页面打开
function ocPaneDockable(editor) {
  try {
    if (!editor || editor instanceof WebviewInput || editor instanceof AllDeViewEditorInput || editor instanceof ChatEditorInput) return false;
    if (editor.primary || editor.secondary || editor.modified || editor.original) return false;
    if (editor.typeId === "workbench.editors.terminal") return false;
    return !!Registry.as(EditorExtensions.EditorPane).getEditorPane(editor);
  } catch (error) {
    OC_PAGE_DOCK_GUIDE?.logService?.warn?.("[AllDe] ae7 pane check failed", error);
    return false;
  }
}
var OC_PANE_DOCK_VIEW_CLASS;
var OC_PANE_DOCK_MIN_W = 0; // AllDe ae-fix23: 按实际宽度排版，不再按 560 排版后截掉
function ocPaneDockViewClass() {
  if (OC_PANE_DOCK_VIEW_CLASS) return OC_PANE_DOCK_VIEW_CLASS;
  OC_PANE_DOCK_VIEW_CLASS = class AllDePaneDockView extends ViewPane {
    renderBody(container) {
      super.renderBody(container);
      const host = container.ownerDocument.createElement("div");
      host.className = "oc-pane-dock-host";
      // 窄停靠栏里放宽页面时可左右滚动（页面按至少 OC_PANE_DOCK_MIN_W 宽排版，内容不被截掉）
      host.style.cssText = "width:100%;height:100%;position:relative;overflow-x:auto;overflow-y:hidden;";
      container.appendChild(host);
      this.ocHost = host;
      this.ocMount();
    }
    ocMount() {
      const entry = OC_PAGE_DOCK.get(this.id);
      if (!entry || this.ocPane || !this.ocHost || entry.input.isDisposed?.()) return;
      try {
        const desc = Registry.as(EditorExtensions.EditorPane).getEditorPane(entry.input);
        const group = OC_PAGE_DOCK_GUIDE?.editorGroupsService?.activeGroup ?? OC_PAGE_DOCK_GUIDE?.editorGroupsService?.mainPart?.activeGroup;
        const pane = desc.instantiate(this.instantiationService, group);
        this.ocPane = pane;
        pane.create(this.ocHost);
        try {
          pane.getContainer?.()?.classList?.add?.("editor-instance");
        } catch {
        }
        pane.setVisible(true);
        Promise.resolve(pane.setInput(entry.input, void 0, {}, OcCancellationToken.None)).then(() => this.ocLayout(), (error) => {
          OC_PAGE_DOCK_GUIDE?.logService?.warn?.("[AllDe] pane dock setInput failed", error);
        });
      } catch (error) {
        OC_PAGE_DOCK_GUIDE?.logService?.warn?.("[AllDe] pane dock mount failed", error);
        this.ocHost.textContent = "\u8FD9\u4E2A\u9875\u9762\u65E0\u6CD5\u5728\u8FD9\u91CC\u663E\u793A\uFF1A" + (error?.message ?? error);
      }
    }
    ocLayout() {
      try {
        if (this.ocPane && this.ocLastSize) {
          const w = Math.max(this.ocLastSize.width, OC_PANE_DOCK_MIN_W);
          const h = this.ocLastSize.height - (w > this.ocLastSize.width ? 10 : 0);
          const c = this.ocPane.getContainer?.();
          if (c) Object.assign(c.style, { width: w + "px", height: h + "px" });
          this.ocPane.layout(new OcDimension(w, h));
        }
      } catch {
      }
    }
    layoutBody(height, width2) {
      super.layoutBody(height, width2);
      this.ocLastSize = { height, width: width2 };
      this.ocLayout();
    }
    focus() {
      super.focus();
      try {
        this.ocPane?.focus?.();
      } catch {
      }
    }
    dispose() {
      try {
        this.ocPane?.clearInput?.();
      } catch {
      }
      try {
        this.ocPane?.dispose?.();
      } catch {
      }
      this.ocPane = void 0;
      super.dispose();
    }
  };
  return OC_PANE_DOCK_VIEW_CLASS;
}
async function ocDockPaneToLocation(guide, source, editor, location) {
  const n = "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  const viewId = "allde.pageDock." + n, containerId = "allde.pageDockC." + n;
  const name = editor.getName() || "\u9875\u9762";
  // 关掉标签但保住页面对象（停靠窗口继续用同一个对象）
  const disp = editor.dispose;
  editor.dispose = () => {
  };
  try {
    await source.closeEditor(editor, { preserveFocus: true });
  } finally {
    editor.dispose = disp;
  }
  if (editor.isDisposed?.()) return;
  OC_PAGE_DOCK.set(viewId, { kind: "pane", input: editor, containerId, name });
  const title = { value: name, original: name };
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.registerViewContainer({
    id: containerId,
    title,
    icon: ocPageDockIcon(editor, name),
    ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [containerId, { mergeViewWithContainerWhenSingleView: true }]),
    storageId: containerId,
    hideIfEmpty: true,
    order: 1e3,
    requestedIndex: ocAeTakeReqIndex()
  }, location);
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id: viewId,
    name: title,
    containerIcon: ocPageDockIcon(editor, name),
    ctorDescriptor: new SyncDescriptor(ocPaneDockViewClass()),
    canToggleVisibility: false,
    canMoveView: true,
    weight: 100,
    order: 1
  }], container);
  guide.logService?.info?.("[AllDe] pane dock " + (editor.typeId ?? "") + " -> loc" + location);
  await guide.viewsService.openView(viewId, true);
}
async function ocUndockPane(guide, viewId, entry, group2) {
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.get(entry.containerId);
  const descriptor = guide.viewDescriptorService.getViewDescriptorById(viewId);
  try {
    if (descriptor && container) Registry.as(Extensions13.ViewsRegistry).deregisterViews([descriptor], container);
    if (container) containers.deregisterViewContainer(container);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] pane undock cleanup failed", error);
  }
  guide.logService?.info?.("[AllDe] pane undock " + (entry.input?.typeId ?? ""));
  if (entry.input?.isDisposed?.()) return false;
  await guide.editorService.openEditor(entry.input, { pinned: true }, group2);
  return true;
}
registerWorkbenchContribution2(AllDeAeDockGuide.ID, AllDeAeDockGuide, WorkbenchPhase.AfterRestored);

// AllDe ae-dock-step05: 网页类页面（任务、MCP、模型提供商等扩展页面）可停靠进侧栏、右侧栏或底部面板。
var OC_PAGE_DOCK = /* @__PURE__ */ new Map();
// AllDe ae-fix23: 页面停靠/取消停靠时，顶部页面按钮跟着更新
{
  const ocSet = OC_PAGE_DOCK.set.bind(OC_PAGE_DOCK), ocDel = OC_PAGE_DOCK.delete.bind(OC_PAGE_DOCK);
  const ocRefresh = () => setTimeout(() => { try { ocPageToggleController?.update(); } catch {} }, 0);
  OC_PAGE_DOCK.set = (k, v) => { const r = ocSet(k, v); ocRefresh(); return r; };
  OC_PAGE_DOCK.delete = (k) => { const r = ocDel(k); ocRefresh(); return r; };
}
// 顶部页面按钮关闭一个已停靠的页面：移除这个窗口并关掉页面
function ocPageDockClose(viewId) {
  const entry = OC_PAGE_DOCK.get(viewId);
  if (!entry) return;
  const guide = OC_PAGE_DOCK_GUIDE;
  if (guide) {
    const vds = guide.viewDescriptorService;
    const hosted = ocAe10Rec(viewId, vds) ?? OC_AE9_EDGES.get(entry.containerId);
    const owner = hosted && vds.getViewContainerById(hosted.containerId);
    // A grid cell can hold several records, and a record can hold several views.
    // Release this record only if this page is its last view; undock removes an empty grid cell.
    if (hosted && (!owner || !vds.getViewContainerModel(owner).allViewDescriptors.some(v => v.id !== viewId))) {
      ocAe9Undock(guide, hosted.containerId);
      OC_DOCK_HOMES.delete(hosted.containerId);
    }
  }
  OC_PAGE_DOCK.delete(viewId);
  try { entry.input?.webview?.release?.(entry.owner); } catch {}
  try {
    const containers = Registry.as(Extensions13.ViewContainersRegistry);
    const container = containers.get(entry.containerId);
    const descriptor = guide?.viewDescriptorService?.getViewDescriptorById(viewId);
    if (descriptor && container) Registry.as(Extensions13.ViewsRegistry).deregisterViews([descriptor], container);
    if (container && !guide?.viewDescriptorService?.getViewContainerModel(container)?.allViewDescriptors.length) containers.deregisterViewContainer(container);
  } catch (error) {
    guide?.logService?.warn?.("[AllDe] page dock close failed", error);
  }
  try { entry.ref?.dispose?.(); } catch {}
  try { if (!entry.input?.isDisposed?.()) entry.input?.dispose?.(); } catch {}
}
var OC_PAGE_DOCK_VIEW_CLASS;
function ocPageDockViewClass() {
  if (OC_PAGE_DOCK_VIEW_CLASS) return OC_PAGE_DOCK_VIEW_CLASS;
  OC_PAGE_DOCK_VIEW_CLASS = class AllDePageDockView extends ViewPane {
    renderBody(container) {
      super.renderBody(container);
      const anchor = container.ownerDocument.createElement("div");
      anchor.className = "oc-page-dock-anchor";
      anchor.style.cssText = "width:100%;height:100%;";
      container.appendChild(anchor);
      this.ocAnchor = anchor;
      this._register(this.onDidChangeBodyVisibility((visible) => visible ? this.ocClaim() : this.ocRelease()));
      this.ocClaim();
    }
    ocEntry() {
      return OC_PAGE_DOCK.get(this.id);
    }
    ocClaim() {
      const entry = this.ocEntry();
      if (!entry || !this.ocAnchor || !this.ocAnchor.isConnected || !this.isBodyVisible()) return;
      try {
        const win = this.ocAnchor.ownerDocument.defaultView;
        entry.input.claim(this, win, this.scopedContextKeyService);
        entry.input.webview.setAnchorElement(this.ocAnchor, this.ocAnchor.closest(".part") ?? void 0);
        entry.owner = this;
      } catch {
      }
    }
    ocRelease() {
      const entry = this.ocEntry();
      try {
        entry?.input.webview?.release(this);
      } catch {
      }
    }
    layoutBody(height, width2) {
      super.layoutBody(height, width2);
      if (this.ocAnchor) this.ocAnchor.style.height = height + "px";
      if (this.ocAnchor && !this.ocAnchor.isConnected) return;
      this.ocClaim();
    }
    focus() {
      super.focus();
      try {
        this.ocEntry()?.input.webview?.focus();
      } catch {
      }
    }
    dispose() {
      this.ocRelease();
      super.dispose();
    }
  };
  return OC_PAGE_DOCK_VIEW_CLASS;
}
async function ocDockPageToLocation(guide, source, editor, location) {
  if (!(editor instanceof WebviewInput) || !editor.webview) {
    if (ocIsTextDockable(editor)) return ocDockTextToLocation(guide, source, editor, location);
    guide.notificationService?.info?.("\u76EE\u524D\u53EA\u6709\u7F51\u9875\u7C7B\u9875\u9762\uFF08\u4EFB\u52A1\u3001MCP\u3001\u6A21\u578B\u63D0\u4F9B\u5546\u7B49\uFF09\u80FD\u505C\u9760\u5230\u4FA7\u680F\u6216\u9762\u677F\uFF1B\u4EE3\u7801\u6587\u4EF6\u8BF7\u7528\u7F57\u76D8\u4E2D\u5FC3\u56DB\u8FB9\u62C6\u5206\u3002");
    return;
  }
  const n = Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  const viewId = `allde.pageDock.${n}`;
  const containerId = `allde.pageDockC.${n}`;
  const name = editor.getName() || "\u9875\u9762";
  // 关闭编辑器标签但保住网页本体（扩展那边的面板不会被销毁）
  editor.dispose = () => {
  };
  try {
    await source.closeEditor(editor, { preserveFocus: true });
  } finally {
    delete editor.dispose;
  }
  if (editor.isDisposed()) return;
  OC_PAGE_DOCK.set(viewId, { input: editor, containerId });
  const title = { value: name, original: name };
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.registerViewContainer({
    id: containerId,
    title,
    icon: ocPageDockIcon(editor, name),
    ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [containerId, { mergeViewWithContainerWhenSingleView: true }]),
    storageId: containerId,
    hideIfEmpty: true,
    order: 1e3,
    requestedIndex: ocAeTakeReqIndex()
  }, location);
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id: viewId,
    name: title,
    containerIcon: ocPageDockIcon(editor, name),
    ctorDescriptor: new SyncDescriptor(ocPageDockViewClass()),
    canToggleVisibility: false,
    canMoveView: true,
    weight: 100,
    order: 1
  }], container);
  await guide.viewsService.openView(viewId, true);
}
async function ocUndockPage(guide, viewId, group2) {
  const entry = OC_PAGE_DOCK.get(viewId);
  if (!entry) return false;
  OC_PAGE_DOCK.delete(viewId);
  if (entry.kind === "text") return ocUndockText(guide, viewId, entry, group2);
  if (entry.kind === "pane") return ocUndockPane(guide, viewId, entry, group2);
  try {
    entry.input.webview?.release(entry.owner);
  } catch {
  }
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.get(entry.containerId);
  const descriptor = guide.viewDescriptorService.getViewDescriptorById(viewId);
  try {
    if (descriptor && container) Registry.as(Extensions13.ViewsRegistry).deregisterViews([descriptor], container);
    if (container) containers.deregisterViewContainer(container);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] page undock cleanup failed", error);
  }
  await guide.editorService.openEditor(entry.input, { pinned: true }, group2);
  return true;
}
// AllDe text-dock: 普通代码/文本编辑器标签也能停靠进侧栏、底部面板、右侧栏：变成一个视图，里面是绑定同一文本模型的完整编辑器
// （同一个模型，编辑/未保存状态/语言功能都共用）；把这个视图拖回编辑区就重新打开原文件。停靠状态写入 localStorage，重载后恢复。
var OC_TEXT_DOCK_KEY = "allde.textDock.v1";
var OC_TEXT_DOCK_VIEW_CLASS;
var OC_TEXT_DOCK_TYPES = /^workbench\.editors\.(files\.fileEditorInput|untitledEditorInput|resourceEditorInput)$/;
function ocIsTextDockable(editor) {
  try {
    if (!editor || editor instanceof WebviewInput || editor instanceof AllDeViewEditorInput || editor instanceof ChatEditorInput) return false;
    if (editor.primary || editor.secondary || editor.modified || editor.original) return false;
    if (!OC_TEXT_DOCK_TYPES.test(String(editor.typeId ?? ""))) return false;
    if (editor.forceOpenAs === 2) return false;
    const r = editor.resource;
    return !!r && typeof r.scheme === "string";
  } catch {
    return false;
  }
}
function ocTextDockViewClass() {
  if (OC_TEXT_DOCK_VIEW_CLASS) return OC_TEXT_DOCK_VIEW_CLASS;
  OC_TEXT_DOCK_VIEW_CLASS = class AllDeTextDockView extends ViewPane {
    renderBody(container) {
      super.renderBody(container);
      const doc = container.ownerDocument;
      const host = doc.createElement("div");
      host.className = "oc-text-dock-host";
      host.style.cssText = "width:100%;height:100%;position:relative;overflow:hidden;";
      container.appendChild(host);
      this.ocHost = host;
      let opts = {};
      try {
        opts = { ...(this.configurationService.getValue("editor") ?? {}) };
      } catch {
      }
      let contributions = [];
      try {
        contributions = OcEditorExtensionsRegistry.getEditorContributions();
      } catch {
      }
      this.ocEditor = this._register(this.instantiationService.createInstance(OcCodeEditorWidget, host, { ...opts, automaticLayout: false, fixedOverflowWidgets: true }, { contributions, isSimpleWidget: false }));
      try {
        this._register(this.configurationService.onDidChangeConfiguration((e) => {
          if (e.affectsConfiguration("editor")) this.ocEditor?.updateOptions(this.configurationService.getValue("editor") ?? {});
        }));
      } catch {
      }
      // 停靠的编辑器不在编辑区里，Ctrl+S 由这里直接保存这个模型
      const onKey = (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === "s" || e.key === "S")) {
          e.preventDefault();
          e.stopPropagation();
          try {
            Promise.resolve(OC_PAGE_DOCK.get(this.id)?.ref?.object?.save?.()).catch(() => void 0);
          } catch {
          }
        }
      };
      host.addEventListener("keydown", onKey, true);
      this._register({ dispose: () => host.removeEventListener("keydown", onKey, true) });
      this.ocBind();
    }
    ocBind() {
      const entry = OC_PAGE_DOCK.get(this.id);
      if (!entry || !this.ocEditor) return;
      this.ocEntryRef = entry;
      const model = entry.ref?.object?.textEditorModel;
      if (!model) {
        if (entry.pending && !this.ocWaiting) {
          this.ocWaiting = true;
          entry.pending.then(() => {
            this.ocWaiting = false;
            if (!this.ocDisposed) this.ocBind();
          });
        } else if (entry.failed && this.ocHost) {
          this.ocHost.textContent = "\u6587\u4EF6\u65E0\u6CD5\u6253\u5F00\uFF1A" + entry.resource?.toString?.();
        }
        return;
      }
      if (this.ocEditor.getModel() === model) return;
      this.ocEditor.setModel(model);
      if (entry.viewState) {
        try {
          this.ocEditor.restoreViewState(entry.viewState);
        } catch {
        }
      }
      try {
        const m = entry.ref.object;
        if (typeof m.onDidChangeDirty === "function") this._register(m.onDidChangeDirty(() => this.ocTitle()));
      } catch {
      }
      this.ocTitle();
      if (this.ocLastSize) this.ocEditor.layout(this.ocLastSize);
    }
    ocTitle() {
      const entry = OC_PAGE_DOCK.get(this.id);
      if (!entry) return;
      try {
        const dirty = !!entry.ref?.object?.isDirty?.();
        this.updateTitle?.((dirty ? "\u25CF " : "") + entry.name);
      } catch {
      }
    }
    layoutBody(height, width2) {
      super.layoutBody(height, width2);
      this.ocLastSize = { height, width: width2 };
      try {
        this.ocEditor?.layout(this.ocLastSize);
      } catch {
      }
    }
    focus() {
      super.focus();
      try {
        this.ocEditor?.focus();
      } catch {
      }
    }
    dispose() {
      this.ocDisposed = true;
      try {
        const entry = OC_PAGE_DOCK.get(this.id) ?? this.ocEntryRef;
        const vs = this.ocEditor?.getModel() ? this.ocEditor.saveViewState() : void 0;
        if (entry && vs) entry.viewState = vs;
      } catch {
      }
      super.dispose();
    }
  };
  return OC_TEXT_DOCK_VIEW_CLASS;
}
function ocTextModelService(guide) {
  try {
    return guide.instantiationService?.invokeFunction?.((a) => a.get(OcTextModelService));
  } catch {
    return void 0;
  }
}
function ocRegisterTextDock(viewId, entry, location) {
  const title = { value: entry.name, original: entry.name };
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  let container = containers.get(entry.containerId);
  if (!container) {
    container = containers.registerViewContainer({
      id: entry.containerId,
      title,
      icon: Codicon.file ?? defaultViewIcon,
      ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [entry.containerId, { mergeViewWithContainerWhenSingleView: true }]),
      storageId: entry.containerId,
      hideIfEmpty: true,
      order: 1e3,
      requestedIndex: ocAeTakeReqIndex()
    }, location);
  }
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id: viewId,
    name: title,
    containerIcon: Codicon.file ?? defaultViewIcon,
    ctorDescriptor: new SyncDescriptor(ocTextDockViewClass()),
    canToggleVisibility: false,
    canMoveView: true,
    weight: 100,
    order: 1
  }], container);
}
async function ocDockTextToLocation(guide, source, editor, location) {
  const resource = editor.resource;
  try {
    if (source.activeEditor === editor && /binary/i.test(String(source.activeEditorPane?.getId?.() ?? ""))) {
      guide.notificationService?.info?.("\u4E8C\u8FDB\u5236\u6587\u4EF6\u4E0D\u80FD\u505C\u9760\u5230\u4FA7\u680F\u6216\u9762\u677F\u3002");
      return;
    }
  } catch {
  }
  const tms = ocTextModelService(guide);
  if (!tms) return;
  let ref;
  try {
    ref = await tms.createModelReference(resource);
  } catch (error) {
    guide.notificationService?.info?.("\u8FD9\u4E2A\u9875\u9762\u6CA1\u6709\u53EF\u505C\u9760\u7684\u6587\u672C\u5185\u5BB9\uFF1A" + (error?.message ?? error));
    return;
  }
  let viewState;
  try {
    if (source.activeEditor === editor) viewState = source.activeEditorPane?.getControl?.()?.saveViewState?.();
  } catch {
  }
  const name = editor.getName() || basename2(resource) || "\u6587\u4EF6";
  // 关掉标签但不弹「是否保存」：模型由停靠视图继续持有，未保存的修改原样保留
  const had = Object.prototype.hasOwnProperty.call(editor, "closeHandler");
  const prev = editor.closeHandler;
  editor.closeHandler = { showConfirm: () => false };
  let closed = false;
  try {
    closed = await source.closeEditor(editor, { preserveFocus: true });
  } catch (error) {
    guide.logService?.warn?.("[AllDe] text dock close failed", error);
  } finally {
    try {
      if (had) editor.closeHandler = prev;
      else delete editor.closeHandler;
    } catch {
    }
  }
  if (closed === false) {
    ref.dispose();
    return;
  }
  const n = "t" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
  const viewId = "allde.pageDock." + n;
  const entry = { kind: "text", resource, ref, name, viewState, location, containerId: "allde.pageDockC." + n };
  OC_PAGE_DOCK.set(viewId, entry);
  ocRegisterTextDock(viewId, entry, location);
  ocTextDockSave(guide);
  guide.logService?.info?.("[AllDe] text dock " + resource.toString() + " -> loc" + location);
  await guide.viewsService.openView(viewId, true);
}
async function ocUndockText(guide, viewId, entry, group2) {
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.get(entry.containerId);
  const descriptor = guide.viewDescriptorService.getViewDescriptorById(viewId);
  try {
    if (descriptor && container) Registry.as(Extensions13.ViewsRegistry).deregisterViews([descriptor], container);
    if (container) containers.deregisterViewContainer(container);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] text undock cleanup failed", error);
  }
  ocTextDockSave(guide);
  guide.logService?.info?.("[AllDe] text undock " + entry.resource?.toString?.());
  try {
    await guide.editorService.openEditor({ resource: entry.resource, options: { pinned: true, viewState: entry.viewState } }, group2);
  } finally {
    try {
      entry.ref?.dispose();
    } catch {
    }
  }
  return true;
}
function ocTextDockSave(guide) {
  try {
    const list = [];
    for (const [viewId, e] of OC_PAGE_DOCK) {
      if (e.kind !== "text") continue;
      try {
        const l = guide?.viewDescriptorService?.getViewLocationById(viewId);
        if (typeof l === "number") e.location = l;
      } catch {
      }
      list.push({ viewId, containerId: e.containerId, resource: e.resource.toString(), name: e.name, location: e.location ?? 0 });
    }
    globalThis.localStorage?.setItem(OC_TEXT_DOCK_KEY, JSON.stringify(list));
  } catch {
  }
}
function ocTextDockRestore(guide) {
  let list = [];
  try {
    list = JSON.parse(globalThis.localStorage?.getItem(OC_TEXT_DOCK_KEY) ?? "[]");
  } catch {
  }
  if (!Array.isArray(list)) list = [];
  const tms = ocTextModelService(guide);
  let n = 0;
  for (const rec of list) {
    if (!rec?.viewId || !rec.resource || !rec.containerId || OC_PAGE_DOCK.has(rec.viewId)) continue;
    let resource;
    try {
      resource = URI.parse(rec.resource);
    } catch {
      continue;
    }
    const entry = { kind: "text", resource, ref: void 0, name: rec.name || basename2(resource), containerId: rec.containerId, location: rec.location ?? 0 };
    entry.pending = tms ? tms.createModelReference(resource).then((r) => {
      entry.ref = r;
    }, (error) => {
      entry.failed = true;
      guide.logService?.warn?.("[AllDe] text dock restore failed " + rec.resource, error);
    }) : Promise.resolve();
    OC_PAGE_DOCK.set(rec.viewId, entry);
    try {
      ocRegisterTextDock(rec.viewId, entry, entry.location);
      n++;
    } catch (error) {
      OC_PAGE_DOCK.delete(rec.viewId);
      guide.logService?.warn?.("[AllDe] text dock re-register failed", error);
    }
  }
  if (n) guide.logService?.info?.("[AllDe] text dock restored " + n);
  const vds = guide.viewDescriptorService;
  for (const ev of [vds.onDidChangeContainerLocation, vds.onDidChangeLocation]) {
    try {
      if (typeof ev === "function") guide._register(ev.call(vds, () => ocTextDockSave(guide)));
    } catch {
    }
  }
}
function ocPageDockViewIdFrom(id) {
  if (!id) return void 0;
  if (id.startsWith("allde.pageDock.")) return id;
  if (id.startsWith("allde.pageDockC.")) return "allde.pageDock." + id.slice("allde.pageDockC.".length);
  for (const viewId of OC_PAGE_DOCK.keys()) {
    try {
      const c = OC_PAGE_DOCK_GUIDE?.viewDescriptorService.getViewContainerByViewId(viewId);
      if (c?.id === id) return viewId;
    } catch {
    }
  }
  return void 0;
}
var OC_PAGE_DOCK_GUIDE;

// AllDe ae-dock-step04: 侧栏/面板视图可变成「页面」——放进编辑区、拆分停靠或弹出为独立窗口；
// 页面化的视图再拖到罗盘四边即可还原为侧栏/面板视图。
var OC_VIEW_PAGE_HIDDEN_KEY = "allde.viewPage.hiddenViews";
function ocReadViewPageHidden() {
  try {
    const v = JSON.parse(globalThis.localStorage?.getItem(OC_VIEW_PAGE_HIDDEN_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function ocWriteViewPageHidden(ids) {
  try {
    globalThis.localStorage?.setItem(OC_VIEW_PAGE_HIDDEN_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
  }
}
function ocSetViewVisibleInContainer(viewDescriptorService, viewId, visible) {
  const container = viewDescriptorService.getViewContainerByViewId(viewId);
  if (!container) return false;
  const model = viewDescriptorService.getViewContainerModel(container);
  try {
    model.setVisible(viewId, visible);
    return true;
  } catch {
    return false;
  }
}
var AllDeViewEditorInput = class _AllDeViewEditorInput extends EditorInput {
  static {
    this.ID = "workbench.input.alldeViewPage";
  }
  static {
    this.instances = /* @__PURE__ */ new Map();
  }
  static getOrCreate(viewId, name, containerId) {
    let input = _AllDeViewEditorInput.instances.get(viewId);
    if (!input || input.isDisposed()) {
      input = new _AllDeViewEditorInput(viewId, name);
      input.containerId = containerId;
      _AllDeViewEditorInput.instances.set(viewId, input);
    }
    return input;
  }
  constructor(viewId, name) {
    super();
    this.viewId = viewId;
    this.viewName = name || viewId;
    this.resource = void 0;
  }
  get typeId() {
    return _AllDeViewEditorInput.ID;
  }
  get capabilities() {
    return super.capabilities | 8 /* Singleton */;
  }
  getName() {
    return this.viewName;
  }
  matches(other) {
    return other instanceof _AllDeViewEditorInput && other.viewId === this.viewId;
  }
};
// AllDe p44b: 单个视图做成页面时的窗格标题样式（等同侧栏里的 22px 小标题；页面里不能折叠，隐藏折叠箭头与容器图标）。
var OC_VIEW_PAGE_CSS = `
.oc-view-page-host>.pane.oc-view-page-pane{display:flex;flex-direction:column;overflow:hidden}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header{flex:none;display:flex;align-items:center;height:22px;min-height:22px;box-sizing:border-box;padding:0 8px 0 12px;overflow:hidden;font-size:11px;font-weight:700;cursor:default;color:var(--vscode-sideBarSectionHeader-foreground,var(--vscode-foreground));background:var(--vscode-sideBarSectionHeader-background,transparent);border-top:1px solid var(--vscode-sideBarSectionHeader-border,transparent)}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header.hidden{display:none!important}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header>.twisty-container,.oc-view-page-host>.pane.oc-view-page-pane>.pane-header>.icon{display:none!important}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header h3.title{flex:0 1 auto;min-width:0;margin:0;font-size:11px;font-weight:700;line-height:22px;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header>.actions{margin-left:auto;display:flex;align-items:center}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-body{flex:1 1 auto;min-height:0;overflow:hidden}
.oc-view-page-host>.pane.oc-view-page-pane{position:relative}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header{position:absolute!important;top:0;right:0;left:auto;z-index:6;background:transparent!important;border:0!important;padding:0 4px!important}
.oc-view-page-host>.pane.oc-view-page-pane>.pane-header h3.title,.oc-view-page-host>.pane.oc-view-page-pane>.pane-header>.description{display:none!important}
/* ae-fix12: 单容器页面保留标题行里的工具栏按钮（新建、搜索、筛选…），只隐藏切换图标/打开它的按钮和重复的名字 */
.oc-view-page-host .oc-ae9-solo>.title>.composite-bar-container,.oc-view-page-host .oc-ae9-solo>.title .composite-bar,.oc-view-page-host .oc-ae9-solo>.title>.title-label{display:none!important}
.oc-view-page-host .oc-ae9-solo>.title>.title-actions{margin-left:auto}
.oc-view-page-host .oc-ae9-solo>.oc-ae9-hide{display:none!important}
.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane>.pane-header{position:absolute!important;top:0;right:0;left:auto;z-index:6;background:transparent!important;border:0!important}
.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane>.pane-header h3.title,.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane>.pane-header>.twisty-container,.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane>.pane-header>.icon{display:none!important}
.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane{position:relative}
.oc-view-page-host .oc-view-page-container.oc-ae9-solo .pane>.pane-body{height:100%!important}
`;
function ocViewPageStyle(doc) {
  if (!doc || doc.getElementById("oc-view-page-style")) return;
  const style = doc.createElement("style");
  style.id = "oc-view-page-style";
  style.textContent = OC_VIEW_PAGE_CSS;
  doc.head.appendChild(style);
}
var AllDeViewEditorPane = class _AllDeViewEditorPane extends EditorPane {
  static {
    this.ID = "workbench.editor.alldeViewPage";
  }
  constructor(group2, telemetryService, themeService, storageService, instantiationService, viewDescriptorService, logService, viewsService, notificationService) {
    super(_AllDeViewEditorPane.ID, group2, telemetryService, themeService, storageService);
    this.viewsService = viewsService;
    this.notificationService = notificationService;
    this.instantiationService = instantiationService;
    this.viewDescriptorService = viewDescriptorService;
    this.logService = logService;
    this.viewId = void 0;
  }
  createEditor(parent) {
    this.host = parent.ownerDocument.createElement("div");
    this.host.className = "oc-view-page-host";
    ocViewPageStyle(parent.ownerDocument);
    this.host.style.cssText = "width:100%;height:100%;overflow:hidden;display:flex;flex-direction:column";
    parent.appendChild(this.host);
    // AllDe part-page-relayout: 页面区域大小一变（拖分隔条、侧栏收起、窗口缩放）就按真实宽高重排搬进来的区域，避免空白/挤在左边/右侧留空
    try {
      const win = parent.ownerDocument.defaultView ?? globalThis;
      this.ocHostRO = new win.ResizeObserver(() => {
        if (this.hostRec && this.hostRec.pane === this) ocDockHostLayout(this.hostRec.host, this.host.clientWidth, this.host.clientHeight);
      });
      this.ocHostRO.observe(this.host);
    } catch {
    }
  }
  // AllDe free-size: 页面类编辑器（含搬进来的侧栏/聊天）不再要求 220px 最小宽度，只保留能抓住的 80px
  get minimumWidth() {
    return 80;
  }
  get minimumHeight() {
    return 80;
  }
  async setInput(input, options3, context2, token) {
    await super.setInput(input, options3, context2, token);
    if (this.viewId === input.viewId && this.hostRec) return;
    this.disposeViewPane(true);
    // dock-unify B: 窗口（聊天、终端、资源管理器……任何视图组）做成页面 = 把原区域里那一份真正的窗口（同一个实例、
    // 同一套标题栏按钮/输入框/上下文）整个搬进页面，标题行用和原区域相同的工具栏；不再走聊天自带的「在编辑器中打开」，也不另建第二份
    if (input.hostCid) {
      await this.renderHost(input);
      return;
    }
    // 旧式页面（整块区域 / 视图组 / 单个视图做成的页面）：换成同一种宿主页面（同一个窗口实例），不再另建第二份或整块搬区域
    const guide = OC_PAGE_DOCK_GUIDE;
    let cid;
    try {
      if (input.partId) {
        const loc = OC_PART_IDS.indexOf(input.partId);
        cid = this.viewsService.getVisibleViewContainer?.(loc)?.id ?? this.viewDescriptorService.getViewContainersByLocation(loc).find((c) => this.viewDescriptorService.getViewContainerModel(c).visibleViewDescriptors.length > 0)?.id;
      } else if (input.containerId) cid = input.containerId;
      else if (guide && input.viewId) cid = ocDockResolveContainer(guide, "view", input.viewId);
    } catch {
    }
    const group = this.group;
    this.ocAbandonPage(input, void 0);
    if (guide && cid) setTimeout(() => ocDockOpenHostPage(guide, cid, group), 0);
  }
  async renderHost(input) {
    const guide = OC_PAGE_DOCK_GUIDE;
    const cid = input.hostCid;
    const seq = this.ocHostSeq = (this.ocHostSeq ?? 0) + 1;
    this.viewId = input.viewId;
    if (!guide) return;
    ocAe3EnsureCloseWatch(guide);
    let rec = OC_AE9_EDGES.get(cid);
    if (rec && rec.page && rec.input === input) {
      // 同一个页面换了编辑器窗格（拖到别的分组、切回这个标签）：把宿主搬过来
      if (rec.pane && rec.pane !== this) rec.pane.hostRec = void 0;
      rec.pane = this;
      this.hostRec = rec;
      if (rec.host.el.parentNode !== this.host) this.host.appendChild(rec.host.el);
      if (this.dimension) this.layout(this.dimension);
      ocDockCleanupSoon(guide, "page host moved");
      return;
    }
    if (this.host.ownerDocument !== guide.doc) {
      // 辅助窗口里的分组：窗口实例不能跨窗口搬，放回原处
      this.ocAbandonPage(input, void 0);
      guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
      return;
    }
    if (rec) ocAe9Undock(guide, cid);
    const borrow = await ocDockTake(guide, cid);
    if (seq !== this.ocHostSeq || input.isDisposed?.()) {
      if (borrow) guide.viewsService.openViewContainer(cid, false)?.catch?.(() => void 0);
      return;
    }
    if (!borrow) {
      guide.logService?.warn?.("[AllDe] page host: cannot take " + cid);
      this.ocAbandonPage(input, void 0);
      guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
      return;
    }
    rec = ocDockHostAdopt(guide, cid, borrow, { page: true, input, pane: this });
    if (!rec) {
      this.ocAbandonPage(input, void 0);
      guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
      return;
    }
    this.hostRec = rec;
    this.host.appendChild(rec.host.el);
    if (this.dimension) this.layout(this.dimension);
    ocDockHostActivate(guide, rec.host, rec);
    guide.logService?.info?.("[AllDe] page host open " + cid);
  }
  // 页面建不起来时：关掉空白标签，视图回到原来的位置
  ocAbandonPage(input, viewId) {
    if (this.pagedContainer) {
      ocSetContainerPaged(this.pagedContainer, false);
      this.pagedContainer = void 0;
    }
    try {
      const group2 = this.group;
      setTimeout(() => {
        try {
          group2?.closeEditor?.(input, { preserveFocus: true });
        } catch {
        }
        if (viewId) this.viewsService.openView(viewId, true).catch(() => void 0);
      }, 0);
    } catch {
    }
  }
  disposeViewPane(removeDom) {
    ocDockCleanupSoon(void 0, "page content changed");
    this.ocHostSeq = (this.ocHostSeq ?? 0) + 1;
    const hr = this.hostRec;
    this.hostRec = void 0;
    if (hr && hr.pane === this) {
      hr.pane = void 0;
      // 页面真的关掉（输入已销毁或不在任何分组里）：窗口放回原处；只是切到别的标签/换窗格：宿主留着，等下一个窗格接走
      const gone = hr.input?.isDisposed?.() || !ocAe12EditorOpen(OC_PAGE_DOCK_GUIDE, hr.input);
      if (gone && OC_PAGE_DOCK_GUIDE) setTimeout(() => {
        if (OC_AE9_EDGES.get(hr.containerId) === hr && !hr.pane && !ocAe12EditorOpen(OC_PAGE_DOCK_GUIDE, hr.input)) ocDockReturnHome(OC_PAGE_DOCK_GUIDE, hr.containerId);
      }, 0);
      else if (removeDom && hr.host.el.parentNode === this.host) hr.host.el.remove();
    }
    this.viewId = void 0;
  }
  clearInput() {
    this.disposeViewPane();
    super.clearInput();
  }
  layout(dimension) {
    this.dimension = dimension;
    if (this.hostRec && this.hostRec.pane === this) ocDockHostLayout(this.hostRec.host, dimension.width, dimension.height);
  }
  setEditorVisible(visible) {
    super.setEditorVisible?.(visible);
    const hr = this.hostRec;
    if (hr && hr.pane === this) {
      try {
        hr.borrow.comp.setVisible(!!visible);
      } catch {
      }
      if (visible && this.dimension) this.layout(this.dimension);
    }
  }
  focus() {
    super.focus();
    try {
      if (this.hostRec?.pane === this) this.hostRec.borrow.comp.focus?.();
    } catch {
    }
  }
  dispose() {
    try {
      this.ocHostRO?.disconnect();
    } catch {
    }
    this.ocHostRO = void 0;
    this.disposeViewPane();
    super.dispose();
  }
};
AllDeViewEditorPane = __decorateClass([
  __decorateParam(1, ITelemetryService),
  __decorateParam(2, IThemeService),
  __decorateParam(3, IStorageService),
  __decorateParam(4, IInstantiationService),
  __decorateParam(5, IViewDescriptorService),
  __decorateParam(6, ILogService),
  __decorateParam(7, IViewsService),
  __decorateParam(8, INotificationService)
], AllDeViewEditorPane);
// ae-dock-step15: 页面重开到别处前先关掉旧的，避免同一视图在两个窗口里各有一份（弹出窗口报错的原因之一）
var OC_PART_PAGES = OC_DOCK_STATE.partPages;
function ocPartGridView(ls, partId) {
  if (!ls) return void 0;
  return partId === "workbench.parts.sidebar" ? ls.sideBarPartView : partId === "workbench.parts.panel" ? ls.panelPartView : partId === "workbench.parts.auxiliarybar" ? ls.auxiliaryBarPartView : void 0;
}
function ocPartGridVisible(rec, visible) {
  const sv = rec.view.setVisible;
  rec.view.setVisible = () => void 0;
  try {
    rec.ls.workbenchGrid.setViewVisible(rec.view, visible);
  } finally {
    rec.view.setVisible = sv;
  }
}
// AllDe ae-fix13: 视图容器显示名按容器模型取（自动生成的容器描述里只有占位名「User View Container / 用户视图容器」，
// 真正显示的是里面视图的名字），页面标题、浮窗、外沿格子都用它；不再把占位名当名字
function ocAeVcTitle(vc) {
  if (!vc) return "";
  const raw = typeof vc.title === "string" ? vc.title : vc.title?.value;
  const orig = typeof vc.title === "string" ? vc.title : vc.title?.original;
  try {
    const vds = OC_PAGE_DOCK_GUIDE?.viewDescriptorService;
    const m = vds?.getViewContainerModel?.(vc);
    const mt = m?.title;
    if (mt && mt !== raw) return mt;
    if (orig === "User View Container" || !raw) {
      const v = m?.visibleViewDescriptors?.[0] ?? m?.allViewDescriptors?.[0];
      const vn = v && (typeof v.name === "string" ? v.name : v.name?.value);
      if (vn) return vn;
    }
  } catch {
  }
  return raw || "";
}
function ocPartPageTitle(input, vc) {
  if (!input || !vc) return;
  const t = ocAeVcTitle(vc);
  if (!t || t === input.viewName) return;
  input.viewName = t;
  try {
    input._onDidChangeLabel?.fire();
  } catch {
  }
}
function ocUnhookPartRecLayout(rec) {
  if (!rec.ocHooked) return;
  rec.ocHooked = false;
  const view = rec.view;
  try {
    if (rec.ocHadOwnLayout) view.layout = rec.ocOrigLayout;
    else delete view.layout;
    if (rec.ocHadOwnSetVisible) view.setVisible = rec.ocOrigSetVisible;
    else delete view.setVisible;
  } catch {
  }
  rec.layoutDirect = void 0;
}
function ocLayoutPartRec(rec, dimension, force) {
  if (!rec?.layoutDirect) {
    try {
      if (dimension) rec?.view?.layout(dimension.width, dimension.height, 0, 0);
    } catch {
    }
    return;
  }
  let w = dimension?.width, h = dimension?.height;
  const host = rec.el?.parentNode;
  if (!(w > 0 && h > 0) && host) {
    w = host.clientWidth;
    h = host.clientHeight;
  }
  // 标签切到后台（display:none）时宽高是 0：保持上次尺寸，回到前台再重排
  if (!(w > 0 && h > 0)) return;
  w = Math.round(w);
  h = Math.round(h);
  let extra = 0;
  try {
    extra = ocAe9PartSolo(rec);
  } catch {
  }
  if (!force && rec.ocLastW === w && rec.ocLastH === h && rec.ocLastX === extra) return;
  rec.ocLastW = w;
  rec.ocLastH = h;
  rec.ocLastX = extra;
  try {
    rec.layoutDirect(w, h + extra);
  } catch (error) {
    OC_PAGE_DOCK_GUIDE?.logService?.warn?.("[AllDe] part page relayout failed", error);
  }
}
function ocReclaimPartSlot(rec) {
  if (rec.ocReclaimPending) return;
  rec.ocReclaimPending = true;
  const doc = rec.el?.ownerDocument ?? globalThis.document;
  const run = () => {
    if (OC_PART_PAGES.get(rec.partId) !== rec) {
      rec.ocReclaimPending = false;
      return;
    }
    // 分隔条还按着就等松手，免得和正在进行的拖动打架
    if (doc?.querySelector?.(".monaco-sash.active")) {
      setTimeout(run, 120);
      return;
    }
    rec.ocReclaimPending = false;
    try {
      ocPartGridVisible(rec, false);
      rec.ls.layout?.();
    } catch {
    }
    ocLayoutPartRec(rec, void 0, true);
  };
  setTimeout(run, 0);
}
// ae-fix9: 整块区域做成页面时，区域里只有一个视图组（如聊天）：上面那排图标/标题/按钮（💬 聊天）与页签重复，整行不显示（按钮浮在内容上会和聊天自带的按钮叠在一起），
// 内容按「页面高度 + 标题行高度」排版，正文占满整页；区域里有多个视图组时保留那一排用来切换
function ocAe9PartSolo(rec) {
  const el = rec?.el;
  const title = el?.querySelector?.(":scope > .title") ?? el?.querySelector?.(".composite.title");
  if (!title) {
    if (el && !rec.ocAe9NoTitle) {
      rec.ocAe9NoTitle = true;
      OC_PAGE_DOCK_GUIDE?.logService?.info?.("[AllDe] ae9 part page: no title in " + el.className + " children=" + [...el.children].map((c) => c.className).join(","));
    }
    return 0;
  }
  const vds = OC_PAGE_DOCK_GUIDE?.viewDescriptorService;
  const loc = OC_PART_IDS.indexOf(rec.partId);
  let n = 2;
  try {
    const paged = globalThis.__ocPagedContainers;
    n = vds.getViewContainersByLocation(loc).filter((c) => !paged?.has(c.id) && vds.getViewContainerModel(c).visibleViewDescriptors.length > 0).length;
  } catch {
  }
  // 以那一排里真正显示的图标数为准（有的视图组不显示图标，但仍有视图）
  let dom = -1;
  try {
    dom = [...title.querySelectorAll(".composite-bar li.action-item")].filter((li) => !li.classList.contains("hidden") && !/overflow|additional/i.test(li.className)).length;
  } catch {
  }
  // 图标那一排可能不在标题行里，而是区域顶部单独的一行（.header-or-footer，活动栏放在顶部时）
  const host = title.parentElement ?? el;
  const bars = [...host.children].filter((c) => c !== title && !c.classList.contains("content") && (c.classList.contains("header-or-footer") || c.classList.contains("oc-ae9-hide") || !!c.querySelector?.(".composite-bar")));
  try {
    for (const b of bars) dom = Math.max(dom, 0) + [...b.querySelectorAll(".composite-bar li.action-item")].filter((li) => !li.classList.contains("hidden") && !/overflow|additional/i.test(li.className)).length;
  } catch {
  }
  const solo = n <= 1 || dom >= 0 && dom <= 1;
  if (rec.ocAe9Log !== solo + "|" + n + "|" + dom) {
    rec.ocAe9Log = solo + "|" + n + "|" + dom;
    OC_PAGE_DOCK_GUIDE?.logService?.info?.("[AllDe] ae9 part page solo=" + solo + " containers=" + n + " icons=" + dom + " title=" + title.className + " kids=" + [...host.children].map((c) => c.className).join(","));
  }
  // ae-fix12: 标题行（工具栏）不再隐藏，只补回被隐藏的单独图标行的高度
  if (solo && !el.classList.contains("oc-ae9-solo")) {
    let hh = 0;
    for (const b of bars) if (!b.classList.contains("oc-ae9-hide")) hh += b.offsetHeight || 0;
    rec.ocTitleH = hh;
  }
  el.classList.toggle("oc-ae9-solo", solo);
  if (host !== el) host.classList.toggle("oc-ae9-solo", solo);
  for (const b of bars) b.classList.toggle("oc-ae9-hide", solo);
  if (rec.ocAe12Solo !== solo) {
    rec.ocAe12Solo = solo;
    ocAe12Schedule();
  }
  return solo ? rec.ocTitleH || 0 : 0;
}
function ocRestorePartRec(rec) {
  if (OC_PART_PAGES.get(rec.partId) !== rec) return;
  OC_PART_PAGES.delete(rec.partId);
  try {
    rec.el.classList.remove("oc-ae9-solo");
    for (const x of rec.el.querySelectorAll(".oc-ae9-solo")) x.classList.remove("oc-ae9-solo");
    for (const x of rec.el.querySelectorAll(".oc-ae9-hide")) x.classList.remove("oc-ae9-hide");
  } catch {
  }
  ocUnhookPartRecLayout(rec);
  try {
    OC_DOCK_STATE.wmRefresh?.();
  } catch {
  }
  ocAe12Schedule();
  ocAe12AfterMove();
  if (rec.pane) rec.pane.partRec = void 0;
  rec.pane = void 0;
  try {
    rec.disposeListener?.dispose?.();
    rec.visListener?.dispose?.();
  } catch {
  }
  try {
    rec.el.style.cssText = rec.css;
    if (rec.parent) rec.parent.insertBefore(rec.el, rec.next && rec.next.parentNode === rec.parent ? rec.next : null);
    ocPartGridVisible(rec, true);
    rec.ls.layout?.();
  } catch (error) {
    OC_PAGE_DOCK_GUIDE?.logService?.error?.("[AllDe] part page restore failed", error);
  }
  ocAe12Schedule();
}
function ocClosePartPage(guide, partId) {
  const rec = OC_PART_PAGES.get(partId);
  if (!rec) return;
  ocRestorePartRec(rec);
  const input = AllDeViewEditorInput.instances.get("part:" + partId);
  try {
    for (const g of guide.editorGroupsService.getGroups(1)) if (input && g.contains?.(input)) g.closeEditor(input, { preserveFocus: true });
  } catch {
  }
}
// AllDe stale-drop-overlay: 拖放被我们的蓝框接管后，编辑区自带的灰色放置遮罩收不到 drop/dragleave，会一直盖着（鼠标移上去才消失）。
// 拖动结束时给残留的遮罩发一个 mouseover，让它按自己的逻辑销毁。
function ocClearStaleDropOverlays(doc) {
  const run = () => {
    for (const d of new Set([doc, globalThis.document].filter(Boolean))) {
      try {
        for (const el of d.querySelectorAll("#monaco-workbench-editor-drop-overlay, .editor-group-overlay, .monaco-workbench .pane-composite-part .drop-overlay")) {
          el.dispatchEvent(new (d.defaultView ?? globalThis).MouseEvent("mouseover", { bubbles: true }));
        }
      } catch {
      }
    }
  };
  setTimeout(run, 0);
  setTimeout(run, 300);
}
// 兜底：拖到内置浏览器（原生视图）上松手时，编辑区收不到 dragleave/drop/dragend，灰色遮罩会残留。
// 只要遮罩还在、却已经 400ms 没有 dragover，就认定拖动已结束，把它清掉。
function ocInstallDropOverlayWatchdog(doc) {
  if (!doc || doc.__ocDropWatchdog) return;
  const win = doc.defaultView ?? globalThis;
  doc.__ocDropWatchdog = true;
  let clearTimer = 0;
  const sweep = () => {
    clearTimer = 0;
    const els = doc.querySelectorAll("#monaco-workbench-editor-drop-overlay, .editor-group-overlay");
    if (!els.length) return;
    for (const el of els) {
      try {
        el.dispatchEvent(new win.MouseEvent("mouseover", { bubbles: true }));
      } catch {
      }
    }
  };
  const bump = () => {
    if (clearTimer) win.clearTimeout(clearTimer);
    clearTimer = win.setTimeout(sweep, 450);
  };
  try {
    win.addEventListener("dragover", bump, true);
    win.addEventListener("dragenter", bump, true);
  } catch {
  }
}
try {
  ocInstallDropOverlayWatchdog(globalThis.document);
} catch {
}
function ocReopenViewPage(guide, input, dest) {
  const open = () => guide.editorService.openEditor(input, { pinned: true }, dest).catch((error) => {
    guide.logService?.warn?.("[AllDe] view page open failed", error);
    guide.notificationService?.error?.(`\u9875\u9762\u6253\u5F00\u5931\u8D25\uFF1A${error?.message ?? error}`);
  });
  const closing = [];
  try {
    for (const g of guide.editorGroupsService.getGroups(1)) {
      if (dest && typeof dest === "object" && g.id === dest.id) continue;
      if (g.contains?.(input)) closing.push(Promise.resolve(g.closeEditor(input, { preserveFocus: true })));
    }
  } catch {
  }
  Promise.all(closing).then(open, open);
}
function ocSetContainerPaged(containerId, paged, _viewsService) {
  const set = globalThis.__ocPagedContainers ??= /* @__PURE__ */ new Set();
  if (paged === set.has(containerId)) return;
  if (paged) set.add(containerId);
  else set.delete(containerId);
  for (const bar of globalThis.__ocPaneCompositeBars ?? []) {
    try {
      const vc = bar.getViewContainer?.(containerId);
      if (vc) bar.showOrHideViewContainer(vc);
    } catch {
    }
  }
  ocAe12Schedule();
}
Registry.as(EditorExtensions.EditorPane).registerEditorPane(
  EditorPaneDescriptor.create(AllDeViewEditorPane, AllDeViewEditorPane.ID, "\u89C6\u56FE\u9875\u9762"),
  [new SyncDescriptor(AllDeViewEditorInput)]
);
export { waitForDefaultAgent, getPendingConfirmationInfo, getOpenChatActionIdForMode, registerChatActions, stringifyItem, computeToolEnablementMap, handleCurrentEditingSession, handleModeSwitch, clearChatSessionPreservingType, CHAT_CATEGORY, ACTION_ID_NEW_CHAT, ACTION_ID_NEW_EDIT_SESSION, ACTION_ID_OPEN_CHAT, CHAT_OPEN_ACTION_ID, CHAT_SETUP_ACTION_ID, CHAT_SETUP_SUPPORT_ANONYMOUS_ACTION_ID, TOGGLE_CHAT_ACTION_ID, GENERATE_AGENT_INSTRUCTIONS_COMMAND_ID, GENERATE_ON_DEMAND_INSTRUCTIONS_COMMAND_ID, GENERATE_PROMPT_COMMAND_ID, GENERATE_SKILL_COMMAND_ID, GENERATE_AGENT_COMMAND_ID, GENERATE_HOOK_COMMAND_ID, INSERT_FORK_CONVERSATION_COMMAND_ID, INSERT_TROUBLESHOOT_COMMAND_ID, defaultChat, OPEN_CHAT_QUOTA_EXCEEDED_DIALOG, OpenChatGlobalAction, PrimaryOpenChatGlobalAction, ModeOpenChatGlobalAction };

// AllDe ae-dock-step08: 聊天里的「任务」区和其他面板同一套拖放规则：拖到侧栏/面板/编辑区/窗口外即可；拖回聊天即还原。
var OC_DOM_DOCK = /* @__PURE__ */ new Map();
var OC_DOM_DOCK_VIEW_CLASS;
var OC_DOM_DOCK_CSS = `
.oc-dom-dock-host{display:flex;flex-direction:column;height:100%;min-height:0;overflow:hidden}
.oc-dom-dock-host [data-oc-docked="1"],.oc-dom-dock-host [data-oc-docked="1"][hidden]{display:flex !important;flex-direction:column;flex:1 1 auto;min-height:0;height:auto !important;max-height:none !important;margin:0 !important;border:none !important;border-radius:0 !important;box-shadow:none !important}
.oc-dom-dock-host [data-oc-docked="1"] > .allde-bridge-task-shelf-heading{display:none !important}
.oc-dom-dock-host [data-oc-docked="1"] .allde-bridge-task-shelf-body{display:block !important;flex:1 1 auto;min-height:0;max-height:none !important;overflow:auto}
.oc-dom-dock-host [data-oc-docked="1"] .allde-bridge-task-shelf-resize{display:none !important}
`;
function ocDomDockViewId(id) {
  return `allde.domDock.${id}`;
}
// ae-fix29: 任务做成的页面标签拖回聊天 = 放回聊天
function ocDomDockEntryForEditor(guide) {
  try {
    const ed = guide.draggedEditor()?.editor;
    const cid = ed?.containerId ?? ed?.hostCid;
    if (!cid) return void 0;
    return ocDomDockEntryFor(cid) ?? ocDomDockEntryInContainer(guide, "composite", cid);
  } catch {
    return void 0;
  }
}
// ae-fix29: 任务被搬进 VS Code 自动生成的视图组后，按视图组里唯一的任务视图找回它
function ocDomDockEntryInContainer(guide, kind, id) {
  if (kind !== "composite" || !id) return void 0;
  try {
    const vds = guide.viewDescriptorService;
    const vc = vds.getViewContainerById(id);
    const views = vc ? vds.getViewContainerModel(vc).allViewDescriptors : [];
    if (views.length !== 1) return void 0;
    return ocDomDockEntryFor(views[0].id);
  } catch {
    return void 0;
  }
}
function ocDomDockEntryFor(id) {
  if (!id) return void 0;
  const viewId = id.startsWith("allde.domDockC.") ? "allde.domDock." + id.slice("allde.domDockC.".length) : id;
  const entry = OC_DOM_DOCK.get(viewId);
  return entry ? { ...entry, viewId } : void 0;
}
function ocDomDockViewClass() {
  if (OC_DOM_DOCK_VIEW_CLASS) return OC_DOM_DOCK_VIEW_CLASS;
  OC_DOM_DOCK_VIEW_CLASS = class AllDeDomDockView extends ViewPane {
    renderBody(container) {
      super.renderBody(container);
      const doc = container.ownerDocument;
      if (!doc.getElementById("oc-dom-dock-style")) {
        const style = doc.createElement("style");
        style.id = "oc-dom-dock-style";
        style.textContent = OC_DOM_DOCK_CSS;
        doc.head.appendChild(style);
      }
      const host = doc.createElement("div");
      host.className = "oc-dom-dock-host";
      container.appendChild(host);
      this.ocHost = host;
      const entry = OC_DOM_DOCK.get(this.id);
      if (entry?.element) {
        entry.element.dataset.ocDocked = "1";
        host.appendChild(entry.element);
        try {
          entry.onChange?.();
        } catch {
        }
      }
    }
    layoutBody(height, width2) {
      super.layoutBody(height, width2);
      if (this.ocHost) this.ocHost.style.height = height + "px";
    }
  };
  return OC_DOM_DOCK_VIEW_CLASS;
}
function ocDomUndock(guide, viewId, restoreHome) {
  const entry = OC_DOM_DOCK.get(viewId);
  if (!entry) return;
  ocAe12AfterMove();
  OC_DOM_DOCK.delete(viewId);
  try {
    OC_DOCK_STATE.floats?.get(entry.containerId)?.close?.();
  } catch {
  }
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.get(entry.containerId);
  const descriptor = guide.viewDescriptorService.getViewDescriptorById(viewId);
  if (restoreHome && entry.home?.isConnected) {
    delete entry.element.dataset.ocDocked;
    entry.home.insertBefore(entry.element, entry.home.firstChild);
  }
  try {
    // ae-fix29: 任务所在的宿主页面（host:容器）也一起关掉，不留下空白页面
    let curCid;
    try {
      const cur = guide.viewDescriptorService.getViewContainerByViewId(viewId);
      if (cur && guide.viewDescriptorService.getViewContainerModel(cur).allViewDescriptors.length <= 1) curCid = cur.id;
    } catch {
    }
    for (const key of [viewId, "host:" + entry.containerId, curCid && "host:" + curCid]) {
      if (!key) continue;
      const page = AllDeViewEditorInput.instances?.get?.(key);
      if (page && !page.isDisposed()) {
        for (const group2 of guide.editorGroupsService.getGroups(1)) if (group2.contains(page)) group2.closeEditor(page);
      }
    }
  } catch {
  }
  try {
    // ae-fix29: 任务视图可能已被搬进别的视图组：从它真正所在的视图组里注销，自动生成的空视图组也一起清掉
    let actual;
    try {
      actual = guide.viewDescriptorService.getViewContainerByViewId(viewId);
    } catch {
    }
    if (descriptor && container && actual && actual !== container) guide.viewDescriptorService.moveViewsToContainer([descriptor], container, void 0, "ocDomUndock");
    if (descriptor && container) Registry.as(Extensions13.ViewsRegistry).deregisterViews([descriptor], container);
    if (container) containers.deregisterViewContainer(container);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] dom undock cleanup failed", error);
  }
  if (restoreHome) {
    try {
      entry.onChange?.();
    } catch {
    }
  }
}
async function ocDomDock(guide, info, place) {
  const previousParts = place.edge ? ocAe9PrevState(guide) : undefined;
  const viewId = ocDomDockViewId(info.id);
  const containerId = `allde.domDockC.${info.id}`;
  if (OC_DOM_DOCK.has(viewId)) ocDomUndock(guide, viewId, false);
  OC_DOM_DOCK.set(viewId, { ...info, containerId });
  // ae-fix29: 放进编辑区/浮出时先登记在任务原来所在的那一侧，不再登记到底部面板（以前会把终端面板弹出来并占满编辑区）
  let homeLoc;
  try {
    const part = info.home?.closest?.(".part");
    homeLoc = part?.classList.contains("sidebar") ? 0 : part?.classList.contains("panel") ? 1 : part?.classList.contains("auxiliarybar") ? 2 : void 0;
  } catch {
  }
  const location = place.location ?? homeLoc ?? 2;
  const title = { value: info.title, original: info.title };
  // AllDe ae-fix31: 停靠出来的任务等 DOM 面板用自己的图标，不再是空白方框
  const ocIcon = info.icon ?? (String(info.id).startsWith("bridgeTasks") ? (Codicon.checklist ?? Codicon.tasklist ?? defaultViewIcon) : defaultViewIcon);
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const container = containers.registerViewContainer({
    id: containerId,
    title,
    icon: ocIcon,
    ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [containerId, { mergeViewWithContainerWhenSingleView: true }]),
    storageId: containerId,
    hideIfEmpty: true,
    order: 1e3
  }, location);
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id: viewId,
    name: title,
    containerIcon: ocIcon,
    ctorDescriptor: new SyncDescriptor(ocDomDockViewClass()),
    canToggleVisibility: true,
    canMoveView: true,
    weight: 100,
    order: 1
  }], container);
  // ae-fix29: 容器的位置以这次放下的地方为准，不沿用上次记住的位置（以前原地松手会跑到左侧栏）
  try {
    const vds = guide.viewDescriptorService;
    const want = place.edge ? void 0 : place.location ?? 1;
    if (want !== void 0 && !place.float && !place.group && vds.getViewContainerLocation(container) !== want) vds.moveViewContainerToLocation(container, want, void 0, "dnd");
  } catch (error) {
    guide.logService?.warn?.("[AllDe] dom dock relocate failed", error);
  }
  if (place.float) {
    // AllDe ae-float-p16: 任务这类 DOM 面板浮出 = 窗内浮窗，不再开独立窗口
    try {
      await guide.viewsService.openView(viewId, false);
      if (await ocAeFloatContainer(guide, containerId)) return;
    } catch (error) {
      guide.logService?.warn?.("[AllDe] dom float failed", error);
    }
    guide.openViewAsPage(viewId, "view", AUX_WINDOW_GROUP);
    return;
  }
  if (place.group) {
    guide.openViewAsPage(viewId, "view", place.group);
    return;
  }
  if (place.edge) await ocAe9EdgeDrop(guide, place.edge, "composite", containerId, undefined, previousParts);
  else await guide.viewsService.openView(viewId, true);
}
// AllDe bridge-switch-step09: Chat/Bridge 切换做成视图自己的标题按钮，不管 Chat 停在哪里都是同一个按钮
false && MenuRegistry.appendMenuItem(MenuId.CommandCenter, { command: { id: "allde.bridge.openSession", title: "\u5207\u6362\u5230 Bridge", icon: { id: "radio-tower" } }, when: ContextKeyExpr.not("alldeBridgeMode"), group: "navigation", order: -1000 });
false && MenuRegistry.appendMenuItem(MenuId.CommandCenter, { command: { id: "_allde.bridge.showChat", title: "\u5207\u6362\u5230 Chat", icon: { id: "comment-discussion" } }, when: ContextKeyExpr.has("alldeBridgeMode"), group: "navigation", order: -1000 });


// AllDe page-toggle: 对话视图标题栏的「页面」按钮统一做成开关：未打开→打开；已打开→关闭；
// 打开时按钮高亮为蓝色（toggled），状态跟随真实的编辑器标签（关掉标签按钮也会恢复）。
// 每个按钮第一次打开时记住它打开的是哪个编辑器（typeId|viewType|resource），存到应用级存储，重启后照样识别。
var OC_PAGE_TOGGLE_STORAGE_KEY = "allde.pageToggle.editorKeys";
var OC_PAGE_TOGGLES = [
  { name: "mcp", command: AICustomizationManagementCommands2.OpenEditor, title: "MCP", typeId: "workbench.input.aiCustomizationManagement", icon: Codicon.mcp ?? Codicon.server, order: 6 },
  { name: "market", command: "allde.openMarket", title: "\u5E02\u573A", viewType: "mainThreadWebview-allde.market", icon: Codicon.cloudDownload ?? Codicon.package ?? Codicon.extensions, order: 8 },
  { name: "memory", command: "allde.openMemory", title: "\u8BB0\u5FC6\u5E93", viewType: "mainThreadWebview-allde.memory", icon: Codicon.database ?? Codicon.archive ?? Codicon.book, order: 9 },
  { name: "rules", command: "allde.rules.open", title: "\u89C4\u5219\u4E2D\u5FC3", viewType: "mainThreadWebview-allde.rules", icon: Codicon.law, order: 9.2 },
  { name: "collaboration", command: "allde.collaboration.open", title: "\u591A\u667A\u80FD\u4F53\u534F\u4F5C", altTitles: ["\u56E2\u961F\u534F\u4F5C"], viewType: "mainThreadWebview-allde.collaboration", icon: Codicon.organization, order: 9.5 },
  { name: "work", command: "allde.work.open", title: "\u5DE5\u4F5C", viewType: "mainThreadWebview-allde.work", icon: { id: "allde-work" }, order: 10 },
  { name: "automations", command: "allde.automations.open", title: "\u81EA\u52A8\u5316", viewType: "mainThreadWebview-allde.automations", icon: { id: "allde-automations" }, order: 11 },
  { name: "workflows", command: "allde.workflows.open", title: "蓝图", viewType: "mainThreadWebview-allde.workflows", icon: { id: "allde-workflows" }, order: 11.5 }
];
var ocPageToggleController;
// allde-ui-borders-20261217: 按用户要求撤回 ui-unify 的「更多页面」收纳，所有页面按钮恢复平铺在顶部（样式仍是单色灰、同尺寸）；单个按钮仍可用 allde.titleBar.buttons.<名字>=false 隐藏
// AllDe ae-fix23: Bridge 是独立页面（自己的窗口和图标），和 Chat 分开；顶部按钮开/关
import { mountCompanionPane, companionViewId } from './allde-companion.mjs';
class AllDeCompanionPane extends ViewPane {
  renderBody(container) {
    super.renderBody(container);
    const pane = this._register(mountCompanionPane(container, this.instantiationService));
    pane.setVisible(this.isBodyVisible());
    this._register(this.onDidChangeBodyVisibility(visible => pane.setVisible(visible)));
  }
}
{
  const id = 'allde.companion';
  const title = { value: '辅助侧栏', original: '辅助侧栏' };
  const icon = Codicon.layoutSidebarRight ?? Codicon.browser;
  const container = Registry.as(Extensions13.ViewContainersRegistry).registerViewContainer({
    id, title, icon, storageId:id, hideIfEmpty:true, order:102,
    ctorDescriptor:new SyncDescriptor(ViewPaneContainer,[id,{mergeViewWithContainerWhenSingleView:true}])
  }, 2 /* AuxiliaryBar */);
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id:companionViewId, name:title, containerIcon:icon,
    ctorDescriptor:new SyncDescriptor(AllDeCompanionPane), canToggleVisibility:false,
    canMoveView:true, weight:100, order:1
  }],container);
  registerAction2(class extends Action2 {
    constructor() {
      super({id:'allde.companion.toggle', title, icon, f1:true,
        toggled:{condition:ContextKeyExpr.has(`view.${companionViewId}.visible`)}});
    }
    async run(accessor) {
      const views = accessor.get(IViewsService);
      if (views.isViewVisible(companionViewId)) views.closeView(companionViewId);
      else await views.openView(companionViewId,true);
    }
  });
}
var OC_BRIDGE_PAGE_VIEW = "allde.bridgePage.view", OC_BRIDGE_PAGE_CONTAINER = "allde.bridgePage";
class OcBridgePageView extends ViewPane {
  renderBody(container) {
    super.renderBody(container);
    const doc = container.ownerDocument;
    const root = doc.createElement("div");
    root.className = "allde-bridge-mode oc-bridge-page";
    root.style.cssText = "width:100%;height:100%;display:flex;flex-direction:column;overflow:hidden;";
    const shelf = doc.createElement("div");
    shelf.className = "oc-bridge-page-shelf";
    const main = doc.createElement("div");
    main.className = "oc-bridge-page-main";
    main.style.cssText = "flex:1;min-height:0;position:relative;overflow:auto;display:flex;flex-direction:column;";
    root.append(shelf, main);
    container.appendChild(root);
    try {
      this.ocBridge = this._register(this.instantiationService.createInstance(OcBridgeSessionView, main, shelf, () => void 0));
      this.ocBridge.setVisible(this.isBodyVisible(), true);
      this._register(this.onDidChangeBodyVisibility((v) => this.ocBridge?.setVisible(v, true)));
    } catch (error) {
      main.textContent = "Bridge \u9875\u9762\u52A0\u8F7D\u5931\u8D25\uFF1A" + (error?.message ?? error);
    }
  }
}
{
  const title = { value: "Bridge", original: "Bridge" };
  const containers = Registry.as(Extensions13.ViewContainersRegistry);
  const c = containers.registerViewContainer({
    id: OC_BRIDGE_PAGE_CONTAINER,
    title,
    icon: Codicon.radioTower,
    ctorDescriptor: new SyncDescriptor(ViewPaneContainer, [OC_BRIDGE_PAGE_CONTAINER, { mergeViewWithContainerWhenSingleView: true }]),
    storageId: OC_BRIDGE_PAGE_CONTAINER,
    hideIfEmpty: true,
    order: 101
  }, 2 /* AuxiliaryBar */);
  Registry.as(Extensions13.ViewsRegistry).registerViews([{
    id: OC_BRIDGE_PAGE_VIEW,
    name: title,
    containerIcon: Codicon.radioTower,
    ctorDescriptor: new SyncDescriptor(OcBridgePageView),
    canToggleVisibility: false,
    canMoveView: true,
    weight: 100,
    order: 1
  }], c);
}
registerAction2(class OcBridgePageToggleAction extends Action2 {
  constructor() {
    super({ id: "allde.bridgePage.toggle", title: { value: "Bridge", original: "Bridge" }, icon: Codicon.radioTower, f1: true, toggled: { condition: ContextKeyExpr.has(`view.${OC_BRIDGE_PAGE_VIEW}.visible`) } /* ae-fix28: 顶部不再放 Bridge 按钮，Bridge 和 Chat 同在右侧栏 */ });
  }
  async run(accessor) {
    const vs = accessor.get(IViewsService);
    if (vs.isViewVisible(OC_BRIDGE_PAGE_VIEW)) vs.closeView(OC_BRIDGE_PAGE_VIEW);
    else await vs.openView(OC_BRIDGE_PAGE_VIEW, true);
  }
});
registerAction2(class OcBridgePageOpenAction extends Action2 {
  constructor() {
    super({ id: "allde.bridgePage.open", title: { value: "\u6253\u5F00 Bridge", original: "Open Bridge" }, f1: false });
  }
  async run(accessor) {
    await accessor.get(IViewsService).openView(OC_BRIDGE_PAGE_VIEW, true);
  }
});
// AllDe ae-fix21: 页面放进侧栏等地方时用它自己的图标（和顶部页面按钮同一个图标）
function ocPageDockIcon(editor, name) {
  try {
    const key = ocPageEditorKey(editor);
    const keys = ocPageToggleController?.keys || {};
    for (const p of OC_PAGE_TOGGLES) if (ocPageMatchesEditor(p, editor)) return p.icon;
    for (const p of OC_PAGE_TOGGLES) if (keys[p.name] && keys[p.name] === key) return p.icon;
    for (const p of OC_PAGE_TOGGLES) if (p.title === name || p.altTitles?.includes(name)) return p.icon;
    const ic = editor?.getIcon?.();
    if (ThemeIcon.isThemeIcon(ic)) return ic;
  } catch {
  }
  return defaultViewIcon;
}
function ocPageEditorKey(editor) {
  if (!editor) return "";
  let viewType = "";
  try { viewType = editor.viewType ?? editor.webview?.viewType ?? ""; } catch {}
  let resource = "";
  try { resource = editor.resource?.toString() ?? ""; } catch {}
  return `${editor.typeId ?? ""}|${viewType}|${resource}`;
}
function ocPageOpenContextKey(name) {
  return `alldePageOpen.${name}`;
}
// Built-in AllDe pages have stable viewType/typeId. Match them deterministically so
// random webview panel UUIDs or unrelated active editors can never hijack or break toggling.
function ocPageMatchesEditor(page, input) {
  if (!page || !input) return false;
  let viewType = "";
  try { viewType = input.viewType ?? input.webview?.viewType ?? ""; } catch {}
  if (page.viewType) return viewType === page.viewType;
  if (page.typeId) return input.typeId === page.typeId;
  return false;
}
var AllDePageToggleController = class extends Disposable {
  constructor(editorService, storageService, contextKeyService) {
    super();
    this.editorService = editorService;
    this.storageService = storageService;
    this.keys = {};
    try { this.keys = JSON.parse(storageService.get(OC_PAGE_TOGGLE_STORAGE_KEY, -1 /* APPLICATION */) || "{}") || {}; } catch { this.keys = {}; }
    this.contextKeys = new Map(OC_PAGE_TOGGLES.map((p) => [p.name, contextKeyService.createKey(ocPageOpenContextKey(p.name), false)]));
    ocPageToggleController = this;
    const update = () => this.update();
    this._register(editorService.onDidEditorsChange(update));
    this._register(editorService.onDidActiveEditorChange(update));
    this._register(editorService.onDidVisibleEditorsChange(update));
    // AllDe ae-fix13b: 仅在存在已停靠页面且窗口可见时做低频兜底（普通标签开关已由 editorService 事件即时更新，避免空转每 800ms 触发 getClientRects 回流）
    this.ocHooked = false;
    const ocTimer = setInterval(() => {
      if (!OC_PAGE_DOCK.size) return;
      if (globalThis.__ocSashDragging > 0 || globalThis.__ocScrollDragging > 0) return;
      if (globalThis.document?.visibilityState === "hidden") return;
      update();
    }, 2500);
    this._register({ dispose: () => clearInterval(ocTimer) });
    this.update();
    ocPageToggleEnsureStyles();
  }
  static {
    this.ID = "workbench.contrib.alldePageToggle";
  }
  matching(name) {
    const key = this.keys[name];
    const all = this.editorService.getEditors(0 /* MOST_RECENTLY_ACTIVE */);
    const t = OC_PAGE_TOGGLES.find((p) => p.name === name);
    if (t && (t.viewType || t.typeId)) return all.filter((id2) => ocPageMatchesEditor(t, id2.editor));
    if (key) return all.filter((id2) => ocPageEditorKey(id2.editor) === key);
    // 还没记住是哪个编辑器（从别处打开的）：按页面名字认
    if (!t) return [];
    return all.filter((id2) => { try { const nm = id2.editor?.getName?.(); return nm === t.title || Boolean(t.altTitles?.includes(nm)); } catch { return false; } });
  }
  // AllDe ae-fix23: 已经停靠成窗口的页面也算打开
  docked(name) {
    const key = this.keys[name];
    const t = OC_PAGE_TOGGLES.find((p) => p.name === name);
    const out = [];
    for (const [viewId, e] of OC_PAGE_DOCK) {
      if (t && (t.viewType || t.typeId)) {
        if (ocPageMatchesEditor(t, e.input)) out.push(viewId);
        continue;
      }
      const nm = e.name ?? e.input?.getName?.();
      if ((key && ocPageEditorKey(e.input) === key) || (!key && t && (nm === t.title || t.altTitles?.includes(nm)))) out.push(viewId);
    }
    return out;
  }
  // AllDe ae-fix13b: 停靠窗口是否真的显示着（所在区域没收起、浮窗没关、视图本身可见）
  ocShown(viewId) {
    const vs = OC_PAGE_DOCK_GUIDE?.viewsService;
    if (!vs) return true;
    try { if (!vs.isViewVisible(viewId)) return false; } catch {}
    try {
      const el = vs.getActiveViewWithId?.(viewId)?.element;
      if (el) {
        if (!el.isConnected || !el.getClientRects().length) return false;
        const fr = el.closest?.(".oc-ae-float");
        if (fr && fr.style.display === "none") return false;
      }
    } catch {}
    return true;
  }
  ocHook() {
    if (this.ocHooked) return;
    const g = OC_PAGE_DOCK_GUIDE;
    if (!g?.viewsService) return;
    this.ocHooked = true;
    const later = () => setTimeout(() => { try { this.update(); } catch {} }, 0);
    try { this._register(g.viewsService.onDidChangeViewVisibility(later)); } catch {}
    try { this._register(g.viewsService.onDidChangeViewContainerVisibility(later)); } catch {}
    try { const ev = g.layoutService?.onDidChangePartVisibility; if (ev) this._register(ev(later)); } catch {}
  }
  isOpen(name) {
    return this.matching(name).length > 0 || this.docked(name).some((v) => this.ocShown(v));
  }
  update() {
    try { this.ocHook(); } catch {}
    for (const p of OC_PAGE_TOGGLES) {
      const ck = this.contextKeys.get(p.name);
      if (!ck) continue;
      let v = false;
      try { v = this.isOpen(p.name); } catch {}
      if (ck.get() !== v) ck.set(v);
    }
  }
  remember(name, editor) {
    const key = ocPageEditorKey(editor);
    if (!key || key === "||") return;
    // 一个编辑器只属于一个按钮
    for (const k of Object.keys(this.keys)) if (k !== name && this.keys[k] === key) delete this.keys[k];
    this.keys[name] = key;
    try { this.storageService.store(OC_PAGE_TOGGLE_STORAGE_KEY, JSON.stringify(this.keys), -1 /* APPLICATION */, 1 /* MACHINE */); } catch {}
    this.update();
  }
  async toggle(page, commandService) {
    // AllDe ae-fix13b: 按点击这一刻的真实状态决定：显示着（标签或停靠窗口）→ 全部关掉；只剩收起的停靠窗口 → 把它显示出来；都没有 → 打开
    const docked = this.docked(page.name);
    const shown = docked.filter((v) => this.ocShown(v));
    const open = this.matching(page.name);
    if (shown.length || open.length) {
      this.contextKeys.get(page.name)?.set(false);
      for (const v of docked) ocPageDockClose(v);
      for (const id2 of open) {
        try { await this.editorService.closeEditor(id2); } catch {}
      }
      this.update();
      return;
    }
    if (docked.length) {
      const vs = OC_PAGE_DOCK_GUIDE?.viewsService;
      try {
        const fl = OC_DOCK_STATE?.floats;
        const cid = OC_PAGE_DOCK.get(docked[0])?.containerId;
        const f = cid && fl?.get?.(cid);
        if (f?.frame) f.frame.style.display = "";
      } catch {}
      try { await vs?.openView(docked[0], true); } catch {}
      this.update();
      if (this.isOpen(page.name)) return;
      for (const v of docked) ocPageDockClose(v);
    }
    this.contextKeys.get(page.name)?.set(true);
    if (page.viewType || page.typeId) {
      try { await commandService.executeCommand(page.command); }
      finally { this.update(); }
      return;
    }
    const before = this.editorService.activeEditor;
    const learned = new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; listener.dispose(); clearTimeout(timer); resolve(v); } };
      const listener = this.editorService.onDidActiveEditorChange(() => finish(this.editorService.activeEditor));
      const timer = setTimeout(() => finish(void 0), 4e3);
    });
    try {
      await commandService.executeCommand(page.command);
    } catch (e) {
      this.update();
      throw e;
    }
    let editor = this.editorService.activeEditor !== before ? this.editorService.activeEditor : void 0;
    if (!editor) editor = await learned;
    if (editor) this.remember(page.name, editor);
    this.update();
  }
};
AllDePageToggleController = __decorateClass([
  __decorateParam(0, IEditorService),
  __decorateParam(1, IStorageService),
  __decorateParam(2, IContextKeyService)
], AllDePageToggleController);
registerWorkbenchContribution2(AllDePageToggleController.ID, AllDePageToggleController, WorkbenchPhase.BlockRestore);
var OC_INLINE_PAGE_ICONS_WOFF_B64 = "d09GRgABAAAAAAWkAAoAAAAACeAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABYAAAACoAAABgIiQxnmNtYXAAAAGYAAAALQAAADQADOBWZ2x5ZgAAAdQAAAMxAAAHMptR3dFoZWFkAAAA9AAAADYAAAA2LnVIt2hoZWEAAAEsAAAAGgAAACQCRgFBaG10eAAAAYwAAAAKAAAACgE/AABsb2NhAAAByAAAAAoAAAAKBZIDVm1heHAAAAFIAAAAGAAAACAAEAGybmFtZQAABQgAAABdAAAAdRygiI1wb3N0AAAFaAAAADkAAABgQuZVqQABAAAAAQAA/ExNDF8PPPUAAQEsAAAAAOccpL8AAAAA5ytkqAAAABMBGQEZAAAAAwACAAAAAAAAeJxjYGRgYNRhYICSwoySDIwMqIARAA2xAIsAAHicY2BkYGBgYdzAwM0AAkwMaAAAExQAxHicY2Bm1GGcwMDKwMJABBBAYtsDAQPDA8YHTIw6ID6ERAEKDAwArvUEFAAAASwAAAAAAAAAEwAAeJxjYGBgYmBgYAZiESDJCKZZGBSANAsQAvkPmP//B5KM//8DBUHyDABZwQZAAAAAAAAAAAH5A1YDmQAAeJyNVbuO2zoQ5ZtyEmQDybSwyAYLWIBVLPZasixrUySLPIogSJtmgXXrIs3+Q9KlTv7hVre7fX5g2/xOzgxp7yMBHJkaksPhnDkjDi2cKEQhD+Wh+CR+yjdyI7/K/4Qopm1Fzftp5afBO09yjEEITQjjNozLchzKcVdOSpILDLqu4bYYhqYbIFf9sOhJLvuh6ftlWy/7elnXy4rkrKqnLWTXVLewvB9HLAwYi+BCOWkZqy0XJYAS1qIlLALqhmYgLMhl36/afln1wJr1hAVJWFXCIjjvG8ZygdkxNcYiUg0YMalJRAQ7ALXDgkkBJVJbtpAgxa1maoBgdozly+7YPFMH5sTM9QtzrruhSypd+RNVV1CrcxPVOpTBBxiruY3aN7KQRkpNDULhJ1OnoxbLRex4miyiDWuw/ULmOy83NjuLuP1PJveMLvZD6f0B/1AqbcSCUrm6MVJXv63dnl6p25j3V3GC72fmen/y/sLke+xMVG0fzYR58/f9Ptb7E7f+zUueiF7fTtH13SR8S/7Y17e7a5d3E3SZVoXQQogj+UQ+lnN5Ll+j1mfeTY7zEA6KqpoXfX9uysmKDvQMp3jGZeLKyTD4cZtakyQugpJqBpIHi0CSxh03FE+bZBzsNE0XB1TDdFm0Q5RUXS0Xc0sFFmXDGqrtON5qaEp12Dd93bQ1JK6Yhq8VGrAGDdPpbhV3Adug/mfVFHcLMVsNKxRu6f8f4QOYzIGwc9ZYo7VWKYNaG2Ots44uQ34yvGxqrTUwTRlX0qhcZhgYSvqpwacdPVPJk0QHT/je1krnpJPwI7NMsuAOb/xhDQbO0lkz2/2Sv6RGLFbCA2Jg2+daPVA2e0eL5u3pqXykRsYBDWBk61LcWQqeGSJsjju61WzqtqbJUoeRHv1DZwo8EJy1I2UNY1LAKeYUNDveZiNWpsYRvyFLdLMty2zLm3bKHVWqAv1Sji60yuwpcJ0eHx0J8XD3X6WFx+wA81I8FceiErU4wUnuQjV0fVWm3qd+4D6+AW+Nt7i6Kt6//8zyX5ZHef5qs/mY4/m42cjDy/zs1bo4e31ZnK0/fCmK+XpeFOIX7hqSLQAAAHicLYhBCoAgFAVHC6JNu3ZdwUWbDuINQkWEUDG6f99oFo+ZB4wcKDqK5duOZpIaUOMsz8b6u5Z3LzVkV3wwyZV82xCf62wUKoGME/NihvR55sZKRx4uTtoLv5kRyAAAAHicY2BiwA9YGBgYmRiZGVl48wtS85LzU1J1y/OLskXgvMTSkvzcxJLM/LxiIRQlaTn55cUAOEYVGQAAAA==";
function ocPageToggleEnsureStyles() {
  const doc = globalThis.document;
  if (!doc) return;
  if (!doc.head) {
    doc.addEventListener("DOMContentLoaded", () => ocPageToggleEnsureStyles(), { once: true });
    return;
  }
  if (doc.getElementById("oc-page-toggle-style")) return;
  const style = doc.createElement("style");
  style.id = "oc-page-toggle-style";
  // Preload AllDe custom titlebar icons inline so Work/Automations/Blueprint icons render on frame 0 without waiting for extension icon scanning
  style.textContent = `@font-face{font-family:"allde-inline-icons";src:url("data:font/woff;base64,${OC_INLINE_PAGE_ICONS_WOFF_B64}") format("woff");font-weight:normal;font-style:normal;font-display:block}` +
    `.codicon-allde-work:before{content:"\\e001";font-family:"allde-inline-icons",var(--vscode-icon-allde-work-font-family)}` +
    `.codicon-allde-automations:before{content:"\\e002";font-family:"allde-inline-icons",var(--vscode-icon-allde-automations-font-family)}` +
    `.codicon-allde-workflows:before{content:"\\e003";font-family:"allde-inline-icons",var(--vscode-icon-allde-workflows-font-family)} `;
  // 打开中的页面按钮（toggled = .checked）显示为蓝色
  style.textContent += ".monaco-workbench .pane-header .actions .action-label.checked, .monaco-workbench .composite.title .title-actions .action-label.checked, .monaco-workbench .title-actions .action-label.checked, .monaco-workbench .agent-sessions-toolbar .action-label.checked, .monaco-workbench .part.titlebar .command-center .action-label.checked { color: var(--vscode-textLink-foreground, #3794ff) !important; background-color: color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 18%, transparent) !important; border-color: transparent !important; outline: none !important; box-shadow: none !important; border-radius: 4px; }";
  // AllDe ae-fix20: 顶部中间的页面按钮和原来聊天标题栏里一样大小、悬停底色，打开中的显示蓝色
  style.textContent += " .monaco-workbench .part:has(> .content .composite#workbench\\.panel\\.chat:not([style*=\"display: none\"])) > .composite.title .title-actions .action-item:has(.codicon-toolbar-more, .codicon-more), .monaco-workbench .pane:has(> .pane-body .chat-widget) > .pane-header .actions .action-item:has(.codicon-toolbar-more, .codicon-more){display:none!important}";
  // AllDe ae-fix22: 停靠到侧栏/面板/格子里的页面按宽度自适应
  style.textContent += " .oc-pane-dock-host{container-type:inline-size} .oc-pane-dock-host .management-content{min-width:0!important;max-width:100%} @container (max-width: 640px){.oc-pane-dock-host [class*=allde-bridge]{max-width:100%!important;min-width:0!important;box-sizing:border-box} .oc-pane-dock-host .allde-bridge-card-header,.oc-pane-dock-host .allde-bridge-hero-header-right,.oc-pane-dock-host .allde-bridge-hero-actions,.oc-pane-dock-host [class*=allde-bridge][class*=actions],.oc-pane-dock-host [class*=allde-bridge][class*=header]{flex-wrap:wrap!important;justify-content:flex-start!important} .oc-pane-dock-host .allde-bridge-card,.oc-pane-dock-host .allde-bridge-hero{padding:12px!important} .oc-pane-dock-host .allde-bridge-cleanup-button,.oc-pane-dock-host .allde-bridge-state{margin-left:0!important} .oc-pane-dock-host .management-content>*{margin-left:8px!important;margin-right:8px!important;padding-left:0!important;padding-right:0!important}}";
  // AllDe ae-fix23: 页面放进侧栏/右侧栏/面板后不再多出一行页面名字
  style.textContent += " .monaco-workbench .part:has(> .content > .composite[id^=\"allde.pageDockC.\"]:not([style*=\"display: none\"])) > .composite.title{display:none!important}";
  // AllDe ae-fix25: 聊天不管在哪个容器都不显示“…”；停靠页面窄宽度下去掉层层内边距、标题行能换行
  style.textContent += " .monaco-workbench .part:has(> .content > .composite:not([style*=\"display: none\"]) .interactive-session) > .composite.title .title-actions .action-item:has(.codicon-toolbar-more,.codicon-more){display:none!important}";
  style.textContent += " @container (max-width: 640px){.oc-pane-dock-host .management-content>*{margin-left:0!important;margin-right:0!important}.oc-pane-dock-host .contributed-section-container{padding:6px 0 12px!important}.oc-pane-dock-host .allde-bridge{padding:6px 8px 24px!important;max-width:none!important;gap:10px!important}/* ae-fix26 */.oc-pane-dock-host .allde-bridge details.allde-bridge-card>summary{display:grid!important;grid-template-columns:auto 1fr auto;column-gap:10px;row-gap:6px;align-items:center}.oc-pane-dock-host .allde-bridge details.allde-bridge-card>summary>*{grid-column:2/4;min-width:0}.oc-pane-dock-host .allde-bridge details.allde-bridge-card>summary>.allde-bridge-state{grid-column:2;justify-self:start;margin-left:0!important}.oc-pane-dock-host .allde-bridge details.allde-bridge-card>summary>.allde-bridge-switch{grid-column:3}.oc-pane-dock-host .allde-bridge details.allde-bridge-card>summary>.allde-bridge-state:last-child{grid-column:2/4}.oc-pane-dock-host .allde-bridge-connection-details{white-space:normal!important}}";
  style.textContent += " .monaco-workbench .part.titlebar .command-center .monaco-toolbar .action-item .action-label{width:16px;height:16px;padding:3px;border-radius:5px;opacity:1;color:var(--vscode-icon-foreground,var(--vscode-foreground))} .monaco-workbench .part.titlebar .command-center .monaco-toolbar .action-item:hover .action-label:not(.checked){background-color:var(--vscode-toolbar-hoverBackground)} .monaco-workbench .part.titlebar .command-center .monaco-toolbar .actions-container{gap:2px}";
  doc.head.appendChild(style);
}
ocPageToggleEnsureStyles();
for (const page of OC_PAGE_TOGGLES) {
  registerAction2(class extends Action2 {
    constructor() {
      super({
        id: `allde.pageToggle.${page.name}`,
        title: { value: page.title, original: page.title },
        category: CHAT_CATEGORY,
        icon: page.icon,
        f1: false,
        toggled: { condition: ContextKeyExpr.equals(ocPageOpenContextKey(page.name), true), title: `\u5173\u95ED${page.title}` },
        // AllDe ae-fix18: 页面按钮从聊天标题栏移到窗口最上面中间（命令中心），和聊天无关，侧栏全收起也能点
        // allde-ui-borders-20261217: 恢复全部平铺（撤回 ui-unify 的「更多页面」收纳）
        menu: [{ id: MenuId.CommandCenter, group: "navigation", order: page.order, when: ContextKeyExpr.notEquals(`config.allde.titleBar.buttons.${page.name}`, false) }]
      });
    }
    async run(accessor) {
      const commandService = accessor.get(ICommandService);
      if (!ocPageToggleController) return commandService.executeCommand(page.command);
      return ocPageToggleController.toggle(page, commandService);
    }
  });
}

// AllDe ae-float-p14: AE 式浮动面板实现
var OC_AE_FLOAT_PART_CLASS = { 0: "sidebar", 1: "panel", 2: "auxiliarybar" };
function ocAeFloatStyle(doc) {
  if (doc.getElementById("oc-ae-float-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-ae-float-style";
  st.textContent = `
.oc-ae-float{position:fixed;z-index:35;display:flex;flex-direction:column;min-width:80px;min-height:80px;
 background:var(--vscode-sideBar-background,var(--vscode-editor-background));border:1px solid var(--ad-card-border,var(--vscode-widget-border,rgba(128,128,128,.28)));border-radius:12px;
 box-shadow:var(--ad-shadow-flyout,0 16px 42px rgba(0,0,0,.42),0 3px 10px rgba(0,0,0,.22));
 transition:opacity .16s ease,transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s ease,border-color .14s cubic-bezier(.2,0,0,1)}
.oc-ae-float.oc-enter{opacity:0;transform:scale(.96) translateY(6px)}
.oc-ae-float.oc-leave{opacity:0;transform:scale(.97);pointer-events:none}
.oc-ae-float.oc-fly{transition:left .22s cubic-bezier(.2,.8,.2,1),top .22s cubic-bezier(.2,.8,.2,1),width .22s cubic-bezier(.2,.8,.2,1),height .22s cubic-bezier(.2,.8,.2,1),opacity .16s ease}
.oc-ae-float.oc-moving{box-shadow:0 22px 54px rgba(0,0,0,.48),0 4px 14px rgba(0,0,0,.26)}
.oc-ae-float.oc-moving .oc-ae-float-body,.oc-ae-float.oc-resizing .oc-ae-float-body{pointer-events:none}
.oc-ae-float:hover,.oc-ae-float.oc-focused{border-color:var(--ad-line-hover,var(--vscode-focusBorder))}
.oc-ae-float-head{flex:0 0 32px;display:flex;align-items:center;gap:2px;padding:0 5px 0 8px;user-select:none;cursor:grab;border-radius:12px 12px 0 0;
 background:var(--vscode-sideBarSectionHeader-background,var(--vscode-editorGroupHeader-tabsBackground));border-bottom:1px solid var(--vscode-sideBarSectionHeader-border,var(--vscode-panel-border,transparent))}
.oc-ae-float.oc-moving .oc-ae-float-head{cursor:grabbing}
.oc-ae-float-tab{position:relative;display:flex;align-items:center;height:24px;padding:0 10px;font-size:11px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;border-radius:6px;
 color:var(--vscode-sideBarTitle-foreground,var(--vscode-foreground));white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:70%;cursor:grab;transition:background-color .12s ease}
.oc-ae-float-tab:hover{background:var(--vscode-toolbar-hoverBackground)}
.oc-ae-float-tab::after{content:"";position:absolute;left:10px;right:10px;bottom:0;height:2px;border-radius:1px;background:var(--vscode-focusBorder);opacity:0;transition:opacity .12s ease}
.oc-ae-float.oc-focused .oc-ae-float-tab::after{opacity:1}
.oc-ae-float-fill{flex:1;align-self:stretch}
.oc-ae-float-btn{display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:6px;cursor:pointer;color:var(--vscode-icon-foreground,var(--vscode-foreground));opacity:.75;transition:opacity .12s ease,background-color .12s ease}
.oc-ae-float-btn:hover{opacity:1;background:var(--vscode-toolbar-hoverBackground)}
.oc-ae-float-body{flex:1;position:relative;overflow:hidden;border-radius:0 0 12px 12px}
.oc-ae-float-body>*{height:100%}
.oc-ae-float-rz{position:absolute;z-index:2}
.oc-ae-float-rz-n,.oc-ae-float-rz-s{left:10px;right:10px;height:6px;cursor:ns-resize}
.oc-ae-float-rz-n{top:-3px}.oc-ae-float-rz-s{bottom:-3px}
.oc-ae-float-rz-e,.oc-ae-float-rz-w{top:10px;bottom:10px;width:6px;cursor:ew-resize}
.oc-ae-float-rz-e{right:-3px}.oc-ae-float-rz-w{left:-3px}
.oc-ae-float-rz-ne,.oc-ae-float-rz-nw,.oc-ae-float-rz-se,.oc-ae-float-rz-sw{width:12px;height:12px}
.oc-ae-float-rz-ne{top:-3px;right:-3px;cursor:nesw-resize}.oc-ae-float-rz-sw{bottom:-3px;left:-3px;cursor:nesw-resize}
.oc-ae-float-rz-nw{top:-3px;left:-3px;cursor:nwse-resize}.oc-ae-float-rz-se{bottom:-3px;right:-3px;cursor:nwse-resize}
.oc-ae-float-dock{display:none!important}
@media (prefers-reduced-motion:reduce){.oc-ae-float,.oc-ae-float.oc-fly{transition:none}}
`;
  doc.head.appendChild(st);
}
async function ocAeFloatContainer(guide, cid) {
  const F = OC_DOCK_STATE.floats;
  const old = F.get(cid);
  if (old) {
    old.frame.style.display = "";
    return true;
  }
  const vds = guide.viewDescriptorService, vs = guide.viewsService, ls = guide.layoutService;
  const vc = vds.getViewContainerById(cid);
  if (!vc) return false;
  const loc = vds.getViewContainerLocation(vc);
  if (loc !== 0 && loc !== 1 && loc !== 2) return false;
  const comp = await vs.openViewContainer(cid, false);
  const host = comp?.getContainer?.();
  const inner = host?.firstElementChild;
  if (!inner) return false;
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  ocAeFloatStyle(doc);
  const title = (ocAeVcTitle(vc)) || cid;
  const r0 = host.getBoundingClientRect();
  // AllDe free-size: 浮窗沿用原来的大小（只限制在窗口内），不再卡 320~520 × 260~560
  const w = Math.round(Math.max(80, Math.min(r0.width >= 80 ? r0.width : 360, win.innerWidth - 16)));
  const h = Math.round(Math.max(80, Math.min(r0.height >= 80 ? r0.height : 420, win.innerHeight - 16)));
  const frame = doc.createElement("div");
  frame.className = "oc-ae-float";
  // AllDe ae-float-p18: 新外形 + 动效（从原位置飞出、淡入、拖动阴影、边角缩放、关闭淡出）
  const goal = { width: w + "px", height: h + "px", left: Math.round((win.innerWidth - w) / 2) + "px", top: Math.round((win.innerHeight - h) / 3) + "px" };
  const canFly = r0.width > 40 && r0.height > 40;
  Object.assign(frame.style, canFly ? { width: r0.width + "px", height: r0.height + "px", left: r0.left + "px", top: r0.top + "px" } : goal);
  const head = doc.createElement("div");
  head.className = "oc-ae-float-head";
  const tab = doc.createElement("div");
  tab.className = "oc-ae-float-tab";
  tab.textContent = title;
  const fill = doc.createElement("div");
  fill.className = "oc-ae-float-fill";
  const dockBtn = doc.createElement("div");
  dockBtn.className = "oc-ae-float-btn codicon codicon-pinned";
  ocDockHoverTitle(guide, dockBtn, "\u505C\u9760\u56DE\u539F\u5904");
  const closeBtn = doc.createElement("div");
  closeBtn.className = "oc-ae-float-btn codicon codicon-close";
  ocDockHoverTitle(guide, closeBtn, "\u5173\u95ED\uFF08\u56DE\u5230\u539F\u5904\uFF09");
  head.append(tab, fill, dockBtn, closeBtn);
  const body = doc.createElement("div");
  body.className = "oc-ae-float-body";
  frame.append(head, body);
  const dockHint = doc.createElement("div");
  dockHint.className = "oc-ae-float-dock";
  (ls.mainContainer ?? doc.body).append(frame, dockHint);
  for (const d of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
    const rz = doc.createElement("div");
    rz.className = "oc-ae-float-rz oc-ae-float-rz-" + d;
    rz.dataset.ocRz = d;
    frame.appendChild(rz);
  }
  frame.addEventListener("pointerdown", (e) => {
    const d = e.target?.dataset?.ocRz;
    if (!d || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.target, sx = e.clientX, sy = e.clientY;
    const r = { l: frame.offsetLeft, t: frame.offsetTop, w: frame.offsetWidth, h: frame.offsetHeight };
    el.setPointerCapture?.(e.pointerId);
    frame.classList.add("oc-resizing");
    let raf = 0;
    let pendingBox = null;
    const applyResizeBox = () => {
      if (!pendingBox) return;
      const b = pendingBox;
      pendingBox = null;
      Object.assign(frame.style, { left: b.l + "px", top: b.t + "px", width: b.w2 + "px", height: b.h2 + "px" });
    };
    const mv = (ev) => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      let l = r.l, t = r.t, w2 = r.w, h2 = r.h;
      if (d.includes("e")) w2 = r.w + dx;
      if (d.includes("s")) h2 = r.h + dy;
      if (d.includes("w")) { w2 = r.w - dx; l = r.l + dx; }
      if (d.includes("n")) { h2 = r.h - dy; t = r.t + dy; }
      if (w2 < 80) { if (d.includes("w")) l -= 80 - w2; w2 = 80; }
      if (h2 < 80) { if (d.includes("n")) t -= 80 - h2; h2 = 80; }
      if (t < 0) { h2 += t; t = 0; }
      pendingBox = { l, t, w2, h2 };
      if (!raf) raf = win.requestAnimationFrame(() => {
        raf = 0;
        applyResizeBox();
      });
    };
    const up = () => {
      if (raf) {
        win.cancelAnimationFrame(raf);
        raf = 0;
      }
      applyResizeBox();
      el.removeEventListener("pointermove", mv);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      frame.classList.remove("oc-resizing");
      relayout();
    };
    el.addEventListener("pointermove", mv);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
  }, true);
  if (canFly) {
    frame.classList.add("oc-fly");
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
      Object.assign(frame.style, goal);
      setTimeout(() => {
        frame.classList.remove("oc-fly");
        try {
          relayout();
        } catch {
        }
      }, 240);
    }));
  } else {
    frame.classList.add("oc-enter");
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => frame.classList.remove("oc-enter")));
  }
  body.appendChild(inner);
  const state = { frame, inner, host, comp, loc, restoring: false, disposed: false };
  F.set(cid, state);
  // 原位置：同一区域还有别的视图就切过去，否则收起这一栏
  const others = vds.getViewContainersByLocation(loc).filter((c) => c.id !== cid && vds.getViewContainerModel(c).activeViewDescriptors.length > 0);
  try {
    if (others.length) await vs.openViewContainer(others[0].id, false);
    else ls.setPartHidden(true, OC_PART_IDS[loc]);
  } catch {
  }
  try {
    comp.setVisible?.(true);
  } catch {
  }
  const relayout = () => {
    if (state.disposed) return;
    try {
      comp.layout?.({ width: body.clientWidth, height: body.clientHeight });
    } catch {
    }
  };
  const ro = new win.ResizeObserver(relayout);
  ro.observe(body);
  relayout();
  const putBack = () => {
    if (state.disposed) return;
    state.disposed = true;
    ro.disconnect();
    visL?.dispose?.();
    try {
      state.cleanup?.();
    } catch {
    }
    host.appendChild(inner);
    ocAeFloatLeave(frame);
    dockHint.remove();
    F.delete(cid);
  };
  const dockTo = (location) => {
    state.restoring = true;
    putBack();
    guide.moveContainerToLocationAndOpen(cid, location);
    try {
      ls.setPartHidden(false, OC_PART_IDS[location]);
    } catch {
    }
    setTimeout(() => {
      try {
        ls.layout?.();
      } catch {
      }
    }, 0);
  };
  // 有人从活动栏/命令重新打开这个视图组：自动停靠回去
  // AllDe ae-float-p16: 浮窗期间原位置不保留副本：活动栏图标隐藏；点开只把浮窗提到最前
  const reShow = async () => {
    try {
      const curLoc = vds.getViewContainerLocation(vc);
      const others2 = vds.getViewContainersByLocation(curLoc).filter((c) => c.id !== cid && vds.getViewContainerModel(c).activeViewDescriptors.length > 0);
      if (others2.length) await vs.openViewContainer(others2[0].id, false);
      else ls.setPartHidden(true, OC_PART_IDS[curLoc]);
    } catch {
    }
    try {
      comp.setVisible?.(true);
    } catch {
    }
    relayout();
  };
  // AllDe ae-float-p17: 视图组被注销（比如任务放回聊天）就把浮窗一起关掉
  state.close = () => {
    if (state.disposed) return;
    state.disposed = true;
    try {
      ro.disconnect();
      visL?.dispose?.();
      state.cleanup?.();
    } catch {
    }
    ocAeFloatLeave(frame);
    dockHint.remove();
    F.delete(cid);
  };
  const hideIcons = () => {
    if (!state.disposed && !vds.getViewContainerById(cid)) {
      state.close();
      return;
    }
    ocAeFloatHideIcons(doc, title, !state.disposed);
  };
  const iconTimer = win.setInterval(hideIcons, 1200);
  hideIcons();
  const locL = vds.onDidChangeContainerLocation?.((e) => {
    if (e?.viewContainer?.id === cid && !state.disposed) {
      state.restoring = true;
      putBack();
    }
  });
  state.cleanup = () => {
    win.clearInterval(iconTimer);
    locL?.dispose?.();
    state.dnd?.dispose?.();
    ocAeFloatHideIcons(doc, title, false);
  };
  const visL = vs.onDidChangeViewContainerVisibility?.((e) => {
    if (e.id === cid && e.visible && !state.restoring && !state.disposed && !(state.dragUntil > Date.now())) {
      for (const s2 of F.values()) s2.frame.style.zIndex = "35";
      frame.style.zIndex = "36";
      frame.style.display = "";
      setTimeout(reShow, 0);
      return;
    }
    if (e.id === cid && e.visible && !state.restoring && !state.disposed) {
      putBack();
      setTimeout(() => {
        try {
          ls.layout?.();
        } catch {
        }
      }, 0);
    }
  });
  dockBtn.addEventListener("click", () => dockTo(loc));
  closeBtn.addEventListener("click", () => dockTo(loc));
  state.dockBack = () => dockTo(loc); // view-appearance-20261210：工作区切换时把不需要的浮窗停靠回原处
  frame.addEventListener("focusin", () => frame.classList.add("oc-focused"));
  frame.addEventListener("focusout", () => frame.classList.remove("oc-focused"));
  frame.addEventListener("pointerdown", () => {
    for (const s2 of F.values()) s2.frame.style.zIndex = "35";
    frame.style.zIndex = "36";
  }, true);
  // 拖动标签头 = 移动浮窗；松手在侧栏/右侧栏/底部面板上（或窗口左/右/下边缘）= 停靠到那里
  const dockTarget = (x, y) => {
    const root = ls.mainContainer ?? doc.body;
    const rr = root.getBoundingClientRect();
    const edge = 28;
    const sideLeft = (ls.getSideBarPosition?.() ?? 0) === 0;
    const leftLoc = sideLeft ? 0 : 2, rightLoc = sideLeft ? 2 : 0;
    if (x - rr.left < edge) return { loc: leftLoc, rect: [rr.left, rr.top, 240, rr.height] };
    if (rr.right - x < edge) return { loc: rightLoc, rect: [rr.right - 240, rr.top, 240, rr.height] };
    if (rr.bottom - y < edge) return { loc: 1, rect: [rr.left, rr.bottom - 200, rr.width, 200] };
    for (const l of [0, 2, 1]) {
      const el = root.querySelector(".part." + OC_AE_FLOAT_PART_CLASS[l]);
      if (!el || el.offsetParent === null) continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return { loc: l, rect: [r.left, r.top, r.width, r.height] };
    }
    return void 0;
  };
  head.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.target === dockBtn || e.target === closeBtn || tab.contains(e.target)) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    const fl = frame.offsetLeft, ft = frame.offsetTop;
    const fw = frame.offsetWidth;
    let raf = 0;
    let pendingPos = null;
    const flushMove = () => {
      if (!pendingPos) return;
      const p = pendingPos;
      pendingPos = null;
      frame.style.left = p.left + "px";
      frame.style.top = p.top + "px";
    };
    head.setPointerCapture?.(e.pointerId);
    frame.classList.add("oc-moving");
    const move = (ev) => {
      // 可以自由拖到任何位置，甚至部分移出窗口；只保证标题栏留 60px 在窗口里，免得再也抓不回来
      pendingPos = {
        left: Math.round(Math.min(win.innerWidth - 60, Math.max(60 - fw, fl + ev.clientX - sx))),
        top: Math.round(Math.min(win.innerHeight - 30, Math.max(0, ft + ev.clientY - sy)))
      };
      if (!raf) raf = win.requestAnimationFrame(() => {
        raf = 0;
        flushMove();
      });
    };
    const up = () => {
      if (raf) {
        win.cancelAnimationFrame(raf);
        raf = 0;
      }
      flushMove();
      frame.classList.remove("oc-moving");
      head.removeEventListener("pointermove", move);
      head.removeEventListener("pointerup", up);
      head.removeEventListener("pointercancel", up);
    };
    head.addEventListener("pointermove", move);
    head.addEventListener("pointerup", up);
    head.addEventListener("pointercancel", up);
  });
  tab.style.cursor = "grab";
  ocDockHoverTitle(guide, tab, "\u62D6\u52A8\u6807\u7B7E\u505C\u9760\uFF1B\u62D6\u6807\u9898\u680F\u7A7A\u767D\u5904\u79FB\u52A8\u6D6E\u7A97");
  try {
    state.dnd = CompositeDragAndDropObserver.INSTANCE.registerDraggable(tab, () => ({ type: "composite", id: cid }), {});
  } catch (error) {
    guide.logService?.warn?.("[AllDe] float tab drag failed", error);
  }
  tab.addEventListener("dragstart", () => {
    state.dragUntil = Infinity;
    setTimeout(() => {
      frame.style.pointerEvents = "none";
      frame.style.opacity = "0.5";
    }, 0);
  });
  tab.addEventListener("dragend", () => {
    state.dragUntil = Date.now() + 1500;
    frame.style.pointerEvents = "";
    frame.style.opacity = "";
  });
  head.addEventListener("dblclick", (e) => {
    if (e.target === dockBtn || e.target === closeBtn) return;
    dockTo(loc);
  });
  return true;
}

// AllDe ae-float-p16: 浮出的视图组不在活动栏/面板标签上留图标
function ocAeFloatHideIcons(doc, title, on) {
  for (const el of doc.querySelectorAll(".composite-bar .action-item, .activitybar .action-item")) {
    const lab = el.querySelector(".action-label");
    const t = (lab?.getAttribute("aria-label") || lab?.textContent || el.getAttribute("aria-label") || "").trim();
    const hit = t === title || t.startsWith(title + " ") || t.startsWith(title + "(") || t.startsWith(title + "\uFF08");
    if (!hit) continue;
    if (on) el.classList.add("oc-ae-floated-hidden");
    else el.classList.remove("oc-ae-floated-hidden");
  }
  if (!doc.getElementById("oc-ae-floated-hidden-style")) {
    const st = doc.createElement("style");
    st.id = "oc-ae-floated-hidden-style";
    st.textContent = ".oc-ae-floated-hidden{display:none!important}";
    doc.head.appendChild(st);
  }
}

// AllDe ae-float-p18: 浮窗关闭淡出；停靠罗盘、预览框、方块的过渡动效
function ocAeFloatLeave(frame) {
  ocDockHoverDispose(frame);
  ocDockCleanupSoon(void 0, "float closed");
  frame.classList.add("oc-leave");
  setTimeout(() => frame.remove(), 170);
}
function ocAeMotionStyle(doc) {
  if (doc.getElementById("oc-ae-motion-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-ae-motion-style";
  st.textContent = `
@keyframes ocAeCompassIn{from{opacity:0}to{opacity:1}}
.oc-ae-dock-compass{animation:ocAeCompassIn .16s cubic-bezier(.2,.8,.2,1)}
.oc-ae-dock-tile{transition:transform .12s cubic-bezier(.2,.8,.2,1),background-color .12s ease,box-shadow .12s ease,border-color .12s ease}
.oc-ae-dock-tile:hover,.oc-ae-dock-tile.active{transform:scale(1.08)}
.oc-ae-dock-preview{border-radius:6px;transition:left .14s cubic-bezier(.2,.8,.2,1),top .14s cubic-bezier(.2,.8,.2,1),width .14s cubic-bezier(.2,.8,.2,1),height .14s cubic-bezier(.2,.8,.2,1),opacity .12s ease}
.oc-ae-dock-label{transition:opacity .12s ease}
@media (prefers-reduced-motion:reduce){.oc-ae-dock-compass{animation:none}.oc-ae-dock-tile,.oc-ae-dock-preview,.oc-ae-dock-label{transition:none}}
`;
  doc.head.appendChild(st);
}
// AllDe chat-preview-step08: 对话里点开的资源都在中间编辑区预览；编辑区本身不能预览的（HTML 运行、PDF、字体）用预览页，Markdown 用内置预览，本地网页用内置浏览器。
var OC_PREVIEW_PAGE_KINDS = new Set(["html", "pdf", "font", "markdown", "web"]);
var OC_PREVIEW_EXT = {
  image: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", webp: "image/webp", bmp: "image/bmp", ico: "image/x-icon", svg: "image/svg+xml", avif: "image/avif", apng: "image/apng" },
  audio: { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac", opus: "audio/ogg", weba: "audio/webm" },
  video: { mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4", ogv: "video/ogg" },
  html: { html: "text/html", htm: "text/html", xhtml: "application/xhtml+xml" },
  pdf: { pdf: "application/pdf" },
  markdown: { md: "text/markdown", markdown: "text/markdown", mdown: "text/markdown", mkd: "text/markdown" },
  table: { csv: "text/csv", tsv: "text/tab-separated-values" },
  json: { json: "application/json", jsonc: "application/json", json5: "application/json", geojson: "application/geo+json", jsonl: "application/jsonl", ndjson: "application/jsonl" },
  text: { txt: "text/plain", log: "text/plain", text: "text/plain" },
  font: { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" }
};
var OC_PREVIEW_STATE = { bypass: 0, lastChatInput: 0 };
var OC_PREVIEW_CHAT_SELECTOR = ".interactive-session, .chat-widget, .interactive-item-container, [class*='allde-bridge'], [class*='allde-chat']";
function ocPreviewExt(uri) {
  const p = (uri?.path || "").toLowerCase();
  const slash = p.lastIndexOf("/");
  const dot = p.lastIndexOf(".");
  return dot > slash ? p.slice(dot + 1) : "";
}
function ocPreviewKindOf(uri) {
  const ext = ocPreviewExt(uri);
  for (const kind of Object.keys(OC_PREVIEW_EXT)) {
    if (OC_PREVIEW_EXT[kind][ext]) return { kind, mime: OC_PREVIEW_EXT[kind][ext] };
  }
  return void 0;
}
function ocPreviewIsLocalWeb(uri) {
  if (!uri || uri.scheme !== "http" && uri.scheme !== "https") return false;
  const host = (uri.authority || "").replace(/^.*@/, "").replace(/:\d+$/, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]" || host.endsWith(".localhost");
}
function ocPreviewName(uri, fallback) {
  let name = (uri?.path || "").split("/").pop() || fallback || "\u9884\u89C8";
  try {
    name = decodeURIComponent(name);
  } catch {
  }
  return uri && (uri.scheme === "http" || uri.scheme === "https") ? uri.authority + (uri.path && uri.path !== "/" ? uri.path : "") : name;
}
function ocPreviewItemFor(uri) {
  if (!uri || typeof uri !== "object") return void 0;
  if (ocPreviewIsLocalWeb(uri)) return { kind: "web", uri, name: ocPreviewName(uri) };
  if (uri.scheme === "http" || uri.scheme === "https" || uri.scheme === "command" || uri.scheme === "mailto") return void 0;
  const k = ocPreviewKindOf(uri);
  if (!k) return void 0;
  try {
    if (OC_PREVIEW_STATE.fileService && !OC_PREVIEW_STATE.fileService.hasProvider(uri)) return void 0;
  } catch {
  }
  return { kind: k.kind, mime: k.mime, uri: uri.with({ fragment: "" }), name: ocPreviewName(uri) };
}
function ocPreviewPageItem(uri) {
  const item = ocPreviewItemFor(uri);
  if (!item) return void 0;
  if (item.kind === "image" && ocPreviewExt(uri) === "svg") return { ...item, kind: "html" };
  return OC_PREVIEW_PAGE_KINDS.has(item.kind) ? item : void 0;
}
function ocPreviewFromChat() {
  if (Date.now() - OC_PREVIEW_STATE.lastChatInput < 2500) return true;
  try {
    for (const { window: win } of ocPreviewGetWindows()) {
      const active = win.document.activeElement;
      if (active?.closest?.(OC_PREVIEW_CHAT_SELECTOR)) return true;
    }
  } catch {
  }
  return false;
}
function ocPreviewTrackWindow(win) {
  if (!win || win.__ocPreviewTracked) return;
  win.__ocPreviewTracked = true;
  const mark = (e) => {
    try {
      if (e.target?.closest?.(OC_PREVIEW_CHAT_SELECTOR)) OC_PREVIEW_STATE.lastChatInput = Date.now();
      else if (e.type === "pointerdown") OC_PREVIEW_STATE.lastChatInput = 0;
    } catch {
    }
  };
  win.addEventListener("pointerdown", mark, true);
  win.addEventListener("keydown", mark, true);
}
function ocPreviewEscape(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function ocPreviewWebHtml(url) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#fff}iframe{display:block;width:100%;height:100%;border:0}</style></head><body><iframe src="${ocPreviewEscape(url)}" allow="autoplay; clipboard-read; clipboard-write; fullscreen; microphone; camera"></iframe></body></html>`;
}
function ocPreviewHtmlDoc(text, baseHref) {
  const browserDefaults = `<style id="oc-preview-browser-defaults">html{background:#fff;color:#000;color-scheme:light}body{margin:8px;padding:0;color:#000;background:transparent;font-family:initial;font-size:initial;font-weight:initial}a{color:-webkit-link}code{color:inherit;font-family:monospace;font-size:inherit}</style>`;
  const baseTag = (/<base\s/i.test(text) ? "" : `<base href="${ocPreviewEscape(baseHref)}">`) + browserDefaults;
  if (/<head[^>]*>/i.test(text)) return text.replace(/<head[^>]*>/i, (m) => m + baseTag);
  if (/<html[^>]*>/i.test(text)) return text.replace(/<html[^>]*>/i, (m) => m + "<head>" + baseTag + "</head>");
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${baseTag}</head><body>${text}</body></html>`;
}
var OC_PREVIEW_DOC_STYLE = `html,body{margin:0;background:transparent;color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:13px}
body{padding:12px 16px;box-sizing:border-box}
pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:var(--vscode-editor-font-family);font-size:var(--vscode-editor-font-size,12px);line-height:1.5}
table{border-collapse:collapse;font-size:12px}
th,td{border:1px solid var(--vscode-panel-border,#8884);padding:3px 8px;text-align:left;white-space:nowrap;max-width:420px;overflow:hidden;text-overflow:ellipsis}
th{position:sticky;top:0;background:var(--vscode-editor-background);font-weight:600}
tr:nth-child(even) td{background:#80808012}
.oc-note{opacity:.7;margin:8px 0;font-size:12px}
.oc-err{color:var(--vscode-errorForeground);white-space:pre-wrap}`;
function ocPreviewTextDoc(inner, extraHead) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${extraHead || ""}<style>${OC_PREVIEW_DOC_STYLE}</style></head><body>${inner}</body></html>`;
}
function ocPreviewFontHtml() {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${OC_PREVIEW_DOC_STYLE}
.s{font-family:ocPreviewFont,sans-serif;margin:6px 0;line-height:1.3;word-break:break-all}
.g{font-family:ocPreviewFont,sans-serif;font-size:28px;letter-spacing:6px;line-height:1.6;word-break:break-all;margin-top:12px}</style></head><body>
<div id="info" class="oc-note">\u52A0\u8F7D\u5B57\u4F53\u2026</div><div id="out"></div>
<script>
window.addEventListener("message",async function(e){var d=e.data;if(!d||d.type!=="ocPreviewLoad")return;
try{var f=new FontFace("ocPreviewFont",d.data);await f.load();document.fonts.add(f);
document.getElementById("info").textContent=(f.family||"")+"  "+(f.style||"")+" "+(f.weight||"");
var t="The quick brown fox jumps over the lazy dog 0123456789 \u6C38\u548C\u4E5D\u5E74\uFF0C\u5C81\u5728\u7678\u4E11";
var h="";[12,16,20,28,40,64].forEach(function(z){h+='<div class="s" style="font-size:'+z+'px">'+z+'px  '+t+'</div>';});
h+='<div class="g">ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 !@#$%^&amp;*()[]{}&lt;&gt;?/\\\\|;:\\'",.~ \u4F60\u597D\u4E16\u754C</div>';
document.getElementById("out").innerHTML=h;}catch(err){document.getElementById("info").className="oc-err";document.getElementById("info").textContent="\u5B57\u4F53\u52A0\u8F7D\u5931\u8D25\uFF1A"+err;}});
</script></body></html>`;
}
function ocPreviewPdfHtml() {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${OC_PREVIEW_DOC_STYLE}
body{padding:8px}#pages{display:flex;flex-direction:column;align-items:center;gap:10px}
canvas{box-shadow:0 1px 4px #0006;background:#fff;max-width:100%}
#bar{position:sticky;top:0;z-index:2;display:flex;gap:6px;align-items:center;justify-content:center;padding:4px;background:var(--vscode-editor-background);font-size:12px}
#bar button{border:0;background:transparent;color:var(--vscode-foreground);cursor:pointer;padding:1px 8px;border-radius:4px;font-size:13px}
#bar button:hover{background:var(--vscode-toolbar-hoverBackground)}</style></head><body>
<div id="bar"><button id="zo">\u2212</button><span id="info">\u52A0\u8F7D PDF\u2026</span><button id="zi">+</button></div><div id="pages"></div>
<script>
var pdfDoc=null,zoom=1,renderSeq=0;
async function renderAll(){var seq=++renderSeq;var host=document.getElementById("pages");host.innerHTML="";
for(var i=1;i<=pdfDoc.numPages;i++){if(seq!==renderSeq)return;var page=await pdfDoc.getPage(i);var v0=page.getViewport({scale:1});
var fit=Math.max(0.2,(document.body.clientWidth-24)/v0.width)*zoom;var dpr=window.devicePixelRatio||1;var vp=page.getViewport({scale:fit*dpr});
var c=document.createElement("canvas");c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);c.style.width=Math.floor(vp.width/dpr)+"px";host.appendChild(c);
await page.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;}}
document.getElementById("zi").onclick=function(){zoom=Math.min(4,zoom*1.25);if(pdfDoc)renderAll();};
document.getElementById("zo").onclick=function(){zoom=Math.max(0.25,zoom/1.25);if(pdfDoc)renderAll();};
window.addEventListener("message",async function(e){var d=e.data;if(!d||d.type!=="ocPdf")return;
try{var lib=await import(URL.createObjectURL(new Blob([d.lib],{type:"text/javascript"})));
lib.GlobalWorkerOptions.workerPort=new Worker(URL.createObjectURL(new Blob([d.worker],{type:"text/javascript"})),{type:"module"});
pdfDoc=await lib.getDocument({data:new Uint8Array(d.data),isEvalSupported:false}).promise;
document.getElementById("info").textContent=pdfDoc.numPages+" \u9875";await renderAll();}
catch(err){var i=document.getElementById("info");i.className="oc-err";i.textContent="PDF \u52A0\u8F7D\u5931\u8D25\uFF1A"+err;}});
</script></body></html>`;
}
async function ocPreviewPdfLib(fileService) {
  if (OC_PREVIEW_STATE.pdfjs) return OC_PREVIEW_STATE.pdfjs;
  const base = URI.joinPath(FileAccess.asFileUri(""), "..", "extensions", "allde", "media", "pdfjs");
  const dec = new TextDecoder("utf-8");
  const [lib, worker] = await Promise.all([
    fileService.readFile(URI.joinPath(base, "pdf.lib.txt")),
    fileService.readFile(URI.joinPath(base, "pdf.worker.txt"))
  ]);
  OC_PREVIEW_STATE.pdfjs = { lib: dec.decode(lib.value.buffer), worker: dec.decode(worker.value.buffer) };
  return OC_PREVIEW_STATE.pdfjs;
}
// 在中间编辑区用「预览页」打开：HTML（可运行）、PDF、字体，以及 Markdown/本地网页的兜底。
var OC_PREVIEW_PAGES = new Map();
var OC_PREVIEW_PAGE_URIS = new WeakMap();
async function ocPreviewRenderPage(wv, item, instantiationService) {
  const fileService = OC_PREVIEW_STATE.fileService;
  const p = item.uri.path;
  const dir = item.uri.with({ path: p.slice(0, p.lastIndexOf("/") + 1), query: "", fragment: "" });
  if (item.kind === "web") {
    wv.contentOptions = { allowScripts: true, localResourceRoots: [] };
    wv.setHtml(ocPreviewWebHtml(item.uri.toString(true)));
  } else if (item.kind === "html") {
    const raw = await fileService.readFile(item.uri);
    const text = new TextDecoder("utf-8").decode(raw.value.buffer);
    wv.contentOptions = { allowScripts: true, allowForms: true, localResourceRoots: [dir] };
    wv.setHtml(ocPreviewHtmlDoc(text, asWebviewUri(dir).toString()));
  } else if (item.kind === "pdf") {
    const [lib, raw] = await Promise.all([ocPreviewPdfLib(fileService), fileService.readFile(item.uri)]);
    wv.contentOptions = { allowScripts: true, localResourceRoots: [] };
    wv.setHtml(ocPreviewPdfHtml());
    const copy = new Uint8Array(raw.value.buffer).slice().buffer;
    wv.postMessage({ type: "ocPdf", lib: lib.lib, worker: lib.worker, data: copy }, [copy]);
  } else if (item.kind === "font") {
    const raw = await fileService.readFile(item.uri);
    wv.contentOptions = { allowScripts: true, localResourceRoots: [] };
    wv.setHtml(ocPreviewFontHtml());
    const copy = new Uint8Array(raw.value.buffer).slice().buffer;
    wv.postMessage({ type: "ocPreviewLoad", data: copy, mime: item.mime || "application/octet-stream" }, [copy]);
  } else if (item.kind === "markdown") {
    const raw = await fileService.readFile(item.uri);
    const text = new TextDecoder("utf-8").decode(raw.value.buffer);
    const body = await instantiationService.invokeFunction((a) => renderMarkdownDocument(text, a.get(IExtensionService), a.get(ILanguageService), {}));
    wv.contentOptions = { allowScripts: false, localResourceRoots: [dir] };
    wv.setHtml(ocPreviewTextDoc(`<div class="markdown-body">${body}</div>`, `<base href="${ocPreviewEscape(asWebviewUri(dir).toString())}"><style>${DEFAULT_MARKDOWN_STYLES}</style>`));
  }
}
// 只创建（或复用）预览页标签，不打开；供编辑器解析器直接替换使用，避免先显示源码再闪一下。
function ocPreviewGetPageInput(item, instantiationService) {
  const key = item.uri.toString();
  let input = OC_PREVIEW_PAGES.get(key);
  if (input && !input.isDisposed()) return input;
  const title = item.name || "";
  input = instantiationService.invokeFunction((a) => {
    const webview = a.get(OcWebviewService).createWebviewOverlay({
      providedViewType: "allde.preview",
      title,
      options: { retainContextWhenHidden: true, enableFindWidget: true },
      contentOptions: { allowScripts: true, localResourceRoots: [] },
      extension: void 0
    });
    return a.get(IInstantiationService).createInstance(WebviewInput, { viewType: "allde.preview", name: title, providedId: "allde.preview", iconPath: void 0 }, webview);
  });
  OC_PREVIEW_PAGES.set(key, input);
  OC_PREVIEW_PAGE_URIS.set(input, item.uri);
  const sub = input.onWillDispose(() => {
    if (OC_PREVIEW_PAGES.get(key) === input) OC_PREVIEW_PAGES.delete(key);
    sub.dispose();
  });
  ocPreviewRenderPage(input.webview, item, instantiationService).catch(() => {});
  return input;
}
async function ocPreviewOpenPage(item, instantiationService, group) {
  const input = ocPreviewGetPageInput(item, instantiationService);
  await instantiationService.invokeFunction((a) => a.get(IEditorService).openEditor(input, { pinned: true }, group ?? ACTIVE_GROUP));
  return input;
}
var AllDeChatPreview = class extends Disposable {
  static {
    this.ID = "workbench.contrib.allDeChatPreview";
  }
  constructor(openerService, fileService, commandService, instantiationService, logService) {
    super();
    OC_PREVIEW_STATE.fileService = fileService;
    try {
      for (const { window: win } of ocPreviewGetWindows()) ocPreviewTrackWindow(win);
      this._register(ocPreviewOnDidRegisterWindow(({ window: win }) => ocPreviewTrackWindow(win)));
    } catch {
    }
    const open = async (item) => {
      try {
        if (item.kind === "web") {
          // allde-browser-20261210：本地网页 / localhost 直接用 AllDe 内置浏览器（真实浏览器标签），失败再退回 Simple Browser。
          try {
            await commandService.executeCommand("workbench.action.browser.open", { url: item.uri.toString(true) });
            return;
          } catch {
          }
          try {
            await commandService.executeCommand("simpleBrowser.show", item.uri.toString(true));
            return;
          } catch {
          }
        }
        await ocPreviewOpenPage(item, instantiationService);
      } catch (error) {
        logService?.warn?.("[AllDe] preview failed", error);
      }
    };
    // 对话里点开的链接：图片/音视频/文本类交给默认编辑器（中间区本身就能预览）；
    // HTML、PDF、字体、Markdown、本地网页在中间区用预览页打开。
    this._register(openerService.registerOpener({
      open: async (target, options3) => {
        if (OC_PREVIEW_STATE.bypass > 0 || options3?.openExternal || options3?.openToSide) return false;
        if (!ocPreviewFromChat()) return false;
        let uri;
        try {
          uri = typeof target === "string" ? URI.parse(target) : target;
        } catch {
          return false;
        }
        const item = ocPreviewPageItem(uri);
        if (!item) {
          // allde-browser-20261210：对话里点的 http(s) 链接直接在 AllDe 内置浏览器（真实浏览器标签：任何网站都能打开，
          // 登录状态持久保存，完整前进 / 后退历史、下载、开发者工具）里打开；内置浏览器不可用时退回「网页预览」。
          if (uri && (uri.scheme === "http" || uri.scheme === "https")) {
            try {
              await commandService.executeCommand("workbench.action.browser.open", { url: uri.toString(true) });
              return true;
            } catch {
            }
            try {
              await commandService.executeCommand("allde.webPreview.open", uri.toString(true));
              return true;
            } catch {
              return false;
            }
          }
          return false;
        }
        // 文件走正常打开，由编辑器解析器按默认模式直接打开成预览或源码；这里只接管本地网页链接。
        if (item.kind !== "web") return false;
        open(item);
        return true;
      }
    }));
  }
};
AllDeChatPreview = __decorateClass([
  __decorateParam(0, IOpenerService),
  __decorateParam(1, IFileService),
  __decorateParam(2, ICommandService),
  __decorateParam(3, IInstantiationService),
  __decorateParam(4, ILogService)
], AllDeChatPreview);
registerWorkbenchContribution2(AllDeChatPreview.ID, AllDeChatPreview, WorkbenchPhase.BlockRestore);

// 编辑器标题栏右上角只有一个「预览/源码」切换按钮（HTML、SVG、Markdown、PDF、字体），固定在最右侧。
// 点一下切换的是默认模式：所有这类标签一起切，之后打开的也按这个模式打开（记住选择）。
// 预览：本地 HTML 用内置浏览器（Integrated Browser），其余用预览页；源码：普通文本编辑器。
// 打开时由编辑器解析器直接选对编辑器，切换时原位替换标签，不会先显示另一种再闪一下。
var OC_PREVIEW_EXTS = ["html", "htm", "xhtml", "svg", "md", "markdown", "mdown", "mkd", "pdf", "ttf", "otf", "woff", "woff2"];
var OC_PREVIEW_EXT_RE = /^\.(html?|xhtml|svg|md|markdown|mdown|mkd|pdf|ttf|otf|woff2?)$/i;
var OC_PREVIEW_ACTIVE = ContextKeyExpr.equals("activeWebviewPanelId", "allde.preview");
var OC_PREVIEW_EDITOR_ID = "allde.preview";
var OC_BROWSER_EDITOR_ID = "workbench.editor.browser";
var OC_BROWSER_INPUT_TYPE = "workbench.editorinputs.browser";
var OC_PREVIEW_MODE_KEY = new RawContextKey("allde.previewMode", true);
var OC_PREVIEW_MODE_STORAGE = "allde.preview.mode";
OC_PREVIEW_STATE.mode = true;
globalThis.__ocPreviewMode = true;
function ocPreviewMatches(uri) {
  return !!(uri && OC_PREVIEW_EXT_RE.test("." + ocPreviewExt(uri)) && ocPreviewPageItem(uri));
}
function ocPreviewUsesBrowser(uri) {
  return uri.scheme === "file" && /^(html?)$/.test(ocPreviewExt(uri));
}
function ocPreviewSetMode(mode) {
  OC_PREVIEW_STATE.mode = mode;
  globalThis.__ocPreviewMode = mode;
  OC_PREVIEW_STATE.modeKey?.set(mode);
}
// 返回 { uri, state: "preview" | "source" }；不是这类文件返回 undefined。
function ocPreviewStateOf(input) {
  if (!input) return void 0;
  const page = OC_PREVIEW_PAGE_URIS.get(input);
  if (page) return { uri: page, state: "preview" };
  if (input.typeId === OC_BROWSER_INPUT_TYPE) {
    const assoc = input.associatedResource;
    return assoc && ocPreviewMatches(assoc) ? { uri: assoc, state: "preview" } : void 0;
  }
  const uri = input.resource;
  if (!uri || uri.scheme === "vscode-browser" || uri.scheme === "webview-panel") return void 0;
  return ocPreviewMatches(uri) ? { uri, state: "source" } : void 0;
}
async function ocPreviewApplyMode(accessor) {
  const editorService = accessor.get(IEditorService);
  const groupsService = accessor.get(IEditorGroupsService);
  const want = OC_PREVIEW_STATE.mode ? "preview" : "source";
  for (const group of groupsService.groups) {
    const replacements = [];
    for (const input of group.editors) {
      const info = ocPreviewStateOf(input);
      if (!info || info.state === want || input.isDirty()) continue;
      const override = want === "source" ? "default" : ocPreviewUsesBrowser(info.uri) ? OC_BROWSER_EDITOR_ID : OC_PREVIEW_EDITOR_ID;
      replacements.push({ editor: input, replacement: { resource: info.uri, options: { override, pinned: true } } });
    }
    if (replacements.length) {
      try {
        await editorService.replaceEditors(replacements, group);
      } catch {
      }
    }
  }
}
var AllDePreviewMode = class extends Disposable {
  static {
    this.ID = "workbench.contrib.allDePreviewMode";
  }
  constructor(storageService, contextKeyService, editorResolverService, instantiationService, fileService) {
    super();
    OC_PREVIEW_STATE.fileService = OC_PREVIEW_STATE.fileService || fileService;
    OC_PREVIEW_STATE.storage = storageService;
    OC_PREVIEW_STATE.modeKey = OC_PREVIEW_MODE_KEY.bindTo(contextKeyService);
    ocPreviewSetMode(storageService.getBoolean(OC_PREVIEW_MODE_STORAGE, -1, true));
    // 预览模式下这类文件默认用预览页打开（本地 HTML 的默认打开方式在内置浏览器那边按同一个模式切换）。
    for (const ext of OC_PREVIEW_EXTS) {
      this._register(editorResolverService.registerEditor(
        `**/*.${ext}`,
        { id: OC_PREVIEW_EDITOR_ID, label: "\u9884\u89C8", priority: "default" },
        {
          canSupportResource: (resource) => OC_PREVIEW_STATE.mode && !ocPreviewUsesBrowser(resource) && !!ocPreviewPageItem(resource),
          singlePerResource: true
        },
        {
          createEditorInput: ({ resource, options: options3 }) => {
            const item = ocPreviewPageItem(resource);
            return { editor: ocPreviewGetPageInput(item, instantiationService), options: { pinned: true, ...options3 } };
          }
        }
      ));
    }
  }
};
AllDePreviewMode = __decorateClass([
  __decorateParam(0, IStorageService),
  __decorateParam(1, IContextKeyService),
  __decorateParam(2, OcEditorResolverService),
  __decorateParam(3, IInstantiationService),
  __decorateParam(4, IFileService)
], AllDePreviewMode);
registerWorkbenchContribution2(AllDePreviewMode.ID, AllDePreviewMode, WorkbenchPhase.BlockStartup);
registerAction2(class AllDeTogglePreviewAction extends Action2 {
  constructor() {
    super({
      id: "allde.preview.toggle",
      title: { value: "\u9884\u89C8 / \u6E90\u7801", original: "Toggle Preview / Source" },
      icon: Codicon.openPreview,
      toggled: { condition: OC_PREVIEW_MODE_KEY, icon: Codicon.code, title: "\u5207\u6362\u5230\u6E90\u7801" },
      f1: true,
      menu: [{
        id: MenuId.EditorTitle,
        group: "navigation",
        order: 1e7,
        when: ContextKeyExpr.or(ContextKeyExpr.regex("resourceExtname", OC_PREVIEW_EXT_RE), OC_PREVIEW_ACTIVE, ContextKeyExpr.equals("activeEditor", OC_BROWSER_EDITOR_ID))
      }]
    });
  }
  async run(accessor) {
    OC_PREVIEW_STATE.fileService = OC_PREVIEW_STATE.fileService || accessor.get(IFileService);
    const info = ocPreviewStateOf(accessor.get(IEditorService).activeEditor);
    // 以当前标签的状态为准：正在预览就切到源码，正在看源码就切到预览。
    ocPreviewSetMode(info ? info.state !== "preview" : !OC_PREVIEW_STATE.mode);
    try { OC_PREVIEW_STATE.storage?.store(OC_PREVIEW_MODE_STORAGE, OC_PREVIEW_STATE.mode, -1, 0); } catch {}
    await ocPreviewApplyMode(accessor);
  }
});

// AllDe ae-fix9: 外沿 = 在整个工作台最外侧新开一列（左/右）或一行（上/下），绝不并进那一侧已有的侧栏/右侧栏/面板。
// 做法：在工作台网格里插入一个真正的新格子（OcAe9Edge），里面单独渲染被拖的视图组（与页面同一套渲染：视图组在原位置标记为「已移出」、图标隐藏）。
// 标题行可以拖：拖到哪里就按同一套规则放（侧栏/面板标签栏 = 按钮，编辑区 = 页面，外沿 = 另一条新列）；× 关闭 = 放回它登记的位置。
// 格子移除后网格把空间还给相邻区域，不留空白；面板高度在插入/移除前后按原值还原。
var OC_AE9_EDGES = OC_DOCK_STATE.hosted;
var OC_AE9_CSS = `
.oc-ae9-edge{display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;background:var(--vscode-sideBar-background);color:var(--vscode-sideBar-foreground)}
.oc-ae9-edge.oc-ae9-left{border-right:1px solid var(--vscode-sideBar-border,var(--vscode-panel-border,transparent))}
.oc-ae9-edge.oc-ae9-right{border-left:1px solid var(--vscode-sideBar-border,var(--vscode-panel-border,transparent))}
.oc-ae9-edge.oc-ae9-top{border-bottom:1px solid var(--vscode-panel-border,transparent);background:var(--vscode-panel-background)}
.oc-ae9-edge.oc-ae9-bottom{border-top:1px solid var(--vscode-panel-border,transparent);background:var(--vscode-panel-background)}
.monaco-workbench.floating-panels:not(.hc-black):not(.hc-light):not(.modern-ui-compact) .oc-ae9-edge{border:1px solid var(--ad-card-border,rgba(128,128,128,.16));border-radius:var(--vscode-cornerRadius-large,11px);box-shadow:var(--ad-card-shadow,none)}
`;
function ocAe9Style(doc) {
  if (!doc || doc.getElementById("oc-ae9-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-ae9-style";
  st.textContent = OC_AE9_CSS;
  doc.head.appendChild(st);
}
// ---- 拖动节流（每帧最多算一次目标）
function ocAe9ResetDrag(guide) {
  if (guide.ocAe9Raf) {
    try {
      (guide.doc?.defaultView ?? globalThis).cancelAnimationFrame(guide.ocAe9Raf);
    } catch {
    }
  }
  guide.ocAe9Raf = 0;
  guide.ocAe9Pt = void 0;
  guide.ocAe9Done = false;
  guide.ocAe9Swallow = false;
  guide.ocAe9WA = void 0;
  guide.ocAe9Perf = { ev: 0, n: 0, sum: 0, max: 0 };
}
function ocAe9EndDrag(guide) {
  const p = guide.ocAe9Perf;
  if (p && p.n) {
    const msg = "[AllDe] ae9 drag perf events=" + p.ev + " computes=" + p.n + " avg=" + (p.sum / p.n).toFixed(2) + "ms max=" + p.max.toFixed(2) + "ms";
    OC_DOCK_STATE.lastPerf = msg;
    guide.logService?.info?.(msg);
  }
  ocAe9ResetDrag(guide);
}
function ocAe9Same(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.type === b.type && a.side === b.side && a.label === b.label && a.location === b.location && a.index === b.index && a.slot === b.slot && a.noop === b.noop && a.group === b.group && a.zone === b.zone && a.cell === b.cell && a.beforeViewId === b.beforeViewId && Boolean(a.liveStrip) === Boolean(b.liveStrip) && a.anchorView === b.anchorView && a.anchorAfter === b.anchorAfter && Boolean(a.liveSplit) === Boolean(b.liveSplit) && a.liveSplit?.side === b.liveSplit?.side && a.liveSplit?.mode === b.liveSplit?.mode && String(a.rect) === String(b.rect);
}
function ocAe9Compute(guide, pt) {
  const perf = guide.ocAe9Perf ??= { ev: 0, n: 0, sum: 0, max: 0 };
  const t0 = performance.now();
  let t;
  try {
    t = guide.computeTarget(pt);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] ae9 target failed", error);
  }
  let sw = false;
  if (!t) {
    try {
      sw = guide.ocSwallowNativeEditorOverlay(pt);
    } catch {
    }
  }
  guide.ocAe9Swallow = sw;
  if (ocAe9Same(t, guide.target)) guide.target = t;
  else guide.setTarget(t);
  try {
    ocUpdateLiveDragVisuals(guide, t, pt);
  } catch (error) {
    guide.logService?.warn?.("[AllDe] live drag preview failed", error);
  }
  const dt = performance.now() - t0;
  perf.n++;
  perf.sum += dt;
  if (dt > perf.max) perf.max = dt;
  guide.ocAe9Done = true;
  return t;
}
function ocAe9OverTarget(guide, e) {
  const perf = guide.ocAe9Perf ??= { ev: 0, n: 0, sum: 0, max: 0 };
  perf.ev++;
  const pt = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, target: e.target, type: e.type };
  const last = guide.ocAe9Pt;
  guide.ocAe9Pt = pt;
  // 拖动开始后的第一次：立刻算，保证这次事件就能放下
  if (!guide.ocAe9Done) return ocAe9Compute(guide, pt);
  if (last && last.clientX === pt.clientX && last.clientY === pt.clientY) return guide.target;
  if (!guide.ocAe9Raf) {
    const win = guide.doc?.defaultView ?? globalThis;
    guide.ocAe9Raf = win.requestAnimationFrame(() => {
      guide.ocAe9Raf = 0;
      if (!guide.dragKind || !guide.ocAe9Pt) return;
      ocAe9Compute(guide, guide.ocAe9Pt);
    });
  }
  return guide.target;
}
function ocAe9Allowed(guide, kind, id) {
  const vds = guide.viewDescriptorService;
  if (kind === "editor") {
    const w = ocAe7Win(guide);
    if (!w) return false;
    if (w.how === "webview" || w.how === "text" || w.how === "pane") return true;
    kind = w.kind;
    id = w.id;
  }
  if (kind === "dom") return !!globalThis.__ocDomDockDrag;
  if (!id) return false;
  // dock-unify: 每个视图/视图组（聊天、终端也一样）都是把原来那一份整体搬走，所以都能停靠
  if (kind === "view") return !!vds.getViewDescriptorById(id) && !!vds.getViewContainerByViewId(id);
  if (kind === "composite") {
    const vc = vds.getViewContainerById(id);
    return !!vc?.ctorDescriptor;
  }
  return false;
}
function ocAe9EdgeColTarget(guide, side, a) {
  if (!ocAe9Allowed(guide, guide.dragKind, guide.dragId)) return void 0;
  const W = a.r - a.l, H = a.b - a.t;
  let size;
  if (side === "left" || side === "right") size = Math.round(Math.min(300, W * 0.35));
  else {
    let ph = 0;
    try {
      ph = ocAe5PanelHeight(guide.layoutService) ?? 0;
    } catch {
    }
    if (!(ph >= 120)) ph = 250;
    size = Math.round(Math.min(ph, H * 0.4));
  }
  const label = {
    left: "\u5728\u6700\u5DE6\u4FA7\u65B0\u5F00\u4E00\u5217",
    right: "\u5728\u6700\u53F3\u4FA7\u65B0\u5F00\u4E00\u5217",
    top: "\u5728\u6700\u4E0A\u65B9\u65B0\u5F00\u4E00\u884C",
    bottom: "\u5728\u6700\u4E0B\u65B9\u65B0\u5F00\u4E00\u884C"
  }[side];
  const liveSplit = ocBuildEdgeLiveSplit(guide, side, a, size, label, "edge");
  return { type: "ae9-edge-col", side, rect: liveSplit.ghostRect, label, size, liveSplit };
}
function ocAe9PrevState(guide) {
  const st = {};
  for (const loc of [0, 1, 2]) {
    let vc, vis = false;
    try {
      vc = guide.viewsService.getVisibleViewContainer?.(loc)?.id;
      vis = guide.layoutService.isVisible?.(OC_PART_IDS[loc]) !== false && !!guide.partElement(loc);
    } catch {
    }
    st[loc] = { vc, vis };
  }
  return st;
}
// 被搬走的视图组若正显示在原区域：原区域切回原来显示的视图组；没有别的就收起那块区域
function ocAe9RestoreParts(guide, prev, containerId, stagingLoc) {
  const vds = guide.viewDescriptorService, vs = guide.viewsService, ls = guide.layoutService;
  const paged = globalThis.__ocPagedContainers ?? /* @__PURE__ */ new Set();
  for (const loc of [0, 1, 2]) {
    const p = prev?.[loc] ?? {};
    const partId = OC_PART_IDS[loc];
    let cur, vis = false;
    try {
      cur = vs.getVisibleViewContainer?.(loc)?.id;
      vis = ls.isVisible?.(partId) !== false;
    } catch {
    }
    try {
      if (p.vis) {
        if (cur && cur !== containerId) continue;
        let back = p.vc && p.vc !== containerId && !paged.has(p.vc) ? p.vc : void 0;
        if (!back) back = vds.getViewContainersByLocation(loc).find((c) => c.id !== containerId && !paged.has(c.id) && vds.getViewContainerModel(c).visibleViewDescriptors.length > 0)?.id;
        if (back) vs.openViewContainer(back, false)?.catch?.(() => void 0);
        else if (vis) ls.setPartHidden(true, partId);
      } else if (p.vis === false && vis && (loc === stagingLoc || !cur || cur === containerId)) {
        // Paging can select a fallback composite before the borrowed view is detached. Its ID
        // doesn't make the temporary reveal intentional. Only force the staging part in this transaction.
        ls.setPartHidden(true, partId);
      }
    } catch {
    }
  }
}
function ocAe9GridIndex(ls) {
  const grid = ls.workbenchGrid;
  const ed = ls.editorPartView ?? ocPartGridView(ls, "workbench.parts.editor");
  if (!grid || !ed) return void 0;
  const loc = grid.getViewLocation(ed);
  // 工作台网格最外层是竖排（标题栏 / 中间 / 状态栏）
  if (!loc?.length || grid.orientation !== 0) return void 0;
  return loc[0];
}
// 把视图（或页面变成的窗口）落到一个只有它自己的视图组里，返回这个组的 id
function ocAe9ResolveContainer(guide, kind, id) {
  const vds = guide.viewDescriptorService;
  if (kind === "composite") {
    const vc = vds.getViewContainerById(id);
    if (!vc) return void 0;
    return id;
  }
  if (kind !== "view") return void 0;
  const desc = vds.getViewDescriptorById(id);
  const own = vds.getViewContainerByViewId(id);
  if (!desc || !own) return void 0;
  let alone = false;
  try {
    alone = vds.getViewContainerModel(own).visibleViewDescriptors.every((d) => d.id === id);
  } catch {
  }
  ocSetViewVisibleInContainer(vds, id, true);
  if (alone || desc.canMoveView === false) return own.id;
  vds.moveViewToLocation(desc, vds.getViewLocationById(id) ?? 0, "dnd");
  return vds.getViewContainerByViewId(id)?.id;
}
// AllDe ae-fix14（2026-11-22）：外沿格子 = 一块小区域
//  1. 标题行和原区域一样：图标按钮（点它切到这个窗口）、名字、这个窗口自己的工具栏按钮（新建、历史、筛选…）和「…」更多菜单、×。
//  2. 一个格子可以放几个窗口：别的窗口/视图拖进格子 = 多一个图标按钮（单独一份，可切换），不再被 VS Code 合并进格子里那个窗口。
//  3. 原生区域（侧栏/右侧栏/面板）里正显示聊天/终端这类单例时，把别的窗口拖到它的内容上 = 放进这块区域（单独一个图标），不合并进聊天/终端。
var OC_AE14_SEQ = 0;
function ocAe14IconEl(doc, icon) {
  const sp = doc.createElement("span");
  try {
    if (icon && typeof icon.id === "string" && !icon.scheme) {
      const [id, mod] = icon.id.split("~");
      sp.className = "codicon codicon-" + id + (mod ? " codicon-modifier-" + mod : "");
      return sp;
    }
    if (icon && (icon.scheme || icon.path)) {
      const u = FileAccess.uriToBrowserUri(URI.revive(icon)).toString(true);
      sp.className = "oc-ae14-uri";
      sp.style.webkitMaskImage = sp.style.maskImage = 'url("' + u + '")';
      return sp;
    }
  } catch {
  }
  sp.className = "codicon codicon-window";
  return sp;
}
function ocAe14VcIcon(guide, cid) {
  const vds = guide.viewDescriptorService;
  try {
    const vc = vds.getViewContainerById(cid);
    const m = vds.getViewContainerModel(vc);
    return m?.icon ?? vc?.icon ?? m?.visibleViewDescriptors?.[0]?.containerIcon;
  } catch {
    return void 0;
  }
}
// dock-unify C: 外沿格子就是一个带图标排的宿主（和编辑区页面同一个宿主）：图标一排、名字 + 窗口自己的工具栏一行，没有单独的 ×
function ocAe14MakeCell(guide, side, horiz) {
  const doc = guide.doc ?? globalThis.document;
  ocAe9Style(doc);
  const cell = ocDockHostCreate(guide, doc, { tabs: true, cls: "oc-ae9-edge oc-ae9-" + side });
  cell.id = ++OC_AE14_SEQ;
  cell.side = side;
  cell.head = cell.title;
  cell.snapHidden = false;
  cell.el.dataset.ocAe14Cell = String(cell.id);
  cell.view = {
    element: cell.el,
    minimumWidth: horiz ? 170 : 0,
    maximumWidth: Number.POSITIVE_INFINITY,
    minimumHeight: horiz ? 0 : 80,
    maximumHeight: Number.POSITIVE_INFINITY,
    onDidChange: () => ({ dispose() {
    } }),
    priority: 1 /* Low */,
    snap: true,
    layout(w, h) {
      cell.el.style.width = w + "px";
      cell.el.style.height = h + "px";
      if (!cell.snapHidden && w > 0 && h > 0) {
        ocDockHostLayout(cell, w, h);
      }
    },
    setVisible(visible) {
      const vis = visible !== false;
      cell.snapHidden = !vis;
      cell.el.style.display = vis ? "" : "none";
      if (vis) {
        const r = cell.el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) ocDockHostLayout(cell, r.width, r.height);
        setTimeout(() => {
          const r2 = cell.el.getBoundingClientRect();
          if (r2.width > 0 && r2.height > 0) ocDockHostLayout(cell, r2.width, r2.height);
          else cell.active?.layoutPane?.();
        }, 0);
      }
      try {
        globalThis.__ocScheduleCollapsedSeamSync?.();
      } catch {
      }
    },
    toJSON() {
      return { type: "oc-ae9-edge" };
    }
  };
  return cell;
}
function ocAe9Dock(guide, containerId, side, size, borrow, sideW0, into, at, anchorView, anchorAfter) {
  const vds = guide.viewDescriptorService, ls = guide.layoutService;
  const vc = vds.getViewContainerById(containerId);
  const grid = ls.workbenchGrid;
  const m = ocAe9GridIndex(ls);
  if (into && !into.items?.length) into = void 0;
  if (!vc || !borrow || !into && m === void 0) {
    guide.logService?.warn?.("[AllDe] ae9 edge dock: no container/grid " + containerId + " m=" + m);
    ocSetContainerPaged(containerId, false, guide.viewsService);
    return false;
  }
  if (into) {
    side = into.side;
    if (into.snapHidden) {
      try {
        grid.setViewVisible(into.view, true);
      } catch {
      }
    }
  }
  const horiz = side === "left" || side === "right";
  const cell = into ?? ocAe14MakeCell(guide, side, horiz);
  const ph = into ? void 0 : ocAe5PanelHeight(ls);
  // ae-fix10: 侧栏宽度按拖动开始时量的为准（先拆旧外沿格子、原区域异步切换时宽度会临时变化）
  const sideW = sideW0 ?? ocAe9SideWidths(ls);
  if (!into) {
    try {
      const initSize = Math.max(horiz ? 170 : 80, size || (horiz ? 280 : 250));
      let placed = false;
      if (horiz && anchorView && anchorView !== cell.view) {
        try {
          const aLoc = grid.getViewLocation(anchorView);
          if (aLoc?.length) {
            grid.addView(cell.view, initSize, anchorView, anchorAfter ? 3 /* Right */ : 2 /* Left */);
            placed = true;
          }
        } catch {
        }
      }
      if (!placed) {
        const path = side === "left" ? [m, 0] : side === "right" ? [m, -1] : side === "top" ? [m] : [m + 1];
        grid.addViewAt(cell.view, initSize, path);
      }
    } catch (error) {
      guide.logService?.error?.("[AllDe] ae9 grid add failed", error);
      ocDockHostDispose(cell);
      ocSetContainerPaged(containerId, false, guide.viewsService);
      return false;
    }
  }
  const rec = ocDockHostAdopt(guide, containerId, borrow, { host: cell, cell, side, at: into ? at : void 0 });
  if (!rec) {
    if (!into) {
      try {
        grid.removeView(cell.view);
      } catch {
      }
      ocDockHostDispose(cell);
      cell.el.remove();
    }
    return false;
  }
  if (!into) {
    try {
      ls.layout?.();
    } catch {
    }
    if (ph) ocAe5RestoreHeight(ls, ph);
    // 新格子的空间先从低优先级的侧栏里扣：把侧栏/右侧栏宽度和新格子本身的尺寸摆回去，让编辑区让出空间
    ocAe9FixSizes(guide, sideW, rec, horiz ? size : void 0, horiz ? void 0 : size);
  }
  setTimeout(() => rec.layoutPane(), 0);
  guide.logService?.info?.("[AllDe] ae9 edge dock " + containerId + " " + side + (into ? " into cell " + cell.id + " (" + cell.items.length + " items)" : " size " + size) + " (moved, not copied)");
  return true;
}
// ---- ae-fix14: 拖到格子上 = 放进格子（单独一个图标）；拖到正显示聊天/终端的原生区域内容上 = 放进这块区域（单独一个图标）
function ocAe14Owns(guide, cell, kind, id) {
  const vds = guide.viewDescriptorService;
  const has = (cid) => cell.items.some((i) => i.containerId === cid);
  if (kind === "composite") return has(id);
  if (kind === "view") {
    try {
      const own = vds.getViewContainerByViewId(id);
      return !!own && has(own.id);
    } catch {
    }
  }
  return false;
}
function ocAe14Target(guide, e, t, cellsOnly) {
  const kind = guide.dragKind, id = guide.dragId;
  if (kind !== "view" && kind !== "composite" && kind !== "editor" && kind !== "dom") return void 0;
  const x = e.clientX, y = e.clientY;
  if (cellsOnly) return ocAe14CellTarget(guide, kind, id, x, y);
  return ocAe14PartContentTarget(guide, kind, id, x, y);
}
function ocBuildSidebarSideColTarget(guide, barRect, barSide, anchorView, onRightEdge) {
  const pw = Math.round(Math.min(140, Math.max(64, barRect.width * 0.45)));
  const px = onRightEdge ? Math.round(barRect.right - pw) : Math.round(barRect.left);
  const rect = [px, Math.round(barRect.top), pw, Math.round(barRect.height)];
  const a = guide.ocAe9WA;
  const W = a ? a.r - a.l : 1200;
  const size = Math.round(Math.min(280, Math.max(180, W * 0.22)));
  const label = onRightEdge ? "\u5728\u6B64\u4FA7\u680F\u53F3\u4FA7\u65B0\u5EFA\u4FA7\u680F" : "\u5728\u6B64\u4FA7\u680F\u5DE6\u4FA7\u65B0\u5EFA\u4FA7\u680F";
  return { type: "ae9-edge-col", side: barSide, anchorView, anchorAfter: onRightEdge, size, rect, label };
}
function ocAe14CellTarget(guide, kind, id, x, y) {
  const cells = new Set();
  for (const r of OC_AE9_EDGES.values()) if (r.cell?.items?.length && !r.cell.snapHidden) cells.add(r.cell);
  for (const cell of cells) {
    const r = cell.el.getBoundingClientRect();
    if (!(r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) continue;
    const owns = ocAe14Owns(guide, cell, kind, id);
    const allowed = ocAe9Allowed(guide, kind, id);
    if (allowed && (cell.side === "left" || cell.side === "right") && r.width >= 96 && y >= r.top + 36) {
      const nearL = x - r.left <= 18;
      const nearR = r.right - x <= 18;
      const soloSelf = owns && cell.items.length <= 1;
      if ((nearL || nearR) && !soloSelf) {
        return ocBuildSidebarSideColTarget(guide, r, cell.side, cell.view, nearR);
      }
    }
    // 格子里的东西绝不交给 VS Code 自己的放下（它会把视图合并进格子里那个窗口）
    if (owns || !allowed) return { type: "ae14-noop", cell: cell.id };
    return { type: "ae14-cell", side: cell.side, cell: cell.id, rect: [r.left, r.top, r.width, r.height], label: "\u4F5C\u4E3A\u5355\u72EC\u4E00\u4E2A\u56FE\u6807\u653E\u8FDB\u8FD9\u91CC" };
  }
  return void 0;
}
// 区域内容上（前面各步都没给目标）：放进这块区域、单独一个图标，不交给 VS Code 把它合并进正显示的那个视图组（对所有视图组一样）
function ocAe14PartContentTarget(guide, kind, id, x, y) {
  if (kind === "editor" || kind === "dom") return void 0;
  let hit;
  try {
    hit = guide.doc.elementsFromPoint(x, y).find((el) => !guide.root.contains(el) && !el.classList?.contains("drop-block-overlay"));
  } catch {
  }
  const part = hit?.closest?.(".part.sidebar, .part.auxiliarybar, .part.panel");
  if (!part || !hit.closest(".content")) return void 0;
  const loc = part.classList.contains("sidebar") ? 0 : part.classList.contains("panel") ? 1 : 2;
  const vds = guide.viewDescriptorService;
  let shown;
  try {
    shown = guide.viewsService.getVisibleViewContainer?.(loc);
  } catch {
  }
  if (!shown) return void 0;
  try {
    if (kind === "composite" && (id === shown.id || vds.getViewContainerLocation(vds.getViewContainerById(id)) === loc)) return void 0;
    if (kind === "view" && vds.getViewContainerByViewId(id)?.id === shown.id) return void 0;
  } catch {
  }
  const r = part.getBoundingClientRect();
  let pt;
  try {
    pt = guide.makePartTarget(loc, [r.left, r.top, r.width, r.height], void 0);
  } catch {
  }
  if (pt?.type === "part") {
    pt.label = "\u4F5C\u4E3A\u5355\u72EC\u4E00\u4E2A\u56FE\u6807\u653E\u8FDB\u8FD9\u5757\u533A\u57DF";
    return pt;
  }
  return { type: "ae14-noop" };
}
function ocAe14CellById(n) {
  for (const r of OC_AE9_EDGES.values()) if (r.cell?.id === n) return r.cell;
  return void 0;
}

function ocAe9SideWidths(ls) {
  const out = { __cells: /* @__PURE__ */ new Map() };
  for (const p of ["workbench.parts.sidebar", "workbench.parts.auxiliarybar"]) {
    try {
      if (ls.isVisible?.(p)) out[p] = ls.getSize?.(p)?.width;
    } catch {
    }
  }
  for (const r of OC_AE9_EDGES.values()) {
    const c = r.cell;
    if (!c || c.snapHidden || (c.side !== "left" && c.side !== "right") || out.__cells.has(c)) continue;
    try {
      const cw = ls.workbenchGrid?.getViewSize?.(c.view)?.width;
      if (cw >= 120) out.__cells.set(c, cw);
    } catch {
    }
  }
  return out;
}
function ocAe9FixSizes(guide, sideW, rec, w, h) {
  const ls = guide.layoutService;
  const fix = () => {
    for (const [p, sw] of Object.entries(sideW ?? {})) {
      if (p === "__cells") continue;
      try {
        if (!(sw >= 120) || !ls.isVisible?.(p)) continue;
        const sz = ls.getSize?.(p);
        if (sz && Math.abs(sz.width - sw) > 2) ls.setSize(p, { width: sw, height: sz.height });
      } catch {
      }
    }
    if (sideW?.__cells) {
      for (const [c, cw] of sideW.__cells.entries()) {
        if (!c?.items?.length || c.snapHidden || c === rec?.cell) continue;
        try {
          const curC = ls.workbenchGrid.getViewSize(c.view);
          if (curC && Math.abs(curC.width - cw) > 2) ls.workbenchGrid.resizeView(c.view, { width: cw, height: curC.height });
        } catch {
        }
      }
    }
    if (rec && OC_AE9_EDGES.get(rec.containerId) === rec && !rec.cell?.snapHidden) {
      try {
        const cur = ls.workbenchGrid.getViewSize(rec.view);
        if (w && Math.abs(cur.width - w) > 2) ls.workbenchGrid.resizeView(rec.view, { width: w, height: cur.height });
        if (h && Math.abs(cur.height - h) > 2) ls.workbenchGrid.resizeView(rec.view, { width: cur.width, height: h });
        const now = ls.workbenchGrid.getViewSize(rec.view);
        if (++rec.fixN <= 3) guide.logService?.info?.("[AllDe] ae9 edge size " + cur.width + "x" + cur.height + " -> " + now.width + "x" + now.height + " want " + (w ?? "-") + "/" + (h ?? "-"));
      } catch (error) {
        guide.logService?.warn?.("[AllDe] ae9 edge resize failed", error);
      }
    }
  };
  for (const t of [0, 120, 400]) setTimeout(fix, t);
}
// 把窗口从宿主拿出来（不负责放回原处）：页面宿主 = 拿出窗口并关掉页面（opts.keepPage 时页面由调用方关）；
// 外沿格子 = 拿出窗口，格子空了就从网格里移除
function ocDockReleaseBorrow(rec) {
  try {
    rec.onOpen?.dispose?.();
    rec.mo?.disconnect?.();
  } catch {
  }
  try {
    // 还在宿主里（没被原区域收回）：按原区域对未显示的视图组的做法收起，留给原区域下次显示
    if (rec.borrow.box.parentElement === rec.body) {
      rec.borrow.comp.setVisible(false);
      rec.borrow.box.remove();
      rec.borrow.box.style.display = "none";
      rec.borrow.box.style.width = rec.borrow.box.style.height = "";
    }
  } catch {
  }
}
function ocAe9Undock(guide, containerId, opts) {
  const rec = OC_AE9_EDGES.get(containerId);
  if (!rec) return false;
  ocAe12AfterMove();
  OC_AE9_EDGES.delete(containerId);
  if (rec.page) {
    const host = rec.host;
    host.items = host.items.filter((i) => i !== rec);
    host.active = void 0;
    ocDockReleaseBorrow(rec);
    ocDockHostDispose(host);
    try {
      host.el.remove();
    } catch {
    }
    const pane = rec.pane;
    if (pane && pane.hostRec === rec) pane.hostRec = void 0;
    rec.pane = void 0;
    ocSetContainerPaged(containerId, false, guide.viewsService);
    if (!opts?.keepPage && rec.input && ocAe12EditorOpen(guide, rec.input)) {
      setTimeout(() => {
        try {
          for (const g of guide.editorGroupsService.getGroups(1)) if (g.contains?.(rec.input)) g.closeEditor(rec.input, { preserveFocus: true });
        } catch {
        }
      }, 0);
    }
    guide.logService?.info?.("[AllDe] page host release " + containerId);
    return true;
  }
  const ls = guide.layoutService;
  const ph = ocAe5PanelHeight(ls);
  const sideW = ocAe9SideWidths(ls);
  // ae-fix14: 格子里还有别的图标时只拿走这一个，格子留着
  const cell = rec.cell ?? rec.host;
  cell.items = cell.items.filter((i) => i !== rec);
  if (cell.active === rec) cell.active = void 0;
  ocDockReleaseBorrow(rec);
  try {
    rec.body.remove();
  } catch {
  }
  const others = cell.items.length ? cell.items : void 0;
  if (!others) {
    try {
      ls.workbenchGrid.removeView(cell.view);
    } catch (error) {
      guide.logService?.warn?.("[AllDe] ae9 grid remove failed", error);
    }
    ocDockHostDispose(cell);
    try {
      cell.el.remove();
    } catch {
    }
  }
  ocSetContainerPaged(containerId, false, guide.viewsService);
  if (others) {
    try {
      ocDockHostActivate(guide, cell, cell.active ?? others[others.length - 1]);
    } catch {
    }
  }
  try {
    ls.layout?.();
  } catch {
  }
  if (ph) ocAe5RestoreHeight(ls, ph);
  ocAe9FixSizes(guide, sideW);
  guide.logService?.info?.("[AllDe] ae9 edge undock " + containerId);
  return true;
}
// 搬进外沿格子的聊天/终端算「可见」（终端服务据此决定是否渲染终端、快捷键据此判断），否则终端格子是空的
function ocAe10Rec(id, vds) {
  let r = OC_AE9_EDGES.get(id);
  if (!r) {
    try {
      r = OC_AE9_EDGES.get(vds.getViewContainerByViewId(id)?.id);
    } catch {
    }
  }
  return r?.borrow ? r : void 0;
}
function ocAe10Borrowed(id, vds) {
  const r = ocAe10Rec(id, vds);
  return !!r && !r.cell?.snapHidden && (!r.host || r.host.active === r);
}
// 搬进外沿格子期间，「打开/取当前视图」都指向格子里那一份，不让原区域把它重新打开（终端获得焦点时会调 openView）
function ocAe10PatchViews(guide) {
  const vs = guide.viewsService, vds = guide.viewDescriptorService;
  if (!vs || vs.__ocAe10) return;
  vs.__ocAe10 = true;
  const viewOf = (r, id) => {
    try {
      return r.borrow.comp.getViewPaneContainer?.()?.getView?.(id) ?? null;
    } catch {
      return null;
    }
  };
  const iv = vs.isViewVisible?.bind(vs), ic = vs.isViewContainerVisible?.bind(vs);
  const gv = vs.getActiveViewWithId?.bind(vs), gc = vs.getActiveViewPaneContainerWithId?.bind(vs);
  const ov = vs.openView?.bind(vs), oc = vs.openViewContainer?.bind(vs);
  if (iv) vs.isViewVisible = (id) => ocAe10Borrowed(id, vds) || iv(id);
  if (ic) vs.isViewContainerVisible = (id) => ocAe10Borrowed(id, vds) || ic(id);
  if (gv) vs.getActiveViewWithId = (id) => {
    const r = ocAe10Rec(id, vds);
    return r ? viewOf(r, id) : gv(id);
  };
  if (gc) vs.getActiveViewPaneContainerWithId = (id) => {
    const r = OC_AE9_EDGES.get(id);
    return r?.borrow ? r.borrow.comp.getViewPaneContainer?.() ?? null : gc(id);
  };
  if (ov) vs.openView = async (id, focus) => {
    const r = ocAe10Rec(id, vds);
    if (!r) return ov(id, focus);
    if (r.cell?.snapHidden) {
      try {
        guide.layoutService.workbenchGrid?.setViewVisible?.(r.cell.view, true);
      } catch {
      }
    }
    if (r.host && r.host.active !== r) {
      try {
        ocDockHostActivate(guide, r.host, r);
      } catch {
      }
    }
    const v = viewOf(r, id);
    if (focus) {
      try {
        v?.focus?.();
      } catch {
      }
    }
    return v;
  };
  if (oc) vs.openViewContainer = async (id, focus) => {
    const r = OC_AE9_EDGES.get(id);
    if (!r?.borrow) return oc(id, focus);
    if (r.cell?.snapHidden) {
      try {
        guide.layoutService.workbenchGrid?.setViewVisible?.(r.cell.view, true);
      } catch {
      }
    }
    if (r.host && r.host.active !== r) {
      try {
        ocDockHostActivate(guide, r.host, r);
      } catch {
      }
    }
    if (focus) {
      try {
        r.borrow.comp.focus?.();
      } catch {
      }
    }
    return r.borrow.comp;
  };
}
// 原区域的标签栏/图标栏再按「已移出」刷一次（搬动时它可能还是原区域正显示的那个，标签没收起来）
function ocAe10RefreshBars(cid) {
  for (const bar of globalThis.__ocPaneCompositeBars ?? []) {
    try {
      const vc = bar.getViewContainer?.(cid);
      if (vc) bar.showOrHideViewContainer(vc);
    } catch {
    }
  }
}
async function ocAe10Grab(guide, cid) {
  const vs = guide.viewsService, vds = guide.viewDescriptorService;
  const pcs = vs.paneCompositeService;
  const vc = vds.getViewContainerById(cid);
  const loc = vc ? vds.getViewContainerLocation(vc) : null;
  if (!pcs || loc === null || loc === void 0) return void 0;
  let comp = pcs.getActivePaneComposite(loc);
  if (comp?.getId?.() !== cid) {
    try {
      comp = await vs.openViewContainer(cid, false);
    } catch {
    }
    if (comp?.getId?.() !== cid) comp = pcs.getActivePaneComposite(loc);
  }
  const box = comp?.getId?.() === cid ? comp.getContainer?.() : void 0;
  if (!box) return void 0;
  return { comp, box, loc };
}
// × 关闭：从原视图组里单独搬出来的视图，放回原视图组并打开
function ocAe10GoHome(guide, home) {
  const vds = guide.viewDescriptorService;
  ocAe12AfterMove();
  try {
    const desc = vds.getViewDescriptorById(home.viewId);
    const to = vds.getViewContainerById(home.containerId);
    if (!desc || !to) return false;
    vds.moveViewsToContainer([desc], to, void 0, "dnd");
    ocSetViewVisibleInContainer(vds, home.viewId, true);
    guide.viewsService.openViewContainer(home.containerId, true)?.catch?.(() => void 0);
    return true;
  } catch (error) {
    guide.logService?.warn?.("[AllDe] ae10 go home failed", error);
    return false;
  }
}
// ---- dock-unify B/C（2026-11-22）：一个「宿主」承载搬走的窗口。编辑区页面和外沿格子用的是同一个宿主：
//  · 内容 = 原区域里那一份真正的窗口（PaneComposite 的 DOM 整体搬过来，同一个实例、同一个会话/终端进程、同一套上下文键）；
//  · 标题行 = 和原区域同一种工具栏（WorkbenchToolBar + 窗口自己的 getActions/getSecondaryActions/getActionViewItem/getActionsContext，
//    宽度不够时收进「…」，不会换行），名字在左、按钮在右，一行；
//  · 外沿格子多一排图标（和侧栏顶部图标排一样），页面不需要（页签就是它的图标）；
//  · 放回原处在「…」菜单里（不再有单独的 ×）。
var OC_DOCK_HOST_ROW = 35;
var OC_DOCK_HOMES = OC_DOCK_STATE.homes;
var OC_DOCK_HOST_CSS = `
.oc-dock-host{display:flex;flex-direction:column;overflow:hidden;box-sizing:border-box;width:100%;height:100%;background:var(--vscode-sideBar-background);color:var(--vscode-sideBar-foreground)}
.oc-view-page-host>.oc-dock-host{background:var(--vscode-editor-background)}
.oc-dock-host>.oc-dock-host-tabs{flex:none;display:flex;align-items:center;height:${OC_DOCK_HOST_ROW}px;padding:0 4px 0 8px;gap:2px;overflow:hidden;box-sizing:border-box}
.oc-dock-host>.oc-dock-host-title{flex:none;display:flex;align-items:center;height:${OC_DOCK_HOST_ROW}px;padding:0 0 0 20px;box-sizing:border-box;overflow:hidden;user-select:none;cursor:grab}
.oc-dock-host-title>.oc-dock-host-name{flex:0 1 auto;min-width:24px;margin:0;font-size:11px;font-weight:400;line-height:${OC_DOCK_HOST_ROW}px;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;cursor:default}
.oc-dock-host-title>.oc-dock-host-actions{flex:1 1 auto;min-width:0;height:${OC_DOCK_HOST_ROW}px;display:flex;align-items:center;justify-content:flex-end;overflow:hidden;padding-right:8px}
.oc-dock-host-title>.oc-dock-host-actions .monaco-toolbar{height:100%;display:flex;align-items:center}
.oc-dock-host>.oc-dock-host-body{flex:1 1 auto;min-height:0;overflow:hidden;position:relative}
.oc-dock-host-body>.oc-dock-host-item{position:absolute;left:0;top:0;right:0;bottom:0;overflow:hidden}
.oc-dock-host-tab{width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:4px;cursor:pointer;opacity:.6;font-size:16px;box-sizing:border-box;position:relative}
.oc-dock-host-tab:hover{opacity:1}
.oc-dock-host-tab.active{opacity:1}
.oc-dock-host-tab.active::after{content:"";position:absolute;left:4px;right:4px;bottom:0;height:2px;background:var(--vscode-panelTitle-activeBorder,var(--vscode-focusBorder))}
.oc-dock-host-tab>.oc-ae14-uri{width:16px;height:16px;background-color:currentColor;-webkit-mask-repeat:no-repeat;-webkit-mask-position:50% 50%;-webkit-mask-size:16px}
`;
function ocDockHostStyle(doc) {
  if (!doc || doc.getElementById("oc-dock-host-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-dock-host-style";
  st.textContent = OC_DOCK_HOST_CSS;
  doc.head.appendChild(st);
}
function ocDockHostCreate(guide, doc, opts) {
  ocDockHostStyle(doc);
  const mk = (tag, cls) => {
    const n = doc.createElement(tag);
    n.className = cls;
    return n;
  };
  const el = mk("div", "oc-dock-host" + (opts?.cls ? " " + opts.cls : ""));
  const tabs = opts?.tabs ? mk("div", "oc-dock-host-tabs") : void 0;
  const title = mk("div", "oc-dock-host-title");
  const name = mk("h2", "oc-dock-host-name");
  const actions = mk("div", "oc-dock-host-actions");
  const body = mk("div", "oc-dock-host-body");
  title.append(name, actions);
  if (tabs) el.appendChild(tabs);
  el.append(title, body);
  const host = { guide, el, tabs, title, name, actions, body, items: [], active: void 0, subs: [], toolbar: void 0, w: 0, h: 0, opts: opts ?? {} };
  title.addEventListener("mouseleave", () => {
    if (!guide.dragKind) ocDockCleanup(guide, "host title leave");
  });
  // 拖标题行或某个图标 = 拖这个窗口（和拖原区域里的图标/标题一样，走同一套停靠）
  title.draggable = true;
  const onDrag = (ev) => {
    if (ev.target?.closest?.(".monaco-action-bar")) {
      ev.preventDefault();
      return;
    }
    const cid = ev.target?.closest?.(".oc-dock-host-tab")?.dataset?.ocAe14Cid ?? host.active?.containerId;
    if (!cid) return;
    try {
      ev.dataTransfer?.setData("text/plain", ocAeVcTitle(guide.viewDescriptorService.getViewContainerById(cid)) || cid);
      if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move";
    } catch {
    }
    ev.stopPropagation();
    ocDockCleanup(guide, "host drag");
    guide.show("composite", cid);
    ocRecordDragOrigin(guide, ev);
  };
  title.addEventListener("dragstart", onDrag);
  tabs?.addEventListener("dragstart", onDrag);
  tabs?.addEventListener("mouseleave", () => {
    if (!guide.dragKind) ocDockCleanup(guide, "host tabs leave");
  });
  return host;
}
function ocDockHostHeadHeight(host) {
  return (host.tabs ? OC_DOCK_HOST_ROW : 0) + OC_DOCK_HOST_ROW;
}
function ocDockHostLayout(host, w, h) {
  if (!host) return;
  if (w !== void 0) host.w = w;
  if (h !== void 0) host.h = h;
  const it = host.active;
  if (!it || !(host.w > 0)) return;
  const bh = Math.max(0, host.h - ocDockHostHeadHeight(host));
  try {
    it.borrow.box.style.width = host.w + "px";
    it.borrow.box.style.height = bh + "px";
    it.borrow.comp.layout({ width: host.w, height: bh });
  } catch {
  }
}
function ocDockHostToolbar(host) {
  if (host.toolbar) return host.toolbar;
  const g = host.guide;
  let kb;
  try {
    kb = g.instantiationService.invokeFunction((a) => a.get(OcKeybindingService));
  } catch {
  }
  host.hoverDelegate = ocDockInstantHover();
  host.toolbar = g.instantiationService.createInstance(OcWorkbenchToolBar, host.actions, {
    actionViewItemProvider: (action, options3) => {
      const comp = host.active?.borrow?.comp;
      return comp?.getActionViewItem?.(action, options3) ?? ocCreateActionViewItem(g.instantiationService, action, options3);
    },
    orientation: 0,
    getKeyBinding: (action) => kb?.lookupKeybinding?.(action.id),
    anchorAlignmentProvider: () => 1,
    toggleMenuTitle: "\u66F4\u591A\u64CD\u4F5C",
    telemetrySource: "alldeDockHost",
    hoverDelegate: host.hoverDelegate,
    responsiveBehavior: {
      enabled: true,
      observedElement: host.title,
      getAvailableWidth: () => {
        const w = host.title.clientWidth;
        if (!w) return Number.MAX_SAFE_INTEGER;
        return Math.max(24, w - Math.min(host.name.scrollWidth, host.name.getBoundingClientRect().width || host.name.scrollWidth) - 20 - 12);
      },
      getActionMinWidth: (action) => Array.isArray(action?.actions) && action?.item?.isSplitButton ? 34 : 22,
      getOverflowAction: (action) => action
    }
  });
  return host.toolbar;
}
function ocDockHostRefresh(host) {
  const g = host.guide;
  const it = host.active;
  const tb = ocDockHostToolbar(host);
  if (!it) {
    try {
      tb.setActions([], []);
    } catch {
    }
    host.name.textContent = "";
    return;
  }
  const comp = it.borrow.comp;
  let p = [], s = [], ids;
  try {
    p = comp.getActions?.()?.slice(0) ?? [];
    s = comp.getSecondaryActions?.()?.slice(0) ?? [];
    ids = comp.getMenuIds?.();
  } catch {
  }
  const back = ocToAction({ id: "allde.dock.returnHome", label: "\u653E\u56DE\u539F\u5904", run: () => ocDockReturnHome(g, it.containerId) });
  s = s.length ? [...s, new OcSeparator(), back] : [back];
  try {
    tb.context = comp.getActionsContext?.();
    tb.setActions(ocPrepareActions(p), ocPrepareActions(s), ids);
  } catch (error) {
    g.logService?.warn?.("[AllDe] dock host toolbar failed " + it.containerId, error);
  }
  let t = "";
  try {
    t = comp.getTitle?.() || "";
  } catch {
  }
  if (!t) t = ocAeVcTitle(g.viewDescriptorService.getViewContainerById(it.containerId)) || it.containerId;
  host.name.textContent = t;
  ocDockHoverTitle(g, host.name, t);
  if (host.tabs) {
    ocDockHoverDispose(host.tabs);
    host.tabs.textContent = "";
    const doc = host.el.ownerDocument;
    for (const x of host.items) {
      const tab = doc.createElement("div");
      tab.className = "oc-dock-host-tab" + (x === it ? " active" : "");
      tab.dataset.ocAe14Cid = x.containerId;
      tab.draggable = true;
      ocDockHoverTitle(g, tab, ocAeVcTitle(g.viewDescriptorService.getViewContainerById(x.containerId)) || x.containerId);
      tab.appendChild(ocAe14IconEl(doc, ocAe14VcIcon(g, x.containerId)));
      tab.addEventListener("click", (ev) => {
        ev.stopPropagation();
        ocDockHostActivate(g, host, x);
      });
      host.tabs.appendChild(tab);
    }
  }
}
// 切到宿主里的某个窗口：只显示它那一份，标题行按钮换成它的；窗口标题/按钮变化时跟着刷新
function ocDockHostActivate(guide, host, rec) {
  if (!host || !rec) return;
  host.active = rec;
  for (const x of host.items) {
    const on = x === rec;
    x.body.style.display = on ? "" : "none";
    if (!on) {
      try {
        x.borrow.comp.setVisible(false);
      } catch {
      }
    }
  }
  try {
    rec.borrow.comp.setVisible(true);
  } catch {
  }
  for (const d of host.subs) {
    try {
      d.dispose?.();
    } catch {
    }
  }
  host.subs = [];
  let timer = 0;
  const redraw = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = 0;
      if (host.active === rec) ocDockHostRefresh(host);
    }, 30);
  };
  const sub = (ev) => {
    try {
      if (typeof ev === "function") host.subs.push(ev(redraw));
    } catch {
    }
  };
  const comp = rec.borrow.comp;
  sub(comp.onTitleAreaUpdate?.bind(comp));
  try {
    const vpc = comp.getViewPaneContainer?.();
    sub(vpc?.onTitleAreaUpdate?.bind(vpc));
    sub(vpc?.onDidAddViews?.bind(vpc));
    sub(vpc?.onDidRemoveViews?.bind(vpc));
    sub(vpc?.onDidChangeViewVisibility?.bind(vpc));
  } catch {
  }
  ocDockHostRefresh(host);
  ocDockHostLayout(host);
  setTimeout(() => ocDockHostLayout(host), 0);
}
function ocDockHostDispose(host) {
  if (!host) return;
  for (const d of host.subs) {
    try {
      d.dispose?.();
    } catch {
    }
  }
  host.subs = [];
  ocDockHoverDispose(host.el);
  try {
    host.toolbar?.dispose();
  } catch {
  }
  try {
    host.hoverDelegate?.dispose?.();
  } catch {
  }
  host.toolbar = void 0;
}
// 把视图（或视图组）落到只有它自己的视图组里，返回组 id；从别的视图组里拆出来的视图记下老家（放回原处时回去）
function ocDockResolveContainer(guide, kind, id) {
  const vds = guide.viewDescriptorService;
  let from;
  try {
    if (kind === "view") from = vds.getViewContainerByViewId(id)?.id;
  } catch {
  }
  if (kind === "composite") from = id;
  const cid = ocAe9ResolveContainer(guide, kind, id);
  if (cid && from && cid !== from && !OC_DOCK_HOMES.has(cid)) {
    let vid = kind === "view" ? id : void 0;
    try {
      vid ??= vds.getViewContainerModel(vds.getViewContainerById(cid)).allViewDescriptors[0]?.id;
    } catch {
    }
    if (vid) OC_DOCK_HOMES.set(cid, { viewId: vid, containerId: from });
  }
  return cid;
}
// 从原区域拿到那一份窗口：先在原区域显示一次（创建），再让原区域切回别的视图组/收起，等它真的不再显示
async function ocDockTake(guide, cid, prev) {
  prev ??= ocAe9PrevState(guide);
  const borrow = await ocAe10Grab(guide, cid);
  if (!borrow) return void 0;
  ocSetContainerPaged(cid, true, guide.viewsService);
  ocAe9RestoreParts(guide, prev, cid, borrow.loc);
  const pcs = guide.viewsService.paneCompositeService;
  for (let i = 0; i < 30 && pcs.getActivePaneComposite(borrow.loc)?.getId?.() === cid; i++) await new Promise((r) => setTimeout(r, 50));
  if (pcs.getActivePaneComposite(borrow.loc)?.getId?.() === cid) {
    try {
      pcs.hideActivePaneComposite(borrow.loc);
    } catch {
    }
  }
  setTimeout(() => {
    try {
      ocAe9RestoreParts(guide, prev, cid);
    } catch {
    }
  }, 300);
  return borrow;
}
// 把拿到的窗口放进宿主（页面：新建只放它的宿主；格子：放进格子的宿主），登记、接管 viewsService 的「打开/是否可见」，
// 并守住它：原区域晚一步把 DOM 拿走时放回来；原区域真的重新打开它（命令、快捷键）时宿主让出
function ocDockHostAdopt(guide, cid, borrow, o) {
  const doc = guide.doc ?? globalThis.document;
  const host = o.host ?? ocDockHostCreate(guide, doc, { tabs: !!o.tabs, cls: o.cls });
  const body = doc.createElement("div");
  body.className = "oc-dock-host-item oc-ae14-item";
  body.dataset.ocAe9 = cid;
  host.body.appendChild(body);
  const rec = { containerId: cid, side: o.side, cell: o.cell, page: !!o.page, input: o.input, pane: o.pane, host, el: host.el, body, borrow, view: o.cell?.view, w: 0, h: 0, fixN: 0 };
  rec.layoutPane = () => {
    if (host.active === rec) ocDockHostLayout(host);
  };
  ocAe10PatchViews(guide);
  try {
    const box = borrow.box;
    box.remove();
    body.appendChild(box);
    box.style.display = "";
    box.style.position = "relative";
    borrow.comp.setVisible(true);
  } catch (error) {
    guide.logService?.error?.("[AllDe] dock host adopt failed " + cid, error);
    try {
      body.remove();
    } catch {
    }
    ocSetContainerPaged(cid, false, guide.viewsService);
    return void 0;
  }
  if (typeof o.at === "number" && o.at >= 0 && o.at < host.items.length) host.items.splice(o.at, 0, rec);
  else host.items.push(rec);
  OC_AE9_EDGES.set(cid, rec);
  ocDockHostActivate(guide, host, rec);
  try {
    // 登记后再显示一次：终端按「视图是否可见」决定是否把终端画出来
    borrow.comp.setVisible(false);
    borrow.comp.setVisible(true);
  } catch {
  }
  for (const t of [0, 300]) setTimeout(() => ocAe10RefreshBars(cid), t);
  const heal = () => {
    if (OC_AE9_EDGES.get(cid) !== rec) return;
    let active;
    try {
      active = guide.viewsService.paneCompositeService.getActivePaneComposite(borrow.loc)?.getId?.();
    } catch {
    }
    if (active === cid) return;
    const b = borrow.box;
    if (b.parentElement === body && b.style.display !== "none") return;
    body.appendChild(b);
    b.style.display = "";
    if (host.active === rec) {
      try {
        borrow.comp.setVisible(false);
        borrow.comp.setVisible(true);
      } catch {
      }
      rec.layoutPane();
    }
    guide.logService?.info?.("[AllDe] dock host re-took " + cid + " from its part");
  };
  try {
    rec.mo = new (doc.defaultView ?? globalThis).MutationObserver(() => setTimeout(heal, 0));
    rec.mo.observe(body, { childList: true });
    rec.mo.observe(borrow.box, { attributes: true, attributeFilter: ["style"] });
  } catch {
  }
  for (const t of [60, 400, 1000]) setTimeout(heal, t);
  try {
    rec.onOpen = guide.viewsService.paneCompositeService.onDidPaneCompositeOpen((e) => {
      if (e?.composite?.getId?.() === cid && OC_AE9_EDGES.get(cid) === rec) {
        guide.logService?.info?.("[AllDe] dock host reclaimed by part " + cid);
        ocAe9Undock(guide, cid);
      }
    });
  } catch {
  }
  ocDockCleanupSoon(guide, "host adopt");
  return rec;
}
// 页面宿主：打开（或切到）只放这个窗口的页面
function ocDockOpenHostPage(guide, cid, group) {
  const vc = guide.viewDescriptorService.getViewContainerById(cid);
  const input = AllDeViewEditorInput.getOrCreate("host:" + cid, ocAeVcTitle(vc) || cid);
  input.hostCid = cid;
  ocPartPageTitle(input, vc);
  ocReopenViewPage(guide, input, group);
  return input;
}
// 放回原处：从宿主（页面或格子）拿出来，回到原视图组/原区域并打开（同一个实例）
function ocDockReturnHome(guide, cid) {
  if (OC_AE9_EDGES.has(cid)) ocAe9Undock(guide, cid);
  const pv = cid.startsWith("allde.pageDockC.") ? "allde.pageDock." + cid.slice("allde.pageDockC.".length) : void 0;
  if (pv && OC_PAGE_DOCK.has(pv)) {
    ocUndockPage(guide, pv, guide.editorGroupsService.activeGroup).catch((error) => guide.logService?.warn?.("[AllDe] dock return -> page failed", error));
    return;
  }
  const home = OC_DOCK_HOMES.get(cid);
  if (home) {
    OC_DOCK_HOMES.delete(cid);
    if (ocAe10GoHome(guide, home)) return;
  }
  guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
}
async function ocAe9EdgeDrop(guide, target, kind, id, d, prev = ocAe9PrevState(guide)) {
  const sideW0 = ocAe9SideWidths(guide.layoutService);
  if (kind === "editor") {
    if (!d) return;
    const w = await ocAe7ToWindow(guide, d, 0);
    if (!w) return;
    kind = w.kind;
    id = w.id;
  }
  if (kind === "composite" && OC_AE9_EDGES.has(id)) ocAe9Undock(guide, id);
  // dock-unify: 所有窗口都整体搬（原区域里那一份），不再给非单例另建一份
  const cid = ocDockResolveContainer(guide, kind, id);
  if (!cid) {
    guide.logService?.warn?.("[AllDe] ae9 edge drop: no container for " + kind + " " + id);
    return;
  }
  const borrow = await ocDockTake(guide, cid, prev);
  if (!borrow) {
    guide.logService?.warn?.("[AllDe] ae9 edge drop: cannot take " + cid);
    guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
    return;
  }
  const ok = ocAe9Dock(guide, cid, target.side, target.size, borrow, sideW0, target.into, target.index, target.anchorView, target.anchorAfter);
  if (!ok) guide.viewsService.openViewContainer(cid, true)?.catch?.(() => void 0);
  else if (prev[borrow.loc]?.vis === false && guide.layoutService.isVisible(OC_PART_IDS[borrow.loc])) {
    guide.layoutService.setPartHidden(true, OC_PART_IDS[borrow.loc]);
  }
  setTimeout(() => {
    try {
      ocAe9RestoreParts(guide, prev, cid);
      ocAe3Relayout(guide);
    } catch {
    }
  }, 300);
}
// ---- ae-fix11: 收起（或被清空后自动收起）的侧栏/右侧栏/面板也能当放置目标，通用于所有可拖的东西（视图、视图组、聊天、终端、页面、外沿格子）
var OC_AE11_OUTER = 6;
var OC_AE11_INNER = 8;
var OC_AE11_LABEL = ["\u91CD\u65B0\u6253\u5F00\u4FA7\u680F\u5E76\u653E\u8FDB\u53BB", "\u91CD\u65B0\u6253\u5F00\u5E95\u90E8\u9762\u677F\u5E76\u653E\u8FDB\u53BB", "\u91CD\u65B0\u6253\u5F00\u53F3\u4FA7\u680F\u5E76\u653E\u8FDB\u53BB"];
function ocAe11Collapsed(guide, loc) {
  try {
    if (guide.layoutService.isVisible?.(OC_PART_IDS[loc]) === false) return true;
  } catch {
  }
  return !guide.partElement(loc);
}
function ocAe11PanelSide(ls) {
  const pp = ls.getPanelPosition?.() ?? 2;
  return pp === 0 ? "left" : pp === 1 ? "right" : pp === 3 ? "top" : "bottom";
}
// 这一边收起的区域，按从外到里排（侧栏/右侧栏在外，面板在里）
function ocAe11PartsAt(guide, side) {
  const out = [];
  try {
    if (side === "left" || side === "right") out.push(guide.zoneLocation(side));
    if (ocAe11PanelSide(guide.layoutService) === side) out.push(1);
  } catch {
  }
  return out.filter((loc) => ocAe11Collapsed(guide, loc));
}
// 收起的区域重新打开时出现的位置：这一边的外沿格子、活动栏之内
function ocAe11Inner(guide, side, a) {
  const outer = side === "left" ? a.l : side === "right" ? a.r : side === "top" ? a.t : a.b;
  const els = [];
  for (const r of OC_AE9_EDGES.values()) if (r.side === side && r.el) els.push(r.el);
  const ab = guide.doc?.querySelector?.(".monaco-workbench > .monaco-grid-view .part.activitybar, .monaco-workbench .part.activitybar");
  if (ab && ocAe2Visible(ab)) els.push(ab);
  let v = outer;
  for (let k = 0; k < 4; k++) {
    let moved = false;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) continue;
      if (side === "left" && r.left <= v + 2 && r.right > v) v = r.right, moved = true;
      else if (side === "right" && r.right >= v - 2 && r.left < v) v = r.left, moved = true;
      else if (side === "top" && r.top <= v + 2 && r.bottom > v) v = r.bottom, moved = true;
      else if (side === "bottom" && r.bottom >= v - 2 && r.top < v) v = r.top, moved = true;
    }
    if (!moved) break;
  }
  return { outer, v };
}
function ocAe11Make(side, loc, a, inner) {
  const L = OC_AE8_LINE, W = a.r - a.l, H = a.b - a.t;
  // 白线画在区域会出现的位置；它就在外沿时往里挪一点，和「新开一列」的白线分开
  const off = inner.v === inner.outer ? 10 : 0;
  const rect = side === "left" ? [inner.v + off, a.t, L, H] : side === "right" ? [inner.v - off - L, a.t, L, H] : side === "top" ? [a.l, inner.v + off, W, L] : [a.l, inner.v - off - L, W, L];
  return { type: "ae11-part", side, location: loc, rect, bar: true, label: OC_AE11_LABEL[loc] };
}
function ocAe11PartLine(guide, a, x, y, side, band) {
  // 1) 外沿判定带：最外 OC_AE11_OUTER 像素留给新开一列/行，往里的部分给收起的区域（同一边有几块就从外到里分段）
  if (side && band > OC_AE11_OUTER) {
    const parts = ocAe11PartsAt(guide, side);
    if (parts.length) {
      const d = side === "left" ? x - a.l : side === "right" ? a.r - x : side === "top" ? y - a.t : a.b - y;
      if (d > OC_AE11_OUTER) {
        const seg = (band - OC_AE11_OUTER) / parts.length;
        const i = Math.min(parts.length - 1, Math.max(0, Math.floor((d - OC_AE11_OUTER) / seg)));
        return ocAe11Make(side, parts[i], a, ocAe11Inner(guide, side, a));
      }
    }
  }
  // 2) 区域真正的位置在外沿格子/活动栏里面时，那条边界本身也是白线
  for (const s of ["left", "right", "top", "bottom"]) {
    const parts = ocAe11PartsAt(guide, s);
    if (!parts.length) continue;
    const inner = ocAe11Inner(guide, s, a);
    if (inner.v === inner.outer) continue;
    const p = s === "left" || s === "right" ? x : y;
    if (Math.abs(p - inner.v) <= OC_AE11_INNER) return ocAe11Make(s, parts[parts.length - 1], a, inner);
  }
  return void 0;
}
function ocAe11PartDrop(guide, target, kind, id, place) {
  const loc = target.location, partId = OC_PART_IDS[loc];
  const vds = guide.viewDescriptorService, ls = guide.layoutService;
  guide.ocTempHidden = (guide.ocTempHidden ?? []).filter((p) => p !== partId);
  // 从外沿格子拖来的（含整体搬过去的聊天/终端）：先拆格子，单例的那一份回到原视图组，再按普通规则放
  let cid;
  try {
    if (kind === "composite") cid = id;
    else if (kind === "view") {
      const own = vds.getViewContainerByViewId(id);
      if (own && OC_AE9_EDGES.has(own.id) && vds.getViewContainerModel(own).visibleViewDescriptors.every((d) => d.id === id)) cid = own.id;
    }
  } catch {
  }
  const rec = cid ? OC_AE9_EDGES.get(cid) : void 0;
  const home = cid ? OC_DOCK_HOMES.get(cid) : void 0;
  if (rec) {
    try {
      ocAe9Undock(guide, cid);
    } catch (error) {
      guide.logService?.warn?.("[AllDe] ae11 undock failed", error);
    }
  }
  let done = false;
  if (home) {
    try {
      const hc = vds.getViewContainerById(home.containerId);
      if (hc && vds.getViewContainerLocation(hc) === loc) done = ocAe10GoHome(guide, home);
      if (done) OC_DOCK_HOMES.delete(cid);
    } catch {
    }
  }
  if (!done) {
    try {
      place({ type: "part", location: loc, rect: target.rect, label: target.label });
    } catch (error) {
      guide.logService?.warn?.("[AllDe] ae11 part drop failed", error);
    }
  }
  const reveal = () => {
    try {
      if (ls.isVisible?.(partId) === false) ls.setPartHidden(false, partId);
    } catch {
    }
  };
  reveal();
  setTimeout(() => {
    reveal();
    try {
      ocAe3Relayout(guide);
    } catch {
    }
  }, 300);
  guide.logService?.info?.("[AllDe] ae11 drop " + kind + " " + id + " -> " + partId + (rec ? " (from edge cell" + (rec.borrow ? ", moved" : "") + ")" : ""));
}
// AllDe ae-fix12（2026-11-22）：
//  1. 区域/视图组变成页面期间，别处不再多出一个「打开它」的按钮（面板标签栏、活动栏、图标栏里的重复入口统一隐藏）；页面关掉后恢复。
//     页面里自己的标题行工具栏（新建、搜索、筛选…）保留，只隐藏切换图标（见 OC_VIEW_PAGE_CSS / ocAe9PartSolo）。
//  2. 拖动开始、放下/结束、以及每次停靠/拆出/搬动 DOM 之后，统一收掉残留的悬停提示（工作台悬停服务、托管悬停、
//     .workbench-hover-container / .monaco-hover / 装着悬停的 .context-view）和 AE 覆盖层自己的 title 提示；
//     蓝框、白线、提示文字在 dragend / drop / Esc / 窗口失焦时一律收掉。
var OC_AE12_STATE = { timer: 0, installed: false };
function ocAe12Schedule() {
  if (OC_AE12_STATE.timer) return;
  OC_AE12_STATE.timer = setTimeout(() => {
    OC_AE12_STATE.timer = 0;
    try {
      ocAe12SyncOpeners(OC_PAGE_DOCK_GUIDE);
    } catch (error) {
      OC_PAGE_DOCK_GUIDE?.logService?.warn?.("[AllDe] ae12 opener sync failed", error);
    }
  }, 30);
}
function ocAe12Install(guide) {
  if (OC_AE12_STATE.installed || !guide) return;
  OC_AE12_STATE.installed = true;
  ocDockInstallCleanupWatch(guide);
  const on = (ev) => {
    try {
      if (typeof ev === "function") guide._register?.(ev(() => ocAe12Schedule()));
    } catch {
    }
  };
  const vds = guide.viewDescriptorService, vs = guide.viewsService, es = guide.editorService;
  on(es?.onDidCloseEditor?.bind(es));
  on(es?.onDidActiveEditorChange?.bind(es));
  on(vds?.onDidChangeContainerLocation?.bind(vds));
  on(vds?.onDidChangeViewContainers?.bind(vds));
  on(vds?.onDidChangeContainer?.bind(vds));
  on(vs?.onDidChangeViewContainerVisibility?.bind(vs));
}
function ocAe12EditorOpen(guide, inp) {
  try {
    if (inp.isDisposed?.()) return false;
    for (const g of guide.editorGroupsService.getGroups(1)) if (g.contains?.(inp)) return true;
  } catch {
  }
  return false;
}
function ocAe12PatchBar(bar) {
  if (!bar || bar.__ocAe12) return;
  bar.__ocAe12 = true;
  const orig = bar.shouldBeHidden;
  if (typeof orig !== "function") return;
  bar.shouldBeHidden = function(v, cached) {
    const id = typeof v === "string" ? v : v?.id;
    if (id && OC_DOCK_STATE.openers?.has(id)) return true;
    return orig.call(this, v, cached);
  };
}
// 正在页面里显示的视图（整块区域做成的页面、单个视图组页面、聊天自带的编辑器页面）
function ocAe12PageViews(guide) {
  const vds = guide.viewDescriptorService;
  const views = /* @__PURE__ */ new Set(), native = /* @__PURE__ */ new Set(), locs = /* @__PURE__ */ new Set();
  const add = (c) => {
    try {
      const m = vds.getViewContainerModel(c);
      for (const d of m.allViewDescriptors ?? m.visibleViewDescriptors ?? []) views.add(d.id);
    } catch {
    }
  };
  for (const rec of OC_PART_PAGES.values()) {
    const loc = OC_PART_IDS.indexOf(rec.partId);
    if (loc < 0) continue;
    locs.add(loc);
    try {
      for (const c of vds.getViewContainersByLocation(loc)) add(c);
    } catch {
    }
  }
  for (const cid of globalThis.__ocPagedContainers ?? []) {
    const c = vds.getViewContainerById(cid);
    if (c) add(c);
  }
  return { views, native, locs };
}
function ocAe12SyncOpeners(guide) {
  if (!guide) return;
  ocAe12Install(guide);
  const vds = guide.viewDescriptorService, vs = guide.viewsService;
  const bars = [...globalThis.__ocPaneCompositeBars ?? []];
  for (const bar of bars) ocAe12PatchBar(bar);
  const { views, native, locs } = ocAe12PageViews(guide);
  const paged = globalThis.__ocPagedContainers ?? /* @__PURE__ */ new Set();
  const next = /* @__PURE__ */ new Set();
  if (views.size) {
    const ids = /* @__PURE__ */ new Set();
    for (const loc of [0, 1, 2]) {
      try {
        for (const c of vds.getViewContainersByLocation(loc)) ids.add(c.id);
      } catch {
      }
    }
    for (const bar of bars) {
      try {
        for (const it of bar.compositeBar?.getCompositeBarItems?.() ?? []) if (it?.id) ids.add(it.id);
      } catch {
      }
    }
    for (const id of ids) {
      if (paged.has(id)) continue;
      const c = vds.getViewContainerById(id);
      let loc;
      try {
        loc = c ? vds.getViewContainerLocation(c) : void 0;
      } catch {
      }
      // 页面里那块区域自己的图标（多个视图组时用来切换）不动
      if (c && locs.has(loc)) continue;
      // 原位置正显示着它（不是多出来的入口）
      try {
        if (c && vs.isViewContainerVisible?.(id)) continue;
      } catch {
      }
      let vis = [];
      try {
        vis = c ? vds.getViewContainerModel(c).visibleViewDescriptors : [];
      } catch {
      }
      if (vis.length) {
        if (vis.every((d) => native.has(d.id))) next.add(id);
        continue;
      }
      // 空的视图组（视图已经在页面里，只剩一个按钮）：它原本的视图正在页面里显示
      for (const vid of views) {
        try {
          if (vds.getDefaultContainerById?.(vid)?.id === id) {
            next.add(id);
            break;
          }
        } catch {
        }
      }
    }
  }
  const prev = OC_DOCK_STATE.openers ?? /* @__PURE__ */ new Set();
  OC_DOCK_STATE.openers = next;
  const changed = [...next].filter((id) => !prev.has(id)).concat([...prev].filter((id) => !next.has(id)));
  if (!changed.length) return;
  guide.logService?.info?.("[AllDe] ae12 openers hidden=[" + [...next].join(",") + "]");
  for (const bar of bars) {
    for (const id of changed) {
      try {
        const vc = bar.getViewContainer?.(id);
        if (vc) bar.showOrHideViewContainer(vc);
        else if (next.has(id)) bar.compositeBar?.hideComposite?.(id);
      } catch {
      }
    }
  }
}
// ---- 悬停提示 ----
function ocAe12Docs() {
  const docs = /* @__PURE__ */ new Set();
  try {
    for (const w of ocPreviewGetWindows()) {
      const d = (w?.window ?? w)?.document;
      if (d) docs.add(d);
    }
  } catch {
  }
  if (globalThis.document) docs.add(globalThis.document);
  return docs;
}
function ocAe12ClearHovers(guide) {
  const g = guide ?? OC_PAGE_DOCK_GUIDE;
  try {
    const hs = g ? g.ocAe12Hover ??= g.instantiationService?.invokeFunction?.((a) => a.get(ocAe12IHoverService)) : void 0;
    if (hs) {
      try {
        hs._cancelPendingDelayedHover?.();
      } catch {
      }
      if (typeof hs._hideAllHovers === "function") hs._hideAllHovers();
      else for (let i = 0; i < 8; i++) hs.hideHover?.(true);
    }
  } catch {
  }
  for (const d of ocAe12Docs()) {
    try {
      for (const el of d.querySelectorAll(".workbench-hover-container")) el.remove();
      for (const el of d.querySelectorAll(".context-view")) {
        if (el.querySelector(".monaco-hover, .workbench-hover") && !el.querySelector(".monaco-menu, .monaco-list")) el.style.display = "none";
      }
      for (const el of d.querySelectorAll(".monaco-hover:not(.hidden)")) {
        if (el.closest(".monaco-menu, .monaco-list-row") || el.parentElement?.closest(".monaco-hover")) continue;
        el.classList.add("hidden");
      }
    } catch {
    }
  }
}
// AE 覆盖层（停靠罗盘、外沿格子标题、浮窗）上的 title 提示：拖动期间先拿掉，结束后放回，系统提示框不会残留
function ocAe12StripTitles(doc, strip) {
  if (!doc) return;
  try {
    if (strip) {
      for (const el of doc.querySelectorAll(".oc-ae-dock [title], .oc-dock-host-title [title], .oc-dock-host-tabs [title], .oc-ae-float-head [title], .oc-ae-float-head[title], .oc-ae-dock [data-ad-tip], .oc-dock-host-title [data-ad-tip], .oc-dock-host-tabs [data-ad-tip], .oc-ae-float-head [data-ad-tip], .oc-ae-float-head[data-ad-tip]")) {
        el.dataset.ocAe12Title = el.getAttribute("data-ad-tip") ?? el.getAttribute("title") ?? "";
        el.removeAttribute("title");
        el.removeAttribute("data-ad-tip");
      }
    } else {
      for (const el of doc.querySelectorAll("[data-oc-ae12-title]")) {
        const saved = (el.dataset.ocAe12Title ?? "").trim();
        el.removeAttribute("title");
        if (saved && !el.hasAttribute("data-ad-tip")) el.setAttribute("data-ad-tip", saved);
        delete el.dataset.ocAe12Title;
      }
    }
  } catch {
  }
}
// AllDe dock-unify A（2026-11-22）：停靠相关的悬停/高亮/预览只有一个清理入口 ocDockCleanup。
// 清掉：工作台悬停服务（含托管悬停、延迟中的悬停）、残留的 .workbench-hover-container / .monaco-hover / 装悬停的 .context-view、
// 外沿格子的「…」菜单、AE 覆盖层（蓝框、白线、提示文字、罗盘）、原生拖放反馈（编辑区灰色遮罩、视图分区遮罩、
// 图标栏插入线 dragged-over* / top|bottom|left|right）、拖动期间临时拿掉的 title。
// 调用点：拖动开始/结束（hide = dragend、drop、卡住检测）、Esc、窗口失焦、鼠标离开窗口、页面隐藏、
// 以及每次停靠/拆出/放回原处/页面打开关闭（ocDockCleanupSoon：0/150/450ms 各一次，等 DOM 搬完）。
function ocDockClearDropFeedback(d) {
  try {
    const win = d.defaultView ?? globalThis;
    for (const el of d.querySelectorAll("#monaco-workbench-editor-drop-overlay, .editor-group-overlay, #monaco-pane-drop-overlay, .monaco-workbench .pane-composite-part .drop-overlay")) {
      try {
        el.dispatchEvent(new win.MouseEvent("mouseover", { bubbles: true }));
      } catch {
      }
    }
    for (const el of d.querySelectorAll(".composite-bar.dragged-over, .composite-bar .dragged-over, .composite-bar .dragged-over-head, .composite-bar .dragged-over-tail")) {
      el.classList.remove("dragged-over", "dragged-over-head", "dragged-over-tail");
    }
    for (const el of d.querySelectorAll(".composite-bar .action-item.top, .composite-bar .action-item.bottom, .composite-bar .action-item.left, .composite-bar .action-item.right")) {
      el.classList.remove("top", "bottom", "left", "right");
    }
    for (const el of d.querySelectorAll(".pane.dragged-over")) {
      if (!el.querySelector("#monaco-pane-drop-overlay")) el.classList.remove("dragged-over");
    }
    for (const el of d.querySelectorAll(".drop-target-left, .drop-target-right, .drop-target-top, .drop-target-bottom")) {
      el.classList.remove("drop-target-left", "drop-target-right", "drop-target-top", "drop-target-bottom");
    }
    if (!OC_PAGE_DOCK_GUIDE?.dragKind) {
      for (const el of d.querySelectorAll(".oc-ae-dock-bar.visible, .oc-ae-dock-preview.visible, .oc-ae-dock-label.visible, .oc-ae-strip-clip.visible")) {
        el.classList.remove("visible");
      }
      for (const el of d.querySelectorAll(".oc-native-tab-ghost, .oc-ae-strip-ghost, .oc-ae-split-ghost")) {
        if (el.classList.contains("oc-leaving") && Date.now() < (el.__ocLeaveUntil || 0)) continue;
        el.remove();
      }
      for (const el of d.querySelectorAll(".oc-ae-shift-item, .oc-ae-shift-direct, .oc-ae-shift-collapsed, .oc-ae-pane-sec-shift, .oc-native-tab-shift")) {
        if (el.__ocShiftCleanup && Date.now() < (el.__ocShiftUntil || 0)) continue;
        el.classList.remove("oc-ae-shift-item", "oc-ae-shift-direct", "oc-ae-shift-collapsed", "oc-ae-pane-sec-shift", "oc-native-tab-shift");
        el.style.transform = "";
        el.style.opacity = "";
        el.__ocShiftKey = void 0;
      }
      for (const el of d.querySelectorAll(".oc-ae-split-existing, .oc-ae-edge-row-shift")) {
        if ((el.__ocSplitTimer || el.__ocEdgeTimer) && Date.now() < (el.__ocAnimUntil || 0)) continue;
        ocRestoreSplitElStyle(el);
      }
    }
  } catch {
  }
}
// dock-compass（2026-11-23）：拖动任何可停靠的东西时窗口中央出现 5 个方块。
//  中 = 浮动窗口（和拖出窗口同一个 apply({type:"float"})）；上/下/左/右 = 停靠到窗口那一侧最外沿，
//  目标就是 ocDockEdgeTarget 在那一侧最外一像素给出的同一个对象（同一条白线、同样大小、同一个放下），没有单独的停靠代码。
//  做不到的方向/不能浮动的东西不显示对应方块；方块只有自己接收指针，空隙照常判定下面的区域。
var OC_DOCK_COMPASS_ZONES = ["top", "left", "float", "right", "bottom"];
var OC_DOCK_FLOAT_LABEL = "\u5F39\u51FA\u4E3A\u6D6E\u52A8\u7A97\u53E3";
function ocDockCompassCreate(doc, root) {
  const compass = doc.createElement("div");
  compass.className = "oc-ae-dock-compass";
  for (const zone of OC_DOCK_COMPASS_ZONES) {
    const tile = doc.createElement("div");
    tile.className = "oc-ae-dock-tile";
    tile.dataset.zone = zone;
    const glyph = doc.createElement("div");
    glyph.className = "oc-ae-dock-glyph";
    tile.appendChild(glyph);
    compass.appendChild(tile);
  }
  root.appendChild(compass);
  return compass;
}
function ocDockCompassShow(guide) {
  const c = guide.compass;
  guide.ocCompassRects = [];
  guide.ocCompassZone = void 0;
  if (!c?.isConnected) return;
  const wb = guide.doc.querySelector(".monaco-workbench");
  if (!wb) return;
  guide.compassWb = wb;
  const a = ocAe2WorkArea(wb);
  // 哪些方块有效：浮动 = 这个东西能浮出；方向 = 那一侧最外沿确实有目标
  const on = {};
  for (const zone of OC_DOCK_COMPASS_ZONES) {
    try {
      on[zone] = !!(zone === "float" ? ocDockCompassFloatTarget(guide) : ocDockCompassEdge(guide, zone, a));
    } catch {
      on[zone] = false;
    }
  }
  const any = OC_DOCK_COMPASS_ZONES.some((z) => on[z]);
  for (const tile of c.children) {
    tile.classList.remove("active");
    tile.classList.toggle("oc-off", !on[tile.dataset.zone]);
  }
  if (!any) {
    c.classList.remove("visible");
    return;
  }
  c.style.left = (a.l + a.r) / 2 + "px";
  c.style.top = (a.t + a.b) / 2 + "px";
  c.classList.add("visible");
  for (const tile of c.children) {
    if (!on[tile.dataset.zone]) continue;
    const r = tile.getBoundingClientRect();
    guide.ocCompassRects.push({ zone: tile.dataset.zone, l: r.left, t: r.top, r: r.right, b: r.bottom });
  }
}
function ocDockCompassHide(guide) {
  try {
    const c = guide?.compass;
    if (!c) return;
    c.classList.remove("visible");
    for (const tile of c.children) tile.classList.remove("active");
    guide.ocCompassRects = [];
    guide.ocCompassZone = void 0;
  } catch {
  }
}
function ocDockCompassZoneAt(guide, x, y) {
  if (!guide?.dragKind || !guide.compass?.classList.contains("visible")) return void 0;
  for (const r of guide.ocCompassRects ?? []) {
    if (x >= r.l && x <= r.r && y >= r.t && y <= r.b) return r.zone;
  }
  return void 0;
}
function ocDockCompassHighlight(guide, zone) {
  if (guide.ocCompassZone === zone) return;
  guide.ocCompassZone = zone;
  for (const tile of guide.compass?.children ?? []) tile.classList.toggle("active", !!zone && tile.dataset.zone === zone);
}
var OC_DOCK_PANE_HDR_SEL = ".part.sidebar .monaco-pane-view .pane > .pane-header, .part.panel .monaco-pane-view .pane > .pane-header, .part.auxiliarybar .monaco-pane-view .pane > .pane-header";
// 鼠标是否在某个分区标题行上：按命中元素判断，外加拖动开始后第一次量到的标题行位置（外沿预览把界面缩小后命中会变，用原位置判断，避免来回跳）
function ocDockPointInPaneHeader(guide, hit, wb, x, y) {
  if (hit?.closest?.(OC_DOCK_PANE_HDR_SEL)) return true;
  if (!guide.ocPaneHdrSnap && !guide.ocSplitState) {
    guide.ocPaneHdrSnap = [...(wb?.querySelectorAll?.(OC_DOCK_PANE_HDR_SEL) ?? [])].filter(ocAe2Visible).map((h) => {
      const r = h.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    });
  }
  return !!guide.ocPaneHdrSnap?.some((r) => x >= r[0] && x <= r[0] + r[2] && y >= r[1] - 2 && y <= r[1] + r[3] + 2);
}
function ocDockCompassTarget(guide, zone, wb) {
  if (zone === "float") return ocDockCompassFloatTarget(guide);
  const a = guide.ocAe9WA ??= ocAe2WorkArea(wb ?? guide.compassWb);
  return ocDockCompassEdge(guide, zone, a);
}
// 方向方块 = 鼠标在那一侧最外一像素时外沿判定给出的目标（就是那条白线）
function ocDockCompassEdge(guide, side, a) {
  const mx = (a.l + a.r) / 2, my = (a.t + a.b) / 2;
  const x = side === "left" ? a.l + 1 : side === "right" ? a.r - 1 : mx;
  const y = side === "top" ? a.t + 1 : side === "bottom" ? a.b - 1 : my;
  const t = ocDockEdgeTarget(guide, a, x, y, false);
  return t && t !== "native" && t.type !== "ae14-noop" ? t : void 0;
}
// 中间方块 = 浮动窗口；不能浮出（或已经浮着）的东西不给目标
function ocDockCompassFloatTarget(guide) {
  if (!ocDockCanFloat(guide)) return void 0;
  const cr = guide.compass.getBoundingClientRect();
  return { type: "float", compass: true, rect: [cr.left - 40, cr.top - 40, cr.width + 80, cr.height + 80], label: OC_DOCK_FLOAT_LABEL };
}
function ocDockCanFloat(guide) {
  const kind = guide.dragKind, id = guide.dragId;
  const vds = guide.viewDescriptorService;
  try {
    if (kind === "dom") return !!globalThis.__ocDomDockDrag;
    if (kind === "editor") return !!guide.draggedEditor();
    if (kind !== "view" && kind !== "composite" || !id) return false;
    const pageViewId = ocPageDockViewIdFrom(id);
    const cid = pageViewId && OC_PAGE_DOCK.has(pageViewId) ? vds.getViewContainerByViewId(pageViewId)?.id : kind === "view" ? vds.getViewContainerByViewId(id)?.id : id;
    const vc = cid && vds.getViewContainerById(cid);
    if (!vc) return false;
    const loc = vds.getViewContainerLocation(vc);
    if (loc !== 0 && loc !== 1 && loc !== 2) return false;
    // 已经是浮窗：再浮一次什么都不变
    const f = OC_DOCK_STATE.floats.get(cid);
    if (f && f.frame?.isConnected && f.frame.style.display !== "none") return false;
    return true;
  } catch {
    return false;
  }
}
function ocDockCleanup(guide, why) {
  const g = guide ?? OC_PAGE_DOCK_GUIDE;
  const dragging = !!g?.dragKind;
  if (!dragging && g) ocAe12OverlayOff(g);
  ocAe12ClearHovers(g);
  if (!dragging) {
    for (const d of ocAe12Docs()) {
      ocAe12StripTitles(d, false);
      ocDockClearDropFeedback(d);
    }
  }
  if (why && g && OC_DOCK_CLEANUP_LOG.last !== why) {
    OC_DOCK_CLEANUP_LOG.last = why;
    g.logService?.trace?.("[AllDe] dock cleanup (" + why + ")");
  }
}
var OC_DOCK_CLEANUP_LOG = { last: "" };
function ocDockCleanupSoon(guide, why) {
  const run = () => ocDockCleanup(guide, why);
  run();
  setTimeout(run, 0);
  setTimeout(run, 150);
  setTimeout(run, 450);
}
// 旧名字保留给其余调用点：搬动 DOM 之后统一清理
function ocAe12AfterMove(guide) {
  ocDockCleanupSoon(guide, "moved");
}
function ocAe12OverlayOff(guide) {
  try {
    ocClearLiveDragVisuals(guide, true);
    guide.root?.classList.remove("visible", "oc-ae-native");
    guide.preview?.classList.remove("visible");
    guide.label?.classList.remove("visible");
    guide.ocAe2BarEl?.classList.remove("visible");
    ocDockCompassHide(guide);
    guide.doc?.body?.classList.remove("oc-ae-dragging");
  } catch {
  }
}
// 托管悬停（替代 title 属性的系统提示：系统提示在元素被搬走/重绘时会留在屏幕上，托管悬停离开即消失，也能被统一清理）
var OC_DOCK_HOVERS = /* @__PURE__ */ new WeakMap();
function ocDockHoverTitle(guide, el, text) {
  if (!el) return;
  const g = guide ?? OC_PAGE_DOCK_GUIDE;
  try {
    const old = OC_DOCK_HOVERS.get(el);
    if (old) {
      old.update(text ?? "");
      return;
    }
    const hs = g ? g.ocAe12Hover ??= g.instantiationService?.invokeFunction?.((a) => a.get(ocAe12IHoverService)) : void 0;
    if (hs?.setupManagedHover) {
      el.removeAttribute("title");
      OC_DOCK_HOVERS.set(el, hs.setupManagedHover(ocDockHoverDelegate("mouse"), el, text ?? ""));
      return;
    }
  } catch {
  }
  el.title = text ?? "";
}
function ocDockHoverDispose(root) {
  if (!root) return;
  try {
    for (const el of [root, ...root.querySelectorAll("*")]) {
      const h = OC_DOCK_HOVERS.get(el);
      if (h) {
        OC_DOCK_HOVERS.delete(el);
        try {
          h.dispose();
        } catch {
        }
      }
    }
  } catch {
  }
}
// Esc、窗口失焦、鼠标离开窗口、页面隐藏：拖动其实已经结束（或卡住）时把拖动收掉；没在拖时只做清理。每个窗口（含辅助窗口）装一次
function ocDockInstallCleanupWatch(guide) {
  const docs = new Set([guide?.doc, ...ocAe12Docs()].filter(Boolean));
  for (const doc of docs) ocDockWatchDoc(guide, doc);
  try {
    if (!guide.ocDockWinHook && typeof ocPreviewOnDidRegisterWindow === "function") {
      guide.ocDockWinHook = true;
      guide._register?.(ocPreviewOnDidRegisterWindow(({ window: w }) => {
        try {
          if (w?.document) ocDockWatchDoc(guide, w.document);
        } catch {
        }
      }));
    }
  } catch {
  }
}
function ocDockWatchDoc(guide, doc) {
  if (!doc || doc.__ocDockWatch) return;
  doc.__ocDockWatch = true;
  ocAeLiveDragStyle(doc);
  const win = doc.defaultView ?? globalThis;
  const end = (why) => {
    if (guide.dragKind) {
      guide.logService?.info?.("[AllDe] dock drag reset (" + why + ") " + guide.dragKind);
      try {
        if (!guide.dropped) {
          for (const part of guide.ocTempHidden ?? []) {
            try {
              guide.layoutService.setPartHidden(false, part);
            } catch {
            }
          }
        }
      } catch {
      }
      guide.ocTempHidden = [];
      guide.hide();
      globalThis.__ocDomDockDrag = void 0;
    } else ocDockCleanup(guide, why);
  };
  try {
    win.addEventListener("keydown", (e) => {
      if (e.key === "Escape") end("escape");
    }, true);
    win.addEventListener("blur", () => {
      // 拖动经过网页视图时也可能失焦：只有 500ms 内没有任何拖动事件才当作结束
      const check = () => {
        if (!guide.dragKind || Date.now() - (guide.ocLastDragEvt ?? 0) > 500) end("blur");
        else setTimeout(check, 400);
      };
      check();
    });
    // 鼠标离开窗口：没在拖时清掉悬停（拖动中离开窗口由 dragend 的「拖出窗口 = 浮出」处理，这里只收预览）
    doc.documentElement?.addEventListener("mouseleave", () => {
      if (!guide.dragKind) ocDockCleanup(guide, "mouse left window");
    });
    doc.addEventListener("dragleave", (e) => {
      if (!guide.dragKind || e.relatedTarget) return;
      const w = doc.defaultView ?? globalThis;
      if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= w.innerWidth || e.clientY >= w.innerHeight) {
        try {
          guide.setTarget(void 0);
        } catch {
        }
      }
    }, true);
    doc.addEventListener("visibilitychange", () => {
      if (doc.visibilityState === "hidden") end("hidden");
    });
  } catch {
  }
}
// ---- AllDe live-strip-and-split-20261127: 浏览器式条带实时入位让位动画 + 无损实时分屏预览
function ocAeLiveDragStyle(doc) {
  if (!doc?.head || doc.getElementById("oc-ae-live-drag-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-ae-live-drag-style";
  st.textContent = [
    ".oc-ae-shift-item{transition:transform .18s cubic-bezier(.2,.8,.2,1),opacity .14s ease !important;will-change:transform}",
    ".oc-ae-shift-direct{transition:opacity .12s ease,box-shadow .12s ease !important;z-index:8 !important;position:relative !important;box-shadow:0 4px 14px rgba(0,0,0,.28) !important}",
    ".oc-ae-pane-sec-shift{z-index:6 !important;background:var(--vscode-sideBarSectionHeader-background,var(--vscode-sideBar-background,var(--vscode-panel-background,#252526)))}",
    ".oc-ae-shift-collapsed{opacity:0 !important;pointer-events:none !important}",
    ".oc-ae-dock-compass.oc-compass-quiet{opacity:.18 !important;pointer-events:none !important;transition:opacity .15s ease}",
    ".oc-ae-strip-clip{position:fixed;overflow:hidden;pointer-events:none;z-index:12;display:none}",
    ".oc-ae-strip-clip.visible{display:block}",
    ".oc-ae-strip-ghost{position:absolute;left:0;top:0;pointer-events:none;box-sizing:border-box;will-change:transform,opacity;transition:opacity .14s ease}",
    ".oc-ae-strip-ghost.oc-leaving{transition:transform .16s cubic-bezier(.2,.8,.2,1),opacity .14s ease !important;opacity:0 !important}",
    ".oc-ae-strip-ghost-tab-shell{display:inline-flex;align-items:center;gap:6px;height:100%;padding:0 10px;box-sizing:border-box;max-width:220px;font-size:13px;white-space:nowrap;overflow:hidden;background:var(--vscode-tab-activeBackground,var(--vscode-editor-background,#1e1e1e));color:var(--vscode-tab-activeForeground,var(--vscode-foreground,#fff));border-right:1px solid var(--vscode-tab-border,rgba(128,128,128,.22));box-shadow:inset 0 2px 0 var(--vscode-tab-activeBorderTop,var(--vscode-focusBorder,#0078d4)),0 4px 12px rgba(0,0,0,.24)}",
    ".oc-ae-strip-ghost-tab-clone{box-shadow:inset 0 2px 0 var(--vscode-tab-activeBorderTop,var(--vscode-focusBorder,#0078d4)),0 4px 12px rgba(0,0,0,.24) !important;opacity:.96 !important}",
    ".oc-ae-strip-ghost-tab-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:160px;line-height:1.2}",
    ".oc-ae-strip-ghost-tab-close{opacity:.65;font-size:12px !important;margin-left:2px;flex:none}",
    ".oc-ae-strip-ghost-btn{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;position:relative;color:var(--vscode-panelTitle-activeForeground,var(--vscode-activityBar-foreground,var(--vscode-foreground,#fff)));background:var(--vscode-toolbar-hoverBackground,rgba(128,128,128,.16));border-radius:4px;box-shadow:0 3px 10px rgba(0,0,0,.22);white-space:nowrap;overflow:hidden}",
    ".oc-ae-strip-ghost-btn.oc-horiz::after{content:'';position:absolute;left:4px;right:4px;bottom:0;height:2px;border-radius:1px;background:var(--vscode-panelTitle-activeBorder,var(--vscode-focusBorder,#0078d4))}",
    ".oc-ae-strip-ghost-btn.oc-vert::after{content:'';position:absolute;left:0;top:6px;bottom:6px;width:2px;border-radius:1px;background:var(--vscode-activityBar-activeBorder,var(--vscode-focusBorder,#0078d4))}",
    ".oc-ae-strip-ghost-btn.oc-text{padding:0 10px;font-size:11px;gap:5px;border-radius:3px}",
    ".oc-ae-strip-ghost-btn .codicon{font-size:16px !important;color:inherit !important}",
    ".oc-ae-strip-ghost-btn.oc-activity .codicon{font-size:22px !important}",
    ".oc-ae-strip-ghost-pane-sec{display:flex;align-items:center;gap:4px;padding:0 8px 0 4px;box-sizing:border-box;width:100%;height:100%;font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;color:var(--vscode-sideBarSectionHeader-foreground,var(--vscode-sideBar-foreground,var(--vscode-foreground,#ccc)));background:color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 15%,var(--vscode-sideBarSectionHeader-background,var(--vscode-sideBar-background,#252526)));border-top:1px solid color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 52%,var(--vscode-sideBarSectionHeader-border,rgba(128,128,128,.24)));border-bottom:1px solid color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 52%,var(--vscode-sideBarSectionHeader-border,rgba(128,128,128,.24)));box-shadow:inset 2px 0 0 var(--vscode-focusBorder,#0078d4),0 3px 10px rgba(0,0,0,.22)}",
    ".oc-ae-strip-ghost-pane-sec .oc-ae-pane-twistie{font-size:16px !important;width:16px;height:16px;display:inline-flex;align-items:center;justify-content:center;opacity:.88;flex:none}",
    ".oc-ae-strip-ghost-pane-sec .codicon:not(.oc-ae-pane-twistie){font-size:13px !important;opacity:.9;flex:none}",
    ".oc-ae-strip-ghost-pane-sec-title{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;line-height:1.2}",
    ".oc-ae-split-existing{overflow:hidden !important;pointer-events:none !important;border-radius:6px !important;box-shadow:0 0 0 1px var(--vscode-editorGroup-border,var(--vscode-panel-border,rgba(128,128,128,.32))) !important;transition:transform .2s cubic-bezier(.2,.8,.2,1),width .2s cubic-bezier(.2,.8,.2,1),height .2s cubic-bezier(.2,.8,.2,1),border-radius .2s ease !important;will-change:transform,width,height}",
    ".oc-ae-split-ghost{position:fixed;z-index:4;pointer-events:none;display:none;flex-direction:column;overflow:hidden;box-sizing:border-box;border-radius:11px;border:1.5px solid var(--vscode-focusBorder,#297aa0);background:var(--vscode-editor-background,#191d27);color:var(--vscode-foreground,#e4e8ef);box-shadow:0 12px 32px rgba(0,0,0,.32);opacity:0;transform:scale(.975);transition:left .2s cubic-bezier(.2,.8,.2,1),top .2s cubic-bezier(.2,.8,.2,1),width .2s cubic-bezier(.2,.8,.2,1),height .2s cubic-bezier(.2,.8,.2,1),opacity .15s ease,transform .18s cubic-bezier(.2,.8,.2,1)}",
    ".oc-ae-split-ghost.visible{display:flex;opacity:1;transform:scale(1)}",
    ".oc-ae-split-ghost.oc-leaving{opacity:0 !important;transform:scale(.96) !important}",
    ".oc-ae-split-ghost.oc-pane-kind{background:var(--vscode-sideBar-background,var(--vscode-panel-background,#252526))}",
    ".oc-ae-split-ghost.oc-edge-kind{background:var(--vscode-sideBar-background,var(--vscode-editor-background,#252526))}",
    ".oc-ae-split-ghost-edge-tabs{height:35px;flex:none;display:flex;align-items:center;padding:0 6px;background:var(--vscode-activityBarTop-background,var(--vscode-sideBar-background,#252526));border-bottom:1px solid var(--vscode-sideBarActivityBarTop-border,rgba(128,128,128,.18))}",
    ".oc-ae-split-ghost.oc-edge-kind .oc-ae-split-ghost-head{height:32px;align-items:center;padding:0 12px;gap:6px;font-size:11px;font-weight:600;background:var(--vscode-sideBar-background,transparent)}",
    ".oc-ae-edge-row-shift{transform-origin:0 0 !important;transition:transform .2s cubic-bezier(.2,.8,.2,1) !important;will-change:transform;border-radius:6px;overflow:hidden}",
    ".monaco-workbench .part.editor .tab.drop-target-left::before,.monaco-workbench .part.editor .tab.drop-target-right::after,body.oc-ae-dragging .monaco-workbench .tab.drop-target-left::before,body.oc-ae-dragging .monaco-workbench .tab.drop-target-right::after{display:none !important;opacity:0 !important}",
    ".modern-ui .monaco-workbench .part.panel .monaco-pane-view .pane,.modern-ui .monaco-workbench .part.panel .monaco-pane-view .pane>.pane-header{background-color:var(--vscode-sideBar-background,var(--vscode-panel-background)) !important}",
    ".oc-ae-split-ghost-head{height:35px;flex:none;display:flex;align-items:stretch;background:var(--vscode-editorGroupHeader-tabsBackground,rgba(128,128,128,.08));border-bottom:1px solid var(--vscode-editorGroupHeader-tabsBorder,rgba(128,128,128,.18))}",
    ".oc-ae-split-ghost.oc-pane-kind .oc-ae-split-ghost-head{height:24px;align-items:center;padding:0 10px;gap:6px;font-size:11px;font-weight:600;background:var(--vscode-sideBarSectionHeader-background,rgba(128,128,128,.1))}",
    ".oc-ae-split-ghost-tab{display:inline-flex;align-items:center;gap:6px;padding:0 12px;max-width:240px;font-size:12px;white-space:nowrap;overflow:hidden;background:var(--vscode-tab-activeBackground,var(--vscode-editor-background,#1e1e1e));color:var(--vscode-tab-activeForeground,var(--vscode-foreground,#fff));border-right:1px solid var(--vscode-tab-border,rgba(128,128,128,.2));box-shadow:inset 0 2px 0 var(--vscode-tab-activeBorderTop,var(--vscode-focusBorder,#0078d4))}",
    ".oc-ae-split-ghost-body{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:12px;overflow:hidden;background:linear-gradient(180deg,rgba(128,128,128,.04),transparent)}",
    ".oc-ae-split-ghost-badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;background:var(--vscode-editorWidget-background,rgba(30,30,30,.85));border:1px solid var(--vscode-widget-border,rgba(128,128,128,.25));color:var(--vscode-foreground,#eee);max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
    ".oc-ae-split-ghost-sub{font-size:11px;opacity:.68;white-space:nowrap}",
    "@media (prefers-reduced-motion:reduce){.oc-ae-shift-item,.oc-ae-strip-ghost,.oc-ae-split-existing,.oc-ae-split-ghost{transition:none !important}}"
  ].join("\n");
  doc.head.appendChild(st);
}
function ocPointInBox(x, y, r) {
  return !!r && x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3];
}
function ocNaturalBox(el) {
  if (!el) return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  const r = el.getBoundingClientRect();
  let dx = 0, dy = 0;
  try {
    const win = el.ownerDocument?.defaultView ?? globalThis;
    const tf = win.getComputedStyle(el).transform;
    if (tf && tf !== "none") {
      const m = new win.DOMMatrixReadOnly(tf);
      dx = m.m41 || 0;
      dy = m.m42 || 0;
      if (Math.abs((m.a || 1) - 1) > 0.01 || Math.abs((m.d || 1) - 1) > 0.01) {
        const w = el.offsetWidth || r.width, h = el.offsetHeight || r.height;
        if (el.classList?.contains("oc-ae-edge-row-shift")) {
          const l0 = r.left - dx, t0 = r.top - dy;
          return { left: l0, top: t0, right: l0 + w, bottom: t0 + h, width: w, height: h };
        }
        const l = r.left + r.width / 2 - dx - w / 2, t = r.top + r.height / 2 - dy - h / 2;
        return { left: l, top: t, right: l + w, bottom: t + h, width: w, height: h };
      }
    }
  } catch {
  }
  const l = r.left - dx, t = r.top - dy;
  return { left: l, top: t, right: l + r.width, bottom: t + r.height, width: r.width, height: r.height };
}
function ocGroupBaseRect(guide, groupEl) {
  if (!groupEl) return [0, 0, 0, 0];
  guide.ocBoxCache ??= /* @__PURE__ */ new Map();
  const cached = guide.ocBoxCache.get(groupEl);
  if (cached) return cached;
  if (guide.ocSplitState?.existingEl === groupEl && guide.ocSplitState.baseRect) return guide.ocSplitState.baseRect;
  const p = groupEl.parentElement;
  if (p?.classList?.contains("grid-view-view") && !guide.ocSplitState?.edgeRows?.length) {
    const pr = ocAe2Rect(p);
    if (pr[2] > 20 && pr[3] > 20) guide.ocBoxCache.set(groupEl, pr);
    return pr;
  }
  const b = ocNaturalBox(groupEl);
  const out = [b.left, b.top, b.width, b.height];
  if (out[2] > 20 && out[3] > 20) guide.ocBoxCache.set(groupEl, out);
  return out;
}
function ocPaneBaseRect(guide, paneEl) {
  if (!paneEl) return [0, 0, 0, 0];
  guide.ocBoxCache ??= /* @__PURE__ */ new Map();
  const cached = guide.ocBoxCache.get(paneEl);
  if (cached) return cached;
  if (guide.ocSplitState?.existingEl === paneEl && guide.ocSplitState.baseRect) return guide.ocSplitState.baseRect;
  if (paneEl.classList?.contains("split-view-view") && !guide.ocSplitState?.edgeRows?.length && !guide.ocSplitState?.existingEl?.contains?.(paneEl)) {
    const sr = ocAe2Rect(paneEl);
    if (sr[2] > 10 && sr[3] > 10) guide.ocBoxCache.set(paneEl, sr);
    return sr;
  }
  const p = paneEl.parentElement;
  if (p?.classList?.contains("split-view-view") && !guide.ocSplitState?.edgeRows?.length && !guide.ocSplitState?.existingEl?.contains?.(p)) {
    const pr = ocAe2Rect(p);
    if (pr[2] > 10 && pr[3] > 10) guide.ocBoxCache.set(paneEl, pr);
    return pr;
  }
  const b = ocNaturalBox(paneEl);
  const out = [b.left, b.top, b.width, b.height];
  if (out[2] > 10 && out[3] > 10) guide.ocBoxCache.set(paneEl, out);
  return out;
}
function ocResetLiveDragSession(guide) {
  guide.ocDragOrigin = void 0;
  guide.ocPaneHdrSnap = void 0;
  guide.ocPaneGrab = void 0;
  guide.ocDragMeta = void 0;
  guide.ocStripCache = /* @__PURE__ */ new Map();
  guide.ocBoxCache = /* @__PURE__ */ new Map();
  guide.ocEdgeRowSnap = void 0;
}
function ocRecordDragOrigin(guide, ev) {
  if (!guide || !ev) return;
  try {
    const raw = ev.target?.nodeType === 1 ? ev.target : ev.target?.parentElement;
    const paneHdr = raw?.closest?.(".monaco-pane-view .pane > .pane-header");
    if (paneHdr) {
      const hb = ocNaturalBox(paneHdr);
      const hasPt = typeof ev.clientY === "number" && (ev.clientX !== 0 || ev.clientY !== 0);
      guide.ocPaneGrab = { hdrEl: paneHdr, grabDy: hasPt ? Math.max(3, Math.min(hb.height - 3, ev.clientY - hb.top)) : hb.height / 2 };
      return;
    }
    const itemEl = raw?.closest?.(".editor-group-container > .title .tabs-container > .tab, .composite-bar .action-item, .oc-ae9-edge[data-oc-ae14-cell] > .oc-dock-host-tabs > .oc-dock-host-tab");
    if (!itemEl) return;
    let stripEl, stripKind, items;
    const tc = itemEl.closest(".editor-group-container > .title .tabs-container");
    if (tc) {
      stripEl = tc;
      stripKind = "tab-strip";
      items = [...tc.querySelectorAll(":scope > .tab")].filter(ocAe2Visible);
    } else {
      const cb = itemEl.closest(".composite-bar");
      if (cb) {
        stripEl = cb;
        stripKind = "composite-strip";
        items = ocDockStripEntries(guide, cb, void 0).map((en) => en.el);
      } else {
        const ct = itemEl.closest(".oc-ae9-edge[data-oc-ae14-cell] > .oc-dock-host-tabs");
        if (ct) {
          stripEl = ct;
          stripKind = "cell-strip";
          items = [...ct.children].filter(ocAe2Visible);
        }
      }
    }
    if (!stripEl || !items?.length) return;
    const rects = items.map(ocNaturalBox);
    const fromIdx = items.indexOf(itemEl);
    if (fromIdx < 0) return;
    const vertical = rects.length > 1 ? Math.abs(rects[1].top - rects[0].top) > 4 : !!stripEl.closest(".part.activitybar");
    let gap = 0;
    if (rects.length > 1) {
      const rawGap = vertical ? rects[1].top - rects[0].bottom : rects[1].left - rects[0].right;
      if (Number.isFinite(rawGap) && rawGap > -2 && rawGap < 24) gap = Math.max(0, rawGap);
    }
    const selfR = rects[fromIdx];
    const hasPt = typeof ev.clientX === "number" && typeof ev.clientY === "number" && (ev.clientX !== 0 || ev.clientY !== 0);
    const grabDx = hasPt ? Math.max(4, Math.min(selfR.width - 4, ev.clientX - selfR.left)) : selfR.width / 2;
    const grabDy = hasPt ? Math.max(4, Math.min(selfR.height - 4, ev.clientY - selfR.top)) : selfR.height / 2;
    guide.ocDragOrigin = { itemEl, stripEl, stripKind, items, rects, vertical, gap, fromIdx, grabDx, grabDy };
  } catch {
  }
}
function ocDragVisualMeta(guide) {
  if (guide.ocDragMeta) return guide.ocDragMeta;
  const kind = guide.dragKind, id = guide.dragId;
  const vds = guide.viewDescriptorService;
  let title = "", icon = defaultViewIcon, tabSourceEl;
  try {
    if (kind === "editor") {
      if (guide.ocDragOrigin?.stripKind === "tab-strip") tabSourceEl = guide.ocDragOrigin.itemEl;
      const d = guide.draggedEditor();
      const ed = d?.editor;
      title = ed?.getName?.() || guide.ocDragTabName || (tabSourceEl?.querySelector?.(".label-name")?.textContent ?? "").trim() || "\u9875\u9762";
      const w = ed ? ocAe7WinOf(guide, ed) : void 0;
      if (w?.kind === "composite") icon = ocAe14VcIcon(guide, w.id);
      else if (w?.kind === "view" && w.id && !String(w.id).endsWith(".__new")) {
        const desc = vds.getViewDescriptorById(w.id);
        const own = vds.getViewContainerByViewId(w.id);
        icon = desc?.containerIcon ?? (own ? ocAe14VcIcon(guide, own.id) : ocPageDockIcon(ed, title));
      } else {
        icon = ocPageDockIcon(ed, title);
        if (icon === defaultViewIcon && ed && ocIsTextDockable(ed)) icon = Codicon.fileCode ?? Codicon.file ?? defaultViewIcon;
      }
    } else if (kind === "composite") {
      const vc = vds.getViewContainerById(id);
      title = ocAeVcTitle(vc) || id || "\u7A97\u53E3";
      icon = ocAe14VcIcon(guide, id);
    } else if (kind === "view") {
      const desc = vds.getViewDescriptorById(id);
      const own = vds.getViewContainerByViewId(id);
      const dn = desc?.name;
      title = (typeof dn === "string" ? dn : dn?.value) || ocAeVcTitle(own) || id || "\u89C6\u56FE";
      icon = desc?.containerIcon ?? (own ? ocAe14VcIcon(guide, own.id) : defaultViewIcon);
    } else if (kind === "dom") {
      const info = globalThis.__ocDomDockDrag;
      title = info?.title || "\u4EFB\u52A1";
      icon = info?.icon ?? (String(info?.id ?? id).startsWith("bridgeTasks") ? Codicon.checklist ?? Codicon.tasklist ?? defaultViewIcon : defaultViewIcon);
    }
  } catch {
  }
  guide.ocDragMeta = { title: title || "\u7A97\u53E3", icon: icon ?? defaultViewIcon, tabSourceEl };
  return guide.ocDragMeta;
}
function ocGetStripSnapshot(guide, stripKind, stripEl, clipEl, items, vertical) {
  guide.ocStripCache ??= /* @__PURE__ */ new Map();
  let snap = guide.ocStripCache.get(stripEl);
  if (!snap || snap.items.length !== items.length || snap.items.some((el, i) => el !== items[i])) {
    const rects = items.map(ocNaturalBox);
    const stripBox = ocNaturalBox(stripEl);
    const clipBox = ocNaturalBox(clipEl ?? stripEl);
    let gap = stripKind === "cell-strip" ? 2 : 0;
    if (rects.length > 1) {
      const g0 = vertical ? rects[1].top - rects[0].bottom : rects[1].left - rects[0].right;
      if (Number.isFinite(g0) && g0 > -2 && g0 < 24) gap = Math.max(0, g0);
    }
    snap = { stripKind, stripEl, clipEl: clipEl ?? stripEl, items, rects, stripBox, clipBox, vertical, gap };
    guide.ocStripCache.set(stripEl, snap);
  }
  return snap;
}
function ocEstimateGhostSize(guide, snap) {
  const meta = ocDragVisualMeta(guide);
  const sample = snap.rects[0];
  if (snap.stripKind === "tab-strip") {
    if (meta.tabSourceEl) {
      const b = ocNaturalBox(meta.tabSourceEl);
      if (b.width > 24) return { w: Math.min(220, Math.max(72, Math.round(b.width))), h: Math.round(sample?.height || snap.stripBox.height || 35) };
    }
    const estW = Math.min(200, Math.max(88, 52 + [...(meta.title || "")].reduce((s, ch) => s + (ch.charCodeAt(0) > 127 ? 13 : 7.5), 0)));
    return { w: Math.round(estW), h: Math.round(sample?.height || snap.stripBox.height || 35) };
  }
  if (snap.stripKind === "cell-strip") {
    return { w: Math.round(sample?.width || 28), h: Math.round(sample?.height || 28) };
  }
  const sampleEl = snap.items[0];
  const lbl = sampleEl?.querySelector?.(".action-label");
  const isText = !!lbl && !lbl.classList.contains("codicon") && (lbl.textContent ?? "").trim().length > 0;
  if (isText && !snap.vertical) {
    const estW = Math.min(160, Math.max(46, 24 + [...(meta.title || "")].reduce((s, ch) => s + (ch.charCodeAt(0) > 127 ? 12 : 7), 0)));
    return { w: Math.round(estW), h: Math.round(sample?.height || snap.stripBox.height || 35), isText: true };
  }
  const isAct = !!snap.stripEl.closest(".part.activitybar");
  const defSz = isAct ? 48 : 28;
  return { w: Math.round(sample?.width || defSz), h: Math.round(sample?.height || defSz), isText: false, isAct };
}
function ocResolveStripSlot(guide, cfg) {
  const { stripKind, stripEl, clipEl, items, vertical, x, y, sameStripFromIdx } = cfg;
  const snap = ocGetStripSnapshot(guide, stripKind, stripEl, clipEl, items, vertical);
  const R = snap.rects;
  const N = R.length;
  const same = sameStripFromIdx >= 0 && sameStripFromIdx < N;
  const gsz = same ? { w: R[sameStripFromIdx].width, h: R[sameStripFromIdx].height } : ocEstimateGhostSize(guide, snap);
  let slot = 0;
  if (same) {
    const orig = guide.ocDragOrigin;
    const grab = vertical ? orig?.stripEl === stripEl ? orig.grabDy : gsz.h / 2 : orig?.stripEl === stripEl ? orig.grabDx : gsz.w / 2;
    const selfSz = vertical ? gsz.h : gsz.w;
    const dragStart = (vertical ? y : x) - grab;
    const dragEnd = dragStart + selfSz;
    slot = sameStripFromIdx;
    for (let i = 0; i < sameStripFromIdx; i++) {
      const a0 = vertical ? R[i].top : R[i].left;
      const sz = vertical ? R[i].height : R[i].width;
      if (dragStart < a0 + sz * 0.55) {
        slot = i;
        break;
      }
    }
    if (slot === sameStripFromIdx) {
      for (let i = N - 1; i > sameStripFromIdx; i--) {
        const a0 = vertical ? R[i].top : R[i].left;
        const sz = vertical ? R[i].height : R[i].width;
        if (dragEnd > a0 + sz * 0.45) {
          slot = i;
          break;
        }
      }
    }
  } else {
    slot = N;
    for (let i = 0; i < N; i++) {
      const mid = vertical ? R[i].top + R[i].height / 2 : R[i].left + R[i].width / 2;
      if ((vertical ? y : x) < mid) {
        slot = i;
        break;
      }
    }
  }
  const applyIndex = same ? slot > sameStripFromIdx ? slot + 1 : slot : slot;
  let ghostAxis;
  if (N === 0) {
    ghostAxis = vertical ? snap.stripBox.top + 2 : snap.stripBox.left + (stripKind === "cell-strip" ? 6 : 2);
  } else if (same) {
    let acc = vertical ? R[0].top : R[0].left;
    for (let i = 0; i < N; i++) {
      if (i === sameStripFromIdx) continue;
      if (i < slot || i === slot && slot > sameStripFromIdx) acc += (vertical ? R[i].height : R[i].width) + snap.gap;
    }
    ghostAxis = acc;
  } else if (slot < N) {
    ghostAxis = vertical ? R[slot].top : R[slot].left;
  } else {
    ghostAxis = (vertical ? R[N - 1].bottom : R[N - 1].right) + snap.gap;
  }
  const crossPos = N > 0 ? vertical ? R[Math.min(slot, N - 1)].left : R[Math.min(slot, N - 1)].top : vertical ? snap.stripBox.left + Math.max(0, (snap.stripBox.width - gsz.w) / 2) : snap.stripBox.top + Math.max(0, (snap.stripBox.height - gsz.h) / 2);
  const barRect = vertical ? [crossPos, ghostAxis, gsz.w, gsz.h] : [ghostAxis, crossPos, gsz.w, gsz.h];
  const liveStrip = { snap, same, fromIdx: sameStripFromIdx, slot, ghostSize: gsz, ghostAxis, crossPos };
  return { slot, applyIndex, barRect, liveStrip };
}
function ocResolvePaneSectionTarget(guide, info, vc, location, visDescs, paneRects, cBase, hit, x, y) {
  if (!info?.vertical || !info.pv?.classList?.contains("monaco-pane-view") || !ocAe2CanSection(guide, vc.id)) return void 0;
  const N = info.views.length;
  if (!N) return void 0;
  const innerPanes = info.views.map((v) => v.classList?.contains("split-view-view") ? v.querySelector(":scope > .pane") ?? v : v);
  const hdrEls = innerPanes.map((p) => p.querySelector?.(":scope > .pane-header") ?? null);
  const sampleHdr = hdrEls.find((h) => h && ocAe2Visible(h));
  if (!sampleHdr && N <= 1) return void 0;
  const hdrH = Math.max(18, Math.min(36, Math.round(sampleHdr ? ocPaneBaseRect(guide, sampleHdr)[3] : 22) || 22));
  const isCol = info.views.map((v, i) => {
    const h = hdrEls[i], p = innerPanes[i], r = paneRects[i];
    if (!r) return false;
    if (r[3] <= hdrH + 14) return true;
    if (p?.classList?.contains("collapsed")) return true;
    if (h?.getAttribute?.("aria-expanded") === "false") return true;
    return false;
  });
  if (x < cBase[0] - 6 || x > cBase[0] + cBase[2] + 6) return void 0;
  const runs = [];
  for (let i = 0; i < N; i++) {
    if (!isCol[i]) continue;
    let j = i;
    while (j + 1 < N && isCol[j + 1]) j++;
    runs.push({ start: i, end: j });
    i = j;
  }
  const sameFrom = guide.dragKind === "view" ? visDescs.findIndex((d) => d?.id === guide.dragId) : -1;
  const activeKey = guide.ocActiveStrip?.snap?.clusterKey;
  const cBot = cBase[1] + cBase[3];
  for (const run of runs) {
    const { start: cStart, end: cEnd } = run;
    const runTop = paneRects[cStart][1];
    const runBot = paneRects[cEnd][1] + paneRects[cEnd][3];
    const freeBottom = cEnd === N - 1 ? Math.max(0, cBot - runBot) : 0;
    const hasExpBelow = cEnd + 1 < N && !isCol[cEnd + 1];
    const hasExpAbove = cStart > 0 && !isCol[cStart - 1];
    const inClusterSame = sameFrom >= cStart && sameFrom <= cEnd;
    const growsUp = !inClusterSame && !hasExpBelow && freeBottom < hdrH && hasExpAbove;
    const clusterKey = vc.id + ":run:" + cStart + "-" + cEnd;
    const wasActive = activeKey === clusterKey;
    const bandMinY = growsUp ? runTop - (wasActive ? hdrH + 8 : 6) : runTop - (wasActive ? 8 : 3);
    const bandMaxY = hasExpBelow ? runBot + hdrH + (wasActive ? 6 : 0) : cEnd === N - 1 && freeBottom >= hdrH ? runBot + Math.min(freeBottom, hdrH * (wasActive ? 2.6 : 1.8)) : Math.max(runBot, cBot) + 4;
    if (y < bandMinY || y > bandMaxY) continue;
    if (inClusterSame) {
      const selfR = paneRects[sameFrom];
      const grabDy = guide.ocPaneGrab ? guide.ocPaneGrab.grabDy : hdrH / 2;
      const dragTop = y - grabDy, dragBot = dragTop + selfR[3];
      let slot = sameFrom;
      for (let i = cStart; i < sameFrom; i++) {
        if (dragTop < paneRects[i][1] + paneRects[i][3] * 0.55) {
          slot = i;
          break;
        }
      }
      if (slot === sameFrom) {
        for (let i = cEnd; i > sameFrom; i--) {
          if (dragBot > paneRects[i][1] + paneRects[i][3] * 0.45) {
            slot = i;
            break;
          }
        }
      }
      const applyIdx = slot > sameFrom ? slot + 1 : slot;
      const beforeViewId = visDescs[applyIdx]?.id;
      const noop = ocAe2SectionNoop(guide, vc, visDescs, beforeViewId);
      const shifts = [];
      for (let i = cStart; i <= cEnd; i++) {
        if (i === sameFrom) continue;
        const dy = slot < sameFrom && i >= slot && i < sameFrom ? selfR[3] : slot > sameFrom && i > sameFrom && i <= slot ? -selfR[3] : 0;
        shifts.push({ el: info.views[i], dy, paneSec: true });
      }
      const snap = { stripKind: "pane-section", stripEl: info.pv, clusterKey, clipBox: { left: cBase[0], top: cBase[1], width: cBase[2], height: cBase[3] }, items: shifts.map((s) => s.el), vertical: true };
      const liveStrip = { kind: "pane-section", snap, same: true, directEl: info.views[sameFrom], selfRect: selfR, grabDy, minY: runTop - 2, maxY: runBot - selfR[3] + 2, shifts };
      return { type: "ae-section", location, containerId: vc.id, beforeViewId, rect: [cBase[0], selfR[1], cBase[2], hdrH], liveStrip, noop };
    }
    let slot = cEnd + 1;
    if (growsUp) {
      for (let i = cStart; i <= cEnd; i++) {
        if (y < paneRects[i][1] + hdrH * 0.38) {
          slot = i;
          break;
        }
      }
    } else {
      for (let i = cStart; i <= cEnd; i++) {
        if (y < paneRects[i][1] + hdrH * 0.5) {
          slot = i;
          break;
        }
      }
    }
    const beforeViewId = visDescs[slot]?.id;
    if (ocAe2SectionNoop(guide, vc, visDescs, beforeViewId)) return { type: "ae14-noop" };
    const shifts = [];
    let ghostY;
    if (growsUp) {
      for (let i = cStart; i <= cEnd; i++) shifts.push({ el: info.views[i], dy: i < slot ? -hdrH : 0, paneSec: true });
      ghostY = slot <= cEnd ? paneRects[slot][1] - hdrH : runBot - hdrH;
    } else {
      for (let i = cStart; i <= cEnd; i++) shifts.push({ el: info.views[i], dy: i >= slot ? hdrH : 0, paneSec: true });
      if (hasExpBelow) shifts.push({ el: innerPanes[cEnd + 1], dy: hdrH, paneSec: false });
      ghostY = slot <= cEnd ? paneRects[slot][1] : runBot;
    }
    const ghostSize = { w: Math.round(cBase[2]), h: hdrH };
    const snap = { stripKind: "pane-section", stripEl: info.pv, clusterKey, clipBox: { left: cBase[0], top: cBase[1], width: cBase[2], height: cBase[3] }, items: shifts.map((s) => s.el), vertical: true };
    const liveStrip = { kind: "pane-section", snap, same: false, shifts, ghostSize, ghostAxis: ghostY, crossPos: cBase[0] };
    return { type: "ae-section", location, containerId: vc.id, beforeViewId, rect: [cBase[0], ghostY, cBase[2], hdrH], liveStrip };
  }
  for (let i = 0; i < N; i++) {
    if (isCol[i] || i > 0 && isCol[i - 1]) continue;
    if (!hdrEls[i] || !ocAe2Visible(hdrEls[i])) continue;
    const hdrKey = vc.id + ":hdr:" + i;
    const wasHdrActive = activeKey === hdrKey;
    const hTop = paneRects[i][1];
    if (y < hTop - 4 || y > hTop + hdrH + (wasHdrActive ? hdrH * 0.85 : 2)) continue;
    const beforeViewId = visDescs[i]?.id;
    if (ocAe2SectionNoop(guide, vc, visDescs, beforeViewId)) return { type: "ae14-noop" };
    const shifts = [{ el: innerPanes[i], dy: hdrH, paneSec: false }];
    const ghostSize = { w: Math.round(cBase[2]), h: hdrH };
    const snap = { stripKind: "pane-section", stripEl: info.pv, clusterKey: hdrKey, clipBox: { left: cBase[0], top: cBase[1], width: cBase[2], height: cBase[3] }, items: [innerPanes[i]], vertical: true };
    const liveStrip = { kind: "pane-section", snap, same: false, shifts, ghostSize, ghostAxis: hTop, crossPos: cBase[0] };
    return { type: "ae-section", location, containerId: vc.id, beforeViewId, rect: [cBase[0], hTop, cBase[2], hdrH], liveStrip };
  }
  return void 0;
}
function ocSetItemShift(el, dx, dy, immediate) {
  if (!el) return;
  if (el.__ocSplitTimer) ocRestoreSplitElStyle(el);
  const key = Math.round(dx * 10) / 10 + "," + Math.round(dy * 10) / 10;
  if (el.__ocShiftCleanup) {
    clearTimeout(el.__ocShiftCleanup);
    el.__ocShiftCleanup = 0;
    el.__ocShiftUntil = 0;
  }
  if (immediate) {
    el.classList.remove("oc-ae-shift-item", "oc-ae-shift-direct", "oc-ae-shift-collapsed", "oc-ae-pane-sec-shift");
    if (!el.classList.contains("oc-ae-split-existing")) el.style.transform = "";
    el.style.opacity = "";
    el.__ocShiftKey = void 0;
    return;
  }
  el.classList.add("oc-ae-shift-item");
  if (el.__ocShiftKey === key) return;
  el.__ocShiftKey = key;
  if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) {
    el.style.transform = "translate3d(0px, 0px, 0px)";
    el.__ocShiftUntil = Date.now() + 230;
    el.__ocShiftCleanup = setTimeout(() => {
      el.__ocShiftCleanup = 0;
      el.__ocShiftUntil = 0;
      el.classList.remove("oc-ae-shift-item", "oc-ae-pane-sec-shift");
      if (el.__ocShiftKey === "0,0" && !el.classList.contains("oc-ae-split-existing")) {
        el.style.transform = "";
        el.__ocShiftKey = void 0;
      }
    }, 210);
  } else {
    el.style.transform = "translate3d(" + dx.toFixed(1) + "px, " + dy.toFixed(1) + "px, 0px)";
  }
}
function ocEnsureOverlayHost(guide, doc) {
  ocAeLiveDragStyle(doc);
  if (doc === guide.doc && guide.root) return guide.root;
  let aux = doc.getElementById("oc-ae-aux-live-root");
  if (!aux && doc.body) {
    aux = doc.createElement("div");
    aux.id = "oc-ae-aux-live-root";
    aux.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2500;";
    doc.body.appendChild(aux);
  }
  return aux;
}
function ocBuildStripGhostContent(guide, doc, snap, ghostSize) {
  const meta = ocDragVisualMeta(guide);
  if (snap.stripKind === "tab-strip") {
    if (meta.tabSourceEl && meta.tabSourceEl.ownerDocument === doc) {
      const clone = meta.tabSourceEl.cloneNode(true);
      clone.removeAttribute("id");
      clone.classList.remove("oc-ae-shift-item", "oc-ae-shift-direct", "oc-ae-shift-collapsed", "drop-target-left", "drop-target-right");
      clone.classList.add("active", "oc-ae-strip-ghost-tab-clone");
      clone.style.transform = "";
      clone.style.opacity = "";
      clone.style.width = ghostSize.w + "px";
      clone.style.height = ghostSize.h + "px";
      return clone;
    }
    const shell = doc.createElement("div");
    shell.className = "oc-ae-strip-ghost-tab-shell";
    shell.style.width = ghostSize.w + "px";
    shell.style.height = ghostSize.h + "px";
    shell.appendChild(ocAe14IconEl(doc, meta.icon));
    const nm = doc.createElement("span");
    nm.className = "oc-ae-strip-ghost-tab-title";
    nm.textContent = meta.title;
    shell.appendChild(nm);
    const cl = doc.createElement("span");
    cl.className = "codicon codicon-close oc-ae-strip-ghost-tab-close";
    shell.appendChild(cl);
    return shell;
  }
  if (snap.stripKind === "cell-strip") {
    const t = doc.createElement("div");
    t.className = "oc-dock-host-tab active";
    t.style.width = ghostSize.w + "px";
    t.style.height = ghostSize.h + "px";
    t.appendChild(ocAe14IconEl(doc, meta.icon));
    return t;
  }
  if (snap.stripKind === "pane-section") {
    const row = doc.createElement("div");
    row.className = "oc-ae-strip-ghost-pane-sec";
    row.style.width = ghostSize.w + "px";
    row.style.height = ghostSize.h + "px";
    const tw = doc.createElement("span");
    tw.className = "codicon codicon-chevron-right oc-ae-pane-twistie";
    row.appendChild(tw);
    row.appendChild(ocAe14IconEl(doc, meta.icon));
    const nm = doc.createElement("span");
    nm.className = "oc-ae-strip-ghost-pane-sec-title";
    nm.textContent = meta.title;
    row.appendChild(nm);
    return row;
  }
  const btn = doc.createElement("div");
  btn.className = "oc-ae-strip-ghost-btn " + (snap.vertical ? "oc-vert" : "oc-horiz") + (ghostSize.isText ? " oc-text" : "") + (ghostSize.isAct ? " oc-activity" : "");
  btn.style.width = ghostSize.w + "px";
  btn.style.height = ghostSize.h + "px";
  if (ghostSize.isText) {
    const tx = doc.createElement("span");
    tx.textContent = meta.title;
    btn.appendChild(tx);
  } else {
    btn.appendChild(ocAe14IconEl(doc, meta.icon));
  }
  return btn;
}
function ocClearSourceStripCollapse(guide, immediate) {
  const orig = guide.ocDragOrigin;
  if (!orig || !guide.ocSourceCollapsed) return;
  guide.ocSourceCollapsed = false;
  if (orig.itemEl) {
    orig.itemEl.classList.remove("oc-ae-shift-collapsed", "oc-ae-shift-direct");
    if (immediate) {
      orig.itemEl.style.opacity = "";
      orig.itemEl.style.transform = "";
      orig.itemEl.__ocShiftKey = void 0;
    } else {
      orig.itemEl.style.opacity = "";
      ocSetItemShift(orig.itemEl, 0, 0, false);
    }
  }
  for (let i = 0; i < orig.items.length; i++) {
    if (i === orig.fromIdx) continue;
    ocSetItemShift(orig.items[i], 0, 0, immediate);
  }
}
function ocClearStripPreview(guide, immediate) {
  const st = guide.ocActiveStrip;
  guide.ocActiveStrip = void 0;
  if (st) {
    const { snap, same, fromIdx, directEl, shiftedEls, clipBoxEl, ghostEl } = st;
    if (directEl) {
      directEl.classList.remove("oc-ae-shift-direct", "oc-ae-pane-sec-shift");
      ocSetItemShift(directEl, 0, 0, immediate);
    }
    if (shiftedEls) {
      for (const el of shiftedEls) {
        if (!el || el === directEl) continue;
        ocSetItemShift(el, 0, 0, immediate);
      }
    } else {
      for (let i = 0; i < snap.items.length; i++) {
        const el = snap.items[i];
        if (same && i === fromIdx) {
          el.classList.remove("oc-ae-shift-direct");
          ocSetItemShift(el, 0, 0, immediate);
        } else {
          ocSetItemShift(el, 0, 0, immediate);
        }
      }
    }
    if (ghostEl) {
      if (immediate) {
        ghostEl.remove();
        clipBoxEl?.classList.remove("visible");
      } else {
        ghostEl.classList.add("oc-leaving");
        ghostEl.__ocLeaveUntil = Date.now() + 210;
        const curTf = ghostEl.style.transform || "translate3d(0px,0px,0px)";
        ghostEl.style.transform = curTf + " scale(0.86)";
        setTimeout(() => {
          ghostEl.remove();
          if (clipBoxEl && !clipBoxEl.children.length) clipBoxEl.classList.remove("visible");
        }, 175);
      }
    } else if (clipBoxEl) {
      clipBoxEl.classList.remove("visible");
    }
  }
  ocClearSourceStripCollapse(guide, immediate);
}
function ocUpdateStripPreview(guide, liveStrip, pt) {
  if (!liveStrip) {
    if (guide.ocActiveStrip || guide.ocSourceCollapsed) ocClearStripPreview(guide, false);
    return;
  }
  if (liveStrip.kind === "pane-section") {
    const { snap, same, directEl, selfRect, grabDy, minY, maxY, shifts, ghostSize, ghostAxis, crossPos } = liveStrip;
    if (guide.ocActiveStrip && guide.ocActiveStrip.snap.clusterKey !== snap.clusterKey) {
      ocClearStripPreview(guide, false);
    }
    const nextEls = new Set(shifts.map((sh) => sh.el));
    if (directEl) nextEls.add(directEl);
    if (guide.ocActiveStrip?.shiftedEls) {
      for (const oldEl of guide.ocActiveStrip.shiftedEls) {
        if (oldEl && !nextEls.has(oldEl)) ocSetItemShift(oldEl, 0, 0, false);
      }
    }
    for (const sh of shifts) {
      if (!sh.el) continue;
      if (sh.paneSec && Math.abs(sh.dy) > 0.2) sh.el.classList.add("oc-ae-pane-sec-shift");
      ocSetItemShift(sh.el, 0, sh.dy, false);
    }
    if (same && directEl && selfRect) {
      ocClearSourceStripCollapse(guide, false);
      if (directEl.__ocShiftCleanup) {
        clearTimeout(directEl.__ocShiftCleanup);
        directEl.__ocShiftCleanup = 0;
      }
      directEl.classList.remove("oc-ae-shift-item", "oc-ae-shift-collapsed");
      directEl.classList.add("oc-ae-shift-direct", "oc-ae-pane-sec-shift");
      const rawY = (pt?.clientY ?? selfRect[1] + grabDy) - grabDy;
      const clamped = Math.max(minY, Math.min(maxY, rawY));
      const delta = clamped - selfRect[1];
      directEl.style.transform = "translate3d(0px, " + delta.toFixed(1) + "px, 0px)";
      directEl.__ocShiftKey = "0," + delta.toFixed(1);
      guide.ocActiveStrip = { snap, same: true, fromIdx: -1, directEl, shiftedEls: [...nextEls] };
      return;
    }
    const doc = snap.stripEl.ownerDocument ?? guide.doc;
    const hostRoot = ocEnsureOverlayHost(guide, doc);
    let clipBoxEl = guide.ocActiveStrip?.clipBoxEl;
    if (!clipBoxEl || clipBoxEl.ownerDocument !== doc) {
      clipBoxEl = doc.createElement("div");
      clipBoxEl.className = "oc-ae-strip-clip";
      hostRoot?.appendChild(clipBoxEl);
    }
    const cb = snap.clipBox, pad = 4;
    const clL = cb.left, clT = cb.top - pad, clW = cb.width, clH = cb.height + pad * 2;
    Object.assign(clipBoxEl.style, { left: clL + "px", top: clT + "px", width: clW + "px", height: clH + "px" });
    clipBoxEl.classList.add("visible");
    let ghostEl = guide.ocActiveStrip?.ghostEl;
    const ghostKey = "pane-section:" + guide.dragKind + ":" + (guide.dragId ?? "") + ":" + ghostSize.w + "x" + ghostSize.h;
    const gx0 = crossPos - clL, gy0 = ghostAxis - clT;
    if (!ghostEl || ghostEl.dataset.ocGhostKey !== ghostKey || ghostEl.classList.contains("oc-leaving")) {
      ghostEl?.remove();
      ghostEl = doc.createElement("div");
      ghostEl.className = "oc-ae-strip-ghost";
      ghostEl.dataset.ocGhostKey = ghostKey;
      ghostEl.appendChild(ocBuildStripGhostContent(guide, doc, snap, ghostSize));
      clipBoxEl.appendChild(ghostEl);
      ghostEl.style.opacity = "0";
      ghostEl.style.transform = "translate3d(" + gx0.toFixed(1) + "px, " + gy0.toFixed(1) + "px, 0px) scale(0.97)";
      void ghostEl.offsetWidth;
      ghostEl.style.transition = "transform .17s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
      ghostEl.style.opacity = "1";
      ghostEl.style.transform = "translate3d(" + gx0.toFixed(1) + "px, " + gy0.toFixed(1) + "px, 0px) scale(1)";
    } else {
      ghostEl.style.transition = "transform .16s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
      ghostEl.style.transform = "translate3d(" + gx0.toFixed(1) + "px, " + gy0.toFixed(1) + "px, 0px) scale(1)";
    }
    guide.ocActiveStrip = { snap, same: false, fromIdx: -1, shiftedEls: [...nextEls], clipBoxEl, ghostEl };
    return;
  }
  const { snap, same, fromIdx, slot, ghostSize, ghostAxis, crossPos } = liveStrip;
  if (guide.ocActiveStrip && guide.ocActiveStrip.snap.stripEl !== snap.stripEl) {
    ocClearStripPreview(guide, false);
  }
  const R = snap.rects;
  const N = R.length;
  const v = snap.vertical;
  const refRow = N > 0 ? R[Math.min(slot, N - 1)] : snap.stripBox;
  const sameRow = (r) => v ? Math.abs(r.left + r.width / 2 - (refRow.left + refRow.width / 2)) <= Math.max(refRow.width, 20) * 0.65 : Math.abs(r.top + r.height / 2 - (refRow.top + refRow.height / 2)) <= Math.max(refRow.height, 20) * 0.65;
  if (same) {
    ocClearSourceStripCollapse(guide, false);
    const selfR = R[fromIdx];
    const selfSz = (v ? selfR.height : selfR.width) + snap.gap;
    for (let i = 0; i < N; i++) {
      if (i === fromIdx) continue;
      let shift = 0;
      if (sameRow(R[i])) {
        if (slot < fromIdx && i >= slot && i < fromIdx) shift = selfSz;
        else if (slot > fromIdx && i > fromIdx && i <= slot) shift = -selfSz;
      }
      ocSetItemShift(snap.items[i], v ? 0 : shift, v ? shift : 0, false);
    }
    const dragEl = snap.items[fromIdx];
    if (dragEl) {
      if (dragEl.__ocShiftCleanup) {
        clearTimeout(dragEl.__ocShiftCleanup);
        dragEl.__ocShiftCleanup = 0;
      }
      dragEl.classList.remove("oc-ae-shift-item", "oc-ae-shift-collapsed");
      dragEl.classList.add("oc-ae-shift-direct");
      const orig = guide.ocDragOrigin;
      const grab = v ? orig?.stripEl === snap.stripEl ? orig.grabDy : selfR.height / 2 : orig?.stripEl === snap.stripEl ? orig.grabDx : selfR.width / 2;
      const rawPos = ((v ? pt?.clientY : pt?.clientX) ?? (v ? selfR.top : selfR.left) + grab) - grab;
      const minA = N > 0 ? (v ? R[0].top : R[0].left) - 4 : v ? snap.stripBox.top : snap.stripBox.left;
      const maxA = N > 0 ? (v ? R[N - 1].bottom - selfR.height : R[N - 1].right - selfR.width) + 4 : minA;
      const clamped = Math.max(minA, Math.min(maxA, rawPos));
      const delta = clamped - (v ? selfR.top : selfR.left);
      dragEl.style.transform = v ? "translate3d(0px, " + delta.toFixed(1) + "px, 0px)" : "translate3d(" + delta.toFixed(1) + "px, 0px, 0px)";
      dragEl.__ocShiftKey = v ? "0," + delta.toFixed(1) : delta.toFixed(1) + ",0";
    }
    guide.ocActiveStrip = { snap, same: true, fromIdx };
    return;
  }
  // 跨条带拖入：目标条带中的兄弟元素让位，同时在裁剪层中渲染真实的停靠项预览；源条带同步闭合空缺
  const shiftAmt = (v ? ghostSize.h : ghostSize.w) + snap.gap;
  for (let i = 0; i < N; i++) {
    const shift = i >= slot && sameRow(R[i]) ? shiftAmt : 0;
    ocSetItemShift(snap.items[i], v ? 0 : shift, v ? shift : 0, false);
  }
  const doc = snap.stripEl.ownerDocument ?? guide.doc;
  const hostRoot = ocEnsureOverlayHost(guide, doc);
  let clipBoxEl = guide.ocActiveStrip?.clipBoxEl;
  if (!clipBoxEl || clipBoxEl.ownerDocument !== doc) {
    clipBoxEl = doc.createElement("div");
    clipBoxEl.className = "oc-ae-strip-clip";
    hostRoot?.appendChild(clipBoxEl);
  }
  const cb = snap.clipBox;
  const pad = 6;
  const clL = cb.left - (v ? pad : 0), clT = cb.top - (v ? 0 : pad);
  const clW = Math.max(cb.width, ghostSize.w + 8) + (v ? pad * 2 : 0);
  const clH = Math.max(cb.height, ghostSize.h + 8) + (v ? 0 : pad * 2);
  Object.assign(clipBoxEl.style, { left: clL + "px", top: clT + "px", width: clW + "px", height: clH + "px" });
  clipBoxEl.classList.add("visible");
  let ghostEl = guide.ocActiveStrip?.ghostEl;
  const ghostKey = snap.stripKind + ":" + guide.dragKind + ":" + (guide.dragId ?? "") + ":" + ghostSize.w + "x" + ghostSize.h;
  if (!ghostEl || ghostEl.dataset.ocGhostKey !== ghostKey || ghostEl.classList.contains("oc-leaving")) {
    ghostEl?.remove();
    ghostEl = doc.createElement("div");
    ghostEl.className = "oc-ae-strip-ghost";
    ghostEl.dataset.ocGhostKey = ghostKey;
    ghostEl.appendChild(ocBuildStripGhostContent(guide, doc, snap, ghostSize));
    clipBoxEl.appendChild(ghostEl);
    const gx0 = (v ? crossPos : ghostAxis) - clL;
    const gy0 = (v ? ghostAxis : crossPos) - clT;
    ghostEl.style.opacity = "0";
    ghostEl.style.transform = "translate3d(" + gx0.toFixed(1) + "px, " + gy0.toFixed(1) + "px, 0px) scale(0.9)";
    void ghostEl.offsetWidth;
    ghostEl.style.transition = "transform .17s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
    ghostEl.style.opacity = "1";
    ghostEl.style.transform = "translate3d(" + gx0.toFixed(1) + "px, " + gy0.toFixed(1) + "px, 0px) scale(1)";
  } else {
    const gx = (v ? crossPos : ghostAxis) - clL;
    const gy = (v ? ghostAxis : crossPos) - clT;
    ghostEl.style.transition = "transform .16s cubic-bezier(.2,.8,.2,1), opacity .13s ease";
    ghostEl.style.transform = "translate3d(" + gx.toFixed(1) + "px, " + gy.toFixed(1) + "px, 0px) scale(1)";
  }
  guide.ocActiveStrip = { snap, same: false, fromIdx: -1, clipBoxEl, ghostEl };
  // 若拖源本身来自另一条带，让源条带平滑闭合空位
  const orig = guide.ocDragOrigin;
  if (orig && orig.stripEl !== snap.stripEl && orig.fromIdx >= 0 && orig.rects[orig.fromIdx]) {
    guide.ocSourceCollapsed = true;
    const oR = orig.rects;
    const oSelf = oR[orig.fromIdx];
    const oShift = -((orig.vertical ? oSelf.height : oSelf.width) + orig.gap);
    if (orig.itemEl) orig.itemEl.classList.add("oc-ae-shift-item", "oc-ae-shift-collapsed");
    for (let i = 0; i < orig.items.length; i++) {
      if (i === orig.fromIdx) continue;
      const onSameRow = orig.vertical ? Math.abs(oR[i].left - oSelf.left) <= Math.max(oSelf.width, 20) * 0.65 : Math.abs(oR[i].top - oSelf.top) <= Math.max(oSelf.height, 20) * 0.65;
      const d = i > orig.fromIdx && onSameRow ? oShift : 0;
      ocSetItemShift(orig.items[i], orig.vertical ? 0 : d, orig.vertical ? d : 0, false);
    }
  }
}
function ocSaveOrigSplitStyle(el, saveDims = true) {
  if (!el) return;
  if (el.__ocOrigStyle) {
    if (saveDims && !el.__ocOrigStyle.saveDims) {
      el.__ocOrigStyle.saveDims = true;
      el.__ocOrigStyle.width = el.style.getPropertyValue("width");
      el.__ocOrigStyle.widthPri = el.style.getPropertyPriority("width");
      el.__ocOrigStyle.height = el.style.getPropertyValue("height");
      el.__ocOrigStyle.heightPri = el.style.getPropertyPriority("height");
    }
    return;
  }
  const tempShifted = el.classList?.contains("oc-ae-shift-item") || el.classList?.contains("oc-ae-edge-row-shift") || el.__ocShiftKey !== void 0;
  el.__ocOrigStyle = {
    saveDims: !!saveDims,
    width: saveDims ? el.style.getPropertyValue("width") : "",
    widthPri: saveDims ? el.style.getPropertyPriority("width") : "",
    height: saveDims ? el.style.getPropertyValue("height") : "",
    heightPri: saveDims ? el.style.getPropertyPriority("height") : "",
    transform: tempShifted ? "" : el.style.getPropertyValue("transform"),
    transformPri: tempShifted ? "" : el.style.getPropertyPriority("transform")
  };
}
function ocRestoreSplitElStyle(el) {
  if (!el) return;
  if (el.__ocSplitTimer) {
    clearTimeout(el.__ocSplitTimer);
    el.__ocSplitTimer = 0;
  }
  if (el.__ocEdgeTimer) {
    clearTimeout(el.__ocEdgeTimer);
    el.__ocEdgeTimer = 0;
  }
  el.__ocAnimUntil = 0;
  el.classList.remove("oc-ae-split-existing", "oc-ae-edge-row-shift");
  const orig = el.__ocOrigStyle;
  const previewW = el.__ocPreviewW;
  const previewH = el.__ocPreviewH;
  el.__ocOrigStyle = void 0;
  el.__ocPreviewW = void 0;
  el.__ocPreviewH = void 0;
  if (orig) {
    if (orig.saveDims) {
      if (!previewW || el.style.getPropertyValue("width") === previewW) {
        if (orig.width) el.style.setProperty("width", orig.width, orig.widthPri);
        else el.style.removeProperty("width");
      }
      if (!previewH || el.style.getPropertyValue("height") === previewH) {
        if (orig.height) el.style.setProperty("height", orig.height, orig.heightPri);
        else el.style.removeProperty("height");
      }
    }
    if (orig.transform) el.style.setProperty("transform", orig.transform, orig.transformPri);
    else el.style.removeProperty("transform");
  } else {
    el.style.removeProperty("transform");
  }
}
function ocSchedulePostSplitRelayout(guide) {
  const win = guide?.doc?.defaultView ?? globalThis;
  win.requestAnimationFrame?.(() => {
    try { (guide?.layoutService ?? OC_PAGE_DOCK_GUIDE?.layoutService)?.layout?.(); } catch {}
  });
}
function ocClearSplitPreview(guide, immediate) {
  const st = guide.ocSplitState;
  guide.ocSplitState = void 0;
  if (!st) return;
  const { existingEl, baseRect, ghostEl, edgeRows } = st;
  if (edgeRows?.length) {
    for (const item of edgeRows) {
      const el = item.el;
      if (!el) continue;
      if (el.__ocEdgeTimer) {
        clearTimeout(el.__ocEdgeTimer);
        el.__ocEdgeTimer = 0;
      }
      if (immediate) {
        ocRestoreSplitElStyle(el);
      } else {
        el.style.transform = "translate3d(0px, 0px, 0px) scale(1, 1)";
        el.__ocAnimUntil = Date.now() + 240;
        el.__ocEdgeTimer = setTimeout(() => {
          ocRestoreSplitElStyle(el);
          ocSchedulePostSplitRelayout(guide);
        }, 215);
      }
    }
  }
  if (existingEl) {
    if (existingEl.__ocSplitTimer) {
      clearTimeout(existingEl.__ocSplitTimer);
      existingEl.__ocSplitTimer = 0;
    }
    if (immediate) {
      ocRestoreSplitElStyle(existingEl);
    } else {
      const wStr = baseRect[2] + "px";
      const hStr = baseRect[3] + "px";
      existingEl.style.width = wStr;
      existingEl.style.height = hStr;
      existingEl.__ocPreviewW = wStr;
      existingEl.__ocPreviewH = hStr;
      existingEl.style.transform = "translate3d(0px, 0px, 0px)";
      existingEl.__ocAnimUntil = Date.now() + 240;
      existingEl.__ocSplitTimer = setTimeout(() => {
        ocRestoreSplitElStyle(existingEl);
        ocSchedulePostSplitRelayout(guide);
      }, 215);
    }
  }
  if (ghostEl) {
    if (immediate) {
      ghostEl.remove();
    } else {
      ghostEl.classList.add("oc-leaving");
      ghostEl.__ocLeaveUntil = Date.now() + 210;
      setTimeout(() => ghostEl.remove(), 180);
    }
  }
}
function ocUpdateSplitPreview(guide, liveSplit) {
  if (!liveSplit) {
    if (guide.ocSplitState) ocClearSplitPreview(guide, false);
    return;
  }
  if (liveSplit.mode === "edge") {
    ocUpdateEdgeSplitPreview(guide, liveSplit);
    return;
  }
  const { kind: splitKind, existingEl, hostEl, baseRect, side, label } = liveSplit;
  if (!existingEl || !baseRect || baseRect[2] < 40 || baseRect[3] < 40) {
    if (guide.ocSplitState) ocClearSplitPreview(guide, false);
    return;
  }
  if (guide.ocSplitState && (guide.ocSplitState.mode === "edge" || guide.ocSplitState.existingEl !== existingEl)) {
    ocClearSplitPreview(guide, false);
  }
  const [L, T, W, H] = baseRect;
  const GAP = 6;
  const halfW = Math.max(36, Math.floor((W - GAP) / 2));
  const halfH = Math.max(32, Math.floor((H - GAP) / 2));
  const stepX = W - halfW;
  const stepY = H - halfH;
  let ex = 0, ey = 0, ew = W, eh = H;
  let gx = L, gy = T, gw = W, gh = H;
  if (side === "bottom") {
    eh = halfH;
    gy = T + stepY;
    gh = halfH;
  } else if (side === "top") {
    ey = stepY;
    eh = halfH;
    gh = halfH;
  } else if (side === "right") {
    ew = halfW;
    gx = L + stepX;
    gw = halfW;
  } else if (side === "left") {
    ex = stepX;
    ew = halfW;
    gw = halfW;
  }
  let state = guide.ocSplitState;
  const doc = existingEl.ownerDocument ?? guide.doc;
  if (!state) {
    if (existingEl.__ocShiftCleanup) {
      clearTimeout(existingEl.__ocShiftCleanup);
      existingEl.__ocShiftCleanup = 0;
      existingEl.__ocShiftUntil = 0;
    }
    existingEl.__ocShiftKey = void 0;
    existingEl.classList.remove("oc-ae-shift-item", "oc-ae-pane-sec-shift");
    ocSaveOrigSplitStyle(existingEl);
    if (existingEl.__ocSplitTimer) {
      clearTimeout(existingEl.__ocSplitTimer);
      existingEl.__ocSplitTimer = 0;
    }
    let titleRect = null;
    if (splitKind === "group") {
      const te = existingEl.querySelector(":scope > .title");
      if (te) {
        const tb = ocNaturalBox(te);
        titleRect = [tb.left, tb.top, tb.width, tb.height];
      }
    }
    existingEl.style.width = W + "px";
    existingEl.style.height = H + "px";
    existingEl.style.transform = "translate3d(0px, 0px, 0px)";
    void existingEl.offsetWidth;
    existingEl.classList.add("oc-ae-split-existing");
    const hostRoot = ocEnsureOverlayHost(guide, doc);
    const ghostEl = doc.createElement("div");
    ghostEl.className = "oc-ae-split-ghost" + (splitKind === "pane" ? " oc-pane-kind" : "");
    const meta = ocDragVisualMeta(guide);
    const head = doc.createElement("div");
    head.className = "oc-ae-split-ghost-head";
    if (splitKind === "pane") {
      head.appendChild(ocAe14IconEl(doc, meta.icon));
      const ht = doc.createElement("span");
      ht.textContent = meta.title;
      head.appendChild(ht);
    } else {
      const gt = doc.createElement("div");
      gt.className = "oc-ae-split-ghost-tab";
      gt.appendChild(ocAe14IconEl(doc, meta.icon));
      const ht = doc.createElement("span");
      ht.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
      ht.textContent = meta.title;
      gt.appendChild(ht);
      head.appendChild(gt);
    }
    const body = doc.createElement("div");
    body.className = "oc-ae-split-ghost-body";
    const badge = doc.createElement("div");
    badge.className = "oc-ae-split-ghost-badge";
    badge.appendChild(ocAe14IconEl(doc, meta.icon));
    const bt = doc.createElement("span");
    bt.textContent = meta.title;
    badge.appendChild(bt);
    const sub = doc.createElement("div");
    sub.className = "oc-ae-split-ghost-sub";
    sub.textContent = label || "";
    body.appendChild(badge);
    body.appendChild(sub);
    ghostEl.appendChild(head);
    ghostEl.appendChild(body);
    Object.assign(ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px" });
    hostRoot?.appendChild(ghostEl);
    void ghostEl.offsetWidth;
    ghostEl.classList.add("visible");
    state = { splitKind, existingEl, hostEl, baseRect, titleRect, side, ghostEl, subEl: sub };
    guide.ocSplitState = state;
  } else {
    state.side = side;
    if (state.subEl) state.subEl.textContent = label || "";
    Object.assign(state.ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px" });
  }
  const wStr = ew + "px";
  const hStr = eh + "px";
  existingEl.style.width = wStr;
  existingEl.style.height = hStr;
  existingEl.__ocPreviewW = wStr;
  existingEl.__ocPreviewH = hStr;
  existingEl.style.transform = "translate3d(" + ex + "px, " + ey + "px, 0px)";
}
function ocCollectWorkAreaRows(guide, a) {
  if (guide.ocEdgeRowSnap) return guide.ocEdgeRowSnap;
  const doc = guide.doc ?? globalThis.document;
  const wb = doc?.querySelector?.(".monaco-workbench");
  if (!wb) return [];
  let candidates = [];
  const rootSv = wb.querySelector(":scope > .monaco-grid-view > .monaco-grid-branch-node > .monaco-split-view2 > .monaco-scrollable-element > .split-view-container, :scope > .monaco-grid-view > .monaco-grid-branch-node > .monaco-split-view2 > .split-view-container");
  if (rootSv) {
    candidates = [...rootSv.children].filter((c) => c.classList?.contains("split-view-view") && ocAe2Visible(c));
  } else {
    candidates = [...wb.querySelectorAll(".part:not(.titlebar):not(.statusbar):not(.banner), .oc-ae9-edge")].filter(ocAe2Visible);
  }
  const out = [];
  for (const el of candidates) {
    const b = ocNaturalBox(el);
    if (b.width < 20 || b.height < 20) continue;
    if (b.bottom <= a.t + 4 || b.top >= a.b - 4) continue;
    out.push({ el, box: [b.left, b.top, b.width, b.height] });
  }
  guide.ocEdgeRowSnap = out;
  return out;
}
function ocBuildEdgeLiveSplit(guide, side, a, size, label, splitKind) {
  const W = Math.max(80, a.r - a.l), H = Math.max(60, a.b - a.t);
  const GAP = 6;
  let gx = a.l, gy = a.t, gw = W, gh = H;
  let rx = a.l, ry = a.t, rw = W, rh = H;
  if (side === "left") {
    gw = Math.min(Math.max(120, size || 280), Math.floor(W * 0.45));
    rx = a.l + gw + GAP;
    rw = Math.max(80, W - gw - GAP);
  } else if (side === "right") {
    gw = Math.min(Math.max(120, size || 280), Math.floor(W * 0.45));
    gx = a.r - gw;
    rw = Math.max(80, W - gw - GAP);
  } else if (side === "top") {
    gh = Math.min(Math.max(90, size || 240), Math.floor(H * 0.45));
    ry = a.t + gh + GAP;
    rh = Math.max(60, H - gh - GAP);
  } else if (side === "bottom") {
    gh = Math.min(Math.max(90, size || 240), Math.floor(H * 0.45));
    gy = a.b - gh;
    rh = Math.max(60, H - gh - GAP);
  }
  return { mode: "edge", kind: splitKind || "edge", side, workArea: a, ghostRect: [gx, gy, gw, gh], remRect: [rx, ry, rw, rh], label };
}
function ocUpdateEdgeSplitPreview(guide, liveSplit) {
  const { kind: splitKind, side, workArea: a, ghostRect, remRect, label } = liveSplit;
  const rows = ocCollectWorkAreaRows(guide, a);
  const W = Math.max(80, a.r - a.l), H = Math.max(60, a.b - a.t);
  const [gx, gy, gw, gh] = ghostRect;
  const [rx, ry, rw, rh] = remRect;
  if (guide.ocSplitState && guide.ocSplitState.mode !== "edge") {
    ocClearSplitPreview(guide, false);
  }
  let state = guide.ocSplitState;
  const doc = guide.doc ?? globalThis.document;
  if (!state) {
    const hostRoot = ocEnsureOverlayHost(guide, doc);
    const ghostEl = doc.createElement("div");
    ghostEl.className = "oc-ae-split-ghost " + (splitKind === "edge" ? "oc-edge-kind" : "");
    const meta = ocDragVisualMeta(guide);
    if (splitKind === "edge") {
      const tabsRow = doc.createElement("div");
      tabsRow.className = "oc-ae-split-ghost-edge-tabs";
      const tabBtn = doc.createElement("div");
      tabBtn.className = "oc-dock-host-tab active";
      tabBtn.appendChild(ocAe14IconEl(doc, meta.icon));
      tabsRow.appendChild(tabBtn);
      ghostEl.appendChild(tabsRow);
      const head = doc.createElement("div");
      head.className = "oc-ae-split-ghost-head";
      const ht = doc.createElement("span");
      ht.textContent = meta.title;
      head.appendChild(ht);
      ghostEl.appendChild(head);
    } else {
      const head = doc.createElement("div");
      head.className = "oc-ae-split-ghost-head";
      const gt = doc.createElement("div");
      gt.className = "oc-ae-split-ghost-tab";
      gt.appendChild(ocAe14IconEl(doc, meta.icon));
      const ht = doc.createElement("span");
      ht.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
      ht.textContent = meta.title;
      gt.appendChild(ht);
      head.appendChild(gt);
      ghostEl.appendChild(head);
    }
    const body = doc.createElement("div");
    body.className = "oc-ae-split-ghost-body";
    const badge = doc.createElement("div");
    badge.className = "oc-ae-split-ghost-badge";
    badge.appendChild(ocAe14IconEl(doc, meta.icon));
    const bt = doc.createElement("span");
    bt.textContent = meta.title;
    badge.appendChild(bt);
    const sub = doc.createElement("div");
    sub.className = "oc-ae-split-ghost-sub";
    sub.textContent = label || "";
    body.appendChild(badge);
    body.appendChild(sub);
    ghostEl.appendChild(body);
    Object.assign(ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px" });
    hostRoot?.appendChild(ghostEl);
    for (const item of rows) {
      ocSaveOrigSplitStyle(item.el, false);
      if (item.el.__ocEdgeTimer) {
        clearTimeout(item.el.__ocEdgeTimer);
        item.el.__ocEdgeTimer = 0;
      }
      item.el.style.transform = "translate3d(0px, 0px, 0px) scale(1, 1)";
    }
    void ghostEl.offsetWidth;
    ghostEl.classList.add("visible");
    state = { mode: "edge", splitKind, side, ghostEl, subEl: sub, edgeRows: rows };
    guide.ocSplitState = state;
  } else {
    state.side = side;
    if (state.subEl) state.subEl.textContent = label || "";
    Object.assign(state.ghostEl.style, { left: gx + "px", top: gy + "px", width: gw + "px", height: gh + "px" });
  }
  const sx = rw / W, sy = rh / H;
  for (const item of rows) {
    const [x0, y0] = item.box;
    const nx = rx + (x0 - a.l) * sx;
    const ny = ry + (y0 - a.t) * sy;
    item.el.classList.add("oc-ae-edge-row-shift");
    item.el.style.transform = "translate3d(" + (nx - x0).toFixed(1) + "px, " + (ny - y0).toFixed(1) + "px, 0px) scale(" + sx.toFixed(4) + ", " + sy.toFixed(4) + ")";
  }
}
function ocUpdateLiveDragVisuals(guide, target, pt) {
  try {
    const doc = guide?.doc;
    if (doc) {
      for (const el of doc.querySelectorAll(".drop-target-left, .drop-target-right")) {
        el.classList.remove("drop-target-left", "drop-target-right");
      }
    }
  } catch {
  }
  const liveStrip = target?.liveStrip;
  const liveSplit = target?.liveSplit;
  ocUpdateStripPreview(guide, liveStrip, pt);
  ocUpdateSplitPreview(guide, liveSplit);
  if (guide.compass) guide.compass.classList.toggle("oc-compass-quiet", Boolean(liveStrip || liveSplit));
}
function ocClearLiveDragVisuals(guide, immediate) {
  ocClearStripPreview(guide, immediate);
  ocClearSplitPreview(guide, immediate);
  guide.compass?.classList.remove("oc-compass-quiet");
}
try {
  if (OC_PAGE_DOCK_GUIDE) ocDockInstallCleanupWatch(OC_PAGE_DOCK_GUIDE);
} catch {
}

// AllDe view-appearance-20261210：「查看 › 外观」里开关标题栏按钮、开关各窗口；「查看 › 工作区」仿 AE 的工作区（布局预设）。
// 标题栏按钮显隐存在设置 allde.titleBar.buttons.<name>（false=隐藏），菜单项 when 读 config.* 上下文键，改完立刻生效。
var OC_TB_BUTTON_KEY = (name) => `allde.titleBar.buttons.${name}`;
var OC_TB_BUTTONS = [...OC_PAGE_TOGGLES.map((p) => ({ name: p.name, title: p.title })), { name: "tasks", title: "\u4EFB\u52A1\u9762\u677F" }];
// view-appearance-fix-20261212：设置必须注册。没注册时 config.* 为 undefined，notEquals(..., false) 会被规整成「已定义且为真」，
// 结果所有标题栏按钮都不显示；「全部显示」因为值不是 false 什么都不做，「全部隐藏」写未注册的设置会报错。
Registry.as("base.contributions.configuration").registerConfiguration({
  id: "allde.titleBar",
  title: "\u6807\u9898\u680F\u6309\u94AE",
  type: "object",
  properties: Object.fromEntries(OC_TB_BUTTONS.map((b) => [OC_TB_BUTTON_KEY(b.name), { type: "boolean", default: true, description: `\u5728\u6807\u9898\u680F\u663E\u793A\u300C${b.title}\u300D\u6309\u94AE` }]))
});
var OC_TB_BUTTONS_MENU = new MenuId("AllDeTitleBarButtonsMenu");
var OC_WINDOWS_MENU = new MenuId("AllDeWindowsMenu");
var OC_WS_MENU = new MenuId("AllDeWorkspacesMenu");
MenuRegistry.appendMenuItem(MenuId.MenubarAppearanceMenu, { submenu: OC_TB_BUTTONS_MENU, title: { value: "\u6807\u9898\u680F\u6309\u94AE", original: "Title Bar Buttons" }, group: "2z_allde", order: 0 });
MenuRegistry.appendMenuItem(MenuId.MenubarAppearanceMenu, { submenu: OC_WINDOWS_MENU, title: { value: "\u7A97\u53E3", original: "Windows" }, group: "2z_allde", order: 1 });
MenuRegistry.appendMenuItem(MenuId.MenubarViewMenu, { submenu: OC_WS_MENU, title: { value: "\u5DE5\u4F5C\u533A", original: "Workspaces" }, group: "2_appearance", order: 3 });
OC_TB_BUTTONS.forEach((b, i) => {
  registerAction2(class extends Action2 {
    constructor() {
      super({
        id: `allde.titleBar.toggleButton.${b.name}`,
        title: { value: b.title, original: b.title },
        category: { value: "\u6807\u9898\u680F\u6309\u94AE", original: "Title Bar Buttons" },
        f1: true,
        toggled: ContextKeyExpr.notEquals(`config.${OC_TB_BUTTON_KEY(b.name)}`, false),
        menu: [{ id: OC_TB_BUTTONS_MENU, group: "1_buttons", order: i }]
      });
    }
    async run(accessor) {
      const cs = accessor.get(IConfigurationService);
      await cs.updateValue(OC_TB_BUTTON_KEY(b.name), cs.getValue(OC_TB_BUTTON_KEY(b.name)) === false);
    }
  });
});
registerAction2(class extends Action2 {
  constructor() {
    super({ id: "allde.titleBar.showAllButtons", title: { value: "\u5168\u90E8\u663E\u793A", original: "Show All" }, f1: false, menu: [{ id: OC_TB_BUTTONS_MENU, group: "2_all", order: 0 }] });
  }
  async run(accessor) {
    const cs = accessor.get(IConfigurationService);
    for (const b of OC_TB_BUTTONS) if (cs.getValue(OC_TB_BUTTON_KEY(b.name)) !== true) await cs.updateValue(OC_TB_BUTTON_KEY(b.name), true);
  }
});
registerAction2(class extends Action2 {
  constructor() {
    super({ id: "allde.titleBar.hideAllButtons", title: { value: "\u5168\u90E8\u9690\u85CF", original: "Hide All" }, f1: false, menu: [{ id: OC_TB_BUTTONS_MENU, group: "2_all", order: 1 }] });
  }
  async run(accessor) {
    const cs = accessor.get(IConfigurationService);
    for (const b of OC_TB_BUTTONS) if (cs.getValue(OC_TB_BUTTON_KEY(b.name)) !== false) await cs.updateValue(OC_TB_BUTTON_KEY(b.name), false);
  }
});
// 「窗口」：聊天、终端、Bridge 和各页面窗口的开关（勾=已打开）
var OC_WINDOW_ITEMS = [
  { id: TOGGLE_CHAT_ACTION_ID, title: "\u804A\u5929", toggled: ContextKeyExpr.has(`view.${ChatViewId}.visible`), group: "1_core", order: 0 },
  { id: "workbench.action.terminal.toggleTerminal", title: "\u7EC8\u7AEF", toggled: ContextKeyExpr.has("terminalViewShowing"), group: "1_core", order: 1 },
  { id: "allde.bridgePage.toggle", title: "Bridge", toggled: ContextKeyExpr.has(`view.${OC_BRIDGE_PAGE_VIEW}.visible`), group: "1_core", order: 2 },
  { id: 'allde.companion.toggle', title: '辅助侧栏', toggled: ContextKeyExpr.has(`view.${companionViewId}.visible`), group: '1_core', order: 2.5 },
  { id: OC_TOGGLE_TASK_SHELF_COMMAND, title: "\u4EFB\u52A1\u9762\u677F", toggled: OC_TASK_SHELF_HIDDEN_CONTEXT.negate(), group: "1_core", order: 3 },
  ...OC_PAGE_TOGGLES.map((p, i) => ({ id: `allde.pageToggle.${p.name}`, title: p.title, toggled: ContextKeyExpr.equals(ocPageOpenContextKey(p.name), true), group: "2_pages", order: i }))
];
for (const w of OC_WINDOW_ITEMS) MenuRegistry.appendMenuItem(OC_WINDOWS_MENU, { command: { id: w.id, title: w.title, toggled: w.toggled }, group: w.group, order: w.order });

// ---- 工作区（仿 AE：窗口 › 工作区）----
// 一个工作区 = 一份布局：各栏显隐、面板位置、各栏尺寸、标题栏按钮显隐。存在应用级存储，所有项目共用。
var OC_WS_STORAGE = "allde.workspaces.v1";
// 内置工作区（按功能分）。windows 里没写的窗口不动；run 是切换后依次执行的命令（比如切到资源管理器）。
function ocWsPresets() {
  const T = "workbench.action.terminal.toggleTerminal", B = "allde.bridgePage.toggle";
  const win = (o, ...pages) => ({ [TOGGLE_CHAT_ACTION_ID]: !!o.chat, [T]: !!o.term, [B]: !!o.bridge, [OC_TOGGLE_TASK_SHELF_COMMAND]: !!o.tasks, ...Object.fromEntries(OC_PAGE_TOGGLES.map((p) => [`allde.pageToggle.${p.name}`, pages.includes(p.name)])) });
  const st = (sidebar, o, pages = [], run = []) => ({ parts: { sidebar, panel: !!o.term }, windows: win(o, ...pages), run, buttons: {} });
  return [
    { name: "\u7F16\u7801", state: st(true, { chat: true, term: true }, [], ["workbench.view.explorer"]) },
    { name: "AI \u5BF9\u8BDD", state: st(false, { chat: true, tasks: true }) },
    { name: "\u8C03\u8BD5", state: st(true, { term: true }, [], ["workbench.view.debug"]) },
    { name: "\u4EE3\u7801\u5BA1\u9605", state: st(true, { chat: true }, [], ["workbench.view.scm"]) },
    { name: "\u7EC8\u7AEF", state: st(false, { term: true }, [], ["workbench.action.terminal.focus"]) },
    { name: "Bridge \u8FDC\u7A0B", state: st(false, { bridge: true, tasks: true }) },
    { name: "\u591A\u667A\u80FD\u4F53\u534F\u4F5C", state: st(false, { chat: true, tasks: true }, ["collaboration"]) },
    { name: "\u81EA\u52A8\u5316", state: st(false, {}, ["automations", "workflows"]) },
    { name: "\u8D44\u6599\u4E0E\u89C4\u5219", state: st(false, { chat: true }, ["memory", "rules", "mcp"]) }
  ];
}
var OC_WS_PARTS = { sidebar: "workbench.parts.sidebar", panel: "workbench.parts.panel", auxiliarybar: "workbench.parts.auxiliarybar", statusbar: "workbench.parts.statusbar" };
var OC_WS_ACTIVE_CONTEXT = new RawContextKey("alldeActiveWorkspace", "");
class AllDeWorkspaces extends Disposable {
  static {
    this.ID = "workbench.contrib.alldeWorkspaces";
  }
  constructor(storageService, layoutService, configurationService, contextKeyService, quickInputService, notificationService, commandService) {
    super();
    this.storage = storageService;
    this.layout = layoutService;
    this.config = configurationService;
    this.quick = quickInputService;
    this.notify = notificationService;
    this.contextKeys = contextKeyService;
    this.commands = commandService;
    this.activeKey = OC_WS_ACTIVE_CONTEXT.bindTo(contextKeyService);
    this.itemDisposables = [];
    globalThis.__alldeWorkspaces = this;
    const data = this.read();
    let changed = false;
    if (!data.list.length) { data.list.push({ name: "\u9ED8\u8BA4", state: this.capture() }); data.active = "\u9ED8\u8BA4"; changed = true; }
    // 旧版内置的「专注」强制显示活动栏，活动栏放在顶部时左边会留一条关不掉的空白：删掉（用户改过的不动）
    const focusIdx = data.list.findIndex((x) => x.name === "\u4E13\u6CE8" && x.state?.parts?.activitybar === true && x.state?.parts?.sidebar === false && !x.state?.sizes);
    if (focusIdx >= 0) { data.list.splice(focusIdx, 1); if (data.active === "\u4E13\u6CE8") data.active = "\u9ED8\u8BA4"; changed = true; }
    if ((data.presets || 0) < 2) { for (const p of ocWsPresets()) if (!data.list.some((x) => x.name === p.name)) data.list.push(p); data.presets = 2; changed = true; }
    if (changed) this.write(data);
    setTimeout(() => this.fixActivityBar(), 1500);
    this.activeKey.set(data.active || "");
    this.renderItems(data);
    this._register({ dispose: () => { for (const d of this.itemDisposables) try { d.dispose(); } catch {} this.itemDisposables = []; } });
  }
  read() {
    try {
      const v = JSON.parse(this.storage.get(OC_WS_STORAGE, -1, "") || "{}");
      return { active: typeof v.active === "string" ? v.active : "", list: Array.isArray(v.list) ? v.list.filter((x) => x && typeof x.name === "string" && x.state) : [], presets: Number(v.presets) || 0 };
    } catch {
      return { active: "", list: [] };
    }
  }
  write(data) {
    this.storage.store(OC_WS_STORAGE, JSON.stringify(data), -1, 0);
    this.activeKey.set(data.active || "");
  }
  capture() {
    const parts = {}, sizes = {};
    for (const [k, id] of Object.entries(OC_WS_PARTS)) {
      try { parts[k] = !!this.layout.isVisible(id); } catch {}
    }
    for (const k of ["sidebar", "panel", "auxiliarybar"]) {
      try { if (parts[k]) { const s = this.layout.getSize(OC_WS_PARTS[k]); if (s && s.width > 0 && s.height > 0) sizes[k] = { width: Math.round(s.width), height: Math.round(s.height) }; } } catch {}
    }
    const buttons = {};
    for (const b of OC_TB_BUTTONS) buttons[b.name] = this.config.getValue(OC_TB_BUTTON_KEY(b.name)) !== false;
    let panelPosition;
    try { panelPosition = this.layout.getPanelPosition(); } catch {}
    // 浮动面板：哪些视图容器浮着、位置、大小（按当前窗口大小记，还原时夹回窗口内）
    const floats = [];
    try {
      for (const [cid, s] of OC_DOCK_STATE.floats) {
        const f = s?.frame;
        if (!f || s.disposed || !f.isConnected || f.style.display === "none") continue;
        floats.push({ cid, left: f.offsetLeft, top: f.offsetTop, width: f.offsetWidth, height: f.offsetHeight });
      }
    } catch {}
    const windows = {};
    for (const w of OC_WINDOW_ITEMS) { try { windows[w.id] = !!this.contextKeys.contextMatchesRules(w.toggled); } catch {} }
    return { parts, sizes, buttons, panelPosition, floats, windows };
  }
  async apply(state) {
    if (!state) return;
    await this.applyLayout(state);
    await this.applyWindows(state);
    this.fixActivityBar();
  }
  // 活动栏放在顶部/底部/隐藏时，活动栏分区本身不该显示（否则左边一条空白，菜单也关不掉）
  fixActivityBar() {
    try {
      const loc = this.config.getValue("workbench.activityBar.location");
      if (loc && loc !== "default" && this.layout.isVisible("workbench.parts.activitybar")) this.layout.setPartHidden(true, "workbench.parts.activitybar");
    } catch {}
  }
  async applyWindows(state) {
    const want = state?.windows;
    if (want && typeof want === "object") {
      for (const w of OC_WINDOW_ITEMS) {
        if (typeof want[w.id] !== "boolean") continue;
        let on = false;
        try { on = !!this.contextKeys.contextMatchesRules(w.toggled); } catch {}
        if (on !== want[w.id]) { try { await this.commands.executeCommand(w.id); } catch {} await timeout(60); }
      }
    }
    for (const c of Array.isArray(state?.run) ? state.run : []) { try { await this.commands.executeCommand(c); } catch {} }
  }
  async applyLayout(state) {
    if (!state) return;
    // 先把这个工作区里没有的浮窗停靠回去（旧工作区没存 floats 时不动浮窗）
    const wantFloats = Array.isArray(state.floats) ? state.floats : null;
    if (wantFloats) {
      const keep = new Set(wantFloats.map((f) => f.cid));
      for (const [cid, s] of [...OC_DOCK_STATE.floats]) {
        if (keep.has(cid) || s?.disposed) continue;
        try { if (s.dockBack) s.dockBack(); else s.frame?.querySelector?.(".codicon-pinned")?.click(); } catch {}
      }
      await timeout(280);
    }
    try { if (Number.isInteger(state.panelPosition) && this.layout.getPanelPosition() !== state.panelPosition) this.layout.setPanelPosition(state.panelPosition); } catch {}
    for (const [k, id] of Object.entries(OC_WS_PARTS)) {
      if (typeof state.parts?.[k] !== "boolean") continue;
      try { if (!!this.layout.isVisible(id) !== state.parts[k]) this.layout.setPartHidden(!state.parts[k], id); } catch {}
    }
    await timeout(0);
    for (const [k, s] of Object.entries(state.sizes || {})) {
      try { if (this.layout.isVisible(OC_WS_PARTS[k]) && s && s.width > 0 && s.height > 0) this.layout.setSize(OC_WS_PARTS[k], { width: s.width, height: s.height }); } catch {}
    }
    for (const b of OC_TB_BUTTONS) {
      if (typeof state.buttons?.[b.name] !== "boolean") continue;
      const cur = this.config.getValue(OC_TB_BUTTON_KEY(b.name)) !== false;
      if (cur !== state.buttons[b.name]) try { await this.config.updateValue(OC_TB_BUTTON_KEY(b.name), state.buttons[b.name]); } catch {}
    }
    if (wantFloats && wantFloats.length && OC_PAGE_DOCK_GUIDE) {
      for (const f of wantFloats) {
        try {
          if (!OC_DOCK_STATE.floats.has(f.cid) && !(await ocAeFloatContainer(OC_PAGE_DOCK_GUIDE, f.cid))) continue;
          const s = OC_DOCK_STATE.floats.get(f.cid);
          const fr = s?.frame;
          if (!fr) continue;
          fr.style.display = "";
          const win = fr.ownerDocument.defaultView;
          const place = () => {
            const W = win.innerWidth, H = win.innerHeight;
            const w = Math.max(80, Math.min(f.width, W - 16)), h = Math.max(80, Math.min(f.height, H - 16));
            Object.assign(fr.style, { width: w + "px", height: h + "px", left: Math.max(0, Math.min(f.left, W - w)) + "px", top: Math.max(0, Math.min(f.top, H - h)) + "px" });
          };
          place();
          setTimeout(place, 320);
        } catch {}
      }
      // 浮出时可能顺手收起了原来那一栏，按工作区再对一次各栏显隐
      await timeout(360);
      for (const [k, id] of Object.entries(OC_WS_PARTS)) {
        if (typeof state.parts?.[k] !== "boolean") continue;
        try { if (!!this.layout.isVisible(id) !== state.parts[k]) this.layout.setPartHidden(!state.parts[k], id); } catch {}
      }
    }
  }
  renderItems(data) {
    for (const d of this.itemDisposables) try { d.dispose(); } catch {}
    this.itemDisposables = [];
    const self = this;
    data.list.forEach((ws, i) => {
      const name = ws.name;
      this.itemDisposables.push(registerAction2(class extends Action2 {
        constructor() {
          super({
            id: `allde.workspace.switch.${i}.${encodeURIComponent(name)}`,
            title: { value: name, original: name },
            f1: false,
            toggled: ContextKeyExpr.equals("alldeActiveWorkspace", name),
            menu: [{ id: OC_WS_MENU, group: "1_list", order: i }]
          });
        }
        async run() { await self.switchTo(name); }
      }));
    });
  }
  async switchTo(name) {
    const data = this.read();
    const ws = data.list.find((x) => x.name === name);
    if (!ws) return;
    await this.apply(ws.state);
    data.active = name;
    this.write(data);
  }
  async saveAsNew() {
    const name = (await this.quick.input({ prompt: "\u65B0\u5DE5\u4F5C\u533A\u540D\u79F0\uFF08\u4FDD\u5B58\u5F53\u524D\u5E03\u5C40\uFF09", placeHolder: "\u4F8B\u5982\uFF1A\u5199\u4EE3\u7801 / \u5BF9\u8BDD / \u8C03\u8BD5", validateInput: async (v) => !v.trim() ? "\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A" : void 0 }))?.trim();
    if (!name) return;
    const data = this.read();
    const exist = data.list.find((x) => x.name === name);
    if (exist) exist.state = this.capture();
    else data.list.push({ name, state: this.capture() });
    data.active = name;
    this.write(data);
    this.renderItems(data);
  }
  saveActive() {
    const data = this.read();
    const ws = data.list.find((x) => x.name === data.active);
    if (!ws) return this.saveAsNew();
    ws.state = this.capture();
    this.write(data);
    this.notify.info(`\u5DF2\u628A\u5F53\u524D\u5E03\u5C40\u4FDD\u5B58\u5230\u5DE5\u4F5C\u533A\u300C${ws.name}\u300D`);
  }
  async resetActive() {
    const data = this.read();
    const ws = data.list.find((x) => x.name === data.active);
    if (ws) await this.apply(ws.state);
  }
  async manage() {
    const data = this.read();
    const pick = await this.quick.pick(data.list.map((ws, i) => ({ label: ws.name, description: ws.name === data.active ? "\u5F53\u524D" : "", index: i })), { placeHolder: "\u9009\u62E9\u8981\u7BA1\u7406\u7684\u5DE5\u4F5C\u533A" });
    if (!pick) return;
    const ws = data.list[pick.index];
    const ops = [
      { label: "$(arrow-right) \u5207\u6362\u5230\u6B64\u5DE5\u4F5C\u533A", op: "switch" },
      { label: "$(save) \u7528\u5F53\u524D\u5E03\u5C40\u8986\u76D6", op: "overwrite" },
      { label: "$(edit) \u91CD\u547D\u540D", op: "rename" },
      { label: "$(arrow-up) \u4E0A\u79FB", op: "up" },
      { label: "$(arrow-down) \u4E0B\u79FB", op: "down" },
      { label: "$(trash) \u5220\u9664", op: "delete" }
    ];
    const op = (await this.quick.pick(ops, { placeHolder: `\u5DE5\u4F5C\u533A\u300C${ws.name}\u300D` }))?.op;
    if (!op) return;
    if (op === "switch") return this.switchTo(ws.name);
    if (op === "overwrite") ws.state = this.capture();
    else if (op === "rename") {
      const n = (await this.quick.input({ value: ws.name, prompt: "\u65B0\u540D\u79F0", validateInput: async (v) => !v.trim() ? "\u540D\u79F0\u4E0D\u80FD\u4E3A\u7A7A" : data.list.some((x) => x !== ws && x.name === v.trim()) ? "\u5DF2\u6709\u540C\u540D\u5DE5\u4F5C\u533A" : void 0 }))?.trim();
      if (!n) return;
      if (data.active === ws.name) data.active = n;
      ws.name = n;
    } else if (op === "up" || op === "down") {
      const i = pick.index, j = op === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= data.list.length) return;
      [data.list[i], data.list[j]] = [data.list[j], data.list[i]];
    } else if (op === "delete") {
      data.list.splice(pick.index, 1);
      if (data.active === ws.name) data.active = "";
    }
    this.write(data);
    this.renderItems(data);
  }
}
AllDeWorkspaces = __decorateClass([
  __decorateParam(0, IStorageService),
  __decorateParam(1, IWorkbenchLayoutService),
  __decorateParam(2, IConfigurationService),
  __decorateParam(3, IContextKeyService),
  __decorateParam(4, OcWsIQuickInputService),
  __decorateParam(5, INotificationService),
  __decorateParam(6, ICommandService)
], AllDeWorkspaces);
registerWorkbenchContribution2(AllDeWorkspaces.ID, AllDeWorkspaces, WorkbenchPhase.AfterRestored);
for (const [id, title, group, order, fn] of [
  ["allde.workspace.saveAsNew", "\u53E6\u5B58\u4E3A\u65B0\u5DE5\u4F5C\u533A\u2026", "2_manage", 0, (w) => w.saveAsNew()],
  ["allde.workspace.saveActive", "\u5C06\u66F4\u6539\u4FDD\u5B58\u5230\u6B64\u5DE5\u4F5C\u533A", "2_manage", 1, (w) => w.saveActive()],
  ["allde.workspace.reset", "\u91CD\u7F6E\u4E3A\u5DF2\u4FDD\u5B58\u7684\u5E03\u5C40", "2_manage", 2, (w) => w.resetActive()],
  ["allde.workspace.manage", "\u7BA1\u7406\u5DE5\u4F5C\u533A\u2026", "2_manage", 3, (w) => w.manage()]
]) {
  registerAction2(class extends Action2 {
    constructor() {
      super({ id, title: { value: title, original: title }, category: { value: "\u5DE5\u4F5C\u533A", original: "Workspaces" }, f1: true, menu: [{ id: OC_WS_MENU, group, order }] });
    }
    async run() { const w = globalThis.__alldeWorkspaces; if (w) await fn(w); }
  });
}

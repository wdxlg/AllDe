// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionsActions.ts
import { localize, localize2 } from "./module-0001.mjs";
import { Action2, MenuId, MenuRegistry } from "./module-0092.mjs";
import { ContextKeyExpr } from "./module-0089.mjs";
import { ChatContextKeyExprs, ChatContextKeys } from "./module-0966.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ICommandService } from "./module-0087.mjs";
import { getChatSessionArchiveActionPresentation } from "./module-2468.mjs";
import { IAgentSessionsService } from "./module-1463.mjs";
import { IDialogService } from "./module-0267.mjs";
import { isAgentHostAgentSessionItem, isAgentSessionSection, isLocalAgentSessionItem, isMarshalledAgentSessionContext } from "./module-1462.mjs";
import { IStorageService } from "./module-0512.mjs";
import { IViewsService } from "./module-1246.mjs";
import { coalesce } from "./module-0007.mjs";
import { ChatViewId, IChatWidgetService } from "./module-0982.mjs";
import { IChatService } from "./module-0973.mjs";
import { ChatEditorInput, showClearEditingSessionConfirmation } from "./module-1112.mjs";
import { Codicon } from "./module-0085.mjs";
import { AGENT_SESSION_DELETE_ACTION_ID, AGENT_SESSION_RENAME_ACTION_ID, AgentSessionProviders } from "./module-0983.mjs";
import { IsSessionsWindowContext } from "./module-0950.mjs";
import { isAncestorOfActiveElement } from "./module-0075.mjs";
import { LocalChatSessionUri, getChatSessionType } from "./module-0962.mjs";
import { IChatSessionsService } from "./module-0961.mjs";
import { IQuickInputService } from "./module-0536.mjs";
import { CancellationToken } from "./module-0025.mjs";
import { toErrorMessage } from "./module-0094.mjs";
import { ACTIVE_GROUP, AUX_WINDOW_GROUP, IEditorService, SIDE_GROUP } from "./module-0935.mjs";
import { IWorkbenchLayoutService } from "./module-1119.mjs";
import { IViewDescriptorService } from "./module-1094.mjs";
import { IPaneCompositePartService } from "./module-1093.mjs";
import { ACTION_ID_NEW_CHAT } from "./module-1475.mjs";
import { URI } from "./module-0032.mjs";
import { getActiveAgentSessionsControl } from "./module-2734.mjs";


// src/vs/workbench/contrib/chat/browser/agentSessions/agentSessionsActions.ts
var AGENT_SESSIONS_CATEGORY = localize2(9100, "Chat Agent Sessions");

var ToggleShowAgentSessionsAction = class extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.toggleShowAgentSessions",
      title: localize2(9099, "Show Sessions"),
      toggled: ContextKeyExpr.equals(`config.${"chat.viewSessions.enabled" /* ChatViewSessionsEnabled */}`, true),
      menu: {
        id: MenuId.ChatWelcomeContext,
        group: "0_sessions",
        order: 2,
        when: ChatContextKeys.inChatEditor.negate()
      }
    });
  }
  async run(accessor) {
    const configurationService = accessor.get(IConfigurationService);
    const currentValue = configurationService.getValue("chat.viewSessions.enabled" /* ChatViewSessionsEnabled */);
    await configurationService.updateValue("chat.viewSessions.enabled" /* ChatViewSessionsEnabled */, !currentValue);
  }
};

var agentSessionsOrientationSubmenu = new MenuId("chatAgentSessionsOrientationSubmenu");

MenuRegistry.appendMenuItem(MenuId.ChatWelcomeContext, {
  submenu: agentSessionsOrientationSubmenu,
  title: localize2(9096, "Sessions Orientation"),
  group: "0_sessions",
  order: 1,
  when: ChatContextKeys.inChatEditor.negate()
});

var SetAgentSessionsOrientationStackedAction = class extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.setAgentSessionsOrientationStacked",
      title: localize2(9098, "Stacked"),
      toggled: ContextKeyExpr.equals(`config.${"chat.viewSessions.orientation" /* ChatViewSessionsOrientation */}`, "stacked"),
      precondition: ContextKeyExpr.equals(`config.${"chat.viewSessions.enabled" /* ChatViewSessionsEnabled */}`, true),
      menu: {
        id: agentSessionsOrientationSubmenu,
        group: "navigation",
        order: 2
      }
    });
  }
  async run(accessor) {
    const commandService = accessor.get(ICommandService);
    await commandService.executeCommand(HideAgentSessionsSidebar.ID);
  }
};

var SetAgentSessionsOrientationSideBySideAction = class extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.setAgentSessionsOrientationSideBySide",
      title: localize2(9097, "Side by Side"),
      toggled: ContextKeyExpr.notEquals(`config.${"chat.viewSessions.orientation" /* ChatViewSessionsOrientation */}`, "stacked"),
      precondition: ContextKeyExpr.equals(`config.${"chat.viewSessions.enabled" /* ChatViewSessionsEnabled */}`, true),
      menu: {
        id: agentSessionsOrientationSubmenu,
        group: "navigation",
        order: 1
      }
    });
  }
  async run(accessor) {
    const commandService = accessor.get(ICommandService);
    await commandService.executeCommand(ShowAgentSessionsSidebar.ID);
  }
};

var BaseArchiveAllAgentSessionsAction = class extends Action2 {
  constructor(wording) {
    const action = getChatSessionArchiveActionPresentation(wording).archiveAll;
    super({
      id: "workbench.action.chat.archiveAllAgentSessions",
      title: action.title,
      icon: action.icon,
      precondition: ChatContextKeys.enabled,
      category: AGENT_SESSIONS_CATEGORY,
      f1: true
    });
    this.wording = wording;
  }
  async run(accessor) {
    const agentSessionsService = accessor.get(IAgentSessionsService);
    const dialogService = accessor.get(IDialogService);
    const sessionsToArchive = agentSessionsService.model.sessions.filter((session) => !session.isArchived());
    if (sessionsToArchive.length === 0) {
      return;
    }
    const confirmed = await dialogService.confirm({
      message: this.wording === "done" /* MarkAsDone */ ? sessionsToArchive.length === 1 ? localize(9117, null) : localize(9116, null, sessionsToArchive.length) : sessionsToArchive.length === 1 ? localize(9085, null) : localize(9084, null, sessionsToArchive.length),
      detail: this.wording === "done" /* MarkAsDone */ ? localize(9118, null) : localize(9086, null),
      primaryButton: getChatSessionArchiveActionPresentation(this.wording).archiveAll.title.value
    });
    if (!confirmed.confirmed) {
      return;
    }
    for (const session of sessionsToArchive) {
      session.setArchived(true);
    }
  }
};

var ArchiveAllAgentSessionsAction = class extends BaseArchiveAllAgentSessionsAction {
  constructor() {
    super("archive" /* Archive */);
  }
};

var MarkAllAgentSessionsDoneAction = class extends BaseArchiveAllAgentSessionsAction {
  constructor() {
    super("done" /* MarkAsDone */);
  }
};

var MarkAllAgentSessionsReadAction = class extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.markAllAgentSessionsRead",
      title: localize2(9115, "Mark All as Read"),
      precondition: ChatContextKeys.enabled,
      category: AGENT_SESSIONS_CATEGORY,
      f1: true,
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "0_read",
        order: 2,
        when: ChatContextKeys.isArchivedAgentSession.negate()
        // no read state for archived sessions
      }
    });
  }
  async run(accessor) {
    const agentSessionsService = accessor.get(IAgentSessionsService);
    const sessionsToMarkRead = agentSessionsService.model.sessions.filter((session) => !session.isArchived() && !session.isRead());
    if (sessionsToMarkRead.length === 0) {
      return;
    }
    for (const session of sessionsToMarkRead) {
      session.setRead(true);
    }
  }
};

var ConfirmArchiveStorageKey = "chat.sessions.confirmArchive";

var BaseArchiveAgentSessionSectionAction = class extends Action2 {
  constructor(wording) {
    const action = getChatSessionArchiveActionPresentation(wording).archiveAll;
    super({
      id: "agentSessionSection.archive",
      title: action.title,
      icon: action.icon,
      menu: [{
        id: MenuId.AgentSessionSectionToolbar,
        group: "navigation",
        order: 1,
        when: ChatContextKeys.agentSessionSection.notEqualsTo("archived" /* Archived */)
      }, {
        id: MenuId.AgentSessionSectionContext,
        group: "1_edit",
        order: 2,
        when: ChatContextKeys.agentSessionSection.notEqualsTo("archived" /* Archived */)
      }]
    });
    this.wording = wording;
  }
  async run(accessor, context2) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    const dialogService = accessor.get(IDialogService);
    const storageService = accessor.get(IStorageService);
    const skipConfirmation = storageService.getBoolean(ConfirmArchiveStorageKey, 0 /* PROFILE */, false);
    if (!skipConfirmation) {
      const confirmed = await dialogService.confirm({
        message: this.wording === "done" /* MarkAsDone */ ? context2.sessions.length === 1 ? localize(9122, null, context2.label) : localize(9121, null, context2.sessions.length, context2.label) : context2.sessions.length === 1 ? localize(9088, null, context2.label) : localize(9087, null, context2.sessions.length, context2.label),
        detail: this.wording === "done" /* MarkAsDone */ ? localize(9123, null) : localize(9089, null),
        primaryButton: getChatSessionArchiveActionPresentation(this.wording).archiveAll.title.value,
        checkbox: {
          label: localize(9112, null)
        }
      });
      if (!confirmed.confirmed) {
        return;
      }
      if (confirmed.checkboxChecked) {
        storageService.store(ConfirmArchiveStorageKey, true, 0 /* PROFILE */, 0 /* USER */);
      }
    }
    const pause = getActiveAgentSessionsControl()?.pauseUpdates?.();
    try {
      for (const session of context2.sessions) {
        session.setArchived(true);
      }
    } finally {
      pause?.dispose();
    }
  }
};

var ArchiveAgentSessionSectionAction = class extends BaseArchiveAgentSessionSectionAction {
  constructor() {
    super("archive" /* Archive */);
  }
};

var MarkAgentSessionSectionDoneAction = class extends BaseArchiveAgentSessionSectionAction {
  constructor() {
    super("done" /* MarkAsDone */);
  }
};

var BaseUnarchiveAgentSessionSectionAction = class extends Action2 {
  constructor(wording) {
    const action = getChatSessionArchiveActionPresentation(wording).unarchiveAll;
    super({
      id: "agentSessionSection.unarchive",
      title: action.title,
      icon: action.icon,
      menu: [{
        id: MenuId.AgentSessionSectionToolbar,
        group: "navigation",
        order: 1,
        when: ChatContextKeys.agentSessionSection.isEqualTo("archived" /* Archived */)
      }, {
        id: MenuId.AgentSessionSectionContext,
        group: "1_edit",
        order: 2,
        when: ChatContextKeys.agentSessionSection.isEqualTo("archived" /* Archived */)
      }]
    });
    this.wording = wording;
  }
  async run(accessor, context2) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    const dialogService = accessor.get(IDialogService);
    const storageService = accessor.get(IStorageService);
    if (context2.sessions.length > 1) {
      const skipConfirmation = storageService.getBoolean(ConfirmArchiveStorageKey, 0 /* PROFILE */, false);
      if (!skipConfirmation) {
        const confirmed = await dialogService.confirm({
          message: this.wording === "done" /* MarkAsDone */ ? localize(9130, null, context2.sessions.length) : localize(9133, null, context2.sessions.length),
          primaryButton: getChatSessionArchiveActionPresentation(this.wording).unarchiveAll.title.value,
          checkbox: {
            label: localize(9112, null)
          }
        });
        if (!confirmed.confirmed) {
          return;
        }
        if (confirmed.checkboxChecked) {
          storageService.store(ConfirmArchiveStorageKey, true, 0 /* PROFILE */, 0 /* USER */);
        }
      }
    }
    const pause = getActiveAgentSessionsControl()?.pauseUpdates?.();
    try {
      for (const session of context2.sessions) {
        session.setArchived(false);
      }
    } finally {
      pause?.dispose();
    }
  }
};

var UnarchiveAgentSessionSectionAction = class extends BaseUnarchiveAgentSessionSectionAction {
  constructor() {
    super("archive" /* Archive */);
  }
};

var RestoreAgentSessionSectionAction = class extends BaseUnarchiveAgentSessionSectionAction {
  constructor() {
    super("done" /* MarkAsDone */);
  }
};

var MarkAgentSessionSectionReadAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.markRead",
      title: localize2(9120, "Mark All as Read"),
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "1_edit",
        order: 1,
        when: ChatContextKeys.agentSessionSection.notEqualsTo("archived" /* Archived */)
      }]
    });
  }
  async run(accessor, context2) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    const pause = getActiveAgentSessionsControl()?.pauseUpdates?.();
    try {
      for (const session of context2.sessions) {
        session.setRead(true);
      }
    } finally {
      pause?.dispose();
    }
  }
};

var CollapseAllAgentSessionSectionsAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.collapseAll",
      title: localize2(9101, "Collapse All"),
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "2_collapse",
        order: 1
      }]
    });
  }
  async run(accessor, _section, control) {
    (control ?? getActiveAgentSessionsControl())?.collapseAllSections();
  }
};

var BaseAgentSessionAction = class extends Action2 {
  async run(accessor, context2) {
    const agentSessionsService = accessor.get(IAgentSessionsService);
    const viewsService = accessor.get(IViewsService);
    let sessions = [];
    if (isMarshalledAgentSessionContext(context2)) {
      sessions = coalesce((context2.sessions ?? [context2.session]).map((session) => agentSessionsService.getSession(session.resource)));
    } else if (context2) {
      sessions = [context2];
    }
    if (sessions.length === 0) {
      const chatView = viewsService.getActiveViewWithId(ChatViewId);
      const focused = chatView?.getFocusedSessions().at(0);
      if (focused) {
        sessions = [focused];
      }
    }
    if (sessions.length > 0) {
      await this.runWithSessions(sessions, accessor);
    }
  }
};

var MarkAgentSessionUnreadAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.markUnread",
      title: localize2(9125, "Mark as Unread"),
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "0_read",
        order: 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.isReadAgentSession,
          ChatContextKeys.isArchivedAgentSession.negate()
          // no read state for archived sessions
        )
      }
    });
  }
  runWithSessions(sessions) {
    for (const session of sessions) {
      session.setRead(false);
    }
  }
};

var MarkAgentSessionReadAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.markRead",
      title: localize2(9119, "Mark as Read"),
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "0_read",
        order: 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.isReadAgentSession.negate(),
          ChatContextKeys.isArchivedAgentSession.negate()
          // no read state for archived sessions
        )
      }
    });
  }
  runWithSessions(sessions) {
    for (const session of sessions) {
      session.setRead(true);
    }
  }
};

var BaseArchiveAgentSessionAction = class extends BaseAgentSessionAction {
  constructor(wording) {
    const action = getChatSessionArchiveActionPresentation(wording).archive;
    super({
      id: "agentSession.archive",
      title: action.title,
      icon: action.icon,
      keybinding: {
        primary: 20 /* Delete */,
        mac: { primary: 2048 /* CtrlCmd */ | 1 /* Backspace */ },
        weight: 200 /* WorkbenchContrib */ + 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.agentSessionsViewerFocused,
          ChatContextKeys.isArchivedAgentSession.negate()
        )
      },
      menu: [{
        id: MenuId.AgentSessionItemToolbar,
        group: "navigation",
        order: 1,
        when: ChatContextKeys.isArchivedAgentSession.negate()
      }, {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 2,
        when: ChatContextKeys.isArchivedAgentSession.negate()
      }]
    });
    this.wording = wording;
  }
  async runWithSessions(sessions, accessor) {
    const chatService = accessor.get(IChatService);
    const dialogService = accessor.get(IDialogService);
    for (const session of sessions) {
      const chatModel = chatService.getSession(session.resource);
      if (chatModel && !await showClearEditingSessionConfirmation(chatModel, dialogService, {
        isArchiveAction: true,
        titleOverride: this.wording === "done" /* MarkAsDone */ ? localize(9124, null) : localize(9090, null),
        messageOverride: localize(9091, null)
      })) {
        return;
      }
      session.setArchived(true);
    }
  }
};

var ArchiveAgentSessionAction = class extends BaseArchiveAgentSessionAction {
  constructor() {
    super("archive" /* Archive */);
  }
};

var MarkAgentSessionDoneAction = class extends BaseArchiveAgentSessionAction {
  constructor() {
    super("done" /* MarkAsDone */);
  }
};

var BaseUnarchiveAgentSessionAction = class extends BaseAgentSessionAction {
  constructor(wording) {
    const action = getChatSessionArchiveActionPresentation(wording).unarchive;
    super({
      id: "agentSession.unarchive",
      title: action.title,
      icon: action.icon,
      keybinding: {
        primary: 1024 /* Shift */ | 20 /* Delete */,
        mac: {
          primary: 2048 /* CtrlCmd */ | 1024 /* Shift */ | 1 /* Backspace */
        },
        weight: 200 /* WorkbenchContrib */ + 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.agentSessionsViewerFocused,
          ChatContextKeys.isArchivedAgentSession
        )
      },
      menu: [{
        id: MenuId.AgentSessionItemToolbar,
        group: "navigation",
        order: 1,
        when: ChatContextKeys.isArchivedAgentSession
      }, {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 2,
        when: ChatContextKeys.isArchivedAgentSession
      }]
    });
  }
  runWithSessions(sessions) {
    for (const session of sessions) {
      session.setArchived(false);
    }
  }
};

var UnarchiveAgentSessionAction = class extends BaseUnarchiveAgentSessionAction {
  constructor() {
    super("archive" /* Archive */);
  }
};

var RestoreAgentSessionAction = class extends BaseUnarchiveAgentSessionAction {
  constructor() {
    super("done" /* MarkAsDone */);
  }
};

function getAgentSessionArchiveActionConstructors(wording) {
  return wording === "done" /* MarkAsDone */ ? [
    MarkAllAgentSessionsDoneAction,
    MarkAgentSessionSectionDoneAction,
    RestoreAgentSessionSectionAction,
    MarkAgentSessionDoneAction,
    RestoreAgentSessionAction
  ] : [
    ArchiveAllAgentSessionsAction,
    ArchiveAgentSessionSectionAction,
    UnarchiveAgentSessionSectionAction,
    ArchiveAgentSessionAction,
    UnarchiveAgentSessionAction
  ];
}

var PinAgentSessionAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.pin",
      title: localize2(9127, "Pin"),
      icon: Codicon.pin,
      menu: [{
        id: MenuId.AgentSessionItemToolbar,
        group: "navigation",
        order: 2,
        when: ContextKeyExpr.and(
          ChatContextKeys.isPinnedAgentSession.negate(),
          ChatContextKeys.isArchivedAgentSession.negate()
        )
      }, {
        id: MenuId.AgentSessionsContext,
        group: "0_pin",
        order: 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.isPinnedAgentSession.negate(),
          ChatContextKeys.isArchivedAgentSession.negate()
        )
      }]
    });
  }
  runWithSessions(sessions) {
    for (const session of sessions) {
      session.setPinned(true);
    }
  }
};

var UnpinAgentSessionAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.unpin",
      title: localize2(9134, "Unpin"),
      icon: Codicon.pinned,
      menu: [{
        id: MenuId.AgentSessionItemToolbar,
        group: "navigation",
        order: 2,
        when: ContextKeyExpr.and(
          ChatContextKeys.isPinnedAgentSession,
          ChatContextKeys.isArchivedAgentSession.negate()
        )
      }, {
        id: MenuId.AgentSessionsContext,
        group: "0_pin",
        order: 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.isPinnedAgentSession,
          ChatContextKeys.isArchivedAgentSession.negate()
        )
      }]
    });
  }
  runWithSessions(sessions) {
    for (const session of sessions) {
      session.setPinned(false);
    }
  }
};

var renameSupportedSessionTypes = ContextKeyExpr.or(
  ChatContextKeys.agentSessionType.isEqualTo(AgentSessionProviders.Local),
  ChatContextKeyExprs.isAgentHostSessionItem
);

var renameFocusedChatSessionKeybindingWhen = ContextKeyExpr.and(
  ChatContextKeys.inChatSession,
  ChatContextKeys.inQuickChat.negate(),
  IsSessionsWindowContext.negate(),
  ChatContextKeys.chatSessionSupportsRename
);

var RenameAgentSessionAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: AGENT_SESSION_RENAME_ACTION_ID,
      title: localize2(9129, "Rename..."),
      keybinding: [{
        primary: 60 /* F2 */,
        mac: {
          primary: 3 /* Enter */
        },
        weight: 200 /* WorkbenchContrib */ + 1,
        when: ContextKeyExpr.and(
          ChatContextKeys.agentSessionsViewerFocused,
          renameSupportedSessionTypes,
          ChatContextKeys.hasMultipleAgentSessionsSelected.negate()
        )
      }, {
        primary: 60 /* F2 */,
        weight: 200 /* WorkbenchContrib */ + 1,
        when: renameFocusedChatSessionKeybindingWhen
      }],
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 3,
        when: ContextKeyExpr.and(
          renameSupportedSessionTypes,
          ChatContextKeys.hasMultipleAgentSessionsSelected.negate()
        )
      }
    });
  }
  async run(accessor, context2) {
    const widget = accessor.get(IChatWidgetService).lastFocusedWidget;
    const viewModel = widget?.viewModel;
    if (!context2 && widget && viewModel && isAncestorOfActiveElement(widget.domNode)) {
      const sessionType = getChatSessionType(viewModel.sessionResource);
      const isLocalSession = sessionType === AgentSessionProviders.Local;
      if (!isLocalSession && !accessor.get(IChatSessionsService).sessionSupportsRename(viewModel.sessionResource)) {
        return;
      }
      await this.renameSession(viewModel.sessionResource, viewModel.model.title, !isLocalSession, accessor);
      return;
    }
    await super.run(accessor, context2);
  }
  async runWithSessions(sessions, accessor) {
    const session = sessions.at(0);
    if (!session) {
      return;
    }
    await this.renameSession(session.resource, session.label, isAgentHostAgentSessionItem(session), accessor);
  }
  async renameSession(sessionResource, currentTitle, isContributedSession, accessor) {
    const quickInputService = accessor.get(IQuickInputService);
    const renameTarget = isContributedSession ? { type: "contributed", service: accessor.get(IChatSessionsService) } : { type: "local", service: accessor.get(IChatService) };
    const title = await quickInputService.input({ prompt: localize(9126, null), value: currentTitle });
    if (title) {
      if (renameTarget.type === "contributed") {
        await renameTarget.service.renameChatSession(sessionResource, title, CancellationToken.None);
      } else {
        renameTarget.service.setChatSessionTitle(sessionResource, title);
      }
    }
  }
};

var DeleteAgentSessionAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: AGENT_SESSION_DELETE_ACTION_ID,
      title: localize2(9102, "Delete..."),
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 4,
        when: ContextKeyExpr.or(
          ChatContextKeys.agentSessionType.isEqualTo(AgentSessionProviders.Local),
          ChatContextKeyExprs.isAgentHostSessionItem
        )
      }
    });
  }
  async runWithSessions(sessions, accessor) {
    if (sessions.length === 0) {
      return;
    }
    const control = getActiveAgentSessionsControl();
    await deleteAgentSessionsWithConfirm(accessor, sessions, { control });
  }
};

var DeleteAllLocalSessionsAction = class extends Action2 {
  constructor() {
    super({
      id: "workbench.action.chat.clearHistory",
      title: localize2(9083, "Delete All Local Workspace Chat Sessions"),
      precondition: ChatContextKeys.enabled,
      category: AGENT_SESSIONS_CATEGORY,
      f1: true
    });
  }
  async run(accessor, ...args2) {
    const chatService = accessor.get(IChatService);
    const widgetService = accessor.get(IChatWidgetService);
    const dialogService = accessor.get(IDialogService);
    const agentSessionsService = accessor.get(IAgentSessionsService);
    const localSessionsCount = agentSessionsService.model.sessions.filter((session) => isLocalAgentSessionItem(session)).length;
    if (localSessionsCount === 0) {
      return;
    }
    const confirmed = await dialogService.confirm({
      message: localSessionsCount === 1 ? localize(9105, null) : localize(9104, null, localSessionsCount),
      detail: localize(9106, null),
      primaryButton: localize(9103, null)
    });
    if (!confirmed.confirmed) {
      return;
    }
    await Promise.all(widgetService.getAllWidgets().map((widget) => widget.clear()));
    await chatService.clearAllHistoryEntries();
  }
};

var BaseOpenAgentSessionAction = class extends BaseAgentSessionAction {
  async runWithSessions(sessions, accessor) {
    const chatWidgetService = accessor.get(IChatWidgetService);
    const targetGroup = this.getTargetGroup();
    for (const session of sessions) {
      const uri4 = session.resource;
      await chatWidgetService.openSession(uri4, targetGroup, {
        ...this.getOptions(),
        pinned: true
      });
    }
  }
};

var OpenAgentSessionInEditorGroupAction = class _OpenAgentSessionInEditorGroupAction extends BaseOpenAgentSessionAction {
  static {
    this.id = "workbench.action.chat.openSessionInEditorGroup";
  }
  constructor() {
    super({
      id: _OpenAgentSessionInEditorGroupAction.id,
      title: localize2(9093, "Open as Editor"),
      keybinding: {
        primary: 2048 /* CtrlCmd */ | 3 /* Enter */,
        mac: {
          primary: 256 /* WinCtrl */ | 3 /* Enter */
        },
        weight: 200 /* WorkbenchContrib */ + 1,
        when: ContextKeyExpr.and(ChatContextKeys.agentSessionsViewerFocused, IsSessionsWindowContext.negate())
      },
      menu: {
        id: MenuId.AgentSessionsContext,
        when: IsSessionsWindowContext.negate(),
        order: 1,
        group: "navigation"
      }
    });
  }
  getTargetGroup() {
    return ACTIVE_GROUP;
  }
  getOptions() {
    return {};
  }
};

var OpenAgentSessionInNewEditorGroupAction = class _OpenAgentSessionInNewEditorGroupAction extends BaseOpenAgentSessionAction {
  static {
    this.id = "workbench.action.chat.openSessionInNewEditorGroup";
  }
  constructor() {
    super({
      id: _OpenAgentSessionInNewEditorGroupAction.id,
      title: localize2(9094, "Open to the Side"),
      keybinding: {
        primary: 2048 /* CtrlCmd */ | 512 /* Alt */ | 3 /* Enter */,
        mac: {
          primary: 256 /* WinCtrl */ | 512 /* Alt */ | 3 /* Enter */
        },
        weight: 200 /* WorkbenchContrib */ + 1,
        when: ContextKeyExpr.and(ChatContextKeys.agentSessionsViewerFocused, IsSessionsWindowContext.negate())
      },
      menu: {
        id: MenuId.AgentSessionsContext,
        when: IsSessionsWindowContext.negate(),
        order: 2,
        group: "navigation"
      }
    });
  }
  getTargetGroup() {
    return SIDE_GROUP;
  }
  getOptions() {
    return {};
  }
};

var OpenAgentSessionInNewWindowAction = class _OpenAgentSessionInNewWindowAction extends BaseOpenAgentSessionAction {
  static {
    this.id = "workbench.action.chat.openSessionInNewWindow";
  }
  constructor() {
    super({
      id: _OpenAgentSessionInNewWindowAction.id,
      title: localize2(9095, "Open in New Window"),
      menu: {
        id: MenuId.AgentSessionsContext,
        order: 3,
        group: "navigation"
      }
    });
  }
  getTargetGroup() {
    return AUX_WINDOW_GROUP;
  }
  getOptions() {
    return {
      auxiliary: { compact: true, bounds: { width: 800, height: 640 } }
    };
  }
};

var RefreshAgentSessionsViewerAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionsViewer.refresh",
      title: localize2(9128, "Refresh Agent Sessions"),
      icon: Codicon.refresh
      // OpenCode: 对话面板标题行不再显示刷新按钮（命令保留，窗口获得焦点时列表仍自动刷新）
    });
  }
  run(accessor, agentSessionsControl) {
    const control = agentSessionsControl ?? accessor.get(IViewsService).getActiveViewWithId(ChatViewId)?.agentSessionsControl;
    if (control) {
      control.refresh();
    } else {
      accessor.get(ICommandService).executeCommand("sessionsViewPane.refresh");
    }
  }
};

var FindAgentSessionInViewerAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionsViewer.find",
      title: localize2(9113, "Find Agent Session"),
      icon: Codicon.search,
      menu: {
        id: MenuId.AgentSessionsToolbar,
        group: "navigation",
        order: 2
      }
    });
  }
  run(accessor, agentSessionsControl) {
    const control = agentSessionsControl ?? accessor.get(IViewsService).getActiveViewWithId(ChatViewId)?.agentSessionsControl;
    if (control) {
      return control.openFind();
    } else {
      return accessor.get(ICommandService).executeCommand("sessionsViewPane.find");
    }
  }
};

var UpdateChatViewWidthAction = class extends Action2 {
  async run(accessor) {
    const layoutService = accessor.get(IWorkbenchLayoutService);
    const viewDescriptorService = accessor.get(IViewDescriptorService);
    const configurationService = accessor.get(IConfigurationService);
    const viewsService = accessor.get(IViewsService);
    const paneCompositeService = accessor.get(IPaneCompositePartService);
    const chatLocation = viewDescriptorService.getViewLocationById(ChatViewId);
    if (typeof chatLocation !== "number") {
      return;
    }
    const panelPosition = layoutService.getPanelPosition();
    const canResizeView = chatLocation !== 1 /* Panel */ || (panelPosition === 0 /* LEFT */ || panelPosition === 1 /* RIGHT */);
    const chatViewSessionsEnabled = configurationService.getValue("chat.viewSessions.enabled" /* ChatViewSessionsEnabled */);
    if (!chatViewSessionsEnabled) {
      await configurationService.updateValue("chat.viewSessions.enabled" /* ChatViewSessionsEnabled */, true);
    }
    let chatView = viewsService.getActiveViewWithId(ChatViewId);
    if (!chatView) {
      chatView = await viewsService.openView(ChatViewId, false);
    }
    if (!chatView) {
      return;
    }
    const configuredOrientation = configurationService.getValue("chat.viewSessions.orientation" /* ChatViewSessionsOrientation */);
    let validatedConfiguredOrientation;
    if (configuredOrientation === "stacked" || configuredOrientation === "sideBySide") {
      validatedConfiguredOrientation = configuredOrientation;
    } else {
      validatedConfiguredOrientation = "sideBySide";
    }
    const newOrientation = this.getOrientation();
    const lastWidthForOrientation = chatView?.getLastDimensions(newOrientation)?.width;
    if ((!canResizeView || validatedConfiguredOrientation === "sideBySide") && newOrientation === 1 /* Stacked */) {
      chatView.updateConfiguredSessionsViewerOrientation("stacked");
    } else if ((!canResizeView || validatedConfiguredOrientation === "stacked") && newOrientation === 2 /* SideBySide */) {
      chatView.updateConfiguredSessionsViewerOrientation("sideBySide");
    }
    if (!canResizeView) {
      return;
    }
    const part = paneCompositeService.getPartId(chatLocation);
    let currentSize = layoutService.getSize(part);
    const chatViewDefaultWidth = 300;
    const sessionsViewDefaultWidth = chatViewDefaultWidth;
    const sideBySideMinWidth = chatViewDefaultWidth + sessionsViewDefaultWidth + 1;
    if (newOrientation === 2 /* SideBySide */ && currentSize.width >= sideBySideMinWidth || // already wide enough to show side by side
    newOrientation === 1 /* Stacked */ && chatLocation === 2 /* AuxiliaryBar */ && layoutService.isAuxiliaryBarMaximized()) {
      return;
    }
    if (chatLocation === 2 /* AuxiliaryBar */) {
      layoutService.setAuxiliaryBarMaximized(false);
      currentSize = layoutService.getSize(part);
    }
    let newWidth;
    if (newOrientation === 2 /* SideBySide */) {
      newWidth = Math.max(sideBySideMinWidth, lastWidthForOrientation || Math.round(layoutService.mainContainerDimension.width / 2));
    } else {
      newWidth = lastWidthForOrientation || Math.max(chatViewDefaultWidth, currentSize.width - sessionsViewDefaultWidth);
    }
    layoutService.setSize(part, { width: newWidth, height: currentSize.height });
    const actualSize = layoutService.getSize(part);
    if (chatLocation === 2 /* AuxiliaryBar */ && // only applicable for auxiliary bar
    newOrientation === 2 /* SideBySide */ && // only applicable when going to side by side
    actualSize.width < sideBySideMinWidth) {
      layoutService.setAuxiliaryBarMaximized(true);
    }
  }
};

var ShowAgentSessionsSidebar = class _ShowAgentSessionsSidebar extends UpdateChatViewWidthAction {
  static {
    this.ID = "agentSessions.showAgentSessionsSidebar";
  }
  static {
    this.TITLE = localize2(9131, "Show Agent Sessions Sidebar");
  }
  constructor() {
    super({
      id: _ShowAgentSessionsSidebar.ID,
      title: _ShowAgentSessionsSidebar.TITLE,
      precondition: ContextKeyExpr.and(
        ChatContextKeys.enabled,
        ChatContextKeys.agentSessionsViewerOrientation.isEqualTo(1 /* Stacked */)
      ),
      f1: true,
      category: AGENT_SESSIONS_CATEGORY
    });
  }
  getOrientation() {
    return 2 /* SideBySide */;
  }
};

var HideAgentSessionsSidebar = class _HideAgentSessionsSidebar extends UpdateChatViewWidthAction {
  static {
    this.ID = "agentSessions.hideAgentSessionsSidebar";
  }
  static {
    this.TITLE = localize2(9114, "Hide Agent Sessions Sidebar");
  }
  constructor() {
    super({
      id: _HideAgentSessionsSidebar.ID,
      title: _HideAgentSessionsSidebar.TITLE,
      precondition: ContextKeyExpr.and(
        ChatContextKeys.enabled,
        ChatContextKeys.agentSessionsViewerOrientation.isEqualTo(2 /* SideBySide */)
      ),
      f1: true,
      category: AGENT_SESSIONS_CATEGORY
    });
  }
  getOrientation() {
    return 1 /* Stacked */;
  }
};

var ToggleAgentSessionsSidebar = class _ToggleAgentSessionsSidebar extends Action2 {
  static {
    this.ID = "agentSessions.toggleAgentSessionsSidebar";
  }
  static {
    this.TITLE = localize2(9132, "Toggle Agent Sessions Sidebar");
  }
  constructor() {
    super({
      id: _ToggleAgentSessionsSidebar.ID,
      title: _ToggleAgentSessionsSidebar.TITLE,
      precondition: ChatContextKeys.enabled,
      f1: true,
      category: AGENT_SESSIONS_CATEGORY
    });
  }
  async run(accessor) {
    const commandService = accessor.get(ICommandService);
    const viewsService = accessor.get(IViewsService);
    const chatView = viewsService.getActiveViewWithId(ChatViewId);
    const currentOrientation = chatView?.getSessionsViewerOrientation();
    if (currentOrientation === 2 /* SideBySide */) {
      await commandService.executeCommand(HideAgentSessionsSidebar.ID);
    } else {
      await commandService.executeCommand(ShowAgentSessionsSidebar.ID);
    }
  }
};

var FocusAgentSessionsAction = class _FocusAgentSessionsAction extends Action2 {
  static {
    this.id = "workbench.action.chat.focusAgentSessionsViewer";
  }
  constructor() {
    super({
      id: _FocusAgentSessionsAction.id,
      title: localize2(9092, "Focus Agent Sessions"),
      precondition: ContextKeyExpr.and(
        ChatContextKeys.enabled,
        ContextKeyExpr.equals(`config.${"chat.viewSessions.enabled" /* ChatViewSessionsEnabled */}`, true)
      ),
      category: AGENT_SESSIONS_CATEGORY,
      f1: true
    });
  }
  async run(accessor) {
    const viewsService = accessor.get(IViewsService);
    const configurationService = accessor.get(IConfigurationService);
    const commandService = accessor.get(ICommandService);
    const chatView = await viewsService.openView(ChatViewId, true);
    const focused = chatView?.focusSessions();
    if (focused) {
      return;
    }
    const configuredSessionsViewerOrientation = configurationService.getValue("chat.viewSessions.orientation" /* ChatViewSessionsOrientation */);
    if (configuredSessionsViewerOrientation === "stacked") {
      await commandService.executeCommand(ACTION_ID_NEW_CHAT);
    } else {
      await commandService.executeCommand(ShowAgentSessionsSidebar.ID);
    }
    chatView?.focusSessions();
  }
};
async function deleteAgentSessionsWithConfirm(accessor, rawSessions, options = {}) {
  const agentSessionsService = accessor.get(IAgentSessionsService);
  const seenKeys = /* @__PURE__ */ new Set();
  const sessions = [];
  for (const item of rawSessions ?? []) {
    if (!item?.resource) continue;
    const key = item.resource.toString();
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    sessions.push(agentSessionsService.getSession(item.resource) ?? item);
  }
  if (sessions.length === 0) {
    return false;
  }
  const chatService = accessor.get(IChatService);
  const chatSessionsService = accessor.get(IChatSessionsService);
  const dialogService = accessor.get(IDialogService);
  const widgetService = accessor.get(IChatWidgetService);
  const commandService = accessor.get(ICommandService);
  const confirmMessage = options.sectionLabel
    ? `\u786e\u5b9a\u8981\u5220\u9664\u300c${options.sectionLabel}\u300d\u5206\u7c7b\u4e0b\u7684\u5168\u90e8 ${sessions.length} \u4e2a\u5bf9\u8bdd\u5417\uff1f`
    : (sessions.length === 1 ? localize(9107, null) : localize(9111, null, sessions.length));
  const confirmed = await dialogService.confirm({
    message: confirmMessage,
    detail: localize(9109, null),
    primaryButton: localize(9108, null)
  });
  if (!confirmed.confirmed) {
    return false;
  }
  const control = options.control ?? getActiveAgentSessionsControl();
  const pause = control?.pauseUpdates?.();
  const deletedSessionIds = [];
  const deletedResources = [];
  try {
    try {
      const editorService = accessor.get(IEditorService);
      const editorsToClose = [];
      for (const group of editorService.groups ?? []) {
        for (const editor of group.editors ?? []) {
          const res = editor instanceof ChatEditorInput ? editor.sessionResource : void 0;
          if (res && seenKeys.has(res.toString())) {
            editorsToClose.push({ groupId: group.id, editor });
          }
        }
      }
      if (editorsToClose.length > 0) {
        await editorService.closeEditors(editorsToClose, { preserveFocus: true });
      }
    } catch {}
    for (const session of sessions) {
      deletedResources.push(session.resource);
      if (isLocalAgentSessionItem(session)) {
        try {
          await chatService.cancelCurrentRequestForSession?.(session.resource);
        } catch {}
        await widgetService.getWidgetBySessionResource(session.resource)?.clear();
        await chatService.removeHistoryEntry(session.resource);
        const sessionId = LocalChatSessionUri.parseLocalSessionId(session.resource);
        if (sessionId) {
          deletedSessionIds.push(sessionId);
        }
      } else {
        try {
          await chatSessionsService.deleteChatSessionItem(session.resource, CancellationToken.None);
          await widgetService.getWidgetBySessionResource(session.resource)?.clear();
        } catch (err) {
          if (isAgentHostAgentSessionItem(session)) {
            dialogService.error(localize(9110, null, toErrorMessage(err)));
          }
        }
      }
    }
    try {
      globalThis.__ocCleanupDeletedSessions?.(accessor, deletedResources);
    } catch {}
  } finally {
    pause?.dispose();
  }
  if (deletedSessionIds.length > 0) {
    commandService.executeCommand("github.copilot.sessionSync.deleteSessionFromCloud", deletedSessionIds).catch(() => {});
  }
  try {
    await agentSessionsService.model.resolve(void 0);
  } catch {}
  return true;
}
var NewChatInSectionWorkspaceAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.newChatInWorkspace",
      title: localize2("oc.agentSessionSection.newChatInWorkspace", "\u5728\u6b64\u5de5\u4f5c\u533a\u65b0\u5efa\u5bf9\u8bdd"),
      icon: Codicon.add,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "0_workspace",
        order: 1,
        when: ContextKeyExpr.equals("agentSessionSectionHasWsBinding", true)
      }]
    });
  }
  async run(accessor, context2) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    if (typeof globalThis.__ocStartNewChatInWorkspace === "function") {
      const wsEntry = context2.ocWsKey === "~home" ? { kind: "home", path: "", name: "\u7528\u6237\u76ee\u5f55" } : context2.ocWsEntry;
      await globalThis.__ocStartNewChatInWorkspace(accessor, wsEntry);
    } else {
      await accessor.get(ICommandService).executeCommand(ACTION_ID_NEW_CHAT);
    }
  }
};

var RevealSectionWorkspaceFolderAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.revealWorkspaceFolder",
      title: localize2("oc.agentSessionSection.revealWorkspaceFolder", "\u5728\u8d44\u6e90\u7ba1\u7406\u5668\u4e2d\u663e\u793a\u5de5\u4f5c\u533a"),
      icon: Codicon.folderOpened,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "0_workspace",
        order: 2,
        when: ContextKeyExpr.equals("agentSessionSectionIsWsFolder", true)
      }]
    });
  }
  async run(accessor, context2) {
    const folderPath = context2?.ocWsEntry?.path;
    if (!folderPath) return;
    await accessor.get(ICommandService).executeCommand("revealFileInOS", URI.file(folderPath));
  }
};

var OpenSectionWorkspaceInNewWindowAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.openWorkspaceInNewWindow",
      title: localize2("oc.agentSessionSection.openWorkspaceInNewWindow", "\u5728\u65b0\u7a97\u53e3\u4e2d\u6253\u5f00\u6b64\u5de5\u4f5c\u533a"),
      icon: Codicon.emptyWindow,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "0_workspace",
        order: 3,
        when: ContextKeyExpr.equals("agentSessionSectionIsWsFolder", true)
      }]
    });
  }
  async run(accessor, context2) {
    const folderPath = context2?.ocWsEntry?.path;
    if (!folderPath) return;
    await accessor.get(ICommandService).executeCommand("vscode.openFolder", URI.file(folderPath), { forceNewWindow: true });
  }
};

var ChangeAgentSessionSectionWorkspaceAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.changeWorkspace",
      title: localize2("oc.agentSessionSection.changeWorkspace", "\u66f4\u6539\u6b64\u5206\u7c7b\u5168\u90e8\u5bf9\u8bdd\u7684\u5de5\u4f5c\u533a\u2026"),
      icon: Codicon.folder,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "0_workspace",
        order: 4,
        when: ContextKeyExpr.equals("agentSessionSectionSupportsWorkspace", true)
      }]
    });
  }
  async run(accessor, context2) {
    if (!context2 || !isAgentSessionSection(context2) || !context2.sessions?.length) {
      return;
    }
    await globalThis.__ocPickMultipleSessionsWorkspace?.(
      accessor,
      context2.sessions.map((s) => s.resource),
      `\u300c${context2.label}\u300d\u5206\u7c7b`
    );
  }
};

var MarkAgentSessionSectionUnreadAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.markUnread",
      title: localize2("oc.agentSessionSection.markUnread", "\u5168\u90e8\u6807\u4e3a\u672a\u8bfb"),
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "1_edit",
        order: 1.5,
        when: ChatContextKeys.agentSessionSection.notEqualsTo("archived" /* Archived */)
      }]
    });
  }
  async run(_accessor, context2, control) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    const pause = (control ?? getActiveAgentSessionsControl())?.pauseUpdates?.();
    try {
      for (const session of context2.sessions) {
        session.setRead(false);
      }
    } finally {
      pause?.dispose();
    }
  }
};

var UnpinAgentSessionSectionAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.unpinAll",
      title: localize2("oc.agentSessionSection.unpinAll", "\u53d6\u6d88\u6b64\u5206\u7c7b\u5168\u90e8\u7f6e\u9876"),
      icon: Codicon.pinned,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "1_edit",
        order: 1.8,
        when: ContextKeyExpr.equals("agentSessionSectionHasPinned", true)
      }]
    });
  }
  async run(_accessor, context2, control) {
    if (!context2 || !isAgentSessionSection(context2)) {
      return;
    }
    const pause = (control ?? getActiveAgentSessionsControl())?.pauseUpdates?.();
    try {
      for (const session of context2.sessions) {
        if (session.isPinned()) {
          session.setPinned(false);
        }
      }
    } finally {
      pause?.dispose();
    }
  }
};

var ToggleAgentSessionSectionCollapseAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.toggleCollapse",
      title: localize2("oc.agentSessionSection.toggleCollapse", "\u5c55\u5f00 / \u6298\u53e0\u6b64\u5206\u7c7b"),
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "2_collapse",
        order: 0.5
      }]
    });
  }
  async run(_accessor, section, control) {
    if (!section || !isAgentSessionSection(section)) {
      return;
    }
    (control ?? getActiveAgentSessionsControl())?.toggleSectionCollapse?.(section);
  }
};

var ExpandAllAgentSessionSectionsAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.expandAll",
      title: localize2("oc.agentSessionSection.expandAll", "\u5168\u90e8\u5c55\u5f00"),
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "2_collapse",
        order: 0.8
      }]
    });
  }
  async run(_accessor, _section, control) {
    (control ?? getActiveAgentSessionsControl())?.expandAllSections?.();
  }
};

var DeleteAgentSessionSectionAction = class extends Action2 {
  constructor() {
    super({
      id: "agentSessionSection.deleteAll",
      title: localize2("oc.agentSessionSection.deleteAll", "\u5220\u9664\u6b64\u5206\u7c7b\u5168\u90e8\u5bf9\u8bdd\u2026"),
      icon: Codicon.trash,
      menu: [{
        id: MenuId.AgentSessionSectionContext,
        group: "3_danger",
        order: 1
      }]
    });
  }
  async run(accessor, context2, control) {
    if (!context2 || !isAgentSessionSection(context2) || !context2.sessions?.length) {
      return;
    }
    const targetControl = control ?? getActiveAgentSessionsControl();
    await deleteAgentSessionsWithConfirm(accessor, context2.sessions, {
      sectionLabel: context2.label,
      control: targetControl
    });
  }
};

var ChangeAgentSessionsWorkspaceAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.changeWorkspace",
      title: localize2("oc.agentSession.changeWorkspace", "\u66f4\u6539\u6240\u5c5e\u5de5\u4f5c\u533a\u2026"),
      icon: Codicon.folder,
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 2.5,
        when: ContextKeyExpr.equals("agentSessionSectionSupportsWorkspace", true)
      }
    });
  }
  async runWithSessions(sessions, accessor) {
    if (!sessions.length) return;
    await globalThis.__ocPickMultipleSessionsWorkspace?.(accessor, sessions.map((s) => s.resource));
  }
};

var OC_ARENA_MODEL_PRESETS = [
  ["Claude Opus 5.5", "claude-opus-5.5", "Anthropic"],
  ["Claude Fable 5.2", "claude-fable-5.2", "Anthropic"],
  ["Claude Fable 5.1", "claude-fable-5.1", "Anthropic"],
  ["Claude Fable 5", "claude-fable-5", "Anthropic"],
  ["Claude Sonnet 5.5", "claude-sonnet-5.5", "Anthropic"],
  ["Claude Haiku 5.5", "claude-haiku-5.5", "Anthropic"],
  ["Claude Opus 5", "claude-opus-5", "Anthropic"],
  ["Claude Sonnet 5", "claude-sonnet-5", "Anthropic"],
  ["Claude Opus 4.8", "claude-opus-4.8", "Anthropic"],
  ["Claude Opus 4.7", "claude-opus-4.7", "Anthropic"],
  ["Claude Opus 4.6", "claude-opus-4.6", "Anthropic"],
  ["Claude Sonnet 4.6", "claude-sonnet-4.6", "Anthropic"],
  ["Claude Haiku 4.5", "claude-haiku-4.5", "Anthropic"],
  ["Gemini 4 Carbon", "gemini-4-carbon", "Google"],
  ["Gemini 4 Argon", "gemini-4-argon", "Google"],
  ["Gemini 4 Neon", "gemini-4-neon", "Google"],
  ["Gemini 4 Hydrogen", "gemini-4-hydrogen", "Google"],
  ["Gemini 3.8 Flash", "gemini-3.8-flash", "Google"],
  ["Gemini 3.7 Flash", "gemini-3.7-flash", "Google"],
  ["Gemini 3.6 Flash", "gemini-3.6-flash", "Google"],
  ["Gemini 3.1 Pro Preview", "gemini-3.1-pro-preview", "Google"],
  ["GPT-6.2 Astra", "gpt-6.2-astra", "OpenAI"],
  ["GPT-6.2 Sol", "gpt-6.2-sol", "OpenAI"],
  ["GPT-6 Astra", "gpt-6-astra", "OpenAI"],
  ["GPT-6.1 Sol", "gpt-6.1-sol", "OpenAI"],
  ["GPT-6.1 Terra", "gpt-6.1-terra", "OpenAI"],
  ["GPT-6 Sol", "gpt-6-sol", "OpenAI"],
  ["GPT-6 Luna", "gpt-6-luna", "OpenAI"],
  ["GPT-5.6 Sol", "gpt-5.6-sol", "OpenAI"],
  ["GPT-5.6 Terra", "gpt-5.6-terra", "OpenAI"],
  ["GPT-5.6 Luna", "gpt-5.6-luna", "OpenAI"],
  ["GPT-5.5", "gpt-5.5", "OpenAI"],
  ["GPT-5.4", "gpt-5.4", "OpenAI"],
  ["Grok 4.7", "grok-4.7", "xAI"],
  ["Grok 4.6", "grok-4.6", "xAI"],
  ["Grok 4.5", "grok-4.5", "xAI"],
  ["DeepSeek V4.1 Flash", "deepseek-v4.1-flash", "DeepSeek"],
  ["DeepSeek V4 Pro", "deepseek-v4-pro", "DeepSeek"],
  ["DeepSeek V4 Flash", "deepseek-v4-flash", "DeepSeek"],
  ["DeepSeek V3.2", "deepseek-v3.2", "DeepSeek"],
  ["Kimi K3.1 Pro", "kimi-k3.1-pro", "Moonshot"],
  ["Kimi K3", "kimi-k3", "Moonshot"],
  ["Kimi K2.6", "kimi-k2.6", "Moonshot"],
  ["GLM 5.3", "glm-5.3", "Zhipu"],
  ["GLM 5.3 Flash", "glm-5.3-flash", "Zhipu"],
  ["GLM 5.2", "glm-5.2", "Zhipu"],
  ["GLM 5.1", "glm-5.1", "Zhipu"],
  ["Qwen3.8 Max", "qwen3.8-max", "Alibaba"],
  ["Qwen3.8 Flash Next", "qwen3.8-flash-next", "Alibaba"],
  ["Qwen3.8 27B", "qwen3.8-27b", "Alibaba"],
  ["Qwen3.7 Max", "qwen3.7-max", "Alibaba"],
  ["Qwen3.7 Plus", "qwen3.7-plus", "Alibaba"],
  ["Muse Wonder", "muse-wonder", "Meta"],
  ["Muse Spark 1.3", "muse-spark-1.3", "Meta"],
  ["Muse Spark 1.2", "muse-spark-1.2", "Meta"],
  ["Muse Spark 1.1", "muse-spark-1.1", "Meta"],
  ["Muse Spark Open", "muse-spark-open", "Meta"],
  ["Muse Ember", "muse-ember", "Meta"],
  ["MiMo V2.6 Pro", "mimo-v2.6-pro", "Xiaomi"],
  ["MiMo V2.6 Flash", "mimo-v2.6-flash", "Xiaomi"],
  ["MiMo V2.5 Pro", "mimo-v2.5-pro", "Xiaomi"],
  ["MiniMax M3", "minimax-m3", "MiniMax"],
  ["HY4", "hy4", "Tencent"],
  ["HY4 Flash", "hy4-flash", "Tencent"],
  ["HY4 Preview", "hy4-preview", "Tencent"],
  ["HY3", "hy3", "Tencent"],
  ["Mistral Large 4", "mistral-large-4", "Mistral"],
  ["Mistral Medium 3.5", "mistral-medium-3.5", "Mistral"],
  ["Step 5 Preview", "step-5-preview", "StepFun"],
  ["Inkling", "inkling", "Inkling"],
  ["Inkling 2 Small", "inkling-2-small", "Inkling"],
  ["Inkling 2 Mini", "inkling-2-mini", "Inkling"],
  ["Solar Pro 4", "solar-pro-4", "Upstage"]
];

function ocCanonicalMenuModelName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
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

async function ocPickArenaModel(quickInputService) {
  const items = OC_ARENA_MODEL_PRESETS.map(([label, slug, vendor]) => ({
    label,
    description: `${slug} · ${vendor}`,
    model: label
  }));
  items.push({
    label: "$(edit) \u81ea\u5b9a\u4e49\u6a21\u578b\u540d\u2026",
    description: "\u624b\u52a8\u8f93\u5165\u5176\u4ed6\u6a21\u578b\u540d",
    model: "__custom__"
  });
  const picked = await quickInputService.pick(items, {
    title: "\u8bbe\u6a21\u578b",
    placeHolder: "\u9009\u62e9\u6a21\u578b\uff08\u5c06\u91cd\u547d\u540d\u5f53\u524d\u5bf9\u8bdd\u5e76\u540c\u6b65\u5230 Arena \u6a21\u578b\u52a9\u624b\uff09",
    matchOnDescription: true
  });
  if (!picked) return void 0;
  if (picked.model === "__custom__") {
    const custom = await quickInputService.input({
      title: "\u8bbe\u6a21\u578b",
      prompt: "\u8f93\u5165\u6a21\u578b\u540d\uff08\u5982 Gemini 4 Carbon\u3001Claude Opus 5.5\u3001GPT-6 Astra\uff09"
    });
    const clean = ocCanonicalMenuModelName(custom);
    return clean || void 0;
  }
  return picked.model;
}

function ocExtractDutySeatForSession(sessionResource, chatService) {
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

async function ocUniqueSessionModelTitle(baseName, sessionResource, chatService, agentSessionsService, sessionsManagementService) {
  const existing = new Set();
  const selfStr = sessionResource?.toString?.() ?? "";
  try {
    for (const item of (await chatService?.getLiveSessionItems?.()) || []) {
      if (item?.sessionResource?.toString?.() === selfStr) continue;
      const t = String(item?.title ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {}
  try {
    for (const item of (await chatService?.getHistorySessionItems?.()) || []) {
      if (item?.sessionResource?.toString?.() === selfStr) continue;
      const t = String(item?.title ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {}
  try {
    for (const s of agentSessionsService?.model?.sessions || []) {
      if (s?.resource?.toString?.() === selfStr) continue;
      const t = String(s?.label ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {}
  try {
    for (const s of sessionsManagementService?.getSessions?.() || []) {
      if (s?.resource?.toString?.() === selfStr) continue;
      const t = String(s?.title?.get?.() ?? "").trim();
      if (t) existing.add(t);
    }
  } catch {}
  if (!existing.has(baseName)) return baseName;
  for (let n = 1; n < 1e4; n++) {
    const cand = `${baseName}${n}`;
    if (!existing.has(cand)) return cand;
  }
  return `${baseName}${Date.now()}`;
}

globalThis.__ocPickArenaModel = ocPickArenaModel;
globalThis.__ocExtractDutySeatForSession = ocExtractDutySeatForSession;
globalThis.__ocUniqueSessionModelTitle = ocUniqueSessionModelTitle;
globalThis.__ocIChatService = IChatService;

var SetModelAgentSessionAction = class extends BaseAgentSessionAction {
  constructor() {
    super({
      id: "agentSession.setModel",
      title: localize2("oc.agentSession.setModel", "\u8bbe\u6a21\u578b\u2026"),
      icon: Codicon.tag,
      menu: {
        id: MenuId.AgentSessionsContext,
        group: "1_edit",
        order: 3.5,
        when: ContextKeyExpr.and(
          renameSupportedSessionTypes,
          ChatContextKeys.hasMultipleAgentSessionsSelected.negate()
        )
      }
    });
  }
  async runWithSessions(sessions, accessor) {
    const session = sessions.at(0);
    if (!session) return;
    const quickInputService = accessor.get(IQuickInputService);
    const chatService = accessor.get(IChatService);
    const agentSessionsService = accessor.get(IAgentSessionsService);
    const commandService = accessor.get(ICommandService);
    const modelName = await ocPickArenaModel(quickInputService);
    if (!modelName) return;
    const finalTitle = await ocUniqueSessionModelTitle(modelName, session.resource, chatService, agentSessionsService);
    const isContributed = isAgentHostAgentSessionItem(session);
    if (isContributed) {
      await accessor.get(IChatSessionsService).renameChatSession(session.resource, finalTitle, CancellationToken.None);
    } else {
      await chatService.setChatSessionTitle(session.resource, finalTitle);
    }
    try {
      const seatName = ocExtractDutySeatForSession(session.resource, chatService);
      await commandService.executeCommand("opencode.duty.setSeatModel", {
        seatName,
        sessionResource: session.resource?.toString?.() ?? "",
        model: modelName,
        title: finalTitle
      });
    } catch {}
  }
};

function registerOpenCodeAgentSessionSectionActions(registerFn) {
  registerFn(NewChatInSectionWorkspaceAction);
  registerFn(RevealSectionWorkspaceFolderAction);
  registerFn(OpenSectionWorkspaceInNewWindowAction);
  registerFn(ChangeAgentSessionSectionWorkspaceAction);
  registerFn(MarkAgentSessionSectionUnreadAction);
  registerFn(UnpinAgentSessionSectionAction);
  registerFn(ToggleAgentSessionSectionCollapseAction);
  registerFn(ExpandAllAgentSessionSectionsAction);
  registerFn(DeleteAgentSessionSectionAction);
  registerFn(ChangeAgentSessionsWorkspaceAction);
  registerFn(SetModelAgentSessionAction);
}
export { registerOpenCodeAgentSessionSectionActions, getAgentSessionArchiveActionConstructors, AGENT_SESSIONS_CATEGORY, ToggleShowAgentSessionsAction, agentSessionsOrientationSubmenu, SetAgentSessionsOrientationStackedAction, SetAgentSessionsOrientationSideBySideAction, BaseArchiveAllAgentSessionsAction, ArchiveAllAgentSessionsAction, MarkAllAgentSessionsDoneAction, MarkAllAgentSessionsReadAction, ConfirmArchiveStorageKey, BaseArchiveAgentSessionSectionAction, ArchiveAgentSessionSectionAction, MarkAgentSessionSectionDoneAction, BaseUnarchiveAgentSessionSectionAction, UnarchiveAgentSessionSectionAction, RestoreAgentSessionSectionAction, MarkAgentSessionSectionReadAction, CollapseAllAgentSessionSectionsAction, BaseAgentSessionAction, MarkAgentSessionUnreadAction, MarkAgentSessionReadAction, BaseArchiveAgentSessionAction, ArchiveAgentSessionAction, MarkAgentSessionDoneAction, BaseUnarchiveAgentSessionAction, UnarchiveAgentSessionAction, RestoreAgentSessionAction, PinAgentSessionAction, UnpinAgentSessionAction, renameSupportedSessionTypes, renameFocusedChatSessionKeybindingWhen, RenameAgentSessionAction, DeleteAgentSessionAction, DeleteAllLocalSessionsAction, BaseOpenAgentSessionAction, OpenAgentSessionInEditorGroupAction, OpenAgentSessionInNewEditorGroupAction, OpenAgentSessionInNewWindowAction, RefreshAgentSessionsViewerAction, FindAgentSessionInViewerAction, UpdateChatViewWidthAction, ShowAgentSessionsSidebar, HideAgentSessionsSidebar, ToggleAgentSessionsSidebar, FocusAgentSessionsAction };

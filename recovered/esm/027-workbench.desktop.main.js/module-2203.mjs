// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/actions/chatToolActions.ts
import { Action2, MenuId, MenuRegistry, registerAction2 } from "./module-0092.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { isResponseVM } from "./module-0978.mjs";
import { IChatToolInvocation } from "./module-0972.mjs";
import { localize, localize2 } from "./module-0001.mjs";
import { CHAT_CATEGORY } from "./module-1476.mjs";
import { ContextKeyExpr, IContextKeyService as OcContextKeyService } from "./module-0089.mjs";
import { ChatViewId as OcMarketChatViewId } from "./module-0981.mjs";
import { IConfigurationService as OcConfigurationService } from "./module-0132.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { Codicon } from "./module-0085.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { ICommandService as OcCommandService } from "./module-0087.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { autorun } from "./module-0052.mjs";
import { showToolsPicker } from "./module-2202.mjs";
import { Iterable } from "./module-0011.mjs";
import { DisposableStore } from "./module-0012.mjs";
import { CommandsRegistry as OcCommandsRegistry } from "./module-0087.mjs";
import { BaseActionViewItem } from "./module-0476.mjs";
import { IContextMenuService } from "./module-0488.mjs";
import { IStorageService } from "./module-0512.mjs";
import { IQuickInputService } from "./module-0536.mjs";
import { Separator, SubmenuAction, toAction } from "./module-0082.mjs";
import { IActionWidgetService } from "./module-0553.mjs"; // AllDe subagent-split-20261218: 子代理下拉与「权限」「人设」同一套选完不关的下拉
import { showKeepOpenActionMenu } from "./module-2058.mjs";
import { $, EventHelper, EventType, addDisposableListener, append, getActiveWindow as ocGetActiveWindow } from "./module-0075.mjs";
import { ModelPickerConfiguration as OcModelPickerConfiguration } from "./module-2191.mjs";
import { ModelPickerWidget as OcModelPickerWidget, ocPickerModelEntries } from "./module-2192.mjs"; // AllDe model-picker-unify-20261218
import { IFileDialogService as OcFileDialogService } from "./module-0267.mjs";
import { ILanguageModelsService as OcLanguageModelsService } from "./module-0967.mjs";
import { observableValue as ocObservableValue } from "./module-0048.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";


// src/vs/workbench/contrib/chat/browser/actions/chatToolActions.ts
var AcceptToolConfirmationActionId = "workbench.action.chat.acceptTool";

var SkipToolConfirmationActionId = "workbench.action.chat.skipTool";

var AcceptToolPostConfirmationActionId = "workbench.action.chat.acceptToolPostExecution";

var SkipToolPostConfirmationActionId = "workbench.action.chat.skipToolPostExecution";

var ToolConfirmationAction = class extends Action2 {
  run(accessor, context2) {
    const chatWidgetService = accessor.get(IChatWidgetService);
    const widget = context2?.sessionResource ? chatWidgetService.getWidgetBySessionResource(context2.sessionResource) : chatWidgetService.lastFocusedWidget;
    const lastItem = widget?.viewModel?.getItems().at(-1);
    if (!isResponseVM(lastItem)) {
      return;
    }
    for (const item of lastItem.model.response.value) {
      const state = item.kind === "toolInvocation" ? item.state.get() : void 0;
      if (state?.type === IChatToolInvocation.StateKind.WaitingForConfirmation || state?.type === IChatToolInvocation.StateKind.WaitingForPostApproval) {
        state.confirm(this.getReason());
        break;
      }
    }
    widget?.focusInput();
  }
};

var AcceptToolConfirmation = class extends ToolConfirmationAction {
  constructor() {
    super({
      id: AcceptToolConfirmationActionId,
      title: localize2(8791, "Accept"),
      f1: false,
      category: CHAT_CATEGORY,
      keybinding: {
        when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasToolConfirmation),
        primary: 2048 /* CtrlCmd */ | 3 /* Enter */,
        // Override chatEditor.action.accept
        weight: 200 /* WorkbenchContrib */ + 1
      }
    });
  }
  getReason() {
    return { type: 4 /* UserAction */ };
  }
};

var SkipToolConfirmation = class extends ToolConfirmationAction {
  constructor() {
    super({
      id: SkipToolConfirmationActionId,
      title: localize2(8792, "Skip"),
      f1: false,
      category: CHAT_CATEGORY,
      keybinding: {
        when: ContextKeyExpr.and(ChatContextKeys.inChatSession, ChatContextKeys.Editing.hasToolConfirmation),
        primary: 2048 /* CtrlCmd */ | 3 /* Enter */ | 512 /* Alt */,
        // Override chatEditor.action.accept
        weight: 200 /* WorkbenchContrib */ + 1
      }
    });
  }
  getReason() {
    return { type: 5 /* Skipped */ };
  }
};

// AllDe gear-menu-unify: 删除 Chat 输入框「⋯」按钮，将工具 / 指令 / Skill / 插件 / 模型提供商统一放入全局齿轮菜单（与主题同组）
var OcChatInputMoreMenu = new MenuId("AllDeChatInputMore");
var OcPageToggleRetiredMenu = new MenuId("AllDePageToggleRetired");
var ConfigureToolsAction = class _ConfigureToolsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.configureTools";
  }
  constructor() {
    super({
      id: _ConfigureToolsAction.ID,
      title: { value: "\u5DE5\u5177", original: "Tools" },
      icon: Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.1 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.1 }
      ]
    });
  }
  async run(accessor, ...args2) {
    // AllDe: 工具配置改为独立窗口（不再使用顶部快速选择框）
    return accessor.get(OcCommandService).executeCommand("allde.manageTools");
  }
  async runLegacyQuickPick(accessor, ...args2) {
    const instaService = accessor.get(IInstantiationService);
    const chatWidgetService = accessor.get(IChatWidgetService);
    const telemetryService = accessor.get(ITelemetryService);
    let widget = chatWidgetService.lastFocusedWidget;
    if (!widget) {
      widget = this.extractWidget(args2);
    }
    if (!widget) {
      return;
    }
    const source = this.extractSource(args2) ?? "chatInput";
    let placeholder;
    let description;
    const { entriesScope, entriesMap } = widget.input.selectedToolsModel;
    switch (entriesScope) {
      case 1 /* Session */:
        placeholder = localize(8800, null);
        description = localize(8796, null);
        break;
      case 2 /* Agent */:
        placeholder = localize(8797, null);
        description = localize(8793, null, widget.input.currentModeObs.get().label.get());
        break;
      case 3 /* Agent_ReadOnly */:
        placeholder = localize(8799, null);
        description = localize(8795, null, widget.input.currentModeObs.get().label.get());
        break;
      case 0 /* Global */:
        placeholder = localize(8798, null);
        description = localize(8794, null);
        break;
    }
    const cts = new CancellationTokenSource();
    const initialMode = widget.input.currentModeObs.get();
    const modeListener = autorun((reader) => {
      if (initialMode.id !== widget.input.currentModeObs.read(reader).id) {
        cts.cancel();
      }
    });
    try {
      const result = await instaService.invokeFunction(showToolsPicker, placeholder, source, description, () => entriesMap.get(), widget.input.selectedLanguageModel.get()?.metadata, cts.token);
      if (result) {
        widget.input.selectedToolsModel.set(result, false);
      }
    } finally {
      modeListener.dispose();
      cts.dispose();
    }
    const tools = widget.input.selectedToolsModel.entriesMap.get();
    telemetryService.publicLog2("chat/selectedTools", {
      total: tools.size,
      enabled: Iterable.reduce(tools, (prev, [_, enabled]) => enabled ? prev + 1 : prev, 0)
    });
  }
  extractWidget(args2) {
    function isChatActionContext(obj) {
      return !!obj && typeof obj === "object" && !!obj.widget;
    }
    for (const arg of args2) {
      if (isChatActionContext(arg)) {
        return arg.widget;
      }
    }
    return void 0;
  }
  extractSource(args2) {
    function isChatActionSource(obj) {
      return !!obj && typeof obj === "object" && !!obj.source;
    }
    for (const arg of args2) {
      if (isChatActionSource(arg)) {
        return arg.source;
      }
    }
    return void 0;
  }
};

// AllDe gear-menu-unify: 齿轮菜单「指令」，打开自定义指令窗口（allde.manageCommands）
var ConfigureCommandsAction = class _ConfigureCommandsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.configureCommands";
  }
  constructor() {
    super({
      id: _ConfigureCommandsAction.ID,
      title: { value: "\u6307\u4EE4", original: "Commands" },
      icon: Codicon.symbolKeyword ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.2 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.2 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageCommands");
  }
};

// AllDe gear-menu-unify: 齿轮菜单「Skill」，打开 allde.manageSkills
var ConfigureSkillsAction = class _ConfigureSkillsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeSkills";
  }
  constructor() {
    super({
      id: _ConfigureSkillsAction.ID,
      title: { value: "Skill", original: "Skills" },
      icon: Codicon.book ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.3 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.3 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageSkills");
  }
};
// AllDe market-step01: 「市场…」按钮，打开 allde.openMarket（在线下载 Skill、插件、MCP、扩展、主题）
var ConfigureMarketAction = class _ConfigureMarketAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeMarket";
  }
  constructor() {
    super({
      id: _ConfigureMarketAction.ID,
      title: { value: "市场", original: "Market" },
      icon: Codicon.cloudDownload ?? Codicon.package ?? Codicon.extensions,
      f1: true,
      category: CHAT_CATEGORY,
      // AllDe titlebar-step01: 放到对话视图右上角的按钮行
      menu: [{
        when: ContextKeyExpr.equals("view", OcMarketChatViewId),
        // AllDe page-toggle: 标题栏按钮改由 allde.pageToggle.* 提供
        id: OcPageToggleRetiredMenu,
        group: "navigation",
        order: 8
      }]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.openMarket");
  }
};
// AllDe memory-step01: 对话视图右上角「记忆库」按钮，打开 allde.openMemory（管理记忆、复制接班提示词）
var OpenMemoryLibraryAction = class _OpenMemoryLibraryAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeMemory";
  }
  constructor() {
    super({
      id: _OpenMemoryLibraryAction.ID,
      title: { value: "记忆库", original: "Memory Library" },
      icon: Codicon.database ?? Codicon.archive ?? Codicon.book,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [{
        when: ContextKeyExpr.equals("view", OcMarketChatViewId),
        // AllDe page-toggle: 标题栏按钮改由 allde.pageToggle.* 提供
        id: OcPageToggleRetiredMenu,
        group: "navigation",
        order: 9
      }]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.openMemory");
  }
};
// AllDe gear-menu-unify: 齿轮菜单「插件」，打开 allde.managePlugins
var ConfigurePluginsAction = class _ConfigurePluginsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldePlugins";
  }
  constructor() {
    super({
      id: _ConfigurePluginsAction.ID,
      title: { value: "插件", original: "Plugins" },
      icon: Codicon.extensions ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.4 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.4 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.managePlugins");
  }
};
// AllDe gear-menu-unify: 齿轮菜单「模型提供商」，打开 allde.manageProviders
var ConfigureProvidersAction = class _ConfigureProvidersAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeProviders";
  }
  constructor() {
    super({
      id: _ConfigureProvidersAction.ID,
      title: { value: "模型提供商", original: "Model Providers" },
      icon: Codicon.server ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.5 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.5 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageProviders");
  }
};
// AllDe subagent-window-20261218: 齿轮菜单「子代理」，打开子代理窗口（allde.manageSubagents：编辑子代理 / 模型工具）
var ConfigureSubagentsAction = class _ConfigureSubagentsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeManageSubagents";
  }
  constructor() {
    super({
      id: _ConfigureSubagentsAction.ID,
      title: { value: "\u5b50\u4ee3\u7406", original: "Subagents" },
      icon: Codicon.typeHierarchySub ?? Codicon.organization ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.45 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.45 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageSubagents");
  }
};
// AllDe software-window-20261221: 齿轮菜单「软件」，打开本地软件与运行环境管理窗口（allde.manageSoftware）
var ConfigureSoftwareAction = class _ConfigureSoftwareAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeSoftware";
  }
  constructor() {
    super({
      id: _ConfigureSoftwareAction.ID,
      title: { value: "\u8f6f\u4ef6", original: "Software" },
      icon: Codicon.package ?? Codicon.tools ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: [
        { id: MenuId.GlobalActivity, group: "2_configuration", order: 7.55 },
        { id: MenuId.MenubarPreferencesMenu, group: "2_configuration", order: 7.55 }
      ]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageSoftware");
  }
};
// AllDe theme-selector-v1: 「主题」（齿轮菜单已由 SelectColorThemeCommandId order 7 提供，此处仅保留命令面板入口避免重复）
var ConfigureThemesAction = class _ConfigureThemesAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeThemes";
  }
  constructor() {
    super({
      id: _ConfigureThemesAction.ID,
      title: { value: "主题", original: "Themes" },
      icon: Codicon.symbolColor ?? Codicon.colorMode ?? Codicon.paintcan ?? Codicon.settingsCompact,
      f1: true,
      category: CHAT_CATEGORY,
      menu: []
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("allde.manageThemes");
  }
};

// AllDe: 「AI 命名」开关，放在「对话」列表工具栏（刷新/搜索/筛选一行）；开启时图标变实心并显示蓝色；开启时按钮高亮（toggled），对话名由 AI 生成
// AllDe ai-title-smooth: 不再用 toggled/context key（每次切换都会让工具栏重建按钮 DOM，连点时点击被吞、看起来有延迟）。
// 状态放在 globalThis.__ocAiTitleState，点击当下直接改按钮的 class（与标题栏页面按钮同一种蓝色高亮），设置写盘延后合并。
// 工具栏重建时由 module-2765 的 MutationObserver 调 globalThis.__ocAiTitleApplyDom 重新套用。
var ocAiTitleWriteTimer;
var ocAiTitleListening = false;
function ocAiTitleSetDom(on) {
  const doc = globalThis.document;
  if (!doc) return;
  for (const label of doc.querySelectorAll(".agent-sessions-toolbar .action-label")) {
    const title = label.getAttribute("aria-label") || label.title || "";
    if (!title.startsWith("AI \u547D\u540D\u5BF9\u8BDD")) continue;
    if (label.classList.contains("checked") !== on) label.classList.toggle("checked", on);
    label.setAttribute("aria-checked", on ? "true" : "false");
    const t = on ? "AI \u547D\u540D\u5BF9\u8BDD\uFF1A\u5DF2\u5F00\u542F" : "AI \u547D\u540D\u5BF9\u8BDD";
    if (label.getAttribute("aria-label") !== t) label.setAttribute("aria-label", t);
  }
}
globalThis.__ocAiTitleApplyDom = (configOn) => ocAiTitleSetDom(typeof globalThis.__ocAiTitleState === "boolean" ? globalThis.__ocAiTitleState : configOn === true);
var ToggleAiTitleAction = class _ToggleAiTitleAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.toggleAiTitle";
  }
  constructor() {
    super({
      id: _ToggleAiTitleAction.ID,
      title: { value: "AI \u547D\u540D\u5BF9\u8BDD", original: "AI Chat Titles" },
      icon: Codicon.sparkle ?? Codicon.edit,
      f1: false,
      category: CHAT_CATEGORY,
      menu: [{
        id: MenuId.AgentSessionsToolbar,
        group: "navigation",
        order: 10
      }]
    });
  }
  run(accessor) {
    const configurationService = accessor.get(OcConfigurationService);
    if (!ocAiTitleListening) {
      ocAiTitleListening = true;
      // 外部改设置（设置页、另一个窗口）时同步；自己还有没写盘的切换时不覆盖
      configurationService.onDidChangeConfiguration((e) => {
        if (!e.affectsConfiguration("allde.chat.aiTitle") || ocAiTitleWriteTimer) return;
        globalThis.__ocAiTitleState = configurationService.getValue("allde.chat.aiTitle") === true;
        ocAiTitleSetDom(globalThis.__ocAiTitleState);
      });
    }
    const current = typeof globalThis.__ocAiTitleState === "boolean" ? globalThis.__ocAiTitleState : configurationService.getValue("allde.chat.aiTitle") === true;
    const next = !current;
    globalThis.__ocAiTitleState = next;
    ocAiTitleSetDom(next);
    // 连点只写最后一次的结果
    clearTimeout(ocAiTitleWriteTimer);
    ocAiTitleWriteTimer = setTimeout(() => {
      const value = globalThis.__ocAiTitleState === true;
      configurationService.updateValue("allde.chat.aiTitle", value, 2).then(void 0, () => {
        globalThis.__ocAiTitleState = configurationService.getValue("allde.chat.aiTitle") === true;
        ocAiTitleSetDom(globalThis.__ocAiTitleState);
      }).finally(() => { ocAiTitleWriteTimer = void 0; });
    }, 400);
  }
};

// AllDe dsh-subagents（原 chat-subagent-opts）: 对话输入区「子代理」选项（按对话保存），选项与 DeepSeek Harness「子代理」设置一致：
// 运行限制：最大递归深度（dsh 默认 1 = 仅允许主 Agent 创建子代理）、子代理并行数量上限（同一主 Agent 下所有层级同时运行的总数；不限 = 默认）；
// 子代理模型：跟随调用方 / 从已启用的子代理中自选 / 指定模型。兼容旧存储，不再授予任意选模型的权限。
// 应用级存储 allde.chat.subagentOptions = { [sessionResource]: { enabled, maxDepth, maxActive, modelMode, model, updated } }；
// allde.chat.subagentOptionsDefault = 上次改动的选项，作为新对话的默认值（与模型选择记住上次所选一致）。
// 扩展每次请求开始时调用 allde.chat.sessionSubagentOptions 读取并在 agent-host 里执行。
const OC_SUBAGENT_OPTS_KEY = "allde.chat.subagentOptions";
const OC_SUBAGENT_DEFAULT_KEY = "allde.chat.subagentOptionsDefault";
const OC_SUBAGENT_DEPTH_CHOICES = [1, 2, 3, 4, 5];
const OC_SUBAGENT_MAX_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 16];
// dsh ui-settings-subagent locales.ts（zh）原文
const OC_SUBAGENT_TEXT = {
  depth: "\u6700\u5927\u9012\u5f52\u6df1\u5ea6",
  depthHelp: "\u9650\u5236 Agent \u521b\u5efa\u5b50\u4ee3\u7406\u7684\u9012\u5f52\u5c42\u7ea7\u3002",
  depthOne: "\u4ec5\u5141\u8bb8\u4e3b Agent \u521b\u5efa\u5b50\u4ee3\u7406",
  depthZero: "\u7981\u7528\u5b50\u4ee3\u7406",
  maxActive: "\u5b50\u4ee3\u7406\u5e76\u884c\u6570\u91cf\u4e0a\u9650",
  capacityHelp: "\u540c\u4e00\u4e3b Agent \u4e0b\uff0c\u6240\u6709\u9012\u5f52\u5c42\u7ea7\u540c\u65f6\u5b58\u6d3b\u7684\u5b50\u4ee3\u7406\u603b\u6570\uff0c\u4e3b Agent \u4e0d\u8ba1\u5165\u3002\u8fbe\u5230\u4e0a\u9650\u65f6\uff0c\u65b0\u7684\u542f\u52a8\u8bf7\u6c42\u4f1a\u88ab\u62d2\u7edd\u3002",
  limitsTitle: "\u8fd0\u884c\u9650\u5236",
  modelTitle: "子代理模型",
  unavailable: "当前不可用"
};
let ocSubagentMapCache;
const ocSubagentListeners = /* @__PURE__ */ new Set();
const ocSubagentItems = /* @__PURE__ */ new Set();
function ocSubagentKey(resource) {
  return resource ? typeof resource === "string" ? resource : resource.toString() : "";
}
function ocSubagentModelRef(m) {
  return m && typeof m === "object" && typeof m.vendor === "string" && m.vendor && typeof m.id === "string" && m.id ? { vendor: m.vendor, id: m.id, name: typeof m.name === "string" ? m.name : "" } : null;
}
// 不存在 = 首个启用的同类工具；none = 使用模型自身；profile:… = 指定工具。旧模型引用仅用于匹配同类工具。
function ocToolRoutes(raw) {
  const routes = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return routes;
  for (const [key, value] of Object.entries(raw).slice(0, 128)) {
    if (!/^[a-z][A-Za-z0-9_-]{0,79}$/.test(key)) continue;
    const route = value === "none" || typeof value === "string" && /^profile:[A-Za-z0-9_-]{4,64}$/.test(value) ? value : ocSubagentModelRef(value);
    if (route) routes[key] = route;
  }
  return routes;
}
// 快捷开关只记录相对全局配置的差异。未覆盖的条目（包括后续新增的条目）跟随管理窗口。
function ocProfileOverrides(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw).filter(([id, on]) => /^[A-Za-z0-9_-]{4,64}$/.test(id) && typeof on === "boolean"));
}
function ocProfileEnabled(p, overrides) {
  return Object.hasOwn(overrides, p.id) ? overrides[p.id] : p.enabled !== false;
}
const OC_SUBAGENT_MODEL_MODES = new Set(["follow", "custom_only", "custom_and_follow", "auto"]);
function ocNormalizeSubagentOptions(value) {
  const v = value && typeof value === "object" ? value : {};
  const model = ocSubagentModelRef(v.model);
  const modeKey = OC_SUBAGENT_MODEL_MODES.has(v.modelMode) ? v.modelMode : !v.modelMode && !model && v.allowModelChoice === true ? "auto" : "";
  const modelConfig = !modeKey && model && v.modelConfig && typeof v.modelConfig === "object" && !Array.isArray(v.modelConfig)
    ? Object.fromEntries(Object.entries(v.modelConfig).filter(([k, x]) => k && (typeof x === "string" || typeof x === "number" || typeof x === "boolean")).slice(0, 40))
    : {};
  const modelConfigSummary = !modeKey && model && typeof v.modelConfigSummary === "string" ? v.modelConfigSummary.trim().slice(0, 120) : "";
  const allowed = [];
  for (const item of Array.isArray(v.allowedModels) ? v.allowedModels : []) {
    const ref = ocSubagentModelRef(item);
    if (ref && !allowed.some((x) => x.vendor === ref.vendor && x.id === ref.id)) allowed.push(ref);
  }
  return {
    enabled: v.enabled !== false,
    maxDepth: Number.isSafeInteger(v.maxDepth) && v.maxDepth >= 1 ? v.maxDepth : 1,
    // 旧版（chat-subagent-opts）的 max 沿用为并行数量上限
    maxActive: Number.isSafeInteger(v.maxActive) && v.maxActive > 0 ? v.maxActive : Number.isSafeInteger(v.max) && v.max > 0 ? v.max : 0,
    modelMode: modeKey || (model ? "fixed" : "follow"),
    model: modeKey ? null : model,
    modelConfig,
    modelConfigSummary,
    toolRoutes: ocToolRoutes(v.toolRoutes),
    profileEnabled: ocProfileOverrides(v.profileEnabled),
    allowModelChoice: false,
    allowedModels: allowed
  };
}
function ocSubagentReadJson(storage, key, fallback) {
  try {
    const raw = storage.get(key, -1 /* APPLICATION */);
    const value = raw ? JSON.parse(raw) : fallback;
    return value && typeof value === "object" ? value : fallback;
  } catch {
    return fallback;
  }
}
function ocSubagentMap(storage) {
  if (!ocSubagentMapCache) ocSubagentMapCache = ocSubagentReadJson(storage, OC_SUBAGENT_OPTS_KEY, {});
  return ocSubagentMapCache;
}
function ocTempSubagentHolder(resource, widget) {
  try {
    if (widget?.viewModel?.model?._ocTemporaryState && (!resource || ocSubagentKey(widget.viewModel.sessionResource) === ocSubagentKey(resource))) {
      return widget.viewModel.model._ocTemporaryState;
    }
    return resource ? globalThis.__ocChatTemporaryState?.(resource) : void 0;
  } catch {
    return void 0;
  }
}
function ocGetSubagentOptions(storage, resource, widget) {
  const temp = ocTempSubagentHolder(resource, widget);
  if (temp) {
    const storedTemp = temp.subagentOpts;
    return { ...ocNormalizeSubagentOptions(storedTemp ?? ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {})), stored: Boolean(storedTemp) };
  }
  const key = ocSubagentKey(resource);
  const stored = key ? ocSubagentMap(storage)[key] : void 0;
  return { ...ocNormalizeSubagentOptions(stored ?? ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {})), stored: Boolean(stored) };
}
function ocSetSubagentOptions(storage, resource, options3, remember = true, widget = void 0) {
  const clean = ocNormalizeSubagentOptions(options3);
  const temp = ocTempSubagentHolder(resource, widget);
  if (temp) {
    temp.subagentOpts = { ...clean, snap: 1, updated: Date.now() };
    const tKey = ocSubagentKey(resource);
    for (const listener of ocSubagentListeners) {
      try { listener(tKey); } catch {}
    }
    return clean;
  }
  const key = ocSubagentKey(resource);
  if (key) {
    const map = { ...ocSubagentMap(storage), [key]: { ...clean, snap: 1, updated: Date.now() } };
    const keys = Object.keys(map);
    if (keys.length > 2e3) keys.sort((a, b) => (map[a].updated || 0) - (map[b].updated || 0)).slice(0, keys.length - 2e3).forEach((k) => delete map[k]);
    ocSubagentMapCache = map;
    storage.store(OC_SUBAGENT_OPTS_KEY, JSON.stringify(map), -1 /* APPLICATION */, 1 /* MACHINE */);
  }
  if (remember) storage.store(OC_SUBAGENT_DEFAULT_KEY, JSON.stringify(clean), -1 /* APPLICATION */, 1 /* MACHINE */);
  for (const listener of ocSubagentListeners) {
    try { listener(key); } catch {}
  }
  return clean;
}
// session-cfg-20261127: 新对话（还没有消息）显示 / 修改的是外部（默认）选项，不写进对话；对话第一次发送时把外部选项固定进去（上面的命令）；
// 有消息的对话（或蓝图/临时隔离输入框）只改它自己（不再顺带改默认值）；旧对话第一次打开时把当时的默认值固定进去。
function ocSubagentStarted(widget, resource) {
  try {
    if (widget?.input?.options?.isolateDraft || widget?.input?.options?.suppressModelPersistence || widget?.input?.options?.isTransientChat) return true;
    if (ocTempSubagentHolder(resource, widget)) return true;
    const vm = widget?.viewModel;
    if (vm && (!resource || ocSubagentKey(vm.sessionResource) === ocSubagentKey(resource))) return (vm.model?.getRequests?.()?.length ?? 0) > 0;
  } catch {}
  return false;
}
function ocSetSubagentDraft(storage, options3) {
  const clean = ocNormalizeSubagentOptions(options3);
  storage.store(OC_SUBAGENT_DEFAULT_KEY, JSON.stringify(clean), -1 /* APPLICATION */, 1 /* MACHINE */);
  for (const listener of ocSubagentListeners) {
    try { listener(void 0); } catch {}
  }
  return clean;
}
function ocDropLegacySubagentEntry(storage, resource) {
  const key = ocSubagentKey(resource);
  const map = key ? ocSubagentMap(storage) : void 0;
  if (!map || !map[key] || map[key].snap) return;
  const next = { ...map };
  delete next[key];
  ocSubagentMapCache = next;
  storage.store(OC_SUBAGENT_OPTS_KEY, JSON.stringify(next), -1 /* APPLICATION */, 1 /* MACHINE */);
}
OcCommandsRegistry.registerCommand("allde.chat.sessionSubagentOptions", (accessor, arg) => {
  const storage = accessor.get(IStorageService);
  const lm = accessor.get(OcLanguageModelsService);
  const defaultOnly = Boolean(arg && typeof arg === "object" && arg.defaultOnly === true);
  const explicitResource = defaultOnly ? void 0 : (arg ? typeof arg === "string" ? arg : arg.sessionResource ?? void 0 : void 0);
  const focusedWidget = !defaultOnly && !explicitResource ? accessor.get(IChatWidgetService).lastFocusedWidget : void 0;
  const resource = explicitResource ?? (!defaultOnly ? focusedWidget?.viewModel?.sessionResource : void 0);
  let { stored, ...current } = resource ? ocGetSubagentOptions(storage, resource, focusedWidget) : { ...ocNormalizeSubagentOptions(ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {})), stored: false };
  if (arg && typeof arg === "object" && arg.op === "set" && arg.patch && typeof arg.patch === "object" && resource) {
    const next = { ...current, ...arg.patch };
    if (!arg.patch.modelMode && Object.hasOwn(arg.patch, "model")) next.modelMode = arg.patch.model ? "fixed" : "follow";
    current = ocSetSubagentOptions(storage, resource, next, false, focusedWidget);
    stored = true;
  } else if (explicitResource && !stored) {
    // 只有明确指定了目标会话（如第一次发送时）才把新对话默认值固定到该会话上；无参读取绝不提前冻结空草稿会话
    ocSetSubagentOptions(storage, explicitResource, current, false);
  }
  const defaultModelConfigs = {};
  try {
    for (const id of lm.getLanguageModelIds?.() ?? []) {
      const cfg = lm.getModelConfiguration?.(id);
      if (cfg && typeof cfg === "object" && Object.keys(cfg).length) {
        defaultModelConfigs[id] = cfg;
        const meta = lm.lookupLanguageModel?.(id);
        if (meta?.vendor && meta?.id) defaultModelConfigs[`${meta.vendor}/${meta.id}`] = cfg;
      }
    }
  } catch {}
  return { ...current, defaultModelConfigs, sessionResource: ocSubagentKey(resource) };
});
// AllDe model-picker-unify-20261218: 全应用唯一的模型选择器。直接复用 Chat 输入框的 ModelPickerWidget（同一组件、同一数据源 ILanguageModelsService、同一外观），
// 任何需要「选一个模型」的地方（子代理窗口、协作成员、合并模型等 webview / 扩展代码）都调用命令 allde.chat.pickModel，
// 工作台代码直接调用导出的 ocPickModelShared。不要再另写模型下拉。
// allde.chat.pickModel({ current?: {vendor,id}|identifier, title? }) → {vendor,id,name,identifier} | null（取消）
// allde.chat.pickModel({ multi: true, current?: [...] }) → [{vendor,id,name,identifier}, ...]（按勾选顺序）| null（未改动）
// allde.chat.pickModel({ extras: [{key,label,description?,badge?}], extraSelected?: key }) → 选了特殊选项时返回 { extra: key }（如「跟随对话模型」「默认」「无」，显示在同一个列表顶部的「选项」分组）
function ocSharedPickerModels(lm) {
  const out = [];
  let ids = [];
  try { ids = lm.getLanguageModelIds?.() ?? []; } catch {}
  for (const identifier of ids) {
    let metadata;
    try { metadata = lm.lookupLanguageModel?.(identifier); } catch {}
    if (!metadata || typeof metadata.id !== "string" || metadata.isUserSelectable === false) continue;
    try { if (lm.isModelHidden?.(identifier)) continue; } catch {}
    out.push({ identifier, metadata });
  }
  out.sort((a, b) => String(a.metadata.name || a.metadata.id).localeCompare(String(b.metadata.name || b.metadata.id)));
  return out;
}
function ocSharedModelRef(m) {
  const md = m?.metadata;
  return md && typeof md.id === "string" ? { vendor: String(md.vendor || ""), id: md.id, name: String(md.name || md.id), identifier: String(m.identifier || "") } : null;
}
function ocSharedFindModel(models, cur) {
  if (!cur) return void 0;
  if (typeof cur === "string") return models.find((m) => m.identifier === cur || m.metadata.id === cur);
  return models.find((m) => m.metadata.vendor === cur.vendor && m.metadata.id === cur.id) ?? (cur.identifier ? models.find((m) => m.identifier === cur.identifier) : void 0);
}
let ocSharedPickerOpen;
// Webview 只传控件在自己视口内的位置。用实际 iframe 换算，不能把内部 CSS 像素当作工作台坐标。
function ocSharedPickerAnchor(doc, box) {
  const win = doc.defaultView;
  const active = doc.activeElement;
  if (box && [box.left, box.right, box.top, box.bottom].every(Number.isFinite)) {
    const frames = [...doc.querySelectorAll("iframe.webview.ready")].filter((f) => f.offsetWidth && f.offsetHeight && f.checkVisibility({ visibilityProperty: true }));
    const frame = active?.matches("iframe.webview") ? active : frames.length === 1 ? frames[0] : null;
    const bounds = frame?.getBoundingClientRect();
    if (bounds?.width && bounds.height) {
      const x = (n) => bounds.left + Math.min(1, Math.max(0, n)) * bounds.width;
      const y = (n) => bounds.top + Math.min(1, Math.max(0, n)) * bounds.height;
      return { left: x(box.left), top: y(box.top), width: Math.max(1, x(box.right) - x(box.left)), height: Math.max(1, y(box.bottom) - y(box.top)) };
    }
  }
  if (active?.matches("button,[role=button]") && active.isConnected) return active.getBoundingClientRect();
  // 无触发控件的命令使用居中位置。
  return { left: Math.max(8, (win.innerWidth - 400) / 2), top: Math.max(8, (win.innerHeight - 502) / 2), width: 1, height: 1 };
}
// opts.multi = true：同一个列表的多选模式（按勾选顺序），current 为数组，返回 [{vendor,id,name,identifier}]；没有改动就返回 null（不改原值）。
// 没有任何退回实现：Chat 的选择器打不开时直接返回 null。
function ocPickModelShared(instantiationService, languageModelsService, opts = {}) {
  if (opts.signal?.aborted) return Promise.resolve(null);
  ocSharedPickerOpen?.(null);
  const win = opts.anchor?.ownerDocument.defaultView ?? ocGetActiveWindow();
  const doc = win.document;
  const host = doc.querySelector(".monaco-workbench") ?? doc.body;
  // 工具列表只借用搜索、定位和焦点管理，不枚举或选择语言模型。
  const toolsOnly = Array.isArray(opts.toolItems);
  const getModels = () => toolsOnly ? [] : ocSharedPickerModels(languageModelsService);
  const models = getModels();
  const multi = !toolsOnly && !!opts.multi;
  const current = multi ? void 0 : ocSharedFindModel(models, Array.isArray(opts.current) ? opts.current[0] : opts.current);
  let multiIds = multi ? [...new Set((Array.isArray(opts.current) ? opts.current : opts.current ? [opts.current] : []).map((c) => ocSharedFindModel(models, c)?.identifier).filter(Boolean))] : [];
  let touched = false;
  const multiResult = () => {
    if (!touched) return null;
    const now = ocSharedPickerModels(languageModelsService);
    return multiIds.map((id) => ocSharedModelRef(now.find((m) => m.identifier === id))).filter(Boolean);
  };
  return new Promise((resolve) => {
    let done = false, widget, sub;
    const anchor = opts.anchor ?? doc.createElement("div");
    if (!opts.anchor) {
      const rect = ocSharedPickerAnchor(doc, opts.webviewAnchor);
      anchor.setAttribute("aria-hidden", "true");
      anchor.style.cssText = `position:fixed;opacity:0;pointer-events:none;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
      host.appendChild(anchor);
    }
    const hidden = doc.createElement("div");
    hidden.style.display = "none";
    host.appendChild(hidden);
    const abort = () => finish(null);
    const finish = (value) => {
      if (done) return;
      done = true;
      if (ocSharedPickerOpen === finish) ocSharedPickerOpen = void 0;
      opts.signal?.removeEventListener("abort", abort);
      try { widget?._ocPicker?.dispose(); } catch {}
      try { sub?.dispose(); } catch {}
      try { widget?.dispose(); } catch {}
      if (!opts.anchor) anchor.remove();
      hidden.remove();
      resolve(value);
    };
    ocSharedPickerOpen = finish;
    opts.signal?.addEventListener("abort", abort, { once: true });
    try {
      const currentModel = ocObservableValue("ocSharedModelPicker", current);
      const delegate = {
        currentModel,
        pickerTitle: opts.title || "选择模型",
        parentMenu: opts.anchor?.closest(".context-view"),
        onPickerClose: () => queueMicrotask(() => { if (!done && !widget?._ocPicker) finish(multi ? multiResult() : null); }),
        setModel: (model) => currentModel.set(model, void 0),
        getModels,
        toolItems: opts.toolItems,
        isCacheWarm: () => false,
        getPresentationOptions: () => ({ useGroupedModelPicker: true, showManageModelsAction: true, showUnavailableFeatured: false, showFeatured: false, showAutoModel: false, showModelIcon: true }),
        multiSelect: multi ? { get: () => multiIds, set: (ids) => { multiIds = ids.slice(); touched = true; } } : void 0,
        extraItems: !multi && Array.isArray(opts.extras) ? opts.extras.filter((ex) => ex && typeof ex.key === "string" && typeof ex.label === "string").slice(0, opts.anchor ? 66 : 8).map((ex) => ({ key: ex.key, label: ex.label.slice(0, 80), description: typeof ex.description === "string" ? ex.description.slice(0, 200) : "", badge: typeof ex.badge === "string" ? ex.badge.slice(0, 20) : "" })) : void 0,
        extraSelected: !multi && !current && typeof opts.extraSelected === "string" ? opts.extraSelected : void 0,
        onExtra: (key) => finish({ extra: key })
      };
      widget = instantiationService.createInstance(OcModelPickerWidget, delegate);
      widget.render(hidden);
      widget.setSelectedModel(current);
      if (!multi && !toolsOnly) sub = widget.onDidChangeSelection((model) => finish(ocSharedModelRef(model)));
      widget.show(anchor);
      if (!widget._ocPicker && !widget._actionWidgetService?.isVisible) finish(null);
    } catch (err) {
      console.error("[AllDe] allde.chat.pickModel", err);
      finish(null);
    }
  });
}
OcCommandsRegistry.registerCommand("allde.chat.pickModel", (accessor, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  return ocPickModelShared(accessor.get(IInstantiationService), accessor.get(OcLanguageModelsService), { current: o.current, title: typeof o.title === "string" ? o.title : "", webviewAnchor: o.webviewAnchor, multi: o.multi === true, extras: o.extras, extraSelected: o.extraSelected });
});
function ocCleanSharedModelConfig(metadata, raw) {
  const props = metadata?.configurationSchema?.properties;
  if (!props || typeof props !== "object") return {};
  const src = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    const ps = props[k];
    if (!ps || (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean")) continue;
    if (ps.group === "ocToggle") {
      if (v === "on" || v === "off") out[k] = v;
      else if (typeof v === "boolean") out[k] = v ? "on" : "off";
      continue;
    }
    if (ps.group !== "ocParam" && Array.isArray(ps.enum) && ps.enum.length) {
      if (ps.enum.includes(v)) out[k] = v;
      else if (typeof v === "string" && ps.enum.some((e) => String(e) === v)) out[k] = ps.enum.find((e) => String(e) === v);
      continue;
    }
    if (ps.group === "ocParam" && ps.ocControl === "single" && Array.isArray(ps.enum) && ps.enum.length) {
      if (ps.enum.some((e) => String(e) === String(v))) out[k] = String(v);
      continue;
    }
    out[k] = v;
  }
  return out;
}
function ocSummarizeSharedModelConfig(picker, btn, metadata, cfg) {
  picker.renderButton(btn, false, false);
  if (btn.style.display === "none") return { visible: false, label: "", summary: "", ariaLabel: "", config: { ...cfg } };
  const props = metadata?.configurationSchema?.properties || {};
  const parts = [];
  for (const [group, onlyChanged] of [["navigation", false], ["speed", true], ["tokens", true]]) {
    for (const [k, ps] of Object.entries(props)) {
      if (ps?.group !== group || !Array.isArray(ps.enum) || !ps.enum.length) continue;
      const val = cfg[k] ?? ps.default;
      if (val === void 0 || (onlyChanged && val === ps.default && parts.length)) break;
      const ix = ps.enum.indexOf(val);
      parts.push(ix >= 0 && ps.enumItemLabels?.[ix] ? String(ps.enumItemLabels[ix]) : String(val));
      break;
    }
  }
  for (const [k, ps] of Object.entries(props)) {
    if (ps?.group === "ocToggle" && (cfg[k] ?? ps.default) === "on") parts.push(String(ps.title || k));
  }
  try {
    for (const p of picker._ocParamProperties?.() ?? []) {
      const shown = picker._ocParamShown?.(p);
      if (shown && (String(p.value ?? "") !== String(p.schema?.default ?? "") || !parts.length)) parts.push(String(shown));
    }
  } catch {}
  const label = String(btn.textContent || "").trim() || parts[0] || "额外配置";
  const summary = parts.length ? parts.slice(0, 4).join(" · ") : label;
  return { visible: true, label, summary, ariaLabel: String(btn.ariaLabel || summary), config: { ...cfg } };
}
function ocModelConfigShared(accessor, opts = {}) {
  const lm = accessor.get(OcLanguageModelsService);
  const actionWidgetService = accessor.get(IActionWidgetService);
  const telemetryService = accessor.get(ITelemetryService);
  const quickInputService = accessor.get(IQuickInputService);
  let fileDialogService;
  try { fileDialogService = accessor.get(OcFileDialogService); } catch {}
  const selected = ocSharedFindModel(ocSharedPickerModels(lm), opts.model);
  if (!selected) return Promise.resolve({ visible: false, label: "", summary: "", ariaLabel: "", config: {} });
  const localConfig = ocCleanSharedModelConfig(selected.metadata, opts.config);
  const win = ocGetActiveWindow();
  const doc = win.document;
  let pendingDialog = Promise.resolve();
  const trackDialog = (p) => {
    const next = Promise.resolve(p).catch(() => void 0);
    pendingDialog = pendingDialog.then(() => next, () => next);
    return p;
  };
  const wrapService = (svc, method, intercept) => svc ? new Proxy(svc, {
    get(target, prop) {
      if (prop === method) return (...args) => intercept(target, ...args);
      const v = target[prop];
      return typeof v === "function" ? v.bind(target) : v;
    }
  }) : void 0;
  const pickerHost = {
    getSelectedModel: () => selected,
    getConfigurationAccess: () => ({
      getModelConfiguration: () => ({ ...localConfig }),
      setModelConfiguration: async (_id, patch) => {
        if (patch && typeof patch === "object") {
          for (const [k, v] of Object.entries(patch)) {
            if (v === void 0) delete localConfig[k];
            else localConfig[k] = v;
          }
        }
      }
    }),
    isDisabled: () => false,
    shouldShowCacheBreakHint: () => false,
    getCacheBreakLearnMoreLink: () => void 0,
    dismissCacheBreakHint: () => {}
  };
  const btn = doc.createElement("button");
  if (opts.action !== "pick") {
    const picker = new OcModelPickerConfiguration(pickerHost, actionWidgetService, telemetryService, quickInputService, fileDialogService);
    return Promise.resolve(ocSummarizeSharedModelConfig(picker, btn, selected.metadata, localConfig));
  }
  ocSharedPickerOpen?.(null);
  const host = doc.querySelector(".monaco-workbench") ?? doc.body;
  const rect = ocSharedPickerAnchor(doc, opts.webviewAnchor);
  const anchor = doc.createElement("div");
  anchor.setAttribute("aria-hidden", "true");
  anchor.style.cssText = `position:fixed;opacity:0;pointer-events:none;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
  host.appendChild(anchor);
  return new Promise((resolve) => {
    let done = false, opened = false, picker;
    const finish = () => {
      if (done) return;
      done = true;
      if (ocSharedPickerOpen === finish) ocSharedPickerOpen = void 0;
      anchor.remove();
      try {
        resolve(picker ? ocSummarizeSharedModelConfig(picker, btn, selected.metadata, localConfig) : { visible: false, label: "", summary: "", ariaLabel: "", config: { ...localConfig } });
      } catch {
        resolve({ visible: false, label: "", summary: "", ariaLabel: "", config: { ...localConfig } });
      }
    };
    ocSharedPickerOpen = () => { try { actionWidgetService.hide?.(); } catch {} finish(); };
    const actionWidgetProxy = wrapService(actionWidgetService, "show", (target, ...args) => {
      opened = true;
      const del = args[3];
      args[3] = {
        ...del,
        onHide: (didCancel) => {
          try { del?.onHide?.(didCancel); } finally {
            queueMicrotask(async () => { try { await pendingDialog; } catch {} finish(); });
          }
        }
      };
      return target.show(...args);
    });
    const quickInputProxy = wrapService(quickInputService, "input", (target, ...args) => trackDialog(target.input(...args)));
    const fileDialogProxy = wrapService(fileDialogService, "showOpenDialog", (target, ...args) => trackDialog(target.showOpenDialog(...args)));
    try {
      picker = new OcModelPickerConfiguration(pickerHost, actionWidgetProxy, telemetryService, quickInputProxy, fileDialogProxy);
      picker.show(anchor);
      if (!opened) finish();
    } catch (err) {
      console.error("[AllDe] allde.chat.modelConfig", err);
      finish();
    }
  });
}
OcCommandsRegistry.registerCommand("allde.chat.modelConfig", (accessor, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  return ocModelConfigShared(accessor, o);
});
// 当前可选的模型：与 Chat 模型列表同一数据源、同一分组规则（ocPickerModelEntries）。子代理窗口显示模型名用；
// 浏览器里的远程网页拿它渲染同一份模型列表实现（oc-model-picker.js）。有 AllDe 提供商时只列 AllDe 的模型（与 Chat 选择器一致）。
OcCommandsRegistry.registerCommand("allde.chat.listModels", (accessor) => {
  const lm = accessor.get(OcLanguageModelsService);
  let models = ocSharedPickerModels(lm);
  let usesAllDe = false;
  try { usesAllDe = lm.getVendors().some((v) => v.vendor === "allde"); } catch {}
  if (usesAllDe) models = models.filter((m) => m.metadata.vendor === "allde");
  return ocPickerModelEntries(lm, models);
});
// AllDe subagent-window-20261218 / subagent-split-20261218: 子代理运行设置（允许使用 / 递归深度 / 并行上限 / 默认模型 / 允许选择模型）的命令接口。
// 界面上只在输入框「子代理」下拉里改（子代理窗口已不再显示运行设置），这两个命令留给扩展 / 网页端等读写同一份设置。
// 读写的是当前对话的子代理选项（对话还没开始时就是新对话默认值），与输入框下拉同一份存储。
function ocSubagentSettingsTarget(accessor) {
  const storage = accessor.get(IStorageService);
  const widget = accessor.get(IChatWidgetService).lastFocusedWidget;
  const resource = widget?.viewModel?.sessionResource;
  const started = !!resource && ocSubagentStarted(widget, resource);
  return { storage, resource, started };
}
OcCommandsRegistry.registerCommand("allde.chat.subagentSettings", (accessor) => {
  const { storage, resource, started } = ocSubagentSettingsTarget(accessor);
  const o = started ? ocGetSubagentOptions(storage, resource) : ocNormalizeSubagentOptions(ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {}));
  return { ...ocNormalizeSubagentOptions(o), scope: started ? "session" : "default" };
});
OcCommandsRegistry.registerCommand("allde.chat.setSubagentSettings", (accessor, patch) => {
  const { storage, resource, started } = ocSubagentSettingsTarget(accessor);
  const cur = started ? ocGetSubagentOptions(storage, resource) : ocNormalizeSubagentOptions(ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {}));
  const next = { ...cur, ...(patch && typeof patch === "object" ? patch : {}) };
  if (!patch?.modelMode && patch && Object.hasOwn(patch, "model")) next.modelMode = patch.model ? "fixed" : "follow";
  const clean = started ? ocSetSubagentOptions(storage, resource, next, false) : ocSetSubagentDraft(storage, next);
  return { ...clean, scope: started ? "session" : "default" };
});
function ocSubagentDepthLabel(depth) {
  return depth === 1 ? `1\uff08${OC_SUBAGENT_TEXT.depthOne}\uff09` : String(depth);
}
function ocSubagentModelName(m) {
  return m ? m.name || m.id : "";
}
function ocSubagentSelectionLabel(o) {
  if (o.model) return ocSubagentModelName(o.model);
  if (o.modelMode === "custom_only") return "仅自定义";
  if (o.modelMode === "custom_and_follow") return "自定义和跟随";
  if (o.modelMode === "auto") return "自选";
  return "跟随";
}
function ocEnsureSubagentStyle(doc) {
  if (!doc || doc.getElementById("oc-subagent-chip-style")) return;
  const style = doc.createElement("style");
  style.id = "oc-subagent-chip-style";
  style.textContent = ".oc-subagent-chip{display:flex;align-items:center;gap:3px;height:22px;padding:0 4px;border-radius:4px;cursor:pointer;font-size:12px;line-height:22px;color:var(--vscode-descriptionForeground);white-space:nowrap;max-width:240px;overflow:hidden;outline-offset:-1px}.oc-subagent-chip:hover,.oc-subagent-chip[aria-expanded=true]{background:var(--vscode-toolbar-hoverBackground);color:var(--vscode-foreground)}.oc-subagent-chip .codicon{font-size:14px}.oc-subagent-chip .codicon-chevron-down{font-size:12px;opacity:.8}.oc-subagent-chip-model{overflow:hidden;text-overflow:ellipsis;max-width:120px;opacity:.85}.oc-subagent-chip.oc-subagent-off{opacity:.7}";
  (doc.head ?? doc.documentElement).appendChild(style);
}
// 输入框工具栏里的「子代理」小按钮：点开下拉菜单（允许使用 / 运行限制 / 模型选择 / 已配置条目启停 / 管理子代理…），不弹确认、不发提示
var OcSubagentOptionsViewItem = class extends BaseActionViewItem {
  constructor(action, delegate, contextMenuService, storageService, quickInputService, commandService, actionWidgetService, instantiationService, languageModelsService) {
    super(void 0, action);
    this.delegate = delegate;
    this.contextMenuService = contextMenuService;
    this.storageService = storageService;
    this.quickInputService = quickInputService;
    this.commandService = commandService;
    this.actionWidgetService = actionWidgetService;
    this.instantiationService = instantiationService;
    this.languageModelsService = languageModelsService;
    const listener = () => { this.refresh(); try { this.ocMenu?.refresh(); } catch {} };
    ocSubagentListeners.add(listener);
    ocSubagentItems.add(this);
    this._register({ dispose: () => { ocSubagentListeners.delete(listener); ocSubagentItems.delete(this); } });
    const widget = delegate?.widget;
    if (widget && typeof widget.onDidChangeViewModel === "function") this._register(widget.onDidChangeViewModel(() => { this.ocMenu?.hide(); this.refresh(); }));
    this._register({ dispose: () => this.ocMenu?.hide() });
  }
  get widget() {
    return this.delegate?.widget;
  }
  sessionResource() {
    try { return this.delegate?.getSessionResource?.(); } catch { return void 0; }
  }
  currentOptions() {
    const resource = this.sessionResource();
    if (resource && ocSubagentStarted(this.widget, resource)) {
      const cur = ocGetSubagentOptions(this.storageService, resource, this.widget);
      if (!cur.stored) ocSetSubagentOptions(this.storageService, resource, cur, false, this.widget);
      return { ...cur, stored: true, started: true };
    }
    try { if (resource) ocDropLegacySubagentEntry(this.storageService, resource); } catch {}
    return { ...ocNormalizeSubagentOptions(ocSubagentReadJson(this.storageService, OC_SUBAGENT_DEFAULT_KEY, {})), stored: false, started: false };
  }
  listModels() {
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    let list = [];
    try { list = this.delegate?.getModels?.() ?? []; } catch {}
    for (const entry of list) {
      const md = entry?.metadata;
      if (!md || typeof md.vendor !== "string" || typeof md.id !== "string" || !md.id) continue;
      const k = `${md.vendor}\u0000${md.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ vendor: md.vendor, id: md.id, name: String(md.name || md.id) });
    }
    return out;
  }
  render(container) {
    container.classList.add("chat-input-picker-item");
    const el = this.element = append(container, $("a.oc-subagent-chip"));
    el.setAttribute("role", "button");
    el.setAttribute("aria-haspopup", "menu");
    el.tabIndex = 0;
    ocEnsureSubagentStyle(el.ownerDocument);
    const open = (e) => { EventHelper.stop(e, true); this.showMenu(el); };
    this._register(addDisposableListener(el, EventType.CLICK, open));
    this._register(addDisposableListener(el, EventType.KEY_DOWN, (e) => { if (e.key === "Enter" || e.key === " ") open(e); }));
    this.refresh();
  }
  refresh() {
    const el = this.element;
    if (!el) return;
    const o = this.currentOptions();
    el.replaceChildren();
    append(el, $("span.codicon.codicon-type-hierarchy-sub"));
    const label = append(el, $("span.oc-subagent-chip-label"));
    // AllDe subagent-window-20261218: 统一叫「子代理」。subagent-split-20261218: 快捷设置（开关 / 深度 / 并行 / 模型）都在下拉里，「子代理」窗口只编辑子代理和模型工具
    label.textContent = o.enabled ? "\u5b50\u4ee3\u7406" : "\u5b50\u4ee3\u7406 \u5173";
    append(el, $("span.codicon.codicon-chevron-down"));
    el.classList.toggle("oc-subagent-off", !o.enabled);
    el.title = o.enabled ? [
      "\u5b50\u4ee3\u7406\uff1a\u5141\u8bb8 Agent \u4f7f\u7528\u5b50\u4ee3\u7406",
      `${OC_SUBAGENT_TEXT.depth}\uff1a${ocSubagentDepthLabel(o.maxDepth)}`,
      `\u540c\u65f6\u8fd0\u884c\u4e0a\u9650\uff1a${o.maxActive ? o.maxActive : "\u4e0d\u9650"}`,
      `子代理模型：${ocSubagentSelectionLabel(o)}`
    ].join("\n") : "\u5b50\u4ee3\u7406\uff1a\u5df2\u5173\u95ed\uff08\u672c\u5bf9\u8bdd\u4e0d\u5411 Agent \u63d0\u4f9b\u5b50\u4ee3\u7406\u5de5\u5177\uff09";
    el.setAttribute("aria-label", label.textContent);
  }
  async askNumber(prompt, current, min) {
    const value2 = await this.quickInputService.input({
      prompt,
      value: current ? String(current) : "",
      validateInput: async (v) => !v.trim() || /^\d{1,6}$/.test(v.trim()) && Number(v.trim()) >= min ? void 0 : `\u8bf7\u8f93\u5165\u4e0d\u5c0f\u4e8e ${min} \u7684\u6574\u6570`
    });
    if (value2 === void 0) return void 0;
    return value2.trim() ? Number(value2.trim()) : 0;
  }
  showMenu(anchor = this.element) {
    void this.showMenuAsync(anchor);
  }
  // AllDe subagent-split-20261218: 子代理的快捷设置全部在这个下拉里（窗口只编辑子代理 / 模型工具）。
  // 模型选择框属于本菜单。只有打开管理窗口、输入自定义数值等一次性操作会离开菜单。
  async loadProfiles() {
    try {
      const list = await this.commandService?.executeCommand("allde.subagentProfiles.list");
      this.ocProfiles = Array.isArray(list) ? list : [];
    } catch {
      this.ocProfiles = this.ocProfiles ?? [];
    }
    return this.ocProfiles;
  }
  setOptions(patch) {
    const resource = this.sessionResource();
    const o = this.currentOptions();
    return o.started ? ocSetSubagentOptions(this.storageService, resource, { ...o, ...patch }, false, this.widget) : ocSetSubagentDraft(this.storageService, { ...o, ...patch });
  }
  availableModels() {
    try { return ocSharedPickerModels(this.languageModelsService).map(ocSharedModelRef).filter(Boolean); } catch { return []; }
  }
  async pickDefaultModel(anchor, signal) {
    if (anchor.getAttribute("aria-expanded") === "true") { ocSharedPickerOpen?.(null); return; }
    const o = this.currentOptions();
    const hasAgents = this.ocProfiles?.some((p) => p.kind === "agent" && ocProfileEnabled(p, o.profileEnabled));
    const picked = await ocPickModelShared(this.instantiationService, this.languageModelsService, {
      anchor, signal,
      current: o.model ?? void 0,
      title: OC_SUBAGENT_TEXT.modelTitle,
      extras: [
        { key: "follow", label: "跟随", badge: "当前模型", description: "仅使用通用子代理，模型跟随当前发起任务的模型" },
        { key: "custom_only", label: "仅自定义", badge: hasAgents ? "仅限已配置" : "暂无配置", description: "仅允许调用「子代理」窗口中已启用的自定义子代理，按各自配置的模型运行" },
        { key: "custom_and_follow", label: "自定义和跟随", badge: hasAgents ? "自定义 + 跟随" : "跟随当前", description: "既可调用自定义子代理（用其配置的模型），也可创建跟随当前模型的通用子代理" },
        { key: "auto", label: "自选", badge: "全部模型可选", description: "包含自定义子代理与跟随子代理，并允许主模型从所有可用模型中自选子代理模型" }
      ],
      extraSelected: o.model ? void 0 : o.modelMode
    });
    if (!picked || signal.aborted) return;
    if (OC_SUBAGENT_MODEL_MODES.has(picked.extra)) this.setOptions({ modelMode: picked.extra, model: null, modelConfig: {}, modelConfigSummary: "" });
    else if (picked.vendor && picked.id) {
      const ref = ocSubagentModelRef(picked);
      const prev = this.currentOptions().model;
      const sameModel = prev && prev.vendor === ref.vendor && prev.id === ref.id;
      let nextCfg = sameModel ? this.currentOptions().modelConfig : {};
      let nextSum = sameModel ? this.currentOptions().modelConfigSummary : "";
      try {
        const info = await this.commandService.executeCommand("allde.chat.modelConfig", { action: "inspect", model: ref, config: nextCfg });
        if (info?.visible) { nextCfg = info.config || {}; nextSum = info.summary || info.label || ""; }
      } catch {}
      this.setOptions({ modelMode: "fixed", model: ref, modelConfig: nextCfg, modelConfigSummary: nextSum });
    }
    if (!signal.aborted) this.actionWidgetService.focusItemById("allde.subagents.model");
  }
  async pickDefaultModelConfig(anchor, signal) {
    const o = this.currentOptions();
    if (!o.model) return;
    const doc = anchor?.ownerDocument;
    const r = anchor?.getBoundingClientRect?.();
    const win = doc?.defaultView;
    const webviewAnchor = r && win ? { left: r.left / win.innerWidth, right: r.right / win.innerWidth, top: r.top / win.innerHeight, bottom: r.bottom / win.innerHeight } : void 0;
    try {
      const info = await this.commandService.executeCommand("allde.chat.modelConfig", { action: "pick", model: o.model, config: o.modelConfig, webviewAnchor });
      if (!signal.aborted && info && typeof info === "object") {
        this.setOptions({ modelConfig: info.config || {}, modelConfigSummary: info.visible ? (info.summary || info.label || "") : "" });
      }
    } catch {}
  }
  async pickTool(anchor, signal, id, key, label, profiles, selectedKey) {
    if (anchor.getAttribute("aria-expanded") === "true") { ocSharedPickerOpen?.(null); return; }
    const toolItems = [{ key: "none", label: "无", description: "使用当前模型自身的能力" }];
    for (const p of profiles) {
      const name = p.displayName || p.name;
      const duplicate = profiles.some((other) => other.id !== p.id && (other.displayName || other.name) === name);
      toolItems.push({
        key: `profile:${p.id}`, label: duplicate ? `${name} · ${p.name}` : name,
        description: p.description, badge: p.modelName || "跟随对话", alias: p.name
      });
    }
    const picked = await ocPickModelShared(this.instantiationService, this.languageModelsService, {
      title: `${label} · 选择工具`, anchor, signal, toolItems, extraSelected: selectedKey
    });
    if (signal.aborted) return;
    if (picked && toolItems.some((item) => item.key === picked.extra)) {
      const { toolRoutes, profileEnabled } = this.currentOptions();
      // 弹层打开期间配置可能已被停用、删除或改为其他类型。
      if (picked.extra === "none" || this.ocProfiles?.some((p) => p.kind === "tool" && p.toolKey === key && `profile:${p.id}` === picked.extra && ocProfileEnabled(p, profileEnabled))) {
        this.setOptions({ toolRoutes: { ...toolRoutes, [key]: picked.extra } });
      }
    }
    if (!signal.aborted) this.actionWidgetService.focusItemById(id);
  }
  toolActions(profiles, { toolRoutes: routes, profileEnabled }, signal) {
    const groups = new Map();
    for (const p of profiles) {
      if (p.kind !== "tool" || !p.toolKey || !ocProfileEnabled(p, profileEnabled)) continue;
      if (!groups.has(p.toolKey)) groups.set(p.toolKey, []);
      groups.get(p.toolKey).push(p);
    }
    const actions = [];
    for (const [key, items] of groups) {
      const id = `allde.subagents.tool.${key}`;
      const route = routes[key];
      const selected = items.find((p) => route === `profile:${p.id}` || route?.vendor && p.model?.vendor === route.vendor && p.model.id === route.id) ?? items[0];
      const selectedKey = route === "none" ? "none" : `profile:${selected.id}`;
      const toolName = selected.displayName || selected.name;
      const label = selected.toolKind === "custom" ? toolName : selected.toolLabel;
      const value = route === "none" ? "无" : selected.toolKind === "custom" ? "已选用" : toolName;
      const tooltip = route === "none" ? `${label}：使用当前模型自身的能力` : [`工具：${toolName}`, `模型：${selected.modelName || "跟随对话"}`, selected.description].filter(Boolean).join("\n");
      actions.push(Object.assign(toAction({ id, label, tooltip, run: () => void 0 }), {
        ocValue: value, ocKeepOpen: true, ocSelect: (row) => this.pickTool(row, signal, id, key, label, items, selectedKey)
      }));
    }
    return actions;
  }
  buildActions(signal) {
    const o = this.currentOptions();
    const set = (patch) => this.setOptions(patch);
    const sw = (action) => Object.assign(action, { ocSwitch: true });
    const header = (id, label) => toAction({ id, label, enabled: false, run: () => void 0 });
    const same = (a, b) => !!a && !!b && a.vendor === b.vendor && a.id === b.id;
    // 运行限制
    const depthItems = OC_SUBAGENT_DEPTH_CHOICES.map((n) => toAction({ id: `allde.subagents.depth.${n}`, label: ocSubagentDepthLabel(n), tooltip: OC_SUBAGENT_TEXT.depthHelp, checked: o.maxDepth === n, run: () => set({ maxDepth: n }) }));
    if (!OC_SUBAGENT_DEPTH_CHOICES.includes(o.maxDepth)) depthItems.push(toAction({ id: "allde.subagents.depth.current", label: String(o.maxDepth), checked: true, run: () => void 0 }));
    depthItems.push(new Separator(), toAction({ id: "allde.subagents.depth.custom", label: "\u81ea\u5b9a\u4e49\u2026", run: async () => {
      const n = await this.askNumber(`${OC_SUBAGENT_TEXT.depth}\uff08${OC_SUBAGENT_TEXT.depthHelp}1 = ${OC_SUBAGENT_TEXT.depthOne}\uff1b\u7559\u7a7a = 1\uff09`, this.currentOptions().maxDepth, 1);
      if (n !== void 0) set({ maxDepth: n || 1 });
    } }));
    const maxItems = [
      toAction({ id: "allde.subagents.max.none", label: "\u4e0d\u9650", tooltip: OC_SUBAGENT_TEXT.capacityHelp, checked: !o.maxActive, run: () => set({ maxActive: 0 }) }),
      ...OC_SUBAGENT_MAX_CHOICES.map((n) => toAction({ id: `allde.subagents.max.${n}`, label: `${n} \u4e2a`, tooltip: OC_SUBAGENT_TEXT.capacityHelp, checked: o.maxActive === n, run: () => set({ maxActive: n }) }))
    ];
    if (o.maxActive && !OC_SUBAGENT_MAX_CHOICES.includes(o.maxActive)) maxItems.push(toAction({ id: "allde.subagents.max.current", label: `${o.maxActive} \u4e2a`, checked: true, run: () => void 0 }));
    maxItems.push(new Separator(), toAction({ id: "allde.subagents.max.custom", label: "\u81ea\u5b9a\u4e49\u2026", run: async () => {
      const n = await this.askNumber(`\u540c\u65f6\u8fd0\u884c\u4e0a\u9650\uff08${OC_SUBAGENT_TEXT.capacityHelp}\u7559\u7a7a = \u4e0d\u9650\uff09`, this.currentOptions().maxActive, 1);
      if (n !== void 0) set({ maxActive: n });
    } }));
    // 模型选择
    const missing = o.model && !this.availableModels().some((m) => same(m, o.model));
    const modelName = ocSubagentSelectionLabel(o) + (missing ? `（${OC_SUBAGENT_TEXT.unavailable}）` : "");
    const modelSelect = Object.assign(toAction({ id: "allde.subagents.model", label: OC_SUBAGENT_TEXT.modelTitle,
      tooltip: `${modelName}\n跟随 / 仅自定义 / 自定义和跟随 / 自选（含全部可用模型），或直接指定某一个模型`, run: () => void 0
    }), { ocValue: modelName, ocKeepOpen: true, ocSelect: (row) => this.pickDefaultModel(row, signal) });
    const selectedFixedEntry = o.model ? ocSharedFindModel(ocSharedPickerModels(this.languageModelsService), o.model) : void 0;
    const fixedSchemaProps = selectedFixedEntry?.metadata?.configurationSchema?.properties;
    const hasFixedCfg = !!(fixedSchemaProps && Object.keys(fixedSchemaProps).length);
    const modelCfgAction = o.model && hasFixedCfg ? Object.assign(toAction({
      id: "allde.subagents.modelConfig",
      label: "子代理模型配置",
      tooltip: "与对话输入栏相同：设置该子代理模型的思考强度与额外配置",
      run: () => void 0
    }), { ocValue: o.modelConfigSummary || "默认", ocKeepOpen: true, ocSelect: (row) => this.pickDefaultModelConfig(row, signal) }) : null;
    // 与递归深度、模型共用默认值和会话快照；不从快捷菜单写全局配置文件。
    const profiles = Array.isArray(this.ocProfiles) ? this.ocProfiles : [];
    const toolItems = this.toolActions(profiles, o, signal);
    const kindText = (p) => p.kind === "tool" ? p.toolLabel || "工具" : "子代理";
    const scope = o.started ? "仅当前对话" : "新对话默认设置";
    const profileItems = profiles.map((p) => {
      const checked = ocProfileEnabled(p, o.profileEnabled);
      const globalOn = p.enabled !== false;
      return sw(toAction({
        id: `allde.subagents.profile.${p.id}`,
        label: `${p.displayName || p.name}（${kindText(p)}）`,
        tooltip: [scope, `全局：${globalOn ? "开启" : "关闭"}`, p.description, `模型：${p.modelName || "跟随对话"}`].filter(Boolean).join("\n"),
        checked,
        run: () => {
          if (signal.aborted) return;
          const nextEnabled = !checked;
          const profileEnabled = { ...this.currentOptions().profileEnabled };
          if (nextEnabled === globalOn) delete profileEnabled[p.id];
          else profileEnabled[p.id] = nextEnabled;
          set({ profileEnabled });
        }
      }));
    });
    return [
      header("allde.subagents.scope", scope),
      sw(toAction({ id: "allde.subagents.enabled", label: "\u5141\u8bb8\u4f7f\u7528\u5b50\u4ee3\u7406", tooltip: "\u5173\u95ed\u540e\u672c\u5bf9\u8bdd\u4e0d\u518d\u5411 Agent \u63d0\u4f9b\u521b\u5efa\u5b50\u4ee3\u7406\u7684\u5de5\u5177\uff08\u5df2\u914d\u7f6e\u7684\u6a21\u578b\u5de5\u5177\u4e0d\u53d7\u5f71\u54cd\uff09", checked: o.enabled, run: () => set({ enabled: !this.currentOptions().enabled }) })),
      Object.assign(new SubmenuAction("allde.subagents.depth", OC_SUBAGENT_TEXT.depth, depthItems), { ocValue: String(o.maxDepth) }),
      Object.assign(new SubmenuAction("allde.subagents.max", "同时运行上限", maxItems), { ocValue: o.maxActive ? `${o.maxActive} 个` : "不限" }),
      modelSelect,
      ...(modelCfgAction ? [modelCfgAction] : []),
      new Separator(),
      ...(toolItems.length ? [header("allde.subagents.toolsHeader", "模型工具"), ...toolItems, new Separator()] : []),
      ...(profileItems.length ? [new SubmenuAction("allde.subagents.profiles", "配置", profileItems)] : []),
      toAction({ id: "allde.subagents.manage", label: "\u7ba1\u7406\u5b50\u4ee3\u7406\u2026", run: () => { void this.commandService?.executeCommand("allde.manageSubagents"); } })
    ];
  }
  async showMenuAsync(anchor = this.element) {
    if (!anchor) return;
    await this.loadProfiles();
    if (!anchor.isConnected) anchor = this.element?.isConnected ? this.element : void 0;
    if (!anchor) return;
    anchor.setAttribute?.("aria-expanded", "true");
    const lifetime = new AbortController();
    const menuWidth = Math.min(288, Math.max(0, anchor.ownerDocument.defaultView.innerWidth - 24));
    this.ocMenu = showKeepOpenActionMenu(this.actionWidgetService, {
      user: "AllDeSubagentMenu",
      anchor,
      getActions: () => this.buildActions(lifetime.signal),
      onHide: () => {
        lifetime.abort();
        this.ocMenu = void 0;
        anchor.setAttribute?.("aria-expanded", "false");
      },
      listOptions: { className: "oc-keep-open-menu oc-subagent-menu", minVisibleRows: 12, minWidth: menuWidth, maxWidth: menuWidth }
    });
  }
};
OcSubagentOptionsViewItem = __decorateClass([
  __decorateParam(2, IContextMenuService),
  __decorateParam(3, IStorageService),
  __decorateParam(4, IQuickInputService),
  __decorateParam(5, OcCommandService),
  __decorateParam(6, IActionWidgetService),
  __decorateParam(7, IInstantiationService),
  __decorateParam(8, OcLanguageModelsService)
], OcSubagentOptionsViewItem);
var OcSubagentOptionsAction = class _OcSubagentOptionsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeSubagents";
  }
  constructor() {
    super({
      id: _OcSubagentOptionsAction.ID,
      title: { value: "\u5b50\u4ee3\u7406", original: "Subagents" },
      icon: Codicon.typeHierarchySub ?? Codicon.organization ?? Codicon.settingsCompact,
      f1: false,
      category: CHAT_CATEGORY,
      menu: [{
        when: ContextKeyExpr.and(
          ChatContextKeys.lockedToCodingAgent.negate(),
          ContextKeyExpr.has("alldeInCollabChat").negate(),
          ContextKeyExpr.equals(ChatContextKeys.location.key, "panel" /* Chat */)
        ),
        id: MenuId.ChatInput,
        group: "navigation",
        order: 4
      }]
    });
  }
  run(accessor, context2) {
    const widget = context2?.widget ?? accessor.get(IChatWidgetService).lastFocusedWidget;
    const items = [...ocSubagentItems].filter((item2) => item2.element?.isConnected);
    (items.find((item2) => item2.widget === widget) ?? items[0])?.showMenu();
  }
};

function registerChatToolActions() {
  const store = new DisposableStore();
  store.add(registerAction2(AcceptToolConfirmation));
  store.add(registerAction2(SkipToolConfirmation));
  store.add(registerAction2(ConfigureToolsAction));
  store.add(registerAction2(ConfigureCommandsAction));
  store.add(registerAction2(ConfigureSkillsAction));
  store.add(registerAction2(ConfigurePluginsAction));
  store.add(registerAction2(ConfigureProvidersAction));
  store.add(registerAction2(ConfigureSubagentsAction));
  store.add(registerAction2(ConfigureSoftwareAction));
  store.add(registerAction2(ConfigureThemesAction));
  store.add(registerAction2(ConfigureMarketAction));
  store.add(registerAction2(OpenMemoryLibraryAction));
  store.add(registerAction2(ToggleAiTitleAction));
  store.add(registerAction2(OcSubagentOptionsAction));
  return store;
}
export { registerChatToolActions, AcceptToolConfirmationActionId, SkipToolConfirmationActionId, AcceptToolPostConfirmationActionId, SkipToolPostConfirmationActionId, ToolConfirmationAction, AcceptToolConfirmation, SkipToolConfirmation, ConfigureToolsAction, ConfigureCommandsAction, ConfigureSubagentsAction, OcSubagentOptionsAction, OcSubagentOptionsViewItem, ocPickModelShared, ocSharedPickerModels };

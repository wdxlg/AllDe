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
import { $, EventHelper, EventType, addDisposableListener, append } from "./module-0075.mjs";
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

// OpenCode gear-menu-unify: 删除 Chat 输入框「⋯」按钮，将工具 / 指令 / Skill / 插件 / 模型提供商统一放入全局齿轮菜单（与主题同组）
var OcChatInputMoreMenu = new MenuId("OpenCodeChatInputMore");
var OcPageToggleRetiredMenu = new MenuId("OpenCodePageToggleRetired");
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
    // OpenCode: 工具配置改为独立窗口（不再使用顶部快速选择框）
    return accessor.get(OcCommandService).executeCommand("opencode.manageTools");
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

// OpenCode gear-menu-unify: 齿轮菜单「指令」，打开自定义指令窗口（opencode.manageCommands）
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
    return accessor.get(OcCommandService).executeCommand("opencode.manageCommands");
  }
};

// OpenCode gear-menu-unify: 齿轮菜单「Skill」，打开 opencode.manageSkills
var ConfigureSkillsAction = class _ConfigureSkillsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeSkills";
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
    return accessor.get(OcCommandService).executeCommand("opencode.manageSkills");
  }
};
// OpenCode market-step01: 「市场…」按钮，打开 opencode.openMarket（在线下载 Skill、插件、MCP、扩展、主题）
var ConfigureMarketAction = class _ConfigureMarketAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeMarket";
  }
  constructor() {
    super({
      id: _ConfigureMarketAction.ID,
      title: { value: "市场", original: "Market" },
      icon: Codicon.cloudDownload ?? Codicon.package ?? Codicon.extensions,
      f1: true,
      category: CHAT_CATEGORY,
      // OpenCode titlebar-step01: 放到对话视图右上角的按钮行
      menu: [{
        when: ContextKeyExpr.equals("view", OcMarketChatViewId),
        // OpenCode page-toggle: 标题栏按钮改由 opencode.pageToggle.* 提供
        id: OcPageToggleRetiredMenu,
        group: "navigation",
        order: 8
      }]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("opencode.openMarket");
  }
};
// OpenCode memory-step01: 对话视图右上角「记忆库」按钮，打开 opencode.openMemory（管理记忆、复制接班提示词）
var OpenMemoryLibraryAction = class _OpenMemoryLibraryAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeMemory";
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
        // OpenCode page-toggle: 标题栏按钮改由 opencode.pageToggle.* 提供
        id: OcPageToggleRetiredMenu,
        group: "navigation",
        order: 9
      }]
    });
  }
  async run(accessor) {
    return accessor.get(OcCommandService).executeCommand("opencode.openMemory");
  }
};
// OpenCode gear-menu-unify: 齿轮菜单「插件」，打开 opencode.managePlugins
var ConfigurePluginsAction = class _ConfigurePluginsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodePlugins";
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
    return accessor.get(OcCommandService).executeCommand("opencode.managePlugins");
  }
};
// OpenCode gear-menu-unify: 齿轮菜单「模型提供商」，打开 opencode.manageProviders
var ConfigureProvidersAction = class _ConfigureProvidersAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeProviders";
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
    return accessor.get(OcCommandService).executeCommand("opencode.manageProviders");
  }
};
// OpenCode theme-selector-v1: 「主题」（齿轮菜单已由 SelectColorThemeCommandId order 7 提供，此处仅保留命令面板入口避免重复）
var ConfigureThemesAction = class _ConfigureThemesAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeThemes";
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
    return accessor.get(OcCommandService).executeCommand("opencode.manageThemes");
  }
};

// OpenCode: 「AI 命名」开关，放在「对话」列表工具栏（刷新/搜索/筛选一行）；开启时图标变实心并显示蓝色；开启时按钮高亮（toggled），对话名由 AI 生成
// OpenCode ai-title-smooth: 不再用 toggled/context key（每次切换都会让工具栏重建按钮 DOM，连点时点击被吞、看起来有延迟）。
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
        if (!e.affectsConfiguration("opencode.chat.aiTitle") || ocAiTitleWriteTimer) return;
        globalThis.__ocAiTitleState = configurationService.getValue("opencode.chat.aiTitle") === true;
        ocAiTitleSetDom(globalThis.__ocAiTitleState);
      });
    }
    const current = typeof globalThis.__ocAiTitleState === "boolean" ? globalThis.__ocAiTitleState : configurationService.getValue("opencode.chat.aiTitle") === true;
    const next = !current;
    globalThis.__ocAiTitleState = next;
    ocAiTitleSetDom(next);
    // 连点只写最后一次的结果
    clearTimeout(ocAiTitleWriteTimer);
    ocAiTitleWriteTimer = setTimeout(() => {
      const value = globalThis.__ocAiTitleState === true;
      configurationService.updateValue("opencode.chat.aiTitle", value, 2).then(void 0, () => {
        globalThis.__ocAiTitleState = configurationService.getValue("opencode.chat.aiTitle") === true;
        ocAiTitleSetDom(globalThis.__ocAiTitleState);
      }).finally(() => { ocAiTitleWriteTimer = void 0; });
    }, 400);
  }
};

// OpenCode dsh-subagents（原 chat-subagent-opts）: 对话输入区「子智能体」选项（按对话保存），选项与 DeepSeek Harness「子智能体」设置一致：
// 运行限制：最大递归深度（dsh 默认 1 = 仅允许主 Agent 创建子智能体）、子智能体并行数量上限（同一主 Agent 下所有层级同时运行的总数；不限 = 默认）；
// 模型选择：子智能体模型（默认 = 与当前对话模型相同）、允许 Agent 为子智能体选择模型 + Agent 可选择的模型；另有用户要的总开关「允许创建子智能体」。
// 应用级存储 opencode.chat.subagentOptions = { [sessionResource]: { enabled, maxDepth, maxActive, model, allowModelChoice, allowedModels, updated } }；
// opencode.chat.subagentOptionsDefault = 上次改动的选项，作为新对话的默认值（与模型选择记住上次所选一致）。
// 扩展每次请求开始时调用 opencode.chat.sessionSubagentOptions 读取并在 agent-host 里执行。
const OC_SUBAGENT_OPTS_KEY = "opencode.chat.subagentOptions";
const OC_SUBAGENT_DEFAULT_KEY = "opencode.chat.subagentOptionsDefault";
const OC_SUBAGENT_DEPTH_CHOICES = [1, 2, 3, 4, 5];
const OC_SUBAGENT_MAX_CHOICES = [1, 2, 3, 4, 5, 6, 8, 10, 16];
// dsh ui-settings-subagent locales.ts（zh）原文
const OC_SUBAGENT_TEXT = {
  depth: "\u6700\u5927\u9012\u5f52\u6df1\u5ea6",
  depthHelp: "\u9650\u5236 Agent \u521b\u5efa\u5b50\u667a\u80fd\u4f53\u7684\u9012\u5f52\u5c42\u7ea7\u3002",
  depthOne: "\u4ec5\u5141\u8bb8\u4e3b Agent \u521b\u5efa\u5b50\u667a\u80fd\u4f53",
  depthZero: "\u7981\u7528\u5b50\u667a\u80fd\u4f53",
  maxActive: "\u5b50\u667a\u80fd\u4f53\u5e76\u884c\u6570\u91cf\u4e0a\u9650",
  capacityHelp: "\u540c\u4e00\u4e3b Agent \u4e0b\uff0c\u6240\u6709\u9012\u5f52\u5c42\u7ea7\u540c\u65f6\u5b58\u6d3b\u7684\u5b50\u667a\u80fd\u4f53\u603b\u6570\uff0c\u4e3b Agent \u4e0d\u8ba1\u5165\u3002\u8fbe\u5230\u4e0a\u9650\u65f6\uff0c\u65b0\u7684\u542f\u52a8\u8bf7\u6c42\u4f1a\u88ab\u62d2\u7edd\u3002",
  limitsTitle: "\u8fd0\u884c\u9650\u5236",
  modelTitle: "\u6a21\u578b\u9009\u62e9",
  toggle: "\u5141\u8bb8 Agent \u4e3a\u5b50\u667a\u80fd\u4f53\u9009\u62e9\u6a21\u578b",
  choose: "\u5f00\u542f\u540e\uff0cAgent \u53ef\u4ee5\u4ece\u4e0b\u65b9\u6388\u6743\u6a21\u578b\u4e2d\uff0c\u4e3a\u6bcf\u4e2a\u5b50\u667a\u80fd\u4f53\u9009\u62e9\u63d0\u4f9b\u65b9\u3001\u6a21\u578b\u548c\u63a8\u7406\u5f3a\u5ea6\u3002",
  off: "\u5173\u95ed\u540e\uff0c\u5b50\u667a\u80fd\u4f53\u4f7f\u7528\u914d\u7f6e\u7684\u9ed8\u8ba4\u6a21\u578b\u6216\u7ee7\u627f\u7236 Agent \u7684\u6a21\u578b\uff1b\u5df2\u9009\u6a21\u578b\u4f1a\u4fdd\u7559\u3002",
  allowed: "Agent \u53ef\u9009\u62e9\u7684\u6a21\u578b",
  unavailable: "\u5f53\u524d\u4e0d\u53ef\u7528",
  unavailableGroup: "\u5df2\u4fdd\u5b58\u4f46\u5f53\u524d\u4e0d\u53ef\u7528",
  required: "\u4fdd\u5b58\u524d\u8bf7\u81f3\u5c11\u9009\u62e9\u4e00\u4e2a\u6a21\u578b\u3002",
  empty: "\u5f53\u524d\u6ca1\u6709\u6a21\u578b\u63d0\u4f9b\u65b9\u516c\u5e03\u6a21\u578b\u3002"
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
function ocNormalizeSubagentOptions(value) {
  const v = value && typeof value === "object" ? value : {};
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
    model: ocSubagentModelRef(v.model),
    allowModelChoice: v.allowModelChoice === true,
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
function ocGetSubagentOptions(storage, resource) {
  const key = ocSubagentKey(resource);
  const stored = key ? ocSubagentMap(storage)[key] : void 0;
  return { ...ocNormalizeSubagentOptions(stored ?? ocSubagentReadJson(storage, OC_SUBAGENT_DEFAULT_KEY, {})), stored: Boolean(stored) };
}
function ocSetSubagentOptions(storage, resource, options3, remember = true) {
  const key = ocSubagentKey(resource);
  const clean = ocNormalizeSubagentOptions(options3);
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
// 有消息的对话只改它自己（不再顺带改默认值）；旧对话第一次打开时把当时的默认值固定进去。
function ocSubagentStarted(widget, resource) {
  try {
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
OcCommandsRegistry.registerCommand("opencode.chat.sessionSubagentOptions", (accessor, arg) => {
  const storage = accessor.get(IStorageService);
  const resource = arg ? typeof arg === "string" ? arg : arg.sessionResource ?? arg : accessor.get(IChatWidgetService).lastFocusedWidget?.viewModel?.sessionResource;
  const current = ocGetSubagentOptions(storage, resource);
  // 第一次发送时把（新对话的）默认值固定到这个对话上；之后在别的对话改选项不会影响它
  if (resource && !current.stored) ocSetSubagentOptions(storage, resource, current, false);
  return { enabled: current.enabled, maxDepth: current.maxDepth, maxActive: current.maxActive, model: current.model, allowModelChoice: current.allowModelChoice, allowedModels: current.allowedModels, sessionResource: ocSubagentKey(resource) };
});
function ocSubagentDepthLabel(depth) {
  return depth === 1 ? `1\uff08${OC_SUBAGENT_TEXT.depthOne}\uff09` : String(depth);
}
function ocSubagentModelName(m) {
  return m ? m.name || m.id : "";
}
function ocEnsureSubagentStyle(doc) {
  if (!doc || doc.getElementById("oc-subagent-chip-style")) return;
  const style = doc.createElement("style");
  style.id = "oc-subagent-chip-style";
  style.textContent = ".oc-subagent-chip{display:flex;align-items:center;gap:3px;height:22px;padding:0 4px;border-radius:4px;cursor:pointer;font-size:12px;line-height:22px;color:var(--vscode-descriptionForeground);white-space:nowrap;max-width:240px;overflow:hidden;outline-offset:-1px}.oc-subagent-chip:hover,.oc-subagent-chip[aria-expanded=true]{background:var(--vscode-toolbar-hoverBackground);color:var(--vscode-foreground)}.oc-subagent-chip .codicon{font-size:14px}.oc-subagent-chip .codicon-chevron-down{font-size:12px;opacity:.8}.oc-subagent-chip-model{overflow:hidden;text-overflow:ellipsis;max-width:120px;opacity:.85}.oc-subagent-chip.oc-subagent-off{opacity:.7}";
  (doc.head ?? doc.documentElement).appendChild(style);
}
// 输入框工具栏里的「子智能体」小按钮：点开下拉菜单（开关 / 运行限制 / 模型选择），不弹确认、不发提示
var OcSubagentOptionsViewItem = class extends BaseActionViewItem {
  constructor(action, delegate, contextMenuService, storageService, quickInputService) {
    super(void 0, action);
    this.delegate = delegate;
    this.contextMenuService = contextMenuService;
    this.storageService = storageService;
    this.quickInputService = quickInputService;
    const listener = () => this.refresh();
    ocSubagentListeners.add(listener);
    ocSubagentItems.add(this);
    this._register({ dispose: () => { ocSubagentListeners.delete(listener); ocSubagentItems.delete(this); } });
    const widget = delegate?.widget;
    if (widget && typeof widget.onDidChangeViewModel === "function") this._register(widget.onDidChangeViewModel(() => this.refresh()));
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
      const cur = ocGetSubagentOptions(this.storageService, resource);
      if (!cur.stored) ocSetSubagentOptions(this.storageService, resource, cur, false);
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
    label.textContent = !o.enabled ? "\u5b50\u667a\u80fd\u4f53 \u5173" : o.maxActive ? `\u5b50\u667a\u80fd\u4f53 \u2264${o.maxActive}` : "\u5b50\u667a\u80fd\u4f53";
    if (o.enabled && o.model) append(el, $("span.oc-subagent-chip-model")).textContent = ocSubagentModelName(o.model);
    append(el, $("span.codicon.codicon-chevron-down"));
    el.classList.toggle("oc-subagent-off", !o.enabled);
    el.title = o.enabled ? [
      "\u5b50\u667a\u80fd\u4f53\uff1a\u5141\u8bb8 Agent \u521b\u5efa\u5b50\u667a\u80fd\u4f53",
      `${OC_SUBAGENT_TEXT.depth}\uff1a${ocSubagentDepthLabel(o.maxDepth)}`,
      `${OC_SUBAGENT_TEXT.maxActive}\uff1a${o.maxActive ? o.maxActive : "\u4e0d\u9650"}`,
      `\u5b50\u667a\u80fd\u4f53\u6a21\u578b\uff1a${o.model ? ocSubagentModelName(o.model) : "\u9ed8\u8ba4\uff08\u4e0e\u5f53\u524d\u5bf9\u8bdd\u6a21\u578b\u76f8\u540c\uff09"}`,
      `${OC_SUBAGENT_TEXT.toggle}\uff1a${o.allowModelChoice ? `\u5f00\uff08${o.allowedModels.length} \u4e2a\u6a21\u578b\uff09` : "\u5173"}`
    ].join("\n") : `\u5b50\u667a\u80fd\u4f53\uff1a\u5df2\u5173\u95ed\uff08${OC_SUBAGENT_TEXT.depthZero}\uff0c\u4e0d\u5411 Agent \u63d0\u4f9b\u521b\u5efa\u5b50\u667a\u80fd\u4f53\u7684\u5de5\u5177\uff09`;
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
    if (!anchor) return;
    const resource = this.sessionResource();
    const o = this.currentOptions();
    const set = (patch) => o.started ? ocSetSubagentOptions(this.storageService, resource, { ...o, ...patch }, false) : ocSetSubagentDraft(this.storageService, { ...o, ...patch });
    const models = this.listModels();
    const header = (id, label) => toAction({ id, label, enabled: false, run: () => void 0 });
    // 运行限制
    const depthItems = OC_SUBAGENT_DEPTH_CHOICES.map((n) => toAction({ id: `opencode.subagents.depth.${n}`, label: ocSubagentDepthLabel(n), tooltip: OC_SUBAGENT_TEXT.depthHelp, checked: o.maxDepth === n, run: () => set({ maxDepth: n }) }));
    if (!OC_SUBAGENT_DEPTH_CHOICES.includes(o.maxDepth)) depthItems.push(toAction({ id: "opencode.subagents.depth.current", label: String(o.maxDepth), checked: true, run: () => void 0 }));
    depthItems.push(new Separator(), toAction({ id: "opencode.subagents.depth.custom", label: "\u81ea\u5b9a\u4e49\u2026", run: async () => {
      const n = await this.askNumber(`${OC_SUBAGENT_TEXT.depth}\uff08${OC_SUBAGENT_TEXT.depthHelp}1 = ${OC_SUBAGENT_TEXT.depthOne}\uff1b\u7559\u7a7a = 1\uff09`, o.maxDepth, 1);
      if (n !== void 0) set({ maxDepth: n || 1 });
    } }));
    const maxItems = [
      toAction({ id: "opencode.subagents.max.none", label: "\u4e0d\u9650", tooltip: OC_SUBAGENT_TEXT.capacityHelp, checked: !o.maxActive, run: () => set({ maxActive: 0 }) }),
      ...OC_SUBAGENT_MAX_CHOICES.map((n) => toAction({ id: `opencode.subagents.max.${n}`, label: `${n} \u4e2a`, tooltip: OC_SUBAGENT_TEXT.capacityHelp, checked: o.maxActive === n, run: () => set({ maxActive: n }) }))
    ];
    if (o.maxActive && !OC_SUBAGENT_MAX_CHOICES.includes(o.maxActive)) maxItems.push(toAction({ id: "opencode.subagents.max.current", label: `${o.maxActive} \u4e2a`, checked: true, run: () => void 0 }));
    maxItems.push(new Separator(), toAction({ id: "opencode.subagents.max.custom", label: "\u81ea\u5b9a\u4e49\u2026", run: async () => {
      const n = await this.askNumber(`${OC_SUBAGENT_TEXT.maxActive}\uff08${OC_SUBAGENT_TEXT.capacityHelp}\u7559\u7a7a = \u4e0d\u9650\uff09`, o.maxActive, 1);
      if (n !== void 0) set({ maxActive: n });
    } }));
    // 模型选择
    const sameModel = (a, b) => !!a && !!b && a.vendor === b.vendor && a.id === b.id;
    const modelItems = [toAction({ id: "opencode.subagents.model.default", label: "\u9ed8\u8ba4\uff08\u4e0e\u5f53\u524d\u5bf9\u8bdd\u6a21\u578b\u76f8\u540c\uff09", checked: !o.model, run: () => set({ model: null }) })];
    if (o.model && !models.some((m) => sameModel(m, o.model))) modelItems.push(toAction({ id: "opencode.subagents.model.missing", label: `${ocSubagentModelName(o.model)}\uff08${OC_SUBAGENT_TEXT.unavailable}\uff09`, checked: true, run: () => void 0 }));
    if (models.length) modelItems.push(new Separator(), ...models.map((m, i) => toAction({ id: `opencode.subagents.model.${i}`, label: m.name, tooltip: `${m.vendor} \u00b7 ${m.id}`, checked: sameModel(m, o.model), run: () => set({ model: { vendor: m.vendor, id: m.id, name: m.name } }) })));
    const isAllowed = (m) => o.allowedModels.some((x) => sameModel(x, m));
    const toggleAllowed = (m) => set({ allowedModels: isAllowed(m) ? o.allowedModels.filter((x) => !sameModel(x, m)) : [...o.allowedModels, { vendor: m.vendor, id: m.id, name: m.name }] });
    const allowedItems = models.length ? models.map((m, i) => toAction({ id: `opencode.subagents.allowed.${i}`, label: m.name, tooltip: `${m.vendor} \u00b7 ${m.id}`, checked: isAllowed(m), run: () => toggleAllowed(m) })) : [header("opencode.subagents.allowed.empty", OC_SUBAGENT_TEXT.empty)];
    const gone = o.allowedModels.filter((x) => !models.some((m) => sameModel(m, x)));
    if (gone.length) allowedItems.push(new Separator(), header("opencode.subagents.allowed.goneHeader", OC_SUBAGENT_TEXT.unavailableGroup), ...gone.map((x, i) => toAction({ id: `opencode.subagents.allowed.gone.${i}`, label: `${ocSubagentModelName(x)}\uff08${OC_SUBAGENT_TEXT.unavailable}\uff09`, checked: true, run: () => set({ allowedModels: o.allowedModels.filter((y) => !sameModel(y, x)) }) })));
    const allowedLabel = !o.allowModelChoice ? OC_SUBAGENT_TEXT.allowed : o.allowedModels.length ? `${OC_SUBAGENT_TEXT.allowed}\uff1a${o.allowedModels.length} \u4e2a` : `${OC_SUBAGENT_TEXT.allowed}\uff1a${OC_SUBAGENT_TEXT.required}`;
    const actions = [
      toAction({ id: "opencode.subagents.enabled", label: "\u5141\u8bb8\u521b\u5efa\u5b50\u667a\u80fd\u4f53", tooltip: `\u5173\u95ed = ${OC_SUBAGENT_TEXT.depthZero}\uff08\u672c\u5bf9\u8bdd\u4e0d\u518d\u5411 Agent \u63d0\u4f9b\u521b\u5efa\u5b50\u667a\u80fd\u4f53\u7684\u5de5\u5177\uff09`, checked: o.enabled, run: () => set({ enabled: !o.enabled }) }),
      new Separator(),
      header("opencode.subagents.limitsHeader", OC_SUBAGENT_TEXT.limitsTitle),
      new SubmenuAction("opencode.subagents.depth", `${OC_SUBAGENT_TEXT.depth}\uff1a${o.maxDepth}`, depthItems),
      new SubmenuAction("opencode.subagents.max", `${OC_SUBAGENT_TEXT.maxActive}\uff1a${o.maxActive ? o.maxActive : "\u4e0d\u9650"}`, maxItems),
      new Separator(),
      header("opencode.subagents.modelHeader", OC_SUBAGENT_TEXT.modelTitle),
      new SubmenuAction("opencode.subagents.model", `\u5b50\u667a\u80fd\u4f53\u6a21\u578b\uff1a${o.model ? ocSubagentModelName(o.model) : "\u9ed8\u8ba4"}`, modelItems),
      toAction({ id: "opencode.subagents.allowModelChoice", label: OC_SUBAGENT_TEXT.toggle, tooltip: o.allowModelChoice ? OC_SUBAGENT_TEXT.choose : OC_SUBAGENT_TEXT.off, checked: o.allowModelChoice, run: () => set({ allowModelChoice: !o.allowModelChoice }) }),
      new SubmenuAction("opencode.subagents.allowed", allowedLabel, allowedItems)
    ];
    anchor.setAttribute?.("aria-expanded", "true");
    this.contextMenuService.showContextMenu({
      getAnchor: () => anchor,
      getActions: () => actions,
      getMenuClassName: () => "oc-subagent-menu",
      onHide: () => {
        anchor.setAttribute?.("aria-expanded", "false");
        anchor.focus?.();
      }
    });
  }
};
OcSubagentOptionsViewItem = __decorateClass([
  __decorateParam(2, IContextMenuService),
  __decorateParam(3, IStorageService),
  __decorateParam(4, IQuickInputService)
], OcSubagentOptionsViewItem);
var OcSubagentOptionsAction = class _OcSubagentOptionsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.opencodeSubagents";
  }
  constructor() {
    super({
      id: _OcSubagentOptionsAction.ID,
      title: { value: "\u5b50\u667a\u80fd\u4f53", original: "Subagents" },
      icon: Codicon.typeHierarchySub ?? Codicon.organization ?? Codicon.settingsCompact,
      f1: false,
      category: CHAT_CATEGORY,
      menu: [{
        when: ContextKeyExpr.and(ChatContextKeys.lockedToCodingAgent.negate(), ContextKeyExpr.equals(ChatContextKeys.location.key, "panel" /* Chat */)),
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
  store.add(registerAction2(ConfigureThemesAction));
  store.add(registerAction2(ConfigureMarketAction));
  store.add(registerAction2(OpenMemoryLibraryAction));
  store.add(registerAction2(ToggleAiTitleAction));
  store.add(registerAction2(OcSubagentOptionsAction));
  return store;
}
export { registerChatToolActions, AcceptToolConfirmationActionId, SkipToolConfirmationActionId, AcceptToolPostConfirmationActionId, SkipToolPostConfirmationActionId, ToolConfirmationAction, AcceptToolConfirmation, SkipToolConfirmation, ConfigureToolsAction, ConfigureCommandsAction, OcSubagentOptionsAction, OcSubagentOptionsViewItem };

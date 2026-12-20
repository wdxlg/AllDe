// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/actions/chatToolActions.ts
import { Action2, MenuId, registerAction2 } from "./module-0092.mjs";
import { IChatWidgetService } from "./module-0982.mjs";
import { isResponseVM } from "./module-0979.mjs";
import { IChatToolInvocation } from "./module-0973.mjs";
import { localize, localize2 } from "./module-0001.mjs";
import { CHAT_CATEGORY } from "./module-1475.mjs";
import { ContextKeyExpr } from "./module-0089.mjs";
import { ChatContextKeys } from "./module-0966.mjs";
import { Codicon } from "./module-0085.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { ICommandService as OcCommandService } from "./module-0087.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { autorun } from "./module-0052.mjs";
import { showToolsPicker } from "./module-2177.mjs";
import { Iterable } from "./module-0011.mjs";
import { DisposableStore } from "./module-0012.mjs";
import { CommandsRegistry as OcCommandsRegistry } from "./module-0087.mjs";
import { getActiveWindow as ocGetActiveWindow } from "./module-0075.mjs";
import { IActionWidgetService as OcActionWidgetService } from "./module-0553.mjs";
import { ModelPickerConfiguration as OcModelPickerConfiguration } from "./module-2166.mjs";
import { ModelPickerWidget as OcModelPickerWidget, ocPickerModelEntries } from "./module-2167.mjs"; // AllDe model-picker-unify-20261218
import { ILanguageModelsService as OcLanguageModelsService } from "./module-0968.mjs";
import { observableValue as ocObservableValue } from "./module-0048.mjs";
import { IStorageService as OcStorageService } from "./module-0512.mjs"; // AllDe subagent-split-20261218
import { IQuickInputService as OcQuickInputService } from "./module-0536.mjs";
import { IFileDialogService as OcFileDialogService } from "./module-0267.mjs";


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

var ConfigurePluginsAction = class _ConfigurePluginsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldePlugins";
  }
  constructor() {
    super({
      id: _ConfigurePluginsAction.ID,
      title: { value: "\u63D2\u4EF6", original: "Plugins" },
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

var ConfigureProvidersAction = class _ConfigureProvidersAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeProviders";
  }
  constructor() {
    super({
      id: _ConfigureProvidersAction.ID,
      title: { value: "\u6A21\u578B\u63D0\u4F9B\u5546", original: "Model Providers" },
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

// AllDe subagent-window-20261218: 齿轮菜单「子代理」（与工作台窗口一致），打开子代理窗口 allde.manageSubagents
var ConfigureSubagentsAction = class _ConfigureSubagentsAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeManageSubagents";
  }
  constructor() {
    super({
      id: _ConfigureSubagentsAction.ID,
      title: { value: "\u5B50\u4EE3\u7406", original: "Subagents" },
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
// AllDe software-window-20261221: 会话窗口齿轮菜单「软件」，打开本地软件与运行环境管理窗口（allde.manageSoftware）
var ConfigureSoftwareAction = class _ConfigureSoftwareAction extends Action2 {
  static {
    this.ID = "workbench.action.chat.alldeSoftware";
  }
  constructor() {
    super({
      id: _ConfigureSoftwareAction.ID,
      title: { value: "\u8F6F\u4EF6", original: "Software" },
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

// AllDe model-picker-unify-20261218: 会话窗口也注册共享模型选择器 allde.chat.pickModel / allde.chat.listModels，
// 实现与工作台 module-2203 逐字相同（复用本窗口 Chat 输入框的 ModelPickerWidget，同一个 _showAllDePicker 列表），没有任何退回实现。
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
  ocSharedPickerOpen?.(null);
  const win = ocGetActiveWindow();
  const doc = win.document;
  const host = doc.querySelector(".monaco-workbench") ?? doc.body;
  const models = ocSharedPickerModels(languageModelsService);
  const multi = !!opts.multi;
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
    const anchor = doc.createElement("div");
    const rect = ocSharedPickerAnchor(doc, opts.webviewAnchor);
    anchor.setAttribute("aria-hidden", "true");
    anchor.style.cssText = `position:fixed;opacity:0;pointer-events:none;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`;
    const hidden = doc.createElement("div");
    hidden.style.display = "none";
    host.appendChild(anchor);
    host.appendChild(hidden);
    const finish = (value) => {
      if (done) return;
      done = true;
      if (ocSharedPickerOpen === finish) ocSharedPickerOpen = void 0;
      try { widget?._ocPicker?.dispose(); } catch {}
      try { sub?.dispose(); } catch {}
      try { widget?.dispose(); } catch {}
      anchor.remove();
      hidden.remove();
      resolve(value);
    };
    ocSharedPickerOpen = finish;
    try {
      const currentModel = ocObservableValue("ocSharedModelPicker", current);
      const delegate = {
        currentModel,
        pickerTitle: opts.title || "选择模型",
        onPickerClose: () => queueMicrotask(() => { if (!done && !widget?._ocPicker) finish(multi ? multiResult() : null); }),
        setModel: (model) => currentModel.set(model, void 0),
        getModels: () => ocSharedPickerModels(languageModelsService),
        isCacheWarm: () => false,
        getPresentationOptions: () => ({ useGroupedModelPicker: true, showManageModelsAction: true, showUnavailableFeatured: false, showFeatured: false, showAutoModel: false, showModelIcon: true }),
        multiSelect: multi ? { get: () => multiIds, set: (ids) => { multiIds = ids.slice(); touched = true; } } : void 0,
        extraItems: !multi && Array.isArray(opts.extras) ? opts.extras.filter((ex) => ex && typeof ex.key === "string" && typeof ex.label === "string").slice(0, 8).map((ex) => ({ key: ex.key, label: ex.label.slice(0, 80), description: typeof ex.description === "string" ? ex.description.slice(0, 200) : "", badge: typeof ex.badge === "string" ? ex.badge.slice(0, 20) : "" })) : void 0,
        extraSelected: !multi && !current && typeof opts.extraSelected === "string" ? opts.extraSelected : void 0,
        onExtra: (key) => finish({ extra: key })
      };
      widget = instantiationService.createInstance(OcModelPickerWidget, delegate);
      widget.render(hidden);
      widget.setSelectedModel(current);
      if (!multi) sub = widget.onDidChangeSelection((model) => finish(ocSharedModelRef(model)));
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
OcCommandsRegistry.registerCommand("allde.chat.modelConfig", (accessor, opts) => {
  const o = opts && typeof opts === "object" ? opts : {};
  const lm = accessor.get(OcLanguageModelsService);
  const actionWidgetService = accessor.get(OcActionWidgetService);
  const telemetryService = accessor.get(ITelemetryService);
  let quickInputService, fileDialogService;
  try { quickInputService = accessor.get(OcQuickInputService); } catch {}
  try { fileDialogService = accessor.get(OcFileDialogService); } catch {}
  const selected = ocSharedFindModel(ocSharedPickerModels(lm), o.model);
  if (!selected) return Promise.resolve({ visible: false, label: "", summary: "", ariaLabel: "", config: {} });
  const localConfig = ocCleanSharedModelConfig(selected.metadata, o.config);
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
  if (o.action !== "pick") {
    const picker = new OcModelPickerConfiguration(pickerHost, actionWidgetService, telemetryService, quickInputService, fileDialogService);
    return Promise.resolve(ocSummarizeSharedModelConfig(picker, btn, selected.metadata, localConfig));
  }
  ocSharedPickerOpen?.(null);
  const host = doc.querySelector(".monaco-workbench") ?? doc.body;
  const rect = ocSharedPickerAnchor(doc, o.webviewAnchor);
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
// AllDe subagent-split-20261218: 会话窗口也注册子代理运行设置命令（与工作台 module-2203 同名、同一份应用级存储 allde.chat.subagentOptionsDefault），
// 让这个窗口里调用 allde.chat.subagentSettings / setSubagentSettings 不报「命令不存在」。会话窗口没有输入框「子代理」下拉，也不保存按对话的子代理选项，
// 所以这里只读写新对话默认值（scope = "default"）；按对话的选项只在工作台窗口里改。
const OC_SUBAGENT_DEFAULT_KEY_SESS = "allde.chat.subagentOptionsDefault";
function ocSessSubagentModelRef(m) {
  return m && typeof m === "object" && typeof m.vendor === "string" && m.vendor && typeof m.id === "string" && m.id ? { vendor: m.vendor, id: m.id, name: typeof m.name === "string" ? m.name : "" } : null;
}
function ocSessNormalizeSubagentOptions(value) {
  const v = value && typeof value === "object" ? value : {};
  const toolRoutes = {};
  if (v.toolRoutes && typeof v.toolRoutes === "object" && !Array.isArray(v.toolRoutes)) {
    for (const [key, value] of Object.entries(v.toolRoutes).slice(0, 128)) {
      if (!/^[a-z][A-Za-z0-9_-]{0,79}$/.test(key)) continue;
      const route = value === "none" || typeof value === "string" && /^profile:[A-Za-z0-9_-]{4,64}$/.test(value) ? value : ocSessSubagentModelRef(value);
      if (route) toolRoutes[key] = route;
    }
  }
  const model = ocSessSubagentModelRef(v.model);
  // 独立窗口也读写同一份默认值；修改其他设置时不能丢失按配置 ID 保存的开关。
  const profileEnabled = v.profileEnabled && typeof v.profileEnabled === "object" && !Array.isArray(v.profileEnabled)
    ? Object.fromEntries(Object.entries(v.profileEnabled).filter(([id, on]) => /^[A-Za-z0-9_-]{4,64}$/.test(id) && typeof on === "boolean")) : {};
  const sessModes = new Set(["follow", "custom_only", "custom_and_follow", "auto"]);
  const modeKey = sessModes.has(v.modelMode) ? v.modelMode : !v.modelMode && !model && v.allowModelChoice === true ? "auto" : "";
  const modelConfig = !modeKey && model && v.modelConfig && typeof v.modelConfig === "object" && !Array.isArray(v.modelConfig)
    ? Object.fromEntries(Object.entries(v.modelConfig).filter(([k, x]) => k && (typeof x === "string" || typeof x === "number" || typeof x === "boolean")).slice(0, 40))
    : {};
  const modelConfigSummary = !modeKey && model && typeof v.modelConfigSummary === "string" ? v.modelConfigSummary.trim().slice(0, 120) : "";
  const allowed = [];
  for (const item of Array.isArray(v.allowedModels) ? v.allowedModels : []) {
    const ref = ocSessSubagentModelRef(item);
    if (ref && !allowed.some((x) => x.vendor === ref.vendor && x.id === ref.id)) allowed.push(ref);
  }
  return {
    enabled: v.enabled !== false,
    maxDepth: Number.isSafeInteger(v.maxDepth) && v.maxDepth >= 1 ? v.maxDepth : 1,
    maxActive: Number.isSafeInteger(v.maxActive) && v.maxActive > 0 ? v.maxActive : Number.isSafeInteger(v.max) && v.max > 0 ? v.max : 0,
    modelMode: modeKey || (model ? "fixed" : "follow"),
    model: modeKey ? null : model,
    modelConfig,
    modelConfigSummary,
    toolRoutes,
    profileEnabled,
    allowModelChoice: false,
    allowedModels: allowed
  };
}
function ocSessReadSubagentDefault(storage) {
  try {
    const raw = storage.get(OC_SUBAGENT_DEFAULT_KEY_SESS, -1 /* APPLICATION */);
    return ocSessNormalizeSubagentOptions(raw ? JSON.parse(raw) : {});
  } catch {
    return ocSessNormalizeSubagentOptions({});
  }
}
OcCommandsRegistry.registerCommand("allde.chat.subagentSettings", (accessor) => {
  return { ...ocSessReadSubagentDefault(accessor.get(OcStorageService)), scope: "default" };
});
// 扩展发起请求时也要读到相同的设置。
OcCommandsRegistry.registerCommand("allde.chat.sessionSubagentOptions", (accessor, arg) => {
  const storage = accessor.get(OcStorageService);
  const lm = accessor.get(OcLanguageModelsService);
  const key = typeof arg === "string" ? arg : arg?.sessionResource?.toString();
  let current;
  if (key) {
    try {
      const entries = JSON.parse(storage.get("allde.chat.subagentOptions", -1 /* APPLICATION */) || "{}");
      if (arg && typeof arg === "object" && arg.op === "set" && arg.patch && typeof arg.patch === "object") {
        const base = entries?.[key] ? ocSessNormalizeSubagentOptions(entries[key]) : ocSessReadSubagentDefault(storage);
        const next = { ...base, ...arg.patch };
        if (!arg.patch.modelMode && Object.hasOwn(arg.patch, "model")) next.modelMode = arg.patch.model ? "fixed" : "follow";
        current = ocSessNormalizeSubagentOptions(next);
        entries[key] = { ...current, snap: 1, updated: Date.now() };
        storage.store("allde.chat.subagentOptions", JSON.stringify(entries), -1 /* APPLICATION */, 1 /* MACHINE */);
      } else if (entries?.[key]?.snap) {
        current = ocSessNormalizeSubagentOptions(entries[key]);
      }
    } catch { /* 损坏的对话存储不影响读取默认选项 */ }
  }
  if (!current) current = ocSessReadSubagentDefault(storage);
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
  return { ...current, defaultModelConfigs, sessionResource: key || "" };
});
OcCommandsRegistry.registerCommand("allde.chat.setSubagentSettings", (accessor, patch) => {
  const storage = accessor.get(OcStorageService);
  const next = { ...ocSessReadSubagentDefault(storage), ...(patch && typeof patch === "object" ? patch : {}) };
  if (!patch?.modelMode && patch && Object.hasOwn(patch, "model")) next.modelMode = patch.model ? "fixed" : "follow";
  const clean = ocSessNormalizeSubagentOptions(next);
  storage.store(OC_SUBAGENT_DEFAULT_KEY_SESS, JSON.stringify(clean), -1 /* APPLICATION */, 1 /* MACHINE */);
  return { ...clean, scope: "default" };
});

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
  return store;
}
export { registerChatToolActions, AcceptToolConfirmationActionId, SkipToolConfirmationActionId, AcceptToolPostConfirmationActionId, SkipToolPostConfirmationActionId, ToolConfirmationAction, AcceptToolConfirmation, SkipToolConfirmation, ConfigureToolsAction };

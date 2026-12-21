// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/platform/actionWidget/browser/actionWidgetDropdown.ts
import { CONTEXT_VIEW_MENU_MOTION_ANCESTOR_CLASSES, CONTEXT_VIEW_MENU_MOTION_CLOSE_ANIMATION_DURATION } from "./module-0471.mjs";
import { BaseDropdown } from "./module-0501.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { getActiveElement, isHTMLElement } from "./module-0075.mjs";
import { Separator, SubmenuAction } from "./module-0082.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IActionWidgetService } from "./module-0553.mjs";
import { IKeybindingService } from "./module-0352.mjs";
import { ITelemetryService } from "./module-0093.mjs";


// src/vs/platform/actionWidget/browser/actionWidgetDropdown.ts
var ACTION_WIDGET_DROPDOWN_MOTION_CLASS = "action-widget-dropdown";

var ACTION_WIDGET_DROPDOWN_MOTION_CLOSING_CLASS = "action-widget-dropdown-closing";

var actionWidgetDropdownCloseAnimation = {
  className: ACTION_WIDGET_DROPDOWN_MOTION_CLOSING_CLASS,
  duration: CONTEXT_VIEW_MENU_MOTION_CLOSE_ANIMATION_DURATION,
  requiredAncestorClasses: CONTEXT_VIEW_MENU_MOTION_ANCESTOR_CLASSES
};

function withActionWidgetDropdownMotion(listOptions) {
  const classNames2 = listOptions?.className?.split(/\s+/).filter(Boolean) ?? [];
  if (!classNames2.includes(ACTION_WIDGET_DROPDOWN_MOTION_CLASS)) {
    classNames2.push(ACTION_WIDGET_DROPDOWN_MOTION_CLASS);
  }
  const widgetClassNames = listOptions?.widgetClassName?.split(/\s+/).filter(Boolean) ?? [];
  if (!widgetClassNames.includes(ACTION_WIDGET_DROPDOWN_MOTION_CLASS)) {
    widgetClassNames.push(ACTION_WIDGET_DROPDOWN_MOTION_CLASS);
  }
  return {
    ...listOptions,
    className: classNames2.join(" "),
    widgetClassName: widgetClassNames.join(" "),
    closeAnimation: listOptions?.closeAnimation ?? actionWidgetDropdownCloseAnimation
  };
}


// AllDe dropdown-unify-20261210: 所有下拉统一成聊天输入栏「思考强度」那样——选择 / 开关之后菜单不关，原位刷新勾选；
// 点外部或按 Esc 才关闭。只有「执行一次」的项（打开设置页、选择文件、跳转、新窗口打开……）照常关闭。
// 判断：有 checked（单选 / 勾选）、标了 ocKeepOpen 或 ocSwitch（开关）的项保持打开，其余项选中即关。
function isKeepOpenPickerAction(action) {
  return !!action && (action.checked !== void 0 || action.ocKeepOpen === true || action.ocSwitch === true);
}
// 选完不关的委托（与「思考强度」相同的行为）：同步状态立即原位刷新，异步完成或异常后再兜底刷新；isOpen() 为假时不刷新
function createKeepOpenPickerDelegate(actionWidgetService, { rebuild, isOpen, keepOpen = isKeepOpenPickerAction, onHide, onWillRun }) {
  const syncItems = (actionId) => {
    if (isOpen && !isOpen()) return;
    const items = rebuild?.();
    if (items) actionWidgetService.updateItems(items, actionId, true);
  };
  return {
    onSelect: async (action, preview) => {
      onWillRun?.(action);
      if (!keepOpen(action)) {
        actionWidgetService.hide();
        await action.run();
        return;
      }
      actionWidgetService.focusItemById(action.id);
      let pending;
      try {
        pending = action.run();
        if (pending && typeof pending.then === "function") {
          syncItems(action.id);
          await pending;
        }
      } finally {
        syncItems(action.id);
      }
    },
    onHide: (didCancel) => onHide?.(didCancel)
  };
}
var KEEP_OPEN_BACK_ID = "allde.keepOpenMenu.back";
var KEEP_OPEN_STYLE_ID = "allde-keep-open-menu-style";
function ensureKeepOpenMenuStyles(doc) {
  if (!doc || doc.getElementById(KEEP_OPEN_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = KEEP_OPEN_STYLE_ID;
  // 有下一级的项右侧显示 chevron（与 VS Code 菜单相同）；子级顶部的「返回」项用描述色
  style.textContent = `.action-widget .monaco-list-row.action.oc-km-drill::after,
.action-widget .monaco-list-row.action.oc-km-select::after { content: "\\eab6"; font-family: codicon; font-size: 14px; line-height: inherit; margin-left: auto; padding-left: 8px; opacity: .8; }
.action-widget .monaco-list-row.action.oc-km-back .title { color: var(--vscode-descriptionForeground); }
.action-widget .oc-subagent-menu .monaco-list-row.action .title { min-width:0; white-space:nowrap; }
.action-widget .oc-subagent-menu .monaco-list-row.action .description {
  min-width:0; max-width:50%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; text-align:right; font-variant-numeric:tabular-nums;
}
.action-widget .oc-subagent-menu .monaco-list-row.action:is(.focused,:hover) .description { color:inherit; }
.action-widget .oc-subagent-menu .monaco-list-row.action:is(.oc-km-drill,.oc-km-select)::after { flex:none; padding-left:0; }`;
  (doc.head || doc.documentElement).appendChild(style);
}
// 把 Action 树（toAction / Separator / SubmenuAction，与 showContextMenu 用的相同）显示成选完不关的下拉。
// 子菜单在同一个下拉里逐级进入（顶部「返回」回上一级），任何层级都选完不关；getActions 每次刷新都重新取，勾选与标题跟着设置走。
// 返回 { refresh, hide, isOpen }：外部设置变化时可调用 refresh() 原位刷新。
function showKeepOpenActionMenu(actionWidgetService, options3) {
  const { user = "AllDeKeepOpenMenu", anchor, getActions, onHide, listOptions } = options3;
  if (anchor?.getAttribute?.("aria-expanded") === "true" && actionWidgetService.isVisible) {
    actionWidgetService.hide(true);
    return { refresh: () => {}, hide: () => {}, isOpen: () => false };
  }
  const doc = anchor?.ownerDocument;
  ensureKeepOpenMenuStyles(doc);
  const previouslyFocusedElement = getActiveElement();
  const path = [];
  let open = true;
  const isSeparator = (a) => a instanceof Separator || a?.id === Separator.ID;
  const isSubmenu = (a) => a instanceof SubmenuAction || Array.isArray(a?.actions) && !isSeparator(a);
  const resolve = () => {
    let list = getActions() ?? [];
    let title;
    for (let i = 0; i < path.length; i++) {
      const sub = list.find((a) => isSubmenu(a) && a.id === path[i]);
      if (!sub) { path.length = i; break; }
      list = sub.actions ?? [];
      title = sub.label;
    }
    return { list, title };
  };
  const blank = ThemeIcon.fromId(Codicon.blank.id);
  const buildItems = () => {
    const { list, title } = resolve();
    const items = [];
    if (path.length) {
      items.push({
        item: { id: KEEP_OPEN_BACK_ID, label: "返回", tooltip: "", enabled: true, ocKeepOpen: true, ocDrill: true, run: () => { path.pop(); } },
        kind: "action" /* Action */,
        label: "返回",
        className: "oc-km-back",
        group: { title: "", icon: ThemeIcon.fromId(Codicon.arrowLeft.id) },
        hideIcon: false
      });
      if (title) items.push({ kind: "header" /* Header */, label: String(title).replace(/&&/g, "&") });
    }
    for (const a of list) {
      if (isSeparator(a)) {
        if (items.length && items[items.length - 1].kind !== "separator" /* Separator */) items.push({ kind: "separator" /* Separator */, label: "" });
        continue;
      }
      if (isSubmenu(a)) {
        const id2 = a.id;
        items.push({
          item: { id: id2, label: a.label, tooltip: a.tooltip ?? "", enabled: a.enabled !== false, ocKeepOpen: true, ocDrill: true, run: () => { path.push(id2); } },
          kind: "action" /* Action */,
          label: a.label,
          description: a.ocValue,
          tooltip: a.tooltip || void 0,
          className: "oc-km-drill",
          disabled: a.enabled === false,
          group: { title: "", icon: blank },
          hideIcon: false
        });
        continue;
      }
      if (a.enabled === false && a.checked === void 0) {
        // 只读说明行（「当前：…」「只改这个对话」）显示成分组标题
        items.push({ kind: "header" /* Header */, label: a.label });
        continue;
      }
      if (a.ocSwitch) {
        const on = !!a.checked;
        items.push({
          item: { id: a.id, label: a.label, tooltip: a.tooltip ?? "", enabled: a.enabled !== false, ocSwitch: true, run: () => a.run() },
          kind: "action" /* Action */,
          label: a.label,
          tooltip: a.tooltip || void 0,
          disabled: a.enabled === false,
          group: { title: "", icon: blank },
          hideIcon: true,
          standaloneToggle: {
            label: a.label,
            checked: on,
            disabled: a.enabled === false,
            onChange: async (checked) => {
              try {
                if (checked !== on) {
                  const p = a.run();
                  if (p && typeof p.then === "function") {
                    refresh(a.id);
                    await p;
                  }
                }
              } finally {
                refresh(a.id);
              }
            }
          }
        });
        continue;
      }
      items.push({
        item: a,
        kind: "action" /* Action */,
        ...(a.ocSelect ? { className: "oc-km-select", description: a.ocValue, openPicker: (row) => { if (open) a.ocSelect(row); } } : {}),
        label: a.label,
        tooltip: a.tooltip || void 0,
        disabled: a.enabled === false,
        group: { title: "", icon: a.checked ? ThemeIcon.fromId(Codicon.check.id) : blank },
        hideIcon: false
      });
    }
    while (items.length && items[items.length - 1].kind === "separator" /* Separator */) items.pop();
    return items;
  };
  const refresh = (focusId) => {
    if (!open) return;
    actionWidgetService.updateItems(buildItems(), focusId, true);
  };
  const delegate = createKeepOpenPickerDelegate(actionWidgetService, {
    rebuild: buildItems,
    isOpen: () => open,
    onHide: (didCancel) => {
      if (!open) return;
      open = false;
      anchor?.setAttribute?.("aria-expanded", "false");
      onHide?.(didCancel);
      if (isHTMLElement(previouslyFocusedElement) && previouslyFocusedElement.isConnected) previouslyFocusedElement.focus();
    }
  });
  const baseSelect = delegate.onSelect;
  delegate.onSelect = async (action, preview) => {
    // 进入 / 返回子级：换成那一级的条目，焦点放到第一项
    if (action.ocDrill === true || action.id === KEEP_OPEN_BACK_ID) {
      const leaving = action.id === KEEP_OPEN_BACK_ID ? path[path.length - 1] : void 0;
      action.run();
      const items = buildItems();
      const first = items.find((i) => i.kind === "action" /* Action */ && i.item?.id !== KEEP_OPEN_BACK_ID)?.item?.id;
      actionWidgetService.updateItems(items, leaving ?? first, true);
      return;
    }
    return baseSelect(action, preview);
  };
  anchor?.setAttribute?.("aria-expanded", "true");
  actionWidgetService.show(
    user,
    false,
    buildItems(),
    delegate,
    anchor,
    void 0,
    [],
    {
      isChecked: (element) => element.kind === "action" /* Action */ ? element.standaloneToggle ? !!element.standaloneToggle.checked : element.item?.checked : void 0,
      getRole: (element) => element.kind !== "action" /* Action */ ? "separator" : element.standaloneToggle ? "menuitemcheckbox" : element.item?.checked !== void 0 ? "menuitemradio" : "menuitem",
      getWidgetRole: () => "menu"
    },
    withActionWidgetDropdownMotion({ minWidth: 200, reserveSubmenuSpace: false, ...listOptions })
  );
  return { refresh, hide: () => { if (open) actionWidgetService.hide(true); }, isOpen: () => open };
}

var ActionWidgetDropdown = class extends BaseDropdown {
  constructor(container3, _options, actionWidgetService, keybindingService, telemetryService) {
    super(container3, _options);
    this._options = _options;
    this.actionWidgetService = actionWidgetService;
    this.keybindingService = keybindingService;
    this.telemetryService = telemetryService;
    this._enabled = true;
  }
  show() {
    if (!this._enabled) {
      return;
    }
    // AllDe dropdown-unify-20261210: 条目构建放进 buildItems()，选完不关（keepOpenOnSelect）时用它原位刷新勾选
    const buildItems = () => {
    const actionBarActions = this._options.actionBarActions ?? this._options.actionBarActionProvider?.getActions() ?? [];
    const actions = this._options.actions ?? this._options.actionProvider?.getActions() ?? [];
    const actionWidgetItems = [];
    const actionsByCategory = /* @__PURE__ */ new Map();
    for (const action of actions) {
      let category11 = action.category;
      if (!category11) {
        category11 = { label: "", order: Number.MIN_SAFE_INTEGER };
      }
      if (!actionsByCategory.has(category11.label)) {
        actionsByCategory.set(category11.label, []);
      }
      actionsByCategory.get(category11.label).push(action);
    }
    const sortedCategories = Array.from(actionsByCategory.entries()).sort((a, b) => {
      const aOrder = a[1][0]?.category?.order ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b[1][0]?.category?.order ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    });
    for (let i2 = 0; i2 < sortedCategories.length; i2++) {
      const [categoryLabel, categoryActions] = sortedCategories[i2];
      const showHeader = categoryActions[0]?.category?.showHeader ?? false;
      if (showHeader && categoryLabel) {
        actionWidgetItems.push({
          kind: "header" /* Header */,
          label: categoryLabel,
          canPreview: false,
          disabled: false,
          hideIcon: false
        });
      }
      for (const action of categoryActions) {
        const isCheckable = action.checked !== void 0;
        actionWidgetItems.push({
          item: action,
          tooltip: action.tooltip,
          description: action.description,
          ariaDescription: action.ariaDescription,
          detail: action.detail,
          hover: action.hover,
          toolbarActions: action.toolbarActions,
          className: action.className,
          inlineToggle: action.inlineToggle,
          standaloneToggle: action.standaloneToggle,
          kind: "action" /* Action */,
          canPreview: false,
          group: { title: "", icon: action.icon ?? ThemeIcon.fromId(isCheckable && action.checked ? Codicon.check.id : Codicon.blank.id) },
          disabled: !action.enabled,
          hideIcon: !isCheckable && !action.icon,
          label: action.label,
          keybinding: this._options.showItemKeybindings ? action.keybinding ?? this.keybindingService.lookupKeybinding(action.id) : void 0
        });
      }
      if (i2 < sortedCategories.length - 1) {
        actionWidgetItems.push({
          label: "",
          kind: "separator" /* Separator */,
          canPreview: false,
          disabled: false,
          hideIcon: false
        });
      }
    }
    if (actionBarActions.length) {
      if (actionWidgetItems.length) {
        actionWidgetItems.push({
          label: "",
          kind: "separator" /* Separator */,
          canPreview: false,
          disabled: false,
          hideIcon: false
        });
      }
      for (const action of actionBarActions) {
        actionWidgetItems.push({
          item: action,
          tooltip: action.tooltip,
          kind: "action" /* Action */,
          canPreview: false,
          group: { title: "", icon: ThemeIcon.fromId(Codicon.blank.id) },
          disabled: !action.enabled,
          hideIcon: false,
          label: action.label
        });
      }
    }
    return { actions, actionBarActions, actionWidgetItems };
    };
    const { actions, actionBarActions, actionWidgetItems } = buildItems();
    const optionBeforeOpen = actions.find((a) => a.checked);
    let selectedOption = optionBeforeOpen;
    const previouslyFocusedElement = getActiveElement();
    const auxiliaryActionIds = new Set(actionBarActions.map((action) => action.id));
    let open = true;
    const keepOpenOnSelect = !!this._options.keepOpenOnSelect;
    const actionWidgetDelegate = {
      ...createKeepOpenPickerDelegate(this.actionWidgetService, {
        rebuild: () => buildItems().actionWidgetItems,
        isOpen: () => open && this.isVisible(),
        // 选完不关只用于单选 / 勾选项；底部附加操作（配置自定义智能体等）与普通动作照常关闭
        keepOpen: (action) => keepOpenOnSelect && !auxiliaryActionIds.has(action.id) && isKeepOpenPickerAction(action),
        onWillRun: (action) => {
          if (!auxiliaryActionIds.has(action.id)) {
            selectedOption = action;
          }
        }
      }),
      onHide: () => {
        open = false;
        this.hide();
        if (isHTMLElement(previouslyFocusedElement)) {
          previouslyFocusedElement.focus();
        }
        this._emitCloseEvent(optionBeforeOpen, selectedOption);
      }
    };
    const nonSeparatorItems = actionWidgetItems.filter((i2) => i2.kind === "action" /* Action */);
    const accessibilityProvider = {
      isChecked(element) {
        return element.kind === "action" /* Action */ ? element.item?.checked : void 0;
      },
      getSetSize: () => nonSeparatorItems.length,
      getPosInSet: (_element, index2) => {
        let pos = 0;
        for (let i2 = 0; i2 <= index2 && i2 < actionWidgetItems.length; i2++) {
          if (actionWidgetItems[i2].kind === "action" /* Action */) {
            pos++;
          }
        }
        return Math.max(pos, 1);
      },
      getRole: (e) => {
        switch (e.kind) {
          case "action" /* Action */:
            return e.item && (auxiliaryActionIds.has(e.item.id) || e.item.checked === void 0) ? "menuitem" : "menuitemcheckbox";
          case "separator" /* Separator */:
            return "separator";
          default:
            return "separator";
        }
      },
      getWidgetRole: () => "menu"
    };
    super.show();
    const listOptions = withActionWidgetDropdownMotion(this._options.listOptions ?? this._options.listOptionsProvider?.getListOptions());
    this.actionWidgetService.show(
      this._options.label ?? "",
      false,
      actionWidgetItems,
      actionWidgetDelegate,
      this._options.getAnchor?.() ?? this.element,
      void 0,
      [],
      accessibilityProvider,
      {
        ...listOptions,
        initialFocusItemId: this._options.getInitialFocusActionId?.() ?? listOptions.initialFocusItemId
      }
    );
  }
  hide() {
    const wasVisible = this.isVisible();
    super.hide();
    if (wasVisible) {
      this.actionWidgetService.hide(true);
    }
  }
  setEnabled(enabled) {
    this._enabled = enabled;
  }
  _emitCloseEvent(optionBeforeOpen, selectedOption) {
    const optionBefore = optionBeforeOpen;
    const optionAfter = selectedOption;
    if (this._options.reporter) {
      this.telemetryService.publicLog2(
        "actionWidgetDropdownClosed",
        {
          id: this._options.reporter.id,
          name: this._options.reporter.name,
          selectionChanged: optionBefore?.id !== optionAfter?.id,
          optionIdBefore: this._options.reporter.includeOptions ? optionBefore?.id : void 0,
          optionIdAfter: this._options.reporter.includeOptions ? optionAfter?.id : void 0,
          optionLabelBefore: this._options.reporter.includeOptions ? optionBefore?.label : void 0,
          optionLabelAfter: this._options.reporter.includeOptions ? optionAfter?.label : void 0
        }
      );
    }
  }
};

ActionWidgetDropdown = __decorateClass([
  __decorateParam(2, IActionWidgetService),
  __decorateParam(3, IKeybindingService),
  __decorateParam(4, ITelemetryService)
], ActionWidgetDropdown);
export { isKeepOpenPickerAction, createKeepOpenPickerDelegate, showKeepOpenActionMenu, withActionWidgetDropdownMotion, ACTION_WIDGET_DROPDOWN_MOTION_CLASS, ACTION_WIDGET_DROPDOWN_MOTION_CLOSING_CLASS, actionWidgetDropdownCloseAnimation, ActionWidgetDropdown };

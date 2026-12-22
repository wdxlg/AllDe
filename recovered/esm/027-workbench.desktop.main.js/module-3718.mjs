// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/browser/parts/notifications/notificationsToasts.ts
import { IThemeService, Themable } from "./module-0287.mjs";
import { Emitter, Event2 } from "./module-0017.mjs";
import { NotificationFocusedContext, NotificationsToastsVisibleContext } from "./module-0949.mjs";
import { PendingNotificationToasts } from "./module-3717.mjs";
import { $, Dimension, EventHelper, EventType, addDisposableListener, clearNode, getActiveElement, getClientArea, getDomNodePagePosition, getWindow, isAncestorOfActiveElement, isEditableElement, isHTMLElement, scheduleAtNextAnimationFrame, trackFocus } from "./module-0075.mjs";
import { DisposableStore, dispose, toDisposable } from "./module-0012.mjs";
import { NotificationMessageRenderer, onDidChangeNotificationRowHeight } from "./module-3460.mjs";
import { NotificationActionRunner, SHOW_NOTIFICATIONS_CENTER } from "./module-3458.mjs";
import { ClearNotificationAction, ConfigureNotificationAction, CopyNotificationMessageAction } from "./module-3459.mjs";
import { INotificationService, Severity2, isNotificationSource, withSeverityPrefix } from "./module-0336.mjs";
import { ChoiceAction, getNotificationsPosition } from "./module-1493.mjs";
import { mainWindow } from "./module-0002.mjs";
import { DEFAULT_CUSTOM_TITLEBAR_HEIGHT } from "./module-0515.mjs";
import { localize } from "./module-0001.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IWorkbenchLayoutService } from "./module-1118.mjs";
import { IEditorGroupsService } from "./module-0933.mjs";
import { IContextKeyService } from "./module-0089.mjs";
import { ILifecycleService } from "./module-0868.mjs";
import { IHostService } from "./module-1117.mjs";
import { IWorkbenchEnvironmentService } from "./module-0935.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { IContextMenuService } from "./module-0488.mjs";
import { CommandsRegistry } from "./module-0087.mjs";
import { URI } from "./module-0032.mjs";
import { isNonEmptyArray } from "./module-0007.mjs";
import { ActionRunner, Separator, toAction } from "./module-0082.mjs";

const SVG_NS = "http://www.w3.org/2000/svg";
const RING_RADIUS = 6.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Arena BrowserToast + BrowserInfoBar exact specifications
const ARENA_COLLAPSED_TEXT_MAX = 380;
const ARENA_PROGRESS_TEXT_WIDTH = 300;
const ARENA_LEFT_TEXT_OFFSET = 36; // 12px left pad + 16px icon + 8px gap
const ARENA_RIGHT_PAD = 12;
const ARENA_EDGE_MARGIN = 14;
const ARENA_MAX_TRANSIENT = 3;
const ARENA_MAX_PERSISTENT = 4;
const ARENA_HOVER_GRACE_MS = 1200;
const ARENA_FADE_OUT_MS = 180;
const ARENA_FAST_FADE_OUT_MS = 140;

const NEGATED_KEYWORDS_RE = /(?:无|零|没有|未发现|0\s*个?)\s*(?:错误|异常|失败|告警|警告)|\b(?:no|zero|0|without)\s+(?:errors?|failures?|exceptions?|warnings?)\b/gi;
const ERROR_KEYWORDS_RE = /(失败|错误|无法|不能|异常|出错|超时|未完成|没有开始|已停止|被拒|黑名单|打不开|未打开|\bfailed\b|\berror\b|\bunable to\b|\bcannot\b|\btimed?\s*out\b)/i;
const SUCCESS_KEYWORDS_RE = /(成功|已完成|完成|已加入|已保存|已复制|已登录|已打开|已更新|已应用|已连接|已创建|已删除|已导出|已导入|已同步|已发布|已安装|已就绪|校验通过|测试通过|验证通过|\bsuccessfully\b|\bsucceeded\b|\bcopied\b|\bsaved\b|\bcompleted\b|\bconnected\b|\binstalled\b)/i;
const WARNING_KEYWORDS_RE = /(注意|警告|人机验证|验证码|暂停|不可用|已存在|未找到|跳过|限流|受限|\bwarning\b|\bcaution\b|\bskipped\b|\bdeprecated\b|\brate[ -]?limit\b)/i;
const ONGOING_RESULT_RE = /成功|失败|已完成|错误|超时|出错|无法|未能|已取消|已停止|已结束|已保存|已加入|已登录|已复制|已更新|已删除|已恢复/;
const ONGOING_START_RE = /^(?:正在|等待|请稍候|稍候|准备)/;
const ONGOING_BODY_RE = /等待|请在下方|请完成|请在页面|加载中|下载中|处理中|登录中|注册中|验证中|仍在加载|请稍候|限流中|冷却中|倒计时|再等|秒后|重试中|限流冷却|限流[（(]|\b(?:loading|downloading|connecting|syncing|building|installing|fetching|processing|retrying|waiting)\b/i;

function looksArenaOngoing(raw) {
  const s = String(raw || "").trim();
  if (!s) {
    return false;
  }
  const clean = s.replace(NEGATED_KEYWORDS_RE, " ");
  if (ONGOING_RESULT_RE.test(clean)) {
    return false;
  }
  const dot = s.indexOf("·");
  const core = dot > 0 && dot < 16 ? s.slice(dot + 1).trimStart() : s;
  if (ONGOING_START_RE.test(core) || ONGOING_BODY_RE.test(core)) {
    return true;
  }
  if ((core.endsWith("…") || core.endsWith("...")) && core.length <= 96) {
    return true;
  }
  return false;
}

function inferArenaToastKind(item) {
  const raw = item.message?.raw || "";
  const parsedFraction = computeProgressFraction(item);
  if (item.hasProgress && !item.progress.state.done) {
    const st = item.progress.state;
    const hasDeterminate = (typeof st.total === "number" && st.total > 0) || (typeof st.worked === "number" && st.worked > 0) || parsedFraction !== void 0;
    const hasMultiLineStep = raw.includes("\n");
    return hasDeterminate || hasMultiLineStep ? "progress" : "spinner";
  }
  if (!item.hasActions && parsedFraction !== void 0 && looksArenaOngoing(raw)) {
    return "progress";
  }
  if (item.severity === Severity2.Error) {
    return "error";
  }
  if (item.severity === Severity2.Warning) {
    return "warning";
  }
  if (!item.hasActions && looksArenaOngoing(raw)) {
    return "spinner";
  }
  const clean = raw.replace(NEGATED_KEYWORDS_RE, " ");
  if (!item.hasActions && ERROR_KEYWORDS_RE.test(clean)) {
    return "error";
  }
  if (SUCCESS_KEYWORDS_RE.test(raw)) {
    return "success";
  }
  if (!item.hasActions && WARNING_KEYWORDS_RE.test(clean)) {
    return "warning";
  }
  return "info";
}

function getArenaLifetimeMs(kind, hasActions) {
  if (hasActions) {
    if (kind === "error") {
      return 14000;
    }
    if (kind === "warning") {
      return 11000;
    }
    return 9000;
  }
  switch (kind) {
    // hark-toast-nopersist-20261214: 进度条提示也从弹出起按"正在…"的 8 秒计时，不再常驻
    case "progress":
    case "spinner":
      return 8000;
    case "error":
      return 6500;
    case "warning":
      return 5500;
    case "success":
    case "info":
    default:
      return 3800;
  }
}

function createSvgNode(tag, attrs, doc) {
  const el = (doc || mainWindow.document).createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function renderArenaIcon(iconHost, kind, fraction) {
  clearNode(iconHost);
  iconHost.className = `arena-toast-icon kind-${kind}`;
  const svg = createSvgNode("svg", {
    viewBox: "0 0 16 16",
    width: "16",
    height: "16",
    "aria-hidden": "true",
    focusable: "false"
  });
  if (kind === "spinner" || kind === "progress") {
    const isDeterminate = typeof fraction === "number" && fraction >= 0 && fraction <= 1;
    svg.classList.add("arena-toast-ring-svg");
    if (!isDeterminate) {
      svg.classList.add("is-spinning");
    }
    svg.appendChild(createSvgNode("circle", {
      cx: "8",
      cy: "8",
      r: String(RING_RADIUS),
      fill: "none",
      "stroke-width": "2",
      class: "arena-toast-ring-track"
    }));
    const arcAttrs = {
      cx: "8",
      cy: "8",
      r: String(RING_RADIUS),
      fill: "none",
      "stroke-width": "2",
      "stroke-linecap": "round",
      class: "arena-toast-ring-arc"
    };
    if (isDeterminate) {
      const clamped = Math.max(0.02, Math.min(1, fraction));
      const dash = (clamped * RING_CIRCUMFERENCE).toFixed(2);
      arcAttrs["stroke-dasharray"] = `${dash} ${RING_CIRCUMFERENCE.toFixed(2)}`;
      arcAttrs["transform"] = "rotate(-90 8 8)";
    }
    svg.appendChild(createSvgNode("circle", arcAttrs));
    iconHost.appendChild(svg);
    return;
  }

  const badgeKind = kind === "success" || kind === "warning" || kind === "error" ? kind : "info";

  svg.appendChild(createSvgNode("circle", {
    cx: "8",
    cy: "8",
    r: "8",
    class: `arena-icon-badge-bg kind-${badgeKind}`
  }));

  if (kind === "success") {
    svg.appendChild(createSvgNode("path", {
      d: "M4.5 8.3L7.0 10.85L11.65 5.45",
      fill: "none",
      "stroke-width": "1.85",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      class: "arena-icon-badge-glyph-stroke"
    }));
  } else if (kind === "error") {
    svg.appendChild(createSvgNode("path", {
      d: "M5.35 5.35L10.65 10.65M10.65 5.35L5.35 10.65",
      fill: "none",
      "stroke-width": "1.85",
      "stroke-linecap": "round",
      class: "arena-icon-badge-glyph-stroke"
    }));
  } else if (kind === "warning") {
    svg.appendChild(createSvgNode("path", {
      d: "M8 4.35L8 8.75",
      fill: "none",
      "stroke-width": "1.9",
      "stroke-linecap": "round",
      class: "arena-icon-badge-glyph-stroke"
    }));
    svg.appendChild(createSvgNode("circle", {
      cx: "8",
      cy: "11.55",
      r: "1.08",
      class: "arena-icon-badge-glyph-fill"
    }));
  } else {
    svg.appendChild(createSvgNode("circle", {
      cx: "8",
      cy: "4.65",
      r: "1.08",
      class: "arena-icon-badge-glyph-fill"
    }));
    svg.appendChild(createSvgNode("path", {
      d: "M8 7.45L8 11.65",
      fill: "none",
      "stroke-width": "1.85",
      "stroke-linecap": "round",
      class: "arena-icon-badge-glyph-stroke"
    }));
  }

  iconHost.appendChild(svg);
}

function splitProgressMessage(item) {
  const raw = (item.message?.raw || "").replace(/(\r\n|\n|\r)/gm, " ").trim();
  const separators = [": ", "：", " · ", " — ", " - "];
  for (const sep of separators) {
    const idx = raw.indexOf(sep);
    if (idx > 0 && idx < raw.length - sep.length) {
      return {
        title: raw.slice(0, idx).trim(),
        detail: raw.slice(idx + sep.length).trim()
      };
    }
  }
  return {
    title: raw,
    detail: item.source || ""
  };
}

function computeProgressFraction(item) {
  if (item.hasProgress) {
    const st = item.progress.state;
    if (st.done) {
      return 1;
    }
    if (typeof st.total === "number" && st.total > 0) {
      const worked = typeof st.worked === "number" ? st.worked : 0;
      return Math.max(0, Math.min(1, worked / st.total));
    }
  }
  const raw = String(item.message?.raw || "");
  const byteMatch = raw.match(/(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)\s*\/\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)/i);
  if (byteMatch) {
    const unitScale = { B: 1, KB: 1024, MB: 1048576, GB: 1073741824 };
    const cur = parseFloat(byteMatch[1]) * (unitScale[byteMatch[2].toUpperCase()] || 1);
    const tot = parseFloat(byteMatch[3]) * (unitScale[byteMatch[4].toUpperCase()] || 1);
    if (tot > 0 && Number.isFinite(cur)) {
      return Math.max(0, Math.min(1, cur / tot));
    }
  }
  const pctMatch = raw.match(/(?:^|[\s(（:：·—-])(100|[1-9]?\d(?:\.\d+)?)\s*%/);
  if (pctMatch && (item.hasProgress || looksArenaOngoing(raw))) {
    const p = parseFloat(pctMatch[1]);
    if (Number.isFinite(p)) {
      return Math.max(0, Math.min(1, p / 100));
    }
  }
  return void 0;
}

// src/vs/workbench/browser/parts/notifications/notificationsToasts.ts
var NotificationsToasts = class _NotificationsToasts extends Themable {
  constructor(container3, model, instantiationService, layoutService, themeService, editorGroupService, contextKeyService, lifecycleService, hostService, environmentService, configurationService, openerService, contextMenuService, notificationService) {
    super(themeService);
    this.container = container3;
    this.model = model;
    this.instantiationService = instantiationService;
    this.layoutService = layoutService;
    this.editorGroupService = editorGroupService;
    this.contextKeyService = contextKeyService;
    this.lifecycleService = lifecycleService;
    this.hostService = hostService;
    this.environmentService = environmentService;
    this.configurationService = configurationService;
    this.openerService = openerService;
    this.contextMenuService = contextMenuService;
    this.notificationService = notificationService;
    this._onDidChangeVisibility = this._register(new Emitter());
    this.onDidChangeVisibility = this._onDidChangeVisibility.event;
    this._isVisible = false;
    this.isNotificationsCenterVisible = false;
    this.entries = [];
    this.mapNotificationToEntry = /* @__PURE__ */ new Map();
    this.nextStartSeq = 1;
    this.summaryPillEl = void 0;
    this.summaryIconEl = void 0;
    this.summaryTextEl = void 0;
    this.measureEl = void 0;
    this.measureDetailEl = void 0;
    this.actionRunner = this._register(this.instantiationService.createInstance(NotificationActionRunner));
    this.copyAction = this._register(this.instantiationService.createInstance(CopyNotificationMessageAction, CopyNotificationMessageAction.ID, CopyNotificationMessageAction.LABEL));
    this.notificationsToastsVisibleContextKey = NotificationsToastsVisibleContext.bindTo(contextKeyService);
    this.notificationFocusedContextKey = NotificationFocusedContext.bindTo(contextKeyService);
    this.notificationFocusedContextKey.set(false);
    this.pendingToasts = this._register(new PendingNotificationToasts(
      (item) => this.model.notifications.includes(item),
      (item, other) => item.equals(other),
      (callback) => {
        // hark-toast-blur-20261214: 窗口隐藏/最小化时 requestAnimationFrame 可能不跑，用 setTimeout 兜底，提示照常出现并计时
        let done = false;
        const run = () => {
          if (done) {
            return;
          }
          done = true;
          frame.dispose();
          clearTimeout(fallback);
          callback();
        };
        const frame = scheduleAtNextAnimationFrame(getWindow(this.container), run);
        const fallback = setTimeout(run, 200);
        return toDisposable(() => {
          done = true;
          frame.dispose();
          clearTimeout(fallback);
        });
      }
    ));
    this._register(toDisposable(() => this.removeToasts(true)));
    this._register(onDidChangeNotificationRowHeight(() => this.updateNotificationHeights()));
    this.registerListeners();
  }
  static {
    this.MAX_WIDTH = ARENA_COLLAPSED_TEXT_MAX + ARENA_LEFT_TEXT_OFFSET + ARENA_RIGHT_PAD;
  }
  static {
    this.MAX_NOTIFICATIONS = ARENA_MAX_TRANSIENT;
  }
  static {
    this.PURGE_TIMEOUT = {
      [Severity2.Info]: 3800,
      [Severity2.Warning]: 5500,
      [Severity2.Error]: 6500
    };
  }
  get isVisible() {
    return !!this._isVisible;
  }
  updateNotificationHeights() {
    this.relayoutAllEntries();
  }
  registerListeners() {
    this._register(this.layoutService.onDidLayoutMainContainer((dimension) => this.layout(Dimension.lift(dimension))));
    this._register(this.configurationService.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("workbench.notifications.position" /* NOTIFICATIONS_POSITION */)) {
        this.updateNotificationPosition();
        this.syncStackOrder();
      }
    }));
    this._register(this.layoutService.onDidChangePartVisibility(() => {
      this.updateTopOffset();
    }));
    this._register(this.hostService.onDidChangeFocus((focused) => {
      // hark-toast-blur-20261214: 窗口失焦/最小化/在后台时提示照常计时，不再暂停。
      // 失焦时 mouseleave 不会补发，:hover 可能残留，这里把悬停状态释放掉，免得一直停着。
      if (focused) {
        return;
      }
      for (const entry of this.entries) {
        if (entry.leaving || !entry.hovered) {
          continue;
        }
        entry.hovered = false;
        this.applyEntrySizing(entry);
        if (!entry.focused && !entry.menuOpen) {
          this.resumeEntryTimerAfterHover(entry);
        }
      }
    }));
    this.lifecycleService.when(3 /* Restored */).then(() => {
      for (const notification of [...this.model.notifications].reverse()) {
        this.addToast(notification);
      }
      this._register(this.model.onDidChangeNotification((e) => this.onDidChangeNotification(e)));
    });
    this._register(this.model.onDidChangeFilter(({ global, sources }) => {
      if (global === 1 /* ERROR */) {
        this.hide();
      } else if (sources) {
        for (const entry of [...this.entries]) {
          const srcId = entry.item.sourceId;
          if (!entry.leaving && typeof srcId === "string" && sources.get(srcId) === 1 /* ERROR */ && entry.item.severity !== Severity2.Error && entry.item.priority !== 3 /* URGENT */) {
            this.fadeOutEntry(entry, true);
          }
        }
      }
    }));
  }
  ensureContainer() {
    if (!this.notificationsToastsContainer) {
      const container = this.notificationsToastsContainer = $(".notifications-toasts.arena-notifications-toasts");
      this.container.appendChild(container);
      this.measureEl = $(".arena-toast-measure");
      this.measureDetailEl = $(".arena-toast-measure.is-detail");
      container.appendChild(this.measureEl);
      container.appendChild(this.measureDetailEl);
      this.updateNotificationPosition();
    }
    return this.notificationsToastsContainer;
  }
  stackPosition() {
    // AllDe panels share the main window's transient stack, even above a modal editor.
    return this.entries.some(({item}) => item.sourceId === "allde.allde" || item.source === "AllDe")
      ? "bottom-left" : getNotificationsPosition(this.configurationService);
  }
  updateNotificationPosition() {
    if (!this.notificationsToastsContainer) {
      return;
    }
    const position2 = this.stackPosition();
    this.notificationsToastsContainer.classList.remove("bottom-right", "bottom-left", "top-right");
    this.notificationsToastsContainer.classList.add(position2);
    this.updateTopOffset();
  }
  updateTopOffset() {
    if (!this.notificationsToastsContainer) {
      return;
    }
    const position2 = this.stackPosition();
    if (position2 === "top-right" /* TOP_RIGHT */) {
      let topOffset = ARENA_EDGE_MARGIN;
      if (this.layoutService.isVisible("workbench.parts.titlebar" /* TITLEBAR_PART */, mainWindow)) {
        topOffset = DEFAULT_CUSTOM_TITLEBAR_HEIGHT + 10;
      }
      this.notificationsToastsContainer.style.setProperty("top", `${topOffset}px`, "important");
      this.notificationsToastsContainer.style.removeProperty("bottom");
    } else {
      this.notificationsToastsContainer.style.removeProperty("top");
      const statusbarVisible = this.layoutService.isVisible("workbench.parts.statusbar" /* STATUSBAR_PART */, mainWindow);
      const bottomOffset = statusbarVisible ? 22 + ARENA_EDGE_MARGIN : ARENA_EDGE_MARGIN;
      this.notificationsToastsContainer.style.setProperty("bottom", `${bottomOffset}px`, "important");
    }
  }
  onDidChangeNotification(e) {
    switch (e.kind) {
      case 0 /* ADD */:
        return this.addToast(e.item);
      case 3 /* REMOVE */:
        return this.onModelRemoveNotification(e.item);
    }
  }
  isElementInNotificationQuarter(element) {
    const position2 = this.stackPosition();
    const domPosition = getDomNodePagePosition(element);
    const clientArea = getClientArea(this.layoutService.mainContainer);
    switch (position2) {
      case "top-right" /* TOP_RIGHT */:
        return domPosition.left > clientArea.width / 2 && domPosition.top < clientArea.height / 2;
      case "bottom-right" /* BOTTOM_RIGHT */:
        return domPosition.left > clientArea.width / 2 && domPosition.top > clientArea.height / 2;
      case "bottom-left" /* BOTTOM_LEFT */:
      default:
        return domPosition.left < clientArea.width / 2 && domPosition.top > clientArea.height / 2;
    }
  }
  isToastSuppressed(item) {
    if (this.isNotificationsCenterVisible) {
      return true;
    }
    if (this.environmentService.enableSmokeTestDriver) {
      return true;
    }
    if (item.priority === 2 /* SILENT */) {
      return true;
    }
    if (item.priority === 1 /* OPTIONAL */) {
      const activeElement = getActiveElement();
      if (isHTMLElement(activeElement) && isEditableElement(activeElement) && this.isElementInNotificationQuarter(activeElement)) {
        return true;
      }
    }
    return false;
  }
  addToast(item) {
    if (this.isToastSuppressed(item)) {
      return;
    }
    // Check if an existing active transient toast can be refreshed in-place (Arena duplicate rule)
    const refreshCandidate = this.findRefreshableDuplicate(item);
    if (refreshCandidate) {
      this.pendingToasts.remove(item);
      this.rebindEntry(refreshCandidate, item);
      return;
    }
    if (this.pendingToasts.tryReplace(item)) {
      return;
    }
    this.pendingToasts.add(item, (pendingItem, itemDisposables) => {
      const lateDuplicate = this.findRefreshableDuplicate(pendingItem);
      if (lateDuplicate) {
        itemDisposables.dispose();
        this.rebindEntry(lateDuplicate, pendingItem);
        return;
      }
      this.doAddToast(pendingItem, itemDisposables);
    });
  }
  findRefreshableDuplicate(item) {
    if (item.hasProgress && !item.progress.state.done) {
      return void 0;
    }
    const raw = item.message?.raw || "";
    const itemChannel = String(item.sourceId || item.source || "").trim();
    for (let i = this.entries.length - 1; i >= 0; i--) {
      const entry = this.entries[i];
      if (entry.leaving || entry.isPersistent) {
        continue;
      }
      if (entry.pendingModelReplacement && (entry.item.equals(item) || entry.rawText === raw)) {
        return entry;
      }
      if (!item.hasActions && !entry.item.hasActions && entry.rawText === raw) {
        return entry;
      }
      if (!item.hasActions && !entry.item.hasActions && entry.isTextOngoing && itemChannel && String(entry.item.sourceId || entry.item.source || "").trim() === itemChannel) {
        return entry;
      }
      if (entry.item.equals(item)) {
        return entry;
      }
    }
    return void 0;
  }
  onModelRemoveNotification(item) {
    this.pendingToasts.remove(item);
    const entry = this.mapNotificationToEntry.get(item);
    if (!entry || entry.leaving) {
      return;
    }
    if (entry.pendingModelReplacement) {
      return;
    }
    // NotificationsModel.addNotification closes an equal duplicate right before firing ADD.
    // Defer fade-out by one microtask so an immediate duplicate ADD refreshes in-place with zero flicker.
    entry.pendingModelReplacement = true;
    queueMicrotask(() => {
      if (!entry.pendingModelReplacement) {
        return;
      }
      entry.pendingModelReplacement = false;
      if (entry.item === item && !entry.leaving) {
        this.fadeOutEntry(entry, false);
      }
    });
  }
  measureSingleLineWidth(text, isDetail = false) {
    this.ensureContainer();
    const target = isDetail ? this.measureDetailEl : this.measureEl;
    if (!target || !text) {
      return 0;
    }
    target.textContent = text;
    const width = Math.ceil(target.getBoundingClientRect().width) + 2;
    target.textContent = "";
    return width;
  }
  getMaxAllowedPillWidth() {
    const wbWidth = this.workbenchDimensions?.width || getClientArea(this.layoutService.mainContainer || this.container).width || 960;
    return Math.max(220, wbWidth - ARENA_EDGE_MARGIN * 2);
  }
  isItemPersistentOngoing(item) {
    return !!(item.hasProgress && !item.progress.state.done);
  }
  isItemStickyPrompt(item) {
    // hark-toast-nopersist-20261214: 不再有常驻提示：带按钮的错误、_sticky 标记都按普通时长自动消失
    return false;
  }
  doAddToast(item, itemDisposables) {
    const container = this.ensureContainer();
    this.updateNotificationPosition();
    const kind = inferArenaToastKind(item);
    const isPersistent = this.isItemPersistentOngoing(item);

    const pillEl = $(".arena-toast-pill");
    pillEl.tabIndex = 0;
    pillEl.setAttribute("role", "dialog");

    const iconEl = $(".arena-toast-icon");
    const bodyEl = $(".arena-toast-body");
    const topRowEl = $(".arena-toast-top-row");
    const textWrapEl = $(".arena-toast-text-wrap");
    const textSpanEl = $(".arena-toast-text");
    const metaRightEl = $(".arena-toast-meta-right");
    const pctEl = $(".arena-toast-pct");
    const actionsEl = $(".arena-toast-actions");
    const closeLabel = ClearNotificationAction.LABEL || "Clear Notification";
    const closeBtnEl = $("button.arena-toast-close", { type: "button", title: closeLabel, "aria-label": closeLabel });
    closeBtnEl.appendChild(this.createCloseGlyph());

    const barTrackEl = $(".arena-toast-progress-track");
    const barFillEl = $(".arena-toast-progress-fill");
    barTrackEl.appendChild(barFillEl);

    const detailWrapEl = $(".arena-toast-detail-wrap");
    const detailSpanEl = $(".arena-toast-detail");
    detailWrapEl.appendChild(detailSpanEl);

    topRowEl.appendChild(textWrapEl);
    textWrapEl.appendChild(textSpanEl);
    metaRightEl.appendChild(pctEl);
    metaRightEl.appendChild(actionsEl);
    metaRightEl.appendChild(closeBtnEl);
    topRowEl.appendChild(metaRightEl);

    bodyEl.appendChild(topRowEl);
    bodyEl.appendChild(detailWrapEl);
    bodyEl.appendChild(barTrackEl);

    pillEl.appendChild(iconEl);
    pillEl.appendChild(bodyEl);

    const entry = {
      item,
      itemDisposables,
      contentDisposables: itemDisposables.add(new DisposableStore()),
      itemListeners: itemDisposables.add(new DisposableStore()),
      pillEl,
      iconEl,
      bodyEl,
      topRowEl,
      textWrapEl,
      textSpanEl,
      metaRightEl,
      pctEl,
      actionsEl,
      closeBtnEl,
      barTrackEl,
      barFillEl,
      detailWrapEl,
      detailSpanEl,
      kind,
      isPersistent,
      isStickyPrompt: this.isItemStickyPrompt(item),
      isTextOngoing: !isPersistent && kind === "spinner",
      startSeq: isPersistent ? this.nextStartSeq++ : 0,
      createdAt: Date.now(),
      rawText: item.message?.raw || "",
      hovered: false,
      focused: false,
      menuOpen: false,
      leaving: false,
      hiddenByCap: false,
      pendingModelReplacement: false,
      timerHandle: void 0,
      timerStartedAt: 0,
      remainingMs: getArenaLifetimeMs(kind, item.hasActions),
      collapsedWidth: 160,
      expandedWidth: 160,
      needsMultilineOnHover: false,
      titleOverflows: false,
      detailOverflows: false
    };

    // Mount container & make visible BEFORE measuring text width so getBoundingClientRect() is live (not display:none)
    this.setContainerVisible(true);
    container.appendChild(pillEl);

    this.setupPillInteractions(entry);
    this.bindItemListeners(entry);
    this.renderEntryContent(entry);

    this.entries.push(entry);
    this.mapNotificationToEntry.set(item, entry);

    this.enforceTransientCap(entry);
    this.syncStackOrder();

    item.updateVisibility(true);

    scheduleAtNextAnimationFrame(getWindow(container), () => {
      if (!entry.leaving) {
        pillEl.classList.add("is-mounted");
      }
    });

    this.scheduleEntryLifetime(entry);
  }
  createCloseGlyph() {
    const svg = createSvgNode("svg", {
      viewBox: "0 0 12 12",
      width: "11",
      height: "11",
      "aria-hidden": "true",
      focusable: "false"
    });
    svg.appendChild(createSvgNode("path", {
      d: "M3 3L9 9M9 3L3 9",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round"
    }));
    return svg;
  }
  setupPillInteractions(entry) {
    const { pillEl, closeBtnEl, itemDisposables } = entry;

    // hark-toast-autodismiss-20261214: 左下角胶囊弹在静止的鼠标下面时，Chromium 布局后补发的 mouseenter / 零位移 mousemove
    // 会被当成悬停而一直暂停计时，提示就停着直到点一下。改成鼠标真的在胶囊上移动（有位移）才算悬停。
    itemDisposables.add(addDisposableListener(pillEl, "mousemove", (e) => {
      if (entry.leaving || entry.hovered) {
        return;
      }
      if (!e.movementX && !e.movementY) {
        return;
      }
      entry.hovered = true;
      this.pauseEntryTimer(entry);
      this.ocStartPauseWatch(entry);
      this.applyEntrySizing(entry);
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.MOUSE_DOWN, () => {
      // 记住点胶囊之前的焦点（多半是对话输入框），点掉后把焦点还回去，不再塞给下一条提示
      const active = pillEl.ownerDocument.activeElement;
      if (active && active !== pillEl.ownerDocument.body && !this.notificationsToastsContainer?.contains(active)) {
        entry.ocFocusReturn = active;
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.MOUSE_LEAVE, () => {
      if (entry.leaving || !entry.hovered) {
        return;
      }
      entry.hovered = false;
      this.applyEntrySizing(entry);
      if (!entry.focused && !entry.menuOpen) {
        this.resumeEntryTimerAfterHover(entry);
      }
    }));

    const focusTracker = itemDisposables.add(trackFocus(pillEl));
    itemDisposables.add(focusTracker.onDidFocus(() => {
      if (entry.leaving) {
        return;
      }
      // hark-toast-autodismiss-20261214: 只有键盘焦点（:focus-visible：Tab、聚焦通知命令）才暂停自动消失；
      // 鼠标点击带来的焦点、或关掉上一条后程序把焦点移到这一条，都不再让提示一直停着。
      let ocKeyboardFocus = true;
      try { ocKeyboardFocus = pillEl.matches(":focus-visible"); } catch { }
      if (!ocKeyboardFocus) {
        entry.ocPointerFocus = true;
        return;
      }
      entry.ocPointerFocus = false;
      entry.focused = true;
      this.notificationFocusedContextKey.set(true);
      this.pauseEntryTimer(entry);
      this.ocStartPauseWatch(entry);
      this.applyEntrySizing(entry);
    }));
    itemDisposables.add(focusTracker.onDidBlur(() => {
      if (entry.ocPointerFocus && !entry.focused) {
        // 鼠标焦点从没暂停过计时，失焦时也不用重排计时
        entry.ocPointerFocus = false;
        return;
      }
      entry.focused = false;
      if (!this.hasSomeFocusedToast()) {
        this.notificationFocusedContextKey.set(false);
      }
      if (!entry.leaving) {
        this.applyEntrySizing(entry);
        if (!entry.hovered && !entry.menuOpen) {
          this.resumeEntryTimerAfterHover(entry);
        }
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.KEY_DOWN, (e) => {
      if (entry.leaving) {
        return;
      }
      if (e.key === "Escape" || e.key === "Delete") {
        {
          EventHelper.stop(e, true);
          if (!entry.item.hasProgress) {
            entry.item.close();
          } else {
            this.fadeOutEntry(entry, true);
          }
        }
        return;
      }
      if ((e.key === "Enter" || e.key === " ") && e.target === pillEl) {
        const primary = entry.item.actions?.primary || [];
        if (primary.length === 1 && primary[0].enabled && !(primary[0] instanceof ChoiceAction)) {
          EventHelper.stop(e, true);
          this.createClosingRunner(entry.item).run(primary[0]);
        } else if (primary.length === 0) {
          EventHelper.stop(e, true);
          this.dismissEntry(entry, true);
        }
      }
    }));

    itemDisposables.add(addDisposableListener(closeBtnEl, EventType.CLICK, (e) => {
      EventHelper.stop(e, true);
      if (entry.leaving) {
        return;
      }
      if (!entry.item.hasProgress) {
        entry.item.close();
      } else {
        this.fadeOutEntry(entry, true);
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.MOUSE_UP, (e) => {
      if (e.button === 1) {
        EventHelper.stop(e, true);
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.AUXCLICK, (e) => {
      if (!entry.item.hasProgress && e.button === 1) {
        EventHelper.stop(e, true);
        entry.item.close();
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.CLICK, (e) => {
      if (entry.leaving) {
        return;
      }
      const target = e.target;
      if (isHTMLElement(target) && target.closest("a, button, .arena-toast-actions")) {
        return;
      }
      // Arena click-to-dismiss rule: clicking a non-persistent toast dismisses it immediately
      // hark-toast-nopersist-20261214: 点击胶囊（含进行中的）立即关闭，与自动消失走同一个 dismissEntry
      if (!entry.item.hasActions) {
        EventHelper.stop(e, true);
        this.dismissEntry(entry, true);
      }
    }));

    itemDisposables.add(addDisposableListener(pillEl, EventType.CONTEXT_MENU, (e) => {
      EventHelper.stop(e, true);
      const runner = entry.contentDisposables.add(this.createClosingRunner(entry.item));
      this.openEntryContextMenu(entry, e, () => this.buildEntryMenuActions(entry, true), runner);
    }));
  }
  createClosingRunner(targetItem) {
    const outerRunner = this.actionRunner;
    return new class extends ActionRunner {
      async runAction(action) {
        await outerRunner.run(action, targetItem);
        if (!(action instanceof ChoiceAction) || !action.keepOpen) {
          targetItem.close();
        }
      }
    }();
  }
  buildEntryMenuActions(entry, includeCopyAndClear) {
    const item = entry.item;
    const actions = [];
    const source = { id: item.sourceId, label: item.source };
    if (isNotificationSource(source)) {
      const isSourceFiltered = this.notificationService.getFilter(source) === 1 /* ERROR */;
      actions.push(toAction({
        id: source.id,
        label: isSourceFiltered ? localize(6857, null, source.label) : localize(6856, null, source.label),
        run: () => this.notificationService.setFilter({
          ...source,
          filter: isSourceFiltered ? 0 /* OFF */ : 1 /* ERROR */
        })
      }));
    }
    if (isNonEmptyArray(item.actions?.secondary)) {
      if (actions.length > 0) {
        actions.push(new Separator());
      }
      actions.push(...item.actions.secondary);
    }
    if (includeCopyAndClear) {
      if (actions.length > 0) {
        actions.push(new Separator());
      }
      actions.push(this.copyAction);
      if (!entry.isPersistent && !item.hasProgress) {
        const clearAct = entry.contentDisposables.add(this.instantiationService.createInstance(ClearNotificationAction, ClearNotificationAction.ID, ClearNotificationAction.LABEL));
        actions.push(clearAct);
      }
    }
    return actions;
  }
  openEntryContextMenu(entry, anchor, getActions, actionRunner) {
    entry.menuOpen = true;
    this.pauseEntryTimer(entry);
    this.ocStartPauseWatch(entry);
    this.applyEntrySizing(entry);
    this.contextMenuService.showContextMenu({
      getAnchor: () => anchor,
      getActions,
      getActionsContext: () => entry.item,
      actionRunner,
      onHide: () => {
        entry.menuOpen = false;
        if (!entry.leaving && this.entries.includes(entry)) {
          this.applyEntrySizing(entry);
          if (!entry.hovered && !entry.focused) {
            this.resumeEntryTimerAfterHover(entry);
          }
        }
      }
    });
  }
  hasSomeFocusedToast() {
    for (const entry of this.entries) {
      if (!entry.leaving && entry.focused) {
        return true;
      }
    }
    return false;
  }
  bindItemListeners(entry) {
    entry.itemListeners.clear();
    const item = entry.item;
    entry.itemListeners.add(Event2.once(item.onDidClose)(() => {
      this.onModelRemoveNotification(item);
    }));
    entry.itemListeners.add(item.onDidChangeContent((e) => {
      if (entry.leaving) {
        return;
      }
      const wasPersistent = entry.isPersistent;
      const nowPersistent = this.isItemPersistentOngoing(item);
      entry.rawText = item.message?.raw || "";
      entry.kind = inferArenaToastKind(item);
      entry.isPersistent = nowPersistent;
      entry.isStickyPrompt = this.isItemStickyPrompt(item);
      entry.isTextOngoing = !nowPersistent && entry.kind === "spinner";

      if (!wasPersistent && nowPersistent) {
        // hark-toast-nopersist-20261214: 变成进行中不再停掉计时
        entry.startSeq = this.nextStartSeq++;
        if (!entry.timerHandle && !entry.hovered && !entry.focused && !entry.menuOpen) {
          entry.remainingMs = getArenaLifetimeMs(entry.kind, item.hasActions);
          this.scheduleEntryLifetime(entry);
        }
      } else if (wasPersistent && !nowPersistent) {
        // Arena ToResult in-place morph: ongoing task completed without immediate close -> morph to result pill!
        entry.startSeq = 0;
        entry.createdAt = Date.now();
        entry.remainingMs = getArenaLifetimeMs(entry.kind, item.hasActions);
        this.enforceTransientCap(entry);
        this.scheduleEntryLifetime(entry);
      } else if (!nowPersistent && (e.kind === 0 /* SEVERITY */ || e.kind === 1 /* MESSAGE */ || e.kind === 2 /* ACTIONS */)) {
        entry.remainingMs = getArenaLifetimeMs(entry.kind, item.hasActions);
        if (!entry.hovered && !entry.focused && !entry.menuOpen) {
          this.scheduleEntryLifetime(entry);
        }
      }

      this.renderEntryContent(entry);
      this.syncStackOrder();
    }));
  }
  rebindEntry(entry, newItem) {
    const oldItem = entry.item;
    const wasTextOngoing = entry.isTextOngoing && !oldItem.hasProgress;
    entry.pendingModelReplacement = false;
    if (oldItem !== newItem) {
      this.mapNotificationToEntry.delete(oldItem);
      oldItem.updateVisibility(false);
      if (wasTextOngoing) {
        try { oldItem.close(); } catch { }
      }
      entry.item = newItem;
      this.mapNotificationToEntry.set(newItem, entry);
      this.bindItemListeners(entry);
      newItem.updateVisibility(true);
    }
    entry.rawText = newItem.message?.raw || "";
    entry.kind = inferArenaToastKind(newItem);
    entry.isPersistent = this.isItemPersistentOngoing(newItem);
    entry.isStickyPrompt = this.isItemStickyPrompt(newItem);
    entry.isTextOngoing = !entry.isPersistent && entry.kind === "spinner";
    entry.createdAt = Date.now();
    entry.remainingMs = getArenaLifetimeMs(entry.kind, newItem.hasActions);
    this.renderEntryContent(entry);
    this.syncStackOrder();
    if (!entry.hovered && !entry.focused && !entry.menuOpen) {
      this.scheduleEntryLifetime(entry);
    }
  }
  renderEntryContent(entry) {
    const { item } = entry;
    entry.contentDisposables.clear();

    const kind = entry.kind;
    const fraction = computeProgressFraction(item);
    const hasActions = item.hasActions;
    const isProgressLayout = kind === "progress";

    entry.pillEl.classList.toggle("mode-progress", isProgressLayout);
    entry.pillEl.classList.toggle("mode-action", !isProgressLayout && hasActions);
    entry.pillEl.classList.toggle("mode-compact", !isProgressLayout && !hasActions);
    entry.pillEl.classList.toggle("is-persistent", entry.isPersistent);
    entry.pillEl.dataset.kind = kind;
    const ariaText = item.source ? localize(6852, null, item.message.raw, item.source) : localize(6851, null, item.message.raw);
    entry.pillEl.setAttribute("aria-label", withSeverityPrefix(ariaText, item.severity));

    renderArenaIcon(entry.iconEl, kind, fraction);

    clearNode(entry.textSpanEl);
    clearNode(entry.detailSpanEl);
    clearNode(entry.actionsEl);

    let measuredTitleText = "";
    let measuredDetailText = "";

    if (isProgressLayout) {
      const { title, detail } = splitProgressMessage(item);
      measuredTitleText = title;
      measuredDetailText = detail || "";
      entry.textSpanEl.textContent = title;
      entry.detailSpanEl.textContent = measuredDetailText;
      const showDetail = measuredDetailText.length > 0;
      entry.pillEl.classList.toggle("no-detail", !showDetail);

      if (typeof fraction === "number") {
        const pct = Math.floor(Math.max(0, Math.min(1, fraction)) * 100);
        entry.pctEl.textContent = `${pct}%`;
        entry.pctEl.style.display = "";
        entry.barFillEl.classList.remove("is-indeterminate");
        entry.barFillEl.style.width = `${Math.max(0, Math.min(100, fraction * 100)).toFixed(1)}%`;
      } else {
        entry.pctEl.textContent = "";
        entry.pctEl.style.display = "none";
        entry.barFillEl.style.width = "";
        entry.barFillEl.classList.add("is-indeterminate");
      }
      entry.barTrackEl.style.display = "";
      entry.detailWrapEl.style.display = showDetail ? "" : "none";
    } else {
      entry.pillEl.classList.remove("no-detail");
      const rawClean = (item.message?.raw || "").replace(/(\r\n|\n|\r)/gm, " ").trim();
      const showSourcePrefix = !!(hasActions && item.source && !rawClean.includes(String(item.source)));
      if (showSourcePrefix) {
        const srcSpan = $("span.arena-toast-source");
        srcSpan.textContent = `${item.source} · `;
        entry.textSpanEl.appendChild(srcSpan);
      }
      const renderedMsg = NotificationMessageRenderer.render(item.message, {
        callback: (link2) => {
          this.openerService.open(URI.parse(link2), { allowCommands: true });
        },
        toDispose: entry.contentDisposables
      });
      entry.textSpanEl.appendChild(renderedMsg);
      const plainRendered = (renderedMsg.textContent || rawClean).replace(/(\r\n|\n|\r)/gm, " ").trim();
      measuredTitleText = showSourcePrefix ? `${item.source} · ${plainRendered}` : plainRendered;
      entry.pctEl.textContent = "";
      entry.pctEl.style.display = "none";
      entry.barTrackEl.style.display = "none";
      entry.detailWrapEl.style.display = "none";
    }

    let actionsWidth = 0;
    const primaryActions = item.actions?.primary || [];
    if (primaryActions.length > 0) {
      const btnRunner = entry.contentDisposables.add(this.createClosingRunner(item));

      for (let i = 0; i < primaryActions.length; i++) {
        const action = primaryActions[i];
        const btn = $(`button.arena-toast-btn${i === 0 ? ".is-primary" : ""}`, {
          type: "button",
          title: action.tooltip || action.label
        }, action.label);
        if (!action.enabled) {
          btn.disabled = true;
        }
        entry.contentDisposables.add(addDisposableListener(btn, EventType.CLICK, (e) => {
          EventHelper.stop(e, true);
          if (!btn.disabled) {
            btnRunner.run(action);
          }
        }));
        if (typeof action.onDidChange === "function") {
          entry.contentDisposables.add(action.onDidChange((ev) => {
            if (ev?.enabled !== void 0) {
              btn.disabled = !action.enabled;
            }
            if (ev?.label !== void 0) {
              btn.textContent = action.label;
            }
          }));
        }
        entry.actionsEl.appendChild(btn);
        actionsWidth += this.measureSingleLineWidth(action.label, true) + 22;

        if (action instanceof ChoiceAction && isNonEmptyArray(action.menu)) {
          const dropBtn = $("button.arena-toast-btn.is-dropdown", {
            type: "button",
            title: ConfigureNotificationAction.LABEL || "More Actions",
            "aria-label": ConfigureNotificationAction.LABEL || "More Actions",
            "aria-haspopup": "menu"
          }, "▾");
          entry.contentDisposables.add(addDisposableListener(dropBtn, EventType.CLICK, (e) => {
            EventHelper.stop(e, true);
            this.openEntryContextMenu(entry, dropBtn, () => action.menu, btnRunner);
          }));
          entry.actionsEl.appendChild(dropBtn);
          actionsWidth += 24;
        }
      }
      entry.actionsEl.style.display = "";
    } else {
      entry.actionsEl.style.display = "none";
    }

    // Secondary choices & source filter menu must be discoverable and keyboard-accessible.
    const secondaryActions = item.actions?.secondary || [];
    const hasSourceMenu = isNotificationSource({ id: item.sourceId, label: item.source });
    const showMoreBtn = secondaryActions.length > 0 || (hasActions && hasSourceMenu);
    if (showMoreBtn) {
      const moreBtn = $("button.arena-toast-btn.is-dropdown", {
        type: "button",
        title: ConfigureNotificationAction.LABEL || "More Actions",
        "aria-label": ConfigureNotificationAction.LABEL || "More Actions",
        "aria-haspopup": "menu"
      }, "⋯");
      const secondaryRunner = entry.contentDisposables.add(this.createClosingRunner(item));
      entry.contentDisposables.add(addDisposableListener(moreBtn, EventType.CLICK, (e) => {
        EventHelper.stop(e, true);
        this.openEntryContextMenu(entry, moreBtn, () => this.buildEntryMenuActions(entry, false), secondaryRunner);
      }));
      entry.actionsEl.appendChild(moreBtn);
      entry.actionsEl.style.display = "";
      actionsWidth += 24;
    }

    const showCloseBtn = !entry.isPersistent && (hasActions || entry.isStickyPrompt);
    entry.closeBtnEl.style.display = showCloseBtn ? "" : "none";
    if (showCloseBtn) {
      actionsWidth += 22;
    }

    const hasPct = !!entry.pctEl.textContent;
    const hasMetaRight = hasPct || primaryActions.length > 0 || showMoreBtn || showCloseBtn;
    entry.metaRightEl.style.display = hasMetaRight ? "" : "none";
    const measuredMetaW = hasMetaRight
      ? Math.max(Math.ceil(entry.metaRightEl.getBoundingClientRect().width), (hasPct ? 30 : 0) + actionsWidth)
      : 0;

    // Compute exact Arena collapsed & hover-expanded widths
    const maxPillW = this.getMaxAllowedPillWidth();
    const naturalTitleW = this.measureSingleLineWidth(measuredTitleText, false);
    const naturalDetailW = isProgressLayout ? this.measureSingleLineWidth(measuredDetailText, true) : 0;

    if (isProgressLayout) {
      const rightReserve = hasMetaRight ? measuredMetaW + 8 : 0;
      const baseTextSlot = ARENA_PROGRESS_TEXT_WIDTH;
      entry.collapsedWidth = Math.min(maxPillW, ARENA_LEFT_TEXT_OFFSET + baseTextSlot + rightReserve + ARENA_RIGHT_PAD);
      const fullNeededTextW = Math.max(baseTextSlot, naturalTitleW, naturalDetailW - rightReserve);
      const idealExpandedW = ARENA_LEFT_TEXT_OFFSET + fullNeededTextW + rightReserve + ARENA_RIGHT_PAD;
      entry.expandedWidth = Math.min(maxPillW, Math.max(entry.collapsedWidth, idealExpandedW));
      entry.titleOverflows = naturalTitleW > baseTextSlot + 2;
      entry.detailOverflows = naturalDetailW > (baseTextSlot + rightReserve) + 2;
      entry.needsMultilineOnHover = idealExpandedW > maxPillW;
    } else {
      const rightReserve = hasMetaRight ? measuredMetaW + 8 : 0;
      const collapsedTextCap = hasActions ? Math.max(180, ARENA_COLLAPSED_TEXT_MAX - Math.min(140, rightReserve)) : ARENA_COLLAPSED_TEXT_MAX;
      const collapsedTextW = Math.min(naturalTitleW, collapsedTextCap);
      entry.collapsedWidth = Math.min(
        maxPillW,
        Math.max(88, ARENA_LEFT_TEXT_OFFSET + collapsedTextW + rightReserve + ARENA_RIGHT_PAD)
      );
      const actualCollapsedTextSlot = Math.max(40, entry.collapsedWidth - ARENA_LEFT_TEXT_OFFSET - rightReserve - ARENA_RIGHT_PAD);
      const idealExpandedW = ARENA_LEFT_TEXT_OFFSET + naturalTitleW + rightReserve + ARENA_RIGHT_PAD;
      entry.expandedWidth = Math.min(maxPillW, Math.max(entry.collapsedWidth, idealExpandedW));
      entry.titleOverflows = naturalTitleW > actualCollapsedTextSlot + 2;
      entry.detailOverflows = false;
      entry.needsMultilineOnHover = idealExpandedW > maxPillW;
    }

    this.applyEntrySizing(entry);
  }
  applyEntrySizing(entry) {
    const isExpanded = entry.hovered || entry.focused || entry.menuOpen;
    const targetW = isExpanded ? entry.expandedWidth : entry.collapsedWidth;
    entry.pillEl.style.width = `${targetW}px`;
    entry.pillEl.classList.toggle("is-hovered", isExpanded);
    entry.pillEl.classList.toggle("is-multiline", isExpanded && entry.needsMultilineOnHover);
    entry.textWrapEl.classList.toggle("is-faded", !isExpanded && entry.titleOverflows);
    entry.detailWrapEl.classList.toggle("is-faded", !isExpanded && entry.detailOverflows);
  }
  relayoutAllEntries() {
    if (!this._isVisible) {
      return;
    }
    for (const entry of this.entries) {
      if (!entry.leaving) {
        this.renderEntryContent(entry);
      }
    }
  }
  // hark-toast-nopersist-20261214: 所有左下角提示（进行中/带按钮/错误/sticky）一律有限时长，到点走与点击相同的 dismissEntry
  dismissEntry(entry, fast) {
    this.fadeOutEntry(entry, fast);
  }
  ocStopPauseWatch(entry) {
    if (entry.ocPauseWatch) {
      clearInterval(entry.ocPauseWatch);
      entry.ocPauseWatch = void 0;
    }
  }
  ocStartPauseWatch(entry) {
    // 悬停/键盘焦点/菜单暂停后定期核对：mouseleave/blur 漏发时也会恢复计时，不会永久停住
    if (entry.ocPauseWatch) {
      return;
    }
    entry.ocPauseWatch = setInterval(() => {
      if (entry.leaving || !this.entries.includes(entry)) {
        this.ocStopPauseWatch(entry);
        return;
      }
      let changed = false;
      if (entry.hovered) {
        let stillHover = true;
        try { stillHover = entry.pillEl.matches(":hover"); } catch { }
        // hark-toast-blur-20261214: 窗口不在前台时残留的 :hover 不算悬停
        if (!this.hostService.hasFocus) {
          stillHover = false;
        }
        if (!stillHover) {
          entry.hovered = false;
          changed = true;
        }
      }
      if (entry.focused && (!this.hostService.hasFocus || !isAncestorOfActiveElement(entry.pillEl))) {
        entry.focused = false;
        changed = true;
        if (!this.hasSomeFocusedToast()) {
          this.notificationFocusedContextKey.set(false);
        }
      }
      if (!entry.hovered && !entry.focused && !entry.menuOpen) {
        this.ocStopPauseWatch(entry);
        if (changed) {
          this.applyEntrySizing(entry);
        }
        if (!entry.timerHandle) {
          this.resumeEntryTimerAfterHover(entry);
        }
      }
    }, 1500);
  }
  scheduleEntryLifetime(entry) {
    this.clearEntryTimer(entry);
    if (entry.leaving) {
      return;
    }
    this.armEntryTimer(entry, entry.remainingMs);
  }
  armEntryTimer(entry, durationMs) {
    this.clearEntryTimer(entry);
    const ms = Math.max(150, durationMs);
    entry.remainingMs = ms;
    entry.timerStartedAt = Date.now();
    entry.timerHandle = setTimeout(() => {
      entry.timerHandle = void 0;
      if (!entry.leaving && !entry.hovered && !entry.focused && !entry.menuOpen) {
        this.dismissEntry(entry, false);
      }
    }, ms);
  }
  pauseEntryTimer(entry) {
    if (entry.timerHandle) {
      const elapsed = Date.now() - entry.timerStartedAt;
      entry.remainingMs = Math.max(ARENA_HOVER_GRACE_MS, entry.remainingMs - elapsed);
      clearTimeout(entry.timerHandle);
      entry.timerHandle = void 0;
    }
  }
  resumeEntryTimerAfterHover(entry) {
    if (entry.leaving) {
      return;
    }
    // Arena BrowserToast rule: leaving hover grants a crisp 1200ms post-hover grace on transient pills
    const nextMs = entry.item.hasActions ? Math.max(ARENA_HOVER_GRACE_MS, entry.remainingMs) : ARENA_HOVER_GRACE_MS;
    entry.remainingMs = nextMs;
    this.scheduleEntryLifetime(entry);
  }
  clearEntryTimer(entry) {
    if (entry.leaving) {
      this.ocStopPauseWatch(entry);
    }
    if (entry.timerHandle) {
      clearTimeout(entry.timerHandle);
      entry.timerHandle = void 0;
    }
  }
  enforceTransientCap(exemptEntry) {
    const activeTransients = this.entries.filter((e) => !e.leaving && !e.isPersistent);
    if (activeTransients.length <= ARENA_MAX_TRANSIENT) {
      return;
    }
    activeTransients.sort((a, b) => a.createdAt - b.createdAt);
    let excess = activeTransients.length - ARENA_MAX_TRANSIENT;
    for (const candidate of activeTransients) {
      if (excess <= 0) {
        break;
      }
      if (candidate === exemptEntry) {
        continue;
      }
      this.fadeOutEntry(candidate, false);
      excess--;
    }
  }
  ensureSummaryPill() {
    if (!this.summaryPillEl) {
      const container = this.ensureContainer();
      const pill = this.summaryPillEl = $(".arena-toast-pill.mode-compact.is-summary.is-mounted");
      pill.tabIndex = 0;
      pill.setAttribute("role", "button");
      const icon = this.summaryIconEl = $(".arena-toast-icon");
      renderArenaIcon(icon, "spinner", void 0);
      const body = $(".arena-toast-body");
      const row = $(".arena-toast-top-row");
      const wrap = $(".arena-toast-text-wrap");
      const text = this.summaryTextEl = $(".arena-toast-text");
      wrap.appendChild(text);
      row.appendChild(wrap);
      body.appendChild(row);
      pill.appendChild(icon);
      pill.appendChild(body);
      this._register(addDisposableListener(pill, EventType.CLICK, (e) => {
        EventHelper.stop(e, true);
        const cmd = CommandsRegistry.getCommand(SHOW_NOTIFICATIONS_CENTER);
        if (cmd) {
          this.instantiationService.invokeFunction(cmd.handler);
        }
      }));
      container.appendChild(pill);
    }
    return this.summaryPillEl;
  }
  syncStackOrder() {
    this.updateNotificationPosition();
    if (!this.notificationsToastsContainer) {
      return;
    }
    const position2 = this.stackPosition();
    const isTopDown = position2 === "top-right" /* TOP_RIGHT */;

    const persistentAll = this.entries
      .filter((e) => e.isPersistent && !e.leaving)
      .sort((a, b) => a.startSeq - b.startSeq);

    const visiblePersistent = persistentAll.slice(0, ARENA_MAX_PERSISTENT);
    const hiddenPersistent = persistentAll.slice(ARENA_MAX_PERSISTENT);

    for (const p of visiblePersistent) {
      if (p.hiddenByCap) {
        p.hiddenByCap = false;
        p.pillEl.style.display = "";
      }
    }
    for (const p of hiddenPersistent) {
      p.hiddenByCap = true;
      p.pillEl.style.display = "none";
    }

    const transients = this.entries
      .filter((e) => !e.isPersistent)
      .sort((a, b) => a.createdAt - b.createdAt);

    let summaryEl;
    if (hiddenPersistent.length > 0) {
      summaryEl = this.ensureSummaryPill();
      const label = `另有 ${hiddenPersistent.length} 项进行中`;
      if (this.summaryTextEl && this.summaryTextEl.textContent !== label) {
        this.summaryTextEl.textContent = label;
        const w = ARENA_LEFT_TEXT_OFFSET + this.measureSingleLineWidth(label, false) + ARENA_RIGHT_PAD;
        summaryEl.style.width = `${w}px`;
      }
      summaryEl.style.display = "";
    } else if (this.summaryPillEl) {
      this.summaryPillEl.style.display = "none";
    }

    // Bottom-up stack (bottom-left / bottom-right):
    //   top -> bottom in DOM: [older transients ... newest transient], [summary if any], [newest persistent ... oldest persistent at very bottom]
    // Top-down stack (top-right):
    //   top -> bottom in DOM: [oldest persistent ... newest persistent], [summary if any], [newest transient ... older transients]
    const orderedEls = [];
    if (isTopDown) {
      for (const p of visiblePersistent) {
        orderedEls.push(p.pillEl);
      }
      if (summaryEl) {
        orderedEls.push(summaryEl);
      }
      for (let i = transients.length - 1; i >= 0; i--) {
        orderedEls.push(transients[i].pillEl);
      }
    } else {
      for (const t of transients) {
        orderedEls.push(t.pillEl);
      }
      if (summaryEl) {
        orderedEls.push(summaryEl);
      }
      for (let i = visiblePersistent.length - 1; i >= 0; i--) {
        orderedEls.push(visiblePersistent[i].pillEl);
      }
    }

    for (const el of orderedEls) {
      if (el.parentElement !== this.notificationsToastsContainer || this.notificationsToastsContainer.lastElementChild !== el) {
        this.notificationsToastsContainer.appendChild(el);
      }
    }
  }
  fadeOutEntry(entry, fast) {
    if (entry.leaving) {
      return;
    }
    entry.leaving = true;
    entry.pendingModelReplacement = false;
    this.clearEntryTimer(entry);
    entry.pillEl.classList.toggle("is-fast-leave", !!fast);
    entry.pillEl.classList.add("is-leaving");
    entry.pillEl.classList.remove("is-mounted");

    const ms = fast ? ARENA_FAST_FADE_OUT_MS : ARENA_FADE_OUT_MS;
    const reduceMotion = this.container.classList.contains("monaco-reduce-motion");
    if (reduceMotion) {
      this.finalizeRemoveEntry(entry);
      return;
    }
    setTimeout(() => {
      this.finalizeRemoveEntry(entry);
    }, ms);
  }
  finalizeRemoveEntry(entry) {
    const idx = this.entries.indexOf(entry);
    if (idx >= 0) {
      this.entries.splice(idx, 1);
    }
    if (this.mapNotificationToEntry.get(entry.item) === entry) {
      this.mapNotificationToEntry.delete(entry.item);
      entry.item.updateVisibility(false);
    }
    const wasFocused = entry.focused || isAncestorOfActiveElement(entry.pillEl);
    // hark-toast-autodismiss-20261214: 用鼠标点掉的提示把焦点还给点击前的位置（键盘操作仍按原来移到下一条）
    const ocFocusReturn = wasFocused && !entry.focused && entry.ocFocusReturn && entry.ocFocusReturn.isConnected ? entry.ocFocusReturn : null;
    entry.pillEl.remove();
    dispose(entry.itemDisposables);

    if (!this.hasSomeFocusedToast()) {
      this.notificationFocusedContextKey.set(false);
    }

    this.syncStackOrder();

    if (this.entries.length === 0) {
      this.setContainerVisible(false);
      if (ocFocusReturn) {
        ocFocusReturn.focus();
      } else if (wasFocused) {
        this.editorGroupService.activeGroup?.focus();
      }
    } else if (ocFocusReturn) {
      ocFocusReturn.focus();
    } else if (wasFocused) {
      if (!this.focusLast()) {
        this.editorGroupService.activeGroup?.focus();
      }
    }
  }
  removeToasts(immediate = false) {
    this.pendingToasts.clear();
    for (const entry of [...this.entries]) {
      if (immediate) {
        this.clearEntryTimer(entry);
        this.ocStopPauseWatch(entry);
        if (this.mapNotificationToEntry.get(entry.item) === entry) {
          this.mapNotificationToEntry.delete(entry.item);
          entry.item.updateVisibility(false);
        }
        entry.pillEl.remove();
        dispose(entry.itemDisposables);
      } else {
        this.fadeOutEntry(entry, true);
      }
    }
    if (immediate) {
      this.entries.length = 0;
      if (this.summaryPillEl) {
        this.summaryPillEl.style.display = "none";
      }
      this.notificationFocusedContextKey.set(false);
      this.setContainerVisible(false);
    }
  }
  setContainerVisible(visible) {
    if (this._isVisible === visible) {
      return;
    }
    this._isVisible = visible;
    this.notificationsToastsContainer?.classList.toggle("visible", visible);
    this.notificationsToastsVisibleContextKey.set(visible);
    this._onDidChangeVisibility.fire();
  }
  hide() {
    const focusEditor = this.notificationsToastsContainer ? isAncestorOfActiveElement(this.notificationsToastsContainer) : false;
    this.removeToasts(true);
    if (focusEditor) {
      this.editorGroupService.activeGroup?.focus();
    }
  }
  getNavigablePills() {
    if (!this.notificationsToastsContainer || !this._isVisible) {
      return [];
    }
    return Array.from(this.notificationsToastsContainer.querySelectorAll(".arena-toast-pill"))
      .filter((el) => isHTMLElement(el) && el.style.display !== "none" && !el.classList.contains("is-leaving"));
  }
  focus() {
    const pills = this.getNavigablePills();
    if (pills.length === 0) {
      return false;
    }
    pills[pills.length - 1].focus();
    return true;
  }
  focusNext() {
    const pills = this.getNavigablePills();
    if (pills.length === 0) {
      return false;
    }
    const active = getActiveElement();
    const idx = pills.findIndex((p) => p === active || p.contains(active));
    const nextIdx = idx < 0 ? 0 : Math.min(pills.length - 1, idx + 1);
    pills[nextIdx].focus();
    return true;
  }
  focusPrevious() {
    const pills = this.getNavigablePills();
    if (pills.length === 0) {
      return false;
    }
    const active = getActiveElement();
    const idx = pills.findIndex((p) => p === active || p.contains(active));
    const prevIdx = idx <= 0 ? 0 : idx - 1;
    pills[prevIdx].focus();
    return true;
  }
  focusFirst() {
    const pills = this.getNavigablePills();
    if (pills.length === 0) {
      return false;
    }
    pills[0].focus();
    return true;
  }
  focusLast() {
    const pills = this.getNavigablePills();
    if (pills.length === 0) {
      return false;
    }
    pills[pills.length - 1].focus();
    return true;
  }
  update(isCenterVisible) {
    if (this.isNotificationsCenterVisible !== isCenterVisible) {
      this.isNotificationsCenterVisible = isCenterVisible;
      if (this.isNotificationsCenterVisible) {
        this.removeToasts(true);
      }
    }
  }
  layout(dimension) {
    this.workbenchDimensions = dimension;
    this.updateTopOffset();
    if (this._isVisible) {
      this.relayoutAllEntries();
    }
  }
};

NotificationsToasts = __decorateClass([
  __decorateParam(2, IInstantiationService),
  __decorateParam(3, IWorkbenchLayoutService),
  __decorateParam(4, IThemeService),
  __decorateParam(5, IEditorGroupsService),
  __decorateParam(6, IContextKeyService),
  __decorateParam(7, ILifecycleService),
  __decorateParam(8, IHostService),
  __decorateParam(9, IWorkbenchEnvironmentService),
  __decorateParam(10, IConfigurationService),
  __decorateParam(11, IOpenerService),
  __decorateParam(12, IContextMenuService),
  __decorateParam(13, INotificationService)
], NotificationsToasts);
export { NotificationsToasts };

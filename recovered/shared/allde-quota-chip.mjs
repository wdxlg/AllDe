// AllDe hark-quota-chip-20261214: 对话输入框右下角的「额度」指示（工作台渲染端，chatInputPart 引用，经 sync-shared 进入 027 包）。
// hark-quota-ui-20261214: 重做为 VS Code 简约矢量风格——codicon + 细线进度/分段方块 + 文字；详情与「上下文用量」弹窗同一版式（标题行带操作图标、大号数字、主进度条、分项列表）。
// hark-quota-serving-20261214: 额度按「实际服务所选模型的账号」显示（Codex 账号的用量窗口、WorkBuddy 该账号积分…）。
// hark-quota-lean-20261214: 详情只显示实际额度——标题（账号）+ 分项行；有分项就不另画大号数字，不显示提供商 / 模型、依据、号池参考、页脚。
// 数据来自扩展端命令 allde.providers.quotaForModel（provider-insights.mjs 的 buildQuotaChipView），这里只负责显示：
//   limit    → 细进度条 + 剩余百分比/金额（绿 → 黄 → 红）
//   accounts → 分段条 + 可用账号数（GPT2API、豆包、Gemini、infinall 等按账号计的号池）
//   count    → 数量（官方反代已验模型、反重力同步模型）
//   balance  → 余额（含赠金）
//   pool     → 各号池数字（认不出服务账号时）
//   free     → 不限额 / Free
//   null     → 整个指示隐藏
// 分项行按数据画：有 segments 画分段方块，有 ratio 画细进度条，有 chips 画小标签，都没有只显示数字——不再一律绿条。
// 不写任何内联 style="" / on*=""：进度条用 SVG 原生属性，事件全部在 JS 里绑定，样式只靠 class。

const STYLE_ID = "allde-quota-chip-style";
const SVG_NS = "http://www.w3.org/2000/svg";
const QUOTA_COMMAND = "allde.providers.quotaForModel";
const INVALIDATE_COMMAND = "allde.quotaChip.invalidate";
const POLL_MS = 60 * 1000;
const ACTIVE_POLL_MS = 4000;
const MAX_SEGMENTS = 40;

const CHIP_CSS = `
.allde-quota-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 5px;margin:0 2px 0 0;border-radius:5px;cursor:pointer;font-size:12px;line-height:22px;color:var(--vscode-descriptionForeground);white-space:nowrap;font-variant-numeric:tabular-nums;user-select:none;flex:0 1 auto;min-width:0;box-sizing:border-box;vertical-align:middle}
.allde-quota-chip:hover{background:var(--vscode-toolbar-hoverBackground);color:var(--vscode-foreground)}
.allde-quota-chip:focus{outline:none}
.allde-quota-chip:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.allde-quota-chip.is-hidden,.allde-quota-chip .is-hidden,.allde-quota-details .is-hidden{display:none!important}
.allde-quota-chip .aqc-vis{display:inline-flex;align-items:center}
.allde-quota-chip .aqc-vis:empty{display:none}
.allde-quota-chip .aqc-ic{font-size:13px;flex:none;opacity:.85}
.allde-quota-chip .aqc-meter{display:block;width:22px;height:4px;flex:none;overflow:visible}
.allde-quota-chip .aqc-label{max-width:96px;overflow:hidden;text-overflow:ellipsis}
.allde-quota-chip.tone-warn .aqc-label,.allde-quota-chip.tone-warn .aqc-ic{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-chip.tone-err .aqc-label,.allde-quota-chip.tone-err .aqc-ic{color:var(--vscode-errorForeground,#f85149)}
.allde-quota-chip .aq-track,.allde-quota-details .aq-track{stroke:color-mix(in srgb,var(--vscode-foreground) 16%,transparent)}
.allde-quota-chip .aq-fill,.allde-quota-details .aq-fill{stroke:var(--vscode-descriptionForeground)}
.allde-quota-chip .aq-fill.ok,.allde-quota-details .aq-fill.ok{stroke:var(--vscode-charts-green,#3fb950)}
.allde-quota-chip .aq-fill.warn,.allde-quota-details .aq-fill.warn{stroke:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-chip .aq-fill.err,.allde-quota-details .aq-fill.err{stroke:var(--vscode-errorForeground,#f85149)}
.allde-quota-chip .aq-seg,.allde-quota-details .aq-seg{fill:color-mix(in srgb,var(--vscode-foreground) 16%,transparent)}
.allde-quota-chip .aq-seg.ok,.allde-quota-details .aq-seg.ok{fill:var(--vscode-charts-green,#3fb950)}
.allde-quota-chip .aq-seg.warn,.allde-quota-details .aq-seg.warn{fill:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-chip .aq-seg.err,.allde-quota-details .aq-seg.err{fill:var(--vscode-errorForeground,#f85149)}
.monaco-hover.workbench-hover.allde-quota-menu{background:var(--vscode-menu-background,var(--vscode-editorWidget-background))!important;color:var(--vscode-menu-foreground,var(--vscode-foreground));border:1px solid var(--vscode-menu-border,var(--vscode-editorWidget-border,color-mix(in srgb,var(--vscode-foreground) 12%,transparent)))!important;outline:none!important;border-radius:9px!important;box-shadow:var(--vscode-shadow-lg,0 6px 18px var(--vscode-widget-shadow))!important;overflow:hidden}
.monaco-hover.allde-quota-menu .monaco-scrollable-element{display:flex;flex-direction:column;max-height:100%}
.monaco-hover.allde-quota-menu .monaco-scrollable-element>.scrollbar{display:none!important}
.monaco-hover.allde-quota-menu .monaco-hover-content{display:flex!important;flex-direction:column!important;overflow:hidden!important;padding-right:0!important}
.monaco-hover.allde-quota-menu .hover-row,.monaco-hover.allde-quota-menu .hover-row .hover-contents{display:flex!important;flex-direction:column!important;flex:1 1 auto;min-height:0;max-height:100%;overflow:hidden;padding:0!important}
/* AllDe quota-popup-style-20261217: 与其他下拉弹层一致——弹层获得焦点（trapFocus）时不画工作台的蓝色焦点框，边框用菜单边框色 */
.monaco-workbench .monaco-hover.allde-quota-menu:focus,.monaco-workbench .monaco-hover.allde-quota-menu:focus-within,.monaco-workbench .monaco-hover.allde-quota-menu:focus-visible{outline:none!important}
.allde-quota-details{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-height:100%;overflow:hidden;box-sizing:border-box;width:min(332px,calc(100vw - 32px));max-width:100%;padding:5px;font:13px/1.45 var(--vscode-font-family,inherit);color:var(--vscode-menu-foreground,var(--vscode-foreground));white-space:normal}
.allde-quota-details .aqd-top{display:flex;flex:none;align-items:center;gap:3px;padding:2px 3px 5px 8px}
.allde-quota-details .aqd-title{flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600}
.allde-quota-details .aqd-summary{flex:none;font-size:12px;color:var(--vscode-descriptionForeground);padding:0 8px 7px;overflow-wrap:anywhere}
.allde-quota-details .aqd-act{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:5px;cursor:pointer;color:var(--vscode-descriptionForeground);font-size:14px}
.allde-quota-details .aqd-act:hover{opacity:1;background:var(--vscode-toolbar-hoverBackground)}
.allde-quota-details .aqd-act:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.allde-quota-details .aqd-act.is-busy{cursor:default;opacity:.5}
.allde-quota-details .aqd-sum{display:flex;align-items:baseline;gap:8px;min-width:0}
.allde-quota-details .aqd-big{flex:none;font-size:13px;padding:5px 8px;color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums}
.allde-quota-details .aqd-big.warn{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-details .aqd-big.err{color:var(--vscode-errorForeground,#f85149)}
.allde-quota-details .aqd-cap{font-size:12px;opacity:.65;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.allde-quota-details .aqd-main{flex:none;display:block;width:100%;height:8px}
.allde-quota-details .aqd-list{flex:1 1 auto;min-height:0;border-top:1px solid var(--vscode-menu-separatorBackground,color-mix(in srgb,var(--vscode-foreground) 12%,transparent));padding-top:4px;max-height:min(360px,calc(50vh - 76px));overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain}
.allde-quota-details .aqd-item{display:grid;grid-template-columns:6px minmax(0,1fr) minmax(0,auto);column-gap:8px;row-gap:4px;align-items:center;padding:7px 8px;border-radius:5px}
.allde-quota-details .aqd-item:hover{background:var(--vscode-list-hoverBackground,var(--vscode-toolbar-hoverBackground))}
.allde-quota-details .aqd-dot{width:6px;height:6px;border-radius:50%;background:color-mix(in srgb,var(--vscode-foreground) 30%,transparent)}
.allde-quota-details .aqd-dot.ok{background:var(--vscode-charts-green,#3fb950)}
.allde-quota-details .aqd-dot.warn{background:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-details .aqd-dot.err{background:var(--vscode-errorForeground,#f85149)}
.allde-quota-details .aqd-l{min-width:0;overflow-wrap:anywhere;white-space:normal}
.allde-quota-details .aqd-v{text-align:right;max-width:176px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;white-space:normal}
.allde-quota-details .aqd-v.warn{opacity:1;color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-details .aqd-v.err{opacity:1;color:var(--vscode-errorForeground,#f85149)}
.allde-quota-details .aqd-vis{grid-column:2/-1;display:block;width:100%;height:3px}
.allde-quota-details .aqd-segs{grid-column:2/-1;display:block;height:6px}
.allde-quota-details .aqd-chips{grid-column:2/-1;display:flex;flex-wrap:wrap;gap:4px}
.allde-quota-details .aqd-chip{display:inline-flex;gap:4px;padding:0 6px;height:18px;line-height:18px;border-radius:9px;font-size:11px;background:color-mix(in srgb,var(--vscode-foreground) 8%,transparent);color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums}
.allde-quota-details .aqd-chip b{font-weight:600;color:var(--vscode-foreground)}
.allde-quota-details .aqd-s{grid-column:2/-1;font-size:12px;color:var(--vscode-descriptionForeground);white-space:normal;overflow-wrap:anywhere}
@container chat-sec-bar (max-width: 520px){
  .allde-quota-chip .aqc-label{max-width:72px}
}
@container chat-sec-bar (max-width: 460px){
  .allde-quota-chip{padding:0 4px;gap:3px}
  .allde-quota-chip .aqc-vis{display:none}
}
@container chat-sec-bar (max-width: 360px){
  .allde-quota-chip{padding:0;width:22px;justify-content:center;gap:0;flex:none}
  .allde-quota-chip .aqc-ic{font-size:14px}
  .allde-quota-chip .aqc-label,.allde-quota-chip .aqc-vis{display:none!important}
}
`;

const KIND_ICON = { limit: "codicon-dashboard", accounts: "codicon-account", count: "codicon-symbol-namespace", balance: "codicon-credit-card", pool: "codicon-layers", free: "codicon-infinity", unknown: "codicon-info" };

const invalidateListeners = new Set();
let invalidateInstalled = false;

/** 注册 allde.quotaChip.invalidate：扩展端额度/限额数据有变化时调用它，所有额度指示立即重新读取。 */
export function installAllDeQuotaChipCommands(commandsRegistry) {
  if (invalidateInstalled || !commandsRegistry || typeof commandsRegistry.registerCommand !== "function") return;
  invalidateInstalled = true;
  try {
    commandsRegistry.registerCommand(INVALIDATE_COMMAND, () => {
      for (const fn of [...invalidateListeners]) {
        try { fn(); } catch {}
      }
    });
  } catch {}
}

function ensureStyle(doc) {
  if (!doc) return;
  let style = doc.getElementById(STYLE_ID);
  if (!style) {
    style = doc.createElement("style");
    style.id = STYLE_ID;
    (doc.head || doc.documentElement).appendChild(style);
  }
  if (style.textContent !== CHIP_CSS) style.textContent = CHIP_CSS;
}

function el(doc, tag, cls, text) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== void 0 && text !== null && text !== "") node.textContent = String(text);
  return node;
}

function svg(doc, cls, w, h) {
  const node = doc.createElementNS(SVG_NS, "svg");
  node.setAttribute("class", cls);
  node.setAttribute("viewBox", `0 0 ${w} ${h}`);
  node.setAttribute("preserveAspectRatio", "none");
  node.setAttribute("aria-hidden", "true");
  return node;
}

function line(doc, cls, x1, x2, y, sw) {
  const l = doc.createElementNS(SVG_NS, "line");
  l.setAttribute("x1", String(x1)); l.setAttribute("x2", String(x2));
  l.setAttribute("y1", String(y)); l.setAttribute("y2", String(y));
  l.setAttribute("stroke-width", String(sw));
  l.setAttribute("stroke-linecap", "round");
  l.setAttribute("class", cls);
  return l;
}

/** 细线进度条：圆头线段，底轨 + 前景（按 tone 着色）。 */
function meter(doc, ratio, tone, cls, w = 100, h = 4) {
  const pct = Math.max(0, Math.min(1, Number(ratio) || 0));
  const node = svg(doc, cls, w, h);
  const pad = h / 2, y = h / 2;
  node.appendChild(line(doc, "aq-track", pad, w - pad, y, h));
  if (pct > 0) node.appendChild(line(doc, ("aq-fill " + (tone || "")).trim(), pad, pad + Math.max(0.001, (w - 2 * pad) * pct), y, h));
  return node;
}

/** 分段方块：每个账号一格，按 ok → warn → err → off 排列。 */
function segments(doc, seg, cls) {
  const order = [["ok", seg.ok], ["warn", seg.warn], ["err", seg.err], ["", seg.off]];
  const total = order.reduce((n, [, c]) => n + (Number(c) || 0), 0);
  if (!total) return null;
  const n = Math.min(total, MAX_SEGMENTS);
  const cell = 6, gap = 2, w = n * cell + (n - 1) * gap;
  const node = svg(doc, cls, w, cell);
  node.setAttribute("preserveAspectRatio", "xMinYMid meet");
  node.setAttribute("width", String(w));
  let i = 0;
  for (const [tone, count] of order) {
    for (let k = 0; k < (Number(count) || 0) && i < n; k++, i++) {
      const r = doc.createElementNS(SVG_NS, "rect");
      r.setAttribute("x", String(i * (cell + gap))); r.setAttribute("y", "0");
      r.setAttribute("width", String(cell)); r.setAttribute("height", String(cell)); r.setAttribute("rx", "1.5");
      r.setAttribute("class", ("aq-seg " + tone).trim());
      node.appendChild(r);
    }
  }
  return node;
}

function codiconButton(doc, icon, title, onActivate) {
  const b = el(doc, "span", "aqd-act codicon " + icon);
  b.setAttribute("role", "button");
  b.setAttribute("tabindex", "0");
  b.setAttribute("aria-label", title);
  b.title = title;
  const fire = (e) => { e.preventDefault(); e.stopPropagation(); if (!b.classList.contains("is-busy")) onActivate(); };
  b.addEventListener("click", fire);
  b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") fire(e); });
  return b;
}

/** 把一份视图（buildQuotaChipView / buildArenaPoolView 的结果）画成详情。额度指示与其它入口共用。 */
export function renderAllDeQuotaDetails(doc, box, v, actions = {}) {
  while (box.firstChild) box.removeChild(box.firstChild);
  if (!v) return;
  const top = el(doc, "div", "aqd-top");
  top.appendChild(el(doc, "span", "aqd-title", v.title || "额度"));
  if (actions.refresh) {
    const busy = !!actions.refreshing;
    const r = codiconButton(doc, "codicon-refresh" + (busy ? " codicon-modifier-spin" : ""), busy ? "刷新中…" : "刷新", actions.refresh);
    if (busy) r.classList.add("is-busy");
    top.appendChild(r);
  }
  if (actions.manage) top.appendChild(codiconButton(doc, "codicon-settings-gear", "模型与提供商管理", actions.manage));
  if (actions.close) top.appendChild(codiconButton(doc, "codicon-close", "关闭", actions.close));
  box.appendChild(top);
  if (v.summary) box.appendChild(el(doc, "div", "aqd-summary", v.summary));

  const rows = Array.isArray(v.rows) ? v.rows : [];
  // hark-quota-lean-20261214: 有分项行就只画分项（5 小时 / 每周、积分、余额…），不再另画大号数字，避免同一个数显示两次；
  // 没有分项的（无限 / Free / 无可用账号）才画一个大号数字。不画提供商 / 模型、依据说明、页脚。
  if (!rows.length) {
    const sum = el(doc, "div", "aqd-sum");
    sum.appendChild(el(doc, "span", "aqd-big" + (v.tone === "warn" || v.tone === "err" ? " " + v.tone : ""), v.headline || v.label || ""));
    if (v.caption) sum.appendChild(el(doc, "span", "aqd-cap", v.caption));
    box.appendChild(sum);
    if (v.ratio !== null && v.ratio !== void 0 && v.kind !== "accounts") box.appendChild(meter(doc, v.ratio, v.tone, "aqd-main", 200, 8));
    return;
  }
  const list = el(doc, "div", "aqd-list");
  if (rows.length > 5) list.tabIndex = 0;
  for (const r of rows) {
    const item = el(doc, "div", "aqd-item");
    item.appendChild(el(doc, "span", "aqd-dot" + (r.tone ? " " + r.tone : "")));
    item.appendChild(el(doc, "span", "aqd-l", r.label || ""));
    item.appendChild(el(doc, "span", "aqd-v" + (r.tone === "warn" || r.tone === "err" ? " " + r.tone : ""), r.value ?? ""));
    if (r.segments) {
      const s = segments(doc, r.segments, "aqd-segs");
      if (s) item.appendChild(s);
    } else if (r.ratio !== null && r.ratio !== void 0) {
      item.appendChild(meter(doc, r.ratio, r.tone, "aqd-vis", 200, 4));
    }
    if (Array.isArray(r.chips) && r.chips.length) {
      const chips = el(doc, "div", "aqd-chips");
      for (const c of r.chips) {
        const chip = el(doc, "span", "aqd-chip");
        chip.appendChild(el(doc, "span", "", c.label));
        chip.appendChild(el(doc, "b", "", c.value));
        chips.appendChild(chip);
      }
      item.appendChild(chips);
    }
    if (r.sub) item.appendChild(el(doc, "span", "aqd-s", r.sub));
    list.appendChild(item);
  }
  box.appendChild(list);
}

export class AllDeQuotaChip {
  constructor(services = {}) {
    this.commandService = services.commandService;
    this.hoverService = services.hoverService;
    this._disposed = false;
    this._view = null;
    this._modelKey = "";
    this._requestId = "";
    this._sessionResource = "";
    this._seq = 0;
    this._refreshing = false;
    this._detailsEl = null;
    this._cleanups = [];
    this._hoverOptions = {
      id: "allde.quotaChip",
      additionalClasses: ["allde-quota-menu"],
      appearance: { showPointer: false, compact: true },
      persistence: { hideOnHover: false },
      trapFocus: true
    };
    const doc = (typeof document !== "undefined" && document) || null;
    this._doc = doc;
    ensureStyle(doc);
    const root = this.domNode = el(doc, "div", "allde-quota-chip is-hidden");
    root.setAttribute("tabindex", "0");
    root.setAttribute("role", "button");
    root.setAttribute("aria-label", "额度");
    this._iconEl = el(doc, "span", "aqc-ic codicon is-hidden");
    this._visHost = el(doc, "span", "aqc-vis");
    this._labelEl = el(doc, "span", "aqc-label");
    root.appendChild(this._iconEl);
    root.appendChild(this._visHost);
    root.appendChild(this._labelEl);

    if (this.hoverService && typeof this.hoverService.setupDelayedHover === "function") {
      const d = this.hoverService.setupDelayedHover(root, () => ({ ...this._hoverOptions, content: this._buildDetails() ?? "" }));
      if (d && typeof d.dispose === "function") this._cleanups.push(() => d.dispose());
    }
    // AllDe quota-toggle-20261217: 弹层打开时再点按钮直接收起（与其他下拉一致）。悬停弹层在按下时就被外部点击关掉了，
    // 所以在按下（捕获阶段，早于弹层的外部关闭）记下「按下时是否开着」，松手的 click 据此收起而不是重新打开。
    // 「开着」只看点击打开的那个弹层（_pinnedEl）：鼠标移回按钮时悬停预览会重建内容、改掉 _detailsEl，不能拿它判断。
    let openAtDown = false;
    const onDown = (e) => { openAtDown = !!this._pinnedEl?.isConnected; };
    root.addEventListener("pointerdown", onDown, true);
    this._cleanups.push(() => root.removeEventListener("pointerdown", onDown, true));
    const onClick = (e) => {
      e.stopPropagation();
      if (openAtDown) { openAtDown = false; this._pinnedEl = null; try { this.hoverService?.hideHover?.(true); } catch {} return; }
      this.showDetails();
    };
    const onKey = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); this.showDetails(); }
    };
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    this._cleanups.push(() => { root.removeEventListener("click", onClick); root.removeEventListener("keydown", onKey); });

    const visible = () => this.domNode.isConnected && doc?.visibilityState !== "hidden";
    const onInvalidate = () => {
      if (visible()) void this.refresh(false);
    };
    invalidateListeners.add(onInvalidate);
    this._cleanups.push(() => invalidateListeners.delete(onInvalidate));

    const timer = setInterval(() => {
      if (!this._modelKey || this._refreshing || !visible()) return;
      const active = this._activeUntil > Date.now() || this._detailsEl?.isConnected || this._pinnedEl?.isConnected;
      if (active || Date.now() - this._lastRead >= POLL_MS) void this.refresh(false);
    }, ACTIVE_POLL_MS);
    this._cleanups.push(() => clearInterval(timer));
    if (doc) {
      const onVis = () => { if (doc.visibilityState === "visible" && this._modelKey && this.domNode.isConnected) void this.refresh(false); };
      doc.addEventListener("visibilitychange", onVis);
      this._cleanups.push(() => doc.removeEventListener("visibilitychange", onVis));
    }
  }

  /** 输入框当前选中的模型（ILanguageModelChatMetadataAndIdentifier）。只有 AllDe 提供的模型有额度数据，其余隐藏。 */
  setModel(lm, requestId = "", sessionResource = "") {
    const vendor = String(lm?.metadata?.vendor || "");
    const id = String(lm?.metadata?.id || "");
    const key = vendor === "allde" && id && !/oc-duty:/.test(id) ? id : "";
    const sameSession = key === this._modelKey && sessionResource === this._sessionResource;
    if (sameSession && requestId === this._requestId) return;
    const keepView = sameSession && !!sessionResource && !!this._requestId && !!requestId;
    this._sessionResource = sessionResource;
    this._requestId = requestId;
    this._seq++;
    this._refreshing = false;
    this._queued = this._queuedForce = false;
    this._activeUntil = requestId ? Date.now() + 30000 : 0;
    this._modelKey = key;
    if (!keepView) {
      if (this._detailsEl?.isConnected) this.hoverService?.hideHover?.(true);
      this._detailsEl = null;
      this._view = null;
      this.render();
    }
    if (key) void this.refresh(false);
  }

  async refresh(force) {
    const key = this._modelKey;
    if (!key || this._disposed || !this.commandService) return;
    if (this._refreshing) {
      this._queued = true;
      this._queuedForce ||= force;
      return;
    }
    const seq = ++this._seq;
    this._refreshing = true;
    if (force) this._syncDetails();
    let view = null;
    try {
      view = await this.commandService.executeCommand(QUOTA_COMMAND, key, !!force, this._requestId, this._sessionResource);
    } catch {
      view = null;
    }
    if (this._disposed || seq !== this._seq) return;
    this._refreshing = false;
    if (key !== this._modelKey) return;
    this._lastRead = Date.now();
    const next = view && typeof view.kind === "string" ? view : null;
    if (next && this._view && (next.label !== this._view.label || next.ratio !== this._view.ratio || next.account?.name !== this._view.account?.name)) this._activeUntil = Date.now() + 30000;
    if (!next && this._sessionResource && this._view?.account) {
      if (!this._view.stale) this._view = { ...this._view, stale: true, rows: [{ label: "状态", value: "刷新失败，显示上次读数", tone: "warn" }, ...(this._view.rows || [])] };
      this._syncDetails();
    } else if (force || JSON.stringify(next) !== JSON.stringify(this._view)) {
      this._view = next;
      this.render();
    }
    if (this._queued) {
      const again = this._queuedForce;
      this._queued = this._queuedForce = false;
      void this.refresh(again);
    }
  }

  render() {
    const root = this.domNode;
    const v = this._view;
    root.classList.remove("tone-ok", "tone-warn", "tone-err");
    for (const c of [...root.classList]) if (c.startsWith("kind-")) root.classList.remove(c);
    while (this._visHost.firstChild) this._visHost.removeChild(this._visHost.firstChild);
    if (!v || !this._modelKey) {
      root.classList.add("is-hidden");
      this._labelEl.textContent = "";
      this._syncDetails();
      return;
    }
    root.classList.remove("is-hidden");
    root.classList.add("kind-" + v.kind);
    if (v.tone) root.classList.add("tone-" + v.tone);
    const icon = KIND_ICON[v.kind] || KIND_ICON.unknown;
    this._iconEl.className = "aqc-ic codicon" + (icon ? " " + icon : " is-hidden");
    if ((v.kind === "limit" || v.kind === "accounts") && v.ratio !== null && v.ratio !== void 0) {
      this._visHost.appendChild(meter(this._doc, v.ratio, v.tone || "ok", "aqc-meter", 22, 4));
    }
    this._labelEl.textContent = String(v.label || "");
    root.setAttribute("aria-label", "额度 " + String(v.label || "") + (v.providerName ? " · " + v.providerName : ""));
    this._syncDetails();
  }

  showDetails() {
    const content = this._buildDetails();
    if (!content || !this.hoverService || typeof this.hoverService.showInstantHover !== "function") return false;
    this.hoverService.showInstantHover({ ...this._hoverOptions, content, target: this.domNode, persistence: { hideOnHover: false, sticky: true } }, true);
    this._pinnedEl = content;
    return true;
  }

  _buildDetails() {
    if (!this._view) return void 0;
    const box = el(this._doc, "div", "allde-quota-details");
    this._detailsEl = box;
    this._fillDetails(box);
    return box;
  }

  _syncDetails() {
    const box = this._detailsEl?.isConnected || !this._pinnedEl?.isConnected ? this._detailsEl : this._pinnedEl;
    if (!box) return;
    if (!box.isConnected) { this._detailsEl = null; return; }
    if (this._view) this._fillDetails(box);
    else this.hoverService?.hideHover?.(true);
  }

  _fillDetails(box) {
    const scroll = box.querySelector(".aqd-list")?.scrollTop || 0;
    const focus = [...box.querySelectorAll("[tabindex]")].indexOf(this._doc.activeElement);
    renderAllDeQuotaDetails(this._doc, box, this._view, {
      refreshing: this._refreshing,
      refresh: () => { void this.refresh(true); },
      manage: () => {
        try { void Promise.resolve(this.commandService?.executeCommand("allde.manageProviders")).catch(() => {}); } catch {}
      },
      close: () => { try { this.hoverService?.hideHover?.(true); } catch {} }
    });
    const list = box.querySelector(".aqd-list");
    if (list && scroll) list.scrollTop = scroll;
    if (focus >= 0) box.querySelectorAll("[tabindex]")[focus]?.focus({ preventScroll: true });
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const fn of this._cleanups.splice(0)) {
      try { fn(); } catch {}
    }
    this._detailsEl = null;
    this.domNode.remove();
  }
}

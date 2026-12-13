// AllDe hark-quota-chip-20261214: 对话输入框右下角的「额度」指示（工作台渲染端，chatInputPart 引用，经 sync-shared 进入 027 包）。
// 数据来自扩展端命令 allde.providers.quotaForModel（provider-insights.mjs 的 buildQuotaChipView），这里只负责显示：
//   limit   → 进度条 + 剩余百分比/金额（绿 → 黄 → 红，阈值同 provider-insights-ui）
//   balance → 余额（含赠金）
//   pool    → 号池可用数
//   free    → 不限额 / Free
//   null    → 整个指示隐藏
// 悬停详情与「上下文」指示（chatContextUsageWidget）同一套：hoverService.setupDelayedHover 延迟悬停，点击/回车用 showInstantHover 固定显示。
// 不写任何内联 style="" / on*=""：进度条用 SVG 原生属性，事件全部在 JS 里绑定，样式只靠 class。

const STYLE_ID = "allde-quota-chip-style";
const SVG_NS = "http://www.w3.org/2000/svg";
const QUOTA_COMMAND = "allde.providers.quotaForModel";
const INVALIDATE_COMMAND = "allde.quotaChip.invalidate";
const POLL_MS = 60 * 1000;

const CHIP_CSS = `
.allde-quota-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 5px;margin:0 1px;border-radius:4px;cursor:pointer;font-size:11px;line-height:22px;color:var(--vscode-descriptionForeground);white-space:nowrap;font-variant-numeric:tabular-nums;user-select:none;flex:none;box-sizing:border-box;vertical-align:middle}
.allde-quota-chip:hover{background:var(--vscode-toolbar-hoverBackground);color:var(--vscode-foreground)}
.allde-quota-chip:focus{outline:none}
.allde-quota-chip:focus-visible{outline:1px solid var(--vscode-focusBorder);outline-offset:-1px}
.allde-quota-chip.is-hidden{display:none!important}
.allde-quota-chip .is-hidden{display:none!important}
.allde-quota-chip .aqc-barhost{display:inline-flex;align-items:center}
.allde-quota-chip .aqc-barhost:empty{display:none}
.allde-quota-chip .aqc-bar{display:block;width:26px;height:4px;flex:none;border-radius:2px;overflow:hidden}
.allde-quota-chip .aqc-ic{font-size:12px;flex:none}
.allde-quota-chip .aqc-label{max-width:96px;overflow:hidden;text-overflow:ellipsis}
.allde-quota-chip.tone-warn .aqc-label{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-chip.tone-err .aqc-label{color:var(--vscode-errorForeground,#f85149)}
.allde-quota-chip .ins-pbg,.allde-quota-details .ins-pbg{fill:color-mix(in srgb,var(--vscode-foreground) 14%,transparent)}
.allde-quota-chip .ins-pfg,.allde-quota-details .ins-pfg{fill:var(--vscode-charts-blue,#3794ff)}
.allde-quota-chip .ins-pfg.ok,.allde-quota-details .ins-pfg.ok{fill:var(--vscode-charts-green,#3fb950)}
.allde-quota-chip .ins-pfg.warn,.allde-quota-details .ins-pfg.warn{fill:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-chip .ins-pfg.err,.allde-quota-details .ins-pfg.err{fill:var(--vscode-errorForeground,#f85149)}
.allde-quota-details{min-width:220px;max-width:320px;font-size:12px;line-height:1.45;padding:2px 2px 0}
.allde-quota-details .aqd-head{display:flex;flex-direction:column;gap:1px;margin-bottom:6px}
.allde-quota-details .aqd-title{font-weight:600;color:var(--vscode-foreground)}
.allde-quota-details .aqd-sub{font-size:11px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.allde-quota-details .aqd-row{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:12px;row-gap:3px;padding:4px 0}
.allde-quota-details .aqd-row+.aqd-row{border-top:1px solid color-mix(in srgb,var(--vscode-foreground) 8%,transparent)}
.allde-quota-details .aqd-l{color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.allde-quota-details .aqd-v{text-align:right;font-variant-numeric:tabular-nums;color:var(--vscode-foreground);white-space:nowrap}
.allde-quota-details .aqd-v.warn{color:var(--vscode-editorWarning-foreground,#cca700)}
.allde-quota-details .aqd-v.err{color:var(--vscode-errorForeground,#f85149)}
.allde-quota-details .aqd-pbar{grid-column:1/-1;display:block;width:100%;height:4px;border-radius:2px;overflow:hidden}
.allde-quota-details .aqd-s{grid-column:1/-1;font-size:11px;color:var(--vscode-descriptionForeground)}
.allde-quota-details .aqd-foot{display:flex;align-items:center;gap:10px;margin-top:6px;padding-top:6px;border-top:1px solid color-mix(in srgb,var(--vscode-foreground) 12%,transparent);font-size:11px;color:var(--vscode-descriptionForeground)}
.allde-quota-details .aqd-grow{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.allde-quota-details .aqd-btn{background:none;border:0;padding:0;margin:0;font:inherit;color:var(--vscode-textLink-foreground);cursor:pointer;white-space:nowrap}
.allde-quota-details .aqd-btn:hover{color:var(--vscode-textLink-activeForeground,var(--vscode-textLink-foreground));text-decoration:underline}
.allde-quota-details .aqd-btn:disabled{opacity:.6;cursor:default;text-decoration:none}
`;

const KIND_ICON = { balance: "codicon-credit-card", pool: "codicon-layers", free: "codicon-check" };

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
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = CHIP_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

function el(doc, tag, cls, text) {
  const node = doc.createElement(tag);
  if (cls) node.className = cls;
  if (text !== void 0 && text !== null && text !== "") node.textContent = String(text);
  return node;
}

function svgBar(doc, ratio, tone, cls) {
  const pct = Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 100)));
  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", cls);
  svg.setAttribute("viewBox", "0 0 100 6");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  const bg = doc.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "0"); bg.setAttribute("y", "0"); bg.setAttribute("width", "100"); bg.setAttribute("height", "6"); bg.setAttribute("rx", "3");
  bg.setAttribute("class", "ins-pbg");
  const fg = doc.createElementNS(SVG_NS, "rect");
  fg.setAttribute("x", "0"); fg.setAttribute("y", "0"); fg.setAttribute("width", String(pct)); fg.setAttribute("height", "6"); fg.setAttribute("rx", "3");
  fg.setAttribute("class", ("ins-pfg " + (tone || "")).trim());
  svg.appendChild(bg);
  svg.appendChild(fg);
  return svg;
}

function fmtClock(ts) {
  const t = Number(ts);
  if (!Number.isFinite(t) || t <= 0) return "";
  const d = new Date(t);
  return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
}

export class AllDeQuotaChip {
  constructor(services = {}) {
    this.commandService = services.commandService;
    this.hoverService = services.hoverService;
    this._disposed = false;
    this._view = null;
    this._modelKey = "";
    this._seq = 0;
    this._refreshing = false;
    this._detailsEl = null;
    this._cleanups = [];
    this._hoverOptions = {
      id: "allde.quotaChip",
      appearance: { showPointer: true, compact: true },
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
    this._barHost = el(doc, "span", "aqc-barhost");
    this._labelEl = el(doc, "span", "aqc-label");
    root.appendChild(this._iconEl);
    root.appendChild(this._barHost);
    root.appendChild(this._labelEl);

    if (this.hoverService && typeof this.hoverService.setupDelayedHover === "function") {
      const d = this.hoverService.setupDelayedHover(root, () => ({ ...this._hoverOptions, content: this._buildDetails() ?? "" }));
      if (d && typeof d.dispose === "function") this._cleanups.push(() => d.dispose());
    }
    const onClick = (e) => { e.stopPropagation(); this.showDetails(); };
    const onKey = (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); this.showDetails(); }
    };
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", onKey);
    this._cleanups.push(() => { root.removeEventListener("click", onClick); root.removeEventListener("keydown", onKey); });

    const onInvalidate = () => { if (this.domNode.isConnected) void this.refresh(false); };
    invalidateListeners.add(onInvalidate);
    this._cleanups.push(() => invalidateListeners.delete(onInvalidate));

    const timer = setInterval(() => {
      if (this._modelKey && this.domNode.isConnected && (!doc || doc.visibilityState !== "hidden")) void this.refresh(false);
    }, POLL_MS);
    this._cleanups.push(() => clearInterval(timer));
    if (doc) {
      const onVis = () => { if (doc.visibilityState === "visible" && this._modelKey && this.domNode.isConnected) void this.refresh(false); };
      doc.addEventListener("visibilitychange", onVis);
      this._cleanups.push(() => doc.removeEventListener("visibilitychange", onVis));
    }
  }

  /** 输入框当前选中的模型（ILanguageModelChatMetadataAndIdentifier）。只有 AllDe 提供的模型有额度数据，其余隐藏。 */
  setModel(lm) {
    const vendor = String(lm?.metadata?.vendor || "");
    const id = String(lm?.metadata?.id || "");
    const key = vendor === "allde" && id && !/oc-duty:/.test(id) ? id : "";
    if (key === this._modelKey) return;
    this._modelKey = key;
    this._view = null;
    this.render();
    if (key) void this.refresh(false);
  }

  async refresh(force) {
    const key = this._modelKey;
    if (!key || this._disposed || !this.commandService) return;
    const seq = ++this._seq;
    this._refreshing = true;
    this._syncDetails();
    let view = null;
    try {
      view = await this.commandService.executeCommand(QUOTA_COMMAND, key, !!force);
    } catch {
      view = null;
    }
    if (this._disposed || seq !== this._seq) return;
    this._refreshing = false;
    if (key !== this._modelKey) return;
    this._view = view && typeof view === "object" && typeof view.kind === "string" ? view : null;
    this.render();
  }

  render() {
    const root = this.domNode;
    const v = this._view;
    root.classList.remove("tone-ok", "tone-warn", "tone-err", "kind-limit", "kind-balance", "kind-pool", "kind-free");
    while (this._barHost.firstChild) this._barHost.removeChild(this._barHost.firstChild);
    if (!v || !this._modelKey) {
      root.classList.add("is-hidden");
      this._labelEl.textContent = "";
      this._syncDetails();
      return;
    }
    root.classList.remove("is-hidden");
    root.classList.add("kind-" + v.kind);
    if (v.tone) root.classList.add("tone-" + v.tone);
    const icon = KIND_ICON[v.kind];
    this._iconEl.className = "aqc-ic codicon" + (icon ? " " + icon : " is-hidden");
    if (v.kind === "limit" && v.ratio !== null && v.ratio !== void 0) {
      this._barHost.appendChild(svgBar(this._doc, v.ratio, v.tone, "aqc-bar"));
    }
    this._labelEl.textContent = String(v.label || "");
    root.setAttribute("aria-label", "额度 " + String(v.label || "") + (v.providerName ? " · " + v.providerName : ""));
    this._syncDetails();
  }

  showDetails() {
    const content = this._buildDetails();
    if (!content || !this.hoverService || typeof this.hoverService.showInstantHover !== "function") return false;
    this.hoverService.showInstantHover({ ...this._hoverOptions, content, target: this.domNode, persistence: { hideOnHover: false, sticky: true } }, true);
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
    const box = this._detailsEl;
    if (!box) return;
    if (!box.isConnected) { this._detailsEl = null; return; }
    if (this._view) this._fillDetails(box);
  }

  _fillDetails(box) {
    const doc = this._doc, v = this._view;
    while (box.firstChild) box.removeChild(box.firstChild);
    if (!v) return;
    const head = el(doc, "div", "aqd-head");
    head.appendChild(el(doc, "div", "aqd-title", v.title || "额度"));
    const subParts = [v.providerName, v.model].filter(Boolean);
    if (subParts.length) head.appendChild(el(doc, "div", "aqd-sub", subParts.join(" · ")));
    box.appendChild(head);
    for (const r of Array.isArray(v.rows) ? v.rows : []) {
      const row = el(doc, "div", "aqd-row");
      row.appendChild(el(doc, "span", "aqd-l", r.label || ""));
      row.appendChild(el(doc, "span", "aqd-v" + (r.tone === "warn" || r.tone === "err" ? " " + r.tone : ""), r.value || ""));
      if (r.ratio !== null && r.ratio !== void 0) row.appendChild(svgBar(doc, r.ratio, r.tone, "aqd-pbar"));
      if (r.sub) row.appendChild(el(doc, "span", "aqd-s", r.sub));
      box.appendChild(row);
    }
    const foot = el(doc, "div", "aqd-foot");
    const meta = [v.source, v.status, v.footer, v.fetchedAt ? "更新于 " + fmtClock(v.fetchedAt) : ""].filter(Boolean).join(" · ");
    foot.appendChild(el(doc, "span", "aqd-grow", meta));
    const refresh = el(doc, "button", "aqd-btn", this._refreshing ? "刷新中…" : "刷新");
    refresh.type = "button";
    refresh.disabled = !!this._refreshing;
    refresh.addEventListener("click", (e) => { e.stopPropagation(); void this.refresh(true); });
    foot.appendChild(refresh);
    const manage = el(doc, "button", "aqd-btn", "提供商");
    manage.type = "button";
    manage.title = "打开模型与提供商管理";
    manage.addEventListener("click", (e) => {
      e.stopPropagation();
      try { void Promise.resolve(this.commandService?.executeCommand("allde.manageProviders")).catch(() => {}); } catch {}
    });
    foot.appendChild(manage);
    box.appendChild(foot);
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

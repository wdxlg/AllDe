// OpenCode Reply Enhancement: Antigravity-style Callouts (default + custom) & Seamless Inline Interactive Widgets.
// Shared across workbench.desktop.main.js and sessions.desktop.main.js via sync-shared.cjs.

const OC_REPLY_ENHANCE_STYLE_ID = "oc-reply-enhance-style";

const OC_CALLOUT_PRESETS = Object.freeze({
  note: { severity: "note", icon: "info", title: "NOTE", color: "#3b82f6" },
  tip: { severity: "tip", icon: "light-bulb", title: "TIP", color: "#22c55e" },
  important: { severity: "important", icon: "comment", title: "IMPORTANT", color: "#8250df" },
  warning: { severity: "warning", icon: "alert", title: "WARNING", color: "#eab308" },
  caution: { severity: "caution", icon: "stop", title: "CAUTION", color: "#ef4444" },
  success: { severity: "success", icon: "pass", title: "SUCCESS", color: "#10b981" },
  summary: { severity: "summary", icon: "checklist", title: "SUMMARY", color: "#06b6d4" },
  next: { severity: "next", icon: "arrow-right", title: "NEXT", color: "#6366f1" }
});

const OC_WIDGET_LANGS = new Set([
  "opencode-widget",
  "oc-widget",
  "widget",
  "interactive",
  "html-widget"
]);

const OC_HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function ocEscapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function ocSanitizeHexColor(val) {
  const s = String(val ?? "").trim();
  return OC_HEX_COLOR_RE.test(s) ? s : "";
}

/**
 * Parse Antigravity / GFM callout header at the start of a blockquote paragraph.
 * Supported forms (optional, on-demand):
 *   > [!NOTE]
 *   > [!IMPORTANT 关键配置]
 *   > [!TIP|小技巧]
 *   > [!自定义标题]
 *   > [!自定义标题|#06b6d4]
 *   > [!#ec4899|自定义标题]
 */
export function parseOcCalloutHeader(rawText) {
  const src = String(rawText ?? "");
  const m = src.match(/^\s*\[!([^\]\r\n]{1,80})\](?:[ \t]+([^\r\n]{1,80}))?[ \t]*(?:\r?\n|$)/);
  if (!m) return null;
  const rawTag = m[1].trim();
  const trailingTitle = (m[2] ?? "").trim();
  if (!rawTag) return null;

  let parts = rawTag.split("|").map((s) => s.trim()).filter(Boolean);
  let presetKey = "";
  let customColor = "";
  let title = "";

  for (const part of parts) {
    const hex = ocSanitizeHexColor(part);
    if (hex && !customColor) {
      customColor = hex;
      continue;
    }
    const lower = part.toLowerCase();
    if (!presetKey && Object.prototype.hasOwnProperty.call(OC_CALLOUT_PRESETS, lower)) {
      presetKey = lower;
      continue;
    }
    if (!presetKey) {
      const sp = part.match(/^([a-zA-Z]+)[ \t]+(.+)$/);
      if (sp) {
        const k = sp[1].toLowerCase();
        if (Object.prototype.hasOwnProperty.call(OC_CALLOUT_PRESETS, k)) {
          presetKey = k;
          if (!title) title = sp[2].trim();
          continue;
        }
      }
    }
    if (!title) {
      title = part;
    }
  }

  if (!title && trailingTitle) {
    title = trailingTitle;
  }

  const preset = presetKey ? OC_CALLOUT_PRESETS[presetKey] : null;
  const severity = preset ? preset.severity : "custom";
  const icon = preset ? preset.icon : "sparkle";
  const displayTitle = title || (preset ? preset.title : rawTag);
  const color = customColor || (preset ? "" : "");

  return {
    matchLength: m[0].length,
    severity,
    icon,
    title: displayTitle,
    color
  };
}

export function ocIsWidgetLanguage(languageId, raw) {
  const lang = String(languageId ?? "").trim().toLowerCase();
  if (OC_WIDGET_LANGS.has(lang)) return true;
  if (typeof raw === "string") {
    const firstLine = raw.split(/\r?\n/, 1)[0] || "";
    const fm = firstLine.match(/^\s*(?:`{3,}|~{3,})\s*([a-z0-9_-]+)/i);
    if (fm && OC_WIDGET_LANGS.has(fm[1].toLowerCase())) return true;
  }
  return false;
}

export function ocParseWidgetMeta(languageId, raw, code) {
  let title = "";
  let initialHeight = 260;
  let maxHeight = 1200;

  const parseAttrs = (str) => {
    if (!str) return;
    const titleM = str.match(/title\s*=\s*(?:"([^"]{1,80})"|'([^']{1,80})'|([^\s]{1,60}))/i);
    if (titleM) title = (titleM[1] || titleM[2] || titleM[3] || "").trim();
    const hM = str.match(/(?:^|\s)height\s*=\s*"?(\d{2,4})"?/i);
    if (hM) {
      const n = Number(hM[1]);
      if (Number.isFinite(n) && n >= 64 && n <= 1200) initialHeight = n;
    }
    const mhM = str.match(/max-height\s*=\s*"?(\d{2,4})"?/i);
    if (mhM) {
      const n = Number(mhM[1]);
      if (Number.isFinite(n) && n >= 120 && n <= 2400) maxHeight = n;
    }
  };

  if (typeof raw === "string") {
    const firstLine = raw.split(/\r?\n/, 1)[0] || "";
    parseAttrs(firstLine);
  }
  if (!title && typeof code === "string") {
    const headComment = code.slice(0, 400).match(/<!--\s*oc-widget\s*:([\s\S]{1,200}?)-->/i);
    if (headComment) parseAttrs(headComment[1]);
    if (!title) {
      const titleTag = code.slice(0, 600).match(/<title>([^<]{1,80})<\/title>/i);
      if (titleTag) title = titleTag[1].trim();
    }
  }

  return { title, initialHeight, maxHeight };
}

function ocFastHash(str) {
  let h = 2166136261;
  const s = String(str ?? "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + ":" + s.length;
}

export function ocBuildWidgetDocumentHtml(rawCode, mode = "webview", widgetId = "") {
  const code = String(rawCode ?? "").trim();
  const baseCss = `<style data-oc-widget-base>
:root{color-scheme:dark light;}
*,*::before,*::after{box-sizing:border-box;}
html{margin:0;padding:0;height:auto;background:transparent;overflow-x:auto;overflow-y:hidden;}
body{margin:0;padding:12px 14px;min-height:0;background:transparent;color:var(--vscode-foreground,#e5e7eb);font-family:var(--vscode-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif);font-size:var(--vscode-font-size,13px);line-height:1.5;overflow-x:auto;overflow-y:hidden;}
button,input,select,textarea{font:inherit;color:inherit;}
::-webkit-scrollbar{width:6px;height:6px;}
::-webkit-scrollbar-thumb{background:rgba(128,128,128,.35);border-radius:999px;}
::-webkit-scrollbar-track{background:transparent;}
</style>`;

  const bridgeScript = `<script data-oc-widget-bridge>
(function(){
  var api = (typeof acquireVsCodeApi === "function") ? acquireVsCodeApi() : null;
  var wid = ${JSON.stringify(String(widgetId || ""))};
  function post(msg){
    try {
      if (wid && msg && typeof msg === "object") msg.widgetId = wid;
      if (api) api.postMessage(msg);
      else if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*");
    } catch (_) {}
  }
  var lastH = 0, raf = 0;
  function measure(){
    raf = 0;
    try {
      var b = document.body;
      if (!b) return;
      var h = Math.ceil(Math.max(b.scrollHeight, b.offsetHeight));
      if (h > 0 && Math.abs(h - lastH) >= 2) {
        lastH = h;
        post({ type: "oc-widget-resize", height: h });
      }
    } catch (_) {}
  }
  function schedule(){ if (!raf) raf = requestAnimationFrame(measure); }
  window.opencodeWidget = {
    resize: function(h){
      var n = Math.ceil(Number(h) || 0);
      if (n >= 40) { lastH = n; post({ type: "oc-widget-resize", height: n }); }
      else schedule();
    },
    copy: function(text){
      post({ type: "oc-widget-copy", text: String(text ?? "") });
    }
  };
  if (typeof ResizeObserver === "function") {
    var ro = new ResizeObserver(schedule);
    window.addEventListener("DOMContentLoaded", function(){
      if (document.body) ro.observe(document.body);
      schedule();
    });
  }
  if (typeof MutationObserver === "function") {
    window.addEventListener("DOMContentLoaded", function(){
      if (document.body) {
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true });
      }
    });
  }
  window.addEventListener("load", function(){ schedule(); setTimeout(schedule, 120); setTimeout(schedule, 450); });
  setTimeout(schedule, 60);
})();
</script>`;

  const injectHead = `${baseCss}${bridgeScript}`;

  if (/<head\b[^>]*>/i.test(code)) {
    return code.replace(/<head\b[^>]*>/i, (m) => `${m}\n${injectHead}\n`);
  }
  if (/<html\b[^>]*>/i.test(code)) {
    return code.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head><meta charset="utf-8">${injectHead}</head>\n`);
  }
  if (/<!doctype\b[^>]*>/i.test(code)) {
    return code.replace(/<!doctype\b[^>]*>/i, (m) => `${m}\n<html><head><meta charset="utf-8">${injectHead}</head><body>`) + "\n</body></html>";
  }
  return `<!doctype html><html><head><meta charset="utf-8">${injectHead}</head><body>\n${code}\n</body></html>`;
}

export function ocEnsureReplyEnhanceStyles(doc) {
  if (!doc || !doc.head || doc.getElementById(OC_REPLY_ENHANCE_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = OC_REPLY_ENHANCE_STYLE_ID;
  style.textContent = `
/* === Antigravity-style Callouts (default + custom, on-demand) === */
.rendered-markdown blockquote[data-severity] {
  --oc-callout-accent: #8250df;
  position: relative;
  margin: 12px 0;
  padding: 10px 14px 10px 15px;
  border: none !important;
  border-left: 3.5px solid var(--oc-callout-accent) !important;
  border-radius: 0 8px 8px 0;
  background: color-mix(in srgb, var(--oc-callout-accent) 7%, transparent) !important;
  color: inherit;
}
.rendered-markdown blockquote[data-severity="note"] { --oc-callout-accent: #3b82f6; }
.rendered-markdown blockquote[data-severity="tip"] { --oc-callout-accent: #22c55e; }
.rendered-markdown blockquote[data-severity="important"] { --oc-callout-accent: #8250df; }
.rendered-markdown blockquote[data-severity="warning"] { --oc-callout-accent: #eab308; }
.rendered-markdown blockquote[data-severity="caution"] { --oc-callout-accent: #ef4444; }
.rendered-markdown blockquote[data-severity="success"] { --oc-callout-accent: #10b981; }
.rendered-markdown blockquote[data-severity="summary"] { --oc-callout-accent: #06b6d4; }
.rendered-markdown blockquote[data-severity="next"] { --oc-callout-accent: #6366f1; }
.rendered-markdown blockquote[data-severity="custom"] { --oc-callout-accent: #8b5cf6; }

.rendered-markdown blockquote[data-severity] > p:first-child {
  margin-top: 0;
}
.rendered-markdown blockquote[data-severity] > p:last-child,
.rendered-markdown blockquote[data-severity] > ul:last-child,
.rendered-markdown blockquote[data-severity] > ol:last-child {
  margin-bottom: 0;
}
.rendered-markdown blockquote[data-severity] span[data-oc-callout-title] {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.35;
  color: var(--oc-callout-accent);
  margin-bottom: 6px;
  user-select: none;
}
.rendered-markdown blockquote[data-severity] span[data-oc-callout-title] .codicon {
  color: var(--oc-callout-accent);
  font-size: 14px;
}

/* === Seamless Embedded Interactive Widget (.oc-inline-widget) === */
.oc-inline-widget {
  position: relative;
  margin: 10px 0;
  border-radius: 10px;
  border: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 11%, transparent);
  background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 45%, transparent);
  overflow: hidden;
  transition: border-color 0.16s ease;
}
.oc-inline-widget:hover {
  border-color: color-mix(in srgb, var(--vscode-foreground, #ffffff) 20%, transparent);
}
.oc-inline-widget-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 5px 10px;
  font-size: 11.5px;
  color: var(--vscode-descriptionForeground, rgba(255,255,255,.65));
  border-bottom: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
  background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 70%, transparent);
}
.oc-inline-widget.is-frameless .oc-inline-widget-bar {
  position: absolute;
  top: 6px;
  right: 8px;
  z-index: 5;
  padding: 3px 5px;
  border: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 12%, transparent);
  border-radius: 7px;
  background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 88%, transparent);
  backdrop-filter: blur(8px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.15s ease;
}
.oc-inline-widget.is-frameless:hover .oc-inline-widget-bar,
.oc-inline-widget.is-frameless:focus-within .oc-inline-widget-bar,
.oc-inline-widget.is-frameless.is-source .oc-inline-widget-bar,
.oc-inline-widget.is-frameless.is-collapsed .oc-inline-widget-bar,
.oc-inline-widget.is-frameless.is-streaming .oc-inline-widget-bar {
  opacity: 1;
  pointer-events: auto;
}
.oc-inline-widget-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.oc-inline-widget-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #8250df;
  flex: none;
}
.oc-inline-widget.is-streaming .oc-inline-widget-dot {
  animation: oc-widget-pulse 1.2s ease-in-out infinite;
}
@keyframes oc-widget-pulse {
  0%, 100% { opacity: 0.35; transform: scale(0.85); }
  50% { opacity: 1; transform: scale(1.15); }
}
.oc-inline-widget-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: none;
}
.oc-inline-widget-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  height: 22px;
  padding: 0 6px;
  border: none;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  font-size: 11px;
  cursor: pointer;
  opacity: 0.8;
}
.oc-inline-widget-btn:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 10%, transparent);
}
.oc-inline-widget-stage {
  position: relative;
  width: 100%;
  min-height: 64px;
  overflow: hidden;
}
.oc-inline-widget-stage > iframe,
.oc-inline-widget-stage > .webview {
  width: 100% !important;
  height: 100% !important;
  border: none !important;
  display: block;
}
.oc-inline-widget-status {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 12px;
  color: var(--vscode-descriptionForeground, rgba(255,255,255,.65));
  pointer-events: none;
}
.oc-inline-widget-source {
  display: none;
  margin: 0;
  padding: 10px 12px;
  max-height: 360px;
  overflow: auto;
  font-family: var(--vscode-editor-font-family, Consolas, monospace);
  font-size: 12px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  background: color-mix(in srgb, var(--vscode-editor-background, #111113) 85%, transparent);
  color: var(--vscode-editor-foreground, inherit);
}
.oc-inline-widget.is-source .oc-inline-widget-stage {
  display: none;
}
.oc-inline-widget.is-source .oc-inline-widget-source {
  display: block;
}
.oc-inline-widget.is-collapsed .oc-inline-widget-stage,
.oc-inline-widget.is-collapsed .oc-inline-widget-source {
  display: none;
}
.oc-inline-widget.is-collapsed.is-frameless .oc-inline-widget-bar {
  position: static;
  border: none;
  border-radius: 0;
  background: transparent;
}
`;
  doc.head.appendChild(style);
}

export function ocHydrateCalloutColors(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const nodes = root.querySelectorAll("blockquote[data-callout-color]");
  for (const el of nodes) {
    const color = ocSanitizeHexColor(el.getAttribute("data-callout-color"));
    if (color) {
      el.style.setProperty("--oc-callout-accent", color);
    }
  }
}

export class OcInlineWidgetPart {
  constructor(opts) {
    this.reuseKey = opts.reuseKey;
    this.webviewService = opts.webviewService;
    this.onDidChangeHeight = opts.onDidChangeHeight;
    this.doc = opts.doc;
    this.win = opts.win || opts.doc?.defaultView;
    this._code = String(opts.code ?? "");
    this._lang = String(opts.lang ?? "opencode-widget");
    this._raw = String(opts.raw ?? "");
    this._isComplete = !!opts.isComplete;
    this._hash = ocFastHash(this._code);
    this._disposed = false;
    this._view = null;
    this._msgDisp = null;
    this._fatalDisp = null;
    this._attachObs = null;
    this._readyObs = null;
    this._bootTimer = null;
    this._showSource = false;
    this._collapsed = false;
    this._generation = 0;

    const meta = ocParseWidgetMeta(this._lang, this._raw, this._code);
    this._meta = meta;
    this._height = meta.initialHeight;

    ocEnsureReplyEnhanceStyles(this.doc);

    const root = this.doc.createElement("div");
    root.className = "oc-inline-widget" + (meta.title ? "" : " is-frameless") + (this._isComplete ? "" : " is-streaming");
    root.dataset.ocWidgetKey = this.reuseKey;
    this.element = root;

    const bar = this.doc.createElement("div");
    bar.className = "oc-inline-widget-bar";
    root.appendChild(bar);

    const titleWrap = this.doc.createElement("div");
    titleWrap.className = "oc-inline-widget-title";
    const dot = this.doc.createElement("span");
    dot.className = "oc-inline-widget-dot";
    titleWrap.appendChild(dot);
    this._titleEl = this.doc.createElement("span");
    this._titleEl.textContent = meta.title || (this._isComplete ? "交互模块" : "正在生成交互模块…");
    titleWrap.appendChild(this._titleEl);
    bar.appendChild(titleWrap);

    const actions = this.doc.createElement("div");
    actions.className = "oc-inline-widget-actions";
    bar.appendChild(actions);

    const mkBtn = (label, title, onClick) => {
      const b = this.doc.createElement("button");
      b.type = "button";
      b.className = "oc-inline-widget-btn";
      b.textContent = label;
      b.title = title;
      b.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onClick(b);
      });
      actions.appendChild(b);
      return b;
    };

    this._sourceBtn = mkBtn("源码", "切换查看源码 / 交互预览", () => {
      this._showSource = !this._showSource;
      this._collapsed = false;
      this.element.classList.remove("is-collapsed");
      this.element.classList.toggle("is-source", this._showSource);
      this._sourceBtn.textContent = this._showSource ? "预览" : "源码";
      this._collapseBtn.textContent = "收起";
      this._notifyHeight();
    });

    mkBtn("刷新", "重新加载交互模块", () => {
      if (this._collapsed) {
        this._collapsed = false;
        this.element.classList.remove("is-collapsed");
        this._collapseBtn.textContent = "收起";
      }
      if (this._showSource) {
        this._showSource = false;
        this.element.classList.remove("is-source");
        this._sourceBtn.textContent = "源码";
      }
      if (this._isComplete) this._mountWebview();
    });

    mkBtn("复制", "复制模块源码", (btn) => {
      try {
        void this.win?.navigator?.clipboard?.writeText?.(this._code);
        const orig = btn.textContent;
        btn.textContent = "已复制";
        setTimeout(() => { if (!this._disposed) btn.textContent = orig; }, 1200);
      } catch {}
    });

    this._collapseBtn = mkBtn("收起", "收起或展开模块", () => {
      this._collapsed = !this._collapsed;
      this.element.classList.toggle("is-collapsed", this._collapsed);
      this._collapseBtn.textContent = this._collapsed ? "展开" : "收起";
      if (this._collapsed) this._dropView();
      else if (this._isComplete && !this._showSource) this._mountWebview();
      this._notifyHeight();
    });

    this._stage = this.doc.createElement("div");
    this._stage.className = "oc-inline-widget-stage";
    this._stage.style.height = (this._isComplete ? this._height : 72) + "px";
    root.appendChild(this._stage);

    this._status = this.doc.createElement("div");
    this._status.className = "oc-inline-widget-status";
    this._status.textContent = this._isComplete ? "正在加载交互模块…" : "正在生成交互模块…";
    this._stage.appendChild(this._status);

    this._sourcePre = this.doc.createElement("pre");
    this._sourcePre.className = "oc-inline-widget-source";
    this._sourcePre.textContent = this._code;
    root.appendChild(this._sourcePre);

    if (this._isComplete) {
      this._mountWebview();
    }
  }

  static makeReuseKey(elementId, codeBlockIndex, languageId) {
    return `${String(elementId ?? "")}:${codeBlockIndex}:${String(languageId ?? "").toLowerCase()}`;
  }

  hasSameContent(code, isComplete) {
    return this._isComplete === !!isComplete && this._hash === ocFastHash(code);
  }

  updateStreaming(code, raw, isComplete) {
    if (this._disposed) return;
    const nextCode = String(code ?? "");
    const nextHash = ocFastHash(nextCode);
    const becameComplete = !this._isComplete && !!isComplete;
    if (nextHash === this._hash && this._isComplete === !!isComplete) return;

    this._code = nextCode;
    this._raw = String(raw ?? "");
    this._hash = nextHash;
    this._isComplete = !!isComplete;
    this._sourcePre.textContent = this._code;

    const meta = ocParseWidgetMeta(this._lang, this._raw, this._code);
    this._meta = meta;
    if (meta.title) {
      this._titleEl.textContent = meta.title;
      this.element.classList.remove("is-frameless");
    }

    if (becameComplete) {
      this.element.classList.remove("is-streaming");
      if (!meta.title) this._titleEl.textContent = "交互模块";
      this._height = meta.initialHeight;
      this._stage.style.height = this._height + "px";
      if (!this._collapsed) this._mountWebview();
      this._notifyHeight();
    }
  }

  _notifyHeight() {
    try { this.onDidChangeHeight?.(); } catch {}
  }

  _endAttach() {
    this._attachObs?.disconnect();
    this._attachObs = null;
  }

  _endReady() {
    clearTimeout(this._bootTimer);
    this._bootTimer = null;
    this._readyObs?.disconnect();
    this._readyObs = null;
  }

  _dropView() {
    this._endReady();
    try { this._msgDisp?.dispose?.(); } catch {}
    this._msgDisp = null;
    try { this._fatalDisp?.dispose?.(); } catch {}
    this._fatalDisp = null;
    const old = this._view;
    this._view = null;
    try { old?.dispose?.(); } catch {}
  }

  _setStatus(text) {
    this._status.textContent = text;
    this._status.style.display = text ? "flex" : "none";
  }

  _mountWebview() {
    if (this._disposed || !this.webviewService || this._collapsed) return;
    const gen = ++this._generation;
    const current = () => !this._disposed && gen === this._generation;
    this._endAttach();
    this._setStatus("正在加载交互模块…");

    const doMount = () => {
      if (!current() || !this._stage.isConnected) return;
      this._endAttach();
      try {
        this._dropView();
        const win = this._stage.ownerDocument.defaultView;
        const wv = this._view = this.webviewService.createWebviewElement({
          title: this._meta.title || "OpenCode Interactive Widget",
          providedViewType: "opencode.inlineWidget",
          options: { purpose: "chatOutputItem", enableFindWidget: false, tryRestoreScrollPosition: false },
          contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [] },
          extension: void 0
        });

        this._fatalDisp = wv.onFatalError?.(() => {
          if (!current() || this._view !== wv) return;
          this._endReady();
          this._setStatus("交互模块加载失败，点击刷新重试");
        });

        this._msgDisp = wv.onMessage?.((ev) => {
          if (!current() || this._view !== wv) return;
          const m = ev && (ev.message ?? ev);
          if (!m || typeof m !== "object") return;
          if (m.type === "oc-widget-resize") {
            const rawH = Math.ceil(Number(m.height) || 0);
            const clamped = Math.max(64, Math.min(this._meta.maxHeight || 1200, rawH));
            if (Math.abs(clamped - this._height) >= 2) {
              this._height = clamped;
              this._stage.style.height = clamped + "px";
              this._notifyHeight();
            }
          } else if (m.type === "oc-widget-copy" && typeof m.text === "string") {
            try { void this.win?.navigator?.clipboard?.writeText?.(m.text); } catch {}
          }
        });

        const checkReady = () => {
          if (!current() || this._view !== wv || !wv.element?.classList?.contains("ready")) return;
          this._endReady();
          this._setStatus("");
        };
        if (wv.element && win?.MutationObserver) {
          this._readyObs = new win.MutationObserver(checkReady);
          this._readyObs.observe(wv.element, { attributes: true, attributeFilter: ["class"] });
        }
        this._bootTimer = setTimeout(() => {
          if (current() && this._view === wv) this._setStatus("");
        }, 5000);

        wv.mountTo(this._stage, win);
        wv.setHtml(ocBuildWidgetDocumentHtml(this._code, "webview"));
        checkReady();
        this._notifyHeight();
      } catch {
        if (current()) {
          this._dropView();
          this._setStatus("交互模块无法启动，可切换查看源码");
        }
      }
    };

    if (this._stage.isConnected) {
      doMount();
    } else if (this.win?.MutationObserver && this.doc?.documentElement) {
      this._attachObs = new this.win.MutationObserver(doMount);
      this._attachObs.observe(this.doc.documentElement, { childList: true, subtree: true });
    }
  }

  onDidRemount() {
    if (this._disposed || !this._isComplete || this._collapsed || this._showSource) return;
    queueMicrotask(() => {
      if (!this._disposed && this._isComplete && !this._collapsed) {
        this._mountWebview();
      }
    });
  }

  layout() {
    // Webview fills stage 100% width; height is driven by ResizeObserver inside widget.
  }

  dispose() {
    this._disposed = true;
    this._generation++;
    this._endAttach();
    this._dropView();
  }
}

export const OC_REPLY_FORMAT_GUIDE = [
  "<reply_formatting_capabilities>",
  "OpenCode supports optional rich reply elements (use strictly on demand when they improve clarity or interactivity; plain prose is preferred for simple replies):",
  "1. Structured callout blocks (Antigravity / GFM style): start a blockquote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`, `[!SUCCESS]`, `[!SUMMARY]`, or `[!NEXT]`. You can also customize the title and optional hex accent color, e.g. `> [!IMPORTANT 关键结论]`, `> [!TIP|优化建议]`, or `> [!自定义标题|#06b6d4]`.",
  "2. Seamless embedded interactive modules: when a visual demo, multi-option switcher (e.g. clicking scheme buttons to preview different CSS/Canvas/SVG effects directly below), calculator, or interactive UI helps the user inside the reply, output a self-contained HTML/CSS/JS fenced code block tagged `opencode-widget` (optionally with metadata such as ```opencode-widget title=\"特效预览\" height=320```; omit `title` for a frameless seamless embed). Use standard `html` fences when you only want to display source code.",
  "Inside `opencode-widget`, keep assets self-contained (inline CSS/JS/SVG/Canvas), adapt to dark/light themes using `var(--vscode-foreground)` and transparent or subtle card backgrounds, and avoid external network dependencies.",
  "</reply_formatting_capabilities>"
].join("\n");

export { OC_CALLOUT_PRESETS, OC_WIDGET_LANGS, ocEscapeHtml, ocSanitizeHexColor };

// AllDe Reply Enhancement: Antigravity-style Callouts (default + custom) & Seamless Inline Interactive Widgets.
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
  "allde-widget",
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
  window.alldeWidget = {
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
.interactive-session .rendered-markdown blockquote[data-severity],
.rendered-markdown blockquote[data-severity] {
  --oc-callout-accent: #8250df;
  position: relative;
  margin: 12px 0;
  padding: 10px 14px 10px 15px;
  border: none !important;
  border-left: 3.5px solid var(--oc-callout-accent) !important;
  border-radius: 0 8px 8px 0;
  background: color-mix(in srgb, var(--oc-callout-accent) 9%, transparent) !important;
  color: inherit;
}
.interactive-session .rendered-markdown blockquote[data-severity="note"], .rendered-markdown blockquote[data-severity="note"] { --oc-callout-accent: #3b82f6; }
.interactive-session .rendered-markdown blockquote[data-severity="tip"], .rendered-markdown blockquote[data-severity="tip"] { --oc-callout-accent: #22c55e; }
.interactive-session .rendered-markdown blockquote[data-severity="important"], .rendered-markdown blockquote[data-severity="important"] { --oc-callout-accent: #8250df; }
.interactive-session .rendered-markdown blockquote[data-severity="warning"], .rendered-markdown blockquote[data-severity="warning"] { --oc-callout-accent: #eab308; }
.interactive-session .rendered-markdown blockquote[data-severity="caution"], .rendered-markdown blockquote[data-severity="caution"] { --oc-callout-accent: #ef4444; }
.interactive-session .rendered-markdown blockquote[data-severity="success"], .rendered-markdown blockquote[data-severity="success"] { --oc-callout-accent: #10b981; }
.interactive-session .rendered-markdown blockquote[data-severity="summary"], .rendered-markdown blockquote[data-severity="summary"] { --oc-callout-accent: #06b6d4; }
.interactive-session .rendered-markdown blockquote[data-severity="next"], .rendered-markdown blockquote[data-severity="next"] { --oc-callout-accent: #6366f1; }
.interactive-session .rendered-markdown blockquote[data-severity="custom"], .rendered-markdown blockquote[data-severity="custom"] { --oc-callout-accent: #8b5cf6; }

.interactive-session .rendered-markdown blockquote[data-severity] > p:first-child,
.rendered-markdown blockquote[data-severity] > p:first-child {
  margin-top: 0;
}
.interactive-session .rendered-markdown blockquote[data-severity] > p:last-child,
.interactive-session .rendered-markdown blockquote[data-severity] > ul:last-child,
.interactive-session .rendered-markdown blockquote[data-severity] > ol:last-child,
.rendered-markdown blockquote[data-severity] > p:last-child,
.rendered-markdown blockquote[data-severity] > ul:last-child,
.rendered-markdown blockquote[data-severity] > ol:last-child {
  margin-bottom: 0;
}
.interactive-session .rendered-markdown blockquote[data-severity] span[data-oc-callout-title],
.rendered-markdown blockquote[data-severity] span[data-oc-callout-title] {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  line-height: 1.35;
  color: var(--oc-callout-accent) !important;
  margin-bottom: 6px;
  user-select: none;
}
.interactive-session .rendered-markdown blockquote[data-severity] span[data-oc-callout-title] .codicon,
.rendered-markdown blockquote[data-severity] span[data-oc-callout-title] .codicon {
  color: var(--oc-callout-accent) !important;
  font-size: 14px;
}

/* === Seamless Embedded Interactive Widget (.oc-inline-widget, chrome-free) === */
.oc-inline-widget {
  position: relative;
  margin: 8px 0;
  border: none;
  background: transparent;
  overflow: hidden;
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
    this._lang = String(opts.lang ?? "allde-widget");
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
    this._generation = 0;
    this._remountQueued = false;
    this._wasDetached = false;
    this._retriedBoot = false;
    this._io = null;
    this._onVisChange = null;

    const meta = ocParseWidgetMeta(this._lang, this._raw, this._code);
    this._meta = meta;
    this._height = meta.initialHeight;

    ocEnsureReplyEnhanceStyles(this.doc);

    const root = this.doc.createElement("div");
    root.className = "oc-inline-widget" + (this._isComplete ? "" : " is-streaming");
    root.dataset.ocWidgetKey = this.reuseKey;
    this.element = root;

    this._stage = this.doc.createElement("div");
    this._stage.className = "oc-inline-widget-stage";
    this._stage.style.height = (this._isComplete ? this._height : 72) + "px";
    root.appendChild(this._stage);

    this._status = this.doc.createElement("div");
    this._status.className = "oc-inline-widget-status";
    this._status.textContent = this._isComplete ? "正在加载交互模块…" : "正在生成交互模块…";
    this._stage.appendChild(this._status);

    this._setupRecovery();

    if (this._isComplete) {
      this._mountWebview();
    }
  }

  _setupRecovery() {
    if (this.win && typeof this.win.IntersectionObserver === "function") {
      this._io = new this.win.IntersectionObserver((entries) => {
        if (this._disposed || !this._isComplete) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) {
            if (!this._stage.isConnected) this._wasDetached = true;
            continue;
          }
          const notReady = !this._view || !this._view.element?.isConnected || !this._view.element?.classList?.contains("ready");
          if (this._wasDetached || notReady) {
            this._wasDetached = false;
            this.onDidRemount();
          }
        }
      }, { threshold: 0 });
      try { this._io.observe(this.element); } catch {}
    }
    if (this.doc && typeof this.doc.addEventListener === "function") {
      this._onVisChange = () => {
        if (this._disposed || !this._isComplete || this.doc.visibilityState !== "visible" || !this._stage.isConnected) return;
        const notReady = !this._view || !this._view.element?.isConnected || !this._view.element?.classList?.contains("ready");
        if (notReady) this.onDidRemount();
      };
      this.doc.addEventListener("visibilitychange", this._onVisChange);
    }
  }

  static makeReuseKey(elementId, codeBlockIndex, languageId) {
    return `${String(elementId ?? "")}:${codeBlockIndex}:${String(languageId ?? "").toLowerCase()}`;
  }

  hasSameContent(code, isComplete) {
    return this._isComplete === !!isComplete && this._hash === ocFastHash(code);
  }

  updateStreaming(code, raw, isComplete, wasReinserted = false) {
    if (this._disposed) return;
    const nextCode = String(code ?? "");
    const nextHash = ocFastHash(nextCode);
    const becameComplete = !this._isComplete && !!isComplete;
    if (nextHash === this._hash && this._isComplete === !!isComplete) {
      if (wasReinserted && this._isComplete) {
        this.onDidRemount();
      }
      return;
    }

    this._code = nextCode;
    this._raw = String(raw ?? "");
    this._hash = nextHash;
    this._isComplete = !!isComplete;

    const meta = ocParseWidgetMeta(this._lang, this._raw, this._code);
    this._meta = meta;

    if (becameComplete) {
      this.element.classList.remove("is-streaming");
      this._height = meta.initialHeight;
      this._stage.style.height = this._height + "px";
      this._mountWebview();
      this._notifyHeight();
    } else if (wasReinserted && this._isComplete) {
      this.onDidRemount();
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
    if (this._disposed || !this.webviewService) return;
    const gen = ++this._generation;
    const current = () => !this._disposed && gen === this._generation;
    this._endAttach();
    this._setStatus("正在加载交互模块…");

    const doMount = () => {
      if (!current() || !this._stage.isConnected) return;
      this._endAttach();
      this._wasDetached = false;
      try {
        this._dropView();
        const win = this._stage.ownerDocument.defaultView;
        const wv = this._view = this.webviewService.createWebviewElement({
          title: this._meta.title || "AllDe Interactive Widget",
          providedViewType: "allde.inlineWidget",
          options: { purpose: "chatOutputItem", enableFindWidget: false, tryRestoreScrollPosition: false },
          contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [] },
          extension: void 0
        });

        this._fatalDisp = wv.onFatalError?.(() => {
          if (!current() || this._view !== wv) return;
          this._endReady();
          if (!this._retriedBoot && this._stage.isConnected) {
            this._retriedBoot = true;
            setTimeout(() => {
              if (!this._disposed && this._stage.isConnected) this._mountWebview();
            }, 400);
            return;
          }
          this._setStatus("交互模块加载失败");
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
          this._retriedBoot = false;
          this._setStatus("");
        };
        if (wv.element && win?.MutationObserver) {
          this._readyObs = new win.MutationObserver(checkReady);
          this._readyObs.observe(wv.element, { attributes: true, attributeFilter: ["class"] });
        }
        this._bootTimer = setTimeout(() => {
          if (!current() || this._view !== wv) return;
          if (!wv.element?.classList?.contains("ready") && !this._retriedBoot && this._stage.isConnected) {
            this._retriedBoot = true;
            this._mountWebview();
            return;
          }
          this._setStatus("");
        }, 4000);

        wv.mountTo(this._stage, win);
        wv.setHtml(ocBuildWidgetDocumentHtml(this._code, "webview"));
        checkReady();
        this._notifyHeight();
      } catch {
        if (current()) {
          this._dropView();
          this._setStatus("交互模块加载失败");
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
    if (this._disposed || !this._isComplete || this._remountQueued) return;
    this._remountQueued = true;
    queueMicrotask(() => {
      this._remountQueued = false;
      if (!this._disposed && this._isComplete) {
        this._mountWebview();
      }
    });
  }

  layout() {
    if (this._disposed || !this._isComplete || !this._stage.isConnected) return;
    if (this._wasDetached || !this._view || !this._view.element?.isConnected) {
      this._wasDetached = false;
      this.onDidRemount();
    }
  }

  dispose() {
    this._disposed = true;
    this._generation++;
    try { this._io?.disconnect(); } catch {}
    this._io = null;
    if (this._onVisChange && this.doc) { try { this.doc.removeEventListener("visibilitychange", this._onVisChange); } catch {} }
    this._onVisChange = null;
    this._endAttach();
    this._dropView();
  }
}

export const OC_REPLY_FORMAT_GUIDE = [
  "<reply_formatting_capabilities>",
  "AllDe supports optional rich reply elements (use strictly on demand when they improve clarity or interactivity; plain prose is preferred for simple replies):",
  "1. Structured callout blocks (Antigravity / GFM style): start a blockquote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`, `[!SUCCESS]`, `[!SUMMARY]`, or `[!NEXT]`. You can also customize the title and optional hex accent color, e.g. `> [!IMPORTANT 关键结论]`, `> [!TIP|优化建议]`, or `> [!自定义标题|#06b6d4]`.",
  "2. Seamless embedded interactive modules: when a visual demo, multi-option switcher (e.g. clicking scheme buttons to preview different CSS/Canvas/SVG effects directly below), calculator, or interactive UI helps the user inside the reply, output a self-contained HTML/CSS/JS fenced code block tagged `allde-widget` (optionally with metadata such as ```allde-widget title=\"特效预览\" height=320```; omit `title` for a frameless seamless embed). Use standard `html` fences when you only want to display source code.",
  "Inside `allde-widget`, keep assets self-contained (inline CSS/JS/SVG/Canvas), adapt to dark/light themes using `var(--vscode-foreground)` and transparent or subtle card backgrounds, and avoid external network dependencies.",
  "3. Real terminal progress (automatic, bound to the command): when running downloads, builds, packaging, installs, git fetches, archives, or media jobs via `run_command`, AllDe parses real live progress (percentage, size, transfer speed, ETA, elapsed time, build steps) from that command's own output and binds the progress bar at the bottom of the reply to its command_id, so it keeps updating in real time until the command really ends, even after run_command returns, times out into the background, or the reply finishes. Do not poll get_command_output just to refresh the bar. Bars stay after completion by default (pinned); pass progress_display=temporary on run_command only when a lingering bar would be noise (it then fades about 2 seconds after the command ends). Do NOT manually push fabricated `report_progress` / `progress_bar` percentages for terminal commands; only use `report_progress` sparingly for non-terminal batch tasks with real verifiable counts (its display also defaults to pinned; display=temporary fades after completion).",
  "</reply_formatting_capabilities>"
].join("\n");

export { OC_CALLOUT_PRESETS, OC_WIDGET_LANGS, ocEscapeHtml, ocSanitizeHexColor };


// AllDe：转圈图标相位同步。
// 聊天流式输出时进度行会被反复重建，每个新建的转圈图标都从 0° 开始转，看起来就是“卡住、往回弹”。
// 这里让每个开始转圈的元素按同一个全局时钟设负的 animation-delay，重建后接着原来的角度转。
// codicon-spin 是 1.5s steps(30)，见 workbench.desktop.main.css。
const OC_SPIN_PERIOD_MS = 1500;
const OC_SPIN_SELECTOR = ".codicon-modifier-spin,.codicon-loading,.codicon-loading-compact,.codicon-tree-item-loading";
const OC_SPIN_STYLE_ID = "oc-spin-phase-sync-style";
function ocInstallSpinPhaseSync() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  if (globalThis.__ocSpinPhaseSyncInstalled) return;
  globalThis.__ocSpinPhaseSyncInstalled = true;
  const epoch = 0; // performance.now() 的原点，所有窗口内元素共用
  const spinning = new WeakSet();
  const phase = () => `-${Math.round((performance.now() - epoch) % OC_SPIN_PERIOD_MS)}ms`;
  const mark = (el) => {
    if (spinning.has(el)) return;
    spinning.add(el);
    el.style.setProperty("--oc-spin-delay", phase());
  };
  const visit = (node) => {
    if (!node || node.nodeType !== 1) return;
    if (node.matches(OC_SPIN_SELECTOR)) mark(node);
    if (node.firstElementChild) for (const el of node.querySelectorAll(OC_SPIN_SELECTOR)) mark(el);
  };
  const ensureStyle = () => {
    if (document.getElementById(OC_SPIN_STYLE_ID) || !document.head) return;
    const style = document.createElement("style");
    style.id = OC_SPIN_STYLE_ID;
    style.textContent = ".codicon-modifier-spin,.codicon-loading,.codicon-modifier-spin::before,.codicon-loading::before,.codicon-loading-compact::before,.codicon-tree-item-loading::before{animation-delay:var(--oc-spin-delay,0s)!important}";
    document.head.appendChild(style);
  };
  const start = () => {
    ensureStyle();
    if (document.body) visit(document.body);
    new MutationObserver((records) => {
      for (const r of records) {
        if (r.type === "attributes") {
          const el = r.target;
          if (el.matches(OC_SPIN_SELECTOR)) mark(el);
          else if (spinning.has(el)) spinning.delete(el); // 停转后再转时重新对齐
        } else {
          for (const n of r.addedNodes) visit(n);
        }
      }
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
try { ocInstallSpinPhaseSync(); } catch {}

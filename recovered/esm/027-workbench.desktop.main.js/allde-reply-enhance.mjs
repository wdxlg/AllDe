// AllDe Reply Enhancement: Antigravity-style Callouts (default + custom) & Seamless Inline Interactive Widgets.
// Shared across workbench.desktop.main.js and sessions.desktop.main.js via sync-shared.cjs.
import { ensureAllDeBridgeStyles } from './allde-workbench-bridge.mjs';

const OC_REPLY_ENHANCE_STYLE_ID = "oc-reply-enhance-style";

// 数字独立于可折叠标题，避免展开、标题生成和缓存重写计时。只统计本组的思考片段。
export function ocThinkingClock(group) {
  let timer, badge;
  function update() {
    clearTimeout(timer);
    const label = group._collapseButton?.labelElement;
    if (!label || !group.containsReasoning || group._store.isDisposed) return;
    const now = Date.now();
    const response = group.element?.model?.entireResponse?.value ?? group.element?.response?.value;
    const live = group.isActive && !group.streamingCompleted && !group.element?.isComplete && !group.element?.isCanceled;
    const seen = new Set();
    let total = 0, measured = false, running = false;
    // 数组形式的同一片段会渲染为多行；同 id 的流式更新以最新一项为准。
    for (let i = group.allThinkingParts.length - 1; i >= 0; i--) {
      const part = group.allThinkingParts[i];
      if (!part?.value?.length) continue;
      const key = part.id ? `${part.id}:${part.ocAppearedAt ?? ''}` : part;
      if (seen.has(key)) continue;
      seen.add(key);
      let ms = part.reasoningDurationMs;
      if (!Number.isFinite(ms)) {
        // 最后一包可能已在模型上结束，但标题仍引用上一包的副本。
        const index = response?.findLastIndex?.(p => p === part || (p?.kind === 'thinking' && p.ocAppearedAt === part.ocAppearedAt && (!part.id || !p.id || p.id === part.id))) ?? -1;
        const current = response?.[index] ?? part;
        const at = Number(current.metadata?.ocStartedAt);
        const start = at > 0 && at <= now ? at : current.ocAppearedAt;
        ms = current.reasoningDurationMs;
        if (!Number.isFinite(ms) && start > 0 && start <= now) {
          const next = index >= 0 ? response[index + 1] : undefined;
          if (next?.ocAppearedAt > start) ms = next.ocAppearedAt - start;
          else if (live && !next && i === group.allThinkingParts.length - 1) {
            ms = now - start;
            running = true;
          }
        }
      }
      if (Number.isFinite(ms) && ms >= 0) { total += ms; measured = true; }
    }
    if (!measured) return;
    const host = running && group.fixedScrollingMode && group.workingSpinnerLabel && !group.spinnerShowsTool ? group.workingSpinnerLabel : label;
    if (!badge) {
      badge = label.ownerDocument.createElement('span');
      badge.className = 'oc-thinking-seconds';
      badge.style.cssText = 'flex:none;margin-inline-start:5px;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:.92em;color:var(--vscode-descriptionForeground)';
    }
    if (host === label) {
      if (label.nextSibling !== badge) label.after(badge);
    } else if (badge.parentNode !== host) host.append(badge);
    const text = `${Math.floor(total / 1000)}秒`;
    if (badge.textContent !== text) badge.textContent = text;
    if (running) timer = setTimeout(update, 1000 - total % 1000);
  }
  return { update, dispose() { clearTimeout(timer); badge?.remove(); } };
}

// Only discard known non-rendering markers. A tool, thinking step, warning or
// unfamiliar part is evidence of a reply even when its plain text is empty.
function ocIsReplyPlaceholder(part) {
  if (part?.kind === "undoStop" || part?.kind === "working") return true;
  if (part?.kind === "progressMessage" && part.shimmer === true && part.id == null) return true;
  if (part?.kind !== "markdownContent" && part?.kind !== "progressMessage") return false;
  return typeof part.content?.value === "string" && !/\S/.test(part.content.value);
}

// Project the active branch onto the list, not the stored transcript. Removing
// the row before tree layout also removes its toolbar, timer and measured height.
export function ocCompactChatRows(items, isRequestVM, isResponseVM) {
  const user = row => !!row && isRequestVM(row) && row.pendingKind === undefined && !row.isSystemInitiated && !row.confirmation && !row.isTerminalCommand;
  const visible = items.filter((reply, index) => {
    if (!isResponseVM(reply) || !reply.isComplete || reply.shouldBeRemovedOnSend) return true;
    const previous = items[index - 1];
    if (!user(previous) || previous.id !== reply.requestId || !user(items[index + 1])) return true;
    const parts = reply.response?.value;
    if (!Array.isArray(parts) || !parts.every(ocIsReplyPlaceholder)) return true;
    const error = reply.errorDetails;
    if (error && (error.responseIsFiltered || (error.code !== "canceled" && error.message !== "Canceled"))) return true;
    if (reply.contentReferences?.length || reply.codeCitations?.length || reply.model?.followups?.length) return true;
    if (reply.progressMessages?.some(part => !ocIsReplyPlaceholder(part))) return true;
    // Bridge task cards can be attached to a turn independently of its parts.
    const session = String(reply.sessionResource ?? "");
    const cards = globalThis.__ocBridgeTaskListForTurn?.(session, reply.requestId)
      ?? [globalThis.__ocBridgeTasksForTurn?.(session, reply.requestId, reply.username, false)];
    return cards.some(card => card?.todos?.length);
  });

  // Monaco recycles rows and may not mount both neighbours. Derive the group
  // edges from this list's visible branch rather than DOM siblings or stored VMs.
  const requestGroups = new Map();
  let previous;
  for (const row of visible) {
    if (!user(row) || row.shouldBeRemovedOnSend) {
      previous = undefined;
      continue;
    }
    if (previous) {
      requestGroups.set(previous.id, requestGroups.has(previous.id) ? "middle" : "first");
      requestGroups.set(row.id, "last");
    }
    previous = row;
  }
  return { items: visible, requestGroups };
}

// Resolve to native Codicon keys, never to markup or a class derived from model text.
// Prefer a known operation over a localized description or a path in its arguments.
const OC_TOOL_ICONS = new Map([
  ['bridge_batch', 'layers'], ['read_files', 'files'], ['read_image', 'fileMedia'],
  ['list_directory', 'folderOpened'], ['find_files', 'search'], ['search_files', 'search'],
  ['apply_patch', 'diff'], ['write_files', 'pencil'], ['get_diagnostics', 'checklist'],
  ['lsp', 'symbolMethod'], ['run_command', 'terminal'], ['send_command_input', 'terminal'],
  ['get_command_output', 'output'], ['cancel_command', 'stop'], ['wait', 'clock'],
  ['set_todos', 'tasklist'], ['update_plan', 'tasklist'], ['handoff', 'briefcase'],
  ['bridge_ask_user', 'question'], ['ask_user', 'question'], ['present_files', 'archive'], ['send_notification', 'bell'],
  ['skill', 'extensions'], ['list_skills', 'extensions'], ['tool_search', 'search'],
  ['subagent', 'organization'], ['subagent_fork', 'gitBranch'], ['list_agents', 'organization'],
  ['send_message', 'comment'], ['wait_agent', 'clock'], ['interrupt_agent', 'stop']
]);

export function ocToolIconName(toolId) {
  const name = String(toolId ?? '').toLowerCase().split(/__|[.:/]/).pop();
  return OC_TOOL_ICONS.get(name);
}

// Match the action, not keywords later in the sentence (e.g. “Preparing implementation”).
const OC_STEP_ICONS = [
  [/^(?:check(?:ing|ed)?\b|检查|核对|核查|确认|审查)/i, 'checklist'],
  [/^(?:inspect(?:ing|ed)?\b|review(?:ing|ed)?\b|查看|查阅|审阅|审视|复核)/i, 'inspect'],
  [/^(?:search|find|locat|explor|scan|look(?:ing)? (?:up|for)|查找|定位|检索|搜索|探索|扫描)/i, 'search'],
  [/^(?:read|load|open|读[取入]|阅读|打开|加载)/i, 'book'],
  [/^(?:defin|design|map(?:ping)?\b|outline|定义|设计|梳理|拆解)/i, 'listTree'],
  [/^(?:plan|schedul|规划|计划|安排|分解)/i, 'tasklist'],
  [/^(?:prepar|initializ|setup\b|setting up|准备|初始化|预备)/i, 'briefcase'],
  [/^(?:implement|cod(?:ing|e)\b|develop|refactor|实现|开发|重构|编写代码)/i, 'code'],
  [/^(?:edit|writ|wrote|patch|updat|chang|add|creat|apply|adjust|修改|编辑|写入|更新|调整|添加|新增|创建)/i, 'pencil'],
  [/^(?:debug|fix|trac|diagnos|investigat|troubleshoot|调试|修复|排查|诊断|追踪)/i, 'bug'],
  [/^(?:compar|diff\b|merg|对比|比较|合并)/i, 'diff'],
  [/^(?:test|verif|validat|running tests|测试|验证|校验)/i, 'beaker'],
  [/^(?:build|compil|packag|bundl|打包|构建|编译)/i, 'package'],
  [/^(?:commit|git commit|提交)/i, 'gitCommit'],
  [/^(?:execut|run(?:ning)?\b|ran\b|执行|运行)/i, 'terminal'],
  [/^(?:analy[sz]|evaluat|assess|分析|评估)/i, 'graph'],
  [/^(?:wait|await|等待)/i, 'clock'],
  [/^(?:delegat|subagent|assign|子代理|分派|委派)/i, 'organization'],
  [/^(?:summari[sz]|finali[sz]|wrap(?:ping)? up|总结|汇总|整理|收尾)/i, 'note']
];

export function ocStepIconName(title) {
  const action = String(title ?? '').slice(0, 120)
    .replace(/^[\s#>*_`•\-]+/, '')
    .replace(/^(?:(?:step|步骤)\s*\d+|\d+)\s*[.:)、：-]\s*/i, '')
    .replace(/^(?:正在|开始|继续|已完成|已)\s*/, '');
  return OC_STEP_ICONS.find(([pattern]) => pattern.test(action))?.[1] ?? 'lightbulb';
}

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
  "html-widget",
  "st-widget",
  "sillytavern-widget"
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
  const langLower = String(languageId ?? "").trim().toLowerCase();
  let initialHeight = (langLower === "st-widget" || langLower === "sillytavern-widget") ? 76 : 260;
  let maxHeight = (langLower === "st-widget" || langLower === "sillytavern-widget") ? 2400 : 1200;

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
  let code = String(rawCode ?? "").trim();
  const isStWidget = /(?:send_textarea|resizeIframe|SillyTavern|cat-collapsible|oracle-panel)/.test(code);
  if (isStWidget) {
    code = code.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, (block) => block
      .replace(/window\.parent\s*\?\.\s*document\b/g, "window.__alldeParentDoc")
      .replace(/window\.parent\.document\b/g, "window.__alldeParentDoc")
      .replace(/window\.parent\s*\?\.\s*postMessage\s*\(/g, "window.__alldeParentPostMessage(")
      .replace(/window\.parent\.postMessage\s*\(/g, "window.__alldeParentPostMessage(")
      .replace(/\bconst\s+parentWindow\s*=\s*window\.parent\b/g, "const parentWindow = window")
      .replace(/window\.(?:parent|top)\s*\?\.\s*SillyTavern\b/g, "window.SillyTavern")
      .replace(/window\.(?:parent|top)\.SillyTavern\b/g, "window.SillyTavern"));
  }
  const baseCss = `<style data-oc-widget-base>
:root{color-scheme:dark light;}
*,*::before,*::after{box-sizing:border-box;}
html{margin:0;padding:0;height:auto !important;min-height:0 !important;background:${isStWidget ? "transparent" : "var(--vscode-sideBar-background,var(--vscode-editor-background,transparent))"};overflow-x:auto;overflow-y:hidden;}
body{margin:0;padding:${isStWidget ? "4px 2px" : "8px 10px"};height:auto !important;min-height:0 !important;background:${isStWidget ? "transparent" : "var(--vscode-sideBar-background,var(--vscode-editor-background,transparent))"};color:var(--vscode-foreground,#e5e7eb);font-family:var(--vscode-font-family,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif);font-size:var(--vscode-font-size,13px);line-height:1.5;overflow-x:auto;overflow-y:hidden;}
button,input,select,textarea{font:inherit;color:inherit;}
/* AllDe scrollbar-round-20261217：与 module-0471 OC_SCROLLBAR_CSS 同参数的副本（本文档独立，主界面的统一样式进不来） */
::-webkit-scrollbar{width:10px;height:10px;background:transparent}
::-webkit-scrollbar-button{display:none;width:0;height:0}
::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent;border:0}
::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent;border-radius:999px;background-clip:padding-box;background-image:none;box-shadow:none;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))}
::-webkit-scrollbar-thumb:hover{border-width:1px;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))}
::-webkit-scrollbar-thumb:active{border-width:1px;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))}
</style>`;
  const stPerfCss = isStWidget ? `<style data-oc-st-perf>
html,body{background:transparent !important;}
.cat-collapsible,.oracle-panel{backdrop-filter:none !important;-webkit-backdrop-filter:none !important;}
.cat-content{transition-duration:0.18s !important;}
</style>` : "";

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
  var lastH = 0, raf = 0, shrinkTimer = 0, debounceTimer = 0;
  function computeTargetHeight(){
    var b = document.body;
    if (!b) return 0;
    var cs = getComputedStyle(b);
    var padB = parseFloat(cs.paddingBottom) || 0;
    var maxBottom = 0;
    for (var ci = 0; ci < b.children.length; ci++) {
      var ch = b.children[ci];
      if (!ch || ch.tagName === "SCRIPT" || ch.tagName === "STYLE") continue;
      var rect = ch.getBoundingClientRect();
      if (rect.height > 0 && rect.bottom > maxBottom) maxBottom = rect.bottom;
    }
    var contentH = maxBottom > 0 ? Math.ceil(maxBottom + padB) : Math.ceil(b.offsetHeight);
    // Predict target height of expanding max-height containers on frame 0 so the host webview
    // resizes ONCE instead of spamming 60fps IPC + ChatList relayouts during CSS transitions.
    var extraH = 0;
    try {
      var styled = document.querySelectorAll("[style*='max-height']");
      for (var si = 0; si < styled.length; si++) {
        var el = styled[si];
        var mh = parseFloat(el.style && el.style.maxHeight);
        if (Number.isFinite(mh) && mh > 0) {
          var curH = el.getBoundingClientRect().height;
          var targetElH = Math.min(mh, el.scrollHeight || mh);
          if (targetElH > curH + 4) extraH += Math.ceil(targetElH - curH);
        }
      }
    } catch (_) {}
    return Math.max(44, (contentH || Math.ceil(b.scrollHeight)) + extraH);
  }
  function sendHeight(h){
    if (h > 0 && Math.abs(h - lastH) >= 3) {
      lastH = h;
      post({ type: "oc-widget-resize", height: h });
    }
  }
  function measure(allowShrinkNow){
    raf = 0;
    try {
      var h = computeTargetHeight();
      if (!h) return;
      if (h > lastH) {
        clearTimeout(shrinkTimer);
        shrinkTimer = 0;
        sendHeight(h);
      } else if (h < lastH - 3) {
        if (allowShrinkNow) {
          clearTimeout(shrinkTimer);
          shrinkTimer = 0;
          sendHeight(h);
        } else if (!shrinkTimer) {
          shrinkTimer = setTimeout(function(){ shrinkTimer = 0; measure(true); }, 220);
        }
      }
    } catch (_) {}
  }
  function scheduleNow(){ if (!raf) raf = requestAnimationFrame(function(){ measure(false); }); }
  function schedule(){
    if (debounceTimer) return;
    debounceTimer = setTimeout(function(){ debounceTimer = 0; scheduleNow(); }, 90);
  }
  window.alldeWidget = {
    resize: function(h){
      var n = Math.ceil(Number(h) || 0);
      if (n >= 40) { sendHeight(n); }
      else scheduleNow();
    },
    copy: function(text){
      post({ type: "oc-widget-copy", text: String(text ?? "") });
    },
    send: function(text, autoSubmit){
      post({ type: "oc-widget-st-send", text: String(text ?? ""), autoSubmit: autoSubmit !== false });
    }
  };
  // SillyTavern HTML widget bridge shim (resizeIframe, triggerSlash, #send_textarea/#send_but, window.SillyTavern)
  window.addEventListener("message", function(ev){
    var d = ev && ev.data;
    if (!d || typeof d !== "object") return;
    if (d.type === "resizeIframe" && Number.isFinite(Number(d.height))) {
      window.alldeWidget.resize(Number(d.height));
    }
  });
  var _hasParent = false;
  try { _hasParent = Boolean(window.parent && window.parent !== window); } catch (_) {}
  window.__alldeParentPostMessage = function(msg, targetOrigin){
    try {
      if (msg && typeof msg === "object" && msg.type === "resizeIframe" && Number.isFinite(Number(msg.height))) {
        window.alldeWidget.resize(Number(msg.height));
        return;
      }
      if (_hasParent) window.parent.postMessage(msg, targetOrigin || "*");
    } catch (_) {}
  };
  var _catFallbackSvg = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><circle cx='18' cy='19' r='13' fill='#ffd6e0'/><polygon points='7,14 10,4 16,10' fill='#ffb3c6'/><polygon points='29,14 26,4 20,10' fill='#ffb3c6'/><circle cx='13.5' cy='18.5' r='2' fill='#6d4c5c'/><circle cx='22.5' cy='18.5' r='2' fill='#6d4c5c'/><path d='M16 22.5 Q18 24.5 20 22.5' stroke='#6d4c5c' stroke-width='1.8' fill='none' stroke-linecap='round'/></svg>");
  function _applyImgFallback(t){
    try {
      if (!t || t.tagName !== "IMG") return;
      if (t.src === _catFallbackSvg) return;
      if (/猫|cat/i.test((t.alt || "") + " " + (t.className || ""))) {
        t.src = _catFallbackSvg;
        t.style.opacity = "1";
      } else {
        t.style.display = "none";
      }
    } catch (_) {}
  }
  window.addEventListener("error", function(ev){
    _applyImgFallback(ev && ev.target);
  }, true);
  function _scanBrokenImgs(){
    try {
      var imgs = document.querySelectorAll("img");
      for (var i = 0; i < imgs.length; i++) {
        if (imgs[i].complete && imgs[i].naturalWidth === 0) _applyImgFallback(imgs[i]);
      }
    } catch (_) {}
  }
  var _stVirtualTa = null, _stInputTimer = 0;
  function _getStVirtualTa(){
    if (!_stVirtualTa) {
      _stVirtualTa = document.createElement("textarea");
      _stVirtualTa.id = "send_textarea";
      _stVirtualTa.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:1px;height:1px;opacity:0;pointer-events:none;";
      _stVirtualTa.addEventListener("input", function(){
        clearTimeout(_stInputTimer);
        _stInputTimer = setTimeout(function(){
          var val = String(_stVirtualTa.value || "").trim();
          if (val) post({ type: "oc-widget-st-send", text: val, autoSubmit: false, mode: "replace" });
        }, 35);
      });
    }
    return _stVirtualTa;
  }
  function _submitStVirtualTa(){
    clearTimeout(_stInputTimer);
    var val = String(_getStVirtualTa().value || "").trim();
    if (val) post({ type: "oc-widget-st-send", text: val, autoSubmit: true, mode: "replace" });
  }
  window.__alldeParentDoc = {
    getElementById: function(id){
      if (id === "send_textarea") return _getStVirtualTa();
      if (id === "send_but") return { click: _submitStVirtualTa };
      return document.getElementById(id);
    },
    querySelector: function(sel){
      if (sel === "#send_textarea") return _getStVirtualTa();
      if (sel === "#send_but") return { click: _submitStVirtualTa };
      return null;
    },
    querySelectorAll: function(){ return []; }
  };
  if (typeof window.triggerSlash !== "function") {
    window.triggerSlash = function(cmd){
      var s = String(cmd ?? "").trim();
      var m = s.match(/^\\/(?:send|sendas|sys|echo)\\s+([\\s\\S]+)$/i);
      var payload = m ? m[1].trim() : s;
      if (payload) post({ type: "oc-widget-st-send", text: payload, autoSubmit: true });
      return Promise.resolve(payload);
    };
  }
  if (!window.SillyTavern) {
    var _stCtx = {
      chat: [],
      chatMetadata: {},
      name1: "User",
      name2: "Assistant",
      extensionSettings: {},
      saveMetadata: function(){ return Promise.resolve(); },
      saveMetadataDebounced: function(){},
      generate: function(){ _submitStVirtualTa(); return Promise.resolve(); },
      executeSlashCommandsWithOptions: function(cmd){ return window.triggerSlash(cmd); }
    };
    window.SillyTavern = { getContext: function(){ return _stCtx; } };
  }
  document.addEventListener("click", function(ev){
    var btn = ev.target && ev.target.closest ? ev.target.closest("[data-st-send],[data-send-text]") : null;
    if (!btn) return;
    var txt = btn.getAttribute("data-st-send") || btn.getAttribute("data-send-text") || btn.textContent || "";
    if (txt.trim()) post({ type: "oc-widget-st-send", text: txt.trim(), autoSubmit: true });
  });
  if (typeof ResizeObserver === "function") {
    var ro = new ResizeObserver(schedule);
    window.addEventListener("DOMContentLoaded", function(){
      if (document.body) ro.observe(document.body);
      _scanBrokenImgs();
      scheduleNow();
    });
  }
  if (typeof MutationObserver === "function") {
    window.addEventListener("DOMContentLoaded", function(){
      if (document.body) {
        new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "class", "hidden"] });
      }
    });
  }
  window.addEventListener("transitionend", function(){ measure(true); }, true);
  document.addEventListener("click", function(){
    setTimeout(scheduleNow, 0);
    setTimeout(function(){ measure(true); }, 240);
  }, false);
  window.addEventListener("load", function(){ _scanBrokenImgs(); scheduleNow(); setTimeout(function(){ measure(true); }, 250); });
  setTimeout(scheduleNow, 60);
})();
</script>`;

  const injectHead = `${baseCss}${bridgeScript}`;

  if (/<head\b[^>]*>/i.test(code)) {
    let out = code.replace(/<head\b[^>]*>/i, (m) => `${m}\n${injectHead}\n`);
    if (stPerfCss && /<\/head>/i.test(out)) out = out.replace(/<\/head>/i, (m) => `${stPerfCss}\n${m}`);
    return out;
  }
  if (/<html\b[^>]*>/i.test(code)) {
    return code.replace(/<html\b[^>]*>/i, (m) => `${m}\n<head><meta charset="utf-8">${injectHead}${stPerfCss}</head>\n`);
  }
  if (/<!doctype\b[^>]*>/i.test(code)) {
    return code.replace(/<!doctype\b[^>]*>/i, (m) => `${m}\n<html><head><meta charset="utf-8">${injectHead}${stPerfCss}</head><body>`) + "\n</body></html>";
  }
  return `<!doctype html><html><head><meta charset="utf-8">${injectHead}${stPerfCss}</head><body>\n${code}\n</body></html>`;
}

export function ocEnsureReplyEnhanceStyles(doc) {
  if (!doc || !doc.head || doc.getElementById(OC_REPLY_ENHANCE_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = OC_REPLY_ENHANCE_STYLE_ID;
  style.textContent = `
/* A run of user bubbles keeps the first checkpoint and the final timestamp.
   Intermediate controls share the bubble row, including when focused/hovered. */
.interactive-session:not(.chat-widget > .interactive-session) .interactive-item-container.interactive-request[data-oc-request-group]:not(.editing):not(.editing-input) {
  &:not([data-oc-request-group="last"]) {
    padding-bottom: 0;
    & > .value > :is(.rendered-markdown, .chat-request-attachment-cards):last-child { margin-bottom: 0; }
    & > .chat-request-timestamp-container { display: none; }
  }
  &:not([data-oc-request-group="first"]) {
    padding-top: 6px;
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    align-items: start;
    & > .checkpoint-container {
      grid-area: 1 / 1;
      width: auto;
      margin: 6px 4px 0 0;
      gap: 0;
    }
    & > .checkpoint-container > :is(.checkpoint-line-left, .checkpoint-line-right) { display: none; }
    /* Keep the native label for accessibility and the full confirmation UI,
       but don't reserve a long, invisible text button beside every bubble. */
    & > .checkpoint-container .chat-restore-checkpoint-item:not(.confirming) > .action-label:first-child {
      font-size: 0;
      padding: 0;
      justify-content: center;
      &::before {
        content: var(--vscode-icon-discard-content, "\\eae2");
        font: 14px/1 var(--vscode-icon-discard-font-family, codicon);
      }
    }
    & > .request-hover { grid-area: 1 / 2; position: static; margin: 4px 4px 0 0; }
    & > .value { grid-area: 1 / 3; min-width: 0; }
    & > .chat-request-timestamp-container, & > .checkpoint-restore-container { grid-column: 1 / -1; }
  }
}
.interactive-item-container.interactive-request.editing > .chat-request-timestamp-container {
  display: none !important;
}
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

/* === Document card (.oc-doc-card): long markdown / text code blocks, click opens the preview layer === */
.oc-doc-card{position:relative;margin:8px 0;max-width:620px;border:1px solid var(--vscode-widget-border,rgba(128,128,128,.24));border-radius:8px;background:color-mix(in srgb,var(--vscode-foreground) 3%,transparent);cursor:pointer;overflow:hidden;user-select:none;outline:none;transition:border-color .12s ease,background-color .12s ease}
.oc-doc-card:hover{border-color:color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 60%,transparent);background:color-mix(in srgb,var(--vscode-foreground) 5%,transparent)}
.oc-doc-card:focus-visible{border-color:var(--vscode-focusBorder,#0078d4)}
.oc-doc-card-head{display:flex;align-items:center;gap:10px;padding:9px 8px 9px 11px}
.oc-doc-card-icon{flex:none;width:28px;height:28px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;color:var(--vscode-focusBorder,#4daafc);background:color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 13%,transparent)}
.oc-doc-card-icon .codicon{font-size:15px}
.oc-doc-card-titles{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px}
.oc-doc-card-title{font-size:13px;font-weight:600;line-height:18px;color:var(--vscode-foreground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oc-doc-card-meta{font-size:11.5px;line-height:16px;color:var(--vscode-descriptionForeground);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.oc-doc-card-actions{flex:none;display:flex;gap:2px;opacity:0;transition:opacity .12s ease}
.oc-doc-card:hover .oc-doc-card-actions,.oc-doc-card:focus-within .oc-doc-card-actions{opacity:1}
.oc-doc-card-btn{width:24px;height:24px;padding:0;border:0;border-radius:5px;background:transparent;color:var(--vscode-icon-foreground,var(--vscode-foreground));display:inline-flex;align-items:center;justify-content:center;cursor:pointer}
.oc-doc-card-btn:hover{background:var(--vscode-toolbar-hoverBackground,rgba(90,93,94,.31))}
.oc-doc-card-excerpt{margin:-2px 12px 10px 49px;max-height:54px;overflow:hidden;font-size:12px;line-height:18px;color:var(--vscode-descriptionForeground);white-space:pre-wrap;word-break:break-word;-webkit-mask-image:linear-gradient(to bottom,#000 40%,transparent);mask-image:linear-gradient(to bottom,#000 40%,transparent)}
.monaco-reduce-motion .oc-doc-card,.monaco-reduce-motion .oc-doc-card-actions{transition:none}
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
    if (this._notifyRaf) return;
    const rafFn = this.win?.requestAnimationFrame;
    if (typeof rafFn === "function") {
      this._notifyRaf = rafFn(() => {
        this._notifyRaf = 0;
        if (!this._disposed) {
          try { this.onDidChangeHeight?.(); } catch {}
        }
      });
    } else {
      try { this.onDidChangeHeight?.(); } catch {}
    }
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
          } else if (m.type === "oc-widget-st-send" && typeof m.text === "string" && m.text.trim()) {
            const sendText = m.text.trim();
            try {
              // Dispatch to active AllDe chat input (Monaco / textarea) or fall back to clipboard
              const doc = this.doc;
              const ta = doc?.querySelector?.(".interactive-input-part textarea.inputarea, .chat-input-container textarea");
              if (ta && typeof doc.execCommand === "function") {
                ta.focus();
                if (m.mode === "replace" || m.autoSubmit) {
                  try { doc.execCommand("selectAll", false); } catch {}
                }
                doc.execCommand("insertText", false, sendText);
                if (m.autoSubmit !== false) {
                  setTimeout(() => {
                    try {
                      const sendBtn = doc.querySelector(".interactive-input-part .monaco-action-bar .action-label.codicon-send, .interactive-input-part .chat-execute-button");
                      if (sendBtn && typeof sendBtn.click === "function") {
                        sendBtn.click();
                      } else {
                        ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true, cancelable: true }));
                      }
                    } catch {}
                  }, 40);
                }
              } else {
                void this.win?.navigator?.clipboard?.writeText?.(sendText);
              }
            } catch {
              try { void this.win?.navigator?.clipboard?.writeText?.(sendText); } catch {}
            }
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
    } else {
      // Shared lightweight attach waiter instead of per-widget documentElement MutationObserver.
      this._attachObs = ocWatchWidgetAttach(this._stage, doMount);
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

const OC_PENDING_WIDGET_ATTACHES = new Set();
let ocPendingWidgetAttachTimer = 0;
function ocWatchWidgetAttach(stage, onConnected) {
  const entry = { stage, onConnected };
  OC_PENDING_WIDGET_ATTACHES.add(entry);
  if (!ocPendingWidgetAttachTimer) {
    ocPendingWidgetAttachTimer = setInterval(() => {
      for (const item of [...OC_PENDING_WIDGET_ATTACHES]) {
        if (item.stage?.isConnected) {
          OC_PENDING_WIDGET_ATTACHES.delete(item);
          try { item.onConnected(); } catch {}
        }
      }
      if (!OC_PENDING_WIDGET_ATTACHES.size) {
        clearInterval(ocPendingWidgetAttachTimer);
        ocPendingWidgetAttachTimer = 0;
      }
    }, 220);
  }
  return {
    disconnect() {
      OC_PENDING_WIDGET_ATTACHES.delete(entry);
      if (!OC_PENDING_WIDGET_ATTACHES.size && ocPendingWidgetAttachTimer) {
        clearInterval(ocPendingWidgetAttachTimer);
        ocPendingWidgetAttachTimer = 0;
      }
    }
  };
}

// AllDe doc-card: a long markdown / text code block in a reply renders as a compact document card (icon, title,
// line count, faded excerpt) instead of a tall code editor. Clicking opens the shared preview layer through
// opts.onOpen(docs, index) with every document card of the same reply as a left/right playlist; the copy
// button copies the full text. The card only builds DOM with textContent (no HTML from the reply).
const OC_DOC_LANGS = new Set(["markdown", "md", "mdx", "text", "txt", "plaintext", "plain", "prompt", "doc", "document", "allde-doc"]);
const OC_DOC_FORCED_LANGS = new Set(["doc", "document", "allde-doc"]);
const OC_DOC_MD_LANGS = new Set(["markdown", "md", "mdx"]);
const OC_DOC_MIN_LINES = 8;
const OC_DOC_MIN_CHARS = 400;
// Documents per reply (key: response element id), kept after their card scrolls out so the playlist stays complete.
const OC_DOC_REGISTRY = new Map();
const OC_DOC_REGISTRY_MAX = 40;

function ocDocLang(languageId, raw) {
  let lang = String(languageId ?? "").trim().split(/\s+/, 1)[0].toLowerCase();
  if (!lang && typeof raw === "string") {
    const fm = (raw.split(/\r?\n/, 1)[0] || "").match(/^\s*(?:`{3,}|~{3,})\s*([a-z0-9_-]+)/i);
    if (fm) lang = fm[1].toLowerCase();
  }
  return lang;
}

export function ocIsDocCardCandidate(languageId, text, raw) {
  const lang = ocDocLang(languageId, raw);
  if (!OC_DOC_LANGS.has(lang)) return false;
  if (OC_DOC_FORCED_LANGS.has(lang)) return true;
  const s = String(text ?? "");
  if (s.length >= OC_DOC_MIN_CHARS) return true;
  let lines = 1;
  for (let i = 0; i < s.length && lines < OC_DOC_MIN_LINES; i++) if (s.charCodeAt(i) === 10) lines++;
  return lines >= OC_DOC_MIN_LINES;
}

function ocDocClip(s, n) {
  const t = String(s ?? "");
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

function ocDocInline(s) {
  return String(s ?? "")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function ocDocMetaTitle(raw) {
  if (typeof raw !== "string") return "";
  const first = raw.split(/\r?\n/, 1)[0] || "";
  const m = first.match(/\btitle\s*=\s*(?:"([^"]{1,120})"|'([^']{1,120})'|([^\s"'`~]{1,80}))/i);
  return m ? (m[1] || m[2] || m[3] || "").trim() : "";
}

function ocDocExcerpt(text, isMd) {
  const out = [];
  let inFence = false;
  for (const line of String(text ?? "").split(/\r?\n/)) {
    if (out.length >= 6) break;
    let l = line;
    if (isMd) {
      if (/^\s*(?:`{3,}|~{3,})/.test(l)) { inFence = !inFence; continue; }
      if (!inFence) {
        if (/^\s*(?:[-*_]\s*){3,}$/.test(l) || /^\s*\|?\s*:?-{3,}/.test(l)) continue;
        l = ocDocInline(l.replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/, "").replace(/^\s*\||\|\s*$/g, "").replace(/\s*\|\s*/g, " · "));
      }
    }
    l = l.trim();
    if (l) out.push(ocDocClip(l, 240));
  }
  return out.join("\n");
}

function ocDocTitleFromElement(el) {
  const tag = String(el?.tagName || "").toUpperCase();
  const clean = (s) => ocDocClip(String(s ?? "").replace(/\s+/g, " ").trim().replace(/[:：]\s*$/, ""), 120);
  if (/^H[1-6]$/.test(tag)) return clean(el.textContent);
  if (tag === "P") {
    const first = el.firstElementChild;
    if (!first || !/^(?:STRONG|B)$/i.test(first.tagName)) return "";
    const strong = String(first.textContent || "").replace(/\s+/g, " ").trim();
    const text = String(el.textContent || "").replace(/\s+/g, " ").trim();
    if (strong.length < 2 || !text.startsWith(strong)) return "";
    return clean(text.length <= 90 ? text : strong);
  }
  return "";
}

export class OcDocCardPart {
  static makeReuseKey(ownerId, index) {
    return `oc-doc:${ownerId}:${index}`;
  }
  constructor(opts) {
    this.reuseKey = String(opts.reuseKey || "");
    this._ownerId = String(opts.ownerId || "");
    this._index = Number(opts.index) || 0;
    this._onOpen = typeof opts.onOpen === "function" ? opts.onOpen : null;
    this._onCopy = typeof opts.onCopy === "function" ? opts.onCopy : null;
    this._contextTitle = "";
    this._copyTimer = 0;
    this._renderTimer = 0;
    this._lastRenderAt = 0;
    this._disposed = false;
    const doc = opts.doc || globalThis.document;
    const mk = (tag, cls) => { const e = doc.createElement(tag); if (cls) e.className = cls; return e; };
    const el = this.element = mk("div", "oc-doc-card");
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    const head = mk("div", "oc-doc-card-head");
    const icon = mk("span", "oc-doc-card-icon");
    this._iconGlyph = mk("span", "codicon codicon-file-text");
    icon.append(this._iconGlyph);
    const titles = mk("div", "oc-doc-card-titles");
    this._titleEl = mk("div", "oc-doc-card-title");
    this._metaEl = mk("div", "oc-doc-card-meta");
    titles.append(this._titleEl, this._metaEl);
    const actions = mk("div", "oc-doc-card-actions");
    this._copyBtn = mk("button", "oc-doc-card-btn oc-doc-card-copy codicon codicon-copy");
    this._copyBtn.type = "button";
    this._copyBtn.title = "复制全文";
    const openBtn = mk("button", "oc-doc-card-btn codicon codicon-open-preview");
    openBtn.type = "button";
    openBtn.title = "预览（可左右切换本条回复的文档）";
    actions.append(this._copyBtn, openBtn);
    head.append(icon, titles, actions);
    this._excerptEl = mk("div", "oc-doc-card-excerpt");
    el.append(head, this._excerptEl);
    this._onClick = (e) => {
      if (typeof e.button === "number" && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.target?.closest?.(".oc-doc-card-copy")) this.copy();
      else this.open();
    };
    this._onKey = (e) => {
      if (e.target !== el || (e.key !== "Enter" && e.key !== " ")) return;
      e.preventDefault();
      e.stopPropagation();
      this.open();
    };
    el.addEventListener("click", this._onClick);
    el.addEventListener("keydown", this._onKey);
    this.update(opts.code, opts.raw, opts.isComplete, opts.lang);
  }
  update(code, raw, isComplete, lang) {
    if (this._disposed) return;
    if (lang !== undefined || this._lang === undefined) this._lang = ocDocLang(lang, raw);
    this._isMd = OC_DOC_MD_LANGS.has(this._lang);
    this._code = String(code ?? "");
    this._metaTitle = ocDocMetaTitle(raw);
    this._complete = isComplete !== false;
    if (this._complete) {
      if (this._renderTimer) { clearTimeout(this._renderTimer); this._renderTimer = 0; }
      this._render();
      return;
    }
    const now = Date.now();
    const elapsed = now - (this._lastRenderAt || 0);
    if (elapsed >= 180) {
      if (this._renderTimer) { clearTimeout(this._renderTimer); this._renderTimer = 0; }
      this._render();
    } else if (!this._renderTimer) {
      this._renderTimer = setTimeout(() => {
        this._renderTimer = 0;
        if (!this._disposed) this._render();
      }, 180 - elapsed);
    }
  }
  // The heading (or bold lead-in paragraph) right above the block names it, e.g. "### 1a. 精简版".
  resolveContextTitle(root) {
    if (this._disposed || !root) return;
    let found = "";
    try {
      let node = this.element, budget = 4;
      outer: while (node && node !== root && budget > 0) {
        for (let prev = node.previousElementSibling; prev && budget > 0; prev = prev.previousElementSibling) {
          budget--;
          const t = ocDocTitleFromElement(prev);
          if (t) { found = t; break outer; }
          if (prev.matches?.(".oc-doc-card, pre, table, .interactive-result-code-block") || prev.querySelector?.(".oc-doc-card, pre, .interactive-result-code-block")) break outer;
        }
        node = node.parentElement;
      }
    } catch {}
    if (found !== this._contextTitle) {
      this._contextTitle = found;
      this._render();
    }
  }
  _render() {
    this._lastRenderAt = Date.now();
    const lines = this._code.split(/\r?\n/);
    while (lines.length > 1 && !lines[lines.length - 1].trim()) lines.pop();
    let title = this._metaTitle;
    let skip = -1;
    if (!title) {
      const fi = lines.findIndex((l) => l.trim());
      const first = fi >= 0 ? lines[fi].trim() : "";
      const heading = this._isMd ? first.match(/^#{1,6}\s+(.+?)\s*#*$/) : null;
      if (heading) { title = ocDocInline(heading[1]); skip = fi; }
      else if (this._contextTitle) title = this._contextTitle;
      else if (first) {
        title = ocDocInline(this._isMd ? first.replace(/^\s{0,3}(?:>\s?|[-*+]\s+|\d+[.)]\s+)/, "") : first);
        if (first.length <= 80) skip = fi;
      }
    }
    title = ocDocClip(title || "文档", 120);
    const kind = this._isMd ? "Markdown" : "文本";
    this._title = title;
    this._titleEl.textContent = title;
    this._titleEl.title = title;
    this._iconGlyph.className = "codicon " + (this._isMd ? "codicon-markdown" : "codicon-file-text");
    this._metaEl.textContent = `${this._complete ? "" : "生成中 · "}${kind} · ${lines.length} 行`;
    const body = skip >= 0 ? lines.slice(0, skip).concat(lines.slice(skip + 1)) : lines;
    const excerpt = ocDocExcerpt(body.join("\n"), this._isMd);
    this._excerptEl.textContent = excerpt;
    this._excerptEl.style.display = excerpt ? "" : "none";
    this.element.setAttribute("aria-label", `${title}（${kind}文档，${lines.length} 行，按 Enter 预览）`);
    this._remember();
  }
  _remember() {
    if (!this._ownerId) return;
    let docs = OC_DOC_REGISTRY.get(this._ownerId);
    if (!docs) {
      docs = new Map();
      OC_DOC_REGISTRY.set(this._ownerId, docs);
      while (OC_DOC_REGISTRY.size > OC_DOC_REGISTRY_MAX) OC_DOC_REGISTRY.delete(OC_DOC_REGISTRY.keys().next().value);
    }
    docs.set(this._index, { title: this._title, text: this._code, lang: this._lang });
  }
  open() {
    if (this._disposed || !this._onOpen) return false;
    const docs = OC_DOC_REGISTRY.get(this._ownerId);
    const keys = docs ? [...docs.keys()].sort((a, b) => a - b) : [];
    const list = keys.map((k) => docs.get(k));
    let idx = keys.indexOf(this._index);
    if (idx < 0) {
      list.push({ title: this._title, text: this._code, lang: this._lang });
      idx = list.length - 1;
    }
    try { return this._onOpen(list, idx) !== false; } catch { return false; }
  }
  copy() {
    let ok = false;
    try { ok = this._onCopy ? this._onCopy(this._code) !== false : false; } catch {}
    if (!ok) { try { void globalThis.navigator?.clipboard?.writeText?.(this._code); } catch {} }
    const btn = this._copyBtn;
    btn.classList.replace("codicon-copy", "codicon-check");
    clearTimeout(this._copyTimer);
    this._copyTimer = setTimeout(() => btn.classList.replace("codicon-check", "codicon-copy"), 1200);
  }
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    clearTimeout(this._copyTimer);
    if (this._renderTimer) { clearTimeout(this._renderTimer); this._renderTimer = 0; }
    this.element.removeEventListener("click", this._onClick);
    this.element.removeEventListener("keydown", this._onKey);
  }
}

export const OC_REPLY_FORMAT_GUIDE = [
  "<reply_formatting_capabilities>",
  "AllDe supports optional rich reply elements (use strictly on demand when they improve clarity or interactivity; plain prose is preferred for simple replies):",
  "1. Structured callout blocks (Antigravity / GFM style): start a blockquote with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`, `[!SUCCESS]`, `[!SUMMARY]`, or `[!NEXT]`. You can also customize the title and optional hex accent color, e.g. `> [!IMPORTANT 关键结论]`, `> [!TIP|优化建议]`, or `> [!自定义标题|#06b6d4]`.",
  "2. Seamless embedded interactive modules: when a visual demo, multi-option switcher (e.g. clicking scheme buttons to preview different CSS/Canvas/SVG effects directly below), calculator, or interactive UI helps the user inside the reply, output a self-contained HTML/CSS/JS fenced code block tagged `allde-widget` (optionally with metadata such as ```allde-widget title=\"特效预览\" height=320```; omit `title` for a frameless seamless embed). Use standard `html` fences when you only want to display source code.",
  "Inside `allde-widget`, keep assets self-contained (inline CSS/JS/SVG/Canvas), adapt to dark/light themes using `var(--vscode-foreground)` and transparent or subtle card backgrounds, and avoid external network dependencies.",
  "3. Real terminal progress (automatic, bound to the command): when running downloads, builds, packaging, installs, git fetches, archives, or media jobs via `run_command`, AllDe parses real live progress (percentage, size, transfer speed, ETA, elapsed time, build steps) from that command's own output and binds a progress bar to its command_id, so it keeps updating in real time until the command really ends, even after run_command returns, times out into the background, or the reply finishes. Do not poll get_command_output just to refresh the bar. To wait for a background server/watcher to become ready, pass wait_for (a regex of its ready line) to run_command, get_command_output or wait instead of polling. Idempotent network commands (installs, git fetch/pull/clone, plain downloads) are re-run automatically after a transient network error; the result states network_retries, so do not re-run them yourself unless it says the retries were used up. By default (progress_display=temporary) the bar shows inline at that run_command step and fades about 2 seconds after the command ends; pass progress_display=pinned only when the result is worth keeping visible (it then sits at the bottom of the reply and stays). Do NOT manually push `report_progress` / `progress_bar` for terminal commands, routine reading/edits, or ordinary status narration; ONLY use `report_progress` when reporting real ongoing progress such as downloading/uploading files, loading resources/models, or non-terminal batch processing with real verifiable counts (its display defaults to temporary, shown inline at that step and fading after completion; display=pinned keeps it at the bottom of the reply).",
  "</reply_formatting_capabilities>"
].join("\n");

export { OC_CALLOUT_PRESETS, OC_WIDGET_LANGS, ocEscapeHtml, ocSanitizeHexColor };


// AllDe：循环动画相位同步（转圈、进度环、运行中圆环等）。
// 聊天流式输出、任务面板刷新时，很多行会被整块重建；新元素上的 CSS 循环动画都从第 0 帧开始，
// 看起来就是“卡住、往回弹”。这里不再按类名和固定周期去猜，而是每帧最多一次读取文档里正在跑的
// 动画（含 ::before/::after 伪元素），把还没对齐过的无限循环动画的 startTime 统一设为 0，
// 即按同一条文档时间线取相位：同一种动画无论何时被重建，都接着原来的角度继续转。
// 有延迟（如先播一次入场再循环）、已暂停、非无限循环的动画不动。
// allde-visibility-cache-20261217：el.getAnimations() 要先把这棵子树的样式算出来，新插入的整行会被提前做一次完整样式计算。
//   先用样式表预判：收集所有声明了无限循环（animation 里含 infinite / var() 等无法静态判定的值）的规则选择器
//   （去掉 ::before 等伪元素，按宿主元素算），再加上内联 style 含 animation 的元素；子树里一个都匹配不上时，
//   这棵子树不可能有无限循环 CSS 动画，直接跳过（选择器匹配不触发样式计算）。样式表变了（增删表 / 规则数变化）自动重建；
//   遇到解析不了的规则（嵌套规则、非法选择器等）就不做预判，按原来的方式扫描，对齐行为不变。
var ocSpinSheetCache = /* @__PURE__ */ new WeakMap();
var ocSpinSelState = /* @__PURE__ */ new WeakMap();
var ocSpinINF_RE = /animation[\w-]*\s*:[^;]*(?:infinite|var\(|inherit|unset|revert|initial)/i;
var ocSpinPSEUDO_EL_RE = /::?(?:before|after|marker|placeholder|selection|backdrop|first-line|first-letter|file-selector-button|-webkit-[\w-]+|-moz-[\w-]+)(?:\([^)]*\))?/gi;
function ocSpinCollectRules(rules, out, parent) {
  for (const r of rules) {
    if (r.type === 1 /* STYLE_RULE */) {
      // 嵌套规则（& .x）：把 & 换成 :is(父选择器)，没写 & 的按后代处理，得到可单独匹配的完整选择器。
      let sel = String(r.selectorText || "").replace(ocSpinPSEUDO_EL_RE, "");
      if (parent) sel = sel.includes("&") ? sel.split("&").join(":is(" + parent + ")") : ":is(" + parent + ") :is(" + (sel || "*") + ")";
      if (r.cssRules && r.cssRules.length && !ocSpinCollectRules(r.cssRules, out, sel || "*")) return false;
      if (ocSpinINF_RE.test(r.style?.cssText || "")) out.push(sel || "*");
    } else if (r.cssRules) {
      if (!ocSpinCollectRules(r.cssRules, out, parent)) return false;
    }
  }
  return true;
}
function ocSpinSheetSels(sheet) {
  let rules;
  try { rules = sheet.cssRules; } catch { return null; }
  if (!rules) return null;
  const c = ocSpinSheetCache.get(sheet);
  if (c && c.len === rules.length) return c.sels;
  const sels = [];
  const ok = ocSpinCollectRules(rules, sels);
  const v = ok ? sels : null;
  ocSpinSheetCache.set(sheet, { len: rules.length, sels: v });
  return v;
}
// 返回可用于 matches / querySelector 的选择器；返回 null 表示无法预判（按原方式扫描），"" 表示没有任何无限循环动画规则。
function ocSpinInfiniteSelector(doc) {
  try {
    const sheets = [...doc.styleSheets, ...(doc.adoptedStyleSheets || [])];
    let st = ocSpinSelState.get(doc);
    let same = !!st && st.sheets.length === sheets.length;
    if (same) for (let i = 0; i < sheets.length; i++) {
      const sh = sheets[i];
      let len = -1; try { len = sh.cssRules.length; } catch { }
      if (sh !== st.sheets[i] || len !== st.lens[i]) { same = false; break; }
    }
    if (same) return st.sel;
    const lens = [];
    const all = ['[style*="animation" i]'];
    let sel = "";
    let ok = true;
    for (const sh of sheets) {
      let len = -1; try { len = sh.cssRules.length; } catch { }
      lens.push(len);
      if (sh.disabled) continue;
      const s = ocSpinSheetSels(sh);
      if (s === null) { if (len >= 0) ok = false; continue; } // 跨域表读不到规则：不影响（工作台不用跨域表）；解析失败才放弃
      for (const x of s) all.push(x);
    }
    if (ok) {
      const good = [];
      for (const x of all) { try { doc.querySelector(x); good.push(x); } catch { ok = false; break; } }
      sel = ok ? good.join(",") : null;
    } else sel = null;
    ocSpinSelState.set(doc, { sheets, lens, sel });
    return sel;
  } catch { return null; }
}
function ocSpinTopRoots(roots) {
  // 先去掉被同批其它根包含的节点（沿父链查集合，O(n·深度)），再做选择器预判，避免对同一棵子树反复匹配。
  const set = /* @__PURE__ */ new Set();
  for (const el of roots) if (el && el.isConnected) set.add(el);
  const top = [];
  for (const el of set) {
    let covered = false;
    for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) { covered = true; break; }
    if (!covered) top.push(el);
  }
  return top;
}
function ocSpinMayHaveInfinite(el, sel) {
  if (sel === null || sel === void 0) return true;
  if (!sel) return false;
  try { return el.matches(sel) || !!el.querySelector(sel); } catch { return true; }
}
function ocInstallSpinPhaseSync() {
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") return;
  if (globalThis.__ocSpinPhaseSyncInstalled) return;
  globalThis.__ocSpinPhaseSyncInstalled = true;
  const synced = new WeakSet();
  let queued = false;
  let full = true;
  let roots = new Set();
  const syncAnim = (a) => {
    if (!a || synced.has(a)) return;
    synced.add(a);
    try {
      if (typeof CSSAnimation !== "undefined" && !(a instanceof CSSAnimation)) return;
      if (a.playState !== "running" || a.startTime === null) return;
      const t = a.effect?.getTiming?.();
      if (!t || t.iterations !== Infinity || (t.delay || 0) !== 0) return;
      if (a.startTime !== 0) a.startTime = 0;
    } catch {}
  };
  const align = () => {
    queued = false;
    const batch = roots;
    roots = new Set();
    if (full) {
      full = false;
      try { for (const a of document.getAnimations()) syncAnim(a); } catch {}
      return;
    }
    for (const el of batch) {
      if (!el || !el.isConnected) continue;
      try { for (const a of el.getAnimations({ subtree: false })) syncAnim(a); } catch {}
    }
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    (typeof requestAnimationFrame === "function" ? requestAnimationFrame : setTimeout)(align);
  };
  const start = () => {
    schedule();
    // 仅在真正启动 CSS 动画时捕获同步相位，不再用全文档 MutationObserver 监听每一次 hover / 滚动 / 流式文本变更。
    try {
      document.addEventListener("animationstart", (e) => {
        const target = e?.target;
        if (target && target.nodeType === 1) {
          roots.add(target);
          schedule();
        }
      }, true);
    } catch {}
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
}
try { ocInstallSpinPhaseSync(); } catch {}
try {
  if (typeof document !== "undefined" && document) {
    const bootFluentTips = () => { try { ensureAllDeBridgeStyles(document); } catch {} };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bootFluentTips, { once: true });
    else bootFluentTips();
  }
} catch {}

// allde-workbench-bridge.mjs — 工作台渲染端桥接（027-workbench.desktop.main.js 共享模块）
// 1) 全局 Fluent Acrylic 悬浮提示（接管原生 [title] 与 SVG <title>）
// 2) 原生 Chat 会话跨 AI 互通桥接（allde.chat.aiBus：list / read / create / send / markPeer）
// 3) 原生 Chat 与蓝图节点对话中「来自其他 AI 的消息」与人类用户消息的视觉区分徽章渲染（renderAllDeAiPeerRequestBadge）
// 注意：运行在渲染进程（browser / neutral），禁止引入 node:* 模块，样式严格遵循 docs/ui-design-system.md。

const MODAL_STYLE_ID = "allde-control-and-aibus-style";
const AI_PEER_STORAGE_KEY = "allde.aiPeerMessages.v1";
const AI_PEER_VAR_PREFIX = "allde-ai-peer:";
const AI_EXCHANGE_JUMP_ORIGIN = "https://allde-ai-bus.local/jump";
const AI_EXCHANGE_END_HREF = "https://allde-ai-bus.local/end";

const BRIDGE_CSS = `
/* ===== 跨会话 AI 对话：原生引用条 + 正常对话框卡片（收发双向统一 & 点击跳转） ===== */
.monaco-workbench div.oc-ai-quote-card,
.monaco-workbench div.oc-ai-exchange-quote {
  --quote-inset: min(8%, 2.4em);
  position: relative;
  overflow: visible;
  box-sizing: border-box;
  width: fit-content;
  min-width: 0;
  max-width: min(90%, 72ch);
  border-radius: 8px;
  background: var(--vscode-chat-requestBubbleBackground, rgba(128, 128, 128, 0.14));
  color: color-mix(in srgb, var(--vscode-foreground, #cccccc) 86%, transparent);
  transition: background 90ms ease-out, color 90ms ease-out;
}
.monaco-workbench div.oc-ai-quote-card:hover,
.monaco-workbench div.oc-ai-exchange-quote:hover {
  background: color-mix(in srgb, var(--vscode-chat-requestBubbleBackground, rgba(128, 128, 128, 0.14)) 84%, var(--vscode-foreground, #ffffff) 9%);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--vscode-textLink-foreground, #52B2DC) 26%, transparent);
  color: var(--vscode-foreground, #e6e6e6);
}
.monaco-workbench div.oc-ai-quote-card {
  margin: 0 var(--quote-inset) 6px auto;
}
.monaco-workbench div.oc-ai-quote-card::before,
.monaco-workbench div.oc-ai-exchange-quote::before {
  content: "";
  position: absolute;
  bottom: 2px;
  width: 0.68em;
  height: 0.68em;
  box-sizing: border-box;
  border-top: 2px solid currentColor;
  opacity: 0.55;
  pointer-events: none;
}
.monaco-workbench div.oc-ai-quote-card::before {
  inset-inline-end: -1.15em;
  border-inline-end: 2px solid currentColor;
  border-start-end-radius: 6px;
}
.monaco-workbench div.oc-ai-exchange-quote::before {
  inset-inline-start: -1.15em;
  border-inline-start: 2px solid currentColor;
  border-start-start-radius: 6px;
}
.oc-ai-quote-btn,
.oc-ax-quote-btn,
.oc-ax-speaker {
  appearance: none;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
  box-sizing: border-box;
}
.oc-ai-quote-btn:focus-visible,
.oc-ax-quote-btn:focus-visible,
.oc-ax-speaker:focus-visible {
  outline: 1px solid var(--vscode-focusBorder, #3794ff);
  outline-offset: 2px;
  border-radius: 6px;
}
.oc-ai-quote-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 12px;
  line-height: 18px;
}
.oc-aiq-tag {
  flex: none;
  display: inline-flex;
  align-items: center;
  padding: 0 6px;
  height: 17px;
  border-radius: 6px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--vscode-textLink-foreground, #3794ff);
  background: color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 14%, transparent);
}
.oc-aiq-who {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  color: var(--vscode-foreground, #e0e0e0);
}
.oc-aiq-new {
  flex: none;
  padding: 0 5px;
  height: 16px;
  line-height: 16px;
  border-radius: 6px;
  font-size: 10.5px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
}
.oc-aiq-arr {
  flex: none;
  font-size: 12px !important;
  opacity: 0.62;
  transition: opacity 90ms ease-out, color 90ms ease-out, transform 90ms ease-out;
}
.oc-ai-quote-card:hover .oc-aiq-arr,
.oc-ai-exchange-quote:hover .oc-aiq-arr,
.oc-ax-speaker:hover .oc-aiq-arr {
  opacity: 1;
  color: var(--vscode-textLink-foreground, #3794ff);
  transform: translate(1px, -1px);
}

/* 发送方：引用块 + 正常回复对话框 */
.oc-ai-exchange-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  margin: 10px 0 12px;
  max-width: 100%;
}
.monaco-workbench div.oc-ai-exchange-quote {
  margin: 0 0 6px var(--quote-inset);
}
.monaco-workbench .oc-ai-exchange-card.is-sending div.oc-ai-exchange-quote,
.monaco-workbench .oc-ai-exchange-card.is-settled div.oc-ai-exchange-quote {
  margin: 0;
  max-width: min(94%, 74ch);
}
.monaco-workbench .oc-ai-exchange-card.is-sending div.oc-ai-exchange-quote::before,
.monaco-workbench .oc-ai-exchange-card.is-settled div.oc-ai-exchange-quote::before {
  display: none;
}
.oc-ax-waiting {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
  font-size: 11.5px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.oc-ax-waiting .codicon {
  font-size: 12px !important;
}
.oc-ai-exchange-card.is-settled .oc-ax-waiting {
  display: none !important;
}
.oc-ax-quote-btn {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 7px 11px;
  border-radius: 8px;
}
.oc-ax-quote-top {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  font-size: 11.5px;
  line-height: 17px;
}
.oc-ax-jump-hint {
  margin-left: auto;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 11px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  transition: color 90ms ease-out;
}
.oc-ai-exchange-quote:hover .oc-ax-jump-hint {
  color: var(--vscode-textLink-foreground, #3794ff);
}
.oc-ax-quote-text {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  font-size: 12px;
  line-height: 1.45;
  color: var(--vscode-descriptionForeground, #a6a6a6);
  word-break: break-word;
}
.oc-ai-exchange-reply {
  box-sizing: border-box;
  width: 100%;
  max-width: min(96%, 76ch);
  padding: 9px 13px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--vscode-chat-requestBubbleBackground, rgba(128, 128, 128, 0.12)) 88%, var(--vscode-foreground, #ffffff) 5%);
  border: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
}
.oc-ax-speaker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 2px 6px;
  margin: -2px 0 5px -6px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 18px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  transition: background 90ms ease-out, color 90ms ease-out;
}
.oc-ax-speaker:hover {
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 7%, transparent);
  color: var(--vscode-foreground, #e6e6e6);
}
.oc-ax-speaker strong {
  font-weight: 600;
  color: var(--vscode-foreground, #e0e0e0);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.oc-ax-speaker-surf {
  flex: none;
  font-size: 11px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.oc-ax-reply-body {
  font-size: 13px;
  line-height: 1.55;
  color: var(--vscode-foreground, #cccccc);
  user-select: text;
  -webkit-user-select: text;
}
.oc-ax-reply-body > :first-child {
  margin-top: 0 !important;
}
.oc-ax-reply-body > :last-child {
  margin-bottom: 0 !important;
}

/* ===== 全局 Fluent Acrylic 圆角悬浮提示（接管原生 Win32 0px 白框 [title] 提示） ===== */
.ad-fluent-tooltip {
  position: fixed;
  inset: auto;
  margin: 0;
  z-index: 2147483600;
  max-width: min(340px, calc(100vw - 16px));
  padding: 5px 10px;
  border-radius: 8px;
  font-family: var(--vscode-font-family, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.45;
  letter-spacing: 0.01em;
  white-space: pre-line;
  word-break: break-word;
  pointer-events: none;
  user-select: none;
  max-height: min(340px, calc(100vh - 24px));
  overflow: hidden;
  color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground, #E6EDF6));
  background: color-mix(in srgb, var(--vscode-editorHoverWidget-background, #1E2330) 97%, transparent);
  border: 1px solid rgba(255, 255, 255, 0.11);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.42), 0 2px 6px rgba(0, 0, 0, 0.22);
  opacity: 0;
  transform: translateY(2px) scale(0.985);
  transition: opacity 125ms cubic-bezier(0.16, 1, 0.3, 1), transform 125ms cubic-bezier(0.16, 1, 0.3, 1);
}
.ad-fluent-tooltip:popover-open {
  display: block;
}
.monaco-workbench.vs .ad-fluent-tooltip,
.monaco-workbench.hc-light .ad-fluent-tooltip,
.monaco-workbench.vs ~ .ad-fluent-tooltip,
.monaco-workbench.hc-light ~ .ad-fluent-tooltip {
  color: var(--vscode-editorHoverWidget-foreground, var(--vscode-foreground, #1E293B));
  background: color-mix(in srgb, var(--vscode-editorHoverWidget-background, #FFFFFF) 94%, transparent);
  border-color: rgba(15, 23, 42, 0.10);
  box-shadow: 0 8px 24px rgba(15, 28, 52, 0.14), 0 2px 6px rgba(15, 28, 52, 0.06);
}
.ad-fluent-tooltip.is-visible {
  opacity: 1;
  transform: none;
}
@media (prefers-reduced-motion: reduce) {
  .ad-fluent-tooltip {
    transition: none !important;
    transform: none !important;
  }
}
`;

const installedTooltipDocs = new WeakSet();

export function installAllDeFluentTooltips(doc = globalThis.document) {
  if (!doc || installedTooltipDocs.has(doc)) return;
  const win = doc.defaultView || globalThis;
  if (!win) return;
  installedTooltipDocs.add(doc);
  let activeEl = null;
  let pendingIdleHit = null;
  let tipNode = null;
  let showTimer = 0;
  let watchTimer = 0;
  let lastX = 0;
  let lastY = 0;
  let lastMoveAt = 0;

  const hideTip = () => {
    if (showTimer) { win.clearTimeout(showTimer); showTimer = 0; }
    if (watchTimer) { win.clearInterval(watchTimer); watchTimer = 0; }
    pendingIdleHit = null;
    activeEl = null;
    if (tipNode) {
      tipNode.classList.remove("is-visible");
      try { if (typeof tipNode.hidePopover === "function" && tipNode.matches(":popover-open")) tipNode.hidePopover(); } catch {}
    }
  };

  const dismissAndResetMove = () => {
    lastMoveAt = 0;
    hideTip();
  };

  const observedRoots = new WeakSet();
  const hasCustomHoverVisible = (targetEl = activeEl) => {
    try {
      if (doc.querySelector("select:open")) return true;
    } catch {}
    try {
      for (const n of doc.querySelectorAll(".monaco-hover, .context-view, .monaco-menu-container, .oc-mp, .oc-themed-select-menu, :popover-open:not(.ad-fluent-tooltip)")) {
        if (n.offsetWidth > 2 && n.offsetHeight > 2) {
          const cs = win.getComputedStyle(n);
          if (cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05) {
            if (!targetEl || n.classList.contains("monaco-hover") || !n.contains(targetEl)) return true;
          }
        }
      }
    } catch {}
    return false;
  };

  const isSvgTitle = (n) => !!n && n.nodeType === 1 && String(n.tagName || "").toLowerCase() === "title" && (n.namespaceURI === "http://www.w3.org/2000/svg" || (typeof n.closest === "function" && !!n.closest("svg")));

  const stripSvgTitle = (tNode) => {
    if (!isSvgTitle(tNode)) return "";
    const text = String(tNode.textContent || "").trim();
    const parent = tNode.parentElement;
    try { tNode.remove(); } catch {}
    if (parent && text) {
      parent.setAttribute("data-ad-tip", text);
      if (!parent.hasAttribute("aria-label")) parent.setAttribute("aria-label", text);
    }
    return text;
  };

  // Permanently migrate native [title] & SVG <title> -> [data-ad-tip] so Chromium's rectangular white-bordered OS tooltip never fires.
  const stripNativeTitle = (hit) => {
    if (!hit || typeof hit.hasAttribute !== "function") return "";
    const tag = String(hit.tagName || "").toLowerCase();
    if (tag === "title") return isSvgTitle(hit) ? stripSvgTitle(hit) : "";
    if (tag === "style" || tag === "script") return "";
    if (tag === "iframe" || tag === "webview") {
      if (hit.hasAttribute("title")) {
        const t = String(hit.getAttribute("title") || "").trim();
        if (t && !hit.hasAttribute("aria-label")) hit.setAttribute("aria-label", t);
        hit.removeAttribute("title");
      }
      return "";
    }
    if (hit.hasAttribute("title")) {
      const text = String(hit.getAttribute("title") || "").trim();
      hit.removeAttribute("title");
      if (!text) {
        hit.removeAttribute("data-ad-tip");
        return "";
      }
      hit.setAttribute("data-ad-tip", text);
      if (!hit.hasAttribute("aria-label") && !String(hit.textContent || "").trim()) {
        hit.setAttribute("aria-label", text);
      }
      return text;
    }
    return String(hit.getAttribute("data-ad-tip") || "").trim();
  };

  const pendingNodes = new Set();
  let sanitizeRaf = 0;
  const flushPendingSanitize = () => {
    sanitizeRaf = 0;
    if (!pendingNodes.size) return;
    if (globalThis.__ocSashDragging > 0 || globalThis.__ocScrollDragging > 0) {
      sanitizeRaf = win.setTimeout(flushPendingSanitize, 120);
      return;
    }
    const batch = [];
    for (const node of pendingNodes) {
      if (!node || !node.isConnected) continue;
      let covered = false;
      for (let p = node.parentElement; p; p = p.parentElement) {
        if (pendingNodes.has(p)) { covered = true; break; }
      }
      if (!covered) batch.push(node);
    }
    pendingNodes.clear();
    for (const node of batch) sanitizeSubtree(node);
  };
  const queueSanitize = (node) => {
    if (!node || node.nodeType !== 1) return;
    pendingNodes.add(node);
    if (!sanitizeRaf) {
      sanitizeRaf = typeof win.requestAnimationFrame === "function"
        ? win.requestAnimationFrame(flushPendingSanitize)
        : win.setTimeout(flushPendingSanitize, 16);
    }
  };

  const observeRoot = (root) => {
    if (!root || observedRoots.has(root)) return;
    observedRoots.add(root);
    sanitizeSubtree(root);
    if (typeof win.MutationObserver === "function") {
      // Only observe [title] attribute mutations; newly inserted DOM nodes are stripped lazily on pointerover
      // so Monaco scrolling, xterm output, and AI streaming never trigger per-frame childList querySelectorAll scans.
      const docMut = new win.MutationObserver((records) => {
        for (const m of records) {
          if (m.type === "attributes") {
            const el = m.target;
            if (el && el.nodeType === 1 && el.hasAttribute?.("title")) {
              const next = stripNativeTitle(el);
              if (el === activeEl) {
                if (next && tipNode?.classList.contains("is-visible")) placeTip(el, next);
                else if (!next) hideTip();
              }
            }
          }
        }
      });
      try { docMut.observe(root, { subtree: true, attributes: true, attributeFilter: ["title"] }); } catch {}
    }
  };

  const sanitizeSubtree = (root) => {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 11)) return;
    try {
      if (root.nodeType === 1) {
        if (isSvgTitle(root)) { stripSvgTitle(root); return; }
        if (root.hasAttribute?.("title")) stripNativeTitle(root);
        if (root.shadowRoot) observeRoot(root.shadowRoot);
        if (!root.firstElementChild) return;
      }
      if (typeof root.querySelectorAll === "function") {
        for (const el of root.querySelectorAll("[title], title")) {
          if (isSvgTitle(el)) stripSvgTitle(el);
          else if (el.hasAttribute?.("title")) stripNativeTitle(el);
        }
      }
    } catch {}
  };

  observeRoot(doc.documentElement);

  let lastAnchorLeft = 0;
  let lastAnchorTop = 0;
  const placeTip = (targetEl, text) => {
    if (!doc.body || !targetEl?.isConnected || !text || doc.visibilityState === "hidden") return;
    if (hasCustomHoverVisible(targetEl)) return;
    ensureAllDeBridgeStyles(doc);
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;
    lastAnchorLeft = rect.left;
    lastAnchorTop = rect.top;
    const host = (typeof targetEl.closest === "function" && targetEl.closest("dialog[open]")) || doc.querySelector(".monaco-workbench") || doc.body;
    if (!tipNode) {
      tipNode = doc.createElement("div");
      tipNode.className = "ad-fluent-tooltip";
      tipNode.setAttribute("role", "tooltip");
      try { tipNode.setAttribute("popover", "manual"); } catch {}
    }
    if (tipNode.parentNode !== host) {
      host.appendChild(tipNode);
    }
    try {
      if (typeof tipNode.hidePopover === "function" && tipNode.matches(":popover-open")) tipNode.hidePopover();
      if (typeof tipNode.showPopover === "function") tipNode.showPopover();
    } catch {}
    tipNode.textContent = text;
    tipNode.style.left = "0px";
    tipNode.style.top = "0px";
    const tw = tipNode.offsetWidth || 160;
    const th = tipNode.offsetHeight || 28;
    const cw = doc.documentElement?.clientWidth || 0;
    const ch = doc.documentElement?.clientHeight || 0;
    const vw = cw > 0 ? Math.min(win.innerWidth || cw, cw) : (win.innerWidth || 1280);
    const vh = ch > 0 ? Math.min(win.innerHeight || ch, ch) : (win.innerHeight || 800);
    const anchorX = rect.width > 260 && lastX >= rect.left && lastX <= rect.right ? lastX : rect.left + rect.width / 2;
    let left = Math.round(anchorX - tw / 2);
    left = Math.max(8, Math.min(left, vw - tw - 8));
    const tallAnchor = rect.height > 120 && lastY >= rect.top && lastY <= rect.bottom;
    let top = tallAnchor ? Math.round(lastY + 14) : Math.round(rect.bottom + 7);
    if (top + th + 8 > vh) {
      const alt = tallAnchor ? Math.round(lastY - th - 10) : Math.round(rect.top - th - 7);
      top = alt >= 6 ? alt : Math.max(8, Math.min(top, vh - th - 8));
    } else {
      top = Math.max(8, Math.min(top, vh - th - 8));
    }
    tipNode.style.left = `${left}px`;
    tipNode.style.top = `${top}px`;
    tipNode.classList.add("is-visible");
    if (!watchTimer) {
      watchTimer = win.setInterval(() => {
        if (!activeEl || !activeEl.isConnected || doc.visibilityState === "hidden" || hasCustomHoverVisible(activeEl)) {
          hideTip();
          return;
        }
        const r = activeEl.getBoundingClientRect();
        if (r.width <= 0 && r.height <= 0) { hideTip(); return; }
        if (Math.abs(r.left - lastAnchorLeft) > 4 || Math.abs(r.top - lastAnchorTop) > 4) {
          const curText = String(activeEl.getAttribute("data-ad-tip") || "").trim();
          if (curText) placeTip(activeEl, curText);
          else hideTip();
        }
      }, 220);
    }
  };

  const armTarget = (hit) => {
    const text = stripNativeTitle(hit);
    if (!text) return;
    activeEl = hit;
    showTimer = win.setTimeout(() => {
      showTimer = 0;
      if (activeEl === hit) placeTip(hit, String(hit.getAttribute("data-ad-tip") || text));
    }, 260);
  };

  const stripDirectSvgTitle = (el) => {
    if (!el || el.namespaceURI !== "http://www.w3.org/2000/svg") return "";
    let txt = "";
    for (let ch = el.firstElementChild; ch;) {
      const next = ch.nextElementSibling;
      if (isSvgTitle(ch)) {
        const s = stripSvgTitle(ch);
        if (s && !txt) txt = s;
      }
      ch = next;
    }
    return txt;
  };
  const findTipHit = (ev) => {
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : null;
    if (path) {
      for (const n of path) {
        if (!n || n === doc || n === win || n === doc.documentElement || n === doc.body) break;
        if (n.nodeType === 11 && n.host) { observeRoot(n); continue; }
        if (n.nodeType === 1) {
          if (n.namespaceURI === "http://www.w3.org/2000/svg") stripDirectSvgTitle(n);
          if (typeof n.hasAttribute === "function" && (n.hasAttribute("title") || n.hasAttribute("data-ad-tip"))) {
            return n;
          }
        }
      }
      return null;
    }
    const rawTarget = ev.target;
    if (!rawTarget || typeof rawTarget.closest !== "function") return null;
    const hit = rawTarget.closest("[title], [data-ad-tip]");
    return hit && hit !== doc.documentElement && hit !== doc.body ? hit : null;
  };

  doc.addEventListener("pointermove", (ev) => {
    lastX = ev.clientX;
    lastY = ev.clientY;
    lastMoveAt = Date.now();
    if (pendingIdleHit && ev.buttons === 0) {
      const hit = pendingIdleHit;
      pendingIdleHit = null;
      if (hit.isConnected && !activeEl) armTarget(hit);
    }
  }, { capture: true, passive: true });

  doc.addEventListener("pointerover", (ev) => {
    if (ev.buttons !== 0) { hideTip(); return; }
    const hit = findTipHit(ev);
    if (!hit) {
      if (activeEl || pendingIdleHit) hideTip();
      return;
    }
    const tag = String(hit.tagName || "").toLowerCase();
    if (tag === "iframe" || tag === "webview" || tag === "title") return;
    if (hit === activeEl) return;
    hideTip();
    const text = stripNativeTitle(hit);
    if (!text) return;
    lastX = ev.clientX;
    lastY = ev.clientY;
    if (!lastMoveAt || Date.now() - lastMoveAt > 800) {
      pendingIdleHit = hit;
      return;
    }
    armTarget(hit);
  }, { capture: true, passive: true });

  doc.addEventListener("pointerout", (ev) => {
    const rel = ev.relatedTarget;
    if (pendingIdleHit) {
      if (!rel || typeof pendingIdleHit.contains !== "function" || !pendingIdleHit.contains(rel)) pendingIdleHit = null;
    }
    if (!activeEl) return;
    if (rel && typeof activeEl.contains === "function" && activeEl.contains(rel)) return;
    hideTip();
  }, { capture: true, passive: true });

  for (const evt of ["pointerdown", "pointerup", "click", "keydown", "contextmenu"]) {
    doc.addEventListener(evt, dismissAndResetMove, { capture: true, passive: true });
  }
  for (const evt of ["wheel", "scroll"]) {
    doc.addEventListener(evt, hideTip, { capture: true, passive: true });
  }
  doc.addEventListener("visibilitychange", dismissAndResetMove, { passive: true });
  win.addEventListener("blur", dismissAndResetMove, { passive: true });
  win.addEventListener("resize", hideTip, { passive: true });
}

export function ensureAllDeBridgeStyles(doc = globalThis.document) {
  if (!doc) return;
  installAllDeFluentTooltips(doc);
  if (doc.getElementById(MODAL_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = MODAL_STYLE_ID;
  style.textContent = BRIDGE_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

if (globalThis.document) {
  try { ensureAllDeBridgeStyles(globalThis.document); } catch {}
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

// ==================== 2. AI 来信元数据持久化读写（IStorageService） ====================
const peerStoreCache = new WeakMap();

function loadPeerStore(storageService) {
  if (!storageService) return {};
  try {
    const raw = storageService.get(AI_PEER_STORAGE_KEY, -1 /* APPLICATION */, "{}");
    const cached = peerStoreCache.get(storageService);
    if (cached && cached.raw === raw) return cached.map;
    const parsed = JSON.parse(raw || "{}");
    const out = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    peerStoreCache.set(storageService, { raw, map: out });
    return out;
  } catch {
    return {};
  }
}

function savePeerStore(storageService, map) {
  if (!storageService) return;
  try {
    const entries = Object.entries(map || {});
    const trimmed = entries.length > 800 ? Object.fromEntries(entries.slice(entries.length - 800)) : map;
    const raw = JSON.stringify(trimmed);
    peerStoreCache.set(storageService, { raw, map: trimmed });
    storageService.store(AI_PEER_STORAGE_KEY, raw, -1 /* APPLICATION */, 1 /* MACHINE */);
  } catch {}
}

export function recordAiPeerTurnMeta(storageService, sessionResourceStr, requestId, messageText, peerMeta) {
  if (!storageService || !sessionResourceStr || !peerMeta) return;
  const map = loadPeerStore(storageService);
  const entry = {
    surface: String(peerMeta.surface || "chat"),
    surfaceLabel: String(peerMeta.surfaceLabel || "AI 对话"),
    name: String(peerMeta.name || "AllDe AI"),
    sessionId: String(peerMeta.sessionId || ""),
    model: String(peerMeta.model || ""),
    at: Date.now()
  };
  if (requestId) map[`${sessionResourceStr}::req::${requestId}`] = entry;
  const textKey = String(messageText || "").trim().slice(0, 160);
  if (textKey) map[`${sessionResourceStr}::txt::${textKey}`] = entry;
  savePeerStore(storageService, map);
}

export function extractAiPeerMetaFromVariables(variables) {
  for (const v of Array.isArray(variables) ? variables : []) {
    const id = String(v?.id || "");
    if (id.startsWith(AI_PEER_VAR_PREFIX)) {
      try {
        const parsed = typeof v.value === "string" ? JSON.parse(v.value) : v.value;
        if (parsed && typeof parsed === "object") return parsed;
      } catch {}
    }
  }
  return null;
}

export function isAiPeerInternalVariable(variable) {
  return String(variable?.id || "").startsWith(AI_PEER_VAR_PREFIX);
}

export function buildAiPeerAttachment(peerMeta) {
  if (!peerMeta || typeof peerMeta !== "object") return null;
  const msgId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  return {
    kind: "generic",
    id: `${AI_PEER_VAR_PREFIX}${msgId}`,
    name: `来自 AI · ${peerMeta.surfaceLabel || "AI"} · ${peerMeta.name || "AllDe AI"}`,
    value: JSON.stringify(peerMeta)
  };
}

export function resolveAiPeerMetaForRequest(element, storageService) {
  if (!element) return null;
  const fromVar = extractAiPeerMetaFromVariables(element.variables);
  if (fromVar) return fromVar;
  const sessionRes = element.sessionResource?.toString?.() || String(element.sessionResource || "");
  if (!sessionRes || !storageService) return null;
  const map = loadPeerStore(storageService);
  const reqId = element.requestId || element.id;
  if (reqId && map[`${sessionRes}::req::${reqId}`]) return map[`${sessionRes}::req::${reqId}`];
  const rawText = String(element.message?.text ?? element.message ?? "").trim().slice(0, 160);
  if (rawText && map[`${sessionRes}::txt::${rawText}`]) return map[`${sessionRes}::txt::${rawText}`];
  return null;
}

function triggerOpenPeerSession(targetSpec, commandService) {
  if (!targetSpec) return;
  try {
    if (commandService?.executeCommand) {
      void Promise.resolve(commandService.executeCommand("allde.aiBus.openSession", targetSpec)).catch(() => {});
      return;
    }
    if (typeof globalThis.__ocOpenAiBusSession === "function") {
      void Promise.resolve(globalThis.__ocOpenAiBusSession(targetSpec)).catch(() => {});
    }
  } catch {}
}

/**
 * 在 Native Chat 与蓝图节点对话中渲染「来自其他 AI 的消息」原生引用来源卡片（支持点击跳转到发送方对话）
 */
export function renderAllDeAiPeerRequestBadge(rowContainer, valueContainer, element, storageService, commandService) {
  if (!rowContainer || !valueContainer) return null;
  for (const old of valueContainer.querySelectorAll?.(".oc-ai-peer-origin-banner, .oc-ai-quote-card") || []) {
    old.remove();
  }
  const meta = resolveAiPeerMetaForRequest(element, storageService);
  rowContainer.classList.toggle("oc-ai-peer-request", Boolean(meta));
  if (!meta) return null;
  const doc = valueContainer.ownerDocument || globalThis.document;
  ensureAllDeBridgeStyles(doc);
  const surfLabel = String(meta.surfaceLabel || "AI").trim();
  const senderName = String(meta.name || "AllDe AI").trim();
  const fullLabel = senderName.startsWith(surfLabel) ? senderName : `${surfLabel} · ${senderName}`;
  const card = el(doc, "div", "oc-ai-quote-card");
  const btn = el(doc, "button", "oc-ai-quote-btn");
  btn.type = "button";
  btn.dataset.aiBusTarget = String(meta.sessionId || "");
  btn.title = `来自 AI 会话「${fullLabel}」· 点击跳转到该对话`;
  btn.setAttribute("aria-label", btn.title);
  btn.append(
    el(doc, "span", "oc-aiq-tag", "AI"),
    el(doc, "span", "oc-aiq-who", fullLabel),
    el(doc, "span", "oc-aiq-arr", "↗")
  );
  card.onmousedown = (e) => e.stopPropagation();
  card.onclick = (e) => e.stopPropagation();
  btn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    triggerOpenPeerSession(meta.sessionId || meta, commandService);
  };
  card.appendChild(btn);
  valueContainer.prepend(card);
  return meta;
}

function parseJumpHref(href) {
  const s = String(href || "").trim();
  if (!s.startsWith(AI_EXCHANGE_JUMP_ORIGIN)) return null;
  try {
    const u = new URL(s);
    const target = u.searchParams.get("target") || "";
    if (!target) return null;
    return {
      id: u.searchParams.get("id") || "",
      phase: u.searchParams.get("phase") || "full",
      target,
      surface: u.searchParams.get("surface") || "AI",
      name: u.searchParams.get("name") || target,
      createdNew: u.searchParams.get("new") === "1",
      waited: u.searchParams.get("waited") !== "0",
      q: u.searchParams.get("q") || ""
    };
  } catch {
    return null;
  }
}

function getAnchorHref(a) {
  if (!a) return "";
  return String(a.dataset?.href || a.getAttribute?.("data-href") || a.getAttribute?.("href") || "");
}

function isEndHref(href) {
  return String(href || "").startsWith(AI_EXCHANGE_END_HREF);
}

/**
 * 将发送方回复流中的跨会话引用块（支持 phase=sent 即刻渲染 + phase=reply 实时贴合/跨步骤配对）升级为原生对话框卡片
 */
export function hydrateAllDeAiExchangeDom(rootNode, commandService) {
  if (!rootNode?.querySelectorAll) return false;
  const doc = rootNode.ownerDocument || globalThis.document;
  if (!doc) return false;
  const mdRoot = rootNode.classList?.contains("rendered-markdown")
    ? rootNode
    : (rootNode.querySelector(".rendered-markdown") || rootNode);

  let changed = false;
  for (const endLink of Array.from(mdRoot.querySelectorAll("a"))) {
    if (isEndHref(getAnchorHref(endLink)) && !endLink.closest("blockquote")) {
      const parentP = endLink.parentElement;
      if (parentP && parentP.tagName === "P" && parentP.textContent.replace(/\u200b/g, "").trim() === "") {
        parentP.dataset.ocAiExchangeEnd = "1";
      }
    }
  }

  const buildReplyWrap = (info, fullLabel, replyNodes) => {
    const replyWrap = el(doc, "div", "oc-ai-exchange-reply");
    const speakerBtn = el(doc, "button", "oc-ax-speaker");
    speakerBtn.type = "button";
    speakerBtn.dataset.aiBusTarget = info.target;
    speakerBtn.title = `来自「${fullLabel}」的回复 · 点击跳转对话`;
    speakerBtn.append(
      el(doc, "span", "codicon codicon-comment-discussion"),
      el(doc, "strong", "", info.name),
      el(doc, "span", "oc-ax-speaker-surf", `· ${info.surface}`),
      el(doc, "span", "oc-aiq-arr", "↗")
    );
    speakerBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerOpenPeerSession(info.target, commandService);
    };
    replyWrap.appendChild(speakerBtn);

    const replyBody = el(doc, "div", "oc-ax-reply-body");
    for (const n of replyNodes) {
      replyBody.appendChild(n);
    }
    replyWrap.appendChild(replyBody);
    return replyWrap;
  };

  const buildQuoteWrap = (info, fullLabel, sentText, showWaiting) => {
    const quoteWrap = el(doc, "div", "oc-ai-exchange-quote");
    const quoteBtn = el(doc, "button", "oc-ax-quote-btn");
    quoteBtn.type = "button";
    quoteBtn.dataset.aiBusTarget = info.target;
    quoteBtn.title = `跳转到「${fullLabel}」`;
    quoteBtn.setAttribute("aria-label", quoteBtn.title);

    const quoteTop = el(doc, "div", "oc-ax-quote-top");
    quoteTop.append(
      el(doc, "span", "oc-aiq-tag", "发往 AI"),
      el(doc, "span", "oc-aiq-who", fullLabel)
    );
    if (info.createdNew) {
      quoteTop.appendChild(el(doc, "span", "oc-aiq-new", "新建"));
    }
    const jumpHint = el(doc, "span", "oc-ax-jump-hint");
    jumpHint.append(
      el(doc, "span", "oc-aiq-arr", "↗")
    );
    quoteTop.appendChild(jumpHint);
    quoteBtn.appendChild(quoteTop);

    if (sentText) {
      const sentEl = el(doc, "div", "oc-ax-quote-text", sentText);
      sentEl.title = sentText;
      quoteBtn.appendChild(sentEl);
    }

    if (showWaiting) {
      const waitEl = el(doc, "div", "oc-ax-waiting");
      waitEl.append(
        el(doc, "span", "codicon codicon-loading codicon-modifier-spin"),
        el(doc, "span", "", `正在等待「${info.name}」回复…`)
      );
      quoteBtn.appendChild(waitEl);
    }

    quoteBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      triggerOpenPeerSession(info.target, commandService);
    };
    quoteWrap.appendChild(quoteBtn);
    return quoteWrap;
  };

  const quotes = Array.from(mdRoot.querySelectorAll(":scope > blockquote"));
  for (const bq of quotes) {
    if (!bq.parentElement || bq.dataset.ocHydrated === "1") continue;
    const firstLink = bq.querySelector("a");
    const info = parseJumpHref(getAnchorHref(firstLink));
    if (!info) continue;

    ensureAllDeBridgeStyles(doc);
    bq.dataset.ocHydrated = "1";
    changed = true;

    const cloneBq = bq.cloneNode(true);
    const cloneLink = cloneBq.querySelector("a");
    if (cloneLink) cloneLink.remove();
    const sentText = String(cloneBq.textContent || "").replace(/^\s+|\s+$/g, "") || info.q || "";

    const replyNodes = [];
    let cursor = bq.nextSibling;
    while (cursor) {
      const next = cursor.nextSibling;
      if (cursor.nodeType === 1) {
        const elNode = cursor;
        if (elNode.dataset?.ocAiExchangeEnd === "1") {
          elNode.remove();
          break;
        }
        if (elNode.tagName === "BLOCKQUOTE") {
          const nextLink = elNode.querySelector("a");
          if (parseJumpHref(getAnchorHref(nextLink))) break;
        }
        const inlineEnd = Array.from(elNode.querySelectorAll?.("a") || []).find((a) => isEndHref(getAnchorHref(a)));
        if (inlineEnd) {
          inlineEnd.remove();
          if (String(elNode.textContent || "").replace(/\u200b/g, "").trim()) {
            replyNodes.push(elNode);
          } else {
            elNode.remove();
          }
          break;
        }
      }
      replyNodes.push(cursor);
      cursor = next;
    }

    const fullLabel = info.name.startsWith(info.surface) ? info.name : `${info.surface} · ${info.name}`;

    if (info.phase === "sent") {
      for (const extra of replyNodes) {
        if (extra.nodeType === 1 && !String(extra.textContent || "").trim()) extra.remove();
      }
      const card = el(doc, "div", info.waited ? "oc-ai-exchange-card is-sending" : "oc-ai-exchange-card is-settled");
      if (info.id) card.dataset.exchangeId = info.id;
      card.appendChild(buildQuoteWrap(info, fullLabel, sentText, info.waited));
      bq.replaceWith(card);
      continue;
    }

    if (info.phase === "reply") {
      // 若上一兄弟节点即为同一 exchangeId 的发送卡，直接原地衔接成「引用 + 回复」双气泡
      let prevEl = bq.previousElementSibling;
      while (prevEl && prevEl.tagName === "P" && !prevEl.textContent.replace(/\u200b/g, "").trim()) {
        const toRem = prevEl;
        prevEl = prevEl.previousElementSibling;
        toRem.remove();
      }
      if (info.id && prevEl?.classList?.contains("oc-ai-exchange-card") && prevEl.dataset.exchangeId === info.id && !prevEl.querySelector(".oc-ai-exchange-reply")) {
        prevEl.classList.remove("is-sending", "is-settled");
        prevEl.querySelector(".oc-ax-waiting")?.remove();
        prevEl.appendChild(buildReplyWrap(info, fullLabel, replyNodes));
        bq.remove();
        continue;
      }
      // 跨步骤或并行穿插场景：消除同轮较早发送卡上的等待转圈，并在当前时序位置独立展示「引用 + 回复」
      if (info.id) {
        const turnScope = rootNode.closest?.(".interactive-item-container") || mdRoot;
        for (const earlier of Array.from(turnScope.querySelectorAll(`.oc-ai-exchange-card[data-exchange-id="${info.id}"]`))) {
          earlier.classList.remove("is-sending");
          earlier.classList.add("is-settled");
          earlier.querySelector(".oc-ax-waiting")?.remove();
        }
      }
      const card = el(doc, "div", "oc-ai-exchange-card");
      if (info.id) card.dataset.exchangeReplyId = info.id;
      card.appendChild(buildQuoteWrap(info, fullLabel, sentText, false));
      card.appendChild(buildReplyWrap(info, fullLabel, replyNodes));
      bq.replaceWith(card);
      continue;
    }

    // phase === "full"
    const card = el(doc, "div", "oc-ai-exchange-card");
    if (info.id) card.dataset.exchangeId = info.id;
    card.appendChild(buildQuoteWrap(info, fullLabel, sentText, false));
    card.appendChild(buildReplyWrap(info, fullLabel, replyNodes));
    bq.replaceWith(card);
  }

  for (const leftover of Array.from(mdRoot.querySelectorAll('[data-oc-ai-exchange-end="1"]'))) {
    leftover.remove();
  }
  return changed;
}

// ==================== 3. 注册工作台命令（allde.control.* 与 allde.chat.aiBus） ====================
const heldAiBusRefs = new Map();

function holdSessionRef(ref) {
  const key = ref.object.sessionResource.toString();
  const prev = heldAiBusRefs.get(key);
  if (prev && prev !== ref) {
    try { prev.dispose(); } catch {}
  }
  heldAiBusRefs.delete(key);
  heldAiBusRefs.set(key, ref);
  if (heldAiBusRefs.size > 40) {
    for (const [k, r] of heldAiBusRefs) {
      if (heldAiBusRefs.size <= 40) break;
      if (r.object?.requestInProgress?.get?.()) continue;
      heldAiBusRefs.delete(k);
      try { r.dispose(); } catch {}
    }
  }
}

export function extractResponseMarkdown(requestModel) {
  if (!requestModel) return "";
  try {
    const resp = requestModel.response;
    const parts = resp?.response?.value ?? resp?.entireResponse?.value ?? resp?.value;
    if (Array.isArray(parts)) {
      const chunks = [];
      for (const p of parts) {
        if (!p || p.kind === "thinking" || p.kind === "toolInvocation" || p.kind === "progressMessage") continue;
        if (typeof p.content?.value === "string") chunks.push(p.content.value);
        else if (typeof p.value === "string") chunks.push(p.value);
      }
      const joined = chunks.join("").trim();
      if (joined) return joined;
    }
    const inner = resp?.response;
    if (inner && typeof inner.toString === "function" && inner.toString !== Object.prototype.toString) {
      const s = inner.toString();
      if (typeof s === "string" && s.trim() && s.trim() !== "[object Object]") return s.trim();
    }
    if (typeof resp?.getMarkdown === "function") {
      const s = resp.getMarkdown();
      if (typeof s === "string" && s.trim()) return s.trim();
    }
    if (resp && typeof resp.toString === "function" && resp.toString !== Object.prototype.toString) {
      const s = resp.toString();
      if (typeof s === "string" && s.trim() && s.trim() !== "[object Object]") return s.trim();
    }
  } catch {}
  return "";
}

function serializeSessionRequests(sessionModel, storageService) {
  const resStr = sessionModel.sessionResource.toString();
  const map = loadPeerStore(storageService);
  let rawReqs = [];
  try { rawReqs = sessionModel.toJSON?.()?.requests || []; } catch {}
  if (rawReqs.length) {
    return rawReqs.map((r) => {
      const text = typeof r.message === "string" ? r.message : (r.message?.text || "");
      const varPeer = extractAiPeerMetaFromVariables(r.variableData?.variables);
      const peer = varPeer || map[`${resStr}::req::${r.requestId}`] || map[`${resStr}::txt::${String(text).trim().slice(0, 160)}`] || null;
      const mdParts = (Array.isArray(r.response) ? r.response : [])
        .filter((p) => !p?.kind || p.kind === "markdownContent")
        .map((p) => typeof p?.content?.value === "string" ? p.content.value : (typeof p?.value === "string" ? p.value : ""))
        .join("")
        .trim();
      return {
        requestId: r.requestId || "",
        prompt: text,
        fromAi: peer || null,
        senderType: peer ? "ai" : "user",
        reply: mdParts,
        modelId: r.modelId || "",
        timestamp: r.timestamp || 0
      };
    });
  }
  const liveReqs = sessionModel.getRequests?.() || [];
  return liveReqs.map((r) => {
    const text = r.message?.text || "";
    const peer = extractAiPeerMetaFromVariables(r.variableData?.variables) || map[`${resStr}::req::${r.id}`] || map[`${resStr}::txt::${String(text).trim().slice(0, 160)}`] || null;
    return {
      requestId: r.id || "",
      prompt: text,
      fromAi: peer || null,
      senderType: peer ? "ai" : "user",
      reply: extractResponseMarkdown(r),
      modelId: r.modelId || "",
      timestamp: r.timestamp || 0
    };
  });
}

let commandsRegistered = false;

export function registerAllDeWorkbenchControlAndAiBus({
  CommandsRegistry,
  URI,
  CancellationToken,
  IChatService,
  IAgentSessionsService,
  IChatWidgetService,
  ChatViewPaneTarget,
  ILanguageModelsService,
  IStorageService,
  ICommandService
}) {
  if (commandsRegistered || !CommandsRegistry) return;
  commandsRegistered = true;

  CommandsRegistry.registerCommand("allde.chat.aiBus", async (accessor, args) => {
    const a = args && typeof args === "object" ? args : {};
    const op = String(a.op || "list");
    const chatService = accessor.get(IChatService);
    const agentSessions = accessor.get(IAgentSessionsService);
    const widgetService = accessor.get(IChatWidgetService);
    const lms = accessor.get(ILanguageModelsService);
    const storage = accessor.get(IStorageService);
    const commands = accessor.get(ICommandService);
    globalThis.__ocOpenAiBusSession ??= (targetSpec) => commands.executeCommand("allde.aiBus.openSession", targetSpec);

    const resolveModelId = async (modelSpec) => {
      if (!modelSpec) return "";
      if (!lms.hasResolvedVendor?.("allde")) {
        try { await lms.selectLanguageModels?.({ vendor: "allde" }); } catch {}
      }
      const wantVendor = typeof modelSpec === "object" ? String(modelSpec.vendor || "") : "";
      const wantId = typeof modelSpec === "object" ? String(modelSpec.id || modelSpec.name || "") : String(modelSpec);
      if (!wantId) return "";
      for (const id of lms.getLanguageModelIds?.() ?? []) {
        const m = lms.lookupLanguageModel(id);
        if (!m) continue;
        if (id === wantId || m.id === wantId || m.name === wantId) {
          if (!wantVendor || m.vendor === wantVendor) return id;
        }
      }
      return "";
    };

    const acquireSessionModel = async (resourceStr) => {
      const uri = URI.parse(resourceStr);
      const existing = chatService.getSession(uri);
      if (existing) return { model: existing, release: () => {} };
      if (typeof chatService.acquireOrLoadSession === "function") {
        const ref = await chatService.acquireOrLoadSession(uri, "panel", CancellationToken?.None, "AllDe#aiBusLoad");
        if (ref?.object) {
          holdSessionRef(ref);
          return { model: ref.object, release: () => {} };
        }
      }
      return null;
    };

    if (op === "markPeer") {
      if (a.sessionResource && a.peerMeta) {
        recordAiPeerTurnMeta(storage, String(a.sessionResource), String(a.requestId || ""), String(a.text || ""), a.peerMeta);
        try {
          const uri = URI.parse(String(a.sessionResource));
          const m = chatService.getSession(uri);
          const lastReq = m?.getRequests?.()?.at(-1);
          if (lastReq?.id) recordAiPeerTurnMeta(storage, String(a.sessionResource), String(lastReq.id), String(a.text || ""), a.peerMeta);
        } catch {}
      }
      return { ok: true };
    }

    if (op === "getPeerMeta") {
      const resStr = String(a.sessionResource || "");
      const map = loadPeerStore(storage);
      if (a.requestId && map[`${resStr}::req::${a.requestId}`]) return map[`${resStr}::req::${a.requestId}`];
      const txt = String(a.text || "").trim().slice(0, 160);
      return (txt && map[`${resStr}::txt::${txt}`]) || null;
    }

    if (op === "list") {
      const excludeSet = new Set(Array.isArray(a.excludeResources) ? a.excludeResources.map(String) : []);
      const byRes = new Map();
      for (const s of agentSessions?.model?.sessions || []) {
        const resource = s?.resource?.toString?.() || "";
        if (!resource.startsWith("vscode-chat-session://local/") || excludeSet.has(resource)) continue;
        let archived = false;
        try { archived = !!s.isArchived?.(); } catch {}
        if (archived && !a.includeArchived) continue;
        const live = chatService.getSession(s.resource);
        if (live?.debugOwner === "AllDe#floatBallTemporary") continue;
        byRes.set(resource, {
          resource,
          title: (typeof s.label === "string" && s.label.trim()) || live?.title || "新对话",
          busy: !!live?.requestInProgress?.get?.(),
          requestCount: live ? live.getRequests().length : undefined,
          updatedAt: s.timing?.lastRequestStarted || s.timing?.created || 0
        });
      }
      for (const [resStr, ref] of heldAiBusRefs) {
        if (excludeSet.has(resStr) || byRes.has(resStr)) continue;
        const m = ref.object;
        if (!m || m.debugOwner === "AllDe#floatBallTemporary") continue;
        byRes.set(resStr, {
          resource: resStr,
          title: m.customTitle || m.title || "AI 新建对话",
          busy: !!m.requestInProgress?.get?.(),
          requestCount: m.getRequests?.()?.length ?? 0,
          updatedAt: Date.now()
        });
      }
      return { sessions: [...byRes.values()].sort((x, y) => (y.updatedAt || 0) - (x.updatedAt || 0)) };
    }

    if (op === "open") {
      const resStr = String(a.sessionResource || "");
      if (!resStr) throw new Error("缺少 sessionResource。");
      const loaded = await acquireSessionModel(resStr);
      if (!loaded?.model) throw new Error("找不到该 Chat 会话。");
      const widget = ChatViewPaneTarget
        ? await widgetService.openSession?.(loaded.model.sessionResource, ChatViewPaneTarget, { revealIfOpened: true })
        : await widgetService.openSession?.(loaded.model.sessionResource);
      try { widget?.focusInput?.(); } catch {}
      return { ok: true, sessionResource: resStr };
    }

    if (op === "read") {
      const resStr = String(a.sessionResource || "");
      if (!resStr) throw new Error("缺少 sessionResource。");
      const loaded = await acquireSessionModel(resStr);
      if (!loaded?.model) throw new Error("找不到该 Chat 会话或会话已删除。");
      const turns = serializeSessionRequests(loaded.model, storage);
      const limit = Math.max(1, Math.min(100, Number(a.limit) || 20));
      return {
        resource: resStr,
        title: loaded.model.customTitle || loaded.model.title || "对话",
        busy: !!loaded.model.requestInProgress?.get?.(),
        turns: turns.slice(-limit)
      };
    }

    if (op === "create") {
      const ref = chatService.startNewLocalSession("panel", {
        canUseTools: true,
        debugOwner: "AllDe#aiBusSession"
      });
      holdSessionRef(ref);
      const resUri = ref.object.sessionResource;
      const resStr = resUri.toString();
      const customTitle = String(a.title || "").trim();
      if (customTitle) {
        try { chatService.setChatSessionTitle(resUri, customTitle.slice(0, 160)); } catch {}
      }
      if (a.workspace && typeof a.workspace === "string") {
        try {
          await commands.executeCommand("allde.chat.webWorkspace", {
            action: "set",
            sessionResource: resStr,
            entry: { kind: "folder", path: a.workspace, name: a.workspace.split(/[\\/]/).pop() || a.workspace }
          });
        } catch {}
      }
      if (a.persona || a.permMode) {
        const patch = {};
        if (a.persona) patch.persona = String(a.persona);
        if (a.permMode) patch.perm = { mode: String(a.permMode) };
        try { await commands.executeCommand("allde.chat.sessionConfig", { op: "set", sessionResource: resStr, patch }); } catch {}
      }
      const explicitModelSpec = a.model !== void 0 && a.model !== null && (typeof a.model === "string" ? a.model.trim() !== "" : Boolean(a.model?.id || a.model?.vendor));
      const chosenModel = explicitModelSpec ? await resolveModelId(a.model) : "";
      if (explicitModelSpec && !chosenModel) {
        const wantLabel = typeof a.model === "string" ? a.model : (a.model?.name || a.model?.id || JSON.stringify(a.model));
        throw new Error(`指定的模型「${wantLabel}」不存在或已下线（未自动切换其他模型）。`);
      }
      if (chosenModel) {
        try { ref.object.inputModel?.setState?.({ selectedModel: { identifier: chosenModel, metadata: lms.lookupLanguageModel(chosenModel) }, mode: { kind: "agent", id: "agent" } }); } catch {}
      } else {
        try { ref.object.inputModel?.setState?.({ mode: { kind: "agent", id: "agent" } }); } catch {}
      }
      if (a.openInUi) {
        try { await widgetService.openSession?.(resUri); } catch {}
      }
      return { ok: true, sessionResource: resStr, title: customTitle || "新对话" };
    }

    if (op === "send") {
      let resStr = String(a.sessionResource || "");
      let createdNew = false;
      if (!resStr || a.createNew === true) {
        const created = await commands.executeCommand("allde.chat.aiBus", {
          op: "create",
          title: a.title,
          workspace: a.workspace,
          persona: a.persona,
          permMode: a.permMode,
          model: a.model,
          openInUi: a.openInUi
        });
        resStr = created.sessionResource;
        createdNew = true;
      }
      const loaded = await acquireSessionModel(resStr);
      if (!loaded?.model) throw new Error(`目标对话不存在或无法加载：${resStr}`);
      const sessionModel = loaded.model;
      if (sessionModel.requestInProgress?.get?.()) {
        throw new Error("目标 Chat 会话正在回复另一条消息，请稍后再发或开启新对话（create_new=true）。");
      }
      const text = String(a.text || "").trim();
      if (!text) throw new Error("发送内容为空。");
      const peerMeta = a.peerMeta && typeof a.peerMeta === "object" ? a.peerMeta : null;
      const msgId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const attachedContext = [];
      if (peerMeta) {
        recordAiPeerTurnMeta(storage, resStr, "", text, peerMeta);
        attachedContext.push({
          kind: "generic",
          id: `${AI_PEER_VAR_PREFIX}${msgId}`,
          name: `来自 AI · ${peerMeta.surfaceLabel || "AI"} · ${peerMeta.name || "AllDe AI"}`,
          value: JSON.stringify(peerMeta)
        });
      }

      const explicitModelSpec = a.model !== void 0 && a.model !== null && (typeof a.model === "string" ? a.model.trim() !== "" : Boolean(a.model?.id || a.model?.vendor));
      let modelId = explicitModelSpec ? await resolveModelId(a.model) : "";
      if (explicitModelSpec && !modelId) {
        const wantLabel = typeof a.model === "string" ? a.model : (a.model?.name || a.model?.id || JSON.stringify(a.model));
        throw new Error(`指定的模型「${wantLabel}」不存在或已下线（未自动切换其他模型）。`);
      }
      if (!modelId) {
        modelId = sessionModel.inputModel?.state?.get?.()?.selectedModel?.identifier || sessionModel.getRequests?.()?.at?.(-1)?.modelId || "";
      }
      if (!modelId && sessionModel.getRequests?.()?.length === 0) {
        for (const id of lms.getLanguageModelIds?.() ?? []) {
          const m = lms.lookupLanguageModel(id);
          if (m && m.isUserSelectable !== false && m.vendor === "allde") { modelId = id; break; }
        }
      }

      const beforeCount = sessionModel.getRequests().length;
      const sent = await chatService.sendRequest(sessionModel.sessionResource, text, {
        ...(modelId ? { userSelectedModelId: modelId } : {}),
        ...(attachedContext.length ? { attachedContext } : {}),
        location: "panel",
        modeInfo: { isBuiltin: true, telemetryModeId: "agent", kind: "agent" },
        parserContext: { mode: "agent" }
      });
      if (!sent || sent.kind === "rejected") {
        throw new Error(sent?.reason || "向目标 Chat 会话发送消息被拒绝。");
      }
      const newReq = sessionModel.getRequests().at(-1);
      if (peerMeta && newReq?.id) {
        recordAiPeerTurnMeta(storage, resStr, newReq.id, text, peerMeta);
      }
      if (a.openInUi) {
        try { await widgetService.openSession?.(sessionModel.sessionResource); } catch {}
      }
      if (a.waitForReply === false) {
        return {
          ok: true,
          delivered: true,
          waited: false,
          createdNew,
          sessionResource: resStr,
          requestId: newReq?.id || ""
        };
      }

      if (sent.data?.responseCompletePromise) {
        await sent.data.responseCompletePromise;
      } else {
        const deadline = Date.now() + (Number(a.timeoutMs) || 10 * 60 * 1000);
        while (Date.now() < deadline) {
          if (!sessionModel.requestInProgress?.get?.() && sessionModel.getRequests().length > beforeCount) break;
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      const finalReq = (newReq?.id && sessionModel.getRequests().find((r) => r.id === newReq.id)) || sessionModel.getRequests().at(-1);
      const reply = extractResponseMarkdown(finalReq);
      const errMsg = finalReq?.response?.result?.errorDetails?.message || "";
      return {
        ok: !errMsg || Boolean(reply),
        delivered: true,
        waited: true,
        createdNew,
        sessionResource: resStr,
        title: sessionModel.customTitle || sessionModel.title || a.title || "对话",
        requestId: finalReq?.id || "",
        reply: reply || (errMsg ? `（目标 AI 回复出错：${errMsg}）` : "（目标 AI 已完成本轮，无正文文本输出）"),
        error: errMsg || undefined
      };
    }

    throw new Error(`未知的 allde.chat.aiBus 操作：${op}`);
  });
}

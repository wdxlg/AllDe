// allde-workbench-bridge.mjs — 工作台渲染端桥接（027-workbench.desktop.main.js 共享模块）
// 1) AllDe 配置变更强制审批模态弹窗（allde.control.confirmModal / allde.control.dismissModal）
// 2) 原生 Chat 会话跨 AI 互通桥接（allde.chat.aiBus：list / read / create / send / markPeer）
// 3) 原生 Chat 与蓝图节点对话中「来自其他 AI 的消息」与人类用户消息的视觉区分徽章渲染（renderAllDeAiPeerRequestBadge）
// 注意：运行在渲染进程（browser / neutral），禁止引入 node:* 模块，样式严格遵循 docs/ui-design-system.md。

const MODAL_STYLE_ID = "allde-control-and-aibus-style";
const AI_PEER_STORAGE_KEY = "allde.aiPeerMessages.v1";
const AI_PEER_VAR_PREFIX = "allde-ai-peer:";

const BRIDGE_CSS = `
/* ===== AllDe 配置修改审批模态弹窗（遵循 --ad-* 设计规范：6/8/12px 圆角、无 --vscode-button-border） ===== */
.oc-ctrl-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  background: rgba(0, 0, 0, 0.52);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
}
.oc-ctrl-modal-card {
  width: min(600px, 92vw);
  max-height: min(82vh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1e1e1e));
  color: var(--vscode-foreground, #cccccc);
  border: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 14%, transparent);
  border-radius: 12px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.46);
  overflow: hidden;
  font-size: 13px;
  line-height: 1.5;
}
.oc-ctrl-modal-head {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
}
.oc-ctrl-modal-icon {
  flex: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--vscode-editorWarning-foreground, #cca700) 16%, transparent);
  color: var(--vscode-editorWarning-foreground, #cca700);
  font-size: 16px;
}
.oc-ctrl-modal-headings {
  flex: 1 1 auto;
  min-width: 0;
}
.oc-ctrl-modal-kicker {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  margin-bottom: 2px;
}
.oc-ctrl-modal-domain {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 6px;
  font-weight: 600;
  color: var(--vscode-textLink-foreground, #3794ff);
  background: color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 14%, transparent);
}
.oc-ctrl-modal-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--vscode-foreground, #e6e6e6);
  word-break: break-word;
}
.oc-ctrl-modal-body {
  padding: 14px 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.oc-ctrl-modal-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 5%, transparent);
  font-size: 12px;
}
.oc-ctrl-modal-meta-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 6px;
  font-weight: 600;
  background: color-mix(in srgb, var(--vscode-button-background, #297aa0) 18%, transparent);
  color: var(--vscode-textLink-foreground, #4daafc);
}
.oc-ctrl-modal-reason {
  padding: 8px 12px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--vscode-editorWarning-foreground, #cca700) 9%, transparent);
  color: var(--vscode-foreground, #cccccc);
  font-size: 12px;
}
.oc-ctrl-diff-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.oc-ctrl-diff-item {
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 9%, transparent);
  background: color-mix(in srgb, var(--vscode-editor-background, #181818) 70%, transparent);
  overflow: hidden;
}
.oc-ctrl-diff-label {
  padding: 6px 12px;
  font-size: 12px;
  font-weight: 600;
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 5%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 7%, transparent);
}
.oc-ctrl-diff-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 6px;
  padding: 8px 12px;
}
.oc-ctrl-diff-col-title {
  font-size: 11px;
  font-weight: 600;
  color: var(--vscode-descriptionForeground, #9d9d9d);
  margin-bottom: 3px;
}
.oc-ctrl-diff-pre {
  margin: 0;
  padding: 7px 9px;
  border-radius: 6px;
  font-family: var(--monaco-monospace-font, Consolas, monospace);
  font-size: 11.5px;
  line-height: 1.45;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 150px;
  overflow-y: auto;
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 4%, transparent);
}
.oc-ctrl-diff-pre.is-before {
  border-left: 3px solid color-mix(in srgb, var(--vscode-errorForeground, #f85149) 65%, transparent);
}
.oc-ctrl-diff-pre.is-after {
  border-left: 3px solid color-mix(in srgb, var(--vscode-charts-green, #3fb950) 75%, transparent);
}
.oc-ctrl-modal-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px 16px;
  border-top: 1px solid color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
}
.oc-ctrl-modal-hint {
  font-size: 11.5px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
.oc-ctrl-modal-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.oc-ctrl-btn {
  height: 30px;
  padding: 0 14px;
  border-radius: 6px;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  border: 1px solid transparent;
  transition: border-color 80ms ease-out, background 80ms ease-out;
}
.oc-ctrl-btn.secondary {
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 8%, transparent);
  color: var(--vscode-foreground, #cccccc);
}
.oc-ctrl-btn.secondary:hover,
.oc-ctrl-btn.secondary:focus-visible {
  border-color: color-mix(in srgb, var(--vscode-foreground, #ffffff) 20%, transparent);
  background: color-mix(in srgb, var(--vscode-foreground, #ffffff) 13%, transparent);
  outline: none;
}
.oc-ctrl-btn.primary {
  background: var(--vscode-button-background, #297aa0);
  color: var(--vscode-button-foreground, #ffffff);
  font-weight: 600;
}
.oc-ctrl-btn.primary:hover,
.oc-ctrl-btn.primary:focus-visible {
  background: var(--vscode-button-hoverBackground, #328bb5);
  outline: none;
}

/* ===== 跨会话 AI 来信徽章与气泡区分（接收方：Chat & 蓝图节点对话） ===== */
.interactive-item-container.interactive-request.oc-ai-peer-request .value > .rendered-markdown,
.interactive-item-container.interactive-request.oc-ai-peer-request .chat-request-bubble {
  border: 1px solid color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 38%, transparent) !important;
  background: color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 10%, var(--vscode-chat-requestBubbleBackground, rgba(128,128,128,0.12))) !important;
  border-radius: 8px !important;
}
.oc-ai-peer-origin-banner {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0 0 6px auto;
  padding: 3px 10px;
  border-radius: 6px;
  font-size: 11.5px;
  line-height: 18px;
  background: color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 14%, transparent);
  color: var(--vscode-textLink-foreground, #3794ff);
  border: 1px solid color-mix(in srgb, var(--vscode-textLink-foreground, #3794ff) 28%, transparent);
  max-width: 100%;
  box-sizing: border-box;
}
.oc-ai-peer-origin-banner .codicon {
  font-size: 13px;
}
.oc-ai-peer-origin-kind {
  font-weight: 700;
  letter-spacing: 0.2px;
}
.oc-ai-peer-origin-who {
  font-weight: 600;
  color: var(--vscode-foreground, #e0e0e0);
}
.oc-ai-peer-origin-sub {
  font-size: 11px;
  color: var(--vscode-descriptionForeground, #9d9d9d);
}
`;

export function ensureAllDeBridgeStyles(doc = globalThis.document) {
  if (!doc || doc.getElementById(MODAL_STYLE_ID)) return;
  const style = doc.createElement("style");
  style.id = MODAL_STYLE_ID;
  style.textContent = BRIDGE_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

function el(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

// ==================== 1. 模态审批弹窗队列 ====================
const modalQueue = [];
let activeModal = null;

function showNextControlModal() {
  if (activeModal || !modalQueue.length) return;
  const doc = globalThis.document;
  if (!doc?.body) {
    const item = modalQueue.shift();
    item?.resolve(null);
    return;
  }
  ensureAllDeBridgeStyles(doc);
  const current = modalQueue.shift();
  const req = current.spec || {};
  const backdrop = el(doc, "div", "oc-ctrl-modal-backdrop");
  backdrop.dataset.promptId = String(req.id || "");
  const card = el(doc, "div", "oc-ctrl-modal-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");

  // Header
  const head = el(doc, "div", "oc-ctrl-modal-head");
  const iconWrap = el(doc, "div", "oc-ctrl-modal-icon");
  const shield = el(doc, "span", "codicon codicon-shield");
  iconWrap.appendChild(shield);
  const headings = el(doc, "div", "oc-ctrl-modal-headings");
  const kicker = el(doc, "div", "oc-ctrl-modal-kicker");
  kicker.append(
    el(doc, "span", "", "AI 请求修改 AllDe 配置"),
    el(doc, "span", "oc-ctrl-modal-domain", req.domainLabel || req.domain || "配置")
  );
  const title = el(doc, "div", "oc-ctrl-modal-title", req.title || "确认配置修改");
  headings.append(kicker, title);
  head.append(iconWrap, headings);

  // Body
  const body = el(doc, "div", "oc-ctrl-modal-body");
  const meta = el(doc, "div", "oc-ctrl-modal-meta");
  const who = req.requester || {};
  const tag = el(doc, "span", "oc-ctrl-modal-meta-tag");
  tag.append(el(doc, "span", "codicon codicon-hubot"), el(doc, "span", "", `${who.surfaceLabel || "AI"} · ${who.name || "AllDe AI"}`));
  meta.appendChild(tag);
  if (who.model) meta.appendChild(el(doc, "span", "", `模型：${who.model}`));
  if (who.sessionId) meta.appendChild(el(doc, "span", "", `会话：${String(who.sessionId).slice(0, 36)}`));
  body.appendChild(meta);

  if (req.reason) {
    body.appendChild(el(doc, "div", "oc-ctrl-modal-reason", `修改说明：${req.reason}`));
  }

  const diffList = el(doc, "div", "oc-ctrl-diff-list");
  for (const ch of Array.isArray(req.changes) ? req.changes : []) {
    const item = el(doc, "div", "oc-ctrl-diff-item");
    item.appendChild(el(doc, "div", "oc-ctrl-diff-label", ch.label || "变更内容"));
    const grid = el(doc, "div", "oc-ctrl-diff-grid");
    if (ch.before !== undefined) {
      const bWrap = el(doc, "div", "");
      bWrap.append(
        el(doc, "div", "oc-ctrl-diff-col-title", "修改前"),
        el(doc, "pre", "oc-ctrl-diff-pre is-before", String(ch.before))
      );
      grid.appendChild(bWrap);
    }
    if (ch.after !== undefined) {
      const aWrap = el(doc, "div", "");
      aWrap.append(
        el(doc, "div", "oc-ctrl-diff-col-title", "修改后"),
        el(doc, "pre", "oc-ctrl-diff-pre is-after", String(ch.after))
      );
      grid.appendChild(aWrap);
    }
    item.appendChild(grid);
    diffList.appendChild(item);
  }
  if (diffList.childElementCount) body.appendChild(diffList);

  // Footer
  const foot = el(doc, "div", "oc-ctrl-modal-foot");
  foot.appendChild(el(doc, "div", "oc-ctrl-modal-hint", "AllDe 安全保护：AI 修改软件规则、人设或全局配置必须经您本人确认"));
  const actions = el(doc, "div", "oc-ctrl-modal-actions");
  const btnDeny = el(doc, "button", "oc-ctrl-btn secondary", "拒绝修改");
  btnDeny.type = "button";
  btnDeny.dataset.action = "deny";
  const btnAllow = el(doc, "button", "oc-ctrl-btn primary", "批准并应用");
  btnAllow.type = "button";
  btnAllow.dataset.action = "approve";
  actions.append(btnDeny, btnAllow);
  foot.appendChild(actions);

  card.append(head, body, foot);
  backdrop.appendChild(card);

  const finish = (approved, reason) => {
    if (!activeModal || activeModal.id !== current.id) return;
    doc.removeEventListener("keydown", onKeyDown, true);
    try { backdrop.remove(); } catch {}
    const done = activeModal;
    activeModal = null;
    done.resolve(approved === null ? null : { approved: approved === true, reason });
    showNextControlModal();
  };

  const onKeyDown = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopPropagation();
      finish(false, "用户按 Esc 拒绝");
    }
  };

  btnDeny.addEventListener("click", () => finish(false, "用户点击拒绝修改"));
  btnAllow.addEventListener("click", () => finish(true, "用户点击批准并应用"));
  doc.addEventListener("keydown", onKeyDown, true);

  activeModal = { id: current.id, promptId: String(req.id || ""), finish, resolve: current.resolve };
  doc.body.appendChild(backdrop);
  setTimeout(() => { try { btnAllow.focus(); } catch {} }, 10);
}

// ==================== 2. AI 来信元数据持久化读写（IStorageService） ====================
function loadPeerStore(storageService) {
  if (!storageService) return {};
  try {
    const raw = storageService.get(AI_PEER_STORAGE_KEY, -1 /* APPLICATION */, "{}");
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function savePeerStore(storageService, map) {
  if (!storageService) return;
  try {
    const entries = Object.entries(map || {});
    const trimmed = entries.length > 800 ? Object.fromEntries(entries.slice(entries.length - 800)) : map;
    storageService.store(AI_PEER_STORAGE_KEY, JSON.stringify(trimmed), -1 /* APPLICATION */, 1 /* MACHINE */);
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

/**
 * 在 Native Chat 与蓝图节点对话中渲染「来自其他 AI 的跨会话消息」顶部身份徽章与专属边框（与人类用户消息明确区分）
 */
export function renderAllDeAiPeerRequestBadge(rowContainer, valueContainer, element, storageService) {
  if (!rowContainer || !valueContainer) return null;
  const old = valueContainer.querySelector?.(".oc-ai-peer-origin-banner");
  if (old) old.remove();
  const meta = resolveAiPeerMetaForRequest(element, storageService);
  rowContainer.classList.toggle("oc-ai-peer-request", Boolean(meta));
  if (!meta) return null;
  const doc = valueContainer.ownerDocument || globalThis.document;
  ensureAllDeBridgeStyles(doc);
  const banner = el(doc, "div", "oc-ai-peer-origin-banner");
  banner.append(
    el(doc, "span", "codicon codicon-hubot"),
    el(doc, "span", "oc-ai-peer-origin-kind", "⇄ 来自 AI"),
    el(doc, "span", "oc-ai-peer-origin-who", `${meta.surfaceLabel || "AI"} · ${meta.name || "AllDe AI"}`),
    el(doc, "span", "oc-ai-peer-origin-sub", meta.model ? `(${meta.model} · 非用户本人)` : "（跨会话 AI 消息 · 非用户本人）")
  );
  valueContainer.prepend(banner);
  return meta;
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
  ILanguageModelsService,
  IStorageService,
  ICommandService
}) {
  if (commandsRegistered || !CommandsRegistry) return;
  commandsRegistered = true;

  let seq = 0;
  CommandsRegistry.registerCommand("allde.control.confirmModal", async (_accessor, spec) => {
    if (!globalThis.document?.body) return null;
    return await new Promise((resolve) => {
      modalQueue.push({ id: ++seq, spec, resolve });
      showNextControlModal();
    });
  });

  CommandsRegistry.registerCommand("allde.control.dismissModal", (_accessor, arg) => {
    const pid = String(arg?.id || "");
    if (!pid) return false;
    if (activeModal && activeModal.promptId === pid) {
      activeModal.finish(null, "settled_elsewhere");
      return true;
    }
    const idx = modalQueue.findIndex((q) => String(q.spec?.id || "") === pid);
    if (idx >= 0) {
      const [removed] = modalQueue.splice(idx, 1);
      removed.resolve(null);
      return true;
    }
    return false;
  });

  CommandsRegistry.registerCommand("allde.chat.aiBus", async (accessor, args) => {
    const a = args && typeof args === "object" ? args : {};
    const op = String(a.op || "list");
    const chatService = accessor.get(IChatService);
    const agentSessions = accessor.get(IAgentSessionsService);
    const widgetService = accessor.get(IChatWidgetService);
    const lms = accessor.get(ILanguageModelsService);
    const storage = accessor.get(IStorageService);
    const commands = accessor.get(ICommandService);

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
      await widgetService.openSession?.(loaded.model.sessionResource);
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
      const chosenModel = await resolveModelId(a.model);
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

      let modelId = await resolveModelId(a.model);
      if (!modelId) {
        modelId = sessionModel.inputModel?.state?.get?.()?.selectedModel?.identifier || "";
      }
      if (!modelId) {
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

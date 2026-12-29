// AllDe maintained module (not a recovered original module).
// Taskbar status circle for native Chat sessions, modelled on 模型助手 TaskbarStatusBadgeIcon:
// red = failed or waiting for input, yellow = running, green = completed and not yet viewed (archived excluded).
// Only states reached during THIS launch count: sessions restored from history stay uncoloured
// until they are created, run or change status while AllDe is running; a restart clears it all.
// Priority red > yellow > green; the circle shows the count of the winning colour.
// Rendered via INativeHostService.setApplicationBadge -> BrowserWindow.setOverlayIcon on Windows.
// Red and green are cleared once the user has actually seen them: the AllDe window is in the
// foreground (document focused) and a visible chat widget shows that conversation. The colour comes
// back as soon as the conversation changes status again or starts/finishes another request.
// The same colour is drawn on the conversation list in every window and on chat editor tabs (the
// page a middle click opens).
import { Disposable, toDisposable } from "./module-0012.mjs";
import { URI } from "./module-0032.mjs";
import { autorun } from "./module-0052.mjs";
import { mainWindow } from "./module-0002.mjs";
import { getWindows, onDidRegisterWindow } from "./module-0075.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { WorkbenchPhase, registerWorkbenchContribution2 } from "./module-0870.mjs";
import { IAgentSessionsService } from "./module-1464.mjs";
import { INativeHostService } from "./module-2591.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { IChatService } from "./module-0972.mjs";
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IHostService } from "./module-1117.mjs";
import { ensureAllDeBridgeStyles } from "./allde-workbench-bridge.mjs";
import { IEditorService } from "./module-0934.mjs";

// ChatSessionStatus: 0 Failed, 1 Completed, 2 InProgress, 3 NeedsInput
import { roundVisible, syncedRoundRead } from "./allde-round-preview.mjs";
var STATUS_FAILED = 0;
var STATUS_COMPLETED = 1;
var STATUS_IN_PROGRESS = 2;
var STATUS_NEEDS_INPUT = 3;

function safeCall(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

var LAUNCH_TIME = Date.now();

function toSessionUri(resource) {
  if (!resource || typeof resource !== "string") return resource;
  if (isSurfaceSessionKey(resource)) return resource;
  return typeof URI?.parse === "function" ? safeCall(() => URI.parse(resource), resource) : resource;
}

function sessionKey(session) {
  return safeCall(() => String(session.resource?.toString?.() ?? session.resource ?? session.id ?? ""), "") || void 0;
}

function activeThisLaunch(session, chatModel) {
  const timing = safeCall(() => session?.timing, void 0) ?? {};
  const modelTiming = safeCall(() => chatModel?.timing, void 0) ?? {};
  return [
    timing.created,
    timing.lastRequestStarted,
    timing.lastRequestEnded,
    modelTiming.created,
    modelTiming.lastRequestStarted,
    modelTiming.lastRequestEnded
  ].some((t) => typeof t === "number" && t >= LAUNCH_TIME);
}

// tracker: Map key -> { live: genuine activity observed since launch }
// Shared by the taskbar circle and the conversation list tint so both always agree.
var SHARED_TRACKER = new Map();

// key -> monotonic activity stamp the user has seen while AllDe is in the foreground
// with the conversation / chat editor page open. Does NOT depend on live ChatModel presence,
// so closing a conversation (which disposes ChatModel) never resurrects a dismissed red/green state.
var SEEN = new Map();
var PERSISTED_READ = new Map();
var BRIDGE_TASK_LISTENERS = globalThis.__ocBridgeTasksListeners ??= new Set();
var RESOLVE_CHAT_MODEL = void 0;
var FOREGROUND_CHECKER = void 0;
var BRIDGE_AWAITING_FOR_SESSION = void 0;
var WIDGET_AWAITING_FOR_SESSION = void 0;
var BLUEPRINT_VIEW_TYPE = "mainThreadWebview-allde.workflows";
var COLLABORATION_VIEW_TYPE = "mainThreadWebview-allde.collaboration";
var BLUEPRINT_SESSION = void 0;
var BLUEPRINT_SYNC_HOOKS = new Set();
var SURFACE_SOURCES = new Map();
var SURFACE_COLOR_PRIO = { red: 4, amber: 3, yellow: 2, green: 1 };

function isBlueprintSessionKey(key) {
  return typeof key === "string" && key.startsWith("allde-blueprint://");
}

function isSurfaceSessionKey(key) {
  return typeof key === "string" && (key.startsWith("allde-blueprint://") || key.startsWith("allde-collab://"));
}

function normalizeMainThreadViewType(viewType) {
  if (typeof viewType !== "string" || !viewType) return "";
  return viewType.startsWith("mainThreadWebview-") ? viewType : `mainThreadWebview-${viewType}`;
}

function isSubagentSessionKey(key, session) {
  if (session?.isSubagentSession === true) return true;
  if (typeof key !== "string" || !key || isSurfaceSessionKey(key)) return false;
  const pathPart = key.split(/[?#]/, 1)[0];
  const queryPart = key.includes("?") ? key.slice(key.indexOf("?") + 1) : "";
  return /(?:^|\/)subagent(?:\/|$)/i.test(pathPart) || /(?:^|&)subagentChatResource=/i.test(queryPart);
}

function canMarkSessionSeen(key) {
  return isSurfaceSessionKey(key) || roundVisible(key);
}

function normalizeSurfaceSession(raw, panelOpen = true) {
  if (!raw || typeof raw !== "object" || typeof raw.resource !== "string" || !isSurfaceSessionKey(raw.resource)) {
    return void 0;
  }
  if (panelOpen === false && raw.status !== STATUS_IN_PROGRESS && raw.status !== STATUS_NEEDS_INPUT) {
    return void 0;
  }
  const t = raw.timing && typeof raw.timing === "object" ? raw.timing : {};
  return {
    resource: raw.resource,
    id: String(raw.id ?? raw.resource),
    label: typeof raw.label === "string" ? raw.label : (raw.resource.startsWith("allde-collab://") ? "团队协作" : "蓝图"),
    phase: typeof raw.phase === "string" ? raw.phase : "",
    status: typeof raw.status === "number" ? raw.status : void 0,
    timing: {
      created: Number(t.created) || 0,
      lastRequestStarted: Number(t.lastRequestStarted) || 0,
      lastRequestEnded: Number(t.lastRequestEnded) || 0
    },
    lastRequestId: typeof raw.lastRequestId === "string" ? raw.lastRequestId : "",
    countInTaskbar: raw.countInTaskbar !== false,
    isSurface: true,
    isBlueprint: raw.resource.startsWith("allde-blueprint://"),
    isCollaboration: raw.resource.startsWith("allde-collab://"),
    isArchived: () => false,
    isRead: () => false,
    setRead: () => {}
  };
}

function normalizeBlueprintSession(payload) {
  if (!payload || typeof payload !== "object") return void 0;
  return normalizeSurfaceSession(payload.session, payload.panelOpen);
}

function getSurfaceSession(resource) {
  if (!resource || typeof resource !== "string") return void 0;
  for (const src of SURFACE_SOURCES.values()) {
    const hit = src.sessions.get(resource);
    if (hit) return hit;
  }
  if (BLUEPRINT_SESSION && sessionKey(BLUEPRINT_SESSION) === resource) return BLUEPRINT_SESSION;
  return void 0;
}

function resolveBindingForViewType(viewType) {
  const vt = normalizeMainThreadViewType(viewType);
  if (!vt) return void 0;
  for (const src of SURFACE_SOURCES.values()) {
    const hit = src.bindings.get(vt);
    if (hit) return hit;
  }
  if (vt === BLUEPRINT_VIEW_TYPE && BLUEPRINT_SESSION) {
    const r = BLUEPRINT_SESSION.resource;
    return { resources: [r], activeResources: [r] };
  }
  return void 0;
}

function setSurfaceStatus(payload) {
  if (!payload || typeof payload !== "object") return;
  const source = typeof payload.source === "string" && payload.source ? payload.source : "blueprint";
  const panelOpen = payload.panelOpen !== false;
  const sessions = new Map();
  for (const raw of Array.isArray(payload.sessions) ? payload.sessions : []) {
    const norm = normalizeSurfaceSession(raw, panelOpen);
    if (!norm) continue;
    sessions.set(norm.resource, norm);
    SESSIONS_BY_KEY.set(norm.resource, norm);
  }
  const bindings = new Map();
  if (payload.bindings && typeof payload.bindings === "object") {
    for (const [rawVt, b] of Object.entries(payload.bindings)) {
      const vt = normalizeMainThreadViewType(rawVt);
      if (!vt || !b || typeof b !== "object") continue;
      const resources = Array.isArray(b.resources) ? b.resources.filter((r) => typeof r === "string" && isSurfaceSessionKey(r)) : [];
      const activeResources = Array.isArray(b.activeResources) ? b.activeResources.filter((r) => typeof r === "string" && isSurfaceSessionKey(r)) : [];
      bindings.set(vt, { resources, activeResources });
    }
  }
  SURFACE_SOURCES.set(source, { sessions, bindings });
  if (source === "blueprint") {
    const mainBind = bindings.get(BLUEPRINT_VIEW_TYPE);
    const primaryRes = mainBind?.activeResources?.[0] || mainBind?.resources?.[0];
    BLUEPRINT_SESSION = primaryRes ? sessions.get(primaryRes) : normalizeBlueprintSession(payload);
    if (BLUEPRINT_SESSION) {
      const k = sessionKey(BLUEPRINT_SESSION);
      if (k) SESSIONS_BY_KEY.set(k, BLUEPRINT_SESSION);
    }
  }
  if (BLUEPRINT_SYNC_HOOKS.size === 0) notifyStateListeners();
  for (const fn of [...BLUEPRINT_SYNC_HOOKS]) safeCall(() => fn(), void 0);
}

function setBlueprintStatus(payload) {
  if (payload && typeof payload === "object" && (Array.isArray(payload.sessions) || (payload.bindings && typeof payload.bindings === "object"))) {
    setSurfaceStatus({ source: "blueprint", ...payload });
    return BLUEPRINT_SESSION;
  }
  const single = normalizeBlueprintSession(payload);
  BLUEPRINT_SESSION = single;
  setSurfaceStatus({
    source: "blueprint",
    panelOpen: payload?.panelOpen !== false,
    sessions: single ? [single] : [],
    bindings: {
      [BLUEPRINT_VIEW_TYPE]: {
        resources: single ? [single.resource] : [],
        activeResources: single ? [single.resource] : []
      }
    }
  });
  return BLUEPRINT_SESSION;
}

safeCall(() => CommandsRegistry.registerCommand("allde.blueprint.syncStatus", (_accessor, payload) => {
  setBlueprintStatus(payload);
}), void 0);
safeCall(() => CommandsRegistry.registerCommand("allde.workbench.syncSurfaceStatus", (_accessor, payload) => {
  setSurfaceStatus(payload);
}), void 0);

function sessionActivityStamp(session, chatModel) {
  const modelTiming = safeCall(() => chatModel?.timing, void 0);
  const sessTiming = safeCall(() => session?.timing, void 0);
  const startedAt = Number(modelTiming?.lastRequestStarted ?? sessTiming?.lastRequestStarted ?? 0) || 0;
  const endedAt = Number(modelTiming?.lastRequestEnded ?? sessTiming?.lastRequestEnded ?? 0) || 0;
  const createdAt = Number(modelTiming?.created ?? sessTiming?.created ?? 0) || 0;
  const reqs = safeCall(() => chatModel?.getRequests?.(), void 0);
  const liveReqCount = Array.isArray(reqs) ? reqs.length : void 0;
  const lastReqId = Array.isArray(reqs) && reqs.length
    ? String(reqs[reqs.length - 1]?.id ?? "")
    : String(session?.lastRequestId ?? "");
  // Use the same message-only timestamps as the index, even during restoration.
  return { startedAt, endedAt, createdAt, liveReqCount, lastReqId };
}

function recordSessionSeen(key, session, chatModel) {
  if (!canMarkSessionSeen(key)) return false;
  if (!key || !session) return false;
  const stamp = sessionActivityStamp(session, chatModel);
  const prev = SEEN.get(key);
  const next = {
    startedAt: Math.max(stamp.startedAt, prev?.startedAt ?? 0),
    endedAt: Math.max(stamp.endedAt, prev?.endedAt ?? 0),
    createdAt: stamp.createdAt || prev?.createdAt || 0,
    reqCount: stamp.liveReqCount !== void 0 ? stamp.liveReqCount : (prev?.reqCount ?? 0),
    lastReqId: stamp.lastReqId || prev?.lastReqId || "",
    seenAt: prev?.seenAt ?? Date.now()
  };
  const changed = !prev ||
    prev.startedAt !== next.startedAt ||
    prev.endedAt !== next.endedAt ||
    prev.reqCount !== next.reqCount ||
    prev.lastReqId !== next.lastReqId;
  if (!prev || changed) {
    next.seenAt = Date.now();
    SEEN.set(key, next);
  }
  return changed;
}

function isSessionSeen(key, session, chatModel) {
  const seen = SEEN.get(key);
  if (!seen) return false;
  const stamp = sessionActivityStamp(session, chatModel);
  if (stamp.lastReqId && seen.lastReqId && stamp.lastReqId !== seen.lastReqId) {
    return false;
  }
  if (stamp.liveReqCount === void 0) {
    // hark-seenfix-20261214: 对话关闭后 ChatModel 已释放，时间改由会话列表索引提供（最后消息时间，通常比
    // 请求开始时间晚），与打开时记下的模型时间不是同一口径。逐项比较会把刚看过的对话又判成未看（关闭后
    // 列表刷新时红/绿又回来）。这里只看有没有比"看过的时候"更晚的活动。
    const act = Math.max(stamp.startedAt, stamp.endedAt);
    const base = Math.max(seen.startedAt, seen.endedAt, seen.seenAt);
    return !(act > base + 2e3);
  }
  if (stamp.liveReqCount !== void 0 && seen.reqCount > 0 && stamp.liveReqCount > seen.reqCount) {
    return false;
  }
  if (stamp.startedAt > 0) {
    if (seen.startedAt > 0 && stamp.startedAt > seen.startedAt) {
      return false;
    }
    if (seen.startedAt === 0 && stamp.startedAt > seen.seenAt) {
      return false;
    }
  }
  if (stamp.endedAt > 0) {
    const baselineEnd = Math.max(seen.endedAt, seen.seenAt);
    if (stamp.endedAt > baselineEnd + 2e3) {
      return false;
    }
  }
  if (stamp.startedAt > seen.startedAt) seen.startedAt = stamp.startedAt;
  if (stamp.endedAt > seen.endedAt) seen.endedAt = stamp.endedAt;
  if (stamp.liveReqCount !== void 0 && seen.reqCount === 0 && stamp.liveReqCount > 0) seen.reqCount = stamp.liveReqCount;
  if (stamp.lastReqId && !seen.lastReqId) seen.lastReqId = stamp.lastReqId;
  return true;
}

function persistSessionReadOnce(key, session, chatModel) {
  if (!canMarkSessionSeen(key)) return false;
  if (!key || !session) return false;
  const stamp = sessionActivityStamp(session, chatModel);
  const token = `${stamp.startedAt}|${stamp.endedAt}|${stamp.lastReqId}`;
  if (PERSISTED_READ.get(key) === token && safeCall(() => session.isRead(), false)) {
    return false;
  }
  PERSISTED_READ.set(key, token);
  queueMicrotask(() => safeCall(() => session.setRead(true), void 0));
  return true;
}

function clearSessionSeenByResource(resource) {
  const key = resource ? sessionKey({ resource }) : void 0;
  if (!key) return;
  SEEN.delete(key);
  PERSISTED_READ.delete(key);
}

function chatResponseHasLivePendingInput(resp) {
  if (!resp || resp.isComplete) return false;
  const parts = resp.response?.value;
  if (Array.isArray(parts)) {
    const hasLiveWait = parts.some((p) => {
      if (!p) return false;
      if (p.kind === "questionCarousel" || p.kind === "confirmation" || p.kind === "planReview") return !p.isUsed;
      if (p.kind === "elicitation2" || p.kind === "elicitation") return p.state?.get?.() === "pending";
      if (p.kind === "toolInvocation") {
        const st = p.state?.get?.()?.type;
        return st === 1 || st === 3 || st === 6;
      }
      return false;
    });
    if (hasLiveWait) return true;
  }
  return Boolean(resp.isPendingConfirmation?.get?.());
}

function resolveEffectiveSessionStatus(session, chatModel) {
  if (globalThis.__ocSourceUpdateActive) return void 0;
  const rawStatus = session?.status;
  if (!chatModel) return rawStatus;
  const reqs = safeCall(() => chatModel.getRequests?.(), void 0);
  if (!Array.isArray(reqs) || reqs.length === 0) return rawStatus;
  const last = reqs[reqs.length - 1];
  const resp = last?.response;
  const modelInProg = Boolean(safeCall(() => chatModel.requestInProgress?.get?.(), false)) || Boolean(last && (!resp || !resp.isComplete));
  if (modelInProg) {
    if (rawStatus === STATUS_NEEDS_INPUT || Boolean(safeCall(() => chatModel.requestNeedsInput?.get?.(), false)) || safeCall(() => chatResponseHasLivePendingInput(resp), false)) {
      return STATUS_NEEDS_INPUT;
    }
    return STATUS_IN_PROGRESS;
  }
  const resMeta = resp?.result?.metadata;
  if (resMeta?.alldeUpdateCheckpoint || resMeta?.alldeUpdateDutyTask || resMeta?.agentCheckpointReason === "update_restart" || resMeta?.alldeChildTurn || resMeta?.alldeChild || resMeta?.isSubagent === true) {
    return void 0;
  }
  if (rawStatus === STATUS_FAILED || rawStatus === STATUS_COMPLETED) {
    return rawStatus;
  }
  if (resp?.isCanceled || resp?.result?.errorDetails?.code === "canceled") {
    return STATUS_COMPLETED;
  }
  if (resp?.result?.errorDetails) {
    return STATUS_FAILED;
  }
  return STATUS_COMPLETED;
}

// Colour of one conversation:
// normal (undefined), green = completed unread, yellow = replying (persistent),
// amber (deep yellow) = waiting for user reply/approval (persistent), red = failed unread.
// Green and red clear immediately whenever AllDe is in the foreground and the conversation is open.
function sessionStateColor(session, tracker = SHARED_TRACKER) {
  if (!session || safeCall(() => session.isArchived(), false)) return void 0;
  const key = sessionKey(session);
  if (!key || isSubagentSessionKey(key, session)) return void 0;
  const chatModel = safeCall(() => RESOLVE_CHAT_MODEL?.(session.resource), void 0);
  const status = resolveEffectiveSessionStatus(session, chatModel);
  const chatModelActive = (() => {
    if (!chatModel) return true;
    const reqs = safeCall(() => chatModel.getRequests?.(), []) ?? [];
    const last = Array.isArray(reqs) && reqs.length ? reqs[reqs.length - 1] : void 0;
    const inProg = Boolean(safeCall(() => chatModel.requestInProgress?.get?.(), false));
    return inProg || Boolean(last && (!last.response || !last.response.isComplete));
  })();
  const needsInput = chatModelActive && (
    status === STATUS_NEEDS_INPUT ||
    safeCall(() => Boolean(chatModel?.requestNeedsInput?.get?.()), false) ||
    safeCall(() => {
      const reqs = chatModel?.getRequests?.();
      const last = Array.isArray(reqs) && reqs.length ? reqs[reqs.length - 1] : void 0;
      return chatResponseHasLivePendingInput(last?.response);
    }, false) ||
    safeCall(() => WIDGET_AWAITING_FOR_SESSION?.(key) === true, false) ||
    safeCall(() => BRIDGE_AWAITING_FOR_SESSION?.(key, chatModel) === true, false)
  );
  const inProgress = !needsInput && (chatModel ? chatModelActive && status === STATUS_IN_PROGRESS : status === STATUS_IN_PROGRESS);
  if (tracker) {
    let entry = tracker.get(key);
    if (!entry) {
      entry = { live: needsInput || inProgress };
      tracker.set(key, entry);
    }
    // Restoring an old terminal status is not a new completion.
    if (!entry.live && (needsInput || inProgress || activeThisLaunch(session, chatModel))) entry.live = true;
    if (!entry.live) return void 0;
  }
  if (needsInput) {
    SEEN.delete(key);
    PERSISTED_READ.delete(key);
    return "amber";
  }
  if (inProgress) {
    SEEN.delete(key);
    PERSISTED_READ.delete(key);
    return "yellow";
  }
  if (syncedRoundRead(session) === true) return void 0;
  const visibleInForeground = canMarkSessionSeen(key) && safeCall(() => FOREGROUND_CHECKER?.(key) === true, false);
  if (status === STATUS_FAILED || status === STATUS_COMPLETED) {
    if (visibleInForeground) {
      recordSessionSeen(key, session, chatModel);
      if (status === STATUS_COMPLETED) {
        persistSessionReadOnce(key, session, chatModel);
      }
      return void 0;
    }
    if (isSessionSeen(key, session, chatModel)) {
      return void 0;
    }
    SEEN.delete(key);
    PERSISTED_READ.delete(key);
  }
  if (status === STATUS_FAILED) {
    return "red";
  }
  if (status === STATUS_COMPLETED) {
    if (safeCall(() => session.isRead(), false)) return void 0;
    return "green";
  }
  return void 0;
}

function countChatSessionStates(sessions, tracker = SHARED_TRACKER, colorKeys) {
  let red = 0, amber = 0, yellow = 0, green = 0;
  for (const session of sessions ?? []) {
    const chatModel = safeCall(() => RESOLVE_CHAT_MODEL?.(session.resource), void 0);
    const effStatus = resolveEffectiveSessionStatus(session, chatModel);
    const color = sessionStateColor(session, tracker);
    colorKeys?.push(`${sessionKey(session)}=${color ?? ""}:${effStatus ?? session.status ?? ""}`);
    if (color === "red") red++;
    else if (color === "amber") amber++;
    else if (color === "yellow") yellow++;
    else if (color === "green") green++;
  }
  return { red, amber, yellow, green };
}

// ---- Drawing the colour in every window ----
// Listeners (chat editor inputs) that redraw their tab label when colours change.
var STATE_LISTENERS = globalThis.__ocSessionStateListeners ??= new Set();
var SESSIONS_BY_KEY = new Map();
var lastColorsKey = "";
function notifyStateListeners() {
  for (const fn of [...STATE_LISTENERS]) safeCall(() => fn(), void 0);
}
// Conversation list tint (read by agentSessionsViewer renderElement via the global hook). The row
// remembers its session key so the periodic pass below can correct it without a list re-render.
globalThis.__ocSessionStateColor = (session, element) => safeCall(() => {
  const key = sessionKey(session);
  if (key) SESSIONS_BY_KEY.set(key, session);
  if (element) {
    if (key) element.dataset.ocSessionKey = key;
    else delete element.dataset.ocSessionKey;
    installListTintStyle(element.ownerDocument);
  }
  return sessionStateColor(session);
}, void 0);
// Chat editor tab (the page a middle click opens): colour for a session resource.
var resolveSessionByResource = void 0;
function sessionOrLiveFallback(resource) {
  if (!resource) return void 0;
  const resKey = safeCall(() => String(resource?.toString?.() ?? resource), "");
  const surf = resKey ? getSurfaceSession(resKey) : void 0;
  if (surf) return surf;
  const existing = resolveSessionByResource?.(resource);
  if (existing) return existing;
  const chatModel = safeCall(() => RESOLVE_CHAT_MODEL?.(resource), void 0);
  if (!chatModel) return void 0;
  return {
    resource,
    status: resolveEffectiveSessionStatus(void 0, chatModel),
    timing: chatModel.timing,
    isArchived: () => false,
    isRead: () => false
  };
}
globalThis.__ocSessionStateColorForResource = (resource) => safeCall(() => {
  const session = sessionOrLiveFallback(resource);
  return session ? sessionStateColor(session) : void 0;
}, void 0);
globalThis.__ocSessionIsRunningForResource = (resource) => safeCall(() => {
  const session = sessionOrLiveFallback(resource);
  if (!session || safeCall(() => session.isArchived(), false)) return false;
  if (sessionStateColor(session) === "amber") return false;
  const chatModel = safeCall(() => RESOLVE_CHAT_MODEL?.(resource), void 0);
  return resolveEffectiveSessionStatus(session, chatModel) === STATUS_IN_PROGRESS;
}, false);
globalThis.__ocSurfaceStateColor = (viewType) => safeCall(() => {
  const b = resolveBindingForViewType(viewType);
  if (!b || !Array.isArray(b.resources)) return void 0;
  let bestColor = void 0, bestRank = 0;
  for (const res of b.resources) {
    const sess = getSurfaceSession(res);
    if (!sess) continue;
    const c = sessionStateColor(sess);
    const rank = c ? (SURFACE_COLOR_PRIO[c] || 0) : 0;
    if (rank > bestRank) {
      bestRank = rank;
      bestColor = c;
    }
  }
  return bestColor;
}, void 0);
globalThis.__ocSurfaceIsRunning = (viewType) => safeCall(() => {
  const b = resolveBindingForViewType(viewType);
  if (!b || !Array.isArray(b.resources)) return false;
  if (globalThis.__ocSurfaceStateColor(viewType) === "amber") return false;
  for (const res of b.resources) {
    const sess = getSurfaceSession(res);
    if (!sess || safeCall(() => sess.isArchived(), false)) continue;
    if (resolveEffectiveSessionStatus(sess, void 0) === STATUS_IN_PROGRESS) return true;
  }
  return false;
}, false);
globalThis.__ocBlueprintStateColor = () => globalThis.__ocSurfaceStateColor(BLUEPRINT_VIEW_TYPE);
globalThis.__ocBlueprintIsRunning = () => globalThis.__ocSurfaceIsRunning(BLUEPRINT_VIEW_TYPE);
function forEachDocument(fn) {
  safeCall(() => {
    for (const { window: win } of getWindows()) safeCall(() => fn(win.document), void 0);
  }, void 0);
}
function refreshRenderedRows() {
  forEachDocument((doc) => {
    for (const row of doc.querySelectorAll(".agent-session-item[data-oc-session-key]")) {
      const session = SESSIONS_BY_KEY.get(row.dataset.ocSessionKey);
      const color = session ? safeCall(() => sessionStateColor(session), void 0) : void 0;
      for (const c of ["red", "amber", "yellow", "green"]) {
        const want = color === c;
        if (row.classList.contains(`oc-session-state-${c}`) !== want) row.classList.toggle(`oc-session-state-${c}`, want);
      }
      if (typeof row.__ocSyncStatusIcon === "function") {
        safeCall(() => row.__ocSyncStatusIcon(color), void 0);
      }
    }
  });
}
var LIST_TINT_CSS = `
.agent-session-item.oc-session-state-red, .agent-session-item.oc-session-state-amber, .agent-session-item.oc-session-state-yellow, .agent-session-item.oc-session-state-green { position: relative; }
.agent-session-item.oc-session-state-red::before, .agent-session-item.oc-session-state-amber::before, .agent-session-item.oc-session-state-yellow::before, .agent-session-item.oc-session-state-green::before {
  content: ""; position: absolute; left: 1px; top: 22%; bottom: 22%; width: 2px; border-radius: 2px; background: var(--oc-state-color); pointer-events: none;
}
.agent-sessions-viewer .monaco-list-row.selected .agent-session-item::before,
.agent-sessions-viewer .monaco-list-row:not(.selected) .agent-session-item:is(.oc-session-state-yellow, .oc-session-state-amber)::before {
  display: none;
}
.agent-session-item.oc-session-state-red { --oc-state-color: #f14c4c; }
.agent-session-item.oc-session-state-amber { --oc-state-color: #e68214; }
.agent-session-item.oc-session-state-yellow { --oc-state-color: #e2b93d; }
.agent-session-item.oc-session-state-green { --oc-state-color: #3fb950; }
.agent-session-item:is(.oc-session-state-red, .oc-session-state-amber, .oc-session-state-yellow, .oc-session-state-green) .agent-session-icon,
.agent-session-item:is(.oc-session-state-red, .oc-session-state-amber, .oc-session-state-yellow, .oc-session-state-green) .agent-session-icon > :is(.codicon, .monaco-pixel-spinner),
.monaco-list:focus .monaco-list-row.selected .agent-session-item:is(.oc-session-state-red, .oc-session-state-amber, .oc-session-state-yellow, .oc-session-state-green) .agent-session-icon > :is(.codicon, .monaco-pixel-spinner) {
  color: var(--oc-state-color) !important;
}
.agent-session-item:not(.oc-session-state-red):not(.oc-session-state-amber):not(.oc-session-state-green) .agent-session-icon > .monaco-pixel-spinner:not(.monaco-pixel-spinner-ring),
.monaco-list:focus .monaco-list-row.selected .agent-session-item:not(.oc-session-state-red):not(.oc-session-state-amber):not(.oc-session-state-green) .agent-session-icon > .monaco-pixel-spinner:not(.monaco-pixel-spinner-ring) {
  color: #e2b93d !important;
}
.agent-session-item:not(.oc-session-state-red):not(.oc-session-state-yellow):not(.oc-session-state-green) .agent-session-icon > .monaco-pixel-spinner.monaco-pixel-spinner-ring,
.monaco-list:focus .monaco-list-row.selected .agent-session-item:not(.oc-session-state-red):not(.oc-session-state-yellow):not(.oc-session-state-green) .agent-session-icon > .monaco-pixel-spinner.monaco-pixel-spinner-ring {
  color: #e68214 !important;
}
.agent-session-item.oc-session-state-green .agent-session-title { font-weight: 600; }
.monaco-icon-label.oc-session-state-red { --oc-state-color: #f14c4c; }
.monaco-icon-label.oc-session-state-amber { --oc-state-color: #e68214; }
.monaco-icon-label.oc-session-state-yellow { --oc-state-color: #e2b93d; }
.monaco-icon-label.oc-session-state-green { --oc-state-color: #3fb950; }
.monaco-icon-label.oc-session-state-red:not(.tab-label):not(.single-tab) .label-name::before, .monaco-icon-label.oc-session-state-amber:not(.tab-label):not(.single-tab) .label-name::before, .monaco-icon-label.oc-session-state-yellow:not(.tab-label):not(.single-tab) .label-name::before, .monaco-icon-label.oc-session-state-green:not(.tab-label):not(.single-tab) .label-name::before {
  content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 5px; border-radius: 50%; vertical-align: middle; background: var(--oc-state-color);
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-running),
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label:has(.single-tab.oc-session-running) { --oc-tab-state-color: #e2b93d; }
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-state-red),
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label:has(.single-tab.oc-session-state-red) { --oc-tab-state-color: #f14c4c; }
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-state-amber),
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label:has(.single-tab.oc-session-state-amber) { --oc-tab-state-color: #e68214; }
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-state-yellow),
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label:has(.single-tab.oc-session-state-yellow) { --oc-tab-state-color: #e2b93d; }
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-state-green),
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label:has(.single-tab.oc-session-state-green) { --oc-tab-state-color: #3fb950; }
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:not(.active):not(.selected):has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 8%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 15%, transparent) 100%) !important;
  box-shadow: inset 0 -2px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 65%, transparent) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:not(.active):not(.selected):hover:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 13%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 22%, transparent) 100%) !important;
  box-shadow: inset 0 -2px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 80%, transparent) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.selected:not(.active):has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) {
  --tab-border-top-color: var(--oc-tab-state-color) !important;
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 14%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 10%, transparent) 100%) !important;
  box-shadow: inset 0 -2px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 85%, transparent) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.active:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) {
  --tab-border-top-color: var(--oc-tab-state-color) !important;
  --tab-border-bottom-color: transparent !important;
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 20%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 8%, transparent) 100%) !important;
  box-shadow: inset 0 2px 0 0 var(--oc-tab-state-color) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.active:hover:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 24%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 11%, transparent) 100%) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.active.tab-border-top:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-border-top-container {
  background-color: var(--oc-tab-state-color) !important;
  height: 2px !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.active.tab-border-bottom:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-border-bottom-container {
  display: none !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor .tabs-container > .tab:not(.active):not(.selected):has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-fill {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 9%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 15%, transparent) 100%) !important;
  box-shadow: inset 0 -1.5px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 65%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--oc-tab-state-color) 22%, transparent) !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor .tabs-container > .tab:not(.active):not(.selected):hover:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-fill {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 13%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 21%, transparent) 100%) !important;
  box-shadow: inset 0 -1.5px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 82%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--oc-tab-state-color) 32%, transparent) !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor .tabs-container > .tab.selected:not(.active):has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-fill {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 14%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 10%, transparent) 100%) !important;
  box-shadow: inset 0 -1.5px 0 0 color-mix(in srgb, var(--oc-tab-state-color) 82%, transparent), inset 0 0 0 1px color-mix(in srgb, var(--oc-tab-state-color) 28%, transparent) !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor .tabs-container > .tab.active:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-fill {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 19%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 8%, transparent) 100%) !important;
  box-shadow: inset 0 1.5px 0 0 var(--oc-tab-state-color), inset 0 0 0 1px color-mix(in srgb, var(--oc-tab-state-color) 28%, transparent), 0 2px 6px rgba(0, 0, 0, 0.2) !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor .tabs-container > .tab.active:hover:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running) > .tab-fill {
  background-image: linear-gradient(180deg, color-mix(in srgb, var(--oc-tab-state-color) 23%, transparent) 0%, color-mix(in srgb, var(--oc-tab-state-color) 11%, transparent) 100%) !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:is(.sizing-fit:not(.sticky-compact):not(.sticky-shrink), :has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running)):hover > .tab-actions,
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:is(.sizing-fit:not(.sticky-compact):not(.sticky-shrink), :has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running)) > .tab-actions:focus-within {
  background: transparent !important;
  background-color: transparent !important;
}
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:is(.sizing-fit:not(.sticky-compact):not(.sticky-shrink), :has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running)):hover > .tab-actions::before,
.modern-ui-tabs.monaco-workbench:not(:is(.hc-black, .hc-light)) .part.editor > .content .editor-group-container > .title .tabs-container > .tab:is(.sizing-fit:not(.sticky-compact):not(.sticky-shrink), :has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green, > .tab-label.oc-session-running)) > .tab-actions:focus-within::before {
  display: none !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-state-red, > .tab-label.oc-session-state-amber, > .tab-label.oc-session-state-yellow, > .tab-label.oc-session-state-green) > .tab-label::before {
  color: var(--oc-tab-state-color) !important;
}
.monaco-icon-label.codicon-loading,
.monaco-icon-label.codicon-loading.codicon-modifier-spin,
.monaco-icon-label.oc-session-running {
  animation: none !important;
}
.monaco-icon-label.codicon-loading::before,
.monaco-icon-label.codicon-loading.codicon-modifier-spin::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-running) > .tab-label::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-running::before {
  display: inline-block;
  width: 16px !important;
  height: 16px !important;
  line-height: 16px !important;
  padding: 0 !important;
  margin-left: 2px;
  margin-right: 4px;
  align-self: center;
  text-align: center;
  animation: codicon-spin 1.25s linear infinite !important;
  transform-origin: center center !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab:has(> .tab-label.oc-session-running) > .tab-label::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-running::before {
  color: var(--oc-tab-state-color, #e2b93d) !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-state-red::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-state-amber::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-state-yellow::before,
.monaco-workbench .part.editor > .content .editor-group-container > .title.single-tab .title-label .single-tab.oc-session-state-green::before {
  color: var(--oc-tab-state-color) !important;
}
.monaco-workbench:not(.modern-ui-tabs) .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) {
  width: fit-content !important;
  min-width: 120px !important;
  max-width: 240px !important;
  flex: 0 0 auto !important;
}
.modern-ui-tabs.monaco-workbench .part.editor .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) {
  width: fit-content !important;
  min-width: 120px !important;
  max-width: 240px !important;
  flex: 0 0 auto !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) > .tab-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) > .tab-label > .monaco-icon-label-container {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden !important;
  text-overflow: ellipsis !important;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) > .tab-label > .monaco-icon-label-container > .monaco-icon-name-container,
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) > .tab-label > .monaco-icon-label-container > .monaco-icon-name-container > .label-name {
  overflow: hidden;
  text-overflow: ellipsis;
}
.monaco-workbench .part.editor > .content .editor-group-container > .title .tabs-container > .tab.sizing-fit:not(.sticky-compact):not(.sticky-shrink) > .tab-actions {
  flex-shrink: 0;
}
`;
const REPLY_TASK_CACHE_KEY = "allde.chat.replyTaskCache.v3";
const LEGACY_REPLY_TASK_CACHE_KEYS = ["allde.chat.replyTaskCache.v1", "allde.chat.replyTaskCache.v2"];
const REPLY_TASK_CACHE_MAX = 300;

function normalizeReplyTaskTitle(title) {
  const s = String(title || "").replace(/\s+/g, " ").trim().toLowerCase();
  return s === "当前任务" ? "" : s;
}

function ownerRequestIdForTask(task, requestOrder) {
  const ids = Array.isArray(task?.chatRequestIds) ? task.chatRequestIds.filter((id) => typeof id === "string" && id) : [];
  if (!ids.length) return "";
  if (requestOrder instanceof Map && requestOrder.size > 0) {
    let bestId = "";
    let bestRank = -1;
    for (const id of ids) {
      const rank = requestOrder.get(id);
      if (rank !== void 0 && rank >= bestRank) {
        bestRank = rank;
        bestId = id;
      }
    }
    if (bestId) return bestId;
  }
  return ids[ids.length - 1];
}

function selectReplyTasksForTurn({ sessKey, requestId, snapTasks, replyArchive, cache, requestOrder }) {
  if (!requestId) return { list: [], cacheMutated: false };
  const cleanSessKey = typeof sessKey === "string" ? sessKey : "";
  const reqMap = requestOrder instanceof Map ? requestOrder : new Map();
  const liveAll = (Array.isArray(snapTasks) ? snapTasks : []).filter((t) => t && !String(t.id || "").startsWith("live:") && Array.isArray(t.todos) && t.todos.length > 0 && Array.isArray(t.chatRequestIds) && t.chatRequestIds.length > 0);
  const archAll = (Array.isArray(replyArchive) ? replyArchive : []).filter((t) => t && Array.isArray(t.todos) && t.todos.length > 0 && Array.isArray(t.chatRequestIds) && t.chatRequestIds.length > 0);

  // Authoritative owner map across live + archive tasks: each card id (and same-conversation card title / supersededBy / forkedFrom)
  // belongs to at most ONE latest request in the conversation.
  const allAuth = [...archAll, ...liveAll];
  const byIdWinner = /* @__PURE__ */ new Map();
  for (const t of allAuth) {
    const ownerReq = ownerRequestIdForTask(t, reqMap);
    if (!ownerReq) continue;
    byIdWinner.set(t.id, { task: t, ownerReq, isLive: liveAll.includes(t) });
  }

  const isSameConv = (t) => {
    if (!t) return false;
    if (cleanSessKey && t.chatSessionKey) return t.chatSessionKey === cleanSessKey;
    const ownerReq = ownerRequestIdForTask(t, reqMap);
    return Boolean(ownerReq && (ownerReq === requestId || reqMap.has(ownerReq)));
  };

  const rankOfReq = (rId, fallbackAt = 0) => {
    if (reqMap.has(rId)) return 1e9 + reqMap.get(rId);
    const cAt = Number(cache?.[rId]?.at ?? fallbackAt ?? 0);
    return cAt > 0 ? cAt : 0;
  };

  const convCandidates = [];
  for (const { task, ownerReq, isLive } of byIdWinner.values()) {
    if (isSameConv(task)) {
      convCandidates.push({ task, ownerReq, rank: rankOfReq(ownerReq, task.updatedAt ?? task.createdAt), isAuth: true, isLive });
    }
  }
  if (cache && typeof cache === "object") {
    for (const [cReqId, entry] of Object.entries(cache)) {
      const cTasks = Array.isArray(entry?.tasks) ? entry.tasks : entry?.task ? [entry.task] : [];
      for (const ct of cTasks) {
        if (!ct?.id || byIdWinner.has(ct.id)) continue;
        const sameSess = cleanSessKey ? (ct.chatSessionKey ? ct.chatSessionKey === cleanSessKey : reqMap.has(cReqId)) : cReqId === requestId;
        if (!sameSess) continue;
        convCandidates.push({ task: ct, ownerReq: cReqId, rank: rankOfReq(cReqId, entry?.at), isAuth: false, isLive: false });
      }
    }
  }

  const supersededIds = /* @__PURE__ */ new Set();
  const titleWinner = /* @__PURE__ */ new Map();
  const betterCandidate = (cand, cur) => {
    if (!cur) return true;
    if (cand.rank !== cur.rank) return cand.rank > cur.rank;
    if (cand.isAuth !== cur.isAuth) return cand.isAuth;
    const cSeq = Number(cand.task.revision ?? 0) - Number(cur.task.revision ?? 0);
    if (cSeq !== 0 && cand.task.id === cur.task.id) return cSeq > 0;
    const tDiff = Number(cand.task.createdAt ?? 0) - Number(cur.task.createdAt ?? 0);
    if (tDiff !== 0) return tDiff > 0;
    return Number(cand.task.updatedAt ?? 0) >= Number(cur.task.updatedAt ?? 0);
  };

  for (const cand of convCandidates) {
    const forkedId = cand.task.forkedFrom?.taskId;
    if (forkedId && forkedId !== cand.task.id) supersededIds.add(forkedId);
    if (cand.task.supersededBy && byIdWinner.has(cand.task.supersededBy)) {
      const sup = byIdWinner.get(cand.task.supersededBy);
      if (sup && isSameConv(sup.task)) supersededIds.add(cand.task.id);
    }
    const normT = normalizeReplyTaskTitle(cand.task.title);
    if (normT) {
      const prev = titleWinner.get(normT);
      if (betterCandidate(cand, prev)) {
        if (prev && prev.task.id !== cand.task.id) supersededIds.add(prev.task.id);
        titleWinner.set(normT, cand);
      } else if (prev && prev.task.id !== cand.task.id) {
        supersededIds.add(cand.task.id);
      }
    }
  }

  let cacheMutated = false;
  if (cache && typeof cache === "object") {
    for (const [cReqId, entry] of Object.entries(cache)) {
      const cTasks = Array.isArray(entry?.tasks) ? entry.tasks : entry?.task ? [entry.task] : [];
      if (!cTasks.length) continue;
      const kept = cTasks.filter((ct) => {
        if (!ct?.id) return false;
        const authWin = byIdWinner.get(ct.id);
        if (authWin && authWin.ownerReq !== cReqId) return false;
        const sameSess = cleanSessKey ? (ct.chatSessionKey ? ct.chatSessionKey === cleanSessKey : reqMap.has(cReqId)) : false;
        if (sameSess) {
          if (supersededIds.has(ct.id)) return false;
          const normT = normalizeReplyTaskTitle(ct.title);
          const tWin = normT ? titleWinner.get(normT) : void 0;
          if (tWin && (tWin.ownerReq !== cReqId || tWin.task.id !== ct.id)) return false;
        }
        return ownerRequestIdForTask(ct, reqMap) === cReqId || (!Array.isArray(ct.chatRequestIds) || ct.chatRequestIds.includes(cReqId));
      });
      if (kept.length !== cTasks.length) {
        cacheMutated = true;
        if (kept.length) {
          cache[cReqId] = { tasks: kept, sig: JSON.stringify(kept), at: entry?.at ?? Date.now() };
        } else {
          delete cache[cReqId];
        }
      }
    }
  }

  const byId = /* @__PURE__ */ new Map();
  const cachedEntry = cache?.[requestId];
  const cachedList = Array.isArray(cachedEntry?.tasks) ? cachedEntry.tasks : cachedEntry?.task ? [cachedEntry.task] : [];
  for (const t of cachedList) {
    if (!t?.id || supersededIds.has(t.id)) continue;
    const authWin = byIdWinner.get(t.id);
    if (authWin && authWin.ownerReq !== requestId) continue;
    const normT = normalizeReplyTaskTitle(t.title);
    const tWin = normT ? titleWinner.get(normT) : void 0;
    if (tWin && (tWin.ownerReq !== requestId || tWin.task.id !== t.id)) continue;
    byId.set(t.id, t);
  }
  const seenAuthIds = /* @__PURE__ */ new Set();
  for (const t of [...archAll, ...liveAll]) {
    if (!t?.id || supersededIds.has(t.id)) continue;
    const authWin = byIdWinner.get(t.id);
    if (!authWin || authWin.ownerReq !== requestId) continue;
    const normT = normalizeReplyTaskTitle(t.title);
    const tWin = normT ? titleWinner.get(normT) : void 0;
    if (tWin && isSameConv(t) && (tWin.ownerReq !== requestId || tWin.task.id !== t.id)) continue;
    byId.set(t.id, { ...t, chatRequestIds: [requestId] });
    seenAuthIds.add(t.id);
  }
  const ordered = [...byId.values()].sort((a, b) => Number(a.createdAt ?? 0) - Number(b.createdAt ?? 0));
  const list = !Array.isArray(snapTasks)
    ? ordered
    : ordered.map((t) => seenAuthIds.has(t.id) || ["completed", "cancelled", "cleared", "blocked", "interrupted"].includes(t.state) ? t : { ...t, state: "interrupted" });
  return { list, seenAuthCount: seenAuthIds.size, cacheMutated };
}

function installListTintStyle(doc = mainWindow.document) {
  safeCall(() => {
    if (!doc) return;
    ensureAllDeBridgeStyles(doc);
    if (doc.getElementById("oc-session-state-tint")) return;
    const style = doc.createElement("style");
    style.id = "oc-session-state-tint";
    style.textContent = LIST_TINT_CSS;
    doc.head.appendChild(style);
  }, void 0);
}
installListTintStyle();
forEachDocument((doc) => installListTintStyle(doc));
safeCall(() => onDidRegisterWindow(({ window: win }) => installListTintStyle(win.document)), void 0);

function selectBadge(counts) {
  if (counts.red > 0) return { color: "red", count: counts.red };
  if (counts.amber > 0) return { color: "amber", count: counts.amber };
  if (counts.yellow > 0) return { color: "yellow", count: counts.yellow };
  if (counts.green > 0) return { color: "green", count: counts.green };
  return void 0;
}

function describeBadge(counts) {
  const parts = [];
  if (counts.red) parts.push(`${counts.red} 个对话出错`);
  if (counts.amber) parts.push(`${counts.amber} 个对话等待回复`);
  if (counts.yellow) parts.push(`${counts.yellow} 个对话正在进行`);
  if (counts.green) parts.push(`${counts.green} 个对话已完成`);
  return "AllDe：" + parts.join("，");
}

// ---- Pixel renderer ported 1:1 from 模型助手 TaskbarStatusBadgeIcon.RenderOverlayBitmap ----
// Signed-distance anti-aliased circle + rim and stroke-vector digits (no font), drawn at the exact
// taskbar overlay pixel size (SM_CXSMICON for the window DPI) so Windows never rescales it.
var BADGE_RGB = { red: [255, 76, 70], amber: [236, 130, 18], yellow: [255, 214, 42], green: [52, 218, 98] };
var RIM_RGB = [16, 18, 22];
var INK_RGB = [12, 14, 18];
function gLine(x1, y1, x2, y2) { return { arc: false, a: x1, b: y1, c: x2, d: y2 }; }
function gArc(cx, cy, r, start, sweep) { return { arc: true, a: cx, b: cy, c: r, d: start, e: sweep }; }
function glyph(widthRatio, scale, ...prims) { return { widthRatio, scale, prims }; }
var GLYPHS = {
  "0": glyph(0.58, 1.0, gArc(0.29, 0.29, 0.29, 180, 180), gLine(0.58, 0.29, 0.58, 0.71), gArc(0.29, 0.71, 0.29, 0, 180), gLine(0.00, 0.71, 0.00, 0.29)),
  "1": glyph(0.34, 1.0, gLine(0.02, 0.20, 0.26, 0.00), gLine(0.26, 0.00, 0.26, 1.00)),
  "2": glyph(0.58, 1.0, gArc(0.29, 0.28, 0.28, 195, 200), gLine(0.53, 0.43, 0.02, 1.00), gLine(0.02, 1.00, 0.58, 1.00)),
  "3": glyph(0.56, 1.0, gArc(0.27, 0.24, 0.24, 205, 240), gLine(0.18, 0.48, 0.28, 0.48), gArc(0.28, 0.74, 0.26, 270, 245)),
  "4": glyph(0.60, 1.0, gLine(0.42, 0.00, 0.00, 0.68), gLine(0.00, 0.68, 0.60, 0.68), gLine(0.42, 0.00, 0.42, 1.00)),
  "5": glyph(0.56, 1.0, gLine(0.52, 0.00, 0.06, 0.00), gLine(0.06, 0.00, 0.04, 0.44), gArc(0.28, 0.71, 0.28, 235, 250)),
  "6": glyph(0.58, 1.0, gArc(0.31, 0.28, 0.26, 195, 145), gLine(0.05, 0.22, 0.01, 0.72), gArc(0.29, 0.72, 0.28, 0, 360)),
  "7": glyph(0.56, 1.0, gLine(0.00, 0.00, 0.56, 0.00), gLine(0.56, 0.00, 0.18, 1.00)),
  "8": glyph(0.58, 1.0, gArc(0.29, 0.24, 0.24, 0, 360), gArc(0.29, 0.74, 0.26, 0, 360)),
  "9": glyph(0.58, 1.0, gArc(0.29, 0.28, 0.28, 0, 360), gLine(0.57, 0.28, 0.53, 0.78), gArc(0.27, 0.72, 0.26, 15, 145)),
  "+": glyph(0.48, 0.62, gLine(0.24, 0.08, 0.24, 0.92), gLine(0.00, 0.50, 0.48, 0.50))
};
function clampOverlaySize(size) { return size < 16 ? 16 : size > 64 ? 64 : size; }
// Standard Windows DPI overlay icon sizes (100%..300%); current monitor's exact DPR size is always added dynamically.
var OVERLAY_FRAME_SIZES = [16, 20, 24, 28, 32, 36, 40, 48];
function overlayPixelSize() {
  const dpr = safeCall(() => mainWindow.devicePixelRatio, 1) || 1;
  return clampOverlaySize(Math.round(16 * dpr));
}
function coverage(sd) { const v = sd + 0.5; return v <= 0 ? 0 : v >= 1 ? 1 : v; }
function clampByte(v) { const r = Math.round(v); return r <= 0 ? 0 : r >= 255 ? 255 : r; }
function normalizeDegrees(deg) { const m = deg % 360; return m < 0 ? m + 360 : m; }
function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
  const c1 = vx * wx + vy * wy;
  if (c1 <= 0) return Math.hypot(px - ax, py - ay);
  const c2 = vx * vx + vy * vy;
  if (c2 <= c1) return Math.hypot(px - bx, py - by);
  const t = c1 / c2;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}
function pointArcDistance(px, py, cx, cy, r, startDeg, sweepDeg) {
  const dx = px - cx, dy = py - cy;
  const ang = Math.atan2(dy, dx) * (180 / Math.PI);
  const within = sweepDeg >= 0 ? normalizeDegrees(ang - startDeg) <= sweepDeg : normalizeDegrees(startDeg - ang) <= -sweepDeg;
  if (within) return Math.abs(Math.hypot(dx, dy) - r);
  const r1 = startDeg * (Math.PI / 180), r2 = (startDeg + sweepDeg) * (Math.PI / 180);
  const d1 = Math.hypot(px - (cx + r * Math.cos(r1)), py - (cy + r * Math.sin(r1)));
  const d2 = Math.hypot(px - (cx + r * Math.cos(r2)), py - (cy + r * Math.sin(r2)));
  return d1 < d2 ? d1 : d2;
}
function renderOverlayPixels(selection, size) {
  const side = clampOverlaySize(size);
  const out = new Uint8ClampedArray(side * side * 4);
  const fill = BADGE_RGB[selection.color];
  const text = selection.count > 99 ? "99+" : String(selection.count);
  const cx = side * 0.5, cy = side * 0.5;
  const outerR = side * 0.5 - 0.35;
  const rim = Math.max(1.0, side * 0.068);
  const innerR = outerR - rim;
  const n = text.length;
  let high, strokeW, gap;
  if (n === 1) { high = Math.round(side * 0.44); strokeW = Math.max(1.80, side * 0.125); gap = 0; }
  else if (n === 2) { high = Math.round(side * 0.35); strokeW = Math.max(1.55, side * 0.102); gap = strokeW * 0.38; }
  else { high = Math.max(4.0, Math.round(side * 0.26)); strokeW = Math.max(1.25, side * 0.080); gap = strokeW * 0.24; }
  const specs = [];
  let inkWidth = gap * Math.max(0, n - 1);
  for (const ch of text) { const spec = GLYPHS[ch] ?? GLYPHS["0"]; specs.push(spec); inkWidth += spec.widthRatio * spec.scale * high + strokeW; }
  const top0 = Math.round(cy - high * 0.5 - strokeW * 0.5) + strokeW * 0.5;
  let left = cx - inkWidth * 0.5 + strokeW * 0.5;
  const prims = [];
  for (const spec of specs) {
    const gh = high * spec.scale, drop = (high - gh) * 0.5;
    for (const s of spec.prims) {
      if (!s.arc) prims.push(gLine(left + s.a * gh, top0 + drop + s.b * gh, left + s.c * gh, top0 + drop + s.d * gh));
      else prims.push(gArc(left + s.a * gh, top0 + drop + s.b * gh, s.c * gh, s.d, s.e));
    }
    left += spec.widthRatio * gh + strokeW + gap;
  }
  const halfStroke = strokeW * 0.5;
  for (let y = 0; y < side; y++) {
    const py = y + 0.5;
    for (let x = 0; x < side; x++) {
      const px = x + 0.5;
      const dCenter = Math.hypot(px - cx, py - cy);
      const aOuter = coverage(outerR - dCenter);
      if (aOuter <= 0) continue;
      const aInner = coverage(innerR - dCenter);
      let minDist = Number.MAX_VALUE;
      for (const s of prims) {
        const dist = s.arc ? pointArcDistance(px, py, s.a, s.b, s.c, s.d, s.e) : pointSegmentDistance(px, py, s.a, s.b, s.c, s.d);
        if (dist < minDist) minDist = dist;
      }
      const aDigit = coverage(halfStroke - minDist) * aInner;
      const i = (y * side + x) * 4;
      for (let k = 0; k < 3; k++) {
        const bg = RIM_RGB[k] + (fill[k] - RIM_RGB[k]) * aInner;
        out[i + k] = clampByte(bg + (INK_RGB[k] - bg) * aDigit);
      }
      out[i + 3] = clampByte(aOuter * 255);
    }
  }
  return { side, pixels: out };
}

var BADGE_ICON_CACHE = /* @__PURE__ */ new Map();
function renderBadgeIcon(selection, size) {
  const side = clampOverlaySize(size);
  const label = selection.count > 99 ? "99+" : String(selection.count);
  const cacheKey = `${selection.color}:${label}@${side}`;
  const hit = BADGE_ICON_CACHE.get(cacheKey);
  if (hit) return hit;
  const { pixels } = renderOverlayPixels(selection, side);
  const canvas = mainWindow.document.createElement("canvas");
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext("2d");
  if (!ctx) return void 0;
  ctx.putImageData(new ImageData(pixels, side, side), 0, 0);
  const url = canvas.toDataURL("image/png");
  if (BADGE_ICON_CACHE.size >= 256) {
    const it = BADGE_ICON_CACHE.keys();
    for (let i = 0; i < 64; i++) { const k = it.next().value; if (k === void 0) break; BADGE_ICON_CACHE.delete(k); }
  }
  BADGE_ICON_CACHE.set(cacheKey, url);
  return url;
}

var AllDeChatTaskbarBadge = class extends Disposable {
  constructor(agentSessionsService, nativeHostService, chatWidgetService, chatService, commandService, hostService, editorService) {
    super();
    this._agentSessionsService = agentSessionsService;
    this._nativeHostService = nativeHostService;
    this._chatWidgetService = chatWidgetService;
    this._chatService = chatService;
    this._commandService = commandService;
    this._hostService = hostService;
    this._editorService = editorService;
    this._lastKey = "none";
    this._timer = void 0;
    this._tracker = SHARED_TRACKER;
    this._size = overlayPixelSize();
    this._boundWidgets = new WeakSet();
    this._boundModels = new WeakSet();
    this._focusedWindows = new WeakSet();
    this._bridgeSnapshot = { tasks: [] };
    this._bridgeInFlight = false;
    this._lastBridgeFetchAt = 0;
    this._lastBridgeDigest = "";
    const model = safeCall(() => agentSessionsService.model, void 0);
    if (!model) return;
    resolveSessionByResource = (resource) => {
      const k = resource ? sessionKey({ resource }) : void 0;
      const surf = k ? getSurfaceSession(k) : void 0;
      if (surf) return surf;
      return safeCall(() => agentSessionsService.getSession(toSessionUri(resource)), void 0);
    };
    RESOLVE_CHAT_MODEL = (resource) => {
      if (!resource) return void 0;
      if (typeof resource === "string" && isSurfaceSessionKey(resource)) return void 0;
      return safeCall(() => this._chatService?.getSession(toSessionUri(resource)), void 0);
    };
    FOREGROUND_CHECKER = (key) => this._isConversationVisibleInForeground(key);
    BRIDGE_AWAITING_FOR_SESSION = (key, chatModel) => this._isBridgeAwaitingForSession(key, chatModel);
    WIDGET_AWAITING_FOR_SESSION = (key) => this._isWidgetCarouselWaiting(key);
    globalThis.__ocIsSessionVisibleInForeground = (resource) => {
      const k = resource ? sessionKey({ resource }) : void 0;
      return k ? this._isConversationVisibleInForeground(k) : false;
    };
    globalThis.__ocClearSessionSeen = (resource) => {
      clearSessionSeenByResource(resource);
      this._schedule(true);
    };
    globalThis.__ocRefreshSessionStateColors = () => this._schedule(true);
    this._settledReplyRequests = new Set();
    globalThis.__ocRefreshBridgeTasksNow = (force = true) => { void this._refreshBridgeTasks(force); };
    globalThis.__ocBridgeTasksForTurn = (sessKey, requestId, agentLabel, isLatestActive) => this._matchBridgeTaskForTurn(sessKey, requestId, agentLabel, isLatestActive);
    globalThis.__ocBridgeTaskListForTurn = (sessKey, requestId) => this._matchBridgeTaskListForTurn(sessKey, requestId);
    globalThis.__ocSettleCompletedReplyTask = (requestId, succeeded) => {
      if (globalThis.__ocSourceUpdateActive === true) return;
      if (!requestId || typeof requestId !== "string" || this._settledReplyRequests.has(requestId)) return;
      this._settledReplyRequests.add(requestId);
      if (this._settledReplyRequests.size > 512) this._settledReplyRequests.delete(this._settledReplyRequests.values().next().value);
      Promise.resolve(this._commandService?.executeCommand?.("allde.bridge.settleChatTurn", { requestId, succeeded: succeeded !== false })).then(() => this._refreshBridgeTasks(true), () => {});
    };
    this._register(model.onDidChangeSessions(() => this._schedule()));
    // Seeing a conversation: window comes to the front, a chat widget switches conversation or shows.
    const watchWindow = (win) => {
      if (safeCall(() => win.document.hasFocus(), false)) this._focusedWindows.add(win);
      const onFocus = () => {
        this._focusedWindows.add(win);
        this._markSeen();
        this._schedule(true);
      };
      const onBlur = () => {
        queueMicrotask(() => {
          if (!safeCall(() => win.document.hasFocus(), false)) this._focusedWindows.delete(win);
          this._schedule(true);
        });
      };
      const onVis = () => this._schedule(true);
      safeCall(() => win.addEventListener("focus", onFocus), void 0);
      safeCall(() => win.addEventListener("blur", onBlur), void 0);
      safeCall(() => win.document.addEventListener("visibilitychange", onVis), void 0);
      this._register(toDisposable(() => {
        safeCall(() => win.removeEventListener("focus", onFocus), void 0);
        safeCall(() => win.removeEventListener("blur", onBlur), void 0);
        safeCall(() => win.document.removeEventListener("visibilitychange", onVis), void 0);
      }));
    };
    safeCall(() => { for (const { window: win } of getWindows()) watchWindow(win); }, void 0);
    safeCall(() => this._register(onDidRegisterWindow(({ window: win }) => watchWindow(win))), void 0);
    safeCall(() => {
      for (const w of chatWidgetService.getAllWidgets?.() ?? []) this._bindWidget(w);
    }, void 0);
    safeCall(() => this._register(chatWidgetService.onDidAddWidget((w) => {
      this._bindWidget(w);
      this._schedule(true);
    })), void 0);
    for (const ev of ["onDidChangeFocusedSession", "onDidChangeFocusedWidget"]) {
      safeCall(() => this._register(chatWidgetService?.[ev]?.(() => {
        this._markSeen();
        this._schedule(true);
      })), void 0);
    }
    safeCall(() => this._register(hostService?.onDidChangeFocus?.(() => {
      this._markSeen();
      this._schedule(true);
    })), void 0);
    safeCall(() => this._register(editorService?.onDidActiveEditorChange?.(() => {
      this._markSeen();
      this._schedule(true);
    })), void 0);
    safeCall(() => this._register(editorService?.onDidVisibleEditorsChange?.(() => {
      this._markSeen();
      this._schedule(true);
    })), void 0);
    const onBlueprintSync = () => {
      this._markSeen();
      this._schedule(true);
    };
    BLUEPRINT_SYNC_HOOKS.add(onBlueprintSync);
    this._register(toDisposable(() => BLUEPRINT_SYNC_HOOKS.delete(onBlueprintSync)));
    safeCall(() => this._register(chatService?.onDidSubmitRequest?.((e) => {
      const res = e?.chatSessionResource ?? e?.sessionResource ?? e;
      clearSessionSeenByResource(res);
    })), void 0);
    for (const ev of ["onDidSubmitRequest", "onDidDisposeSession", "onDidCreateModel"]) {
      safeCall(() => this._register(chatService?.[ev]?.(() => {
        void this._refreshBridgeTasks(true);
        this._schedule(true);
      })), void 0);
    }
    // Re-render at the new native size when the window moves to a monitor with another DPI.
    const watchDpr = () => {
      const query = safeCall(() => mainWindow.matchMedia(`(resolution: ${mainWindow.devicePixelRatio}dppx)`), void 0);
      if (!query) return;
      const onChange = () => { query.removeEventListener("change", onChange); this._schedule(); watchDpr(); };
      query.addEventListener("change", onChange);
      this._dprDispose = () => query.removeEventListener("change", onChange);
    };
    watchDpr();
    this._register(toDisposable(() => this._dprDispose?.()));
    // Fallback for state changes that do not raise an event (cheap: cached keys).
    const interval = mainWindow.setInterval(() => {
      void this._refreshBridgeTasks(false);
      this._schedule();
    }, 3e3);
    this._register(toDisposable(() => mainWindow.clearInterval(interval)));
    this._register(toDisposable(() => {
      if (this._timer !== void 0) mainWindow.clearTimeout(this._timer);
      if (this._replyTaskSaveTimer !== void 0) {
        mainWindow.clearTimeout(this._replyTaskSaveTimer);
        this._replyTaskSaveTimer = void 0;
        this._flushReplyTaskCacheNow();
      }
      if (this._lastKey !== "none") this._apply(void 0);
    }));
    void this._refreshBridgeTasks(true);
    void Promise.resolve(this._commandService?.executeCommand?.("allde.blueprint.getStatus"))
      .then((snap) => { if (snap && typeof snap === "object") setBlueprintStatus(snap); })
      .catch(() => {});
    void Promise.resolve(this._commandService?.executeCommand?.("allde.collaboration.getStatus"))
      .then((snap) => { if (snap && typeof snap === "object") setSurfaceStatus({ source: "collaboration", ...snap }); })
      .catch(() => {});
    this._schedule(true);
  }
  static {
    this.ID = "workbench.contrib.alldeChatTaskbarBadge";
  }
  _bindWidget(w) {
    if (!w || this._boundWidgets.has(w)) return;
    this._boundWidgets.add(w);
    for (const ev of ["onDidChangeViewModel", "onDidShow", "onDidHide", "onDidFocus"]) {
      safeCall(() => {
        if (typeof w[ev] === "function") {
          this._register(w[ev](() => {
            this._markSeen();
            this._schedule(true);
          }));
        }
      }, void 0);
    }
  }
  _bindChatModel(resource) {
    if (!resource || !this._chatService) return;
    const m = safeCall(() => this._chatService.getSession(resource), void 0);
    if (!m || this._boundModels.has(m)) return;
    this._boundModels.add(m);
    safeCall(() => {
      let lastSig = "";
      const computeModelSig = () => {
        const reqs = safeCall(() => m.getRequests?.(), []) ?? [];
        const len = Array.isArray(reqs) ? reqs.length : 0;
        const last = len ? reqs[len - 1] : void 0;
        const st = last?.response?.stateT?.value ?? (last?.response?.isComplete ? 1 : 0);
        const inProg = Boolean(safeCall(() => m.requestInProgress?.get?.(), false));
        const needsInput = Boolean(safeCall(() => m.requestNeedsInput?.get?.(), false));
        return `${len}:${last?.id || ""}:${st}:${inProg ? 1 : 0}:${needsInput ? 1 : 0}`;
      };
      lastSig = computeModelSig();
      if (typeof m.onDidChange === "function") {
        this._register(m.onDidChange(() => {
          // Skip high-frequency streaming token chunks; autorun + state-transition signature handle real transitions.
          const sig = computeModelSig();
          if (sig === lastSig) return;
          lastSig = sig;
          this._captureForegroundSeenForResource(resource, m);
          this._schedule(false);
        }));
      }
      this._register(autorun((reader) => {
        m.requestInProgress?.read?.(reader);
        m.hasActiveRequest?.read?.(reader);
        m.requestNeedsInput?.read?.(reader);
        const lastReq = m.lastRequestObs?.read?.(reader);
        lastReq?.response?.isComplete?.read?.(reader);
        lastReq?.response?.isInProgress?.read?.(reader);
        lastSig = computeModelSig();
        this._captureForegroundSeenForResource(resource, m);
        this._schedule(false);
      }));
    }, void 0);
  }
  _captureForegroundSeenForResource(resource, chatModel) {
    const key = resource ? sessionKey({ resource }) : void 0;
    if (!key || !this._isConversationVisibleInForeground(key)) return false;
    const session = safeCall(() => this._agentSessionsService.getSession(resource), void 0);
    if (!session) return false;
    const model = chatModel ?? safeCall(() => this._chatService?.getSession(resource), void 0);
    const effectiveStatus = resolveEffectiveSessionStatus(session, model);
    if (effectiveStatus !== STATUS_FAILED && effectiveStatus !== STATUS_COMPLETED) return false;
    let changed = recordSessionSeen(key, session, model);
    if (effectiveStatus === STATUS_COMPLETED && persistSessionReadOnce(key, session, model)) {
      changed = true;
    }
    return changed;
  }
  _isElementActuallyVisible(dom) {
    if (!dom || !dom.isConnected) return false;
    return safeCall(() => {
      if (dom.style?.display === "none" || dom.style?.visibility === "hidden") return false;
      if (typeof dom.offsetWidth === "number" && typeof dom.offsetHeight === "number") {
        if (!(dom.offsetWidth > 8 && dom.offsetHeight > 8)) return false;
      } else {
        const r = dom.getBoundingClientRect();
        if (!(r.width > 8 && r.height > 8)) return false;
      }
      const cs = dom.ownerDocument?.defaultView?.getComputedStyle?.(dom);
      return !cs || (cs.display !== "none" && cs.visibility !== "hidden");
    }, false);
  }
  _isWindowInForeground(doc) {
    if (!doc || safeCall(() => doc.visibilityState === "hidden", true)) return false;
    if (safeCall(() => doc.hasFocus(), false)) return true;
    const win = doc.defaultView;
    if (win && this._focusedWindows.has(win)) return true;
    return Boolean(win === mainWindow && safeCall(() => this._hostService?.hasFocus === true, false));
  }
  _isWidgetActuallyVisible(widget) {
    if (!widget || !safeCall(() => widget.visible, false)) return false;
    return this._isElementActuallyVisible(widget.domNode);
  }
  _isWidgetCarouselWaiting(key) {
    if (!key) return false;
    if (this._passWaitingWidgetKeys) return this._passWaitingWidgetKeys.has(key);
    for (const widget of safeCall(() => this._chatWidgetService.getAllWidgets(), []) ?? []) {
      const res = safeCall(() => widget?.viewModel?.sessionResource, void 0);
      if (!res || sessionKey({ resource: res }) !== key) continue;
      const wModel = safeCall(() => widget?.viewModel?.model, void 0) ?? safeCall(() => RESOLVE_CHAT_MODEL?.(res), void 0);
      if (wModel) {
        const wReqs = safeCall(() => wModel.getRequests?.(), []) ?? [];
        const wLast = Array.isArray(wReqs) && wReqs.length ? wReqs[wReqs.length - 1] : void 0;
        const wInProg = Boolean(safeCall(() => wModel.requestInProgress?.get?.(), false));
        if (!wInProg && (!wLast || wLast.response?.isComplete)) return false;
      }
      const dom = widget?.domNode;
      if (!dom || !dom.isConnected) continue;
      for (const el of dom.querySelectorAll(".chat-question-carousel-container:not(.chat-question-carousel-used), .chat-tool-confirmation-carousel-container")) {
        if (!el || el.childElementCount === 0 || el.style.display === "none" || el.classList.contains("hidden") || el.classList.contains("oc-qa-receipt") || el.classList.contains("oc-qa-answered")) continue;
        if (el.querySelector(".chat-question-carousel-summary, .oc-qa-receipt")) continue;
        if (el.offsetWidth > 4 && el.offsetHeight > 4) return true;
      }
    }
    return false;
  }
  _collectPassWidgetState() {
    const fgKeys = new Set();
    const fgResources = new Map();
    const waitingWidgetKeys = new Set();
    for (const widget of safeCall(() => this._chatWidgetService.getAllWidgets(), []) ?? []) {
      const resource = safeCall(() => widget?.viewModel?.sessionResource, void 0);
      if (!resource) continue;
      const key = sessionKey({ resource });
      if (!key) continue;
      if (this._isWidgetActuallyVisible(widget)) {
        const doc = safeCall(() => widget.domNode?.ownerDocument, void 0);
        if (this._isWindowInForeground(doc)) {
          fgKeys.add(key);
          fgResources.set(key, resource);
        }
      }
      const wModel = safeCall(() => widget?.viewModel?.model, void 0) ?? safeCall(() => RESOLVE_CHAT_MODEL?.(resource), void 0);
      let mayWait = true;
      if (wModel) {
        const wReqs = safeCall(() => wModel.getRequests?.(), []) ?? [];
        const wLast = Array.isArray(wReqs) && wReqs.length ? wReqs[wReqs.length - 1] : void 0;
        const wInProg = Boolean(safeCall(() => wModel.requestInProgress?.get?.(), false));
        if (!wInProg && (!wLast || wLast.response?.isComplete)) mayWait = false;
      }
      if (mayWait && widget?.domNode?.isConnected) {
        for (const el of widget.domNode.querySelectorAll(".chat-question-carousel-container:not(.chat-question-carousel-used), .chat-tool-confirmation-carousel-container")) {
          if (!el || el.childElementCount === 0 || el.style.display === "none" || el.classList.contains("hidden") || el.classList.contains("oc-qa-receipt") || el.classList.contains("oc-qa-answered")) continue;
          if (el.querySelector(".chat-question-carousel-summary, .oc-qa-receipt")) continue;
          if (el.offsetWidth > 4 && el.offsetHeight > 4) {
            waitingWidgetKeys.add(key);
            break;
          }
        }
      }
    }
    for (const pane of safeCall(() => this._editorService?.visibleEditorPanes, []) ?? []) {
      const resource = safeCall(() => pane?.input?.sessionResource, void 0);
      if (resource) {
        const container = safeCall(() => pane?.getContainer?.() ?? pane?.widget?.domNode, void 0);
        if (this._isElementActuallyVisible(container) && this._isWindowInForeground(container?.ownerDocument)) {
          const key = sessionKey({ resource });
          if (key) {
            fgKeys.add(key);
            if (!fgResources.has(key)) fgResources.set(key, resource);
          }
        }
      }
      const vt = safeCall(() => pane?.input?.viewType, void 0);
      if (vt) {
        const binding = resolveBindingForViewType(vt);
        if (binding && Array.isArray(binding.activeResources) && binding.activeResources.length) {
          const container = safeCall(() => pane?.getContainer?.(), void 0);
          if (this._isElementActuallyVisible(container) && this._isWindowInForeground(container?.ownerDocument)) {
            for (const resKey of binding.activeResources) fgKeys.add(resKey);
          }
        }
      }
    }
    return { fgKeys, fgResources, waitingWidgetKeys };
  }
  _isSurfaceSessionVisibleInForeground(key) {
    if (!key) return false;
    for (const pane of safeCall(() => this._editorService?.visibleEditorPanes, []) ?? []) {
      const vt = safeCall(() => pane?.input?.viewType, void 0);
      if (!vt) continue;
      const binding = resolveBindingForViewType(vt);
      if (!binding || !Array.isArray(binding.activeResources) || !binding.activeResources.includes(key)) continue;
      const container = safeCall(() => pane?.getContainer?.(), void 0);
      if (!this._isElementActuallyVisible(container)) continue;
      if (this._isWindowInForeground(container?.ownerDocument)) return true;
    }
    return false;
  }
  _isConversationVisibleInForeground(key) {
    if (!key) return false;
    if (this._passForegroundKeys) return this._passForegroundKeys.has(key);
    if (isSurfaceSessionKey(key)) {
      return this._isSurfaceSessionVisibleInForeground(key);
    }
    for (const widget of safeCall(() => this._chatWidgetService.getAllWidgets(), []) ?? []) {
      if (!this._isWidgetActuallyVisible(widget)) continue;
      const doc = safeCall(() => widget.domNode?.ownerDocument, void 0);
      if (!this._isWindowInForeground(doc)) continue;
      const res = safeCall(() => widget.viewModel?.sessionResource, void 0);
      if (res && sessionKey({ resource: res }) === key) return true;
    }
    for (const pane of safeCall(() => this._editorService?.visibleEditorPanes, []) ?? []) {
      const res = safeCall(() => pane?.input?.sessionResource, void 0);
      if (!res || sessionKey({ resource: res }) !== key) continue;
      const container = safeCall(() => pane?.getContainer?.() ?? pane?.widget?.domNode, void 0);
      if (!this._isElementActuallyVisible(container)) continue;
      if (this._isWindowInForeground(container?.ownerDocument)) return true;
    }
    return false;
  }
  _taskMatchesSession(task, key, chatModel, onlyActiveTurn = false) {
    if (!task || typeof task !== "object") return false;
    if (onlyActiveTurn && chatModel) {
      const reqs = safeCall(() => chatModel.getRequests?.(), []) ?? [];
      const lastReq = Array.isArray(reqs) && reqs.length ? reqs[reqs.length - 1] : void 0;
      const inProg = Boolean(safeCall(() => chatModel.requestInProgress?.get?.(), false));
      const active = inProg || Boolean(lastReq && (!lastReq.response || !lastReq.response.isComplete));
      if (!active) return false;
      if (task.chatSessionKey && task.chatSessionKey === key) return true;
      if (Array.isArray(task.chatRequestIds) && task.chatRequestIds.length && lastReq?.id) {
        const reqOrder = new Map(reqs.map((r, i) => [r?.id, i]));
        return ownerRequestIdForTask(task, reqOrder) === lastReq.id;
      }
      return false;
    }
    if (task.chatSessionKey && task.chatSessionKey === key) return true;
    if (Array.isArray(task.chatRequestIds) && task.chatRequestIds.length && chatModel) {
      const reqs = safeCall(() => chatModel.getRequests?.(), []) ?? [];
      const reqOrder = new Map(reqs.map((r, i) => [r?.id, i]));
      const ownerReq = ownerRequestIdForTask(task, reqOrder);
      if (ownerReq && reqOrder.has(ownerReq)) return true;
    }
    return false;
  }
  _isBridgeAwaitingForSession(key, chatModel) {
    const tasks = this._bridgeSnapshot?.tasks;
    if (!Array.isArray(tasks) || !tasks.length) return false;
    for (const task of tasks) {
      if (!task || (task.id && String(task.id).startsWith("live:"))) continue;
      if (task.displayDeleted || task.supersededAt) continue;
      if (task.state === "completed" || task.state === "cancelled" || task.state === "blocked" || task.state === "interrupted") continue;
      const hasRealPending = Array.isArray(task.questions) ? task.questions.some((q) => q?.status === "pending") : task.state === "awaiting_user";
      if (!hasRealPending) continue;
      if (!chatModel) {
        const updatedAt = Number(task.updatedAt ?? task.createdAt ?? 0);
        if (updatedAt > 0 && Date.now() - updatedAt > 30 * 60 * 1e3) continue;
      }
      if (this._taskMatchesSession(task, key, chatModel, true)) return true;
    }
    return false;
  }
  _matchBridgeTaskForTurn(sessKey, requestId, _agentLabel, _isLatestActive) {
    return this._matchBridgeTaskListForTurn(sessKey, requestId).at(-1);
  }
  // 按需多卡：一次回复关联的全部任务卡（新开的、接手的）按出现顺序返回。live 快照里已不再显示的旧卡
  // （例如新任务开始后被标记 superseded 的已完成卡）从本地缓存补回，回复里的记录不会丢。
  _matchBridgeTaskListForTurn(sessKey, requestId) {
    if (!requestId) return [];
    const snapTasks = this._bridgeSnapshot?.tasks;
    const replyArchive = this._bridgeSnapshot?.replyArchive;
    const cache = this._loadReplyTaskCache();
    const chatModel = sessKey ? safeCall(() => RESOLVE_CHAT_MODEL?.(sessKey), void 0) : void 0;
    const reqs = safeCall(() => chatModel?.getRequests?.(), []) ?? [];
    const requestOrder = new Map((Array.isArray(reqs) ? reqs : []).map((r, idx) => [r?.id, idx]));
    const { list, seenAuthCount, cacheMutated } = selectReplyTasksForTurn({
      sessKey,
      requestId,
      snapTasks,
      replyArchive,
      cache,
      requestOrder
    });
    if (seenAuthCount > 0) {
      this._rememberReplyTasks(requestId, sessKey, list);
    } else if (cacheMutated) {
      this._scheduleSaveReplyTaskCache();
    }
    return list;
  }
  _scheduleSaveReplyTaskCache() {
    if (this._replyTaskSaveTimer !== void 0) return;
    this._replyTaskSaveTimer = mainWindow.setTimeout(() => {
      this._replyTaskSaveTimer = void 0;
      this._flushReplyTaskCacheNow();
    }, 1500);
  }
  _flushReplyTaskCacheNow() {
    if (!this._replyTaskCache) return;
    safeCall(() => mainWindow.localStorage.setItem(REPLY_TASK_CACHE_KEY, JSON.stringify(this._replyTaskCache)), void 0);
  }
  _loadReplyTaskCache() {
    if (this._replyTaskCache) return this._replyTaskCache;
    let parsed = {};
    safeCall(() => {
      for (const legacyKey of LEGACY_REPLY_TASK_CACHE_KEYS) {
        mainWindow.localStorage.removeItem(legacyKey);
      }
      const raw = mainWindow.localStorage.getItem(REPLY_TASK_CACHE_KEY);
      const obj = raw ? JSON.parse(raw) : void 0;
      if (obj && typeof obj === "object") parsed = obj;
    }, void 0);
    this._replyTaskCache = parsed;
    return parsed;
  }
  _rememberReplyTasks(requestId, sessKey, tasks) {
    if (!requestId || !Array.isArray(tasks)) return;
    const slims = tasks.filter((task) => task?.id).map((task) => ({
      id: task.id,
      title: task.title,
      state: task.state,
      revision: task.revision,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      chatSessionKey: task.chatSessionKey ?? sessKey,
      chatRequestIds: [requestId],
      ...(task.forkedFrom?.taskId ? { forkedFrom: { taskId: task.forkedFrom.taskId } } : {}),
      ...(task.supersededBy ? { supersededBy: task.supersededBy } : {}),
      todos: (task.todos ?? []).map((td) => ({
        id: td?.id, title: td?.title, status: td?.status,
        startedAt: td?.startedAt, completedAt: td?.completedAt
      })),
      questions: (task.questions ?? []).filter((q) => q?.status === "pending").map((q) => ({ status: q.status, question: q.question }))
    }));
    const cache = this._loadReplyTaskCache();
    let changed = false;
    const claimedIds = new Set(slims.map((s) => s.id));
    const claimedTitles = new Set(slims.map((s) => normalizeReplyTaskTitle(s.title)).filter(Boolean));
    for (const [otherReqId, entry] of Object.entries(cache)) {
      if (otherReqId === requestId) continue;
      const otherTasks = Array.isArray(entry?.tasks) ? entry.tasks : entry?.task ? [entry.task] : [];
      const kept = otherTasks.filter((ot) => {
        if (!ot?.id) return false;
        if (claimedIds.has(ot.id)) return false;
        if (sessKey && ot.chatSessionKey === sessKey) {
          const otTitle = normalizeReplyTaskTitle(ot.title);
          if (otTitle && claimedTitles.has(otTitle)) return false;
        }
        return true;
      });
      if (kept.length !== otherTasks.length) {
        changed = true;
        if (kept.length) cache[otherReqId] = { tasks: kept, sig: JSON.stringify(kept), at: entry?.at ?? Date.now() };
        else delete cache[otherReqId];
      }
    }
    if (!slims.length) {
      if (cache[requestId]) {
        delete cache[requestId];
        changed = true;
      }
      if (changed) this._scheduleSaveReplyTaskCache();
      return;
    }
    const prev = cache[requestId];
    const sig = JSON.stringify(slims);
    if (!changed && prev && prev.sig === sig) return;
    cache[requestId] = { tasks: slims, sig, at: Date.now() };
    const keys = Object.keys(cache);
    if (keys.length > REPLY_TASK_CACHE_MAX) {
      keys.sort((a, b) => (cache[a]?.at ?? 0) - (cache[b]?.at ?? 0));
      for (const k of keys.slice(0, keys.length - REPLY_TASK_CACHE_MAX)) delete cache[k];
    }
    this._scheduleSaveReplyTaskCache();
  }
  async _refreshBridgeTasks(force) {
    if (!this._commandService) return;
    if (this._bridgeInFlight) {
      if (force) this._bridgePendingForce = true;
      return;
    }
    const now = Date.now();
    const docHidden = safeCall(() => mainWindow.document.visibilityState === "hidden", false);
    const hasActive = !force && !docHidden && safeCall(() => this._agentSessionsService.model.sessions.some((s) => s.status === STATUS_IN_PROGRESS || s.status === STATUS_NEEDS_INPUT), false);
    const minGap = force ? 0 : docHidden ? 20000 : hasActive ? 2500 : 8000;
    if (now - this._lastBridgeFetchAt < minGap) return;
    this._bridgeInFlight = true;
    this._lastBridgeFetchAt = now;
    try {
      let snap;
      const lastRev = typeof this._lastBridgeTaskRev === "number" ? this._lastBridgeTaskRev : void 0;
      try {
        snap = await this._commandService.executeCommand("allde.bridge.getTaskSummary", lastRev);
      } catch {
        snap = await this._commandService.executeCommand("allde.bridge.getStatus");
      }
      if (snap && typeof snap === "object" && snap.unchanged === true) {
        if (force) this._schedule(true);
      } else if (snap && typeof snap === "object" && Array.isArray(snap.tasks)) {
        if (typeof snap.revision === "number") this._lastBridgeTaskRev = snap.revision;
        this._bridgeSnapshot = snap;
        globalThis.__ocBridgeStatusSnapshot = snap;
        const digest = snap.tasks.map((t) => `${t.id}:${t.revision ?? 0}:${t.state}:${t.title ?? ""}:${t.chatSessionKey ?? ""}:${t.executionUnverified ? 1 : 0}:${(t.chatRequestIds ?? []).join(",")}:${(t.todos ?? []).map((td) => `${td.id}:${td.status}`).join(",")}:${(t.questions ?? []).map((q) => `${q.id ?? ""}:${q.status ?? ""}`).join(",")}`).join("|");
        const ocArchDigest = digest + "#" + (Array.isArray(snap.replyArchive) ? snap.replyArchive.map((t) => `${t.id}:${t.revision ?? 0}:${t.state}:${t.title ?? ""}:${(t.chatRequestIds ?? []).join(",")}`).join("|") : "");
        if (ocArchDigest !== this._lastBridgeDigest) {
          this._lastBridgeDigest = ocArchDigest;
          for (const fn of [...BRIDGE_TASK_LISTENERS]) safeCall(() => fn(), void 0);
          this._schedule(true);
        } else if (force) {
          this._schedule(true);
        }
      }
    } catch {} finally {
      this._bridgeInFlight = false;
      if (this._bridgePendingForce) {
        this._bridgePendingForce = false;
        this._refreshBridgeTasks(true);
      }
    }
  }
  _schedule(immediate = false) {
    if (immediate) {
      if (this._timer !== void 0) {
        mainWindow.clearTimeout(this._timer);
        this._timer = void 0;
      }
      this._timer = mainWindow.setTimeout(() => {
        this._timer = void 0;
        this._update();
      }, 0);
      return;
    }
    if (this._timer !== void 0) return;
    this._timer = mainWindow.setTimeout(() => {
      this._timer = void 0;
      this._update();
    }, 120);
  }
  // Red/green conversations the user is looking at right now count as seen.
  _markSeen(passState) {
    let changed = false;
    const state = passState ?? this._collectPassWidgetState();
    const foregroundResources = state.fgResources;
    for (const [key, resource] of foregroundResources) {
      const session = safeCall(() => this._agentSessionsService.getSession(resource), void 0);
      if (!session) continue;
      this._bindChatModel(resource);
      const chatModel = safeCall(() => this._chatService?.getSession(resource), void 0);
      const effectiveStatus = resolveEffectiveSessionStatus(session, chatModel);
      const color = sessionStateColor(session, this._tracker);
      if (color === "red" || color === "green" || effectiveStatus === STATUS_FAILED || effectiveStatus === STATUS_COMPLETED) {
        if (recordSessionSeen(key, session, chatModel)) {
          changed = true;
        }
        if (effectiveStatus === STATUS_COMPLETED && persistSessionReadOnce(key, session, chatModel)) {
          changed = true;
        }
      }
    }
    const newlySeenSurface = [];
    const surfaceCandidates = new Map();
    for (const src of SURFACE_SOURCES.values()) {
      for (const [res, sess] of src.sessions) surfaceCandidates.set(res, sess);
    }
    if (BLUEPRINT_SESSION) {
      const bpKey = sessionKey(BLUEPRINT_SESSION);
      if (bpKey && !surfaceCandidates.has(bpKey)) surfaceCandidates.set(bpKey, BLUEPRINT_SESSION);
    }
    for (const [sKey, sess] of surfaceCandidates) {
      if (!state.fgKeys.has(sKey)) continue;
      const effectiveStatus = resolveEffectiveSessionStatus(sess, void 0);
      const color = sessionStateColor(sess, this._tracker);
      if (color === "red" || color === "green" || effectiveStatus === STATUS_FAILED || effectiveStatus === STATUS_COMPLETED) {
        if (recordSessionSeen(sKey, sess, void 0)) {
          changed = true;
          newlySeenSurface.push({ resource: sKey, lastRequestId: sess.lastRequestId || "" });
        }
      }
    }
    if (newlySeenSurface.length) {
      queueMicrotask(() => {
        safeCall(() => this._commandService?.executeCommand?.("allde.extension.markSurfaceSeen", { items: newlySeenSurface }), void 0);
      });
    }
    return changed;
  }
  _update() {
    const mergedSessions = [];
    const seenKeys = new Set();
    const extraSurfaceColorKeys = [];
    const passState = this._collectPassWidgetState();
    this._passForegroundKeys = passState.fgKeys;
    this._passWaitingWidgetKeys = passState.waitingWidgetKeys;
    try {
      safeCall(() => {
        for (const s of this._agentSessionsService.model.sessions) {
          const k = sessionKey(s);
          if (k) {
            seenKeys.add(k);
            SESSIONS_BY_KEY.set(k, s);
          }
          this._bindChatModel(s.resource);
          mergedSessions.push(s);
        }
        for (const cm of this._chatService?.chatModels?.get?.() ?? []) {
          const res = cm?.sessionResource;
          if (!res || cm?._ocTemporaryState) continue;
          this._bindChatModel(res);
          const k = sessionKey({ resource: res });
          if (k && !seenKeys.has(k)) {
            seenKeys.add(k);
            const fallback = sessionOrLiveFallback(res);
            if (fallback) mergedSessions.push(fallback);
          }
        }
        for (const src of SURFACE_SOURCES.values()) {
          for (const [res, sess] of src.sessions) {
            SESSIONS_BY_KEY.set(res, sess);
            if (sess.countInTaskbar !== false) {
              if (!seenKeys.has(res)) {
                seenKeys.add(res);
                mergedSessions.push(sess);
              }
            } else {
              const c = sessionStateColor(sess, this._tracker);
              extraSurfaceColorKeys.push(`${res}=${c ?? ""}:${sess.status ?? ""}`);
            }
          }
          for (const [vt] of src.bindings) {
            const vc = globalThis.__ocSurfaceStateColor(vt);
            const vr = globalThis.__ocSurfaceIsRunning(vt);
            extraSurfaceColorKeys.push(`vt:${vt}=${vc ?? ""}:${vr ? 1 : 0}`);
          }
        }
        if (BLUEPRINT_SESSION) {
          const bk = sessionKey(BLUEPRINT_SESSION);
          if (bk && !seenKeys.has(bk) && BLUEPRINT_SESSION.countInTaskbar !== false) {
            seenKeys.add(bk);
            SESSIONS_BY_KEY.set(bk, BLUEPRINT_SESSION);
            mergedSessions.push(BLUEPRINT_SESSION);
          }
        }
      }, void 0);
      this._markSeen(passState);
      const colorKeys = [];
      const counts = safeCall(() => countChatSessionStates(mergedSessions, this._tracker, colorKeys), void 0);
      if (!counts) return;
      if (extraSurfaceColorKeys.length) colorKeys.push(...extraSurfaceColorKeys);
      const colorsKey = colorKeys.join(";");
      if (colorsKey !== lastColorsKey) {
        lastColorsKey = colorsKey;
        refreshRenderedRows();
        notifyStateListeners();
      }
      const selection = selectBadge(counts);
      const size = overlayPixelSize();
      const key = selection ? `${selection.color}:${selection.count}@${size}` : "none";
      if (key === this._lastKey) return;
      this._lastKey = key;
      this._size = size;
      if (!selection) {
        this._apply(void 0);
        return;
      }
      const iconDataURL = safeCall(() => renderBadgeIcon(selection, size), void 0);
      const iconDataURLs = {};
      const frames = new Set(OVERLAY_FRAME_SIZES);
      frames.add(size);
      for (const frame of frames) {
        const url = safeCall(() => renderBadgeIcon(selection, frame), void 0);
        if (url) iconDataURLs[frame] = url;
      }
      const description = describeBadge(counts);
      this._apply(iconDataURL ? { count: selection.count, description, iconDataURL, iconDataURLs } : { count: selection.count, description });
    } finally {
      this._passForegroundKeys = void 0;
      this._passWaitingWidgetKeys = void 0;
    }
  }
  _apply(badge) {
    try {
      const pending = this._nativeHostService.setApplicationBadge(badge);
      if (pending && typeof pending.catch === "function") pending.catch(() => void 0);
    } catch {
    }
  }
};

AllDeChatTaskbarBadge = __decorateClass([
  __decorateParam(0, IAgentSessionsService),
  __decorateParam(1, INativeHostService),
  __decorateParam(2, IChatWidgetService),
  __decorateParam(3, IChatService),
  __decorateParam(4, ICommandService),
  __decorateParam(5, IHostService),
  __decorateParam(6, IEditorService)
], AllDeChatTaskbarBadge);

registerWorkbenchContribution2(AllDeChatTaskbarBadge.ID, AllDeChatTaskbarBadge, WorkbenchPhase.AfterRestored ?? WorkbenchPhase.Eventually);

export { AllDeChatTaskbarBadge, countChatSessionStates, sessionStateColor, selectBadge, describeBadge, renderOverlayPixels, setBlueprintStatus, setSurfaceStatus, selectReplyTasksForTurn, ownerRequestIdForTask };

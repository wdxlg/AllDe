import { EXECUTION_SCOPED_TOOLS } from './collaboration-contracts.mjs';
import { FairSemaphore, systemPressure } from './concurrency-runtime.mjs';
import { WorkspaceActivityLedger, editedPathsFromResult, gitUncommittedFiles, gitUncommittedFilesAsync, looksLikePackagingCommand, patchTargetPaths, readTargetPaths } from './workspace-activity.mjs';
import { OC_VERIFY_WRITE_TOOLS, createOcVerifyRunner, ocVerifyAppend } from './oc-verify.mjs';
import { OC_EDIT_DIAG_MARK, OC_EDIT_DIAG_TOOLS, ocCollectEditDiagnostics } from './oc-edit-diagnostics.mjs'; // edit-diag-20261210
import { ocApprovalKeys, ocApprovalMatch, ocApprovalLearn, ocApprovalRefreshOwn, ocApprovalEnabled } from './oc-approval-rules.mjs';
import { bundledGitBashExecutable } from './module-0165.mjs';
import { SHADOW_CHECKPOINT_TOOL, ShadowCheckpointStore, StepCheckpointStore, isCheckpointedTool, isStepCheckpointedTool, extractStepTargetPaths } from './shadow-checkpoints.mjs';
import { CLAIM_FILES_TOOL, FileClaimStore } from './file-claims.mjs';
import { AiEditReview, isReviewedWriteTool, reviewTargetPaths } from './ai-review.mjs';
import { CODEBASE_SEARCH_TOOL, CodebaseIndex, formatCodebaseSearch } from './codebase-index.mjs';
import { activateInlineAi } from './inline-ai.mjs';
import { activateAiCodeReview, activateLocalPullRequest } from './ai-code-review.mjs';
import { activateAiCommitMessage } from './ai-commit-message.mjs';
import { registerUsageCommand } from './usage-ledger.mjs';
import { activateCrashReporting } from './crash-report.mjs';
import { activateAutoUpdate } from './auto-update.mjs';
import { activateCloudAgent } from './cloud-agent.mjs';
import osAiReview from 'node:os';
import cryptoAiReview from 'node:crypto';
import pathAiReview from 'node:path';
import fsTakeover from 'node:fs';
import { SPEC_MODE_TOOL, SPEC_STAGES, SPEC_STAGE_LABELS, SpecModeStore, isSpecGatedTool } from './spec-mode.mjs';
import { toolTimeoutMs, runWithToolTimeout, spillLargeResult, RepeatCallGuard, SESSION_SEARCH_TOOL, searchSessions } from './tool-guards.mjs';
import { SEND_NOTIFICATION_TOOL, SEND_NOTIFICATION_TOOL_NAME, normalizeSendNotificationInput, sendWindowsNotification, formatSendNotificationForModel } from './windows-notify.mjs';
import { isWaitLikeTool, isUpdateNonBlockingTool } from './bridge-long-call.mjs';
import { describeLazyBridgeTools, searchLazyBridgeTools } from './bridge-lazy-tools.mjs';
// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/bridge-tool-dispatcher.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { BRIDGE_BATCH_TOOL, BRIDGE_TOOL_DEFINITIONS, CONFIGURE_MCP_TOOL, DEFAULT_BRIDGE_TOOL_CONCURRENCY, MAX_ACTIVITY, MAX_BRIDGE_TOOL_CONCURRENCY, MAX_TODOS, REPORT_PROGRESS_TOOL, SET_TODOS_TOOL, UPDATE_PLAN_TOOL } from "./module-0140.mjs";
// codebase-index-step01: 代码库检索工具加入 Bridge 工具表（module-0140 不动，运行时追加）。
if (!BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === CODEBASE_SEARCH_TOOL.name)) BRIDGE_TOOL_DEFINITIONS.push(CODEBASE_SEARCH_TOOL);
// canvas-console: 画布控制台的 AI 群聊工具（chat_join/chat_send/chat_read/chat_wait），运行时追加到 Bridge 工具表。
import { canvasConsole, CANVAS_CHAT_TOOL_DEFINITIONS, CANVAS_CHAT_TOOL_NAMES } from './canvas-console.mjs';
import { visibleBrowserTool, runVisibleBrowser } from './visible-browser.mjs';
import { arenaTools, runArena } from './arena-tools.mjs';
for (const tool of arenaTools) if (!BRIDGE_TOOL_DEFINITIONS.some(t => t.name === tool.name)) BRIDGE_TOOL_DEFINITIONS.push(tool);
if (!BRIDGE_TOOL_DEFINITIONS.some(tool => tool.name === visibleBrowserTool.name)) BRIDGE_TOOL_DEFINITIONS.push(visibleBrowserTool);
// task-calls: per-task call history (run records + the card's own tool events) for the 任务 detail view.
import { loadRunRecords, taskCallHistory as buildTaskCallHistory } from './multica/task-calls.mjs';
for (const def of CANVAS_CHAT_TOOL_DEFINITIONS) if (!BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === def.name)) BRIDGE_TOOL_DEFINITIONS.push(def);
// team-tools-20261210: 团队工具（看其他 AI / 派任务 / 跟进任务），Chat、协作成员、外部 AI 共用；实现由协作工作台登记到 globalThis.__ocTeamTools
import { TEAM_TOOL_DEFINITIONS, TEAM_TOOL_NAMES } from './team-tools.mjs';
for (const def of TEAM_TOOL_DEFINITIONS) if (!BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === def.name)) BRIDGE_TOOL_DEFINITIONS.push(def);
import { ALLDE_CONTROL_TOOL_DEFINITION, ALLDE_CONTROL_TOOL_NAME } from './allde-self-control.mjs';
import { ALLDE_AI_CHAT_TOOL_DEFINITION, ALLDE_AI_CHAT_TOOL_NAME } from './allde-ai-bus.mjs';
if (!BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === ALLDE_CONTROL_TOOL_NAME)) BRIDGE_TOOL_DEFINITIONS.push(ALLDE_CONTROL_TOOL_DEFINITION);
if (!BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === ALLDE_AI_CHAT_TOOL_NAME)) BRIDGE_TOOL_DEFINITIONS.push(ALLDE_AI_CHAT_TOOL_DEFINITION);
import { Semaphore } from "./module-0149.mjs";
import { AdaptiveConcurrencyController } from "./module-0150.mjs";
import { BridgeActivityTracker } from "./module-0147.mjs";
import { BridgeTaskStore, splitCardRef, cardAckPrefix } from "./module-0144.mjs";
import { NATIVE_MANAGED_COMMAND_OWNER_ID, managedCommandCallerKey, runAsManagedCommandCaller } from "./module-0138.mjs";
import { resolveBridgeToolName } from "./module-0148.mjs";
import { findCustomTool } from "./module-0053.mjs";
import { invokeFileTool, isFileToolName } from "./module-0030.mjs";
import { isFileToolCompatibilityAlias, normalizeFileToolInput, normalizeFileToolName } from "./module-0035.mjs";
import { BRIDGE_EXCLUDED_TOOL_NAMES, getIdeToolDefinition } from "./module-0042.mjs";
import { validateToolInput } from "./module-0041.mjs";
import { asRecord3, bridgePresentation } from "./module-0153.mjs";
import { LIST_SKILLS_TOOL, formatSkillListing } from "./module-0142.mjs";
import { runConfigureMcp } from "./module-0151.mjs";
import { executeCustomTool } from "./module-0056.mjs";
import { ideToolStructuredContent } from "./module-0146.mjs";
import { parseBridgePlan, parseBridgeProgress, parseBridgeTodos } from "./module-0145.mjs";
import { AsyncLocalStorage as OcActorStorage } from "node:async_hooks";
import { createRequire as ocCreateEditLockRequire } from "node:module";
const ocEditLockRequire = ocCreateEditLockRequire(
  typeof __filename === "string" && __filename
    ? __filename
    : pathAiReview.join(process.cwd(), "package.json")
);
// Bridge 侧栏「发起方」：每次工具调用记录是谁发起的（本机 AllDe 智能体 / 外部 MCP 客户端）。
const OC_ACTOR_STORE = new OcActorStorage();
const OC_CLIENT_NAMES = [[/^openai|chatgpt/i, "ChatGPT"], [/claude/i, "Claude"], [/cursor/i, "Cursor"], [/^hark/i, "Hark"], [/codex/i, "Codex"], [/gemini/i, "Gemini"], [/vscode/i, "VS Code"], [/windsurf|codeium/i, "Windsurf"], [/cline/i, "Cline"], [/inspector/i, "MCP Inspector"]];
// native-subagent: Bridge calls from an AllDe native subagent carry extra.ocSession = { sessionId, parentID }.
// Calls whose extra is rebuilt further down (handleExecutionToolCall, batch sub-calls) inherit it from OC_ACTOR_STORE.
function ocNativeSessionOf(extra) {
  const ok = (v) => typeof v === "string" && v.trim() ? v.trim().slice(0, 120) : "";
  const s = extra?.ocSession;
  if (s && ok(s.sessionId)) return { sessionId: ok(s.sessionId), parentID: ok(s.parentID) || null };
  const stored = OC_ACTOR_STORE.getStore();
  return stored?.kind === "local" && ok(stored.sessionId) ? { sessionId: stored.sessionId, parentID: stored.parentID || null } : null;
}
function ocActorFromExtra(extra) {
  const owner = String(extra?.commandOwnerId ?? NATIVE_MANAGED_COMMAND_OWNER_ID);
  if (owner === NATIVE_MANAGED_COMMAND_OWNER_ID || owner.startsWith(NATIVE_MANAGED_COMMAND_OWNER_ID + ":")) {
    const session = ocNativeSessionOf(extra);
    return { kind: "local", id: "local", label: "AllDe 智能体", ...(session ? { sessionId: session.sessionId, parentID: session.parentID } : {}) };
  }
  const client = typeof extra?.clientName === "string" ? extra.clientName.trim().slice(0, 60) : "";
  const known = client ? OC_CLIENT_NAMES.find(([re]) => re.test(client)) : void 0;
  const label = known ? known[1] : client || "外部 MCP 客户端";
  const sessId = typeof extra?.sessionId === "string" && extra.sessionId.trim() ? extra.sessionId.trim() : void 0;
  const dutySeatToken = typeof extra?.dutySeatToken === "string" && extra.dutySeatToken.trim() ? extra.dutySeatToken.trim() : void 0;
  const dutyName = typeof extra?.dutyName === "string" && extra.dutyName.trim() ? extra.dutyName.trim() : void 0;
  return { kind: "remote", id: "remote:" + label.toLowerCase(), label, client: client || void 0, sessionId: sessId, mcpSession: sessId, ...(dutySeatToken ? { dutySeatToken } : {}), ...(dutyName ? { dutyName } : {}), ...(extra?.dutyTaskId ? { dutyTaskId: extra.dutyTaskId } : {}) }; // duty-delta-20261127: 换了 MCP 会话＝值守 AI 上下文可能是新的
}


// extensions/allde/src/bridge-tool-dispatcher.ts
init_define_ALLDE_BUILD_INFO();


// extensions/allde/src/bridge-tool-dispatcher.ts
var CONCURRENCY_EXEMPT_TOOLS = /* @__PURE__ */ new Set([
  "bridge_batch",
  "bridge_ask_user",
  "bridge_wait_messages",
  "bridge_wait_team",
  "chat_wait",
  "chat_join",
  "chat_send",
  "chat_read",
  "task_queue",
  "D",
  "duty",
  "duty_wait",
  "duty_report",
  "duty_leave",
  "duty_takeover",
  "duty_script",
  "run_command",
  "cancel_command",
  "get_command_output",
  "send_command_input",
  "wait",
  "wait_for_event",
  ALLDE_CONTROL_TOOL_NAME,
  ALLDE_AI_CHAT_TOOL_NAME
]);

function configureMcpActivityArgs(args) {
  const safe = {};
  if (typeof args.action === "string") safe.action = args.action;
  if (typeof args.target === "string") safe.target = args.target;
  if (typeof args.id === "string") safe.id = args.id;
  return safe;
}


// recovered.33: accept common field aliases for task-card / collaboration tools and report them back.
var TODO_STATUS_ALIASES = { done: "completed", complete: "completed", finished: "completed", success: "completed", "in-progress": "in_progress", inprogress: "in_progress", active: "in_progress", doing: "in_progress", running: "in_progress", started: "in_progress", todo: "pending", "not_started": "pending", "not-started": "pending", open: "pending", queued: "pending", waiting: "pending" };
function normalizeTodoStatus(value, where, notes) {
  if (typeof value !== "string") return value;
  const key = value.trim().toLowerCase();
  if (["pending", "in_progress", "completed"].includes(key)) { if (key !== value) notes.push(`${where}.status "${value}" → "${key}"`); return key; }
  const mapped = TODO_STATUS_ALIASES[key];
  if (mapped) { notes.push(`${where}.status "${value}" → "${mapped}"`); return mapped; }
  return value;
}
function clampBridgeInt(value, min, max, label, notes) {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  const clamped = Math.min(max, Math.max(min, Math.trunc(value)));
  if (clamped !== value && notes) notes.push(`${label} ${value} → ${clamped}`);
  return clamped;
}
function normalizeBatchCallInput(input, notes = []) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { args: input, notes };
  const args = { ...input };
  const allowedTop = new Set(["calls", "continue_on_error", "parallel_readonly", "reset_step_counter", "host_step"]);
  for (const key of Object.keys(args)) {
    if (args[key] === null && key !== "calls") { delete args[key]; continue; }
    if (!allowedTop.has(key) && key.startsWith("_")) { delete args[key]; notes.push(`bridge_batch.${key} 已忽略`); }
  }
  if (typeof args.host_step === "number" && Number.isFinite(args.host_step)) {
    args.host_step = clampBridgeInt(args.host_step, 1, 200, "host_step", notes);
  }
  if (Array.isArray(args.calls)) {
    args.calls = args.calls.map((raw, idx) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
      const item = { ...raw };
      if (item.tool == null && typeof (item.name ?? item.tool_name) === "string") {
        item.tool = item.name ?? item.tool_name;
        delete item.name;
        delete item.tool_name;
        notes.push(`calls[${idx}].name → tool`);
      }
      if (item.arguments == null && item.args !== void 0 && typeof item.args === "object" && !Array.isArray(item.args)) {
        item.arguments = item.args;
        delete item.args;
        notes.push(`calls[${idx}].args → arguments`);
      } else if (item.arguments == null && item.input !== void 0 && typeof item.input === "object" && !Array.isArray(item.input)) {
        item.arguments = item.input;
        delete item.input;
        notes.push(`calls[${idx}].input → arguments`);
      } else if (item.arguments == null && item.parameters !== void 0 && typeof item.parameters === "object" && !Array.isArray(item.parameters)) {
        item.arguments = item.parameters;
        delete item.parameters;
        notes.push(`calls[${idx}].parameters → arguments`);
      }
      if (item.id === null) delete item.id;
      if (item.arguments === null) delete item.arguments;
      const stray = {};
      let hasStray = false;
      for (const k of Object.keys(item)) {
        if (k === "id" || k === "tool" || k === "arguments") continue;
        if (k.startsWith("_")) { delete item[k]; continue; }
        if (item[k] !== void 0) { stray[k] = item[k]; hasStray = true; }
        delete item[k];
      }
      if (hasStray) {
        const baseArgs = item.arguments && typeof item.arguments === "object" && !Array.isArray(item.arguments) ? item.arguments : {};
        item.arguments = { ...stray, ...baseArgs };
        notes.push(`calls[${idx}] 顶层参数已归入 arguments`);
      }
      return item;
    });
  }
  return { args, notes };
}
function normalizeBridgeAliases(rawToolName, input) {
  const tool = String(rawToolName || "").split("__").pop();
  const notes = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) return { args: input, notes };
  if (tool === "bridge_batch") return normalizeBatchCallInput(input, notes);
  if (tool === "handoff") {
    const args2 = { ...input };
    for (const alias of ["note", "content", "message"]) {
      if (args2[alias] === null) { delete args2[alias]; continue; }
      if ((args2.text === void 0 || args2.text === null) && typeof args2[alias] === "string") {
        args2.text = args2[alias];
        delete args2[alias];
        notes.push(`${alias} → text`);
      } else if (args2.text !== void 0 && args2[alias] !== void 0) {
        delete args2[alias];
      }
    }
    if ((args2.action === void 0 || args2.action === null || args2.action === "") && typeof args2.text === "string" && args2.text.trim() && args2.goal == null && args2.next_steps == null && args2.id == null) {
      args2.action = "note";
      notes.push(`action 缺失 → "note"`);
    }
    return { args: args2, notes };
  }
  if (tool === "run_command" || tool === "get_command_output" || tool === "cancel_command" || tool === "list_directory" || tool === "get_diagnostics" || tool === "lsp" || tool === "desktop_inspect") {
    const args2 = { ...input };
    if (tool === "run_command") {
      for (const cwdAlias of ["workdir", "working_directory"]) {
        if (args2[cwdAlias] === null) { delete args2[cwdAlias]; continue; }
        if ((args2.cwd === void 0 || args2.cwd === null) && typeof args2[cwdAlias] === "string") {
          args2.cwd = args2[cwdAlias];
          delete args2[cwdAlias];
          notes.push(`${cwdAlias} → cwd`);
        }
      }
      if (typeof args2.timeout_ms === "number" && Number.isFinite(args2.timeout_ms)) args2.timeout_ms = clampBridgeInt(args2.timeout_ms, 1e3, 12e4, "timeout_ms", notes);
      if (typeof args2.retries === "number" && Number.isFinite(args2.retries) && args2.retries < 0) args2.retries = clampBridgeInt(args2.retries, 0, 20, "retries", notes);
      if (typeof args2.wait_ms === "number" && Number.isFinite(args2.wait_ms) && args2.wait_ms < 0) args2.wait_ms = clampBridgeInt(args2.wait_ms, 0, 864e5, "wait_ms", notes);
    } else if (tool === "get_command_output") {
      if (typeof args2.max_bytes === "number" && Number.isFinite(args2.max_bytes)) args2.max_bytes = clampBridgeInt(args2.max_bytes, 1, 131072, "max_bytes", notes);
      if (typeof args2.offset === "number" && Number.isFinite(args2.offset) && args2.offset < 0) args2.offset = clampBridgeInt(args2.offset, 0, Number.MAX_SAFE_INTEGER, "offset", notes);
      if (typeof args2.wait_ms === "number" && Number.isFinite(args2.wait_ms) && args2.wait_ms < 0) args2.wait_ms = clampBridgeInt(args2.wait_ms, 0, 864e5, "wait_ms", notes);
    } else if (tool === "cancel_command") {
      if (typeof args2.grace_ms === "number" && Number.isFinite(args2.grace_ms)) args2.grace_ms = clampBridgeInt(args2.grace_ms, 100, 1e4, "grace_ms", notes);
    } else if (tool === "list_directory") {
      if (typeof args2.max_entries === "number" && Number.isFinite(args2.max_entries)) args2.max_entries = clampBridgeInt(args2.max_entries, 1, 500, "max_entries", notes);
      if (typeof args2.depth === "number" && Number.isFinite(args2.depth)) args2.depth = clampBridgeInt(args2.depth, 1, 2, "depth", notes);
    } else if (tool === "get_diagnostics" || tool === "lsp") {
      if (typeof args2.max_results === "number" && Number.isFinite(args2.max_results)) args2.max_results = clampBridgeInt(args2.max_results, 1, 500, "max_results", notes);
    } else if (tool === "desktop_inspect") {
      if (typeof args2.max_chars === "number" && Number.isFinite(args2.max_chars)) args2.max_chars = clampBridgeInt(args2.max_chars, 200, 2e4, "max_chars", notes);
      if (typeof args2.max_controls === "number" && Number.isFinite(args2.max_controls)) args2.max_controls = clampBridgeInt(args2.max_controls, 1, 1e3, "max_controls", notes);
      if (typeof args2.max_nodes === "number" && Number.isFinite(args2.max_nodes)) args2.max_nodes = clampBridgeInt(args2.max_nodes, 10, 5e3, "max_nodes", notes);
      if (typeof args2.depth === "number" && Number.isFinite(args2.depth)) args2.depth = clampBridgeInt(args2.depth, 1, 60, "depth", notes);
    }
    return { args: args2, notes };
  }
  if (tool !== "set_todos" && tool !== "update_plan" && tool !== "bridge_update_task" && tool !== "bridge_claim_task" && tool !== "bridge_checkpoint_task" && tool !== "bridge_resume_task") return { args: input, notes };
  const args = { ...input };
  const move = (from, to) => { if (args[from] !== void 0 && args[to] === void 0) { args[to] = args[from]; delete args[from]; notes.push(`${from} → ${to}`); } };
  if (tool === "bridge_update_task") { move("state", "status"); move("revision", "expected_revision"); move("task_revision", "expected_revision"); move("execution_lease", "lease"); return { args, notes }; }
  if (tool !== "set_todos" && tool !== "update_plan") { move("revision", "expected_revision"); move("task_revision", "expected_revision"); move("execution_lease", "lease"); return { args, notes }; }
  if (tool === "update_plan" && (args.mode === null || (typeof args.mode === "string" && args.mode.trim().toLowerCase() === "replace"))) {
    delete args.mode;
  }
  move("revision", "expected_revision"); move("task_revision", "expected_revision");
  if (typeof args.state === "string" && args.lifecycle === void 0 && ["running", "completed", "blocked", "cancelled"].includes(args.state)) move("state", "lifecycle");
  // task-system-truth: a top-level "status" is the card lifecycle (seen in practice: {status:"completed"} was rejected and the completion was lost).
  if (typeof args.status === "string" && args.lifecycle === void 0) {
    const LIFECYCLE_ALIASES = { running: "running", in_progress: "running", active: "running", completed: "completed", complete: "completed", done: "completed", finished: "completed", success: "completed", blocked: "blocked", failed: "blocked", error: "blocked", cancelled: "cancelled", canceled: "cancelled" };
    const mapped = LIFECYCLE_ALIASES[args.status.trim().toLowerCase()];
    if (mapped) { notes.push(`status "${args.status}" → lifecycle "${mapped}"`); args.lifecycle = mapped; delete args.status; }
  }
  if (tool === "set_todos") { move("items", "todos"); move("plan", "todos"); move("tasks", "todos"); move("steps", "todos"); move("delete_ids", "remove_ids"); move("removed_ids", "remove_ids"); }
  else { move("todos", "plan"); move("items", "plan"); move("steps", "plan"); }
  if (tool === "set_todos" && Array.isArray(args.remove_ids)) {
    args.remove_ids = args.remove_ids.map((id) => typeof id === "number" ? String(id) : id);
  }
  const listKey = tool === "set_todos" ? "todos" : "plan";
  if (Array.isArray(args[listKey])) {
    const replace = args.mode !== "patch";
    const dropStatuses = new Set(["removed", "deleted", "dropped", "obsolete"]);
    const patchCancelStatuses = new Set(["cancelled", "canceled", "skipped"]);
    const removedInPatch = [];
    const seenIds = new Set();
    let activeCount = 0;
    const normalizedItems = [];
    args[listKey].forEach((raw, index) => {
      if (typeof raw === "string") { notes.push(`${listKey}[${index}] 字符串 → 对象`); raw = tool === "set_todos" ? { title: raw, status: "pending" } : { step: raw, status: "pending" }; }
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) { normalizedItems.push(raw); return; }
      const item = { ...raw }, where = `${listKey}[${index}]`;
      const titleKey = tool === "set_todos" ? "title" : "step";
      for (const alias of tool === "set_todos" ? ["content", "text", "name", "step", "description", "task"] : ["title", "content", "text", "name", "description", "task"]) if (item[alias] !== void 0 && item[titleKey] === void 0 && typeof item[alias] === "string") { item[titleKey] = item[alias]; delete item[alias]; notes.push(`${where}.${alias} → ${titleKey}`); }
      if (item.state !== void 0 && item.status === void 0) { item.status = item.state; delete item.state; notes.push(`${where}.state → status`); }
      if (item.status === void 0 && typeof item.completed === "boolean") { item.status = item.completed ? "completed" : "pending"; delete item.completed; notes.push(`${where}.completed → status`); }
      if (tool === "set_todos" && typeof item.id === "number") { item.id = String(item.id); notes.push(`${where}.id 数字 → 字符串`); }
      const rawStatus = typeof item.status === "string" ? item.status.trim().toLowerCase() : "";
      if (dropStatuses.has(rawStatus) || (!replace && args.lifecycle !== "cancelled" && patchCancelStatuses.has(rawStatus))) {
        if (!replace && tool === "set_todos" && typeof item.id === "string" && item.id.trim()) {
          removedInPatch.push(item.id.trim());
          notes.push(`${where}.status "${item.status}" → remove_ids 删除步骤 "${item.id.trim()}"`);
        } else {
          notes.push(`${where}.status "${item.status}" → 已移除废弃步骤`);
        }
        return;
      }
      if (replace && args.lifecycle !== "cancelled" && patchCancelStatuses.has(rawStatus) && args[listKey].some((other) => {
        const s = typeof other?.status === "string" ? other.status.trim().toLowerCase() : typeof other?.state === "string" ? other.state.trim().toLowerCase() : "";
        return s && !patchCancelStatuses.has(s) && !dropStatuses.has(s);
      })) {
        notes.push(`${where}.status "${item.status}" → 已移除取消步骤`);
        return;
      }
      item.status = normalizeTodoStatus(item.status, where, notes);
      if (item.status === "in_progress") {
        activeCount += 1;
        if (activeCount > 1) {
          item.status = "pending";
          notes.push(`${where}.status 多项 in_progress → 保留首项并将后续转为 "pending"`);
        }
      }
      if (tool === "set_todos" && item.id === void 0 && replace) { item.id = `step-${index + 1}`; notes.push(`${where}.id 缺失 → "step-${index + 1}"`); }
      if (tool === "set_todos" && typeof item.id === "string" && item.id.trim()) {
        const baseId = item.id.trim();
        if (seenIds.has(baseId)) {
          let suffix = 2;
          while (seenIds.has(`${baseId}-${suffix}`)) suffix += 1;
          item.id = `${baseId}-${suffix}`;
          notes.push(`${where}.id 重复 "${baseId}" → "${item.id}"`);
        }
        seenIds.add(item.id);
      }
      const allowed = tool === "set_todos" ? ["id", "title", "status"] : ["step", "status"];
      for (const key of Object.keys(item)) if (!allowed.includes(key)) { delete item[key]; notes.push(`${where}.${key} 已忽略（不受支持的字段）`); }
      normalizedItems.push(item);
    });
    args[listKey] = normalizedItems;
    if (removedInPatch.length) {
      const existing = Array.isArray(args.remove_ids) ? args.remove_ids : [];
      args.remove_ids = [...new Set([...existing, ...removedInPatch])];
    }
  }
  return { args, notes };
}
function attachNormalized(result, notes) {
  if (!notes?.length || !result || typeof result !== "object") return result;
  const structured = result.structuredContent && typeof result.structuredContent === "object" && !Array.isArray(result.structuredContent) ? result.structuredContent : {};
  const prior = Array.isArray(structured.normalized) ? structured.normalized : [];
  const merged = [...prior, ...notes.filter((note) => !prior.includes(note))];
  const content = Array.isArray(result.content) ? result.content : [];
  const warning = `[normalized] 已按别名/服务端状态补全：${merged.join("；")}。下次请直接使用规范字段。`;
  return { ...result, structuredContent: { ...structured, normalized: merged }, content: content.length && content[0]?.type === "text" ? [{ ...content[0], text: `${content[0].text}\n${warning}` }, ...content.slice(1)] : [...content, { type: "text", text: warning }] };
}
var BridgeToolDispatcher = class {
  executingForUpdate = 0;
  constructor(deps, concurrency = DEFAULT_BRIDGE_TOOL_CONCURRENCY) {
    this.deps = deps;
    // ai-review-step01: 「源代码管理 › AI 改动」。基线存在 ~/.allde/ai-review/<工作区哈希>，不写进项目目录。
    try {
      let root = "";
      try { const r = deps?.workspaceRoots?.() || []; root = (Array.isArray(r) ? r[0] : r) || ""; } catch {}
      const storeDir = pathAiReview.join(osAiReview.homedir(), ".allde", "ai-review", cryptoAiReview.createHash("sha256").update(String(root).toLowerCase()).digest("hex").slice(0, 16));
      this.aiReview_ = new AiEditReview({ subscriptions: [] }, { roots: () => deps?.workspaceRoots?.() || [], log: (m) => deps?.log?.(m), storeDir });
      if (!deps.aiReview) deps.aiReview = () => this.aiReview_;
    } catch (error) {
      try { deps?.log?.(`[ai-review] 初始化失败：${error?.message ?? error}`); } catch {}
    }
    // inline-ai-step01: 编辑器内 Tab 补全与 Ctrl+I 行内修改（只启动一次）。
    try { activateInlineAi({ log: (m) => deps?.log?.(m) }); } catch (error) { try { deps?.log?.(`[inline-ai] 初始化失败：${error?.message ?? error}`); } catch {} }
    // crash-report-step05: 本地崩溃记录（~/.allde/crash）+ 命令 allde.diagnostics.export。
    try { activateCrashReporting({ log: (m) => deps?.log?.(m) }); } catch (error) { try { deps?.log?.(`[crash-report] 初始化失败：${error?.message ?? error}`); } catch {} }
    // auto-update-step06: 检查更新（allde.update.source，默认关闭）+ 命令 allde.update.check。
    try { activateAutoUpdate({ log: (m) => deps?.log?.(m) }); } catch (error) { try { deps?.log?.(`[auto-update] 初始化失败：${error?.message ?? error}`); } catch {} }
    // ai-code-review-step01 / usage-ledger-step01
    try { activateAiCodeReview({ log: (m) => deps?.log?.(m) }); activateLocalPullRequest({ log: (m) => deps?.log?.(m) }); registerUsageCommand(); } catch (error) { try { deps?.log?.(`[ai-code-review] 初始化失败：${error?.message ?? error}`); } catch {} }
    // ai-commit-message-20261210: 源代码管理视图「AI 生成提交信息」
    try { activateAiCommitMessage({ log: (m) => deps?.log?.(m) }); } catch (error) { try { deps?.log?.(`[ai-commit-message] 初始化失败：${error?.message ?? error}`); } catch {} }
    // cloud-agent-step01: 「发到云端运行」/「安装云端工作流」（GitHub Actions，结果为 draft PR）。
    try { activateCloudAgent({ log: (m) => deps?.log?.(m) }); } catch (error) { try { deps?.log?.(`[cloud-agent] 初始化失败：${error?.message ?? error}`); } catch {} }
    this.taskStore.memoryTargetReader = owner => deps.automation?.resolveMemoryRootTarget(undefined, owner);
    this.taskStore.onTaskMemory = (owner, memory) => deps.automation?.bindTaskMemory(owner, memory);
    this.taskActivityById = new Map();
    this.taskStore.sourceIdentityReader=owner=>deps.automation?.sourceIdentityFor(owner)||null;
    this.toolGate = new FairSemaphore(concurrency);
    this.classGates = new Map(); this.serverGates = new Map(); this.lastTiming = {};
    this.backendToolGate = new FairSemaphore(2);
    this.externalToolGate = new FairSemaphore(Math.max(4,Math.min(16,concurrency)));
    this.adaptive = new AdaptiveConcurrencyController({
      min: Math.min(2,concurrency),
      max: concurrency,
      initial: concurrency
    });
  }
  deps;
  activityTracker = new BridgeActivityTracker(MAX_ACTIVITY);
  /** task-calls: tracker ids restart with the process; card tool events are keyed by epoch + id so restarts never overwrite older events. */
  activityEpoch = Date.now().toString(36);
  taskStore = new BridgeTaskStore(MAX_TODOS);
  /** Same-workspace multi-dialogue edits, so build/package results can describe other dialogues' changes. */
  workspaceActivity = new WorkspaceActivityLedger({ rootsReader: () => this.deps?.workspaceRoots?.() || [] });
  // 建议7：影子 git 检查点（默认关闭，allde.bridge.checkpoints）。
  // 建议12：Spec 模式（默认关闭，allde.bridge.specMode）。
  specMode = new SpecModeStore({ enabled: () => this.deps?.specModeEnabled?.() === true, log: (message) => this.deps?.log?.(message) });
  shadowCheckpoints = new ShadowCheckpointStore({ enabled: () => this.deps?.checkpointsEnabled?.() === true, log: (message) => this.deps?.log?.(message) });
  stepCheckpoints = new StepCheckpointStore({ enabled: () => this.deps?.stepCheckpointsEnabled?.() !== false, log: (message) => this.deps?.log?.(message) });
  fileClaims = new FileClaimStore({ mode: () => this.deps?.fileClaimsMode?.() || "warn" });
  /** task owner -> command owner seen with it, so a vanished MCP session can still interrupt its job. */
  taskCommandOwners = /* @__PURE__ */ new Map();
  stepBudgetByOwner = /* @__PURE__ */ new Map();
  /** dsh-gap-fixes: advisory reminder when one dialogue repeats an identical tool call. */
  repeatGuard = new RepeatCallGuard();
  revision_ = 0;
  /**
   * Caps tool calls executed at once across BOTH protocol eras.
   *
   * The modern (2026) path is stateless — every request builds its own server
   * and nothing serialises them — so without this a client can hold an
   * unbounded number of managed terminals open at the same time. Callers over
   * the limit queue instead of failing, so a burst stays correct and merely
   * takes longer.
   */
  toolGate;
  /** External requests never occupy all permits needed for built-in file and IDE tools. */
  externalToolGate;
  /**
   * Tunes `toolGate` from observed load. Bandwidth is not a usable signal here
   * (see adaptive-concurrency.ts); queueing, latency and failures are.
   */
  adaptive;
  /** Tool-side revision counter; the facade adds this to its own for getStatus(). */
  get revision() {
    return this.revision_;
  }
  /** Copy of the current todos for BridgeStatus. */
  snapshotTodos() {
    return this.taskStore.selectedTodos();
  }
  snapshotTaskState() {
    if (this.taskStore.pruneTerminal()) this.revision_++;
    return this.taskStore.snapshot();
  }
  /** Local native Chat task lifecycle; not exposed as an MCP tool. */
  ensureNativeChatTask(owner, model, title) {
    const before = this.taskStore.snapshot().taskId;
    const task = this.taskStore.ensureNativeChat(owner, model, title);
    if (before !== task.id) this.revision_++;
    return task;
  }
  finishNativeChatTask(owner, taskId, revision, succeeded, requestId) {
    const activeReqId = typeof requestId === "string" && requestId ? requestId : (this.taskStore.activeChatTurns?.get?.(owner)?.requestId || "");
    const settled = this.taskStore.finishNativeChat(owner, taskId, revision, succeeded, activeReqId);
    if (settled) this.revision_++;
    const tasks = this.taskStore.snapshot().tasks;
    const targetTask = taskId
      ? tasks.find((t) => t.id === taskId)
      : (activeReqId ? tasks.find((t) => Array.isArray(t.chatRequestIds) && t.chatRequestIds.includes(activeReqId)) : void 0);
    if (targetTask) this.deps.automation?.recordAutoHandoff?.({ owner, task: targetTask, succeeded, source: "native-chat" });
  }
  /** Local UI only; the MCP dispatcher never exposes this as a tool. */
  clearTasks(requests, allowAttention = false) {
    const removed = this.taskStore.clearTasks(requests, allowAttention);
    if (removed) this.revision_++;
    return removed;
  }
  deleteTaskDisplay(taskId) {
    const deleted = this.taskStore.deleteTaskDisplay(taskId);
    if (deleted) this.revision_++;
    return deleted;
  }
  /** task-calls: every recorded tool call of one task, oldest first (local UI only). */
  taskCallHistory(taskId) {
    const store = this.taskStore;
    if (typeof taskId !== "string" || !store.tasks.has(taskId)) return { taskId, calls: [] };
    let records = [];
    try { records = loadRunRecords(); } catch { records = []; }
    const calls = buildTaskCallHistory(taskId, [...store.tasks.values()], records, { present: (tool, args, text, isError) => bridgePresentation(tool, args, text, void 0, isError) });
    return { taskId, calls };
  }
  /** task-calls: the card a tool call belongs to: its explicit card reference, the caller's own card, else the card the call was attributed to. */
  activityTaskId(owner, extra) {
    try {
      const store = this.taskStore;
      const known = (raw) => {
        const id = typeof raw === "string" ? raw.trim().toLowerCase() : "";
        if (!id) return void 0;
        let task = store.tasks.get(id);
        if (!task && id.length >= 8) { const hits = [...store.tasks.values()].filter((c) => c.id.startsWith(id)); if (hits.length === 1) task = hits[0]; }
        return task && !task.displayDeleted ? task.id : void 0;
      };
      const ref = extra?.cardRef && typeof extra.cardRef === "object" ? extra.cardRef : {};
      let own;
      try { own = store.forProgress(owner, {})?.id; } catch { own = void 0; }
      return known(ref.task_id) ?? own ?? known(store.ownerAttribution?.get?.(owner));
    } catch {
      return void 0;
    }
  }
  forkTask(taskId) {
    const task = this.taskStore.forkTask(taskId);
    this.revision_++;
    return task;
  }
  // hark-takeover-restore: 从记忆检查点恢复任务卡（记忆库复制的接班、换窗口接班都走这里）。
  restoreTaskFromCheckpoint(checkpointPath, taskId) {
    const task = this.taskStore.restoreFromCheckpoint(checkpointPath, taskId);
    this.revision_++;
    return task;
  }
  findTaskCheckpoint(taskId, memoryDir) {
    if (!/^[0-9a-f-]{8,}$/i.test(String(taskId || ""))) return null;
    const hit = (file) => { try { return fsTakeover.statSync(file).isFile() ? file : null; } catch { return null; } };
    if (typeof memoryDir === "string" && memoryDir.trim()) { const f = hit(pathAiReview.join(memoryDir.trim(), "task-checkpoint.json")); if (f) return f; }
    const auto = this.deps.automation, roots = new Set();
    try { for (const w of auto?.workspaces?.() ?? []) { try { roots.add(auto.resolveProjectMemoryDir(w.id)); } catch {} } } catch {}
    // 临时（scratch）记忆里的任务：scratch-memory/sessions/<桶>/actors/<执行者>/tasks/<任务>
    try { const sr = auto?.resolveScratchMemoryDir?.(); if (sr) { roots.add(sr); for (const b of fsTakeover.readdirSync(pathAiReview.join(sr, "sessions"))) roots.add(pathAiReview.join(sr, "sessions", b)); } } catch {}
    for (const root of roots) {
      if (!root) continue;
      let actors = [];
      try { actors = fsTakeover.readdirSync(pathAiReview.join(root, "actors")); } catch { continue; }
      for (const a of actors) { const f = hit(pathAiReview.join(root, "actors", a, "tasks", taskId, "task-checkpoint.json")); if (f) return f; }
    }
    return null;
  }
  /** Only the local task board can submit an answer. */
  answerTaskQuestion(taskId, questionId, optionId, customText) {
    const answer = this.taskStore.answerQuestion(taskId, questionId, optionId, customText);
    this.revision_++;
    return answer;
  }
  /**
   * 建议11：bridge_ask_user → MCP elicitation/create（可选、默认关闭）。
   * 任务板提问照常创建、照常等待；若本次调用带有 extra.elicit（客户端支持表单 elicitation 且本地开启），
   * 同时把等价表单推给客户端。哪边先答用哪边：表单回答经 taskStore.answerQuestion 写回任务板并标记
   * source=mcp-elicitation；任务板先答则取消表单。拒绝、取消、失败、超时一律只回退到任务板，不放宽任何门禁。
   * 返回停止函数；无通道时返回 null。
   */
  startElicitation(extra, task, questions) {
    if (typeof extra?.elicit !== "function" || !task || !Array.isArray(questions) || !questions.length) return null;
    const controller = new AbortController();
    const signal = extra.signal ? AbortSignal.any([extra.signal, controller.signal]) : controller.signal;
    const properties = {};
    const required = [];
    questions.forEach((question, index) => {
      const key = "q" + (index + 1);
      properties[key] = {
        type: "string",
        title: (questions.length > 1 ? `${index + 1}. ` : "") + String(question.text).slice(0, 200),
        ...question.recommendation ? { description: "推荐：" + String(question.recommendation).slice(0, 300) } : {},
        enum: question.options.map((option) => option.id),
        enumNames: question.options.map((option) => option.label),
        ...question.recommendedOptionId ? { default: question.recommendedOptionId } : {}
      };
      if (question.allowCustom) properties[key + "_custom"] = { type: "string", title: "自定义回答（可选）", maxLength: 2000 };
      else required.push(key);
    });
    const message = questions.length === 1
      ? String(questions[0].text) + "\n（也可在 AllDe 任务板作答。）"
      : `请回答以下 ${questions.length} 个问题（也可在 AllDe 任务板作答）。`;
    let stopped = false;
    Promise.resolve()
      .then(() => extra.elicit({ message, requestedSchema: { type: "object", properties, ...required.length ? { required } : {} } }, signal))
      .then((result) => {
        if (stopped || result?.action !== "accept" || !result.content || typeof result.content !== "object") return;
        let changed = false;
        questions.forEach((question, index) => {
          const key = "q" + (index + 1);
          const current = this.taskStore.tasks?.get?.(task.id)?.questions?.find((item) => item.id === question.id);
          if (!current || current.status !== "pending") return;
          const optionId = typeof result.content[key] === "string" ? result.content[key] : null;
          const custom = question.allowCustom && typeof result.content[key + "_custom"] === "string" ? result.content[key + "_custom"].trim() : "";
          if (!optionId && !custom) return;
          try {
            this.taskStore.answerQuestion(task.id, question.id, optionId, custom || void 0);
            if (current.answer) current.answer.source = "mcp-elicitation";
            changed = true;
          } catch (error) {
            this.deps.log?.(`[bridge] elicitation 回答未写入任务板：${error?.message ?? error}`);
          }
        });
        if (changed) { this.taskStore.persist?.(); this.revision_++; }
      })
      .catch((error) => { if (!stopped) this.deps.log?.(`[bridge] elicitation 未完成，回退到任务板提问：${error?.message ?? error}`); });
    return () => { stopped = true; controller.abort(); };
  }
  /** Local UI only; never exposed as an MCP cancellation tool. */
  interruptStaleTasks(requests) {
    const interrupted = this.taskStore.interruptStaleTasks(requests);
    if (interrupted) this.revision_++;
    return interrupted;
  }
  /** Activity + stats snapshot for BridgeStatus. */
  snapshotActivity() {
    return this.activityTracker.snapshot();
  }
  /** Clears finished tool calls (keeping running ones) and bumps the revision. */
  clearActivity() {
    const removed = this.activityTracker.clear();
    const progressCleared = this.taskStore.clearProgress();
    if (removed > 0 || progressCleared > 0) {
      this.revision_ += 1;
    }
    return removed;
  }
  beginRemoteConversation(_commandOwnerId) {
  }
  endRemoteConversation(commandOwnerId) {
    this.stepBudgetByOwner.delete(commandOwnerId);
    try { this.fileClaims.releaseBySession(this.shadowCheckpointRoot(), commandOwnerId); } catch {}
    this.deps.automation?.disconnect(commandOwnerId);
    let changed = this.taskStore.disconnect(commandOwnerId);
    for (const [taskOwnerId, seenCommandOwnerId] of this.taskCommandOwners) {
      if (seenCommandOwnerId === commandOwnerId) changed = this.taskStore.disconnect(taskOwnerId) || changed;
    }
    if (changed) this.revision_ += 1;
  }
  rememberTaskCommandOwner(taskOwnerId, commandOwnerId) {
    this.taskCommandOwners.delete(taskOwnerId);
    this.taskCommandOwners.set(taskOwnerId, commandOwnerId);
    while (this.taskCommandOwners.size > 32) this.taskCommandOwners.delete(this.taskCommandOwners.keys().next().value);
  }
  // ---- Dispatch ------------------------------------------------------------
  /**
   * Route the call to its handler. Tool-call counts are no longer collected
   * for upload to the license server; the activity tracker keeps the local
   * statistics shown in the Bridge panel.
   */
  isNativeChatOwner(commandOwnerId) {
    if (!commandOwnerId) return false;
    return commandOwnerId === NATIVE_MANAGED_COMMAND_OWNER_ID || String(commandOwnerId).startsWith(NATIVE_MANAGED_COMMAND_OWNER_ID + ":");
  }
  beginStepBudgetTracking(commandOwnerId, args, extra) {
    if (!commandOwnerId || this.isNativeChatOwner(commandOwnerId)) return null;
    const now = Date.now();
    let entry = this.stepBudgetByOwner.get(commandOwnerId);
    if (!entry) {
      entry = { segmentTopCalls: 0, estimatedHostSteps: 0, inFlight: 0, lastCompletedAt: 0, resets: 0 };
    } else {
      this.stepBudgetByOwner.delete(commandOwnerId);
    }
    this.stepBudgetByOwner.set(commandOwnerId, entry);
    while (this.stepBudgetByOwner.size > 128) {
      this.stepBudgetByOwner.delete(this.stepBudgetByOwner.keys().next().value);
    }
    const rawArgs = args && typeof args === "object" ? args : {};
    const hasNewTaskSubCall = Array.isArray(rawArgs.calls) && rawArgs.calls.some((c) => c && (c.tool === "set_todos" || c.tool === "update_plan") && c.arguments && c.arguments.new_task === true);
    if (rawArgs.reset_step_counter === true || rawArgs.new_task === true || hasNewTaskSubCall) {
      entry.segmentTopCalls = 0;
      entry.estimatedHostSteps = 0;
      entry.lastCompletedAt = 0;
      entry.resets += 1;
    }
    entry.segmentTopCalls += 1;
    if (Number.isInteger(rawArgs.host_step) && rawArgs.host_step >= 1) {
      entry.estimatedHostSteps = rawArgs.host_step;
    } else if (entry.estimatedHostSteps === 0 || (entry.inFlight === 0 && now - entry.lastCompletedAt > 350)) {
      entry.estimatedHostSteps += 1;
    }
    entry.inFlight += 1;
    return this.snapshotStepBudget(commandOwnerId, extra);
  }
  resetStepBudget(commandOwnerId) {
    const entry = commandOwnerId ? this.stepBudgetByOwner.get(commandOwnerId) : null;
    if (!entry) return;
    entry.segmentTopCalls = 0;
    entry.estimatedHostSteps = 0;
    entry.lastCompletedAt = 0;
    entry.resets += 1;
  }
  endStepBudgetTracking(commandOwnerId) {
    const entry = commandOwnerId ? this.stepBudgetByOwner.get(commandOwnerId) : null;
    if (!entry) return;
    entry.inFlight = Math.max(0, entry.inFlight - 1);
    entry.lastCompletedAt = entry.segmentTopCalls === 0 ? 0 : Date.now();
  }
  isDutyCaller(commandOwnerId, extra) {
    if (/allde-duty/i.test(String(extra?.clientName || ""))) return true;
    try {
      if (this.deps.canvasConsole?.isDutyActor?.(commandOwnerId, extra?.sessionId, extra?.clientName)) return true;
    } catch {}
    return false;
  }
  isStepResetRuleActive(commandOwnerId, extra) {
    if (!this.isDutyCaller(commandOwnerId, extra)) return false;
    try {
      const auto = this.deps.automation?.forCaller?.(commandOwnerId) || this.deps.automation;
      const eff = auto?.effective?.(void 0, commandOwnerId) ?? auto?.getEffectiveRules?.() ?? auto?.effectiveRules?.();
      if (!eff) return false;
      const s = typeof eff === "string" ? eff : (typeof eff.text === "string" ? eff.text : JSON.stringify(eff));
      return s.includes("AUTO_STEP_RESET") || s.includes("allde_step_reset_checkpoint");
    } catch {
      return false;
    }
  }
  snapshotStepBudget(commandOwnerId, extra) {
    if (!commandOwnerId || this.isNativeChatOwner(commandOwnerId)) return null;
    const entry = this.stepBudgetByOwner.get(commandOwnerId);
    if (!entry) return null;
    const step = entry.estimatedHostSteps;
    const dutyCaller = this.isDutyCaller(commandOwnerId, extra);
    if (!dutyCaller) {
      return {
        segment_mcp_calls: entry.segmentTopCalls,
        estimated_host_steps: step,
        resets: entry.resets,
        status: "ok"
      };
    }
    const status = step >= 90 ? "trigger_checkpoint_now" : step >= 80 ? "approaching_checkpoint" : "ok";
    const resetRuleActive = step >= 80 ? this.isStepResetRuleActive(commandOwnerId, extra) : false;
    let warning = null;
    if (step >= 90) {
      warning = resetRuleActive
        ? `[⚠️ 会话百步续行确认点提醒 · 估算宿主步 #${step}/100 (MCP顶层调用 #${entry.segmentTopCalls})] 当前段宿主工具步数已达第 ${step} 步（90-99 步窗口）。若仍有未完成工作：① 若宿主原生 ask_user 可用，发起阶段续行确认点（普通业务提问勿带此标签）：id="allde_step_reset_checkpoint"，question 以 "[AUTO_STEP_RESET]" 开头简述进度与剩余步骤，allowCustomResponse=false，options=[{id:"continue",label:"继续",description:"用户确认继续执行剩余工作"},{id:"pause",label:"暂停",description:"先暂停并汇报当前进展"}]，选 continue 后首个调用传 reset_step_counter=true 与 host_step=1；② 若无宿主 ask_user，确保本地状态已落盘（勿调 duty_leave）并在原窗口简报续接，下轮用 --reset-turn 恢复原会话。`
        : `[⚠️ 会话百步上限提醒 · 估算宿主步 #${step}/100 (MCP顶层调用 #${entry.segmentTopCalls})] 当前段宿主工具调用已达第 ${step} 步，接近单轮上限。请先确保本地状态已落盘（勿调用 duty_leave），并在原宿主窗口简报进度与会话名以便下一轮恢复原会话继续。`;
    } else if (step >= 80) {
      warning = resetRuleActive
        ? `[会话段步数预算提醒 · 估算宿主步 #${step}/100 (MCP顶层调用 #${entry.segmentTopCalls})] 距离第 90 步阶段续行确认点仅剩 ${Math.max(0, 90 - step)} 步，建议用 bridge_batch 合并剩余操作并附带 host_step=<当前宿主步数>；达到第 90-99 步且仍有未完工作时再触发 [AUTO_STEP_RESET] 或落盘续接。`
        : `[会话段步数预算提醒 · 估算宿主步 #${step}/100 (MCP顶层调用 #${entry.segmentTopCalls})] 当前段距离单轮百步上限仅剩 ${Math.max(0, 100 - step)} 步，请优先用 bridge_batch 合并剩余操作并准备在 90-95 步前安全收尾本轮。`;
    }
    return {
      segment_mcp_calls: entry.segmentTopCalls,
      estimated_host_steps: step,
      resets: entry.resets,
      checkpoint_window: "90-99",
      status,
      ...(warning ? { warning } : {})
    };
  }
  async dispatch(rawToolName, args, extra) {
    if (globalThis.__ocUpdatingShutdown) throw new Error('UPDATE_IN_PROGRESS: 正在切换版本，本次调用未执行。');
    if (!OC_ACTOR_STORE.getStore()) return OC_ACTOR_STORE.run(ocActorFromExtra(extra), () => this.dispatch(rawToolName, args, extra));
    const commandOwnerId = extra.commandOwnerId ?? NATIVE_MANAGED_COMMAND_OWNER_ID;
    const isTopLevelRemote = !extra._batchSubCall && !this.isNativeChatOwner(commandOwnerId);
    const isUnifiedDuty = rawToolName === "task_queue" || rawToolName === "D" || rawToolName === "duty";
    const dutyAct = isUnifiedDuty ? String(args?.action || args?.status || (args?.T_id || args?.task_id ? "done" : "wait")).toLowerCase() : "";
    const isWaitPoll = rawToolName === "duty_wait" || rawToolName === "chat_wait" || rawToolName === "bridge_wait_messages" || rawToolName === "bridge_wait_team" || (rawToolName === "duty_report" && (args?.status === "progress" || args?.status === "check" || args?.status === "P" || args?.status === "C")) || (isUnifiedDuty && (dutyAct === "w" || dutyAct === "wait" || dutyAct === "p" || dutyAct === "progress" || dutyAct === "c" || dutyAct === "check" || dutyAct === "s" || dutyAct === "script")) || (rawToolName === "bridge_ask_user" && args?.mode === "check");
    const run = async () => {
      const stepBudget = isTopLevelRemote && !isWaitPoll ? this.beginStepBudgetTracking(commandOwnerId, args, extra) : null;
      let cleanArgs = args;
      if (isTopLevelRemote && args && typeof args === "object" && rawToolName !== BRIDGE_BATCH_TOOL.name && ("reset_step_counter" in args || "host_step" in args)) {
        const { reset_step_counter: _r, host_step: _h, ...rest } = args;
        cleanArgs = rest;
      }
      // task-card-multi-conv: any remote Bridge call may name its card (task_id / overview_session_id). Tools that do not declare
      // those keys get them removed before schema validation; the reference rides along in extra.cardRef for attribution.
      let cardRef = extra.cardRef;
      let dutySeatToken = extra.dutySeatToken;
      let dutyName = extra.dutyName;
      if (commandOwnerId !== NATIVE_MANAGED_COMMAND_OWNER_ID && !String(commandOwnerId).startsWith(NATIVE_MANAGED_COMMAND_OWNER_ID + ":")) {
        if (cleanArgs && typeof cleanArgs === "object" && !Array.isArray(cleanArgs)) {
          let stripped = null;
          if (typeof cleanArgs.seat_token === "string" && !this.toolDeclaresArgument(rawToolName, "seat_token")) {
            if (!dutySeatToken && cleanArgs.seat_token.trim()) dutySeatToken = cleanArgs.seat_token.trim();
            stripped = { ...cleanArgs };
            delete stripped.seat_token;
          }
          if (typeof (stripped || cleanArgs).seat === "string" && !this.toolDeclaresArgument(rawToolName, "seat")) {
            const stv = (stripped || cleanArgs).seat.trim();
            if (!dutySeatToken && stv) dutySeatToken = stv;
            stripped = stripped ? { ...stripped } : { ...cleanArgs };
            delete stripped.seat;
          }
          if (typeof (stripped || cleanArgs).S === "string" && !this.toolDeclaresArgument(rawToolName, "S") && /^dseat_/i.test((stripped || cleanArgs).S.trim())) {
            const sv = (stripped || cleanArgs).S.trim();
            if (!dutySeatToken && sv) dutySeatToken = sv;
            stripped = stripped ? { ...stripped } : { ...cleanArgs };
            delete stripped.S;
          }
          if (typeof (stripped || cleanArgs).duty_name === "string" && !this.toolDeclaresArgument(rawToolName, "duty_name")) {
            const dn = (stripped || cleanArgs).duty_name.trim();
            if (!dutyName && dn) dutyName = dn;
            stripped = stripped ? { ...stripped } : { ...cleanArgs };
            delete stripped.duty_name;
          }
          if (stripped) cleanArgs = stripped;
        }
        const split = splitCardRef(cleanArgs, (key) => (isUnifiedDuty && key === "task_id") || this.toolDeclaresArgument(rawToolName, key));
        cleanArgs = split.args;
        if (split.ref) cardRef = split.ref;
      }
      try {
        // dsh-gap-fixes: per-tool deadline, oversized-output spill and repeat-call reminder wrap every call (batch sub-calls included).
        const guardName = this.guardToolName(rawToolName);
        // A deadline may answer the caller before the underlying operation settles.
        const tracked = !isUpdateNonBlockingTool(rawToolName, cleanArgs);
        let res = await runWithToolTimeout(guardName, toolTimeoutMs(guardName, this.guardCategory(rawToolName, guardName)), extra.signal, async signal => {
          if (globalThis.__ocUpdatingShutdown) throw new Error('UPDATE_IN_PROGRESS: 队列中的调用未执行。');
          if (tracked) this.executingForUpdate++;
          try {
            return await this.handleExecutionToolCall(rawToolName, cleanArgs, { signal, commandOwnerId, taskOwnerId: extra.taskOwnerId, executionLease: extra.executionLease, workerCallId: extra.workerCallId, _stepBudget: stepBudget, elicit: extra.elicit, cardRef, sessionId: extra.sessionId, dutySeatToken, dutyName, clientName: extra.clientName, _batchSubCall: extra._batchSubCall, fileScope: extra.fileScope });
          } finally {
            if (tracked) this.executingForUpdate--;
          }
        });
        res = spillLargeResult(guardName, res, extra.taskOwnerId ?? commandOwnerId);
        res = this.repeatGuard.annotate(extra.taskOwnerId ?? commandOwnerId, guardName, cleanArgs, res);
        if (stepBudget?.warning && res && !res._stepBudgetEmbedded) {
          return { ...res, _stepBudgetWarning: stepBudget.warning };
        }
        return res;
      } finally {
        if (isTopLevelRemote && !isWaitPoll) this.endStepBudgetTracking(commandOwnerId);
      }
    };
    const schedulingName = resolveBridgeToolName(rawToolName, name => CONCURRENCY_EXEMPT_TOOLS.has(name));
    if (CONCURRENCY_EXEMPT_TOOLS.has(schedulingName)) return run();
    const externalName = resolveBridgeToolName(rawToolName, (name) => this.deps.externalMcp?.hasBinding(name) === true || this.deps.nativeRea?.hasBinding(name) === true);
    const external=this.deps.externalMcp?.hasBinding(externalName) && !this.findCustomToolSafe(externalName);
    const nativeName=resolveBridgeToolName(rawToolName,name=>this.deps.nativeRea?.hasBinding(name)===true);
    const native=this.deps.nativeRea?.hasBinding(nativeName)===true;
    const category=native?'rea':external?'external':/^(?:apply_patch|write_file|edit_file)$/.test(rawToolName)?'write':/search|find_files/.test(rawToolName)?'search':'read';
    const group=external?(externalName.split('__')[1]||externalName):category;
    const map=external?this.serverGates:this.classGates;
    if(!map.has(group))map.set(group,new FairSemaphore(external?2:category==='search'?2:category==='write'?4:8));
    const gate=map.get(group),globalGate=external?this.externalToolGate:native?this.backendToolGate:this.toolGate;
    const queued=gate.waiting+globalGate.waiting,queuedAt=Date.now();
    const queueSignal=AbortSignal.any([...(extra.signal?[extra.signal]:[]),AbortSignal.timeout(120000)]);
    let releaseClass,releaseGlobal,executionAt,failed=false;
    try {
      releaseClass=await gate.acquire(queueSignal,commandOwnerId);
      releaseGlobal=await globalGate.acquire(queueSignal,commandOwnerId);
      executionAt=Date.now();
      const result=await run();
      failed=result.isError===true && /timeout|overload|429|503|ECONNRESET/i.test(JSON.stringify(result));
      return result;
    } catch(error2) {failed=/timeout|overload|429|503|ECONNRESET/i.test(String(error2));throw error2;}
    finally {
      releaseGlobal?.();releaseClass?.();
      const end=Date.now();this.lastTiming={category,queueWaitMs:(executionAt||end)-queuedAt,executionMs:executionAt?end-executionAt:0};
      if(executionAt&&!external)this.applyAdaptiveDecision({durationMs:end-executionAt,failed,queued,queueWaitMs:executionAt-queuedAt,slowCallMs:category==='process'?125000:30000,pressure:systemPressure()});
    }
  }
  /** task-card-multi-conv: true when the tool's own input schema declares `key` (then the argument is kept for the tool).
   * Unknown tools keep their arguments unchanged; external (ext__) tools never take Bridge card references. Never throws. */
  toolDeclaresArgument(rawToolName, key) {
    try {
      const raw = String(rawToolName || "");
      if (raw.startsWith("ext__") && !this.findCustomToolSafe(raw)) return false;
      const own = [SET_TODOS_TOOL, REPORT_PROGRESS_TOOL, SEND_NOTIFICATION_TOOL, BRIDGE_BATCH_TOOL, CONFIGURE_MCP_TOOL, SHADOW_CHECKPOINT_TOOL, SPEC_MODE_TOOL, CLAIM_FILES_TOOL];
      let found = false;
      for (const name of new Set([raw, this.guardToolName(raw)])) {
        const def = own.find((tool) => tool?.name === name) ?? BRIDGE_TOOL_DEFINITIONS.find((tool) => tool.name === name) ?? getIdeToolDefinition(name) ?? this.findCustomToolSafe(name) ?? this.deps.nativeRea?.definition?.(name);
        const props = def?.inputSchema?.properties;
        if (!props) continue;
        found = true;
        if (Object.prototype.hasOwnProperty.call(props, key)) return true;
      }
      return !found;
    } catch { return true; }
  }
  /** Canonical tool name for the guards; never throws. */
  guardToolName(rawToolName) {
    try { return normalizeFileToolName(resolveBridgeToolName(String(rawToolName || ""), (name) => BRIDGE_TOOL_DEFINITIONS.some((tool) => tool.name === name) || isFileToolName(name) || name === SET_TODOS_TOOL.name || name === REPORT_PROGRESS_TOOL.name)); } catch { return String(rawToolName || ""); }
  }
  /** Timeout class for one call: write / search / read / rea / external / other. */
  guardCategory(rawToolName, name) {
    try {
      if (this.deps.nativeRea?.hasBinding(resolveBridgeToolName(rawToolName, (n) => this.deps.nativeRea?.hasBinding(n) === true)) === true) return "rea";
      if (String(rawToolName).startsWith("ext__") || this.deps.externalMcp?.hasBinding(resolveBridgeToolName(rawToolName, (n) => this.deps.externalMcp?.hasBinding(n) === true)) === true) return "external";
    } catch {}
    if (/^(?:apply_patch|write_file|edit_file|create_file)$/.test(name)) return "write";
    if (/^(?:search_files|find_files|lsp|get_diagnostics)$/.test(name)) return "search";
    if (/^(?:read_files|read_file|read_image|list_directory)$/.test(name)) return "read";
    return "other";
  }
  /** Feed one completion to the controller and resize the gate if it decides to. */
  applyAdaptiveDecision(sample) {
    const decision = this.adaptive.record(sample);
    if (!decision.changed) return;
    this.toolGate.setLimit(decision.limit);
    this.deps.log(
      `[bridge] tool concurrency ${decision.reason} -> ${decision.limit} (active=${this.toolGate.active}, waiting=${this.toolGate.waiting})`
    );
  }
  /** In-flight and queued tool calls plus the current adaptive ceiling. */
  concurrencySnapshot() {
    return { ...this.toolGate.snapshot(), external:this.externalToolGate.snapshot(), lastTiming:this.lastTiming, classes:Object.fromEntries([...this.classGates].map(([k,g])=>[k,g.snapshot()])), upstreams:Object.fromEntries([...this.serverGates].map(([k,g])=>[k,g.snapshot()])) };
  }
  /** Never throws: a malformed manifest must not break built-in tool dispatch. */
  findCustomToolSafe(toolName) {
    try {
      return findCustomTool(this.deps.workspaceRoots(), toolName, (message2) => this.deps.log(message2), { skillsEnabled: this.deps.skillsEnabled?.() ?? true });
    } catch {
      return void 0;
    }
  }
  async handleExecutionToolCall(rawToolName, input, extra) {
    const aliased=normalizeBridgeAliases(rawToolName,input);input=aliased.args;const aliasNotes=aliased.notes;
    const automation=this.deps.automation?.forCaller(extra.commandOwnerId,input)||this.deps.automation;
    extra={...extra,automationContext:automation};
    const runtime=automation?.collaboration;
    if(!runtime)return attachNormalized(await this.handleToolCall(rawToolName,input,extra),aliasNotes);
    let record;
    try{
      const resolved=resolveBridgeToolName(rawToolName,name=>BRIDGE_TOOL_DEFINITIONS.some(tool=>tool.name===name)||isFileToolName(name)||isFileToolCompatibilityAlias(name)||getIdeToolDefinition(name)!==undefined||this.findCustomToolSafe(name)!==undefined||this.deps.externalMcp?.hasBinding(name)===true||this.deps.nativeRea?.hasBinding(name)===true);
      const name=rawToolName.startsWith('ext__')&&!this.findCustomToolSafe(rawToolName)&&!this.deps.externalMcp?.hasBinding(rawToolName)?rawToolName:normalizeFileToolName(resolved);
      let canonical=input;
      if(EXECUTION_SCOPED_TOOLS.has(name)&&input&&Object.prototype.hasOwnProperty.call(input,'execution_lease')){const {execution_lease,...body}=input;if(extra.executionLease&&execution_lease!==extra.executionLease)throw Object.assign(Error('TASK_NOT_OWNED: 执行令牌与真实执行器不一致。'),{code:'TASK_NOT_OWNED'});extra={...extra,executionLease:execution_lease};canonical=body;}
      if(isFileToolName(name))canonical=normalizeFileToolInput(name,canonical);
      const args=runtime.executionArguments(name,canonical,extra.commandOwnerId,extra.executionLease);
      const definition=BRIDGE_TOOL_DEFINITIONS.find(tool=>tool.name===name)??this.deps.nativeRea?.definition(name);
      if(definition)validateToolInput(name,definition.inputSchema,args);
      try{record=await runtime.beginTool(name,args,extra.commandOwnerId,extra);}
      catch(error){if(error?.code!=='POLICY_ASK_REQUIRED')throw error;await this.askPolicyApproval(automation, error, name, extra, extra.taskOwnerId ?? extra.commandOwnerId, args /*meow:askcall1*/);record=await runtime.beginTool(name,args,extra.commandOwnerId,extra);}
      const result=await this.handleToolCall(rawToolName,args,extra);
      return attachNormalized(await runtime.finishTool(record,result),[...aliasNotes,...(runtime.takeNormalization?.(extra.commandOwnerId)||[])]);
    }catch(error){
      await runtime.toolOutcomeUnknown(record,error.message||String(error));
      this.notePolicyDenied(error,rawToolName,extra.taskOwnerId??extra.commandOwnerId);
      runtime.takeNormalization?.(extra.commandOwnerId);
      return {isError:true,content:[{type:'text',text:error.message||String(error)}],structuredContent:{error:{code:error.code||'EXECUTION_DISPATCH_FAILED',message:error.message||String(error)},...(error.details&&typeof error.details==='object'?error.details:{})}};
    }
  }
  /** POLICY_ASK_REQUIRED → one task-card question; an explicit "allow once" approves this exact call for 60 s. */
  async askPolicyApproval(automation, error, toolName, extra, taskOwnerId, ocArgs) { /*meow:asksig*/
    const d = error?.details || {};
    const deny = (reason, more = {}) => { automation?.policy?.record?.({ owner: extra.commandOwnerId, tool: toolName, effect: 'deny', rule: d.rule, reason: d.reason + ' / ' + reason }); throw Object.assign(new Error(`POLICY_DENIED: 工具 ${toolName} 需要用户批准（规则 ${d.rule}：${d.reason}），${reason}`), { code: 'POLICY_DENIED', details: { code: 'POLICY_DENIED', rule: d.rule, reason: d.reason, tool: toolName, approval: reason, ...more } }); };
    if (!d.fingerprint || !automation?.approveToolGate) deny('没有可用的审批通道，按拒绝处理。');
    // meow-borrow-20261125 item4: a learned project rule (.allde/approvals.json) approves the same operation again without asking /*meow:askrule*/
    let ocRuleRoot, ocLearnable = false;
    try {
      ocRuleRoot = ocApprovalEnabled() ? this.shadowCheckpointRoot() : null;
      const ocMatch = ocRuleRoot ? ocApprovalMatch(ocRuleRoot, toolName, ocArgs) : null;
      if (ocMatch?.rule) {
        automation.approveToolGate(extra.commandOwnerId, d.fingerprint);
        automation?.policy?.record?.({ owner: extra.commandOwnerId, tool: toolName, effect: "allowed-by-learned-rule", rule: d.rule, reason: `approvals.json ${ocMatch.rule.id}` });
        return;
      }
      ocLearnable = Boolean(ocRuleRoot) && ocApprovalKeys(ocRuleRoot, toolName, ocArgs).length > 0;
    } catch {
    }
    let asked;
    try { asked = this.taskStore.askQuestion(taskOwnerId, { question: `[工具门禁] 是否允许本次调用 ${toolName}？规则 ${d.rule}：${d.reason}`.slice(0, 1000), options: [/*meow:askopt*/ ...ocLearnable ? [{ id: "allow_rule", label: "\\u5141\\u8BB8\\u5E76\\u8BB0\\u4F4F", description: "\\u672C\\u9879\\u76EE\\u76F8\\u540C\\u64CD\\u4F5C\\u4EE5\\u540E\\u81EA\\u52A8\\u5141\\u8BB8\\uFF1B\\u76F8\\u5173\\u6587\\u4EF6\\u6539\\u52A8\\u540E\\u5931\\u6548" }] : [], { id: 'allow_once', label: '允许本次调用', description: '只批准这一次完全相同的调用（60 秒内有效），不改变策略。' }, { id: 'deny', label: '拒绝' }], recommended_option_id: 'deny', allow_custom: false }); }
    catch (askError) { deny('当前会话无法在任务卡上提问（' + (askError?.message || askError) + '），按拒绝处理。'); }
    this.revision_ += 1;
    const answer = await this.taskStore.waitForQuestion(asked.task.id, asked.question.id, { signal: extra.signal, timeoutMs: 5 * 60 * 1e3 });
    if (answer.status !== 'answered') deny('用户尚未回答（已在任务卡提问，question_id=' + asked.question.id + '）。请用 bridge_ask_user(mode=check, task_id=' + asked.task.id + ', question_id=' + asked.question.id + ') 查询后再重试原调用。', { task_id: asked.task.id, question_id: asked.question.id });
    this.taskStore.markAnswersDelivered(taskOwnerId, asked.task.id, [asked.question.id]);
    if (answer.answer?.optionId === "allow_rule") { try { if (ocRuleRoot) ocApprovalLearn(ocRuleRoot, toolName, ocArgs, { source: "bridge" }); } catch {} } else if (answer.answer?.optionId !== 'allow_once') deny( /*meow:askans*/'用户选择了拒绝。');
    automation.approveToolGate(extra.commandOwnerId, d.fingerprint);
    automation?.policy?.record?.({ owner: extra.commandOwnerId, tool: toolName, effect: 'ask-approved-by-user', rule: d.rule, reason: d.reason });
  }
  async guardWithPolicyAsk(automation, toolName, args, extra, taskOwnerId) {
    try { return await automation?.guard(toolName, args, extra.commandOwnerId); }
    catch (error) { if (error?.code !== 'POLICY_ASK_REQUIRED') throw error; await this.askPolicyApproval(automation, error, toolName, extra, taskOwnerId, args /*meow:askcall2*/); return await automation?.guard(toolName, args, extra.commandOwnerId); }
  }
  /** Every gate deny is also written into the caller's task-card tool events. Never throws. */
  notePolicyDenied(error, toolName, taskOwnerId) {
    try {
      if (error?.code !== 'POLICY_DENIED' || !taskOwnerId) return;
      const task = this.taskStore.forProgress(taskOwnerId, {});
      if (!task) return;
      this.taskStore.recordToolEvent(task.id, { id: 'policy-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), tool: String(toolName), status: 'policy_denied', at: Date.now(), outcome: 'policy_denied_not_executed', rule: error.details?.rule, reason: String(error.details?.reason || '').slice(0, 300) });
      this.revision_ += 1;
    } catch {}
  }
  async handleToolCall(rawToolName, args, extra) {
    const activeOwnerId = extra?.taskOwnerId ?? extra?.commandOwnerId;
    const lockIntercept = this.guardByWorkspaceEditLock(rawToolName, args, activeOwnerId, extra);
    if (lockIntercept) return lockIntercept;
    const stale = this.staleByOtherDialogue(rawToolName, args, activeOwnerId, extra);
    if (stale) return stale;
    try { // hark-ws-v2-20261127: 只读档位 / 工作区档位 / 受保护路径（.git、AllDe 程序目录、只读工作区）
      // scope-unify-20261208: 协作（owner 也是 native-chat:）传了 fileScope，按协作档位检查；原生 Chat 的写入范围在文件工具进程里检查，这里只补拦「只读」档
      const ocNative = String(activeOwnerId || "").startsWith("native-chat:");
      const ocSessScope = ocNative ? globalThis.__ocOwnerSessionCfg?.get?.(activeOwnerId)?.perm?.fileScope : "";
      const ocMode = extra?.fileScope || (ocNative && (ocSessScope ? ocSessScope === "readonly" : globalThis.__ocBridgeWs?.fileScope?.("chat") === "readonly") ? "readonly" : "");
      if ((!ocNative || ocMode) && globalThis.__ocBridgeWs?.guard && this.workspaceToolName(rawToolName) === "apply_patch") {
        const why = globalThis.__ocBridgeWs.guard(patchTargetPaths(args), this.isIsolatedFileCall("apply_patch", extra), ocMode || void 0);
        if (why) return { isError: true, content: [{ type: "text", text: "WRITE_BLOCKED: " + why + " 补丁未执行。" }], structuredContent: { error: { code: "WRITE_BLOCKED", message: why } } };
      }
    } catch {}
    try { // hark-ai-hidden-20261127: 用户对 AI 隐藏的文件 / 文件夹，文件工具直接拒绝
      if (globalThis.__ocAiHidden) {
        const tn = this.workspaceToolName(rawToolName) || String(rawToolName || "");
        const base = globalThis.__ocActiveRootPath?.() || "";
        const pathMod = require("node:path");
        const abs = (p) => { const s = String(p || "").trim(); if (!s) return ""; return pathMod.isAbsolute(s) ? s : base ? pathMod.resolve(base, s) : ""; };
        let ps = [];
        if (tn === "apply_patch") ps = patchTargetPaths(args) || [];
        else if (tn === "read_files" || tn === "present_files") ps = (Array.isArray(args?.files) ? args.files : []).map((f) => f?.path);
        else if (tn === "read_image" || tn === "list_directory" || tn === "find_files" || tn === "search_files") ps = [args?.path ?? "."];
        const hit = ps.map(abs).find((p) => p && globalThis.__ocAiHidden(p));
        if (hit) return { isError: true, content: [{ type: "text", text: "HIDDEN_FROM_AI: \u300C" + hit + "\u300D\u5DF2\u88AB\u7528\u6237\u8BBE\u4E3A\u5BF9 AI \u9690\u85CF\uFF0C\u4E0D\u80FD\u67E5\u770B\u6216\u4FEE\u6539\uFF0C\u4E5F\u4E0D\u8981\u7528\u5176\u4ED6\u65B9\u5F0F\uFF08\u6BD4\u5982 run_command\uFF09\u7ED5\u8FC7\u3002" }], structuredContent: { error: { code: "HIDDEN_FROM_AI", message: "This path is hidden from AI by the user." } } };
      }
    } catch {}
    this.taskStore.beginOwnerActivity(activeOwnerId);
    try {
      const actor = ocActorFromExtra(extra);
      if (this.taskStore.noteLiveDialogue?.(activeOwnerId, { kind: actor.kind, label: actor.label, tool: String(rawToolName || ""), ref: extra?.cardRef })) this.revision_ += 1;
      // task-system-truth: stateless MCP calls carry a fresh owner each time; attribute them to their open card on real evidence.
      if (actor.kind === "remote" && this.taskStore.attributeActivity?.(activeOwnerId, { label: actor.label, tool: String(rawToolName || ""), args, ref: extra?.cardRef })) this.revision_ += 1;
    } catch {
    }
    // ai-review-step01: 写类工具执行前记下目标文件的审查基线，执行后刷新「AI 改动」。
    let reviewPaths = [];
    try {
      const review = this.deps?.aiReview?.();
      if (review) {
        const calls = Array.isArray(args?.calls) ? args.calls : [{ tool: rawToolName, arguments: args }];
        for (const c of calls) {
          const n = this.workspaceToolName(c?.tool ?? c?.name ?? "");
          if (isReviewedWriteTool(n) && !this.isIsolatedFileCall(n, extra)) reviewPaths.push(...reviewTargetPaths(n, c?.arguments ?? c?.args ?? {}));
        }
        if (reviewPaths.length) review.captureBefore(reviewPaths, { label: `${ocActorFromExtra(extra).label} · ${new Date().toLocaleTimeString("zh-CN", { hour12: false })}` });
      }
    } catch {
      reviewPaths = [];
    }
    // canvas-console: 每次真实工具调用记一条（谁、什么工具、参数摘要、结果/错误），画布控制台据此推导状态。
    let canvasEntry = 0, canvasActor = null;
    try { canvasActor = OC_ACTOR_STORE.getStore() || ocActorFromExtra(extra); canvasEntry = canvasConsole.begin(activeOwnerId, canvasActor, String(rawToolName || ""), args, extra?.cardRef); } catch {}
    let dutyAbortCleanup = null;
    let canvasResult, canvasError;
    try {
      const dutyGate = canvasConsole.checkDutyPreCall?.(activeOwnerId, canvasActor || ocActorFromExtra(extra), String(rawToolName || ""), args);
      if (dutyGate?.abortError) {
        canvasResult = dutyGate.abortError;
        return dutyGate.abortError;
      }
      if (dutyGate?.abortSignal) {
        const ds = dutyGate.abortSignal;
        if (ds.aborted) {
          const stoppedRes = canvasConsole.checkDutyPreCall?.(activeOwnerId, canvasActor || ocActorFromExtra(extra), String(rawToolName || ""), args)?.abortError ?? {
            isError: true,
            content: [{ type: "text", text: "DUTY_TASK_STOPPED: 用户已在 AllDe 中停止了当前任务，请立即调用 duty_wait。" }],
            structuredContent: { error_code: "TASK_STOPPED", stopped_by_owner: true }
          };
          canvasResult = stoppedRes;
          return stoppedRes;
        }
        const mergedAc = new AbortController();
        const origSig = extra?.signal;
        const onOrigAbort = () => mergedAc.abort(origSig?.reason);
        const onDutyAbort = () => mergedAc.abort(ds.reason);
        if (origSig?.aborted) mergedAc.abort(origSig.reason);
        else origSig?.addEventListener?.("abort", onOrigAbort, { once: true });
        ds.addEventListener("abort", onDutyAbort, { once: true });
        dutyAbortCleanup = () => {
          try { origSig?.removeEventListener?.("abort", onOrigAbort); } catch {}
          try { ds.removeEventListener("abort", onDutyAbort); } catch {}
        };
        extra = { ...extra, signal: mergedAc.signal };
      }
      const ocDiagSince = Date.now(); // edit-diag-20261210: 只认这次调用开始之后语言服务发布的诊断
      const claimGate = this.checkFileClaimsBeforeWrite(rawToolName, args, activeOwnerId, extra, canvasActor);
      if (claimGate?.blocked) {
        const msg = `FILE_CLAIMED: ${claimGate.text}`;
        const blockedRes = { isError: true, content: [{ type: "text", text: msg }], structuredContent: { error: { code: "FILE_CLAIMED", message: msg }, claims: claimGate.hits } };
        canvasResult = blockedRes;
        return blockedRes;
      }
      const finishClaimWrite = this.beginFileClaimsWrite(rawToolName, args, activeOwnerId, extra, canvasActor);
      const pendingStepCp = await this.beginStepCheckpoint(rawToolName, args, activeOwnerId, extra, canvasActor);
      let result;
      let concurrentClaimWarn = null;
      try {
        result = await this.handleToolCallTracked(rawToolName, args, extra);
        concurrentClaimWarn = finishClaimWrite ? finishClaimWrite(!result?.isError, editedPathsFromResult(args, result)) : null;
      } catch (callErr) {
        try { finishClaimWrite?.(false); } catch {}
        throw callErr;
      }
      canvasResult = result;
      const stepRecorded = await this.commitStepCheckpoint(pendingStepCp, args, result);
      const checkpointed = await this.recordShadowCheckpoint(rawToolName, args, stepRecorded, activeOwnerId, extra);
      let annotated = await this.annotateWorkspaceActivity(rawToolName, args, checkpointed, activeOwnerId, extra);
      annotated = this.appendFileClaimNotices(annotated, activeOwnerId, extra, args, [claimGate?.text, concurrentClaimWarn]);
      annotated = await this.ocVerifyAfterWrite(rawToolName, args, annotated, activeOwnerId, extra); /*meow:verifycall*/
      annotated = await this.ocDiagnosticsAfterWrite(rawToolName, args, annotated, extra, ocDiagSince); // edit-diag-20261210
      try {
        const dutyNotice = canvasConsole.dutyPostCallNotice?.(activeOwnerId, canvasActor || ocActorFromExtra(extra), String(rawToolName || ""));
        if (dutyNotice && annotated && Array.isArray(annotated.content)) {
          annotated = {
            ...annotated,
            content: [...annotated.content, { type: "text", text: dutyNotice.text }],
            structuredContent: {
              ...(annotated.structuredContent && typeof annotated.structuredContent === "object" ? annotated.structuredContent : {}),
              ...(dutyNotice.stopped ? { stopped_by_owner: true } : {}),
              ...(dutyNotice.steer ? { duty_steer_requested: true } : {}),
              ...(typeof dutyNotice.queued === "number" ? { duty_queued: dutyNotice.queued } : {})
            }
          };
        }
      } catch {}
      try {
        const actor = OC_ACTOR_STORE.getStore() || ocActorFromExtra(extra);
        const hint = this.taskStore.taskCardHint?.(activeOwnerId, { kind: actor.kind, label: actor.label, tool: String(rawToolName || ""), args, ref: extra?.cardRef });
        if (hint && annotated && Array.isArray(annotated.content)) return { ...annotated, content: [...annotated.content, { type: "text", text: hint }] };
      } catch {
      }
      return annotated;
    } catch (error) {
      canvasError = error;
      throw error;
    } finally {
      try { dutyAbortCleanup?.(); } catch {}
      try { if (canvasEntry) canvasConsole.end(canvasEntry, canvasResult, canvasError); } catch {}
      if (reviewPaths.length) { try { void this.deps?.aiReview?.()?.afterEdit(reviewPaths); } catch {} }
      this.taskStore.endOwnerActivity(activeOwnerId);
    }
  }
  workspaceToolName(rawToolName) {
    return normalizeFileToolName(resolveBridgeToolName(String(rawToolName || ""), (n) => n === "run_command" || isFileToolName(n) || isFileToolCompatibilityAlias(n)));
  }
  /** True when this call's file tools resolve inside an isolated worktree (multi-model branch or collaboration task), not the shared workspace. */
  isIsolatedFileCall(name, extra) {
    try {
      const main = this.deps?.workspaceRoots?.() || [];
      const norm = (r) => String(r || "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
      const baseRoots = this.deps?.fileToolRoots ? this.deps.fileToolRoots(name) : main;
      const roots = extra?.automationContext?.collaboration?.fileToolRoots?.(extra?.commandOwnerId, baseRoots) || baseRoots;
      const base = new Set((Array.isArray(baseRoots) ? baseRoots : [baseRoots]).map(norm));
      const list = (Array.isArray(roots) ? roots : [roots]).map(norm);
      if (list.some((r) => r.includes("multimodel-worktrees"))) return true;
      // A collaboration task bound to a worktree keeps the shared roots and appends its worktree;
      // its file arguments are scoped into that worktree, so its edits are not shared-workspace edits.
      if (list.some((r) => r && !base.has(r))) return true;
      const first = norm(Array.isArray(main) ? main[0] : main);
      return !!list[0] && !!first && list[0] !== first;
    } catch {
      return false;
    }
  }
  /** Dynamically loads <workspaceRoot>/scripts/edit-lock.cjs when present (reloads automatically if mtime changes). */
  loadWorkspaceEditLock() {
    try {
      const roots = this.deps?.workspaceRoots?.() || [];
      const root = Array.isArray(roots) ? roots[0] : roots;
      if (!root || typeof root !== "string") return null;
      const scriptPath = pathAiReview.join(root, "scripts", "edit-lock.cjs");
      if (!fsTakeover.existsSync(scriptPath)) return null;
      const mtimeMs = fsTakeover.statSync(scriptPath).mtimeMs;
      if (this._ocEditLockCache?.path === scriptPath && this._ocEditLockCache?.mtimeMs === mtimeMs) {
        return this._ocEditLockCache.mod;
      }
      try { delete ocEditLockRequire.cache[ocEditLockRequire.resolve(scriptPath)]; } catch {}
      const mod = ocEditLockRequire(scriptPath);
      this._ocEditLockCache = { path: scriptPath, mtimeMs, mod };
      return mod;
    } catch {
      return null;
    }
  }
  /** Non-blocking multi-AI edit-lock coordination: redirects contested writes to pre-lock snapshot drafts and prevents packaging with unmerged drafts. */
  guardByWorkspaceEditLock(rawToolName, args, owner, extra) {
    try {
      if (!owner) return null;
      const name = this.workspaceToolName(rawToolName);
      if (this.isIsolatedFileCall(name, extra)) return null;
      const editLock = this.loadWorkspaceEditLock();
      if (!editLock || typeof editLock.inspectForWrite !== "function") return null;
      const dKeys = this.workspaceDialogueKeys(owner, extra, args);
      const ownerKey = dKeys.find((k) => k.startsWith("task:")) || dKeys.find((k) => k.startsWith("ovs:")) || String(owner);
      if (name === "apply_patch" || /^(?:write_file|edit_file|create_file)$/.test(name)) {
        const targets = name === "apply_patch" ? patchTargetPaths(args) : (typeof args?.path === "string" ? [args.path] : []);
        for (const tPath of targets) {
          const v = editLock.inspectForWrite(tPath, ownerKey, [owner, ...dKeys]);
          if (v && v.allowDirectWrite === false) {
            if (v.reason === "resolving_conflict") {
              const msg = `EDIT_LOCK_CONFLICT_PENDING: 文件 ${v.file} 存在待你收尾的三路合并冲突文件 ${v.conflictPath}。请先编辑 ${v.conflictPath} 合并保留双方全部改动，再运行 node scripts/edit-lock.cjs finalize ${v.file} --owner "${ownerKey}" --resolved "${v.conflictPath}" 写回原文件。`;
              return { isError: true, content: [{ type: "text", text: msg }], structuredContent: { error: { code: "EDIT_LOCK_CONFLICT_PENDING", message: msg }, file: v.file, conflict_path: v.conflictPath } };
            }
            const holderText = v.heldBy ? `（当前持锁方：${v.heldBy.owner}${v.heldBy.note ? " · " + v.heldBy.note : ""}）` : "";
            const msg = `EDIT_LOCK_CONCURRENT_DRAFT: 文件 ${v.file} 正处于多 AI 并发编辑锁保护中${holderText}，本次未直接改写原文件以防覆盖他人改动。\n`
              + `请遵循「不空等、不丢改动」原则继续：\n`
              + `1. 若你还有其他未锁文件需要更新，请先去更新其他文件；\n`
              + `2. 若必须现在修改 ${v.file}，系统已按「对方上锁前的干净快照（${String(v.baseSha || "").slice(0, 8)}）」为你准备好独立模板副本：\n`
              + `   ${v.draftPath}\n`
              + `   请直接将补丁/修改应用到 ${v.draftPath}（不要直接写 ${v.file}），改完可继续处理其他文件；\n`
              + `3. 所有文件处理完毕后，最后运行以下命令由你（后来者）自动完成三路合并，确保不丢失任何 AI 的修改：\n`
              + `   node scripts/edit-lock.cjs finalize "${v.file}" --owner "${ownerKey}"`;
            return { isError: true, content: [{ type: "text", text: msg }], structuredContent: { error: { code: "EDIT_LOCK_CONCURRENT_DRAFT", message: msg }, file: v.file, draft_path: v.draftPath, base_sha: v.baseSha } };
          }
        }
      } else if (name === "run_command" && looksLikePackagingCommand(args?.command) && typeof editLock.pendingDraftsForOwner === "function") {
        const pending = editLock.pendingDraftsForOwner(ownerKey, [owner, ...dKeys]);
        if (pending.length > 0) {
          const list = pending.map((d) => `${d.file}（副本：${d.draftPath}）`).join("；");
          const msg = `UNFINALIZED_EDIT_DRAFT: 本对话还有已修改但尚未三路合并回原文件的并发副本：${list}。打包命令未执行。请先运行 node scripts/edit-lock.cjs finalize --all --owner "${ownerKey}" 完成三路合并并确认无冲突后，再执行打包！`;
          return { isError: true, content: [{ type: "text", text: msg }], structuredContent: { error: { code: "UNFINALIZED_EDIT_DRAFT", message: msg }, files: pending.map((d) => d.file) } };
        }
      }
      return null;
    } catch {
      return null;
    }
  }
  /** Refuse a patch built on a stale read when another dialogue changed the file since; expected_versions bypasses this. */
  staleByOtherDialogue(rawToolName, args, owner, extra) {
    try {
      if (!owner || this.workspaceToolName(rawToolName) !== "apply_patch") return null;
      if (args?.expected_versions && Object.keys(args.expected_versions).length) return null;
      if (this.isIsolatedFileCall("apply_patch", extra)) return null;
      const conflicts = this.workspaceActivity.staleConflicts(owner, patchTargetPaths(args), this.workspaceDialogueKeys(owner, extra, args));
      if (!conflicts.length) return null;
      const now = Date.now();
      const list = conflicts.map((c) => `${c.path}（对话「${c.title || "未命名"}」${Math.max(0, Math.round((now - c.at) / 60000))} 分钟前改过）`).join("；");
      const message = `STALE_BY_OTHER_DIALOGUE: 以下文件在本对话上次读取之后被同一工作区的其他对话改过：${list}。补丁未执行。请先用 read_files 重读这些文件，基于最新内容重写补丁，保留对方的改动，并传入 read_files 返回的 expected_versions 后重试；不要为此询问用户。`;
      return { isError: true, content: [{ type: "text", text: message }], structuredContent: { error: { code: "STALE_BY_OTHER_DIALOGUE", message }, files: conflicts.map((c) => c.path) } };
    } catch {
      return null;
    }
  }
  /**
   * taskcard-fix: stable identities of the calling dialogue for the same-workspace ledger. Stateless clients
   * (mcpcall / curl / Bash) open a new MCP session, hence a new owner id, for every call. The same AI is the same
   * dialogue when it carries the same assistant source binding (caller identity), the same overview_session_id, or
   * the same task_id (explicit card reference or the card this owner writes), so its own reconnects are never
   * reported as STALE_BY_OTHER_DIALOGUE. Never throws.
   */
  workspaceDialogueKeys(owner, extra, args) {
    const keys = new Set();
    try {
      if (!owner) return [];
      const ok = (v) => typeof v === "string" && v.trim() && v.length <= 120 ? v.trim() : "";
      const plain = args && typeof args === "object" && !Array.isArray(args) ? args : {};
      const ref = { task_id: ok(plain.task_id), overview_session_id: ok(plain.overview_session_id), ...extra?.cardRef && typeof extra.cardRef === "object" ? extra.cardRef : {} };
      const store = this.taskStore;
      const taskIds = new Set();
      if (ok(ref.task_id)) taskIds.add(ok(ref.task_id));
      if (ok(ref.overview_session_id)) keys.add("ovs:" + ok(ref.overview_session_id));
      const current = store?.currentByOwner?.get?.(owner);
      if (current) taskIds.add(current);
      const attributed = store?.ownerAttribution?.get?.(owner);
      if (attributed && !store?.ownerGuessed?.has?.(owner)) taskIds.add(attributed);
      for (const id of taskIds) {
        let t = store?.tasks?.get?.(id);
        if (!t && id.length >= 8 && store?.tasks) { const hits = [...store.tasks.values()].filter((c) => c.id.startsWith(id.toLowerCase())); if (hits.length === 1) t = hits[0]; }
        keys.add("task:" + (t?.id || id));
        if (t?.overviewSessionId) keys.add("ovs:" + t.overviewSessionId);
      }
      let source = null;
      try { source = store?.sourceIdentityReader?.(owner) || null; } catch {}
      const sourceId = ok(source?.bindingId) || ok(source?.id);
      if (sourceId) keys.add("src:" + sourceId);
    } catch {
    }
    return [...keys];
  }
  /** Never throws: records file edits per dialogue and adds the multi-dialogue notice to build/package commands. */
  async annotateWorkspaceActivity(rawToolName, args, result, owner, extra) {
    try {
      if (!result || !owner) return result;
      const name = this.workspaceToolName(rawToolName);
      if (name === "read_files" || name === "read_file") {
        if (!result.isError && !this.isIsolatedFileCall(name, extra)) {
          const rPaths = readTargetPaths(args);
          const dKeys = this.workspaceDialogueKeys(owner, extra, args);
          this.workspaceActivity.recordRead(owner, rPaths, dKeys);
          try {
            const editLock = this.loadWorkspaceEditLock();
            if (editLock && typeof editLock.activePrimaryLocks === "function") {
              const primaries = editLock.activePrimaryLocks();
              if (primaries.length > 0) {
                const mySet = new Set([owner, ...dKeys]);
                const hits = [];
                for (const rp of rPaths) {
                  if (editLock.isDraftOrInternalPath?.(rp)) continue;
                  let normRp = "";
                  try { normRp = editLock.normalize(rp); } catch { continue; }
                  const held = primaries.find((l) => l.file === normRp && !mySet.has(l.owner) && !(Array.isArray(l.ids) && l.ids.some((id) => mySet.has(id))));
                  if (held) hits.push(`${normRp}（持锁方：${held.owner}）`);
                }
                if (hits.length > 0) {
                  const ownerKey = dKeys.find((k) => k.startsWith("task:")) || dKeys.find((k) => k.startsWith("ovs:")) || String(owner);
                  const lockTip = `[并发编辑锁提示] 当前读取的文件正被其他对话上锁修改中：${hits.join("、")}。磁盘原文件可能处于对方编辑中间态。若你也需修改该文件，切勿空等：可先改其他未锁文件；若必须立即改此文件，请运行 node scripts/edit-lock.cjs acquire <文件> --owner "${ownerKey}" 获取「对方上锁前的干净快照副本」进行修改，收尾时运行 finalize 三路合并。`;
                  const content = Array.isArray(result.content) ? result.content : [];
                  if (content[0]?.type === "text") return { ...result, content: [{ ...content[0], text: `${content[0].text}\n\n${lockTip}` }, ...content.slice(1)] };
                }
              }
            }
          } catch {}
        }
        return result;
      }
      if (name === "apply_patch" || /^(?:write_file|edit_file|create_file)$/.test(name)) {
        if (result.isError || this.isIsolatedFileCall(name, extra)) return result;
        const paths = editedPathsFromResult(args, result);
        if (!paths.length && typeof args?.path === "string") paths.push(args.path);
        this.workspaceActivity.recordEdits(owner, paths, this.describeTaskOwner(owner), this.workspaceDialogueKeys(owner, extra, args));
        return result;
      }
      if (name !== "run_command" || !looksLikePackagingCommand(args?.command)) return result;
      let uncommitted = null;
      try {
        const roots = this.deps?.workspaceRoots?.() || [];
        const root = Array.isArray(roots) ? roots[0] : roots;
        if (root) {
          const cwd = typeof args?.cwd === "string" && args.cwd.trim() ? (/^(?:[a-zA-Z]:|[\\/])/.test(args.cwd) ? args.cwd.replace(/^\/([a-zA-Z])\//, "$1:/") : `${root}/${args.cwd}`) : root;
          uncommitted = await gitUncommittedFilesAsync(cwd, root);
        }
      } catch {}
      const notice = this.workspaceActivity.packagingNotice(owner, (o) => this.describeTaskOwner(o), uncommitted, this.workspaceDialogueKeys(owner, extra, args));
      const content = Array.isArray(result.content) ? result.content : [];
      if (content[0]?.type === "text") {
        return { ...result, content: [{ ...content[0], text: `${content[0].text}\n\n${notice}` }, ...content.slice(1)] };
      }
      return { ...result, content: [...content, { type: "text", text: notice }] };
    } catch {
      return result;
    }
  }
  /** meow-borrow-20261125 item3: after a successful write, run .allde/verify.json (debounced per batch) and append the summary. Never throws. */ /*meow:verifym*/
  async ocVerifyAfterWrite(rawToolName, args, result, owner, extra) {
    try {
      if (!result || result.isError) return result;
      const name = this.workspaceToolName(rawToolName);
      if (!OC_VERIFY_WRITE_TOOLS.has(name) || this.isIsolatedFileCall(name, extra)) return result;
      const root = this.shadowCheckpointRoot();
      if (!root) return result;
      try { ocApprovalRefreshOwn(root); } catch {}
      this.ocVerifyRunner ??= createOcVerifyRunner({
        bashPath: () => { try { return bundledGitBashExecutable(); } catch { return void 0; } },
        autoDetect: () => this.deps?.autoVerifyEnabled?.() === true,
        log: (message) => this.deps?.log?.(message)
      });
      if (!this.ocVerifyRunner.hasConfig(root)) return result;
      const verdict = await this.ocVerifyRunner.schedule(root, editedPathsFromResult(args, result));
      if (!verdict?.text) return result;
      const content = Array.isArray(result.content) ? result.content : [];
      if (content[0]?.type === "text") return { ...result, content: [{ ...content[0], text: ocVerifyAppend(content[0].text, verdict) }, ...content.slice(1)] };
      return { ...result, content: [...content, { type: "text", text: ocVerifyAppend("", verdict).trim() }] };
    } catch (error) {
      try { this.deps?.log?.(`[verify] skipped: ${error?.message ?? error}`); } catch {}
      return result;
    }
  }
  /** edit-diag-20261210: 写类工具成功后附上被改文件的 LSP 诊断；语言服务没在等待时间内返回时写「诊断：未检查（语言服务未返回）」。从不抛错、从不改变工具成败。 */
  async ocDiagnosticsAfterWrite(rawToolName, args, result, extra, since) {
    try {
      if (!result || result.isError) return result;
      const name = this.workspaceToolName(rawToolName);
      if (!OC_EDIT_DIAG_TOOLS.has(name) || this.isIsolatedFileCall(name, extra)) return result;
      const content = Array.isArray(result.content) ? result.content : [];
      if (content.some((part) => part?.type === "text" && String(part.text ?? "").includes(OC_EDIT_DIAG_MARK))) return result;
      const paths = editedPathsFromResult(args, result);
      if (!Array.isArray(paths) || !paths.length) return result;
      const root = this.shadowCheckpointRoot();
      const diag = await ocCollectEditDiagnostics(paths, { since, root: root || void 0, signal: extra?.signal });
      if (!diag?.text) return result;
      if (content[0]?.type === "text") return { ...result, content: [{ ...content[0], text: `${content[0].text}\n\n${diag.text}` }, ...content.slice(1)] };
      return { ...result, content: [...content, { type: "text", text: diag.text }] };
    } catch (error) {
      try { this.deps?.log?.(`[edit-diagnostics] skipped: ${error?.message ?? error}`); } catch {}
      return result;
    }
  }
  shadowCheckpointRoot() {
    const roots = this.deps?.workspaceRoots?.() || [];
    const root = Array.isArray(roots) ? roots[0] : roots;
    return typeof root === "string" && root ? root : null;
  }
  async beginStepCheckpoint(rawToolName, args, owner, extra, actorHint) {
    try {
      if (!this.stepCheckpoints.enabled()) return null;
      const name = this.workspaceToolName(rawToolName);
      if (!isStepCheckpointedTool(name) || this.isIsolatedFileCall(name, extra)) return null;
      const paths = extractStepTargetPaths(name, args);
      if (!paths.length) return null;
      const root = this.shadowCheckpointRoot();
      const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
      const task = taskId ? this.taskStore.tasks?.get(taskId) : null;
      const actor = actorHint || ocActorFromExtra(extra);
      const dialogueKeys = this.workspaceDialogueKeys(owner, extra, args);
      const detail = paths.slice(0, 4).join(", ") + (paths.length > 4 ? ` 等 ${paths.length} 个` : "");
      return await this.stepCheckpoints.begin(root, paths, {
        owner,
        dialogueKeys,
        agentName: actor?.label || owner || "AI",
        taskId,
        taskTitle: task?.title || null,
        tool: name,
        label: `${name}${detail ? ": " + detail : ""}`
      });
    } catch (error) {
      this.deps?.log?.(`[step-checkpoint] 改前快照跳过：${error?.message ?? error}`);
      return null;
    }
  }
  async commitStepCheckpoint(pending, args, result) {
    try {
      if (!pending || !result || result.isError) return result;
      const extraPaths = editedPathsFromResult(args, result);
      const saved = await this.stepCheckpoints.commit(pending, extraPaths);
      if (!saved?.changed || !saved.step) return result;
      const taskId = saved.step.taskId;
      const task = taskId ? this.taskStore.tasks?.get(taskId) : null;
      if (task) {
        task.lastStepCheckpoint = { checkpoint: saved.step.id, tool: saved.step.tool, files: saved.step.files.length, at: saved.step.ts };
        this.taskStore.persist?.();
        this.revision_ += 1;
      }
      const trashNote = saved.trashed?.length
        ? `；已删除的 ${saved.trashed.length} 个文件已移入回收站（${saved.trashed.map((t) => t.id).slice(0, 3).join(", ")}）`
        : "";
      const note = `[改动留底 ${saved.step.id}] 已存 ${saved.step.files.length} 个文件快照${trashNote}；可用 bridge_checkpoints 按单步无冲突回滚。`;
      const content = Array.isArray(result.content) ? result.content : [];
      return {
        ...result,
        content: content[0]?.type === "text" ? [{ ...content[0], text: `${content[0].text}\n\n${note}` }, ...content.slice(1)] : [...content, { type: "text", text: note }],
        ...(result.structuredContent && typeof result.structuredContent === "object" && !Array.isArray(result.structuredContent)
          ? {
              structuredContent: {
                ...result.structuredContent,
                step_checkpoint: saved.step.id,
                ...(saved.trashed?.length ? { trashed_ids: saved.trashed.map((t) => t.id) } : {})
              }
            }
          : {})
      };
    } catch (error) {
      this.deps?.log?.(`[step-checkpoint] 改后记录失败（不影响工具结果）：${error?.message ?? error}`);
      return result;
    }
  }
  /** 建议7：写类工具成功后保存一次工作区检查点。从不抛错、从不改变工具成败；失败只记日志。 */
  async recordShadowCheckpoint(rawToolName, args, result, owner, extra) {
    try {
      if (!result || result.isError || !this.shadowCheckpoints.enabled()) return result;
      const name = this.workspaceToolName(rawToolName);
      if (!isCheckpointedTool(name) || this.isIsolatedFileCall(name, extra)) return result;
      const root = this.shadowCheckpointRoot();
      if (!root) return result;
      const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
      const detail = name === "run_command" ? String(args?.command ?? "").replace(/\s+/g, " ").slice(0, 120) : editedPathsFromResult(args, result).slice(0, 5).join(", ");
      const saved = await this.shadowCheckpoints.snapshot(root, { tool: name, owner, taskId, label: `${name}${detail ? ": " + detail : ""}` });
      if (!saved?.changed || !saved.checkpoint) return result;
      const task = taskId ? this.taskStore.tasks?.get(taskId) : null;
      if (task) { task.lastCheckpoint = { checkpoint: saved.checkpoint, tool: name, at: Date.now() }; this.taskStore.persist?.(); this.revision_ += 1; }
      const note = `[检查点 ${saved.checkpoint.slice(0, 12)}] 已保存工作区快照；可用 bridge_checkpoints(mode=restore) 回滚或 mode=fork 分叉。`;
      const content = Array.isArray(result.content) ? result.content : [];
      return { ...result, content: content[0]?.type === "text" ? [{ ...content[0], text: `${content[0].text}\n\n${note}` }, ...content.slice(1)] : [...content, { type: "text", text: note }],
        ...result.structuredContent && typeof result.structuredContent === "object" && !Array.isArray(result.structuredContent) ? { structuredContent: { ...result.structuredContent, checkpoint: saved.checkpoint } } : {} };
    } catch (error) {
      this.deps?.log?.(`[checkpoint] 快照失败（不影响工具结果）：${error?.message ?? error}`);
      return result;
    }
  }
  /** 建议12：Spec 模式门禁。只约束开关开启后新建的任务卡；三段未全部通过时拒绝写文件 / 执行命令类工具。出错时放行并记日志。 */
  async specModeGate(toolName, owner) {
    try {
      if (!this.specMode.enabled() || !isSpecGatedTool(toolName)) return null;
      const root = this.shadowCheckpointRoot();
      if (!root) return null;
      const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
      const task = taskId ? this.taskStore.tasks?.get(taskId) : null;
      if (!task || !(await this.specMode.applies(root, task))) return null;
      const state = await this.syncSpecReview(root, task, await this.specMode.readState(root, task.id));
      const stage = this.specMode.pendingStage(state);
      if (!stage) return null;
      const label = SPEC_STAGE_LABELS[stage];
      const status = state.stages[stage]?.status ?? "missing";
      const message = `SPEC_APPROVAL_REQUIRED: Spec 模式已开启，本任务的「${label}」(${stage}) 段尚未评审通过（当前：${status}），${toolName} 已拒绝。`
        + `请先用 bridge_spec(mode=submit, stage=${stage}, content=...) 提交并等用户在任务卡上通过；三段（需求→设计→任务）全部通过后才能改代码或执行命令。`;
      return { isError: true, content: [{ type: "text", text: message }],
        structuredContent: { error: { code: "SPEC_APPROVAL_REQUIRED", message }, task_id: task.id, pending_stage: stage, stage_status: status, spec_dir: this.specMode.taskDir(root, task.id) } };
    } catch (error) {
      this.deps?.log?.(`[spec] 门禁检查失败（已放行）：${error?.message ?? error}`);
      return null;
    }
  }
  /** 评审问题若在 bridge_spec 返回后才被回答（如等待超时后用户才答），在这里补记结果。 */
  async syncSpecReview(root, task, state) {
    let changed = state;
    for (const stage of SPEC_STAGES) {
      const entry = changed.stages[stage];
      if (entry?.status !== "in_review" || !entry.question_id) continue;
      const question = task.questions?.find((item) => item.id === entry.question_id);
      if (question?.status !== "answered") continue;
      const optionId = question.answer?.optionId ?? null;
      const decision = optionId === "approve" ? "approve" : optionId === "skip" && stage === "requirements" ? "skip" : "revise";
      changed = await this.specMode.setReview(root, task.id, stage, decision, decision === "revise" ? String(question.answer?.text ?? "").slice(0, 2000) : undefined);
    }
    return changed;
  }
  specStatusText(root, state) {
    const lines = SPEC_STAGES.map((s) => {
      const e = state.stages[s] ?? {};
      return `- ${SPEC_STAGE_LABELS[s]}（${s}）：${e.status ?? "missing"}${e.revision ? `，第 ${e.revision} 版` : ""}${e.path ? `，${e.path}` : ""}${e.feedback ? `\n  修改意见：${e.feedback}` : ""}`;
    });
    const next = this.specMode.pendingStage(state);
    return `${state.skipped ? "本任务已由用户选择跳过 Spec。\n" : ""}${lines.join("\n")}\n${next ? `下一步：提交或修订「${SPEC_STAGE_LABELS[next]}」(${next})。` : "三段已全部通过，可以按 tasks 段开始实施。"}`;
  }
  /** 建议12：bridge_spec 工具。submit 写入规格文件并在任务卡上请用户评审，等到回答才返回。 */
  async handleSpecModeTool(args, extra) {
    const fail = (code, message, more = {}) => ({ isError: true, content: [{ type: "text", text: message }], structuredContent: { error: { code, message }, ...more } });
    const ok = (data, text) => ({ content: [{ type: "text", text }], structuredContent: data });
    if (!this.specMode.enabled()) return fail("SPEC_MODE_DISABLED", "Spec 模式未开启，需本地用户在设置中开启 allde.bridge.specMode。");
    try { validateToolInput(SPEC_MODE_TOOL.name, SPEC_MODE_TOOL.inputSchema, args ?? {}); }
    catch (error) { return fail("INVALID_ARGUMENTS", error instanceof Error ? error.message : String(error)); }
    const root = this.shadowCheckpointRoot();
    if (!root) return fail("NO_WORKSPACE", "没有可用的工作区根目录。");
    const owner = extra.taskOwnerId ?? extra.commandOwnerId;
    const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
    const task = taskId ? this.taskStore.tasks?.get(taskId) : null;
    if (!task) return fail("NO_TASK", "请先用 set_todos(new_task=true) 建立任务卡，再写 Spec。");
    try {
      const applies = await this.specMode.applies(root, task);
      let state = await this.syncSpecReview(root, task, await this.specMode.readState(root, task.id));
      if (args.mode === "status") {
        return ok({ task_id: task.id, applies, spec_dir: this.specMode.taskDir(root, task.id), pending_stage: this.specMode.pendingStage(state), ...state },
          `${applies ? "" : "本任务卡创建于 Spec 模式开启之前，不受门禁约束（仍可自愿提交）。\n"}${this.specStatusText(root, state)}`);
      }
      if (!args.stage || !args.content) return fail("SPEC_STAGE_REQUIRED", "submit 需要 stage 与 content。");
      const label = SPEC_STAGE_LABELS[args.stage];
      const written = await this.specMode.writeStage(root, task.id, args.stage, args.content, args.summary);
      const options = [
        { id: "approve", label: `通过${label}`, description: args.stage === "tasks" ? "三段全部通过后即可开始改代码。" : "进入下一段。" },
        { id: "revise", label: "需要修改", description: "请在自定义回答里写修改意见；AI 会修订后重新提交。" }
      ];
      if (args.stage === "requirements") options.push({ id: "skip", label: "本任务跳过 Spec", description: "小改动不需要三段评审时选这个，直接放开改代码。" });
      let asked;
      try {
        asked = this.taskStore.askQuestion(owner, { question: `[Spec · ${label}] 请评审第 ${written.revision} 版${label}：${written.file}${args.summary ? `\n摘要：${args.summary}` : ""}`.slice(0, 1000),
          options, recommended_option_id: "approve", allow_custom: true });
      } catch (error) { return fail("SPEC_REVIEW_UNAVAILABLE", `规格已写入 ${written.file}，但无法在任务卡上请求评审（${error?.message ?? error}）。`); }
      this.revision_ += 1;
      const fresh = await this.specMode.readState(root, task.id);
      fresh.stages[args.stage] = { ...fresh.stages[args.stage], question_id: asked.question.id };
      await this.specMode.writeState(root, task.id, fresh);
      const stopElicit = this.startElicitation?.(extra, asked.task, [asked.question]);
      let answer;
      try { answer = await this.taskStore.waitForQuestion(asked.task.id, asked.question.id, { signal: extra.signal, timeoutMs: 30 * 60 * 1e3 }); }
      finally { stopElicit?.(); }
      if (answer.status !== "answered") return fail("SPEC_REVIEW_PENDING", `「${label}」已写入 ${written.file} 并在任务卡上等待评审（question_id=${asked.question.id}）。用 bridge_ask_user(mode=check, task_id=${asked.task.id}, question_id=${asked.question.id}) 取得回答后，再调用 bridge_spec(mode=status) 查看结果。`, { task_id: asked.task.id, question_id: asked.question.id, stage: args.stage });
      this.taskStore.markAnswersDelivered(owner, asked.task.id, [asked.question.id]);
      this.revision_ += 1;
      state = await this.syncSpecReview(root, task, await this.specMode.readState(root, task.id));
      const entry = state.stages[args.stage];
      const verdict = state.skipped ? "用户选择本任务跳过 Spec，门禁已放开。" : entry.status === "approved" ? `「${label}」已通过。` : `用户要求修改「${label}」：${entry.feedback || "（未写具体意见，请向用户确认）"}`;
      return ok({ task_id: task.id, stage: args.stage, decision: state.skipped ? "skip" : entry.status, feedback: entry.feedback ?? null, pending_stage: this.specMode.pendingStage(state), ...state }, `${verdict}\n${this.specStatusText(root, state)}`);
    } catch (error) {
      return fail(error?.code || "SPEC_FAILED", error?.message || String(error));
    }
  }

  /** 建议7 + 单步无冲突快照：bridge_checkpoints 工具（支持单步/按对话/按任务回滚、改动留痕、净 diff、回收站及可选影子 git 分叉）。 */
  async handleShadowCheckpointTool(args, extra) {
    const fail = (code, message, more = {}) => ({ isError: true, content: [{ type: "text", text: message }], structuredContent: { error: { code, message }, ...more } });
    const ok = (data, text) => ({ content: [{ type: "text", text }], structuredContent: data });
    const stepOn = this.stepCheckpoints.enabled();
    const gitOn = this.shadowCheckpoints.enabled();
    if (!stepOn && !gitOn) return fail("CHECKPOINTS_DISABLED", "检查点功能已关闭，请在设置中开启 allde.bridge.stepCheckpoints 或 allde.bridge.checkpoints。");
    try { validateToolInput(SHADOW_CHECKPOINT_TOOL.name, SHADOW_CHECKPOINT_TOOL.inputSchema, args ?? {}); }
    catch (error) { return fail("INVALID_ARGUMENTS", error instanceof Error ? error.message : String(error)); }
    const root = this.shadowCheckpointRoot();
    const owner = extra.taskOwnerId ?? extra.commandOwnerId;
    const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
    const actor = ocActorFromExtra(extra);
    const dialogueKeys = this.workspaceDialogueKeys(owner, extra, args);
    try {
      if (args.mode === "list") {
        const steps = stepOn ? await this.stepCheckpoints.list(root, { taskId: args.task_id, mine: args.mine === true, owner, dialogueKeys, limit: args.limit ?? 50 }) : [];
        const gitItems = gitOn && root && !args.mine ? await this.shadowCheckpoints.list(root, { taskId: args.task_id, limit: args.limit ?? 50 }) : [];
        const lines = [];
        for (const s of steps) {
          lines.push(`${s.checkpoint}  ${s.at}  [${s.agent}]  ${s.files_changed} 文件  ${s.task_id ? "task " + String(s.task_id).slice(0, 8) + "  " : ""}${s.label}`);
        }
        for (const e of gitItems) {
          lines.push(`[git] ${String(e.checkpoint).slice(0, 12)}  ${e.at}  ${e.task_id ? "task " + String(e.task_id).slice(0, 8) + "  " : ""}${e.label}`);
        }
        return ok({ workspace: root, checkpoints: steps, ...(gitItems.length ? { shadow_git_checkpoints: gitItems } : {}) }, lines.length ? lines.join("\n") : "还没有检查点。");
      }
      if (args.mode === "summary") {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "单步快照未开启（allde.bridge.stepCheckpoints）。");
        const sum = await this.stepCheckpoints.summary(root, { checkpoint: args.checkpoint, onlyStep: args.only_step, taskId: args.task_id, mine: args.mine === true, owner, dialogueKeys });
        const head = sum.files.length
          ? `共 ${sum.steps_count} 步、净改动 ${sum.files_count} 个文件：\n` + sum.files.map((f) => `- [${f.status}] ${f.path} (+${f.added_lines}/-${f.removed_lines}，${f.by.join("、")})`).join("\n") + (sum.diff ? `\n\n${sum.diff}` : "")
          : "所选范围内没有尚未回滚的净文件改动。";
        return ok({ workspace: root, ...sum }, head);
      }
      if (args.mode === "trail") {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "单步快照未开启（allde.bridge.stepCheckpoints）。");
        const tasksMeta = new Map();
        if (this.taskStore.tasks) {
          for (const [id, t] of this.taskStore.tasks.entries()) {
            const pub = this.taskStore.publicTask ? this.taskStore.publicTask(t) : t;
            tasksMeta.set(id, { title: pub?.title || t?.title, state: pub?.state || t?.state });
          }
        }
        const tr = await this.stepCheckpoints.trail(root, { taskId: args.task_id, days: args.days, tasksMeta });
        return ok({ workspace: root, entries: tr.entries, markdown: tr.markdown }, tr.markdown);
      }
      if (args.mode === "trash_list") {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "回收站随单步快照启用（allde.bridge.stepCheckpoints）。");
        const items = await this.stepCheckpoints.trashList(root, { limit: args.limit ?? 50 });
        const text = items.length
          ? items.map((t) => `${t.trash_id}  ${t.deleted_at}  ${t.path} (${t.bytes} B，${t.agent})`).join("\n")
          : "回收站为空。";
        return ok({ workspace: root, items }, text);
      }
      if (args.mode === "trash_restore") {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "回收站随单步快照启用（allde.bridge.stepCheckpoints）。");
        if (!args.trash_id) return fail("TRASH_ID_REQUIRED", "trash_restore 需要 trash_id。");
        const restored = await this.stepCheckpoints.trashRestore(root, args.trash_id, {
          overwrite: args.overwrite === true,
          owner,
          dialogueKeys,
          agentName: actor?.label || owner || "AI",
          taskId
        });
        this.revision_ += 1;
        return ok(restored, `已从回收站恢复 ${restored.path}（${restored.bytes} 字节，新检查点 ${restored.checkpoint}）。`);
      }
      if (args.mode === "trash_empty") {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "回收站随单步快照启用（allde.bridge.stepCheckpoints）。");
        const res = await this.stepCheckpoints.trashEmpty(root, { trashId: args.trash_id });
        return ok(res, `已从回收站清除 ${res.removed} 项（剩余 ${res.remaining} 项）。`);
      }
      if (args.mode === "fork") {
        if (!gitOn) return fail("CHECKPOINTS_DISABLED", "fork 模式需要开启影子 git 检查点（allde.bridge.checkpoints=true）。");
        if (!root) return fail("NO_WORKSPACE", "没有可用的工作区根目录。");
        if (!args.checkpoint) return fail("CHECKPOINT_REQUIRED", "fork 需要影子 git 检查点编号 checkpoint。");
        const forked = await this.shadowCheckpoints.fork(root, args.checkpoint, args.name);
        return ok(forked, `已把检查点 ${forked.checkpoint.slice(0, 12)} 检出到 ${forked.path}（分支 ${forked.branch}），工作区未改动。`);
      }
      // rollback or restore: route cp_ step / mine / task_id to conflict-checked StepCheckpointStore; route hex git commit to ShadowCheckpointStore.
      const cpVal = typeof args.checkpoint === "string" ? args.checkpoint.trim() : "";
      const isStepTarget = args.mode === "rollback" || cpVal.startsWith("cp_") || (!cpVal && (args.mine === true || Boolean(args.task_id)));
      if (isStepTarget) {
        if (!stepOn) return fail("STEP_CHECKPOINTS_DISABLED", "单步快照未开启（allde.bridge.stepCheckpoints）。");
        if (!cpVal && args.mine !== true && !args.task_id) {
          return fail("CHECKPOINT_REQUIRED", "rollback 请传 checkpoint（如 cp_...）、mine=true 或 task_id。");
        }
        const rb = await this.stepCheckpoints.rollback(
          root,
          { checkpoint: cpVal || undefined, onlyStep: args.only_step, taskId: args.task_id, mine: args.mine === true, owner, dialogueKeys },
          { owner, dialogueKeys, agentName: actor?.label || owner || "AI", taskId }
        );
        if (!rb.ok) {
          const detailLines = rb.conflicts.map((c) => `- ${c.path} [${c.reason}]：${c.detail}`).join("\n");
          return fail("CHECKPOINT_ROLLBACK_CONFLICT", `检测到并发或后续修改冲突，为保护其他对话与用户改动，本次未回滚任何文件：\n${detailLines}`, { conflicts: rb.conflicts });
        }
        this.revision_ += 1;
        return ok(rb, `已安全回滚 ${rb.rolled_back_steps.join(", ")}，恢复 ${rb.files_restored} 个文件（回滚记录 ${rb.rollback_checkpoint}，移除的新建文件已进回收站）。`);
      }
      // Legacy Shadow Git whole-workspace restore (requires user confirmation on task card).
      if (!gitOn) return fail("CHECKPOINTS_DISABLED", "整仓 git 快照未开启；单步回滚请传 cp_ 开头的检查点编号或使用 mode=rollback。");
      if (!root) return fail("NO_WORKSPACE", "没有可用的工作区根目录。");
      if (!cpVal) return fail("CHECKPOINT_REQUIRED", "restore 需要 checkpoint。");
      let asked;
      try {
        asked = this.taskStore.askQuestion(owner, { question: `[检查点回滚] 是否把工作区 ${root} 回滚到检查点 ${cpVal}？回滚前会自动保存当前状态（可再回滚）；命令对工作区外造成的副作用不会恢复。`.slice(0, 1000),
          options: [{ id: "restore", label: "回滚" }, { id: "keep", label: "不回滚" }], recommended_option_id: "keep", allow_custom: false });
      } catch (error) { return fail("CHECKPOINT_APPROVAL_UNAVAILABLE", `无法在任务卡上请求确认（${error?.message ?? error}），未回滚。`); }
      this.revision_ += 1;
      const stopElicit = this.startElicitation(extra, asked.task, [asked.question]);
      let answer;
      try { answer = await this.taskStore.waitForQuestion(asked.task.id, asked.question.id, { signal: extra.signal, timeoutMs: 10 * 60 * 1e3 }); }
      finally { stopElicit?.(); }
      if (answer.status !== "answered") return fail("CHECKPOINT_APPROVAL_PENDING", `用户尚未确认（question_id=${asked.question.id}），未回滚。用 bridge_ask_user(mode=check) 查询后再重试。`);
      this.taskStore.markAnswersDelivered(owner, asked.task.id, [asked.question.id]);
      if (answer.answer?.optionId !== "restore") return fail("CHECKPOINT_RESTORE_DECLINED", "用户选择不回滚。");
      const restored = await this.shadowCheckpoints.restore(root, cpVal, { taskId, owner });
      this.revision_ += 1;
      return ok(restored, `已回滚到 ${restored.restored_to.slice(0, 12)}，涉及 ${restored.files_changed} 个文件；回滚前状态已存为 ${String(restored.saved_before_restore).slice(0, 12)}。`);
    } catch (error) {
      return fail(error?.code || "CHECKPOINT_FAILED", error?.message || String(error));
    }
  }
  checkFileClaimsBeforeWrite(rawToolName, args, owner, extra, actorHint) {
    try {
      const name = this.workspaceToolName(rawToolName);
      if (!isStepCheckpointedTool(name) || this.isIsolatedFileCall(name, extra)) return null;
      const paths = extractStepTargetPaths(name, args);
      if (!paths.length) return null;
      const actor = actorHint || ocActorFromExtra(extra);
      const dKeys = this.workspaceDialogueKeys(owner, extra, args);
      return this.fileClaims.checkBeforeWrite(this.shadowCheckpointRoot(), owner, dKeys, paths, actor?.label || owner || "AI");
    } catch {
      return null;
    }
  }
  beginFileClaimsWrite(rawToolName, args, owner, extra, actorHint) {
    try {
      const name = this.workspaceToolName(rawToolName);
      if (!isStepCheckpointedTool(name) || this.isIsolatedFileCall(name, extra)) return null;
      const paths = extractStepTargetPaths(name, args);
      if (!paths.length) return null;
      const actor = actorHint || ocActorFromExtra(extra);
      const dKeys = this.workspaceDialogueKeys(owner, extra, args);
      const taskId = this.taskStore.currentByOwner?.get(owner) ?? null;
      return this.fileClaims.beginWrite(this.shadowCheckpointRoot(), {
        owner,
        dialogueKeys: dKeys,
        agentName: actor?.label || owner || "AI",
        paths,
        taskId
      });
    } catch {
      return null;
    }
  }
  appendFileClaimNotices(result, owner, extra, args, extraWarnings = []) {
    try {
      if (!result || !Array.isArray(result.content)) return result;
      const dKeys = this.workspaceDialogueKeys(owner, extra, args);
      const queued = this.fileClaims.drainNoticesFor(owner, dKeys);
      const all = [...extraWarnings.filter(Boolean), ...queued];
      if (!all.length) return result;
      const block = all.join("\n");
      const content = result.content;
      if (content[0]?.type === "text") {
        return { ...result, content: [{ ...content[0], text: `${content[0].text}\n\n${block}` }, ...content.slice(1)] };
      }
      return { ...result, content: [...content, { type: "text", text: block }] };
    } catch {
      return result;
    }
  }
  handleClaimFilesTool(args, extra) {
    const fail = (code, message) => ({ isError: true, content: [{ type: "text", text: message }], structuredContent: { error: { code, message } } });
    const ok = (data, text) => ({ content: [{ type: "text", text }], structuredContent: data });
    try { validateToolInput(CLAIM_FILES_TOOL.name, CLAIM_FILES_TOOL.inputSchema, args ?? {}); }
    catch (error) { return fail("INVALID_ARGUMENTS", error instanceof Error ? error.message : String(error)); }
    const root = this.shadowCheckpointRoot();
    const owner = extra.taskOwnerId ?? extra.commandOwnerId;
    const actor = ocActorFromExtra(extra);
    const dKeys = this.workspaceDialogueKeys(owner, extra, args);
    const taskId = args?.task_id || this.taskStore.currentByOwner?.get(owner) || null;
    if (args?.release === true) {
      const res = this.fileClaims.release(root, { owner, dialogueKeys: dKeys, paths: args.paths, ids: args.ids });
      return ok(res, `已释放 ${res.released} 条本对话占用记录（当前工作区剩余 ${res.summary.claims.length} 条占用）。`);
    }
    if (args?.list === true || !Array.isArray(args?.paths) || !args.paths.length) {
      const sum = this.fileClaims.summary(root);
      const lines = sum.claims.length
        ? sum.claims.map((c) => `- [${c.kind === "implicit" ? "自动" : "预占"}] ${c.agent}：${c.paths.join(", ")}${c.note ? `（${c.note}）` : ""}`)
        : ["当前工作区没有任何活动的文件占用登记。"];
      return ok(sum, lines.join("\n"));
    }
    const res = this.fileClaims.claim(root, {
      owner,
      dialogueKeys: dKeys,
      agentName: actor?.label || owner || "AI",
      session: extra.sessionId || extra.commandOwnerId || null,
      paths: args.paths,
      ttlMinutes: args.ttl_minutes,
      taskId,
      note: args.note,
      kind: "explicit"
    });
    const conflictNote = res.conflicts?.length
      ? `\n注意：其中 ${res.conflicts.map((h) => `${h.path}（已被「${h.agentName}」占用）`).join("、")}，修改前请先协调。`
      : "";
    return ok(res, `已登记文件占用（ID: ${res.claim.id}）：${res.claim.paths.join(", ")}${conflictNote}`);
  }
  describeTaskOwner(owner) {
    const task = this.taskStore.tasks?.get(this.taskStore.currentByOwner?.get(owner) ?? "");
    if (!task) return null;
    const pub = this.taskStore.publicTask(task);
    return { title: pub.title, state: pub.state };
  }
  async handleToolCallTracked(rawToolName, args, extra) {
    const resolvedToolName = resolveBridgeToolName(rawToolName, (name) => BRIDGE_TOOL_DEFINITIONS.some(tool => tool.name === name) || name === SET_TODOS_TOOL.name || name === REPORT_PROGRESS_TOOL.name || isFileToolName(name) || isFileToolCompatibilityAlias(name) || !BRIDGE_EXCLUDED_TOOL_NAMES.has(name) && getIdeToolDefinition(name) !== void 0 || name === CONFIGURE_MCP_TOOL.name || name === SHADOW_CHECKPOINT_TOOL.name || name === SPEC_MODE_TOOL.name || name === CLAIM_FILES_TOOL.name || this.findCustomToolSafe(name) !== void 0 || this.deps.externalMcp?.hasBinding(name) === true || this.deps.nativeRea?.hasBinding(name) === true);
    const toolName = rawToolName.startsWith("ext__") && !this.findCustomToolSafe(rawToolName) && !this.deps.externalMcp?.hasBinding(rawToolName) ? rawToolName : normalizeFileToolName(resolvedToolName);
    const taskOwnerId = extra.taskOwnerId ?? extra.commandOwnerId;
    if (this.taskStore.isOwnerHandedOff?.(taskOwnerId) && !new Set([SET_TODOS_TOOL.name, REPORT_PROGRESS_TOOL.name, "start", "cancel_command"]).has(toolName)) {
      return { isError: true, content: [{ type: "text", text: "TASK_HANDED_OFF: 此对话的任务已被新对话接班，本对话的执行已中断。请停止继续操作并向用户说明；新工作用 set_todos new_task=true 开始。" }], structuredContent: { error: { code: "TASK_HANDED_OFF", message: "TASK_HANDED_OFF: 此对话的任务已被新对话接班，本对话的执行已中断。请停止继续操作并向用户说明；新工作用 set_todos new_task=true 开始。" } } };
    }
    const waiting = this.taskStore.outstandingForOwner(taskOwnerId);
    // Owner-scoped, server-side fail-closed gate. Only checking user answers,
    // communicating wait status, reading rules and cancelling unsafe commands remain available.
    const waitingExceptions = new Set(["bridge_ask_user", "report_progress", SEND_NOTIFICATION_TOOL_NAME,
      "start", "cancel_command"]);
    // A pending task-board question must not lock out its owner's duty reconnect/check/leave.
    const dutyControl = (toolName === "task_queue" || toolName === "D" || toolName === "duty") ? String(args?.action || args?.status || (args?.T_id || args?.task_id ? "check" : "wait")).toLowerCase()
      : toolName === "duty_report" ? String(args?.status || "").toLowerCase() : toolName === "duty_wait" ? "wait" : toolName === "duty_leave" ? "leave" : "";
    if (waiting && !waitingExceptions.has(toolName) && !["w", "wait", "c", "check", "l", "leave", "f", "failed"].includes(dutyControl)) {
      const message = `WAITING_FOR_USER_ANSWERS: 本任务有 ${waiting.pending} 道未回答、${waiting.undelivered} 道尚未经 MCP 回传的决策。全部回答并通过 bridge_ask_user(mode=check, task_id=${waiting.taskId}, ${waiting.batchId ? `batch_id=${waiting.batchId}` : `question_id=${waiting.questionId}`}) 取得 status=answered 后才允许继续；当前工具 ${toolName} 已拒绝执行。`;
      return { isError: true, content: [{ type: "text", text: message }],
        structuredContent: { error: { code: "WAITING_FOR_USER_ANSWERS", message }, task_id: waiting.taskId,
          pending: waiting.pending, undelivered: waiting.undelivered } };
    }
    const publicDefinition = BRIDGE_TOOL_DEFINITIONS.find((tool) => tool.name === toolName) ?? this.deps.nativeRea?.definition(toolName);
    if (toolName === BRIDGE_BATCH_TOOL.name) {
      return this.handleBatchToolCall(args, extra);
    }
    if (toolName === SHADOW_CHECKPOINT_TOOL.name) {
      return this.handleShadowCheckpointTool(args, extra);
    }
    if (toolName === SPEC_MODE_TOOL.name) {
      return this.handleSpecModeTool(args, extra);
    }
    if (toolName === CLAIM_FILES_TOOL.name) {
      return this.handleClaimFilesTool(args, extra);
    }
    {
      const specBlocked = await this.specModeGate(toolName, taskOwnerId);
      if (specBlocked) return specBlocked;
    }
    // handoff-takeover: 接班工具一步完成接管（见 handleHandoffTakeover）
    if (toolName === "handoff" && args?.action === "takeover") {
      return this.handleHandoffTakeover(args, extra, taskOwnerId);
    }
    if (toolName === SET_TODOS_TOOL.name || toolName === REPORT_PROGRESS_TOOL.name || toolName === "bridge_ask_user") {
      if (toolName === "bridge_ask_user" && args && typeof args === "object" && args.mode !== "check") {
        const normOpt = (o, idx) => {
          if (!o || typeof o !== "object") return { id: "opt_" + (idx + 1), label: String(o ?? "选项 " + (idx + 1)) };
          const label = String(o.label ?? o.title ?? o.id ?? "选项 " + (idx + 1)).trim();
          const id = String(o.id ?? ("opt_" + (idx + 1))).trim().slice(0, 40);
          return { id, label, ...(o.description ? { description: String(o.description) } : {}), ...(o.recommended === true ? { recommended: true } : {}) };
        };
        const normQ = (q) => {
          const opts = Array.isArray(q?.options) ? q.options.map(normOpt) : void 0;
          const allowCustom = q?.allow_custom !== void 0 ? Boolean(q.allow_custom) : q?.allowCustomResponse !== void 0 ? Boolean(q.allowCustomResponse) : q?.allowFreeformInput !== void 0 ? Boolean(q.allowFreeformInput) : void 0;
          if (opts && opts.length >= 2 && !opts.some((x) => x.recommended) && !q?.recommended_option_id) opts[0].recommended = true;
          return {
            ...(q?.question || q?.header ? { question: String(q.question || q.header).trim() } : {}),
            ...(opts && opts.length >= 2 ? { options: opts } : {}),
            ...(q?.recommendation || q?.recommendedAnswer ? { recommendation: String(q.recommendation || q.recommendedAnswer) } : {}),
            ...(q?.recommended_option_id ? { recommended_option_id: String(q.recommended_option_id) } : {}),
            ...(allowCustom !== void 0 ? { allow_custom: allowCustom } : {})
          };
        };
        if (Array.isArray(args.questions) && args.questions.length === 1) {
          const { questions, ...rest } = args;
          args = { ...rest, ...normQ(questions[0]) };
        } else if (Array.isArray(args.questions) && args.questions.length >= 2) {
          args = { ...args, questions: args.questions.slice(0, 8).map(normQ) };
        } else if (typeof args.question === "string") {
          args = { ...args, ...normQ(args) };
        }
      }
      if (publicDefinition) {
        try {
          validateToolInput(publicDefinition.name, publicDefinition.inputSchema, args);
        } catch (error2) {
          return {
            isError: true,
            content: [{ type: "text", text: error2 instanceof Error ? error2.message : String(error2) }]
          };
        }
      }
      try {
        const taskOwnerId = extra.taskOwnerId ?? extra.commandOwnerId;
        if (taskOwnerId !== extra.commandOwnerId) this.rememberTaskCommandOwner(taskOwnerId, extra.commandOwnerId);
        const linkDutyTask = (resTaskId) => {
          if (!resTaskId || String(extra.commandOwnerId || "").startsWith("native-chat")) return;
          try {
            const actor = OC_ACTOR_STORE.getStore() || ocActorFromExtra(extra);
            const liveDutyChat = globalThis.__ocDuty?.activeChatFor?.(extra.commandOwnerId, actor, args, extra.cardRef);
            if (liveDutyChat) this.taskStore.bindDutyChat?.(resTaskId, liveDutyChat);
          } catch {}
        };
        if (toolName === SET_TODOS_TOOL.name) {
          const res = this.handleSetTodos(args, taskOwnerId);
          linkDutyTask(res?.structuredContent?.task_id);
          return res;
        }
        if (toolName === "bridge_ask_user") {
          const input = { ...args ?? {} };
          let existing = input.mode === "check";
          const actor = OC_ACTOR_STORE.getStore() || ocActorFromExtra(extra);
          const direct = globalThis.__ocDuty?.requestFor?.(extra.commandOwnerId, actor);
          if (direct?.liveChat && typeof globalThis.__ocAskInDutyChat === "function") {
            const result = await canvasConsole.dutyInlineQuestion(direct, input, extra.signal,
              (ask, turnSignal) => globalThis.__ocAskInDutyChat(direct.liveChat, ask, turnSignal));
            if (["answered", "skipped"].includes(result.structuredContent.status) && extra.sessionId) this.resetStepBudgetOnAskUser?.(extra.sessionId, extra._stepBudget);
            return result;
          }
          let receiptOwner = taskOwnerId;
          const signature = !existing && direct ? JSON.stringify([input.question, input.options, input.questions, input.allow_custom, input.recommendation, input.recommended_option_id]) : "";
          const saved = (input.batch_id || input.question_id) ? direct?.questionReceipts?.get(input.batch_id || input.question_id) : direct?.questionReceipt;
          if (direct) {
            // Persist before waiting. A new HTTP connection can recover the same IDs, even if the first reply was lost.
            if (existing || (saved && saved.signature === signature && (!input.task_id || saved.task_id === input.task_id))) {
              if (!saved || (input.task_id && input.task_id !== saved.task_id) || (input.batch_id && input.batch_id !== saved.batch_id) || (input.question_id && input.question_id !== saved.question_id)) {
                throw new Error("该回执不属于当前会话请求；不能从其他请求取回答。");
              }
              if (existing && (input.questions !== undefined || input.question !== undefined || input.options !== undefined)) throw new Error("check 不能再次提交问题。");
              receiptOwner = saved.owner; // only reached after matching the authenticated claim and its exact receipt
              existing = true; input.mode = "check"; input.task_id = saved.task_id;
              if (saved.batch_id) input.batch_id = saved.batch_id; else input.question_id = saved.question_id;
              delete input.question; delete input.options; delete input.questions;
            }
            input.wait_seconds = existing ? Math.min(input.wait_seconds ?? 12, 12) : 0;
          }
          const rememberReceipt = (task, ids) => {
            if (!direct || existing) return;
            direct.questionReceipt = { task_id: task.id, ...ids, signature, owner: task.owner };
            (direct.questionReceipts ??= new Map()).set(ids.batch_id || ids.question_id, direct.questionReceipt);
            direct.cancelQuestionReceipt = () => this.taskStore.cancelDutyReceipt(task.id, ids);
          };
          if (existing && !input.batch_id && !input.question_id) {
            // A check without an id resolves to this owner's outstanding question or batch.
            const waitingAsk = this.taskStore.outstandingForOwner(taskOwnerId);
            if (waitingAsk) {
              if (!input.task_id) input.task_id = waitingAsk.taskId;
              if (waitingAsk.batchId) input.batch_id = waitingAsk.batchId;
              else input.question_id = waitingAsk.questionId;
            }
          }
          if (!existing && (input.questions !== void 0 || input.question !== void 0)) {
            // Ask mode never targets an existing id; ignore a stray question_id/batch_id instead of failing.
            delete input.question_id;
            delete input.batch_id;
          }
          if (existing && (input.questions !== void 0 || input.question !== void 0 || input.options !== void 0)) {
            throw new Error("check 模式只能传入 task_id + batch_id 或 question_id，不能再次提交问题。");
          }
          if (existing && Boolean(input.batch_id) === Boolean(input.question_id)) {
            throw new Error("check 模式须且仅须指定 batch_id 或 question_id。");
          }
          if (!existing && (input.batch_id !== void 0 || input.question_id !== void 0 ||
              (input.questions !== void 0 && (input.question !== void 0 || input.options !== void 0)))) {
            throw new Error("ask 模式请提交 questions 数组或单题 question/options，不能混合两种形式或指定现有问题编号。");
          }
          if (input.questions !== void 0 || input.batch_id !== void 0) {
            const submitted = existing ? { task: this.taskStore.resolve(receiptOwner, input), batchId: input.batch_id }
              : this.taskStore.askQuestions(taskOwnerId, input, direct?.id);
            if (!submitted.task || !submitted.batchId) throw new Error("找不到当前会话的批量提问。");
            linkDutyTask(submitted.task.id);
            rememberReceipt(submitted.task, { batch_id: submitted.batchId });
            if (!existing) this.revision_++;
            // Keep the original MCP request open and poll the saved answers every
            // 3 seconds. Do not return a premature pending result after 90 seconds:
            // many assistants finish their turn and will never call check again.
            const stopBatchElicit = input.wait_seconds === 0 ? null : this.startElicitation(extra, submitted.task,
              (submitted.task.questions ?? []).filter((q) => q.batchId === submitted.batchId && q.status === "pending"));
            let result;
            try {
              result = input.wait_seconds === 0 ? this.taskStore.batchStatus(submitted.task.id, submitted.batchId)
                : await this.taskStore.waitForBatch(submitted.task.id, submitted.batchId, {
                    signal: extra.signal,
                    ...input.wait_seconds !== void 0 ? { timeoutMs: input.wait_seconds * 1e3 } : {}
                  });
            } finally { stopBatchElicit?.(); }
            if (result.status === "answered") { this.taskStore.markAnswersDelivered(receiptOwner, submitted.task.id, result.questions.map((q) => q.question_id)); if (direct?.questionReceipts?.has(submitted.batchId)) direct.questionReceipts.get(submitted.batchId).read = true; this.resetStepBudget(extra.commandOwnerId); }
            return { structuredContent: { task_id: submitted.task.id, ...result }, content: [{ type: "text",
              text: result.status === "answered"
                ? `用户已经确认全部 ${result.total} 项需求：${result.questions.map((q, i) => `${i + 1}. ${q.question} → ${q.answer.text}`).join("；")}。请按照实际回答推进，勿将建议视为授权。`
                : result.status === "cancelled"
                  ? `批量提问已取消或已关闭（已作答 ${result.answered}/${result.total} 项），无需再调用 check 模式查询。`
                  : `批量提问 ${result.answered}/${result.total} 项已回答，尚未全部确定。batch_id=${result.batch_id}。使用 bridge_ask_user 的 check 模式查询，不能擅自代答或先实施依赖未决项的修改。` }] };
          }
          const { task, question } = existing
            ? { task: this.taskStore.resolve(receiptOwner, input), question: this.taskStore.resolve(receiptOwner, input)?.questions?.find((item) => item.id === input.question_id) }
            : this.taskStore.askQuestion(taskOwnerId, input, direct?.id);
          if (!task || !question) throw new Error("找不到当前会话的提问，请使用有效的 task_id / question_id。");
          linkDutyTask(task.id);
          rememberReceipt(task, { question_id: question.id });
          if (!existing) this.revision_++;
          const stopElicit = question.status !== "pending" || input.wait_seconds === 0 ? null : this.startElicitation(extra, task, [question]);
          let result;
          try {
            result = question.status === "answered" ? { status: "answered", answer: question.answer }
              : question.status === "cancelled" ? { status: "cancelled", question_id: question.id }
              : input.wait_seconds === 0 ? { status: "pending", question_id: question.id }
              : await this.taskStore.waitForQuestion(task.id, question.id, {
                  signal: extra.signal,
                  ...input.wait_seconds !== void 0 ? { timeoutMs: input.wait_seconds * 1e3 } : {}
                });
          } finally { stopElicit?.(); }
          if (result.status === "answered") { this.taskStore.markAnswersDelivered(receiptOwner, task.id, [question.id]); if (direct?.questionReceipts?.has(question.id)) direct.questionReceipts.get(question.id).read = true; this.resetStepBudget(extra.commandOwnerId); }
          return { structuredContent: { task_id: task.id, question_id: question.id, ...result },
            content: [{ type: "text", text: result.status === "answered"
              ? `用户已在任务板回答：${result.answer.text}。请继续按回答收敛需求；该回答不等于额外操作授权。`
              : result.status === "cancelled"
                ? `该提问已取消或已关闭，无需再调用 check 模式查询。`
                : `问题已在当前任务板显示，等待用户回答。下次使用 bridge_ask_user 的 check 模式查询，禁止猜测。question_id=${question.id}` }] };
        }
        if (toolName === UPDATE_PLAN_TOOL.name) {
          const res = this.handleUpdatePlan(args, taskOwnerId);
          linkDutyTask(res?.structuredContent?.task_id);
          return res;
        }
        const normProgArgs = { ...(args ?? {}) };
        if (normProgArgs.percent === void 0 && Number(normProgArgs.total) > 0 && Number.isFinite(Number(normProgArgs.current))) {
          normProgArgs.percent = Math.min(100, Math.max(0, Math.round((Number(normProgArgs.current) / Number(normProgArgs.total)) * 100)));
        } else if (typeof normProgArgs.percent === "number") {
          normProgArgs.percent = Math.min(100, Math.max(0, Math.round(normProgArgs.percent)));
        }
        const res = this.handleReportProgress(normProgArgs, taskOwnerId);
        linkDutyTask(normProgArgs?.task_id);
        try {
          const actor = OC_ACTOR_STORE.getStore() || ocActorFromExtra(extra);
          const liveDutyChat = globalThis.__ocDuty?.activeChatFor?.(extra.commandOwnerId, actor, normProgArgs, extra.cardRef);
          liveDutyChat?.onProgressWidget?.(normProgArgs);
        } catch {}
        return res;
      } catch (error2) {
        return {
          isError: true,
          content: [{ type: "text", text: error2 instanceof Error ? error2.message : String(error2) }]
        };
      }
    }
    const automation=extra.automationContext||this.deps.automation;
    const sensitiveStaff=toolName==='bridge_join_employee';
    const externalBinding = this.deps.externalMcp?.hasBinding(toolName) === true && !this.findCustomToolSafe(toolName);
    const nativeBinding = this.deps.nativeRea?.hasBinding(toolName) === true;
    const activityArgs = externalBinding||nativeBinding||sensitiveStaff ? {} : toolName === CONFIGURE_MCP_TOOL.name ? configureMcpActivityArgs(args) : args;
    const activityId = this.pushActivity({
      taskId: this.activityTaskId(taskOwnerId, extra),
      tool: toolName,
      status: "running",
      // Upstream input may include credentials or user data. Do not retain it in activity history.
      presentation: bridgePresentation(toolName, externalBinding||nativeBinding||sensitiveStaff ? {} : args)
    });
    const startedAt = Date.now();
    // rules-cmd-fix: remember the exact error object the local rules guard threw. Only that object may bypass
    // upstream redaction; an upstream/external tool error carrying code RULES_ACK_REQUIRED is never "local".
    let localRulesGuardError = null;
    try {
      let presentationArgs = sensitiveStaff?{}:args;
      if (isFileToolName(toolName)) {
        try {
          presentationArgs = normalizeFileToolInput(toolName, args);
        } catch {
          presentationArgs = args;
        }
      } else if (toolName === SEND_NOTIFICATION_TOOL_NAME) {
        args = normalizeSendNotificationInput(args);
        presentationArgs = args;
        if (publicDefinition) validateToolInput(publicDefinition.name, publicDefinition.inputSchema, args);
      } else if (publicDefinition) {
        validateToolInput(publicDefinition.name, publicDefinition.inputSchema, args);
      }
      if (automation?.hasTool(toolName)) {
        const result = await automation.handleTool(toolName, args, extra.commandOwnerId, { signal: extra.signal });
        this.finishActivity(activityId, result.isError ? 'error' : 'completed', Date.now() - startedAt, void 0,
          bridgePresentation(toolName, sensitiveStaff?{}:args, '规则或协作请求已处理', void 0, result.isError));
        return result;
      }
      try {
        await this.guardWithPolicyAsk(automation, toolName, args, extra, taskOwnerId);
        // A shared browser tool name must not bypass a rule on the Arena backend.
        if (toolName === 'visible_browser' && (args?.instance != null || args?.node != null ||
            (args?.mode != null && args.mode !== 'default') || String(args?.page_id ?? '').startsWith('arena-'))) {
          await this.guardWithPolicyAsk(automation, 'arena_browser', args, extra, taskOwnerId);
        }
      } catch (error) {
        localRulesGuardError = error ?? null;
        this.notePolicyDenied(error, toolName, taskOwnerId);
        throw error;
      }
      if (nativeBinding) {
        if (extra.commandOwnerId === NATIVE_MANAGED_COMMAND_OWNER_ID) throw new Error('REA_OWNER_REQUIRED: a dialogue-scoped caller identity is required; no shared fallback session was used.');
        const result = await this.deps.nativeRea.call(toolName, args, extra.signal, extra.commandOwnerId, message => this.deps.log('[rea-native] ' + String(message).slice(0, 500)));
        this.finishActivity(activityId, result.isError ? 'error' : 'completed', Date.now() - startedAt, void 0,
          bridgePresentation(toolName, {}, result.isError ? 'REA后端返回错误。' : 'REA后端调用完成。', void 0, result.isError));
        return result;
      }
      if (isFileToolName(toolName)) {
        const result = await invokeFileTool(toolName, args, {
          // Lazy on purpose: resolving it here would throw before the registry could envelope it.
          workspaceRoots: () => { const roots = this.deps.fileToolRoots ? this.deps.fileToolRoots(toolName, extra.fileScope) : this.deps.workspaceRoots(); return automation?.collaboration?.fileToolRoots(extra.commandOwnerId, roots) || roots; },
          signal: extra.signal
        });
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? result.text : void 0,
          bridgePresentation(
            toolName,
            presentationArgs,
            result.text,
            result.structuredContent,
            result.isError
          )
        );
        return {
          isError: result.isError || void 0,
          content: result.content ?? [{ type: "text", text: result.text }],
          structuredContent: result.structuredContent
        };
      }
      if (toolName === CODEBASE_SEARCH_TOOL.name) {
        const root = this.shadowCheckpointRoot();
        let result;
        if (!root) result = { isError: true, content: [{ type: "text", text: "代码库检索需要先打开工作区文件夹。" }] };
        else {
          globalThis.__ocCodebaseIndex ??= new CodebaseIndex();
          const out = await globalThis.__ocCodebaseIndex.search(root, args ?? {});
          result = { content: [{ type: "text", text: formatCodebaseSearch(out, root) }], structuredContent: { root, files: out.files, terms: out.terms, results: out.results.map((r) => ({ path: r.rel, start_line: r.start, end_line: r.end, score: r.score })) } };
        }
        this.finishActivity(activityId, result.isError ? "error" : "completed", Date.now() - startedAt, result.isError ? result.content[0].text : void 0, bridgePresentation(toolName, args, result.content[0].text, result.structuredContent, !!result.isError));
        return result;
      }
      if (toolName === ALLDE_CONTROL_TOOL_NAME || toolName === ALLDE_AI_CHAT_TOOL_NAME) {
        let result;
        try {
          const callCtx = {
            ownerId: taskOwnerId || extra?.commandOwnerId || "",
            sessionResource: extra?.ocSession?.sessionResource || "",
            ocSession: extra?.ocSession || null,
            bpNodeKey: extra?.ocSession?.bpNodeKey || "",
            toolInvocationToken: extra?.toolInvocationToken || globalThis.__ocCurrentToolToken || null,
            requestInlineApproval: typeof extra?.requestInlineApproval === "function" ? extra.requestInlineApproval : null,
            permissionSettings: extra?.permissionSettings || null,
            workspaceRoot: this.shadowCheckpointRoot() || "",
            signal: extra?.signal,
            onAiExchange: (exchange) => {
              try { globalThis.__ocNotifySenderAiExchange?.({ ...callCtx, exchange }); } catch {}
            }
          };
          if (toolName === ALLDE_CONTROL_TOOL_NAME) {
            if (!globalThis.__ocAllDeSelfControl?.execute) throw new Error("AllDe 自控中心尚未初始化。");
            result = await globalThis.__ocAllDeSelfControl.execute(args ?? {}, callCtx);
          } else {
            if (!globalThis.__ocAllDeAiBus?.execute) throw new Error("AllDe 跨会话 AI 总线尚未初始化。");
            result = await globalThis.__ocAllDeAiBus.execute(args ?? {}, callCtx);
          }
        } catch (error) {
          result = { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
        }
        this.finishActivity(activityId, result.isError ? "error" : "completed", Date.now() - startedAt, result.isError ? result.content?.[0]?.text : void 0, bridgePresentation(toolName, args, result.content?.[0]?.text || "", result.structuredContent, !!result.isError));
        return result;
      }
      if (TEAM_TOOL_NAMES.has(toolName)) {
        let result;
        try { if (!globalThis.__ocTeamTools?.call) throw new Error('团队协作还没加载（先打开一次团队协作页）。'); result = await globalThis.__ocTeamTools.call(toolName, args ?? {}, { owner: taskOwnerId }); }
        catch (error) { result = { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] }; }
        this.finishActivity(activityId, result.isError ? "error" : "completed", Date.now() - startedAt, result.isError ? result.content?.[0]?.text : void 0, bridgePresentation(toolName, args, result.content?.[0]?.text || "", result.structuredContent, !!result.isError));
        return result;
      }
      const arenaTool = arenaTools.some(tool => tool.name === toolName);
      if (arenaTool || toolName === visibleBrowserTool.name || CANVAS_CHAT_TOOL_NAMES.has(toolName)) {
        let result;
        try {
          const actor = ocActorFromExtra(extra);
          // Host-provided turn identity only: a tool cannot choose the chat that receives its UI.
          const localBrowser = (arenaTool || toolName === visibleBrowserTool.name) && actor.kind === 'local';
          // Presentation only. Tool arguments cannot nominate an operator or
          // change the owner/session used by either browser driver.
          if (localBrowser && (toolName === visibleBrowserTool.name || toolName === 'arena_browser')) {
            for (const owner of [extra?.commandOwnerId, taskOwnerId]) {
              const member = owner && globalThis.__ocCollabOwnerMembers?.get(owner);
              if (!member?.memberId || !member.teamId) continue;
              const name = /^协作成员「(.+)」$/u.exec(globalThis.__ocCollabOwnerLabels?.get(owner) || '')?.[1];
              if (name && name !== '成员') actor.browserOperator = {team:String(member.teamId),id:String(member.memberId),name};
              break;
            }
          }
          const turn = localBrowser ? this.taskStore.activeChatTurns?.get(taskOwnerId) : undefined;
          const resource = localBrowser ? turn?.sessionKey || this.taskStore.ownerChatSessions?.get(taskOwnerId)
            || globalThis.__ocOwnerSessionCfg?.get(taskOwnerId)?.sessionResource
            || (toolName === 'arena_resources' ? String(taskOwnerId || extra?.commandOwnerId || 'local') : undefined) : undefined;
          result = arenaTool ? await runArena(toolName, args ?? {}, actor, resource, turn?.requestId, extra.signal)
            : toolName === visibleBrowserTool.name
            ? await runVisibleBrowser(args ?? {}, actor, taskOwnerId, extra.signal, resource, turn?.requestId)
            : await canvasConsole.handleChatTool(toolName, args ?? {}, { owner: taskOwnerId, actor, ref: extra?.cardRef, signal: extra.signal });
        }
        catch (error) { result = { isError: true, content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] }; }
        this.finishActivity(activityId, result.isError ? "error" : "completed", Date.now() - startedAt, result.isError ? result.content?.[0]?.text : void 0, bridgePresentation(toolName, args, result.content?.[0]?.text || "", result.structuredContent, !!result.isError));
        return result;
      }
      if (toolName === SESSION_SEARCH_TOOL.name) {
        const result = searchSessions(this.taskStore, args);
        this.finishActivity(activityId, "completed", Date.now() - startedAt, void 0, bridgePresentation(toolName, args, result.content[0].text, result.structuredContent, false));
        return result;
      }
      if (toolName === "list_workspace_tasks") {
        const store = this.taskStore;
        const owner = taskOwnerId || extra?.commandOwnerId || "";
        const includeCompleted = args?.include_completed !== false;
        const limit = Math.max(1, Math.min(16, Number.isInteger(args?.limit) ? args.limit : 8));
        let own = new Set(owner ? [owner] : []);
        try { const lineage = owner ? store?.identityLineage?.(owner) : null; if (lineage) own = new Set([...lineage, owner]); } catch {}
        const ts = (v) => typeof v === "number" ? v : Date.parse(String(v || "")) || 0;
        const STATE = { running: "进行中", waiting_plan: "待规划", awaiting_user: "等用户回答", awaiting_sync: "等同步", interrupted: "已中断", completed: "已完成", cancelled: "已取消", blocked: "受阻", failed: "失败" };
        const clip = (s, n) => { const v = String(s ?? "").replace(/\s+/g, " ").trim(); return v.length > n ? v.slice(0, n - 1) + "…" : v; };
        const cards = [];
        for (const t of store?.tasks?.values?.() || []) {
          if (!t || t.displayDeleted || t.state === "cleared" || own.has(t.owner)) continue;
          const active = ["running", "waiting_plan", "awaiting_user", "awaiting_sync"].includes(t.state);
          if (!includeCompleted && !active) continue;
          cards.push({ t, active, at: ts(t.updatedAt) });
        }
        cards.sort((a, b) => Number(b.active) - Number(a.active) || b.at - a.at);
        const selected = cards.slice(0, limit);
        const items = selected.map(({ t, active, at }) => {
          let pub = t;
          try { pub = store.publicTask(t); } catch {}
          const todos = Array.isArray(t.todos) ? t.todos : [];
          const done = todos.filter((d) => d.status === "completed").length;
          const cur = todos.find((d) => d.status === "in_progress");
          const next = todos.find((d) => d.status === "pending");
          const source = clip(globalThis.__ocCollabOwnerLabels?.get?.(t.owner) || pub.source?.label || t.clientLabel || (pub.originKind === "chat" ? "其他 Chat 对话" : "远端 MCP 智能体"), 40);
          return {
            id: t.id,
            title: clip(pub.title || t.title || "未命名任务", 80),
            state: pub.state || t.state,
            stateLabel: STATE[pub.state || t.state] || (pub.state || t.state),
            active,
            source,
            done,
            total: todos.length,
            current: cur ? clip(cur.content ?? cur.title ?? cur.text ?? cur.step ?? "", 140) : "",
            next: next ? clip(next.content ?? next.title ?? next.text ?? next.step ?? "", 140) : "",
            updatedAt: at ? new Date(at).toISOString() : ""
          };
        });
        const textOut = items.length
          ? `当前工作区共找到 ${cards.length} 张其他智能体任务卡（展示前 ${items.length} 张，只读）：\n` +
            items.map((it) => `- [${it.stateLabel}] 「${it.title}」 (${it.done}/${it.total}) · ${it.source}${it.current ? ` · 当前：${it.current}` : it.next ? ` · 下一步：${it.next}` : ""}`).join("\n")
          : "当前工作区没有其他智能体的任务卡。";
        const result = { content: [{ type: "text", text: textOut }], structuredContent: { total: cards.length, tasks: items } };
        this.finishActivity(activityId, "completed", Date.now() - startedAt, void 0, bridgePresentation(toolName, args, textOut, result.structuredContent, false));
        return result;
      }
      if (toolName === SEND_NOTIFICATION_TOOL_NAME) {
        const isSubagent = Boolean(ocNativeSessionOf(extra) || /^sub:/i.test(String(taskOwnerId || "")));
        const out = await sendWindowsNotification(args, {
          owner: taskOwnerId,
          isSubagent,
          signal: extra.signal,
          log: (message2) => this.deps.log(message2)
        });
        const text2 = formatSendNotificationForModel(out);
        const isErr = out.status === "error";
        const result = {
          isError: isErr || void 0,
          content: [{ type: "text", text: text2 }],
          structuredContent: out
        };
        this.finishActivity(activityId, isErr ? "error" : "completed", Date.now() - startedAt, isErr ? text2 : void 0, bridgePresentation(toolName, presentationArgs, text2, out, isErr));
        return result;
      }
      if (toolName === LIST_SKILLS_TOOL.name) {
        const { result, text: text2 } = this.handleListSkills();
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? text2 : void 0,
          bridgePresentation(LIST_SKILLS_TOOL.name, args, text2, result.structuredContent, result.isError)
        );
        return result;
      }
      if (toolName === CONFIGURE_MCP_TOOL.name) {
        if (!this.deps.configureMcp) throw new Error("MCP configuration is unavailable in this session.");
        if (this.deps.isWorkspaceTrusted?.() === false) throw new Error("\u53D7\u9650\u6A21\u5F0F\u4E0B\u4E0D\u80FD\u914D\u7F6E MCP\uFF0C\u8BF7\u5148\u4FE1\u4EFB\u5DE5\u4F5C\u533A\u3002");
        const action = typeof args.action === "string" ? args.action : "";
        const result = await runConfigureMcp(action, args, this.deps.configureMcp);
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? result.text : void 0,
          bridgePresentation(toolName, activityArgs, result.text, result.structuredContent, result.isError)
        );
        return {
          isError: result.isError || void 0,
          content: [{ type: "text", text: result.text }],
          structuredContent: result.structuredContent
        };
      }
      const customTool = this.findCustomToolSafe(toolName);
      if (customTool) {
        if (this.deps.isWorkspaceTrusted?.() === false) throw new Error("\u53D7\u9650\u6A21\u5F0F\u4E0B\u4E0D\u80FD\u6267\u884C Skill / \u81EA\u5B9A\u4E49\u5DE5\u5177\uFF0C\u8BF7\u5148\u4FE1\u4EFB\u5DE5\u4F5C\u533A\u3002");
        validateToolInput(customTool.name, customTool.inputSchema, args);
        const result = await executeCustomTool(this.deps.workspaceRoots(), customTool, args, {
          signal: extra.signal,
          log: (message2) => this.deps.log(message2)
        });
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? result.text : void 0,
          bridgePresentation(toolName, args, result.text, result.structuredContent, result.isError)
        );
        return {
          isError: result.isError || void 0,
          content: [{ type: "text", text: result.text }],
          structuredContent: result.structuredContent
        };
      }
      if (externalBinding) {
        if (this.deps.isWorkspaceTrusted?.() === false) throw new Error("\u53D7\u9650\u6A21\u5F0F\u4E0B\u4E0D\u80FD\u8C03\u7528\u5916\u90E8 MCP\u3002");
        const result = await this.deps.externalMcp.call(toolName, args, extra.signal, extra.commandOwnerId);
        if (!result) throw new Error(`Unknown external MCP tool: ${toolName}`);
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? "\u4E0A\u6E38\u5DE5\u5177\u8FD4\u56DE\u9519\u8BEF\u3002" : void 0,
          bridgePresentation(toolName, {}, result.isError ? "\u4E0A\u6E38\u5DE5\u5177\u8FD4\u56DE\u9519\u8BEF\u3002" : "\u8C03\u7528\u5DF2\u5B8C\u6210\u3002", void 0, result.isError)
        );
        return { content: result.content, isError: result.isError, structuredContent: result.structuredContent, ...(result._meta?{_meta:result._meta}:{}) };
      }
      if (BRIDGE_EXCLUDED_TOOL_NAMES.has(toolName)) {
        throw new Error(`The ${toolName} tool is not available in Bridge mode.`);
      }
      const definition = getIdeToolDefinition(toolName);
      if (definition) {
        // rules-cmd-fix: managed commands remember the stable caller (assistant source + card reference) so the same
        // AI can read its own command output from a later stateless MCP connection; other callers still cannot.
        const result = await runAsManagedCommandCaller(managedCommandCallerKey(extra.commandOwnerId, extra.cardRef), () => this.deps.invokeIdeTool(
          toolName,
          asRecord3(args),
          extra.signal,
          extra.commandOwnerId,
          extra.fileScope
        ));
        const structuredContent = result.structuredContent ?? (result.isError ? { error: result.text } : ideToolStructuredContent(toolName, result.text));
        this.finishActivity(
          activityId,
          result.isError ? "error" : "completed",
          Date.now() - startedAt,
          result.isError ? result.text : void 0,
          bridgePresentation(toolName, args, result.text, structuredContent, result.isError)
        );
        return {
          isError: result.isError || void 0,
          content: [{ type: "text", text: result.text }],
          structuredContent
        };
      }
      if (toolName === "tool_search" || toolName === "tool_describe" || toolName === "tool_call") {
        const searchable = [
          ...BRIDGE_TOOL_DEFINITIONS,
          ...[SET_TODOS_TOOL, REPORT_PROGRESS_TOOL, SHADOW_CHECKPOINT_TOOL, SPEC_MODE_TOOL, CLAIM_FILES_TOOL, SEND_NOTIFICATION_TOOL].filter((t) => t && !BRIDGE_TOOL_DEFINITIONS.some((b) => b.name === t.name))
        ];
        if (toolName === "tool_search") {
          const hits = searchLazyBridgeTools(searchable, args?.query, args?.limit);
          const text2 = hits.length ? hits.map((h) => `- ${h.name}${h.listed ? " [已直列]" : " [按需]"}：${h.summary}`).join("\n") : "未找到匹配的工具；可省略 query 列出全部工具。";
          const result = { content: [{ type: "text", text: text2 }], structuredContent: { count: hits.length, tools: hits } };
          this.finishActivity(activityId, "completed", Date.now() - startedAt, void 0, bridgePresentation(toolName, args, text2, result.structuredContent, false));
          return result;
        }
        if (toolName === "tool_describe") {
          const names = Array.isArray(args?.names) ? args.names : typeof args?.name === "string" ? [args.name] : [];
          if (!names.length) throw new Error("INVALID_ARGUMENTS: tool_describe 需要 names 数组。");
          const desc = describeLazyBridgeTools(searchable, names);
          const lines = desc.tools.map((t) => `### ${t.name}\n${t.description}\n参数 Schema：\n${JSON.stringify(t.inputSchema, null, 2)}`);
          if (desc.missing.length) lines.push(`未找到的工具：${desc.missing.join(", ")}`);
          const text2 = lines.join("\n\n") || "未找到对应工具。";
          const result = { content: [{ type: "text", text: text2 }], structuredContent: desc };
          this.finishActivity(activityId, "completed", Date.now() - startedAt, void 0, bridgePresentation(toolName, args, text2, desc, false));
          return result;
        }
        const target = typeof args?.name === "string" ? args.name.trim() : "";
        if (!target || target === "tool_call" || target === BRIDGE_BATCH_TOOL.name) {
          throw new Error("INVALID_ARGUMENTS: tool_call 需要有效的非递归目标工具名 name。");
        }
        const subArgs = args?.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments) ? args.arguments : {};
        const forwarded = await this.dispatch(target, subArgs, extra);
        this.finishActivity(activityId, forwarded?.isError ? "error" : "completed", Date.now() - startedAt, void 0, bridgePresentation(toolName, { name: target }, forwarded?.content?.[0]?.text || "", forwarded?.structuredContent, Boolean(forwarded?.isError)));
        return forwarded;
      }
      throw new Error(toolName === rawToolName ? `Unknown Bridge tool: ${toolName}` : `Unknown Bridge tool: ${rawToolName} (after stripping MCP server prefix: ${toolName})`);
    } catch (error2) {
      const message2 = error2 instanceof Error ? error2.message : String(error2);
      // Only a local pre-dispatch rules error may bypass upstream error redaction.
      const localRulesFailure = localRulesGuardError !== null && error2 === localRulesGuardError && ['RULES_ACK_REQUIRED','RULES_STALE'].includes(error2?.code);
      const redactExternal = externalBinding && !localRulesFailure;
      const safeMessage = redactExternal ? "\u5916\u90E8 MCP \u8C03\u7528\u5931\u8D25\uFF0C\u8BF7\u68C0\u67E5\u670D\u52A1\u72B6\u6001\u5E76\u91CD\u8BD5\u3002" : message2;
      this.finishActivity(
        activityId,
        "error",
        Date.now() - startedAt,
        safeMessage,
        bridgePresentation(toolName, externalBinding ? {} : args, safeMessage, void 0, true)
      );
      return {
        isError: true,
        content: [{ type: "text", text: safeMessage }],
        ...!redactExternal && error2?.details ? { structuredContent: { error: { code: error2.code, message: safeMessage }, ...error2.details } } : {}
      };
    }
  }
  async handleBatchToolCall(value, extra) {
    const startedAt = Date.now();
    value = normalizeBatchCallInput(value).args;
    try {
      validateToolInput(BRIDGE_BATCH_TOOL.name, BRIDGE_BATCH_TOOL.inputSchema, value);
    } catch (error2) {
      const msg = error2 instanceof Error ? error2.message : String(error2);
      return { isError: true, content: [{ type: "text", text: msg }] };
    }
    const calls = Array.isArray(value?.calls) ? value.calls : [];
    const continueOnError = value?.continue_on_error === true;
    const parallelReadonly = value?.parallel_readonly !== false;
    const readonlyBatchable = new Set(["read_files", "read_file", "read_image", "find_files", "search_files", "list_directory", "get_diagnostics", "list_skills"]);
    for (let i = 0; i < calls.length; i++) {
      const item = calls[i];
      const rawSub = typeof item?.tool === "string" ? item.tool.trim() : "";
      const normSub = normalizeFileToolName(resolveBridgeToolName(rawSub, (n) => n === BRIDGE_BATCH_TOOL.name || n === "bridge_ask_user" || BRIDGE_TOOL_DEFINITIONS.some((t) => t.name === n)));
      if (normSub === BRIDGE_BATCH_TOOL.name) {
        return { isError: true, content: [{ type: "text", text: `bridge_batch 第 ${i + 1} 项禁止递归调用 bridge_batch。` }] };
      }
      if (normSub === "bridge_ask_user" && item?.arguments?.mode !== "check") {
        return { isError: true, content: [{ type: "text", text: `bridge_batch 第 ${i + 1} 项禁止内嵌阻塞式 bridge_ask_user(mode=ask)；请单独调用提问工具。` }] };
      }
    }
    const activityId = this.pushActivity({
      taskId: this.activityTaskId(extra.taskOwnerId ?? extra.commandOwnerId, extra),
      tool: BRIDGE_BATCH_TOOL.name,
      status: "running",
      presentation: bridgePresentation(BRIDGE_BATCH_TOOL.name, { count: calls.length, continue_on_error: continueOnError, parallel_readonly: parallelReadonly })
    });
    const results = [];
    let stoppedEarly = false;
    let stoppedAtIndex = null;
    const packItem = (idx, item, res) => {
      const textParts = Array.isArray(res?.content) ? res.content.filter((c) => c && c.type === "text" && typeof c.text === "string").map((c) => c.text) : [];
      const textOut = textParts.join("\n");
      return {
        index: idx,
        ...(item?.id ? { id: item.id } : {}),
        tool: item.tool,
        isError: Boolean(res?.isError),
        ...(res?.structuredContent !== void 0 ? { structuredContent: res.structuredContent } : {}),
        text: textOut
      };
    };
    try {
      let idx = 0;
      while (idx < calls.length) {
        if (extra.signal?.aborted) throw new Error("bridge_batch 调用已取消。");
        const cur = calls[idx];
        const curNorm = normalizeFileToolName(resolveBridgeToolName(cur.tool, (n) => readonlyBatchable.has(n)));
        if (parallelReadonly && readonlyBatchable.has(curNorm)) {
          const group = [];
          while (idx < calls.length) {
            const cand = calls[idx];
            const candNorm = normalizeFileToolName(resolveBridgeToolName(cand.tool, (n) => readonlyBatchable.has(n)));
            if (!readonlyBatchable.has(candNorm)) break;
            group.push({ idx, item: cand });
            idx++;
          }
          const groupOut = await Promise.all(group.map(({ idx: gIdx, item: gItem }) =>
            this.dispatch(gItem.tool, gItem.arguments ?? {}, { ...extra, _batchSubCall: true }).then((res) => packItem(gIdx, gItem, res))
          ));
          let groupFailed = false;
          for (const entry of groupOut) {
            results.push(entry);
            if (entry.isError && !continueOnError) {
              stoppedEarly = true;
              stoppedAtIndex = entry.index;
              groupFailed = true;
              break;
            }
          }
          if (groupFailed) break;
          continue;
        }
        const res = await this.dispatch(cur.tool, cur.arguments ?? {}, { ...extra, _batchSubCall: true });
        const packed = packItem(idx, cur, res);
        results.push(packed);
        // Do not start later work in a native Chat batch after an acknowledged stop.
        const cardStop = String(extra.taskOwnerId ?? "").startsWith("native-chat:") && !packed.isError &&
          packed.structuredContent?.task_protocol === "task-lifecycle-v1" &&
          ["blocked", "cancelled", "interrupted"].includes(packed.structuredContent.lifecycle);
        if ((packed.isError && !continueOnError) || (cardStop && idx + 1 < calls.length)) {
          stoppedEarly = true;
          stoppedAtIndex = idx;
          break;
        }
        idx++;
      }
      const failed = results.filter((r) => r.isError).length;
      const succeeded = results.length - failed;
      const stepInfo = extra?._stepBudget ?? this.snapshotStepBudget(extra?.commandOwnerId);
      const stepTag = stepInfo ? ` [段步数预算: 估算宿主步 #${stepInfo.estimated_host_steps}/100 · MCP顶层调用 #${stepInfo.segment_mcp_calls}]` : "";
      const summaryText = `bridge_batch 已完成 ${results.length}/${calls.length} 项（成功 ${succeeded}，失败 ${failed}${stoppedEarly ? `，在第 ${stoppedAtIndex + 1} 项停止` : ""}）。${stepTag}`;
      const structuredContent = {
        total_requested: calls.length,
        executed: results.length,
        succeeded,
        failed,
        stopped_early: stoppedEarly,
        ...(stoppedAtIndex !== null ? { stopped_at_index: stoppedAtIndex } : {}),
        ...(stepInfo ? { step_budget: stepInfo } : {}),
        results
      };
      const detailBlocks = results.map((r) => `=== [${r.index + 1}/${calls.length}] ${r.tool}${r.id ? ` (${r.id})` : ""} [${r.isError ? "ERROR" : "OK"}] ===\n${r.text}`);
      const headerBlocks = stepInfo?.warning ? [stepInfo.warning, summaryText] : [summaryText];
      const fullText = [...headerBlocks, ...detailBlocks].join("\n\n");
      this.finishActivity(activityId, failed > 0 && stoppedEarly ? "error" : "completed", Date.now() - startedAt, failed > 0 ? summaryText : void 0,
        bridgePresentation(BRIDGE_BATCH_TOOL.name, { count: calls.length }, summaryText, structuredContent, failed > 0 && stoppedEarly));
      return {
        isError: failed > 0 && stoppedEarly ? true : void 0,
        _stepBudgetEmbedded: true,
        content: [{ type: "text", text: fullText }],
        structuredContent
      };
    } catch (error2) {
      const msg = error2 instanceof Error ? error2.message : String(error2);
      this.finishActivity(activityId, "error", Date.now() - startedAt, msg, bridgePresentation(BRIDGE_BATCH_TOOL.name, { count: calls.length }, msg, void 0, true));
      return { isError: true, content: [{ type: "text", text: msg }] };
    }
  }
  /** list_skills: read-only, no arguments, no side effects; returns the AI-facing listing. */
  handleListSkills() {
    let listing;
    try {
      if (!this.deps.listSkills) throw new Error("Skill discovery is unavailable; catalog provider is not initialized.");
      listing = this.deps.listSkills();
    } catch (error2) {
      const message2 = error2 instanceof Error ? error2.message : String(error2);
      return { text: message2, result: { isError: true, content: [{ type: "text", text: message2 }] } };
    }
    const text2 = formatSkillListing(listing);
    return {
      text: text2,
      result: {
        content: [{ type: "text", text: text2 }],
        structuredContent: { directory: listing.directory, enabled: listing.enabled, skills: listing.skills }
      }
    };
  }
  handleReportProgress(value, commandOwnerId) {
    const task = this.taskStore.forProgress(commandOwnerId, value);
    const linkableTodos = task?.todos ?? [];
    const { message: message2, phase, percent, linkedTodo } = parseBridgeProgress(value, linkableTodos);
    if (task) this.taskStore.touch(task.id);
    if (task) this.taskStore.recordProgress(commandOwnerId, task.id, linkedTodo?.id, { message: message2, phase, percent });
    if (task && message2) this.deps.automation?.recordProgressNote?.({ owner: commandOwnerId, task, todoTitle: linkedTodo?.title, phase, message: message2 });
    this.pushActivity({
      taskId: task?.id,
      tool: REPORT_PROGRESS_TOOL.name,
      status: "progress",
      message: message2,
      phase,
      percent,
      todoId: linkedTodo?.id,
      todoTitle: linkedTodo?.title
    });
    this.deps.log(`[bridge-progress]${linkedTodo ? ` [${linkedTodo.id}]` : ""}${phase ? ` ${phase}:` : ""} ${message2}${percent !== void 0 ? ` (${percent}%)` : ""}`);
    return { structuredContent: { message: message2, ...phase !== void 0 ? { phase } : {}, ...percent !== void 0 ? { percent } : {}, ...linkedTodo ? { todo_id: linkedTodo.id } : {} }, content: [{ type: "text", text: linkedTodo ? `\u5DF2\u5411 AllDe \u4E0A\u62A5\u6B65\u9AA4 ${linkedTodo.id} \u7684\u8FDB\u5EA6\u3002` : "\u5DF2\u5411 AllDe \u4E0A\u62A5\u8FDB\u5EA6\u3002" }] };
  }
  handleSetTodos(value, taskOwnerId) {
    let normalized = value && typeof value === "object" && !Array.isArray(value) ? { ...value } : value;
    if (normalized && typeof normalized === "object") {
      // Zero-friction Antigravity-style todos normalization: auto-assign missing `id` (`s1`, `s2`, ...) and accept `done` as alias for `completed`.
      if (Array.isArray(normalized.todos)) {
        const usedIds = new Set();
        normalized.todos = normalized.todos.map((item, idx) => {
          if (!item || typeof item !== "object") return item;
          const next = { ...item };
          let id = typeof next.id === "string" && next.id.trim() ? next.id.trim() : "";
          if (!id) {
            let n = idx + 1;
            while (usedIds.has(`s${n}`)) n += 1;
            id = `s${n}`;
          }
          usedIds.add(id);
          next.id = id;
          if (next.status === "done") next.status = "completed";
          return next;
        });
      }
      // For native Chat turns, auto-bind the owner's own active card (avoiding revision/task_id friction) or auto-start a new card if none is active.
      if (String(taskOwnerId || "").startsWith("native-chat:") && normalized.handoff !== true && normalized.new_task !== true) {
        const ownId = this.taskStore.currentByOwner?.get?.(taskOwnerId);
        const ownTask = ownId ? this.taskStore.tasks?.get?.(ownId) : void 0;
        const ownActive = ownTask && ownTask.state !== "completed" && ownTask.state !== "cancelled";
        if (ownActive && (!normalized.task_id || normalized.task_id === ownTask.id)) {
          normalized.task_id = ownTask.id;
          normalized.expected_revision = ownTask.revision;
        } else if (!ownActive && !normalized.task_id) {
          normalized.new_task = true;
        }
      }
    }
    return this.storeTodos(parseBridgeTodos(normalized, MAX_TODOS), taskOwnerId, SET_TODOS_TOOL.name, normalized);
  }
  // handoff-takeover: 接班一步到位。接班提示词只让新会话调用 handoff(action="takeover")；
  // 这里在 Bridge 侧完成：核对记忆目录 → set_todos(handoff=true) 接管同一张卡（修订冲突自动重试一次）→ 有记忆桶就绑定 → handoff start 读交接卡。
  async handleHandoffTakeover(args, extra, taskOwnerId) {
    const input = args && typeof args === "object" ? args : {};
    const fail = (code, message, more = {}) => ({ isError: true, content: [{ type: "text", text: `${code}: ${message}` }], structuredContent: { error: { code, message }, ...more } });
    const rawId = typeof input.id === "string" && input.id.trim() ? input.id : input.task_id;
    const taskId = typeof rawId === "string" ? rawId.trim() : "";
    const askedRevision = Number.isInteger(input.revision) ? input.revision : input.task_revision;
    if (!taskId) return fail("HANDOFF_TAKEOVER_ARGS", "takeover 需要 id（接班提示词里的任务编号）。");
    let source = this.taskStore.tasks?.get(taskId);
    if (!source) {
      const cp = this.findTaskCheckpoint(taskId, input.memory_dir);
      if (cp) {
        try { this.restoreTaskFromCheckpoint(cp, taskId); source = this.taskStore.tasks?.get(taskId); }
        catch (error) { return fail("TASK_RESTORE_FAILED", error?.message || String(error), { task_id: taskId }); }
      }
    }
    if (!source) return fail("TASK_UNKNOWN", `找不到任务卡 ${taskId}，记忆里也没有它的检查点；请向用户说明。`);
    const sourceMemoryDir = source.memory?.memoryDir;
    if (typeof input.memory_dir === "string" && input.memory_dir.trim() && sourceMemoryDir && pathAiReview.resolve(input.memory_dir).toLowerCase() !== pathAiReview.resolve(sourceMemoryDir).toLowerCase()) {
      return fail("MEMORY_DIR_MISMATCH", `提示词里的记忆目录 ${input.memory_dir} 与任务卡记录的 ${sourceMemoryDir} 不一致，未接管。请向用户说明。`, { task_id: taskId });
    }
    if (taskOwnerId !== extra.commandOwnerId) this.rememberTaskCommandOwner(taskOwnerId, extra.commandOwnerId);
    const takeOnce = (revision) => this.handleSetTodos({ task_id: taskId, mode: "patch", todos: [], expected_revision: revision, handoff: true }, taskOwnerId);
    const wanted = Number.isInteger(askedRevision) && askedRevision >= 1 ? askedRevision : source.revision;
    let card;
    let retried = false;
    try {
      card = takeOnce(wanted);
    } catch (error) {
      const current = this.taskStore.tasks?.get(taskId)?.revision;
      if (Number.isInteger(current) && current !== wanted) {
        try { card = takeOnce(current); retried = true; } catch (error2) { return fail("HANDOFF_TAKEOVER_FAILED", error2?.message || String(error2), { task_id: taskId }); }
      } else {
        return fail("HANDOFF_TAKEOVER_FAILED", error?.message || String(error), { task_id: taskId });
      }
    }
    if (card?.isError) return card;
    const taken = card?.structuredContent ?? {};
    const memory = taken.memory ?? source.memory ?? {};
    // hark-takeover-workspace: 接班自动切到任务所在工作区，并同步完成规则确认（单发 takeover 提示词也不撞 RULES_ACK_REQUIRED）。
    let workspace = null;
    let rulesSync = null;
    try {
      const auto = this.deps.automation;
      let root = null;
      if (auto && typeof memory.scopeId === "string" && memory.scopeId.startsWith("ws_")) { try { root = auto.workspace(memory.scopeId).root; } catch {} }
      if (!root && memory.memoryRoot && pathAiReview.basename(memory.memoryRoot).toLowerCase() === ".allde-project") root = pathAiReview.dirname(memory.memoryRoot);
      if (root && auto?.setTakeoverWorkspace) workspace = await auto.setTakeoverWorkspace([extra.commandOwnerId, taskOwnerId], root);
      if (auto?.start && extra.commandOwnerId) {
        const st = auto.start(extra.commandOwnerId, workspace?.id ? { workspace_id: workspace.id } : {});
        const freshRules = Array.isArray(st?.rules) ? st.rules.filter((r) => !r?.text_unchanged) : [];
        rulesSync = { acknowledged: st?.acknowledged || [], ...(freshRules.length ? { rules: freshRules } : {}) };
      }
    } catch (error) { workspace = workspace ?? { error: error?.message || String(error) }; }
    const unwrap = (result) => {
      if (!result) return null;
      if (result.structuredContent) return result.structuredContent;
      const text = result.content?.find?.((part) => part?.type === "text")?.text;
      if (typeof text !== "string") return null;
      try { return JSON.parse(text); } catch { return { text: text.slice(0, 4000) }; }
    };
    let scratch = null;
    if (typeof memory.bucketId === "string" && memory.bucketId) {
      try {
        const bound = await this.handleToolCallTracked("bridge_memory_scratch", { action: "bind", scratch_id: memory.bucketId, task_id: taskId }, extra);
        scratch = bound?.isError ? { ok: false, error: unwrap(bound) } : { ok: true, scratch_id: memory.bucketId };
      } catch (error) { scratch = { ok: false, error: error?.message || String(error) }; }
    }
    let handoff = null;
    if (memory.memoryDir) {
      try {
        const started = await this.handleToolCallTracked("handoff", { action: "start", memory_dir: memory.memoryDir, task_id: taskId }, extra);
        handoff = started?.isError ? { error: unwrap(started) } : unwrap(started);
      } catch (error) { handoff = { error: error?.message || String(error) }; }
    }
    const todos = Array.isArray(taken.todos) ? taken.todos : [];
    const next = [
      ...(workspace?.root ? [`工作区已切到 ${workspace.root}（规则已自动确认${rulesSync?.rules ? "，正文见 structuredContent.rules" : ""}），文件使用该目录下的路径。`] : (rulesSync ? [`当前作用域规则已自动确认${rulesSync.rules ? "（正文见 structuredContent.rules）" : ""}。`] : [])),
      `全程复用任务卡 task_id="${taskId}"（不要传 new_task=true 另建新卡）：更新步骤用 set_todos(task_id="${taskId}", mode="patch")${taken.lifecycle === "completed" ? "；原卡已完成，续做新需求时传 lifecycle=\"running\" 并补充新步骤" : ""}。`,
      "先核对工作区、分支、提交和未提交改动与交接卡一致（不一致先向用户说明），从交接卡 next_steps 第一条或首个未完成步骤继续；not_verified 不能当成已完成。",
      "长期规则/决定/踩坑随手 handoff(action=\"note\")；完成、受阻或结束前调用 handoff(action=\"save\") 分列 verified 与 not_verified。"
    ];
    const structured = { ok: true, action: "takeover", task_id: taskId, task_revision: taken.task_revision, lifecycle: taken.lifecycle, revision_retried: retried, memory, todos, ...(workspace ? { workspace } : {}), ...(rulesSync ? { rules_sync: rulesSync } : {}), ...(scratch ? { scratch } : {}), handoff, next };
    const hc = handoff?.handoff && typeof handoff.handoff === "object" ? handoff.handoff : null;
    const pendingTodos = todos.filter((todo) => todo.status !== "completed" && todo.status !== "cancelled");
    const firstStep = Array.isArray(hc?.next_steps) && hc.next_steps.length ? hc.next_steps[0] : pendingTodos[0]?.title;
    const summaryLines = [
      ...(memory?.memoryDir ? [`记忆目录：${memory.memoryDir}`] : []),
      ...(hc?.goal ? [`目标：${String(hc.goal).slice(0, 300)}`] : []),
      ...(pendingTodos.length ? [`待办步骤（${pendingTodos.length}/${todos.length}）：${pendingTodos.slice(0, 8).map((t) => `[${t.status}] ${t.id}: ${t.title}`).join("；")}`] : []),
      ...(Array.isArray(hc?.not_verified) && hc.not_verified.length ? [`未验证项：${hc.not_verified.slice(0, 6).join("；")}`] : [])
    ];
    const text = `已接班任务卡 ${taskId}（修订号 ${taken.task_revision ?? "?"}，状态 ${taken.lifecycle ?? "running"}${retried ? "，修订冲突已自动重试" : ""}）。${hc ? "交接卡已读取（见 structuredContent.handoff）。" : "未找到结构化交接卡，按任务卡步骤与记忆继续。"}${scratch && !scratch.ok ? "记忆桶绑定失败，见 scratch。" : ""}${firstStep ? `下一步：${String(firstStep).slice(0, 300)}。` : ""}${summaryLines.length ? "\n" + summaryLines.join("\n") : ""}\n${next.join("\n")}`;
    return { structuredContent: structured, content: [{ type: "text", text: cardAckPrefix(taskId) + text }] };
  }
  handleUpdatePlan(value, taskOwnerId) {
    return this.storeTodos(parseBridgePlan(value, MAX_TODOS), taskOwnerId, UPDATE_PLAN_TOOL.name, value);
  }
  storeTodos(nextTodos, taskOwnerId, sourceTool, value) {
    if (sourceTool === UPDATE_PLAN_TOOL.name && asRecord3(value).mode === "patch") throw new Error("update_plan uses positional IDs and only supports replace; use set_todos with stable IDs for patches.");
    const task = this.taskStore.update(taskOwnerId, nextTodos, value);
    const autoRevisionNote = this.taskStore.takeAutoRevisionNote?.(taskOwnerId);
    if (task) this.taskStore.noteSeen?.(taskOwnerId, task);
    // publicTask carries only a short tag; external owners always get their full dialogue identity back.
    const overviewSessionIdAck = task && !String(taskOwnerId).startsWith("native-chat:") ? this.taskStore.overviewSessionIdFor?.(task.id, taskOwnerId) : void 0;
    this.revision_ += 1;
    // Rules ACK is only required again when the rules_hash changed since this caller last acknowledged it.
    const ackState = this.deps.automation?.rulesAckState?.(this.taskCommandOwners.get(taskOwnerId) ?? taskOwnerId);
    if (task) {
      this.deps.automation?.recordAutoHandoff?.({ owner: taskOwnerId, task, source: sourceTool });
    }
    const taskContract = {
      task_protocol: "task-lifecycle-v1",
      ...task?.assistantSource?{source_identity:task.assistantSource}:{},
      ...this.deps.automation ? { rules_required: ackState ? !ackState.acknowledged : true, rules_ack_current: ackState?.acknowledged === true, ...ackState?.rules_hash ? { rules_hash: ackState.rules_hash } : {}, rules_read_tool: 'bridge_get_effective_rules', rules_ack_tool: 'bridge_acknowledge_rules', rules_workspace_id: this.deps.automation.currentWorkspaceId(), ...ackState?.acknowledged ? { rules_note: '规则哈希自上次确认后未变化，无需重新读取/确认。' } : {} } : {},
      ...autoRevisionNote ? { normalized: [autoRevisionNote] } : {},
      ...task ? { task_id: task.id, task_revision: task.revision, lifecycle: task.state, history: task.history, memory: task.memory, checkpoint_saved: !!task.memory, automatic_summary: "asynchronous_unverified" } : {},
      ...task?.overview ? { overview: task.overview } : {},
      ...overviewSessionIdAck ? { overview_session_id: overviewSessionIdAck } : {}
    };
    const todos = task?.todos ?? [];
    const completed = todos.filter((todo) => todo.status === "completed").length;
    const current = todos.find((todo) => todo.status === "in_progress");
    this.deps.log(`[bridge-todos] ${completed}/${todos.length} completed via ${sourceTool} \xB7 state: ${task?.state ?? "cleared"}`);
    const seenCards = this.__ocSeenTodoCards || (this.__ocSeenTodoCards = new Set());
    if (seenCards.size > 4000) seenCards.clear();
    const cardKey = String(taskOwnerId || "") + "|" + (task?.id || "");
    const firstForCard = Boolean(task && !seenCards.has(cardKey));
    if (task) seenCards.add(cardKey);
    const rulesChangedWarn = ackState && !ackState.acknowledged ? "（注意：规则哈希已变更，请先重新调用 start 确认最新规则。）" : "";
    const briefTodoText = task
      ? (firstForCard
        ? `\u5DF2\u901A\u8FC7 ${sourceTool} \u66F4\u65B0 AllDe \u4EFB\u52A1\u5361\uFF1A\u5DF2\u5B8C\u6210 ${completed}/${todos.length} \u6B65${current ? `\uFF1B\u5F53\u524D\u6B65\u9AA4 ${current.id}\uFF1A${current.title}` : ""}\u3002\u4EFB\u52A1\u7F16\u53F7\uFF1A${task.id}\uFF1B\u4FEE\u8BA2\u53F7\uFF1A${task.revision}\u3002\u4E0B\u6B21\u66F4\u65B0\u8BF7\u5E26 task_id \u4E0E expected_revision\uFF1B\u65B0\u4EFB\u52A1\u4F7F\u7528 new_task=true\u3002\u6700\u7EC8\u56DE\u590D\u524D\u987B\u63D0\u4EA4\u5E76\u786E\u8BA4\u7EC8\u6001\u4EFB\u52A1\u5361\uFF1B\u7A7A\u95F2\u4E0D\u7B49\u4E8E\u5B8C\u6210\u3002`
        : `\u5DF2\u66F4\u65B0\u4EFB\u52A1\u5361 ${task.id}\uFF08rev=${task.revision}\uFF0C\u8FDB\u5EA6 ${completed}/${todos.length}${current ? `\uFF0C\u5F53\u524D ${current.id}\uFF1A${current.title}` : ""}\uFF0C\u72B6\u6001\uFF1A${task.state}\uFF09\u3002${rulesChangedWarn}`)
      : "\u5DF2\u6E05\u7A7A AllDe \u4EFB\u52A1\u5361\u3002";
    const result = {
      structuredContent: sourceTool === UPDATE_PLAN_TOOL.name ? { plan: todos.map(({ title, status }) => ({ step: title, status })), ...taskContract } : { todos: todos.map((todo) => ({ ...todo })), ...taskContract },
      content: [{ type: "text", text: briefTodoText }]
    };
    if (task && firstForCard && !String(taskOwnerId).startsWith("native-chat:")) result.content[0].text = cardAckPrefix(task.id) + result.content[0].text;
    if (overviewSessionIdAck && firstForCard) result.content[0].text += `对话标识 overview_session_id：${overviewSessionIdAck}。之后每次 set_todos（含断线重连、重新接入、接班后）都带上这个值；同一对话的新任务会自动替换旧任务卡的显示。`;
    return result;
  }
  pushActivity(input) {
    if (!input.actor) { const actor = OC_ACTOR_STORE.getStore(); if (actor) input = { ...input, actor }; }
    const id = this.activityTracker.push(input);
    if (input.taskId) {
      const eventId = this.activityEpoch + "-" + id;
      const start = Date.now();
      this.taskActivityById.set(id, { taskId: input.taskId, tool: input.tool, eventId, start });
      this.taskStore.recordToolEvent(input.taskId, { id: eventId, tool: input.tool, status: input.status || "running", at: start, start, outcome: input.status === "progress" ? "reported_progress_only" : "unknown_until_receipt" });
    }
    this.revision_ += 1;
    return id;
  }
  finishActivity(id, status, durationMs, message2, presentation) {
    if (this.activityTracker.finish(id, status, durationMs, message2, presentation)) {
      const event = this.taskActivityById.get(id);
      if (event) {
        const title = typeof presentation?.title === "string" ? presentation.title.slice(0, 160) : "";
        this.taskStore.recordToolEvent(event.taskId, { id: event.eventId ?? id, tool: event.tool, status, durationMs, at: Date.now(), ...event.start ? { start: event.start } : {}, ...title ? { title } : {}, outcome: "tool_receipt_only_process_state_not_inferred" });
        this.taskActivityById.delete(id);
      }
      this.revision_ += 1;
    }
  }
};
export { configureMcpActivityArgs, CONCURRENCY_EXEMPT_TOOLS, BridgeToolDispatcher };

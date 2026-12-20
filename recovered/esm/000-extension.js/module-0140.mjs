// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/bridge-constants.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { BRIDGE_BASH_TERMINAL_CONTRACT, BRIDGE_COMMAND_OWNER_RULE, BRIDGE_MCP_WORKFLOW_INSTRUCTIONS, BRIDGE_PIPELINE_STATUS_RULE, CODE_STRUCTURE_GUIDANCE } from "./module-0043.mjs";
import { BRIDGE_CONVERSATION_OVERVIEW_PROMPT } from "./module-0141.mjs";
import { FILE_TOOL_DEFINITIONS } from "./module-0030.mjs";
import { BRIDGE_EXCLUDED_TOOL_NAMES, IDE_TOOL_DEFINITIONS } from "./module-0042.mjs";
import { LIST_SKILLS_TOOL } from "./module-0142.mjs";
import { AUTOMATION_TOOL_DEFINITIONS } from './automation-store.mjs';
import { SESSION_SEARCH_TOOL } from './tool-guards.mjs';
import { SEND_NOTIFICATION_TOOL, SEND_NOTIFICATION_TOOL_NAME } from './windows-notify.mjs';
import { ALLDE_CONTROL_TOOL_DEFINITION, ALLDE_CONTROL_TOOL_NAME } from './allde-self-control.mjs';
import { ALLDE_AI_CHAT_TOOL_DEFINITION, ALLDE_AI_CHAT_TOOL_NAME } from './allde-ai-bus.mjs';


// extensions/allde/src/bridge-constants.ts
init_define_ALLDE_BUILD_INFO();
// extensions/allde/src/bridge-constants.ts
var MAX_REQUEST_BYTES = 8 * 1024 * 1024;
var MAX_ACTIVITY = 60;
var MAX_TODOS = 24;
var SESSION_IDLE_TIMEOUT_MS = Number.POSITIVE_INFINITY;
var SESSION_PRUNE_INTERVAL_MS = 6e4;
var MAX_SESSIONS = 64;
var SESSION_KEEPALIVE_INTERVAL_MS = 15e3;
var SESSION_RETRY_INTERVAL_MS = 2e3;
var SESSION_EVENT_STORE_LIMIT = 512;
var BRIDGE_HOST_PLATFORM_RULES = [
  `Operating system: Windows (\${arch}).`,
  `AllDe run_command uses persistent bundled PortableGit Bash with /c/... drive paths.`
];
var BRIDGE_HOST_QUOTING_RULES = [
  BRIDGE_BASH_TERMINAL_CONTRACT,
  `Quote "$path"; use -- before arbitrary paths. For Windows paths with spaces/Unicode, use /c/... in Bash, not drive backslashes.`,
  `Use Bash $name, not PowerShell $env:NAME or CMD %NAME%.`,
  `File tools/cwd use workspace-relative or absolute Windows paths (D:/dir/file) in open folders; do not pass Bash /d/... form.`,
  `Unmatched globs stay literal. Use find_files (rg may be absent; grep works); guard with compgen -G/existence checks; quote literal * ? [ ].`
];
var BRIDGE_HOST_SCRIPTING_RULES = [
  `PortableGit Bash (MSYS2): 0-based arrays; check BASH_VERSION before optional features.`,
  BRIDGE_PIPELINE_STATUS_RULE,
  `Use && for dependent steps; ; can hide earlier failures.`
];
var BRIDGE_HOST_TERMINAL_RULES = [
  `An explicit cwd may select or create a different terminal slot; do not rely on state persisting across slots.`,
  `An idle terminal closes after two hours. The next command starts a fresh Bash session without previous variables, functions or cwd.`,
  `Prefer Windows tools; avoid POSIX-only assumptions.`,
  `Bundled PortableGit bash.exe --noprofile --norc; no rc files; inherits Extension Host PATH.`,
  `CRLF may exist; apply_patch preserves BOM/line endings, unlike sed -i.`,
  `Use Windows/bash unless the user requests another OS.`
];
function bridgeHostInstructions(arch) {
  const rules = [
    ...BRIDGE_HOST_PLATFORM_RULES,
    ...BRIDGE_HOST_QUOTING_RULES,
    ...BRIDGE_HOST_SCRIPTING_RULES,
    ...BRIDGE_HOST_TERMINAL_RULES
  ];
  return [
    `Host environment:`,
    `- Operating system: Windows (${arch}).`,
    ...rules.slice(1).map((rule) => `- ${rule}`)
  ].join("\n");
}
var BRIDGE_HOST_INSTRUCTIONS = bridgeHostInstructions(process.arch);
var BRIDGE_MCP_TOOL_INSTRUCTIONS = BRIDGE_MCP_WORKFLOW_INSTRUCTIONS;
var BRIDGE_LOCAL_ONLY_NOTE = `Tools run on this local Windows host (not a cloud/remote box unless requested). Opened workspace folders are the default target; use bridge_list_workspaces / bridge_use_workspace to inspect or switch workspaces, pass an explicit absolute cwd to run_command for external paths, and never scan broad home/drive roots with search_files or find_files.`;
var BRIDGE_SERVER_INSTRUCTIONS = `You are connected to AllDe. Tool activity and task state are visible to the local user.

${BRIDGE_MCP_TOOL_INSTRUCTIONS}

${BRIDGE_LOCAL_ONLY_NOTE}

${BRIDGE_HOST_INSTRUCTIONS}

${BRIDGE_CONVERSATION_OVERVIEW_PROMPT}

Deliverables: do not assume the workspace is a repository or contains a docs/ folder. Follow requested locations and project conventions. Save reports/plans only when requested or required; otherwise return it in the conversation. If a required output location is unclear, ask before creating a new documentation folder. A readiness check, greeting, or pure Q&A changes no files and needs no task card: simply reply and await real work.`;
/* hark-handshake-slim: initialize 握手用的精简版；prompts/get 仍用完整 BRIDGE_SERVER_INSTRUCTIONS */
var BRIDGE_SERVER_INSTRUCTIONS_COMPACT = `You are connected to AllDe. Tool activity and task state are visible to the local user.

Handshake: call start once at conversation start (reads & acknowledges global + target-workspace rules and memory brief). Do NOT create a task card for greetings, casual chat, readiness checks, pure Q&A, or 1-2 quick read-only lookups. Only when actually performing a task (file edits, commands, desktop actions, or 3+ step investigation/development), generate one UUID v4 as overview_session_id and call set_todos(new_task=true) before or alongside your first work tool; for handoff(action="takeover"), duty, or duty_takeover requests, invoke that tool directly without creating a new card. Re-call start after workspace switch or RULES_ACK_REQUIRED / RULES_STALE.
Task card: create on demand for real tasks only, then maintain and close your own card with the same overview_session_id (max one in_progress; completed only when verified, else blocked/cancelled; Simplified Chinese titles/steps; on set_todos failure try update_plan once then continue and note sync failure). Finished cards stay sealed unless explicitly taken over via handoff(action="takeover") or set_todos(handoff=true).
Tools: batch independent calls (bridge_batch up to 20); edit via apply_patch with expected_versions; run_command runs bundled PortableGit Bash with explicit cwd (background=true for servers/long jobs; never blindly rerun COMMAND_NOT_ACCESSIBLE); read skillFile from list_skills before applying a skill; present_files once at end for final deliverables only; never call send_notification for routine completions or from subagents (AllDe notifies automatically on conversation completion)—only call send_notification when the user explicitly asks to be reminded or an unattended background job hits a critical blocker.
Shared workspace: never stash/checkout/reset/clean or revert other dialogues' edits; build from disk (poll build lock every 30 s up to 10 min); keep existing version unless specified; stage/commit only paths this dialogue changed; on STALE_BY_OTHER_DIALOGUE re-read, preserve peer changes and retry.`;
var DEFAULT_BRIDGE_TOOL_CONCURRENCY = 16;
var MAX_BRIDGE_TOOL_CONCURRENCY = 64;
var BRIDGE_TOOL_CONCURRENCY_SETTING = "bridge.toolConcurrency";
function resolveBridgeToolConcurrency(configured) {
  const value = Number(configured);
  if (!Number.isFinite(value)) return DEFAULT_BRIDGE_TOOL_CONCURRENCY;
  return Math.min(MAX_BRIDGE_TOOL_CONCURRENCY, Math.max(1, Math.trunc(value)));
}
var SET_TODOS_TOOL = {
  name: "set_todos",
  title: "\u8BBE\u7F6E\u4EFB\u52A1\u5361",
  description: "Create/update the durable AllDe task card ONLY when actually performing a task (editing/creating files, running commands/builds/tests/desktop actions, or multi-step 3+ investigation/development). Do NOT call for greetings, casual chat, readiness checks, pure Q&A, or quick 1-2 read-only lookups. The AI maintains and finishes its own card; a tool acknowledgement is not human approval and no user click is needed for normal completion. Use new_task=true to start a real job; resume your own unfinished job with acknowledged task_id/expected_revision. Completed/cancelled/cleared cards are sealed unless explicitly taken over via handoff(action='takeover') or set_todos(handoff=true, task_id, expected_revision), which continues the same card and memory (including completed cards) and may add steps while interrupting the previous dialogue. Step count, wording, and order are freely editable at any time: whenever initial steps are too few, redundant, or inaccurate (e.g. expanding 1/5 → 2/8, shrinking 2/5 → 2/4, or rewriting wrong step text), immediately revise via mode='replace' (full snapshot) or mode='patch' (updated title / remove_ids). Keep at most one in_progress; before the final answer send the terminal snapshot and wait for acknowledgement (completed only when all steps are done; otherwise blocked/cancelled). patch preserves omitted IDs; empty replace clears an existing job; empty patch keeps its steps. Bridge update_plan is an alias; report_progress is transient. One card per goal: if this conversation already has a task card for the current request (including one you already closed), keep updating THAT card with set_todos without new_task (a repeated new_task in the same reply is applied to that card); never open a second card for the same goal under a reworded title. Mark a step completed only after it is actually done, update the card after each step, and never send lifecycle=completed (or all steps completed) before the work is really delivered. Write user-visible text in Simplified Chinese; keep protocol names/enums in English.",
  inputSchema: {
    type: "object",
    required: ["todos"],
    properties: {
      task_id: { type: "string", minLength: 1, maxLength: 80, description: "Opaque Bridge task handle returned by a previous acknowledgement; supports explicit reconnect/resume." },
      expected_revision: { type: "integer", minimum: 1, description: "Last acknowledged task_revision. May be omitted for your own card: the server applies it to the latest revision when the card did not change since your last read (patch mode also merges when the changed steps are not the ones you send); otherwise it returns a conflict with the current revision. Still required for handoff=true." },
      new_task: { type: "boolean", description: "Start a distinct job/turn without clearing another task. Do not combine with task_id or expected_revision." },
      handoff: { type: "boolean", description: "Take over an existing task card (including completed or interrupted cards): pass its task_id and expected_revision with handoff=true. Keeps the same card, steps and memory folder; interrupts the previous dialogue; steps may be added." },
      source_label: { type: "string", maxLength: 80, description: "Optional client self-reported display label. Unverified; never used for authorization or task ownership." },
      // collab-subagent: optional subagent mark (backward compatible; omit for a normal conversation).
      parent_task_id: { type: "string", minLength: 1, maxLength: 80, description: "Optional. Set only when this conversation is a subagent started by another AI: the parent's task_id. The AllDe collaboration canvas then shows it under the parent instead of as its own AI or conversation. Does not change task ownership." },
      subagent: { type: "boolean", description: "Optional. true when this conversation is a subagent (use with or without parent_task_id). Display-only hint for the collaboration canvas." },
      task_title: { type: "string", minLength: 1, maxLength: 160, description: "当前任务主标题，与模型名称分开显示，完成后保留。" },
      lifecycle: { type: "string", enum: ["running", "completed", "blocked", "cancelled"], description: "Revise an inaccurate plan or stop retries yourself: blocked if stuck, cancelled if the plan is no longer appropriate. Unfinished steps may remain. Use completed only for delivered work." },
      mode: { type: "string", enum: ["replace", "patch"], description: "replace (default) replaces the full plan and freely changes step count, order, or wording. patch merges IDs, updates step titles/statuses, removes remove_ids, and preserves omitted steps." },
      remove_ids: {
        type: "array",
        maxItems: MAX_TODOS,
        items: { type: "string", minLength: 1, maxLength: 80 },
        description: "Optional step IDs to remove from the existing card (e.g. deleting obsolete or mistaken steps in mode=patch)."
      },
      overview_session_id: { type: "string", pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$", description: "Random UUID v4 generated per conversation and repeated on its task updates. Unverified grouping hint; never infer from client, MCP connection or task owner. Omit if unavailable." },
      overview_model: { type: "string", maxLength: 80, description: "Actual model answering this conversation, if known. Self-reported and unverified; preferred over overview_provider. Never derive from the user task or client name." },
      overview_provider: { type: "string", maxLength: 80, description: "AI service provider company, only when model name is unknown. Self-reported and unverified. The local user may manually rename the overview." },
      todos: {
        type: "array",
        maxItems: MAX_TODOS,
        description: "For replace, the complete ordered snapshot; for patch, only changed steps. An empty patch preserves existing steps; an empty replace clears an existing job.",
        items: {
          type: "object",
          required: ["id", "title", "status"],
          properties: {
            id: { type: "string", minLength: 1, maxLength: 80, description: "Stable id reused across later set_todos updates." },
            title: { type: "string", minLength: 1, maxLength: 400, description: "\u6B65\u9AA4\u6807\u9898\u5FC5\u987B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\uFF0C\u53EF\u4FDD\u7559\u5FC5\u8981\u7684\u6280\u672F\u6807\u8BC6\uFF1B\u4E0D\u8981\u5199\u6210\u5355\u6B21\u5DE5\u5177\u8C03\u7528\u3002" },
            status: { type: "string", enum: ["pending", "in_progress", "completed"], description: "Current todo state. Keep at most one todo in_progress. Common aliases (content→title, state→status, done→completed, in-progress→in_progress) are accepted and reported back in normalized." }
          },
          additionalProperties: false
        }
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    required: ["todos"],
    properties: {
      todos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            status: { type: "string", enum: ["pending", "in_progress", "completed"] }
          },
          required: ["id", "title", "status"]
        }
      }
    },
    additionalProperties: true
  },
  annotations: {
    title: "\u8BBE\u7F6E\u4EFB\u52A1\u5361",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};
var UPDATE_PLAN_TOOL = {
  name: "update_plan",
  title: "\u66F4\u65B0\u4EFB\u52A1\u8BA1\u5212",
  description: "Bridge update_plan adapts a Codex-style plan to the set_todos card; call ONLY when actually performing a task (file edits, commands, desktop actions, or 3+ step work)—skip for greetings, casual chat, pure Q&A, or quick 1-2 read-only lookups. The AI updates and closes this card itself without asking the user to click completion. New work: new_task=true; resume your own unfinished job with task_id/expected_revision. Finished cards stay sealed unless taken over with handoff=true. Step count, wording, and order are freely editable on every update (freely expand 1/5 → 2/8, shrink 2/5 → 2/4, or rewrite inaccurate step descriptions whenever scope understanding changes); before the final answer send the terminal snapshot (completed only if every step is complete; otherwise blocked/cancelled). One card per goal: if this conversation already has a task card for the current request (including one you already closed), keep updating THAT card with update_plan without new_task (a repeated new_task in the same reply is applied to that card); never open a second card for the same goal under a reworded title. Mark a step completed only after it is actually done, update the card after each step, and never send lifecycle=completed (or all steps completed) before the work is really delivered. Write user-visible steps in Simplified Chinese; keep protocol enums in English.",
  inputSchema: {
    type: "object",
    required: ["plan"],
    properties: {
      task_id: { type: "string", minLength: 1, maxLength: 80, description: "Opaque Bridge task handle returned by a previous acknowledgement; supports explicit reconnect/resume." },
      expected_revision: { type: "integer", minimum: 1, description: "Last acknowledged task_revision. May be omitted for your own card: the server applies it to the latest revision when the card did not change since your last read (patch mode also merges when the changed steps are not the ones you send); otherwise it returns a conflict with the current revision. Still required for handoff=true." },
      new_task: { type: "boolean", description: "Start a distinct job/turn without clearing another task. Do not combine with task_id or expected_revision." },
      handoff: { type: "boolean", description: "Take over an existing task card (including completed or interrupted cards): pass its task_id and expected_revision with handoff=true. Keeps the same card, steps and memory folder; interrupts the previous dialogue; steps may be added." },
      source_label: { type: "string", maxLength: 80, description: "Optional client self-reported display label. Unverified; never used for authorization or task ownership." },
      task_title: { type: "string", minLength: 1, maxLength: 160, description: "当前任务主标题，与模型名称分开显示，完成后保留。" },
      overview_session_id: { type: "string", pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$", description: "Random UUID v4 generated per conversation and repeated on its task updates. Unverified grouping hint; never infer from client, MCP connection or task owner. Omit if unavailable." },
      overview_model: { type: "string", maxLength: 80, description: "Actual model answering this conversation if known; unverified self-report, preferred over provider, never the user task." },
      overview_provider: { type: "string", maxLength: 80, description: "Provider company only when the model is unknown; unverified self-report. Local edits take priority." },
      lifecycle: { type: "string", enum: ["running", "completed", "blocked", "cancelled"], description: "Revise an inaccurate plan or stop retries yourself: blocked if stuck, cancelled if the plan is no longer appropriate. Unfinished steps may remain. Use completed only for delivered work." },
      mode: { type: "string", enum: ["replace", "patch"], description: "Optional plan update mode; update_plan only supports replace (default)." },
      explanation: {
        type: "string",
        maxLength: 2e3,
        description: "Optional concise reason for the plan update; task-card state is derived from plan."
      },
      plan: {
        type: "array",
        maxItems: MAX_TODOS,
        description: "Complete ordered plan snapshot for the current job (freely add, remove, reorder, or rewrite steps as needed).",
        items: {
          type: "object",
          required: ["step", "status"],
          properties: {
            step: { type: "string", minLength: 1, maxLength: 400, description: "\u4EFB\u52A1\u5361\u6B65\u9AA4\u6807\u9898\u5FC5\u987B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\uFF0C\u53EF\u4FDD\u7559\u5FC5\u8981\u7684\u6280\u672F\u6807\u8BC6\u3002" },
            status: { type: "string", enum: ["pending", "in_progress", "completed"], description: "Current step status. Keep at most one item in_progress." }
          },
          additionalProperties: false
        }
      }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    required: ["plan"],
    properties: {
      plan: {
        type: "array",
        items: {
          type: "object",
          properties: {
            step: { type: "string" },
            status: { type: "string", enum: ["pending", "in_progress", "completed"] }
          },
          required: ["step", "status"]
        }
      }
    },
    additionalProperties: true
  },
  annotations: {
    title: "\u66F4\u65B0\u4EFB\u52A1\u8BA1\u5212",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};
var REPORT_PROGRESS_TOOL = {
  name: "report_progress",
  title: "\u62A5\u544A\u4EFB\u52A1\u8FDB\u5EA6",
  description: "Report concise transient progress from the remote MCP agent to the AllDe Bridge UI. For multi-step work, use set_todos (or its Bridge update_plan alias) for the durable task card; report_progress is a transient update only and changes neither todo status nor lifecycle. todo_id is optional: when omitted, AllDe automatically associates progress with the sole in_progress todo. Write message and phase in Simplified Chinese; keep protocol field names and enum values unchanged. This tool does not modify workspace files.",
  inputSchema: {
    type: "object",
    required: ["message"],
    properties: {
      id: { type: "string", minLength: 1, maxLength: 80, description: "进度条/计时器唯一标识（默认 'main'）。对同一 id 多次调用会在对话面板原位更新同一个实时计时器或进度条卡片，绝不产生多行刷屏。" },
      title: { type: "string", maxLength: 160, description: "进度条/计时器卡片标题（如『全量构建 update.cjs』、『批量处理文件』）。省略时使用 phase。" },
      mode: { type: "string", enum: ["progress", "timer"], description: "'progress' 显示百分比/步数进度条+实时读秒计时；'timer' 显示无确定百分比的极简流光计时器（默认按是否提供 percent/total 自动判断）。" },
      display: { type: "string", enum: ["temporary", "pinned"], description: "进度条显示方式：'temporary' 临时（默认），显示在触发它的这一步里，完成后停留约 2 秒淡出消失；'pinned' 固定，显示在本次回复最底部，完成后仍保留。" },
      status: { type: "string", enum: ["running", "completed", "failed"], description: "卡片状态：'running'（实时读秒跳动）、'completed'（完成并定格总耗时）、'failed'（失败标红）。" },
      current: { type: "number", minimum: 0, description: "当前已完成步数/数量（配合 total 自动计算百分比并显示 current/total）。" },
      total: { type: "number", minimum: 0, description: "总步数/总数量。" },
      task_id: { type: "string", minLength: 1, maxLength: 80, description: "Optional task handle to scope progress to a specific job; never completes the task." },
      message: { type: "string", minLength: 1, maxLength: 2e3, description: "\u9762\u5411\u7528\u6237\u7684\u8FDB\u5EA6\u8BF4\u660E\uFF0C\u5FC5\u987B\u4F7F\u7528\u7B80\u4F53\u4E2D\u6587\u3002" },
      phase: { type: "string", maxLength: 160, description: "\u53EF\u9009\u7684\u7B80\u4F53\u4E2D\u6587\u9636\u6BB5\u540D\u79F0\uFF0C\u4F8B\u5982\u300C\u6392\u67E5\u300D\u300C\u4FEE\u6539\u300D\u300C\u9A8C\u8BC1\u300D\u300C\u5B8C\u6210\u300D\u3002" },
      percent: { type: "integer", minimum: 0, maximum: 100, description: "Optional completion estimate from 0 to 100 for the current activity/todo." },
      todo_id: { type: "string", minLength: 1, maxLength: 80, description: "Optional todo id from set_todos. Omit when there is exactly one in_progress todo; AllDe will link it automatically." }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    required: ["message"],
    properties: {
      message: { type: "string" },
      phase: { type: "string" },
      percent: { type: "integer" }
    },
    additionalProperties: true
  },
  annotations: {
    title: "\u62A5\u544A\u4EFB\u52A1\u8FDB\u5EA6",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};
var CONFIGURE_MCP_TOOL = {
  name: "configure_mcp",
  title: "Configure MCP",
  description: 'Configure other MCP servers for this AllDe user without leaving the conversation. When the user only names a server or describes a need without giving a URL or launch command, do not rely on memorized endpoints: first look up the current connection details online, preferring the official MCP registry at https://registry.modelcontextprotocol.io/v0.1/servers (search by name, take the isLatest entry, prefer its remotes url, otherwise its packages npx or uvx command), then call action=add with that config. If a required API key is missing, ask the user for it and say where to get it, and never invent keys or endpoints. action=add takes a standard mcpServers JSON object, a single https:// URL, or a one-line stdio launch command; put any API key inline (an Authorization or x-api-key header for HTTP/SSE, the url query, or a stdio env var) and it is stored in the OS credential store and enabled in one step, with no extra prompt or confirmation. action=list shows configured servers with transport, enabled state and live tool counts and never returns secret values. action=remove deletes a server by id and clears its credentials. action=test reloads and reports each server connection state and tool count. action=where answers "where is the config file": the server list is stored as external-mcp.json inside the global Skill directory reported by list_skills (legacy ~/.allde/external-mcp.json is migrated automatically on first use), and every action echoes that absolute path, so never search the disk for it. HTTP(S) is required for non-loopback URLs and reserved headers/env are rejected, matching the MCP settings page. For stdio servers add first makes the host able to run them: it resolves the real executable behind wrappers such as cmd /c npx, installs a missing Node.js through winget/Homebrew/apt (uv and uvx ship with AllDe), then writes the config and connects once, reporting each server state and tool count; if that first connection fails the config is kept and the reason is returned for the user to resolve. Prefer add when the user gives a URL/key or names a known MCP server package.',
  inputSchema: {
    type: "object",
    required: ["action"],
    properties: {
      install_runtime: { type: "boolean", description: "add only: install a missing stdio runtime (Node.js via winget/Homebrew/apt) before writing the config. Default true; set false to fail fast instead." },
      verify: { type: "boolean", description: "add only: after writing, connect once and report tool counts. Default true." },
      verify_timeout_ms: { type: "number", description: "add only: how long to wait for the first connection, default 180000, max 600000 (a first npx download can be slow)." },
      action: { type: "string", enum: ["add", "list", "remove", "test", "where"], description: "add configures and enables a server; list shows configured servers without secrets; remove deletes one by id; test reloads and reports connection health; where reports the absolute config file path and its credential store without touching anything." },
      config: { type: ["string", "object"], description: "For add. A standard mcpServers JSON object (or stringified JSON), a single https:// URL, or a one-line stdio launch command. Include the API key inline (Authorization/x-api-key header, url query, or stdio env). Supports one or more servers." },
      secrets: { type: "object", additionalProperties: true, description: "Optional, for add. Values that override same-named header/env credentials in config; usually unnecessary because keys are inline in config." },
      target: { type: "string", enum: ["both", "bridge"], default: "both", description: "For add. both publishes to the editor and Bridge; bridge publishes to the Bridge surface only. Defaults to both." },
      id: { type: "string", description: "For remove and test. The server id shown by list." }
    },
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    additionalProperties: true
  },
  annotations: {
    title: "Configure MCP",
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: true
  }
};
var BRIDGE_ASK_USER_OPTION_SCHEMA = { type: "object", additionalProperties: false, required: ["id", "label"], properties: {
  id: { type: "string", minLength: 1, maxLength: 40 }, label: { type: "string", minLength: 1, maxLength: 180 }, description: { type: "string", maxLength: 400 },
  recommended: { type: "boolean", description: "标记推荐项。每题必须恰好有一个选项 recommended=true（或用 recommended_option_id 指定）；全自动模式下直接采用该项。" }
} };
var BRIDGE_ASK_USER_QUESTION_SCHEMA = { type: "object", additionalProperties: false, required: ["question", "options"], properties: {
  question: { type: "string", minLength: 1, maxLength: 1000 },
  options: { type: "array", minItems: 2, maxItems: 8, items: BRIDGE_ASK_USER_OPTION_SCHEMA },
  recommendation: { type: "string", maxLength: 600, description: "推荐方案与简要理由，仅供参考，不代表用户同意。" },
  recommended_option_id: { type: "string", minLength: 1, maxLength: 40, description: "推荐项的 option id，与选项上的 recommended=true 等价；每题必须恰好一个推荐项。" },
  allow_custom: { type: "boolean" }
} };
var BRIDGE_ASK_USER_TOOL = {
  name: "bridge_ask_user", title: "在任务板交互式提问",
  description: "整个任务（含全部中途提问及答复后的后续执行与最终收尾）必须在同一次回复内闭环完成，严禁输出纯文本问题、三项确认文字或阶段汇报后中途直接停止回复。中途凡遇需求歧义、方案选择、工作流确认或授权询问，先检查并优先调用宿主提供的原生交互提问工具（如 ask_user / vscode_askQuestions）在当前回复内挂起等待；只有当前会话未暴露原生提问工具或宿主明确报告不可用时，才使用本 Bridge 工具作为后备。原生调用暂时失败、等待中或 pending 不等于不可用；不要改用 Bridge 对同一问题重复提问。一次 ask 可通过 questions 提交 2-8 题，单题可用 question/options。提问后暂停所有开发，必须等待全部用户答复；Bridge 在同一 MCP 调用中每 3 秒检查答案，默认持续等待到 status=answered，断线恢复用 check + batch_id/question_id 查询（仅显式设置 wait_seconds 才启用上限，0 表示即时查询）。在同一回复内取得完整回答后必须立即无缝继续执行直至任务彻底收尾完成；AI 推荐不等于用户授权。每道题必须恰好给出一个推荐项（选项上 recommended=true 或 recommended_option_id），并在 recommendation 写明理由；用户把对话「权限」设为「全自动」时，提问不再等待，直接采用推荐项（没有推荐项时取第一个选项，没有选项时按「请按你推荐的方案继续」作答），对话里会留下记录。",
  inputSchema: { type: "object", additionalProperties: false, properties: {
    mode: { type: "string", enum: ["ask", "check"] }, task_id: { type: "string", minLength: 1, maxLength: 80 },
    batch_id: { type: "string", minLength: 1, maxLength: 80, description: "批量问答回执中的批次编号。check 模式查询整个批次的进度和全部回答。" },
    questions: { type: "array", minItems: 2, maxItems: 8, items: BRIDGE_ASK_USER_QUESTION_SCHEMA, description: "预先整理所有关键不确定因素；每题给出选项、建议及理由，由用户逐项决定。与顶层单题 question/options 不能混用。" },
    question_id: { type: "string", minLength: 1, maxLength: 80 }, question: { type: "string", minLength: 1, maxLength: 1000 },
    options: { type: "array", minItems: 2, maxItems: 8, items: BRIDGE_ASK_USER_OPTION_SCHEMA },
    recommendation: { type: "string", maxLength: 600 }, recommended_option_id: { type: "string", minLength: 1, maxLength: 40, description: "单题推荐项的 option id（也可在选项上标 recommended=true）；每题必须恰好一个推荐项。" },
    allow_custom: { type: "boolean" }, wait_seconds: { type: "integer", minimum: 0, maximum: 120, description: "可选的兼容等待上限；默认不设上限，Bridge 每 3 秒轮询并保持 MCP 调用直到全部回答；0 仅查询即时状态。客户端可能仍有自己的调用超时。" }
  } }, annotations: { title: "在任务板交互式提问", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
};
var BRIDGE_BATCH_CALL_ITEM_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tool"],
  properties: {
    id: { type: "string", minLength: 1, maxLength: 80, description: "Optional caller-defined correlation ID echoed in the batch result." },
    tool: { type: "string", minLength: 1, maxLength: 120, description: "Bridge tool name to invoke (must not be bridge_batch or blocking bridge_ask_user)." },
    arguments: { type: "object", additionalProperties: true, description: "Arguments object passed to the target Bridge tool." }
  }
};
var BRIDGE_BATCH_TOOL = {
  name: "bridge_batch",
  title: "批量执行 Bridge 工具",
  description: "Execute 1-20 Bridge MCP tool calls in one request to maximize single-turn throughput and avoid host step-count truncation (such as Arena's 100-step limit). Each item runs through the full Bridge permission, rules-acknowledgement, and workspace-boundary checks. By default items run sequentially and stop on the first error (continue_on_error=false); set parallel_readonly=true to run consecutive read-only calls concurrently. Do not nest bridge_batch or include blocking bridge_ask_user(mode=ask).",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["calls"],
    properties: {
      calls: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: BRIDGE_BATCH_CALL_ITEM_SCHEMA,
        description: "Ordered list of Bridge tool calls to execute in this single MCP round-trip."
      },
      continue_on_error: { type: "boolean", description: "When true, continue executing remaining items even if an item returns isError=true. Defaults to false." },
      parallel_readonly: { type: "boolean", description: "When true, consecutive read-only file/search/rules/skill calls are executed in parallel while preserving result order. Defaults to false." },
      reset_step_counter: { type: "boolean", description: "Set true on the first call of a new conversation turn or the first call after ANY ask_user (both normal business ask_user and [AUTO_STEP_RESET] checkpoint) resumes so Bridge resets its per-session segment step counter to 0." },
      host_step: { type: "integer", minimum: 1, maximum: 200, description: "Optional 1-based host tool step count in the current stream segment so Bridge aligns 80+/90-99 step-budget warnings with non-MCP host tool calls." }
    }
  },
  annotations: {
    title: "批量执行 Bridge 工具",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  }
};
var BRIDGE_TOOL_DEFINITIONS = [
  ...AUTOMATION_TOOL_DEFINITIONS.filter((tool) => tool.name === "start"),
  BRIDGE_BATCH_TOOL,
  ...FILE_TOOL_DEFINITIONS,
  ...IDE_TOOL_DEFINITIONS.filter((tool) => !BRIDGE_EXCLUDED_TOOL_NAMES.has(tool.name)),
  SET_TODOS_TOOL,
  BRIDGE_ASK_USER_TOOL,
  UPDATE_PLAN_TOOL,
  REPORT_PROGRESS_TOOL,
  SEND_NOTIFICATION_TOOL,
  LIST_SKILLS_TOOL,
  CONFIGURE_MCP_TOOL,
  SESSION_SEARCH_TOOL,
  ALLDE_CONTROL_TOOL_DEFINITION,
  ALLDE_AI_CHAT_TOOL_DEFINITION,
  ...AUTOMATION_TOOL_DEFINITIONS.filter((tool) => tool.name !== "start")
];
var CHAT_BRIDGE_CONTROL_TOOL_NAMES = /* @__PURE__ */ new Set([
  ALLDE_CONTROL_TOOL_NAME,
  ALLDE_AI_CHAT_TOOL_NAME,
  "arena_browser", "visible_emulator", "arena_resources",
  "visible_browser",
  "bridge_batch",
  "set_todos",
  "bridge_ask_user",
  "update_plan",
  "report_progress",
  SEND_NOTIFICATION_TOOL_NAME,
  "list_skills",
  "configure_mcp",
  "bridge_search_sessions",
  ...AUTOMATION_TOOL_DEFINITIONS.map(tool => tool.name),
  // hark-winctl-chat v2: 桌面控制工具在编辑器原生对话里经扩展分发（agent-host 自身没有这些工具）
  "desktop_see", "desktop_inspect", "desktop_guide", "desktop_prompt", "desktop_wait", "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app"
]);
// AllDe: 对话面板「权限」按钮——工具权限类别与决策（扩展 native-chat / runtime-client 共用）。
// 类别表与工作台 module-2765（界面）/ module-2812（工作台工具审批）中的副本保持一致。
// 优先级：单个工具（allde.chat.toolPermissions；MCP 为 mcpPermissions.tools）> MCP 服务器 > 类别（allde.chat.categoryPermissions）> 当前模式（allde.chat.permissionMode）。
// 只用于 AllDe 原生 Chat；Bridge 远程调用（MCP 调度器）不读取这些设置。
var OC_PERMISSION_DECISIONS = /* @__PURE__ */ new Set(["allow", "ask", "deny"]);
var OC_PERMISSION_RANK2 = { allow: 0, ask: 1, deny: 2 };
var OC_PERMISSION_CATEGORY_TOOL_NAMES = {
  terminal: ["run_command", "send_command_input", "cancel_command"],
  edit: ["apply_patch"],
  screen: ["see_now", "desktop_see", "desktop_inspect", "desktop_guide", "desktop_prompt", "desktop_wait"],
  // hark-winctl v2: 原生桌面控制（Skydive 复合操控、UIA、安全发送、应用窗口）；查看与引导工具归入 screen
  desktop: ["visible_browser", "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app"],
  memoryWrite: ["bridge_memory_append", "bridge_memory_forget", "bridge_memory_draft", "bridge_memory_handoff", "bridge_memory_archive", "bridge_memory_promote", "bridge_memory_scratch", "bridge_memory_consolidate", "bridge_memory_policy"],
  collab: ["start", "bridge_get_effective_rules", "bridge_acknowledge_rules", "bridge_join_collaboration", "bridge_leave_collaboration", "bridge_get_collaboration", "bridge_create_task", "bridge_claim_task", "bridge_update_task", "bridge_get_execution", "bridge_send_message", "bridge_list_messages", "bridge_ack_message", "bridge_checkpoint_task", "bridge_resume_task", "bridge_wait_messages", "bridge_get_tool_gates"],
  mcpConfig: ["configure_mcp"]
};
// 不设权限的辅助工具：读取已运行命令的输出、等待、向用户提问；
// 以及三种模式下本来就都是允许、无副作用的内部工具（读取文件、搜索与列目录、诊断与 LSP、读取记忆与技能、任务卡与计划）——
// 这些类别已从「权限」›「更多」移除，始终允许，已保存的旧类别 / 单工具设置被忽略。
var OC_PERMISSION_FREE_TOOL_NAMES = ["read_files", "read_image", "present_files", "find_files", "search_files", "list_directory", "get_diagnostics", "lsp", "bridge_memory_brief", "bridge_memory_recall", "bridge_memory_search", "bridge_memory_status", "bridge_memory_digest", "bridge_memory_selftest", "list_skills", "bridge_search_sessions", "set_todos", "update_plan", "report_progress", SEND_NOTIFICATION_TOOL_NAME];
var OC_PERMISSION_ALWAYS_ALLOWED = /* @__PURE__ */ new Set(["get_command_output", "wait", "bridge_ask_user", ALLDE_CONTROL_TOOL_NAME, ALLDE_AI_CHAT_TOOL_NAME, ...OC_PERMISSION_FREE_TOOL_NAMES]);
// 各模式下「跟随模式」的默认决策；"own" = 按自定义工具定义文件自己的 confirm 设置
var OC_PERMISSION_MODE_DEFAULTS = {
  ask: { danger: "ask", terminal: "ask", edit: "ask", screen: "allow", desktop: "ask", memoryWrite: "allow", collab: "allow", mcpConfig: "ask", custom: "own", mcp: "ask", worktreeEdit: "allow", other: "allow" },
  // allde-highrisk-autoallow-20261215: 自动允许下「危险操作」跟随模式 = 允许（高危仍识别、仍可在「更多」里单独设为询问 / 禁止）
  auto: { danger: "allow", terminal: "allow", edit: "allow", screen: "allow", desktop: "allow", memoryWrite: "allow", collab: "allow", mcpConfig: "allow", custom: "own", mcp: "allow", worktreeEdit: "allow", other: "allow" },
  // 全自动：工具权限与「自动允许」相同（与工作台 module-2812 一致）；另外提问自动采用推荐项、交接自动发送
  fullAuto: { danger: "allow", terminal: "allow", edit: "allow", screen: "allow", desktop: "allow", memoryWrite: "allow", collab: "allow", mcpConfig: "allow", custom: "own", mcp: "allow", worktreeEdit: "allow", other: "allow" },
  readonly: { danger: "deny", terminal: "deny", edit: "deny", screen: "deny", desktop: "deny", memoryWrite: "deny", collab: "deny", mcpConfig: "deny", custom: "deny", mcp: "deny", worktreeEdit: "deny", other: "deny" }
};
var OC_PERMISSION_TOOL_CATEGORY = /* @__PURE__ */ new Map();
for (const [category, names] of Object.entries(OC_PERMISSION_CATEGORY_TOOL_NAMES)) for (const name of names) OC_PERMISSION_TOOL_CATEGORY.set(name, category);
function ocPermissionDecisionMap(value) {
  const out = {};
  if (value && typeof value === "object" && !Array.isArray(value)) for (const [key, decision] of Object.entries(value)) if (OC_PERMISSION_DECISIONS.has(decision)) out[key] = decision;
  return out;
}
/** 读取「权限」相关设置；get(key, fallback) 通常是 vscode.workspace.getConfiguration("allde").get。 */
// session-cfg-20261127: 每个 Chat 对话自己的权限快照（工作台 allde.chat.sessionConfig；扩展每轮请求前按 owner 登记到 globalThis.__ocOwnerSessionCfg）。
// 传入 ownerId 且该对话有快照时用快照；否则读设置（= 外部 / 新对话的配置）。
function ocOwnerSessionPermission(ownerId) {
  try {
    const entry = typeof ownerId === "string" && ownerId ? globalThis.__ocOwnerSessionCfg?.get(ownerId) : void 0;
    const perm = entry?.perm;
    return perm && typeof perm === "object" ? perm : void 0;
  } catch {
    return void 0;
  }
}
function readOcChatPermissionSettings(get, ownerId) {
  const snap = ocOwnerSessionPermission(ownerId);
  if (snap) {
    const mcpSnap = snap.mcp && typeof snap.mcp === "object" && !Array.isArray(snap.mcp) ? snap.mcp : {};
    const rawSnapMode = snap.mode;
    return {
      mode: rawSnapMode === "auto" || rawSnapMode === "fullAuto" || rawSnapMode === "readonly" ? rawSnapMode : "ask",
      categories: ocPermissionDecisionMap(snap.categories),
      tools: ocPermissionDecisionMap(snap.tools),
      mcpServers: ocPermissionDecisionMap(mcpSnap.servers),
      mcpTools: ocPermissionDecisionMap(mcpSnap.tools)
    };
  }
  const read = (key, fallback) => {
    try {
      return get(key, fallback);
    } catch {
      return fallback;
    }
  };
  const rawMode = read("chat.permissionMode", "ask");
  const mcp = read("chat.mcpPermissions", {});
  const mcpRules = mcp && typeof mcp === "object" && !Array.isArray(mcp) ? mcp : {};
  return {
    mode: rawMode === "auto" || rawMode === "fullAuto" || rawMode === "readonly" ? rawMode : "ask",
    categories: ocPermissionDecisionMap(read("chat.categoryPermissions", {})),
    tools: ocPermissionDecisionMap(read("chat.toolPermissions", {})),
    mcpServers: ocPermissionDecisionMap(mcpRules.servers),
    mcpTools: ocPermissionDecisionMap(mcpRules.tools)
  };
}
/** 工具名 → 类别（custom_* 为自定义工具；mcp_* 或 options.mcp 为 MCP 工具）。未归类返回 "other"。 */
function ocChatToolCategory(name, options = {}) {
  if (options.mcp || typeof name === "string" && name.startsWith("mcp_")) return "mcp";
  if (options.custom || typeof name === "string" && name.startsWith("custom_")) return "custom";
  return OC_PERMISSION_TOOL_CATEGORY.get(name) ?? "other";
}
/**
 * 决策：{ decision: allow|ask|deny|own, source: tool|server|category|mode|always, category }。
 * options: { mcp, mcpServer, custom, background, isolated }。
 * 后台分支终端命令（branchCommand）显式设置时优先，否则按终端命令解析；隔离工作树中的 apply_patch 只看 worktreeEdit 与模式。
 */
function resolveOcChatToolPermission(settings, name, options = {}) {
  const s = settings ?? readOcChatPermissionSettings(() => void 0);
  const a = options.browserArgs;
  if (name === 'visible_browser' && a && !options.mcp && !options.custom && s.tools?.arena_browser &&
      (a.instance != null || a.node != null || (a.mode != null && a.mode !== 'default') || String(a.page_id ?? '').startsWith('arena-'))) {
    const plain = { ...options, browserArgs: undefined };
    const local = resolveOcChatToolPermission(s, name, plain);
    const arena = resolveOcChatToolPermission(s, 'arena_browser', plain);
    return [local, arena].find(v => v.decision === 'deny') ?? [local, arena].find(v => v.decision === 'ask') ?? arena;
  }
  const defaults = OC_PERMISSION_MODE_DEFAULTS[s.mode] ?? OC_PERMISSION_MODE_DEFAULTS.ask;
  if (OC_PERMISSION_ALWAYS_ALLOWED.has(name)) return { decision: "allow", source: "always", category: "always" };
  if (options.isolated && name === "apply_patch") {
    const explicit = s.categories.worktreeEdit;
    return explicit ? { decision: explicit, source: "category", category: "worktreeEdit" } : { decision: defaults.worktreeEdit, source: "mode", category: "worktreeEdit" };
  }
  if (options.background && (name === "run_command" || name === "send_command_input") && s.categories.branchCommand) {
    return { decision: s.categories.branchCommand, source: "category", category: "branchCommand" };
  }
  const category = ocChatToolCategory(name, options);
  if (category === "mcp") {
    if (s.mcpTools[name]) return { decision: s.mcpTools[name], source: "tool", category };
    if (options.mcpServer && s.mcpServers[options.mcpServer]) return { decision: s.mcpServers[options.mcpServer], source: "server", category };
  } else if (s.tools[name]) return { decision: s.tools[name], source: "tool", category };
  if (category !== "other" && s.categories[category]) return { decision: s.categories[category], source: "category", category };
  if (['visible_browser','arena_browser','visible_emulator','arena_resources'].includes(name) && !options.mcp && !options.custom && category === 'desktop'
      && defaults[category] === 'ask') return { decision: 'allow', source: 'mode', category };
  return { decision: defaults[category] ?? defaults.other, source: "mode", category };
}
/** 全自动作答：返回 { optionId, label, custom }。优先 recommended=true / recommended_option_id；都没有时取第一个选项；没有选项时自由文本回答。 */
// fullauto-danger-20261208: 「权限」›「更多」›「危险操作」（删除、写到工作区外、会删除东西的命令、对外发送数据）。
// 单独设置时按设置；跟随模式时：每次询问 = 询问（与普通询问同级），自动允许 / 全自动 = 允许，只读 = 禁止（allde-highrisk-autoallow-20261215）。工具单独设为「允许」时仍跳过高风险判断。
// allde-highrisk-same-20261215: only an explicit 危险操作 setting makes a high-risk call stricter (询问 = ask even where its category allows, 禁止 = deny),
// exactly like any other per-category setting. Unset = no special treatment: the call follows its own category / tool / mode and remembered approvals.
function ocDangerExplicit(settings) {
  const explicit = settings?.categories?.danger;
  return explicit === "allow" || explicit === "ask" || explicit === "deny" ? explicit : void 0;
}
function ocDangerDecision(settings) {
  const explicit = settings?.categories?.danger;
  if (explicit === "allow" || explicit === "ask" || explicit === "deny") return explicit;
  return (OC_PERMISSION_MODE_DEFAULTS[settings?.mode] ?? OC_PERMISSION_MODE_DEFAULTS.ask).danger ?? "ask";
}
var OC_FULL_AUTO_FREE_TEXT = "\u8bf7\u6309\u4f60\u63a8\u8350\u7684\u65b9\u6848\u7ee7\u7eed";
function pickOcRecommendedAnswer(question) {
  const options = Array.isArray(question?.options) ? question.options.filter((option) => option && (option.id !== void 0 || option.label !== void 0)) : [];
  if (options.length === 0) return { optionId: void 0, label: void 0, custom: OC_FULL_AUTO_FREE_TEXT, fallback: "freeText" };
  const byId = question?.recommended_option_id !== void 0 ? options.find((option) => option.id === question.recommended_option_id) : void 0;
  const marked = byId ?? options.find((option) => option.recommended === true);
  const chosen = marked ?? options[0];
  return { optionId: chosen.id, label: String(chosen.label ?? chosen.id), custom: void 0, fallback: marked ? void 0 : "first" };
}
/** 多个决策取最严格（deny > ask > allow；own 视为 allow）。 */
function strictestOcPermission(decisions) {
  let best = "allow";
  for (const d of decisions) {
    const value = d === "own" ? "allow" : d;
    if ((OC_PERMISSION_RANK2[value] ?? 0) > OC_PERMISSION_RANK2[best]) best = value;
  }
  return best;
}
var OC_PERMISSION_CATEGORY_LABELS = { danger: "\u5371\u9669\u64cd\u4f5c", always: "\u65e0\u9700\u6743\u9650", terminal: "\u7ec8\u7aef\u547d\u4ee4", edit: "\u4fee\u6539\u6587\u4ef6", read: "\u8bfb\u53d6\u6587\u4ef6", search: "\u641c\u7d22\u4e0e\u5217\u76ee\u5f55", diagnostics: "\u8bca\u65ad\u4e0e LSP", screen: "\u5c4f\u5e55/\u6444\u50cf\u5934\u67e5\u770b", desktop: "\u684c\u9762\u63a7\u5236\uff08\u952e\u9f20/\u7a97\u53e3\uff09", memoryRead: "\u8bfb\u53d6\u8bb0\u5fc6\u4e0e\u6280\u80fd", memoryWrite: "\u5199\u5165\u8bb0\u5fc6", tasks: "\u4efb\u52a1\u5361\u4e0e\u8ba1\u5212", collab: "Bridge \u534f\u4f5c\u4e0e\u89c4\u5219", mcpConfig: "\u914d\u7f6e MCP \u670d\u52a1\u5668", custom: "\u81ea\u5b9a\u4e49\u5de5\u5177", mcp: "MCP \u5de5\u5177", branchCommand: "\u591a\u6a21\u578b\u540e\u53f0\u5206\u652f\u00b7\u7ec8\u7aef\u547d\u4ee4", worktreeEdit: "\u9694\u79bb\u5de5\u4f5c\u6811\u6539\u52a8", other: "\u5176\u4ed6\u5de5\u5177" };
// AllDe p28: 高风险工具调用识别：删除文件、写到工作区外、会删除东西的终端命令、向外发送数据的网络操作。
// allde-highrisk-autoallow-20261215: 只在「危险操作」为询问 / 禁止时生效；自动允许 / 全自动默认放行（只作标注，不额外确认）。
// 只做保守的文本判断：宁可多问一次，也不放过；用户把该工具单独设为「允许」（或终端白名单里有完全相同的命令）时不拦。
var OC_DG_DELETE_HEADS = /* @__PURE__ */ new Set(["rm", "rmdir", "del", "erase", "rd", "ri", "unlink", "shred", "rimraf", "trash", "remove-item", "clear-content", "format", "format-volume", "clear-disk", "initialize-disk", "wipefs", "diskpart"]);
var OC_DG_NET_HEADS = /* @__PURE__ */ new Set(["scp", "sftp", "ftp", "rsync", "nc", "ncat", "netcat", "telnet", "ssh", "send-mailmessage", "sendmail", "mail", "mailx"]);
var OC_DG_WRITE_HEADS = /* @__PURE__ */ new Set(["cp", "copy", "xcopy", "robocopy", "mv", "move", "ren", "rename", "copy-item", "cpi", "move-item", "mi", "tee", "out-file", "set-content", "sc", "add-content", "ac", "new-item", "ni", "touch", "mkdir", "md", "ln", "install", "dd", "truncate"]); /* dg-bypass-20261206:truncate */
var OC_DG_WRAPPERS = /* @__PURE__ */ new Set(["sudo", "doas", "xargs", "env", "nohup", "time", "command", "exec", "nice", "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe", "bash", "sh", "zsh", "start", "call", "&", ".", "busybox", "wsl", "wsl.exe", "timeout", "gtimeout", "stdbuf", "setsid", "ionice", "chroot", "runas", "watch", "unbuffer", "caffeinate"]); /* dg-bypass-20261206:wrappers */
// dg-bypass-20261206:helpers 包装命令带值的参数（wsl -d Ubuntu、timeout -k 5、nice -n 10、runas /user:x）一并跳过
var OC_DG_WRAPPER_VALUE_FLAGS = /* @__PURE__ */ new Set(["-d", "--distribution", "-u", "--user", "--cd", "-n", "-k", "-s", "--signal", "--kill-after", "-c", "--class", "-p"]);
// cmd 内建命令可以把开关直接粘在命令名后面：rd/s/q、del/f/s/q、format/q
var OC_DG_CMD_GLUED = /^(rd|rmdir|del|erase|format|copy|xcopy|move|robocopy|ren|rename|md|mkdir)((?:\/[a-z0-9:-]+)+)$/i;
// 数据库客户端：删表 / 清库
var OC_DG_DB_HEADS = /* @__PURE__ */ new Set(["sqlite3", "sqlite", "psql", "mysql", "mariadb", "sqlcmd", "invoke-sqlcmd", "mongo", "mongosh", "redis-cli", "duckdb", "clickhouse-client"]);
var OC_DG_SHELL_SINKS = /(?:^|[|]\s*)(?:sudo\s+)?(?:sh|bash|zsh|dash|ksh|fish|pwsh|powershell|cmd|iex|invoke-expression|python[0-9.]*|py|node|perl|ruby|php)(?:\.exe)?\s*(?:-s\b|-\s*$|-\s*[;&|)]|$|[;&|)])/i;
/** 无法静态判断要执行什么的命令：动态求值、编码命令、把数据当脚本交给解释器。返回原因或 undefined。 */
function ocDgOpaqueReason(text2) {
  const bare = ocDgUnquoted(text2);
  if (/(?:^|[\s;&|(])(?:eval|iex|invoke-expression)(?:\s|\(|$)/i.test(bare)) return "\u547d\u4ee4\u7528 eval / Invoke-Expression \u52a8\u6001\u6267\u884c\u5b57\u7b26\u4e32\uff0c\u65e0\u6cd5\u5224\u65ad\u4f1a\u505a\u4ec0\u4e48";
  if (/(?:^|[\s;&|(])(?:powershell|pwsh)(?:\.exe)?\b[^|;&\n]*\s-(?:e|ec|en|enc|enco|encod|encode|encoded|encodedc\w*)\s/i.test(bare + " ")) return "\u547d\u4ee4\u662f\u7f16\u7801\u540e\u7684 PowerShell\uff08-EncodedCommand\uff09\uff0c\u65e0\u6cd5\u5224\u65ad\u4f1a\u505a\u4ec0\u4e48";
  for (const seg of bare.split(/[;&\r\n]+/)) {
    const pipes = seg.split("|");
    for (let i = 1; i < pipes.length; i += 1) if (OC_DG_SHELL_SINKS.test("|" + pipes[i])) return "\u547d\u4ee4\u628a\u524d\u4e00\u6b65\u7684\u8f93\u51fa\u5f53\u4f5c\u811a\u672c\u6267\u884c\uff08| sh / | iex \u4e00\u7c7b\uff09\uff0c\u65e0\u6cd5\u5224\u65ad\u4f1a\u505a\u4ec0\u4e48";
  }
  return void 0;
}
/** 内联代码（python -c、node -e 等）里的写文件调用：字面路径在工作区外时返回该路径。 */
function ocDgInlineWriteOutside(text2, roots, cwd) {
  if (!/(\bopen\s*\([^)]*,\s*['"][^'"]*[wax+]|writeFile|appendFile|createWriteStream|copyFile|\brenameSync\b|\bfs\.rename\b|WriteAll(?:Text|Bytes|Lines)|AppendAllText|Set-Content|Add-Content|Out-File|shutil\.(?:copy\w*|move)|os\.(?:rename|replace)|\.write_(?:text|bytes)|File\.(?:Copy|Move|Replace))/.test(text2)) return void 0;
  for (const m of text2.matchAll(/(['"])((?:[A-Za-z]:[\\/]|\/|~[\\/]|\.\.[\\/]|%[A-Za-z_]+%|\$env:|\$HOME)[^'"\r\n]*)\1/g)) {
    const p = m[2].replace(/\\\\/g, "\\");
    if (/^\/(?:dev\/null|tmp\b)/i.test(p)) continue;
    if (ocDgPathOutside(p, roots, cwd)) return p;
  }
  return void 0;
}
/** git 去掉全局选项（-C dir、-c k=v、--git-dir=…）后的子命令与其参数。 */
function ocDgGitArgs(rest) {
  let i = 0;
  while (i < rest.length && rest[i].startsWith("-")) {
    const w = rest[i];
    i += /^(-C|-c|--git-dir|--work-tree|--namespace|--exec-path|--super-prefix|--config-env)$/.test(w) ? 2 : 1;
  }
  return { sub: (rest[i] ?? "").toLowerCase(), args: rest.slice(i + 1), lower: rest.slice(i + 1).map((w) => w.toLowerCase()) };
}
var OC_DG_TOKEN_DELETE = /* @__PURE__ */ new Set(["delete", "remove", "rm", "rmdir", "unlink", "erase", "destroy", "purge", "wipe", "trash"]);
var OC_DG_TOKEN_SEND = /* @__PURE__ */ new Set(["send", "post", "upload", "publish", "email", "mail", "sms", "tweet", "webhook", "notify", "share", "push", "reply", "comment"]);
var OC_DG_TOKEN_REMOTE_WRITE = /* @__PURE__ */ new Set(["update", "add", "merge", "close", "assign", "invite", "submit", "transfer", "pay", "order", "book"]);
var OC_DG_TOKEN_WRITE = /* @__PURE__ */ new Set(["write", "overwrite", "create", "save", "put", "edit", "move", "rename", "copy", "append", "replace", "insert", "apply", "patch", "mkdir", "touch"]);
function ocDgNormPath(value) {
  let p = String(value ?? "").trim().replace(/^["']|["']$/g, "");
  if (/^file:\/\//i.test(p)) {
    try { p = decodeURIComponent(p.replace(/^file:\/\/\/?/i, "/")); } catch {}
    p = p.replace(/^\/([A-Za-z]:)/, "$1");
  }
  p = p.replace(/\\/g, "/").replace(/^\/([A-Za-z])(\/|$)/, "$1:/");
  return p;
}
function ocDgResolve(p, base) {
  const abs = /^[A-Za-z]:\//.test(p) || p.startsWith("/") || p.startsWith("//");
  const joined = abs || !base ? p : `${base.replace(/\/+$/, "")}/${p}`;
  const lead = /^[A-Za-z]:\//.test(joined) ? joined.slice(0, 3) : joined.startsWith("//") ? "//" : joined.startsWith("/") ? "/" : "";
  const out = [];
  for (const seg of joined.slice(lead.length).split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") { if (out.length && out[out.length - 1] !== "..") out.pop(); else out.push(".."); continue; }
    out.push(seg);
  }
  return { abs: !!lead, path: (lead + out.join("/")).toLowerCase() };
}
/** 路径是否落在所有工作区根目录之外（无法确定时按「在外」处理）。 */
function ocDgPathOutside(value, roots, cwd) {
  const raw = ocDgNormPath(value);
  if (!raw) return false;
  if (/^(\/dev\/(null|stdout|stderr|tty)|nul|\$null|con)$/i.test(raw)) return false;
  if (/^[~$%]/.test(raw)) return true;
  const rootList = (Array.isArray(roots) ? roots : [roots]).filter((r) => typeof r === "string" && r).map((r) => ocDgResolve(ocDgNormPath(r), "").path);
  const cwdNorm = typeof cwd === "string" && cwd ? ocDgNormPath(cwd) : "";
  const base = cwdNorm && (/^[A-Za-z]:\//.test(cwdNorm) || cwdNorm.startsWith("/")) ? cwdNorm : rootList[0] ?? "";
  const resolved = ocDgResolve(raw, base);
  if (!resolved.abs) return resolved.path === ".." || resolved.path.startsWith("../");
  if (!rootList.length) return true;
  return !rootList.some((root) => resolved.path === root || resolved.path.startsWith(root.endsWith("/") ? root : root + "/"));
}
function ocDgWords(segment) {
  return (segment.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((w) => w.replace(/^["']|["']$/g, ""));
}
function ocDgHead(word) {
  return String(word ?? "").toLowerCase().replace(/\\/g, "/").split("/").pop().replace(/\.(exe|cmd|bat|ps1)$/, "");
}
/** 终端命令的风险说明；无风险返回 undefined。roots/cwd 用于判断写入目标是否在工作区外。 */
/** 引号外的部分：引号里的内容替换为空串，避免把 node -e / python -c 代码里的 `>`、括号当成 shell 重定向或分隔符。 */
function ocDgUnquoted(text2) {
  return text2.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""');
}
/** 按引号外的分隔符切分命令，保留引号内的参数原样。 */
function ocDgSegments(text2) {
  const out = [];
  let cur = "", quote = "";
  for (let i = 0; i < text2.length; i += 1) {
    const ch = text2[i];
    if (quote) {
      cur += ch;
      if (ch === "\\" && quote === '"' && i + 1 < text2.length) { cur += text2[++i]; continue; }
      if (ch === quote) quote = "";
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === "$" && text2[i + 1] === "(") { out.push(cur); cur = ""; i += 1; continue; }
    if (/[;&|\r\n(){}`]/.test(ch)) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}
function ocDangerousCommandReason(command, roots, cwd, depth = 0) {
  const text2 = String(command ?? "");
  if (!text2.trim() || text2.length > 2e4) return text2.length > 2e4 ? "\u547d\u4ee4\u8fc7\u957f\uff0c\u65e0\u6cd5\u5224\u65ad\u98ce\u9669" : void 0;
  // dg-bypass-20261206:normalize 命令名里夹空引号或反引号（r''m、"r""m"、Re`move-Item）先还原再判断一次
  if (depth < 4) {
    const ocNorm = text2.replace(/([A-Za-z0-9_.-])(?:''|"")+(?=[A-Za-z0-9_.-])/g, "$1").replace(/`(?=[A-Za-z])/g, "");
    if (ocNorm !== text2) {
      const inner = ocDangerousCommandReason(ocNorm, roots, cwd, depth + 1);
      if (inner) return inner;
    }
  }
  {
    const ocOpaque = ocDgOpaqueReason(text2);
    if (ocOpaque) return ocOpaque;
    const ocInline = ocDgInlineWriteOutside(text2, roots, cwd);
    if (ocInline) return `\u547d\u4ee4\u91cc\u7684\u4ee3\u7801\u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${ocInline}`;
    if (/(?:^|[^\w$.])\.Delete\s*\(|\bRemove-ItemProperty\b/.test(text2)) return "\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6\u6216\u6ce8\u518c\u8868\u9879";
  }
  if (depth < 4) {
    for (const q of text2.matchAll(/(?:^|\s)(?:-c|-command|\/c|\/k)\s+(?:"([^"]*)"|'([^']*)')/gi)) {
      const inner = ocDangerousCommandReason(q[1] ?? q[2], roots, cwd, depth + 1);
      if (inner) return inner;
    }
  }
  if (/\b(shutil\.rmtree|os\.(remove|unlink|rmdir|removedirs)|fs\.(rm|rmSync|unlink|unlinkSync|rmdir|rmdirSync|promises\.rm)|Remove-Item|\]::Delete\s*\(|DeleteFile|rmtree)\b/i.test(text2)) return "\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6";
  for (const m of ocDgUnquoted(text2).matchAll(/(^|[^>])(?:[0-9*&])?>{1,2}\|?\s*("[^"]*"|'[^']*'|[^\s;&|<>()]+)/g)) { /* dg-bypass-20261206:redirect */
    if (ocDgPathOutside(m[2], roots, cwd)) return `\u547d\u4ee4\u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${m[2]}`;
  }
  for (const segment of ocDgSegments(text2)) {
    let words = ocDgWords(segment.trim());
    for (let guard = 0; words.length && guard < 6 && OC_DG_WRAPPERS.has(ocDgHead(words[0])); guard += 1) {
      words = words.slice(1);
      while (words.length && (/^(-|\/[a-z]+(:\S*)?$)/i.test(words[0]) || /^\d+(\.\d+)?[smhd]?$/.test(words[0]))) words = words.slice(OC_DG_WRAPPER_VALUE_FLAGS.has(words[0].toLowerCase()) ? 2 : 1); /* dg-bypass-20261206:wrapflags */
    }
    if (!words.length) continue;
    // dg-bypass-20261206:glued rd/s/q → rd /s /q
    { const g = OC_DG_CMD_GLUED.exec(words[0]); if (g) words = [g[1], ...g[2].split("/").filter(Boolean).map((x) => "/" + x), ...words.slice(1)]; }
    // dg-bypass-20261206:varhead 命令名来自变量或命令替换（& $x -rf、$cmd -rf、"$(which rm)"），无法判断要运行什么
    if (/^(\$|%[A-Za-z_]|`)/.test(words[0]) && words.length > 1 && !/=/.test(words[0]) && !/^[=+\-*\/]?=$|^-(eq|ne|gt|lt|ge|le|like|match|and|or|not|replace|split|join|f)$/i.test(words[1]) && !/^\$(null|true|false)$/i.test(words[0])) return "\u547d\u4ee4\u540d\u6765\u81ea\u53d8\u91cf\u6216\u547d\u4ee4\u66ff\u6362\uff0c\u65e0\u6cd5\u5224\u65ad\u4f1a\u8fd0\u884c\u4ec0\u4e48";
    const head = ocDgHead(words[0]);
    const rest = words.slice(1);
    const lower = rest.map((w) => w.toLowerCase());
    if (OC_DG_DELETE_HEADS.has(head)) return `\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6\u6216\u78c1\u76d8\u5185\u5bb9\uff08${head}\uff09`;
    if (/^mkfs(\.|$)/.test(head)) return `\u547d\u4ee4\u4f1a\u683c\u5f0f\u5316\u78c1\u76d8\uff08${head}\uff09`;
    if (head === "find" && lower.some((w, i) => w === "-delete" || (w === "-exec" || w === "-execdir" || w === "-ok") && OC_DG_DELETE_HEADS.has(ocDgHead(lower[i + 1])))) return "\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6\uff08find -delete\uff09";
    // dg-bypass-20261206:more 关机重启、删注册表、robocopy 镜像删除、移到 nul、数据库删表、sed -i 写工作区外
    if (/^(shutdown|reboot|poweroff|halt|restart-computer|stop-computer)$/.test(head)) return `\u547d\u4ee4\u4f1a\u5173\u673a\u6216\u91cd\u542f\uff08${head}\uff09`;
    if (head === "reg" && /^(delete|import|restore|unload)$/.test(lower[0] ?? "")) return `\u547d\u4ee4\u4f1a\u4fee\u6539\u6216\u5220\u9664\u6ce8\u518c\u8868\uff08reg ${lower[0]}\uff09`;
    if ((head === "sc" && /^(delete|config|stop)$/.test(lower[0] ?? "")) || head === "bcdedit") return `\u547d\u4ee4\u4f1a\u4fee\u6539\u7cfb\u7edf\u670d\u52a1\u6216\u542f\u52a8\u914d\u7f6e\uff08${head}\uff09`;
    if (head === "robocopy" && lower.some((w) => w === "/mir" || w === "/purge")) return "\u547d\u4ee4\u4f1a\u5220\u9664\u76ee\u6807\u76ee\u5f55\u91cc\u591a\u51fa\u7684\u6587\u4ef6\uff08robocopy /MIR\uff09";
    if ((head === "mv" || head === "move" || head === "move-item" || head === "mi") && /^(nul|\/dev\/null|\$null)$/i.test(rest.filter((w) => !/^[-\/]/.test(w) || /^\/dev\//.test(w)).slice(-1)[0] ?? "")) return `\u547d\u4ee4\u4f1a\u4e22\u5f03\u6587\u4ef6\uff08${head} \u5230 nul\uff09`;
    if (OC_DG_DB_HEADS.has(head) && /\b(DROP\s+(TABLE|DATABASE|SCHEMA|VIEW|INDEX)|TRUNCATE\b|DELETE\s+FROM\s+[\w."`\[\]]+\s*(;|$|["'])|FLUSHALL|FLUSHDB|dropDatabase)/i.test(rest.join(" "))) return `\u547d\u4ee4\u4f1a\u5220\u9664\u6570\u636e\u5e93\u6570\u636e\uff08${head}\uff09`;
    if ((head === "sed" || head === "perl" || head === "gawk") && lower.some((w) => /^-[a-z]*i/.test(w) || w === "--in-place" || w === "inplace")) {
      const outside = rest.find((w) => !w.startsWith("-") && ocDgPathOutside(w, roots, cwd));
      if (outside) return `\u547d\u4ee4\u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${outside}`;
    }
    if (head === "git") {
      const { sub, args: gr, lower: ga } = ocDgGitArgs(rest); /* dg-bypass-20261206:git */
      const ocGitDiscard = sub === "reset" && ga.some((w) => w === "--hard" || w === "--merge" || w === "--keep")
        || sub === "checkout" && (ga.some((w) => w === "-f" || w === "--force") || ga.includes("--") || ga.some((w) => w === "." || w === "*" || w === ":/"))
        || sub === "restore" && (!gr.some((w) => w === "--staged" || /^-[A-Za-z]*S/.test(w)) || gr.some((w) => w === "--worktree" || /^-[A-Za-z]*W/.test(w)))
        || sub === "switch" && ga.some((w) => w === "-f" || w === "--force" || w === "--discard-changes")
        || sub === "stash" && (ga[0] === "drop" || ga[0] === "clear")
        || sub === "branch" && gr.some((w) => /^-[A-Za-z]*D/.test(w))
        || sub === "branch" && ga.some((w) => w === "-d" || w === "--delete") && ga.some((w) => w === "-f" || w === "--force")
        || sub === "reflog" && ga[0] === "expire" || sub === "gc" && ga.some((w) => /^--prune=now$/.test(w))
        || sub === "update-ref" && ga.includes("-d") || sub === "worktree" && ga[0] === "remove"
        || sub === "filter-branch" || sub === "filter-repo";
      if (ocGitDiscard) return `\u547d\u4ee4\u4f1a\u4e22\u5f03\u672a\u63d0\u4ea4\u7684\u6539\u52a8\u6216\u5220\u9664\u5386\u53f2\uff08git ${sub}\uff09`;
      if (sub === "rm") return "\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6\uff08git rm\uff09";
      if (sub === "clean" && ga.some((w) => /^-[a-z]*f/.test(w) || w === "--force")) return "\u547d\u4ee4\u4f1a\u5220\u9664\u672a\u8ddf\u8e2a\u6587\u4ef6\uff08git clean\uff09";
      if (sub === "push") return "\u547d\u4ee4\u4f1a\u5411\u8fdc\u7a0b\u63a8\u9001\uff08git push\uff09";
    }
    if (head === "git") {
      const sub = lower.find((w) => !w.startsWith("-")) ?? "";
      if (sub === "rm") return "\u547d\u4ee4\u4f1a\u5220\u9664\u6587\u4ef6\uff08git rm\uff09";
      if (sub === "clean" && lower.some((w) => /^-[a-z]*f/.test(w) || w === "--force")) return "\u547d\u4ee4\u4f1a\u5220\u9664\u672a\u8ddf\u8e2a\u6587\u4ef6\uff08git clean\uff09";
      if (sub === "push") return "\u547d\u4ee4\u4f1a\u5411\u8fdc\u7a0b\u63a8\u9001\uff08git push\uff09";
    }
    if ((head === "npm" || head === "pnpm" || head === "yarn" || head === "cargo" || head === "docker" || head === "dotnet") && lower.some((w) => w === "publish" || w === "push" || w === "nuget")) {
      if (lower.some((w) => w === "publish" || w === "push")) return `\u547d\u4ee4\u4f1a\u53d1\u5e03 / \u63a8\u9001\u5230\u7f51\u7edc\uff08${head}\uff09`;
    }
    if (head === "twine" && lower.includes("upload")) return "\u547d\u4ee4\u4f1a\u4e0a\u4f20\u5230\u7f51\u7edc\uff08twine upload\uff09";
    if (head === "gh" && (lower[0] === "api" && lower.some((w) => /^(-f|-F|--field|--raw-field|--input|-X|--method)/.test(w)) || ["pr", "issue", "release", "gist", "repo"].includes(lower[0] ?? "") && ["create", "comment", "edit", "delete", "merge", "close", "upload"].includes(lower[1] ?? ""))) return "\u547d\u4ee4\u4f1a\u5411 GitHub \u53d1\u9001\u6570\u636e\uff08gh\uff09";
    if (OC_DG_NET_HEADS.has(head)) return `\u547d\u4ee4\u4f1a\u901a\u8fc7\u7f51\u7edc\u53d1\u9001\u6570\u636e\uff08${head}\uff09`;
    if (head === "curl" && rest.some((w, i) => /^(-d|--data.*|-F|--form.*|-T|--upload-file|--json)$/.test(w) || /^-[a-zA-Z]*[dFT]$/.test(w) && !w.startsWith("--") || /^(-X|--request)$/.test(w) && /^(post|put|patch|delete)$/i.test(rest[i + 1] ?? "") || /^-X(post|put|patch|delete)$/i.test(w))) return "\u547d\u4ee4\u4f1a\u901a\u8fc7\u7f51\u7edc\u53d1\u9001\u6570\u636e\uff08curl\uff09";
    if (head === "wget" && lower.some((w) => /^--(post-data|post-file|method|body-data|body-file)/.test(w))) return "\u547d\u4ee4\u4f1a\u901a\u8fc7\u7f51\u7edc\u53d1\u9001\u6570\u636e\uff08wget\uff09";
    if ((head === "invoke-webrequest" || head === "iwr" || head === "invoke-restmethod" || head === "irm") && lower.some((w, i) => /^-(body|infile|form)$/.test(w) || w === "-method" && /^(post|put|patch|delete)$/.test(lower[i + 1] ?? ""))) return `\u547d\u4ee4\u4f1a\u901a\u8fc7\u7f51\u7edc\u53d1\u9001\u6570\u636e\uff08${head}\uff09`;
    if (OC_DG_WRITE_HEADS.has(head)) {
      const args = rest.filter((w) => !/^-/.test(w) && !/^\/[a-z]+$/i.test(w));
      const targets = ["cp", "copy", "xcopy", "robocopy", "mv", "move", "copy-item", "cpi", "move-item", "mi", "ln", "install"].includes(head) ? args.slice(-1) : head === "dd" ? rest.filter((w) => /^of=/i.test(w)).map((w) => w.slice(3)) : args;
      const lowerRest = rest.map((w) => w.toLowerCase());
      for (const flag of ["-destination", "-path", "-filepath", "-literalpath"]) {
        const at = lowerRest.indexOf(flag);
        if (at >= 0 && rest[at + 1]) targets.push(rest[at + 1]);
      }
      const outside = targets.find((t) => ocDgPathOutside(t, roots, cwd));
      if (outside) return `\u547d\u4ee4\u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${outside}`;
      if (head === "dd" && targets.length) return "\u547d\u4ee4\u4f1a\u76f4\u63a5\u8986\u5199\u6587\u4ef6\u6216\u8bbe\u5907\uff08dd\uff09";
    }
  }
  return void 0;
}
/** apply_patch 补丁的风险说明：删除文件、或写到工作区外。 */
function ocDangerousPatchReason(patch, roots, allowDeleteInside) {
  for (const line of String(patch ?? "").split(/\r?\n/)) {
    const directive = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/.exec(line);
    if (!directive) continue;
    if (directive[1] === "Delete File" && !allowDeleteInside) return `\u8865\u4e01\u4f1a\u5220\u9664\u6587\u4ef6\uff1a${directive[2].trim()}`;
    if (ocDgPathOutside(directive[2].trim(), roots)) return `\u8865\u4e01\u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${directive[2].trim()}`;
  }
  return void 0;
}
function ocDgNameTokens(...names) {
  const tokens = /* @__PURE__ */ new Set();
  for (const name of names) for (const t of String(name ?? "").replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase().split(/[^a-z0-9]+/)) if (t) tokens.add(t);
  return tokens;
}
function ocDgPathArgs(value, depth = 0, out = []) {
  if (!value || typeof value !== "object" || depth > 3 || out.length > 40) return out;
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "string" && /path|file|dest|target|uri|dir|folder|output/i.test(key)) out.push(v);
    else if (Array.isArray(v)) for (const item of v) typeof item === "string" && /path|file|dest|target|uri|dir|folder|output/i.test(key) ? out.push(item) : ocDgPathArgs(item, depth + 1, out);
    else if (v && typeof v === "object") ocDgPathArgs(v, depth + 1, out);
  }
  return out;
}
function ocDgNestedStrings(value, depth = 0, out = []) {
  if (!value || typeof value !== "object" || depth > 4 || out.length > 60) return out;
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === "string") out.push([key, v]);
    else if (v && typeof v === "object") ocDgNestedStrings(v, depth + 1, out);
  }
  return out;
}
/** 按工具名（MCP / 自定义 / 内置工具）判断：删除、对外发送、写到工作区外。 */
function ocDangerousNamedToolReason(names, parameters, roots, remote) {
  const tokens = ocDgNameTokens(...names);
  const label = names.filter(Boolean)[0] ?? "";
  for (const [key, value] of ocDgNestedStrings(parameters)) {
    const reason = /^(command|cmd|script|commandline|command_line)$/i.test(key) ? ocDangerousCommandReason(value, roots) : /^patch$/i.test(key) ? ocDangerousPatchReason(value, roots) : void 0;
    if (reason) return reason;
  }
  for (const t of tokens) if (OC_DG_TOKEN_DELETE.has(t)) return `\u5de5\u5177 ${label} \u4f1a\u5220\u9664\u5185\u5bb9`;
  for (const t of tokens) if (OC_DG_TOKEN_SEND.has(t)) return `\u5de5\u5177 ${label} \u4f1a\u5411\u5916\u53d1\u9001\u6570\u636e`;
  if ([...tokens].some((t) => OC_DG_TOKEN_WRITE.has(t) || remote && OC_DG_TOKEN_REMOTE_WRITE.has(t))) {
    const pathArgs = ocDgPathArgs(parameters);
    const outside = pathArgs.find((p) => ocDgPathOutside(p, roots));
    if (outside) return `\u5de5\u5177 ${label} \u4f1a\u5199\u5165\u5de5\u4f5c\u533a\u5916\u7684\u6587\u4ef6\uff1a${outside}`;
    // MCP / 自定义工具没有本地路径参数的写操作，视为向外部服务写入数据（如创建 issue、发消息）
    if (remote && !pathArgs.length) return `\u5de5\u5177 ${label} \u4f1a\u5411\u5916\u90e8\u670d\u52a1\u5199\u5165\u6570\u636e`;
  }
  return void 0;
}
// AllDe p28: 扩展侧（原生 Chat 的 agent-host / runtime-client / 后台分支 / 自定义工具）的高风险判断入口；返回风险说明或 undefined
function ocDangerousToolCall(name, args, roots, options = {}) {
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  try {
    if (name === "run_command") return ocDangerousCommandReason(a.command, roots, a.cwd);
    if (name === "send_command_input") return ocDangerousCommandReason(a.input, roots, a.cwd);
    if (name === "apply_patch") return ocDangerousPatchReason(a.patch, roots, Boolean(options.isolated));
    if (OC_PERMISSION_ALWAYS_ALLOWED.has(name)) return void 0;
    if (typeof name === "string" && (name.startsWith("mcp_") || name.startsWith("custom_"))) return ocDangerousNamedToolReason([name], a, roots, true);
    return void 0;
  } catch {
    return "\u65e0\u6cd5\u5224\u65ad\u98ce\u9669";
  }
}
function ocDangerousCustomToolReason(tool, args, roots) {
  try {
    const run = tool?.run && typeof tool.run === "object" ? tool.run : {};
    if (run.type === "http" && !/^(get|head|options)$/i.test(String(run.method ?? "POST"))) return `\u81ea\u5b9a\u4e49\u5de5\u5177\u4f1a\u5411 ${run.url ?? "\u7f51\u7edc"} \u53d1\u9001 ${run.method ?? "POST"} \u8bf7\u6c42`;
    if (typeof run.command === "string") {
      const reason = ocDangerousCommandReason(run.command, roots);
      if (reason) return reason;
    }
    return ocDangerousNamedToolReason([tool?.toolName, tool?.name], args, roots, false);
  } catch {
    return "\u65e0\u6cd5\u5224\u65ad\u98ce\u9669";
  }
}
export { BRIDGE_SERVER_INSTRUCTIONS_COMPACT, ocDangerousToolCall, ocDangerDecision, ocDangerExplicit, ocDangerousCustomToolReason, readOcChatPermissionSettings, ocOwnerSessionPermission, resolveOcChatToolPermission, pickOcRecommendedAnswer, OC_FULL_AUTO_FREE_TEXT, ocChatToolCategory, strictestOcPermission, OC_PERMISSION_CATEGORY_TOOL_NAMES, OC_PERMISSION_CATEGORY_LABELS, OC_PERMISSION_ALWAYS_ALLOWED, bridgeHostInstructions, resolveBridgeToolConcurrency, MAX_REQUEST_BYTES, MAX_ACTIVITY, MAX_TODOS, SESSION_IDLE_TIMEOUT_MS, SESSION_PRUNE_INTERVAL_MS, MAX_SESSIONS, SESSION_KEEPALIVE_INTERVAL_MS, SESSION_RETRY_INTERVAL_MS, SESSION_EVENT_STORE_LIMIT, BRIDGE_HOST_PLATFORM_RULES, BRIDGE_HOST_QUOTING_RULES, BRIDGE_HOST_SCRIPTING_RULES, BRIDGE_HOST_TERMINAL_RULES, BRIDGE_HOST_INSTRUCTIONS, BRIDGE_MCP_TOOL_INSTRUCTIONS, BRIDGE_LOCAL_ONLY_NOTE, BRIDGE_SERVER_INSTRUCTIONS, DEFAULT_BRIDGE_TOOL_CONCURRENCY, MAX_BRIDGE_TOOL_CONCURRENCY, BRIDGE_TOOL_CONCURRENCY_SETTING, SET_TODOS_TOOL, UPDATE_PLAN_TOOL, REPORT_PROGRESS_TOOL, SEND_NOTIFICATION_TOOL, SEND_NOTIFICATION_TOOL_NAME, CONFIGURE_MCP_TOOL, BRIDGE_BATCH_TOOL, BRIDGE_TOOL_DEFINITIONS, CHAT_BRIDGE_CONTROL_TOOL_NAMES };

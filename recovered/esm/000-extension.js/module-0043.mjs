// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/bridge-agent-instructions.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/bridge-agent-instructions.ts
init_define_ALLDE_BUILD_INFO();
// src/task-planning-instructions.ts

var TASK_PLANNING_PRIORITY = "Strict on-demand task cards: Do NOT call set_todos for greetings, casual chat, pure Q&A, quick lookups, 1-2 commands, or small single-file edits/fixes. ONLY create ONE task card via set_todos(new_task=true) in Simplified Chinese when executing a genuinely complex multi-step task (3+ distinct phases across multiple files/modules, feature builds, or multi-stage refactors where a live checklist genuinely helps the user track progress). Keep at most one in_progress, revise freely via mode='replace'/'patch' + remove_ids, and close before your final reply (lifecycle='completed' only when verified, else 'blocked'/'cancelled'; never ask the user to manually finish the card). Reuse the existing card for follow-ups on the same goal without new_task.";
// src/managed-terminal-instructions.ts

var BRIDGE_TERMINAL_REUSE_RULE = "Terminal reuse: idle owner-scoped shells matching cwd are reused (closing after 2h idle); omit cwd to continue in your last idle shell (starts at workspace root). Windows native and MSYS /d/... paths resolve to the same cwd.";
var BRIDGE_POWERSHELL_QUOTING_RULE = "PowerShell from Bash: wrap `powershell.exe -Command '...'` in single quotes (or run a `.ps1` file) so Bash does not expand `$vars`, `$_`, `$()`, or backticks; avoid huge `-EncodedCommand` strings.";
// src/bridge-agent-instructions.ts
var CODE_STRUCTURE_GUIDANCE = "Favor high cohesion and low coupling: keep related behavior together, interfaces narrow, and dependencies explicit.";
var BRIDGE_BASH_TERMINAL_CONTRACT = "Command is native Bash source (not PowerShell/CMD/zsh); pass the script body directly without `/bin/bash -c` or `bash -lc` wrappers. Quote paths/expansions; invoke `powershell.exe` only for Windows-specific APIs or `.ps1` scripts.";
var BRIDGE_COMMAND_OWNER_RULE = "Command scope: poll, send input, or cancel using the exact `cmd_...` `command_id` (never `terminal_id`) under the same owner identity. On `COMMAND_NOT_ACCESSIBLE`, do not blindly rerun; on `timeout_ms` returning `status=running`, continue via `get_command_output` at `next_offset`.";
var BRIDGE_PIPELINE_STATUS_RULE = 'Use `set -o pipefail` or capture `("${PIPESTATUS[@]}")` immediately; `pipeline_exit_codes` are reported.';
var BASH_COMMAND_INPUT_DESCRIPTION = "Native Bash command or multiline script body (do not wrap in `bash -lc` / `/bin/bash -c`). Quote paths and `$variables`.";
function managedBashDescription(platform) {
  const platformDetails = platform === "win32" ? "Windows runs bundled Bash (PortableGit tools on PATH; `/c/...` and `C:/...` work in shell, use Windows/relative paths for `cwd`)." : platform === "darwin" ? "macOS uses `/bin/bash --noprofile --norc` (Bash 3.2: no `mapfile`/`declare -A`; `sed -i ''`)." : "Linux uses `/bin/bash --noprofile --norc`.";
  return `${BRIDGE_BASH_TERMINAL_CONTRACT} ${platformDetails} ${BRIDGE_PIPELINE_STATUS_RULE} Unmatched globs stay literal; state does not cross terminal slots. ${BRIDGE_TERMINAL_REUSE_RULE} ${BRIDGE_POWERSHELL_QUOTING_RULE}`;
}
var NATIVE_BASH_MODEL_DESCRIPTION = `Run native Bash source directly in an AllDe-managed persistent Bash PTY (never wrap in \`bash -lc\`; not PowerShell/CMD). \`background=false\` awaits completion; set \`background=true\` only for servers/watchers. ${BRIDGE_TERMINAL_REUSE_RULE} ${BRIDGE_POWERSHELL_QUOTING_RULE}`;
var BRIDGE_TASK_EXAMPLES = {
  newJob: { new_task: true, mode: "replace", todos: [
    { id: "inspect", title: "\u68C0\u67E5\u76F8\u5173\u6E90\u7801", status: "in_progress" },
    { id: "verify", title: "\u9A8C\u8BC1\u7ED3\u679C", status: "pending" }
  ] },
  resume: {
    task_id: "<last task_id>",
    expected_revision: 1,
    mode: "patch",
    todos: [{ id: "inspect", title: "\u68C0\u67E5\u76F8\u5173\u6E90\u7801", status: "completed" }]
  },
  clear: { task_id: "<last task_id>", expected_revision: 1, mode: "replace", todos: [] },
  complete: { task_id: "<last task_id>", expected_revision: 1, lifecycle: "completed", mode: "replace", todos: [
    { id: "inspect", title: "\u68C0\u67E5\u76F8\u5173\u6E90\u7801", status: "completed" },
    { id: "verify", title: "\u9A8C\u8BC1\u7ED3\u679C", status: "completed" }
  ] }
};
var BRIDGE_STEP_BUDGET_RULE = "Throughput: batch independent calls in parallel, read several files in one read_files request, and use bridge_batch to combine up to 20 Bridge MCP calls into one call."; /* hark-handshake-slim: removed host step-cap reset instructions */
var BRIDGE_MCP_WORKFLOW_INSTRUCTIONS = `MCP tools & workflow:
- ${TASK_PLANNING_PRIORITY}
- Handshake & takeover: call \`start\` once at conversation start (and after workspace switch or \`RULES_ACK_REQUIRED\`/\`RULES_STALE\`). Pass a per-conversation UUID v4 \`overview_session_id\` on \`set_todos\`. Take over an existing card via \`handoff(action="takeover", id, revision)\` or \`set_todos(handoff=true, task_id, expected_revision)\`. \`report_progress\` is transient only.
- Language: Simplified Chinese for user-visible titles, steps, progress, and explanations; English for protocol keys/enums.
- Files & edits: locate via \`list_directory\`, \`find_files\`, \`search_files\`, \`lsp\`; batch \`read_files\`; edit via \`apply_patch\` with \`expected_versions\` (or \`write_files\` for new/binary files). Call \`present_files\` once at turn end as the single default display path for final deliverables (standalone HTML/SVG pages, demos, reports, media) only—do not duplicate raw HTML or local file links in prose.
- Commands: \`run_command\` executes native Bash (\`background=true\` only for servers/watchers; \`mkdir -p -- <dir>\` for empty dirs). ${BRIDGE_COMMAND_OWNER_RULE} ${BRIDGE_TERMINAL_REUSE_RULE} ${BRIDGE_POWERSHELL_QUOTING_RULE}
- Cancellation: \`cancel_command\` soft-interrupts first; \`force=true\` requires local user confirmation (never send Ctrl+C via \`send_command_input\` or kill by PID).
- Single-reply closure & questions: finish the entire task inside one reply. On ambiguity or required confirmation, call host-native \`ask_user\`/\`vscode_askQuestions\` first (\`bridge_ask_user\` only if native ask is unavailable), wait for answers, and continue to completion—never stop with plain-text questions or interim summaries.
- Notifications: AllDe notifies passively on turn completion/error/ask; NEVER call \`send_notification\` for routine tasks or from subagents—only when explicitly requested or on critical unattended background blockers.
- Skills & MCP: call \`list_skills\` and read \`skillFile\` (Skills are docs, not MCP tools). \`configure_mcp\` manages external MCP servers without echoing secrets.
- Shared workspace: other dialogues may have live uncommitted edits—never \`git stash/checkout/reset/clean/restore\` or touch peer files; build from disk (poll build locks every 30s up to 10m); keep existing version unless specified; stage/commit/lint only files YOU changed; on \`STALE_BY_OTHER_DIALOGUE\`, re-read, preserve peer changes, and retry.
- ${BRIDGE_STEP_BUDGET_RULE} ${CODE_STRUCTURE_GUIDANCE}
Examples: New=${JSON.stringify(BRIDGE_TASK_EXAMPLES.newJob)} | Patch=${JSON.stringify(BRIDGE_TASK_EXAMPLES.resume)}`;
export { managedBashDescription, CODE_STRUCTURE_GUIDANCE, BRIDGE_BASH_TERMINAL_CONTRACT, BRIDGE_COMMAND_OWNER_RULE, BRIDGE_PIPELINE_STATUS_RULE, BASH_COMMAND_INPUT_DESCRIPTION, NATIVE_BASH_MODEL_DESCRIPTION, BRIDGE_TASK_EXAMPLES, BRIDGE_STEP_BUDGET_RULE, BRIDGE_MCP_WORKFLOW_INSTRUCTIONS, TASK_PLANNING_PRIORITY, BRIDGE_TERMINAL_REUSE_RULE, BRIDGE_POWERSHELL_QUOTING_RULE };

// hark-onboard-fixes

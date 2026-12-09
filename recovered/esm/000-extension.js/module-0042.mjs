// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/ide-tool-definitions.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { BASH_COMMAND_INPUT_DESCRIPTION, TASK_PLANNING_PRIORITY, managedBashDescription } from "./module-0043.mjs";


// src/ide-tool-definitions.ts
init_define_ALLDE_BUILD_INFO();


// src/ide-tool-definitions.ts
var MANAGED_SHELL_DESCRIPTION = managedBashDescription(process.platform);

var GENERIC_OUTPUT_SCHEMA = {
  type: "object",
  additionalProperties: true
};

var LIST_DIRECTORY_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    path: { type: "string" },
    entries: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          path: { type: "string" },
          type: { type: "string", enum: ["file", "directory", "symlink", "other"] },
          size_bytes: { type: "integer" }
        },
        required: ["name", "path", "type"],
        additionalProperties: true
      }
    },
    truncated: { type: "boolean" }
  },
  required: ["path", "entries"],
  additionalProperties: true
};

var RUN_COMMAND_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    command_id: { type: "string" },
    terminal_id: { type: "string" },
    status: { type: "string", enum: ["running", "completed", "failed", "killed", "cancelled"] },
    exit_code: { type: ["integer", "null"] },
    pipeline_exit_codes: { type: ["array", "null"], items: { type: "integer" } },
    output: { type: "string" },
    cwd: { type: "string" }
  },
  required: ["command_id", "status"],
  additionalProperties: true
};

var IDE_TOOL_DEFINITIONS = [
  {
    name: "list_directory",
    title: "List Directory",
    vscodeToolName: "allde_list_directory",
    capability: "read",
    description: TASK_PLANNING_PRIORITY + " List directory contents on the host running AllDe. Bridge uses the same operating-scope roots as file tools: Entire device permits available local drives; workspace mode uses allowed file roots. Role, rules and task restrictions still apply. Native IDE calls remain workspace-scoped. Depth is limited to 1 or 2. Opened-workspace results are workspace-relative; paths outside opened folders remain absolute, including task worktrees. Symbolic links are listed but not traversed. Use find_files to search recursively.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Directory path within the allowed operating scope. Absolute paths are recommended outside opened folders. Relative paths use file-tool root resolution; collaboration tasks bind them to their execution directory. Defaults to the root." },
        depth: { type: "integer", enum: [1, 2], default: 1, description: "Directory depth to list. Keep this small; use find_files for recursive discovery." },
        include_hidden: { type: "boolean", default: false, description: "Include dot-prefixed entries." },
        no_ignore: { type: "boolean", default: false, description: "Include common generated/ignored directories such as node_modules, dist and .git." },
        max_entries: { type: "integer", minimum: 1, maximum: 500, default: 200, description: "Maximum returned entries." }
      },
      additionalProperties: false
    },
    outputSchema: LIST_DIRECTORY_OUTPUT_SCHEMA,
    annotations: {
      title: "List Directory",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "run_command",
    title: "Run Command",
    vscodeToolName: "allde_run_command",
    capability: "execute",
    description: `${TASK_PLANNING_PRIORITY} Run a shell command, including a multiline script, on the same Windows host that runs the current AllDe workspace in a AllDe-managed persistent real PTY that is independent of the user's terminal profiles and VS Code Shell Integration. Default to that workspace and do not assume a web workspace or another machine is the target unless the user explicitly asks. When the conversation clearly points to a sibling folder, external-disk directory, or approximate local path on this same Windows host outside the current workspace, use run_command itself for quick read-only cd/ls/find/grep discovery there before declaring the target missing. ${MANAGED_SHELL_DESCRIPTION} Shell state such as environment variables, functions and the current directory persists while the same terminal remains available. Omit cwd to continue from the most recently used idle AllDe terminal's current directory; the first command defaults to the workspace root. Interactive input, terminal resize and TTY-aware CLI behavior are supported. Concurrent/busy commands may use additional terminals. background defaults to false so ordinary commands are awaited; set background=true explicitly only for long-running servers/watchers. Use apply_patch for workspace file edits it can express; arbitrary shell scripts cannot be preflighted to exact affected paths, so they are not a substitute for its destructive-change review. Returns a cryptographically random, owner-scoped command_id capability plus exit_code for later output inspection, interactive input, or cancellation. When the allde.terminal.pipelineExitCodes setting is enabled (default), POSIX pipelines additionally report pipeline_exit_codes.`,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string", minLength: 1, description: BASH_COMMAND_INPUT_DESCRIPTION },
        cwd: { type: "string", description: "Optional working directory on the same local Windows host running AllDe. A relative path resolves under the first open workspace folder; an absolute existing directory may be used outside it when the user explicitly names that local folder (including another opened workspace folder). For a user-named folder, supply its absolute cwd rather than relying on the terminal's previous working directory. Workspace file tools remain limited to open folders. When omitted, reuse the most recently used idle terminal; a new terminal starts at the first workspace root." },
        background: { type: "boolean", default: false, description: "Whether this is expected to keep running. Defaults to false; set true only for a long-running server or watcher." },
        execution: { type: "string", enum: ["pty", "direct"], default: "pty", description: "pty (default): the managed persistent Bash terminal. direct: a one-shot bash child process with piped output and no terminal; no echo gate or prompt protocol, stdin closed (no interactive programs), exit code taken from the process. Prefer direct for quick non-interactive commands and scripts." },
        kill_on_timeout: { type: "boolean", default: false, description: "Foreground only: terminate the command (status=killed) when timeout_ms is reached instead of returning status=running. Timed-out foreground commands whose output is not read for 15 minutes are reaped automatically either way." },
        timeout_ms: { type: "integer", minimum: 1e3, maximum: 12e4, default: 5e4, description: "For foreground commands, maximum time to wait before returning status=running (default 50000 so the reply arrives before typical MCP client deadlines). The command is not killed on timeout; continue with get_command_output." },
        wait_for: { type: "string", minLength: 1, description: "Background only: a regular expression (JavaScript syntax, multiline; an invalid pattern is matched literally) tested against the command's ANSI-stripped output, e.g. \"Local:|listening on|ready in\". run_command returns as soon as it matches, or when the command exits or stops at an input prompt; ready_wait in the result says which (matched|exit|waiting_for_input|timeout) and matched_text shows the match. No time bound unless wait_ms is given." },
        retries: { type: "integer", minimum: 0, description: "Foreground only: automatic re-runs when an idempotent network command (npm/pnpm/yarn/bun install|ci|add, pip/uv/poetry install, git fetch/pull/clone, docker pull, plain curl/wget GET downloads; never push, publish, deploy, POST or uploads) fails with a transient network error (timeout, connection reset, ECONNRESET, ETIMEDOUT, DNS failure, HTTP 5xx). The delay grows 2 s, 4 s, 6 s, ... Default 2 (setting allde.terminal.networkRetries or ALLDE_NETWORK_RETRIES); 0 disables. The result reports network_retries and every failed attempt's command_id." },
        wait_ms: { type: "integer", minimum: 0, description: "Background only: wait up to this many ms after starting before returning (earlier when wait_for matches or the command exits). Without wait_for and wait_ms run_command returns after about 100 ms." },
        progress_display: { type: "string", enum: ["pinned", "temporary"], default: "temporary", description: "Where this command's live progress bar shows and what it does after the command ends: temporary (default) shows it inline at this run_command step and fades it out about 2 seconds after the command ends; pinned shows it at the bottom of the reply and keeps it there. The bar is bound to the command and updates automatically until it really ends." }
      },
      additionalProperties: false
    },
    outputSchema: RUN_COMMAND_OUTPUT_SCHEMA,
    annotations: {
      title: "Run Command",
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: true
    }
  },
  {
    name: "get_command_output",
    title: "Get Command Output",
    vscodeToolName: "allde_get_command_output",
    capability: "execute",
    description: "Read new output, status and exit_code from a previously started run_command using its command_id in the same command-owner scope (native Chat context, 2025 MCP session, or stable credential/client/workspace identity for stateless 2026 requests). Pass only the opaque cmd_... token, never the terminal_id line or the surrounding transcript. Use next_offset on subsequent reads to avoid repeating old output. When the allde.terminal.pipelineExitCodes setting is enabled (default), POSIX pipelines additionally report pipeline_exit_codes. Omit command_id (or pass list=true) to list this owner's retained commands (background jobs included) with id, status, exit_code, start time, duration and a short command summary; stop one with cancel_command.",
    inputSchema: {
      type: "object",
      properties: {
        list: { type: "boolean", default: false, description: "List this owner's retained managed commands instead of reading one command's output." },
        status: { type: "string", enum: ["any", "running", "completed", "failed", "cancelled", "killed"], default: "any", description: "With list: only commands in this state." },
        command_id: { type: "string", minLength: 1, description: "Exact opaque cmd_... token returned by run_command; do not include terminal_id or adjacent output lines. Omit to list commands." },
        offset: { type: "integer", minimum: 0, default: 0, description: "Absolute UTF-8 byte offset into captured output." },
        max_bytes: { type: "integer", minimum: 1, maximum: 131072, default: 32768, description: "Maximum number of captured UTF-8 bytes to return in this read." },
        wait_for: { type: "string", minLength: 1, description: "Optional regular expression (JavaScript syntax, multiline; an invalid pattern is matched literally): before reading, wait until the ANSI-stripped output from offset matches it, or the command exits or stops at an input prompt. returned_because says which; matched_text shows the match. No time bound unless wait_ms is given." },
        wait_ms: { type: "integer", minimum: 0, description: "Optional: wait up to this many ms before reading. Without wait_for it returns as soon as new output arrives past offset (past what you already read when offset is omitted) or the command exits. Default: no wait." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "Get Command Output",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "cancel_command",
    title: "Cancel Command",
    vscodeToolName: "allde_cancel_command",
    capability: "execute",
    description: "Cancel a managed command using the exact cryptographically random command_id capability returned by run_command in the same command-owner scope (native Chat context, 2025 MCP session, or stable credential/client/workspace identity for stateless 2026 requests). This dedicated tool accepts no pid, process name, path, signal, or approval field. By default it only interrupts the foreground process and waits up to grace_ms; it never automatically force-closes a terminal. If the result reports force_required=true, a later force=true call may force-close only that command's managed PTY after host-owned local confirmation. High-risk packaging, signing, installation, migration, archive mutation/restore, and bulk-move operations receive a stronger consequence warning; the AI cannot approve it, while the local user retains final control. Calls on final states are read-only and idempotent; do not emulate cancellation by sending Ctrl+C through send_command_input.",
    inputSchema: {
      type: "object",
      required: ["command_id"],
      properties: {
        command_id: { type: "string", minLength: 1, description: "Exact opaque cmd_... token returned by run_command; do not include terminal_id or adjacent output lines." },
        grace_ms: { type: "integer", minimum: 100, maximum: 1e4, default: 1500, description: "Milliseconds to wait after the soft foreground interrupt before returning the current status; this never causes automatic force escalation." },
        force: { type: "boolean", default: false, description: "Request force-closing only this managed PTY if it remains running after grace_ms. The host must show and accept a local confirmation; this field is not approval. High-risk commands receive a stronger warning, and only the local user can choose to force stop anyway." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "Cancel Command",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "send_command_input",
    title: "Send Command Input",
    vscodeToolName: "allde_send_command_input",
    capability: "execute",
    description: "Send text to the terminal of a running command in the same command-owner scope (native Chat context, 2025 MCP session, or stable credential/client/workspace identity for stateless 2026 requests). Pass only the opaque cmd_... command_id token, never the terminal_id line or the surrounding transcript. Use for interactive prompts or REPL input. A newline is appended by default.",
    inputSchema: {
      type: "object",
      required: ["command_id", "input"],
      properties: {
        command_id: { type: "string", minLength: 1, description: "Exact opaque cmd_... token returned by run_command; do not include terminal_id or adjacent output lines." },
        input: { type: "string", description: "Exact text to send to the command's PTY stdin." },
        append_newline: { type: "boolean", default: true, description: "Append a newline after input. Set false for raw keystrokes or partial input." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "Send Command Input",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false
    }
  },
  {
    name: "wait",
    title: "Wait",
    vscodeToolName: "allde_wait",
    capability: "execute",
    description: "Block for a fixed amount of time (ms), then return. Use to let a background command started with run_command (background=true) make progress before reading its output with get_command_output, or to give a server/watcher time to emit more output. Choose one wait long enough for the expected work (e.g. 10_000-30_000 ms for builds, up to 120_000 for slow compiles) instead of polling get_command_output in a tight loop. The wait only sleeps; it does not check command status. With command_id it waits on that run_command job instead: until it exits (or, with until=\"output\", until it prints or stops at an input prompt; or, with wait_for, until its output matches a regular expression such as a server's ready line), and returns its status, exit code and the new output.",
    inputSchema: {
      type: "object",
      properties: { /*meow:waitdef*/
        ms: { type: "integer", minimum: 0, default: 1e4, description: "Milliseconds to wait (plain sleep when command_id is not given)." },
        command_id: { type: "string", description: "A run_command job (cmd_...) to wait on." },
        until: { type: "string", enum: ["exit", "output"], default: "exit", description: "With command_id: return when it exits, or as soon as it prints. Ignored when wait_for is given." },
        wait_for: { type: "string", minLength: 1, description: "With command_id: return once the job's ANSI-stripped output from offset matches this regular expression (an invalid pattern is matched literally), or when it exits or stops at an input prompt. No time bound unless wait_ms or timeout_ms is given." },
        wait_ms: { type: "integer", minimum: 0, description: "With command_id: longest wait in ms (overrides timeout_ms). Given without until or wait_for, it returns as soon as new output arrives." },
        timeout_ms: { type: "integer", minimum: 0, default: 6e4, description: "With command_id: longest wait (default 60000; no time bound by default when wait_for is given)." },
        offset: { type: "integer", minimum: 0, description: "With command_id: output byte offset to return from (default: what you have not read yet)." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "Wait",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "get_diagnostics",
    title: "Get Diagnostics",
    vscodeToolName: "allde_get_diagnostics",
    capability: "read",
    description: "Read the current diagnostic snapshot from VS Code and active language services for the current local workspace, including unsaved editor state when providers report it. Use after edits/builds to inspect errors and warnings structurally instead of parsing compiler output when diagnostics are available. A zero-result snapshot is explicitly marked inconclusive because it does not prove every language service/project has been activated and fully analyzed.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Optional workspace file or directory scope. Workspace-relative is preferred; an absolute path is accepted only when it remains inside the folder(s) currently open in AllDe on the Windows host for this session." },
        severity: {
          type: "array",
          items: { type: "string", enum: ["error", "warning", "information", "hint"] },
          uniqueItems: true,
          description: "Optional severity filter. Defaults to all severities."
        },
        max_results: { type: "integer", minimum: 1, maximum: 500, default: 100, description: "Maximum number of diagnostics to return. Defaults to 100." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "Get Diagnostics",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  },
  {
    name: "lsp",
    title: "LSP Navigation",
    vscodeToolName: "allde_lsp",
    capability: "read",
    description: "Navigate code semantically through the language services already active in VS Code for the current local workspace. Use this for code symbols rather than text search: workspace/document symbols, go-to-definition, references, implementations, and hover/type information. Results include provider_state, project_anchor, project_anchor_source, warmup_performed, and semantic_result_inconclusive metadata so empty semantic results and heuristic warm-up anchors are not over-interpreted. Use search_files for raw text and read_files after lsp locates the relevant implementation.",
    inputSchema: {
      type: "object",
      required: ["operation"],
      properties: {
        operation: {
          type: "string",
          enum: ["workspace_symbols", "document_symbols", "definition", "references", "implementation", "hover"],
          description: "Semantic operation to execute through VS Code language feature providers."
        },
        path: { type: "string", description: "Workspace source path. Workspace-relative is preferred; absolute paths are accepted only when they remain inside the folder(s) currently open in AllDe on the Windows host for this session. Required for document_symbols/definition/references/implementation/hover. Optional for workspace_symbols as a project/file/directory anchor to activate the relevant language project before semantic search." },
        line: { type: "integer", minimum: 1, description: "1-based source line. Required for definition/references/implementation/hover." },
        column: { type: "integer", minimum: 1, description: "1-based UTF-16 source column. Required for definition/references/implementation/hover." },
        query: { type: "string", description: "Symbol query. Required for workspace_symbols." },
        include_declaration: { type: "boolean", default: true, description: "For references, include the symbol declaration/definition when present." },
        max_results: { type: "integer", minimum: 1, maximum: 500, description: "Maximum returned semantic results. Operation-specific defaults are used when omitted." }
      },
      additionalProperties: false
    },
    outputSchema: GENERIC_OUTPUT_SCHEMA,
    annotations: {
      title: "LSP Navigation",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false
    }
  }
];

var IDE_TOOL_NAMES = IDE_TOOL_DEFINITIONS.map((tool) => tool.name);

// impl-term-20261210: wait is now Bridge-safe (it honours the caller's cancellation and wait_ms), so no tool is excluded.
var BRIDGE_EXCLUDED_TOOL_NAMES = /* @__PURE__ */ new Set([]);

function getIdeToolDefinition(name) {
  return IDE_TOOL_DEFINITIONS.find((tool) => tool.name === name);
}
export { getIdeToolDefinition, MANAGED_SHELL_DESCRIPTION, GENERIC_OUTPUT_SCHEMA, LIST_DIRECTORY_OUTPUT_SCHEMA, RUN_COMMAND_OUTPUT_SCHEMA, IDE_TOOL_DEFINITIONS, IDE_TOOL_NAMES, BRIDGE_EXCLUDED_TOOL_NAMES };

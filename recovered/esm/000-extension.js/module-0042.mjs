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
    description: "List directory entries (depth 1 or 2; symlinks not traversed) inside allowed roots on this AllDe host. Returns workspace-relative paths inside opened folders and absolute paths outside. Use `find_files` for recursive discovery.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Directory path (default workspace/task root; use absolute path outside open folders)." },
        depth: { type: "integer", enum: [1, 2], default: 1, description: "Listing depth (1 or 2)." },
        include_hidden: { type: "boolean", default: false, description: "Include dot-prefixed entries." },
        no_ignore: { type: "boolean", default: false, description: "Include generated/ignored dirs (`node_modules`, `dist`, `.git`)." },
        max_entries: { type: "integer", minimum: 1, maximum: 500, default: 200, description: "Max returned entries." }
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
    description: `Execute native Bash source on this local AllDe host in a persistent managed Bash PTY (or \`execution="direct"\` for fast non-interactive runs). Never wrap commands in \`bash -lc\` / \`/bin/bash -c\`; invoke \`powershell.exe -Command '...'\` only for Windows-specific APIs. \`background=false\` (default) awaits completion up to \`timeout_ms\`; set \`background=true\` only for long-running servers/watchers. Prefer \`apply_patch\`/\`write_files\` for file edits. Returns owner-scoped \`command_id\` (\`cmd_...\`) and \`exit_code\`.`,
    inputSchema: {
      type: "object",
      required: ["command"],
      properties: {
        command: { type: "string", minLength: 1, description: BASH_COMMAND_INPUT_DESCRIPTION },
        cwd: { type: "string", description: "Working directory (workspace-relative or explicit absolute Windows path; omit to reuse last idle shell's cwd)." },
        background: { type: "boolean", default: false, description: "Set true ONLY for long-running servers or watchers (default false)." },
        execution: { type: "string", enum: ["pty", "direct"], default: "pty", description: "`pty` (persistent Bash PTY) or `direct` (fast one-shot non-interactive Bash process)." },
        kill_on_timeout: { type: "boolean", default: false, description: "Foreground only: kill process (`status=killed`) on `timeout_ms` instead of returning `status=running`." },
        timeout_ms: { type: "integer", minimum: 1e3, maximum: 12e4, default: 5e4, description: "Foreground wait cap in ms before returning `status=running` (default 50000; continue via `get_command_output`)." },
        wait_for: { type: "string", minLength: 1, description: "Background only: JS regex matched against ANSI-stripped output (e.g. `'listening on|ready in'`) to return early." },
        retries: { type: "integer", minimum: 0, description: "Foreground auto-retries for idempotent network fetches/installs on transient errors (default 2, 0 disables)." },
        wait_ms: { type: "integer", minimum: 0, description: "Background only: max ms to wait before returning (~100ms when omitted without `wait_for`)." },
        progress_display: { type: "string", enum: ["pinned", "temporary"], default: "temporary", description: "Live progress bar placement: `temporary` (inline, fades after exit) or `pinned` (bottom of reply)." }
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
    description: "Read incremental output, `status`, and `exit_code` of a `run_command` job using its exact `cmd_...` `command_id` (pass `next_offset` to avoid rereading), or omit `command_id` / set `list=true` to list retained commands.",
    inputSchema: {
      type: "object",
      properties: {
        list: { type: "boolean", default: false, description: "List this owner's retained commands." },
        status: { type: "string", enum: ["any", "running", "completed", "failed", "cancelled", "killed"], default: "any", description: "Status filter when listing." },
        command_id: { type: "string", minLength: 1, description: "Exact `cmd_...` token from `run_command` (omit to list)." },
        offset: { type: "integer", minimum: 0, default: 0, description: "UTF-8 byte offset (`next_offset` from prior read)." },
        max_bytes: { type: "integer", minimum: 1, maximum: 131072, default: 32768, description: "Max UTF-8 bytes to return (default 32768)." },
        wait_for: { type: "string", minLength: 1, description: "JS regex to wait for in output before returning (or until exit/prompt)." },
        wait_ms: { type: "integer", minimum: 0, description: "Max ms to wait for new output/regex/exit before reading." }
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
    description: "Cancel a managed command by its exact `cmd_...` `command_id`. Sends a soft interrupt first and waits `grace_ms`; if `force_required=true` is returned, `force=true` requests PTY termination gated on local user confirmation. Never send Ctrl+C via `send_command_input`.",
    inputSchema: {
      type: "object",
      required: ["command_id"],
      properties: {
        command_id: { type: "string", minLength: 1, description: "Exact `cmd_...` token from `run_command`." },
        grace_ms: { type: "integer", minimum: 100, maximum: 1e4, default: 1500, description: "Soft-interrupt wait in ms (default 1500)." },
        force: { type: "boolean", default: false, description: "Request force-closing this PTY after local user confirmation if soft interrupt did not stop it." }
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
    description: "Write interactive stdin text to a running `run_command` job using its exact `cmd_...` `command_id` (appends newline by default).",
    inputSchema: {
      type: "object",
      required: ["command_id", "input"],
      properties: {
        command_id: { type: "string", minLength: 1, description: "Exact `cmd_...` token from `run_command`." },
        input: { type: "string", description: "Text to send to PTY stdin." },
        append_newline: { type: "boolean", default: true, description: "Append newline (default true; false for raw keys)." }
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
    description: "Wait on a `command_id` (`cmd_...`) until `until='exit'` (default), `until='output'`, or `wait_for` regex matches—returning status, exit_code, and new output without busy-polling—or sleep `ms` milliseconds when `command_id` is omitted.",
    inputSchema: {
      type: "object",
      properties: { /*meow:waitdef*/
        ms: { type: "integer", minimum: 0, default: 1e4, description: "Sleep duration in ms when `command_id` is omitted (default 10000)." },
        command_id: { type: "string", description: "`cmd_...` job from `run_command` to await." },
        until: { type: "string", enum: ["exit", "output"], default: "exit", description: "With `command_id`: wait for `exit` (default) or next `output`." },
        wait_for: { type: "string", minLength: 1, description: "With `command_id`: JS regex to match in ANSI-stripped output." },
        wait_ms: { type: "integer", minimum: 0, description: "With `command_id`: max wait in ms (overrides `timeout_ms`)." },
        timeout_ms: { type: "integer", minimum: 0, default: 6e4, description: "With `command_id`: max wait in ms (default 60000)." },
        offset: { type: "integer", minimum: 0, description: "With `command_id`: byte offset to read from (defaults to unread tail)." }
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
    description: "Read active VS Code language-service diagnostics (errors/warnings) for the open workspace. Use after edits to verify syntax/types; zero diagnostics is inconclusive if the language server has not analyzed the project.",
    inputSchema: {
      type: "object",
      properties: {
        path: { type: "string", description: "Optional workspace-relative file or directory filter." },
        severity: {
          type: "array",
          items: { type: "string", enum: ["error", "warning", "information", "hint"] },
          uniqueItems: true,
          description: "Severity filter (default all)."
        },
        max_results: { type: "integer", minimum: 1, maximum: 500, default: 100, description: "Max diagnostics returned (default 100)." }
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
    description: "Semantic code navigation via active VS Code language services (`workspace_symbols`, `document_symbols`, `definition`, `references`, `implementation`, `hover`). Follow up with `read_files` on located ranges; fall back to `search_files` if `semantic_result_inconclusive` is true.",
    inputSchema: {
      type: "object",
      required: ["operation"],
      properties: {
        operation: {
          type: "string",
          enum: ["workspace_symbols", "document_symbols", "definition", "references", "implementation", "hover"],
          description: "LSP operation."
        },
        path: { type: "string", description: "Workspace-relative file path (required except `workspace_symbols`, where it warms up the language project)." },
        line: { type: "integer", minimum: 1, description: "1-based line (for `definition`/`references`/`implementation`/`hover`)." },
        column: { type: "integer", minimum: 1, description: "1-based UTF-16 column." },
        query: { type: "string", description: "Symbol query for `workspace_symbols`." },
        include_declaration: { type: "boolean", default: true, description: "Include declaration in `references` (default true)." },
        max_results: { type: "integer", minimum: 1, maximum: 500, description: "Max semantic results." }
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

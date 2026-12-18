// split-0029-step05: 从 runOpenAICompatibleAgent 拆出的单个工具调用执行。每轮对话创建一个执行器（不可用工具计数跨步骤累计，
// 与拆分前同一变量的语义一致）；子 agent 与项目 hooks 仍由 module-0029 的 ocToolHookWrap 包在外面。
import { agentToolResultContent } from "./module-0065.mjs";
import path from "node:path";

var MAX_UNAVAILABLE_TOOL_ATTEMPTS = 5;

// loop-hardening-20261204:dangerfn 识别高危命令，返回原因（空字符串表示不是）
var OC_DANGEROUS_COMMANDS = [
  [/\brm\s+(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|-r\s+-f|-f\s+-r|--recursive\s+--force|--force\s+--recursive)\b/i, "rm -rf"],
  [/\bRemove-Item\b(?=[^\n|;]*-Recurse)(?=[^\n|;]*-Force)/i, "Remove-Item -Recurse -Force"],
  [/\b(?:rd|rmdir)\s+(?:\/s\s+\/q|\/q\s+\/s)\b/i, "rd /s /q"],
  [/\bdel\s+(?:\/[a-z]\s+)*\/s\b/i, "del /s"],
  [/\bgit\s+reset\s+(?:[^\n;&|]*\s)?--hard\b/i, "git reset --hard"],
  [/\bgit\s+clean\s+(?:[^\n;&|]*\s)?-[a-z]*f/i, "git clean -f"],
  [/\bgit\s+push\b[^\n;&|]*(?:--force(?!-with-lease)\b|\s-f\b|\s\+\S)/i, "git push --force"],
  [/\bgit\s+(?:checkout|restore)\s+(?:--\s+)?\.(?:\s|$)/i, "discard all working-tree changes"],
  [/\bgit\s+branch\s+(?:[^\n;&|]*\s)?-D\b/, "git branch -D"],
  [/\bgit\s+stash\s+(?:drop|clear)\b/i, "git stash drop/clear"],
  [/\bgit\s+filter-(?:branch|repo)\b/i, "git history rewrite"],
  [/\bformat(?:\.com)?\s+[a-z]:/i, "format drive"],
  [/\b(?:diskpart|mkfs(?:\.\w+)?|Format-Volume|Clear-Disk|Initialize-Disk)\b/i, "disk formatting"],
  [/\bdd\s+[^\n]*\bof=\/dev\//i, "dd to a device"],
  [/\b(?:shutdown(?:\.exe)?\s+[\/-][srp]|Stop-Computer|Restart-Computer)\b/i, "shutdown / restart"],
  [/\breg(?:\.exe)?\s+delete\b/i, "reg delete"],
  [/\b(?:DROP\s+(?:DATABASE|TABLE|SCHEMA)|TRUNCATE\s+TABLE)\b/i, "drop / truncate data"]
];
function ocDangerousCommand(command) {
  const text = String(command ?? "");
  if (!text.trim()) return "";
  for (const [pattern, label] of OC_DANGEROUS_COMMANDS) if (pattern.test(text)) return label;
  return "";
}

// checkpoint-step01: 从 Codex 风格补丁里取出要改动的文件路径（Add / Update / Delete / Move to）
function patchTargetPaths(patch) {
  if (typeof patch !== "string") return [];
  const paths = [];
  for (const match of patch.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) {
    const value = match[1].trim();
    if (value && !paths.includes(value)) paths.push(value);
  }
  return paths.slice(0, 50);
}

// One externalEdit per invocation, including a mixed/partially successful batch.
// Only explicit targets: never attribute the rest of a shared Git tree to this turn.
function editTargets(name, args, root) {
  const targets = new Map();
  const add = (file, cwd = root) => {
    if (typeof file !== "string" || !file.trim() || file.includes("\0") || targets.size >= 50) return;
    if (!root) {
      if (name === "apply_patch") targets.set(file, file);
      return;
    }
    const absolute = path.resolve(root, cwd || ".", file);
    const rel = path.relative(root, absolute);
    if (!rel || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel) || /(?:^|[\\/])\.git(?:[\\/]|$)/i.test(rel)) return;
    targets.set(process.platform === "win32" ? absolute.toLowerCase() : absolute, absolute);
  };
  const collect = (tool, input) => {
    if (tool === "apply_patch") {
      for (const file of patchTargetPaths(input?.patch)) add(file);
    } else if (tool === "write_files" && Array.isArray(input?.files)) {
      for (const file of input.files) if (file?.encoding !== "base64") add(file?.path);
    } else if (["write_file", "edit_file", "create_file"].includes(tool)) {
      add(input?.path);
    } else if (tool === "run_command" && !input?.background && typeof input?.command === "string") {
      // Restrict shell tracking to simple foreground writes with literal destinations.
      // Never interpret substitutions, globs, pipelines, here-docs or changes of cwd.
      const cmd = input.command.trim();
      if (/[\r\n;&|`$*?<>()[\]{}]/.test(cmd.replace(/>>?[^>]*$/, "")) || /[\r\n]/.test(cmd)) return;
      const match = /^(?:(?:echo|printf|cat)\s+[^>]*?\s*>>?\s*|sed\s+-i\s+\S+\s+|tee\s+(?:-a\s+)?)(?:"([^"$`\\]+)"|'([^']+)'|([^\s'"$`\\*?<>;&|(){}\[\]]+))$/.exec(cmd);
      const target = match && (match[1] || match[2] || match[3]);
      if (target && !target.startsWith("-") && !target.startsWith("~") && !/^(?:nul|con|aux|prn)$/i.test(target)) add(target, input.cwd);
    }
  };
  if (name === "bridge_batch" && Array.isArray(args?.calls)) {
    for (const step of args.calls.slice(0, 20)) collect(step?.tool, step?.arguments);
  } else collect(name, args);
  return [...targets.values()];
}

async function withEditTracking(input, name, args, invoke) {
  let ticket;
  if (typeof input.beginEdit === "function" && typeof input.endEdit === "function") {
    try {
      const files = editTargets(name, args, input.workspaceRoot);
      if (files.length) ticket = await input.beginEdit(files);
    } catch { /* A tracking failure must not retry or block a tool. */ }
  }
  try {
    input.signal?.throwIfAborted();
    return await invoke();
  } finally {
    if (ticket) {
      try { await input.endEdit(ticket); } catch { /* Keep the actual tool result. */ }
    }
  }
}

function toolFailureText(toolName, error2) {
  const detail = error2 instanceof Error ? error2.message : String(error2);
  return ocScopeHint(`${toolName} failed: ${detail || "Unknown tool error"}`);
}
// chat-file-scope: 越界报错补一句“是哪个设置在限制、去哪里改”，避免误以为是 MCP 的整机设置没生效。
function ocScopeHint(text) {
  if (typeof text !== "string" || !text.includes("PATH_OUTSIDE_WORKSPACE")) return text;
  return `${text}\nAllDe hint: in native Chat the file roots come from this conversation's folder (the folder chip under the input box) plus folders the user names, and from 「权限」›「文件访问范围」 (对话目录 / 整机). The MCP Bridge 整机/工作区 setting does not apply to native Chat. Do not bypass the scope; ask the user to switch the conversation folder or set 文件访问范围 to 整机.`;
}

// tool-awareness-20261206: run_command 用脚本做了已有专用工具能做的事（截屏、模拟键鼠、读窗口、剪贴板、shell 改文件、抓网页）时，
// 在结果后提示一次改用哪个工具（每类每轮一次，只提示、不拦截；只提本轮确实可用的工具）。
var OC_TOOL_SUGGESTIONS = [
  { id: "screen", what: "captures or reads the screen with a script", tools: ["see_now", "desktop_inspect", "desktop_windows"], test: (c) => /CopyFromScreen|System\.Drawing\.Bitmap|ImageGrab|pyautogui\.screenshot|\bmss\(|\bscreencapture\b|savescreenshot|gdigrab|PrintWindow/i.test(c) },
  { id: "input", what: "simulates mouse or keyboard input with a script", tools: ["desktop_click", "desktop_click_text", "desktop_type", "desktop_send_text", "desktop_shortcut", "desktop_scroll", "desktop_move"], test: (c) => /SendKeys|SendInput|keybd_event|mouse_event|SetCursorPos|\bpyautogui\b|\bpynput\b|AutoHotkey|\bxdotool\b/i.test(c) },
  { id: "windows", what: "lists or inspects windows / UI controls with a script", tools: ["desktop_windows", "desktop_inspect", "desktop_uia", "desktop_app"], test: (c) => /MainWindowTitle|MainWindowHandle|EnumWindows|FindWindow|GetWindowText|System\.Windows\.Automation|UIAutomationClient/i.test(c) },
  { id: "clipboard", what: "reads or writes the clipboard with a script", tools: ["desktop_clipboard"], test: (c) => /Get-Clipboard|Set-Clipboard|\|\s*clip(?:\.exe)?\b|\bpbcopy\b|\bpbpaste\b|\bxclip\b|\bpyperclip\b/i.test(c) },
  { id: "edit", what: "edits files with a shell command", tools: ["apply_patch"], test: (c) => /\bsed\s+(?:-[a-zA-Z]+\s+)*-i\b|\bperl\s+-p?i\b|\bSet-Content\b|\bAdd-Content\b/.test(c) },
  { id: "web", what: "fetches a web page with curl / wget", tools: ["web_fetch", "web_search"], test: (c) => /\b(?:curl|wget|Invoke-WebRequest|iwr|Invoke-RestMethod|irm)\b[^\n]*https?:\/\//i.test(c) && !/(?:\s-o\s|\s-O\b|--output\b|--remote-name|-OutFile\b|>\s*\S|--limit-rate|-X\s*(?:POST|PUT|DELETE|PATCH)|--data\b|\s-d\s)/i.test(c) }
];
function ocToolSuggestion(command, availableToolNames, hinted) {
  const c = typeof command === "string" ? command : "";
  if (!c.trim()) return "";
  const lines = [];
  for (const item of OC_TOOL_SUGGESTIONS) {
    if (hinted.has(item.id) || !item.test(c)) continue;
    const names = item.tools.filter((name) => availableToolNames.has(name));
    if (!names.length) continue;
    hinted.add(item.id);
    lines.push(`AllDe tool hint: this command ${item.what}. Dedicated tools do this directly: ${names.join(", ")}. If they are marked * in the <tool_map>, load them with tool_search names=[${names.map((name) => JSON.stringify(name)).join(", ")}]; prefer them over scripts from now on.`);
  }
  return lines.join("\n");
}

import { HISTORY_TOOL, canReadHistory, readConversationHistory } from './agent-history-read.mjs';

function createToolCallExecutor({ input2, client, availableToolNames, externalToolNames, fileToolRequestOptions }) {
  let unavailableToolAttempts = 0;
  const ocHinted = /* @__PURE__ */ new Set();
  const ocToolHint = (toolName, args, text) => {
    if (toolName !== "run_command" || typeof text !== "string") return text;
    try {
      const hint = ocToolSuggestion(args?.command, availableToolNames, ocHinted);
      return hint ? `${text}\n\n${hint}` : text;
    } catch {
      return text;
    }
  };
  return async ({ call, toolName, args, unavailableReason }) => {
    const startedAt = Date.now();
    if (unavailableReason) {
      unavailableToolAttempts += 1;
      if (unavailableToolAttempts >= MAX_UNAVAILABLE_TOOL_ATTEMPTS) {
        const mcpHint = toolName.startsWith("mcp__") ? " This looks like an MCP tool whose server may be disconnected; restart the server from the MCP servers view and send a new message." : "";
        throw new Error(
          `${unavailableReason} (repeated ${unavailableToolAttempts} times; aborting to avoid an infinite tool loop).${mcpHint}`
        );
      }
      return {
        call,
        toolName,
        toolResult: { isError: true },
        toolText: `${toolName || "(unnamed)"} unavailable: ${unavailableReason}. Only the tools listed in this conversation may be called. Currently available tools: ${(input2.subagentToolPolicy ? [...availableToolNames].filter((name) => name !== "spawn_subagent" && (input2.subagentToolPolicy.full || name === "tool_search" || input2.subagentToolPolicy.executable?.includes(name))) : [...availableToolNames]).join(", ") || "(none)"}.`,
        toolImages: [],
        durationMs: Date.now() - startedAt
      };
    }
    try {
      if (toolName === HISTORY_TOOL && availableToolNames.has(HISTORY_TOOL) && canReadHistory(input2)) {
        const { isError, text } = readConversationHistory(input2, args);
        return { call, toolName, toolResult: { isError }, toolText: text, toolImages: [], durationMs: Date.now() - startedAt };
      }
      if (externalToolNames.has(toolName)) {
        if (!input2.executeExternalTool) {
          throw new Error(`External tool executor is unavailable for ${toolName}.`);
        }
        // native-subagent: a spawn_subagent run tells the extension which session (and parent session) made the call.
        const extMeta = {
          ...call?.id ? { callId: call.id } : {},
          ...input2.subagentSession?.id ? { session: input2.subagentSession } : {}
        };
        const toolResult2 = await withEditTracking(input2, toolName, args, () =>
          input2.executeExternalTool(toolName, args, Object.keys(extMeta).length ? extMeta : void 0));
        return {
          call,
          toolName,
          toolResult: { isError: toolResult2.isError ?? false, ...toolResult2.taskCard ? { taskCard: toolResult2.taskCard } : {} },
          toolText: ocToolHint(toolName, args, toolResult2.text),
          toolImages: [],
          durationMs: Date.now() - startedAt
        };
      }
      if (!client) throw new Error(`Workspace tool client is unavailable for ${toolName}.`);
      // loop-hardening-20261204:danger 高危命令（删目录、强推、硬重置、格式化、关机等）：带 _danger 标注交给扩展按「危险操作」设置决定
      // allde-highrisk-autoallow-20261215: 扩展在自动允许 / 全自动（危险操作跟随模式 = 允许）下直接回允许，不弹确认

      const ocDanger = toolName === "run_command" ? ocDangerousCommand(args?.command) : "";

      if (ocDanger && typeof input2.approveTool === "function" && !(Array.isArray(input2.approveTools) && input2.approveTools.includes(toolName))) {

        const ocVerdict = await input2.approveTool(toolName, { ...args, _danger: ocDanger });

        if (ocVerdict?.allowed !== true) {

          return { call, toolName, toolResult: { isError: true }, toolText: `PERMISSION_DENIED: this command looks destructive (${ocDanger}) and the user did not approve it (${String(ocVerdict?.reason || "denied")}). Nothing was run. Do not retry it as-is; explain what you wanted to do and ask the user.`, toolImages: [], durationMs: Date.now() - startedAt };

        }

      }
      // AllDe: 对话面板「权限」为每次询问时，先请求用户确认；未允许则不执行
      if (typeof input2.approveTool === "function" && Array.isArray(input2.approveTools) && input2.approveTools.includes(toolName)) {
        const verdict = await input2.approveTool(toolName, args);
        if (verdict?.allowed !== true) {
          return {
            call,
            toolName,
            toolResult: { isError: true },
            toolText: `PERMISSION_DENIED: the user did not approve this ${toolName} call (${String(verdict?.reason || "denied")}). Nothing was changed. Do not retry the same call as-is; explain what you intended to change or ask the user how to proceed.`,
            toolImages: [],
            durationMs: Date.now() - startedAt
          };
        }
      }
      const toolResult = await withEditTracking(input2, toolName, args, () =>
        client.callTool({ name: toolName, arguments: args }, fileToolRequestOptions));
      const toolContent = agentToolResultContent(toolResult);
      return {
        call,
        toolName,
        toolResult,
        toolText: toolResult?.isError ? ocScopeHint(toolContent.text) : ocToolHint(toolName, args, toolContent.text),
        toolImages: toolContent.images,
        durationMs: Date.now() - startedAt
      };
    } catch (error2) {
      input2.signal?.throwIfAborted();
      return {
        call,
        toolName,
        toolResult: { isError: true },
        toolText: toolFailureText(toolName, error2),
        toolImages: [],
        durationMs: Date.now() - startedAt
      };
    }
  };
}

export { MAX_UNAVAILABLE_TOOL_ATTEMPTS, patchTargetPaths, toolFailureText, createToolCallExecutor, ocDangerousCommand /* loop-hardening-20261204:dangerexport */ };

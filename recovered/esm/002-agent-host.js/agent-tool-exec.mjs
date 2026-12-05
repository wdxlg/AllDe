// split-0029-step05: 从 runOpenAICompatibleAgent 拆出的单个工具调用执行。每轮对话创建一个执行器（不可用工具计数跨步骤累计，
// 与拆分前同一变量的语义一致）；子 agent 与项目 hooks 仍由 module-0029 的 ocToolHookWrap 包在外面。
import { agentToolResultContent } from "./module-0065.mjs";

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

function toolFailureText(toolName, error2) {
  const detail = error2 instanceof Error ? error2.message : String(error2);
  return ocScopeHint(`${toolName} failed: ${detail || "Unknown tool error"}`);
}
// chat-file-scope: 越界报错补一句“是哪个设置在限制、去哪里改”，避免误以为是 MCP 的整机设置没生效。
function ocScopeHint(text) {
  if (typeof text !== "string" || !text.includes("PATH_OUTSIDE_WORKSPACE")) return text;
  return `${text}\nAllDe hint: in native Chat the file roots come from this conversation's folder (the folder chip under the input box) plus folders the user names, and from 「权限」›「文件访问范围」 (对话目录 / 整机). The MCP Bridge 整机/工作区 setting does not apply to native Chat. Do not bypass the scope; ask the user to switch the conversation folder or set 文件访问范围 to 整机.`;
}

function createToolCallExecutor({ input2, client, availableToolNames, externalToolNames, fileToolRequestOptions }) {
  let unavailableToolAttempts = 0;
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
      if (externalToolNames.has(toolName)) {
        if (!input2.executeExternalTool) {
          throw new Error(`External tool executor is unavailable for ${toolName}.`);
        }
        // native-subagent: a spawn_subagent run tells the extension which session (and parent session) made the call.
        const extMeta = {
          ...call?.id ? { callId: call.id } : {},
          ...input2.subagentSession?.id ? { session: input2.subagentSession } : {}
        };
        const toolResult2 = await input2.executeExternalTool(toolName, args, Object.keys(extMeta).length ? extMeta : void 0);
        return {
          call,
          toolName,
          toolResult: { isError: toolResult2.isError ?? false },
          toolText: toolResult2.text,
          toolImages: [],
          durationMs: Date.now() - startedAt
        };
      }
      if (!client) throw new Error(`Workspace tool client is unavailable for ${toolName}.`);
      // loop-hardening-20261204:danger 高危命令（删目录、强推、硬重置、格式化、关机等）：有确认通道时总是先问用户，即使 run_command 设为自动允许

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
      // checkpoint-step01: apply_patch 写文件前通知扩展用 externalEdit 包住这次修改，
      // 对话里就能看到改动、逐个保留 / 撤销，并可「恢复到检查点」
      const ocEditTicket = toolName === "apply_patch" && typeof input2.beginEdit === "function" ? await input2.beginEdit(patchTargetPaths(args?.patch)).catch(() => void 0) : void 0;
      let toolResult;
      try {
        toolResult = await client.callTool(
          { name: toolName, arguments: args },
          fileToolRequestOptions
        );
      } finally {
        if (ocEditTicket) await input2.endEdit?.(ocEditTicket).catch(() => void 0);
      }
      const toolContent = agentToolResultContent(toolResult);
      return {
        call,
        toolName,
        toolResult,
        toolText: toolResult?.isError ? ocScopeHint(toolContent.text) : toolContent.text,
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

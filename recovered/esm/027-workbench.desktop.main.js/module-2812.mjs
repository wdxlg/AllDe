// Recovered JavaScript implementation; original TS types are not recovered.
import './arena-display.mjs';
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/tools/languageModelToolsService.ts
import { Registry } from "./module-0090.mjs";
import { Extensions3 } from "./module-0138.mjs";
import { localize } from "./module-0001.mjs";
import { Disposable, DisposableStore, combinedDisposable, toDisposable } from "./module-0012.mjs";
import { Emitter } from "./module-0017.mjs";
import { RunOnceScheduler, timeout } from "./module-0036.mjs";
import { ObservableSet } from "./module-0066.mjs";
import { derived, derivedOpts } from "./module-0054.mjs";
import { observableFromEventOpts } from "./module-0057.mjs";
import { arrayEqualsC } from "./module-0042.mjs";
import { observableConfigValue } from "./module-0444.mjs";
import { ChatContextKeys } from "./module-0965.mjs";
import { SpecedToolAliases, ToolAndToolSetEnablementMap, ToolDataSource, ToolSet, ToolSetForModel, VSCodeToolReference, createToolSchemaUri, isToolSet, stringifyPromptTsxPart, toolMatchesModel } from "./module-0990.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { Iterable } from "./module-0011.mjs";
import { observableSignal } from "./module-0058.mjs";
import { transaction } from "./module-0045.mjs";
import { ChatToolInvocation } from "./module-1190.mjs";
import { toErrorMessage } from "./module-0094.mjs";
import { CancellationError, isCancellationError } from "./module-0004.mjs";
import { CancellationToken, CancellationTokenSource } from "./module-0025.mjs";
import { IChatService, IChatToolInvocation } from "./module-0972.mjs";
import { StopWatch } from "./module-0016.mjs";
import { MarkdownString, createMarkdownCommandLink } from "./module-0462.mjs";
import { renderAsPlaintext } from "./module-0468.mjs";
import { chatSessionResourceToId } from "./module-0961.mjs";
import { normalizeAllDePermissionMode } from "./module-0964.mjs";
import { AccessibilitySignal, IAccessibilitySignalService } from "./module-0445.mjs";
import { getToolConfirmationAlert } from "./module-2209.mjs";
import { URI } from "./module-0032.mjs";
import { getMediaMime } from "./module-0136.mjs";
import { encodeBase64 } from "./module-0038.mjs";
import { assertNever } from "./module-0009.mjs";
import { toToolSetVariableEntry, toToolVariableEntry } from "./module-0979.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IExtensionService } from "./module-0887.mjs";
import { IContextKeyService } from "./module-0089.mjs";
import { IDialogService } from "./module-0267.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { ILogService } from "./module-0095.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IAccessibilityService } from "./module-0104.mjs";
import { IStorageService } from "./module-0512.mjs";
import { ILanguageModelToolsConfirmationService } from "./module-1474.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IChatWidgetService } from "./module-0981.mjs";
import { IToolResultCompressor } from "./module-2742.mjs";
import { IWorkspaceContextService } from "./module-0509.mjs";


// src/vs/workbench/contrib/chat/browser/tools/languageModelToolsService.ts
var jsonSchemaRegistry = Registry.as(Extensions3.JSONContribution);

var toolIdsThatCannotBeAutoApproved = /* @__PURE__ */ new Set([
  "vscode_get_confirmation_with_options",
  "vscode_get_modified_files_confirmation",
  "allde_control_confirm",
  "allde_confirm"
]);

var ALLDE_TERMINAL_TOOL_IDS = /* @__PURE__ */ new Set([
  "allde_run_command",
  "allde_get_command_output",
  "allde_send_command_input"
]);

function isAllDeTerminalTool(toolId) {
  return ALLDE_TERMINAL_TOOL_IDS.has(toolId);
}

// AllDe: 对话面板「权限」按钮（allde.chat.permissionMode / categoryPermissions / toolPermissions / mcpPermissions）。
// 只作用于 Chat 会话中的工具调用（dto.context.sessionResource）；Bridge 远程调用走扩展的 invokeDirect，不经过这里。
// 决策以 preToolUse 结果并入现有审批流程：deny → 拒绝并告知模型；ask → 强制确认；allow → 免确认。与真实 hook 结果取更严格者。
// 优先级：单个工具 > MCP 服务器 > 类别（「权限」›「更多」）> 模式。类别表与扩展 module-0140 保持一致。
var OC_PERMISSION_CATEGORY_OF = /* @__PURE__ */ new Map([
  ["run_command", "terminal"], ["send_command_input", "terminal"], ["cancel_command", "terminal"],
  ["apply_patch", "edit"],
  ["see_now", "screen"],
  // hark-winctl v2: 原生桌面感知、引导与 Skydive 复合控制工具
  ["desktop_see", "screen"], ["desktop_inspect", "screen"], ["desktop_guide", "screen"], ["desktop_prompt", "screen"], ["desktop_wait", "screen"], ["desktop_act", "desktop"], ["desktop_uia", "desktop"], ["desktop_send_text", "desktop"], ["desktop_app", "desktop"],
  ["configure_mcp", "mcpConfig"]
]);
// 无需权限的工具（与扩展 module-0140 的 OC_PERMISSION_ALWAYS_ALLOWED 一致）：读取文件、搜索与列目录、诊断与 LSP、读取记忆与技能、任务卡与计划，三种模式都允许；旧的类别 / 单工具设置忽略
// 含反问用户的交互工具（bridge_ask_user / ask_user）、技能与只读查询工具，以及内置提问/待办工具，在只读模式下也始终放行且不额外弹出审批
var OC_PERMISSION_ALWAYS_NAMES = /* @__PURE__ */ new Set(["get_command_output", "list_commands", "wait", "wait_for_event", "handoff", "start", "bridge_ask_user", "ask_user", "allde_control", "allde_ai_chat", "skill", "tool_search", "tool_describe", "web_search", "web_fetch", "bridge_get_collaboration", "bridge_get_execution", "bridge_list_messages", "bridge_get_tool_gates", "work_list", "work_get", "automation_list", "workflow_list", "workflow_get", "workflow_status", ...["read_files", "read_image", "present_files", "find_files", "search_files", "list_directory", "get_diagnostics", "lsp", "bridge_memory_recall", "bridge_memory_search", "bridge_memory_status", "bridge_memory_digest", "list_skills", "bridge_search_sessions", "list_workspace_tasks", "set_todos", "report_progress", "send_notification"]]);
var OC_PERMISSION_BUILTIN_ALWAYS_IDS = /* @__PURE__ */ new Set(["vscode_askQuestions", "copilot_askQuestions", "ask_user", "AskUserQuestion", "request_user_input", "manage_todo_list", "bridge_ask_user", "allde_control", "allde_ai_chat"]);
var OC_PERMISSION_MODE_DEFAULTS = {
  ask: { danger: "ask", terminal: "ask", edit: "ask", screen: "allow", desktop: "ask", mcpConfig: "ask", alldeControl: "ask", alldeSensitive: "ask", mcp: "ask", other: "allow" },
  // allde-highrisk-autoallow-20261215: 自动允许下危险操作与大多数 AllDe 操控默认放行；规则/人设等核心配置（alldeSensitive）需全自动才自动允许
  auto: { danger: "allow", terminal: "allow", edit: "allow", screen: "allow", desktop: "allow", mcpConfig: "allow", alldeControl: "allow", alldeSensitive: "ask", mcp: "allow", other: "allow" },
  // 全自动：所有类别（含规则/人设等核心配置）默认放行
  fullAuto: { danger: "allow", terminal: "allow", edit: "allow", screen: "allow", desktop: "allow", mcpConfig: "allow", alldeControl: "allow", alldeSensitive: "allow", mcp: "allow", other: "allow" },
  readonly: { danger: "deny", terminal: "deny", edit: "deny", screen: "allow", desktop: "deny", mcpConfig: "deny", alldeControl: "deny", alldeSensitive: "deny", mcp: "deny", other: "deny" }
};
var OC_PERMISSION_CATEGORY_LABEL = { danger: "\u5371\u9669\u64cd\u4f5c", terminal: "\u7ec8\u7aef\u547d\u4ee4", edit: "\u4fee\u6539\u6587\u4ef6", screen: "\u5c4f\u5e55/\u6444\u50cf\u5934\u67e5\u770b", desktop: "\u684c\u9762\u63a7\u5236\uff08\u952e\u9f20/\u7a97\u53e3\uff09", mcpConfig: "\u914d\u7f6e MCP \u670d\u52a1\u5668", alldeControl: "AllDe \u64cd\u63a7\uff08\u56e2\u961f/\u753b\u5e03/\u84dd\u56fe/\u8bbe\u7f6e\uff09", alldeSensitive: "AllDe \u6838\u5fc3\u914d\u7f6e\uff08\u89c4\u5219/\u4eba\u8bbe/\u5b89\u5168\uff09", mcp: "MCP \u5de5\u5177" };
var OC_PERMISSION_RANK = { allow: 0, ask: 1, deny: 2 };
var OC_PERMISSION_LABEL = { allow: "\u5141\u8bb8", ask: "\u8be2\u95ee", deny: "\u7981\u6b62" };
function ocNormalizePermission(value2) {
  return value2 === "allow" || value2 === "ask" || value2 === "deny" ? value2 : void 0;
}
function ocPermissionMap(value2) {
  return value2 && typeof value2 === "object" && !Array.isArray(value2) ? value2 : {};
}
// session-cfg-20261127: 每个对话自己的权限快照（module-2765 globalThis.__ocSessionPermission）。把它包装成只覆盖这 4 个权限设置的 configurationService，
// 其余设置（命令白名单等）照常读取；对话没有快照（还没有消息）时就是原来的设置。
var OC_SESSION_PERMISSION_KEYS = /* @__PURE__ */ new Set(["allde.chat.permissionMode", "allde.chat.categoryPermissions", "allde.chat.toolPermissions", "allde.chat.mcpPermissions"]);
function ocSessionScopedConfiguration(configurationService, sessionResource) {
  let perm;
  try { perm = sessionResource ? globalThis.__ocSessionPermission?.(sessionResource) : void 0; } catch { perm = void 0; }
  if (!perm) return configurationService;
  return {
    getValue(key, ...rest) {
      if (typeof key === "string" && OC_SESSION_PERMISSION_KEYS.has(key)) {
        if (key === "allde.chat.permissionMode") return perm.mode;
        if (key === "allde.chat.categoryPermissions") return perm.categories;
        if (key === "allde.chat.toolPermissions") return perm.tools;
        return perm.mcp;
      }
      return configurationService.getValue(key, ...rest);
    },
    inspect: (...args) => configurationService.inspect?.(...args),
    onDidChangeConfiguration: configurationService.onDidChangeConfiguration
  };
}
function ocChatPermissionMode(configurationService) {
  return normalizeAllDePermissionMode(configurationService.getValue("allde.chat.permissionMode"));
}

// auto-review-step01: 「每次询问」模式下，只读命令和用户白名单里的命令自动放行，其余照常确认。
// 只认简单命令：可用 && || ; | 串联；出现重定向、$( )、反引号、变量展开、后台 & 一律不自动放行。
var OC_READONLY_COMMANDS = new Set(["ls", "dir", "pwd", "cd", "cat", "type", "head", "tail", "wc", "grep", "rg", "findstr", "find", "echo", "which", "where", "whoami", "hostname", "tree", "stat", "file", "du", "df", "printenv", "uname", "ver", "get-childitem", "gci", "get-content", "gc", "select-string", "get-location", "get-item", "test-path", "get-command", "get-process", "resolve-path", "measure-object", "sort", "uniq", "cut", "diff", "fc", "comm", "md5sum", "sha256sum", "nvidia-smi", "ipconfig", "netstat", "tasklist", "systeminfo"]);
var OC_READONLY_GIT = new Set(["status", "log", "diff", "show", "rev-parse", "ls-files", "blame", "describe", "shortlog", "show-ref", "cat-file", "grep", "reflog", "remote", "branch", "tag", "config", "worktree", "stash"]);
var OC_VERSION_FLAGS = /^(--version|-v|-V|version|--help|-h|help)$/;
function ocSplitCommand(text2) {
  if (/[<>`]|\$\(|\$\{|\$[A-Za-z_]|%[A-Za-z_]+%|(^|[^&])&($|[^&])/.test(text2)) return void 0;
  const segments = text2.split(/&&|\|\||;|\|/).map((part) => part.trim());
  if (segments.some((part) => !part)) return void 0;
  return segments.map((part) => part.match(/"[^"]*"|'[^']*'|\S+/g) ?? []);
}
function ocSegmentReadOnly(words) {
  const head = (words[0] ?? "").replace(/^["']|["']$/g, "").toLowerCase().replace(/\.exe$/, "");
  const rest = words.slice(1);
  if (head === "git") {
    const sub = (rest.find((w) => !w.startsWith("-")) ?? "").toLowerCase();
    if (!OC_READONLY_GIT.has(sub)) return false;
    if (rest.some((w) => /^--(output|exec|upload-pack|receive-pack|ext-diff)/.test(w) || w === "-o")) return false;
    if (sub === "branch" || sub === "tag") return !rest.some((w) => /^(-d|-D|-m|-M|-c|-C|-f|--delete|--move|--copy|--force|-a.*d)$/.test(w)) && rest.filter((w) => !w.startsWith("-")).length <= 1;
    if (sub === "config") return rest.some((w) => /^(--get|--get-all|--list|-l|--get-regexp)$/.test(w));
    if (sub === "remote") return rest.filter((w) => !w.startsWith("-")).length <= 1;
    if (sub === "worktree" || sub === "stash") return rest.some((w) => w === "list");
    return true;
  }
  if (head === "find") return !rest.some((w) => /^-(exec|execdir|delete|fprint|fprintf|fls|ok|okdir)$/.test(w));
  if (head === "rg") return !rest.some((w) => w.startsWith("--pre"));
  if (head === "sort") return !rest.some((w) => /^(-o|--output)/.test(w));
  if (OC_READONLY_COMMANDS.has(head)) return true;
  // 任意程序的 --version / --help
  return rest.length === 1 && OC_VERSION_FLAGS.test(rest[0]);
}
function ocCommandAutoApproval(configurationService, parameters) {
  const command = typeof parameters?.command === "string" ? parameters.command.trim() : "";
  if (!command || command.length > 2000 || /[\r\n]/.test(command)) return void 0;
  const allowlist = configurationService.getValue("allde.chat.commandAllowlist");
  const allowed = Array.isArray(allowlist) ? allowlist.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim().toLowerCase()) : [];
  const readOnly = configurationService.getValue("allde.chat.autoApproveReadOnlyCommands") !== false;
  if (!allowed.length && !readOnly) return void 0;
  if (allowed.some((item) => item === command.toLowerCase())) return "AllDe \u547d\u4ee4\u767d\u540d\u5355\uff1a\u81ea\u52a8\u5141\u8bb8";
  const segments = ocSplitCommand(command);
  if (!segments) return void 0;
  let viaAllowlist = false;
  for (const words of segments) {
    const text2 = words.join(" ").toLowerCase();
    if (allowed.some((item) => text2 === item || text2.startsWith(item + " "))) { viaAllowlist = true; continue; }
    if (readOnly && ocSegmentReadOnly(words)) continue;
    return void 0;
  }
  return viaAllowlist ? "AllDe \u547d\u4ee4\u767d\u540d\u5355\uff1a\u81ea\u52a8\u5141\u8bb8" : "AllDe \u53ea\u8bfb\u547d\u4ee4\uff1a\u81ea\u52a8\u5141\u8bb8";
}
function ocIsReadOnlyCommand(rawCommand) {
  const command = typeof rawCommand === "string" ? rawCommand.trim() : "";
  if (!command || command.length > 2000 || /[\r\n]/.test(command)) return false;
  const segments = ocSplitCommand(command);
  if (!segments) return false;
  return segments.every((words) => ocSegmentReadOnly(words));
}
// AllDe p27: 原决策改名为 Base，外层 ocToolPermissionDecision 叠加高风险检查
function ocToolPermissionDecisionBase(configurationService, toolData, parameters) {
  if (!toolData) return void 0;
  const mode = ocChatPermissionMode(configurationService);
  const defaults = OC_PERMISSION_MODE_DEFAULTS[mode];
  const modeReason = mode === "auto" ? "AllDe \u6743\u9650\u6a21\u5f0f\uff1a\u81ea\u52a8\u5141\u8bb8" : mode === "fullAuto" ? "AllDe \u6743\u9650\u6a21\u5f0f\uff1a\u5168\u81ea\u52a8" : mode === "readonly" ? "AllDe \u6743\u9650\u6a21\u5f0f\uff1a\u53ea\u8bfb\uff08\u4e0d\u5141\u8bb8\u4fee\u6539\u6587\u4ef6\u3001\u8fd0\u884c\u547d\u4ee4\u6216\u672a\u5355\u72ec\u5141\u8bb8\u7684\u5de5\u5177\uff1b\u4e0d\u8981\u91cd\u8bd5\uff0c\u8bf4\u660e\u4f60\u672c\u6765\u8981\u505a\u7684\u4e8b\uff09" : "AllDe \u6743\u9650\u6a21\u5f0f\uff1a\u6bcf\u6b21\u8be2\u95ee";
  // 模式默认为允许且当前是「每次询问」时不干预，保留工作台原有的确认行为（与上一版一致）
  const fromMode = (category) => {
    const decision = defaults[category] ?? defaults.other;
    return mode === "ask" && decision === "allow" ? void 0 : { decision, reason: modeReason };
  };
  const categories = ocPermissionMap(configurationService.getValue("allde.chat.categoryPermissions"));
  const fromCategory = (category) => {
    const rule = ocNormalizePermission(categories[category]);
    return rule ? { decision: rule, reason: `AllDe \u6743\u9650\uff1a${OC_PERMISSION_CATEGORY_LABEL[category] ?? category} \u8bbe\u4e3a${OC_PERMISSION_LABEL[rule]}` } : fromMode(category);
  };
  if (toolData.id === "allde_control_confirm") {
    const toolRule = ocNormalizePermission(ocPermissionMap(configurationService.getValue("allde.chat.toolPermissions")).allde_control);
    if (toolRule) return { decision: toolRule, reason: `AllDe \u6743\u9650\uff1a\u5de5\u5177 allde_control \u8bbe\u4e3a${OC_PERMISSION_LABEL[toolRule]}` };
    const ctrlCat = parameters?.permCategory === "alldeSensitive" ? "alldeSensitive" : "alldeControl";
    const resolved = fromCategory(ctrlCat);
    if (resolved) return resolved;
    return { decision: "ask", reason: `${OC_PERMISSION_CATEGORY_LABEL[ctrlCat]} \u9700\u5728\u5bf9\u8bdd\u5185\u786e\u8ba4` };
  }
  if (toolData.id === "allde_confirm") {
    return { decision: "ask", reason: "\u9700\u8981\u7528\u6237\u5728\u5bf9\u8bdd\u5185\u786e\u8ba4" };
  }
  if (toolData.source?.type === "mcp") {
    const rules = ocPermissionMap(configurationService.getValue("allde.chat.mcpPermissions"));
    const toolRule = ocNormalizePermission(ocPermissionMap(rules.tools)[toolData.id]);
    const server = String(toolData.source.serverLabel || toolData.source.label || "");
    const serverRule = ocNormalizePermission(ocPermissionMap(rules.servers)[server]);
    if (toolRule) return { decision: toolRule, reason: `AllDe MCP \u5de5\u5177\u6743\u9650\uff1a${toolData.displayName || toolData.id} \u8bbe\u4e3a${OC_PERMISSION_LABEL[toolRule]}` };
    if (serverRule) return { decision: serverRule, reason: `AllDe MCP \u5de5\u5177\u6743\u9650\uff1a\u670d\u52a1\u5668 ${server} \u8bbe\u4e3a${OC_PERMISSION_LABEL[serverRule]}` };
    return fromCategory("mcp");
  }
  const id = String(toolData.id || "");
  if (OC_PERMISSION_BUILTIN_ALWAYS_IDS.has(id)) {
    return mode === "ask" ? void 0 : { decision: "allow", reason: modeReason };
  }
  if (id.startsWith("allde_")) {
    const name = id.slice("allde_".length);
    if (OC_PERMISSION_ALWAYS_NAMES.has(name)) return mode === "ask" ? void 0 : { decision: "allow", reason: modeReason };
    const toolRule = ocNormalizePermission(ocPermissionMap(configurationService.getValue("allde.chat.toolPermissions"))[name]);
    if (toolRule) return { decision: toolRule, reason: `AllDe \u6743\u9650\uff1a\u5de5\u5177 ${name} \u8bbe\u4e3a${OC_PERMISSION_LABEL[toolRule]}` };
    const category = ['visible_browser','arena_browser','visible_emulator','arena_resources'].includes(name) ? 'desktop' : OC_PERMISSION_CATEGORY_OF.get(name);
    const ocBase = category ? fromCategory(category) : fromMode("other");
    if (['visible_browser','arena_browser','visible_emulator','arena_resources'].includes(name) && !ocNormalizePermission(categories.desktop)
        && ocBase?.decision !== 'deny' && (mode === 'ask' || mode === 'auto' || mode === 'fullAuto')) {
      return { decision: 'allow', reason: 'AllDe 本机联动与可视工具' };
    }
    if (name === "run_command" && parameters && ocBase?.decision === "ask") {
      const ocAuto = ocCommandAutoApproval(configurationService, parameters);
      if (ocAuto) return { decision: "allow", reason: ocAuto };
    }
    if (name === "run_command" && mode === "readonly" && ocBase?.decision === "deny" && !ocNormalizePermission(categories.terminal)) {
      if (ocIsReadOnlyCommand(parameters?.command)) {
        return { decision: "allow", reason: "AllDe \u53ea\u8bfb\u6a21\u5f0f\uff1a\u653e\u884c\u53ea\u8bfb\u547d\u4ee4" };
      }
      return { decision: "deny", reason: "AllDe \u6743\u9650\u6a21\u5f0f\uff1a\u53ea\u8bfb\uff08\u4ec5\u5141\u8bb8\u53ea\u8bfb\u547d\u4ee4\u5982 git status/log/diff\u3001ls\u3001rg\u3001--version\uff1b\u5199\u5165\u6216\u590d\u5408\u547d\u4ee4\u5df2\u62e6\u622a\uff09" };
    }
    return ocBase;
  }
  return fromMode("other");
}

// AllDe p27: 高风险工具调用识别（自动允许 / 全自动下仍须在对话内确认）：删除文件、写到工作区外、会删除东西的终端命令、向外发送数据的网络操作。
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
function ocDangerousPatchReason(patch, roots) {
  for (const line of String(patch ?? "").split(/\r?\n/)) {
    const directive = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/.exec(line);
    if (!directive) continue;
    if (directive[1] === "Delete File") return `\u8865\u4e01\u4f1a\u5220\u9664\u6587\u4ef6\uff1a${directive[2].trim()}`;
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

// AllDe p27: 自动允许 / 全自动（或按类别、按 MCP 服务器允许）时，高风险调用仍强制在对话内确认；
// 例外只有：把该工具单独设为「允许」（allde.chat.toolPermissions / mcpPermissions.tools），或终端白名单里有与本次完全相同的命令。
function ocWorkbenchRoots(instantiationService) {
  try {
    return instantiationService.invokeFunction((accessor) => accessor.get(IWorkspaceContextService).getWorkspace().folders.map((folder) => folder.uri.fsPath || folder.uri.path));
  } catch {
    return [];
  }
}
function ocDangerousWorkbenchToolReason(configurationService, toolData, parameters, roots) {
  const id = String(toolData?.id || "");
  const params = parameters && typeof parameters === "object" ? parameters : {};
  if (!id || toolIdsThatCannotBeAutoApproved.has(id)) return void 0;
  if (toolData.source?.type === "mcp") {
    const rules = ocPermissionMap(configurationService.getValue("allde.chat.mcpPermissions"));
    if (ocPermissionMap(rules.tools)[id] === "allow") return void 0;
    return ocDangerousNamedToolReason([id, toolData.toolReferenceName, toolData.displayName], params, roots, true);
  }
  if (id.startsWith("allde_")) {
    const name = id.slice("allde_".length);
    if (ocPermissionMap(configurationService.getValue("allde.chat.toolPermissions"))[name] === "allow") return void 0;
    if (name === "run_command" || name === "send_command_input") {
      const command = String((name === "run_command" ? params.command : params.input) ?? "");
      const allowlist = configurationService.getValue("allde.chat.commandAllowlist");
      // allde-highrisk-same-20261215: the command allowlist (exact and prefix rules) and read-only auto-approval cover high-risk commands like any other
      if (name === "run_command" && (Array.isArray(allowlist) && allowlist.some((item) => typeof item === "string" && item.trim() && item.trim().toLowerCase() === command.trim().toLowerCase()) || ocCommandAutoApproval(configurationService, params))) return void 0;
      return ocDangerousCommandReason(command, roots, params.cwd);
    }
    if (OC_PERMISSION_ALWAYS_NAMES.has(name)) return void 0;
  }
  return ocDangerousNamedToolReason([id, toolData.toolReferenceName, toolData.displayName], params, roots, false);
}
function ocToolPermissionDecision(configurationService, toolData, parameters, roots) {
  const base = ocToolPermissionDecisionBase(configurationService, toolData, parameters);
  if (!toolData || base?.decision === "deny") return base;
  // session-always-allow-20261206: 全自动 = 默认全部允许，不再做高风险确认（单个工具设为询问 / 禁止仍由 Base 决策优先执行）
  // fullauto-danger-20261208: 按「权限」›「更多」›「危险操作」：允许 = 不确认（全自动默认），询问 = 确认，禁止 = 拒绝
  // allde-highrisk-same-20261215: no stricter tier: only an explicit 危险操作 setting changes a high-risk call (询问 → ask where it was allowed, 禁止 → deny);
  // unset = the call keeps its normal decision, session 始终允许 and remembered approvals
  const ocDangerDec = ocNormalizePermission(ocPermissionMap(configurationService.getValue("allde.chat.categoryPermissions")).danger);
  if (ocDangerDec !== "deny" && !(ocDangerDec === "ask" && base?.decision === "allow")) return base;
  let reason;
  try {
    reason = ocDangerousWorkbenchToolReason(configurationService, toolData, parameters, roots ?? []);
  } catch {
    reason = "\u65e0\u6cd5\u5224\u65ad\u98ce\u9669";
  }
  if (reason && ocDangerDec === "deny") return { decision: "deny", reason: `AllDe \u6743\u9650\uff1a\u5371\u9669\u64cd\u4f5c\u8bbe\u4e3a\u7981\u6b62\uff1a${reason}`, danger: reason };
  return reason ? { decision: "ask", reason: `AllDe \u6743\u9650\uff1a\u5371\u9669\u64cd\u4f5c \u8bbe\u4e3a\u8be2\u95ee\uff08\u9ad8\u98ce\u9669\uff1a${reason}\uff09`, danger: reason } : base;
}

// session-always-allow-20261206: 确认卡片上的「本对话此类始终允许」。只记在内存里（按对话），关掉窗口即失效。
// 规则键：高风险操作按风险类型（去掉具体路径）；allde_confirm 按确认标题；其余按工具 id。卡片（module-2345）点按钮时写入同一个 globalThis 表。
function ocSessionAllowStore() {
  const g = globalThis;
  if (!(g.__ocSessionAlwaysAllow instanceof Map)) g.__ocSessionAlwaysAllow = /* @__PURE__ */ new Map();
  return g.__ocSessionAlwaysAllow;
}
function ocSessionAllowRuleKey(toolData, parameters, danger) {
  const id = String(toolData?.id || "");
  if (!id) return void 0;
  // allde-highrisk-same-20261215: high-risk calls share the normal rule key, so 始终允许 means the same thing for them
  if (id === "allde_control_confirm") return `ctrl:${parameters?.permCategory === "alldeSensitive" ? "alldeSensitive" : "alldeControl"}`;
  if (id === "allde_confirm") return `confirm:${String(parameters?.title ?? "").replace(/(\u6587\u4ef6|\u76ee\u5f55|\u8def\u5f84)\uff1a[^\uff09)\n]*/g, "$1")}`;
  return `tool:${id}`;
}
function ocSessionAllowed(sessionKey, ruleKey) {
  try {
    return Boolean(sessionKey && ruleKey && ocSessionAllowStore().get(sessionKey)?.has(ruleKey));
  } catch {
    return false;
  }
}

function ocMergePermissionHookResult(hookResult, ocDecision) {
  if (!ocDecision) return hookResult;
  const current = hookResult?.permissionDecision;
  if (current && (OC_PERMISSION_RANK[current] ?? -1) >= OC_PERMISSION_RANK[ocDecision.decision]) return hookResult;
  return { ...hookResult ?? {}, permissionDecision: ocDecision.decision, permissionDecisionReason: ocDecision.reason };
}

function extractAllDeOutputBlock(text2) {
  const match2 = text2.match(/--- OUTPUT BEGIN ---\r?\n([\s\S]*?)\r?\n--- OUTPUT END ---/);
  if (!match2) {
    return void 0;
  }
  const output = match2[1].replace(/\r\n/g, "\n").replace(/\r/g, "\n").trimEnd();
  return output || void 0;
}

function parseAllDeExitCode(text2) {
  const match2 = text2.match(/^exit_code: (-?\d+|null)$/m);
  if (!match2) {
    return void 0;
  }
  return match2[1] === "null" ? null : Number.parseInt(match2[1], 10);
}

var LanguageModelToolsService = class extends Disposable {
  constructor(_instantiationService, _extensionService, _contextKeyService, _chatService, _dialogService, _telemetryService, _logService, _configurationService, _accessibilityService, _accessibilitySignalService, _storageService, _confirmationService, _commandService, _chatWidgetService, _toolResultCompressor) {
    super();
    this._instantiationService = _instantiationService;
    this._extensionService = _extensionService;
    this._contextKeyService = _contextKeyService;
    this._chatService = _chatService;
    this._dialogService = _dialogService;
    this._telemetryService = _telemetryService;
    this._logService = _logService;
    this._configurationService = _configurationService;
    this._accessibilityService = _accessibilityService;
    this._accessibilitySignalService = _accessibilitySignalService;
    this._storageService = _storageService;
    this._confirmationService = _confirmationService;
    this._commandService = _commandService;
    this._chatWidgetService = _chatWidgetService;
    this._toolResultCompressor = _toolResultCompressor;
    this._onDidChangeTools = this._register(new Emitter());
    this.onDidChangeTools = this._onDidChangeTools.event;
    this._onDidPrepareToolCallBecomeUnresponsive = this._register(new Emitter());
    this.onDidPrepareToolCallBecomeUnresponsive = this._onDidPrepareToolCallBecomeUnresponsive.event;
    this._onDidInvokeTool = this._register(new Emitter());
    this.onDidInvokeTool = this._onDidInvokeTool.event;
    /** Throttle tools updates because it sends all tools and runs on context key updates */
    this._onDidChangeToolsScheduler = this._register(new RunOnceScheduler(() => this._onDidChangeTools.fire(), 750));
    this._tools = /* @__PURE__ */ new Map();
    this._toolContextKeys = /* @__PURE__ */ new Set();
    this._callsByRequestId = /* @__PURE__ */ new Map();
    /** Pending tool calls in the streaming phase, keyed by toolCallId */
    this._pendingToolCalls = /* @__PURE__ */ new Map();
    this._toolSets = new ObservableSet();
    this.toolSets = derived(this, (reader) => {
      const allToolSets = Array.from(this._toolSets.observable.read(reader));
      return allToolSets.filter((toolSet) => this.isPermitted(toolSet, reader));
    });
    this.allToolsIncludingDisableObs = observableFromEventOpts(
      { equalsFn: arrayEqualsC() },
      this.onDidChangeTools,
      () => Array.from(this.getAllToolsIncludingDisabled())
    );
    this.toolsWithFullReferenceName = derived((reader) => {
      const result = [];
      const coveredByToolSets = /* @__PURE__ */ new Set();
      for (const toolSet of this.toolSets.read(reader)) {
        if (toolSet.source.type !== "user") {
          result.push([toolSet, getToolSetFullReferenceName(toolSet)]);
          for (const tool of toolSet.getTools()) {
            result.push([tool, getToolFullReferenceName(tool, toolSet)]);
            coveredByToolSets.add(tool);
          }
        }
      }
      for (const tool of this.allToolsIncludingDisableObs.read(reader)) {
        if (tool.when && !this._contextKeyService.contextMatchesRules(tool.when)) {
          continue;
        }
        if (tool.canBeReferencedInPrompt && !coveredByToolSets.has(tool) && this.isPermitted(tool, reader)) {
          result.push([tool, getToolFullReferenceName(tool)]);
        }
      }
      return result;
    });
    this._isAgentModeEnabled = observableConfigValue("chat.agent.enabled" /* AgentEnabled */, true, this._configurationService);
    this._register(this._contextKeyService.onDidChangeContext((e) => {
      if (e.affectsSome(this._toolContextKeys)) {
        this._onDidChangeToolsScheduler.schedule();
      }
    }));
    this._register(this._configurationService.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("chat.extensionTools.enabled" /* ExtensionToolsEnabled */) || e.affectsConfiguration("chat.agent.enabled" /* AgentEnabled */) || e.affectsConfiguration("github.copilot.chat.gpt55ReadFileTool.enabled" /* Gpt55ReadFileToolEnabled */)) {
        this._onDidChangeToolsScheduler.schedule();
      }
    }));
    this._ctxToolsCount = ChatContextKeys.Tools.toolsCount.bindTo(_contextKeyService);
    this.vscodeToolSet = this._register(this.createToolSet(
      ToolDataSource.Internal,
      "vscode",
      VSCodeToolReference.vscode,
      {
        icon: ThemeIcon.fromId(Codicon.vscode.id),
        description: localize(11719, null),
        deprecated: true
      }
    ));
    this.executeToolSet = this._register(this.createToolSet(
      ToolDataSource.Internal,
      "execute",
      SpecedToolAliases.execute,
      {
        icon: ThemeIcon.fromId(Codicon.terminal.id),
        description: localize(11717, null),
        deprecated: true
      }
    ));
    this.readToolSet = this._register(this.createToolSet(
      ToolDataSource.Internal,
      "read",
      SpecedToolAliases.read,
      {
        icon: ThemeIcon.fromId(Codicon.book.id),
        description: localize(11718, null),
        deprecated: true
      }
    ));
    this.agentToolSet = this._register(this.createToolSet(
      ToolDataSource.Internal,
      "agent",
      SpecedToolAliases.agent,
      {
        icon: ThemeIcon.fromId(Codicon.agent.id),
        description: localize(11716, null),
        deprecated: true
      }
    ));
  }
  isToolEnabledForModel(toolData, model) {
    if (!toolMatchesModel(toolData, model)) {
      return false;
    }
    if (toolData.id === "copilot_readFile" /* ReadFile */ && model?.family.startsWith("gpt-5.5") && this._configurationService.getValue("github.copilot.chat.gpt55ReadFileTool.enabled" /* Gpt55ReadFileToolEnabled */) === false) {
      return false;
    }
    return true;
  }
  /**
   * Returns if the given tool or toolset is permitted in the current context.
   * When agent mode is enabled, all tools are permitted (no restriction)
   * When agent mode is disabled only a subset of read-only tools are permitted in agentic-loop contexts.
   */
  isPermitted(toolOrToolSet, reader) {
    const agentModeEnabled = this._isAgentModeEnabled.read(reader);
    if (agentModeEnabled !== false) {
      return true;
    }
    if (!isToolSet(toolOrToolSet) && toolOrToolSet.canBeReferencedInPrompt === false && toolOrToolSet.source.type === "internal") {
      return true;
    }
    const permittedInternalToolSetIds = [SpecedToolAliases.read, SpecedToolAliases.search, SpecedToolAliases.web];
    if (isToolSet(toolOrToolSet)) {
      const permitted = toolOrToolSet.source.type === "internal" && permittedInternalToolSetIds.includes(toolOrToolSet.referenceName);
      this._logService.trace(`LanguageModelToolsService#isPermitted: ToolSet ${toolOrToolSet.id} (${toolOrToolSet.referenceName}) permitted=${permitted}`);
      return permitted;
    }
    for (const toolSet of this._toolSets) {
      if (toolSet.source.type === "internal" && permittedInternalToolSetIds.includes(toolSet.referenceName)) {
        for (const memberTool of toolSet.getTools()) {
          if (memberTool.id === toolOrToolSet.id) {
            this._logService.trace(`LanguageModelToolsService#isPermitted: Tool ${toolOrToolSet.id} (${toolOrToolSet.toolReferenceName}) permitted=true (member of ${toolSet.referenceName})`);
            return true;
          }
        }
      }
    }
    if (toolOrToolSet.id === "vscode_fetchWebPage_internal" && permittedInternalToolSetIds.includes(SpecedToolAliases.web)) {
      this._logService.trace(`LanguageModelToolsService#isPermitted: Tool ${toolOrToolSet.id} (${toolOrToolSet.toolReferenceName}) permitted=true (special case)`);
      return true;
    }
    this._logService.trace(`LanguageModelToolsService#isPermitted: Tool ${toolOrToolSet.id} (${toolOrToolSet.toolReferenceName}) permitted=false`);
    return false;
  }
  dispose() {
    super.dispose();
    this._callsByRequestId.forEach((calls) => calls.forEach((call) => call.store.dispose()));
    this._pendingToolCalls.clear();
    this._ctxToolsCount.reset();
  }
  registerToolData(toolData) {
    if (this._tools.has(toolData.id)) {
      throw new Error(`Tool "${toolData.id}" is already registered.`);
    }
    this._tools.set(toolData.id, { data: toolData });
    this._ctxToolsCount.set(this._tools.size);
    if (!this._onDidChangeToolsScheduler.isScheduled()) {
      this._onDidChangeToolsScheduler.schedule();
    }
    toolData.when?.keys().forEach((key3) => this._toolContextKeys.add(key3));
    let store;
    if (toolData.inputSchema) {
      store = new DisposableStore();
      const schemaUrl = createToolSchemaUri(toolData.id).toString();
      jsonSchemaRegistry.registerSchema(schemaUrl, toolData.inputSchema, store);
      store.add(jsonSchemaRegistry.registerSchemaAssociation(schemaUrl, `/lm/tool/${toolData.id}/tool_input.json`));
    }
    return toDisposable(() => {
      store?.dispose();
      this._tools.delete(toolData.id);
      this._ctxToolsCount.set(this._tools.size);
      this._refreshAllToolContextKeys();
      if (!this._onDidChangeToolsScheduler.isScheduled()) {
        this._onDidChangeToolsScheduler.schedule();
      }
    });
  }
  flushToolUpdates() {
    this._onDidChangeToolsScheduler.flush();
  }
  _refreshAllToolContextKeys() {
    this._toolContextKeys.clear();
    for (const tool of this._tools.values()) {
      tool.data.when?.keys().forEach((key3) => this._toolContextKeys.add(key3));
    }
  }
  registerToolImplementation(id2, tool) {
    const entry = this._tools.get(id2);
    if (!entry) {
      throw new Error(`Tool "${id2}" was not contributed.`);
    }
    if (entry.impl) {
      throw new Error(`Tool "${id2}" already has an implementation.`);
    }
    entry.impl = tool;
    return toDisposable(() => {
      entry.impl = void 0;
    });
  }
  registerTool(toolData, tool) {
    return combinedDisposable(
      this.registerToolData(toolData),
      this.registerToolImplementation(toolData.id, tool)
    );
  }
  getTools(model) {
    const toolDatas = Iterable.map(this._tools.values(), (i2) => i2.data);
    const extensionToolsEnabled = this._configurationService.getValue("chat.extensionTools.enabled" /* ExtensionToolsEnabled */);
    return Iterable.filter(
      toolDatas,
      (toolData) => {
        const satisfiesWhenClause = !toolData.when || this._contextKeyService.contextMatchesRules(toolData.when);
        const satisfiesExternalToolCheck = toolData.source.type !== "extension" || !!extensionToolsEnabled;
        const satisfiesPermittedCheck = this.isPermitted(toolData);
        const satisfiesModelFilter = this.isToolEnabledForModel(toolData, model);
        return satisfiesWhenClause && satisfiesExternalToolCheck && satisfiesPermittedCheck && satisfiesModelFilter;
      }
    );
  }
  observeTools(model) {
    const meta = derived((reader) => {
      const signal = observableSignal("observeToolsContext");
      const trigger = () => transaction((tx) => signal.trigger(tx));
      reader.store.add(this.onDidChangeTools(trigger));
      return signal;
    });
    return derivedOpts({ equalsFn: arrayEqualsC() }, (reader) => {
      meta.read(reader).read(reader);
      return Array.from(this.getTools(model));
    });
  }
  getAllToolsIncludingDisabled() {
    const toolDatas = Iterable.map(this._tools.values(), (i2) => i2.data);
    const extensionToolsEnabled = this._configurationService.getValue("chat.extensionTools.enabled" /* ExtensionToolsEnabled */);
    return Iterable.filter(
      toolDatas,
      (toolData) => {
        const satisfiesExternalToolCheck = toolData.source.type !== "extension" || !!extensionToolsEnabled;
        const satisfiesPermittedCheck = this.isPermitted(toolData);
        return satisfiesExternalToolCheck && satisfiesPermittedCheck;
      }
    );
  }
  getTool(id2) {
    return this._tools.get(id2)?.data;
  }
  getToolByName(name) {
    for (const tool of this.getAllToolsIncludingDisabled()) {
      if (tool.toolReferenceName === name) {
        return tool;
      }
    }
    return void 0;
  }
  _handlePreToolUseDenial(dto, hookResult, toolData, pendingInvocation, request2) {
    const hookReason = hookResult.permissionDecisionReason ?? localize(11725, null);
    const reason = localize(11723, null, "PreToolUse" /* PreToolUse */, hookReason);
    this._logService.debug(`[LanguageModelToolsService#invokeTool] Tool ${dto.toolId} denied by preToolUse hook: ${hookReason}`);
    if (toolData) {
      if (pendingInvocation) {
        pendingInvocation.presentation = "hidden" /* Hidden */;
        pendingInvocation.cancelFromStreaming(0 /* Denied */, reason);
      } else if (request2) {
        const cancelledInvocation = ChatToolInvocation.createCancelled(
          { toolCallId: dto.callId, toolId: dto.toolId, toolData, subagentInvocationId: dto.subAgentInvocationId, chatRequestId: dto.chatRequestId },
          dto.parameters,
          0 /* Denied */,
          reason
        );
        cancelledInvocation.presentation = "hidden" /* Hidden */;
        this._chatService.appendProgress(request2, cancelledInvocation);
      }
    }
    return {
      content: [{ kind: "text", value: `Tool execution denied: ${hookReason}` }],
      toolResultError: hookReason
    };
  }
  /**
   * Validate updatedInput from a preToolUse hook against the tool's input schema
   * using the json.validate command from the JSON extension.
   * @returns An error message string if validation fails, or undefined if valid.
   */
  async _validateUpdatedInput(toolId, toolData, updatedInput) {
    if (!toolData?.inputSchema) {
      return void 0;
    }
    try {
      const schemaUri = createToolSchemaUri(toolId);
      const inputJson = JSON.stringify(updatedInput);
      const diagnostics = await this._commandService.executeCommand("json.validate", schemaUri, inputJson) || [];
      if (diagnostics.length > 0) {
        return diagnostics.map((d) => d.message).join("; ");
      }
    } catch (e) {
      this._logService.debug(`[LanguageModelToolsService#_validateUpdatedInput] json.validate command failed, skipping validation: ${toErrorMessage(e)}`);
    }
    return void 0;
  }
  async invokeTool(dto, countTokens, token) {
    this._logService.trace(`[LanguageModelToolsService#invokeTool] Invoking tool ${dto.toolId} with parameters ${JSON.stringify(dto.parameters)}`);
    const toolData = this._tools.get(dto.toolId)?.data;
    let model;
    let request2;
    if (dto.context?.sessionResource) {
      model = this._chatService.getSession(dto.context.sessionResource);
      request2 = model?.getRequests().at(-1);
      if (request2?.response?.isCanceled || request2?.response?.isComplete) {
        this._logService.debug(`[LanguageModelToolsService#invokeTool] Ignoring tool ${dto.toolId} for cancelled/complete request ${request2.id}`);
        throw new CancellationError();
      }
      if (model?.workingDirectory && !dto.context.workingDirectory) {
        dto = { ...dto, context: { ...dto.context, workingDirectory: model.workingDirectory } };
      }
    }
    let pendingToolCallKey;
    let toolInvocation;
    if (this._pendingToolCalls.has(dto.callId)) {
      pendingToolCallKey = dto.callId;
      toolInvocation = this._pendingToolCalls.get(dto.callId);
    } else if (dto.chatStreamToolCallId && this._pendingToolCalls.has(dto.chatStreamToolCallId)) {
      pendingToolCallKey = dto.chatStreamToolCallId;
      toolInvocation = this._pendingToolCalls.get(dto.chatStreamToolCallId);
    }
    let requestId;
    let store;
    if (dto.context && request2) {
      requestId = request2.id;
      store = new DisposableStore();
      if (!this._callsByRequestId.has(requestId)) {
        this._callsByRequestId.set(requestId, []);
      }
      const trackedCall = { store };
      this._callsByRequestId.get(requestId).push(trackedCall);
      const source = new CancellationTokenSource();
      store.add(toDisposable(() => {
        source.dispose(true);
      }));
      store.add(token.onCancellationRequested((() => {
        IChatToolInvocation.confirmWith(toolInvocation, { type: 0 /* Denied */ });
        source.cancel();
      })));
      store.add(source.token.onCancellationRequested(() => {
        IChatToolInvocation.confirmWith(toolInvocation, { type: 0 /* Denied */ });
      }));
      token = source.token;
    }
    const ocPermDecision = dto.context?.sessionResource ? ocToolPermissionDecision(ocSessionScopedConfiguration(this._configurationService, dto.context.sessionResource), toolData, dto.parameters, ocWorkbenchRoots(this._instantiationService)) : void 0;
    let preToolUseHookResult = dto.context?.sessionResource ? ocMergePermissionHookResult(dto.preToolUseResult, ocPermDecision) : dto.preToolUseResult;
    // session-always-allow-20261206: 本对话已「始终允许」的同类操作直接放行；否则把规则键带给确认卡片，卡片上显示「本对话此类始终允许」
    if (dto.context?.sessionResource && preToolUseHookResult?.permissionDecision === "ask") {
      const ocSessionKey = String(dto.context.sessionResource);
      const ocRuleKey = ocSessionAllowRuleKey(toolData, dto.parameters);
      if (ocSessionAllowed(ocSessionKey, ocRuleKey)) preToolUseHookResult = { ...preToolUseHookResult, permissionDecision: "allow", permissionDecisionReason: "AllDe\uff1a\u672c\u5bf9\u8bdd\u5df2\u59cb\u7ec8\u5141\u8bb8\u6b64\u7c7b\u64cd\u4f5c" };
      else if (ocRuleKey) preToolUseHookResult = { ...preToolUseHookResult, ocSessionAllow: { sessionKey: ocSessionKey, ruleKey: ocRuleKey, danger: false } };
    }
    // meow-borrow-20261125 item4: a terminal command the user approved before (.allde/approvals.json, rule still valid) is not asked again /*meow:wbrule*/
    if (dto.context?.sessionResource && (dto.toolId === "allde_run_command" || dto.toolId === "allde_send_command_input") && preToolUseHookResult?.permissionDecision !== "deny" && preToolUseHookResult?.permissionDecision !== "allow") {
      try {
        const ocRule = await Promise.race([this._commandService.executeCommand("allde.approvals.check", { tool: dto.toolId.slice(9), args: dto.parameters }), new Promise((settle) => setTimeout(() => settle(void 0), 1500))]);
        if (ocRule?.allowed === true) preToolUseHookResult = { ...preToolUseHookResult ?? {}, permissionDecision: "allow", permissionDecisionReason: "AllDe\uFF1A\u5DF2\u8BB0\u4F4F\u7684\u5BA1\u6279\u89C4\u5219" };
      } catch {
      }
    }
    if (preToolUseHookResult?.permissionDecision === "deny") {
      const denialResult = this._handlePreToolUseDenial(dto, preToolUseHookResult, toolData, toolInvocation, request2);
      if (pendingToolCallKey) {
        this._pendingToolCalls.delete(pendingToolCallKey);
      }
      return denialResult;
    }
    if (preToolUseHookResult?.updatedInput) {
      const validationError = await this._validateUpdatedInput(dto.toolId, toolData, preToolUseHookResult.updatedInput);
      if (validationError) {
        this._logService.warn(`[LanguageModelToolsService#invokeTool] Tool ${dto.toolId} updatedInput from preToolUse hook failed schema validation: ${validationError}`);
      } else {
        this._logService.debug(`[LanguageModelToolsService#invokeTool] Tool ${dto.toolId} input modified by preToolUse hook`);
        dto.parameters = preToolUseHookResult.updatedInput;
      }
    }
    this._onDidInvokeTool.fire({
      toolId: dto.toolId,
      sessionResource: dto.context?.sessionResource,
      requestId: dto.chatRequestId,
      subagentInvocationId: dto.subAgentInvocationId
    });
    let tool = this._tools.get(dto.toolId);
    if (!tool) {
      throw new Error(`Tool ${dto.toolId} was not contributed`);
    }
    if (!tool.impl) {
      await this._extensionService.activateByEvent(`onLanguageModelTool:${dto.toolId}`);
      tool = this._tools.get(dto.toolId);
      if (!tool?.impl) {
        throw new Error(`Tool ${dto.toolId} does not have an implementation registered.`);
      }
    }
    const hadPendingInvocation = !!toolInvocation;
    if (hadPendingInvocation && pendingToolCallKey) {
      this._pendingToolCalls.delete(pendingToolCallKey);
    }
    let toolResult;
    let prepareTimeWatch;
    let invocationTimeWatch;
    let preparedInvocation;
    let activeTool = tool;
    try {
      if (dto.context) {
        if (!model) {
          throw new Error(`Tool called for unknown chat session`);
        }
        if (!request2) {
          throw new Error(`Tool called for unknown chat request`);
        }
        dto.modelId = request2.modelId;
        dto.userSelectedTools = request2.userSelectedTools && { ...request2.userSelectedTools };
        prepareTimeWatch = StopWatch.create(true);
        preparedInvocation = await this.prepareToolInvocationWithHookResult(tool, dto, preToolUseHookResult, token);
        prepareTimeWatch.stop();
        const { autoConfirmed: resolvedAutoConfirmed, preparedInvocation: updatedPreparedInvocation } = await this.resolveAutoConfirmFromHook(preToolUseHookResult, tool, dto, preparedInvocation, dto.context?.sessionResource);
        preparedInvocation = updatedPreparedInvocation;
        const preResolvedAutoConfirmed = resolvedAutoConfirmed ?? (preToolUseHookResult?.permissionDecision === "ask" ? void 0 : dto.preApproved);
        const autoConfirmed = preResolvedAutoConfirmed;
        if (hadPendingInvocation && toolInvocation) {
          if (toolInvocation.state.get().type === IChatToolInvocation.StateKind.Streaming) {
            toolInvocation.transitionFromStreaming(preparedInvocation, dto.parameters, autoConfirmed);
          } else {
            toolInvocation.updatePreparedInvocation(preparedInvocation, dto.parameters);
          }
        } else {
          toolInvocation = new ChatToolInvocation(preparedInvocation, tool.data, dto.chatStreamToolCallId ?? dto.callId, dto.subAgentInvocationId, dto.parameters);
          if (autoConfirmed) {
            IChatToolInvocation.confirmWith(toolInvocation, autoConfirmed);
          }
          this._chatService.appendProgress(request2, toolInvocation);
        }
        dto.toolSpecificData = toolInvocation?.toolSpecificData;
        if (preparedInvocation?.confirmationMessages?.title) {
          if (!IChatToolInvocation.executionConfirmedOrDenied(toolInvocation) && !autoConfirmed) {
            this.playAccessibilitySignal([toolInvocation], dto.context?.sessionResource);
          }
          const userConfirmed = await IChatToolInvocation.awaitConfirmation(toolInvocation, token);
          this._logToolApprovalTelemetry(tool, dto, userConfirmed);
          if (userConfirmed.type === 0 /* Denied */) {
            throw new CancellationError();
          }
          if (userConfirmed.type === 5 /* Skipped */) {
            toolResult = {
              content: [{
                kind: "text",
                value: "The user rejected this tool call. Do not execute it; respect the rejection and adjust your plan or ask the user."
              }]
            };
            return toolResult;
          }
          if (userConfirmed.type === 4 /* UserAction */ && userConfirmed.selectedButton) {
            dto.selectedCustomButton = userConfirmed.selectedButton;
          }
          if (dto.toolSpecificData?.kind === "input") {
            dto.parameters = dto.toolSpecificData.rawInput;
            dto.toolSpecificData = void 0;
          }
        } else {
          this._logToolApprovalTelemetry(tool, dto, autoConfirmed ?? { type: 1 /* ConfirmationNotNeeded */ });
        }
      } else {
        prepareTimeWatch = StopWatch.create(true);
        preparedInvocation = await this.prepareToolInvocationWithHookResult(tool, dto, preToolUseHookResult, token);
        prepareTimeWatch.stop();
        const { autoConfirmed: fallbackAutoConfirmed, preparedInvocation: updatedPreparedInvocation } = await this.resolveAutoConfirmFromHook(preToolUseHookResult, tool, dto, preparedInvocation, void 0);
        preparedInvocation = updatedPreparedInvocation;
        const autoConfirmed = fallbackAutoConfirmed ?? (preToolUseHookResult?.permissionDecision === "ask" ? void 0 : dto.preApproved);
        if (preparedInvocation?.confirmationMessages?.title && !autoConfirmed) {
          const result = await this._dialogService.confirm({ message: renderAsPlaintext(preparedInvocation.confirmationMessages.title), detail: renderAsPlaintext(preparedInvocation.confirmationMessages.message) });
          if (!result.confirmed) {
            throw new CancellationError();
          }
        }
        dto.toolSpecificData = preparedInvocation?.toolSpecificData;
      }
      if (token.isCancellationRequested) {
        throw new CancellationError();
      }
      invocationTimeWatch = StopWatch.create(true);
      const currentTool = this._tools.get(dto.toolId);
      if (!currentTool) {
        throw new Error(`Tool ${dto.toolId} was not contributed`);
      }
      if (!currentTool.impl) {
        throw new Error(`Tool ${dto.toolId} does not have an implementation registered.`);
      }
      activeTool = currentTool;
      toolResult = await currentTool.impl.invoke(dto, countTokens, {
        report: (step) => {
          toolInvocation?.acceptProgress(step);
        }
      }, token);
      invocationTimeWatch.stop();
      const compressed = this._toolResultCompressor.maybeCompress(activeTool.data.id, dto.parameters, toolResult);
      if (compressed) {
        toolResult = compressed;
      }
      this.ensureToolDetails(dto, toolResult, activeTool.data, toolInvocation);
      const afterExecuteState = await toolInvocation?.didExecuteTool(toolResult, void 0, () => this.shouldAutoConfirmPostExecution(activeTool.data.id, activeTool.data.runsInWorkspace, activeTool.data.source, dto.parameters, dto.context?.sessionResource, dto.chatRequestId, dto.context?.workingDirectory));
      if (toolInvocation && afterExecuteState?.type === IChatToolInvocation.StateKind.WaitingForPostApproval) {
        const postConfirm = await IChatToolInvocation.awaitPostConfirmation(toolInvocation, token);
        if (postConfirm.type === 0 /* Denied */) {
          throw new CancellationError();
        }
        if (postConfirm.type === 5 /* Skipped */) {
          toolResult = {
            content: [{
              kind: "text",
              value: "The tool executed but the user chose not to share the results"
            }]
          };
        }
      }
      this._telemetryService.publicLog2(
        "languageModelToolInvoked",
        {
          result: "success",
          chatSessionId: dto.context?.sessionResource ? chatSessionResourceToId(dto.context.sessionResource) : void 0,
          toolId: activeTool.data.id,
          toolExtensionId: activeTool.data.source.type === "extension" ? activeTool.data.source.extensionId.value : void 0,
          toolSourceKind: activeTool.data.source.type,
          prepareTimeMs: prepareTimeWatch?.elapsed(),
          invocationTimeMs: invocationTimeWatch?.elapsed()
        }
      );
      return toolResult;
    } catch (err) {
      const result = isCancellationError(err) ? "userCancelled" : "error";
      this._telemetryService.publicLog2(
        "languageModelToolInvoked",
        {
          result,
          chatSessionId: dto.context?.sessionResource ? chatSessionResourceToId(dto.context.sessionResource) : void 0,
          toolId: activeTool.data.id,
          toolExtensionId: activeTool.data.source.type === "extension" ? activeTool.data.source.extensionId.value : void 0,
          toolSourceKind: activeTool.data.source.type,
          prepareTimeMs: prepareTimeWatch?.elapsed(),
          invocationTimeMs: invocationTimeWatch?.elapsed()
        }
      );
      if (!isCancellationError(err)) {
        this._logService.error(`[LanguageModelToolsService#invokeTool] Error from tool ${dto.toolId} with parameters ${JSON.stringify(dto.parameters)}:
${toErrorMessage(err, true)}`);
      }
      toolResult ??= { content: [] };
      toolResult.toolResultError = err instanceof Error ? err.message : String(err);
      if (activeTool.data.alwaysDisplayInputOutput) {
        toolResult.toolResultDetails = { input: this.formatToolInput(dto), output: [{ type: "embed", isText: true, value: String(err) }], isError: true };
      }
      throw err;
    } finally {
      toolInvocation?.didExecuteTool(toolResult, true);
      if (store) {
        this.cleanupCallDisposables(requestId, store);
      }
    }
  }
  async prepareToolInvocationWithHookResult(tool, dto, hookResult, token) {
    let forceConfirmationReason;
    if (hookResult?.permissionDecision === "ask") {
      const hookMessage = localize(11732, null, "PreToolUse" /* PreToolUse */);
      forceConfirmationReason = hookResult.permissionDecisionReason ? `${hookMessage}: ${hookResult.permissionDecisionReason}` : hookMessage;
    }
    return this.prepareToolInvocation(tool, dto, forceConfirmationReason, token);
  }
  _logToolApprovalTelemetry(tool, dto, reason) {
    const confirmKindNames = {
      [0 /* Denied */]: "denied",
      [1 /* ConfirmationNotNeeded */]: "confirmationNotNeeded",
      [2 /* Setting */]: "setting",
      [3 /* LmServicePerTool */]: "lmServicePerTool",
      [4 /* UserAction */]: "userAction",
      [5 /* Skipped */]: "skipped"
    };
    const allowedConfirmationNotNeededReasons = /* @__PURE__ */ new Set(["inlineChat"]);
    let confirmationNotNeededReason;
    if (reason.type === 1 /* ConfirmationNotNeeded */ && reason.reason) {
      const raw = typeof reason.reason === "string" ? reason.reason : reason.reason.value;
      confirmationNotNeededReason = allowedConfirmationNotNeededReasons.has(raw) ? raw : "other";
    }
    const terminalData = dto.toolSpecificData?.kind === "terminal" ? dto.toolSpecificData : void 0;
    this._telemetryService.publicLog2(
      "chat.toolApproval",
      {
        confirmKind: confirmKindNames[reason.type],
        requestId: dto.chatRequestId,
        settingId: reason.type === 2 /* Setting */ ? reason.id : void 0,
        lmServiceScope: reason.type === 3 /* LmServicePerTool */ ? reason.scope : void 0,
        customButtonKind: reason.type === 4 /* UserAction */ ? reason.selectedButtonKind : void 0,
        confirmationNotNeededReason,
        sandboxWrapped: terminalData?.commandLine.isSandboxWrapped,
        requestUnsandboxedExecution: terminalData?.requestUnsandboxedExecution,
        chatSessionId: dto.context?.sessionResource ? chatSessionResourceToId(dto.context.sessionResource) : void 0,
        toolId: tool.data.id,
        toolExtensionId: tool.data.source.type === "extension" ? tool.data.source.extensionId.value : void 0,
        toolSourceKind: tool.data.source.type
      }
    );
  }
  /**
   * Determines the auto-confirm decision based on a preToolUse hook result.
   * If the hook returned 'allow', auto-approves. If 'ask', forces confirmation
   * and ensures confirmation messages exist on `preparedInvocation`. Otherwise
   * falls back to normal auto-confirm logic.
   *
   * Returns the possibly-updated preparedInvocation along with the auto-confirm decision,
   * since when the hook returns 'ask' and preparedInvocation was undefined, we create one.
   */
  async resolveAutoConfirmFromHook(hookResult, tool, dto, preparedInvocation, sessionResource) {
    if (hookResult?.permissionDecision === "allow") {
      this._logService.debug(`[LanguageModelToolsService#invokeTool] Tool ${dto.toolId} auto-approved by preToolUse hook`);
      return { autoConfirmed: { type: 1 /* ConfirmationNotNeeded */, reason: localize(11724, null) }, preparedInvocation };
    }
    if (hookResult?.permissionDecision === "ask") {
      this._logService.debug(`[LanguageModelToolsService#invokeTool] Tool ${dto.toolId} requires confirmation (preToolUse hook returned 'ask')`);
      const rawHookReason = String(hookResult.permissionDecisionReason || "").trim();
      const isBoilerplateAsk = !rawHookReason || /^AllDe\s*(?:高风险配置变更|权限模式|权限：|MCP\s*工具权限：)/i.test(rawHookReason);
      const cleanHookNote = isBoilerplateAsk ? "" : rawHookReason;
      if (!preparedInvocation?.confirmationMessages?.title) {
        if (!preparedInvocation) {
          preparedInvocation = {};
        }
        const fullReferenceName = getToolFullReferenceName(tool.data);
        preparedInvocation.confirmationMessages = {
          ...preparedInvocation.confirmationMessages,
          title: localize(11730, null, fullReferenceName),
          message: new MarkdownString(cleanHookNote),
          allowAutoConfirm: false
        };
        preparedInvocation.toolSpecificData = {
          kind: "input",
          rawInput: dto.parameters
        };
      } else {
        const existing = preparedInvocation.confirmationMessages;
        if (preparedInvocation.toolSpecificData?.kind === "terminal") {
          const existingDisclaimerText = existing.disclaimer ? typeof existing.disclaimer === "string" ? existing.disclaimer : existing.disclaimer.value : void 0;
          const combinedDisclaimer = cleanHookNote ? existingDisclaimerText ? `${cleanHookNote}

${existingDisclaimerText}` : cleanHookNote : existingDisclaimerText;
          preparedInvocation.confirmationMessages = {
            ...existing,
            disclaimer: combinedDisclaimer,
            allowAutoConfirm: false
          };
        } else {
          const msgText = typeof existing.message === "string" ? existing.message : existing.message?.value ?? "";
          const nextMsg = cleanHookNote && !msgText.includes(cleanHookNote) ? msgText ? `${cleanHookNote}

${msgText}` : cleanHookNote : msgText;
          preparedInvocation.confirmationMessages = {
            ...existing,
            message: new MarkdownString(nextMsg),
            allowAutoConfirm: false
          };
        }
      }
      if (hookResult.ocSessionAllow) preparedInvocation.confirmationMessages = { ...preparedInvocation.confirmationMessages, ocSessionAllow: hookResult.ocSessionAllow };
      return { autoConfirmed: void 0, preparedInvocation };
    }
    const approveCombination = preparedInvocation?.confirmationMessages?.approveCombination;
    let combination;
    if (approveCombination) {
      combination = {
        label: typeof approveCombination.label === "string" ? approveCombination.label : approveCombination.label.value,
        key: approveCombination.key
      };
    }
    const autoConfirmed = await this.shouldAutoConfirm(tool.data.id, tool.data.runsInWorkspace, tool.data.source, dto.parameters, sessionResource, dto.chatRequestId, combination, dto.context?.workingDirectory);
    return { autoConfirmed, preparedInvocation };
  }
  async prepareToolInvocation(tool, dto, forceConfirmationReason, token) {
    let prepared;
    if (tool.impl.prepareToolInvocation) {
      const preparePromise = tool.impl.prepareToolInvocation({
        parameters: dto.parameters,
        toolCallId: dto.callId,
        chatRequestId: dto.chatRequestId,
        chatSessionResource: dto.context?.sessionResource,
        chatInteractionId: dto.chatInteractionId,
        modelId: dto.modelId,
        forceConfirmationReason,
        workingDirectory: dto.context?.workingDirectory
      }, token);
      const raceResult = await Promise.race([
        timeout(3e3, token).then(() => "timeout"),
        preparePromise
      ]);
      if (raceResult === "timeout" && dto.context) {
        this._onDidPrepareToolCallBecomeUnresponsive.fire({
          sessionResource: dto.context.sessionResource,
          toolData: tool.data
        });
      }
      prepared = await preparePromise;
    }
    const isEligibleForAutoApproval = this.isToolEligibleForAutoApproval(tool.data);
    if (!isEligibleForAutoApproval && !prepared?.confirmationMessages?.title) {
      if (!prepared) {
        prepared = {};
      }
      const fullReferenceName = getToolFullReferenceName(tool.data);
      prepared.confirmationMessages = {
        ...prepared.confirmationMessages,
        title: localize(11722, null),
        message: localize(11721, null, fullReferenceName),
        disclaimer: toolIdsThatCannotBeAutoApproved.has(tool.data.id) ? void 0 : new MarkdownString(localize(11720, null, getToolFullReferenceName(tool.data), createMarkdownCommandLink({ text: "`" + "chat.tools.eligibleForAutoApproval" /* EligibleForAutoApproval */ + "`", id: "workbench.action.openSettings", arguments: ["chat.tools.eligibleForAutoApproval" /* EligibleForAutoApproval */], tooltip: localize(11731, null) }, false)), { isTrusted: true }),
        allowAutoConfirm: false
      };
    }
    if (!isEligibleForAutoApproval && prepared?.confirmationMessages?.title) {
      prepared.confirmationMessages.disclaimer = toolIdsThatCannotBeAutoApproved.has(tool.data.id) ? void 0 : new MarkdownString(localize(11720, null, getToolFullReferenceName(tool.data), createMarkdownCommandLink({ text: "`" + "chat.tools.eligibleForAutoApproval" /* EligibleForAutoApproval */ + "`", id: "workbench.action.openSettings", arguments: ["chat.tools.eligibleForAutoApproval" /* EligibleForAutoApproval */], tooltip: localize(11731, null) }, false)), { isTrusted: true });
    }
    if (prepared?.confirmationMessages?.title) {
      if (prepared.toolSpecificData?.kind !== "terminal" && prepared.confirmationMessages.allowAutoConfirm !== false) {
        prepared.confirmationMessages.allowAutoConfirm = isEligibleForAutoApproval;
      }
      if (!prepared.toolSpecificData && tool.data.alwaysDisplayInputOutput) {
        prepared.toolSpecificData = {
          kind: "input",
          rawInput: dto.parameters
        };
      }
    }
    return prepared;
  }
  beginToolCall(options3) {
    const toolEntry = this._tools.get(options3.toolId);
    if (!toolEntry) {
      return void 0;
    }
    if (!options3.force && !toolEntry.impl?.handleToolStream) {
      return void 0;
    }
    const invocation = ChatToolInvocation.createStreaming({
      toolCallId: options3.toolCallId,
      toolId: options3.toolId,
      toolData: toolEntry.data,
      subagentInvocationId: options3.subagentInvocationId,
      chatRequestId: options3.chatRequestId
    });
    this._pendingToolCalls.set(options3.toolCallId, invocation);
    if (options3.sessionResource) {
      const model = this._chatService.getSession(options3.sessionResource);
      if (model) {
        const request2 = (options3.chatRequestId ? model.getRequests().find((r2) => r2.id === options3.chatRequestId) : void 0) ?? model.getRequests().at(-1);
        if (request2) {
          this._chatService.appendProgress(request2, invocation);
        }
      }
    }
    this._callHandleToolStream(toolEntry, invocation, options3.toolCallId, void 0, CancellationToken.None);
    return invocation;
  }
  async _callHandleToolStream(toolEntry, invocation, toolCallId, rawInput, token) {
    if (!toolEntry.impl?.handleToolStream) {
      return;
    }
    try {
      const result = await toolEntry.impl.handleToolStream({
        toolCallId,
        rawInput,
        chatRequestId: invocation.chatRequestId
      }, token);
      if (result?.invocationMessage) {
        invocation.updateStreamingMessage(result.invocationMessage);
      }
    } catch (error) {
      this._logService.error(`[LanguageModelToolsService#_callHandleToolStream] Error calling handleToolStream for tool ${toolEntry.data.id}:`, error);
    }
  }
  async updateToolStream(toolCallId, partialInput, token) {
    const invocation = this._pendingToolCalls.get(toolCallId);
    if (!invocation) {
      return;
    }
    invocation.updatePartialInput(partialInput);
    const toolEntry = this._tools.get(invocation.toolId);
    if (toolEntry) {
      await this._callHandleToolStream(toolEntry, invocation, toolCallId, partialInput, token);
    }
  }
  playAccessibilitySignal(toolInvocations, chatSessionResource) {
    const pendingInvocations = toolInvocations.filter((inv) => !IChatToolInvocation.executionConfirmedOrDenied(inv));
    if (pendingInvocations.length === 0) {
      return;
    }
    const setting = this._configurationService.getValue(AccessibilitySignal.chatUserActionRequired.settingsKey);
    if (!setting) {
      return;
    }
    const soundEnabled = setting.sound === "on" || setting.sound === "auto" && this._accessibilityService.isScreenReaderOptimized();
    const announcementEnabled = this._accessibilityService.isScreenReaderOptimized() && setting.announcement === "auto";
    if (soundEnabled || announcementEnabled) {
      this._accessibilitySignalService.playSignal(AccessibilitySignal.chatUserActionRequired, { customAlertMessage: this._instantiationService.invokeFunction(getToolConfirmationAlert, pendingInvocations), userGesture: true, modality: !soundEnabled ? "announcement" : void 0 });
    }
  }
  ensureToolDetails(dto, toolResult, toolData, toolInvocation) {
    if (!toolResult.toolResultDetails) {
      const terminalDetails = this.getAllDeTerminalDetails(dto, toolResult);
      if (terminalDetails) {
        toolResult.toolResultDetails = terminalDetails;
        return;
      }
    }
    if (!toolResult.toolResultDetails && (toolData.alwaysDisplayInputOutput || this.toolResultHasImages(toolResult) && !this.toolResultMessageHasImageFileWidgets(toolResult, toolInvocation))) {
      toolResult.toolResultDetails = {
        input: this.formatToolInput(dto),
        output: this.toolResultToIO(toolResult)
      };
    }
  }
  /**
   * AllDe terminal tools (`allde_run_command`, `allde_get_command_output`,
   * `allde_send_command_input`) return the full terminal transcript as plain text.
   * Shape it as structured input/output details so the Chat UI renders a compact,
   * collapsible terminal step: the command as the input block (shell syntax), the captured
   * output as the output block, and a failure state derived from the exit code. Without
   * this the raw transcript would otherwise surface as unstructured text and break the
   * step-list layout.
   */
  getAllDeTerminalDetails(dto, toolResult) {
    if (!isAllDeTerminalTool(dto.toolId)) {
      return void 0;
    }
    const text2 = toolResult.content.map((part) => part.kind === "text" ? part.value : "").join("\n");
    const parameters = dto.parameters;
    const input = dto.toolId === "allde_run_command" ? typeof parameters.command === "string" ? parameters.command : "" : dto.toolId === "allde_send_command_input" ? typeof parameters.input === "string" ? parameters.input : "" : typeof parameters.command_id === "string" ? parameters.command_id : "";
    const output = extractAllDeOutputBlock(text2) ?? text2;
    const exitCode = parseAllDeExitCode(text2);
    return {
      input,
      inputLanguage: "shell",
      output: [{ type: "embed", isText: true, value: output }],
      isError: exitCode !== void 0 && exitCode !== null && exitCode !== 0
    };
  }
  toolResultHasImages(toolResult) {
    return toolResult.content.some((part) => part.kind === "data" && part.value.mimeType?.startsWith("image/"));
  }
  /**
   * Returns true if the tool result message (or falling back to the tool invocation's
   * pastTenseMessage from streaming) contains empty markdown links pointing to image
   * files (the `[](imageUri)` pattern) that will be rendered as file pills by renderFileWidgets.
   */
  toolResultMessageHasImageFileWidgets(toolResult, toolInvocation) {
    const message = toolResult.toolResultMessage ?? toolInvocation?.pastTenseMessage;
    if (!message) {
      return false;
    }
    const value2 = typeof message === "string" ? message : message.value;
    const linkPattern2 = /\[\s*\]\((?<uri>[^)]+)\)/g;
    let match2;
    while ((match2 = linkPattern2.exec(value2)) !== null) {
      try {
        const parsed = URI.parse(match2.groups.uri);
        const mime = getMediaMime(parsed.path);
        if (mime?.startsWith("image/")) {
          return true;
        }
      } catch {
      }
    }
    return false;
  }
  formatToolInput(dto) {
    return JSON.stringify(dto.parameters, void 0, 2);
  }
  toolResultToIO(toolResult) {
    return toolResult.content.map((part) => {
      if (part.kind === "text") {
        return { type: "embed", isText: true, value: part.value };
      } else if (part.kind === "promptTsx") {
        return { type: "embed", isText: true, value: stringifyPromptTsxPart(part) };
      } else if (part.kind === "data") {
        return { type: "embed", value: encodeBase64(part.value.data), mimeType: part.value.mimeType };
      } else {
        assertNever(part);
      }
    });
  }
  getEligibleForAutoApprovalSpecialCase(toolData) {
    if (toolData.id === "vscode_fetchWebPage_internal") {
      return "fetch";
    }
    return void 0;
  }
  isToolEligibleForAutoApproval(toolData) {
    const fullReferenceName = this.getEligibleForAutoApprovalSpecialCase(toolData) ?? getToolFullReferenceName(toolData);
    if (toolData.id === "copilot_fetchWebPage") {
      return true;
    }
    if (toolIdsThatCannotBeAutoApproved.has(toolData.id)) {
      return false;
    }
    const eligibilityConfig = this._configurationService.getValue("chat.tools.eligibleForAutoApproval" /* EligibleForAutoApproval */);
    if (eligibilityConfig && typeof eligibilityConfig === "object" && fullReferenceName) {
      if (Object.prototype.hasOwnProperty.call(eligibilityConfig, fullReferenceName)) {
        return eligibilityConfig[fullReferenceName];
      }
      if (toolData.legacyToolReferenceFullNames) {
        for (const legacyName of toolData.legacyToolReferenceFullNames) {
          if (Object.prototype.hasOwnProperty.call(eligibilityConfig, legacyName)) {
            return eligibilityConfig[legacyName];
          }
          if (legacyName.includes("/")) {
            const trimmedLegacyName = legacyName.split("/").pop();
            if (trimmedLegacyName && Object.prototype.hasOwnProperty.call(eligibilityConfig, trimmedLegacyName)) {
              return eligibilityConfig[trimmedLegacyName];
            }
          }
        }
      }
    }
    return true;
  }
  async shouldAutoConfirm(toolId, runsInWorkspace, source, parameters, chatSessionResource, chatRequestId, combination, workingDirectory) {
    const tool = this._tools.get(toolId);
    if (!tool) {
      return void 0;
    }
    if (!this.isToolEligibleForAutoApproval(tool.data)) {
      return void 0;
    }
    const reason = this._confirmationService.getPreConfirmAction({ toolId, source, parameters, chatSessionResource, workingDirectory, combination });
    if (reason) {
      return reason;
    }
    return void 0;
  }
  async shouldAutoConfirmPostExecution(toolId, runsInWorkspace, source, parameters, chatSessionResource, chatRequestId, workingDirectory) {
    // AllDe: 「权限」按钮允许的工具（自动允许 / 全自动，或单独设为允许）执行后也不再要求确认结果；询问 / 禁止的照常
    if (chatSessionResource && !toolIdsThatCannotBeAutoApproved.has(toolId)) {
      // AllDe p27: 执行后的结果确认只看原权限决策（高风险检查只管执行前）
      const ocDecision = ocToolPermissionDecisionBase(ocSessionScopedConfiguration(this._configurationService, chatSessionResource), this._tools.get(toolId)?.data, parameters);
      if (ocDecision?.decision === "allow") {
        return { type: 1 /* ConfirmationNotNeeded */, reason: ocDecision.reason };
      }
    }
    return this._confirmationService.getPostConfirmAction({ toolId, source, parameters, chatSessionResource, workingDirectory });
  }
  cleanupCallDisposables(requestId, store) {
    if (requestId) {
      const disposables = this._callsByRequestId.get(requestId);
      if (disposables) {
        const index2 = disposables.findIndex((d) => d.store === store);
        if (index2 > -1) {
          disposables.splice(index2, 1);
        }
        if (disposables.length === 0) {
          this._callsByRequestId.delete(requestId);
        }
      }
    }
    store.dispose();
  }
  cancelToolCallsForRequest(requestId) {
    const calls = this._callsByRequestId.get(requestId);
    if (calls) {
      calls.forEach((call) => call.store.dispose());
      this._callsByRequestId.delete(requestId);
    }
    for (const [toolCallId, invocation] of this._pendingToolCalls) {
      if (invocation.chatRequestId === requestId) {
        this._pendingToolCalls.delete(toolCallId);
      }
    }
  }
  static {
    this.githubMCPServerAliases = ["github/github-mcp-server", "io.github.github/github-mcp-server", "github-mcp-server"];
  }
  static {
    this.playwrightMCPServerAliases = ["microsoft/playwright-mcp", "com.microsoft/playwright-mcp"];
  }
  *getToolSetAliases(toolSet, fullReferenceName) {
    if (fullReferenceName !== toolSet.referenceName) {
      yield toolSet.referenceName;
    }
    if (toolSet.legacyFullNames) {
      yield* toolSet.legacyFullNames;
    }
    switch (toolSet.referenceName) {
      case "github":
        for (const alias of LanguageModelToolsService.githubMCPServerAliases) {
          yield alias + "/*";
        }
        break;
      case "playwright":
        for (const alias of LanguageModelToolsService.playwrightMCPServerAliases) {
          yield alias + "/*";
        }
        break;
      case SpecedToolAliases.execute:
        yield "shell";
        break;
      case SpecedToolAliases.agent:
        yield VSCodeToolReference.runSubagent;
        yield "custom-agent";
        break;
    }
  }
  *getToolAliases(toolSet, fullReferenceName) {
    const referenceName = toolSet.toolReferenceName ?? toolSet.displayName;
    if (fullReferenceName !== referenceName && referenceName !== VSCodeToolReference.runSubagent) {
      yield referenceName;
    }
    if (toolSet.legacyToolReferenceFullNames) {
      for (const legacyName of toolSet.legacyToolReferenceFullNames) {
        yield legacyName;
        const lastSlashIndex = legacyName.lastIndexOf("/");
        if (lastSlashIndex !== -1) {
          yield legacyName.substring(lastSlashIndex + 1);
        }
      }
    }
    const slashIndex = fullReferenceName.lastIndexOf("/");
    if (slashIndex !== -1) {
      switch (fullReferenceName.substring(0, slashIndex)) {
        case "github":
          for (const alias of LanguageModelToolsService.githubMCPServerAliases) {
            yield alias + fullReferenceName.substring(slashIndex);
          }
          break;
        case "playwright":
          for (const alias of LanguageModelToolsService.playwrightMCPServerAliases) {
            yield alias + fullReferenceName.substring(slashIndex);
          }
          break;
      }
    }
  }
  /**
   * Create a map that contains all tools and toolsets with their enablement state.
   * @param fullReferenceNames A list of tool or toolset by their full reference names that are enabled.
   * @returns A map of tool or toolset instances to their enablement state.
   */
  toToolAndToolSetEnablementMap(fullReferenceNames, model) {
    const toolOrToolSetNames = new Set(fullReferenceNames);
    const result = /* @__PURE__ */ new Map();
    for (const [tool, fullReferenceName] of this.toolsWithFullReferenceName.get()) {
      if (isToolSet(tool)) {
        const enabled = toolOrToolSetNames.has(fullReferenceName) || Iterable.some(this.getToolSetAliases(tool, fullReferenceName), (name) => toolOrToolSetNames.has(name));
        const scoped = model ? new ToolSetForModel(tool, model) : tool;
        result.set(scoped, enabled);
        if (enabled) {
          for (const memberTool of scoped.getTools()) {
            result.set(memberTool, true);
          }
        }
      } else {
        if (!this.isToolEnabledForModel(tool, model)) {
          continue;
        }
        if (!result.has(tool)) {
          const enabled = toolOrToolSetNames.has(fullReferenceName) || Iterable.some(this.getToolAliases(tool, fullReferenceName), (name) => toolOrToolSetNames.has(name)) || !!tool.legacyToolReferenceFullNames?.some((toolFullName) => {
            const index2 = toolFullName.lastIndexOf("/");
            return index2 !== -1 && toolOrToolSetNames.has(toolFullName.substring(0, index2));
          });
          result.set(tool, enabled);
        }
      }
    }
    for (const toolSet of this._toolSets) {
      if (toolSet.source.type === "user") {
        const enabled = Iterable.every(toolSet.getTools(), (t2) => result.get(t2) === true);
        result.set(toolSet, enabled);
      }
    }
    return ToolAndToolSetEnablementMap.fromMap(result);
  }
  toFullReferenceNames(map) {
    const result = [];
    const toolsCoveredByEnabledToolSet = /* @__PURE__ */ new Set();
    const enabledToolSetIds = /* @__PURE__ */ new Set();
    const enabledToolIds = /* @__PURE__ */ new Set();
    for (const [tool, enabled] of map) {
      if (enabled) {
        if (isToolSet(tool)) {
          enabledToolSetIds.add(tool.id);
        } else {
          enabledToolIds.add(tool.id);
        }
      }
    }
    for (const [tool, fullReferenceName] of this.toolsWithFullReferenceName.get()) {
      if (isToolSet(tool)) {
        if (enabledToolSetIds.has(tool.id)) {
          result.push(fullReferenceName);
          for (const memberTool of tool.getTools()) {
            toolsCoveredByEnabledToolSet.add(memberTool);
          }
        }
      } else {
        if (enabledToolIds.has(tool.id) && !toolsCoveredByEnabledToolSet.has(tool)) {
          result.push(fullReferenceName);
        }
      }
    }
    return result;
  }
  toToolReferences(variableReferences) {
    const toolsOrToolSetByName = /* @__PURE__ */ new Map();
    for (const [tool, fullReferenceName] of this.toolsWithFullReferenceName.get()) {
      toolsOrToolSetByName.set(fullReferenceName, tool);
    }
    const result = [];
    for (const ref of variableReferences) {
      const toolOrToolSet = toolsOrToolSetByName.get(ref.name);
      if (toolOrToolSet) {
        if (isToolSet(toolOrToolSet)) {
          result.push(toToolSetVariableEntry(toolOrToolSet, ref.range));
        } else {
          result.push(toToolVariableEntry(toolOrToolSet, ref.range));
        }
      }
    }
    return result;
  }
  getToolSetsForModel(model, reader) {
    if (!model) {
      return this.toolSets.read(reader);
    }
    return Iterable.map(this.toolSets.read(reader), (ts) => new ToolSetForModel(ts, model, (toolData) => this.isToolEnabledForModel(toolData, model)));
  }
  getToolSet(id2) {
    for (const toolSet of this._toolSets) {
      if (toolSet.id === id2) {
        return toolSet;
      }
    }
    return void 0;
  }
  getToolSetByName(name) {
    for (const toolSet of this._toolSets) {
      if (toolSet.referenceName === name) {
        return toolSet;
      }
    }
    return void 0;
  }
  getSpecedToolSetName(referenceName) {
    if (LanguageModelToolsService.githubMCPServerAliases.includes(referenceName)) {
      return "github";
    }
    if (LanguageModelToolsService.playwrightMCPServerAliases.includes(referenceName)) {
      return "playwright";
    }
    return referenceName;
  }
  createToolSet(source, id2, referenceName, options3) {
    const that = this;
    referenceName = this.getSpecedToolSetName(referenceName);
    const result = new class extends ToolSet {
      dispose() {
        if (that._toolSets.has(result)) {
          this._tools.clear();
          that._toolSets.delete(result);
        }
      }
    }(id2, referenceName, options3?.icon ?? Codicon.tools, source, options3?.description, options3?.detail, options3?.legacyFullNames, options3?.deprecated, options3?.hiddenInToolsPicker, this._contextKeyService);
    this._toolSets.add(result);
    return result;
  }
  *getFullReferenceNames() {
    for (const [, fullReferenceName] of this.toolsWithFullReferenceName.get()) {
      yield fullReferenceName;
    }
  }
  getDeprecatedFullReferenceNames() {
    const result = /* @__PURE__ */ new Map();
    const knownToolSetNames = /* @__PURE__ */ new Set();
    const add = (name, fullReferenceName) => {
      if (name !== fullReferenceName) {
        if (!result.has(name)) {
          result.set(name, /* @__PURE__ */ new Set());
        }
        result.get(name).add(fullReferenceName);
      }
    };
    for (const [tool, _] of this.toolsWithFullReferenceName.get()) {
      if (isToolSet(tool)) {
        knownToolSetNames.add(tool.referenceName);
        if (tool.legacyFullNames) {
          for (const legacyName of tool.legacyFullNames) {
            knownToolSetNames.add(legacyName);
          }
        }
      }
    }
    for (const [tool, fullReferenceName] of this.toolsWithFullReferenceName.get()) {
      if (isToolSet(tool)) {
        for (const alias of this.getToolSetAliases(tool, fullReferenceName)) {
          add(alias, fullReferenceName);
        }
      } else {
        for (const alias of this.getToolAliases(tool, fullReferenceName)) {
          add(alias, fullReferenceName);
        }
        if (tool.legacyToolReferenceFullNames) {
          const slashIndex = fullReferenceName.lastIndexOf("/");
          const toolSetPrefix = slashIndex !== -1 ? fullReferenceName.substring(0, slashIndex + 1) : void 0;
          for (const legacyName of tool.legacyToolReferenceFullNames) {
            if (toolSetPrefix && !legacyName.includes("/")) {
              add(toolSetPrefix + legacyName, fullReferenceName);
            }
            if (legacyName.includes("/")) {
              const toolSetFullName = legacyName.substring(0, legacyName.lastIndexOf("/"));
              if (!knownToolSetNames.has(toolSetFullName)) {
                add(toolSetFullName, fullReferenceName);
              }
            }
          }
        }
      }
    }
    return result;
  }
  getToolByFullReferenceName(fullReferenceName) {
    for (const [tool, toolFullReferenceName] of this.toolsWithFullReferenceName.get()) {
      if (fullReferenceName === toolFullReferenceName) {
        return tool;
      }
      const aliases = isToolSet(tool) ? this.getToolSetAliases(tool, toolFullReferenceName) : this.getToolAliases(tool, toolFullReferenceName);
      if (Iterable.some(aliases, (alias) => fullReferenceName === alias)) {
        return tool;
      }
    }
    return void 0;
  }
  getFullReferenceName(tool, toolSet) {
    for (const [item, toolFullReferenceName] of this.toolsWithFullReferenceName.get()) {
      if (item === tool) {
        return toolFullReferenceName;
      }
    }
    if (isToolSet(tool)) {
      return getToolSetFullReferenceName(tool);
    }
    return getToolFullReferenceName(tool, toolSet);
  }
  getFullReferenceNameMap() {
    const result = /* @__PURE__ */ new Map();
    for (const [item, toolFullReferenceName] of this.toolsWithFullReferenceName.get()) {
      result.set(item, toolFullReferenceName);
    }
    return result;
  }
};

LanguageModelToolsService = __decorateClass([
  __decorateParam(0, IInstantiationService),
  __decorateParam(1, IExtensionService),
  __decorateParam(2, IContextKeyService),
  __decorateParam(3, IChatService),
  __decorateParam(4, IDialogService),
  __decorateParam(5, ITelemetryService),
  __decorateParam(6, ILogService),
  __decorateParam(7, IConfigurationService),
  __decorateParam(8, IAccessibilityService),
  __decorateParam(9, IAccessibilitySignalService),
  __decorateParam(10, IStorageService),
  __decorateParam(11, ILanguageModelToolsConfirmationService),
  __decorateParam(12, ICommandService),
  __decorateParam(13, IChatWidgetService),
  __decorateParam(14, IToolResultCompressor),
], LanguageModelToolsService);

function getToolFullReferenceName(tool, toolSet) {
  const toolName = tool.toolReferenceName ?? tool.displayName;
  if (toolSet) {
    return `${toolSet.referenceName}/${toolName}`;
  } else if (tool.source.type === "extension") {
    return `${tool.source.extensionId.value.toLowerCase()}/${toolName}`;
  }
  return toolName;
}

function getToolSetFullReferenceName(toolSet) {
  if (toolSet.source.type === "mcp") {
    return `${toolSet.referenceName}/*`;
  }
  return toolSet.referenceName;
}
export { isAllDeTerminalTool, extractAllDeOutputBlock, parseAllDeExitCode, getToolFullReferenceName, getToolSetFullReferenceName, jsonSchemaRegistry, toolIdsThatCannotBeAutoApproved, ALLDE_TERMINAL_TOOL_IDS, LanguageModelToolsService };

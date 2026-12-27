// split-0029-step04: 从 runOpenAICompatibleAgent 拆出的工具目录：列出工作区 / 外部工具，按 allowedTools 过滤、裁到 API 上限、
// 按需加入子代理工具（dsh-subagents）、按名字排序，生成 Chat Completions / Codex Responses / Anthropic 三种工具定义和工具相关的系统提示。
// module-0029 原样 re-export 这里的常量，对外接口不变。

import { geminiToolSchema, isGeminiStyleTarget, restoreGeminiArguments } from "./gemini-schema.mjs";
import { CONTEXT_EDIT_TOOL_NAME, contextEditToolDefinition, contextEditInstructions } from "./agent-context-edit.mjs"; // ctxedit-20261210:import
import { WEB_SEARCH_TOOL_NAME, WEB_FETCH_TOOL_NAME, webSearchToolDefinition, webFetchToolDefinition, webToolsInstructions } from "./agent-web-tools.mjs"; // dsh-web-tools
import { ocSlimToolList } from "./oc-tool-slim.mjs"; // cache-all-20261214: slim native Chat tool definitions
var MAX_API_TOOLS = 128;

// tool-defer-step01: 工具多时只发核心工具的完整定义，其余只在 tool_search 的说明里列名字，
// 模型用 tool_search（或直接按名字调用）时才把定义加进后续请求。参照 dsh/Claude 的 defer_loading + tool_search，
// 但在客户端完成，不依赖供应商支持。input2.deferTools === false 关闭；工具数不超过 DEFER_TOOLS_MIN 时不延迟。
var DEFER_TOOLS_MIN = 24;
var TOOL_SEARCH_TOOL_NAME = "tool_search";
var CORE_TOOL_NAMES = /* @__PURE__ */ new Set([
  "list_directory", "find_files", "search_files", "read_files", "read_image", "apply_patch", "write_files",
  "run_command", "get_command_output", "send_command_input", "cancel_command", "list_commands", "wait",
  "get_diagnostics", "lsp", "subagent", "subagent_fork", "send_message", "list_agents", "wait_agent", "interrupt_agent", "list_subagent_models", "set_todos", "web_fetch", "web_search",
  // present-files: 交付产物的工具必须带完整定义发给模型，否则模型只看到 tool_search 里的名字，几乎不会用
  "present_files",
  // cache-all-20261218: 将高频批处理/提问/技能/看图/交接工具纳入固定核心集，避免对话中途调 tool_search 改动 tools 前缀击穿上游 KV 缓存
  // send_notification 与 report_progress 保持按需延迟加载：前者避免无故弹窗打扰，后者避免 AI 对无关步骤滥用进度条（仅在下载、加载资源或可计数批处理等确有实际进度时按需加载；run_command 终端进度由 AllDe 自动解析）
  "bridge_batch", "ask_user", "bridge_ask_user", "list_skills", "skill", "see_now", "handoff",
  "allde_control", "allde_ai_chat"
]);
var LIGHTWEIGHT_DEFERRED_CORE_NAMES = /* @__PURE__ */ new Set([
  "apply_patch", "write_files", "present_files", "get_diagnostics", "lsp",
  "get_command_output", "send_command_input", "cancel_command", "list_commands",
  "bridge_batch", "handoff", "set_todos", "list_skills", "skill"
]);
// tool_search 支持中英文能力关键词和 desktop_* 前缀，用户消息明显要用某类能力（看屏幕、操作桌面、记忆、协作、工作流…）时本轮直接加载并提示一句。
// 组按顺序匹配，第一个命中的生效（screen 在 desktop 前面）；intent 只放意思明确的词，避免普通开发消息误触发。
var OC_TOOL_GROUPS = [
  { id: "files", label: "Read & search files 读取/查找文件", test: /^(?:list_directory|find_files|search_files|read_files|read_image|lsp|get_diagnostics)$/, keywords: ["file", "files", "read", "grep", "symbol", "diagnostic", "image", "文件", "读取", "查找", "目录", "符号", "诊断", "图片"] },
  { id: "edit", label: "Edit files 修改文件", test: /^(?:apply_patch|write_files?)$/, keywords: ["edit", "patch", "write", "修改", "编辑", "写入", "改文件", "新建文件"] },
  { id: "terminal", label: "Terminal commands 终端命令", test: /^(?:run_command|get_command_output|send_command_input|cancel_command|list_commands|wait)$/, keywords: ["command", "terminal", "shell", "bash", "build", "install", "download", "终端", "命令", "执行", "构建", "安装", "下载"] },
  { id: "screen", label: "See the screen, windows & visual guide 看屏幕/窗口/视觉引导", test: /^(?:see_now|desktop_(?:see|inspect|guide|prompt|wait))$/, keywords: ["screen", "screenshot", "window", "windows", "ocr", "video", "camera", "guide", "highlight", "overlay", "annotate", "prompt", "confirm", "skydive", "屏幕", "截图", "截屏", "窗口", "界面", "画面", "录屏", "视频", "摄像头", "看电脑", "高亮", "标注", "引导", "箭头", "确认浮窗", "教我点"], intent: /屏幕|截图|截屏|录屏|摄像头|界面(?:上|效果|里)|(?:窗口|画面|桌面)(?:里|上)?(?:显示|有|是|开着)|看(?:一下|下|看)?(?:我的?)?(?:电脑|桌面|屏幕|窗口)|看得到(?:吗|么)|高亮|标注|圈出来|指给我看|教我点|screenshot|on (?:my|the) screen|\bskydive\b/i },
  { id: "desktop", label: "Control the desktop 操作桌面（Skydive 复合动作/UIA/键鼠/应用）", test: /^desktop_/, keywords: ["click", "type", "keyboard", "mouse", "shortcut", "hotkey", "scroll", "drag", "clipboard", "launch", "skydive", "点击", "鼠标", "键盘", "输入", "快捷键", "滚动", "拖动", "剪贴板", "打开应用", "控制电脑", "操作电脑"], intent: /鼠标|键盘|快捷键|拖动|剪贴板|帮我点|点一下|按一下|点击|单击|双击|右键|点(?:这个|那个|这里|那里|左上|右上|左下|右下|按钮|图标|链接|菜单|标签|首页|播放|暂停|发送|搜索)|(?:打开|启动|切到|切换到|最小化|最大化|关闭|关掉)(?:一下)?(?:软件|应用|程序|窗口|浏览器|微信|qq|设置|记事本|资源管理器|任务管理器|音乐|b站|抖音|钉钉|飞书|steam|chrome|edge)|(?:操作|控制|操控)[^\n，。！？]{0,8}(?:电脑|桌面|屏幕|窗口|鼠标|键盘)|(?:电脑|桌面)(?:操作|控制|操控)|用电脑帮我|替我(?:点|按|打开|操作|控制)|实时画面|\b(?:click|control) (?:on |my |the )?(?:pc|computer|desktop|screen|button|window)\b|\bskydive\b/i },
  { id: "web", label: "Web search & pages 联网搜索/网页", test: /^(?:web_fetch|web_search)$/, keywords: ["web", "url", "http", "website", "page", "online", "internet", "search", "news", "latest", "docs", "联网", "网页", "网站", "上网", "官网", "搜索", "最新", "新闻", "文档", "天气", "价格"], intent: /https?:\/\/|联网|上网|网页|官网|百科|搜一下|搜一搜|搜索一下|查一下|查一查|百度|谷歌|必应|最新(?:消息|动态|版本|进展|新闻|价格|报价|政策|排行|榜单)|最近(?:发生|出|发布|上线|更新)|(?:今天|今日|昨天|明天|今年|目前|实时)(?:的)?(?:天气|新闻|热搜|股价|汇率|行情|金价|油价|比分|赛程|价格|报价)|(?:多少钱|报价|价格|发售|发布了|新版本|更新日志|官方文档|测评|评测)|\b(?:latest|recent|today'?s?|current|breaking)\s+(?:news|version|release|price|pricing|weather|update|docs?)\b|\b(?:release notes|changelog|official docs?)\b|\b202[5-9]\b/i },
  { id: "deliver", label: "Deliver result files 交付结果文件", test: /^present_files?$/, keywords: ["present", "deliver", "artifact", "交付", "结果文件", "产物"] },
  { id: "tasks", label: "Task card & progress 任务卡/进度", test: /^(?:set_todos|update_plan|report_progress|progress_widget|bridge_(?:create|update|claim|checkpoint|resume|review|integrate)_task|bridge_read_task_result|bridge_get_execution)$/, keywords: ["task", "todo", "plan", "progress", "任务", "任务卡", "进度", "计划", "待办"] },
  { id: "memory", label: "Memory & handoff 记忆/交接", test: /^(?:handoff|bridge_memory_\w+|bridge_search_sessions)$/, keywords: ["memory", "remember", "recall", "handoff", "note", "history", "session", "记忆", "记住", "回忆", "交接", "笔记", "历史"], intent: /记住|记下来|记忆|回忆|上次(?:说|做|聊)|之前(?:说|做|聊)过|交接|remember (?:this|that)|\brecall\b/i },
  { id: "ask", label: "Ask the user 向用户提问", test: /^(?:ask_user|bridge_ask_user|vscode_askQuestions)$/, keywords: ["ask", "question", "confirm", "choice", "提问", "询问", "确认", "选项"] },
  { id: "notify", label: "Windows notifications 发送 Windows 系统提示", test: /^send_notification$/, keywords: ["notify", "notification", "toast", "alert", "remind", "windows", "提示", "通知", "提醒", "弹窗", "桌面通知", "系统提示"], intent: /通知我|提醒我|提示我|发(?:个|一条)?(?:系统|桌面|windows)?(?:通知|提示|提醒)|windows\s*(?:toast|notification|提示|通知)/i },
  { id: "subagents", label: "Subagents 子代理", test: /^(?:subagent|subagent_fork|send_message|list_agents|wait_agent|interrupt_agent|list_subagent_models)$/, keywords: ["subagent", "agent", "parallel", "fork", "子代理", "子代理", "并行"], intent: /子代理|子代理|\bsubagents?\b/i },
  { id: "collab", label: "Collaboration, team & messages 协作/团队/消息", test: /^bridge_(?:\w*collaboration|\w*team|\w*employees?|send_message|list_messages|wait_messages|ack_message|delegate_task|read_artifact)$/, keywords: ["collaboration", "team", "employee", "member", "message", "delegate", "协作", "团队", "员工", "成员", "消息", "委派"], intent: /协作|团队|员工|委派|分派给|collaborat/i },
  { id: "rules", label: "Rules & tool gates 规则/权限", test: /^bridge_(?:get_effective_rules|acknowledge_rules|get_tool_gates)$/, keywords: ["rule", "rules", "gate", "permission", "规则", "权限"] },
  { id: "work", label: "Work items 工作项", test: /^work_\w+$/, keywords: ["work", "item", "issue", "ticket", "工作项", "工单"], intent: /工作项|工单/ },
  { id: "workflow", label: "Workflows & automations 工作流/自动化", test: /^(?:workflow|automation)_\w+$/, keywords: ["workflow", "automation", "schedule", "cron", "工作流", "自动化", "定时", "计划任务", "流程"], intent: /工作流|自动化|定时(?:任务|运行|执行)|计划任务|每(?:天|小时|周)(?:自动|定时)|\b(?:workflow|automation)s?\b/i },
  { id: "skills", label: "Skills 技能", test: /^(?:skill|list_skills)$/, keywords: ["skill", "skills", "技能"], intent: /技能|\bskills?\b/i },
  { id: "allde_self", label: "AllDe self-control & cross-AI bus 修改 AllDe 配置（规则/人设/设置/软件）与跨会话 AI 对话", test: /^(?:allde_control|allde_ai_chat)$/, keywords: ["allde", "control", "config", "setting", "persona", "rule", "floatball", "blueprint", "software", "winget", "peer", "ai_chat", "规则", "人设", "设置", "配置", "软件", "环境依赖", "悬浮球", "蓝图", "跨对话", "其他ai", "新建对话"], intent: /修改(?:规则|人设|设置|配置)|(?:新增|添加|删除|切换)(?:规则|人设)|规则中心|人设库|(?:安装|检测|升级|更新|卸载)(?:一下)?(?:本地)?软件|winget|和(?:其他|别的|另一个|悬浮球|蓝图|协作).*?(?:ai|对话|聊聊|沟通)|新建(?:一个)?对话|allde_control|allde_ai_chat/i },
  { id: "mcp", label: "MCP servers & batching MCP/批量调用", test: /^(?:configure_mcp|bridge_batch)$/, keywords: ["mcp", "server", "batch", "批量", "服务器"] }
];
var OC_OTHER_TOOL_GROUP = { id: "other", label: "Other tools 其他工具", keywords: [] };
var ocMcpToolGroups = /* @__PURE__ */ new Map();
function ocToolGroupOf(name) {
  const bare = String(name || "").replace(/^host:/, "");
  for (const group of OC_TOOL_GROUPS) if (group.test.test(bare)) return group;
  const server = /^mcp__(.+?)__/.exec(bare)?.[1];
  if (!server) return OC_OTHER_TOOL_GROUP;
  let group = ocMcpToolGroups.get(server);
  if (!group) {
    group = { id: `mcp:${server}`, label: `MCP ${server}`, keywords: [server.toLowerCase()] };
    ocMcpToolGroups.set(server, group);
  }
  return group;
}
function ocGroupTools(tools) {
  const byGroup = /* @__PURE__ */ new Map();
  for (const tool of tools) {
    const group = ocToolGroupOf(tool.name);
    if (!byGroup.has(group)) byGroup.set(group, []);
    byGroup.get(group).push(tool);
  }
  return [...OC_TOOL_GROUPS, ...ocMcpToolGroups.values(), OC_OTHER_TOOL_GROUP].filter((group) => byGroup.has(group)).map((group) => ({ group, tools: byGroup.get(group) }));
}
function ocGroupedToolNames(tools) {
  return ocGroupTools(tools).map(({ group, tools: list }) => `${group.label}: ${list.map((tool) => tool.name).join(", ")}`).join("; ");
}
// 查询词命中某组的能力关键词（中文按词包含，英文至少 3 个字母，避免 "ui" 之类误命中 "build"）
function ocGroupKeywordHit(group, term) {
  if (!group || !term || term.length < 2) return false;
  if (group.id === term) return true;
  const cjk = (s) => /[\u4e00-\u9fff]/.test(s);
  return (group.keywords || []).some((kw) => (cjk(kw) ? kw.length >= 2 : kw.length >= 3) && term.includes(kw) || (cjk(term) || term.length >= 3) && kw.includes(term));
}
function ocToolScore(tool, terms) {
  const name = tool.name.toLowerCase();
  const text = String(tool.description ?? "").toLowerCase();
  const group = ocToolGroupOf(tool.name);
  let score = 0;
  for (const term of terms) score += (name.includes(term) ? 3 : 0) + (text.includes(term) ? 1 : 0) + (ocGroupKeywordHit(group, term) ? 2 : 0);
  return score;
}
// 工具说明的第一句（去掉统一的任务规划前缀和文件范围后缀），用作工具地图里的一句话用途
function ocToolGist(tool, max) {
  const d = String(tool?.description ?? "").replace(/^(?:Task planning comes first|On-demand task cards)[\s\S]*?(?:this card|path checks)\.\s*/, "").replace(/\s*For this native Chat turn, file operations are confined to:[\s\S]*$/, "").replace(/\s+/g, " ").trim();
  if (!d || !max) return "";
  const first = /^[\s\S]+?(?:[。！？；]|[.!?;](?=\s|$))/.exec(d);
  let s = (first ? first[0] : d).trim();
  if (s.length > max) s = `${s.slice(0, max - 1).trimEnd()}…`;
  return s;
}
function ocToolMapLines(tools, deferredNames, gistMax) {
  const lines = [];
  for (const { group, tools: list } of ocGroupTools(tools)) {
    const ready = list.filter((tool) => !deferredNames.has(tool.name)).map((tool) => tool.name);
    lines.push(`[${group.label}]${ready.length ? ` ${ready.join(", ")}` : ""}`);
    for (const tool of list) {
      if (!deferredNames.has(tool.name)) continue;
      const gist = ocToolGist(tool, gistMax);
      lines.push(`*${tool.name}${gist ? ` — ${gist}` : ""}`);
    }
  }
  return lines;
}
function toolSearchDefinition(deferredTools) {
  return {
    name: TOOL_SEARCH_TOOL_NAME,
    description: `Load parameter schemas for deferred tools listed in \`<tool_map>\`. Pass \`names\` (exact names or prefix wildcard like \`desktop_*\`) or \`query\` (English/Chinese keywords like \`screenshot\`/\`截图\`, \`memory\`/\`记忆\`, \`workflow\`/\`工作流\`). Deferred tools by group: ${ocGroupedToolNames(deferredTools)}`,
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, description: "Exact tool names or prefix wildcard (e.g. `desktop_*`)." },
        query: { type: "string", description: "English or Chinese capability keywords." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "Max tools to load for `query` (default 5)." }
      }
    }
  };
}

// dsh-subagents: 子代理工具与 DeepSeek Harness（packages/subagent/tool-subagent、tool-subagent-control）一致：
// subagent / subagent_fork 启动后立即返回名字，子代理独立运行，结束时运行时自动把完成通知（含最终回答）送回；
// send_message 引导运行中的或继续已结束的子代理，list_agents 列出子代理树，wait_agent 等待消息，interrupt_agent 中断；
// 「允许 Agent 为子代理选择模型」开启时多出 provider/model/reasoning_effort 参数和 list_subagent_models。
var SUBAGENT_TOOL_NAME = "subagent";
var SUBAGENT_FORK_TOOL_NAME = "subagent_fork";
var SEND_MESSAGE_TOOL_NAME = "send_message";
var LIST_AGENTS_TOOL_NAME = "list_agents";
var WAIT_AGENT_TOOL_NAME = "wait_agent";
var INTERRUPT_AGENT_TOOL_NAME = "interrupt_agent";
var LIST_SUBAGENT_MODELS_TOOL_NAME = "list_subagent_models";
var SUBAGENT_TOOL_NAMES = /* @__PURE__ */ new Set([SUBAGENT_TOOL_NAME, SUBAGENT_FORK_TOOL_NAME, SEND_MESSAGE_TOOL_NAME, LIST_AGENTS_TOOL_NAME, WAIT_AGENT_TOOL_NAME, INTERRUPT_AGENT_TOOL_NAME, LIST_SUBAGENT_MODELS_TOOL_NAME]);
// 旧版只读子代理用的工具清单（保留导出，旧检查点/测试引用）
var SUBAGENT_READ_TOOLS = ["list_directory", "find_files", "search_files", "read_files", "read_image", "lsp", "get_diagnostics"];
var SUBAGENT_INSTRUCTIONS = "You are an autonomous subagent executing one delegated task in an isolated context (your intermediate steps are hidden from the user; your final answer is returned to the parent agent). Rules: (1) Stay strictly within your delegated scope—if assigned read-only research/review, never modify files or state; if assigned edits, modify only the delegated files and never run `git commit`, `git stash`, `git reset`, or `git checkout` in a shared worktree unless explicitly instructed. (2) Batch parallel reads/searches efficiently. (3) Return a self-contained, factual answer citing exact `file:line` locations, changes made, and verification results without restating the prompt. (4) Never send OS/desktop notifications.";
var SUBAGENT_STARTED_SUFFIX = " Starts an independent background subagent and returns its name immediately; completion notice (with final answer) arrives automatically when done. Use `send_message` to steer or continue it.";
var SUBAGENT_NAME_PARAM = { type: "string", description: "Optional short name for the subagent, unique among the subagents you create: lower-case letters, digits, and hyphens, starting with a letter, at most 32 characters; lead is reserved for the root agent. Omitted names default to agent-1, agent-2, and so on." };
var SUBAGENT_DESCRIPTION_PARAM = { type: "string", description: "A short (3-5 word) description of the delegated task, for display. Use the language of the user's current request." };
var SUBAGENT_TOOL = {
  name: SUBAGENT_TOOL_NAME,
  description: "Delegate a self-contained task to a subagent (a separate agent that works in its own context) to offload focused, independent work \u2014 research, a scoped implementation, an analysis \u2014 so it does not consume this conversation's context. The subagent returns its result, not its intermediate steps." + SUBAGENT_STARTED_SUFFIX,
  inputSchema: {
    type: "object",
    properties: {
      description: SUBAGENT_DESCRIPTION_PARAM,
      name: SUBAGENT_NAME_PARAM,
      prompt: { type: "string", description: "The complete, self-contained task for the subagent. It does not share this conversation's context, so include everything it needs." }
    },
    required: ["description", "prompt"]
  }
};
var SUBAGENT_FORK_TOOL = {
  name: SUBAGENT_FORK_TOOL_NAME,
  description: "Delegate a task to a subagent that inherits this conversation: a child agent seeded with all completed turns so far (it does not see the current in-flight turn). Use this when the subtask builds on this conversation's context \u2014 a follow-up analysis, a review, a continuation \u2014 without consuming this conversation's context for the work itself. You receive its result, not its intermediate steps." + SUBAGENT_STARTED_SUFFIX,
  inputSchema: {
    type: "object",
    properties: {
      description: SUBAGENT_DESCRIPTION_PARAM,
      name: SUBAGENT_NAME_PARAM,
      prompt: { type: "string", description: "The task for the subagent. It already sees this conversation's completed turns, so build on them freely and state only what is new." }
    },
    required: ["description", "prompt"]
  }
};
var SEND_MESSAGE_TOOL = {
  name: SEND_MESSAGE_TOOL_NAME,
  description: "Send a message to an agent. A working agent receives it at its next step; an idle agent starts a new turn with it. Returns delivery confirmation.",
  inputSchema: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The name of another agent in your subagent tree, as shown by list_agents." },
      message: { type: "string", description: "The message to deliver to the agent." }
    },
    required: ["agent", "message"]
  }
};
var LIST_AGENTS_TOOL = {
  name: LIST_AGENTS_TOOL_NAME,
  description: "List your entire subagent tree: the root agent and all reachable continuable descendants, including yourself. Rows carry names, descriptions, and status. A descendant's name is its path from the root, such as reviewer/checker. You can message any other agent in the subagent tree. running means it is working; inactive means no turn is executing; it does not indicate task completion, success, or failure. While you remain active, you will be notified when a direct child finishes; there is no need to keep checking its status. Use send_message to continue the conversation.",
  inputSchema: { type: "object", properties: {} }
};
var WAIT_AGENT_TOOL = {
  name: WAIT_AGENT_TOOL_NAME,
  description: "Wait for input at your next step, including agent messages, completion notifications, and user steering. Returns immediately if new input is pending. `timedOut: false` means new input is pending. Pending input is delivered to the model after code execution finishes.",
  inputSchema: {
    type: "object",
    properties: {
      timeout_ms: { type: "integer", description: "Wait duration in milliseconds, from 10000 through 3600000. Defaults to 30000." }
    }
  }
};
var INTERRUPT_AGENT_TOOL = {
  name: INTERRUPT_AGENT_TOOL_NAME,
  description: "Ask a subagent to stop its current work. This call returns without waiting for it to stop. You can continue a local subagent's conversation later with send_message. Subagents it started will keep running.",
  inputSchema: {
    type: "object",
    properties: {
      agent: { type: "string", description: "The name of an agent created under you: your direct child or a deeper descendant." }
    },
    required: ["agent"]
  }
};
var LIST_SUBAGENT_MODELS_TOOL = {
  name: LIST_SUBAGENT_MODELS_TOOL_NAME,
  description: "Inspect the routes available for explicit subagent model selection. No arguments: authorized providers. `provider`: that provider's authorized models. `provider` + `model`: that model and its reasoning efforts.",
  inputSchema: {
    type: "object",
    properties: {
      provider: { type: "string", description: "Provider id from the no-argument listing." },
      model: { type: "string", description: "Exact model id; requires provider." }
    }
  }
};
// dsh 默认 maxDepth=1（只有主 Agent 能创建子代理）；对话「子代理」选项可改
function subagentMaxDepthOf(input2) {
  return Number.isSafeInteger(input2.subagentMaxDepth) && input2.subagentMaxDepth >= 0 ? input2.subagentMaxDepth : 1;
}
function subagentModelChoicesOf(input2) {
  return Array.isArray(input2.subagentModelChoices) ? input2.subagentModelChoices.filter((choice) => choice && typeof choice.provider === "string" && typeof choice.model === "string") : [];
}
// subagent-window-20261218: 子代理窗口里配置的条目（module-0014 parseSubagentProfiles）
function subagentProfilesOf(input2, kind) {
  return Array.isArray(input2.subagentProfiles) ? input2.subagentProfiles.filter((p) => p && p.kind === kind && typeof p.name === "string") : [];
}
// 这个 agent 可以派出的已配置子代理：「跟随 (follow)」模式只用通用子代理，不暴露自定义子代理；其余模式主代理看到全部，子代理按 canCall 限定
function callableAgentProfilesOf(input2) {
  if (input2.subagentModelMode === "follow") return [];
  const all = subagentProfilesOf(input2, "agent");
  if (!Array.isArray(input2.subagentProfileScope)) return all;
  const scope = new Set(input2.subagentProfileScope);
  return all.filter((p) => scope.has(p.name));
}
function ocProfileToolSummary(p) {
  if (p?.toolsMode !== "custom" || !Array.isArray(p.tools) || !p.tools.length) return "";
  const hasDesktop = p.tools.some((t) => t.startsWith("desktop_"));
  const preview = p.tools.slice(0, 8).join(", ") + (p.tools.length > 8 ? `, +${p.tools.length - 8}` : "");
  return hasDesktop ? ` [specialist desktop tools: ${preview}]` : ` [tools: ${preview}]`;
}
function subagentProfileParam(profiles, customOnly) {
  const hint = customOnly
    ? "Required in 'custom_only' mode: choose the enabled configured subagent for this task. Its configured model, prompt and tools will be used."
    : "Optional configured specialist subagent (runs with its own configured model, prompt and tools). Prefer passing `agent` when the task matches one; omit `agent` for a general-purpose subagent.";
  return { agent: { type: "string", enum: profiles.map((p) => p.name), description: `${hint} Available: ${profiles.map((p) => `${p.name} — ${String(p.description || "").replace(/\s+/g, " ").slice(0, 220)}${ocProfileToolSummary(p)}`).join("; ")}` } };
}
// 模型工具（kind=tool）：注册成主模型可直接调用的工具，名字 / 描述就是配置里的
// dsh-web-tools: 搜索类模型工具若所选模型不可用，按「设为无」处理（不暴露失效工具，自动回退到内置 web_search）
const OC_IMAGE_INPUT_ACTIONS = new Set(["image", "edit_image", "enhance", "vision", "ocr", "video"]);
function profileToolDefinitions(input2) {
  return subagentProfilesOf(input2, "tool").filter((p) => !(p.toolKind === "search" && p.modelUnavailable)).map((p) => ({
    name: p.name,
    description: `${p.displayName || p.name} · ${p.toolLabel || p.toolKind}: ${p.description || ""}`.replace(/\s+/g, " ").slice(0, 4e3),
    alwaysLoad: true,
    ocProfileTool: true,
    ocToolKind: p.toolKind,
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string", description: p.toolKind === "image" ? "What to draw: a complete, self-contained image description." : p.toolKind === "search" ? "What to search for and what the answer should contain." : "The complete, self-contained request for this tool." },
        ...OC_IMAGE_INPUT_ACTIONS.has(p.toolKind) ? {
          images: { type: "array", items: { type: "string" }, description: "Reference image paths within the permitted scope." },
          use_attached_images: { type: "boolean", description: "Use the current user's pasted images if requested as input." }
        } : {}
      },
      required: ["prompt"]
    }
  }));
}
// 本 agent 能拿到哪些子代理工具：能创建（深度未到上限）时全套；作为子代理但已到深度上限时只有 send_message / list_agents / wait_agent（可以给 lead 发消息）
function subagentToolsFor(input2) {
  if (input2.subagents === false) return [];
  const depth = input2.subagentDepth ?? 0;
  const canSpawn = depth < subagentMaxDepthOf(input2);
  const out = [];
  if (canSpawn) {
    const choices = subagentModelChoicesOf(input2);
    const profiles = callableAgentProfilesOf(input2);
    const customOnly = input2.subagentModelMode === "custom_only";
    const withProfiles = (tool) => profiles.length ? {
      ...tool,
      inputSchema: {
        ...tool.inputSchema,
        properties: { ...tool.inputSchema.properties, ...subagentProfileParam(profiles, customOnly) },
        required: customOnly ? [...tool.inputSchema.required, "agent"] : tool.inputSchema.required
      }
    } : customOnly ? {
      ...tool,
      inputSchema: {
        ...tool.inputSchema,
        properties: { ...tool.inputSchema.properties, agent: { type: "string", description: "Subagent mode is 'custom_only', but no custom subagents are currently enabled in the Subagents window." } }
      }
    } : tool;
    if (choices.length) {
      const defaultRoute = input2.subagentModel ? `${input2.subagentModel.label || input2.subagentModel.model} (the model the user chose for subagents)` : "the parent agent's model";
      const routeParams = {
        provider: { type: "string", description: `LLM provider id for the subagent; requires \`model\`. Set only when the task needs a different model; omit \`provider\`, \`model\`, and \`reasoning_effort\` to run the subagent on ${defaultRoute}. Call \`list_subagent_models\` to see the routes you may select.` },
        model: { type: "string", description: "Model id within that provider; requires `provider`." },
        reasoning_effort: { type: "string", description: "Reasoning effort id; requires `provider` and `model`. Omit to use that model's default effort." }
      };
      out.push(withProfiles({ ...SUBAGENT_TOOL, inputSchema: { ...SUBAGENT_TOOL.inputSchema, properties: { ...SUBAGENT_TOOL.inputSchema.properties, ...routeParams } } }));
      out.push(withProfiles({ ...SUBAGENT_FORK_TOOL, inputSchema: { ...SUBAGENT_FORK_TOOL.inputSchema, properties: { ...SUBAGENT_FORK_TOOL.inputSchema.properties, ...routeParams } } }));
      out.push(LIST_SUBAGENT_MODELS_TOOL);
    } else {
      out.push(withProfiles(SUBAGENT_TOOL), withProfiles(SUBAGENT_FORK_TOOL));
    }
    out.push(INTERRUPT_AGENT_TOOL);
  }
  if (canSpawn || depth > 0) out.push(SEND_MESSAGE_TOOL, LIST_AGENTS_TOOL, WAIT_AGENT_TOOL);
  return out;
}

import { HISTORY_TOOL, canReadHistory, historyToolDefinition } from './agent-history-read.mjs';
import { GOAL_TOOL, canManageGoal, goalToolDefinition } from './agent-chat-goal.mjs';

async function buildAgentToolCatalog(input2, client, fileToolRequestOptions) {
  // collab-on-chat-engine: externalToolsOnly 时不列 agent-host 自带的工作区工具，同名工具全部由扩展（协作执行器）执行
  const listed = client && input2.externalToolsOnly !== true ? await client.listTools(fileToolRequestOptions) : { tools: [] };
  const workspaceTools = [];
  const workspaceToolNames = /* @__PURE__ */ new Set();
  for (const tool of listed.tools) {
    if (!tool.name || workspaceToolNames.has(tool.name)) continue;
    workspaceToolNames.add(tool.name);
    // cache-all-20261214: Folder scope already lives in <runtime_context>; repeating it on every file tool wastes tokens and breaks tool-prefix cache on folder switch.
    workspaceTools.push({
      name: tool.name,
      description: tool.description ?? "",
      inputSchema: tool.inputSchema
    });
  }
  const externalTools = [];
  const externalToolNames = /* @__PURE__ */ new Set();
  for (const tool of input2.externalTools ?? []) {
    if (!tool.name || workspaceToolNames.has(tool.name) || externalToolNames.has(tool.name)) continue;
    externalToolNames.add(tool.name);
    externalTools.push(tool);
  }
  const isSubagentRun = Boolean(input2.subagentNode || input2.subagentSession || input2.subagentToolPolicy);
  const allTools = [...workspaceTools, ...externalTools];
  const allowedToolNames = input2.allowedTools === void 0 ? void 0 : new Set(input2.allowedTools);
  const availableTools = (allowedToolNames ? allTools.filter((tool) => allowedToolNames.has(tool.name)) : allTools).filter((tool) => !(isSubagentRun && tool.name === "send_notification"));
  if (canManageGoal(input2)) {
    for (let i = availableTools.length - 1; i >= 0; i--) {
      if (availableTools[i].name === GOAL_TOOL) availableTools.splice(i, 1);
    }
    externalToolNames.delete(GOAL_TOOL);
    availableTools.unshift(goalToolDefinition());
  }
  // Reserve the local name only in native chats. Do not advertise an external
  // same-name tool as a source of this conversation's history.
  if (canReadHistory(input2)) {
    const other = availableTools.findIndex(t => t.name === HISTORY_TOOL);
    if (other >= 0) availableTools.splice(other, 1);
    externalToolNames.delete(HISTORY_TOOL);
    availableTools.unshift(historyToolDefinition());
  }
  // AllDe: 工具太多时裁剪到 API 上限（内置工具优先，其次 MCP 工具按原顺序），并在运行日志写明裁掉了哪些
  if (availableTools.length > MAX_API_TOOLS) {
    const dropped = availableTools.splice(MAX_API_TOOLS);
    console.error(`[agent-host] tools trimmed to ${MAX_API_TOOLS}; dropped ${dropped.length}: ${dropped.map((tool) => tool.name).join(",")}`);
  }
  // dsh-subagents: 子代理工具（有工作区工具时才提供，与原来一致）
  if (availableTools.some((tool) => tool.name === "read_files") || Array.isArray(input2.subagentProfileScope) && input2.subagentProfileScope.length) for (const tool of subagentToolsFor(input2)) if (!availableTools.some((item) => item.name === tool.name)) availableTools.push(tool);
  // subagent-window-20261218: 模型工具（子代理窗口里 kind=tool 的条目）；作为模型工具运行时（subagentProfileToolRun）不再套娃
  if (!input2.subagentProfileToolRun && !input2.compactOnly && input2.dutyModel !== true) {
    const policy = input2.subagentToolPolicy;
    for (const tool of profileToolDefinitions(input2)) {
      if (allowedToolNames && !allowedToolNames.has(tool.name)) continue;
      if (policy && !policy.full && !policy.executable?.includes(tool.name)) continue;
      if (workspaceToolNames.has(tool.name) || externalToolNames.has(tool.name) || SUBAGENT_TOOL_NAMES.has(tool.name) || [CONTEXT_EDIT_TOOL_NAME, TOOL_SEARCH_TOOL_NAME].includes(tool.name)) continue;
      if (!availableTools.some((item) => item.name === tool.name)) availableTools.push(tool);
    }
    // dsh-web-tools: 搜索路由为「无」或搜索模型不可用时，自动注册内置无头 web_search；web_fetch 始终提供以便抓取网页正文。
    const toolsExplicitlyDisabled = Array.isArray(input2.allowedTools) && input2.allowedTools.length === 0;
    if (!toolsExplicitlyDisabled) {
      const allowBuiltinWeb = (name) => !policy || policy.full || policy.executable?.includes(name);
      const hasActiveSearchProfile = availableTools.some((t) => t.ocProfileTool === true && t.ocToolKind === "search");
      if (!hasActiveSearchProfile && allowBuiltinWeb(WEB_SEARCH_TOOL_NAME) && !availableTools.some((item) => item.name === WEB_SEARCH_TOOL_NAME)) {
        availableTools.push(webSearchToolDefinition());
      }
      if (allowBuiltinWeb(WEB_FETCH_TOOL_NAME) && !availableTools.some((item) => item.name === WEB_FETCH_TOOL_NAME)) {
        availableTools.push(webFetchToolDefinition());
      }
    }
  }
  // ctxedit-20261210:tool 「上下文编辑」开关打开时，主对话（不含子代理、值守模型、手动压缩）多一个 edit_context
  if (input2.contextEditing === true && !input2.subagentToolPolicy && !input2.subagentNode && !input2.compactOnly && input2.dutyModel !== true && !availableTools.some((item) => item.name === CONTEXT_EDIT_TOOL_NAME)) availableTools.push(contextEditToolDefinition());
  // 给本轮实际启用的模型工具预留槽位，避免 MCP 工具很多时超出接口上限。
  if (availableTools.length > MAX_API_TOOLS && availableTools.some(t => t.ocProfileTool || t.name === HISTORY_TOOL || t.name === GOAL_TOOL || t.name === WEB_SEARCH_TOOL_NAME || t.name === WEB_FETCH_TOOL_NAME)) {
    const pinned = availableTools.filter(t => t.ocProfileTool || SUBAGENT_TOOL_NAMES.has(t.name) || t.name === CONTEXT_EDIT_TOOL_NAME || t.name === HISTORY_TOOL || t.name === GOAL_TOOL || t.name === WEB_SEARCH_TOOL_NAME || t.name === WEB_FETCH_TOOL_NAME).slice(0, MAX_API_TOOLS);
    const others = availableTools.filter(t => !pinned.includes(t));
    const keep = MAX_API_TOOLS - pinned.length;
    console.error(`[agent-host] reserved model/agent slots; omitted: ${others.slice(keep).map(t => t.name).join(",")}`);
    availableTools.splice(0, availableTools.length, ...others.slice(0, keep), ...pinned);
  }
  // prompt-cache-step02: 工具按名字排序，MCP 列表顺序变化不再让请求前缀（工具定义）失效
  availableTools.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const availableToolNames = new Set(availableTools.map((tool) => tool.name));
  console.error(`[present-files] catalog listed=${listed.tools.some((t) => t.name === "present_files")} allowed=${allowedToolNames ? allowedToolNames.has("present_files") : "all"} available=${availableToolNames.has("present_files")} total=${availableTools.length}`);
  // tool-defer-step01: availableTools / availableToolNames 仍是全集（可执行、检查点校验）；只有发给模型的定义是 advertisedTools。
  // desktop-core-20261220: 未启用专职桌面子代理接管（或正处于子代理内部执行）时，所有获准的 desktop_* 工具直接作为核心工具随首轮下发完整定义，
  // 避免模型看到 <tool_map> 里带 * 的 desktop_* 却误判“当前会话未开放桌面操控工具”，同时保持全对话 tools 前缀恒定不击穿 KV 缓存。
  const lightweight = Boolean(input2.lightweightSession || input2.floatBallTemp);
  const ocDesktopDelegated = !input2.subagentNode && availableToolNames.has(SUBAGENT_TOOL_NAME) &&
    callableAgentProfilesOf(input2).some((p) => p.toolsMode === "custom" && Array.isArray(p.tools) && p.tools.some((t) => t.startsWith("desktop_")));
  const deferMin = Number.isInteger(input2.deferToolsMin) && input2.deferToolsMin >= 0 ? input2.deferToolsMin : (lightweight ? 12 : DEFER_TOOLS_MIN);
  const deferEnabled = input2.deferTools !== false && availableTools.length > deferMin;
  const isCoreTool = (tool) => tool.alwaysLoad === true ||
    ((!lightweight || !LIGHTWEIGHT_DEFERRED_CORE_NAMES.has(tool.name)) && CORE_TOOL_NAMES.has(tool.name)) ||
    (!ocDesktopDelegated && tool.name.startsWith("desktop_"));
  let advertisedTools = deferEnabled ? availableTools.filter(isCoreTool) : [...availableTools];
  const deferredTools = deferEnabled ? availableTools.filter((tool) => !isCoreTool(tool)) : [];
  if (deferredTools.length) {
    advertisedTools.push(toolSearchDefinition(deferredTools));
    advertisedTools.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  }
  availableToolNames.add(TOOL_SEARCH_TOOL_NAME);
  // cache-all-20261214: Slim native Chat tool schemas to a lean real-token budget (preserves every tool name, required param & enum; cuts ~70% prose overhead).
  const slimChatBudget = Number.isFinite(input2.slimToolsBudget) && input2.slimToolsBudget >= 1e3 ? input2.slimToolsBudget : (deferEnabled ? 11500 : 15500);
  if (input2.slimTools !== false && advertisedTools.length > 0) {
    try {
      const strippedForSlim = advertisedTools.map(({ outputSchema, annotations, ...rest }) => rest);
      const slimmed = ocSlimToolList(strippedForSlim, { budgetTokens: slimChatBudget });
      if (Array.isArray(slimmed?.tools) && slimmed.tools.length === advertisedTools.length) {
        // Preserve full schema/catalog for conditionally-required goal tool and index-bearing `skill` tool.
        const goalDefinition = advertisedTools.find(t => t.name === GOAL_TOOL && t.alwaysLoad === true);
        const skillDefinition = advertisedTools.find(t => t.name === "skill");
        advertisedTools = slimmed.tools.map(t => (goalDefinition && t.name === GOAL_TOOL) ? goalDefinition : (skillDefinition && t.name === "skill") ? skillDefinition : t);
      }
    } catch {
    }
  }
  // gemini-schema-20261125: Gemini 系目标（含 反重力/Antigravity 代理）只收 OpenAPI 子集，发送前把工具 schema 改写成兼容形式；
  // 目标识别不出来时，module-0029 在收到上游 400 后调用 enableGeminiSchemas() 原地改写并重试一次。
  const geminiSchemas = { on: input2.geminiToolSchema === true || isGeminiStyleTarget({ model: input2.model, baseUrl: input2.baseUrl, providerName: input2.providerName, provider: input2.provider }) };
  const paramsOf = (tool) => geminiSchemas.on ? geminiToolSchema(tool.inputSchema) : tool.inputSchema;
  const tools = advertisedTools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description ?? "",
      parameters: paramsOf(tool)
    }
  }));
  const codexTools = advertisedTools.map((tool) => ({
    type: "function",
    name: tool.name,
    description: tool.description ?? "",
    parameters: paramsOf(tool),
    strict: false
  }));
  const anthropicTools = advertisedTools.map((tool) => ({
    name: tool.name,
    description: tool.description ?? "",
    input_schema: paramsOf(tool)
  }));
  const toolByName = (name) => advertisedTools.find((tool) => tool.name === name) ?? availableTools.find((tool) => tool.name === name);
  const enableGeminiSchemas = () => {
    if (geminiSchemas.on) return false;
    geminiSchemas.on = true;
    for (const item of tools) { const tool = toolByName(item.function.name); if (tool) item.function.parameters = geminiToolSchema(tool.inputSchema); }
    for (const item of codexTools) { const tool = toolByName(item.name); if (tool) item.parameters = geminiToolSchema(tool.inputSchema); }
    for (const item of anthropicTools) { const tool = toolByName(item.name); if (tool) item.input_schema = geminiToolSchema(tool.inputSchema); }
    return true;
  };
  const geminiSchemasActive = () => geminiSchemas.on;
  const restoreToolArguments = (name, args) => geminiSchemas.on ? restoreGeminiArguments(toolByName(name)?.inputSchema, args) : args;
  // Use the effective tool list (both agent-host file tools and extension-host bridge/desktop/terminal tools), never workspaceToolNames alone.
  const enabled = (name) => availableToolNames.has(name) && (!input2.subagentToolPolicy || input2.subagentToolPolicy.full || input2.subagentToolPolicy.executable?.includes(name));
  const localTools = [
    "list_directory", "find_files", "search_files", "read_files", "read_image", "apply_patch", "write_files", "run_command",
    "see_now", "desktop_see", "desktop_inspect", "desktop_guide", "desktop_prompt", "desktop_wait",
    "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app", "visible_browser"
  ].filter((name) => enabled(name));
  const editingInstructions = availableTools.length === 0 ? [
    "No workspace tools are available. Answer from general knowledge and provided context; never claim files or commands were checked."
  ] : lightweight ? (
    enabled("apply_patch") || enabled("write_files")
      ? []
      : ["No local file editing tool is enabled; do not claim files were modified."]
  ) : enabled("apply_patch") ? [
    "Edits: read first, use `apply_patch` directly (batch multiple files in parallel, pass `expected_versions`, re-read on stale hunks); NEVER write throwaway patch scripts (e.g. `.allde/*.cjs`, `node -e`, `python -c`, `sed -i`) to edit source files when `apply_patch` is available; confirm destructive deletes/rewrites."
  ] : enabled("write_files") ? [
    "Use `write_files` only for explicitly authorized writes; confirm before overwriting existing content."
  ] : [
    "No local file editing tool is enabled; do not claim files were modified."
  ];
  if (localTools.includes("read_image")) editingInstructions.push("Inspect image file paths via `read_image` before commenting on their visual contents.");
  // AllDe: DSH-aligned slim tool contract (detailed schemas live in each tool definition + <tool_map>)
  const describedToolNames = ["list_directory", "find_files", "search_files", "read_files", "get_diagnostics", "lsp"];
  const toolInstructions = (availableTools.length > 0 ? (lightweight ? [
    "Only call provided tools; answer directly only when no live web verification or tool check is needed. Never repeat a failing call unchanged."
  ] : [
    "Only call provided tools; answer directly only when neither workspace files nor live web verification are needed. Batch independent reads/searches in parallel; never repeat a failing call unchanged."
  ]) : []).filter((line) => describedToolNames.every((name) => availableToolNames.has(name) || !new RegExp(`\\b${name}\\b`).test(line)));
  if (!ocDesktopDelegated && (enabled("desktop_act") || enabled("desktop_see"))) {
    const canAct = enabled("desktop_act") || enabled("desktop_uia") || enabled("desktop_app");
    toolInstructions.push(
      `Windows desktop vision${canAct ? " & control" : ""} (${["desktop_see", "desktop_inspect", "desktop_act", "desktop_uia", "desktop_send_text", "desktop_app", "desktop_guide", "desktop_prompt", "desktop_wait"].filter(enabled).join(", ")}): ` +
      `Act directly—NEVER ask the user to take/upload a screenshot, move or hover their mouse, focus windows, or click manually. ` +
      `If no current screen image is attached, call \`desktop_see({ include_windows: true })\` in Step 1 (or \`annotate: "controls"\` for \`#n\` UIA tags, \`"ocr"\` for custom-drawn UIs, or \`desktop_inspect({ view: "windows" })\`). ` +
      (canAct
        ? `Batch multi-step actions in \`desktop_act({ steps: [...], after_see: "controls" })\`, use \`desktop_app\` to launch/focus apps, \`desktop_uia\` for cursorless background clicks, \`desktop_send_text\` for verified text paste, and \`desktop_prompt\` ONLY for irreversible risk (payment/delete/external send) or genuine multi-target ambiguity.`
        : "")
    );
  }
  if (availableToolNames.has(CONTEXT_EDIT_TOOL_NAME)) toolInstructions.push(contextEditInstructions()); // ctxedit-20261210:instr
  if (availableToolNames.has(WEB_SEARCH_TOOL_NAME) || availableToolNames.has(WEB_FETCH_TOOL_NAME)) {
    toolInstructions.push(webToolsInstructions(availableToolNames.has(WEB_SEARCH_TOOL_NAME), availableToolNames.has(WEB_FETCH_TOOL_NAME)));
  }
  if (availableToolNames.has("send_notification")) toolInstructions.push("Notifications: AllDe sends passive OS notifications automatically on turn end/error/ask; NEVER call `send_notification` for routine tasks/builds or progress—only when explicitly requested by the user or on urgent unattended background blockers.");
  // 工具 schema 被压缩后仍须保留用户指定的行为及自定义工具的匹配依据。
  const routed = availableTools.filter(t => t.ocProfileTool && enabled(t.name));
  if (routed.length) {
    toolInstructions.push("User-selected model tools: for matching actions, MUST invoke the configured tool below instead of native output or scripts (never invent outputs/links on failure):");
    for (const t of routed) toolInstructions.push(`- ${t.ocToolKind === "custom" ? "custom (if relevant)" : t.ocToolKind} -> ${t.name}: ${t.description.slice(0, 600)}`);
    const routedSearch = routed.find((t) => t.ocToolKind === "search");
    if (routedSearch) {
      toolInstructions.push(`Proactive web search (\`${routedSearch.name}\`): call \`${routedSearch.name}\` proactively (without waiting to be told to search) whenever a question involves current/recent events, latest versions/releases, live prices/weather/news, official docs, or any external fact you are not 100% certain about.`);
    }
  }
  // antigravity-parity-20261217: Gated read-only subagent research guidance — ONLY when subagents are enabled at root agent.
  if (input2.subagents !== false && !input2.subagentNode && !input2.subagentToolPolicy && !input2.compactOnly && availableToolNames.has(SUBAGENT_TOOL_NAME)) {
    toolInstructions.push("Subagent research: for broad read-only exploration (5+ files, large logs, or cross-module tracing) that would bloat main context, delegate to subagent (state read-only scope and ask for a concise file:line summary); handle quick 1-3 step lookups directly.");
  }
  // subagent-window-20261218 + specialist-routing: 已配置的子代理写进静态系统提示，明确要求匹配专职领域（尤其多步桌面操控/引导）时优先委派给该子代理闭环执行
  if (availableToolNames.has(SUBAGENT_TOOL_NAME)) {
    const ocProfiles = callableAgentProfilesOf(input2);
    if (ocProfiles.length) {
      toolInstructions.push(
        `Configured subagents (pass agent=<name> to subagent / subagent_fork; each runs on its own configured model, instructions and tools):\n` +
        ocProfiles.map((p) => `- ${p.name}: ${String(p.description || "").replace(/\s+/g, " ").trim().slice(0, 500)}${ocProfileToolSummary(p)}`).join("\n") +
        `\nSpecialist delegation rule: whenever a user request matches an enabled configured subagent's domain or specialist tools (for example multi-step Windows desktop/GUI interaction, visual screen grounding, or screen guidance overlays), prefer delegating the end-to-end task via subagent(agent="<name>", ...) and calling wait_agent for its completion summary instead of running multi-step screenshots/actions in the main conversation context.`
      );
    } else if (input2.subagentModelMode === "custom_only") {
      toolInstructions.push("Subagent mode is set to '仅自定义 (custom_only)', and no custom subagents are currently enabled; do not call subagent unless the user enables one.");
    }
  }
  // claude-code-catalog: Parse enabled skills from `skill` tool description so they stay visible in static system prompt AND drive per-turn intent matching.
  const availableSkills = (() => {
    const skillTool = availableTools.find((t) => t.name === "skill");
    const desc = String(skillTool?.description ?? "");
    const idx = desc.indexOf("Available skills:");
    if (idx < 0) return [];
    const out = [];
    for (const line of desc.slice(idx + "Available skills:".length).split(/\r?\n/)) {
      const m = /^\s*-\s*([A-Za-z0-9_.:/@-]+)\s*:\s*(.+?)\s*$/.exec(line);
      if (m) out.push({ name: m[1], description: m[2] });
    }
    return out;
  })();
  if (availableSkills.length && !lightweight) {
    toolInstructions.push(
      `Installed skills (call \`skill({ name })\` BEFORE starting work whenever a skill matches the user's task; never guess a skill's instructions):\n<available_skills>\n${availableSkills.map((s) => `- ${s.name}: ${s.description.slice(0, 180)}`).join("\n")}\n</available_skills>`
    );
  }
  // cache-all-20261214 + claude-code-toolmap: Compact <tool_map>, adding 1-line gists for MCP plugins & custom tools so models never forget what plugins do.
  const ocPolicy = input2.subagentToolPolicy;
  const mapTools = availableTools.filter((tool) => tool.name !== TOOL_SEARCH_TOOL_NAME && (!ocPolicy || ocPolicy.full || ocPolicy.executable?.includes(tool.name)));
  if (mapTools.length) {
    const deferredNameSet = new Set(deferredTools.map((tool) => tool.name));
    const compactMapLines = [];
    for (const { group, tools: list } of ocGroupTools(mapTools)) {
      const isPluginGroup = group.id.startsWith("mcp:") || group.id === "other";
      if (isPluginGroup) {
        compactMapLines.push(`[${group.label}]`);
        for (const tool of list) {
          const gist = ocToolGist(tool, 90);
          compactMapLines.push(`  ${deferredNameSet.has(tool.name) ? "*" : ""}${tool.name}${gist ? ` — ${gist}` : ""}`);
        }
      } else {
        const items = list.map((tool) => `${deferredNameSet.has(tool.name) ? "*" : ""}${tool.name}`);
        compactMapLines.push(`[${group.id}] ${items.join(", ")}`);
      }
    }
    toolInstructions.push(
      `Tool map (all listed tools are enabled & permitted—never claim an enabled tool is unavailable; prefer dedicated tools over shell scripts; * = load schema via \`tool_search\` before first use):\n<tool_map>\n${compactMapLines.join("\n")}\n</tool_map>`
    );
  }
  // tool-defer-step01: 加载时追加到末尾（不重排），已发送过的前缀保持不变，利于前缀缓存。
  const deferredByName = new Map(deferredTools.map((tool) => [tool.name, tool]));
  const loadedDeferred = /* @__PURE__ */ new Set();
  const getLoadedDeferredNames = () => [...loadedDeferred];
  const loadDeferredTools = (names) => {
    const rawAdded = [];
    for (const name of names) {
      const tool = deferredByName.get(name);
      if (!tool || loadedDeferred.has(name)) continue;
      loadedDeferred.add(name);
      rawAdded.push(tool);
    }
    if (!rawAdded.length) return [];
    let added = rawAdded;
    if (input2.slimTools !== false) {
      try {
        const slimmed = ocSlimToolList(rawAdded, { budgetTokens: Math.max(800, rawAdded.length * 160) });
        if (Array.isArray(slimmed?.tools) && slimmed.tools.length === rawAdded.length) added = slimmed.tools;
      } catch {
      }
    }
    for (const tool of added) {
      advertisedTools.push(tool);
      tools.push({ type: "function", function: { name: tool.name, description: tool.description ?? "", parameters: paramsOf(tool) } });
      codexTools.push({ type: "function", name: tool.name, description: tool.description ?? "", parameters: paramsOf(tool), strict: false });
      anthropicTools.push({ name: tool.name, description: tool.description ?? "", input_schema: paramsOf(tool) });
    }
    return added;
  };
  const searchDeferredTools = (args) => {
    const pending = deferredTools.filter((tool) => !loadedDeferred.has(tool.name));
    const names = Array.isArray(args?.names) ? args.names.filter((name) => typeof name === "string" && name.trim()).map((name) => name.trim()) : [];
    const query = typeof args?.query === "string" ? args.query.trim().toLowerCase() : "";
    const limit = Number.isInteger(args?.limit) ? Math.min(10, Math.max(1, args.limit)) : 5;
    let matched = [];
    if (names.length) {
      const wanted = new Set(names.filter((name) => !name.endsWith("*")).map((name) => name.toLowerCase()));
      const prefixes = names.filter((name) => name.endsWith("*")).map((name) => name.slice(0, -1).toLowerCase()).filter(Boolean);
      matched = deferredTools.filter((tool) => {
        const lower = tool.name.toLowerCase();
        return wanted.has(lower) || prefixes.some((prefix) => lower.startsWith(prefix));
      }).slice(0, 24);
    }
    if (query) {
      const terms = query.split(/[^a-z0-9_\u4e00-\u9fff]+/).filter(Boolean);
      const scored = pending.filter((tool) => !matched.includes(tool)).map((tool) => {
        const name = tool.name.toLowerCase();
        const text = String(tool.description ?? "").toLowerCase();
        let score = 0;
        for (const term of terms) score += (name.includes(term) ? 3 : 0) + (text.includes(term) ? 1 : 0) + (ocGroupKeywordHit(ocToolGroupOf(tool.name), term) ? 2 : 0);
        return { tool, score };
      }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
      matched.push(...scored.map((item) => item.tool));
    }
    // tool-awareness: 查到的若是已经带完整定义的工具（核心工具或本轮已加载的），也告诉模型可以直接调用，避免它以为没有这个能力
    const ocTerms = query ? query.split(/[^a-z0-9_\u4e00-\u9fff]+/).filter(Boolean) : [];
    const ocReady = availableTools.filter((tool) => !pending.includes(tool) && !matched.includes(tool));
    const ocReadyHits = [...new Set([
      ...ocReady.filter((tool) => names.some((name) => name.toLowerCase() === tool.name.toLowerCase())),
      ...ocTerms.length ? ocReady.map((tool) => ({ tool, score: ocToolScore(tool, ocTerms) })).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 6).map((item) => item.tool) : []
    ])];
    const ocReadyLine = ocReadyHits.length ? `Already loaded with full parameters (call them directly): ${ocReadyHits.map((tool) => tool.name).join(", ")}` : "";
    const ocAllHits = [...matched, ...ocReadyHits];
    const ocSpecialistOwners = !input2.subagentNode && availableToolNames.has(SUBAGENT_TOOL_NAME) && ocAllHits.length
      ? callableAgentProfilesOf(input2).filter((p) => p.toolsMode === "custom" && Array.isArray(p.tools) && ocAllHits.some((t) => p.tools.includes(t.name)))
      : [];
    const ocDelegationTip = ocSpecialistOwners.length
      ? `[Delegation tip] Configured specialist subagent ${ocSpecialistOwners.map((p) => `"${p.name}"`).join(", ")} already owns these tools on its dedicated model. For multi-step operations (especially desktop/GUI workflows), prefer delegating via subagent(agent="${ocSpecialistOwners[0].name}", ...) + wait_agent so screenshots and intermediate steps stay out of main context; only call them directly here for a trivial single read.`
      : "";
    if (!matched.length) {
      return [ocDelegationTip, "No matching tools to load.", ocReadyLine, pending.length ? `Not loaded yet, by capability: ${ocGroupedToolNames(pending)}` : "All tools are already loaded."].filter(Boolean).join("\n");
    }
    loadDeferredTools(matched.map((tool) => tool.name));
    return [
      ocDelegationTip,
      `${ocReadyLine ? `${ocReadyLine}\n` : ""}Loaded ${matched.length} tool(s); they are callable from your next step:`,
      ...matched.map((tool) => `- ${tool.name}: ${String(tool.description ?? "").replace(/\s+/g, " ").trim()}\n  parameters: ${JSON.stringify(tool.inputSchema ?? { type: "object", properties: {} })}`)
    ].filter(Boolean).join("\n");
  };
  // tool-awareness-20261206 + claude-code-reminder: Per-turn dynamic matching across ALL enabled Skills, MCP/custom plugins,
  // built-in capability groups, and configured specialist subagents.
  // When `options.preload !== true` (default), injects ONLY a concise `<system-reminder>` on the new user message WITHOUT mutating `tools` (100% KV prompt-cache safe).
  const applyToolIntent = (message, promptText, options = {}) => {
    const text = String(promptText ?? "").slice(0, 4e3);
    if (!message || !text.trim()) return [];
    const preload = options?.preload === true;
    const lowerText = text.toLowerCase();
    const promptTerms = [...new Set(
      lowerText
        .replace(/[^\p{L}\p{N}_-]+/gu, " ")
        .split(/\s+/)
        .flatMap((tok) => {
          if (!tok) return [];
          if (/^[a-z0-9_-]+$/.test(tok)) return tok.length >= 3 ? [tok] : [];
          const cjk = [];
          if (tok.length >= 2 && tok.length <= 6) cjk.push(tok);
          for (let i = 0; i < tok.length - 1 && cjk.length < 18; i += 1) cjk.push(tok.slice(i, i + 2));
          return cjk;
        })
    )].slice(0, 48);
    const stopWords = new Set(["the", "and", "for", "with", "this", "that", "from", "your", "have", "will", "into", "what", "when", "how", "can", "use", "using", "tool", "tools", "file", "files", "code", "allde", "帮我", "一下", "一个", "这个", "那个", "怎么", "什么", "可以", "需要", "使用", "进行", "处理", "现在", "问题", "修改", "更新", "查看"]);
    const sigTerms = promptTerms.filter((t) => !stopWords.has(t));

    // 1. Dynamic Skill matching (name exact/substring or >=2 significant keyword hits in description)
    const matchedSkills = availableSkills.map((skill) => {
      const sName = skill.name.toLowerCase();
      const sDesc = skill.description.toLowerCase();
      let score = 0;
      if (sName.length >= 3 && lowerText.includes(sName)) score += 6;
      const nameParts = sName.split(/[-_./]+/).filter((p) => p.length >= 3 && !stopWords.has(p));
      for (const p of nameParts) if (lowerText.includes(p)) score += 3;
      for (const term of sigTerms) {
        if (term.length >= 3 && sDesc.includes(term)) score += 2;
        else if (/[\u4e00-\u9fff]{2,}/.test(term) && sDesc.includes(term)) score += 2;
      }
      return { skill, score };
    }).filter((x) => x.score >= 4).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.skill);

    // 2. Dynamic MCP / custom plugin tool matching
    const pluginTools = mapTools.filter((t) => t.name.startsWith("mcp__") || t.name.startsWith("custom_") || t.ocProfileTool === true);
    const matchedPlugins = pluginTools.map((tool) => {
      const tName = tool.name.toLowerCase();
      const tDesc = String(tool.description ?? "").toLowerCase();
      const server = /^mcp__(.+?)__/.exec(tName)?.[1] || "";
      let score = 0;
      if (server.length >= 3 && lowerText.includes(server)) score += 5;
      if (tName.length >= 4 && lowerText.includes(tName)) score += 6;
      for (const term of sigTerms) {
        if (term.length >= 3 && (tName.includes(term) || tDesc.includes(term))) score += 2;
        else if (/[\u4e00-\u9fff]{2,}/.test(term) && (tName.includes(term) || tDesc.includes(term))) score += 2;
      }
      return { tool, score };
    }).filter((x) => x.score >= 4).sort((a, b) => b.score - a.score).slice(0, 6).map((x) => x.tool);

    // 3. Built-in capability groups + configured specialist subagents
    const hitGroups = OC_TOOL_GROUPS.filter((group) => group.intent && group.intent.test(text));
    const screenGroup = OC_TOOL_GROUPS.find((group) => group.id === "screen");
    if (hitGroups.some((group) => group.id === "desktop") && screenGroup && !hitGroups.includes(screenGroup)) hitGroups.unshift(screenGroup);
    const callableSpecs = !input2.subagentNode && availableToolNames.has(SUBAGENT_TOOL_NAME)
      ? callableAgentProfilesOf(input2).filter((p) => p.toolsMode === "custom" && Array.isArray(p.tools) && p.tools.length)
      : [];
    const searchProfileNames = mapTools.filter((tool) => tool.ocProfileTool === true && tool.ocToolKind === "search").map((tool) => tool.name);
    const groups = hitGroups.map((group) => {
      const names = mapTools.filter((tool) => ocToolGroupOf(tool.name) === group).map((tool) => tool.name);
      return { group, names: group.id === "web" ? [...new Set([...searchProfileNames, ...names])] : names };
    }).filter((item) => item.names.length);
    const delegatedSpecs = callableSpecs.filter((p) => hitGroups.some((g) => p.tools.some((tName) => g.test.test(tName))));
    const nonDelegatedGroups = delegatedSpecs.length
      ? groups.filter((item) => !delegatedSpecs.some((p) => item.names.some((n) => p.tools.includes(n))))
      : groups;
    const preloadedNames = [];
    if (preload) {
      const toLoad = [...new Set([...nonDelegatedGroups.flatMap((item) => item.names), ...matchedPlugins.map((t) => t.name)])].slice(0, 24);
      if (toLoad.length) {
        loadDeferredTools(toLoad);
        preloadedNames.push(...toLoad);
      }
    }
    if (!matchedSkills.length && !matchedPlugins.length && !nonDelegatedGroups.length && !delegatedSpecs.length) return [];
    const lines = [];
    if (matchedSkills.length) {
      lines.push(`Relevant installed skill(s) for this turn (call \`skill({ name })\` BEFORE starting work):\n${matchedSkills.map((s) => `- ${s.name}: ${s.description.slice(0, 140)}`).join("\n")}`);
    }
    if (matchedPlugins.length) {
      const deferredSet = new Set(deferredTools.filter((t) => !loadedDeferred.has(t.name)).map((t) => t.name));
      lines.push(`Relevant plugin/MCP tool(s) for this turn:\n${matchedPlugins.map((t) => `- ${t.name}${deferredSet.has(t.name) ? " (load via tool_search first)" : " (ready)"}: ${ocToolGist(t, 100)}`).join("\n")}`);
    }
    if (delegatedSpecs.length) {
      lines.push(`This request matches configured specialist subagent(s): ${delegatedSpecs.map((p) => `${p.name} (${String(p.description || "").slice(0, 120)})`).join("; ")}. Prefer delegating via subagent(agent="${delegatedSpecs[0].name}", ...) + wait_agent.`);
    }
    if (nonDelegatedGroups.length) {
      const hasDesktopHit = nonDelegatedGroups.some((item) => item.group.id === "desktop" || item.group.id === "screen");
      const webHit = nonDelegatedGroups.find((item) => item.group.id === "web");
      const deferredSet = new Set(deferredTools.filter((t) => !loadedDeferred.has(t.name)).map((t) => t.name));
      const webHint = webHit ? `\nIf this turn requires live/external information, current facts, URLs, releases, docs, or anything uncertain beyond local workspace files, proactively call ${webHit.names.join(" / ")} first instead of answering from stale memory.` : "";
      lines.push(`Dedicated tools relevant to this turn:\n${nonDelegatedGroups.map((item) => `- ${item.group.label}: ${item.names.map((n) => `${deferredSet.has(n) ? "*" : ""}${n}`).join(", ")}`).join("\n")}\nUse these dedicated tools (load \`*\` tools via \`tool_search\` first) instead of shell workarounds or asking the user to do it manually.${hasDesktopHit ? "\nIMPORTANT: Call desktop_see({ include_windows: true }) (or desktop_app / desktop_act / desktop_uia) IMMEDIATELY in this step—do NOT ask the user to take a screenshot, move/hover their mouse, or describe what is on their screen." : ""}${webHint}`);
    }
    const note = `<system-reminder>\n${lines.join("\n")}\n</system-reminder>`;
    if (typeof message.content === "string") message.content = `${message.content}\n\n${note}`;
    else if (Array.isArray(message.content)) {
      const part = message.content.find((item) => item?.type === "text" && typeof item.text === "string");
      if (part) part.text = `${part.text}\n\n${note}`;
      else message.content.push({ type: "text", text: note });
    }
    return [...new Set([...preloadedNames, ...matchedSkills.map((s) => `skill:${s.name}`), ...matchedPlugins.map((t) => t.name), ...nonDelegatedGroups.flatMap((g) => g.names)])];
  };
  return { externalToolNames, availableTools, availableToolNames, availableSkills, advertisedTools, deferredTools, loadDeferredTools, getLoadedDeferredNames, searchDeferredTools, tools, codexTools, anthropicTools, editingInstructions, toolInstructions, enableGeminiSchemas, geminiSchemasActive, restoreToolArguments, applyToolIntent };
}

export { OC_TOOL_GROUPS, ocToolGroupOf, ocToolGist, DEFER_TOOLS_MIN, TOOL_SEARCH_TOOL_NAME, CORE_TOOL_NAMES, MAX_API_TOOLS, SUBAGENT_TOOL_NAME, SUBAGENT_FORK_TOOL_NAME, SEND_MESSAGE_TOOL_NAME, LIST_AGENTS_TOOL_NAME, WAIT_AGENT_TOOL_NAME, INTERRUPT_AGENT_TOOL_NAME, LIST_SUBAGENT_MODELS_TOOL_NAME, SUBAGENT_TOOL_NAMES, subagentProfilesOf, callableAgentProfilesOf, profileToolDefinitions, SUBAGENT_READ_TOOLS, SUBAGENT_INSTRUCTIONS, SUBAGENT_TOOL, SUBAGENT_FORK_TOOL, subagentMaxDepthOf, subagentModelChoicesOf, buildAgentToolCatalog };

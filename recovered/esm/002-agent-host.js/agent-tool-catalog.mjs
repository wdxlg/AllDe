// split-0029-step04: 从 runOpenAICompatibleAgent 拆出的工具目录：列出工作区 / 外部工具，按 allowedTools 过滤、裁到 API 上限、
// 按需加入子智能体工具（dsh-subagents）、按名字排序，生成 Chat Completions / Codex Responses / Anthropic 三种工具定义和工具相关的系统提示。
// module-0029 原样 re-export 这里的常量，对外接口不变。

import { geminiToolSchema, isGeminiStyleTarget, restoreGeminiArguments } from "./gemini-schema.mjs";
var MAX_API_TOOLS = 128;

// tool-defer-step01: 工具多时只发核心工具的完整定义，其余只在 tool_search 的说明里列名字，
// 模型用 tool_search（或直接按名字调用）时才把定义加进后续请求。参照 dsh/Claude 的 defer_loading + tool_search，
// 但在客户端完成，不依赖供应商支持。input2.deferTools === false 关闭；工具数不超过 DEFER_TOOLS_MIN 时不延迟。
var DEFER_TOOLS_MIN = 24;
var TOOL_SEARCH_TOOL_NAME = "tool_search";
var CORE_TOOL_NAMES = /* @__PURE__ */ new Set([
  "list_directory", "find_files", "search_files", "read_files", "read_image", "apply_patch",
  "run_command", "get_command_output", "send_command_input", "cancel_command", "list_commands", "wait",
  "get_diagnostics", "lsp", "subagent", "subagent_fork", "send_message", "list_agents", "wait_agent", "interrupt_agent", "list_subagent_models", "set_todos", "web_fetch", "web_search",
  // present-files: 交付产物的工具必须带完整定义发给模型，否则模型只看到 tool_search 里的名字，几乎不会用
  "present_files"
]);
function toolSearchDefinition(deferredTools) {
  return {
    name: TOOL_SEARCH_TOOL_NAME,
    description: `Load more tools. To keep each request small, only the core tools are sent with full definitions. The tools named below exist but their descriptions and parameter schemas are not loaded yet. Call tool_search with names (exact tool names) or query (keywords); the matching tools' descriptions and schemas are returned and they become callable from your next step. If you already know a listed tool's parameters you may call it directly. Not loaded yet: ${deferredTools.map((tool) => tool.name).join(", ")}`,
    inputSchema: {
      type: "object",
      properties: {
        names: { type: "array", items: { type: "string" }, description: "Exact names of tools to load." },
        query: { type: "string", description: "Keywords to match against tool names and descriptions." },
        limit: { type: "integer", minimum: 1, maximum: 10, description: "Maximum tools to load for a query (default 5)." }
      }
    }
  };
}

// dsh-subagents: 子智能体工具与 DeepSeek Harness（packages/subagent/tool-subagent、tool-subagent-control）一致：
// subagent / subagent_fork 启动后立即返回名字，子智能体独立运行，结束时运行时自动把完成通知（含最终回答）送回；
// send_message 引导运行中的或继续已结束的子智能体，list_agents 列出子智能体树，wait_agent 等待消息，interrupt_agent 中断；
// 「允许 Agent 为子智能体选择模型」开启时多出 provider/model/reasoning_effort 参数和 list_subagent_models。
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
var SUBAGENT_INSTRUCTIONS = "You are a subagent: a separate agent started by another agent to do one delegated task in your own context. The user does not see your intermediate steps. Work autonomously with your tools, then finish with a final answer; the runtime delivers it to the agent that started you. Make the final answer self-contained and factual, citing file paths and line numbers where relevant, and do not restate the task.";
var SUBAGENT_STARTED_SUFFIX = " This tool starts an independently managed subagent and immediately returns its name. If you are still online when it finishes, the runtime automatically delivers its completion notice. The notice includes the final answer unless the child sent you a message just before finishing. Use `send_message` to steer it while running or continue its conversation after it finishes.";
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
// dsh 默认 maxDepth=1（只有主 Agent 能创建子智能体）；对话「子智能体」选项可改
function subagentMaxDepthOf(input2) {
  return Number.isSafeInteger(input2.subagentMaxDepth) && input2.subagentMaxDepth >= 0 ? input2.subagentMaxDepth : 1;
}
function subagentModelChoicesOf(input2) {
  return Array.isArray(input2.subagentModelChoices) ? input2.subagentModelChoices.filter((choice) => choice && typeof choice.provider === "string" && typeof choice.model === "string") : [];
}
// 本 agent 能拿到哪些子智能体工具：能创建（深度未到上限）时全套；作为子智能体但已到深度上限时只有 send_message / list_agents / wait_agent（可以给 lead 发消息）
function subagentToolsFor(input2) {
  if (input2.subagents === false) return [];
  const depth = input2.subagentDepth ?? 0;
  const canSpawn = depth < subagentMaxDepthOf(input2);
  const out = [];
  if (canSpawn) {
    const choices = subagentModelChoicesOf(input2);
    if (choices.length) {
      const defaultRoute = input2.subagentModel ? `${input2.subagentModel.label || input2.subagentModel.model} (the model the user chose for subagents)` : "the parent agent's model";
      const routeParams = {
        provider: { type: "string", description: `LLM provider id for the subagent; requires \`model\`. Set only when the task needs a different model; omit \`provider\`, \`model\`, and \`reasoning_effort\` to run the subagent on ${defaultRoute}. Call \`list_subagent_models\` to see the routes you may select.` },
        model: { type: "string", description: "Model id within that provider; requires `provider`." },
        reasoning_effort: { type: "string", description: "Reasoning effort id; requires `provider` and `model`. Omit to use that model's default effort." }
      };
      out.push({ ...SUBAGENT_TOOL, inputSchema: { ...SUBAGENT_TOOL.inputSchema, properties: { ...SUBAGENT_TOOL.inputSchema.properties, ...routeParams } } });
      out.push({ ...SUBAGENT_FORK_TOOL, inputSchema: { ...SUBAGENT_FORK_TOOL.inputSchema, properties: { ...SUBAGENT_FORK_TOOL.inputSchema.properties, ...routeParams } } });
      out.push(LIST_SUBAGENT_MODELS_TOOL);
    } else {
      out.push(SUBAGENT_TOOL, SUBAGENT_FORK_TOOL);
    }
    out.push(INTERRUPT_AGENT_TOOL);
  }
  if (canSpawn || depth > 0) out.push(SEND_MESSAGE_TOOL, LIST_AGENTS_TOOL, WAIT_AGENT_TOOL);
  return out;
}

async function buildAgentToolCatalog(input2, client, fileToolRequestOptions) {
  // collab-on-chat-engine: externalToolsOnly 时不列 agent-host 自带的工作区工具，同名工具全部由扩展（协作执行器）执行
  const listed = client && input2.externalToolsOnly !== true ? await client.listTools(fileToolRequestOptions) : { tools: [] };
  const workspaceTools = [];
  const workspaceToolNames = /* @__PURE__ */ new Set();
  for (const tool of listed.tools) {
    if (!tool.name || workspaceToolNames.has(tool.name)) continue;
    workspaceToolNames.add(tool.name);
    workspaceTools.push({
      name: tool.name,
      description: `${tool.description ?? ""} For this native Chat turn, file operations are confined to: ${(input2.workspaceRoots ?? [input2.workspaceRoot]).join(", ")}. Relative paths use the first folder.`,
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
  const allTools = [...workspaceTools, ...externalTools];
  const allowedToolNames = input2.allowedTools === void 0 ? void 0 : new Set(input2.allowedTools);
  const availableTools = allowedToolNames ? allTools.filter((tool) => allowedToolNames.has(tool.name)) : allTools;
  // OpenCode: 工具太多时裁剪到 API 上限（内置工具优先，其次 MCP 工具按原顺序），并在运行日志写明裁掉了哪些
  if (availableTools.length > MAX_API_TOOLS) {
    const dropped = availableTools.splice(MAX_API_TOOLS);
    console.error(`[agent-host] tools trimmed to ${MAX_API_TOOLS}; dropped ${dropped.length}: ${dropped.map((tool) => tool.name).join(",")}`);
  }
  // dsh-subagents: 子智能体工具（有工作区工具时才提供，与原来一致）
  if (availableTools.some((tool) => tool.name === "read_files")) for (const tool of subagentToolsFor(input2)) if (!availableTools.some((item) => item.name === tool.name)) availableTools.push(tool);
  // prompt-cache-step02: 工具按名字排序，MCP 列表顺序变化不再让请求前缀（工具定义）失效
  availableTools.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
  const availableToolNames = new Set(availableTools.map((tool) => tool.name));
  console.error(`[present-files] catalog listed=${listed.tools.some((t) => t.name === "present_files")} allowed=${allowedToolNames ? allowedToolNames.has("present_files") : "all"} available=${availableToolNames.has("present_files")} total=${availableTools.length}`);
  // tool-defer-step01: availableTools / availableToolNames 仍是全集（可执行、检查点校验）；只有发给模型的定义是 advertisedTools。
  const deferMin = Number.isInteger(input2.deferToolsMin) && input2.deferToolsMin >= 0 ? input2.deferToolsMin : DEFER_TOOLS_MIN;
  const deferEnabled = input2.deferTools !== false && availableTools.length > deferMin;
  const isCoreTool = (tool) => tool.alwaysLoad === true || CORE_TOOL_NAMES.has(tool.name);
  const advertisedTools = deferEnabled ? availableTools.filter(isCoreTool) : [...availableTools];
  const deferredTools = deferEnabled ? availableTools.filter((tool) => !isCoreTool(tool)) : [];
  if (deferredTools.length) {
    advertisedTools.push(toolSearchDefinition(deferredTools));
    advertisedTools.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    availableToolNames.add(TOOL_SEARCH_TOOL_NAME);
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
    parameters: paramsOf(tool)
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
  const editingInstructions = availableTools.length === 0 ? [
    "No workspace, file, diagnostic, or terminal tools are available for this request. Answer directly from general knowledge, the conversation, and content the user already provided.",
    "Do not ask to inspect the workspace, do not invent workspace facts, and do not claim that any file, command, diagnostic, or runtime state was checked."
  ] : availableToolNames.has("apply_patch") ? [
    "Use apply_patch as the primary file editing tool. Read the relevant existing content before editing, and whenever read_files returned a version, pass it through apply_patch.expected_versions.",
    "Prefer one apply_patch call containing all related edits across files. Use exact, sufficient unchanged context in each hunk; if a patch reports stale or ambiguous context, re-read and regenerate it rather than guessing.",
    "Focused in-scope creates and ordinary updates may proceed. Small obviously disposable deletions such as test artifacts or scratch text records may proceed when they are genuinely low-risk. Other delete, move, or whole-file replacement operations require the exact target paths to be listed and explicit confirmation for that operation. An ordinary update also requires confirmation when it makes a threshold-crossing destructive rewrite; those thresholds are additional triggers, not the only ones. General edit/write permission is not blanket deletion permission. Do not split patches to evade that review or replace an expressible patch with shell editing.",
    "After a patch, use read_files to verify the changed ranges when verification is useful. Do not use shell commands to edit files when apply_patch can express the change."
  ] : [
    // OpenCode: 这里只陈述“本轮没有 apply_patch”，不再自称“只读聊天模式”——模式只由 modeInstructions 决定，
    // 否则 Code 模式 + 缺少 apply_patch 时系统提示会同时出现 Code 模式与只读模式两种说法。
    "No file editing tool (apply_patch) is available in this request, so do not modify files or claim that you modified them."
  ];
  // OpenCode: 工具说明只保留所提到的工具本轮确实发送了的条目，避免描述模型看不到参数定义的工具
  const describedToolNames = ["list_directory", "find_files", "search_files", "read_files", "get_diagnostics", "lsp"];
  const toolInstructions = (availableTools.length > 0 ? [
    "The user-selected mode determines which tools are available. Never infer a different mode or claim to have capabilities that are not present in the request.",
    "Within the selected mode, answer directly when the request does not require workspace evidence or an action. Use tools only when they materially improve correctness or complete the requested workspace task.",
    "Use list_directory when you know a directory and need a shallow view of what it contains. Use find_files instead for recursive filename/path-pattern discovery.",
    "Use find_files when you know a filename, extension, or path shape but do not know the exact path. It searches paths only, never file contents. If the exact path is already known, skip find_files.",
    "Batch independent path patterns together in one find_files call. Narrow broad discovery with path/exclude before increasing result limits.",
    "After find_files identifies likely files, prefer search_files on those specific files instead of widening the search back to their parent directory unless cross-file search is actually needed.",
    "Choose navigation by what you are locating: use find_files for file/path shapes, search_files for raw text/content, and lsp for code symbols and semantic relationships. After any of them locates the relevant implementation, use read_files for the actual source details.",
    "Use lsp workspace_symbols/document_symbols when navigating named code symbols, definition/references/implementation for semantic relationships, and hover for type/signature/JSDoc information. Prefer lsp over grep when the question is about which symbol a use site actually resolves to.",
    "LSP results depend on language providers and their currently active/open projects. Inspect lsp provider_state/project_anchor/project_anchor_source/warmup_performed/semantic_result_inconclusive metadata before interpreting an empty result. provider_state=ready means this call returned semantic data; provider_state=unknown means the public VS Code API could not distinguish no provider from no semantic result. project_anchor_source=explicit means the anchor came from the requested path; project_anchor_source=warmup_candidate means OpenCode selected a heuristic file only to activate a likely language project and it must not be treated as a semantic hit. An empty workspace_symbols result is inconclusive and must never be treated as proof that a symbol does not exist. Retry with a useful path anchor when known, or fall back to search_files for exact symbol text.",
    "Never use find_files to prove that a code symbol does or does not exist: find_files searches path names only, not declarations or file contents.",
    "Use search_files when you need to locate code by file contents, strings, configuration, error text, or regex patterns, then use read_files to inspect the relevant ranges; do not pretend you searched or read files without calling tools.",
    "search_files is literal by default. Use is_regex=true only when regex semantics are actually needed, and narrow broad searches with path/include/exclude.",
    "If a tool returns an error or timeout, do not repeat the identical call unchanged. Narrow its scope, adjust the input, choose a more targeted tool, or explain the blocker.",
    "find_files, search_files, and lsp locate different kinds of targets; none substitutes for read_files when implementation details are needed.",
    "When several independent files or ranges are known, request them together in one read_files call.",
    "For large files, prefer targeted line ranges and follow next_start_line only when needed.",
    "Use get_diagnostics for structured editor/language-service errors and warnings, especially after edits or builds."
  ] : []).filter((line) => describedToolNames.every((name) => availableToolNames.has(name) || !new RegExp(`\\b${name}\\b`).test(line)));
  // tool-defer-step01: 加载时追加到末尾（不重排），已发送过的前缀保持不变，利于前缀缓存。
  const deferredByName = new Map(deferredTools.map((tool) => [tool.name, tool]));
  const loadedDeferred = /* @__PURE__ */ new Set();
  const loadDeferredTools = (names) => {
    const added = [];
    for (const name of names) {
      const tool = deferredByName.get(name);
      if (!tool || loadedDeferred.has(name)) continue;
      loadedDeferred.add(name);
      advertisedTools.push(tool);
      tools.push({ type: "function", function: { name: tool.name, description: tool.description ?? "", parameters: paramsOf(tool) } });
      codexTools.push({ type: "function", name: tool.name, description: tool.description ?? "", parameters: paramsOf(tool) });
      anthropicTools.push({ name: tool.name, description: tool.description ?? "", input_schema: paramsOf(tool) });
      added.push(tool);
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
      const wanted = new Set(names.map((name) => name.toLowerCase()));
      matched = deferredTools.filter((tool) => wanted.has(tool.name.toLowerCase()));
    }
    if (query) {
      const terms = query.split(/[^a-z0-9_\u4e00-\u9fff]+/).filter(Boolean);
      const scored = pending.filter((tool) => !matched.includes(tool)).map((tool) => {
        const name = tool.name.toLowerCase();
        const text = String(tool.description ?? "").toLowerCase();
        let score = 0;
        for (const term of terms) score += (name.includes(term) ? 3 : 0) + (text.includes(term) ? 1 : 0);
        return { tool, score };
      }).filter((item) => item.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
      matched.push(...scored.map((item) => item.tool));
    }
    if (!matched.length) {
      return `No matching tools. ${pending.length ? `Not loaded yet: ${pending.map((tool) => tool.name).join(", ")}` : "All tools are already loaded."}`;
    }
    loadDeferredTools(matched.map((tool) => tool.name));
    return [
      `Loaded ${matched.length} tool(s); they are callable from your next step:`,
      ...matched.map((tool) => `- ${tool.name}: ${String(tool.description ?? "").replace(/\s+/g, " ").trim()}\n  parameters: ${JSON.stringify(tool.inputSchema ?? { type: "object", properties: {} })}`)
    ].join("\n");
  };
  return { externalToolNames, availableTools, availableToolNames, advertisedTools, deferredTools, loadDeferredTools, searchDeferredTools, tools, codexTools, anthropicTools, editingInstructions, toolInstructions, enableGeminiSchemas, geminiSchemasActive, restoreToolArguments };
}

export { DEFER_TOOLS_MIN, TOOL_SEARCH_TOOL_NAME, CORE_TOOL_NAMES, MAX_API_TOOLS, SUBAGENT_TOOL_NAME, SUBAGENT_FORK_TOOL_NAME, SEND_MESSAGE_TOOL_NAME, LIST_AGENTS_TOOL_NAME, WAIT_AGENT_TOOL_NAME, INTERRUPT_AGENT_TOOL_NAME, LIST_SUBAGENT_MODELS_TOOL_NAME, SUBAGENT_TOOL_NAMES, SUBAGENT_READ_TOOLS, SUBAGENT_INSTRUCTIONS, SUBAGENT_TOOL, SUBAGENT_FORK_TOOL, subagentMaxDepthOf, subagentModelChoicesOf, buildAgentToolCatalog };

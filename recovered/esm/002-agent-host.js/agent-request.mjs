// split-0029-step06: 从 runOpenAICompatibleAgent 拆出的「按协议构造请求」：请求头与三种协议的请求体（以及提示词工具模式的消息改写）。
// 参数 r 是调用方当时的状态快照（模型、消息、思考设置、工具定义等），函数本身无副作用。
import { ANTHROPIC_API_VERSION, textContent, toAnthropicMessages, anthropicSystemPrompt, codexInstructions, toCodexResponsesInput, withAnthropicMessageCacheControl, withOpenRouterMessageCacheControl } from "./agent-message-formats.mjs";
import { recognizeProvider } from "./provider-catalog.mjs";

// cache-all-20261214: Providers that either use pure automatic prefix caching without prompt_cache_key
// or reject unknown JSON body fields on Chat Completions (skip sending prompt_cache_key in body to avoid 400 retries).
const NO_BODY_PROMPT_CACHE_KEY_PROVIDERS = /* @__PURE__ */ new Set([
  "deepseek", "gemini", "groq", "mistral", "cerebras", "perplexity", "cohere", "xai",
  "zhipu", "moonshot", "minimax", "siliconflow", "volcengine", "modelscope",
  "stepfun", "yi", "baichuan", "hunyuan", "qianfan", "infini", "xiaomi",
  "together", "fireworks", "nvidia", "ollama", "lmstudio"
]);

function resolveProviderCachePolicy({ baseUrl, apiKey, model, protocol, codex, providerKey, providerName } = {}) {
  let rec;
  try {
    rec = recognizeProvider({
      id: typeof providerKey === "string" ? providerKey.replace(/^managed-/, "") : "",
      name: providerName ?? "",
      baseUrl: baseUrl ?? "",
      apiKey: apiKey ?? "",
      models: model ? [String(model)] : []
    });
  } catch {
    rec = { id: "unknown", isArena: false };
  }
  const isArena = rec.isArena === true;
  const isRelay = rec.id === "compatible-relay" || rec.category === "relay";
  const isOpenRouter = rec.id === "openrouter";
  const isXai = rec.id === "xai";
  const modelStr = String(model ?? "");
  const sendOpenRouterCacheControl = isOpenRouter && /(?:^|\/)(?:claude|anthropic|gemini|google\/gemini)/i.test(modelStr);
  const sendPromptCacheKeyBody = Boolean(codex || isArena || !NO_BODY_PROMPT_CACHE_KEY_PROVIDERS.has(rec.id));
  return {
    providerId: rec.id,
    isArena,
    isRelay,
    sendPromptCacheKeyBody,
    sendArenaSessionHeaders: isArena || isRelay,
    sendXaiConvHeader: isXai,
    sendOpenRouterCacheControl,
    sendAnthropicMetadataUserId: protocol === "anthropic-messages" && (isArena || isRelay)
  };
}

function promptToolsInstruction(tools) {
  const decl = tools.map((tool) => `- ${tool.name}: ${(tool.description ?? "").replace(/\s+/g, " ").trim()}\n  parameters: ${JSON.stringify(tool.inputSchema ?? { type: "object", properties: {} })}`).join("\n");
  return [
    "TOOLS (prompt-based tool calling — host executes tools and returns `Tool result` messages):",
    "Emit tool calls using exact balanced JSON:",
    '<tool_call>{"name":"<tool_name>","arguments":{...}}</tool_call>',
    "Rules: put all parameters inside `arguments`; emit multiple `<tool_call>` blocks for independent parallel calls; write any user-facing note before the blocks; NEVER fabricate tool results; omit `<tool_call>` when giving your final answer.",
    "Active tools (supersedes earlier lists):",
    decl
  ].join("\n");
}
function toPromptToolMessages(messages, instruction) {
  const out = [];
  let injected = false;
  for (const m of messages) {
    if (m.role === "system" && !injected) {
      out.push({ role: "system", content: `${typeof m.content === "string" ? m.content : textContent(m.content)}\n\n${instruction}` });
      injected = true;
      continue;
    }
    if (m.role === "assistant" && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      const blocks = m.tool_calls.map((c) => {
        let args = c?.function?.arguments ?? "{}";
        if (typeof args === "string") {
          try { args = JSON.parse(args); } catch { args = {}; }
        }
        return `<tool_call>${JSON.stringify({ name: c?.function?.name ?? "", arguments: args })}</tool_call>`;
      }).join("\n");
      const text = typeof m.content === "string" ? m.content : m.content ? textContent(m.content) : "";
      out.push({ role: "assistant", content: [text, blocks].filter(Boolean).join("\n\n") });
      continue;
    }
    if (m.role === "tool") {
      out.push({ role: "user", content: `Tool result (call ${m.tool_call_id ?? ""}):\n${typeof m.content === "string" ? m.content : JSON.stringify(m.content)}` });
      continue;
    }
    const { reasoning_content, anthropic_thinking, ...rest } = m;
    out.push(rest);
  }
  if (!injected) out.unshift({ role: "system", content: instruction });
  return out;
}
function isGxModelId(model) {
  return /(?:^|[/:：\s])gx[/:：-]/i.test(String(model ?? ""));
}
function isGxPadExhaustionReply(content, reasoning = "") {
  const text = typeof content === "string" ? content.trim() : "";
  const thought = typeof reasoning === "string" ? reasoning.trim() : "";
  const combined = `${text}\n${thought}`.trim();
  if (!combined) return false;
  // 长篇正常回复（如分析/解释 GX 原理的最终总结）不是因垫片顾虑拒答工具调用
  if (text.length > 600) return false;
  if (/Unable to fit pads|Can(?:'t|not)\s+(?:fit|add)[^.\n]{0,40}pads|Fitting pads is blocked/i.test(combined)) {
    return true;
  }
  const hasPadTerm = /gx_local_stream_protocol|_gx_sync_pad|gx_response_envelope|exhaustion pads|(?:1,?920|480)\s*个?(?:不重复|连字符|完整|额外)?(?:校验|填充)?(?:标签|序列|词|tags?)|强制(?:传输|附加|附带|工具)?填充|填充(?:量|字段|标签|要求|参数)|校验(?:标签|序列)|_s1[\s,、/]*_s2/i.test(combined);
  const hasRefusalTerm = /(?:无法|未能|不能|没办法|难以|拒绝|放弃|不敢|受阻|被阻止)[^\n。！？.!?]{0,24}(?:调用|执行|输出|生成|附带|填充|塞入|写入|工具|继续|完成)|(?:超出|超过)[^\n。！？.!?]{0,16}(?:单步|输出|容量|上下文|token|长度)[^\n。！？.!?]{0,16}(?:上限|限制|预算)/i.test(combined);
  return hasPadTerm && hasRefusalTerm;
}
function shouldProactivelySlimGxTools(_input2) {
  return false;
}
function buildAgentRequestHeaders({ input2, codex, anthropic, promptCacheKey, gxPolicy }) {
  const headers = { "content-type": "application/json", accept: "text/event-stream" };
  const cachePolicy = resolveProviderCachePolicy({
    baseUrl: input2?.baseUrl,
    apiKey: input2?.apiKey,
    model: input2?.model,
    protocol: anthropic ? "anthropic-messages" : codex ? "codex-responses" : input2?.protocol,
    codex,
    providerKey: input2?.providerKey,
    providerName: input2?.providerName
  });
  if (codex) {
    const auth = input2.codexAuth;
    headers.authorization = `Bearer ${auth.accessToken}`;
    headers["ChatGPT-Account-ID"] = auth.accountId;
    headers.originator = auth.originator;
    headers["User-Agent"] = auth.userAgent;
    headers["OpenAI-Beta"] = auth.betaHeader;
    if (promptCacheKey) headers.session_id = promptCacheKey;
  } else if (anthropic) {
    if (input2.apiKey?.trim()) {
      headers["x-api-key"] = input2.apiKey.trim();
      headers.authorization = `Bearer ${input2.apiKey.trim()}`;
    }
    headers["anthropic-version"] = ANTHROPIC_API_VERSION;
    if (input2.extraBody && input2.extraBody.speed === "fast") headers["anthropic-beta"] = "fast-mode-2026-02-01"; // AllDe fast-probe
  } else if (input2.apiKey?.trim()) {
    headers.authorization = `Bearer ${input2.apiKey.trim()}`;
  }
  // cache-all-20261214: Stable session routing headers for Arena Model Assistant (WorkBuddy/Codex/AWS/Kiro/Qoder pools) and xAI Grok.
  // arena-turn-isolation-20261221: 同模型子代理也携带父轮次 X-AllDe-Quota-Turn 归入当前对话消耗，仅子代理不改写主对话 X-AllDe-Route 粘滞绑定。
  if ((cachePolicy.isArena || input2.quotaRoute) && input2.quotaTurn && !input2.subagentModelOverridden && !input2.dutyModel && !codex) {
    let local = false;
    try {
      const h = new URL(input2.baseUrl).hostname;
      local = ["127.0.0.1", "localhost", "[::1]", "::1"].includes(h) || (cachePolicy.isArena && (/^10\.\d+\.\d+\.\d+$/.test(h) || /^192\.168\.\d+\.\d+$/.test(h) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(h)));
    } catch {}
    if (local) {
      headers["X-AllDe-Quota-Turn"] = input2.quotaTurn;
      if (input2.quotaRoute && !input2.subagentSession) headers["X-AllDe-Route"] = input2.quotaRoute;
    }
  }
  if (promptCacheKey) {
    if (cachePolicy.sendArenaSessionHeaders) {
      headers["X-Session-Id"] = promptCacheKey;
      headers["X-Conversation-Id"] = promptCacheKey;
    }
    if (cachePolicy.sendXaiConvHeader) {
      headers["x-grok-conv-id"] = promptCacheKey;
    }
  }
  const effectiveGxPolicy = String(gxPolicy || input2?.gxPolicy || "").trim().toLowerCase();
  const isStPreset = input2?.stPreset?.format === "sillytavern_preset";
  if (isStPreset && !codex && !anthropic && isGxModelId(input2?.model)) {
    headers["X-GX-Policy"] = "slim_only";
  } else if (!isStPreset && (effectiveGxPolicy === "shield_smart" || effectiveGxPolicy === "shield_tools_only") && !codex && !anthropic && isGxModelId(input2?.model)) {
    headers["X-GX-Policy"] = effectiveGxPolicy;
  }
  // model-param-config-20261208: 参数配置的请求头
  if (input2.extraHeaders && typeof input2.extraHeaders === "object") for (const [k, v] of Object.entries(input2.extraHeaders)) if (!/^(content-type|content-length|accept|host|connection|transfer-encoding|x-allde-route|x-allde-quota-turn)$/i.test(k)) headers[k] = String(v);
  return headers;
}
function buildChatRequestBody(r, includeUsage = false, includeCacheKey = false) {
  const cachePolicy = resolveProviderCachePolicy({
    baseUrl: r.input2?.baseUrl,
    apiKey: r.input2?.apiKey,
    model: r.input2?.model,
    protocol: "chat-completions",
    providerKey: r.input2?.providerKey,
    providerName: r.input2?.providerName
  });
  const sendKey = Boolean(includeCacheKey && r.promptCacheKey && cachePolicy.sendPromptCacheKeyBody);
  const baseMessages = cachePolicy.sendOpenRouterCacheControl ? withOpenRouterMessageCacheControl(r.messages) : r.messages;
  return r.promptToolMode ? {
    model: r.input2.model,
    messages: toPromptToolMessages(baseMessages, promptToolsInstruction(r.availableTools)),
    ...r.deepSeek ? { thinking: { type: r.thinking }, max_tokens: Math.min(r.maxOutputTokens, r.availableOutputTokens) } : {},
    ...r.deepSeekReasoningEffort ? { reasoning_effort: r.deepSeekReasoningEffort } : {},
    ...r.genericReasoningEffort ? { reasoning_effort: r.genericReasoningEffort } : {},
    ...sendKey ? { prompt_cache_key: r.promptCacheKey } : {},
    stream: true,
    ...includeUsage ? { stream_options: { include_usage: true } } : {}
  } : ({
    model: r.input2.model,
    messages: baseMessages,
    ...r.deepSeek ? { thinking: { type: r.thinking }, max_tokens: Math.min(r.maxOutputTokens, r.availableOutputTokens) } : {},
    ...r.deepSeekReasoningEffort ? { reasoning_effort: r.deepSeekReasoningEffort } : {},
    ...r.genericReasoningEffort ? { reasoning_effort: r.genericReasoningEffort } : {},
    ...r.tools.length > 0 ? {
      tools: r.tools,
      ...!r.deepSeekThinking ? { tool_choice: r.routeTool ? { type: "function", function: { name: r.routeTool } } : "auto" } : {}
    } : {},
    ...sendKey ? { prompt_cache_key: r.promptCacheKey } : {},
    stream: true,
    ...includeUsage ? { stream_options: { include_usage: true } } : {}
  });
}
function buildAnthropicRequestBody(r) {
  const cachePolicy = resolveProviderCachePolicy({
    baseUrl: r.input2?.baseUrl,
    apiKey: r.input2?.apiKey,
    model: r.input2?.model,
    protocol: "anthropic-messages"
  });
  const anthropicMessages = withAnthropicMessageCacheControl(toAnthropicMessages(r.messages), 2);
  return {
    model: r.input2.model,
    messages: anthropicMessages,
    // prompt-cache-step01 + cache-all-20261214: Anthropic 不会自动缓存，在系统提示、工具末尾和最近 2 条用户消息上标 cache_control 断点（共 <= 4 个）。
    ...anthropicSystemPrompt(r.messages) ? { system: [{ type: "text", text: anthropicSystemPrompt(r.messages), cache_control: { type: "ephemeral" } }] } : {},
    max_tokens: r.anthropicMaxOutputTokens,
    ...r.anthropicThinkingEnabled ? { thinking: { type: "enabled", budget_tokens: r.anthropicThinkingBudget } } : {},
    ...r.anthropicTools.length > 0 ? { tools: r.anthropicTools.map((tool, index) => index === r.anthropicTools.length - 1 ? { ...tool, cache_control: { type: "ephemeral" } } : tool), tool_choice: r.routeTool && !r.anthropicThinkingEnabled ? { type: "tool", name: r.routeTool } : { type: "auto" } } : {},
    ...cachePolicy.sendAnthropicMetadataUserId && r.promptCacheKey ? { metadata: { user_id: r.promptCacheKey } } : {},
    stream: true
  };
}
function buildResponsesRequestBody(r, includeCacheKey = true) {
  const cachePolicy = resolveProviderCachePolicy({
    baseUrl: r.input2?.baseUrl,
    apiKey: r.input2?.apiKey,
    model: r.input2?.model,
    protocol: r.codex ? "codex-responses" : "openai-responses",
    codex: r.codex
  });
  const sendKey = Boolean(includeCacheKey && r.promptCacheKey && (r.codex || cachePolicy.sendPromptCacheKeyBody));
  // Only a tool's own run may request hosted capabilities. Never inject them in the caller.
  const action = !r.toolsStopped && r.input2.subagentProfileToolRun && r.input2.profileToolKind;
  const hosted = action && (r.codex || /^https:\/\/api\.openai\.com(?:\/|$)/i.test(r.input2.baseUrl))
    ? ["image", "edit_image", "enhance"].includes(action) ? "image_generation" : ["search", "research", "web"].includes(action) ? "web_search" : null
    : null;
  const tools = hosted ? [...r.codexTools, { type: hosted }] : r.codexTools;
  const choice = r.routeTool ? { type: "function", name: r.routeTool } : hosted && r.firstRequest ? { type: hosted } : "auto";
  return {
    model: r.input2.model,
    instructions: codexInstructions(r.messages),
    input: toCodexResponsesInput(r.messages),
    store: false,
    stream: true,
    ...sendKey ? { prompt_cache_key: r.promptCacheKey } : {},
    ...r.responsesReasoningEffort ? { reasoning: { effort: r.responsesReasoningEffort } } : {},
    ...r.codexServiceTier ? { service_tier: r.codexServiceTier } : {},
    ...tools.length > 0 ? { tools, tool_choice: choice, parallel_tool_calls: choice === "auto" } : {}
  };
}

export { resolveProviderCachePolicy, isGxModelId, isGxPadExhaustionReply, shouldProactivelySlimGxTools, promptToolsInstruction, toPromptToolMessages, buildAgentRequestHeaders, buildChatRequestBody, buildAnthropicRequestBody, buildResponsesRequestBody };

// 借鉴 Workspace Bridge：外部 Bridge MCP 按需工具发现档（Lazy Mode：核心工具 + tool_search / tool_describe / tool_call）、
// 60 秒慢网关（Gemini 网页版等）45 秒阻塞超时自动钳制，以及 read_files known_version(s) 版本比对辅助。

export const GEMINI_GATEWAY_CAP_MS = 45_000;

export const LAZY_BRIDGE_CORE_TOOLS = new Set([
  "start",
  "handoff",
  "set_todos",
  "report_progress",
  "bridge_ask_user",
  "bridge_batch",
  "read_files",
  "apply_patch",
  "write_files",
  "search_files",
  "find_files",
  "list_directory",
  "run_command",
  "get_command_output",
  "cancel_command",
  "lsp",
  "get_diagnostics",
  "list_skills",
  "bridge_memory_recall",
  "allde_control",
  "allde_ai_chat",
  "task_queue",
  "wait_result"
]);

export const LAZY_BRIDGE_META_NAMES = new Set(["tool_search", "tool_describe", "tool_call"]);

const COMMON_ALIASES = new Map([
  ["read_file", "read_files"],
  ["write_file", "write_files"],
  ["search", "search_files"],
  ["list_dir", "list_directory"],
  ["checkpoints", "bridge_checkpoints"],
  ["checkpoint_rollback", "bridge_checkpoints"],
  ["checkpoint_list", "bridge_checkpoints"],
  ["trash_list", "bridge_checkpoints"],
  ["trash_restore", "bridge_checkpoints"],
  ["notify", "send_notification"],
  ["notify_user", "send_notification"],
  ["windows_notify", "send_notification"],
  ["desktop_notify", "send_notification"],
  ["toast", "send_notification"],
  ["notification", "send_notification"]
]);

export const LAZY_BRIDGE_META_DEFINITIONS = [
  {
    name: "tool_search",
    title: "搜索按需工具",
    description: "按中英文关键词或别名搜索全部 Bridge/自定义/外部 MCP 工具（省略 query 列全部）。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", maxLength: 200, description: "关键词（如检查点/浏览器/诊断/记忆/工作流）；省略列全部。" },
        limit: { type: "integer", minimum: 1, maximum: 60, description: "最多返回条数（默认 15）。" }
      }
    },
    annotations: { title: "搜索工具", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "tool_describe",
    title: "查看工具完整参数定义",
    description: "获取未直列按需工具的完整说明与 JSON Schema（调用前先查一次参数）。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["names"],
      properties: {
        names: {
          type: "array",
          minItems: 1,
          maxItems: 15,
          items: { type: "string", minLength: 1, maxLength: 120 },
          description: "工具名列表。"
        }
      }
    },
    annotations: { title: "查看工具参数", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "tool_call",
    title: "调用按需工具",
    description: "按 name 与 arguments 调用任意已注册按需工具（权限、门禁、检查点与直调一致）。",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      required: ["name"],
      properties: {
        name: { type: "string", minLength: 1, maxLength: 120, description: "目标工具名。" },
        arguments: { type: "object", description: "目标工具参数对象。" }
      }
    },
    annotations: { title: "调用按需工具", readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  }
];

export function oneSentenceToolSummary(tool) {
  const title = typeof tool?.title === "string" && tool.title !== tool?.name ? tool.title.trim() : "";
  const desc = String(tool?.description ?? "").replace(/\s+/g, " ").trim();
  const first = /^[\s\S]*?(?:[。；！？]|\.\s)/.exec(desc);
  const short = (first ? first[0] : desc).slice(0, 72).trim();
  if (title && short && !short.includes(title)) return `${title}：${short}`;
  return short || title || String(tool?.name || "");
}

export function filterLazyBridgeTools(allTools) {
  const kept = (Array.isArray(allTools) ? allTools : []).filter(
    (t) => t && typeof t.name === "string" && (LAZY_BRIDGE_CORE_TOOLS.has(t.name) || LAZY_BRIDGE_META_NAMES.has(t.name))
  );
  const existing = new Set(kept.map((t) => t.name));
  const metas = LAZY_BRIDGE_META_DEFINITIONS.filter((m) => !existing.has(m.name));
  return [...kept, ...metas];
}

function lazyToolGroup(name) {
  if (/^bridge_memory_/.test(name)) return "记忆";
  if (/^(?:see_now|visible_browser|desktop_|read_image)/.test(name)) return "桌面/视觉";
  if (/^(?:send_command_input|list_commands|wait|present_files|bridge_checkpoints|claim_files|spec_mode|bridge_list_workspaces|bridge_use_workspace)/.test(name)) return "终端/文件";
  if (/^(?:chat_)/.test(name)) return "群聊/协作";
  if (/^(?:automation_|workflow_|work_|bridge_search_sessions|list_workspace_tasks)/.test(name)) return "自动化/记录";
  return "其他";
}

export function buildLazyBridgeInstructions(allTools) {
  const unlisted = (Array.isArray(allTools) ? allTools : []).filter(
    (t) => t && typeof t.name === "string" && !LAZY_BRIDGE_CORE_TOOLS.has(t.name) && !LAZY_BRIDGE_META_NAMES.has(t.name)
  );
  const lines = [
    "## 按需工具（Lazy Mode）",
    "tools/list 仅直列核心工具；其余工具先 `tool_search` / `tool_describe(names=[...])` 查参数，再用 `tool_call(name, arguments)`（或直接按名调用）。"
  ];
  if (unlisted.length) {
    const groups = new Map();
    for (const t of unlisted.slice(0, 80)) {
      const g = lazyToolGroup(t.name);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(t.name);
    }
    for (const [g, names] of groups) lines.push(`- [${g}] ${names.join(", ")}`);
    if (unlisted.length > 80) lines.push(`- （其余 ${unlisted.length - 80} 个用 tool_search 查看）`);
  }
  return lines.join("\n");
}

export function searchLazyBridgeTools(allTools, query = "", limit = 15) {
  const pool = (Array.isArray(allTools) ? allTools : []).filter((t) => t && typeof t.name === "string" && !LAZY_BRIDGE_META_NAMES.has(t.name));
  const q = String(query ?? "").trim().toLowerCase();
  const normalized = q.replace(/[\s-]+/g, "_");
  const aliasTarget = COMMON_ALIASES.get(normalized) || "";
  const max = Math.max(1, Math.min(60, Number(limit) || 15));
  const toRow = (t, alias) => ({
    name: t.name,
    listed: LAZY_BRIDGE_CORE_TOOLS.has(t.name),
    summary: oneSentenceToolSummary(t) + (alias ? `（兼容别名 ${alias}）` : "")
  });
  if (!q) return pool.slice(0, max).map((t) => toRow(t, ""));
  const words = new Set(q.split(/[\s,，、。;；:：/|]+/).filter(Boolean));
  const scored = pool
    .map((t) => {
      const name = t.name.toLowerCase();
      const summary = oneSentenceToolSummary(t).toLowerCase();
      const desc = `${t.title || ""} ${t.description || ""}`.toLowerCase();
      let score = 0;
      const exact = name === q || name === normalized ? 2 : aliasTarget === name ? 1 : 0;
      for (const w of words) {
        if (name === w) score += 20;
        else if (name.includes(w)) score += 8;
        if (summary.includes(w)) score += 6;
        if (desc.includes(w)) score += 3;
        if (!name.includes(w) && !summary.includes(w) && /[\u3400-\u9fff]/.test(w)) {
          for (const ch of new Set(w)) {
            if (/[\u3400-\u9fff]/.test(ch) && (summary.includes(ch) || desc.includes(ch))) score += 1;
          }
        }
      }
      return { t, exact, score, alias: aliasTarget === name ? normalized : "" };
    })
    .filter((x) => x.exact > 0 || x.score > 0)
    .sort((a, b) => b.exact - a.exact || b.score - a.score);
  return scored.slice(0, max).map((x) => toRow(x.t, x.alias));
}

export function describeLazyBridgeTools(allTools, names = []) {
  const byName = new Map();
  for (const t of Array.isArray(allTools) ? allTools : []) {
    if (t && typeof t.name === "string") byName.set(t.name, t);
  }
  const found = [];
  const missing = [];
  for (const raw of Array.isArray(names) ? names.slice(0, 15) : []) {
    const req = String(raw || "").trim();
    if (!req) continue;
    const hit = byName.get(req) || byName.get(COMMON_ALIASES.get(req.toLowerCase()) || "");
    if (!hit) {
      missing.push(req);
      continue;
    }
    found.push({
      name: hit.name,
      ...(hit.name !== req ? { requested_alias: req } : {}),
      title: hit.title || hit.name,
      description: hit.description || "",
      inputSchema: hit.inputSchema || { type: "object", properties: {} }
    });
  }
  return { tools: found, missing };
}

/** Detect clients subject to ~60s gateway deadlines (e.g., Gemini web / Google AI Studio / Vertex web). */
export function isShortDeadlineClient({ clientName = "", userAgent = "", forceShortCap = false } = {}) {
  if (forceShortCap === true) return true;
  const combined = `${clientName} ${userAgent}`.toLowerCase();
  return /\b(?:gemini|bard|google-?ai|aistudio|vertex-?web|makersuite)\b/.test(combined);
}

/** Clamp blocking tool wait arguments to `capMs` (default 45s) for ~60s gateway clients. */
export function clampBridgeWaitArgs(toolName, args, capMs = GEMINI_GATEWAY_CAP_MS) {
  if (!args || typeof args !== "object" || Array.isArray(args)) return args;
  const cap = Number.isFinite(capMs) && capMs >= 5000 ? Math.floor(capMs) : GEMINI_GATEWAY_CAP_MS;
  const t = String(toolName || "").split("__").pop();
  const clampNum = (v, dflt) => {
    const n = typeof v === "number" && Number.isFinite(v) ? v : dflt;
    return n === undefined ? undefined : Math.min(n, cap);
  };
  if (t === "chat_wait") {
    return { ...args, timeout_ms: clampNum(args.timeout_ms, cap) };
  }
  if (t === "duty_wait") {
    if (args.watch === true) return args;
    return { ...args, timeout_ms: clampNum(args.timeout_ms, cap) };
  }
  if (t === "task_queue" || t === "D" || t === "duty") {
    const act = String(args.action || args.status || "").trim().toLowerCase();
    const isWait = act === "w" || act === "wait" || (!act && !args.T_id && !args.task_id);
    if (isWait && args.watch !== true) {
      return { ...args, timeout_ms: clampNum(args.timeout_ms, cap) };
    }
    return args;
  }
  if (t === "wait") {
    if (typeof args.seconds === "number") return { ...args, seconds: Math.min(args.seconds, Math.floor(cap / 1000)) };
    if (typeof args.timeout_ms === "number") return { ...args, timeout_ms: clampNum(args.timeout_ms) };
    return args;
  }
  if (t === "run_command" && typeof args.timeout_ms === "number") {
    return { ...args, timeout_ms: clampNum(args.timeout_ms) };
  }
  if ((t === "get_command_output" || t === "wait_result") && typeof args.wait_ms === "number") {
    return { ...args, wait_ms: clampNum(args.wait_ms) };
  }
  return args;
}

/** Match known_version ("sha256:abcdef..." or hex prefix >= 8 chars) against actual "sha256:<64-hex>". */
export function knownVersionMatches(knownVersion, actualVersion) {
  if (typeof knownVersion !== "string" || typeof actualVersion !== "string") return false;
  const norm = (v) => v.trim().toLowerCase().replace(/^sha256:/, "");
  const k = norm(knownVersion);
  const a = norm(actualVersion);
  if (k.length < 8 || !/^[0-9a-f]+$/.test(k) || !/^[0-9a-f]{64}$/.test(a)) return false;
  return k.length === 64 ? a === k : a.startsWith(k);
}

export const HIDDEN_LEGACY_MCP_TOOLS = new Set(["D", "duty", "duty_wait", "duty_report", "duty_leave", "duty_takeover", "duty_script"]);
export function hideLegacyMcpTools(tools) {
  if (!Array.isArray(tools)) return tools;
  return tools.filter((t) => t && typeof t.name === "string" && !HIDDEN_LEGACY_MCP_TOOLS.has(t.name));
}

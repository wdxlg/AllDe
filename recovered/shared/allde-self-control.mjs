// allde-self-control.mjs — AllDe 全域自控与对话内联审批中心
// 让 AllDe 内的任意 AI（主对话、悬浮球、蓝图、团队协作、子代理、MCP）顺畅读写并打通 AllDe 全部功能与资产：
// 规则中心、项目规则文件、人设库与会话人设、团队与成员/岗位/画布/连线/便签/分组/接口、蓝图项目与节点、
// 自动化、工作流、工作项、记忆库、MCP 服务器、全局/工作区设置、主题、悬浮球、技能、插件、软件、斜杠指令、自定义工具、Hooks、工具开关、子代理、模型提供商与分组、底层状态与工作台命令。
// 安全铁律：只读查询直接返回（密钥自动脱敏）；高危写操作一律在对话内部通过工具权限确认卡片（allde_control_confirm）展示清晰 Diff / 新建预览，经用户批准后才真正落盘生效，绝不弹出遮罩模态弹窗。

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { getSharedSoftwareManager } from "./software-manager.mjs";

export const ALLDE_CONTROL_TOOL_NAME = "allde_control";

export const ALLDE_CONTROL_SENSITIVE_DOMAINS = new Set([
  "rules",
  "personas",
  "hooks",
  "custom_tools",
  "mcp",
  "providers",
  "storage"
]);

export function getAllDeControlPermissionCategory(domain) {
  return ALLDE_CONTROL_SENSITIVE_DOMAINS.has(String(domain || "").trim())
    ? "alldeSensitive"
    : "alldeControl";
}

function normalizeControlPermDecision(value) {
  return value === "allow" || value === "ask" || value === "deny" ? value : undefined;
}

function readEffectiveControlPermissions(callCtx, vscode) {
  const fromExplicit = callCtx?.permissionSettings;
  if (fromExplicit && typeof fromExplicit === "object") {
    const m = fromExplicit.mode;
    return {
      mode: m === "auto" || m === "fullAuto" || m === "readonly" ? m : "ask",
      categories: fromExplicit.categories && typeof fromExplicit.categories === "object" ? fromExplicit.categories : {},
      tools: fromExplicit.tools && typeof fromExplicit.tools === "object" ? fromExplicit.tools : {}
    };
  }
  const ownerId = typeof callCtx?.ownerId === "string" ? callCtx.ownerId : "";
  if (ownerId) {
    try {
      const snap = globalThis.__ocOwnerSessionCfg?.get?.(ownerId)?.perm;
      if (snap && typeof snap === "object") {
        const m = snap.mode;
        return {
          mode: m === "auto" || m === "fullAuto" || m === "readonly" ? m : "ask",
          categories: snap.categories && typeof snap.categories === "object" ? snap.categories : {},
          tools: snap.tools && typeof snap.tools === "object" ? snap.tools : {}
        };
      }
    } catch {}
  }
  try {
    const cfg = vscode?.workspace?.getConfiguration?.("allde");
    const rawMode = cfg?.get?.("chat.permissionMode", "ask");
    const cats = cfg?.get?.("chat.categoryPermissions", {});
    const tools = cfg?.get?.("chat.toolPermissions", {});
    return {
      mode: rawMode === "auto" || rawMode === "fullAuto" || rawMode === "readonly" ? rawMode : "ask",
      categories: cats && typeof cats === "object" && !Array.isArray(cats) ? cats : {},
      tools: tools && typeof tools === "object" && !Array.isArray(tools) ? tools : {}
    };
  } catch {
    return { mode: "ask", categories: {}, tools: {} };
  }
}

export function resolveAllDeControlPermission(domain, callCtx = {}, vscode = null) {
  const category = getAllDeControlPermissionCategory(domain);
  const categoryLabel = category === "alldeSensitive"
    ? "AllDe 核心配置（规则/人设/安全）"
    : "AllDe 操控（团队/画布/蓝图/设置）";
  const perm = readEffectiveControlPermissions(callCtx, vscode);
  const decLabel = { allow: "允许", ask: "询问", deny: "禁止" };

  // 优先级：单个工具（allde_control）> 类别（alldeControl / alldeSensitive）> 当前模式（ask / auto / fullAuto / readonly）
  const toolRule = normalizeControlPermDecision(perm.tools?.allde_control);
  if (toolRule) {
    return {
      decision: toolRule,
      category,
      categoryLabel,
      mode: perm.mode,
      source: "tool",
      reason: `AllDe 权限：工具 allde_control 设为${decLabel[toolRule]}`
    };
  }

  const catRule = normalizeControlPermDecision(perm.categories?.[category]);
  if (catRule) {
    return {
      decision: catRule,
      category,
      categoryLabel,
      mode: perm.mode,
      source: "category",
      reason: `AllDe 权限：${categoryLabel} 设为${decLabel[catRule]}`
    };
  }

  if (perm.mode === "readonly") {
    return {
      decision: "deny",
      category,
      categoryLabel,
      mode: perm.mode,
      source: "mode",
      reason: "AllDe 权限模式：只读（仅允许查询，禁止修改 AllDe 配置）"
    };
  }
  if (perm.mode === "fullAuto") {
    return {
      decision: "allow",
      category,
      categoryLabel,
      mode: perm.mode,
      source: "mode",
      reason: "AllDe 权限模式：全自动"
    };
  }
  if (perm.mode === "auto") {
    const decision = category === "alldeSensitive" ? "ask" : "allow";
    return {
      decision,
      category,
      categoryLabel,
      mode: perm.mode,
      source: "mode",
      reason: decision === "allow"
        ? "AllDe 权限模式：自动允许"
        : `AllDe 权限模式：自动允许下「${categoryLabel}」仍需确认（开启全自动或在权限设置中允许后可自动放行）`
    };
  }
  return {
    decision: "ask",
    category,
    categoryLabel,
    mode: "ask",
    source: "mode",
    reason: "AllDe 权限模式：每次询问"
  };
}

const CONTROL_DOMAINS = [
  "overview",
  "rules",
  "personas",
  "team",
  "blueprint",
  "automations",
  "workflows",
  "work",
  "memory",
  "mcp",
  "settings",
  "theme",
  "floatball",
  "skills",
  "plugins",
  "software",
  "commands",
  "custom_tools",
  "hooks",
  "tools",
  "subagents",
  "providers",
  "model_groups",
  "storage",
  "workbench_command"
];

const DOMAIN_LABELS = {
  overview: "AllDe 全局总览",
  rules: "规则中心与项目规则",
  personas: "人设库与入口人设",
  team: "团队协作、成员与画布",
  blueprint: "蓝图项目与节点画布",
  automations: "定时自动化任务",
  workflows: "工作流定义",
  work: "项目工作项",
  memory: "项目与全局记忆库",
  mcp: "外部 MCP 服务器",
  settings: "AllDe 与工作台设置",
  theme: "界面与图标主题",
  floatball: "桌面悬浮球配置",
  skills: "AI 技能库",
  plugins: "AI 插件管理",
  software: "本地软件与运行环境",
  commands: "自定义斜杠指令",
  custom_tools: "自定义工具",
  hooks: "生命周期 Hooks",
  tools: "内置与扩展工具开关",
  subagents: "子代理与模型工具配置",
  providers: "模型提供商配置",
  model_groups: "模型分组策略",
  storage: "AllDe 状态与配置存储",
  workbench_command: "AllDe 工作台命令"
};

const DOMAIN_ACTIONS = {
  overview: ["inspect", "help"],
  rules: ["inspect", "help", "upsert_rule", "toggle_rule", "delete_rule", "save_preset", "delete_preset", "select_preset", "bind_workspace", "save_library_rule", "delete_library_rule", "save_file_rule", "delete_file_rule"],
  personas: ["inspect", "help", "save", "create", "update", "activate", "select", "delete"],
  team: [
    "inspect", "help",
    "create_team", "select_team", "rename_team", "delete_team",
    "save_role", "delete_role",
    "save_member", "upsert_member", "delete_member",
    "place_node", "move_node", "add_node_instance", "remove_node",
    "connect_nodes", "disconnect_nodes",
    "save_provider", "save_note", "delete_provider", "board_add",
    "feed_port", "unfeed_port",
    "save_group", "delete_group",
    "set_team_rules", "set_team_mode"
  ],
  blueprint: [
    "inspect", "help",
    "create_project", "create_blank", "select_project", "rename_project", "delete_project",
    "add_node", "update_node", "rename_node", "delete_node", "duplicate_node", "toggle_node",
    "connect_nodes", "disconnect_nodes", "move_node",
    "save_group", "delete_group", "save_note", "save_provider", "delete_provider", "feed_port", "unfeed_port",
    "confirm_proposal", "reject_proposal", "start_node", "run", "start_all", "pause",
    "export_skill", "node_to_work_item"
  ],
  automations: ["inspect", "help", "create", "save", "update", "toggle", "delete", "run_now"],
  workflows: ["inspect", "help", "create", "save", "update", "delete"],
  work: ["inspect", "help", "create", "update", "delete", "save_project"],
  memory: ["inspect", "list", "search", "help", "append", "forget"],
  mcp: ["inspect", "list", "help", "save", "upsert", "toggle", "delete"],
  settings: ["inspect", "help", "set", "batch_set"],
  theme: ["inspect", "help", "set"],
  floatball: ["inspect", "help", "set", "toggle", "toggle_panel"],
  skills: ["inspect", "help", "create", "save", "toggle", "delete"],
  plugins: ["inspect", "help", "toggle"],
  software: ["inspect", "search", "sync", "updates", "help", "install", "upgrade", "uninstall", "bind_path"],
  commands: ["inspect", "help", "save", "delete"],
  custom_tools: ["inspect", "help", "save", "delete"],
  hooks: ["inspect", "help", "save"],
  tools: ["inspect", "help", "toggle"],
  subagents: ["inspect", "help", "save", "delete"],
  providers: ["inspect", "help", "save", "delete"],
  model_groups: ["inspect", "help", "save", "delete"],
  storage: ["inspect", "help", "set", "delete"],
  workbench_command: ["inspect", "help", "run"]
};

const READ_ACTIONS = new Set(["get", "list", "inspect", "read", "overview", "search", "status", "updates", "help"]);

export const ALLDE_CONTROL_TOOL_DEFINITION = {
  name: ALLDE_CONTROL_TOOL_NAME,
  title: "AllDe 全域互通与配置管理",
  description: [
    "一站式读取并操控 AllDe 全部功能模块与资产（rules / personas / team / blueprint / automations / workflows / work / memory / mcp / settings / theme / floatball / skills / plugins / software / commands / custom_tools / hooks / tools / subagents / providers / model_groups / storage / workbench_command）。",
    "只读操作（inspect/list/search/help）免确认且自动脱敏密钥；不确定某模块支持哪些 action 时可先调 {domain, action:'help'} 或 {domain, action:'inspect'}。",
    "所有修改/新建/删除操作会在对话内部展示原生工具权限确认卡片（修改显示行级 Diff，新建显示完整内容预览），用户点击允许后立即生效。",
    "常用示例：",
    "规则 {domain:'rules', action:'upsert_rule', preset:'chat'|'global', name, text, reason}；",
    "人设 {domain:'personas', action:'save', name, text, activate_for:'chat'|'collab'|'session'}；",
    "团队成员与画布 {domain:'team', action:'save_member'|'connect_nodes'|'save_note'|'save_provider'|'feed_port'|'save_group'|'create_team', ...}（save_member 设 model 前先 inspect 获取 availableModels 里的真实 {vendor,id}，或留空默认跟随 Chat 当前模型）；",
    "蓝图 {domain:'blueprint', action:'create_project'|'add_node'|'update_node'|'connect_nodes'|'run', ...}；",
    "设置/主题 {domain:'settings'|'theme', action:'set', key, value}。"
  ].join(""),
  inputSchema: {
    type: "object",
    additionalProperties: true,
    required: ["domain", "action"],
    properties: {
      domain: {
        type: "string",
        enum: CONTROL_DOMAINS,
        description: "要查看或操控的 AllDe 功能领域。"
      },
      action: {
        type: "string",
        description: "操作名。任意领域支持 inspect / help；写操作示例：rules(upsert_rule/toggle_rule/delete_rule/save_preset/select_preset/bind_workspace/save_file_rule)、personas(save/activate/delete)、team(create_team/save_role/save_member/delete_member/place_node/move_node/remove_node/connect_nodes/disconnect_nodes/save_provider/save_note/feed_port/unfeed_port/save_group/set_team_rules)、blueprint(create_project/add_node/update_node/delete_node/connect_nodes/disconnect_nodes/move_node/save_note/save_group/confirm_proposal/run/pause)、memory(inspect/search/append/forget)、mcp(inspect/save/toggle/delete)、settings(set/batch_set)。"
      },
      id: { type: "string", description: "目标条目 ID（如规则 ID、人设 ID、团队成员 ID、节点 ID/编号 N1、自动化 ID 等）。" },
      name: { type: "string", description: "名称（规则名、人设名、团队名、成员名、岗位名、节点名、便签名、技能名、指令名等）。" },
      text: { type: "string", description: "正文内容（规则文本、人设系统提示词、节点任务、便签内容、技能 SKILL.md、斜杠指令正文等）。" },
      key: { type: "string", description: "设置项键名（如 allde.chat.permissionMode）或存储键名。" },
      value: { description: "设置值或写入内容。" },
      preset: { type: "string", description: "规则组标识：'chat'（当前 Chat 规则组）、'global'（通用规则组）、规则组 ID 或规则组名称。" },
      scope: { type: "string", enum: ["global", "workspace", "user", "session", "all", "internal", "external"], description: "作用域（设置/文件用 global/workspace/user/session；规则可用 all/internal/external）。" },
      rule_scope: { type: "string", enum: ["all", "internal", "external"], description: "规则生效范围（domain=rules）：'all' 全部、'internal' 仅内部对话、'external' 仅外部 MCP。" },
      enabled: { type: "boolean", description: "启用或停用开关。" },
      activate_for: { type: "string", description: "保存人设或规则组后同时激活到的入口：'chat' | 'collab' | 'mcp' | 'session' | 'floatball'。" },
      patch: { type: "object", description: "结构化更新字段对象。" },
      reason: { type: "string", description: "向用户说明为什么要做这项修改（简明中文，显示在对话内联确认卡片中）。" }
    }
  },
  annotations: {
    title: "AllDe 全域互通与配置管理",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  }
};

const SECRET_KEY_RE = /(?:api[_-]?key|secret|password|passwd|access[_-]?token|refresh[_-]?token|bearer|private[_-]?key|authorization)/i;

function clip(value, max = 1200) {
  const s = typeof value === "string" ? value : JSON.stringify(value ?? null, null, 2);
  if (!s) return "（空）";
  return s.length > max ? `${s.slice(0, max)}\n…（共 ${s.length} 字）` : s;
}

function redactSecrets(value, depth = 0) {
  if (depth > 8 || value == null) return value;
  if (typeof value === "string") {
    if (/^(sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z_-]{20,})$/.test(value.trim())) {
      return `${value.slice(0, 5)}***${value.slice(-3)}`;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_RE.test(k) && v) {
        out[k] = typeof v === "string" && v.length > 6 ? `${v.slice(0, 3)}***` : "[已脱敏]";
      } else {
        out[k] = redactSecrets(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function safeFileSlug(name) {
  const clean = String(name || "").trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\.+$/, "");
  if (!clean || clean === "." || clean === "..") throw new Error("无效的名称。");
  return clean.slice(0, 80);
}

function writeAtomicUtf8(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, content, "utf8");
  fs.renameSync(tmp, filePath);
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}

export function isAllDeControlReadAction(action) {
  return READ_ACTIONS.has(String(action || "").trim().toLowerCase());
}

function toTextValue(value) {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

/**
 * 行级 Unified Diff 生成器（供对话内联确认卡片与悬浮球卡片清晰展示红删绿增差异）
 */
export function buildUnifiedLineDiff(beforeText, afterText, { context = 2, maxLines = 80 } = {}) {
  const aLines = toTextValue(beforeText).replace(/\r\n/g, "\n").split("\n");
  const bLines = toTextValue(afterText).replace(/\r\n/g, "\n").split("\n");
  if (aLines.length === 1 && aLines[0] === "" && bLines.length === 1 && bLines[0] === "") return "";

  let ops = [];
  if (aLines.length * bLines.length <= 160000) {
    const m = aLines.length;
    const n = bLines.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i][j] = aLines[i] === bLines[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (aLines[i] === bLines[j]) {
        ops.push({ type: " ", line: aLines[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        ops.push({ type: "-", line: aLines[i++] });
      } else {
        ops.push({ type: "+", line: bLines[j++] });
      }
    }
    while (i < m) ops.push({ type: "-", line: aLines[i++] });
    while (j < n) ops.push({ type: "+", line: bLines[j++] });
  } else {
    ops = [
      ...aLines.map((line) => ({ type: "-", line })),
      ...bLines.map((line) => ({ type: "+", line }))
    ];
  }

  const changedIdx = [];
  for (let k = 0; k < ops.length; k++) {
    if (ops[k].type !== " ") changedIdx.push(k);
  }
  if (!changedIdx.length) return "  （内容无实质变化）";

  const keep = new Uint8Array(ops.length);
  for (const idx of changedIdx) {
    const lo = Math.max(0, idx - context);
    const hi = Math.min(ops.length - 1, idx + context);
    for (let k = lo; k <= hi; k++) keep[k] = 1;
  }

  const out = [];
  let prevKept = -1;
  for (let k = 0; k < ops.length; k++) {
    if (!keep[k]) continue;
    if (prevKept >= 0 && k > prevKept + 1) out.push("@@ ... @@");
    out.push(`${ops[k].type} ${ops[k].line}`);
    prevKept = k;
    if (out.length >= maxLines) {
      out.push(`…（差异较长，已截断，共 ${changedIdx.length} 处改动）`);
      break;
    }
  }
  return out.join("\n");
}

function inferChangeKind(ch) {
  if (ch?.kind && ["create", "update", "delete", "toggle", "action"].includes(ch.kind)) return ch.kind;
  const bStr = ch?.before === undefined ? "" : toTextValue(ch.before).trim();
  const aStr = ch?.after === undefined ? "" : toTextValue(ch.after).trim();
  if (!bStr || /^（(?:新建|不存在|新文件|新技能|新建规则组|新建人设|新建岗位|新建成员)/.test(bStr)) return "create";
  if (!aStr || /^（(?:已删除|删除|从人设库删除|删除整个规则组|删除文件|删除技能目录)/.test(aStr)) return "delete";
  if (bStr.length <= 48 && aStr.length <= 48 && !bStr.includes("\n") && !aStr.includes("\n")) return "toggle";
  return "update";
}

function safeFence(content, lang = "") {
  const txt = String(content || "");
  const fence = txt.includes("```") ? "````" : "```";
  return `${fence}${lang}\n${txt}\n${fence}`;
}

/**
 * 将高风险配置变更格式化为对话内联工具权限确认卡片所需的直观 Markdown（修改显 Diff、新建显完整内容、删除显红删块）
 */
export function formatControlApprovalMarkdown(publicView) {
  const lines = [];
  const changes = Array.isArray(publicView.changes) ? publicView.changes : [];
  const titleText = String(publicView.title || "");
  const multi = changes.length > 1;
  if (!changes.length && publicView.reason) {
    lines.push(clip(publicView.reason, 140));
    return lines.join("\n").trim();
  }
  for (const ch of changes) {
    const kind = ch.kind || inferChangeKind(ch);
    const label = String(ch.label || "变更内容");
    if (kind === "create") {
      const body = clip(ch.after ?? "", 2200).trim();
      if (!multi && body && !body.includes("\n") && body.length <= 80) {
        const bareVal = body.replace(/^(?:名称|标题|团队|路径|文件)\s*[:：]\s*/, "").trim();
        if (bareVal && titleText.includes(bareVal)) continue;
      }
      if (multi) lines.push(`\n**${label}**`);
      if (body) lines.push(safeFence(body, ch.lang || ""));
    } else if (kind === "delete") {
      const body = clip(ch.before ?? "", 1800);
      const minusLines = body.replace(/\r\n/g, "\n").split("\n").map((l) => `- ${l}`).join("\n");
      if (multi) lines.push(`\n**${label}**`);
      lines.push(safeFence(minusLines, "diff"));
    } else if (kind === "toggle" || kind === "action") {
      const b = clip(ch.before ?? "（无）", 180).replace(/\s+/g, " ");
      const a = clip(ch.after ?? "（无）", 300).replace(/\s+/g, " ");
      const prefix = multi || !titleText.includes(label) ? `${label}：` : "";
      lines.push(`${prefix}\`${b}\` → \`${a}\``);
    } else {
      if (multi) lines.push(`\n**${label}**`);
      const diffText = ch.diff || buildUnifiedLineDiff(ch.before ?? "", ch.after ?? "");
      lines.push(safeFence(clip(diffText, 2600), "diff"));
    }
  }
  return lines.join("\n").trim();
}

/**
 * 创建全局唯一的 AllDe 自控与对话内联审批宿主（彻底移除模态弹窗，改为原生对话内联工具权限卡片 + 悬浮球内联卡片）
 */
export function createAllDeSelfControlHost(deps = {}) {
  const vscode = deps.vscode;
  const pendingPrompts = new Map();
  const sessionAllowedCategories = new Map();
  const historyLog = [];
  let customApprover = null; // 测试或自动化可注入受控审批钩子

  function getActiveControlPrompts() {
    return [...pendingPrompts.values()].map((entry) => ({ ...entry.publicView }));
  }

  function resolveControlPrompt({ promptId, approved, alwaysAllow = false, reason = "", source = "in_chat" } = {}) {
    const id = String(promptId || "").trim();
    const entry = pendingPrompts.get(id);
    if (!entry || entry.settled) return { ok: false, alreadySettled: true };
    entry.settled = true;
    pendingPrompts.delete(id);
    clearTimeout(entry.timer);
    try { entry.cancelSub?.dispose?.(); } catch {}
    try { entry.inlineCts?.cancel?.(); entry.inlineCts?.dispose?.(); } catch {}
    try {
      void Promise.resolve(vscode?.commands?.executeCommand?.("allde.notify.os.clear", { cancelKey: `ctrl:${id}` })).catch(() => {});
    } catch {}
    if (approved === true && alwaysAllow === true && entry.sessionKey && entry.permCategory) {
      let set = sessionAllowedCategories.get(entry.sessionKey);
      if (!set) {
        set = new Set();
        sessionAllowedCategories.set(entry.sessionKey, set);
      }
      set.add(entry.permCategory);
    }
    const decision = {
      approved: approved === true,
      alwaysAllow: approved === true && alwaysAllow === true,
      reason: String(reason || (approved ? (alwaysAllow ? "用户已批准并设为本对话此类始终允许" : "用户已批准") : "用户已拒绝")),
      source: String(source || "in_chat"),
      decidedAt: new Date().toISOString()
    };
    entry.resolve(decision);
    return { ok: true, ...decision };
  }

  async function requestControlApproval(spec, signal, callCtx = {}) {
    if (typeof customApprover === "function") {
      return await customApprover(spec);
    }
    const id = `ctrl_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const requester = spec.requester || { surface: "chat", surfaceLabel: "AI 对话", name: "AllDe AI", sessionId: "" };
    const domainLabel = DOMAIN_LABELS[spec.domain] || spec.domain || "AllDe 配置";
    const permCategory = spec.permCategory || getAllDeControlPermissionCategory(spec.domain);
    const sessionKey = String(callCtx?.sessionResource || callCtx?.ownerId || requester?.sessionId || "").trim();
    const changes = Array.isArray(spec.changes) ? spec.changes.map((c) => {
      const kind = inferChangeKind(c);
      const rawBefore = c?.before !== undefined ? toTextValue(c.before) : undefined;
      const rawAfter = c?.after !== undefined ? toTextValue(c.after) : undefined;
      const diff = kind === "update" && rawBefore !== undefined && rawAfter !== undefined
        ? buildUnifiedLineDiff(rawBefore, rawAfter)
        : undefined;
      return {
        kind,
        label: String(c?.label || "变更项"),
        lang: String(c?.lang || ""),
        before: rawBefore !== undefined ? clip(rawBefore, 1400) : undefined,
        after: rawAfter !== undefined ? clip(rawAfter, 2000) : undefined,
        ...(diff ? { diff: clip(diff, 2600) } : {})
      };
    }) : [];
    const publicView = {
      id,
      kind: "allde_control",
      domain: spec.domain,
      domainLabel,
      permCategory,
      title: String(spec.title || `修改 ${domainLabel}`),
      reason: String(spec.reason || "").trim(),
      requester: {
        surface: String(requester.surface || "chat"),
        surfaceLabel: String(requester.surfaceLabel || "AI 对话"),
        name: String(requester.name || "AllDe AI"),
        sessionId: String(requester.sessionId || ""),
        model: String(requester.model || "")
      },
      changes,
      createdAt: Date.now()
    };
    publicView.markdown = formatControlApprovalMarkdown(publicView);

    return await new Promise((resolve) => {
      const entry = {
        id,
        publicView,
        permCategory,
        sessionKey,
        settled: false,
        resolve,
        timer: null,
        cancelSub: null,
        inlineCts: null
      };
      entry.timer = setTimeout(() => {
        resolveControlPrompt({ promptId: id, approved: false, reason: "审批超时自动取消", source: "timeout" });
      }, 15 * 60 * 1000);
      entry.timer.unref?.();

      if (signal) {
        if (signal.aborted) {
          clearTimeout(entry.timer);
          resolve({ approved: false, reason: "请求已取消", source: "abort" });
          return;
        }
        const onAbort = () => resolveControlPrompt({ promptId: id, approved: false, reason: "请求已取消", source: "abort" });
        signal.addEventListener("abort", onAbort, { once: true });
        entry.cancelSub = { dispose: () => signal.removeEventListener("abort", onAbort) };
      }

      pendingPrompts.set(id, entry);

      // 1. 优先在当前对话流内使用原生工具权限确认卡片（allde_control_confirm），展示行级 Diff / 新建预览，无任何模态弹窗！
      // 2. 同时保留 pendingPrompts 供悬浮球内联卡片同步渲染，任一端点击立即联动结算。
      // 3. 若协作会话提供了行内审批回调（callCtx.requestInlineApproval），走协作对话内联卡片。
      // 4. 若无任何对话上下文（如纯外部 MCP 调用），绝不弹模态框，仅留在 pendingPrompts + 非阻塞通知等待确认。
      (async () => {
        if (typeof callCtx?.requestInlineApproval === "function") {
          try {
            const r = await callCtx.requestInlineApproval(publicView);
            if (!entry.settled && r && typeof r.approved === "boolean") {
              resolveControlPrompt({
                promptId: id,
                approved: r.approved === true,
                reason: r.reason || (r.approved ? "用户在对话内批准" : "用户在对话内拒绝"),
                source: "collab_inline"
              });
            }
          } catch {}
          return;
        }

        const toolToken = callCtx?.toolInvocationToken || globalThis.__ocCurrentToolToken || null;
        if (toolToken && typeof vscode?.lm?.invokeTool === "function") {
          const cts = typeof vscode?.CancellationTokenSource === "function" ? new vscode.CancellationTokenSource() : null;
          entry.inlineCts = cts;
          try {
            const res = await vscode.lm.invokeTool("allde_control_confirm", {
              input: {
                id,
                title: publicView.title,
                markdown: publicView.markdown,
                domain: spec.domain,
                permCategory
              },
              toolInvocationToken: toolToken
            }, cts?.token);
            if (!entry.settled) {
              const allowed = (res?.content || []).some((p) => String(p?.value ?? "").includes("__OC_CONTROL_ALLOWED__"));
              resolveControlPrompt({
                promptId: id,
                approved: allowed,
                reason: allowed ? "用户在对话内批准" : "用户在对话内拒绝",
                source: "in_chat"
              });
            }
          } catch (err) {
            if (!entry.settled) {
              const msg = String(err?.message || err || "");
              if (/not found|unknown tool|no tool|not registered/i.test(msg)) {
                // 工具尚未注册时停留在 pendingPrompts（供悬浮球/外部确认），不弹模态框
                return;
              }
              resolveControlPrompt({
                promptId: id,
                approved: false,
                reason: /cancel/i.test(msg) ? "用户在对话内取消" : `用户拒绝或取消（${msg}）`,
                source: "in_chat"
              });
            }
          }
          return;
        }

        // 无原生对话上下文时发送非阻塞通知，不弹出遮罩模态窗
        try {
          void Promise.resolve(vscode?.commands?.executeCommand?.("allde.notify.os", {
            title: `AllDe 配置变更待确认 · ${domainLabel}`,
            body: publicView.title,
            kind: "warning",
            cancelKey: `ctrl:${id}`
          })).catch(() => {});
        } catch {}
      })().catch((err) => {
        if (!entry.settled) {
          resolveControlPrompt({
            promptId: id,
            approved: false,
            reason: `确认流程异常：${err?.message || err}`,
            source: "error"
          });
        }
      });
    });
  }

  function getContext() { return deps.getContext?.() || deps.context; }
  function getBridge() { return deps.getBridge?.() || deps.bridge; }
  function getService() { return getBridge()?.automation || deps.service; }
  function getWorkspaceRoot(callCtx) {
    if (callCtx?.workspaceRoot) return callCtx.workspaceRoot;
    const f = globalThis.__ocActiveFolder?.() ?? vscode?.workspace?.workspaceFolders?.[0];
    return f?.uri?.fsPath || "";
  }
  function getAllDeHomeDir() {
    return path.join(os.homedir(), ".allde");
  }

  const FOLLOW_CHAT_MODEL_REF = { vendor: "allde-follow-chat", id: "follow-chat", name: "跟随 Chat 当前模型" };

  async function listAvailableRuntimeModels() {
    const out = [];
    const seen = new Set();
    const pushItem = (m) => {
      if (!m || typeof m.id !== "string" || !m.id.trim()) return;
      const vendor = String(m.vendor || "allde").trim();
      const id = m.id.trim();
      if (!vendor) return;
      const key = `${vendor}\0${id}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({
        vendor,
        id,
        name: String(m.name || id).trim(),
        group: String(m.group || m.detail || globalThis.__ocModelGroups?.get?.(id) || "").trim(),
        ...(m.identifier ? { identifier: String(m.identifier) } : {}),
        ...(m.family ? { family: String(m.family) } : {}),
        ...(m.duty ? { duty: true } : {})
      });
    };
    try {
      const list = await vscode?.commands?.executeCommand?.("allde.chat.listModels");
      if (Array.isArray(list)) {
        for (const m of list) pushItem(m);
      }
    } catch {}
    if (!out.length) {
      try {
        const list = await vscode?.lm?.selectChatModels?.({ vendor: "allde" });
        if (Array.isArray(list)) {
          for (const m of list) pushItem(m);
        }
      } catch {}
    }
    return out;
  }

  function resolveAvailableModelRef(rawModel, runtimeModels, opts = {}) {
    const { allowEmpty = false, defaultFollowChat = false } = opts;
    const followRef = { vendor: FOLLOW_CHAT_MODEL_REF.vendor, id: FOLLOW_CHAT_MODEL_REF.id };
    const isFollowToken = (s) => /^(default|auto|follow|follow-chat|allde-follow-chat|跟随|跟随\s*chat.*)?$/i.test(String(s || "").trim());

    if (rawModel == null || rawModel === "") {
      if (allowEmpty) return null;
      if (defaultFollowChat) return followRef;
      return null;
    }
    if (typeof rawModel === "string") {
      const trimmed = rawModel.trim();
      if (!trimmed) return allowEmpty ? null : (defaultFollowChat ? followRef : null);
      if (isFollowToken(trimmed)) return followRef;
    } else if (typeof rawModel === "object" && !Array.isArray(rawModel)) {
      if (String(rawModel.vendor || "").trim() === FOLLOW_CHAT_MODEL_REF.vendor || String(rawModel.id || "").trim() === FOLLOW_CHAT_MODEL_REF.id) {
        return followRef;
      }
    } else {
      throw new Error("模型参数格式无效，请传入 availableModels 中的 { vendor, id } 对象或模型 ID 字符串。");
    }

    let vendorHint = "";
    let idHint = "";
    let nameHint = "";
    if (typeof rawModel === "string") {
      idHint = rawModel.trim();
      nameHint = idHint;
      const sepIdx = idHint.search(/[/:]/);
      if (sepIdx > 0) {
        vendorHint = idHint.slice(0, sepIdx).trim();
      }
    } else {
      vendorHint = String(rawModel.vendor || rawModel.provider || rawModel.group || "").trim();
      idHint = String(rawModel.id || rawModel.model || rawModel.modelId || rawModel.name || "").trim();
      nameHint = String(rawModel.name || "").trim();
    }
    if (!idHint && !nameHint) {
      return allowEmpty ? null : (defaultFollowChat ? followRef : null);
    }

    const list = Array.isArray(runtimeModels) ? runtimeModels : [];
    if (!list.length) {
      if (typeof rawModel === "object" && rawModel.vendor && rawModel.id) {
        return { vendor: String(rawModel.vendor).trim(), id: String(rawModel.id).trim() };
      }
      return { vendor: vendorHint || "allde", id: idHint || nameHint };
    }

    const norm = (s) => String(s || "").trim().toLowerCase();
    const vLow = norm(vendorHint);
    const idLow = norm(idHint);
    const nameLow = norm(nameHint || idHint);
    const tailFromSlash = (s) => {
      const i = s.indexOf("/");
      return i > 0 ? s.slice(i + 1).trim() : "";
    };
    const idTailLow = norm(tailFromSlash(idHint));
    const combinedSlash = vLow && idLow && !idLow.startsWith(vLow + "/") ? `${vLow}/${idLow}` : "";
    const combinedColon = vLow && idLow && !idLow.startsWith(vLow + ":") ? `${vLow}:${idLow}` : "";

    const pick = (pred) => list.find(pred) || null;
    const pickUnique = (pred) => {
      const hits = list.filter(pred);
      return hits.length === 1 ? hits[0] : null;
    };

    let hit =
      // 1. 精确匹配 { vendor, id }
      (vendorHint && idHint ? pick((m) => m.vendor === vendorHint && m.id === idHint) : null) ||
      (vLow && idLow ? pick((m) => norm(m.vendor) === vLow && norm(m.id) === idLow) : null) ||
      // 2. 精确匹配 id / identifier / vendor+id 组合
      pick((m) => m.id === idHint || (m.identifier && m.identifier === idHint)) ||
      pick((m) => norm(m.id) === idLow || (m.identifier && norm(m.identifier) === idLow)) ||
      (combinedSlash ? pick((m) => norm(m.id) === combinedSlash || norm(m.name) === combinedSlash) : null) ||
      (combinedColon ? pick((m) => norm(m.id) === combinedColon) : null) ||
      // 3. vendorHint 实际是分组名/供应商显示名（如 gx），匹配同组内 id/name/后缀
      (vLow ? pick((m) => norm(m.group) === vLow && (
        norm(m.id) === idLow ||
        norm(m.name) === idLow ||
        norm(m.name) === nameLow ||
        (idTailLow && (norm(m.id) === idTailLow || norm(m.name) === idTailLow)) ||
        norm(m.id).endsWith("/" + idLow) ||
        norm(m.id).endsWith(":" + idLow) ||
        (idTailLow && (norm(m.id).endsWith("/" + idTailLow) || norm(m.id).endsWith(":" + idTailLow)))
      )) : null) ||
      // 4. 精确匹配显示名 name（优先同组）
      (vLow ? pick((m) => norm(m.group) === vLow && norm(m.name) === nameLow) : null) ||
      pick((m) => norm(m.name) === nameLow) ||
      // 5. 唯一后缀匹配（如传入 "gemini-4-neon" 匹配唯一的 "gx/gemini-4-neon"）
      pickUnique((m) => norm(m.id).endsWith("/" + idLow) || norm(m.id).endsWith(":" + idLow)) ||
      (idTailLow ? pickUnique((m) => norm(m.id) === idTailLow || norm(m.name) === idTailLow || norm(m.id).endsWith("/" + idTailLow) || norm(m.id).endsWith(":" + idTailLow)) : null);

    if (hit) {
      return { vendor: hit.vendor, id: hit.id };
    }

    const rawLabel = typeof rawModel === "string" ? rawModel : JSON.stringify(rawModel);
    const sample = list.slice(0, 30).map((m) => `${m.vendor}/${m.id}${m.group ? ` [${m.group}]` : ""}${m.name && m.name !== m.id ? ` (${m.name})` : ""}`).join("；");
    throw new Error(`模型 ${rawLabel} 不在当前可用模型列表中（成员保存后会显示不可用）。请从 availableModels 中选择真实 { vendor, id }，或留空 / 传 "follow-chat" 以跟随 Chat 当前模型。当前可用模型（共 ${list.length} 个）：${sample}`);
  }

  function resolvePresetGroup(state, presetSpec) {
    const raw = String(presetSpec || "chat").trim();
    if (!raw || raw === "chat") {
      const id = state.chatPresetId || state.globalPresetId;
      return state.presets.find((p) => p.id === id) || state.presets[0] || null;
    }
    if (raw === "global") {
      return state.presets.find((p) => p.id === state.globalPresetId) || state.presets[0] || null;
    }
    return state.presets.find((p) => p.id === raw || p.name === raw) || null;
  }

  function listFileRules(wsRoot) {
    const dirs = [
      { scope: "user", dir: path.join(getAllDeHomeDir(), "rules") },
      ...(wsRoot ? [{ scope: "workspace", dir: path.join(wsRoot, ".allde", "rules") }] : [])
    ];
    const items = [];
    for (const { scope, dir } of dirs) {
      let files = [];
      try { files = fs.readdirSync(dir).filter((f) => /\.(md|mdc)$/i.test(f)).sort(); } catch { continue; }
      for (const f of files) {
        const full = path.join(dir, f);
        try {
          const content = fs.readFileSync(full, "utf8");
          items.push({ scope, name: f.replace(/\.(md|mdc)$/i, ""), file: full, content: clip(content, 4000) });
        } catch {}
      }
    }
    return items;
  }

  async function resolveCallerIdentity(callCtx = {}) {
    if (callCtx.callerIdentity) return callCtx.callerIdentity;
    try {
      const bus = globalThis.__ocAllDeAiBus;
      if (bus?.resolveCaller) return await bus.resolveCaller(callCtx);
    } catch {}
    const owner = String(callCtx.ownerId || "");
    if (owner.startsWith("native-chat:")) {
      return { surface: "chat", surfaceLabel: "主对话", name: "AllDe Chat AI", sessionId: owner };
    }
    return { surface: "mcp", surfaceLabel: "AI 助手", name: owner || "AllDe AI", sessionId: owner };
  }

  function recordAudit(entry) {
    historyLog.push({ ...entry, at: new Date().toISOString() });
    if (historyLog.length > 100) historyLog.splice(0, historyLog.length - 100);
  }

  async function requireApproval(callCtx, { domain, title, reason, changes, signal }) {
    const requester = await resolveCallerIdentity(callCtx);
    const perm = resolveAllDeControlPermission(domain, callCtx, vscode);
    const sessionKey = String(callCtx?.sessionResource || callCtx?.ownerId || requester?.sessionId || "").trim();

    if (perm.decision === "deny") {
      recordAudit({
        domain,
        title,
        requester,
        approved: false,
        reason: perm.reason,
        source: "permission_deny"
      });
      const err = new Error(`PERMISSION_DENIED: ${perm.reason}，未能执行「${title}」。`);
      err.code = "PERMISSION_DENIED";
      throw err;
    }

    if (perm.decision === "allow") {
      const autoVerdict = {
        approved: true,
        reason: perm.reason,
        source: "permission_auto",
        decidedAt: new Date().toISOString()
      };
      recordAudit({
        domain,
        title,
        requester,
        approved: true,
        reason: autoVerdict.reason,
        source: autoVerdict.source
      });
      return autoVerdict;
    }

    if (sessionKey && sessionAllowedCategories.get(sessionKey)?.has(perm.category)) {
      const sessVerdict = {
        approved: true,
        reason: "本对话已始终允许此类操作",
        source: "session_always",
        decidedAt: new Date().toISOString()
      };
      recordAudit({
        domain,
        title,
        requester,
        approved: true,
        reason: sessVerdict.reason,
        source: sessVerdict.source
      });
      return sessVerdict;
    }

    const verdict = await requestControlApproval({
      domain,
      permCategory: perm.category,
      title,
      reason,
      changes,
      requester
    }, signal, callCtx);
    recordAudit({
      domain,
      title,
      requester,
      approved: verdict.approved,
      reason: verdict.reason,
      source: verdict.source
    });
    if (!verdict.approved) {
      const err = new Error(`USER_REJECTED: 用户在对话内拒绝了「${title}」（${verdict.reason || "未批准"}）。请尊重用户决定，不要强行重试同一修改。`);
      err.code = "USER_REJECTED";
      throw err;
    }
    return verdict;
  }

  async function execute(rawArgs = {}, callCtx = {}) {
    const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
    const domain = String(args.domain || "overview").trim();
    const action = String(args.action || "inspect").trim();
    const reason = String(args.reason || "").trim();
    const signal = callCtx.signal;
    const service = getService();
    const context = getContext();
    const wsRoot = getWorkspaceRoot(callCtx);

    if (!CONTROL_DOMAINS.includes(domain)) {
      return { isError: true, structuredContent: { ok: false, error: "UNKNOWN_DOMAIN" }, content: [{ type: "text", text: `未知的 domain：${domain}。可选值：${CONTROL_DOMAINS.join(", ")}` }] };
    }

    const okResult = (data, note = "") => {
      const clean = redactSecrets(data);
      const textOut = note ? `${note}\n\n${JSON.stringify(clean, null, 2)}` : JSON.stringify(clean, null, 2);
      return {
        isError: false,
        structuredContent: { ok: true, domain, action, ...(typeof clean === "object" && clean ? clean : { value: clean }) },
        content: [{ type: "text", text: textOut }]
      };
    };

    try {
      if (action === "help") {
        return okResult({
          domain,
          label: DOMAIN_LABELS[domain],
          actions: DOMAIN_ACTIONS[domain] || ["inspect"],
          allDomains: CONTROL_DOMAINS
        }, `模块「${DOMAIN_LABELS[domain]}」支持的 action 列表：${(DOMAIN_ACTIONS[domain] || []).join(", ")}`);
      }

      // ==================== 0. OVERVIEW ====================
      if (domain === "overview") {
        const st = service?.read?.() || {};
        const chatCfg = vscode?.workspace?.getConfiguration?.("allde.chat");
        const fbCfg = vscode?.workspace?.getConfiguration?.("allde.floatBall");
        const wbCfg = vscode?.workspace?.getConfiguration?.("workbench");
        return okResult({
          domains: CONTROL_DOMAINS.map((d) => ({ domain: d, label: DOMAIN_LABELS[d], actions: DOMAIN_ACTIONS[d] || [] })),
          summary: {
            rulePresetsCount: (st.presets || []).length,
            activeGlobalPresetId: st.globalPresetId || "",
            activeChatPresetId: st.chatPresetId || "",
            personasCount: (st.personaLibrary || []).length,
            personaSelection: st.personaSelection || {},
            rolesCount: (st.roles || []).length,
            teamsCount: (globalThis.__ocCollabBusApi?.listTeams?.() || []).length,
            theme: wbCfg?.get?.("colorTheme") || "",
            chatPermissionMode: chatCfg?.get?.("permissionMode", "ask") || "ask",
            floatBallEnabled: fbCfg?.get?.("enabled", true) !== false,
            floatBallHotkey: fbCfg?.get?.("hotkey", "Ctrl+Alt+Space") || "",
            workspaceRoot: wsRoot || null,
            recentAuditCount: historyLog.length
          }
        }, "AllDe 全域互通总览（修改高危配置时会在对话内显示 Diff / 新建预览确认卡片）：");
      }

      // ==================== 1. RULES (规则中心 & .allde/rules) ====================
      if (domain === "rules") {
        if (!service) throw new Error("规则中心服务尚未就绪。");
        await service.ocEnsureChatDefaults?.().catch(() => {});
        const state = service.read();

        if (isAllDeControlReadAction(action)) {
          return okResult({
            globalPresetId: state.globalPresetId,
            chatPresetId: state.chatPresetId || "",
            presets: (state.presets || []).map((g) => ({
              id: g.id,
              name: g.name,
              version: g.version,
              rulesCount: (g.rules || []).length,
              rules: (g.rules || []).map((r) => ({
                id: r.id,
                name: r.name,
                enabled: r.enabled,
                scope: r.scope || "all",
                text: r.text,
                ...(r.libraryRuleId ? { libraryRuleId: r.libraryRuleId } : {})
              }))
            })),
            ruleLibrary: (state.ruleLibrary || []).map((l) => ({ id: l.id, name: l.name, text: l.text, version: l.version })),
            bindings: state.bindings || {},
            workspaces: state.workspaces || {},
            fileRules: listFileRules(wsRoot)
          });
        }

        if (action === "upsert_rule" || action === "add_rule" || action === "update_rule" || action === "create" || action === "update" || action === "save") {
          const group = resolvePresetGroup(state, args.preset || args.preset_id);
          if (!group) throw new Error(`找不到规则组：${args.preset || args.preset_id || "chat"}`);
          const ruleId = String(args.id || args.rule_id || "").trim();
          const ruleName = String(args.name || "").trim();
          const existingIdx = group.rules.findIndex((r) => (ruleId && r.id === ruleId) || (!ruleId && ruleName && r.name === ruleName));
          const existing = existingIdx >= 0 ? group.rules[existingIdx] : null;
          const finalName = ruleName || existing?.name || "";
          if (!finalName) throw new Error("缺少规则名称 name。");
          const finalText = args.text !== undefined ? String(args.text) : (existing?.text ?? "");
          const finalEnabled = typeof args.enabled === "boolean" ? args.enabled : (existing ? existing.enabled : true);
          const normRuleScope = (v, fb = "all") => (v === "internal" || v === "external" || v === "all") ? v : fb;
          const scopeLabel = (s) => s === "internal" ? "仅内部" : s === "external" ? "仅外部" : "全部";
          const prevScope = normRuleScope(existing?.scope, "all");
          const finalScope = normRuleScope(args.rule_scope ?? args.ruleScope ?? args.scope, prevScope);

          const beforeDoc = existing ? `状态：${existing.enabled ? "启用" : "停用"} · 范围：${scopeLabel(prevScope)}\n名称：${existing.name}\n\n${existing.text}` : undefined;
          const afterDoc = `状态：${finalEnabled ? "启用" : "停用"} · 范围：${scopeLabel(finalScope)}\n名称：${finalName}\n\n${finalText}`;

          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改规则" : "新建规则"}：「${finalName}」（${group.name}）`,
            reason,
            changes: [{
              kind: existing ? "update" : "create",
              label: `${group.name} › ${finalName}`,
              lang: "markdown",
              before: beforeDoc,
              after: afterDoc
            }],
            signal
          });

          const fresh = service.read();
          const targetGroup = resolvePresetGroup(fresh, group.id);
          if (!targetGroup) throw new Error("规则组在确认期间已被移除。");
          const nextRules = targetGroup.rules.map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled, ...(r.scope ? { scope: r.scope } : {}) }));
          const idx2 = nextRules.findIndex((r) => (existing && r.id === existing.id) || r.name === finalName);
          if (idx2 >= 0) {
            nextRules[idx2] = { ...nextRules[idx2], name: finalName, text: finalText, enabled: finalEnabled, scope: finalScope };
          } else {
            nextRules.push({ name: finalName, text: finalText, enabled: finalEnabled, scope: finalScope });
          }
          const saved = await service.savePreset({
            id: targetGroup.id,
            name: targetGroup.name,
            expected_version: targetGroup.version,
            rules: nextRules
          });
          return okResult({ preset: saved, updatedRuleName: finalName }, `用户已批准，规则「${finalName}」已保存到「${saved.name}」。`);
        }

        if (action === "toggle_rule" || action === "toggle") {
          const group = resolvePresetGroup(state, args.preset || args.preset_id);
          if (!group) throw new Error(`找不到规则组：${args.preset || args.preset_id || "chat"}`);
          const targetRule = group.rules.find((r) => (args.id && r.id === args.id) || (args.name && r.name === args.name));
          if (!targetRule) throw new Error(`在「${group.name}」中找不到规则：${args.id || args.name}`);
          const nextEnabled = typeof args.enabled === "boolean" ? args.enabled : !targetRule.enabled;

          await requireApproval(callCtx, {
            domain,
            title: `${nextEnabled ? "启用" : "停用"}规则：「${targetRule.name}」（${group.name}）`,
            reason,
            changes: [{
              label: `${group.name} › ${targetRule.name}`,
              before: targetRule.enabled ? "启用" : "停用",
              after: nextEnabled ? "启用" : "停用"
            }],
            signal
          });

          const fresh = service.read();
          const g2 = resolvePresetGroup(fresh, group.id);
          const nextRules = g2.rules.map((r) => ({
            id: r.id,
            name: r.name,
            text: r.text,
            enabled: r.id === targetRule.id ? nextEnabled : r.enabled,
            ...(r.scope ? { scope: r.scope } : {})
          }));
          const saved = await service.savePreset({ id: g2.id, name: g2.name, expected_version: g2.version, rules: nextRules });
          return okResult({ preset: saved, ruleId: targetRule.id, enabled: nextEnabled }, `用户已批准，规则「${targetRule.name}」已${nextEnabled ? "启用" : "停用"}。`);
        }

        if (action === "delete_rule" || action === "remove_rule") {
          const group = resolvePresetGroup(state, args.preset || args.preset_id);
          if (!group) throw new Error(`找不到规则组：${args.preset || args.preset_id || "chat"}`);
          const targetRule = group.rules.find((r) => (args.id && r.id === args.id) || (args.name && r.name === args.name));
          if (!targetRule) throw new Error(`在「${group.name}」中找不到规则：${args.id || args.name}`);

          await requireApproval(callCtx, {
            domain,
            title: `删除规则：「${targetRule.name}」（所属规则组：${group.name}）`,
            reason,
            changes: [{
              kind: "delete",
              label: `${group.name} › ${targetRule.name}`,
              before: `状态：${targetRule.enabled ? "启用" : "停用"}\n名称：${targetRule.name}\n\n${targetRule.text}`
            }],
            signal
          });

          const fresh = service.read();
          const g2 = resolvePresetGroup(fresh, group.id);
          const nextRules = g2.rules.filter((r) => r.id !== targetRule.id).map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled, ...(r.scope ? { scope: r.scope } : {}) }));
          const saved = await service.savePreset({ id: g2.id, name: g2.name, expected_version: g2.version, rules: nextRules });
          return okResult({ preset: saved, deletedRuleId: targetRule.id }, `用户已批准，已从「${saved.name}」删除规则「${targetRule.name}」。`);
        }

        if (action === "save_preset") {
          const existing = args.id ? state.presets.find((p) => p.id === args.id) : state.presets.find((p) => p.name === args.name);
          const presetName = String(args.name || existing?.name || "").trim();
          if (!presetName) throw new Error("缺少规则组名称 name。");
          const rulesInput = Array.isArray(args.rules)
            ? args.rules.map((r) => ({ ...(r.id ? { id: r.id } : {}), name: String(r.name || "").trim(), text: String(r.text || ""), enabled: r.enabled !== false, ...(r.scope ? { scope: r.scope } : {}) }))
            : (existing?.rules || []).map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled, ...(r.scope ? { scope: r.scope } : {}) }));

          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "更新规则组" : "新建规则组"}：「${presetName}」（共 ${rulesInput.length} 条规则）`,
            reason,
            changes: [{
              label: `规则组：${presetName}`,
              before: existing ? `共 ${existing.rules.length} 条：${existing.rules.map((r) => r.name).join("、")}` : "（新建规则组）",
              after: `共 ${rulesInput.length} 条：${rulesInput.map((r) => r.name).join("、") || "（空）"}`
            }],
            signal
          });

          const fresh = service.read();
          const ex2 = existing ? fresh.presets.find((p) => p.id === existing.id) : null;
          const saved = await service.savePreset({
            ...(ex2 ? { id: ex2.id, expected_version: ex2.version } : {}),
            name: presetName,
            rules: rulesInput
          });
          if (args.activate_for === "chat") {
            const stNow = service.read();
            await service.selectChat(saved.id, stNow.chatSelectionVersion || 0);
          } else if (args.activate_for === "global") {
            const stNow = service.read();
            await service.selectGlobal(saved.id, stNow.globalSelectionVersion || 0);
          }
          return okResult({ preset: saved }, `用户已批准，规则组「${saved.name}」已保存。`);
        }

        if (action === "delete_preset") {
          const target = state.presets.find((p) => p.id === (args.id || args.preset) || p.name === (args.name || args.preset));
          if (!target) throw new Error("找不到要删除的规则组。");
          await requireApproval(callCtx, {
            domain,
            title: `删除规则组：「${target.name}」`,
            reason,
            changes: [{ label: target.name, before: `${target.rules.length} 条规则`, after: "（删除整个规则组）" }],
            signal
          });
          const fresh = service.read();
          const t2 = fresh.presets.find((p) => p.id === target.id);
          if (t2) await service.deletePreset(t2.id, t2.version);
          return okResult({ deletedPresetId: target.id }, `用户已批准，规则组「${target.name}」已删除。`);
        }

        if (action === "select_preset") {
          const target = args.preset === "" || args.id === "" ? null : resolvePresetGroup(state, args.preset || args.id || args.name);
          const surface = args.surface === "global" || args.activate_for === "global" ? "global" : "chat";
          if (!target && surface === "global") throw new Error("通用规则组不能为空。");
          await requireApproval(callCtx, {
            domain,
            title: `切换${surface === "global" ? "通用" : "Chat "}规则组为「${target ? target.name : "无"}」`,
            reason,
            changes: [{
              label: `${surface === "global" ? "通用" : "Chat"}生效规则组`,
              before: surface === "global" ? state.globalPresetId : (state.chatPresetId || "（未选）"),
              after: target ? `${target.name} (${target.id})` : "（无）"
            }],
            signal
          });
          const fresh = service.read();
          if (surface === "global") await service.selectGlobal(target.id, fresh.globalSelectionVersion || 0);
          else await service.selectChat(target ? target.id : "", fresh.chatSelectionVersion || 0);
          return okResult({ surface, presetId: target?.id || "" }, `用户已批准，已切换${surface === "global" ? "通用" : "Chat "}规则组。`);
        }

        if (action === "bind_workspace") {
          const wid = String(args.workspace_id || args.workspaceId || service.currentWorkspaceId?.() || "").trim();
          if (!wid) throw new Error("找不到当前工作区 ID，请提供 workspace_id。");
          const mode = args.mode === "global" ? "global" : "preset";
          const target = mode === "preset" ? resolvePresetGroup(state, args.preset || args.preset_id || args.id || args.name) : null;
          if (mode === "preset" && !target) throw new Error("请提供要绑定的规则组 preset。");
          const prevBind = state.bindings?.[wid];
          await requireApproval(callCtx, {
            domain,
            title: mode === "global" ? `工作区恢复仅使用通用规则` : `为工作区绑定规则组「${target.name}」`,
            reason,
            changes: [{
              kind: "toggle",
              label: `工作区规则绑定 (${wid})`,
              before: prevBind ? `${prevBind.mode}:${prevBind.presetId || ""}` : "默认（通用规则）",
              after: mode === "global" ? "仅通用规则" : `规则组：${target.name} (${target.id})`
            }],
            signal
          });
          const fresh = service.read();
          const curBind = fresh.bindings?.[wid];
          await service.bindWorkspace(wid, mode, mode === "preset" ? target.id : fresh.globalPresetId, curBind?.version || 0);
          return okResult({ workspaceId: wid, mode, presetId: target?.id || fresh.globalPresetId }, "用户已批准，工作区规则绑定已更新。");
        }

        if (action === "save_library_rule") {
          const rName = String(args.name || "").trim();
          const rText = String(args.text || "");
          if (!rName || !rText) throw new Error("库规则需要 name 和 text。");
          const existing = args.id ? state.ruleLibrary.find((r) => r.id === args.id) : state.ruleLibrary.find((r) => r.name === rName);
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}共享库规则：「${rName}」`,
            reason,
            changes: [{
              kind: existing ? "update" : "create",
              label: `库规则：${rName}`,
              lang: "markdown",
              before: existing ? existing.text : undefined,
              after: rText
            }],
            signal
          });
          const fresh = service.read();
          const ex2 = existing ? fresh.ruleLibrary.find((r) => r.id === existing.id) : null;
          const saved = await service.saveLibraryRule({
            ...(ex2 ? { id: ex2.id, expected_version: ex2.version } : {}),
            name: rName,
            text: rText
          });
          return okResult({ libraryRule: saved }, `用户已批准，库规则「${rName}」已保存。`);
        }

        if (action === "delete_library_rule") {
          const target = (state.ruleLibrary || []).find((r) => (args.id && r.id === args.id) || (args.name && r.name === args.name));
          if (!target) throw new Error(`找不到共享库规则：${args.id || args.name}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除共享库规则：「${target.name}」`,
            reason,
            changes: [{ kind: "delete", label: `库规则：${target.name}`, before: target.text }],
            signal
          });
          const fresh = service.read();
          const t2 = (fresh.ruleLibrary || []).find((r) => r.id === target.id);
          if (t2) await service.deleteLibraryRule(t2.id, t2.version);
          return okResult({ deletedLibraryRuleId: target.id }, `用户已批准，共享库规则「${target.name}」已删除。`);
        }

        if (action === "save_file_rule" || action === "delete_file_rule") {
          const scope = args.scope === "workspace" ? "workspace" : "user";
          if (scope === "workspace" && !wsRoot) throw new Error("当前没有打开的工作区，无法操作 workspace 级规则文件。");
          const slug = safeFileSlug(args.name || args.id);
          const dir = scope === "workspace" ? path.join(wsRoot, ".allde", "rules") : path.join(getAllDeHomeDir(), "rules");
          const file = path.join(dir, /\.(md|mdc)$/i.test(slug) ? slug : `${slug}.md`);
          const prev = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
          if (action === "delete_file_rule") {
            if (prev === undefined) throw new Error(`规则文件不存在：${file}`);
            await requireApproval(callCtx, {
              domain,
              title: `删除规则文件：${path.basename(file)}（${scope === "workspace" ? "工作区" : "全局用户"}）`,
              reason,
              changes: [{ kind: "delete", label: file, before: prev }],
              signal
            });
            fs.unlinkSync(file);
            return okResult({ deletedFile: file }, `用户已批准，已删除规则文件 ${file}。`);
          }
          const body = String(args.text || "").trim();
          if (!body) throw new Error("规则正文 text 不能为空。");
          const fm = [];
          if (args.description) fm.push(`description: ${JSON.stringify(String(args.description))}`);
          if (typeof args.alwaysApply === "boolean") fm.push(`alwaysApply: ${args.alwaysApply}`);
          if (Array.isArray(args.globs) && args.globs.length) fm.push(`globs: [${args.globs.map((g) => JSON.stringify(String(g))).join(", ")}]`);
          const fullContent = (fm.length ? `---\n${fm.join("\n")}\n---\n\n` : "") + body + "\n";
          await requireApproval(callCtx, {
            domain,
            title: `${prev !== undefined ? "修改" : "新建"}规则文件：${path.basename(file)}`,
            reason,
            changes: [{ kind: prev !== undefined ? "update" : "create", label: file, lang: "markdown", before: prev, after: fullContent }],
            signal
          });
          writeAtomicUtf8(file, fullContent);
          return okResult({ file, scope }, `用户已批准，规则文件已写入 ${file}。`);
        }

        throw new Error(`rules 不支持的 action：${action}。支持：${DOMAIN_ACTIONS.rules.join(", ")}`);
      }

      // ==================== 2. PERSONAS (人设库与各入口人设) ====================
      if (domain === "personas") {
        if (!service) throw new Error("人设服务尚未就绪。");
        const state = service.read();
        const lib = Array.isArray(state.personaLibrary) ? state.personaLibrary : [];

        if (isAllDeControlReadAction(action)) {
          let sessionPersona = null;
          if (callCtx.sessionResource) {
            try {
              const cfg = await vscode.commands.executeCommand("allde.chat.sessionConfig", { op: "get", sessionResource: callCtx.sessionResource });
              sessionPersona = cfg?.persona ?? null;
            } catch {}
          }
          return okResult({
            library: lib.map((p) => ({ id: p.id, name: p.name, text: p.text, ...(p.userPrefix ? { userPrefix: p.userPrefix } : {}), ...(p.userSuffix ? { userSuffix: p.userSuffix } : {}), ...(p.format && p.format !== "plain" ? { format: p.format } : {}), version: p.version, updatedAt: p.updatedAt })),
            selection: state.personaSelection || {},
            currentSessionPersona: sessionPersona
          });
        }

        if (action === "save" || action === "create" || action === "update" || action === "upsert") {
          const pName = String(args.name || "").trim();
          const existing = args.id ? lib.find((p) => p.id === args.id) : lib.find((p) => p.name === pName);
          const finalName = pName || existing?.name || "";
          const finalText = args.text !== undefined ? String(args.text).trim() : (existing?.text || "");
          const rawUserPrefix = args.userPrefix !== undefined ? args.userPrefix : args.user_prefix;
          const rawUserSuffix = args.userSuffix !== undefined ? args.userSuffix : args.user_suffix;
          if (!finalName || !finalText) throw new Error("保存人设需要提供 name 和 text（人设系统提示词）。");

          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改人设" : "新建人设"}：「${finalName}」${args.activate_for ? `（并设为 ${args.activate_for} 生效人设）` : ""}`,
            reason,
            changes: [{
              kind: existing ? "update" : "create",
              label: `人设：${finalName}`,
              lang: "markdown",
              before: existing ? existing.text : undefined,
              after: finalText
            }],
            signal
          });

          const fresh = service.read();
          const ex2 = existing ? (fresh.personaLibrary || []).find((p) => p.id === existing.id) : null;
          const saved = await service.savePersonaPreset({
            ...(ex2 ? { id: ex2.id, expected_version: ex2.version } : {}),
            name: finalName,
            text: finalText,
            ...(rawUserPrefix !== undefined ? { userPrefix: String(rawUserPrefix ?? "") } : {}),
            ...(rawUserSuffix !== undefined ? { userSuffix: String(rawUserSuffix ?? "") } : {})
          });

          if (args.activate_for) {
            const targetSurface = String(args.activate_for).trim();
            if (["chat", "collab", "mcp"].includes(targetSurface)) {
              const st2 = service.read();
              await service.setSurfacePersona(targetSurface, saved.id, st2.personaSelectionVersion || 0);
            } else if (targetSurface === "session" && callCtx.sessionResource) {
              await vscode.commands.executeCommand("allde.chat.sessionConfig", { op: "set", sessionResource: callCtx.sessionResource, patch: { persona: saved.id } });
            }
          }
          return okResult({ persona: saved, activatedFor: args.activate_for || null }, `用户已批准，人设「${saved.name}」已保存生效。`);
        }

        if (action === "activate" || action === "select" || action === "bind") {
          const rawTarget = String(args.id ?? args.name ?? args.value ?? "").trim();
          const targetPersona = !rawTarget || rawTarget === "none" || rawTarget === "__none__"
            ? null
            : lib.find((p) => p.id === rawTarget || p.name === rawTarget);
          if (rawTarget && rawTarget !== "none" && rawTarget !== "__none__" && !targetPersona) {
            throw new Error(`找不到人设：${rawTarget}`);
          }
          const surface = String(args.activate_for || args.surface || "chat").trim();

          await requireApproval(callCtx, {
            domain,
            title: `将 ${surface} 的人设切换为「${targetPersona ? targetPersona.name : "无（默认）"}」`,
            reason,
            changes: [{
              label: `${surface} 生效人设`,
              before: surface === "session" ? "当前会话人设" : (state.personaSelection?.[surface] || "（无）"),
              after: targetPersona ? `${targetPersona.name} (${targetPersona.id})` : "（无）"
            }],
            signal
          });

          if (surface === "session") {
            const res = args.session_resource || callCtx.sessionResource;
            if (!res) throw new Error("未提供目标会话 session_resource。");
            await vscode.commands.executeCommand("allde.chat.sessionConfig", {
              op: "set",
              sessionResource: res,
              patch: { persona: targetPersona ? targetPersona.id : "__none__" }
            });
          } else if (["chat", "collab", "mcp"].includes(surface)) {
            const st2 = service.read();
            await service.setSurfacePersona(surface, targetPersona ? targetPersona.id : "", st2.personaSelectionVersion || 0);
          } else {
            throw new Error(`不支持的人设入口：${surface}（可选：chat / collab / mcp / session）`);
          }
          return okResult({ surface, personaId: targetPersona?.id || "", personaName: targetPersona?.name || "无" }, `用户已批准，${surface} 人设已切换。`);
        }

        if (action === "delete" || action === "remove") {
          const target = lib.find((p) => p.id === args.id || p.name === args.name);
          if (!target) throw new Error(`找不到要删除的人设：${args.id || args.name}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除人设：「${target.name}」`,
            reason,
            changes: [{ kind: "delete", label: `人设：${target.name}`, before: target.text }],
            signal
          });
          const fresh = service.read();
          const t2 = (fresh.personaLibrary || []).find((p) => p.id === target.id);
          if (t2) await service.deletePersonaPreset(t2.id, t2.version);
          return okResult({ deletedPersonaId: target.id }, `用户已批准，人设「${target.name}」已删除。`);
        }

        throw new Error(`personas 不支持的 action：${action}。支持：${DOMAIN_ACTIONS.personas.join(", ")}`);
      }

      // ==================== 3. SETTINGS & THEME (AllDe 与工作台全部设置) ====================
      if (domain === "settings" || domain === "theme") {
        const targetScope = args.scope === "workspace" ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global;

        if (domain === "theme") {
          const wb = vscode.workspace.getConfiguration("workbench");
          const curColor = wb.get("colorTheme");
          const curIcon = wb.get("iconTheme");
          if (isAllDeControlReadAction(action)) {
            const themes = [];
            for (const ext of vscode.extensions.all || []) {
              for (const t of ext.packageJSON?.contributes?.themes || []) {
                themes.push({ id: t.id || t.label, label: t.label || t.id, uiTheme: t.uiTheme });
              }
            }
            return okResult({ colorTheme: curColor, iconTheme: curIcon, availableThemes: themes });
          }
          const nextColor = args.value ?? args.colorTheme ?? args.name;
          const nextIcon = args.iconTheme;
          if (!nextColor && !nextIcon) throw new Error("请提供主题名称 value / colorTheme 或 iconTheme。");
          await requireApproval(callCtx, {
            domain: "theme",
            title: `切换界面主题${nextColor ? `为「${nextColor}」` : ""}`,
            reason,
            changes: [
              ...(nextColor ? [{ label: "颜色主题 workbench.colorTheme", before: curColor, after: nextColor }] : []),
              ...(nextIcon ? [{ label: "图标主题 workbench.iconTheme", before: curIcon, after: nextIcon }] : [])
            ],
            signal
          });
          if (nextColor) await wb.update("colorTheme", String(nextColor), targetScope);
          if (nextIcon) await wb.update("iconTheme", String(nextIcon), targetScope);
          return okResult({ colorTheme: wb.get("colorTheme"), iconTheme: wb.get("iconTheme") }, "用户已批准，界面主题已切换。");
        }

        if (isAllDeControlReadAction(action)) {
          const section = String(args.section || args.prefix || "allde").trim();
          if (args.key) {
            const val = vscode.workspace.getConfiguration().get(String(args.key));
            return okResult({ key: args.key, value: val });
          }
          const cfgObj = vscode.workspace.getConfiguration(section);
          return okResult({ section, settings: JSON.parse(JSON.stringify(cfgObj)) });
        }

        const updates = args.patch && typeof args.patch === "object" && !Array.isArray(args.patch)
          ? Object.entries(args.patch)
          : (args.key ? [[String(args.key), args.value]] : []);
        if (!updates.length) throw new Error("请提供 key + value，或 patch: { 'allde.xxx': value }。");

        const rootCfg = vscode.workspace.getConfiguration();
        const changes = updates.map(([k, v]) => ({
          label: k,
          before: rootCfg.get(k),
          after: v === null ? "（重置为默认值）" : v
        }));

        await requireApproval(callCtx, {
          domain,
          title: updates.length === 1 ? `修改设置 ${updates[0][0]}` : `批量修改 ${updates.length} 项 AllDe / 工作台设置`,
          reason,
          changes,
          signal
        });

        for (const [k, v] of updates) {
          await rootCfg.update(k, v === null ? undefined : v, targetScope);
        }
        return okResult({ updated: Object.fromEntries(updates) }, "用户已批准，设置已更新。");
      }

      // ==================== 4. FLOATBALL (桌面悬浮球) ====================
      if (domain === "floatball") {
        const fbCfg = vscode.workspace.getConfiguration("allde.floatBall");
        const snapshotFb = () => ({
          enabled: fbCfg.get("enabled", true),
          showOnStartup: fbCfg.get("showOnStartup", true),
          hotkey: fbCfg.get("hotkey", "Ctrl+Alt+Space"),
          opacity: fbCfg.get("opacity", 1),
          panelOpacity: fbCfg.get("panelOpacity", 1),
          ballSize: fbCfg.get("ballSize", 40),
          panelWidth: fbCfg.get("panelWidth", 400),
          panelHeight: fbCfg.get("panelHeight", 560),
          showModel: fbCfg.get("showModel", true),
          showWorkspace: fbCfg.get("showWorkspace", false),
          showPermission: fbCfg.get("showPermission", false),
          showMode: fbCfg.get("showMode", false),
          showThinkingEffort: fbCfg.get("showThinkingEffort", false),
          showQuickActions: fbCfg.get("showQuickActions", true),
          showQuickPrompts: fbCfg.get("showQuickPrompts", true),
          defaultWorkspace: fbCfg.get("defaultWorkspace", ""),
          quickPrompts: fbCfg.get("quickPrompts", [])
        });

        if (isAllDeControlReadAction(action)) {
          let runtimeStatus = null;
          try { runtimeStatus = await vscode.commands.executeCommand("allde.floatBall.status"); } catch {}
          return okResult({ config: snapshotFb(), runtimeStatus });
        }

        const patch = args.patch && typeof args.patch === "object" ? { ...args.patch } : {};
        if (args.key && args.value !== undefined) patch[args.key] = args.value;
        if (typeof args.enabled === "boolean") patch.enabled = args.enabled;
        if (Array.isArray(args.quickPrompts)) patch.quickPrompts = args.quickPrompts;

        const beforeSnap = snapshotFb();
        const changes = Object.entries(patch).map(([k, v]) => ({
          label: `allde.floatBall.${k}`,
          before: beforeSnap[k],
          after: v
        }));
        if (action === "toggle" || action === "toggle_panel") {
          changes.push({ label: "悬浮球窗口状态", before: "当前状态", after: action === "toggle_panel" ? "展开/切换悬浮球对话面板" : "切换悬浮球显隐" });
        }
        if (!changes.length) throw new Error("请提供悬浮球修改字段 patch（如 hotkey、ballSize、panelWidth、quickPrompts、enabled 等）。");

        await requireApproval(callCtx, {
          domain,
          title: `修改桌面悬浮球配置（${Object.keys(patch).join("、") || action}）`,
          reason,
          changes,
          signal
        });

        for (const [k, v] of Object.entries(patch)) {
          await fbCfg.update(k, v, vscode.ConfigurationTarget.Global);
        }
        if (action === "toggle") await vscode.commands.executeCommand("allde.floatBall.toggle");
        if (action === "toggle_panel") await vscode.commands.executeCommand("allde.floatBall.togglePanel");
        return okResult({ config: snapshotFb() }, "用户已批准，悬浮球配置已生效。");
      }

      // ==================== 5. SKILLS & PLUGINS ====================
      if (domain === "skills" || domain === "plugins") {
        const pluginsApi = deps.pluginsApi || {};
        if (domain === "skills") {
          const list = pluginsApi.listAiSkills ? pluginsApi.listAiSkills(wsRoot) : [];
          if (isAllDeControlReadAction(action)) return okResult({ skills: list });

          if (action === "create" || action === "save" || action === "upsert" || action === "update") {
            const sName = safeFileSlug(args.name || args.id);
            const sBody = String(args.text || args.content || "").trim();
            if (!sBody) throw new Error("技能内容 text（SKILL.md 内容）不能为空。");
            const scope = args.scope === "workspace" ? "workspace" : "user";
            if (scope === "workspace" && !wsRoot) throw new Error("没有打开工作区，无法创建工作区级技能。");
            const skillDir = scope === "workspace"
              ? path.join(wsRoot, ".allde", "skills", sName)
              : path.join(getAllDeHomeDir(), "skills", sName);
            const skillFile = path.join(skillDir, "SKILL.md");
            const prev = fs.existsSync(skillFile) ? fs.readFileSync(skillFile, "utf8") : undefined;

            await requireApproval(callCtx, {
              domain,
              title: `${prev !== undefined ? "更新" : "新建"} AI 技能：「${sName}」`,
              reason,
              changes: [{ label: skillFile, before: prev ?? "（新技能）", after: sBody }],
              signal
            });
            const formatted = sBody.startsWith("---")
              ? sBody
              : `---\nname: ${sName}\ndescription: ${JSON.stringify(String(args.description || sName))}\n---\n\n${sBody}\n`;
            writeAtomicUtf8(skillFile, formatted);
            return okResult({ name: sName, file: skillFile, scope }, `用户已批准，技能「${sName}」已保存。`);
          }

          if (action === "toggle") {
            if (!pluginsApi.setAiSkillEnabled) throw new Error("技能开关接口不可用。");
            const key = String(args.id || args.name || "");
            const on = args.enabled !== false;
            await requireApproval(callCtx, {
              domain,
              title: `${on ? "启用" : "停用"}技能：「${key}」`,
              reason,
              changes: [{ label: `技能 ${key}`, before: !on ? "启用" : "停用", after: on ? "启用" : "停用" }],
              signal
            });
            await pluginsApi.setAiSkillEnabled(context, key, on);
            return okResult({ skill: key, enabled: on }, `用户已批准，技能「${key}」已${on ? "启用" : "停用"}。`);
          }

          if (action === "delete" || action === "remove") {
            const sName = safeFileSlug(args.name || args.id);
            const candidates = [
              ...(wsRoot ? [path.join(wsRoot, ".allde", "skills", sName)] : []),
              path.join(getAllDeHomeDir(), "skills", sName)
            ];
            const hitDir = candidates.find((d) => fs.existsSync(path.join(d, "SKILL.md")));
            if (!hitDir) throw new Error(`找不到可删除的自定义技能目录：${sName}`);
            const prev = fs.readFileSync(path.join(hitDir, "SKILL.md"), "utf8");
            await requireApproval(callCtx, {
              domain,
              title: `删除 AI 技能：「${sName}」`,
              reason,
              changes: [{ label: hitDir, before: prev, after: "（删除技能目录）" }],
              signal
            });
            fs.rmSync(hitDir, { recursive: true, force: true });
            return okResult({ deletedSkill: sName, dir: hitDir }, `用户已批准，技能「${sName}」已删除。`);
          }
        } else {
          const list = pluginsApi.listAiPlugins ? pluginsApi.listAiPlugins() : [];
          if (isAllDeControlReadAction(action)) return okResult({ plugins: list });
          if (action === "toggle" && pluginsApi.setAiPluginEnabled) {
            const pId = String(args.id || args.name || "");
            const on = args.enabled !== false;
            await requireApproval(callCtx, {
              domain,
              title: `${on ? "启用" : "停用"} AI 插件：「${pId}」`,
              reason,
              changes: [{ label: `插件 ${pId}`, before: !on ? "启用" : "停用", after: on ? "启用" : "停用" }],
              signal
            });
            await pluginsApi.setAiPluginEnabled(pId, on);
            return okResult({ plugin: pId, enabled: on }, `用户已批准，插件「${pId}」状态已更新。`);
          }
        }
        throw new Error(`${domain} 不支持的 action：${action}`);
      }

      // ==================== 6. COMMANDS / CUSTOM_TOOLS / HOOKS / TOOLS ====================
      if (domain === "commands") {
        if (isAllDeControlReadAction(action)) {
          const cat = globalThis.__ocCustomCommandCatalog?.(wsRoot) || { commands: [], errors: [] };
          return okResult(cat);
        }
        const scope = args.scope === "workspace" ? "workspace" : "user";
        if (scope === "workspace" && !wsRoot) throw new Error("没有打开的工作区。");
        const cName = safeFileSlug(args.name || args.id).replace(/\.(md)$/i, "");
        const file = path.join(scope === "workspace" ? path.join(wsRoot, ".allde") : getAllDeHomeDir(), "commands", `${cName}.md`);
        const prev = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;

        if (action === "delete" || action === "remove") {
          if (prev === undefined) throw new Error(`指令文件不存在：${file}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除斜杠指令 /${cName}`,
            reason,
            changes: [{ label: file, before: prev, after: "（删除）" }],
            signal
          });
          fs.unlinkSync(file);
          return okResult({ deletedCommand: cName, file }, `用户已批准，指令 /${cName} 已删除。`);
        }

        const body = String(args.text || "").trim();
        if (!body) throw new Error("斜杠指令模板正文 text 不能为空。");
        const content = body.startsWith("---")
          ? body + "\n"
          : `---\ndescription: ${JSON.stringify(String(args.description || cName))}\n---\n${body}\n`;
        await requireApproval(callCtx, {
          domain,
          title: `${prev !== undefined ? "修改" : "新建"}斜杠指令 /${cName}`,
          reason,
          changes: [{ label: file, before: prev ?? "（新建）", after: content }],
          signal
        });
        writeAtomicUtf8(file, content);
        return okResult({ command: cName, file, scope }, `用户已批准，斜杠指令 /${cName} 已保存。`);
      }

      if (domain === "custom_tools") {
        if (isAllDeControlReadAction(action)) {
          const cat = globalThis.__ocCustomToolCatalog?.(wsRoot) || { tools: [], errors: [] };
          return okResult(cat);
        }
        const scope = args.scope === "workspace" ? "workspace" : "user";
        if (scope === "workspace" && !wsRoot) throw new Error("没有打开的工作区。");
        const tName = safeFileSlug(args.name || args.id).replace(/^custom_/, "").replace(/\.json$/i, "");
        const file = path.join(scope === "workspace" ? path.join(wsRoot, ".allde") : getAllDeHomeDir(), "tools", `${tName}.json`);
        const prev = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;

        if (action === "delete" || action === "remove") {
          if (prev === undefined) throw new Error(`自定义工具不存在：${file}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除自定义工具 custom_${tName}`,
            reason,
            changes: [{ label: file, before: prev, after: "（删除）" }],
            signal
          });
          fs.unlinkSync(file);
          return okResult({ deletedTool: `custom_${tName}`, file }, `用户已批准，自定义工具 custom_${tName} 已删除。`);
        }

        const spec = args.spec && typeof args.spec === "object" ? args.spec : (args.patch && typeof args.patch === "object" ? args.patch : null);
        if (!spec || !spec.description || !spec.run) throw new Error("保存自定义工具需要提供 spec: { name, description, parameters, run: { type: 'command'|'http', ... } }。");
        const normalized = JSON.stringify({ name: tName, ...spec }, null, 2) + "\n";
        await requireApproval(callCtx, {
          domain,
          title: `${prev !== undefined ? "修改" : "新建"}自定义工具 custom_${tName}`,
          reason,
          changes: [{ label: file, before: prev ?? "（新建）", after: normalized }],
          signal
        });
        writeAtomicUtf8(file, normalized);
        return okResult({ toolName: `custom_${tName}`, file, scope }, `用户已批准，自定义工具 custom_${tName} 已保存。`);
      }

      if (domain === "hooks") {
        const scope = args.scope === "workspace" ? "workspace" : "user";
        if (scope === "workspace" && !wsRoot) throw new Error("没有打开的工作区。");
        const file = path.join(scope === "workspace" ? path.join(wsRoot, ".allde") : getAllDeHomeDir(), "hooks.json");
        const cur = readJsonSafe(file, { hooks: {} });
        if (isAllDeControlReadAction(action)) {
          return okResult({ scope, file, hooks: cur.hooks || {} });
        }
        const nextHooks = args.hooks && typeof args.hooks === "object" ? { hooks: args.hooks } : (args.patch && typeof args.patch === "object" ? { hooks: { ...(cur.hooks || {}), ...args.patch } } : null);
        if (!nextHooks) throw new Error("请提供 hooks 对象或 patch。");
        const serialized = JSON.stringify(nextHooks, null, 2) + "\n";
        await requireApproval(callCtx, {
          domain,
          title: `更新 ${scope === "workspace" ? "工作区" : "用户全局"} Hooks 配置`,
          reason,
          changes: [{ label: file, before: JSON.stringify(cur, null, 2), after: serialized }],
          signal
        });
        writeAtomicUtf8(file, serialized);
        return okResult({ file, hooks: nextHooks.hooks }, `用户已批准，Hooks 配置已更新。`);
      }

      if (domain === "tools") {
        const disabled = [...(globalThis.__ocDisabledTools instanceof Set ? globalThis.__ocDisabledTools : [])];
        if (isAllDeControlReadAction(action)) {
          return okResult({ disabledTools: disabled });
        }
        const names = Array.isArray(args.names) ? args.names.map(String) : (args.name ? [String(args.name)] : []);
        if (!names.length) throw new Error("请提供工具名 name 或工具名数组 names。");
        const on = args.enabled !== false;
        await requireApproval(callCtx, {
          domain,
          title: `${on ? "启用" : "禁用"}工具：${names.join("、")}`,
          reason,
          changes: [{ label: "工具启用状态", before: `已禁用列表含 ${disabled.length} 项`, after: `${on ? "启用" : "禁用"}：${names.join(", ")}` }],
          signal
        });
        await globalThis.__ocSetToolsEnabled?.(names, on);
        return okResult({ updated: names, enabled: on, disabledTools: [...(globalThis.__ocDisabledTools || [])] }, `用户已批准，工具开关已更新。`);
      }

      // ==================== 7. SUBAGENTS (~/.allde/subagents.json) ====================
      if (domain === "subagents") {
        const file = path.join(getAllDeHomeDir(), "subagents.json");
        const cur = readJsonSafe(file, { version: 1, profiles: [] });
        const profiles = Array.isArray(cur?.profiles) ? cur.profiles : (Array.isArray(cur) ? cur : []);
        if (isAllDeControlReadAction(action)) {
          let globalOpts = null;
          try { globalOpts = await vscode.commands.executeCommand("allde.chat.subagentSettings"); } catch {}
          return okResult({ file, profiles, settings: globalOpts });
        }

        if (action === "delete" || action === "remove") {
          const target = profiles.find((p) => p.id === args.id || p.name === args.name);
          if (!target) throw new Error(`找不到子代理配置：${args.id || args.name}`);
          const next = profiles.filter((p) => p !== target);
          await requireApproval(callCtx, {
            domain,
            title: `删除子代理档案：「${target.displayName || target.name}」`,
            reason,
            changes: [{ label: file, before: JSON.stringify(target, null, 2), after: "（删除）" }],
            signal
          });
          writeAtomicUtf8(file, JSON.stringify({ version: 1, profiles: next }, null, 2) + "\n");
          return okResult({ deleted: target.name, profilesCount: next.length }, `用户已批准，子代理「${target.name}」已删除。`);
        }

        const profileInput = args.profile && typeof args.profile === "object" ? args.profile : (args.patch && typeof args.patch === "object" ? args.patch : args);
        const pName = String(profileInput.name || "").trim().toLowerCase();
        if (!/^[a-z][a-z0-9-_]{0,47}$/.test(pName)) throw new Error("子代理标识 name 必须以小写字母开头，仅含小写字母、数字、- 或 _。");
        const existingIdx = profiles.findIndex((p) => p.name === pName || (profileInput.id && p.id === profileInput.id));
        const prev = existingIdx >= 0 ? profiles[existingIdx] : null;
        let resolvedSubModel = prev?.model || null;
        if (profileInput.model !== undefined) {
          if (profileInput.model === null || profileInput.model === "") {
            resolvedSubModel = null;
          } else {
            const runtimeModels = await listAvailableRuntimeModels();
            const mRef = resolveAvailableModelRef(profileInput.model, runtimeModels, { allowEmpty: true });
            resolvedSubModel = mRef && mRef.vendor !== FOLLOW_CHAT_MODEL_REF.vendor ? mRef : null;
          }
        }
        const merged = {
          id: prev?.id || `sa_${crypto.randomUUID().slice(0, 8)}`,
          kind: profileInput.kind === "tool" ? "tool" : (prev?.kind || "agent"),
          name: pName,
          displayName: String(profileInput.displayName || prev?.displayName || pName).slice(0, 80),
          description: String(profileInput.description ?? prev?.description ?? "").slice(0, 600),
          prompt: String(profileInput.text ?? profileInput.prompt ?? prev?.prompt ?? ""),
          enabled: typeof profileInput.enabled === "boolean" ? profileInput.enabled : (prev?.enabled ?? true),
          toolsMode: ["inherit", "custom", "none"].includes(profileInput.toolsMode) ? profileInput.toolsMode : (prev?.toolsMode || "inherit"),
          tools: Array.isArray(profileInput.tools) ? profileInput.tools.map(String) : (prev?.tools || []),
          model: resolvedSubModel
        };
        await requireApproval(callCtx, {
          domain,
          title: `${prev ? "修改" : "新建"}子代理配置：「${merged.displayName} (${merged.name})」`,
          reason,
          changes: [{ label: `子代理 ${merged.name}`, before: prev ? JSON.stringify(prev, null, 2) : "（新建）", after: JSON.stringify(merged, null, 2) }],
          signal
        });
        const next = profiles.slice();
        if (existingIdx >= 0) next[existingIdx] = merged;
        else next.push(merged);
        writeAtomicUtf8(file, JSON.stringify({ version: 1, profiles: next }, null, 2) + "\n");
        return okResult({ profile: merged }, `用户已批准，子代理「${merged.displayName}」已保存。`);
      }

      // ==================== 8. TEAM (团队协作、成员、岗位、画布节点、连线、便签与接口) ====================
      if (domain === "team") {
        const collabApi = globalThis.__ocCollabBusApi;
        if (!service) throw new Error("协作服务尚未就绪。");
        const state = service.read();
        const teamId = args.team_id || collabApi?.selectedTeamId?.() || service.currentWorkspaceId();

        if (isAllDeControlReadAction(action)) {
          const teams = collabApi?.listTeams?.() || [];
          const activeTeamId = teamId || teams[0]?.id || "";
          const teamDetail = activeTeamId && collabApi?.inspectTeam ? collabApi.inspectTeam(activeTeamId) : null;
          const availableModels = (await listAvailableRuntimeModels()).map((m) => ({
            vendor: m.vendor,
            id: m.id,
            name: m.name,
            ...(m.group ? { group: m.group } : {})
          }));
          return okResult({
            teams,
            activeTeamId,
            roles: state.roles || [],
            employees: service.staff?.snapshot?.(activeTeamId)?.employees || [],
            teamDetail,
            availableModels,
            followChatModel: { vendor: FOLLOW_CHAT_MODEL_REF.vendor, id: FOLLOW_CHAT_MODEL_REF.id, name: FOLLOW_CHAT_MODEL_REF.name }
          });
        }

        if (action === "create_team") {
          if (!collabApi?.createTeam) throw new Error("团队管理接口尚未就绪。");
          const tName = String(args.name || args.title || "").trim();
          if (!tName) throw new Error("请提供新团队名称 name。");
          const tRoot = String(args.root || args.workspace || "");
          await requireApproval(callCtx, {
            domain,
            title: `新建协作团队：「${tName}」`,
            reason,
            changes: [{ kind: "create", label: `团队：${tName}`, after: `名称：${tName}${tRoot ? `\n工作区：${tRoot}` : ""}` }],
            signal
          });
          const created = await collabApi.createTeam({ name: tName, root: tRoot, select: args.select !== false });
          return okResult({ team: created }, `用户已批准，团队「${created.name}」已创建。`);
        }

        if (action === "select_team") {
          if (!collabApi?.selectTeam) throw new Error("团队管理接口尚未就绪。");
          const target = String(args.team_id || args.id || args.name || "").trim();
          if (!target) throw new Error("请提供目标团队 ID 或名称。");
          const prev = collabApi.teamName?.(teamId) || teamId;
          await requireApproval(callCtx, {
            domain,
            title: `切换当前协作团队为「${target}」`,
            reason,
            changes: [{ kind: "toggle", label: "当前协作团队", before: prev, after: target }],
            signal
          });
          const selectedTeam = await collabApi.selectTeam(target);
          return okResult({ team: selectedTeam }, `用户已批准，已切换到团队「${selectedTeam.name}」。`);
        }

        if (action === "rename_team") {
          if (!collabApi?.renameTeam) throw new Error("团队管理接口尚未就绪。");
          const nextName = String(args.name || args.title || "").trim();
          if (!nextName) throw new Error("请提供新团队名称 name。");
          const prevName = collabApi.teamName?.(teamId) || teamId;
          await requireApproval(callCtx, {
            domain,
            title: `重命名协作团队：「${prevName}」→「${nextName}」`,
            reason,
            changes: [{ kind: "toggle", label: "团队名称", before: prevName, after: nextName }],
            signal
          });
          const renamed = await collabApi.renameTeam(teamId, nextName);
          return okResult({ team: renamed }, `用户已批准，团队已重命名为「${renamed.name}」。`);
        }

        if (action === "delete_team") {
          if (!collabApi?.deleteTeam) throw new Error("团队管理接口尚未就绪。");
          const target = String(args.team_id || args.id || args.name || teamId).trim();
          const prevName = collabApi.teamName?.(target) || target;
          await requireApproval(callCtx, {
            domain,
            title: `删除协作团队：「${prevName}」`,
            reason,
            changes: [{ kind: "delete", label: `团队：${prevName}`, before: `团队「${prevName}」(${target}) 的对话记录与画布布局` }],
            signal
          });
          const res = await collabApi.deleteTeam(target);
          return okResult(res, `用户已批准，团队「${prevName}」已删除。`);
        }

        if (action === "save_role") {
          const rName = String(args.name || "").trim();
          if (!rName) throw new Error("职位名称 name 不能为空。");
          const existing = args.id ? state.roles.find((r) => r.id === args.id) : state.roles.find((r) => r.name === rName);
          const roleInput = {
            ...(existing ? { id: existing.id, expected_version: existing.version } : {}),
            name: rName,
            instructions: String(args.text ?? args.instructions ?? existing?.instructions ?? ""),
            allowedTools: Array.isArray(args.allowedTools) ? args.allowedTools : (existing?.allowedTools || ["*"]),
            readOnly: typeof args.readOnly === "boolean" ? args.readOnly : (existing?.readOnly ?? false)
          };
          const fmtRole = (r) => `岗位：${r.name}\n只读：${r.readOnly ? "是" : "否"}\n工具权限：${(r.allowedTools || ["*"]).join(", ")}\n\n${r.instructions || ""}`;
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}协作岗位：「${rName}」`,
            reason,
            changes: [{ kind: existing ? "update" : "create", label: `岗位：${rName}`, lang: "markdown", before: existing ? fmtRole(existing) : undefined, after: fmtRole(roleInput) }],
            signal
          });
          const saved = await service.saveRole(roleInput);
          return okResult({ role: saved }, `用户已批准，协作岗位「${saved.name}」已保存。`);
        }

        if (action === "delete_role") {
          const target = (state.roles || []).find((r) => (args.id && r.id === args.id) || (args.name && r.name === args.name));
          if (!target) throw new Error(`找不到协作岗位：${args.id || args.name}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除协作岗位：「${target.name}」`,
            reason,
            changes: [{ kind: "delete", label: `岗位：${target.name}`, before: `${target.name}\n${target.instructions || ""}` }],
            signal
          });
          const fresh = service.read();
          const t2 = (fresh.roles || []).find((r) => r.id === target.id);
          if (t2 && service.deleteRole) await service.deleteRole(t2.id, t2.version);
          return okResult({ deletedRoleId: target.id }, `用户已批准，协作岗位「${target.name}」已删除。`);
        }

        if (action === "save_member" || action === "upsert_member" || action === "create_member" || action === "update_member") {
          const staff = service.staff;
          if (!staff) throw new Error("员工存储未就绪。");
          const snap = staff.snapshot(teamId);
          const p = args.patch && typeof args.patch === "object" ? args.patch : {};
          const existing = args.id
            ? (snap.employees || []).find((e) => e.id === args.id)
            : (snap.employees || []).find((e) => e.name === (args.name || p.name));
          const readOnlyFlag = typeof args.readOnly === "boolean" ? args.readOnly : (typeof args.read_only === "boolean" ? args.read_only : (typeof p.readOnly === "boolean" ? p.readOnly : existing?.readOnly));
          const allowSubagentsFlag = typeof args.allowSubagents === "boolean" ? args.allowSubagents : (typeof args.allow_subagents === "boolean" ? args.allow_subagents : (typeof p.allowSubagents === "boolean" ? p.allowSubagents : existing?.allowSubagents));
          const longTermMemoryFlag = typeof args.longTermMemory === "boolean" ? args.longTermMemory : (typeof args.long_term_memory === "boolean" ? args.long_term_memory : (typeof p.longTermMemory === "boolean" ? p.longTermMemory : existing?.longTermMemory));
          const personaIdVal = args.personaId ?? args.persona_id ?? p.personaId ?? p.persona_id;
          const kindVal = String(args.kind || p.kind || existing?.kind || "api");
          const rawModelArg = args.model ?? args.model_id ?? p.model ?? p.model_id;
          let resolvedMemberModel = existing?.model || null;
          if (kindVal === "api") {
            const runtimeModels = await listAvailableRuntimeModels();
            if (rawModelArg !== undefined) {
              resolvedMemberModel = resolveAvailableModelRef(rawModelArg, runtimeModels, { defaultFollowChat: true });
            } else if (existing?.model) {
              try {
                resolvedMemberModel = resolveAvailableModelRef(existing.model, runtimeModels, { defaultFollowChat: true });
              } catch {
                resolvedMemberModel = existing.model;
              }
            } else {
              resolvedMemberModel = { vendor: FOLLOW_CHAT_MODEL_REF.vendor, id: FOLLOW_CHAT_MODEL_REF.id };
            }
          }
          const empInput = {
            ...(existing || {}),
            ...p,
            ...(args.id ? { id: args.id } : (existing?.id ? { id: existing.id } : {})),
            ...(existing?.version ? { expected_version: existing.version } : {}),
            workspace_id: teamId,
            name: String(args.name || p.name || existing?.name || "").trim(),
            roleId: String(args.roleId || args.role_id || p.roleId || p.role_id || existing?.roleId || "developer"),
            kind: kindVal,
            enabled: typeof args.enabled === "boolean" ? args.enabled : (typeof p.enabled === "boolean" ? p.enabled : (existing?.enabled ?? true)),
            canManage: typeof args.canManage === "boolean" ? args.canManage : (typeof args.can_manage === "boolean" ? args.can_manage : (existing?.canManage ?? false)),
            allowShell: typeof args.allowShell === "boolean" ? args.allowShell : (typeof args.allow_shell === "boolean" ? args.allow_shell : (readOnlyFlag ? false : (existing?.allowShell ?? true))),
            allowedPaths: args.allowedPaths ?? args.allowed_paths ?? p.allowedPaths ?? existing?.allowedPaths ?? ["."],
            ...(personaIdVal !== undefined ? { personaId: personaIdVal } : {}),
            ...(args.goal !== undefined || args.text !== undefined || p.goal !== undefined ? { goal: String(args.goal ?? args.text ?? p.goal ?? "") } : {}),
            ...(args.backstory !== undefined || p.backstory !== undefined ? { backstory: String(args.backstory ?? p.backstory ?? "") } : {}),
            ...(typeof readOnlyFlag === "boolean" ? { readOnly: readOnlyFlag } : {}),
            ...(typeof allowSubagentsFlag === "boolean" ? { allowSubagents: allowSubagentsFlag } : {}),
            ...(typeof longTermMemoryFlag === "boolean" ? { longTermMemory: longTermMemoryFlag } : {}),
            ...(args.modelConfig || p.modelConfig ? { modelConfig: args.modelConfig || p.modelConfig } : {}),
            ...(kindVal === "api" && resolvedMemberModel ? { model: resolvedMemberModel } : {})
          };
          if (!empInput.name) throw new Error("成员名称 name 不能为空。");
          const fmtEmp = (e) => [
            `名称：${e.name}`,
            `岗位：${e.roleId || "developer"}`,
            `类型：${e.kind || "api"} · 启用：${e.enabled !== false ? "是" : "否"} · 只读：${e.readOnly ? "是" : "否"} · 长期记忆：${e.longTermMemory ? "开" : "关"}`,
            `模型：${typeof e.model === "string" ? e.model : (e.model?.vendor === FOLLOW_CHAT_MODEL_REF.vendor ? FOLLOW_CHAT_MODEL_REF.name : (e.model?.vendor && e.model?.id ? `${e.model.vendor}/${e.model.id}` : (e.model?.id || e.model?.name || "默认")))}`,
            ...(e.personaId ? [`人设 ID：${e.personaId}`] : []),
            ...(e.goal ? [`职责与提示词：\n${e.goal}`] : []),
            ...(e.backstory ? [`补充背景：\n${e.backstory}`] : [])
          ].join("\n");
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}团队成员：「${empInput.name}」`,
            reason,
            changes: [{
              kind: existing ? "update" : "create",
              label: `成员：${empInput.name}`,
              lang: "markdown",
              before: existing ? fmtEmp(existing) : undefined,
              after: fmtEmp(empInput)
            }],
            signal
          });
          const saved = await staff.saveEmployee(empInput);
          if (typeof allowSubagentsFlag === "boolean" && collabApi?.runTeamAction && saved?.id) {
            await collabApi.runTeamAction(teamId, "teamMemberSettings", {
              memberId: saved.id,
              allowSubagents: allowSubagentsFlag,
              maxSubagents: args.maxSubagents ?? args.max_subagents ?? p.maxSubagents ?? 4
            });
          }
          if (args.place_on_canvas !== false && collabApi?.placeMemberOnCanvas && saved?.id) {
            await collabApi.placeMemberOnCanvas(teamId, saved.id, args.x, args.y);
          }
          return okResult({ member: saved, teamId }, `用户已批准，团队成员「${empInput.name}」已保存。`);
        }

        if (action === "delete_member" || action === "remove_member") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布操作接口未就绪。");
          const snap = service.staff?.snapshot?.(teamId);
          const target = (snap?.employees || []).find((e) => (args.id && e.id === args.id) || (args.name && e.name === args.name));
          if (!target) throw new Error(`找不到要删除的团队成员：${args.id || args.name}`);
          await requireApproval(callCtx, {
            domain,
            title: `删除团队成员：「${target.name}」`,
            reason,
            changes: [{ kind: "delete", label: `成员：${target.name}`, before: `名称：${target.name}\n岗位：${target.roleId}\n${target.goal || ""}` }],
            signal
          });
          await collabApi.runTeamAction(teamId, "teamDeleteMember", { employeeId: target.id });
          return okResult({ deletedMemberId: target.id, name: target.name, teamId }, `用户已批准，成员「${target.name}」已删除。`);
        }

        if (action === "place_node" || action === "move_node" || action === "add_node_instance" || action === "remove_node") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布操作接口未就绪。");
          const rawRef = args.node_id || args.nodeId || args.member_id || args.memberId || args.id || args.name;
          if (!rawRef) throw new Error("请提供成员名称或节点 ID（id / name / node_id）。");
          const resolved = collabApi.resolveNodeRef(teamId, rawRef);
          if (action === "remove_node") {
            await requireApproval(callCtx, {
              domain,
              title: `从协作画布移出节点：「${rawRef}」`,
              reason,
              changes: [{ kind: "delete", label: `画布节点：${resolved}`, before: `节点 ${resolved}（及关联连线）` }],
              signal
            });
            await collabApi.runTeamAction(teamId, "teamLayout", { nodes: { [resolved]: null } });
            return okResult({ removedNode: resolved, teamId }, `用户已批准，已从画布移出节点「${rawRef}」。`);
          }
          if (action === "add_node_instance") {
            const detail = collabApi.inspectTeam(teamId);
            const member = detail?.members?.find((m) => m.id === rawRef || m.memberId === rawRef || m.name === rawRef);
            if (!member) throw new Error(`找不到成员：${rawRef}`);
            const mid = member.memberId || member.id;
            const copyKey = `${mid}#${crypto.randomBytes(3).toString("hex")}`;
            await requireApproval(callCtx, {
              domain,
              title: `在画布上新增成员并行节点：「${member.name}」`,
              reason,
              changes: [{ kind: "create", label: `画布节点：${member.name} (${copyKey})`, after: `成员：${member.name}\n位置：(${args.x ?? "自动"}, ${args.y ?? "自动"})` }],
              signal
            });
            const placed = await collabApi.placeMemberOnCanvas(teamId, mid, args.x, args.y, copyKey);
            return okResult({ ...placed, memberId: mid, teamId }, `用户已批准，已新增成员「${member.name}」的并行画布节点。`);
          }
          await requireApproval(callCtx, {
            domain,
            title: `${action === "move_node" ? "移动" : "摆放"}画布节点：「${rawRef}」`,
            reason,
            changes: [{ kind: "action", label: `画布节点 ${resolved}`, before: "当前位置", after: `(${args.x ?? "自动"}, ${args.y ?? "自动"})` }],
            signal
          });
          const placed = await collabApi.placeMemberOnCanvas(teamId, resolved, args.x, args.y);
          return okResult({ ...placed, teamId }, `用户已批准，画布节点「${rawRef}」已更新。`);
        }

        if (action === "connect_nodes" || action === "disconnect_nodes") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布操作接口未就绪。");
          const fromRef = args.from || args.source;
          const toRef = args.to || args.target;
          if (!fromRef || !toRef) throw new Error("连线操作需要提供 from 和 to（可传成员名或节点 ID）。");
          const fromKey = collabApi.resolveNodeRef(teamId, fromRef);
          const toKey = collabApi.resolveNodeRef(teamId, toRef);
          const edgeType = action === "disconnect_nodes" ? "none" : (args.type === "peer" ? "peer" : "manage");
          const arrow = edgeType === "peer" ? "⇄（双向协作）" : edgeType === "manage" ? "→（管理下级）" : "✕（断开连线）";
          await requireApproval(callCtx, {
            domain,
            title: `${action === "disconnect_nodes" ? "断开" : "建立"}画布连线：${fromRef} ${arrow} ${toRef}`,
            reason,
            changes: [{
              kind: action === "disconnect_nodes" ? "delete" : "create",
              label: "协作画布连线",
              before: action === "disconnect_nodes" ? `${fromRef} ↔ ${toRef}` : undefined,
              after: action === "disconnect_nodes" ? undefined : `${fromRef} (${fromKey}) ${arrow} ${toRef} (${toKey})`
            }],
            signal
          });
          await collabApi.runTeamAction(teamId, "teamEdge", { from: fromKey, to: toKey, type: edgeType });
          return okResult({ from: fromKey, to: toKey, type: edgeType, teamId }, `用户已批准，画布连线已${action === "disconnect_nodes" ? "断开" : "建立"}。`);
        }

        if (action === "save_provider" || action === "save_note" || action === "delete_provider" || action === "board_add") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布接口未就绪。");
          const detail = collabApi.inspectTeam(teamId);
          const curProviders = detail?.canvas?.providers || {};
          if (action === "delete_provider") {
            const pid = String(args.id || "").trim() || Object.entries(curProviders).find(([, p]) => p?.name === args.name)?.[0] || "";
            if (!pid || !curProviders[pid]) throw new Error(`找不到画布接口/便签节点：${args.id || args.name}`);
            const prevP = curProviders[pid];
            await requireApproval(callCtx, {
              domain,
              title: `删除画布节点：「${prevP.name || pid}」`,
              reason,
              changes: [{ kind: "delete", label: `画布节点：${prevP.name || pid}`, before: JSON.stringify(prevP, null, 2) }],
              signal
            });
            await collabApi.runTeamAction(teamId, "portProviderDelete", { id: pid });
            return okResult({ deletedProviderId: pid, teamId }, `用户已批准，画布节点已删除。`);
          }
          if (action === "board_add") {
            const pid = String(args.id || "").trim() || Object.entries(curProviders).find(([, p]) => p?.type === "board" && (!args.name || p.name === args.name))?.[0] || "";
            const body = String(args.text || args.value || "").trim();
            if (!pid || !body) throw new Error("向共享看板写入需要提供看板 id/name 和正文 text。");
            await requireApproval(callCtx, {
              domain,
              title: `向共享看板「${curProviders[pid]?.name || pid}」添加记录`,
              reason,
              changes: [{ kind: "create", label: `共享看板：${curProviders[pid]?.name || pid}`, after: body }],
              signal
            });
            const res = await collabApi.runTeamAction(teamId, "portBoardAdd", { id: pid, text: body });
            return okResult(res, "用户已批准，已写入共享看板。");
          }
          const pType = action === "save_note" ? "note" : String(args.type || "doc").trim();
          const pName = String(args.name || args.title || (pType === "note" ? "便签" : "共享资料")).trim();
          const existingId = args.id && curProviders[args.id] ? args.id : "";
          const prevP = existingId ? curProviders[existingId] : null;
          const nextConfig = {
            ...(prevP?.config || {}),
            ...(args.config && typeof args.config === "object" ? args.config : {}),
            ...(args.text !== undefined ? { text: String(args.text) } : {}),
            ...(args.color ? { color: String(args.color) } : {})
          };
          await requireApproval(callCtx, {
            domain,
            title: `${prevP ? "修改" : "新建"}画布${pType === "note" ? "便签" : "接口节点"}：「${pName}」`,
            reason,
            changes: [{
              kind: prevP ? "update" : "create",
              label: `${pType === "note" ? "便签" : `接口节点 (${pType})`}：${pName}`,
              lang: "markdown",
              before: prevP ? (prevP.config?.text ?? JSON.stringify(prevP.config || {}, null, 2)) : undefined,
              after: nextConfig.text ?? JSON.stringify(nextConfig, null, 2)
            }],
            signal
          });
          const res = await collabApi.runTeamAction(teamId, "portProvider", {
            ...(existingId ? { id: existingId } : {}),
            type: pType,
            name: pName,
            ...(Number.isFinite(Number(args.x)) ? { x: Math.round(Number(args.x)) } : {}),
            ...(Number.isFinite(Number(args.y)) ? { y: Math.round(Number(args.y)) } : {}),
            config: nextConfig
          });
          return okResult({ provider: res, teamId }, `用户已批准，画布节点「${pName}」已保存。`);
        }

        if (action === "feed_port" || action === "unfeed_port") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布接口未就绪。");
          if (action === "unfeed_port") {
            const fid = args.id || args.feed_id;
            if (!fid) throw new Error("断开端口连线需要提供 feed id。");
            await requireApproval(callCtx, {
              domain,
              title: `断开端口接线：${fid}`,
              reason,
              changes: [{ kind: "delete", label: `端口连线 ${fid}`, before: `接口连线 ${fid}` }],
              signal
            });
            const res = await collabApi.runTeamAction(teamId, "portUnfeed", { id: fid });
            return okResult(res, "用户已批准，端口连线已断开。");
          }
          const from = collabApi.resolveNodeRef(teamId, args.from || args.source);
          const to = collabApi.resolveNodeRef(teamId, args.to || args.target);
          const port = String(args.port || "knowledge").trim();
          if (!from || !to) throw new Error("端口接线需要提供 from（接口节点 ID 或成员名）、to（目标成员名/节点 ID）和 port。");
          await requireApproval(callCtx, {
            domain,
            title: `接入成员端口：${args.from || from} → ${args.to || to} 的「${port}」口`,
            reason,
            changes: [{ kind: "create", label: `端口接线 (${port})`, after: `${args.from || from} → ${args.to || to} · 端口：${port}${args.mode ? ` · 模式：${args.mode}` : ""}` }],
            signal
          });
          const res = await collabApi.runTeamAction(teamId, "portFeed", {
            from,
            to,
            port,
            ...(args.out ? { out: args.out } : {}),
            ...(args.mode ? { mode: args.mode } : {}),
            replace: args.replace === true
          });
          return okResult(res, "用户已批准，端口接线已生效。");
        }

        if (action === "save_group" || action === "delete_group") {
          if (!collabApi?.runTeamAction) throw new Error("协作画布接口未就绪。");
          const detail = collabApi.inspectTeam(teamId);
          const groups = Array.isArray(detail?.canvas?.groups) ? detail.canvas.groups.map((g) => ({ ...g })) : [];
          if (action === "delete_group") {
            const target = groups.find((g) => (args.id && g.id === args.id) || (args.title || args.name) && g.title === (args.title || args.name));
            if (!target) throw new Error(`找不到画布分组：${args.id || args.title || args.name}`);
            await requireApproval(callCtx, {
              domain,
              title: `删除画布分组：「${target.title}」`,
              reason,
              changes: [{ kind: "delete", label: `分组：${target.title}`, before: JSON.stringify(target, null, 2) }],
              signal
            });
            const res = await collabApi.runTeamAction(teamId, "teamGroups", { groups: groups.filter((g) => g.id !== target.id) });
            return okResult(res, `用户已批准，分组「${target.title}」已删除。`);
          }
          const gTitle = String(args.title || args.name || "新分组").trim();
          const idx = groups.findIndex((g) => (args.id && g.id === args.id) || (!args.id && g.title === gTitle));
          const prevG = idx >= 0 ? groups[idx] : null;
          const nextG = {
            id: prevG?.id || args.id || `grp_${crypto.randomBytes(4).toString("hex")}`,
            title: gTitle,
            color: String(args.color || prevG?.color || "#4f8cff"),
            x: Number.isFinite(Number(args.x)) ? Math.round(Number(args.x)) : (prevG?.x ?? 80),
            y: Number.isFinite(Number(args.y)) ? Math.round(Number(args.y)) : (prevG?.y ?? 80),
            w: Number.isFinite(Number(args.w ?? args.width)) ? Math.round(Number(args.w ?? args.width)) : (prevG?.w ?? 460),
            h: Number.isFinite(Number(args.h ?? args.height)) ? Math.round(Number(args.h ?? args.height)) : (prevG?.h ?? 280)
          };
          if (idx >= 0) groups[idx] = nextG; else groups.push(nextG);
          await requireApproval(callCtx, {
            domain,
            title: `${prevG ? "修改" : "新建"}画布分组：「${gTitle}」`,
            reason,
            changes: [{ kind: prevG ? "update" : "create", label: `分组：${gTitle}`, lang: "json", before: prevG ? JSON.stringify(prevG, null, 2) : undefined, after: JSON.stringify(nextG, null, 2) }],
            signal
          });
          const res = await collabApi.runTeamAction(teamId, "teamGroups", { groups });
          return okResult({ group: nextG, ...res, teamId }, `用户已批准，分组「${gTitle}」已保存。`);
        }

        if ((action === "set_team_rules" || action === "set_team_mode") && collabApi?.mutateTeam) {
          const before = collabApi.inspectTeam(teamId);
          await requireApproval(callCtx, {
            domain,
            title: action === "set_team_mode" ? `修改团队讨论模式为 ${args.mode || args.value}` : `修改团队协作规范`,
            reason,
            changes: [{
              kind: action === "set_team_mode" ? "toggle" : (before?.rules ? "update" : "create"),
              label: action === "set_team_mode" ? "讨论模式" : "团队补充规则",
              lang: action === "set_team_mode" ? "" : "markdown",
              before: action === "set_team_mode" ? before?.mode : (before?.rules || undefined),
              after: args.mode ?? args.rules ?? args.text ?? args.value
            }],
            signal
          });
          const res = await collabApi.mutateTeam(teamId, action, args);
          return okResult(res, "用户已批准，团队协作设置已更新。");
        }

        throw new Error(`team 不支持的 action：${action}。支持：${DOMAIN_ACTIONS.team.join(", ")}`);
      }

      // ==================== 9. BLUEPRINT / AUTOMATIONS / WORKFLOWS / WORK ====================
      if (domain === "blueprint") {
        const bpApi = globalThis.__ocBlueprintBusApi;
        if (!bpApi) throw new Error("蓝图模块尚未初始化。");
        if (isAllDeControlReadAction(action)) {
          return okResult(bpApi.inspect());
        }
        const merged = { ...args, ...(args.patch && typeof args.patch === "object" ? args.patch : {}) };
        const refNode = bpApi.resolveNode?.(merged.project_id, merged.node_id || merged.nodeId || merged.id);
        const fmtBpNode = (n) => `节点：${n.number ? `${n.number} · ` : ""}${n.name || ""}\n只读：${n.readOnly ? "是" : "否"}${n.collabMemberId ? `\n绑定成员：${n.collabMemberId}` : ""}\n\n${n.task || ""}`;
        let bpTitle = `操作蓝图：${action}${merged.name || merged.title ? `（${merged.name || merged.title}）` : ""}`;
        let bpChange;
        if (action === "add_node" || action === "add") {
          bpTitle = `在蓝图新建节点：「${merged.name || "新节点"}」`;
          bpChange = {
            kind: "create",
            label: `蓝图节点：${merged.name || "新节点"}`,
            lang: "markdown",
            after: `名称：${merged.name || ""}${merged.parent ? `\n前置节点：${merged.parent}` : ""}${merged.readOnly ? "\n只读：是" : ""}\n\n${merged.task || merged.brief || merged.goal || merged.text || merged.description || ""}`
          };
        } else if ((action === "update_node" || action === "edit_node" || action === "edit") && refNode) {
          bpTitle = `修改蓝图节点：「${refNode.number} · ${refNode.name}」`;
          bpChange = {
            kind: "update",
            label: `蓝图节点：${refNode.number} · ${refNode.name}`,
            lang: "markdown",
            before: fmtBpNode(refNode),
            after: fmtBpNode({
              ...refNode,
              name: merged.name ?? refNode.name,
              task: merged.task ?? merged.brief ?? merged.goal ?? merged.text ?? refNode.task,
              readOnly: typeof merged.readOnly === "boolean" ? merged.readOnly : refNode.readOnly,
              collabMemberId: merged.collabMemberId ?? refNode.collabMemberId
            })
          };
        } else if ((action === "delete_node" || action === "remove_node" || action === "remove") && refNode) {
          bpTitle = `删除蓝图节点：「${refNode.number} · ${refNode.name}」`;
          bpChange = { kind: "delete", label: `蓝图节点：${refNode.number} · ${refNode.name}`, before: fmtBpNode(refNode) };
        } else if (action === "create_project" || action === "create") {
          bpTitle = `新建蓝图项目：「${merged.goal || merged.title || merged.name || "新蓝图"}」`;
          bpChange = { kind: "create", label: "新蓝图项目", lang: "markdown", after: `目标：${merged.goal || merged.title || merged.name || ""}${merged.workspace ? `\n工作区：${merged.workspace}` : ""}` };
        } else if (action === "save_note") {
          bpTitle = `在蓝图画布保存便签：「${merged.name || merged.title || "便签"}」`;
          bpChange = { kind: "create", label: `蓝图便签：${merged.name || merged.title || "便签"}`, lang: "markdown", after: String(merged.text || merged.content || "") };
        } else {
          bpChange = { kind: "action", label: `蓝图 ${action}`, before: refNode ? `${refNode.number} · ${refNode.name}` : "当前蓝图画布", after: clip(merged, 600) };
        }
        await requireApproval(callCtx, {
          domain,
          title: bpTitle,
          reason,
          changes: [bpChange],
          signal
        });
        const res = await bpApi.mutate(action, args);
        return okResult(res, "用户已批准，蓝图已更新。");
      }

      if (domain === "automations" || domain === "workflows" || domain === "work") {
        const waApi = globalThis.__ocWorkAutoControlApi;
        if (!waApi) throw new Error("工作与自动化存储未就绪。");
        if (isAllDeControlReadAction(action)) {
          return okResult(waApi.inspect(domain, args));
        }
        const beforeText = waApi.describeBefore?.(domain, args);
        const isDelete = action === "delete" || action === "remove";
        const isCreate = !isDelete && (!args.id || action === "create" || beforeText === "（新增或批量变更）");
        await requireApproval(callCtx, {
          domain,
          title: `${isDelete ? "删除" : isCreate ? "新建" : "修改"}${DOMAIN_LABELS[domain]}${args.name || args.title ? `：「${args.name || args.title}」` : ""}`,
          reason,
          changes: [{
            kind: isDelete ? "delete" : isCreate ? "create" : "update",
            label: `${DOMAIN_LABELS[domain]} (${action})`,
            lang: "json",
            before: isCreate ? undefined : beforeText,
            after: isDelete ? undefined : JSON.stringify(args.patch || args, null, 2)
          }],
          signal
        });
        const out = await waApi.mutate(domain, action, args);
        return okResult(out, `用户已批准，${DOMAIN_LABELS[domain]}已更新。`);
      }

      // ==================== 9.5 MEMORY & MCP (项目记忆库与外部 MCP 互通) ====================
      if (domain === "memory") {
        const bridge = getBridge();
        const memStore = bridge?.memory || service?.memory;
        const projDir = wsRoot ? path.join(wsRoot, ".allde-project") : "";
        if (isAllDeControlReadAction(action)) {
          if (action === "search" && memStore?.search) {
            return okResult(await memStore.search(wsRoot, { query: String(args.query || args.text || args.name || ""), limit: Number(args.limit) || 12 }));
          }
          if (memStore?.brief) {
            return okResult(await memStore.brief(wsRoot));
          }
          const files = projDir && fs.existsSync(projDir) ? fs.readdirSync(projDir).filter((f) => /\.md$/i.test(f)) : [];
          return okResult({ workspaceRoot: wsRoot || null, projectMemoryFiles: files });
        }
        if (action === "append" || action === "save" || action === "create") {
          const textVal = String(args.text || args.content || "").trim();
          const kind = String(args.kind || "note").trim();
          if (!textVal) throw new Error("写入记忆需要提供 text。");
          await requireApproval(callCtx, {
            domain,
            title: `写入项目记忆（${kind}）`,
            reason,
            changes: [{ kind: "create", label: `记忆条目 (${kind})`, lang: "markdown", after: textVal }],
            signal
          });
          if (memStore?.append) {
            const out = await memStore.append(wsRoot, { kind, text: textVal, title: args.title || args.name, tags: args.tags });
            return okResult(out, "用户已批准，记忆已写入。");
          }
          throw new Error("记忆库写入服务未就绪，可直接调用 bridge_memory_append 工具。");
        }
        if (action === "forget" || action === "delete") {
          const target = String(args.id || args.text || args.name || "").trim();
          if (!target) throw new Error("作废记忆需要提供 id 或关键词 text。");
          await requireApproval(callCtx, {
            domain,
            title: `作废记忆条目：「${target}」`,
            reason,
            changes: [{ kind: "delete", label: "项目记忆", before: target }],
            signal
          });
          if (memStore?.forget) {
            const out = await memStore.forget(wsRoot, { id: args.id, text: args.text || args.name });
            return okResult(out, "用户已批准，记忆条目已标记作废。");
          }
          throw new Error("记忆库服务未就绪，可直接调用 bridge_memory_forget 工具。");
        }
        throw new Error(`memory 不支持的 action：${action}。支持：${DOMAIN_ACTIONS.memory.join(", ")}`);
      }

      if (domain === "mcp") {
        const mcpFile = path.join(getAllDeHomeDir(), "mcp-servers.json");
        const extReg = globalThis.__ocExternalMcp;
        const curJson = readJsonSafe(mcpFile, { mcpServers: {} });
        const servers = curJson && typeof curJson.mcpServers === "object" && curJson.mcpServers ? curJson.mcpServers : {};
        if (isAllDeControlReadAction(action)) {
          const runtimeStatus = extReg?.snapshot?.() || extReg?.status?.() || null;
          return okResult({ file: mcpFile, mcpServers: redactSecrets(servers), runtimeStatus: redactSecrets(runtimeStatus) });
        }
        const sName = String(args.name || args.id || "").trim();
        if (!sName) throw new Error("请提供 MCP 服务器名称 name。");
        if (action === "delete" || action === "remove") {
          if (!servers[sName]) throw new Error(`找不到 MCP 服务器：${sName}`);
          const next = { ...curJson, mcpServers: { ...servers } };
          delete next.mcpServers[sName];
          await requireApproval(callCtx, {
            domain,
            title: `删除外部 MCP 服务器：「${sName}」`,
            reason,
            changes: [{ kind: "delete", label: `MCP: ${sName}`, before: JSON.stringify(redactSecrets(servers[sName]), null, 2) }],
            signal
          });
          writeAtomicUtf8(mcpFile, JSON.stringify(next, null, 2) + "\n");
          try { await extReg?.reload?.(); } catch {}
          return okResult({ deletedServer: sName }, `用户已批准，MCP 服务器「${sName}」已删除。`);
        }
        if (action === "toggle") {
          if (!servers[sName]) throw new Error(`找不到 MCP 服务器：${sName}`);
          const on = args.enabled !== false;
          const nextEntry = { ...servers[sName], disabled: !on };
          const next = { ...curJson, mcpServers: { ...servers, [sName]: nextEntry } };
          await requireApproval(callCtx, {
            domain,
            title: `${on ? "启用" : "停用"} MCP 服务器：「${sName}」`,
            reason,
            changes: [{ kind: "toggle", label: `MCP: ${sName}`, before: servers[sName].disabled ? "停用" : "启用", after: on ? "启用" : "停用" }],
            signal
          });
          writeAtomicUtf8(mcpFile, JSON.stringify(next, null, 2) + "\n");
          try { await extReg?.reload?.(); } catch {}
          return okResult({ server: sName, enabled: on }, `用户已批准，MCP 服务器「${sName}」已${on ? "启用" : "停用"}。`);
        }
        if (action === "save" || action === "upsert" || action === "create" || action === "update") {
          const spec = args.spec && typeof args.spec === "object" ? args.spec : (args.patch && typeof args.patch === "object" ? args.patch : null);
          if (!spec) throw new Error("保存 MCP 服务器需要提供 spec 或 patch（如 { command, args, env } 或 { url }）。");
          const prev = servers[sName];
          const nextEntry = { ...(prev || {}), ...spec };
          const next = { ...curJson, mcpServers: { ...servers, [sName]: nextEntry } };
          await requireApproval(callCtx, {
            domain,
            title: `${prev ? "修改" : "新增"}外部 MCP 服务器：「${sName}」`,
            reason,
            changes: [{ kind: prev ? "update" : "create", label: `MCP: ${sName}`, lang: "json", before: prev ? JSON.stringify(redactSecrets(prev), null, 2) : undefined, after: JSON.stringify(redactSecrets(nextEntry), null, 2) }],
            signal
          });
          writeAtomicUtf8(mcpFile, JSON.stringify(next, null, 2) + "\n");
          try { await extReg?.reload?.(); } catch {}
          return okResult({ server: sName, config: redactSecrets(nextEntry) }, `用户已批准，MCP 服务器「${sName}」已保存。`);
        }
        throw new Error(`mcp 不支持的 action：${action}。支持：${DOMAIN_ACTIONS.mcp.join(", ")}`);
      }

      // ==================== 10. PROVIDERS & MODEL_GROUPS ====================
      if (domain === "providers" || domain === "model_groups") {
        if (!context?.globalState) throw new Error("扩展存储不可用。");
        const key = domain === "providers" ? "allde.providers.v1" : "allde.modelGroups.v1";
        const list = Array.isArray(context.globalState.get(key)) ? context.globalState.get(key) : [];

        if (isAllDeControlReadAction(action)) {
          const runtimeModels = await listAvailableRuntimeModels();
          const availableModels = runtimeModels.map((m) => ({
            vendor: m.vendor,
            id: m.id,
            name: m.name,
            ...(m.group ? { group: m.group } : {})
          }));
          return okResult({ [domain]: redactSecrets(list), availableModelsCount: availableModels.length, availableModels });
        }

        const nextList = JSON.parse(JSON.stringify(list));
        let changeTitle = "";
        if (action === "delete" || action === "remove") {
          const idx = nextList.findIndex((x) => x.id === args.id || x.name === args.name || x.alias === args.name);
          if (idx < 0) throw new Error(`找不到条目：${args.id || args.name}`);
          const removed = nextList.splice(idx, 1)[0];
          changeTitle = `删除${DOMAIN_LABELS[domain]}：「${removed.name || removed.alias || removed.id}」`;
        } else {
          const item = args.patch && typeof args.patch === "object" ? args.patch : args;
          const idx = nextList.findIndex((x) => (item.id && x.id === item.id) || (item.name && x.name === item.name));
          const prev = idx >= 0 ? nextList[idx] : null;
          const merged = {
            ...(prev || { id: `${domain === "providers" ? "prov" : "mg"}_${crypto.randomUUID().slice(0, 8)}` }),
            ...(args.patch || {})
          };
          if (args.name) merged.name = String(args.name);
          if (args.baseUrl) merged.baseUrl = String(args.baseUrl).trim().replace(/\/+$/, "");
          if (Array.isArray(args.models)) merged.models = args.models;
          if (typeof args.enabled === "boolean") merged.enabled = args.enabled;
          delete merged.apiKey; // API 密钥只走安全存储
          if (idx >= 0) nextList[idx] = merged;
          else nextList.push(merged);
          changeTitle = `${prev ? "修改" : "新增"}${DOMAIN_LABELS[domain]}：「${merged.name || merged.alias || merged.id}」`;
        }

        await requireApproval(callCtx, {
          domain,
          title: changeTitle,
          reason,
          changes: [{ label: DOMAIN_LABELS[domain], before: redactSecrets(list), after: redactSecrets(nextList) }],
          signal
        });

        await context.globalState.update(key, nextList);
        if (domain === "providers" && typeof args.apiKey === "string" && args.apiKey.trim()) {
          const target = nextList.find((x) => x.id === args.id || x.name === args.name) || nextList.at(-1);
          if (target?.id) await context.secrets.store(`allde.provider.${target.id}.apiKey`, args.apiKey.trim());
        }
        try { await vscode.commands.executeCommand("allde.providers.refreshModels"); } catch {}
        return okResult({ [domain]: redactSecrets(nextList) }, `用户已批准，${DOMAIN_LABELS[domain]}已更新。`);
      }

      // ==================== 10.5 SOFTWARE (本地软件与运行环境) ====================
      if (domain === "software") {
        const sw = globalThis.__alldeSoftwareManager || getSharedSoftwareManager();
        if (action === "search" || (isAllDeControlReadAction(action) && args.query)) {
          const res = await sw.searchOnline(String(args.query || args.name || args.id || ""));
          return okResult(res);
        }
        if (action === "sync") {
          const snap = await sw.syncRemoteManifests({ force: true });
          return okResult({ remote: snap.remote, skillScan: snap.skillScan, items: snap.items });
        }
        if (action === "updates") {
          const snap = await sw.checkUpdates({ force: args.force !== false });
          return okResult({ manager: snap.manager, upgrades: snap.upgrades });
        }
        if (isAllDeControlReadAction(action)) {
          let snap = sw.read();
          if (!snap.remote?.updatedAt && !snap.remote?.syncing) {
            snap = await sw.syncRemoteManifests({ force: false });
          }
          return okResult({
            manager: snap.manager,
            remote: snap.remote,
            skillScan: snap.skillScan,
            installedCount: snap.items.filter((x) => x.installed).length,
            totalCount: snap.items.length,
            upgradableCount: snap.upgrades.list.length,
            items: snap.items,
            upgrades: snap.upgrades.list
          });
        }

        const targetName = String(args.name || args.id || args.key || args.wingetId || "").trim();
        if (action === "bind_path") {
          const exePath = String(args.value ?? args.path ?? "").trim();
          if (!targetName) throw new Error("请提供要绑定的软件 key 或 id。");
          await requireApproval(callCtx, {
            domain,
            title: `${exePath ? "绑定" : "清除"}软件本地路径：${targetName}`,
            reason,
            changes: [{ label: `软件 ${targetName}`, before: "自动探测路径", after: exePath || "（恢复自动探测）" }],
            signal
          });
          const out = sw.bindCustomPath(targetName, exePath);
          return okResult(out, `用户已批准，软件 ${targetName} 路径已更新并注入 PATH。`);
        }

        if (action === "install" || action === "upgrade" || action === "uninstall") {
          if (!targetName) throw new Error("请提供目标软件 key 或 winget 包 ID（如 ffmpeg 或 Gyan.FFmpeg）。");
          const snapBefore = sw.read();
          const known = snapBefore.items.find((x) => x.key === targetName || x.name.toLowerCase() === targetName.toLowerCase() || (x.wingetId && x.wingetId.toLowerCase() === targetName.toLowerCase()));
          const spec = known ? known.key : { wingetId: args.wingetId || targetName, name: args.name || targetName };
          const labelVerb = action === "uninstall" ? "卸载" : action === "upgrade" ? "更新" : "安装";
          await requireApproval(callCtx, {
            domain,
            title: `${labelVerb}本地软件：「${known?.name || targetName}」`,
            reason,
            changes: [{
              label: `${labelVerb}软件`,
              before: known?.installed ? `已安装 (${known.location || known.version || "本机"})` : "未安装",
              after: `${snapBefore.manager.name} ${action} ${known?.wingetId || args.wingetId || targetName}`
            }],
            signal
          });
          const taskKey = action === "uninstall" ? sw.uninstall(spec) : action === "upgrade" ? sw.upgrade(spec) : sw.install(spec);
          if (args.wait === false) {
            return okResult({ queued: true, key: taskKey }, `用户已批准，软件「${known?.name || targetName}」已加入${labelVerb}队列。`);
          }
          const done = await sw.wait(taskKey, signal);
          if (!done.ok) throw new Error(`${labelVerb}失败：${done.error}`);
          return okResult(done, `用户已批准并完成${labelVerb}：${done.location || known?.name || targetName}（已自动注入运行 PATH）。`);
        }

        throw new Error(`software 不支持的 action：${action}`);
      }

      // ==================== 11. STORAGE & WORKBENCH_COMMAND (万能逃生舱) ====================
      if (domain === "storage") {
        if (!context) throw new Error("扩展上下文不可用。");
        const rawScope = String(args.scope || "").trim().toLowerCase();
        const storeScope = rawScope === "workspace" ? "workspace" : rawScope === "all" ? "all" : "global";
        const sKey = String(args.key || "").trim();

        if (isAllDeControlReadAction(action)) {
          if (!sKey) {
            const filter = String(args.filter || args.query || args.name || "").trim().toLowerCase();
            const listKeys = (m) => {
              const all = typeof m?.keys === "function" ? m.keys() : [];
              return all.filter((k) => !SECRET_KEY_RE.test(k) && (!filter || String(k).toLowerCase().includes(filter)));
            };
            if (storeScope === "all") {
              const globalKeys = listKeys(context.globalState);
              const workspaceKeys = listKeys(context.workspaceState);
              return okResult({
                scope: "all",
                global: { total: globalKeys.length, keys: globalKeys.slice(0, 200) },
                workspace: { total: workspaceKeys.length, keys: workspaceKeys.slice(0, 200) }
              }, "已列出非敏感存储键（传入 key 可读取对应键值）。");
            }
            const memento = storeScope === "workspace" ? context.workspaceState : context.globalState;
            const keys = listKeys(memento);
            return okResult({ scope: storeScope, total: keys.length, keys: keys.slice(0, 200) }, "已列出非敏感存储键（传入 key 可读取对应键值）。");
          }
          if (SECRET_KEY_RE.test(sKey)) throw new Error("安全限制：禁止通过通用存储接口直接读写密钥项。");
          if (storeScope === "all") {
            return okResult({
              scope: "all",
              key: sKey,
              global: redactSecrets(context.globalState.get(sKey)),
              workspace: redactSecrets(context.workspaceState.get(sKey))
            });
          }
          const memento = storeScope === "workspace" ? context.workspaceState : context.globalState;
          return okResult({ scope: storeScope, key: sKey, value: redactSecrets(memento.get(sKey)) });
        }

        if (!sKey) throw new Error("请提供存储键 key（如 allde.xxx）。");
        if (SECRET_KEY_RE.test(sKey)) throw new Error("安全限制：禁止通过通用存储接口直接读写密钥项。");
        const writeScope = storeScope === "workspace" ? "workspace" : "global";
        const memento = writeScope === "workspace" ? context.workspaceState : context.globalState;

        const prevVal = memento.get(sKey);
        const nextVal = action === "delete" ? undefined : args.value;
        await requireApproval(callCtx, {
          domain,
          title: `${action === "delete" ? "清除" : "修改"} AllDe 内部状态键：${sKey}（${writeScope}）`,
          reason,
          changes: [{ label: `${writeScope}State[${sKey}]`, before: redactSecrets(prevVal), after: redactSecrets(nextVal) }],
          signal
        });
        await memento.update(sKey, nextVal);
        return okResult({ scope: writeScope, key: sKey, value: redactSecrets(memento.get(sKey)) }, `用户已批准，状态存储 ${sKey} 已更新。`);
      }

      if (domain === "workbench_command") {
        const cmd = String(args.command || args.id || args.name || "").trim();
        if (isAllDeControlReadAction(action)) {
          const all = await vscode.commands.getCommands(true);
          const filter = String(args.filter || "allde.").toLowerCase();
          return okResult({ commands: all.filter((c) => c.toLowerCase().includes(filter)).slice(0, 300) });
        }
        if (!cmd) throw new Error("请提供要执行的命令 ID command。");
        const cmdArgs = Array.isArray(args.args) ? args.args : [];
        await requireApproval(callCtx, {
          domain,
          title: `执行工作台命令：${cmd}`,
          reason,
          changes: [{ label: `命令 ${cmd}`, before: "未执行", after: `参数：${clip(cmdArgs, 600)}` }],
          signal
        });
        const cmdRes = await vscode.commands.executeCommand(cmd, ...cmdArgs);
        return okResult({ command: cmd, result: cmdRes ?? null }, `用户已批准，命令 ${cmd} 已执行。`);
      }

      throw new Error(`未处理的 domain/action：${domain}/${action}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        structuredContent: { ok: false, domain, action, error: error?.code || "CONTROL_ERROR", message: msg },
        content: [{ type: "text", text: msg }]
      };
    }
  }

  const api = {
    execute,
    getActiveControlPrompts,
    resolveControlPrompt,
    requestControlApproval,
    getAuditHistory: () => historyLog.slice(),
    setCustomApprover: (fn) => { customApprover = typeof fn === "function" ? fn : null; }
  };
  globalThis.__ocAllDeSelfControl = api;
  return api;
}

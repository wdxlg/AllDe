// allde-self-control.mjs — AllDe 全域自控与弹窗审批中心
// 让 AllDe 内的任意 AI（主对话、悬浮球、蓝图、团队协作、子代理、MCP）有权读取并修改 AllDe 自身的任何配置与资产：
// 规则中心、项目规则文件、人设库与会话人设、全局/工作区设置、主题、悬浮球、技能、插件、斜杠指令、自定义工具、Hooks、
// 工具开关、子代理与模型工具、团队与成员/岗位/画布、蓝图、自动化、工作流、工作项、模型提供商与模型分组、底层状态存储及工作台命令。
// 安全铁律：只读查询直接返回（密钥自动脱敏）；任何修改/新建/删除/切换/执行操作一律强制弹出用户审批窗口（不受 auto / fullAuto 免审影响），用户点击批准后才真正落盘生效。

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { getSharedSoftwareManager } from "./software-manager.mjs";

export const ALLDE_CONTROL_TOOL_NAME = "allde_control";

const CONTROL_DOMAINS = [
  "overview",
  "rules",
  "personas",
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
  "team",
  "blueprint",
  "automations",
  "workflows",
  "work",
  "providers",
  "model_groups",
  "storage",
  "workbench_command"
];

const DOMAIN_LABELS = {
  overview: "AllDe 全局总览",
  rules: "规则中心与项目规则",
  personas: "人设库与入口人设",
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
  team: "团队协作与成员画布",
  blueprint: "蓝图项目与节点",
  automations: "定时自动化任务",
  workflows: "工作流定义",
  work: "项目工作项",
  providers: "模型提供商配置",
  model_groups: "模型分组策略",
  storage: "AllDe 状态与配置存储",
  workbench_command: "AllDe 工作台命令"
};

const READ_ACTIONS = new Set(["get", "list", "inspect", "read", "overview", "search", "status", "updates"]);

export const ALLDE_CONTROL_TOOL_DEFINITION = {
  name: ALLDE_CONTROL_TOOL_NAME,
  title: "AllDe 全域配置管理（需弹窗审批）",
  description: [
    "读取或修改 AllDe 软件自身的任何配置与资产（规则、人设、设置、主题、悬浮球、技能、插件、本地软件环境、斜杠指令、自定义工具、Hooks、工具开关、子代理、团队成员与画布、蓝图、自动化、工作流、工作项、模型提供商、模型分组、底层存储及工作台命令）。",
    "只读操作（action=inspect/list/get）无需确认，建议修改前先 inspect 当前配置；",
    "任何写操作（action=upsert/create/update/delete/toggle/select/set/run 等）都会自动向用户弹出审批确认框，展示修改摘要与前后对比，用户点击「批准并应用」后立即生效。",
    "常用示例：",
    "1) 查看全貌：{domain:'overview', action:'inspect'}；",
    "2) 修改规则：{domain:'rules', action:'upsert_rule', preset:'chat'|'global'|组ID, name:'规则名', text:'规则正文', enabled:true, reason:'原因'}，或 action:'toggle_rule'/'delete_rule'/'save_preset'/'select_preset'/'save_file_rule'；",
    "3) 修改人设：{domain:'personas', action:'save', id?:人设ID, name:'人设名', text:'人设系统提示词', activate_for?:'chat'|'collab'|'mcp'|'session'}，或 action:'activate'/'delete'；",
    "4) 修改设置/主题/悬浮球：{domain:'settings', action:'set', key:'allde.chat.aiTitle', value:true}，{domain:'theme', action:'set', value:'Dark 2026'}，{domain:'floatball', action:'update', patch:{hotkey:'Ctrl+Alt+Space', showWorkspace:true}}；",
    "5) 管理技能/软件环境/指令/工具/子代理/团队/自动化/提供商/任意存储：传对应 domain 与 payload/patch（如 {domain:'software', action:'inspect'|'search'|'install'|'upgrade', name:'ffmpeg'}）。"
  ].join(""),
  inputSchema: {
    type: "object",
    additionalProperties: true,
    required: ["domain", "action"],
    properties: {
      domain: {
        type: "string",
        enum: CONTROL_DOMAINS,
        description: "要查看或修改的 AllDe 模块领域。"
      },
      action: {
        type: "string",
        description: "操作名。只读：inspect / list / get；修改：upsert_rule / toggle_rule / delete_rule / save_preset / delete_preset / select_preset / bind_workspace / save_file_rule / delete_file_rule / save / update / create / delete / toggle / activate / set / batch_set / run。"
      },
      id: { type: "string", description: "目标条目 ID（如规则 ID、人设 ID、团队成员 ID、自动化 ID、提供商 ID 等）。" },
      name: { type: "string", description: "名称（规则名、人设名、技能名、指令名、成员名等）。" },
      text: { type: "string", description: "正文内容（规则文本、人设系统提示词、技能 SKILL.md、斜杠指令正文等）。" },
      key: { type: "string", description: "设置项键名（如 allde.chat.permissionMode）或存储键名。" },
      value: { description: "设置值或写入内容。" },
      preset: { type: "string", description: "规则组标识：'chat'（当前 Chat 规则组）、'global'（通用规则组）、规则组 ID 或规则组名称。" },
      scope: { type: "string", enum: ["global", "workspace", "user", "session"], description: "作用域（默认 global 或 user）。" },
      enabled: { type: "boolean", description: "启用或停用开关。" },
      activate_for: { type: "string", description: "保存人设或规则组后同时激活到的入口：'chat' | 'collab' | 'mcp' | 'session' | 'floatball'。" },
      patch: { type: "object", description: "结构化更新字段对象。" },
      reason: { type: "string", description: "向用户弹窗说明为什么要做这项修改（简明中文，显示在审批弹窗中）。" }
    }
  },
  annotations: {
    title: "AllDe 全域配置管理",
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

/**
 * 创建全局唯一的 AllDe 自控与弹窗审批宿主
 */
export function createAllDeSelfControlHost(deps = {}) {
  const vscode = deps.vscode;
  const pendingPrompts = new Map();
  const historyLog = [];
  let customApprover = null; // 测试或自动化可注入受控审批钩子（生产环境始终走 UI 弹窗）

  function getActiveControlPrompts() {
    return [...pendingPrompts.values()].map((entry) => ({ ...entry.publicView }));
  }

  function resolveControlPrompt({ promptId, approved, reason = "", source = "modal" } = {}) {
    const id = String(promptId || "").trim();
    const entry = pendingPrompts.get(id);
    if (!entry || entry.settled) return { ok: false, alreadySettled: true };
    entry.settled = true;
    pendingPrompts.delete(id);
    clearTimeout(entry.timer);
    try { entry.cancelSub?.dispose?.(); } catch {}
    try {
      void Promise.resolve(vscode?.commands?.executeCommand?.("allde.control.dismissModal", { id })).catch(() => {});
    } catch {}
    const decision = {
      approved: approved === true,
      reason: String(reason || (approved ? "用户已批准" : "用户已拒绝")),
      source: String(source || "modal"),
      decidedAt: new Date().toISOString()
    };
    entry.resolve(decision);
    return { ok: true, ...decision };
  }

  async function requestControlApproval(spec, signal) {
    if (typeof customApprover === "function") {
      return await customApprover(spec);
    }
    const id = `ctrl_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
    const requester = spec.requester || { surface: "chat", surfaceLabel: "AI 对话", name: "AllDe AI", sessionId: "" };
    const domainLabel = DOMAIN_LABELS[spec.domain] || spec.domain || "AllDe 配置";
    const changes = Array.isArray(spec.changes) ? spec.changes.map((c) => ({
      label: String(c?.label || "变更项"),
      before: c?.before !== undefined ? clip(c.before, 900) : undefined,
      after: c?.after !== undefined ? clip(c.after, 1400) : undefined
    })) : [];
    const publicView = {
      id,
      kind: "allde_control",
      domain: spec.domain,
      domainLabel,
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

    return await new Promise((resolve) => {
      const entry = {
        id,
        publicView,
        settled: false,
        resolve,
        timer: null,
        cancelSub: null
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

      // 1. 优先调起工作台原生 AllDe 风格模态审批弹窗（allde.control.confirmModal）
      // 2. 同时如果悬浮球已打开，悬浮球也会通过 getActiveControlPrompts() 同步渲染审批卡片，任一端点击立即联动结算！
      // 3. 若工作台命令不可用（如纯扩展测试宿主），回退到 vscode.window.showWarningMessage({ modal: true })
      (async () => {
        let handledByWorkbenchModal = false;
        try {
          const modalRes = await vscode.commands.executeCommand("allde.control.confirmModal", publicView);
          if (modalRes && typeof modalRes === "object" && typeof modalRes.approved === "boolean") {
            handledByWorkbenchModal = true;
            resolveControlPrompt({
              promptId: id,
              approved: modalRes.approved === true,
              reason: modalRes.reason || (modalRes.approved ? "用户在弹窗中批准" : "用户在弹窗中拒绝"),
              source: "workbench_modal"
            });
            return;
          }
        } catch {
          // fallback below
        }
        if (!handledByWorkbenchModal && !entry.settled && vscode?.window?.showWarningMessage) {
          const detailLines = [
            `发起 AI：${publicView.requester.surfaceLabel} · ${publicView.requester.name}${publicView.requester.model ? ` (${publicView.requester.model})` : ""}`,
            `修改模块：${domainLabel}`,
            ...(publicView.reason ? [`修改原因：${publicView.reason}`] : []),
            "",
            ...changes.map((c) => {
              const parts = [`【${c.label}】`];
              if (c.before !== undefined) parts.push(`修改前：${c.before}`);
              if (c.after !== undefined) parts.push(`修改后：${c.after}`);
              return parts.join("\n");
            })
          ];
          const pick = await vscode.window.showWarningMessage(
            `AI 请求修改 AllDe 配置：${publicView.title}`,
            { modal: true, detail: detailLines.join("\n") },
            "批准并应用"
          );
          resolveControlPrompt({
            promptId: id,
            approved: pick === "批准并应用",
            reason: pick === "批准并应用" ? "用户已批准" : "用户取消或拒绝",
            source: "vscode_modal"
          });
        }
      })().catch((err) => {
        resolveControlPrompt({
          promptId: id,
          approved: false,
          reason: `弹窗异常：${err?.message || err}`,
          source: "error"
        });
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
    const verdict = await requestControlApproval({
      domain,
      title,
      reason,
      changes,
      requester
    }, signal);
    recordAudit({
      domain,
      title,
      requester,
      approved: verdict.approved,
      reason: verdict.reason
    });
    if (!verdict.approved) {
      const err = new Error(`USER_REJECTED: 用户在审批弹窗中拒绝了「${title}」（${verdict.reason || "未批准"}）。请尊重用户决定，不要强行重试同一修改。`);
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
      // ==================== 0. OVERVIEW ====================
      if (domain === "overview") {
        const st = service?.read?.() || {};
        const chatCfg = vscode?.workspace?.getConfiguration?.("allde.chat");
        const fbCfg = vscode?.workspace?.getConfiguration?.("allde.floatBall");
        const wbCfg = vscode?.workspace?.getConfiguration?.("workbench");
        return okResult({
          domains: CONTROL_DOMAINS.map((d) => ({ domain: d, label: DOMAIN_LABELS[d] })),
          summary: {
            rulePresetsCount: (st.presets || []).length,
            activeGlobalPresetId: st.globalPresetId || "",
            activeChatPresetId: st.chatPresetId || "",
            personasCount: (st.personaLibrary || []).length,
            personaSelection: st.personaSelection || {},
            rolesCount: (st.roles || []).length,
            theme: wbCfg?.get?.("colorTheme") || "",
            chatPermissionMode: chatCfg?.get?.("permissionMode", "ask") || "ask",
            floatBallEnabled: fbCfg?.get?.("enabled", true) !== false,
            floatBallHotkey: fbCfg?.get?.("hotkey", "Ctrl+Alt+Space") || "",
            workspaceRoot: wsRoot || null,
            recentAuditCount: historyLog.length
          }
        }, "AllDe 全域配置总览（修改任意模块时调用对应 domain 的写操作，系统会自动弹窗向用户确认）：");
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

          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改规则" : "新增规则"}：「${finalName}」（所属规则组：${group.name}）`,
            reason,
            changes: [{
              label: `${group.name} › ${finalName}`,
              before: existing ? `[${existing.enabled ? "启用" : "停用"}] ${existing.text}` : "（不存在，将新建）",
              after: `[${finalEnabled ? "启用" : "停用"}] ${finalText}`
            }],
            signal
          });

          const fresh = service.read();
          const targetGroup = resolvePresetGroup(fresh, group.id);
          if (!targetGroup) throw new Error("规则组在确认期间已被移除。");
          const nextRules = targetGroup.rules.map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled }));
          const idx2 = nextRules.findIndex((r) => (existing && r.id === existing.id) || r.name === finalName);
          if (idx2 >= 0) {
            nextRules[idx2] = { ...nextRules[idx2], name: finalName, text: finalText, enabled: finalEnabled };
          } else {
            nextRules.push({ name: finalName, text: finalText, enabled: finalEnabled });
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
            enabled: r.id === targetRule.id ? nextEnabled : r.enabled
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
              label: `${group.name} › ${targetRule.name}`,
              before: `[${targetRule.enabled ? "启用" : "停用"}] ${targetRule.text}`,
              after: "（已删除）"
            }],
            signal
          });

          const fresh = service.read();
          const g2 = resolvePresetGroup(fresh, group.id);
          const nextRules = g2.rules.filter((r) => r.id !== targetRule.id).map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled }));
          const saved = await service.savePreset({ id: g2.id, name: g2.name, expected_version: g2.version, rules: nextRules });
          return okResult({ preset: saved, deletedRuleId: targetRule.id }, `用户已批准，已从「${saved.name}」删除规则「${targetRule.name}」。`);
        }

        if (action === "save_preset") {
          const existing = args.id ? state.presets.find((p) => p.id === args.id) : state.presets.find((p) => p.name === args.name);
          const presetName = String(args.name || existing?.name || "").trim();
          if (!presetName) throw new Error("缺少规则组名称 name。");
          const rulesInput = Array.isArray(args.rules)
            ? args.rules.map((r) => ({ ...(r.id ? { id: r.id } : {}), name: String(r.name || "").trim(), text: String(r.text || ""), enabled: r.enabled !== false }))
            : (existing?.rules || []).map((r) => ({ id: r.id, name: r.name, text: r.text, enabled: r.enabled }));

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

        if (action === "save_library_rule") {
          const rName = String(args.name || "").trim();
          const rText = String(args.text || "");
          if (!rName || !rText) throw new Error("库规则需要 name 和 text。");
          const existing = args.id ? state.ruleLibrary.find((r) => r.id === args.id) : state.ruleLibrary.find((r) => r.name === rName);
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}共享库规则：「${rName}」`,
            reason,
            changes: [{ label: `库规则：${rName}`, before: existing ? existing.text : "（新建）", after: rText }],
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
              changes: [{ label: file, before: prev, after: "（删除文件）" }],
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
            changes: [{ label: file, before: prev ?? "（新文件）", after: fullContent }],
            signal
          });
          writeAtomicUtf8(file, fullContent);
          return okResult({ file, scope }, `用户已批准，规则文件已写入 ${file}。`);
        }

        throw new Error(`rules 不支持的 action：${action}`);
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
            library: lib.map((p) => ({ id: p.id, name: p.name, text: p.text, version: p.version, updatedAt: p.updatedAt })),
            selection: state.personaSelection || {},
            currentSessionPersona: sessionPersona
          });
        }

        if (action === "save" || action === "create" || action === "update" || action === "upsert") {
          const pName = String(args.name || "").trim();
          const existing = args.id ? lib.find((p) => p.id === args.id) : lib.find((p) => p.name === pName);
          const finalName = pName || existing?.name || "";
          const finalText = args.text !== undefined ? String(args.text).trim() : (existing?.text || "");
          if (!finalName || !finalText) throw new Error("保存人设需要提供 name 和 text（人设系统提示词）。");

          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改人设" : "新建人设"}：「${finalName}」${args.activate_for ? `（并设为 ${args.activate_for} 生效人设）` : ""}`,
            reason,
            changes: [{
              label: `人设：${finalName}`,
              before: existing ? existing.text : "（新建人设）",
              after: finalText
            }],
            signal
          });

          const fresh = service.read();
          const ex2 = existing ? (fresh.personaLibrary || []).find((p) => p.id === existing.id) : null;
          const saved = await service.savePersonaPreset({
            ...(ex2 ? { id: ex2.id, expected_version: ex2.version } : {}),
            name: finalName,
            text: finalText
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
            changes: [{ label: `人设：${target.name}`, before: target.text, after: "（从人设库删除）" }],
            signal
          });
          const fresh = service.read();
          const t2 = (fresh.personaLibrary || []).find((p) => p.id === target.id);
          if (t2) await service.deletePersonaPreset(t2.id, t2.version);
          return okResult({ deletedPersonaId: target.id }, `用户已批准，人设「${target.name}」已删除。`);
        }

        throw new Error(`personas 不支持的 action：${action}`);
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
          model: profileInput.model !== undefined ? profileInput.model : (prev?.model || null)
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

      // ==================== 8. TEAM (团队协作、成员、岗位、画布) ====================
      if (domain === "team") {
        const collabApi = globalThis.__ocCollabBusApi;
        if (!service) throw new Error("协作服务尚未就绪。");
        const state = service.read();
        if (isAllDeControlReadAction(action)) {
          const teams = collabApi?.listTeams?.() || [];
          const activeTeamId = args.team_id || collabApi?.selectedTeamId?.() || teams[0]?.id || "";
          const teamDetail = activeTeamId && collabApi?.inspectTeam ? collabApi.inspectTeam(activeTeamId) : null;
          return okResult({
            teams,
            activeTeamId,
            roles: state.roles || [],
            employees: service.staff?.snapshot?.(activeTeamId)?.employees || [],
            teamDetail
          });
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
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}协作岗位：「${rName}」`,
            reason,
            changes: [{ label: `岗位：${rName}`, before: existing ? JSON.stringify(existing, null, 2) : "（新建岗位）", after: JSON.stringify(roleInput, null, 2) }],
            signal
          });
          const saved = await service.saveRole(roleInput);
          return okResult({ role: saved }, `用户已批准，协作岗位「${saved.name}」已保存。`);
        }

        if (action === "save_member" || action === "upsert_member") {
          const staff = service.staff;
          if (!staff) throw new Error("员工存储未就绪。");
          const teamId = args.team_id || collabApi?.selectedTeamId?.() || service.currentWorkspaceId();
          const snap = staff.snapshot(teamId);
          const existing = args.id ? (snap.employees || []).find((e) => e.id === args.id) : (snap.employees || []).find((e) => e.name === args.name);
          const empInput = {
            ...(existing || {}),
            ...(args.patch && typeof args.patch === "object" ? args.patch : {}),
            ...(args.id ? { id: args.id } : (existing?.id ? { id: existing.id } : {})),
            ...(existing?.version ? { expected_version: existing.version } : {}),
            workspace_id: teamId,
            name: String(args.name || args.patch?.name || existing?.name || "").trim(),
            roleId: String(args.roleId || args.role_id || args.patch?.roleId || args.patch?.role_id || existing?.roleId || "developer"),
            kind: String(args.kind || args.patch?.kind || existing?.kind || "api"),
            enabled: typeof args.enabled === "boolean" ? args.enabled : (existing?.enabled ?? true),
            canManage: typeof args.canManage === "boolean" ? args.canManage : (existing?.canManage ?? false),
            allowShell: typeof args.allowShell === "boolean" ? args.allowShell : (existing?.allowShell ?? true),
            allowedPaths: args.allowedPaths ?? args.patch?.allowedPaths ?? existing?.allowedPaths ?? ["."],
            ...(args.model || args.patch?.model || existing?.model ? { model: args.model || args.patch?.model || existing?.model } : {})
          };
          if (!empInput.name) throw new Error("成员名称 name 不能为空。");
          await requireApproval(callCtx, {
            domain,
            title: `${existing ? "修改" : "新建"}团队成员：「${empInput.name}」`,
            reason,
            changes: [{ label: `成员：${empInput.name}`, before: existing ? JSON.stringify(existing, null, 2) : "（新建成员）", after: JSON.stringify(empInput, null, 2) }],
            signal
          });
          const saved = await staff.saveEmployee(empInput);
          if (args.place_on_canvas !== false && collabApi?.placeMemberOnCanvas && saved?.id) {
            await collabApi.placeMemberOnCanvas(teamId, saved.id, args.x, args.y);
          }
          return okResult({ member: saved, teamId }, `用户已批准，团队成员「${empInput.name}」已保存。`);
        }

        if ((action === "set_team_rules" || action === "set_team_mode") && collabApi?.mutateTeam) {
          const teamId = args.team_id || collabApi.selectedTeamId();
          const before = collabApi.inspectTeam(teamId);
          await requireApproval(callCtx, {
            domain,
            title: action === "set_team_mode" ? `修改团队讨论模式为 ${args.mode || args.value}` : `修改团队协作规范`,
            reason,
            changes: [{
              label: action === "set_team_mode" ? "讨论模式" : "团队补充规则",
              before: action === "set_team_mode" ? before?.mode : before?.rules,
              after: args.mode ?? args.rules ?? args.text ?? args.value
            }],
            signal
          });
          const res = await collabApi.mutateTeam(teamId, action, args);
          return okResult(res, "用户已批准，团队协作设置已更新。");
        }

        throw new Error(`team 不支持的 action：${action}`);
      }

      // ==================== 9. BLUEPRINT / AUTOMATIONS / WORKFLOWS / WORK ====================
      if (domain === "blueprint") {
        const bpApi = globalThis.__ocBlueprintBusApi;
        if (!bpApi) throw new Error("蓝图模块尚未初始化。");
        if (isAllDeControlReadAction(action)) {
          return okResult(bpApi.inspect());
        }
        await requireApproval(callCtx, {
          domain,
          title: `操作蓝图：${action}${args.name ? `（${args.name}）` : ""}`,
          reason,
          changes: [{ label: `蓝图 ${action}`, before: "当前蓝图画布", after: JSON.stringify(args.patch || args, null, 2) }],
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
        await requireApproval(callCtx, {
          domain,
          title: `修改${DOMAIN_LABELS[domain]}：${action}${args.name || args.title ? `「${args.name || args.title}」` : ""}`,
          reason,
          changes: [{ label: `${DOMAIN_LABELS[domain]} (${action})`, before: waApi.describeBefore?.(domain, args) ?? "当前记录", after: JSON.stringify(args.patch || args, null, 2) }],
          signal
        });
        const out = await waApi.mutate(domain, action, args);
        return okResult(out, `用户已批准，${DOMAIN_LABELS[domain]}已更新。`);
      }

      // ==================== 10. PROVIDERS & MODEL_GROUPS ====================
      if (domain === "providers" || domain === "model_groups") {
        if (!context?.globalState) throw new Error("扩展存储不可用。");
        const key = domain === "providers" ? "allde.providers.v1" : "allde.modelGroups.v1";
        const list = Array.isArray(context.globalState.get(key)) ? context.globalState.get(key) : [];

        if (isAllDeControlReadAction(action)) {
          let runtimeModels = [];
          try { runtimeModels = await vscode.commands.executeCommand("allde.chat.listModels") || []; } catch {}
          return okResult({ [domain]: redactSecrets(list), availableModelsCount: runtimeModels.length });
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
          return okResult({ manager: snap.manager, installedSystem: snap.installedSystem, upgrades: snap.upgrades });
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
        const storeScope = args.scope === "workspace" ? "workspace" : "global";
        const memento = storeScope === "workspace" ? context.workspaceState : context.globalState;
        const sKey = String(args.key || "").trim();
        if (!sKey) throw new Error("请提供存储键 key（如 allde.xxx）。");
        if (SECRET_KEY_RE.test(sKey)) throw new Error("安全限制：禁止通过通用存储接口直接读写密钥项。");

        if (isAllDeControlReadAction(action)) {
          return okResult({ scope: storeScope, key: sKey, value: redactSecrets(memento.get(sKey)) });
        }

        const prevVal = memento.get(sKey);
        const nextVal = action === "delete" ? undefined : args.value;
        await requireApproval(callCtx, {
          domain,
          title: `${action === "delete" ? "清除" : "修改"} AllDe 内部状态键：${sKey}（${storeScope}）`,
          reason,
          changes: [{ label: `${storeScope}State[${sKey}]`, before: redactSecrets(prevVal), after: redactSecrets(nextVal) }],
          signal
        });
        await memento.update(sKey, nextVal);
        return okResult({ scope: storeScope, key: sKey, value: redactSecrets(memento.get(sKey)) }, `用户已批准，状态存储 ${sKey} 已更新。`);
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

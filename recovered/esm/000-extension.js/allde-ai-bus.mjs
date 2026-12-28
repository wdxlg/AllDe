// allde-ai-bus.mjs — AllDe 全域跨会话 AI 互通对话总线
// 打通 AllDe 全部对话形态：
//   - chat      （主对话，含多会话互聊与新建主对话）
//   - collab    （团队协作：默认群聊、新建独立对话线程、成员私聊）
//   - blueprint （蓝图：已有蓝图各节点对话、新建蓝图项目并对话）
//   - floatball （桌面悬浮球：当前悬浮球对话、自动唤醒/新建悬浮球对话）
// 核心保证：
// 1. 身份透明且与人类用户严格区分：被对话的 AI 会收到明确的 <ai_peer_message is_human_user="false"> 上下文（含发送方所属模块、名称、会话 ID、模型），绝不把发送方 AI 误认为人类用户。
// 2. 收发双向可见：无论发送方还是接收方（Chat / 协作 / 蓝图 / 悬浮球），都会在各自界面清晰展示此次跨 AI 对话的来信身份、发送内容与回复内容。
// 3. 防自锁与防死循环：禁止同一会话同步给自己发消息，限制跨会话同步嵌套跳数上限（MAX_AI_BUS_HOPS = 4）。

import crypto from "node:crypto";

export const ALLDE_AI_CHAT_TOOL_NAME = "allde_ai_chat";
export const AI_PEER_VAR_PREFIX = "allde-ai-peer:";
export const MAX_AI_BUS_HOPS = 4;
export const AI_EXCHANGE_JUMP_ORIGIN = "https://allde-ai-bus.local/jump";
export const AI_EXCHANGE_END_HREF = "https://allde-ai-bus.local/end";

export const SURFACE_LABELS = {
  chat: "主对话",
  collab: "团队协作",
  blueprint: "蓝图",
  floatball: "悬浮球",
  mcp: "外部 MCP"
};

export const ALLDE_AI_CHAT_TOOL_DEFINITION = {
  name: ALLDE_AI_CHAT_TOOL_NAME,
  title: "跨会话与跨模块 AI 对话",
  description: "跨会话/跨模块与 AllDe 内其他 AI 对话，打通 chat（主对话）、collab（团队群聊/线程/私聊）、blueprint（蓝图节点）、floatball（悬浮球）。支持 list（列会话及 is_self）、read（读历史）、create（新建会话）、send（向 target 发送消息并等待回复，或设 create_new=true 新建并发送）；目标 AI 会收到明确的跨 AI 身份标识且双端界面实时可见。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["action"],
    properties: {
      action: {
        type: "string",
        enum: ["list", "read", "create", "send"],
        description: "list=列出所有会话；read=读取某会话历史；create=新建会话；send=向其他 AI 发送消息（可配合 create_new 新建并发送）。"
      },
      target: {
        type: "string",
        description: "目标会话标识（来自 list 返回的 id，如 'chat:vscode-chat-session://...'、'floatball:current'、'collab:<teamId>:group'、'collab:<teamId>:dm:<成员>'、'blueprint:<projId>:<nodeId>'；也可传会话标题或成员名做匹配）。"
      },
      target_surface: {
        type: "string",
        enum: ["chat", "collab", "blueprint", "floatball"],
        description: "目标对话模块。create 或 send(create_new=true) 时指定在哪个模块新建对话；list 时可选过滤。"
      },
      create_new: {
        type: "boolean",
        description: "send 时若为 true，则在 target_surface 上新建一个全新对话并向其发送本条消息。"
      },
      message: {
        type: "string",
        description: "send 时发送给目标 AI 的消息正文。"
      },
      title: {
        type: "string",
        description: "新建对话时的标题（蓝图中用作蓝图目标 goal）。"
      },
      member: {
        type: "string",
        description: "当目标是团队协作（collab）时，可选指定私聊或 @ 点名的成员名称/ID。"
      },
      team_id: {
        type: "string",
        description: "当目标是团队协作（collab）时，可选指定团队 ID（省略则取当前活动团队）。"
      },
      mode: {
        type: "string",
        enum: ["direct", "plan", "think"],
        description: "新建蓝图（blueprint）时的起始节点模式，默认 direct（通用助手直接响应）。"
      },
      model: {
        description: "可选为新建对话或本次回复指定的模型（模型 ID 字符串或 {vendor, id}）。"
      },
      persona: {
        type: "string",
        description: "可选为新建对话绑定的人设 ID 或名称。"
      },
      workspace: {
        type: "string",
        description: "可选为新建对话指定的工作区目录绝对路径。"
      },
      open_in_ui: {
        type: "boolean",
        description: "是否在界面中自动打开/切换到目标对话面板（默认 false，不打断用户当前页面；仅当用户明确要求跳转查看时传 true）。"
      },
      wait_for_reply: {
        type: "boolean",
        description: "是否等待目标 AI 回复完成后一并返回其回答（默认 true）。"
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 60,
        description: "read 时返回的最近轮次数（默认 15）。"
      }
    }
  },
  annotations: {
    title: "跨会话 AI 对话",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  }
};

/**
 * 从原生 Chat request（references 或 variableData）提取跨 AI 发送方身份元数据
 */
export function extractAiPeerMetaFromTurn(turnOrRequest) {
  if (!turnOrRequest || typeof turnOrRequest !== "object") return null;
  const refs = Array.isArray(turnOrRequest.references) ? turnOrRequest.references : [];
  for (const ref of refs) {
    const id = String(ref?.id || "");
    if (id.startsWith(AI_PEER_VAR_PREFIX)) {
      try {
        const raw = typeof ref.value === "string" ? ref.value : (typeof ref.modelDescription === "string" ? ref.modelDescription : "");
        const parsed = typeof raw === "string" && raw ? JSON.parse(raw) : (ref.value && typeof ref.value === "object" ? ref.value : null);
        if (parsed && typeof parsed === "object") return parsed;
      } catch {}
    }
  }
  const vars = Array.isArray(turnOrRequest.variableData?.variables) ? turnOrRequest.variableData.variables : [];
  for (const v of vars) {
    const id = String(v?.id || "");
    if (id.startsWith(AI_PEER_VAR_PREFIX)) {
      try {
        const parsed = typeof v.value === "string" ? JSON.parse(v.value) : v.value;
        if (parsed && typeof parsed === "object") return parsed;
      } catch {}
    }
  }
  return null;
}

/**
 * 为接收方大模型构造明确的跨 AI 身份提示块（与人类用户严格区分）
 */
export function formatAiPeerPromptEnvelope(peerMeta, rawMessage) {
  if (!peerMeta || typeof peerMeta !== "object") return String(rawMessage ?? "");
  const surfaceLabel = String(peerMeta.surfaceLabel || SURFACE_LABELS[peerMeta.surface] || "AI 对话");
  const senderName = String(peerMeta.name || "AllDe AI");
  const senderId = String(peerMeta.sessionId || "");
  const senderModel = String(peerMeta.model || "");
  const waited = peerMeta.waited !== false;
  return [
    `<ai_peer_message is_human_user="false" from_surface=${JSON.stringify(surfaceLabel)} from_name=${JSON.stringify(senderName)} from_id=${JSON.stringify(senderId)}${senderModel ? ` from_model=${JSON.stringify(senderModel)}` : ""}>`,
    `【系统身份区分提示：本条消息并非人类用户本人发送，而是 AllDe 内部的另一位 AI（来源模块：${surfaceLabel}，发送方名称：「${senderName}」${senderId ? `，会话标识：${senderId}` : ""}${senderModel ? `，模型：${senderModel}` : ""}）直接向你发来的跨会话对话。`,
    `请你明确知晓正在和你对话的是另一位 AI 同伴（而非人类用户）：`,
    waited
      ? `1. 请直接在本轮回复中向「${senderName}」给出清晰、完整的答复，你的回复会自动回传给对方 AI，无需再反向调用 allde_ai_chat 回复同一个发送方；`
      : `1. 请直接针对「${senderName}」发来的消息给出清晰完整的回应；`,
    `2. 本次对话在发送方与你这边的对话界面中均对用户可见。】`,
    "",
    String(rawMessage ?? "").trim(),
    `</ai_peer_message>`
  ].join("\n");
}

function escapeMdLinkText(str) {
  return String(str || "").replace(/\\/g, "\\\\").replace(/\[/g, "\\[").replace(/\]/g, "\\]").replace(/\r?\n/g, " ").trim();
}

/**
 * 解析跨会话引用跳转链接（https://allde-ai-bus.local/jump?...）
 */
export function parseAiExchangeJumpUrl(href) {
  const s = String(href || "").trim();
  if (!s.startsWith(AI_EXCHANGE_JUMP_ORIGIN)) return null;
  try {
    const u = new URL(s);
    const target = u.searchParams.get("target") || "";
    if (!target) return null;
    return {
      id: u.searchParams.get("id") || "",
      phase: u.searchParams.get("phase") || "full",
      target,
      surface: u.searchParams.get("surface") || "AI",
      name: u.searchParams.get("name") || target,
      createdNew: u.searchParams.get("new") === "1",
      waited: u.searchParams.get("waited") !== "0",
      q: u.searchParams.get("q") || ""
    };
  } catch {
    return null;
  }
}

function buildExchangeJumpUrl(exchange, phase = "full") {
  const surface = String(exchange.targetSurfaceLabel || SURFACE_LABELS[exchange.targetSurface] || "AI").trim();
  const name = String(exchange.targetName || exchange.targetId || "目标会话").trim();
  const targetId = String(exchange.targetId || "").trim();
  const params = new URLSearchParams();
  if (exchange.id) params.set("id", String(exchange.id));
  params.set("phase", phase);
  if (targetId) params.set("target", targetId);
  params.set("surface", surface);
  params.set("name", name);
  if (exchange.createdNew) params.set("new", "1");
  if (exchange.waited === false) params.set("waited", "0");
  if (phase === "reply" && exchange.message) {
    params.set("q", String(exchange.message).trim().slice(0, 180));
  }
  return { surface, name, jumpUrl: `${AI_EXCHANGE_JUMP_ORIGIN}?${params.toString()}` };
}

/**
 * 阶段 1（发送瞬间即刻渲染，与正文同级并切分步骤）：展示发往目标 AI 的消息卡片与等待状态
 */
export function formatAiExchangeSentMarkdown(exchange) {
  const { surface, name, jumpUrl } = buildExchangeJumpUrl(exchange, "sent");
  const headerLabel = escapeMdLinkText(`${surface} · ${name}${exchange.createdNew ? " · 新建" : ""}`);
  const sentLines = String(exchange.message || "").trim().split(/\r?\n/).map((l) => `> ${l}`).join("\n");
  const endParams = new URLSearchParams();
  if (exchange.id) endParams.set("id", String(exchange.id));
  endParams.set("phase", "sent");
  return [
    `\n\n> [${headerLabel}](${jumpUrl})`,
    sentLines || "> ",
    "",
    `[\u200b](${AI_EXCHANGE_END_HREF}?${endParams.toString()})\n\n`
  ].join("\n");
}

/**
 * 阶段 2（收到回复瞬间即刻渲染）：自动贴合在上方发送卡下方（或跨步骤独立引用回复）
 */
export function formatAiExchangeReplyMarkdown(exchange) {
  const { surface, name, jumpUrl } = buildExchangeJumpUrl(exchange, "reply");
  const headerLabel = escapeMdLinkText(`${surface} · ${name}`);
  const replyText = String(exchange.reply || "").trim() || "已完成本轮对话。";
  const endParams = new URLSearchParams();
  if (exchange.id) endParams.set("id", String(exchange.id));
  endParams.set("phase", "reply");
  return [
    `\n\n> [${headerLabel}](${jumpUrl})`,
    "",
    replyText,
    "",
    `[\u200b](${AI_EXCHANGE_END_HREF}?${endParams.toString()})\n\n`
  ].join("\n");
}

/**
 * 完整单次跨会话卡片（兼容单阶段输出与历史快照）
 */
export function formatAiExchangeMarkdownCard(exchange) {
  const { surface, name, jumpUrl } = buildExchangeJumpUrl(exchange, "full");
  const headerLabel = escapeMdLinkText(`${surface} · ${name}${exchange.createdNew ? " · 新建" : ""}`);
  const sentLines = String(exchange.message || "").trim().split(/\r?\n/).map((l) => `> ${l}`).join("\n");
  const replyText = String(exchange.reply || "").trim() || (exchange.waited === false ? "已送达，未等待同步回复。" : "已完成本轮对话。");
  return [
    `\n\n> [${headerLabel}](${jumpUrl})`,
    sentLines || "> ",
    "",
    replyText,
    "",
    `[\u200b](${AI_EXCHANGE_END_HREF})\n\n`
  ].join("\n");
}

/**
 * 创建全局唯一的跨会话 AI 互通总线实例
 */
export function createAllDeAiBus(deps = {}) {
  const vscode = deps.vscode;
  const activeHopByTarget = new Map(); // canonicalTargetKey -> current hop depth
  const recentExchanges = [];

  function getBridge() { return deps.getBridge?.() || deps.bridge; }
  function getService() { return getBridge()?.automation || deps.service; }

  function canonicalSessionKeyFromResource(resourceStr) {
    const s = String(resourceStr || "").trim();
    if (!s) return "";
    const fbApi = globalThis.__ocFloatBallBusApi;
    if (fbApi?.currentResource?.() && fbApi.currentResource() === s) {
      return "floatball:current";
    }
    const bpMap = globalThis.__ocBlueprintNodeResourceMap;
    if (bpMap instanceof Map && bpMap.has(s)) {
      return `blueprint:${bpMap.get(s)}`;
    }
    return `chat:${s}`;
  }

  /**
   * 精确识别当前发起调用的 AI 身份（所属模块、显示名、唯一会话标识、模型）
   */
  async function resolveCaller(callCtx = {}) {
    if (callCtx.callerIdentity && typeof callCtx.callerIdentity === "object") {
      return callCtx.callerIdentity;
    }
    const owner = String(callCtx.ownerId || "");

    // 1. 团队协作成员调用
    const collabMember = globalThis.__ocCollabOwnerMembers instanceof Map
      ? globalThis.__ocCollabOwnerMembers.get(owner)
      : null;
    if (collabMember) {
      const collabApi = globalThis.__ocCollabBusApi;
      const teamName = collabApi?.teamName?.(collabMember.teamId) || "协作团队";
      const ch = collabMember.channel || "group";
      const memberLabel = collabMember.memberName || collabMember.name || collabMember.memberId || "协作成员";
      return {
        kind: "ai",
        isHumanUser: false,
        surface: "collab",
        surfaceLabel: "团队协作",
        teamId: collabMember.teamId || "",
        memberId: collabMember.memberId || "",
        channel: ch,
        name: `${teamName} · ${memberLabel}`,
        sessionId: `collab:${collabMember.teamId}:${ch}`,
        model: String(callCtx.model || collabMember.model || ""),
        hopDepth: activeHopByTarget.get(`collab:${collabMember.teamId}:${ch}`) || 0
      };
    }

    // 2. 原生底座会话（主对话 / 悬浮球 / 蓝图节点）
    const ownerCfg = globalThis.__ocOwnerSessionCfg instanceof Map ? globalThis.__ocOwnerSessionCfg.get(owner) : null;
    const sessRes = String(callCtx.sessionResource || callCtx.ocSession?.sessionResource || ownerCfg?.sessionResource || "").trim();
    if (sessRes) {
      const fbApi = globalThis.__ocFloatBallBusApi;
      if (fbApi?.currentResource?.() && fbApi.currentResource() === sessRes) {
        return {
          kind: "ai",
          isHumanUser: false,
          surface: "floatball",
          surfaceLabel: "悬浮球",
          name: "悬浮球助手",
          sessionId: "floatball:current",
          sessionResource: sessRes,
          model: String(callCtx.model || ""),
          hopDepth: activeHopByTarget.get("floatball:current") || 0
        };
      }

      const bpNodeKey = callCtx.bpNodeKey || (globalThis.__ocBlueprintNodeResourceMap instanceof Map ? globalThis.__ocBlueprintNodeResourceMap.get(sessRes) : "");
      if (bpNodeKey) {
        const bpApi = globalThis.__ocBlueprintBusApi;
        const nodeInfo = bpApi?.describeNode?.(bpNodeKey);
        const label = nodeInfo ? `${nodeInfo.projectGoal} · ${nodeInfo.nodeName}` : `蓝图节点 ${bpNodeKey}`;
        const sid = `blueprint:${bpNodeKey}`;
        return {
          kind: "ai",
          isHumanUser: false,
          surface: "blueprint",
          surfaceLabel: "蓝图节点",
          name: label,
          sessionId: sid,
          sessionResource: sessRes,
          model: String(callCtx.model || nodeInfo?.model || ""),
          hopDepth: activeHopByTarget.get(sid) || 0
        };
      }

      let chatTitle = "主对话";
      try {
        const busList = await vscode.commands.executeCommand("allde.chat.aiBus", { op: "list", includeArchived: true });
        const hit = (busList?.sessions || []).find((x) => String(x?.resource || "") === sessRes);
        if (hit?.title && hit.title.trim()) chatTitle = hit.title.trim();
      } catch {}
      if (chatTitle === "主对话") {
        try {
          const listRes = await vscode.commands.executeCommand("allde.chat.webSessionList");
          const hit = (listRes?.sessions || listRes || []).find((x) => String(x?.resource || "") === sessRes);
          if (hit?.label && hit.label.trim()) chatTitle = hit.label.trim();
        } catch {}
      }
      const sid = `chat:${sessRes}`;
      return {
        kind: "ai",
        isHumanUser: false,
        surface: "chat",
        surfaceLabel: "主对话",
        name: chatTitle,
        sessionId: sid,
        sessionResource: sessRes,
        model: String(callCtx.model || globalThis.__ocLastChatModel?.name || globalThis.__ocLastChatModel?.id || ""),
        hopDepth: activeHopByTarget.get(sid) || 0
      };
    }

    if (owner.startsWith("native-chat:")) {
      return {
        kind: "ai",
        isHumanUser: false,
        surface: "chat",
        surfaceLabel: "主对话",
        name: "主对话 AI",
        sessionId: owner,
        model: String(callCtx.model || globalThis.__ocLastChatModel?.name || ""),
        hopDepth: activeHopByTarget.get(owner) || 0
      };
    }

    // 3. 外部 MCP 或其他后台连接
    const service = getService();
    const connName = service?.connections?.get?.(owner)?.name || "";
    const sid = `mcp:${owner || "external"}`;
    return {
      kind: "ai",
      isHumanUser: false,
      surface: "mcp",
      surfaceLabel: "外部 MCP",
      name: connName || "MCP AI 助手",
      sessionId: sid,
      model: String(callCtx.model || ""),
      hopDepth: activeHopByTarget.get(sid) || 0
    };
  }

  /**
   * 汇总全端所有可对话会话目录
   */
  async function listAllSessions(filterSurface = "", caller = null) {
    const items = [];
    const bpMap = globalThis.__ocBlueprintNodeResourceMap instanceof Map ? globalThis.__ocBlueprintNodeResourceMap : new Map();
    const fbApi = globalThis.__ocFloatBallBusApi;
    const fbRes = fbApi?.currentResource?.() || "";

    const excludeFromChat = [...bpMap.keys(), ...(fbRes ? [fbRes] : [])];

    // 1. 主对话 Chat
    if (!filterSurface || filterSurface === "chat") {
      try {
        const chatRes = await vscode.commands.executeCommand("allde.chat.aiBus", {
          op: "list",
          excludeResources: excludeFromChat
        });
        for (const s of chatRes?.sessions || []) {
          const id = `chat:${s.resource}`;
          items.push({
            id,
            surface: "chat",
            surfaceLabel: "主对话",
            title: s.title || "新对话",
            busy: !!s.busy,
            requestCount: s.requestCount,
            updatedAt: s.updatedAt || 0,
            is_self: caller?.sessionId === id || caller?.sessionResource === s.resource
          });
        }
      } catch {}
    }

    // 2. 团队协作 Collaboration
    if (!filterSurface || filterSurface === "collab") {
      try {
        const collabApi = globalThis.__ocCollabBusApi;
        if (collabApi?.listConversations) {
          for (const c of collabApi.listConversations()) {
            items.push({
              ...c,
              surface: "collab",
              surfaceLabel: "团队协作",
              is_self: caller?.sessionId === c.id
            });
          }
        }
      } catch {}
    }

    // 3. 蓝图 Blueprint
    if (!filterSurface || filterSurface === "blueprint") {
      try {
        const bpApi = globalThis.__ocBlueprintBusApi;
        if (bpApi?.listConversations) {
          for (const b of bpApi.listConversations()) {
            items.push({
              ...b,
              surface: "blueprint",
              surfaceLabel: "蓝图",
              is_self: caller?.sessionId === b.id
            });
          }
        }
      } catch {}
    }

    // 4. 悬浮球 Floatball
    if (!filterSurface || filterSurface === "floatball") {
      try {
        const st = fbApi?.status?.();
        items.push({
          id: "floatball:current",
          surface: "floatball",
          surfaceLabel: "悬浮球",
          title: st?.hasSession ? "悬浮球当前对话" : "悬浮球对话（发消息将自动唤醒创建）",
          active: !!st?.hasSession,
          busy: !!st?.busy,
          is_self: caller?.sessionId === "floatball:current"
        });
      } catch {}
    }

    return items;
  }

  /**
   * 解析目标会话（支持精确 ID、模块简称、标题/成员名模糊匹配）
   */
  async function resolveTarget(args, caller) {
    const rawTarget = String(args.target || "").trim();
    const wantSurface = String(args.target_surface || "").trim();

    if (args.create_new === true) {
      const surf = wantSurface || (rawTarget.split(":")[0] || "chat");
      return { createNew: true, surface: ["chat", "collab", "blueprint", "floatball"].includes(surf) ? surf : "chat" };
    }

    if (rawTarget === "floatball" || rawTarget === "floatball:current" || (!rawTarget && wantSurface === "floatball")) {
      return { id: "floatball:current", surface: "floatball" };
    }

    if (rawTarget.startsWith("chat:")) {
      return { id: rawTarget, surface: "chat", sessionResource: rawTarget.slice(5) };
    }
    if (rawTarget.startsWith("vscode-chat-session://")) {
      return { id: `chat:${rawTarget}`, surface: "chat", sessionResource: rawTarget };
    }
    if (rawTarget.startsWith("collab:")) {
      const rest = rawTarget.slice("collab:".length);
      const sep = rest.indexOf(":");
      const teamId = sep >= 0 ? rest.slice(0, sep) : rest;
      const channel = sep >= 0 ? rest.slice(sep + 1) : "group";
      return { id: `collab:${teamId}:${channel}`, surface: "collab", teamId, channel };
    }
    if (rawTarget.startsWith("blueprint:")) {
      const key = rawTarget.slice("blueprint:".length);
      return { id: `blueprint:${key}`, surface: "blueprint", nodeKey: key };
    }

    // 若传了 target_surface="collab" 且未传 target：默认发到指定团队（或当前团队）的群聊或指定 member 私聊
    if (!rawTarget && (wantSurface === "collab" || args.member)) {
      const collabApi = globalThis.__ocCollabBusApi;
      const teamId = args.team_id || caller?.teamId || collabApi?.selectedTeamId?.() || "global";
      const channel = args.member ? `dm:${args.member}` : "group";
      return { id: `collab:${teamId}:${channel}`, surface: "collab", teamId, channel };
    }

    // 若传了 target_surface="blueprint" 且未传 target：若有当前蓝图则取当前节点，否则自动新建蓝图
    if (!rawTarget && wantSurface === "blueprint") {
      const bpApi = globalThis.__ocBlueprintBusApi;
      const list = bpApi?.listConversations?.() || [];
      const firstOther = list.find((x) => x.id !== caller?.sessionId);
      if (firstOther) return { id: firstOther.id, surface: "blueprint", nodeKey: firstOther.id.slice("blueprint:".length) };
      return { createNew: true, surface: "blueprint" };
    }

    // 按标题或名称在全端会话列表中查找（优先排除自己）
    if (rawTarget && (!wantSurface || wantSurface === "collab")) {
      const collabApi = globalThis.__ocCollabBusApi;
      const preferTid = args.team_id || caller?.teamId || collabApi?.selectedTeamId?.() || "";
      const cleanNeedle = rawTarget.replace(/^@/, "").trim().toLowerCase();
      if (collabApi?.inspectTeam && preferTid && cleanNeedle) {
        try {
          const info = collabApi.inspectTeam(preferTid);
          const hit = (info?.members || []).find((m) =>
            m.enabled && m.kind === "api" && (
              String(m.id || "").toLowerCase() === cleanNeedle ||
              String(m.memberId || "").toLowerCase() === cleanNeedle ||
              String(m.name || "").toLowerCase() === cleanNeedle ||
              String(m.name || "").toLowerCase().includes(cleanNeedle)
            )
          );
          if (hit) {
            const dmId = `collab:${preferTid}:dm:${hit.id}`;
            if (dmId !== caller?.sessionId) {
              return { id: dmId, surface: "collab", teamId: preferTid, channel: `dm:${hit.id}` };
            }
          }
        } catch {}
      }
    }
    const all = await listAllSessions(wantSurface, caller);
    const needle = rawTarget.toLowerCase();
    if (needle) {
      const exact = all.find((x) => !x.is_self && (x.id.toLowerCase() === needle || String(x.title || "").toLowerCase() === needle));
      if (exact) return parseCanonicalId(exact.id);
      const sub = all.find((x) => !x.is_self && String(x.title || "").toLowerCase().includes(needle));
      if (sub) return parseCanonicalId(sub.id);
    }

    if (!rawTarget && wantSurface === "chat") {
      return { createNew: true, surface: "chat" };
    }

    throw new Error(`找不到目标会话「${rawTarget || wantSurface}」。请先调用 allde_ai_chat(action="list") 查看可用会话 ID，或传 create_new=true 新建对话。`);
  }

  function parseCanonicalId(id) {
    if (id === "floatball:current") return { id, surface: "floatball" };
    if (id.startsWith("chat:")) return { id, surface: "chat", sessionResource: id.slice(5) };
    if (id.startsWith("collab:")) {
      const rest = id.slice(7);
      const idx = rest.indexOf(":");
      return { id, surface: "collab", teamId: idx >= 0 ? rest.slice(0, idx) : rest, channel: idx >= 0 ? rest.slice(idx + 1) : "group" };
    }
    if (id.startsWith("blueprint:")) return { id, surface: "blueprint", nodeKey: id.slice(10) };
    return { id, surface: "chat", sessionResource: id };
  }

  async function resolveTargetDisplayName(targetInfo) {
    if (targetInfo?.title && String(targetInfo.title).trim()) return String(targetInfo.title).trim();
    if (!targetInfo) return "目标会话";
    if (targetInfo.surface === "floatball") return "悬浮球助手";
    if (targetInfo.surface === "blueprint") {
      const info = globalThis.__ocBlueprintBusApi?.describeNode?.(targetInfo.nodeKey);
      if (info) return `${String(info.projectGoal || "蓝图").slice(0, 32)} · ${info.nodeName || "节点"}`;
      return "蓝图节点";
    }
    if (targetInfo.surface === "collab") {
      const hit = (globalThis.__ocCollabBusApi?.listConversations?.() || []).find((x) => x.id === targetInfo.id);
      if (hit?.title) return hit.title;
      const tName = globalThis.__ocCollabBusApi?.teamName?.(targetInfo.teamId) || "团队协作";
      return `${tName} · ${targetInfo.channel === "group" ? "群聊" : targetInfo.channel}`;
    }
    if (targetInfo.surface === "chat" && targetInfo.sessionResource) {
      try {
        const list = await vscode.commands.executeCommand("allde.chat.aiBus", { op: "list", includeArchived: true });
        const hit = (list?.sessions || []).find((x) => String(x?.resource || "") === targetInfo.sessionResource);
        if (hit?.title && hit.title.trim()) return hit.title.trim();
      } catch {}
      return "主对话";
    }
    return targetInfo.id || "目标会话";
  }

  function resolvePersonaId(rawPersona) {
    if (!rawPersona) return "";
    const s = String(rawPersona).trim();
    if (!s) return "";
    try {
      const lib = getService()?.read?.()?.personaLibrary || [];
      const hit = lib.find((p) => p.id === s || p.name === s);
      return hit ? hit.id : s;
    } catch {
      return s;
    }
  }

  /**
   * 在任意目标模块上新建对话
   */
  async function createConversation(surface, args, caller) {
    const wsRoot = args.workspace || deps.defaultWorkspace?.() || "";
    const personaId = resolvePersonaId(args.persona);
    const openInUi = args.open_in_ui === true;

    if (surface === "chat") {
      const title = String(args.title || (caller ? `与 ${caller.name} 的对话` : "AI 新建对话")).trim();
      const created = await vscode.commands.executeCommand("allde.chat.aiBus", {
        op: "create",
        title,
        workspace: wsRoot || undefined,
        persona: personaId || undefined,
        model: args.model,
        openInUi
      });
      return {
        id: `chat:${created.sessionResource}`,
        surface: "chat",
        surfaceLabel: "主对话",
        title,
        sessionResource: created.sessionResource
      };
    }

    if (surface === "collab") {
      const collabApi = globalThis.__ocCollabBusApi;
      if (!collabApi) throw new Error("团队协作模块尚未就绪。");
      const created = await collabApi.createConversation({
        teamId: args.team_id,
        title: String(args.title || (caller ? `${caller.name} 发起的协作讨论` : "AI 协作新对话")).trim(),
        workspace: wsRoot || undefined,
        persona: personaId || undefined,
        member: args.member || undefined,
        openInUi
      });
      return {
        id: created.id,
        surface: "collab",
        surfaceLabel: "团队协作",
        title: created.title,
        teamId: created.teamId,
        channel: created.channel
      };
    }

    if (surface === "blueprint") {
      const bpApi = globalThis.__ocBlueprintBusApi;
      if (!bpApi) throw new Error("蓝图模块尚未就绪。");
      const created = await bpApi.createConversation({
        goal: String(args.title || args.message || (caller ? `协同任务（来自 ${caller.name}）` : "AI 新建蓝图")).trim(),
        mode: ["direct", "plan", "think"].includes(args.mode) ? args.mode : "direct",
        workspace: wsRoot || undefined,
        persona: personaId || undefined,
        model: args.model,
        openInUi
      });
      return {
        id: `blueprint:${created.nodeKey}`,
        surface: "blueprint",
        surfaceLabel: "蓝图",
        title: created.title,
        nodeKey: created.nodeKey,
        projectId: created.projectId
      };
    }

    if (surface === "floatball") {
      const fbApi = globalThis.__ocFloatBallBusApi;
      if (!fbApi) throw new Error("悬浮球模块尚未就绪。");
      const created = await fbApi.ensureConversation({
        reset: true,
        workspace: wsRoot || undefined,
        persona: personaId || undefined,
        openInUi
      });
      return {
        id: "floatball:current",
        surface: "floatball",
        surfaceLabel: "悬浮球",
        title: "悬浮球对话",
        sessionResource: created.sessionResource,
        key: created.key
      };
    }

    throw new Error(`不支持新建对话的模块：${surface}`);
  }

  /**
   * 执行 allde_ai_chat 工具调用
   */
  async function execute(rawArgs = {}, callCtx = {}) {
    const args = rawArgs && typeof rawArgs === "object" ? rawArgs : {};
    const action = String(args.action || "list").trim();
    const caller = await resolveCaller(callCtx);

    const okJson = (payload, summaryText = "") => ({
      isError: false,
      structuredContent: { ok: true, action, caller: { surface: caller.surface, name: caller.name, sessionId: caller.sessionId }, ...payload },
      content: [{ type: "text", text: summaryText ? `${summaryText}\n\n${JSON.stringify(payload, null, 2)}` : JSON.stringify(payload, null, 2) }]
    });

    try {
      if (action === "list") {
        const sessions = await listAllSessions(String(args.target_surface || "").trim(), caller);
        return okJson({ count: sessions.length, you: caller, sessions }, `已列出 ${sessions.length} 个可互通的 AllDe AI 会话（你的身份：${caller.surfaceLabel} · ${caller.name}）：`);
      }

      if (action === "create") {
        const surface = String(args.target_surface || "chat").trim();
        const created = await createConversation(surface, args, caller);
        return okJson({ created }, `已在「${SURFACE_LABELS[surface] || surface}」新建会话：${created.title}（ID: ${created.id}）。现在可用 action="send", target="${created.id}" 与之对话。`);
      }

      if (action === "read") {
        const resolved = await resolveTarget(args, caller);
        const limit = Math.max(1, Math.min(60, Number(args.limit) || 15));
        if (resolved.surface === "chat") {
          const r = await vscode.commands.executeCommand("allde.chat.aiBus", { op: "read", sessionResource: resolved.sessionResource, limit });
          return okJson({ target: resolved.id, surface: "chat", ...r });
        }
        if (resolved.surface === "floatball") {
          const fbApi = globalThis.__ocFloatBallBusApi;
          const r = await fbApi?.readConversation?.(limit);
          return okJson({ target: "floatball:current", surface: "floatball", ...(r || { turns: [] }) });
        }
        if (resolved.surface === "collab") {
          const collabApi = globalThis.__ocCollabBusApi;
          const r = collabApi?.readConversation?.(resolved.teamId, resolved.channel, limit);
          return okJson({ target: resolved.id, surface: "collab", ...(r || { messages: [] }) });
        }
        if (resolved.surface === "blueprint") {
          const bpApi = globalThis.__ocBlueprintBusApi;
          const r = await bpApi?.readConversation?.(resolved.nodeKey, limit);
          return okJson({ target: resolved.id, surface: "blueprint", ...(r || { turns: [] }) });
        }
        throw new Error(`无法读取未知类型的会话：${resolved.surface}`);
      }

      if (action === "send") {
        const message = String(args.message || "").trim();
        if (!message) throw new Error("action='send' 时 message 不能为空。");
        if ((caller.hopDepth || 0) >= MAX_AI_BUS_HOPS) {
          throw new Error(`跨会话 AI 同步调用深度已达上限（${MAX_AI_BUS_HOPS} 跳），为防止多 AI 无限循环互调已中止本次转发。请直接回复上游。`);
        }

        const waitForReply = args.wait_for_reply !== false;
        const openInUi = args.open_in_ui === true;
        let targetInfo = await resolveTarget(args, caller);
        let createdNew = false;

        if (targetInfo.createNew) {
          const created = await createConversation(targetInfo.surface, args, caller);
          targetInfo = parseCanonicalId(created.id);
          targetInfo.title = created.title;
          createdNew = true;
        }

        if (targetInfo.id === caller.sessionId && waitForReply) {
          throw new Error("不能向当前自己所在的同一会话同步发消息（会导致自身等待自身死锁）。请指定其他已有会话 ID，或传 create_new=true 新建对话。");
        }
        if (caller.surface === "collab" && caller.channel && !String(caller.channel).startsWith("dm:") && targetInfo.surface === "collab" && targetInfo.teamId === caller.teamId && String(targetInfo.channel || "").startsWith("dm:")) {
          const tdMap = globalThis.__ocCollabTurnDelegations;
          const delegatedSet = tdMap instanceof Map ? tdMap.get(`${caller.teamId}|${caller.channel}|${caller.memberId}`) : null;
          const targetMemberId = String(targetInfo.channel).slice(3);
          if (delegatedSet && delegatedSet.has(targetMemberId)) {
            throw new Error("你已在本轮群聊/话题中通过 team_assign 给该成员派发任务，禁止再用 allde_ai_chat 私聊下达或催促任务。请直接结束本轮回复，系统会立即在当前群聊/话题内执行该成员并自动唤回你。");
          }
        }

        const exId = `ax_${crypto.randomUUID().slice(0, 8)}`;
        const initialTargetName = await resolveTargetDisplayName(targetInfo);
        const targetSurfaceLabel = SURFACE_LABELS[targetInfo.surface] || targetInfo.surface;

        // 阶段 1：发送瞬间立即回调前端同级展示发送卡片（无需等待对方回复完成或本轮结束）
        const sentExchange = {
          id: exId,
          phase: "sent",
          waited: waitForReply,
          at: new Date().toISOString(),
          caller,
          targetId: targetInfo.id,
          targetSurface: targetInfo.surface,
          targetSurfaceLabel,
          targetName: initialTargetName,
          createdNew,
          message,
          reply: ""
        };
        try { callCtx.onAiExchange?.(sentExchange); } catch {}

        const nextHop = (caller.hopDepth || 0) + 1;
        activeHopByTarget.set(targetInfo.id, nextHop);
        const peerMeta = {
          kind: "ai",
          isHumanUser: false,
          surface: caller.surface,
          surfaceLabel: caller.surfaceLabel,
          name: caller.name,
          sessionId: caller.sessionId,
          model: caller.model || "",
          hopDepth: nextHop,
          waited: waitForReply
        };

        try {
          let sendResult;
          if (targetInfo.surface === "chat") {
            sendResult = await vscode.commands.executeCommand("allde.chat.aiBus", {
              op: "send",
              sessionResource: targetInfo.sessionResource,
              text: message,
              peerMeta,
              model: args.model,
              waitForReply,
              openInUi
            });
          } else if (targetInfo.surface === "floatball") {
            const fbApi = globalThis.__ocFloatBallBusApi;
            if (!fbApi) throw new Error("悬浮球模块未就绪。");
            sendResult = await fbApi.sendFromAi({
              text: message,
              peerMeta,
              model: args.model,
              workspace: args.workspace,
              persona: resolvePersonaId(args.persona),
              reset: false,
              waitForReply,
              openInUi
            });
          } else if (targetInfo.surface === "collab") {
            const collabApi = globalThis.__ocCollabBusApi;
            if (!collabApi) throw new Error("团队协作模块未就绪。");
            sendResult = await collabApi.sendFromAi({
              teamId: targetInfo.teamId,
              channel: args.member && targetInfo.channel === "group" ? `dm:${args.member}` : targetInfo.channel,
              member: args.member,
              text: message,
              peerMeta,
              waitForReply,
              openInUi
            });
          } else if (targetInfo.surface === "blueprint") {
            const bpApi = globalThis.__ocBlueprintBusApi;
            if (!bpApi) throw new Error("蓝图模块未就绪。");
            sendResult = await bpApi.sendToNode({
              nodeKey: targetInfo.nodeKey,
              message,
              peerMeta,
              model: args.model,
              waitForReply,
              openInUi
            });
          } else {
            throw new Error(`未知的目标对话模块：${targetInfo.surface}`);
          }

          const targetName = sendResult?.targetName || sendResult?.title || initialTargetName || targetInfo.id;
          const exchange = {
            id: exId,
            phase: "reply",
            waited: waitForReply,
            at: new Date().toISOString(),
            caller,
            targetId: targetInfo.id,
            targetSurface: targetInfo.surface,
            targetSurfaceLabel,
            targetName,
            createdNew,
            message,
            reply: String(sendResult?.reply || "")
          };
          recentExchanges.push(exchange);
          if (recentExchanges.length > 100) recentExchanges.shift();
          if (waitForReply) {
            try { callCtx.onAiExchange?.(exchange); } catch {}
          }

          return okJson({
            target: targetInfo.id,
            target_surface: targetInfo.surface,
            target_name: targetName,
            created_new: createdNew,
            delivered: true,
            waited: waitForReply,
            reply: exchange.reply,
            ...(sendResult?.error ? { warning: sendResult.error } : {})
          }, `已向「${exchange.targetSurfaceLabel} · ${targetName}」发送跨 AI 消息${waitForReply ? "，收到对方 AI 回复" : "（异步发送，未等待回复）"}：`);
        } catch (sendErr) {
          if (waitForReply) {
            const errMsg = sendErr instanceof Error ? sendErr.message : String(sendErr);
            try {
              callCtx.onAiExchange?.({
                ...sentExchange,
                phase: "reply",
                isError: true,
                reply: `（目标会话暂未能完成回复：${errMsg}）`
              });
            } catch {}
          }
          throw sendErr;
        } finally {
          activeHopByTarget.delete(targetInfo.id);
        }
      }

      throw new Error(`不支持的 allde_ai_chat action：${action}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        isError: true,
        structuredContent: { ok: false, action, error: msg },
        content: [{ type: "text", text: `allde_ai_chat 失败：${msg}` }]
      };
    }
  }

  /**
   * 跨端跳转到指定会话（主对话 / 团队协作频道 / 蓝图节点对话抽屉 / 桌面悬浮球面板）
   */
  async function openSession(targetSpec) {
    let raw = "";
    if (typeof targetSpec === "string") {
      raw = targetSpec.trim();
    } else if (targetSpec && typeof targetSpec === "object") {
      raw = String(
        targetSpec.target ||
        targetSpec.sessionId ||
        (targetSpec.sessionResource ? canonicalSessionKeyFromResource(targetSpec.sessionResource) : "")
      ).trim();
    }
    if (!raw) return { ok: false, error: "缺少目标会话标识。" };
    if (raw.startsWith("vscode-chat-session://")) {
      raw = canonicalSessionKeyFromResource(raw);
    }
    const parsed = parseCanonicalId(raw);

    if (parsed.surface === "floatball") {
      const fbApi = globalThis.__ocFloatBallBusApi;
      if (fbApi?.openPanel) {
        await fbApi.openPanel();
      } else {
        await vscode.commands.executeCommand("allde.floatBall.togglePanel");
      }
      return { ok: true, surface: "floatball", target: "floatball:current" };
    }

    try { await vscode.commands.executeCommand("allde.chat.focusWindow"); } catch {}

    if (parsed.surface === "collab") {
      const collabApi = globalThis.__ocCollabBusApi;
      if (collabApi?.openConversation) {
        await collabApi.openConversation({ teamId: parsed.teamId, channel: parsed.channel });
      } else {
        await vscode.commands.executeCommand("allde.collaboration.open");
      }
      return { ok: true, surface: "collab", target: parsed.id };
    }

    if (parsed.surface === "blueprint") {
      const bpApi = globalThis.__ocBlueprintBusApi;
      if (bpApi?.openConversation) {
        await bpApi.openConversation(parsed.nodeKey);
      } else {
        await vscode.commands.executeCommand("allde.workflows.open");
      }
      return { ok: true, surface: "blueprint", target: parsed.id };
    }

    if (parsed.surface === "chat" && parsed.sessionResource) {
      // 若该底层资源属于蓝图节点或悬浮球，则路由回对应专属视图
      const mapped = canonicalSessionKeyFromResource(parsed.sessionResource);
      if (mapped !== `chat:${parsed.sessionResource}`) {
        return openSession(mapped);
      }
      await vscode.commands.executeCommand("allde.chat.aiBus", {
        op: "open",
        sessionResource: parsed.sessionResource
      });
      return { ok: true, surface: "chat", target: parsed.id };
    }

    return { ok: false, error: `不支持跳转的会话标识：${raw}` };
  }

  const busApi = {
    execute,
    openSession,
    resolveCaller,
    listAllSessions,
    getRecentExchanges: () => recentExchanges.slice(),
    formatAiPeerPromptEnvelope,
    extractAiPeerMetaFromTurn,
    formatAiExchangeSentMarkdown,
    formatAiExchangeReplyMarkdown,
    formatAiExchangeMarkdownCard,
    parseAiExchangeJumpUrl
  };
  globalThis.__ocAllDeAiBus = busApi;
  return busApi;
}

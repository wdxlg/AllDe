// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/runtime/agent-host.js
// Original module marker: src/agent-host.ts
import { openResidentGate } from './resident-gate.mjs';
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { FILE_TOOL_NAMES } from "./module-0015.mjs";
import { IDE_TOOL_DEFINITIONS, IDE_TOOL_NAMES } from "./module-0027.mjs";
import { runOpenAICompatibleAgent } from "./module-0029.mjs";
import { startAcpServer } from "./acp-server.mjs";


// src/agent-host.ts
init_define_ALLDE_BUILD_INFO();

var import_node_readline = __toESM(require("node:readline"), 1);

var import_node_path = __toESM(require("node:path"), 1);


// src/agent-host.ts
var PROTOCOL_VERSION = 8;

var TOOL_NAMES = [...FILE_TOOL_NAMES, ...IDE_TOOL_NAMES];

var peerPending = /* @__PURE__ */ new Map();

var peerFetchStreams = /* @__PURE__ */ new Map();

var activeRuns = /* @__PURE__ */ new Map();
var yieldRuns = /* @__PURE__ */ new Set(); // steer-step01
var suspendControllers = /* @__PURE__ */ new Map();

var nextPeerRequestId = 1;

function writeMessage(message) {
  process.stdout.write(`${JSON.stringify(message)}
`);
}

function asRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("params must be an object");
  }
  return value;
}

function parseImages(value, label) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value)) throw new Error(`${label} must be an array when provided`);
  if (value.length > 8) throw new Error(`${label} may contain at most 8 images`);
  return value.map((item, index) => {
    const row = asRecord(item);
    if (typeof row.mimeType !== "string" || !row.mimeType.startsWith("image/")) throw new Error(`${label}[${index}].mimeType must be an image MIME type`);
    if (typeof row.data !== "string" || !row.data) throw new Error(`${label}[${index}].data must be base64 text`);
    return {
      mimeType: row.mimeType,
      data: row.data,
      name: typeof row.name === "string" ? row.name : void 0
    };
  });
}

function parseHistory(value) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value)) throw new Error("history must be an array when provided");
  return value.map((item, index) => {
    const row = asRecord(item);
    if (row.role !== "user" && row.role !== "assistant") {
      throw new Error(`history[${index}].role must be user or assistant`);
    }
    if (typeof row.content !== "string") {
      throw new Error(`history[${index}].content must be a string`);
    }
    // dsh-context-align item1: 以往轮次实际发出的消息（扩展从会话存储取回），用于原样重放
    const replay = row.role === "assistant" && Array.isArray(row.replay) ? row.replay.filter((message) => message && typeof message === "object" && !Array.isArray(message) && (message.role === "assistant" || message.role === "tool" || message.role === "user")) : void 0;
    return {
      role: row.role,
      content: row.content,
      images: parseImages(row.images, `history[${index}].images`),
      ...replay?.length ? { replay, replayModel: typeof row.replayModel === "string" ? row.replayModel : void 0 } : {},
      ...row.role === "user" && typeof row.replayUser === "string" && row.replayUser ? { replayUser: row.replayUser } : {},
      // ctxedit-20261210:hist 重放记录的 key 与以后轮次要重新应用的上下文改动
      ...row.role === "assistant" && typeof row.turnKey === "string" && row.turnKey ? { turnKey: row.turnKey.slice(0, 80) } : {},
      ...row.role === "assistant" && Array.isArray(row.contextEdits) && row.contextEdits.length ? { contextEdits: row.contextEdits.filter((edit) => edit && typeof edit === "object" && !Array.isArray(edit)).slice(0, 5e3) } : {}
    };
  });
}

function parseExternalTools(value) {
  if (value === void 0) return void 0;
  if (!Array.isArray(value)) throw new Error("externalTools must be an array when provided");
  if (value.length > 512) throw new Error("externalTools may contain at most 512 tools");
  const seen = /* @__PURE__ */ new Set();
  return value.map((item, index) => {
    const row = asRecord(item);
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!name) throw new Error(`externalTools[${index}].name must be a non-empty string`);
    if (seen.has(name)) throw new Error(`externalTools contains duplicate tool name: ${name}`);
    seen.add(name);
    if (row.description !== void 0 && typeof row.description !== "string") {
      throw new Error(`externalTools[${index}].description must be a string when provided`);
    }
    const inputSchema = row.inputSchema === void 0 ? { type: "object", properties: {} } : asRecord(row.inputSchema);
    return {
      name,
      description: typeof row.description === "string" ? row.description : "",
      inputSchema
    };
  });
}

function sameWorkspaceRootPath(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !a || !b) return false;
  if (a === b) return true;
  const ra = import_node_path.default.resolve(a);
  const rb = import_node_path.default.resolve(b);
  return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
}

function parseAgentCheckpoint(value) {
  if (value === void 0) return void 0;
  const row = asRecord(value);
  if (row.version !== 1) throw new Error("checkpoint.version must be 1");
  if (typeof row.model !== "string" || !row.model) throw new Error("checkpoint.model must be a non-empty string");
  if (typeof row.workspaceRoot !== "string" || !row.workspaceRoot) throw new Error("checkpoint.workspaceRoot must be a non-empty string");
  // chat-file-scope: 「文件访问范围」= 整机时允许根包含本机所有盘符，上限从 8 放宽到 40。
  if (row.workspaceRoots !== void 0 && (!Array.isArray(row.workspaceRoots) || row.workspaceRoots.length < 1 || row.workspaceRoots.length > 40 || !sameWorkspaceRootPath(row.workspaceRoots[0], row.workspaceRoot) || row.workspaceRoots.some((root) => typeof root !== "string" || !import_node_path.default.isAbsolute(root)))) {
    throw new Error("checkpoint.workspaceRoots must match its workspaceRoot");
  }
  const normalizedCheckpointRoots = Array.isArray(row.workspaceRoots)
    ? [row.workspaceRoot, ...row.workspaceRoots.slice(1)]
    : void 0;
  if (!Number.isInteger(row.nextStep) || Number(row.nextStep) < 1) throw new Error("checkpoint.nextStep must be a positive integer");
  if (!Array.isArray(row.toolNames) || row.toolNames.some((name) => typeof name !== "string")) {
    throw new Error("checkpoint.toolNames must be an array of strings");
  }
  if (!Array.isArray(row.messages) || row.messages.length > 1e4) {
    throw new Error("checkpoint.messages must be an array with at most 10000 entries");
  }
  if (row.pendingQuestions !== undefined && (!Array.isArray(row.pendingQuestions) || row.pendingQuestions.some(q =>
    !q || typeof q.callId !== 'string' || !q.callId || !q.args || typeof q.args !== 'object' || Array.isArray(q.args)))) {
    throw new Error('Invalid pending question checkpoint');
  }
  const messages = row.messages.map((message, index) => {
    if (!message || typeof message !== "object" || Array.isArray(message)) {
      throw new Error(`checkpoint.messages[${index}] must be an object`);
    }
    return message;
  });
  return {
    version: 1,
    model: row.model,
    workspaceRoot: row.workspaceRoot,
    workspaceRoots: normalizedCheckpointRoots,
    nextStep: Number(row.nextStep),
    ...Number.isSafeInteger(row.retryTotal) && row.retryTotal >= 0 ? { retryTotal: row.retryTotal } : {},
    ...Number.isSafeInteger(row.cardNudges) && row.cardNudges >= 0 ? { cardNudges: row.cardNudges } : {},
    ...Number.isSafeInteger(row.lastPromptCompleted) && row.lastPromptCompleted >= 0 ? { lastPromptCompleted: row.lastPromptCompleted } : {},
    ...["blocked", "cancelled", "interrupted", "cleared"].includes(row.cardStop) ? { cardStop: row.cardStop } : {},
    toolNames: row.toolNames,
    ...row.pendingQuestions?.length ? { pendingQuestions: row.pendingQuestions } : {},
    messages,
    createdAt: typeof row.createdAt === "string" ? row.createdAt : (/* @__PURE__ */ new Date()).toISOString()
  };
}

// chat-subagent-opts: 对话「子代理模型」选了具体模型时，扩展传来该模型的连接参数（与本轮主模型同样的字段和校验）；
// 不传 = 子代理沿用本轮对话模型（跟随对话中途换模型）。
var OC_EFFORT_VALUE_RE = /^[A-Za-z0-9._:+-]{1,64}$/;
var OC_SERVICE_TIER_RE = /^[A-Za-z0-9_-]{1,32}$/;
// model-param-config-20261208: 参数配置的请求头 / URL 参数（键名受限，值转成字符串）
function ocStrMap(v, allowArrays) {
  if (!v || typeof v !== "object" || Array.isArray(v)) return void 0;
  const out = {};
  let n = 0;
  for (const [k, x] of Object.entries(v)) {
    if (n >= 64 || !/^[A-Za-z0-9!#$%&'*+.^_|~\-\[\]]{1,80}$/.test(k)) continue;
    if (allowArrays && Array.isArray(x)) out[k] = x.slice(0, 32).map((y) => String(y).slice(0, 8192));
    else if (typeof x === "string" || typeof x === "number" || typeof x === "boolean") out[k] = String(x).slice(0, 8192);
    else continue;
    n++;
  }
  return n ? out : void 0;
}
var SUBAGENT_MODEL_FIELDS = ["providerKey", "dutyModel", "protocol", "baseUrl", "model", "apiKey", "codexAuth", "firstTokenTimeoutMs", "idleTimeoutMs", "totalTimeoutMs", "requestTimeoutMs", "retries", "deepSeek", "imageInput", "thinking", "reasoningEffort", "serviceTier", "extraBody", "extraHeaders", "extraQuery", "contextWindow", "maxOutputTokens"];
function parseSubagentModel(value) {
  if (value === void 0 || value === null) return void 0;
  const row = asRecord(value);
  const probe = {};
  for (const key of SUBAGENT_MODEL_FIELDS) if (row[key] !== void 0) probe[key] = row[key];
  let parsed;
  try {
    parsed = parseAgentRunInput({ ...probe, contextCompaction: row.contextCompaction, prompt: "subagent", workspaceRoot: "subagent" });
  } catch (error2) {
    throw new Error(`subagentModel: ${error2 instanceof Error ? error2.message : String(error2)}`);
  }
  const out = { label: typeof row.label === "string" && row.label.trim() ? row.label.trim().slice(0, 200) : void 0 };
  for (const key of SUBAGENT_MODEL_FIELDS) out[key] = parsed[key];
  const cc = parsed.contextCompaction;
  out.contextCompaction = cc ? { learnedWindow: cc.learnedWindow, tokenRatio: cc.tokenRatio, outputReserve: cc.outputReserve } : void 0;
  return out;
}

// dsh-subagents: dsh assertAllowedModelRoutes——每条授权路线 provider/model 非空且不重复，连接参数与 subagentModel 同样校验
function parseSubagentModelChoices(value) {
  if (value === void 0 || value === null) return void 0;
  if (!Array.isArray(value)) throw new Error("subagentModelChoices must be an array when provided");
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const [index, raw] of value.entries()) {
    const row = asRecord(raw);
    if (typeof row.provider !== "string" || !row.provider || typeof row.model !== "string" || !row.model) throw new Error(`subagentModelChoices[${index}] requires non-empty provider and model ids`);
    const key = `${row.provider}\0${row.model}`;
    if (seen.has(key)) throw new Error(`subagentModelChoices repeats route "${row.provider}/${row.model}"`);
    seen.add(key);
    let runtime;
    try {
      runtime = parseSubagentModel(row.runtime);
    } catch (error2) {
      throw new Error(`subagentModelChoices[${index}]: ${error2 instanceof Error ? error2.message : String(error2)}`);
    }
    if (!runtime) throw new Error(`subagentModelChoices[${index}] requires runtime connection settings`);
    out.push({ provider: row.provider, model: row.model, name: typeof row.name === "string" ? row.name.slice(0, 200) : "", efforts: Array.isArray(row.efforts) ? row.efforts.filter((item) => typeof item === "string") : void 0, runtime });
  }
  return out.length ? out : void 0;
}

// subagent-window-20261218: 子代理窗口里配置的条目。kind=agent：subagent 工具的 agent 参数可选的子代理；kind=tool：主模型可直接调用的模型工具。
// runtime 与 subagentModel 同样校验；名字不合法 / 重复的条目丢掉（不让整轮请求失败）。
var SUBAGENT_PROFILE_EFFORTS = ["low", "medium", "high", "xhigh"];
function parseSubagentProfiles(value) {
  if (!Array.isArray(value)) return void 0;
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const raw of value.slice(0, 64)) {
    const row = asRecord(raw && typeof raw === "object" ? raw : {});
    const kind = row.kind === "tool" ? "tool" : "agent";
    const name = typeof row.name === "string" ? row.name.trim() : "";
    if (!(kind === "agent" ? /^[a-z][a-z0-9-]{0,31}$/ : /^[a-z][a-z0-9_]{0,47}$/).test(name) || name === "lead" || seen.has(name)) continue;
    seen.add(name);
    let runtime;
    try { runtime = parseSubagentModel(row.runtime); } catch { runtime = void 0; }
    const strList = (v) => Array.isArray(v) ? v.filter((x) => typeof x === "string" && x).slice(0, 400) : [];
    out.push({
      name,
      kind,
      // 类型表由扩展维护；旧 general 按名称与描述进行语义匹配。
      toolKind: kind === "tool" && typeof row.toolKind === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(row.toolKind) && row.toolKind !== "general" ? row.toolKind : "custom",
      toolLabel: typeof row.toolLabel === "string" ? row.toolLabel.trim().slice(0, 80) : "",
      displayName: typeof row.displayName === "string" ? row.displayName.trim().slice(0, 80) : "",
      modelUnavailable: !runtime && Boolean(row.modelRef || row.runtime),
      description: typeof row.description === "string" ? row.description.slice(0, 4e3) : "",
      systemPrompt: typeof row.systemPrompt === "string" ? row.systemPrompt.slice(0, 32e3) : "",
      toolsMode: ["inherit", "custom", "none"].includes(row.toolsMode) ? row.toolsMode : kind === "tool" ? "none" : "inherit",
      tools: strList(row.tools),
      canCall: kind === "agent" ? strList(row.canCall) : [],
      maxActive: Number.isSafeInteger(row.maxActive) && row.maxActive > 0 ? Math.min(64, row.maxActive) : 0,
      timeoutSec: Number.isFinite(row.timeoutSec) && row.timeoutSec >= 10 ? Math.min(1800, Math.round(row.timeoutSec)) : 300,
      reasoningEffort: typeof row.reasoningEffort === "string" && OC_EFFORT_VALUE_RE.test(row.reasoningEffort.replace(/^t:/, "")) ? row.reasoningEffort.replace(/^t:/, "") : void 0,
      modelRef: typeof row.modelRef?.vendor === "string" && typeof row.modelRef?.id === "string" ? { provider: row.modelRef.vendor, model: row.modelRef.id, name: typeof row.modelRef.name === "string" ? row.modelRef.name : "" } : void 0,
      runtime
    });
  }
  return out.length ? out : void 0;
}

function parseAgentRunInput(params) {
  const row = asRecord(params);
  for (const key of ["baseUrl", "model", "workspaceRoot"]) {
    if (typeof row[key] !== "string" || !row[key].trim()) {
      throw new Error(`${key} must be a non-empty string`);
    }
  }
  if (typeof row.prompt !== "string") throw new Error("prompt must be a string");
  if (row.workspaceRoots !== void 0 && (!Array.isArray(row.workspaceRoots) || row.workspaceRoots.length < 1 || row.workspaceRoots.length > 40 || !sameWorkspaceRootPath(row.workspaceRoots[0], row.workspaceRoot) || row.workspaceRoots.some((root) => typeof root !== "string" || !import_node_path.default.isAbsolute(root)))) {
    throw new Error("workspaceRoots must start with workspaceRoot and contain 1-40 absolute folders");
  }
  const normalizedRunRoots = Array.isArray(row.workspaceRoots)
    ? [String(row.workspaceRoot), ...row.workspaceRoots.slice(1)]
    : void 0;
  // scope-unify-20261208: 原生 Chat 的写入范围（工作区档 = 对话目录，只读档 = 空）；不传 = 与读取范围相同
  if (row.writeRoots !== void 0 && (!Array.isArray(row.writeRoots) || row.writeRoots.length > 40 || row.writeRoots.some((root) => typeof root !== "string" || !import_node_path.default.isAbsolute(root)))) {
    throw new Error("writeRoots must contain 0-40 absolute folders when provided");
  }
  if (row.protocol !== void 0 && row.protocol !== "chat-completions" && row.protocol !== "codex-responses" && row.protocol !== "openai-responses" && row.protocol !== "auto" && row.protocol !== "anthropic-messages") {
    throw new Error("protocol must be chat-completions, codex-responses, openai-responses, auto, or anthropic-messages when provided");
  }
  if (row.apiKey !== void 0 && typeof row.apiKey !== "string") throw new Error("apiKey must be a string when provided");
  let codexAuth;
  if (row.codexAuth !== void 0) {
    const auth = asRecord(row.codexAuth);
    for (const key of ["accessToken", "accountId", "originator", "userAgent", "betaHeader"]) {
      if (typeof auth[key] !== "string" || !String(auth[key]).trim()) {
        throw new Error(`codexAuth.${key} must be a non-empty string`);
      }
    }
    codexAuth = {
      accessToken: String(auth.accessToken),
      accountId: String(auth.accountId),
      originator: String(auth.originator),
      userAgent: String(auth.userAgent),
      betaHeader: String(auth.betaHeader)
    };
  }
  if (row.runId !== void 0 && typeof row.runId !== "string") throw new Error("runId must be a string when provided");
  if (row.allowedTools !== void 0 && (!Array.isArray(row.allowedTools) || row.allowedTools.some((name) => typeof name !== "string"))) {
    throw new Error("allowedTools must be an array of strings when provided");
  }
  if (row.approveTools !== void 0 && (!Array.isArray(row.approveTools) || row.approveTools.some((name) => typeof name !== "string"))) {
    throw new Error("approveTools must be an array of strings when provided");
  }
  if (row.modeInstructions !== void 0 && typeof row.modeInstructions !== "string") {
    throw new Error("modeInstructions must be a string when provided");
  }
  if (row.requestTimeoutMs !== void 0 && (!Number.isInteger(row.requestTimeoutMs) || Number(row.requestTimeoutMs) < 1e3 || Number(row.requestTimeoutMs) > 3e5)) {
    throw new Error("requestTimeoutMs must be an integer between 1000 and 300000 when provided");
  }
  for (const key of ["firstTokenTimeoutMs", "idleTimeoutMs", "totalTimeoutMs"]) {
    if (row[key] !== void 0 && (!Number.isInteger(row[key]) || Number(row[key]) < 1e3 || Number(row[key]) > 9e7)) { // duty-grace-cap-20261128
      throw new Error(`${key} must be an integer between 1000 and 90000000 when provided`);
    }
  }
  if (row.retries !== void 0 && (!Number.isInteger(row.retries) || Number(row.retries) < 0 || Number(row.retries) > 5)) {
    throw new Error("retries must be an integer between 0 and 5 when provided");
  }
  if (row.deepSeek !== void 0 && typeof row.deepSeek !== "boolean") {
    throw new Error("deepSeek must be a boolean when provided");
  }
  if (row.imageInput !== void 0 && typeof row.imageInput !== "boolean") {
    throw new Error("imageInput must be a boolean when provided");
  }
  if (row.thinking !== void 0 && row.thinking !== "enabled" && row.thinking !== "disabled") {
    throw new Error("thinking must be enabled or disabled when provided");
  }
  // AllDe model-tiers: 推理档位的 API 参数值由用户自定义（不再限定固定枚举）；serviceTier 也可来自「额外配置」
  if (row.reasoningEffort !== void 0 && !OC_EFFORT_VALUE_RE.test(String(row.reasoningEffort))) {
    throw new Error("reasoningEffort must be 1-64 characters of letters, digits, '.', '_', ':', '+' or '-' when provided");
  }
  if (row.serviceTier !== void 0 && !OC_SERVICE_TIER_RE.test(String(row.serviceTier))) {
    throw new Error("serviceTier must be 1-32 characters of letters, digits, '_' or '-' when provided");
  }
  if (row.extraBody !== void 0 && (row.extraBody === null || typeof row.extraBody !== "object" || Array.isArray(row.extraBody) || JSON.stringify(row.extraBody).length > 33554432)) { // model-param-config-20261208: 参数配置里的图片 / 文件会放进请求体
    throw new Error("extraBody must be a JSON object of at most 32MB when provided");
  }
  if (row.contextWindow !== void 0 && (!Number.isInteger(row.contextWindow) || Number(row.contextWindow) < 1024 || Number(row.contextWindow) > 1e7)) {
    throw new Error("contextWindow must be an integer between 1024 and 10000000 when provided");
  }
  if (row.maxOutputTokens !== void 0 && (!Number.isSafeInteger(row.maxOutputTokens) || Number(row.maxOutputTokens) < 1)) {
    throw new Error("maxOutputTokens must be a positive integer when provided");
  }
  const images = parseImages(row.images, "images");
  const checkpoint = parseAgentCheckpoint(row.checkpoint);
  if (!String(row.prompt).trim() && !images?.length && !checkpoint) throw new Error("prompt, at least one image, or a checkpoint is required");
  return {
    protocol: row.protocol === "chat-completions" || row.protocol === "codex-responses" || row.protocol === "openai-responses" || row.protocol === "auto" || row.protocol === "anthropic-messages" ? row.protocol : void 0,
    providerKey: typeof row.providerKey === "string" ? row.providerKey : void 0,
    providerName: typeof row.providerName === 'string' ? row.providerName : void 0,
    dutyModel: row.dutyModel === true,
    baseUrl: String(row.baseUrl),
    model: String(row.model),
    prompt: String(row.prompt),
    images,
    workspaceRoot: String(row.workspaceRoot),
    workspaceRoots: normalizedRunRoots,
    skipProjectHandoff: row.skipProjectHandoff === true || row.floatBallTemp === true || row.lightweightSession === true,
    floatBallTemp: row.floatBallTemp === true ? true : void 0,
    lightweightSession: row.lightweightSession === true ? true : void 0,
    writeRoots: Array.isArray(row.writeRoots) ? row.writeRoots : void 0, // scope-unify-20261208
    apiKey: typeof row.apiKey === "string" ? row.apiKey : void 0,
    codexAuth,
    firstTokenTimeoutMs: Number.isInteger(row.firstTokenTimeoutMs) ? Number(row.firstTokenTimeoutMs) : void 0,
    idleTimeoutMs: Number.isInteger(row.idleTimeoutMs) ? Number(row.idleTimeoutMs) : void 0,
    totalTimeoutMs: Number.isInteger(row.totalTimeoutMs) ? Number(row.totalTimeoutMs) : void 0,
    requestTimeoutMs: Number.isInteger(row.requestTimeoutMs) ? Number(row.requestTimeoutMs) : void 0,
    retries: Number.isInteger(row.retries) ? Number(row.retries) : void 0,
    // hark-auto-retry-20261206: 对话出错时整步自动重试的最多次数（0 关闭）
    autoRetry: Number.isInteger(row.autoRetry) ? Math.max(0, Math.min(10, Number(row.autoRetry))) : void 0,
    ...(row.chatGoal?.enabled === true || row.chatGoal?.available === true) ? { chatGoal: {
      enabled: row.chatGoal.enabled === true,
      available: row.chatGoal.available === true,
      status: typeof row.chatGoal.status === 'string' ? row.chatGoal.status.slice(0, 32) : '',
      origin: typeof row.chatGoal.origin === 'string' ? row.chatGoal.origin.slice(0, 8000) : '',
      objective: typeof row.chatGoal.objective === 'string' ? row.chatGoal.objective.slice(0, 8000) : '',
      taskTitle: typeof row.chatGoal.taskTitle === 'string' ? row.chatGoal.taskTitle.slice(0, 160) : '',
      steps: Array.isArray(row.chatGoal.steps)
        ? row.chatGoal.steps.slice(0, 64).filter(s => s && typeof s.title === 'string' && s.title.trim()).map((s, idx) => ({
            id: typeof s.id === 'string' && s.id.trim() ? s.id.trim().slice(0, 80) : `step-${idx + 1}`,
            title: s.title.trim().slice(0, 400),
            status: s.status === 'completed' || s.status === 'in_progress' ? s.status : 'pending'
          }))
        : [],
      reason: typeof row.chatGoal.reason === 'string' ? row.chatGoal.reason.slice(0, 4000) : '',
      routeSet: row.chatGoal.routeSet === true,
      setupOnly: row.chatGoal.setupOnly === true
    } } : {},
    // aws-allde-retry-fix-20261212: 断开重试时交还的推理上限（字，0 = 不带）
    retryReasoningChars: Number.isInteger(row.retryReasoningChars) ? Math.max(0, Math.min(2e4, Number(row.retryReasoningChars))) : void 0,
    fullAuto: row.fullAuto === true ? true : void 0, // fullauto-nonstop-20261208
    contextEditing: row.contextEditing === true ? true : void 0, // ctxedit-20261210:input
    deepSeek: typeof row.deepSeek === "boolean" ? row.deepSeek : void 0,
    imageInput: typeof row.imageInput === "boolean" ? row.imageInput : void 0,
    thinking: row.thinking === "enabled" || row.thinking === "disabled" ? row.thinking : void 0,
    reasoningEffort: typeof row.reasoningEffort === "string" ? row.reasoningEffort : void 0,
    serviceTier: typeof row.serviceTier === "string" ? row.serviceTier : void 0,
    extraBody: row.extraBody && typeof row.extraBody === "object" && !Array.isArray(row.extraBody) ? JSON.parse(JSON.stringify(row.extraBody)) : void 0,
    extraHeaders: ocStrMap(row.extraHeaders), // model-param-config-20261208
    quotaTurn: typeof row.quotaTurn === "string" && /^[a-f0-9]{32}$/.test(row.quotaTurn) ? row.quotaTurn : void 0,
    quotaRoute: typeof row.quotaRoute === "string" && /^[a-f0-9]{32}:(?:[a-f0-9]{32})?:(?:[a-f0-9]{32})?$/.test(row.quotaRoute) ? row.quotaRoute : void 0,
    promptCacheKey: row.promptCacheKey === false ? false : typeof row.promptCacheKey === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(row.promptCacheKey) ? row.promptCacheKey : void 0,
    extraQuery: ocStrMap(row.extraQuery, true),
    contextWindow: Number.isInteger(row.contextWindow) ? Number(row.contextWindow) : void 0,
    maxOutputTokens: Number.isInteger(row.maxOutputTokens) ? Number(row.maxOutputTokens) : void 0,
    history: parseHistory(row.history),
    allowedTools: Array.isArray(row.allowedTools) ? row.allowedTools : void 0,
    approveTools: Array.isArray(row.approveTools) && row.approveTools.length ? row.approveTools : void 0,
    externalTools: parseExternalTools(row.externalTools),
    modeInstructions: typeof row.modeInstructions === "string" ? row.modeInstructions : void 0,
    // persona-fix-step01: 规则中心的人设（系统提示词）以前在这里被丢掉，agent-host 一直用自带契约
    persona: typeof row.persona === "string" && row.persona.trim() ? row.persona.slice(0, 5e5) : void 0,
    personaUserPrefix: typeof row.personaUserPrefix === "string" && row.personaUserPrefix.trim() ? row.personaUserPrefix.slice(0, 8000) : void 0,
    personaUserSuffix: typeof row.personaUserSuffix === "string" && row.personaUserSuffix.trim() ? row.personaUserSuffix.slice(0, 8000) : void 0,
    personaRawSystem: row.personaRawSystem === true,
    stPreset: row.stPreset && typeof row.stPreset === "object" && row.stPreset.presetData ? row.stPreset : void 0,
    systemRules: typeof row.systemRules === "string" && row.systemRules.trim() ? row.systemRules.slice(0, 2e5) : void 0,
    // collab-on-chat-engine: 协作成员自己的设定（接在行为契约后面，不替换它）；所有工具都交给扩展执行
    memberPersona: typeof row.memberPersona === "string" && row.memberPersona.trim() ? row.memberPersona.slice(0, 2e5) : void 0,
    externalToolsOnly: row.externalToolsOnly === true,
    checkpoint,
    contextCompaction: parseContextCompaction(row.contextCompaction),
    contextCheckpoint: parseContextCheckpoint(row.contextCheckpoint),
    compactOnly: row.compactOnly === true,
    // dsh-context-align item3: 工作区指令（全局 + 项目根到工作区的 AGENTS.md / CLAUDE.md 及 .local）
    agentsInstructions: row.agentsInstructions && typeof row.agentsInstructions === "object" && typeof row.agentsInstructions.text === "string" ? {
      text: row.agentsInstructions.text.slice(0, 3e5),
      files: Array.isArray(row.agentsInstructions.files) ? row.agentsInstructions.files.filter((file) => typeof file === "string").slice(0, 200) : [],
      projectRoot: typeof row.agentsInstructions.projectRoot === "string" ? row.agentsInstructions.projectRoot : void 0
    } : void 0,
    // glob-rules-20261210: 带 globs 的项目规则所在目录（扩展按信任状态算好）
    globRuleDirs: Array.isArray(row.globRuleDirs) ? row.globRuleDirs.filter((dir) => typeof dir === "string" && dir) : void 0,
    // tool-defer-step01
    deferTools: typeof row.deferTools === "boolean" ? row.deferTools : void 0,
    hookEvents: Array.isArray(row.hookEvents) ? row.hookEvents.filter((event) => typeof event === "string") : void 0,
    // dsh-subagents: 对话「子代理」选项——false 时不提供子代理工具；最大递归深度（dsh 默认 1）；并行数量上限（不设 = 不限）；
    // 子代理模型（不传 = 与对话模型相同）；「允许 Agent 为子代理选择模型」的授权路线；父 agent 自己的路线（选择关闭时只允许它）
    subagents: row.subagents === false ? false : void 0,
    subagentMaxDepth: Number.isSafeInteger(row.subagentMaxDepth) && Number(row.subagentMaxDepth) >= 0 ? Number(row.subagentMaxDepth) : void 0,
    subagentMaxActive: Number.isSafeInteger(row.subagentMaxActive) && Number(row.subagentMaxActive) >= 1 ? Number(row.subagentMaxActive) : void 0,
    // 五态模型模式：follow（跟随）/ custom_only（仅自定义）/ custom_and_follow（自定义和跟随）/ auto（自选，含全部可选模型路线）/ fixed（指定模型）
    subagentModelMode: ["follow", "custom_only", "custom_and_follow", "fixed", "auto"].includes(row.subagentModelMode) ? row.subagentModelMode : void 0,
    subagentModel: ["follow", "custom_only", "custom_and_follow", "auto"].includes(row.subagentModelMode) ? void 0 : parseSubagentModel(row.subagentModel),
    subagentModelUnavailable: typeof row.subagentModelUnavailable === "string" && row.subagentModelUnavailable.trim() ? row.subagentModelUnavailable.trim().slice(0, 200) : void 0,
    subagentModelChoices: !row.subagentModelMode || row.subagentModelMode === "auto" ? parseSubagentModelChoices(row.subagentModelChoices) : void 0,
    subagentAllowedTools: Array.isArray(row.subagentAllowedTools) ? row.subagentAllowedTools.filter((name) => typeof name === "string" && name) : void 0,
    subagentParentRoute: row.subagentParentRoute && typeof row.subagentParentRoute === "object" && typeof row.subagentParentRoute.provider === "string" && typeof row.subagentParentRoute.model === "string" ? { provider: row.subagentParentRoute.provider, model: row.subagentParentRoute.model } : void 0,
    // subagent-window-20261218: 子代理窗口里配置的子代理 / 模型工具
    subagentProfiles: parseSubagentProfiles(row.subagentProfiles),
    runId: typeof row.runId === "string" ? row.runId : void 0
  };
}

// AllDe: 上下文压缩设置与上一次保存的压缩检查点
function parseContextCompaction(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
  const row = value;
  const finite = (item) => typeof item === "number" && Number.isFinite(item) ? item : void 0;
  return {
    auto: row.auto !== false,
    threshold: finite(row.threshold),
    clearToolResultsAt: finite(row.clearToolResultsAt),
    keepRecentTokens: finite(row.keepRecentTokens),
    // AllDe context-compaction-dsh PART B: 扩展传来的压缩预留输出 O（此前在这里被丢掉）
    outputReserve: Number.isInteger(row.outputReserve) && row.outputReserve >= 0 && row.outputReserve <= 1e7 ? Number(row.outputReserve) : void 0,
    keepToolResults: finite(row.keepToolResults),
    // AllDe context-fixes: 扩展按 提供商+模型 学到的真实窗口与 token 估算校准系数
    learnedWindow: Number.isInteger(row.learnedWindow) && row.learnedWindow >= 1024 && row.learnedWindow <= 1e7 ? Number(row.learnedWindow) : void 0,
    tokenRatio: finite(row.tokenRatio) !== void 0 && row.tokenRatio >= 0.3 && row.tokenRatio <= 3 ? row.tokenRatio : void 0
  };
}

function parseContextCheckpoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return void 0;
  const row = value;
  if (typeof row.summary !== "string" || !row.summary.trim() || !Number.isInteger(row.covered) || row.covered < 1 || typeof row.hash !== "string") return void 0;
  return { summary: row.summary.slice(0, 2e5), covered: Number(row.covered), hash: row.hash, count: Number.isInteger(row.count) ? Number(row.count) : 1 };
}

// Tools whose host call is meant to stay open until the user acts (host-side guards own their deadlines).
var PEER_UNBOUNDED_WAIT_TOOLS = /* @__PURE__ */ new Set(["bridge_ask_user", "bridge_batch", "bridge_wait_messages", "bridge_wait_team", "wait", "wait_for_event"]);

function clearPeerRequest(id, pending) {
  clearTimeout(pending.timer);
  if (pending.signal && pending.onAbort) pending.signal.removeEventListener("abort", pending.onAbort);
  peerPending.delete(id);
}

function createPeerRequest(method, params, timeoutMs = 18e4, signal) {
  const id = `host-${nextPeerRequestId++}`;
  const promise = new Promise((resolve, reject) => {
    let pending;
    const finish = (error2, value) => {
      clearPeerRequest(id, pending);
      if (error2) reject(error2);
      else resolve(value);
    };
    // timeoutMs <= 0: no broker deadline (tools that wait for the user on purpose); cancellation still applies.
    const timer = timeoutMs > 0 ? setTimeout(() => finish(new Error(`IDE tool broker timed out: ${method}`)), timeoutMs) : void 0;
    const onAbort = signal ? () => finish(signal.reason instanceof Error ? signal.reason : new Error("Agent run canceled.")) : void 0;
    pending = {
      resolve: (value) => finish(void 0, value),
      reject: (error2) => finish(error2),
      timer,
      signal,
      onAbort
    };
    peerPending.set(id, pending);
    if (signal?.aborted) {
      onAbort?.();
      return;
    }
    if (signal && onAbort) signal.addEventListener("abort", onAbort, { once: true });
    writeMessage({ jsonrpc: "2.0", id, method, params });
  });
  return { id, promise };
}

function requestPeer(method, params, timeoutMs = 18e4, signal) {
  return createPeerRequest(method, params, timeoutMs, signal).promise;
}

function cleanupPeerFetchStream(streamId) {
  const stream = peerFetchStreams.get(streamId);
  if (!stream) return void 0;
  peerFetchStreams.delete(streamId);
  if (stream.signal && stream.onAbort) stream.signal.removeEventListener("abort", stream.onAbort);
  return stream;
}

function cancelPeerFetch(streamId, reason) {
  const stream = cleanupPeerFetchStream(streamId);
  if (!stream) return;
  try {
    stream.controller.error(reason instanceof Error ? reason : new Error(String(reason ?? "Network request canceled.")));
  } catch {
  }
  writeMessage({ jsonrpc: "2.0", method: "network/fetch/cancel", params: { streamId } });
}

async function fetchThroughExtensionHost(input2, init) {
  const url2 = typeof input2 === "string" ? input2 : input2 instanceof URL ? input2.toString() : input2.url;
  const requestHeaders = new Headers(input2 instanceof Request ? input2.headers : void 0);
  for (const [key, value] of new Headers(init?.headers).entries()) requestHeaders.set(key, value);
  const body = init?.body;
  if (body !== void 0 && body !== null && typeof body !== "string") {
    throw new Error("The extension-host fetch proxy accepts string request bodies only.");
  }
  let streamId = "";
  let streamController;
  const stream = new ReadableStream({
    start(controller) {
      streamController = controller;
    },
    cancel(reason) {
      if (streamId) cancelPeerFetch(streamId, reason ?? new Error("Response stream canceled."));
    }
  });
  const peer = createPeerRequest("network/fetch", {
    url: url2,
    method: init?.method ?? (input2 instanceof Request ? input2.method : "GET"),
    headers: Object.fromEntries(requestHeaders.entries()),
    body: typeof body === "string" ? body : void 0
  }, 9e7, init?.signal ?? void 0); // duty-grace-cap-20261128
  streamId = peer.id;
  const onAbort = init?.signal ? () => cancelPeerFetch(streamId, init.signal?.reason ?? new Error("Network request canceled.")) : void 0;
  peerFetchStreams.set(streamId, { controller: streamController, signal: init?.signal ?? void 0, onAbort });
  if (init?.signal && onAbort) {
    if (init.signal.aborted) onAbort();
    else init.signal.addEventListener("abort", onAbort, { once: true });
  }
  try {
    const metadata = asRecord(await peer.promise);
    const status = Number(metadata.status);
    if (!Number.isInteger(status) || status < 100 || status > 599) throw new Error("Extension-host fetch returned an invalid HTTP status.");
    const headers = metadata.headers && typeof metadata.headers === "object" && !Array.isArray(metadata.headers) ? metadata.headers : {};
    return new Response(stream, {
      status,
      statusText: typeof metadata.statusText === "string" ? metadata.statusText : "",
      headers
    });
  } catch (error2) {
    const pendingStream = cleanupPeerFetchStream(streamId);
    if (pendingStream) {
      try {
        pendingStream.controller.error(error2);
      } catch {
      }
    }
    throw error2;
  }
}

function handlePeerFetchNotification(message) {
  if (message.method !== "network/fetch/chunk" && message.method !== "network/fetch/end" && message.method !== "network/fetch/error") return false;
  const params = message.params && typeof message.params === "object" && !Array.isArray(message.params) ? message.params : {};
  const streamId = typeof params.streamId === "string" ? params.streamId : "";
  const stream = peerFetchStreams.get(streamId);
  if (!stream) return true;
  try {
    if (message.method === "network/fetch/chunk") {
      const encoded = typeof params.data === "string" ? params.data : "";
      if (encoded) {
        const bytes = Buffer.from(encoded, "base64");
        stream.controller.enqueue(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
      }
      return true;
    }
    cleanupPeerFetchStream(streamId);
    if (message.method === "network/fetch/error") {
      stream.controller.error(new Error(typeof params.message === "string" ? params.message : "Extension-host response stream failed."));
    } else {
      stream.controller.close();
    }
  } catch {
    cleanupPeerFetchStream(streamId);
  }
  return true;
}

async function dispatch(method, params) {
  switch (method) {
    case "runtime/hello":
      return {
        name: "allde-agent-host",
        protocolVersion: PROTOCOL_VERSION,
        pid: process.pid,
        node: process.version,
        platform: process.platform,
        tools: [...TOOL_NAMES],
        capabilities: {
          history: true,
          traceNotifications: true,
          bidirectionalRpc: true,
          ideToolBroker: true,
          unboundedAgentLoop: true,
          cancellation: true,
          imageInput: true,
          deepSeekV4: true,
          streamingModelResponses: true,
          recoverableCheckpoints: true,
          extensionHostFetchProxy: true
        }
      };
    case "runtime/ping":
      return { ok: true, now: (/* @__PURE__ */ new Date()).toISOString() };
    case "tools/list":
      return { tools: [...TOOL_NAMES] };
    case "agent/run": {
      const parsed = parseAgentRunInput(params);
      const { runId, ...input2 } = parsed;
      const residentGate = runId ? openResidentGate(asRecord(params).residentEpoch) : undefined;
      const abortController = new AbortController();
      const suspendController = new AbortController();
      if (runId) {
        activeRuns.set(runId, abortController);
        suspendControllers.set(runId, suspendController);
      }
      const raceSuspend = (promise, fallbackFactory, graceMs = 0) => {
        if (suspendController.signal.aborted && graceMs <= 0) return Promise.resolve(fallbackFactory());
        return new Promise((resolve, reject) => {
          let settled = false, timer;
          const done = (fn, val) => {
            if (settled) return;
            settled = true;
            if (timer) clearTimeout(timer);
            suspendController.signal.removeEventListener("abort", onSuspend);
            fn(val);
          };
          const onSuspend = () => {
            if (graceMs > 0) {
              timer = setTimeout(() => done(resolve, fallbackFactory()), graceMs);
              timer.unref?.();
            } else {
              done(resolve, fallbackFactory());
            }
          };
          if (suspendController.signal.aborted) onSuspend();
          else suspendController.signal.addEventListener("abort", onSuspend, { once: true });
          promise.then(val => done(resolve, val), err => done(reject, err));
        });
      };
      try {
        const dynamicExternalTools = input2.externalTools ?? [];
        // Populated only by the IDE response for this run, never by model output.
        const parkedQuestions = new Map();
        const reservedExternalToolNames = new Set(IDE_TOOL_DEFINITIONS.map((tool) => tool.name));
        return await runOpenAICompatibleAgent({
          ...input2,
          residentGate,
          parkedQuestions,
          signal: abortController.signal,
          updateSuspendSignal: suspendController.signal,
          bindSubagentInbox: deliver => { abortController.deliver = deliver; },
          shouldYield: runId ? () => yieldRuns.has(runId) : void 0,
          externalTools: [
            ...IDE_TOOL_DEFINITIONS.map((tool) => ({
              name: tool.name,
              description: tool.description,
              inputSchema: tool.inputSchema
            })),
            ...dynamicExternalTools.filter((tool) => !reservedExternalToolNames.has(tool.name))
          ],
          // AllDe: 「权限」为每次询问时，approveTools 中的工作区工具执行前向扩展请求用户确认（不设截止时间，取消仍生效）
          // loop-guard-20261206:ask 重复调用保护到线时在对话里问用户「继续 / 停止」；后台运行由扩展直接回「停止」
          askLoopGuard: runId ? async (title, detail) => {
            abortController.signal.throwIfAborted();
            return asRecord(await raceSuspend(
              requestPeer("ide/tool/approve", { runId, name: "__loop_guard__", arguments: { title, detail } }, 0, abortController.signal),
              () => ({ allowed: false, reason: "UPDATE_SUSPEND: 应用正在切换源码新版，本次等待已暂停；重启自动续接后继续。" }),
              0
            ));
          } : void 0,
          approveTool: runId && input2.approveTools?.length ? async (name, args) => {
            abortController.signal.throwIfAborted();
            return asRecord(await raceSuspend(
              requestPeer("ide/tool/approve", { runId, name, arguments: args }, 0, abortController.signal),
              () => ({ allowed: false, reason: "UPDATE_SUSPEND: 应用正在切换源码新版，本次工具确认未执行；重启自动续接后请重新发起该调用。" }),
              0
            ));
          } : void 0,
          // hooks-step01: 项目 hooks（beforeToolUse / afterToolUse）在扩展进程里运行
          runHook: runId && input2.hookEvents?.length ? async (event, payload) => asRecord(await raceSuspend(
            requestPeer("ide/hook", { runId, event, payload }, 66e4, abortController.signal),
            () => ({}),
            250
          )) : void 0,
          // checkpoint-step01: apply_patch 前后通知扩展（externalEdit），失败不影响修改本身
          beginEdit: runId ? async (paths) => {
            if (!Array.isArray(paths) || paths.length === 0) return void 0;
            // edit-snapshot: 工作台给大文件 / 多文件拍快照可能超过 15 秒；等满 60 秒，避免没拍完快照就先写文件
            const result = asRecord(await raceSuspend(
              requestPeer("ide/edit/begin", { runId, paths }, 6e4, abortController.signal),
              () => ({}),
              400
            ));
            return typeof result.ticket === "string" ? result.ticket : void 0;
          } : void 0,
          endEdit: runId ? async (ticket) => {
            await raceSuspend(
              requestPeer("ide/edit/end", { runId, ticket }, 15e3, abortController.signal),
              () => ({}),
              400
            );
          } : void 0,
          // edit-diag-20261210: 写文件后向扩展要被改文件的 LSP 诊断。扩展自己按（可覆盖的）等待时长收集后一定会回话，
          // 这里不另设截止时间（0 = 一直等扩展回话，取消仍生效）；options.timeoutMs 可按次覆盖。
          afterEditDiagnostics: runId ? async (paths, options = {}) => {
            if (!Array.isArray(paths) || paths.length === 0) return void 0;
            const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) >= 0 ? Number(options.timeoutMs) : 0;
            return asRecord(await raceSuspend(
              requestPeer("ide/edit/diagnostics", { runId, paths, ...Number.isFinite(Number(options.since)) ? { since: Number(options.since) } : {}, ...typeof options.root === "string" ? { root: options.root } : {}, ...Number.isFinite(Number(options.waitMs)) ? { waitMs: Number(options.waitMs) } : {}, ...Number.isFinite(Number(options.settleMs)) ? { settleMs: Number(options.settleMs) } : {} }, timeoutMs, abortController.signal),
              () => ({ disabled: true }),
              200
            ));
          } : void 0,
          executeExternalTool: async (name, args, meta) => {
            if (!runId) throw new Error(`IDE-native tool ${name} requires an agent runId.`);
            abortController.signal.throwIfAborted();
            // bridge_ask_user waits for the user's answer with no upper bound; a 180 s broker deadline
            // made the model see a timeout while the question stayed pending ("unexpected peer response").
            const brokerTimeoutMs = PEER_UNBOUNDED_WAIT_TOOLS.has(name) ? 0 : 18e4;
            const peerCall = requestPeer("ide/tool/invoke", { runId, name, arguments: args, ...(typeof meta?.callId === "string" && meta.callId ? { callId: meta.callId } : {}), ...(meta?.session && typeof meta.session.id === "string" && meta.session.id ? { session: { id: meta.session.id, parentID: typeof meta.session.parentID === "string" && meta.session.parentID ? meta.session.parentID : null, depth: Number(meta.session.depth) || 1 } } : {}) }, brokerTimeoutMs, abortController.signal);
            const result = asRecord(name === 'bridge_ask_user' ? await peerCall : await raceSuspend(
              peerCall,
              () => ({ text: `UPDATE_SUSPEND: 应用正在切换源码新版并重启，工具 ${name} 的等待已中断；重启自动续接后请检查状态并继续。`, isError: true }),
              500
            ));
            if (name === 'bridge_ask_user' && !meta?.session && meta?.callId && result.parkedForUpdate === true && yieldRuns.has(runId)) {
              parkedQuestions.set(meta.callId, result.resumeCheck ?? args);
            }
            return {
              text: typeof result.text === "string" ? result.text : JSON.stringify(result),
              ...result.taskCard ? { taskCard: result.taskCard } : {},
              isError: result.isError === true
            };
          },
          onTrace: runId ? (item) => {
            writeMessage({ jsonrpc: "2.0", method: "agent/trace", params: { runId, item } });
          } : void 0,
          onCheckpoint: runId ? (checkpoint) => {
            writeMessage({ jsonrpc: "2.0", method: "agent/checkpoint", params: { runId, checkpoint } });
          } : void 0
        }, {
          fetch: input2.protocol === "codex-responses" ? fetchThroughExtensionHost : void 0
        });
      } finally {
        if (runId) {
          activeRuns.delete(runId);
          yieldRuns.delete(runId);
          suspendControllers.delete(runId);
          residentGate?.finish();
        }
      }
    }
    case "agent/subagentCancel": {
      const { runId, session } = asRecord(params);
      const run = activeRuns.get(runId);
      if (!run?.deliver || run.signal.aborted) return { stopped:false };
      return run.deliver(session, "", true);
    }
    case "agent/subagentMessage": {
      const { runId, session, text } = asRecord(params);
      const run = activeRuns.get(runId);
      if (!run?.deliver || run.signal.aborted) return { delivered: false };
      if (typeof text !== "string" || !text.trim() || text.length > 32000) throw new Error("请输入 1 到 32000 个字符");
      return run.deliver(session, text.trim());
    }
    case "agent/yield": {
      // steer-step01: 软停止——当前这一步做完再返回，不中断进行中的模型输出或工具
      const row = asRecord(params);
      const runId = typeof row.runId === "string" ? row.runId : "";
      if (!runId || !activeRuns.has(runId)) return { yielded: false, reason: "not_running" };
      yieldRuns.add(runId);
      return { yielded: true };
    }
    case "agent/suspendForUpdate": {
      const row = params && typeof params === "object" && !Array.isArray(params) ? params : {};
      const runId = typeof row.runId === "string" ? row.runId : "";
      const ids = runId ? [runId] : [...activeRuns.keys()];
      let count = 0;
      for (const id of ids) {
        if (!activeRuns.has(id)) continue;
        yieldRuns.add(id);
        suspendControllers.get(id)?.abort(new Error("UPDATE_SUSPEND"));
        count += 1;
      }
      return { suspended: count > 0, count };
    }
    case "agent/cancel": {
      const row = asRecord(params);
      const runId = typeof row.runId === "string" ? row.runId : "";
      if (!runId) throw new Error("runId must be a non-empty string");
      const controller = activeRuns.get(runId);
      if (!controller) return { canceled: false, reason: "not_running" };
      controller.abort(new Error("Agent run canceled by user."));
      return { canceled: true };
    }
    default:
      throw Object.assign(new Error(`Unknown method: ${method}`), { rpcCode: -32601 });
  }
}

function handlePeerResponse(message) {
  const key = String(message.id);
  const pending = peerPending.get(key);
  if (!pending) return false;
  if ("error" in message) {
    const failure = new Error(`IDE broker ${message.error.code}: ${message.error.message}`);
    if (message.error.code === -32020 && Array.isArray(message.error.data?.refusals)) {
      failure.cause = { errors: message.error.data.refusals };
      failure.proxyHost = message.error.data.proxyHost;
    }
    pending.reject(failure);
  } else {
    pending.resolve(message.result);
  }
  return true;
}

async function handleIncomingRequest(request) {
  try {
    const result = await dispatch(request.method, request.params);
    writeMessage({ jsonrpc: "2.0", id: request.id, result });
  } catch (error2) {
    const row = error2;
    writeMessage({
      jsonrpc: "2.0",
      id: request.id,
      error: { code: row.rpcCode ?? -32e3, message: row.message || "Agent host request failed" }
    });
  }
}

function handleLine(line) {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line.replace(/^\uFEFF/, ""));
  } catch (error2) {
    writeMessage({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON", data: String(error2) } });
    return;
  }
  if (!message || message.jsonrpc !== "2.0") {
    writeMessage({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } });
    return;
  }
  if (!("id" in message) || message.id === void 0) {
    if ("method" in message && typeof message.method === "string" && handlePeerFetchNotification(message)) return;
    writeMessage({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid request" } });
    return;
  }
  if (!("method" in message) || typeof message.method !== "string") {
    if (!handlePeerResponse(message)) {
      process.stderr.write(`[agent-host] unexpected peer response id=${String(message.id)}
`);
    }
    return;
  }
  void handleIncomingRequest(message);
}

// acp-step01: `agent-host.js --acp` 改为 Agent Client Protocol 服务端（Zed 等客户端直接驱动），不走 IDE 对端协议
var ACP_MODE = process.argv.includes("--acp");
if (ACP_MODE) startAcpServer();
var input = ACP_MODE ? void 0 : import_node_readline.default.createInterface({ input: process.stdin, crlfDelay: Infinity });

input?.on("line", handleLine);

input?.on("close", () => {
  for (const controller of activeRuns.values()) controller.abort(new Error("IDE peer disconnected."));
  activeRuns.clear();
  for (const pending of peerPending.values()) {
    clearTimeout(pending.timer);
    pending.reject(new Error("IDE peer disconnected."));
  }
  peerPending.clear();
  for (const [streamId, stream] of peerFetchStreams) {
    cleanupPeerFetchStream(streamId);
    try {
      stream.controller.error(new Error("IDE peer disconnected."));
    } catch {
    }
  }
  process.exit(0);
});

if (!ACP_MODE) process.stderr.write(`[agent-host] ready protocol=${PROTOCOL_VERSION} pid=${process.pid}
`);
export { writeMessage, asRecord, parseImages, parseHistory, parseExternalTools, parseAgentCheckpoint, parseAgentRunInput, clearPeerRequest, createPeerRequest, requestPeer, cleanupPeerFetchStream, cancelPeerFetch, fetchThroughExtensionHost, handlePeerFetchNotification, dispatch, handlePeerResponse, handleIncomingRequest, handleLine, import_node_readline, import_node_path, PROTOCOL_VERSION, TOOL_NAMES, peerPending, peerFetchStreams, activeRuns, nextPeerRequestId, input };

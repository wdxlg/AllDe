// AllDe provider-catalog-20261130: 跨进程/跨渲染器共享的提供商识别、模型助手分类映射与快捷预设目录（纯 JS，无 Node 依赖）。

const OC_ARENA_CATEGORY_META = {
  all: { label: "全部模型（总密钥）", short: "全局 API", keyPrefix: "sk-arena-" },
  caller: { label: "统一网关调用方", short: "调用方密钥", keyPrefix: "sk-arena-u-" },
  client: { label: "客户端", short: "客户端", keyPrefix: "sk-arena-cli-", modelPrefixes: ["客户端：", "客户端:"] },
  conversation: { label: "对话", short: "独立对话", keyPrefix: "sk-arena-conv-", modelPrefixes: ["对话：", "对话:", "conversation:"] },
  pool: { label: "模型池", short: "轮询模型池", keyPrefix: "sk-arena-pool-", modelPrefixes: ["模型池：", "模型池:", "pool:"] },
  external: { label: "导入的模型", short: "导入模型", keyPrefix: "sk-arena-ext-", modelPrefixes: ["导入：", "导入:", "模型：", "模型:", "external/"] },
  chatgpt2api: { label: "GPT2API", short: "GPT2API 号池", keyPrefix: "sk-arena-gpt-", modelPrefixes: ["GPT：", "GPT:", "GPT2API：", "GPT2API:", "chatgpt2api/", "gpt2api/"] },
  antigravity: { label: "反重力", short: "反重力账号池", keyPrefix: "sk-arena-ag-", modelPrefixes: ["反重力：", "反重力:", "antigravity/"] },
  gemini: { label: "Gemini", short: "Gemini", keyPrefix: "sk-arena-gm-", modelPrefixes: ["Gemini：", "Gemini:", "gemini/", "gemini-web/", "反重力Gemini：", "反重力Gemini:", "antigravity-gemini/"] },
  infinall: { label: "infinall", short: "infinall", keyPrefix: "sk-arena-inf-", modelPrefixes: ["infinall：", "infinall:", "infinall/"] },
  official: { label: "官方", short: "Arena 官方反代", keyPrefix: "sk-arena-off-", modelPrefixes: ["官方：", "官方:", "官方反代：", "官方反代:", "official/"] },
  kiro: { label: "Kiro", short: "Kiro 账号池", keyPrefix: "sk-arena-kiro-", modelPrefixes: ["Kiro：", "Kiro:", "kiro/"] },
  // allde-catalog-region-20261215: 模型助手 v1951 起 WorkBuddy / Qoder 只有国内 / 国外两个 API（整体项已删除，旧整体密钥见 OC_ARENA_LEGACY_WHOLE）。
  // allde-nosuffix-dot-20261215: 模型名不带区域后缀（两区都是 WorkBuddy：<模型> / Qoder：<模型>），区域只由提供商定（密钥 / 内置提供商 ID / 名称）；
  //   模型名前缀只认到 workbuddy / qoder 这一族（OC_ARENA_MODEL_FAMILY），不定区域。
  "workbuddy-cn": { label: "WorkBuddy 国内版", short: "WorkBuddy 国内", keyPrefix: "sk-arena-wbcn-", baseKind: "workbuddy", region: "cn" },
  "workbuddy-intl": { label: "WorkBuddy 国外", short: "WorkBuddy 国外", keyPrefix: "sk-arena-wbin-", baseKind: "workbuddy", region: "intl" },
  "qoder-cn": { label: "Qoder 国内版", short: "Qoder 国内", keyPrefix: "sk-arena-qdcn-", baseKind: "qoder", region: "cn" },
  "qoder-global": { label: "Qoder 国外", short: "Qoder 国外", keyPrefix: "sk-arena-qdgl-", baseKind: "qoder", region: "global" },
  doubao: { label: "豆包", short: "豆包账号池", keyPrefix: "sk-arena-db-", modelPrefixes: ["豆包：", "豆包:", "doubao/"] },
  duck: { label: "Duck", short: "Duck", keyPrefix: "sk-arena-dk-", modelPrefixes: ["Duck：", "Duck:", "duck/"] },
  aws: { label: "AWS", short: "AWS Quick 号池", keyPrefix: "sk-arena-aws-", modelPrefixes: ["AWS：", "AWS:", "aws/"] },
  lingxi: { label: "灵犀", short: "灵犀账号池", keyPrefix: "sk-arena-lx-", modelPrefixes: ["灵犀：", "灵犀:", "lingxi/"] },
  cursor: { label: "Cursor", short: "Cursor 账号池", keyPrefix: "sk-arena-cur-", modelPrefixes: ["cursor：", "cursor:", "cursor/"] },
  devin: { label: "Devin", short: "Devin 账号池", keyPrefix: "sk-arena-dvn-", modelPrefixes: ["Devin：", "Devin:", "devin/", "devin:", "devin："] },
  augment: { label: "Augment", short: "Augment 账号池", keyPrefix: "sk-arena-au-", modelPrefixes: ["Augment：", "Augment:", "augment/"] },
  serpentai: { label: "SerpentAI", short: "SerpentAI 账号池", keyPrefix: "sk-arena-sa-", modelPrefixes: ["SerpentAI：", "SerpentAI:", "serpentai/"] },
  abacus: { label: "Abacus", short: "Abacus 账号池", keyPrefix: "sk-arena-ab-", modelPrefixes: ["Abacus：", "Abacus:", "abacus/"] },
  poe: { label: "Poe", short: "Poe 账号池", keyPrefix: "sk-arena-poe-", modelPrefixes: ["Poe：", "Poe:", "poe/"] },
  zed: { label: "Zed", short: "Zed 账号池", keyPrefix: "sk-arena-zed-", modelPrefixes: ["Zed：", "Zed:", "zed/"] },
  factory: { label: "Factory", short: "Factory 账号池", keyPrefix: "sk-arena-fac-", modelPrefixes: ["Factory：", "Factory:", "factory/"] },
  mira: { label: "Mira", short: "Mira 账号池", keyPrefix: "sk-arena-mira-", modelPrefixes: ["Mira：", "Mira:", "mira/", "mirasim/"] },
  "trae-cn": { label: "Trae 国内版", short: "Trae 国内", keyPrefix: "sk-arena-trcn-", baseKind: "trae", region: "cn" },
  "trae-intl": { label: "Trae 国际版", short: "Trae 国际", keyPrefix: "sk-arena-trin-", baseKind: "trae", region: "intl" },
  amp: { label: "Amp", short: "Amp 账号池", keyPrefix: "sk-arena-amp-", modelPrefixes: ["Amp：", "Amp:", "amp/", "amp-"] },
  perplexity: { label: "Perplexity", short: "Perplexity 账号池", keyPrefix: "sk-arena-ppx-", modelPrefixes: ["Perplexity：", "Perplexity:", "perplexity/"] },
  github: { label: "GitHub", short: "GitHub Copilot 账号池", keyPrefix: "sk-arena-gh-", modelPrefixes: ["GitHub：", "GitHub:", "github/"] },
  sesame: { label: "Sesame", short: "Sesame", keyPrefix: "sk-arena-ss-", modelPrefixes: ["Sesame：", "Sesame:", "sesame/"] },
  sesamelite: { label: "Sesame Lite", short: "Sesame Lite", keyPrefix: "sk-arena-ssl-", modelPrefixes: ["SesameLite：", "SesameLite:"] },
  hark: { label: "Hark", short: "Hark", keyPrefix: "sk-arena-hark-", modelPrefixes: ["Hark：", "Hark:", "hark/"] },
  runninghub: { label: "RunningHub", short: "RunningHub 工作流", keyPrefix: "sk-arena-rh-", modelPrefixes: ["RunningHub：", "RunningHub:", "runninghub/", "runninghub:"] },
  "runninghub-cn": { label: "RunningHub 国内版", short: "RunningHub 国内", keyPrefix: "sk-arena-rhcn-", baseKind: "runninghub", region: "cn" },
  "runninghub-intl": { label: "RunningHub 国际版", short: "RunningHub 国际", keyPrefix: "sk-arena-rhin-", baseKind: "runninghub", region: "intl" },
  plugin: { label: "插件", short: "插件模型", keyPrefix: "sk-arena-pl-", modelPrefixes: ["插件：", "插件:", "plugin/", "agent2api/"] },
  dia: { label: "Dia", short: "Dia 浏览器", keyPrefix: "sk-arena-dia-", modelPrefixes: ["Dia：", "Dia:", "dia/"] }, // arena-autodetect-20261206-meta
  "route-group": { label: "网关路由组", short: "路由组", keyPrefix: "" }
};

// allde-catalog-region-20261215: 已停用的整体（合并国内 / 国外）密钥——模型助手对旧整体密钥返回 403、/v1/models 为空。
//   只用于识别旧密钥（不当成总密钥），不再出现在分类列表里；这种提供商不定区域、不显示额度。
const OC_ARENA_LEGACY_WHOLE = {
  workbuddy: { label: "WorkBuddy（整体 API 已停用）", keyPrefix: "sk-arena-wb-" },
  qoder: { label: "Qoder（整体 API 已停用）", keyPrefix: "sk-arena-qd-" },
  trae: { label: "Trae（整体 API 已停用）", keyPrefix: "sk-arena-trae-" }
};
// allde-nosuffix-dot-20261215: WorkBuddy / Qoder 模型名前缀 → 模型族（两区同名，族只用来找号池，区域看提供商）
const OC_ARENA_MODEL_FAMILY = {
  workbuddy: ["WorkBuddy：", "WorkBuddy:", "workbuddy/"],
  qoder: ["Qoder：", "Qoder:", "qoder/"],
  trae: ["Trae：", "Trae:", "trae/"]
};
// 模型助手目录镜像建立的内置提供商 ID → 区域分类
const OC_ARENA_BUILTIN_PROVIDER_KIND = {
  "builtin-workbuddy-cn": "workbuddy-cn", "builtin-workbuddy-intl": "workbuddy-intl",
  "builtin-qoder-cn": "qoder-cn", "builtin-qoder-global": "qoder-global",
  "builtin-trae-cn": "trae-cn", "builtin-trae-intl": "trae-intl",
  "builtin-runninghub-cn": "runninghub-cn", "builtin-runninghub-intl": "runninghub-intl",
  "builtin-workbuddy": "workbuddy", "builtin-qoder": "qoder", "builtin-trae": "trae",
  "builtin-cursor": "cursor", "builtin-devin": "devin", "builtin-dia": "dia",
  "builtin-augment": "augment", "builtin-serpentai": "serpentai", "builtin-abacus": "abacus",
  "builtin-poe": "poe", "builtin-zed": "zed", "builtin-factory": "factory",
  "builtin-mira": "mira", "builtin-amp": "amp", "builtin-perplexity": "perplexity", "builtin-github": "github",
  "builtin-duck": "duck", "builtin-sesame": "sesame", "builtin-runninghub": "runninghub",
  "builtin-aws": "aws", "builtin-lingxi": "lingxi", "builtin-infinall": "infinall",
  "builtin-doubao": "doubao", "builtin-hark": "hark", "builtin-kiro": "kiro",
  "builtin-antigravity": "antigravity", "builtin-official": "official"
};
function arenaKindFromBuiltinProviderId(id) {
  return OC_ARENA_BUILTIN_PROVIDER_KIND[String(id || "").trim().toLowerCase()] || "";
}
function isArenaLegacyWholeKind(kind) {
  return Object.prototype.hasOwnProperty.call(OC_ARENA_LEGACY_WHOLE, String(kind || "").trim().toLowerCase());
}

const OC_ARENA_KEY_PREFIX_LIST = Object.entries(OC_ARENA_CATEGORY_META)
  .filter(([k, v]) => k !== "all" && v.keyPrefix)
  .sort((a, b) => b[1].keyPrefix.length - a[1].keyPrefix.length);

function detectArenaKeyKind(apiKey) {
  const k = String(apiKey || "").trim();
  if (!k) return "";
  const low = k.toLowerCase();
  if (!low.startsWith("sk-arena-")) return "";
  for (const [kind, meta] of OC_ARENA_KEY_PREFIX_LIST) {
    if (low.startsWith(meta.keyPrefix)) return kind;
  }
  for (const [kind, meta] of Object.entries(OC_ARENA_LEGACY_WHOLE)) if (low.startsWith(meta.keyPrefix)) return kind; // 旧整体密钥：认成停用的整体分类，不当成总密钥
  if (low.startsWith("sk-arena-cat-")) return "category";
  return "all";
}

function detectArenaModelPrefixKind(modelId) {
  const s = String(modelId || "").trim();
  if (!s) return "";
  const low = s.toLowerCase();
  for (const [kind, meta] of Object.entries(OC_ARENA_CATEGORY_META)) {
    for (const pfx of meta.modelPrefixes || []) {
      if (low.startsWith(pfx.toLowerCase())) return kind;
    }
  }
  for (const [kind, pfxs] of Object.entries(OC_ARENA_MODEL_FAMILY)) {
    for (const pfx of pfxs) if (low.startsWith(pfx.toLowerCase())) return kind;
  }
  if (low === "hark-chat" || low === "hark-project" || low === "hark-image") return "hark";
  return "";
}

function stripArenaModelPrefix(modelId) {
  const s = String(modelId || "").trim();
  if (!s) return "";
  for (const pfxs of [...Object.values(OC_ARENA_CATEGORY_META).map((m) => m.modelPrefixes || []), ...Object.values(OC_ARENA_MODEL_FAMILY)]) {
    for (const pfx of pfxs) {
      if (s.toLowerCase().startsWith(pfx.toLowerCase())) {
        const rest = s.slice(pfx.length).trim();
        // allde-nosuffix-dot-20261215: 兼容之前带 @cn / @intl / @global 的旧选择，去掉后缀
        return pfxs === OC_ARENA_MODEL_FAMILY.workbuddy || pfxs === OC_ARENA_MODEL_FAMILY.qoder ? rest.replace(/@(cn|intl|global)$/i, "") : rest;
      }
    }
  }
  return s;
}

function arenaCategoryLabel(kind) {
  const k = String(kind || "").trim().toLowerCase();
  return OC_ARENA_CATEGORY_META[k]?.label || OC_ARENA_LEGACY_WHOLE[k]?.label || (k ? k : "全局 API");
}

function arenaScopeBaseKind(kind) {
  const k = String(kind || "").trim().toLowerCase();
  if (!k) return "";
  return OC_ARENA_CATEGORY_META[k]?.baseKind || (k.includes("-") && k !== "route-group" ? k.split("-")[0] : k);
}

const OC_PROVIDER_CATALOG = [
  {
    id: "arena-companion",
    label: "Arena 模型助手",
    shortLabel: "模型助手",
    badge: "本地网关 / 多号池",
    category: "local-gateway",
    isOfficial: true,
    isLocal: true,
    isArena: true,
    recommendedProtocol: "openai-chat-completions",
    supportedProtocols: ["openai-chat-completions", "openai-responses", "anthropic-messages", "auto"],
    quotaMode: "arena",
    quotaLabel: "实时网关统计 + 账号池剩余额度 / 免费积分",
    freeQuotaNote: "自动读取 WorkBuddy / Qoder 剩余额度、灵犀免费积分、豆包/官方号池状态与 14 天网关图表"
  },
  {
    id: "deepseek",
    label: "DeepSeek 官方",
    shortLabel: "DeepSeek",
    badge: "官方 API · 实时余额",
    category: "official-cn",
    hosts: ["api.deepseek.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "deepseek",
    quotaLabel: "实时查询总余额 / 赠送免费额度 / 充值余额",
    freeQuotaNote: "直连 /user/balance 读取 granted_balance（赠送/免费体验金）与 topped_up_balance（充值余额）",
    envKeys: ["DEEPSEEK_API_KEY"]
  },
  {
    id: "siliconflow",
    label: "硅基流动 SiliconFlow",
    shortLabel: "硅基流动",
    badge: "官方 API · 免费额度+余额",
    category: "official-cn",
    hosts: ["api.siliconflow.cn", "api.siliconflow.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "siliconflow",
    quotaLabel: "实时查询总余额 / 赠送免费额度 / 充值余额",
    freeQuotaNote: "直连 /v1/user/info 读取赠送免费余额（balance）与充值余额（chargeBalance）",
    envKeys: ["SILICONFLOW_API_KEY"]
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    shortLabel: "OpenRouter",
    badge: "聚合网关 · 实时积分/免费层",
    category: "aggregator",
    hosts: ["openrouter.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "openrouter",
    quotaLabel: "实时查询剩余 Credits / 密钥限额 / Free Tier 免费层与日周月消耗",
    freeQuotaNote: "识别免费层（is_free_tier）与 :free 免费模型配额，实时展示今日/本周/本月消耗",
    envKeys: ["OPENROUTER_API_KEY"]
  },
  {
    id: "moonshot",
    label: "月之暗面 Kimi",
    shortLabel: "Kimi",
    badge: "官方 API · 现金+代金券",
    category: "official-cn",
    hosts: ["api.moonshot.cn", "api.moonshot.ai", "api.kimi.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "moonshot",
    quotaLabel: "实时查询可用余额 / 免费代金券（voucher）/ 现金余额",
    freeQuotaNote: "直连 /v1/users/me/balance 读取 voucher_balance（免费赠送/活动代金券）与 cash_balance",
    envKeys: ["MOONSHOT_API_KEY", "KIMI_API_KEY"]
  },
  {
    id: "zhipu",
    label: "智谱 GLM / BigModel",
    shortLabel: "智谱 GLM",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["open.bigmodel.cn", "api.z.ai", "dev.bigmodel.cn"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "限流响应头 + AllDe 本地用量图表",
    freeQuotaNote: "GLM-4-Flash 等免费模型可直接调用；自动统计本地请求与 Token 趋势",
    envKeys: ["ZHIPU_API_KEY", "ZAI_API_KEY"]
  },
  {
    id: "dashscope",
    label: "阿里云百炼 / 通义千问",
    shortLabel: "阿里云百炼",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["dashscope.aliyuncs.com", "dashscope-intl.aliyuncs.com", "coding.dashscope.aliyuncs.com", "token-plan.cn-beijing.maas.aliyuncs.com", "token-plan.ap-southeast-1.maas.aliyuncs.com"],
    hostSuffixes: [".maas.aliyuncs.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "限流响应头 + AllDe 本地 Token 与缓存统计",
    freeQuotaNote: "新开通模型含百万级免费体验额度包，本地实时记录每次消耗与缓存命中",
    envKeys: ["DASHSCOPE_API_KEY"]
  },
  {
    id: "volcengine",
    label: "火山方舟 / 豆包大模型",
    shortLabel: "火山方舟",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["ark.cn-beijing.volces.com", "ark.ap-southeast.bytepluses.com"],
    hostSuffixes: [".volces.com", ".bytepluses.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "RPM/TPM 限流监测 + 本地用量趋势图",
    freeQuotaNote: "支持安心体验每模型免费 50 万 Token 计划下的本地精细用量累计",
    envKeys: ["ARK_API_KEY", "VOLCENGINE_API_KEY"]
  },
  {
    id: "minimax",
    label: "MiniMax 海螺开放平台",
    shortLabel: "MiniMax",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.minimaxi.com", "api.minimax.io", "api.minimax.chat"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "限流响应头 + 本地调用与缓存趋势",
    envKeys: ["MINIMAX_API_KEY"]
  },
  {
    id: "xiaomi",
    label: "小米 MiMo 开放平台",
    shortLabel: "小米 MiMo",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.xiaomimimo.com", "token-plan-cn.xiaomimimo.com", "token-plan-sgp.xiaomimimo.com", "token-plan-ams.xiaomimimo.com"],
    hostSuffixes: [".xiaomimimo.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "限流响应头 + 本地 Token 统计"
  },
  {
    id: "modelscope",
    label: "魔搭 ModelScope API-Inference",
    shortLabel: "魔搭社区",
    badge: "免费推理额度",
    category: "official-cn",
    hosts: ["api-inference.modelscope.cn"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "每日免费调用额度追踪 + 限流响应头",
    freeQuotaNote: "魔搭社区提供每日免费 API-Inference 调用额度（约 2000 次/天），实时跟踪今日已用次数"
  },
  {
    id: "stepfun",
    label: "阶跃星辰 StepFun",
    shortLabel: "阶跃星辰",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.stepfun.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    envKeys: ["STEPFUN_API_KEY"]
  },
  {
    id: "yi",
    label: "零一万物 Yi",
    shortLabel: "零一万物",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.lingyiwanwu.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    envKeys: ["YI_API_KEY"]
  },
  {
    id: "baichuan",
    label: "百川智能 Baichuan",
    shortLabel: "百川智能",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.baichuan-ai.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "hunyuan",
    label: "腾讯混元",
    shortLabel: "腾讯混元",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["api.hunyuan.cloud.tencent.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "qianfan",
    label: "百度智能云千帆",
    shortLabel: "百度千帆",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["qianfan.baidubce.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "infini",
    label: "无问芯穹 Infini-AI",
    shortLabel: "无问芯穹",
    badge: "官方 API",
    category: "official-cn",
    hosts: ["cloud.infini-ai.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "openai",
    label: "OpenAI 官方",
    shortLabel: "OpenAI",
    badge: "官方 API",
    category: "official-global",
    hosts: ["api.openai.com"],
    isOfficial: true,
    recommendedProtocol: "openai-responses",
    quotaMode: "headers-ledger",
    quotaLabel: "实时 RPM/TPM 剩余限额（响应头）+ 本地 Token 图表",
    envKeys: ["OPENAI_API_KEY"]
  },
  {
    id: "codex",
    label: "ChatGPT Codex 订阅",
    shortLabel: "Codex",
    badge: "订阅账号",
    category: "subscription",
    hosts: ["chatgpt.com"],
    isOfficial: true,
    recommendedProtocol: "openai-responses",
    quotaMode: "codex",
    quotaLabel: "订阅套餐状态 + 本地请求/Token 趋势"
  },
  {
    id: "anthropic",
    label: "Anthropic Claude 官方",
    shortLabel: "Anthropic",
    badge: "官方 Messages API",
    category: "official-global",
    hosts: ["api.anthropic.com"],
    isOfficial: true,
    recommendedProtocol: "anthropic-messages",
    quotaMode: "headers-ledger",
    quotaLabel: "Anthropic 实时速率与 Token 余量（响应头）+ 本地消耗图表",
    envKeys: ["ANTHROPIC_API_KEY"]
  },
  {
    id: "gemini",
    label: "Google Gemini AI Studio",
    shortLabel: "Gemini",
    badge: "官方 API · 含免费层",
    category: "official-global",
    hosts: ["generativelanguage.googleapis.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "免费/付费层限流监测 + 本地调用与 Token 趋势",
    freeQuotaNote: "AI Studio 免费层按 RPM/RPD 限流，自动记录今日请求数与限流余量",
    envKeys: ["GEMINI_API_KEY", "GOOGLE_API_KEY"]
  },
  {
    id: "groq",
    label: "Groq Cloud",
    shortLabel: "Groq",
    badge: "高速推理 · 免费配额",
    category: "official-global",
    hosts: ["api.groq.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "实时剩余请求/Token 配额（x-ratelimit-*）+ 趋势图表",
    freeQuotaNote: "Groq Free Tier 每次响应返回剩余请求与剩余 Token，AllDe 自动采集展示",
    envKeys: ["GROQ_API_KEY"]
  },
  {
    id: "xai",
    label: "xAI Grok 官方",
    shortLabel: "xAI Grok",
    badge: "官方 API",
    category: "official-global",
    hosts: ["api.x.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    envKeys: ["XAI_API_KEY"]
  },
  {
    id: "mistral",
    label: "Mistral AI 官方",
    shortLabel: "Mistral",
    badge: "官方 API · 含免费实验层",
    category: "official-global",
    hosts: ["api.mistral.ai", "codestral.mistral.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    freeQuotaNote: "Experiment 免费计划配额通过响应头限流余量与本地账本实时跟踪",
    envKeys: ["MISTRAL_API_KEY"]
  },
  {
    id: "github-models",
    label: "GitHub Models",
    shortLabel: "GitHub Models",
    badge: "免费开发者配额",
    category: "official-global",
    hosts: ["models.github.ai", "models.inference.ai.azure.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    freeQuotaNote: "GitHub 账号自带每日免费推理调用额度，实时记录剩余请求配额与今日调用次数",
    envKeys: ["GITHUB_TOKEN"]
  },
  {
    id: "cerebras",
    label: "Cerebras Inference",
    shortLabel: "Cerebras",
    badge: "高速推理 · 含免费层",
    category: "official-global",
    hosts: ["api.cerebras.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "together",
    label: "Together AI",
    shortLabel: "Together",
    badge: "官方 API",
    category: "official-global",
    hosts: ["api.together.xyz"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "fireworks",
    label: "Fireworks AI",
    shortLabel: "Fireworks",
    badge: "官方 API",
    category: "official-global",
    hosts: ["api.fireworks.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "nvidia",
    label: "NVIDIA NIM",
    shortLabel: "NVIDIA NIM",
    badge: "官方 API · 免费体验 Credits",
    category: "official-global",
    hosts: ["integrate.api.nvidia.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "perplexity",
    label: "Perplexity Sonar",
    shortLabel: "Perplexity",
    badge: "联网搜索模型",
    category: "official-global",
    hosts: ["api.perplexity.ai"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "cohere",
    label: "Cohere",
    shortLabel: "Cohere",
    badge: "官方 API",
    category: "official-global",
    hosts: ["api.cohere.ai", "api.cohere.com"],
    isOfficial: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger"
  },
  {
    id: "aihubmix",
    label: "AiHubMix 聚合网关",
    shortLabel: "AiHubMix",
    badge: "兼容网关 · 账单查询",
    category: "relay",
    hosts: ["aihubmix.com", "api.aihubmix.com"],
    isOfficial: false,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "openai-billing",
    quotaLabel: "查询兼容网关订阅总额 / 已用 / 剩余额度"
  },
  {
    id: "ollama",
    label: "Ollama 本地模型",
    shortLabel: "Ollama",
    badge: "本地免密 · 无额度限制",
    category: "local",
    ports: [11434],
    isLocal: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "local",
    freeQuotaNote: "本地推理无远端计费限制，统计本地请求数、吞吐耗时与 Token 量"
  },
  {
    id: "lmstudio",
    label: "LM Studio 本地服务",
    shortLabel: "LM Studio",
    badge: "本地免密 · 无额度限制",
    category: "local",
    ports: [1234],
    isLocal: true,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "local",
    freeQuotaNote: "本地推理无远端计费限制，统计本地请求数与 Token 量"
  }
];

const OC_QUICK_PROVIDER_PRESETS = [
  { id: "arena-companion", name: "Arena 模型助手", baseUrl: "http://127.0.0.1:18426/v1", protocol: "openai-chat-completions", hint: "自动识别本地运行端口、全部分类密钥/调用方密钥与号池剩余额度" },
  { id: "deepseek", name: "DeepSeek 官方", baseUrl: "https://api.deepseek.com/v1", protocol: "openai-chat-completions", hint: "直连官方 /user/balance 展示总余额、赠送免费额度与充值余额" },
  { id: "siliconflow", name: "硅基流动 SiliconFlow", baseUrl: "https://api.siliconflow.cn/v1", protocol: "openai-chat-completions", hint: "直连 /v1/user/info 展示赠送免费余额与充值余额" },
  { id: "openrouter", name: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", protocol: "openai-chat-completions", hint: "直连 /api/v1/key 与 /credits 展示剩余积分、Free Tier 与日周月消耗" },
  { id: "moonshot", name: "月之暗面 Kimi", baseUrl: "https://api.moonshot.cn/v1", protocol: "openai-chat-completions", hint: "直连 /v1/users/me/balance 展示可用余额、免费代金券与现金余额" },
  { id: "dashscope", name: "阿里云百炼", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", protocol: "openai-chat-completions", hint: "Qwen3 / DeepSeek 百炼兼容接口" },
  { id: "zhipu", name: "智谱 GLM", baseUrl: "https://open.bigmodel.cn/api/paas/v4", protocol: "openai-chat-completions", hint: "GLM-5 / GLM-4-Flash 官方兼容接口" },
  { id: "volcengine", name: "火山方舟", baseUrl: "https://ark.cn-beijing.volces.com/api/v3", protocol: "openai-chat-completions", hint: "豆包 / DeepSeek 方舟推理接口" },
  { id: "minimax", name: "MiniMax", baseUrl: "https://api.minimaxi.com/v1", protocol: "openai-chat-completions", hint: "MiniMax 官方兼容接口" },
  { id: "openai", name: "OpenAI 官方", baseUrl: "https://api.openai.com/v1", protocol: "openai-responses", hint: "Responses / Chat Completions 官方接口" },
  { id: "anthropic", name: "Anthropic 官方", baseUrl: "https://api.anthropic.com/v1", protocol: "anthropic-messages", hint: "Claude Messages 原生流式协议" },
  { id: "gemini", name: "Google Gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", protocol: "openai-chat-completions", hint: "AI Studio OpenAI 兼容接口（含免费层）" },
  { id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", protocol: "openai-chat-completions", hint: "高速推理（自动采集响应头免费配额余量）" },
  { id: "modelscope", name: "魔搭社区", baseUrl: "https://api-inference.modelscope.cn/v1", protocol: "openai-chat-completions", hint: "每日免费推理调用额度" },
  { id: "ollama", name: "Ollama 本地", baseUrl: "http://127.0.0.1:11434/v1", protocol: "openai-chat-completions", hint: "本地免密钥推理" }
];

function parseUrlParts(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    const hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    const port = u.port ? Number(u.port) : (u.protocol === "https:" ? 443 : 80);
    const pathname = u.pathname.replace(/\/+$/, "") || "/";
    const isLoopback = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1" || hostname === "[::1]";
    const isPrivateLan = isLoopback || /^10\.\d+\.\d+\.\d+$/.test(hostname) || /^192\.168\.\d+\.\d+$/.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname) || /\.ts\.net$/.test(hostname);
    return { url: u, origin: u.origin, hostname, port, explicitPort: u.port ? Number(u.port) : 0, pathname, isLoopback, isPrivateLan };
  } catch {
    return null;
  }
}

function inferArenaKindFromNameOrModels(name, models) {
  const n = String(name || "").trim();
  if (/反重力|antigravity/i.test(n)) return "antigravity";
  if (/workbuddy.*国内|wb.*cn/i.test(n)) return "workbuddy-cn";
  if (/workbuddy.*(国外|国际)|wb.*intl/i.test(n)) return "workbuddy-intl";
  if (/workbuddy/i.test(n)) return "workbuddy"; // 名称看不出区域：只认到 WorkBuddy 这一族，不定区域（不显示额度）
  if (/qoder.*国内/i.test(n)) return "qoder-cn";
  if (/qoder.*(国外|国际)|qoder.*global/i.test(n)) return "qoder-global";
  if (/qoder/i.test(n)) return "qoder";
  if (/trae.*国内|trae.*cn/i.test(n)) return "trae-cn";
  if (/trae.*(国外|国际)|trae.*intl/i.test(n)) return "trae-intl";
  if (/\btrae\b/i.test(n)) return "trae";
  if (/augment/i.test(n)) return "augment";
  if (/serpentai|serpent\s*ai/i.test(n)) return "serpentai";
  if (/abacus/i.test(n)) return "abacus";
  if (/\bpoe\b.*账号池|模型助手.*\bpoe\b/i.test(n)) return "poe";
  if (/\bzed\b.*账号池|模型助手.*\bzed\b/i.test(n)) return "zed";
  if (/\bfactory\b.*账号池|模型助手.*\bfactory\b/i.test(n)) return "factory";
  if (/\bmira\b|mirasim/i.test(n)) return "mira";
  if (/\bamp\b.*账号池|模型助手.*\bamp\b/i.test(n)) return "amp";
  if (/perplexity/i.test(n)) return "perplexity";
  if (/模型助手.*github|github.*copilot.*账号池/i.test(n)) return "github";
  if (/灵犀|lingxi/i.test(n)) return "lingxi";
  if (/豆包账号池|模型助手.*豆包/i.test(n)) return "doubao";
  if (/aws\s*账号池|模型助手.*aws/i.test(n)) return "aws";
  if (/kiro/i.test(n)) return "kiro";
  if (/gpt2api|模型助手.*\bgpt\b/i.test(n)) return "chatgpt2api";
  if (/官方反代|模型助手.*官方/i.test(n)) return "official";
  if (/模型池/i.test(n)) return "pool";
  if (/模型助手.*对话/i.test(n)) return "conversation";
  if (/模型助手.*导入/i.test(n)) return "external";
  if (/调用方/i.test(n)) return "caller";
  if (/\bhark\b|模型助手.*hark/i.test(n)) return "hark";
  if (/sesame\s*lite/i.test(n)) return "sesamelite";
  if (/\bsesame\b/i.test(n)) return "sesame";
  if (/infinall/i.test(n)) return "infinall";
  if (/\bcursor\b.*账号池|模型助手.*\bcursor\b/i.test(n)) return "cursor";
  if (/\bdevin\b.*账号池|模型助手.*\bdevin\b/i.test(n)) return "devin";
  if (/runninghub.*国内|runninghub.*cn/i.test(n)) return "runninghub-cn";
  if (/runninghub.*(国外|国际)|runninghub.*intl/i.test(n)) return "runninghub-intl";
  if (/runninghub|模型助手.*runninghub/i.test(n)) return "runninghub";
  if (/模型助手.*插件/i.test(n)) return "plugin";
  if (/模型助手.*gemini/i.test(n)) return "gemini";
  if (/模型助手.*dia\b/i.test(n)) return "dia";
  if (/模型助手.*duck\b/i.test(n)) return "duck";
  const list = Array.isArray(models) ? models : [];
  if (list.length) {
    const kinds = new Set();
    for (const m of list.slice(0, 40)) {
      const k = detectArenaModelPrefixKind(m);
      if (k) kinds.add(k);
    }
    if (kinds.size === 1) return [...kinds][0];
    if (kinds.size > 1) return "all";
  }
  return "";
}

function recognizeProvider(input = {}) {
  const parts = parseUrlParts(input.baseUrl);
  const keyArenaKind = detectArenaKeyKind(input.apiKey);
  const nameStr = String(input.name || "").trim();
  const sourceStr = String(input.source || "").trim();
  const arenaPorts = new Set([18426, 57923, ...(Array.isArray(input.arenaPorts) ? input.arenaPorts.map(Number).filter(Boolean) : [])]);
  // allde-catalog-region-20261215: 模型助手目录镜像的内置提供商（builtin-workbuddy-cn / -intl、builtin-qoder-cn / -global）按 ID 直接定区域
  const builtinKind = arenaKindFromBuiltinProviderId(input.id || input.providerId || input.presetId);
  const modelArenaKind = builtinKind || inferArenaKindFromNameOrModels(nameStr, input.models);

  const looksArenaByPort = !!(parts && parts.isPrivateLan && parts.explicitPort && arenaPorts.has(parts.explicitPort));
  const looksArenaByName = /arena\s*模型助手|模型助手|arena\s*companion/i.test(nameStr + " " + sourceStr) || (parts?.isPrivateLan && !!modelArenaKind);

  if (keyArenaKind || looksArenaByPort || looksArenaByName || input.arenaConfirmed === true) {
    const arenaMeta = OC_PROVIDER_CATALOG[0];
    const kind = keyArenaKind || input.arenaKind || modelArenaKind || "all";
    // allde-nosuffix-dot-20261215: 按名称 / 模型只认到 workbuddy / qoder 族（不是旧整体密钥）时标签不写「已停用」
    const kindLabel = isArenaLegacyWholeKind(kind) && !isArenaLegacyWholeKind(keyArenaKind || builtinKind) ? (kind === "qoder" ? "Qoder" : "WorkBuddy") : arenaCategoryLabel(kind);
    const proto = parts && /\/messages$/i.test(parts.pathname) ? "anthropic-messages" : parts && /\/responses$/i.test(parts.pathname) ? "openai-responses" : arenaMeta.recommendedProtocol;
    return {
      id: "arena-companion",
      label: arenaMeta.label,
      shortLabel: arenaMeta.shortLabel,
      badge: kind && kind !== "all" ? `模型助手 · ${kindLabel}` : "Arena 模型助手",
      category: arenaMeta.category,
      isOfficial: true,
      isLocal: parts ? parts.isLoopback : true,
      isArena: true,
      arenaKind: kind,
      arenaBaseKind: arenaScopeBaseKind(kind),
      arenaKindLabel: kindLabel,
      arenaRegion: String(OC_ARENA_CATEGORY_META[kind]?.region || ""),
      arenaLegacyWhole: isArenaLegacyWholeKind(keyArenaKind || builtinKind), // 只有旧整体密钥 / 旧内置整体提供商才算（按模型认出的 workbuddy / qoder 族只是没定区域）
      recommendedProtocol: proto,
      quotaMode: "arena",
      quotaLabel: arenaMeta.quotaLabel,
      freeQuotaNote: arenaMeta.freeQuotaNote
    };
  }

  if (parts) {
    if (parts.isLoopback || parts.isPrivateLan) {
      for (const entry of OC_PROVIDER_CATALOG) {
        if (Array.isArray(entry.ports) && entry.ports.includes(parts.explicitPort)) {
          return {
            id: entry.id,
            label: entry.label,
            shortLabel: entry.shortLabel,
            badge: entry.badge,
            category: entry.category,
            isOfficial: false,
            isLocal: true,
            isArena: false,
            recommendedProtocol: entry.recommendedProtocol,
            quotaMode: entry.quotaMode || "local",
            quotaLabel: entry.quotaLabel || "本地统计",
            freeQuotaNote: entry.freeQuotaNote || ""
          };
        }
      }
    }

    for (const entry of OC_PROVIDER_CATALOG) {
      const hostMatched = (Array.isArray(entry.hosts) && entry.hosts.includes(parts.hostname))
        || (Array.isArray(entry.hostSuffixes) && entry.hostSuffixes.some((sfx) => parts.hostname.endsWith(sfx)));
      if (!hostMatched) continue;
      let proto = entry.recommendedProtocol || "openai-chat-completions";
      if (/\/anthropic(?:\/|$)/i.test(parts.pathname) || /\/v1\/messages$/i.test(parts.pathname)) {
        proto = "anthropic-messages";
      } else if (/\/responses$/i.test(parts.pathname)) {
        proto = "openai-responses";
      }
      let subBadge = entry.badge;
      if (entry.id === "deepseek" && proto === "anthropic-messages") subBadge = "官方 Anthropic 兼容 · 实时余额";
      if (entry.id === "zhipu" && /\/coding\//i.test(parts.pathname)) subBadge = "官方 Coding 套餐端点";
      if (entry.id === "dashscope" && /token-plan|coding/i.test(parts.hostname)) subBadge = "官方 Token Plan 端点";
      return {
        id: entry.id,
        label: entry.label,
        shortLabel: entry.shortLabel,
        badge: subBadge,
        category: entry.category,
        isOfficial: !!entry.isOfficial,
        isLocal: !!entry.isLocal,
        isArena: false,
        recommendedProtocol: proto,
        quotaMode: entry.quotaMode || "headers-ledger",
        quotaLabel: entry.quotaLabel || "限流响应头 + 本地统计",
        freeQuotaNote: entry.freeQuotaNote || ""
      };
    }

    const isAnthropicPath = /\/anthropic(?:\/|$)|\/v1\/messages$/i.test(parts.pathname);
    if (parts.isLoopback || parts.isPrivateLan) {
      return {
        id: "local-compatible",
        label: "本地兼容服务端点",
        shortLabel: parts.explicitPort ? `本地 :${parts.explicitPort}` : "本地端点",
        badge: "本地 / 局域网接口",
        category: "local",
        isOfficial: false,
        isLocal: true,
        isArena: false,
        recommendedProtocol: isAnthropicPath ? "anthropic-messages" : "openai-chat-completions",
        quotaMode: "openai-billing",
        quotaLabel: "兼容账单探测 + 本地调用图表",
        freeQuotaNote: ""
      };
    }
    return {
      id: "compatible-relay",
      label: "OpenAI / NewAPI 兼容服务",
      shortLabel: parts.hostname,
      badge: isAnthropicPath ? "Anthropic 兼容中转" : "OpenAI 兼容 / 中转网关",
      category: "relay",
      isOfficial: false,
      isLocal: false,
      isArena: false,
      recommendedProtocol: isAnthropicPath ? "anthropic-messages" : "openai-chat-completions",
      quotaMode: "openai-billing",
      quotaLabel: "支持探测 OneAPI/NewAPI 令牌额度 + 本地用量趋势",
      freeQuotaNote: ""
    };
  }

  return {
    id: "unknown",
    label: "未识别端点",
    shortLabel: "自定义",
    badge: "自定义 API",
    category: "custom",
    isOfficial: false,
    isLocal: false,
    isArena: false,
    recommendedProtocol: "openai-chat-completions",
    quotaMode: "headers-ledger",
    quotaLabel: "本地调用统计",
    freeQuotaNote: ""
  };
}

function deriveSmartProviderName(endpoint, apiKey) {
  const rec = recognizeProvider({ baseUrl: endpoint, apiKey });
  if (rec.isArena) {
    return rec.arenaKind && rec.arenaKind !== "all" ? `Arena 模型助手 · ${rec.arenaKindLabel}` : "Arena 模型助手";
  }
  if (rec.id !== "compatible-relay" && rec.id !== "local-compatible" && rec.id !== "unknown") {
    return rec.shortLabel || rec.label;
  }
  const parts = parseUrlParts(endpoint);
  if (!parts) return void 0;
  const segments = parts.hostname.split(".");
  if (segments.every((s) => /^\d+$/.test(s))) {
    return parts.explicitPort ? `${parts.hostname}:${parts.explicitPort}` : parts.hostname;
  }
  if (segments.length >= 2) return segments[segments.length - 2];
  return parts.hostname;
}

export {
  OC_ARENA_CATEGORY_META,
  OC_PROVIDER_CATALOG,
  OC_QUICK_PROVIDER_PRESETS,
  detectArenaKeyKind,
  detectArenaModelPrefixKind,
  stripArenaModelPrefix,
  OC_ARENA_LEGACY_WHOLE,
  arenaKindFromBuiltinProviderId,
  isArenaLegacyWholeKind,
  arenaCategoryLabel,
  arenaScopeBaseKind,
  parseUrlParts,
  recognizeProvider,
  deriveSmartProviderName
};

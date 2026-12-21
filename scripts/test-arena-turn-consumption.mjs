// arena-turn-isolation-20261221: 模型助手全模式识别、网关估算 Token 恢复、多实例隔离与同实例并发折算离线回归测试
// 用法：node --test scripts/test-arena-turn-consumption.mjs（全部在 os.tmpdir() 合成目录内运行，不触碰本机真实配置或网络）
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  OC_ARENA_CATEGORY_META,
  detectArenaKeyKind,
  detectArenaModelPrefixKind,
  arenaKindFromBuiltinProviderId,
  recognizeProvider
} from "../recovered/shared/provider-catalog.mjs";

import {
  normalizeModelUsage,
  normalizeEstimatedModelUsage,
  createChatEventStreamProcessor
} from "../recovered/esm/002-agent-host.js/agent-stream-parsers.mjs";

import {
  localArenaInsight,
  readArenaTurnReceipt,
  readArenaTurnSummary,
  buildQuotaChipView,
  buildCostMetrics,
  diffCostMetrics,
  reportedCostView,
  quotaTurnKey
} from "../recovered/shared/provider-insights.mjs";

const quotaDigest = (text) => crypto.createHash("sha256").update(`allde-quota:v1:${text}`, "utf8").digest("hex").slice(0, 32);
const memberDigest = (kind, raw) => quotaDigest(`${kind}:${String(raw ?? "").trim().toLowerCase()}`);
const turnInstanceDigest = (turnKey, kind, rawId) => quotaDigest(`${turnKey}|${memberDigest(kind, rawId)}`);

function localDayStr(ms = Date.now()) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function localTimeStr(ms = Date.now()) {
  const d = new Date(ms);
  return `${localDayStr(ms)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function withTempArenaEnv(port, fn) {
  const prevLa = process.env.LOCALAPPDATA;
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), "allde-arena-test-"));
  const laDir = path.join(tmpBase, "LocalAppData");
  const cfgDir = path.join(laDir, "Arena模型助手-配置");
  const dataRoot = path.join(tmpBase, "ArenaData");
  const tpDir = path.join(dataRoot, "数据", "第三方");
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.mkdirSync(tpDir, { recursive: true });
  fs.writeFileSync(path.join(cfgDir, "data-root.txt"), dataRoot, "utf8");
  fs.writeFileSync(path.join(tpDir, "global-api.json"), JSON.stringify({ port, enabled: true }), "utf8");
  process.env.LOCALAPPDATA = laDir;
  try {
    return fn({ tmpBase, dataRoot, tpDir, baseUrl: `http://127.0.0.1:${port}/v1` });
  } finally {
    if (prevLa === void 0) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = prevLa;
    try { fs.rmSync(tmpBase, { recursive: true, force: true }); } catch {}
  }
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

function appendStatsRecord(tpDir, rec, nowMs = Date.now()) {
  const fp = path.join(tpDir, "gateway-stats", `${localDayStr(nowMs)}.jsonl`);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.appendFileSync(fp, JSON.stringify(rec) + "\n", "utf8");
}

test("全模式分类密钥、模型前缀与非默认端口/局域网识别完整对齐模型助手源码", () => {
  // 新增的 Cursor / Devin / RunningHub 分类密钥
  assert.equal(detectArenaKeyKind("sk-arena-cur-abcdef123456"), "cursor");
  assert.equal(detectArenaKeyKind("sk-arena-dvn-abcdef123456"), "devin");
  assert.equal(detectArenaKeyKind("sk-arena-rh-abcdef123456"), "runninghub");
  assert.ok(OC_ARENA_CATEGORY_META.cursor && OC_ARENA_CATEGORY_META.devin && OC_ARENA_CATEGORY_META.runninghub);

  // 模型前缀与特例模型名对齐 GlobalApiService.Common.cs TryDetectExplicitCategoryPrefix
  assert.equal(detectArenaModelPrefixKind("Cursor：claude-4.5-sonnet"), "cursor");
  assert.equal(detectArenaModelPrefixKind("cursor/gpt-5.4"), "cursor");
  assert.equal(detectArenaModelPrefixKind("Devin：claude-opus-4-6"), "devin");
  assert.equal(detectArenaModelPrefixKind("devin/claude-opus-4-6"), "devin");
  assert.equal(detectArenaModelPrefixKind("RunningHub：flux-dev"), "runninghub");
  assert.equal(detectArenaModelPrefixKind("模型：deepseek-v3"), "external");
  assert.equal(detectArenaModelPrefixKind("external/deepseek-v3"), "external");
  assert.equal(detectArenaModelPrefixKind("GPT：gpt-5.4"), "chatgpt2api");
  assert.equal(detectArenaModelPrefixKind("chatgpt2api/gpt-5.4"), "chatgpt2api");
  assert.equal(detectArenaModelPrefixKind("Gemini：gemini-2.5-pro"), "gemini");
  assert.equal(detectArenaModelPrefixKind("反重力Gemini：gemini-2.5-pro"), "gemini");
  assert.equal(detectArenaModelPrefixKind("gemini-web/gemini-2.5-pro"), "gemini");
  assert.equal(detectArenaModelPrefixKind("官方反代：gpt-5.4"), "official");
  assert.equal(detectArenaModelPrefixKind("official/gpt-5.4"), "official");
  assert.equal(detectArenaModelPrefixKind("agent2api/kimi/k2"), "plugin");
  assert.equal(detectArenaModelPrefixKind("hark-chat"), "hark");
  assert.equal(detectArenaModelPrefixKind("hark-project"), "hark");

  // 内置提供商 ID 映射与自定义局域网端口识别
  assert.equal(arenaKindFromBuiltinProviderId("builtin-cursor"), "cursor");
  assert.equal(arenaKindFromBuiltinProviderId("builtin-devin"), "devin");
  assert.equal(arenaKindFromBuiltinProviderId("builtin-dia"), "dia");
  assert.equal(arenaKindFromBuiltinProviderId("builtin-official"), "official");

  const customPortRec = recognizeProvider({
    id: "builtin-cursor",
    baseUrl: "http://192.168.1.88:29876/v1",
    apiKey: "custom-non-prefix-token",
    models: ["claude-4.5-sonnet"]
  });
  assert.equal(customPortRec.isArena, true);
  assert.equal(customPortRec.arenaKind, "cursor");
});

test("流解析器保持官方计费契约不变，同时为估算模式独立提取 estimatedUsage", () => {
  const estRaw = {
    prompt_tokens: 512,
    completion_tokens: 128,
    total_tokens: 640,
    estimated: true,
    usage_source: "estimated"
  };
  // 官方口径严格返回 undefined，避免污染上下文窗口校准
  assert.equal(normalizeModelUsage(estRaw, "openai"), void 0);

  // 独立估算口径返回完整 Token 供界面带 ≈ 展示
  const est = normalizeEstimatedModelUsage(estRaw, "openai", void 0);
  assert.ok(est);
  assert.equal(est.input, 512);
  assert.equal(est.output, 128);
  assert.equal(est.total, 640);
  assert.equal(est.estimated, true);

  // SSE 流处理同时保留 usage=undefined 与 estimatedUsage
  const timers = { markActivity() {}, markFirstToken() {}, signal: null };
  const proc = createChatEventStreamProcessor(timers, () => {}, () => {});
  proc.append('data: {"choices":[{"delta":{"content":"你好"}}]}\n\n');
  proc.append(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: estRaw })}\n\n`);
  proc.append("data: [DONE]\n\n");
  proc.flush();
  const res = proc.result();
  assert.equal(res.message.content, "你好");
  assert.equal(res.usage, void 0);
  assert.equal(res.estimatedUsage?.total, 640);
});

test("多实例隔离（核心修复）：WorkBuddy / Cursor / Devin 3 个开放 API 实例并发时，绝不把其他实例消耗计入当前对话", () => {
  withTempArenaEnv(38426, ({ tpDir, baseUrl }) => {
    const now = Date.now();
    const startedAt = now - 15000;
    const cycleEnd = now + 15 * 86400e3;

    // 1) WorkBuddy 国内：3 个开放 API 的实例（wb1, wb2, wb3）
    for (const [uid, nick] of [["wb-1", "实例一号"], ["wb-2", "实例二号"], ["wb-3", "实例三号"]]) {
      writeJson(path.join(tpDir, "workbuddy", "accounts", `${uid}.json`), {
        uid, nickname: nick, realm: "cn", enabled: true, accessToken: `ck_${uid}`
      });
    }
    writeJson(path.join(tpDir, "API开关", "wb.json"), ["wb-1", "wb-2", "wb-3"]);
    writeJson(path.join(tpDir, "workbuddy", "quota-cache.json"), {
      "wb-1": { remain: 1000, size: 2000, updatedAt: startedAt - 5000, realm: "cn" },
      "wb-2": { remain: 5000, size: 5000, updatedAt: startedAt - 5000, realm: "cn" },
      "wb-3": { remain: 3000, size: 3000, updatedAt: startedAt - 5000, realm: "cn" }
    });

    const wbRuntime = {
      providerKey: "builtin-workbuddy-cn",
      providerName: "Arena · WorkBuddy 国内",
      baseUrl,
      apiKey: "sk-arena-wbcn-test",
      model: "WorkBuddy：claude-sonnet-4.5"
    };
    const wbReqId = "req-wb-turn-1";
    const wbTurnKey = quotaTurnKey(wbReqId, wbRuntime.model);
    const otherTurnKey = quotaTurnKey("req-other-session", wbRuntime.model);

    const wbBaseIns = localArenaInsight({ ...wbRuntime, requestId: wbReqId, startedAt }, true);
    const wbBase = buildCostMetrics(wbBaseIns, { model: wbRuntime.model, requestId: wbReqId, startedAt });

    // 本轮对话只在 wb-1 消耗了 12.5 积分；与此同时别的客户端在 wb-2 狂刷了 800 积分、在 wb-3 刷了 450 积分！
    writeJson(path.join(tpDir, "workbuddy", "quota-cache.json"), {
      "wb-1": { remain: 987.5, size: 2000, updatedAt: now - 1000, realm: "cn" },
      "wb-2": { remain: 4200, size: 5000, updatedAt: now - 1000, realm: "cn" },
      "wb-3": { remain: 2550, size: 3000, updatedAt: now - 1000, realm: "cn" }
    });
    appendStatsRecord(tpDir, {
      time: localTimeStr(startedAt + 1000),
      totalMs: 2500,
      ttfbMs: 420,
      status: 200,
      mode: "workbuddy-cn",
      scope: "workbuddy-cn",
      model: wbRuntime.model,
      quotaTurn: wbTurnKey,
      quotaInstance: turnInstanceDigest(wbTurnKey, "workbuddy", "wb-1"),
      inputTokens: 1200,
      outputTokens: 300,
      usageSource: "estimated",
      trace: ["[WorkBuddy] 选中 实例一号"]
    }, now);
    appendStatsRecord(tpDir, {
      time: localTimeStr(startedAt + 1500),
      totalMs: 4000,
      status: 200,
      mode: "workbuddy-cn",
      scope: "workbuddy-cn",
      model: wbRuntime.model,
      quotaTurn: otherTurnKey,
      quotaInstance: turnInstanceDigest(otherTurnKey, "workbuddy", "wb-2"),
      inputTokens: 50000,
      outputTokens: 12000,
      usageSource: "estimated",
      trace: ["[WorkBuddy] 选中 实例二号"]
    }, now);

    const wbNowIns = localArenaInsight({ ...wbRuntime, requestId: wbReqId, startedAt }, true);
    const wbNow = buildCostMetrics(wbNowIns, { model: wbRuntime.model, requestId: wbReqId, startedAt });
    const wbDiff = diffCostMetrics(wbBase, wbNow, { startedAt, final: true });

    assert.ok(wbDiff, "应当精确算出本轮在 wb-1 上的消耗");
    assert.equal(wbDiff.text, "12.5 积分");
    assert.equal(wbDiff.shared, false, "wb-1 经网关尾部核实无其他并发请求，不应打 ≈ 号");
    assert.ok(!wbDiff.rows.some((r) => /实例二号|实例三号|4200|2550/.test(r.join(" "))), "绝不能混入 wb-2 / wb-3 的消耗");

    // 即使在无 requestId 的旧路径下，也绝不汇总整个号池差值
    const legacyBase = buildCostMetrics(wbBaseIns, { model: wbRuntime.model });
    const legacyNow = buildCostMetrics(wbNowIns, { model: wbRuntime.model });
    assert.equal(diffCostMetrics(legacyBase, legacyNow, { startedAt, final: true }), null);

    // 2) Cursor：两个开放 API 账号（cur-1, cur-2），网关不写 quotaInstance，靠日志/成功计数定位单号
    writeJson(path.join(tpDir, "API开关", "cr.json"), ["cur-1", "cur-2"]);
    writeJson(path.join(tpDir, "cursor", "accounts.json"), {
      accounts: [
        { id: "cur-1", email: "alice@example.com", membership: "pro", enabled: true, plan_used: 500, plan_limit: 2000, cycle_end: cycleEnd, quota_at: startedAt - 5000, calls: 10, success: 10 },
        { id: "cur-2", email: "bob@example.com", membership: "pro", enabled: true, plan_used: 200, plan_limit: 2000, cycle_end: cycleEnd, quota_at: startedAt - 5000, calls: 20, success: 20 }
      ]
    });
    const curRuntime = {
      providerKey: "builtin-cursor",
      providerName: "Arena · Cursor",
      baseUrl,
      apiKey: "sk-arena-cur-test",
      model: "Cursor：claude-4.5-sonnet"
    };
    const curReqId = "req-cur-turn-1";
    const curTurnKey = quotaTurnKey(curReqId, curRuntime.model);
    const curBaseIns = localArenaInsight({ ...curRuntime, requestId: curReqId, startedAt }, true);
    const curBase = buildCostMetrics(curBaseIns, { model: curRuntime.model, requestId: curReqId, startedAt });

    // cur-1 花费 $0.08（500 -> 508 美分，success 10 -> 11），同时外部其它会话在 cur-2 花费 $3.00（200 -> 500 美分，success 20 -> 25）
    writeJson(path.join(tpDir, "cursor", "accounts.json"), {
      accounts: [
        { id: "cur-1", email: "alice@example.com", membership: "pro", enabled: true, plan_used: 508, plan_limit: 2000, cycle_end: cycleEnd, quota_at: now - 500, last_used: now - 1000, calls: 11, success: 11 },
        { id: "cur-2", email: "bob@example.com", membership: "pro", enabled: true, plan_used: 500, plan_limit: 2000, cycle_end: cycleEnd, quota_at: now - 500, last_used: now - 800, calls: 25, success: 25 }
      ]
    });
    const dayCompact = localDayStr(now).replace(/-/g, "");
    const timeOnly = localTimeStr(now - 1000).slice(11);
    fs.mkdirSync(path.join(tpDir, "cursor", "logs"), { recursive: true });
    fs.writeFileSync(
      path.join(tpDir, "cursor", "logs", `cursor-${dayCompact}.log`),
      `${timeOnly} [ok] 网关 /v1/chat/completions 模型 claude-4.5-sonnet → claude-4.5-sonnet · 200 · 1800ms · 账号 alice@example.com · 尝试 1\n`,
      "utf8"
    );
    appendStatsRecord(tpDir, {
      time: localTimeStr(now - 2800),
      totalMs: 1800,
      ttfbMs: 310,
      status: 200,
      mode: "cursor",
      scope: "cursor",
      model: curRuntime.model,
      quotaTurn: curTurnKey,
      inputTokens: 900,
      outputTokens: 220,
      usageSource: "estimated"
    }, now);

    const curNowIns = localArenaInsight({ ...curRuntime, requestId: curReqId, startedAt }, true);
    const curNow = buildCostMetrics(curNowIns, { model: curRuntime.model, requestId: curReqId, startedAt });
    const curDiff = diffCostMetrics(curBase, curNow, { startedAt, final: true });
    assert.ok(curDiff, "Cursor 应当识别单轮账号并算出套餐额度差");
    assert.equal(curDiff.text, "$0.08");
    assert.equal(curDiff.shared, false);
    assert.ok(!curDiff.rows.some((r) => /bo\*\*\*@example\.com/.test(r.join(" "))));

    // 同时验证网关估算 Token 回执恢复
    const curSummary = readArenaTurnSummary(curRuntime, curReqId, { startedAt });
    assert.ok(curSummary);
    assert.equal(curSummary.estTotal, 1120);
    assert.equal(curSummary.hasEstimatedTokens, true);

    // 3) Devin：每日/每周百分比，单账号唯一定位
    writeJson(path.join(tpDir, "API开关", "dv.json"), ["dv-1", "dv-2"]);
    writeJson(path.join(tpDir, "devin", "accounts.json"), {
      accounts: [
        { id: "dv-1", email: "dev1@example.com", plan: "Core", enabled: true, daily_remaining: 80, daily_reset: now + 3600e3, weekly_remaining: 90, weekly_reset: cycleEnd, quota_at: startedAt - 5000, success: 4 },
        { id: "dv-2", email: "dev2@example.com", plan: "Core", enabled: true, daily_remaining: 70, daily_reset: now + 3600e3, weekly_remaining: 85, weekly_reset: cycleEnd, quota_at: startedAt - 5000, success: 9 }
      ]
    });
    const dvRuntime = {
      providerKey: "builtin-devin",
      providerName: "Arena · Devin",
      baseUrl,
      apiKey: "sk-arena-dvn-test",
      model: "Devin：claude-opus-4-6"
    };
    const dvReqId = "req-dv-turn-1";
    const dvTurnKey = quotaTurnKey(dvReqId, dvRuntime.model);
    const dvBase = buildCostMetrics(localArenaInsight({ ...dvRuntime, requestId: dvReqId, startedAt }, true), { model: dvRuntime.model, requestId: dvReqId, startedAt });

    // 本轮 dv-1 每日剩余从 80% 降到 77.5%（success 4 -> 5），dv-2 保持不变
    writeJson(path.join(tpDir, "devin", "accounts.json"), {
      accounts: [
        { id: "dv-1", email: "dev1@example.com", plan: "Core", enabled: true, daily_remaining: 77.5, daily_reset: now + 3600e3, weekly_remaining: 89.5, weekly_reset: cycleEnd, quota_at: now - 400, last_used: now - 900, success: 5 },
        { id: "dv-2", email: "dev2@example.com", plan: "Core", enabled: true, daily_remaining: 70, daily_reset: now + 3600e3, weekly_remaining: 85, weekly_reset: cycleEnd, quota_at: startedAt - 5000, success: 9 }
      ]
    });
    appendStatsRecord(tpDir, {
      time: localTimeStr(now - 2200),
      totalMs: 1300,
      status: 200,
      mode: "devin",
      scope: "devin",
      model: dvRuntime.model,
      quotaTurn: dvTurnKey,
      inputTokens: 600,
      outputTokens: 150,
      usageSource: "estimated"
    }, now);

    const dvNowIns = localArenaInsight({ ...dvRuntime, requestId: dvReqId, startedAt }, true);
    const dvNow = buildCostMetrics(dvNowIns, { model: dvRuntime.model, requestId: dvReqId, startedAt });
    const dvDiff = diffCostMetrics(dvBase, dvNow, { startedAt, final: true });
    assert.ok(dvDiff);
    assert.equal(dvDiff.text, "额度 -2.5%（每日）");
    assert.equal(dvDiff.shared, false);

    // 额度胶囊（idle 与会话内）展示
    const curChip = buildQuotaChipView(curNowIns, { model: curRuntime.model, requestId: "" });
    assert.ok(curChip && curChip.kind === "limit");
    const dvChip = buildQuotaChipView(dvNowIns, { model: dvRuntime.model, requestId: dvReqId });
    assert.ok(dvChip && dvChip.rows.some((r) => r.label === "每日"));
  });
});

test("同实例并发折算：两个对话同时命中同一个实例时自动按本轮 Token 占比折算并标记 shared=true", () => {
  withTempArenaEnv(38427, ({ tpDir, baseUrl }) => {
    const now = Date.now();
    const startedAt = now - 12000;

    writeJson(path.join(tpDir, "workbuddy", "accounts", "wb-shared.json"), {
      uid: "wb-shared", nickname: "共享一号", realm: "cn", enabled: true, accessToken: "ck_shared"
    });
    writeJson(path.join(tpDir, "API开关", "wb.json"), ["wb-shared"]);
    writeJson(path.join(tpDir, "workbuddy", "quota-cache.json"), {
      "wb-shared": { remain: 1000, size: 1000, updatedAt: startedAt - 3000, realm: "cn" }
    });

    const runtime = {
      providerKey: "builtin-workbuddy-cn",
      providerName: "Arena · WorkBuddy 国内",
      baseUrl,
      apiKey: "sk-arena-wbcn-test",
      model: "WorkBuddy：claude-sonnet-4.5"
    };
    const reqA = "req-concurrent-A";
    const reqB = "req-concurrent-B";
    const turnA = quotaTurnKey(reqA, runtime.model);
    const turnB = quotaTurnKey(reqB, runtime.model);

    const baseA = buildCostMetrics(localArenaInsight({ ...runtime, requestId: reqA, startedAt }, true), { model: runtime.model, requestId: reqA, startedAt });

    // 同一时间段内：对话 A 用了 1000 tok，对话 B 在同一实例 wb-shared 用了 3000 tok；实例总积分从 1000 降到 960（共扣 40 积分）
    writeJson(path.join(tpDir, "workbuddy", "quota-cache.json"), {
      "wb-shared": { remain: 960, size: 1000, updatedAt: now - 500, realm: "cn" }
    });
    appendStatsRecord(tpDir, {
      time: localTimeStr(startedAt + 1000),
      totalMs: 2000,
      status: 200,
      mode: "workbuddy-cn",
      scope: "workbuddy-cn",
      model: runtime.model,
      quotaTurn: turnA,
      quotaInstance: turnInstanceDigest(turnA, "workbuddy", "wb-shared"),
      inputTokens: 800,
      outputTokens: 200,
      usageSource: "estimated",
      trace: ["[WorkBuddy] 选中 共享一号"]
    }, now);
    appendStatsRecord(tpDir, {
      time: localTimeStr(startedAt + 1200),
      totalMs: 3000,
      status: 200,
      mode: "workbuddy-cn",
      scope: "workbuddy-cn",
      model: runtime.model,
      quotaTurn: turnB,
      quotaInstance: turnInstanceDigest(turnB, "workbuddy", "wb-shared"),
      inputTokens: 2400,
      outputTokens: 600,
      usageSource: "estimated",
      trace: ["[WorkBuddy] 选中 共享一号"]
    }, now);

    const nowA = buildCostMetrics(localArenaInsight({ ...runtime, requestId: reqA, startedAt }, true), { model: runtime.model, requestId: reqA, startedAt });
    const diffA = diffCostMetrics(baseA, nowA, { startedAt, final: true });

    assert.ok(diffA);
    // 40 积分 * (1000 / (1000 + 3000)) = 10 积分
    assert.equal(diffA.text, "10 积分");
    assert.equal(diffA.shared, true, "同实例并发时必须标记 shared=true 以在界面显示 ≈");
    assert.ok(diffA.rows.some((r) => /按占比折算/.test(r.join(" "))), JSON.stringify(diffA.rows));
  });
});

test("Dia / 官方反代 / Kiro / 无状态模式（Sesame / Duck / 导入模型）额度胶囊与网关单轮回执恢复", () => {
  withTempArenaEnv(38428, ({ dataRoot, tpDir, baseUrl }) => {
    const now = Date.now();
    const startedAt = now - 10000;

    // Dia list-cache.json + 官方反代 official/config.json + 实例目录 instance-balance.json
    writeJson(path.join(tpDir, "dia", "list-cache.json"), {
      cloud: {
        items: [
          { id: "dia-1", name: "dia-acc-1", email: "dia1@example.com", enabled: true, lastCheckedAt: now - 1000, quota: { limitUnits: 1000, remainingUnits: 750, unit: "积分", periodEndsAt: now + 86400e3 } }
        ]
      }
    });
    const offInstDir = path.resolve(dataRoot, "数据", "实例", "OpenAI-Team").replace(/\\+$/, "");
    const offId = crypto.createHash("sha256").update(offInstDir.toUpperCase(), "utf8").digest("hex");
    writeJson(path.join(offInstDir, "instance-balance.json"), {
      unit: "pulse",
      pulsePercent: 85,
      refreshedAt: now + 3600e3,
      accountUsdRemaining: 42.5,
      accountUsdAllowance: 100,
      checkedAt: now - 1000
    });
    writeJson(path.join(tpDir, "official", "config.json"), {
      accountPoolEnabledIds: [offId]
    });

    const diaIns = localArenaInsight({ providerKey: "builtin-dia", baseUrl, apiKey: "sk-arena-dia-test", model: "Dia：claude-4.5-sonnet", requestId: "" }, true);
    const diaChip = buildQuotaChipView(diaIns, { model: "Dia：claude-4.5-sonnet", requestId: "" });
    assert.ok(diaChip && diaChip.label === "750 积分");

    const offIns = localArenaInsight({ providerKey: "builtin-official", baseUrl, apiKey: "sk-arena-off-test", model: "官方反代：gpt-5.4", requestId: "" }, true);
    const offChip = buildQuotaChipView(offIns, { model: "官方反代：gpt-5.4", requestId: "" });
    assert.ok(offChip && /85%/.test(offChip.label));

    // Kiro 网关在 gateway-stats 里写入单轮 creditsUsed 与估算 Token
    const kiroReq = "req-kiro-turn-1";
    const kiroModel = "Kiro：claude-sonnet-4.5";
    const kiroTurn = quotaTurnKey(kiroReq, kiroModel);
    appendStatsRecord(tpDir, {
      time: localTimeStr(startedAt + 500),
      totalMs: 1900,
      ttfbMs: 280,
      status: 200,
      mode: "kiro",
      scope: "kiro",
      model: kiroModel,
      quotaTurn: kiroTurn,
      inputTokens: 1500,
      outputTokens: 350,
      usageSource: "estimated",
      creditsUsed: 0.42
    }, now);

    const receipt = readArenaTurnReceipt(tpDir, kiroTurn, { startedAt });
    assert.ok(receipt);
    assert.equal(receipt.estTotal, 1850);
    assert.equal(receipt.credits, 0.42);
    assert.equal(receipt.creditSteps, 1);

    const repView = reportedCostView({ steps: 1, reportedSteps: 1, credits: receipt.credits, creditSteps: receipt.creditSteps }, "Arena · Kiro");
    assert.ok(repView);
    assert.equal(repView.text, "0.42 积分");

    // 无号池的无状态模式（如外部导入模型）不显示虚假的「暂无实例 / 由网关分配」
    const extIns = localArenaInsight({ providerKey: "builtin-external", providerName: "Arena · 导入模型", baseUrl, apiKey: "sk-arena-ext-test", model: "模型：deepseek-v3", requestId: "req-ext-1", allowUnrouted: true }, true);
    assert.equal(buildQuotaChipView(extIns, { model: "模型：deepseek-v3", requestId: "" }), null);
    assert.equal(buildQuotaChipView(extIns, { model: "模型：deepseek-v3", requestId: "req-ext-1" }), null);
  });
});

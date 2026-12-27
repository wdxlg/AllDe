// allde-quota-patch-20261215 / allde-ag-real-quota-20261216 / gemini-prefix-quota: 离线回归——Gemini 前缀模型与反重力共用额度 / 本轮消耗；反重力按「[反重力] 选中」的号求 5 小时 / 每周窗口差；读数没刷新时显示未知；GPT / Codex 不受影响。
// 用法：node --test scripts/test-ag-quota-cost.mjs（只用构造的数据，不读本机文件、不调接口）
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { buildQuotaChipView, buildCostMetrics, diffCostMetrics, costAwaitsQuotaRefresh, readArenaTurnReceipt, arenaGatewayQuotaView, quotaTurnKey } from "../recovered/shared/provider-insights.mjs";

const NOW = Date.now();
const START = NOW - 120e3;
const R5H = NOW + 3 * 3600e3, RWK = NOW + 4 * 86400e3;
function agMember(id, name, f5, fwk, { quotaAt, lastUsedAt } = {}) {
  return {
    id, name, tier: "pro", disabled: false, blocked: false, agy: true, apiOn: true,
    lastUsedAt: lastUsedAt ?? START - 600e3, quotaAt: quotaAt ?? START - 300e3, limits: {},
    groups: f5 === null ? [] : [
      { name: "Gemini Models", ids: ["gemini-3-pro"], buckets: [{ win: "5h", frac: f5, known: true, resetAt: R5H }, { win: "weekly", frac: fwk, known: true, resetAt: RWK }] },
      { name: "Claude and GPT models", ids: ["claude-sonnet-4-5"], buckets: [{ win: "5h", frac: 1, known: true, resetAt: R5H }, { win: "weekly", frac: 1, known: true, resetAt: RWK }] }
    ],
    models: { "gemini-3-pro": { pct: Math.round(f5 * 100), has: true, resetAt: R5H } }
  };
}
function agInsight(members, picks = {}, extra = {}) {
  return {
    recognition: { label: "模型助手" },
    usage: { rateLimits: { primaryUsedPct: 40, primaryWindowMin: 300, secondaryUsedPct: 10, secondaryWindowMin: 10080, at: NOW } },
    quota: {
      mode: "arena", arenaKind: "antigravity", arenaKindLabel: "反重力", arenaBaseKind: "antigravity",
      scopedPool: { kind: "antigravity", label: "反重力", type: "count", remain: 2, total: 2 }, pools: [{ kind: "antigravity", label: "反重力" }],
      lastPicks: picks, accountSets: { antigravity: { kind: "antigravity", label: "反重力", members }, gemini: { kind: "gemini", label: "Gemini", members: [{ id: "g1", name: "58***@gmail.com", usable: true, status: "" }] } },
      region: "", fetchedAt: NOW, ...extra
    }
  };
}
const AG_MODEL = "反重力：gemini-3-pro";
const pickA = (at) => ({ "antigravity": { mode: "Gemini", name: "58***@gmail.com", at }, "mode:反重力": { mode: "反重力", name: "aa***@gmail.com", at }, "mode:Gemini": { mode: "Gemini", name: "58***@gmail.com", at } });
const probe = (ins, model) => { const v = buildCostMetrics(ins, { model }); return { accountKey: "k", providerName: v.providerName, metrics: v.metrics, ag: v.ag || null, gemini: !!v.gemini, at: Date.now() }; };

function gemWebMember(id, name, rem5h, remWk, { quotaAt } = {}) {
  return {
    id, name, rawName: name, rawDisplay: name, disabled: false, apiOn: true, usable: true,
    exhausted: rem5h === 0 || remWk === 0, exUntil: 0, status: "",
    fiveHour: rem5h === null ? null : { remain: rem5h, used: 100 - rem5h, limit: 100, resetAt: R5H },
    weekly: remWk === null ? null : { remain: remWk, used: 100 - remWk, limit: 100, resetAt: RWK },
    quotaAt: quotaAt ?? NOW - 30e3, updatedAt: quotaAt ?? NOW - 30e3
  };
}

test("Gemini 前缀模型读取真实 Gemini 网页端 5 小时 / 每周额度（不混用反重力 CLI 额度）", () => {
  const ins = agInsight([agMember("A", "aa***@gmail.com", 0.1, 0.2)], pickA(NOW));
  ins.quota.accountSets.gemini = { kind: "gemini", label: "Gemini", members: [gemWebMember("g1", "58***@gmail.com", 84, 92)] };
  for (const model of ["Gemini：gemini-3-pro", "Gemini: gemini-3-pro", "gemini/gemini-3-pro", "gemini-web/gemini-3-pro", "反重力Gemini：gemini-3-pro", "antigravity-gemini/gemini-3-pro"]) {
    const v = buildQuotaChipView(ins, { model });
    assert.ok(v, model);
    assert.match(v.title, /^Gemini · 58\*\*\*@gmail\.com/, model + ": " + v.title);
    assert.equal(v.rows.find((r) => r.label === "5 小时")?.value, "剩余 84%", model);
    assert.equal(v.rows.find((r) => r.label === "每周")?.value, "剩余 92%", model);
  }
  const insAll = agInsight([agMember("A", "aa***@gmail.com", 0.1, 0.2)], pickA(NOW), { arenaKind: "all", arenaBaseKind: "all", scopedPool: null });
  insAll.quota.accountSets.gemini = { kind: "gemini", label: "Gemini", members: [gemWebMember("g1", "58***@gmail.com", 84, 92)] };
  const vAll = buildQuotaChipView(insAll, { model: "Gemini：gemini-3-pro" });
  assert.ok(vAll);
  assert.equal(vAll.rows.find((r) => r.label === "5 小时")?.value, "剩余 84%");
  const insNoGemQuota = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)], pickA(NOW));
  assert.equal(buildQuotaChipView(insNoGemQuota, { model: "Gemini：gemini-3-pro" }), null);
  const ins2 = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)], {}, { callerBudget: { name: "c", dailyLimit: 1000, dailyUsed: 10 } });
  const v2 = buildQuotaChipView(ins2, { model: "Gemini：gemini-3-pro" });
  assert.ok(v2 && /c/.test(v2.title));
});
test("Gemini 前缀模型按真实 Gemini 网页端读数参与本轮窗口对比（不读取反重力 agy 窗口）", () => {
  const insBase = agInsight([agMember("A", "aa***@gmail.com", 0, 0)], pickA(START - 10e3));
  insBase.quota.accountSets.gemini = { kind: "gemini", label: "Gemini", members: [gemWebMember("g1", "58***@gmail.com", 90, 99, { quotaAt: START - 5e3 })] };
  const b = buildCostMetrics(insBase, { model: "Gemini：gemini-3-pro", requestId: "req-gem-1", startedAt: START });
  assert.equal(b.arenaKind, "gemini");
  assert.ok(b.metrics.some((m) => m.label === "5 小时" && m.remain === 90), JSON.stringify(b.metrics));
  assert.ok(b.metrics.some((m) => m.label === "每周" && m.remain === 99), JSON.stringify(b.metrics));
});
test("反重力额度指示照常显示 5 小时 / 每周，按「[反重力] 选中」的号", () => {
  const ins = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9), agMember("B", "bb***@gmail.com", 0.3, 0.4)], pickA(NOW - 60e3));
  const v = buildQuotaChipView(ins, { model: AG_MODEL });
  assert.ok(v);
  assert.match(v.title, /aa\*\*\*@gmail\.com/);
  const labels = v.rows.map((r) => r.label);
  assert.ok(labels.includes("5 小时") && labels.includes("每周"), labels.join(","));
  assert.equal(v.rows.find((r) => r.label === "5 小时").value, "剩余 80%");
  // allde-ag-real-quota-20261216: 不再有「Gemini 剩余 x%」这一行（模型助手推出来的模型级百分比，不是上游单独的额度项）
  assert.ok(!labels.includes("Gemini"), labels.join(","));
  assert.deepEqual(labels, ["5 小时", "每周"]);
});
test("反重力：账号没有任何 agy usage 窗口时不显示额度（不显示 100% 占位）", () => {
  const m = agMember("A", "aa***@gmail.com", null, null);
  m.models = { "gemini-3-pro": { pct: 100, has: true, resetAt: 0 } };
  assert.equal(buildQuotaChipView(agInsight([m], pickA(NOW - 60e3)), { model: AG_MODEL }), null);
  // 窗口 Known=false（agy 没给剩余比例）也不显示
  const m2 = agMember("A", "aa***@gmail.com", 1, 1);
  for (const g of m2.groups) for (const b of g.buckets) b.known = false;
  assert.equal(buildQuotaChipView(agInsight([m2], pickA(NOW - 60e3)), { model: AG_MODEL }), null);
});
test("反重力：开始时窗口未使用（已用 0%）、首次使用后重置时间才定下，也能求差", () => {
  const b0 = agMember("A", "aa***@gmail.com", 1, 1);
  b0.groups[0].buckets[0].resetAt = START + 5 * 3600e3; b0.groups[0].buckets[1].resetAt = 0;
  const base = probe(agInsight([b0]), AG_MODEL);
  const m = agMember("A", "aa***@gmail.com", 0.9899, 0.99, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 });
  m.groups[0].buckets[0].resetAt = NOW + 5 * 3600e3 - 15e3; m.groups[0].buckets[1].resetAt = NOW + 7 * 86400e3;
  const now = probe(agInsight([m], pickA(START + 1e3)), AG_MODEL);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.ok(v);
  assert.equal(v.text, "额度 -1.01%（5 小时）");
});
test("反重力本轮消耗：只按选中号求差", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9), agMember("B", "bb***@gmail.com", 0.6, 0.7)]), AG_MODEL);
  const now = probe(agInsight([
    agMember("A", "aa***@gmail.com", 0.75, 0.88, { quotaAt: NOW - 5e3, lastUsedAt: NOW - 20e3 }),
    agMember("B", "bb***@gmail.com", 0.4, 0.5, { quotaAt: NOW - 5e3, lastUsedAt: NOW - 20e3 }) // 别的程序用了 B，不该算进来
  ], pickA(START + 1e3)), AG_MODEL);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), false);
  const v = diffCostMetrics(base, now, { startedAt: START });
  assert.ok(v);
  assert.equal(v.text, "额度 -5%（5 小时）");
  assert.equal(v.window, "5 小时窗口");
  assert.ok(v.rows.some((r) => r[0] === "每周窗口" && r[1] === "已用 10% → 12%"), JSON.stringify(v.rows));
  assert.ok(v.rows.some((r) => r[0] === "账号" && /aa\*\*\*/.test(r[1])));
  assert.ok(!v.rows.some((r) => /bb\*\*\*/.test(r.join(" "))));
});
test("反重力读数还没刷新：不显示（最后一次读取也不显示）", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)]), AG_MODEL);
  // 本轮用过（LastUsedUtc 在本轮内）但额度刷新时间还在使用之前
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: START - 300e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), true);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: false }), null);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: true }), null);
});
test("刷新了但读数没变：不显示（不估算）", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)]), AG_MODEL);
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), true);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: true }), null);
});
test("读数为空（账号库没读到 / 没有窗口）：不显示", () => {
  const empty = probe(agInsight([]), AG_MODEL);
  assert.equal(empty.metrics.length, 0);
  assert.equal(diffCostMetrics(empty, empty, { startedAt: START, final: true }), null);
  const nob = probe(agInsight([agMember("A", "aa***@gmail.com", null, null)]), AG_MODEL);
  const nob2 = probe(agInsight([agMember("A", "aa***@gmail.com", null, null, { quotaAt: NOW, lastUsedAt: NOW - 5e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(diffCostMetrics(nob, nob2, { startedAt: START, final: true }), null);
  // 账号集合整个缺失
  const ins = agInsight([]); delete ins.quota.accountSets;
  const nil = probe(ins, AG_MODEL);
  assert.equal(diffCostMetrics(nil, nil, { startedAt: START, final: true }), null);
});
test("开始时读数本身是旧的（上一轮用量未刷新）：不显示", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: START - 300e3, lastUsedAt: START - 30e3 })]), AG_MODEL);
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.7, 0.85, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: true }), null);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), true);
});
test("窗口已重置：不可比 → 看下一个窗口", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.1, 0.9)]), AG_MODEL);
  const m = agMember("A", "aa***@gmail.com", 1, 0.88, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 });
  m.groups[0].buckets[0].resetAt = R5H + 5 * 3600e3;
  const now = probe(agInsight([m], pickA(START + 1e3)), AG_MODEL);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.equal(v.text, "额度 -2%（每周）");
  assert.equal(v.window, "每周窗口");
});
test("GPT / Codex 照旧：x-codex-* 响应头读数仍参与求差", () => {
  const ins = (p) => ({
    recognition: { label: "模型助手" },
    usage: { rateLimits: { primaryUsedPct: p, primaryWindowMin: 300, primaryResetAt: R5H, secondaryUsedPct: 10, secondaryWindowMin: 10080, secondaryResetAt: RWK, at: Date.now() } },
    quota: { mode: "arena", arenaKind: "all", arenaBaseKind: "all", pools: [], lastPicks: {}, accountSets: {}, region: "", fetchedAt: NOW }
  });
  const b = probe(ins(40), "codex/gpt-5.5"), n = probe(ins(43), "codex/gpt-5.5");
  assert.ok(b.metrics.some((m) => m.id === "codex:primary"));
  assert.equal(n.ag, null);
  const v = diffCostMetrics(b, n, { startedAt: START });
  assert.equal(v.text, "3% 额度");
  const chip = buildQuotaChipView(ins(40), { model: "codex/gpt-5.5" });
  assert.ok(chip && chip.title === "Codex");
});
test("反重力：单轮小消耗按真实读数显示两位小数（实测 5 小时 0.9972 → 0.9967）", () => {
  const b0 = agMember("A", "aa***@gmail.com", 0.9972, 0.9993);
  const base = probe(agInsight([b0]), AG_MODEL);
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.9967, 0.9992, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 9e3 })], pickA(START + 1e3)), AG_MODEL);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.ok(v);
  assert.equal(v.text, "额度 -0.05%（5 小时）");
  assert.ok(v.rows.some((r) => r[0] === "每周窗口"), JSON.stringify(v.rows));
});
test("反重力：用过一点的窗口不显示成 100%（实测 0.9967 / 0.9992）", () => {
  const v = buildQuotaChipView(agInsight([agMember("A", "aa***@gmail.com", 0.9967, 0.9992)], pickA(NOW - 60e3)), { model: AG_MODEL });
  assert.equal(v.rows.find((r) => r.label === "5 小时").value, "剩余 99.67%");
  assert.equal(v.rows.find((r) => r.label === "每周").value, "剩余 99.92%");
  assert.equal(v.label, "99.67%");
  const full = buildQuotaChipView(agInsight([agMember("A", "aa***@gmail.com", 1, 1)], pickA(NOW - 60e3)), { model: AG_MODEL });
  assert.equal(full.rows[0].value, "剩余 100%");
});
test("Gemini 前缀 API：读取真实 Gemini 网页端额度（独立于反重力 CLI agy usage 额度）", () => {
  const gemMember = {
    id: "g1", name: "gg***@gmail.com", rawName: "gg***@gmail.com", rawDisplay: "gg@gmail.com",
    disabled: false, apiOn: true, usable: true, exhausted: false, exUntil: 0, status: "",
    fiveHour: { remain: 96, used: 4, limit: 100, resetAt: R5H },
    weekly: { remain: 99.57, used: 0.43, limit: 100, resetAt: RWK },
    quotaAt: NOW - 30e3, updatedAt: NOW - 30e3
  };
  // 反重力 CLI（agy usage）额度为 0%，但 Gemini 网页端剩余 96% / 99.57% — 绝不能混显示反重力 0%
  const ins = agInsight([agMember("A", "aa***@gmail.com", 0, 0)], pickA(NOW - 60e3));
  ins.quota.accountSets.gemini = { kind: "gemini", label: "Gemini", members: [gemMember] };
  for (const model of ["Gemini：gemini-2.5-pro", "gemini/gemini-2.5-pro", "gemini-web/gemini-2.5-flash", "反重力Gemini：gemini-2.5-pro"]) {
    const v = buildQuotaChipView(ins, { model });
    assert.ok(v, model);
    assert.equal(v.label, "96%", model);
    assert.ok(v.title.startsWith("Gemini"), v.title);
    assert.equal(v.rows.find((r) => r.label === "5 小时")?.value, "剩余 96%", model);
    assert.equal(v.rows.find((r) => r.label === "每周")?.value, "剩余 99.57%", model);
  }
  // 反重力前缀仍读反重力 CLI 额度（0% → 额度用完）
  const agView = buildQuotaChipView(ins, { model: AG_MODEL });
  assert.ok(agView);
  assert.notEqual(agView.label, "96%");
});
test("Gemini 前缀 API：真实百分比（0.4 已用=剩余 60%，0.02 已用=剩余 98%）与可选每日窗口正常展示", () => {
  const gemMember = {
    id: "g2", name: "qq***@gmail.com", rawName: "qq***@gmail.com", rawDisplay: "qqqq2283454603@gmail.com",
    disabled: false, apiOn: true, usable: true, exhausted: false, exUntil: 0, status: "",
    fiveHour: { remain: 60, used: 40, limit: 100, resetAt: R5H },
    daily: { remain: 75, used: 25, limit: 100, resetAt: NOW + 12 * 3600e3 },
    weekly: { remain: 98, used: 2, limit: 100, resetAt: RWK },
    quotaAt: NOW - 10e3, updatedAt: NOW - 10e3
  };
  const ins = agInsight([agMember("A", "qq***@gmail.com", 0, 0)], { "mode:Gemini": { mode: "Gemini", name: "qq***@gmail.com", at: NOW } });
  ins.quota.accountSets.gemini = { kind: "gemini", label: "Gemini", members: [gemMember] };
  const v = buildQuotaChipView(ins, { model: "Gemini：gemini-2.5-pro" });
  assert.ok(v);
  assert.equal(v.label, "60%");
  assert.equal(v.rows.find((r) => r.label === "5 小时")?.value, "剩余 60%");
  assert.equal(v.rows.find((r) => r.label === "每日")?.value, "剩余 75%");
  assert.equal(v.rows.find((r) => r.label === "每周")?.value, "剩余 98%");
});

test("网关实测消耗同步：非 GX 延迟复核（待复核 -> 确认 3.46 积分）、进行中多步累加、GX 0% 省额", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-gw-quota-sync-"));
  try {
    const statsDir = path.join(tmpDir, "gateway-stats");
    fs.mkdirSync(statsDir, { recursive: true });
    const now = new Date();
    const dayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const timeStr = `${dayKey} ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}:${String(now.getSeconds()).padStart(2, "0")}.000`;
    const fp = path.join(statsDir, `${dayKey}.jsonl`);
    const turnKey = quotaTurnKey("req-wb-1", "WorkBuddy：glm-5.4");
    const gxTurnKey = quotaTurnKey("req-gx-1", "GPT：gx/gpt-6.3-astra");

    // 1) 首步 pending 待复核 -> 必须返回 pending 视图且 costAwaitsQuotaRefresh=true
    const recPending = {
      id: "r1", time: timeStr, status: 200, mode: "workbuddy", model: "WorkBuddy：glm-5.4",
      totalMs: 1200, inputTokens: 1500, outputTokens: 300, quotaTurn: turnKey,
      servedAccount: "wb***1", quotaState: "pending", quotaText: "0 积分 · 待复核",
      quotaDetail: "WorkBuddy · wb***1 · 该渠道异步结算，已排程延迟复核真实扣费",
      quotaUnit: "积分", quotaAmount: 0, quotaApprox: false, quotaSaved: false
    };
    fs.writeFileSync(fp, JSON.stringify(recPending) + "\n", "utf8");
    const r1 = readArenaTurnReceipt(tmpDir, turnKey);
    assert.ok(r1?.turnQuota && r1.turnQuota.pending === 1);
    const v1 = arenaGatewayQuotaView(r1.turnQuota, "WorkBuddy");
    assert.equal(v1.text, "待复核…");
    assert.equal(v1.pending, true);
    assert.equal(costAwaitsQuotaRefresh({ arenaTurn: turnKey, metrics: [] }, { arenaTurn: turnKey, turnQuota: r1.turnQuota, metrics: [], instances: [] }, { retry: 2 }), true);

    // 2) 进行中多步：第 1 步确认 1.5 积分 + 第 2 步 pending 待复核 -> 显示「1.5 积分 · 待复核」
    const recStep1Done = { ...recPending, quotaState: "measured", quotaText: "1.5 积分", quotaAmount: 1.5, quotaDetail: "WorkBuddy · wb***1 · 消耗 1.5 积分 · 延迟结算复核" };
    const recStep2Pending = { ...recPending, id: "r2", quotaText: "0 积分 · 待复核" };
    fs.writeFileSync(fp, JSON.stringify(recStep1Done) + "\n" + JSON.stringify(recStep2Pending) + "\n", "utf8");
    const r2 = readArenaTurnReceipt(tmpDir, turnKey);
    const v2 = arenaGatewayQuotaView(r2.turnQuota, "WorkBuddy");
    assert.equal(v2.text, "1.5 积分 · 待复核");
    assert.equal(v2.pending, true);
    assert.equal(costAwaitsQuotaRefresh({ arenaTurn: turnKey, metrics: [] }, { arenaTurn: turnKey, turnQuota: r2.turnQuota, metrics: [], instances: [] }, { retry: 4 }), true);

    // 3) 两步全部确认（1.5 + 1.96 = 3.46 积分）-> 定稿同步「3.46 积分」，不再等待刷新
    const recStep2Done = { ...recStep2Pending, quotaState: "measured", quotaText: "1.96 积分", quotaAmount: 1.96, quotaDetail: "WorkBuddy · wb***1 · 消耗 1.96 积分 · 延迟结算复核" };
    const recGxSaved = {
      id: "r3", time: timeStr, status: 200, mode: "chatgpt2api", model: "GPT：gx/gpt-6.3-astra",
      totalMs: 2500, inputTokens: 8000, outputTokens: 200, quotaTurn: gxTurnKey,
      servedAccount: "al***@x.com", quotaState: "measured", quotaText: "0% · 省额",
      quotaDetail: "GPT · al***@x.com · 5 小时已用 40% → 40% · GX 省额生效",
      quotaUnit: "%", quotaAmount: 0, quotaApprox: false, quotaSaved: true
    };
    fs.writeFileSync(fp, [recStep1Done, recStep2Done, recGxSaved].map((x) => JSON.stringify(x)).join("\n") + "\n", "utf8");
    const r3 = readArenaTurnReceipt(tmpDir, turnKey);
    const v3 = arenaGatewayQuotaView(r3.turnQuota, "WorkBuddy");
    assert.equal(v3.text, "3.46 积分");
    assert.equal(v3.pending, false);
    assert.equal(v3.confirmed, true);
    assert.equal(costAwaitsQuotaRefresh({ arenaTurn: turnKey, metrics: [] }, { arenaTurn: turnKey, turnQuota: r3.turnQuota, metrics: [], instances: [] }, { retry: 0 }), false);
    // diffCostMetrics 走 arenaTurnDiff 优先采用网关确认值
    const d3 = diffCostMetrics({ arenaTurn: turnKey, arenaKind: "workbuddy", metrics: [] }, { arenaTurn: turnKey, arenaKind: "workbuddy", providerName: "WorkBuddy", turnQuota: r3.turnQuota, metrics: [], instances: [] });
    assert.equal(d3?.text, "3.46 积分");
    assert.equal(d3?.pending, false);

    // 4) GX 0% · 省额直接确认显示
    const rGx = readArenaTurnReceipt(tmpDir, gxTurnKey);
    const vGx = arenaGatewayQuotaView(rGx.turnQuota, "GPT");
    assert.equal(vGx.text, "0% · 省额");
    assert.equal(vGx.pending, false);
    assert.equal(vGx.savedZero, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

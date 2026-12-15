// allde-quota-patch-20261215: 离线回归——Gemini 网页版不显示额度 / 本轮消耗；反重力按「[反重力] 选中」的号求 5 小时 / 每周窗口差；读数没刷新时显示未知；GPT / Codex 不受影响。
// 用法：node --test scripts/test-ag-quota-cost.mjs（只用构造的数据，不读本机文件、不调接口）
import test from "node:test";
import assert from "node:assert/strict";
import { buildQuotaChipView, buildCostMetrics, diffCostMetrics, costAwaitsQuotaRefresh } from "../recovered/shared/provider-insights.mjs";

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

test("Gemini 网页版（共用反重力密钥）不显示额度 / 窗口", () => {
  const ins = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)], pickA(NOW));
  for (const model of ["Gemini：gemini-3-pro", "Gemini: gemini-3-pro", "gemini-web/gemini-3-pro"]) {
    assert.equal(buildQuotaChipView(ins, { model }), null, model);
  }
  // 调用方预算也不显示（模型前缀优先）
  const ins2 = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)], {}, { callerBudget: { name: "c", dailyLimit: 1000, dailyUsed: 10 } });
  assert.equal(buildQuotaChipView(ins2, { model: "Gemini：gemini-3-pro" }), null);
});
test("Gemini 网页版没有本轮消耗读数", () => {
  const b = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)]), "Gemini：gemini-3-pro");
  const n = probe(agInsight([agMember("A", "aa***@gmail.com", 0.5, 0.5, { quotaAt: NOW, lastUsedAt: NOW - 5e3 })], pickA(NOW - 60e3)), "Gemini：gemini-3-pro");
  assert.equal(b.metrics.length, 0);
  assert.equal(n.gemini, true);
  assert.equal(diffCostMetrics(b, n, { startedAt: START, final: true }), null);
  assert.equal(costAwaitsQuotaRefresh(b, n, { startedAt: START }), false);
});
test("反重力额度指示照常显示 5 小时 / 每周，按「[反重力] 选中」的号", () => {
  const ins = agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9), agMember("B", "bb***@gmail.com", 0.3, 0.4)], pickA(NOW - 60e3));
  const v = buildQuotaChipView(ins, { model: AG_MODEL });
  assert.ok(v);
  assert.match(v.title, /aa\*\*\*@gmail\.com/);
  const labels = v.rows.map((r) => r.label);
  assert.ok(labels.includes("5 小时") && labels.includes("每周"), labels.join(","));
  assert.equal(v.rows.find((r) => r.label === "5 小时").value, "剩余 80%");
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
  assert.equal(v.text, "5% 额度");
  assert.equal(v.window, "5 小时窗口");
  assert.ok(v.rows.some((r) => r[0] === "每周窗口" && r[1] === "已用 10% → 12%"), JSON.stringify(v.rows));
  assert.ok(v.rows.some((r) => r[0] === "账号" && /aa\*\*\*/.test(r[1])));
  assert.ok(!v.rows.some((r) => /bb\*\*\*/.test(r.join(" "))));
});
test("反重力读数还没刷新：先不显示，最后一次读取显示未知", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)]), AG_MODEL);
  // 本轮用过（LastUsedUtc 在本轮内）但额度刷新时间还在使用之前
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: START - 300e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), true);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: false }), null);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.equal(v.text, "额度消耗未知");
  assert.match(v.rows[0][1], /还没刷新/);
});
test("刷新了但读数没变：未知（不估算）", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9)]), AG_MODEL);
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  assert.equal(costAwaitsQuotaRefresh(base, now, { startedAt: START }), true);
  assert.equal(diffCostMetrics(base, now, { startedAt: START, final: true }).text, "额度消耗未知");
});
test("读数为空（账号库没读到 / 没有窗口）：未知", () => {
  const empty = probe(agInsight([]), AG_MODEL);
  assert.equal(empty.metrics.length, 0);
  const v = diffCostMetrics(empty, empty, { startedAt: START, final: true });
  assert.equal(v.text, "额度消耗未知");
  const nob = probe(agInsight([agMember("A", "aa***@gmail.com", null, null)]), AG_MODEL);
  const nob2 = probe(agInsight([agMember("A", "aa***@gmail.com", null, null, { quotaAt: NOW, lastUsedAt: NOW - 5e3 })], pickA(START + 1e3)), AG_MODEL);
  const v2 = diffCostMetrics(nob, nob2, { startedAt: START, final: true });
  assert.equal(v2.text, "额度消耗未知");
  assert.match(v2.rows[0][1], /没有这个模型/);
  // 账号集合整个缺失
  const ins = agInsight([]); delete ins.quota.accountSets;
  const nil = probe(ins, AG_MODEL);
  assert.equal(diffCostMetrics(nil, nil, { startedAt: START, final: true }).text, "额度消耗未知");
});
test("开始时读数本身是旧的（上一轮用量未刷新）：未知", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.8, 0.9, { quotaAt: START - 300e3, lastUsedAt: START - 30e3 })]), AG_MODEL);
  const now = probe(agInsight([agMember("A", "aa***@gmail.com", 0.7, 0.85, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 })], pickA(START + 1e3)), AG_MODEL);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.equal(v.text, "额度消耗未知");
  assert.match(v.rows[0][1], /开始时/);
});
test("窗口已重置：不可比 → 看下一个窗口", () => {
  const base = probe(agInsight([agMember("A", "aa***@gmail.com", 0.1, 0.9)]), AG_MODEL);
  const m = agMember("A", "aa***@gmail.com", 1, 0.88, { quotaAt: NOW - 2e3, lastUsedAt: NOW - 10e3 });
  m.groups[0].buckets[0].resetAt = R5H + 5 * 3600e3;
  const now = probe(agInsight([m], pickA(START + 1e3)), AG_MODEL);
  const v = diffCostMetrics(base, now, { startedAt: START, final: true });
  assert.equal(v.text, "2% 额度");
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

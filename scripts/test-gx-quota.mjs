// allde-gx-quota-20261215: 离线回归——GPT 模式 gx/ 前缀模型（gx/、gx:、gx：、gx-，可带 GPT：前缀）按 Codex 显示额度（5 小时 / 每周）并按同一数据源求本轮消耗；
//   没有上游读数时显示「用量未同步」/ 不给消耗，不估算；codex/、dot/、网页模型、反重力、Gemini 不受影响。
// 用法：node --test scripts/test-gx-quota.mjs（只用构造的数据，不读本机文件、不调接口）
import test from "node:test";
import assert from "node:assert/strict";
import { buildQuotaChipView, buildCostMetrics, diffCostMetrics } from "../recovered/shared/provider-insights.mjs";

const NOW = Date.now();
const START = NOW - 120e3;
const R5H = NOW + 3 * 3600e3, RWK = NOW + 4 * 86400e3;
function gptMember(id, name, used5, usedWk, { plan = "plus", at = NOW - 60e3 } = {}) {
  return {
    id, name, plan, effPlan: plan, rank: plan === "free" ? 1 : 3, source: "codex", hasRefresh: true, tone: "ok", blocked: false, cooling: false, features: {},
    codexWin: used5 === null ? undefined : { id: "fp" + id, at, wins: [
      { kind: "primary", label: "5 小时", used: used5, windowMin: 300, resetAt: R5H },
      { kind: "secondary", label: "每周", used: usedWk, windowMin: 10080, resetAt: RWK }
    ] }
  };
}
function pool(members) { return { id: "chatgpt2api", kind: "chatgpt2api", type: "accounts", label: "GPT2API", unit: "号", remain: members.length, total: members.length, members }; }
// key：all = 总密钥（按模型前缀找号池）；gpt = GPT 分类密钥（scopedPool）
function gptInsight(members, key = "all") {
  const p = pool(members);
  const quota = key === "gpt"
    ? { mode: "arena", arenaKind: "chatgpt2api", arenaKindLabel: "GPT", arenaBaseKind: "chatgpt2api", scopedPool: p, pools: [p], lastPicks: {}, accountSets: {}, region: "", fetchedAt: NOW }
    : { mode: "arena", arenaKind: "all", arenaBaseKind: "all", pools: [p], lastPicks: {}, accountSets: {}, region: "", fetchedAt: NOW };
  return { recognition: { label: "模型助手" }, usage: {}, quota };
}
const probe = (ins, model) => { const v = buildCostMetrics(ins, { model }); return { providerName: v.providerName, metrics: v.metrics, ag: v.ag || null, gemini: !!v.gemini }; };
const strip = (v) => { if (!v) return v; const { model, ...rest } = v; return rest; };
const GX_FORMS = ["gx/gpt-5.5", "GX/gpt-5.5", "gx:gpt-5.5", "GX：gpt-5.5", "gx：gpt-5.5", "gx-gpt-5.5"];

test("总密钥：GPT：gx/… 各种写法的额度胶囊与 GPT：codex/… 完全一致（Codex 5 小时 / 每周）", () => {
  const ins = gptInsight([gptMember("A", "aa***@x.com", 40, 10)]);
  const ref = buildQuotaChipView(ins, { model: "GPT：codex/gpt-5.5" });
  assert.ok(ref && /Codex/.test(ref.title), JSON.stringify(ref));
  for (const f of GX_FORMS) {
    // 总密钥下不带 GPT：前缀时只认 gx/、gx:、gx：（gx- 太泛，只在已确定是 GPT 号池时认）
    for (const model of ["GPT：" + f, "GPT:" + f, ...(/^gx-/i.test(f) ? [] : [f])]) {
      const v = buildQuotaChipView(ins, { model });
      assert.deepEqual(strip(v), strip(ref), model);
    }
  }
  const labels = ref.rows.map((r) => r.label).join(",");
  assert.ok(/5 小时/.test(labels) && /每周/.test(labels), labels);
});

test("GPT 分类密钥：gx/… 与 codex/… 一致", () => {
  const ins = gptInsight([gptMember("A", "aa***@x.com", 40, 10), gptMember("B", "bb***@x.com", 70, 20)], "gpt");
  const ref = buildQuotaChipView(ins, { model: "codex/gpt-5.5" });
  assert.ok(ref && /Codex/.test(ref.title));
  for (const f of GX_FORMS) assert.deepEqual(strip(buildQuotaChipView(ins, { model: f })), strip(ref), f);
});

test("本轮消耗：gx/ 用同一份 codex_rate_limits 读数求差（5 小时 40% → 43% = 3% 额度）", () => {
  for (const key of ["all", "gpt"]) {
    for (const f of GX_FORMS) {
      const model = key === "all" ? "GPT：" + f : f;
      const b = probe(gptInsight([gptMember("A", "aa***@x.com", 40, 10, { at: START - 60e3 })], key), model);
      const n = probe(gptInsight([gptMember("A", "aa***@x.com", 43, 10.5, { at: NOW })], key), model);
      assert.ok(b.metrics.some((m) => /^gpt:fpA:/.test(m.id)), model + " " + JSON.stringify(b.metrics));
      const v = diffCostMetrics(b, n, { startedAt: START });
      assert.equal(v && v.text, "3% 额度", model);
      const rb = probe(gptInsight([gptMember("A", "aa***@x.com", 40, 10, { at: START - 60e3 })], key), key === "all" ? "GPT：codex/gpt-5.5" : "codex/gpt-5.5");
      assert.deepEqual(b.metrics, rb.metrics, model + " 与 codex/ 读数一致");
    }
  }
});

test("只用真实读数：读数没变 → 不显示消耗；号池没有用量窗口 → 胶囊「用量未同步」、无读数", () => {
  const b = probe(gptInsight([gptMember("A", "aa***@x.com", 40, 10)]), "GPT：gx/gpt-5.5");
  const n = probe(gptInsight([gptMember("A", "aa***@x.com", 40, 10)]), "GPT：gx/gpt-5.5");
  assert.equal(diffCostMetrics(b, n, { startedAt: START, final: true }), null);
  const ins = gptInsight([gptMember("A", "aa***@x.com", null, null)]);
  const chip = buildQuotaChipView(ins, { model: "GPT：gx/gpt-5.5" });
  assert.ok(chip && chip.label === "用量未同步", JSON.stringify(chip));
  assert.equal(probe(ins, "GPT：gx/gpt-5.5").metrics.length, 0);
});

test("不误伤：不带 gx 前缀的网页模型仍是网页视图；名字里带 gx 但不是前缀的不算", () => {
  const ins = gptInsight([gptMember("A", "aa***@x.com", 40, 10)]);
  const codex = strip(buildQuotaChipView(ins, { model: "GPT：codex/gpt-5.5" }));
  for (const model of ["GPT：gpt-5.5", "GPT：gpt-gx-5", "GPT：gxl/gpt-5"]) {
    assert.notDeepEqual(strip(buildQuotaChipView(ins, { model })), codex, model);
    assert.equal(probe(ins, model).metrics.filter((m) => /^gpt:/.test(m.id)).length, 0, model);
  }
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";

globalThis._VSCODE_NLS_MESSAGES = new Proxy([], {
  get: (_t, prop) => (typeof prop === "string" && /^\d+$/.test(prop) ? `nls-${prop}` : undefined)
});

const { ChatModelConfigurationStore: WbStore } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2052.mjs");
const { ChatModelConfigurationStore: SessStore } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2046.mjs");
const { Emitter } = await import("../recovered/esm/027-workbench.desktop.main.js/module-0017.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function createMockStorage() {
  const map = new Map();
  return {
    data: map,
    get: (k) => map.get(k),
    store: (k, v) => { map.set(k, String(v)); },
    remove: (k) => { map.delete(k); }
  };
}

function createTierLms(schemasByModel = {}) {
  const onChange = new Emitter();
  const schemas = new Map(Object.entries(schemasByModel));
  const globals = new Map();
  const writes = [];
  return {
    onChange,
    schemas,
    globals,
    writes,
    onDidChangeLanguageModels: onChange.event,
    lookupLanguageModel: (id) => schemas.has(id) ? { id, configurationSchema: schemas.get(id) } : undefined,
    getModelConfiguration: (id) => globals.get(id),
    setModelConfiguration: async (id, values) => {
      const next = { ...(globals.get(id) || {}), ...values };
      globals.set(id, next);
      writes.push({ id, values: { ...values } });
      onChange.fire();
    }
  };
}

for (const [label, StoreClass] of [
  ["027-workbench", WbStore],
  ["018-sessions", SessStore]
]) {
  test(`${label} ChatModelConfigurationStore: restored model in new chat (e.g. codex/gpt) stays editable alongside other models (e.g. gx/gpt)`, async () => {
    const codexId = "allde/managed-gpt::GPT%EF%BC%9Acodex%2Fgpt-6.3-astra";
    const gxId = "allde/managed-gpt::GPT%EF%BC%9Agx%2Fgpt-6.3-astra";
    const tierSchema = {
      properties: {
        reasoningEffort: {
          type: "string",
          group: "navigation",
          enum: ["t:low", "t:medium", "t:high", "t:xhigh", "t:max", "t:ultra", "t:persistent"],
          enumItemLabels: ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"],
          default: "t:low"
        }
      }
    };
    const storage = createMockStorage();
    const lms = createTierLms({ [codexId]: tierSchema, [gxId]: tierSchema });
    const draftHolder = { kind: "empty-draft" };
    let scoped = false;

    const store = new StoreClass(
      () => "chat.modelConfiguration.panel",
      lms,
      storage,
      () => draftHolder,
      () => scoped
    );

    // Reproduce exact bug: empty chat restores persisted draft state for codexgpt into sessionOnly
    store.restoreModelConfiguration(codexId, { reasoningEffort: "t:low" });
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:low");

    // User clicks "high" on codexgpt while in unstarted chat (scoped === false)
    let changeEvents = 0;
    const sub = store.onDidChange((id) => { if (id === codexId) changeEvents++; });
    await store.setModelConfiguration(codexId, { reasoningEffort: "t:high" });
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:high", "codexgpt must NOT remain stuck at restored t:low");
    assert.ok(changeEvents >= 1, "onDidChange must fire for codexgpt");

    // Switching to gxgpt and back to codexgpt preserves both independently
    await store.setModelConfiguration(gxId, { reasoningEffort: "t:xhigh" });
    assert.equal(store.getModelConfiguration(gxId)?.reasoningEffort, "t:xhigh");
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:high");

    // Restoring codexgpt again to t:low when _overrides already holds t:high, then clicking t:high again must still unshadow & fire
    store.restoreModelConfiguration(codexId, { reasoningEffort: "t:low" });
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:low");
    const beforeFire = changeEvents;
    await store.setModelConfiguration(codexId, { reasoningEffort: "t:high" });
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:high");
    assert.ok(changeEvents > beforeFire, "clearing sessionOnly shadow must fire onDidChange even if _overrides already had t:high");

    // Schema upgrade (e.g. old bare "high" in storage vs new "t:high" tier enum) filters stale values cleanly
    storage.store("chat.modelConfiguration.panel", JSON.stringify({ [codexId]: { reasoningEffort: "legacy-invalid" } }));
    store.clear();
    assert.equal(store.getModelConfiguration(codexId)?.reasoningEffort, "t:low", "stale non-enum value in storage must fall back to schema default");

    // Scoped session with null holder still allows adjusting effort without silently dropping clicks
    const orphanStore = new StoreClass(() => "chat.modelConfiguration.panel", lms, storage, () => undefined, () => true);
    await orphanStore.setModelConfiguration(codexId, { reasoningEffort: "t:max" });
    assert.equal(orphanStore.getModelConfiguration(codexId)?.reasoningEffort, "t:max");

    sub.dispose();
    orphanStore.dispose();
    store.dispose();
    lms.onChange.dispose();
  });
}

test("ocCapFromCard parses Codex supported_reasoning_levels, reasoning.efforts, and empty-effort reasoning models", () => {
  const m0161 = read("recovered/esm/000-extension.js/module-0161.mjs");
  const start = m0161.indexOf("function ocCapFromCard(");
  const end = m0161.indexOf("\nfunction ocParseGenericCaps(", start);
  assert.ok(start > 0 && end > start);

  const sandbox = {
    OC_EFFORT_ORDER: ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"],
    ocParamItemsFromDeclared: () => []
  };
  vm.runInNewContext(m0161.slice(start, end) + "\nthis.ocCapFromCard = ocCapFromCard;", sandbox);
  const { ocCapFromCard } = sandbox;

  // 1. Codex / OpenAI format with object items in supported_reasoning_levels
  const codexCap = ocCapFromCard({
    id: "gpt-5.3-codex",
    supported_reasoning_levels: [
      { effort: "low", description: "Fast" },
      { effort: "medium", description: "Balanced" },
      { effort: "high", description: "Deep" },
      { effort: "xhigh", description: "Max" }
    ],
    default_reasoning_level: "medium"
  }, "codex /models");
  assert.equal(codexCap.reasoning, true);
  assert.deepEqual(Array.from(codexCap.tiers, (t) => t.value), ["low", "medium", "high", "xhigh"]);
  assert.equal(codexCap.defaultTier, "medium");

  // 2. reasoning object without supported_efforts falls through to supported_reasoning_levels / arena_efforts
  const fallthroughCap = ocCapFromCard({
    id: "codex/gpt-6.3-astra",
    reasoning: { supported: true },
    arena_efforts: ["low", "medium", "high", "persistent"],
    arena_default_effort: "high"
  }, "arena /v1/models");
  assert.equal(fallthroughCap.reasoning, true);
  assert.deepEqual(Array.from(fallthroughCap.tiers, (t) => t.value), ["low", "medium", "high", "persistent"]);
  assert.equal(fallthroughCap.defaultTier, "high");

  // 3. WorkBuddy-style reasoning:{supported:true, supported_efforts:[]} gets adjustable fallback tiers instead of 0 tiers
  const wbCap = ocCapFromCard({
    id: "WorkBuddy：max-model",
    reasoning: { supported: true, mandatory: true, supported_efforts: [] }
  }, "arena /v1/models");
  assert.equal(wbCap.reasoning, true);
  assert.equal(wbCap.effortsInferred, true);
  assert.deepEqual(Array.from(wbCap.tiers, (t) => t.value), ["low", "medium", "high"]);

  // 4. Devin-style reasoning:{supported:true, mandatory:false, supported_efforts:[]} gets off + adjustable tiers instead of off-only
  const devinCap = ocCapFromCard({
    id: "Devin：swe-1-6-slow",
    reasoning: { supported: true, mandatory: false, supported_efforts: [] }
  }, "arena /v1/models");
  assert.equal(devinCap.reasoning, true);
  assert.equal(devinCap.effortsInferred, true);
  assert.deepEqual(Array.from(devinCap.tiers, (t) => `${t.label}=${t.value}`), ["off=none", "low=low", "medium=medium", "high=high"]);
});

test("module-0171 honors defaultTier, repairs empty/off-only official reasoning, resolves bare & prefixed tiers, and includes codex in groups", () => {
  const m0171 = read("recovered/esm/000-extension.js/module-0171.mjs");

  const extractFn = (name, nextMarker) => {
    const s = m0171.indexOf(name);
    const e = m0171.indexOf(nextMarker, s);
    assert.ok(s > 0 && e > s, `missing ${name}`);
    return m0171.slice(s, e);
  };

  const snippet = [
    'const OC_TIER_PREFIX = "t:";',
    'const REASONING_EFFORTS = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];',
    'const codexReasoningEfforts = (effs) => (effs || []).filter((e) => e !== "ultra");',
    'const stringValue = (v) => typeof v === "string" ? v.trim() : "";',
    'const ocCleanExtraOptions = () => [];',
    'const ocNormalizeParamGroups = () => [];',
    extractFn("function ocApplyManagedModelMeta(", "\nvar OC_TIER_PREFIX"),
    extractFn("function ocCleanTiers(", "\nfunction ocParseExtraBody("),
    extractFn("function ocApplyTierSelection(", "\nfunction ocApplyExtraSelection("),
    extractFn("function ocGroupLevelOf(", "\nfunction ocGroupLevelLabel("),
    'const OC_GROUP_EFFORT_ORDER = ["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];',
    extractFn("function ocGroupBaseTiers(", "\n// 成员的单独设置"),
    extractFn("function ocGroupMemberProfile(", "\nfunction ocGroupNoEffortAs("),
    "this.api = { ocApplyManagedModelMeta, ocApplyTierSelection, ocGroupBaseTiers, ocGroupMemberProfile };"
  ].join("\n");

  const sandbox = {};
  vm.runInNewContext(snippet, sandbox);
  const { ocApplyManagedModelMeta, ocApplyTierSelection, ocGroupBaseTiers, ocGroupMemberProfile } = sandbox.api;

  // 1. Honors official.defaultTier ("standard" instead of first tier "xhigh")
  const gptThink = ocApplyManagedModelMeta({ model: "GPT：gpt-6-thinking" }, {
    reasoning: true,
    auto: true,
    tiers: [{ label: "xhigh", value: "xhigh" }, { label: "standard", value: "standard" }],
    official: { reasoning: true, defaultTier: "standard" }
  });
  assert.equal(gptThink.reasoningDefaultTier, "standard");
  assert.equal(gptThink.reasoningEffort, "standard");

  // 2. Repairs legacy saved WorkBuddy meta (official.reasoning=true, tiers=[]) immediately
  const wbFixed = ocApplyManagedModelMeta({ model: "WorkBuddy：max-model" }, {
    auto: true,
    official: { reasoning: true, mandatory: true, tiers: [] }
  });
  assert.ok(!wbFixed.reasoningOff);
  assert.deepEqual(Array.from(wbFixed.reasoningTiers, (t) => t.value), ["low", "medium", "high"]);

  // 3. Repairs legacy saved Devin meta (only [{label:"off",value:"none"}]) immediately
  const devinFixed = ocApplyManagedModelMeta({ model: "Devin：swe-1-6-slow" }, {
    reasoning: true,
    auto: true,
    tiers: [{ label: "off", value: "none" }],
    official: { reasoning: true, mandatory: false, off: true, tiers: [{ label: "off", value: "none" }] }
  });
  assert.deepEqual(Array.from(devinFixed.reasoningTiers, (t) => t.value), ["none", "low", "medium", "high"]);

  // 4. ocApplyTierSelection resolves t:high, bare high, and disabled/off
  const codexBase = ocApplyManagedModelMeta({ model: "GPT：codex/gpt-6.3-astra" }, {
    reasoning: true,
    auto: true,
    tiers: [
      { label: "low", value: "low" },
      { label: "medium", value: "medium" },
      { label: "high", value: "high" },
      { label: "persistent", value: "persistent" }
    ],
    official: { reasoning: true, defaultTier: "low" }
  });
  assert.equal(ocApplyTierSelection(codexBase, { reasoningEffort: "t:high" }, {}).reasoningEffort, "high");
  assert.equal(ocApplyTierSelection(codexBase, { reasoningEffort: "high" }, {}).reasoningEffort, "high");
  assert.equal(ocApplyTierSelection(codexBase, { reasoningEffort: "persistent" }, {}).reasoningEffort, "persistent");
  assert.equal(ocApplyTierSelection(codexBase, { reasoningEffort: "disabled" }, {}).thinking, "disabled");

  // 5. Codex members contribute efforts to model groups
  const codexCfg = { codex: true, reasoningEfforts: ["low", "medium", "high", "ultra"] };
  assert.deepEqual(Array.from(ocGroupBaseTiers(codexCfg), (t) => t.value), ["low", "medium", "high"]);
  const profile = ocGroupMemberProfile({}, {}, codexCfg);
  assert.equal(profile.hasEfforts, true);
  assert.deepEqual(Array.from(profile.levels.keys()), ["low", "medium", "high"]);
});

test("Static invariants: ModelPickerWidget refreshes live schema, module-0177 never leaks raw t:, collab-agent-engine forwards modelConfig", () => {
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2192.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2167.mjs"
  ]) {
    const src = read(rel);
    assert.ok(!src.includes("if (!m || m.metadata?.configurationSchema)"), `${rel} must always refresh stale/empty configurationSchema from liveMeta`);
  }

  const m0177 = read("recovered/esm/000-extension.js/module-0177.mjs");
  assert.ok(!m0177.includes("surfaceTurn?.modelConfig?.reasoningEffort || effectiveRuntimeModel.reasoningEffort"), "module-0177 must not overwrite resolved reasoningEffort with raw t: tier token");

  const cae = read("recovered/shared/collab-agent-engine.mjs");
  assert.match(cae, /async resolveModel\(ref, modelConfig\) \{ return deps\.resolveModel\(ref, modelConfig\); \}/);
  assert.match(cae, /await deps\.resolveModel\(options\.model, configuration\)/);

  const m0014 = read("recovered/esm/002-agent-host.js/module-0014.mjs");
  assert.match(m0014, /OC_EFFORT_VALUE_RE\.test\(row\.reasoningEffort\.replace\(\/\^t:\/, ""\)\)/);
});

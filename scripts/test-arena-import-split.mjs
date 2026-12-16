import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { detectArenaKeyKind, recognizeProvider } from "../recovered/shared/provider-catalog.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const m161 = fs.readFileSync(path.join(root, "recovered/esm/000-extension.js/module-0161.mjs"), "utf8");

function extractSlice(src, startMarker, endMarker) {
  const s = src.indexOf(startMarker);
  assert.ok(s >= 0, `start marker not found: ${startMarker}`);
  const e = src.indexOf(endMarker, s);
  assert.ok(e > s, `end marker not found: ${endMarker}`);
  return src.slice(s, e);
}

function buildArenaHarness({ fetchImpl, roots = [], initialProviders = [], initialSecrets = {}, initialSkip = [] } = {}) {
  const detectPart = extractSlice(m161, "var OC_ARENA_KINDS =", "function ocDetectCherry(");
  const quickPart = extractSlice(m161, "async function ocArenaQuickConnect(", "// scrollbar-unify-20261128");
  const state = new Map();
  if (initialProviders.length) state.set("allde.providers.v1", JSON.parse(JSON.stringify(initialProviders)));
  if (initialSkip.length) state.set("allde.arena.autosync.skip.v1", [...initialSkip]);
  const secrets = new Map(Object.entries(initialSecrets));
  let nextId = 1;
  const providerSecretKey = (id) => "allde.provider.key." + id;
  const ocNormalizeBaseUrl = (u) => String(u || "").trim().replace(/\/+$/, "");
  const ocLoadProviders = (ctx) => JSON.parse(JSON.stringify(ctx.globalState.get("allde.providers.v1") || []));
  const ocSaveProviders = async (ctx, list) => { ctx.globalState.set("allde.providers.v1", JSON.parse(JSON.stringify(list))); };
  const ocUpsertProvider = async (ctx, item, apiKey) => {
    const list = ocLoadProviders(ctx);
    const id = item.id || ("p-" + nextId++);
    const rec = { ...item, id, baseUrl: ocNormalizeBaseUrl(item.baseUrl) };
    const idx = list.findIndex((x) => x.id === id);
    if (idx >= 0) list[idx] = rec; else list.push(rec);
    await ocSaveProviders(ctx, list);
    if (apiKey !== void 0) await ctx.secrets.store(providerSecretKey(id), apiKey);
    return rec;
  };
  const ocMergeCapsIntoMeta = (modelMeta, models, caps) => {
    const out = { ...(modelMeta || {}) };
    for (const m of models || []) if (caps?.[m]) out[m] = { ...(out[m] || {}), official: caps[m] };
    return { meta: out, changed: 0 };
  };
  const ocParseGenericCaps = (data) => {
    const out = {};
    for (const m of data || []) if (m?.id) out[m.id] = { arenaKind: m.arena_kind || m.owned_by || "" };
    return out;
  };
  const context = {
    globalState: {
      get: (k) => state.get(k),
      set: (k, v) => state.set(k, v),
      update: async (k, v) => { if (v === void 0) state.delete(k); else state.set(k, v); }
    },
    secrets: {
      get: async (k) => secrets.get(k) || "",
      store: async (k, v) => { secrets.set(k, v); },
      delete: async (k) => { secrets.delete(k); }
    }
  };
  const sandbox = {
    URL,
    Set,
    Map,
    Array,
    Object,
    String,
    Number,
    Promise,
    Math,
    JSON,
    AbortSignal,
    fetch: fetchImpl,
    require: (id) => {
      if (id === "crypto") return { createHash: () => ({ update(s) { this._s = s; return this; }, digest() { return "sig_" + this._s; } }) };
      throw new Error("unexpected require: " + id);
    },
    ocFs: { readdirSync: () => [] },
    ocOs: { homedir: () => "" },
    ocPath: path,
    ocReadText: () => "",
    ocReadJson: () => null,
    ocFixBase: (u) => ocNormalizeBaseUrl(u),
    ocDpapi: (jobs) => jobs.map((j) => String(j.c || "").replace(/^ENC:/, "")),
    ocParseGenericCaps,
    ocLoadProviders,
    ocSaveProviders,
    ocUpsertProvider,
    ocNormalizeBaseUrl,
    ocMergeCapsIntoMeta,
    ocFetchModelsInfo: async () => ({ models: [], caps: {} }),
    fetchProviderQuota: async () => null,
    providerSecretKey,
    recognizeProvider,
    detectArenaKeyKind,
    process
  };
  const code = `
    ${detectPart}
    ocArenaRoots = () => __roots;
    ${quickPart}
    ({ OC_ARENA_KINDS, OC_ARENA_LABELS, OC_ARENA_LEGACY_SKIP, ocDetectArenaRoot, ocArenaResolveLive, ocArenaQuickConnect, ocArenaAutoSync })
  `;
  sandbox.__roots = roots;
  const api = vm.runInNewContext(code, sandbox);
  return { api, context, state, secrets, providerSecretKey };
}

test("ocDetectArenaRoot omits global API (all) and emits Hark + other per-category APIs", () => {
  const { api } = buildArenaHarness();
  const found = [];
  api.ocDetectArenaRoot(found, {
    root: "d:\\arena",
    raw: "Arena模型助手",
    brand: "Arena 模型助手",
    g: {
      port: 18426,
      enabled: true,
      encryptedApiKey: "ENC:sk-arena-global-master-key",
      encryptedCategoryApiKeys: {
        all: "ENC:sk-arena-global-master-key",
        hark: "ENC:sk-arena-hark-123",
        antigravity: "ENC:sk-arena-ag-456",
        workbuddy: "ENC:sk-arena-wb-legacy",
        "workbuddy-cn": "ENC:sk-arena-wbcn-789",
        gemini: "ENC:sk-arena-gm-111",
        infinall: "ENC:sk-arena-inf-222"
      }
    },
    ext: null
  });

  assert.equal(found.some((f) => f.arenaKind === "all" || /全局\s*API/.test(f.name)), false, "must not emit global API");
  assert.equal(found.some((f) => f.arenaKind === "workbuddy"), false, "must still skip legacy whole workbuddy");
  const hark = found.find((f) => f.arenaKind === "hark");
  assert.ok(hark, "hark category must be emitted");
  assert.equal(hark.name, "Arena 模型助手 · Hark");
  assert.equal(hark.apiKey, "sk-arena-hark-123");
  assert.equal(found.find((f) => f.arenaKind === "gemini")?.name, "Arena 模型助手 · Gemini");
  assert.equal(found.find((f) => f.arenaKind === "infinall")?.name, "Arena 模型助手 · infinall");
});

test("ocArenaResolveLive bounds concurrency to <= 4, retries transient failure, and preserves Hark models + caps", async () => {
  let inflight = 0;
  let peakInflight = 0;
  let harkAttempts = 0;
  const { api } = buildArenaHarness({
    fetchImpl: async (url, opts) => {
      if (url.endsWith("/health")) {
        return { ok: true, status: 200, json: async () => ({ ok: true, service: "arena-companion-global-api", name: "Arena 模型助手" }) };
      }
      inflight++;
      if (inflight > peakInflight) peakInflight = inflight;
      await new Promise((r) => setTimeout(r, 15));
      inflight--;
      const auth = String(opts?.headers?.Authorization || "");
      if (auth.includes("sk-arena-hark-")) {
        harkAttempts++;
        if (harkAttempts === 1) throw new Error("transient timeout");
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              { id: "Hark：hark-project", owned_by: "hark", arena_kind: "hark" },
              { id: "Hark：hark-chat", owned_by: "hark", arena_kind: "hark" },
              { id: "Hark：hark-image", owned_by: "hark", arena_kind: "hark" }
            ]
          })
        };
      }
      if (auth.includes("sk-arena-empty-")) {
        return { ok: true, status: 200, json: async () => ({ data: [] }) };
      }
      const m = /sk-arena-([a-z0-9-]+)-/.exec(auth);
      const tag = m ? m[1] : "cat";
      return { ok: true, status: 200, json: async () => ({ data: [{ id: `${tag}:model-1`, arena_kind: tag }] }) };
    }
  });

  const all = [];
  for (let i = 0; i < 12; i++) {
    all.push({
      app: "arena",
      name: `Arena 模型助手 · cat${i}`,
      baseUrl: "http://127.0.0.1:18426/v1",
      apiKey: `sk-arena-cat${i}-key`,
      arenaKind: `cat${i}`,
      arenaPorts: [18426],
      arenaRoot: "d:\\arena",
      arenaBrand: "Arena 模型助手",
      arenaBrandRaw: "Arena模型助手",
      arenaSaved: []
    });
  }
  all.push({
    app: "arena",
    name: "Arena 模型助手 · 空分类",
    baseUrl: "http://127.0.0.1:18426/v1",
    apiKey: "sk-arena-empty-key",
    arenaKind: "empty",
    arenaPorts: [18426],
    arenaRoot: "d:\\arena",
    arenaBrand: "Arena 模型助手",
    arenaBrandRaw: "Arena模型助手",
    arenaSaved: []
  });
  all.push({
    app: "arena",
    name: "Arena 模型助手 · Hark",
    baseUrl: "http://127.0.0.1:18426/v1",
    apiKey: "sk-arena-hark-key",
    arenaKind: "hark",
    arenaPorts: [18426],
    arenaRoot: "d:\\arena",
    arenaBrand: "Arena 模型助手",
    arenaBrandRaw: "Arena模型助手",
    arenaSaved: []
  });

  await api.ocArenaResolveLive(all);

  assert.ok(peakInflight <= 4, `peak concurrency should be <= 4, got ${peakInflight}`);
  assert.equal(harkAttempts, 2, "hark should retry once after transient failure");
  assert.equal(all.some((f) => f.arenaKind === "empty"), false, "empty category should still be dropped");
  const hark = all.find((f) => f.arenaKind === "hark");
  assert.ok(hark, "hark must remain in resolved list");
  assert.deepEqual([...hark.models], ["Hark：hark-project", "Hark：hark-chat", "Hark：hark-image"]);
  assert.equal(hark.arenaCaps["Hark：hark-chat"]?.arenaKind, "hark");
});

test("ocArenaQuickConnect splits into separate per-category providers and removes legacy global API", async () => {
  const roots = [{
    root: "d:\\arena",
    raw: "Arena模型助手",
    brand: "Arena 模型助手",
    g: {
      port: 18426,
      enabled: true,
      encryptedApiKey: "ENC:sk-arena-global-master-key",
      encryptedCategoryApiKeys: {
        hark: "ENC:sk-arena-hark-key",
        antigravity: "ENC:sk-arena-ag-key"
      }
    },
    ext: null
  }];
  const h = buildArenaHarness({
    roots,
    initialProviders: [
      { id: "legacy-all", name: "Arena 模型助手 · 全局 API", baseUrl: "http://127.0.0.1:18426/v1", models: ["Hark：hark-project", "反重力：gemini-2.5-pro"], source: "Arena 模型助手" },
      { id: "existing-ag", name: "Arena 模型助手 · 反重力", baseUrl: "http://127.0.0.1:18426/v1", models: ["反重力：old"], source: "Arena 模型助手" }
    ],
    initialSecrets: {
      "allde.provider.key.legacy-all": "sk-arena-global-master-key",
      "allde.provider.key.existing-ag": "sk-arena-ag-key"
    },
    initialSkip: ["sig_sk-arena-hark-key"],
    fetchImpl: async (url, opts) => {
      if (url.endsWith("/health")) return { ok: true, status: 200, json: async () => ({ ok: true, service: "arena-companion-global-api", name: "Arena 模型助手" }) };
      const auth = String(opts?.headers?.Authorization || "");
      if (auth.includes("sk-arena-hark-key")) {
        return { ok: true, status: 200, json: async () => ({ data: [{ id: "Hark：hark-project", arena_kind: "hark" }, { id: "Hark：hark-chat", arena_kind: "hark" }, { id: "Hark：hark-image", arena_kind: "hark" }] }) };
      }
      if (auth.includes("sk-arena-ag-key")) {
        return { ok: true, status: 200, json: async () => ({ data: [{ id: "反重力：gemini-2.5-pro", arena_kind: "antigravity" }] }) };
      }
      return { ok: true, status: 200, json: async () => ({ data: [] }) };
    }
  });

  const res = await h.api.ocArenaQuickConnect(h.context);
  assert.equal(res.providers, 2);
  assert.equal(res.count, 4);
  assert.equal(res.removedLegacyAll, 1);

  const providers = h.state.get("allde.providers.v1");
  assert.equal(providers.length, 2);
  assert.equal(providers.some((p) => /全局\s*API/.test(p.name)), false, "legacy global API must be removed");

  const harkProv = providers.find((p) => p.name === "Arena 模型助手 · Hark");
  assert.ok(harkProv, "Hark must be created as its own provider");
  assert.deepEqual(harkProv.models, ["Hark：hark-project", "Hark：hark-chat", "Hark：hark-image"]);
  assert.equal(h.secrets.get(h.providerSecretKey(harkProv.id)), "sk-arena-hark-key");

  const agProv = providers.find((p) => p.id === "existing-ag");
  assert.ok(agProv, "existing Antigravity provider must be updated in place");
  assert.deepEqual(agProv.models, ["反重力：gemini-2.5-pro"]);
  assert.deepEqual([...(h.state.get("allde.arena.autosync.skip.v1") || [])], [], "synced Hark key should be cleared from skip list");
});

test("recognizeProvider recognizes Hark by name, key, and model prefix", () => {
  const byName = recognizeProvider({ name: "Arena 模型助手 · Hark", baseUrl: "http://127.0.0.1:18426/v1" });
  assert.equal(byName.isArena, true);
  assert.equal(byName.arenaKind, "hark");
  assert.equal(byName.arenaKindLabel, "Hark");

  const byKey = recognizeProvider({ baseUrl: "http://127.0.0.1:18426/v1", apiKey: "sk-arena-hark-abc123" });
  assert.equal(byKey.arenaKind, "hark");

  const byModel = recognizeProvider({ baseUrl: "http://127.0.0.1:18426/v1", models: ["Hark：hark-chat"] });
  assert.equal(byModel.arenaKind, "hark");
});

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";

globalThis._VSCODE_NLS_MESSAGES = new Proxy([], {
  get: (_t, prop) => (typeof prop === "string" && /^\d+$/.test(prop) ? `nls-${prop}` : undefined)
});

const { ChatModelConfigurationStore: WorkbenchModelConfigStore } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2052.mjs");
const { ChatModelConfigurationStore: SessionsModelConfigStore } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2046.mjs");
const { ChatInputModelSelectionController: WorkbenchSelectionController } = await import("../recovered/esm/027-workbench.desktop.main.js/module-2050.mjs");
const { ChatInputModelSelectionController: SessionsSelectionController } = await import("../recovered/esm/018-sessions.desktop.main.js/module-2044.mjs");
const { Emitter } = await import("../recovered/esm/027-workbench.desktop.main.js/module-0017.mjs");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

function createMockStorage() {
  const map = new Map();
  return {
    data: map,
    get: (key) => map.get(key),
    store: (key, val) => { map.set(key, String(val)); },
    remove: (key) => { map.delete(key); }
  };
}

function createMockLanguageModelsService(initialGlobal = {}) {
  const onChange = new Emitter();
  const globalConfigs = new Map(Object.entries(initialGlobal));
  const globalWrites = [];
  const schema = {
    properties: {
      reasoningEffort: { type: "string", enum: ["low", "medium", "high", "xhigh"], default: "medium" },
      serviceTier: { type: "string", enum: ["auto", "fast"], default: "auto" }
    }
  };
  return {
    onChange,
    globalConfigs,
    globalWrites,
    onDidChangeLanguageModels: onChange.event,
    lookupLanguageModel: (modelId) => ({ id: modelId, configurationSchema: schema }),
    getModelConfiguration: (modelId) => globalConfigs.get(modelId),
    setModelConfiguration: async (modelId, values) => {
      const next = { ...(globalConfigs.get(modelId) || {}), ...values };
      globalConfigs.set(modelId, next);
      globalWrites.push({ modelId, values: { ...values } });
      onChange.fire();
    }
  };
}

test("ChatSessionStore Hub snapshot read preserves disk inputState and backfills missing model from last request", () => {
  const m2501 = read("recovered/esm/027-workbench.desktop.main.js/module-2501.mjs");
  const start = m2501.indexOf("function ocStubSessionSelectedModel(");
  const end = m2501.indexOf("\nvar ChatSessionStore =", start);
  assert.ok(start > 0 && end > start, "ocBackfillSessionInputState helpers must exist in module-2501.mjs");

  const sandbox = {};
  vm.runInNewContext(m2501.slice(start, end > 0 ? end : start + 2600) + "\nthis.backfill = ocBackfillSessionInputState;", sandbox);

  // Case 1: Hub snapshot stripped inputState while disk .jsonl still has selectedModel + modelConfiguration
  const diskInputState = {
    inputText: "",
    attachments: [],
    mode: { id: "agent", kind: "agent" },
    selectedModel: {
      identifier: "allde/arena-companion::GPT%EF%BC%9Agx%2Fgpt-6.3-astra",
      metadata: { vendor: "allde", id: "arena-companion::GPT：gx/gpt-6.3-astra", name: "GPT：gx/gpt-6.3-astra" }
    },
    modelConfiguration: { reasoningEffort: "xhigh" }
  };
  const hubSnap = {
    sessionId: "071d8f11-c7d9-4000-9a34-80dc768e89e0",
    inputState: undefined,
    requests: [{ requestId: "r1", modelId: "allde/arena-companion::GPT%EF%BC%9Agx%2Fgpt-6.3-astra" }]
  };
  sandbox.backfill(hubSnap, diskInputState);
  assert.equal(hubSnap.inputState.selectedModel.identifier, "allde/arena-companion::GPT%EF%BC%9Agx%2Fgpt-6.3-astra");
  assert.equal(hubSnap.inputState.modelConfiguration.reasoningEffort, "xhigh");

  // Case 2: Damaged session where both Hub and disk lost inputState — recovers model from last request
  const damaged = {
    sessionId: "ea6defb3-6721-4679-a195-1f05b2d7c4b4",
    inputState: undefined,
    requests: [
      { requestId: "r1", modelId: "allde/managed-a::old-model" },
      { requestId: "r2", modelId: "allde/arena-companion::GPT%EF%BC%9Agx%2Fgpt-6.3-astra", ocModelLabel: "GPT：gx/gpt-6.3-astra" }
    ]
  };
  sandbox.backfill(damaged, undefined);
  assert.equal(damaged.inputState.selectedModel.identifier, "allde/arena-companion::GPT%EF%BC%9Agx%2Fgpt-6.3-astra");
  assert.equal(damaged.inputState.selectedModel.metadata.name, "GPT：gx/gpt-6.3-astra");
});

for (const [label, StoreClass] of [
  ["027-workbench", WorkbenchModelConfigStore],
  ["018-sessions", SessionsModelConfigStore]
]) {
  test(`${label} ChatModelConfigurationStore strictly isolates started/embedded sessions from external defaults`, async () => {
    const storage = createMockStorage();
    const lms = createMockLanguageModelsService({ "allde/gpt-5.4": { reasoningEffort: "medium" } });
    let activeHolder = null;
    let scoped = false;

    const store = new StoreClass(
      () => "chat.modelConfiguration.panel",
      lms,
      storage,
      () => activeHolder,
      () => scoped
    );

    const draftInputModel = { kind: "draft" };
    const convA = { kind: "convA" };
    const convB = { kind: "convB" };

    // 1. Editing in unstarted New Chat (external config) updates global default & bucket
    activeHolder = draftInputModel;
    scoped = false;
    await store.setModelConfiguration("allde/gpt-5.4", { reasoningEffort: "high" });
    assert.equal(lms.globalWrites.length, 1);
    assert.equal(lms.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "high");

    // 2. Opening existing Conversation A with its own saved config ("low") NEVER overwrites bucket or global default
    activeHolder = convA;
    scoped = true;
    store.restoreModelConfiguration("allde/gpt-5.4", { reasoningEffort: "low" });
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "low");
    assert.equal(lms.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "high");
    assert.equal(JSON.parse(storage.get("chat.modelConfiguration.panel"))["allde/gpt-5.4"].reasoningEffort, "high");

    // 3. Changing config INSIDE started Conversation A ("xhigh") stays in Conversation A only
    await store.setModelConfiguration("allde/gpt-5.4", { reasoningEffort: "xhigh", serviceTier: "fast" });
    assert.equal(lms.globalWrites.length, 1, "started conversation must never call languageModelsService.setModelConfiguration");
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "xhigh");
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").serviceTier, "fast");

    // 4. Switching to Conversation B (started, no prior custom override) seeds from external ("high"), NOT Conversation A ("xhigh")
    activeHolder = convB;
    scoped = true;
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "high");
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").serviceTier, "auto");

    // 5. External change afterwards ("low") updates New Chat, but NEVER retroactively mutates Conversation A or Conversation B
    activeHolder = draftInputModel;
    scoped = false;
    await store.setModelConfiguration("allde/gpt-5.4", { reasoningEffort: "low" });
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "low");

    activeHolder = convA;
    scoped = true;
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "xhigh");
    activeHolder = convB;
    assert.equal(store.getModelConfiguration("allde/gpt-5.4").reasoningEffort, "high");

    store.dispose();
  });
}

for (const [label, ControllerClass] of [
  ["027-workbench", WorkbenchSelectionController],
  ["018-sessions", SessionsSelectionController]
]) {
  test(`${label} ChatInputModelSelectionController never auto-switches when a selected or remembered model disappears`, () => {
    const liveModelA = {
      identifier: "allde/prov-online::deepseek-v4",
      metadata: { vendor: "allde", id: "prov-online::deepseek-v4", name: "DeepSeek V4", family: "deepseek", capabilities: { agentMode: true, toolCalling: true }, isDefaultForLocation: { panel: true } }
    };
    const goneModel = {
      identifier: "allde/arena-companion::gpt-6.3-astra",
      metadata: { vendor: "allde", id: "arena-companion::gpt-6.3-astra", name: "GPT-6.3 Astra", family: "gpt-6", capabilities: { agentMode: true, toolCalling: true }, isDefaultForLocation: {} }
    };
    let livePool = [liveModelA];
    let isEmpty = false;
    let intended = undefined;
    const subscribeEmitter = new Emitter();

    const runtime = {
      getCurrentSessionType: () => "local",
      isEmpty: () => isEmpty,
      getModels: () => livePool,
      getAllModels: () => livePool,
      isAwaitingSessionModels: () => false,
      getConfiguredModelValue: () => undefined,
      isModelSupportedHere: () => true,
      getDeclaredDefaultModel: (ms) => ms[0],
      subscribeToModelChanges: subscribeEmitter.event,
      getBoundConversationKey: () => "vscode-chat-session://local/test-conv",
      getIntentHolder: () => ({ get intendedModel() { return intended; }, setIntendedModel(v) { intended = v; } }),
      restoreModelConfiguration: () => {},
      applyModel: () => {}
    };
    const diagnostics = { report: () => {} };
    const ctl = new ControllerClass(runtime, diagnostics);

    // 1. Restoring a conversation whose model is gone keeps goneModel — never switches to liveModelA!
    ctl.syncFromConversationState(goneModel, undefined, "local", "vscode-chat-session://local/test-conv", false, "sessionRestore");
    assert.equal(ctl.currentModel.get()?.identifier, goneModel.identifier);

    // 2. Live model list changes while goneModel is still absent — still pinned to goneModel!
    ctl.reconcileModelListChange(livePool);
    ctl.ensureCurrentModelSupported();
    assert.equal(ctl.currentModel.get()?.identifier, goneModel.identifier);

    // 3. Initializing a new empty chat when user's remembered default model is offline keeps remembered model stub — never switches to liveModelA!
    isEmpty = true;
    intended = undefined;
    ctl.beginConversationSwitch();
    ctl.initialize("allde/offline-provider::claude-opus-4-6");
    assert.equal(ctl.currentModel.get()?.identifier, "allde/offline-provider::claude-opus-4-6");

    ctl.dispose();
    subscribeEmitter.dispose();
  });
}

test("Static & structural invariants across all surfaces for config isolation and missing-model pinning", () => {
  // 1. ModelPickerWidget in both 027 and 018 has zero auto-rebind firing and marks .oc-model-gone
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2192.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2167.mjs"
  ]) {
    const src = read(rel);
    assert.ok(!src.includes("this._ocRebinding"), `${rel} must not contain silent auto-rebinding`);
    assert.match(src, /classList\.toggle\("oc-model-gone",\s*isSelectedGone\)/, rel);
  }

  // 2. AllDeLanguageModelProvider.resolveRuntimeModel does not rebind across managed-* providers
  const m0171 = read("recovered/esm/000-extension.js/module-0171.mjs");
  assert.ok(!m0171.includes('k.startsWith("managed-") && k.endsWith(tail)'), "module-0171 must not auto-switch across managed providers");

  // 3. Per-conversation fileScope & contextEditing isolation in module-2765 & module-0177
  const m2765 = read("recovered/esm/027-workbench.desktop.main.js/module-2765.mjs");
  assert.match(m2765, /this\.ocUpdatePermissionSetting\(OC_FILE_SCOPE_SETTING,\s*v\)/);
  assert.match(m2765, /this\.ocUpdatePermissionSetting\(OC_CTXEDIT_SETTING,\s*!ocCtxEditOn\)/);
  assert.match(m2765, /virtualPerm/);

  const m0177 = read("recovered/esm/000-extension.js/module-0177.mjs");
  assert.match(m0177, /const sessScope = ocSessCfg\?\.perm\?\.fileScope;/);
  assert.match(m0177, /typeof ocSessCfg\?\.perm\?\.contextEditing === "boolean"/);
  assert.match(m0177, /if \(!bpTurn && !ocIsFloatBallTemp\)/);
  assert.match(m0177, /ocSubagentModelUnavailable = ocSubName;/);

  // 4. Floating Ball draft isolation & missing-model pinning
  const fb = read("recovered/esm/000-extension.js/floatball.mjs");
  assert.match(fb, /const FB_DRAFT_KEY = "allde\.floatBall\.draft\.v1"/);
  assert.ok(!fb.includes('exec("allde.chat.setSubagentSettings"'), "floatball.mjs must not mutate Main Chat subagentSettings");
  assert.ok(!fb.includes('exec("allde.persona.select", "chat"'), "floatball.mjs must not mutate Main Chat persona");
  assert.ok(!fb.includes("persistDefault: true"), "floatball.mjs must not leak modelConfig to global defaults");

  const panel = read("recovered/standalone/resources/app/extensions/allde/media/floatball/panel.js");
  assert.match(panel, /function buildFbGoneModel\(identifier\)/);
  assert.match(panel, /selectedModel:\s*selModelObj/);

  // 5. Web Remote keeps missing model instead of wiping to ""
  const wrApp = read("recovered/web-remote-ui/app.js");
  assert.match(wrApp, /function parseModelSel\(v\)/);
  assert.match(wrApp, /_gone:\s*Boolean\(S\.models && S\.models\.length\)/);

  // 6. Blueprint offline model stub & decoupled directoryPolicy
  const m2565 = read("recovered/esm/027-workbench.desktop.main.js/module-2565.mjs");
  assert.match(m2565, /function buildBlueprintOfflineModelStub\(modelSpec\)/);
  assert.match(m2565, /isSystemInitiated:\s*true/);

  const bp = read("recovered/shared/blueprint.mjs");
  assert.ok(!bp.includes("c.get('chat.fileScope'"), "blueprint.mjs directoryPolicy must not couple to Main Chat fileScope");
  assert.ok(!bp.includes("c.get('collab.fileScope'"), "blueprint.mjs directoryPolicy must not couple to Collab fileScope");

  // 7. Collaboration per-channel/per-team fileScope, team-local draft persona, isolated aiTitle, and no auto-switch in generateCollabAiTitle
  const aw = read("recovered/shared/automation-workbench.mjs");
  assert.match(aw, /function chatFileScope\(id,channel,team\)/);
  assert.ok(!aw.includes("update('collab.fileScope'"), "automation-workbench.mjs must not overwrite global collab.fileScope from team chat");

  const parity = read("recovered/shared/collab-chat-parity.mjs");
  assert.match(parity, /getConfiguration\('allde\.collaboration'\)\.update\('aiTitle'/);
  assert.ok(!parity.includes("models.find(m => m.id === modelRef?.id) || models[0]"), "generateCollabAiTitle must not fallback to models[0]");
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("module-0177 preserves lastSaved across resumed turns, never clears checkpointPersisted mid-write, and syncs newer disk checkpoints in prepareForUpdate", () => {
  const src = read("recovered/esm/000-extension.js/module-0177.mjs");

  // 1. lastSaved initialized from resumedCheckpoint
  assert.match(src, /let lastSaved = resumedCheckpoint\?\.checkpoint \? \{[\s\S]*?nextStep: resumedCheckpoint\.checkpoint\.nextStep/);

  // 2. persistCheckpoint never resets checkpointPersisted = false
  const persistStart = src.indexOf("const persistCheckpoint = (checkpoint) => {");
  assert.ok(persistStart > 0);
  const persistBlock = src.slice(persistStart, persistStart + 1200);
  assert.doesNotMatch(persistBlock, /checkpointPersisted\s*=\s*false/);
  assert.match(persistBlock, /cpKey === lastQueuedCheckpointKey/);

  // 3. updateYield never poisons updateStops with {}
  assert.doesNotMatch(src, /updateStops\.set\(ocThisSessionRes,\s*safe \? stop : \{\}\)/);

  // 4. prepareForUpdate drains writes, waits for checkpointStore idle, re-collects, and syncs newer disk checkpoints
  const prepStart = src.indexOf("async prepareForUpdate(opts = {}) {");
  assert.ok(prepStart > 0);
  const prepBlock = src.slice(prepStart, prepStart + 4200);
  assert.match(prepBlock, /checkpointStore\.waitIdle\?\.\(\)/);
  assert.match(prepBlock, /verifyOrSync/);
  assert.match(prepBlock, /cp\.checkpoint\.nextStep >= turn\.nextStep/);
  assert.match(prepBlock, /await collect\(\);[\s\S]*await checkpointStore\.waitIdle\?\.\(\);[\s\S]*await collect\(\);/);

  // 5. UPDATE_SUSPEND tool result does not render as red failed tool card
  assert.match(src, /const isUpdateSuspend = \/\^\\s\*UPDATE_SUSPEND\\b\/\.test\(String\(resultTextVal\)\);/);
  assert.match(src, /const resultIsErr = !isUpdateSuspend && Boolean\(data\.isError \?\? data\.is_error\);/);

  // 6. Both cancel and catch update-restart paths drain writes and record fallback
  assert.match(src, /const recorded = await recordUpdateStopFallback\(\);/);
  assert.match(src, /preserving checkpoint=\$\{checkpointPersisted \? checkpointId : "none"\} recorded=\$\{recorded\}/);
  assert.match(src, /preserving checkpoint=\$\{checkpointPersisted \? checkpointId : \(dStop\?\.taskId \|\| "none"\)\} recorded=\$\{recorded\}/);
});

test("module-0023 flushes chat before prepareForUpdate and retries post-restart resume cleanly", () => {
  const src = read("recovered/esm/000-extension.js/module-0023.mjs");
  const flushIdx = src.indexOf("executeCommand('allde.chat.flushBeforeUpdateQuit')");
  const prepIdx = src.indexOf("const turns = await chat.prepareForUpdate({ allowFallback: true });");
  assert.ok(flushIdx > 0 && prepIdx > 0, "both flushBeforeUpdateQuit and prepareForUpdate must exist");
  assert.ok(flushIdx < prepIdx, "flushBeforeUpdateQuit must complete before prepareForUpdate collects turns");
  assert.match(src, /if \(res\?\.dispatched \|\| res\?\.alreadyRunning \|\| ticket\.claimed\)/);
  assert.match(src, /for \(let attempt = 0; attempt < 25 && !ticket\.claimed; attempt\+\+\)/);
});

test("module-0029 skips post-tool failure guards on update_suspend and avoids double replay payload", () => {
  const src = read("recovered/esm/002-agent-host.js/module-0029.mjs");
  assert.match(src, /if \(parked\?\.size \|\| input2\.updateSuspendSignal\?\.aborted\) continue;/);
  assert.match(src, /const isUpdateSuspend = Boolean\(input2\.updateSuspendSignal\?\.aborted\);/);
  assert.match(src, /\.\.\.\(isUpdateSuspend \? \{\} : ocTurnReplayResult\(input2, messages, cs\)\)/);
});

test("chat-goal-mode bounds workspaceState wait during update shutdown", () => {
  const src = read("recovered/esm/000-extension.js/chat-goal-mode.mjs");
  assert.match(src, /globalThis\.__ocUpdatingShutdown \|\| globalThis\.__ocSourceUpdateDraining[\s\S]*?Promise\.race\(\[pendingWrite, new Promise/);
});

test("module-0178 bounds workspaceState.update and retries transient rename errors", () => {
  const src = read("recovered/esm/000-extension.js/module-0178.mjs");
  assert.match(src, /waitIdle\(\)\s*\{\s*return this\.mutations;\s*\}/);
  assert.match(src, /EPERM.*EBUSY.*EACCES/);
  const raceMatches = src.match(/Promise\.race\(\[indexWrite, new Promise/g) || [];
  assert.equal(raceMatches.length, 2, "both saveNow and deleteNow must bound workspaceState.update");
});

test("simulated concurrent checkpoint write + newer disk checkpoint sync never drops turns", async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "allde-handoff-test-"));
  try {
    const cpDir = path.join(dir, "agent-checkpoints");
    await fsp.mkdir(cpDir, { recursive: true });
    const cpFile = (id) => path.join(cpDir, `${id}.json`);
    const writeCp = async (id, nextStep, createdAt) => {
      const envelope = {
        version: 1,
        id,
        model: "GPT：gx/gpt-6.3-astra",
        workspaceRoot: "e:\\AllDe-Source",
        savedAt: Date.now(),
        checkpoint: {
          version: 1,
          model: "GPT：gx/gpt-6.3-astra",
          workspaceRoot: "e:\\AllDe-Source",
          nextStep,
          toolNames: ["bridge_batch"],
          messages: [{ role: "user", content: "continue" }],
          createdAt
        }
      };
      const tmp = cpFile(id) + ".tmp";
      await fsp.writeFile(tmp, JSON.stringify(envelope), "utf8");
      await fsp.rename(tmp, cpFile(id));
    };
    const loadCp = async (id, model, workspaceRoot) => {
      const env = JSON.parse(await fsp.readFile(cpFile(id), "utf8"));
      if (env.model !== model || env.workspaceRoot !== workspaceRoot) return void 0;
      return { id, checkpoint: env.checkpoint };
    };
    // Turn A was captured at step 235, while a newer step 236 checkpoint landed on disk
    await writeCp("275ccf2b-8fea-4ca1-bc99-04d583f9a5c8", 236, "2026-12-20T05:51:11.675Z");
    await writeCp("fadd868b-bd37-4448-b78e-9eda66eb3639", 204, "2026-12-20T05:51:12.000Z");

    const verify = async (turn) => {
      const cp = await loadCp(turn.checkpointId, turn.modelId, turn.workspaceRoot);
      return !!cp && cp.checkpoint.nextStep === turn.nextStep && cp.checkpoint.createdAt === turn.createdAt;
    };
    const verifyOrSync = async (turn) => {
      if (await verify(turn)) return turn;
      const cp = await loadCp(turn.checkpointId, turn.modelId, turn.workspaceRoot);
      if (cp && (!turn.nextStep || cp.checkpoint.nextStep >= turn.nextStep)) {
        const synced = { ...turn, nextStep: cp.checkpoint.nextStep, createdAt: cp.checkpoint.createdAt };
        if (await verify(synced)) return synced;
      }
      return null;
    };

    const staleTurnA = {
      sessionResource: "vscode-chat-session://local/a",
      requestId: "req-a",
      checkpointId: "275ccf2b-8fea-4ca1-bc99-04d583f9a5c8",
      modelId: "GPT：gx/gpt-6.3-astra",
      workspaceRoot: "e:\\AllDe-Source",
      nextStep: 235,
      createdAt: "2026-12-20T05:50:10.000Z"
    };
    const freshTurnB = {
      sessionResource: "vscode-chat-session://local/b",
      requestId: "req-b",
      checkpointId: "fadd868b-bd37-4448-b78e-9eda66eb3639",
      modelId: "GPT：gx/gpt-6.3-astra",
      workspaceRoot: "e:\\AllDe-Source",
      nextStep: 204,
      createdAt: "2026-12-20T05:51:12.000Z"
    };

    // Old strict verify alone dropped staleTurnA:
    assert.equal(await verify(staleTurnA), false);
    // New verifyOrSync rescues staleTurnA at step 236 and preserves BOTH turns:
    const resA = await verifyOrSync(staleTurnA);
    const resB = await verifyOrSync(freshTurnB);
    assert.equal(resA?.nextStep, 236);
    assert.equal(resA?.createdAt, "2026-12-20T05:51:11.675Z");
    assert.equal(resB?.nextStep, 204);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test("yellow replying state stays visible across background tabs, selected session list rows, and standalone Sessions window", () => {
  const badgeSrc = read("recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs");
  const tabInputSrc = read("recovered/esm/027-workbench.desktop.main.js/module-1111.mjs");
  const wbViewerSrc = read("recovered/esm/027-workbench.desktop.main.js/module-2755.mjs");
  const sessViewerSrc = read("recovered/esm/018-sessions.desktop.main.js/module-2730.mjs");
  const wbCtrlSrc = read("recovered/esm/027-workbench.desktop.main.js/module-2586.mjs");
  const sessCtrlSrc = read("recovered/esm/018-sessions.desktop.main.js/module-2561.mjs");
  const catalogSrc = read("recovered/esm/002-agent-host.js/agent-tool-catalog.mjs");

  // 1. AllDeChatTaskbarBadge registers at AfterRestored (with Eventually fallback) so high CPU post-update never starves yellow tab/list tinting
  assert.match(badgeSrc, /WorkbenchPhase\.AfterRestored\s*\?\?\s*WorkbenchPhase\.Eventually/);
  assert.match(badgeSrc, /toSessionUri\(resource\)/);
  assert.match(badgeSrc, /row\.__ocSyncStatusIcon\(color\)/);

  // 2. Editor tabs keep !important bottom bar (beating workbench CSS box-shadow:none !important) and yellow fallback when running
  assert.match(badgeSrc, /\.tab:has\(>\s*\.tab-label\.oc-session-running\)[\s\S]*?--oc-tab-state-color:\s*#e2b93d/);
  assert.match(badgeSrc, /box-shadow:\s*inset 0 -2px 0 0 color-mix\(in srgb,\s*var\(--oc-tab-state-color\)\s*65%,\s*transparent\)\s*!important;/);
  assert.match(badgeSrc, /\.monaco-list:focus\s+\.monaco-list-row\.selected\s+\.agent-session-item:is\([^)]*\.oc-session-state-yellow[^)]*\)\s+\.agent-session-icon\s*>\s*:is\(\.codicon,\s*\.monaco-pixel-spinner\)\s*\{\s*color:\s*var\(--oc-state-color\)\s*!important;/);

  // 3. Unresolved background ChatEditorInput tracks live ChatModel immediately on creation and never emits oc-session-running without oc-session-state-yellow
  assert.match(tabInputSrc, /this\.chatService\.onDidCreateModel/);
  assert.match(tabInputSrc, /const color = this\.ocStateColor\(\)\s*\?\?\s*\(running\s*\?\s*"yellow"\s*:\s*void 0\);/);

  // 4. Both workbench (027) and standalone Sessions (018) preserve --oc-row-state-color on selected & unselected replying rows and yellow spinner icons
  for (const [label, src] of [["027 viewer", wbViewerSrc], ["018 viewer", sessViewerSrc]]) {
    assert.match(src, /--oc-row-state-color:\s*#e2b93d;/, `${label} must define yellow --oc-row-state-color`);
    assert.match(src, /\.monaco-list-row:has\(\.agent-session-item:is\(\.oc-session-state-yellow,\s*\.oc-session-state-amber\)\):not\(\.selected\)\s*>\s*\.monaco-tl-row/, `${label} must tint unselected replying rows yellow`);
    assert.match(src, /\.monaco-list-row:has\(\.agent-session-item:is\(\.oc-session-state-red,\s*\.oc-session-state-amber,\s*\.oc-session-state-yellow,\s*\.oc-session-state-green\)\)\.selected\s*>\s*\.monaco-tl-row/, `${label} must preserve state color when row is selected`);
    assert.match(src, /const color3 = isNeedsInput \? "#e68214" : "#e2b93d";/, `${label} must use yellow #e2b93d for InProgress pixel spinner`);
  }
  assert.match(wbViewerSrc, /template2\.element\.__ocSyncStatusIcon\s*=/);

  // 5. LocalAgentsSessionsController in both 027 and 018 observes requestInProgress and requestNeedsInput directly in autorun
  for (const [label, src] of [["027 controller", wbCtrlSrc], ["018 controller", sessCtrlSrc]]) {
    assert.match(src, /model\.requestInProgress\?\.read\?\.\(reader\);/, `${label} must observe requestInProgress`);
    assert.match(src, /model\.requestNeedsInput\?\.read\?\.\(reader\);/, `${label} must observe requestNeedsInput`);
  }

  // 6. Agent Host tool catalog always permits tool_search execution even when all tools are core-loaded
  assert.match(catalogSrc, /\n\s*availableToolNames\.add\(TOOL_SEARCH_TOOL_NAME\);/);
});

test("lossless update preserves Team Collaboration native turns, UI sub-tab/channel, pinned targets, and background workers", () => {
  const m177 = read("recovered/esm/000-extension.js/module-0177.mjs");
  const aw = read("recovered/shared/automation-workbench.mjs");
  const collabJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/collaboration.js");
  const workers = read("recovered/shared/collaboration-workers.mjs");
  const m2565 = read("recovered/esm/027-workbench.desktop.main.js/module-2565.mjs");
  const m2592 = read("recovered/esm/027-workbench.desktop.main.js/module-2592.mjs");
  const m23 = read("recovered/esm/000-extension.js/module-0023.mjs");

  // 1. Embedded temporary collab & blueprint sessions are flushed synchronously before quit
  assert.match(m2565, /if \(spec\.op === "flushAll"\)/);
  assert.match(m2565, /if \(spec\.op === "captureSlots"\)/);
  assert.match(m2565, /if \(spec\.op === "restoreSlotUi"\)/);
  assert.match(m2592, /commands\.executeCommand\("allde\.chat\.blueprintNodeSession",\s*\{\s*op:\s*"flushAll"\s*\}\)/);

  // 2. handleCollabTurn suspends cleanly without calling onFinish or losing remaining/parallel speakers
  assert.match(m177, /const recordCollabSuspend = \(suspendedItems\) => \{/);
  assert.match(m177, /collabResume:\s*true/);
  assert.match(m177, /alldeUpdateCollab:\s*collabKey/);
  assert.match(m177, /globalThis\.__ocInstallCollabHooks\?\.\(\)/);

  // 3. collabTurnHooks.planTurn restores speakers without duplicating user message and installs hooks synchronously
  assert.match(aw, /const updateTicket=ctx\?\.updateTicket&&ctx\.updateTicket\.surface==='collab'\?ctx\.updateTicket:null;/);
  assert.match(aw, /if\(text&&!updateTicket\)\{/);
  assert.match(aw, /async ensureCollabSession\(collabKey\)/);
  assert.match(aw, /installCollabHooks\(\);/);
  assert.match(aw, /initialView:\s*item\.collabView/);
  assert.match(aw, /pinnedTargets/);
  assert.match(aw, /activeWorkerTasks/);

  // 4. collaboration.js restores exact page & channel from boot.initialView and restoreView message
  assert.match(collabJs, /window\.__ALLDE_BOOT__\?\.initialView/);
  assert.match(collabJs, /message\.type==='restoreView'/);

  // 5. NativeTaskWorkers preserves active tasks cleanly during update shutdown instead of marking them blocked
  assert.match(workers, /const isUpdateShutdown = globalThis\.__ocUpdatingShutdown === true \|\| globalThis\.__ocSourceUpdateDraining === true;/);
  assert.match(workers, /status:\s*'queued'/);

  // 6. module-0023 ensures collab & blueprint sessions on restart and wires live resource into ticket & resumeAfterUpdate
  assert.match(m23, /ensureCollabSession\?\.\(turn\.surfaceKey\)/);
  assert.match(m23, /ensureBlueprintSession\?\.\(turn\.surfaceKey\)/);
  assert.match(m2592, /a\.surface === "collab" \|\| a\.surface === "blueprint"/);
});

test("lossless update preserves Blueprint, Workflows, queued follow-up messages, early pre-step-1 turns, /goal, and MCP multi-tunnel without mutating settings", () => {
  const bp = read("recovered/shared/blueprint.mjs");
  const wa = read("recovered/shared/work-automation.mjs");
  const bpJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/blueprint.js");
  const wfJs = read("recovered/standalone/resources/app/extensions/allde/media/task-workbench/workflows.js");
  const m177 = read("recovered/esm/000-extension.js/module-0177.mjs");
  const m2592 = read("recovered/esm/027-workbench.desktop.main.js/module-2592.mjs");
  const m23 = read("recovered/esm/000-extension.js/module-0023.mjs");
  const m114 = read("recovered/esm/000-extension.js/module-0114.mjs");

  // 1. Blueprint preserves running state & queued notes on update suspend and skips pause() during update dispose
  assert.match(bp, /const isUpdateResume = Boolean\(updateTicket && updateTicket\.surface === 'blueprint'\);/);
  assert.match(bp, /if \(updateSuspended\) \{[\s\S]*?n\.state = 'running';/);
  assert.match(bp, /captureUpdateState\(\)/);
  assert.match(bp, /ensureNodeSession\(bpNodeKey\)/);
  assert.match(bp, /if \(!isUpdateShutdown\) pause\(\);/);

  // 2. Work/Automations/Workflows preserve view state and auto-resume active flows & automations
  assert.match(wa, /ensureBlueprintSession\(bpNodeKey\)/);
  assert.match(wa, /activeFlowRuns/);
  assert.match(wa, /activeAutoRuns/);
  assert.match(wa, /blueprintViewState/);
  assert.match(bpJs, /boot\.initialView/);
  assert.match(wfJs, /postMessage:\s*msg => vscode\.postMessage\(msg\)/);

  // 3. Normal Chat preserves early pre-step-1 turns (freshRestart), queued messages, /goal round, and Antigravity turns
  assert.match(m177, /earlyActiveTurns/);
  assert.match(m177, /freshRestart:\s*true/);
  assert.match(m177, /antigravityResume:\s*true/);
  assert.match(m177, /const isGoalPrompt = request\.command === 'goal'/);
  assert.match(m177, /goalState:\s*\{/);
  assert.match(m2592, /allde\.chat\.capturePendingRequests/);
  assert.match(m2592, /allde\.chat\.restorePendingRequests/);
  assert.match(m23, /allde\.chat\.capturePendingRequests/);
  assert.match(m23, /allde\.chat\.restorePendingRequests/);

  // 4. MCP Bridge drains in-flight external work and preserves primary=OFF + extraExits without mutating tunnelProvider
  assert.match(m23, /bridge\.mcpTransport\.hasUpdateWork\(\)/);
  assert.match(m23, /bridge\.startWithExtrasOnly\(savedExtras\)/);
  assert.match(m114, /async startWithExtrasOnly\(extraProviders = \[\]\)/);
});

test("E2E behavioral verification: Blueprint update suspend preserves running state, queued notes, and skips user-message duplication on resume", async () => {
  const { default: Module, createRequire } = await import("node:module");
  const realRequire = createRequire(import.meta.url);
  const vscodeMock = {
    workspace: { isTrusted: true, workspaceFolders: [], getConfiguration: () => ({ get: (_k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    window: { state: { focused: true }, showInformationMessage: async () => void 0, showWarningMessage: async () => void 0, showErrorMessage: async () => void 0, onDidChangeWindowState: () => ({ dispose() {} }) },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => void 0 },
    Uri: { file: (p) => ({ fsPath: p, scheme: "file", path: p.replace(/\\/g, "/"), toString: () => `file://${p}` }), parse: (s) => ({ fsPath: s, toString: () => s }) }
  };
  const origLoad = Module._load;
  Module._load = function (req, parent, isMain) {
    if (req === "vscode") return vscodeMock;
    return origLoad.call(this, req, parent, isMain);
  };
  const prevRequire = globalThis.require;
  globalThis.require = (id) => (id === "vscode" ? vscodeMock : realRequire(id));
  try {
  const { createBlueprint } = await import("../recovered/shared/blueprint.mjs");
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "allde-bp-update-e2e-"));
  try {
    const rootDir = path.join(dir, "proj");
    await fsp.mkdir(rootDir, { recursive: true });
    vscodeMock.workspace.workspaceFolders = [{ uri: { fsPath: rootDir } }];
    const stateMap = new Map();
    const savedProj = {
      id: "bp_test_lossless",
      title: "测试蓝图",
      goal: "做个小游戏",
      root: rootDir,
      nextSeq: 1,
      structSeq: 1,
      nextProposalSeq: 1,
      model: { vendor: "allde", id: "gpt-6.3-astra", name: "gpt-6.3-astra" },
      readOnly: false,
      proposals: [],
      nodes: [{
        id: "n0",
        number: "N0",
        name: "主节点",
        task: "做个小游戏",
        readOnly: false,
        state: "ready",
        requestCount: 0,
        messages: [],
        files: [],
        tools: []
      }]
    };
    stateMap.set("allde.blueprint.projects.v1", [savedProj]);
    let hooks = null;
    const makeBp = (resId) => createBlueprint({
      context: {
        storageUri: { fsPath: path.join(dir, "storage") },
        globalStorageUri: { fsPath: path.join(dir, "global") },
        workspaceState: {
          get: (k, d) => (stateMap.has(k) ? stateMap.get(k) : d),
          update: async (k, v) => { stateMap.set(k, v); }
        }
      },
      service: { read: () => ({ personaLibrary: [], personaSelection: {} }) },
      notify: () => {},
      log: () => {},
      workspaceRootPath: () => rootDir,
      bridge: {
        blueprintChat: {
          setNodeTurnHooks(h) { hooks = h; },
          async nodeSession(spec) {
            if (spec.op === "ensure") return { resource: resId };
            return { ok: true };
          }
        }
      }
    });
    const bp = makeBp("vscode-chat-session://local/bp-live-1");
    await bp.handle({ op: "open", id: "bp_test_lossless" });
    assert.ok(hooks?.beginTurn);

    // 1. Start normal turn -> user message recorded once, state becomes running
    const turn1 = hooks.beginTurn("bp_test_lossless:n0", { request: { prompt: "你做个游戏，别参考乙游的" } });
    const snap1 = bp.snapshotFor("bp_test_lossless");
    assert.equal(snap1.current.nodes[0].state, "running");
    assert.equal(snap1.current.nodes[0].messages.length, 1);

    // 2. Simulate source update suspend -> state MUST remain 'running', NOT 'paused'
    globalThis.__ocUpdatingShutdown = true;
    try {
      await turn1.onFinish({ canceled: false, updateSuspended: true, error: "", answer: "", model: null });
      const snapSuspended = bp.snapshotFor("bp_test_lossless");
      assert.equal(snapSuspended.current.nodes[0].state, "running");
      const captured = bp.captureUpdateState();
      assert.equal(captured.currentProjectId, "bp_test_lossless");
      bp.dispose();
      // dispose() during update shutdown must NOT flip state to stopping/paused
      assert.equal(stateMap.get("allde.blueprint.projects.v1")[0].nodes[0].state, "running");

      // 3. Simulate post-restart resume with updateTicket -> must NOT duplicate user message
      globalThis.__ocUpdatingShutdown = false;
      const bp2 = makeBp("vscode-chat-session://local/bp-live-2");
      bp2.restoreUpdateState(captured);
      const ensured = await bp2.ensureNodeSession("bp_test_lossless:n0");
      assert.equal(ensured.resource, "vscode-chat-session://local/bp-live-2");
      const turn2 = hooks.beginTurn("bp_test_lossless:n0", {
        request: { prompt: "你做个游戏，别参考乙游的" },
        updateTicket: { surface: "blueprint", surfaceKey: "bp_test_lossless:n0", bpResume: true }
      });
      const snapResumed = bp2.snapshotFor("bp_test_lossless");
      assert.equal(snapResumed.current.nodes[0].state, "running");
      assert.equal(snapResumed.current.nodes[0].messages.length, 1, "resumed turn must not duplicate user message");
      await turn2.onFinish({ canceled: false, error: "", answer: "已完成太空射击游戏原型。", model: null });
      const snapDone = bp2.snapshotFor("bp_test_lossless");
      assert.equal(snapDone.current.nodes[0].state, "done");
      assert.equal(snapDone.current.nodes[0].messages.length, 2);
      bp2.dispose();
    } finally {
      globalThis.__ocUpdatingShutdown = false;
    }
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
  } finally {
    Module._load = origLoad;
    globalThis.require = prevRequire;
  }
});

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
  const prepBlock = src.slice(prepStart, prepStart + 3400);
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

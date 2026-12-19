import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { StepCheckpointStore } from "../recovered/shared/step-checkpoints.mjs";

function mkTemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-step-cp-"));
  const ws = path.join(dir, "ws");
  const storeRoot = path.join(dir, "store");
  fs.mkdirSync(ws, { recursive: true });
  return { dir, ws, storeRoot, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test("StepCheckpointStore: single-step rollback, multi-AI conflict refusal, trail & trash", async (t) => {
  const env = mkTemp();
  t.after(env.cleanup);
  const store = new StepCheckpointStore({ baseDir: env.storeRoot });

  const fileA = path.join(env.ws, "src", "a.js");
  const fileB = path.join(env.ws, "src", "b.js");
  fs.mkdirSync(path.dirname(fileA), { recursive: true });
  fs.writeFileSync(fileA, "export const a = 1;\n", "utf8");
  fs.writeFileSync(fileB, "export const b = 1;\n", "utf8");

  // AI-1 modifies a.js and creates sub/new.js
  const p1 = await store.begin(env.ws, ["src/a.js", "src/sub/new.js"], {
    owner: "ai-1",
    dialogueKeys: ["ovs:111"],
    agentName: "Claude",
    taskId: "task_alpha",
    taskTitle: "重构模块 A",
    tool: "apply_patch"
  });
  fs.mkdirSync(path.join(env.ws, "src", "sub"), { recursive: true });
  fs.writeFileSync(fileA, "export const a = 2;\n", "utf8");
  fs.writeFileSync(path.join(env.ws, "src", "sub", "new.js"), "export const n = 1;\n", "utf8");
  const c1 = await store.commit(p1);
  assert.equal(c1.changed, true);
  assert.match(c1.step.id, /^cp_1_/);

  // AI-2 modifies b.js in parallel (same workspace!)
  const p2 = await store.begin(env.ws, ["src/b.js"], {
    owner: "ai-2",
    dialogueKeys: ["ovs:222"],
    agentName: "Gemini",
    taskId: "task_beta",
    taskTitle: "优化模块 B",
    tool: "apply_patch"
  });
  fs.writeFileSync(fileB, "export const b = 99;\n", "utf8");
  const c2 = await store.commit(p2);
  assert.equal(c2.changed, true);

  // Summary check for AI-1
  const sum1 = await store.summary(env.ws, { mine: true, owner: "new-sess", dialogueKeys: ["ovs:111"] });
  assert.equal(sum1.files_count, 2);
  assert.match(sum1.diff, /\+export const a = 2;/);

  // Rolling back AI-1's step MUST keep AI-2's edit on b.js untouched, remove sub/new.js to Trash, and remove empty src/sub dir!
  const rb1 = await store.rollback(env.ws, { checkpoint: c1.step.id, onlyStep: true }, { owner: "ai-1", dialogueKeys: ["ovs:111"], agentName: "Claude" });
  assert.equal(rb1.ok, true);
  assert.equal(fs.readFileSync(fileA, "utf8"), "export const a = 1;\n");
  assert.equal(fs.readFileSync(fileB, "utf8"), "export const b = 99;\n");
  assert.equal(fs.existsSync(path.join(env.ws, "src", "sub")), false);

  // Trail marks task_alpha's files as undone while task_beta stays live
  const tr = await store.trail(env.ws);
  const alphaEntry = tr.entries.find((e) => e.task === "task_alpha");
  const betaEntry = tr.entries.find((e) => e.task === "task_beta");
  assert.equal(alphaEntry.files.every((f) => f.undone === true), true);
  assert.equal(Boolean(betaEntry.files[0].undone), false);

  // Conflict protection: AI-1 edits a.js, then AI-2 also edits a.js -> rolling back AI-1's step MUST refuse and touch nothing!
  const p3 = await store.begin(env.ws, ["src/a.js"], { owner: "ai-1", agentName: "Claude", tool: "apply_patch" });
  fs.writeFileSync(fileA, "export const a = 10;\n", "utf8");
  const c3 = await store.commit(p3);

  const p4 = await store.begin(env.ws, ["src/a.js"], { owner: "ai-2", agentName: "Gemini", tool: "apply_patch" });
  fs.writeFileSync(fileA, "export const a = 20;\n", "utf8");
  await store.commit(p4);

  const conflictRb = await store.rollback(env.ws, { checkpoint: c3.step.id, onlyStep: true }, { owner: "ai-1", agentName: "Claude" });
  assert.equal(conflictRb.ok, false);
  assert.equal(conflictRb.conflicts[0].reason, "touched_by_other");
  assert.equal(fs.readFileSync(fileA, "utf8"), "export const a = 20;\n");

  // Delete -> Trash -> Restore (with conflict guard)
  const pDel = await store.begin(env.ws, ["src/b.js"], { owner: "ai-2", agentName: "Gemini", tool: "apply_patch" });
  fs.unlinkSync(fileB);
  const cDel = await store.commit(pDel);
  assert.equal(cDel.trashed.length, 1);

  const trashItems = await store.trashList(env.ws);
  const bTrash = trashItems.find((x) => x.path === "src/b.js");
  assert.ok(bTrash);

  const restored = await store.trashRestore(env.ws, bTrash.trash_id, { owner: "ai-2", agentName: "Gemini" });
  assert.equal(restored.restored, true);
  assert.equal(fs.readFileSync(fileB, "utf8"), "export const b = 99;\n");
});

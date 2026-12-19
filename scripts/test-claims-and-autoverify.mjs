import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { FileClaimStore } from "../recovered/shared/file-claims.mjs";
import { createOcVerifyRunner, extractVerifyIssues, ocVerifyAutoDetectConfig } from "../recovered/shared/oc-verify.mjs";

test("FileClaimStore: glob claims, bidirectional warnings, block mode & concurrent write alert", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-claims-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const ws = path.join(dir, "proj");
  fs.mkdirSync(ws, { recursive: true });

  let mode = "warn";
  const store = new FileClaimStore({ mode: () => mode, baseDir: path.join(dir, "store") });

  // Alice explicitly claims src/auth/**
  const c1 = store.claim(ws, { owner: "alice", dialogueKeys: ["ovs:a1"], agentName: "Alice", session: "sess-a", paths: ["src/auth/**"], note: "登录鉴权改造" });
  assert.equal(c1.claim.paths[0], "src/auth/**");

  // Bob touches src/auth/token.ts in warn mode -> warned, not blocked; Alice receives reverse notice!
  const gateWarn = store.checkBeforeWrite(ws, "bob", ["ovs:b1"], ["src/auth/token.ts"], "Bob");
  assert.equal(gateWarn.blocked, false);
  assert.match(gateWarn.text, /Alice/);
  const aliceNotices = store.drainNoticesFor("alice", ["ovs:a1"]);
  assert.equal(aliceNotices.length, 1);
  assert.match(aliceNotices[0], /Bob.*src\/auth\/token\.ts/);

  // Switch to block mode -> Bob's write to Alice's explicit claim is blocked!
  mode = "block";
  const gateBlock = store.checkBeforeWrite(ws, "bob", ["ovs:b1"], ["src/auth/login.ts"], "Bob");
  assert.equal(gateBlock.blocked, true);

  // Concurrent simultaneous writes in warn mode trigger bidirectional concurrent alert
  mode = "warn";
  const finishBob = store.beginWrite(ws, { owner: "bob", agentName: "Bob", paths: ["src/shared/util.ts"] });
  const finishCarol = store.beginWrite(ws, { owner: "carol", agentName: "Carol", paths: ["src/shared/util.ts"] });
  const warnBob = finishBob(true);
  const warnCarol = finishCarol(true);
  assert.match(warnBob, /Carol/);
  assert.match(warnCarol, /Bob/);

  // Disconnect session cleans up Alice's explicit claim
  assert.equal(store.releaseBySession(ws, "sess-a"), 1);
});

test("oc-verify: zero-config auto-detection & structured compiler/test issue extraction", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-verify-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  // 1. Auto-detect pnpm + typecheck, while ignoring heavy update.cjs script
  fs.writeFileSync(path.join(dir, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n", "utf8");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({
    name: "sample",
    scripts: {
      typecheck: "tsc --noEmit",
      lint: "node scripts/update.cjs"
    }
  }), "utf8");
  const autoCfg = ocVerifyAutoDetectConfig(dir);
  assert.ok(autoCfg);
  assert.equal(autoCfg.commands.length, 1);
  assert.equal(autoCfg.commands[0].run, "pnpm run typecheck");

  // 2. Structured issue extraction across ConPTY glued tsc, ESLint, Vitest, Rust & node_modules filtering
  const sampleLog = [
    "> node scripts/check.js src/index.ts(14,5): error TS2322: Type 'string' is not assignable to type 'number'.",
    "node_modules/pkg/index.ts(2,1): error TS1005: ';' expected.",
    "src/view.tsx",
    "  22:9  error  'unused' is defined but never used  @typescript-eslint/no-unused-vars",
    "error[E0308]: mismatched types",
    "  --> src/main.rs:41:12"
  ].join("\n");
  const issues = extractVerifyIssues(sampleLog);
  assert.equal(issues.length, 3);
  assert.deepEqual(issues[0], { file: "src/index.ts", line: 14, column: 5, code: "TS2322", message: "Type 'string' is not assignable to type 'number'." });
  assert.equal(issues[1].file, "src/view.tsx");
  assert.equal(issues[1].line, 22);
  assert.equal(issues[2].file, "src/main.rs");
  assert.equal(issues[2].code, "E0308");

  // 3. End-to-end runner with autoDetect enabled executing a real lightweight check
  const pyDir = path.join(dir, "sub");
  fs.mkdirSync(path.join(pyDir, ".allde"), { recursive: true });
  fs.writeFileSync(path.join(pyDir, ".allde", "verify.json"), JSON.stringify({
    commands: { check: `node -e "console.error('src/demo.ts(7,3): error TS2304: Cannot find name x.'); process.exit(1);"` }
  }), "utf8");
  const runner = createOcVerifyRunner({ autoDetect: () => true });
  const verdict = await runner.runNow(pyDir, ["src/demo.ts"]);
  assert.equal(verdict.ok, false);
  assert.match(verdict.text, /定位到的关键错误/);
  assert.match(verdict.text, /src\/demo\.ts:7:3 \[TS2304\]/);
});

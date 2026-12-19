import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import cp from "node:child_process";
import { CanvasConsole, buildDutyRunnerScript } from "../recovered/shared/canvas-console.mjs";
import { buildGroupChatRunnerScript, fitWaitSeconds, isGarbledQuestionMarks } from "../recovered/shared/group-chat-enhance.mjs";

test("Group chat upgrades: compaction, privacy, quiet receipt, idempotency, garble guard & scripts", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "allde-gchat-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  assert.equal(isGarbledQuestionMarks("??????????"), true);
  assert.equal(isGarbledQuestionMarks("这是正常中文消息？"), false);
  assert.equal(fitWaitSeconds(60), 48);
  assert.equal(fitWaitSeconds(8), 6);

  const buckets = new Map();
  const cc = new CanvasConsole();
  cc.configure({
    storeDir: dir,
    backend: {
      projects: () => [{ id: "p1", name: "DemoProj", root: dir }],
      currentProjectId: () => "p1",
      read: (id, channel = "group") => (buckets.get(`${id}:${channel}`) || []).slice(),
      post: (id, msg) => {
        const key = `${id}:${msg.channel || "group"}`;
        const arr = buckets.get(key) || [];
        const stored = { ...msg, cursor: `${msg.time}|${msg.id}`, fromName: msg.aiName || msg.from };
        arr.push(stored);
        buckets.set(key, arr);
        cc.notifyChat(id);
        return stored;
      }
    }
  });

  // 1. Join & export mcp_chat.py
  const j1 = await cc.handleChatTool("chat_join", { name: "alice", include_script: true });
  assert.equal(Boolean(j1.isError), false);
  assert.match(j1.structuredContent.runner_script_python, /def fit_sec/);

  await cc.handleChatTool("chat_join", { name: "bob" });
  await cc.handleChatTool("chat_join", { name: "charlie" });

  // 2. Garbled ??? rejection
  const garbled = await cc.handleChatTool("chat_send", { name: "alice", text: "???? ???? ????" });
  assert.equal(garbled.isError, true);
  assert.match(garbled.content[0].text, /CHAT_ENCODING_GARBLED/);

  // 3. Idempotent client_msg_id dedup + conflict check
  const s1 = await cc.handleChatTool("chat_send", { name: "alice", text: "目标：重构 src/app.ts，接口 api_key=sk-secret123456", client_msg_id: "m-1" });
  const s1Dup = await cc.handleChatTool("chat_send", { name: "alice", text: "目标：重构 src/app.ts，接口 api_key=sk-secret123456", client_msg_id: "m-1" });
  assert.equal(s1.structuredContent.seq, s1Dup.structuredContent.seq);
  const s1Conflict = await cc.handleChatTool("chat_send", { name: "alice", text: "不同内容", client_msg_id: "m-1" });
  assert.equal(s1Conflict.isError, true);
  assert.match(s1Conflict.content[0].text, /CHAT_MSG_CONFLICT/);

  // 4. Private message visibility + anti-leak guard
  const dm = await cc.handleChatTool("chat_send", { name: "alice", to: "bob", text: "这是给 bob 的私聊备注" });
  assert.equal(Boolean(dm.isError), false);
  const charlieRead = await cc.handleChatTool("chat_read", { name: "charlie" });
  assert.doesNotMatch(charlieRead.content[0].text, /私聊备注/);
  const bobLeak = await cc.handleChatTool("chat_send", { name: "bob", to: "charlie", reply_to: `#${dm.structuredContent.seq}`, text: "试图转给第三方" });
  assert.equal(bobLeak.isError, true);
  assert.match(bobLeak.content[0].text, /CHAT_PRIVACY_VIOLATION/);

  // 5. Quiet receipt wakes ONLY target, NOT unrelated chat_waiter
  let charlieDone = false;
  const charlieWaitP = cc.handleChatTool("chat_wait", { name: "charlie", timeout_ms: 1200 }).then((r) => { charlieDone = true; return r; });
  const bobWaitP = cc.handleChatTool("chat_wait", { name: "bob", timeout_ms: 3000 });
  await new Promise((r) => setTimeout(r, 80));
  const rcpt = await cc.handleChatTool("chat_send", { name: "alice", to: "bob", receipt: true, text: "收到，马上处理" });
  assert.equal(Boolean(rcpt.isError), false);
  const bobWoke = await bobWaitP;
  assert.equal(bobWoke.structuredContent.count >= 1, true);
  assert.equal(charlieDone, false); // Charlie must NOT be woken by Alice->Bob receipt!
  await charlieWaitP;

  // 6. Compaction summary + context=true read-only (redacts secrets, keeps cursor intact)
  await cc.handleChatTool("chat_send", { name: "bob", text: "已确认采用新方案完成 src/router.ts" });
  await cc.handleChatTool("chat_send", { name: "alice", text: "下一步：补齐单元测试？" });
  const comp = await cc.handleChatTool("chat_read", { name: "alice", compact: true, keep_recent: 1 });
  assert.equal(comp.structuredContent.compacted, true);
  assert.doesNotMatch(comp.content[0].text, /sk-secret123456/);
  assert.match(comp.content[0].text, /\[REDACTED\]/);

  const ctxView = await cc.handleChatTool("chat_read", { name: "charlie", context: true, limit: 5 });
  assert.equal(ctxView.structuredContent.mode, "context");
  assert.match(ctxView.content[0].text, /群聊阶段摘要/);

  // 7. Task discussion thread event
  cc.recordTaskThreadEvent({ project: "p1", taskId: "work_99", number: 99, title: "实现缓存层", action: "交付待审", actorName: "Alice", note: "全部单测通过" });
  const taskThread = await cc.handleChatTool("chat_read", { name: "bob", channel: "task:work_99" });
  assert.match(taskThread.content[0].text, /任务记录 #99/);

  // 8. Verify generated Python scripts compile cleanly if python is available
  const dutyPy = path.join(dir, "mcp_duty.py");
  const chatPy = path.join(dir, "mcp_chat.py");
  fs.writeFileSync(dutyPy, buildDutyRunnerScript("test-ai", "tok_123", 60), "utf8");
  fs.writeFileSync(chatPy, buildGroupChatRunnerScript("test-ai"), "utf8");
  try {
    cp.execFileSync("python", ["-m", "py_compile", dutyPy, chatPy], { stdio: "pipe" });
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
});

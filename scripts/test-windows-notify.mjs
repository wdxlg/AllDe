import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
globalThis.require ??= createRequire(import.meta.url);

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
globalThis.__dirname ??= path.join(root, "recovered", "esm", "000-extension.js");

const {
  ALLDE_WINDOWS_APP_ID,
  ALLDE_WINDOWS_DISPLAY_NAME,
  SEND_NOTIFICATION_TOOL,
  SEND_NOTIFICATION_TOOL_NAME,
  NotificationRateLimiter,
  normalizeSendNotificationInput,
  resolveAllDeIconPaths,
  sendWindowsNotification,
  formatSendNotificationForModel
} = await import("../recovered/shared/windows-notify.mjs");
const {
  filterLazyBridgeTools,
  searchLazyBridgeTools,
  describeLazyBridgeTools
} = await import("../recovered/shared/bridge-lazy-tools.mjs");
const { DESKTOP_LEGACY_TOOL_MAP } = await import("../recovered/shared/desktop-control.mjs");
const { ocToolIconName } = await import("../recovered/shared/allde-reply-enhance.mjs");
const {
  BRIDGE_TOOL_DEFINITIONS,
  CHAT_BRIDGE_CONTROL_TOOL_NAMES,
  OC_PERMISSION_ALWAYS_ALLOWED
} = await import("../recovered/esm/000-extension.js/module-0140.mjs");
const { bridgePresentation } = await import("../recovered/esm/000-extension.js/module-0153.mjs");
const { validateToolInput } = await import("../recovered/esm/000-extension.js/module-0041.mjs");

test("normalizeSendNotificationInput handles canonical fields, aliases, and bounds", () => {
  const normalized = normalizeSendNotificationInput({
    subject: "  编译打包完成  ",
    body: "AllDe 已打包完成并校验通过。",
    level: "WARN",
    mute: true,
    buttons: ["查看产物", "  ", "打开目录", "按钮3", "按钮4", "按钮5", "超出忽略"],
    timeout_seconds: 15.6,
    tag: "build done"
  });
  assert.equal(normalized.title, "编译打包完成");
  assert.equal(normalized.message, "AllDe 已打包完成并校验通过。");
  assert.equal(normalized.kind, "warning");
  assert.equal(normalized.silent, true);
  assert.deepEqual(normalized.actions, ["查看产物", "打开目录", "按钮3", "按钮4", "按钮5"]);
  assert.equal(normalized.wait_seconds, 16);
  assert.equal(normalized.dedupe_key, "build_done");
  assert.doesNotThrow(() => validateToolInput(SEND_NOTIFICATION_TOOL.name, SEND_NOTIFICATION_TOOL.inputSchema, normalized));

  const longInput = normalizeSendNotificationInput({
    title: "T".repeat(200),
    message: "M".repeat(800),
    wait_seconds: 999
  });
  assert.equal(longInput.title.length, 120);
  assert.equal(longInput.message.length, 500);
  assert.equal(longInput.wait_seconds, 120);
});

test("sendWindowsNotification delivers via Electron native toast (fire-and-forget & actionable wait)", async () => {
  const calls = [];
  const res1 = await sendWindowsNotification(
    { title: "打包完成", message: "产物已生成", silent: true },
    {
      owner: "owner-a",
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async (cmd, payload) => {
        calls.push({ cmd, payload });
        return { supported: true, delivered: true, clicked: false };
      }
    }
  );
  assert.equal(res1.status, "sent");
  assert.equal(res1.channel, "electron_toast");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, "allde.notify.os");
  assert.equal(calls[0].payload.wait, false);
  assert.equal(calls[0].payload.keepOnFocus, true);
  assert.equal(calls[0].payload.silent, true);
  assert.match(formatSendNotificationForModel(res1), /Windows 原生通知/);

  const res2 = await sendWindowsNotification(
    { title: "是否发布", message: "全部测试已通过", actions: ["立即发布", "暂不"], wait_seconds: 30 },
    {
      owner: "owner-b",
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async (_cmd, payload) => {
        assert.equal(payload.wait, true);
        assert.equal(payload.timeoutMs, 30000);
        assert.ok(payload.cancelKey);
        return { supported: true, clicked: true, actionIndex: 0 };
      }
    }
  );
  assert.equal(res2.status, "sent");
  assert.equal(res2.clicked, true);
  assert.equal(res2.action_index, 0);
  assert.equal(res2.action, "立即发布");
  assert.match(formatSendNotificationForModel(res2), /立即发布/);

  const res3 = await sendWindowsNotification(
    { title: "等待确认", message: "超时测试", wait_seconds: 5 },
    {
      owner: "owner-c",
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async () => ({ supported: true, delivered: true, clicked: false, timedOut: true })
    }
  );
  assert.equal(res3.timed_out, true);
  assert.match(formatSendNotificationForModel(res3), /通知中心/);
});

test("sendWindowsNotification falls back to Windows PowerShell toast and then VS Code window message", async () => {
  let psPayload = null;
  const fallbackRes = await sendWindowsNotification(
    { title: "离线任务完成", message: "自动化巡检已完成", kind: "warning" },
    {
      owner: "owner-fb1",
      platform: "win32",
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async () => ({ supported: false, clicked: false }),
      windowsFallback: async (payload) => {
        psPayload = payload;
        return { ok: true, channel: "windows_toast" };
      }
    }
  );
  assert.equal(fallbackRes.status, "sent");
  assert.equal(fallbackRes.channel, "windows_toast");
  assert.equal(psPayload.title, "离线任务完成");
  assert.equal(psPayload.kind, "warning");
  assert.equal(psPayload.appId, "AllDe.AllDe");
  assert.equal(psPayload.displayName, "AllDe");
  assert.ok(psPayload.iconPath && psPayload.iconPath.endsWith("code_150x150.png"));
  assert.ok(psPayload.icoPath && psPayload.icoPath.endsWith("code.ico"));

  const icons = resolveAllDeIconPaths();
  assert.equal(ALLDE_WINDOWS_APP_ID, "AllDe.AllDe");
  assert.equal(ALLDE_WINDOWS_DISPLAY_NAME, "AllDe");
  assert.equal(fs.existsSync(icons.iconPath), true);
  assert.equal(fs.existsSync(icons.icoPath), true);
  const notifySrc = fs.readFileSync(path.join(root, "recovered/shared/windows-notify.mjs"), "utf8");
  assert.doesNotMatch(notifySrc, /1AC14E77-02E7-4E5D-B744-2EB1AE5198B7/i);

  let shown = null;
  const windowRes = await sendWindowsNotification(
    { title: "异常警告", message: "数据库连接断开", kind: "error" },
    {
      owner: "owner-fb2",
      platform: "win32",
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async () => { throw new Error("command not registered"); },
      windowsFallback: async () => ({ ok: false, error: "disabled" }),
      showWindowMessage: (kind, text) => { shown = { kind, text }; }
    }
  );
  assert.equal(windowRes.status, "sent");
  assert.equal(windowRes.channel, "vscode_message");
  assert.equal(shown.kind, "error");
  assert.match(shown.text, /异常警告：数据库连接断开/);
});

test("sendWindowsNotification rate limiter suppresses rapid duplicates and bursts", async () => {
  let now = 1_000_000;
  const limiter = new NotificationRateLimiter({ windowMs: 60_000, maxPerWindow: 3, duplicateWindowMs: 3_000 });
  const deps = {
    owner: "owner-rl",
    rateLimiter: limiter,
    now: () => now,
    executeCommand: async () => ({ supported: true, delivered: true, clicked: false })
  };

  const r1 = await sendWindowsNotification({ title: "进度", message: "构建成功" }, deps);
  assert.equal(r1.status, "sent");

  now += 500;
  const rDup = await sendWindowsNotification({ title: "进度", message: "构建成功" }, deps);
  assert.equal(rDup.status, "suppressed");
  assert.equal(rDup.reason, "duplicate");

  now += 4_000;
  const r2 = await sendWindowsNotification({ title: "进度", message: "任务 2 完成" }, deps);
  const r3 = await sendWindowsNotification({ title: "进度", message: "任务 3 完成" }, deps);
  const rBurst = await sendWindowsNotification({ title: "进度", message: "任务 4 完成" }, deps);
  assert.equal(r2.status, "sent");
  assert.equal(r3.status, "sent");
  assert.equal(rBurst.status, "suppressed");
  assert.equal(rBurst.reason, "rate_limited");

  const empty = await sendWindowsNotification({ message: "   " }, deps);
  assert.equal(empty.status, "error");
  assert.equal(empty.error_code, "INVALID_ARGUMENT");
});

test("send_notification is wired across Bridge, Lazy Mode, Permissions, Agent Host, and UI", () => {
  assert.equal(SEND_NOTIFICATION_TOOL_NAME, "send_notification");
  assert.equal(BRIDGE_TOOL_DEFINITIONS.some((t) => t.name === "send_notification"), true);
  assert.equal(CHAT_BRIDGE_CONTROL_TOOL_NAMES.has("send_notification"), true);
  assert.equal(OC_PERMISSION_ALWAYS_ALLOWED.has("send_notification"), true);
  assert.equal(DESKTOP_LEGACY_TOOL_MAP.Notification, "send_notification");
  assert.equal(ocToolIconName("send_notification"), "bell");

  const lazyList = filterLazyBridgeTools(BRIDGE_TOOL_DEFINITIONS);
  assert.equal(lazyList.some((t) => t.name === "send_notification"), false);
  const hits = searchLazyBridgeTools(BRIDGE_TOOL_DEFINITIONS, "windows 提示");
  assert.equal(hits[0]?.name, "send_notification");
  const aliasDesc = describeLazyBridgeTools(BRIDGE_TOOL_DEFINITIONS, ["windows_notify", "toast"]);
  assert.equal(aliasDesc.tools[0]?.name, "send_notification");

  const card = bridgePresentation("send_notification", { title: "构建完毕", message: "已生成新版 AllDe" }, "ok", { status: "sent" }, false);
  assert.equal(card.kind, "progress");
  assert.match(card.title, /构建完毕/);

  const catalogSrc = fs.readFileSync(path.join(root, "recovered/esm/002-agent-host.js/agent-tool-catalog.mjs"), "utf8");
  assert.match(catalogSrc, /"send_notification"/);
  assert.match(catalogSrc, /id:\s*"notify"/);

  const wbPermSrc = fs.readFileSync(path.join(root, "recovered/esm/027-workbench.desktop.main.js/module-2812.mjs"), "utf8");
  assert.match(wbPermSrc, /OC_PERMISSION_ALWAYS_NAMES[\s\S]*?"send_notification"/);

  const mainToastSrc = fs.readFileSync(path.join(root, "recovered/esm/006-main.js/module-0156.mjs"), "utf8");
  assert.match(mainToastSrc, /keepOnFocusToastIds/);

  const cmdToastSrc = fs.readFileSync(path.join(root, "recovered/esm/027-workbench.desktop.main.js/allde-automation-commands.mjs"), "utf8");
  assert.match(cmdToastSrc, /keepOnFocus/);
  assert.match(cmdToastSrc, /timeoutMs/);
});

test("subagent notifications are blocked (proactive & passive) and proactive defaults are strictly anti-spam", async () => {
  // 1. Subagent calling sendWindowsNotification is hard-suppressed without invoking OS toast
  let invoked = 0;
  const subRes = await sendWindowsNotification(
    { title: "子代理完成", message: "已完成检索" },
    {
      owner: "sub-owner",
      isSubagent: true,
      rateLimiter: new NotificationRateLimiter(),
      executeCommand: async () => {
        invoked += 1;
        return { supported: true, delivered: true, clicked: false };
      }
    }
  );
  assert.equal(invoked, 0);
  assert.equal(subRes.status, "suppressed");
  assert.equal(subRes.reason, "subagent_blocked");
  assert.match(formatSendNotificationForModel(subRes), /子代理不允许/);

  // 2. Stricter default rate limiter prevents unsolicited notification spam
  const defaultLimiter = new NotificationRateLimiter();
  assert.equal(defaultLimiter.maxPerWindow, 3);
  assert.equal(defaultLimiter.windowMs, 120_000);
  assert.equal(defaultLimiter.duplicateWindowMs, 30_000);

  // 3. Agent Host strips send_notification from subagents and defers it from main CORE_TOOL_NAMES
  const { buildAgentToolCatalog } = await import("../recovered/esm/002-agent-host.js/agent-tool-catalog.mjs");
  const mockClient = {
    async listTools() {
      const names = [
        "read_files", "apply_patch", "list_directory", "find_files", "search_files", "run_command",
        "get_command_output", "send_command_input", "cancel_command", "list_commands", "wait",
        "get_diagnostics", "lsp", "present_files", "read_image", "see_now", "send_notification",
        ...Array.from({ length: 12 }, (_, i) => `mcp_demo_tool_${i}`)
      ];
      return { tools: names.map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) };
    }
  };
  const mainCat = await buildAgentToolCatalog({ model: "main-model" }, mockClient);
  assert.equal(mainCat.availableToolNames.has("send_notification"), true);
  assert.equal(mainCat.tools.some((t) => t.function.name === "send_notification"), false);
  const subCat = await buildAgentToolCatalog({ model: "sub-model", subagentSession: { id: "sub_test", parentID: null, depth: 1 } }, mockClient);
  assert.equal(subCat.availableToolNames.has("send_notification"), false);
  assert.equal(subCat.tools.some((t) => t.function.name === "send_notification"), false);

  // 4. Workbench & Sessions passive notifiers filter out subagent sessions and mirrored subagent turns
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2789.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2764.mjs"
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(src, /function isSubagentSessionUri/);
    assert.match(src, /function isSubagentChatNotificationTarget/);
    assert.match(src, /alldeChildTurn/);
    assert.match(src, /alldeChild/);
  }
  for (const rel of [
    "recovered/esm/027-workbench.desktop.main.js/module-2790.mjs",
    "recovered/esm/018-sessions.desktop.main.js/module-2765.mjs"
  ]) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    assert.match(src, /isSubagentChatNotificationTarget/);
  }
  const sessWinSrc = fs.readFileSync(path.join(root, "recovered/esm/018-sessions.desktop.main.js/module-3727.mjs"), "utf8");
  assert.match(sessWinSrc, /isSubagentSessionUri/);
  const badgeSrc = fs.readFileSync(path.join(root, "recovered/esm/027-workbench.desktop.main.js/allde-chat-taskbar-badge.mjs"), "utf8");
  assert.match(badgeSrc, /isSubagentSessionKey/);
  const bridgeSrc = fs.readFileSync(path.join(root, "recovered/esm/000-extension.js/module-0143.mjs"), "utf8");
  assert.match(bridgeSrc, /isSubagent/);
});

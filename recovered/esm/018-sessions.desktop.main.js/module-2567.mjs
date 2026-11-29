// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/actions/openCodeSharedChatActions.ts
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IChatService } from "./module-0973.mjs";
import { ChatViewPaneTarget, IChatWidgetService } from "./module-0982.mjs";
import { IHostService } from "./module-1118.mjs";
import { INotificationService } from "./module-0336.mjs";
import { URI } from "./module-0032.mjs";
import { revive } from "./module-0265.mjs";
import { generateUuid } from "./module-0190.mjs";
import { mainWindow } from "./module-0002.mjs";


// src/vs/workbench/contrib/chat/browser/actions/openCodeSharedChatActions.ts
CommandsRegistry.registerCommand("opencode.chat.openSharedSession", async (accessor, key3) => {
  if (typeof key3 !== "string" || !/^[a-f0-9]{64}$/.test(key3)) throw new Error("Invalid shared chat key.");
  const commands = accessor.get(ICommandService);
  const chatService = accessor.get(IChatService);
  const widgetService = accessor.get(IChatWidgetService);
  const host = accessor.get(IHostService);
  const notifications = accessor.get(INotificationService);
  const reply = await commands.executeCommand("opencode.workspaceHub.prepareContinuation", key3);
  if (!reply?.data || !Array.isArray(reply.data.requests)) throw new Error("Shared chat data is unavailable.");
  const resource = URI.parse(reply.sessionResource);
  const existing = chatService.getSession(resource);
  if (existing?.requestInProgress.get()) throw new Error("\u539F\u7A97\u53E3\u4ECD\u5728\u751F\u6210\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u3002");
  if (existing && reply.wasOwner) {
    await widgetService.openSession(resource, ChatViewPaneTarget);
  } else {
    const data = revive(reply.data);
    const recovered = existing ? { ...data, sessionId: generateUuid(), creationDate: Date.now(), customTitle: `${data.customTitle || "\u5171\u4EAB\u804A\u5929"} \xB7 \u6062\u590D`, inputState: void 0, pendingRequests: void 0 } : { ...data, inputState: void 0, pendingRequests: void 0 };
    const ref = chatService.loadSessionFromData(recovered, "OpenCode#sharedChatContinue");
    try {
      await widgetService.openSession(ref.object.sessionResource, ChatViewPaneTarget);
    } finally {
      ref.dispose();
    }
    if (existing) notifications.info("\u5DF2\u4ECE\u5171\u4EAB\u8BB0\u5F55\u6062\u590D\u4E3A\u65B0\u4F1A\u8BDD\uFF0C\u65E7\u4F1A\u8BDD\u4FDD\u6301\u4E0D\u53D8\u3002");
  }
  await host.focus(mainWindow, { mode: 2 /* Force */ });
});

CommandsRegistry.registerCommand("opencode.chat.focusWindow", async (accessor) => {
  await accessor.get(IHostService).focus(mainWindow, { mode: 2 /* Force */ });
});

CommandsRegistry.registerCommand("opencode.chat.ensureSharedSync", (accessor) => {
  accessor.get(IChatService);
  return true;
});

// web-remote-2-20261122：网页端审批。列出本窗口所有聊天会话里正在等待确认的工具调用 / MCP 请求，
// 并用与电脑上确认卡片相同的方式处理（允许 = state.confirm({type: UserAction})，拒绝 = 跳过 {type: Skipped}；
// MCP elicitation = accept(true) / reject()）。网页端（扩展 web-remote.mjs）只对网页发起的回合调用 resolve。
function ocWrConfirmText(value2) {
  if (typeof value2 === "string") return value2;
  if (value2 && typeof value2 === "object" && typeof value2.value === "string") return value2.value;
  return "";
}
function ocWrConfirmClip(text, max) {
  const s = String(text ?? "");
  return s.length > max ? s.slice(0, max) + "\u2026" : s;
}
function ocWrPendingConfirmations(model) {
  const out = [];
  const requests = typeof model?.getRequests === "function" ? model.getRequests() : [];
  for (const request2 of requests.slice(-3)) {
    if (!request2?.response || request2.response.isComplete) continue;
    const parts = request2?.response?.response?.value;
    if (!Array.isArray(parts)) continue;
    parts.forEach((part, index) => {
      if (part?.kind === "toolInvocation") {
        const state = part.state?.get?.();
        if (!state || state.type !== 1 && state.type !== 3 || typeof state.confirm !== "function") return;
        out.push({ request: request2, part, index, state, kind: state.type === 3 ? "post" : "tool" });
      } else if (part?.kind === "elicitation2" && part.state?.get?.() === "pending" && typeof part.accept === "function") {
        out.push({ request: request2, part, index, kind: "elicitation" });
      } else if (part?.kind === "questionCarousel" && !part.isUsed && Array.isArray(part.questions) && part.questions.length > 0) {
        out.push({ request: request2, part, index, kind: "question" });
      }
    });
  }
  return out;
}
function ocWrDescribeConfirmation(entry, sessionResource) {
  const { request: request2, part, index, state, kind } = entry;
  let title = "", message = "", detail = "", customOptions = false;
  let questions = [];
  if (kind === "question") {
    title = ocWrConfirmText(part.message) || (part.questions.length > 1 ? `请回答 ${part.questions.length} 个问题` : (ocWrConfirmText(part.questions[0]?.message || part.questions[0]?.title) || "请确认问题"));
    questions = part.questions.map((q, qi) => ({
      id: String(q.id ?? `q_${qi}`),
      type: String(q.type || "singleSelect"),
      title: ocWrConfirmClip(ocWrConfirmText(q.message ?? q.title), 500),
      detail: (() => {
        const dm = ocWrConfirmText(q.detailedMessage);
        const tt = ocWrConfirmText(q.message ?? q.title);
        return dm && dm.trim() !== tt.trim() ? ocWrConfirmClip(dm, 1500) : "";
      })(),
      required: Boolean(q.required),
      allowFreeform: q.allowFreeformInput !== false,
      defaultValue: q.defaultValue,
      options: Array.isArray(q.options) ? q.options.map((o, oi) => ({
        id: String(o.id ?? `opt_${oi}`),
        label: ocWrConfirmClip(ocWrConfirmText(o.label), 300),
        description: ocWrConfirmClip(ocWrConfirmText(o.description), 400),
        value: o.value
      })) : []
    }));
  } else if (kind === "elicitation") {
    title = ocWrConfirmText(part.title) || "MCP \u8BF7\u6C42";
    message = ocWrConfirmText(part.message);
    detail = ocWrConfirmText(part.subtitle);
  } else {
    const cm = kind === "tool" && state.confirmationMessages ? state.confirmationMessages : {};
    title = ocWrConfirmText(cm.title) || ocWrConfirmText(part.invocationMessage) || String(part.toolId || "\u5DE5\u5177");
    if (kind === "post") title = "\u786E\u8BA4\u5DE5\u5177\u7ED3\u679C\uFF1A" + title;
    message = ocWrConfirmText(cm.message);
    customOptions = Array.isArray(cm.customOptions) && cm.customOptions.length > 0;
    const sd = part.toolSpecificData;
    if (sd && sd.kind === "terminal") {
      detail = ocWrConfirmText(sd.commandLine?.toolEdited) || ocWrConfirmText(sd.commandLine?.userEdited) || ocWrConfirmText(sd.commandLine?.original) || ocWrConfirmText(sd.commandLine);
    } else if (kind === "tool" && state.parameters !== void 0) {
      try { detail = typeof state.parameters === "string" ? state.parameters : JSON.stringify(state.parameters, null, 2); } catch { detail = ""; }
    }
  }
  return {
    sessionResource,
    requestId: String(request2?.id || ""),
    requestText: ocWrConfirmClip(ocWrConfirmText(request2?.message?.text ?? request2?.message), 4e3),
    requestTime: typeof request2?.timestamp === "number" ? request2.timestamp : void 0,
    id: String(part.resolveId || part.toolCallId || part.id || `${request2?.id || "r"}#${index}`),
    ...(questions.length ? { questions } : {}),
    kind,
    toolId: String(part.toolId || ""),
    title: ocWrConfirmClip(title, 400),
    message: ocWrConfirmClip(message, 4e3),
    detail: ocWrConfirmClip(detail, 6e3),
    customOptions
  };
}
CommandsRegistry.registerCommand("opencode.chat.pendingConfirmations", (accessor) => {
  const chatService = accessor.get(IChatService);
  const items = [];
  for (const model of chatService.chatModels?.get?.() ?? []) {
    if (!model?.sessionResource) continue;
    const resource = model.sessionResource.toString();
    for (const entry of ocWrPendingConfirmations(model)) items.push(ocWrDescribeConfirmation(entry, resource));
  }
  return { supported: true, items };
});
CommandsRegistry.registerCommand("opencode.chat.resolveConfirmation", async (accessor, args) => {
  if (!args || typeof args.sessionResource !== "string" || typeof args.id !== "string") throw new Error("Invalid confirmation reference.");
  const chatService = accessor.get(IChatService);
  const model = chatService.getSession(URI.parse(args.sessionResource));
  if (!model) return false;
  const entry = ocWrPendingConfirmations(model).find((e) => ocWrDescribeConfirmation(e, args.sessionResource).id === args.id);
  if (!entry) return false;
  const allow = args.allow === true;
  const widgetService = accessor.get(IChatWidgetService);
  const flushStateColors = () => {
    try { entry.request?.response?._onDidChange?.fire?.({ reason: "questionAnswered" }); } catch {}
    try { entry.request?.response?.confirmationAdjustedTimestamp?.get?.(); } catch {}
    try { globalThis.__ocRefreshBridgeTasksNow?.(); } catch {}
    try { globalThis.__ocRefreshSessionStateColors?.(); } catch {}
  };
  if (entry.kind === "question") {
    const carousel = entry.part;
    if (carousel.isUsed) return false;
    const answersRecord = allow && args.answers && typeof args.answers === "object" ? args.answers : void 0;
    carousel.data = answersRecord ?? {};
    carousel.isUsed = true;
    try { carousel.draftAnswers = void 0; carousel.draftCurrentIndex = void 0; } catch {}
    try { carousel.completion?.complete?.({ answers: answersRecord }); } catch {}
    if (carousel.resolveId && entry.request?.id) {
      try { chatService.notifyQuestionCarouselAnswer(entry.request.id, carousel.resolveId, answersRecord); } catch {}
    }
    const cKey = carousel.resolveId ?? `${entry.request?.id ?? ""}_${entry.index}`;
    for (const w of widgetService.getAllWidgets?.() ?? []) {
      if (w?.viewModel?.sessionResource?.toString?.() === args.sessionResource) {
        try { w.input?.clearQuestionCarousel?.(void 0, cKey); } catch {}
      }
    }
    flushStateColors();
    return true;
  }
  if (entry.kind === "elicitation") {
    if (allow) await entry.part.accept(true);
    else if (typeof entry.part.reject === "function") await entry.part.reject();
    else return false;
    return true;
  }
  if (entry.kind === "tool" && allow && Array.isArray(entry.state.confirmationMessages?.customOptions) && entry.state.confirmationMessages.customOptions.length) return false;
  entry.state.confirm(allow ? { type: 4 /* UserAction */ } : { type: 5 /* Skipped */ });
  flushStateColors();
  return true;
});
export {};

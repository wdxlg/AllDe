// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/actions/allDeSharedChatActions.ts
import { MarkdownString } from "./module-0462.mjs";
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { WorkbenchPhase, registerWorkbenchContribution2 } from "./module-0870.mjs";
import { IChatSpeechToTextService } from "./module-1348.mjs";
import { getDictationContextMenuActions } from "./module-2081.mjs";
import { IContextMenuService } from "./module-0488.mjs";
import { IKeybindingService } from "./module-0352.mjs";
import { IChatService } from "./module-0972.mjs";
import { ChatViewPaneTarget, IChatWidgetService } from "./module-0981.mjs";
import { IHostService } from "./module-1117.mjs";
import { INativeHostService } from "./module-2591.mjs";
import { INotificationService } from "./module-0336.mjs";
import { URI } from "./module-0032.mjs";
import { revive } from "./module-0265.mjs";
import { generateUuid } from "./module-0190.mjs";
import { mainWindow } from "./module-0002.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ILanguageModelsService } from "./module-0967.mjs";
import { buildModelToProviderGroupMap } from "./module-2188.mjs";
import { ocPickerModelEntries } from "./module-2192.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IEditorService } from "./module-0934.mjs";
import { IEditorGroupsService } from "./module-0933.mjs";
import { IWorkbenchLayoutService } from "./module-1118.mjs";
import { EditorExtensions, EditorResourceAccessor } from "./module-0925.mjs";
import { EditorInput } from "./module-0928.mjs";
import { EditorPane } from "./module-1089.mjs";
import { EditorPaneDescriptor } from "./module-1084.mjs";
import { Registry } from "./module-0090.mjs";
import { SyncDescriptor } from "./module-0134.mjs";
import { ITelemetryService } from "./module-0093.mjs";
import { IThemeService } from "./module-0287.mjs";
import { IStorageService } from "./module-0512.mjs";
import { Range2 } from "./module-0106.mjs";
import { CancellationTokenSource } from "./module-0025.mjs";
import { TerminalContext } from "./module-2167.mjs";
import { ITerminalService } from "./module-1149.mjs";
import { IMarkerService } from "./module-0560.mjs";
import { ISearchService } from "./module-0999.mjs";
import { QueryBuilder } from "./module-1312.mjs";
import { getWorkspaceSymbols } from "./module-1216.mjs";
import { IWorkspaceContextService } from "./module-0509.mjs";
import { ILabelService } from "./module-0641.mjs";
import { localize } from "./module-0001.mjs";
import { formatTokenCount } from "./module-0040.mjs";
import { buildAiPeerAttachment, recordAiPeerTurnMeta, extractResponseMarkdown } from "./allde-workbench-bridge.mjs";


// src/vs/workbench/contrib/chat/browser/actions/allDeSharedChatActions.ts
// A child owns a real panel chat. Importing its transcript must never execute a
// prompt, change the parent chat, or change the default model for new chats.
CommandsRegistry.registerCommand("allde.chat.subagentSession", async (accessor, data) => {
  const chats = accessor.get(IChatService), widgets = accessor.get(IChatWidgetService);
  const commands = accessor.get(ICommandService), models = accessor.get(ILanguageModelsService);
  const owner = "AllDe#subagent";
  const existing = data.resource && URI.parse(data.resource);
  if (!data.open && !existing) return;
  const ref = existing ? await chats.acquireOrRestoreLocalSession(existing, owner)
    : chats.startNewLocalSession("panel", {canUseTools:true, debugOwner:owner});
  if (!ref) return;
  try {
    const model = ref.object, resource = model.sessionResource;
    let selected;
    if (!existing) {
      const ids = [...models.getLanguageModelIds()];
      const candidates = ids.map(identifier=>({identifier,metadata:models.lookupLanguageModel(identifier)}))
        .filter(x=>x.metadata && x.metadata.isUserSelectable !== false);
      if (data.ref?.id) {
        selected = candidates.find(({metadata:m,identifier})=>m.vendor===data.ref.vendor && (m.id===data.ref.id || identifier===data.ref.id));
      } else if (!data.team) {
        const matches = candidates.filter(({metadata:m})=>m.name===data.model || m.family===data.model);
        if (matches.length===1) selected=matches[0];
      }
      if (!selected && !data.team) throw Error("子代理原模型不可用，请先恢复对应的提供商或值守连接。");
      if (data.root) await commands.executeCommand("allde.chat.webWorkspace", {
        action:"set",sessionResource:resource.toString(),entry:{kind:"folder",path:data.root}
      });
      if (selected) model.inputModel.setState({selectedModel:selected, mode:{kind:"agent",id:"agent"}});
      chats.setSessionTitle(resource,data.name);
    }
    if (!model.requestInProgress.get()) {
      const prior = new Map(model.getRequests().map(req=>[req.response?.result?.metadata?.alldeChildTurn,req.response]));
      for (const turn of data.turns || []) {
        const prev = prior.get(turn.key);
        if (!prev) {
          await chats.addCompleteRequest(resource,turn.prompt,void 0,0,{
            message:turn.answer,result:{metadata:{allde:true,alldeChildTurn:turn.key}}
          });
        } else if (prev.response.toString() !== turn.answer && !prev.shouldBeRemovedOnSend) {
          prev.response.clear();
          prev.updateContent({kind:"markdownContent",content:new MarkdownString(turn.answer)},false);
        }
      }
    }
    if (data.open) {
      const widget = await widgets.openSession(resource,ChatViewPaneTarget,{revealIfOpened:true});
      if (!widget) throw Error("未能打开子代理对话。");
      if (selected) widget.input.setCurrentLanguageModel(selected,true,false);
      widget.focusInput?.();
    }
    return resource.toString();
  } finally { ref.dispose(); }
});

function ocRecoverInputStateFromRequests(data, lms) {
  if (data?.inputState?.selectedModel?.identifier) return data.inputState;
  const reqs = Array.isArray(data?.requests) ? data.requests : [];
  for (let i = reqs.length - 1; i >= 0; i -= 1) {
    const mid = typeof reqs[i]?.modelId === "string" ? reqs[i].modelId.trim() : "";
    if (!mid) continue;
    const liveMeta = lms?.lookupLanguageModel?.(mid);
    const slash = mid.indexOf("/");
    const vendor = slash > 0 ? mid.slice(0, slash) : "allde";
    const rawId = slash > 0 ? mid.slice(slash + 1) : mid;
    let fallbackName = typeof reqs[i]?.ocModelLabel === "string" && reqs[i].ocModelLabel.trim() ? reqs[i].ocModelLabel.trim() : "";
    if (!fallbackName) {
      const sep = rawId.indexOf("::");
      let tail = sep >= 0 ? rawId.slice(sep + 2) : rawId;
      try { tail = decodeURIComponent(tail); } catch {}
      fallbackName = tail || mid;
    }
    const metadata = liveMeta ?? {
      extension: { value: "allde.allde", _lower: "allde.allde" },
      name: fallbackName,
      id: rawId,
      vendor,
      version: "1",
      family: rawId,
      maxInputTokens: 128e3,
      maxOutputTokens: 16384,
      isUserSelectable: true,
      isDefaultForLocation: {},
      modelPickerCategory: void 0,
      capabilities: { agentMode: true, toolCalling: true }
    };
    return {
      inputText: "",
      attachments: [],
      mode: { id: "agent", kind: "agent" },
      selections: [],
      contrib: {},
      selectedModel: { identifier: mid, metadata }
    };
  }
  return void 0;
}
CommandsRegistry.registerCommand("allde.chat.openSharedSession", async (accessor, key3) => {
  if (typeof key3 !== "string" || !/^[a-f0-9]{64}$/.test(key3)) throw new Error("Invalid shared chat key.");
  const commands = accessor.get(ICommandService);
  const chatService = accessor.get(IChatService);
  const widgetService = accessor.get(IChatWidgetService);
  const lms = accessor.get(ILanguageModelsService);
  const host = accessor.get(IHostService);
  const notifications = accessor.get(INotificationService);
  const reply = await commands.executeCommand("allde.workspaceHub.prepareContinuation", key3);
  if (!reply?.data || !Array.isArray(reply.data.requests)) throw new Error("Shared chat data is unavailable.");
  const resource = URI.parse(reply.sessionResource);
  const existing = chatService.getSession(resource);
  if (existing?.requestInProgress.get()) throw new Error("\u539F\u7A97\u53E3\u4ECD\u5728\u751F\u6210\uFF0C\u8BF7\u7B49\u5F85\u5B8C\u6210\u3002");
  if (existing && reply.wasOwner) {
    await widgetService.openSession(resource, ChatViewPaneTarget);
  } else {
    const data = revive(reply.data);
    const recoveredInput = ocRecoverInputStateFromRequests(data, lms);
    const recovered = existing ? { ...data, sessionId: generateUuid(), creationDate: Date.now(), customTitle: `${data.customTitle || "\u5171\u4EAB\u804A\u5929"} \xB7 \u6062\u590D`, inputState: recoveredInput, pendingRequests: void 0 } : { ...data, inputState: recoveredInput, pendingRequests: void 0 };
    const ref = chatService.loadSessionFromData(recovered, "AllDe#sharedChatContinue");
    try {
      await widgetService.openSession(ref.object.sessionResource, ChatViewPaneTarget);
    } finally {
      ref.dispose();
    }
    if (existing) notifications.info("\u5DF2\u4ECE\u5171\u4EAB\u8BB0\u5F55\u6062\u590D\u4E3A\u65B0\u4F1A\u8BDD\uFF0C\u65E7\u4F1A\u8BDD\u4FDD\u6301\u4E0D\u53D8\u3002");
  }
  await host.focus(mainWindow, { mode: 2 /* Force */ });
});

CommandsRegistry.registerCommand("allde.chat.focusWindow", async (accessor) => {
  await accessor.get(IHostService).focus(mainWindow, { mode: 2 /* Force */ });
});

CommandsRegistry.registerCommand("allde.chat.ensureSharedSync", (accessor) => {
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
  let title = "", message = "", detail = "", customOptions = false, options = [];
  let questions = [], canAlwaysAllow = false;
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
    canAlwaysAllow = Boolean(kind === "tool" && cm.ocSessionAllow?.sessionKey && cm.ocSessionAllow?.ruleKey);
    // webui-full r1：多选项确认（同电脑上的按钮组）也发给网页端
    if (customOptions) options = cm.customOptions.map((o) => ({ id: String(o?.id ?? ""), label: ocWrConfirmClip(ocWrConfirmText(o?.label) || String(o?.id ?? ""), 200), kind: o?.kind === "deny" ? "deny" : "approve", group: o?.group === void 0 ? "" : String(o.group) })).slice(0, 30);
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
    customOptions,
    options,
    canAlwaysAllow
  };
}
// webui-live-fix r6：网页端聊天的「思考强度」、检查点（还原 / 恢复）和「多模型分支」，与电脑上同一套操作：
// 思考强度 = 聊天输入框「Thinking Effort」选单（模型配置里 group 为 navigation 的那一项，写入输入框的模型配置）；
// 还原检查点 = 「还原检查点」（setCheckpoint + editingSession.restoreSnapshot；网页端已先让用户确认，这里不再弹电脑上的确认框）；
// 恢复 = 「重做」（redoInteraction 直到不能重做并清掉检查点）；多模型分支 = 回复底部同一个按钮的命令。
// A page/float client owns a resource, not the last desktop widget. A resource may be headless.
// Background overrides live on the model instance; a closed session cannot seed a different one.
const ocRemoteModelOptions = new WeakMap();
function ocRemoteChatTarget(chats, widgets, lms, raw, originWidget) {
  const uri = typeof raw === "string" && raw ? URI.parse(raw) : raw || undefined;
  const model = uri && chats.getSession(uri);
  if (!model || model.sessionResource.toString() !== uri.toString()) return undefined;
  const widgetFor = () => {
    const w = originWidget ?? widgets.getWidgetBySessionResource(uri);
    return w?.viewModel?.model === model && w.viewModel.sessionResource.toString() === uri.toString() ? w : undefined;
  };
  const state = () => model.inputModel?.state?.get?.();
  const picked = () => widgetFor()?.input?.selectedLanguageModel?.get?.()?.identifier || state()?.selectedModel?.identifier || model.getRequests().at(-1)?.modelId || "";
  const read = (id) => {
    const input = widgetFor()?.input, st = state();
    return { ...lms.getModelConfiguration?.(id),
      ...(st?.selectedModel?.identifier === id ? st.modelConfiguration : undefined),
      ...ocRemoteModelOptions.get(model)?.get(id), ...input?.getModelConfiguration?.(id) };
  };
  function set(id, patch) {
    if (chats.getSession(uri) !== model) throw new Error("目标会话已关闭，请刷新后再试。");
    const input = widgetFor()?.input;
    const value = { ...read(id), ...patch };
    if (input) {
      // Do not update the profile-wide model preference or another editor's storage bucket.
      if (!input.applyRemoteSessionModelConfiguration?.(id, value)) throw new Error("目标输入框正在切换，未修改设置。");
    } else if (state()?.selectedModel?.identifier === id) {
      model.inputModel.setState({ modelConfiguration: value });
    }
    let map = ocRemoteModelOptions.get(model);
    if (!map) ocRemoteModelOptions.set(model, map = new Map());
    map.set(id, value);
  }
  return { model, widgetFor, picked, read, set, configView: { input: { getModelConfiguration: read } } };
}
function ocRemoteOption(lms, id, key, value) {
  const props = lms.lookupLanguageModel(id)?.configurationSchema?.properties;
  const s = props && Object.hasOwn(props, key) ? props[key] : undefined;
  if (s?.group === "ocToggle" && [true, false, "on", "off"].includes(value)) return value === true || value === "on" ? "on" : "off";
  if (s && ["navigation", "speed", "tokens"].includes(s.group) && Array.isArray(s.enum)) {
    const raw = String(value);
    const item = s.enum.find((v) => String(v) === raw);
    if (item !== undefined) return item;
    const bare = raw.startsWith("t:") ? raw.slice(2) : raw;
    const lower = bare.toLowerCase();
    const byTier = s.enum.find((v, idx) => {
      const sv = String(v);
      const lbl = String(s.enumItemLabels?.[idx] ?? "");
      const tv = String(s.ocTierValues?.[idx] ?? "");
      return sv === "t:" + bare || sv.toLowerCase() === "t:" + lower || lbl === bare || lbl.toLowerCase() === lower || (tv && (tv === bare || tv.toLowerCase() === lower));
    });
    if (byTier !== undefined) return byTier;
  }
  if (s?.group === "ocParam") {
    const ctl = s.ocControl;
    if (ctl === "switch") return value === true || value === "true" || value === "on" ? "true" : "false";
    const str = String(value ?? "").trim();
    if (!str) {
      if (s.ocRequired) throw new Error(`「${s.title ?? key}」是必填项。`);
      return "";
    }
    if (ctl === "single" && Array.isArray(s.enum) && s.enum.length) {
      const hit = s.enum.find((v) => String(v) === str);
      if (hit !== undefined) return String(hit);
      throw new Error("模型参数选项已改变，请刷新后再试。");
    }
    if (ctl === "multi") {
      let arr = [];
      try { arr = Array.isArray(value) ? value.map(String) : JSON.parse(str); } catch { throw new Error("多选参数格式无效。"); }
      const allowed = new Set((s.ocOptions ?? []).map((o) => String(o.value)));
      const filtered = (Array.isArray(arr) ? arr : []).map(String).filter((v) => !allowed.size || allowed.has(v));
      return filtered.length ? JSON.stringify(filtered) : "";
    }
    if (ctl === "number") {
      const n = Number(str);
      if (!Number.isFinite(n)) throw new Error(`「${s.title ?? key}」请输入有效数字。`);
      if (s.ocMin !== void 0 && n < s.ocMin) throw new Error(`「${s.title ?? key}」不能小于 ${s.ocMin}。`);
      if (s.ocMax !== void 0 && n > s.ocMax) throw new Error(`「${s.title ?? key}」不能大于 ${s.ocMax}。`);
      return String(n);
    }
    if (ctl === "json") {
      try { JSON.parse(str); } catch { throw new Error(`「${s.title ?? key}」不是合法的 JSON。`); }
    }
    return str.slice(0, 8000);
  }
  throw new Error("模型配置项或档位已改变，请刷新后再试。");
}
CommandsRegistry.registerCommand("allde.chat.webChatControl", async (accessor, args) => {
  const a = args && typeof args === "object" ? args : {};
  const chatService = accessor.get(IChatService);
  const widgetService = accessor.get(IChatWidgetService);
  const commands = accessor.get(ICommandService);
  const configuration = accessor.get(IConfigurationService);
  const action = String(a.action || "state");
  const resource = typeof a.sessionResource === "string" && a.sessionResource ? URI.parse(a.sessionResource) : void 0;
  const lms = accessor.get(ILanguageModelsService);
  const target = ocRemoteChatTarget(chatService, widgetService, lms, resource);
  const widget = target?.widgetFor();
  const branchModels = () => { const v = configuration.getValue("allde.multiModel.branchModels"); return Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []; };
  if (action === "state") {
    const m = target?.model;
    const sessions = m ? [{ sessionResource: m.sessionResource.toString(), checkpoint: String(m.checkpoint?.id || ""), canRedo: !!m.editingSession?.canRedo?.get?.(), editing: !!m.editingSession }] : [];
    let branch = null;
    try {
      const vm = widget?.viewModel;
      if (vm?.sessionResource) branch = { sessionResource: vm.sessionResource.toString(), eligible: !!widget.input?.isBranchEligible?.(), enabled: (configuration.getValue("allde.multiModel.enabled") ?? true) !== false, models: branchModels().length };
    } catch {}
    let effort = null, modelConfig = null;
    try { effort = target ? ocFbEffort(target.configView, lms, target.picked()) : null; } catch {}
    try { modelConfig = target ? ocFbModelConfig(target.configView, lms, target.picked()) : null; } catch {}
    return { supported: 1, checkpoints: configuration.getValue("chat.checkpoints.enabled") !== false, sessions, branch, effort, modelConfig };
  }
  if (action === "effort") {
    const info = target && ocFbEffort(target.configView, lms, target.picked());
    if (!info?.key) throw new Error("\u5F53\u524D\u6A21\u578B\u6CA1\u6709\u601D\u8003\u5F3A\u5EA6\u9009\u9879\u3002");
    if (!a.model || a.model !== info.model) throw new Error("\u7535\u8111\u4E0A\u7684\u6A21\u578B\u5DF2\u7ECF\u6362\u4E86\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u9009\u3002");
    const opt = info.options.find((o) => o.value === a.value);
    if (!opt) throw new Error("\u65E0\u6548\u7684\u601D\u8003\u5F3A\u5EA6\u3002");
    target.set(info.model, { [info.key]: opt.value });
    return ocFbEffort(target.configView, lms, info.model);
  }
  if (action === "modelConfig") {
    if (!target) throw new Error("\u8FD9\u4E2A\u5BF9\u8BDD\u6CA1\u6709\u5728\u7535\u8111\u4E0A\u6253\u5F00\u3002");
    const curId = target.picked();
    if (!curId) throw new Error("\u5F53\u524D\u6CA1\u6709\u9009\u4E2D\u7684\u6A21\u578B\u3002");
    if (a.model && a.model !== curId) throw new Error("\u7535\u8111\u4E0A\u7684\u6A21\u578B\u5DF2\u7ECF\u6362\u4E86\uFF0C\u8BF7\u5237\u65B0\u540E\u518D\u9009\u3002");
    if (a.set && typeof a.set === "object" && a.set.key) {
      target.set(curId, { [a.set.key]: ocRemoteOption(lms, curId, a.set.key, a.set.value) });
    }
    return { effort: ocFbEffort(target.configView, lms, curId), modelConfig: ocFbModelConfig(target.configView, lms, curId) };
  }
  const model = target?.model;
  if (!model) throw new Error("\u8FD9\u4E2A\u5BF9\u8BDD\u6CA1\u6709\u5728\u7535\u8111\u4E0A\u6253\u5F00\u3002");
  if (action === "restore") {
    if (configuration.getValue("chat.checkpoints.enabled") === false) throw new Error("\u7535\u8111\u4E0A\u5173\u95ED\u4E86\u68C0\u67E5\u70B9\u3002");
    const session = model.editingSession;
    if (!session) throw new Error("\u8FD9\u4E2A\u5BF9\u8BDD\u6CA1\u6709\u53EF\u8FD8\u539F\u7684\u68C0\u67E5\u70B9\u3002");
    const requests = model.getRequests();
    const index2 = requests.findIndex((r) => r.id === a.requestId);
    if (index2 < 0) throw new Error("\u627E\u4E0D\u5230\u8FD9\u6761\u8BF7\u6C42\u3002");
    if (model.requestInProgress?.get?.() || model.hasActiveRequest?.get?.()) throw new Error("目标对话正在生成，未还原检查点。");
    model.setCheckpoint(requests[index2].id);
    await session.restoreSnapshot(requests[index2].id, void 0);
    // 和电脑上一样：输入框是空的就把这条请求的文字放回输入框
    try { const current = target.widgetFor(); const input = current?.inputPart ?? current?.input; if (input && !input.inputEditor.getValue()) input.setValue(requests[index2].message.text, false); } catch {}
    return { ok: true, checkpoint: requests[index2].id };
  }
  if (action === "redo") {
    const session = model.editingSession;
    if (!session) throw new Error("\u8FD9\u4E2A\u5BF9\u8BDD\u6CA1\u6709\u53EF\u6062\u590D\u7684\u66F4\u6539\u3002");
    while (session.canRedo.get()) await session.redoInteraction();
    try { const text = model.checkpoint?.message.text; const current = target.widgetFor(); if (current && current.inputEditor.getValue() === text) current.input.setValue("", false); } catch {}
    model.setCheckpoint(void 0);
    return { ok: true };
  }
  if (action === "branch") {
    if (!widget) throw new Error("\u8BF7\u5148\u5728\u7535\u8111\u4E0A\u6253\u5F00\u8FD9\u4E2A\u5BF9\u8BDD\u3002");
    if ((configuration.getValue("allde.multiModel.enabled") ?? true) === false) throw new Error("\u591A\u6A21\u578B\u535A\u5F08\u5DF2\u5173\u95ED\u3002");
    if (model.requestInProgress?.get?.() || model.hasActiveRequest?.get?.()) throw new Error("\u6B63\u5728\u751F\u6210\uFF0C\u8BF7\u7B49\u8FD9\u4E00\u8F6E\u5B8C\u6210\u3002");
    if (!widget.input?.isBranchEligible?.()) throw new Error("\u591A\u6A21\u578B\u5206\u652F\u9700\u8981 Plan \u6A21\u5F0F\uFF0C\u6216\u5728 Git \u4ED3\u5E93\u91CC\u7528 Code \u6A21\u5F0F\u5B8C\u6210\u7684\u4E0A\u4E00\u8F6E\u56DE\u7B54\u3002");
    if (!branchModels().length) throw new Error("\u8FD8\u6CA1\u6709\u9009\u5206\u652F\u6A21\u578B\uFF1A\u8BF7\u5728\u7535\u8111\u4E0A\u300C\u591A\u6A21\u578B\u535A\u5F08\u300D\u8BBE\u7F6E\u91CC\u9009\u62E9\u3002");
    const last = model.getRequests().at(-1);
    if (!last || !a.requestId || last.id !== a.requestId) throw new Error("目标回合已经改变，请刷新后再试。");
    // 回复底部「多模型分支」按钮的同一个命令；它会依次（或并行）让每个分支模型重答，这里不等它跑完
    void commands.executeCommand("workbench.action.chat.allde.branchRunAll", { sessionResource: resource.toString(), requestId: last.id }).catch(() => void 0);
    return { ok: true };
  }
  throw new Error("Unknown web chat action.");
});
// 悬浮球使用独立的临时模型；网页端仍用 send 新建或继续共享会话。两者复用附件和请求配置。
// state = 可选模型（含是否支持图片）、聊天输入框当前的模型 / 模式、悬浮球所选模型的思考强度；effort = 改该模型的思考强度；stop = 停止该对话正在生成的回复。
function ocFbVal(v) {
  if (v && typeof v.get === "function") { try { return String(v.get() ?? ""); } catch { return ""; } }
  return typeof v === "string" ? v : "";
}
function ocFbBytes(b64) {
  const bin = atob(String(b64 || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
// 思考强度按悬浮球选中的模型取（发送时 modelSelector 换成该模型，按模型存的配置随之生效），与主面板输入框同一份按模型存储的设置
function ocFbEffort(w, lms, id) {
  if (!id) return null;
  const m = lms.lookupLanguageModel(id);
  const out = { model: id, modelName: String(m?.name || ""), key: "", title: "", value: null, defaultValue: null, options: [] };
  const props = m?.configurationSchema?.properties;
  if (!props || typeof props !== "object") return out;
  let cfg = {};
  try { cfg = w?.input?.getModelConfiguration?.(id) ?? lms.getModelConfiguration?.(id) ?? {}; } catch {}
  for (const [key, s] of Object.entries(props)) {
    if (!s || s.group !== "navigation" || !Array.isArray(s.enum) || !s.enum.length) continue;
    out.key = key;
    out.title = typeof s.title === "string" ? s.title : "";
    out.value = cfg?.[key] ?? s.default ?? null;
    out.defaultValue = s.default ?? null;
    out.options = s.enum.map((v, i) => ({ value: v, label: String(s.enumItemLabels?.[i] ?? v) }));
    break;
  }
  return out;
}
// fix37：悬浮球的「思考强度 / 额外配置」下拉与聊天输入栏的模型配置下拉（modelPickerConfiguration.ts 的 ModelPickerConfiguration）同源：
// 只读模型自己声明的 configurationSchema（navigation=思考强度、speed、ocToggle=额外配置开关、tokens），每组取第一个有 enum 的属性，
// 档位 / 显示名 / 默认值都来自模型元数据，不按模型名猜；当前值与写入都走电脑上聊天输入框的模型配置存储，所以发送时的请求参数与聊天一致。
function ocFbModelConfig(w, lms, id) {
  if (!id) return null;
  const m = lms.lookupLanguageModel(id);
  const out = { model: id, modelName: String(m?.name || ""), sections: [] };
  const props = m?.configurationSchema?.properties;
  if (!props || typeof props !== "object") return out;
  let cfg = {};
  try { cfg = w?.input?.getModelConfiguration?.(id) ?? lms.getModelConfiguration?.(id) ?? {}; } catch {}
  const entries = Object.entries(props);
  const loc = (n, d) => { try { return localize(n, null) || d; } catch { return d; } };
  const enumSection = (group, fallbackTitle, fmt) => {
    for (const [key, s] of entries) {
      if (!s || s.group !== group || !Array.isArray(s.enum) || !s.enum.length) continue;
      out.sections.push({
        group, key, title: typeof s.title === "string" && s.title ? s.title : fallbackTitle,
        value: cfg?.[key] ?? s.default ?? null, defaultValue: s.default ?? null,
        options: s.enum.map((v, i) => ({ value: v, label: String(s.enumItemLabels?.[i] ?? fmt(v)), description: typeof s.enumDescriptions?.[i] === "string" ? s.enumDescriptions[i] : "" }))
      });
      return;
    }
  };
  enumSection("navigation", loc(12553, "\u601D\u8003\u5F3A\u5EA6"), (v) => String(v));
  enumSection("speed", loc(12561, "Speed"), (v) => String(v));
  const toggles = [];
  for (const [key, s] of entries) {
    if (!s || s.group !== "ocToggle") continue;
    toggles.push({ key, title: String(s.title ?? key), description: typeof s.description === "string" ? s.description : "", value: (cfg?.[key] ?? s.default) === "on" ? "on" : "off", defaultValue: s.default === "on" ? "on" : "off" });
  }
  if (toggles.length) out.sections.push({ group: "ocToggle", title: "\u989D\u5916\u914D\u7F6E", toggles });

  // model-param-config-20261208: 与 Chat 输入栏 ModelPickerConfiguration._ocParamProperties 完全同源（含 ocWhen 与思考强度联动）
  const allParams = [];
  for (const [key, s] of entries) {
    if (!s || s.group !== "ocParam") continue;
    allParams.push({ key, value: s.ocQuick === false ? s.default : cfg?.[key] ?? s.default ?? "", schema: s });
  }
  if (allParams.length) {
    const eff = props.reasoningEffort;
    let reasoning = [];
    if (eff) {
      const v = cfg?.reasoningEffort ?? eff.default;
      const ix = eff.enum?.indexOf(v) ?? -1;
      reasoning = [v, ix >= 0 ? eff.enumItemLabels?.[ix] : void 0, ix >= 0 ? eff.ocTierValues?.[ix] : void 0].filter((x) => x !== void 0 && x !== null && x !== "").map(String);
    }
    const byId = new Map(allParams.map((p) => [p.schema.ocItemId, p]));
    const visiting = new Set();
    const isParamVisible = (p) => {
      const when = p.schema.ocWhen;
      if (!Array.isArray(when) || !when.length || visiting.has(p.key)) return true;
      visiting.add(p.key);
      try {
        for (const c of when) {
          let have;
          if (c.ref === "reasoning") have = reasoning;
          else {
            const o = byId.get(c.ref);
            if (!o || !isParamVisible(o)) have = [];
            else {
              const r = String(o.value ?? "");
              if (o.schema.ocControl === "multi") { try { have = JSON.parse(r || "[]").map(String); } catch { have = []; } }
              else if (o.schema.ocControl === "switch") have = r === "true" ? ["true", "on", "\u5F00"] : ["false", "off", "\u5173"];
              else have = r ? [r] : [];
            }
          }
          const want = String(c.value ?? "").split(/[,，]/).map((x) => x.trim()).filter(Boolean);
          const hit = have.some((x) => want.includes(x));
          const ok = c.op === "set" ? have.length > 0 : c.op === "unset" ? have.length === 0 : c.op === "ne" || c.op === "nin" ? !hit : hit;
          if (!ok) return false;
        }
        return true;
      } finally {
        visiting.delete(p.key);
      }
    };
    const paramShown = (p) => {
      const s = p.schema, raw = String(p.value ?? "");
      if (s.ocControl === "switch") return raw === "true" ? String(s.title ?? p.key) : "";
      if (!raw) return "";
      if (s.ocControl === "single") {
        const ix = s.enum?.indexOf(raw) ?? -1;
        return ix >= 0 && s.enumItemLabels?.[ix] ? String(s.enumItemLabels[ix]) : raw;
      }
      if (s.ocControl === "multi") {
        try { return JSON.parse(raw).map((v) => s.ocOptions?.find((o) => o.value === v)?.label ?? v).join("\u3001"); } catch { return raw; }
      }
      if (s.ocControl === "number") return raw + (s.ocUnit || "");
      if (s.ocControl === "file") return /^data:/i.test(raw) ? "\u5DF2\u9009\u6587\u4EF6" : raw.split(/[\\/]/).pop();
      if (s.ocControl === "json") return "";
      return raw.length > 12 ? raw.slice(0, 12) + "\u2026" : raw;
    };
    for (const p of allParams) {
      if (!isParamVisible(p) || p.schema.ocQuick === false) continue;
      const s = p.schema, ctl = String(s.ocControl || "text");
      const sec = {
        group: "ocParam",
        key: p.key,
        control: ctl,
        title: String(s.title ?? p.key) + (s.ocRequired ? "\uff08\u5FC5\u586B\uff09" : ""),
        rawTitle: String(s.title ?? p.key),
        description: typeof s.description === "string" ? s.description : "",
        required: !!s.ocRequired,
        value: String(p.value ?? ""),
        defaultValue: String(s.default ?? ""),
        shown: paramShown(p)
      };
      if (ctl === "single") {
        sec.options = (s.enum ?? []).map((v, i) => ({ value: String(v), label: String(s.enumItemLabels?.[i] ?? v) }));
      } else if (ctl === "multi") {
        sec.options = (s.ocOptions ?? []).map((o) => ({ value: String(o.value), label: String(o.label ?? o.value) }));
      } else if (ctl === "number") {
        sec.min = s.ocMin; sec.max = s.ocMax; sec.step = s.ocStep; sec.unit = s.ocUnit || "";
        if (s.ocMin !== void 0 && s.ocMax !== void 0 && s.ocStep > 0 && (s.ocMax - s.ocMin) / s.ocStep <= 11) {
          const opts = [];
          for (let k = 0, v = s.ocMin; v <= s.ocMax + 1e-9 && k < 12; k++, v = Math.round((s.ocMin + s.ocStep * k) * 1e6) / 1e6) {
            opts.push({ value: String(v), label: String(v) + (s.ocUnit || "") });
          }
          sec.options = opts;
        }
      }
      out.sections.push(sec);
    }
  }

  enumSection("tokens", loc(12562, "Context"), (v) => { try { return formatTokenCount(Number(v)); } catch { return String(v); } });
  return out;
}
// fb-ctx-20261126：悬浮球「添加上下文」与聊天输入栏 "+" 下拉同一套分组（文件 / 符号 / 问题 / 终端），数据从工作台取
var OC_FB_FILE_SCHEMES = /* @__PURE__ */ new Set(["file", "vscode-remote", "untitled"]);
function ocFbCtxTools(accessor) {
  const labelService = accessor.get(ILabelService);
  const rel = (u) => { try { return labelService.getUriLabel(u, { relative: true }); } catch { return u.fsPath || u.toString(); } };
  const base = (u) => { const p = (u.path || "").replace(/\/+$/, ""); return p.slice(p.lastIndexOf("/") + 1) || u.toString(); };
  const fileLike = (u) => !!u && OC_FB_FILE_SCHEMES.has(u.scheme);
  return { rel, base, fileLike };
}
function ocFbCtxList(accessor) {
  const editorService = accessor.get(IEditorService);
  const markerService = accessor.get(IMarkerService);
  const terminalService = accessor.get(ITerminalService);
  const contextService = accessor.get(IWorkspaceContextService);
  const { rel, base, fileLike } = ocFbCtxTools(accessor);
  const f = (u) => ({ uri: u.toString(), name: base(u), path: rel(u) });
  let current; const openEditors = [];
  {
    const seen = new Set(); let activeUri; const mru = [];
    try { activeUri = EditorResourceAccessor.getOriginalUri(editorService.activeEditor, { supportSideBySide: 1 }); } catch {}
    try { for (const e of editorService.getEditors(0)) { const u = EditorResourceAccessor.getOriginalUri(e.editor, { supportSideBySide: 1 }); if (fileLike(u)) mru.push(u); } } catch {}
    current = fileLike(activeUri) ? activeUri : mru[0];
    if (current) seen.add(current.toString());
    for (const u of mru) { if (!seen.has(u.toString())) { seen.add(u.toString()); openEditors.push(u); } if (openEditors.length >= 30) break; }
  }
  let selection = null;
  try {
    const asCode = (c) => { try { if (c && typeof c.getModifiedEditor === "function") c = c.getModifiedEditor(); } catch {} return c && typeof c.getSelection === "function" && typeof c.getModel === "function" ? c : void 0; };
    for (const c0 of [editorService.activeTextEditorControl, ...(editorService.visibleTextEditorControls ?? [])]) {
      const c = asCode(c0); const sel = c?.getSelection?.(); const u = c?.getModel?.()?.uri;
      if (sel && !sel.isEmpty() && fileLike(u)) { selection = { ...f(u), range: [sel.startLineNumber, sel.startColumn, sel.endLineNumber, sel.endColumn] }; break; }
    }
  } catch {}
  const roots = contextService.getWorkspace().folders.map((x) => ({ uri: x.uri.toString(), name: x.name, path: rel(x.uri) }));
  const problems = [];
  try {
    for (const m of markerService.read({ severities: 8 | 4 })) {
      if (!fileLike(m.resource) || (m.severity !== 8 && m.severity !== 4)) continue;
      problems.push({ ...f(m.resource), err: m.severity === 8, line: m.startLineNumber, range: [m.startLineNumber, m.startColumn, m.endLineNumber, m.endColumn], msg: String(m.message || "").split(/\r?\n/)[0].slice(0, 240), src: m.source ? String(m.source) : "" });
    }
    problems.sort((a, b) => (a.err === b.err ? 0 : a.err ? -1 : 1) || a.uri.localeCompare(b.uri) || a.line - b.line);
    problems.splice(300);
  } catch {}
  const terminals = [];
  try {
    for (const t of terminalService.instances) {
      if (t.isDisposed) continue;
      let lastCommand = ""; try { const cmds = t.capabilities.get(2)?.commands ?? []; for (let i = cmds.length - 1; i >= 0; i--) { if (cmds[i].command?.trim()) { lastCommand = cmds[i].command.trim(); break; } } } catch {}
      let hasSelection = false; try { hasSelection = !!t.selection?.trim(); } catch {}
      terminals.push({ id: t.instanceId, title: String(t.title ?? ""), hasSelection, lastCommand: lastCommand.slice(0, 200) });
    }
  } catch {}
  return { current: current ? f(current) : null, selection, openEditors: openEditors.map(f), roots, problems, terminals };
}
async function ocFbCtxSearch(accessor, raw) {
  const searchService = accessor.get(ISearchService);
  const contextService = accessor.get(IWorkspaceContextService);
  const insta = accessor.get(IInstantiationService);
  const { rel, base, fileLike } = ocFbCtxTools(accessor);
  const q = String(raw || "").trim(); const ql = q.toLowerCase();
  if (!q) return { q, files: [], folders: [], symbols: [] };
  const src = new CancellationTokenSource();
  const timer = setTimeout(() => src.cancel(), 4000);
  const folders = contextService.getWorkspace().folders;
  const qb = insta.createInstance(QueryBuilder);
  const filesP = folders.length ? searchService.fileSearch(qb.file(folders, { filePattern: q, maxResults: 60, sortByScore: true }), src.token).then((r) => r.results.map((x) => x.resource)).catch(() => []) : Promise.resolve([]);
  const symsP = ql.length >= 2 ? getWorkspaceSymbols(q, src.token).catch(() => []) : Promise.resolve([]);
  const [files, syms] = await Promise.all([filesP, symsP]);
  clearTimeout(timer); src.dispose();
  const dirs = new Map(); const rootKeys = new Set(folders.map((x) => x.uri.toString()));
  for (const u of files) {
    let d = u.with({ path: u.path.replace(/\/[^/]*$/, "") || "/" });
    for (let i = 0; i < 6 && !dirs.has(d.toString()); i++) {
      if (rootKeys.has(d.toString()) || !contextService.getWorkspaceFolder(d)) break;
      if (base(d).toLowerCase().includes(ql)) dirs.set(d.toString(), d);
      d = d.with({ path: d.path.replace(/\/[^/]*$/, "") || "/" });
    }
  }
  const symbols = [];
  for (const s of syms.slice(0, 80)) {
    const loc = s.symbol?.location; if (!loc?.uri || !fileLike(loc.uri)) continue;
    const r = loc.range;
    symbols.push({ uri: loc.uri.toString(), name: String(s.symbol.name), kind: Number(s.symbol.kind) || 0, container: s.symbol.containerName ? String(s.symbol.containerName) : "", path: rel(loc.uri), line: r ? r.startLineNumber : 0, range: r ? [r.startLineNumber, r.startColumn, r.endLineNumber, r.endColumn] : void 0 });
    if (symbols.length >= 40) break;
  }
  return { q, files: files.filter(fileLike).map((u) => ({ uri: u.toString(), name: base(u), path: rel(u) })), folders: [...dirs.values()].slice(0, 10).map((u) => ({ uri: u.toString(), name: base(u), path: rel(u) })), symbols };
}
// 把下拉里选的项变成聊天请求的附件（与 attachmentModel.addFile / addFolder / asFileVariableEntry / TerminalContext 同形）
async function ocFbCtxEntries(insta, terminalService, items, widget) {
  const out = []; let failed = 0;
  for (const it of Array.isArray(items) ? items.slice(0, 40) : []) {
    try {
      if (!it || typeof it !== "object") { failed++; continue; }
      if (it.type === "file" || it.type === "folder") {
        const u = typeof it.path === "string" && it.path ? URI.file(it.path) : typeof it.uri === "string" && it.uri ? URI.parse(it.uri) : void 0;
        if (!u) { failed++; continue; }
        const nm = (u.path || "").replace(/\/+$/, "").split("/").pop() || u.fsPath;
        if (it.type === "folder") { out.push({ kind: "directory", id: u.toString(), name: nm, value: u }); continue; }
        if (Array.isArray(it.range) && it.range.length === 4) {
          const [sl, sc, el, ec] = it.range.map((n) => Math.max(1, Number(n) || 1));
          const range = new Range2(sl, sc, el, ec);
          out.push({ kind: "file", id: u.toString() + "#" + [sl, sc, el, ec].join(","), name: typeof it.name === "string" && it.name.trim() ? it.name.trim().slice(0, 300) : nm + ":" + sl + (el !== sl ? "-" + el : ""), value: { uri: u, range } });
        } else out.push({ kind: "file", id: u.toString(), name: nm, value: u });
      } else if (it.type === "terminal") {
        const inst = terminalService.instances.find((t) => t.instanceId === Number(it.id));
        if (!inst || inst.isDisposed || !widget) { failed++; continue; }
        const att = await insta.createInstance(TerminalContext, inst.resource).asAttachment(widget);
        if (att) out.push(att); else failed++;
      } else failed++;
    } catch { failed++; }
  }
  return { entries: out, failed };
}
// fb-redo-20261126：后台发送的会话由这里持有引用（不在聊天视图里打开），超过 30 个时释放最早的空闲会话
// The viewer has its own temporary references. Never select a widget, borrow
// the float ball singleton, or accept a session URI supplied by a browser.
const ocViewerChats = new Map();
const ocViewerModels = new WeakSet();
async function ocViewerRelease(id, chatService, commands) {
  const entry = ocViewerChats.get(id);
  if (!entry) return;
  ocViewerChats.delete(id);
  clearTimeout(entry.timeout);
  const resStr = entry.model?.sessionResource?.toString?.() || "";
  if (resStr) void Promise.resolve(commands?.executeCommand?.("allde.floatball.viewerBridge", { op: "trackSession", sessionResource: resStr, active: false })).catch(() => {});
  try { await chatService.cancelCurrentRequestForSession(entry.model.sessionResource, "desktopViewer"); }
  finally { entry.ref.dispose(); }
}
// Only send display data. Never forward a serialized response, tool inputs or context.
function ocViewerParts(answer) {
  if (!answer) return [];
  const items = (answer.entireResponse?.value || answer.response?.value || []).filter(p => p.kind !== "voiceProgress");
  const snapshot = answer.toJSON?.();
  const times = snapshot?.ocPartTimestamps || [];
  const completed = snapshot?.modelState?.completedAt;
  const now = Date.now(), parts = [];
  for (const [i, p] of items.entries()) {
    if (p.kind === "markdownContent" || p.kind === "warning") {
      const text = ocWrConfirmText(p.content);
      const type = p.kind === "warning" ? "warning" : "md";
      if (type === "md" && parts.at(-1)?.type === type) parts.at(-1).text += text;
      else if (text) parts.push({ type, text });
      continue;
    }
    const clock = times[i]?.step;
    const appeared = times[i]?.at || p.ocAppearedAt;
    const thinking = p.kind === "thinking" || p.kind === "thinkingProgress";
    const tool = p.kind === "toolInvocation" || p.kind === "toolInvocationSerialized";
    const boundary = times[i + 1]?.at;
    let type, text;
    const done = !!completed || !!answer.isComplete || Number.isFinite(clock?.end) || (tool ? !clock && p.isComplete === true : !!boundary);
    if (thinking) {
      type = "thinking";
      text = ocWrConfirmClip(Array.isArray(p.value) ? p.value.map(v => ocWrConfirmText(v)).join("") : ocWrConfirmText(p.value), 20000);
    } else if (tool) {
      type = p.resultDetails?.isError === true || p.isConfirmed?.type === 0 ? "failed" : "tool";
      text = ocWrConfirmClip(ocWrConfirmText(done && p.pastTenseMessage || p.invocationMessage) || String(p.toolId || "工具"), 400);
    } else if (p.kind === "progressMessage") {
      type = "progress";
      text = ocWrConfirmClip(ocWrConfirmText(p.content), 400);
    } else continue;
    const started = thinking && Number(p.metadata?.ocStartedAt);
    const start = clock?.start ?? (started > 0 && started <= (appeared || now) ? started : appeared);
    const end = clock?.end ?? clock?.pausedAt ?? (tool ? completed : boundary) ?? (!done ? now : undefined);
    let ms = thinking && Number.isFinite(p.reasoningDurationMs) ? p.reasoningDurationMs : undefined;
    if (ms === undefined && start > 0 && end >= start) {
      ms = end - start;
      for (const [a, b] of clock?.pauses || []) ms -= Math.max(0, Math.min(end, b) - Math.max(start, a));
    }
    const failed = type === "failed";
    parts.push({ type: failed ? "tool" : type, text, done, failed,
      ...(tool ? { tool: String(p.toolId || ""), title: text } : {}),
      appearedAt: appeared, step: start > 0 ? { start, end: done ? end : undefined, pausedAt: clock?.pausedAt, pauses: clock?.pauses } : undefined,
      seconds: Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : undefined });
  }
  return parts;
}
function ocViewerSnapshot(model, chatService) {
  const approvals = ocWrPendingConfirmations(model).slice(0, 10).map(p => {
    const { sessionResource, requestText, ...approval } = ocWrDescribeConfirmation(p, "");
    return approval;
  });
  const active = !!model.requestInProgress.get() || !!model.hasActiveRequest?.get?.() || approvals.length > 0;
  if (!active && model.getPendingRequests?.()?.length && chatService) {
    for (const p of [...(model.getPendingRequests() || [])]) {
      const rid = p?.request?.id ?? p?.id;
      if (rid) { try { chatService.removePendingRequest?.(model.sessionResource, rid); } catch {} }
    }
    if (model.getPendingRequests?.()?.length) { try { chatService.setPendingRequests?.(model.sessionResource, []); } catch {} }
  }
  const busy = active || !!model.getPendingRequests?.()?.length;
  const turns = model.getRequests().map(request => {
    const answer = request.response;
    const vars = Array.isArray(request.variableData?.variables) ? request.variableData.variables : [];
    const attachments = vars.filter(v => v && (v.kind === "image" || v.kind === "file" || v.kind === "directory")).slice(0, 12).map(v => ({ kind: v.kind === "image" ? "image" : "file", name: String(v.name || "").slice(0, 120) }));
    const peerVar = vars.find(v => String(v?.id || "").startsWith("allde-ai-peer:"));
    let fromAi = null;
    if (peerVar?.value && typeof peerVar.value === "string") { try { fromAi = JSON.parse(peerVar.value); } catch {} }
    else if (peerVar?.value && typeof peerVar.value === "object") fromAi = peerVar.value;
    return { id: request.id, time: request.timestamp, completedAt: answer?.completedAt,
      model: typeof request.modelId === "string" ? request.modelId : "",
      user: ocWrConfirmText(request.message?.text ?? request.message), parts: ocViewerParts(answer),
      ...(attachments.length ? { attachments } : {}),
      ...(fromAi ? { fromAi } : {}),
      cancelled: !!answer?.isCanceled,
      error: ocWrConfirmText(answer?.result?.errorDetails?.message) };
  });
  return { busy, turns, approvals };
}
CommandsRegistry.registerCommand("allde.chat.desktopTemporary", async (accessor, input) => {
  const chats = accessor.get(IChatService);
  const commands = accessor.get(ICommandService);
  const lms = accessor.get(ILanguageModelsService);
  const widgetService = accessor.get(IChatWidgetService);
  const bridge = (args) => Promise.resolve(commands.executeCommand("allde.floatball.viewerBridge", args));
  const viewerModels = async () => {
    try { await lms.selectLanguageModels({ vendor: "allde" }); } catch {}
    const models = [];
    for (const id of lms.getLanguageModelIds()) {
      const m = lms.lookupLanguageModel(id);
      if (m?.vendor === "allde" && m.isUserSelectable !== false && !lms.isModelHidden?.(id)) {
        models.push({ identifier: id, metadata: m });
      }
    }
    models.sort((a, b) => String(a.metadata.name || a.metadata.id).localeCompare(String(b.metadata.name || b.metadata.id)));
    return ocPickerModelEntries(lms, models);
  };
  const { action, handle } = input || {};
  if (action === "release") { await ocViewerRelease(handle, chats, commands); return { ok: true }; }
  if (action === "open") {
    if (ocViewerChats.size >= 24) throw new Error("对话过多，请先关闭不用的电脑页面。");
    const ref = chats.startNewLocalSession("panel", { temporary: true, canUseTools: true, disableBackgroundKeepAlive: true, debugOwner: "AllDe#desktopViewer" });
    const id = generateUuid();
    const entry = { ref, model: ref.object, sending: false, touch() {
      clearTimeout(this.timeout);
      this.timeout = setTimeout(() => { void ocViewerRelease(id, chats, commands).catch(() => {}); }, 30 * 60 * 1000);
    } };
    ocViewerModels.add(entry.model);
    ocViewerChats.set(id, entry);
    entry.touch();
    await bridge({ op: "trackSession", sessionResource: entry.model.sessionResource.toString(), active: true }).catch(() => {});
    return { handle: id };
  }
  const entry = ocViewerChats.get(handle);
  if (!entry || chats.getSession(entry.model.sessionResource) !== entry.model) throw new Error("对话已结束，请新建对话。");
  entry.touch();
  const model = entry.model;
  const resource = model.sessionResource;
  const resourceStr = resource.toString();
  void bridge({ op: "trackSession", sessionResource: resourceStr, active: true }).catch(() => {});
  if (action === "read") {
    const snap = ocViewerSnapshot(model, chats);
    const pr = await bridge({ op: "prompts" }).catch(() => null);
    return { ...snap, desktopPrompts: pr?.prompts || [], controlPrompts: pr?.controlPrompts || [] };
  }
  if (action === "stop") {
    const pr = await bridge({ op: "prompts" }).catch(() => null);
    for (const dp of pr?.prompts || []) {
      await bridge({ op: "promptResolve", body: { promptId: dp.id, optionId: "cancel", cancelled: true, source: "stop" } }).catch(() => {});
    }
    const pendingConfs = ocWrPendingConfirmations(model);
    for (const conf of pendingConfs) {
      try {
        const desc = ocWrDescribeConfirmation(conf, resourceStr);
        await commands.executeCommand("allde.chat.resolveConfirmation", { sessionResource: resourceStr, id: desc.id, allow: false });
      } catch {}
    }
    for (const p of [...(model.getPendingRequests?.() ?? [])]) {
      const rid = p?.request?.id ?? p?.id;
      if (rid) { try { chats.removePendingRequest?.(resource, rid); } catch {} }
    }
    await chats.cancelCurrentRequestForSession(resource, "desktopViewer");
    const lastResp = model.lastRequest?.response;
    if (lastResp && (lastResp.isInProgress?.get?.() || lastResp.isIncomplete?.get?.())) {
      try { lastResp.cancel?.(); } catch {}
      try { lastResp.complete?.(); } catch {}
    }
    return { ok: true };
  }
  if (action === "answer") {
    const pending = ocWrPendingConfirmations(model).some(p => ocWrDescribeConfirmation(p, "").id === input.id);
    if (!pending || !await commands.executeCommand("allde.chat.resolveConfirmation", {
      sessionResource: resourceStr, id: input.id, allow: input.allow === true,
      option: typeof input.option === "string" ? input.option : undefined, answers: input.answers
    })) throw new Error("这项确认已失效，请刷新对话。");
    return { ok: true };
  }
  if (action === "models") {
    const entries = await viewerModels();
    return { models: entries.map(m => ({ ...m, sections: ocFbModelConfig(null, lms, m.identifier)?.sections || [] })) };
  }
  if (action === "state") {
    const entries = await viewerModels();
    const target = ocRemoteChatTarget(chats, widgetService, lms, resourceStr);
    const picked = target?.picked() || "";
    let effort = null;
    try { effort = ocFbEffort(target?.configView, lms, input.model || picked); } catch {}
    const extra = await bridge({ op: "extraState", sessionResource: resourceStr }).catch(() => ({}));
    return {
      settings: { show: { model: true, quickActions: true, quickPrompts: true }, quickPrompts: [], defaultWorkspace: "", hotkey: "" },
      models: entries,
      model: picked,
      modes: [],
      mode: "",
      effort,
      ...extra
    };
  }
  if (action === "modelConfig") {
    const target = ocRemoteChatTarget(chats, widgetService, lms, resourceStr);
    const id = typeof input.model === "string" && input.model ? input.model : target?.picked() || "";
    if (id && !lms.lookupLanguageModel(id) && !lms.hasResolvedVendor?.("allde")) {
      try { await lms.selectLanguageModels?.({ vendor: "allde" }); } catch {}
    }
    if (input.set && typeof input.set === "object" && input.set.key) {
      if (!id) throw new Error("未选择模型。");
      const val = ocRemoteOption(lms, id, input.set.key, input.set.value);
      if (target) target.set(id, { [input.set.key]: val });
      if (input.persistDefault) {
        try { await lms.setModelConfiguration?.(id, { ...lms.getModelConfiguration?.(id), [input.set.key]: val }); } catch {}
      }
    }
    return ocFbModelConfig(target?.configView, lms, id) || { model: id, sections: [] };
  }
  if (action === "setting") {
    const body = input.body && typeof input.body === "object" ? input.body : {};
    if (body.what === "modelConfig") {
      const target = ocRemoteChatTarget(chats, widgetService, lms, resourceStr);
      const id = typeof body.model === "string" && body.model ? body.model : target?.picked() || "";
      if (!id) throw new Error("未选择模型。");
      const key = String(body.key || "").slice(0, 200);
      const val = ocRemoteOption(lms, id, key, body.value);
      if (target) target.set(id, { [key]: val });
      if (body.persistDefault === true) {
        try { await lms.setModelConfiguration?.(id, { ...lms.getModelConfiguration?.(id), [key]: val }); } catch {}
      }
      return { ok: true, config: ocFbModelConfig(target?.configView, lms, id) || { model: id, sections: [] } };
    }
    if (body.what === "effort") {
      const target = ocRemoteChatTarget(chats, widgetService, lms, resourceStr);
      const id = typeof body.model === "string" && body.model ? body.model : target?.picked() || "";
      const key = ocFbEffort(target?.configView, lms, id)?.key;
      if (!id || !key) throw new Error("这个模型没有对应的配置项。");
      const val = ocRemoteOption(lms, id, key, body.value);
      if (target) target.set(id, { [key]: val });
      return { ok: true, effort: ocFbEffort(target?.configView, lms, id) };
    }
    return bridge({ op: "setting", sessionResource: resourceStr, body });
  }
  if (["prompts", "promptResolve", "controlApprove", "voiceMode", "voiceWarm", "voiceHold", "asrStatus", "asr", "tts", "dictation", "subagents", "subagentOpen", "openSession", "manageProviders"].includes(action)) {
    return bridge({ ...input, op: action, sessionResource: resourceStr });
  }
  if (action !== "send") throw new Error("未知对话操作。");
  const text = String(input.text || "").trim();
  if (!text || text.length > 200000) throw new Error("请输入有效消息。");
  const inFlight = () => entry.sending || model.requestInProgress.get() || model.hasActiveRequest?.get?.();
  if (inFlight()) {
    if (input.interrupt) {
      await chats.cancelCurrentRequestForSession(resource, "desktopViewerVoiceBargeIn");
      for (let w = 0; w < 12 && (model.requestInProgress.get() || model.hasActiveRequest?.get?.()); w++) {
        await new Promise(r => setTimeout(r, 25));
      }
    } else if (!input.steer && !input.queue) {
      if (ocWrPendingConfirmations(model).length) throw new Error("请先处理当前确认项。");
      throw new Error("请等待当前回复结束。");
    }
  }
  const target = ocRemoteChatTarget(chats, widgetService, lms, resource);
  if (!target || target.model !== model) throw new Error("对话不可用。");
  const viewerStillRunning = model.requestInProgress.get() || model.hasActiveRequest?.get?.();
  const opts = { attachedContext: [], modeInfo: { isBuiltin: true, telemetryModeId: "agent", kind: "agent" }, ...(viewerStillRunning && (input.steer || input.queue || input.interrupt) ? { queue: input.queue === "queued" ? "queued" : "steering" } : {}) };
  const pictures = input.images ?? (input.image !== undefined ? [input.image] : []);
  if (!Array.isArray(pictures) || pictures.length > 8) throw Error('最多附加 8 张图片。');
  let total = 0;
  for (const [index, data] of pictures.entries()) {
    const m = typeof data === 'string' && data.length <= 16777260 ? /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(data) : null;
    if (!m) throw Error('只支持 12 MB 以内的 PNG / JPEG / WebP / GIF 图片。');
    const mimeType = m[1], bytes = ocFbBytes(m[2]);
    if (bytes.length < 24) throw Error('图片不完整。');
    total += bytes.length;
    if (total > 12 * 1024 * 1024) throw Error('附图合计不能超过 12 MB。');
    const ext = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : mimeType === 'image/gif' ? 'gif' : 'png';
    opts.attachedContext.push({kind:'image',id:`viewer-ink-${Date.now()}-${index}`,name:`附图${index+1}.${ext}`,value:bytes,mimeType,isPasted:true,references:[]});
  }
  if (input.hotFrame) {
    const hfRes = await bridge({ op: "prepareHotFrame", sessionResource: resourceStr, voiceTurn: input.voiceTurn === true, wantImage: opts.attachedContext.length === 0, text }).catch(() => null);
    if (hfRes?.image?.data && opts.attachedContext.length === 0) {
      const hfBytes = ocFbBytes(hfRes.image.data);
      opts.attachedContext.push({ kind: "image", id: `ocfb-voice-ctx-${Date.now()}`, name: hfRes.image.name || "实时画面.jpg", value: hfBytes, mimeType: hfRes.image.mime || "image/jpeg", isPasted: true, references: [] });
    }
  }
  const id = input.modelId;
  if (id) {
    const meta = lms.lookupLanguageModel(id);
    if (meta?.vendor !== "allde" || meta.isUserSelectable === false || lms.isModelHidden?.(id)) throw new Error("选定的模型已不可用。");
    opts.userSelectedModelId = id;
    const config = Object.entries(input.config ?? {});
    if (config.length > 40 || config.some(([key, value]) => key.length > 128 || !["string", "number", "boolean"].includes(typeof value) || String(value).length > 256)) throw new Error("无效的模型选项。");
    // Per-request overrides only: don't mutate the profile or any other chat widget.
    opts.userSelectedModelConfiguration = { ...target.read(id), ...Object.fromEntries(config.map(([key, value]) => [key, ocRemoteOption(lms, id, key, value)])) };
  }
  entry.sending = true;
  try {
    const result = await chats.sendRequest(resource, text, opts);
    if (result?.kind === "rejected") throw new Error(String(result.reason || "发送被拒绝。"));
    if (!ocViewerChats.has(handle)) await chats.cancelCurrentRequestForSession(resource, "desktopViewer");
    return { ok: true };
  } finally { entry.sending = false; }
});

// The full Web viewer runs in the same renderer as the workbench. Expose only
// the viewer operation, never a generic command executor, to the overlay.
if (mainWindow.__ocShim) {
  class ViewerInput extends EditorInput {
    constructor(page) { super(); this.page = page; }
    get typeId() { return "allde.web.desktopInput"; }
    get capabilities() { return super.capabilities | 8 /* Singleton */; }
    get resource() { return undefined; }
    getName() { return "电脑控制"; }
    matches(other) { return other instanceof ViewerInput; }
    dispose() {
      if (this.isDisposed()) return;
      this.page.host.remove();
      this.page.closed();
      super.dispose();
    }
  }
  class ViewerPane extends EditorPane {
    static ID = "allde.web.desktopPane";
    constructor(group, telemetry, theme, storage) { super(ViewerPane.ID, group, telemetry, theme, storage); }
    createEditor(parent) {
      this.mount = parent.ownerDocument.createElement("div");
      this.mount.className = "oc-ws-desk-pane";
      parent.appendChild(this.mount);
    }
    layout(size) {
      this.mount.style.width = size.width + "px";
      this.mount.style.height = size.height + "px";
    }
    async setInput(input, options, context, token) {
      await super.setInput(input, options, context, token);
      if (token.isCancellationRequested || input.isDisposed() || this.input !== input) return;
      this.mount.appendChild(input.page.host);
      input.page.visible(this.isVisible());
    }
    setEditorVisible(visible) {
      const page = this.input?.page;
      if (page && page.host.parentNode === this.mount) page.visible(visible);
    }
    clearInput() {
      // The pane is recycled when switching tabs. Only the input owns the session.
      this.setEditorVisible(false);
      super.clearInput();
    }
  }
  ITelemetryService(ViewerPane, undefined, 1);
  IThemeService(ViewerPane, undefined, 2);
  IStorageService(ViewerPane, undefined, 3);
  Registry.as(EditorExtensions.EditorPane).registerEditorPane(EditorPaneDescriptor.create(ViewerPane, ViewerPane.ID, "电脑控制"), [new SyncDescriptor(ViewerInput)]);
  class ViewerChatContribution {
    constructor(commands, editors) {
      const shim = mainWindow.__ocShim;
      let queue = Promise.resolve();
      const pageAction = async page => {
        const existing = editors.getEditors(0).find(item => item.editor instanceof ViewerInput);
        if (!page) {
          if (existing) await editors.closeEditor(existing);
          return;
        }
        const input = existing?.editor || new ViewerInput(page);
        try {
          await editors.openEditor(input, { pinned: true, revealIfOpened: true }, existing?.groupId);
        } finally {
          if (!editors.getEditors(0).some(item => item.editor === input)) input.dispose();
        }
      };
      const viewerPage = page => queue = queue.catch(() => {}).then(() => pageAction(page));
      const call = args => commands.executeCommand("allde.chat.desktopTemporary", args);
      const owned = new Set();
      this.invoke = async args => {
        if (args.action !== "open" && !owned.has(args.handle)) throw new Error("请新建对话。");
        if (args.action === "release") { owned.delete(args.handle); return call(args); }
        const res = await mainWindow.fetch("/__shim/desktop/me", { cache: "no-store", credentials: "same-origin" });
        const perms = res.ok && await res.json();
        if (!perms.canView || !perms.canControl) throw new Error("未获得电脑查看和控制权限。");
        if (args.action !== "open" && !owned.has(args.handle)) throw new Error("对话已结束。");
        const result = await call(args);
        if (args.action === "open") owned.add(result.handle);
        return result;
      };
      shim.viewerChat = this.invoke;
      shim.viewerPage = viewerPage;
      mainWindow.dispatchEvent(new mainWindow.Event("allde-viewer-ready"));
      this.dispose = () => {
        if (shim.viewerPage === viewerPage) delete shim.viewerPage;
        if (shim.viewerChat === this.invoke) delete shim.viewerChat;
        for (const handle of owned) void call({ action: "release", handle }).catch(() => {});
        owned.clear();
      };
    }
  }
  ICommandService(ViewerChatContribution, undefined, 0);
  IEditorService(ViewerChatContribution, undefined, 1);
  registerWorkbenchContribution2("allde.web.viewerChat", ViewerChatContribution, WorkbenchPhase.AfterRestored);
}

// 每个工作台只保留一个悬浮球引用，不能放入网页会话的 LRU。
let ocFbTemporaryRef;
async function ocFbReleaseTemporary(chatService, resource) {
  const ref = ocFbTemporaryRef;
  if (!ref || ref.object.sessionResource.toString() !== resource) return;
  ocFbTemporaryRef = undefined;
  try { await chatService.cancelCurrentRequestForSession(ref.object.sessionResource, "floatBall"); }
  finally { ref.dispose(); }
}
var ocFbRefs = new Map();
function ocFbHold(ref) {
  const k = ref.object.sessionResource.toString();
  const old = ocFbRefs.get(k);
  if (old && old !== ref) { try { old.dispose(); } catch {} }
  ocFbRefs.delete(k); ocFbRefs.set(k, ref);
  if (ocFbRefs.size > 30) {
    for (const [kk, r] of ocFbRefs) { if (ocFbRefs.size <= 30) break; if (r.object?.requestInProgress?.get?.()) continue; ocFbRefs.delete(kk); try { r.dispose(); } catch {} }
  }
}
function ocFbColorHex(c) {
  if (!c) return "";
  const rgba = c.rgba;
  if (rgba && typeof rgba.r === "number") {
    const a = typeof rgba.a === "number" ? rgba.a : 1;
    if (a <= 0.005) return "";
    const hx = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
    const rgb = "#" + hx(rgba.r) + hx(rgba.g) + hx(rgba.b);
    return a >= 0.996 ? rgb : rgb + hx(a * 255);
  }
  const s = String(c).trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(s) && !/^(?:#[0-9a-fA-F]{6}00|#[0-9a-fA-F]{3}0)$/i.test(s) ? s : "";
}
function ocFbLiveThemeSnapshot(themeService) {
  try {
    const theme = themeService?.getColorTheme?.();
    if (!theme) return null;
    const t = String(theme.type || "dark");
    const themeKind = t === "light" ? 1 : t === "hcDark" ? 3 : t === "hcLight" ? 4 : 2;
    const hex = (id) => { try { return ocFbColorHex(theme.getColor?.(id)); } catch { return ""; } };
    return {
      themeKind,
      themeId: String(theme.id || ""),
      themeLabel: String(theme.label || ""),
      themeColors: {
        page: hex("editor.background") || hex("sideBar.background"),
        bg: hex("sideBar.background") || hex("surface.background") || hex("editorWidget.background") || hex("editor.background"),
        fg: hex("foreground") || hex("editor.foreground"),
        fgStrong: hex("editor.foreground") || hex("sideBarTitle.foreground") || hex("foreground"),
        mu: hex("descriptionForeground") || hex("sideBar.foreground"),
        bd: hex("widget.border") || hex("surface.border") || hex("panel.border") || hex("sideBar.border") || hex("contrastBorder"),
        hv: hex("list.hoverBackground") || hex("toolbar.hoverBackground"),
        sel: hex("quickInputList.focusBackground") || hex("list.activeSelectionBackground") || hex("menu.selectionBackground"),
        selFg: hex("quickInputList.focusForeground") || hex("list.activeSelectionForeground") || hex("menu.selectionForeground"),
        scrollbar: hex("scrollbarSlider.background"),
        scrollbarHover: hex("scrollbarSlider.hoverBackground"),
        scrollbarActive: hex("scrollbarSlider.activeBackground"),
        ac: hex("button.background") || hex("focusBorder") || hex("textLink.foreground"),
        acHv: hex("button.hoverBackground"),
        acFg: hex("button.foreground"),
        focus: hex("focusBorder") || hex("button.background") || hex("textLink.foreground"),
        inp: hex("agentsChatInput.background") || hex("input.background"),
        inpFg: hex("input.foreground") || hex("foreground"),
        inpBd: hex("agentsChatInput.border") || hex("input.border") || hex("widget.border"),
        menu: hex("quickInput.background") || hex("menu.background") || hex("editorWidget.background"),
        menuFg: hex("menu.foreground") || hex("quickInput.foreground") || hex("foreground"),
        code: hex("textCodeBlock.background"),
        link: hex("textLink.foreground"),
        req: hex("chat.requestBubbleBackground"),
        err: hex("errorForeground"),
        warn: hex("editorWarning.foreground") || hex("notificationsWarningIcon.foreground"),
        ok: hex("testing.iconPassed") || hex("gitDecoration.addedResourceForeground") || hex("charts.green")
      }
    };
  } catch {
    return null;
  }
}
{
  class FloatBallThemeBridgeContribution {
    constructor(themeService, commandService) {
      let timer = 0;
      const push = () => {
        clearTimeout(timer);
        timer = 0;
        const snap = ocFbLiveThemeSnapshot(themeService);
        if (snap) void Promise.resolve(commandService.executeCommand("allde.floatball.pushTheme", snap)).catch(() => {});
      };
      const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(push, ms); };
      const sub = themeService.onDidColorThemeChange?.(() => schedule(24));
      schedule(120);
      const retry = setTimeout(push, 1500);
      this.dispose = () => { clearTimeout(timer); clearTimeout(retry); sub?.dispose?.(); };
    }
  }
  IThemeService(FloatBallThemeBridgeContribution, undefined, 0);
  ICommandService(FloatBallThemeBridgeContribution, undefined, 1);
  registerWorkbenchContribution2("allde.floatBall.themeBridge", FloatBallThemeBridgeContribution, WorkbenchPhase.AfterRestored);
}
CommandsRegistry.registerCommand("allde.chat.floatBall", async (accessor, args) => {
  const a = args && typeof args === "object" ? args : {};
  const action = String(a.action || "state");
  const chatService = accessor.get(IChatService);
  const widgetService = accessor.get(IChatWidgetService);
  const commands = accessor.get(ICommandService);
  const lms = accessor.get(ILanguageModelsService);
  const fbInsta = accessor.get(IInstantiationService);
  const fbTerminals = accessor.get(ITerminalService);
  const fbStorage = accessor.get(IStorageService);
  // AllDe model-picker-unify-20261218: 悬浮球用的模型条目与 Chat 模型列表同一数据源、同一分组规则（module-2192 ocPickerModelEntries），
  // 悬浮球页面用同一份列表实现（media/floatball/oc-model-picker.js）渲染
  const models = () => {
    const ocVendors = new Set(["allde"]);
    let usesOc = false;
    try { usesOc = lms.getVendors().some((v) => ocVendors.has(v.vendor)); } catch {}
    const list = [];
    for (const id of lms.getLanguageModelIds?.() ?? []) {
      const m = lms.lookupLanguageModel(id);
      if (!m || typeof m.id !== "string" || m.isUserSelectable === false) continue;
      try { if (lms.isModelHidden?.(id)) continue; } catch {}
      if (usesOc && !ocVendors.has(m.vendor)) continue;
      list.push({ identifier: id, metadata: m });
    }
    list.sort((p, q) => String(p.metadata.name || p.metadata.id).localeCompare(String(q.metadata.name || q.metadata.id)));
    return ocPickerModelEntries(lms, list);
  };
  if (action === "theme") return ocFbLiveThemeSnapshot(accessor.get(IThemeService));
  if (action === "manageProviders") { await commands.executeCommand("allde.manageProviders"); return { ok: true }; }
  if (action === "ctx") return ocFbCtxList(accessor);
  // fb-mic-20261126：悬浮球麦克风右键菜单与聊天麦克风右键菜单共用设置（工作台 localStorage 的 hark.dictation.*）
  if (action === "dictation") {
    const ls = globalThis.localStorage;
    const get = (k, dv) => { try { const v = ls.getItem(k); return v === null ? dv : v; } catch { return dv; } };
    const mics = () => Array.isArray(globalThis.__harkMics) ? globalThis.__harkMics : [];
    if (a.set && typeof a.set === "object") {
      const k = String(a.set.key || ""), v = String(a.set.value ?? "");
      try {
        if (k === "source" && ["mic", "mix", "system"].includes(v)) ls.setItem("hark.dictation.source", v);
        else if (k === "language" && ["zh", "auto", "en", "ja", "ko"].includes(v)) ls.setItem("hark.dictation.language", v);
        else if (k === "mic") {
          if (!v) { ls.setItem("hark.dictation.micDevice", ""); ls.removeItem("hark.dictation.micLabel"); }
          else { const m = mics().find((x) => x.label === v); ls.setItem("hark.dictation.micDevice", m ? m.deviceId : ""); ls.setItem("hark.dictation.micLabel", v); }
        }
      } catch {}
    }
    const micId = get("hark.dictation.micDevice", "");
    const micLabel = micId ? (mics().find((x) => x.deviceId === micId)?.label || get("hark.dictation.micLabel", "")) : "";
    return { mic: micId, micLabel, source: get("hark.dictation.source", "mic"), language: get("hark.dictation.language", "zh") };
  }
  if (action === "ctxSearch") return await ocFbCtxSearch(accessor, a.q);
  if (action === "state") {
    const target = ocRemoteChatTarget(chatService, widgetService, lms, a.sessionResource);
    const w = target?.widgetFor();
    const picked = target?.picked() || "";
    let modes = [], mode = "";
    try {
      const ms = w?.input?.currentChatModesObs?.get?.();
      const all = [...(ms?.builtin ?? []), ...(ms?.custom ?? [])];
      modes = all.map((m) => ({ id: String(m.id ?? ""), name: ocFbVal(m.name), label: ocFbVal(m.label) || ocFbVal(m.name) })).filter((m) => m.name);
      mode = ocFbVal(w?.input?.currentModeObs?.get?.()?.name);
    } catch {}
    let effort = null;
    try { effort = ocFbEffort(target?.configView, lms, a.model || picked); } catch {}
    const liveTheme = ocFbLiveThemeSnapshot(accessor.get(IThemeService));
    return { supported: 1, models: models(), model: picked, modes, mode, effort, sessionResource: String(target?.model.sessionResource || ""), ...(liveTheme ? { themeKind: liveTheme.themeKind, themeColors: liveTheme.themeColors } : {}) };
  }
  if (action === "createTemporary") {
    if (ocFbTemporaryRef) await ocFbReleaseTemporary(chatService, ocFbTemporaryRef.object.sessionResource.toString());
    const ref = chatService.startNewLocalSession("panel", { temporary: true, canUseTools: true, disableBackgroundKeepAlive: true, debugOwner: "AllDe#floatBallTemporary" });
    ocFbTemporaryRef = ref;
    return { sessionResource: ref.object.sessionResource.toString() };
  }
  if (action === "releaseTemporary") {
    await ocFbReleaseTemporary(chatService, a.sessionResource);
    return { ok: true };
  }
  const temporary = typeof ocFbTemporaryRef !== "undefined" ? ocFbTemporaryRef?.object : void 0;
  const ocFbDrainPending = (sessionModel) => {
    for (const p of [...(sessionModel?.getPendingRequests?.() ?? [])]) {
      const rid = p?.request?.id ?? p?.id;
      if (rid) {
        try { chatService.removePendingRequest?.(sessionModel.sessionResource, rid); } catch {}
      }
    }
    if (sessionModel?.getPendingRequests?.()?.length) {
      try { chatService.setPendingRequests?.(sessionModel.sessionResource, []); } catch {}
    }
  };
  if (action === "readTemporary" || action === "sendTemporary" || action === "stopTemporary") {
    if (!temporary || temporary.sessionResource.toString() !== a.sessionResource || chatService.getSession(temporary.sessionResource) !== temporary) {
      if (action === "readTemporary") return { ok: false };
      if (action === "stopTemporary") return { ok: true, ended: true };
      throw new Error("临时对话已结束。");
    }
    if (action === "readTemporary") {
      const approvals = ocWrPendingConfirmations(temporary).slice(0, 10).map((entry) => ocWrDescribeConfirmation(entry, a.sessionResource));
      const active = !!temporary.requestInProgress.get() || !!temporary.hasActiveRequest?.get?.() || approvals.length > 0;
      // 前一轮因报错或取消结束时 ChatService 不会继续消费队列；悬浮球无排队抽屉，自动清掉孤立排队项避免界面永久卡在「正在生成…」
      if (!active && temporary.getPendingRequests?.()?.length) {
        ocFbDrainPending(temporary);
      }
      const busy = active || !!temporary.getPendingRequests?.()?.length;
      // 只传渲染所需的附件名称，避免轮询时重复传输图片和文件内容（保留跨会话 AI 来信身份标记 allde-ai-peer:*）。
      const requests = temporary.toJSON().requests.map((r) => ({
        ...r, variableData: { variables: (r.variableData?.variables || []).map((v) => String(v?.id || "").startsWith("allde-ai-peer:") ? { kind: v.kind, id: v.id, name: v.name, value: v.value } : { kind: v.kind, name: v.name }) }
      }));
      return { ok: true, busy, approvals, requests: JSON.parse(JSON.stringify(requests)) };
    }
  }
  if (action === "live") {
    const model = typeof a.sessionResource === "string" && a.sessionResource ? chatService.getSession(URI.parse(a.sessionResource)) : void 0;
    if (!model) return { ok: false };
    let data = null;
    try { data = typeof model.toJSON === "function" ? model.toJSON() : model.toExport?.(); } catch {}
    const reqs = Array.isArray(data?.requests) ? data.requests.slice(-1) : [];
    return { ok: true, busy: !!model.requestInProgress?.get?.(), requests: JSON.parse(JSON.stringify(reqs)) };
  }
  if (action === "effort" || action === "modelConfig") {
    if (action === "modelConfig" && a.virtualConfig && typeof a.virtualConfig === "object" && !Array.isArray(a.virtualConfig)) {
      const id = typeof a.model === "string" && a.model ? a.model : "";
      if (id && !lms.lookupLanguageModel(id) && !lms.hasResolvedVendor?.("allde")) {
        try { await lms.selectLanguageModels?.({ vendor: "allde" }); } catch {}
      }
      const curCfg = { ...a.virtualConfig };
      if (a.set && typeof a.set === "object" && a.set.key) {
        if (!id) throw new Error("未选择模型。");
        curCfg[a.set.key] = ocRemoteOption(lms, id, a.set.key, a.set.value);
      }
      return ocFbModelConfig({ input: { getModelConfiguration: () => curCfg } }, lms, id);
    }
    const target = ocRemoteChatTarget(chatService, widgetService, lms, a.sessionResource);
    const id = typeof a.model === "string" && a.model ? a.model : target?.picked() || "";
    if (id && !lms.lookupLanguageModel(id) && !lms.hasResolvedVendor?.("allde")) {
      try { await lms.selectLanguageModels?.({ vendor: "allde" }); } catch {}
    }
    const writing = action === "effort" || !!a.set;
    if (writing && a.sessionResource && !target) throw new Error("目标会话不可用；没有修改其它输入框。");
    if (a.sessionResource && !target && !writing) return { model: id, sections: [] };
    if (writing) {
      if (!id) throw new Error("未选择模型。");
      const key = action === "effort" ? ocFbEffort(target?.configView, lms, id)?.key : a.set?.key;
      if (!key) throw new Error("这个模型没有对应的配置项。");
      const val = ocRemoteOption(lms, id, key, action === "effort" ? a.value : a.set.value);
      if (target) {
        target.set(id, { [key]: val });
        if (a.persistDefault === true) {
          try { await lms.setModelConfiguration?.(id, { ...lms.getModelConfiguration?.(id), [key]: val }); } catch {}
        }
      } else if (a.persistDefault === true) {
        await lms.setModelConfiguration?.(id, { ...lms.getModelConfiguration?.(id), [key]: val });
      }
    }
    return action === "effort" ? ocFbEffort(target?.configView, lms, id) : ocFbModelConfig(target?.configView, lms, id);
  }
  if (action === "stop" || action === "stopTemporary") {
    if (typeof a.sessionResource !== "string" || !a.sessionResource) {
      if (action === "stopTemporary") return { ok: true, ended: true };
      throw new Error("未指定目标会话，没有停止任何对话。");
    }
    const res = URI.parse(a.sessionResource);
    const target = chatService.getSession(res);
    if (!target || target.sessionResource.toString() !== res.toString()) {
      if (action === "stopTemporary") return { ok: true, ended: true };
      throw new Error("目标会话未在本窗口加载。");
    }
    const pendingConfs = ocWrPendingConfirmations(target);
    const wasBusy = !!target.requestInProgress?.get?.() || !!target.hasActiveRequest?.get?.() || !!target.getPendingRequests?.()?.length || pendingConfs.length > 0;
    if (!wasBusy && action !== "stopTemporary") throw new Error("目标会话没有正在生成的请求。");
    ocFbDrainPending(target);
    for (const entry of pendingConfs) {
      try {
        const desc = ocWrDescribeConfirmation(entry, target.sessionResource.toString());
        await commands.executeCommand("allde.chat.resolveConfirmation", { sessionResource: target.sessionResource.toString(), id: desc.id, allow: false });
      } catch {}
    }
    await chatService.cancelCurrentRequestForSession(target.sessionResource, "floatBall");
    try { target.setOcExternalActive?.(false); } catch {}
    const lastResp = target.lastRequest?.response;
    if (lastResp && (lastResp.isInProgress?.get?.() || lastResp.isIncomplete?.get?.())) {
      try { lastResp.cancel?.(); } catch {}
      try { lastResp.complete?.(); } catch {}
    }
    ocFbDrainPending(target);
    return { ok: true, stopped: wasBusy };
  }
  if (action !== "send" && action !== "sendTemporary") throw new Error("Unknown float ball action.");
  // fb-redo-20261126：悬浮球 / 网页端的消息全部在后台发：直接交给聊天服务（chatService.sendRequest），
  // 不切换桌面焦点。只读目标会话自己的模型、模式和工具；未挂载输入框时使用该会话或服务的默认值。
  const text = String(a.text || "");
  if (!text.trim()) throw new Error("\u6D88\u606F\u4E3A\u7A7A\u3002");
  let resource;
  if (action === "sendTemporary") {
    const inFlight = () => temporary.requestInProgress.get() || temporary.hasActiveRequest?.get?.();
    if (inFlight()) {
      if (a.interrupt) {
        await chatService.cancelCurrentRequestForSession(temporary.sessionResource, "floatBallVoiceBargeIn");
        for (let w = 0; w < 12 && inFlight(); w++) {
          await new Promise((r) => setTimeout(r, 25));
        }
      } else if (!a.steer) {
        throw new Error("临时对话还在生成，请稍后再发。");
      }
    }
    resource = temporary.sessionResource;
  } else if (typeof a.key === "string" && a.key) {
    if (!/^[a-f0-9]{64}$/.test(a.key)) throw new Error("Invalid shared chat key.");
    if (!a.sessionResource) throw new Error("缺少目标会话。");
    const reply = await commands.executeCommand("allde.workspaceHub.prepareContinuation", a.key, a.sessionResource);
    if (!reply?.data || !Array.isArray(reply.data.requests)) throw new Error("Shared chat data is unavailable.");
    if (!a.sessionResource || a.sessionResource !== reply.sessionResource) throw new Error("目标对话的标识已改变，未发送消息。");
    const res0 = URI.parse(reply.sessionResource);
    const existing = chatService.getSession(res0);
    if (existing?.requestInProgress.get() || existing?.hasActiveRequest?.get?.()) {
      if (a.interrupt) {
        await chatService.cancelCurrentRequestForSession(existing.sessionResource, "floatBallInterrupt");
        for (let w = 0; w < 12 && (existing.requestInProgress.get() || existing.hasActiveRequest?.get?.()); w++) {
          await new Promise((r) => setTimeout(r, 25));
        }
      } else if (!a.steer && !a.queue) {
        throw new Error("\u8FD9\u4E2A\u5BF9\u8BDD\u8FD8\u5728\u751F\u6210\uFF0C\u7B49\u5B83\u7ED3\u675F\u540E\u518D\u53D1\u3002");
      }
    }
    if (existing && reply.wasOwner) {
      resource = existing.sessionResource;
    } else {
      const data = revive(reply.data);
      const recoveredInput = ocRecoverInputStateFromRequests(data, lms);
      const recovered = existing ? { ...data, sessionId: generateUuid(), creationDate: Date.now(), customTitle: `${data.customTitle || "\u5171\u4EAB\u804A\u5929"} \xB7 \u6062\u590D`, inputState: recoveredInput, pendingRequests: void 0 } : { ...data, inputState: recoveredInput, pendingRequests: void 0 };
      const ref = chatService.loadSessionFromData(recovered, "AllDe#floatBallContinue");
      ocFbHold(ref);
      resource = ref.object.sessionResource;
    }
  } else {
    const ref = chatService.startNewLocalSession("panel" /* Chat */, { canUseTools: true, debugOwner: "AllDe#floatBall" });
    ocFbHold(ref);
    resource = ref.object.sessionResource;
  }
  if (!a.key && a.workspace && typeof a.workspace === "object" && a.workspace.path) {
    await commands.executeCommand("allde.chat.webWorkspace", { action: "set", sessionResource: resource.toString(), entry: { kind: "folder", path: String(a.workspace.path), name: String(a.workspace.name || "") } });
  }
  const attachedContext = [];
  let n = 0;
  for (const img of Array.isArray(a.images) ? a.images.slice(0, 8) : []) {
    if (!img || typeof img.data !== "string" || !img.data) continue;
    const bytes = ocFbBytes(img.data);
    if (!bytes.length) continue;
    const ref = typeof img.path === "string" && img.path ? URI.file(img.path) : void 0;
    attachedContext.push({ kind: "image", id: `ocfb-image-${Date.now()}-${n++}-${bytes.length}`, name: String(img.name || "\u622A\u56FE"), value: bytes, mimeType: String(img.mime || "image/png"), isPasted: true, references: ref ? [{ reference: ref, kind: "reference" }] : [] });
  }
  const files = (Array.isArray(a.files) ? a.files : []).filter((p) => typeof p === "string" && p).slice(0, 20).map((p) => URI.file(p));
  for (const uri of files) attachedContext.push({ kind: "file", id: uri.toString(), name: uri.path.split("/").pop() || uri.fsPath, value: uri });
  const target = ocRemoteChatTarget(chatService, widgetService, lms, resource);
  if (!target) throw new Error("目标会话已关闭，未发送消息。");
  let ctxFailed = 0;
  if (Array.isArray(a.contexts) && a.contexts.length) {
    const seen = new Set(attachedContext.map((e) => e.id));
    const r = await ocFbCtxEntries(fbInsta, fbTerminals, a.contexts, target.widgetFor());
    ctxFailed = r.failed;
    for (const e of r.entries) if (!seen.has(e.id)) { seen.add(e.id); attachedContext.push(e); }
  }
  if (typeof a.voiceContext === "string" && a.voiceContext.trim()) {
    attachedContext.push({ kind: "generic", id: `ocfb-voice-ctx-${Date.now()}`, name: "Skydive 实时感知", value: a.voiceContext.trim().slice(0, 2000) });
  }
  const peerAttachment = buildAiPeerAttachment(a.peerMeta);
  if (peerAttachment) {
    recordAiPeerTurnMeta(fbStorage, resource.toString(), "", text, a.peerMeta);
    attachedContext.push(peerAttachment);
  }
  const opts = { attachedContext };
  const targetInFlight = target.model.requestInProgress?.get?.() || target.model.hasActiveRequest?.get?.();
  if ((a.steer || a.queue || a.interrupt) && targetInFlight) {
    opts.queue = a.queue === "queued" ? "queued" : "steering";
  }
  let modelId = "";
  if (a.model && typeof a.model === "object" && (a.model.vendor || a.model.id)) {
    for (const id of lms.getLanguageModelIds?.() ?? []) {
      const m = lms.lookupLanguageModel(id);
      if (m && (!a.model.vendor || String(m.vendor) === String(a.model.vendor)) && (!a.model.id || String(m.id) === String(a.model.id))) { modelId = id; break; }
    }
  }
  if (a.model && (a.model.id || a.model.vendor) && !modelId) throw new Error("选定的模型已不可用，未发送消息。");
  modelId ||= target.picked();
  if (modelId) {
    // A new floating-panel draft can carry its own model settings without borrowing a live widget.
    if (!a.key && a.draftConfig && typeof a.draftConfig === "object") {
      const patch = Object.fromEntries(Object.entries(a.draftConfig).slice(0, 40).map(([k, v]) => [k, ocRemoteOption(lms, modelId, k, v)]));
      if (Object.keys(patch).length) target.set(modelId, patch);
    }
    opts.userSelectedModelId = modelId;
    opts.userSelectedModelConfiguration = target.read(modelId);
  }
  if (chatService.getSession(resource) !== target.model) throw new Error("目标会话已关闭，未发送消息。");
  Object.assign(opts, target.widgetFor()?.getModeRequestOptions?.() || {});
  // 后台新建或续聊时可能没有输入框。省略模式会按 ask 查找，而 AllDe 只注册了 agent。
  if (!opts.modeInfo?.kind) {
    opts.modeInfo = { isBuiltin: true, telemetryModeId: "agent", ...opts.modeInfo, kind: "agent" };
  }
  const beforeCount = target.model.getRequests?.()?.length ?? 0;
  const result = await chatService.sendRequest(resource, text, opts);
  if (result && result.kind === "rejected") throw new Error(String(result.reason || "\u53D1\u9001\u88AB\u62D2\u7EDD\u3002"));
  const finalResourceStr = (result?.newSessionResource || resource).toString();
  const newReq = target.model.getRequests?.()?.at?.(-1);
  if (a.peerMeta && newReq?.id) {
    recordAiPeerTurnMeta(fbStorage, finalResourceStr, newReq.id, text, a.peerMeta);
  }
  if (a.waitForReply) {
    if (result?.data?.responseCompletePromise) {
      await result.data.responseCompletePromise;
    } else {
      const deadline = Date.now() + (Number(a.timeoutMs) || 10 * 60 * 1000);
      while (Date.now() < deadline) {
        if (!target.model.requestInProgress?.get?.() && (target.model.getRequests?.()?.length ?? 0) > beforeCount) break;
        await new Promise((r) => setTimeout(r, 120));
      }
    }
    const doneReq = (newReq?.id && target.model.getRequests?.()?.find((r) => r.id === newReq.id)) || target.model.getRequests?.()?.at?.(-1);
    return { ok: true, sessionResource: finalResourceStr, reply: extractResponseMarkdown(doneReq), images: n, files: files.length, contexts: attachedContext.length - n - files.length, contextFailed: ctxFailed };
  }
  return { ok: true, sessionResource: finalResourceStr, images: n, files: files.length, contexts: attachedContext.length - n - files.length, contextFailed: ctxFailed };
});

// A process-wide quit would also close other windows whose extension hosts we
// cannot drain. Do not infer their state from this window's chat models.
CommandsRegistry.registerCommand("allde.chat.updateWindowCount", accessor => accessor.get(INativeHostService).getWindowCount());
CommandsRegistry.registerCommand("allde.chat.mainProcessId", accessor => accessor.get(INativeHostService).getProcessId());
CommandsRegistry.registerCommand("allde.chat.setSourceUpdateActive", (_accessor, active) => {
  globalThis.__ocSourceUpdateActive = active === true;
  return globalThis.__ocSourceUpdateActive;
});
CommandsRegistry.registerCommand("allde.chat.flushBeforeUpdateQuit", async accessor => {
  const chatService = accessor.get(IChatService);
  const commands = accessor.get(ICommandService);
  try {
    await Promise.race([
      Promise.allSettled([
        Promise.resolve(chatService.ocFlushAutoPersist?.(true)),
        Promise.resolve(commands.executeCommand("allde.chat.blueprintNodeSession", { op: "flushAll" }))
      ]),
      new Promise(r => setTimeout(r, 2500))
    ]);
  } catch {}
  return true;
});
// update-lossless-20261226: capture & restore queued/steering follow-up messages across source updates.
CommandsRegistry.registerCommand("allde.chat.capturePendingRequests", accessor => {
  const chatService = accessor.get(IChatService);
  const out = [];
  for (const model of chatService.chatModels?.get?.() ?? []) {
    if (!model?.sessionResource) continue;
    const pending = model.getPendingRequests?.();
    if (!Array.isArray(pending) || !pending.length) continue;
    const temp = model._ocTemporaryState && typeof model._ocTemporaryState === "object" ? model._ocTemporaryState : null;
    const surface = temp?.collab ? "collab" : temp?.blueprint ? "blueprint" : "chat";
    const surfaceKey = typeof temp?.key === "string" ? temp.key : "";
    const requests = pending.map((p) => {
      const text = String(p?.request?.message?.text || "").trim();
      if (!text) return null;
      return {
        text,
        kind: p?.kind === "steering" ? "steering" : "queued",
        modelId: String(p?.sendOptions?.userSelectedModelId || p?.request?.modelId || ""),
        modeKind: String(p?.sendOptions?.modeInfo?.kind || "agent")
      };
    }).filter(Boolean);
    if (!requests.length) continue;
    out.push({
      sessionResource: model.sessionResource.toString(),
      surface,
      surfaceKey,
      requests
    });
  }
  return out;
});
CommandsRegistry.registerCommand("allde.chat.restorePendingRequests", async (accessor, items) => {
  if (!Array.isArray(items) || !items.length) return { ok: true, restored: 0 };
  const chatService = accessor.get(IChatService);
  const commands = accessor.get(ICommandService);
  const lms = accessor.get(ILanguageModelsService);
  let restored = 0;
  for (const entry of items) {
    if (!entry || !Array.isArray(entry.requests) || !entry.requests.length) continue;
    try {
      let existing = null;
      if ((entry.surface === "collab" || entry.surface === "blueprint") && entry.surfaceKey) {
        const ensured = await commands.executeCommand("allde.chat.blueprintNodeSession", {
          op: "ensure",
          surface: entry.surface,
          key: entry.surfaceKey,
          ...(entry.serializedData ? { serializedData: entry.serializedData } : {})
        }).catch(() => null);
        if (ensured?.resource) existing = chatService.getSession(URI.parse(ensured.resource));
      } else if (entry.sessionResource) {
        const uri = URI.parse(entry.sessionResource);
        existing = chatService.getSession(uri);
        if (!existing && typeof chatService.acquireOrLoadSession === "function") {
          const cts = new CancellationTokenSource();
          try {
            const ref = await chatService.acquireOrLoadSession(uri, "panel" /* Chat */, cts.token, "AllDe#updatePendingRestore");
            if (ref) {
              ocFbHold(ref);
              existing = ref.object;
            }
          } finally {
            cts.dispose();
          }
        }
      }
      if (!existing) continue;
      for (const req of entry.requests) {
        if (!req?.text) continue;
        const opts = {
          queue: req.kind === "steering" ? "steering" : "queued",
          modeInfo: { isBuiltin: true, telemetryModeId: req.modeKind || "agent", kind: req.modeKind || "agent" }
        };
        if (req.modelId && lms.lookupLanguageModel?.(req.modelId)) {
          opts.userSelectedModelId = req.modelId;
        }
        try {
          await chatService.sendRequest(existing.sessionResource, req.text, opts);
          restored += 1;
        } catch {}
      }
    } catch {}
  }
  return { ok: true, restored };
});
// update-lossless-20261226: capture & restore workbench layout, active chat session, unsent draft, scroll position, embedded slots, and active editor across source updates.
CommandsRegistry.registerCommand("allde.chat.captureUpdateUiSnapshot", async accessor => {
  const layoutService = accessor.get(IWorkbenchLayoutService);
  const widgetService = accessor.get(IChatWidgetService);
  const editorService = accessor.get(IEditorService);
  const editorGroupsService = accessor.get(IEditorGroupsService);
  const commands = accessor.get(ICommandService);
  const layout = {};
  for (const partId of ["workbench.parts.sidebar", "workbench.parts.auxiliarybar", "workbench.parts.panel"]) {
    try { layout[partId] = layoutService.isVisible(partId); } catch {}
  }
  const activeEditor = (() => {
    try {
      const ed = editorService.activeEditor;
      if (!ed) return null;
      const res = EditorResourceAccessor.getOriginalUri(ed) || ed.resource;
      return {
        typeId: String(ed.typeId || ""),
        viewType: String(ed.viewType || ed.webview?.viewType || ""),
        name: String(ed.getName?.() || ""),
        resource: res ? res.toString() : "",
        isWebview: /webview/i.test(String(ed.typeId || "")),
        groupIndex: editorGroupsService.groups?.indexOf?.(editorGroupsService.activeGroup) ?? 0
      };
    } catch { return null; }
  })();
  const lastFocused = widgetService.lastFocusedWidget;
  const widgets = [];
  for (const w of widgetService.getAllWidgets?.() ?? []) {
    try {
      const sr = w?.viewModel?.sessionResource?.toString?.() || "";
      if (!sr) continue;
      const temp = w?.viewModel?.model?._ocTemporaryState;
      if (temp?.collab || temp?.blueprint) continue;
      const input = w.inputPart ?? w.input;
      const draft = String(input?.inputEditor?.getValue?.() || "");
      const modelId = String(w?.viewModel?.model?.inputModel?.state?.get?.()?.selectedModel?.identifier || "");
      const list = w.tree ?? w.list;
      const scrollTop = typeof list?.scrollTop === "number" && Number.isFinite(list.scrollTop) ? Math.round(list.scrollTop) : void 0;
      const scrollHeight = typeof list?.scrollHeight === "number" && Number.isFinite(list.scrollHeight) ? Math.round(list.scrollHeight) : void 0;
      const renderHeight = typeof list?.renderHeight === "number" && Number.isFinite(list.renderHeight) ? Math.round(list.renderHeight) : void 0;
      const atBottom = scrollTop !== void 0 && scrollHeight !== void 0 && renderHeight !== void 0
        ? (scrollHeight - (scrollTop + renderHeight)) <= 48
        : true;
      const isEditorWidget = Boolean(w?.domNode?.closest?.(".editor-instance, .editor-container"));
      const visible = Boolean(w?.visible === true && w?.domNode?.isConnected && w.domNode.getClientRects?.().length > 0);
      widgets.push({
        sessionResource: sr,
        isEditor: isEditorWidget,
        visible,
        isLastFocused: w === lastFocused,
        draft: draft.slice(0, 16000),
        modelId,
        scrollTop,
        atBottom
      });
    } catch {}
  }
  let slots = [];
  try {
    const captured = await commands.executeCommand("allde.chat.blueprintNodeSession", { op: "captureSlots" });
    if (Array.isArray(captured)) slots = captured;
  } catch {}
  return { version: 2, layout, activeEditor, widgets, slots, savedAt: Date.now() };
});
CommandsRegistry.registerCommand("allde.chat.restoreUpdateUiSnapshot", async (accessor, snap) => {
  if (!snap || typeof snap !== "object") return false;
  const layoutService = accessor.get(IWorkbenchLayoutService);
  const widgetService = accessor.get(IChatWidgetService);
  const editorService = accessor.get(IEditorService);
  const commands = accessor.get(ICommandService);
  if (snap.layout && typeof snap.layout === "object") {
    for (const partId of ["workbench.parts.sidebar", "workbench.parts.auxiliarybar", "workbench.parts.panel"]) {
      if (typeof snap.layout[partId] !== "boolean") continue;
      try {
        if (layoutService.isVisible(partId) !== snap.layout[partId]) {
          layoutService.setPartHidden(!snap.layout[partId], partId);
        }
      } catch {}
    }
  }
  const applyWidgetUi = (w, entry) => {
    if (!w || !entry) return;
    const input = w.inputPart ?? w.input;
    if (entry.draft && input && !String(input.inputEditor?.getValue?.() || "").trim()) {
      try { input.setValue?.(entry.draft, false); } catch {}
    }
    setTimeout(() => {
      try {
        const list = w.tree ?? w.list;
        if (!list) return;
        if (entry.atBottom) {
          list.scrollTop = Math.max(0, (list.scrollHeight || 0) - (list.renderHeight || 0));
        } else if (typeof entry.scrollTop === "number" && Number.isFinite(entry.scrollTop)) {
          list.scrollTop = Math.max(0, entry.scrollTop);
        }
      } catch {}
    }, 350);
  };
  const widgets = Array.isArray(snap.widgets) ? snap.widgets : [];
  const sidebarEntry = widgets.find((w) => !w.isEditor && w.visible) || widgets.find((w) => !w.isEditor);
  if (sidebarEntry?.sessionResource) {
    try {
      const uri = URI.parse(sidebarEntry.sessionResource);
      const w = await widgetService.openSession(uri, ChatViewPaneTarget, { preserveFocus: !sidebarEntry.isLastFocused });
      if (w) applyWidgetUi(w, sidebarEntry);
    } catch {}
  }
  const editorEntries = widgets.filter((w) => w.isEditor && w.sessionResource);
  if (editorEntries.length) {
    const restoreEditorWidgets = () => {
      for (const entry of editorEntries) {
        try {
          const uri = URI.parse(entry.sessionResource);
          const w = widgetService.getWidgetBySessionResource?.(uri);
          if (w) applyWidgetUi(w, entry);
        } catch {}
      }
    };
    restoreEditorWidgets();
    setTimeout(restoreEditorWidgets, 600);
  }
  if (Array.isArray(snap.slots) && snap.slots.length) {
    try {
      await commands.executeCommand("allde.chat.blueprintNodeSession", { op: "restoreSlotUi", slots: snap.slots });
    } catch {}
  }
  // Restore non-webview active file editor focus if user was focused on a file tab before update
  if (snap.activeEditor && !snap.activeEditor.isWebview && snap.activeEditor.resource && !sidebarEntry?.isLastFocused) {
    try {
      const uri = URI.parse(snap.activeEditor.resource);
      if (uri.scheme === "file" || uri.scheme === "untitled") {
        await editorService.openEditor({ resource: uri, options: { preserveFocus: false } });
      }
    } catch {}
  }
  return true;
});
CommandsRegistry.registerCommand("allde.chat.cancelRemainingForUpdate", async accessor => {
  globalThis.__ocSourceUpdateActive = true;
  const chatService = accessor.get(IChatService);
  let cancelled = 0;
  for (const model of chatService.chatModels?.get?.() ?? []) {
    if (!model?.sessionResource) continue;
    const busy = model.requestInProgress?.get?.() || model.hasActiveRequest?.get?.() || model.getPendingRequests?.()?.length;
    if (!busy) continue;
    try {
      await chatService.cancelCurrentRequestForSession(model.sessionResource, "sourceUpdate");
      cancelled += 1;
    } catch {}
  }
  return cancelled;
});
CommandsRegistry.registerCommand("allde.chat.activeSessions", (accessor, options) => {
  const chatService = accessor.get(IChatService);
  const out = [];
  for (const model of chatService.chatModels?.get?.() ?? []) {
    if (!model?.sessionResource) continue;
    if (!model.requestInProgress?.get?.() && !model.hasActiveRequest?.get?.() && !(options?.includeQueued && model.getPendingRequests?.()?.length)) continue;
    const lastReq = model.getRequests?.()?.at?.(-1);
    out.push({
      sessionResource: model.sessionResource.toString(),
      requestId: lastReq?.id,
      modelId: String(lastReq?.modelId || model.inputModel?.state?.get?.()?.selectedModel?.identifier || "")
    });
  }
  return out;
});

// 源码更新重启后，在原 sessionResource 上直接续跑被打断的对话（不新建副本、保持原对话上下文）
// Only the extension which saved the interruption can arm a one-use checkpoint.
const resumingInterruptions = new Set();
CommandsRegistry.registerCommand('allde.chat.resumeInterruptedInPlace', async (accessor, resource, origin) => {
  if (!resource || resumingInterruptions.has(resource)) return;
  const commands = accessor.get(ICommandService);
  const chats = accessor.get(IChatService);
  const widgets = accessor.get(IChatWidgetService);
  const models = accessor.get(ILanguageModelsService);
  const notifications = accessor.get(INotificationService);
  const uri = URI.parse(resource);
  const session = chats.getSession(uri);
  // The editor and side panel may show the same session with different drafts.
  const findOrigin = () => origin?.inputUri && widgets.getAllWidgets().find(w =>
    w.viewModel?.model === session && w.input?.inputUri?.toString() === origin.inputUri);
  const widget = findOrigin();
  const request = widget?.input?.getResumableRequest?.();
  if (!request || !session || session.getRequests().at(-1) !== request ||
      request.id !== origin.requestId || request.response.result.metadata.agentCheckpointId !== origin.checkpointId) {
    notifications.warn('当前对话或最后一条请求已变化，请回到暂停的对话再继续。');
    return;
  }
  const checkpointId = request.response.result.metadata.agentCheckpointId;
  const modelId = request.modelId;
  const args = { sessionResource: resource, requestId: request.id, checkpointId };
  let lease;
  resumingInterruptions.add(resource);
  try {
    if (!modelId || !models.lookupLanguageModel(modelId)) {
      notifications.warn('原模型暂不可用。请在模型恢复后再次按 Enter，未重新执行原请求。');
      return;
    }
    lease = await commands.executeCommand('allde.chat.prepareInterruptedResume', args);
    if (!lease) {
      notifications.warn('无法验证原检查点，请核对工作区和暂停的对话。未从头执行。');
      return;
    }
    if (chats.getSession(uri) !== session || findOrigin() !== widget ||
        widget.input.getResumableRequest() !== request || session.getRequests().at(-1) !== request ||
        request.response.result?.metadata?.agentCheckpointId !== checkpointId || request.modelId !== modelId ||
        !models.lookupLanguageModel(modelId)) {
      notifications.warn('校验期间对话、输入或检查点已变化，本次未继续。');
      return;
    }
    const target = ocRemoteChatTarget(chats, widgets, models, uri, widget);
    // resendRequest waits for responseCompletePromise. Keep the guard across the
    // entire handoff and relinquish any unclaimed ticket even on early failure.
    const completion = chats.resendRequest(request, { ...widget.getModeRequestOptions?.(),
      noCommandDetection: true, agentId: 'allde.agent', allDeResumeLease: lease,
      userSelectedModelId: modelId, userSelectedModelConfiguration: target?.read(modelId),
      preserveResponseContent: true }, true);
    // Refresh the reopened reply now, not only after the entire turn finishes.
    try { widget.onDidChangeItems?.(); } catch { /* the view may have closed */ }
    try { globalThis.__ocRefreshSessionStateColors?.(); } catch {}
    await completion;
  } catch {
    await commands.executeCommand('allde.chat.interruptedResumeUnavailable').catch(() => {
      notifications.warn('断点续接命令未能完成，请检查 AllDe 扩展是否可用。');
    });
  } finally {
    if (lease) await commands.executeCommand('allde.chat.releaseInterruptedResume', args, lease).catch(() => {});
    resumingInterruptions.delete(resource);
  }
});
CommandsRegistry.registerCommand("allde.chat.resumeAfterUpdate", async (accessor, args) => {
  const residentCommands = accessor.get(ICommandService);
  const a = args && typeof args === "object" ? args : {};
  const rawRes = typeof a.sessionResource === "string" ? a.sessionResource.trim() : "";
  const text = String(a.text || "").trim();
  const seamless = a.seamless !== false;
  if ((!rawRes && !a.surfaceKey) || (!seamless && !text)) return { ok: false, reason: "missing_args" };
  const chatService = accessor.get(IChatService);
  const widgetService = accessor.get(IChatWidgetService);
  const lms = accessor.get(ILanguageModelsService);
  const uri = rawRes ? URI.parse(rawRes) : void 0;
  let existing = uri ? chatService.getSession(uri) : void 0;
  if (!existing && (a.surface === "collab" || a.surface === "blueprint") && typeof a.surfaceKey === "string" && a.surfaceKey) {
    const ensured = await residentCommands.executeCommand("allde.chat.blueprintNodeSession", {
      op: "ensure",
      surface: a.surface,
      key: a.surfaceKey,
      ...(typeof a.serializedData === "string" && a.serializedData ? { serializedData: a.serializedData } : {}),
      ...(typeof a.root === "string" && a.root ? { root: a.root } : {}),
      ...(a.model && typeof a.model === "object" ? { model: a.model } : {})
    }).catch(() => null);
    if (ensured?.resource) {
      existing = chatService.getSession(URI.parse(ensured.resource));
    }
  }
  if (!existing && uri && typeof chatService.acquireOrLoadSession === "function") {
    const cts = new CancellationTokenSource();
    try {
      const ref = await chatService.acquireOrLoadSession(uri, "panel" /* Chat */, cts.token, "AllDe#updateResume");
      if (ref) {
        ocFbHold(ref);
        existing = ref.object;
      }
    } finally {
      cts.dispose();
    }
  }
  if (!existing) return { ok: false, reason: "session_not_found" };
  const busy = () => existing.requestInProgress?.get?.() || existing.hasActiveRequest?.get?.() || (seamless && existing.getPendingRequests?.()?.length);
  if (busy()) {
    return { ok: true, alreadyRunning: true, sessionResource: existing.sessionResource.toString() };
  }
  const alreadyShownWidget = widgetService.getWidgetBySessionResource?.(existing.sessionResource);
  const focusedModel = widgetService.lastFocusedWidget?.viewModel?.model;
  const sidebarBusy = Boolean(focusedModel && focusedModel !== existing && (focusedModel.requestInProgress?.get?.() || focusedModel.hasActiveRequest?.get?.()));
  // update-lossless-20261226: when preserveLayout is true or resuming embedded collab/blueprint sessions, do not hijack the user's current sidebar/page.
  if (!alreadyShownWidget && !sidebarBusy && a.preserveLayout !== true && a.surface !== "collab" && a.surface !== "blueprint") {
    try {
      await widgetService.openSession(existing.sessionResource, ChatViewPaneTarget);
    } catch {}
  }
  // Opening the widget yields to the UI. Do not displace a newly queued user turn.
  if (seamless && busy()) return { ok: false, reason: 'session_busy', terminal: true };
  const target = ocRemoteChatTarget(chatService, widgetService, lms, existing.sessionResource);
  const lastReq = existing.getRequests?.()?.at?.(-1);
  const lastMeta = lastReq?.response?.result?.metadata;
  const verifiedFallbackOk = Boolean(a.verifiedUpdateHandoff && (!lastReq?.response?.result?.errorDetails || lastReq?.response?.isCanceled) && !lastMeta?.canceled);
  const handoffMatched = a.dutyTaskId
    ? (lastMeta?.alldeUpdateDutyTask === a.dutyTaskId || verifiedFallbackOk)
    : (a.freshRestart || a.antigravityResume || a.collabResume || a.bpResume)
      ? verifiedFallbackOk
      : (Boolean(a.checkpointId) && (Boolean(a.residentProof) || lastMeta?.alldeUpdateCheckpoint === a.checkpointId || verifiedFallbackOk));
  if (seamless && (!a.requestId || lastReq?.id !== a.requestId || !handoffMatched)) {
    return { ok: false, reason: 'request_or_checkpoint_changed', terminal: true };
  }
  const opts = {};
  let modelId = "";
  const reqModelId = typeof lastReq?.modelId === "string" ? lastReq.modelId.trim() : "";
  if (reqModelId && lms.lookupLanguageModel?.(reqModelId)) {
    modelId = reqModelId;
  }
  if (!modelId && a.model && typeof a.model === "object" && (a.model.vendor || a.model.id)) {
    const wantId = String(a.model.id || "").trim();
    const wantVendor = String(a.model.vendor || "").trim();
    for (const id of lms.getLanguageModelIds?.() ?? []) {
      const m = lms.lookupLanguageModel(id);
      const mid = String(m?.id || "");
      const idMatch = !wantId || id === wantId || mid === wantId || id.endsWith("/" + wantId) || wantId.endsWith("/" + mid);
      const vendorMatch = !wantVendor || String(m?.vendor || "") === wantVendor;
      if (m && vendorMatch && idMatch) {
        modelId = id;
        break;
      }
    }
  }
  if (!modelId && a.surface === "collab") {
    // Group collab speakers resolve their own member models inside handleCollabTurn; any selectable model satisfies dispatch.
    modelId = target?.picked?.() || lms.getLanguageModelIds?.()?.find((id) => lms.lookupLanguageModel(id)?.isUserSelectable !== false) || "";
  }
  if (seamless && !modelId) return { ok: false, reason: 'original_model_not_ready' };
  modelId ||= target?.picked?.() || "";
  if (modelId) {
    opts.userSelectedModelId = modelId;
    if (target) opts.userSelectedModelConfiguration = target.read(modelId);
  }
  Object.assign(opts, target?.widgetFor?.()?.getModeRequestOptions?.() || {});
  if (!opts.modeInfo?.kind) {
    opts.modeInfo = { isBuiltin: true, telemetryModeId: "agent", ...opts.modeInfo, kind: "agent" };
  }
  if (seamless && (!lastReq || typeof chatService.resendRequest !== 'function')) return { ok: false, reason: 'resume_unavailable', terminal: true };
  if (seamless && a.residentProof) {
    const stillLast = () => !busy() && existing.getRequests?.()?.at?.(-1) === lastReq && existing.sessionResource.toString() === rawRes &&
      !lastReq.response?.result?.metadata?.alldeUpdateCheckpoint && !lastReq.response?.result?.metadata?.allde && !lastReq.response?.result?.errorDetails;
    if (!stillLast() || !await residentCommands.executeCommand('allde.resident.confirmCheckpoint', {
      sessionResource:rawRes,requestId:lastReq.id,checkpointId:a.checkpointId,residentProof:a.residentProof
    }) || !stillLast()) return {ok:false,reason:'resident_checkpoint_denied',terminal:true};
  }
  if (seamless) {
    // 无缝续接：复用原用户消息与原回复气泡（preserveResponseContent=true 保留重启前已输出内容，不插入新用户消息；
    // 若 freshRestart 且重启前尚未输出任何实质内容，则清空空占位后重新流式输出）
    const existingMd = extractResponseMarkdown(lastReq);
    const hasExistingParts = Boolean(existingMd && existingMd.trim()) || Boolean(lastReq?.response?.response?.value?.some?.((p) => p && (p.kind === "toolInvocationSerialized" || p.kind === "toolInvocation" || (p.kind === "thinking" && String(p.value || "").trim()))));
    opts.preserveResponseContent = !a.freshRestart || hasExistingParts;
    const resendPromise = chatService.resendRequest(lastReq, opts, true);
    // Dispatch is not proof of restoration. Only the agent host can acknowledge that.
    void resendPromise.catch(() => console.warn('[AllDe] checkpoint dispatch failed; not replaying the request'));
    try {
      const activeWidget = widgetService.getWidgetBySessionResource?.(existing.sessionResource);
      activeWidget?.onDidChangeItems?.();
      globalThis.__ocRefreshSessionStateColors?.();
    } catch {}
    return { ok: true, dispatched: true, sessionResource: existing.sessionResource.toString() };
  }
  if (!text) return { ok: false, reason: "no_last_request" };
  const result = await chatService.sendRequest(existing.sessionResource, text, opts);
  if (result && result.kind === "rejected") {
    return { ok: false, reason: String(result.reason || "rejected") };
  }
  return { ok: true, sessionResource: (result?.newSessionResource || existing.sessionResource).toString() };
});

CommandsRegistry.registerCommand("allde.chat.pendingConfirmations", (accessor) => {
  const chatService = accessor.get(IChatService);
  const items = [];
  const seen = new Set();
  const visit = (model) => {
    if (!model?.sessionResource || model.isDisposed || ocViewerModels.has(model)) return;
    const resource = model.sessionResource.toString();
    if (seen.has(resource)) return;
    seen.add(resource);
    for (const entry of ocWrPendingConfirmations(model)) items.push(ocWrDescribeConfirmation(entry, resource));
  };
  for (const model of chatService.chatModels?.get?.() ?? []) {
    visit(model);
  }
  for (const bpEntry of globalThis.__ocBlueprintNodeSessions?.values?.() ?? []) {
    visit(bpEntry?.ref?.object);
  }
  return { supported: true, items };
});
CommandsRegistry.registerCommand("allde.chat.resolveConfirmation", async (accessor, args) => {
  if (!args || typeof args.sessionResource !== "string" || typeof args.id !== "string") throw new Error("Invalid confirmation reference.");
  const chatService = accessor.get(IChatService);
  let model = chatService.getSession(URI.parse(args.sessionResource));
  if (!model || model.sessionResource?.toString?.() !== args.sessionResource) {
    for (const bpEntry of globalThis.__ocBlueprintNodeSessions?.values?.() ?? []) {
      const cand = bpEntry?.ref?.object;
      if (cand && !cand.isDisposed && cand.sessionResource?.toString?.() === args.sessionResource) {
        model = cand;
        break;
      }
    }
  }
  if (!model || model.sessionResource.toString() !== args.sessionResource) return false;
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
    const syncWins = new Set();
    if (typeof mainWindow !== "undefined" && mainWindow) syncWins.add(mainWindow);
    for (const w of widgetService.getAllWidgets?.() ?? []) {
      const win = w?.domNode?.ownerDocument?.defaultView;
      if (win) syncWins.add(win);
      if (w?.viewModel?.sessionResource?.toString?.() === args.sessionResource) {
        try { w.input?.clearQuestionCarousel?.(void 0, cKey); } catch {}
      }
    }
    for (const win of syncWins) {
      try {
        const EvCtor = win.CustomEvent || CustomEvent;
        win.dispatchEvent(new EvCtor("oc-question-carousel-sync", {
          detail: { carousel, resolveId: carousel.resolveId, source: "resolveConfirmation" }
        }));
      } catch {}
    }
    flushStateColors();
    return true;
  }
  if (entry.kind === "elicitation") {
    if (allow) await entry.part.accept(true);
    else if (typeof entry.part.reject === "function") await entry.part.reject();
    else return false;
    flushStateColors();
    return true;
  }
  const custom = entry.kind === "tool" && Array.isArray(entry.state.confirmationMessages?.customOptions) ? entry.state.confirmationMessages.customOptions : [];
  if (custom.length && typeof args.option === "string") {
    const opt = custom.find((o) => String(o?.id ?? "") === args.option);
    if (!opt) return false;
    entry.state.confirm({ type: 4 /* UserAction */, selectedButton: opt.id, selectedButtonKind: opt.kind });
    flushStateColors();
    return true;
  }
  if (entry.kind === "tool" && allow && custom.length) return false;
  if (allow && (args.alwaysAllow === true || args.decision === "allow_always" || args.decision === "allow_session")) {
    const ocSessionAllow = entry.kind === "tool" ? entry.state.confirmationMessages?.ocSessionAllow : void 0;
    if (ocSessionAllow?.sessionKey && ocSessionAllow.ruleKey) {
      try {
        if (!(globalThis.__ocSessionAlwaysAllow instanceof Map)) globalThis.__ocSessionAlwaysAllow = new Map();
        let rules = globalThis.__ocSessionAlwaysAllow.get(ocSessionAllow.sessionKey);
        if (!rules) globalThis.__ocSessionAlwaysAllow.set(ocSessionAllow.sessionKey, rules = new Set());
        rules.add(ocSessionAllow.ruleKey);
      } catch {}
    }
  }
  entry.state.confirm(allow ? { type: 4 /* UserAction */ } : { type: 5 /* Skipped */ });
  flushStateColors();
  return true;
});
// collab-voice-20261127：团队协作页的语音输入 = Chat 的听写（同一个 IChatSpeechToTextService、同一套 hark.dictation.* 麦克风/识别声音/语言设置），右键菜单与 Chat 麦克风相同
CommandsRegistry.registerCommand("allde.chat.dictation", async (accessor, args) => {
  const a = args && typeof args === "object" ? args : {};
  const action = String(a.action || "state");
  const speech = accessor.get(IChatSpeechToTextService);
  const surface = "allde-collab";
  if (action === "start") {
    if (speech.state === "recording" && speech.currentSurface === surface) return { recording: true, state: String(speech.state) };
    if (speech.state !== "idle") { try { await speech.cancel(); } catch {} }
    await speech.start(mainWindow, surface);
    return { recording: speech.state === "recording", state: String(speech.state) };
  }
  if (action === "stop") {
    if (speech.state !== "recording") return { text: "", state: String(speech.state) };
    const text = await speech.stopAndTranscribe();
    return { text: String(text || "") };
  }
  if (action === "cancel") { try { await speech.cancel(); } catch {} return { ok: true }; }
  if (action === "menu") {
    const cms = accessor.get(IContextMenuService), cmd = accessor.get(ICommandService), cfg = accessor.get(IConfigurationService), kb = accessor.get(IKeybindingService);
    const doc = mainWindow.document;
    let frame = doc.activeElement && doc.activeElement.tagName === "IFRAME" ? doc.activeElement : null;
    if (!frame) frame = [...doc.querySelectorAll("iframe.webview")].find((f) => { const r = f.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) || null;
    const r = frame ? frame.getBoundingClientRect() : { left: 0, top: 0 };
    const x = Math.round(r.left + (Number(a.x) || 0)), y = Math.round(r.top + (Number(a.y) || 0));
    cms.showContextMenu({ getAnchor: () => ({ x, y }), getActions: () => getDictationContextMenuActions(cmd, cfg, kb, "workbench.action.chat.toggleSpeechToText") });
    return { ok: true };
  }
  return { state: String(speech.state), recording: speech.state === "recording" && speech.currentSurface === surface };
});
CommandsRegistry.registerCommand("allde.chat.liveEditStats", (_accessor, args) => {
  if (!args || typeof args !== "object") return false;
  const reqId = typeof args.requestId === "string" ? args.requestId.trim() : "";
  if (!reqId) return false;
  try { globalThis.__ocSetLiveEditStats?.(reqId, args.editStats); } catch {}
  return true;
});
export {};

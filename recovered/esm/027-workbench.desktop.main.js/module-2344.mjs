// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/toolInvocationParts/allDeChatToolProgressPart.ts
import { Codicon } from "./module-0085.mjs";
import { BaseChatToolInvocationSubPart } from "./module-2323.mjs";
import { IChatToolInvocation } from "./module-0972.mjs";
import { $, EventType, addDisposableListener, append } from "./module-0075.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { localize } from "./module-0001.mjs";
import { ChatCollapsibleContentPart } from "./module-2143.mjs";
import { URI, isUriComponents } from "./module-0032.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IFileService } from "./module-0269.mjs";
import { IWebviewService } from "./module-1042.mjs";
import { asWebviewUri } from "./module-1911.mjs";
import { markCompanionOutput, markPreviewResource } from './allde-companion.mjs';
import { FileAccess } from "./module-0033.mjs";
import { getActiveWindow, getWindow } from "./module-0075.mjs";
import { mainWindow } from "./module-0002.mjs";
import { toDisposable } from "./module-0012.mjs";
import { ocCanPreviewFile, ocPreviewFile, ocInjectHtmlBase, ocCreateInlineHtmlPreview } from "./allde-file-preview.mjs";


// src/vs/workbench/contrib/chat/browser/widget/chatContentParts/toolInvocationParts/allDeChatToolProgressPart.ts
function messageText(message) {
  return typeof message === "string" ? message : message?.value ?? "";
}

function formatDuration(durationMs) {
  if (durationMs === void 0) return "";
  if (durationMs < 1e3) return `${durationMs} ms`;
  return `${(durationMs / 1e3).toFixed(durationMs < 1e4 ? 1 : 0)} s`;
}

function presentationIcon(kind) {
  switch (kind) {
    case "files":
      return Codicon.files;
    case "search":
      return Codicon.search;
    case "edit":
      return Codicon.edit;
    case "terminal":
      return Codicon.terminal;
    case "diagnostics":
      return Codicon.warning;
    case "lsp":
      return Codicon.symbolMethod;
    default:
      return Codicon.tools;
  }
}

// AllDe inline-temp: 临时进度条的占位，放在触发它的那一步（工具卡）里；工具卡重绘时把已画好的进度条搬到新占位，避免闪烁和从 0 回弹。
function ocMakeInlineProgHost(id) {
  const host = $("div.oc-reply-live-progress-slot.oc-progress-inline-host");
  if (!id) return host;
  const k = String(id);
  host.dataset.ocProgHost = k;
  const reg = globalThis.__ocInlineProgHosts ??= /* @__PURE__ */ new Map();
  const prev = reg.get(k);
  if (prev && prev !== host) {
    while (prev.firstChild) host.append(prev.firstChild);
    host.classList.toggle("has-progress", prev.classList.contains("has-progress"));
  }
  reg.delete(k);
  reg.set(k, host);
  if (reg.size > 200) reg.delete(reg.keys().next().value);
  return host;
}

var AllDeChatToolProgressPart = class extends BaseChatToolInvocationSubPart {
  constructor(toolInvocation, message, subtitle, data, previewEvents, openerService, commandService, fileService, webviewService) {
    super(toolInvocation);
    this._previewEvents = previewEvents;
    this.openerService = openerService;
    this.commandService = commandService;
    this.fileService = fileService;
    this.webviewService = webviewService;
    this.codeblocks = [];
    const kind = data.presentationKind ?? "generic";
    const isComplete = IChatToolInvocation.isComplete(toolInvocation);
    const isError = data.isError === true;
    const state = isError ? "error" : isComplete ? "completed" : "running";
    if (kind === "progress") {
      // AllDe: 固定（pinned）进度条显示在回复底部（ChatListItemRenderer.updateAllDeLiveProgressSlot）；临时（temporary，默认）进度条画在这里的占位里，即触发它的那一步。
      this.domNode = ocMakeInlineProgHost(toolInvocation.toolCallId);
      return;
    }
    if (typeof data.output === "string" && data.output.startsWith('{"__alldeCollabMember":1')) {
      try {
        const collabPayload = JSON.parse(data.output);
        if (collabPayload && collabPayload.__alldeCollabMember === 1) {
          this.domNode = this.renderCollabMemberStep(toolInvocation, collabPayload, state);
          return;
        }
      } catch {}
    }
    const activity = $("details.allde-chat-activity");
    activity.open = AllDeChatToolProgressPart.expandedState.get(toolInvocation.toolCallId) ?? false;
    activity.classList.add(`state-${state}`, `kind-${kind}`);
    const header2 = append(activity, $("summary.allde-chat-activity-header"));
    const icon2 = append(header2, $("span.allde-chat-activity-icon"));
    const iconValue = state === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : isError ? Codicon.error : presentationIcon(kind);
    icon2.classList.add(...ThemeIcon.asClassNameArray(iconValue));
    const labels2 = append(header2, $(".allde-chat-activity-labels"));
    const title = messageText(message) || localize(12329, null);
    append(labels2, $("span.allde-chat-activity-title", void 0, title));
    const secondary = data.summary || messageText(subtitle);
    if (secondary) append(labels2, $("span.allde-chat-activity-subtitle", void 0, secondary));
    const meta = append(header2, $("span.allde-chat-activity-meta"));
    meta.textContent = state === "running" ? localize(12328, null) : state === "error" ? localize(12320, null) : formatDuration(data.durationMs) || localize(12319, null);
    const syncExpandedState = () => {
      header2.setAttribute("aria-expanded", String(activity.open));
      AllDeChatToolProgressPart.expandedState.set(toolInvocation.toolCallId, activity.open);
    };
    this._register(addDisposableListener(header2, EventType.CLICK, (event) => {
      event.preventDefault(); event.stopPropagation();
      activity.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
      activity.open = !activity.open;
      syncExpandedState();
    }));
    this._register(addDisposableListener(activity, "toggle", syncExpandedState));
    syncExpandedState();
    if (kind === "edit") this.renderEditSummary(header2, data);
    const body = append(activity, $(".allde-chat-activity-body"));
    if (kind !== "edit") this.renderItems(body, data, kind);
    this.renderMiniDiff(body, data);
    this.renderActions(body, data);
    this.renderMetrics(body, data);
    this.renderCodeSection(body, localize(12321, null), data.input);
    this.renderCodeSection(body, localize(12327, null), data.output);
    if (body.childElementCount === 0) {
      const hint = secondary || (state === "running" ? localize(12328, null) : title);
      if (hint) append(body, $(".allde-chat-activity-metrics", void 0, hint));
    }
    const inlineVisual = this.renderInlineProcessVisual(activity.ownerDocument, data, kind, state);
    const progHost = kind === "terminal" ? ocMakeInlineProgHost(toolInvocation.toolCallId) : null;
    if (inlineVisual || progHost) {
      const wrap = $(".allde-chat-activity-wrap");
      wrap.append(activity);
      if (inlineVisual) wrap.append(inlineVisual);
      if (progHost) wrap.append(progHost);
      this.domNode = wrap;
    } else {
      this.domNode = activity;
    }
  }
  static {
    this.expandedState = /* @__PURE__ */ new Map();
  }
  renderMetrics(parent, data) {
    const visible = (data.metrics || []).filter((metric) => metric && !String(metric.label || "").startsWith("__tp_"));
    if (!visible.length) return;
    const metrics = append(parent, $(".allde-chat-activity-metrics"));
    metrics.textContent = visible.map((metric) => `${metric.label} ${metric.value}`).join(" \xB7 ");
  }
  renderEditSummary(parent, data) {
    if (!data.items?.length) return;
    const items = append(parent, $(".allde-chat-edit-files"));
    for (const item of data.items.slice(0, 12)) {
      const row = this.createResourceRow(items, item, "edit");
      row.classList.add("allde-chat-edit-file");
    }
  }
  renderItems(parent, data, kind) {
    if (!data.items?.length) return;
    const items = append(parent, $(".allde-chat-activity-items"));
    for (const item of data.items.slice(0, 40)) this.createResourceRow(items, item, kind);
    if (data.items.length > 40) {
      append(items, $("span.allde-chat-activity-more", void 0, localize(12324, null, data.items.length - 40)));
    }
  }
  createResourceRow(parent, item, kind) {
    const resource = item.resource ? (URI.isUri(item.resource) ? item.resource : isUriComponents(item.resource) ? URI.revive(item.resource) : URI.revive(item.resource.uri)) : void 0;
    const isWebUri = Boolean(resource && (resource.scheme === "http" || resource.scheme === "https"));
    const row = append(parent, resource ? $("a.allde-chat-activity-item") : $(".allde-chat-activity-item"));
    const icon2 = append(row, $("span.allde-chat-activity-item-icon"));
    if (isWebUri) {
      const host = String(resource.authority || "").replace(/^www\./i, "").split(":")[0];
      if (host) {
        const img = parent.ownerDocument.createElement("img");
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        img.style.cssText = "width:14px;height:14px;border-radius:3px;object-fit:contain;display:block;";
        let triedBackup = false;
        img.onerror = () => {
          if (!triedBackup) {
            triedBackup = true;
            img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
            return;
          }
          img.remove();
          icon2.classList.add(...ThemeIcon.asClassNameArray(Codicon.globe));
        };
        img.src = `https://${host}/favicon.ico`;
        icon2.appendChild(img);
      } else {
        icon2.classList.add(...ThemeIcon.asClassNameArray(Codicon.globe));
      }
    } else {
      const itemIcon = kind === "search" ? Codicon.search : kind === "diagnostics" ? Codicon.warning : kind === "lsp" ? Codicon.symbolMethod : Codicon.file;
      icon2.classList.add(...ThemeIcon.asClassNameArray(itemIcon));
    }
    const labels2 = append(row, $(".allde-chat-activity-item-labels"));
    append(labels2, $("span.allde-chat-activity-item-primary", void 0, item.label));
    if (item.description) append(labels2, $("span.allde-chat-activity-item-secondary", void 0, item.description));
    if (item.added !== void 0 || item.removed !== void 0) {
      const diff4 = append(row, $("span.allde-chat-activity-item-diff"));
      if (item.added !== void 0) append(diff4, $("span.additions", void 0, `+${item.added}`));
      if (item.removed !== void 0) append(diff4, $("span.deletions", void 0, `\u2212${item.removed}`));
    }
    if (resource) {
      row.href = resource.toString();
      row.title = isWebUri ? `${item.label}\n${resource.toString()}` : resource.toString();
      this._register(addDisposableListener(row, EventType.CLICK, (event) => {
        event.stopPropagation();
        event.preventDefault();
        void this.openerService.open(resource, { fromUserGesture: true });
      }));
    }
    return row;
  }
  renderMiniDiff(parent, data) {
    if (!data.diffPreview?.length || !data.diff) return;
    const preview = append(parent, $(".allde-chat-mini-diff"));
    for (const file of data.diffPreview) {
      const fileBlock = append(preview, $(".allde-chat-mini-diff-file"));
      const header2 = append(fileBlock, $(".allde-chat-mini-diff-header"));
      const fileButton = append(header2, $("button.allde-chat-mini-diff-file-button"));
      fileButton.type = "button";
      const fileIcon = append(fileButton, $("span"));
      fileIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.file));
      append(fileButton, $("span.allde-chat-mini-diff-path", void 0, file.path));
      this._register(addDisposableListener(fileButton, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openResource", { path: file.path })));
      const openDiff = append(header2, $("button.allde-chat-mini-diff-open"));
      openDiff.type = "button";
      openDiff.title = localize(12325, null);
      const diffIcon = append(openDiff, $("span"));
      diffIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.diff));
      this._register(addDisposableListener(openDiff, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openDiff", { diff: data.diff, path: file.path })));
      for (let hunkIndex = 0; hunkIndex < file.hunks.length; hunkIndex += 1) {
        if (hunkIndex > 0) append(fileBlock, $(".allde-chat-mini-diff-gap", void 0, "\xB7\xB7\xB7"));
        const code = append(fileBlock, $(".allde-chat-mini-diff-code"));
        for (const line of file.hunks[hunkIndex].lines) {
          const row = append(code, $(`.allde-chat-mini-diff-line.${line.kind}`));
          const lineNumber = line.kind === "delete" ? line.oldLine : line.newLine;
          append(row, $("span.allde-chat-mini-diff-line-number", void 0, lineNumber === void 0 ? "" : String(lineNumber)));
          append(row, $("span.allde-chat-mini-diff-marker", void 0, line.kind === "add" ? "+" : line.kind === "delete" ? "\u2212" : ""));
          const text2 = append(row, $("span.allde-chat-mini-diff-text", void 0, line.text || " "));
          text2.title = line.text;
        }
        if (file.hunks[hunkIndex].truncated) append(code, $(".allde-chat-mini-diff-truncated", void 0, localize(12322, null)));
      }
      if (file.truncated) append(fileBlock, $(".allde-chat-mini-diff-truncated", void 0, localize(12323, null)));
    }
  }
  renderActions(parent, data) {
    if (!data.terminalId) return;
    const actions = append(parent, $(".allde-chat-activity-actions"));
    const button = append(actions, $("button.allde-chat-activity-action"));
    button.type = "button";
    const icon2 = append(button, $("span"));
    icon2.classList.add(...ThemeIcon.asClassNameArray(Codicon.terminal));
    append(button, $("span", void 0, localize(12326, null)));
    this._register(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openTerminal", data.terminalId)));
  }
  renderCodeSection(parent, label3, value2) {
    if (!value2) return;
    const section = append(parent, $(".allde-chat-activity-section"));
    append(section, $("span.allde-chat-activity-section-label", void 0, label3));
    const pre = append(section, $("pre"));
    pre.textContent = value2;
  }
  renderLiveProgressWidget(toolInvocation, message, subtitle, data, state) {
    const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
    const doc = win.document;
    if (!doc.getElementById("oc-vsc-live-progress-style")) {
      const st = doc.createElement("style");
      st.id = "oc-vsc-live-progress-style";
      st.textContent = [
        ".oc-vsc-progress-widget { display: flex; flex-direction: column; gap: 6px; padding: 7px 11px 8px; margin: 3px 0; max-width: 620px; border-radius: 6px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.24))); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 84%, var(--vscode-foreground, #fff) 2%); }",
        ".oc-vsc-prog-top { display: flex; align-items: center; gap: 7px; min-width: 0; }",
        ".oc-vsc-prog-ico { flex: none; width: 14px; height: 14px; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; color: var(--vscode-descriptionForeground); }",
        ".oc-vsc-progress-widget.state-completed .oc-vsc-prog-ico { color: var(--vscode-testing-iconPassed, #3fb950); }",
        ".oc-vsc-progress-widget.state-error .oc-vsc-prog-ico { color: var(--vscode-testing-iconFailed, #f85149); }",
        ".oc-vsc-prog-title { flex: 1 1 auto; min-width: 0; font-size: 12px; font-weight: 500; color: var(--vscode-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
        ".oc-vsc-prog-stats { flex: none; display: inline-flex; align-items: center; gap: 7px; font-size: 11px; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
        ".oc-vsc-prog-clock { display: inline-flex; align-items: center; gap: 3.5px; padding: 0 5px; height: 18px; border-radius: 4px; border: 1px solid rgba(128,128,128,0.18); background: rgba(128,128,128,0.06); }",
        ".oc-vsc-prog-track { position: relative; width: 100%; height: 3px; border-radius: 99px; background: color-mix(in srgb, var(--vscode-foreground, #fff) 10%, transparent); overflow: hidden; }",
        ".oc-vsc-prog-fill { height: 100%; border-radius: 99px; background: var(--vscode-progressBar-background, var(--vscode-focusBorder, #0078d4)); transition: width 220ms ease, background-color 160ms ease; }",
        ".oc-vsc-progress-widget.state-completed .oc-vsc-prog-fill { background: var(--vscode-testing-iconPassed, #3fb950); }",
        ".oc-vsc-progress-widget.state-error .oc-vsc-prog-fill { background: var(--vscode-testing-iconFailed, #f85149); }",
        ".oc-vsc-prog-fill.is-indeterminate { width: 34% !important; animation: oc-vsc-prog-slide 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite; }",
        "@keyframes oc-vsc-prog-slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(310%); } }",
        ".oc-vsc-prog-msg { font-size: 11px; line-height: 1.35; color: var(--vscode-descriptionForeground); opacity: 0.88; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }"
      ].join("\n");
      (doc.head || doc.documentElement).appendChild(st);
    }

    const metricMap = new Map((data.metrics || []).map((m) => [m.label, m.value]));
    const pctRaw = metricMap.has("percent") ? Number(metricMap.get("percent")) : undefined;
    const pct = pctRaw !== undefined && Number.isFinite(pctRaw) ? Math.min(100, Math.max(0, pctRaw)) : undefined;
    const stepStr = metricMap.get("step") || "";
    const startedAtRaw = Number(metricMap.get("startedAt"));
    const startedAt = Number.isFinite(startedAtRaw) && startedAtRaw > 0 ? startedAtRaw : Date.now();

    const root = $(`div.oc-vsc-progress-widget.state-${state}`);
    const top = append(root, $(".oc-vsc-prog-top"));
    const ico = append(top, $("span.oc-vsc-prog-ico"));
    const icoTheme = state === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : state === "error" ? Codicon.error : Codicon.check;
    ico.classList.add(...ThemeIcon.asClassNameArray(icoTheme));

    const titleTxt = messageText(message) || "正在执行任务";
    append(top, $("span.oc-vsc-prog-title", void 0, titleTxt));

    const stats = append(top, $("span.oc-vsc-prog-stats"));
    if (stepStr) append(stats, $("span", void 0, stepStr));
    if (pct !== undefined) append(stats, $("span", void 0, `${pct}%`));
    const clock = append(stats, $("span.oc-vsc-prog-clock"));
    const clockIcon = append(clock, $("span"));
    clockIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.watch));
    clockIcon.style.fontSize = "11px";
    const clockVal = append(clock, $("span"));

    const fmtElapsed = (ms) => {
      const s = Math.max(0, ms) / 1e3;
      if (s < 60) return s < 10 ? `${s.toFixed(1)}s` : `${Math.floor(s)}s`;
      const m = Math.floor(s / 60), r = Math.floor(s % 60);
      return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    };
    const syncClock = () => {
      const elapsed = state === "running" ? (Date.now() - startedAt) : (data.durationMs ?? (Date.now() - startedAt));
      clockVal.textContent = fmtElapsed(elapsed);
    };
    syncClock();
    if (state === "running") {
      const tid = win.setInterval(() => {
        if (!root.isConnected) return;
        syncClock();
      }, 200);
      this._register(toDisposable(() => win.clearInterval(tid)));
    }

    const track = append(root, $(".oc-vsc-prog-track"));
    const fill = append(track, $(".oc-vsc-prog-fill"));
    if (pct !== undefined) {
      fill.style.width = `${state === "completed" ? 100 : pct}%`;
    } else if (state === "running") {
      fill.classList.add("is-indeterminate");
    } else {
      fill.style.width = "100%";
    }

    const detailTxt = data.summary || messageText(subtitle);
    if (detailTxt) {
      const msgEl = append(root, $(".oc-vsc-prog-msg", void 0, detailTxt));
      msgEl.title = detailTxt;
    }

    return root;
  }
  ensureInlineVisualStyle(doc) {
    if (!doc || doc.getElementById("oc-inline-process-visual-style")) return;
    const st = doc.createElement("style");
    st.id = "oc-inline-process-visual-style";
    st.textContent = [
      ".allde-chat-activity-wrap { display: flex; flex-direction: column; gap: 5px; }",
      ".oc-activity-inline-visual { margin: 0 0 4px 20px; display: flex; flex-direction: column; gap: 6px; }",
      ".oc-inline-img-strip { display: flex; flex-wrap: nowrap; gap: 6px; overflow-x: auto; padding: 2px 0; }",
      ".oc-inline-img-thumb { flex: none; width: 84px; height: 58px; border-radius: 5px; overflow: hidden; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.25)); background: var(--vscode-editor-background, #18181b); cursor: zoom-in; padding: 0; transition: border-color 110ms ease, transform 100ms ease; }",
      ".oc-inline-img-thumb:hover { border-color: var(--vscode-focusBorder, #0078d4); }",
      ".oc-inline-img-thumb img { width: 100%; height: 100%; object-fit: contain; display: block; }",
      ".oc-inline-domain-strip { display: flex; flex-wrap: wrap; gap: 5px; }",
      ".oc-inline-domain-chip { display: inline-flex; align-items: center; gap: 5px; height: 21px; padding: 0 7px; border-radius: 4px; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.22)); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 82%, transparent); color: var(--vscode-descriptionForeground) !important; text-decoration: none !important; font-size: 11px; transition: border-color 100ms ease, color 100ms ease; }",
      ".oc-inline-domain-chip:hover { border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 55%, transparent); color: var(--vscode-foreground) !important; }",
      ".oc-inline-domain-chip img { width: 12px; height: 12px; border-radius: 2px; object-fit: contain; display: block; }",
      ".oc-inline-live-html { border-radius: 6px; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.26)); background: var(--vscode-editor-background, #18181b); overflow: hidden; max-width: 640px; }",
      ".oc-inline-live-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 27px; padding: 0 8px 0 10px; border-bottom: 1px solid rgba(128,128,128,0.16); background: color-mix(in srgb, var(--vscode-sideBar-background, #1f1f23) 70%, transparent); font-size: 11.5px; color: var(--vscode-descriptionForeground); }",
      ".oc-inline-live-title { display: flex; align-items: center; gap: 6px; min-width: 0; overflow: hidden; }",
      ".oc-inline-live-dot { width: 6px; height: 6px; border-radius: 50%; background: #3fb950; flex: none; }",
      ".oc-inline-live-name { color: var(--vscode-foreground); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ".oc-inline-live-btns { display: inline-flex; align-items: center; gap: 2px; flex: none; }",
      ".oc-inline-live-btn { width: 21px; height: 21px; border: none; border-radius: 4px; background: transparent; color: var(--vscode-descriptionForeground); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }",
      ".oc-inline-live-btn:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.22)); color: var(--vscode-foreground); }",
      ".oc-inline-live-status { position:absolute; inset:0; z-index:2; align-items:center; justify-content:center; color:var(--vscode-descriptionForeground); background:var(--vscode-editor-background, #141417); font-size:12px; pointer-events:none; }",
      ".oc-inline-live-stage { position: relative; width: 100%; height: 210px; background: var(--vscode-editor-background, #141417); overflow: hidden; }",
      ".oc-inline-live-stage iframe, .oc-inline-live-stage .webview { display: block !important; width: 100% !important; height: 100% !important; border: 0 !important; }"
    ].join("\n");
    (doc.head || doc.documentElement).appendChild(st);
  }
  renderInlineProcessVisual(doc, data, kind, state) {
    if (false && kind === "terminal" && (state === "running" || state === "completed") && data && !data.isError && Array.isArray(data.metrics) && data.metrics.length) {
      const tpMap = new Map(data.metrics.filter((m) => m && String(m.label || "").startsWith("__tp_")).map((m) => [m.label, m.value]));
      if (tpMap.size > 0) {
        const pctRaw = tpMap.has("__tp_percent") ? Number(tpMap.get("__tp_percent")) : void 0;
        const pct = pctRaw !== void 0 && Number.isFinite(pctRaw) ? Math.min(100, Math.max(0, pctRaw)) : void 0;
        const step = tpMap.get("__tp_step") || "";
        const speed = tpMap.get("__tp_speed") || "";
        const size = tpMap.get("__tp_size") || "";
        const eta = tpMap.get("__tp_eta") || "";
        const stage = tpMap.get("__tp_stage") || "";
        const startedAtRaw = Number(tpMap.get("__tp_startedAt"));
        const startedAt = Number.isFinite(startedAtRaw) && startedAtRaw > 0 ? startedAtRaw : Date.now();
        const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
        if (!doc.getElementById("oc-vsc-live-progress-style")) {
          const st = doc.createElement("style");
          st.id = "oc-vsc-live-progress-style";
          st.textContent = [
            ".oc-vsc-progress-widget { display: flex; flex-direction: column; gap: 6px; padding: 7px 11px 8px; margin: 3px 0; max-width: 620px; border-radius: 6px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.24))); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 84%, var(--vscode-foreground, #fff) 2%); }",
            ".oc-vsc-prog-top { display: flex; align-items: center; gap: 7px; min-width: 0; }",
            ".oc-vsc-prog-ico { flex: none; width: 14px; height: 14px; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; color: var(--vscode-descriptionForeground); }",
            ".oc-vsc-progress-widget.state-completed .oc-vsc-prog-ico { color: var(--vscode-testing-iconPassed, #3fb950); }",
            ".oc-vsc-progress-widget.state-error .oc-vsc-prog-ico { color: var(--vscode-testing-iconFailed, #f85149); }",
            ".oc-vsc-prog-title { flex: 1 1 auto; min-width: 0; font-size: 12px; font-weight: 500; color: var(--vscode-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
            ".oc-vsc-prog-stats { flex: none; display: inline-flex; align-items: center; gap: 7px; font-size: 11px; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
            ".oc-vsc-prog-clock { display: inline-flex; align-items: center; gap: 3.5px; padding: 0 5px; height: 18px; border-radius: 4px; border: 1px solid rgba(128,128,128,0.18); background: rgba(128,128,128,0.06); }",
            ".oc-vsc-prog-track { position: relative; width: 100%; height: 3px; border-radius: 99px; background: color-mix(in srgb, var(--vscode-foreground, #fff) 10%, transparent); overflow: hidden; }",
            ".oc-vsc-prog-fill { height: 100%; border-radius: 99px; background: var(--vscode-progressBar-background, var(--vscode-focusBorder, #0078d4)); transition: width 220ms ease, background-color 160ms ease; }",
            ".oc-vsc-progress-widget.state-completed .oc-vsc-prog-fill { background: var(--vscode-testing-iconPassed, #3fb950); }",
            ".oc-vsc-progress-widget.state-error .oc-vsc-prog-fill { background: var(--vscode-testing-iconFailed, #f85149); }",
            ".oc-vsc-prog-fill.is-indeterminate { width: 34% !important; animation: oc-vsc-prog-slide 1.35s cubic-bezier(0.4, 0, 0.2, 1) infinite; }",
            "@keyframes oc-vsc-prog-slide { 0% { transform: translateX(-110%); } 100% { transform: translateX(310%); } }",
            ".oc-vsc-prog-msg { font-size: 11px; line-height: 1.35; color: var(--vscode-descriptionForeground); opacity: 0.88; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }"
          ].join("\n");
          (doc.head || doc.documentElement).appendChild(st);
        }
        const root = $(`div.oc-vsc-progress-widget.state-${state}`);
        root.style.margin = "2px 0 2px 18px";
        const top = append(root, $(".oc-vsc-prog-top"));
        const ico = append(top, $("span.oc-vsc-prog-ico"));
        const icoTheme = state === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : Codicon.check;
        ico.classList.add(...ThemeIcon.asClassNameArray(icoTheme));
        const titleEl = append(top, $("span.oc-vsc-prog-title", void 0, stage || (state === "completed" ? "已完成" : "执行中…")));
        titleEl.title = stage || "";
        const stats = append(top, $("span.oc-vsc-prog-stats"));
        if (size) append(stats, $("span", void 0, size));
        if (speed) append(stats, $("span", void 0, speed));
        if (eta) append(stats, $("span", void 0, `ETA ${eta}`));
        if (step) append(stats, $("span", void 0, step));
        if (pct !== void 0) append(stats, $("span", void 0, `${pct}%`));
        const clock = append(stats, $("span.oc-vsc-prog-clock"));
        const clockIcon = append(clock, $("span"));
        clockIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.watch));
        clockIcon.style.fontSize = "11px";
        const clockVal = append(clock, $("span"));
        const fmtElapsed = (ms) => {
          const s = Math.max(0, ms) / 1e3;
          if (s < 60) return s < 10 ? `${s.toFixed(1)}s` : `${Math.floor(s)}s`;
          const m = Math.floor(s / 60), r = Math.floor(s % 60);
          return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
        };
        const syncClock = () => { const el = state === "running" ? (Date.now() - startedAt) : (data.durationMs ?? (Date.now() - startedAt)); clockVal.textContent = fmtElapsed(el); };
        syncClock();
        if (state === "running") {
          const tid = win.setInterval(() => { if (root.isConnected) syncClock(); }, 250);
          this._register(toDisposable(() => win.clearInterval(tid)));
        }
        const track = append(root, $(".oc-vsc-prog-track"));
        const fill = append(track, $(".oc-vsc-prog-fill"));
        if (state === "completed") fill.style.width = "100%";
        else if (pct !== void 0) fill.style.width = `${pct}%`;
        else fill.classList.add("is-indeterminate");
        return root;
      }
    }
    if (!data || data.isError || !Array.isArray(data.items) || !data.items.length) return null;
    const reviveRes = (r) => r ? (URI.isUri(r) ? r : isUriComponents(r) ? URI.revive(r) : r.uri ? URI.revive(r.uri) : void 0) : void 0;
    const imgExtRe = /\.(?:png|jpe?g|gif|webp|bmp|svg|avif|ico)(?:[?#]|$)/i;
    const htmlExtRe = /\.(?:html?|xhtml|svg)$/i;

    const imgItems = [];
    const webItems = [];
    const htmlFileItems = [];

    for (const it of data.items) {
      const res = reviveRes(it?.resource);
      if (!res) continue;
      const uStr = res.toString();
      if (res.scheme === "file") {
        const p = res.path || "";
        if ((kind === "edit" || kind === "artifacts") && state === "completed" && htmlExtRe.test(p)) {
          htmlFileItems.push({ item: it, uri: res });
        } else if (imgExtRe.test(p)) {
          imgItems.push({ item: it, uri: res, isLocal: true });
        }
      } else if (res.scheme === "http" || res.scheme === "https") {
        if (imgExtRe.test(uStr) || /imgs\.search|googleusercontent|dribbble|cdn\.21st\.dev/i.test(uStr)) {
          imgItems.push({ item: it, uri: res, isLocal: false });
        } else if (kind === "search") {
          webItems.push({ item: it, uri: res });
        }
      }
    }

    if (!imgItems.length && !webItems.length && !htmlFileItems.length) return null;
    this.ensureInlineVisualStyle(doc);
    const box = $(".oc-activity-inline-visual");

    if (state === 'completed' && (kind === 'edit' || kind === 'artifacts') && this.fileService) {
      const local = [...htmlFileItems, ...imgItems.filter(entry => entry.isLocal)];
      if (local.length) markCompanionOutput(box, local, this.fileService, this.webviewService);
    }

    // 1. Inline Image Thumbnail Filmstrip (like Arena "Searched images for ...")
    if (imgItems.length) {
      const strip = append(box, $(".oc-inline-img-strip"));
      const localUris = imgItems.filter((x) => x.isLocal).map((x) => x.uri);
      for (const entry of imgItems.slice(0, 6)) {
        const btn = append(strip, $("button.oc-inline-img-thumb"));
        markPreviewResource(btn, entry.uri, true);
        btn.type = "button";
        btn.title = entry.item.label || entry.uri.toString();
        const img = doc.createElement("img");
        img.alt = entry.item.label || "";
        img.referrerPolicy = "no-referrer";
        img.src = entry.isLocal ? FileAccess.asBrowserUri(entry.uri).toString(true) : entry.uri.toString();
        img.onerror = () => btn.remove();
        btn.appendChild(img);
        this._register(addDisposableListener(btn, EventType.CLICK, (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (entry.isLocal && ocCanPreviewFile(entry.uri) && ocPreviewFile(entry.uri, localUris)) return;
          void this.openerService.open(entry.uri, { fromUserGesture: true });
        }));
      }
    }

    // 2. Inline Minimalist Web Domain Chips during Search
    if (webItems.length && !imgItems.length) {
      const strip = append(box, $(".oc-inline-domain-strip"));
      const seenHosts = /* @__PURE__ */ new Set();
      for (const entry of webItems) {
        const host = String(entry.uri.authority || "").replace(/^www\./i, "").split(":")[0];
        if (!host || seenHosts.has(host)) continue;
        seenHosts.add(host);
        if (seenHosts.size > 5) break;
        const chip = append(strip, $("a.oc-inline-domain-chip"));
        chip.href = entry.uri.toString();
        chip.title = `${entry.item.label}\n${entry.uri.toString()}`;
        const img = doc.createElement("img");
        img.alt = "";
        img.referrerPolicy = "no-referrer";
        img.onerror = () => img.remove();
        img.src = `https://${host}/favicon.ico`;
        chip.appendChild(img);
        append(chip, $("span", void 0, host));
        this._register(addDisposableListener(chip, EventType.CLICK, (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          void this.openerService.open(entry.uri, { fromUserGesture: true });
        }));
      }
    }

    // 3. Mid-Turn Live HTML / SVG Sandboxed Preview Stage
    if (htmlFileItems.length && this.fileService && this.webviewService) {
      const target = htmlFileItems[0];
      const uri = target.uri;
      const baseName = decodeURIComponent(uri.path.slice(uri.path.lastIndexOf("/") + 1)) || uri.path;
      const dirUri = uri.with({ path: uri.path.slice(0, uri.path.lastIndexOf("/") + 1) || "/", query: "", fragment: "" });
      const liveCard = append(box, $(".oc-inline-live-html"));
      markPreviewResource(liveCard, uri, true);
      const head = append(liveCard, $(".oc-inline-live-head"));
      const titleWrap = append(head, $(".oc-inline-live-title"));
      append(titleWrap, $("span.oc-inline-live-dot"));
      append(titleWrap, $("span.oc-inline-live-name", void 0, baseName));
      append(titleWrap, $("span", void 0, "· 实时预览"));
      const btns = append(head, $(".oc-inline-live-btns"));
      const stage = append(liveCard, $(".oc-inline-live-stage"));

      const placeholder = append(stage, $(".oc-inline-live-status"));
      const preview = this._register(ocCreateInlineHtmlPreview({
        stage, placeholder,
        read: async () => {
          const raw = await this.fileService.readFile(uri);
          let text = raw.value.toString();
          if (/\.svg$/i.test(uri.path)) {
            text = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--vscode-editor-background,transparent)}svg{width:100%;height:100%;max-width:100%;max-height:100%}</style></head><body>${text}</body></html>`;
          }
          return { html: ocInjectHtmlBase(text, asWebviewUri(dirUri).toString(true)) };
        },
        create: () => this.webviewService.createWebviewElement({
          title: baseName, providedViewType: "allde.inlineHtmlPreview",
          options: { purpose: "chatOutputItem", enableFindWidget: false, tryRestoreScrollPosition: false },
          contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [dirUri] }, extension: void 0
        })
      }));
      const mountOrReload = () => { void preview.reload(); };
      if (this._previewEvents?.onRemount) this._register(this._previewEvents.onRemount(() => preview.remount()));
      if (this._previewEvents?.onVisibility) this._register(this._previewEvents.onVisibility((visible) => { if (visible) preview.remount(); }));

      const addLiveBtn = (codicon, tip, fn) => {
        const b = append(btns, $("button.oc-inline-live-btn"));
        b.type = "button";
        b.title = tip;
        b.classList.add(...ThemeIcon.asClassNameArray(codicon));
        this._register(addDisposableListener(b, EventType.CLICK, (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(b); }));
      };
      addLiveBtn(Codicon.refresh, "刷新预览", (button) => { preview.clickFeedback(button); mountOrReload(); });
      addLiveBtn(Codicon.splitHorizontal, "固定到右侧分栏实时预览画布", () => void this.commandService.executeCommand("allde.openLivePreviewBeside", uri));
      addLiveBtn(Codicon.screenFull, "全屏预览", () => { if (!ocPreviewFile(uri)) void this.commandService.executeCommand("vscode.open", uri); });
      addLiveBtn(Codicon.goToFile, "在编辑器中打开", () => void this.commandService.executeCommand("vscode.open", uri));

      // Auto hot-reload whenever sibling CSS / JS / HTML / SVG / assets in the same directory change!
      if (typeof this.fileService.onDidFilesChange === "function") {
        let hotTimer = null;
        this._register(this.fileService.onDidFilesChange((ev) => {
          if (!ev.affects(dirUri)) return;
          if (hotTimer) clearTimeout(hotTimer);
          hotTimer = setTimeout(() => { hotTimer = null; mountOrReload(); }, 160);
        }));
        this._register(toDisposable(() => { if (hotTimer) clearTimeout(hotTimer); }));
      }

      mountOrReload();
    }

    return box.childElementCount > 0 ? box : null;
  }
  ensureCollabMemberStepStyle(doc) {
    if (!doc || doc.getElementById("oc-collab-member-step-style")) return;
    const st = doc.createElement("style");
    st.id = "oc-collab-member-step-style";
    st.textContent = [
      "details.oc-collab-member-step { margin: 2px 0; border-radius: 6px; }",
      "details.oc-collab-member-step > summary.oc-cm-header { display: flex; align-items: center; gap: 8px; min-height: 26px; padding: 3px 6px; border-radius: 6px; cursor: pointer; list-style: none; user-select: none; transition: background 100ms ease; }",
      "details.oc-collab-member-step > summary.oc-cm-header::-webkit-details-marker { display: none; }",
      "details.oc-collab-member-step > summary.oc-cm-header:hover { background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
      ".oc-cm-avatar { position: relative; flex: none; width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; }",
      ".oc-cm-avatar img { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; display: block; }",
      ".oc-cm-avatar-badge { width: 20px; height: 20px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 600; color: #fff; line-height: 1; }",
      ".oc-cm-avatar-ring { position: absolute; inset: -2px; border-radius: 50%; border: 1.5px solid transparent; border-top-color: var(--vscode-progressBar-background, #4f8cff); border-right-color: var(--vscode-progressBar-background, #4f8cff); animation: oc-cm-spin 1s linear infinite; pointer-events: none; }",
      "@keyframes oc-cm-spin { to { transform: rotate(360deg); } }",
      ".oc-cm-labels { flex: 1 1 auto; min-width: 0; display: flex; align-items: baseline; gap: 6px; overflow: hidden; }",
      ".oc-cm-name { flex: none; font-size: 12.5px; font-weight: 600; color: var(--vscode-foreground); }",
      ".oc-cm-doing { flex: 1 1 auto; min-width: 0; font-size: 12.5px; color: var(--vscode-descriptionForeground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      "details.oc-collab-member-step.state-error > summary .oc-cm-doing { color: var(--vscode-errorForeground, #f85149); }",
      ".oc-cm-sub { flex: none; font-size: 11px; color: var(--vscode-descriptionForeground); opacity: 0.78; white-space: nowrap; }",
      ".oc-cm-meta { flex: none; display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
      ".oc-cm-chev { font-size: 11px !important; opacity: 0.65; transition: transform 120ms ease, opacity 120ms ease; }",
      "details.oc-collab-member-step[open] > summary .oc-cm-chev { transform: rotate(90deg); opacity: 0.95; }",
      ".oc-cm-body { margin: 4px 0 8px 15px; padding: 2px 0 2px 12px; border-left: 2px solid color-mix(in srgb, var(--vscode-foreground) 14%, transparent); display: flex; flex-direction: column; gap: 6px; }",
      "details.oc-cm-substeps-group { margin: 0; }",
      "details.oc-cm-substeps-group > summary.oc-cm-substeps-sum { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 6px; margin-left: -6px; border-radius: 5px; font-size: 12px; color: var(--vscode-descriptionForeground); cursor: pointer; list-style: none; user-select: none; }",
      "details.oc-cm-substeps-group > summary.oc-cm-substeps-sum::-webkit-details-marker { display: none; }",
      "details.oc-cm-substeps-group > summary.oc-cm-substeps-sum:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
      "details.oc-cm-substeps-group[open] > summary .oc-cm-sub-chev { transform: rotate(90deg); }",
      ".oc-cm-substeps-list { display: flex; flex-direction: column; gap: 2px; margin-top: 2px; }",
      "details.oc-cm-substep { margin: 0; border-radius: 5px; }",
      "details.oc-cm-substep > summary.oc-cm-substep-hdr { display: flex; align-items: center; gap: 6px; min-height: 22px; padding: 2px 6px; border-radius: 5px; font-size: 12px; color: var(--vscode-descriptionForeground); cursor: pointer; list-style: none; user-select: none; }",
      "details.oc-cm-substep > summary.oc-cm-substep-hdr::-webkit-details-marker { display: none; }",
      "details.oc-cm-substep > summary.oc-cm-substep-hdr:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
      "details.oc-cm-substep[open] > summary .oc-cm-sub-chev { transform: rotate(90deg); }",
      ".oc-cm-substep-ico { flex: none; font-size: 12px !important; opacity: 0.85; }",
      "details.oc-cm-substep.state-error > summary .oc-cm-substep-ico { color: var(--vscode-errorForeground, #f85149); }",
      ".oc-cm-substep-title { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--vscode-foreground); opacity: 0.9; }",
      ".oc-cm-substep-sum { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; opacity: 0.72; }",
      ".oc-cm-substep-meta { flex: none; font-size: 11px; opacity: 0.72; font-variant-numeric: tabular-nums; }",
      ".oc-cm-sub-chev { flex: none; font-size: 11px !important; opacity: 0.55; transition: transform 120ms ease; }",
      ".oc-cm-substep-body { margin: 2px 0 4px 10px; padding: 4px 8px 6px 10px; border-left: 1px solid color-mix(in srgb, var(--vscode-foreground) 12%, transparent); display: flex; flex-direction: column; gap: 6px; }",
      ".oc-cm-thinking-text, .oc-cm-task-goal { font-size: 12px; line-height: 1.55; color: var(--vscode-descriptionForeground); white-space: pre-wrap; word-break: break-word; }",
      ".oc-cm-markdown { font-size: 13px; line-height: 1.6; color: var(--vscode-foreground); word-break: break-word; }",
      ".oc-cm-markdown p { margin: 0 0 8px 0; }",
      ".oc-cm-markdown p:last-child, .oc-cm-markdown ul:last-child, .oc-cm-markdown ol:last-child, .oc-cm-markdown pre:last-child, .oc-cm-markdown blockquote:last-child { margin-bottom: 0; }",
      ".oc-cm-markdown h1, .oc-cm-markdown h2, .oc-cm-markdown h3, .oc-cm-markdown h4 { margin: 10px 0 6px 0; font-weight: 600; line-height: 1.35; }",
      ".oc-cm-markdown h1 { font-size: 15px; } .oc-cm-markdown h2 { font-size: 14px; } .oc-cm-markdown h3, .oc-cm-markdown h4 { font-size: 13px; }",
      ".oc-cm-markdown ul, .oc-cm-markdown ol { margin: 0 0 8px 0; padding-left: 20px; }",
      ".oc-cm-markdown li { margin: 2px 0; }",
      ".oc-cm-markdown blockquote { margin: 0 0 8px 0; padding: 4px 10px; border-left: 3px solid color-mix(in srgb, var(--vscode-foreground) 25%, transparent); color: var(--vscode-descriptionForeground); }",
      ".oc-cm-markdown code { font-family: var(--monaco-monospace-font); font-size: 12px; padding: 1px 4px; border-radius: 4px; background: color-mix(in srgb, var(--vscode-foreground) 8%, transparent); }",
      ".oc-cm-markdown pre { margin: 0 0 8px 0; padding: 8px 10px; border-radius: 6px; background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 70%, var(--vscode-foreground, #fff) 4%); overflow-x: auto; }",
      ".oc-cm-markdown pre code { padding: 0; background: transparent; white-space: pre; }",
      ".oc-cm-empty { font-size: 12px; color: var(--vscode-descriptionForeground); opacity: 0.8; }"
    ].join("\n");
    (doc.head || doc.documentElement).appendChild(st);
  }
  appendInlineMarkdown(parent, text) {
    const str = String(text || "");
    const re = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
    let lastIdx = 0;
    let m;
    while ((m = re.exec(str)) !== null) {
      if (m.index > lastIdx) parent.appendChild(parent.ownerDocument.createTextNode(str.slice(lastIdx, m.index)));
      const tok = m[0];
      if (tok.startsWith("`")) {
        append(parent, $("code", void 0, tok.slice(1, -1)));
      } else if (tok.startsWith("**")) {
        append(parent, $("strong", void 0, tok.slice(2, -2)));
      } else {
        append(parent, $("em", void 0, tok.slice(1, -1)));
      }
      lastIdx = re.lastIndex;
    }
    if (lastIdx < str.length) parent.appendChild(parent.ownerDocument.createTextNode(str.slice(lastIdx)));
  }
  renderCollabMarkdown(parent, rawText) {
    const text = String(rawText || "").trim();
    if (!text) return;
    const box = append(parent, $(".oc-cm-markdown"));
    const lines = text.split(/\r?\n/);
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }
      if (line.trim().startsWith("```")) {
        const codeLines = [];
        i++;
        while (i < lines.length && !lines[i].trim().startsWith("```")) { codeLines.push(lines[i]); i++; }
        if (i < lines.length) i++;
        const pre = append(box, $("pre"));
        append(pre, $("code", void 0, codeLines.join("\n")));
        continue;
      }
      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        const h = append(box, $(`h${hMatch[1].length}`));
        this.appendInlineMarkdown(h, hMatch[2].trim());
        i++;
        continue;
      }
      if (/^\s*>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) { qLines.push(lines[i].replace(/^\s*>\s?/, "")); i++; }
        const bq = append(box, $("blockquote"));
        this.appendInlineMarkdown(bq, qLines.join("\n"));
        continue;
      }
      if (/^\s*[-*+]\s+/.test(line)) {
        const ul = append(box, $("ul"));
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          const li = append(ul, $("li"));
          this.appendInlineMarkdown(li, lines[i].replace(/^\s*[-*+]\s+/, ""));
          i++;
        }
        continue;
      }
      if (/^\s*\d+\.\s+/.test(line)) {
        const ol = append(box, $("ol"));
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          const li = append(ol, $("li"));
          this.appendInlineMarkdown(li, lines[i].replace(/^\s*\d+\.\s+/, ""));
          i++;
        }
        continue;
      }
      const pLines = [];
      while (i < lines.length && lines[i].trim() && !lines[i].trim().startsWith("```") && !/^(#{1,4})\s+/.test(lines[i]) && !/^\s*>\s?/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i])) {
        pLines.push(lines[i]);
        i++;
      }
      const p = append(box, $("p"));
      for (let k = 0; k < pLines.length; k++) {
        if (k > 0) append(p, $("br"));
        this.appendInlineMarkdown(p, pLines[k]);
      }
    }
  }
  renderCollabMemberStep(toolInvocation, payload, state) {
    const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
    this.ensureCollabMemberStepStyle(win.document);
    const callId = String(toolInvocation.toolCallId || "");
    const details = $("details.allde-chat-activity.oc-collab-member-step");
    details.classList.add("kind-generic");
    details.open = AllDeChatToolProgressPart.expandedState.get(callId) ?? false;
    const header = append(details, $("summary.oc-cm-header"));
    const avWrap = append(header, $("span.oc-cm-avatar"));
    if (payload.avatar && typeof payload.avatar.url === "string" && payload.avatar.url.startsWith("data:image/")) {
      const img = win.document.createElement("img");
      img.src = payload.avatar.url;
      img.alt = payload.memberName || "";
      avWrap.appendChild(img);
    } else {
      const badge = append(avWrap, $("span.oc-cm-avatar-badge"));
      badge.style.background = (payload.avatar && payload.avatar.color) || "#4f8cff";
      badge.textContent = (payload.avatar && payload.avatar.initial) || ([...String(payload.memberName || "?").trim()][0] || "?");
    }
    const labels = append(header, $(".oc-cm-labels"));
    const nameEl = append(labels, $("span.oc-cm-name", void 0, payload.memberName || "成员"));
    const doingEl = append(labels, $("span.oc-cm-doing", void 0, ""));
    const subEl = append(labels, $("span.oc-cm-sub", void 0, ""));
    const meta = append(header, $("span.oc-cm-meta"));
    const timeEl = append(meta, $("span"));
    const chev = append(meta, $("span.oc-cm-chev"));
    chev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
    const syncOuter = () => {
      header.setAttribute("aria-expanded", String(details.open));
      AllDeChatToolProgressPart.expandedState.set(callId, details.open);
    };
    this._register(addDisposableListener(header, EventType.CLICK, (event) => {
      event.preventDefault(); event.stopPropagation();
      details.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
      details.open = !details.open;
      syncOuter();
    }));
    this._register(addDisposableListener(details, "toggle", syncOuter));
    syncOuter();

    const body = append(details, $(".oc-cm-body"));
    const bindSubDetails = (subDet, subSum, subKey, defaultOpen) => {
      const fullKey = `${callId}::${subKey}`;
      subDet.open = AllDeChatToolProgressPart.expandedState.has(fullKey) ? !!AllDeChatToolProgressPart.expandedState.get(fullKey) : defaultOpen;
      const syncSub = () => {
        subSum.setAttribute("aria-expanded", String(subDet.open));
        AllDeChatToolProgressPart.expandedState.set(fullKey, subDet.open);
      };
      this._register(addDisposableListener(subSum, EventType.CLICK, (ev) => {
        ev.preventDefault(); ev.stopPropagation();
        subDet.open = !subDet.open;
        syncSub();
        details.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
      }));
      this._register(addDisposableListener(subDet, "toggle", syncSub));
      syncSub();
    };
    const st = this._collabStep = {
      callId, win, details, avWrap, ringEl: null, nameEl, doingEl, subEl, timeEl, body, bindSubDetails,
      state: "", timerId: null, taskNode: null, taskSig: "", segNodes: [], emptyEl: null, lastHeight: 0, heightChanged: false
    };
    this._register(toDisposable(() => {
      if (st.timerId != null) { win.clearInterval(st.timerId); st.timerId = null; }
    }));
    this.syncCollabMemberStep(payload, state);
    st.heightChanged = false;
    return details;
  }
  tryUpdateInPlace(toolInvocation, _message, _subtitle, data) {
    const st = this._collabStep;
    if (!st || !toolInvocation || String(toolInvocation.toolCallId || "") !== st.callId) return false;
    if (typeof data?.output !== "string" || !data.output.startsWith('{"__alldeCollabMember":1')) return false;
    try {
      const payload = JSON.parse(data.output);
      if (!payload || payload.__alldeCollabMember !== 1) return false;
      const isComplete = IChatToolInvocation.isComplete(toolInvocation);
      const isError = data.isError === true;
      const nextState = isError ? "error" : isComplete ? "completed" : "running";
      this.syncCollabMemberStep(payload, nextState);
      return true;
    } catch {
      return false;
    }
  }
  consumeHeightChanged() {
    const st = this._collabStep;
    if (!st || !st.heightChanged) return false;
    st.heightChanged = false;
    return true;
  }
  syncCollabMemberStep(payload, state) {
    const st = this._collabStep;
    if (!st) return;
    const { win, details, avWrap, nameEl, doingEl, subEl, timeEl, body, bindSubDetails } = st;
    const prevHeight = details.offsetHeight;
    if (st.state !== state) {
      details.classList.remove("state-running", "state-completed", "state-error");
      details.classList.add(`state-${state}`);
      if (state === "running") {
        if (!st.ringEl) st.ringEl = append(avWrap, $("span.oc-cm-avatar-ring"));
      } else if (st.ringEl) {
        st.ringEl.remove();
        st.ringEl = null;
      }
      st.state = state;
    }
    const nextName = payload.memberName || "成员";
    if (nameEl.textContent !== nextName) nameEl.textContent = nextName;
    const nextDoing = payload.doing || (state === "running" ? "正在执行…" : state === "error" ? "执行失败" : "已完成");
    if (doingEl.textContent !== nextDoing) doingEl.textContent = nextDoing;
    const subText = [payload.roleName || "", payload.stepCount > 0 ? `${payload.stepCount} 步` : ""].filter(Boolean).join(" · ");
    if (subEl.textContent !== subText) subEl.textContent = subText;
    subEl.style.display = subText ? "" : "none";
    const fmtLive = (ms) => {
      const s = Math.max(0, ms) / 1e3;
      return s < 60 ? (s < 10 ? `${s.toFixed(1)}s` : `${Math.floor(s)}s`) : `${Math.floor(s / 60)}m${Math.floor(s % 60)}s`;
    };
    if (state === "running") {
      const startedAt = typeof payload.startedAt === "number" && payload.startedAt > 0 ? payload.startedAt : Date.now();
      if (st.timerId == null) {
        const syncTime = () => { timeEl.textContent = fmtLive(Date.now() - startedAt); };
        syncTime();
        st.timerId = win.setInterval(() => { if (details.isConnected) syncTime(); }, 500);
      }
    } else {
      if (st.timerId != null) { win.clearInterval(st.timerId); st.timerId = null; }
      const nextTime = state === "error" ? localize(12320, null) : (formatDuration(payload.durationMs) || localize(12319, null));
      if (timeEl.textContent !== nextTime) timeEl.textContent = nextTime;
    }

    const taskSig = (payload.taskTitle || payload.taskGoal) ? `${payload.taskTitle || ""}\0${payload.taskGoal || ""}` : "";
    if (taskSig !== st.taskSig) {
      st.taskSig = taskSig;
      if (st.taskNode) { st.taskNode.remove(); st.taskNode = null; }
      if (taskSig) {
        const tDet = $("details.oc-cm-substep.kind-task");
        const tSum = append(tDet, $("summary.oc-cm-substep-hdr"));
        const tIco = append(tSum, $("span.oc-cm-substep-ico"));
        tIco.classList.add(...ThemeIcon.asClassNameArray(Codicon.tasklist));
        append(tSum, $("span.oc-cm-substep-title", void 0, payload.taskTitle ? `指派任务：${payload.taskTitle}` : "指派任务"));
        const tChev = append(tSum, $("span.oc-cm-sub-chev"));
        tChev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
        const tBody = append(tDet, $(".oc-cm-substep-body"));
        append(tBody, $(".oc-cm-task-goal", void 0, payload.taskGoal || payload.taskTitle));
        bindSubDetails(tDet, tSum, "task", false);
        body.insertBefore(tDet, body.firstChild);
        st.taskNode = tDet;
      }
    }

    const timeline = Array.isArray(payload.timeline) ? payload.timeline : [];
    const segs = [];
    let segIdx = 0;
    let idx = 0;
    while (idx < timeline.length) {
      if (timeline[idx].kind === "markdown") {
        segs.push({ kind: "markdown", text: String(timeline[idx].text || "") });
        idx++;
        continue;
      }
      const groupItems = [];
      while (idx < timeline.length && timeline[idx].kind !== "markdown") {
        groupItems.push(timeline[idx]);
        idx++;
      }
      segs.push({ kind: "group", segIdx: segIdx++, items: groupItems });
    }

    for (let i = 0; i < segs.length; i++) {
      const seg = segs[i];
      let slot = st.segNodes[i];
      if (seg.kind === "markdown") {
        if (slot && slot.kind === "markdown") {
          if (slot.text !== seg.text) {
            slot.text = seg.text;
            slot.el.replaceChildren();
            this.renderCollabMarkdown(slot.el, seg.text);
          }
        } else {
          const wrap = $("div.oc-cm-md-slot");
          this.renderCollabMarkdown(wrap, seg.text);
          if (slot?.el) slot.el.replaceWith(wrap);
          else body.appendChild(wrap);
          st.segNodes[i] = { kind: "markdown", el: wrap, text: seg.text };
        }
        continue;
      }
      const hasRunningSub = seg.items.some((it) => (it.kind === "thinking" && !it.done) || (it.kind === "tool" && it.status === "running"));
      const gLabel = hasRunningSub ? `执行中 · ${seg.items.length} 步` : `已完成 ${seg.items.length} 步`;
      if (!slot || slot.kind !== "group") {
        const grp = $("details.oc-cm-substeps-group");
        const gSum = append(grp, $("summary.oc-cm-substeps-sum"));
        const gChev = append(gSum, $("span.oc-cm-sub-chev"));
        gChev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
        const gLabelEl = append(gSum, $("span", void 0, gLabel));
        bindSubDetails(grp, gSum, `grp_${seg.segIdx}`, true);
        const list = append(grp, $(".oc-cm-substeps-list"));
        if (slot?.el) slot.el.replaceWith(grp);
        else body.appendChild(grp);
        slot = st.segNodes[i] = { kind: "group", el: grp, gLabelEl, list, items: new Map() };
      } else if (slot.gLabelEl.textContent !== gLabel) {
        slot.gLabelEl.textContent = gLabel;
      }
      const seenKeys = new Set();
      for (let j = 0; j < seg.items.length; j++) {
        const item = seg.items[j];
        const itemKey = String(item.id || `${item.kind}_${seg.segIdx}_${j}`);
        seenKeys.add(itemKey);
        let entry = slot.items.get(itemKey);
        if (item.kind === "thinking") {
          const nextDone = !!item.done;
          const nextDur = item.durationMs ? formatDuration(item.durationMs) : "";
          const nextText = item.text || "";
          if (!entry || entry.kind !== "thinking") {
            const subDet = $("details.oc-cm-substep.kind-thinking");
            subDet.classList.add(nextDone ? "state-completed" : "state-running");
            const sHdr = append(subDet, $("summary.oc-cm-substep-hdr"));
            const sIco = append(sHdr, $("span.oc-cm-substep-ico"));
            sIco.classList.add(...ThemeIcon.asClassNameArray(nextDone ? Codicon.lightbulb : ThemeIcon.modify(Codicon.loading, "spin")));
            const sTitle = append(sHdr, $("span.oc-cm-substep-title", void 0, nextDone ? "思考过程" : "思考中…"));
            const sMeta = append(sHdr, $("span.oc-cm-substep-meta", void 0, nextDur));
            sMeta.style.display = nextDur ? "" : "none";
            const sChev = append(sHdr, $("span.oc-cm-sub-chev"));
            sChev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
            const sBody = append(subDet, $(".oc-cm-substep-body"));
            const sText = append(sBody, $(".oc-cm-thinking-text", void 0, nextText));
            bindSubDetails(subDet, sHdr, itemKey, false);
            if (entry?.el) entry.el.replaceWith(subDet);
            else slot.list.appendChild(subDet);
            slot.items.set(itemKey, { kind: "thinking", el: subDet, sIco, sTitle, sMeta, sText, done: nextDone, dur: nextDur, text: nextText });
          } else {
            if (entry.done !== nextDone) {
              entry.done = nextDone;
              entry.el.classList.toggle("state-completed", nextDone);
              entry.el.classList.toggle("state-running", !nextDone);
              entry.sIco.className = "oc-cm-substep-ico " + ThemeIcon.asClassNameArray(nextDone ? Codicon.lightbulb : ThemeIcon.modify(Codicon.loading, "spin")).join(" ");
              entry.sTitle.textContent = nextDone ? "思考过程" : "思考中…";
            }
            if (entry.dur !== nextDur) {
              entry.dur = nextDur;
              entry.sMeta.textContent = nextDur;
              entry.sMeta.style.display = nextDur ? "" : "none";
            }
            if (entry.text !== nextText) {
              entry.text = nextText;
              entry.sText.textContent = nextText;
            }
          }
        } else {
          const tState = item.status || "completed";
          const tKind = item.presentationKind || "generic";
          const tTitle = item.title || item.toolName || "工具调用";
          const tSum = item.summary && item.summary !== item.title ? item.summary : "";
          const tMeta = tState === "running" ? localize(12328, null) : tState === "error" ? localize(12320, null) : (formatDuration(item.durationMs) || "");
          const bodySig = JSON.stringify([tKind, tSum, tTitle, item.input, item.output, item.items, item.diffPreview, item.metrics]);
          if (!entry || entry.kind !== "tool") {
            const subDet = $("details.oc-cm-substep.kind-tool");
            subDet.classList.add(`state-${tState}`);
            const sHdr = append(subDet, $("summary.oc-cm-substep-hdr"));
            const sIco = append(sHdr, $("span.oc-cm-substep-ico"));
            const icoVal = tState === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : tState === "error" ? Codicon.error : presentationIcon(tKind);
            sIco.classList.add(...ThemeIcon.asClassNameArray(icoVal));
            const sTitle = append(sHdr, $("span.oc-cm-substep-title", void 0, tTitle));
            const sSum = append(sHdr, $("span.oc-cm-substep-sum", void 0, tSum));
            sSum.style.display = tSum ? "" : "none";
            const sMeta = append(sHdr, $("span.oc-cm-substep-meta", void 0, tMeta));
            sMeta.style.display = tMeta ? "" : "none";
            const sChev = append(sHdr, $("span.oc-cm-sub-chev"));
            sChev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
            const sBody = append(subDet, $(".oc-cm-substep-body"));
            if (tKind !== "edit") this.renderItems(sBody, item, tKind);
            this.renderMiniDiff(sBody, item);
            this.renderMetrics(sBody, item);
            this.renderCodeSection(sBody, localize(12321, null), item.input);
            this.renderCodeSection(sBody, localize(12327, null), item.output);
            if (sBody.childElementCount === 0) append(sBody, $(".oc-cm-empty", void 0, item.summary || item.title || ""));
            bindSubDetails(subDet, sHdr, itemKey, false);
            if (entry?.el) entry.el.replaceWith(subDet);
            else slot.list.appendChild(subDet);
            slot.items.set(itemKey, { kind: "tool", el: subDet, sIco, sTitle, sSum, sMeta, sBody, tState, tKind, tTitle, tSum, tMeta, bodySig });
          } else {
            if (entry.tState !== tState || entry.tKind !== tKind) {
              entry.tState = tState;
              entry.tKind = tKind;
              entry.el.classList.remove("state-running", "state-completed", "state-error");
              entry.el.classList.add(`state-${tState}`);
              const icoVal = tState === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : tState === "error" ? Codicon.error : presentationIcon(tKind);
              entry.sIco.className = "oc-cm-substep-ico " + ThemeIcon.asClassNameArray(icoVal).join(" ");
            }
            if (entry.tTitle !== tTitle) { entry.tTitle = tTitle; entry.sTitle.textContent = tTitle; }
            if (entry.tSum !== tSum) { entry.tSum = tSum; entry.sSum.textContent = tSum; entry.sSum.style.display = tSum ? "" : "none"; }
            if (entry.tMeta !== tMeta) { entry.tMeta = tMeta; entry.sMeta.textContent = tMeta; entry.sMeta.style.display = tMeta ? "" : "none"; }
            if (entry.bodySig !== bodySig) {
              entry.bodySig = bodySig;
              entry.sBody.replaceChildren();
              if (tKind !== "edit") this.renderItems(entry.sBody, item, tKind);
              this.renderMiniDiff(entry.sBody, item);
              this.renderMetrics(entry.sBody, item);
              this.renderCodeSection(entry.sBody, localize(12321, null), item.input);
              this.renderCodeSection(entry.sBody, localize(12327, null), item.output);
              if (entry.sBody.childElementCount === 0) append(entry.sBody, $(".oc-cm-empty", void 0, item.summary || item.title || ""));
            }
          }
        }
      }
      for (const [k, v] of slot.items) {
        if (!seenKeys.has(k)) { v.el.remove(); slot.items.delete(k); }
      }
    }
    while (st.segNodes.length > segs.length) {
      st.segNodes.pop()?.el?.remove();
    }
    if (timeline.length === 0) {
      const emptyTxt = payload.doing || "正在准备执行…";
      if (!st.emptyEl) st.emptyEl = append(body, $(".oc-cm-empty", void 0, emptyTxt));
      else if (st.emptyEl.textContent !== emptyTxt) st.emptyEl.textContent = emptyTxt;
    } else if (st.emptyEl) {
      st.emptyEl.remove();
      st.emptyEl = null;
    }
    const nextHeight = details.offsetHeight;
    if (nextHeight !== prevHeight || nextHeight !== st.lastHeight) {
      st.lastHeight = nextHeight;
      st.heightChanged = true;
    }
  }
};

AllDeChatToolProgressPart = __decorateClass([
  __decorateParam(5, IOpenerService),
  __decorateParam(6, ICommandService),
  __decorateParam(7, IFileService),
  __decorateParam(8, IWebviewService)
], AllDeChatToolProgressPart);
export { messageText, formatDuration, presentationIcon, AllDeChatToolProgressPart };

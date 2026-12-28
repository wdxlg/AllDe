// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/toolInvocationParts/allDeChatToolProgressPart.ts
import { Codicon } from "./module-0085.mjs";
import { BaseChatToolInvocationSubPart } from "./module-2323.mjs";
import { IChatToolInvocation } from "./module-0972.mjs";
import { $, EventType, addDisposableListener, append, clearNode } from "./module-0075.mjs";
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
import { DisposableStore, toDisposable } from "./module-0012.mjs";
import { MarkdownString } from "./module-0462.mjs";
import { ChatThinkingContentPart } from "./module-2288.mjs";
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
    const header2 = append(activity, $("summary.allde-chat-activity-header"));
    const leadingEl = append(header2, $("span.allde-chat-activity-icon"));
    const labels2 = append(header2, $(".allde-chat-activity-labels"));
    const titleEl = append(labels2, $("span.allde-chat-activity-title"));
    const subtitleEl = append(labels2, $("span.allde-chat-activity-subtitle"));
    subtitleEl.style.display = "none";
    const meta = append(header2, $("span.allde-chat-activity-meta"));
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
    const body = append(activity, $(".allde-chat-activity-body"));
    const staticBodyBox = append(body, $(".allde-chat-activity-static-box"));
    staticBodyBox.style.cssText = "display:none;flex-direction:column;gap:6px;min-width:0;";
    const inputSec = this.createCodeSectionSlot(body, localize(12321, null));
    const outputSec = this.createCodeSectionSlot(body, localize(12327, null));
    const hintEl = append(body, $(".allde-chat-activity-metrics"));
    hintEl.style.display = "none";
    this._activity = {
      callId: String(toolInvocation.toolCallId || ""),
      activity,
      header: header2,
      leadingEl,
      titleEl,
      subtitleEl,
      metaEl: meta,
      editSummaryEl: null,
      editStore: this._register(new DisposableStore()),
      body,
      staticBodyBox,
      bodyStore: this._register(new DisposableStore()),
      inputSec,
      outputSec,
      hintEl,
      state: "",
      kind: "",
      leadingSig: "",
      editSig: "",
      structSig: "",
      hasInlineVisual: false,
      heightChanged: false
    };
    this.updateActivityCard(toolInvocation, message, subtitle, data);
    const inlineVisual = this.renderInlineProcessVisual(activity.ownerDocument, data, kind, state);
    this._activity.hasInlineVisual = Boolean(inlineVisual);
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
  _track(disposable) {
    if (this._activeDynamicStore) return this._activeDynamicStore.add(disposable);
    return this._register(disposable);
  }
  createCodeSectionSlot(parent, labelText) {
    const section = append(parent, $(".allde-chat-activity-section"));
    section.style.display = "none";
    const labelEl = append(section, $("span.allde-chat-activity-section-label", void 0, labelText));
    const pre = append(section, $("pre"));
    return { section, labelEl, pre, lastValue: "" };
  }
  updateCodeSectionSlot(slot, labelText, value2, isRunning) {
    const str = typeof value2 === "string" ? value2 : value2 ? String(value2) : "";
    if (!str) {
      if (slot.section.style.display !== "none") slot.section.style.display = "none";
      if (slot.lastValue) {
        slot.lastValue = "";
        slot.pre.textContent = "";
      }
      return false;
    }
    if (slot.section.style.display !== "") slot.section.style.display = "";
    if (slot.labelEl.textContent !== labelText) slot.labelEl.textContent = labelText;
    if (slot.lastValue !== str) {
      const pre = slot.pre;
      const wasAtBottom = pre.scrollHeight - pre.scrollTop - pre.clientHeight <= 24;
      const prevScrollTop = pre.scrollTop;
      pre.textContent = str;
      slot.lastValue = str;
      if (isRunning && wasAtBottom) pre.scrollTop = pre.scrollHeight;
      else if (prevScrollTop > 0) pre.scrollTop = prevScrollTop;
    }
    return true;
  }
  wouldHaveInlineVisual(data, kind, state) {
    if (!data || data.isError || !Array.isArray(data.items) || !data.items.length) return false;
    const reviveRes = (r) => r ? (URI.isUri(r) ? r : isUriComponents(r) ? URI.revive(r) : r.uri ? URI.revive(r.uri) : void 0) : void 0;
    const imgExtRe = /\.(?:png|jpe?g|gif|webp|bmp|svg|avif|ico)(?:[?#]|$)/i;
    const htmlExtRe = /\.(?:html?|xhtml|svg)$/i;
    for (const it of data.items) {
      const res = reviveRes(it?.resource);
      if (!res) continue;
      const uStr = res.toString();
      if (res.scheme === "file") {
        const p = res.path || "";
        if ((kind === "edit" || kind === "artifacts") && state === "completed" && htmlExtRe.test(p)) return true;
        if (imgExtRe.test(p)) return true;
      } else if (res.scheme === "http" || res.scheme === "https") {
        if (imgExtRe.test(uStr) || /imgs\.search|googleusercontent|dribbble|cdn\.21st\.dev/i.test(uStr)) return true;
      }
    }
    return false;
  }
  updateActivityCard(toolInvocation, message, subtitle, data) {
    const a = this._activity;
    if (!a || !data) return;
    const kind = data.presentationKind ?? "generic";
    const isComplete = IChatToolInvocation.isComplete(toolInvocation);
    const isError = data.isError === true;
    const state = isError ? "error" : isComplete ? "completed" : "running";
    if (a.state !== state) {
      if (a.state) a.activity.classList.remove(`state-${a.state}`);
      a.activity.classList.add(`state-${state}`);
      a.state = state;
    }
    if (a.kind !== kind) {
      if (a.kind) a.activity.classList.remove(`kind-${a.kind}`);
      a.activity.classList.add(`kind-${kind}`);
      a.kind = kind;
    }
    const searchWebItems = [];
    if (kind === "search") {
      this.ensureInlineVisualStyle(a.activity.ownerDocument);
      if (Array.isArray(data.items) && data.items.length) {
        for (const it of data.items) {
          const res = it?.resource ? (URI.isUri(it.resource) ? it.resource : isUriComponents(it.resource) ? URI.revive(it.resource) : it.resource.uri ? URI.revive(it.resource.uri) : void 0) : void 0;
          if (res && (res.scheme === "http" || res.scheme === "https")) {
            searchWebItems.push({ item: it, uri: res });
          }
        }
      }
    }
    const searchWebHosts = [];
    for (const entry of searchWebItems) {
      const host = String(entry.uri.authority || "").replace(/^www\./i, "").split(":")[0];
      if (host && !searchWebHosts.includes(host)) searchWebHosts.push(host);
      if (searchWebHosts.length >= 4) break;
    }
    const useFavStack = kind === "search" && !isError && state !== "running" && searchWebHosts.length > 0;
    const leadingSig = useFavStack ? `fav:${searchWebHosts.join(",")}` : `ico:${state}:${isError ? 1 : 0}:${kind}`;
    if (a.leadingSig !== leadingSig) {
      a.leadingSig = leadingSig;
      if (useFavStack) {
        const favStack = $("span.oc-search-header-favicons");
        for (const host of searchWebHosts) {
          const chip = append(favStack, $("span.oc-search-header-favicon"));
          chip.title = host;
          const img = a.activity.ownerDocument.createElement("img");
          img.alt = "";
          img.referrerPolicy = "no-referrer";
          let triedBackup = false;
          img.onerror = () => {
            if (!triedBackup) {
              triedBackup = true;
              img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
              return;
            }
            img.remove();
            chip.classList.add(...ThemeIcon.asClassNameArray(Codicon.globe));
          };
          img.src = `https://${host}/favicon.ico`;
          chip.appendChild(img);
        }
        a.leadingEl.replaceWith(favStack);
        a.leadingEl = favStack;
      } else {
        const icon2 = $("span.allde-chat-activity-icon");
        const iconValue = state === "running" ? ThemeIcon.modify(Codicon.loading, "spin") : isError ? Codicon.error : presentationIcon(kind);
        icon2.classList.add(...ThemeIcon.asClassNameArray(iconValue));
        a.leadingEl.replaceWith(icon2);
        a.leadingEl = icon2;
      }
    }
    const title = messageText(message) || localize(12329, null);
    if (a.titleEl.textContent !== title) a.titleEl.textContent = title;
    const secondary = data.summary || messageText(subtitle);
    if (secondary) {
      if (a.subtitleEl.style.display !== "") a.subtitleEl.style.display = "";
      if (a.subtitleEl.textContent !== secondary) a.subtitleEl.textContent = secondary;
    } else {
      if (a.subtitleEl.style.display !== "none") a.subtitleEl.style.display = "none";
      if (a.subtitleEl.textContent) a.subtitleEl.textContent = "";
    }
    const nextMeta = state === "running" ? localize(12328, null) : state === "error" ? localize(12320, null) : formatDuration(data.durationMs) || localize(12319, null);
    if (a.metaEl.textContent !== nextMeta) a.metaEl.textContent = nextMeta;
    const editItems = kind === "edit" && Array.isArray(data.items) ? data.items.slice(0, 12) : [];
    const editSig = editItems.map((it) => `${it?.label || ""}:${it?.added ?? ""}:${it?.removed ?? ""}`).join("|");
    if (a.editSig !== editSig) {
      a.editSig = editSig;
      a.editStore.clear();
      if (a.editSummaryEl) { a.editSummaryEl.remove(); a.editSummaryEl = null; }
      if (editItems.length) {
        this._activeDynamicStore = a.editStore;
        try {
          this.renderEditSummary(a.header, data);
          a.editSummaryEl = a.header.querySelector(":scope > .allde-chat-edit-files");
        } finally {
          this._activeDynamicStore = null;
        }
      }
    }
    const itemsSig = kind !== "edit" && Array.isArray(data.items)
      ? data.items.slice(0, 40).map((it) => `${it?.label || ""}:${it?.description || ""}:${it?.added ?? ""}:${it?.removed ?? ""}`).join("|") + `:${data.items.length}`
      : "";
    const diffSig = data.diffPreview?.length && data.diff ? `${data.diff.length}:${data.diffPreview.length}:${data.diff.slice(-32)}` : "";
    const metricsVisible = (data.metrics || []).filter((metric) => metric && !String(metric.label || "").startsWith("__tp_"));
    const metricsSig = metricsVisible.map((m) => `${m.label}=${m.value}`).join("|");
    const structSig = `${kind}|${searchWebHosts.join(",")}|${itemsSig}|${diffSig}|${data.terminalId || ""}|${metricsSig}`;
    if (a.structSig !== structSig) {
      a.structSig = structSig;
      a.bodyStore.clear();
      clearNode(a.staticBodyBox);
      this._activeDynamicStore = a.bodyStore;
      try {
        if (kind === "search" && searchWebItems.length > 0) {
          const strip = append(a.staticBodyBox, $(".oc-inline-domain-strip"));
          const seenHosts = /* @__PURE__ */ new Set();
          for (const entry of searchWebItems) {
            const host = String(entry.uri.authority || "").replace(/^www\./i, "").split(":")[0];
            if (!host || seenHosts.has(host)) continue;
            seenHosts.add(host);
            if (seenHosts.size > 8) break;
            const chip = append(strip, $("a.oc-inline-domain-chip"));
            chip.href = entry.uri.toString();
            chip.title = `${entry.item.label}\n${entry.uri.toString()}`;
            const img = a.activity.ownerDocument.createElement("img");
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            img.onerror = () => img.remove();
            img.src = `https://${host}/favicon.ico`;
            chip.appendChild(img);
            append(chip, $("span", void 0, host));
            this._track(addDisposableListener(chip, EventType.CLICK, (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              void this.openerService.open(entry.uri, { fromUserGesture: true });
            }));
          }
        }
        if (kind !== "edit") this.renderItems(a.staticBodyBox, data, kind);
        this.renderMiniDiff(a.staticBodyBox, data);
        this.renderActions(a.staticBodyBox, data);
        this.renderMetrics(a.staticBodyBox, data);
      } finally {
        this._activeDynamicStore = null;
      }
      a.staticBodyBox.style.display = a.staticBodyBox.childElementCount > 0 ? "flex" : "none";
    }
    const hasInput = this.updateCodeSectionSlot(a.inputSec, localize(12321, null), data.input, state === "running");
    const hasOutput = this.updateCodeSectionSlot(a.outputSec, localize(12327, null), data.output, state === "running");
    const hasStatic = a.staticBodyBox.childElementCount > 0;
    if (!hasStatic && !hasInput && !hasOutput) {
      const hint = secondary || (state === "running" ? localize(12328, null) : title);
      if (hint) {
        if (a.hintEl.style.display !== "") a.hintEl.style.display = "";
        if (a.hintEl.textContent !== hint) a.hintEl.textContent = hint;
      } else if (a.hintEl.style.display !== "none") {
        a.hintEl.style.display = "none";
      }
    } else if (a.hintEl.style.display !== "none") {
      a.hintEl.style.display = "none";
    }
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
      this._track(addDisposableListener(row, EventType.CLICK, (event) => {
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
      this._track(addDisposableListener(fileButton, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openResource", { path: file.path })));
      const openDiff = append(header2, $("button.allde-chat-mini-diff-open"));
      openDiff.type = "button";
      openDiff.title = localize(12325, null);
      const diffIcon = append(openDiff, $("span"));
      diffIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.diff));
      this._track(addDisposableListener(openDiff, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openDiff", { diff: data.diff, path: file.path })));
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
    this._track(addDisposableListener(button, EventType.CLICK, () => void this.commandService.executeCommand("allde.bridge.openTerminal", data.terminalId)));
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
      ".oc-search-header-favicons { display: inline-flex; align-items: center; flex: none; margin-right: 1px; }",
      ".oc-search-header-favicon { width: 15px; height: 15px; border-radius: 50%; background: var(--vscode-editor-background, #18181b); border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.34)) 80%, transparent); display: inline-flex; align-items: center; justify-content: center; overflow: hidden; margin-left: -4px; flex: none; font-size: 9px; color: var(--vscode-descriptionForeground); }",
      ".oc-search-header-favicon:first-child { margin-left: 0; }",
      ".oc-search-header-favicon img { width: 11px; height: 11px; border-radius: 2px; object-fit: contain; display: block; }",
      ".allde-chat-activity.kind-search > summary.allde-chat-activity-header { display: flex !important; flex-wrap: nowrap !important; align-items: center !important; }",
      ".allde-chat-activity.kind-search > summary.allde-chat-activity-header > .allde-chat-activity-labels { flex: 1 1 0 !important; min-width: 0 !important; display: flex !important; flex-direction: row !important; flex-wrap: nowrap !important; align-items: baseline !important; gap: 6px !important; overflow: hidden !important; }",
      ".allde-chat-activity.kind-search > summary.allde-chat-activity-header > .allde-chat-activity-labels > .allde-chat-activity-title { flex: 0 1 auto !important; min-width: 0 !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; }",
      ".allde-chat-activity.kind-search > summary.allde-chat-activity-header > .allde-chat-activity-labels > .allde-chat-activity-subtitle { flex: 0 0 auto !important; white-space: nowrap !important; overflow: hidden !important; text-overflow: ellipsis !important; opacity: 0.72; }",
      ".allde-chat-activity.kind-search > summary.allde-chat-activity-header > .allde-chat-activity-meta { flex: none !important; margin-left: auto !important; white-space: nowrap !important; }",
      ".allde-chat-activity-body > .oc-inline-domain-strip { margin-bottom: 4px; }",
      ".oc-inline-live-html { border-radius: 6px; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.26)); background: var(--vscode-editor-background, #18181b); overflow: hidden; max-width: 640px; }",
      ".oc-inline-live-html.is-superseded-by-artifact { display: none !important; }",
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

    // 2. Web domain chips are rendered inside `.allde-chat-activity-body` when expanded,
    // keeping collapsed search steps strictly single-line with leading favicons.

    // 3. Mid-Turn Live HTML / SVG Sandboxed Preview Stage
    if (htmlFileItems.length && this.fileService && this.webviewService) {
      const target = htmlFileItems[0];
      const uri = target.uri;
      const baseName = decodeURIComponent(uri.path.slice(uri.path.lastIndexOf("/") + 1)) || uri.path;
      const dirUri = uri.with({ path: uri.path.slice(0, uri.path.lastIndexOf("/") + 1) || "/", query: "", fragment: "" });
      const liveCard = append(box, $(".oc-inline-live-html"));
      liveCard.dataset.ocLiveHtmlPath = uri.fsPath || uri.path || "";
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
      liveCard._ocSuspendPreview = () => { try { preview.suspend(); } catch {} };
      liveCard._ocResumePreview = () => { try { preview.remount(); } catch {} };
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
      "details.oc-collab-member-step { margin: 2px 0 !important; border: none !important; background: transparent !important; }",
      "details.oc-collab-member-step > summary.oc-cm-header { display: flex; align-items: center; gap: 8px; min-height: 26px; padding: 3px 6px; margin-left: -6px; border-radius: 6px; cursor: pointer; list-style: none; user-select: none; transition: background 100ms ease; }",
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
      ".oc-cm-body { margin: 4px 0 6px 10px; padding: 2px 0 2px 12px; border-left: 1px solid color-mix(in srgb, var(--vscode-foreground) 14%, transparent); display: flex; flex-direction: column; gap: 4px; }",
      ".oc-cm-body > .chat-markdown-part .rendered-markdown > :first-child { margin-top: 0; }",
      ".oc-cm-body > .chat-markdown-part .rendered-markdown > :last-child { margin-bottom: 0; }",
      ".oc-cm-body details.oc-tool-batch-group { margin: 2px 0; }",
      ".oc-cm-body details.oc-tool-batch-group > summary.oc-tool-batch-summary { display: flex; align-items: center; gap: 6px; height: 24px; max-width: 100%; padding: 0 6px; border-radius: 5px; font-size: 12px; color: var(--vscode-descriptionForeground); cursor: pointer; list-style: none; user-select: none; overflow: hidden; transition: background 100ms ease, color 100ms ease; }",
      ".oc-cm-body details.oc-tool-batch-group > summary.oc-tool-batch-summary::-webkit-details-marker { display: none; }",
      ".oc-cm-body details.oc-tool-batch-group > summary.oc-tool-batch-summary:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
      ".oc-cm-body details.oc-tool-batch-group > summary .oc-batch-chev { flex: none; font-size: 11px; transition: transform 120ms ease; }",
      ".oc-cm-body details.oc-tool-batch-group[open] > summary .oc-batch-chev { transform: rotate(90deg); }",
      ".oc-cm-body details.oc-tool-batch-group > summary .oc-batch-label { flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
      ".oc-cm-body details.oc-tool-batch-group > summary .oc-batch-count { flex: none; font-size: 11px; opacity: 0.68; white-space: nowrap; }",
      ".oc-cm-body details.oc-tool-batch-group > .oc-tool-batch-items { padding-left: 14px; margin-top: 2px; border-left: 1px solid rgba(128,128,128,0.18); display: flex; flex-direction: column; gap: 2px; }"
    ].join("\n");
    (doc.head || doc.documentElement).appendChild(st);
  }
  createNativeCollabStepPart(fullItemKey, item, parentState, onHeightNotify) {
    const inst = this._previewEvents?.instantiationService;
    const ctx = this._previewEvents?.context;
    const mdRenderer = this._previewEvents?.markdownRenderer;
    const store = new DisposableStore();

    if (item.kind === "thinking" && inst && ctx && mdRenderer) {
      const isDone = Boolean(item.done || parentState !== "running");
      const makeContent = (it) => ({ kind: "thinking", id: fullItemKey, value: String(it.text || "") });
      const part = store.add(inst.createInstance(ChatThinkingContentPart, makeContent(item), ctx, mdRenderer, isDone));
      if (typeof part.onDidChangeHeight === "function") {
        store.add(part.onDidChangeHeight(() => onHeightNotify()));
      }
      if (isDone) {
        try { part.markAsInactive?.(); part.finalizeTitleIfDefault?.(); } catch {}
      }
      let lastText = String(item.text || "");
      let lastDone = isDone;
      return {
        el: part.domNode,
        store,
        update: (nextItem, nextParentState) => {
          const nextText = String(nextItem.text || "");
          const nextDone = Boolean(nextItem.done || nextParentState !== "running");
          if (nextText !== lastText) {
            lastText = nextText;
            try { part.updateThinking(makeContent(nextItem)); } catch {}
          }
          if (nextDone && !lastDone) {
            lastDone = true;
            try { part.markAsInactive?.(); part.finalizeTitleIfDefault?.(); } catch {}
          }
        }
      };
    }

    const host = $(".chat-tool-invocation-part.allde-chat-card-tool");
    let subStore = store.add(new DisposableStore());
    let lastSig = "";
    let currentSubPart = null;
    const buildTool = (it) => {
      const isRunning = it.status === "running";
      const isErr = it.status === "error";
      const tKind = it.presentationKind || "generic";
      const title = it.title || it.toolName || localize(12329, null);
      const sig = [
        isRunning ? 1 : 0, isErr ? 1 : 0, tKind, title, it.summary || "", it.durationMs ?? "",
        String(it.input || "").length, String(it.output || "").length, String(it.output || "").slice(-48),
        (it.items || []).length, (it.diffPreview || []).length, (it.metrics || []).length,
        (it.actions || []).length, it.inlineVisual ? 1 : 0
      ].join("|");
      if (sig === lastSig && host.childElementCount > 0) return;
      lastSig = sig;
      const fakeInv = {
        kind: isRunning ? "toolInvocation" : "toolInvocationSerialized",
        toolCallId: fullItemKey,
        toolId: it.toolName || "tool",
        isComplete: !isRunning,
        state: { read: () => ({ type: isRunning ? 3 : 4 }), get: () => ({ type: isRunning ? 3 : 4 }) },
        invocationMessage: title,
        pastTenseMessage: title,
        originMessage: void 0,
        toolSpecificData: {
          kind: "simpleToolInvocation",
          presentationKind: tKind,
          presentationStyle: "allde",
          isError: isErr,
          durationMs: it.durationMs,
          summary: it.summary || "",
          input: it.input || "",
          output: it.output || "",
          items: Array.isArray(it.items) ? it.items : [],
          diff: it.diff,
          diffPreview: it.diffPreview,
          metrics: Array.isArray(it.metrics) ? it.metrics : [],
          actions: Array.isArray(it.actions) ? it.actions : [],
          inlineVisual: it.inlineVisual
        }
      };
      if (currentSubPart && currentSubPart.tryUpdateInPlace(fakeInv, title, void 0, fakeInv.toolSpecificData)) {
        if (currentSubPart.consumeHeightChanged?.()) onHeightNotify();
        return;
      }
      subStore.clear();
      clearNode(host);
      const subPart = inst
        ? subStore.add(inst.createInstance(AllDeChatToolProgressPart, fakeInv, title, void 0, fakeInv.toolSpecificData, this._previewEvents))
        : subStore.add(new AllDeChatToolProgressPart(fakeInv, title, void 0, fakeInv.toolSpecificData, this._previewEvents, this.openerService, this.commandService, this.fileService, this.webviewService));
      currentSubPart = subPart;
      host.appendChild(subPart.domNode);
    };
    buildTool(item);
    return {
      el: host,
      store,
      update: (nextItem) => buildTool(nextItem)
    };
  }
  layoutDisclosureWithNativeBatching(det, orderedNodes, groupKeyPrefix, onHeightNotify) {
    const doc = det.ownerDocument;
    const getActivity = (el) => {
      if (!el?.classList?.contains("allde-chat-card-tool")) return null;
      if (el.querySelector(".oc-collab-member-step, .oc-activity-inline-visual, .oc-progress-inline-host.has-progress, .chat-confirmation-widget")) return null;
      return el.querySelector(":scope > details.allde-chat-activity, :scope > .allde-chat-activity-wrap > details.allde-chat-activity");
    };
    const classify = (el) => {
      const d = getActivity(el);
      if (!d || d.open || d.classList.contains("state-running") || d.classList.contains("state-error")) return "";
      if (d.classList.contains("kind-terminal")) return "terminal";
      if (d.classList.contains("kind-files") || d.classList.contains("kind-search") || d.classList.contains("kind-lsp") || d.classList.contains("kind-diagnostics")) return "explore";
      return "";
    };
    const layoutSig = orderedNodes.map((n, idx) => {
      const d = getActivity(n);
      const k = classify(n);
      return idx + ":" + (k || (d ? (d.open ? "o" : "x") : "n"));
    }).join(",");
    if (det._ocCollabLayoutSig === layoutSig && det._ocCollabLastNodes && det._ocCollabLastNodes.length === orderedNodes.length && det._ocCollabLastNodes.every((n, i) => n === orderedNodes[i])) {
      return;
    }
    det._ocCollabLayoutSig = layoutSig;
    det._ocCollabLastNodes = orderedNodes.slice();
    for (const grp of Array.from(det.querySelectorAll(":scope > details.oc-tool-batch-group"))) {
      if (grp.dataset.ocBatchKey) AllDeChatToolProgressPart.expandedState.set(grp.dataset.ocBatchKey, grp.open);
      const itemsBox = grp.querySelector(":scope > .oc-tool-batch-items");
      if (itemsBox) {
        while (itemsBox.firstChild) det.insertBefore(itemsBox.firstChild, grp);
      }
      grp.remove();
    }
    const exploreSummary = (batchNodes) => {
      let nFiles = 0, nSearch = 0, nLsp = 0, nDiag = 0;
      for (const n of batchNodes) {
        const d = getActivity(n);
        if (!d) continue;
        if (d.classList.contains("kind-search")) nSearch++;
        else if (d.classList.contains("kind-lsp")) nLsp++;
        else if (d.classList.contains("kind-diagnostics")) nDiag++;
        else nFiles++;
      }
      const count = batchNodes.length;
      const kinds = (nFiles > 0 ? 1 : 0) + (nSearch > 0 ? 1 : 0) + (nLsp > 0 ? 1 : 0) + (nDiag > 0 ? 1 : 0);
      if (kinds <= 1) {
        if (nSearch > 0) {
          const favHosts = [];
          const names = [];
          let nameChars = 0;
          let totalNames = 0;
          for (const n of batchNodes) {
            const d = getActivity(n);
            if (!d) continue;
            for (const fEl of d.querySelectorAll(".oc-search-header-favicon[title]")) {
              const h = String(fEl.getAttribute("title") || "").trim();
              if (h && !favHosts.includes(h) && favHosts.length < 4) favHosts.push(h);
            }
            const titleEl = d.querySelector(".allde-chat-activity-title");
            const raw = String(titleEl?.textContent || "").trim();
            const stripped = raw.replace(/^(?:搜索到|已抓取|正在搜索|正在抓取|搜索)\s*/, "").trim();
            if (stripped && !/^\d+\s*条网页结果$/.test(stripped) && stripped !== "联网搜索完成" && stripped !== "抓取网页完成") {
              const pieces = stripped.split("、").map((s) => s.replace(/…+$/, "").trim()).filter(Boolean);
              for (let p of pieces) {
                totalNames++;
                if (p.length > 12) p = `${p.slice(0, 12)}…`;
                if (names.includes(p)) continue;
                if (names.length === 0 || (names.length < 3 && nameChars + p.length <= 30)) {
                  names.push(p);
                  nameChars += p.length;
                }
              }
            }
          }
          const preview = names.length ? `${names.join("、")}${totalNames > names.length ? "…" : ""}` : "";
          return {
            icon: "codicon-search",
            text: preview ? `已搜索 ${preview}` : `已搜索 ${count} 次`,
            countBadge: preview ? `${count} 次` : "",
            favHosts
          };
        }
        if (nLsp > 0) return { icon: "codicon-symbol-class", text: `已分析 ${count} 次代码符号` };
        if (nDiag > 0) return { icon: "codicon-check", text: `已检查 ${count} 次诊断` };
        return { icon: "codicon-eye", text: `已探索 ${count} 个文件` };
      }
      const parts = [];
      if (nFiles > 0) parts.push(`文件 ${nFiles}`);
      if (nSearch > 0) parts.push(`搜索 ${nSearch}`);
      if (nLsp > 0) parts.push(`代码分析 ${nLsp}`);
      if (nDiag > 0) parts.push(`诊断 ${nDiag}`);
      return { icon: "codicon-eye", text: `已探索 ${count} 步（${parts.join(" · ")}）` };
    };
    const finalChildren = [];
    let i = 0, grpSeq = 0;
    while (i < orderedNodes.length) {
      const k = classify(orderedNodes[i]);
      if (!k) { finalChildren.push(orderedNodes[i]); i++; continue; }
      let j = i + 1;
      while (j < orderedNodes.length && classify(orderedNodes[j]) === k) j++;
      const count = j - i;
      if (count >= 2) {
        const batchNodes = orderedNodes.slice(i, j);
        const grpKey = `${groupKeyPrefix}:batch:${k}:${grpSeq++}`;
        const grpDet = doc.createElement("details");
        grpDet.className = "oc-tool-batch-group";
        grpDet.dataset.ocBatchKey = grpKey;
        grpDet.open = AllDeChatToolProgressPart.expandedState.get(grpKey) === true;
        grpDet.addEventListener("toggle", () => AllDeChatToolProgressPart.expandedState.set(grpKey, grpDet.open));
        const sum = doc.createElement("summary");
        sum.className = "oc-tool-batch-summary";
        sum.addEventListener("click", (ev) => {
          ev.preventDefault(); ev.stopPropagation();
          grpDet.open = !grpDet.open;
          AllDeChatToolProgressPart.expandedState.set(grpKey, grpDet.open);
          onHeightNotify();
        });
        const chev = doc.createElement("span");
        chev.className = "oc-batch-chev codicon codicon-chevron-right";
        const meta = k === "terminal" ? { icon: "codicon-terminal", text: `已运行 ${count} 条命令` } : exploreSummary(batchNodes);
        sum.append(chev);
        if (meta.favHosts && meta.favHosts.length > 0) {
          this.ensureInlineVisualStyle(doc);
          const favStack = doc.createElement("span");
          favStack.className = "oc-search-header-favicons";
          for (const host of meta.favHosts) {
            const chip = doc.createElement("span");
            chip.className = "oc-search-header-favicon";
            chip.title = host;
            const img = doc.createElement("img");
            img.alt = "";
            img.referrerPolicy = "no-referrer";
            let triedBackup = false;
            img.onerror = () => {
              if (!triedBackup) {
                triedBackup = true;
                img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
                return;
              }
              img.remove();
              chip.classList.add("codicon", "codicon-globe");
            };
            img.src = `https://${host}/favicon.ico`;
            chip.appendChild(img);
            favStack.appendChild(chip);
          }
          sum.append(favStack);
        } else {
          const ico = doc.createElement("span");
          ico.className = "codicon " + meta.icon;
          sum.append(ico);
        }
        const lbl = doc.createElement("span");
        lbl.className = "oc-batch-label";
        lbl.textContent = meta.text;
        sum.append(lbl);
        if (meta.countBadge) {
          const cnt = doc.createElement("span");
          cnt.className = "oc-batch-count";
          cnt.textContent = meta.countBadge;
          sum.append(cnt);
        }
        const itemsWrap = doc.createElement("div");
        itemsWrap.className = "oc-tool-batch-items";
        for (const n of batchNodes) itemsWrap.appendChild(n);
        grpDet.append(sum, itemsWrap);
        finalChildren.push(grpDet);
      } else {
        finalChildren.push(orderedNodes[i]);
      }
      i = j;
    }
    let cursor = det.firstElementChild?.nextSibling ?? null;
    for (const el of finalChildren) {
      if (el !== cursor) det.insertBefore(el, cursor);
      else cursor = el.nextSibling;
    }
    while (cursor) {
      const nxt = cursor.nextSibling;
      cursor.remove();
      cursor = nxt;
    }
  }
  renderChatMarkdownInto(wrapper, text, prevDisposable) {
    if (prevDisposable) {
      try { prevDisposable.dispose(); } catch {}
    }
    clearNode(wrapper);
    const mdRenderer = this._previewEvents?.markdownRenderer;
    if (mdRenderer && typeof mdRenderer.render === "function") {
      const res = mdRenderer.render(new MarkdownString(text, { supportThemeIcons: true }), { fillInIncompleteTokens: true });
      wrapper.appendChild(res.element);
      return res;
    }
    const fallback = append(wrapper, $(".rendered-markdown"));
    const p = append(fallback, $("p"));
    p.style.whiteSpace = "pre-wrap";
    p.textContent = text;
    return null;
  }
  renderCollabMemberStep(toolInvocation, payload, state) {
    const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
    this.ensureCollabMemberStepStyle(win.document);
    const callId = String(toolInvocation.toolCallId || "");
    const details = $("details.oc-collab-member-step");
    details.open = AllDeChatToolProgressPart.expandedState.get(callId) ?? false;
    const header = append(details, $("summary.oc-cm-header"));
    const avWrap = append(header, $("span.oc-cm-avatar"));
    const avContent = append(avWrap, $("span"));
    avContent.style.cssText = "display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;";
    const ringEl = append(avWrap, $("span.oc-cm-avatar-ring"));
    const labels = append(header, $(".oc-cm-labels"));
    const nameEl = append(labels, $("span.oc-cm-name"));
    const doingEl = append(labels, $("span.oc-cm-doing"));
    const subEl = append(labels, $("span.oc-cm-sub"));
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
    this._collab = {
      callId, win, details, avContent, ringEl, nameEl, doingEl, subEl, timeEl, body,
      timerId: null, startedAt: 0, avatarKey: "", state: "",
      segMap: /* @__PURE__ */ new Map(),
      emptyEl: null,
      heightChanged: false
    };
    this._register(toDisposable(() => {
      if (this._collab?.timerId) {
        try { win.clearInterval(this._collab.timerId); } catch {}
        this._collab.timerId = null;
      }
      if (this._collab?.segMap) {
        for (const seg of this._collab.segMap.values()) {
          if (seg.mdDisp) { try { seg.mdDisp.dispose(); } catch {} }
          if (seg.itemMap) {
            for (const card of seg.itemMap.values()) { try { card.store.dispose(); } catch {} }
            seg.itemMap.clear();
          }
          if (seg.store) { try { seg.store.dispose(); } catch {} }
        }
        this._collab.segMap.clear();
      }
    }));
    this.updateCollabMemberStep(payload, state);
    return details;
  }
  updateCollabMemberStep(payload, state) {
    const c = this._collab;
    if (!c) return;
    if (c.state !== state) {
      c.state = state;
      c.details.classList.remove("state-running", "state-completed", "state-error");
      c.details.classList.add(`state-${state}`);
      c.ringEl.style.display = state === "running" ? "" : "none";
    }
    const avUrl = payload.avatar && typeof payload.avatar.url === "string" && payload.avatar.url.startsWith("data:image/") ? payload.avatar.url : "";
    const avColor = (payload.avatar && payload.avatar.color) || "#4f8cff";
    const avInit = (payload.avatar && payload.avatar.initial) || ([...String(payload.memberName || "?").trim()][0] || "?");
    const avKey = `${avUrl ? avUrl.length + ":" + avUrl.slice(-24) : ""}|${avColor}|${avInit}`;
    if (c.avatarKey !== avKey) {
      c.avatarKey = avKey;
      clearNode(c.avContent);
      if (avUrl) {
        const img = c.win.document.createElement("img");
        img.src = avUrl;
        img.alt = payload.memberName || "";
        c.avContent.appendChild(img);
      } else {
        const badge = append(c.avContent, $("span.oc-cm-avatar-badge"));
        badge.style.background = avColor;
        badge.textContent = avInit;
      }
    }
    const nextName = payload.memberName || "成员";
    if (c.nameEl.textContent !== nextName) c.nameEl.textContent = nextName;
    const nextDoing = payload.doing || (state === "running" ? "正在执行…" : state === "error" ? "执行失败" : "已完成");
    if (c.doingEl.textContent !== nextDoing) c.doingEl.textContent = nextDoing;
    const nextSub = [payload.roleName || "", payload.stepCount > 0 ? `${payload.stepCount} 步` : ""].filter(Boolean).join(" · ");
    if (nextSub) {
      c.subEl.style.display = "";
      if (c.subEl.textContent !== nextSub) c.subEl.textContent = nextSub;
    } else {
      c.subEl.style.display = "none";
      if (c.subEl.textContent) c.subEl.textContent = "";
    }
    const fmtElapsed = (ms) => {
      if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return "";
      const s = Math.max(0, ms) / 1e3;
      if (s < 60) return s < 10 ? `${s.toFixed(1)}s` : `${Math.floor(s)}s`;
      return `${Math.floor(s / 60)}分${Math.floor(s % 60)}秒`;
    };
    const fmtDiscLabel = (count, isLive, ms) => {
      const el = fmtElapsed(ms);
      if (isLive) {
        if (count === 1) return el ? `Running 1 step in ${el}` : "Running 1 step";
        return el ? `Running ${count} steps in ${el}` : `Running ${count} steps`;
      }
      if (count === 1) return el ? localize(12376, null, el) : localize(12375, null);
      return el ? localize(12378, null, count, el) : localize(12377, null, count);
    };
    if (state === "running") {
      const startedAt = typeof payload.startedAt === "number" && payload.startedAt > 0 ? payload.startedAt : (c.startedAt || Date.now());
      c.startedAt = startedAt;
      const syncTime = () => {
        const ms = Date.now() - c.startedAt;
        const txt = fmtElapsed(ms) || "0.0s";
        if (c.timeEl.textContent !== txt) c.timeEl.textContent = txt;
        for (const seg of c.segMap.values()) {
          if (seg.type === "steps" && !seg.segDone && seg.lbl) {
            const nextL = fmtDiscLabel(seg.stepCount, true, ms);
            if (seg.lbl.textContent !== nextL) seg.lbl.textContent = nextL;
          }
        }
      };
      syncTime();
      if (!c.timerId) {
        c.timerId = c.win.setInterval(() => { if (c.details.isConnected) syncTime(); }, 500);
      }
    } else {
      if (c.timerId) {
        try { c.win.clearInterval(c.timerId); } catch {}
        c.timerId = null;
      }
      const nextTime = state === "error" ? localize(12320, null) : (formatDuration(payload.durationMs) || localize(12319, null));
      if (c.timeEl.textContent !== nextTime) c.timeEl.textContent = nextTime;
    }

    const timeline = Array.isArray(payload.timeline) ? payload.timeline : [];
    const segments = [];
    let grpIdx = 0;
    let mdIdx = 0;
    let idx = 0;
    while (idx < timeline.length) {
      if (timeline[idx].kind === "markdown") {
        const text = String(timeline[idx].text || "").trim();
        if (text) segments.push({ key: `md_${mdIdx++}`, type: "markdown", text });
        idx++;
        continue;
      }
      const groupItems = [];
      while (idx < timeline.length && timeline[idx].kind !== "markdown") {
        groupItems.push(timeline[idx]);
        idx++;
      }
      if (groupItems.length) segments.push({ key: `grp_${grpIdx++}`, type: "steps", items: groupItems });
    }
    const notifyHeight = () => {
      c.details.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
    };
    const keepKeys = new Set(segments.map((s) => s.key));
    for (const [k, existing] of Array.from(c.segMap.entries())) {
      if (!keepKeys.has(k)) {
        existing.el.remove();
        if (existing.mdDisp) { try { existing.mdDisp.dispose(); } catch {} }
        if (existing.itemMap) {
          for (const card of existing.itemMap.values()) { try { card.store.dispose(); } catch {} }
          existing.itemMap.clear();
        }
        if (existing.store) { try { existing.store.dispose(); } catch {} }
        c.segMap.delete(k);
      }
    }
    if (segments.length === 0) {
      if (!c.emptyEl) c.emptyEl = append(c.body, $(".allde-chat-activity-metrics"));
      const hint = payload.doing || "正在准备执行…";
      if (c.emptyEl.textContent !== hint) c.emptyEl.textContent = hint;
      return;
    }
    if (c.emptyEl) {
      c.emptyEl.remove();
      c.emptyEl = null;
    }
    const orderedEls = [];
    const curElapsed = state === "running" ? Math.max(0, Date.now() - (c.startedAt || Date.now())) : payload.durationMs;
    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      if (seg.type === "markdown") {
        let entry = c.segMap.get(seg.key);
        if (!entry) {
          const el = $(".chat-markdown-part");
          entry = { type: "markdown", el, lastText: "", mdDisp: null };
          c.segMap.set(seg.key, entry);
        }
        if (entry.lastText !== seg.text) {
          entry.lastText = seg.text;
          entry.mdDisp = this.renderChatMarkdownInto(entry.el, seg.text, entry.mdDisp);
        }
        orderedEls.push(entry.el);
      } else {
        const hasRunningSub = seg.items.some((it) => (it.kind === "thinking" && !it.done) || (it.kind === "tool" && it.status === "running"));
        const segDone = state !== "running" || sIdx < segments.length - 1 || !hasRunningSub;
        let entry = c.segMap.get(seg.key);
        const fullKey = `${c.callId}::${seg.key}`;
        if (!entry) {
          const det = $("details.completed-response-disclosure");
          const sum = append(det, $("summary.completed-response-summary.chat-used-context-label"));
          const btn = append(sum, $("span.monaco-button.monaco-text-button.monaco-icon-button"));
          const lbl = append(btn, $("span.monaco-button-mdlabel"));
          const chv = append(btn, $("span.chat-collapsible-hover-chevron", { "aria-hidden": "true" }));
          chv.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
          const store = new DisposableStore();
          const userSaved = AllDeChatToolProgressPart.expandedState.has(fullKey);
          det.open = userSaved ? !!AllDeChatToolProgressPart.expandedState.get(fullKey) : !segDone;
          const syncGrp = () => {
            sum.setAttribute("aria-expanded", String(det.open));
            chv.classList.toggle("expanded", det.open);
          };
          syncGrp();
          store.add(addDisposableListener(sum, EventType.CLICK, (ev) => {
            ev.preventDefault(); ev.stopPropagation();
            det.open = !det.open;
            AllDeChatToolProgressPart.expandedState.set(fullKey, det.open);
            syncGrp();
            notifyHeight();
          }));
          store.add(addDisposableListener(det, "toggle", syncGrp));
          entry = { type: "steps", el: det, lbl, syncGrp, store, segDone, stepCount: seg.items.length, itemMap: /* @__PURE__ */ new Map() };
          c.segMap.set(seg.key, entry);
        } else if (entry.segDone !== segDone) {
          entry.segDone = segDone;
          if (!AllDeChatToolProgressPart.expandedState.has(fullKey)) {
            const nextOpen = !segDone;
            if (entry.el.open !== nextOpen) {
              entry.el.open = nextOpen;
              entry.syncGrp();
            }
          }
        }
        entry.stepCount = seg.items.length;
        const nextLbl = fmtDiscLabel(seg.items.length, !segDone, segDone ? (sIdx === segments.length - 1 ? curElapsed : void 0) : curElapsed);
        if (entry.lbl.textContent !== nextLbl) entry.lbl.textContent = nextLbl;
        const keepItemKeys = /* @__PURE__ */ new Set();
        const orderedCards = [];
        for (let j = 0; j < seg.items.length; j++) {
          const it = seg.items[j];
          const iKey = it.id || `${seg.key}_${j}`;
          keepItemKeys.add(iKey);
          let card = entry.itemMap.get(iKey);
          if (!card) {
            card = this.createNativeCollabStepPart(`${c.callId}::${iKey}`, it, state, notifyHeight);
            entry.itemMap.set(iKey, card);
          } else {
            card.update(it, state);
          }
          orderedCards.push(card.el);
        }
        for (const [ik, card] of Array.from(entry.itemMap.entries())) {
          if (!keepItemKeys.has(ik)) {
            card.el.remove();
            card.store.dispose();
            entry.itemMap.delete(ik);
          }
        }
        this.layoutDisclosureWithNativeBatching(entry.el, orderedCards, fullKey, notifyHeight);
        orderedEls.push(entry.el);
      }
    }
    let cursor = c.body.firstChild;
    for (const el of orderedEls) {
      if (el !== cursor) c.body.insertBefore(el, cursor);
      else cursor = el.nextSibling;
    }
  }
  tryUpdateInPlace(toolInvocation, message, subtitle, data) {
    if (!data) return false;
    if (this._collab) {
      if (typeof data.output !== "string" || !data.output.startsWith('{"__alldeCollabMember":1')) {
        return false;
      }
      if (String(toolInvocation.toolCallId || "") !== this._collab.callId) return false;
      try {
        const payload = JSON.parse(data.output);
        if (!payload || payload.__alldeCollabMember !== 1) return false;
        const isComplete = IChatToolInvocation.isComplete(toolInvocation);
        const isError = data.isError === true;
        const state = isError ? "error" : isComplete ? "completed" : "running";
        const beforeH = this._collab.details.offsetHeight;
        this.updateCollabMemberStep(payload, state);
        const afterH = this._collab.details.offsetHeight;
        this._collab.heightChanged = beforeH !== afterH;
        return true;
      } catch {
        return false;
      }
    }
    if (!this._activity) return false;
    if (String(toolInvocation.toolCallId || "") !== this._activity.callId) return false;
    const nextKind = data.presentationKind ?? "generic";
    if (nextKind === "progress") return false;
    if (typeof data.output === "string" && data.output.startsWith('{"__alldeCollabMember":1')) return false;
    if ((nextKind === "terminal") !== (this._activity.kind === "terminal")) return false;
    const isComplete = IChatToolInvocation.isComplete(toolInvocation);
    const isError = data.isError === true;
    const nextState = isError ? "error" : isComplete ? "completed" : "running";
    if (!this._activity.hasInlineVisual && this.wouldHaveInlineVisual(data, nextKind, nextState)) {
      return false;
    }
    const beforeH = this._activity.activity.offsetHeight;
    const prevState = this._activity.state;
    this.updateActivityCard(toolInvocation, message, subtitle, data);
    const afterH = this._activity.activity.offsetHeight;
    this._activity.heightChanged = beforeH !== afterH || prevState !== this._activity.state;
    return true;
  }
  consumeHeightChanged() {
    if (this._collab) {
      const changed = !!this._collab.heightChanged;
      this._collab.heightChanged = false;
      return changed;
    }
    if (this._activity) {
      const changed = !!this._activity.heightChanged;
      this._activity.heightChanged = false;
      return changed;
    }
    return false;
  }
};

AllDeChatToolProgressPart = __decorateClass([
  __decorateParam(5, IOpenerService),
  __decorateParam(6, ICommandService),
  __decorateParam(7, IFileService),
  __decorateParam(8, IWebviewService)
], AllDeChatToolProgressPart);
export { messageText, formatDuration, presentationIcon, AllDeChatToolProgressPart };

// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatChangesSummaryPart.ts
import { ocCanPreviewFile, ocPreviewFile, ocFpIsPlainOpen, ocFpToUri, ocFpParseCsv, ocFpParseZipEntries, ocFpAppendHighlightedCode } from "./opencode-file-preview.mjs"; // hark-file-preview2
import { FileAccess } from "./module-0033.mjs";
import { Disposable, DisposableStore, combinedDisposable, toDisposable } from "./module-0012.mjs";
import { $, EventHelper, addDisposableListener, isKeyboardEvent, isMouseEvent } from "./module-0075.mjs";
import { ChatEditingSnapshotTextModelContentProvider } from "./module-2257.mjs";
import { autorun } from "./module-0052.mjs";
import { ChatCollapsibleContentPart } from "./module-2143.mjs";
import { Iterable } from "./module-0011.mjs";
import { isEqual2 } from "./module-0034.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { Codicon } from "./module-0085.mjs";
import { localize, localize2 } from "./module-0001.mjs";
import { URI } from "./module-0032.mjs";
import { MultiDiffEditorInput } from "./module-1148.mjs";
import { MultiDiffEditorItem } from "./module-1147.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IHoverService } from "./module-0520.mjs";
import { IChatService } from "./module-0972.mjs";
import { IEditorService } from "./module-0934.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IChatResponseFileChangesService } from "./module-2258.mjs";
import { ResourcePool } from "./module-2153.mjs";
import { createFileIconThemableTreeContainerScope } from "./module-2152.mjs";
import { ResourceLabels } from "./module-1323.mjs";
import { WorkbenchList } from "./module-0636.mjs";
import { IThemeService } from "./module-0287.mjs";
import { ActionBar } from "./module-0477.mjs";
import { IFileService } from "./module-0269.mjs";
import { ICommandService } from "./module-0087.mjs";
import { IOpenerService } from "./module-0272.mjs";
import { IWorkspaceContextService } from "./module-0509.mjs";
import { clearNode } from "./module-0075.mjs";


// src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatChangesSummaryPart.ts
var CHANGES_SUMMARY_ELEMENT_HEIGHT = 22;

var CHANGES_SUMMARY_MAX_ITEMS_SHOWN = 6;

function renderChangesSummaryFileList(container3, diffs, instantiationService, editorService, configurationService, options3) {
  const store = new DisposableStore();
  const columnWidths = { insertions: 2, deletions: 2 };
  const list2 = store.add(instantiationService.createInstance(CollapsibleChangesSummaryListPool, options3, columnWidths)).get();
  const listNode = list2.getHTMLElement();
  container3.appendChild(listNode.parentElement);
  store.add(list2.onMouseMiddleClick((ev) => { const d = ev.element; if (!d) return; ev.browserEvent?.preventDefault?.(); editorService.openEditor({ original: { resource: d.originalURI }, modified: { resource: d.modifiedURI }, options: { preserveFocus: true } }); })); // hark-file-preview2: 中键 = 原来的对比视图
  store.add(list2.onDidOpen((item) => {
    const diff4 = item.element;
    if (!diff4) {
      return;
    }
    { const ocU = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(diff4.modifiedURI) ?? diff4.modifiedURI; const ocAll = [...(diffs.get?.() ?? [])].map((d) => ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(d.modifiedURI) ?? d.modifiedURI); if (ocFpIsPlainOpen(item.browserEvent) && ocCanPreviewFile(ocU) && ocPreviewFile(ocU, ocAll)) return; } // hark-file-preview2
    const altKey = (isMouseEvent(item.browserEvent) || isKeyboardEvent(item.browserEvent)) && item.browserEvent.altKey;
    const openInDiffEditorByDefault = configurationService.getValue("chat.editing.openChangedFileInDiffEditor" /* OpenChangedFileInDiffEditor */);
    const openInDiffEditor = altKey ? !openInDiffEditorByDefault : openInDiffEditorByDefault;
    if (!openInDiffEditor) {
      const fileURI = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(diff4.modifiedURI);
      if (fileURI) {
        editorService.openEditor({ resource: fileURI, options: { preserveFocus: true } });
        return;
      }
    }
    editorService.openEditor({
      original: { resource: diff4.originalURI },
      modified: { resource: diff4.modifiedURI },
      options: { preserveFocus: true }
    });
  }));
  store.add(list2.onContextMenu((e) => {
    EventHelper.stop(e.browserEvent, true);
  }));
  store.add(autorun((r2) => {
    const currentDiffs = diffs.read(r2);
    let insertionsColumnCharacters = 2;
    let deletionsColumnCharacters = 2;
    for (const diff4 of currentDiffs) {
      if (!diff4.identical && !diff4.isBusy) {
        insertionsColumnCharacters = Math.max(insertionsColumnCharacters, String(diff4.added).length + 1);
        deletionsColumnCharacters = Math.max(deletionsColumnCharacters, String(diff4.removed).length + 1);
      }
    }
    columnWidths.insertions = insertionsColumnCharacters;
    columnWidths.deletions = deletionsColumnCharacters;
    const itemsShown = Math.min(currentDiffs.length, CHANGES_SUMMARY_MAX_ITEMS_SHOWN);
    const height = itemsShown * CHANGES_SUMMARY_ELEMENT_HEIGHT;
    list2.layout(height);
    listNode.style.height = height + "px";
    list2.splice(0, list2.length, currentDiffs);
  }));
  return store;
}

var ChatCheckpointFileChangesSummaryContentPart = class extends Disposable {
  constructor(content2, context2, hoverService, chatService, editorService, configurationService, instantiationService, chatResponseFileChangesService) {
    super();
    this.content = content2;
    this.hoverService = hoverService;
    this.chatService = chatService;
    this.editorService = editorService;
    this.configurationService = configurationService;
    this.instantiationService = instantiationService;
    this.chatResponseFileChangesService = chatResponseFileChangesService;
    this.diffsBetweenRequests = /* @__PURE__ */ new Map();
    this.fileChangesDiffsObservable = this.computeFileChangesDiffs(content2);
    this.domNode = $(".checkpoint-file-changes-summary.checkpoint-file-changes-compact");
    this.detailsElement = document.createElement("details");
    this.detailsElement.classList.add("checkpoint-file-changes-disclosure");
    // opencode chat-artifacts: 像 Cursor 一样默认展开改动文件列表
    this.detailsElement.open = configurationService.getValue("opencode.chat.fileChangesExpanded") !== false;
    this.domNode.appendChild(this.detailsElement);
    const headerDomNode = this.detailsElement.appendChild(document.createElement("summary"));
    headerDomNode.classList.add("checkpoint-file-changes-summary-header");
    this._register(autorun((r2) => {
      const hasChanges = this.fileChangesDiffsObservable.read(r2).length > 0;
      this.domNode.style.display = hasChanges ? "" : "none";
    }));
    this._register(this.renderHeader(headerDomNode));
    this._register(this.renderFilesList(this.detailsElement));
    this._register(addDisposableListener(headerDomNode, "click", () => {
      this.domNode.dispatchEvent(new CustomEvent(ChatCollapsibleContentPart.userToggleEvent, { bubbles: true }));
    }));
  }
  computeFileChangesDiffs({ requestId, sessionResource }) {
    const fromProvider = this.chatResponseFileChangesService.getChangesForRequest(sessionResource, requestId);
    if (fromProvider) {
      return fromProvider;
    }
    return this.chatService.chatModels.map((models) => Iterable.find(models, (m) => isEqual2(m.sessionResource, sessionResource))).map((model) => model?.editingSession?.getDiffsForFilesInRequest(requestId)).map((diffs, r2) => diffs?.read(r2) || Iterable.empty());
  }
  getCachedEntryDiffBetweenRequests(editSession, uri5, startRequestId, stopRequestId) {
    const key3 = `${uri5}\0${startRequestId}\0${stopRequestId}`;
    let observable = this.diffsBetweenRequests.get(key3);
    if (!observable) {
      observable = editSession.getEntryDiffBetweenRequests(uri5, startRequestId, stopRequestId);
      this.diffsBetweenRequests.set(key3, observable);
    }
    return observable;
  }
  renderHeader(container3) {
    const filesLabel = container3.appendChild($("span.chat-file-changes-label"));
    const counts = container3.appendChild($("span.chat-file-changes-counts", { "aria-hidden": "true" }));
    const addedLabel = counts.appendChild($("span.insertions"));
    const removedLabel = counts.appendChild($("span.deletions"));
    const disposables = new DisposableStore();
    disposables.add(this.renderViewAllFileChangesButton(container3));
    const chevron = container3.appendChild($("span.chat-file-changes-chevron.chat-collapsible-hover-chevron", { "aria-hidden": "true" }));
    chevron.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRightCompact));
    this._register(autorun((r2) => {
      const diffs = this.fileChangesDiffsObservable.read(r2);
      const fileCountLabel = diffs.length === 1 ? localize(11889, null) : localize(11888, null, diffs.length);
      const additions = diffs.reduce((total, diff4) => total + diff4.added, 0);
      const deletions = diffs.reduce((total, diff4) => total + diff4.removed, 0);
      filesLabel.textContent = fileCountLabel;
      addedLabel.textContent = `+${additions}`;
      removedLabel.textContent = `-${deletions}`;
      container3.setAttribute("aria-label", localize(
        11887,
        null,
        fileCountLabel,
        additions,
        deletions
      ));
    }));
    const setExpansionState = () => {
      container3.setAttribute("aria-expanded", String(this.detailsElement.open));
      chevron.classList.toggle("expanded", this.detailsElement.open);
    };
    setExpansionState();
    disposables.add(addDisposableListener(this.detailsElement, "toggle", setExpansionState));
    return toDisposable(() => disposables.dispose());
  }
  renderViewAllFileChangesButton(container3) {
    const button = container3.appendChild(document.createElement("button"));
    button.classList.add("chat-view-changes-icon");
    button.type = "button";
    const hoverDisposable = this.hoverService.setupDelayedHover(button, () => ({
      content: localize2(11890, "View All File Changes")
    }));
    button.classList.add(...ThemeIcon.asClassNameArray(Codicon.diffMultiple));
    button.setAttribute("aria-label", localize(11891, null));
    return combinedDisposable(hoverDisposable, addDisposableListener(button, "click", (e) => {
      const resources = this.fileChangesDiffsObservable.get().map((diff4) => ({
        originalUri: diff4.originalURI,
        modifiedUri: diff4.modifiedURI
      }));
      const source = URI.parse(`multi-diff-editor:${(/* @__PURE__ */ new Date()).getMilliseconds().toString() + Math.random().toString()}`);
      const input = this.instantiationService.createInstance(
        MultiDiffEditorInput,
        source,
        localize(11886, null),
        resources.map((resource) => {
          return new MultiDiffEditorItem(
            resource.originalUri,
            resource.modifiedUri,
            void 0
          );
        }),
        false
      );
      this.editorService.openEditor(input);
      EventHelper.stop(e, true);
    }));
  }
  renderFilesList(container3) {
    return renderChangesSummaryFileList(container3, this.fileChangesDiffsObservable, this.instantiationService, this.editorService, this.configurationService);
  }
  hasSameContent(other, followingContent, element) {
    return other.kind === "changesSummary" && other.requestId === this.content.requestId;
  }
  addDisposable(disposable) {
    this._register(disposable);
  }
};

ChatCheckpointFileChangesSummaryContentPart = __decorateClass([
  __decorateParam(2, IHoverService),
  __decorateParam(3, IChatService),
  __decorateParam(4, IEditorService),
  __decorateParam(5, IConfigurationService),
  __decorateParam(6, IInstantiationService),
  __decorateParam(7, IChatResponseFileChangesService)
], ChatCheckpointFileChangesSummaryContentPart);

var CollapsibleChangesSummaryListPool = class extends Disposable {
  constructor(options3, columnWidths, instantiationService, themeService) {
    super();
    this.options = options3;
    this.columnWidths = columnWidths;
    this.instantiationService = instantiationService;
    this.themeService = themeService;
    this._resourcePool = this._register(new ResourcePool(() => this.listFactory()));
  }
  listFactory() {
    const container3 = $(".chat-summary-list");
    const store = new DisposableStore();
    store.add(createFileIconThemableTreeContainerScope(container3, this.themeService));
    const resourceLabels = store.add(this.instantiationService.createInstance(ResourceLabels, { onDidChangeVisibility: () => Disposable.None }));
    const list2 = store.add(this.instantiationService.createInstance(
      WorkbenchList,
      "ChatListRenderer",
      container3,
      new CollapsibleChangesSummaryListDelegate(),
      [new CollapsibleChangesSummaryListRenderer(resourceLabels, this.options, this.columnWidths)],
      {
        alwaysConsumeMouseWheel: false
      }
    ));
    return {
      list: list2,
      dispose: () => {
        store.dispose();
      }
    };
  }
  get() {
    return this._resourcePool.get().list;
  }
};

CollapsibleChangesSummaryListPool = __decorateClass([
  __decorateParam(2, IInstantiationService),
  __decorateParam(3, IThemeService)
], CollapsibleChangesSummaryListPool);

var CollapsibleChangesSummaryListDelegate = class {
  getHeight(element) {
    return CHANGES_SUMMARY_ELEMENT_HEIGHT;
  }
  getTemplateId(element) {
    return CollapsibleChangesSummaryListRenderer.TEMPLATE_ID;
  }
};

var CollapsibleChangesSummaryListRenderer = class _CollapsibleChangesSummaryListRenderer {
  constructor(labels2, options3, columnWidths) {
    this.labels = labels2;
    this.options = options3;
    this.columnWidths = columnWidths;
    this.templateId = _CollapsibleChangesSummaryListRenderer.TEMPLATE_ID;
  }
  static {
    this.TEMPLATE_ID = "collapsibleChangesSummaryListRenderer";
  }
  static {
    this.CHANGES_SUMMARY_CLASS_NAME = "insertions-and-deletions";
  }
  renderTemplate(container3) {
    const label3 = this.labels.create(container3, { supportHighlights: true, supportIcons: true });
    let actionBar3;
    if (this.options?.getRowActions) {
      container3.classList.add("chat-summary-list-row-with-actions");
      const actionsContainer = container3.appendChild($(".chat-summary-list-actions"));
      actionBar3 = new ActionBar(actionsContainer);
    }
    return {
      label: label3,
      actionBar: actionBar3,
      changesContainer: actionBar3 ? container3 : label3.element,
      dispose: () => {
        label3.dispose();
        actionBar3?.dispose();
      }
    };
  }
  renderElement(data, index2, templateData) {
    const label3 = templateData.label;
    // opencode chat-artifacts: 悬停显示真实文件的完整路径（不是快照 URI）
    const ocOriginal = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(data.modifiedURI) ?? data.modifiedURI;
    label3.setFile(data.modifiedURI, {
      fileKind: 0 /* FILE */,
      title: ocOriginal.scheme === "file" ? ocOriginal.fsPath : ocOriginal.path
    });
    templateData.changesElement?.remove();
    if (!data.identical && !data.isBusy) {
      const changesSummary = templateData.changesContainer.appendChild($(`.${_CollapsibleChangesSummaryListRenderer.CHANGES_SUMMARY_CLASS_NAME}`));
      const added = changesSummary.appendChild($(`.insertions`));
      added.textContent = `+${data.added}`;
      added.style.width = `${this.columnWidths.insertions}ch`;
      const removed = changesSummary.appendChild($(`.deletions`));
      removed.textContent = `-${data.removed}`;
      removed.style.width = `${this.columnWidths.deletions}ch`;
      templateData.changesElement = changesSummary;
    }
    if (templateData.actionBar && this.options?.getRowActions) {
      templateData.actionBar.clear();
      templateData.actionBar.push(this.options.getRowActions(data), { icon: false, label: true });
    }
  }
  disposeTemplate(templateData) {
    templateData.dispose();
  }
};
// opencode chat-artifacts v2: 回复底部两块（参照 WorkBuddy 的产物卡 + Cursor 的「N Files Changed」）。
// 改动：取本轮 apply_patch 工具卡里的文件与增删行数（不依赖编辑会话，后台 / 非本地会话也有）；
// 产物：回复里提到、且确实在本轮时间段内生成或更新的文件（不含文件夹、不含已在改动列表里的文件），比如打包出的 zip。
// hark-artifact-max: 产物卡片不设上限（以前 12、后来 40，超出的直接丢掉）
var OC_ARTIFACT_COLLAPSED = 6;
var OC_CHANGES_COLLAPSED = 4;
var OC_RELATED_COLLAPSED = 6;
var OC_ARTIFACT_IMAGE_EXT = /* @__PURE__ */ new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "avif"]);
var OC_ARTIFACT_TEXT_EXT = /* @__PURE__ */ new Set(["txt", "md", "markdown", "json", "jsonc", "yaml", "yml", "toml", "ini", "cfg", "conf", "log", "csv", "tsv", "xml", "html", "htm", "css", "scss", "less", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "cs", "java", "go", "rs", "c", "h", "cpp", "hpp", "sh", "ps1", "bat", "cmd", "sql", "vue", "svelte", "lua", "rb", "php", "kt", "swift", "dart", "gradle", "env", "gitignore"]);
var OC_ARTIFACT_ARCHIVE_EXT = /* @__PURE__ */ new Set(["zip", "7z", "rar", "tar", "gz", "tgz", "xz", "vsix", "crx"]);
var OC_DELIVERABLE_EXT_RE = /\.(?:html?|pdf|docx?|xlsx?|pptx?|csv|tsv|png|jpe?g|gif|webp|svg|avif|mp4|webm|mov|mp3|wav|ogg|flac|m4a|aac|opus|zip|7z|tar|gz|vsix|exe|apk)$/i;
var OC_ARTIFACT_TRAILING = /[.,;:!?)\]}>'"`，。；：！？、）】》」』…]+$/u;
var OC_ARTIFACT_TIME_SLACK = 2e3;
function ocArtifactExt(name) {
  const i2 = name.lastIndexOf(".");
  return i2 > 0 ? name.slice(i2 + 1).toLowerCase() : "";
}
function ocArtifactBaseName(p) {
  const parts = p.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || p;
}
function ocFormatArtifactSize(bytes) {
  if (typeof bytes !== "number" || !isFinite(bytes)) return "";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = bytes / 1024;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  return `${v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[u]}`;
}
function ocUriKey(uri5) {
  return (uri5.scheme === "file" ? uri5.fsPath.replace(/\\/g, "/") : uri5.toString()).toLowerCase();
}
/** 从回复正文中找候选文件路径：绝对路径，以及代码片段 / 链接里带扩展名的相对路径。是否算产物由时间窗口决定。 */
function ocExtractArtifactCandidates(text) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const add = (raw, absolute) => {
    let p = String(raw ?? "").trim().replace(/^file:\/\/\/?/i, "").replace(/^<|>$/g, "");
    try {
      if (/%[0-9a-f]{2}/i.test(p)) p = decodeURIComponent(p);
    } catch {
    }
    p = p.replace(OC_ARTIFACT_TRAILING, "");
    if (!p || p.length < 3 || p.length > 400 || /^[a-z]+:\/\//i.test(p) && !/^[a-z]:[\\/]/i.test(p)) return;
    if (/[*?<>|]/.test(p)) return;
    if (!ocArtifactExt(ocArtifactBaseName(p))) return;
    const key3 = p.replace(/\\/g, "/").toLowerCase();
    if (seen.has(key3)) return;
    seen.add(key3);
    out.push({ path: p, absolute });
  };
  for (const m of text.matchAll(/`([^`\n]{3,400})`/g)) {
    const s = m[1].trim();
    if (/^[a-z]:[\\/]/i.test(s) || /^\/(?:[^\s/]+\/)*[^\s/]+$/.test(s) && s.split("/").length > 2) add(s, true);
    else if (/^[^\s:]+$/.test(s) && /\.[A-Za-z0-9]{1,8}$/.test(s)) add(s, false);
  }
  for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
    const s = m[1];
    if (/^file:/i.test(s) || /^[a-z]:[\\/]/i.test(s)) add(s, true);
    else if (!/^[a-z][a-z0-9+.-]*:/i.test(s) && !s.startsWith("#")) add(s, false);
  }
  for (const m of text.matchAll(/(?:^|[\s(（「『“"'：:，,])([A-Za-z]:[\\/][^\s`'"<>|*?\r\n，。；：、（）()【】「」『』“”]+)/gu)) {
    add(m[1], true);
  }
  return out;
}
/** 本轮 apply_patch（OpenCode 工具卡 presentationKind = edit）改了哪些文件、各增删多少行。 */
function ocReviveUri(r) {
  if (!r) return void 0;
  if (URI.isUri(r)) return r;
  if (URI.isUri(r.uri)) return r.uri;
  try {
    if (typeof r.scheme === "string") return URI.revive(r);
    if (r.uri && typeof r.uri.scheme === "string") return URI.revive(r.uri);
  } catch {
  }
  return void 0;
}
function ocCollectTurnEdits(element) {
  let parts = [];
  try {
    parts = element.model.entireResponse.value ?? [];
  } catch {
    parts = element.response?.value ?? [];
  }
  const map = /* @__PURE__ */ new Map();
  for (const part of parts) {
    if (part?.kind === "textEditGroup" && part.uri) {
      const u = ocReviveUri(part.uri);
      if (u) {
        const k = ocUriKey(u);
        if (!map.has(k)) {
          let add = 0, rem = 0;
          for (const grp of Array.isArray(part.edits) ? part.edits : []) {
            for (const ed of Array.isArray(grp) ? grp : [grp]) {
              if (!ed) continue;
              if (typeof ed.text === "string" && ed.text.length) add += ed.text.split(/\r?\n/).length;
              if (ed.range && typeof ed.range.startLineNumber === "number" && typeof ed.range.endLineNumber === "number") {
                rem += Math.max(0, ed.range.endLineNumber - ed.range.startLineNumber);
              }
            }
          }
          map.set(k, { uri: u, added: add, removed: rem, isNew: false, deleted: false });
        }
      }
      continue;
    }
    if (part?.kind !== "toolInvocation" && part?.kind !== "toolInvocationSerialized") continue;
    const data = part.toolSpecificData;
    if (!data || data.kind !== "simpleToolInvocation" || data.presentationKind !== "edit" || data.isError === true || !Array.isArray(data.items)) continue;
    for (const item of data.items) {
      const label3 = String(item?.label ?? "").trim();
      if (!label3 || label3.startsWith("\u2026") || label3.startsWith("(")) continue;
      const addNum = typeof item.added === "number" && Number.isFinite(item.added) ? item.added : 0;
      const remNum = typeof item.removed === "number" && Number.isFinite(item.removed) ? item.removed : 0;
      let uri5;
      if (item.resource) {
        uri5 = ocReviveUri(item.resource);
      }
      if (!uri5 && (/^[a-z]:[\\/]/i.test(label3) || label3.startsWith("\\\\") || label3.startsWith("/"))) {
        uri5 = URI.file(label3);
      }
      if (!uri5) continue;
      const key3 = ocUriKey(uri5);
      const action = String(item.description ?? "").toLowerCase();
      const prev = map.get(key3);
      if (prev) {
        prev.added += addNum;
        prev.removed += remNum;
        prev.deleted = /delete/.test(action);
      } else {
        map.set(key3, { uri: uri5, added: addNum, removed: remNum, isNew: /add|creat/.test(action), deleted: /delete/.test(action) });
      }
    }
  }
  return [...map.values()];
}
/** 本轮 present_files（AI 主动交付，工具卡 presentationKind = artifacts）交付了哪些文件。产物只认它。 */
function ocCollectTurnArtifacts(element) {
  let parts = [];
  try {
    parts = element.model.entireResponse.value ?? [];
  } catch {
    parts = element.response?.value ?? [];
  }
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const part of parts) {
    if (part?.kind !== "toolInvocation" && part?.kind !== "toolInvocationSerialized") continue;
    const data = part.toolSpecificData;
    if (!data || data.kind !== "simpleToolInvocation" || data.presentationKind !== "artifacts" || data.isError === true || !Array.isArray(data.items)) continue;
    for (const item of data.items) {
      const label3 = String(item?.label ?? "").trim();
      if (!label3 || label3.startsWith("\u2026")) continue;
      let uri5;
      const res = item.resource;
      if (res) uri5 = ocReviveUri(res);
      if (!uri5 && (/^[a-z]:[\\/]/i.test(label3) || label3.startsWith("\\\\") || label3.startsWith("/"))) uri5 = URI.file(label3);
      if (!uri5) continue;
      const key3 = ocUriKey(uri5);
      if (seen.has(key3)) continue;
      seen.add(key3);
      const customTitle = String(item?.description || item?.title || "").trim();
      out.push({ uri: uri5, ...(customTitle ? { title: customTitle } : {}) });
    }
  }
  // present-files fallback: 模型没调用 present_files 时，本轮新建的交付类文件也显示为产物
  if (!out.length) {
    for (const e of ocCollectTurnEdits(element)) {
      if (!e.isNew || e.deleted) continue;
      const p = String(e.uri?.path ?? "");
      if (/(?:^|\/)(?:tasks|node_modules|\.git)\//i.test(p)) continue;
      if (!OC_DELIVERABLE_EXT_RE.test(p)) continue;
      const key3 = ocUriKey(e.uri);
      if (seen.has(key3)) continue;
      seen.add(key3);
      out.push({ uri: e.uri });
    }
  }
  return out;
}
/** 收集本轮相关文件（读取/检查/搜索命中的文件、引用文件，以及正文中提及的候选文件路径）。 */
function ocCollectTurnRelatedFiles(element) {
  let parts = [];
  try {
    parts = element.model.entireResponse.value ?? [];
  } catch {
    parts = element.response?.value ?? [];
  }
  const uris = [];
  const seen = /* @__PURE__ */ new Set();
  const pushUri = (u) => {
    if (!u || u.scheme !== "file") return;
    const p = String(u.fsPath || u.path || "");
    if (!p || /(?:^|[\\/])(?:\.git|node_modules|opencode\.next|\.build-lock)(?:[\\/]|$)/i.test(p)) return;
    const k = ocUriKey(u);
    if (seen.has(k)) return;
    seen.add(k);
    uris.push(u);
  };
  const refs = Array.isArray(element?.contentReferences) ? element.contentReferences : [];
  for (const ref of refs) {
    const u = ocReviveUri(ref?.reference ?? ref?.uri ?? ref);
    if (u) pushUri(u);
  }
  for (const part of parts) {
    if (part?.kind !== "toolInvocation" && part?.kind !== "toolInvocationSerialized") continue;
    const data = part.toolSpecificData;
    if (!data || data.kind !== "simpleToolInvocation" || data.isError === true || !Array.isArray(data.items)) continue;
    const pk = data.presentationKind;
    if (pk !== "files" && pk !== "lsp" && pk !== "diagnostics" && pk !== "search") continue;
    const toolId = String(part.toolId ?? part.toolName ?? "").toLowerCase();
    if (toolId === "list_directory" || toolId === "host:ls" || toolId === "host:list_dir") continue;
    const isBroadSearch = pk === "search" || toolId === "find_files" || toolId === "glob" || toolId === "host:glob";
    const limit = isBroadSearch ? 6 : 16;
    let count = 0;
    for (const item of data.items) {
      if (String(item?.description ?? "") === "Folder") continue;
      const label3 = String(item?.label ?? "").trim();
      if (!label3 || label3.startsWith("\u2026") || label3.startsWith("(")) continue;
      let u = item?.resource ? ocReviveUri(item.resource) : void 0;
      if (!u && (/^[a-z]:[\\/]/i.test(label3) || label3.startsWith("\\\\") || (label3.startsWith("/") && !label3.startsWith("//")))) {
        u = URI.file(label3);
      }
      if (!u || u.scheme !== "file") continue;
      pushUri(u);
      if (++count >= limit) break;
    }
  }
  const mdChunks = [];
  for (const part of parts) {
    if (part?.kind === "markdownContent" && part.content?.value) {
      mdChunks.push(String(part.content.value));
    }
  }
  const replyText = mdChunks.join("\n");
  const candidates = replyText ? ocExtractArtifactCandidates(replyText).slice(0, 24) : [];
  const turnStartMs = Number(element?.request?.timestamp ?? element?.model?.request?.timestamp ?? 0) || 0;
  return { uris: uris.slice(0, 24), candidates, turnStartMs };
}
/** 本轮联网搜索 / 网页抓取（web_search / fetch_page / MCP 搜索等）引用的网页来源（Cursor 风格底部带图标卡片）。 */
var OC_WEB_SOURCES_COLLAPSED = 6;
function ocNormalizeWebSourceUrl(raw) {
  if (typeof raw !== "string") return "";
  const s = raw.trim().replace(/^<|>$/g, "").replace(/[),.;!?'"\]}]+$/g, "");
  if (!/^https?:\/\//i.test(s)) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(u.hostname)) return "";
    u.hash = "";
    return u.toString();
  } catch {
    return "";
  }
}
function ocCollectTurnWebSources(element) {
  let parts = [];
  try {
    parts = element.model.entireResponse.value ?? [];
  } catch {
    parts = element.response?.value ?? [];
  }
  const out = [];
  const byUrl = /* @__PURE__ */ new Map();
  let hadWebTool = false;
  const addSource = (rawUrl, rawTitle, rawDesc) => {
    const url = ocNormalizeWebSourceUrl(rawUrl);
    if (!url) return;
    let domain = "";
    try { domain = new URL(url).hostname.replace(/^www\./i, ""); } catch {}
    if (!domain) return;
    const title = String(rawTitle ?? "").replace(/\s+/g, " ").trim();
    let snippet = String(rawDesc ?? "").replace(/\s+/g, " ").trim();
    if (snippet === domain) snippet = "";
    else if (snippet.startsWith(domain + " — ")) snippet = snippet.slice((domain + " — ").length).trim();
    else if (snippet.startsWith(domain + " · ")) snippet = snippet.slice((domain + " · ").length).trim();
    const prev = byUrl.get(url);
    if (prev) {
      if ((!prev.title || prev.title === prev.domain) && title && title !== domain) prev.title = title;
      if (!prev.snippet && snippet) prev.snippet = snippet;
      return;
    }
    const entry = { url, domain, title: title || domain, snippet };
    byUrl.set(url, entry);
    out.push(entry);
  };

  for (const part of parts) {
    if (part?.kind !== "toolInvocation" && part?.kind !== "toolInvocationSerialized") continue;
    const toolId = String(part.toolId ?? part.toolName ?? "").toLowerCase();
    const msgTxt = typeof part.invocationMessage === "string" ? part.invocationMessage : String(part.invocationMessage?.value ?? "");
    const isWebTool = /(?:web_?search|webfetch|fetch_?page|image_?search|tavily|brave|exa|searx|duckduckgo|info_collector)/i.test(toolId) || /联网搜索|网页搜索|抓取网页/i.test(msgTxt);
    if (isWebTool) hadWebTool = true;
    const data = part.toolSpecificData;
    if (data?.kind === "simpleToolInvocation" && data.isError !== true) {
      if (Array.isArray(data.items)) {
        for (const item of data.items) {
          const res = item?.resource ? ocReviveUri(item.resource) : void 0;
          if (res && (res.scheme === "http" || res.scheme === "https")) {
            hadWebTool = true;
            addSource(res.toString(), item.label, item.description);
          }
        }
      }
      if (isWebTool && typeof data.output === "string" && data.output) {
        for (const m of data.output.matchAll(/\[([^\]\n]{2,180})\]\((https?:\/\/[^)\s]+)\)/g)) {
          addSource(m[2], m[1], "");
        }
        const lines = data.output.split(/\r?\n/);
        let heading = "";
        for (let i = 0; i < lines.length; i++) {
          const ln = lines[i].trim();
          if (!ln) { heading = ""; continue; }
          const hm = ln.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
          if (hm && !/^https?:\/\//i.test(hm[1]) && !/^(?:URL|Link|链接)\s*[:：]/i.test(hm[1])) heading = hm[1].replace(/\*\*/g, "").trim();
          const um = ln.match(/(?:^(?:URL|Link|链接|地址)\s*[:：]\s*)?(https?:\/\/\S+)/i);
          if (um) {
            const nextLine = (lines[i + 1] || "").trim().replace(/^(?:摘要|简介|Summary|Snippet)\s*[:：]\s*/i, "");
            addSource(um[1], heading, /^https?:\/\//i.test(nextLine) ? "" : nextLine);
          }
        }
      }
    }
  }

  // Enrich titles or pick up cited web links from reply markdown when a web search/fetch tool ran in this turn
  if (hadWebTool) {
    for (const part of parts) {
      if (part?.kind !== "markdownContent") continue;
      const md = String(part.content?.value ?? "");
      for (const m of md.matchAll(/\[([^\]\n]{2,180})\]\((https?:\/\/[^)\s]+)\)/g)) {
        addSource(m[2], m[1], "");
      }
    }
  }
  return out;
}

var OC_RICH_ART_DOCS = /* @__PURE__ */ new WeakSet();
var OC_ART_AUDIO_EXT = /* @__PURE__ */ new Set(["mp3", "wav", "ogg", "oga", "flac", "m4a", "aac", "opus"]);
var OC_ART_VIDEO_EXT = /* @__PURE__ */ new Set(["mp4", "webm", "ogv", "mov", "m4v"]);
var OC_ART_TABLE_EXT = /* @__PURE__ */ new Set(["csv", "tsv"]);
var OC_ART_HTML_EXT = /* @__PURE__ */ new Set(["html", "htm"]);
var OC_ART_LANG_NAMES = {
  ts: "TypeScript", tsx: "TSX", js: "JavaScript", mjs: "ESM JS", cjs: "CommonJS", jsx: "JSX",
  py: "Python", rs: "Rust", go: "Go", java: "Java", c: "C", cpp: "C++", h: "C Header", cs: "C#",
  json: "JSON", jsonc: "JSONC", yaml: "YAML", yml: "YAML", toml: "TOML", sql: "SQL",
  css: "CSS", scss: "SCSS", html: "HTML", sh: "Shell", ps1: "PowerShell", vue: "Vue", svelte: "Svelte"
};

function ocArtBadgeKind(ext) {
  if (OC_ARTIFACT_IMAGE_EXT.has(ext)) return "media";
  if (OC_ART_HTML_EXT.has(ext)) return "web";
  if (OC_ART_TABLE_EXT.has(ext) || ext === "xlsx" || ext === "xls") return "table";
  if (OC_ART_AUDIO_EXT.has(ext) || OC_ART_VIDEO_EXT.has(ext)) return "av";
  if (OC_ARTIFACT_ARCHIVE_EXT.has(ext)) return "zip";
  if (ext === "pdf" || ext === "pptx" || ext === "docx" || ext === "md" || ext === "markdown") return "doc";
  return "code";
}

function installOcRichArtifactStyle(doc) {
  if (!doc || OC_RICH_ART_DOCS.has(doc)) return;
  OC_RICH_ART_DOCS.add(doc);
  const st = doc.createElement("style");
  st.id = "oc-rich-artifacts-v5-style";
  st.textContent = [
    ".oc-turn-files { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }",
    ".oc-turn-files:empty { display: none; }",
    ".oc-chat-changes { border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.28))); border-radius: 8px; padding: 4px 6px 6px; }",
    ".oc-chat-changes-header { display: flex; align-items: center; justify-content: space-between; height: 30px; padding: 0 8px; }",
    ".oc-chat-changes-title { font-size: 13px; color: var(--vscode-descriptionForeground); }",
    ".oc-chat-changes-review { padding: 2px 6px; border: none; border-radius: 4px; background: none; color: var(--vscode-descriptionForeground); font-size: 12.5px; cursor: pointer; }",
    ".oc-chat-changes-review:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 8%, transparent); }",
    ".oc-chat-changes-row, .oc-chat-changes-more { display: flex; align-items: center; gap: 8px; width: 100%; height: 30px; padding: 0 8px; box-sizing: border-box; border-radius: 6px; cursor: pointer; outline: none; }",
    ".oc-chat-changes-row:hover, .oc-chat-changes-row:focus-visible, .oc-chat-changes-more:hover { background: color-mix(in srgb, var(--vscode-foreground) 7%, transparent); }",
    ".oc-chat-changes-name { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; overflow: hidden; }",
    ".oc-chat-changes-row.is-deleted .label-name { text-decoration: line-through; opacity: 0.7; }",
    ".oc-chat-changes-counts { flex: none; display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-variant-numeric: tabular-nums; }",
    ".oc-chat-changes-counts .insertions { text-align: right; color: var(--vscode-chat-linesAddedForeground, var(--vscode-gitDecoration-addedResourceForeground, #3fb950)); }",
    ".oc-chat-changes-counts .deletions { text-align: right; color: var(--vscode-chat-linesRemovedForeground, var(--vscode-gitDecoration-deletedResourceForeground, #f85149)); }",
    ".oc-chat-changes-more { border: none; background: none; color: var(--vscode-descriptionForeground); font-size: 12.5px; text-align: left; }",
    ".oc-chat-artifacts-more { display: inline-flex; align-items: center; gap: 2px; margin-top: 6px; padding: 2px 0; border: none; background: none; color: var(--vscode-descriptionForeground); font-size: 12.5px; cursor: pointer; }",
    ".oc-chat-artifacts-more:hover { color: var(--vscode-foreground); }",
    ".oc-turn-files .oc-chat-artifacts-list { display: flex !important; flex-wrap: wrap !important; gap: 10px !important; align-items: flex-start !important; margin: 4px 0 !important; }",
    /* ---- Frameless Pure Image & Video (No outer border, hover-only top-left ellipsis metadata + top-right glass actions) ---- */
    ".oc-turn-files .oc-art-frameless-media { position: relative !important; display: inline-flex !important; flex-direction: column !important; width: fit-content !important; max-width: min(100%, 540px) !important; min-width: 140px !important; border-radius: 10px !important; overflow: hidden !important; border: none !important; padding: 0 !important; margin: 0 !important; background: transparent !important; box-shadow: 0 4px 18px rgba(0,0,0,0.22) !important; cursor: zoom-in !important; line-height: 0 !important; outline: none !important; transition: box-shadow 140ms ease !important; }",
    ".oc-turn-files .oc-art-frameless-media:hover { box-shadow: 0 8px 26px rgba(0,0,0,0.34) !important; }",
    ".oc-art-pure-img { display: block !important; max-width: 100% !important; max-height: 340px !important; width: auto !important; height: auto !important; border-radius: 10px !important; object-fit: contain !important; user-select: none !important; }",
    ".oc-art-pure-video { display: block !important; max-width: 100% !important; max-height: 320px !important; width: auto !important; height: auto !important; border-radius: 10px !important; background: #0b0b0e !important; object-fit: contain !important; }",
    ".oc-media-play-badge { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 42px; height: 42px; border-radius: 50%; background: rgba(15,15,20,0.68); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: #fff; border: 1px solid rgba(255,255,255,0.26); display: flex; align-items: center; justify-content: center; font-size: 14px; pointer-events: none; transition: transform 130ms ease, background 130ms ease; line-height: 1; }",
    ".oc-art-frameless-media:hover .oc-media-play-badge { transform: translate(-50%, -50%) scale(1.07); background: rgba(59,130,246,0.85); border-color: transparent; }",
    ".oc-media-hover-top { position: absolute; left: 0; right: 0; top: 0; z-index: 3; display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 8px 9px 22px 11px; background: linear-gradient(180deg, rgba(10,10,14,0.84) 0%, rgba(10,10,14,0.46) 58%, rgba(10,10,14,0) 100%); opacity: 0; transform: translateY(-3px); transition: opacity 140ms ease, transform 140ms ease; pointer-events: none; line-height: 1.32; }",
    ".oc-art-frameless-media:hover .oc-media-hover-top, .oc-art-frameless-media:focus-visible .oc-media-hover-top { opacity: 1; transform: translateY(0); }",
    ".oc-media-hover-info { flex: 1 1 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 1.5px; pointer-events: none; }",
    ".oc-media-hover-name { font-size: 12px; font-weight: 600; color: #f8fafc; text-shadow: 0 1px 3px rgba(0,0,0,0.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".oc-media-hover-meta { font-size: 10.5px; color: rgba(226,232,240,0.9); text-shadow: 0 1px 2px rgba(0,0,0,0.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }",
    ".oc-media-hover-actions { flex: none; display: inline-flex; align-items: center; gap: 4px; pointer-events: auto; }",
    ".oc-media-glass-btn { width: 25px; height: 25px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2); background: rgba(18,18,24,0.68); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: #f8fafc !important; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font-size: 12.5px; transition: background 120ms ease, border-color 120ms ease; }",
    ".oc-media-glass-btn:hover { background: rgba(59,130,246,0.88); border-color: rgba(255,255,255,0.35); color: #fff !important; }",
    /* ---- Modern Structured Cards (Code, Table, Doc, Audio, Zip, Compact File) ---- */
    ".oc-turn-files .oc-chat-artifact.oc-rich-card { display: flex !important; flex-direction: column !important; width: min(100%, 440px) !important; flex: 1 1 300px !important; max-width: 560px !important; padding: 0 !important; margin: 0 !important; border-radius: 10px !important; overflow: hidden !important; border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.25)) 78%, transparent) !important; background: color-mix(in srgb, var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1c1c20)) 92%, transparent) !important; box-shadow: 0 2px 10px rgba(0,0,0,0.14) !important; cursor: pointer !important; transition: border-color 130ms ease, box-shadow 130ms ease, background 130ms ease !important; }",
    ".oc-turn-files .oc-chat-artifact.oc-rich-card.is-compact-pill { flex: 0 1 320px !important; width: auto !important; min-width: 220px !important; max-width: 420px !important; border-radius: 9px !important; }",
    ".oc-turn-files .oc-chat-artifact.oc-rich-card:hover { border-color: color-mix(in srgb, var(--vscode-focusBorder, #3b82f6) 62%, transparent) !important; box-shadow: 0 6px 18px rgba(0,0,0,0.24) !important; }",
    ".oc-rich-card-head { position: relative; display: flex; align-items: center; gap: 8px; padding: 7px 10px; min-height: 34px; border-bottom: 1px solid rgba(128,128,128,0.12); background: color-mix(in srgb, var(--vscode-sideBar-background, #18181b) 48%, transparent); }",
    ".oc-rich-card.no-body .oc-rich-card-head { border-bottom: none; padding: 8px 11px; min-height: 38px; }",
    ".oc-rich-ext-badge { flex: none; font-size: 9.5px; font-weight: 700; letter-spacing: 0.4px; padding: 2px 5.5px; border-radius: 4.5px; text-transform: uppercase; line-height: 1.25; }",
    ".oc-rich-ext-badge.kind-media { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }",
    ".oc-rich-ext-badge.kind-web { background: rgba(251, 146, 60, 0.16); color: #fb923c; }",
    ".oc-rich-ext-badge.kind-table { background: rgba(52, 211, 153, 0.15); color: #34d399; }",
    ".oc-rich-ext-badge.kind-av { background: rgba(167, 139, 250, 0.17); color: #a78bfa; }",
    ".oc-rich-ext-badge.kind-zip { background: rgba(251, 191, 36, 0.15); color: #fbbf24; }",
    ".oc-rich-ext-badge.kind-doc { background: rgba(244, 114, 182, 0.15); color: #f472b6; }",
    ".oc-rich-ext-badge.kind-code { background: rgba(96, 165, 250, 0.15); color: #60a5fa; }",
    ".oc-rich-titles { flex: 1 1 0; min-width: 0; display: flex; align-items: baseline; gap: 7px; overflow: hidden; }",
    ".oc-rich-card.no-body .oc-rich-titles { flex-direction: column; align-items: stretch; gap: 1px; }",
    ".oc-rich-title-main { font-size: 12px; font-weight: 600; color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 0 1 auto; }",
    ".oc-rich-title-sub { font-size: 11px; color: var(--vscode-descriptionForeground); opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; flex: 1 1 auto; min-width: 0; }",
    ".oc-rich-actions { flex: none; display: inline-flex; align-items: center; gap: 2px; opacity: 0; pointer-events: none; transition: opacity 120ms ease; margin-left: auto; }",
    ".oc-rich-card:hover .oc-rich-actions, .oc-rich-card:focus-within .oc-rich-actions { opacity: 1; pointer-events: auto; }",
    ".oc-rich-act-btn { width: 23px; height: 23px; border: none; border-radius: 5px; background: transparent; color: var(--vscode-descriptionForeground); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; transition: background 100ms ease, color 100ms ease; }",
    ".oc-rich-act-btn:hover { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.24)); color: var(--vscode-foreground); }",
    ".oc-rich-table-wrap { overflow: hidden; max-height: 146px; position: relative; }",
    ".oc-rich-mini-table { width: 100%; border-collapse: collapse; font-size: 11px; font-variant-numeric: tabular-nums; }",
    ".oc-rich-mini-table th { text-align: left; padding: 4.5px 9px; font-weight: 600; color: var(--vscode-foreground); background: rgba(128,128,128,0.09); border-bottom: 1px solid rgba(128,128,128,0.16); white-space: nowrap; max-width: 120px; overflow: hidden; text-overflow: ellipsis; }",
    ".oc-rich-mini-table td { padding: 3.5px 9px; color: var(--vscode-descriptionForeground); border-bottom: 1px solid rgba(128,128,128,0.07); white-space: nowrap; max-width: 120px; overflow: hidden; text-overflow: ellipsis; }",
    ".oc-rich-mini-table tr:nth-child(even) td { background: rgba(128,128,128,0.03); }",
    ".oc-rich-doc-excerpt { padding: 9px 12px 11px; display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; line-height: 1.5; color: var(--vscode-descriptionForeground); max-height: 132px; overflow: hidden; position: relative; }",
    ".oc-rich-doc-h { font-size: 12.5px; font-weight: 600; color: var(--vscode-foreground); padding-left: 7px; border-left: 2.5px solid #f472b6; margin-bottom: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-rich-doc-line { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-rich-code-box { position: relative; display: grid; grid-template-columns: auto 1fr; margin: 0; padding: 7px 0; font-family: var(--vscode-editor-font-family, Consolas, monospace); font-size: 11px; line-height: 1.5; background: color-mix(in srgb, var(--vscode-editor-background, #141519) 92%, #000 8%); max-height: 146px; overflow: hidden; }",
    ".oc-rich-code-gutter { padding: 0 8px 0 10px; text-align: right; color: rgba(140,148,160,0.48); user-select: none; border-right: 1px solid rgba(128,128,128,0.12); white-space: pre; }",
    ".oc-rich-code-pre { margin: 0; padding: 0 10px; white-space: pre; overflow: hidden; color: var(--vscode-editor-foreground, #d4d4d8); }",
    ".oc-rich-code-pre .oc-hl-kw { color: #c084fc; }",
    ".oc-rich-code-pre .oc-hl-str { color: #86efac; }",
    ".oc-rich-code-pre .oc-hl-cmt { color: #6b7280; font-style: italic; }",
    ".oc-rich-code-pre .oc-hl-num { color: #38bdf8; }",
    ".oc-rich-fade { position: absolute; left: 0; right: 0; bottom: 0; height: 24px; background: linear-gradient(180deg, transparent, var(--vscode-editorWidget-background, #1c1c20)); pointer-events: none; }",
    ".oc-rich-audio-bar { display: flex; align-items: center; gap: 10px; padding: 8px 11px 9px; }",
    ".oc-rich-play-btn { flex: none; width: 28px; height: 28px; border-radius: 50%; border: none; background: var(--vscode-focusBorder, #3b82f6); color: #fff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; font-size: 11.5px; box-shadow: 0 2px 6px rgba(59,130,246,0.35); }",
    ".oc-rich-wave { flex: 1 1 auto; display: flex; align-items: center; gap: 2px; height: 22px; cursor: pointer; }",
    ".oc-rich-wave-bar { flex: 1; border-radius: 2px; background: rgba(128,128,128,0.3); transition: background-color 100ms ease; }",
    ".oc-rich-wave-bar.played { background: var(--vscode-focusBorder, #38bdf8); }",
    ".oc-rich-audio-time { flex: none; font-size: 11px; font-variant-numeric: tabular-nums; color: var(--vscode-descriptionForeground); }",
    ".oc-rich-zip-list { padding: 6px 11px 8px; display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--vscode-descriptionForeground); }",
    ".oc-rich-zip-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }",
    ".oc-rich-zip-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }",
    ".oc-rich-zip-sz { flex: none; font-size: 10.5px; opacity: 0.72; font-variant-numeric: tabular-nums; }",
    /* ---- Horizontal Row-by-Row Web Sources ---- */
    ".oc-chat-web-sources { margin: 4px 0 2px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.24)) 80%, transparent); background: color-mix(in srgb, var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1b1b20)) 75%, transparent); overflow: hidden; }",
    ".oc-web-sources-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6.5px 11px; cursor: pointer; user-select: none; transition: background 120ms ease; }",
    ".oc-web-sources-bar:hover { background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,0.12)) 75%, transparent); }",
    ".oc-web-sources-bar-left { display: flex; align-items: center; gap: 8px; min-width: 0; }",
    ".oc-web-favicon-stack { display: inline-flex; align-items: center; padding-left: 2px; }",
    ".oc-web-favicon-chip { width: 17px; height: 17px; border-radius: 50%; background: var(--vscode-editor-background, #18181b); border: 1.5px solid var(--vscode-editorWidget-background, #202024); display: inline-flex; align-items: center; justify-content: center; overflow: hidden; margin-left: -4px; flex: none; box-shadow: 0 1px 3px rgba(0,0,0,0.22); font-size: 9px; font-weight: 700; color: var(--vscode-descriptionForeground); }",
    ".oc-web-favicon-chip:first-child { margin-left: 0; }",
    ".oc-web-favicon-chip img { width: 12px; height: 12px; border-radius: 2px; object-fit: contain; display: block; }",
    ".oc-web-sources-label { font-size: 12px; font-weight: 600; color: var(--vscode-foreground); }",
    ".oc-web-sources-count { font-size: 11px; padding: 0.5px 6px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-badge-background, rgba(128,128,128,0.2)) 55%, transparent); color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
    ".oc-web-sources-chevron { font-size: 12px; color: var(--vscode-descriptionForeground); opacity: 0.8; }",
    ".oc-web-sources-list { display: flex; flex-direction: column; gap: 3px; padding: 4px 10px 8px; border-top: 1px solid rgba(128,128,128,0.1); background: color-mix(in srgb, var(--vscode-editor-background, #151519) 62%, transparent); }",
    ".oc-web-source-row { display: flex; align-items: center; gap: 9px; padding: 5px 8px; border-radius: 6px; text-decoration: none !important; color: inherit !important; background: rgba(128,128,128,0.035); border: 1px solid rgba(128,128,128,0.06); transition: background 110ms ease, border-color 110ms ease; cursor: pointer; min-width: 0; }",
    ".oc-web-source-row:hover { background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,0.14)) 85%, transparent); border-color: color-mix(in srgb, var(--vscode-focusBorder, #3b82f6) 50%, transparent); }",
    ".oc-web-source-icon { width: 16px; height: 16px; border-radius: 3.5px; display: inline-flex; align-items: center; justify-content: center; overflow: hidden; flex: none; background: rgba(128,128,128,0.12); font-size: 9.5px; font-weight: 700; color: var(--vscode-descriptionForeground); }",
    ".oc-web-source-icon img { width: 14px; height: 14px; border-radius: 2.5px; object-fit: contain; display: block; }",
    ".oc-web-source-texts { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 1px; }",
    ".oc-web-source-title { font-size: 12px; font-weight: 500; line-height: 1.32; color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-web-source-sub { font-size: 11px; line-height: 1.3; color: var(--vscode-descriptionForeground); opacity: 0.88; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-web-source-idx { flex: none; font-size: 10.5px; color: var(--vscode-descriptionForeground); opacity: 0.6; font-variant-numeric: tabular-nums; padding-left: 4px; }",
    ".oc-web-sources-more { display: flex; align-items: center; justify-content: center; gap: 4px; width: calc(100% - 20px); margin: 0 10px 8px; padding: 4px 8px; border-radius: 6px; border: 1px dashed color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.3)) 75%, transparent); background: transparent; color: var(--vscode-descriptionForeground); font-size: 11.5px; cursor: pointer; }",
    ".oc-web-sources-more:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,0.12)) 70%, transparent); }",
    /* ---- Related Files Bar & Pills (preserved from 8c81) ---- */
    ".oc-chat-related { border-radius: 8px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.26))); background: color-mix(in srgb, var(--vscode-editorWidget-background, var(--vscode-sideBar-background, #1e1e22)) 62%, transparent); overflow: hidden; }",
    ".oc-related-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 30px; padding: 0 10px; cursor: pointer; user-select: none; }",
    ".oc-related-bar:hover { background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    ".oc-related-bar-left { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--vscode-descriptionForeground); font-size: 12.5px; }",
    ".oc-related-bar-icon.codicon { font-size: 13px !important; opacity: 0.85; }",
    ".oc-related-count { font-size: 11px; padding: 0 6px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-badge-background, rgba(128,128,128,0.22)) 50%, transparent); color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
    ".oc-related-pills { display: flex; flex-wrap: wrap; gap: 6px; padding: 2px 10px 9px; }",
    ".oc-related-pill { display: inline-flex; align-items: center; gap: 5px; max-width: 280px; height: 25px; padding: 0 8px 0 6px; border-radius: 6px; border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.25)) 75%, transparent); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 72%, transparent); cursor: pointer; outline: none; transition: border-color 120ms ease, background 120ms ease; }",
    ".oc-related-pill:hover, .oc-related-pill:focus-visible { border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 65%, transparent); background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,0.14)) 82%, transparent); }",
    ".oc-related-pill-label { display: inline-flex; align-items: center; min-width: 0; overflow: hidden; font-size: 12px; }",
    ".oc-related-pill-dir { flex: none; font-size: 10.5px; color: var(--vscode-descriptionForeground); opacity: 0.72; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-related-more { display: inline-flex; align-items: center; height: 25px; padding: 0 8px; border-radius: 6px; border: 1px dashed color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.3)) 75%, transparent); background: transparent; color: var(--vscode-descriptionForeground); font-size: 11.5px; cursor: pointer; }",
    ".oc-related-more:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    ".interactive-session .opencode-chat-activity.kind-artifacts:not(.state-error) { display: none; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
}

var ChatOcArtifactsContentPart = class extends Disposable {
  constructor(content2, context2, fileService, editorService, commandService, hoverService, workspaceContextService, instantiationService, themeService, chatService, openerService) {
    super();
    this.content = content2;
    this.fileService = fileService;
    this.editorService = editorService;
    this.commandService = commandService;
    this.hoverService = hoverService;
    this.workspaceContextService = workspaceContextService;
    this.instantiationService = instantiationService;
    this.chatService = chatService;
    this.openerService = openerService;
    this._artifactsExpanded = false;
    this._changesExpanded = false;
    this._webSourcesCollapsed = false;
    this._webSourcesShowAll = false;
    this._relatedCollapsed = false;
    this._relatedExpanded = false;
    this._artifacts = [];
    this._relatedFiles = [];
    this._edits = Array.isArray(content2.edits) ? content2.edits : [];
    this._presented = Array.isArray(content2.artifacts) ? content2.artifacts : [];
    this._webSources = Array.isArray(content2.webSources) ? content2.webSources : [];
    this._relatedUris = Array.isArray(content2.relatedUris) ? content2.relatedUris : [];
    this._candidates = Array.isArray(content2.candidates) ? content2.candidates : [];
    this._turnStartMs = typeof content2.turnStartMs === "number" ? content2.turnStartMs : 0;
    this._objectUrls = [];
    this._activeAudios = [];
    this.domNode = $(".oc-turn-files");
    installOcRichArtifactStyle(this.domNode.ownerDocument);
    this._webSourcesNode = this.domNode.appendChild($(".oc-chat-web-sources"));
    this._artifactsNode = this.domNode.appendChild($(".oc-chat-artifacts"));
    this._changesNode = this.domNode.appendChild($(".oc-chat-changes"));
    this._relatedNode = this.domNode.appendChild($(".oc-chat-related"));
    this._register(createFileIconThemableTreeContainerScope(this.domNode, themeService));
    this._labels = this._register(instantiationService.createInstance(ResourceLabels, { onDidChangeVisibility: () => Disposable.None }));
    this._register(toDisposable(() => {
      for (const a of this._activeAudios) { try { a.pause(); a.src = ""; } catch {} }
      for (const url of this._objectUrls) { try { URL.revokeObjectURL(url); } catch {} }
    }));
    this._renderWebSources();
    this._renderChanges();
    this._renderArtifacts();
    this._renderRelatedFiles();
    this._syncWrapperVisibility();
    void this._resolveAllFiles();
  }
  _syncWrapperVisibility() {
    const hasAny = this._webSources.length > 0 || this._artifacts.length > 0 || this._edits.length > 0 || this._relatedFiles.length > 0;
    this.domNode.style.display = hasAny ? "" : "none";
  }
  _candidateToUris(cand) {
    if (!cand || typeof cand.path !== "string") return [];
    const raw = cand.path.trim();
    if (!raw) return [];
    if (cand.absolute || /^[a-z]:[\\/]/i.test(raw) || raw.startsWith("\\\\") || (raw.startsWith("/") && !raw.startsWith("//"))) {
      return [URI.file(raw)];
    }
    const out = [];
    const folders = this.workspaceContextService?.getWorkspace?.()?.folders ?? [];
    const segs = raw.replace(/\\/g, "/").replace(/^\.\//, "").split("/").filter(Boolean);
    if (!segs.length) return out;
    for (const f of folders) {
      if (!f?.uri) continue;
      out.push(URI.joinPath(f.uri, ...segs));
      const base = ocArtifactBaseName(f.uri.fsPath || f.uri.path || "");
      if (segs.length > 1 && base && segs[0].toLowerCase() === base.toLowerCase()) {
        out.push(URI.joinPath(f.uri, ...segs.slice(1)));
      }
    }
    return out;
  }
  _attachFaviconWithFallback(container, doc, domain) {
    const fallbackLetter = () => {
      const ch = (domain || "W").replace(/^[^a-zA-Z0-9]+/, "")[0] || "W";
      container.textContent = ch.toUpperCase();
    };
    if (!domain) {
      fallbackLetter();
      return;
    }
    const img = doc.createElement("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    let triedBackup = false;
    img.onerror = () => {
      if (!triedBackup) {
        triedBackup = true;
        img.src = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`;
        return;
      }
      img.remove();
      fallbackLetter();
    };
    img.src = `https://${domain}/favicon.ico`;
    container.appendChild(img);
  }
  _renderWebSources() {
    const node = this._webSourcesNode;
    clearNode(node);
    const sources = this._webSources;
    node.style.display = sources.length ? "" : "none";
    if (!sources.length) return;
    const doc = this.domNode.ownerDocument;
    installOcRichArtifactStyle(doc);

    const bar = node.appendChild($(".oc-web-sources-bar"));
    const left = bar.appendChild($(".oc-web-sources-bar-left"));
    const stack = left.appendChild($(".oc-web-favicon-stack"));
    const uniqueDomains = [];
    for (const s of sources) {
      if (s.domain && !uniqueDomains.includes(s.domain)) uniqueDomains.push(s.domain);
      if (uniqueDomains.length >= 5) break;
    }
    for (const dom of uniqueDomains) {
      const chip = stack.appendChild($("span.oc-web-favicon-chip"));
      this._attachFaviconWithFallback(chip, doc, dom);
    }
    left.appendChild($("span.oc-web-sources-label")).textContent = "搜索来源";
    left.appendChild($("span.oc-web-sources-count")).textContent = `${sources.length} 个网页`;
    const chev = bar.appendChild($("span.oc-web-sources-chevron"));
    chev.classList.add(...ThemeIcon.asClassNameArray(this._webSourcesCollapsed ? Codicon.chevronRight : Codicon.chevronDown));
    this._register(addDisposableListener(bar, "click", (e) => {
      EventHelper.stop(e, true);
      this._webSourcesCollapsed = !this._webSourcesCollapsed;
      this._renderWebSources();
    }));

    if (this._webSourcesCollapsed) return;

    const listWrap = node.appendChild($(".oc-web-sources-list"));
    const shown = this._webSourcesShowAll ? sources : sources.slice(0, OC_WEB_SOURCES_COLLAPSED);
    shown.forEach((src, idx) => {
      const row = listWrap.appendChild($("a.oc-web-source-row"));
      row.href = src.url;
      row.tabIndex = 0;
      const iconBox = row.appendChild($("span.oc-web-source-icon"));
      this._attachFaviconWithFallback(iconBox, doc, src.domain);

      const texts = row.appendChild($(".oc-web-source-texts"));
      texts.appendChild($("span.oc-web-source-title")).textContent = src.title || src.domain;
      texts.appendChild($("span.oc-web-source-sub")).textContent = src.snippet ? `${src.domain} — ${src.snippet}` : src.domain;

      row.appendChild($("span.oc-web-source-idx")).textContent = `#${idx + 1}`;

      const hoverTip = [src.title, src.snippet, src.url].filter(Boolean).join("\n\n");
      this._register(this.hoverService.setupDelayedHover(row, () => ({ content: hoverTip })));
      const openLink = (e) => {
        EventHelper.stop(e, true);
        const uri = URI.parse(src.url);
        if (this.openerService) {
          void this.openerService.open(uri, { fromUserGesture: true });
        } else {
          void this.commandService.executeCommand("vscode.open", uri);
        }
      };
      this._register(addDisposableListener(row, "click", openLink));
      this._register(addDisposableListener(row, "auxclick", (e) => { if (e.button === 1) openLink(e); }));
    });

    if (sources.length > OC_WEB_SOURCES_COLLAPSED) {
      const moreBtn = node.appendChild($("button.oc-web-sources-more"));
      moreBtn.type = "button";
      moreBtn.textContent = this._webSourcesShowAll ? "收起多余来源" : `展开全部 ${sources.length} 个网页来源`;
      this._register(addDisposableListener(moreBtn, "click", (e) => {
        EventHelper.stop(e, true);
        this._webSourcesShowAll = !this._webSourcesShowAll;
        this._renderWebSources();
      }));
    }
  }
  async _resolveAllFiles() {
    const presented = this._presented;
    const found = [];
    const seenArt = /* @__PURE__ */ new Set();
    for (const a of presented) {
      if (this._store.isDisposed) break;
      let stat;
      try {
        stat = await this.fileService.stat(a.uri);
      } catch {
        continue;
      }
      if (stat.isDirectory) continue;
      seenArt.add(ocUriKey(stat.resource));
      found.push({ uri: stat.resource, size: stat.size, name: ocArtifactBaseName(stat.resource.fsPath), title: a.title || "" });
    }
    if (!found.length && this._turnStartMs > 0 && this._candidates.length) {
      for (const cand of this._candidates) {
        if (this._store.isDisposed) break;
        if (!OC_DELIVERABLE_EXT_RE.test(cand.path)) continue;
        for (const u of this._candidateToUris(cand)) {
          if (seenArt.has(ocUriKey(u))) break;
          try {
            const stat = await this.fileService.stat(u);
            const mtime = Number(stat.mtime ?? stat.ctime ?? 0);
            if (!stat.isDirectory && mtime >= this._turnStartMs - OC_ARTIFACT_TIME_SLACK) {
              seenArt.add(ocUriKey(stat.resource));
              found.push({ uri: stat.resource, size: stat.size, name: ocArtifactBaseName(stat.resource.fsPath), title: "" });
              break;
            }
          } catch {}
        }
      }
    }
    if (this._store.isDisposed) return;
    if (found.length) {
      this._artifacts = found;
      this._renderArtifacts();
    }
    const excluded = /* @__PURE__ */ new Set([
      ...this._edits.map((e) => ocUriKey(e.uri)),
      ...this._artifacts.map((a) => ocUriKey(a.uri))
    ]);
    const relatedFound = [];
    const tryAddRelated = async (u) => {
      if (!u || u.scheme !== "file" || relatedFound.length >= 20) return false;
      const k = ocUriKey(u);
      if (excluded.has(k)) return false;
      try {
        const stat = await this.fileService.stat(u);
        if (stat.isDirectory) return false;
        const rk = ocUriKey(stat.resource);
        if (excluded.has(rk)) return false;
        excluded.add(rk);
        const fsP = String(stat.resource.fsPath || "");
        const segs = fsP.replace(/\\/g, "/").split("/").filter(Boolean);
        const parentDir = segs.length >= 2 ? segs[segs.length - 2] : "";
        relatedFound.push({ uri: stat.resource, name: ocArtifactBaseName(fsP), parentDir });
        return true;
      } catch {
        return false;
      }
    };
    for (const u of this._relatedUris) {
      if (this._store.isDisposed || relatedFound.length >= 20) break;
      await tryAddRelated(u);
    }
    for (const cand of this._candidates) {
      if (this._store.isDisposed || relatedFound.length >= 20) break;
      for (const u of this._candidateToUris(cand)) {
        if (await tryAddRelated(u)) break;
      }
    }
    if (this._store.isDisposed) return;
    this._relatedFiles = relatedFound;
    this._renderRelatedFiles();
    this._syncWrapperVisibility();
  }
  _renderArtifacts() {
    const node = this._artifactsNode;
    clearNode(node);
    installOcRichArtifactStyle(this.domNode.ownerDocument);
    const items = this._artifacts;
    node.style.display = items.length ? "" : "none";
    if (!items.length) return;
    const list2 = node.appendChild($(".oc-chat-artifacts-list"));
    list2.classList.toggle("is-single", items.length === 1);
    const shown = this._artifactsExpanded ? items : items.slice(0, OC_ARTIFACT_COLLAPSED);
    shown.forEach((item, index2) => this._renderArtifactCard(list2, item, index2));
    if (items.length > OC_ARTIFACT_COLLAPSED) {
      const toggle = node.appendChild($("button.oc-chat-artifacts-more"));
      toggle.type = "button";
      toggle.appendChild($("span")).textContent = this._artifactsExpanded ? "收起产物" : `查看全部 ${items.length} 个交付文件`;
      const chevron = toggle.appendChild($("span.oc-chat-artifacts-more-chevron"));
      chevron.classList.add(...ThemeIcon.asClassNameArray(this._artifactsExpanded ? Codicon.chevronUp : Codicon.chevronRight));
      this._register(addDisposableListener(toggle, "click", (e) => {
        EventHelper.stop(e, true);
        this._artifactsExpanded = !this._artifactsExpanded;
        this._renderArtifacts();
      }));
    }
  }
  _bindCardOpenHandlers(el, openPreviewWithPlaylist, openInEditorOrOs) {
    this._register(addDisposableListener(el, "click", (ev) => {
      if (ocFpIsPlainOpen(ev)) { EventHelper.stop(ev, true); openPreviewWithPlaylist(); return; }
      openInEditorOrOs();
    }));
    this._register(addDisposableListener(el, "mousedown", (ev) => { if (ev.button === 1) ev.preventDefault(); }));
    this._register(addDisposableListener(el, "auxclick", (ev) => {
      if (ev.button !== 1) return;
      ev.preventDefault(); ev.stopPropagation(); openInEditorOrOs();
    }));
    this._register(addDisposableListener(el, "keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { EventHelper.stop(e, true); openPreviewWithPlaylist(); }
    }));
  }
  _renderArtifactCard(list2, item, index2) {
    const doc = list2.ownerDocument;
    const ext = ocArtifactExt(item.name);
    const isImage = OC_ARTIFACT_IMAGE_EXT.has(ext);
    const isHtml = OC_ART_HTML_EXT.has(ext);
    const isTable = OC_ART_TABLE_EXT.has(ext);
    const isAudio = OC_ART_AUDIO_EXT.has(ext);
    const isVideo = OC_ART_VIDEO_EXT.has(ext);
    const isZip = ext === "zip" || ext === "vsix" || ext === "jar";
    const isDoc = ext === "md" || ext === "markdown" || ext === "mdx";
    const isText = OC_ARTIFACT_TEXT_EXT.has(ext);
    const badgeKind = ocArtBadgeKind(ext);
    const sizeLabel = ocFormatArtifactSize(item.size);

    const openInEditorOrOs = () => {
      if (!isImage && !isText && ext !== "pdf") {
        void this.commandService.executeCommand("revealFileInOS", item.uri);
      } else {
        void this.editorService.openEditor({ resource: item.uri, options: { preserveFocus: false } });
      }
    };
    const openPreviewWithPlaylist = () => {
      const allUris = this._artifacts.map((a) => a.uri);
      if (ocCanPreviewFile(item.uri) && ocPreviewFile(item.uri, allUris)) return;
      openInEditorOrOs();
    };

    // ---- 1. Frameless Pure Image / Video Presentation (Hover-only top-left ellipsis metadata + top-right glass buttons) ----
    if ((isImage && item.size <= 30 * 1024 * 1024) || (isVideo && item.size <= 80 * 1024 * 1024)) {
      const wrap = list2.appendChild($("div.oc-art-frameless-media"));
      wrap.tabIndex = 0;
      wrap.setAttribute("role", "button");
      wrap.setAttribute("aria-label", item.title || item.name);

      const hoverTop = wrap.appendChild($(".oc-media-hover-top"));
      const infoBox = hoverTop.appendChild($(".oc-media-hover-info"));
      const nameEl = infoBox.appendChild($(".oc-media-hover-name"));
      nameEl.textContent = item.title || item.name;
      const metaEl = infoBox.appendChild($(".oc-media-hover-meta"));
      const setMediaMeta = (parts) => {
        metaEl.textContent = parts.filter(Boolean).join(" · ");
      };
      setMediaMeta([(ext || "IMG").toUpperCase(), sizeLabel]);

      const actBox = hoverTop.appendChild($(".oc-media-hover-actions"));
      const mkGlassBtn = (codicon, tip, fn) => {
        const b = actBox.appendChild($("button.oc-media-glass-btn"));
        b.type = "button";
        b.classList.add(...ThemeIcon.asClassNameArray(codicon));
        b.setAttribute("aria-label", tip);
        this._register(this.hoverService.setupDelayedHover(b, () => ({ content: tip })));
        this._register(addDisposableListener(b, "click", (e) => { EventHelper.stop(e, true); fn(); }));
        return b;
      };
      mkGlassBtn(Codicon.copy, "复制文件路径", () => { void navigator.clipboard?.writeText(item.uri.fsPath); });
      mkGlassBtn(Codicon.folderOpened, "在资源管理器中显示", () => { void this.commandService.executeCommand("revealFileInOS", item.uri); });
      mkGlassBtn(Codicon.goToFile, "在编辑器中打开", () => openInEditorOrOs());

      const fullTip = () => [item.title && item.title !== item.name ? `${item.title} (${item.name})` : item.name, metaEl.textContent, item.uri.fsPath].filter(Boolean).join("\n");
      this._register(this.hoverService.setupDelayedHover(wrap, () => ({ content: fullTip() })));

      if (isImage) {
        this.fileService.readFile(item.uri).then((data) => {
          if (this._store.isDisposed) return;
          const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : `image/${ext}`;
          const url = URL.createObjectURL(new Blob([data.value.buffer], { type: mime }));
          this._objectUrls.push(url);
          const img = doc.createElement("img");
          img.className = "oc-art-pure-img";
          img.alt = item.name;
          img.onload = () => {
            if (img.naturalWidth && img.naturalHeight) {
              const ramBytes = img.naturalWidth * img.naturalHeight * 4;
              setMediaMeta([
                `${img.naturalWidth}×${img.naturalHeight}`,
                sizeLabel,
                `内存 ${ocFormatArtifactSize(ramBytes)}`
              ]);
            }
          };
          img.src = url;
          wrap.insertBefore(img, hoverTop);
        }, () => wrap.remove());
      } else {
        const vid = doc.createElement("video");
        vid.className = "oc-art-pure-video";
        vid.preload = "metadata";
        vid.muted = true;
        vid.playsInline = true;
        vid.onloadedmetadata = () => {
          const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? `${Math.floor(vid.duration / 60)}:${String(Math.floor(vid.duration % 60)).padStart(2, "0")}` : "";
          const dim = vid.videoWidth && vid.videoHeight ? `${vid.videoWidth}×${vid.videoHeight}` : "";
          setMediaMeta([(ext || "MP4").toUpperCase(), dim, dur, sizeLabel]);
        };
        try {
          vid.src = FileAccess.asBrowserUri(item.uri).toString(true);
        } catch {}
        const playBadge = wrap.appendChild($(".oc-media-play-badge"));
        playBadge.textContent = "▶";
        wrap.insertBefore(vid, hoverTop);
      }

      this._bindCardOpenHandlers(wrap, openPreviewWithPlaylist, openInEditorOrOs);
      return;
    }

    // ---- 2. Modern Structured / Compact Cards for Code, Table, Doc, Audio, Zip, PDF & Generic Files ----
    const card = list2.appendChild($("div.oc-chat-artifact.oc-rich-card"));
    card.style.setProperty("--oc-artifact-index", String(index2));
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", item.title || item.name);

    const head = card.appendChild($(".oc-rich-card-head"));
    const badge = head.appendChild($("span.oc-rich-ext-badge.kind-" + badgeKind));
    badge.textContent = (ext || "file").slice(0, 5);

    const titles = head.appendChild($(".oc-rich-titles"));
    const mainTitle = titles.appendChild($("span.oc-rich-title-main"));
    mainTitle.textContent = item.title || item.name;
    const subTitle = titles.appendChild($("span.oc-rich-title-sub"));
    subTitle.textContent = sizeLabel;
    const updateMeta = (extra) => {
      const parts = [];
      if (extra) parts.push(extra);
      if (sizeLabel) parts.push(sizeLabel);
      subTitle.textContent = parts.join(" · ");
    };

    const actions = head.appendChild($(".oc-rich-actions"));
    const mkAct = (codicon, tip, fn) => {
      const b = actions.appendChild($("button.oc-rich-act-btn"));
      b.type = "button";
      b.classList.add(...ThemeIcon.asClassNameArray(codicon));
      b.setAttribute("aria-label", tip);
      this._register(this.hoverService.setupDelayedHover(b, () => ({ content: tip })));
      this._register(addDisposableListener(b, "click", (e) => { EventHelper.stop(e, true); fn(); }));
      return b;
    };
    mkAct(Codicon.copy, "复制文件路径", () => { void navigator.clipboard?.writeText(item.uri.fsPath); });
    mkAct(Codicon.folderOpened, "在资源管理器中显示", () => { void this.commandService.executeCommand("revealFileInOS", item.uri); });
    mkAct(Codicon.goToFile, "在编辑器中打开", () => openInEditorOrOs());
    this._register(this.hoverService.setupDelayedHover(titles, () => ({ content: `${item.title || item.name}\n${item.uri.fsPath}` })));

    let hasBody = false;

    if (isTable && item.size <= 5 * 1024 * 1024) {
      hasBody = true;
      const wrap = card.appendChild($(".oc-rich-table-wrap"));
      this.fileService.readFile(item.uri, { length: 64 * 1024 }).then((data) => {
        if (this._store.isDisposed) return;
        const txt = data.value.toString();
        const { rows, totalRows } = ocFpParseCsv(txt, ext === "tsv" ? "\t" : ",", 7);
        if (!rows.length) { wrap.remove(); return; }
        const totalCols = Math.max(...rows.map((r) => r.length));
        const cols = Math.min(5, totalCols);
        updateMeta(`${totalRows} 行 × ${totalCols} 列`);
        const tbl = doc.createElement("table");
        tbl.className = "oc-rich-mini-table";
        const thead = doc.createElement("thead");
        const htr = doc.createElement("tr");
        for (let c = 0; c < cols; c++) {
          const th = doc.createElement("th");
          th.textContent = rows[0][c] || `列${c + 1}`;
          htr.appendChild(th);
        }
        thead.appendChild(htr);
        const tbody = doc.createElement("tbody");
        rows.slice(1, 6).forEach((r) => {
          const tr = doc.createElement("tr");
          for (let c = 0; c < cols; c++) {
            const td = doc.createElement("td");
            td.textContent = r[c] ?? "";
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        });
        tbl.append(thead, tbody);
        wrap.appendChild(tbl);
        if (totalRows > 5) wrap.appendChild($(".oc-rich-fade"));
      }, () => wrap.remove());
    } else if (isDoc && item.size <= 2 * 1024 * 1024) {
      hasBody = true;
      const box = card.appendChild($(".oc-rich-doc-excerpt"));
      this.fileService.readFile(item.uri, { length: 24 * 1024 }).then((data) => {
        if (this._store.isDisposed) return;
        const raw = data.value.toString();
        const allLines = raw.split(/\r?\n/);
        updateMeta(`${allLines.length} 行`);
        const clean = allLines.map((l) => l.trim()).filter((l) => l && !l.startsWith("```") && !/^[-=]{3,}$/.test(l));
        let startIdx = 0;
        if (clean[0]?.startsWith("#")) {
          const h = box.appendChild($(".oc-rich-doc-h"));
          h.textContent = clean[0].replace(/^#+\s*/, "");
          startIdx = 1;
        }
        clean.slice(startIdx, startIdx + 4).forEach((ln) => {
          const d = box.appendChild($(".oc-rich-doc-line"));
          d.textContent = ln.replace(/^[-*+]\s+/, "• ").replace(/\*\*([^*]+)\*\*/g, "$1");
        });
        if (clean.length > startIdx + 4) box.appendChild($(".oc-rich-fade"));
      }, () => box.remove());
    } else if (isAudio && item.size <= 50 * 1024 * 1024) {
      hasBody = true;
      const bar = card.appendChild($(".oc-rich-audio-bar"));
      const playBtn = bar.appendChild($("button.oc-rich-play-btn"));
      playBtn.type = "button";
      playBtn.textContent = "▶";
      const wave = bar.appendChild($(".oc-rich-wave"));
      const bars = [];
      for (let i = 0; i < 28; i++) {
        const b = wave.appendChild($(".oc-rich-wave-bar"));
        const h = 24 + ((i * 37 + item.name.length * 13) % 68);
        b.style.height = Math.round(h * 0.22) + "px";
        bars.push(b);
      }
      const timeEl = bar.appendChild($("span.oc-rich-audio-time"));
      timeEl.textContent = "点击试听";
      let audioObj = null;
      const fmtSec = (s) => {
        if (!Number.isFinite(s) || s < 0) return "00:00";
        const m = Math.floor(s / 60), r = Math.floor(s % 60);
        return (m < 10 ? "0" + m : m) + ":" + (r < 10 ? "0" + r : r);
      };
      this._register(addDisposableListener(playBtn, "click", async (e) => {
        EventHelper.stop(e, true);
        try {
          if (!audioObj) {
            const mediaUri = FileAccess.asBrowserUri(item.uri).toString(true);
            audioObj = new Audio(mediaUri);
            this._activeAudios.push(audioObj);
            audioObj.ontimeupdate = () => {
              const ratio = audioObj.duration ? audioObj.currentTime / audioObj.duration : 0;
              bars.forEach((b, bi) => b.classList.toggle("played", bi / bars.length <= ratio));
              timeEl.textContent = `${fmtSec(audioObj.currentTime)} / ${fmtSec(audioObj.duration)}`;
            };
            audioObj.onended = () => { playBtn.textContent = "▶"; };
          }
          if (audioObj.paused) { await audioObj.play(); playBtn.textContent = "⏸"; }
          else { audioObj.pause(); playBtn.textContent = "▶"; }
        } catch {
          openPreviewWithPlaylist();
        }
      }));
    } else if (isZip && item.size <= 30 * 1024 * 1024) {
      hasBody = true;
      const zbox = card.appendChild($(".oc-rich-zip-list"));
      this.fileService.readFile(item.uri, { length: Math.min(item.size, 4 * 1024 * 1024) }).then((data) => {
        if (this._store.isDisposed) return;
        const parsed = ocFpParseZipEntries(data.value.buffer);
        if (!parsed || !parsed.entries.length) { zbox.remove(); card.classList.add("no-body", "is-compact-pill"); return; }
        updateMeta(`${parsed.totalEntries} 项`);
        parsed.entries.slice(0, 4).forEach((en) => {
          const r = zbox.appendChild($(".oc-rich-zip-row"));
          r.appendChild($("span.oc-rich-zip-name")).textContent = (en.isDir ? "📁 " : "📄 ") + en.name;
          if (!en.isDir) r.appendChild($("span.oc-rich-zip-sz")).textContent = ocFormatArtifactSize(en.uncompSize);
        });
      }, () => { zbox.remove(); card.classList.add("no-body", "is-compact-pill"); });
    } else if ((isText || isHtml) && item.size > 0 && item.size <= 2 * 1024 * 1024) {
      hasBody = true;
      const cbox = card.appendChild($(".oc-rich-code-box"));
      this.fileService.readFile(item.uri, { length: 16 * 1024 }).then((data) => {
        if (this._store.isDisposed) return;
        const txt = data.value.toString();
        const allLines = txt.split(/\r?\n/);
        const lang = OC_ART_LANG_NAMES[ext] || ext.toUpperCase() || "TEXT";
        if (isHtml) {
          const titleM = txt.match(/<title[^>]*>([^<]{1,80})<\/title>/i);
          updateMeta(titleM?.[1]?.trim() ? `HTML · ${titleM[1].trim()}` : `HTML · ${allLines.length} 行`);
        } else {
          updateMeta(`${lang} · ${allLines.length} 行`);
        }
        const slice = allLines.slice(0, 7);
        const gutter = cbox.appendChild($(".oc-rich-code-gutter"));
        gutter.textContent = slice.map((_, i) => String(i + 1)).join("\n");
        const pre = cbox.appendChild($("pre.oc-rich-code-pre"));
        ocFpAppendHighlightedCode(doc, pre, slice.join("\n"));
        if (allLines.length > 7) cbox.appendChild($(".oc-rich-fade"));
      }, () => cbox.remove());
    }

    if (!hasBody) {
      card.classList.add("no-body", "is-compact-pill");
      if (ext === "pdf") updateMeta("PDF 文档 · 点击预览");
    }

    this._bindCardOpenHandlers(card, openPreviewWithPlaylist, openInEditorOrOs);
  }
  // ---- 改动（Cursor 式 N Files Changed）----
  _editingDiffs() {
    try {
      const models = this.chatService.chatModels.get();
      const model = Iterable.find(models, (m) => isEqual2(m.sessionResource, this.content.sessionResource));
      const diffs = model?.editingSession?.getDiffsForFilesInRequest(this.content.requestId)?.get();
      return Array.isArray(diffs) ? diffs : [...diffs ?? []];
    } catch {
      return [];
    }
  }
  _diffFor(uri5, diffs) {
    const key3 = ocUriKey(uri5);
    return diffs.find((d) => {
      const real = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(d.modifiedURI) ?? d.modifiedURI;
      return ocUriKey(real) === key3;
    });
  }
  _renderChanges() {
    const node = this._changesNode;
    clearNode(node);
    const edits = this._edits;
    node.style.display = edits.length ? "" : "none";
    if (!edits.length) return;
    const header2 = node.appendChild($(".oc-chat-changes-header"));
    header2.appendChild($("span.oc-chat-changes-title")).textContent = edits.length === 1 ? "1 File Changed" : `${edits.length} Files Changed`;
    const review = header2.appendChild($("button.oc-chat-changes-review"));
    review.type = "button";
    review.textContent = "Review";
    this._register(addDisposableListener(review, "click", (e) => {
      EventHelper.stop(e, true);
      const diffs = this._editingDiffs().filter((d) => edits.some((x) => this._diffFor(x.uri, [d])));
      if (diffs.length) {
        const source = URI.parse(`multi-diff-editor:${Date.now()}${Math.random()}`);
        const input = this.instantiationService.createInstance(MultiDiffEditorInput, source, "\u672c\u8f6e\u6539\u52a8", diffs.map((d) => new MultiDiffEditorItem(d.originalURI, d.modifiedURI, void 0)), false);
        void this.editorService.openEditor(input);
      } else {
        for (const x of edits.filter((x2) => !x2.deleted)) {
          void this.editorService.openEditor({ resource: x.uri, options: { preserveFocus: true, pinned: false } });
        }
      }
    }));
    const list2 = node.appendChild($(".oc-chat-changes-list"));
    const shown = this._changesExpanded ? edits : edits.slice(0, OC_CHANGES_COLLAPSED);
    const width = Math.max(2, ...edits.map((x) => String(x.added).length + 1));
    const widthDel = Math.max(2, ...edits.map((x) => String(x.removed).length + 1));
    for (const item of shown) {
      const row = list2.appendChild($("div.oc-chat-changes-row"));
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      if (item.deleted) row.classList.add("is-deleted");
      const labelHost = row.appendChild($(".oc-chat-changes-name"));
      const label3 = this._labels.create(labelHost, { supportIcons: true });
      label3.setFile(item.uri, { fileKind: 0, hidePath: true, title: item.uri.scheme === "file" ? item.uri.fsPath : item.uri.path });
      const counts = row.appendChild($(".oc-chat-changes-counts"));
      if (item.added) {
        const a = counts.appendChild($("span.insertions"));
        a.textContent = `+${item.added}`;
        a.style.minWidth = `${width}ch`;
      }
      if (item.removed) {
        const d = counts.appendChild($("span.deletions"));
        d.textContent = `\u2212${item.removed}`;
        d.style.minWidth = `${widthDel}ch`;
      }
      const open = (altKey) => {
        const diff4 = this._diffFor(item.uri, this._editingDiffs());
        if (diff4 && !altKey) {
          void this.editorService.openEditor({ original: { resource: diff4.originalURI }, modified: { resource: diff4.modifiedURI }, options: { preserveFocus: true } });
        } else if (!item.deleted) {
          void this.editorService.openEditor({ resource: item.uri, options: { preserveFocus: true } });
        }
      };
      this._register(addDisposableListener(row, "click", (e) => {
        if (!item.deleted && ocFpIsPlainOpen(e) && ocCanPreviewFile(item.uri)) {
          const allEditUris = edits.filter((x2) => !x2.deleted).map((x2) => x2.uri);
          if (ocPreviewFile(item.uri, allEditUris)) return;
        }
        open(e.altKey);
      }));
      this._register(addDisposableListener(row, "keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          EventHelper.stop(e, true);
          open(e.altKey);
        }
      }));
    }
    if (edits.length > OC_CHANGES_COLLAPSED) {
      const more = list2.appendChild($("button.oc-chat-changes-more"));
      more.type = "button";
      const dots = more.appendChild($("span.oc-chat-changes-more-icon"));
      dots.classList.add(...ThemeIcon.asClassNameArray(this._changesExpanded ? Codicon.chevronUp : Codicon.kebabHorizontal));
      more.appendChild($("span")).textContent = this._changesExpanded ? "Show less" : `Show ${edits.length - OC_CHANGES_COLLAPSED} more`;
      this._register(addDisposableListener(more, "click", (e) => {
        EventHelper.stop(e, true);
        this._changesExpanded = !this._changesExpanded;
        this._renderChanges();
      }));
    }
    this._syncWrapperVisibility();
  }
  _renderRelatedFiles() {
    const node = this._relatedNode;
    clearNode(node);
    const items = this._relatedFiles;
    node.style.display = items.length ? "" : "none";
    if (!items.length) return;
    const bar = node.appendChild($(".oc-related-bar"));
    const left = bar.appendChild($(".oc-related-bar-left"));
    const icon = left.appendChild($("span.oc-related-bar-icon"));
    icon.classList.add(...ThemeIcon.asClassNameArray(Codicon.references));
    left.appendChild($("span")).textContent = "相关文件";
    left.appendChild($("span.oc-related-count")).textContent = String(items.length);
    const chev = bar.appendChild($("span.oc-web-sources-chevron"));
    chev.classList.add(...ThemeIcon.asClassNameArray(this._relatedCollapsed ? Codicon.chevronRight : Codicon.chevronDown));
    this._register(addDisposableListener(bar, "click", (e) => {
      EventHelper.stop(e, true);
      this._relatedCollapsed = !this._relatedCollapsed;
      this._renderRelatedFiles();
    }));
    if (this._relatedCollapsed) return;
    const listEl = node.appendChild($(".oc-related-pills"));
    const nameCounts = /* @__PURE__ */ new Map();
    for (const it of items) nameCounts.set(it.name, (nameCounts.get(it.name) || 0) + 1);
    const shown = this._relatedExpanded ? items : items.slice(0, OC_RELATED_COLLAPSED);
    const allUris = items.map((x) => x.uri);
    for (const item of shown) {
      const pill = listEl.appendChild($("div.oc-related-pill"));
      pill.tabIndex = 0;
      pill.setAttribute("role", "button");
      const labelHost = pill.appendChild($(".oc-related-pill-label"));
      const lbl = this._labels.create(labelHost, { supportIcons: true });
      lbl.setFile(item.uri, { fileKind: 0, hidePath: true, title: item.uri.fsPath });
      if (item.parentDir && (nameCounts.get(item.name) > 1 || items.length <= 4)) {
        pill.appendChild($("span.oc-related-pill-dir")).textContent = item.parentDir;
      }
      this._register(this.hoverService.setupDelayedHover(pill, () => ({ content: item.uri.fsPath })));
      const openEditor = () => {
        void this.editorService.openEditor({ resource: item.uri, options: { preserveFocus: false } });
      };
      const openPreview = () => {
        if (ocCanPreviewFile(item.uri) && ocPreviewFile(item.uri, allUris)) return;
        openEditor();
      };
      this._register(addDisposableListener(pill, "click", (e) => {
        if (ocFpIsPlainOpen(e)) { openPreview(); return; }
        openEditor();
      }));
      this._register(addDisposableListener(pill, "mousedown", (e) => { if (e.button === 1) e.preventDefault(); }));
      this._register(addDisposableListener(pill, "auxclick", (e) => {
        if (e.button !== 1) return;
        e.preventDefault(); e.stopPropagation(); openEditor();
      }));
      this._register(addDisposableListener(pill, "keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { EventHelper.stop(e, true); openPreview(); }
      }));
    }
    if (items.length > OC_RELATED_COLLAPSED) {
      const moreBtn = listEl.appendChild($("button.oc-related-more"));
      moreBtn.type = "button";
      moreBtn.textContent = this._relatedExpanded ? "收起" : `+${items.length - OC_RELATED_COLLAPSED} 个更多文件`;
      this._register(addDisposableListener(moreBtn, "click", (e) => {
        EventHelper.stop(e, true);
        this._relatedExpanded = !this._relatedExpanded;
        this._renderRelatedFiles();
      }));
    }
  }
  hasSameContent(other, followingContent, element) {
    const sig = (c) => (c.edits ?? []).map((x) => `${ocUriKey(x.uri)}:${x.added}:${x.removed}`).join("|");
    const sigA = (c) => (c.artifacts ?? []).map((x) => ocUriKey(x.uri)).join("|");
    const sigW = (c) => (c.webSources ?? []).map((x) => `${x.url}:${x.title}`).join("|");
    const sigR = (c) => [(c.relatedUris ?? []).map((u) => ocUriKey(u)).join("|"), (c.candidates ?? []).map((x) => x.path).join("|")].join("#");
    return other.kind === "ocArtifacts" && other.requestId === this.content.requestId && sig(other) === sig(this.content) && sigA(other) === sigA(this.content) && sigW(other) === sigW(this.content) && sigR(other) === sigR(this.content);
  }
  addDisposable(disposable) {
    this._register(disposable);
  }
};
ChatOcArtifactsContentPart = __decorateClass([
  __decorateParam(2, IFileService),
  __decorateParam(3, IEditorService),
  __decorateParam(4, ICommandService),
  __decorateParam(5, IHoverService),
  __decorateParam(6, IWorkspaceContextService),
  __decorateParam(7, IInstantiationService),
  __decorateParam(8, IThemeService),
  __decorateParam(9, IChatService),
  __decorateParam(10, IOpenerService)
], ChatOcArtifactsContentPart);

export { ChatOcArtifactsContentPart, ocExtractArtifactCandidates, ocCollectTurnEdits, ocCollectTurnArtifacts, ocCollectTurnRelatedFiles, ocCollectTurnWebSources, renderChangesSummaryFileList, CHANGES_SUMMARY_ELEMENT_HEIGHT, CHANGES_SUMMARY_MAX_ITEMS_SHOWN, ChatCheckpointFileChangesSummaryContentPart, CollapsibleChangesSummaryListPool, CollapsibleChangesSummaryListDelegate, CollapsibleChangesSummaryListRenderer };

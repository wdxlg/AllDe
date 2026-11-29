// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatChangesSummaryPart.ts
import { ocCanPreviewFile, ocPreviewFile, ocFpIsPlainOpen, ocFpToUri } from "./opencode-file-preview.mjs"; // hark-file-preview2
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
    { const ocU = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(diff4.modifiedURI) ?? diff4.modifiedURI; if (ocFpIsPlainOpen(item.browserEvent) && ocCanPreviewFile(ocU) && ocPreviewFile(ocU)) return; } // hark-file-preview2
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
var OC_ARTIFACT_MAX = 40; // hark-artifact-max: was 12, which silently dropped cards beyond 12 per reply (present_files allows 20 per call)
var OC_ARTIFACT_COLLAPSED = 3;
var OC_CHANGES_COLLAPSED = 4;
var OC_ARTIFACT_IMAGE_EXT = /* @__PURE__ */ new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "avif"]);
var OC_ARTIFACT_TEXT_EXT = /* @__PURE__ */ new Set(["txt", "md", "markdown", "json", "jsonc", "yaml", "yml", "toml", "ini", "cfg", "conf", "log", "csv", "tsv", "xml", "html", "htm", "css", "scss", "less", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "cs", "java", "go", "rs", "c", "h", "cpp", "hpp", "sh", "ps1", "bat", "cmd", "sql", "vue", "svelte", "lua", "rb", "php", "kt", "swift", "dart", "gradle", "env", "gitignore"]);
var OC_ARTIFACT_ARCHIVE_EXT = /* @__PURE__ */ new Set(["zip", "7z", "rar", "tar", "gz", "tgz", "xz", "vsix", "crx"]);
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
    if (part?.kind !== "toolInvocation" && part?.kind !== "toolInvocationSerialized") continue;
    const data = part.toolSpecificData;
    if (!data || data.kind !== "simpleToolInvocation" || data.presentationKind !== "edit" || data.isError === true || !Array.isArray(data.items)) continue;
    for (const item of data.items) {
      const label3 = String(item?.label ?? "").trim();
      if (!label3 || label3.startsWith("\u2026") || label3.startsWith("(")) continue;
      if (typeof item.added !== "number" && typeof item.removed !== "number") continue;
      let uri5;
      if (/^[a-z]:[\\/]/i.test(label3) || label3.startsWith("\\\\") || label3.startsWith("/")) {
        uri5 = URI.file(label3);
      } else if (item.resource) {
        uri5 = ocReviveUri(item.resource);
      }
      if (!uri5) continue;
      const key3 = ocUriKey(uri5);
      const action = String(item.description ?? "").toLowerCase();
      const prev = map.get(key3);
      if (prev) {
        prev.added += item.added ?? 0;
        prev.removed += item.removed ?? 0;
        prev.deleted = /delete/.test(action);
      } else {
        map.set(key3, { uri: uri5, added: item.added ?? 0, removed: item.removed ?? 0, isNew: /add|creat/.test(action), deleted: /delete/.test(action) });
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
      out.push({ uri: uri5 });
    }
  }
  // present-files fallback: 模型没调用 present_files 时，本轮新建的交付类文件也显示为产物
  if (!out.length) {
    for (const e of ocCollectTurnEdits(element)) {
      if (!e.isNew || e.deleted) continue;
      const p = String(e.uri?.path ?? "");
      if (/(?:^|\/)(?:tasks|node_modules|\.git)\//i.test(p)) continue;
      if (!/\.(?:html?|pdf|docx?|xlsx?|pptx?|csv|png|jpe?g|gif|webp|svg|mp4|mp3|wav|zip|7z|exe|apk)$/i.test(p)) continue;
      const key3 = ocUriKey(e.uri);
      if (seen.has(key3)) continue;
      seen.add(key3);
      out.push({ uri: e.uri });
    }
  }
  return out;
}
var ChatOcArtifactsContentPart = class extends Disposable {
  constructor(content2, context2, fileService, editorService, commandService, hoverService, workspaceContextService, instantiationService, themeService, chatService) {
    super();
    this.content = content2;
    this.fileService = fileService;
    this.editorService = editorService;
    this.commandService = commandService;
    this.hoverService = hoverService;
    this.workspaceContextService = workspaceContextService;
    this.instantiationService = instantiationService;
    this.chatService = chatService;
    this._artifactsExpanded = false;
    this._changesExpanded = false;
    this._artifacts = [];
    this._edits = Array.isArray(content2.edits) ? content2.edits : [];
    this._presented = Array.isArray(content2.artifacts) ? content2.artifacts : [];
    this._objectUrls = [];
    this.domNode = $(".oc-turn-files");
    this._artifactsNode = this.domNode.appendChild($(".oc-chat-artifacts"));
    this._changesNode = this.domNode.appendChild($(".oc-chat-changes"));
    this._register(createFileIconThemableTreeContainerScope(this.domNode, themeService));
    this._labels = this._register(instantiationService.createInstance(ResourceLabels, { onDidChangeVisibility: () => Disposable.None }));
    this._register(toDisposable(() => {
      for (const url of this._objectUrls) URL.revokeObjectURL(url);
    }));
    this._renderChanges();
    this._renderArtifacts();
    void this._resolveArtifacts();
  }
  // ---- 产物 ----
  async _resolveArtifacts() {
    const presented = this._presented.slice(0, 40);
    if (!presented.length) return;
    const found = [];
    for (const a of presented) {
      if (found.length >= OC_ARTIFACT_MAX || this._store.isDisposed) break;
      let stat;
      try {
        stat = await this.fileService.stat(a.uri);
      } catch {
        continue;
      }
      if (stat.isDirectory) continue;
      found.push({ uri: stat.resource, size: stat.size, name: ocArtifactBaseName(stat.resource.fsPath) });
    }
    if (this._store.isDisposed || !found.length) return;
    this._artifacts = found;
    this._renderArtifacts();
  }
  async _resolveArtifactsFromTextUnused() {
    const candidates = ocExtractArtifactCandidates(this.content.text ?? "").slice(0, 40);
    if (!candidates.length) return;
    const since = typeof this.content.since === "number" ? this.content.since - OC_ARTIFACT_TIME_SLACK : Number.POSITIVE_INFINITY;
    const until = (typeof this.content.until === "number" ? this.content.until : Date.now()) + 3e4;
    const editKeys = new Set(this._edits.map((e) => ocUriKey(e.uri)));
    const roots = this.workspaceContextService.getWorkspace().folders.map((f) => f.uri);
    const found = [];
    const seen = /* @__PURE__ */ new Set();
    for (const c of candidates) {
      if (found.length >= OC_ARTIFACT_MAX || this._store.isDisposed) break;
      const uris = c.absolute ? [URI.file(c.path)] : roots.map((r2) => URI.joinPath(r2, ...c.path.replace(/\\/g, "/").split("/").filter((s) => s && s !== ".")));
      for (const uri5 of uris) {
        let stat;
        try {
          stat = await this.fileService.stat(uri5);
        } catch {
          continue;
        }
        const key3 = ocUriKey(stat.resource);
        if (seen.has(key3)) break;
        seen.add(key3);
        if (stat.isDirectory) break;
        if (!editKeys.has(key3) && (typeof stat.mtime !== "number" || stat.mtime < since || stat.mtime > until)) break;
        found.push({ uri: stat.resource, size: stat.size, name: ocArtifactBaseName(stat.resource.fsPath) });
        break;
      }
    }
    if (this._store.isDisposed || !found.length) return;
    this._artifacts = found;
    this._renderArtifacts();
  }
  _renderArtifacts() {
    const node = this._artifactsNode;
    clearNode(node);
    const items = this._artifacts;
    node.style.display = items.length ? "" : "none";
    if (!items.length) return;
    const list2 = node.appendChild($(".oc-chat-artifacts-list"));
    const shown = this._artifactsExpanded ? items : items.slice(0, OC_ARTIFACT_COLLAPSED);
    shown.forEach((item, index2) => this._renderArtifactCard(list2, item, index2));
    if (items.length > OC_ARTIFACT_COLLAPSED) {
      const toggle = node.appendChild($("button.oc-chat-artifacts-more"));
      toggle.type = "button";
      toggle.appendChild($("span")).textContent = this._artifactsExpanded ? "\u6536\u8d77\u4ea7\u7269" : `\u67e5\u770b\u6240\u6709\u4ea7\u7269 (${items.length})`;
      const chevron = toggle.appendChild($("span.oc-chat-artifacts-more-chevron"));
      chevron.classList.add(...ThemeIcon.asClassNameArray(this._artifactsExpanded ? Codicon.chevronUp : Codicon.chevronRight));
      this._register(addDisposableListener(toggle, "click", (e) => {
        EventHelper.stop(e, true);
        this._artifactsExpanded = !this._artifactsExpanded;
        this._renderArtifacts();
      }));
    }
  }
  _renderArtifactCard(list2, item, index2) {
    const ext = ocArtifactExt(item.name);
    const isImage = OC_ARTIFACT_IMAGE_EXT.has(ext);
    const isText = OC_ARTIFACT_TEXT_EXT.has(ext);
    const card = list2.appendChild($("div.oc-chat-artifact"));
    card.style.setProperty("--oc-artifact-index", String(index2));
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-label", item.name);
    const row = card.appendChild($(".oc-chat-artifact-row"));
    const icon = row.appendChild($("span.oc-chat-artifact-icon"));
    icon.classList.add(...ThemeIcon.asClassNameArray(isImage ? Codicon.fileMedia : OC_ARTIFACT_ARCHIVE_EXT.has(ext) ? Codicon.fileZip : ext === "pdf" ? Codicon.filePdf : isText ? Codicon.fileCode : Codicon.file));
    const textBox = row.appendChild($(".oc-chat-artifact-text"));
    textBox.appendChild($("span.oc-chat-artifact-name")).textContent = item.name;
    textBox.appendChild($("span.oc-chat-artifact-meta")).textContent = ocFormatArtifactSize(item.size);
    const actions = row.appendChild($(".oc-chat-artifact-actions"));
    const mkAction = (codicon, title, run, cls) => {
      const b = actions.appendChild($("button.oc-chat-artifact-action"));
      b.type = "button";
      if (cls) b.classList.add(cls);
      b.classList.add(...ThemeIcon.asClassNameArray(codicon));
      b.setAttribute("aria-label", title);
      this._register(this.hoverService.setupDelayedHover(b, () => ({ content: title })));
      this._register(addDisposableListener(b, "click", (e) => {
        EventHelper.stop(e, true);
        run();
      }));
      return b;
    };
    let previewBox;
    if (isText && item.size <= 256 * 1024) {
      const btn = mkAction(Codicon.eye, "\u76f4\u63a5\u9884\u89c8", () => {
        if (previewBox) {
          previewBox.remove();
          previewBox = void 0;
          btn.classList.remove("active");
          return;
        }
        btn.classList.add("active");
        previewBox = card.appendChild($("pre.oc-chat-artifact-preview"));
        previewBox.textContent = "\u2026";
        this.fileService.readFile(item.uri, { length: 16 * 1024 }).then((data) => {
          if (!previewBox) return;
          const lines = data.value.toString().split(/\r?\n/);
          previewBox.textContent = lines.slice(0, 40).join("\n") + (lines.length > 40 ? "\n\u2026" : "");
        }, (err) => {
          if (previewBox) previewBox.textContent = String(err?.message ?? err);
        });
      }, "is-hover");
    }
    mkAction(Codicon.copy, "\u590d\u5236\u8def\u5f84", () => {
      void navigator.clipboard?.writeText(item.uri.fsPath);
    }, "is-hover");
    mkAction(Codicon.folderOpened, "\u5728\u8d44\u6e90\u7ba1\u7406\u5668\u4e2d\u663e\u793a", () => {
      void this.commandService.executeCommand("revealFileInOS", item.uri);
    }, "is-hover");
    mkAction(Codicon.linkExternal, "\u6253\u5f00", () => open());
    this._register(this.hoverService.setupDelayedHover(textBox, () => ({ content: item.uri.fsPath })));
    if (isImage && item.size <= 12 * 1024 * 1024) {
      const thumb = card.appendChild($(".oc-chat-artifact-thumb"));
      this.fileService.readFile(item.uri).then((data) => {
        if (this._store.isDisposed) return;
        const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : `image/${ext}`;
        const url = URL.createObjectURL(new Blob([data.value.buffer], { type: mime }));
        this._objectUrls.push(url);
        const img = thumb.appendChild($("img"));
        img.alt = item.name;
        img.src = url;
        img.addEventListener("load", () => thumb.classList.add("loaded"), { once: true });
      }, () => thumb.remove());
    }
    const open = () => {
      if (!isImage && !isText && ext !== "pdf") {
        void this.commandService.executeCommand("revealFileInOS", item.uri);
      } else {
        void this.editorService.openEditor({ resource: item.uri, options: { preserveFocus: false } });
      }
    };
    this._register(addDisposableListener(card, "click", (ev) => { if (ocFpIsPlainOpen(ev) && ocCanPreviewFile(item.uri) && ocPreviewFile(item.uri)) return; open(); })); // hark-file-preview2
    this._register(addDisposableListener(card, "mousedown", (ev) => { if (ev.button === 1) ev.preventDefault(); }));
    this._register(addDisposableListener(card, "auxclick", (ev) => { if (ev.button !== 1) return; ev.preventDefault(); ev.stopPropagation(); open(); }));
    this._register(addDisposableListener(card, "keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        EventHelper.stop(e, true);
        open();
      }
    }));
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
        for (const x of edits.filter((x2) => !x2.deleted).slice(0, 10)) {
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
      this._register(addDisposableListener(row, "click", (e) => open(e.altKey)));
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
  }
  hasSameContent(other, followingContent, element) {
    const sig = (c) => (c.edits ?? []).map((x) => `${ocUriKey(x.uri)}:${x.added}:${x.removed}`).join("|");
    const sigA = (c) => (c.artifacts ?? []).map((x) => ocUriKey(x.uri)).join("|");
    return other.kind === "ocArtifacts" && other.requestId === this.content.requestId && sig(other) === sig(this.content) && sigA(other) === sigA(this.content);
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
  __decorateParam(9, IChatService)
], ChatOcArtifactsContentPart);

export { ChatOcArtifactsContentPart, ocExtractArtifactCandidates, ocCollectTurnEdits, ocCollectTurnArtifacts, renderChangesSummaryFileList, CHANGES_SUMMARY_ELEMENT_HEIGHT, CHANGES_SUMMARY_MAX_ITEMS_SHOWN, ChatCheckpointFileChangesSummaryContentPart, CollapsibleChangesSummaryListPool, CollapsibleChangesSummaryListDelegate, CollapsibleChangesSummaryListRenderer };

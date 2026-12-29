// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/widget/chatContentParts/chatChangesSummaryPart.ts
import { ocDecorateArtifactIcon, ocPresentedExeUri, ocAskToOpenPresentedExe, ocCanPreviewFile, ocPreviewFile, ocFpIsPlainOpen, ocFpToUri, ocFpParseCsv, ocFpParseZipEntries, ocFpAppendHighlightedCode, ocInjectHtmlBase, ocCreateInlineHtmlPreview } from "./allde-file-preview.mjs"; // hark-file-preview2
import { FileAccess } from "./module-0033.mjs";
import { Disposable, DisposableStore, combinedDisposable, toDisposable } from "./module-0012.mjs";
import { getWindow } from "./module-0075.mjs";
import { mainWindow } from "./module-0002.mjs";
import { Emitter } from "./module-0017.mjs";
import { IWebviewService } from "./module-1042.mjs";
import { asWebviewUri } from "./module-1911.mjs";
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
    // allde chat-artifacts: 默认折叠改动文件列表，仅在配置显式开启时默认展开
    this.detailsElement.open = configurationService.getValue("allde.chat.fileChangesExpanded") === true;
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
      const hasCounts = additions > 0 || deletions > 0;
      addedLabel.textContent = hasCounts ? `+${additions}` : "";
      removedLabel.textContent = hasCounts ? `-${deletions}` : "";
      counts.style.display = hasCounts ? "" : "none";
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
    // allde chat-artifacts: 悬停显示真实文件的完整路径（不是快照 URI）
    const ocOriginal = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(data.modifiedURI) ?? data.modifiedURI;
    label3.setFile(data.modifiedURI, {
      fileKind: 0 /* FILE */,
      title: ocOriginal.scheme === "file" ? ocOriginal.fsPath : ocOriginal.path
    });
    templateData.changesElement?.remove();
    if (!data.identical && !data.isBusy && (data.added > 0 || data.removed > 0)) {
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
// allde chat-artifacts v2: 回复底部两块（参照 WorkBuddy 的产物卡 + Cursor 的「N Files Changed」）。
// 改动：取本轮 apply_patch 工具卡里的文件与增删行数（不依赖编辑会话，后台 / 非本地会话也有）；
// 产物：回复里提到、且确实在本轮时间段内生成或更新的文件（不含文件夹、不含已在改动列表里的文件），比如打包出的 zip。
// hark-artifact-max: 产物卡片不设上限（以前 12、后来 40，超出的直接丢掉）
var OC_ARTIFACT_COLLAPSED = 6;
var OC_CHANGES_COLLAPSED = 4;
var OC_RELATED_COLLAPSED = 6;
var OC_ARTIFACT_IMAGE_EXT = /* @__PURE__ */ new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "avif"]);
var OC_ARTIFACT_TEXT_EXT = /* @__PURE__ */ new Set(["txt", "md", "markdown", "json", "jsonc", "yaml", "yml", "toml", "ini", "cfg", "conf", "log", "csv", "tsv", "xml", "html", "htm", "css", "scss", "less", "js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "cs", "java", "go", "rs", "c", "h", "cpp", "hpp", "sh", "ps1", "bat", "cmd", "sql", "vue", "svelte", "lua", "rb", "php", "kt", "swift", "dart", "gradle", "env", "gitignore"]);
var OC_ARTIFACT_ARCHIVE_EXT = /* @__PURE__ */ new Set(["zip", "7z", "rar", "tar", "gz", "tgz", "xz", "vsix", "crx"]);
var OC_DELIVERABLE_EXT_RE = /\.(?:html?|xhtml|pdf|docx?|xlsx?|pptx?|csv|tsv|png|jpe?g|gif|webp|svg|avif|mp4|webm|mov|mp3|wav|ogg|flac|m4a|aac|opus|zip|7z|tar|gz|vsix|exe|apk)$/i;
var OC_NOISY_DISPLAY_PATH_RE = /(?:^|[\\/])(?:node_modules|\.git|\.opencode-project|\.allde|allde\.next|\.next|generated|dist|out|bin|obj|target|__pycache__|\.venv|\.hark-tmp|\.edit-locks|\.build-lock|\.update-stage|\.update-backup|Unselected files|reports[\\/]build|collab-team[\\/]avatars-md|\.pack-[^\\/]+)(?:[\\/]|$)|(?:^|[\\/])(?:\.pending-update\.json|reports[\\/](?:source-build|standalone-build|build-verification|runtime-update)\.json)$|\.(?:bak|tmp|lock)(?:-[A-Za-z0-9_-]+)?$/i;
function ocIsNoisyDisplayPath(input) {
  const p = typeof input === "string" ? input : String(input?.fsPath || input?.path || "");
  return !!p && OC_NOISY_DISPLAY_PATH_RE.test(p);
}
var OC_ARTIFACT_TRAILING = /[.,;:!?)\]}>'"`，。；：！？、）】》」』…]+$/u;
var OC_ARTIFACT_TIME_SLACK = 2e3;

// allde-chat-footer-cache-20261217: 回复底部块（产物 / 改动 / 相关文件）按回复缓存计算结果。
// 虚拟列表把行滚出视口或切走后会回收 DOM，回来时部件重建；以前每次重建都串行 stat 全部文件，再异步补渲染（底部块 42px → 393px 跳动、整列高度来回改）。
// 现在缓存键 = 会话 + 回复 id + 内容 hash（+ 工作区文件夹），命中时同步出最终 DOM、不显示中间态；
// 文件状态在空闲时低优先级校验（同一回复 30 秒内不重复），结果真的变了才重渲染；展开 / 折叠等界面状态随回复保存，重建后保持。
var OC_FOOTER_CACHE = /* @__PURE__ */ new Map();
var OC_FOOTER_CACHE_MAX = 400;
var OC_FOOTER_UI = /* @__PURE__ */ new Map();
var OC_FOOTER_REVALIDATE_MS = 30e3;
var OC_FOOTER_READS = /* @__PURE__ */ new Map();
var OC_FOOTER_READ_BYTES = 0;
var OC_FOOTER_READ_MAX_BYTES = 48 * 1024 * 1024;
var OC_FOOTER_READ_MAX_ENTRY = 8 * 1024 * 1024;
function ocFooterHash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function ocFooterCacheKey(content) {
  const sig = [
    (content.edits ?? []).map((x) => `${ocUriKey(x.uri)}:${x.added}:${x.removed}:${x.deleted ? 1 : 0}`).join("|"),
    (content.artifacts ?? []).map((x) => `${ocUriKey(x.uri)}:${x.presented === true}:${x.title || ""}`).join("|"),
    (content.relatedUris ?? []).map((u) => ocUriKey(u)).join("|"),
    (content.candidates ?? []).map((x) => `${x.path}:${x.absolute ? 1 : 0}`).join("|"),
    String(content.turnStartMs || 0)
  ].join("#");
  return `${String(content.sessionResource ?? "")}::${content.requestId}::${ocFooterHash(sig)}.${sig.length}`;
}
function ocFooterLru(map, key, value, max) {
  map.delete(key);
  map.set(key, value);
  while (map.size > max) map.delete(map.keys().next().value);
}
function ocFooterCacheGet(key) {
  const v = OC_FOOTER_CACHE.get(key);
  if (v) ocFooterLru(OC_FOOTER_CACHE, key, v, OC_FOOTER_CACHE_MAX);
  return v;
}
function ocFooterIdle(win, fn, timeout) {
  if (typeof win?.requestIdleCallback === "function") {
    let h = win.requestIdleCallback(() => { h = 0; fn(); }, { timeout });
    return toDisposable(() => { if (h) win.cancelIdleCallback(h); });
  }
  let t = setTimeout(() => { t = 0; fn(); }, 600);
  return toDisposable(() => { if (t) clearTimeout(t); });
}
/** 产物卡片的小段读取（行数 / 表格尺寸 / 压缩包条目 / 图片）按 文件 + 大小 + 修改时间 + 读取范围 缓存，文件变了键就变。 */
function ocFooterReadFile(fileService, item, opts) {
  if (!item || typeof item.size !== "number" || !item.mtime) return fileService.readFile(item.uri, opts);
  const key = `${ocUriKey(item.uri)}|${item.size}|${item.mtime}|${JSON.stringify(opts ?? null)}`;
  const hit = OC_FOOTER_READS.get(key);
  if (hit) { OC_FOOTER_READS.delete(key); OC_FOOTER_READS.set(key, hit); return hit.p; }
  const entry = { p: void 0, bytes: 0 };
  entry.p = fileService.readFile(item.uri, opts).then((data) => {
    const bytes = Number(data?.value?.byteLength) || 0;
    if (OC_FOOTER_READS.get(key) !== entry) return data;
    if (bytes > OC_FOOTER_READ_MAX_ENTRY) { OC_FOOTER_READS.delete(key); return data; }
    entry.bytes = bytes;
    OC_FOOTER_READ_BYTES += bytes;
    for (const [k, v] of OC_FOOTER_READS) {
      if (OC_FOOTER_READ_BYTES <= OC_FOOTER_READ_MAX_BYTES || k === key) break;
      OC_FOOTER_READS.delete(k);
      OC_FOOTER_READ_BYTES -= v.bytes;
    }
    return data;
  }, (err) => {
    if (OC_FOOTER_READS.get(key) === entry) OC_FOOTER_READS.delete(key);
    throw err;
  });
  OC_FOOTER_READS.set(key, entry);
  return entry.p;
}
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
/** 本轮 apply_patch（AllDe 工具卡 presentationKind = edit）改了哪些文件、各增删多少行。 */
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
  // 原生外部编辑给出真实 URI；旧工具卡可能把相对路径拼到了用户目录。
  // 整个相对路径只匹配一个本轮外部编辑时才纠正，不能仅凭同名文件跨根合并。
  const external = new Map();
  for (const part of parts) {
    if (part?.kind !== "textEditGroup" || !part.isExternalEdit) continue;
    const uri = ocReviveUri(part.uri);
    if (uri?.scheme === "file") external.set(ocUriKey(uri), uri);
  }
  const estimates = new Map();
  for (const part of parts) {
    if (part?.kind === "textEditGroup" && part.uri) {
      const u = ocReviveUri(part.uri);
      if (u) {
        const k = ocUriKey(u);
        if (!part.isExternalEdit && !estimates.has(k)) {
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
          estimates.set(k, { uri: u, added: add, removed: rem, isNew: false, deleted: false });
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
      if (part.toolId === "apply_patch" && external.size && (!uri5 || (uri5.scheme === "file" && !external.has(ocUriKey(uri5))))) {
        const rel = label3.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
        if (rel.includes("/") && !/^(?:\/|[a-z]:|\.\.\/)/.test(rel)) {
          const matches = [...external.keys()].filter((path) => path.endsWith("/" + rel));
          if (matches.length === 1) uri5 = external.get(matches[0]);
        }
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
  // 补丁的 +/- 来自真实 diff，原生替换范围包含未改的上下文，只作缺省估算。
  for (const [key, edit] of estimates) if (!map.has(key)) map.set(key, edit);
  for (const [key, uri] of external) if (!map.has(key)) map.set(key, { uri, added: 0, removed: 0, snapshotOnly: true });
  const statFiles = element?.model?.result?.metadata?.alldeEditStats?.files ?? element?.result?.metadata?.alldeEditStats?.files;
  if (Array.isArray(statFiles)) {
    for (const sf of statFiles) {
      if (!sf || typeof sf !== "object") continue;
      const rawP = String(sf.absolutePath || sf.path || "").trim();
      if (!rawP || !(/^[a-z]:[\\/]/i.test(rawP) || rawP.startsWith("\\\\") || rawP.startsWith("/"))) continue;
      if (ocIsNoisyDisplayPath(rawP)) continue;
      const u = URI.file(rawP);
      const k = ocUriKey(u);
      const addNum = typeof sf.added === "number" && Number.isFinite(sf.added) ? sf.added : 0;
      const remNum = typeof sf.removed === "number" && Number.isFinite(sf.removed) ? sf.removed : 0;
      if (addNum <= 0 && remNum <= 0) continue;
      const prev = map.get(k);
      if (!prev) {
        map.set(k, { uri: u, added: addNum, removed: remNum, isNew: false, deleted: false });
      } else if (!prev.added && !prev.removed && (addNum || remNum)) {
        prev.added = addNum;
        prev.removed = remNum;
      }
    }
  }
  return [...map.values()];
}

// Native diffs replace (never add to) the tool's per-file figures. An external
// textEditGroup can represent a failed write or a no-op, not a whole-file edit.
function ocMergeRequestEdits(base, diffs) {
  const byPath = new Map(base.map(edit => [ocUriKey(edit.uri), edit]));
  for (const diff of diffs ?? []) {
    if (!diff?.modifiedURI || diff.isBusy || diff.quitEarly) continue;
    const uri = ChatEditingSnapshotTextModelContentProvider.getOriginalFileURI(diff.modifiedURI) ?? diff.modifiedURI;
    const key = ocUriKey(uri);
    if (diff.identical) byPath.delete(key);
    else if (diff.added === 0 && diff.removed === 0 && !byPath.get(key)?.isNew && !byPath.get(key)?.deleted) byPath.delete(key);
    else if (diff.added || diff.removed) byPath.set(key, { ...byPath.get(key), uri, added: diff.added, removed: diff.removed, snapshotOnly: false });
  }
  return [...byPath.values()].filter(edit => !edit.snapshotOnly && (edit.added > 0 || edit.removed > 0 || edit.isNew || edit.deleted));
}
/** 本轮 present_files（AI 主动交付，工具卡 presentationKind = artifacts）交付了哪些文件。产物只认它。 */
import { publishCompanionFiles, markPreviewResource } from './allde-companion.mjs';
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
    const finished = part.kind === "toolInvocationSerialized"
      ? part.isComplete === true && part.isConfirmed !== false && ![0,5].includes(part.isConfirmed?.type)
      : part.state?.get?.()?.type === 4 /* IChatToolInvocation.StateKind.Completed */;
    for (const item of data.items) {
      const label3 = String(item?.label ?? "").trim();
      if (!label3 || label3.startsWith("\u2026")) continue;
      let uri5;
      const res = item.resource;
      if (res) uri5 = ocReviveUri(res);
      // Old label-only records can still be displayed; never use a guessed program path for opening.
      const presented = finished && !!uri5;
      if (!uri5 && (/^[a-z]:[\\/]/i.test(label3) || label3.startsWith("\\\\") || label3.startsWith("/"))) uri5 = URI.file(label3);
      if (!uri5) continue;
      const key3 = ocUriKey(uri5);
      if (seen.has(key3)) continue;
      seen.add(key3);
      const customTitle = String(item?.description || item?.title || "").trim();
      out.push({ uri: uri5, presented, ...(customTitle ? { title: customTitle } : {}) });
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
    if (!p || ocIsNoisyDisplayPath(p)) return;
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
var OC_ART_HTML_EXT = /* @__PURE__ */ new Set(["html", "htm", "xhtml"]);
var OC_ART_LANG_NAMES = {
  ts: "TypeScript", tsx: "TSX", js: "JavaScript", mjs: "ESM JS", cjs: "CommonJS", jsx: "JSX",
  py: "Python", rs: "Rust", go: "Go", java: "Java", c: "C", cpp: "C++", h: "C Header", cs: "C#",
  json: "JSON", jsonc: "JSONC", yaml: "YAML", yml: "YAML", toml: "TOML", sql: "SQL",
  css: "CSS", scss: "SCSS", html: "HTML", sh: "Shell", ps1: "PowerShell", vue: "Vue", svelte: "Svelte"
};

function ocArtBadgeKind(ext) {
  if (ext === "exe") return "app";
  if (OC_ARTIFACT_IMAGE_EXT.has(ext)) return "media";
  if (OC_ART_HTML_EXT.has(ext)) return "web";
  if (OC_ART_TABLE_EXT.has(ext) || ext === "xlsx" || ext === "xls") return "table";
  if (OC_ART_AUDIO_EXT.has(ext) || OC_ART_VIDEO_EXT.has(ext)) return "av";
  if (OC_ARTIFACT_ARCHIVE_EXT.has(ext)) return "zip";
  if (ext === "pdf" || ext === "pptx" || ext === "docx" || ext === "md" || ext === "markdown") return "doc";
  return Object.hasOwn(OC_ART_LANG_NAMES,ext) ? "code" : "file";
}

// Only repeated plain file links can be suppressed. Never suppress media or their cards.
function ocMediaPathKey(raw) {
  let s = String(raw || "").trim();
  if (!s || /^(?:data|blob):/i.test(s)) return "";
  s = s.replace(/[?#].*$/, "").replace(/^[a-z][a-z0-9+.-]*:\/\/[^/]*/i, "");
  try { s = decodeURIComponent(s); } catch {}
  return s.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^[a-z]:\/?/i, "").replace(/\/+/g, "/").toLowerCase();
}
function ocHideInlineDupMedia(part) {
  const host = part?.domNode;
  const root = host?.closest?.(".interactive-item-container") || host?.parentElement;
  if (!root) return;
  const keys = new Set((part._artifacts || []).filter((a) => a?.uri && !a.unavailable).map((a) => ocMediaPathKey(a.uri.fsPath || a.uri.path)).filter((k) => k.length > 3));
  const htmlKeys = new Set((part._artifacts || []).filter((a) => {
    if (!a?.uri || a.unavailable) return false;
    const ext = ocArtifactExt(a.name || a.uri.path || "");
    return OC_ART_HTML_EXT.has(ext) || ext === "svg";
  }).map((a) => ocMediaPathKey(a.uri.fsPath || a.uri.path)).filter((k) => k.length > 3));
  const apply = () => {
    let changed = false;
    for (const el of root.querySelectorAll("a")) {
      if (el.closest(".oc-turn-files, .oc-chat-artifacts, .oc-reply-browser-slot")) continue;
      const src = el.querySelector('img,video,audio,picture') ? '' : el.dataset?.href || el.getAttribute('href') || '';
      const k = ocMediaPathKey(src);
      const dup = !!k && keys.has(k);
      const was = el.dataset.ocDupMedia === "1";
      if (dup === was) continue;
      changed = true;
      if (dup) { el.dataset.ocDupMedia = "1"; el.style.display = "none"; }
      else { delete el.dataset.ocDupMedia; el.style.display = ""; }
      const p = el.closest("p, li");
      if (p && !p.closest(".oc-turn-files")) {
        const visible = [...p.childNodes].some((n) => n.nodeType === 3 ? n.textContent.trim().length > 0 : n.nodeType === 1 && n.dataset?.ocDupMedia !== "1" && n.tagName !== "BR" && (n.textContent.trim().length > 0 || n.querySelector?.("img,video,audio,svg,canvas") || /^(IMG|VIDEO|AUDIO|SVG|CANVAS)$/i.test(n.tagName)));
        if (!visible) { p.dataset.ocDupMediaWrap = "1"; p.style.display = "none"; }
        else if (p.dataset.ocDupMediaWrap === "1") { delete p.dataset.ocDupMediaWrap; p.style.display = ""; }
      }
    }
    for (const liveCard of root.querySelectorAll(".oc-inline-live-html[data-oc-live-html-path]")) {
      const k = ocMediaPathKey(liveCard.dataset.ocLiveHtmlPath || "");
      const dup = !!k && htmlKeys.has(k);
      const was = liveCard.classList.contains("is-superseded-by-artifact");
      if (dup === was) continue;
      changed = true;
      liveCard.classList.toggle("is-superseded-by-artifact", dup);
      if (dup) liveCard._ocSuspendPreview?.();
      else liveCard._ocResumePreview?.();
      const visualBox = liveCard.closest(".oc-activity-inline-visual");
      if (visualBox) {
        const hasVisible = [...visualBox.children].some((child) => !child.classList.contains("is-superseded-by-artifact") && child.style.display !== "none");
        visualBox.style.display = hasVisible ? "" : "none";
      }
    }
    if (changed) part._notifyHeightChanged?.();
  };
  apply();
  if (!keys.size && !htmlKeys.size) return;
  if (!part._ocDupMediaObs) {
    const win = root.ownerDocument?.defaultView;
    if (!win?.MutationObserver) return;
    let timer = 0;
    const hasRelevant = (records) => {
      for (const rec of records) {
        for (const n of rec.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName === "A" || n.matches?.(".oc-inline-live-html[data-oc-live-html-path]") || n.querySelector?.("a, .oc-inline-live-html[data-oc-live-html-path]")) return true;
        }
      }
      return false;
    };
    const obs = new win.MutationObserver((records) => {
      if (timer || !hasRelevant(records)) return;
      timer = win.setTimeout(() => { timer = 0; part._ocDupMediaApply?.(); }, 120);
    });
    obs.observe(root, { childList: true, subtree: true });
    part._ocDupMediaObs = obs;
    part._register?.({ dispose: () => { if (timer) win.clearTimeout(timer); obs.disconnect(); part._ocDupMediaObs = void 0; part._ocDupMediaApply = void 0; } });
  }
  part._ocDupMediaApply = apply;
}
function installOcRichArtifactStyle(doc) {
  if (!doc || OC_RICH_ART_DOCS.has(doc)) return;
  OC_RICH_ART_DOCS.add(doc);
  const st = doc.createElement("style");
  st.id = "oc-rich-artifacts-v6-vscode-vector";
  st.textContent = [
    ".oc-turn-files { display:flex; flex-direction:column; gap:10px; margin-top:12px; flex:0 0 auto; min-width:0; height:auto; }",
    ".oc-turn-files > .oc-chat-artifacts,.oc-turn-files .oc-chat-artifacts-list { flex-shrink:0!important; height:auto!important; max-height:none!important; min-height:min-content; }",
    ".oc-turn-files .oc-art-frameless-media { flex:0 0 auto!important; min-height:min-content!important; height:auto!important; max-height:none!important; }",
    ".oc-turn-files .oc-art-frameless-media > :is(img,video) { flex-shrink:0!important; }",
    ".oc-turn-files:empty { display: none; }",
    ".oc-chat-changes { border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.26))); border-radius: 8px; padding: 3px 6px; background: color-mix(in srgb, var(--vscode-foreground) 2%, transparent); }",
    ".oc-chat-changes.is-expanded { padding-bottom: 6px; }",
    ".oc-chat-changes-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 30px; padding: 0 4px 0 6px; }",
    ".oc-chat-changes-toggle { flex: 1 1 auto; min-width: 0; display: inline-flex; align-items: center; gap: 7px; height: 28px; padding: 0 4px; border: none; border-radius: 5px; background: none; color: inherit; cursor: pointer; text-align: left; outline: none; }",
    ".oc-chat-changes-toggle:hover, .oc-chat-changes-toggle:focus-visible { background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
    ".oc-chat-changes-title { font-size: 12.5px; color: var(--vscode-descriptionForeground); white-space: nowrap; }",
    ".oc-chat-changes-toggle:hover .oc-chat-changes-title { color: var(--vscode-foreground); }",
    ".oc-chat-changes-totals { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-variant-numeric: tabular-nums; }",
    ".oc-chat-changes-totals .insertions { color: var(--vscode-chat-linesAddedForeground, var(--vscode-gitDecoration-addedResourceForeground, #3fb950)); }",
    ".oc-chat-changes-totals .deletions { color: var(--vscode-chat-linesRemovedForeground, var(--vscode-gitDecoration-deletedResourceForeground, #f85149)); }",
    ".oc-chat-changes-chev { font-size: 12px !important; color: var(--vscode-descriptionForeground); transition: transform 130ms ease; }",
    ".oc-chat-changes.is-expanded .oc-chat-changes-chev { transform: rotate(90deg); }",
    ".oc-chat-changes-review { flex: none; display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 9px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.3))); border-radius: 6px; background: color-mix(in srgb, var(--vscode-foreground) 4%, transparent); color: var(--vscode-descriptionForeground); font-size: 12px; cursor: pointer; }",
    ".oc-chat-changes-review:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 10%, transparent); }",
    ".oc-chat-changes-list { margin-top: 4px; padding-top: 4px; border-top: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.22)) 75%, transparent); }",
    ".oc-chat-changes-row, .oc-chat-changes-more { display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; box-sizing: border-box; border-radius: 5px; cursor: pointer; outline: none; }",
    ".oc-chat-changes-row:hover, .oc-chat-changes-row:focus-visible, .oc-chat-changes-more:hover { background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    ".oc-chat-changes-name { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; overflow: hidden; }",
    ".oc-chat-changes-row.is-deleted .label-name { text-decoration: line-through; opacity: 0.7; }",
    ".oc-chat-changes-counts { flex: none; display: flex; align-items: center; gap: 8px; font-size: 12px; font-variant-numeric: tabular-nums; }",
    ".oc-chat-changes-counts .insertions { text-align: right; color: var(--vscode-chat-linesAddedForeground, var(--vscode-gitDecoration-addedResourceForeground, #3fb950)); }",
    ".oc-chat-changes-counts .deletions { text-align: right; color: var(--vscode-chat-linesRemovedForeground, var(--vscode-gitDecoration-deletedResourceForeground, #f85149)); }",
    ".oc-chat-changes-more { border: none; background: none; color: var(--vscode-descriptionForeground); font-size: 12px; text-align: left; }",
    ".oc-chat-artifacts-more { display: inline-flex; align-items: center; gap: 2px; margin-top: 4px; padding: 2px 0; border: none; background: none; color: var(--vscode-descriptionForeground); font-size: 12px; cursor: pointer; }",
    ".oc-chat-artifacts-more:hover { color: var(--vscode-foreground); }",
    ".oc-turn-files .oc-chat-artifacts-list { display: flex !important; flex-direction: row !important; flex-wrap: wrap !important; gap: 8px !important; align-items: flex-start !important; margin: 2px 0 !important; }",
    /* ---- 1. Frameless Pure Image & Video (Kept intact per user feedback) ---- */
    ".oc-turn-files .oc-art-frameless-media { position: relative !important; display: inline-flex !important; flex-direction: column !important; width: fit-content !important; max-width: min(100%, 540px) !important; min-width: 140px !important; border-radius: 8px !important; overflow: hidden !important; border: none !important; padding: 0 !important; margin: 0 !important; background: transparent !important; box-shadow: 0 4px 18px rgba(0,0,0,0.22) !important; cursor: zoom-in !important; line-height: 0 !important; outline: none !important; transition: box-shadow 140ms ease !important; }",
    ".oc-turn-files .oc-art-frameless-media:hover { box-shadow: 0 8px 26px rgba(0,0,0,0.34) !important; }",
    ".oc-art-pure-img { display: block !important; max-width: 100% !important; max-height: 340px !important; width: auto !important; height: auto !important; border-radius: 8px !important; object-fit: contain !important; user-select: none !important; }",
    ".oc-art-pure-img.is-svg { min-width: 220px !important; }",
    ".oc-art-pure-video { display: block !important; max-width: 100% !important; max-height: 320px !important; width: auto !important; height: auto !important; border-radius: 8px !important; background: #0b0b0e !important; object-fit: contain !important; }",
    ".oc-media-play-badge { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 40px; height: 40px; border-radius: 50%; background: rgba(15,15,20,0.68); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); color: #fff; border: 1px solid rgba(255,255,255,0.26); display: flex; align-items: center; justify-content: center; font-size: 13px; pointer-events: none; transition: transform 130ms ease, background 130ms ease; line-height: 1; }",
    ".oc-art-frameless-media:hover .oc-media-play-badge { transform: translate(-50%, -50%) scale(1.06); background: var(--vscode-focusBorder, #0078d4); border-color: transparent; }",
    ".oc-media-hover-top { position: absolute; left: 0; right: 0; top: 0; z-index: 3; display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 6px 8px 12px 10px; background: linear-gradient(180deg, rgba(10,10,14,0.84) 0%, rgba(10,10,14,0.46) 58%, rgba(10,10,14,0) 100%); opacity: 1; pointer-events: none; line-height: 1.32; }",
    ".oc-media-hover-info { flex: 1 1 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 1.5px; pointer-events: none; }",
    ".oc-media-hover-name { font-size: 12px; font-weight: 600; color: #f8fafc; text-shadow: 0 1px 3px rgba(0,0,0,0.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".oc-media-hover-meta { font-size: 10.5px; color: rgba(226,232,240,0.9); text-shadow: 0 1px 2px rgba(0,0,0,0.75); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }",
    ".oc-media-hover-actions { flex: none; display: inline-flex; align-items: center; gap: 4px; pointer-events: auto; }",
    ".oc-media-glass-btn { width: 24px; height: 24px; border-radius: 5px; border: 1px solid rgba(255,255,255,0.2); background: rgba(18,18,24,0.68); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: #f8fafc !important; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font-size: 12px; transition: background 120ms ease, border-color 120ms ease; }",
    ".oc-media-glass-btn:hover { background: var(--vscode-focusBorder, #0078d4); border-color: rgba(255,255,255,0.35); color: #fff !important; }",
    /* ---- 2. Pure VS Code Minimalist Vector File Bar (All non-image/video files) ---- */
    /* ---- 1b. Inline Live HTML Sandboxed Preview Card ---- */
    ".oc-turn-files .oc-chat-artifact.oc-art-html-card { position: relative !important; display: flex !important; flex-direction: column !important; flex: 1 1 100% !important; width: 100% !important; max-width: 100% !important; height: auto !important; min-height: 36px !important; padding: 0 !important; margin: 0 !important; border-radius: 8px !important; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.26))) !important; background: var(--vscode-editor-background, #18181b) !important; box-shadow: 0 4px 16px rgba(0,0,0,0.18) !important; cursor: default !important; outline: none !important; overflow: hidden !important; animation: none !important; }",
    ".oc-turn-files .oc-chat-artifact.oc-art-html-card:hover { border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 48%, var(--vscode-chat-requestBorder, rgba(128,128,128,0.26))) !important; }",
    ".oc-art-html-head { flex: none; display: flex; align-items: center; gap: 8px; height: 36px; padding: 0 8px 0 11px; box-sizing: border-box; background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 84%, var(--vscode-foreground, #fff) 3.2%); border-bottom: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.2))); cursor: pointer; user-select: none; }",
    ".oc-art-html-card.is-collapsed .oc-art-html-head { border-bottom-color: transparent; }",
    ".oc-art-html-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 6px rgba(34,197,94,0.6); }",
    ".oc-art-html-actions { flex: none; display: inline-flex; align-items: center; gap: 2px; opacity: 1; }",
    ".oc-art-html-stage { position: relative; width: 100%; height: 320px; background: var(--vscode-editor-background, #141417); overflow: hidden; }",
    ".oc-art-html-card.is-collapsed .oc-art-html-stage { display: none !important; }",
    ".oc-art-html-stage iframe, .oc-art-html-stage .webview { position: relative !important; z-index: 1 !important; display: block !important; width: 100% !important; height: 100% !important; border: 0 !important; }",
    ".oc-art-html-placeholder { position: absolute; inset: 0; z-index: 2; background: var(--vscode-editor-background, #141417); display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 12px; color: var(--vscode-descriptionForeground); pointer-events: none; }",
    ".oc-art-html-lazy-btn { pointer-events: auto; padding: 5px 12px; border-radius: 5px; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.32)); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 78%, var(--vscode-foreground, #fff) 6%); color: var(--vscode-foreground); font-size: 12px; cursor: pointer; }",
    ".oc-art-html-lazy-btn:hover { border-color: var(--vscode-focusBorder, #0078d4); }",
    ".oc-turn-files .oc-chat-artifact.oc-vsc-file { position: relative !important; display: inline-flex !important; align-items: center !important; gap: 9px !important; height: 36px !important; min-height: 36px !important; max-height: 36px !important; box-sizing: border-box !important; min-width: 240px !important; max-width: 440px !important; flex: 1 1 280px !important; padding: 0 9px 0 11px !important; margin: 0 !important; border-radius: 6px !important; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.24))) !important; background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 82%, var(--vscode-foreground, #fff) 2.5%) !important; box-shadow: none !important; cursor: pointer !important; outline: none !important; overflow: hidden !important; transition: background 110ms ease, border-color 110ms ease !important; }",
    ".oc-turn-files .oc-chat-artifacts-list.is-single .oc-chat-artifact.oc-vsc-file { flex: 0 1 400px !important; }",
    ".oc-turn-files .oc-chat-artifact.oc-vsc-file:hover, .oc-turn-files .oc-chat-artifact.oc-vsc-file:focus-visible { border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 58%, transparent) !important; background: color-mix(in srgb, var(--vscode-list-hoverBackground, rgba(128,128,128,0.12)) 78%, var(--vscode-editor-background, #18181b) 22%) !important; }",
    ".oc-vsc-file-icon { flex: none; width: 16px; height: 16px; display: inline-flex; align-items: center; justify-content: center; color: var(--vscode-descriptionForeground); transition: color 110ms ease; }",
    ".oc-vsc-file:hover .oc-vsc-file-icon { color: var(--vscode-foreground); }",
    ".oc-vsc-file-icon:has(> img) { width: 20px; height: 20px; }",
    ".oc-vsc-file-icon svg { width: 15px; height: 15px; display: block; stroke: currentColor; fill: none; stroke-width: 1.35; stroke-linecap: round; stroke-linejoin: round; }",
    ".oc-vsc-file-icon.is-audio-btn { width: 22px; height: 22px; border-radius: 4px; border: 1px solid color-mix(in srgb, var(--vscode-foreground) 16%, transparent); cursor: pointer; }",
    ".oc-vsc-file-icon.is-audio-btn:hover { color: var(--vscode-focusBorder, #0078d4); border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 65%, transparent); background: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 10%, transparent); }",
    ".oc-vsc-file-texts { flex: 1 1 0; min-width: 0; display: flex; align-items: baseline; gap: 8px; overflow: hidden; }",
    ".oc-vsc-file-name { font-size: 12.5px; font-weight: 500; color: var(--vscode-foreground); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; flex: 0 1 auto; }",
    ".oc-vsc-file-spec { font-size: 11px; color: var(--vscode-descriptionForeground); opacity: 0.82; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; flex: 1 1 auto; min-width: 0; }",
    ".oc-vsc-file-actions { flex: none; display: inline-flex; align-items: center; gap: 2px; opacity: 1; pointer-events: auto; margin-left: auto; }",
    ".oc-vsc-file-actions:empty { display: none; }",
    ".oc-vsc-act-btn { width: 22px; height: 22px; border: none; border-radius: 4px; background: transparent; color: var(--vscode-descriptionForeground); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; font-size: 12.5px; transition: background 100ms ease, color 100ms ease; }",
    ".oc-vsc-act-btn:hover, .oc-vsc-act-btn:focus-visible { background: var(--vscode-toolbar-hoverBackground, rgba(128,128,128,0.22)); color: var(--vscode-foreground); }",
    ".oc-vsc-audio-progress { position: absolute; left: 0; bottom: 0; height: 2px; width: 0%; background: var(--vscode-focusBorder, #0078d4); pointer-events: none; transition: width 120ms linear; }",
    /* ---- 3. Horizontal Row-by-Row Web Sources (Minimalist VS Code Border & Rows) ---- */
    ".oc-chat-web-sources { margin: 2px 0; border-radius: 8px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.22))); background: color-mix(in srgb, var(--vscode-foreground) 2.2%, transparent); overflow: hidden; }",
    ".oc-web-sources-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 32px; padding: 0 10px; cursor: pointer; user-select: none; transition: background 120ms ease; }",
    ".oc-web-sources-bar:hover { background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
    ".oc-web-sources-bar-left { display: flex; align-items: center; gap: 8px; min-width: 0; }",
    ".oc-web-favicon-stack { display: inline-flex; align-items: center; flex: none; }",
    ".oc-web-favicon-chip { width: 17px; height: 17px; border-radius: 50%; background: var(--vscode-editor-background, #18181b); border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.34)) 80%, transparent); display: inline-flex; align-items: center; justify-content: center; overflow: hidden; margin-left: -5px; flex: none; font-size: 9px; font-weight: 600; color: var(--vscode-descriptionForeground); }",
    ".oc-web-favicon-chip:first-child { margin-left: 0; }",
    ".oc-web-favicon-chip img { width: 11px; height: 11px; border-radius: 2px; object-fit: contain; display: block; }",
    ".oc-web-sources-label { font-size: 12px; font-weight: 500; color: var(--vscode-foreground); opacity: 0.9; white-space: nowrap; }",
    ".oc-web-sources-count { font-size: 11px; line-height: 18px; padding: 0 7px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-foreground) 7%, transparent); color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; white-space: nowrap; }",
    ".oc-web-sources-chevron { font-size: 12px !important; color: var(--vscode-descriptionForeground); opacity: 0.72; flex: none; }",
    ".oc-web-sources-list { display: flex; flex-direction: column; gap: 2px; padding: 5px 6px 6px; border-top: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.22)) 65%, transparent); }",
    ".oc-web-source-row { display: flex; align-items: flex-start; gap: 9px; padding: 6px 8px; border-radius: 6px; text-decoration: none !important; color: inherit !important; background: transparent; transition: background 110ms ease; cursor: pointer; min-width: 0; }",
    ".oc-web-source-row:hover { background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    ".oc-web-source-icon { width: 18px; height: 18px; margin-top: 1px; border-radius: 4px; background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); border: 1px solid color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.24)) 70%, transparent); display: inline-flex; align-items: center; justify-content: center; overflow: hidden; flex: none; font-size: 9.5px; font-weight: 600; color: var(--vscode-descriptionForeground); }",
    ".oc-web-source-icon img { width: 13px; height: 13px; border-radius: 2px; object-fit: contain; display: block; }",
    ".oc-web-source-texts { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }",
    ".oc-web-source-title { font-size: 12.5px; font-weight: 500; line-height: 1.35; color: var(--vscode-foreground); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-web-source-sub { font-size: 11px; line-height: 1.35; color: var(--vscode-descriptionForeground); opacity: 0.78; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-web-source-idx { flex: none; margin-top: 2px; font-size: 10.5px; line-height: 1.3; color: var(--vscode-descriptionForeground); opacity: 0.52; font-variant-numeric: tabular-nums; }",
    ".oc-web-sources-more { display: flex; align-items: center; justify-content: center; gap: 4px; width: calc(100% - 12px); margin: 2px 6px 6px; padding: 4px 8px; border-radius: 6px; border: 1px dashed color-mix(in srgb, var(--vscode-widget-border, rgba(128,128,128,0.3)) 85%, transparent); background: transparent; color: var(--vscode-descriptionForeground); font-size: 11.5px; cursor: pointer; transition: background 110ms ease, color 110ms ease; }",
    ".oc-web-sources-more:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
    /* ---- 4. Related Files Bar & Pills ---- */
    ".oc-chat-related { border-radius: 6px; border: 1px solid var(--vscode-chat-requestBorder, var(--vscode-widget-border, rgba(128,128,128,0.24))); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 75%, transparent); overflow: hidden; }",
    ".oc-related-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 28px; padding: 0 10px; cursor: pointer; user-select: none; }",
    ".oc-related-bar:hover { background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
    ".oc-related-bar-left { display: flex; align-items: center; gap: 6px; min-width: 0; color: var(--vscode-descriptionForeground); font-size: 12px; }",
    ".oc-related-bar-icon.codicon { font-size: 13px !important; opacity: 0.85; }",
    ".oc-related-count { font-size: 11px; padding: 0 6px; border-radius: 999px; background: color-mix(in srgb, var(--vscode-badge-background, rgba(128,128,128,0.2)) 45%, transparent); color: var(--vscode-descriptionForeground); font-variant-numeric: tabular-nums; }",
    ".oc-related-pills { display: flex; flex-wrap: wrap; gap: 5px; padding: 2px 10px 8px; }",
    ".oc-related-pill { display: inline-flex; align-items: center; gap: 5px; max-width: 280px; height: 24px; padding: 0 7px 0 5px; border-radius: 5px; border: 1px solid var(--vscode-chat-requestBorder, rgba(128,128,128,0.22)); background: color-mix(in srgb, var(--vscode-editor-background, #18181b) 80%, transparent); cursor: pointer; outline: none; transition: border-color 110ms ease, background 110ms ease; }",
    ".oc-related-pill:hover, .oc-related-pill:focus-visible { border-color: color-mix(in srgb, var(--vscode-focusBorder, #0078d4) 55%, transparent); background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); }",
    ".oc-related-pill-label { display: inline-flex; align-items: center; min-width: 0; overflow: hidden; font-size: 12px; }",
    ".oc-related-pill-dir { flex: none; font-size: 10.5px; color: var(--vscode-descriptionForeground); opacity: 0.7; max-width: 96px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }",
    ".oc-related-more { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 5px; border: 1px dashed rgba(128,128,128,0.26); background: transparent; color: var(--vscode-descriptionForeground); font-size: 11px; cursor: pointer; }",
    ".oc-related-more:hover { color: var(--vscode-foreground); background: color-mix(in srgb, var(--vscode-foreground) 5%, transparent); }",
    ".interactive-session .allde-chat-activity.kind-artifacts:not(.state-error) { display: none; }"
  ].join("\n");
  (doc.head || doc.documentElement).appendChild(st);
}

var ChatOcArtifactsContentPart = class extends Disposable {
  constructor(content2, context2, fileService, editorService, commandService, hoverService, workspaceContextService, instantiationService, themeService, chatService, openerService, webviewService) {
    super();
    this.content = content2;
    this._context = context2;
    this.fileService = fileService;
    this.editorService = editorService;
    this.commandService = commandService;
    this.hoverService = hoverService;
    this.workspaceContextService = workspaceContextService;
    this.instantiationService = instantiationService;
    this.chatService = chatService;
    this.openerService = openerService;
    this.webviewService = webviewService;
    this._onDidChangeHeight = this._register(new Emitter());
    this.onDidChangeHeight = this._onDidChangeHeight.event;
    this._heightRaf = 0;
    this._lastReportedHeight = -1;
    this._htmlPreviewStore = this._register(new DisposableStore());
    this._htmlPreviewRemounts = new Set();
    this._htmlCollapsedKeys = /* @__PURE__ */ new Set();
    this._artifactsExpanded = false;
    this._changesExpanded = false;
    this._webSourcesCollapsed = true;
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
    // allde-chat-footer-cache-20261217: 命中缓存就直接用上次算好的产物 / 相关文件，首帧即最终 DOM；界面状态随回复恢复。
    const ocFolders = (workspaceContextService?.getWorkspace?.()?.folders ?? []).map((f) => String(f?.uri ?? "")).join("|");
    this._ocUiKey = `${String(content2.sessionResource ?? "")}::${content2.requestId}`;
    this._ocCacheKey = `${ocFooterCacheKey(content2)}::${ocFooterHash(ocFolders)}`;
    this._ocBaseArtifacts = this._artifacts;
    const ocCached = ocFooterCacheGet(this._ocCacheKey);
    const ocUi = OC_FOOTER_UI.get(this._ocUiKey);
    if (ocUi) {
      this._artifactsExpanded = !!ocUi.artifactsExpanded; this._changesExpanded = !!ocUi.changesExpanded;
      this._webSourcesCollapsed = !!ocUi.webSourcesCollapsed; this._webSourcesShowAll = !!ocUi.webSourcesShowAll;
      this._relatedCollapsed = !!ocUi.relatedCollapsed; this._relatedExpanded = !!ocUi.relatedExpanded;
      for (const k of ocUi.htmlCollapsedKeys ?? []) this._htmlCollapsedKeys.add(k);
    }
    if (ocCached) {
      this._artifacts = ocCached.artifacts;
      this._relatedFiles = ocCached.related;
      this._ocRenderedSig = ocCached.sig;
    }
    this._objectUrls = [];
    this._activeAudios = [];
    this.domNode = $(".oc-turn-files");
    // allde-chat-footer-cache-20261217: 缓存失效（内容变了）时先按上次高度占位，算完再放开，避免虚拟列表高度估算来回抖。
    if (ocUi?.height > 0) this.domNode.style.minHeight = `${ocUi.height}px`;
    installOcRichArtifactStyle(this.domNode.ownerDocument);
    this._webSourcesNode = this.domNode.appendChild($(".oc-chat-web-sources"));
    this._artifactsNode = this.domNode.appendChild($(".oc-chat-artifacts"));
    this._changesNode = this.domNode.appendChild($(".oc-chat-changes"));
    this._relatedNode = this.domNode.appendChild($(".oc-chat-related"));
    this._register(createFileIconThemableTreeContainerScope(this.domNode, themeService));
    this._labels = this._register(instantiationService.createInstance(ResourceLabels, { onDidChangeVisibility: () => Disposable.None }));
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(() => this._notifyHeightChanged());
      ro.observe(this.domNode);
      this._register(toDisposable(() => ro.disconnect()));
    }
    this._register(toDisposable(() => {
      try { this._ocSaveUi(); } catch {}
      if (this._heightRaf) { try { mainWindow.cancelAnimationFrame(this._heightRaf); } catch {} this._heightRaf = 0; }
      for (const a of this._activeAudios) { try { a.pause(); a.src = ""; } catch {} }
      for (const url of this._objectUrls) { try { URL.revokeObjectURL(url); } catch {} }
    }));
    this._renderWebSources();
    const baseEdits = this._edits;
    const session = this.chatService?.getSession?.(content2.sessionResource)?.editingSession;
    const requestDiffs = session?.getDiffsForFilesInRequest?.(content2.requestId);
    let previous;
    this._register(autorun(reader => {
      const diffs = requestDiffs?.read(reader) ?? [];
      const edits = ocMergeRequestEdits(baseEdits, diffs);
      const receipt = !edits.length && !diffs.some(d => d.identical) ? content2.editReceipt : void 0;
      const key = JSON.stringify([receipt, edits.map(e => [ocUriKey(e.uri), e.added, e.removed])]);
      if (key === previous) return;
      const refreshRelated = previous !== void 0;
      previous = key;
      this._editReceipt = receipt;
      this._edits = edits;
      this._renderChanges();
      if (refreshRelated) this._renderRelatedFiles();
      this._syncWrapperVisibility();
    }));
    this._renderArtifacts();
    this._renderRelatedFiles();
    this._syncWrapperVisibility();
    if (!ocCached) {
      void this._resolveAllFiles(false);
    } else if (Date.now() - ocCached.checkedAt > OC_FOOTER_REVALIDATE_MS) {
      ocCached.checkedAt = Date.now();
      this._register(ocFooterIdle(this.domNode.ownerDocument?.defaultView ?? mainWindow, () => { if (!this._store.isDisposed) void this._resolveAllFiles(true); }, 4e3));
    }
  }
  _notifyHeightChanged() {
    if (this._store.isDisposed || this._heightRaf) return;
    this._heightRaf = mainWindow.requestAnimationFrame(() => {
      this._heightRaf = 0;
      if (this._store.isDisposed) return;
      if (!this.domNode.isConnected) return;
      const h = this.domNode.offsetHeight;
      if (h !== this._lastReportedHeight) {
        this._lastReportedHeight = h;
        this._onDidChangeHeight.fire();
      }
    });
  }
  _syncWrapperVisibility() {
    const hasAny = this._webSources.length > 0 || this._artifacts.length > 0 || this._edits.length > 0 || !!this._editReceipt || this._relatedFiles.length > 0;
    this.domNode.style.display = hasAny ? "" : "none";
    this._notifyHeightChanged();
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
  /** allde-chat-footer-cache-20261217: 并行 stat（同一路径只 stat 一次），再按原来的顺序规则挑出产物与相关文件。不碰 DOM。 */
  async _ocComputeFiles() {
    const statOf = /* @__PURE__ */ new Map();
    const stat = (u) => {
      const k = ocUriKey(u);
      let p = statOf.get(k);
      if (!p) {
        p = this.fileService.stat(u).then((s) => s, () => null);
        statOf.set(k, p);
      }
      return p;
    };
    const presented = this._presented;
    const presentedStats = await Promise.all(presented.map((a) => stat(a.uri)));
    if (this._store.isDisposed) return null;
    const found = [];
    const seenArt = /* @__PURE__ */ new Set();
    presented.forEach((a, i) => {
      const st = presentedStats[i];
      if (!st) {
        // A delivered path may have moved since the conversation was saved. Keep a passive record,
        // not a guessed replacement or a runnable card for a file that could not be verified.
        if (a.presented === true && a.uri?.scheme === "file" && !a.uri.authority) {
          seenArt.add(ocUriKey(a.uri));
          found.push({ uri: a.uri, name: ocArtifactBaseName(a.uri.fsPath), title: a.title || "", unavailable: true });
        }
        return;
      }
      if (st.isDirectory) return;
      seenArt.add(ocUriKey(st.resource));
      found.push({ uri: st.resource, size: st.size, mtime: Number(st.mtime ?? 0) || 0, name: ocArtifactBaseName(st.resource.fsPath), title: a.title || "", presented: a.presented === true });
    });
    // collab-avatar-20261224: 协作成员发言头部的小头像（collab-team/avatars-md/*.svg）不是产物，不出大图卡
    const ocIsAvatarMd = (u) => /[\\/]collab-team[\\/]avatars-md[\\/]/i.test(String(u?.fsPath || u?.path || ""));
    const artifacts = (found.length ? found : this._ocBaseArtifacts).filter((a) => !ocIsAvatarMd(a.uri) && (a.presented === true || !ocIsNoisyDisplayPath(a.uri)));
    const excluded = /* @__PURE__ */ new Set([
      ...this._edits.map((e) => ocUriKey(e.uri)),
      ...artifacts.map((a) => ocUriKey(a.uri))
    ]);
    const relatedLists = [
      ...this._relatedUris.map((u) => [u]),
      ...this._candidates.map((c) => this._candidateToUris(c))
    ].map((uris) => uris.filter((u) => u && u.scheme === "file" && !ocIsNoisyDisplayPath(u)));
    const relatedCount = this._relatedUris.length;
    await Promise.all(relatedLists.flat().filter((u) => !excluded.has(ocUriKey(u))).map((u) => stat(u)));
    if (this._store.isDisposed) return null;
    const related = [];
    for (let i = 0; i < relatedLists.length && related.length < 20; i++) {
      for (const u of relatedLists[i]) {
        if (related.length >= 20) break;
        const k = ocUriKey(u);
        if (excluded.has(k)) { if (i < relatedCount) break; continue; }
        const st = await stat(u);
        if (!st || st.isDirectory) continue;
        const rk = ocUriKey(st.resource);
        if (excluded.has(rk)) continue;
        excluded.add(rk);
        const fsP = String(st.resource.fsPath || "");
        const segs = fsP.replace(/\\/g, "/").split("/").filter(Boolean);
        const parentDir = segs.length >= 2 ? segs[segs.length - 2] : "";
        related.push({ uri: st.resource, name: ocArtifactBaseName(fsP), parentDir });
        break;
      }
    }
    return { artifacts, related };
  }
  async _resolveAllFiles(background) {
    const res = await this._ocComputeFiles();
    if (!res || this._store.isDisposed) return;
    const sig = JSON.stringify([
      res.artifacts.map((a) => [ocUriKey(a.uri), a.size ?? -1, a.mtime ?? 0, !!a.unavailable, a.title || "", !!a.presented]),
      res.related.map((x) => [ocUriKey(x.uri), x.parentDir])
    ]);
    ocFooterLru(OC_FOOTER_CACHE, this._ocCacheKey, { artifacts: res.artifacts, related: res.related, sig, checkedAt: Date.now() }, OC_FOOTER_CACHE_MAX);
    if (!this._ocPendingMedia) this.domNode.style.minHeight = "";
    if (sig === this._ocRenderedSig) return; // 文件状态没变：不动 DOM，高度不跳
    this._ocRenderedSig = sig;
    if (res.artifacts !== this._artifacts) {
      this._artifacts = res.artifacts;
      this._renderArtifacts();
    }
    this._relatedFiles = res.related;
    this._renderRelatedFiles();
    this._syncWrapperVisibility();
  }
  _ocSaveUi() {
    ocFooterLru(OC_FOOTER_UI, this._ocUiKey, {
      artifactsExpanded: this._artifactsExpanded, changesExpanded: this._changesExpanded,
      webSourcesCollapsed: this._webSourcesCollapsed, webSourcesShowAll: this._webSourcesShowAll,
      relatedCollapsed: this._relatedCollapsed, relatedExpanded: this._relatedExpanded,
      htmlCollapsedKeys: [...this._htmlCollapsedKeys], height: this._lastReportedHeight
    }, OC_FOOTER_CACHE_MAX);
  }
  onDidRemount() {
    this._htmlPreviewRemounts.forEach((remount) => remount());
    this._lastReportedHeight = -1;
    this._notifyHeightChanged();
  }
  _renderArtifacts() {
    const files = this.fileService;
    publishCompanionFiles(this.content, this._artifacts, item => ocFooterReadFile(files, item, { limits: { size: 30 * 1024 * 1024 } }), this.webviewService);
    const node = this._artifactsNode;
    this._mediaGeneration = (this._mediaGeneration || 0) + 1;
    for (const a of this._activeAudios.splice(0)) {try{a.pause();a.src="";}catch{}}
    for (const url of this._objectUrls.splice(0)) {try{URL.revokeObjectURL(url);}catch{}}
    this._htmlPreviewStore.clear();
    this._renderedHtmlCount = 0;
    clearNode(node);
    installOcRichArtifactStyle(this.domNode.ownerDocument);
    const items = this._artifacts;
    node.style.display = items.length ? "" : "none";
    this._ocPendingMedia = 0;
    if (!items.length) { this.domNode.style.minHeight = ''; this._notifyHeightChanged(); return; }
    const list2 = node.appendChild($(".oc-chat-artifacts-list"));
    list2.classList.toggle("is-single", items.length === 1);
    const shown = this._artifactsExpanded ? items : items.slice(0, OC_ARTIFACT_COLLAPSED);
    shown.forEach((item, index2) => {
      const previous = list2.lastElementChild;
      this._renderArtifactCard(list2, item, index2);
      const card = list2.lastElementChild;
      if (card && card !== previous && !item.unavailable) markPreviewResource(card, item.uri, false);
    });
    if (!this._ocPendingMedia) this.domNode.style.minHeight = '';
    ocHideInlineDupMedia(this);
    this._notifyHeightChanged();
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
  _createMinimalVectorGlyph(doc, kind, playing = false) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = doc.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("aria-hidden", "true");
    const el = (tag, attrs) => {
      const n = doc.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
      svg.appendChild(n);
      return n;
    };
    if (kind === "app") {
      el("rect", {x:"1.5",y:"2.5",width:"13",height:"11",rx:"1.8"});
      el("line", {x1:"2",y1:"6.1",x2:"14",y2:"6.1"});
      el("path", {d:"M4 4.4h.1m1.8 0H6"});
    } else if (kind === "code") {
      el("polyline", { points: "5.2 4.5 2 8 5.2 11.5" });
      el("polyline", { points: "10.8 4.5 14 8 10.8 11.5" });
      el("line", { x1: "9.1", y1: "3.2", x2: "6.9", y2: "12.8" });
    } else if (kind === "table") {
      el("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.5" });
      el("line", { x1: "2", y1: "6.2", x2: "14", y2: "6.2" });
      el("line", { x1: "2", y1: "9.8", x2: "14", y2: "9.8" });
      el("line", { x1: "6.3", y1: "2.5", x2: "6.3", y2: "13.5" });
    } else if (kind === "zip") {
      el("rect", { x: "2.5", y: "2.2", width: "11", height: "11.6", rx: "1.5" });
      el("line", { x1: "8", y1: "2.5", x2: "8", y2: "8.8", "stroke-dasharray": "1.4 1.4" });
      el("rect", { x: "6.6", y: "9.2", width: "2.8", height: "2.3", rx: "0.5" });
    } else if (kind === "web") {
      el("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.5" });
      el("line", { x1: "2", y1: "5.8", x2: "14", y2: "5.8" });
      el("line", { x1: "4.2", y1: "4.15", x2: "4.25", y2: "4.15" });
      el("line", { x1: "6.2", y1: "4.15", x2: "6.25", y2: "4.15" });
    } else if (kind === "av") {
      if (playing) {
        el("line", { x1: "6", y1: "4.5", x2: "6", y2: "11.5" });
        el("line", { x1: "10", y1: "4.5", x2: "10", y2: "11.5" });
      } else {
        el("polygon", { points: "5.6 4.2 12 8 5.6 11.8" });
      }
    } else if (kind === "doc") {
      el("path", { d: "M3.5 2h6.2L13 5.3V13a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" });
      el("polyline", { points: "9.5 2 9.5 5.5 13 5.5" });
      el("line", { x1: "5.2", y1: "8.3", x2: "10.8", y2: "8.3" });
      el("line", { x1: "5.2", y1: "10.9", x2: "9.0", y2: "10.9" });
    } else {
      el("path", { d: "M3.5 2h6.2L13 5.3V13a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z" });
      el("polyline", { points: "9.5 2 9.5 5.5 13 5.5" });
    }
    return svg;
  }
  _bindCardOpenHandlers(el, openPreviewWithPlaylist, openInEditorOrOs) {
    this._register(addDisposableListener(el, "click", (ev) => {
      if (ev.target!==el && ev.target?.closest?.("button,a,input")) return;
      if (ocFpIsPlainOpen(ev)) { EventHelper.stop(ev, true); openPreviewWithPlaylist(ev); return; }
      openInEditorOrOs(ev);
    }));
    this._register(addDisposableListener(el, "mousedown", (ev) => { if (ev.button === 1) ev.preventDefault(); }));
    this._register(addDisposableListener(el, "auxclick", (ev) => {
      if (ev.button !== 1) return;
      ev.preventDefault(); ev.stopPropagation(); openInEditorOrOs();
    }));
    this._register(addDisposableListener(el, "keydown", (e) => {
      if (e.target===el && !e.repeat && (e.key === "Enter" || e.key === " ")) { EventHelper.stop(e, true); openPreviewWithPlaylist(e); }
    }));
  }
  _renderArtifactCard(list2, item, index2) {
    const doc = list2.ownerDocument, generation = this._mediaGeneration;
    if (item.unavailable) {
      const row=list2.appendChild($("div.oc-chat-artifact.oc-vsc-file"));row.title=item.uri.fsPath;
      row.style.cursor="default";const icon=row.appendChild($("span.oc-vsc-file-icon"));
      icon.classList.add(...ThemeIcon.asClassNameArray(Codicon.warning));
      row.appendChild($("span.oc-vsc-file-name")).textContent=item.title||item.name;
      row.appendChild($("span.oc-vsc-file-spec")).textContent="文件已移动或暂不可访问";
      return;
    }
    const ext = ocArtifactExt(item.name);
    const isImage = OC_ARTIFACT_IMAGE_EXT.has(ext);
    const isHtml = OC_ART_HTML_EXT.has(ext);
    const isTable = OC_ART_TABLE_EXT.has(ext);
    const isAudio = OC_ART_AUDIO_EXT.has(ext);
    const isVideo = OC_ART_VIDEO_EXT.has(ext);
    const isZip = ext === "zip" || ext === "vsix" || ext === "jar";
    const isText = OC_ARTIFACT_TEXT_EXT.has(ext);
    const badgeKind = ocArtBadgeKind(ext);
    const sizeLabel = ocFormatArtifactSize(item.size);

    const isOffice = ext === "xlsx" || ext === "docx" || ext === "pptx";
    const deliveredApp = item.presented === true && ocPresentedExeUri(item.uri);
    const reveal = () => { void this.commandService.executeCommand("revealFileInOS", item.uri); };
    const openInEditorOrOs = () => {
      if (!isImage && !isText && ext !== "pdf" && !isOffice) {
        void this.commandService.executeCommand("revealFileInOS", item.uri);
      } else if ((isOffice || ext === "pdf") && ocPreviewFile(item.uri, this._artifacts.map((a) => a.uri))) {
        return;
      } else {
        void this.editorService.openEditor({ resource: item.uri, options: { preserveFocus: false } });
      }
    };
    const openPreviewWithPlaylist = (ev) => {
      if (ext === "exe") { if (deliveredApp) void ocAskToOpenPresentedExe(ev,item.uri,this.instantiationService); else reveal(); return; }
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

      const mediaFallback = (reason) => {
        if (this._store.isDisposed || this._mediaGeneration!==generation || wrap.querySelector(".oc-media-fallback")) return;
        wrap.querySelector("img.oc-art-pure-img,video.oc-art-pure-video")?.remove();
        wrap.querySelector(".oc-media-play-badge")?.remove();
        const info=doc.createElement("div");info.className="oc-media-fallback";
        info.style.cssText="display:flex;align-items:center;gap:8px;padding:10px 12px;min-height:34px;color:var(--vscode-descriptionForeground);overflow-wrap:anywhere";
        const icon=doc.createElement("span");icon.style.cssText="width:18px;height:18px;flex:none";
        icon.classList.add(...ThemeIcon.asClassNameArray(Codicon.fileMedia));
        const text=doc.createElement("span");text.textContent=(item.title||item.name)+" · "+reason;
        info.append(icon,text);wrap.appendChild(info);wrap.setAttribute("aria-label",text.textContent);
        this._notifyHeightChanged();
      };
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
        // A send can recycle the entire previous reply, including its blob URLs.
        // Keep the last measured height until all the new image nodes settle.
        this._ocPendingMedia++;
        let settled = false;
        const settledImage = () => {
          if (settled || this._store.isDisposed || generation !== this._mediaGeneration) return;
          settled = true;
          if (--this._ocPendingMedia === 0) this.domNode.style.minHeight = '';
          this._lastReportedHeight = -1;
          this._notifyHeightChanged();
        };
        ocFooterReadFile(this.fileService,item,{limits:{size:30*1024*1024}}).then((data) => {
          if (this._store.isDisposed || this._mediaGeneration!==generation) return;
          const mime = ext === "svg" ? "image/svg+xml" : ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : `image/${ext}`;
          const url = URL.createObjectURL(new Blob([data.value.buffer], { type: mime }));
          this._objectUrls.push(url);
          const img = doc.createElement("img");
          img.className = ext === "svg" ? "oc-art-pure-img is-svg" : "oc-art-pure-img";
          img.alt = item.name;
          img.onerror = () => { settledImage(); mediaFallback("图片无法预览"); };
          img.onload = () => {
            settledImage();
            this._notifyHeightChanged();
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
        }).catch(() => { settledImage(); mediaFallback("图片暂时无法读取"); });
      } else {
        const vid = doc.createElement("video");
        vid.className = "oc-art-pure-video";
        vid.preload = "metadata";
        vid.onerror = () => mediaFallback("视频无法预览");
        vid.muted = true;
        vid.playsInline = true;
        vid.onloadedmetadata = () => {
          const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? `${Math.floor(vid.duration / 60)}:${String(Math.floor(vid.duration % 60)).padStart(2, "0")}` : "";
          const dim = vid.videoWidth && vid.videoHeight ? `${vid.videoWidth}×${vid.videoHeight}` : "";
          setMediaMeta([(ext || "MP4").toUpperCase(), dim, dur, sizeLabel]);
          this._notifyHeightChanged();
        };
        try {
          vid.src = FileAccess.asBrowserUri(item.uri).toString(true);
        } catch { queueMicrotask(() => mediaFallback("视频暂时无法读取")); }
        const playBadge = wrap.appendChild($(".oc-media-play-badge"));
        playBadge.textContent = "▶";
        wrap.insertBefore(vid, hoverTop);
      }

      this._bindCardOpenHandlers(wrap, openPreviewWithPlaylist, openInEditorOrOs);
      return;
    }

    // ---- 1b. Inline Live HTML Sandboxed Preview Card ----
    if (isHtml && item.size > 0 && item.size <= 15 * 1024 * 1024 && this.webviewService) {
      const cardStore = new DisposableStore();
      this._htmlPreviewStore.add(cardStore);
      const htmlOrd = ++this._renderedHtmlCount;
      const uriKey = ocUriKey(item.uri);
      let collapsed = this._htmlCollapsedKeys.has(uriKey);

      const card = list2.appendChild($("div.oc-chat-artifact.oc-art-html-card"));
      card.classList.toggle("is-collapsed", collapsed);
      const head = card.appendChild($(".oc-art-html-head"));
      head.tabIndex = 0;
      head.setAttribute("role", "button");
      head.setAttribute("aria-label", item.title || item.name);

      head.appendChild($("span.oc-art-html-dot"));
      const iconSlot = head.appendChild($("span.oc-vsc-file-icon"));
      iconSlot.appendChild(this._createMinimalVectorGlyph(doc, "web", false));
      void ocDecorateArtifactIcon(iconSlot,item.uri,this.instantiationService,()=>!cardStore.isDisposed);

      const texts = head.appendChild($(".oc-vsc-file-texts"));
      const nameSpan = texts.appendChild($("span.oc-vsc-file-name"));
      nameSpan.textContent = item.title || item.name;
      const specSpan = texts.appendChild($("span.oc-vsc-file-spec"));
      const extUpper = (OC_ART_LANG_NAMES[ext] || ext || "HTML").toUpperCase();
      const setHtmlSpec = (detail, curSizeLabel = sizeLabel) => {
        specSpan.textContent = [extUpper, detail, curSizeLabel].filter(Boolean).join(" · ");
      };
      setHtmlSpec("");

      const actions = head.appendChild($(".oc-art-html-actions"));
      const mkHtmlAct = (codicon, tip, fn) => {
        const b = actions.appendChild($("button.oc-vsc-act-btn"));
        b.type = "button";
        b.classList.add(...ThemeIcon.asClassNameArray(codicon));
        b.setAttribute("aria-label", tip);
        cardStore.add(this.hoverService.setupDelayedHover(b, () => ({ content: b.dataset.ocTip || tip })));
        cardStore.add(addDisposableListener(b, "click", (e) => { EventHelper.stop(e, true); fn(b); }));
        return b;
      };

      const stage = card.appendChild($(".oc-art-html-stage"));
      const placeholder = stage.appendChild($(".oc-art-html-placeholder"));
      placeholder.textContent = "正在加载预览…";

      const dirUri = item.uri.with({ path: item.uri.path.slice(0, item.uri.path.lastIndexOf("/") + 1) || "/", query: "", fragment: "" });
      const wsRoots = (this.workspaceContextService?.getWorkspace?.()?.folders ?? []).map((f) => f?.uri).filter(Boolean);
      const localRoots = [dirUri, ...wsRoots];

      let lazyPending = htmlOrd > 3;
      const preview = cardStore.add(ocCreateInlineHtmlPreview({
        stage, placeholder,
        read: async () => {
          const raw = await this.fileService.readFile(item.uri);
          const text = raw.value.toString();
          return { html: ocInjectHtmlBase(text, asWebviewUri(dirUri).toString(true)),
            lines: text ? text.split(/\r?\n/).length : 0, size: ocFormatArtifactSize(raw.value.byteLength || item.size) };
        },
        onRead: ({ lines, size }) => setHtmlSpec(lines ? `${lines} 行` : "", size),
        onMounted: () => this._notifyHeightChanged(),
        create: () => this.webviewService.createWebviewElement({
          title: item.title || item.name, providedViewType: "allde.artifactHtmlPreview",
          options: { purpose: "chatOutputItem", enableFindWidget: false, tryRestoreScrollPosition: false },
          contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: localRoots }, extension: void 0
        })
      }));
      const mountOrReloadHtml = () => {
        if (collapsed || cardStore.isDisposed) return;
        lazyPending = false; void preview.reload();
      };
      const remount = () => { if (!collapsed && !lazyPending) preview.remount(); };
      this._htmlPreviewRemounts.add(remount);
      cardStore.add(toDisposable(() => this._htmlPreviewRemounts.delete(remount)));
      mkHtmlAct(Codicon.refresh, "刷新预览", (button) => {
        preview.clickFeedback(button);
        if (collapsed) collapseBtn.click(); else mountOrReloadHtml();
      });
      const collapseBtn = mkHtmlAct(collapsed ? Codicon.chevronDown : Codicon.chevronUp, collapsed ? "展开预览" : "收起预览", (btn) => {
        collapsed = !collapsed;
        if (collapsed) this._htmlCollapsedKeys.add(uriKey);
        else this._htmlCollapsedKeys.delete(uriKey);
        card.classList.toggle("is-collapsed", collapsed);
        btn.classList.remove(...ThemeIcon.asClassNameArray(Codicon.chevronUp), ...ThemeIcon.asClassNameArray(Codicon.chevronDown));
        btn.classList.add(...ThemeIcon.asClassNameArray(collapsed ? Codicon.chevronDown : Codicon.chevronUp));
        btn.dataset.ocTip = collapsed ? "展开预览" : "收起预览";
        btn.setAttribute("aria-label", btn.dataset.ocTip);
        if (collapsed) preview.suspend(); else mountOrReloadHtml();
        this._notifyHeightChanged();
      });
      collapseBtn.dataset.ocTip = collapsed ? "展开预览" : "收起预览";
      mkHtmlAct(Codicon.splitHorizontal, "在右侧分栏打开实时画布", () => { void this.commandService.executeCommand("allde.openLivePreviewBeside", item.uri); });
      mkHtmlAct(Codicon.screenFull, "大窗全屏预览", () => openPreviewWithPlaylist());
      mkHtmlAct(Codicon.copy, "复制文件路径", () => { void navigator.clipboard?.writeText(item.uri.fsPath); });
      mkHtmlAct(Codicon.folderOpened, "在资源管理器中显示", () => { void this.commandService.executeCommand("revealFileInOS", item.uri); });
      mkHtmlAct(Codicon.goToFile, "在编辑器中打开源码", () => openInEditorOrOs());

      cardStore.add(this.hoverService.setupDelayedHover(texts, () => ({
        content: [item.title && item.title !== item.name ? `${item.title} (${item.name})` : item.name, specSpan.textContent, item.uri.fsPath].filter(Boolean).join("\n")
      })));

      cardStore.add(addDisposableListener(head, "click", (ev) => {
        if (ocFpIsPlainOpen(ev)) { EventHelper.stop(ev, true); openPreviewWithPlaylist(); return; }
        openInEditorOrOs();
      }));
      cardStore.add(addDisposableListener(head, "mousedown", (ev) => { if (ev.button === 1) ev.preventDefault(); }));
      cardStore.add(addDisposableListener(head, "auxclick", (ev) => {
        if (ev.button !== 1) return;
        ev.preventDefault(); ev.stopPropagation(); openInEditorOrOs();
      }));
      cardStore.add(addDisposableListener(head, "keydown", (e) => {
        if (e.target === head && (e.key === "Enter" || e.key === " ")) { EventHelper.stop(e, true); openPreviewWithPlaylist(); }
      }));

      if (typeof this._context?.onDidChangeVisibility === "function") {
        cardStore.add(this._context.onDidChangeVisibility((visible) => { if (visible) remount(); }));
      }

      if (typeof this.fileService.onDidFilesChange === "function") {
        let hotTimer = null;
        cardStore.add(this.fileService.onDidFilesChange((ev) => {
          if (!ev.affects(dirUri)) return;
          if (hotTimer) clearTimeout(hotTimer);
          hotTimer = setTimeout(() => {
            hotTimer = null;
            if (!collapsed && !lazyPending) mountOrReloadHtml();
          }, 180);
        }));
        cardStore.add(toDisposable(() => { if (hotTimer) clearTimeout(hotTimer); }));
      }

      if (lazyPending) {
        placeholder.textContent = "";
        const lazyBtn = placeholder.appendChild($("button.oc-art-html-lazy-btn"));
        lazyBtn.type = "button";
        lazyBtn.textContent = "点击加载内联实时预览";
        cardStore.add(addDisposableListener(lazyBtn, "click", (ev) => {
          EventHelper.stop(ev, true);
          placeholder.textContent = "正在加载预览…";
          mountOrReloadHtml();
        }));
        ocFooterReadFile(this.fileService, item, { length: 32 * 1024 }).then((d) => {
          if (cardStore.isDisposed || this._store.isDisposed) return;
          const ln = d.value.toString().split(/\r?\n/).length;
          setHtmlSpec(`${ln} 行`);
        }, () => {});
      } else if (!collapsed) {
        mountOrReloadHtml();
      }
      return;
    }

    // ---- 2. Pure VS Code Minimalist Vector File Bar (All non-media deliverable files) ----
    const row = list2.appendChild($("div.oc-chat-artifact.oc-vsc-file"));
    row.style.setProperty("--oc-artifact-index", String(index2));
    row.tabIndex = 0;
    row.setAttribute("role", "button");
    row.setAttribute("aria-label", item.title || item.name);

    const iconSlot = row.appendChild($("span.oc-vsc-file-icon"));
    iconSlot.appendChild(this._createMinimalVectorGlyph(doc, badgeKind, false));
    if (!isAudio) void ocDecorateArtifactIcon(iconSlot,item.uri,this.instantiationService,()=>!this._store.isDisposed && this._mediaGeneration===generation,`${item.size ?? ""}:${item.mtime ?? ""}`);

    const texts = row.appendChild($(".oc-vsc-file-texts"));
    const nameSpan = texts.appendChild($("span.oc-vsc-file-name"));
    nameSpan.textContent = item.title || item.name;
    const specSpan = texts.appendChild($("span.oc-vsc-file-spec"));
    const extUpper = (OC_ART_LANG_NAMES[ext] || ext || "FILE").toUpperCase();
    const setSpec = (detail) => {
      specSpan.textContent = [extUpper, detail, sizeLabel].filter(Boolean).join(" · ");
    };
    setSpec("");

    const actions = row.appendChild($(".oc-vsc-file-actions"));
    const mkAct = (codicon, tip, fn) => {
      const b = actions.appendChild($("button.oc-vsc-act-btn"));
      b.type = "button";
      b.classList.add(...ThemeIcon.asClassNameArray(codicon));
      b.setAttribute("aria-label", tip);
      this._register(this.hoverService.setupDelayedHover(b, () => ({ content: tip })));
      this._register(addDisposableListener(b, "click", (e) => { EventHelper.stop(e, true); fn(e); }));
      return b;
    };
    if (deliveredApp) {
      mkAct(Codicon.run,"打开程序…（需要确认）",ev=>void ocAskToOpenPresentedExe(ev,item.uri,this.instantiationService));
    } else if (ext !== "exe" && ocCanPreviewFile(item.uri)) {
      mkAct(Codicon.eye, "快速预览", () => openPreviewWithPlaylist());
    }
    mkAct(Codicon.copy, "复制文件路径", () => { void navigator.clipboard?.writeText(item.uri.fsPath); });
    mkAct(Codicon.folderOpened, "在资源管理器中显示", () => { void this.commandService.executeCommand("revealFileInOS", item.uri); });
    if (ext !== "exe") mkAct(Codicon.goToFile, "在编辑器中打开", () => openInEditorOrOs());
    this._register(this.hoverService.setupDelayedHover(texts, () => ({
      content: [item.title && item.title !== item.name ? `${item.title} (${item.name})` : item.name, specSpan.textContent, item.uri.fsPath].filter(Boolean).join("\n")
    })));

    // Enrich subtle vector metadata asynchronously (line count / dimensions / archive count / inline audio play)
    if (isAudio && item.size <= 50 * 1024 * 1024) {
      iconSlot.classList.add("is-audio-btn");
      iconSlot.title = "点击试听 / 暂停";
      const progLine = row.appendChild($(".oc-vsc-audio-progress"));
      let audioObj = null;
      const fmtSec = (s) => {
        if (!Number.isFinite(s) || s < 0) return "";
        const m = Math.floor(s / 60), r = Math.floor(s % 60);
        return (m < 10 ? "0" + m : m) + ":" + (r < 10 ? "0" + r : r);
      };
      const setPlayGlyph = (playing) => {
        clearNode(iconSlot);
        iconSlot.appendChild(this._createMinimalVectorGlyph(doc, "av", playing));
      };
      this._register(addDisposableListener(iconSlot, "click", async (e) => {
        EventHelper.stop(e, true);
        try {
          if (!audioObj) {
            audioObj = new Audio(FileAccess.asBrowserUri(item.uri).toString(true));
            this._activeAudios.push(audioObj);
            audioObj.ontimeupdate = () => {
              const ratio = audioObj.duration ? (audioObj.currentTime / audioObj.duration) * 100 : 0;
              progLine.style.width = `${Math.min(100, Math.max(0, ratio))}%`;
              const cur = fmtSec(audioObj.currentTime), tot = fmtSec(audioObj.duration);
              if (tot) setSpec(`${cur} / ${tot}`);
            };
            audioObj.onended = () => { setPlayGlyph(false); progLine.style.width = "0%"; };
          }
          if (audioObj.paused) { await audioObj.play(); setPlayGlyph(true); }
          else { audioObj.pause(); setPlayGlyph(false); }
        } catch {
          openPreviewWithPlaylist();
        }
      }));
    } else if (isTable && item.size > 0 && item.size <= 5 * 1024 * 1024) {
      ocFooterReadFile(this.fileService, item, { length: 48 * 1024 }).then((data) => {
        if (this._store.isDisposed) return;
        const { rows, totalRows } = ocFpParseCsv(data.value.toString(), ext === "tsv" ? "\t" : ",", 5);
        if (rows.length) setSpec(`${totalRows}×${Math.max(...rows.map((r) => r.length))}`);
      }, () => {});
    } else if (isZip && item.size > 0 && item.size <= 30 * 1024 * 1024) {
      const tailLen = Math.min(item.size, 4 * 1024 * 1024);
      const sliceOffset = item.size > tailLen ? item.size - tailLen : 0;
      ocFooterReadFile(this.fileService, item, sliceOffset > 0 ? { position: sliceOffset, length: tailLen } : { length: tailLen }).then((data) => {
        if (this._store.isDisposed) return;
        const parsed = ocFpParseZipEntries(data.value.buffer, sliceOffset);
        if (parsed?.totalEntries) setSpec(`${parsed.totalEntries} 项`);
      }, () => {});
    } else if ((isText || isHtml) && item.size > 0 && item.size <= 2 * 1024 * 1024) {
      ocFooterReadFile(this.fileService, item, { length: 32 * 1024 }).then((data) => {
        if (this._store.isDisposed) return;
        const lines = data.value.toString().split(/\r?\n/).length;
        setSpec(`${lines} 行`);
      }, () => {});
    }

    this._bindCardOpenHandlers(row, openPreviewWithPlaylist, openInEditorOrOs);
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
    node.style.display = edits.length || this._editReceipt ? "" : "none";
    if (this._editReceipt) {
      const summary = node.appendChild($(".oc-chat-changes-header"));
      summary.appendChild($("span.oc-chat-changes-title")).textContent = "补丁记录";
      const totals = summary.appendChild($("span.oc-chat-changes-totals"));
      totals.appendChild($("span.insertions")).textContent = `+${this._editReceipt.added}`;
      totals.appendChild($("span.deletions")).textContent = `-${this._editReceipt.removed}`;
      return;
    }
    node.classList.toggle("is-expanded", !!this._changesExpanded);
    if (!edits.length) return;
    let totalAdded = 0, totalRemoved = 0;
    for (const x of edits) {
      totalAdded += Number(x.added) || 0;
      totalRemoved += Number(x.removed) || 0;
    }
    const header2 = node.appendChild($(".oc-chat-changes-header"));
    const toggle = header2.appendChild($("button.oc-chat-changes-toggle"));
    toggle.type = "button";
    toggle.setAttribute("aria-expanded", String(!!this._changesExpanded));
    toggle.appendChild($("span.oc-chat-changes-title")).textContent = edits.length === 1 ? "1 file changed" : `${edits.length} files changed`;
    if (totalAdded > 0 || totalRemoved > 0) {
      const totals = toggle.appendChild($("span.oc-chat-changes-totals"));
      totals.appendChild($("span.insertions")).textContent = `+${totalAdded}`;
      totals.appendChild($("span.deletions")).textContent = `-${totalRemoved}`;
    }
    const chev = toggle.appendChild($("span.oc-chat-changes-chev"));
    chev.classList.add(...ThemeIcon.asClassNameArray(Codicon.chevronRight));
    this._register(addDisposableListener(toggle, "click", (e) => {
      EventHelper.stop(e, true);
      this._changesExpanded = !this._changesExpanded;
      this._renderChanges();
      this._notifyHeightChanged();
    }));
    const review = header2.appendChild($("button.oc-chat-changes-review"));
    review.type = "button";
    const reviewIcon = review.appendChild($("span"));
    reviewIcon.classList.add(...ThemeIcon.asClassNameArray(Codicon.diff));
    review.appendChild($("span")).textContent = "Review";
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
    if (this._changesExpanded) {
      const list2 = node.appendChild($(".oc-chat-changes-list"));
      const width = Math.max(2, ...edits.map((x) => String(x.added).length + 1));
      const widthDel = Math.max(2, ...edits.map((x) => String(x.removed).length + 1));
      for (const item of edits) {
        const row = list2.appendChild($("div.oc-chat-changes-row"));
        row.tabIndex = 0;
        row.setAttribute("role", "button");
        if (item.deleted) row.classList.add("is-deleted");
        const labelHost = row.appendChild($(".oc-chat-changes-name"));
        const label3 = this._labels.create(labelHost, { supportIcons: true });
        label3.setFile(item.uri, { fileKind: 0, hidePath: true, title: item.uri.scheme === "file" ? item.uri.fsPath : item.uri.path });
        const counts = row.appendChild($(".oc-chat-changes-counts"));
        if (item.added || item.removed) {
          const a = counts.appendChild($("span.insertions"));
          a.textContent = `+${item.added}`;
          a.style.minWidth = `${width}ch`;
          const d = counts.appendChild($("span.deletions"));
          d.textContent = `-${item.removed}`;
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
    }
    this._syncWrapperVisibility();
  }
  _renderRelatedFiles() {
    const node = this._relatedNode;
    clearNode(node);
    const changed = new Set(this._edits.map(e => ocUriKey(e.uri)));
    const items = this._relatedFiles.filter(file => !changed.has(ocUriKey(file.uri ?? file)));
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
    if (other.editReceipt?.added !== this.content.editReceipt?.added || other.editReceipt?.removed !== this.content.editReceipt?.removed) return false;
    const sigA = (c) => (c.artifacts ?? []).map((x) => `${ocUriKey(x.uri)}:${x.presented===true}:${x.title || ""}`).join("|");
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
  __decorateParam(10, IOpenerService),
  __decorateParam(11, IWebviewService)
], ChatOcArtifactsContentPart);

export { ChatOcArtifactsContentPart, ocExtractArtifactCandidates, ocCollectTurnEdits, ocCollectTurnArtifacts, ocCollectTurnRelatedFiles, ocCollectTurnWebSources, renderChangesSummaryFileList, CHANGES_SUMMARY_ELEMENT_HEIGHT, CHANGES_SUMMARY_MAX_ITEMS_SHOWN, ChatCheckpointFileChangesSummaryContentPart, CollapsibleChangesSummaryListPool, CollapsibleChangesSummaryListDelegate, CollapsibleChangesSummaryListRenderer };

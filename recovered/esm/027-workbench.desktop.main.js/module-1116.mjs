// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/webviewPanel/browser/webviewEditorInput.ts
import { EditorInput } from "./module-0928.mjs";
import { generateUuid } from "./module-0190.mjs";
import { URI } from "./module-0032.mjs";
import { Schemas } from "./module-0033.mjs";
import { Codicon } from "./module-0085.mjs";
import { ThemeIcon } from "./module-0086.mjs";
import { isDark } from "./module-0247.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IThemeService } from "./module-0287.mjs";


// src/vs/workbench/contrib/webviewPanel/browser/webviewEditorInput.ts
function isSurfaceStatusViewType(viewType) {
  return typeof viewType === "string" && (
    viewType === "mainThreadWebview-allde.workflows" ||
    viewType.startsWith("mainThreadWebview-allde.workflows.") ||
    viewType === "mainThreadWebview-allde.collaboration" ||
    viewType.startsWith("mainThreadWebview-allde.collaboration.")
  );
}

var WebviewInput = class extends EditorInput {
  constructor(init, webview, _themeService) {
    super();
    this._themeService = _themeService;
    this._resourceId = generateUuid();
    this._hasTransfered = false;
    this.viewType = init.viewType;
    this.providerId = init.providedId;
    this._webviewTitle = init.name;
    this._iconPath = init.iconPath;
    this._webview = webview;
    this._ocStateColor = void 0;
    this._ocIsRunning = false;
    if (isSurfaceStatusViewType(this.viewType)) this.bindBlueprintStatus();
    this._register(_themeService.onDidColorThemeChange(() => {
      this._onDidChangeLabel.fire();
    }));
  }
  // Share Chat's exact session state engine (allde-chat-taskbar-badge.mjs) so Blueprint
  // and Collaboration tabs (main + standalone) have identical 4-color tints, running spinner,
  // launch filtering and foreground seen-clearing.
  bindBlueprintStatus() {
    this._blueprintListener?.dispose();
    const ocStateListeners = globalThis.__ocSessionStateListeners ??= new Set();
    const ocOnState = () => {
      const color = this.ocBlueprintStateColor();
      const running = this.ocBlueprintIsRunning();
      if (color !== this._ocStateColor || running !== this._ocIsRunning) {
        this._ocStateColor = color;
        this._ocIsRunning = running;
        this._onDidChangeLabel.fire();
      }
    };
    ocStateListeners.add(ocOnState);
    this._blueprintListener = this._register({ dispose: () => ocStateListeners.delete(ocOnState) });
    this._ocStateColor = this.ocBlueprintStateColor();
    this._ocIsRunning = this.ocBlueprintIsRunning();
  }
  ocBlueprintStateColor() {
    if (!isSurfaceStatusViewType(this.viewType)) return void 0;
    try {
      if (typeof globalThis.__ocSurfaceStateColor === "function") {
        return globalThis.__ocSurfaceStateColor(this.viewType);
      }
      if (this.viewType === "mainThreadWebview-allde.workflows") {
        return globalThis.__ocBlueprintStateColor?.();
      }
      return void 0;
    } catch {
      return void 0;
    }
  }
  ocBlueprintIsRunning() {
    if (!isSurfaceStatusViewType(this.viewType)) return false;
    try {
      if (this.ocBlueprintStateColor() === "amber") return false;
      if (typeof globalThis.__ocSurfaceIsRunning === "function") {
        return Boolean(globalThis.__ocSurfaceIsRunning(this.viewType));
      }
      if (this.viewType === "mainThreadWebview-allde.workflows") {
        return Boolean(globalThis.__ocBlueprintIsRunning?.());
      }
      return false;
    } catch {
      return false;
    }
  }
  getLabelExtraClasses() {
    const classes = super.getLabelExtraClasses?.() ?? [];
    if (!isSurfaceStatusViewType(this.viewType)) return classes;
    const color = this.ocBlueprintStateColor();
    const running = this.ocBlueprintIsRunning();
    this._ocStateColor = color;
    this._ocIsRunning = running;
    const extra = [...classes];
    if (color) extra.push(`oc-session-state-${color}`);
    if (running) extra.push("oc-session-running");
    return extra;
  }
  static {
    this.typeId = "workbench.editors.webviewInput";
  }
  get typeId() {
    return WebviewInput.typeId;
  }
  get editorId() {
    return this.viewType;
  }
  get capabilities() {
    return 2 /* Readonly */ | 8 /* Singleton */ | 128 /* CanDropIntoEditor */;
  }
  get resource() {
    return URI.from({
      scheme: Schemas.webviewPanel,
      path: `webview-panel/webview-${this.providerId}-${this._resourceId}`
    });
  }
  dispose() {
    if (!this.isDisposed()) {
      if (!this._hasTransfered) {
        this._webview?.dispose();
      }
    }
    super.dispose();
  }
  getName() {
    return this._webviewTitle;
  }
  getTitle(_verbosity) {
    return this.getName();
  }
  getDescription() {
    return void 0;
  }
  setWebviewTitle(value2) {
    this._webviewTitle = value2;
    this.webview.setTitle(value2);
    this._onDidChangeLabel.fire();
  }
  getWebviewTitle() {
    return this._webviewTitle;
  }
  get webview() {
    return this._webview;
  }
  get extension() {
    return this.webview.extension;
  }
  getIcon() {
    if (this.ocBlueprintIsRunning()) {
      return Codicon.loading;
    }
    if (!this._iconPath) {
      if (this.viewType === "mainThreadWebview-allde.collaboration") return Codicon.organization;
      if (typeof this.viewType === "string" && this.viewType.startsWith("mainThreadWebview-allde.collaboration.")) return Codicon.commentDiscussion;
      if (typeof this.viewType === "string" && (this.viewType === "mainThreadWebview-allde.workflows" || this.viewType.startsWith("mainThreadWebview-allde.workflows."))) {
        return ThemeIcon.fromId("allde-workflows");
      }
      return;
    }
    if (ThemeIcon.isThemeIcon(this._iconPath)) {
      return this._iconPath;
    }
    return isDark(this._themeService.getColorTheme().type) ? this._iconPath.dark : this._iconPath.light ?? this._iconPath.dark;
  }
  get iconPath() {
    return this._iconPath;
  }
  set iconPath(value2) {
    this._iconPath = value2;
    this._onDidChangeLabel.fire();
  }
  matches(other) {
    return super.matches(other) || other === this;
  }
  get group() {
    return this._group;
  }
  updateGroup(group2) {
    this._group = group2;
  }
  transfer(other) {
    if (this._hasTransfered) {
      return void 0;
    }
    this._hasTransfered = true;
    other._webview = this._webview;
    if (this._blueprintListener && other.viewType === this.viewType) {
      this._blueprintListener.dispose();
      this._blueprintListener = void 0;
      other.bindBlueprintStatus();
      other._onDidChangeLabel.fire();
    }
    return other;
  }
  claim(claimant, targetWindow, scopedContextKeyService) {
    return this._webview.claim(claimant, targetWindow, scopedContextKeyService);
  }
};

WebviewInput = __decorateClass([
  __decorateParam(2, IThemeService)
], WebviewInput);
export { WebviewInput };

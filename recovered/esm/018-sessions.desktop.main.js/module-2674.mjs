// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/sessions/sessions.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/aiCustomization/allDeMultiModelWidget.ts
import { localizeMultiModel } from "./module-2649.mjs";
import { Disposable } from "./module-0012.mjs";
import { $, addDisposableListener, append } from "./module-0075.mjs";
import { Button } from "./module-0546.mjs";
import { defaultButtonStyles, defaultCheckboxStyles } from "./module-0513.mjs";
import { Codicon } from "./module-0085.mjs";
import { Checkbox } from "./module-0549.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IConfigurationService } from "./module-0132.mjs";
import { ICommandService } from "./module-0087.mjs";
import { aiCustomizationManagementSectionRegistry } from "./module-2623.mjs";
import { AICustomizationManagementSection } from "./module-0996.mjs";


// src/vs/workbench/contrib/chat/browser/aiCustomization/allDeMultiModelWidget.ts
var SETTING_ENABLED = "allde.multiModel.enabled";

var SETTING_MERGE_MODEL = "allde.multiModel.mergeModel";

var SETTING_MERGE_READ_TOOLS = "allde.multiModel.mergeReadTools";

var SETTING_MAX_BRANCHES = "allde.multiModel.maxBranches";

var SETTING_MERGE_REASONING = "allde.multiModel.mergeReasoningEffort";

var PICK_MERGE_MODEL_COMMAND = "allde.pickMergeModel";

var SETTING_BRANCH_MODELS = "allde.multiModel.branchModels";

var SETTING_AUTO_MERGE = "allde.multiModel.autoMerge";

var SETTING_CODE_BRANCHES = "allde.multiModel.codeBranches";

var PICK_BRANCH_MODELS_COMMAND = "allde.pickBranchModels";

var SETTING_BRANCH_ROLES = "allde.multiModel.branchRoles";

var BRANCH_ROLE_OPTIONS = [{ id: "", label: "No role (answer normally)" }, { id: "critic", label: "Reviewer: find flaws and risks" }, { id: "alternative", label: "Alternative: another viable route" }, { id: "minimal", label: "Minimal change: low risk, easy to roll back" }, { id: "verifier", label: "Verify first: check facts before concluding" }];

var MERGE_REASONING_OPTIONS = ["disabled", "none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];

function mergeReasoningOptionLabel(option2) {
  switch (option2) {
    case "disabled":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionDisabled", "Off");
    case "none":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionNone", "None");
    case "minimal":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionMinimal", "Minimal");
    case "low":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionLow", "Low");
    case "medium":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionMedium", "Medium");
    case "high":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionHigh", "High");
    case "xhigh":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionXHigh", "XHigh");
    case "max":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionMax", "Max");
    case "ultra":
      return localizeMultiModel("alldeMultiModel.mergeReasoningOptionUltra", "Ultra");
    default:
      return option2;
  }
}

var AllDeMultiModelWidget = class extends Disposable {
  constructor(container2, configurationService, commandService) {
    super();
    this.configurationService = configurationService;
    this.commandService = commandService;
    const root = append(container2, $(".allde-multimodel"));
    const heroCard = append(root, $(".allde-multimodel-card.allde-multimodel-hero"));
    const heroHeader = append(heroCard, $(".allde-multimodel-card-header"));
    append(heroHeader, $("h2", void 0, localizeMultiModel("alldeMultiModel.title", "Multi-Model Rounds")));
    const heroBody = append(heroCard, $(".allde-multimodel-body"));
    append(heroBody, $(
      "p.allde-multimodel-description",
      void 0,
      localizeMultiModel("alldeMultiModel.description", "In Plan mode, different models each answer the same question from the context before the previous round. The merge model then reads all branches and, when necessary, performs read-only file verification, producing consensus, disagreements, and the final plan. Only adopted branches continue into subsequent context.")
    ));
    const rules = append(heroBody, $("ul.allde-multimodel-rules"));
    for (const rule of [
      localizeMultiModel("alldeMultiModel.rule1", "After an answer, click \u201CMulti-Model Branches\u201D under it and the configured models re-answer the same question one by one. Plan mode compares written plans; in Code mode each branch edits code in its own git worktree and its diff can be applied to the workspace."),
      localizeMultiModel("alldeMultiModel.rule2", "You can still do it manually: clear the input, switch models and send empty input to create one branch; branches run serially and sending is disabled until the previous one finishes."),
      localizeMultiModel("alldeMultiModel.rule3", "Once there are 2 branches, the answer action row shows \u25C0 \u25B6, Compare Branches and Merge & Summarize; branch models can be given roles such as reviewer or alternative."),
      localizeMultiModel("alldeMultiModel.rule4", "The primary merge model synthesizes the final plan from its first answer and verified branch suggestions; the result becomes the main line. You can adopt a branch before merging.")
    ]) {
      append(rules, $("li", void 0, rule));
    }
    const settingsCard = append(root, $(".allde-multimodel-card"));
    const settingsHeader = append(settingsCard, $(".allde-multimodel-card-header"));
    append(settingsHeader, $("h3", void 0, localizeMultiModel("alldeMultiModel.settingsTitle", "Settings")));
    const settingsBody = append(settingsCard, $(".allde-multimodel-body"));
    const enabledRow = append(settingsBody, $(".allde-multimodel-persistent-row"));
    const enabledText = append(enabledRow, $(".allde-multimodel-persistent-text"));
    const enabledLabel = append(enabledText, $("label.allde-multimodel-persistent-label"));
    enabledLabel.textContent = localizeMultiModel("alldeMultiModel.enabledLabel", "Enable Multi-Model Rounds");
    append(enabledText, $(
      ".allde-multimodel-hint",
      void 0,
      localizeMultiModel("alldeMultiModel.enabledHint", "When disabled, an empty input no longer triggers branch sending.")
    ));
    this.enabledToggle = append(enabledRow, $("button.allde-multimodel-switch"));
    this.enabledToggle.type = "button";
    this.enabledToggle.setAttribute("role", "switch");
    this.enabledToggle.setAttribute("aria-label", localizeMultiModel("alldeMultiModel.enabledLabel", "Enable Multi-Model Rounds"));
    append(this.enabledToggle, $("span.allde-multimodel-switch-track"));
    this.renderEnabledToggle(this.readEnabled());
    this._register(addDisposableListener(this.enabledToggle, "click", () => {
      const enabled = this.enabledToggle.getAttribute("aria-checked") !== "true";
      this.renderEnabledToggle(enabled);
      void this.configurationService.updateValue(SETTING_ENABLED, enabled, 2 /* USER */).catch(() => {
        this.renderEnabledToggle(this.readEnabled());
      });
    }));
    const branchModelsField = append(settingsBody, $(".allde-multimodel-field"));
    append(branchModelsField, $(
      "span.allde-multimodel-field-label",
      void 0,
      localizeMultiModel("alldeMultiModel.branchModelsLabel", "Branch models")
    ));
    const branchModelsRow = append(branchModelsField, $(".allde-multimodel-merge-row"));
    this.branchModelsValue = append(branchModelsRow, $("code.allde-multimodel-value"));
    const branchModelsActions = append(branchModelsRow, $(".allde-multimodel-actions"));
    const pickBranchButton = this._register(new Button(branchModelsActions, { ...defaultButtonStyles, secondary: true, supportIcons: true }));
    pickBranchButton.label = `$(${Codicon.gitCompare.id}) ${localizeMultiModel("alldeMultiModel.pick", "Select\u2026")}`;
    pickBranchButton.setTitle(localizeMultiModel("alldeMultiModel.pickBranchTitle", "Choose, in order, the models that answer when you click Multi-Model Branches"));
    this._register(pickBranchButton.onDidClick(() => void this.commandService.executeCommand(PICK_BRANCH_MODELS_COMMAND)));
    const clearBranchButton = this._register(new Button(branchModelsActions, { ...defaultButtonStyles, secondary: true }));
    clearBranchButton.label = localizeMultiModel("alldeMultiModel.clearBranchModels", "Clear");
    this._register(clearBranchButton.onDidClick(() => void this.configurationService.updateValue(SETTING_BRANCH_MODELS, [], 2 /* USER */)));
    append(branchModelsField, $(
      "p.allde-multimodel-help",
      void 0,
      localizeMultiModel("alldeMultiModel.branchModelsHelp", "Multi-Model Branches under an answer asks these models, in order, to re-answer the same question. Models that already answered this round are skipped, and the count is limited by the max branches per round.")
    ));
    const branchRolesField = append(settingsBody, $(".allde-multimodel-field"));
    append(branchRolesField, $(
      "span.allde-multimodel-field-label",
      void 0,
      localizeMultiModel("alldeMultiModel.branchRolesLabel", "Branch roles")
    ));
    this.branchRolesList = append(branchRolesField, $(".allde-multimodel-role-list"));
    append(branchRolesField, $(
      "p.allde-multimodel-help",
      void 0,
      localizeMultiModel("alldeMultiModel.branchRolesHelp", "Give each branch model a perspective so the answers do not all look alike. Also applies to branches created manually with that model; merging labels each branch with its role.")
    ));
    const codeBranchesRow = append(settingsBody, $(".allde-multimodel-row"));
    this.codeBranchesCheckbox = this._register(new Checkbox(
      localizeMultiModel("alldeMultiModel.codeBranchesLabel", "Allow branches in Code mode (each branch edits code in its own git worktree)"),
      this.readCodeBranches(),
      defaultCheckboxStyles
    ));
    codeBranchesRow.appendChild(this.codeBranchesCheckbox.domNode);
    append(codeBranchesRow, $(
      "span.allde-multimodel-check-label",
      void 0,
      localizeMultiModel("alldeMultiModel.codeBranchesLabel", "Allow branches in Code mode (each branch edits code in its own git worktree)")
    ));
    append(codeBranchesRow, $(
      "span.allde-multimodel-hint",
      void 0,
      localizeMultiModel("alldeMultiModel.codeBranchesHint", "A workspace snapshot is taken before each Code answer; finished branches show their diff and can replace or be layered onto the workspace. Run \u201CAllDe: Clean Up Multi-Model Worktrees\u201D to remove leftovers.")
    ));
    this._register(this.codeBranchesCheckbox.onChange(() => {
      void this.configurationService.updateValue(SETTING_CODE_BRANCHES, this.codeBranchesCheckbox.checked, 2 /* USER */);
    }));
    const autoMergeRow = append(settingsBody, $(".allde-multimodel-row"));
    this.autoMergeCheckbox = this._register(new Checkbox(
      localizeMultiModel("alldeMultiModel.autoMergeLabel", "Merge & summarize automatically when all branches finish"),
      this.readAutoMerge(),
      defaultCheckboxStyles
    ));
    autoMergeRow.appendChild(this.autoMergeCheckbox.domNode);
    append(autoMergeRow, $(
      "span.allde-multimodel-check-label",
      void 0,
      localizeMultiModel("alldeMultiModel.autoMergeLabel", "Merge & summarize automatically when all branches finish")
    ));
    append(autoMergeRow, $(
      "span.allde-multimodel-hint",
      void 0,
      localizeMultiModel("alldeMultiModel.autoMergeHint", "Runs Merge & Summarize once at least two complete branches exist.")
    ));
    this._register(this.autoMergeCheckbox.onChange(() => {
      void this.configurationService.updateValue(SETTING_AUTO_MERGE, this.autoMergeCheckbox.checked, 2 /* USER */);
    }));
    const mergeModelField = append(settingsBody, $(".allde-multimodel-field"));
    append(mergeModelField, $(
      "span.allde-multimodel-field-label",
      void 0,
      localizeMultiModel("alldeMultiModel.mergeModelLabel", "Merge model")
    ));
    const mergeModelRow = append(mergeModelField, $(".allde-multimodel-merge-row"));
    this.mergeModelValue = append(mergeModelRow, $("code.allde-multimodel-value"));
    const mergeModelActions = append(mergeModelRow, $(".allde-multimodel-actions"));
    const pickButton = this._register(new Button(mergeModelActions, { ...defaultButtonStyles, secondary: true, supportIcons: true }));
    pickButton.label = `$(${Codicon.gitMerge.id}) ${localizeMultiModel("alldeMultiModel.pick", "Select\u2026")}`;
    pickButton.setTitle(localizeMultiModel("alldeMultiModel.pickTitle", "Choose the merge model from the configured models"));
    this._register(pickButton.onDidClick(() => void this.commandService.executeCommand(PICK_MERGE_MODEL_COMMAND)));
    const clearButton = this._register(new Button(mergeModelActions, { ...defaultButtonStyles, secondary: true }));
    clearButton.label = localizeMultiModel("alldeMultiModel.useCurrent", "Use first-answer main model");
    clearButton.setTitle(localizeMultiModel("alldeMultiModel.useCurrentTitle", "Clear the merge model setting; use the model that produced the first answer even after switching branch models"));
    this._register(clearButton.onDidClick(() => void this.configurationService.updateValue(SETTING_MERGE_MODEL, "", 2 /* USER */)));
    append(mergeModelField, $(
      "p.allde-multimodel-help",
      void 0,
      localizeMultiModel("alldeMultiModel.mergeModelHelp", "Leave empty to use the model that produced the first answer, not the current branch model. Format: vendor/modelId.")
    ));
    const mergeReasoningField = append(settingsBody, $(".allde-multimodel-field"));
    append(mergeReasoningField, $(
      "span.allde-multimodel-field-label",
      void 0,
      localizeMultiModel("alldeMultiModel.mergeReasoningLabel", "Merge thinking effort")
    ));
    this.mergeReasoningSelect = append(mergeReasoningField, $("select.allde-multimodel-select"));
    this.mergeReasoningSelect.setAttribute("aria-label", localizeMultiModel("alldeMultiModel.mergeReasoningLabel", "Merge thinking effort"));
    for (const option2 of MERGE_REASONING_OPTIONS) {
      const element = append(this.mergeReasoningSelect, $("option"));
      element.value = option2;
      element.textContent = mergeReasoningOptionLabel(option2);
    }
    this._register(addDisposableListener(this.mergeReasoningSelect, "change", () => {
      void this.configurationService.updateValue(SETTING_MERGE_REASONING, this.mergeReasoningSelect.value, 2 /* USER */);
    }));
    append(mergeReasoningField, $(
      "p.allde-multimodel-help",
      void 0,
      localizeMultiModel("alldeMultiModel.mergeReasoningHelp", "Thinking effort used when the merge model summarizes branches. Only applies when a separate merge model is configured above; otherwise merging follows the thinking setting of the current conversation. If the merge model does not support the selected effort (DeepSeek supports low/high/max only; Codex models cannot disable thinking or use Ultra), the merge model default is used.")
    ));
    const readToolsRow = append(settingsBody, $(".allde-multimodel-row"));
    this.mergeReadToolsCheckbox = this._register(new Checkbox(
      localizeMultiModel("alldeMultiModel.readToolsLabel", "Allow read-only file verification when merging"),
      this.readMergeReadTools(),
      defaultCheckboxStyles
    ));
    readToolsRow.appendChild(this.mergeReadToolsCheckbox.domNode);
    append(readToolsRow, $(
      "span.allde-multimodel-check-label",
      void 0,
      localizeMultiModel("alldeMultiModel.readToolsLabel", "Allow read-only file verification when merging")
    ));
    append(readToolsRow, $(
      "span.allde-multimodel-hint",
      void 0,
      localizeMultiModel("alldeMultiModel.readToolsHint", "Files are read only when branches disagree or the conclusion lacks evidence.")
    ));
    this._register(this.mergeReadToolsCheckbox.onChange(() => {
      void this.configurationService.updateValue(SETTING_MERGE_READ_TOOLS, this.mergeReadToolsCheckbox.checked, 2 /* USER */);
    }));
    const maxBranchesField = append(settingsBody, $(".allde-multimodel-field"));
    append(maxBranchesField, $(
      "span.allde-multimodel-field-label",
      void 0,
      localizeMultiModel("alldeMultiModel.maxBranchesLabel", "Max branches per round")
    ));
    this.maxBranchesSelect = append(maxBranchesField, $("select.allde-multimodel-select"));
    this.maxBranchesSelect.setAttribute("aria-label", localizeMultiModel("alldeMultiModel.maxBranchesLabel", "Max branches per round"));
    for (let value2 = 2; value2 <= 6; value2++) {
      const option2 = append(this.maxBranchesSelect, $("option"));
      option2.value = String(value2);
      option2.textContent = localizeMultiModel("alldeMultiModel.maxBranchesOption", "{0} branches", value2);
    }
    this._register(addDisposableListener(this.maxBranchesSelect, "change", () => {
      void this.configurationService.updateValue(SETTING_MAX_BRANCHES, Number(this.maxBranchesSelect.value), 2 /* USER */);
    }));
    append(maxBranchesField, $(
      "p.allde-multimodel-help",
      void 0,
      localizeMultiModel("alldeMultiModel.maxBranchesHelp", "When the limit is reached, merge or adopt a branch before generating more branches for the same question.")
    ));
    this._register(this.configurationService.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration("allde.multiModel")) {
        this.refreshValues();
      }
    }));
    this.refreshValues();
  }
  readCodeBranches() {
    return this.configurationService.getValue(SETTING_CODE_BRANCHES) ?? true;
  }
  readAutoMerge() {
    return this.configurationService.getValue(SETTING_AUTO_MERGE) ?? false;
  }
  readBranchModels() {
    const value = this.configurationService.getValue(SETTING_BRANCH_MODELS);
    return Array.isArray(value) ? value.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()) : [];
  }
  readBranchRoles() {
    const value = this.configurationService.getValue(SETTING_BRANCH_ROLES);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  renderBranchRoles(branchModels) {
    const list = this.branchRolesList;
    while (list.firstChild) {
      list.firstChild.remove();
    }
    if (!branchModels.length) {
      append(list, $(
        "p.allde-multimodel-help",
        void 0,
        localizeMultiModel("alldeMultiModel.branchRolesEmpty", "Choose branch models above first, then give them roles.")
      ));
      return;
    }
    const roles = this.readBranchRoles();
    for (const identifier of branchModels) {
      const row = append(list, $(".allde-multimodel-merge-row"));
      append(row, $("code.allde-multimodel-value", void 0, identifier));
      const select = append(row, $("select.allde-multimodel-select"));
      select.setAttribute("aria-label", `${localizeMultiModel("alldeMultiModel.branchRolesLabel", "Branch roles")} ${identifier}`);
      for (const option2 of BRANCH_ROLE_OPTIONS) {
        const element = append(select, $("option"));
        element.value = option2.id;
        element.textContent = localizeMultiModel(`alldeMultiModel.role.${option2.id || "none"}`, option2.label);
      }
      select.value = typeof roles[identifier] === "string" && BRANCH_ROLE_OPTIONS.some((option2) => option2.id === roles[identifier]) ? roles[identifier] : "";
      select.onchange = () => {
        const next = { ...this.readBranchRoles() };
        if (select.value) {
          next[identifier] = select.value;
        } else {
          delete next[identifier];
        }
        void this.configurationService.updateValue(SETTING_BRANCH_ROLES, next, 2 /* USER */);
      };
    }
  }
  readEnabled() {
    return this.configurationService.getValue(SETTING_ENABLED) ?? true;
  }
  readMergeReadTools() {
    return this.configurationService.getValue(SETTING_MERGE_READ_TOOLS) ?? true;
  }
  renderEnabledToggle(enabled) {
    this.enabledToggle.setAttribute("aria-checked", String(enabled));
    this.enabledToggle.title = enabled ? localizeMultiModel("alldeMultiModel.enabledOn", "In Plan mode, an empty input branches only after a completed answer; ordinary Chat still requires input.") : localizeMultiModel("alldeMultiModel.enabledOff", "Multi-model rounds are disabled. An empty input no longer triggers branch sending.");
  }
  refreshValues() {
    this.renderEnabledToggle(this.readEnabled());
    this.mergeReadToolsCheckbox.checked = this.readMergeReadTools();
    this.autoMergeCheckbox.checked = this.readAutoMerge();
    this.codeBranchesCheckbox.checked = this.readCodeBranches();
    const branchModels = this.readBranchModels();
    this.branchModelsValue.textContent = branchModels.length ? branchModels.join("  \u2192  ") : localizeMultiModel("alldeMultiModel.branchModelsEmpty", "Not set (you will be asked to choose when you first click Multi-Model Branches)");
    this.renderBranchRoles(branchModels);
    const mergeModel = (this.configurationService.getValue(SETTING_MERGE_MODEL) ?? "").trim();
    this.mergeModelValue.textContent = mergeModel || localizeMultiModel("alldeMultiModel.mergeModelEmpty", "Model that produced the first answer");
    const maxBranches = this.configurationService.getValue(SETTING_MAX_BRANCHES) ?? 3;
    const clamped = Number.isInteger(maxBranches) && maxBranches >= 2 && maxBranches <= 6 ? maxBranches : 3;
    this.maxBranchesSelect.value = String(clamped);
    const mergeReasoning = this.configurationService.getValue(SETTING_MERGE_REASONING) ?? "high";
    this.mergeReasoningSelect.value = MERGE_REASONING_OPTIONS.includes(mergeReasoning) ? mergeReasoning : "high";
  }
  dispose() {
    super.dispose();
  }
};

AllDeMultiModelWidget = __decorateClass([
  __decorateParam(1, IConfigurationService),
  __decorateParam(2, ICommandService)
], AllDeMultiModelWidget);

aiCustomizationManagementSectionRegistry.register({
  id: AICustomizationManagementSection.MultiModel,
  label: localizeMultiModel("alldeMultiModel.navigationLabel", "Multi-Model Rounds"),
  icon: Codicon.gitMerge,
  description: localizeMultiModel("alldeMultiModel.navigationDescription", "Merge model, read-only verification, and branch limits for multi-model rounds."),
  supportsHarness: () => true,
  create: (instantiationService, container2) => instantiationService.createInstance(AllDeMultiModelWidget, container2)
});
export { mergeReasoningOptionLabel, SETTING_ENABLED, SETTING_MERGE_MODEL, SETTING_MERGE_READ_TOOLS, SETTING_MAX_BRANCHES, SETTING_MERGE_REASONING, PICK_MERGE_MODEL_COMMAND, MERGE_REASONING_OPTIONS, AllDeMultiModelWidget, SETTING_BRANCH_MODELS, SETTING_AUTO_MERGE, PICK_BRANCH_MODELS_COMMAND, SETTING_BRANCH_ROLES, BRANCH_ROLE_OPTIONS, SETTING_CODE_BRANCHES };

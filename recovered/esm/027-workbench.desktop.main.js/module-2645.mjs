// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/aiCustomization/allDeCustomizationSections.ts
import { AICustomizationManagementSection } from "./module-0995.mjs";


// src/vs/workbench/contrib/chat/browser/aiCustomization/allDeCustomizationSections.ts
var ALLDE_HIDDEN_CUSTOMIZATION_SECTIONS = /* @__PURE__ */ new Set([
  AICustomizationManagementSection.Agents,
  AICustomizationManagementSection.Skills,
  AICustomizationManagementSection.Instructions,
  AICustomizationManagementSection.Prompts,
  AICustomizationManagementSection.Hooks,
  AICustomizationManagementSection.Plugins
]);

function defaultAllDeCustomizationSection(sections) {
  return sections.find((section) => section.id === AICustomizationManagementSection.Bridge)?.id ?? sections[0]?.id;
}
export { defaultAllDeCustomizationSection, ALLDE_HIDDEN_CUSTOMIZATION_SECTIONS };

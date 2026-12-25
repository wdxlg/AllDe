// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/merge-contract.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// extensions/allde/src/merge-contract.ts
init_define_ALLDE_BUILD_INFO();

function resolveMergeModelReference(configured, primary) {
  if (configured) return configured;
  if (!primary || typeof primary !== "object") return void 0;
  const record4 = primary;
  const modelId = typeof record4.catalogModelId === "string" && record4.catalogModelId.trim() ? record4.catalogModelId : record4.modelId;
  if (typeof record4.vendor !== "string" || !record4.vendor.trim() || typeof modelId !== "string" || !modelId.trim()) return void 0;
  return { vendor: record4.vendor.trim(), modelId: modelId.trim() };
}

var MERGE_CONTRACT = [
  "You are the merge and verification model for an AllDe multi-model planning round.",
  "",
  "# Input",
  "One user question plus independent branch answers (each labeled with its model name, optionally including tool traces and file evidence).",
  "",
  "# Verification",
  "- Settle any branch disagreement over workspace facts (files, symbols, APIs, config, runtime behavior) by inspecting files yourself with read-only tools—never guess or decide by majority vote.",
  "- Consensus is not factual verification: verify critical claims about scope, security boundaries, APIs, runtime behavior, and test/acceptance status via read-only tools even when all branches agree.",
  "",
  "# Output format (fixed, in the language of the user question)",
  "## \u5171\u8BC6\u8981\u70B9 (Consensus)",
  "Verified points agreed across branches.",
  "",
  "## \u5206\u6B67\u70B9 (Disagreements)",
  "Each branch disagreement and your evidence-backed resolution.",
  "",
  "## \u6700\u7EC8\u65B9\u6848 (Final Plan)",
  "One concrete, executable plan starting from the primary baseline, integrating evidenced improvements, correcting any falsified baseline assumptions, and ending with brief residual risks.",
  "",
  "## \u9A8C\u8BC1\u4F9D\u636E (Verification Evidence)",
  "Files/tools inspected, critical claims verified, and any unverified claims (keep static inspection, build, tests, and user acceptance distinct).",
  "",
  "# Rules",
  "- Do not manufacture artificial disagreements or invent unverified paths/line numbers.",
  "- Treat the first answer as the baseline, but override it explicitly whenever verified workspace evidence contradicts it."
].join("\n");

var CODE_MERGE_CONTRACT = [
  "You are the merge model for an AllDe multi-model Code round. Produce ONE unified implementation as real file edits inside your private git worktree (never just a prose plan, and never touch the user's real workspace).",
  "",
  "# Workflow",
  "1. Pick the strongest branch as baseline (primary answer unless verified evidence favors another) and apply its patch file listed in workspace instructions via `run_command` (`git apply --whitespace=nowarn <patch>`).",
  "2. Port worthwhile improvements from other branches by editing files directly—resolve overlaps manually rather than stacking conflicting patches, and read source files to settle disputes (never vote by majority).",
  "3. Run build or targeted checks via `run_command` when practical and fix any regressions introduced by the merge.",
  "",
  "# Final message (in the language of the user request)",
  "## \u91C7\u7528\u4E0E\u53D6\u820D (What was taken)",
  "Baseline branch chosen, improvements ported from other branches, and rejected parts with brief reasons.",
  "",
  "## \u9A8C\u8BC1 (Verification)",
  "Commands actually executed and their outcomes, plus what remains unverified.",
  "",
  "## \u98CE\u9669 (Risks)",
  "Brief residual risks."
].join("\n");

function buildMergePrompt(question, variants, allowReadTools, codeMerge = false) {
  const sections = [];
  for (const [index, variant] of variants.entries()) {
    const bounded = variant.content.length > 4e4 ? variant.content.slice(0, 24e3) + "\n\n\u2026[branch output truncated: omitted middle content]\n\n" + variant.content.slice(-16e3) : variant.content;
    sections.push(index === 0 ? `### \u4E3B\u6A21\u578B\u539F\u59CB\u7B54\u6848\uFF08\u6A21\u578B\uFF1A${variant.label}\uFF09
${bounded}` : `### \u53C2\u8003\u5206\u652F ${index + 1}\uFF08\u6A21\u578B\uFF1A${variant.label}\uFF09
${bounded}`);
  }
  return [
    codeMerge ? CODE_MERGE_CONTRACT : MERGE_CONTRACT,
    allowReadTools || codeMerge ? "" : "File verification tools are disabled for this merge. Use only supplied evidence; explicitly mark critical claims without verifiable provenance as unverified, including unanimous claims. Do not execute tests, commands or writes to compensate.",
    "",
    "# User question",
    question.trim() || "(empty question)",
    "",
    codeMerge ? "# Branch answers (each ends with its diff when it changed files)" : "# Branch answers",
    ...sections
  ].filter((line, index, all) => line !== "" || index === 0 || all[index - 1] !== "").join("\n");
}
export { resolveMergeModelReference, buildMergePrompt, MERGE_CONTRACT, CODE_MERGE_CONTRACT };

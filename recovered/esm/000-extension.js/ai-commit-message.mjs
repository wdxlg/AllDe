// ai-commit-message-20261210: 源代码管理输入框的 AI 提交信息按钮。
// 命令「AllDe：AI 生成提交信息」（源代码管理视图标题栏按钮）：读取暂存区的 diff（没有暂存时用全部未提交改动），
// 交给 AllDe 已配置的模型（vscode.lm，跟随原生 Chat 当前使用的模型，可用 allde.commitMessage.model 指定），
// 参照仓库最近的提交标题风格写一条提交信息，填进 SCM 输入框。只读 Git，不暂存、不提交。
import { __toESM } from "./module-0000.mjs";
import { resolveInlineModel } from "./inline-ai.mjs";
var vscodeC = __toESM(require("vscode"));
var cpC = __toESM(require("node:child_process"));
var fsC = __toESM(require("node:fs"));
var pathC = __toESM(require("node:path"));
var osC = __toESM(require("node:os"));

const VENDORS = ["allde"];

function git(root, args) {
  return new Promise((resolve, reject) => cpC.execFile("git", ["-c", "core.quotePath=false", ...args], { cwd: root, maxBuffer: Infinity, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0" } }, (error, stdout, stderr) => (error ? reject(new Error(String(stderr || error.message).trim())) : resolve(String(stdout)))));
}

/** Reads what to describe: the staged diff, or (nothing staged) every uncommitted change incl. untracked file names. */
export async function collectCommitChanges(root, run = git) {
  const common = ["--no-color", "--no-ext-diff", "--find-renames"];
  let diff = await run(root, ["diff", "--cached", ...common]);
  if (diff.trim()) return { scope: "staged", diff, stat: await run(root, ["diff", "--cached", "--stat", ...common]).catch(() => ""), untracked: [] };
  let hasHead = true;
  try { await run(root, ["rev-parse", "--verify", "HEAD"]); } catch { hasHead = false; }
  diff = await run(root, ["diff", ...(hasHead ? ["HEAD"] : []), ...common]);
  const stat = await run(root, ["diff", ...(hasHead ? ["HEAD"] : []), "--stat", ...common]).catch(() => "");
  const untracked = (await run(root, ["ls-files", "--others", "--exclude-standard", "-z"]).catch(() => "")).split("\0").filter(Boolean);
  return { scope: "all", diff, stat, untracked };
}

export function buildCommitPrompt({ diff, stat, untracked = [], recent = [], scope, maxChars }) {
  const limit = Number.isFinite(maxChars) && maxChars > 0 ? maxChars : Infinity;
  const truncated = diff.length > limit;
  return [
    "Write a git commit message for the changes below.",
    recent.length
      ? "Match the language, tone, and prefix convention of this repository's recent commit subjects below (e.g. feat(scope): / fix(scope):)."
      : "Use a concise Conventional Commits style subject in English (feat:, fix:, refactor:, perf:, docs:, test:, chore:).",
    "Output ONLY the raw commit message (no code fences, no quotes, no commentary): a subject line <= 72 chars stating WHAT changed and WHY (no trailing period); omit the body for trivial single-purpose edits, or add a blank line and 2-5 concise '- ' bullets summarizing key behavioral changes rather than mechanically listing filenames.",
    scope === "staged" ? "Scope: STAGED changes ready for commit." : "Scope: all uncommitted working-tree changes (nothing is staged).",
    recent.length ? "<RECENT_COMMIT_SUBJECTS>\n" + recent.join("\n") + "\n</RECENT_COMMIT_SUBJECTS>" : "",
    stat.trim() ? "<DIFFSTAT>\n" + stat.trim() + "\n</DIFFSTAT>" : "",
    untracked.length ? "<NEW_UNTRACKED_FILES>\n" + untracked.join("\n") + "\n</NEW_UNTRACKED_FILES>" : "",
    truncated ? `The diff below was shortened to its first ${limit} characters (setting allde.commitMessage.maxDiffChars); the diffstat above lists every changed file.` : "",
    "<DIFF>",
    truncated ? diff.slice(0, limit) : diff,
    "</DIFF>"
  ].filter(Boolean).join("\n");
}

/** Folds the spellings a model name is typed in: full-width ↔ ASCII (NFKC, so "灵犀：x" = "灵犀:x"), case, spaces. */
export function normalizeModelKey(text) {
  let t = String(text ?? "");
  try { t = t.normalize("NFKC"); } catch {}
  return t.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Every way a vscode.lm model can be named in allde.commitMessage.model: id, URL-decoded id, raw id after "::", name, family. */
export function modelKeys(m) {
  const keys = new Set();
  const add = (v) => { const k = normalizeModelKey(v); if (k) keys.add(k); };
  const decode = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
  const id = String(m?.id ?? "");
  add(id); add(decode(id));
  const at = id.lastIndexOf("::");
  if (at >= 0) { add(id.slice(at + 2)); add(decode(id.slice(at + 2))); }
  add(m?.name); add(m?.family);
  return keys;
}

/**
 * Finds the model allde.commitMessage.model names. Exact match on any of modelKeys() first; then, when the setting
 * gives only the part after a "provider:" prefix (or the model has none), the unique model whose last ":" segment matches.
 * Returns undefined when nothing (or more than one model) matches — the caller warns instead of silently using another model.
 */
export function findCommitModel(all, wanted) {
  const w = normalizeModelKey(wanted);
  if (!w || !Array.isArray(all)) return void 0;
  const exact = all.filter((m) => modelKeys(m).has(w));
  if (exact.length) return exact[0];
  const tail = (k) => k.slice(k.lastIndexOf(":") + 1).trim();
  const wt = tail(w);
  if (!wt) return void 0;
  const loose = all.filter((m) => [...modelKeys(m)].some((k) => tail(k) === wt));
  return loose.length === 1 ? loose[0] : void 0;
}

/** Strips what models tend to wrap around a commit message (fences, quotes, a "Commit message:" label). */
export function cleanCommitMessage(text) {
  let t = String(text ?? "").replace(/\r\n/g, "\n").trim();
  const fenced = /^```[\w-]*\n([\s\S]*?)\n?```$/.exec(t);
  if (fenced) t = fenced[1].trim();
  t = t.replace(/^(?:\*\*)?(?:commit message|提交信息)(?:\*\*)?\s*[:：]\s*/i, "").trim();
  if (/^(["'`])[\s\S]*\1$/.test(t) && !t.slice(1, -1).includes(t[0])) t = t.slice(1, -1).trim();
  return t;
}

class AiCommitMessage {
  constructor(options = {}) {
    this.log = options.log || (() => {});
    this.running = false;
    this.disposables = [vscodeC.commands.registerCommand("allde.scm.generateCommitMessage", (arg) => this.run(arg))];
  }
  gitApi() {
    try {
      const ext = vscodeC.extensions.getExtension("vscode.git");
      return ext?.isActive ? ext.exports.getAPI(1) : void 0;
    } catch { return void 0; }
  }
  async repository(arg) {
    const api = this.gitApi() ?? await vscodeC.extensions.getExtension("vscode.git")?.activate().then((e) => e.getAPI(1), () => void 0);
    const repos = api?.repositories ?? [];
    const rootUri = arg?.rootUri ?? arg?.repository?.rootUri ?? (arg instanceof vscodeC.Uri ? arg : void 0);
    const norm = (uri) => pathC.resolve(uri.fsPath).toLowerCase();
    if (rootUri) {
      const hit = repos.find((r) => norm(r.rootUri) === norm(rootUri)) ?? api?.getRepository?.(rootUri);
      if (hit) return { repo: hit, root: hit.rootUri.fsPath };
      return { repo: void 0, root: rootUri.fsPath };
    }
    if (repos.length === 1) return { repo: repos[0], root: repos[0].rootUri.fsPath };
    if (repos.length > 1) {
      const editor = vscodeC.window.activeTextEditor;
      const byEditor = editor && api?.getRepository?.(editor.document.uri);
      if (byEditor) return { repo: byEditor, root: byEditor.rootUri.fsPath };
      const pick = await vscodeC.window.showQuickPick(repos.map((r) => ({ label: pathC.basename(r.rootUri.fsPath), description: r.rootUri.fsPath, repo: r })), { title: "为哪个仓库生成提交信息？" });
      return pick ? { repo: pick.repo, root: pick.repo.rootUri.fsPath } : void 0;
    }
    const folder = globalThis.__ocActiveFolder?.() ?? vscodeC.workspace.workspaceFolders?.[0];
    return folder ? { repo: void 0, root: folder.uri.fsPath } : void 0;
  }
  async model(arg) {
    const groups = await Promise.allSettled(VENDORS.map((vendor) => vscodeC.lm.selectChatModels({ vendor })));
    const all = groups.flatMap((g) => (g.status === "fulfilled" ? g.value : []));
    const wanted = String(vscodeC.workspace.getConfiguration("allde").get("commitMessage.model", "") || "").trim();
    let stored;
    try { stored = JSON.parse(fsC.readFileSync(pathC.join(osC.homedir(), ".allde", "inline-ai.json"), "utf8")).chatModel; } catch {}
    // Follow the model the native AllDe Chat is using (same rule as Ctrl+I without an explicit pick).
    const fallback = () => resolveInlineModel(all, "chat", {}, globalThis.__ocNativeChatModel || stored);
    if (!wanted) return fallback();
    const hit = findCommitModel(all, wanted);
    if (hit) return hit;
    // The configured model is not available: say so instead of silently writing with another model.
    this.log(`[ai-commit-message] allde.commitMessage.model "${wanted}" not found among ${all.length} models: ${all.map((x) => x.name || x.id).join(", ")}`);
    const other = fallback();
    const useOther = other ? `改用 ${other.name || other.id}` : void 0;
    // Not awaited: a warning moved to the notification centre never resolves, and must not keep this command "running".
    void vscodeC.window.showWarningMessage(`没有找到设置 allde.commitMessage.model 指定的模型「${wanted}」（可填模型名或 ID，例如 ${all.slice(0, 3).map((x) => `「${x.name || x.id}」`).join("、")}）。`, ...(useOther ? [useOther] : []), "打开设置").then((pick) => {
      if (pick === "打开设置") void vscodeC.commands.executeCommand("workbench.action.openSettings", "allde.commitMessage.model");
      else if (useOther && pick === useOther) void this.run(arg, other);
    }, () => {});
    return null;
  }
  async run(arg, modelOverride) {
    if (this.running) { void vscodeC.window.showInformationMessage("正在生成提交信息…"); return; }
    this.running = true;
    try {
      const target = await this.repository(arg);
      if (!target) { void vscodeC.window.showWarningMessage("先打开一个 Git 仓库。"); return; }
      let changes;
      try { changes = await collectCommitChanges(target.root); } catch (error) { void vscodeC.window.showErrorMessage(`读取改动失败：${error.message}`); return; }
      if (!changes.diff.trim() && !changes.untracked.length) { void vscodeC.window.showInformationMessage("没有可以描述的改动。"); return; }
      const model = modelOverride || await this.model(arg);
      if (model === null) return; // configured model missing; the warning already offered what to do
      if (!model) { void vscodeC.window.showWarningMessage("还没有可用的模型：先在 AllDe 里配置模型。"); return; }
      const recent = (await git(target.root, ["log", "-n", "15", "--no-merges", "--format=%s"]).catch(() => "")).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
      const maxChars = Number(vscodeC.workspace.getConfiguration("allde").get("commitMessage.maxDiffChars", 0));
      const prompt = buildCommitPrompt({ ...changes, recent, maxChars });
      let reply = "";
      const ok = await vscodeC.window.withProgress({ location: vscodeC.ProgressLocation.Notification, title: `AI 正在写提交信息（${changes.scope === "staged" ? "暂存的改动" : "全部未提交改动"} · ${model.name || model.id}）…`, cancellable: true }, async (_p, token) => {
        try {
          const res = await model.sendRequest([vscodeC.LanguageModelChatMessage.User(prompt)], { justification: "AllDe AI 生成提交信息" }, token);
          for await (const part of res.text) reply += part;
          return !token.isCancellationRequested;
        } catch (error) {
          void vscodeC.window.showErrorMessage(`生成提交信息失败：${error?.message ?? error}`);
          return false;
        }
      });
      if (!ok) return;
      const message = cleanCommitMessage(reply);
      if (!message) { void vscodeC.window.showWarningMessage("模型没有返回提交信息。"); return; }
      if (target.repo?.inputBox) {
        target.repo.inputBox.value = message;
        await vscodeC.commands.executeCommand("workbench.view.scm").then(void 0, () => {});
      } else {
        await vscodeC.env.clipboard.writeText(message);
        void vscodeC.window.showInformationMessage("没有找到这个仓库的源代码管理输入框，提交信息已复制到剪贴板。");
      }
      this.log(`[ai-commit-message] ${target.root}: ${message.split("\n")[0]}`);
    } finally {
      this.running = false;
    }
  }
}

export function activateAiCommitMessage(options = {}) {
  if (globalThis.__ocAiCommitMessage) return globalThis.__ocAiCommitMessage;
  globalThis.__ocAiCommitMessage = new AiCommitMessage(options);
  return globalThis.__ocAiCommitMessage;
}

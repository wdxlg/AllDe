// ai-code-review-step01: AI 审查代码改动（像 Cursor 的 Bugbot / PR 审查，在本地跑）。
// 命令「AllDe：AI 审查改动」：选范围（未提交改动 / 当前分支相对某分支 / 最近一次提交），
// 把 git diff 交给 AllDe 已配置的模型（vscode.lm），结果作为「AI 审查」诊断标在对应行上（问题面板可见），
// 并打开一份 Markdown 报告。只读，不改代码。
import { __toESM } from "./module-0000.mjs";
var vscodeR = __toESM(require("vscode"));
var cpR = __toESM(require("node:child_process"));
var pathR = __toESM(require("node:path"));

const MAX_DIFF = 120000;

function git(root, args) {
  return new Promise((resolve, reject) => cpR.execFile("git", args, { cwd: root, maxBuffer: 64 * 1024 * 1024, timeout: 30e3, windowsHide: true }, (error, stdout, stderr) => (error ? reject(new Error(String(stderr || error.message).trim())) : resolve(String(stdout)))));
}

/** Parse the model's reply: a JSON array of findings, possibly wrapped in a fence or prose. */
export function parseFindings(text) {
  const raw = String(text ?? "");
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(raw);
  const body = fenced ? fenced[1] : raw;
  const start = body.indexOf("["), end = body.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  let list;
  try { list = JSON.parse(body.slice(start, end + 1)); } catch { return []; }
  if (!Array.isArray(list)) return [];
  return list.filter((f) => f && typeof f === "object" && typeof f.file === "string" && typeof f.message === "string").map((f) => ({
    file: f.file.replace(/^[ab]\//, "").replace(/\\/g, "/"),
    line: Number.isInteger(f.line) && f.line > 0 ? f.line : 1,
    severity: ["error", "warning", "info"].includes(f.severity) ? f.severity : "warning",
    message: String(f.message).slice(0, 1000),
    suggestion: typeof f.suggestion === "string" ? f.suggestion.slice(0, 2000) : ""
  })).slice(0, 100);
}

function annotateDiffWithNewLineNumbers(diffText) {
  let inHunk = false, newLine = 0;
  return String(diffText).split("\n").map((l) => {
    if (l.startsWith("diff --git ") || l.startsWith("--- ") || l.startsWith("+++ ")) { inHunk = false; return l; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { inHunk = true; newLine = Number(h[1]); return l; }
    if (!inHunk) return l;
    if (l.startsWith("+")) return `[L${newLine++}] ${l}`;
    if (l.startsWith("-")) return `[DEL] ${l}`;
    if (l.startsWith(" ")) return `[L${newLine++}] ${l}`;
    return l;
  }).join("\n");
}
/** Lines that were added in the diff, per file (new-file line numbers), so findings can be kept to changed code. */
export function changedLines(diff) {
  const map = new Map();
  let file, line = 0;
  for (const l of String(diff).split("\n")) {
    if (l.startsWith("+++ ")) { file = l.slice(4).replace(/^b\//, "").trim(); if (file === "/dev/null") file = void 0; continue; }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
    if (h) { line = Number(h[1]); continue; }
    if (!file || l.startsWith("--- ")) continue;
    if (l.startsWith("+")) { (map.get(file) || map.set(file, new Set()).get(file)).add(line); line++; }
    else if (l.startsWith("-")) continue;
    else line++;
  }
  return map;
}

class AiCodeReview {
  constructor(options = {}) {
    this.log = options.log || (() => {});
    this.diagnostics = vscodeR.languages.createDiagnosticCollection("AI 审查");
    vscodeR.commands.registerCommand("allde.aiCodeReview.run", () => this.run());
    vscodeR.commands.registerCommand("allde.aiCodeReview.clear", () => this.diagnostics.clear());
  }
  root() {
    const editor = vscodeR.window.activeTextEditor;
    const folder = (editor && vscodeR.workspace.getWorkspaceFolder(editor.document.uri)) || (globalThis.__ocActiveFolder?.() ?? vscodeR.workspace.workspaceFolders?.[0]);
    return folder?.uri.fsPath;
  }
  async model() {
    let pref;
    try { pref = JSON.parse(require("node:fs").readFileSync(pathR.join(require("node:os").homedir(), ".allde", "inline-ai.json"), "utf8")).editModel; } catch {}
    const groups = await Promise.allSettled(["allde"].map((vendor) => vscodeR.lm.selectChatModels({ vendor })));
    const all = groups.flatMap((g) => (g.status === "fulfilled" ? g.value : []));
    return all.find((m) => pref && (m.id === pref || m.name === pref)) || all[0];
  }
  async run() {
    const root = this.root();
    if (!root) { void vscodeR.window.showWarningMessage("先打开一个 git 仓库文件夹。"); return; }
    let branch = "";
    try { branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).trim(); } catch (error) { void vscodeR.window.showWarningMessage(`这里不是 git 仓库：${error.message}`); return; }
    const scope = await vscodeR.window.showQuickPick([
      { label: "未提交的改动", description: "工作区 + 暂存区相对 HEAD", id: "working" },
      { label: "当前分支相对某个分支（PR 审查）", description: `${branch} 相对 main / master / 你选的分支`, id: "branch" },
      { label: "最近一次提交", description: "HEAD~1..HEAD", id: "last" }
    ], { title: "AI 审查哪些改动？" });
    if (!scope) return;
    let args;
    if (scope.id === "working") args = ["diff", "HEAD", "--unified=3"];
    else if (scope.id === "last") args = ["diff", "HEAD~1", "HEAD", "--unified=3"];
    else {
      const refs = (await git(root, ["for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes"]).catch(() => "")).split("\n").map((s) => s.trim()).filter((s) => s && s !== branch && !s.endsWith("/HEAD"));
      const preferred = ["main", "master", "origin/main", "origin/master", "develop"].filter((r) => refs.includes(r));
      const base = await vscodeR.window.showQuickPick([...preferred, ...refs.filter((r) => !preferred.includes(r))].slice(0, 200), { title: `${branch} 相对哪个分支？` });
      if (!base) return;
      args = ["diff", `${base}...HEAD`, "--unified=3"];
    }
    let diff;
    try { diff = await git(root, args); } catch (error) { void vscodeR.window.showErrorMessage(`读取改动失败：${error.message}`); return; }
    if (!diff.trim()) { void vscodeR.window.showInformationMessage("没有需要审查的改动。"); return; }
    const model = await this.model();
    if (!model) { void vscodeR.window.showWarningMessage("还没有可用的模型：先在 AllDe 里配置模型。"); return; }
    const truncated = diff.length > MAX_DIFF;
    const numberedDiff = annotateDiffWithNewLineNumbers(truncated ? diff.slice(0, MAX_DIFF) : diff);
    const prompt = [
      "You are a senior staff code reviewer. Review the git diff below and report ONLY high-confidence defects introduced in the CHANGED (`+`) lines: logic bugs, crashes/null derefs, security/injection flaws, data loss, race conditions, resource leaks, broken error handling, or severe performance traps. Ignore style preferences, formatting, and unchanged context.",
      "Each hunk line is prefixed with `[L<num>]` showing its exact 1-based line number in the NEW file (or `[DEL]` for removed lines). Use that exact `<num>` for `line`.",
      "Reply with ONLY a JSON array (no prose, no markdown commentary). Each item: {\"file\": path without a/ or b/ prefix, \"line\": exact integer from [L<num>], \"severity\": \"error\"|\"warning\"|\"info\", \"message\": concise explanation in Simplified Chinese, \"suggestion\": optional concrete fix in Simplified Chinese}. Reply [] if there are no real defects.",
      truncated ? `The diff was truncated to the first ${MAX_DIFF} characters.` : "",
      "<DIFF>",
      numberedDiff,
      "</DIFF>"
    ].join("\n");
    let reply = "";
    const ok = await vscodeR.window.withProgress({ location: vscodeR.ProgressLocation.Notification, title: `AI 正在审查 ${scope.label}（${model.name || model.id}）…`, cancellable: true }, async (_p, token) => {
      try {
        const res = await model.sendRequest([vscodeR.LanguageModelChatMessage.User(prompt)], { justification: "AllDe AI 代码审查" }, token);
        for await (const part of res.text) reply += part;
        return !token.isCancellationRequested;
      } catch (error) {
        void vscodeR.window.showErrorMessage(`AI 审查失败：${error?.message ?? error}`);
        return false;
      }
    });
    if (!ok) return;
    const findings = parseFindings(reply);
    const changed = changedLines(diff);
    this.diagnostics.clear();
    const byFile = new Map();
    for (const f of findings) {
      const uri = vscodeR.Uri.file(pathR.join(root, f.file));
      const range = new vscodeR.Range(f.line - 1, 0, f.line - 1, 1e4);
      const d = new vscodeR.Diagnostic(range, f.suggestion ? `${f.message}\n建议：${f.suggestion}` : f.message, f.severity === "error" ? vscodeR.DiagnosticSeverity.Error : f.severity === "info" ? vscodeR.DiagnosticSeverity.Information : vscodeR.DiagnosticSeverity.Warning);
      d.source = "AI 审查";
      (byFile.get(uri.toString()) || byFile.set(uri.toString(), { uri, list: [] }).get(uri.toString())).list.push(d);
    }
    for (const { uri, list } of byFile.values()) this.diagnostics.set(uri, list);
    const label = { error: "错误", warning: "警告", info: "提示" };
    const md = [
      `# AI 审查：${scope.label}`, "",
      `分支 ${branch} · 模型 ${model.name || model.id} · ${findings.length} 个问题${truncated ? " · 改动过长，只审查了前一部分" : ""}`, "",
      ...(findings.length ? findings.map((f, i) => `${i + 1}. **${label[f.severity]}** \`${f.file}:${f.line}\`${changed.get(f.file)?.has(f.line) ? "" : "（不在改动行上）"}\n   ${f.message}${f.suggestion ? `\n   建议：${f.suggestion}` : ""}`) : ["没有发现明显问题。"]),
      "", "问题也标在了对应代码行上（「问题」面板里来源为「AI 审查」）；命令「AllDe：清除 AI 审查标记」可清掉。"
    ].join("\n");
    const doc = await vscodeR.workspace.openTextDocument({ language: "markdown", content: md });
    await vscodeR.commands.executeCommand("markdown.showPreview", doc.uri).then(void 0, () => vscodeR.window.showTextDocument(doc));
  }
}

export function activateAiCodeReview(options = {}) {
  if (globalThis.__ocAiCodeReview) return globalThis.__ocAiCodeReview;
  globalThis.__ocAiCodeReview = new AiCodeReview(options);
  return globalThis.__ocAiCodeReview;
}


// local-pr-20261210（参考 ThinkRail 的 Open PR）：把当前分支或协作任务的工作副本分支推到远端，
// 用用户自己的 gh 开 / 更新 PR（默认草稿，绝不合并）；没有 gh 或不是 GitHub 时打开预填好的对比 / 新建 MR 页面。
// 不保存任何令牌；推送前一定弹窗确认。
function run(cmd, root, args, timeout = 120e3) {
  return new Promise((resolve, reject) => cpR.execFile(cmd, args, { cwd: root, maxBuffer: 16 * 1024 * 1024, timeout, windowsHide: true }, (error, stdout, stderr) => (error ? reject(Object.assign(new Error(String(stderr || error.message).trim()), { code: error.code })) : resolve(String(stdout).trim()))));
}
export function parseRemoteUrl(url) {
  const s = String(url || "").trim().replace(/\.git$/, "");
  let m = s.match(/^[a-z+]+:\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i) || s.match(/^(?:[^@]+@)?([^:/]+):(.+)$/);
  if (!m) return null;
  const host = m[1].toLowerCase(), repoPath = m[2].replace(/^\/+/, "");
  if (!repoPath.includes("/")) return null;
  const kind = host === "github.com" || host.endsWith(".github.com") ? "github" : /gitlab/.test(host) ? "gitlab" : /gitee\.com$/.test(host) ? "gitee" : "other";
  return { host, repoPath, kind, web: "https://" + host + "/" + repoPath };
}
export function compareUrl(remote, base, branch) {
  const e = encodeURIComponent;
  if (remote.kind === "gitlab") return remote.web + "/-/merge_requests/new?merge_request%5Bsource_branch%5D=" + e(branch) + "&merge_request%5Btarget_branch%5D=" + e(base);
  if (remote.kind === "gitee") return remote.web + "/pull/new/" + e(branch) + "..." + e(base);
  return remote.web + "/compare/" + e(base) + "..." + e(branch) + "?expand=1";
}
class LocalPullRequest {
  constructor(options = {}) {
    this.log = options.log || (() => {});
    vscodeR.commands.registerCommand("allde.git.openPullRequest", (arg) => this.run(arg));
  }
  root(arg) {
    if (arg?.rootUri?.fsPath) return arg.rootUri.fsPath;
    const editor = vscodeR.window.activeTextEditor;
    const folder = (editor && vscodeR.workspace.getWorkspaceFolder(editor.document.uri)) || (globalThis.__ocActiveFolder?.() ?? vscodeR.workspace.workspaceFolders?.[0]);
    return folder?.uri.fsPath;
  }
  async run(arg) {
    const root = this.root(arg);
    if (!root) { void vscodeR.window.showWarningMessage("先打开一个 git 仓库文件夹。"); return; }
    let top;
    try { top = await run("git", root, ["rev-parse", "--show-toplevel"]); } catch (error) { void vscodeR.window.showWarningMessage(`这里不是 git 仓库：${error.message}`); return; }
    const current = await run("git", top, ["rev-parse", "--abbrev-ref", "HEAD"]).catch(() => "HEAD");
    const remotes = (await run("git", top, ["remote"]).catch(() => "")).split(/\r?\n/).filter(Boolean);
    if (!remotes.length) { void vscodeR.window.showWarningMessage("这个仓库没有配置远端（git remote），没法开 PR。"); return; }
    const remoteName = remotes.includes("origin") ? "origin" : remotes[0];
    const remote = parseRemoteUrl(await run("git", top, ["remote", "get-url", remoteName]).catch(() => ""));
    let base = (await run("git", top, ["symbolic-ref", "--short", `refs/remotes/${remoteName}/HEAD`]).catch(() => "")).replace(remoteName + "/", "");
    const heads = (await run("git", top, ["for-each-ref", "--sort=-committerdate", "--format=%(refname:short)\t%(committerdate:relative)\t%(subject)", "refs/heads"]).catch(() => "")).split(/\r?\n/).filter(Boolean).map((l) => { const [name, when, subject] = l.split("\t"); return { name, when, subject }; });
    if (!base) base = heads.some((h) => h.name === "main") ? "main" : heads.some((h) => h.name === "master") ? "master" : "main";
    const pickItems = heads.filter((h) => h.name !== base).sort((a, b) => (b.name === current) - (a.name === current) || (b.name.startsWith("allde/")) - (a.name.startsWith("allde/"))).map((h) => ({ label: (h.name === current ? "$(check) " : h.name.startsWith("allde/") ? "$(git-branch) " : "") + h.name, description: h.name === current ? "当前分支" : h.name.startsWith("allde/") ? "协作 / 多模型工作副本分支" : h.when, detail: h.subject, branch: h.name }));
    if (!pickItems.length) { void vscodeR.window.showInformationMessage(`除了目标分支 ${base} 没有别的本地分支可以开 PR。`); return; }
    const picked = arg?.branch ? { branch: arg.branch } : await vscodeR.window.showQuickPick(pickItems, { title: `开 PR：选要推送的分支（目标 ${base}）`, matchOnDescription: true });
    if (!picked) return;
    const branch = picked.branch;
    const ahead = Number(await run("git", top, ["rev-list", "--count", `${base}..${branch}`]).catch(() => "0")) || 0;
    if (!ahead) { void vscodeR.window.showInformationMessage(`${branch} 相对 ${base} 没有新提交，不用开 PR。`); return; }
    if (branch === current) {
      const dirty = await run("git", top, ["status", "--porcelain"]).catch(() => "");
      if (dirty) {
        const go = await vscodeR.window.showWarningMessage(`工作区还有未提交的改动，它们不会进 PR（只推送 ${branch} 上已有的 ${ahead} 个提交）。继续？`, { modal: true }, "继续");
        if (go !== "继续") return;
      }
    }
    const ok = await vscodeR.window.showWarningMessage(`推送 ${branch}（${ahead} 个提交）到 ${remoteName}，并开一个合并到 ${base} 的 PR？`, { modal: true, detail: "用你自己的 git 凭据推送；有 gh 时开草稿 PR，已经有 PR 就直接打开它。不会合并任何东西。" }, "推送并开 PR");
    if (ok !== "推送并开 PR") return;
    await vscodeR.window.withProgress({ location: vscodeR.ProgressLocation.Notification, title: `正在推送 ${branch}…` }, async (progress) => {
      try { await run("git", top, ["push", "-u", remoteName, `${branch}:${branch}`], 300e3); }
      catch (error) { void vscodeR.window.showErrorMessage(`推送失败：${error.message.slice(0, 400)}`); return; }
      let url = "";
      if (remote?.kind === "github") {
        let gh = false;
        try { await run("gh", top, ["--version"], 15e3); gh = true; } catch {}
        if (gh) {
          progress.report({ message: "用 gh 开 PR…" });
          try {
            const existing = JSON.parse(await run("gh", top, ["pr", "view", branch, "--json", "url,state"], 60e3));
            if (existing?.url && existing.state === "OPEN") url = existing.url;
          } catch {}
          if (!url) {
            try {
              const out = await run("gh", top, ["pr", "create", "--head", branch, "--base", base, "--fill", "--draft"], 120e3);
              url = (out.match(/https?:\/\/\S+/) || [])[0] || "";
            } catch (error) { this.log(`[local-pr] gh pr create 失败：${error.message}`); void vscodeR.window.showWarningMessage(`gh 开 PR 没成功（${error.message.slice(0, 200)}），改为打开网页对比页。`); }
          }
        }
      }
      if (!url && remote) url = compareUrl(remote, base, branch);
      if (!url) { void vscodeR.window.showInformationMessage(`已推送 ${branch}。远端地址认不出来，请到托管网站上手动开 PR。`); return; }
      await vscodeR.env.openExternal(vscodeR.Uri.parse(url));
      void vscodeR.window.showInformationMessage(`已推送 ${branch}，PR 页面已在浏览器打开。`, "复制链接").then((c) => { if (c) void vscodeR.env.clipboard.writeText(url); });
    });
  }
}
export function activateLocalPullRequest(options = {}) {
  if (globalThis.__ocLocalPr) return globalThis.__ocLocalPr;
  globalThis.__ocLocalPr = new LocalPullRequest(options);
  return globalThis.__ocLocalPr;
}

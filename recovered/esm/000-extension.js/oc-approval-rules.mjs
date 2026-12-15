// meow-borrow-20261125 item4: approvals learned as project rules (idea from MeowCode's README; own code).
// When the user approves an operation, a rule is stored in <root>/.allde/approvals.json:
//   tool + pattern (exact command and cwd, or one file path for edits) + sha256 of the file(s) the rule covers.
// A later call that matches a valid rule is approved without asking. A rule is dropped automatically as soon as a
// file it covers changes (a command rule covers the script/manifest it runs; an edit rule covers the edited file and
// is re-hashed after the AI's own approved edit). allde-highrisk-same-20261215: high-risk operations (rm -rf, force push, deletes, writes outside the root) are learned and matched like any other.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const OC_APPROVALS_FILE = path.join(".allde", "approvals.json");
const OC_APPROVAL_MAX_RULES = 200;
// risky-command classifier (destructive, privilege, network-pipe-to-shell, force pushes, history rewrites): only used for the 高风险 label and the read-only check; allde-highrisk-same-20261215: it no longer blocks learning
const OC_APPROVAL_RISKY_COMMAND = /(?:^|[\s;&|(])(?:rm\s+-[a-z]*[rf]|rmdir\s|del\s|erase\s|rd\s|format\s|mkfs|dd\s|shutdown|reboot|sudo\s|su\s|chmod\s+-R|chown\s+-R|Remove-Item|git\s+(?:push\b[^\n]*(?:--force|-f\b)|reset\s+--hard|clean\s+-[a-z]*f|checkout\s+--\s|branch\s+-D|rebase|filter-branch)|curl[^|\n]*\|\s*(?:ba)?sh|wget[^|\n]*\|\s*(?:ba)?sh|iex\b|Invoke-Expression|npm\s+publish|reg\s+(?:add|delete)|taskkill|kill\s+-9|>\s*\/dev\/sd)/i;
const OC_APPROVAL_COMMAND_TOOLS = new Set(["run_command", "send_command_input"]);
const OC_APPROVAL_EDIT_TOOLS = new Set(["apply_patch", "write_file", "edit_file", "create_file"]);
const ocApprovalOwnEdits = new Map();

function ocApprovalHash(abs) {
  try {
    return crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
  } catch {
    return "missing";
  }
}

function ocApprovalNorm(p) {
  return String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
}

function ocApprovalRel(root, abs) {
  const rel = path.relative(root, abs);
  if (rel === "") return ".";
  return ocApprovalNorm(!rel.startsWith("..") && !path.isAbsolute(rel) ? rel : abs);
}

function ocApprovalResolve(root, p, cwd) {
  const value = String(p ?? "").trim().replace(/^\/([a-zA-Z])\//, "$1:/");
  if (!value) return "";
  return path.resolve(cwd || root, value);
}

/** Files a command depends on: scripts it names that exist, plus the manifest its runner reads. */
function ocApprovalCommandFiles(root, command, cwd) {
  const base = cwd ? ocApprovalResolve(root, cwd, root) : root;
  const files = new Set();
  const tokens = String(command ?? "").match(/"[^"]*"|'[^']*'|[^\s;&|<>()]+/g) ?? [];
  for (const raw of tokens.slice(0, 64)) {
    const token = raw.replace(/^["']|["']$/g, "");
    if (!/[./\\]/.test(token) || token.length > 260 || /^-/.test(token) || /^[a-z]+:\/\//i.test(token)) continue;
    const abs = ocApprovalResolve(root, token, base);
    try {
      if (fs.statSync(abs).isFile()) files.add(abs);
    } catch {}
    if (files.size >= 8) break;
  }
  const manifests = [
    [/\b(?:npm|pnpm|yarn|npx|bun|node\s+--run)\b/, "package.json"],
    [/\bmake\b/, "Makefile"],
    [/\bcargo\b/, "Cargo.toml"],
    [/\b(?:pytest|tox|nox)\b/, "pyproject.toml"],
    [/\bgo\s+(?:test|run|build|generate)\b/, "go.mod"],
    [/\b(?:gradle|gradlew)\b/, "build.gradle"],
    [/\bmvn\b/, "pom.xml"]
  ];
  for (const [re, name] of manifests) {
    if (!re.test(command)) continue;
    const abs = path.join(base, name);
    if (fs.existsSync(abs)) files.add(abs);
  }
  return [...files];
}

function ocApprovalPatchPaths(patch) {
  const out = [];
  for (const match of String(patch ?? "").matchAll(/^\*\*\* (Add File|Update File|Delete File|Move to): (.+)$/gm)) out.push({ op: match[1], path: match[2].trim() });
  return out;
}

/**
 * What an approval of this call would cover: one or more { tool, kind, pattern, cwd, files }.
 * Returns [] only for calls that cannot be keyed (unknown tools, empty command/path). allde-highrisk-same-20261215
 */
function ocApprovalKeys(root, tool, args) {
  if (!root) return [];
  const a = args && typeof args === "object" ? args : {};
  if (OC_APPROVAL_COMMAND_TOOLS.has(tool)) {
    const command = String(tool === "send_command_input" ? a.input ?? "" : a.command ?? "").replace(/\s+/g, " ").trim();
    if (!command || command.length > 2e3) return [];
    const cwd = typeof a.cwd === "string" && a.cwd.trim() ? ocApprovalRel(root, ocApprovalResolve(root, a.cwd, root)) : ".";
    return [{ tool, kind: "command", pattern: command, cwd, files: ocApprovalCommandFiles(root, command, a.cwd) }];
  }
  if (OC_APPROVAL_EDIT_TOOLS.has(tool)) {
    const targets = tool === "apply_patch" ? ocApprovalPatchPaths(a.patch) : [{ op: "Update File", path: String(a.path ?? a.file_path ?? "") }];
    if (!targets.length || targets.some((item) => !item.path)) return [];
    const keys = [];
    for (const item of targets) {
      const abs = ocApprovalResolve(root, item.path, root);
      const rel = ocApprovalRel(root, abs);
      // allde-highrisk-same-20261215: a delete is its own rule kind (approving an edit of X never approves deleting X); outside-root paths keep their absolute path as the pattern
      keys.push({ tool: item.op === "Delete File" ? "delete" : "edit", kind: "path", pattern: rel, cwd: ".", files: [abs] });
    }
    return keys;
  }
  return [];
}

function ocApprovalLoad(root) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, OC_APPROVALS_FILE), "utf8").replace(/^\uFEFF/, ""));
    return { version: 1, rules: Array.isArray(raw?.rules) ? raw.rules.filter((rule) => rule && typeof rule.id === "string") : [] };
  } catch {
    return { version: 1, rules: [] };
  }
}

function ocApprovalSave(root, data) {
  try {
    const file = path.join(root, OC_APPROVALS_FILE);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify({ version: 1, note: "AllDe learned approvals. Delete a rule (or this file) to be asked again.", rules: data.rules.slice(-OC_APPROVAL_MAX_RULES) }, null, 2)}\n`);
    fs.renameSync(tmp, file);
    return true;
  } catch {
    return false;
  }
}

function ocApprovalSameKey(rule, key) {
  return rule.tool === key.tool && rule.kind === key.kind && rule.pattern === key.pattern && (rule.cwd ?? ".") === (key.cwd ?? ".");
}

/** Recompute the covered files; a file the AI just edited under an approval takes its new hash, anything else invalidates. */
function ocApprovalValid(root, rule) {
  for (const entry of Array.isArray(rule.files) ? rule.files : []) {
    const abs = path.isAbsolute(entry.path) ? entry.path : path.join(root, entry.path);
    const now = ocApprovalHash(abs);
    if (now === entry.sha256) continue;
    const own = ocApprovalOwnEdits.get(path.resolve(abs).toLowerCase());
    if (own && own > Date.now()) {
      entry.sha256 = now;
      continue;
    }
    return false;
  }
  return true;
}

/**
 * Match a call against the project's rules. Returns { rule } when every key of the call is covered by a valid rule,
 * { invalidated: [...] } when a matching rule was dropped because its file changed, or null.
 */
function ocApprovalMatch(root, tool, args) {
  const keys = ocApprovalKeys(root, tool, args);
  if (!keys.length) return null;
  const data = ocApprovalLoad(root);
  if (!data.rules.length) return null;
  const invalidated = [];
  const matched = [];
  for (const key of keys) {
    const rule = data.rules.find((item) => ocApprovalSameKey(item, key));
    if (!rule) return null;
    if (!ocApprovalValid(root, rule)) {
      invalidated.push(rule);
      continue;
    }
    matched.push(rule);
  }
  if (invalidated.length) {
    data.rules = data.rules.filter((rule) => !invalidated.includes(rule));
    ocApprovalSave(root, data);
    return { invalidated };
  }
  const now = Date.now();
  for (const rule of matched) {
    rule.hits = (rule.hits ?? 0) + 1;
    rule.lastUsedAt = new Date(now).toISOString();
  }
  if (keys.some((key) => key.kind === "path")) ocApprovalMarkOwnEdit(keys);
  ocApprovalSave(root, data);
  return { rule: matched[0], rules: matched };
}

/** Record (or refresh) the rules for an operation the user just approved. Returns the stored rules ([] = not learnable). */
function ocApprovalLearn(root, tool, args, meta = {}) {
  const keys = ocApprovalKeys(root, tool, args);
  if (!keys.length) return [];
  const data = ocApprovalLoad(root);
  const stored = [];
  for (const key of keys) {
    let rule = data.rules.find((item) => ocApprovalSameKey(item, key));
    if (!rule) {
      rule = { id: crypto.randomBytes(6).toString("hex"), tool: key.tool, kind: key.kind, pattern: key.pattern, cwd: key.cwd, createdAt: new Date().toISOString(), hits: 0 };
      data.rules.push(rule);
    }
    rule.files = key.files.map((abs) => ({ path: ocApprovalRel(root, abs), sha256: ocApprovalHash(abs) }));
    if (meta.source) rule.source = String(meta.source).slice(0, 40);
    stored.push(rule);
  }
  if (keys.some((key) => key.kind === "path")) ocApprovalMarkOwnEdit(keys);
  ocApprovalSave(root, data);
  return stored;
}

/** The approved edit is about to change these files: accept their next hash for a short window. */
function ocApprovalMarkOwnEdit(keys, ttlMs = 12e4) {
  for (const key of keys) for (const abs of key.files ?? []) ocApprovalOwnEdits.set(path.resolve(abs).toLowerCase(), Date.now() + ttlMs);
}

/** After the AI's own approved edit finished: re-hash the edit rules of those files so the edit does not invalidate them. */
function ocApprovalRefreshOwn(root) {
  try {
    const now = Date.now();
    const data = ocApprovalLoad(root);
    let changed = false;
    for (const rule of data.rules) {
      if (rule.kind !== "path") continue;
      for (const entry of rule.files ?? []) {
        const abs = path.resolve(path.isAbsolute(entry.path) ? entry.path : path.join(root, entry.path));
        const own = ocApprovalOwnEdits.get(abs.toLowerCase());
        if (!own || own < now) continue;
        const hash = ocApprovalHash(abs);
        if (hash !== entry.sha256) {
          entry.sha256 = hash;
          changed = true;
        }
      }
    }
    for (const [key, until] of ocApprovalOwnEdits) if (until < now) ocApprovalOwnEdits.delete(key);
    if (changed) ocApprovalSave(root, data);
  } catch {}
}

function ocApprovalList(root) {
  return ocApprovalLoad(root).rules;
}

function ocApprovalRemove(root, id) {
  const data = ocApprovalLoad(root);
  const before = data.rules.length;
  data.rules = id === "*" ? [] : data.rules.filter((rule) => rule.id !== id);
  if (data.rules.length !== before) ocApprovalSave(root, data);
  return before - data.rules.length;
}

let ocApprovalSettingsGetter;
/** The extension wires settings once (allde.approvals.*); tests and the agent-host can pass a getter instead. */
function ocApprovalSetSettings(get) {
  ocApprovalSettingsGetter = typeof get === "function" ? get : void 0;
}
/** Settings: allde.approvals.learn (default true) turns learning and auto-approval on/off. */
function ocApprovalEnabled(get) {
  try {
    return (get ?? ocApprovalSettingsGetter)?.("learn") !== false;
  } catch {
    return true;
  }
}

/**
 * allde.approvals.manage: list rules, pick one to delete (or clear all). Minimal copy on purpose.
 * allde.approvals.check: the workbench asks before confirming a native Chat terminal command ({ tool, args } -> { allowed }).
 */
function ocRegisterApprovalCommands(vscode, getRoot) {
  const check = vscode.commands.registerCommand("allde.approvals.check", (request) => {
    try {
      const root = getRoot?.();
      if (!root || !ocApprovalEnabled()) return { allowed: false };
      const tool = String(request?.tool ?? "");
      const match = ocApprovalMatch(root, tool, request?.args ?? {});
      return match?.rule ? { allowed: true, ruleId: match.rule.id } : { allowed: false, invalidated: match?.invalidated?.length ?? 0 };
    } catch {
      return { allowed: false };
    }
  });
  const manage = vscode.commands.registerCommand("allde.approvals.manage", async () => {
    const root = getRoot?.();
    if (!root) {
      void vscode.window.showInformationMessage("没有打开的工作区。");
      return;
    }
    const rules = ocApprovalList(root);
    const items = rules.map((rule) => ({
      label: `${rule.kind === "path" ? "$(edit)" : "$(terminal)"} ${rule.pattern}`,
      description: `${rule.tool}${rule.cwd && rule.cwd !== "." ? ` · ${rule.cwd}` : ""} · ${rule.hits ?? 0} 次`,
      detail: (rule.files ?? []).map((entry) => entry.path).join(", ") || void 0,
      id: rule.id
    }));
    if (items.length) items.push({ label: "$(trash) 全部删除", id: "*" });
    const pick = await vscode.window.showQuickPick(items, { title: `已记住的审批 (${rules.length})`, placeHolder: items.length ? "选中即删除" : "暂无" });
    if (!pick?.id) return;
    const removed = ocApprovalRemove(root, pick.id);
    if (removed) void vscode.window.setStatusBarMessage(`已删除 ${removed} 条审批规则`, 3e3);
  });
  return vscode.Disposable.from(check, manage);
}

export { OC_APPROVALS_FILE, OC_APPROVAL_RISKY_COMMAND, ocApprovalKeys, ocApprovalLoad, ocApprovalMatch, ocApprovalLearn, ocApprovalMarkOwnEdit, ocApprovalRefreshOwn, ocApprovalList, ocApprovalRemove, ocApprovalSetSettings, ocApprovalEnabled, ocRegisterApprovalCommands };

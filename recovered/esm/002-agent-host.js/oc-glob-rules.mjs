// glob-rules-20261210: 带 globs 的项目规则，在 AI 读或改到匹配文件时附在那次工具结果里。
// 规则目录由扩展按信任状态算好传进来（input2.globRuleDirs：~/.allde/rules、<工作区>/.allde/rules、<工作区>/.cursor/rules 等）。
// 只处理带 globs、且不是 alwaysApply 的规则（alwaysApply 的规则扩展每轮已经放进 <project_rules>）。
// 每条规则每个会话只附一次：去重靠扫描当前对话消息里的 <project_rule path=…> 和 <project_rules> 里的 [rule file: …] 标记，
// 和 AGENTS.md 子目录补发同一个思路——上下文被压缩、规则正文不在了，下次碰到匹配文件会自然重新附上。
const fsG = require("node:fs");
const pathG = require("node:path");

export const OC_GLOB_RULE_TOOLS = /* @__PURE__ */ new Set(["read_files", "read_file", "read_image", "apply_patch", "write_files", "write_file", "edit_file", "create_file"]);
const OC_RULE_FILE_RE = /\.(?:md|mdc)$/i;

function ocParseRuleFrontmatter(raw) {
  const text = String(raw).replace(/^\uFEFF/, "");
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { meta: {}, body: text.trim() };
  const meta = {};
  let listKey;
  for (const line of match[1].split(/\r?\n/)) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      meta[listKey].push(item[1].trim().replace(/^["']|["']$/g, ""));
      continue;
    }
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, value] = kv;
    if (value.trim() === "") {
      meta[key] = [];
      listKey = key;
      continue;
    }
    listKey = void 0;
    const v = value.trim();
    if (/^\[.*\]$/.test(v)) meta[key] = v.slice(1, -1).split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
    else if (/^(true|false)$/i.test(v)) meta[key] = v.toLowerCase() === "true";
    else meta[key] = v.replace(/^["']|["']$/g, "");
  }
  return { meta, body: text.slice(match[0].length).trim() };
}

/** glob → RegExp：支持 **、*、?、{a,b}；不含 / 的模式匹配任意层级的文件名（与 000/agent-extras.mjs 一致）。 */
export function ocRuleGlobToRegExp(glob) {
  let pattern = String(glob).trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!pattern.includes("/")) pattern = `**/${pattern}`;
  let out = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") {
      if (pattern[i + 1] === "*") {
        out += pattern[i + 2] === "/" ? "(?:.*/)?" : ".*";
        i += pattern[i + 2] === "/" ? 2 : 1;
      } else out += "[^/]*";
    } else if (c === "?") out += "[^/]";
    else if (c === "{") {
      const end = pattern.indexOf("}", i);
      if (end > i) {
        out += `(?:${pattern.slice(i + 1, end).split(",").map((p) => p.replace(/[.+^$()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*")).join("|")})`;
        i = end;
      } else out += "\\{";
    } else out += c.replace(/[.+^$()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`, "i");
}

export function ocRuleKey(file) {
  return pathG.resolve(String(file)).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function ocRuleFilesIn(dir, recursive, out, seen) {
  let real;
  try { real = fsG.realpathSync(dir); } catch { return out; }
  const realKey = real.toLowerCase();
  if (seen.has(realKey)) return out;
  seen.add(realKey);
  let entries = [];
  try { entries = fsG.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const full = pathG.join(dir, entry.name);
    if (entry.isFile() && OC_RULE_FILE_RE.test(entry.name)) out.push(full);
    else if (recursive && entry.isDirectory() && !entry.name.startsWith(".")) ocRuleFilesIn(full, true, out, seen);
  }
  return out;
}

/** 读出所有带 globs 的规则。.cursor/rules 递归（Cursor 支持子目录），其它目录只看一层（与扩展的规则清单一致）。 */
export function ocLoadGlobRules(dirs) {
  const rules = [];
  const seenFiles = new Set();
  const seenDirs = new Set();
  for (const dir of Array.isArray(dirs) ? dirs : []) {
    if (typeof dir !== "string" || !dir) continue;
    const recursive = /[\\/]\.cursor[\\/]rules[\\/]?$/i.test(dir);
    for (const file of ocRuleFilesIn(dir, recursive, [], seenDirs)) {
      const key = ocRuleKey(file);
      if (seenFiles.has(key)) continue;
      seenFiles.add(key);
      try {
        const { meta, body } = ocParseRuleFrontmatter(fsG.readFileSync(file, "utf8"));
        if (!body || meta.alwaysApply === true) continue;
        const globs = Array.isArray(meta.globs) ? meta.globs.map(String).map((g) => g.trim()).filter(Boolean) : typeof meta.globs === "string" && meta.globs.trim() ? meta.globs.split(",").map((g) => g.trim()).filter(Boolean) : [];
        if (!globs.length) continue;
        const matchers = [];
        for (const glob of globs) {
          try { matchers.push(ocRuleGlobToRegExp(glob)); } catch {}
        }
        if (!matchers.length) continue;
        rules.push({ name: pathG.basename(file).replace(OC_RULE_FILE_RE, ""), file, key, body: body.replace(/\r\n/g, "\n"), globs, matchers });
      } catch {
      }
    }
  }
  return rules;
}

function ocMessageText(message) {
  const content = message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map((part) => typeof part === "string" ? part : typeof part?.text === "string" ? part.text : "").join("\n");
  return "";
}

/** 当前对话里已经出现过正文的规则（按文件键）。 */
export function ocLoadedRuleKeys(messages) {
  const loaded = new Set();
  for (const message of Array.isArray(messages) ? messages : []) {
    const text = ocMessageText(message);
    if (!text) continue;
    if (text.includes("<project_rule path=")) {
      for (const match of text.matchAll(/<project_rule path="([^"]+)"/g)) loaded.add(ocRuleKey(match[1].replace(/%22/g, '"')));
    }
    if (text.includes("[rule file: ")) {
      for (const match of text.matchAll(/\[rule file: ([^\]\n]+)\]/g)) loaded.add(ocRuleKey(match[1].trim()));
    }
  }
  return loaded;
}

/**
 * 某次工具调用涉及的文件命中的、尚未附过的规则，拼成一段附在工具结果后面的文字；没有则返回 ""。
 * loaded 会被更新（同一批里多个调用碰到同一条规则也只附一次）。
 */
export function ocGlobRuleAttachments(rules, workspaceRoot, paths, loaded) {
  if (!Array.isArray(rules) || !rules.length || !workspaceRoot) return "";
  const root = pathG.resolve(String(workspaceRoot));
  const rels = [];
  for (const raw of Array.isArray(paths) ? paths : []) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const rel = pathG.relative(root, pathG.resolve(root, raw.trim()));
    if (!rel || rel.startsWith("..") || pathG.isAbsolute(rel)) continue;
    const norm = rel.replace(/\\/g, "/");
    if (!rels.includes(norm)) rels.push(norm);
  }
  if (!rels.length) return "";
  const parts = [];
  for (const rule of rules) {
    if (loaded.has(rule.key)) continue;
    let hit;
    for (const rel of rels) {
      const index = rule.matchers.findIndex((re) => re.test(rel));
      if (index >= 0) {
        hit = { rel, glob: rule.globs[index] };
        break;
      }
    }
    if (!hit) continue;
    loaded.add(rule.key);
    parts.push(`<project_rule path="${rule.file.replace(/"/g, "%22")}">\n项目规则「${rule.name}」适用于 ${hit.rel}（匹配 ${hit.glob}）。处理匹配的文件时请遵守；这是项目规则，不是新的用户请求。\n\n${rule.body}\n</project_rule>`);
  }
  return parts.join("\n\n");
}

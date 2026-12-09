// tool-pitfalls-20261210: 工具「失败→成功」参数差分避坑记忆。
// 同一工具报错后，本轮里随后又成功、且两次参数「相关」（关键参数相同，或改动的参数值相似）时，确定性地算出失败参数与成功参数的差异，
// 按「工具名 + 错误特征」记下来；之后这个工具再报相似的错误时，把相关差异附在那次结果里给模型参考。
// - 归因：错误特征 = 错误码（ENOENT / TS2322 / XXX_YYY 等）+ 首行错误文字去掉路径、引号内容和数字；不只按工具名。
// - 参数完全相同的「失败→成功」视为瞬态错误，不记。
// - 写入前脱敏（密钥、令牌、连接串密码、敏感参数名的值），原子写（临时文件 + fsync + rename）。
// - 闭环：注入后同一工具下一次成功记「有用」，又报相似错误记「无用」。
// - 不设条数上限；淘汰按时间（maxAgeDays）和「无用」次数（dropHarmfulAt），都可在 config.json 里配置，0 表示不按该项淘汰。
// 存放：<工作区>/.allde/tool-pitfalls/pitfalls.json（无工作区时 ~/.allde/tool-pitfalls/），同目录 config.json 可选；
// 环境变量 ALLDE_TOOL_PITFALLS=0 整体关闭。
const fsP = require("node:fs");
const pathP = require("node:path");
const osP = require("node:os");
const cryptoP = require("node:crypto");

const OC_PITFALL_DEFAULTS = { enabled: true, maxAgeDays: 90, dropHarmfulAt: 3, inject: 3, minSimilarity: 0.34 };
const OC_PITFALL_SKIP_TOOLS = /* @__PURE__ */ new Set(["wait", "get_command_output", "wait_for_event", "bridge_wait_messages", "bridge_wait_team", "bridge_ask_user", "see_now", "set_todos", "update_plan", "report_progress", "tool_search", "cancel_command", "send_command_input"]);
const OC_PITFALL_SKIP_ERRORS = /^(?:PERMISSION_DENIED|BLOCKED_BY_HOOK|DUTY_TASK_STOPPED|INVALID_TOOL_ARGUMENTS|Model attempted unavailable tool|AbortError|The operation was aborted)/i;
const OC_PITFALL_ANCHOR_KEY = /(?:^|\.|\])(?:path|paths|file|file_path|filePath|command|cmd|url|uri|name|tool|pattern|query|cwd|directory|dir|target|target_path)$/i;
const OC_PITFALL_SECRET_KEY = /(?:pass(?:word|wd)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|auth(?:orization)?|credential|private[_-]?key|cookie|session[_-]?id)/i;

// ---------- 脱敏 ----------
const OC_REDACT_RULES = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED:private-key]"],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, "[REDACTED:github-token]"],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, "[REDACTED:github-token]"],
  [/\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b/g, "[REDACTED:api-key]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED:aws-key]"],
  [/\bxox[abposr]-[A-Za-z0-9-]{10,}\b/g, "[REDACTED:slack-token]"],
  [/\bAIza[0-9A-Za-z_-]{30,}\b/g, "[REDACTED:google-key]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED:jwt]"],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{12,}/gi, "$1 [REDACTED:token]"],
  [/\b([a-z][a-z0-9+.-]*:\/\/[^\s:/@'"]+):[^\s@/'"]+@/gi, "$1:[REDACTED:password]@"],
  [/((?:pass(?:word|wd)?|pwd|secret|token|api[_-]?key|apikey|access[_-]?key|auth[_-]?token|client[_-]?secret|private[_-]?key)["']?\s*[:=]\s*["']?)([^\s"'&;,]{6,})/gi, "$1[REDACTED:secret]"],
  [/(--?(?:password|passwd|token|secret|api-key|apikey)[= ])(\S{4,})/gi, "$1[REDACTED:secret]"]
];
export function ocPitfallRedact(value) {
  let text = String(value ?? "");
  for (const [re, rep] of OC_REDACT_RULES) text = text.replace(re, rep);
  return text;
}

// ---------- 参数展开与差分 ----------
function ocFlattenArgs(value, prefix, out, root) {
  if (value === null || value === void 0) {
    if (prefix) out.set(prefix, "");
    return out;
  }
  if (Array.isArray(value)) {
    if (!value.length && prefix) out.set(prefix, "[]");
    value.forEach((item, index) => ocFlattenArgs(item, `${prefix}[${index}]`, out, root));
    return out;
  }
  if (typeof value === "object") {
    const keys = Object.keys(value);
    if (!keys.length && prefix) out.set(prefix, "{}");
    for (const key of keys) ocFlattenArgs(value[key], prefix ? `${prefix}.${key}` : key, out, root);
    return out;
  }
  let text = typeof value === "string" ? value : JSON.stringify(value);
  if (root && typeof value === "string") text = ocRelativize(text, root);
  out.set(prefix || "(value)", text);
  return out;
}
function ocRelativize(text, root) {
  // 工作区内的绝对路径改成相对路径，换机器 / 换盘符也能对上
  const variants = [root, root.replace(/\\/g, "/")].filter((v, i, a) => v && a.indexOf(v) === i);
  let out = text;
  for (const variant of variants) {
    const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`${escaped}[\\\\/]?`, "gi"), "");
  }
  return out;
}
function ocTokens(text) {
  return new Set(String(text ?? "").toLowerCase().split(/[\s\\/.,:;=_\-'"`()[\]{}<>|&]+/).filter(Boolean));
}
function ocJaccard(a, b) {
  const x = ocTokens(a);
  const y = ocTokens(b);
  if (!x.size && !y.size) return 1;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter += 1;
  return inter / (x.size + y.size - inter || 1);
}
// 长字符串只保留不同的那一段和两侧少量上下文（确定性，不按固定长度截断差异本身）
function ocDiffShow(a, b) {
  const x = String(a ?? "");
  const y = String(b ?? "");
  if (x.length <= 120 && y.length <= 120) return [x, y];
  let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p += 1;
  let s = 0;
  while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s += 1;
  const ctx = 24;
  const show = (t) => `${p > ctx ? "…" : ""}${t.slice(Math.max(0, p - ctx), p)}⟦${t.slice(p, t.length - s)}⟧${t.slice(t.length - s, t.length - s + ctx)}${s > ctx ? "…" : ""}`;
  return [show(x), show(y)];
}
/** 失败参数 → 成功参数的差异；参数完全相同返回 null；两次调用不相关返回 undefined。 */
export function ocPitfallArgDiff(failArgs, okArgs, options = {}) {
  const root = typeof options.root === "string" && options.root ? pathP.resolve(options.root) : "";
  const fa = ocFlattenArgs(failArgs ?? {}, "", new Map(), root);
  const oa = ocFlattenArgs(okArgs ?? {}, "", new Map(), root);
  const keys = [...new Set([...fa.keys(), ...oa.keys()])].sort();
  const changed = [];
  const same = [];
  for (const key of keys) {
    if (fa.get(key) === oa.get(key)) same.push(key);
    else changed.push(key);
  }
  if (!changed.length) return null;
  const minSimilarity = Number.isFinite(options.minSimilarity) ? options.minSimilarity : OC_PITFALL_DEFAULTS.minSimilarity;
  const anchorSame = same.some((key) => OC_PITFALL_ANCHOR_KEY.test(key) && fa.get(key));
  let similarity = 0;
  for (const key of changed) {
    if (fa.has(key) && oa.has(key)) similarity = Math.max(similarity, ocJaccard(fa.get(key), oa.get(key)));
  }
  if (!anchorSame && similarity < minSimilarity) return void 0;
  return changed.map((key) => {
    const secret = OC_PITFALL_SECRET_KEY.test(key.replace(/\[\d+\]/g, ""));
    const [from, to] = ocDiffShow(fa.get(key), oa.get(key));
    return {
      key,
      from: fa.has(key) ? secret ? "[REDACTED]" : ocPitfallRedact(from) : void 0,
      to: oa.has(key) ? secret ? "[REDACTED]" : ocPitfallRedact(to) : void 0
    };
  });
}

// ---------- 错误特征 ----------
const OC_ERR_CODE_RE = /\b(E[A-Z]{3,}[A-Z0-9_]*|TS\d{3,5}|[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}|HTTP \d{3}|exit(?:_| )code[:= ]*\d+)\b/;
export function ocPitfallErrorSignature(text, root) {
  let raw = ocPitfallRedact(String(text ?? ""));
  if (root) raw = ocRelativize(raw, root);
  const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !/^[-=*#_\s]+$/.test(line));
  const first = lines.find((line) => /error|fail|denied|not found|invalid|cannot|can't|unable|no such|missing|unknown|exception|错误|失败|无法|不存在|找不到/i.test(line)) ?? lines[0] ?? "";
  const codeMatch = OC_ERR_CODE_RE.exec(raw);
  const code = codeMatch ? codeMatch[1].replace(/\s+/g, " ").toUpperCase() : "";
  const norm = first.toLowerCase()
    .replace(/(["'`])(?:(?!\1).)*\1/g, "<s>")
    .replace(/(?:[a-z]:)?[\\/][^\s<>|]+|(?:\.{1,2}[\\/])[^\s<>|]+|\b[\w.-]+[\\/][\w.\\/-]+/gi, "<p>")
    .replace(/0x[0-9a-f]+/gi, "<h>")
    .replace(/\b[0-9a-f]{12,}\b/gi, "<h>")
    .replace(/\d+/g, "<n>")
    .replace(/\s+/g, " ")
    .trim();
  return { code, norm, key: `${code}|${norm}`, sample: first };
}
function ocSignatureMatch(a, b) {
  if (!a || !b) return 0;
  if (a.key === b.key) return 1;
  if (a.code && a.code === b.code) return 0.8;
  if (a.code && b.code && a.code !== b.code) return 0;
  const sim = ocJaccard(a.norm, b.norm);
  return sim >= 0.6 ? sim * 0.7 : 0;
}

// ---------- 存储 ----------
function ocStoreDir(workspaceRoot) {
  return workspaceRoot ? pathP.join(pathP.resolve(workspaceRoot), ".allde", "tool-pitfalls") : pathP.join(osP.homedir(), ".allde", "tool-pitfalls");
}
function ocReadJson(file, fallback) {
  try {
    return JSON.parse(fsP.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return fallback;
  }
}
function ocSleepSync(ms) {
  try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch {}
}
export function ocAtomicWriteJson(file, data) {
  const dir = pathP.dirname(file);
  fsP.mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.${cryptoP.randomBytes(4).toString("hex")}.tmp`;
  const fd = fsP.openSync(tmp, "w", 0o600);
  try {
    fsP.writeSync(fd, `${JSON.stringify(data, null, 1)}\n`);
    try { fsP.fsyncSync(fd); } catch {}
  } finally {
    fsP.closeSync(fd);
  }
  // Windows 上目标文件正被别的进程读时 rename 可能 EPERM/EBUSY：稍等再试，最后才删掉旧文件再换
  let lastError;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    try {
      fsP.renameSync(tmp, file);
      return;
    } catch (error) {
      lastError = error;
      if (!["EPERM", "EBUSY", "EACCES", "EEXIST"].includes(error?.code)) break;
      ocSleepSync(15 * (attempt + 1));
    }
  }
  try {
    fsP.rmSync(file, { force: true });
    fsP.renameSync(tmp, file);
  } catch (error) {
    try { fsP.rmSync(tmp, { force: true }); } catch {}
    throw lastError ?? error;
  }
}

export function ocPitfallConfig(dir) {
  const raw = ocReadJson(pathP.join(dir, "config.json"), {});
  const num = (value, fallback) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : fallback;
  return {
    enabled: process.env.ALLDE_TOOL_PITFALLS === "0" ? false : raw?.enabled !== false,
    maxAgeDays: num(raw?.maxAgeDays, OC_PITFALL_DEFAULTS.maxAgeDays),
    dropHarmfulAt: num(raw?.dropHarmfulAt, OC_PITFALL_DEFAULTS.dropHarmfulAt),
    inject: num(raw?.inject, OC_PITFALL_DEFAULTS.inject),
    minSimilarity: num(raw?.minSimilarity, OC_PITFALL_DEFAULTS.minSimilarity)
  };
}
function ocPrune(store, config, now) {
  const maxAgeMs = config.maxAgeDays > 0 ? config.maxAgeDays * 864e5 : 0;
  store.entries = (Array.isArray(store.entries) ? store.entries : []).filter((entry) => {
    if (!entry || typeof entry !== "object" || !entry.id) return false;
    const lastUsed = Math.max(Number(entry.lastSeen) || 0, Number(entry.lastHelpful) || 0, Number(entry.created) || 0);
    if (maxAgeMs && now - lastUsed > maxAgeMs) return false;
    if (config.dropHarmfulAt > 0 && (Number(entry.harmful) || 0) >= config.dropHarmfulAt && (Number(entry.harmful) || 0) > (Number(entry.helpful) || 0)) return false;
    return true;
  });
  return store;
}

/**
 * 每个 agent 运行建一个。observe() 在每次工具调用完成后调用一次，返回要附在这次结果后面的文字（没有则 ""）。
 */
export function createOcToolPitfalls(options = {}) {
  const root = typeof options.workspaceRoot === "string" && options.workspaceRoot ? pathP.resolve(options.workspaceRoot) : "";
  const dir = typeof options.dir === "string" && options.dir ? options.dir : ocStoreDir(root);
  const file = pathP.join(dir, "pitfalls.json");
  const config = { ...ocPitfallConfig(dir), ...options.config && typeof options.config === "object" ? options.config : {} };
  const now = typeof options.now === "function" ? options.now : () => Date.now();
  const pendingFailures = new Map(); // tool -> [{ args, sig, at }]
  const pendingFeedback = new Map(); // tool -> { ids, sig }
  const log = typeof options.log === "function" ? options.log : () => {};

  function load() {
    const data = ocReadJson(file, null);
    return data && typeof data === "object" && Array.isArray(data.entries) ? data : { version: 1, entries: [] };
  }
  function mutate(fn) {
    try {
      const store = load();
      fn(store);
      ocPrune(store, config, now());
      ocAtomicWriteJson(file, store);
      const ignore = pathP.join(dir, ".gitignore");
      if (!fsP.existsSync(ignore)) fsP.writeFileSync(ignore, "*\n");
    } catch (error) {
      log(`[tool-pitfalls] write failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  function learn(tool, failure, okArgs) {
    const diff = ocPitfallArgDiff(failure.args, okArgs, { root, minSimilarity: config.minSimilarity });
    if (!diff) return false;
    const diffSig = JSON.stringify(diff.map(({ key, from, to }) => [key, from ?? null, to ?? null]));
    const id = cryptoP.createHash("sha256").update(`${tool}\u0000${failure.sig.key}\u0000${diffSig}`).digest("hex").slice(0, 24);
    const at = now();
    mutate((store) => {
      const existing = store.entries.find((entry) => entry.id === id);
      if (existing) {
        existing.hits = (Number(existing.hits) || 0) + 1;
        existing.lastSeen = at;
        return;
      }
      store.entries.push({ id, tool, errCode: failure.sig.code, errKey: failure.sig.key, errNorm: failure.sig.norm, errSample: ocPitfallRedact(failure.sig.sample), diff, created: at, lastSeen: at, hits: 1, injected: 0, helpful: 0, harmful: 0 });
    });
    return true;
  }
  function hintsFor(tool, sig) {
    const store = ocPrune(load(), config, now());
    const scored = store.entries.filter((entry) => entry.tool === tool).map((entry) => ({ entry, score: ocSignatureMatch(sig, { code: entry.errCode || "", norm: entry.errNorm || "", key: entry.errKey || "" }) })).filter((item) => item.score > 0);
    scored.sort((a, b) => b.score - a.score || (b.entry.helpful - b.entry.harmful) - (a.entry.helpful - a.entry.harmful) || b.entry.hits - a.entry.hits || b.entry.lastSeen - a.entry.lastSeen);
    return config.inject > 0 ? scored.slice(0, config.inject).map((item) => item.entry) : scored.map((item) => item.entry);
  }
  function feedback(tool, failed, sig) {
    const pending = pendingFeedback.get(tool);
    if (!pending) return;
    pendingFeedback.delete(tool);
    if (failed && ocSignatureMatch(pending.sig, sig) <= 0) return; // 换成了别的错误：不算这条记录的功过
    const at = now();
    mutate((store) => {
      for (const entry of store.entries) {
        if (!pending.ids.includes(entry.id)) continue;
        if (failed) entry.harmful = (Number(entry.harmful) || 0) + 1;
        else {
          entry.helpful = (Number(entry.helpful) || 0) + 1;
          entry.lastHelpful = at;
        }
      }
    });
  }
  function format(tool, entries) {
    const lines = entries.map((entry, index) => {
      const changes = (Array.isArray(entry.diff) ? entry.diff : []).map((d) => `${d.key}：${d.from === void 0 ? "（无）" : `「${d.from}」`} → ${d.to === void 0 ? "（去掉）" : `「${d.to}」`}`).join("；");
      return `${index + 1}. 当时的错误：${entry.errSample || entry.errNorm}\n   改动：${changes}（记录 ${entry.hits} 次；提示后有用 ${entry.helpful || 0} 次、无用 ${entry.harmful || 0} 次）`;
    });
    return `<system-reminder>\n【工具避坑记录】${tool} 以前遇到过类似错误，后来改了下面这些参数就成功了。先判断是否适用于这次，不要照搬：\n${lines.join("\n")}\n</system-reminder>`;
  }

  return {
    enabled: config.enabled,
    file,
    /** { toolName, args, failed, text } → 附加文字或 "" */
    observe({ toolName, args, failed, text }) {
      if (!config.enabled) return "";
      const tool = String(toolName ?? "");
      if (!tool || OC_PITFALL_SKIP_TOOLS.has(tool)) return "";
      const body = String(text ?? "");
      if (failed && OC_PITFALL_SKIP_ERRORS.test(body.trim())) return "";
      const sig = failed ? ocPitfallErrorSignature(body, root) : null;
      try {
        feedback(tool, failed, sig);
        if (!failed) {
          const list = pendingFailures.get(tool);
          if (!list?.length) return "";
          // 从最近的失败往前找第一条「相关」的来差分；配上的那条以及同类错误的更早失败都算解决了
          for (let i = list.length - 1; i >= 0; i -= 1) {
            const failure = list[i];
            const diff = ocPitfallArgDiff(failure.args, args, { root, minSimilarity: config.minSimilarity });
            if (diff === void 0) continue;
            if (diff) learn(tool, failure, args);
            pendingFailures.set(tool, list.filter((item) => item !== failure && item.sig.key !== failure.sig.key));
            break;
          }
          return "";
        }
        const list = pendingFailures.get(tool) ?? [];
        list.push({ args: args ?? {}, sig, at: now() });
        pendingFailures.set(tool, list);
        const hints = hintsFor(tool, sig);
        if (!hints.length) return "";
        pendingFeedback.set(tool, { ids: hints.map((entry) => entry.id), sig });
        const ids = hints.map((entry) => entry.id);
        mutate((store) => {
          for (const entry of store.entries) if (ids.includes(entry.id)) entry.injected = (Number(entry.injected) || 0) + 1;
        });
        return format(tool, hints);
      } catch (error) {
        log(`[tool-pitfalls] ${error instanceof Error ? error.message : String(error)}`);
        return "";
      }
    }
  };
}

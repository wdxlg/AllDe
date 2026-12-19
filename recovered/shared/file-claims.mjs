// 借鉴 Workspace Bridge：通用工作区文件/目录/glob 预占登记（claim_files）与写文件自动隐式占用、并发写双向提醒。
// 默认模式 warn（allde.bridge.fileClaimsMode = "warn"）：不阻塞写操作，但在修改他人已登记或刚改过的文件时向双方发出【文件占用提醒】；
// 设为 "block" 时拦截对他人主动显式登记（claim_files）路径的直接覆盖。无需在项目内放置外部脚本，所有工作区开箱即用。
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

const CASE_INSENSITIVE_FS = process.platform === "win32" || process.platform === "darwin";
export const EXPLICIT_CLAIM_TTL_MIN = 30;
export const IMPLICIT_CLAIM_TTL_MIN = 10;
export const MIN_CLAIM_TTL_MIN = 1;
export const MAX_CLAIM_TTL_MIN = 240;
const NOTIFY_DEDUPE_MS = 10 * 60_000;
const MINUTE_MS = 60_000;

export const CLAIM_FILES_TOOL = {
  name: "claim_files",
  title: "文件与目录占用登记（查看 / 预占 / 释放）",
  description: "多 AI 共用同一工作区时的通用文件占用协调工具（支持文件路径、目录或 glob 通配符如 src/auth/**）。"
    + "传 paths 登记显式占用（默认 30 分钟，会话结束自动释放）；"
    + "传 release=true 释放自己的占用（可指定 paths 或 ids，均省略则释放本对话全部占用）；"
    + "传 list=true（或省略全部参数）查看当前工作区的全部占用清单。普通写文件操作也会自动登记 10 分钟隐式占用。",
  inputSchema: {
    type: "object",
    additionalProperties: false,
    properties: {
      paths: {
        type: "array",
        maxItems: 50,
        items: { type: "string", minLength: 1, maxLength: 400 },
        description: "要登记或释放的工作区相对路径、目录或 glob（如 ['src/api/**', 'package.json']）。"
      },
      ids: {
        type: "array",
        maxItems: 50,
        items: { type: "string", minLength: 1, maxLength: 80 },
        description: "release=true 时可按 claim_id 释放。"
      },
      release: {
        type: "boolean",
        description: "true 表示释放本对话的占用；省略 paths 与 ids 时释放本对话全部显式/隐式占用。"
      },
      list: {
        type: "boolean",
        description: "true 表示仅查看当前工作区的活动占用列表。"
      },
      ttl_minutes: {
        type: "integer",
        minimum: MIN_CLAIM_TTL_MIN,
        maximum: MAX_CLAIM_TTL_MIN,
        description: "显式占用的有效分钟数（默认 30，范围 1–240）。"
      },
      task_id: {
        type: "string",
        maxLength: 120,
        description: "可选关联的任务卡 ID。"
      },
      note: {
        type: "string",
        maxLength: 200,
        description: "可选备注（例如正在重构哪个子模块）。"
      }
    }
  },
  annotations: { title: "文件占用登记", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }
};

function defaultBaseDir() {
  const explicit = process.env.ALLDE_FILE_CLAIMS_DIR?.trim();
  if (explicit) return path.resolve(explicit);
  const shared = process.env.ALLDE_SHARED_AUTOMATION_HOME?.trim();
  if (shared) return path.join(path.resolve(shared), "file-claims");
  const portable = process.env.VSCODE_PORTABLE?.trim();
  if (portable) return path.join(path.resolve(portable), "shared-data", "file-claims");
  if (process.platform === "win32") {
    return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "AllDe", "shared-automation", "file-claims");
  }
  return path.join(os.homedir(), ".allde-shared", "file-claims");
}

function normalizeRootSlug(root) {
  if (!root) return "device-global";
  const norm = path.resolve(String(root)).replace(/\\/g, "/").replace(/\/+$/, "");
  const key = CASE_INSENSITIVE_FS ? norm.toLowerCase() : norm;
  const base = path.basename(key).replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 28) || "ws";
  const h = crypto.createHash("sha256").update(key).digest("hex").slice(0, 12);
  return `${base}-${h}`;
}

function normalizePattern(rawInput, root) {
  let s = String(rawInput || "").trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!s) return "";
  const msys = s.match(/^\/([a-zA-Z])(\/.*)$/);
  if (msys) s = `${msys[1]}:${msys[2]}`;
  const hasGlob = /[*?]/.test(s);
  if (!hasGlob && root && (/^[a-zA-Z]:\//.test(s) || s.startsWith("/"))) {
    const rel = path.relative(path.resolve(root), path.resolve(s)).replace(/\\/g, "/");
    if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) s = rel;
  }
  return s.replace(/\/+$/, "") || ".";
}

export function globToClaimRegExp(pattern, caseInsensitive = CASE_INSENSITIVE_FS) {
  const hasGlob = /[*?]/.test(pattern);
  const segs = pattern.split("/");
  let re = "";
  segs.forEach((seg, idx) => {
    const last = idx === segs.length - 1;
    if (seg === "**") {
      re += last ? ".*" : "(?:[^/]*/)*";
      return;
    }
    re += seg.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]");
    if (!last) re += "/";
  });
  return new RegExp(`^${re}${hasGlob ? "" : "(?:/.*)?$"}$`, caseInsensitive ? "i" : "");
}

function hhmm(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function identitySet(owner, dialogueKeys = []) {
  const s = new Set();
  if (typeof owner === "string" && owner.trim()) s.add(owner.trim());
  if (Array.isArray(dialogueKeys)) {
    for (const k of dialogueKeys) {
      if (typeof k === "string" && k.trim()) s.add(k.trim());
    }
  }
  return s;
}

function claimBelongsTo(claim, idSet) {
  if (!claim || !idSet.size) return false;
  if (claim.owner && idSet.has(claim.owner)) return true;
  return Array.isArray(claim.dialogueKeys) && claim.dialogueKeys.some((k) => idSet.has(k));
}

function atomicWriteJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmp, file);
}

function readJsonSafe(file, fallback) {
  try {
    if (!fs.existsSync(file)) return fallback();
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : fallback();
  } catch {
    return fallback();
  }
}

export function formatClaimWarning(hits, blocked = false) {
  const lines = hits.slice(0, 6).map((h) => {
    const who = h.kind === "implicit" ? `对话「${h.agentName}」刚改过（自动登记，` : `对话「${h.agentName}」已预占登记（`;
    const extra = [h.task ? `task:${String(h.task).slice(0, 10)}` : "", h.note || ""].filter(Boolean).join(" · ");
    return `${h.path} 已被${who}${extra ? extra + "，" : ""}${hhmm(h.since)}–${hhmm(h.expiresAt)}）`;
  });
  const tail = blocked
    ? "当前开启了显式占用拦截（block 模式），本次写入未执行；请先改其他文件或在群聊协调对方释放。"
    : "本次写入已照常完成；继续修改同一区域前请注意与对方协调，避免互相覆盖。";
  return `【文件占用提醒】${lines.join("；")}。${tail}`;
}

export class FileClaimStore {
  constructor({ mode, baseDir, now } = {}) {
    this.modeReader = typeof mode === "function" ? mode : () => mode || "warn";
    this.baseDirReader = typeof baseDir === "function" ? baseDir : () => baseDir || defaultBaseDir();
    this.now = typeof now === "function" ? now : () => Date.now();
    this.writing = new Set();
    this.notified = new Map();
    this.pendingOwnerNotices = new Map();
  }

  mode() {
    try {
      const m = String(this.modeReader() || "warn").toLowerCase();
      return m === "block" || m === "off" ? m : "warn";
    } catch {
      return "warn";
    }
  }

  storeFile(root) {
    return path.join(this.baseDirReader(), `${normalizeRootSlug(root)}.json`);
  }

  loadActive(root) {
    const now = this.now();
    const raw = readJsonSafe(this.storeFile(root), () => ({ version: 1, claims: [] }));
    const claims = (Array.isArray(raw.claims) ? raw.claims : []).filter((c) => c && Array.isArray(c.paths) && c.expiresAt > now);
    return claims;
  }

  saveClaims(root, claims) {
    atomicWriteJson(this.storeFile(root), { version: 1, claims });
  }

  queueNoticeForHolder(holderKey, message) {
    if (!holderKey || !message) return;
    const list = this.pendingOwnerNotices.get(holderKey) || [];
    if (!list.includes(message)) {
      list.push(message);
      if (list.length > 8) list.shift();
      this.pendingOwnerNotices.set(holderKey, list);
    }
  }

  drainNoticesFor(owner, dialogueKeys = []) {
    const ids = identitySet(owner, dialogueKeys);
    const out = [];
    for (const k of ids) {
      const list = this.pendingOwnerNotices.get(k);
      if (list?.length) {
        out.push(...list);
        this.pendingOwnerNotices.delete(k);
      }
    }
    return [...new Set(out)];
  }

  claim(root, { owner, dialogueKeys = [], agentName, session = null, paths = [], ttlMinutes, taskId = null, note = "", kind = "explicit" } = {}) {
    const normalized = [...new Set((Array.isArray(paths) ? paths : []).map((p) => normalizePattern(p, root)).filter(Boolean))];
    if (!normalized.length) return { claimed: [], summary: this.summary(root) };
    const now = this.now();
    const ttl = kind === "implicit"
      ? IMPLICIT_CLAIM_TTL_MIN
      : Math.max(MIN_CLAIM_TTL_MIN, Math.min(MAX_CLAIM_TTL_MIN, Number(ttlMinutes) || EXPLICIT_CLAIM_TTL_MIN));
    const expiresAt = now + ttl * MINUTE_MS;
    const ids = identitySet(owner, dialogueKeys);
    let claims = this.loadActive(root);

    // Refresh or merge same-dialogue same-kind overlapping patterns instead of piling up duplicates.
    const existing = claims.find((c) => c.kind === kind && claimBelongsTo(c, ids) && (kind === "implicit" || (c.note || "") === String(note || "")));
    let record;
    if (existing) {
      const merged = new Set([...existing.paths, ...normalized]);
      existing.paths = [...merged].slice(-80);
      existing.expiresAt = Math.max(existing.expiresAt, expiresAt);
      if (taskId) existing.task = taskId;
      if (agentName) existing.agentName = agentName;
      record = existing;
    } else {
      record = {
        id: `fc_${now.toString(36)}_${crypto.randomBytes(3).toString("hex")}`,
        owner: owner || null,
        dialogueKeys: [...ids].slice(0, 16),
        agentName: String(agentName || owner || "AI").slice(0, 60),
        session: session || null,
        paths: normalized,
        task: taskId || null,
        note: String(note || "").slice(0, 200) || undefined,
        kind,
        createdAt: now,
        expiresAt
      };
      claims.push(record);
    }
    if (claims.length > 300) claims = claims.slice(-300);
    this.saveClaims(root, claims);

    // Also report if any of these newly claimed paths are ALREADY claimed by another dialogue!
    const conflicts = this.findHits(claims, ids, normalized);
    return { claim: record, conflicts, summary: this.summaryFrom(claims) };
  }

  release(root, { owner, dialogueKeys = [], paths, ids: targetIds } = {}) {
    const callerIds = identitySet(owner, dialogueKeys);
    const active = this.loadActive(root);
    const idFilter = Array.isArray(targetIds) && targetIds.length ? new Set(targetIds.map((x) => String(x).trim())) : null;
    const pathFilter = Array.isArray(paths) && paths.length
      ? new Set(paths.map((p) => normalizePattern(p, root).toLowerCase()).filter(Boolean))
      : null;

    let released = 0;
    const kept = [];
    for (const c of active) {
      if (!claimBelongsTo(c, callerIds)) {
        kept.push(c);
        continue;
      }
      if (!idFilter && !pathFilter) {
        released += 1;
        continue;
      }
      if (idFilter && idFilter.has(c.id)) {
        released += 1;
        continue;
      }
      if (pathFilter) {
        const rem = c.paths.filter((p) => !pathFilter.has(p.toLowerCase()));
        if (rem.length === 0) {
          released += 1;
          continue;
        }
        if (rem.length < c.paths.length) {
          released += 1;
          kept.push({ ...c, paths: rem });
          continue;
        }
      }
      kept.push(c);
    }
    this.saveClaims(root, kept);
    return { released, summary: this.summaryFrom(kept) };
  }

  releaseBySession(root, sessionOrOwner) {
    if (!sessionOrOwner) return 0;
    const active = this.loadActive(root);
    const kept = active.filter((c) => !(c.kind === "explicit" && (c.session === sessionOrOwner || c.owner === sessionOrOwner)));
    const diff = active.length - kept.length;
    if (diff > 0) this.saveClaims(root, kept);
    return diff;
  }

  summaryFrom(claims) {
    const byAgent = {};
    const list = claims.map((c) => {
      const prev = byAgent[c.agentName] || [];
      byAgent[c.agentName] = [...new Set([...prev, ...c.paths])];
      return {
        id: c.id,
        agent: c.agentName,
        kind: c.kind,
        task: c.task,
        note: c.note,
        paths: c.paths,
        since: c.createdAt,
        expires_at: c.expiresAt
      };
    });
    return { claims: list, byAgent };
  }

  summary(root) {
    return this.summaryFrom(this.loadActive(root));
  }

  findHits(claims, callerIds, normalizedPaths) {
    const hits = [];
    for (const c of claims) {
      if (claimBelongsTo(c, callerIds)) continue;
      const matchers = c.paths.map((pat) => ({ pat, re: globToClaimRegExp(pat) }));
      for (const p of normalizedPaths) {
        const hitPat = matchers.find((m) => m.re.test(p) || (!/[*?]/.test(p) && globToClaimRegExp(p).test(m.pat)));
        if (hitPat) {
          hits.push({
            path: p,
            pattern: hitPat.pat,
            claimId: c.id,
            owner: c.owner,
            holderKeys: [c.owner, ...(c.dialogueKeys || [])].filter(Boolean),
            agentName: c.agentName,
            task: c.task,
            note: c.note,
            kind: c.kind,
            since: c.createdAt,
            expiresAt: c.expiresAt
          });
        }
      }
    }
    return hits;
  }

  checkBeforeWrite(root, owner, dialogueKeys, rawPaths, writerName = "其他对话") {
    const mode = this.mode();
    if (mode === "off") return { blocked: false, hits: [], text: null };
    const normalized = [...new Set((Array.isArray(rawPaths) ? rawPaths : []).map((p) => normalizePattern(p, root)).filter(Boolean))];
    if (!normalized.length) return { blocked: false, hits: [], text: null };
    const callerIds = identitySet(owner, dialogueKeys);
    const active = this.loadActive(root);
    const hits = this.findHits(active, callerIds, normalized);
    const explicitHits = hits.filter((h) => h.kind === "explicit");
    const blocked = mode === "block" && explicitHits.length > 0;
    const effectiveHits = blocked ? explicitHits : hits;
    if (!effectiveHits.length) return { blocked: false, hits: [], text: null };

    // Queue deduplicated reverse notice for the original claim holder(s).
    const now = this.now();
    for (const h of effectiveHits) {
      const dedupeKey = `${owner || writerName}|${h.claimId}|${h.path}`;
      const last = this.notified.get(dedupeKey) || 0;
      if (now - last >= NOTIFY_DEDUPE_MS) {
        this.notified.set(dedupeKey, now);
        const actionWord = blocked ? "试图修改但已被占用保护拦截" : "刚修改了";
        const reverseNote = `【文件占用双向提醒】对话「${writerName}」${actionWord}你占用的路径 ${h.path}（匹配 ${h.pattern}）。继续修改前请用 read_files 核对最新内容。`;
        for (const hk of h.holderKeys) this.queueNoticeForHolder(hk, reverseNote);
      }
    }
    return {
      blocked,
      hits: effectiveHits,
      text: formatClaimWarning(effectiveHits, blocked)
    };
  }

  /** Track concurrent in-flight writes and auto-register 10-min implicit claim upon completion. */
  beginWrite(root, { owner, dialogueKeys = [], agentName = "AI", paths = [], taskId = null } = {}) {
    const mode = this.mode();
    if (mode === "off") return () => null;
    const normalized = [...new Set((Array.isArray(paths) ? paths : []).map((p) => normalizePattern(p, root)).filter(Boolean))];
    if (!normalized.length) return () => null;
    const callerIds = identitySet(owner, dialogueKeys);
    const inflightConflicts = new Map();
    const entry = { rootKey: normalizeRootSlug(root), callerIds, agentName, paths: normalized, inflightConflicts };

    for (const other of this.writing) {
      if (other.rootKey !== entry.rootKey) continue;
      let sameCaller = false;
      for (const id of callerIds) if (other.callerIds.has(id)) { sameCaller = true; break; }
      if (sameCaller) continue;
      for (const p of normalized) {
        for (const q of other.paths) {
          const pLow = CASE_INSENSITIVE_FS ? p.toLowerCase() : p;
          const qLow = CASE_INSENSITIVE_FS ? q.toLowerCase() : q;
          if (pLow === qLow || pLow.startsWith(qLow + "/") || qLow.startsWith(pLow + "/")) {
            inflightConflicts.set(p, other.agentName);
            other.inflightConflicts.set(q, agentName);
          }
        }
      }
    }
    this.writing.add(entry);

    return (succeeded, extraPaths = []) => {
      this.writing.delete(entry);
      if (!succeeded) return null;
      const allWritten = [...new Set([...normalized, ...(Array.isArray(extraPaths) ? extraPaths : []).map((p) => normalizePattern(p, root)).filter(Boolean)])];
      this.claim(root, { owner, dialogueKeys, agentName, paths: allWritten, taskId, kind: "implicit" });
      if (!inflightConflicts.size) return null;
      const pairs = [...inflightConflicts.entries()].slice(0, 5).map(([p, who]) => `${p}（与「${who}」同时写入）`);
      return `【并发写入提醒】检测到与另一对话同时写入相同路径：${pairs.join("、")}。请立即用 read_files 核对磁盘最终内容，避免覆盖彼此修改。`;
    };
  }
}

// edit-diag-20261210: 编辑后诊断回填（扩展侧）。
// 写文件成功后，打开被改的文件让语言服务处理，等待它为该文件发布诊断，再把错误 / 警告整理成一段文字附到工具结果里。
// 语言服务在等待时间内没有为某个文件发布诊断时，明确写「诊断：未检查（语言服务未返回）」，绝不当成没有错误。
// 等待时长是可覆盖的默认值：设置 allde.chat.editDiagnosticsWaitMs / editDiagnosticsSettleMs，调用方也可以按次传 waitMs / settleMs。
// 关闭：allde.chat.editDiagnostics = false。
const vscodeD = require("vscode");
const pathD = require("node:path");
const fsD = require("node:fs");

export const OC_EDIT_DIAG_MARK = "[编辑后诊断]";
export const OC_EDIT_DIAG_TOOLS = new Set(["apply_patch", "write_files", "write_file", "edit_file", "create_file"]);
const OC_EDIT_DIAG_DEFAULT_WAIT_MS = 3000;
const OC_EDIT_DIAG_DEFAULT_SETTLE_MS = 800;

// 每个文件最近一次「语言服务发布诊断」的时间。模块加载即开始记录，这样写完文件到开始等待之间发布的诊断也不会错过。
const ocDiagChangedAt = new Map();
const ocDiagWaiters = new Set();
let ocDiagTracking = false;
function ocDiagKey(file) {
  return pathD.resolve(String(file)).replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}
export function ocEditDiagnosticsTrack() {
  if (ocDiagTracking) return;
  try {
    vscodeD.languages.onDidChangeDiagnostics((event) => {
      const now = Date.now();
      for (const uri of event?.uris ?? []) {
        if (uri?.scheme === "file" && uri.fsPath) ocDiagChangedAt.set(ocDiagKey(uri.fsPath), now);
      }
      for (const wake of [...ocDiagWaiters]) {
        try { wake(); } catch {}
      }
    });
    ocDiagTracking = true;
  } catch {
  }
}
ocEditDiagnosticsTrack();

function ocNonNegative(value) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : void 0;
}
export function ocEditDiagnosticsSettings(overrides = {}) {
  let config;
  try { config = vscodeD.workspace.getConfiguration("allde.chat"); } catch { config = void 0; }
  const get = (key, fallback) => {
    try {
      const value = config?.get(key);
      return value === void 0 || value === null ? fallback : value;
    } catch {
      return fallback;
    }
  };
  return {
    enabled: get("editDiagnostics", true) !== false,
    waitMs: ocNonNegative(overrides.waitMs) ?? ocNonNegative(get("editDiagnosticsWaitMs", void 0)) ?? OC_EDIT_DIAG_DEFAULT_WAIT_MS,
    settleMs: ocNonNegative(overrides.settleMs) ?? ocNonNegative(get("editDiagnosticsSettleMs", void 0)) ?? OC_EDIT_DIAG_DEFAULT_SETTLE_MS,
    // 0 = 全部列出（默认）；设置为正数时每个文件只列这么多条，其余给出条数
    maxItems: ocNonNegative(overrides.maxItems) ?? ocNonNegative(get("editDiagnosticsMaxItems", 0)) ?? 0,
    warnings: get("editDiagnosticsWarnings", true) !== false
  };
}

function ocSeverityName(severity) {
  return severity === 0 ? "错误" : severity === 1 ? "警告" : severity === 2 ? "信息" : "提示";
}
function ocDiagCode(code) {
  if (code === void 0 || code === null) return "";
  if (typeof code === "object") return String(code.value ?? "");
  return String(code);
}
function ocRelOf(file, root) {
  if (!root) return file.replace(/\\/g, "/");
  const rel = pathD.relative(root, file);
  return (!rel || rel.startsWith("..") || pathD.isAbsolute(rel) ? file : rel).replace(/\\/g, "/");
}

/** 一个文件的诊断段落（不含总标题）。status: ok | unchecked。 */
function ocFormatFile(entry, settings) {
  if (entry.status !== "ok") return `- ${entry.rel} 诊断：未检查（${entry.reason}）`;
  const errors = entry.items.filter((item) => item.severity === 0);
  const warnings = settings.warnings ? entry.items.filter((item) => item.severity === 1) : [];
  if (!errors.length && !warnings.length) return `- ${entry.rel} 诊断：无错误${settings.warnings ? "或警告" : ""}（语言服务已返回）`;
  const shown = [...errors, ...warnings];
  const limit = settings.maxItems > 0 ? settings.maxItems : shown.length;
  const lines = [`- ${entry.rel} 诊断：${errors.length} 个错误${settings.warnings ? `，${warnings.length} 个警告` : ""}`];
  for (const item of shown.slice(0, limit)) {
    const tag = [item.source, item.code].filter(Boolean).join(" ");
    lines.push(`  L${item.line}:${item.column} ${ocSeverityName(item.severity)}${tag ? ` [${tag}]` : ""} ${item.message}`);
  }
  if (shown.length > limit) lines.push(`  …另有 ${shown.length - limit} 条，用 get_diagnostics 查看全部`);
  return lines.join("\n");
}

/**
 * 收集若干文件编辑后的诊断。
 * options.since：编辑开始的时间（ms）；只有在这之后语言服务发布过诊断的文件才算「已返回」。不传则取调用时刻。
 * options.waitMs / settleMs：覆盖默认等待；options.root：结果里显示相对路径用；options.signal：取消。
 * 返回 { disabled?, files: [{ path, key, rel, status, reason?, items, text }], text, waitMs, settleMs }。
 */
export async function ocCollectEditDiagnostics(paths, options = {}) {
  const settings = ocEditDiagnosticsSettings(options);
  if (!settings.enabled && options.force !== true) return { disabled: true, files: [], text: "" };
  ocEditDiagnosticsTrack();
  const root = typeof options.root === "string" && options.root ? pathD.resolve(options.root) : void 0;
  const since = Number.isFinite(Number(options.since)) && Number(options.since) > 0 ? Number(options.since) : Date.now();
  const seenKeys = new Set();
  const files = [];
  for (const raw of Array.isArray(paths) ? paths : []) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const abs = root ? pathD.resolve(root, raw.trim()) : pathD.resolve(raw.trim());
    const key = ocDiagKey(abs);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    files.push({ path: abs, key, rel: ocRelOf(abs, root), status: "pending", reason: "", items: [] });
  }
  if (!files.length) return { files: [], text: "" };
  const signal = options.signal;
  for (const file of files) {
    let exists = false;
    try { exists = fsD.statSync(file.path).isFile(); } catch {}
    if (!exists) {
      file.status = "unchecked";
      file.reason = "文件已不存在，可能已被删除或移动";
      continue;
    }
    try {
      await vscodeD.workspace.openTextDocument(vscodeD.Uri.file(file.path));
    } catch (error) {
      file.status = "unchecked";
      file.reason = `无法打开文件：${error instanceof Error ? error.message : String(error)}`;
    }
  }
  const pending = () => files.filter((file) => file.status === "pending");
  const startedAt = Date.now();
  await new Promise((resolve) => {
    let timer;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      ocDiagWaiters.delete(check);
      try { signal?.removeEventListener?.("abort", finish); } catch {}
      resolve();
    };
    // 每个文件：第一次收到发布后，再等它安静 settleMs（类型检查往往先发语法、后发语义）；
    // 一直没收到发布的文件等满 waitMs。全部有结论就提前结束。
    function check() {
      if (finished) return;
      if (signal?.aborted) return finish();
      const now = Date.now();
      let nextAt = Infinity;
      let open = false;
      for (const file of pending()) {
        const changedAt = ocDiagChangedAt.get(file.key);
        if (changedAt !== void 0 && changedAt >= since) {
          const quietAt = changedAt + settings.settleMs;
          const capAt = startedAt + settings.waitMs + settings.settleMs;
          if (now < quietAt && now < capAt) {
            open = true;
            nextAt = Math.min(nextAt, quietAt, capAt);
          }
        } else if (now < startedAt + settings.waitMs) {
          open = true;
          nextAt = Math.min(nextAt, startedAt + settings.waitMs);
        }
      }
      if (!open) return finish();
      clearTimeout(timer);
      timer = setTimeout(check, Math.max(10, nextAt - now));
    }
    ocDiagWaiters.add(check);
    try { signal?.addEventListener?.("abort", finish, { once: true }); } catch {}
    check();
  });
  for (const file of pending()) {
    const changedAt = ocDiagChangedAt.get(file.key);
    if (changedAt === void 0 || changedAt < since) {
      file.status = "unchecked";
      file.reason = signal?.aborted ? "已取消" : "语言服务未返回";
      continue;
    }
    file.status = "ok";
    try {
      file.items = vscodeD.languages.getDiagnostics(vscodeD.Uri.file(file.path)).filter((d) => d && (d.severity === 0 || d.severity === 1)).map((d) => ({
        severity: d.severity,
        line: (d.range?.start?.line ?? 0) + 1,
        column: (d.range?.start?.character ?? 0) + 1,
        source: typeof d.source === "string" ? d.source : "",
        code: ocDiagCode(d.code),
        message: String(d.message ?? "").replace(/\s+/g, " ").trim()
      })).sort((a, b) => a.severity - b.severity || a.line - b.line || a.column - b.column);
    } catch (error) {
      file.status = "unchecked";
      file.reason = `读取诊断失败：${error instanceof Error ? error.message : String(error)}`;
    }
  }
  for (const file of files) file.text = ocFormatFile(file, settings);
  const seconds = (settings.waitMs / 1e3).toFixed(settings.waitMs % 1e3 ? 1 : 0);
  const text = `${OC_EDIT_DIAG_MARK}（等待语言服务最多 ${seconds}s；「未检查」表示没有拿到结论，不代表没有错误）\n${files.map((file) => file.text).join("\n")}`;
  return { files: files.map(({ path, key, rel, status, reason, items, text: fileText }) => ({ path, key, rel, status, reason, items, text: fileText })), text, waitMs: settings.waitMs, settleMs: settings.settleMs };
}

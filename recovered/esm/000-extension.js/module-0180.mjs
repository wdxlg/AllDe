// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: extensions/allde/src/tool-presentation.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { boundedTechnicalText } from "./module-0179.mjs";


// extensions/allde/src/tool-presentation.ts
init_define_ALLDE_BUILD_INFO();

var vscode18 = __toESM(require("vscode"));
var import_node_path_tp = __toESM(require("node:path"));
var import_node_fs_tp = __toESM(require("node:fs"));

var MAX_PREVIEW_ITEMS = 12;

function presentationKind(toolName) {
  if (typeof toolName === "string" && toolName.startsWith("host:")) {
    const bare = toolName.slice(5).toLowerCase();
    if (bare === "present_file" || bare === "present_files") return "artifacts";
    if (bare === "bash" || bare === "sh" || bare === "terminal" || bare === "run_command") return "terminal";
    if (bare.includes("write") || bare.includes("edit") || bare.includes("patch") || bare.includes("replace") || bare === "create_file") return "edit";
    if (bare === "glob" || bare === "ls" || bare === "list_dir" || bare === "list_directory" || bare.includes("read") || bare.includes("view") || bare === "cat") return "files";
    if (bare.includes("search") || bare.includes("grep") || bare.includes("find") || bare === "fetch_page" || bare === "webfetch" || bare === "web_fetch") return "search";
    if (bare.includes("file")) return "files";
    return "generic";
  }
  switch (toolName) {
    case "find_files":
    case "read_files":
    case "read_file":
    case "view_file":
    case "glob":
    case "list_directory":
      return "files";
    case "search_files":
    case "grep":
    case "web_search":
    case "web_fetch":
    case "webfetch":
    case "fetch_page":
      return "search";
    case "apply_patch":
    case "write_files":
    case "write_file":
    case "edit_file":
    case "create_file":
    case "multi_edit":
    case "replace_in_file":
    case "str_replace_based_edit_tool":
    case "workspace_changes":
      return "edit";
    case "run_command":
    case "get_command_output":
    case "send_command_input":
      return "terminal";
    case "get_diagnostics":
      return "diagnostics";
    case "lsp":
      return "lsp";
    case "present_files":
      return "artifacts";
    case "report_progress":
    case "progress_widget":
    case "send_notification":
      return "progress";
    default:
      return "generic";
  }
}

function field2(text2, name) {
  const match = text2.match(new RegExp(`^${name}:\\s*(.+)$`, "m"));
  return match?.[1]?.trim();
}

function integerField(text2, name) {
  const value = field2(text2, name);
  if (!value) return void 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : void 0;
}

function parseJsonString(value) {
  if (!value) return void 0;
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "string" ? parsed : value;
  } catch {
    return value.replace(/^"|"$/g, "");
  }
}

function blockBetween2(text2, begin, end) {
  const start = text2.indexOf(begin);
  if (start < 0) return void 0;
  const contentStart = start + begin.length;
  const finish = text2.indexOf(end, contentStart);
  const value = text2.slice(contentStart, finish >= 0 ? finish : void 0).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
  return value || void 0;
}

function relativeResource(root, relativePath, line, column) {
  if (!relativePath || typeof relativePath !== "string") return void 0;
  let raw = relativePath.trim();
  if (!raw || raw.startsWith("(") || raw.startsWith("\u2026")) return void 0;
  if (/^https?:\/\//i.test(raw)) return void 0;
  if (/^file:\/\//i.test(raw)) {
    try { raw = vscode18.Uri.parse(raw).fsPath || raw; } catch {}
  }
  let uri;
  if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith("\\\\") || (raw.startsWith("/") && !raw.startsWith("//"))) {
    uri = vscode18.Uri.file(raw);
  } else {
    if (!root) return void 0;
    const clean = raw.replace(/\\/g, "/").replace(/^\.\//, "");
    let segs = clean.split("/").filter(Boolean);
    if (!segs.length) return void 0;
    if (root.scheme === "file" && segs.length > 1) {
      try {
        const rootFs = root.fsPath;
        const rootBase = import_node_path_tp.default.basename(rootFs);
        if (rootBase && segs[0].toLowerCase() === rootBase.toLowerCase()) {
          const candidateDirect = import_node_path_tp.default.join(rootFs, ...segs);
          const candidateStripped = import_node_path_tp.default.join(rootFs, ...segs.slice(1));
          if (!import_node_fs_tp.default.existsSync(candidateDirect) && import_node_fs_tp.default.existsSync(candidateStripped)) {
            segs = segs.slice(1);
          }
        }
        const finalCandidate = import_node_path_tp.default.join(rootFs, ...segs);
        if (!import_node_fs_tp.default.existsSync(finalCandidate)) {
          const probeRoots = [
            import_node_path_tp.default.dirname(rootFs),
            ...(process.platform === "win32" ? ["E:\\", "D:\\", "C:\\"] : [])
          ];
          for (const pr of probeRoots) {
            if (!pr) continue;
            const altPath = import_node_path_tp.default.join(pr, ...segs);
            if (import_node_fs_tp.default.existsSync(altPath)) {
              uri = vscode18.Uri.file(altPath);
              break;
            }
          }
        }
      } catch {}
    }
    if (!uri) uri = vscode18.Uri.joinPath(root, ...segs);
  }
  if (!line) return uri;
  const start = new vscode18.Position(Math.max(0, line - 1), Math.max(0, (column ?? 1) - 1));
  return new vscode18.Location(uri, new vscode18.Range(start, start));
}

function durationMetric(durationMs) {
  if (durationMs === void 0) return [];
  return [{ label: "Duration", value: durationMs < 1e3 ? `${durationMs} ms` : `${(durationMs / 1e3).toFixed(1)} s` }];
}

function formatDurationMs(ms) {
  return ms >= 1e3 && ms % 1e3 === 0 ? `${ms / 1e3} s` : `${ms} ms`;
}

function withOverflowItem(items, total) {
  if (items.length <= MAX_PREVIEW_ITEMS) return items;
  const visible = items.slice(0, MAX_PREVIEW_ITEMS);
  visible.push({ label: `\u2026 ${Math.max(0, total - MAX_PREVIEW_ITEMS)} more` });
  return visible;
}

function findFilesPresentation(text2, root, durationMs) {
  const total = integerField(text2, "returned_files") ?? 0;
  const marker = "--- FILES ---";
  const section = text2.includes(marker) ? text2.split(marker, 2)[1] ?? "" : "";
  const paths = section.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("===") && !line.startsWith("NOTE:") && line !== "(no matching files)");
  const pattern = field2(text2, "patterns");
  const scope = parseJsonString(field2(text2, "scope")) ?? ".";
  return {
    title: total === 1 ? "Found 1 file" : `Found ${total} files`,
    summary: pattern ? `Searched ${scope} for ${pattern}.` : `Searched ${scope}.`,
    items: withOverflowItem(paths.map((path36) => ({ label: path36, resource: relativeResource(root, path36) })), total),
    metrics: [{ label: "Files", value: String(total) }, ...durationMetric(durationMs)]
  };
}

function searchFilesPresentation(text2, root, durationMs) {
  const total = integerField(text2, "returned_matches") ?? 0;
  const files = integerField(text2, "files_with_matches") ?? 0;
  const pattern = parseJsonString(field2(text2, "pattern")) ?? "";
  const scope = parseJsonString(field2(text2, "scope")) ?? ".";
  const items = [];
  const seen = /* @__PURE__ */ new Set();
  for (const match of text2.matchAll(/^(.+?):(\d+):(\d+)$/gm)) {
    const path36 = match[1]?.trim();
    const line = Number(match[2]);
    const column = Number(match[3]);
    const key = `${path36}:${line}:${column}`;
    if (!path36 || seen.has(key)) continue;
    seen.add(key);
    items.push({ label: path36, description: `Line ${line}`, resource: relativeResource(root, path36, line, column) });
  }
  return {
    title: total === 1 ? "Found 1 match" : `Found ${total} matches`,
    summary: pattern ? `Searched ${scope} for \u201C${pattern}\u201D.` : `Searched ${scope}.`,
    items: withOverflowItem(items, total),
    metrics: [{ label: "Matches", value: String(total) }, { label: "Files", value: String(files) }, ...durationMetric(durationMs)]
  };
}

function readFilesPresentation(text2, root, durationMs) {
  const requested = integerField(text2, "requested") ?? 0;
  const succeeded = integerField(text2, "succeeded") ?? requested;
  const failed = integerField(text2, "failed") ?? 0;
  const truncated = integerField(text2, "truncated") ?? 0;
  const items = [];
  for (const block of text2.split("=== FILE BEGIN ===").slice(1)) {
    const path36 = parseJsonString(field2(block, "path"));
    if (!path36) continue;
    const status = field2(block, "status") ?? "unknown";
    const lines = field2(block, "lines");
    const startLine = lines ? Number.parseInt(lines.split("-", 1)[0] ?? "1", 10) : void 0;
    items.push({
      label: path36,
      description: status === "success" ? lines ? `Lines ${lines}` : "Read" : status,
      resource: relativeResource(root, path36, Number.isFinite(startLine) ? startLine : void 0)
    });
  }
  return {
    title: succeeded === 1 ? "Read 1 file" : `Read ${succeeded} files`,
    summary: failed > 0 ? `${succeeded} succeeded and ${failed} failed.` : `${succeeded} file${succeeded === 1 ? "" : "s"} read successfully.`,
    items: withOverflowItem(items, items.length),
    metrics: [
      { label: "Requested", value: String(requested) },
      ...truncated ? [{ label: "Truncated", value: String(truncated) }] : [],
      ...durationMetric(durationMs)
    ]
  };
}

function applyPatchPresentation(text2, root, durationMs) {
  const filesChanged = integerField(text2, "files_changed") ?? 0;
  const additions = integerField(text2, "additions") ?? 0;
  const deletions = integerField(text2, "deletions") ?? 0;
  const items = [];
  for (const block of text2.split("--- FILE ---").slice(1)) {
    const path36 = parseJsonString(field2(block, "destination_path")) ?? parseJsonString(field2(block, "path"));
    if (!path36) continue;
    items.push({
      label: path36,
      description: field2(block, "action") ?? "updated",
      resource: (() => { const ocAbs = parseJsonString(field2(block, "absolute_path")); return ocAbs ? vscode18.Uri.file(ocAbs) : relativeResource(root, path36); })(),
      added: integerField(block, "additions"),
      removed: integerField(block, "deletions")
    });
  }
  const diff = blockBetween2(text2, "--- CANONICAL APPLIED DIFF ---", "=== APPLY_PATCH END ===")?.replace(/\r?\nNOTE: Diff display was truncated;[\s\S]*$/, "");
  return {
    title: filesChanged === 1 ? "Updated 1 file" : `Updated ${filesChanged} files`,
    summary: `${additions} line${additions === 1 ? "" : "s"} added and ${deletions} removed.`,
    items: items.slice(0, 100),
    metrics: [
      { label: "Files", value: String(filesChanged) },
      { label: "Added", value: `+${additions}` },
      { label: "Removed", value: `\u2212${deletions}` },
      ...durationMetric(durationMs)
    ],
    diff,
    diffPreview: parseUnifiedDiffPreview2(diff)
  };
}

var MAX_DIFF_PREVIEW_FILES2 = 8;

var MAX_DIFF_PREVIEW_HUNKS_PER_FILE2 = 4;

var MAX_DIFF_PREVIEW_LINES_PER_HUNK2 = 18;

function diffPath2(header) {
  const value = header.trim();
  if (!value || value === "/dev/null") return void 0;
  return value.replace(/^[ab]\//, "");
}

function parseUnifiedDiffPreview2(diff) {
  if (!diff) return [];
  const lines = diff.split(/\r?\n/);
  const files = [];
  let currentFile;
  let currentHunk;
  let oldLine = 0;
  let newLine = 0;
  const finishHunk = () => {
    if (!currentFile || !currentHunk) return;
    if (currentFile.hunks.length < MAX_DIFF_PREVIEW_HUNKS_PER_FILE2) currentFile.hunks.push(currentHunk);
    else currentFile.truncated = true;
    currentHunk = void 0;
  };
  const finishFile = () => {
    finishHunk();
    if (!currentFile) return;
    if (files.length < MAX_DIFF_PREVIEW_FILES2) files.push(currentFile);
    else if (files.length) files[files.length - 1].truncated = true;
    currentFile = void 0;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line.startsWith("--- ")) {
      finishFile();
      const oldPath = diffPath2(line.slice(4));
      const next = lines[index + 1];
      const newPath = next?.startsWith("+++ ") ? diffPath2(next.slice(4)) : void 0;
      const path36 = newPath ?? oldPath;
      if (path36) currentFile = { path: path36, hunks: [] };
      if (next?.startsWith("+++ ")) index += 1;
      continue;
    }
    if (!currentFile) continue;
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      finishHunk();
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      currentHunk = { lines: [] };
      continue;
    }
    if (!currentHunk || line === "\\ No newline at end of file" || line === "... <diff truncated>") continue;
    const marker = line[0];
    if (marker !== " " && marker !== "+" && marker !== "-") continue;
    const previewLine = marker === "+" ? { kind: "add", newLine, text: line.slice(1) } : marker === "-" ? { kind: "delete", oldLine, text: line.slice(1) } : { kind: "context", oldLine, newLine, text: line.slice(1) };
    if (currentHunk.lines.length < MAX_DIFF_PREVIEW_LINES_PER_HUNK2) currentHunk.lines.push(previewLine);
    else currentHunk.truncated = true;
    if (marker !== "+") oldLine += 1;
    if (marker !== "-") newLine += 1;
  }
  finishFile();
  return files;
}

function ocUnescapePartialJsonString(raw) {
  if (typeof raw !== "string" || !raw) return "";
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    if (i + 1 >= raw.length) break;
    const next = raw[i + 1];
    i += 1;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === '"' || next === "\\" || next === "/") out += next;
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "u" && i + 4 < raw.length && /^[0-9a-fA-F]{4}$/.test(raw.slice(i + 1, i + 5))) {
      out += String.fromCharCode(parseInt(raw.slice(i + 1, i + 5), 16));
      i += 4;
    } else out += next;
  }
  return out;
}

function ocExtractPartialJsonField(raw, key) {
  if (typeof raw !== "string" || !raw) return void 0;
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`"${escapedKey}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"?`);
  const m = re.exec(raw);
  return m ? ocUnescapePartialJsonString(m[1]) : void 0;
}

function parseStreamingToolArgs(toolName, rawArgsText) {
  if (rawArgsText && typeof rawArgsText === "object") return rawArgsText;
  const text2 = typeof rawArgsText === "string" ? rawArgsText.trim() : "";
  if (!text2) return {};
  try {
    const parsed = JSON.parse(text2);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch {
  }
  const out = {};
  for (const key of ["patch", "command", "cmd", "script", "path", "file", "filePath", "file_path", "target", "directory", "dir", "pattern", "query", "regex", "search", "url", "uri", "operation", "mode", "action", "description", "prompt", "name", "agent", "message", "command_id", "input"]) {
    const val = ocExtractPartialJsonField(text2, key);
    if (val !== void 0) out[key] = val;
  }
  const msMatch = /"ms"\s*:\s*(\d+)/.exec(text2);
  if (msMatch) out.ms = Number(msMatch[1]);
  if (toolName === "read_files" && !Array.isArray(out.files)) {
    const files = [];
    const filesIdx = text2.indexOf('"files"');
    if (filesIdx >= 0) {
      const slice = text2.slice(filesIdx);
      for (const m of slice.matchAll(/"path"\s*:\s*"((?:\\.|[^"\\])*)"?/g)) {
        const p = ocUnescapePartialJsonString(m[1]).trim();
        if (p) files.push({ path: p });
      }
    }
    if (files.length) out.files = files;
  }
  if (toolName === "find_files" && !Array.isArray(out.patterns)) {
    const patMatch = /"patterns"\s*:\s*\[([^\]]*)/.exec(text2);
    if (patMatch) {
      const pats = [];
      for (const m of patMatch[1].matchAll(/"((?:\\.|[^"\\])*)"/g)) {
        const p = ocUnescapePartialJsonString(m[1]).trim();
        if (p) pats.push(p);
      }
      if (pats.length) out.patterns = pats;
    }
  }
  return out;
}

function parseCodexPatchPreview(patch) {
  if (typeof patch !== "string" || !patch) return { paths: [], added: 0, removed: 0, diffPreview: [] };
  const lines = patch.split(/\r?\n/);
  const paths = [];
  const files = [];
  let added = 0;
  let removed = 0;
  let currentFile;
  let currentHunk;
  let oldLine = 1;
  let newLine = 1;
  const finishHunk = () => {
    if (!currentFile || !currentHunk || !currentHunk.lines.length) {
      currentHunk = void 0;
      return;
    }
    if (currentFile.hunks.length < MAX_DIFF_PREVIEW_HUNKS_PER_FILE2) currentFile.hunks.push(currentHunk);
    else currentFile.truncated = true;
    currentHunk = void 0;
  };
  const finishFile = () => {
    finishHunk();
    if (!currentFile) return;
    if (files.length < MAX_DIFF_PREVIEW_FILES2) files.push(currentFile);
    else if (files.length) files[files.length - 1].truncated = true;
    currentFile = void 0;
  };
  for (const line of lines) {
    const fileMatch = /^\*\*\* (?:Update|Add|Delete) File:\s*(.+)$/.exec(line);
    if (fileMatch) {
      finishFile();
      const p = fileMatch[1].trim();
      if (p) {
        if (!paths.includes(p)) paths.push(p);
        currentFile = { path: p, hunks: [] };
        oldLine = 1;
        newLine = 1;
        if (line.startsWith("*** Add File:")) currentHunk = { lines: [] };
      }
      continue;
    }
    if (!currentFile || line.startsWith("*** ")) continue;
    if (line.startsWith("@@")) {
      finishHunk();
      const hm = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      oldLine = hm ? Number(hm[1]) : 1;
      newLine = hm ? Number(hm[2]) : 1;
      currentHunk = { lines: [] };
      continue;
    }
    const marker = line[0];
    if (marker !== "+" && marker !== "-" && marker !== " ") continue;
    if (!currentHunk) currentHunk = { lines: [] };
    if (marker === "+") added += 1;
    else if (marker === "-") removed += 1;
    const previewLine = marker === "+" ? { kind: "add", newLine, text: line.slice(1) } : marker === "-" ? { kind: "delete", oldLine, text: line.slice(1) } : { kind: "context", oldLine, newLine, text: line.slice(1) };
    if (currentHunk.lines.length < MAX_DIFF_PREVIEW_LINES_PER_HUNK2) currentHunk.lines.push(previewLine);
    else currentHunk.truncated = true;
    if (marker !== "+") oldLine += 1;
    if (marker !== "-") newLine += 1;
  }
  finishFile();
  return { paths, added, removed, diffPreview: files };
}

function listDirectoryPresentation(text2, root, durationMs, args) {
  const items = [...text2.matchAll(/^\[(DIR|FILE|LINK|OTHER)\]\s+(.+)$/gm)].map((match) => {
    const path36 = match[2]?.trim() ?? "";
    return { label: path36, description: match[1] === "DIR" ? "Folder" : void 0, resource: relativeResource(root, path36) };
  }).filter((item) => item.label);
  const target = typeof args.path === "string" && args.path.trim() ? args.path.trim() : "workspace";
  return {
    title: `Explored ${target}`,
    summary: `${items.length} item${items.length === 1 ? "" : "s"}.`,
    items: withOverflowItem(items, items.length),
    metrics: [{ label: "Items", value: String(items.length) }, ...durationMetric(durationMs)]
  };
}

function diagnosticsPresentation(text2, root, durationMs) {
  const total = integerField(text2, "returned") ?? integerField(text2, "total_matching") ?? 0;
  const items = [];
  for (const block of text2.split(/--- DIAGNOSTIC \d+ ---/).slice(1)) {
    const lines = block.trim().split(/\r?\n/);
    const location = lines[0]?.match(/^(.+):(\d+):(\d+)$/);
    if (!location) continue;
    const severity = field2(block, "severity");
    const messageStart = lines.findIndex((line) => line.startsWith("code:"));
    const message2 = messageStart >= 0 ? lines.slice(messageStart + 1).join(" ").trim() : void 0;
    items.push({
      label: message2 || location[1],
      description: [severity, `${location[1]}:${location[2]}:${location[3]}`].filter(Boolean).join(" \xB7 "),
      resource: relativeResource(root, location[1], Number(location[2]), Number(location[3]))
    });
  }
  return {
    title: total === 0 ? "No diagnostics" : total === 1 ? "Found 1 diagnostic" : `Found ${total} diagnostics`,
    summary: total === 0 ? "No matching editor or language-service diagnostics." : void 0,
    items: withOverflowItem(items, total),
    metrics: [{ label: "Diagnostics", value: String(total) }, ...durationMetric(durationMs)]
  };
}

function lspPresentation(text2, root, durationMs, args) {
  const total = integerField(text2, "returned_results") ?? integerField(text2, "returned") ?? 0;
  const items = [];
  for (const block of text2.split(/--- RESULT \d+ ---/).slice(1)) {
    const path36 = parseJsonString(field2(block, "path"));
    if (!path36 || /^[a-z]+:\/\//i.test(path36)) continue;
    const range = field2(block, "selection_range") ?? field2(block, "range");
    const position = range?.match(/^(\d+):(\d+)/);
    const line = position ? Number(position[1]) : void 0;
    const column = position ? Number(position[2]) : void 0;
    items.push({
      label: parseJsonString(field2(block, "name")) ?? path36,
      description: [field2(block, "kind"), field2(block, "container"), line ? `${path36}:${line}:${column ?? 1}` : path36].filter(Boolean).join(" \xB7 "),
      resource: relativeResource(root, path36, line, column)
    });
  }
  const operation = typeof args.operation === "string" ? args.operation : "LSP query";
  return {
    title: `${operation.replaceAll("_", " ")} \xB7 ${total} result${total === 1 ? "" : "s"}`,
    summary: field2(text2, "provider_state") ? `Provider: ${field2(text2, "provider_state")}` : void 0,
    items: withOverflowItem(items, total),
    metrics: [{ label: "Results", value: String(total) }, ...durationMetric(durationMs)]
  };
}

// live-bind: 进度信息补全用的字节换算（curl 进度表的 k/M/G 是 1024 进制）与命令标题
function ocFmtBytes(n) {
  if (!Number.isFinite(n) || n < 0) return "";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${i === 0 || n >= 100 ? Math.round(n) : n.toFixed(1)} ${u[i]}`;
}
function ocCurlBytes(s) {
  const m = /^([\d.]+)([kMGTP]?)$/.exec(String(s || ""));
  return m ? Number(m[1]) * 1024 ** (m[2] ? "kMGTP".indexOf(m[2]) + 1 : 0) : NaN;
}
function ocUnitMul(u) {
  const m = /^([KMGT]?)i?B$/i.exec(String(u || "B"));
  return m ? 1024 ** (m[1] ? "KMGT".indexOf(m[1].toUpperCase()) + 1 : 0) : NaN;
}
function ocSizeRatioPct(sizeStr) {
  const m = /(\d+(?:\.\d+)?)\s*([KMGT]?i?B)?\s*\/\s*(\d+(?:\.\d+)?)\s*([KMGT]?i?B)/i.exec(String(sizeStr || ""));
  if (!m) return void 0;
  const a = Number(m[1]) * ocUnitMul(m[2] || m[4]), b = Number(m[3]) * ocUnitMul(m[4]);
  return Number.isFinite(a) && Number.isFinite(b) && b > 0 && a <= b * 1.001 ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : void 0;
}
function ocTerminalProgressTitle(command) {
  const c = String(command || "");
  if (/scripts[\\/](?:update|build-recovered|publish-runtime)\.cjs/i.test(c)) return "构建 AllDe";
  if (/\b(?:curl|wget|aria2c|Invoke-WebRequest|iwr|Start-BitsTransfer)\b/i.test(c)) return "下载";
  if (/\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|ci)\b|\bpip3?\s+install\b|\bcargo\s+(?:install|fetch)\b|\bwinget\s+install\b/i.test(c)) return "安装依赖";
  const git = /\bgit\s+(clone|fetch|pull|push)\b/i.exec(c);
  if (git) return `git ${git[1].toLowerCase()}`;
  if (/\b(?:ffmpeg|HandBrakeCLI)\b/i.test(c)) return "处理媒体";
  if (/\b(?:tar|zip|unzip|7z|7za)\b/i.test(c)) return "压缩 / 解压";
  if (/\b(?:npm|pnpm|yarn)\s+run\s+build\b|\bmake\b|\bcargo\s+build\b|\bdotnet\s+build\b|\bgradlew?\b|\bmvn\b/i.test(c)) return "构建";
  const first = c.trim().split(/\s+/)[0] || "";
  return first && first.length <= 24 && !/[=$"'{(;|&]/.test(first) ? `运行 ${first}` : "运行命令";
}
const OC_NON_PROGRESS_CMD_RE = /^(?:(?:cd|pushd|popd|export|set)\s+[^;&|\n]+(?:&&|;)\s*)*(?:git\s+(?:status|diff|log|show|grep|branch|tag|rev-parse|ls-files|config|remote|stash\s+list)\b|(?:ls|dir|cat|type|head|tail|echo|printf|pwd|which|where|rg|grep|ag|fd|find|df|du|ps|tasklist|env|whoami|hostname|date|stat|wc|file|tree|Select-String|Get-ChildItem|Get-Content)\b)/i;
const OC_REAL_PROGRESS_CMD_RE = /\b(?:curl|wget|aria2c|Invoke-WebRequest|iwr|Start-BitsTransfer|npm|pnpm|yarn|bun|pip3?|uv|poetry|conda|cargo|rustup|winget|choco|scoop|apt(?:-get)?|brew|git\s+(?:clone|fetch|pull|push|lfs)|ffmpeg|HandBrakeCLI|tar|zip|unzip|7z|7za|make|cmake|ninja|msbuild|dotnet|gradlew?|mvn|docker|podman|rsync|scp|robocopy|xcopy|esbuild|vite|webpack|tsc|rollup)\b|scripts[\\/](?:update|build-recovered|publish-runtime|export-)/i;
function parseRealTerminalProgress(outputText, command, status) {
  if (status && status !== "running" && status !== "completed") return null;
  const raw = String(outputText || "");
  if (!raw.trim()) return null;
  const clean = raw.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[@-Z\\-_]/g, "");
  const lines = [];
  for (const part of clean.split("\n")) {
    const segs = part.split("\r");
    let chosen = "";
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i].trim();
      if (s) { chosen = s; break; }
    }
    if (chosen) lines.push(chosen);
  }
  if (!lines.length) return null;
  const cmdStr = String(command || "").trim();
  const isAllDeBuild = /scripts[\\/](?:update|build-recovered|publish-runtime)\.cjs/i.test(cmdStr) || clean.includes("REA_BACKEND_PREPARED") || clean.includes("COMPILED {\"id\":");
  if (!isAllDeBuild && cmdStr && OC_NON_PROGRESS_CMD_RE.test(cmdStr) && !OC_REAL_PROGRESS_CMD_RE.test(cmdStr)) {
    return null;
  }
  if (isAllDeBuild) {
    const compiledMatches = [...clean.matchAll(/COMPILED\s+\{"id":"([^"]+)"/g)];
    const compiledCount = compiledMatches.length;
    const lastBundle = compiledCount ? compiledMatches[compiledCount - 1][1] : "";
    let percent, step, stage;
    if (clean.includes("RUNTIME_UPDATE")) { percent = 100; stage = "发布运行版完成"; }
    else if (clean.includes("[cloud-runtime]")) { percent = 94; stage = "正在发布运行版到 allde…"; }
    else if (clean.includes("[web-shim]")) { percent = 91; stage = "正在复制 Web / Cloud 运行时…"; }
    else if (clean.includes("\"verifiedAt\"")) { percent = 88; stage = "构建完整性校验通过"; }
    else if (clean.includes("REA_BACKEND_ASSETS")) { percent = 84; stage = "正在校验构建产物…"; }
    else if (clean.includes("DEFAULTS {")) { percent = 80; stage = "正在校验 REA 后端资源…"; }
    else if (clean.includes("STANDALONE_BUILD")) { percent = 76; stage = "正在复制默认技能与配置…"; }
    else if (clean.includes("SOURCE_BUILD")) { percent = 70; stage = "正在编译独立文件与校验签名…"; }
    else if (compiledCount > 0) {
      const estTotal = Math.max(16, compiledCount);
      percent = Math.min(68, 12 + Math.round((compiledCount / estTotal) * 56));
      step = `${compiledCount}/${estTotal}`;
      stage = `编译 ${lastBundle}`;
    } else if (clean.includes("REA_BACKEND_PREPARED")) { percent = 12; stage = "正在编译核心模块…"; }
    else if (clean.includes("Shared source variants synchronized")) { percent = 8; stage = "正在准备 REA 后端资源…"; }
    else if (clean.includes("[rebrand]")) { percent = 4; stage = "正在同步共享源码…"; }
    if (percent !== void 0) return { percent, step, stage };
  }
  const recent = lines.slice(-14);
  for (let i = recent.length - 1; i >= 0; i--) {
    const line = recent[i];
    // live-bind: curl 默认进度表（% Total % Received % Xferd Average Speed Time Time Time Current）
    const curlM = line.match(/^(\d{1,3})\s+([\d.]+[kMGTP]?)\s+(\d{1,3})\s+([\d.]+[kMGTP]?)\s+\d{1,3}\s+[\d.]+[kMGTP]?\s+([\d.]+[kMGTP]?)\s+[\d.]+[kMGTP]?\s+([\d:-]+)\s+([\d:-]+)\s+([\d:-]+)\s+([\d.]+[kMGTP]?)$/);
    if (curlM) {
      const totalB = ocCurlBytes(curlM[2]), gotB = ocCurlBytes(curlM[4]), pctC = Number(curlM[3]);
      const curB = ocCurlBytes(curlM[9]), avgB = ocCurlBytes(curlM[5]);
      const etaC = /[1-9]/.test(curlM[8]) ? curlM[8].replace(/^0:/, "") : void 0;
      return {
        percent: totalB > 0 && pctC <= 100 ? pctC : void 0,
        size: totalB > 0 ? `${ocFmtBytes(gotB)} / ${ocFmtBytes(totalB)}` : ocFmtBytes(gotB),
        speed: `${ocFmtBytes(curB > 0 ? curB : avgB)}/s`,
        eta: etaC,
        stage: "下载中"
      };
    }
    const speedM = line.match(/(\d+(?:\.\d+)?\s*(?:[KMGT]i?B|B|Mb|Kb|Gb)\/s|\bspeed=\s*\d+(?:\.\d+)?x)/i);
    const sizeM = line.match(/(\d+(?:\.\d+)?\s*(?:[KMGT]i?B|B)\s*\/\s*\d+(?:\.\d+)?\s*(?:[KMGT]i?B|B))/i) || line.match(/\bof\s+(\d+(?:\.\d+)?\s*(?:[KMGT]i?B|B))\b/i);
    // pip / rich：5.0/10.0 MB
    const ratioM = sizeM ? null : line.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*([KMGT]i?B|B)\b/i);
    const etaM = line.match(/(?:ETA|eta|left|remaining|剩余)[:=\s]+(\d+(?::\d{2}){1,2}|\d+[hms](?:\s*\d+[ms])*)/i);
    const pctM = line.match(/(?:^|[\s([:|])(\d{1,3}(?:\.\d+)?)\s*%/);
    const pctVal = pctM ? Number(pctM[1]) : void 0;
    const percent = pctVal !== void 0 && Number.isFinite(pctVal) && pctVal >= 0 && pctVal <= 100 ? Math.round(pctVal) : void 0;
    let step;
    const stepM = line.match(/(?:^|([\s([:]))(\d{1,6})\s*\/\s*(\d{1,6})(?=$|[\s)\],;:])/);
    if (stepM) {
      const lead = stepM[1] || "";
      const cur = Number(stepM[2]), tot = Number(stepM[3]);
      const looksLikeDate = lead !== "[" && lead !== "(" && cur >= 1 && cur <= 12 && tot >= 1 && tot <= 31 && !/\b(?:step|item|file|task|chunk|part|pack|page|object|module|layer|stage|download|load|build|compile|install)s?\b|进度|下载|加载|处理|完成|构建|编译|安装|第\s*\d+/i.test(line);
      if (tot > 1 && cur <= tot && tot < 1e6 && !(cur >= 1900 && cur <= 2100 && tot <= 12) && !looksLikeDate) {
        step = `${cur}/${tot}`;
      }
    }
    const ffmpegM = line.match(/frame=\s*\d+.*?time=([0-9:.]+)/i);
    const size = sizeM ? sizeM[1].replace(/\s+/g, " ") : ratioM ? `${ratioM[1]}/${ratioM[2]} ${ratioM[3]}` : void 0;
    const stepPct = step ? (() => { const [c, t] = step.split("/").map(Number); return t > 0 ? Math.min(100, Math.max(0, Math.round((c / t) * 100))) : void 0; })() : void 0;
    const derivedPct = percent !== void 0 ? percent : ocSizeRatioPct(size) ?? stepPct;
    if (derivedPct !== void 0 || speedM || size || etaM || ffmpegM) {
      const speed = speedM ? speedM[1].replace(/\s+/g, "") : void 0;
      const eta = etaM ? etaM[1] : void 0;
      let stage = ffmpegM ? `处理中 · time=${ffmpegM[1]}` : line.replace(/[█▓▒░■□━─=#>·]{4,}/g, " ").replace(/\s+/g, " ").trim();
      if (stage.length > 96) stage = stage.slice(0, 95) + "…";
      return { percent: derivedPct, step, speed, size, eta, stage };
    }
  }
  return null;
}

function terminalPresentation(text2, durationMs, args, toolName) {
  const command = typeof args.command === "string" ? args.command.trim() : typeof args.input === "string" ? args.input.trim() : "";
  const terminalId = field2(text2, "terminal_id");
  const terminalName = field2(text2, "terminal_name");
  const status = field2(text2, "status");
  const exitCode = field2(text2, "exit_code");
  const commandId = field2(text2, "command_id");
  const output2 = blockBetween2(text2, "--- OUTPUT BEGIN ---", "--- OUTPUT END ---");
  const title = toolName === "run_command" ? `Ran ${command || "terminal command"}` : toolName === "get_command_output" ? "Read command output" : "Sent command input";
  const liveProg = parseRealTerminalProgress(output2, command, status);
  const tpMetrics = [];
  // live-bind: 卡片带上 command_id，回复底部的进度条据此直接向扩展取命令的实时状态，不依赖模型再去读输出。
  if (commandId) {
    tpMetrics.push({ label: "__tp_cmd", value: commandId });
    if (status) tpMetrics.push({ label: "__tp_status", value: status });
    if (toolName === "run_command") {
      tpMetrics.push({ label: "__tp_title", value: ocTerminalProgressTitle(command) });
      if (args?.progress_display === "temporary" || args?.progress_display === "pinned") tpMetrics.push({ label: "__tp_display", value: args.progress_display });
    }
  }
  if (liveProg) {
    if (liveProg.percent !== void 0) tpMetrics.push({ label: "__tp_percent", value: String(liveProg.percent) });
    if (liveProg.step) tpMetrics.push({ label: "__tp_step", value: liveProg.step });
    if (liveProg.speed) tpMetrics.push({ label: "__tp_speed", value: liveProg.speed });
    if (liveProg.size) tpMetrics.push({ label: "__tp_size", value: liveProg.size });
    if (liveProg.eta) tpMetrics.push({ label: "__tp_eta", value: liveProg.eta });
    if (liveProg.stage) tpMetrics.push({ label: "__tp_stage", value: liveProg.stage });
  }
  if (liveProg || commandId) {
    const durField = Number(field2(text2, "duration_ms"));
    const startedAt = Number.isFinite(durField) && durField > 0 ? Math.max(1, Date.now() - durField) : Date.now();
    tpMetrics.push({ label: "__tp_startedAt", value: String(startedAt) });
  }
  return {
    title,
    summary: [terminalName, status && status !== "completed" ? status : void 0, exitCode && exitCode !== "null" ? `exit ${exitCode}` : void 0].filter(Boolean).join(" \xB7 ") || void 0,
    output: output2,
    terminalId,
    metrics: [...exitCode && exitCode !== "null" ? [{ label: "Exit", value: exitCode }] : [], ...durationMetric(durationMs), ...tpMetrics]
  };
}

function waitPresentation(text2, durationMs) {
  const match = text2.match(/Waited (\d+) ms\./);
  const requestedMs = match ? Number(match[1]) : void 0;
  return {
    title: requestedMs !== void 0 && Number.isFinite(requestedMs) ? `Waited ${formatDurationMs(requestedMs)}` : "Waited",
    summary: "Wait completed.",
    metrics: durationMetric(durationMs)
  };
}

function runningPresentation(toolName, args, root) {
  switch (toolName) {
    case "find_files": {
      const patterns = Array.isArray(args.patterns) ? args.patterns.filter((value) => typeof value === "string") : [];
      return { title: "Finding files", summary: patterns.length ? `Searching for ${patterns.join(", ")}.` : "Searching workspace paths.", items: [] };
    }
    case "search_files":
      return { title: "Searching files", summary: typeof args.pattern === "string" ? `Searching for \u201C${args.pattern}\u201D.` : "Searching file contents.", items: [] };
    case "read_files": {
      const files = Array.isArray(args.files) ? args.files.filter((file) => !!file && typeof file === "object") : [];
      return {
        title: files.length === 1 ? "Reading 1 file" : `Reading ${files.length} files`,
        summary: "Reading requested source ranges.",
        items: withOverflowItem(files.map((file) => {
          const path36 = typeof file.path === "string" ? file.path : "file";
          const start = typeof file.start_line === "number" ? file.start_line : void 0;
          const end = typeof file.end_line === "number" ? file.end_line : void 0;
          return { label: path36, description: start ? `Lines ${start}${end ? `\u2013${end}` : "\u2013EOF"}` : void 0, resource: relativeResource(root, path36, start) };
        }), files.length)
      };
    }
    case "apply_patch": {
      const patch = typeof args.patch === "string" ? args.patch : "";
      const livePatch = parseCodexPatchPreview(patch);
      const paths = livePatch.paths;
      const statNote = livePatch.added || livePatch.removed ? ` · +${livePatch.added} / \u2212${livePatch.removed}` : "";
      return {
        title: paths.length === 1 ? `Updating ${ocDescShort(paths[0]) || "1 file"}` : `Updating ${paths.length || "workspace"} files`,
        summary: `Applying source changes${statNote}.`,
        items: withOverflowItem(paths.map((path36) => ({ label: path36, resource: relativeResource(root, path36) })), paths.length),
        diffPreview: livePatch.diffPreview.length ? livePatch.diffPreview : void 0
      };
    }
    case "list_directory":
      return { title: `Exploring ${typeof args.path === "string" && args.path.trim() ? args.path.trim() : "workspace"}`, summary: "Reading directory contents.", items: [] };
    case "get_diagnostics":
      return { title: "Checking diagnostics", summary: "Reading current editor and language-service diagnostics.", items: [] };
    case "lsp":
      return { title: typeof args.operation === "string" ? args.operation.replaceAll("_", " ") : "Running code intelligence", summary: "Querying active language services.", items: [] };
    case "run_command":
      return { title: `Running ${typeof args.command === "string" ? args.command.trim() : "terminal command"}`, summary: typeof args.cwd === "string" ? args.cwd : void 0, items: [] };
    case "get_command_output":
      return { title: "Reading command output", summary: typeof args.command_id === "string" ? args.command_id : void 0, items: [] };
    case "send_command_input":
      return { title: "Sending command input", summary: typeof args.command_id === "string" ? args.command_id : void 0, items: [] };
    case "wait": {
      const ms = typeof args.ms === "number" && Number.isFinite(args.ms) ? args.ms : void 0;
      return { title: "Waiting", summary: ms !== void 0 ? `Waiting ${formatDurationMs(ms)}.` : "Waiting for the requested duration.", items: [] };
    }
    default:
      // dsh-subagents: 子代理工具卡片标题与 dsh 中文界面一致（ui-conversation locales：创建子代理 / 派生子代理 / 发送消息 …）
      if (OC_SUBAGENT_TOOL_TITLES[toolName]) return ocSubagentToolPresentation(toolName, args);
      if (OC_BRIDGE_COORD_TITLES[toolName]) return ocBridgeCoordPresentation(toolName, args, "", void 0, false);
      return { title: `${toolName} running`, summary: void 0, items: [] };
  }
}
var OC_SUBAGENT_TOOL_TITLES = { subagent: "\u521b\u5efa\u5b50\u4ee3\u7406", subagent_fork: "\u6d3e\u751f\u5b50\u4ee3\u7406", send_message: "\u53d1\u9001\u6d88\u606f", list_agents: "\u67e5\u770b\u5b50\u4ee3\u7406", wait_agent: "\u7b49\u5f85\u6d88\u606f\u2026", interrupt_agent: "\u4e2d\u65ad\u667a\u80fd\u4f53", list_subagent_models: "\u67e5\u770b\u53ef\u7528\u6a21\u578b" };
var OC_BRIDGE_COORD_TITLES = {
  set_todos: "任务清单",
  update_plan: "任务计划",
  handoff: "阶段交接",
  bridge_ask_user: "向用户确认",
  send_notification: "发送 Windows 提示",
  list_skills: "查看可用技能",
  cancel_command: "停止终端命令"
};
function ocBridgeCoordPresentation(toolName, args, output2, durationMs, isComplete) {
  const a = args && typeof args === "object" ? args : {};
  const clean1 = (v, max = 48) => {
    const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
    return s.length > max ? s.slice(0, max - 1) + "…" : s;
  };
  if (toolName === "set_todos" || toolName === "update_plan") {
    const list = Array.isArray(a.todos) ? a.todos : Array.isArray(a.plan) ? a.plan : [];
    const total = list.length;
    const done = list.filter((t) => t && (t.status === "completed" || t.done === true)).length;
    const active = list.find((t) => t && t.status === "in_progress");
    const cardTitle = clean1(a.task_title || a.title, 40);
    const activeTitle = clean1(active?.title || active?.step, 40);
    const lifeDone = a.lifecycle === "completed" || (total > 0 && done === total);
    const ratio = total > 0 ? ` (${done}/${total})` : "";
    const head = isComplete
      ? (lifeDone ? `已完成任务清单${cardTitle ? " · " + cardTitle : ""}${ratio}` : `已更新任务清单${cardTitle ? " · " + cardTitle : activeTitle ? " · " + activeTitle : ""}${ratio}`)
      : `更新任务清单${cardTitle ? " · " + cardTitle : activeTitle ? " · " + activeTitle : ""}${ratio}`;
    const formatted = list.map((t) => {
      if (!t || typeof t !== "object") return "";
      const st = String(t.status || "pending");
      const mark = st === "completed" ? "[✓]" : st === "in_progress" ? "[→]" : st === "cancelled" ? "[-]" : "[ ]";
      return `${mark} ${String(t.title || t.step || "").trim()}`;
    }).filter(Boolean).join("\n");
    return {
      title: head,
      summary: activeTitle ? `当前进行中：${activeTitle}` : void 0,
      output: formatted || (isComplete ? output2 : ""),
      items: [],
      metrics: durationMetric(durationMs)
    };
  }
  if (toolName === "handoff") {
    const sum = clean1(a.summary || a.note || a.message, 46);
    return {
      title: (isComplete ? "已完成阶段交接" : "整理阶段交接") + (sum ? ` · ${sum}` : ""),
      summary: sum || void 0,
      output: isComplete ? output2 : "",
      items: [],
      metrics: durationMetric(durationMs)
    };
  }
  if (toolName === "bridge_ask_user") {
    const q0 = Array.isArray(a.questions) && a.questions[0] ? clean1(a.questions[0].question || a.questions[0].header, 44) : clean1(a.question, 44);
    return {
      title: (isComplete ? "已收到用户确认" : "等待用户确认") + (q0 ? ` · ${q0}` : ""),
      summary: q0 || void 0,
      output: isComplete ? output2 : "",
      items: [],
      metrics: durationMetric(durationMs)
    };
  }
  if (toolName === "send_notification") {
    const titleText = clean1(a.title, 32);
    const msgText = clean1(a.message || a.body, 56);
    const head = (isComplete ? "已发送 Windows 提示" : "发送 Windows 提示") + (titleText ? ` · ${titleText}` : "");
    return {
      title: head,
      summary: msgText || void 0,
      output: isComplete ? output2 : "",
      items: [],
      metrics: durationMetric(durationMs)
    };
  }
  const baseLabel = OC_BRIDGE_COORD_TITLES[toolName] || toolName;
  return {
    title: isComplete ? `已完成 · ${baseLabel}` : `${baseLabel}…`,
    summary: void 0,
    output: isComplete ? output2 : "",
    items: [],
    metrics: durationMetric(durationMs)
  };
}
function ocSubagentToolPresentation(toolName, args) {
  const a = args && typeof args === "object" ? args : {};
  const str = (v) => typeof v === "string" && v.trim() ? v.trim() : "";
  const subject = toolName === "subagent" || toolName === "subagent_fork" ? str(a.description) : toolName === "send_message" || toolName === "interrupt_agent" ? str(a.agent) : "";
  const summary = toolName === "subagent" || toolName === "subagent_fork" ? str(a.prompt) : toolName === "send_message" ? str(a.message) : void 0;
  return { title: subject ? `${OC_SUBAGENT_TOOL_TITLES[toolName]} ${subject}` : OC_SUBAGENT_TOOL_TITLES[toolName], summary: summary || void 0, items: [] };
}

// AllDe: 工具调用翻译——把 PowerShell / bash 命令和常见工具参数翻成一句短话（参考 Arena 命令翻译 v1.2.7 的读/改/搜索分类）
function ocDescShort(p) {
  let s = String(p ?? "").trim().replace(/^["'`]+|["'`]+$/g, "");
  if (!s || /^\$|^\(|^@\(|^\{/.test(s)) return "";
  s = s.replace(/[\\/]+$/, "");
  const parts = s.split(/[\\/]/).filter(Boolean);
  let b = parts.length ? parts[parts.length - 1] : s;
  if (/^[A-Za-z]:$/.test(b)) b = b + "\\";
  if (b === "~" || b === "." ) return b;
  return b.length > 48 ? b.slice(0, 47) + "…" : b;
}
function ocDescTokens(seg) {
  const out = [];
  const re = /"((?:[^"`]|`.)*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(seg))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}
function ocDescArg(toks, names, skipVals) {
  for (let i = 1; i < toks.length - 1; i++) {
    if (names.includes(toks[i].toLowerCase())) return toks[i + 1];
  }
  for (let i = 1; i < toks.length; i++) {
    const t = toks[i];
    if (/^-/.test(t)) {
      if (skipVals && skipVals.includes(t.toLowerCase()) && i + 1 < toks.length) i++;
      continue;
    }
    if (/^[|<>&;]+$/.test(t)) break;
    return t;
  }
  return "";
}
const OC_DESC_PS = (() => {
  const m = {};
  const add = (verb, names) => names.split(" ").forEach((n) => m[n] = verb);
  add("read", "get-content gc cat type more less head tail bat");
  add("list", "get-childitem gci ls dir tree find");
  add("search", "select-string sls findstr rg grep ag");
  add("write", "set-content add-content out-file tee-object tee");
  add("del", "remove-item rm del erase rmdir rd ri unlink");
  add("copy", "copy-item cp copy cpi xcopy robocopy");
  add("move", "move-item mv move mi rename-item ren rni");
  add("mkdir", "mkdir md");
  add("check", "test-path");
  add("stat", "get-item gi get-itemproperty gp stat get-filehash certutil");
  add("net", "invoke-webrequest iwr invoke-restmethod irm curl curl.exe wget");
  add("start", "start-process start saps");
  add("proc", "get-process gps ps tasklist");
  add("kill", "stop-process kill spps taskkill");
  add("zip", "expand-archive compress-archive tar unzip zip 7z");
  add("sed", "sed awk");
  add("skip", "cd set-location sl pushd popd chdir echo write-host write-output write-verbose write-error out-null out-string select-object select sort-object sort measure-object where-object where foreach-object % ? format-table ft format-list fl convertto-json convertfrom-json get-date start-sleep sleep clear cls exit return param try catch finally if else elseif foreach for while new-object get-location pwd join-path split-path resolve-path true false export import");
  return m;
})();
function ocDescSegment(seg, acts, vars) {
  seg = seg.trim().replace(/^[&.]\s+/, "");
  if (!seg || seg.startsWith("#")) return;
  // .NET 文件读写
  let mm = /\[(?:System\.)?IO\.File\]::(ReadAll\w*|WriteAll\w*|AppendAll\w*|Exists|Delete|Copy|Move)\(\s*["']?([^"',)]*)/i.exec(seg);
  if (mm) {
    const f = ocDescShort(mm[2]);
    const k = mm[1].toLowerCase();
    acts.push(k.startsWith("read") ? ["读", f] : k === "exists" ? ["检查", f] : k === "delete" ? ["删除", f] : k === "copy" ? ["复制", f] : k === "move" ? ["移动", f] : ["写", f]);
    return;
  }
  const redir = /(?:^|[^2])>>?\s*["']?([^\s"'|;&]+)/.exec(seg);
  const toks = ocDescTokens(seg.replace(/^\$\w+\s*=\s*/, ""));
  if (!toks.length) return;
  let cmd = toks[0].replace(/^.*[\\/]/, "").toLowerCase();
  if (cmd.endsWith(".exe")) cmd = cmd.slice(0, -4);
  const verb = OC_DESC_PS[cmd];
  const rawPath = () => ocDescArg(toks, ["-path", "-literalpath", "-filepath", "-p"], ["-encoding", "-tail", "-totalcount", "-first", "-head", "-n", "-filter", "-include", "-exclude", "-depth", "-raw"]);
  const pathArg = () => {
    const raw = rawPath();
    const v = /^\$(\w+)$/.exec(raw || "");
    if (v && vars && vars.has(v[1].toLowerCase())) return vars.get(v[1].toLowerCase());
    return ocDescShort(raw);
  };
  if (verb === "read") { const f = pathArg(); if (f) acts.push(["读", f]); }
  else if (verb === "list") acts.push([toks.some((t) => /^-r(ecurse)?$/i.test(t)) ? "遍历" : "列出", rawPath() ? pathArg() : "当前目录"]);
  else if (verb === "search") {
    const pat = ocDescArg(toks, ["-pattern", "-e"], ["-path", "-literalpath", "-g", "--glob", "-t", "--type", "-c", "-a", "-b", "-m", "--max-count"]);
    acts.push(["搜索", pat ? "“" + (pat.length > 30 ? pat.slice(0, 29) + "…" : pat) + "”" : ""]);
  } else if (verb === "write") acts.push(["写", pathArg()]);
  else if (verb === "del") acts.push(["删除", pathArg()]);
  else if (verb === "copy") acts.push(["复制", pathArg()]);
  else if (verb === "move") acts.push([/^ren|rename/.test(cmd) ? "重命名" : "移动", pathArg()]);
  else if (verb === "mkdir") acts.push(["新建目录", pathArg()]);
  else if (cmd === "new-item" || cmd === "ni") acts.push([toks.some((t) => /^director/i.test(t)) ? "新建目录" : "新建", pathArg()]);
  else if (verb === "check") acts.push(["检查", pathArg()]);
  else if (verb === "stat") acts.push(["查看", pathArg()]);
  else if (verb === "net") {
    const u = toks.find((t) => /^https?:\/\//i.test(t)) || "";
    const h = /^https?:\/\/([^/?#]+)/i.exec(u);
    acts.push(["请求", h ? h[1] : ""]);
  } else if (verb === "start") acts.push(["启动", pathArg()]);
  else if (verb === "proc") acts.push(["查看进程", ""]);
  else if (verb === "kill") acts.push(["结束进程", ""]);
  else if (verb === "zip") acts.push([/expand|unzip|-x/.test(seg.toLowerCase()) ? "解压" : "压缩", pathArg()]);
  else if (verb === "sed") acts.push([/\s-i\b/.test(seg) ? "改" : "读", ocDescShort(toks[toks.length - 1])]);
  else if (cmd === "git") acts.push(["git " + (toks.slice(1).find((t) => !t.startsWith("-") && !/^-c$/.test(t)) || ""), ""]);
  else if (["npm", "pnpm", "yarn", "npx", "bun", "dotnet", "cargo", "go", "pip", "pip3", "msbuild", "csc", "cmake", "make", "winget", "choco", "scoop"].includes(cmd)) {
    const words = toks.slice(1).filter((t) => !t.startsWith("-"));
    acts.push([cmd + " " + (words[0] === "run" || words[0] === "exec" ? words.slice(0, 2).join(" ") : words[0] || ""), ""]);
  }
  else if (["node", "python", "python3", "py", "deno", "pwsh", "powershell", "bash", "sh", "cmd"].includes(cmd)) {
    const script = toks.slice(1).find((t) => !t.startsWith("-") && /\.\w{1,5}$/.test(t));
    if (script) acts.push(["运行", ocDescShort(script)]);
    else if (toks.some((t) => /^(-c|-e|-command|--eval|\/c)$/i.test(t))) acts.push(["运行 " + cmd + " 脚本", ""]);
    else acts.push(["运行", cmd]);
  } else if (verb === "skip" || /^\$|^\[|^\(|^\{|^\}|^@/.test(toks[0])) {
    // 不单独显示
  } else if (/^[a-z][\w.-]*$/i.test(cmd)) acts.push(["运行", toks[0].replace(/^.*[\\/]/, "")]);
  if (redir && verb !== "write" && !/^(\$null|null|nul|&1|&2)$/i.test(redir[1])) acts.push(["写", ocDescShort(redir[1])]);
}
function ocDescribeCommand(command) {
  const acts = [];
  const text = String(command || "").replace(/`\r?\n/g, " ");
  const vars = new Map();
  const asg = /\$(\w+)\s*=\s*(@\(([^)]*)\)|"[^"]*"|'[^']*')/g;
  let am;
  while ((am = asg.exec(text))) {
    const lits = (am[3] ?? am[2]).match(/"[^"]*"|'[^']*'/g) || [];
    const names = lits.map((x) => ocDescShort(x.slice(1, -1).replace(/\$env:\w+/gi, ""))).filter(Boolean);
    if (names.length) vars.set(am[1].toLowerCase(), names.length > 2 ? names.slice(0, 2).join("、") + " 等 " + names.length + " 个" : names.join("、"));
  }
  const loopVar = /foreach\s*\(\s*\$(\w+)\s+in\s+\$(\w+)\s*\)/gi;
  while ((am = loopVar.exec(text))) if (vars.has(am[2].toLowerCase())) vars.set(am[1].toLowerCase(), vars.get(am[2].toLowerCase()));
  for (const line of text.split(/\r?\n|[{}]/)) {
    for (let seg of line.split(/\s*(?:;|&&|\|\||\|)\s*/)) {
      const kw = /^\s*(?:if|elseif|while|foreach|for|switch)\s*\((.*)\)\s*$/i.exec(seg);
      if (kw) seg = kw[1].replace(/^\$\w+\s+in\s+/i, "");
      try { ocDescSegment(seg, acts, vars); } catch { }
    }
  }
  return acts;
}
function ocDescJoin(acts) {
  const seen = new Set();
  const groups = new Map();
  for (const [verb, obj] of acts) {
    const key = verb + "\0" + obj;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!groups.has(verb)) groups.set(verb, []);
    if (obj) groups.get(verb).push(obj);
  }
  const parts = [];
  for (const [verb, objs] of groups) {
    if (!objs.length) parts.push(verb);
    else if (objs.length <= 2) parts.push(verb + " " + objs.join("、"));
    else parts.push(verb + " " + objs.slice(0, 2).join("、") + " 等 " + objs.length + " 个");
  }
  if (!parts.length) return "";
  return parts.length > 3 ? parts.slice(0, 3).join(" · ") + " 等" : parts.join(" · ");
}
// 返回一句短话；认不出时返回 undefined（沿用原来的「正在运行 X」）
function ocDescribeToolCall(toolName, input) {
  try {
    if (typeof input === "string") {
      try { input = JSON.parse(input); } catch { input = { command: input }; }
    }
    const rawName = String(toolName || "");
    const isHost = rawName.startsWith("host:");
    const prefix = isHost ? "宿主 · " : "";
    if (isHost && input && typeof input.__hostTitle === "string" && input.__hostTitle.trim()) {
      return prefix + input.__hostTitle.trim();
    }
    if (!input || typeof input !== "object") return isHost ? prefix + rawName.slice(5) : void 0;
    const name = (isHost ? rawName.slice(5) : rawName).toLowerCase();
    const cmd = input.command ?? input.cmd ?? input.script ?? input.commandLine;
    if (typeof cmd === "string" && cmd.trim()) {
      const s = ocDescJoin(ocDescribeCommand(cmd));
      if (s) return prefix + s;
      const first = cmd.trim().split(/\r?\n/)[0];
      return prefix + "运行 " + (first.length > 40 ? first.slice(0, 39) + "…" : first);
    }
    const mode = String(input.mode ?? input.action ?? input.operation ?? "").toLowerCase();
    const p = ocDescShort(input.path ?? input.file ?? input.filePath ?? input.file_path ?? input.target ?? input.directory ?? input.dir ?? "");
    const q = input.query ?? input.pattern ?? input.regex ?? input.search;
    const verbs = { list: "列出", ls: "列出", tree: "遍历", read: "读", view: "读", cat: "读", write: "写", create: "新建", append: "追加", edit: "改", replace: "改", patch: "改", delete: "删除", remove: "删除", copy: "复制", move: "移动", rename: "重命名", search: "搜索", find: "搜索", grep: "搜索", info: "查看", stat: "查看", exists: "检查", mkdir: "新建目录" };
    let verb = verbs[mode];
    if (!verb) {
      for (const k of Object.keys(verbs)) {
        if (new RegExp("(^|[_\\-.])" + k + "($|[_\\-.]|file|dir)", "i").test(name)) { verb = verbs[k]; break; }
      }
    }
    if (verb === "搜索" || (!verb && typeof q === "string" && q)) {
      const qs = typeof q === "string" && q ? "“" + (q.length > 30 ? q.slice(0, 29) + "…" : q) + "”" : "";
      return prefix + ["搜索", qs + (p ? "（" + p + "）" : "")].filter(Boolean).join(" ");
    }
    if (verb && p) return prefix + verb + " " + p;
    const url = input.url ?? input.uri;
    if (typeof url === "string") {
      const h = /^https?:\/\/([^/?#]+)/i.exec(url);
      if (h) return prefix + "请求 " + h[1];
    }
    if (name === "bridge_batch" && Array.isArray(input.calls) && input.calls.length) {
      const names = [...new Set(input.calls.map((c) => typeof c?.tool === "string" ? c.tool : "").filter(Boolean))];
      return `批量执行 ${input.calls.length} 项` + (names.length ? `（${names.slice(0, 3).join(" · ")}${names.length > 3 ? " 等" : ""}）` : "");
    }
    if (name === "get_command_output") {
      return prefix + "读取终端输出" + (typeof input.command_id === "string" && input.command_id ? ` (${input.command_id.slice(0, 12)})` : "");
    }
    if (name === "send_command_input") {
      return prefix + "向终端发送输入";
    }
    return isHost ? prefix + name : void 0;
  } catch {
    return void 0;
  }
}

function reportProgressPresentation(args, durationMs, isComplete, isError) {
  const a = args && typeof args === "object" ? args : {};
  const title = String(a.title || a.phase || "正在执行任务").trim();
  const msg = String(a.message || a.detail || "").trim();
  const cur = Number(a.current), tot = Number(a.total);
  let pct = typeof a.percent === "number" && Number.isFinite(a.percent) ? Math.min(100, Math.max(0, Math.round(a.percent))) : void 0;
  if (pct === void 0 && tot > 0 && Number.isFinite(cur)) {
    pct = Math.min(100, Math.max(0, Math.round((cur / tot) * 100)));
  }
  const mode = a.mode === "timer" || a.mode === "progress" ? a.mode : (pct !== void 0 ? "progress" : "timer");
  const startedAt = typeof a.__startedAt === "number" && a.__startedAt > 0 ? a.__startedAt : Date.now();
  const metrics = [
    { label: "mode", value: mode },
    { label: "startedAt", value: String(startedAt) }
  ];
  if (pct !== void 0) metrics.push({ label: "percent", value: String(pct) });
  if (tot > 0 && Number.isFinite(cur)) metrics.push({ label: "step", value: `${cur}/${tot}` });
  if (durationMs !== void 0) metrics.push({ label: "durationMs", value: String(durationMs) });
  // AllDe: temporary（默认）= 显示在触发它的那一步，完成后停留片刻淡出；pinned = 固定在回复底部，完成后保留。
  metrics.push({ label: "display", value: a.display === "pinned" ? "pinned" : "temporary" });
  // progress-state: 进度条的真实状态（工具调用本身一返回就算完成，不能代表进度完成）。
  const st = String(a.status || "").toLowerCase();
  metrics.push({ label: "state", value: st === "failed" || st === "error" ? "failed" : st === "completed" || st === "done" || (st !== "running" && pct === 100) ? "completed" : "running" });
  return {
    title,
    summary: msg || void 0,
    metrics
  };
}

function writeFilesPresentation(text2, durationMs, root, args) {
  const items = [];
  for (const block of String(text2 || "").split("--- FILE ---").slice(1)) {
    const head = block.split("--- FAILED ---")[0];
    const filePath = parseJsonString(field2(head, "path"));
    if (!filePath) continue;
    const action = field2(head, "action") || "updated";
    const resUri = relativeResource(root, filePath) ?? vscode18.Uri.file(filePath);
    items.push({
      label: filePath,
      description: action === "created" ? "Created" : "Updated",
      resource: resUri,
      added: integerField(head, "additions"),
      removed: integerField(head, "deletions")
    });
  }
  if (!items.length && args && Array.isArray(args.files)) {
    for (const f of args.files) {
      if (f && typeof f.path === "string" && f.path.trim()) {
        items.push({ label: f.path.trim(), description: "Writing", resource: relativeResource(root, f.path.trim()) });
      }
    }
  }
  return {
    title: items.length === 1 ? `写入 ${ocDescShort(items[0].label) || "1 个文件"}` : `写入 ${items.length} 个文件`,
    summary: void 0,
    items,
    metrics: durationMetric(durationMs)
  };
}

function presentFilesPresentation(text2, durationMs, root, args) {
  const items = [];
  for (const block of String(text2 || "").split("--- FILE ---").slice(1)) {
    const head = block.split("--- FAILED ---")[0];
    const filePath = parseJsonString(field2(head, "path"));
    if (!filePath) continue;
    const resUri = relativeResource(root, filePath) ?? vscode18.Uri.file(filePath);
    items.push({ label: filePath, description: parseJsonString(field2(head, "title")) ?? "", resource: resUri });
  }
  if (!items.length && args && typeof args === "object") {
    const candidates = Array.isArray(args.files) ? args.files : (typeof args.path === "string" ? [args.path] : []);
    for (const c of candidates) {
      const fp = typeof c === "string" ? c.trim() : (c && typeof c.path === "string" ? c.path.trim() : "");
      if (!fp) continue;
      const title = c && typeof c === "object" && typeof c.title === "string" ? c.title : "";
      const resUri = relativeResource(root, fp);
      if (resUri) items.push({ label: fp, description: title, resource: resUri });
    }
  }
  return {
    title: items.length === 1 ? "Presented 1 file" : `Presented ${items.length} files`,
    summary: void 0,
    items,
    metrics: durationMetric(durationMs)
  };
}

function isWebSearchOrFetchTool(toolName, args) {
  const raw = String(toolName || "").trim();
  const lower = (raw.startsWith("host:") ? raw.slice(5) : raw).toLowerCase();
  if (/^(?:web_?search|webfetch|web_?fetch|fetch_?page|image_?search|brave_?search|tavily_?search|exa_?search|duckduckgo|searx|bing_?search|google_?search)$/.test(lower)) return true;
  if (/(?:^|[_\-.])(?:web_?search|webfetch|fetch_?page|tavily|exa|searx)(?:$|[_\-.])/.test(lower)) return true;
  if (raw.startsWith("host:") && lower.includes("search") && !lower.includes("file") && !(args && (args.path || args.scope || args.directory))) return true;
  return false;
}

function cleanWebUrl(rawUrl) {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim().replace(/^<|>$/g, "").replace(/[),.;!?'"\]}]+$/g, "");
  if (!/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(trimmed)) return "";
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    if (/^(?:localhost|127\.0\.0\.1|0\.0\.0\.0)$/i.test(u.hostname)) return "";
    return u.toString();
  } catch {
    return "";
  }
}

function domainOfUrl(urlStr) {
  try {
    return new URL(urlStr).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function extractWebSearchEntries(text2, args) {
  const entries = [];
  const byUrl = /* @__PURE__ */ new Map();
  const addEntry = (rawUrl, rawTitle, rawSnippet) => {
    const url = cleanWebUrl(rawUrl);
    if (!url) return;
    const domain = domainOfUrl(url);
    if (!domain) return;
    const title = String(rawTitle ?? "").replace(/\s+/g, " ").replace(/^#+\s*/, "").trim();
    const snippet = String(rawSnippet ?? "").replace(/\s+/g, " ").replace(/^(?:摘要|简介|描述|Summary|Snippet|Description)\s*[:：]\s*/i, "").trim().slice(0, 220);
    const existing = byUrl.get(url);
    if (existing) {
      if ((!existing.title || existing.title === existing.domain) && title) existing.title = title;
      if (!existing.snippet && snippet) existing.snippet = snippet;
      return;
    }
    const rec = { url, domain, title: title || domain, snippet };
    byUrl.set(url, rec);
    entries.push(rec);
  };

  const argResults = Array.isArray(args?.__results) ? args.__results : Array.isArray(args?.results) ? args.results : null;
  if (argResults) {
    for (const r of argResults) {
      if (r && typeof r === "object") {
        addEntry(r.thumbnail_url ?? r.imageUrl ?? r.image_url ?? r.url ?? r.link ?? r.href, r.title ?? r.name ?? r.heading, r.snippet ?? r.description ?? r.summary ?? r.content);
      }
    }
  }

  const raw = typeof text2 === "string" ? text2.trim() : "";
  if (raw) {
    // 1. Try JSON object / array (e.g. MCP search tools returning JSON)
    if (raw.startsWith("{") || raw.startsWith("[")) {
      try {
        const parsed = JSON.parse(raw);
        const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.results) ? parsed.results : Array.isArray(parsed?.organic) ? parsed.organic : Array.isArray(parsed?.web?.results) ? parsed.web.results : Array.isArray(parsed?.items) ? parsed.items : null;
        if (arr) {
          for (const r of arr) {
            if (r && typeof r === "object") {
              addEntry(r.url ?? r.link ?? r.href, r.title ?? r.name, r.snippet ?? r.description ?? r.summary ?? r.content);
            }
          }
        }
      } catch {}
    }

    // 2. Parse Markdown links [Title](https://...)
    for (const m of raw.matchAll(/\[([^\]\n]{2,200})\]\((https?:\/\/[^)\s]+)\)/g)) {
      addEntry(m[2], m[1], "");
    }

    // 3. Parse numbered / multi-line blocks (e.g. "1. Title\n URL: https://...\n 摘要：...")
    const lines = raw.split(/\r?\n/);
    let lastHeading = "";
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i].trim();
      if (!ln) { lastHeading = ""; continue; }
      const numHeading = ln.match(/^(?:\d+[.)]|[-*•])\s+(.+)$/);
      if (numHeading && !/^https?:\/\//i.test(numHeading[1]) && !/^(?:URL|Link|链接)\s*[:：]/i.test(numHeading[1])) {
        lastHeading = numHeading[1].replace(/\*\*/g, "").trim();
      }
      const urlMatch = ln.match(/(?:^(?:URL|Link|链接|地址)\s*[:：]\s*)?(https?:\/\/\S+)/i);
      if (urlMatch) {
        let snip = "";
        for (let j = i + 1; j <= Math.min(lines.length - 1, i + 3); j++) {
          const nxt = lines[j].trim();
          if (!nxt || /^(?:\d+[.)]|[-*•]\s+\S.*https?:|(?:URL|Link|链接)\s*[:：]|https?:\/\/)/i.test(nxt)) break;
          snip += (snip ? " " : "") + nxt;
        }
        addEntry(urlMatch[1], lastHeading, snip);
      }
    }
  }

  // 4. Fallback for fetch_page / webfetch with args.url
  const directUrl = args?.url ?? args?.uri;
  if (entries.length === 0 && typeof directUrl === "string") {
    addEntry(directUrl, typeof args?.__hostTitle === "string" ? args.__hostTitle : "", raw.slice(0, 180));
  }

  return entries;
}

function webSearchPresentation(toolName, text2, args, durationMs, isComplete) {
  const rawName = String(toolName || "").replace(/^host:/, "").toLowerCase();
  const isFetch = /^(?:web_?fetch|fetch_?page)$/.test(rawName);
  const q = String(args?.query ?? args?.q ?? args?.search_query ?? args?.keyword ?? args?.url ?? "").trim();
  const entries = extractWebSearchEntries(text2, args);
  if (isFetch) {
    const titleLine = typeof text2 === "string" ? /^Title:\s*(.+)$/m.exec(text2)?.[1]?.trim() : "";
    const targetUrl = entries[0]?.url || cleanWebUrl(String(args?.url ?? args?.uri ?? ""));
    const targetDomain = targetUrl ? domainOfUrl(targetUrl) : q.slice(0, 40);
    const pageTitle = titleLine || (entries[0]?.title && entries[0].title !== targetDomain ? entries[0].title : "");
    const fetchItems = targetUrl ? [{
      label: pageTitle || targetDomain || targetUrl,
      description: targetDomain || targetUrl,
      resource: vscode18.Uri.parse(targetUrl)
    }] : void 0;
    const fetchTitle = isComplete
      ? (pageTitle ? `已抓取 ${pageTitle.slice(0, 36)}${pageTitle.length > 36 ? "…" : ""}` : (targetDomain ? `已抓取 ${targetDomain}` : "抓取网页完成"))
      : (targetDomain ? `正在抓取 ${targetDomain}…` : "正在抓取网页…");
    return {
      title: fetchTitle,
      summary: isComplete && pageTitle && targetDomain ? targetDomain : void 0,
      items: fetchItems,
      output: isComplete && typeof text2 === "string" && text2.trim() ? boundedTechnicalText(text2) : void 0,
      metrics: durationMetric(durationMs)
    };
  }
  const items = entries.slice(0, 30).map((e) => ({
    label: e.title || e.domain,
    description: e.snippet ? `${e.domain} — ${e.snippet}` : e.domain,
    resource: vscode18.Uri.parse(e.url)
  }));
  const count = entries.length;
  let baseTitle;
  let summary;
  if (isComplete) {
    if (count > 0) {
      const previewLabels = [];
      let previewChars = 0;
      for (const e of entries) {
        let rawLabel = String(e.title || e.domain || "").replace(/\s+/g, " ").trim();
        if (!rawLabel) continue;
        if (rawLabel.length > 14) rawLabel = `${rawLabel.slice(0, 14)}…`;
        if (previewLabels.length > 0 && (previewLabels.length >= 3 || previewChars + rawLabel.length > 34)) break;
        previewLabels.push(rawLabel);
        previewChars += rawLabel.length;
      }
      const hasMore = entries.length > previewLabels.length;
      const previewText = previewLabels.join("、") + (hasMore ? "…" : "");
      baseTitle = previewText ? `搜索到 ${previewText}` : `搜索到 ${count} 条网页结果`;
      summary = `${count} 条`;
    } else {
      baseTitle = q ? `搜索 “${q.slice(0, 30)}${q.length > 30 ? "…" : ""}”` : "联网搜索完成";
      summary = "无结果";
    }
  } else {
    baseTitle = q ? `正在搜索 “${q.slice(0, 30)}${q.length > 30 ? "…" : ""}”…` : "正在联网搜索…";
    summary = void 0;
  }
  return {
    title: baseTitle,
    summary,
    items: items.length ? items : void 0,
    output: items.length === 0 && isComplete && typeof text2 === "string" && text2.trim() ? boundedTechnicalText(text2) : void 0,
    metrics: count > 0 ? [{ label: "查询", value: q || "-" }, { label: "来源", value: String(count) }, ...durationMetric(durationMs)] : durationMetric(durationMs)
  };
}

function genericEditOrFilePresentation(toolName, args, text2, root, durationMs, isComplete) {
  const kind = presentationKind(toolName);
  const a = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  if (toolName === "workspace_changes" && Array.isArray(a.__items) && a.__items.length) {
    let totalAdd = 0;
    let totalRem = 0;
    const items = [];
    for (const it of a.__items) {
      if (!it || typeof it !== "object") continue;
      const p = String(it.path || it.absolutePath || "").trim();
      if (!p) continue;
      const add = Number.isFinite(Number(it.added)) ? Number(it.added) : 0;
      const rem = Number.isFinite(Number(it.removed)) ? Number(it.removed) : 0;
      totalAdd += add;
      totalRem += rem;
      const res = typeof it.absolutePath === "string" && it.absolutePath ? vscode18.Uri.file(it.absolutePath) : relativeResource(root, p);
      items.push({ label: p, description: String(it.action || "updated"), resource: res, added: add, removed: rem });
    }
    if (!items.length) return void 0;
    return {
      title: items.length === 1 ? `已更新 ${ocDescShort(items[0].label) || "1 个文件"}` : `已更新 ${items.length} 个工作区文件`,
      summary: `检测到本轮新增 ${totalAdd} 行、删除 ${totalRem} 行。`,
      items: items.slice(0, 100),
      metrics: [
        { label: "Files", value: String(items.length) },
        { label: "Added", value: `+${totalAdd}` },
        { label: "Removed", value: `\u2212${totalRem}` },
        ...durationMetric(durationMs)
      ]
    };
  }
  if (kind === "edit") {
    if (typeof a.patch === "string" && a.patch.trim()) {
      const livePatch = parseCodexPatchPreview(a.patch);
      if (livePatch.paths.length) {
        const items = livePatch.paths.map((p) => {
          const fEntry = livePatch.diffPreview.find((f) => f.path === p);
          let fAdd = 0, fRem = 0;
          for (const h of fEntry?.hunks || []) {
            for (const ln of h.lines || []) {
              if (ln.kind === "add") fAdd += 1;
              else if (ln.kind === "delete") fRem += 1;
            }
          }
          const action = a.patch.includes(`*** Add File: ${p}`) ? "added" : a.patch.includes(`*** Delete File: ${p}`) ? "deleted" : "updated";
          return { label: p, description: action, resource: relativeResource(root, p), added: fAdd, removed: fRem };
        });
        return {
          title: isComplete ? (items.length === 1 ? `Updated ${ocDescShort(items[0].label) || "1 file"}` : `Updated ${items.length} files`) : (items.length === 1 ? `Updating ${ocDescShort(items[0].label) || "1 file"}` : `Updating ${items.length} files`),
          summary: `${livePatch.added} lines added and ${livePatch.removed} removed.`,
          items: items.slice(0, 100),
          diffPreview: livePatch.diffPreview.length ? livePatch.diffPreview : void 0,
          metrics: isComplete ? [{ label: "Files", value: String(items.length) }, { label: "Added", value: `+${livePatch.added}` }, { label: "Removed", value: `\u2212${livePatch.removed}` }, ...durationMetric(durationMs)] : void 0
        };
      }
    }
    const fp = String(a.path ?? a.file_path ?? a.filePath ?? a.target_file ?? a.file ?? "").trim();
    if (!fp) return void 0;
    const countLines = (s) => (typeof s === "string" && s.length ? s.split(/\r?\n/).length : 0);
    let added = 0, removed = 0, action = "updated";
    const lowerName = String(toolName || "").toLowerCase();
    if (typeof a.content === "string" && (lowerName.includes("write") || lowerName.includes("create"))) {
      added = countLines(a.content);
      action = lowerName.includes("create") ? "added" : "updated";
    } else if (Array.isArray(a.edits) && a.edits.length) {
      for (const ed of a.edits) {
        added += countLines(ed?.new_text ?? ed?.new_string ?? ed?.newText ?? "");
        removed += countLines(ed?.old_text ?? ed?.old_string ?? ed?.oldText ?? "");
      }
    } else {
      added = countLines(a.new_text ?? a.new_string ?? a.newText ?? a.replacement ?? "");
      removed = countLines(a.old_text ?? a.old_string ?? a.oldText ?? "");
    }
    const res = relativeResource(root, fp);
    return {
      title: isComplete ? `Updated ${ocDescShort(fp) || "1 file"}` : `Updating ${ocDescShort(fp) || "1 file"}`,
      summary: added || removed ? `+${added} / \u2212${removed} lines` : void 0,
      items: [{ label: fp, description: action, resource: res, added, removed }],
      metrics: isComplete ? [{ label: "Files", value: "1" }, { label: "Added", value: `+${added}` }, { label: "Removed", value: `\u2212${removed}` }, ...durationMetric(durationMs)] : void 0
    };
  }
  if (kind === "files" && !["find_files", "read_files", "list_directory"].includes(toolName)) {
    const rawFiles = Array.isArray(a.files) ? a.files : (typeof (a.path ?? a.file_path ?? a.filePath ?? a.file) === "string" ? [a.path ?? a.file_path ?? a.filePath ?? a.file] : []);
    const items = [];
    for (const rf of rawFiles) {
      const fp = typeof rf === "string" ? rf.trim() : (rf && typeof rf.path === "string" ? rf.path.trim() : "");
      if (!fp) continue;
      const startLine = Number.isFinite(Number(rf?.start_line ?? a.offset ?? a.start_line)) ? Number(rf?.start_line ?? a.offset ?? a.start_line) : void 0;
      const res = relativeResource(root, fp, startLine);
      if (res) items.push({ label: fp, description: startLine ? `Line ${startLine}` : "Read", resource: res });
    }
    if (items.length) {
      return {
        title: isComplete ? (items.length === 1 ? `Read ${ocDescShort(items[0].label) || "1 file"}` : `Read ${items.length} files`) : `Reading ${items.length} file${items.length === 1 ? "" : "s"}`,
        items: withOverflowItem(items, items.length),
        metrics: isComplete ? durationMetric(durationMs) : void 0
      };
    }
  }
  return void 0;
}

function createToolPresentation(invocation, output2, options) {
  const rawOutput = options.isComplete ? boundedTechnicalText(output2 ?? "") : "";
  const streamingRaw = !options.isComplete && typeof options.streamingArgsText === "string" && options.streamingArgsText ? boundedTechnicalText(options.streamingArgsText) : "";
  const cleanArgsForDisplay = invocation.args && typeof invocation.args === "object" && !Array.isArray(invocation.args)
    ? Object.fromEntries(Object.entries(invocation.args).filter(([k]) => !k.startsWith("__")))
    : invocation.args;
  const technicalInput = streamingRaw || boundedTechnicalText(cleanArgsForDisplay);
  const isProgWidget = invocation.toolName === "report_progress" || invocation.toolName === "progress_widget";
  if (invocation.toolName === "allde_control" || invocation.toolName === "allde_ai_chat") {
    const a = invocation.args && typeof invocation.args === "object" ? invocation.args : {};
    const isBus = invocation.toolName === "allde_ai_chat";
    const act = String(a.action || (isBus ? "list" : "inspect"));
    const targetShort = a.title || a.member || a.target || a.target_surface || "目标会话";
    const title = isBus
      ? (act === "send"
          ? `${options.isComplete ? "跨会话对话" : "正在对话"} · ${targetShort}`
          : act === "create"
            ? `${options.isComplete ? "新建对话" : "正在新建对话"} · ${targetShort}`
            : `${options.isComplete ? "查看可互通会话" : "正在查询会话"}`)
      : `${options.isComplete ? "配置变更已处理" : "请求修改配置"} · ${a.domain || "overview"}`;
    const outStr = typeof output2 === "string" ? output2 : "";
    return {
      title: options.isError ? `${title} · 未通过` : title,
      data: {
        input: isBus && a.message ? String(a.message) : technicalInput,
        output: outStr ? boundedTechnicalText(outStr) : "",
        presentationStyle: "allde",
        presentationKind: "generic",
        isError: Boolean(options.isError),
        durationMs: options.durationMs,
        summary: undefined,
        detailsLabel: isBus ? "调用记录" : "审批与变更详情"
      }
    };
  }
  if (isProgWidget) {
    const p = reportProgressPresentation(invocation.args, options.durationMs, Boolean(options.isComplete), Boolean(options.isError));
    return {
      title: p.title,
      data: {
        input: "",
        output: "",
        presentationStyle: "allde",
        presentationKind: "progress",
        isError: Boolean(options.isError),
        durationMs: options.durationMs,
        summary: p.summary,
        detailsLabel: "Details",
        metrics: p.metrics
      }
    };
  }
  const isWebTool = !options.isError && isWebSearchOrFetchTool(invocation.toolName, invocation.args);
  const cleanCoordName = String(invocation.toolName || "").replace(/^host:/, "");
  const parsed = isWebTool ? webSearchPresentation(invocation.toolName, typeof output2 === "string" ? output2 : "", invocation.args, options.durationMs, Boolean(options.isComplete)) : OC_BRIDGE_COORD_TITLES[cleanCoordName] && !options.isError ? ocBridgeCoordPresentation(cleanCoordName, invocation.args, typeof output2 === "string" ? output2 : "", options.durationMs, Boolean(options.isComplete)) : options.isComplete && typeof output2 === "string" ? invocation.toolName === "find_files" ? findFilesPresentation(output2, options.workspaceRoot, options.durationMs) : invocation.toolName === "search_files" ? searchFilesPresentation(output2, options.workspaceRoot, options.durationMs) : invocation.toolName === "read_files" ? readFilesPresentation(output2, options.workspaceRoot, options.durationMs) : invocation.toolName === "apply_patch" && !options.isError ? applyPatchPresentation(output2, options.workspaceRoot, options.durationMs) : (invocation.toolName === "write_files" || invocation.toolName === "write_file") && !options.isError ? writeFilesPresentation(output2, options.durationMs, options.workspaceRoot, invocation.args) : invocation.toolName === "list_directory" ? listDirectoryPresentation(output2, options.workspaceRoot, options.durationMs, invocation.args) : invocation.toolName === "get_diagnostics" ? diagnosticsPresentation(output2, options.workspaceRoot, options.durationMs) : invocation.toolName === "lsp" ? lspPresentation(output2, options.workspaceRoot, options.durationMs, invocation.args) : ["run_command", "get_command_output", "send_command_input"].includes(invocation.toolName) ? terminalPresentation(output2, options.durationMs, invocation.args, invocation.toolName) : invocation.toolName === "wait" ? waitPresentation(output2, options.durationMs) : (invocation.toolName === "present_files" || invocation.toolName === "host:present_file" || invocation.toolName === "host:present_files") && !options.isError ? presentFilesPresentation(output2, options.durationMs, options.workspaceRoot, invocation.args) : !options.isError ? genericEditOrFilePresentation(invocation.toolName, invocation.args, output2, options.workspaceRoot, options.durationMs, true) : void 0 : void 0;
  const baseRunning = parsed ?? genericEditOrFilePresentation(invocation.toolName, invocation.args, "", options.workspaceRoot, options.durationMs, false) ?? runningPresentation(invocation.toolName, invocation.args, options.workspaceRoot);
  const liveTerminal = !options.isComplete && typeof output2 === "string" && output2 && ["run_command", "get_command_output", "send_command_input"].includes(invocation.toolName) ? terminalPresentation(output2, void 0, invocation.args, invocation.toolName) : void 0;
  const runningCmdPreview = !options.isComplete && invocation.toolName === "run_command" && typeof invocation.args?.command === "string" && invocation.args.command.trim() ? boundedTechnicalText(`$ ${invocation.args.command}`) : "";
  const presentation = liveTerminal ? {
    ...baseRunning,
    output: (liveTerminal.output && String(liveTerminal.output).trim() ? liveTerminal.output : boundedTechnicalText(output2)) || runningCmdPreview,
    terminalId: liveTerminal.terminalId ?? baseRunning.terminalId,
    summary: liveTerminal.summary ?? baseRunning.summary,
    metrics: liveTerminal.metrics?.length ? liveTerminal.metrics : baseRunning.metrics
  } : runningCmdPreview ? {
    ...baseRunning,
    output: runningCmdPreview
  } : !options.isComplete && typeof output2 === "string" && output2 ? {
    ...baseRunning,
    output: boundedTechnicalText(output2)
  } : baseRunning;
  // AllDe: 命令和常见工具翻成一句短话（读 a.js · 搜索 “x” · git status），不再全是 Running/Ran 原命令
  const ocDesc = ocDescribeToolCall(invocation.toolName, invocation.args);
  const ocUseDesc = !!ocDesc && (String(invocation.toolName || "").startsWith("host:") || invocation.toolName === "run_command" || presentation.title === `${invocation.toolName} running` || /^(Ran|Running) /.test(presentation.title));
  const normalizedCompleteTitle = options.isComplete && presentation.title === `${invocation.toolName} running` ? `已完成 · ${invocation.toolName}` : presentation.title;
  const ocTitle = ocUseDesc ? options.isComplete ? ocDesc : `${ocDesc}…` : normalizedCompleteTitle;
  const failedTitle = options.isError ? ocDesc ? `${ocDesc} · 失败` : OC_SUBAGENT_TOOL_TITLES[invocation.toolName] ? `${presentation.title} · 失败` : `${invocation.toolName} failed` : ocTitle;
  const failureCode = options.isError ? rawOutput.match(/\b(?:INVALID_ARGUMENT|INVALID_GLOB|PATH_OUTSIDE_WORKSPACE|FILE_NOT_FOUND|PERMISSION_DENIED|ABORTED|IO_ERROR)\b/)?.[0] : void 0;
  const kind = isWebTool ? "search" : presentationKind(invocation.toolName);
  const hasStructuredItems = Boolean(presentation.items?.length || presentation.diffPreview?.length);
  const isHostCall = String(invocation.toolName || "").startsWith("host:");
  const fallbackShowDetails = !hasStructuredItems && (kind === "generic" || isHostCall || isWebTool);
  return {
    title: failedTitle,
    data: {
      input: options.isError || fallbackShowDetails || Boolean(options.isStreamingArgs && streamingRaw) ? (technicalInput === "{}" ? "" : technicalInput) : "",
      output: options.isError ? rawOutput : presentation.output ?? (fallbackShowDetails ? rawOutput : ""),
      presentationStyle: options.useAllDeStyle ? "allde" : void 0,
      presentationKind: kind,
      isError: Boolean(options.isError),
      durationMs: options.durationMs,
      terminalId: presentation.terminalId,
      diff: presentation.diff,
      diffPreview: presentation.diffPreview,
      summary: options.isError ? `${failureCode ? `Error ${failureCode}. ` : ""}The tool did not complete successfully. Open technical details for the reported error.` : presentation.summary,
      detailsLabel: "Technical details",
      items: presentation.items,
      metrics: options.isComplete ? presentation.metrics : (presentation.metrics?.some((m) => String(m?.label || "").startsWith("__tp_")) ? presentation.metrics : void 0)
    }
  };
}
export { parseRealTerminalProgress, ocTerminalProgressTitle, OC_SUBAGENT_TOOL_TITLES, ocSubagentToolPresentation, presentationKind, field2, integerField, parseJsonString, blockBetween2, relativeResource, durationMetric, formatDurationMs, withOverflowItem, findFilesPresentation, searchFilesPresentation, readFilesPresentation, applyPatchPresentation, presentFilesPresentation, diffPath2, parseUnifiedDiffPreview2, parseStreamingToolArgs, parseCodexPatchPreview, listDirectoryPresentation, diagnosticsPresentation, lspPresentation, terminalPresentation, waitPresentation, runningPresentation, createToolPresentation, vscode18, MAX_PREVIEW_ITEMS, MAX_DIFF_PREVIEW_FILES2, MAX_DIFF_PREVIEW_HUNKS_PER_FILE2, MAX_DIFF_PREVIEW_LINES_PER_HUNK2 };

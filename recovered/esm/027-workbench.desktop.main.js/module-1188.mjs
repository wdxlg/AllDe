// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chat.ts
import { isLegacyChatTerminalToolInvocationData } from "./module-0972.mjs";
import { chatEditingSessionIsReady } from "./module-1081.mjs";
import { ResourceSet } from "./module-0008.mjs";


// src/vs/workbench/contrib/chat/common/chat.ts
function checkModeOption(mode, option2) {
  if (option2 === void 0) {
    return void 0;
  }
  if (typeof option2 === "function") {
    return option2(mode);
  }
  return option2;
}

function migrateLegacyTerminalToolSpecificData(data) {
  if (isLegacyChatTerminalToolInvocationData(data)) {
    data = {
      kind: "terminal",
      commandLine: {
        original: data.command,
        toolEdited: void 0,
        userEdited: void 0
      },
      language: data.language
    };
  }
  return data;
}

// Receipts are a fallback, not an increment to the native net diff.
export function recordedTurnStats(response) {
  const stats = response?.result?.metadata?.alldeEditStats;
  if (stats && [stats.added, stats.removed, stats.fileCount].every(n => Number.isSafeInteger(n) && n >= 0) && stats.added + stats.removed > 0) return stats;
}

function normStatPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\/([a-z]:\/)/i, "$1").toLowerCase();
}

function recordedSessionStats(model) {
  let added = 0, removed = 0;
  const byPath = new Map();
  let anonFiles = 0;
  let truncatedExtra = 0;
  for (const request of model.getRequests()) {
    const live = !request.response?.isComplete ? globalThis.__ocLiveEditStatsMap?.get?.(request.id) : void 0;
    const stats = live || recordedTurnStats(request.response) || globalThis.__ocLiveEditStatsMap?.get?.(request.id);
    if (!stats) continue;
    added += stats.added;
    removed += stats.removed;
    if (Array.isArray(stats.files) && stats.files.length) {
      for (const f of stats.files) {
        const k = normStatPath(f?.absolutePath || f?.path);
        if (!k) continue;
        const prev = byPath.get(k);
        const fa = Number.isSafeInteger(f?.added) && f.added > 0 ? f.added : 0;
        const fr = Number.isSafeInteger(f?.removed) && f.removed > 0 ? f.removed : 0;
        if (prev) { prev.added += fa; prev.removed += fr; }
        else byPath.set(k, { added: fa, removed: fr });
      }
      if (stats.fileCount > stats.files.length) {
        truncatedExtra = Math.max(truncatedExtra, stats.fileCount - stats.files.length);
      }
    } else {
      anonFiles += stats.fileCount;
    }
  }
  const fileCount = byPath.size + truncatedExtra + anonFiles;
  return added || removed ? { added, removed, fileCount, byPath } : void 0;
}

async function awaitStatsForSession(model) {
  const session = model.editingSession;
  if (!session) return recordedSessionStats(model);
  await chatEditingSessionIsReady(session);
  if (session === model.editingSession) await Promise.allSettled(session.entries.get().map((entry) => entry.getDiffInfo?.()));
  return currentSessionStats(model);
}

// List rows only need the already available counters. Do not start a diff or
// wait for the editing session on every streamed token.
function currentSessionStats(model, reader) {
  const read = observable => reader ? observable?.read(reader) : observable?.get();
  const diffs = read(model.editingSession?.entries);
  const rec = recordedSessionStats(model);
  if (!diffs?.length) return rec ? { added: rec.added, removed: rec.removed, fileCount: rec.fileCount } : void 0;
  const reduceResult = diffs.reduce((acc, diff4) => {
    acc.fileUris.add(diff4.originalURI);
    acc.normPaths.add(normStatPath(diff4.originalURI?.fsPath || diff4.originalURI?.path));
    acc.added += read(diff4.linesAdded) ?? 0;
    acc.removed += read(diff4.linesRemoved) ?? 0;
    return acc;
  }, { fileUris: new ResourceSet(), normPaths: new Set(), added: 0, removed: 0 });
  if (reduceResult.fileUris.size > 0 && (reduceResult.added > 0 || reduceResult.removed > 0)) {
    let totalAdded = reduceResult.added;
    let totalRemoved = reduceResult.removed;
    let totalFiles = reduceResult.fileUris.size;
    // Prefer native net diff for files tracked by editingSession; only supplement files
    // edited outside the editor (e.g. shell commands) that are absent from native diffs.
    if (rec?.byPath?.size) {
      for (const [pKey, st] of rec.byPath.entries()) {
        if (reduceResult.normPaths.has(pKey)) continue;
        if (!/^(?:[a-z]:\/|\/)/.test(pKey)) {
          const suf = "/" + pKey.replace(/^\.\//, "");
          let matched = false;
          for (const np of reduceResult.normPaths) { if (np.endsWith(suf)) { matched = true; break; } }
          if (matched) continue;
        }
        if (st.added + st.removed <= 0) continue;
        totalAdded += st.added;
        totalRemoved += st.removed;
        totalFiles += 1;
      }
    }
    return { fileCount: totalFiles, added: totalAdded, removed: totalRemoved };
  }
  return rec ? { added: rec.added, removed: rec.removed, fileCount: rec.fileCount } : void 0;
}
export { checkModeOption, migrateLegacyTerminalToolSpecificData, awaitStatsForSession, currentSessionStats };

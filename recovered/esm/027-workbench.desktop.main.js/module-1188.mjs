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

function recordedSessionStats(model) {
  let added = 0, removed = 0, fileCount = 0;
  const seenPaths = new Set();
  let anonFiles = 0;
  for (const request of model.getRequests()) {
    const live = !request.response?.isComplete ? globalThis.__ocLiveEditStatsMap?.get?.(request.id) : void 0;
    const stats = live || recordedTurnStats(request.response) || globalThis.__ocLiveEditStatsMap?.get?.(request.id);
    if (!stats) continue;
    added += stats.added;
    removed += stats.removed;
    if (Array.isArray(stats.files) && stats.files.length) {
      for (const f of stats.files) {
        const k = String(f?.absolutePath || f?.path || "").replace(/\\/g, "/").toLowerCase();
        if (k) seenPaths.add(k);
      }
    } else {
      anonFiles += stats.fileCount;
    }
  }
  fileCount = seenPaths.size + anonFiles;
  return added || removed ? { added, removed, fileCount } : void 0;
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
  if (!diffs?.length) return rec;
  const reduceResult = diffs.reduce((acc, diff4) => {
    acc.fileUris.add(diff4.originalURI);
    acc.added += read(diff4.linesAdded) ?? 0;
    acc.removed += read(diff4.linesRemoved) ?? 0;
    return acc;
  }, { fileUris: new ResourceSet(), added: 0, removed: 0 });
  if (reduceResult.fileUris.size > 0 && (reduceResult.added > 0 || reduceResult.removed > 0)) {
    const nativeStat = {
      fileCount: reduceResult.fileUris.size,
      added: reduceResult.added,
      removed: reduceResult.removed
    };
    if (rec && (rec.fileCount > nativeStat.fileCount || (rec.added + rec.removed) > (nativeStat.added + nativeStat.removed))) {
      return rec;
    }
    return nativeStat;
  }
  return rec;
}
export { checkModeOption, migrateLegacyTerminalToolSpecificData, awaitStatsForSession, currentSessionStats };

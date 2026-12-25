// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/explicit-folder-target.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/explicit-folder-target.ts
init_define_ALLDE_BUILD_INFO();
// src/explicit-folder-target.ts
init_define_ALLDE_BUILD_INFO();
var import_promises13 = require("node:fs/promises");
var import_node_fs25 = require("node:fs");
var import_node_os10 = require("node:os");
var import_node_path31 = __toESM(require("node:path"), 1);
var CHAT_ACTIVE_FOLDER_METADATA_KEY = "alldeActiveFolderRoot";
function chatWorkspaceScope(selectedFolder, openedFolders, currentTurnTargets = []) {
  if (!openedFolders.length) throw new Error("No workspace folder is open.");
  const canonical2 = (folder) => {
    try {
      const realpathNative = typeof import_node_fs25.realpathSync?.native === "function"
        ? import_node_fs25.realpathSync.native
        : import_node_fs25.realpathSync;
      return realpathNative(folder);
    } catch {
      return import_node_path31.default.resolve(folder);
    }
  };
  const sameRoot = (a, b) => {
    const ra = import_node_path31.default.resolve(String(a));
    const rb = import_node_path31.default.resolve(String(b));
    return process.platform === "win32" ? ra.toLowerCase() === rb.toLowerCase() : ra === rb;
  };
  const workspaceRoots = [];
  const pushUniqueRoot = (candidate) => {
    if (typeof candidate !== "string" || !candidate || !import_node_path31.default.isAbsolute(candidate)) return;
    if (!workspaceRoots.some((root) => sameRoot(root, candidate))) workspaceRoots.push(candidate);
  };
  for (const folder of openedFolders) pushUniqueRoot(canonical2(folder));
  const openedCanonicalRoots = [...workspaceRoots];
  const inside2 = (root, target) => {
    const relative = import_node_path31.default.relative(root, target);
    return relative === "" || relative !== ".." && !relative.startsWith(`..${import_node_path31.default.sep}`) && !import_node_path31.default.isAbsolute(relative);
  };
  for (const target of currentTurnTargets) {
    const named = canonical2(target);
    if (!workspaceRoots.some((root) => inside2(root, named)) && workspaceRoots.length < 8) {
      pushUniqueRoot(named);
    }
  }
  const selected = canonical2(selectedFolder);
  const opened = openedCanonicalRoots.some((root) => inside2(root, selected));
  let selectedDirectory = selected;
  try {
    if ((0, import_node_fs25.statSync)(selected).isFile()) selectedDirectory = import_node_path31.default.dirname(selected);
  } catch {
  }
  const effectiveRoot = opened ? selectedDirectory : workspaceRoots[0];
  const orderedRoots = [effectiveRoot, ...workspaceRoots.filter((root) => !sameRoot(root, effectiveRoot))];
  return {
    // The shared file registry can find existing relative files in other open
    // roots. Explicit absolute paths avoid ambiguity between projects.
    // Chat's selected in-workspace folder still controls its terminal default
    // and must stay at workspaceRoots[0] to satisfy agent-host's contract.
    workspaceRoot: effectiveRoot,
    workspaceRoots: orderedRoots,
    ...opened ? {} : { externalFolder: selected }
  };
}
async function retainedFolderTarget(history, ownerId) {
  for (let index = history.length - 1; index >= 0; index--) {
    const entry = history[index];
    const metadata = entry?.result?.metadata;
    if (metadata?.allde !== true || metadata.alldeChatTaskOwnerId !== ownerId) continue;
    const candidate = metadata[CHAT_ACTIVE_FOLDER_METADATA_KEY];
    if (typeof candidate !== "string" || !import_node_path31.default.isAbsolute(candidate)) continue;
    try {
      const folder = await (0, import_promises13.realpath)(candidate);
      if ((await (0, import_promises13.stat)(folder)).isDirectory()) return folder;
    } catch {
    }
    return void 0;
  }
  return void 0;
}
function requestsOpenWorkspace(prompt) {
  return /(?:回到|返回|切回|改回|退回)(?:当前|原来|打开的)?工作区|(?:back|switch|return)\s+to\s+(?:the\s+)?(?:open\s+)?workspace/i.test(prompt);
}
var quotedPath = /[`"“‘]([^`"”’\r\n]{1,1024})[`"”’]/g;
var barePath = /(?:^|[\s(（:：,，;；!！?？、=【\[<《])((?:[A-Za-z]:[\\/]|\/(?!\/)|~[\\/]|\.{1,2}[\\/]|\\\\[^\\\s]+\\[^\\\s]+\\)[^\s,，。;；!！?？)）\]】>》`"“’]{0,1024})/gm;
var cjkDrivePath = /(?<=[\u3400-\u9fff])([A-Za-z]:[\\/][^\s,，。;；!！?？:：)）\]】>》`"“’]{0,1024})/gm;
var cjkChildFolderPattern = /(?<![A-Za-z0-9_.-])([A-Za-z]:[\\/][^\s,，。;；!！?？:：)）`"“’]*?)[\\/]?[下里内中]?(?:面|边)?(?:再)?(?:新?建|创建|加|建)(?:一个|个)?(?:目录|文件夹|项目|工程|仓库)?[\s`"“‘]*([A-Za-z0-9_.\u3400-\u9fff-]{2,120})/g;
function localPath(value, workspaceRoot3) {
  const raw = value.trim().replace(/[,.，。;；:：!！?？)）\]】>》]+$/, "");
  if (raw.startsWith("~/") || raw.startsWith("~\\")) return import_node_path31.default.resolve((0, import_node_os10.homedir)(), raw.slice(2));
  if (import_node_path31.default.isAbsolute(raw)) return import_node_path31.default.resolve(raw);
  if (/^\.{1,2}[\\/]/.test(raw)) return import_node_path31.default.resolve(workspaceRoot3, raw);
  return void 0;
}
function expandCjkGluedPathPrefixes(rawCandidate) {
  const out = [];
  const push = (v) => {
    const t = typeof v === "string" ? v.trim() : "";
    if (t && !out.includes(t)) out.push(t);
  };
  push(rawCandidate);
  const trimmedSlash = rawCandidate.replace(/(?<![A-Za-z]:)[\\/]+$/, "");
  push(trimmedSlash);
  const sepIdx = Math.max(trimmedSlash.lastIndexOf("\\"), trimmedSlash.lastIndexOf("/"));
  if (sepIdx >= 0) {
    const dirPart = trimmedSlash.slice(0, sepIdx + 1);
    const basePart = trimmedSlash.slice(sepIdx + 1);
    const asciiHead = /^([A-Za-z0-9_.-]{2,})[\u3400-\u9fff]/.exec(basePart);
    if (asciiHead) push(`${dirPart}${asciiHead[1]}`);
    const postRe = /[下里内中上的处到去从把将与和及]/g;
    const cuts = [];
    for (const m of basePart.matchAll(postRe)) {
      if (typeof m.index === "number" && m.index >= 0) cuts.push(m.index);
    }
    for (let i = cuts.length - 1; i >= 0; i -= 1) {
      const idx = cuts[i];
      if (idx === 0) push(dirPart);
      else push(`${dirPart}${basePart.slice(0, idx)}`);
    }
  }
  return out;
}
async function explicitFolderTargets(prompt, workspaceRoot3) {
  const text2 = prompt.replace(/```[\s\S]*?```/g, "");
  const childCandidates = [];
  for (const m of text2.matchAll(cjkChildFolderPattern)) {
    const parentRaw = m[1]?.trim();
    const childRaw = m[2]?.trim().replace(/(?:[，,。；;！!？?]|(?:把|将|并|且|里|下|的)(?:源码|代码|文件|项目|工程|内容|放进).*)$/, "");
    if (parentRaw && childRaw) {
      const joined = import_node_path31.default.join(parentRaw, childRaw);
      childCandidates.push([joined, ...expandCjkGluedPathPrefixes(parentRaw)]);
    }
  }
  const toWordAlternatives = (textRef, match) => {
    const tail = textRef.slice((match.index ?? 0) + match[0].length).match(/^(?:[ \t]+[^\s,，。;；!！?？)）`"“’]{1,120}){1,4}/)?.[0] ?? "";
    const words = `${match[1]}${tail}`.trim().split(/[ \t]+/);
    const prefixes = words.map((_, index) => words.slice(0, words.length - index).join(" "));
    return prefixes.flatMap(expandCjkGluedPathPrefixes);
  };
  const candidates = [
    ...childCandidates,
    ...Array.from(text2.matchAll(quotedPath), (match) => expandCjkGluedPathPrefixes(match[1])),
    // Bare paths can contain spaces or glued Chinese suffixes. Try the longest existing prefix first;
    // trailing prose must not become part of a selected folder.
    ...Array.from(text2.matchAll(barePath), (match) => toWordAlternatives(text2, match)),
    ...Array.from(text2.matchAll(cjkDrivePath), (match) => toWordAlternatives(text2, match))
  ];
  const roots2 = [];
  for (const alternatives of candidates.slice(0, 12)) {
    for (const candidate of alternatives) {
      const requested = localPath(candidate, workspaceRoot3);
      if (!requested) continue;
      let folder = requested;
      try {
        const info = await (0, import_promises13.stat)(requested);
        if (!info.isFile() && !info.isDirectory()) continue;
        if (info.isFile()) folder = import_node_path31.default.dirname(requested);
      } catch (error2) {
        if (error2.code !== "ENOENT") continue;
        if (!import_node_path31.default.extname(requested) || /\s/.test(import_node_path31.default.extname(requested))) continue;
        try {
          folder = await (0, import_promises13.realpath)(import_node_path31.default.dirname(requested));
          if (!(await (0, import_promises13.stat)(folder)).isDirectory()) continue;
        } catch {
          continue;
        }
      }
      try {
        const canonical2 = await (0, import_promises13.realpath)(folder);
        if (!roots2.includes(canonical2)) roots2.push(canonical2);
        break;
      } catch {
      }
    }
    if (roots2.length >= 4) break;
  }
  return roots2;
}
export { chatWorkspaceScope, retainedFolderTarget, explicitFolderTargets, requestsOpenWorkspace, CHAT_ACTIVE_FOLDER_METADATA_KEY };

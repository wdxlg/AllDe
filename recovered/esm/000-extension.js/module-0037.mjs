// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/ripgrep-diagnostics.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/ripgrep-diagnostics.ts
init_define_ALLDE_BUILD_INFO();

var INVALID_REGEX_SIGNATURE = /regex parse error|error parsing regex|invalid regex/i;

var INVALID_GLOB_SIGNATURE = /error parsing glob/i;

function classifyRipgrepStderr(stderr) {
  if (INVALID_REGEX_SIGNATURE.test(stderr)) return "invalid_regex";
  if (INVALID_GLOB_SIGNATURE.test(stderr)) return "invalid_glob";
  return "unknown";
}

// scope-unify-20261207: ripgrep 在个别条目读不了时（例如 Windows 保留名 nul、被占用的文件）以退出码 2 结束，
// 但其余结果都是有效的。是这种情况时返回这些条目的报错（去掉 "rg: " 前缀），否则返回 undefined。
function ripgrepUnreadablePaths(stderr) {
  const text = String(stderr ?? "").trim();
  if (!text || classifyRipgrepStderr(text) !== "unknown") return void 0;
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const isPathError = (line) => /^rg: .+: .+/.test(line);
  // stderr 只保留最后 16000 字符，第一行可能被截断
  if (!lines.some(isPathError) || lines.some((line, index) => index > 0 && !isPathError(line))) return void 0;
  return lines.filter(isPathError).map((line) => line.slice(4));
}

function globErrorEchoBodies(detail) {
  const bodies = [];
  const marker = /error parsing (?:ignore case )?glob '/gi;
  let match;
  while ((match = marker.exec(detail)) !== null) {
    const rest = detail.slice(match.index + match[0].length);
    const separator = rest.lastIndexOf("': ");
    bodies.push(separator >= 0 ? rest.slice(0, separator) : rest);
  }
  return bodies;
}

function attributeGlobFailure(detail, groups) {
  const echoed = globErrorEchoBodies(detail);
  if (echoed.length === 0) return void 0;
  for (const negatedPass of [false, true]) {
    let best;
    for (const group of groups) {
      if (Boolean(group.negated) !== negatedPass) continue;
      const hit = echoedNeedleHit(echoed, group);
      if (hit && (!best || hit.pattern.length > best.pattern.length)) best = hit;
    }
    if (best) return best;
  }
  return void 0;
}

function echoedNeedleHit(echoed, group) {
  let best;
  let bestLength = -1;
  for (let index = 0; index < group.values.length; index += 1) {
    const pattern = group.values[index];
    if (!pattern || pattern.length <= bestLength) continue;
    if (!echoed.includes(group.negated ? `!${pattern}` : pattern)) continue;
    bestLength = pattern.length;
    best = { field: group.field, index, pattern };
  }
  return best;
}

function formatGlobFailureLocation(location) {
  return `${location.field}[${location.index}] ${JSON.stringify(location.pattern)}`;
}
export { classifyRipgrepStderr, ripgrepUnreadablePaths, globErrorEchoBodies, attributeGlobFailure, echoedNeedleHit, formatGlobFailureLocation, INVALID_REGEX_SIGNATURE, INVALID_GLOB_SIGNATURE };

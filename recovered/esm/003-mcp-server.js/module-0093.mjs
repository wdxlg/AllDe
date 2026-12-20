// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/runtime/mcp-server.js
// Original module marker: src/file-tool-input-compat.ts



// src/file-tool-input-compat.ts
var READ_START_KEYS = ["start_line", "start", "startLine", "line_start"];

var READ_END_KEYS = ["end_line", "end", "endLine", "line_end"];

function isObject2(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasOwn(row, key) {
  return Object.prototype.hasOwnProperty.call(row, key);
}

function sameJsonValue(left, right) {
  if (Object.is(left, right)) return true;
  try {
    return JSON.stringify(left) === JSON.stringify(right);
  } catch {
    return false;
  }
}

function invalid(message) {
  throw new Error(`INVALID_ARGUMENT: ${message}`);
}

function clampFileInt(value, min, max) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(max, Math.max(min, Math.trunc(value)));
  }
  return value;
}

function singleSearchScope(value, key) {
  if (typeof value === "string") return value;
  if (!Array.isArray(value) || value.length !== 1 || typeof value[0] !== "string") {
    invalid(`search_files.${key} must contain exactly one path; use separate calls for multiple scopes.`);
  }
  return value[0];
}

function normalizeSearchInput(input) {
  const output = { ...input };
  for (const nullAlias of ["query", "regex", "file_pattern", "paths", "files"]) {
    if (hasOwn(output, nullAlias) && output[nullAlias] == null) delete output[nullAlias];
  }
  const patternKeys = ["pattern", "query", "regex"].filter((key) => hasOwn(output, key) && output[key] !== void 0);
  if (patternKeys.length > 0) {
    const pattern = output[patternKeys[0]];
    for (const key of patternKeys.slice(1)) {
      if (!sameJsonValue(pattern, output[key])) {
        invalid(`search_files received conflicting ${patternKeys.join("/")} values.`);
      }
    }
    output.pattern = pattern;
    if (hasOwn(output, "regex")) {
      if (hasOwn(output, "is_regex") && output.is_regex != null && output.is_regex !== true) {
        invalid("search_files.regex conflicts with is_regex=false.");
      }
      output.is_regex = true;
    }
    delete output.query;
    delete output.regex;
  }
  if (typeof output.include === "string" && output.include.trim()) output.include = [output.include.trim()];
  if (typeof output.exclude === "string" && output.exclude.trim()) output.exclude = [output.exclude.trim()];
  if (hasOwn(output, "file_pattern")) {
    const legacyPattern = output.file_pattern;
    if (hasOwn(output, "include") && output.include != null && !sameJsonValue(output.include, [legacyPattern])) {
      invalid("search_files.file_pattern conflicts with include.");
    }
    output.include = [legacyPattern];
    delete output.file_pattern;
  }
  const scopeKeys = ["path", "paths", "files"].filter((key) => hasOwn(output, key) && output[key] != null);
  if (scopeKeys.length > 0) {
    const scope = scopeKeys[0] === "path" ? output.path : singleSearchScope(output[scopeKeys[0]], scopeKeys[0]);
    for (const key of scopeKeys.slice(1)) {
      const candidate = key === "path" ? output.path : singleSearchScope(output[key], key);
      if (!sameJsonValue(scope, candidate)) {
        invalid(`search_files received conflicting ${scopeKeys.join("/")} scopes.`);
      }
    }
    output.path = scope;
    delete output.paths;
    delete output.files;
  }
  if (typeof output.context_lines === "number" && Number.isFinite(output.context_lines)) output.context_lines = clampFileInt(output.context_lines, 0, 20);
  if (typeof output.max_results === "number" && Number.isFinite(output.max_results)) output.max_results = clampFileInt(output.max_results, 1, 500);
  if (typeof output.max_matches_per_file === "number" && Number.isFinite(output.max_matches_per_file)) output.max_matches_per_file = clampFileInt(output.max_matches_per_file, 1, 100);
  return output;
}

function normalizeFindFilesInput(input) {
  const output = { ...input };
  for (const nullAlias of ["pattern", "glob"]) {
    if (hasOwn(output, nullAlias) && output[nullAlias] == null) delete output[nullAlias];
  }
  if ((output.patterns === void 0 || output.patterns === null) && (output.pattern !== void 0 || output.glob !== void 0)) {
    const raw = output.pattern ?? output.glob;
    if (typeof raw === "string" && raw.trim()) output.patterns = [raw.trim()];
    else if (Array.isArray(raw)) output.patterns = raw;
  } else if (typeof output.patterns === "string" && output.patterns.trim()) {
    output.patterns = [output.patterns.trim()];
  }
  delete output.pattern;
  delete output.glob;
  if (typeof output.exclude === "string" && output.exclude.trim()) output.exclude = [output.exclude.trim()];
  if (typeof output.max_results === "number" && Number.isFinite(output.max_results)) output.max_results = clampFileInt(output.max_results, 1, 500);
  return output;
}

function normalizeApplyPatchInput(input) {
  const output = { ...input };
  if ((output.patch === void 0 || output.patch === null) && typeof (output.diff ?? output.patch_text) === "string") {
    output.patch = output.diff ?? output.patch_text;
  }
  delete output.diff;
  delete output.patch_text;
  if (isObject2(output.expected_versions)) {
    const cleaned = {};
    for (const [k, v] of Object.entries(output.expected_versions)) {
      if (!k || v == null || v === "") continue;
      if (typeof v === "string") {
        const trimmed = v.trim();
        if (!trimmed) continue;
        if (/^[0-9a-fA-F]{64}$/.test(trimmed)) cleaned[k] = `sha256:${trimmed.toLowerCase()}`;
        else if (/^sha256:[0-9a-fA-F]{64}$/i.test(trimmed)) cleaned[k] = `sha256:${trimmed.slice(7).toLowerCase()}`;
        else cleaned[k] = trimmed;
      } else {
        cleaned[k] = v;
      }
    }
    output.expected_versions = cleaned;
  }
  return output;
}

function foldLineAliases(row, keys, canonical) {
  for (const key of keys) {
    if (hasOwn(row, key) && row[key] == null) delete row[key];
  }
  const present = keys.filter((key) => hasOwn(row, key));
  if (present.length === 0) return;
  const value = row[present[0]];
  for (const key of present.slice(1)) {
    if (!sameJsonValue(value, row[key])) {
      invalid(`read_files received conflicting ${present.join("/")} values.`);
    }
  }
  row[canonical] = value;
  for (const key of keys) {
    if (key !== canonical) delete row[key];
  }
}

function normalizeReadRequest(value) {
  if (typeof value === "string") return { path: value };
  if (!isObject2(value)) return value;
  const output = { ...value };
  foldLineAliases(output, READ_START_KEYS, "start_line");
  foldLineAliases(output, READ_END_KEYS, "end_line");
  return output;
}

function normalizeReadCollection(value) {
  if (Array.isArray(value)) return value.map(normalizeReadRequest);
  if (typeof value === "string" || isObject2(value)) return [normalizeReadRequest(value)];
  return value;
}

function normalizeReadInput(input) {
  const output = { ...input };
  for (const nullAlias of ["paths", "path", "file", "known_version", "known_versions", ...READ_START_KEYS, ...READ_END_KEYS]) {
    if (hasOwn(output, nullAlias) && output[nullAlias] == null) delete output[nullAlias];
  }
  const selectorKeys = ["files", "paths", "path", "file"].filter((key) => hasOwn(output, key) && output[key] != null);
  if (selectorKeys.length === 0) return output;
  const candidates = selectorKeys.map((key) => {
    if (key === "files" || key === "paths") return normalizeReadCollection(output[key]);
    const request = { path: output[key] };
    for (const rangeKey of [...READ_START_KEYS, ...READ_END_KEYS]) {
      if (hasOwn(output, rangeKey)) request[rangeKey] = output[rangeKey];
    }
    return [normalizeReadRequest(request)];
  });
  const files = candidates[0];
  for (const candidate of candidates.slice(1)) {
    if (!sameJsonValue(files, candidate)) {
      invalid(`read_files received conflicting ${selectorKeys.join("/")} selectors.`);
    }
  }
  if ((hasOwn(output, "paths") || hasOwn(output, "files")) && selectorKeys.every((key) => key !== "path" && key !== "file")) {
    const hasTopLevelRange = [...READ_START_KEYS, ...READ_END_KEYS].some((key) => hasOwn(output, key));
    if (hasTopLevelRange) {
      invalid("read_files top-level line ranges require a single path.");
    }
  }
  output.files = files;
  delete output.paths;
  delete output.path;
  delete output.file;
  for (const key of [...READ_START_KEYS, ...READ_END_KEYS]) delete output[key];
  return output;
}

function normalizeWriteInput(input) {
  if (Array.isArray(input.files)) return input;
  const p = input.path ?? input.file_path ?? input.filePath ?? input.file;
  if (typeof p === "string") {
    const entry = { path: p, content: typeof input.content === "string" ? input.content : String(input.data ?? "") };
    if (input.encoding !== void 0) entry.encoding = input.encoding;
    else if (typeof input.base64 === "string" && !input.content) { entry.content = input.base64; entry.encoding = "base64"; }
    if (input.overwrite !== void 0) entry.overwrite = input.overwrite;
    return { files: [entry] };
  }
  return input;
}

function normalizeFileToolName(name) {
  if (name === "read_file") return "read_files";
  if (name === "write_file") return "write_files";
  return name;
}

function normalizeFileToolInput(toolName, input) {
  if (!isObject2(input)) return input;
  const canonicalName = normalizeFileToolName(toolName);
  if (canonicalName === "search_files") return normalizeSearchInput(input);
  if (canonicalName === "find_files") return normalizeFindFilesInput(input);
  if (canonicalName === "apply_patch") return normalizeApplyPatchInput(input);
  if (canonicalName === "read_files") return normalizeReadInput(input);
  if (canonicalName === "write_files") return normalizeWriteInput(input);
  return input;
}
export { isObject2, hasOwn, sameJsonValue, invalid, singleSearchScope, normalizeSearchInput, foldLineAliases, normalizeReadRequest, normalizeReadCollection, normalizeReadInput, normalizeFileToolName, normalizeFileToolInput, READ_START_KEYS, READ_END_KEYS };

// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/file-tool-registry.ts
import { __toESM, init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";
import { normalizeFileToolInput, normalizeFileToolName } from "./module-0035.mjs";
import { validateToolInput } from "./module-0041.mjs";
import { applyPatch, formatApplyPatchForModel } from "./module-0031.mjs";
import { findFiles, formatFindFilesForModel } from "./module-0036.mjs";
import { formatReadFilesForModel, readFiles } from "./module-0038.mjs";
import { formatReadImageForModel, readImage, resolveSafePath2 } from "./module-0039.mjs";
import { canonicalizeWorkspaceRoots as canonRootsForWrite } from "./module-0034.mjs";
import { formatSearchFilesForModel, searchFiles } from "./module-0040.mjs";
// see_now: vendored dsh-see-now core (Apache-2.0) + AllDe glue, synchronized from recovered/shared/see-now/.
import { invokeSeeNow, SEE_NOW_ACTIONS } from "./see-now/allde-see-now.mjs";
// hark-winctl: 原生桌面控制工具（取代外部 MCP Windows-MCP），底层 runtime/winctl/allde-winctl.exe
import { DESKTOP_TOOL_DEFINITIONS, isDesktopToolName, invokeDesktopTool } from "./desktop-control.mjs";


// src/file-tool-registry.ts
init_define_ALLDE_BUILD_INFO();
var import_present_fs = __toESM(require("node:fs/promises"));


// src/file-tool-registry.ts
var FILE_TOOL_SCOPE_DESCRIPTION = "Scope: open workspace folders, paths named in the current turn, global Skill directory, or local drives when Entire device is enabled (workspace-relative in open folders, absolute outside).";

var APPLY_PATCH_TOOL = {
  name: "apply_patch",
  title: "Apply Patch",
  description: [
    "Edit files in allowed roots with one Codex-style patch (`*** Begin Patch` .. `*** End Patch`; directives: `*** Add File:`, `*** Update File:` + optional `*** Move to:`, `*** Delete File:`).",
    "Read affected sections first. In `@@` hunks, prefix exact unique context with `' '`, removals with `'-'`, additions with `'+'`; missing parent dirs are created automatically and BOM/line endings are preserved.",
    "Pass `expected_versions` (`sha256:...` from `read_files`); on `STALE_FILE` or `STALE_BY_OTHER_DIALOGUE`, re-read and retry while preserving peer changes.",
    FILE_TOOL_SCOPE_DESCRIPTION
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      patch: {
        type: "string",
        minLength: 1,
        description: "Codex-style patch text (`*** Begin Patch` / `*** End Patch` with Add/Update/Delete/Move directives)."
      },
      expected_versions: {
        type: "object",
        additionalProperties: { type: "string", pattern: "^sha256:" },
        description: "Map of existing file paths to `sha256:...` versions from `read_files`."
      }
    },
    required: ["patch"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: {
      status: { type: "string", enum: ["success", "error"] },
      files: {
        type: "array",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["add", "update", "delete", "move"] },
            path: { type: "string" },
            destination_path: { type: "string" },
            old_version: { type: ["string", "null"] },
            new_version: { type: ["string", "null"] },
            additions: { type: "integer" },
            deletions: { type: "integer" }
          },
          required: ["action", "path"],
          additionalProperties: true
        }
      },
      summary: {
        type: "object",
        properties: {
          files_changed: { type: "integer" },
          additions: { type: "integer" },
          deletions: { type: "integer" }
        },
        additionalProperties: true
      },
      diff: { type: "string" },
      diff_truncated: { type: "boolean" },
      error_code: { type: "string" },
      message: { type: "string" }
    },
    required: ["status"],
    additionalProperties: true
  },
  annotations: {
    title: "Apply Patch",
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: false,
    openWorldHint: false
  }
};

var READ_FILES_TOOL = {
  name: "read_files",
  title: "Read Files",
  description: [
    "Read 1-20 UTF-8 text files in one batched call. Omit `start_line`/`end_line` for small files; use 1-based inclusive line ranges for large files (locate sections via `search_files` first; follow `next_start_line` when `truncated=true`).",
    "Pass `known_version` or `known_versions` (`sha256:...`) to return `status='unchanged'` without repeating text.",
    FILE_TOOL_SCOPE_DESCRIPTION
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      files: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        description: "Batch independent files together.",
        items: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "Workspace-relative path (preferred) or allowed external absolute path."
            },
            start_line: {
              type: "integer",
              minimum: 1,
              description: "1-based inclusive start line."
            },
            end_line: {
              type: "integer",
              minimum: 1,
              description: "1-based inclusive end line."
            },
            known_version: {
              type: "string",
              description: "Prior `sha256:...` version; returns `unchanged` if disk matches."
            }
          },
          required: ["path"],
          additionalProperties: false
        }
      },
      known_versions: {
        type: "object",
        description: "Map of paths to `sha256:...` versions; matching files return `unchanged`.",
        additionalProperties: { type: "string" }
      }
    },
    required: ["files"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: {
      files: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            status: { type: "string", enum: ["success", "unchanged", "error", "skipped"] },
            content: { type: "string" },
            start_line: { type: "integer" },
            end_line: { type: ["integer", "null"] },
            total_lines: { type: "integer" },
            truncated: { type: "boolean" },
            has_more: { type: "boolean" },
            next_start_line: { type: ["integer", "null"] },
            size_bytes: { type: "integer" },
            version: { type: "string" },
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" }
              },
              additionalProperties: true
            }
          },
          required: ["path", "status"],
          additionalProperties: true
        }
      },
      summary: {
        type: "object",
        properties: {
          requested: { type: "integer" },
          succeeded: { type: "integer" },
          failed: { type: "integer" },
          skipped: { type: "integer" },
          truncated: { type: "integer" }
        },
        required: ["requested", "succeeded", "failed"],
        additionalProperties: true
      }
    },
    required: ["files", "summary"],
    additionalProperties: true
  },
  annotations: {
    title: "Read Files",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

var READ_IMAGE_TOOL = {
  name: "read_image",
  title: "Read Image",
  description: "Read an image file (PNG/JPEG/GIF/WebP/BMP/SVG/ICO) from allowed roots and return dimensions, format, size, and base64 data URI for visual inspection.",
  inputSchema: {
    type: "object",
    properties: {
      path: {
        type: "string",
        minLength: 1,
        description: "Workspace-relative or allowed external absolute image path."
      },
      include_data_uri: {
        type: "boolean",
        description: "Include base64 data URI (default true)."
      }
    },
    required: ["path"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: {
      path: { type: "string" },
      status: { type: "string", enum: ["success", "error"] },
      format: { type: "string" },
      mime_type: { type: "string" },
      width: { type: ["integer", "null"] },
      height: { type: ["integer", "null"] },
      aspect_ratio: { type: ["string", "null"] },
      size_bytes: { type: "integer" },
      size_formatted: { type: "string" },
      data_uri: { type: "string" },
      base64: { type: "string" },
      error: {
        type: "object",
        properties: {
          code: { type: "string" },
          message: { type: "string" }
        },
        required: ["code", "message"],
        additionalProperties: true
      }
    },
    required: ["path", "status"],
    additionalProperties: true
  },
  annotations: {
    title: "Read Image",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

var FIND_FILES_TOOL = {
  name: "find_files",
  title: "Find Files",
  description: "Find files (never directories) by glob patterns inside allowed roots; does not search file contents (use `search_files` for text). Batch multiple globs in `patterns`; basename globs like `'*.ts'` match recursively. Case-insensitive, skips ignored/hidden paths, sorted newest-first by default (max 100 default, 500 cap).",
  inputSchema: {
    type: "object",
    properties: {
      patterns: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: { type: "string", minLength: 1 },
        description: "Glob patterns to match in one call, e.g. `['**/*.ts', '**/package.json']`."
      },
      path: {
        type: "string",
        description: "Directory scope (default `'.'` in open workspace, or allowed external absolute path)."
      },
      exclude: {
        type: "array",
        maxItems: 50,
        items: { type: "string", minLength: 1 },
        description: "Glob patterns to exclude relative to `path`."
      },
      case_sensitive: {
        type: "boolean",
        description: "Case-sensitive glob matching (default false)."
      },
      no_ignore: {
        type: "boolean",
        description: "Bypass `.gitignore` and generated-dir excludes (default false)."
      },
      include_hidden: {
        type: "boolean",
        description: "Include dot-prefixed files/dirs (default false)."
      },
      max_results: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Max returned paths (default 100, max 500)."
      },
      sort: {
        type: "string",
        enum: ["modified_desc", "path_asc"],
        description: "Sort order: `modified_desc` (default) or `path_asc`."
      }
    },
    required: ["patterns"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: {
      patterns: { type: "array", items: { type: "string" } },
      scope: { type: "string" },
      engine: { type: "string", enum: ["ripgrep", "node"] },
      sort: { type: "string", enum: ["modified_desc", "path_asc"] },
      files: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            size_bytes: { type: "integer" },
            modified_ms: { type: "number" }
          },
          required: ["path"],
          additionalProperties: true
        }
      },
      summary: {
        type: "object",
        properties: {
          candidate_paths: { type: "integer" },
          returned_files: { type: "integer" },
          truncated: { type: "boolean" },
          truncation_reasons: { type: "array", items: { type: "string" } }
        },
        additionalProperties: true
      }
    },
    required: ["patterns", "scope", "files", "summary"],
    additionalProperties: true
  },
  annotations: {
    title: "Find Files",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

var SEARCH_FILES_TOOL = {
  name: "search_files",
  title: "Search Files",
  description: "Search UTF-8 file contents inside allowed roots and return path/line/snippet matches to locate code before `read_files`. Literal match by default (`is_regex=true` for regex); smart-case when `case_sensitive` is omitted; skips ignored/hidden paths by default. Narrow `path`/`include` if `truncated=true`.",
  inputSchema: {
    type: "object",
    properties: {
      pattern: {
        type: "string",
        minLength: 1,
        description: "Literal text (default) or regex pattern."
      },
      path: {
        type: "string",
        description: "File or directory scope (default `'.'`, or allowed external absolute path)."
      },
      is_regex: {
        type: "boolean",
        description: "Treat `pattern` as regex (default false)."
      },
      case_sensitive: {
        type: "boolean",
        description: "true=sensitive, false=insensitive, omitted=smart-case."
      },
      include: {
        type: "array",
        items: { type: "string", minLength: 1 },
        description: "Include globs relative to `path`, e.g. `['**/*.ts']`."
      },
      exclude: {
        type: "array",
        items: { type: "string", minLength: 1 },
        description: "Exclude globs relative to `path`."
      },
      context_lines: {
        type: "integer",
        minimum: 0,
        maximum: 20,
        description: "Context lines around each match (default 1, max 20)."
      },
      max_results: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Max total matches (default 100, max 500)."
      },
      max_matches_per_file: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description: "Max matches per file (default 20, max 100)."
      },
      no_ignore: {
        type: "boolean",
        description: "Bypass `.gitignore`/generated excludes (default false)."
      },
      include_hidden: {
        type: "boolean",
        description: "Include dot-prefixed paths (default false)."
      }
    },
    required: ["pattern"],
    additionalProperties: false
  },
  outputSchema: {
    type: "object",
    properties: {
      pattern: { type: "string" },
      mode: { type: "string", enum: ["literal", "regex"] },
      case_mode: { type: "string", enum: ["sensitive", "insensitive", "smart"] },
      scope: { type: "string" },
      engine: { type: "string", enum: ["ripgrep", "node"] },
      matches: {
        type: "array",
        items: {
          type: "object",
          properties: {
            path: { type: "string" },
            line: { type: "integer" },
            column: { type: "integer" },
            text: { type: "string" },
            before: { type: "array", items: { type: "object", additionalProperties: true } },
            after: { type: "array", items: { type: "object", additionalProperties: true } }
          },
          required: ["path", "line", "column", "text"],
          additionalProperties: true
        }
      },
      summary: {
        type: "object",
        properties: {
          returned_matches: { type: "integer" },
          files_with_matches: { type: "integer" },
          truncated: { type: "boolean" }
        },
        additionalProperties: true
      }
    },
    required: ["pattern", "matches", "summary"],
    additionalProperties: true
  },
  annotations: {
    title: "Search Files",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

var SEE_NOW_TOOL = {
  name: "see_now",
  title: "See Now",
  description: "Watch continuous live screen activity, camera feeds, or local video files (`source='file'`) via change-scored frame sheets (`watch` / `peek` / `start` / `stop` / `status` / `region` / `help`; `listen=true` transcribes video audio). Prefer `desktop_see` for instant Windows screenshots/Set-of-Mark grounding and `read_image` for static image files. Requires `ffmpeg`.",
  inputSchema: {
    type: "object",
    properties: {
      action: { type: "string", enum: [...SEE_NOW_ACTIONS], description: "watch (default), peek, start, stop, status, region or help." },
      source: { type: "string", enum: ["screen", "file", "camera"], description: "What to look at. Defaults to screen." },
      path: { type: "string", minLength: 1, description: "Video file for source=file, inside allowed roots." },
      seek: { type: "number", minimum: 0, description: "Start offset in seconds for source=file." },
      seconds: { type: "number", minimum: 0, maximum: 1800, description: "watch window: screen 1-60 s (default 8); file 1-1800 s of video (default 120); with a running background capture, how long to wait for a new sheet." },
      quality: { type: "string", enum: ["low", "standard", "high"], description: "Frame size: low 798x450 (default), standard 1050x600, high 1260x720." },
      region: { type: "string", minLength: 1, description: "For action=region: \"x,y,w,h\" (physical screen pixels) or \"off\"." },
      device: { type: "string", minLength: 1, description: "Camera device name for source=camera." },
      listen: { type: "boolean", description: "For watch with source=file: also transcribe the audio of that segment through the user-configured ASR service." },
      max_sheets: { type: "integer", minimum: 1, maximum: 4, description: "Maximum sheets returned by watch (default 4)." }
    },
    additionalProperties: false
  },
  annotations: {
    title: "See Now",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true
  }
};


var PRESENT_FILES_TOOL = {
  name: "present_files",
  title: "Present Files",
  description: "Single default display path for final deliverable files (standalone HTML/SVG pages, animations, games, interactive demos, reports, plans, docs, images, archives), rendering interactive preview/artifact cards beneath your reply. Call once near turn end with entry deliverable(s) only—never intermediate or ordinary edited repo source files; refer to presented files briefly by basename instead of repeating full HTML source, empty code fences, or duplicate local file links.",
  inputSchema: {
    type: "object",
    properties: {
      files: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            path: { type: "string", minLength: 1, description: "Existing file path inside allowed roots. Workspace-relative or absolute." },
            title: { type: "string", minLength: 1, description: "Optional short label for the card." }
          },
          required: ["path"],
          additionalProperties: false
        },
        description: "Final deliverable files, most important first."
      }
    },
    required: ["files"],
    additionalProperties: false
  },
  annotations: {
    title: "Present Files",
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

function parsePresentFilesInput(value) {
  const row = asObjectRow(value);
  if (!Array.isArray(row.files) || row.files.length === 0) throw new Error("INVALID_ARGUMENT: files must be a non-empty array.");
  return {
    files: row.files.map((item, index) => {
      if (!item || typeof item !== "object" || typeof item.path !== "string" || item.path.trim().length === 0) {
        throw new Error(`INVALID_ARGUMENT: files[${index}].path must be a non-empty string.`);
      }
      return { path: item.path.trim(), title: typeof item.title === "string" && item.title.trim() ? item.title.trim() : void 0 };
    })
  };
}

async function presentFiles(input, context) {
  const presented = [];
  const failures = [];
  const seen = new Set();
  for (const file of input.files) {
    try {
      const absolute = await resolveSafePath2(file.path, context.workspaceRoots);
      const info = await import_present_fs.stat(absolute);
      if (!info.isFile()) throw Object.assign(new Error("Not a regular file (folders cannot be presented)."), { code: "NOT_A_FILE" });
      const key = absolute.replace(/\\/g, "/").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      presented.push({ path: absolute, title: file.title, size_bytes: info.size });
    } catch (error2) {
      const code = typeof error2?.code === "string" && error2.code ? (error2.code === "ENOENT" ? "FILE_NOT_FOUND" : error2.code) : "UNEXPECTED";
      failures.push({ path: file.path, error_code: code, message: error2 instanceof Error ? error2.message : String(error2 ?? "") });
    }
  }
  return { status: presented.length ? "success" : "error", presented, failures };
}

function formatPresentFilesForModel(result) {
  const lines = ["=== PRESENT_FILES BEGIN ===", `status: ${result.status}`, `presented: ${result.presented.length}`, `failed: ${result.failures.length}`];
  for (const item of result.presented) {
    lines.push("--- FILE ---", `path: ${JSON.stringify(item.path)}`);
    if (item.title) lines.push(`title: ${JSON.stringify(item.title)}`);
    lines.push(`size_bytes: ${item.size_bytes}`);
  }
  for (const item of result.failures) {
    lines.push("--- FAILED ---", `path: ${JSON.stringify(item.path)}`, `error_code: ${item.error_code}`, `message: ${String(item.message).replace(/[\r\n]+/g, " ")}`);
  }
  lines.push(result.presented.length ? "NOTE: these files are now shown to the user as interactive artifact/preview cards; refer to them briefly by name without repeating full paths, raw HTML source, or duplicate file links." : "NOTE: nothing was presented; fix the paths (they must be existing files inside allowed roots) and retry.");
  lines.push("=== PRESENT_FILES END ===");
  return lines.join("\n");
}


var WRITE_FILES_TOOL = {
  name: "write_files",
  title: "Write Files",
  description: "Atomically create or overwrite 1-32 UTF-8 (`encoding='utf8'`) or binary (`encoding='base64'`, raw base64 or data URI) files inside allowed roots, creating parent directories automatically without shell commands.",
  inputSchema: {
    type: "object",
    properties: {
      files: {
        type: "array",
        minItems: 1,
        maxItems: 32,
        items: {
          type: "object",
          properties: {
            path: { type: "string", minLength: 1, description: "Target file path inside allowed roots (workspace-relative or absolute)." },
            content: { type: "string", description: "UTF-8 text content, or base64 / data-URI payload when encoding='base64'." },
            encoding: { type: "string", enum: ["utf8", "base64"], description: "Content encoding: 'utf8' (default) or 'base64' for binary files." },
            overwrite: { type: "boolean", description: "Whether to overwrite if the file already exists (default true)." }
          },
          required: ["path", "content"],
          additionalProperties: false
        }
      }
    },
    required: ["files"],
    additionalProperties: false
  },
  annotations: {
    title: "Write Files",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false
  }
};

function parseWriteFilesInput(value) {
  const row = asObjectRow(value);
  if (!Array.isArray(row.files) || row.files.length === 0) {
    throw new Error("INVALID_ARGUMENT: write_files.files must be a non-empty array.");
  }
  if (row.files.length > 32) {
    throw new Error("INVALID_ARGUMENT: write_files accepts at most 32 files per call.");
  }
  return {
    files: row.files.map((item, idx) => {
      if (!item || typeof item !== "object") throw new Error(`INVALID_ARGUMENT: files[${idx}] must be an object.`);
      if (typeof item.path !== "string" || !item.path.trim()) throw new Error(`INVALID_ARGUMENT: files[${idx}].path must be a non-empty string.`);
      if (typeof item.content !== "string") throw new Error(`INVALID_ARGUMENT: files[${idx}].content must be a string.`);
      const enc = item.encoding === void 0 ? "utf8" : item.encoding;
      if (enc !== "utf8" && enc !== "base64") throw new Error(`INVALID_ARGUMENT: files[${idx}].encoding must be 'utf8' or 'base64'.`);
      if (item.overwrite !== void 0 && typeof item.overwrite !== "boolean") throw new Error(`INVALID_ARGUMENT: files[${idx}].overwrite must be a boolean.`);
      return { path: item.path.trim(), content: item.content, encoding: enc, overwrite: item.overwrite !== false };
    })
  };
}

async function resolveSafeWriteTarget(requestedPath, workspaceRoots, canonRootsFn) {
  const fsp = await import("node:fs/promises");
  const pathMod = await import("node:path");
  const canonicalRoots = await canonRootsFn(
    workspaceRoots,
    (msg) => Object.assign(new Error(msg), { code: "PATH_OUTSIDE_WORKSPACE" })
  );
  if (!canonicalRoots.length) {
    throw Object.assign(new Error("No allowed workspace roots are active."), { code: "PATH_OUTSIDE_WORKSPACE" });
  }
  const isInside = (root, target) => {
    const rel = pathMod.relative(root, target);
    return rel === "" || (!rel.startsWith(".." + pathMod.sep) && rel !== ".." && !pathMod.isAbsolute(rel));
  };
  const candidate = pathMod.isAbsolute(requestedPath)
    ? pathMod.resolve(requestedPath)
    : pathMod.resolve(canonicalRoots[0], requestedPath);

  // Walk upward to deepest existing ancestor and verify realpath stays inside canonicalRoots
  let probe = candidate;
  const tailSegs = [];
  while (true) {
    try {
      const realBase = await fsp.realpath(probe);
      const rebuilt = tailSegs.length ? pathMod.join(realBase, ...tailSegs.reverse()) : realBase;
      if (!canonicalRoots.some((r) => isInside(r, realBase) && isInside(r, rebuilt))) {
        throw Object.assign(new Error("Target path resolves outside allowed workspace roots."), { code: "PATH_OUTSIDE_WORKSPACE" });
      }
      return rebuilt;
    } catch (err) {
      if (err && (err.code === "ENOENT" || err.code === "ENOTDIR")) {
        const parent = pathMod.dirname(probe);
        if (parent === probe) break;
        tailSegs.push(pathMod.basename(probe));
        probe = parent;
        continue;
      }
      throw err;
    }
  }
  throw Object.assign(new Error("Target path resolves outside allowed workspace roots."), { code: "PATH_OUTSIDE_WORKSPACE" });
}

function ocCountLineDiff(oldText, newText) {
  const splitLines = (s) => {
    const t = String(s ?? "");
    if (!t) return [];
    const lines = t.split(/\r?\n/);
    if (lines.length && lines[lines.length - 1] === "") lines.pop();
    return lines;
  };
  const a = splitLines(oldText);
  const b = splitLines(newText);
  if (!a.length) return { additions: b.length, deletions: 0 };
  if (!b.length) return { additions: 0, deletions: a.length };
  let start = 0;
  const minLen = Math.min(a.length, b.length);
  while (start < minLen && a[start] === b[start]) start += 1;
  let endA = a.length - 1;
  let endB = b.length - 1;
  while (endA >= start && endB >= start && a[endA] === b[endB]) {
    endA -= 1;
    endB -= 1;
  }
  const midA = a.slice(start, endA + 1);
  const midB = b.slice(start, endB + 1);
  if (!midA.length && !midB.length) return { additions: 0, deletions: 0 };
  const freq = /* @__PURE__ */ new Map();
  for (const line of midA) freq.set(line, (freq.get(line) ?? 0) + 1);
  let common = 0;
  for (const line of midB) {
    const n = freq.get(line) ?? 0;
    if (n > 0) {
      common += 1;
      freq.set(line, n - 1);
    }
  }
  return { additions: Math.max(0, midB.length - common), deletions: Math.max(0, midA.length - common) };
}

async function executeWriteFiles(input, context, canonRootsFn) {
  const fsp = await import("node:fs/promises");
  const pathMod = await import("node:path");
  const cryptoMod = await import("node:crypto");
  const written = [];
  const failures = [];
  for (const item of input.files) {
    try {
      const target = await resolveSafeWriteTarget(item.path, context.workspaceRoots, canonRootsFn);
      let existed = false;
      let oldText = "";
      let oldTextOk = true;
      try {
        const st = await fsp.lstat(target);
        if (st.isDirectory()) throw Object.assign(new Error("Target is an existing directory."), { code: "IS_A_DIRECTORY" });
        if (st.isSymbolicLink()) throw Object.assign(new Error("Refusing to overwrite symbolic link."), { code: "SYMLINK_BLOCKED" });
        existed = true;
        if (item.encoding !== "base64" && st.size <= 4 * 1024 * 1024) {
          try { oldText = await fsp.readFile(target, "utf8"); } catch { oldTextOk = false; }
        } else if (item.encoding !== "base64") {
          oldTextOk = false;
        }
      } catch (e) {
        if (!e || e.code !== "ENOENT") throw e;
      }
      if (existed && !item.overwrite) {
        throw Object.assign(new Error("File already exists and overwrite=false."), { code: "FILE_EXISTS" });
      }
      let buf;
      if (item.encoding === "base64") {
        const rawB64 = item.content.replace(/^data:[^;,]+;base64,/i, "").replace(/\s+/g, "");
        buf = Buffer.from(rawB64, "base64");
      } else {
        buf = Buffer.from(item.content, "utf8");
      }
      if (buf.byteLength > 64 * 1024 * 1024) {
        throw Object.assign(new Error("Single file exceeds 64 MB safety limit."), { code: "FILE_TOO_LARGE" });
      }
      await fsp.mkdir(pathMod.dirname(target), { recursive: true });
      const tmp = `${target}.ocw.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 7)}.tmp`;
      await fsp.writeFile(tmp, buf);
      try {
        await fsp.rename(tmp, target);
      } catch {
        await fsp.copyFile(tmp, target);
        try { await fsp.unlink(tmp); } catch {}
      }
      const sha256 = "sha256:" + cryptoMod.createHash("sha256").update(buf).digest("hex");
      const diffCounts = item.encoding !== "base64" && oldTextOk ? ocCountLineDiff(existed ? oldText : "", item.content) : null;
      written.push({
        path: target,
        status: existed ? "updated" : "created",
        bytes_written: buf.byteLength,
        ...(diffCounts ? { additions: diffCounts.additions, deletions: diffCounts.deletions } : {}),
        version: sha256
      });
    } catch (err) {
      const code = typeof err?.code === "string" && err.code ? err.code : "IO_ERROR";
      failures.push({ path: item.path, error_code: code, message: err instanceof Error ? err.message : String(err ?? "") });
    }
  }
  return { status: written.length > 0 && failures.length === 0 ? "success" : (written.length > 0 ? "partial" : "error"), written, failures };
}

function formatWriteFilesForModel(result) {
  const lines = ["=== WRITE_FILES BEGIN ===", `status: ${result.status}`, `written: ${result.written.length}`, `failed: ${result.failures.length}`];
  for (const w of result.written) {
    lines.push(
      "--- FILE ---",
      `path: ${JSON.stringify(w.path)}`,
      `action: ${w.status}`,
      `bytes_written: ${w.bytes_written}`,
      ...(Number.isSafeInteger(w.additions) ? [`additions: ${w.additions}`] : []),
      ...(Number.isSafeInteger(w.deletions) ? [`deletions: ${w.deletions}`] : []),
      `version: ${w.version}`
    );
  }
  for (const f of result.failures) {
    lines.push("--- FAILED ---", `path: ${JSON.stringify(f.path)}`, `error_code: ${f.error_code}`, `message: ${String(f.message).replace(/[\r\n]+/g, " ")}`);
  }
  lines.push("=== WRITE_FILES END ===");
  return lines.join("\n");
}

var FILE_TOOL_DEFINITIONS = [
  APPLY_PATCH_TOOL,
  WRITE_FILES_TOOL,
  FIND_FILES_TOOL,
  READ_FILES_TOOL,
  READ_IMAGE_TOOL,
  SEARCH_FILES_TOOL,
  SEE_NOW_TOOL,
  PRESENT_FILES_TOOL,
  // hark-winctl: 桌面控制工具只在 Windows 上提供
  ...(process.platform === "win32" ? DESKTOP_TOOL_DEFINITIONS : [])
];

var FILE_TOOL_NAMES = FILE_TOOL_DEFINITIONS.map((tool) => tool.name);

function asObjectRow(value) {
  if (!value || typeof value !== "object") {
    throw new Error("INVALID_ARGUMENT: expected an object.");
  }
  return value;
}

function assertOptionalNonEmptyString(row, key) {
  const candidate = row[key];
  if (candidate !== void 0 && (typeof candidate !== "string" || candidate.length === 0)) {
    throw new Error(`INVALID_ARGUMENT: ${key} must be a non-empty string when provided.`);
  }
}

function assertOptionalBooleans(row, keys) {
  for (const key of keys) {
    if (row[key] !== void 0 && typeof row[key] !== "boolean") {
      throw new Error(`INVALID_ARGUMENT: ${key} must be a boolean when provided.`);
    }
  }
}

function assertOptionalIntegers(row, keys) {
  for (const key of keys) {
    if (row[key] !== void 0 && !Number.isInteger(row[key])) {
      throw new Error(`INVALID_ARGUMENT: ${key} must be an integer when provided.`);
    }
  }
}

function assertOptionalStringArrays(row, keys) {
  for (const key of keys) {
    const candidate = row[key];
    if (candidate !== void 0 && (!Array.isArray(candidate) || candidate.some((item) => typeof item !== "string" || item.length === 0))) {
      throw new Error(`INVALID_ARGUMENT: ${key} must be an array of non-empty strings when provided.`);
    }
  }
}

function parseApplyPatchInput(value) {
  const row = asObjectRow(value);
  if (typeof row.patch !== "string" || row.patch.length === 0) {
    throw new Error("INVALID_ARGUMENT: patch must be a non-empty string.");
  }
  if (row.expected_versions !== void 0) {
    if (!row.expected_versions || typeof row.expected_versions !== "object" || Array.isArray(row.expected_versions)) {
      throw new Error("INVALID_ARGUMENT: expected_versions must be an object mapping paths to sha256 versions.");
    }
    for (const [filePath, version2] of Object.entries(row.expected_versions)) {
      if (!filePath || typeof version2 !== "string" || !version2.startsWith("sha256:")) {
        throw new Error("INVALID_ARGUMENT: expected_versions entries must map non-empty paths to sha256:... strings.");
      }
    }
  }
  return {
    patch: row.patch,
    expected_versions: row.expected_versions
  };
}

function parseReadFilesInput(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.files)) {
    throw new Error("INVALID_ARGUMENT: expected an object with a files array.");
  }
  const files = value.files;
  if (files.length === 0) throw new Error("INVALID_ARGUMENT: files must not be empty.");
  return {
    files: files.map((item, index) => {
      if (!item || typeof item !== "object") {
        throw new Error(`INVALID_ARGUMENT: files[${index}] must be an object.`);
      }
      const row = item;
      if (typeof row.path !== "string" || row.path.length === 0) {
        throw new Error(`INVALID_ARGUMENT: files[${index}].path must be a non-empty string.`);
      }
      if (row.start_line !== void 0 && (!Number.isInteger(row.start_line) || row.start_line < 1)) {
        throw new Error(`INVALID_ARGUMENT: files[${index}].start_line must be an integer >= 1.`);
      }
      if (row.end_line !== void 0 && (!Number.isInteger(row.end_line) || row.end_line < 1)) {
        throw new Error(`INVALID_ARGUMENT: files[${index}].end_line must be an integer >= 1.`);
      }
      return {
        path: row.path,
        start_line: row.start_line,
        end_line: row.end_line
      };
    })
  };
}

function parseReadImageInput(value) {
  const row = asObjectRow(value);
  if (typeof row.path !== "string" || row.path.length === 0) {
    throw new Error("INVALID_ARGUMENT: path must be a non-empty string.");
  }
  assertOptionalBooleans(row, ["include_data_uri"]);
  return {
    path: row.path,
    include_data_uri: row.include_data_uri
  };
}

function parseFindFilesInput(value) {
  const row = asObjectRow(value);
  if (!Array.isArray(row.patterns) || row.patterns.length === 0 || row.patterns.some((item) => typeof item !== "string" || item.length === 0)) {
    throw new Error("INVALID_ARGUMENT: patterns must be a non-empty array of non-empty strings.");
  }
  assertOptionalNonEmptyString(row, "path");
  if (row.exclude !== void 0 && (!Array.isArray(row.exclude) || row.exclude.some((item) => typeof item !== "string" || item.length === 0))) {
    throw new Error("INVALID_ARGUMENT: exclude must be an array of non-empty strings when provided.");
  }
  assertOptionalBooleans(row, ["case_sensitive", "no_ignore", "include_hidden"]);
  assertOptionalIntegers(row, ["max_results"]);
  if (row.sort !== void 0 && row.sort !== "modified_desc" && row.sort !== "path_asc") {
    throw new Error("INVALID_ARGUMENT: sort must be 'modified_desc' or 'path_asc'.");
  }
  return {
    patterns: row.patterns,
    path: row.path,
    exclude: row.exclude,
    case_sensitive: row.case_sensitive,
    no_ignore: row.no_ignore,
    include_hidden: row.include_hidden,
    max_results: row.max_results,
    sort: row.sort
  };
}

function parseSearchFilesInput(value) {
  const row = asObjectRow(value);
  if (typeof row.pattern !== "string" || row.pattern.length === 0) {
    throw new Error("INVALID_ARGUMENT: pattern must be a non-empty string.");
  }
  assertOptionalNonEmptyString(row, "path");
  assertOptionalBooleans(row, ["is_regex", "case_sensitive", "no_ignore", "include_hidden"]);
  assertOptionalStringArrays(row, ["include", "exclude"]);
  assertOptionalIntegers(row, ["context_lines", "max_results", "max_matches_per_file"]);
  return {
    pattern: row.pattern,
    path: row.path,
    is_regex: row.is_regex,
    case_sensitive: row.case_sensitive,
    include: row.include,
    exclude: row.exclude,
    context_lines: row.context_lines,
    max_results: row.max_results,
    max_matches_per_file: row.max_matches_per_file,
    no_ignore: row.no_ignore,
    include_hidden: row.include_hidden
  };
}

function isFileToolName(name) {
  return FILE_TOOL_NAMES.includes(name);
}

var FILE_TOOL_ERROR_TAGS = {
  apply_patch: "APPLY_PATCH",
  find_files: "FIND_FILES",
  read_files: "READ_FILES",
  read_image: "READ_IMAGE",
  search_files: "SEARCH_FILES",
  see_now: "SEE_NOW",
  present_files: "PRESENT_FILES",
  // hark-winctl
  ...Object.fromEntries(DESKTOP_TOOL_DEFINITIONS.map((tool) => [tool.name, "DESKTOP"]))
};

function resolveFileToolErrorCode(error2, message2) {
  const className = error2?.constructor?.name ?? "";
  if (/(?:FindFiles|SearchTool|ReadTool|ReadImageTool|PatchTool|SeeNowTool)Error$/.test(className)) {
    const code = error2.code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  if (message2.startsWith("INVALID_ARGUMENT:")) return "INVALID_ARGUMENT";
  return "UNEXPECTED";
}

function buildFileToolErrorResult(name, error2) {
  const message2 = error2 instanceof Error ? error2.message : String(error2 ?? "");
  const code = resolveFileToolErrorCode(error2, message2);
  const at = error2?.at;
  const tag = FILE_TOOL_ERROR_TAGS[normalizeFileToolName(name)] ?? "FILE_TOOL";
  const structuredContent = {
    status: "error",
    error_code: code,
    message: message2,
    ...at ? { invalid_glob_source: at } : {}
  };
  const lines = [
    `=== ${tag} BEGIN ===`,
    "status: error",
    `error_code: ${code}`,
    `message: ${message2.replace(/[\r\n]+/g, " ")}`,
    ...at ? [`invalid_glob_source: ${JSON.stringify(at)}`] : [],
    "NOTE: nothing was read or written; correct the reported field before retrying.",
    `=== ${tag} END ===`
  ];
  return { text: lines.join("\n"), structuredContent, isError: true };
}

async function invokeFileTool(name, args, context) {
  try {
    const { workspaceRoots } = context;
    return await dispatchFileTool(name, args, {
      ...context,
      workspaceRoots: typeof workspaceRoots === "function" ? workspaceRoots() : workspaceRoots
    });
  } catch (error2) {
    return buildFileToolErrorResult(name, error2);
  }
}

async function dispatchFileTool(name, args, context) {
  const canonicalName = normalizeFileToolName(name);
  const normalizedArgs = normalizeFileToolInput(canonicalName, args);
  const definition = FILE_TOOL_DEFINITIONS.find((tool) => tool.name === canonicalName);
  if (!definition) throw new Error(`Unknown file tool: ${name}`);
  validateToolInput(definition.name, definition.inputSchema, normalizedArgs);
  if (canonicalName === APPLY_PATCH_TOOL.name) {
    const result = await applyPatch(parseApplyPatchInput(normalizedArgs), {
      workspaceRoots: context.workspaceRoots,
      signal: context.signal
    });
    return { text: formatApplyPatchForModel(result), structuredContent: result };
  }
  if (canonicalName === FIND_FILES_TOOL.name) {
    const result = await findFiles(parseFindFilesInput(normalizedArgs), {
      workspaceRoots: context.workspaceRoots,
      signal: context.signal
    });
    return { text: formatFindFilesForModel(result), structuredContent: result };
  }
  if (canonicalName === READ_FILES_TOOL.name) {
    const result = await readFiles(parseReadFilesInput(normalizedArgs), {
      workspaceRoots: context.workspaceRoots,
      signal: context.signal
    });
    return {
      text: formatReadFilesForModel(result),
      structuredContent: result,
      isError: result.summary.succeeded === 0 && result.summary.failed > 0 || void 0
    };
  }
  if (canonicalName === READ_IMAGE_TOOL.name) {
    const result = await readImage(parseReadImageInput(normalizedArgs), {
      workspaceRoots: context.workspaceRoots,
      signal: context.signal
    });
    const text2 = formatReadImageForModel(result);
    const content = [{ type: "text", text: text2 }];
    if (result.status === "error") {
      return { text: text2, structuredContent: result, content, isError: true };
    }
    const { base64: base642, ...metadata } = result;
    if (!base642) throw new Error("read_image returned success without image data.");
    content.push({ type: "image", data: base642, mimeType: result.mime_type });
    return { text: text2, structuredContent: metadata, content };
  }
  if (canonicalName === SEARCH_FILES_TOOL.name) {
    const result = await searchFiles(parseSearchFilesInput(normalizedArgs), {
      workspaceRoots: context.workspaceRoots,
      signal: context.signal
    });
    return { text: formatSearchFilesForModel(result), structuredContent: result };
  }
  if (canonicalName === WRITE_FILES_TOOL.name) {
    const result = await executeWriteFiles(parseWriteFilesInput(normalizedArgs), context, canonRootsForWrite);
    return { text: formatWriteFilesForModel(result), structuredContent: result, isError: result.status === "error" || void 0 };
  }
  if (canonicalName === PRESENT_FILES_TOOL.name) {
    const result = await presentFiles(parsePresentFilesInput(normalizedArgs), { workspaceRoots: context.workspaceRoots });
    return { text: formatPresentFilesForModel(result), structuredContent: result, isError: result.status === "error" || void 0 };
  }
  if (canonicalName === SEE_NOW_TOOL.name) {
    // Screen / screenshot / video viewing. Video file paths are confined to the same roots as read_image.
    return await invokeSeeNow(normalizedArgs, {
      signal: context.signal,
      resolvePath: (requested) => resolveSafePath2(requested, context.workspaceRoots)
    });
  }
  if (isDesktopToolName(canonicalName)) {
    // hark-winctl: 桌面控制交给常驻助手进程；参数已按 inputSchema 校验
    return await invokeDesktopTool(canonicalName, normalizedArgs, { signal: context.signal });
  }
  throw new Error(`Unknown file tool: ${name}`);
}
export { asObjectRow, assertOptionalNonEmptyString, assertOptionalBooleans, assertOptionalIntegers, assertOptionalStringArrays, parseApplyPatchInput, parseReadFilesInput, parseReadImageInput, parseFindFilesInput, parseSearchFilesInput, isFileToolName, resolveFileToolErrorCode, buildFileToolErrorResult, invokeFileTool, dispatchFileTool, APPLY_PATCH_TOOL, READ_FILES_TOOL, READ_IMAGE_TOOL, FIND_FILES_TOOL, SEARCH_FILES_TOOL, PRESENT_FILES_TOOL, WRITE_FILES_TOOL, FILE_TOOL_DEFINITIONS, FILE_TOOL_NAMES, FILE_TOOL_ERROR_TAGS };

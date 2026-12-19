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
var FILE_TOOL_SCOPE_DESCRIPTION = "Allowed roots include the open workspace folders. Native Chat temporarily adds directories named in the current user turn; naming a file adds its parent directory. Bridge also includes the global Skill directory reported by list_skills; when the local user enables Entire device, file tools can directly access local filesystem paths subject to OS permissions and path validation. Use absolute paths for external targets. Project files mode requires adding an external folder to the workspace or enabling Entire device locally; do not bypass denied scope.";

var APPLY_PATCH_TOOL = {
  name: "apply_patch",
  title: "Apply Patch",
  description: [
    "Edit files in allowed workspace roots with one Codex-style patch. Keep changes modular and read the affected sections first, including in large files.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Start/end with '*** Begin Patch'/'*** End Patch'. Directives: '*** Add File:', '*** Update File:' (optionally followed by '*** Move to:'), and '*** Delete File:'. In @@ hunks, prefix context with a space, removals with '-', additions with '+'. Context must match exactly and uniquely.",
    "Add File and Move to automatically create missing parent directories inside allowed roots. No preliminary mkdir or placeholder file is needed. For a requested empty directory use run_command, within the authorized scope.",
    "Pass expected_versions from read_files. On STALE_FILE or ambiguous context, re-read; after an uncertain response, inspect before retrying. Check error codes rather than assuming the tool lacks a capability.",
    "The runtime validates paths/versions/permissions before writing, locks overlapping paths and stages file images. It preserves existing BOM/line endings. Failed writes roll back; cleanup removes only newly created, unchanged, empty directories. Validated operations require no additional interactive approval.",
    "Returns the actual applied unified diff. Commits are rollback-capable, not filesystem-wide atomic. Outside paths, unsafe symlinks and permission denials remain blocked."
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      patch: {
        type: "string",
        minLength: 1,
        description: "Codex-style patch text using *** Begin Patch / *** End Patch and Add/Update/Delete/Move directives."
      },
      expected_versions: {
        type: "object",
        additionalProperties: { type: "string", pattern: "^sha256:" },
        description: "Optional map from existing file paths to sha256:... versions previously returned by read_files. Strongly recommended whenever those versions are available."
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
    "Read one or more UTF-8 text files from the allowed roots on this AllDe host.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Batch independent files together in one call.",
    "For small files, omit start_line/end_line to read the complete file.",
    "For large files, results may be truncated and include next_start_line.",
    "For large-file work, prefer search_files and explicit line ranges so you read only the sections that matter before expanding scope.",
    "A satisfied explicit range can still report has_more=true when the file continues afterward.",
    "Use 1-based inclusive start_line/end_line for targeted reads.",
    "Successful result paths are normalized to workspace-relative paths even when the request used an absolute in-workspace path.",
    "Files at or above the very-large-file threshold require an explicit range. Smaller files may still be automatically truncated by per-file line/byte/token budgets; prefer search_files before targeted reads when location is unknown.",
    "Pass known_version (per file) or known_versions (path -> sha256:... map) to skip returning unchanged file contents and save context tokens."
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      files: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        description: "Files to read. Independent files should be requested together.",
        items: {
          type: "object",
          properties: {
            path: {
              type: "string",
              description: "File path inside allowed roots on this AllDe host. Workspace-relative is preferred for opened projects; use an absolute path for an allowed external target."
            },
            start_line: {
              type: "integer",
              minimum: 1,
              description: "Optional 1-based inclusive first line."
            },
            end_line: {
              type: "integer",
              minimum: 1,
              description: "Optional 1-based inclusive last line."
            },
            known_version: {
              type: "string",
              description: "Optional sha256:... version from an earlier read. When the file on disk matches, status='unchanged' is returned without repeating the file text."
            }
          },
          required: ["path"],
          additionalProperties: false
        }
      },
      known_versions: {
        type: "object",
        description: "Optional map from file paths to sha256:... versions; matching files return status='unchanged' without file text.",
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
  description: [
    "Read an image file from the allowed roots on this AllDe host and inspect its visual metadata and content.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Supported image formats include PNG, JPEG, GIF, WebP, BMP, SVG, and ICO.",
    "Returns image dimensions (width, height), aspect ratio, format, MIME type, file size, and base64 data URI.",
    "Use this to inspect UI mockups, icons, screenshots, diagrams, and visual assets before implementing or verifying designs."
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      path: {
        type: "string",
        minLength: 1,
        description: "Image path inside allowed roots on this AllDe host. Workspace-relative is preferred for opened projects; use an absolute path for an allowed external target."
      },
      include_data_uri: {
        type: "boolean",
        description: "Whether to include the base64 data URI in the response. Defaults to true."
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
  description: [
    "Find files by path/name glob patterns inside the current workspace; this does not search file contents.",
    "Use find_files for glob-based filename and path discovery inside the workspace. It does not perform typo-tolerant fuzzy matching. If no files match, try broader glob patterns. Use search_files to search file contents.",
    "Batch independent file patterns together in the patterns array instead of making separate calls.",
    "Patterns are evaluated relative to path, which defaults to the current local workspace root opened in AllDe. Basename-only patterns such as '*.ts' match recursively within that scope. Results are files only, never directories.",
    "Returned file paths and the reported scope are normalized to workspace-relative paths even when path was supplied as an absolute in-workspace directory.",
    "By default matching is case-insensitive, ignored/common generated directories and hidden paths are skipped, and results are sorted by modification time newest first.",
    "Use exclude for additional path globs, include_hidden/no_ignore only when those files are intentionally needed, and sort='path_asc' when deterministic path order matters.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Results are hard-bounded: at most 5000 candidate paths are collected internally before sorting, and by default only 100 paths are returned (hard maximum 500). If truncated=true, narrow path/patterns before increasing max_results."
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      patterns: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: { type: "string", minLength: 1 },
        description: "One or more glob patterns to find in a single call, e.g. ['**/*-files.ts', '**/mcp-server.ts']."
      },
      path: {
        type: "string",
        description: "Optional directory scope inside allowed roots on this AllDe host. Use an absolute path for an allowed external target. Defaults to '.' in the open workspace."
      },
      exclude: {
        type: "array",
        maxItems: 50,
        items: { type: "string", minLength: 1 },
        description: "Optional glob patterns to exclude, evaluated relative to the requested path scope."
      },
      case_sensitive: {
        type: "boolean",
        description: "Whether glob matching is case-sensitive. Defaults to false."
      },
      no_ignore: {
        type: "boolean",
        description: "Set true to bypass ignore files/common generated-directory excludes. Defaults to false."
      },
      include_hidden: {
        type: "boolean",
        description: "Set true to include hidden files/directories. Defaults to false."
      },
      max_results: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Maximum file paths returned. Defaults to 100; hard maximum 500."
      },
      sort: {
        type: "string",
        enum: ["modified_desc", "path_asc"],
        description: "Result order. Defaults to modified_desc (newest first); path_asc gives deterministic lexical order."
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
  description: [
    "Search UTF-8 text file contents inside allowed roots and return bounded path/line/snippet matches.",
    "Use this to locate relevant code before calling read_files.",
    "Use this to narrow large files to the relevant regions before broader reads or edits.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Literal search is the default; set is_regex=true only when regular-expression semantics are required.",
    "Omit case_sensitive for smart-case (lowercase patterns are case-insensitive; uppercase makes the search case-sensitive).",
    "Use path to narrow the directory/file scope and include/exclude glob arrays to filter files.",
    "Returned match paths and the reported scope are normalized to workspace-relative paths even when path was supplied as an absolute in-workspace path.",
    "context_lines returns nearby lines for disambiguation; keep it small because search is for locating code, not reading whole files.",
    "Results are hard-bounded by per-file/global/output budgets. If truncated=true, narrow the query and search again.",
    "By default ignored/common generated directories and hidden paths are skipped."
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      pattern: {
        type: "string",
        minLength: 1,
        description: "Text or regex pattern to search for. Literal text by default."
      },
      path: {
        type: "string",
        description: "Optional file or directory scope inside allowed roots on this AllDe host. Use an absolute path for an allowed external target. Defaults to '.' in the open workspace."
      },
      is_regex: {
        type: "boolean",
        description: "Set true to interpret pattern as a regular expression. Defaults to false (literal search)."
      },
      case_sensitive: {
        type: "boolean",
        description: "Optional case mode. true=sensitive, false=insensitive, omitted=smart-case."
      },
      include: {
        type: "array",
        items: { type: "string", minLength: 1 },
        description: "Optional glob filters evaluated relative to the requested path scope, e.g. ['**/*.ts', '**/*.tsx']."
      },
      exclude: {
        type: "array",
        items: { type: "string", minLength: 1 },
        description: "Optional glob filters evaluated relative to the requested path scope, e.g. ['**/*.test.ts']."
      },
      context_lines: {
        type: "integer",
        minimum: 0,
        maximum: 20,
        description: "Surrounding lines on each side of each match. Defaults to 1, maximum 20."
      },
      max_results: {
        type: "integer",
        minimum: 1,
        maximum: 500,
        description: "Maximum matches returned across the call. Defaults to 100; hard maximum 500."
      },
      max_matches_per_file: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description: "Maximum matches returned from one file. Defaults to 20; hard maximum 100."
      },
      no_ignore: {
        type: "boolean",
        description: "Set true to ignore .gitignore/common excludes. Defaults to false."
      },
      include_hidden: {
        type: "boolean",
        description: "Set true to include hidden files/directories. Defaults to false."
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
  description: [
    "Look at the live screen, take a screenshot, or watch a video file on this AllDe host. Use this tool for every request to view the screen, capture a screenshot, or watch/skim a video; for one screenshot use action \"peek\".",
    "Based on dsh-see-now: frames are scored by how much the picture changed and only changed frames are packed into one numbered sheet, so a static screen costs almost no tokens.",
    "Actions: peek (one frame now), watch (capture `seconds` of screen, or scan a video `path` from `seek`; returns packed sheets; listen:true also transcribes that video segment's audio via the configured ASR service), start/stop (background capture; watch/peek then read from it), status (dependency check: ffmpeg, Python, ASR), region (\"x,y,w,h\" in physical screen pixels or \"off\"), help.",
    "For single Windows screenshots or Set-of-Mark UIA/OCR grounding without ffmpeg, prefer desktop_see; for desktop actions use desktop_act / desktop_uia / desktop_send_text / desktop_app; for live screen guidance overlays use desktop_guide. Use see_now for continuous multi-frame screen watching, camera, or video files. To read an existing image file use read_image.", // hark-winctl v2
    "Needs ffmpeg.exe on PATH or ALLDE_SEE_NOW_FFMPEG; when missing, status/help explain the setup and capture actions return FFMPEG_MISSING. Video paths must be inside the allowed roots."
  ].join(" "),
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
  description: [
    "Deliver result files to the user: each file becomes an artifact card under your reply that the user can open, preview, reveal in the file manager or copy the path of. This is the only way a file shows up as an artifact; paths written in reply text are not turned into cards.",
    "Call it once near the end of the turn, after the files are written and checked, with only the deliverables the user asked for or will open next (documents, web pages, images, reports, implementation plans, spreadsheets, slides, archives, a game or app entry file). For extensive audits or long reports (>~60 lines), prefer writing a Markdown file (e.g. .allde/reports/<slug>.md) and presenting it here while keeping the chat reply concise.",
    "Do not present intermediate, temporary, internal or merely referenced files, folders, or every edited source file: the Files Changed list already shows edits. Ordinary code changes usually need no present_files call.",
    "After it succeeds, do not repeat the full paths as code blocks in the reply; refer to the files by name. Calling it again in the same turn adds more cards.",
    FILE_TOOL_SCOPE_DESCRIPTION
  ].join(" "),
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
  lines.push(result.presented.length ? "NOTE: these files are now shown to the user as artifact cards; refer to them by name instead of repeating full paths." : "NOTE: nothing was presented; fix the paths (they must be existing files inside allowed roots) and retry.");
  lines.push("=== PRESENT_FILES END ===");
  return lines.join("\n");
}


var WRITE_FILES_TOOL = {
  name: "write_files",
  title: "Write Files",
  description: [
    "Create or overwrite one or more UTF-8 text or base64-encoded binary files (images, archives, audio, PDFs, scripts, configs) atomically inside allowed workspace roots in a single call, without spawning shell/node commands.",
    FILE_TOOL_SCOPE_DESCRIPTION,
    "Missing parent directories inside allowed roots are created automatically. Set encoding='base64' (raw base64 or data:...;base64,... URI) for binary files, or encoding='utf8' (default) for text files."
  ].join(" "),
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
      try {
        const st = await fsp.lstat(target);
        if (st.isDirectory()) throw Object.assign(new Error("Target is an existing directory."), { code: "IS_A_DIRECTORY" });
        if (st.isSymbolicLink()) throw Object.assign(new Error("Refusing to overwrite symbolic link."), { code: "SYMLINK_BLOCKED" });
        existed = true;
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
      written.push({ path: target, status: existed ? "updated" : "created", bytes_written: buf.byteLength, version: sha256 });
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
    lines.push("--- FILE ---", `path: ${JSON.stringify(w.path)}`, `action: ${w.status}`, `bytes_written: ${w.bytes_written}`, `version: ${w.version}`);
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

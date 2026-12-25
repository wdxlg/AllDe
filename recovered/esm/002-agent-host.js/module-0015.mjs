// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/runtime/agent-host.js
// Original module marker: src/file-tool-registry.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/file-tool-registry.ts
init_define_ALLDE_BUILD_INFO();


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
            }
          },
          required: ["path"],
          additionalProperties: false
        }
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
            status: { type: "string", enum: ["success", "error", "skipped"] },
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

var FILE_TOOL_DEFINITIONS = [
  APPLY_PATCH_TOOL,
  WRITE_FILES_TOOL,
  FIND_FILES_TOOL,
  READ_FILES_TOOL,
  READ_IMAGE_TOOL,
  SEARCH_FILES_TOOL
];

var FILE_TOOL_NAMES = FILE_TOOL_DEFINITIONS.map((tool) => tool.name);
export { APPLY_PATCH_TOOL, WRITE_FILES_TOOL, READ_FILES_TOOL, READ_IMAGE_TOOL, FIND_FILES_TOOL, SEARCH_FILES_TOOL, FILE_TOOL_DEFINITIONS, FILE_TOOL_NAMES };

// meow-borrow-20261125 item3: post-write verification (idea from MeowCode's README; own code).
// After a successful write/edit/apply_patch, if the workspace has .allde/verify.json, run its commands
// (typecheck / lint / test, each with a timeout) once per batch and hand a compressed failure summary back to the
// model in the same tool result, so it fixes the problem in the same turn. No config -> nothing happens, silently.
//
// .allde/verify.json
//   { "commands": { "typecheck": { "run": "npx tsc --noEmit", "timeout_ms": 120000 },
//                   "lint": "npm run -s lint",
//                   "test": { "run": "npm test --silent", "timeout_ms": 300000, "enabled": false } },
//     "shell": "bash" | "cmd" | "powershell" | "sh",   (optional; default bash on Windows when found, else the system shell)
//     "debounce_ms": 400, "enabled": true }
// The array form { "commands": [ { "name": "typecheck", "run": "...", "timeout_ms": 60000 } ] } works too.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import child_process from "node:child_process";

const OC_VERIFY_FILE = path.join(".allde", "verify.json");
const OC_VERIFY_DEFAULT_TIMEOUT_MS = 12e4;
const OC_VERIFY_MAX_TIMEOUT_MS = 6e5;
const OC_VERIFY_MAX_CAPTURE = 1024 * 1024;
const OC_VERIFY_WRITE_TOOLS = new Set(["apply_patch", "write_files", "write_file", "edit_file", "create_file"]);
const HEAVY_SCRIPT_RE = /\b(?:electron-builder|electron-forge|tauri\s+build|pyinstaller|nuitka|goreleaser|update\.cjs|publish-runtime\.cjs|打包)\b/i;

/** Detect package manager from packageManager field or lockfiles in root. */
function detectNodePackageManager(root, manifest) {
  const pm = typeof manifest?.packageManager === "string" ? /^(npm|pnpm|yarn|bun)(?:@|$)/.exec(manifest.packageManager.trim()) : null;
  if (pm) return pm[1];
  if (fs.existsSync(path.join(root, "pnpm-lock.yaml"))) return "pnpm";
  if (fs.existsSync(path.join(root, "yarn.lock"))) return "yarn";
  if (fs.existsSync(path.join(root, "bun.lock")) || fs.existsSync(path.join(root, "bun.lockb"))) return "bun";
  return "npm";
}

/** Zero-config lightweight verification detector when .allde/verify.json is absent. */
export function ocVerifyAutoDetectConfig(root) {
  try {
    if (!root || !fs.existsSync(root)) return null;
    const commands = [];
    let sourceTag = "auto";
    let mtimeMs = 0;
    const pkgPath = path.join(root, "package.json");
    if (fs.existsSync(pkgPath)) {
      const st = fs.statSync(pkgPath);
      mtimeMs = Math.max(mtimeMs, st.mtimeMs);
      if (st.size <= 256 * 1024) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8").replace(/^\uFEFF/, ""));
        const pm = detectNodePackageManager(root, pkg);
        const scripts = pkg?.scripts && typeof pkg.scripts === "object" ? pkg.scripts : {};
        for (const name of ["typecheck", "lint"]) {
          const val = typeof scripts[name] === "string" ? scripts[name].trim() : "";
          if (val && !HEAVY_SCRIPT_RE.test(val)) {
            commands.push({ name, run: `${pm} run ${name}`, timeoutMs: 60_000, cwd: root });
          }
        }
        if (!commands.length && fs.existsSync(path.join(root, "tsconfig.json")) && fs.existsSync(path.join(root, "node_modules", "typescript"))) {
          commands.push({ name: "typecheck", run: "npx --no-install tsc --noEmit", timeoutMs: 60_000, cwd: root });
        }
        if (commands.length) sourceTag = `auto:${pm}`;
      }
    }
    if (!commands.length && fs.existsSync(path.join(root, "Cargo.toml"))) {
      mtimeMs = fs.statSync(path.join(root, "Cargo.toml")).mtimeMs;
      commands.push({ name: "cargo-check", run: "cargo check --quiet", timeoutMs: 90_000, cwd: root });
      sourceTag = "auto:cargo";
    }
    if (!commands.length && fs.existsSync(path.join(root, "go.mod"))) {
      mtimeMs = fs.statSync(path.join(root, "go.mod")).mtimeMs;
      commands.push({ name: "go-vet", run: "go vet ./...", timeoutMs: 60_000, cwd: root });
      sourceTag = "auto:go";
    }
    if (!commands.length) {
      const pyproj = path.join(root, "pyproject.toml");
      const hasPytestIni = fs.existsSync(path.join(root, "pytest.ini"));
      const pyText = fs.existsSync(pyproj) && fs.statSync(pyproj).size <= 256 * 1024 ? fs.readFileSync(pyproj, "utf8") : "";
      if (hasPytestIni || /^\s*\[tool\.pytest(?:\.ini_options)?\]/m.test(pyText)) {
        commands.push({ name: "pytest", run: "python -m pytest -q", timeoutMs: 60_000, cwd: root });
        sourceTag = "auto:pytest";
      }
    }
    if (!commands.length) return null;
    return {
      file: null,
      sourceLabel: sourceTag,
      mtimeMs,
      commands: commands.slice(0, 4),
      shell: "",
      debounceMs: 500,
      maxSummaryChars: 3000
    };
  } catch {
    return null;
  }
}

/** Extract up to 6 deduplicated structured { file, line, column, code, message } issues from build/test logs. */
export function extractVerifyIssues(output) {
  const issues = [];
  let lintFile;
  let pending;
  let fallback;
  const add = (issue) => {
    if (issue.file && /(?:^|[/\\])node_modules[/\\]/.test(issue.file)) return;
    const message = String(issue.message || "").replace(/\s+/g, " ").trim().slice(0, 160);
    if (!message) return;
    const file = issue.file ? String(issue.file).slice(-220) : undefined;
    pending = undefined;
    if (issues.some((i) => i.file === file && i.line === issue.line && i.column === issue.column && i.code === issue.code && i.message === message)) return;
    issues.push({ ...issue, ...(file ? { file } : {}), message });
  };
  const clean = ocVerifyStripAnsi(String(output ?? "").slice(0, 128 * 1024));
  for (const raw of clean.split(/\r\n?|\n/)) {
    if (issues.length >= 6) break;
    // Windows ConPTY sometimes glues npm's echoed `> node foo.js` to the first diagnostic line.
    const text = raw.slice(0, 1024).trim().replace(/^>\s+node(?:\.exe)?\s+\S+?\.[cm]?js(?:\s+|(?=\S))/i, "");
    if (!text) continue;
    const ts = /^(.+?)\((\d{1,9}),(\d{1,9})\):\s*error (TS\d{1,8}):\s*(.*)$/i.exec(text);
    if (ts) {
      add({ file: ts[1], line: +ts[2], column: +ts[3], code: ts[4], message: ts[5] });
      continue;
    }
    const lint = /^(\d{1,9}):(\d{1,9})\s+error\s+(.+?)(?:\s{2,}([@\w./-]+))?$/i.exec(text);
    if (lint && lintFile) {
      add({ file: lintFile, line: +lint[1], column: +lint[2], message: lint[3], ...(lint[4] ? { code: lint[4].slice(0, 64) } : {}) });
      continue;
    }
    if (/^(?!FAIL\b|PASS\b|❯|at )(?:[a-z]:)?[^:\s]+\.(?:[cm]?[jt]sx?|vue|svelte)$/i.test(text)) {
      lintFile = text;
      continue;
    }
    const errHead = /^(?:E\s+)?(error(?:\[([A-Z]\d{1,8})\])?|[\w.]+Error|panic|fatal)(?::|\s+-)\s*(.+)$/i.exec(text);
    if (errHead) {
      pending = { message: errHead[2] ? errHead[3] : text, ...(errHead[2] ? { code: errHead[2] } : {}) };
      fallback ??= pending;
      continue;
    }
    const failed = /^(?:FAIL(?:ED)?|❯)\s+(.+?\.[\w]+)(?:::|\s+|$)(.*)$/.exec(text);
    if (failed) {
      pending = { file: failed[1], message: failed[2] || "FAIL" };
      fallback ??= pending;
      continue;
    }
    if (pending && /^(?:expect\(|● )/.test(text)) {
      pending.message = text;
      continue;
    }
    const src = text.replace(/^(?:-->\s*|❯\s*|file:\s*|at\s+(?:[^()]*\()?)/, "").replace(/\)$/, "");
    const loc = /^(.+?\.\w+):(\d{1,9})(?::(\d{1,9}))?(?:\s*[:-]\s*|\s+|$)(.*)$/.exec(src);
    if (!loc || /^(?:warning|note)\b/i.test(loc[4])) continue;
    if (!pending && (!loc[4] || /^(?:at\s|❯\s|-->)/.test(text))) continue;
    const message = loc[4] || pending?.message || "error";
    const code = /^error (TS\d{1,8}):/i.exec(message)?.[1] ?? pending?.code;
    add({ file: loc[1], line: +loc[2], ...(loc[3] ? { column: +loc[3] } : {}), ...(code ? { code } : {}), message });
  }
  if (!issues.length && fallback) add(fallback);
  return issues;
}

function ocVerifyStripAnsi(text) {
  return String(text ?? "").replace(/[\u001B\u009B][[\]()#;?]*(?:(?:(?:[a-zA-Z\d]*(?:;[-a-zA-Z\d/#&.:=?%@~_]+)*)?\u0007)|(?:(?:\d{1,4}(?:[;:]\d{0,4})*)?[\dA-PR-TZcf-nq-uy=><~X]))/g, "");
}

/** Reads <root>/.allde/verify.json; null when absent, disabled or empty. Never throws. */
function ocVerifyLoadConfig(root) {
  try {
    if (!root) return null;
    const file = path.join(root, OC_VERIFY_FILE);
    if (!fs.existsSync(file)) return null;
    const stat = fs.statSync(file);
    const raw = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    if (!raw || typeof raw !== "object" || raw.enabled === false) return null;
    const list = [];
    const add = (name, spec) => {
      const item = typeof spec === "string" ? { run: spec } : spec && typeof spec === "object" ? spec : null;
      if (!item || item.enabled === false) return;
      const run = typeof item.run === "string" ? item.run.trim() : typeof item.command === "string" ? item.command.trim() : "";
      if (!run) return;
      const timeout = Number(item.timeout_ms ?? item.timeoutMs);
      list.push({
        name: String(item.name ?? name ?? `check${list.length + 1}`).slice(0, 40),
        run,
        timeoutMs: Number.isFinite(timeout) && timeout >= 1e3 ? Math.min(OC_VERIFY_MAX_TIMEOUT_MS, Math.floor(timeout)) : OC_VERIFY_DEFAULT_TIMEOUT_MS,
        cwd: typeof item.cwd === "string" && item.cwd.trim() ? path.resolve(root, item.cwd.trim()) : root
      });
    };
    if (Array.isArray(raw.commands)) raw.commands.forEach((item, index) => add(item?.name ?? `check${index + 1}`, item));
    else if (raw.commands && typeof raw.commands === "object") for (const [name, spec] of Object.entries(raw.commands)) add(name, spec);
    if (!list.length) return null;
    const debounce = Number(raw.debounce_ms ?? raw.debounceMs);
    return {
      file,
      mtimeMs: stat.mtimeMs,
      commands: list.slice(0, 8),
      shell: typeof raw.shell === "string" ? raw.shell.toLowerCase() : "",
      debounceMs: Number.isFinite(debounce) && debounce >= 0 ? Math.min(5e3, debounce) : 400,
      maxSummaryChars: Number.isFinite(Number(raw.max_summary_chars)) ? Math.max(500, Math.min(2e4, Number(raw.max_summary_chars))) : 3e3
    };
  } catch (error) {
    return { error: `verify.json could not be read: ${error instanceof Error ? error.message : String(error)}`, commands: [] };
  }
}

function ocVerifyShellArgs(run, shell, bashPath) {
  const win = process.platform === "win32";
  const wanted = shell || (win ? bashPath && fs.existsSync(bashPath) ? "bash" : "cmd" : "sh");
  if (wanted === "bash") {
    const bash = bashPath && fs.existsSync(bashPath) ? bashPath : "bash";
    return { file: bash, args: ["--noprofile", "--norc", "-c", run], shell: false };
  }
  if (wanted === "powershell" || wanted === "pwsh") return { file: wanted === "pwsh" ? "pwsh" : "powershell.exe", args: ["-NoProfile", "-NonInteractive", "-Command", run], shell: false };
  if (wanted === "sh" && !win) return { file: "/bin/sh", args: ["-c", run], shell: false };
  return { file: run, args: [], shell: true };
}

function ocVerifyEnv(bashPath) {
  const env = { ...process.env, CI: "1", FORCE_COLOR: "0", NO_COLOR: "1", npm_config_color: "false", GIT_TERMINAL_PROMPT: "0" };
  if (bashPath && process.platform === "win32") {
    const gitRoot = path.resolve(bashPath, "..", "..");
    const key = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
    env[key] = [path.join(gitRoot, "usr", "bin"), path.join(gitRoot, "mingw64", "bin"), path.join(gitRoot, "bin"), env[key] ?? ""].join(path.delimiter);
  }
  return env;
}

function ocVerifyKill(child) {
  try {
    if (process.platform === "win32" && child.pid) child_process.spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }).on("error", () => {});
    else child.kill("SIGKILL");
  } catch {}
}

function ocVerifyRunOne(command, options = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const spec = ocVerifyShellArgs(command.run, options.shell, options.bashPath);
    let output = "";
    let timedOut = false;
    let settled = false;
    const finish = (exitCode, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ name: command.name, run: command.run, exitCode, ok: exitCode === 0 && !timedOut && !error, timedOut, timeoutMs: command.timeoutMs, ms: Date.now() - started, output: ocVerifyStripAnsi(output), error });
    };
    let child;
    try {
      child = child_process.spawn(spec.file, spec.args, { cwd: command.cwd, env: ocVerifyEnv(options.bashPath), shell: spec.shell, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    } catch (error) {
      resolve({ name: command.name, run: command.run, exitCode: null, ok: false, timedOut: false, ms: 0, output: "", error: error instanceof Error ? error.message : String(error) });
      return;
    }
    const onData = (chunk) => {
      if (output.length < OC_VERIFY_MAX_CAPTURE) output += chunk.toString("utf8");
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", (error) => finish(null, error instanceof Error ? error.message : String(error)));
    child.on("close", (code) => finish(typeof code === "number" ? code : null));
    const timer = setTimeout(() => {
      timedOut = true;
      ocVerifyKill(child);
      setTimeout(() => finish(null), 1500).unref?.();
    }, command.timeoutMs);
    timer.unref?.();
    options.signal?.addEventListener?.("abort", () => {
      ocVerifyKill(child);
      finish(null, "aborted");
    }, { once: true });
  });
}

const OC_VERIFY_ERROR_LINE = /(?:\berror\b|\bERR!|\bfail(?:ed|ure|ing)?\b|\bFAIL\b|✗|✖|×|\bpanic\b|\bexception\b|\bTraceback\b|\bAssertion|\bexpected\b|\bcannot\b|\bnot found\b|错误|失败)/i;
const OC_VERIFY_LOCATION = /(?:^|[\s(])(?:[A-Za-z]:)?[\w./\\-]+\.[A-Za-z0-9]{1,6}(?::\d+(?::\d+)?|\(\d+,\d+\))/;

/** Keep the lines that matter: errors with locations first, then the end of the output; dedupe; cap the length. */
function ocVerifyCompress(output, maxChars = 3e3) {
  const lines = ocVerifyStripAnsi(output).split(/\r?\n/).map((line) => line.replace(/\s+$/, "")).filter((line) => line.trim());
  const picked = [];
  const seen = new Set();
  const take = (line) => {
    const key = line.trim();
    if (seen.has(key)) return;
    seen.add(key);
    picked.push(line.length > 300 ? `${line.slice(0, 297)}...` : line);
  };
  for (let index = 0; index < lines.length && picked.length < 40; index += 1) {
    const line = lines[index];
    if (OC_VERIFY_ERROR_LINE.test(line) || OC_VERIFY_LOCATION.test(line) && /\b(?:error|warning|TS\d{3,5}|E\d{3,4})\b/i.test(line)) {
      take(line);
      // the next line often carries the message or the code frame
      if (lines[index + 1] && !OC_VERIFY_ERROR_LINE.test(lines[index + 1]) && /^\s{2,}\S/.test(lines[index + 1])) take(lines[index + 1]);
    }
  }
  const tail = lines.slice(-12);
  const before = picked.length;
  for (const line of tail) take(line);
  if (before && picked.length > before) picked.splice(before, 0, "…");
  let text = picked.join("\n");
  if (text.length > maxChars) text = `${text.slice(0, Math.floor(maxChars * 0.6))}\n…\n${text.slice(text.length - Math.floor(maxChars * 0.4))}`;
  return text;
}

function ocVerifyFormat(results, config) {
  const label = config?.sourceLabel || ".allde/verify.json";
  const parts = results.map((result) => `${result.name} ${result.ok ? "ok" : result.timedOut ? `timed out after ${Math.round((result.timeoutMs ?? result.ms) / 1e3)}s` : `FAILED (exit ${result.exitCode ?? "null"}${result.error ? `, ${result.error}` : ""})`}`);
  const failed = results.filter((result) => !result.ok);
  const seconds = (results.reduce((sum, result) => sum + result.ms, 0) / 1e3).toFixed(1);
  if (!failed.length) return { ok: true, text: `[verify] ${parts.join(" · ")} (${seconds}s, ${label})` };
  const budget = Math.max(500, Math.floor((config?.maxSummaryChars ?? 3e3) / failed.length));
  const details = failed.map((result) => {
    const issues = extractVerifyIssues(result.output);
    const issueHeader = issues.length
      ? "定位到的关键错误：\n" + issues.map((i) => `  • ${i.file ? `${i.file}${i.line ? `:${i.line}${i.column ? `:${i.column}` : ""}` : ""} ` : ""}${i.code ? `[${i.code}] ` : ""}${i.message}`).join("\n") + "\n"
      : "";
    return `--- ${result.name}: ${result.run}\n${issueHeader}${ocVerifyCompress(result.output, budget) || "(no output)"}`;
  }).join("\n");
  return { ok: false, text: `[verify] ${parts.join(" · ")} (${seconds}s, ${label})\n${details}\nFix the failures above before you finish; verification reruns after your next edit.` };
}

/** Fingerprint of the files written in this batch (path + size + mtime) plus the config file, to skip identical reruns. */
function ocVerifySignature(root, paths, config) {
  const hash = crypto.createHash("sha256");
  hash.update(String(config?.mtimeMs ?? ""));
  for (const item of [...new Set((paths ?? []).map(String))].sort()) {
    try {
      const abs = path.isAbsolute(item) ? item : path.join(root, item);
      const stat = fs.statSync(abs);
      hash.update(`${abs}\0${stat.size}\0${stat.mtimeMs}\n`);
    } catch {
      hash.update(`${item}\0missing\n`);
    }
  }
  return hash.digest("hex");
}

/**
 * One runner per process. schedule(root, paths) debounces writes that arrive close together (one batch),
 * runs the configured checks once, and resolves every waiter with { text, last } where only the last waiter of the
 * batch gets last=true (it carries the full summary). Resolves null when there is no config.
 */
function createOcVerifyRunner(options = {}) {
  const batches = new Map();
  const lastRun = new Map();
  const running = new Map();
  const resolveConfig = (root) => {
    const explicit = ocVerifyLoadConfig(root);
    if (explicit) return explicit;
    let autoOn = false;
    try { autoOn = options.autoDetect?.() === true; } catch {}
    return autoOn ? ocVerifyAutoDetectConfig(root) : null;
  };
  const runBatch = async (root, batch) => {
    const config = resolveConfig(root);
    if (!config) return null;
    if (config.error) return { ok: false, text: `[verify] ${config.error}` };
    const signature = ocVerifySignature(root, [...batch.paths], config);
    const previous = lastRun.get(root);
    if (previous && previous.signature === signature) return previous.result;
    // single flight per root: wait for a run in progress, then run again for the newer edits
    while (running.get(root)) await running.get(root).catch(() => void 0);
    const promise = (async () => {
      const results = [];
      for (const command of config.commands) results.push(await ocVerifyRunOne(command, { shell: config.shell, bashPath: options.bashPath?.(), signal: batch.signal }));
      return ocVerifyFormat(results, config);
    })();
    running.set(root, promise);
    try {
      const result = await promise;
      lastRun.set(root, { signature, result });
      try { options.log?.(`[verify] ${root}: ${result.ok ? "passed" : "failed"}`); } catch {}
      return result;
    } finally {
      if (running.get(root) === promise) running.delete(root);
    }
  };
  return {
    hasConfig(root) {
      try {
        if (!root) return false;
        if (fs.existsSync(path.join(root, OC_VERIFY_FILE))) return true;
        return options.autoDetect?.() === true && Boolean(ocVerifyAutoDetectConfig(root));
      } catch {
        return false;
      }
    },
    /** Run now for one batch of written paths (agent-host calls this once per tool batch). */
    async runNow(root, paths, signal) {
      if (!this.hasConfig(root)) return null;
      return runBatch(root, { paths: new Set(paths ?? []), signal });
    },
    /** Debounced: calls within debounce_ms share one run (Bridge MCP gets writes one call at a time). */
    schedule(root, paths) {
      if (!this.hasConfig(root)) return Promise.resolve(null);
      let batch = batches.get(root);
      if (!batch) {
        batch = { paths: new Set(), waiters: [], timer: void 0 };
        batches.set(root, batch);
      }
      for (const item of paths ?? []) batch.paths.add(String(item));
      const config = resolveConfig(root);
      const delay = config?.debounceMs ?? 400;
      return new Promise((resolve) => {
        batch.waiters.push(resolve);
        clearTimeout(batch.timer);
        batch.timer = setTimeout(async () => {
          batches.delete(root);
          let result = null;
          try { result = await runBatch(root, batch); } catch (error) { result = { ok: false, text: `[verify] could not run: ${error instanceof Error ? error.message : String(error)}` }; }
          batch.waiters.forEach((done, index) => done(result ? { ...result, last: index === batch.waiters.length - 1, batched: batch.waiters.length } : null));
        }, delay);
      });
    }
  };
}

/** Append the verify summary to a tool result text. */
function ocVerifyAppend(text, verdict) {
  if (!verdict || !verdict.text) return text;
  const note = verdict.last === false ? `[verify] batched with a later write in this batch; see that result (${verdict.ok ? "passed" : "failed"}).` : verdict.text;
  return `${typeof text === "string" ? text : String(text ?? "")}\n\n${note}`;
}

export { OC_VERIFY_FILE, OC_VERIFY_WRITE_TOOLS, ocVerifyLoadConfig, ocVerifyRunOne, ocVerifyCompress, ocVerifyFormat, ocVerifySignature, createOcVerifyRunner, ocVerifyAppend };

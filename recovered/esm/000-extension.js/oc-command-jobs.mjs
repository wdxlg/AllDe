// meow-borrow-20261125 item1: helpers for run_command background jobs (idea borrowed from MeowCode's README; own code).
// A foreground command that outlives timeout_ms is not killed: it becomes a job the model can wait on, read, answer or stop.
// Pure helpers only; TerminalCommandManager (module-0165) owns the process state.

// Spinner / progress-bar lines that carry no information once the command has moved on.
// hark-progress-r3-20261129: only TRUE progress output is collapsed — a lone spinner glyph, a bar that carries a percentage
// ("[####    ] 45%", "████░░ 60%"), or a bare/short-labelled percentage — and only when the next line is the same progress
// line redrawn (same template once numbers and bar fill are masked). Coverage rows (numeric file names, "|" columns),
// runs of "#"/"=" without a percentage, separators and markdown headings are real content and are never dropped.
const OC_JOB_SPINNER_RE = /^[\u2800-\u28ff◐◓◑◒|/\\-]$/;
const OC_JOB_BAR_RE = /\[[=#>\-.\s]{4,}\]|[█▉▊▋▌▍▎▏▓▒░■□]{3,}/;
const OC_JOB_PCT_RE = /\d{1,3}(?:\.\d+)?%/;
const OC_JOB_PERCENT_ONLY_RE = /^\s*(?:[A-Za-z\u4e00-\u9fff][A-Za-z\u4e00-\u9fff ._-]{0,24}[:：]?\s+)?\d{1,3}(?:\.\d+)?%\s*$/;

function ocJobProgressKind(line) {
  const raw = String(line ?? ""), trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (OC_JOB_SPINNER_RE.test(trimmed)) return "spinner";
  if (OC_JOB_BAR_RE.test(trimmed) && OC_JOB_PCT_RE.test(trimmed) && !/\|.*\|/.test(trimmed)) return "bar";
  if (OC_JOB_PERCENT_ONLY_RE.test(trimmed)) return "percent";
  return null;
}
const ocJobProgressTemplate = (line) => String(line ?? "").trim().replace(/\[[=#>\-.\s]+\]/g, "[bar]").replace(/[█▉▊▋▌▍▎▏▓▒░■□]+/g, "▇").replace(/\d+(?:[.,]\d+)*/g, "#").replace(/\s+/g, " ");
const ocJobSameProgress = (a, b) => { const ka = ocJobProgressKind(a), kb = ocJobProgressKind(b); return !!ka && ka === kb && (ka === "spinner" || ocJobProgressTemplate(a) === ocJobProgressTemplate(b)); };

/** Collapse carriage-return redraws (keep what the terminal finally showed), drop spinner/progress-only lines and squash repeats. */
function ocJobCleanOutput(text) {
  const value = typeof text === "string" ? text : String(text ?? "");
  if (!value) return { text: value, changed: false };
  const out = [];
  let changed = false;
  let lastLine;
  let repeat = 0;
  let progressRun = 0;
  const flushRepeat = () => {
    if (repeat > 0) {
      out.push(`[… previous line repeated ${repeat} more time${repeat === 1 ? "" : "s"}]`);
      repeat = 0;
    }
  };
  const lines = value.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index];
    if (line.endsWith("\r")) line = line.slice(0, -1);
    if (line.includes("\r")) {
      const parts = line.split("\r").filter((part) => part.length);
      line = parts.length ? parts[parts.length - 1] : "";
      changed = true;
    }
    const isLast = index === lines.length - 1;
    if (!isLast && ocJobProgressKind(line)) {
      // keep the last line of a progress run (the final state), drop the redraws it replaced
      let next = lines[index + 1] ?? "";
      if (next.endsWith("\r")) next = next.slice(0, -1);
      if (next.includes("\r")) { const parts = next.split("\r").filter((part) => part.length); next = parts.length ? parts[parts.length - 1] : ""; }
      const nextIsProgress = ocJobSameProgress(line, next);
      if (nextIsProgress) {
        flushRepeat();
        lastLine = void 0;
        progressRun += 1;
        changed = true;
        continue;
      }
    }
    if (progressRun > 0) {
      out.push(`[… ${progressRun} progress line${progressRun === 1 ? "" : "s"} collapsed]`);
      progressRun = 0;
    }
    if (lastLine !== void 0 && line === lastLine && /[\p{L}\p{N}]/u.test(line)) {
      repeat += 1;
      changed = true;
      continue;
    }
    flushRepeat();
    out.push(line);
    lastLine = line;
  }
  flushRepeat();
  return { text: changed ? out.join("\n") : value, changed };
}

/** Keep head + tail of long output so the error at the end is never cut off. */
function ocJobHeadTail(text, maxChars = 24e3, headChars = 6e3, hint = "") {
  const value = typeof text === "string" ? text : String(text ?? "");
  if (value.length <= maxChars) return { text: value, omitted: 0 };
  const head = value.slice(0, Math.max(0, headChars));
  const tailLen = Math.max(0, maxChars - head.length);
  const tail = value.slice(value.length - tailLen);
  const omitted = value.length - head.length - tail.length;
  return { text: `${head}\n\n[… ${omitted} chars omitted from the middle${hint ? `; ${hint}` : ""} …]\n\n${tail}`, omitted };
}

/** Clean + head/tail in one step; returns the text to show the model and whether anything was dropped. */
function ocJobPresentOutput(text, options = {}) {
  const cleaned = options.clean === false ? { text: String(text ?? ""), changed: false } : ocJobCleanOutput(text);
  const cut = ocJobHeadTail(cleaned.text, options.maxChars ?? 24e3, options.headChars ?? 6e3, options.hint ?? "");
  return { text: cut.text, compacted: cleaned.changed, omittedChars: cut.omitted };
}

// A command waiting on stdin usually stops right after printing a question that does not end in a newline.
const OC_JOB_PROMPT_RE = /(?:\?\s*(?:\[[^\]\n]{1,20}\]|\([^)\n]{1,20}\))?\s*|\((?:y\/n|yes\/no)\)\s*|\[(?:y\/n|Y\/n|y\/N)\]\s*|(?:password|passphrase|token|username|user name|login|otp|verification code|口令|密码)[^\n]{0,60}[:：]\s*|press (?:any key|enter|return)[^\n]{0,40}|continue\?\s*|\(END\)\s*|--More--\s*|:\s*)$/i;

/** True when the output tail looks like an interactive prompt (last line, no trailing newline). */
function ocJobLooksLikePrompt(output) {
  const value = typeof output === "string" ? output : String(output ?? "");
  if (!value || /\n\s*$/.test(value)) return false;
  const lastLine = value.slice(value.lastIndexOf("\n") + 1);
  if (!lastLine.trim() || lastLine.length > 240) return false;
  // a bare ":" is only a prompt when the line reads like a question/field ("Enter name:", "Password:")
  if (/:\s*$/.test(lastLine) && !/(?:enter|input|password|passphrase|token|name|email|choose|select|type|请输入|输入|选择)[^\n]{0,60}[:：]\s*$/i.test(lastLine)) {
    return OC_JOB_PROMPT_RE.test(lastLine.replace(/:\s*$/, "")) && /[?？]/.test(lastLine);
  }
  return OC_JOB_PROMPT_RE.test(lastLine);
}

/** Settings read through a getter so tests can run without vscode. Defaults are the safe behaviour. */
function ocJobSettings(get) {
  const read = (key, fallback) => {
    try {
      const value = get?.(key);
      return value === void 0 || value === null ? fallback : value;
    } catch {
      return fallback;
    }
  };
  const num = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.min(max, Math.max(min, Math.floor(Number(value)))) : fallback;
  return {
    // fail fast when a foreground command sits at an input prompt this long (0 = off)
    promptQuietMs: num(read("inputPromptFailFastMs", 4e3), 4e3, 0, 6e4),
    // characters of output returned inline before head+tail kicks in
    inlineChars: num(read("outputInlineChars", 24e3), 24e3, 2e3, 2e5),
    cleanProgress: read("cleanProgressOutput", true) !== false,
    notices: read("jobNotices", true) !== false
  };
}

/** One-line notice for a job that finished while nobody was waiting on it. */
function ocJobNoticeLine(state) {
  const command = String(state?.command ?? "").replace(/\s+/g, " ").trim();
  const shown = command.length > 80 ? `${command.slice(0, 77)}...` : command;
  const seconds = Math.max(0, Math.round(((state?.endedAt ?? Date.now()) - (state?.startedAt ?? Date.now())) / 1e3));
  return `${state?.id} finished: status=${state?.status} exit_code=${state?.exitCode ?? "null"} after ${seconds}s, ${state?.totalOutputBytes ?? 0} bytes of output not yet read · ${JSON.stringify(shown)}`;
}

export { ocJobProgressKind, ocJobCleanOutput, ocJobHeadTail, ocJobPresentOutput, ocJobLooksLikePrompt, ocJobSettings, ocJobNoticeLine, OC_JOB_PROMPT_RE };

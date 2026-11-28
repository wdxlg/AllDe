// meow-borrow-20261125 item1: helpers for run_command background jobs (idea borrowed from MeowCode's README; own code).
// A foreground command that outlives timeout_ms is not killed: it becomes a job the model can wait on, read, answer or stop.
// Pure helpers only; TerminalCommandManager (module-0165) owns the process state.

// Spinner / progress-bar lines that carry no information once the command has moved on.
const OC_JOB_SPINNER_RE = /^[\s\u2800-\u28ff|/\\\-.·•○◐◓◑◒⠁-⣿]{1,6}$/;
const OC_JOB_BAR_RE = /^(?:.{0,60}?)(?:\[[=#>\-.\s]{6,}\]|[█▉▊▋▌▍▎▏▓▒░■□#=]{6,})(?:.{0,80})$/;
const OC_JOB_PERCENT_RE = /^\s*(?:\S.{0,60}?\s)?\d{1,3}(?:\.\d+)?%(?:\s.{0,80})?$/;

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
    const progress = !isLast && line.trim() && (OC_JOB_SPINNER_RE.test(line.trim()) || OC_JOB_BAR_RE.test(line) || OC_JOB_PERCENT_RE.test(line) && line.length < 140);
    if (progress) {
      // keep the last line of a progress run (the final state), drop the ones it replaced
      const next = lines[index + 1] ?? "";
      const nextIsProgress = next.trim() && (OC_JOB_SPINNER_RE.test(next.trim()) || OC_JOB_BAR_RE.test(next) || OC_JOB_PERCENT_RE.test(next) && next.length < 140);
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
    if (lastLine !== void 0 && line === lastLine && line.trim()) {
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

export { ocJobCleanOutput, ocJobHeadTail, ocJobPresentOutput, ocJobLooksLikePrompt, ocJobSettings, ocJobNoticeLine, OC_JOB_PROMPT_RE };

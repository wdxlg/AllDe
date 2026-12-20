// windows-notify: 让 AllDe 内置 AI、协作成员与外部 MCP AI 都能直接向用户电脑发送原生 Windows 系统提示（Toast 通知）。
// 优先经由工作台命令 allde.notify.os（Electron 原生 Windows Toast，带 AllDe 图标、点击唤起窗口、可选快捷按钮与静音）；
// 当无界面或命令不可用时，在 Windows 上自动退回 PowerShell WinRT Toast / 托盘气泡提示，最后退回窗口内提示。
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const SEND_NOTIFICATION_TOOL_NAME = "send_notification";
export const ALLDE_WINDOWS_APP_ID = "AllDe.AllDe";
export const ALLDE_WINDOWS_DISPLAY_NAME = "AllDe";

const MAX_TITLE_CHARS = 120;
const MAX_MESSAGE_CHARS = 500;
const MAX_ACTIONS = 5;
const MAX_ACTION_CHARS = 40;
const MAX_WAIT_SECONDS = 120;
const MAX_DEDUPE_KEY_CHARS = 80;
const FALLBACK_TIMEOUT_MS = 8000;
const DEFAULT_RATE_WINDOW_MS = 120_000;
const DEFAULT_RATE_MAX = 3;
const DEFAULT_DUPLICATE_WINDOW_MS = 30_000;
const VALID_KINDS = new Set(["info", "warning", "error"]);
const KIND_ALIASES = new Map([
  ["info", "info"],
  ["information", "info"],
  ["notice", "info"],
  ["success", "info"],
  ["done", "info"],
  ["warn", "warning"],
  ["warning", "warning"],
  ["alert", "warning"],
  ["attention", "warning"],
  ["err", "error"],
  ["error", "error"],
  ["fail", "error"],
  ["failure", "error"],
  ["critical", "error"]
]);

// PowerShell WinRT Toast + NotifyIcon fallback, strictly branded as AllDe (AUMID AllDe.AllDe + AllDe icons).
// User text travels strictly over UTF-8 stdin JSON, never interpolated into PowerShell source.
const WINDOWS_TOAST_PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "[Console]::InputEncoding = [System.Text.Encoding]::UTF8",
  "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8",
  "$raw = [Console]::In.ReadToEnd()",
  "if ([string]::IsNullOrWhiteSpace($raw)) { exit 2 }",
  "$payload = $raw | ConvertFrom-Json",
  "$title = [string]$payload.title",
  "$msg = [string]$payload.message",
  "$kind = [string]$payload.kind",
  "$silent = [bool]$payload.silent",
  "$appId = if ($payload.appId) { [string]$payload.appId } else { 'AllDe.AllDe' }",
  "$displayName = if ($payload.displayName) { [string]$payload.displayName } else { 'AllDe' }",
  "$iconPath = if ($payload.iconPath) { [string]$payload.iconPath } else { '' }",
  "$icoPath = if ($payload.icoPath) { [string]$payload.icoPath } else { '' }",
  "$regPath = 'HKCU:\\Software\\Classes\\AppUserModelId\\' + $appId",
  "try {",
  "  if (-not (Test-Path -LiteralPath $regPath)) { New-Item -Path $regPath -Force | Out-Null }",
  "  $props = Get-ItemProperty -LiteralPath $regPath -ErrorAction SilentlyContinue",
  "  if (-not $props -or [string]$props.DisplayName -ne $displayName) {",
  "    New-ItemProperty -LiteralPath $regPath -Name 'DisplayName' -Value $displayName -PropertyType String -Force | Out-Null",
  "  }",
  "  if (-not $props -or $props.ShowInSettings -ne 1) {",
  "    New-ItemProperty -LiteralPath $regPath -Name 'ShowInSettings' -Value 1 -PropertyType DWord -Force | Out-Null",
  "  }",
  "  $existingUri = if ($props -and $props.IconUri) { [string]$props.IconUri } else { '' }",
  "  if ((-not $iconPath -or -not (Test-Path -LiteralPath $iconPath)) -and $existingUri -and (Test-Path -LiteralPath $existingUri)) {",
  "    $iconPath = $existingUri",
  "  }",
  "  if ($iconPath -and (Test-Path -LiteralPath $iconPath) -and (-not $existingUri -or -not (Test-Path -LiteralPath $existingUri))) {",
  "    New-ItemProperty -LiteralPath $regPath -Name 'IconUri' -Value $iconPath -PropertyType String -Force | Out-Null",
  "  }",
  "} catch {}",
  "$esc = { param([string]$s) [System.Security.SecurityElement]::Escape($s) }",
  "try {",
  "  [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]",
  "  [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]",
  "  $logoXml = ''",
  "  if ($iconPath -and (Test-Path -LiteralPath $iconPath)) {",
  "    $iconUri = ([System.Uri]::new((Resolve-Path -LiteralPath $iconPath).Path)).AbsoluteUri",
  "    $logoXml = \"<image placement='appLogoOverride' src='$(& $esc $iconUri)'/>\"",
  "  }",
  "  $audio = if ($silent) { '<audio silent=\"true\"/>' } else { '' }",
  "  $xmlStr = \"<toast><visual><binding template='ToastGeneric'>$logoXml<text>$(& $esc $title)</text><text>$(& $esc $msg)</text></binding></visual>$audio</toast>\"",
  "  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument",
  "  $xml.LoadXml($xmlStr)",
  "  $toast = [Windows.UI.Notifications.ToastNotification]::new($xml)",
  "  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($appId)",
  "  $notifier.Show($toast)",
  "  Write-Output 'CHANNEL:windows_toast'",
  "  exit 0",
  "} catch {",
  "  try {",
  "    Add-Type -AssemblyName System.Windows.Forms",
  "    Add-Type -AssemblyName System.Drawing",
  "    $ni = New-Object System.Windows.Forms.NotifyIcon",
  "    $ni.Text = $displayName",
  "    $customIcon = $null",
  "    if ($icoPath -and (Test-Path -LiteralPath $icoPath)) {",
  "      try { $customIcon = New-Object System.Drawing.Icon($icoPath) } catch {}",
  "    }",
  "    if (-not $customIcon -and $iconPath -and (Test-Path -LiteralPath $iconPath)) {",
  "      try {",
  "        $bmp = New-Object System.Drawing.Bitmap($iconPath)",
  "        $customIcon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())",
  "        $bmp.Dispose()",
  "      } catch {}",
  "    }",
  "    if ($customIcon) { $ni.Icon = $customIcon }",
  "    elseif ($kind -eq 'warning') { $ni.Icon = [System.Drawing.SystemIcons]::Warning }",
  "    elseif ($kind -eq 'error') { $ni.Icon = [System.Drawing.SystemIcons]::Error }",
  "    else { $ni.Icon = [System.Drawing.SystemIcons]::Information }",
  "    $ni.BalloonTipIcon = if ($kind -eq 'error') { [System.Windows.Forms.ToolTipIcon]::Error } elseif ($kind -eq 'warning') { [System.Windows.Forms.ToolTipIcon]::Warning } else { [System.Windows.Forms.ToolTipIcon]::Info }",
  "    $ni.BalloonTipTitle = $title",
  "    $ni.BalloonTipText = $msg",
  "    $ni.Visible = $true",
  "    $ni.ShowBalloonTip(5000)",
  "    Start-Sleep -Milliseconds 300",
  "    $ni.Dispose()",
  "    if ($customIcon) { try { $customIcon.Dispose() } catch {} }",
  "    Write-Output 'CHANNEL:windows_balloon'",
  "    exit 0",
  "  } catch {",
  "    Write-Error $_.Exception.Message",
  "    exit 1",
  "  }",
  "}"
].join("\n");

export const SEND_NOTIFICATION_TOOL = {
  name: SEND_NOTIFICATION_TOOL_NAME,
  title: "发送 Windows 系统提示",
  description: [
    "向用户电脑主动发送一条原生 Windows 系统通知（右下角 Toast 弹窗并进入 Windows 通知中心，支持点击唤起 AllDe 窗口）。",
    "重要约束：AllDe 已自带被动系统提示（主对话回复完成、失败、停止或等待确认时会自动弹出通知），因此常规对话回复、普通开发/编译/打包完成、中间步骤进展严禁调用本工具，以免重复或无故打扰用户；子代理严禁调用本工具。",
    "仅限以下场景允许主动调用：1) 用户明确要求发通知/提醒（如「完成后通知我」「发个系统提示」）；2) 无人值守的定时/后台值守任务遇到必须立刻人工处理的严重错误或关键结论。",
    "默认 wait_seconds=0 立即返回（不阻塞对话）；若提供 actions 快捷按钮并希望获取用户点击结果，可显式设置 wait_seconds（1～120）。"
  ].join(" "),
  inputSchema: {
    type: "object",
    additionalProperties: false,
    required: ["message"],
    properties: {
      title: {
        type: "string",
        maxLength: MAX_TITLE_CHARS,
        description: "通知标题（简短概括主题，默认 \"AllDe\"）。"
      },
      message: {
        type: "string",
        minLength: 1,
        maxLength: MAX_MESSAGE_CHARS,
        description: "通知正文内容（简洁说明已完成事项、异常情况或提醒要点）。"
      },
      kind: {
        type: "string",
        enum: ["info", "warning", "error"],
        description: "提示级别：info（默认，普通提醒/完成通知）、warning（警告/需注意）、error（失败/错误）。"
      },
      silent: {
        type: "boolean",
        description: "是否静音弹出（不播放 Windows 提示音），默认 false。"
      },
      actions: {
        type: "array",
        minItems: 1,
        maxItems: MAX_ACTIONS,
        items: { type: "string", minLength: 1, maxLength: MAX_ACTION_CHARS },
        description: "可选：Windows 通知上的快捷按钮文案（最多 5 个，例如 [\"查看结果\", \"稍后处理\"]）。"
      },
      wait_seconds: {
        type: "integer",
        minimum: 0,
        maximum: MAX_WAIT_SECONDS,
        description: "可选：等待用户点击通知或按钮的秒数，默认 0（立即返回不阻塞）；配合 actions 使用时可设为 15～120。"
      },
      dedupe_key: {
        type: "string",
        maxLength: MAX_DEDUPE_KEY_CHARS,
        description: "可选：去重键，同一键的通知尚未消失时避免重复弹窗。"
      }
    }
  },
  annotations: {
    title: "发送 Windows 系统提示",
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false
  }
};

function cleanLine(value, maxLen) {
  const s = String(value ?? "").replace(/\r\n/g, "\n").replace(/\u0000/g, "").trim();
  if (!s) return "";
  return s.length > maxLen ? `${s.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…` : s;
}

function defaultTitleForKind(kind) {
  if (kind === "error") return "AllDe 错误提示";
  if (kind === "warning") return "AllDe 提醒";
  return "AllDe";
}

/**
 * Normalizes friendly model-supplied aliases (e.g. body/text -> message, level -> kind)
 * into a schema-valid send_notification argument object.
 */
export function normalizeSendNotificationInput(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const out = {};
  const rawMessage = raw.message ?? raw.body ?? raw.text ?? raw.content;
  if (typeof rawMessage === "string") {
    const trimmed = cleanLine(rawMessage, MAX_MESSAGE_CHARS);
    if (trimmed) out.message = trimmed;
  } else if (rawMessage !== void 0) {
    out.message = rawMessage;
  }

  const rawTitle = raw.title ?? raw.subject ?? raw.heading;
  if (typeof rawTitle === "string") {
    const trimmed = cleanLine(rawTitle.replace(/\s+/g, " "), MAX_TITLE_CHARS);
    if (trimmed) out.title = trimmed;
  } else if (rawTitle !== void 0) {
    out.title = rawTitle;
  }

  const rawKind = raw.kind ?? raw.level ?? raw.type ?? raw.severity;
  if (typeof rawKind === "string" && rawKind.trim()) {
    const mapped = KIND_ALIASES.get(rawKind.trim().toLowerCase());
    out.kind = mapped || rawKind.trim().toLowerCase();
  } else if (rawKind !== void 0) {
    out.kind = rawKind;
  }

  const rawSilent = raw.silent ?? raw.mute;
  if (rawSilent !== void 0) {
    out.silent = typeof rawSilent === "boolean" ? rawSilent : rawSilent === "true" ? true : rawSilent === "false" ? false : rawSilent;
  }

  const rawActions = raw.actions ?? raw.buttons;
  if (Array.isArray(rawActions)) {
    const cleaned = rawActions
      .filter((item) => typeof item === "string" && item.trim())
      .map((item) => cleanLine(item.replace(/\s+/g, " "), MAX_ACTION_CHARS))
      .filter(Boolean)
      .slice(0, MAX_ACTIONS);
    if (cleaned.length > 0) out.actions = cleaned;
  } else if (rawActions !== void 0) {
    out.actions = rawActions;
  }

  const rawWait = raw.wait_seconds ?? raw.timeout_seconds;
  if (rawWait !== void 0) {
    const num = typeof rawWait === "number" ? rawWait : typeof rawWait === "string" && rawWait.trim() !== "" ? Number(rawWait) : NaN;
    if (Number.isFinite(num)) {
      out.wait_seconds = Math.max(0, Math.min(MAX_WAIT_SECONDS, Math.round(num)));
    } else {
      out.wait_seconds = rawWait;
    }
  }

  const rawDedupe = raw.dedupe_key ?? raw.tag ?? raw.id;
  if (typeof rawDedupe === "string" && rawDedupe.trim()) {
    out.dedupe_key = cleanLine(rawDedupe.replace(/\s+/g, "_"), MAX_DEDUPE_KEY_CHARS);
  } else if (rawDedupe !== void 0) {
    out.dedupe_key = rawDedupe;
  }

  return out;
}

export class NotificationRateLimiter {
  constructor({ windowMs = DEFAULT_RATE_WINDOW_MS, maxPerWindow = DEFAULT_RATE_MAX, duplicateWindowMs = DEFAULT_DUPLICATE_WINDOW_MS } = {}) {
    this.windowMs = windowMs;
    this.maxPerWindow = maxPerWindow;
    this.duplicateWindowMs = duplicateWindowMs;
    this.byOwner = new Map();
    this.lastFingerprint = new Map();
  }

  checkAndRecord(owner, fingerprint, nowMs = Date.now()) {
    const key = String(owner || "default");
    const last = this.lastFingerprint.get(key);
    if (last && last.fingerprint === fingerprint && nowMs - last.at < this.duplicateWindowMs) {
      return { allowed: false, reason: "duplicate", retryAfterMs: Math.max(0, this.duplicateWindowMs - (nowMs - last.at)) };
    }
    const cutoff = nowMs - this.windowMs;
    const recent = (this.byOwner.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= this.maxPerWindow) {
      this.byOwner.set(key, recent);
      const retryAfterMs = Math.max(1000, recent[0] + this.windowMs - nowMs);
      return { allowed: false, reason: "rate_limited", retryAfterMs };
    }
    recent.push(nowMs);
    this.byOwner.set(key, recent);
    this.lastFingerprint.set(key, { fingerprint, at: nowMs });
    if (this.byOwner.size > 200) {
      const oldest = this.byOwner.keys().next().value;
      if (oldest !== void 0) {
        this.byOwner.delete(oldest);
        this.lastFingerprint.delete(oldest);
      }
    }
    return { allowed: true };
  }
}

const defaultRateLimiter = new NotificationRateLimiter();

function resolveVscode(injected) {
  if (injected) return injected;
  try {
    return require("vscode");
  } catch {
    return null;
  }
}

function existingFile(candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return "";
  try {
    return fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? path.resolve(candidate) : "";
  } catch {
    return "";
  }
}

/**
 * Resolves AllDe's Windows brand icon paths (PNG for Toast appLogoOverride/IconUri, ICO for tray balloon).
 */
export function resolveAllDeIconPaths({ vscodeApi, appRoot, iconPath, icoPath } = {}) {
  const roots = [];
  const pushRoot = (dir) => {
    if (typeof dir === "string" && dir.trim()) roots.push(path.resolve(dir));
  };
  pushRoot(appRoot);
  pushRoot(vscodeApi?.env?.appRoot);
  try {
    const baseDir = typeof __dirname === "string" && __dirname
      ? __dirname
      : path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
    // Packaged extension (resources/app/extensions/allde/dist) -> resources/app
    pushRoot(path.resolve(baseDir, "..", "..", ".."));
    // Source repo (recovered/shared or recovered/esm/000-extension.js) -> allde/resources/app & assets/resources/app
    for (const up of [".", "..", "../..", "../../.."]) {
      const top = path.resolve(baseDir, up);
      pushRoot(path.join(top, "allde", "resources", "app"));
      pushRoot(path.join(top, "assets", "resources", "app"));
    }
  } catch {}
  try {
    pushRoot(path.join(path.dirname(process.execPath), "resources", "app"));
  } catch {}

  const pngCandidates = [
    iconPath,
    ...roots.flatMap((r) => [
      path.join(r, "resources", "win32", "code_150x150.png"),
      path.join(r, "resources", "win32", "code_70x70.png")
    ])
  ];
  const icoCandidates = [
    icoPath,
    ...roots.map((r) => path.join(r, "resources", "win32", "code.ico"))
  ];
  return {
    iconPath: pngCandidates.map(existingFile).find(Boolean) || "",
    icoPath: icoCandidates.map(existingFile).find(Boolean) || ""
  };
}

/**
 * Tier-2 Windows native fallback via powershell.exe (WinRT ToastNotification -> WinForms NotifyIcon balloon),
 * always branded with AllDe's AUMID (AllDe.AllDe), display name ("AllDe"), and AllDe's brand icons.
 * Payload is transmitted exclusively on UTF-8 stdin to avoid shell quoting/injection hazards.
 */
export function sendWindowsPowerShellToast({
  title,
  message,
  kind = "info",
  silent = false,
  appId = ALLDE_WINDOWS_APP_ID,
  displayName = ALLDE_WINDOWS_DISPLAY_NAME,
  iconPath,
  icoPath,
  appRoot,
  vscodeApi,
  timeoutMs = FALLBACK_TIMEOUT_MS,
  signal
} = {}) {
  const icons = resolveAllDeIconPaths({ vscodeApi, appRoot, iconPath, icoPath });
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve({ ok: false, error: "ABORTED" });
      return;
    }
    const systemRoot = process.env.SystemRoot || "C:\\Windows";
    const psExe = path.win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
    let child;
    try {
      child = spawn(psExe, [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-WindowStyle",
        "Hidden",
        "-Command",
        WINDOWS_TOAST_PS_SCRIPT
      ], {
        windowsHide: true,
        shell: false,
        stdio: ["pipe", "pipe", "pipe"]
      });
    } catch (error) {
      resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
      return;
    }

    let settled = false;
    let stdout = "";
    let stderr = "";
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal && onAbort) {
        try { signal.removeEventListener("abort", onAbort); } catch {}
      }
      resolve(res);
    };
    const killChild = () => {
      try { child.kill(); } catch {}
    };
    const onAbort = () => {
      killChild();
      finish({ ok: false, error: "ABORTED" });
    };
    if (signal) {
      try { signal.addEventListener("abort", onAbort, { once: true }); } catch {}
    }
    const timer = setTimeout(() => {
      killChild();
      finish({ ok: false, error: "POWERSHELL_TOAST_TIMEOUT" });
    }, Math.max(1000, Number(timeoutMs) || FALLBACK_TIMEOUT_MS));
    timer.unref?.();

    child.stdout?.on("data", (chunk) => {
      if (stdout.length < 4096) stdout += chunk.toString("utf8");
    });
    child.stderr?.on("data", (chunk) => {
      if (stderr.length < 4096) stderr += chunk.toString("utf8");
    });
    child.stdin?.on("error", () => {});
    child.once("error", (error) => finish({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    child.once("close", (code) => {
      if (code === 0) {
        const match = /CHANNEL:(windows_toast|windows_balloon)/.exec(stdout);
        finish({ ok: true, channel: match ? match[1] : "windows_toast" });
      } else {
        finish({ ok: false, error: (stderr || stdout || `exit code ${code}`).trim().slice(0, 300) });
      }
    });

    const payload = JSON.stringify({
      title,
      message,
      kind,
      silent: Boolean(silent),
      appId: appId || ALLDE_WINDOWS_APP_ID,
      displayName: displayName || ALLDE_WINDOWS_DISPLAY_NAME,
      iconPath: icons.iconPath,
      icoPath: icons.icoPath
    });
    try {
      child.stdin.end(payload, "utf8");
    } catch (error) {
      killChild();
      finish({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });
}

/**
 * Sends a Windows (or host OS) desktop notification using:
 * 1) Electron native toast via `allde.notify.os` (primary: AllDe icon, click-to-focus, native buttons)
 * 2) Windows PowerShell WinRT Toast / NotifyIcon balloon (automatic fallback on win32)
 * 3) VS Code in-window notification (last resort)
 */
export async function sendWindowsNotification(rawArgs, deps = {}) {
  const args = normalizeSendNotificationInput(rawArgs ?? {});
  const message = typeof args?.message === "string" ? args.message.trim() : "";
  if (!message) {
    return {
      status: "error",
      error_code: "INVALID_ARGUMENT",
      message: "message 不能为空，请提供要向用户显示的提示正文。"
    };
  }
  const kind = VALID_KINDS.has(args.kind) ? args.kind : "info";
  const title = typeof args.title === "string" && args.title.trim() ? args.title.trim() : defaultTitleForKind(kind);
  const silent = args.silent === true;
  const actions = Array.isArray(args.actions) && args.actions.length > 0 ? args.actions.slice(0, MAX_ACTIONS) : void 0;
  const waitSeconds = Number.isInteger(args.wait_seconds) ? Math.max(0, Math.min(MAX_WAIT_SECONDS, args.wait_seconds)) : 0;
  const dedupeKey = typeof args.dedupe_key === "string" && args.dedupe_key.trim() ? args.dedupe_key.trim() : void 0;
  const owner = deps.owner || "default";
  const platform = deps.platform || process.platform;
  const nowFn = typeof deps.now === "function" ? deps.now : () => Date.now();
  const rateLimiter = deps.rateLimiter === null ? null : (deps.rateLimiter || defaultRateLimiter);
  const log = typeof deps.log === "function" ? deps.log : () => {};

  if (deps.isSubagent === true) {
    log(`[windows-notify] suppressed subagent notification owner=${owner} title=${title}`);
    return {
      status: "suppressed",
      reason: "subagent_blocked",
      channel: "subagent_guard",
      title,
      message,
      kind
    };
  }

  if (rateLimiter) {
    const fingerprint = dedupeKey ? `key:${dedupeKey}` : `txt:${title}\u0000${message}\u0000${kind}`;
    const verdict = rateLimiter.checkAndRecord(owner, fingerprint, nowFn());
    if (!verdict.allowed) {
      return {
        status: "suppressed",
        reason: verdict.reason,
        retry_after_ms: verdict.retryAfterMs,
        channel: "rate_guard",
        title,
        message,
        kind
      };
    }
  }

  const vscodeApi = resolveVscode(deps.vscode);
  const executeCommand = typeof deps.executeCommand === "function"
    ? deps.executeCommand
    : (vscodeApi?.commands?.executeCommand ? (...a) => vscodeApi.commands.executeCommand(...a) : null);

  // Tier 1: Electron native Windows Toast via workbench command `allde.notify.os`
  if (executeCommand) {
    const cancelKey = waitSeconds > 0 ? `ai-notify:${crypto.randomUUID()}` : void 0;
    const onAbort = () => {
      if (cancelKey) {
        Promise.resolve(executeCommand("allde.notify.os.clear", { cancelKey })).catch(() => {});
      }
    };
    if (deps.signal) {
      if (deps.signal.aborted) {
        return { status: "error", error_code: "ABORTED", message: "发送提示已取消。" };
      }
      try { deps.signal.addEventListener("abort", onAbort, { once: true }); } catch {}
    }
    try {
      const toastResult = await Promise.resolve(executeCommand("allde.notify.os", {
        title,
        body: message,
        kind,
        silent,
        actions,
        dedupeKey,
        cancelKey,
        keepOnFocus: true,
        wait: waitSeconds > 0,
        timeoutMs: waitSeconds > 0 ? waitSeconds * 1000 : 0,
        keepAliveMs: actions?.length ? Math.max(waitSeconds * 1000, 10 * 60 * 1000) : void 0,
        open: ""
      }));
      if (toastResult && typeof toastResult === "object" && toastResult.supported !== false) {
        if (toastResult.suppressed) {
          return {
            status: "suppressed",
            reason: "dedupe_active",
            channel: "electron_toast",
            title,
            message,
            kind
          };
        }
        const actionIndex = typeof toastResult.actionIndex === "number" ? toastResult.actionIndex : void 0;
        return {
          status: "sent",
          channel: "electron_toast",
          title,
          message,
          kind,
          silent,
          clicked: Boolean(toastResult.clicked || actionIndex !== void 0),
          ...(actionIndex !== void 0 ? { action_index: actionIndex, action: actions?.[actionIndex] } : {}),
          ...(toastResult.timedOut ? { timed_out: true } : {})
        };
      }
      log(`[windows-notify] allde.notify.os returned unsupported; trying fallback`);
    } catch (error) {
      log(`[windows-notify] allde.notify.os failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      if (deps.signal) {
        try { deps.signal.removeEventListener("abort", onAbort); } catch {}
      }
    }
  }

  // Tier 2: Windows native PowerShell WinRT Toast / NotifyIcon fallback (always branded as AllDe)
  if (platform === "win32") {
    const fallbackRunner = typeof deps.windowsFallback === "function" ? deps.windowsFallback : sendWindowsPowerShellToast;
    const icons = resolveAllDeIconPaths({ vscodeApi, appRoot: deps.appRoot });
    const fallbackRes = await fallbackRunner({
      title,
      message,
      kind,
      silent,
      appId: ALLDE_WINDOWS_APP_ID,
      displayName: ALLDE_WINDOWS_DISPLAY_NAME,
      iconPath: icons.iconPath,
      icoPath: icons.icoPath,
      vscodeApi,
      signal: deps.signal
    });
    if (fallbackRes?.ok) {
      return {
        status: "sent",
        channel: fallbackRes.channel || "windows_toast",
        title,
        message,
        kind,
        silent,
        clicked: false,
        ...(waitSeconds > 0 ? { note: "通过 Windows 备用通知通道发送，未等待按钮点击反馈。" } : {})
      };
    }
    log(`[windows-notify] PowerShell fallback failed: ${fallbackRes?.error || "unknown"}`);
  }

  // Tier 3: VS Code in-window notification fallback
  const showWindowMessage = typeof deps.showWindowMessage === "function"
    ? deps.showWindowMessage
    : vscodeApi?.window
      ? (k, text) => {
          const fn = k === "error"
            ? vscodeApi.window.showErrorMessage
            : k === "warning"
              ? vscodeApi.window.showWarningMessage
              : vscodeApi.window.showInformationMessage;
          return fn ? fn(text) : void 0;
        }
      : null;

  if (showWindowMessage) {
    try {
      void Promise.resolve(showWindowMessage(kind, title && title !== "AllDe" ? `${title}：${message}` : message)).catch(() => {});
      return {
        status: "sent",
        channel: "vscode_message",
        title,
        message,
        kind,
        silent,
        clicked: false,
        note: "系统原生 Toast 不可用，已退回 AllDe 窗口内提示。"
      };
    } catch (error) {
      log(`[windows-notify] vscode message fallback failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return {
    status: "error",
    error_code: "NOTIFICATION_UNAVAILABLE",
    message: "当前环境无法发送 Windows 系统通知或窗口提示。"
  };
}

export function formatSendNotificationForModel(result) {
  if (!result || typeof result !== "object") return "发送 Windows 系统提示失败。";
  if (result.status === "error") {
    return `发送 Windows 系统提示失败（${result.error_code || "ERROR"}）：${result.message || "未知错误"}`;
  }
  if (result.status === "suppressed") {
    if (result.reason === "subagent_blocked") {
      return "子代理不允许直接向用户弹出系统通知，已自动跳过。请直接将结果回报给父代理，由主对话统一处理。";
    }
    if (result.reason === "rate_limited") {
      const sec = Math.max(1, Math.ceil((Number(result.retry_after_ms) || 1000) / 1000));
      return `提示已限流跳过（短时间内发送过多），约 ${sec} 秒后可再次发送。`;
    }
    return `相同提示已在近期弹出或尚未关闭，已自动去重跳过（标题：${result.title}）。`;
  }
  const channelLabel = result.channel === "electron_toast"
    ? "Windows 原生通知"
    : result.channel === "windows_toast"
      ? "Windows 原生通知（系统通道）"
      : result.channel === "windows_balloon"
        ? "Windows 系统托盘提示"
        : "AllDe 窗口内提示";
  const parts = [`已发送${channelLabel}：『${result.title}』${result.message}`];
  if (result.action !== void 0) {
    parts.push(`用户点击了按钮「${result.action}」（action_index=${result.action_index}）。`);
  } else if (result.clicked) {
    parts.push("用户已点击该通知并切回 AllDe。");
  } else if (result.timed_out) {
    parts.push("等待点击超时，通知仍保留在 Windows 通知中心。");
  }
  if (result.note) parts.push(result.note);
  return parts.join(" ");
}

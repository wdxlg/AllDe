// software-manager.mjs — AllDe 动态软件与运行环境管理中心（零硬编码静态清单）
// 数据全部实时来自三路真实动态源：
// 1. 本机已安装 Skill (SKILL.md + scripts/) 与自定义工具实时依赖扫描 + winget 动态反查包标识
// 2. 线上远程软件清单源实时拉取与同步（默认拉取上游 GitHub 最新定义，支持自定义增删远程 JSON/JS 源，本地仅作离线缓存）
// 3. 本机 winget 实时全库搜索（winget search）与本机已装/可用更新实时扫描（winget list）
// 所有已探测或新安装的软件目录自动实时热注入进程与托管终端 PATH，免重启即刻可用。

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

export const DEFAULT_REMOTE_MANIFEST_URLS = [
  "https://raw.githubusercontent.com/wbohui123-sys/blueprint/main/blueprint/packages/studio/src/%E8%BD%AF%E4%BB%B6.js"
];

const GITHUB_RAW_MIRRORS = [
  (u) => u,
  (u) => (u.startsWith("https://raw.githubusercontent.com/") ? `https://ghfast.top/${u}` : null)
];

// Shell builtins / POSIX coreutils / AllDe-bundled tools (git, bash) that should NEVER be treated as external missing software
const IGNORED_SHELL_COMMANDS = new Set([
  "sh", "bash", "zsh", "pwsh", "powershell", "cmd", "git",
  "cd", "pwd", "ls", "dir", "mkdir", "rmdir", "rm", "del", "cp", "copy", "mv", "move",
  "cat", "type", "head", "tail", "less", "more", "grep", "egrep", "fgrep", "sed", "awk",
  "tr", "cut", "sort", "uniq", "wc", "find", "xargs", "chmod", "chown", "touch", "ln",
  "tar", "gzip", "gunzip", "zip", "unzip", "curl", "wget", "ssh", "scp",
  "echo", "printf", "read", "test", "true", "false", "yes", "sleep", "wait", "kill", "pkill",
  "export", "unset", "source", "set", "env", "local", "declare", "readonly", "shift", "eval", "exec",
  "if", "then", "else", "elif", "fi", "for", "in", "while", "until", "do", "done", "case", "esac",
  "function", "return", "exit", "break", "continue", "trap",
  "command", "which", "where", "whereis", " hash", "alias", "nohup", "time", "timeout",
  "basename", "dirname", "realpath", "readlink", "mktemp", "stat", "file", "lipo", "otool", "nm", "strings", "ldd", "objdump",
  "sudo", "su", "apt", "apt-get", "yum", "dnf", "apk", "pacman", "brew", "winget", "choco", "scoop",
  "open", "start", "xdg-open", "pbcopy", "pbpaste", "clip", "printenv",
  "security", "codesign", "xcrun", "xcodebuild", "sips", "osascript", "launchctl", "plutil", "spctl", "xattr",
  "fc-list", "heif-convert", "systemctl", "journalctl", "ldconfig"
]);

// Canonical runtime command normalization (maps sub-tools/aliases to primary executable + package hint, NOT a static catalog)
const COMMAND_FAMILY_NORMALIZE = {
  python3: { command: "python", query: "Python.Python.3.12", label: "Python" },
  python: { command: "python", query: "Python.Python.3.12", label: "Python" },
  pip: { command: "python", query: "Python.Python.3.12", label: "Python" },
  pip3: { command: "python", query: "Python.Python.3.12", label: "Python" },
  node: { command: "node", query: "OpenJS.NodeJS.LTS", label: "Node.js" },
  npm: { command: "node", query: "OpenJS.NodeJS.LTS", label: "Node.js" },
  npx: { command: "node", query: "OpenJS.NodeJS.LTS", label: "Node.js" },
  pnpm: { command: "pnpm", query: "pnpm.pnpm", label: "pnpm" },
  uvx: { command: "uv", query: "astral-sh.uv", label: "uv" },
  rustc: { command: "cargo", query: "Rustlang.Rustup", label: "Rust (cargo)" },
  gs: { command: "gs", winCommand: "gswin64c", aliasPkg: "ghostscript", label: "Ghostscript" },
  gswin64c: { command: "gs", winCommand: "gswin64c", aliasPkg: "ghostscript", label: "Ghostscript" },
  magick: { command: "magick", aliasPkg: "imagemagick", query: "ImageMagick.ImageMagick", label: "ImageMagick" },
  pdftoppm: { command: "pdftoppm", aliasPkg: "poppler", query: "oschwartz10612.Poppler", label: "Poppler" },
  pdftotext: { command: "pdftotext", aliasPkg: "poppler", query: "oschwartz10612.Poppler", label: "Poppler" },
  pdfinfo: { command: "pdftoppm", aliasPkg: "poppler", query: "oschwartz10612.Poppler", label: "Poppler" },
  pdfimages: { command: "pdftoppm", aliasPkg: "poppler", query: "oschwartz10612.Poppler", label: "Poppler" },
  soffice: { command: "soffice", aliasPkg: "libreoffice", query: "TheDocumentFoundation.LibreOffice", label: "LibreOffice" },
  libreoffice: { command: "soffice", aliasPkg: "libreoffice", query: "TheDocumentFoundation.LibreOffice", label: "LibreOffice" }
};

export function commandNameOf(row, platform = process.platform) {
  if (platform === "win32" && row?.winCommand) return row.winCommand;
  return row?.command || "";
}

function canExecute(filePath, platform = process.platform) {
  if (!filePath || typeof filePath !== "string") return false;
  try {
    if (platform === "win32") {
      fs.accessSync(filePath);
      try {
        const st = fs.statSync(filePath);
        if (st.isDirectory()) return false;
      } catch {
        // WindowsApps execution aliases may fail statSync while still being valid executables.
      }
      return true;
    }
    if (!fs.statSync(filePath).isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function expandWildcardSegments(baseDir, segments) {
  if (!baseDir || typeof baseDir !== "string") return [];
  let dirs = [baseDir];
  for (const seg of segments || []) {
    if (!seg.includes("*")) {
      dirs = dirs.map((d) => path.join(d, seg));
      continue;
    }
    const re = new RegExp(
      "^" + seg.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*") + "$",
      "i"
    );
    dirs = dirs.flatMap((dir) => {
      try {
        return fs.readdirSync(dir)
          .filter((name) => re.test(name))
          .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
          .map((name) => path.join(dir, name));
      } catch {
        return [];
      }
    });
    if (!dirs.length) return [];
  }
  return dirs;
}

/**
 * Generic Windows installation location probe: checks PATH, WinGet Links, WindowsApps, ~/.local/bin,
 * explicit winLocations (from remote manifest), AND generic WinGetPackages / ProgramFiles / LocalAppData\Programs patterns!
 */
export function findSoftwareExecutable(command, env = process.env, { platform = process.platform, winLocations = [], wingetId = "", customPath = "" } = {}) {
  if (customPath && typeof customPath === "string") {
    const trimmed = customPath.trim();
    if (trimmed && canExecute(trimmed, platform)) return path.resolve(trimmed);
  }
  if (!command || typeof command !== "string") return null;
  const home = env.USERPROFILE || env.HOME || os.homedir();
  const delim = platform === "win32" ? ";" : ":";
  const joinPlatform = platform === "win32" ? path.win32.join : path.posix.join;
  const isAbs = platform === "win32" ? path.win32.isAbsolute : path.posix.isAbsolute;

  if (platform === "win32") {
    const localAppData = env.LOCALAPPDATA || joinPlatform(home, "AppData", "Local");
    const rawPath = env.PATH || env.Path || "";
    const searchDirs = [
      ...rawPath.split(delim).map((s) => s.trim()).filter(Boolean),
      joinPlatform(localAppData, "Microsoft", "WinGet", "Links"),
      joinPlatform(localAppData, "Microsoft", "WindowsApps"),
      joinPlatform(home, ".local", "bin"),
      joinPlatform(home, ".cargo", "bin"),
      joinPlatform(home, ".bun", "bin"),
      joinPlatform(home, ".deno", "bin")
    ];
    const hasExt = /\.[a-z0-9]+$/i.test(command);
    const exts = hasExt
      ? [""]
      : (env.PATHEXT || ".COM;.EXE;.BAT;.CMD")
          .split(";")
          .map((x) => x.trim())
          .filter(Boolean);
    const seen = new Set();
    for (const dir of searchDirs) {
      if (!isAbs(dir)) continue;
      const key = dir.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      for (const ext of exts) {
        const candidate = joinPlatform(dir, command + ext);
        if (canExecute(candidate, platform)) return candidate;
      }
    }

    const exeName = hasExt ? command : `${command}.exe`;
    const roots = {
      ProgramFiles: env.ProgramFiles || "C:\\Program Files",
      ProgramFilesX86: env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
      LOCALAPPDATA: localAppData,
      USERPROFILE: home,
      WinGetPackages: joinPlatform(localAppData, "Microsoft", "WinGet", "Packages")
    };

    const dynamicWinLocs = [...(winLocations || [])];
    if (wingetId) {
      dynamicWinLocs.push(
        { root: "WinGetPackages", segments: [`${wingetId}_*`, exeName] },
        { root: "WinGetPackages", segments: [`${wingetId}_*`, "*", exeName] },
        { root: "WinGetPackages", segments: [`${wingetId}_*`, "*", "bin", exeName] },
        { root: "WinGetPackages", segments: [`${wingetId}_*`, "*", "Library", "bin", exeName] }
      );
    }
    dynamicWinLocs.push(
      { root: "ProgramFiles", segments: [`*${command}*`, exeName] },
      { root: "ProgramFiles", segments: [`*${command}*`, "bin", exeName] },
      { root: "ProgramFiles", segments: ["LibreOffice", "program", exeName] },
      { root: "LOCALAPPDATA", segments: ["Programs", `*${command}*`, exeName] }
    );

    for (const loc of dynamicWinLocs) {
      const base = roots[loc?.root];
      if (!base) continue;
      for (const candidate of expandWildcardSegments(base, loc.segments)) {
        if (canExecute(candidate, platform)) return candidate;
      }
    }
    return null;
  }

  const searchDirs = [
    ...(env.PATH || "").split(delim).map((s) => s.trim()).filter(Boolean),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    joinPlatform(home, ".local", "bin"),
    joinPlatform(home, ".npm-global", "bin"),
    joinPlatform(home, ".cargo", "bin")
  ];
  const seen = new Set();
  for (const dir of searchDirs) {
    if (!isAbs(dir) || seen.has(dir)) continue;
    seen.add(dir);
    const candidate = joinPlatform(dir, command);
    if (canExecute(candidate, platform)) return candidate;
  }
  return null;
}

// ── Dynamic Remote Manifest Parser (supports both Blueprint 软件.js source and generic JSON arrays) ──
function parseBlueprintWinLocations(winBody) {
  const locs = [];
  if (!winBody) return locs;
  const parseArgs = (rawArgs) =>
    [...rawArgs.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);

  for (const m of winBody.matchAll(/包目录\(([^)]+)\)/g)) {
    const args = parseArgs(m[1]);
    if (args.length >= 2) {
      locs.push({ root: "WinGetPackages", segments: [`${args[0]}_*`, ...args.slice(1)] });
    }
  }
  for (const m of winBody.matchAll(/程序目录\(([^)]+)\)/g)) {
    const args = parseArgs(m[1]);
    if (args.length >= 1) {
      locs.push({ root: "ProgramFiles", segments: args });
    }
  }
  for (const m of winBody.matchAll(/\{\s*在\s*:\s*['"]([^'"]+)['"]\s*,\s*段\s*:\s*\[([^\]]+)\]\s*\}/g)) {
    const rootName = m[1];
    const args = parseArgs(m[2]);
    if (rootName && args.length) {
      locs.push({ root: rootName, segments: args });
    }
  }
  return locs;
}

export function parseRemoteSoftwareManifest(rawText, sourceUrl = "") {
  const text = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  // 1. Try JSON manifest ({ items: [...] } or [...])
  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed?.software) ? parsed.software : [];
      return arr
        .map((r) => {
          if (!r || typeof r !== "object") return null;
          const command = String(r.command || "").trim();
          const wingetId = String(r.wingetId || r.id || "").trim();
          const key = String(r.key || wingetId || command).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
          if (!key) return null;
          return {
            key,
            category: String(r.category || "远程推荐").trim(),
            name: String(r.name || key).trim(),
            desc: String(r.desc || r.description || "").trim(),
            command,
            winCommand: String(r.winCommand || command).trim(),
            wingetId,
            brewPkg: String(r.brewPkg || key).trim(),
            brewCask: Boolean(r.brewCask || r.cask),
            winLocations: Array.isArray(r.winLocations) ? r.winLocations : [],
            sourceUrl
          };
        })
        .filter(Boolean);
    } catch {
      // Fall through to JS source parser
    }
  }

  // 2. Parse Blueprint `软件.js` 软(...) declarations dynamically
  const out = [];
  const entryRe = /软\(\s*['"]([^'"]+)['"]\s*,\s*(?:\(\)\s*=>\s*译\(['"]([^'"]+)['"]\)|['"]([^'"]+)['"])\s*,\s*['"]([^'"]+)['"]\s*,\s*(?:\(\)\s*=>\s*译\(['"]([^'"]+)['"]\)|['"]([^'"]+)['"])\s*,\s*['"]([^'"]+)['"]\s*,\s*['"]([^'"]+)['"]\s*(?:,\s*(true|false))?(?:\s*,\s*\{([\s\S]*?)\}\s*\)|\s*\))/g;
  let m;
  while ((m = entryRe.exec(text)) !== null) {
    const key = m[1].trim();
    const category = (m[2] ?? m[3] ?? "常用工具").trim();
    const name = m[4].trim();
    const desc = (m[5] ?? m[6] ?? "").trim();
    const command = m[7].trim();
    const brewPkg = m[8].trim();
    const brewCask = m[9] === "true";
    const winBody = m[10] || "";
    const idMatch = /\bid\s*:\s*['"]([^'"]+)['"]/.exec(winBody);
    const cmdMatch = /\b命令\s*:\s*['"]([^'"]+)['"]/.exec(winBody);
    out.push({
      key,
      category,
      name,
      desc,
      command,
      winCommand: cmdMatch ? cmdMatch[1].trim() : command,
      wingetId: idMatch ? idMatch[1].trim() : "",
      brewPkg,
      brewCask,
      winLocations: parseBlueprintWinLocations(winBody),
      sourceUrl
    });
  }
  return out;
}

// ── Live SKILL.md & Bundled Scripts Dependency Scanner ──
function parseFrontmatterBlock(raw) {
  const text = String(raw || "").replace(/^\uFEFF/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
  if (!m) return { frontmatter: "", body: text, name: "", disabled: false };
  const fm = m[1];
  const nameMatch = /^name\s*:\s*['"]?([^\r\n'"]+)['"]?/m.exec(fm);
  const disMatch = /^disable-model-invocation\s*:\s*(true|yes|1)\b/im.exec(fm);
  return {
    frontmatter: fm,
    body: text.slice(m[0].length),
    name: nameMatch ? nameMatch[1].trim() : "",
    disabled: Boolean(disMatch)
  };
}

function normalizePkgToken(tok) {
  let s = String(tok || "").trim().replace(/^['"]|['"]$/g, "");
  if (!s || s.startsWith("-") || s.includes("/") || s.includes("\\") || s.includes("$") || s.includes("=")) return "";
  s = s.replace(/@[^\s]+$/, "");
  s = s.replace(/-(?:utils|bin|cli)$/i, "");
  if (!/^[A-Za-z0-9][A-Za-z0-9._+-]{1,48}$/.test(s)) return "";
  if (IGNORED_SHELL_COMMANDS.has(s.toLowerCase())) return "";
  return s;
}

export function extractSkillDependencies(rawMarkdown, skillDir = "") {
  const { frontmatter, body } = parseFrontmatterBlock(rawMarkdown);
  // Map canonicalKey -> { token, command, wingetId, brewPkg, reason }
  const found = new Map();

  const recordDep = ({ token, command = "", wingetId = "", brewPkg = "", reason = "" }) => {
    const rawKey = (command || brewPkg || token || wingetId).toLowerCase();
    if (!rawKey || IGNORED_SHELL_COMMANDS.has(rawKey)) return;
    const norm = COMMAND_FAMILY_NORMALIZE[rawKey];
    const finalCmd = norm?.command || command || (wingetId ? "" : rawKey);
    const mapKey = (norm?.aliasPkg || finalCmd || wingetId || rawKey).toLowerCase();
    if (IGNORED_SHELL_COMMANDS.has(mapKey)) return;

    const prev = found.get(mapKey) || { key: mapKey, label: norm?.label || "", command: finalCmd, winCommand: norm?.winCommand || "", wingetId: "", brewPkg: "", query: norm?.query || "", reasons: new Set() };
    if (finalCmd && !prev.command) prev.command = finalCmd;
    if (norm?.winCommand && !prev.winCommand) prev.winCommand = norm.winCommand;
    if (wingetId && !prev.wingetId) prev.wingetId = wingetId;
    if (brewPkg && !prev.brewPkg) prev.brewPkg = brewPkg;
    if (reason) prev.reasons.add(reason);
    found.set(mapKey, prev);
  };

  // 1. YAML Frontmatter explicit bins / requires / software / dependencies
  if (frontmatter) {
    for (const inlineList of frontmatter.matchAll(/(?:bins|software|requires_bins)\s*:\s*\[([^\]]+)\]/gi)) {
      for (const item of inlineList[1].split(",")) {
        const clean = normalizePkgToken(item);
        if (clean) recordDep({ token: clean, command: clean, reason: "SKILL.md 声明依赖" });
      }
    }
    const lines = frontmatter.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*(?:bins|software)\s*:\s*$/i.test(lines[i])) {
        while (i + 1 < lines.length && /^\s*-\s*(\S+)/.test(lines[i + 1])) {
          const item = /^\s*-\s*(\S+)/.exec(lines[++i])[1];
          const clean = normalizePkgToken(item);
          if (clean) recordDep({ token: clean, command: clean, reason: "SKILL.md 声明依赖" });
        }
      }
    }
  }

  // 2. Fenced code blocks: shell-tagged blocks OR untagged blocks (untagged blocks require CLI flag/subcommand signature to avoid prose)
  const codeFences = [...body.matchAll(/```([a-zA-Z0-9_-]*)[ \t]*\r?\n([\s\S]*?)```/g)];

  for (const fence of codeFences) {
    const lang = (fence[1] || "").toLowerCase();
    const isShellTagged = /^(?:bash|sh|shell|zsh|powershell|ps1|cmd|bat|console)$/.test(lang);
    const isUntagged = lang === "";
    if (!isShellTagged && !isUntagged) continue;

    for (const rawLine of fence[2].split(/\r?\n/)) {
      const line = rawLine.trim().replace(/^\$\s+/, "");
      if (!line || line.startsWith("#") || line.startsWith("//")) continue;

      // 2a. Explicit winget install
      const wgMatch = /\bwinget\s+install\b([^\r\n;|]+)/i.exec(line);
      if (wgMatch) {
        const idFlag = /--id\s+(['"]?)([A-Za-z0-9._+-]+)\1/i.exec(wgMatch[1]);
        if (idFlag) {
          recordDep({ token: idFlag[2], wingetId: idFlag[2], reason: `winget install ${idFlag[2]}` });
          continue;
        }
      }

      // 2b. Explicit brew / scoop / choco / apt-get install
      const pmMatch = /^(?:sudo\s+)?(brew|scoop|choco|apt-get|apt)\s+install\b([^\r\n;|&#]+)/i.exec(line);
      if (pmMatch) {
        const pm = pmMatch[1].toLowerCase();
        const rest = pmMatch[2].trim();
        for (const tok of rest.split(/\s+/)) {
          if (tok.startsWith("-")) continue;
          const clean = normalizePkgToken(tok);
          if (!clean) continue;
          if (/^lib[a-z0-9-]+(?:-dev|\d+)$/i.test(clean)) continue;
          recordDep({
            token: clean,
            brewPkg: pm === "brew" ? clean : "",
            command: clean,
            reason: `${pm} install ${clean}`
          });
        }
        continue;
      }

      // 2c. Direct external command invocations at start of statement
      if (/^command\s+-v\b/.test(line)) continue;
      const cleanedStmt = line.replace(/^(?:[A-Z_][A-Z0-9_]*=(?:"[^"]*"|'[^']*'|[^\s]+)\s+)+/, "");
      const cmdMatch = /^(?:sudo\s+)?([a-z][a-z0-9_-]{1,24})\s+(.+)$/.exec(cleanedStmt);
      if (cmdMatch) {
        const cmd = cmdMatch[1];
        const argsRest = cmdMatch[2].trim();
        // In untagged fences, require clear CLI syntax (-flag, $VAR, or known CLI subcommands/paths) so English prose is never matched
        const looksLikeCliArgs = isShellTagged || /^(?:-[A-Za-z-]|--[a-z]|\$[A-Za-z_{]|(?:pip|run|exec|install|build|convert|render)\b|[A-Za-z0-9_./\\-]+\.(?:py|js|mjs|sh|pdf|docx|pptx|xlsx|png|jpg|svg|mp4|mp3|wav|blend|scad)\b)/.test(argsRest);
        if (looksLikeCliArgs && !IGNORED_SHELL_COMMANDS.has(cmd)) {
          recordDep({ token: cmd, command: cmd, reason: `调用命令 ${cmd}` });
        }
      }
    }
  }

  // 3. Scan bundled helper scripts (e.g. slides/scripts/*.py calling soffice / pdftoppm via subprocess or shutil.which)
  if (skillDir) {
    const scriptsDir = path.join(skillDir, "scripts");
    try {
      if (fs.existsSync(scriptsDir) && fs.statSync(scriptsDir).isDirectory()) {
        for (const f of fs.readdirSync(scriptsDir).slice(0, 20)) {
          if (!/\.(?:py|sh|mjs|js)$/i.test(f)) continue;
          const p = path.join(scriptsDir, f);
          const st = fs.statSync(p);
          if (!st.isFile() || st.size > 128 * 1024) continue;
          const code = fs.readFileSync(p, "utf8");
          for (const m of code.matchAll(/(?:which|find_executable)\(\s*['"]([a-z][a-z0-9_-]{1,24})['"]\s*\)/g)) {
            const cmd = m[1];
            if (!IGNORED_SHELL_COMMANDS.has(cmd)) recordDep({ token: cmd, command: cmd, reason: `脚本 ${f} 检测 ${cmd}` });
          }
          for (const m of code.matchAll(/(?:subprocess\.(?:run|Popen|check_output|call))\(\s*\[\s*['"]([a-z][a-z0-9_-]{1,24})['"]/g)) {
            const cmd = m[1];
            if (!IGNORED_SHELL_COMMANDS.has(cmd)) recordDep({ token: cmd, command: cmd, reason: `脚本 ${f} 调用 ${cmd}` });
          }
        }
      }
    } catch {}
  }

  return [...found.values()].map((x) => ({
    key: x.key,
    label: x.label,
    command: x.command,
    winCommand: x.winCommand || x.command,
    wingetId: x.wingetId,
    brewPkg: x.brewPkg,
    query: x.query || x.wingetId || x.brewPkg || x.command,
    reasons: [...x.reasons]
  }));
}

export function scanInstalledSkillsDependencies({ skillRoots = [], disabledSkills = [] } = {}) {
  const offSet = new Set((disabledSkills || []).map((s) => String(s).toLowerCase()));
  const seenSkillNames = new Set();
  const depMap = new Map(); // key -> { key, label, command, wingetId, brewPkg, query, skills: [{ name, source, enabled, reasons }] }
  let scannedSkillCount = 0;

  const visitSkillDir = (dir, fallbackName, sourceLabel) => {
    const file = ["SKILL.md", "skill.md", "Skill.md"].map((n) => path.join(dir, n)).find((f) => fs.existsSync(f));
    if (!file) return false;
    let raw = "";
    try { raw = fs.readFileSync(file, "utf8"); } catch { return true; }
    const parsed = parseFrontmatterBlock(raw);
    const skillName = parsed.name || fallbackName;
    const normSkill = skillName.toLowerCase();
    if (seenSkillNames.has(normSkill)) return true; // Higher-priority skill wins, matching ai-plugins.mjs
    seenSkillNames.add(normSkill);
    scannedSkillCount++;

    const enabled = !parsed.disabled && !offSet.has(normSkill);
    const deps = extractSkillDependencies(raw, dir);
    for (const d of deps) {
      const entry = depMap.get(d.key) || {
        key: d.key,
        label: d.label || "",
        command: d.command || "",
        winCommand: d.winCommand || d.command || "",
        wingetId: d.wingetId || "",
        brewPkg: d.brewPkg || "",
        query: d.query || d.key,
        skills: []
      };
      if (d.command && !entry.command) entry.command = d.command;
      if (d.wingetId && !entry.wingetId) entry.wingetId = d.wingetId;
      if (d.brewPkg && !entry.brewPkg) entry.brewPkg = d.brewPkg;
      if (!entry.skills.some((s) => s.name === skillName)) {
        entry.skills.push({ name: skillName, source: sourceLabel, enabled, reasons: d.reasons });
      }
      depMap.set(d.key, entry);
    }
    return true;
  };

  for (const rootSpec of skillRoots) {
    const rootDir = typeof rootSpec === "string" ? rootSpec : rootSpec?.dir;
    const label = typeof rootSpec === "string" ? rootSpec : rootSpec?.label || rootDir;
    if (!rootDir || !fs.existsSync(rootDir)) continue;
    let entries = [];
    try { entries = fs.readdirSync(rootDir, { withFileTypes: true }); } catch { continue; }
    for (const ent of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (ent.name.startsWith(".")) continue;
      const full = path.join(rootDir, ent.name);
      let isDirectory = ent.isDirectory();
      if (ent.isSymbolicLink()) {
        try { isDirectory = fs.statSync(full).isDirectory(); } catch { continue; }
      }
      if (!isDirectory) continue;
      if (!visitSkillDir(full, ent.name, label)) {
        // One level nested check (same as ai-plugins.mjs)
        try {
          for (const sub of fs.readdirSync(full, { withFileTypes: true })) {
            if (!sub.name.startsWith(".") && sub.isDirectory()) {
              visitSkillDir(path.join(full, sub.name), sub.name, label);
            }
          }
        } catch {}
      }
    }
  }

  return {
    scannedSkillCount,
    dependencies: [...depMap.values()]
  };
}

// ── East Asian visual width helpers for fixed-column winget CLI tables ──
function charVisualWidth(code) {
  if (code <= 0x1f || (code >= 0x7f && code <= 0x9f)) return 0;
  if (
    (code >= 0x1100 && code <= 0x115f) ||
    code === 0x2329 ||
    code === 0x232a ||
    (code >= 0x2e80 && code <= 0x3247 && code !== 0x303f) ||
    (code >= 0x3250 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0xa4c6) ||
    (code >= 0xa960 && code <= 0xa97c) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe10 && code <= 0xfe19) ||
    (code >= 0xfe30 && code <= 0xfe6b) ||
    (code >= 0xff01 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x1f300 && code <= 0x1faff) ||
    (code >= 0x20000 && code <= 0x3fffd)
  ) {
    return 2;
  }
  return 1;
}

export function stringVisualWidth(str) {
  let w = 0;
  for (const ch of String(str || "")) {
    w += charVisualWidth(ch.codePointAt(0));
  }
  return w;
}

function sliceByVisualCol(str, startCol, endCol = Infinity) {
  let col = 0;
  let out = "";
  for (const ch of String(str || "")) {
    const w = charVisualWidth(ch.codePointAt(0));
    if (col + w > startCol && col < endCol) {
      out += ch;
    }
    col += w;
    if (col >= endCol) break;
  }
  return out.trim();
}

function cleanCrLine(rawLine) {
  const parts = String(rawLine || "").split("\r");
  for (let i = parts.length - 1; i >= 0; i--) {
    const stripped = parts[i].replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
    if (stripped.trim()) return stripped;
  }
  return "";
}

export function parseWingetTable(rawText) {
  const lines = String(rawText || "")
    .split(/\n/)
    .map(cleanCrLine)
    .filter(Boolean);
  let dividerIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^-{12,}\s*$/.test(lines[i])) {
      dividerIdx = i;
      break;
    }
  }
  if (dividerIdx < 1) return [];
  const headerLine = lines[dividerIdx - 1];
  const tokens = [];
  const tokenRe = /\S+/g;
  let m;
  while ((m = tokenRe.exec(headerLine)) !== null) {
    const prefix = headerLine.slice(0, m.index);
    tokens.push({
      label: m[0],
      col: stringVisualWidth(prefix)
    });
  }
  if (tokens.length < 2) return [];

  const roleOf = (label) => {
    const lo = label.toLowerCase();
    if (lo === "id" || label === "标识符") return "id";
    if (lo === "name" || label === "名称") return "name";
    if (lo === "version" || label === "版本") return "version";
    if (lo === "available" || label === "可用") return "available";
    if (lo === "match" || label === "匹配") return "match";
    if (lo === "source" || label === "源") return "source";
    return lo;
  };

  const cols = tokens.map((t, idx) => ({
    role: roleOf(t.label),
    start: t.col,
    end: idx + 1 < tokens.length ? tokens[idx + 1].col : Infinity
  }));
  if (!cols.some((c) => c.role === "id")) return [];

  const rows = [];
  for (let i = dividerIdx + 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || /^[-—]{5,}$/.test(line.trim())) continue;
    if (/^<.+>$/.test(line.trim()) || /^\d+\s+upgrades?\s+available/i.test(line.trim()) || /个可用升级|结果限制/.test(line)) continue;
    const obj = { name: "", id: "", version: "", available: "", match: "", source: "" };
    for (const c of cols) {
      if (Object.hasOwn(obj, c.role)) {
        obj[c.role] = sliceByVisualCol(line, c.start, c.end);
      }
    }
    if (!obj.id || /\s/.test(obj.id) || obj.id.length < 2) continue;
    if (!/^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(obj.id)) continue;
    rows.push(obj);
  }
  return rows;
}

export function parseWingetProgress(chunkText, prev = {}) {
  const state = {
    percent: typeof prev.percent === "number" ? prev.percent : null,
    phase: prev.phase || "",
    detail: prev.detail || ""
  };
  const pieces = String(chunkText || "")
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
    .split(/[\r\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !/^[-\\|/]+$/.test(s) && !/^[█▒░▪▫#=-]{4,}$/.test(s));

  for (const line of pieces) {
    const pctMatch = /(\d{1,3})\s*%/.exec(line);
    if (pctMatch) {
      const p = Number(pctMatch[1]);
      if (p >= 0 && p <= 100) state.percent = p;
    }
    const sizeMatch = /(\d+(?:\.\d+)?\s*[KMGT]?B\s*\/\s*\d+(?:\.\d+)?\s*[KMGT]?B)/i.exec(line);
    if (sizeMatch) state.detail = sizeMatch[1];

    if (/正在下载|Downloading/i.test(line)) state.phase = "正在下载安装包";
    else if (/验证.*哈希|Verified installer hash|Verifying/i.test(line)) { state.phase = "正在校验安装包"; state.percent = 100; }
    else if (/正在启动程序包安装|Starting package install|Installing/i.test(line)) state.phase = "正在静默安装";
    else if (/正在启动程序包卸载|Starting package uninstall|Uninstalling/i.test(line)) state.phase = "正在卸载";
    else if (/已成功安装|Successfully installed/i.test(line)) { state.phase = "安装完成"; state.percent = 100; }
    else if (/已成功卸载|Successfully uninstalled/i.test(line)) { state.phase = "卸载完成"; state.percent = 100; }
    else if (/找不到|No package found/i.test(line)) state.phase = "未找到匹配包";
  }
  return { state, lines: pieces };
}

function humanizeInstallFailure(code, tailLines, toolName = "winget") {
  const joined = (tailLines || []).join("\n").trim();
  if (/0x80072ee7|0x80072efd|Could not resolve host|Failed to connect|Connection timed out|InternetOpenUrl/i.test(joined)) {
    return "网络连接超时或无法访问下载源，请检查网络或代理后点击重试。";
  }
  if (/0x8a150011|hash does not match|哈希不匹配/i.test(joined)) {
    return "安装包哈希校验不匹配（下载损坏或源缓存未刷新），请稍后重试。";
  }
  if (/0x8a150014|No applicable installer|找不到适用的安装程序/i.test(joined)) {
    return "当前系统架构没有匹配的安装程序包。";
  }
  if (/0x80070005|Access is denied|拒绝访问|administrator|管理员/i.test(joined)) {
    return "安装程序需要系统管理员权限，请在系统 UAC 弹窗中点击允许后重试。";
  }
  if (/another installation is already in progress|0x80070652|正在进行另一项安装/i.test(joined)) {
    return "Windows 正在运行另一个安装程序（MSI 锁占用），请等待其完成后重试。";
  }
  if (/No installed package found|找不到已安装的程序包/i.test(joined)) {
    return "未通过 winget 找到该软件的安装记录（可能是手动解压安装的绿色版）。";
  }
  if (/already installed|已安装.*且没有可用的适用升级|No available upgrade/i.test(joined)) {
    return "该软件已是最新版本，无需重复安装或升级。";
  }
  const cleanTail = (tailLines || []).filter((l) => l.length > 1).slice(-5).join("\n");
  return cleanTail || `${toolName} 退出码 ${code}`;
}

function defaultConfigFile() {
  return path.join(os.homedir(), ".allde", "software.json");
}

function defaultCacheFile() {
  return path.join(os.homedir(), ".allde", "software-cache.json");
}

function normalizeExtraItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const wingetId = String(raw.wingetId || "").trim().slice(0, 128);
  const command = String(raw.command || "").trim().slice(0, 64);
  const rawKey = String(raw.key || wingetId || command).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!rawKey) return null;
  const name = String(raw.name || wingetId || command || rawKey).trim().slice(0, 80);
  return {
    key: rawKey.slice(0, 80),
    category: String(raw.category || "自选与扩展").trim().slice(0, 40),
    name,
    desc: String(raw.desc || (wingetId ? `通过 winget 纳入管理 (${wingetId})` : "用户登记的本地命令行工具")).trim().slice(0, 240),
    command,
    winCommand: String(raw.winCommand || command).trim().slice(0, 64),
    wingetId,
    brewPkg: String(raw.brewPkg || "").trim().slice(0, 80),
    brewCask: false,
    winLocations: [],
    userAdded: true
  };
}

function defaultSkillRootsResolver(env = process.env) {
  if (typeof globalThis.__alldeListSkillDirs === "function") {
    try {
      const dynamicRoots = globalThis.__alldeListSkillDirs();
      if (Array.isArray(dynamicRoots) && dynamicRoots.length) return dynamicRoots;
    } catch {}
  }
  const home = env.USERPROFILE || env.HOME || os.homedir();
  const roots = [];
  const wsRoot = globalThis.__ocActiveFolder?.()?.uri?.fsPath || "";
  if (wsRoot) {
    for (const sub of [".allde/skills", ".claude/skills", ".agents/skills"]) {
      roots.push({ label: `工作区 · ${sub.split("/")[0]}`, dir: path.join(wsRoot, ...sub.split("/")) });
    }
  }
  roots.push(
    { label: "用户 · ~/.allde", dir: path.join(home, ".allde", "skills") },
    { label: "用户 · ~/.claude", dir: path.join(home, ".claude", "skills") },
    { label: "用户 · ~/.agents", dir: path.join(home, ".agents", "skills") }
  );
  const selfDir = typeof __dirname === "string" ? __dirname : (import.meta.dirname || ".");
  const candidateDefaults = [
    path.resolve(selfDir, "..", "defaults", "skills"),
    path.resolve(selfDir, "..", "..", "defaults", "skills")
  ];
  for (const d of candidateDefaults) {
    if (fs.existsSync(d)) {
      roots.push({ label: "内置 · Skill 中心", dir: d });
      break;
    }
  }
  // Enabled plugins ~/.allde/plugins/*/skills
  const pluginsDir = path.join(home, ".allde", "plugins");
  try {
    if (fs.existsSync(pluginsDir)) {
      let disabledPlugins = new Set();
      try {
        const st = JSON.parse(fs.readFileSync(path.join(home, ".allde", "ai-plugins.json"), "utf8"));
        if (Array.isArray(st?.disabledPlugins)) disabledPlugins = new Set(st.disabledPlugins);
      } catch {}
      for (const name of fs.readdirSync(pluginsDir)) {
        if (name.startsWith(".") || disabledPlugins.has(name)) continue;
        const sd = path.join(pluginsDir, name, "skills");
        if (fs.existsSync(sd)) roots.push({ label: `插件 · ${name}`, dir: sd });
      }
    }
  } catch {}
  return roots;
}

function readDisabledSkillsList(env = process.env) {
  try {
    const home = env.USERPROFILE || env.HOME || os.homedir();
    const st = JSON.parse(fs.readFileSync(path.join(home, ".allde", "ai-plugins.json"), "utf8"));
    return Array.isArray(st?.disabledSkills) ? st.disabledSkills : [];
  } catch {
    return [];
  }
}

export function createSoftwareManager({
  env = process.env,
  platform = process.platform,
  configFile = defaultConfigFile(),
  cacheFile = defaultCacheFile(),
  spawnImpl = spawn,
  fetchImpl = globalThis.fetch,
  getSkillRoots = () => defaultSkillRootsResolver(env),
  getDisabledSkills = () => readDisabledSkillsList(env),
  defaultManifestUrls = DEFAULT_REMOTE_MANIFEST_URLS,
  injectProcessPath = true,
  onPathChanged = null
} = {}) {
  const isWin = platform === "win32";
  const managerToolName = isWin ? "winget" : "Homebrew";

  const tasks = new Map();
  const queue = [];
  const waiters = new Map();
  const listeners = new Set();

  let activeTaskKey = null;
  let activeChild = null;
  let emitTimer = null;
  let activeSearchAbort = null;
  let syncingManifest = false;
  let resolvingSkillPkgs = false;
  let disposed = false;
  let manifestError = "";
  let installedScanner = { checking: false, at: 0, error: "", items: [] };
  let upgradesCache = { at: 0, checking: false, error: "", items: [], byId: new Map() };
  let lastInjectedDirsSig = "";
  const fsWatchers = [];
  let watchDebounce = null;

  // Load persisted cache (remote manifests + resolved winget package metadata for skill commands)
  function loadCache() {
    try {
      if (!fs.existsSync(cacheFile)) return { remoteUpdatedAt: 0, remoteItems: [], resolvedPkgs: {} };
      const raw = JSON.parse(fs.readFileSync(cacheFile, "utf8").replace(/^\uFEFF/, ""));
      return {
        remoteUpdatedAt: Number(raw?.remoteUpdatedAt) || 0,
        remoteItems: Array.isArray(raw?.remoteItems) ? raw.remoteItems : [],
        resolvedPkgs: raw?.resolvedPkgs && typeof raw.resolvedPkgs === "object" ? raw.resolvedPkgs : {}
      };
    } catch {
      return { remoteUpdatedAt: 0, remoteItems: [], resolvedPkgs: {} };
    }
  }

  let memCache = loadCache();

  function saveCache() {
    try {
      fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
      const tmp = `${cacheFile}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ version: 1, ...memCache }, null, 2) + "\n", "utf8");
      fs.renameSync(tmp, cacheFile);
    } catch {}
  }

  function loadUserConfig() {
    try {
      if (!fs.existsSync(configFile)) {
        return { customPaths: {}, extraItems: [], manifestUrls: [...defaultManifestUrls] };
      }
      const raw = JSON.parse(fs.readFileSync(configFile, "utf8").replace(/^\uFEFF/, ""));
      const customPaths = {};
      if (raw?.customPaths && typeof raw.customPaths === "object") {
        for (const [k, v] of Object.entries(raw.customPaths)) {
          if (typeof v === "string" && v.trim()) customPaths[String(k)] = v.trim();
        }
      }
      const extraItems = Array.isArray(raw?.extraItems)
        ? raw.extraItems.map(normalizeExtraItem).filter(Boolean)
        : [];
      const manifestUrls = Array.isArray(raw?.manifestUrls)
        ? raw.manifestUrls.map((u) => String(u || "").trim()).filter((u) => /^https?:\/\//i.test(u))
        : [...defaultManifestUrls];
      return { customPaths, extraItems, manifestUrls };
    } catch {
      return { customPaths: {}, extraItems: [], manifestUrls: [...defaultManifestUrls] };
    }
  }

  function saveUserConfig(cfg) {
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    const tmp = `${configFile}.${process.pid}.tmp`;
    const payload = {
      version: 2,
      manifestUrls: cfg.manifestUrls || [...defaultManifestUrls],
      customPaths: cfg.customPaths || {},
      extraItems: (cfg.extraItems || []).map((x) => ({
        key: x.key,
        category: x.category,
        name: x.name,
        desc: x.desc,
        command: x.command,
        wingetId: x.wingetId
      }))
    };
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, configFile);
  }

  function findPackageManager() {
    return findSoftwareExecutable(isWin ? "winget" : "brew", env, { platform });
  }

  /**
   * Builds the unified live software list by combining:
   *  (A) Live scanned Skill dependencies from SKILL.md files on disk
   *  (B) Dynamically fetched remote manifest items (cached in memCache.remoteItems)
   *  (C) User-installed / registered items in ~/.allde/software.json
   */
  function buildUnifiedDynamicList() {
    const cfg = loadUserConfig();
    const skillScan = scanInstalledSkillsDependencies({
      skillRoots: getSkillRoots() || [],
      disabledSkills: getDisabledSkills() || []
    });

    const remoteItems = Array.isArray(memCache.remoteItems) ? memCache.remoteItems : [];
    const byKey = new Map();

    const findExistingMatch = ({ key, command, wingetId, brewPkg }) => {
      if (key && byKey.has(key)) return byKey.get(key);
      const widLo = wingetId ? wingetId.toLowerCase() : "";
      const cmdLo = command ? command.toLowerCase() : "";
      const brewLo = brewPkg ? brewPkg.toLowerCase() : "";
      for (const item of byKey.values()) {
        if (widLo && item.wingetId && item.wingetId.toLowerCase() === widLo) return item;
        if (cmdLo && (item.command?.toLowerCase() === cmdLo || item.winCommand?.toLowerCase() === cmdLo)) return item;
        if (brewLo && item.brewPkg && item.brewPkg.toLowerCase() === brewLo) return item;
      }
      return null;
    };

    // 1. Seed with Remote Online Manifest items
    for (const r of remoteItems) {
      if (!r?.key) continue;
      byKey.set(r.key, {
        ...r,
        fromRemote: true,
        fromSkill: false,
        skills: [],
        skillReasons: []
      });
    }

    // 2. Merge / create items from Live Scanned SKILL.md dependencies
    const unresolvedSkillDeps = [];
    for (const dep of skillScan.dependencies) {
      const cachedPkg = memCache.resolvedPkgs?.[dep.key] || null;
      const effectiveWingetId = dep.wingetId || cachedPkg?.wingetId || "";
      const existing = findExistingMatch({
        key: dep.key,
        command: dep.command,
        wingetId: effectiveWingetId,
        brewPkg: dep.brewPkg
      });

      const skillNames = dep.skills.map((s) => s.name);
      const reasons = [...new Set(dep.skills.flatMap((s) => s.reasons || []))];

      if (existing) {
        existing.fromSkill = true;
        existing.skills = [...new Set([...(existing.skills || []), ...skillNames])];
        existing.skillReasons = [...new Set([...(existing.skillReasons || []), ...reasons])];
        if (!existing.wingetId && effectiveWingetId) existing.wingetId = effectiveWingetId;
      } else {
        const entry = {
          key: dep.key,
          category: "Skill 依赖",
          name: cachedPkg?.name || dep.label || dep.key,
          desc: reasons.length ? `本机 Skill 自动扫描识别（${reasons.slice(0, 2).join("；")}）` : "本机已安装 Skill 所需的命令行依赖",
          command: dep.command || cachedPkg?.command || dep.key,
          winCommand: dep.winCommand || cachedPkg?.command || dep.command || dep.key,
          wingetId: effectiveWingetId,
          brewPkg: dep.brewPkg || dep.key,
          brewCask: false,
          winLocations: [],
          fromRemote: false,
          fromSkill: true,
          skills: skillNames,
          skillReasons: reasons,
          resolvingWinget: Boolean(isWin && !effectiveWingetId && !cachedPkg?.checkedAt)
        };
        byKey.set(entry.key, entry);
        if (isWin && !effectiveWingetId && (!cachedPkg?.checkedAt || Date.now() - cachedPkg.checkedAt > 24 * 3600 * 1000)) {
          unresolvedSkillDeps.push(dep);
        }
      }
    }

    // 3. Merge User-added / Winget-installed extra items
    for (const ex of cfg.extraItems) {
      const existing = findExistingMatch(ex);
      if (existing) {
        existing.userAdded = true;
      } else {
        byKey.set(ex.key, {
          ...ex,
          fromRemote: false,
          fromSkill: false,
          skills: [],
          skillReasons: []
        });
      }
    }

    return {
      list: [...byKey.values()],
      customPaths: cfg.customPaths,
      manifestUrls: cfg.manifestUrls,
      scannedSkillCount: skillScan.scannedSkillCount,
      unresolvedSkillDeps
    };
  }

  function locateRow(row, customPaths = {}) {
    const custom = customPaths[row.key] || "";
    const cmd = commandNameOf(row, platform);
    if (!cmd && custom && canExecute(custom, platform)) return path.resolve(custom);
    return findSoftwareExecutable(cmd, env, {
      platform,
      winLocations: isWin ? row.winLocations || [] : [],
      wingetId: isWin ? row.wingetId || "" : "",
      customPath: custom
    });
  }

  function discoverExtraPathDirs() {
    const { list, customPaths } = buildUnifiedDynamicList();
    const dirs = [];
    const seen = new Set();
    const addDir = (d) => {
      if (!d || typeof d !== "string") return;
      const norm = platform === "win32" ? d.toLowerCase() : d;
      if (seen.has(norm)) return;
      seen.add(norm);
      dirs.push(d);
    };
    for (const row of list) {
      const exe = locateRow(row, customPaths);
      if (exe) addDir(path.dirname(exe));
    }
    if (isWin) {
      const home = env.USERPROFILE || os.homedir();
      const localAppData = env.LOCALAPPDATA || path.win32.join(home, "AppData", "Local");
      const linksDir = path.win32.join(localAppData, "Microsoft", "WinGet", "Links");
      try { if (fs.existsSync(linksDir)) addDir(linksDir); } catch {}
    }
    return dirs;
  }

  function syncEnvironmentPath() {
    const dirs = discoverExtraPathDirs();
    const sig = dirs.join("|");
    if (injectProcessPath && dirs.length) {
      const delim = isWin ? ";" : ":";
      const curRaw = env.PATH ?? env.Path ?? "";
      const curParts = curRaw.split(delim).map((s) => s.trim()).filter(Boolean);
      const curSet = new Set(curParts.map((p) => (isWin ? p.toLowerCase() : p)));
      const missing = dirs.filter((d) => !curSet.has(isWin ? d.toLowerCase() : d));
      if (missing.length) {
        const merged = [...curParts, ...missing].join(delim);
        env.PATH = merged;
        if (isWin && Object.hasOwn(env, "Path")) env.Path = merged;
      }
    }
    if (sig !== lastInjectedDirsSig) {
      const hadPrev = lastInjectedDirsSig !== "";
      lastInjectedDirsSig = sig;
      if (hadPrev) {
        try { onPathChanged?.(dirs); } catch {}
        try { globalThis.__alldeOnSoftwarePathChanged?.(dirs); } catch {}
      }
    }
    return dirs;
  }

  function notifyListeners(immediate = false) {
    if (immediate) {
      if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; }
      const snap = readState();
      for (const fn of listeners) { try { fn(snap); } catch {} }
      return;
    }
    if (emitTimer) return;
    emitTimer = setTimeout(() => {
      emitTimer = null;
      const snap = readState();
      for (const fn of listeners) { try { fn(snap); } catch {} }
    }, 120);
  }

  function wakeWaiters(key) {
    const set = waiters.get(key);
    waiters.delete(key);
    if (set) for (const fn of set) { try { fn(); } catch {} }
  }

  function canInstallRow(row) {
    return isWin ? Boolean(row?.wingetId) : Boolean(row?.brewPkg);
  }

  function readState() {
    syncEnvironmentPath();
    const pmPath = findPackageManager();
    const { list, customPaths, manifestUrls, scannedSkillCount, unresolvedSkillDeps } = buildUnifiedDynamicList();

    // Kick off background winget package ID resolution for newly discovered Skill dependencies!
    if (unresolvedSkillDeps.length && !resolvingSkillPkgs && !disposed && pmPath && isWin) {
      void resolveSkillDepsViaWinget(unresolvedSkillDeps);
    }

    const installedWingetMap = new Map();
    for (const inst of installedScanner.items) {
      installedWingetMap.set(inst.id.toLowerCase(), inst);
    }

    const items = list.map((row) => {
      const exePath = locateRow(row, customPaths);
      const customBound = Boolean(
        customPaths[row.key] &&
        exePath &&
        path.resolve(customPaths[row.key]).toLowerCase() === path.resolve(exePath).toLowerCase()
      );
      const widLo = row.wingetId ? row.wingetId.toLowerCase() : "";
      const upg = widLo ? upgradesCache.byId.get(widLo) : null;
      const sysInst = widLo ? installedWingetMap.get(widLo) : null;
      const task = tasks.get(row.key) || null;
      const installed = Boolean(exePath || upg || sysInst);
      return {
        key: row.key,
        category: row.category,
        name: row.name,
        desc: row.desc,
        command: commandNameOf(row, platform),
        skills: row.skills || [],
        skillReasons: row.skillReasons || [],
        fromSkill: Boolean(row.fromSkill),
        fromRemote: Boolean(row.fromRemote),
        userAdded: Boolean(row.userAdded),
        resolvingWinget: Boolean(row.resolvingWinget && resolvingSkillPkgs),
        wingetId: row.wingetId || "",
        installed,
        customBound,
        location: exePath || "",
        canInstall: canInstallRow(row),
        version: upg?.version || sysInst?.version || "",
        availableVersion: upg?.available || sysInst?.available || "",
        hasUpdate: Boolean((upg?.available && upg.available !== upg.version) || (sysInst?.available && sysInst.available !== sysInst.version)),
        task: task
          ? {
              action: task.action,
              status: task.status,
              phase: task.phase || "",
              percent: task.percent,
              detail: task.detail || "",
              error: task.error || "",
              log: (task.log || []).slice(-20)
            }
          : null
      };
    });

    const catalogKeys = new Set(items.map((x) => x.key));
    const adhocTasks = [];
    for (const [k, t] of tasks.entries()) {
      if (!catalogKeys.has(k)) {
        adhocTasks.push({
          key: k,
          name: t.name || t.wingetId || k,
          wingetId: t.wingetId || "",
          action: t.action,
          status: t.status,
          phase: t.phase || "",
          percent: t.percent,
          detail: t.detail || "",
          error: t.error || "",
          log: (t.log || []).slice(-20)
        });
      }
    }

    const mapPkgRow = (u) => {
      const catMatch = items.find((it) => it.wingetId && it.wingetId.toLowerCase() === u.id.toLowerCase());
      const tKey = catMatch ? catMatch.key : `winget:${u.id.toLowerCase()}`;
      const t = tasks.get(tKey) || null;
      return {
        key: tKey,
        name: catMatch?.name || u.name || u.id,
        wingetId: u.id,
        version: u.version || "",
        availableVersion: u.available || "",
        hasUpdate: Boolean(u.available && u.available !== u.version),
        skills: catMatch?.skills || [],
        inManaged: Boolean(catMatch),
        task: t
          ? {
              action: t.action,
              status: t.status,
              phase: t.phase || "",
              percent: t.percent,
              detail: t.detail || "",
              error: t.error || "",
              log: (t.log || []).slice(-20)
            }
          : null
      };
    };

    return {
      platform,
      manager: {
        name: managerToolName,
        available: Boolean(pmPath),
        path: pmPath || ""
      },
      remote: {
        syncing: syncingManifest,
        updatedAt: memCache.remoteUpdatedAt || 0,
        count: (memCache.remoteItems || []).length,
        urls: manifestUrls,
        error: manifestError
      },
      skillScan: {
        scannedSkillCount,
        resolving: resolvingSkillPkgs,
        depCount: items.filter((x) => x.fromSkill).length,
        missingCount: items.filter((x) => x.fromSkill && !x.installed).length
      },
      categories: [...new Set(items.map((x) => x.category))],
      items,
      adhocTasks,
      installedSystem: {
        checking: installedScanner.checking,
        checkedAt: installedScanner.at,
        error: installedScanner.error,
        list: installedScanner.items.map(mapPkgRow)
      },
      upgrades: {
        checking: upgradesCache.checking,
        checkedAt: upgradesCache.at,
        error: upgradesCache.error,
        list: upgradesCache.items.map(mapPkgRow)
      },
      configFile,
      cacheFile
    };
  }

  function runCliCollect(exe, args, { timeoutMs = 45000, signal } = {}) {
    return new Promise((resolve, reject) => {
      let stdout = "";
      let stderr = "";
      let settled = false;
      const child = spawnImpl(exe, args, {
        env: { ...env, NONINTERACTIVE: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      });
      const done = (err, res) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener?.("abort", onAbort);
        if (err) reject(err);
        else resolve(res);
      };
      const killChild = () => {
        try {
          if (isWin && child.pid) spawnImpl("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
          else child.kill("SIGTERM");
        } catch {}
      };
      const onAbort = () => {
        killChild();
        done(new Error("aborted"));
      };
      signal?.addEventListener?.("abort", onAbort, { once: true });
      const timer = setTimeout(() => {
        killChild();
        done(new Error("命令执行超时"));
      }, timeoutMs);
      child.stdout?.on("data", (c) => { if (stdout.length < 1024 * 1024) stdout += String(c); });
      child.stderr?.on("data", (c) => { if (stderr.length < 128 * 1024) stderr += String(c); });
      child.on("error", (err) => done(err));
      child.on("close", (code) => done(null, { code: code ?? -1, stdout, stderr }));
    });
  }

  // Dynamically resolves unknown SKILL.md commands to official winget package IDs via `winget search`
  async function resolveSkillDepsViaWinget(deps) {
    if (resolvingSkillPkgs || disposed || !isWin) return;
    const pmPath = findPackageManager();
    if (!pmPath) return;
    resolvingSkillPkgs = true;
    notifyListeners(true);
    const escRe = (s) => String(s || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    try {
      let changed = false;
      for (const dep of deps.slice(0, 12)) {
        if (disposed) break;
        const q = dep.query || dep.command || dep.key;
        if (!q) continue;
        try {
          // If query already looks like a Publisher.Package ID, search --id first; otherwise search --command then --query
          const isId = /^[A-Za-z0-9_-]+\.[A-Za-z0-9._-]+$/.test(q);
          let rows = [];
          if (isId) {
            const res = await runCliCollect(pmPath, ["search", "--id", q, "--exact", "--source", "winget", "--accept-source-agreements"], { timeoutMs: 18000 });
            rows = parseWingetTable(res.stdout);
          }
          if (!rows.length && dep.command && !disposed) {
            const res = await runCliCollect(pmPath, ["search", "--command", dep.command, "--source", "winget", "--count", "6", "--accept-source-agreements"], { timeoutMs: 18000 });
            rows = parseWingetTable(res.stdout);
          }
          if (!rows.length && !disposed) {
            const res = await runCliCollect(pmPath, ["search", "--query", q, "--source", "winget", "--count", "6", "--accept-source-agreements"], { timeoutMs: 18000 });
            rows = parseWingetTable(res.stdout);
          }
          // High-confidence match only: exact ID, exact Command: match, Moniker: match, or exact Name / .key ID suffix (never loose Tag: match)
          const keyLo = dep.key.toLowerCase();
          const best =
            rows.find((r) => isId && r.id.toLowerCase() === q.toLowerCase()) ||
            rows.find((r) => dep.command && new RegExp(`^Command:\\s*${escRe(dep.command)}$`, "i").test(r.match || "")) ||
            rows.find((r) => new RegExp(`^Moniker:\\s*${escRe(dep.key)}$`, "i").test(r.match || "")) ||
            rows.find((r) => r.name.toLowerCase() === keyLo || r.id.toLowerCase().endsWith(`.${keyLo}`)) ||
            null;
          memCache.resolvedPkgs[dep.key] = best
            ? { wingetId: best.id, name: best.name || dep.label || dep.key, version: best.version || "", command: dep.command || "", checkedAt: Date.now() }
            : { wingetId: "", name: dep.label || dep.key, version: "", command: dep.command || "", checkedAt: Date.now() };
          changed = true;
          if (!disposed) notifyListeners(false);
        } catch {
          memCache.resolvedPkgs[dep.key] = { wingetId: "", name: dep.label || dep.key, version: "", command: dep.command || "", checkedAt: Date.now() };
          changed = true;
        }
      }
      if (changed && !disposed) saveCache();
    } finally {
      resolvingSkillPkgs = false;
      if (!disposed) notifyListeners(true);
    }
  }

  async function fetchOneManifestUrl(url) {
    if (typeof fetchImpl !== "function") throw new Error("当前运行环境不支持 fetch");
    let lastErr = null;
    for (const toMirror of GITHUB_RAW_MIRRORS) {
      const candidate = toMirror(url);
      if (!candidate) continue;
      try {
        const res = await fetchImpl(candidate, {
          signal: AbortSignal.timeout(12000),
          headers: { "user-agent": "AllDe-Software-Manager/1.0", accept: "application/json, text/plain, */*" }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        const parsed = parseRemoteSoftwareManifest(text, url);
        if (parsed.length > 0) return parsed;
        throw new Error("未从该地址解析出有效的软件条目");
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("拉取远程清单失败");
  }

  async function syncRemoteManifests({ force = false } = {}) {
    if (syncingManifest) return readState();
    const cfg = loadUserConfig();
    if (!cfg.manifestUrls.length) {
      memCache.remoteItems = [];
      memCache.remoteUpdatedAt = Date.now();
      saveCache();
      notifyListeners(true);
      return readState();
    }
    if (!force && memCache.remoteItems.length > 0 && Date.now() - memCache.remoteUpdatedAt < 30 * 60 * 1000) {
      return readState();
    }
    syncingManifest = true;
    manifestError = "";
    notifyListeners(true);
    try {
      const merged = [];
      const seen = new Set();
      const errors = [];
      for (const url of cfg.manifestUrls) {
        try {
          const rows = await fetchOneManifestUrl(url);
          for (const r of rows) {
            const k = (r.wingetId || r.key).toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            merged.push(r);
          }
        } catch (err) {
          errors.push(`${url}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
      if (merged.length > 0) {
        memCache.remoteItems = merged;
        memCache.remoteUpdatedAt = Date.now();
        saveCache();
      }
      if (errors.length && !merged.length) {
        manifestError = errors.join("；");
      }
    } finally {
      syncingManifest = false;
      syncEnvironmentPath();
      notifyListeners(true);
    }
    return readState();
  }

  function setManifestUrls(urls) {
    const clean = (Array.isArray(urls) ? urls : [])
      .map((u) => String(u || "").trim())
      .filter((u) => /^https?:\/\//i.test(u));
    const cfg = loadUserConfig();
    cfg.manifestUrls = clean;
    saveUserConfig(cfg);
    return syncRemoteManifests({ force: true });
  }

  function resolveTargetSpec(spec) {
    const { list } = buildUnifiedDynamicList();
    if (typeof spec === "string") {
      const found = list.find((r) => r.key === spec || (r.wingetId && r.wingetId.toLowerCase() === spec.toLowerCase()));
      if (found) return found;
      if (spec.startsWith("winget:")) {
        const wid = spec.slice("winget:".length);
        const byWid = list.find((r) => r.wingetId && r.wingetId.toLowerCase() === wid.toLowerCase());
        if (byWid) return byWid;
        const upg = upgradesCache.byId.get(wid.toLowerCase()) || installedScanner.items.find((i) => i.id.toLowerCase() === wid.toLowerCase());
        return {
          key: `winget:${wid.toLowerCase()}`,
          name: upg?.name || wid,
          wingetId: upg?.id || wid,
          command: "",
          winLocations: []
        };
      }
      throw new Error(`未找到软件条目：${spec}`);
    }
    if (spec && typeof spec === "object") {
      const byKey = spec.key ? list.find((r) => r.key === spec.key) : null;
      if (byKey) return byKey;
      const wid = String(spec.wingetId || spec.id || "").trim();
      if (wid) {
        const byWid = list.find((r) => r.wingetId && r.wingetId.toLowerCase() === wid.toLowerCase());
        if (byWid) return byWid;
        return {
          key: `winget:${wid.toLowerCase()}`,
          name: String(spec.name || wid).trim(),
          desc: String(spec.desc || "").trim(),
          category: spec.category || "自选与扩展",
          wingetId: wid,
          command: String(spec.command || "").trim(),
          winLocations: []
        };
      }
    }
    throw new Error("无效的软件操作目标");
  }

  function buildArgs(target, action) {
    if (isWin) {
      if (action === "uninstall") {
        return [
          "uninstall",
          "--id", target.wingetId,
          "--exact",
          "--silent",
          "--disable-interactivity",
          "--accept-source-agreements"
        ];
      }
      return [
        action === "upgrade" ? "upgrade" : "install",
        "--id", target.wingetId,
        "--exact",
        "--source", "winget",
        "--silent",
        "--disable-interactivity",
        "--accept-package-agreements",
        "--accept-source-agreements"
      ];
    }
    if (action === "uninstall") {
      return ["uninstall", ...(target.brewCask ? ["--cask"] : []), target.brewPkg];
    }
    return [action === "upgrade" ? "upgrade" : "install", ...(target.brewCask ? ["--cask"] : []), target.brewPkg];
  }

  function runNextInQueue() {
    if (activeTaskKey || !queue.length) return;
    const nextItem = queue.shift();
    const { key, target, action } = nextItem;
    const taskRecord = tasks.get(key);
    if (!taskRecord || taskRecord.status === "cancelled") {
      tasks.delete(key);
      wakeWaiters(key);
      return runNextInQueue();
    }

    const pmPath = findPackageManager();
    if (!pmPath) {
      taskRecord.status = "failed";
      taskRecord.phase = "缺少安装工具";
      taskRecord.error = isWin
        ? "这台电脑尚未安装 winget（Windows 应用安装程序）。请前往 Microsoft Store 安装或更新「应用安装程序」后重试。"
        : "这台电脑尚未安装 Homebrew，请先安装 Homebrew 后重试。";
      notifyListeners(true);
      wakeWaiters(key);
      return runNextInQueue();
    }

    activeTaskKey = key;
    taskRecord.status = "running";
    taskRecord.phase = action === "uninstall" ? "正在准备卸载…" : action === "upgrade" ? "正在准备更新…" : "正在准备安装…";
    taskRecord.percent = null;
    taskRecord.error = "";
    notifyListeners(true);

    const tail = [];
    const onData = (chunk) => {
      const parsed = parseWingetProgress(String(chunk), taskRecord);
      taskRecord.percent = parsed.state.percent;
      if (parsed.state.phase) taskRecord.phase = parsed.state.phase;
      if (parsed.state.detail) taskRecord.detail = parsed.state.detail;
      for (const line of parsed.lines) {
        tail.push(line);
        taskRecord.log.push(line);
      }
      if (tail.length > 50) tail.splice(0, tail.length - 50);
      if (taskRecord.log.length > 60) taskRecord.log.splice(0, taskRecord.log.length - 60);
      notifyListeners(false);
    };

    const finish = (code, spawnErr) => {
      if (activeTaskKey !== key) return;
      activeTaskKey = null;
      activeChild = null;

      if (taskRecord.cancelled) {
        tasks.delete(key);
        notifyListeners(true);
        wakeWaiters(key);
        return runNextInQueue();
      }

      const { customPaths } = buildUnifiedDynamicList();
      const exeAfter = locateRow(target, customPaths);
      const succeeded = code === 0 && (action === "uninstall" ? !exeAfter : true);

      if (succeeded) {
        tasks.delete(key);
        if ((action === "upgrade" || action === "uninstall") && target.wingetId) {
          const idLo = target.wingetId.toLowerCase();
          upgradesCache.byId.delete(idLo);
          upgradesCache.items = upgradesCache.items.filter((u) => u.id.toLowerCase() !== idLo);
          if (action === "uninstall") {
            installedScanner.items = installedScanner.items.filter((u) => u.id.toLowerCase() !== idLo);
          } else {
            for (const inst of installedScanner.items) {
              if (inst.id.toLowerCase() === idLo && inst.available) {
                inst.version = inst.available;
                inst.available = "";
              }
            }
          }
        }
        if (action === "install" && target.wingetId && String(target.key || "").startsWith("winget:")) {
          try {
            const cfg = loadUserConfig();
            const norm = normalizeExtraItem({
              key: target.wingetId.toLowerCase().replace(/[^a-z0-9._-]+/g, "-"),
              name: target.name || target.wingetId,
              desc: target.desc || `通过 winget 安装 (${target.wingetId})`,
              category: target.category || "自选与扩展",
              command: target.command || "",
              wingetId: target.wingetId
            });
            if (norm && !cfg.extraItems.some((x) => x.wingetId.toLowerCase() === norm.wingetId.toLowerCase())) {
              cfg.extraItems.push(norm);
              saveUserConfig(cfg);
            }
          } catch {}
        }
        syncEnvironmentPath();
      } else {
        taskRecord.status = "failed";
        taskRecord.phase = action === "uninstall" ? "卸载失败" : action === "upgrade" ? "更新失败" : "安装失败";
        taskRecord.error = spawnErr || humanizeInstallFailure(code, tail, managerToolName);
      }

      notifyListeners(true);
      wakeWaiters(key);
      runNextInQueue();
    };

    try {
      const child = spawnImpl(pmPath, buildArgs(target, action), {
        env: { ...env, HOMEBREW_NO_ENV_HINTS: "1", NONINTERACTIVE: "1" },
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      });
      activeChild = child;
      child.stdout?.on("data", onData);
      child.stderr?.on("data", onData);
      child.on("error", (err) => finish(-1, err.message));
      child.on("close", (code) => finish(code ?? -1));
    } catch (err) {
      finish(-1, err instanceof Error ? err.message : String(err));
    }
  }

  function enqueue(spec, action = "install") {
    const target = resolveTargetSpec(spec);
    const key = target.key;
    if (!canInstallRow(target)) {
      tasks.set(key, {
        key,
        name: target.name,
        wingetId: target.wingetId || "",
        action,
        status: "failed",
        phase: "缺少包标识",
        percent: null,
        detail: "",
        log: [],
        error: `暂未解析到该软件的 ${managerToolName} 包标识，可在「全库搜索」查找安装，或点「定位…」绑定本地程序。`
      });
      notifyListeners(true);
      wakeWaiters(key);
      return key;
    }

    const existing = tasks.get(key);
    if (existing && (existing.status === "queued" || existing.status === "running")) {
      return key;
    }

    tasks.set(key, {
      key,
      name: target.name || target.wingetId || key,
      wingetId: target.wingetId || "",
      action,
      status: "queued",
      phase: "排队等待中…",
      percent: null,
      detail: "",
      log: [],
      error: ""
    });
    queue.push({ key, target, action });
    notifyListeners(true);
    runNextInQueue();
    return key;
  }

  function cancelTask(key) {
    const t = tasks.get(key);
    if (!t) return false;
    if (t.status === "queued") {
      t.cancelled = true;
      const idx = queue.findIndex((q) => q.key === key);
      if (idx >= 0) queue.splice(idx, 1);
      tasks.delete(key);
      notifyListeners(true);
      wakeWaiters(key);
      return true;
    }
    if (t.status === "running" && activeTaskKey === key && activeChild) {
      t.cancelled = true;
      try {
        if (isWin && activeChild.pid) {
          spawnImpl("taskkill", ["/PID", String(activeChild.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
        } else {
          activeChild.kill("SIGTERM");
        }
      } catch {}
      return true;
    }
    if (t.status === "failed") {
      tasks.delete(key);
      notifyListeners(true);
      return true;
    }
    return false;
  }

  async function waitForTask(key, signal) {
    for (;;) {
      signal?.throwIfAborted?.();
      const snap = readState();
      const row = snap.items.find((x) => x.key === key);
      const t = tasks.get(key);
      if (!t || (t.status !== "queued" && t.status !== "running")) {
        if (t?.status === "failed") {
          return { ok: false, key, error: t.error || "操作失败", location: row?.location || "" };
        }
        return { ok: true, key, installed: row ? row.installed : true, location: row?.location || "" };
      }
      await new Promise((resolve, reject) => {
        const set = waiters.get(key) || new Set();
        const onAbort = () => {
          set.delete(onWake);
          reject(signal.reason ?? new Error("aborted"));
        };
        const onWake = () => {
          signal?.removeEventListener?.("abort", onAbort);
          resolve();
        };
        set.add(onWake);
        waiters.set(key, set);
        signal?.addEventListener?.("abort", onAbort, { once: true });
      });
    }
  }

  async function searchOnline(query, { count = 40 } = {}) {
    const q = String(query || "").trim();
    if (!q) return { query: "", items: [], error: "" };
    const pmPath = findPackageManager();
    if (!pmPath) {
      return { query: q, items: [], error: `未找到 ${managerToolName}，无法在线搜索软件库。` };
    }
    if (activeSearchAbort) {
      try { activeSearchAbort.abort(); } catch {}
    }
    const ac = new AbortController();
    activeSearchAbort = ac;
    try {
      if (isWin) {
        const res = await runCliCollect(
          pmPath,
          ["search", "--query", q, "--source", "winget", "--count", String(Math.min(60, Math.max(5, count))), "--accept-source-agreements"],
          { timeoutMs: 25000, signal: ac.signal }
        );
        const parsed = parseWingetTable(res.stdout);
        const snap = readState();
        const byWinget = new Map();
        for (const it of snap.items) {
          if (it.wingetId) byWinget.set(it.wingetId.toLowerCase(), it);
        }
        for (const inst of snap.installedSystem?.list || []) {
          if (inst.wingetId && !byWinget.has(inst.wingetId.toLowerCase())) {
            byWinget.set(inst.wingetId.toLowerCase(), { ...inst, installed: true });
          }
        }
        const items = parsed.map((row) => {
          const known = byWinget.get(row.id.toLowerCase());
          const tKey = known?.key || `winget:${row.id.toLowerCase()}`;
          const t = tasks.get(tKey) || null;
          const cmdMatch = /^Command:\s*(\S+)/i.exec(row.match || "");
          return {
            key: tKey,
            name: row.name || row.id,
            wingetId: row.id,
            version: row.version || "",
            match: row.match || "",
            command: known?.command || (cmdMatch ? cmdMatch[1] : ""),
            desc: known?.desc || (row.match ? `匹配：${row.match}` : ""),
            installed: Boolean(known?.installed),
            skills: known?.skills || [],
            task: t ? { action: t.action, status: t.status, phase: t.phase || "", percent: t.percent, error: t.error || "" } : null
          };
        });
        return { query: q, items, error: "" };
      }
      const res = await runCliCollect(pmPath, ["search", q], { timeoutMs: 25000, signal: ac.signal });
      const names = res.stdout.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("==>")).slice(0, count);
      return {
        query: q,
        items: names.map((n) => ({ key: n, name: n, wingetId: n, version: "", match: "", command: n, desc: "Homebrew 软件包", installed: false, skills: [], task: null })),
        error: ""
      };
    } catch (err) {
      if (ac.signal.aborted) return { query: q, items: [], aborted: true, error: "" };
      return { query: q, items: [], error: err instanceof Error ? err.message : String(err) };
    } finally {
      if (activeSearchAbort === ac) activeSearchAbort = null;
    }
  }

  /**
   * Real-time scan of ALL winget-managed packages installed on this computer + available updates (`winget list --source winget`).
   * In a single 2-second call on Windows, `winget list --source winget` returns BOTH all installed winget apps AND their `可用` upgrade versions!
   */
  async function checkUpdates({ force = false } = {}) {
    if (upgradesCache.checking || installedScanner.checking) return readState();
    if (!force && installedScanner.at && Date.now() - installedScanner.at < 3 * 60 * 1000) {
      return readState();
    }
    const pmPath = findPackageManager();
    if (!pmPath) {
      const now = Date.now();
      installedScanner = { checking: false, at: now, error: `未找到 ${managerToolName}`, items: [] };
      upgradesCache = { at: now, checking: false, error: `未找到 ${managerToolName}`, items: [], byId: new Map() };
      notifyListeners(true);
      return readState();
    }
    installedScanner.checking = true;
    upgradesCache.checking = true;
    installedScanner.error = "";
    upgradesCache.error = "";
    notifyListeners(true);
    try {
      if (isWin) {
        const res = await runCliCollect(
          pmPath,
          ["list", "--source", "winget", "--accept-source-agreements"],
          { timeoutMs: 45000 }
        );
        const allInstalled = parseWingetTable(res.stdout);
        const upgradable = allInstalled.filter((r) => r.available && r.available !== r.version);
        const byId = new Map();
        for (const r of upgradable) byId.set(r.id.toLowerCase(), r);
        const now = Date.now();
        installedScanner = { checking: false, at: now, error: "", items: allInstalled };
        upgradesCache = { at: now, checking: false, error: "", items: upgradable, byId };
      } else {
        const [listRes, outRes] = await Promise.all([
          runCliCollect(pmPath, ["list", "--versions"], { timeoutMs: 30000 }),
          runCliCollect(pmPath, ["outdated", "--verbose"], { timeoutMs: 30000 })
        ]);
        const byId = new Map();
        const upgradable = [];
        for (const line of outRes.stdout.split(/\r?\n/)) {
          const m = /^(\S+)\s+\(([^)]+)\)\s*!=\s*(\S+)/.exec(line.trim());
          if (m) {
            const r = { name: m[1], id: m[1], version: m[2], available: m[3] };
            upgradable.push(r);
            byId.set(r.id.toLowerCase(), r);
          }
        }
        const allInstalled = [];
        for (const line of listRes.stdout.split(/\r?\n/)) {
          const parts = line.trim().split(/\s+/);
          if (parts.length >= 2) {
            const up = byId.get(parts[0].toLowerCase());
            allInstalled.push({ name: parts[0], id: parts[0], version: parts[1], available: up?.available || "" });
          }
        }
        const now = Date.now();
        installedScanner = { checking: false, at: now, error: "", items: allInstalled };
        upgradesCache = { at: now, checking: false, error: "", items: upgradable, byId };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      installedScanner.checking = false;
      installedScanner.error = msg;
      upgradesCache.checking = false;
      upgradesCache.error = msg;
    }
    notifyListeners(true);
    return readState();
  }

  function bindCustomPath(key, exePath) {
    const cfg = loadUserConfig();
    if (!exePath) {
      delete cfg.customPaths[key];
      saveUserConfig(cfg);
      syncEnvironmentPath();
      notifyListeners(true);
      return { ok: true, location: "" };
    }
    const resolved = path.resolve(String(exePath).trim());
    if (!canExecute(resolved, platform)) {
      throw new Error(`所选文件不存在或无法执行：${resolved}`);
    }
    cfg.customPaths[key] = resolved;
    saveUserConfig(cfg);
    syncEnvironmentPath();
    notifyListeners(true);
    return { ok: true, location: resolved };
  }

  function registerCustomSoftware({ name, command, exePath, desc, category, wingetId }) {
    const cleanName = String(name || "").trim();
    if (!cleanName) throw new Error("请填写软件名称");
    const resolvedExe = exePath ? path.resolve(String(exePath).trim()) : "";
    if (resolvedExe && !canExecute(resolvedExe, platform)) {
      throw new Error(`可执行文件不存在：${resolvedExe}`);
    }
    const inferredCmd = String(command || (resolvedExe ? path.basename(resolvedExe, path.extname(resolvedExe)) : "")).trim();
    if (!inferredCmd && !wingetId) throw new Error("请提供命令名、可执行文件路径或 winget 包 ID");

    const cfg = loadUserConfig();
    const norm = normalizeExtraItem({
      key: `custom-${(inferredCmd || cleanName).toLowerCase().replace(/[^a-z0-9_-]+/g, "-")}-${Date.now().toString(36).slice(-4)}`,
      name: cleanName,
      desc: String(desc || "本地登记的外部工具").trim(),
      category: category || "自选与扩展",
      command: inferredCmd,
      wingetId: String(wingetId || "").trim()
    });
    cfg.extraItems.push(norm);
    if (resolvedExe) cfg.customPaths[norm.key] = resolvedExe;
    saveUserConfig(cfg);
    syncEnvironmentPath();
    notifyListeners(true);
    return norm;
  }

  function removeCustomSoftware(key) {
    const cfg = loadUserConfig();
    const before = cfg.extraItems.length;
    cfg.extraItems = cfg.extraItems.filter((x) => x.key !== key);
    delete cfg.customPaths[key];
    saveUserConfig(cfg);
    syncEnvironmentPath();
    notifyListeners(true);
    return cfg.extraItems.length !== before;
  }

  function startWatchers() {
    if (fsWatchers.length) return;
    const dirsToWatch = new Set();
    dirsToWatch.add(path.dirname(configFile));
    for (const sr of getSkillRoots() || []) {
      const d = typeof sr === "string" ? sr : sr?.dir;
      if (d) dirsToWatch.add(d);
    }
    if (isWin) {
      const home = env.USERPROFILE || os.homedir();
      const localAppData = env.LOCALAPPDATA || path.win32.join(home, "AppData", "Local");
      dirsToWatch.add(path.win32.join(localAppData, "Microsoft", "WinGet", "Links"));
      dirsToWatch.add(path.win32.join(localAppData, "Microsoft", "WinGet", "Packages"));
      dirsToWatch.add(path.win32.join(home, ".local", "bin"));
    }
    for (const dir of dirsToWatch) {
      try {
        if (!fs.existsSync(dir)) continue;
        const w = fs.watch(dir, { persistent: false }, () => {
          if (watchDebounce) clearTimeout(watchDebounce);
          watchDebounce = setTimeout(() => {
            watchDebounce = null;
            syncEnvironmentPath();
            notifyListeners(true);
          }, 600);
        });
        fsWatchers.push(w);
      } catch {}
    }
  }

  function dispose() {
    disposed = true;
    if (activeSearchAbort) {
      try { activeSearchAbort.abort(); } catch {}
      activeSearchAbort = null;
    }
    if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; }
    if (watchDebounce) { clearTimeout(watchDebounce); watchDebounce = null; }
    while (fsWatchers.length) {
      try { fsWatchers.pop()?.close(); } catch {}
    }
  }

  syncEnvironmentPath();

  return {
    read: readState,
    syncRemoteManifests,
    setManifestUrls,
    install: (spec) => enqueue(spec, "install"),
    upgrade: (spec) => enqueue(spec, "upgrade"),
    upgradeAll: () => {
      const list = upgradesCache.items || [];
      const keys = [];
      for (const u of list) {
        keys.push(enqueue({ wingetId: u.id, name: u.name }, "upgrade"));
      }
      return keys;
    },
    installMissingSkillDeps: () => {
      const snap = readState();
      const keys = [];
      for (const it of snap.items) {
        if (it.fromSkill && !it.installed && it.canInstall) {
          keys.push(enqueue(it.key, "install"));
        }
      }
      return keys;
    },
    uninstall: (spec) => enqueue(spec, "uninstall"),
    cancel: cancelTask,
    wait: waitForTask,
    searchOnline,
    checkUpdates,
    bindCustomPath,
    registerCustomSoftware,
    removeCustomSoftware,
    getExtraPathDirs: discoverExtraPathDirs,
    syncEnvironmentPath,
    startWatchers,
    subscribe: (fn) => {
      listeners.add(fn);
      startWatchers();
      return () => listeners.delete(fn);
    },
    dispose
  };
}

let sharedInstance = null;
export function getSharedSoftwareManager() {
  if (!sharedInstance) {
    sharedInstance = createSoftwareManager();
    globalThis.__alldeSoftwarePathDirs = () => sharedInstance.getExtraPathDirs();
    globalThis.__alldeSoftwareManager = sharedInstance;
  }
  return sharedInstance;
}

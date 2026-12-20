// software-manager.mjs — AllDe 全局软件与运行环境管理中心
// 1. 精选 AI 与技能常用本地软件目录（基础工具 / 开发与构建 / 文档与办公 / 设计与图表 / 视频与音乐 / 3D 与建模 / 游戏开发）
// 2. 实时 winget 全库在线搜索、本机可用更新扫描（winget list --upgrade-available）、一键安装 / 更新 / 卸载串行队列与实时进度流
// 3. 支持定位绑定本地已有绿色版可执行文件、登记自定义命令行软件（持久化于 ~/.allde/software.json）
// 4. 探测到的可执行文件目录实时热注入 AllDe 进程与托管终端 PATH，装完无需重启即可供 Chat / 蓝图 / 协作 / 悬浮球直接调用

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const progDir = (...segments) => ({ root: "ProgramFiles", segments });
const progX86Dir = (...segments) => ({ root: "ProgramFilesX86", segments });
const localDir = (...segments) => ({ root: "LOCALAPPDATA", segments });
const userDir = (...segments) => ({ root: "USERPROFILE", segments });
const wingetPkg = (id, ...segments) => ({ root: "WinGetPackages", segments: [`${id}_*`, ...segments] });

const item = (key, category, name, desc, command, wingetId, opts = {}) => ({
  key,
  category,
  name,
  desc,
  command,
  winCommand: opts.winCommand || command,
  extraCommands: opts.extraCommands || [],
  skills: opts.skills || [],
  wingetId: wingetId || "",
  brewPkg: opts.brewPkg || key,
  brewCask: !!opts.brewCask,
  winLocations: opts.winLocations || []
});

export const SOFTWARE_CATEGORIES = [
  "基础工具",
  "开发与构建",
  "文档与办公",
  "设计与图表",
  "视频与音乐",
  "3D 与建模",
  "游戏开发"
];

export const SOFTWARE_CATALOG = [
  // ── 基础工具 ──
  item("uv", "基础工具", "uv", "极速 Python 环境与工具运行器：按需拉取运行 Python 脚本与依赖，不污染系统环境", "uv", "astral-sh.uv", {
    skills: ["jupyter-notebook", "doc", "pdf", "spreadsheet"],
    extraCommands: ["uvx"],
    winLocations: [wingetPkg("astral-sh.uv", "uv.exe"), userDir(".cargo", "bin", "uv.exe")]
  }),
  item("ffmpeg", "基础工具", "FFmpeg", "全能音视频处理引擎：视频剪切、转码、压缩、抽帧、混音与音频提取", "ffmpeg", "Gyan.FFmpeg", {
    extraCommands: ["ffprobe"],
    winLocations: [wingetPkg("Gyan.FFmpeg", "ffmpeg-*", "bin", "ffmpeg.exe"), progDir("ffmpeg", "bin", "ffmpeg.exe")]
  }),
  item("imagemagick", "基础工具", "ImageMagick", "命令行批量图像处理：改尺寸、裁剪、拼图、加水印与多格式互转", "magick", "ImageMagick.ImageMagick", {
    winLocations: [progDir("ImageMagick-*", "magick.exe")]
  }),
  item("poppler", "基础工具", "Poppler", "PDF 解析与渲染工具集：提取 PDF 文本信息或将 PDF 页面高清转为图片供 AI 审阅", "pdftoppm", "oschwartz10612.Poppler", {
    skills: ["pdf", "doc", "slides", "spreadsheet"],
    extraCommands: ["pdftotext", "pdfinfo", "pdfimages"],
    winLocations: [wingetPkg("oschwartz10612.Poppler", "poppler-*", "Library", "bin", "pdftoppm.exe")]
  }),
  item("7zip", "基础工具", "7-Zip", "高压缩率归档工具：命令行打包与解压 7z、zip、tar、gz、rar、iso 等全格式压缩包", "7z", "7zip.7zip", {
    brewPkg: "sevenzip",
    winLocations: [progDir("7-Zip", "7z.exe"), progX86Dir("7-Zip", "7z.exe")]
  }),
  item("ripgrep", "基础工具", "ripgrep", "超高速代码与文本正则搜索工具，毫秒级检索大型仓库与日志", "rg", "BurntSushi.ripgrep.MSVC", {
    winLocations: [wingetPkg("BurntSushi.ripgrep.MSVC", "ripgrep-*", "rg.exe"), wingetPkg("BurntSushi.ripgrep.GNU", "ripgrep-*", "rg.exe")]
  }),
  item("fd", "基础工具", "fd", "极速文件与目录查找工具，语法直观并原生遵循 .gitignore", "fd", "sharkdp.fd", {
    winLocations: [wingetPkg("sharkdp.fd", "fd-*", "fd.exe")]
  }),
  item("jq", "基础工具", "jq", "轻量命令行 JSON 处理器：提取字段、过滤切片、格式化与重构 JSON 数据流", "jq", "jqlang.jq", {
    winLocations: [wingetPkg("jqlang.jq", "jq.exe")]
  }),

  // ── 开发与构建 ──
  item("python", "开发与构建", "Python 3.12", "Python 3.12 官方运行环境：数据处理、自动化脚本、科学计算与 AI 工具链底座", "python", "Python.Python.3.12", {
    brewPkg: "python@3.12",
    skills: ["doc", "pdf", "slides", "spreadsheet"],
    winLocations: [localDir("Programs", "Python", "Python312", "python.exe"), localDir("Programs", "Python", "Python3*", "python.exe"), progDir("Python312", "python.exe"), progDir("Python3*", "python.exe")]
  }),
  item("nodejs", "开发与构建", "Node.js LTS", "Node.js 长期支持版运行时（含 npm / npx）：前端工程构建、MCP 服务与脚本执行", "node", "OpenJS.NodeJS.LTS", {
    brewPkg: "node",
    skills: ["slides", "webapp-testing"],
    extraCommands: ["npm", "npx"],
    winLocations: [progDir("nodejs", "node.exe")]
  }),
  item("git", "开发与构建", "Git", "分布式版本控制系统：仓库克隆、分支协同、差异比对与提交回滚", "git", "Git.Git", {
    winLocations: [progDir("Git", "cmd", "git.exe"), progDir("Git", "bin", "git.exe")]
  }),
  item("gh", "开发与构建", "GitHub CLI", "GitHub 官方命令行：直接在终端查看与操作仓库、PR、Issue、Release 与 Actions", "gh", "GitHub.cli", {
    winLocations: [progDir("GitHub CLI", "gh.exe")]
  }),
  item("bun", "开发与构建", "Bun", "新一代一体化 JS/TS 极速运行时、测试运行器、打包器与包管理器", "bun", "Oven-sh.Bun", {
    brewPkg: "oven-sh/bun/bun",
    winLocations: [userDir(".bun", "bin", "bun.exe"), wingetPkg("Oven-sh.Bun", "bun-windows-*", "bun.exe")]
  }),
  item("deno", "开发与构建", "Deno", "默认安全沙箱的现代 TypeScript / JavaScript 原生运行时", "deno", "DenoLand.Deno", {
    winLocations: [userDir(".deno", "bin", "deno.exe"), wingetPkg("DenoLand.Deno", "deno.exe")]
  }),
  item("cmake", "开发与构建", "CMake", "跨平台 C / C++ 原生项目构建系统配置与生成工具", "cmake", "Kitware.CMake", {
    winLocations: [progDir("CMake", "bin", "cmake.exe")]
  }),
  item("sqlite", "开发与构建", "SQLite", "零配置嵌入式 SQL 数据库命令行，快速检查、查询与导出 .db / .sqlite 数据文件", "sqlite3", "SQLite.SQLite", {
    winLocations: [wingetPkg("SQLite.SQLite", "sqlite3.exe"), progDir("SQLite", "sqlite3.exe")]
  }),

  // ── 文档与办公 ──
  item("libreoffice", "文档与办公", "LibreOffice", "办公套件命令行底座：无头打开并转换 Word、PPT、Excel 为 PDF 或图片以核验排版", "soffice", "TheDocumentFoundation.LibreOffice", {
    brewCask: true,
    skills: ["doc", "slides", "spreadsheet"],
    winLocations: [progDir("LibreOffice", "program", "soffice.exe")]
  }),
  item("pandoc", "文档与办公", "Pandoc", "全能文档格式转换器：Markdown、Word (docx)、HTML、LaTeX、EPUB、PDF 自由互转", "pandoc", "JohnMacFarlane.Pandoc", {
    skills: ["doc"],
    winLocations: [localDir("Pandoc", "pandoc.exe"), progDir("Pandoc", "pandoc.exe")]
  }),
  item("typst", "文档与办公", "Typst", "新一代极速排版系统：用简洁标记语法秒级编译学术论文、报告、简历与海报 PDF", "typst", "Typst.Typst", {
    winLocations: [wingetPkg("Typst.Typst", "typst-*", "typst.exe")]
  }),
  item("tesseract", "文档与办公", "Tesseract OCR", "开源离线光学字符识别引擎：从扫描件或图片中提取多语种文字与版面文本", "tesseract", "UB-Mannheim.TesseractOCR", {
    winLocations: [progDir("Tesseract-OCR", "tesseract.exe"), localDir("Programs", "Tesseract-OCR", "tesseract.exe")]
  }),
  item("ghostscript", "文档与办公", "Ghostscript", "PDF 与 PostScript 处理引擎：压缩 PDF 体积、矢量化转换与印刷分色处理", "gs", "ArtifexSoftware.GhostScript", {
    winCommand: "gswin64c",
    winLocations: [progDir("gs", "gs*", "bin", "gswin64c.exe")]
  }),

  // ── 设计与图表 ──
  item("inkscape", "设计与图表", "Inkscape", "开源专业矢量图形工具：编辑 SVG 图标海报，支持命令行无头导出高清 PNG 与 PDF", "inkscape", "Inkscape.Inkscape", {
    brewCask: true,
    winLocations: [progDir("Inkscape", "bin", "inkscape.exe")]
  }),
  item("graphviz", "设计与图表", "Graphviz", "结构化图形自动布局引擎：用 DOT 代码生成清晰的流程图、状态机与架构关系图", "dot", "Graphviz.Graphviz", {
    winLocations: [progDir("Graphviz", "bin", "dot.exe")]
  }),
  item("exiftool", "设计与图表", "ExifTool", "专业媒体元数据读写器：检查、修改或批量脱敏图片、音视频与 PDF 元信息", "exiftool", "OliverBetz.ExifTool", {
    winLocations: [wingetPkg("OliverBetz.ExifTool", "exiftool-*", "exiftool.exe"), wingetPkg("OliverBetz.ExifTool", "exiftool.exe")]
  }),

  // ── 视频与音乐 ──
  item("yt-dlp", "视频与音乐", "yt-dlp", "流媒体音视频与字幕下载工具：获取在线参考视频、提取音频轨与自动字幕用于分析", "yt-dlp", "yt-dlp.yt-dlp", {
    winLocations: [wingetPkg("yt-dlp.yt-dlp", "yt-dlp.exe")]
  }),
  item("mediainfo", "视频与音乐", "MediaInfo CLI", "音视频技术参数检测工具：输出分辨率、编码格式、帧率、码率、色深与音轨结构", "mediainfo", "MediaArea.MediaInfo", {
    brewPkg: "mediainfo",
    winLocations: [wingetPkg("MediaArea.MediaInfo", "mediainfo.exe"), progDir("MediaInfo", "MediaInfo.exe")]
  }),
  item("musescore", "视频与音乐", "MuseScore", "专业开源打谱软件：编辑五线谱并将 MusicXML / MIDI 批量渲染导出为 PDF 与音频", "mscore", "Musescore.Musescore", {
    brewCask: true,
    winCommand: "MuseScore4",
    winLocations: [progDir("MuseScore 4", "bin", "MuseScore4.exe"), progDir("MuseScore 3", "bin", "MuseScore3.exe")]
  }),
  item("lilypond", "视频与音乐", "LilyPond", "出版级文本音乐排版引擎：用纯文本代码编写乐谱，自动生成高质量乐谱 PDF 与 MIDI", "lilypond", "LilyPond.LilyPond", {
    winLocations: [wingetPkg("LilyPond.LilyPond", "lilypond-*", "bin", "lilypond.exe")]
  }),

  // ── 3D 与建模 ──
  item("blender", "3D 与建模", "Blender", "开源全栈 3D 创作套件：支持 Python 脚本自动化建模、材质灯光、无头渲染与格式转换", "blender", "BlenderFoundation.Blender", {
    brewCask: true,
    winLocations: [progDir("Blender Foundation", "Blender *", "blender.exe")]
  }),
  item("openscad", "3D 与建模", "OpenSCAD", "程序员的参数化 3D CAD 建模器：用代码精确定义几何尺寸，适合零件设计与 3D 打印", "openscad", "OpenSCAD.OpenSCAD", {
    brewCask: true,
    winLocations: [progDir("OpenSCAD", "openscad.exe"), progDir("OpenSCAD (Nightly)", "openscad.exe")]
  }),

  // ── 游戏开发 ──
  item("godot", "游戏开发", "Godot Engine", "轻量开源 2D / 3D 游戏引擎：支持 GDScript 与命令行无头导入资源、测试及导出可执行游戏", "godot", "GodotEngine.GodotEngine", {
    brewCask: true,
    winLocations: [
      wingetPkg("GodotEngine.GodotEngine", "Godot_v*_win64_console.exe"),
      wingetPkg("GodotEngine.GodotEngine", "Godot_v*_win64.exe"),
      progDir("Godot", "Godot*.exe")
    ]
  }),
  item("tiled", "游戏开发", "Tiled", "通用 2D 关卡与瓦片地图编辑器：支持导出 TMX / JSON 地图供 Godot 与网页游戏直接加载", "tiled", "Tiled.Tiled", {
    brewCask: true,
    winLocations: [progDir("Tiled", "tiled.exe")]
  })
];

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
        // WindowsApps execution aliases can fail statSync while remaining valid executables.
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

export function findSoftwareExecutable(command, env = process.env, { platform = process.platform, winLocations = [], customPath = "" } = {}) {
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
      joinPlatform(home, ".cargo", "bin")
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
    const roots = {
      ProgramFiles: env.ProgramFiles || "C:\\Program Files",
      ProgramFilesX86: env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
      LOCALAPPDATA: localAppData,
      USERPROFILE: home,
      WinGetPackages: joinPlatform(localAppData, "Microsoft", "WinGet", "Packages")
    };
    for (const loc of winLocations || []) {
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

/**
 * Parses localized (Chinese / English) fixed-width tables printed by `winget search` and `winget list`.
 * Returns array of `{ name, id, version, available, match, source }`.
 */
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
    // Package IDs in winget have no spaces and contain at least one dot or alphanumeric slug.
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

function normalizeExtraItem(raw) {
  if (!raw || typeof raw !== "object") return null;
  const wingetId = String(raw.wingetId || "").trim().slice(0, 128);
  const command = String(raw.command || "").trim().slice(0, 64);
  const rawKey = String(raw.key || wingetId || command).trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!rawKey) return null;
  const name = String(raw.name || wingetId || command || rawKey).trim().slice(0, 80);
  const category = SOFTWARE_CATEGORIES.includes(raw.category) ? raw.category : "自选与扩展";
  return {
    key: rawKey.slice(0, 80),
    category,
    name,
    desc: String(raw.desc || (wingetId ? `来自 winget (${wingetId})` : "用户登记的本地命令行工具")).trim().slice(0, 240),
    command,
    winCommand: String(raw.winCommand || command).trim().slice(0, 64),
    extraCommands: [],
    skills: [],
    wingetId,
    brewPkg: String(raw.brewPkg || "").trim().slice(0, 80),
    brewCask: false,
    winLocations: wingetId ? [wingetPkg(wingetId, "*.exe"), wingetPkg(wingetId, "bin", "*.exe")] : [],
    userAdded: true
  };
}

export function createSoftwareManager({
  catalog = SOFTWARE_CATALOG,
  env = process.env,
  platform = process.platform,
  configFile = defaultConfigFile(),
  spawnImpl = spawn,
  injectProcessPath = true,
  onPathChanged = null
} = {}) {
  const isWin = platform === "win32";
  const managerToolName = isWin ? "winget" : "Homebrew";

  // Active & recently failed task states: key -> { key, name, wingetId, action: 'install'|'upgrade'|'uninstall', status: 'queued'|'running'|'failed', phase, percent, detail, log: string[], error }
  const tasks = new Map();
  const queue = [];
  const waiters = new Map();
  const listeners = new Set();

  let activeTaskKey = null;
  let activeChild = null;
  let emitTimer = null;
  let upgradesCache = { at: 0, checking: false, error: "", items: [], byId: new Map(), byCommand: new Map() };
  let activeSearchAbort = null;
  let lastInjectedDirsSig = "";
  const fsWatchers = [];
  let watchDebounce = null;

  function loadUserConfig() {
    try {
      if (!fs.existsSync(configFile)) return { customPaths: {}, extraItems: [] };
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
      return { customPaths, extraItems };
    } catch {
      return { customPaths: {}, extraItems: [] };
    }
  }

  function saveUserConfig(cfg) {
    fs.mkdirSync(path.dirname(configFile), { recursive: true });
    const tmp = `${configFile}.${process.pid}.tmp`;
    const payload = {
      version: 1,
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

  function mergedCatalog() {
    const cfg = loadUserConfig();
    const seenKeys = new Set(catalog.map((x) => x.key));
    const seenWinget = new Set(catalog.map((x) => x.wingetId.toLowerCase()).filter(Boolean));
    const extras = [];
    for (const item2 of cfg.extraItems) {
      if (seenKeys.has(item2.key)) continue;
      if (item2.wingetId && seenWinget.has(item2.wingetId.toLowerCase())) continue;
      seenKeys.add(item2.key);
      if (item2.wingetId) seenWinget.add(item2.wingetId.toLowerCase());
      extras.push(item2);
    }
    return { list: [...catalog, ...extras], customPaths: cfg.customPaths };
  }

  function findPackageManager() {
    return findSoftwareExecutable(isWin ? "winget" : "brew", env, { platform });
  }

  function locateRow(row, customPaths = {}) {
    const custom = customPaths[row.key] || "";
    const cmd = commandNameOf(row, platform);
    if (!cmd && custom && canExecute(custom, platform)) return path.resolve(custom);
    return findSoftwareExecutable(cmd, env, {
      platform,
      winLocations: isWin ? row.winLocations || [] : [],
      customPath: custom
    });
  }

  function discoverExtraPathDirs() {
    const { list, customPaths } = mergedCatalog();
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
    const { list, customPaths } = mergedCatalog();

    const items = list.map((row) => {
      const exePath = locateRow(row, customPaths);
      const customBound = Boolean(customPaths[row.key] && exePath && path.resolve(customPaths[row.key]).toLowerCase() === path.resolve(exePath).toLowerCase());
      const upg = row.wingetId ? upgradesCache.byId.get(row.wingetId.toLowerCase()) : null;
      const task = tasks.get(row.key) || null;
      // Installed either via binary detection OR reported in winget upgrade table
      const installed = Boolean(exePath || upg);
      return {
        key: row.key,
        category: row.category,
        name: row.name,
        desc: row.desc,
        command: commandNameOf(row, platform),
        extraCommands: row.extraCommands || [],
        skills: row.skills || [],
        wingetId: row.wingetId || "",
        userAdded: !!row.userAdded,
        installed,
        customBound,
        location: exePath || "",
        canInstall: canInstallRow(row),
        version: upg?.version || "",
        availableVersion: upg?.available || "",
        hasUpdate: Boolean(upg?.available),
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

    // Also include active tasks for ad-hoc winget packages not yet in catalog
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

    const upgrades = upgradesCache.items.map((u) => {
      const catMatch = items.find((it) => it.wingetId && it.wingetId.toLowerCase() === u.id.toLowerCase());
      const tKey = catMatch ? catMatch.key : `winget:${u.id.toLowerCase()}`;
      const t = tasks.get(tKey) || null;
      return {
        key: tKey,
        name: catMatch?.name || u.name || u.id,
        wingetId: u.id,
        version: u.version,
        availableVersion: u.available,
        inCatalog: !!catMatch,
        category: catMatch?.category || "",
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
    });

    return {
      platform,
      manager: {
        name: managerToolName,
        available: Boolean(pmPath),
        path: pmPath || ""
      },
      categories: [...new Set(items.map((x) => x.category))],
      items,
      adhocTasks,
      upgrades: {
        checking: upgradesCache.checking,
        checkedAt: upgradesCache.at,
        error: upgradesCache.error,
        list: upgrades
      },
      configFile
    };
  }

  function resolveTargetSpec(spec) {
    const { list } = mergedCatalog();
    if (typeof spec === "string") {
      const found = list.find((r) => r.key === spec || (r.wingetId && r.wingetId.toLowerCase() === spec.toLowerCase()));
      if (found) return found;
      if (spec.startsWith("winget:")) {
        const wid = spec.slice("winget:".length);
        const byWid = list.find((r) => r.wingetId && r.wingetId.toLowerCase() === wid.toLowerCase());
        if (byWid) return byWid;
        const upg = upgradesCache.byId.get(wid.toLowerCase());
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
          winLocations: [wingetPkg(wid, "*.exe"), wingetPkg(wid, "bin", "*.exe")]
        };
      }
    }
    throw new Error("无效的软件安装目标");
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

      const { customPaths } = mergedCatalog();
      const exeAfter = locateRow(target, customPaths);
      const succeeded = code === 0 && (action === "uninstall" ? !exeAfter : (Boolean(exeAfter) || !target.command));

      if (succeeded) {
        tasks.delete(key);
        // Clear stale upgrade badge immediately if upgraded or uninstalled
        if ((action === "upgrade" || action === "uninstall") && target.wingetId) {
          const idLo = target.wingetId.toLowerCase();
          upgradesCache.byId.delete(idLo);
          upgradesCache.items = upgradesCache.items.filter((u) => u.id.toLowerCase() !== idLo);
        }
        // Persist online-searched winget installs into user's managed software list automatically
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
      } else if (code === 0 && action !== "uninstall" && target.command && !exeAfter) {
        // Winget exited 0, binary might be GUI-only or installed in a custom path; still clear error if winget succeeded cleanly, or note command lookup
        tasks.delete(key);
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
        phase: "不支持自动操作",
        percent: null,
        detail: "",
        log: [],
        error: `该软件暂未配置 ${managerToolName} 包标识，可使用「定位程序」绑定本地可执行文件。`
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
      child.stdout?.on("data", (c) => { if (stdout.length < 512 * 1024) stdout += String(c); });
      child.stderr?.on("data", (c) => { if (stderr.length < 128 * 1024) stderr += String(c); });
      child.on("error", (err) => done(err));
      child.on("close", (code) => done(null, { code: code ?? -1, stdout, stderr }));
    });
  }

  async function searchOnline(query, { count = 35 } = {}) {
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
        const items = parsed.map((row) => {
          const known = byWinget.get(row.id.toLowerCase());
          const tKey = known ? known.key : `winget:${row.id.toLowerCase()}`;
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
            category: known?.category || "",
            installed: Boolean(known?.installed),
            inCatalog: Boolean(known),
            task: t ? { action: t.action, status: t.status, phase: t.phase || "", percent: t.percent, error: t.error || "" } : null
          };
        });
        return { query: q, items, error: "" };
      }
      const res = await runCliCollect(pmPath, ["search", q], { timeoutMs: 25000, signal: ac.signal });
      const names = res.stdout.split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith("==>")).slice(0, count);
      return {
        query: q,
        items: names.map((n) => ({ key: n, name: n, wingetId: n, version: "", match: "", command: n, desc: "Homebrew 软件包", installed: false, inCatalog: false, task: null })),
        error: ""
      };
    } catch (err) {
      if (ac.signal.aborted) return { query: q, items: [], aborted: true, error: "" };
      return { query: q, items: [], error: err instanceof Error ? err.message : String(err) };
    } finally {
      if (activeSearchAbort === ac) activeSearchAbort = null;
    }
  }

  async function checkUpdates({ force = false } = {}) {
    if (upgradesCache.checking) return readState();
    if (!force && upgradesCache.at && Date.now() - upgradesCache.at < 5 * 60 * 1000) {
      return readState();
    }
    const pmPath = findPackageManager();
    if (!pmPath) {
      upgradesCache = { at: Date.now(), checking: false, error: `未找到 ${managerToolName}`, items: [], byId: new Map(), byCommand: new Map() };
      notifyListeners(true);
      return readState();
    }
    upgradesCache.checking = true;
    upgradesCache.error = "";
    notifyListeners(true);
    try {
      if (isWin) {
        const res = await runCliCollect(
          pmPath,
          ["list", "--upgrade-available", "--source", "winget", "--accept-source-agreements"],
          { timeoutMs: 45000 }
        );
        const rows = parseWingetTable(res.stdout).filter((r) => r.available && r.available !== r.version);
        const byId = new Map();
        for (const r of rows) byId.set(r.id.toLowerCase(), r);
        upgradesCache = {
          at: Date.now(),
          checking: false,
          error: "",
          items: rows,
          byId,
          byCommand: new Map()
        };
      } else {
        const res = await runCliCollect(pmPath, ["outdated", "--verbose"], { timeoutMs: 30000 });
        const rows = [];
        const byId = new Map();
        for (const line of res.stdout.split(/\r?\n/)) {
          const m = /^(\S+)\s+\(([^)]+)\)\s*!=\s*(\S+)/.exec(line.trim());
          if (m) {
            const r = { name: m[1], id: m[1], version: m[2], available: m[3] };
            rows.push(r);
            byId.set(r.id.toLowerCase(), r);
          }
        }
        upgradesCache = { at: Date.now(), checking: false, error: "", items: rows, byId, byCommand: new Map() };
      }
    } catch (err) {
      upgradesCache.checking = false;
      upgradesCache.error = err instanceof Error ? err.message : String(err);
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
    if (emitTimer) { clearTimeout(emitTimer); emitTimer = null; }
    if (watchDebounce) { clearTimeout(watchDebounce); watchDebounce = null; }
    while (fsWatchers.length) {
      try { fsWatchers.pop()?.close(); } catch {}
    }
  }

  // Initial synchronous PATH sync so AllDe terminals inherit existing tools right away
  syncEnvironmentPath();

  return {
    read: readState,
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

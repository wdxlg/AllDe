// sandbox-lowil.mjs — optional OS-level write sandbox for the managed Bash terminal on Windows,
// modelled on DeepSeek Harness dsh-sandbox-windows-acl (self-implemented, different mechanism).
//
// Mechanism: the persistent Bash is started through a tiny launcher that duplicates the current
// user token, lowers it to Low Mandatory Level (S-1-16-4096) and starts Bash with it inside a
// kill-on-close Job object. Windows' no-write-up rule then blocks writes everywhere except
// objects labelled Low (the user's AppData\LocalLow and folders the user labels themselves).
// Reads are unaffected. This is opt-in: mode "off" (default) changes nothing.
//
// Console input: a Low process may not call WriteConsoleInput on the Medium console that the terminal
// (node-pty/ConPTY) created, and the MSYS2 console layer relies on it, so MSYS bash dropped keystrokes and
// hung. When stdin/stdout are a console the launcher therefore starts a Low copy of itself in relay mode,
// which creates its own pseudo console (its conhost then runs at Low as well) and pumps input, output and
// resizes between the two. Pipes (non-console callers) keep the direct path.
//
// Enable: the 「隔离沙箱」 toggle in the chat 「权限」 menu (setting chat.agent.sandbox.enabledWindows = "on").
// That toggle is the single switch; the old opencode.sandbox.mode setting is no longer read. The env var
// OPENCODE_SANDBOX_MODE (off | workspace-write) still overrides it for diagnostics. Managed terminals are
// restarted when the toggle changes. Each writable folder must carry the Low label once:
//   icacls "<folder>" /setintegritylevel (OI)(CI)low
// The extension only runs that command after the local user clicks 「为工作区启用沙箱写入」 (labelFolderForLowWrites).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const SANDBOX_MODES = ['off', 'workspace-write'];

const LAUNCHER_SOURCE = String.raw`using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
static class OcLowIl {
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool OpenProcessToken(IntPtr h, uint access, out IntPtr token);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool DuplicateTokenEx(IntPtr t, uint access, IntPtr sa, int level, int type, out IntPtr nt);
  [DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool ConvertStringSidToSid(string s, out IntPtr sid);
  [DllImport("advapi32.dll")] static extern int GetLengthSid(IntPtr sid);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool SetTokenInformation(IntPtr t, int cls, ref TML info, int len);
  [DllImport("advapi32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool CreateProcessAsUser(IntPtr t, string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref SI si, out PI pi);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool CreateProcessW(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, uint flags, IntPtr env, string cwd, ref SIEX si, out PI pi);
  [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr h, out uint code);
  [DllImport("kernel32.dll")] static extern bool SetConsoleCtrlHandler(IntPtr h, bool add);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr sa, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, ref JELI info, int len);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
  [DllImport("kernel32.dll")] static extern uint ResumeThread(IntPtr t);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int n);
  [DllImport("kernel32.dll")] static extern bool GetConsoleMode(IntPtr h, out uint mode);
  [DllImport("kernel32.dll")] static extern bool SetConsoleMode(IntPtr h, uint mode);
  [DllImport("kernel32.dll")] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out CSBI info);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool CreatePipe(out IntPtr r, out IntPtr w, IntPtr sa, uint size);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool ReadFile(IntPtr h, byte[] buf, uint n, out uint read, IntPtr ov);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool WriteFile(IntPtr h, byte[] buf, uint n, out uint written, IntPtr ov);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool ReadConsoleW(IntPtr h, char[] buf, uint n, out uint read, IntPtr ctl);
  [DllImport("kernel32.dll", SetLastError=true, CharSet=CharSet.Unicode)] static extern bool WriteConsoleW(IntPtr h, char[] buf, uint n, out uint written, IntPtr res);
  [DllImport("kernel32.dll", SetLastError=true)] static extern int CreatePseudoConsole(COORD size, IntPtr hIn, IntPtr hOut, uint flags, out IntPtr hpc);
  [DllImport("kernel32.dll")] static extern int ResizePseudoConsole(IntPtr hpc, COORD size);
  [DllImport("kernel32.dll")] static extern void ClosePseudoConsole(IntPtr hpc);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateProcThreadAttribute(IntPtr list, uint flags, IntPtr attr, IntPtr val, IntPtr size, IntPtr prev, IntPtr retSize);
  [DllImport("kernel32.dll")] static extern void DeleteProcThreadAttributeList(IntPtr list);
  [StructLayout(LayoutKind.Sequential)] struct SAA { public IntPtr Sid; public uint Attributes; }
  [StructLayout(LayoutKind.Sequential)] struct TML { public SAA Label; }
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct SI { public int cb; public string lpReserved, lpDesktop, lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
  [StructLayout(LayoutKind.Sequential)] struct SIEX { public SI StartupInfo; public IntPtr lpAttributeList; }
  [StructLayout(LayoutKind.Sequential)] struct PI { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
  [StructLayout(LayoutKind.Sequential)] struct JBLI { public long PerProcessUserTimeLimit, PerJobUserTimeLimit; public uint LimitFlags; public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize; public uint ActiveProcessLimit; public UIntPtr Affinity; public uint PriorityClass, SchedulingClass; }
  [StructLayout(LayoutKind.Sequential)] struct IOC { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)] struct JELI { public JBLI Basic; public IOC Io; public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed; }
  [StructLayout(LayoutKind.Sequential)] struct COORD { public short X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct SRECT { public short Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] struct CSBI { public COORD Size; public COORD Cursor; public ushort Attr; public SRECT Window; public COORD MaxSize; }
  static string Quote(string a) {
    if (a.Length > 0 && a.IndexOfAny(new char[] { ' ', '\t', '"' }) < 0) return a;
    var sb = new StringBuilder("\""); int bs = 0;
    foreach (char c in a) { if (c == '\\') { bs++; continue; } if (c == '"') { sb.Append('\\', bs * 2 + 1); } else { sb.Append('\\', bs); } bs = 0; sb.Append(c); }
    sb.Append('\\', bs * 2); sb.Append('"'); return sb.ToString();
  }
  static int Fail(string what) { Console.Error.WriteLine("opencode-sandbox: " + what + " failed (win32 error " + Marshal.GetLastWin32Error() + ")"); return 125; }
  static bool IsConsole(IntPtr h) { uint m; return h != IntPtr.Zero && h != new IntPtr(-1) && GetConsoleMode(h, out m); }
  static COORD WindowSize(IntPtr hout) {
    CSBI i; var c = new COORD(); c.X = 120; c.Y = 30;
    if (GetConsoleScreenBufferInfo(hout, out i)) { c.X = (short)(i.Window.Right - i.Window.Left + 1); c.Y = (short)(i.Window.Bottom - i.Window.Top + 1); }
    if (c.X < 2) c.X = 2; if (c.Y < 1) c.Y = 1; return c;
  }
  // Runs at Low integrity. A Low process may not call WriteConsoleInput on the Medium
  // console the terminal created, and the MSYS/Cygwin console layer depends on it, so
  // MSYS bash loses keystrokes there. Host the program in a pseudo console of our own:
  // its conhost is started by this Low process, so it runs at Low too.
  static int Relay(string cmdline) {
    IntPtr hin = GetStdHandle(-10), hout = GetStdHandle(-11);
    uint inMode, outMode; GetConsoleMode(hin, out inMode); GetConsoleMode(hout, out outMode);
    IntPtr inR, inW, outR, outW;
    if (!CreatePipe(out inR, out inW, IntPtr.Zero, 0)) return Fail("CreatePipe");
    if (!CreatePipe(out outR, out outW, IntPtr.Zero, 0)) return Fail("CreatePipe");
    COORD size = WindowSize(hout); IntPtr hpc;
    int hr = CreatePseudoConsole(size, inR, outW, 0, out hpc);
    if (hr != 0) { Console.Error.WriteLine("opencode-sandbox: CreatePseudoConsole failed (hresult " + hr + ")"); return 125; }
    CloseHandle(inR); CloseHandle(outW);
    IntPtr attrSize = IntPtr.Zero; InitializeProcThreadAttributeList(IntPtr.Zero, 1, 0, ref attrSize);
    IntPtr attrs = Marshal.AllocHGlobal(attrSize);
    if (!InitializeProcThreadAttributeList(attrs, 1, 0, ref attrSize)) return Fail("InitializeProcThreadAttributeList");
    if (!UpdateProcThreadAttribute(attrs, 0, (IntPtr)0x00020016, hpc, (IntPtr)IntPtr.Size, IntPtr.Zero, IntPtr.Zero)) return Fail("UpdateProcThreadAttribute");
    var si = new SIEX(); si.StartupInfo.cb = Marshal.SizeOf(typeof(SIEX)); si.lpAttributeList = attrs;
    SetConsoleCtrlHandler(IntPtr.Zero, false);
    PI pi;
    if (!CreateProcessW(null, new StringBuilder(cmdline), IntPtr.Zero, IntPtr.Zero, false, 0x00080000, IntPtr.Zero, null, ref si, out pi)) return Fail("CreateProcess");
    SetConsoleCtrlHandler(IntPtr.Zero, true);
    CloseHandle(pi.hThread);
    SetConsoleMode(hin, 0x0200); // ENABLE_VIRTUAL_TERMINAL_INPUT only: raw keys, ^C as a byte
    SetConsoleMode(hout, outMode | 0x0001 | 0x0004 | 0x0008); // processed, VT processing, no auto CR
    var output = new Thread(() => {
      var buf = new byte[16384]; var dec = Encoding.UTF8.GetDecoder(); var chars = new char[16384 + 4]; uint n, w;
      while (ReadFile(outR, buf, (uint)buf.Length, out n, IntPtr.Zero) && n > 0) {
        int c = dec.GetChars(buf, 0, (int)n, chars, 0); int off = 0;
        while (off < c) {
          char[] seg = chars; if (off > 0) { seg = new char[c - off]; Array.Copy(chars, off, seg, 0, c - off); }
          if (!WriteConsoleW(hout, seg, (uint)(c - off), out w, IntPtr.Zero) || w == 0) break;
          off += (int)w;
        }
      }
    });
    output.IsBackground = true; output.Start();
    var input = new Thread(() => {
      var buf = new char[4096]; uint n, w;
      while (ReadConsoleW(hin, buf, (uint)buf.Length, out n, IntPtr.Zero)) {
        if (n == 0) continue;
        var bytes = Encoding.UTF8.GetBytes(buf, 0, (int)n);
        if (!WriteFile(inW, bytes, (uint)bytes.Length, out w, IntPtr.Zero)) break;
      }
    });
    input.IsBackground = true; input.Start();
    var resize = new Thread(() => {
      while (true) { Thread.Sleep(250); COORD s = WindowSize(hout); if (s.X != size.X || s.Y != size.Y) { size = s; ResizePseudoConsole(hpc, s); } }
    });
    resize.IsBackground = true; resize.Start();
    WaitForSingleObject(pi.hProcess, 0xFFFFFFFF);
    uint code; GetExitCodeProcess(pi.hProcess, out code);
    ClosePseudoConsole(hpc);
    output.Join(2000);
    SetConsoleMode(hin, inMode); SetConsoleMode(hout, outMode);
    DeleteProcThreadAttributeList(attrs); Marshal.FreeHGlobal(attrs);
    return (int)code;
  }
  static int Main(string[] args) {
    if (args.Length == 1 && args[0] == "--version") { Console.WriteLine("opencode-lowil 2"); return 0; }
    if (args.Length >= 2 && args[0] == "--opencode-relay") {
      var rc = new StringBuilder();
      for (int i = 1; i < args.Length; i++) { if (i > 1) rc.Append(' '); rc.Append(Quote(args[i])); }
      return Relay(rc.ToString());
    }
    if (args.Length < 1) { Console.Error.WriteLine("usage: opencode-lowil <program> [args...]"); return 2; }
    IntPtr token, low, sid;
    if (!OpenProcessToken(GetCurrentProcess(), 0x0001 | 0x0002 | 0x0008 | 0x0080 | 0x0100, out token)) return Fail("OpenProcessToken");
    if (!DuplicateTokenEx(token, 0x02000000, IntPtr.Zero, 2, 1, out low)) return Fail("DuplicateTokenEx");
    if (!ConvertStringSidToSid("S-1-16-4096", out sid)) return Fail("ConvertStringSidToSid");
    var tml = new TML(); tml.Label.Sid = sid; tml.Label.Attributes = 0x20;
    if (!SetTokenInformation(low, 25, ref tml, Marshal.SizeOf(typeof(TML)) + GetLengthSid(sid))) return Fail("SetTokenInformation(Low)");
    var cmd = new StringBuilder();
    bool relay = IsConsole(GetStdHandle(-10)) && IsConsole(GetStdHandle(-11)) && Environment.GetEnvironmentVariable("OPENCODE_SANDBOX_NO_RELAY") == null;
    if (relay) { cmd.Append(Quote(System.Reflection.Assembly.GetExecutingAssembly().Location)); cmd.Append(" --opencode-relay"); }
    for (int i = 0; i < args.Length; i++) { if (i > 0 || relay) cmd.Append(' '); cmd.Append(Quote(args[i])); }
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job != IntPtr.Zero) { var info = new JELI(); info.Basic.LimitFlags = 0x2000; SetInformationJobObject(job, 9, ref info, Marshal.SizeOf(typeof(JELI))); }
    var si = new SI(); si.cb = Marshal.SizeOf(typeof(SI)); PI pi;
    SetConsoleCtrlHandler(IntPtr.Zero, true);
    if (!CreateProcessAsUser(low, null, cmd, IntPtr.Zero, IntPtr.Zero, false, 0x00000004 | 0x00000400, IntPtr.Zero, null, ref si, out pi)) return Fail("CreateProcessAsUser");
    if (job != IntPtr.Zero) AssignProcessToJobObject(job, pi.hProcess);
    ResumeThread(pi.hThread);
    WaitForSingleObject(pi.hProcess, 0xFFFFFFFF);
    uint code; GetExitCodeProcess(pi.hProcess, out code);
    return (int)code;
  }
}
`;

export function sandboxMode(configured, env = process.env) {
  const raw = String(env.OPENCODE_SANDBOX_MODE || configured || 'off').trim().toLowerCase();
  return SANDBOX_MODES.includes(raw) ? raw : 'off';
}

/** Same rule as the workbench's isAgentSandboxEnabledValue: unset / false / "off" = off, anything else = on. */
export function isSandboxToggleOn(value) {
  if (value === void 0 || value === null || value === false || value === '') return false;
  if (value === true) return true;
  return String(value).trim().toLowerCase() !== 'off';
}

/** Mode for the managed terminals: the 「隔离沙箱」 toggle (chat.agent.sandbox.enabledWindows); OPENCODE_SANDBOX_MODE overrides. */
export function sandboxModeFromToggle(toggleValue, env = process.env) {
  if (env.OPENCODE_SANDBOX_MODE) return sandboxMode(void 0, env);
  return isSandboxToggleOn(toggleValue) ? 'workspace-write' : 'off';
}

function localAppData(env) {
  return env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

/** Writable scratch inside LocalLow so tools that need TMP keep working at Low integrity. */
export function lowTempDir(env = process.env) {
  const dir = path.join(path.dirname(localAppData(env)), 'LocalLow', 'OpenCode', 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function findCsc(env) {
  const win = env.WINDIR || env.SystemRoot || 'C:\\Windows';
  for (const p of [path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), path.join(win, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')]) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

let cachedLauncher = null;
/** Compiles the launcher once per source hash into %LOCALAPPDATA%\OpenCode\sandbox and returns its path. */
export function ensureLowIlLauncher(env = process.env) {
  if (process.platform !== 'win32') throw new Error('SANDBOX_UNSUPPORTED: 低完整性沙箱只支持 Windows。');
  if (cachedLauncher && fs.existsSync(cachedLauncher)) return cachedLauncher;
  const hash = crypto.createHash('sha256').update(LAUNCHER_SOURCE).digest('hex').slice(0, 12);
  const dir = path.join(localAppData(env), 'OpenCode', 'sandbox');
  const exe = path.join(dir, `opencode-lowil-${hash}.exe`);
  if (!fs.existsSync(exe)) {
    const csc = findCsc(env);
    if (!csc) throw new Error('SANDBOX_UNAVAILABLE: 找不到 .NET Framework 4 的 csc.exe，无法生成沙箱启动器。请关闭 opencode.sandbox.mode 或安装 .NET Framework 4.x。');
    fs.mkdirSync(dir, { recursive: true });
    const src = path.join(dir, `opencode-lowil-${hash}.cs`);
    fs.writeFileSync(src, LAUNCHER_SOURCE, 'utf8');
    const tmp = exe + '.' + process.pid + '.tmp.exe';
    try {
      execFileSync(csc, ['/nologo', '/optimize+', '/target:exe', '/platform:anycpu', `/out:${tmp}`, src], { windowsHide: true, timeout: 60000, stdio: 'pipe' });
      fs.renameSync(tmp, exe);
    } catch (error) {
      try { fs.unlinkSync(tmp); } catch {}
      const detail = String(error?.stdout || error?.message || error).slice(0, 600);
      throw new Error('SANDBOX_UNAVAILABLE: 编译沙箱启动器失败：' + detail);
    }
  }
  cachedLauncher = exe;
  return exe;
}

/**
 * MSYS2 (Git Bash) keeps a per-installation object namespace \\BaseNamedObjects\\msys-2.0S<n>-<key>, keyed on the
 * msys-2.0.dll file. Medium-integrity Git Bash processes of the same installation create it with a Medium label,
 * so a Low-integrity bash from that installation dies at startup (NtCreateDirectoryObject 0xC0000022). The
 * sandboxed shell therefore runs from a private copy of usr\\bin (other folders are junctions to the original),
 * which gets its own namespace. The copy lives under %LOCALAPPDATA% (Medium), so the sandboxed shell cannot alter it.
 */
function removeTree(dir) {
  let st;
  try { st = fs.lstatSync(dir); } catch { return; }
  if (st.isSymbolicLink()) { try { fs.unlinkSync(dir); } catch { fs.rmdirSync(dir); } return; }
  if (!st.isDirectory()) { fs.unlinkSync(dir); return; }
  for (const name of fs.readdirSync(dir)) removeTree(path.join(dir, name));
  fs.rmdirSync(dir);
}

export function gitRootOfBash(executable) {
  if (!executable || !/bash\.exe$/i.test(executable)) return null;
  const dir = path.dirname(executable);
  const parent = path.dirname(dir);
  if (path.basename(dir).toLowerCase() === 'bin' && path.basename(parent).toLowerCase() === 'usr') return path.dirname(parent);
  if (path.basename(dir).toLowerCase() === 'bin') return parent;
  return null;
}

const msysRuntimeCache = new Map();
/** Returns the private MSYS2 root for the sandbox (creating it once, ~100 MB copy of usr\\bin), or null if gitRoot is not MSYS2. */
export function ensureLowIlMsysRuntime(gitRoot, env = process.env) {
  const dll = path.join(gitRoot, 'usr', 'bin', 'msys-2.0.dll');
  if (!fs.existsSync(dll)) return null;
  const st = fs.statSync(dll);
  const key = crypto.createHash('sha256').update(`${path.resolve(gitRoot).toLowerCase()}|${st.size}|${Math.round(st.mtimeMs)}`).digest('hex').slice(0, 12);
  const root = path.join(localAppData(env), 'OpenCode', 'sandbox', `msys-${key}`);
  if (msysRuntimeCache.get(key) === root || fs.existsSync(path.join(root, '.complete'))) { msysRuntimeCache.set(key, root); return root; }
  const tmpRoot = `${root}.${process.pid}.tmp`;
  removeTree(tmpRoot);
  try {
    const srcBin = path.join(gitRoot, 'usr', 'bin');
    const binDir = path.join(tmpRoot, 'usr', 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    for (const entry of fs.readdirSync(srcBin, { withFileTypes: true })) {
      const from = path.join(srcBin, entry.name), to = path.join(binDir, entry.name);
      if (entry.isDirectory()) fs.symlinkSync(from, to, 'junction');
      else if (entry.isFile()) fs.copyFileSync(from, to);
    }
    for (const entry of fs.readdirSync(path.join(gitRoot, 'usr'), { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.toLowerCase() !== 'bin') fs.symlinkSync(path.join(gitRoot, 'usr', entry.name), path.join(tmpRoot, 'usr', entry.name), 'junction');
    }
    for (const entry of fs.readdirSync(gitRoot, { withFileTypes: true })) {
      if (entry.isDirectory() && !['usr', 'tmp'].includes(entry.name.toLowerCase())) fs.symlinkSync(path.join(gitRoot, entry.name), path.join(tmpRoot, entry.name), 'junction');
    }
    fs.symlinkSync(lowTempDir(env), path.join(tmpRoot, 'tmp'), 'junction');
    fs.writeFileSync(path.join(tmpRoot, '.complete'), `${gitRoot}\n`);
    try {
      fs.renameSync(tmpRoot, root);
    } catch (error) {
      if (!fs.existsSync(path.join(root, '.complete'))) throw error;
      removeTree(tmpRoot);
    }
  } catch (error) {
    try { removeTree(tmpRoot); } catch {}
    throw new Error('SANDBOX_UNAVAILABLE: 准备沙箱用的 Git Bash 运行时副本失败：' + String(error?.message || error).slice(0, 400));
  }
  msysRuntimeCache.set(key, root);
  return root;
}

function replacePathPrefix(value, from, to) {
  if (typeof value !== 'string' || !value) return value;
  const norm = (p) => path.resolve(p).toLowerCase();
  const base = norm(from);
  return value.split(';').map((part) => {
    if (!part) return part;
    let full;
    try { full = norm(part); } catch { return part; }
    if (full === base || full.startsWith(base + path.sep)) return path.join(to, path.resolve(part).slice(path.resolve(from).length));
    return part;
  }).join(';');
}

/** True when the folder's ACL carries the Low mandatory label (so Low-integrity processes may write there). */
export function folderAllowsLowWrites(folder) {
  try {
    const out = execFileSync('icacls', [folder], { windowsHide: true, timeout: 15000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return /Mandatory Label\\Low Mandatory Level|S-1-16-4096/i.test(out) || /强制标签\\低强制级别/.test(out);
  } catch {
    return false;
  }
}

export function labelCommandFor(folder) {
  return `icacls "${folder}" /setintegritylevel (OI)(CI)low`;
}

/** Writable roots that still lack the Low label (empty when the sandbox is off or not on Windows). */
export function foldersMissingLowLabel(writableRoots = []) {
  if (process.platform !== 'win32') return [];
  return writableRoots.filter((r) => r && !folderAllowsLowWrites(r));
}

/**
 * Applies the Low label to one folder (inherited by new files/subfolders). Only call after an explicit user click.
 * Changing a mandatory label needs WRITE_OWNER on the folder; folders that only inherit "Modify" (typical on
 * non-system drives) lack it, so on access denied the current user (owner, who may edit the DACL) is granted
 * WRITE_OWNER on that folder and the label is applied again.
 */
export function labelFolderForLowWrites(folder, env = process.env) {
  if (process.platform !== 'win32') throw new Error('SANDBOX_UNSUPPORTED: 低完整性沙箱只支持 Windows。');
  const run = (args) => execFileSync('icacls', args, { windowsHide: true, timeout: 60000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    run([folder, '/setintegritylevel', '(OI)(CI)low']);
  } catch (first) {
    const user = env.USERDOMAIN && env.USERNAME ? `${env.USERDOMAIN}\\${env.USERNAME}` : env.USERNAME;
    let second = first;
    if (user) {
      try {
        run([folder, '/grant', `${user}:(WO)`]);
        run([folder, '/setintegritylevel', '(OI)(CI)low']);
        second = undefined;
      } catch (error) {
        second = error;
      }
    }
    if (second) {
      // OpenCode: 目录属主是 Administrators（例如在管理员权限下创建）时普通用户改不了标签——弹一次 UAC，以管理员身份只执行这一条 icacls。
      const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
      const script = `$p = Start-Process -FilePath 'icacls.exe' -ArgumentList @(${q('"' + folder + '"')}, '/setintegritylevel', '(OI)(CI)low') -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;
      try {
        execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true, timeout: 120000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
      } catch (elevated) {
        throw new Error('需要管理员权限才能给该目录加沙箱写入标签（目录属主不是当前用户），UAC 被取消或执行失败：' + String(elevated?.message || elevated).slice(0, 200));
      }
    }
  }
  if (!folderAllowsLowWrites(folder)) throw new Error('icacls 已执行，但目录仍没有低完整性标签：' + folder);
}

/**
 * Wraps a managed-shell spec. Mode off returns the spec unchanged. In workspace-write mode the shell
 * runs through the Low-integrity launcher; if a writable root lacks the Low label the terminal refuses
 * to start and the error carries the one-line icacls command for the local user.
 */
export function applyLowIlSandbox(spec, { mode, writableRoots = [], env = process.env } = {}) {
  if (mode !== 'workspace-write' || process.platform !== 'win32') return spec;
  const missing = foldersMissingLowLabel(writableRoots);
  if (missing.length) {
    const error = new Error('SANDBOX_LABEL_REQUIRED: 「隔离沙箱」已开启，但工作区目录还没有低完整性写入标签，沙箱终端不会启动（不会退回到无沙箱运行）：' +
      missing.join('；') + '。已在 OpenCode 通知里提供「为工作区启用沙箱写入」按钮，由用户点击后执行；AI 不要自行运行 icacls，也不要重试命令，请告诉用户点击该按钮，或在「权限」菜单关闭「隔离沙箱」。');
    error.code = 'SANDBOX_LABEL_REQUIRED';
    error.missing = missing;
    throw error;
  }
  const launcher = ensureLowIlLauncher(env);
  const tmp = lowTempDir(env);
  let shellExecutable = spec.executable;
  const shellEnv = { ...(spec.env || {}) };
  const gitRoot = gitRootOfBash(spec.executable);
  const msysRoot = gitRoot ? ensureLowIlMsysRuntime(gitRoot, env) : null;
  if (msysRoot) {
    // Run the private copy's bash directly (git\\bin\\bash.exe would re-launch the shared installation).
    shellExecutable = path.join(msysRoot, 'usr', 'bin', 'bash.exe');
    shellEnv.PATH = replacePathPrefix(shellEnv.PATH ?? env.PATH ?? env.Path ?? '', gitRoot, msysRoot);
    if (shellEnv.SHELL) shellEnv.SHELL = shellExecutable;
    if (!shellEnv.MSYSTEM && !env.MSYSTEM) shellEnv.MSYSTEM = 'MINGW64';
    if (!shellEnv.HOME && !env.HOME && env.USERPROFILE) shellEnv.HOME = env.USERPROFILE;
  }
  return {
    ...spec,
    executable: launcher,
    args: [shellExecutable, ...(spec.args || [])],
    env: { ...shellEnv, TMP: tmp, TEMP: tmp, TMPDIR: tmp, OPENCODE_SANDBOX: 'low-integrity' },
    sandbox: { mode, launcher, writableRoots, msysRoot }
  };
}

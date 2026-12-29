// native-helper.mjs — one small native helper for the Windows jobs AllDe used to hand to hidden PowerShell
// (taskbar overlay host, exit reaper and process sweeps, DPAPI, process lookup, global hotkey). Security suites such
// as Huorong flag every hidden powershell.exe launch as a sensitive action and pop a dialog, so the work now runs
// in a C# helper compiled once with the .NET Framework 4 csc.exe that ships with Windows (the same toolchain as the
// sandbox launcher) and cached under %LOCALAPPDATA%\AllDe\helper by source hash. Every caller keeps its old
// PowerShell path as the fallback when the helper is missing or fails to build. ALLDE_NO_NATIVE_HELPER=1 turns
// the helper off. Shared by the main process and the extension host (same source => same cached exe).
import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { execFile, execFileSync, spawn } from 'child_process';

export const NATIVE_HELPER_SOURCE = String.raw`// AllDe native helper: does the jobs AllDe used to hand to hidden PowerShell (security suites such as
// Huorong flag "hidden PowerShell" as a sensitive action). Compiled once with the .NET Framework csc that ships
// with Windows and cached under %LOCALAPPDATA%\AllDe\helper. Commands:
//   overlay                 taskbar overlay host (stdin lines: "S\t<hwnd>\t<b64 description>\t<frames>" / "C\t<hwnd>")
//   reaper <pid> <root>     after <pid> exits: end what that launch left behind (see module-0242)
//   cleanup <pid> <dir>     after <pid> exits (<= 20 s): end every process whose executable is under <dir>
//   exit-sweep <pid> <root> end the process trees of <pid>'s children, then orphans working inside <root>
//   dpapi-protect           stdin base64 -> stdout base64 (CurrentUser)
//   dpapi-unprotect         stdin lines "cipher|entropy" -> stdout lines "#<plain base64>" ("#" on failure)
//   procinfo <pid>          {"CommandLine":...,"CreationDate":"/Date(ms)/"}
//   hotkey <mods> <vk>      RegisterHotKey; prints READY or FAIL, then HOTKEY per press
//   spawn-clean <cwd> <exe> [args..]  start a detached process that inherits none of our handles; prints its pid
//   count-under <root> [ignorePid]    fast Win32 process count whose image path starts with <root>
//   tunnel-guard <hostPid>  when <hostPid> exits (incl. a crash) or our stdin closes, end the registered tunnel
//                           processes (stdin lines "+<pid>" watch, "-<pid>" forget, "q" quit without killing)
//   ext-reaper <ehPid> <mainPid> <appDir>  JobObject extension-host process-tree reaper (replaces resident PowerShell)
using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Threading;
using System.Diagnostics;
using System.Management;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Security.Cryptography;

static class OcNativeHelper
{
    static TextWriter Out;

    [STAThread]
    static int Main(string[] args)
    {
        Out = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true };
        try
        {
            string cmd = args.Length > 0 ? args[0] : "";
            switch (cmd)
            {
                case "--version": Out.WriteLine("allde-native-helper 2 breakaway"); return 0;
                case "overlay": return Overlay();
                case "reaper": return Reaper(int.Parse(args[1]), args[2]);
                case "cleanup": return Cleanup(int.Parse(args[1]), args[2]);
                case "exit-sweep": KillChildren(int.Parse(args[1])); OrphanSweep(args[2]); return 0;
                case "dpapi-protect": return DpapiProtect();
                case "dpapi-unprotect": return DpapiUnprotect();
                case "procinfo": return ProcInfo(int.Parse(args[1]));
                case "spawn-clean": return SpawnClean(args); // hark-exit-cleanup2-20261129
                case "count-under": return CountUnder(args[1], args.Length > 2 ? int.Parse(args[2]) : 0);
                case "hotkey": return Hotkey(uint.Parse(args[1]), uint.Parse(args[2]));
                case "tunnel-guard": return TunnelGuard(int.Parse(args[1])); // impl-remote-20261210
                case "ext-reaper": return ExtReaper(int.Parse(args[1]), args.Length > 2 ? int.Parse(args[2]) : 0, args.Length > 3 ? args[3] : "");
            }
            Console.Error.WriteLine("unknown command");
            return 2;
        }
        catch (Exception e)
        {
            try { Console.Error.WriteLine(e.Message); } catch { }
            return 1;
        }
    }

    static TextReader In() { return new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); }

    // ---- taskbar overlay host ----
    static int Overlay()
    {
        var input = In();
        Out.WriteLine("ready");
        while (true)
        {
            string line = input.ReadLine();
            if (line == null) break;
            string r;
            try
            {
                string[] p = line.Split('\t');
                if (p[0] == "S") r = OcTaskbarOverlay.Set(long.Parse(p[1]), Encoding.UTF8.GetString(Convert.FromBase64String(p[2])), p[3]);
                else if (p[0] == "C") r = OcTaskbarOverlay.Clear(long.Parse(p[1]));
                else r = "err unknown";
            }
            catch (Exception e) { r = "err " + e.Message; }
            Out.WriteLine(r);
        }
        return 0;
    }

    // ---- processes ----
    class P { public int Id; public int Parent; public string Name = ""; public string Exe; public string Cmd = ""; public DateTime Created = DateTime.MinValue; }

    static List<P> Snapshot()
    {
        var list = new List<P>();
        using (var searcher = new ManagementObjectSearcher("SELECT ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine,CreationDate FROM Win32_Process"))
        using (var results = searcher.Get())
        {
            foreach (ManagementObject o in results)
            {
                using (o)
                {
                    try
                    {
                        var p = new P();
                        p.Id = Convert.ToInt32(o["ProcessId"]);
                        p.Parent = Convert.ToInt32(o["ParentProcessId"]);
                        p.Name = o["Name"] as string ?? "";
                        p.Exe = o["ExecutablePath"] as string;
                        p.Cmd = o["CommandLine"] as string ?? "";
                        string cd = o["CreationDate"] as string;
                        if (!string.IsNullOrEmpty(cd)) p.Created = ManagementDateTimeConverter.ToDateTime(cd);
                        list.Add(p);
                    }
                    catch { }
                }
            }
        }
        return list;
    }

    static Dictionary<int, List<P>> Kids(List<P> all)
    {
        var kids = new Dictionary<int, List<P>>();
        foreach (var x in all)
        {
            List<P> l;
            if (!kids.TryGetValue(x.Parent, out l)) { l = new List<P>(); kids[x.Parent] = l; }
            l.Add(x);
        }
        return kids;
    }

    static bool StartsWithI(string s, string prefix) { return s != null && s.StartsWith(prefix, StringComparison.OrdinalIgnoreCase); }
    static bool ContainsI(string s, string part) { return s != null && s.IndexOf(part, StringComparison.OrdinalIgnoreCase) >= 0; }
    static bool IsUpdaterCmd(string cmd) { return ContainsI(cmd, "apply-live-update") || ContainsI(cmd, "allde-switch-") || ContainsI(cmd, "--coordinated-update-v2"); }
    static int SelfId() { return Process.GetCurrentProcess().Id; }

    static void Kill(int id)
    {
        try { using (var p = Process.GetProcessById(id)) p.Kill(); } catch { }
    }

    static void LogReap(string mode, int targetPid, List<P> all, IEnumerable<int> hitIds, IEnumerable<int> protectIds)
    {
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AllDe", "helper");
            Directory.CreateDirectory(dir);
            string logPath = Path.Combine(dir, "reaper.log");
            try { var fi = new FileInfo(logPath); if (fi.Exists && fi.Length > 65536) File.WriteAllText(logPath, "", Encoding.UTF8); } catch { }
            var byId = new Dictionary<int, P>();
            if (all != null) foreach (var x in all) byId[x.Id] = x;
            var sb = new StringBuilder();
            sb.Append(DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff")).Append(" [").Append(mode).Append("] target=").Append(targetPid).Append(" self=").Append(SelfId());
            if (protectIds != null)
            {
                var ps = new List<string>();
                foreach (int id in protectIds) { P x; ps.Add(byId.TryGetValue(id, out x) ? (id + ":" + x.Name) : id.ToString()); }
                if (ps.Count > 0) sb.Append(" protect=[").Append(string.Join(",", ps.ToArray())).Append("]");
            }
            if (hitIds != null)
            {
                var hs = new List<string>();
                foreach (int id in hitIds) { P x; hs.Add(byId.TryGetValue(id, out x) ? (id + ":" + x.Name + "(p=" + x.Parent + ")") : id.ToString()); }
                if (hs.Count > 0) sb.Append(" hit=[").Append(string.Join(",", hs.ToArray())).Append("]");
            }
            sb.AppendLine();
            File.AppendAllText(logPath, sb.ToString(), Encoding.UTF8);
        }
        catch { }
    }

    // Like taskkill /T /F: the descendants first, then the process itself (never kills a live updater tree).
    static void KillTree(int id, Dictionary<int, List<P>> kids, Dictionary<int, P> byId, HashSet<int> seen, int self)
    {
        if (id == self || !seen.Add(id)) return;
        P info;
        if (byId != null && byId.TryGetValue(id, out info) && IsUpdaterCmd(info.Cmd)) return;
        List<P> l;
        if (kids.TryGetValue(id, out l)) foreach (var c in l) KillTree(c.Id, kids, byId, seen, self);
        Kill(id);
    }

    static int Reaper(int mainPid, string rootArg)
    {
        string root = rootArg.TrimEnd('\\') + "\\";
        int self = SelfId();
        Process mainProc;
        DateTime mainStart;
        try { mainProc = Process.GetProcessById(mainPid); mainStart = mainProc.StartTime; } catch { return 0; }
        try { mainProc.WaitForExit(); } catch { }
        DateTime exitAt = DateTime.Now;
        Thread.Sleep(4000);
        for (int round = 0; round < 4; round++)
        {
            var all = Snapshot();
            var kids = Kids(all);
            // A newer AllDe window (relaunch, or the user opened it again) and everything under it is left alone.
            var protect = new HashSet<int>();
            var pq = new Queue<int>();
            foreach (var x in all)
            {
                if (x.Id != mainPid && StartsWithI(x.Exe, root) && string.Equals(x.Name, "AllDe.exe", StringComparison.OrdinalIgnoreCase))
                {
                    bool isNewMain = !ContainsI(x.Cmd, "--type=") && !ContainsI(x.Cmd, "--node-ipc");
                    bool isNewer = x.Created > mainStart.AddSeconds(2);
                    if (isNewMain || isNewer) { if (protect.Add(x.Id)) pq.Enqueue(x.Id); }
                }
            }
            while (pq.Count > 0)
            {
                List<P> l;
                if (kids.TryGetValue(pq.Dequeue(), out l)) foreach (var c in l) if (protect.Add(c.Id)) pq.Enqueue(c.Id);
            }
            if (protect.Count > 0)
            {
                LogReap("reaper-skip", mainPid, all, null, protect);
                return 0;
            }
            var hit = new HashSet<int>();
            var q = new Queue<int>();
            q.Enqueue(mainPid);
            while (q.Count > 0)
            {
                List<P> l;
                if (kids.TryGetValue(q.Dequeue(), out l))
                    foreach (var c in l)
                        if (c.Created >= mainStart.AddSeconds(-1) && c.Created <= exitAt && !protect.Contains(c.Id) && !IsUpdaterCmd(c.Cmd) && hit.Add(c.Id)) q.Enqueue(c.Id);
            }
            // If a newer AllDe window is already running, never do a broad root-wide AllDe.exe sweep (prevents killing new shared-process/renderer).
            if (protect.Count == 0)
            {
                foreach (var x in all) if (StartsWithI(x.Exe, root) && x.Created <= exitAt && !protect.Contains(x.Id) && !IsUpdaterCmd(x.Cmd)) hit.Add(x.Id);
            }
            // hark-exit-cleanup-20261129: a helper whose executable lives outside the install (cloudflared, the conhost of a
            // PTY, python/uv of an MCP server) but inherited the install folder as its working directory keeps the folder
            // locked after quit. Once the extension host is gone its parent chain no longer leads to mainPid, so match it
            // by cwd instead: started during this launch (creation time inside [mainStart, exitAt], so a reused PID never
            // matches) and orphaned or under one already being ended (a shell the user opened from Explorer is left alone).
            var liveIds = new HashSet<int>();
            foreach (var x in all) liveIds.Add(x.Id);
            foreach (var x in all)
            {
                if (x.Id == self || x.Id == mainPid || hit.Contains(x.Id) || protect.Contains(x.Id) || IsUpdaterCmd(x.Cmd)) continue;
                if (x.Created < mainStart.AddSeconds(-1) || x.Created > exitAt) continue;
                if (string.Equals(x.Name, "explorer.exe", StringComparison.OrdinalIgnoreCase)) continue;
                if (liveIds.Contains(x.Parent) && !hit.Contains(x.Parent)) continue;
                if (StartsWithI(Cwd(x.Id), root)) hit.Add(x.Id);
            }
            hit.Remove(self);
            hit.Remove(mainPid);
            if (hit.Count == 0) break;
            LogReap("reaper-kill-r" + round, mainPid, all, hit, protect);
            foreach (int id in hit) Kill(id);
            Thread.Sleep(1000);
        }
        return 0;
    }

    static int Cleanup(int pid, string dirArg)
    {
        DateTime ocStarted = DateTime.Now.AddSeconds(-1); // hark-firstopen-20261127: spare an AllDe launched after closing began
        string dir = dirArg.TrimEnd('\\') + "\\";
        for (int i = 0; i < 80; i++)
        {
            try { using (var p = Process.GetProcessById(pid)) { if (p.HasExited) break; } } catch { break; }
            Thread.Sleep(250);
        }
        int self = SelfId();
        var all = Snapshot();
        var kids = Kids(all);
        var protect = new HashSet<int>();
        var pq = new Queue<int>();
        foreach (var x in all)
        {
            if (x.Id != pid && StartsWithI(x.Exe, dir) && string.Equals(x.Name, "AllDe.exe", StringComparison.OrdinalIgnoreCase)
                && !ContainsI(x.Cmd, "--type=") && !ContainsI(x.Cmd, "--node-ipc"))
            {
                if (protect.Add(x.Id)) pq.Enqueue(x.Id);
            }
        }
        while (pq.Count > 0)
        {
            List<P> l;
            if (kids.TryGetValue(pq.Dequeue(), out l)) foreach (var c in l) if (protect.Add(c.Id)) pq.Enqueue(c.Id);
        }
        if (protect.Count > 0)
        {
            LogReap("cleanup-skip", pid, all, null, protect);
            return 0;
        }
        var hit = new List<int>();
        foreach (var x in all) if (x.Id != pid && x.Id != self && !protect.Contains(x.Id) && !IsUpdaterCmd(x.Cmd) && StartsWithI(x.Exe, dir) && StartedBefore(x.Id, ocStarted)) hit.Add(x.Id);
        if (hit.Count > 0)
        {
            LogReap("cleanup-kill", pid, all, hit, protect);
            foreach (int id in hit) Kill(id);
        }
        return 0;
    }

    // ---- tunnel guard (impl-remote-20261210; CursorWeb tunnel-guard.js idea, without PowerShell or a Job Object) ----
    // The extension host starts this once and keeps its stdin pipe. The host exiting (closing AllDe, reloading,
    // crashing, being killed) either ends the pipe or is seen by waiting on the host process itself; then every
    // tunnel process the host registered (cloudflared / ngrok / the tailscale funnel CLI, never tailscaled) is ended
    // with its process tree. Each registered process is opened when registered and kept open, so its PID cannot be
    // reused by an unrelated process while we watch it.
    static int TunnelGuard(int hostPid)
    {
        Process host;
        try { host = Process.GetProcessById(hostPid); } catch { return 0; }
        var watched = new Dictionary<int, Process>();
        var gate = new object();
        var fire = new ManualResetEvent(false);
        bool quit = false;
        var reader = new Thread(() =>
        {
            try
            {
                var input = In();
                string line;
                while ((line = input.ReadLine()) != null)
                {
                    line = line.Trim();
                    if (line == "q") { lock (gate) quit = true; break; }
                    if (line.Length < 2) continue;
                    int pid;
                    if (!int.TryParse(line.Substring(1), out pid) || pid <= 0) continue;
                    lock (gate)
                    {
                        if (line[0] == '+') { if (!watched.ContainsKey(pid)) { try { watched[pid] = Process.GetProcessById(pid); } catch { } } }
                        else if (line[0] == '-') { Process p; if (watched.TryGetValue(pid, out p)) { watched.Remove(pid); try { p.Dispose(); } catch { } } }
                    }
                    Out.WriteLine("ok " + line);
                }
            }
            catch { }
            fire.Set();
        });
        reader.IsBackground = true;
        reader.Start();
        var waiter = new Thread(() => { try { host.WaitForExit(); } catch { } fire.Set(); });
        waiter.IsBackground = true;
        waiter.Start();
        fire.WaitOne();
        lock (gate)
        {
            if (quit) return 0;
            var targets = new List<int>();
            foreach (var kv in watched) { try { if (!kv.Value.HasExited) targets.Add(kv.Key); } catch { } }
            if (targets.Count == 0) return 0;
            int self = SelfId();
            List<P> all = null;
            try { all = Snapshot(); } catch { }
            var kids = all != null ? Kids(all) : new Dictionary<int, List<P>>();
            var byId = new Dictionary<int, P>();
            if (all != null) foreach (var x in all) byId[x.Id] = x;
            var seen = new HashSet<int>();
            LogReap("tunnel-guard", hostPid, all, targets, null);
            foreach (int id in targets) KillTree(id, kids, byId, seen, self);
            Thread.Sleep(500);
            foreach (int id in targets) { try { if (!watched[id].HasExited) watched[id].Kill(); } catch { } }
        }
        return 0;
    }

    static bool StartedBefore(int id, DateTime t) { try { using (var p = Process.GetProcessById(id)) return p.StartTime <= t; } catch { return false; } }

    static void KillChildren(int pid)
    {
        try
        {
            int self = SelfId();
            var all = Snapshot();
            var kids = Kids(all);
            var byId = new Dictionary<int, P>();
            foreach (var x in all) byId[x.Id] = x;
            var seen = new HashSet<int>();
            List<P> l;
            if (kids.TryGetValue(pid, out l))
                foreach (var c in l)
                    if (!IsUpdaterCmd(c.Cmd)) KillTree(c.Id, kids, byId, seen, self);
        }
        catch { }
    }

    // A console host or helper whose parent already died can keep its working directory inside the install
    // (an orphaned conhost.exe held E:\allde open for a day); end those so the folder can be moved.
    static void OrphanSweep(string root)
    {
        try
        {
            int self = SelfId();
            var alive = new HashSet<int>();
            foreach (var p in Process.GetProcesses()) { alive.Add(p.Id); p.Dispose(); }
            var all = Snapshot();
            var kids = Kids(all);
            var byId = new Dictionary<int, P>();
            foreach (var x in all) byId[x.Id] = x;
            var seen = new HashSet<int>();
            foreach (var x in all)
            {
                if (x.Id == self || IsUpdaterCmd(x.Cmd) || string.Equals(x.Name, "AllDe.exe", StringComparison.OrdinalIgnoreCase) || string.Equals(x.Name, "explorer.exe", StringComparison.OrdinalIgnoreCase) || alive.Contains(x.Parent)) continue;
                string cwd = Cwd(x.Id);
                if (StartsWithI(cwd, root) || StartsWithI(x.Exe, root)) KillTree(x.Id, kids, byId, seen, self);
            }
        }
        catch { }
    }

    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int a, bool i, int pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr h, IntPtr a, byte[] b, int n, out IntPtr r);
    [DllImport("kernel32.dll")] static extern bool IsWow64Process(IntPtr h, out bool w);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageName(IntPtr h, int flags, StringBuilder exe, ref int size);
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int c, byte[] b, int n, out int r);

    static string FastExePath(int pid)
    {
        IntPtr h = OpenProcess(0x1000, false, pid);
        if (h == IntPtr.Zero) return null;
        try
        {
            var sb = new StringBuilder(1024);
            int cap = sb.Capacity;
            return QueryFullProcessImageName(h, 0, sb, ref cap) && cap > 0 ? sb.ToString(0, cap) : null;
        }
        catch { return null; }
        finally { CloseHandle(h); }
    }

    static int CountUnder(string rootArg, int ignorePid)
    {
        string prefix = Path.GetFullPath(rootArg).TrimEnd('\\', '/') + "\\";
        int self = SelfId(), count = 0;
        foreach (var p in Process.GetProcesses())
        {
            int id = 0;
            try { id = p.Id; } catch { }
            finally { try { p.Dispose(); } catch { } }
            if (id <= 0 || id == self || id == ignorePid) continue;
            if (StartsWithI(FastExePath(id), prefix)) count++;
        }
        Out.WriteLine(count);
        return 0;
    }

    static string Cwd(int pid)
    {
        if (IntPtr.Size != 8) return null;
        IntPtr h = OpenProcess(0x0410, false, pid);
        if (h == IntPtr.Zero) return null;
        try
        {
            bool w; IsWow64Process(h, out w); if (w) return null;
            var pbi = new byte[48]; int rl; if (NtQueryInformationProcess(h, 0, pbi, 48, out rl) != 0) return null;
            long peb = BitConverter.ToInt64(pbi, 8); var b8 = new byte[8]; IntPtr rd;
            if (!ReadProcessMemory(h, new IntPtr(peb + 0x20), b8, 8, out rd)) return null;
            long pp = BitConverter.ToInt64(b8, 0); var us = new byte[16];
            if (!ReadProcessMemory(h, new IntPtr(pp + 0x38), us, 16, out rd)) return null;
            int len = BitConverter.ToUInt16(us, 0); long buf = BitConverter.ToInt64(us, 8);
            var s = new byte[len]; if (!ReadProcessMemory(h, new IntPtr(buf), s, len, out rd)) return null;
            return Encoding.Unicode.GetString(s);
        }
        catch { return null; }
        finally { CloseHandle(h); }
    }

    // hark-exit-cleanup2-20261129: start a long-lived detached daemon (portable tailscaled) without inheriting AllDe's handles.
    // Node's spawn always calls CreateProcess with bInheritHandles=TRUE, so a detached child inherited the
    // extension host's open log files (data\user-data\logs\<session>\window1\exthost\*.log, opened inheritable)
    // and kept the install folder locked for as long as it ran - long after AllDe itself was closed.
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct OcSi { public int cb; public string lpReserved, lpDesktop, lpTitle; public int dwX, dwY, dwXSize, dwYSize, dwXCountChars, dwYCountChars, dwFillAttribute, dwFlags; public short wShowWindow, cbReserved2; public IntPtr lpReserved2, hStdInput, hStdOutput, hStdError; }
    [StructLayout(LayoutKind.Sequential)]
    struct OcPi { public IntPtr hProcess, hThread; public int dwProcessId, dwThreadId; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "CreateProcessW")]
    static extern bool OcCreateProcess(string app, StringBuilder cmd, IntPtr pa, IntPtr ta, bool inherit, int flags, IntPtr env, string cwd, ref OcSi si, out OcPi pi);

    static string QuoteArg(string a)
    {
        if (a.Length > 0 && a.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return a;
        var sb = new StringBuilder("\"");
        int bs = 0;
        foreach (char c in a)
        {
            if (c == '\\') { bs++; continue; }
            if (c == '"') { sb.Append('\\', bs * 2 + 1); sb.Append('"'); bs = 0; continue; }
            sb.Append('\\', bs); bs = 0; sb.Append(c);
        }
        sb.Append('\\', bs * 2); sb.Append('"');
        return sb.ToString();
    }

    static int SpawnClean(string[] args)
    {
        if (args.Length < 3) { Console.Error.WriteLine("usage: spawn-clean <cwd> <exe> [args..]"); return 2; }
        string cwd = args[1], exe = args[2];
        var cmd = new StringBuilder(QuoteArg(exe));
        for (int i = 3; i < args.Length; i++) cmd.Append(' ').Append(QuoteArg(args[i]));
        var si = new OcSi(); si.cb = Marshal.SizeOf(typeof(OcSi)); si.dwFlags = 1; si.wShowWindow = 0; // STARTF_USESHOWWINDOW, SW_HIDE
        OcPi pi;
        string workDir = string.IsNullOrEmpty(cwd) ? null : cwd;
        // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_BREAKAWAY_FROM_JOB so detached helpers
        // (live updater, portable tailscaled) escape ExtReaper's JobObject; fall back without BREAKAWAY
        // if an outer non-breakaway job denies it.
        const int DETACHED_FLAGS = 0x00000008 | 0x00000200;
        const int BREAKAWAY_FLAG = 0x01000000;
        if (!OcCreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, DETACHED_FLAGS | BREAKAWAY_FLAG, IntPtr.Zero, workDir, ref si, out pi))
        {
            if (!OcCreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, DETACHED_FLAGS, IntPtr.Zero, workDir, ref si, out pi))
            {
                Console.Error.WriteLine("CreateProcess failed: " + Marshal.GetLastWin32Error());
                return 1;
            }
        }
        CloseHandle(pi.hThread); CloseHandle(pi.hProcess);
        Out.WriteLine(pi.dwProcessId);
        return 0;
    }

    static int ProcInfo(int pid)
    {
        using (var searcher = new ManagementObjectSearcher("SELECT CommandLine,CreationDate FROM Win32_Process WHERE ProcessId=" + pid))
        using (var results = searcher.Get())
        {
            foreach (ManagementObject o in results)
            {
                using (o)
                {
                    string cmd = o["CommandLine"] as string;
                    string cd = o["CreationDate"] as string;
                    string date = "null";
                    if (!string.IsNullOrEmpty(cd))
                    {
                        long ms = (long)(ManagementDateTimeConverter.ToDateTime(cd).ToUniversalTime() - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;
                        date = "\"/Date(" + ms + ")/\"";
                    }
                    Out.WriteLine("{\"CommandLine\":" + (cmd == null ? "null" : Json(cmd)) + ",\"CreationDate\":" + date + "}");
                    return 0;
                }
            }
        }
        Out.WriteLine("null");
        return 3;
    }

    static string Json(string s)
    {
        var sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            if (c == '"' || c == '\\') sb.Append('\\').Append(c);
            else if (c < 0x20) sb.Append("\\u").Append(((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }

    // ---- DPAPI (CurrentUser), same API PowerShell used, so existing data stays readable ----
    static int DpapiProtect()
    {
        byte[] data = Convert.FromBase64String(In().ReadToEnd().Trim());
        Out.Write(Convert.ToBase64String(ProtectedData.Protect(data, null, DataProtectionScope.CurrentUser)));
        return 0;
    }

    static int DpapiUnprotect()
    {
        foreach (string raw in In().ReadToEnd().Split('\n'))
        {
            string l = raw.Trim();
            if (l.Length == 0) continue;
            string r = "";
            try
            {
                string[] p = l.Split('|');
                byte[] entropy = p.Length > 1 && p[1].Length > 0 ? Encoding.UTF8.GetBytes(p[1]) : null;
                r = Convert.ToBase64String(ProtectedData.Unprotect(Convert.FromBase64String(p[0]), entropy, DataProtectionScope.CurrentUser));
            }
            catch { r = ""; }
            Out.WriteLine("#" + r);
        }
        return 0;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateJobObject(IntPtr attr, string name);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool TerminateJobObject(IntPtr job, uint code);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION info, uint len);
    [DllImport("kernel32.dll", SetLastError = true)] static extern bool QueryInformationJobObject(IntPtr job, int infoClass, IntPtr buf, uint len, out uint retLen);
    [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr h, uint ms);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr CreateToolhelp32Snapshot(uint flags, uint pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool Process32FirstW(IntPtr snap, ref PROCESSENTRY32W pe);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool Process32NextW(IntPtr snap, ref PROCESSENTRY32W pe);
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit;
        public long PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize;
        public UIntPtr MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass;
        public uint SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct IO_COUNTERS
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct PROCESSENTRY32W
    {
        public uint dwSize, cntUsage, th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID, cntThreads, th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szExeFile;
    }

    static List<int> FastDescendantPids(int rootPid, int selfPid)
    {
        var kids = new Dictionary<int, List<int>>();
        IntPtr snap = CreateToolhelp32Snapshot(0x00000002, 0);
        if (snap != IntPtr.Zero && snap != new IntPtr(-1))
        {
            try
            {
                var pe = new PROCESSENTRY32W();
                pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
                if (Process32FirstW(snap, ref pe))
                {
                    do
                    {
                        int pid = (int)pe.th32ProcessID;
                        int ppid = (int)pe.th32ParentProcessID;
                        if (pid == selfPid) continue;
                        List<int> list;
                        if (!kids.TryGetValue(ppid, out list)) { list = new List<int>(); kids[ppid] = list; }
                        list.Add(pid);
                    } while (Process32NextW(snap, ref pe));
                }
            }
            finally { CloseHandle(snap); }
        }
        var result = new List<int>();
        var seen = new HashSet<int> { rootPid, selfPid };
        var q = new Queue<int>();
        q.Enqueue(rootPid);
        while (q.Count > 0)
        {
            List<int> list;
            if (kids.TryGetValue(q.Dequeue(), out list))
            {
                foreach (int c in list)
                {
                    if (seen.Add(c)) { result.Add(c); q.Enqueue(c); }
                }
            }
        }
        return result;
    }

    static List<int> JobProcessIds(IntPtr job)
    {
        var pids = new List<int>();
        if (job == IntPtr.Zero) return pids;
        uint bufLen = (uint)(8 + 512 * IntPtr.Size);
        IntPtr buf = Marshal.AllocHGlobal((int)bufLen);
        try
        {
            uint retLen;
            if (QueryInformationJobObject(job, 3, buf, bufLen, out retLen) && retLen >= 8)
            {
                int count = Marshal.ReadInt32(buf, 4);
                int max = (int)((retLen - 8) / (uint)IntPtr.Size);
                if (count > max) count = max;
                for (int i = 0; i < count; i++)
                {
                    int pid = (int)Marshal.ReadIntPtr(buf, 8 + i * IntPtr.Size).ToInt64();
                    if (pid > 0) pids.Add(pid);
                }
            }
        }
        catch { }
        finally { Marshal.FreeHGlobal(buf); }
        return pids;
    }

    // Native replacement for resident allde-reaper-v2.ps1: zero PowerShell, zero csc.exe at startup, zero WMI until quit.
    // Sets JOB_OBJECT_LIMIT_BREAKAWAY_OK so spawn-clean (live updater, tailscaled) escapes the job cleanly,
    // and double-checks job members before terminating so a fallback-spawned live updater is never killed.
    static int ExtReaper(int ehPid, int mainPid, string appDir)
    {
        const int ACC = 0x0100 | 0x0001 | 0x00100000 | 0x1000;
        int self = SelfId();
        IntPtr hEh = OpenProcess(ACC, false, ehPid);
        if (hEh == IntPtr.Zero) return 0;
        IntPtr hMain = mainPid > 0 ? OpenProcess(ACC, false, mainPid) : IntPtr.Zero;
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        var initialKids = FastDescendantPids(ehPid, self);
        try
        {
            if (job != IntPtr.Zero)
            {
                var limits = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                limits.BasicLimitInformation.LimitFlags = 0x00000800u; // JOB_OBJECT_LIMIT_BREAKAWAY_OK (requires JobObjectExtendedLimitInformation = 9)
                SetInformationJobObject(job, 9, ref limits, (uint)Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION)));
                AssignProcessToJobObject(job, hEh);
                foreach (int kid in initialKids)
                {
                    IntPtr hk = OpenProcess(ACC, false, kid);
                    if (hk != IntPtr.Zero) { AssignProcessToJobObject(job, hk); CloseHandle(hk); }
                }
            }
            WaitForSingleObject(hEh, 0xFFFFFFFFu);
            DateTime ehExit = DateTime.Now;
            Thread.Sleep(1500);
            if (job != IntPtr.Zero)
            {
                var jobPids = JobProcessIds(job);
                if (jobPids.Count > 0)
                {
                    var snap = Snapshot();
                    var byId = new Dictionary<int, P>();
                    foreach (var x in snap) byId[x.Id] = x;
                    bool hasProtected = false;
                    foreach (int jp in jobPids)
                    {
                        P info;
                        if (jp == self || (byId.TryGetValue(jp, out info) && IsUpdaterCmd(info.Cmd)))
                        {
                            hasProtected = true;
                            break;
                        }
                    }
                    if (hasProtected)
                    {
                        foreach (int jp in jobPids)
                        {
                            P info;
                            if (jp == self || (byId.TryGetValue(jp, out info) && IsUpdaterCmd(info.Cmd))) continue;
                            Kill(jp);
                        }
                    }
                    else
                    {
                        TerminateJobObject(job, 0);
                    }
                }
            }
            if (hMain != IntPtr.Zero && !string.IsNullOrEmpty(appDir))
            {
                if (WaitForSingleObject(hMain, 20000u) == 0)
                {
                    Thread.Sleep(2500);
                    string pre = appDir.TrimEnd('\\', '/') + "\\";
                    var all = Snapshot();
                    bool liveMain = false;
                    foreach (var x in all)
                    {
                        if (x.Id != mainPid && string.Equals(x.Name, "AllDe.exe", StringComparison.OrdinalIgnoreCase) && StartsWithI(x.Exe, pre) && !ContainsI(x.Cmd, "--type=") && !ContainsI(x.Cmd, "--node-ipc"))
                        {
                            liveMain = true;
                            break;
                        }
                    }
                    if (!liveMain)
                    {
                        var kidSet = new HashSet<int>(initialKids);
                        foreach (var x in all)
                        {
                            if (x.Id == self || !StartsWithI(x.Exe, pre) || IsUpdaterCmd(x.Cmd)) continue;
                            if (x.Created != DateTime.MinValue && x.Created >= ehExit) continue;
                            if (x.Parent == mainPid || x.Parent == ehPid || kidSet.Contains(x.Id)) Kill(x.Id);
                        }
                    }
                }
            }
        }
        finally
        {
            if (job != IntPtr.Zero) CloseHandle(job);
            if (hMain != IntPtr.Zero) CloseHandle(hMain);
            CloseHandle(hEh);
        }
        return 0;
    }

    // ---- global hotkey ----
    [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr h; public uint m; public IntPtr w; public IntPtr l; public uint t; public int x; public int y; }
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h, int id, uint mods, uint vk);
    [DllImport("user32.dll")] static extern int GetMessage(out MSG msg, IntPtr h, uint a, uint b);

    static int Hotkey(uint mods, uint vk)
    {
        if (!RegisterHotKey(IntPtr.Zero, 1, mods | 0x4000, vk)) { Out.WriteLine("FAIL"); return 0; }
        Out.WriteLine("READY");
        MSG msg;
        while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { if (msg.m == 0x0312) Out.WriteLine("HOTKEY"); }
        return 0;
    }
}

static class OcTaskbarOverlay
{
    const int SmCxSmIcon = 49;
    static readonly int[] StandardOverlaySizes = { 16, 20, 24, 32 };
    static ITaskbarList3 taskbarList;
    static readonly Dictionary<long, Icon> liveIcons = new Dictionary<long, Icon>();

    public static int PixelSize(long hwnd)
    {
        try
        {
            uint dpi = 0;
            // Per-monitor aware thread, so the real monitor DPI is read even from a helper process.
            try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { }
            try
            {
                IntPtr monitor = MonitorFromWindow(new IntPtr(hwnd), 2);
                uint dx, dy;
                if (monitor != IntPtr.Zero && GetDpiForMonitor(monitor, 0, out dx, out dy) == 0) dpi = dx;
            }
            catch { dpi = 0; }
            if (dpi == 0) { try { dpi = GetDpiForWindow(new IntPtr(hwnd)); } catch { dpi = 0; } }
            if (dpi == 0) { try { dpi = GetDpiForSystem(); } catch { dpi = 0; } }
            if (dpi > 0)
            {
                try { int scaled = GetSystemMetricsForDpi(SmCxSmIcon, dpi); if (scaled > 0) return Clamp(scaled); } catch { }
            }
            int sys = GetSystemMetrics(SmCxSmIcon);
            if (sys > 0) return Clamp(sys);
        }
        catch { }
        return 16;
    }

    public static string Set(long hwnd, string description, string framesSpec)
    {
        var frames = new Dictionary<int, byte[]>();
        foreach (string part in framesSpec.Split(';'))
        {
            int eq = part.IndexOf('=');
            if (eq <= 0) continue;
            frames[int.Parse(part.Substring(0, eq))] = Convert.FromBase64String(part.Substring(eq + 1));
        }
        if (frames.Count == 0) return "err no-frames";
        int target = PixelSize(hwnd);
        int pick = -1;
        if (frames.ContainsKey(target)) pick = target;
        else
        {
            int above = int.MaxValue, largest = -1;
            foreach (int k in frames.Keys) { if (k >= target && k < above) above = k; if (k > largest) largest = k; }
            pick = above != int.MaxValue ? above : largest;
        }
        var order = new List<int> { pick };
        foreach (int s in StandardOverlaySizes) if (!order.Contains(s) && frames.ContainsKey(s)) order.Add(s);

        Icon icon;
        using (var ico = BuildIconStream(order, frames)) icon = new Icon(ico, pick, pick);
        int hr = Call(hwnd, icon.Handle, description ?? string.Empty);
        Icon previous;
        if (liveIcons.TryGetValue(hwnd, out previous) && previous != null) previous.Dispose();
        liveIcons[hwnd] = icon;
        return "ok target=" + target + " frame=" + pick + " hr=" + hr;
    }

    public static string Clear(long hwnd)
    {
        int hr = Call(hwnd, IntPtr.Zero, string.Empty);
        Icon previous;
        if (liveIcons.TryGetValue(hwnd, out previous) && previous != null) previous.Dispose();
        liveIcons.Remove(hwnd);
        return "ok clear hr=" + hr;
    }

    static int Call(long hwnd, IntPtr hIcon, string text)
    {
        for (int attempt = 0; attempt < 2; attempt++)
        {
            try
            {
                if (taskbarList == null)
                {
                    var instance = (ITaskbarList3)new TaskbarListComObject();
                    if (instance.HrInit() < 0) return -1;
                    taskbarList = instance;
                }
                int hr = taskbarList.SetOverlayIcon(new IntPtr(hwnd), hIcon, text);
                if (hr == 0) return 0;
                if (attempt == 1) return hr;
            }
            catch { if (attempt == 1) return -2; }
            try { if (taskbarList != null) Marshal.FinalReleaseComObject(taskbarList); } catch { }
            taskbarList = null;
        }
        return -3;
    }

    static MemoryStream BuildIconStream(List<int> order, Dictionary<int, byte[]> frames)
    {
        var ms = new MemoryStream();
        var writer = new BinaryWriter(ms);
        writer.Write((ushort)0);
        writer.Write((ushort)1);
        writer.Write((ushort)order.Count);
        int dataOffset = 6 + order.Count * 16;
        foreach (int size in order)
        {
            byte[] png = frames[size];
            byte dim = size >= 256 ? (byte)0 : (byte)size;
            writer.Write(dim);
            writer.Write(dim);
            writer.Write((byte)0);
            writer.Write((byte)0);
            writer.Write((ushort)1);
            writer.Write((ushort)32);
            writer.Write((uint)png.Length);
            writer.Write((uint)dataOffset);
            dataOffset += png.Length;
        }
        foreach (int size in order) writer.Write(frames[size]);
        writer.Flush();
        ms.Position = 0;
        return ms;
    }

    static int Clamp(int size) { return size < 16 ? 16 : (size > 64 ? 64 : size); }

    [DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);
    [DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int nIndex, uint dpi);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetDpiForSystem();
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint flags);
    [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr monitor, int dpiType, out uint dpiX, out uint dpiY);

    [ComImport]
    [Guid("56FDF344-FD6D-11d0-958A-006097C9A090")]
    [ClassInterface(ClassInterfaceType.None)]
    class TaskbarListComObject { }

    [ComImport]
    [Guid("EA1AFB91-9E28-4B86-90E9-9E9F8A5EEFAF")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITaskbarList3
    {
        [PreserveSig] int HrInit();
        [PreserveSig] int AddTab(IntPtr hwnd);
        [PreserveSig] int DeleteTab(IntPtr hwnd);
        [PreserveSig] int ActivateTab(IntPtr hwnd);
        [PreserveSig] int SetActiveAlt(IntPtr hwnd);
        [PreserveSig] int MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fFullscreen);
        [PreserveSig] int SetProgressValue(IntPtr hwnd, ulong ullCompleted, ulong ullTotal);
        [PreserveSig] int SetProgressState(IntPtr hwnd, int tbpFlags);
        [PreserveSig] int RegisterTab(IntPtr hwndTab, IntPtr hwndMDI);
        [PreserveSig] int UnregisterTab(IntPtr hwndTab);
        [PreserveSig] int SetTabOrder(IntPtr hwndTab, IntPtr hwndInsertBefore);
        [PreserveSig] int SetTabActive(IntPtr hwndTab, IntPtr hwndMDI, uint dwReserved);
        [PreserveSig] int ThumbBarAddButtons(IntPtr hwnd, uint cButtons, IntPtr pButton);
        [PreserveSig] int ThumbBarUpdateButtons(IntPtr hwnd, uint cButtons, IntPtr pButton);
        [PreserveSig] int ThumbBarSetImageList(IntPtr hwnd, IntPtr himl);
        [PreserveSig] int SetOverlayIcon(IntPtr hwnd, IntPtr hIcon, [MarshalAs(UnmanagedType.LPWStr)] string pszDescription);
        [PreserveSig] int SetThumbnailTooltip(IntPtr hwnd, [MarshalAs(UnmanagedType.LPWStr)] string pszTip);
        [PreserveSig] int SetThumbnailClip(IntPtr hwnd, IntPtr prcClip);
    }
}`;

const helperHash = crypto.createHash('sha256').update(NATIVE_HELPER_SOURCE).digest('hex').slice(0, 12);
const disabled = (env) => process.platform !== 'win32' || !!(env.ALLDE_NO_NATIVE_HELPER || process.env.ALLDE_NO_NATIVE_HELPER);
let buildFailed = false;
let pendingBuild = null;

function localAppData(env) {
  return env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
}

export function nativeHelperPath(env = process.env) {
  return path.join(localAppData(env), 'AllDe', 'helper', `allde-native-helper-${helperHash}.exe`);
}

function findCsc(env) {
  const win = env.WINDIR || env.SystemRoot || 'C:\\Windows';
  for (const p of [path.join(win, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), path.join(win, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe')]) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function prepareBuild(env) {
  const exe = nativeHelperPath(env);
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  const src = exe.replace(/\.exe$/i, '.cs');
  fs.writeFileSync(src, NATIVE_HELPER_SOURCE, 'utf8');
  const tmp = `${exe}.${process.pid}.${Date.now()}.tmp.exe`;
  const args = ['/nologo', '/optimize+', '/target:winexe', '/platform:anycpu', '/r:System.Drawing.dll', '/r:System.Management.dll', '/r:System.Security.dll', `/out:${tmp}`, src];
  return { exe, tmp, args };
}

function commitBuild(tmp, exe) {
  try {
    fs.renameSync(tmp, exe);
  } catch (error) {
    try { fs.unlinkSync(tmp); } catch {}
    if (!fs.existsSync(exe)) throw error;
  }
  return exe;
}

/** The helper's path when it is already built, without building it. */
export function nativeHelperIfReady(env = process.env) {
  if (disabled(env)) return null;
  const exe = nativeHelperPath(env);
  return fs.existsSync(exe) ? exe : null;
}

/** Builds the helper synchronously when needed (about a second, once per helper version). */
export function ensureNativeHelperSync(env = process.env) {
  const ready = nativeHelperIfReady(env);
  if (ready || disabled(env) || buildFailed) return ready;
  let tmp;
  try {
    const csc = findCsc(env);
    if (!csc) { buildFailed = true; return null; }
    const job = prepareBuild(env);
    tmp = job.tmp;
    execFileSync(csc, job.args, { windowsHide: true, timeout: 60000, stdio: 'pipe' });
    return commitBuild(job.tmp, job.exe);
  } catch {
    if (tmp) { try { fs.unlinkSync(tmp); } catch {} }
    const exe = nativeHelperPath(env);
    if (fs.existsSync(exe)) return exe;
    buildFailed = true;
    return null;
  }
}

/** hark-exit-cleanup2-20261129: start a detached daemon without inheriting this process's handles (helper "spawn-clean"), so it cannot keep
 *  files under the install folder (the extension host's log files) open after AllDe closes. Resolves to the new
 *  pid, or null when the helper is unavailable or the start failed (callers fall back to child_process.spawn). */
export async function spawnDetachedClean(file, args = [], options = {}) {
  if (process.platform !== 'win32') return null;
  const env = options.env || process.env;
  const helper = await ensureNativeHelper(env);
  if (!helper) return null;
  return new Promise((resolve) => {
    try {
      execFile(helper, ['spawn-clean', options.cwd || '', file, ...args.map(String)], { windowsHide: true, timeout: 15000, env, cwd: process.env.SystemRoot || os.homedir() }, (error, stdout) => {
        const pid = Number(String(stdout || '').trim());
        resolve(!error && pid > 0 ? pid : null);
      });
    } catch { resolve(null); }
  });
}

/** impl-remote-20261210: tunnel guard. One small guard process per extension host watches the host and ends the
 *  registered tunnel processes (cloudflared, ngrok, the tailscale funnel CLI) the moment the host goes away, crash
 *  included - without the hidden PowerShell reaper (security suites may block it) and without changing how the
 *  tunnel itself is spawned (its stdout/stderr and pid stay exactly as before). Windows: native helper
 *  "tunnel-guard"; elsewhere, or when the helper cannot be built: the same logic in a Node child
 *  (ELECTRON_RUN_AS_NODE). The guard ends when the host's stdin pipe to it closes, so it never outlives the host.
 *  ALLDE_NO_TUNNEL_GUARD=1 turns it off. */
const NODE_TUNNEL_GUARD = `
const host = Number(process.argv[process.argv.length - 1]); const pids = new Set(); let done = false;
const fire = () => { if (done) return; done = true; for (const pid of pids) { try { if (process.platform === "win32") require("child_process").spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore", timeout: 10000 }); else process.kill(pid, "SIGKILL"); } catch {} } process.exit(0); };
let buf = ""; process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\\n")) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (l === "q") { done = true; process.exit(0); } const n = Number(l.slice(1)); if (Number.isInteger(n) && n > 0) { if (l[0] === "+") pids.add(n); else if (l[0] === "-") pids.delete(n); } } });
for (const e of ["end", "close", "error"]) process.stdin.on(e, fire);
setInterval(() => { try { process.kill(host, 0); } catch (e) { if (e && e.code === "ESRCH") fire(); } }, 2000);
for (const s of ["SIGTERM", "SIGINT", "SIGHUP"]) { try { process.on(s, fire); } catch {} }
`;

export function createTunnelGuard(options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const pids = new Set();
  let child = null, starting = false, disposed = false, helperBroken = false, startedAt = 0, retryMs = 1000, retryTimer = null;
  const off = () => !!(process.env.ALLDE_NO_TUNNEL_GUARD);
  const send = (line) => { try { if (child && child.stdin && !child.stdin.destroyed) child.stdin.write(line + '\n'); } catch {} };
  function spawnGuard(file, args, env, kind) {
    let c;
    try { c = spawn(file, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, env, detached: process.platform !== 'win32', cwd: process.env.SystemRoot || os.homedir() }); } catch { return null; }
    c.on('error', () => {});
    c.stdin.on('error', () => {});
    try { c.unref(); } catch {}
    try { c.stdin.unref?.(); } catch {}
    c.ocKind = kind;
    return c;
  }
  async function start() {
    if (child || starting || disposed || off()) return;
    starting = true;
    try {
      let helper = null;
      if (process.platform === 'win32' && !helperBroken) { try { helper = await ensureNativeHelper(); } catch { helper = null; } }
      if (disposed || child) return;
      let c = null;
      if (helper) c = spawnGuard(helper, ['tunnel-guard', String(process.pid)], process.env, 'native');
      if (!c) c = spawnGuard(process.execPath, ['-e', NODE_TUNNEL_GUARD, String(process.pid)], { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, 'node');
      if (!c || !c.pid) return;
      child = c; startedAt = Date.now();
      log(`tunnel guard started (${c.ocKind}, pid ${c.pid})`);
      c.once('exit', (code) => {
        if (child !== c) return;
        child = null;
        if (disposed) return;
        const quick = Date.now() - startedAt < 5000;
        if (quick && c.ocKind === 'native') helperBroken = true;
        log(`tunnel guard exited (${c.ocKind}, code ${code})${pids.size ? '; restarting it' : ''}`);
        retryMs = quick ? Math.min(retryMs * 2, 60000) : 1000;
        if (pids.size && !retryTimer) { retryTimer = setTimeout(() => { retryTimer = null; void start(); }, retryMs); retryTimer.unref?.(); }
      });
      for (const pid of pids) send('+' + pid);
    } finally { starting = false; }
  }
  return {
    add(pid) { if (!pid || off()) return; pids.add(pid); if (child) send('+' + pid); else void start(); },
    delete(pid) { if (!pid) return; pids.delete(pid); send('-' + pid); },
    /** Stop watching without killing anything (e.g. tests). Normal host exit should NOT call this. */
    dispose() { disposed = true; send('q'); try { child?.stdin?.end(); } catch {} child = null; },
    status() { return { running: !!child, kind: child?.ocKind || '', pid: child?.pid || 0, watched: [...pids] }; }
  };
}

/** The extension host's single tunnel guard. */
export function tunnelGuard(options) {
  return globalThis.__alldeTunnelGuard ??= createTunnelGuard(options);
}

/** Same as ensureNativeHelperSync without blocking: resolves to the path, or null when it cannot be built. */
export function ensureNativeHelper(env = process.env) {
  const ready = nativeHelperIfReady(env);
  if (ready || disabled(env) || buildFailed) return Promise.resolve(ready);
  if (pendingBuild) return pendingBuild;
  pendingBuild = new Promise((resolve) => {
    const fail = () => {
      const exe = nativeHelperPath(env);
      if (fs.existsSync(exe)) return resolve(exe);
      buildFailed = true;
      resolve(null);
    };
    try {
      const csc = findCsc(env);
      if (!csc) return fail();
      const job = prepareBuild(env);
      execFile(csc, job.args, { windowsHide: true, timeout: 60000 }, (error) => {
        if (error) {
          try { fs.unlinkSync(job.tmp); } catch {}
          return fail();
        }
        try { resolve(commitBuild(job.tmp, job.exe)); } catch { fail(); }
      });
    } catch {
      fail();
    }
  }).finally(() => { pendingBuild = null; });
  return pendingBuild;
}

// hark-winctl: 顶层窗口枚举、定位、保护检查、切到前台
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace OpenCode.WinCtl
{
    internal class WinInfo
    {
        public IntPtr Hwnd;
        public string Title = "", Class = "", Process = "?", State = "normal", Uipi = "unknown";
        public uint Pid;
        public N.RECT Rect;
        public bool Foreground, Enabled, Hung;
        public int Z;

        public long Id { get { return Hwnd.ToInt64(); } }
        public string RectText { get { return "(" + Rect.Left + "," + Rect.Top + "," + Rect.Right + "," + Rect.Bottom + ")"; } }
        public string Short
        {
            get { return "hwnd:" + Id + " " + Process + " " + Quote(Clip(Title, 80)); }
        }
        public static string Clip(string s, int n) { s = s ?? ""; return s.Length > n ? s.Substring(0, n - 1) + "…" : s; }
        public static string Quote(string s) { return "\"" + (s ?? "").Replace("\r", " ").Replace("\n", " ") + "\""; }

        public Dictionary<string, object> ToData()
        {
            var d = new Dictionary<string, object>();
            d["hwnd"] = Id; d["title"] = Title; d["class"] = Class; d["pid"] = Pid; d["process"] = Process;
            d["state"] = State; d["rect"] = new[] { Rect.Left, Rect.Top, Rect.Right, Rect.Bottom };
            d["foreground"] = Foreground; d["enabled"] = Enabled; d["hung"] = Hung; d["uipi"] = Uipi; d["z"] = Z;
            return d;
        }
    }

    internal static class Win
    {
        static readonly HashSet<string> SkipClasses = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow" };

        // 本程序祖先链上的应用（如 OpenCode.exe）：不允许误点/误输入
        static readonly HashSet<string> GenericHosts = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "python.exe","pythonw.exe","uv.exe","uvx.exe","bash.exe","sh.exe","cmd.exe","powershell.exe","pwsh.exe","conhost.exe",
            "openconsole.exe","windowsterminal.exe","explorer.exe","node.exe","services.exe","svchost.exe","wininit.exe","opencode-winctl.exe"
        };
        static HashSet<uint> selfPids;
        static HashSet<string> selfNames;

        public static void SelfHosts(out HashSet<uint> pids, out HashSet<string> names)
        {
            if (selfPids == null)
            {
                var p = new HashSet<uint>();
                var n = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    var parent = new Dictionary<uint, uint>();
                    var exe = new Dictionary<uint, string>();
                    IntPtr snap = N.CreateToolhelp32Snapshot(0x2, 0);
                    if (snap != new IntPtr(-1))
                    {
                        var pe = new N.PROCESSENTRY32();
                        pe.dwSize = (uint)Marshal.SizeOf(typeof(N.PROCESSENTRY32));
                        if (N.Process32FirstW(snap, ref pe))
                            do { parent[pe.th32ProcessID] = pe.th32ParentProcessID; exe[pe.th32ProcessID] = pe.szExeFile; }
                            while (N.Process32NextW(snap, ref pe));
                        N.CloseHandle(snap);
                    }
                    uint cur = (uint)System.Diagnostics.Process.GetCurrentProcess().Id;
                    for (int i = 0; i < 16 && cur != 0 && !p.Contains(cur); i++)
                    {
                        p.Add(cur);
                        string name;
                        if (exe.TryGetValue(cur, out name) && !GenericHosts.Contains(name)) n.Add(name);
                        uint pp;
                        if (!parent.TryGetValue(cur, out pp)) break;
                        cur = pp;
                    }
                }
                catch { }
                string extra = Environment.GetEnvironmentVariable("OPENCODE_WINCTL_HOST_EXE");
                if (!string.IsNullOrEmpty(extra)) foreach (var s in extra.Split(';')) if (s.Trim().Length > 0) n.Add(s.Trim());
                selfPids = p; selfNames = n;
            }
            pids = selfPids; names = selfNames;
        }

        public static bool IsSelf(WinInfo w)
        {
            HashSet<uint> pids; HashSet<string> names;
            SelfHosts(out pids, out names);
            return pids.Contains(w.Pid) || names.Contains(w.Process);
        }

        static readonly Dictionary<uint, string> procNames = new Dictionary<uint, string>();
        public static string ProcessName(uint pid)
        {
            lock (procNames)
            {
                string cached;
                if (procNames.TryGetValue(pid, out cached)) return cached;
            }
            string name = "?";
            IntPtr h = N.OpenProcess(0x1000, false, pid);
            if (h != IntPtr.Zero)
            {
                var sb = new StringBuilder(1024); int size = sb.Capacity;
                if (N.QueryFullProcessImageName(h, 0, sb, ref size)) name = System.IO.Path.GetFileName(sb.ToString());
                N.CloseHandle(h);
            }
            lock (procNames) { if (procNames.Count > 512) procNames.Clear(); procNames[pid] = name; }
            return name;
        }

        static readonly Dictionary<uint, int> integrity = new Dictionary<uint, int>();
        public static int Integrity(uint pid)
        {
            lock (integrity) { int v; if (integrity.TryGetValue(pid, out v)) return v; }
            int level = -1;
            IntPtr hp = N.OpenProcess(0x1000, false, pid);
            if (hp != IntPtr.Zero)
            {
                IntPtr tok;
                if (N.OpenProcessToken(hp, 0x8, out tok))
                {
                    int len;
                    N.GetTokenInformation(tok, 25, IntPtr.Zero, 0, out len);
                    if (len > 0)
                    {
                        IntPtr buf = Marshal.AllocHGlobal(len);
                        try
                        {
                            if (N.GetTokenInformation(tok, 25, buf, len, out len))
                            {
                                IntPtr sid = Marshal.ReadIntPtr(buf);
                                int count = Marshal.ReadByte(N.GetSidSubAuthorityCount(sid));
                                level = Marshal.ReadInt32(N.GetSidSubAuthority(sid, (uint)(count - 1)));
                            }
                        }
                        finally { Marshal.FreeHGlobal(buf); }
                    }
                    N.CloseHandle(tok);
                }
                N.CloseHandle(hp);
            }
            lock (integrity) { if (integrity.Count > 512) integrity.Clear(); integrity[pid] = level; }
            return level;
        }

        public static string Uipi(uint pid)
        {
            int mine = Integrity((uint)System.Diagnostics.Process.GetCurrentProcess().Id);
            int theirs = Integrity(pid);
            if (mine < 0 || theirs < 0) return "unknown";
            return theirs > mine ? "blocked" : "ok";
        }

        public static N.RECT FrameRect(IntPtr h)
        {
            N.RECT r;
            if (N.DwmGetWindowAttribute(h, 9, out r, Marshal.SizeOf(typeof(N.RECT))) == 0) return r;
            N.GetWindowRect(h, out r);
            return r;
        }

        static bool Cloaked(IntPtr h)
        {
            int v;
            return N.DwmGetWindowAttribute(h, 14, out v, 4) == 0 && v != 0;
        }

        public static WinInfo Info(IntPtr h, IntPtr fg)
        {
            if (h == IntPtr.Zero || !N.IsWindow(h)) return null;
            var w = new WinInfo();
            w.Hwnd = h;
            w.Title = (N.WindowText(h) ?? "").Trim();
            w.Class = N.ClassName(h);
            N.GetWindowThreadProcessId(h, out w.Pid);
            w.Process = ProcessName(w.Pid);
            bool min = N.IsIconic(h);
            w.State = min ? "minimized" : (N.IsZoomed(h) ? "maximized" : "normal");
            if (!min) w.Rect = FrameRect(h);
            w.Foreground = h == fg;
            w.Enabled = N.IsWindowEnabled(h);
            w.Hung = N.IsHungAppWindow(h);
            w.Uipi = Uipi(w.Pid);
            return w;
        }

        public static List<WinInfo> Enumerate(bool includeMinimized)
        {
            var found = new List<IntPtr>();
            N.EnumWindows(delegate (IntPtr h, IntPtr l)
            {
                try
                {
                    if (!N.IsWindowVisible(h) || Cloaked(h)) return true;
                    if (SkipClasses.Contains(N.ClassName(h)) || N.GetWindowTextLength(h) == 0) return true;
                    long ex = N.GetWindowLongPtr(h, N.GWL_EXSTYLE).ToInt64();
                    if ((ex & 0x80) != 0 && (ex & 0x40000) == 0) return true; // 工具窗口（且非 APPWINDOW）
                    if (!includeMinimized && N.IsIconic(h)) return true;
                    found.Add(h);
                }
                catch { }
                return true;
            }, IntPtr.Zero);
            var fg = N.GetForegroundWindow();
            var list = new List<WinInfo>();
            int z = 0;
            foreach (var h in found)
            {
                var w = Info(h, fg);
                if (w == null || w.Title.Length == 0) continue;
                w.Z = z++;
                list.Add(w);
            }
            return list;
        }

        static string NoExe(string s) { s = (s ?? "").ToLowerInvariant(); return s.EndsWith(".exe") ? s.Substring(0, s.Length - 4) : s; }

        // window：hwnd:123 / 纯数字 / 标题或进程名子串 / 空 = 前台窗口
        public static WinInfo Resolve(string window)
        {
            var fg = N.GetForegroundWindow();
            if (string.IsNullOrWhiteSpace(window))
            {
                var info = Info(fg, fg);
                if (info == null) throw new ToolError("NOT_FOUND", "当前没有前台窗口。");
                return info;
            }
            string text = window.Trim();
            string raw = text.StartsWith("hwnd:", StringComparison.OrdinalIgnoreCase) ? text.Substring(5).Trim() : text;
            long num;
            if (long.TryParse(raw, out num))
            {
                var info = Info(new IntPtr(num), fg);
                if (info == null) throw new ToolError("NOT_FOUND", "hwnd:" + num + " 不是窗口（可能已关闭）。请先调用 desktop_windows。");
                return info;
            }
            string q = text.ToLowerInvariant();
            var wins = Enumerate(true);
            var exact = wins.FindAll(w => w.Title.ToLowerInvariant() == q);
            if (exact.Count == 1) return exact[0];
            var proc = wins.FindAll(w => NoExe(w.Process) == NoExe(q));
            var subs = exact.Count > 0 ? exact : proc.Count > 0 ? proc
                : wins.FindAll(w => w.Title.ToLowerInvariant().Contains(q) || w.Process.ToLowerInvariant().Contains(q));
            if (subs.Count == 1) return subs[0];
            if (subs.Count == 0) throw new ToolError("NOT_FOUND", "没有窗口匹配 " + WinInfo.Quote(text) + "。请先调用 desktop_windows。");
            var sb = new StringBuilder();
            sb.Append(subs.Count + " 个窗口匹配 " + WinInfo.Quote(text) + "，请改用 window=\"hwnd:<id>\"：");
            for (int i = 0; i < subs.Count && i < 10; i++) sb.Append("\n  " + subs[i].Short);
            throw new ToolError("AMBIGUOUS_TARGET", sb.ToString());
        }

        public static IntPtr ModalPopup(IntPtr h)
        {
            try
            {
                if (N.IsWindowEnabled(h)) return IntPtr.Zero;
                IntPtr p = N.GetWindow(h, N.GW_ENABLEDPOPUP);
                if (p == IntPtr.Zero) p = N.GetLastActivePopup(h);
                if (p != IntPtr.Zero && p != h && N.IsWindowVisible(p)) return p;
            }
            catch { }
            return IntPtr.Zero;
        }

        // 读取/操作前的检查
        public static void Check(WinInfo w, bool acting, bool allowSelf)
        {
            if (w.Hung) throw new ToolError("WINDOW_HUNG", w.Short + " 没有响应。");
            if (!acting) return;
            if (!allowSelf && IsSelf(w))
                throw new ToolError("SELF_TARGET_BLOCKED", w.Short + " 属于 OpenCode 自身（" + w.Process + "）。操作 OpenCode 请用 workbench_control；确是用户要求时传 allow_self=true。");
            if (w.Uipi == "blocked")
                throw new ToolError("UIPI_BLOCKED", w.Process + " 以管理员权限运行，本助手无权操作它。");
            IntPtr popup = ModalPopup(w.Hwnd);
            if (popup != IntPtr.Zero)
                throw new ToolError("MODAL_BLOCKED", w.Short + " 被对话框 " + WinInfo.Quote(N.WindowText(popup)) + " 挡住；请改用 window=\"hwnd:" + popup.ToInt64() + "\"。");
        }

        // 把窗口切到前台（附加到前台线程的输入状态，不发送 Alt 键）
        public static bool ForceForeground(IntPtr h)
        {
            try
            {
                if (N.IsIconic(h)) { N.ShowWindow(h, N.SW_RESTORE); Thread.Sleep(120); }
                if (N.GetForegroundWindow() == h) return true;
                uint me = N.GetCurrentThreadId();
                IntPtr fg = N.GetForegroundWindow();
                uint pid;
                uint fgThread = fg != IntPtr.Zero ? N.GetWindowThreadProcessId(fg, out pid) : 0;
                bool attached = false;
                try
                {
                    if (fgThread != 0 && fgThread != me) attached = N.AttachThreadInput(me, fgThread, true);
                    N.BringWindowToTop(h);
                    N.SetForegroundWindow(h);
                }
                finally { if (attached) N.AttachThreadInput(me, fgThread, false); }
                for (int i = 0; i < 20; i++) { if (N.GetForegroundWindow() == h) return true; Thread.Sleep(20); }
                N.SwitchToThisWindow(h, true);
                for (int i = 0; i < 10; i++) { if (N.GetForegroundWindow() == h) return true; Thread.Sleep(20); }
                return N.GetForegroundWindow() == h;
            }
            catch { return false; }
        }

        public static IntPtr RootAt(int x, int y)
        {
            var p = new N.POINT(); p.X = x; p.Y = y;
            IntPtr at = N.WindowFromPoint(p);
            return at == IntPtr.Zero ? IntPtr.Zero : N.GetAncestor(at, N.GA_ROOT);
        }
    }
}

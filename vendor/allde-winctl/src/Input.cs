// hark-winctl: SendInput 键鼠模拟（每一步前都先让用户优先：Guard.WaitForUser）
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace AllDe.WinCtl
{
    internal static class Input
    {
        static readonly int Size = Marshal.SizeOf(typeof(N.INPUT));

        internal static void Send(params N.INPUT[] items)
        {
            if (items.Length == 0) return;
            uint n = N.SendInput((uint)items.Length, items, Size);
            if (n != items.Length)
                throw new ToolError("INPUT_BLOCKED", "系统拒绝了模拟输入（错误 " + Marshal.GetLastWin32Error() + "）：可能是前台为管理员窗口或安全桌面（UAC/锁屏）。");
        }

        internal static N.INPUT Mouse(uint flags, int dx, int dy, uint data)
        {
            var i = new N.INPUT();
            i.type = N.INPUT_MOUSE;
            i.u.mi.dwFlags = flags; i.u.mi.dx = dx; i.u.mi.dy = dy; i.u.mi.mouseData = data;
            return i;
        }

        internal static N.INPUT Key(ushort vk, bool up)
        {
            var i = new N.INPUT();
            i.type = N.INPUT_KEYBOARD;
            i.u.ki.wVk = vk;
            i.u.ki.wScan = (ushort)N.MapVirtualKey(vk, 0);
            uint f = up ? N.KEYEVENTF_KEYUP : 0;
            if (IsExtended(vk)) f |= N.KEYEVENTF_EXTENDEDKEY;
            i.u.ki.dwFlags = f;
            return i;
        }

        internal static N.INPUT Unicode(char c, bool up)
        {
            var i = new N.INPUT();
            i.type = N.INPUT_KEYBOARD;
            i.u.ki.wVk = 0; i.u.ki.wScan = c;
            i.u.ki.dwFlags = N.KEYEVENTF_UNICODE | (up ? N.KEYEVENTF_KEYUP : 0);
            return i;
        }

        static bool IsExtended(ushort vk)
        {
            switch (vk)
            {
                case 0x21: case 0x22: case 0x23: case 0x24: case 0x25: case 0x26: case 0x27: case 0x28:
                case 0x2D: case 0x2E: case 0x5B: case 0x5C: case 0x5D: case 0x6F: case 0x90: case 0xA3: case 0xA5: case 0x2C:
                    return true;
            }
            return false;
        }

        // ---------- 鼠标 ----------
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);

        public static void MoveTo(int x, int y)
        {
            Guard.UpdateBatchCursor(x, y);
            int vx = GetSystemMetrics(76), vy = GetSystemMetrics(77), vw = GetSystemMetrics(78), vh = GetSystemMetrics(79);
            if (vw <= 1 || vh <= 1) { Guard.ExpectSelfMove(x, y); N.SetCursorPos(x, y); return; }
            int nx = (int)Math.Round((x - vx) * 65535.0 / (vw - 1));
            int ny = (int)Math.Round((y - vy) * 65535.0 / (vh - 1));
            Send(Mouse(N.MOUSEEVENTF_MOVE | 0x8000 | 0x4000, nx, ny, 0)); // ABSOLUTE | VIRTUALDESK
            N.POINT p;
            if (N.GetCursorPos(out p) && (p.X != x || p.Y != y)) { Guard.ExpectSelfMove(x, y); N.SetCursorPos(x, y); }
            Guard.UpdateBatchCursor(x, y);
        }

        internal static uint[] ButtonFlags(string button)
        {
            switch ((button ?? "left").ToLowerInvariant())
            {
                case "right": return new[] { N.MOUSEEVENTF_RIGHTDOWN, N.MOUSEEVENTF_RIGHTUP };
                case "middle": return new[] { N.MOUSEEVENTF_MIDDLEDOWN, N.MOUSEEVENTF_MIDDLEUP };
                case "left": return new[] { N.MOUSEEVENTF_LEFTDOWN, N.MOUSEEVENTF_LEFTUP };
            }
            throw new ToolError("INVALID_ARGUMENT", "button 只能是 left / right / middle。");
        }

        public static void Click(int x, int y, string button, int clicks, List<ushort> modifiers)
        {
            Guard.WaitForUser();
            var f = ButtonFlags(button);
            MoveTo(x, y);
            Thread.Sleep(30);
            Guard.RequireEnabled();
            var down = new List<N.INPUT>();
            if (modifiers != null) foreach (var m in modifiers) down.Add(Key(m, false));
            Send(down.ToArray());
            try
            {
                for (int i = 0; i < clicks; i++)
                {
                    Send(Mouse(f[0], 0, 0, 0), Mouse(f[1], 0, 0, 0));
                    if (i + 1 < clicks) Thread.Sleep(60);
                }
            }
            finally
            {
                var up = new List<N.INPUT>();
                if (modifiers != null) for (int i = modifiers.Count - 1; i >= 0; i--) up.Add(Key(modifiers[i], true));
                if (up.Count > 0) Send(up.ToArray());
            }
            Overlay.Flash(x, y);
        }

        public static void Scroll(int? x, int? y, string direction, int notches)
        {
            Guard.WaitForUser();
            if (x.HasValue && y.HasValue) MoveTo(x.Value, y.Value);
            string d = (direction ?? "down").ToLowerInvariant();
            bool horizontal = d == "left" || d == "right";
            int sign = (d == "up" || d == "right") ? 1 : -1;
            if (!horizontal && d != "down" && d != "up") throw new ToolError("INVALID_ARGUMENT", "direction 只能是 up / down / left / right。");
            for (int i = 0; i < notches; i++)
            {
                if (i > 0) Guard.WaitForUser();
                Send(Mouse(horizontal ? N.MOUSEEVENTF_HWHEEL : N.MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)(sign * 120))));
                Thread.Sleep(40);
            }
        }

        public static void Drag(int fx, int fy, int tx, int ty, string button, int durationMs)
        {
            Guard.WaitForUser();
            var f = ButtonFlags(button);
            MoveTo(fx, fy);
            Thread.Sleep(40);
            Send(Mouse(f[0], 0, 0, 0));
            try
            {
                int steps = Math.Max(8, Math.Min(60, durationMs / 15));
                for (int i = 1; i <= steps; i++)
                {
                    Guard.RequireEnabled();
                    MoveTo(fx + (tx - fx) * i / steps, fy + (ty - fy) * i / steps);
                    Thread.Sleep(Math.Max(5, durationMs / steps));
                }
            }
            finally { Send(Mouse(f[1], 0, 0, 0)); }
            Overlay.Flash(tx, ty);
        }

        // ---------- 键盘 ----------
        static readonly Dictionary<string, ushort> Named = BuildNamed();
        static Dictionary<string, ushort> BuildNamed()
        {
            var d = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
            d["ctrl"] = 0x11; d["control"] = 0x11; d["shift"] = 0x10; d["alt"] = 0x12; d["menu"] = 0x12;
            d["win"] = 0x5B; d["windows"] = 0x5B; d["meta"] = 0x5B; d["cmd"] = 0x5B; d["super"] = 0x5B;
            d["enter"] = 0x0D; d["return"] = 0x0D; d["tab"] = 0x09; d["esc"] = 0x1B; d["escape"] = 0x1B;
            d["backspace"] = 0x08; d["back"] = 0x08; d["delete"] = 0x2E; d["del"] = 0x2E; d["insert"] = 0x2D; d["ins"] = 0x2D;
            d["home"] = 0x24; d["end"] = 0x23; d["pageup"] = 0x21; d["pgup"] = 0x21; d["pagedown"] = 0x22; d["pgdn"] = 0x22;
            d["up"] = 0x26; d["down"] = 0x28; d["left"] = 0x25; d["right"] = 0x27; d["space"] = 0x20; d["spacebar"] = 0x20;
            d["capslock"] = 0x14; d["numlock"] = 0x90; d["scrolllock"] = 0x91; d["printscreen"] = 0x2C; d["prtsc"] = 0x2C;
            d["pause"] = 0x13; d["apps"] = 0x5D; d["contextmenu"] = 0x5D;
            d["volumeup"] = 0xAF; d["volumedown"] = 0xAE; d["volumemute"] = 0xAD; d["mute"] = 0xAD;
            d["playpause"] = 0xB3; d["nexttrack"] = 0xB0; d["prevtrack"] = 0xB1;
            for (int i = 1; i <= 24; i++) d["f" + i] = (ushort)(0x6F + i);
            for (int i = 0; i <= 9; i++) d["num" + i] = (ushort)(0x60 + i);
            d["plus"] = 0xBB; d["minus"] = 0xBD; d["comma"] = 0xBC; d["period"] = 0xBE;
            return d;
        }

        public static bool IsModifier(ushort vk) { return vk == 0x11 || vk == 0x10 || vk == 0x12 || vk == 0x5B; }

        public static ushort ParseKey(string name)
        {
            string k = (name ?? "").Trim();
            if (k.Length == 0) throw new ToolError("INVALID_ARGUMENT", "按键名为空。");
            ushort vk;
            if (Named.TryGetValue(k, out vk)) return vk;
            if (k.Length == 1)
            {
                char c = k[0];
                if (c >= 'a' && c <= 'z') return (ushort)(c - 'a' + 0x41);
                if (c >= 'A' && c <= 'Z') return (ushort)c;
                if (c >= '0' && c <= '9') return (ushort)c;
                short s = N.VkKeyScan(c);
                if (s != -1) return (ushort)(s & 0xff);
            }
            throw new ToolError("INVALID_ARGUMENT", "不认识的按键：" + WinInfo.Quote(k) + "（例：ctrl+s、alt+tab、win+r、enter、f5）。");
        }

        public static List<ushort> ParseCombo(string combo)
        {
            var list = new List<ushort>();
            string c = (combo ?? "").Trim();
            if (c == "+") { list.Add(ParseKey("plus")); return list; }
            foreach (var part in c.Split('+'))
            {
                if (part.Trim().Length == 0) continue;
                list.Add(ParseKey(part));
            }
            if (list.Count == 0) throw new ToolError("INVALID_ARGUMENT", "快捷键为空。");
            return list;
        }

        public static void Combo(List<ushort> keys)
        {
            Guard.WaitForUser();
            var down = new List<N.INPUT>();
            foreach (var k in keys) down.Add(Key(k, false));
            var up = new List<N.INPUT>();
            for (int i = keys.Count - 1; i >= 0; i--) up.Add(Key(keys[i], true));
            try { Send(down.ToArray()); Thread.Sleep(20); }
            finally { Send(up.ToArray()); }
        }

        // 逐字发送 Unicode（中文、emoji 都可以）；换行用回车键，Tab 用 Tab 键；每段前都让用户优先
        public static void Text(string text)
        {
            const int chunk = 24;
            int i = 0;
            while (i < text.Length)
            {
                Guard.WaitForUser();
                var batch = new List<N.INPUT>();
                int end = Math.Min(text.Length, i + chunk);
                for (; i < end; i++)
                {
                    char c = text[i];
                    if (c == '\r') continue;
                    if (c == '\n') { batch.Add(Key(0x0D, false)); batch.Add(Key(0x0D, true)); continue; }
                    if (c == '\t') { batch.Add(Key(0x09, false)); batch.Add(Key(0x09, true)); continue; }
                    batch.Add(Unicode(c, false)); batch.Add(Unicode(c, true));
                }
                Send(batch.ToArray());
                Thread.Sleep(15);
            }
        }
    }
}

// hark-web-desktop: 网页端电脑画面采集（desktop_capture）与直接远程操控（remote_input）
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using A = System.Collections.Generic.Dictionary<string, object>;

namespace OpenCode.WinCtl
{
    internal static class Remote
    {
        [StructLayout(LayoutKind.Sequential)]
        struct CURSORINFO
        {
            public int cbSize;
            public int flags;
            public IntPtr hCursor;
            public N.POINT ptScreenPos;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct ICONINFO
        {
            public bool fIcon;
            public int xHotspot;
            public int yHotspot;
            public IntPtr hbmMask;
            public IntPtr hbmColor;
        }

        [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO pci);
        [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);
        [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, int istepIfAniCur, IntPtr hbrFlickerFreeDraw, int diFlags);
        [DllImport("user32.dll")] static extern IntPtr CopyIcon(IntPtr hIcon);
        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr hIcon);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr hdcDest, int nXDest, int nYDest, int nWidth, int nHeight, IntPtr hdcSrc, int nXSrc, int nYSrc, int dwRop);

        const int CURSOR_SHOWING = 0x00000001;
        const int DI_NORMAL = 0x0003;
        const int SRCCOPY = 0x00CC0020;
        const int CAPTUREBLT = 0x40000000;

        static readonly ImageCodecInfo JpegCodec = FindJpegCodec();

        static ImageCodecInfo FindJpegCodec()
        {
            foreach (var c in ImageCodecInfo.GetImageEncoders())
                if (string.Equals(c.MimeType, "image/jpeg", StringComparison.OrdinalIgnoreCase))
                    return c;
            return null;
        }

        struct MonInfo
        {
            public int Index;
            public string Device;
            public bool Primary;
            public int X, Y, W, H;
            public int Scale;
        }

        static List<MonInfo> EnumMonitors()
        {
            var list = new List<MonInfo>();
            N.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr h, IntPtr dc, ref N.RECT r, IntPtr data)
            {
                var mi = new N.MONITORINFOEX();
                mi.cbSize = Marshal.SizeOf(typeof(N.MONITORINFOEX));
                if (N.GetMonitorInfo(h, ref mi))
                {
                    uint dx = 96, dy = 96;
                    try { N.GetDpiForMonitor(h, 0, out dx, out dy); } catch { }
                    int w = mi.rcMonitor.Right - mi.rcMonitor.Left;
                    int h2 = mi.rcMonitor.Bottom - mi.rcMonitor.Top;
                    if (w > 0 && h2 > 0)
                    {
                        list.Add(new MonInfo
                        {
                            Index = list.Count,
                            Device = mi.szDevice,
                            Primary = (mi.dwFlags & 1) != 0,
                            X = mi.rcMonitor.Left,
                            Y = mi.rcMonitor.Top,
                            W = w,
                            H = h2,
                            Scale = (int)Math.Round(dx / 96.0 * 100)
                        });
                    }
                }
                return true;
            }, IntPtr.Zero);
            return list;
        }

        static void DrawCursor(Graphics g, int originX, int originY)
        {
            try
            {
                var ci = new CURSORINFO();
                ci.cbSize = Marshal.SizeOf(typeof(CURSORINFO));
                if (!GetCursorInfo(ref ci) || (ci.flags & CURSOR_SHOWING) == 0 || ci.hCursor == IntPtr.Zero) return;
                IntPtr hIcon = CopyIcon(ci.hCursor);
                if (hIcon == IntPtr.Zero) return;
                try
                {
                    ICONINFO ii;
                    int hx = 0, hy = 0;
                    if (GetIconInfo(hIcon, out ii))
                    {
                        hx = ii.xHotspot;
                        hy = ii.yHotspot;
                        if (ii.hbmMask != IntPtr.Zero) N.DeleteObject(ii.hbmMask);
                        if (ii.hbmColor != IntPtr.Zero) N.DeleteObject(ii.hbmColor);
                    }
                    int cx = ci.ptScreenPos.X - originX - hx;
                    int cy = ci.ptScreenPos.Y - originY - hy;
                    IntPtr hdc = g.GetHdc();
                    try { DrawIconEx(hdc, cx, cy, hIcon, 0, 0, 0, IntPtr.Zero, DI_NORMAL); }
                    finally { g.ReleaseHdc(hdc); }
                }
                finally { DestroyIcon(hIcon); }
            }
            catch { }
        }

        public static Result Capture(A a)
        {
            string monReq = (Json.Str(a, "monitor") ?? "primary").Trim();
            int maxWidth = Json.Int(a, "max_width", 1280, 320, 3840);
            int quality = Json.Int(a, "quality", 72, 25, 95);
            bool drawCursor = Json.Bool(a, "cursor", true);

            var mons = EnumMonitors();
            int rx = 0, ry = 0, rw = 0, rh = 0;
            string selected = "primary";

            if (string.Equals(monReq, "all", StringComparison.OrdinalIgnoreCase))
            {
                rx = GetSystemMetrics(76);
                ry = GetSystemMetrics(77);
                rw = GetSystemMetrics(78);
                rh = GetSystemMetrics(79);
                selected = "all";
            }
            else if (mons.Count > 0)
            {
                MonInfo chosen = mons[0];
                bool matched = false;
                int idx;
                if (string.Equals(monReq, "primary", StringComparison.OrdinalIgnoreCase) || monReq.Length == 0)
                {
                    foreach (var m in mons) if (m.Primary) { chosen = m; matched = true; break; }
                }
                else if (int.TryParse(monReq, out idx) && idx >= 0 && idx < mons.Count)
                {
                    chosen = mons[idx];
                    matched = true;
                }
                else
                {
                    foreach (var m in mons) if (string.Equals(m.Device, monReq, StringComparison.OrdinalIgnoreCase)) { chosen = m; matched = true; break; }
                }
                if (!matched) foreach (var m in mons) if (m.Primary) { chosen = m; break; }
                rx = chosen.X; ry = chosen.Y; rw = chosen.W; rh = chosen.H;
                selected = chosen.Primary && string.Equals(monReq, "primary", StringComparison.OrdinalIgnoreCase) ? "primary" : chosen.Index.ToString();
            }

            if (rw <= 0 || rh <= 0)
            {
                rx = GetSystemMetrics(76); ry = GetSystemMetrics(77);
                rw = Math.Max(1, GetSystemMetrics(78)); rh = Math.Max(1, GetSystemMetrics(79));
            }

            int outW = rw, outH = rh;
            if (rw > maxWidth)
            {
                outW = maxWidth;
                outH = Math.Max(1, (int)Math.Round(rh * (double)maxWidth / rw));
            }

            byte[] jpegBytes;
            using (var raw = new Bitmap(rw, rh, PixelFormat.Format24bppRgb))
            {
                using (var g = Graphics.FromImage(raw))
                {
                    IntPtr screenDc = GetDC(IntPtr.Zero);
                    bool bltOk = false;
                    if (screenDc != IntPtr.Zero)
                    {
                        IntPtr destDc = g.GetHdc();
                        try
                        {
                            bltOk = BitBlt(destDc, 0, 0, rw, rh, screenDc, rx, ry, SRCCOPY | CAPTUREBLT);
                            if (!bltOk) bltOk = BitBlt(destDc, 0, 0, rw, rh, screenDc, rx, ry, SRCCOPY);
                        }
                        finally { g.ReleaseHdc(destDc); N.ReleaseDC(IntPtr.Zero, screenDc); }
                    }
                    if (!bltOk)
                    {
                        try { g.CopyFromScreen(rx, ry, 0, 0, new Size(rw, rh), CopyPixelOperation.SourceCopy); }
                        catch (Exception ex)
                        {
                            throw new ToolError("DESKTOP_UNAVAILABLE", "当前无法读取电脑画面（电脑可能已锁屏、休眠或处于 UAC 安全桌面）：" + ex.Message);
                        }
                    }
                    if (drawCursor) DrawCursor(g, rx, ry);
                }

                Bitmap target = raw;
                Bitmap scaled = null;
                try
                {
                    if (outW != rw || outH != rh)
                    {
                        scaled = new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
                        using (var gs = Graphics.FromImage(scaled))
                        {
                            gs.InterpolationMode = InterpolationMode.Bilinear;
                            gs.PixelOffsetMode = PixelOffsetMode.Half;
                            gs.CompositingQuality = CompositingQuality.HighSpeed;
                            gs.DrawImage(raw, 0, 0, outW, outH);
                        }
                        target = scaled;
                    }
                    using (var ms = new MemoryStream())
                    {
                        if (JpegCodec != null)
                        {
                            using (var ep = new EncoderParameters(1))
                            {
                                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                                target.Save(ms, JpegCodec, ep);
                            }
                        }
                        else
                        {
                            target.Save(ms, ImageFormat.Jpeg);
                        }
                        jpegBytes = ms.ToArray();
                    }
                }
                finally
                {
                    if (scaled != null) scaled.Dispose();
                }
            }

            N.POINT cur;
            N.GetCursorPos(out cur);
            IntPtr fg = N.GetForegroundWindow();
            string fgTitle = fg != IntPtr.Zero ? N.WindowText(fg) : "";

            var monObjs = new List<object>();
            foreach (var m in mons)
            {
                var mo = new A();
                mo["index"] = m.Index;
                mo["device"] = m.Device;
                mo["primary"] = m.Primary;
                mo["x"] = m.X;
                mo["y"] = m.Y;
                mo["width"] = m.W;
                mo["height"] = m.H;
                mo["scale"] = m.Scale;
                monObjs.Add(mo);
            }

            var d = new A();
            d["format"] = "jpeg";
            d["base64"] = Convert.ToBase64String(jpegBytes);
            d["bytes"] = jpegBytes.Length;
            d["monitor"] = selected;
            d["x"] = rx;
            d["y"] = ry;
            d["width"] = rw;
            d["height"] = rh;
            d["img_w"] = outW;
            d["img_h"] = outH;
            d["cursor_x"] = cur.X;
            d["cursor_y"] = cur.Y;
            d["foreground"] = fgTitle;
            d["monitors"] = monObjs;
            return new Result("OK", d);
        }

        // ------------------------------------------------------------ 网页端人工直接远程操控（不触发 AI 3 秒让路等待）
        public static Result HandleInput(A a)
        {
            string act = (Json.Str(a, "action") ?? "").Trim().ToLowerInvariant();
            if (act.Length == 0) throw new ToolError("INVALID_ARGUMENT", "缺少 action。");

            switch (act)
            {
                case "move":
                    {
                        int x = Json.Int(a, "x", 0, -100000, 100000);
                        int y = Json.Int(a, "y", 0, -100000, 100000);
                        Input.MoveTo(x, y);
                        return new Result("OK");
                    }
                case "down":
                case "up":
                    {
                        if (Json.Has(a, "x") && Json.Has(a, "y"))
                            Input.MoveTo(Json.Int(a, "x", 0, -100000, 100000), Json.Int(a, "y", 0, -100000, 100000));
                        var f = Input.ButtonFlags(Json.Str(a, "button") ?? "left");
                        Input.Send(Input.Mouse(act == "down" ? f[0] : f[1], 0, 0, 0));
                        return new Result("OK");
                    }
                case "click":
                    {
                        int x = Json.Int(a, "x", 0, -100000, 100000);
                        int y = Json.Int(a, "y", 0, -100000, 100000);
                        string btn = Json.Str(a, "button") ?? "left";
                        int clicks = Json.Int(a, "clicks", 1, 1, 3);
                        var f = Input.ButtonFlags(btn);
                        var mods = new List<ushort>();
                        object mv;
                        if (a != null && a.TryGetValue("modifiers", out mv) && mv is IList)
                            foreach (var item in (IList)mv) mods.Add(Input.ParseKey(Convert.ToString(item)));
                        Input.MoveTo(x, y);
                        Thread.Sleep(15);
                        if (mods.Count > 0)
                        {
                            var down = new List<N.INPUT>();
                            foreach (var m in mods) down.Add(Input.Key(m, false));
                            Input.Send(down.ToArray());
                        }
                        try
                        {
                            for (int i = 0; i < clicks; i++)
                            {
                                Input.Send(Input.Mouse(f[0], 0, 0, 0), Input.Mouse(f[1], 0, 0, 0));
                                if (i + 1 < clicks) Thread.Sleep(45);
                            }
                        }
                        finally
                        {
                            if (mods.Count > 0)
                            {
                                var up = new List<N.INPUT>();
                                for (int i = mods.Count - 1; i >= 0; i--) up.Add(Input.Key(mods[i], true));
                                Input.Send(up.ToArray());
                            }
                        }
                        return new Result("OK");
                    }
                case "drag":
                    {
                        object fv, tv;
                        int[] from = (a != null && a.TryGetValue("from", out fv)) ? Json.Point(fv) : null;
                        int[] to = (a != null && a.TryGetValue("to", out tv)) ? Json.Point(tv) : null;
                        if (from == null || to == null) throw new ToolError("INVALID_ARGUMENT", "drag 需要 from 和 to 坐标。");
                        string btn = Json.Str(a, "button") ?? "left";
                        int dur = Json.Int(a, "duration_ms", 200, 30, 3000);
                        var f = Input.ButtonFlags(btn);
                        Input.MoveTo(from[0], from[1]);
                        Thread.Sleep(25);
                        Input.Send(Input.Mouse(f[0], 0, 0, 0));
                        try
                        {
                            int steps = Math.Max(6, Math.Min(40, dur / 12));
                            for (int i = 1; i <= steps; i++)
                            {
                                Input.MoveTo(from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps);
                                Thread.Sleep(Math.Max(5, dur / steps));
                            }
                        }
                        finally { Input.Send(Input.Mouse(f[1], 0, 0, 0)); }
                        return new Result("OK");
                    }
                case "scroll":
                    {
                        if (Json.Has(a, "x") && Json.Has(a, "y"))
                            Input.MoveTo(Json.Int(a, "x", 0, -100000, 100000), Json.Int(a, "y", 0, -100000, 100000));
                        string dir = (Json.Str(a, "direction") ?? "down").Trim().ToLowerInvariant();
                        int amount = Json.Int(a, "amount", 3, 1, 30);
                        bool horiz = dir == "left" || dir == "right";
                        int sign = (dir == "up" || dir == "right") ? 1 : -1;
                        if (!horiz && dir != "down" && dir != "up") throw new ToolError("INVALID_ARGUMENT", "direction 只能是 up / down / left / right。");
                        for (int i = 0; i < amount; i++)
                        {
                            Input.Send(Input.Mouse(horiz ? N.MOUSEEVENTF_HWHEEL : N.MOUSEEVENTF_WHEEL, 0, 0, unchecked((uint)(sign * 120))));
                            if (i + 1 < amount) Thread.Sleep(15);
                        }
                        return new Result("OK");
                    }
                case "type":
                    {
                        string text = Json.Str(a, "text") ?? "";
                        bool pressEnter = Json.Bool(a, "press_enter", false);
                        const int chunk = 32;
                        int i = 0;
                        while (i < text.Length)
                        {
                            var batch = new List<N.INPUT>();
                            int end = Math.Min(text.Length, i + chunk);
                            for (; i < end; i++)
                            {
                                char c = text[i];
                                if (c == '\r') continue;
                                if (c == '\n') { batch.Add(Input.Key(0x0D, false)); batch.Add(Input.Key(0x0D, true)); continue; }
                                if (c == '\t') { batch.Add(Input.Key(0x09, false)); batch.Add(Input.Key(0x09, true)); continue; }
                                batch.Add(Input.Unicode(c, false));
                                batch.Add(Input.Unicode(c, true));
                            }
                            if (batch.Count > 0) Input.Send(batch.ToArray());
                            if (i < text.Length) Thread.Sleep(10);
                        }
                        if (pressEnter) Input.Send(Input.Key(0x0D, false), Input.Key(0x0D, true));
                        return new Result("OK");
                    }
                case "shortcut":
                    {
                        string keys = Json.Str(a, "keys") ?? "";
                        int repeat = Json.Int(a, "repeat", 1, 1, 20);
                        var list = Input.ParseCombo(keys);
                        var down = new List<N.INPUT>();
                        foreach (var k in list) down.Add(Input.Key(k, false));
                        var up = new List<N.INPUT>();
                        for (int idx = list.Count - 1; idx >= 0; idx--) up.Add(Input.Key(list[idx], true));
                        for (int r = 0; r < repeat; r++)
                        {
                            try { Input.Send(down.ToArray()); Thread.Sleep(15); }
                            finally { Input.Send(up.ToArray()); }
                            if (r + 1 < repeat) Thread.Sleep(30);
                        }
                        return new Result("OK");
                    }
                case "key":
                    {
                        string key = Json.Str(a, "key") ?? "";
                        ushort vk = Input.ParseKey(key);
                        if (Json.Has(a, "down"))
                        {
                            bool isDown = Json.Bool(a, "down", true);
                            Input.Send(Input.Key(vk, !isDown));
                        }
                        else
                        {
                            Input.Send(Input.Key(vk, false), Input.Key(vk, true));
                        }
                        return new Result("OK");
                    }
            }
            throw new ToolError("INVALID_ARGUMENT", "不支持的远程操控动作：" + act);
        }
    }
}

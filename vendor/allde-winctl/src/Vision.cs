// hark-winctl v2 (Skydive Engine): 零依赖原生 Win32 实时看屏、Set-of-Mark 编号标注（UIA / OCR / 坐标网格）与画面变化检测
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using A = System.Collections.Generic.Dictionary<string, object>;

namespace AllDe.WinCtl
{
    internal static class Vision
    {
        [StructLayout(LayoutKind.Sequential)]
        struct CURSORINFO { public int cbSize, flags; public IntPtr hCursor; public N.POINT ptScreenPos; }
        [StructLayout(LayoutKind.Sequential)]
        struct ICONINFO { public bool fIcon; public int xHotspot, yHotspot; public IntPtr hbmMask, hbmColor; }

        [DllImport("user32.dll")] static extern bool GetCursorInfo(ref CURSORINFO pci);
        [DllImport("user32.dll")] static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO piconinfo);
        [DllImport("user32.dll")] static extern bool DrawIconEx(IntPtr hdc, int xLeft, int yTop, IntPtr hIcon, int cxWidth, int cyWidth, int istepIfAniCur, IntPtr hbrFlickerFreeDraw, int diFlags);
        [DllImport("user32.dll")] static extern IntPtr CopyIcon(IntPtr hIcon);
        [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr hIcon);
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int nIndex);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr hdcDest, int nXDest, int nYDest, int nWidth, int nHeight, IntPtr hdcSrc, int nXSrc, int nYSrc, int dwRop);

        const int SRCCOPY = 0x00CC0020;
        const int CAPTUREBLT = 0x40000000;
        const int HASH_SIDE = 24;

        static readonly ImageCodecInfo JpegCodec = FindJpegCodec();
        static readonly Dictionary<string, byte[]> LastHashes = new Dictionary<string, byte[]>();

        static readonly Color[] Palette = new[]
        {
            Color.FromArgb(245, 55, 148, 255),  // 蓝
            Color.FromArgb(245, 78, 201, 176),  // 青绿
            Color.FromArgb(245, 235, 168, 52),  // 琥珀
            Color.FromArgb(245, 239, 98, 134),  // 玫红
            Color.FromArgb(245, 179, 136, 255)  // 紫
        };

        static ImageCodecInfo FindJpegCodec()
        {
            foreach (var c in ImageCodecInfo.GetImageEncoders())
                if (string.Equals(c.MimeType, "image/jpeg", StringComparison.OrdinalIgnoreCase))
                    return c;
            return null;
        }

        static Bitmap GrabRect(int x, int y, int w, int h, bool drawCursor)
        {
            if (w <= 0 || h <= 0) throw new ToolError("INVALID_ARGUMENT", "截取区域宽高必须大于 0。");
            var bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb);
            using (var g = Graphics.FromImage(bmp))
            {
                IntPtr screenDc = GetDC(IntPtr.Zero);
                bool ok = false;
                if (screenDc != IntPtr.Zero)
                {
                    IntPtr destDc = g.GetHdc();
                    try
                    {
                        ok = BitBlt(destDc, 0, 0, w, h, screenDc, x, y, SRCCOPY | CAPTUREBLT);
                        if (!ok) ok = BitBlt(destDc, 0, 0, w, h, screenDc, x, y, SRCCOPY);
                    }
                    finally { g.ReleaseHdc(destDc); N.ReleaseDC(IntPtr.Zero, screenDc); }
                }
                if (!ok)
                {
                    try { g.CopyFromScreen(x, y, 0, 0, new Size(w, h), CopyPixelOperation.SourceCopy); }
                    catch (Exception ex)
                    {
                        bmp.Dispose();
                        throw new ToolError("DESKTOP_UNAVAILABLE", "无法截取屏幕（可能锁屏、休眠或处于 UAC 安全桌面）：" + ex.Message);
                    }
                }
                if (drawCursor) DrawCursor(g, x, y);
            }
            return bmp;
        }

        static void DrawCursor(Graphics g, int originX, int originY)
        {
            try
            {
                var ci = new CURSORINFO { cbSize = Marshal.SizeOf(typeof(CURSORINFO)) };
                if (!GetCursorInfo(ref ci) || (ci.flags & 1) == 0 || ci.hCursor == IntPtr.Zero) return;
                IntPtr hIcon = CopyIcon(ci.hCursor);
                if (hIcon == IntPtr.Zero) return;
                try
                {
                    ICONINFO ii;
                    int hx = 0, hy = 0;
                    if (GetIconInfo(hIcon, out ii))
                    {
                        hx = ii.xHotspot; hy = ii.yHotspot;
                        if (ii.hbmMask != IntPtr.Zero) N.DeleteObject(ii.hbmMask);
                        if (ii.hbmColor != IntPtr.Zero) N.DeleteObject(ii.hbmColor);
                    }
                    IntPtr hdc = g.GetHdc();
                    try { DrawIconEx(hdc, ci.ptScreenPos.X - originX - hx, ci.ptScreenPos.Y - originY - hy, hIcon, 0, 0, 0, IntPtr.Zero, 3); }
                    finally { g.ReleaseHdc(hdc); }
                }
                finally { DestroyIcon(hIcon); }
            }
            catch { }
        }

        // 解析截取区域：monitor / region / 主屏
        static void ResolveMonitorBounds(string monReq, out int rx, out int ry, out int rw, out int rh, out string scope)
        {
            monReq = (monReq ?? "primary").Trim();
            if (string.Equals(monReq, "all", StringComparison.OrdinalIgnoreCase))
            {
                rx = GetSystemMetrics(76); ry = GetSystemMetrics(77);
                rw = Math.Max(1, GetSystemMetrics(78)); rh = Math.Max(1, GetSystemMetrics(79));
                scope = "monitor:all";
                return;
            }
            var mons = new List<N.RECT>();
            int primaryIdx = 0;
            N.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr h, IntPtr dc, ref N.RECT r, IntPtr data)
            {
                var mi = new N.MONITORINFOEX { cbSize = Marshal.SizeOf(typeof(N.MONITORINFOEX)) };
                if (N.GetMonitorInfo(h, ref mi))
                {
                    if ((mi.dwFlags & 1) != 0) primaryIdx = mons.Count;
                    mons.Add(mi.rcMonitor);
                }
                return true;
            }, IntPtr.Zero);
            if (mons.Count == 0)
            {
                rx = GetSystemMetrics(76); ry = GetSystemMetrics(77);
                rw = Math.Max(1, GetSystemMetrics(78)); rh = Math.Max(1, GetSystemMetrics(79));
                scope = "monitor:primary";
                return;
            }
            int idx = primaryIdx;
            int parsed;
            if (int.TryParse(monReq, out parsed) && parsed >= 0 && parsed < mons.Count) idx = parsed;
            var chosen = mons[idx];
            rx = chosen.Left; ry = chosen.Top;
            rw = Math.Max(1, chosen.Right - chosen.Left); rh = Math.Max(1, chosen.Bottom - chosen.Top);
            scope = "monitor:" + idx;
        }

        static int[] ParseRegion(A a)
        {
            object v;
            if (!a.TryGetValue("region", out v) || v == null) return null;
            var arr = v as System.Collections.IList;
            if (arr != null && arr.Count >= 4)
            {
                return new[]
                {
                    (int)Math.Round(Convert.ToDouble(arr[0])),
                    (int)Math.Round(Convert.ToDouble(arr[1])),
                    (int)Math.Round(Convert.ToDouble(arr[2])),
                    (int)Math.Round(Convert.ToDouble(arr[3]))
                };
            }
            string s = Convert.ToString(v) ?? "";
            var parts = s.Trim().Trim('[', ']', '(', ')').Split(',');
            if (parts.Length >= 4)
            {
                double x, y, w, h;
                if (double.TryParse(parts[0].Trim(), out x) && double.TryParse(parts[1].Trim(), out y)
                    && double.TryParse(parts[2].Trim(), out w) && double.TryParse(parts[3].Trim(), out h))
                    return new[] { (int)Math.Round(x), (int)Math.Round(y), (int)Math.Round(w), (int)Math.Round(h) };
            }
            throw new ToolError("INVALID_ARGUMENT", "region 格式应为 [x, y, width, height]（物理像素）。");
        }

        // ---- 24x24 灰度指纹：亚毫秒级画面变化检测 ----
        public static byte[] ComputeHash(Bitmap src)
        {
            var hash = new byte[HASH_SIDE * HASH_SIDE];
            using (var small = new Bitmap(HASH_SIDE, HASH_SIDE, PixelFormat.Format24bppRgb))
            {
                using (var g = Graphics.FromImage(small))
                {
                    g.InterpolationMode = InterpolationMode.Bilinear;
                    g.DrawImage(src, 0, 0, HASH_SIDE, HASH_SIDE);
                }
                var bd = small.LockBits(new Rectangle(0, 0, HASH_SIDE, HASH_SIDE), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
                try
                {
                    var row = new byte[bd.Stride];
                    for (int y = 0; y < HASH_SIDE; y++)
                    {
                        Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + y * bd.Stride), row, 0, bd.Stride);
                        for (int x = 0; x < HASH_SIDE; x++)
                        {
                            int o = x * 3;
                            hash[y * HASH_SIDE + x] = (byte)((row[o + 2] * 77 + row[o + 1] * 150 + row[o] * 29) >> 8);
                        }
                    }
                }
                finally { small.UnlockBits(bd); }
            }
            return hash;
        }

        public static double DiffPercent(byte[] a, byte[] b)
        {
            if (a == null || b == null || a.Length != b.Length || a.Length == 0) return 100.0;
            int changed = 0;
            for (int i = 0; i < a.Length; i++)
            {
                int d = a[i] - b[i];
                if (d < 0) d = -d;
                if (d >= 10) changed++;
            }
            return Math.Round(changed * 100.0 / a.Length, 2);
        }

        // 供 desktop_wait condition="screen_change" / "screen_stable" 快速采样
        public static byte[] CaptureScopeHash(string window, int[] region, string monitor)
        {
            Bitmap bmp = null;
            try
            {
                if (region != null)
                {
                    bmp = GrabRect(region[0], region[1], region[2], region[3], false);
                }
                else if (!string.IsNullOrEmpty(window))
                {
                    var w = Win.Resolve(window);
                    if (w.State == "minimized") throw new ToolError("NOT_VISIBLE", w.Short + " 已最小化。");
                    string src;
                    bmp = Ocr.Capture(w, out src);
                }
                else
                {
                    int rx, ry, rw, rh; string sc;
                    ResolveMonitorBounds(monitor, out rx, out ry, out rw, out rh, out sc);
                    bmp = GrabRect(rx, ry, rw, rh, false);
                }
                return ComputeHash(bmp);
            }
            finally { if (bmp != null) bmp.Dispose(); }
        }

        // ---- Set-of-Mark 绘制工具 ----
        static void DrawBadgeTag(Graphics g, float bx, float by, string tag, Color color, Font font, List<RectangleF> placed, int imgW, int imgH)
        {
            var sz = g.MeasureString(tag, font, 200, StringFormat.GenericTypographic);
            float tw = sz.Width + 8, th = sz.Height + 3;
            float tx = Math.Max(1, Math.Min(imgW - tw - 1, bx));
            float ty = Math.Max(1, by - th - 1);
            var rect = new RectangleF(tx, ty, tw, th);
            // 简单防重叠：撞到已有标签时略向下或向右微移
            for (int k = 0; k < 3; k++)
            {
                bool hit = false;
                for (int j = 0; j < placed.Count; j++)
                    if (placed[j].IntersectsWith(rect)) { hit = true; break; }
                if (!hit) break;
                rect.X = Math.Min(imgW - tw - 1, rect.X + tw + 2);
                if (rect.Right >= imgW - 2) { rect.X = tx; rect.Y = Math.Min(imgH - th - 1, rect.Y + th + 2); }
            }
            placed.Add(rect);
            using (var p = Draw.Round(rect, 3))
            {
                using (var bg = new SolidBrush(Color.FromArgb(238, color))) g.FillPath(bg, p);
                using (var border = new Pen(Color.FromArgb(210, 12, 14, 18), 1f)) g.DrawPath(border, p);
            }
            using (var tb = new SolidBrush(Color.White))
            {
                var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                g.DrawString(tag, font, tb, rect, sf);
            }
        }

        static void DrawGrid(Graphics g, int originX, int originY, int rawW, int rawH, int outW, int outH)
        {
            int step = rawW >= 2400 ? 300 : rawW >= 1400 ? 200 : 100;
            double sx = outW / (double)rawW, sy = outH / (double)rawH;
            using (var pen = new Pen(Color.FromArgb(95, 55, 148, 255), 1f) { DashStyle = DashStyle.Dash })
            using (var font = new Font("Consolas", 10f, FontStyle.Bold, GraphicsUnit.Pixel))
            using (var bg = new SolidBrush(Color.FromArgb(185, 18, 20, 24)))
            using (var fg = new SolidBrush(Color.FromArgb(245, 220, 238, 255)))
            {
                int firstX = ((originX + step - 1) / step) * step;
                for (int px = firstX; px < originX + rawW; px += step)
                {
                    float x = (float)((px - originX) * sx);
                    g.DrawLine(pen, x, 0, x, outH);
                    string s = px.ToString();
                    var sz = g.MeasureString(s, font);
                    g.FillRectangle(bg, x + 2, 2, sz.Width + 2, sz.Height);
                    g.DrawString(s, font, fg, x + 3, 2);
                }
                int firstY = ((originY + step - 1) / step) * step;
                for (int py = firstY; py < originY + rawH; py += step)
                {
                    float y = (float)((py - originY) * sy);
                    g.DrawLine(pen, 0, y, outW, y);
                    string s = py.ToString();
                    var sz = g.MeasureString(s, font);
                    g.FillRectangle(bg, 2, y + 2, sz.Width + 2, sz.Height);
                    g.DrawString(s, font, fg, 3, y + 2);
                }
            }
        }

        // ---- desktop_see 主入口 ----
        public static Result See(A a)
        {
            var sw = Stopwatch.StartNew();
            string winParam = Json.Str(a, "window");
            int[] region = ParseRegion(a);
            string monReq = Json.Str(a, "monitor") ?? "primary";
            int maxWidth = Json.Int(a, "max_width", 1280, 320, 2560);
            int quality = Json.Int(a, "quality", 76, 30, 95);
            bool drawCursor = Json.Bool(a, "cursor", true);
            bool diffFromLast = Json.Bool(a, "diff_from_last", true);
            bool includeWindows = Json.Bool(a, "include_windows", false);
            bool includeStatus = Json.Bool(a, "include_status", false);
            string query = (Json.Str(a, "query") ?? "").Trim().ToLowerInvariant();
            int maxLabels = Json.Int(a, "max_labels", 80, 1, 300);

            string annotate = (Json.Str(a, "annotate") ?? "").Trim().ToLowerInvariant();
            if (annotate.Length == 0) annotate = !string.IsNullOrEmpty(winParam) ? "controls" : "none";
            if (annotate != "none" && annotate != "controls" && annotate != "ocr" && annotate != "grid")
                throw new ToolError("INVALID_ARGUMENT", "annotate 只能是 none / controls / ocr / grid。");

            WinInfo targetWin = null;
            int originX = 0, originY = 0, rawW = 0, rawH = 0;
            string scopeKey;
            string captureDesc;
            Bitmap raw = null;

            try
            {
                // 预先解析目标窗口，以便 annotate="controls" 时与截屏/缩放并发执行 UIA 遍历
                if (region != null)
                {
                    originX = region[0]; originY = region[1]; rawW = region[2]; rawH = region[3];
                    scopeKey = "region:" + originX + "," + originY + "," + rawW + "," + rawH;
                    captureDesc = "区域 (" + originX + "," + originY + "," + rawW + "x" + rawH + ")";
                    targetWin = !string.IsNullOrEmpty(winParam) ? Win.Resolve(winParam) : Win.Info(N.GetForegroundWindow(), N.GetForegroundWindow());
                }
                else if (!string.IsNullOrEmpty(winParam))
                {
                    targetWin = Win.Resolve(winParam);
                    if (targetWin.State == "minimized")
                        throw new ToolError("NOT_VISIBLE", targetWin.Short + " 已最小化，请先用 desktop_app mode=\"switch\" 还原。");
                    originX = targetWin.Rect.Left; originY = targetWin.Rect.Top;
                    scopeKey = "hwnd:" + targetWin.Id;
                    captureDesc = targetWin.Short;
                }
                else
                {
                    ResolveMonitorBounds(monReq, out originX, out originY, out rawW, out rawH, out scopeKey);
                    captureDesc = "屏幕 " + scopeKey + " (" + originX + "," + originY + "," + rawW + "x" + rawH + ")";
                    targetWin = Win.Info(N.GetForegroundWindow(), N.GetForegroundWindow());
                }

                // 当需要 controls 标注时，立即在独立 MTA 线程启动 UIA 遍历，与截屏/哈希/缩放并行执行
                Thread uiaThread = null;
                List<UiaNode> parallelControls = null;
                Exception parallelUiaErr = null;
                int uiaTimeout = Json.Int(a, "timeout", 10, 2, 30) * 1000;
                if (annotate == "controls" && targetWin != null && targetWin.State != "minimized")
                {
                    var uiaTarget = targetWin;
                    uiaThread = new Thread(delegate ()
                    {
                        try { int walked; parallelControls = Uia.Controls(uiaTarget, false, out walked); }
                        catch (Exception ex) { parallelUiaErr = ex; }
                    });
                    uiaThread.IsBackground = true;
                    uiaThread.SetApartmentState(ApartmentState.MTA);
                    uiaThread.Start();
                }

                if (region != null)
                {
                    raw = GrabRect(originX, originY, rawW, rawH, drawCursor);
                }
                else if (!string.IsNullOrEmpty(winParam))
                {
                    string src;
                    raw = Ocr.Capture(targetWin, out src);
                    rawW = raw.Width; rawH = raw.Height;
                    captureDesc = targetWin.Short + "（" + (src == "printwindow" ? "窗口直采" : "屏幕截取") + "）";
                }
                else
                {
                    raw = GrabRect(originX, originY, rawW, rawH, drawCursor);
                }

                // 帧变化检测
                double? changedPct = null;
                if (diffFromLast)
                {
                    byte[] curHash = ComputeHash(raw);
                    lock (LastHashes)
                    {
                        byte[] prev;
                        if (LastHashes.TryGetValue(scopeKey, out prev))
                            changedPct = DiffPercent(prev, curHash);
                        if (LastHashes.Count > 32) LastHashes.Clear();
                        LastHashes[scopeKey] = curHash;
                    }
                }

                int outW = rawW, outH = rawH;
                if (rawW > maxWidth)
                {
                    outW = maxWidth;
                    outH = Math.Max(1, (int)Math.Round(rawH * (double)maxWidth / rawW));
                }

                bool reuseRaw = (outW == rawW && outH == rawH && annotate == "none");
                var canvas = reuseRaw ? raw : new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
                var legend = new StringBuilder();
                var data = new A();
                try
                {
                    if (!reuseRaw)
                    using (var g = Graphics.FromImage(canvas))
                    {
                        g.InterpolationMode = InterpolationMode.Bilinear;
                        g.PixelOffsetMode = PixelOffsetMode.Half;
                        g.CompositingQuality = CompositingQuality.HighSpeed;
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                        g.DrawImage(raw, 0, 0, outW, outH);

                        double sx = outW / (double)rawW, sy = outH / (double)rawH;
                        var placed = new List<RectangleF>();

                        if (annotate == "grid")
                        {
                            DrawGrid(g, originX, originY, rawW, rawH, outW, outH);
                            legend.Append("\n已叠加物理像素坐标网格（坐标可直接用于 desktop_act click x/y）。");
                        }
                        else if (annotate == "controls" && uiaThread != null)
                        {
                            int remainMs = Math.Max(200, uiaTimeout - (int)sw.ElapsedMilliseconds);
                            if (uiaThread.Join(remainMs) && parallelUiaErr == null && parallelControls != null)
                            {
                                var controls = parallelControls;
                                var rows = new List<object>();
                                int drawn = 0;
                                using (var font = new Font("Segoe UI", 11f, FontStyle.Bold, GraphicsUnit.Pixel))
                                {
                                    foreach (var c in controls)
                                    {
                                        if (drawn >= maxLabels) break;
                                        if (query.Length > 0 && c.Name.ToLowerInvariant().IndexOf(query) < 0 && c.Type.ToLowerInvariant().IndexOf(query) < 0 && c.AutomationId.ToLowerInvariant().IndexOf(query) < 0)
                                            continue;
                                        // 映射到画布坐标
                                        float rx1 = (float)((c.Rect.X - originX) * sx);
                                        float ry1 = (float)((c.Rect.Y - originY) * sy);
                                        float rw1 = (float)(c.Rect.Width * sx);
                                        float rh1 = (float)(c.Rect.Height * sy);
                                        if (rx1 + rw1 < 0 || ry1 + rh1 < 0 || rx1 > outW || ry1 > outH) continue;
                                        if (rw1 < 3 || rh1 < 3) continue;
                                        Color col = Palette[drawn % Palette.Length];
                                        using (var pen = new Pen(col, 1.6f)) g.DrawRectangle(pen, rx1, ry1, rw1, rh1);
                                        DrawBadgeTag(g, rx1, ry1, "#" + c.Label, col, font, placed, outW, outH);
                                        drawn++;
                                        string nm = c.Name.Replace("\n", " ");
                                        if (nm.Length > 48) nm = nm.Substring(0, 45) + "...";
                                        legend.Append("\n#" + c.Label + " " + c.Type + " " + WinInfo.Quote(nm) + " @" + c.Cx + "," + c.Cy + (c.Patterns.Count > 0 ? " [" + string.Join(",", c.Patterns) + "]" : ""));
                                        var r = new A();
                                        r["label"] = c.Label; r["type"] = c.Type; r["name"] = c.Name;
                                        r["center"] = new[] { c.Cx, c.Cy }; r["patterns"] = c.Patterns;
                                        rows.Add(r);
                                    }
                                }
                                data["controls"] = rows;
                                if (drawn == 0)
                                    legend.Append("\n（" + targetWin.Short + " 未检测到可见 UIA 控件，可能是自绘界面；可改用 annotate=\"ocr\" 或 annotate=\"grid\"）");
                                else
                                    legend.Insert(0, "\nSet-of-Mark 控件标注 " + drawn + " 个（target=\"#n\" 可直接用于 desktop_act / desktop_uia）：");
                            }
                            else
                            {
                                legend.Append("\n（UIA 遍历超时，仅返回画面；可改用 annotate=\"ocr\" 或 annotate=\"grid\"）");
                            }
                        }
                        else if (annotate == "ocr" && targetWin != null && targetWin.State != "minimized")
                        {
                            string lang;
                            // 复用已截取的 raw 位图，彻底避免二次 PrintWindow/截屏
                            var lines = Ocr.RecognizeBitmap(raw, originX, originY, Json.Str(a, "lang") ?? "zh-Hans-CN", out lang);
                            var rows = new List<object>();
                            int drawn = 0;
                            using (var font = new Font("Segoe UI", 11f, FontStyle.Bold, GraphicsUnit.Pixel))
                            {
                                for (int i = 0; i < lines.Count && drawn < maxLabels; i++)
                                {
                                    var ln = lines[i];
                                    if (query.Length > 0 && ln.Text.ToLowerInvariant().IndexOf(query) < 0) continue;
                                    float rx1 = (float)((ln.L - originX) * sx);
                                    float ry1 = (float)((ln.T - originY) * sy);
                                    float rw1 = (float)((ln.R - ln.L) * sx);
                                    float rh1 = (float)((ln.B - ln.T) * sy);
                                    if (rx1 + rw1 < 0 || ry1 + rh1 < 0 || rx1 > outW || ry1 > outH) continue;
                                    Color col = Color.FromArgb(245, 78, 201, 176);
                                    using (var pen = new Pen(col, 1.5f)) g.DrawRectangle(pen, rx1, ry1, Math.Max(4, rw1), Math.Max(4, rh1));
                                    DrawBadgeTag(g, rx1, ry1, "O" + (i + 1), col, font, placed, outW, outH);
                                    drawn++;
                                    legend.Append("\nO" + (i + 1) + " " + WinInfo.Quote(WinInfo.Clip(ln.Text, 50)) + " @" + ln.Cx + "," + ln.Cy);
                                    var r = new A();
                                    r["index"] = i + 1; r["text"] = ln.Text; r["center"] = new[] { ln.Cx, ln.Cy };
                                    rows.Add(r);
                                }
                            }
                            data["ocr_lines"] = rows;
                            data["ocr_lang"] = lang;
                            legend.Insert(0, "\nOCR 标注 " + drawn + " 行（" + lang + "，可直接用 desktop_act click text=\"...\" 或坐标点击）：");
                        }
                    }

                    byte[] jpegBytes;
                    using (var ms = new MemoryStream())
                    {
                        if (JpegCodec != null)
                        {
                            using (var ep = new EncoderParameters(1))
                            {
                                ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)quality);
                                canvas.Save(ms, JpegCodec, ep);
                            }
                        }
                        else canvas.Save(ms, ImageFormat.Jpeg);
                        jpegBytes = ms.ToArray();
                    }

                    var sb = new StringBuilder();
                    sb.Append("画面：" + captureDesc + " | 物理原点=(" + originX + "," + originY + ") 原始=" + rawW + "x" + rawH + " 输出=" + outW + "x" + outH + " | " + sw.ElapsedMilliseconds + "ms");
                    if (changedPct.HasValue) sb.Append(" | 较上次变化=" + changedPct.Value.ToString("0.0") + "%");
                    if (targetWin != null) sb.Append("\n目标/前台窗口：" + targetWin.Short + " rect=" + targetWin.RectText);
                    if (legend.Length > 0) sb.Append(legend.ToString());

                    if (includeStatus)
                    {
                        N.POINT cur; N.GetCursorPos(out cur);
                        sb.Append("\n状态：AI控制=" + (Guard.Enabled ? "开启" : "已暂停") + " | 光标=" + cur.X + "," + cur.Y + " | 用户静止=" + (Guard.IdleFor / 1000.0).ToString("0.0") + "s");
                    }
                    if (includeWindows)
                    {
                        var wins = Win.Enumerate(false);
                        sb.Append("\n可见顶层窗口（前 10 个）：");
                        for (int i = 0; i < wins.Count && i < 10; i++)
                            sb.Append("\n  " + wins[i].Short + " rect=" + wins[i].RectText + (wins[i].Foreground ? " FOREGROUND" : ""));
                    }

                    data["mime_type"] = "image/jpeg";
                    data["image_base64"] = Convert.ToBase64String(jpegBytes);
                    data["origin"] = new[] { originX, originY };
                    data["raw_size"] = new[] { rawW, rawH };
                    data["image_size"] = new[] { outW, outH };
                    data["annotate"] = annotate;
                    data["elapsed_ms"] = sw.ElapsedMilliseconds;
                    if (changedPct.HasValue) data["changed_pct"] = changedPct.Value;
                    if (targetWin != null) data["window"] = targetWin.ToData();

                    return new Result(sb.ToString(), data);
                }
                finally { if (!reuseRaw) canvas.Dispose(); }
            }
            finally { if (raw != null) raw.Dispose(); }
        }

        // ---- Skydive 准全双工热帧池（后台低开销采样，仅在 24x24 指纹变化 >= 1.2% 时重编码 JPEG） ----
        class HotSnapshot
        {
            public string ImageBase64;
            public string MimeType = "image/jpeg";
            public int[] Origin;
            public int[] RawSize;
            public int[] ImageSize;
            public int[] Cursor;
            public A Foreground;
            public string HoveredDesc;
            public byte[] Hash;
            public long CapturedAtMs;
            public long UpdatedAtMs;
            public int Seq;
            public double LastDiffPct;
        }

        static readonly object HotLock = new object();
        static System.Threading.Timer hotTimer;
        static int hotBusy;
        static bool hotEnabled;
        static int hotIntervalMs = 450;
        static int hotMaxWidth = 1120;
        static int hotQuality = 72;
        static HotSnapshot hotSnap;
        static int lastHoverX = -99999, lastHoverY = -99999;
        static string lastHoverCache = "";
        static long lastHoverAt;

        public static void StopHotWatch()
        {
            lock (HotLock)
            {
                hotEnabled = false;
                if (hotTimer != null)
                {
                    try { hotTimer.Dispose(); } catch { }
                    hotTimer = null;
                }
            }
        }

        public static Result SetHotWatch(A a)
        {
            bool on = Json.Bool(a, "enabled", true);
            int interval = Json.Int(a, "interval_ms", 450, 180, 3000);
            int maxW = Json.Int(a, "max_width", 1120, 480, 1920);
            int qual = Json.Int(a, "quality", 72, 40, 90);
            if (!on)
            {
                StopHotWatch();
                var offData = new A();
                offData["enabled"] = false;
                return new Result("OK: 实时热帧采样已关闭。", offData);
            }
            lock (HotLock)
            {
                hotEnabled = true;
                hotIntervalMs = interval;
                hotMaxWidth = maxW;
                hotQuality = qual;
                if (hotTimer != null)
                {
                    try { hotTimer.Change(0, interval); } catch { }
                }
                else
                {
                    hotTimer = new System.Threading.Timer(delegate { SampleHotFrame(false); }, null, 0, interval);
                }
            }
            var d = new A();
            d["enabled"] = true;
            d["interval_ms"] = interval;
            d["max_width"] = maxW;
            return new Result("OK: 实时热帧池已启动（采样间隔 " + interval + "ms，仅画面变化时重编码）。", d);
        }

        static string ProbeHoveredControl(int cx, int cy)
        {
            long now = Guard.Now;
            int dx = cx - lastHoverX, dy = cy - lastHoverY;
            if (dx * dx + dy * dy <= 144 && now - lastHoverAt < 2500)
                return lastHoverCache;
            lastHoverX = cx; lastHoverY = cy; lastHoverAt = now;
            string found = "";
            try
            {
                Uia.Run(delegate
                {
                    var el = AutomationElement.FromPoint(new System.Windows.Point(cx, cy));
                    if (el == null) return "";
                    string tp = "";
                    try { tp = el.Current.ControlType.ProgrammaticName.Replace("ControlType.", ""); } catch { }
                    string nm = "";
                    try { nm = (el.Current.Name ?? "").Replace("\r", " ").Replace("\n", " ").Trim(); } catch { }
                    if (nm.Length > 42) nm = nm.Substring(0, 40) + "…";
                    return nm.Length > 0 ? (tp + "「" + nm + "」") : tp;
                }, 110, out found);
            }
            catch { }
            lastHoverCache = found ?? "";
            return lastHoverCache;
        }

        static HotSnapshot SampleHotFrame(bool forceEncode)
        {
            if (!forceEncode && Interlocked.CompareExchange(ref hotBusy, 1, 0) != 0)
            {
                lock (HotLock) return hotSnap;
            }
            bool lockedBusy = !forceEncode;
            try
            {
                int ox, oy, rw, rh; string sc;
                ResolveMonitorBounds("primary", out ox, out oy, out rw, out rh, out sc);
                int maxW, qual;
                HotSnapshot prev;
                lock (HotLock)
                {
                    maxW = hotMaxWidth;
                    qual = hotQuality;
                    prev = hotSnap;
                }

                N.POINT cur; N.GetCursorPos(out cur);
                var fgh = N.GetForegroundWindow();
                var fg = Win.Info(fgh, fgh);
                string hov = ProbeHoveredControl(cur.X, cur.Y);
                long nowEpoch = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

                using (var raw = GrabRect(ox, oy, rw, rh, true))
                {
                    byte[] hash = ComputeHash(raw);
                    double diff = prev != null ? DiffPercent(prev.Hash, hash) : 100.0;
                    if (!forceEncode && prev != null && diff < 1.2 && !string.IsNullOrEmpty(prev.ImageBase64))
                    {
                        lock (HotLock)
                        {
                            prev.Cursor = new[] { cur.X, cur.Y };
                            prev.Foreground = fg != null ? fg.ToData() : null;
                            prev.HoveredDesc = hov;
                            prev.UpdatedAtMs = nowEpoch;
                            prev.LastDiffPct = diff;
                            return prev;
                        }
                    }

                    int outW = rw, outH = rh;
                    if (rw > maxW)
                    {
                        outW = maxW;
                        outH = Math.Max(1, (int)Math.Round(rh * (double)maxW / rw));
                    }
                    byte[] jpegBytes;
                    using (var canvas = new Bitmap(outW, outH, PixelFormat.Format24bppRgb))
                    {
                        using (var g = Graphics.FromImage(canvas))
                        {
                            g.InterpolationMode = InterpolationMode.Bilinear;
                            g.DrawImage(raw, 0, 0, outW, outH);
                        }
                        using (var ms = new MemoryStream())
                        {
                            if (JpegCodec != null)
                            {
                                using (var ep = new EncoderParameters(1))
                                {
                                    ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)qual);
                                    canvas.Save(ms, JpegCodec, ep);
                                }
                            }
                            else canvas.Save(ms, ImageFormat.Jpeg);
                            jpegBytes = ms.ToArray();
                        }
                    }

                    var next = new HotSnapshot();
                    next.ImageBase64 = Convert.ToBase64String(jpegBytes);
                    next.Origin = new[] { ox, oy };
                    next.RawSize = new[] { rw, rh };
                    next.ImageSize = new[] { outW, outH };
                    next.Cursor = new[] { cur.X, cur.Y };
                    next.Foreground = fg != null ? fg.ToData() : null;
                    next.HoveredDesc = hov;
                    next.Hash = hash;
                    next.CapturedAtMs = nowEpoch;
                    next.UpdatedAtMs = nowEpoch;
                    next.Seq = prev != null ? prev.Seq + 1 : 1;
                    next.LastDiffPct = diff;

                    lock (HotLock)
                    {
                        hotSnap = next;
                        return next;
                    }
                }
            }
            catch (Exception ex)
            {
                if (forceEncode) throw;
                Program.Log("热帧采样异常：" + ex.Message);
                lock (HotLock) return hotSnap;
            }
            finally
            {
                if (lockedBusy) Interlocked.Exchange(ref hotBusy, 0);
            }
        }

        public static Result HotPeek(A a)
        {
            var sw = Stopwatch.StartNew();
            int maxAgeMs = Json.Int(a, "max_age_ms", 4500, 100, 60000);
            bool force = Json.Bool(a, "force", false);
            long nowEpoch = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

            HotSnapshot snap;
            lock (HotLock) snap = hotSnap;

            bool fromCache = !force && snap != null && !string.IsNullOrEmpty(snap.ImageBase64) && (nowEpoch - snap.UpdatedAtMs <= maxAgeMs);
            if (!fromCache)
            {
                snap = SampleHotFrame(true);
            }
            else
            {
                // 缓存命中时顺手刷新亚毫秒级光标位置
                N.POINT cur;
                if (N.GetCursorPos(out cur)) snap.Cursor = new[] { cur.X, cur.Y };
            }

            if (snap == null || string.IsNullOrEmpty(snap.ImageBase64))
                throw new ToolError("DESKTOP_UNAVAILABLE", "无法获取实时桌面热帧。");

            long ageMs = Math.Max(0, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - snap.CapturedAtMs);
            var d = new A();
            d["mime_type"] = snap.MimeType;
            d["image_base64"] = snap.ImageBase64;
            d["origin"] = snap.Origin;
            d["raw_size"] = snap.RawSize;
            d["image_size"] = snap.ImageSize;
            d["cursor"] = snap.Cursor;
            d["foreground"] = snap.Foreground;
            d["hovered"] = snap.HoveredDesc ?? "";
            d["seq"] = snap.Seq;
            d["age_ms"] = ageMs;
            d["from_cache"] = fromCache;
            d["hot_watch"] = hotEnabled;
            d["changed_pct"] = snap.LastDiffPct;
            d["elapsed_ms"] = sw.ElapsedMilliseconds;

            string fgTitle = "";
            if (snap.Foreground != null && snap.Foreground.ContainsKey("title"))
                fgTitle = Convert.ToString(snap.Foreground["title"]) ?? "";
            string summary = "实时热帧 #" + snap.Seq + "（" + (fromCache ? "内存直取 " : "即时采样 ") + sw.ElapsedMilliseconds + "ms，帧龄 " + ageMs + "ms）"
                + " | 光标=(" + snap.Cursor[0] + "," + snap.Cursor[1] + ")"
                + (!string.IsNullOrEmpty(snap.HoveredDesc) ? " 指向=" + snap.HoveredDesc : "")
                + (!string.IsNullOrEmpty(fgTitle) ? " | 前台=" + WinInfo.Quote(WinInfo.Clip(fgTitle, 44)) : "");
            return new Result(summary, d);
        }
    }
}

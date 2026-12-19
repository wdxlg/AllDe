// hark-winctl v2 (Skydive Engine): AI 控制电脑时的界面与实时视觉引导标注层
// - 四周微光细边 + 任务栏上方居中状态条（显示实时动作进度 +「连按 Esc 停止」）+ 点击圆点
// - Skydive 屏幕引导层（desktop_guide）：高亮框（box）、箭头（arrow）、聚光环（spotlight）、顶部/底部步骤横幅（banner）
// - 全部是逐像素透明的分层窗口（UpdateLayeredWindow），鼠标穿透、不抢焦点，且用 WDA_EXCLUDEFROMCAPTURE 排除在截图之外。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace AllDe.WinCtl
{
    internal static class LW
    {
        [StructLayout(LayoutKind.Sequential)] public struct PT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] public struct SZ { public int W, H; }
        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct BLEND { public byte Op, Flags, Alpha, Format; }
        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool UpdateLayeredWindow(IntPtr hwnd, IntPtr hdcDst, ref PT pptDst, ref SZ psize, IntPtr hdcSrc, ref PT pptSrc, int crKey, ref BLEND pblend, int dwFlags);
        [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr hWnd);
        [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr hDC);
        [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);
        [DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr hDC, IntPtr h);
        [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr h);
    }

    internal class LayerForm : Form
    {
        Bitmap bmp;
        Rectangle place;
        public byte Alpha = 255;
        public bool IsShown;

        public LayerForm()
        {
            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
        }
        protected override bool ShowWithoutActivation { get { return true; } }
        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                // TRANSPARENT | NOACTIVATE | TOOLWINDOW | TOPMOST | LAYERED
                cp.ExStyle |= 0x20 | 0x08000000 | 0x80 | 0x8 | 0x80000;
                return cp;
            }
        }
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            if (Overlay.ExcludeFromCapture) try { N.SetWindowDisplayAffinity(Handle, 0x11); } catch { }
        }
        protected override void WndProc(ref Message m)
        {
            if (m.Msg == 0x84) { m.Result = new IntPtr(-1); return; } // WM_NCHITTEST -> HTTRANSPARENT
            if (m.Msg == 0x21) { m.Result = new IntPtr(3); return; }  // WM_MOUSEACTIVATE -> MA_NOACTIVATE
            base.WndProc(ref m);
        }
        protected override void OnPaint(PaintEventArgs e) { }
        protected override void OnPaintBackground(PaintEventArgs e) { }

        public void SetImage(Bitmap b, Rectangle where)
        {
            if (bmp != null && !ReferenceEquals(bmp, b)) bmp.Dispose();
            bmp = b; place = where;
            Push();
        }
        public void SetAlpha(byte a) { if (a == Alpha) return; Alpha = a; Push(); }

        void Push()
        {
            if (bmp == null) return;
            if (!IsHandleCreated) CreateControl();
            IntPtr screen = LW.GetDC(IntPtr.Zero), mem = LW.CreateCompatibleDC(screen), hb = IntPtr.Zero, old = IntPtr.Zero;
            try
            {
                hb = bmp.GetHbitmap(Color.FromArgb(0));
                old = LW.SelectObject(mem, hb);
                var pt = new LW.PT { X = place.X, Y = place.Y };
                var sz = new LW.SZ { W = bmp.Width, H = bmp.Height };
                var src = new LW.PT();
                var bl = new LW.BLEND { Op = 0, Flags = 0, Alpha = Alpha, Format = 1 }; // AC_SRC_ALPHA
                LW.UpdateLayeredWindow(Handle, screen, ref pt, ref sz, mem, ref src, 0, ref bl, 2); // ULW_ALPHA
            }
            finally
            {
                if (old != IntPtr.Zero) LW.SelectObject(mem, old);
                if (hb != IntPtr.Zero) LW.DeleteObject(hb);
                LW.DeleteDC(mem); LW.ReleaseDC(IntPtr.Zero, screen);
            }
        }

        public void ShowNoActivate()
        {
            if (!IsHandleCreated) CreateControl();
            IsShown = true;
            N.ShowWindow(Handle, N.SW_SHOWNOACTIVATE);
            KeepOnTop();
        }
        public void KeepOnTop()
        {
            if (IsHandleCreated) N.SetWindowPos(Handle, N.HWND_TOPMOST, 0, 0, 0, 0, N.SWP_NOMOVE | N.SWP_NOSIZE | N.SWP_NOACTIVATE);
        }
        public void HideNow() { IsShown = false; if (IsHandleCreated) N.ShowWindow(Handle, N.SW_HIDE); }

        protected override void Dispose(bool disposing)
        {
            if (disposing && bmp != null) { bmp.Dispose(); bmp = null; }
            base.Dispose(disposing);
        }
    }

    internal static class Draw
    {
        public static GraphicsPath Round(RectangleF r, float rad)
        {
            var p = new GraphicsPath();
            float d = Math.Min(rad * 2, Math.Min(r.Width, r.Height));
            if (d <= 0.5f) { p.AddRectangle(r); return p; }
            p.AddArc(r.Left, r.Top, d, d, 180, 90);
            p.AddArc(r.Right - d, r.Top, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            p.AddArc(r.Left, r.Bottom - d, d, d, 90, 90);
            p.CloseFigure();
            return p;
        }
        public static Graphics G(Bitmap b)
        {
            var g = Graphics.FromImage(b);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            g.Clear(Color.Transparent);
            return g;
        }
    }

    // 引导标注项（desktop_guide）
    internal class GuideItem
    {
        public string Type = "box"; // box | arrow | spotlight | banner
        public int X, Y, W, H;
        public int X2, Y2;
        public int Radius = 28;
        public string Title = "";
        public string Label = "";
        public int Step;            // >0 显示步骤圆标
        public string ColorName = "blue";
        public string Position = "top"; // banner: top | bottom
    }

    // 状态条：任务栏上方居中。
    internal static class Badge
    {
        public enum Kind { Acting, Waiting, Paused, Resumed, Interrupted, Listening }

        public static Bitmap Render(Kind kind, string stepLabel, float s, int tick, double frac, out Size size)
        {
            string label; Color dot; string[] k = null; string keyTail = null;
            switch (kind)
            {
                case Kind.Waiting: label = "等你停手后继续"; dot = Overlay.Amber; break;
                case Kind.Listening: label = "正在听你说话…"; dot = ActionStage.StageBlue; break;
                case Kind.Paused: label = "AI 控制已暂停"; dot = Overlay.Paused; k = new[] { "Ctrl", "Shift", "Alt", "Backspace" }; keyTail = "恢复"; break;
                case Kind.Resumed: label = "AI 控制已恢复"; dot = Overlay.AccentLight; k = new[] { "Esc", "Esc" }; keyTail = "急停"; break;
                case Kind.Interrupted: label = "已交还控制权给用户"; dot = Overlay.Amber; break;
                default:
                    label = string.IsNullOrEmpty(stepLabel) ? "AI 正在操作电脑" : ("AI · " + WinInfo.Clip(stepLabel, 30));
                    dot = Overlay.AccentLight;
                    k = new[] { "Esc", "Esc" };
                    keyTail = "停止";
                    break;
            }
            bool keys = k != null && k.Length > 0;
            bool showCountdown = kind == Kind.Waiting;
            Func<float, float> S = v => v * s;
            using (var font = new Font("Microsoft YaHei UI", S(13), FontStyle.Regular, GraphicsUnit.Pixel))
            using (var kfont = new Font("Segoe UI", S(11), FontStyle.Regular, GraphicsUnit.Pixel))
            using (var tmp = new Bitmap(1, 1))
            using (var mg = Graphics.FromImage(tmp))
            {
                mg.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                var sf = StringFormat.GenericTypographic;
                sf.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
                float labelW = mg.MeasureString(label, font, 2000, sf).Width;
                var kw = keys ? new float[k.Length] : null;
                float keysW = 0;
                if (keys)
                {
                    for (int i = 0; i < k.Length; i++) { kw[i] = mg.MeasureString(k[i], kfont, 2000, sf).Width + S(10); keysW += kw[i] + (i > 0 ? S(3) : 0); }
                    keysW += S(6) + mg.MeasureString(keyTail, font, 2000, sf).Width * 0.92f;
                }
                float pad = S(14);
                float h = S(34);
                string secs = (Math.Ceiling(frac * Guard.IdleMs / 100.0) / 10.0).ToString("0.0") + " 秒";
                float secsW = showCountdown ? mg.MeasureString("0.0 秒", kfont, 2000, sf).Width : 0;
                float tailW = keys ? (S(10) + S(1) + S(10) + keysW + S(10))
                    : showCountdown ? (S(10) + S(64) + S(8) + secsW + S(12))
                    : S(14);
                float inner = S(12) + S(8) + S(10) + labelW + tailW;
                int W = (int)Math.Ceiling(inner + pad * 2), H = (int)Math.Ceiling(h + pad * 2);
                size = new Size(W, H);
                var bmp = new Bitmap(W, H, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    var box = new RectangleF(pad, pad, inner, h);
                    for (int i = 6; i >= 1; i--)
                    {
                        var r = new RectangleF(box.X - i * S(1.6f), box.Y - i * S(1.2f) + S(4), box.Width + i * S(3.2f), box.Height + i * S(2.4f));
                        using (var p = Draw.Round(r, S(6) + i * S(1.5f)))
                        using (var b = new SolidBrush(Color.FromArgb(10, 0, 0, 0))) g.FillPath(b, p);
                    }
                    using (var p = Draw.Round(box, S(6)))
                    {
                        using (var b = new SolidBrush(Color.FromArgb(242, Overlay.Bg))) g.FillPath(b, p);
                        using (var pen = new Pen(Color.FromArgb(22, 255, 255, 255), Math.Max(1f, S(1)))) g.DrawPath(pen, p);
                    }
                    float cy = box.Y + h / 2;
                    float x = box.X + S(12);
                    float d = S(8);
                    int haloA = kind == Kind.Paused ? 0 : (int)(60 + 40 * Math.Sin(tick * 0.25));
                    if (haloA > 0) using (var hb = new SolidBrush(Color.FromArgb(haloA, dot))) g.FillEllipse(hb, x - S(4), cy - d / 2 - S(4), d + S(8), d + S(8));
                    using (var b = new SolidBrush(dot)) g.FillEllipse(b, x, cy - d / 2, d, d);
                    x += d + S(10);
                    using (var tb = new SolidBrush(Overlay.Fg))
                        g.DrawString(label, font, tb, x, cy - font.GetHeight(g) / 2, StringFormat.GenericTypographic);
                    x += labelW + S(10);
                    if (keys)
                    {
                        using (var sb = new SolidBrush(Overlay.Line)) g.FillRectangle(sb, x, cy - S(8), Math.Max(1f, S(1)), S(16));
                        x += S(1) + S(10);
                        for (int i = 0; i < k.Length; i++)
                        {
                            var kr = new RectangleF(x, cy - S(9), kw[i], S(18));
                            using (var kp = Draw.Round(kr, S(3)))
                            {
                                using (var kb = new SolidBrush(Overlay.KeyBg)) g.FillPath(kb, kp);
                                using (var pen = new Pen(Overlay.KeyLine, Math.Max(1f, S(1)))) g.DrawPath(pen, kp);
                            }
                            using (var kt = new SolidBrush(Overlay.Fg))
                            {
                                var ksf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                                g.DrawString(k[i], kfont, kt, new RectangleF(kr.X, kr.Y + S(0.5f), kr.Width, kr.Height), ksf);
                            }
                            x += kw[i] + S(3);
                        }
                        x += S(3);
                        using (var tb = new SolidBrush(Overlay.FgDim))
                        using (var tf = new Font("Microsoft YaHei UI", S(12), FontStyle.Regular, GraphicsUnit.Pixel))
                            g.DrawString(keyTail, tf, tb, x, cy - tf.GetHeight(g) / 2, StringFormat.GenericTypographic);
                    }
                    else if (showCountdown)
                    {
                        var track = new RectangleF(x, cy - S(2), S(64), S(4));
                        using (var tb = new SolidBrush(Overlay.Line)) using (var tp = Draw.Round(track, S(2))) g.FillPath(tb, tp);
                        float fw = (float)(track.Width * Math.Max(0, Math.Min(1, frac)));
                        if (fw >= S(4))
                            using (var ab = new SolidBrush(Overlay.Amber)) using (var ap = Draw.Round(new RectangleF(track.X, track.Y, fw, track.Height), S(2))) g.FillPath(ab, ap);
                        using (var st = new SolidBrush(Overlay.FgDim))
                            g.DrawString(secs, kfont, st, track.Right + S(8), cy - kfont.GetHeight(g) / 2, StringFormat.GenericTypographic);
                    }
                }
                return bmp;
            }
        }
    }

    internal static class Overlay
    {
        public static readonly Color Bg = ColorTranslator.FromHtml("#252526");
        public static readonly Color Line = ColorTranslator.FromHtml("#3c3c3c");
        public static readonly Color KeyBg = ColorTranslator.FromHtml("#333334");
        public static readonly Color KeyLine = ColorTranslator.FromHtml("#474747");
        public static readonly Color Accent = ColorTranslator.FromHtml("#0078d4");
        public static readonly Color AccentLight = ColorTranslator.FromHtml("#3794ff");
        public static readonly Color Green = ColorTranslator.FromHtml("#4ec9b0");
        public static readonly Color Amber = ColorTranslator.FromHtml("#cca700");
        public static readonly Color Red = ColorTranslator.FromHtml("#f14c4c");
        public static readonly Color Fg = ColorTranslator.FromHtml("#cccccc");
        public static readonly Color FgDim = ColorTranslator.FromHtml("#9d9d9d");
        public static readonly Color Paused = ColorTranslator.FromHtml("#858585");
        const int LingerMs = 2200;
        const int FadeMs = 500;

        static Thread ui;
        static Control invoker;
        static LayerForm badge;
        static Badge.Kind? badgeKind;
        static string lastRenderedStep = "";
        static readonly List<LayerForm> edges = new List<LayerForm>();
        static readonly List<LayerForm> guides = new List<LayerForm>();
        static string edgeKey = "";
        static System.Windows.Forms.Timer linger;
        static int active;
        static bool waiting;
        static bool voiceListening;
        static long noticeUntil;
        static long interruptedUntil;
        static long guideUntil; // 0 = 无自动过期（除非 HasGuideNow=false）
        static string stepLabel = "";
        static int tick;
        public static int TestRemainMs = -1;
        static Color edgeColor = Color.Empty;
        static bool started;
        public static bool ExcludeFromCapture = true;
        public static volatile bool IsActingNow;
        public static volatile bool HasGuideNow;

        public static Color ResolveColor(string name)
        {
            switch ((name ?? "blue").Trim().ToLowerInvariant())
            {
                case "green": case "teal": case "success": return Green;
                case "amber": case "yellow": case "orange": case "warn": return Amber;
                case "red": case "danger": case "error": return Red;
                default: return AccentLight;
            }
        }

        public static void Start()
        {
            var ready = new ManualResetEvent(false);
            ui = new Thread(delegate ()
            {
                try
                {
                    Application.EnableVisualStyles();
                    invoker = new Control();
                    invoker.CreateControl();
                    var h = invoker.Handle;
                    badge = new LayerForm();
                    linger = new System.Windows.Forms.Timer();
                    linger.Interval = 80;
                    linger.Tick += delegate { tick++; Refresh(); };
                    started = true;
                }
                catch (Exception e) { Program.Log("界面线程启动失败：" + e.Message); }
                ready.Set();
                if (started) Application.Run();
            });
            ui.SetApartmentState(ApartmentState.STA);
            ui.IsBackground = true;
            ui.Name = "winctl-overlay";
            ui.Start();
            ready.WaitOne(5000);
        }

        public static bool IsStarted { get { return started; } }
        public static void PostUi(MethodInvoker fn) { Post(fn); }

        public static void Stop()
        {
            if (!started) return;
            Post(delegate { ActionStage.DisposeAll(); ClearGuidesUi(); Application.ExitThread(); });
        }

        static void Post(MethodInvoker fn)
        {
            if (!started || invoker == null) return;
            try { invoker.BeginInvoke(fn); } catch { }
        }

        // ---- 对外接口（任意线程） ----
        public static void Begin()
        {
            Interlocked.Increment(ref active);
            IsActingNow = true;
            Post(Refresh);
        }
        public static void End()
        {
            int left = Interlocked.Decrement(ref active);
            if (left <= 0) { stepLabel = ""; IsActingNow = false; }
            lastEnd = Guard.Now;
            Post(Refresh);
        }
        static long lastEnd;
        public static void SetStepLabel(string text) { stepLabel = text ?? ""; Post(Refresh); }
        public static void SetWaiting(bool on) { waiting = on; Post(Refresh); }
        public static void SetVoiceListening(bool on) { voiceListening = on; Post(Refresh); }
        public static void ShowToggle(bool enabled)
        {
            if (!enabled) ActionStage.Clear();
            noticeUntil = Guard.Now + (enabled ? 1500 : 3000);
            Post(Refresh);
        }
        public static void ShowInterrupted()
        {
            ActionStage.Clear();
            interruptedUntil = Guard.Now + 2200;
            Post(Refresh);
        }
        public static void Flash(int x, int y)
        {
            Post(delegate
            {
                try { ClickMark.Show(x, y, ScaleAt(x, y)); } catch { }
            });
        }

        public static void ShowGuide(List<GuideItem> items, int durationMs)
        {
            if (items == null || items.Count == 0) { ClearGuide(); return; }
            var copy = new List<GuideItem>(items);
            Post(delegate
            {
                try
                {
                    ClearGuidesUi();
                    foreach (var it in copy)
                    {
                        var f = GuideRenderer.Render(it);
                        if (f != null) { guides.Add(f); f.ShowNoActivate(); }
                    }
                    HasGuideNow = guides.Count > 0;
                    guideUntil = durationMs > 0 ? Guard.Now + durationMs : 0;
                    if (HasGuideNow && !linger.Enabled) linger.Start();
                }
                catch (Exception e) { Program.Log("引导标注渲染失败：" + e.Message); }
            });
        }

        public static void ClearGuide()
        {
            HasGuideNow = false;
            guideUntil = 0;
            Post(ClearGuidesUi);
        }

        static void ClearGuidesUi()
        {
            foreach (var f in guides) { try { f.HideNow(); f.Close(); f.Dispose(); } catch { } }
            guides.Clear();
            HasGuideNow = false;
            guideUntil = 0;
        }

        // ---- 界面线程 ----
        static void Refresh()
        {
            try
            {
                bool on = Guard.Enabled;
                long now = Guard.Now;
                if (HasGuideNow && guideUntil > 0 && now >= guideUntil) ClearGuidesUi();

                bool busy = active > 0;
                long sinceEnd = busy ? 0 : now - lastEnd;
                bool acting = busy || sinceEnd < LingerMs;
                bool notice = now < noticeUntil;
                bool interrupted = now < interruptedUntil;
                double fade = busy || notice || interrupted ? 1.0 : Math.Max(0, Math.Min(1.0, (LingerMs - sinceEnd) / (double)FadeMs));

                bool showBadge = (acting && (on || notice)) || notice || interrupted || (voiceListening && on);
                bool showBorder = on && (acting || voiceListening) && !interrupted;

                if (showBorder) ShowEdges((byte)(255 * fade), voiceListening ? ActionStage.StageBlue : (waiting ? Amber : AccentLight)); else HideEdges();
                if (showBadge)
                {
                    Badge.Kind kind;
                    if (!on) kind = Badge.Kind.Paused;
                    else if (voiceListening) kind = Badge.Kind.Listening;
                    else if (interrupted) kind = Badge.Kind.Interrupted;
                    else if (waiting) kind = Badge.Kind.Waiting;
                    else if (notice && !acting) kind = Badge.Kind.Resumed;
                    else kind = Badge.Kind.Acting;
                    string curStep = stepLabel ?? "";
                    bool animate = kind == Badge.Kind.Waiting || kind == Badge.Kind.Acting || kind == Badge.Kind.Listening;
                    if (badgeKind != kind || lastRenderedStep != curStep || animate || !badge.IsShown)
                    {
                        Rectangle work = PrimaryWorkArea();
                        float s = ScaleAt(work.Left + work.Width / 2, work.Bottom - 2);
                        Size sz;
                        double frac = 0;
                        if (kind == Badge.Kind.Waiting)
                        {
                            long remain = TestRemainMs >= 0 ? TestRemainMs : Math.Max(0, Guard.IdleMs - Guard.IdleFor);
                            frac = remain / (double)Guard.IdleMs;
                        }
                        var bmp = Badge.Render(kind, curStep, s, tick, frac, out sz);
                        var at = new Rectangle(work.Left + (work.Width - sz.Width) / 2, work.Bottom - sz.Height - (int)(2 * s), sz.Width, sz.Height);
                        badge.SetImage(bmp, at);
                        badgeKind = kind;
                        lastRenderedStep = curStep;
                        if (!badge.IsShown) badge.ShowNoActivate();
                    }
                    badge.SetAlpha((byte)(255 * (notice || interrupted ? 1.0 : fade)));
                }
                else if (badge.IsShown) { badge.HideNow(); badgeKind = null; }

                if ((showBadge || showBorder || HasGuideNow) && tick % 12 == 0)
                {
                    if (badge.IsShown) badge.KeepOnTop();
                    foreach (var f in edges) if (f.IsShown) f.KeepOnTop();
                    foreach (var f in guides) if (f.IsShown) f.KeepOnTop();
                }

                if (showBadge || showBorder || HasGuideNow) { if (!linger.Enabled) linger.Start(); }
                else linger.Stop();
            }
            catch (Exception e) { Program.Log("界面刷新失败：" + e.Message); }
        }

        public static Rectangle PrimaryWorkArea()
        {
            var p = Screen.PrimaryScreen;
            return p != null ? p.WorkingArea : new Rectangle(0, 0, 1920, 1040);
        }

        public static float ScaleAt(int x, int y)
        {
            try
            {
                var p = new N.POINT(); p.X = x; p.Y = y;
                IntPtr mon = N.MonitorFromPoint(p, 2);
                uint dx, dy;
                if (N.GetDpiForMonitor(mon, 0, out dx, out dy) == 0 && dx > 0) return dx / 96f;
            }
            catch { }
            return 1f;
        }

        static void ShowEdges(byte alpha, Color glow)
        {
            var screens = Screen.AllScreens;
            string key = "";
            foreach (var sc in screens) key += sc.Bounds + ";";
            if (key != edgeKey || glow != edgeColor)
            {
                edgeColor = glow;
                foreach (var f in edges) { f.HideNow(); f.Close(); f.Dispose(); }
                edges.Clear();
                foreach (var sc in screens)
                {
                    var b = sc.Bounds;
                    float s = ScaleAt(b.Left + b.Width / 2, b.Top + b.Height / 2);
                    int g = Math.Max(10, (int)Math.Round(16 * s));
                    int line = Math.Max(2, (int)Math.Round(2 * s));
                    edges.Add(EdgeForm(new Rectangle(b.Left, b.Top, b.Width, g), 0, g, line, glow));
                    edges.Add(EdgeForm(new Rectangle(b.Left, b.Bottom - g, b.Width, g), 1, g, line, glow));
                    edges.Add(EdgeForm(new Rectangle(b.Left, b.Top + g, g, b.Height - 2 * g), 2, g, line, glow));
                    edges.Add(EdgeForm(new Rectangle(b.Right - g, b.Top + g, g, b.Height - 2 * g), 3, g, line, glow));
                }
                edgeKey = key;
            }
            foreach (var f in edges)
            {
                f.SetAlpha(alpha);
                if (!f.IsShown) f.ShowNoActivate();
            }
        }

        static LayerForm EdgeForm(Rectangle r, int side, int g, int line, Color glow)
        {
            var bmp = new Bitmap(r.Width, r.Height, PixelFormat.Format32bppPArgb);
            using (var gr = Graphics.FromImage(bmp))
            {
                gr.Clear(Color.Transparent);
                for (int i = 0; i < g; i++)
                {
                    int a;
                    if (i < line) a = 230;
                    else
                    {
                        double t = (i - line + 1) / (double)(g - line);
                        a = (int)(110 * Math.Exp(-4.2 * t));
                    }
                    if (a <= 0) continue;
                    Color c = glow == AccentLight ? (i < line ? Accent : AccentLight) : glow;
                    using (var b = new SolidBrush(Color.FromArgb(a, c)))
                    {
                        switch (side)
                        {
                            case 0: gr.FillRectangle(b, 0, i, r.Width, 1); break;
                            case 1: gr.FillRectangle(b, 0, r.Height - 1 - i, r.Width, 1); break;
                            case 2: gr.FillRectangle(b, i, 0, 1, r.Height); break;
                            default: gr.FillRectangle(b, r.Width - 1 - i, 0, 1, r.Height); break;
                        }
                    }
                }
                if (side <= 1)
                {
                    for (int i = 0; i < g; i++)
                    {
                        int a = i < line ? 230 : (int)(110 * Math.Exp(-4.2 * ((i - line + 1) / (double)(g - line))));
                        if (a <= 0) continue;
                        using (var b = new SolidBrush(Color.FromArgb(a, glow == AccentLight ? (i < line ? Accent : AccentLight) : glow)))
                        {
                            gr.CompositingMode = CompositingMode.SourceOver;
                            gr.FillRectangle(b, i, 0, 1, r.Height);
                            gr.FillRectangle(b, r.Width - 1 - i, 0, 1, r.Height);
                        }
                    }
                }
            }
            var f = new LayerForm();
            f.SetImage(bmp, r);
            return f;
        }

        static void HideEdges() { foreach (var f in edges) if (f.IsShown) f.HideNow(); }
    }

    // Skydive 屏幕引导标注渲染器（box / arrow / spotlight / banner）
    internal static class GuideRenderer
    {
        public static LayerForm Render(GuideItem it)
        {
            string type = (it.Type ?? "box").ToLowerInvariant();
            Color accent = Overlay.ResolveColor(it.ColorName);
            if (type == "banner") return RenderBanner(it, accent);
            if (type == "arrow") return RenderArrow(it, accent);
            if (type == "spotlight") return RenderSpotlight(it, accent);
            return RenderBox(it, accent);
        }

        static SizeF MeasurePill(string text, Font font, float s)
        {
            using (var tmp = new Bitmap(1, 1))
            using (var g = Graphics.FromImage(tmp))
            {
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                var sz = g.MeasureString(text, font, 520, StringFormat.GenericTypographic);
                return new SizeF(Math.Min(520, sz.Width) + 18 * s, Math.Max(24 * s, sz.Height + 10 * s));
            }
        }

        static void DrawPill(Graphics g, RectangleF r, string text, Font font, Color accent, float s)
        {
            using (var p = Draw.Round(r, 6 * s))
            {
                using (var bg = new SolidBrush(Color.FromArgb(240, 26, 28, 32))) g.FillPath(bg, p);
                using (var pen = new Pen(Color.FromArgb(215, accent), Math.Max(1.2f, 1.5f * s))) g.DrawPath(pen, p);
            }
            using (var tb = new SolidBrush(Color.FromArgb(245, 244, 246, 250)))
            {
                var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, Trimming = StringTrimming.EllipsisCharacter };
                g.DrawString(text, font, tb, r, sf);
            }
        }

        static void DrawStepCircle(Graphics g, float cx, float cy, int step, Color accent, float s)
        {
            float d = 22 * s;
            var r = new RectangleF(cx - d / 2, cy - d / 2, d, d);
            using (var halo = new SolidBrush(Color.FromArgb(75, accent))) g.FillEllipse(halo, r.X - 3 * s, r.Y - 3 * s, d + 6 * s, d + 6 * s);
            using (var fill = new SolidBrush(accent)) g.FillEllipse(fill, r);
            using (var pen = new Pen(Color.FromArgb(230, 255, 255, 255), Math.Max(1.2f, 1.5f * s))) g.DrawEllipse(pen, r);
            using (var f = new Font("Segoe UI", 12 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            using (var tb = new SolidBrush(Color.White))
            {
                var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                g.DrawString(step.ToString(), f, tb, r, sf);
            }
        }

        static LayerForm RenderBox(GuideItem it, Color accent)
        {
            int bw = Math.Max(12, it.W), bh = Math.Max(12, it.H);
            float s = Overlay.ScaleAt(it.X + bw / 2, it.Y + bh / 2);
            int pad = (int)Math.Ceiling(16 * s);
            string label = (it.Label ?? "").Trim();
            int topExtra = 0, extraRight = 0;
            SizeF pillSz = SizeF.Empty;
            using (var font = new Font("Microsoft YaHei UI", 13 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            {
                if (label.Length > 0)
                {
                    pillSz = MeasurePill(label, font, s);
                    topExtra = (int)Math.Ceiling(pillSz.Height + 8 * s);
                    if (pillSz.Width > bw) extraRight = (int)Math.Ceiling(pillSz.Width - bw);
                }
                int winW = bw + pad * 2 + extraRight;
                int winH = bh + pad * 2 + topExtra;
                int winX = it.X - pad;
                int winY = it.Y - pad - topExtra;
                if (winY < 0) winY = it.Y - pad; // 贴顶时把标签画在框内上方或下方
                bool labelAbove = (it.Y - pad - topExtra) >= 0;
                if (!labelAbove && label.Length > 0) winH = bh + pad * 2 + topExtra;

                var bmp = new Bitmap(Math.Max(1, winW), Math.Max(1, winH), PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    float bx = it.X - winX, by = it.Y - winY;
                    var box = new RectangleF(bx, by, bw, bh);
                    // 柔和外发光 + 半透明底色 + 实心亮框
                    using (var gp = Draw.Round(new RectangleF(bx - 3 * s, by - 3 * s, bw + 6 * s, bh + 6 * s), 8 * s))
                    using (var pen = new Pen(Color.FromArgb(65, accent), 6 * s)) g.DrawPath(pen, gp);
                    using (var bp = Draw.Round(box, 6 * s))
                    {
                        using (var fill = new SolidBrush(Color.FromArgb(26, accent))) g.FillPath(fill, bp);
                        using (var pen = new Pen(Color.FromArgb(245, accent), Math.Max(2f, 2.5f * s))) g.DrawPath(pen, bp);
                    }
                    if (label.Length > 0)
                    {
                        float py = labelAbove ? (by - pillSz.Height - 6 * s) : (by + bh + 6 * s);
                        float px = it.Step > 0 ? bx + 16 * s : bx;
                        DrawPill(g, new RectangleF(px, py, pillSz.Width, pillSz.Height), label, font, accent, s);
                    }
                    if (it.Step > 0) DrawStepCircle(g, bx, by, it.Step, accent, s);
                }
                var f = new LayerForm();
                f.SetImage(bmp, new Rectangle(winX, winY, winW, winH));
                return f;
            }
        }

        static LayerForm RenderSpotlight(GuideItem it, Color accent)
        {
            float s = Overlay.ScaleAt(it.X, it.Y);
            int rad = Math.Max(14, (int)Math.Round(it.Radius * s));
            int pad = (int)Math.Ceiling(16 * s);
            string label = (it.Label ?? "").Trim();
            SizeF pillSz = SizeF.Empty;
            using (var font = new Font("Microsoft YaHei UI", 13 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            {
                if (label.Length > 0) pillSz = MeasurePill(label, font, s);
                int halfW = Math.Max(rad + pad, (int)Math.Ceiling(pillSz.Width / 2) + pad);
                int topH = rad + pad;
                int botH = rad + pad + (label.Length > 0 ? (int)Math.Ceiling(pillSz.Height + 10 * s) : 0);
                int winW = halfW * 2, winH = topH + botH;
                int winX = it.X - halfW, winY = it.Y - topH;

                var bmp = new Bitmap(winW, winH, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    float cx = halfW, cy = topH;
                    using (var halo = new Pen(Color.FromArgb(65, accent), 8 * s)) g.DrawEllipse(halo, cx - rad, cy - rad, rad * 2, rad * 2);
                    using (var fill = new SolidBrush(Color.FromArgb(24, accent))) g.FillEllipse(fill, cx - rad, cy - rad, rad * 2, rad * 2);
                    using (var ring = new Pen(Color.FromArgb(245, accent), Math.Max(2.2f, 2.8f * s))) g.DrawEllipse(ring, cx - rad, cy - rad, rad * 2, rad * 2);
                    float dot = 7 * s;
                    using (var db = new SolidBrush(accent)) g.FillEllipse(db, cx - dot / 2, cy - dot / 2, dot, dot);
                    if (label.Length > 0)
                        DrawPill(g, new RectangleF(cx - pillSz.Width / 2, cy + rad + 8 * s, pillSz.Width, pillSz.Height), label, font, accent, s);
                    if (it.Step > 0) DrawStepCircle(g, cx - rad * 0.72f, cy - rad * 0.72f, it.Step, accent, s);
                }
                var f = new LayerForm();
                f.SetImage(bmp, new Rectangle(winX, winY, winW, winH));
                return f;
            }
        }

        static LayerForm RenderArrow(GuideItem it, Color accent)
        {
            float s = Overlay.ScaleAt((it.X + it.X2) / 2, (it.Y + it.Y2) / 2);
            string label = (it.Label ?? "").Trim();
            SizeF pillSz = SizeF.Empty;
            using (var font = new Font("Microsoft YaHei UI", 13 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            {
                if (label.Length > 0) pillSz = MeasurePill(label, font, s);
                int pad = (int)Math.Ceiling(28 * s);
                int minX = Math.Min(it.X, it.X2) - pad;
                int minY = Math.Min(it.Y, it.Y2) - pad;
                int maxX = Math.Max(it.X, it.X2) + pad;
                int maxY = Math.Max(it.Y, it.Y2) + pad;
                if (label.Length > 0)
                {
                    int mx = (it.X + it.X2) / 2, my = (it.Y + it.Y2) / 2;
                    minX = Math.Min(minX, mx - (int)Math.Ceiling(pillSz.Width / 2) - 8);
                    maxX = Math.Max(maxX, mx + (int)Math.Ceiling(pillSz.Width / 2) + 8);
                    minY = Math.Min(minY, my - (int)Math.Ceiling(pillSz.Height / 2) - 8);
                    maxY = Math.Max(maxY, my + (int)Math.Ceiling(pillSz.Height / 2) + 8);
                }
                int winW = Math.Max(16, maxX - minX), winH = Math.Max(16, maxY - minY);
                var bmp = new Bitmap(winW, winH, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    float x1 = it.X - minX, y1 = it.Y - minY, x2 = it.X2 - minX, y2 = it.Y2 - minY;
                    float dx = x2 - x1, dy = y2 - y1;
                    float len = (float)Math.Sqrt(dx * dx + dy * dy);
                    if (len < 2f) len = 2f;
                    float ux = dx / len, uy = dy / len;
                    float headLen = 16 * s, headHalf = 8.5f * s;
                    float sx2 = x2 - ux * (headLen * 0.75f), sy2 = y2 - uy * (headLen * 0.75f);

                    using (var shadow = new Pen(Color.FromArgb(120, 0, 0, 0), 6.5f * s) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        g.DrawLine(shadow, x1, y1, sx2, sy2);
                    using (var line = new Pen(Color.FromArgb(245, accent), 3.6f * s) { StartCap = LineCap.Round, EndCap = LineCap.Round })
                        g.DrawLine(line, x1, y1, sx2, sy2);
                    // 箭头三角形
                    PointF[] tri = {
                        new PointF(x2, y2),
                        new PointF(x2 - ux * headLen - uy * headHalf, y2 - uy * headLen + ux * headHalf),
                        new PointF(x2 - ux * headLen + uy * headHalf, y2 - uy * headLen - ux * headHalf)
                    };
                    using (var fill = new SolidBrush(Color.FromArgb(245, accent))) g.FillPolygon(fill, tri);
                    using (var pen = new Pen(Color.FromArgb(160, 0, 0, 0), 1.2f * s)) g.DrawPolygon(pen, tri);

                    if (label.Length > 0)
                    {
                        float mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
                        DrawPill(g, new RectangleF(mx - pillSz.Width / 2, my - pillSz.Height / 2, pillSz.Width, pillSz.Height), label, font, accent, s);
                    }
                    if (it.Step > 0) DrawStepCircle(g, x1, y1, it.Step, accent, s);
                }
                var f = new LayerForm();
                f.SetImage(bmp, new Rectangle(minX, minY, winW, winH));
                return f;
            }
        }

        static LayerForm RenderBanner(GuideItem it, Color accent)
        {
            Rectangle work = Overlay.PrimaryWorkArea();
            float s = Overlay.ScaleAt(work.Left + work.Width / 2, work.Top + 40);
            string title = (it.Title ?? "").Trim();
            string label = (it.Label ?? "").Trim();
            if (title.Length == 0 && label.Length == 0) return null;
            string hint = "连按 Esc 关闭引导";
            using (var tf = new Font("Microsoft YaHei UI", 13 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            using (var bf = new Font("Microsoft YaHei UI", 13 * s, FontStyle.Regular, GraphicsUnit.Pixel))
            using (var hf = new Font("Microsoft YaHei UI", 11 * s, FontStyle.Regular, GraphicsUnit.Pixel))
            using (var tmp = new Bitmap(1, 1))
            using (var mg = Graphics.FromImage(tmp))
            {
                mg.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                var sf = StringFormat.GenericTypographic;
                float tw = title.Length > 0 ? mg.MeasureString(title, tf, 400, sf).Width : 0;
                float bw = label.Length > 0 ? mg.MeasureString(label, bf, 720, sf).Width : 0;
                float hw = mg.MeasureString(hint, hf, 300, sf).Width;
                float pad = 14 * s, h = 40 * s;
                float inner = 14 * s + 8 * s + 10 * s
                    + (title.Length > 0 ? tw + 10 * s : 0)
                    + (label.Length > 0 ? bw + 12 * s : 0)
                    + 1 * s + 10 * s + hw + 14 * s;
                int W = (int)Math.Ceiling(inner + pad * 2), H = (int)Math.Ceiling(h + pad * 2);
                var bmp = new Bitmap(W, H, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    var box = new RectangleF(pad, pad, inner, h);
                    for (int i = 5; i >= 1; i--)
                    {
                        var r = new RectangleF(box.X - i * 1.5f * s, box.Y - i * 1.1f * s + 3 * s, box.Width + i * 3f * s, box.Height + i * 2.2f * s);
                        using (var p = Draw.Round(r, 8 * s + i * s))
                        using (var sb = new SolidBrush(Color.FromArgb(11, 0, 0, 0))) g.FillPath(sb, p);
                    }
                    using (var p = Draw.Round(box, 8 * s))
                    {
                        using (var bg = new SolidBrush(Color.FromArgb(244, 30, 32, 36))) g.FillPath(bg, p);
                        using (var pen = new Pen(Color.FromArgb(200, accent), Math.Max(1.4f, 1.8f * s))) g.DrawPath(pen, p);
                    }
                    float cy = box.Y + h / 2, x = box.X + 14 * s;
                    float d = 9 * s;
                    using (var db = new SolidBrush(accent)) g.FillEllipse(db, x, cy - d / 2, d, d);
                    x += d + 10 * s;
                    if (title.Length > 0)
                    {
                        using (var tb = new SolidBrush(accent))
                            g.DrawString(title, tf, tb, x, cy - tf.GetHeight(g) / 2, sf);
                        x += tw + 10 * s;
                    }
                    if (label.Length > 0)
                    {
                        using (var tb = new SolidBrush(Color.FromArgb(242, 242, 245)))
                            g.DrawString(label, bf, tb, x, cy - bf.GetHeight(g) / 2, sf);
                        x += bw + 12 * s;
                    }
                    using (var sep = new SolidBrush(Overlay.Line)) g.FillRectangle(sep, x, cy - 8 * s, Math.Max(1f, s), 16 * s);
                    x += 10 * s;
                    using (var hb = new SolidBrush(Overlay.FgDim))
                        g.DrawString(hint, hf, hb, x, cy - hf.GetHeight(g) / 2, sf);
                }
                int bx = work.Left + (work.Width - W) / 2;
                bool bottom = string.Equals(it.Position, "bottom", StringComparison.OrdinalIgnoreCase);
                int by = bottom ? (work.Bottom - H - (int)(48 * s)) : (work.Top + (int)(12 * s));
                var f = new LayerForm();
                f.SetImage(bmp, new Rectangle(bx, by, W, H));
                return f;
            }
        }
    }

    // 点击处：30px 细圆圈（带白描边的实心点），约 0.45 秒淡出。
    internal static class ClickMark
    {
        public static void Show(int x, int y, float s)
        {
            int d = Math.Max(24, (int)Math.Round(38 * s));
            var bmp = new Bitmap(d, d, PixelFormat.Format32bppPArgb);
            using (var g = Draw.G(bmp))
            {
                float ring = 30 * s, pw = Math.Max(1.5f, 2 * s);
                float o = (d - ring) / 2;
                using (var halo = new Pen(Color.FromArgb(40, Overlay.AccentLight), pw * 3)) g.DrawEllipse(halo, o, o, ring, ring);
                using (var pen = new Pen(Color.FromArgb(200, Overlay.AccentLight), pw)) g.DrawEllipse(pen, o, o, ring, ring);
                float c = 8 * s, w = Math.Max(1.5f, 2 * s);
                using (var wb = new SolidBrush(Color.FromArgb(220, 255, 255, 255))) g.FillEllipse(wb, (d - c) / 2 - w, (d - c) / 2 - w, c + 2 * w, c + 2 * w);
                using (var b = new SolidBrush(Overlay.AccentLight)) g.FillEllipse(b, (d - c) / 2, (d - c) / 2, c, c);
            }
            var f = new LayerForm();
            f.SetImage(bmp, new Rectangle(x - d / 2, y - d / 2, d, d));
            f.ShowNoActivate();
            int step = 0;
            var t = new System.Windows.Forms.Timer { Interval = 30 };
            t.Tick += delegate
            {
                step++;
                if (step > 15) { t.Stop(); t.Dispose(); f.HideNow(); f.Close(); f.Dispose(); return; }
                if (step > 5) f.SetAlpha((byte)Math.Max(0, 255 - (step - 5) * 26));
            };
            t.Start();
        }
    }
}

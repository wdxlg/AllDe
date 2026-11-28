// hark-winctl: AI 控制电脑时的界面（VS Code 深色简洁风格，hark-winctl-ui3；ui4：等待时边框变黄、进度条是倒计时）
// 三样东西：屏幕四周带轻微外发光的蓝色细边、任务栏上方居中的状态条、点击处的小圆圈。
// 状态条：操作中「● AI 正在操作电脑 | Ctrl Shift Alt Backspace 停止」
//         你在用键鼠时「● 等你停手后继续 ▬▬」；暂停时「● AI 控制已暂停 | Ctrl Shift Alt Backspace 恢复」。
// AI 停手 3 秒后状态条和边框淡出。
// 全部是逐像素透明的分层窗口（UpdateLayeredWindow）：边缘抗锯齿、发光柔和；
// WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_LAYERED，不抢焦点、不拦截鼠标，
// 并尽量用 WDA_EXCLUDEFROMCAPTURE 排除在截图之外（see_now / OCR 看不到它们）。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace OpenCode.WinCtl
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

    // 逐像素透明的覆盖窗口：不抢焦点、鼠标穿透、置顶。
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
            if (m.Msg == 0x84) { m.Result = new IntPtr(-1); return; } // WM_NCHITTEST → HTTRANSPARENT
            if (m.Msg == 0x21) { m.Result = new IntPtr(3); return; }  // WM_MOUSEACTIVATE → MA_NOACTIVATE
            base.WndProc(ref m);
        }
        protected override void OnPaint(PaintEventArgs e) { }
        protected override void OnPaintBackground(PaintEventArgs e) { }

        // 设置画面（32bpp 预乘 alpha）和屏幕位置。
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
    }

    internal static class Draw
    {
        public static GraphicsPath Round(RectangleF r, float rad)
        {
            var p = new GraphicsPath();
            float d = rad * 2;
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

    // 状态条：任务栏上方居中。
    internal static class Badge
    {
        public enum Kind { Acting, Waiting, Paused, Resumed }

        public static Bitmap Render(Kind kind, float s, int tick, double frac, out Size size)
        {
            string label; Color dot; bool keys; string keyTail = null;
            switch (kind)
            {
                case Kind.Waiting: label = "等你停手后继续"; dot = Overlay.Amber; keys = false; break;
                case Kind.Paused: label = "AI 控制已暂停"; dot = Overlay.Paused; keys = true; keyTail = "恢复"; break;
                case Kind.Resumed: label = "AI 控制已恢复"; dot = Overlay.AccentLight; keys = true; keyTail = "停止"; break;
                default: label = "AI 正在操作电脑"; dot = Overlay.AccentLight; keys = true; keyTail = "停止"; break;
            }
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
                string[] k = { "Ctrl", "Shift", "Alt", "Backspace" };
                var kw = new float[k.Length];
                float keysW = 0;
                if (keys)
                {
                    for (int i = 0; i < k.Length; i++) { kw[i] = mg.MeasureString(k[i], kfont, 2000, sf).Width + S(10); keysW += kw[i] + (i > 0 ? S(3) : 0); }
                    keysW += S(6) + mg.MeasureString(keyTail, font, 2000, sf).Width * 0.92f;
                }
                float pad = S(14);       // 阴影留白
                float h = S(34);
                string secs = (Math.Ceiling(frac * Guard.IdleMs / 100.0) / 10.0).ToString("0.0") + " 秒";
                float secsW = keys ? 0 : mg.MeasureString("0.0 秒", kfont, 2000, sf).Width;
                float inner = S(12) + S(8) + S(10) + labelW + (keys ? S(10) + S(1) + S(10) + keysW + S(10) : S(10) + S(64) + S(8) + secsW + S(12));
                int W = (int)Math.Ceiling(inner + pad * 2), H = (int)Math.Ceiling(h + pad * 2);
                size = new Size(W, H);
                var bmp = new Bitmap(W, H, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    var box = new RectangleF(pad, pad, inner, h);
                    // 阴影：几层逐渐变淡的圆角矩形
                    for (int i = 6; i >= 1; i--)
                    {
                        var r = new RectangleF(box.X - i * S(1.6f), box.Y - i * S(1.2f) + S(4), box.Width + i * S(3.2f), box.Height + i * S(2.4f));
                        using (var p = Draw.Round(r, S(6) + i * S(1.5f)))
                        using (var b = new SolidBrush(Color.FromArgb(10, 0, 0, 0))) g.FillPath(b, p);
                    }
                    using (var p = Draw.Round(box, S(6)))
                    {
                        using (var b = new SolidBrush(Color.FromArgb(242, Overlay.Bg))) g.FillPath(b, p);
                        using (var pen = new Pen(Color.FromArgb(18, 255, 255, 255), Math.Max(1f, S(1)))) g.DrawPath(pen, p);
                    }
                    float cy = box.Y + h / 2;
                    float x = box.X + S(12);
                    // 圆点 + 光晕（操作中时光晕轻微呼吸）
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
                    else
                    {
                        // 等待：倒计时条，满 = 刚动过键鼠，空 = 静止够 3 秒，AI 恢复操作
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
        public static readonly Color Amber = ColorTranslator.FromHtml("#cca700");
        public static readonly Color Fg = ColorTranslator.FromHtml("#cccccc");
        public static readonly Color FgDim = ColorTranslator.FromHtml("#9d9d9d");
        public static readonly Color Paused = ColorTranslator.FromHtml("#858585");
        const int LingerMs = 3000;     // AI 停手后多久淡出
        const int FadeMs = 600;

        static Thread ui;
        static Control invoker;
        static LayerForm badge;
        static Badge.Kind? badgeKind;
        static readonly List<LayerForm> edges = new List<LayerForm>();
        static string edgeKey = "";
        static System.Windows.Forms.Timer linger;
        static int active;          // 正在进行的 AI 操作数
        static bool waiting;        // 正在等用户停止操作
        static long noticeUntil;    // 开关提示显示到何时
        static int tick;
        public static int TestRemainMs = -1; // 自检用：假装用户还要多久才算静止
        static Color edgeColor = Color.Empty;
        static bool started;
        public static bool ExcludeFromCapture = true;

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

        public static void Stop()
        {
            if (!started) return;
            Post(delegate { Application.ExitThread(); });
        }

        static void Post(MethodInvoker fn)
        {
            if (!started || invoker == null) return;
            try { invoker.BeginInvoke(fn); } catch { }
        }

        // ---- 对外接口（任意线程） ----
        public static void Begin() { Interlocked.Increment(ref active); Post(Refresh); }
        public static void End()
        {
            Interlocked.Decrement(ref active);
            lastEnd = Guard.Now;
            Post(Refresh);
        }
        static long lastEnd;
        public static void SetWaiting(bool on) { waiting = on; Post(Refresh); }
        public static void ShowToggle(bool enabled)
        {
            noticeUntil = Guard.Now + (enabled ? 1500 : 3000);
            Post(Refresh);
        }
        public static void Flash(int x, int y)
        {
            Post(delegate
            {
                try { ClickMark.Show(x, y, ScaleAt(x, y)); } catch { }
            });
        }

        // ---- 界面线程 ----
        static void Refresh()
        {
            try
            {
                bool on = Guard.Enabled;
                long now = Guard.Now;
                bool busy = active > 0;
                long sinceEnd = busy ? 0 : now - lastEnd;
                bool acting = busy || sinceEnd < LingerMs;
                bool notice = now < noticeUntil;
                double fade = busy || notice ? 1.0 : Math.Max(0, Math.Min(1.0, (LingerMs - sinceEnd) / (double)FadeMs));

                bool showBadge = (acting && (on || notice)) || notice;
                bool showBorder = on && acting;

                if (showBorder) ShowEdges((byte)(255 * fade), waiting ? Amber : AccentLight); else HideEdges();
                if (showBadge)
                {
                    Badge.Kind kind;
                    if (!on) kind = Badge.Kind.Paused;
                    else if (waiting) kind = Badge.Kind.Waiting;
                    else if (notice && !acting) kind = Badge.Kind.Resumed;
                    else kind = Badge.Kind.Acting;
                    bool animate = kind == Badge.Kind.Waiting || kind == Badge.Kind.Acting;
                    if (badgeKind != kind || animate || !badge.IsShown)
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
                        var bmp = Badge.Render(kind, s, tick, frac, out sz);
                        var at = new Rectangle(work.Left + (work.Width - sz.Width) / 2, work.Bottom - sz.Height - (int)(2 * s), sz.Width, sz.Height);
                        badge.SetImage(bmp, at);
                        badgeKind = kind;
                        if (!badge.IsShown) badge.ShowNoActivate();
                    }
                    badge.SetAlpha((byte)(255 * (notice ? 1.0 : fade)));
                }
                else if (badge.IsShown) { badge.HideNow(); badgeKind = null; }

                // 任务栏等置顶窗口会盖住我们：每秒重新置顶一次
                if ((showBadge || showBorder) && tick % 12 == 0)
                {
                    if (badge.IsShown) badge.KeepOnTop();
                    foreach (var f in edges) if (f.IsShown) f.KeepOnTop();
                }

                if (showBadge || showBorder) { if (!linger.Enabled) linger.Start(); }
                else linger.Stop();
            }
            catch (Exception e) { Program.Log("界面刷新失败：" + e.Message); }
        }

        static Rectangle PrimaryWorkArea()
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

        // ---- 屏幕四周的发光细边：每块屏幕上下左右四条，逐像素 alpha 渐变 ----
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
                    int g = Math.Max(10, (int)Math.Round(16 * s));      // 发光宽度
                    int line = Math.Max(2, (int)Math.Round(2 * s));     // 实线宽度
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

        // side：0 上、1 下、2 左、3 右。贴屏幕边的 line 像素是实线，往里 g 像素内按指数衰减发光。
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
                // 上下两条的四角补上左右方向的发光，转角不断开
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

    // 点击处：30px 细圆圈（带白描边的实心点），约 0.5 秒淡出。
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
                if (step > 17) { t.Stop(); t.Dispose(); f.HideNow(); f.Close(); f.Dispose(); return; }
                if (step > 6) f.SetAlpha((byte)Math.Max(0, 255 - (step - 6) * 23));
            };
            t.Start();
        }
    }
}

// hark-winctl v2.1 (Skydive Visual Stage): 参考 AllDe visible_browser 的桌面可视化操控动效层
// - #328bf2 矢量 AI 光标平滑滑行（cubic-out 插值）+ 点击按压回弹 + 扩散水波纹
// - 目标控件圆角高亮框（#328bf2 描边 + 淡蓝底色 + 输入时底部扫描光条 + 脉冲）
// - 滚动方向动态徽标（↑ / ↓ / ← / →）
// - #20252df5 暗色圆角胶囊实时动作说明（自动避让屏幕边缘，无遮挡穿透、不抢焦点、不进截图）
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Windows.Forms;

namespace AllDe.WinCtl
{
    internal static class ActionStage
    {
        public static readonly Color StageBlue = Color.FromArgb(50, 139, 242);      // #328bf2
        public static readonly Color StageBlueGlow = Color.FromArgb(96, 168, 255);
        public static readonly Color PillBg = Color.FromArgb(245, 32, 37, 45);     // #20252df5

        static LayerForm boxForm;
        static LayerForm cursorForm;
        static System.Windows.Forms.Timer animTimer;

        static bool hasPos;
        static float curX, curY;
        static float startX, startY;
        static float targetX, targetY;
        static long moveStartAt;
        static int moveDurMs = 190;

        static bool hasBox;
        static bool drawBoxOutline;
        static Rectangle boxRect;
        static string boxMode = ""; // click | type | scroll | uia | move
        static string scrollDir = "";
        static string caption = "";

        static long clickAt = -10000;
        static int clickX, clickY;
        static long activeUntil;
        static int frameTick;

        public static void EnsureInit()
        {
            if (animTimer != null) return;
            boxForm = new LayerForm();
            cursorForm = new LayerForm();
            animTimer = new System.Windows.Forms.Timer();
            animTimer.Interval = 30; // ~33fps 轻量动画
            animTimer.Tick += delegate { OnTick(); };
        }

        public static void DisposeAll()
        {
            try
            {
                if (animTimer != null) { animTimer.Stop(); animTimer.Dispose(); animTimer = null; }
                if (boxForm != null) { boxForm.HideNow(); boxForm.Close(); boxForm.Dispose(); boxForm = null; }
                if (cursorForm != null) { cursorForm.HideNow(); cursorForm.Close(); cursorForm.Dispose(); cursorForm = null; }
            }
            catch { }
        }

        public static void Clear()
        {
            Overlay.PostUi(delegate
            {
                activeUntil = 0;
                hasBox = false;
                caption = "";
                if (boxForm != null && boxForm.IsShown) boxForm.HideNow();
                if (cursorForm != null && cursorForm.IsShown) cursorForm.HideNow();
                if (animTimer != null) animTimer.Stop();
            });
        }

        // 触发一次可视化动作展示（任意线程安全）
        public static void ShowAction(string mode, int tx, int ty, Rectangle? targetBounds, string label, string extra)
        {
            Overlay.PostUi(delegate
            {
                try
                {
                    EnsureInit();
                    long now = Guard.Now;
                    if (!hasPos || now > activeUntil + 2500)
                    {
                        N.POINT p;
                        if (N.GetCursorPos(out p)) { curX = p.X; curY = p.Y; }
                        else { curX = tx; curY = ty; }
                        hasPos = true;
                    }
                    startX = curX;
                    startY = curY;
                    targetX = tx;
                    targetY = ty;
                    float dist = (float)Math.Sqrt((tx - startX) * (tx - startX) + (ty - startY) * (ty - startY));
                    moveDurMs = dist < 8f ? 1 : Math.Min(240, Math.Max(90, (int)(dist * 0.22f)));
                    moveStartAt = now;

                    boxMode = mode ?? "click";
                    scrollDir = extra ?? "";
                    caption = label ?? "";

                    if (targetBounds.HasValue && targetBounds.Value.Width >= 6 && targetBounds.Value.Height >= 6)
                    {
                        hasBox = true;
                        drawBoxOutline = true;
                        boxRect = targetBounds.Value;
                    }
                    else if (mode == "type" || mode == "uia")
                    {
                        hasBox = true;
                        drawBoxOutline = true;
                        boxRect = new Rectangle(tx - 64, ty - 18, 128, 36);
                    }
                    else if (mode == "scroll")
                    {
                        hasBox = true;
                        drawBoxOutline = false;
                        boxRect = new Rectangle(tx - 48, ty - 48, 96, 96);
                    }
                    else
                    {
                        // 纯坐标点击：只显示多层扩散水波纹，不画生硬方框
                        hasBox = true;
                        drawBoxOutline = false;
                        boxRect = new Rectangle(tx - 56, ty - 56, 112, 112);
                    }

                    if (mode == "click" || mode == "double_click" || mode == "right_click")
                    {
                        clickAt = now;
                        clickX = tx;
                        clickY = ty;
                    }

                    activeUntil = now + (mode == "type" ? 1900 : 1550);
                    if (!animTimer.Enabled) animTimer.Start();
                    OnTick();
                }
                catch (Exception ex) { Program.Log("ActionStage 异常：" + ex.Message); }
            });
        }

        static void OnTick()
        {
            long now = Guard.Now;
            frameTick++;
            if (now >= activeUntil + 380)
            {
                if (boxForm != null && boxForm.IsShown) boxForm.HideNow();
                if (cursorForm != null && cursorForm.IsShown) cursorForm.HideNow();
                animTimer.Stop();
                return;
            }

            // 末尾 380ms 线性淡出
            double fade = now <= activeUntil ? 1.0 : Math.Max(0.0, 1.0 - (now - activeUntil) / 380.0);
            byte alpha = (byte)Math.Max(0, Math.Min(255, (int)Math.Round(255 * fade)));

            // 光标 cubic-out 插值
            double mt = moveDurMs <= 1 ? 1.0 : Math.Min(1.0, Math.Max(0.0, (now - moveStartAt) / (double)moveDurMs));
            double ease = 1.0 - Math.Pow(1.0 - mt, 3.0);
            curX = (float)(startX + (targetX - startX) * ease);
            curY = (float)(startY + (targetY - startY) * ease);

            RenderBoxLayer(now, alpha);
            RenderCursorLayer(now, alpha);
        }

        static void RenderBoxLayer(long now, byte alpha)
        {
            if (!hasBox || boxForm == null)
            {
                if (boxForm != null && boxForm.IsShown) boxForm.HideNow();
                return;
            }
            int cx = boxRect.Left + boxRect.Width / 2;
            int cy = boxRect.Top + boxRect.Height / 2;
            float s = Overlay.ScaleAt(cx, cy);
            int pad = (int)Math.Ceiling(32 * s);
            int bw = Math.Max(16, Math.Min(1800, boxRect.Width));
            int bh = Math.Max(16, Math.Min(1200, boxRect.Height));
            int winX = boxRect.X - pad;
            int winY = boxRect.Y - pad;
            int winW = bw + pad * 2;
            int winH = bh + pad * 2;

            var bmp = new Bitmap(winW, winH, PixelFormat.Format32bppPArgb);
            using (var g = Draw.G(bmp))
            {
                var r = new RectangleF(pad, pad, bw, bh);
                float rad = Math.Min(7 * s, Math.Min(bw, bh) * 0.3f);

                if (drawBoxOutline)
                {
                    int pulseA = (int)(36 + 22 * Math.Sin(frameTick * 0.32));
                    using (var gp = Draw.Round(new RectangleF(r.X - 2.5f * s, r.Y - 2.5f * s, r.Width + 5 * s, r.Height + 5 * s), rad + 2 * s))
                    using (var glowPen = new Pen(Color.FromArgb(pulseA, StageBlueGlow), 4 * s))
                        g.DrawPath(glowPen, gp);

                    using (var bp = Draw.Round(r, rad))
                    {
                        using (var fill = new SolidBrush(Color.FromArgb(22, StageBlue)))
                            g.FillPath(fill, bp);
                        using (var border = new Pen(Color.FromArgb(230, StageBlue), Math.Max(1.6f, 1.9f * s)))
                            g.DrawPath(border, bp);
                    }
                }

                // 输入/扫描态：底部往返流动扫描光条（与 visible_browser 一致）
                if (drawBoxOutline && (boxMode == "type" || boxMode == "uia"))
                {
                    float barW = Math.Max(18 * s, r.Width * 0.38f);
                    double phase = ((now % 900) / 900.0);
                    float bx = (float)(r.X + (r.Width - barW) * (0.5 - 0.5 * Math.Cos(phase * Math.PI * 2)));
                    var barRect = new RectangleF(bx, r.Bottom - 3 * s, barW, 2.6f * s);
                    using (var barBrush = new LinearGradientBrush(
                        new PointF(barRect.Left - 1, barRect.Top),
                        new PointF(barRect.Right + 1, barRect.Top),
                        Color.FromArgb(20, StageBlueGlow),
                        Color.FromArgb(245, StageBlueGlow)))
                    {
                        var cb = new ColorBlend(3);
                        cb.Colors = new[] { Color.FromArgb(0, StageBlueGlow), Color.FromArgb(250, 130, 195, 255), Color.FromArgb(0, StageBlueGlow) };
                        cb.Positions = new[] { 0f, 0.5f, 1f };
                        barBrush.InterpolationColors = cb;
                        g.FillRectangle(barBrush, barRect);
                    }
                }

                // 点击三层同心扩散水波纹（680ms 丝滑消散）
                long sinceClick = now - clickAt;
                if (sinceClick >= 0 && sinceClick <= 680)
                {
                    for (int ring = 0; ring < 3; ring++)
                    {
                        long ringAge = sinceClick - ring * 110;
                        if (ringAge < 0 || ringAge > 520) continue;
                        double ct = ringAge / 520.0;
                        double ease = 1.0 - Math.Pow(1.0 - ct, 2.3);
                        float ripR = (float)((5.0 + 36.0 * ease) * s);
                        int ripA = (int)Math.Max(0, Math.Min(220, Math.Round(220 * Math.Pow(1.0 - ct, 1.55) * (ring == 0 ? 1.0 : ring == 1 ? 0.78 : 0.55))));
                        if (ripA <= 4) continue;
                        float rx = (clickX - winX) - ripR;
                        float ry = (clickY - winY) - ripR;
                        using (var rpen = new Pen(Color.FromArgb(ripA, ring == 0 ? StageBlue : StageBlueGlow), Math.Max(1.0f, (float)((2.2 - 1.2 * ct) * s))))
                            g.DrawEllipse(rpen, rx, ry, ripR * 2, ripR * 2);
                    }
                    if (sinceClick < 220)
                    {
                        double kt = sinceClick / 220.0;
                        float dotR = (float)((4.2 - 2.0 * kt) * s);
                        using (var db = new SolidBrush(Color.FromArgb((int)(210 * (1.0 - kt)), Color.White)))
                            g.FillEllipse(db, (clickX - winX) - dotR, (clickY - winY) - dotR, dotR * 2, dotR * 2);
                    }
                }

                // 滚动态动态方向指示器
                if (boxMode == "scroll")
                {
                    string arrow = scrollDir == "up" ? "↑" : scrollDir == "left" ? "←" : scrollDir == "right" ? "→" : "↓";
                    float dy = (float)(Math.Sin(frameTick * 0.45) * 4.0 * s);
                    float badgeR = 14 * s;
                    var badgeBox = new RectangleF(r.X + r.Width / 2 - badgeR, r.Y + r.Height / 2 - badgeR + dy, badgeR * 2, badgeR * 2);
                    using (var bg = new SolidBrush(Color.FromArgb(230, 26, 31, 40))) g.FillEllipse(bg, badgeBox);
                    using (var pen = new Pen(Color.FromArgb(235, StageBlue), 1.8f * s)) g.DrawEllipse(pen, badgeBox);
                    using (var f = new Font("Segoe UI Symbol", 14 * s, FontStyle.Bold, GraphicsUnit.Pixel))
                    using (var tb = new SolidBrush(Color.White))
                    {
                        var sf = new StringFormat(StringFormat.GenericTypographic) { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center };
                        g.DrawString(arrow, f, tb, badgeBox, sf);
                    }
                }
            }

            boxForm.SetImage(bmp, new Rectangle(winX, winY, winW, winH));
            boxForm.SetAlpha(alpha);
            if (!boxForm.IsShown) boxForm.ShowNoActivate();
        }

        static void RenderCursorLayer(long now, byte alpha)
        {
            if (cursorForm == null) return;
            int ix = (int)Math.Round(curX);
            int iy = (int)Math.Round(curY);
            float s = Overlay.ScaleAt(ix, iy);

            string text = (caption ?? "").Trim();
            if (text.Length > 34) text = text.Substring(0, 33) + "…";

            using (var font = new Font("Microsoft YaHei UI", 12 * s, FontStyle.Bold, GraphicsUnit.Pixel))
            {
                SizeF textSz = SizeF.Empty;
                float pillW = 0, pillH = 0;
                if (text.Length > 0)
                {
                    using (var tmp = new Bitmap(1, 1))
                    using (var mg = Graphics.FromImage(tmp))
                    {
                        mg.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                        textSz = mg.MeasureString(text, font, 420, StringFormat.GenericTypographic);
                        pillW = textSz.Width + 24 * s;
                        pillH = Math.Max(25 * s, textSz.Height + 9 * s);
                    }
                }

                // 决定胶囊放在光标右下方还是左上方（防止出屏）
                var sc = Screen.FromPoint(new Point(ix, iy));
                Rectangle bounds = sc != null ? sc.WorkingArea : new Rectangle(0, 0, 1920, 1040);
                bool placeLeft = (ix + 22 * s + pillW > bounds.Right - 8);
                bool placeAbove = (iy + 24 * s + pillH > bounds.Bottom - 8);

                int padLeft = placeLeft ? (int)Math.Ceiling(pillW + 18 * s) : (int)Math.Ceiling(16 * s);
                int padRight = placeLeft ? (int)Math.Ceiling(34 * s) : (int)Math.Ceiling(26 * s + pillW + 12 * s);
                int padTop = placeAbove ? (int)Math.Ceiling(pillH + 18 * s) : (int)Math.Ceiling(14 * s);
                int padBottom = placeAbove ? (int)Math.Ceiling(34 * s) : (int)Math.Ceiling(28 * s + pillH + 12 * s);

                int winW = Math.Max(48, padLeft + padRight);
                int winH = Math.Max(48, padTop + padBottom);
                int winX = ix - padLeft;
                int winY = iy - padTop;

                var bmp = new Bitmap(winW, winH, PixelFormat.Format32bppPArgb);
                using (var g = Draw.G(bmp))
                {
                    float ox = padLeft;
                    float oy = padTop;

                    // 点击瞬间按压缩放回弹
                    long sinceClick = now - clickAt;
                    float cScale = s;
                    if (sinceClick >= 0 && sinceClick < 180)
                    {
                        double k = Math.Sin((sinceClick / 180.0) * Math.PI);
                        cScale = (float)(s * (1.0 - 0.18 * k));
                    }

                    // 绘制 #328bf2 矢量箭头指针（同 visible_browser SVG 路径比例）
                    PointF[] arrowPts = new[]
                    {
                        new PointF(ox, oy),
                        new PointF(ox, oy + 19.5f * cScale),
                        new PointF(ox + 5.2f * cScale, oy + 14.8f * cScale),
                        new PointF(ox + 8.8f * cScale, oy + 22.0f * cScale),
                        new PointF(ox + 11.8f * cScale, oy + 20.6f * cScale),
                        new PointF(ox + 8.2f * cScale, oy + 13.4f * cScale),
                        new PointF(ox + 14.8f * cScale, oy + 13.4f * cScale)
                    };
                    PointF[] shadowPts = new PointF[arrowPts.Length];
                    for (int i = 0; i < arrowPts.Length; i++)
                        shadowPts[i] = new PointF(arrowPts[i].X + 1.2f * s, arrowPts[i].Y + 2.0f * s);

                    using (var sb = new SolidBrush(Color.FromArgb(95, 0, 0, 0)))
                        g.FillPolygon(sb, shadowPts);
                    using (var fb = new SolidBrush(StageBlue))
                        g.FillPolygon(fb, arrowPts);
                    using (var wp = new Pen(Color.White, Math.Max(1.3f, 1.6f * s)) { LineJoin = LineJoin.Round })
                        g.DrawPolygon(wp, arrowPts);

                    // 绘制 #20252df5 暗色圆角胶囊说明（带蓝色小呼吸点）
                    if (text.Length > 0)
                    {
                        float px = placeLeft ? (ox - pillW - 6 * s) : (ox + 17 * s);
                        float py = placeAbove ? (oy - pillH - 6 * s) : (oy + 19 * s);
                        var pr = new RectangleF(px, py, pillW, pillH);

                        for (int i = 3; i >= 1; i--)
                        {
                            var sr = new RectangleF(pr.X - i * 1.2f * s, pr.Y - i * 0.8f * s + 2 * s, pr.Width + i * 2.4f * s, pr.Height + i * 1.6f * s);
                            using (var sp = Draw.Round(sr, pillH / 2 + i * s))
                            using (var sh = new SolidBrush(Color.FromArgb(16, 0, 0, 0)))
                                g.FillPath(sh, sp);
                        }

                        using (var pp = Draw.Round(pr, pillH / 2))
                        {
                            using (var pbg = new SolidBrush(PillBg)) g.FillPath(pbg, pp);
                            using (var pbd = new Pen(Color.FromArgb(115, StageBlueGlow), Math.Max(1f, 1.1f * s))) g.DrawPath(pbd, pp);
                        }

                        float dotD = 6 * s;
                        float dotX = pr.X + 9 * s;
                        float dotY = pr.Y + (pr.Height - dotD) / 2;
                        using (var db = new SolidBrush(StageBlueGlow))
                            g.FillEllipse(db, dotX, dotY, dotD, dotD);

                        var tr = new RectangleF(dotX + dotD + 5 * s, pr.Y + 0.5f * s, pr.Width - (dotD + 18 * s), pr.Height);
                        using (var tb = new SolidBrush(Color.FromArgb(248, 244, 247, 252)))
                        {
                            var sf = new StringFormat(StringFormat.GenericTypographic)
                            {
                                Alignment = StringAlignment.Near,
                                LineAlignment = StringAlignment.Center,
                                Trimming = StringTrimming.EllipsisCharacter
                            };
                            g.DrawString(text, font, tb, tr, sf);
                        }
                    }
                }

                cursorForm.SetImage(bmp, new Rectangle(winX, winY, winW, winH));
                cursorForm.SetAlpha(alpha);
                if (!cursorForm.IsShown) cursorForm.ShowNoActivate();
            }
        }
    }
}

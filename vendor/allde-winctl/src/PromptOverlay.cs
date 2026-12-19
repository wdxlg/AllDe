// hark-winctl v2.1 (Skydive Dual-Surface Prompt): 屏幕目标位置交互确认 / 反问浮窗（与悬浮球左键面板实时双向同步）
// - 支持 AI 按风险等级或歧义在目标控件 / 坐标旁直接弹出交互选择卡（WS_EX_NOACTIVATE 点击不抢原窗口输入焦点）
// - 同时通过 stdout 事件（prompt_open / prompt_closed）镜像到 AllDe 悬浮球对话面板：任一端点击或语音回答，另一端瞬间同步收起！
using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Text;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using A = System.Collections.Generic.Dictionary<string, object>;

namespace AllDe.WinCtl
{
    internal class PromptOption
    {
        public string Id;
        public string Label;
        public string Style; // primary | danger | secondary
    }

    internal class PromptSession
    {
        public string Id;
        public string Kind;   // confirm | ask
        public string Risk;   // low | medium | high
        public string Title;
        public string Message;
        public string TargetLabel;
        public int AnchorX, AnchorY;
        public Rectangle? TargetRect;
        public List<PromptOption> Options = new List<PromptOption>();
        public ManualResetEvent Done = new ManualResetEvent(false);
        public bool Resolved;
        public bool Cancelled;
        public string SelectedId;
        public string SelectedLabel;
        public string CustomText;
        public string Source; // screen | panel | voice | timeout | esc
        public PromptCardForm Form;
        public LayerForm TargetBox;
        public long CreatedAt;
        public int TimeoutSec;

        public A ToMeta()
        {
            var d = new A();
            d["id"] = Id;
            d["kind"] = Kind;
            d["risk"] = Risk;
            d["title"] = Title;
            d["message"] = Message;
            d["target_label"] = TargetLabel ?? "";
            d["anchor"] = new[] { AnchorX, AnchorY };
            d["created_at"] = CreatedAt;
            d["timeout_sec"] = TimeoutSec;
            var opts = new List<object>();
            for (int i = 0; i < Options.Count; i++)
            {
                var o = new A();
                o["id"] = Options[i].Id;
                o["label"] = Options[i].Label;
                o["style"] = Options[i].Style;
                opts.Add(o);
            }
            d["options"] = opts;
            return d;
        }
    }

    internal class PromptCardForm : Form
    {
        [DllImport("gdi32.dll")] static extern IntPtr CreateRoundRectRgn(int x1, int y1, int x2, int y2, int cx, int cy);
        [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool bRedraw);

        readonly PromptSession session;
        readonly float scale;
        readonly Color accent;
        readonly List<RectangleF> btnRects = new List<RectangleF>();
        RectangleF closeRect;
        int hoverIdx = -1;
        bool hoverClose;
        Font badgeFont, titleFont, msgFont, btnFont;

        public PromptCardForm(PromptSession s, float dpiScale, Color accentColor)
        {
            session = s;
            scale = dpiScale;
            accent = accentColor;

            FormBorderStyle = FormBorderStyle.None;
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            AutoScaleMode = AutoScaleMode.None;
            DoubleBuffered = true;
            BackColor = Color.FromArgb(31, 34, 40);

            badgeFont = new Font("Microsoft YaHei UI", 11f * scale, FontStyle.Bold, GraphicsUnit.Pixel);
            titleFont = new Font("Microsoft YaHei UI", 13.5f * scale, FontStyle.Bold, GraphicsUnit.Pixel);
            msgFont = new Font("Microsoft YaHei UI", 12f * scale, FontStyle.Regular, GraphicsUnit.Pixel);
            btnFont = new Font("Microsoft YaHei UI", 12f * scale, FontStyle.Bold, GraphicsUnit.Pixel);

            ComputeLayout();
        }

        protected override bool ShowWithoutActivation { get { return true; } }

        protected override CreateParams CreateParams
        {
            get
            {
                var cp = base.CreateParams;
                // WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST
                cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008;
                return cp;
            }
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            if (Overlay.ExcludeFromCapture)
            {
                try { N.SetWindowDisplayAffinity(Handle, 0x11); } catch { }
            }
            ApplyRoundRegion();
        }

        void ApplyRoundRegion()
        {
            try
            {
                int r = Math.Max(8, (int)Math.Round(12 * scale));
                IntPtr hrgn = CreateRoundRectRgn(0, 0, Width + 1, Height + 1, r * 2, r * 2);
                if (hrgn != IntPtr.Zero) SetWindowRgn(Handle, hrgn, true);
            }
            catch { }
        }

        protected override void WndProc(ref Message m)
        {
            // WM_MOUSEACTIVATE -> MA_NOACTIVATE (点击按钮但绝不抢走原应用焦点)
            if (m.Msg == 0x0021)
            {
                m.Result = new IntPtr(3);
                return;
            }
            base.WndProc(ref m);
        }

        void ComputeLayout()
        {
            float pad = 14f * scale;
            float maxW = 340f * scale;
            float minW = 248f * scale;

            using (var tmp = new Bitmap(1, 1))
            using (var g = Graphics.FromImage(tmp))
            {
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                var sf = StringFormat.GenericTypographic;

                float contentW = maxW - pad * 2;
                SizeF titleSz = g.MeasureString(session.Title ?? "", titleFont, (int)contentW);
                SizeF msgSz = string.IsNullOrEmpty(session.Message)
                    ? SizeF.Empty
                    : g.MeasureString(session.Message, msgFont, (int)contentW);

                // 计算按钮流式排版
                btnRects.Clear();
                float btnH = 28f * scale;
                float gap = 7f * scale;
                float bx = pad;
                float by = pad + 22f * scale + titleSz.Height + (msgSz.Height > 0 ? 6f * scale + msgSz.Height : 0) + 12f * scale;
                float maxBtnRowW = 0;

                for (int i = 0; i < session.Options.Count; i++)
                {
                    float w = Math.Max(64f * scale, g.MeasureString(session.Options[i].Label, btnFont, 300, sf).Width + 24f * scale);
                    if (w > contentW) w = contentW;
                    if (bx > pad && bx + w > maxW - pad)
                    {
                        bx = pad;
                        by += btnH + gap;
                    }
                    btnRects.Add(new RectangleF(bx, by, w, btnH));
                    if (bx + w - pad > maxBtnRowW) maxBtnRowW = bx + w - pad;
                    bx += w + gap;
                }

                float actualInnerW = Math.Max(minW - pad * 2, Math.Max(titleSz.Width + 24f * scale, Math.Max(msgSz.Width, maxBtnRowW)));
                actualInnerW = Math.Min(contentW, actualInnerW);
                int W = (int)Math.Ceiling(actualInnerW + pad * 2);
                int H = (int)Math.Ceiling(by + btnH + pad);

                closeRect = new RectangleF(W - pad - 18f * scale, pad - 2f * scale, 20f * scale, 20f * scale);

                // 智能贴靠目标区域 / 坐标，避免遮挡目标控件并限制在工作区内
                var sc = Screen.FromPoint(new Point(session.AnchorX, session.AnchorY));
                Rectangle work = sc != null ? sc.WorkingArea : Overlay.PrimaryWorkArea();
                int x, y;
                if (session.TargetRect.HasValue)
                {
                    Rectangle tr = session.TargetRect.Value;
                    x = tr.Left;
                    y = tr.Bottom + (int)(10 * scale);
                    if (y + H > work.Bottom - 8)
                        y = tr.Top - H - (int)(10 * scale);
                    if (y < work.Top + 8)
                    {
                        y = Math.Max(work.Top + 8, Math.Min(work.Bottom - H - 8, tr.Top));
                        x = tr.Right + (int)(10 * scale);
                        if (x + W > work.Right - 8) x = tr.Left - W - (int)(10 * scale);
                    }
                }
                else
                {
                    x = session.AnchorX + (int)(14 * scale);
                    y = session.AnchorY + (int)(14 * scale);
                    if (y + H > work.Bottom - 8) y = session.AnchorY - H - (int)(14 * scale);
                }
                x = Math.Max(work.Left + 8, Math.Min(work.Right - W - 8, x));
                y = Math.Max(work.Top + 8, Math.Min(work.Bottom - H - 8, y));

                Bounds = new Rectangle(x, y, W, H);
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.TextRenderingHint = TextRenderingHint.ClearTypeGridFit;

            float pad = 14f * scale;
            var full = new RectangleF(0.5f, 0.5f, Width - 1f, Height - 1f);
            float rad = 11f * scale;

            using (var bg = new SolidBrush(Color.FromArgb(31, 34, 41)))
                g.FillRectangle(bg, 0, 0, Width, Height);

            // 顶部细微强调条 + 外描边
            using (var topBar = new SolidBrush(Color.FromArgb(220, accent)))
                g.FillRectangle(topBar, 0, 0, Width, Math.Max(2.5f, 3f * scale));
            using (var bp = Draw.Round(full, rad))
            using (var pen = new Pen(Color.FromArgb(145, accent), Math.Max(1.2f, 1.4f * scale)))
                g.DrawPath(pen, bp);

            // 徽标（AI 询问 / 需要确认 / 高风险确认）
            string badgeText = session.Risk == "high" ? "高风险确认" : (session.Kind == "ask" ? "AI 询问" : "需要确认");
            if (!string.IsNullOrEmpty(session.TargetLabel))
                badgeText += " · " + WinInfo.Clip(session.TargetLabel, 18);
            float dotD = 7f * scale;
            using (var db = new SolidBrush(accent))
                g.FillEllipse(db, pad, pad + 3.5f * scale, dotD, dotD);
            using (var bb = new SolidBrush(accent))
                g.DrawString(badgeText, badgeFont, bb, pad + dotD + 6f * scale, pad - 1f * scale);

            // 右上角关闭 ×
            if (hoverClose)
            {
                using (var hp = Draw.Round(closeRect, 4f * scale))
                using (var hb = new SolidBrush(Color.FromArgb(40, 255, 255, 255)))
                    g.FillPath(hb, hp);
            }
            using (var cp = new Pen(hoverClose ? Color.White : Color.FromArgb(165, 200, 205, 214), Math.Max(1.3f, 1.5f * scale)))
            {
                float m = 5.5f * scale;
                g.DrawLine(cp, closeRect.Left + m, closeRect.Top + m, closeRect.Right - m, closeRect.Bottom - m);
                g.DrawLine(cp, closeRect.Right - m, closeRect.Top + m, closeRect.Left + m, closeRect.Bottom - m);
            }

            // 标题与正文
            float y = pad + 21f * scale;
            float contentW = Width - pad * 2;
            using (var tb = new SolidBrush(Color.FromArgb(245, 246, 250)))
            {
                var tr = new RectangleF(pad, y, contentW, Height);
                g.DrawString(session.Title ?? "", titleFont, tb, tr);
                y += g.MeasureString(session.Title ?? "", titleFont, (int)contentW).Height;
            }
            if (!string.IsNullOrEmpty(session.Message))
            {
                y += 5f * scale;
                using (var mb = new SolidBrush(Color.FromArgb(182, 190, 202)))
                {
                    var mr = new RectangleF(pad, y, contentW, Height);
                    g.DrawString(session.Message, msgFont, mb, mr);
                }
            }

            // 选项按钮
            var sfCenter = new StringFormat(StringFormat.GenericTypographic)
            {
                Alignment = StringAlignment.Center,
                LineAlignment = StringAlignment.Center
            };
            for (int i = 0; i < btnRects.Count && i < session.Options.Count; i++)
            {
                var opt = session.Options[i];
                var br = btnRects[i];
                bool hov = (i == hoverIdx);
                Color fill, border, fg;
                if (opt.Style == "danger")
                {
                    fill = hov ? Color.FromArgb(232, 72, 72) : Color.FromArgb(208, 56, 56);
                    border = fill;
                    fg = Color.White;
                }
                else if (opt.Style == "primary")
                {
                    fill = hov ? Color.FromArgb(68, 154, 250) : ActionStage.StageBlue;
                    border = fill;
                    fg = Color.White;
                }
                else
                {
                    fill = hov ? Color.FromArgb(58, 63, 74) : Color.FromArgb(44, 48, 57);
                    border = Color.FromArgb(80, 255, 255, 255);
                    fg = Color.FromArgb(235, 238, 244);
                }
                using (var p = Draw.Round(br, 6f * scale))
                {
                    using (var fb = new SolidBrush(fill)) g.FillPath(fb, p);
                    using (var pen = new Pen(border, 1f)) g.DrawPath(pen, p);
                }
                using (var tb = new SolidBrush(fg))
                    g.DrawString(opt.Label, btnFont, tb, br, sfCenter);
            }
        }

        protected override void OnMouseMove(MouseEventArgs e)
        {
            base.OnMouseMove(e);
            int idx = -1;
            for (int i = 0; i < btnRects.Count; i++)
                if (btnRects[i].Contains(e.Location)) { idx = i; break; }
            bool hc = closeRect.Contains(e.Location);
            if (idx != hoverIdx || hc != hoverClose)
            {
                hoverIdx = idx;
                hoverClose = hc;
                Cursor = (idx >= 0 || hc) ? Cursors.Hand : Cursors.Default;
                Invalidate();
            }
        }

        protected override void OnMouseLeave(EventArgs e)
        {
            base.OnMouseLeave(e);
            if (hoverIdx != -1 || hoverClose)
            {
                hoverIdx = -1;
                hoverClose = false;
                Cursor = Cursors.Default;
                Invalidate();
            }
        }

        protected override void OnMouseUp(MouseEventArgs e)
        {
            base.OnMouseUp(e);
            if (e.Button != MouseButtons.Left) return;
            if (closeRect.Contains(e.Location))
            {
                PromptOverlay.Resolve(session.Id, null, null, true, "screen");
                return;
            }
            for (int i = 0; i < btnRects.Count && i < session.Options.Count; i++)
            {
                if (btnRects[i].Contains(e.Location))
                {
                    var opt = session.Options[i];
                    PromptOverlay.Resolve(session.Id, opt.Id, null, false, "screen");
                    return;
                }
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                if (badgeFont != null) badgeFont.Dispose();
                if (titleFont != null) titleFont.Dispose();
                if (msgFont != null) msgFont.Dispose();
                if (btnFont != null) btnFont.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal static class PromptOverlay
    {
        static readonly object Sync = new object();
        static readonly Dictionary<string, PromptSession> Active = new Dictionary<string, PromptSession>();
        static int seq;

        public static bool HasActive
        {
            get { lock (Sync) return Active.Count > 0; }
        }

        public static void CancelAll(string source)
        {
            List<string> ids;
            lock (Sync) ids = new List<string>(Active.Keys);
            for (int i = 0; i < ids.Count; i++)
                Resolve(ids[i], null, null, true, source);
        }

        public static Result RunPrompt(A a)
        {
            string kind = (Json.Str(a, "kind") ?? "confirm").Trim().ToLowerInvariant();
            if (kind != "confirm" && kind != "ask") kind = "confirm";
            string risk = (Json.Str(a, "risk") ?? (kind == "confirm" ? "medium" : "low")).Trim().ToLowerInvariant();
            if (risk != "low" && risk != "medium" && risk != "high") risk = "medium";

            string title = (Json.Str(a, "title") ?? "").Trim();
            string message = (Json.Str(a, "message") ?? "").Trim();
            if (title.Length == 0 && message.Length == 0)
                throw new ToolError("INVALID_ARGUMENT", "desktop_prompt 需要 title 或 message。");
            if (title.Length == 0)
            {
                title = WinInfo.Clip(message, 46);
                if (message.Length <= 46) message = "";
            }

            string id = (Json.Str(a, "prompt_id") ?? "").Trim();
            if (id.Length == 0)
                id = "dp_" + DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + "_" + Interlocked.Increment(ref seq);

            int timeoutSec = Json.Int(a, "timeout_sec", 120, 3, 600);

            var options = ParseOptions(a, kind, risk);

            // 解析目标位置（window + target / automation_id / x,y / 当前前台与鼠标位置）
            int ax = 0, ay = 0;
            Rectangle? targetRect = null;
            string targetLabel = Json.Str(a, "target_label") ?? "";
            ResolveAnchor(a, out ax, out ay, out targetRect, ref targetLabel);

            var s = new PromptSession();
            s.Id = id;
            s.Kind = kind;
            s.Risk = risk;
            s.Title = title;
            s.Message = message;
            s.TargetLabel = targetLabel;
            s.AnchorX = ax;
            s.AnchorY = ay;
            s.TargetRect = targetRect;
            s.Options = options;
            s.CreatedAt = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            s.TimeoutSec = timeoutSec;

            lock (Sync)
            {
                Active[id] = s;
            }

            // 在屏幕目标处渲染交互卡片 + 高亮框（若 Overlay 已启动）
            if (Overlay.IsStarted)
            {
                Overlay.PostUi(delegate
                {
                    try
                    {
                        lock (Sync)
                        {
                            if (s.Resolved || !Active.ContainsKey(id)) return;
                            Color accent = risk == "high" ? Overlay.Red : (risk == "medium" ? Overlay.Amber : ActionStage.StageBlue);
                            float sc = Overlay.ScaleAt(s.AnchorX, s.AnchorY);
                            if (s.TargetRect.HasValue)
                            {
                                var gi = new GuideItem();
                                gi.Type = "box";
                                gi.X = s.TargetRect.Value.X;
                                gi.Y = s.TargetRect.Value.Y;
                                gi.W = Math.Max(16, s.TargetRect.Value.Width);
                                gi.H = Math.Max(16, s.TargetRect.Value.Height);
                                gi.ColorName = risk == "high" ? "red" : (risk == "medium" ? "amber" : "blue");
                                s.TargetBox = GuideRenderer.Render(gi);
                                if (s.TargetBox != null) s.TargetBox.ShowNoActivate();
                            }
                            s.Form = new PromptCardForm(s, sc, accent);
                            N.ShowWindow(s.Form.Handle, N.SW_SHOWNOACTIVATE);
                            N.SetWindowPos(s.Form.Handle, N.HWND_TOPMOST, 0, 0, 0, 0, N.SWP_NOMOVE | N.SWP_NOSIZE | N.SWP_NOACTIVATE);
                        }
                    }
                    catch (Exception ex) { Program.Log("显示确认浮窗失败：" + ex.Message); }
                });
            }

            // 广播给扩展与悬浮球面板（双端同步展示）
            var openEv = new A();
            openEv["event"] = "prompt_open";
            openEv["prompt"] = s.ToMeta();
            Program.Emit(openEv);

            bool signaled = s.Done.WaitOne(timeoutSec * 1000);
            if (!signaled)
                Resolve(id, null, null, true, "timeout");

            var data = new A();
            data["prompt_id"] = s.Id;
            data["cancelled"] = s.Cancelled;
            data["selected_id"] = s.SelectedId ?? "";
            data["selected_label"] = s.SelectedLabel ?? "";
            data["custom_text"] = s.CustomText ?? "";
            data["source"] = s.Source ?? "unknown";

            if (s.Cancelled)
            {
                string why = s.Source == "timeout" ? "等待超时未选择" : "用户取消/关闭了选择框";
                return new Result("CANCELLED: " + why + "（来源：" + (s.Source ?? "cancel") + "）。请停止该步高风险操作或按用户意愿调整。", data);
            }
            if (!string.IsNullOrEmpty(s.CustomText))
                return new Result("OK: 用户回答：「" + s.CustomText + "」（来源：" + s.Source + "）", data);
            return new Result("OK: 用户选择了「" + (s.SelectedLabel ?? s.SelectedId) + "」（id=" + s.SelectedId + "，来源：" + s.Source + "）", data);
        }

        public static Result ResolveCommand(A a)
        {
            string id = (Json.Str(a, "prompt_id") ?? Json.Str(a, "id") ?? "").Trim();
            if (id.Length == 0)
            {
                // 若未指定 id，默认处理最新一条活跃浮窗
                lock (Sync)
                {
                    foreach (var kv in Active) id = kv.Key;
                }
            }
            if (id.Length == 0) return new Result("NONE: 当前没有待处理的桌面确认浮窗。");
            string optId = Json.Str(a, "option_id") ?? Json.Str(a, "option");
            string customText = Json.Str(a, "custom_text") ?? Json.Str(a, "text");
            bool cancelled = Json.Bool(a, "cancelled", false);
            string source = Json.Str(a, "source") ?? "panel";
            bool ok = Resolve(id, optId, customText, cancelled, source);
            var d = new A();
            d["ok"] = ok;
            d["prompt_id"] = id;
            return new Result(ok ? "OK: 已同步处理浮窗 " + id : "NONE: 浮窗已处理或不存在", d);
        }

        public static bool Resolve(string id, string optionId, string customText, bool cancelled, string source)
        {
            PromptSession s;
            lock (Sync)
            {
                if (!Active.TryGetValue(id, out s) || s.Resolved) return false;
                s.Resolved = true;
                Active.Remove(id);

                s.Source = source ?? "panel";
                if (cancelled)
                {
                    s.Cancelled = true;
                }
                else if (!string.IsNullOrEmpty(customText))
                {
                    s.CustomText = customText.Trim();
                    s.SelectedId = optionId ?? "custom";
                    s.SelectedLabel = s.CustomText;
                }
                else
                {
                    PromptOption matched = null;
                    for (int i = 0; i < s.Options.Count; i++)
                    {
                        if (string.Equals(s.Options[i].Id, optionId, StringComparison.OrdinalIgnoreCase)
                            || string.Equals(s.Options[i].Label, optionId, StringComparison.OrdinalIgnoreCase))
                        {
                            matched = s.Options[i];
                            break;
                        }
                    }
                    if (matched == null && s.Options.Count > 0 && !string.IsNullOrEmpty(optionId))
                    {
                        matched = new PromptOption { Id = optionId, Label = optionId, Style = "secondary" };
                    }
                    if (matched == null)
                    {
                        s.Cancelled = true;
                    }
                    else
                    {
                        s.SelectedId = matched.Id;
                        s.SelectedLabel = matched.Label;
                        if (matched.Id == "cancel" || matched.Id == "deny" || matched.Id == "reject")
                            s.Cancelled = true;
                    }
                }
            }

            // 关闭屏幕浮窗与目标框
            Overlay.PostUi(delegate
            {
                try
                {
                    if (s.TargetBox != null) { s.TargetBox.HideNow(); s.TargetBox.Close(); s.TargetBox.Dispose(); s.TargetBox = null; }
                    if (s.Form != null) { s.Form.Hide(); s.Form.Close(); s.Form.Dispose(); s.Form = null; }
                }
                catch { }
            });

            var closeEv = new A();
            closeEv["event"] = "prompt_closed";
            closeEv["id"] = s.Id;
            closeEv["cancelled"] = s.Cancelled;
            closeEv["selected_id"] = s.SelectedId ?? "";
            closeEv["selected_label"] = s.SelectedLabel ?? "";
            closeEv["custom_text"] = s.CustomText ?? "";
            closeEv["source"] = s.Source ?? "";
            Program.Emit(closeEv);

            try { s.Done.Set(); } catch { }
            return true;
        }

        static List<PromptOption> ParseOptions(A a, string kind, string risk)
        {
            var list = new List<PromptOption>();
            object raw;
            if (a.TryGetValue("options", out raw) && raw is IList)
            {
                int idx = 0;
                foreach (var item in (IList)raw)
                {
                    if (list.Count >= 6) break;
                    idx++;
                    var d = item as A;
                    if (d != null)
                    {
                        string lbl = (Json.Str(d, "label") ?? Json.Str(d, "text") ?? "").Trim();
                        if (lbl.Length == 0) continue;
                        string oid = (Json.Str(d, "id") ?? ("opt_" + idx)).Trim();
                        string st = (Json.Str(d, "style") ?? (idx == 1 ? (risk == "high" ? "danger" : "primary") : "secondary")).Trim().ToLowerInvariant();
                        list.Add(new PromptOption { Id = oid, Label = lbl, Style = st });
                    }
                    else if (item != null)
                    {
                        string lbl = Convert.ToString(item).Trim();
                        if (lbl.Length == 0) continue;
                        list.Add(new PromptOption { Id = "opt_" + idx, Label = lbl, Style = idx == 1 ? "primary" : "secondary" });
                    }
                }
            }
            if (list.Count == 0)
            {
                if (kind == "confirm")
                {
                    list.Add(new PromptOption { Id = "confirm", Label = risk == "high" ? "确认执行" : "继续", Style = risk == "high" ? "danger" : "primary" });
                    list.Add(new PromptOption { Id = "cancel", Label = "取消", Style = "secondary" });
                }
                else
                {
                    list.Add(new PromptOption { Id = "yes", Label = "是", Style = "primary" });
                    list.Add(new PromptOption { Id = "no", Label = "否", Style = "secondary" });
                }
            }
            return list;
        }

        static void ResolveAnchor(A a, out int ax, out int ay, out Rectangle? targetRect, ref string targetLabel)
        {
            targetRect = null;
            if (Json.Has(a, "region"))
            {
                object rv;
                if (a.TryGetValue("region", out rv) && rv is IList && ((IList)rv).Count >= 4)
                {
                    var rl = (IList)rv;
                    int rx = (int)Math.Round(Convert.ToDouble(rl[0]));
                    int ry = (int)Math.Round(Convert.ToDouble(rl[1]));
                    int rw = Math.Max(12, (int)Math.Round(Convert.ToDouble(rl[2])));
                    int rh = Math.Max(12, (int)Math.Round(Convert.ToDouble(rl[3])));
                    targetRect = new Rectangle(rx, ry, rw, rh);
                    ax = rx + rw / 2;
                    ay = ry + rh / 2;
                    return;
                }
            }

            string target = Json.Str(a, "target");
            string aid = Json.Str(a, "automation_id");
            string winStr = Json.Str(a, "window");
            if (!string.IsNullOrEmpty(target) || !string.IsNullOrEmpty(aid))
            {
                try
                {
                    var w = Win.Resolve(winStr);
                    UiaNode n;
                    if (Uia.Run(delegate { return Uia.Find(w, target, aid); }, 5000, out n) && n != null && n.HasRect)
                    {
                        int rx = (int)Math.Round(n.Rect.X);
                        int ry = (int)Math.Round(n.Rect.Y);
                        int rw = Math.Max(16, (int)Math.Round(n.Rect.Width));
                        int rh = Math.Max(16, (int)Math.Round(n.Rect.Height));
                        targetRect = new Rectangle(rx, ry, rw, rh);
                        ax = n.Cx;
                        ay = n.Cy;
                        if (string.IsNullOrEmpty(targetLabel) && !string.IsNullOrEmpty(n.Name))
                            targetLabel = n.Name;
                        return;
                    }
                }
                catch { }
            }

            if (Json.Has(a, "x") && Json.Has(a, "y"))
            {
                ax = Json.Int(a, "x", 0, -100000, 100000);
                ay = Json.Int(a, "y", 0, -100000, 100000);
                int bw = Json.Int(a, "width", 0, 0, 4000);
                int bh = Json.Int(a, "height", 0, 0, 4000);
                if (bw >= 8 && bh >= 8) targetRect = new Rectangle(ax - bw / 2, ay - bh / 2, bw, bh);
                else targetRect = new Rectangle(ax - 22, ay - 16, 44, 32);
                return;
            }

            if (!string.IsNullOrEmpty(winStr))
            {
                try
                {
                    var w = Win.Resolve(winStr);
                    ax = (w.Rect.Left + w.Rect.Right) / 2;
                    ay = w.Rect.Top + Math.Min(120, Math.Max(48, (w.Rect.Bottom - w.Rect.Top) / 4));
                    if (string.IsNullOrEmpty(targetLabel)) targetLabel = w.Title;
                    return;
                }
                catch { }
            }

            N.POINT pt;
            if (N.GetCursorPos(out pt))
            {
                ax = pt.X;
                ay = pt.Y;
                return;
            }
            var work = Overlay.PrimaryWorkArea();
            ax = work.Left + work.Width / 2;
            ay = work.Top + work.Height / 3;
        }
    }
}

// hark-winctl: 各工具命令（命令名与 AllDe 原生工具名一致）
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text;
using System.Threading;
using System.Windows.Automation;
using A = System.Collections.Generic.Dictionary<string, object>;

namespace AllDe.WinCtl
{
    internal static class Commands
    {
        public static Result Run(string cmd, A a)
        {
            switch (cmd)
            {
                case "ping": return new Result("pong");
                case "set_enabled":
                    Guard.SetEnabled(Json.Bool(a, "enabled", true), Json.Str(a, "source") ?? "extension");
                    return new Result(Guard.Enabled ? "AI 桌面控制已开启" : "AI 桌面控制已关闭");
                case "overlay_test": // 自检：显示几秒界面并在指定处闪一下，不做任何键鼠操作
                    {
                        int ms = Json.Int(a, "ms", 2500, 200, 10000);
                        Overlay.Begin();
                        try
                        {
                            Overlay.TestRemainMs = Json.Int(a, "remain_ms", -1, -1, 60000); // hark-winctl-ui4
                            if (Json.Bool(a, "waiting", false)) Overlay.SetWaiting(true);
                            for (int t = 0; t < ms; t += 250)
                            {
                                if (Json.Has(a, "x")) Overlay.Flash(Json.Int(a, "x", 0, -100000, 100000), Json.Int(a, "y", 0, -100000, 100000));
                                Thread.Sleep(250);
                            }
                            Overlay.SetWaiting(false);
                        }
                        finally { Overlay.TestRemainMs = -1; Overlay.End(); }
                        return new Result("OK: 界面自检 " + ms + " ms");
                    }
                case "desktop_see": return Vision.See(a);
                case "action_stage_test":
                    {
                        int x = Json.Int(a, "x", 420, 0, 10000), y = Json.Int(a, "y", 320, 0, 10000);
                        var br = new System.Drawing.Rectangle(x - 50, y - 20, 100, 40);
                        ActionStage.ShowAction("click", x, y, br, "自检：点击按钮", null);
                        Thread.Sleep(90);
                        ActionStage.ShowAction("type", x + 30, y + 10, br, "自检：输入文字", null);
                        Thread.Sleep(90);
                        ActionStage.ShowAction("scroll", x + 30, y + 10, br, "自检：向下滚动", "down");
                        Thread.Sleep(90);
                        ActionStage.Clear();
                        return new Result("OK: ActionStage 可视化动效自检通过");
                    }
                case "desktop_hot_watch": return Vision.SetHotWatch(a);
                case "desktop_hot_peek": return Vision.HotPeek(a);
                case "desktop_voice_hold":
                    {
                        bool hold = Json.Bool(a, "hold", true);
                        int maxMs = Json.Int(a, "max_ms", 8000, 500, 20000);
                        Guard.SetVoiceHold(hold, maxMs);
                        var vd = new A(); vd["hold"] = hold;
                        return new Result(hold ? "OK: 已挂起当前桌面动作以接收语音插话" : "OK: 已解除语音挂起", vd);
                    }
                case "desktop_prompt": return PromptOverlay.RunPrompt(a);
                case "desktop_prompt_resolve": return PromptOverlay.ResolveCommand(a);
                case "desktop_guide": return Guide(a);
                case "desktop_act": return Acting(delegate { return Act(a); });
                case "desktop_status": return Status();
                case "desktop_windows": return Windows(a);
                case "desktop_inspect": return Inspect(a);
                case "desktop_uia": return Acting(delegate { return UiaAction(a); });
                case "desktop_click_text": return Acting(delegate { return ClickText(a); });
                case "desktop_send_text": return Acting(delegate { return SendText(a); });
                case "desktop_click": return Acting(delegate { return Click(a); });
                case "desktop_type": return Acting(delegate { return TypeText(a); });
                case "desktop_scroll": return Acting(delegate { return Scroll(a); });
                case "desktop_move": return Acting(delegate { return Move(a); });
                case "desktop_shortcut": return Acting(delegate { return Shortcut(a); });
                case "desktop_app": return Acting(delegate { return App(a); });
                case "desktop_clipboard": return Clipboard(a);
                case "desktop_wait": return Wait(a);
                case "desktop_capture": return Remote.Capture(a);
                case "remote_input": return Remote.HandleInput(a);
            }
            throw new ToolError("UNKNOWN_COMMAND", "未知命令：" + cmd);
        }

        // 会改动桌面的操作：先检查开关，界面显示“AI 正在操作电脑”
        static Result Acting(Func<Result> fn)
        {
            Guard.RequireEnabled();
            Overlay.Begin();
            try { return fn(); }
            finally { Overlay.End(); }
        }

        static string Str(A a, string k) { return Json.Str(a, k); }

        // ------------------------------------------------------------ 状态
        static Result Status()
        {
            var d = new A();
            d["version"] = Program.Version;
            d["pid"] = Process.GetCurrentProcess().Id;
            d["enabled"] = Guard.Enabled;
            d["hooks"] = Guard.HooksInstalled;
            d["user_idle_ms"] = Guard.HooksInstalled ? (object)Math.Min(Guard.IdleFor, int.MaxValue) : null;
            d["idle_required_ms"] = Guard.IdleMs;
            var mons = new List<object>();
            var sb = new StringBuilder();
            N.EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate (IntPtr h, IntPtr dc, ref N.RECT r, IntPtr data)
            {
                var mi = new N.MONITORINFOEX();
                mi.cbSize = System.Runtime.InteropServices.Marshal.SizeOf(typeof(N.MONITORINFOEX));
                if (N.GetMonitorInfo(h, ref mi))
                {
                    uint dx = 96, dy = 96;
                    try { N.GetDpiForMonitor(h, 0, out dx, out dy); } catch { }
                    var m = new A();
                    m["device"] = mi.szDevice;
                    m["primary"] = (mi.dwFlags & 1) != 0;
                    m["bounds"] = new[] { mi.rcMonitor.Left, mi.rcMonitor.Top, mi.rcMonitor.Right, mi.rcMonitor.Bottom };
                    m["work_area"] = new[] { mi.rcWork.Left, mi.rcWork.Top, mi.rcWork.Right, mi.rcWork.Bottom };
                    m["dpi"] = dx; m["scale"] = Math.Round(dx / 96.0 * 100) + "%";
                    mons.Add(m);
                    sb.Append("\n  " + mi.szDevice + ((mi.dwFlags & 1) != 0 ? "（主屏）" : "") + " 范围=(" + mi.rcMonitor.Left + "," + mi.rcMonitor.Top + "," + mi.rcMonitor.Right + "," + mi.rcMonitor.Bottom + ") 缩放=" + Math.Round(dx / 96.0 * 100) + "%");
                }
                return true;
            }, IntPtr.Zero);
            d["monitors"] = mons;
            var fgh = N.GetForegroundWindow();
            var fg = Win.Info(fgh, fgh);
            if (fg != null) d["foreground"] = fg.ToData();
            N.POINT cur; N.GetCursorPos(out cur);
            d["cursor"] = new[] { cur.X, cur.Y };
            var langs = Ocr.Languages();
            d["ocr_languages"] = langs;
            string state = !Guard.Enabled ? "已关闭（用户按 Ctrl+Shift+Alt+Backspace 恢复）" : "已开启";
            string idle = Guard.HooksInstalled ? (Guard.IdleFor >= Guard.IdleMs ? "用户当前没有操作键鼠" : "用户正在操作键鼠（输入类操作会先等用户静止 3 秒）") : "未能监听键鼠（不会等待用户）";
            string text = "AI 桌面控制：" + state + "；" + idle + "\n前台窗口：" + (fg != null ? fg.Short : "无") + "\n光标：" + cur.X + "," + cur.Y
                + "\n显示器（物理像素坐标）：" + sb + "\nOCR 语言：" + (langs.Count > 0 ? string.Join(", ", langs) : "无");
            return new Result(text, d);
        }

        // ------------------------------------------------------------ 窗口
        static Result Windows(A a)
        {
            var sw = Stopwatch.StartNew();
            var wins = Win.Enumerate(Json.Bool(a, "include_minimized", true));
            string q = (Str(a, "query") ?? "").Trim().ToLowerInvariant();
            if (q.Length > 0) wins = wins.FindAll(w => w.Title.ToLowerInvariant().Contains(q) || w.Process.ToLowerInvariant().Contains(q));
            var sb = new StringBuilder();
            sb.Append(wins.Count + " 个窗口（" + sw.ElapsedMilliseconds + " ms，前面的在上层）");
            var list = new List<object>();
            foreach (var w in wins)
            {
                var flags = new List<string> { w.State };
                if (w.Foreground) flags.Add("FOREGROUND");
                if (!w.Enabled) flags.Add("有模态对话框");
                if (w.Hung) flags.Add("HUNG");
                if (w.Uipi == "blocked") flags.Add("UIPI_BLOCKED");
                if (Win.IsSelf(w)) flags.Add("AllDe");
                sb.Append("\nhwnd:" + w.Id + "  " + w.Process + "  " + WinInfo.Quote(WinInfo.Clip(w.Title, 70)) + "  rect=" + w.RectText + "  " + string.Join(" ", flags));
                list.Add(w.ToData());
            }
            var d = new A(); d["windows"] = list;
            return new Result(sb.ToString(), d);
        }

        static Result Inspect(A a)
        {
            string view = (Str(a, "view") ?? "controls").ToLowerInvariant();
            if (view == "windows") return Windows(a);
            if (view == "status") return Status();
            var w = Win.Resolve(Str(a, "window"));
            Win.Check(w, false, true);
            string note = w.State == "minimized" ? "（窗口已最小化，还原前 UIA 能读到的内容可能很少）" : "";
            int maxChars = Json.Int(a, "max_chars", 3500, 200, 20000);
            string query = (Str(a, "query") ?? "").Trim().ToLowerInvariant();
            if (view == "ocr")
            {
                if (w.State == "minimized") throw new ToolError("NOT_VISIBLE", w.Short + " 已最小化，先 desktop_app mode=switch 还原再 OCR。");
                var sw = Stopwatch.StartNew();
                string lang, src;
                var lines = Ocr.Recognize(w, Str(a, "lang") ?? "zh-Hans-CN", out lang, out src);
                var sb = new StringBuilder();
                var data = new List<object>();
                int matched = 0;
                for (int i = 0; i < lines.Count; i++)
                {
                    if (query.Length > 0 && lines[i].Text.ToLowerInvariant().IndexOf(query) < 0) continue;
                    matched++;
                    sb.Append("O" + (i + 1) + " " + WinInfo.Quote(lines[i].Text) + " @" + lines[i].Cx + "," + lines[i].Cy + "\n");
                    var ld = new A(); ld["text"] = lines[i].Text; ld["box"] = new[] { lines[i].L, lines[i].T, lines[i].R, lines[i].B }; data.Add(ld);
                }
                string body = sb.ToString().TrimEnd('\n');
                if (body.Length > maxChars) body = "…（前面的行已截掉）\n" + body.Substring(body.Length - maxChars);
                var d = new A(); d["window"] = w.ToData(); d["lang"] = lang; d["source"] = src; d["lines"] = data;
                return new Result(w.Short + " OCR " + lang + "，来源：" + (src == "printwindow" ? "窗口自身像素" : "屏幕像素（被遮挡部分可能是别的窗口）") + "，" + matched + "/" + lines.Count + " 行（" + sw.ElapsedMilliseconds + " ms）。屏幕坐标；按文字点击用 desktop_act click text=\"...\"。\n" + (body.Length > 0 ? body : "（没有识别到文字）"), d);
            }
            int timeout = (int)(Math.Max(1, Math.Min(60, Json.Num(a, "timeout", 15))) * 1000);
            if (view == "text")
            {
                string text;
                if (!Uia.Run(delegate { return Uia.Text(w, maxChars); }, timeout, out text))
                    throw new ToolError("ACTION_TIMEOUT", "读取 hwnd:" + w.Id + " 的文字超过 " + timeout / 1000 + " 秒。");
                return new Result(w.Short + note + "\n" + (text.Length > 0 ? text : "（没有可读的 UIA 文字；自绘界面请用 view=\"ocr\"，或用 desktop_see 看屏幕）"));
            }
            if (view == "tree")
            {
                int maxNodes = Json.Int(a, "max_nodes", 400, 10, 5000);
                int depth = Json.Int(a, "depth", 12, 1, 60);
                string tree;
                if (!Uia.Run(delegate { return Uia.Tree(w, maxNodes, depth); }, timeout, out tree))
                    throw new ToolError("ACTION_TIMEOUT", "读取 hwnd:" + w.Id + " 的控件树超过 " + timeout / 1000 + " 秒。");
                return new Result(w.Short + " rect=" + w.RectText + note + "\n" + tree.TrimEnd('\n'));
            }
            if (view != "controls") throw new ToolError("INVALID_ARGUMENT", "view 只能是 controls / text / tree / ocr / windows / status。");
            bool includeDisabled = Json.Bool(a, "include_disabled", true);
            int limit = Json.Int(a, "max_controls", 150, 1, 1000);
            object[] res;
            if (!Uia.Run(delegate { int walked; var c = Uia.Controls(w, includeDisabled, out walked); return new object[] { c, walked }; }, timeout, out res))
                throw new ToolError("ACTION_TIMEOUT", "遍历 hwnd:" + w.Id + " 的控件超过 " + timeout / 1000 + " 秒。");
            var controls = (List<UiaNode>)res[0];
            int walkedN = (int)res[1];
            var head = new StringBuilder();
            head.Append(w.Short + " rect=" + w.RectText + " state=" + w.State + " uipi=" + w.Uipi + note);
            if (controls.Count == 0)
                return new Result(head + "\n0 个可操作控件（自绘界面）。请用 desktop_see annotate=\"ocr\" 或 view=\"ocr\"。");
            var filtered = query.Length > 0
                ? controls.FindAll(c => c.Name.ToLowerInvariant().IndexOf(query) >= 0 || c.Type.ToLowerInvariant().IndexOf(query) >= 0 || c.AutomationId.ToLowerInvariant().IndexOf(query) >= 0)
                : controls;
            head.Append("\n从 " + walkedN + " 个 UIA 节点中找到 " + controls.Count + " 个可操作控件" + (query.Length > 0 ? "（匹配 " + WinInfo.Quote(query) + "：" + filtered.Count + " 个）" : "") + "（标签 #n 可直接用于 desktop_uia / desktop_act 的 target）");
            var rows = new List<object>();
            for (int i = 0; i < filtered.Count && i < limit; i++)
            {
                var c = filtered[i];
                string name = c.Name.Replace("\n", " ");
                if (name.Length > 60) name = name.Substring(0, 57) + "...";
                var flags = new List<string>();
                if (!c.Enabled) flags.Add("禁用");
                if (c.Password) flags.Add("密码框");
                head.Append("\n#" + c.Label + " " + c.Type + " " + WinInfo.Quote(name) + (c.AutomationId.Length > 0 ? " id=" + WinInfo.Quote(c.AutomationId) : "")
                    + " @" + c.Cx + "," + c.Cy + (c.Patterns.Count > 0 ? " [" + string.Join(",", c.Patterns) + "]" : "") + (flags.Count > 0 ? " (" + string.Join(" ", flags) + ")" : ""));
                var r = new A(); r["label"] = c.Label; r["type"] = c.Type; r["name"] = c.Name; r["automation_id"] = c.AutomationId;
                r["center"] = new[] { c.Cx, c.Cy }; r["enabled"] = c.Enabled; r["patterns"] = c.Patterns; rows.Add(r);
            }
            if (filtered.Count > limit) head.Append("\n… 还有 " + (filtered.Count - limit) + " 个（调大 max_controls 或加 query 过滤）");
            var dd = new A(); dd["window"] = w.ToData(); dd["controls"] = rows;
            return new Result(head.ToString(), dd);
        }

        // ------------------------------------------------------------ UIA 操作（后台，不动鼠标）
        static Result UiaAction(A a)
        {
            string action = (Str(a, "action") ?? "").ToLowerInvariant();
            string target = Str(a, "target"), aid = Str(a, "automation_id"), value = Str(a, "value");
            if (string.IsNullOrEmpty(target) && string.IsNullOrEmpty(aid)) throw new ToolError("INVALID_ARGUMENT", "需要 target（标签或名字）或 automation_id。");
            if (action == "set_value" && value == null) throw new ToolError("INVALID_ARGUMENT", "set_value 需要 value。");
            var w = Win.Resolve(Str(a, "window"));
            Win.Check(w, true, Json.Bool(a, "allow_self", false));
            int timeout = (int)(Math.Max(1, Math.Min(30, Json.Num(a, "timeout", 6))) * 1000);
            bool started = false;
            string desc = null;
            string res;
            bool done = Uia.Run(delegate
            {
                var n = Uia.Find(w, target, aid);
                desc = n.Desc;
                if (n.HasRect)
                {
                    var br = new System.Drawing.Rectangle((int)Math.Round(n.Rect.X), (int)Math.Round(n.Rect.Y), Math.Max(16, (int)Math.Round(n.Rect.Width)), Math.Max(16, (int)Math.Round(n.Rect.Height)));
                    ActionStage.ShowAction("uia", n.Cx, n.Cy, br, "正在操作控件 " + WinInfo.Clip(n.Desc, 22), null);
                }
                return Uia.Act(n, action, value, Str(a, "direction"), Str(a, "amount"), ref started);
            }, timeout, out res);
            if (!done)
            {
                if (started)
                    throw new ToolError("ACTION_TIMEOUT", action + " " + (desc ?? "控件") + " 在 " + timeout / 1000 + " 秒内没有返回；请求已经发出，多半是弹出了模态对话框。不要重复操作，先 desktop_windows 找对话框。");
                throw new ToolError("ACTION_TIMEOUT", "在 hwnd:" + w.Id + " 里查找目标超过 " + timeout / 1000 + " 秒，什么都没做。");
            }
            return new Result(res);
        }

        // ------------------------------------------------------------ 定位：x,y 或 window+target
        // hark-winctl-fix5: modifiers 数组转成 "ctrl+shift" 这样的文字
        static string ModText(A a)
        {
            object v; if (!a.TryGetValue("modifiers", out v) || v == null) return "";
            var l = v as IList; if (l == null) return Convert.ToString(v);
            var p = new List<string>(); foreach (var o in l) p.Add(Convert.ToString(o));
            return string.Join("+", p.ToArray());
        }

        static int[] TargetPoint(A a, string verb, out string where)
        {
            System.Drawing.Rectangle? unused;
            return TargetPoint(a, verb, out where, out unused);
        }

        static int[] TargetPoint(A a, string verb, out string where, out System.Drawing.Rectangle? targetRect)
        {
            where = null;
            targetRect = null;
            string target = Str(a, "target"), aid = Str(a, "automation_id");
            if (!string.IsNullOrEmpty(target) || !string.IsNullOrEmpty(aid))
            {
                var w = Win.Resolve(Str(a, "window"));
                Win.Check(w, true, Json.Bool(a, "allow_self", false));
                UiaNode n;
                if (!Uia.Run(delegate { return Uia.Find(w, target, aid); }, 10000, out n))
                    throw new ToolError("ACTION_TIMEOUT", "在 hwnd:" + w.Id + " 里查找目标超时，什么都没做。");
                if (!n.HasRect) throw new ToolError("NOT_VISIBLE", n.Desc + " 没有屏幕位置（不可见）。");
                bool wasFg = N.GetForegroundWindow() == w.Hwnd;
                if (!wasFg)
                {
                    if (!Win.ForceForeground(w.Hwnd)) throw new ToolError("FOCUS_FAILED", "无法把 " + w.Short + " 切到前台，什么都没" + verb + "。");
                    Thread.Sleep(25);
                }
                try { n.Rect = n.El.Current.BoundingRectangle; } catch { }
                if (Win.RootAt(n.Cx, n.Cy) != w.Hwnd)
                    throw new ToolError("OCCLUDED", n.Desc + " 所在位置 (" + n.Cx + "," + n.Cy + ") 被其他窗口挡住，什么都没" + verb + "。");
                where = n.Desc;
                targetRect = new System.Drawing.Rectangle((int)Math.Round(n.Rect.X), (int)Math.Round(n.Rect.Y), Math.Max(16, (int)Math.Round(n.Rect.Width)), Math.Max(16, (int)Math.Round(n.Rect.Height)));
                return new[] { n.Cx, n.Cy };
            }
            // hark-winctl-winonly: 只给了 window（没有 target）时，先找到并切到该窗口；找不到就报错，绝不落到当前前台窗口。
            string winOnly = Str(a, "window");
            if (!string.IsNullOrEmpty(winOnly))
            {
                var ww = Win.Resolve(winOnly);
                Win.Check(ww, true, Json.Bool(a, "allow_self", false));
                bool wasFg = N.GetForegroundWindow() == ww.Hwnd;
                if (!wasFg)
                {
                    if (!Win.ForceForeground(ww.Hwnd)) throw new ToolError("FOCUS_FAILED", "无法把 " + ww.Short + " 切到前台，什么都没" + verb + "。");
                    Thread.Sleep(25);
                }
                if (N.GetForegroundWindow() != ww.Hwnd) throw new ToolError("FOCUS_FAILED", ww.Short + " 没有成为前台窗口，什么都没" + verb + "。");
                where = ww.Short;
            }
            int[] p = null;
            if (Json.Has(a, "x") && Json.Has(a, "y")) p = new[] { Json.Int(a, "x", 0, int.MinValue, int.MaxValue), Json.Int(a, "y", 0, int.MinValue, int.MaxValue) };
            else if (Json.Has(a, "loc")) { object v; a.TryGetValue("loc", out v); p = Json.Point(v); }
            return p;
        }

        static string Under(int x, int y)
        {
            var root = Win.RootAt(x, y);
            var fg = N.GetForegroundWindow();
            var w = Win.Info(root, fg);
            return w != null ? w.Short : "无窗口";
        }

        static List<ushort> Modifiers(A a)
        {
            object v;
            if (!a.TryGetValue("modifiers", out v) || v == null) return null;
            var list = new List<ushort>();
            var arr = v as IList;
            if (arr != null) { foreach (var o in arr) list.Add(Input.ParseKey(Convert.ToString(o))); }
            else foreach (var s in Convert.ToString(v).Split('+', ',')) if (s.Trim().Length > 0) list.Add(Input.ParseKey(s));
            foreach (var k in list) if (!Input.IsModifier(k)) throw new ToolError("INVALID_ARGUMENT", "modifiers 只能是 ctrl / shift / alt / win。");
            return list;
        }

        static Result Click(A a)
        {
            string button = (Str(a, "button") ?? "left").ToLowerInvariant();
            int clicks = Json.Int(a, "clicks", 1, 1, 3);
            var mods = Modifiers(a);
            object pts;
            if (a.TryGetValue("points", out pts) && pts is IList && ((IList)pts).Count > 0)
            {
                var list = (IList)pts;
                var done = new List<string>();
                for (int pi = 0; pi < list.Count; pi++)
                {
                    var p = Json.Point(list[pi]);
                    if (p == null) throw new ToolError("INVALID_ARGUMENT", "points 每项是 [x, y]。");
                    ActionStage.ShowAction("click", p[0], p[1], null, "正在点击 (" + p[0] + "," + p[1] + ")", null);
                    Input.Click(p[0], p[1], button, clicks, mods);
                    done.Add(p[0] + "," + p[1]);
                    if (pi + 1 < list.Count) Thread.Sleep(25);
                }
                return new Result("OK: 依次点击了 " + done.Count + " 个位置（" + string.Join("；", done) + "）" + (mods != null && mods.Count > 0 ? "，按住 " + ModText(a) : ""));
            }
            string where;
            System.Drawing.Rectangle? tr;
            var pt = TargetPoint(a, "点", out where, out tr);
            if (pt == null) throw new ToolError("INVALID_ARGUMENT", "需要 x、y，或 window + target（desktop_inspect 的标签/名字），或 points。");
            string stageMode = clicks == 2 ? "double_click" : (button == "right" ? "right_click" : "click");
            string verbLabel = clicks == 2 ? "双击" : (button == "right" ? "右键" : "点击");
            ActionStage.ShowAction(stageMode, pt[0], pt[1], tr, "正在" + verbLabel + " " + (where != null ? WinInfo.Clip(where, 22) : "(" + pt[0] + "," + pt[1] + ")"), null);
            Input.Click(pt[0], pt[1], button, clicks, mods);
            string btn = button == "right" ? "右键" : button == "middle" ? "中键" : "左键";
            return new Result("OK: 在 (" + pt[0] + "," + pt[1] + ") " + btn + (clicks == 2 ? "双击" : clicks == 3 ? "三击" : "单击") + (where != null ? " " + where : "") + "；该处窗口：" + Under(pt[0], pt[1]));
        }

        static Result TypeText(A a)
        {
            // hark-winctl-typeparity: edits=[[x,y,text],…] 依次点击并替换内容（对应旧 MultiEdit）。
            object ev;
            if (a.TryGetValue("edits", out ev) && ev is IList && ((IList)ev).Count > 0)
            {
                if (!string.IsNullOrEmpty(Str(a, "window"))) { string wh; TargetPoint(a, "输入", out wh); } // hark-winctl-fix5: 先切到指定窗口
                var done = new List<string>();
                var elist = (IList)ev;
                for (int ei = 0; ei < elist.Count; ei++)
                {
                    var it = elist[ei] as IList;
                    if (it == null || it.Count < 3) throw new ToolError("INVALID_ARGUMENT", "edits 每项是 [x, y, text]。");
                    int ex = (int)Math.Round(Convert.ToDouble(it[0])), ey = (int)Math.Round(Convert.ToDouble(it[1]));
                    string et = Convert.ToString(it[2]) ?? "";
                    Guard.WaitForUser();
                    Input.Click(ex, ey, "left", 1, null); Thread.Sleep(30);
                    Input.Combo(Input.ParseCombo("ctrl+a")); Thread.Sleep(15);
                    Input.Combo(Input.ParseCombo("backspace"));
                    Input.Text(et);
                    done.Add("(" + ex + "," + ey + ") " + et.Length + " 字");
                    if (ei + 1 < elist.Count) Thread.Sleep(20);
                }
                return new Result("OK: 改了 " + done.Count + " 处：" + string.Join("；", done.ToArray()));
            }
            string text = Str(a, "text");
            if (text == null) throw new ToolError("INVALID_ARGUMENT", "需要 text。");
            string where;
            System.Drawing.Rectangle? tr;
            var pt = TargetPoint(a, "输入", out where, out tr);
            N.POINT curPt; N.GetCursorPos(out curPt);
            ActionStage.ShowAction("type", pt != null ? pt[0] : curPt.X, pt != null ? pt[1] : curPt.Y, tr, "正在输入文字（" + text.Length + " 字）", null);
            if (pt != null) { Input.Click(pt[0], pt[1], "left", 1, null); Thread.Sleep(30); }
            string caret = (Str(a, "caret_position") ?? "idle").ToLowerInvariant(); // hark-winctl-typeparity
            if (caret == "start") { Input.Combo(Input.ParseCombo("home")); Thread.Sleep(15); }
            else if (caret == "end") { Input.Combo(Input.ParseCombo("end")); Thread.Sleep(15); }
            if (Json.Bool(a, "clear", false))
            {
                Input.Combo(Input.ParseCombo("ctrl+a"));
                Thread.Sleep(15);
                Input.Combo(Input.ParseCombo("backspace"));
            }
            Input.Text(text);
            if (Json.Bool(a, "press_enter", false)) { Thread.Sleep(20); Input.Combo(Input.ParseCombo("enter")); }
            var fgh = N.GetForegroundWindow();
            var fg = Win.Info(fgh, fgh);
            return new Result("OK: 输入了 " + text.Length + " 个字符" + (where != null ? "到 " + where : pt != null ? "到 (" + pt[0] + "," + pt[1] + ")" : "") + (Json.Bool(a, "press_enter", false) ? "，并按了回车" : "") + "；前台窗口：" + (fg != null ? fg.Short : "无") + "。要确认结果可用 desktop_inspect 或 see_now。");
        }

        static Result Scroll(A a)
        {
            string where;
            System.Drawing.Rectangle? tr;
            var pt = TargetPoint(a, "滚动", out where, out tr);
            string dir = (Str(a, "direction") ?? "down").ToLowerInvariant();
            int amount = Json.Int(a, "amount", 3, 1, 30);
            N.POINT c0; N.GetCursorPos(out c0);
            int sx = pt != null ? pt[0] : c0.X, sy = pt != null ? pt[1] : c0.Y;
            ActionStage.ShowAction("scroll", sx, sy, tr, "正在向" + (dir == "up" ? "上" : dir == "left" ? "左" : dir == "right" ? "右" : "下") + "滚动", dir);
            if (pt != null) Input.Scroll(pt[0], pt[1], dir, amount); else Input.Scroll(null, null, dir, amount);
            N.POINT cur; N.GetCursorPos(out cur);
            return new Result("OK: 在 (" + cur.X + "," + cur.Y + ") 向" + (dir == "up" ? "上" : dir == "left" ? "左" : dir == "right" ? "右" : "下") + "滚动 " + amount + " 格" + (where != null ? "（" + where + "）" : "") + "；该处窗口：" + Under(cur.X, cur.Y));
        }

        static Result Move(A a)
        {
            string where;
            System.Drawing.Rectangle? tr;
            var pt = TargetPoint(a, "移动", out where, out tr);
            if (pt == null) throw new ToolError("INVALID_ARGUMENT", "需要 x、y 或 window + target。");
            if (Json.Bool(a, "drag", false))
            {
                object fv; int[] from = null;
                if (a.TryGetValue("from", out fv)) from = Json.Point(fv);
                if (from == null) { N.POINT c; N.GetCursorPos(out c); from = new[] { c.X, c.Y }; }
                ActionStage.ShowAction("move", pt[0], pt[1], tr, "正在拖动到 (" + pt[0] + "," + pt[1] + ")", null);
                Input.Drag(from[0], from[1], pt[0], pt[1], Str(a, "button") ?? "left", Json.Int(a, "duration_ms", 400, 50, 5000));
                return new Result("OK: 从 (" + from[0] + "," + from[1] + ") 拖到 (" + pt[0] + "," + pt[1] + ")");
            }
            Guard.WaitForUser();
            ActionStage.ShowAction("move", pt[0], pt[1], tr, "移至 " + (where != null ? WinInfo.Clip(where, 22) : "(" + pt[0] + "," + pt[1] + ")"), null);
            Input.MoveTo(pt[0], pt[1]);
            return new Result("OK: 鼠标移到 (" + pt[0] + "," + pt[1] + ")" + (where != null ? " " + where : "") + "；该处窗口：" + Under(pt[0], pt[1]));
        }

        static Result Shortcut(A a)
        {
            string keys = Str(a, "keys") ?? Str(a, "shortcut");
            if (string.IsNullOrWhiteSpace(keys)) throw new ToolError("INVALID_ARGUMENT", "需要 keys，例如 \"ctrl+s\"。");
            int repeat = Json.Int(a, "repeat", 1, 1, 50);
            var combo = Input.ParseCombo(keys);
            // hark-winctl-shortcutwin: 给了 window 时先切到该窗口（找不到就报错），按键不会落到别的窗口。
            if (!string.IsNullOrEmpty(Str(a, "window"))) { string wh; TargetPoint(a, "按键", out wh); }
            N.POINT curKey; N.GetCursorPos(out curKey);
            ActionStage.ShowAction("uia", curKey.X, curKey.Y, null, "快捷键 " + keys, null);
            for (int i = 0; i < repeat; i++) { Input.Combo(combo); if (i + 1 < repeat) Thread.Sleep(20); }
            var fgh = N.GetForegroundWindow();
            var fg = Win.Info(fgh, fgh);
            return new Result("OK: 按下 " + keys + (repeat > 1 ? " ×" + repeat : "") + "；前台窗口：" + (fg != null ? fg.Short : "无"));
        }

        // ------------------------------------------------------------ 应用
        static Result App(A a)
        {
            string mode = (Str(a, "mode") ?? "launch").ToLowerInvariant();
            if (mode == "clipboard_get") { var ca = new A(a); ca["mode"] = "get"; return Clipboard(ca); }
            if (mode == "clipboard_set") { var ca = new A(a); ca["mode"] = "set"; return Clipboard(ca); }
            if (mode == "launch")
            {
                string name = Str(a, "name");
                if (string.IsNullOrWhiteSpace(name)) throw new ToolError("INVALID_ARGUMENT", "launch 需要 name（开始菜单里的应用名）。");
                Guard.WaitForUser();
                string[] hit = null;
                Exception err = null;
                var t = new Thread(delegate () { try { hit = FindStartApp(name.Trim()); } catch (Exception e) { err = e; } });
                t.SetApartmentState(ApartmentState.STA);
                t.IsBackground = true;
                t.Start();
                if (!t.Join(15000)) throw new ToolError("ACTION_TIMEOUT", "读取开始菜单应用列表超时。");
                if (err != null) throw new ToolError("LAUNCH_FAILED", "读取开始菜单失败：" + err.Message);
                if (hit == null) throw new ToolError("NOT_FOUND", "开始菜单里没有叫 " + WinInfo.Quote(name) + " 的应用；可改用 mode=\"launch_executable\" 指定程序路径。");
                Process.Start(new ProcessStartInfo("explorer.exe", "shell:AppsFolder\\" + hit[1]) { UseShellExecute = false });
                return new Result("OK: 已启动 " + WinInfo.Quote(hit[0]) + "。窗口出现需要时间，可用 desktop_wait condition=\"window_exists\" window=\"" + hit[0] + "\" 等待。");
            }
            if (mode == "launch_executable")
            {
                string exe = Str(a, "executable");
                if (string.IsNullOrWhiteSpace(exe)) throw new ToolError("INVALID_ARGUMENT", "launch_executable 需要 executable。");
                Guard.WaitForUser();
                var psi = new ProcessStartInfo(exe);
                psi.UseShellExecute = false;
                object av;
                if (a.TryGetValue("args", out av) && av != null)
                {
                    var arr = av as IList;
                    if (arr != null) { var parts = new List<string>(); foreach (var o in arr) parts.Add(QuoteArg(Convert.ToString(o))); psi.Arguments = string.Join(" ", parts); }
                    else psi.Arguments = Convert.ToString(av);
                }
                string cwd = Str(a, "cwd");
                if (!string.IsNullOrEmpty(cwd)) psi.WorkingDirectory = cwd;
                Process p;
                try { p = Process.Start(psi); }
                catch (Exception e) { throw new ToolError("LAUNCH_FAILED", "启动失败：" + e.Message); }
                var d = new A(); d["pid"] = p != null ? p.Id : 0; d["executable"] = exe; d["args"] = psi.Arguments;
                return new Result("OK: 已启动 " + exe + (psi.Arguments.Length > 0 ? " " + psi.Arguments : "") + "（pid " + (p != null ? p.Id : 0) + "）", d);
            }
            var w = Win.Resolve(Str(a, "window") ?? Str(a, "name"));
            Win.Check(w, true, Json.Bool(a, "allow_self", false));
            Guard.WaitForUser();
            switch (mode)
            {
                case "switch":
                    if (!Win.ForceForeground(w.Hwnd)) throw new ToolError("FOCUS_FAILED", "无法把 " + w.Short + " 切到前台（可能有其他程序占着焦点）。");
                    return new Result("OK: 已切到 " + w.Short);
                case "minimize": N.ShowWindow(w.Hwnd, N.SW_MINIMIZE); return new Result("OK: 已最小化 " + w.Short);
                case "maximize": N.ShowWindow(w.Hwnd, N.SW_MAXIMIZE); return new Result("OK: 已最大化 " + w.Short);
                case "restore": N.ShowWindow(w.Hwnd, N.SW_RESTORE); return new Result("OK: 已还原 " + w.Short);
                case "close": N.PostMessage(w.Hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero); return new Result("OK: 已向 " + w.Short + " 发送关闭请求（WM_CLOSE）");
                case "resize":
                    {
                        if (N.IsZoomed(w.Hwnd) || N.IsIconic(w.Hwnd)) { N.ShowWindow(w.Hwnd, N.SW_RESTORE); Thread.Sleep(150); }
                        N.RECT r; N.GetWindowRect(w.Hwnd, out r);
                        int x = Json.Int(a, "x", r.Left, -100000, 100000), y = Json.Int(a, "y", r.Top, -100000, 100000);
                        int width = Json.Int(a, "width", r.Right - r.Left, 50, 100000), height = Json.Int(a, "height", r.Bottom - r.Top, 50, 100000);
                        N.SetWindowPos(w.Hwnd, IntPtr.Zero, x, y, width, height, N.SWP_NOZORDER | N.SWP_NOACTIVATE);
                        var nw = Win.Info(w.Hwnd, N.GetForegroundWindow());
                        return new Result("OK: " + w.Short + " 现在 rect=" + (nw != null ? nw.RectText : "?"));
                    }
            }
            throw new ToolError("INVALID_ARGUMENT", "mode 只能是 launch / launch_executable / switch / resize / minimize / maximize / restore / close / clipboard_get / clipboard_set。");
        }

        static string QuoteArg(string s)
        {
            if (s.Length > 0 && s.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return s;
            var sb = new StringBuilder("\"");
            int bs = 0;
            foreach (var c in s)
            {
                if (c == '\\') { bs++; continue; }
                if (c == '"') { sb.Append('\\', bs * 2 + 1); sb.Append('"'); bs = 0; continue; }
                sb.Append('\\', bs); bs = 0; sb.Append(c);
            }
            sb.Append('\\', bs * 2); sb.Append('"');
            return sb.ToString();
        }

        // 开始菜单（shell:AppsFolder）里按名字找应用：完全相同 > 开头相同 > 包含，取名字最短的
        static string[] FindStartApp(string name)
        {
            var shellType = Type.GetTypeFromProgID("Shell.Application");
            dynamic shell = Activator.CreateInstance(shellType);
            dynamic folder = shell.NameSpace("shell:AppsFolder");
            string q = name.ToLowerInvariant();
            string[] best = null; int bestRank = 99;
            foreach (dynamic item in folder.Items())
            {
                string n = Convert.ToString(item.Name), p = Convert.ToString(item.Path);
                if (string.IsNullOrEmpty(n) || string.IsNullOrEmpty(p)) continue;
                string ln = n.ToLowerInvariant();
                int rank = ln == q ? 0 : ln.StartsWith(q) ? 1 : ln.Contains(q) ? 2 : 99;
                if (rank < bestRank || (rank == bestRank && rank < 99 && best != null && n.Length < best[0].Length)) { best = new[] { n, p }; bestRank = rank; }
            }
            System.Runtime.InteropServices.Marshal.FinalReleaseComObject(shell);
            return bestRank < 99 ? best : null;
        }

        // ------------------------------------------------------------ 剪贴板
        static Result Clipboard(A a)
        {
            string mode = (Str(a, "mode") ?? "get").ToLowerInvariant();
            if (mode == "get")
            {
                string t = Clip.GetText();
                if (t == null) return new Result("剪贴板里没有文字。");
                int max = Json.Int(a, "max_chars", 20000, 100, 200000);
                var d = new A(); d["length"] = t.Length;
                return new Result(t.Length > max ? t.Substring(0, max) + "\n…（共 " + t.Length + " 字，已截断）" : t, d);
            }
            if (mode == "set")
            {
                string t = Str(a, "text");
                if (t == null) throw new ToolError("INVALID_ARGUMENT", "set 需要 text。");
                Guard.RequireEnabled();
                Clip.SetText(t);
                return new Result("OK: 已把 " + t.Length + " 个字符写入剪贴板。");
            }
            throw new ToolError("INVALID_ARGUMENT", "mode 只能是 get / set。");
        }

        // ------------------------------------------------------------ 等待
        static Result Wait(A a)
        {
            string cond = (Str(a, "condition") ?? "").ToLowerInvariant();
            if (cond.Length == 0)
            {
                double s = Math.Max(0, Math.Min(60, Json.Num(a, "seconds", Json.Num(a, "duration", 1))));
                Thread.Sleep((int)(s * 1000));
                return new Result("OK: 等了 " + s + " 秒。");
            }
            double timeout = Math.Max(0.1, Math.Min(120, Json.Num(a, "timeout", 10)));
            int interval = (int)(Math.Max(0.05, Math.Min(5, Json.Num(a, "interval", 0.15))) * 1000);
            if (cond == "screen_change" || cond == "screen_stable")
                return WaitScreen(cond, a, timeout, interval);
            var sw = Stopwatch.StartNew();
            int attempts = 0;
            string detail = "条件还没检查";
            while (true)
            {
                attempts++;
                bool ok = false;
                try { ok = Check(cond, a, out detail); }
                catch (ToolError te)
                {
                    if (te.Code == "INVALID_ARGUMENT") throw;
                    detail = te.Message;
                }
                if (ok) return new Result("OK: 条件 " + cond + " 在 " + sw.Elapsed.TotalSeconds.ToString("0.00") + " 秒、" + attempts + " 次检查后满足：" + detail);
                if (sw.Elapsed.TotalSeconds >= timeout)
                    throw new ToolError("WAIT_TIMEOUT", "等了 " + timeout + " 秒，条件 " + cond + " 仍未满足：" + detail);
                Thread.Sleep(interval);
            }
        }

        static bool Check(string cond, A a, out string detail)
        {
            string window = Str(a, "window"), text = Str(a, "text"), target = Str(a, "target");
            switch (cond)
            {
                case "window_exists":
                case "window_gone":
                    {
                        if (string.IsNullOrEmpty(window)) throw new ToolError("INVALID_ARGUMENT", cond + " 需要 window。");
                        WinInfo w = null; string why = null;
                        try { w = Win.Resolve(window); }
                        catch (ToolError te) { if (te.Code == "AMBIGUOUS_TARGET") { detail = "有多个窗口匹配"; return cond == "window_exists"; } why = te.Message; }
                        detail = w != null ? w.Short : why;
                        return cond == "window_exists" ? w != null : w == null;
                    }
                case "foreground":
                    {
                        if (string.IsNullOrEmpty(window)) throw new ToolError("INVALID_ARGUMENT", "foreground 需要 window。");
                        var fgh = N.GetForegroundWindow();
                        var fg = Win.Info(fgh, fgh);
                        string q = window.Trim().ToLowerInvariant();
                        detail = "前台是 " + (fg != null ? fg.Short : "无");
                        if (fg == null) return false;
                        if (q.StartsWith("hwnd:")) return ("hwnd:" + fg.Id) == q;
                        return fg.Title.ToLowerInvariant().Contains(q) || fg.Process.ToLowerInvariant().Contains(q);
                    }
                case "text_exists":
                    {
                        if (string.IsNullOrEmpty(text)) throw new ToolError("INVALID_ARGUMENT", "text_exists 需要 text。");
                        var w = Win.Resolve(window);
                        if (Json.Bool(a, "ocr", false))
                        {
                            string lang, src;
                            var lines = Ocr.Recognize(w, Str(a, "lang") ?? "zh-Hans-CN", out lang, out src);
                            bool found = Ocr.Find(lines, text).Count > 0;
                            detail = (found ? "OCR 看到了 " : "OCR 没看到 ") + WinInfo.Quote(text) + "（" + w.Short + "）";
                            return found;
                        }
                        string all;
                        if (!Uia.Run(delegate { return Uia.Text(w, 20000); }, 15000, out all)) { detail = "读取文字超时"; return false; }
                        bool hit = Uia.Norm(all).IndexOf(Uia.Norm(text), StringComparison.OrdinalIgnoreCase) >= 0;
                        detail = (hit ? "看到了 " : "没看到 ") + WinInfo.Quote(text) + "（" + w.Short + "）";
                        return hit;
                    }
                case "element_exists":
                case "element_enabled":
                    {
                        string aid = Str(a, "automation_id");
                        if (string.IsNullOrEmpty(target) && string.IsNullOrEmpty(aid)) throw new ToolError("INVALID_ARGUMENT", cond + " 需要 target 或 automation_id。");
                        var w = Win.Resolve(window);
                        UiaNode n = null; string why = null;
                        try
                        {
                            if (!Uia.Run(delegate { return Uia.Find(w, target, aid); }, 15000, out n)) why = "查找超时";
                        }
                        catch (ToolError te)
                        {
                            if (te.Code == "AMBIGUOUS_TARGET") { detail = "找到多个匹配控件"; return cond == "element_exists"; }
                            why = te.Message;
                        }
                        if (n == null) { detail = why ?? "没找到"; return false; }
                        detail = n.Desc + (n.Enabled ? "（可用）" : "（禁用）");
                        return cond == "element_exists" || n.Enabled;
                    }
                case "focused":
                    {
                        string name = null, type = null;
                        string dummy;
                        Uia.Run(delegate
                        {
                            var f = AutomationElement.FocusedElement;
                            if (f != null) { name = f.Current.Name; type = f.Current.ControlType.ProgrammaticName.Replace("ControlType.", ""); }
                            return "";
                        }, 5000, out dummy);
                        detail = "焦点在 " + (type ?? "?") + " " + WinInfo.Quote(name ?? "");
                        if (string.IsNullOrEmpty(text) && string.IsNullOrEmpty(target)) throw new ToolError("INVALID_ARGUMENT", "focused 需要 text 或 target（控件名）。");
                        string want = text ?? target;
                        return name != null && name.IndexOf(want, StringComparison.OrdinalIgnoreCase) >= 0;
                    }
                case "user_idle":
                    detail = Guard.HooksInstalled ? "用户已静止 " + (Guard.IdleFor / 1000.0).ToString("0.0") + " 秒" : "未能监听键鼠";
                    return !Guard.HooksInstalled || Guard.IdleFor >= Guard.IdleMs;
            }
            throw new ToolError("INVALID_ARGUMENT", "condition 只能是 window_exists / window_gone / foreground / text_exists / element_exists / element_enabled / focused / user_idle / screen_change / screen_stable。");
        }

        static int[] ParseOptionalRegion(A a)
        {
            object v;
            if (!a.TryGetValue("region", out v) || v == null) return null;
            var arr = v as IList;
            if (arr != null && arr.Count >= 4)
                return new[] { (int)Math.Round(Convert.ToDouble(arr[0])), (int)Math.Round(Convert.ToDouble(arr[1])), (int)Math.Round(Convert.ToDouble(arr[2])), (int)Math.Round(Convert.ToDouble(arr[3])) };
            return null;
        }

        static Result WaitScreen(string cond, A a, double timeout, int interval)
        {
            string window = Str(a, "window"), monitor = Str(a, "monitor");
            int[] region = ParseOptionalRegion(a);
            double threshold = Math.Max(0.2, Math.Min(100, Json.Num(a, "threshold", 1.5)));
            int stableMs = Json.Int(a, "stable_ms", 600, 150, 15000);
            int poll = Math.Max(50, Math.Min(1000, interval));
            var sw = Stopwatch.StartNew();
            byte[] baseline = Vision.CaptureScopeHash(window, region, monitor);
            byte[] prev = baseline;
            long stableSince = Guard.Now;
            int attempts = 0;
            double lastDiff = 0;
            while (true)
            {
                Thread.Sleep(poll);
                attempts++;
                byte[] cur = Vision.CaptureScopeHash(window, region, monitor);
                if (cond == "screen_change")
                {
                    lastDiff = Vision.DiffPercent(baseline, cur);
                    if (lastDiff >= threshold)
                        return new Result("OK: 画面在 " + sw.Elapsed.TotalSeconds.ToString("0.00") + " 秒（" + attempts + " 帧）后发生变化（变化率 " + lastDiff.ToString("0.0") + "% >= " + threshold.ToString("0.0") + "%）");
                }
                else
                {
                    lastDiff = Vision.DiffPercent(prev, cur);
                    prev = cur;
                    if (lastDiff >= threshold) stableSince = Guard.Now;
                    else if (Guard.Now - stableSince >= stableMs)
                        return new Result("OK: 画面已在 " + sw.Elapsed.TotalSeconds.ToString("0.00") + " 秒后趋于稳定（连续 " + stableMs + "ms 变化 < " + threshold.ToString("0.0") + "%）");
                }
                if (sw.Elapsed.TotalSeconds >= timeout)
                    throw new ToolError("WAIT_TIMEOUT", "等了 " + timeout + " 秒，条件 " + cond + " 仍未满足（最近变化率 " + lastDiff.ToString("0.0") + "%）。");
            }
        }

        // ------------------------------------------------------------ Skydive 屏幕视觉引导标注（desktop_guide）
        static Result Guide(A a)
        {
            string action = (Str(a, "action") ?? "show").ToLowerInvariant();
            if (action == "clear")
            {
                Overlay.ClearGuide();
                return new Result("OK: 已清除屏幕引导标注。");
            }
            if (action != "show") throw new ToolError("INVALID_ARGUMENT", "action 只能是 show / clear。");
            int durationMs = Json.Int(a, "duration_ms", 10000, 0, 60000);
            string sharedWin = Str(a, "window");
            var items = new List<GuideItem>();
            object rawItems;
            if (a.TryGetValue("items", out rawItems) && rawItems is IList)
            {
                foreach (var obj in (IList)rawItems)
                {
                    var d = obj as A;
                    if (d == null) continue;
                    items.Add(ParseGuideItem(d, sharedWin));
                }
            }
            else if (Json.Has(a, "type") || Json.Has(a, "label") || Json.Has(a, "target") || Json.Has(a, "x"))
            {
                items.Add(ParseGuideItem(a, sharedWin));
            }
            if (items.Count == 0) throw new ToolError("INVALID_ARGUMENT", "show 需要 items 数组（或直接提供 type / x / target / label）。");
            Overlay.ShowGuide(items, durationMs);
            return new Result("OK: 已在屏幕上显示 " + items.Count + " 个引导标注（" + (durationMs > 0 ? (durationMs / 1000.0).ToString("0.0") + " 秒后自动消失，" : "持续显示直到 clear 或") + "用户连按两次 Esc 可随时关闭；不劫持鼠标、不进入截图）。");
        }

        static GuideItem ParseGuideItem(A d, string sharedWin)
        {
            var it = new GuideItem();
            it.Type = (Str(d, "type") ?? "box").ToLowerInvariant();
            it.Title = Str(d, "title") ?? "";
            it.Label = Str(d, "label") ?? "";
            it.Step = Json.Int(d, "step", 0, 0, 99);
            it.ColorName = Str(d, "color") ?? "blue";
            it.Position = Str(d, "position") ?? "top";
            it.Radius = Json.Int(d, "radius", 28, 10, 200);

            string target = Str(d, "target"), aid = Str(d, "automation_id");
            string win = Str(d, "window") ?? sharedWin;
            if ((!string.IsNullOrEmpty(target) || !string.IsNullOrEmpty(aid)) && it.Type != "banner")
            {
                var w = Win.Resolve(win);
                UiaNode n;
                if (!Uia.Run(delegate { return Uia.Find(w, target, aid); }, 8000, out n) || n == null || !n.HasRect)
                    throw new ToolError("NOT_FOUND", "引导标注找不到目标控件 " + WinInfo.Quote(target ?? aid) + "。");
                if (it.Type == "box")
                {
                    it.X = (int)Math.Round(n.Rect.X); it.Y = (int)Math.Round(n.Rect.Y);
                    it.W = Math.Max(16, (int)Math.Round(n.Rect.Width)); it.H = Math.Max(16, (int)Math.Round(n.Rect.Height));
                }
                else if (it.Type == "spotlight")
                {
                    it.X = n.Cx; it.Y = n.Cy;
                }
                else if (it.Type == "arrow")
                {
                    it.X2 = n.Cx; it.Y2 = n.Cy;
                    object fv; int[] from = d.TryGetValue("from", out fv) ? Json.Point(fv) : null;
                    it.X = from != null ? from[0] : (Json.Has(d, "x") ? Json.Int(d, "x", n.Cx - 90, -100000, 100000) : n.Cx - 90);
                    it.Y = from != null ? from[1] : (Json.Has(d, "y") ? Json.Int(d, "y", n.Cy - 70, -100000, 100000) : n.Cy - 70);
                }
                if (string.IsNullOrEmpty(it.Label) && !string.IsNullOrEmpty(n.Name)) it.Label = WinInfo.Clip(n.Name, 32);
                return it;
            }

            if (it.Type == "box")
            {
                it.X = Json.Int(d, "x", 0, -100000, 100000);
                it.Y = Json.Int(d, "y", 0, -100000, 100000);
                it.W = Json.Int(d, "width", Json.Int(d, "w", 120, 10, 10000), 10, 10000);
                it.H = Json.Int(d, "height", Json.Int(d, "h", 48, 10, 10000), 10, 10000);
            }
            else if (it.Type == "spotlight")
            {
                it.X = Json.Int(d, "x", 0, -100000, 100000);
                it.Y = Json.Int(d, "y", 0, -100000, 100000);
            }
            else if (it.Type == "arrow")
            {
                object fv, tv;
                int[] from = d.TryGetValue("from", out fv) ? Json.Point(fv) : null;
                int[] to = d.TryGetValue("to", out tv) ? Json.Point(tv) : null;
                it.X = from != null ? from[0] : Json.Int(d, "x", 0, -100000, 100000);
                it.Y = from != null ? from[1] : Json.Int(d, "y", 0, -100000, 100000);
                it.X2 = to != null ? to[0] : Json.Int(d, "x2", it.X + 80, -100000, 100000);
                it.Y2 = to != null ? to[1] : Json.Int(d, "y2", it.Y + 60, -100000, 100000);
            }
            return it;
        }

        // ------------------------------------------------------------ Skydive 低延迟复合动作流水线（desktop_act）
        static string StepSummary(string op, A step)
        {
            string t = Str(step, "target") ?? Str(step, "text") ?? Str(step, "keys") ?? Str(step, "name") ?? Str(step, "mode") ?? "";
            if (t.Length > 18) t = t.Substring(0, 17) + "…";
            switch (op)
            {
                case "click": case "click_text": return "点击 " + t;
                case "double_click": return "双击 " + t;
                case "right_click": return "右键 " + t;
                case "type": return "输入文字";
                case "send_text": return "发送文字";
                case "shortcut": return "快捷键 " + t;
                case "scroll": return "滚动 " + (Str(step, "direction") ?? "down");
                case "drag": return "拖动";
                case "move": return "移动光标";
                case "uia": return "控件 " + (Str(step, "action") ?? "") + " " + t;
                case "app": return "窗口 " + (Str(step, "mode") ?? "");
                case "wait": case "sleep": return "等待 " + (Str(step, "condition") ?? "");
                case "guide": return "屏幕引导";
                default: return op;
            }
        }

        static Result Act(A a)
        {
            var sw = Stopwatch.StartNew();
            object rawSteps;
            var stepList = new List<A>();
            if (a.TryGetValue("steps", out rawSteps) && rawSteps is IList)
            {
                foreach (var obj in (IList)rawSteps) { var d = obj as A; if (d != null) stepList.Add(d); }
            }
            else if (Json.Has(a, "op"))
            {
                stepList.Add(new A(a));
            }
            if (stepList.Count == 0) throw new ToolError("INVALID_ARGUMENT", "steps 不能为空（需 1..30 个动作对象，每个含 op）。");
            if (stepList.Count > 30) throw new ToolError("INVALID_ARGUMENT", "单次 desktop_act 最多执行 30 步。");

            string sharedWin = Str(a, "window");
            bool sharedAllowSelf = Json.Bool(a, "allow_self", false);
            bool interruptOnUser = Json.Bool(a, "interrupt_on_user", true);
            int stepDelayMs = Json.Int(a, "step_delay_ms", 10, 0, 5000);
            string afterSee = (Str(a, "after_see") ?? "none").Trim().ToLowerInvariant();
            if (afterSee != "none" && afterSee != "controls" && afterSee != "ocr" && afterSee != "grid" && afterSee != "clean")
                throw new ToolError("INVALID_ARGUMENT", "after_see 只能是 none / controls / ocr / grid / clean。");
            int settleMs = Json.Int(a, "settle_ms", 60, 0, 5000);

            Guard.WaitForUser();
            Guard.BeginBatch();
            try
            {

            var logs = new List<string>();
            var stepData = new List<object>();
            int completed = 0;

            for (int i = 0; i < stepList.Count; i++)
            {
                if (interruptOnUser) Guard.CheckBatchInterrupt(completed, stepList.Count);
                else
                {
                    Guard.RequireEnabled();
                    if (Guard.IsVoiceHeld)
                    {
                        ActionStage.Clear();
                        throw new ToolError("VOICE_BARGE_IN", "检测到用户开口说话插话（已完成 " + completed + "/" + stepList.Count + " 步），已暂停剩余动作并等待新语音指令。");
                    }
                }

                var st = new A(stepList[i]);
                if (!Json.Has(st, "window") && !string.IsNullOrEmpty(sharedWin)) st["window"] = sharedWin;
                if (!Json.Has(st, "allow_self") && sharedAllowSelf) st["allow_self"] = true;

                string op = (Str(st, "op") ?? "").Trim().ToLowerInvariant();
                if (op.Length == 0) throw new ToolError("INVALID_ARGUMENT", "第 " + (i + 1) + " 步缺少 op。");
                Overlay.SetStepLabel((i + 1) + "/" + stepList.Count + " " + StepSummary(op, st));

                Result r;
                try
                {
                    switch (op)
                    {
                        case "click":
                            if (!string.IsNullOrEmpty(Str(st, "text")) && !Json.Has(st, "x") && !Json.Has(st, "target") && !Json.Has(st, "points"))
                                r = ClickText(st);
                            else
                                r = Click(st);
                            break;
                        case "click_text": r = ClickText(st); break;
                        case "double_click": st["clicks"] = 2; r = Click(st); break;
                        case "right_click": st["button"] = "right"; r = Click(st); break;
                        case "move": st["drag"] = false; r = Move(st); break;
                        case "drag": st["drag"] = true; r = Move(st); break;
                        case "scroll": r = Scroll(st); break;
                        case "type": r = TypeText(st); break;
                        case "send_text": r = SendText(st); break;
                        case "shortcut": r = Shortcut(st); break;
                        case "uia": r = UiaAction(st); break;
                        case "app": r = App(st); break;
                        case "wait": r = Wait(st); break;
                        case "sleep":
                            {
                                int ms = Json.Has(st, "ms") ? Json.Int(st, "ms", 200, 0, 30000) : (int)Math.Round(Math.Max(0, Math.Min(30, Json.Num(st, "seconds", 0.2))) * 1000);
                                int left = ms;
                                while (left > 0)
                                {
                                    int slice = Math.Min(50, left);
                                    Thread.Sleep(slice);
                                    left -= slice;
                                    if (interruptOnUser) Guard.CheckBatchInterrupt(completed, stepList.Count);
                                    else if (Guard.IsVoiceHeld)
                                    {
                                        ActionStage.Clear();
                                        throw new ToolError("VOICE_BARGE_IN", "检测到用户开口说话插话（已完成 " + completed + "/" + stepList.Count + " 步），已暂停剩余动作并等待新语音指令。");
                                    }
                                }
                                r = new Result("OK: 等待 " + ms + "ms");
                                break;
                            }
                        case "guide": r = Guide(st); break;
                        default:
                            throw new ToolError("INVALID_ARGUMENT", "第 " + (i + 1) + " 步不支持的 op：" + op);
                    }
                }
                catch (ToolError te)
                {
                    if (te.Code == "USER_INTERRUPTED" || te.Code == "CONTROL_OFF" || te.Code == "VOICE_BARGE_IN") throw;
                    throw new ToolError(te.Code, "第 " + (i + 1) + "/" + stepList.Count + " 步（" + op + "）失败：" + te.Message + (logs.Count > 0 ? " | 已完成：" + string.Join("；", logs.ToArray()) : ""));
                }

                completed++;
                logs.Add((i + 1) + ". " + op + " → " + r.Text);
                var sd = new A(); sd["step"] = i + 1; sd["op"] = op; sd["text"] = r.Text; stepData.Add(sd);

                if (i + 1 < stepList.Count && stepDelayMs > 0)
                {
                    int left = stepDelayMs;
                    while (left > 0)
                    {
                        int slice = Math.Min(50, left);
                        Thread.Sleep(slice);
                        left -= slice;
                        if (interruptOnUser) Guard.CheckBatchInterrupt(completed, stepList.Count);
                    }
                }
            }

            var sb = new StringBuilder();
            sb.Append("OK: 完成 " + completed + "/" + stepList.Count + " 步（" + sw.ElapsedMilliseconds + " ms）：\n");
            sb.Append(string.Join("\n", logs.ToArray()));

            var outData = new A();
            outData["completed"] = completed;
            outData["total"] = stepList.Count;
            outData["elapsed_ms"] = sw.ElapsedMilliseconds;
            outData["steps"] = stepData;

            if (afterSee != "none")
            {
                if (settleMs > 0) Thread.Sleep(settleMs);
                var seeArgs = new A();
                if (!string.IsNullOrEmpty(sharedWin)) seeArgs["window"] = sharedWin;
                seeArgs["annotate"] = afterSee == "clean" ? "none" : afterSee;
                if (Json.Has(a, "max_width")) seeArgs["max_width"] = a["max_width"];
                if (Json.Has(a, "quality")) seeArgs["quality"] = a["quality"];
                if (Json.Has(a, "lang")) seeArgs["lang"] = a["lang"];
                try
                {
                    var seeRes = Vision.See(seeArgs);
                    sb.Append("\n\n--- 操作后画面 ---\n").Append(seeRes.Text);
                    if (seeRes.Data != null)
                    {
                        foreach (var kv in seeRes.Data) outData[kv.Key] = kv.Value;
                    }
                }
                catch (Exception ex)
                {
                    sb.Append("\n\n--- 操作后画面获取失败：").Append(ex.Message).Append(" ---");
                }
            }

            return new Result(sb.ToString(), outData);
            }
            finally
            {
                Guard.EndBatch();
            }
        }

        // ------------------------------------------------------------ 按文字点击（OCR）
        static Result ClickText(A a)
        {
            string text = Str(a, "text");
            if (string.IsNullOrWhiteSpace(text)) throw new ToolError("INVALID_ARGUMENT", "text 为空。");
            var w = Win.Resolve(Str(a, "window"));
            Win.Check(w, true, Json.Bool(a, "allow_self", false));
            if (w.State == "minimized")
            {
                N.ShowWindow(w.Hwnd, N.SW_RESTORE);
                Thread.Sleep(250);
                w = Win.Resolve("hwnd:" + w.Id);
            }
            string lang, src;
            var lines = Ocr.Recognize(w, Str(a, "lang") ?? "zh-Hans-CN", out lang, out src);
            var hits = Ocr.Find(lines, text);
            if (hits.Count == 0)
            {
                var near = new List<string>();
                for (int i = 0; i < lines.Count && i < 12; i++) near.Add(WinInfo.Quote(WinInfo.Clip(lines[i].Text, 30)));
                throw new ToolError("TEXT_NOT_FOUND", WinInfo.Quote(text) + " 不在 hwnd:" + w.Id + " 里。可见的行：" + (near.Count > 0 ? string.Join("，", near) : "（无）"));
            }
            OcrHit hit;
            if (Json.Has(a, "occurrence"))
            {
                int occ = Json.Int(a, "occurrence", 1, -1000, 1000);
                if (occ < 1 || occ > hits.Count) throw new ToolError("INVALID_ARGUMENT", "occurrence 必须在 1.." + hits.Count + " 之间。");
                hit = hits[occ - 1];
            }
            else if (hits.Count > 1)
            {
                var sb = new StringBuilder(WinInfo.Quote(text) + " 出现了 " + hits.Count + " 次，请传 occurrence（从上到下 1 开始）：");
                for (int i = 0; i < hits.Count; i++) sb.Append("\n  " + (i + 1) + ". " + WinInfo.Quote(WinInfo.Clip(hits[i].Text, 50)) + " @" + hits[i].Cx + "," + hits[i].Cy);
                throw new ToolError("AMBIGUOUS_TARGET", sb.ToString());
            }
            else hit = hits[0];
            Guard.WaitForUser();
            bool wasFg = N.GetForegroundWindow() == w.Hwnd;
            if (!wasFg)
            {
                if (!Win.ForceForeground(w.Hwnd)) throw new ToolError("FOCUS_FAILED", "无法把 hwnd:" + w.Id + " 切到前台，什么都没点。");
                Thread.Sleep(25);
            }
            var root = Win.RootAt(hit.Cx, hit.Cy);
            if (root != w.Hwnd)
                throw new ToolError("OCR_OCCLUDED", "(" + hit.Cx + "," + hit.Cy + ") 被 " + WinInfo.Quote(root != IntPtr.Zero ? N.WindowText(root) : "无") + " 挡住，不是 hwnd:" + w.Id + "；什么都没点。");
            string button = (Str(a, "button") ?? "left").ToLowerInvariant();
            ActionStage.ShowAction("click", hit.Cx, hit.Cy, new System.Drawing.Rectangle(hit.L, hit.T, Math.Max(16, hit.R - hit.L), Math.Max(16, hit.B - hit.T)), "正在点击「" + WinInfo.Clip(text, 20) + "」", null);
            Input.Click(hit.Cx, hit.Cy, button, Json.Int(a, "clicks", 1, 1, 3), null);
            return new Result("OK: 点击了 " + WinInfo.Quote(text) + " (" + hit.Cx + "," + hit.Cy + ")，hwnd:" + w.Id + "（所在行 " + WinInfo.Quote(WinInfo.Clip(hit.Text, 60)) + "，OCR " + lang + "）");
        }

        // ------------------------------------------------------------ 往窗口发文字（私有剪贴板粘贴 + 回读核对后才提交）
        static Result SendText(A a)
        {
            string text = Str(a, "text");
            if (string.IsNullOrEmpty(text)) throw new ToolError("INVALID_ARGUMENT", "text 为空。");
            string target = Str(a, "target");
            bool clear = Json.Bool(a, "clear", false), submit = Json.Bool(a, "submit", false), submitUnverified = Json.Bool(a, "submit_unverified", false);
            string submitKey = (Str(a, "submit_key") ?? "enter").ToLowerInvariant();
            if (submitKey != "enter" && submitKey != "ctrl+enter" && submitKey != "shift+enter" && submitKey != "alt+s")
                throw new ToolError("INVALID_ARGUMENT", "submit_key 只能是 enter / ctrl+enter / shift+enter / alt+s。");
            var w = Win.Resolve(Str(a, "window"));
            Win.Check(w, true, Json.Bool(a, "allow_self", false));
            Guard.WaitForUser();
            IntPtr previous = N.GetForegroundWindow();
            if (!Win.ForceForeground(w.Hwnd)) throw new ToolError("FOCUS_FAILED", "无法把 hwnd:" + w.Id + " 切到前台（其他程序占着焦点），什么都没输入。");

            AutomationElement input = null; string before = null; string desc = null;
            object[] found;
            bool ok = Uia.Run(delegate
            {
                AutomationElement el = null; string d = null;
                if (!string.IsNullOrEmpty(target)) { var n = Uia.Find(w, target, null); el = n.El; d = n.Desc; }
                else
                {
                    var f = AutomationElement.FocusedElement;
                    if (f != null)
                    {
                        var ct = f.Current.ControlType;
                        if ((ct == ControlType.Edit || ct == ControlType.Document) && f.Current.ProcessId == (int)w.Pid) el = f;
                    }
                    if (el == null)
                    {
                        UiaNode best = null;
                        foreach (var n in Uia.Walk(w.Hwnd, 6000, 60, 8000))
                            if ((n.Type == "Edit" || n.Type == "Document") && !n.Offscreen && n.Enabled && n.HasRect && (best == null || n.Rect.Bottom > best.Rect.Bottom)) best = n;
                        if (best != null) el = best.El; // 聊天类应用：最下面的输入框就是发送框
                    }
                }
                if (el == null) return new object[] { null, null, null };
                var info = Uia.NodeOf(el);
                if (info.Password) throw new ToolError("CONTROL_DISABLED", "拒绝往密码框里粘贴。");
                el.SetFocus();
                return new object[] { el, Uia.ReadText(el), d ?? info.Desc };
            }, 8000, out found);
            if (!ok) throw new ToolError("ACTION_TIMEOUT", "在 hwnd:" + w.Id + " 里定位输入框太久，什么都没输入。");
            input = found[0] as AutomationElement; before = found[1] as string; desc = found[2] as string;
            if (input != null)
            {
                try
                {
                    var ir = input.Current.BoundingRectangle;
                    if (!ir.IsEmpty && ir.Width > 4 && ir.Height > 4)
                    {
                        var br = new System.Drawing.Rectangle((int)Math.Round(ir.X), (int)Math.Round(ir.Y), (int)Math.Round(ir.Width), (int)Math.Round(ir.Height));
                        ActionStage.ShowAction("type", br.X + br.Width / 2, br.Y + br.Height / 2, br, "正在发送文字（" + text.Length + " 字）", null);
                    }
                }
                catch { }
            }
            if (input == null) desc = "当前焦点（没找到 UIA 输入框）";
            if (previous != w.Hwnd) Thread.Sleep(15);
            if (N.GetForegroundWindow() != w.Hwnd) throw new ToolError("FOCUS_LOST", "hwnd:" + w.Id + " 在输入前失去了焦点，什么都没输入。");

            var saved = Clip.Save();
            if (saved == null) throw new ToolError("CLIPBOARD_BUSY", "剪贴板被其他程序占用，什么都没输入。");
            bool? verified = null;
            bool restored = false;
            try
            {
                if (!Clip.PutPrivate(text)) throw new ToolError("CLIPBOARD_BUSY", "写剪贴板失败，什么都没输入。");
                if (clear) { Input.Combo(Input.ParseCombo("ctrl+a")); Thread.Sleep(20); }
                Input.Combo(Input.ParseCombo("ctrl+v"));
                string want = Uia.Norm(text);
                long until = Guard.Now + 1500;
                int pollWait = 30;
                while (Guard.Now < until)
                {
                    Thread.Sleep(pollWait);
                    pollWait = 50;
                    string now = null;
                    var el = input;
                    bool readOk = Uia.Run(delegate
                    {
                        var node = el;
                        if (node == null)
                        {
                            var f = AutomationElement.FocusedElement;
                            if (f != null && f.Current.ProcessId == (int)w.Pid) node = f;
                        }
                        return Uia.ReadText(node);
                    }, 3000, out now);
                    if (!readOk || now == null) { verified = null; break; }
                    string got = Uia.Norm(now), prev = before != null ? Uia.Norm(before) : "";
                    if (want.Length > 0 && got.Contains(want) && (clear || before == null || Count(got, want) > Count(prev, want))) { verified = true; break; }
                    verified = false;
                }
            }
            finally
            {
                if (verified != true) Thread.Sleep(80); // 已回读确认时目标程序已读完剪贴板，无需再等
                restored = Clip.Restore(saved);
            }
            string clipNote = !restored ? "（剪贴板没能恢复）" : saved.Skipped > 0 ? "（剪贴板里有些非文字格式没能恢复）" : "";
            if (verified != true)
            {
                string state = verified == false ? "PASTE_UNVERIFIED" : "PASTE_UNVERIFIABLE";
                if (submit && !submitUnverified)
                    return new Result(state + ": 已粘贴到 " + desc + "，但回读无法确认内容，没有提交。请用 see_now 看一下，确认无误再用 desktop_shortcut 提交。" + clipNote);
                if (submit)
                {
                    if (N.GetForegroundWindow() != w.Hwnd) throw new ToolError("FOCUS_LOST", "粘贴后焦点被移走，没有提交。" + clipNote);
                    Input.Combo(Input.ParseCombo(submitKey));
                    return new Result("SUBMITTED_UNVERIFIED: 已粘贴到 " + desc + " 并按了 " + submitKey + "（未经回读确认）。" + clipNote);
                }
                return new Result(state + ": 已粘贴到 " + desc + "；回读未能确认。" + clipNote);
            }
            string result = "OK: 已粘贴 " + text.Length + " 个字符到 " + desc + "，回读确认一致";
            if (submit)
            {
                if (N.GetForegroundWindow() != w.Hwnd) throw new ToolError("FOCUS_LOST", "文字已在 " + desc + "，但焦点被移走，没有提交。" + clipNote);
                Input.Combo(Input.ParseCombo(submitKey));
                result = "SUBMITTED: 已粘贴 " + text.Length + " 个字符到 " + desc + "，回读确认后按了 " + submitKey + "。不要重复发送";
            }
            if (Json.Bool(a, "restore_focus", false) && previous != IntPtr.Zero && previous != w.Hwnd) Win.ForceForeground(previous);
            return new Result(result + clipNote);
        }

        static int Count(string s, string sub)
        {
            int n = 0, i = 0;
            while ((i = s.IndexOf(sub, i, StringComparison.Ordinal)) >= 0) { n++; i += Math.Max(1, sub.Length); }
            return n;
        }
    }
}

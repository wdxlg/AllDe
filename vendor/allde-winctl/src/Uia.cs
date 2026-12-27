// hark-winctl: UI Automation —— 读控件树 / 可读文字，按标签或名字找控件，后台执行控件操作（不动鼠标）
using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Windows.Automation;

namespace AllDe.WinCtl
{
    internal class UiaNode
    {
        public AutomationElement El;
        public int Depth;
        public string Type = "?", Name = "", AutomationId = "", Class = "", Value;
        public bool Enabled = true, Offscreen, Password, HasValue;
        public System.Windows.Rect Rect = System.Windows.Rect.Empty;
        public int Native;
        public List<string> Patterns = new List<string>();
        public int Label;

        public bool HasRect { get { return !Rect.IsEmpty && Rect.Width > 0 && Rect.Height > 0 && !double.IsInfinity(Rect.Width); } }
        public int Cx { get { return (int)Math.Round(Rect.X + Rect.Width / 2); } }
        public int Cy { get { return (int)Math.Round(Rect.Y + Rect.Height / 2); } }
        public string Desc { get { return Type + " " + WinInfo.Quote(WinInfo.Clip(Name, 60)); } }
    }

    internal class Snapshot
    {
        public long At;
        public List<UiaNode> Controls;
    }

    internal static class Uia
    {
        public static readonly HashSet<string> Interactive = new HashSet<string>
        {
            "Button","Edit","CheckBox","ComboBox","ListItem","MenuItem","TabItem","Hyperlink","RadioButton",
            "TreeItem","SplitButton","Document","Slider","Spinner","DataItem","MenuBar"
        };
        static readonly HashSet<string> TextTypes = new HashSet<string> { "Text", "Document", "Edit", "ListItem", "DataItem", "Hyperlink" };
        static readonly Dictionary<long, Snapshot> snaps = new Dictionary<long, Snapshot>();

        static CacheRequest MakeCache(bool includeValue)
        {
            var cr = new CacheRequest();
            cr.TreeScope = TreeScope.Element;
            cr.AutomationElementMode = AutomationElementMode.Full;
            foreach (var p in new AutomationProperty[] {
                AutomationElement.NameProperty, AutomationElement.ControlTypeProperty, AutomationElement.AutomationIdProperty,
                AutomationElement.ClassNameProperty, AutomationElement.BoundingRectangleProperty, AutomationElement.IsEnabledProperty,
                AutomationElement.IsOffscreenProperty, AutomationElement.IsPasswordProperty, AutomationElement.NativeWindowHandleProperty,
                AutomationElement.IsInvokePatternAvailableProperty, AutomationElement.IsValuePatternAvailableProperty,
                AutomationElement.IsTogglePatternAvailableProperty, AutomationElement.IsSelectionItemPatternAvailableProperty,
                AutomationElement.IsExpandCollapsePatternAvailableProperty, AutomationElement.IsScrollPatternAvailableProperty,
                AutomationElement.IsScrollItemPatternAvailableProperty })
                cr.Add(p);
            if (includeValue) cr.Add(ValuePattern.ValueProperty);
            return cr;
        }

        static object C(AutomationElement el, AutomationProperty p)
        {
            try
            {
                var v = el.GetCachedPropertyValue(p, true);
                return v == AutomationElement.NotSupported ? null : v;
            }
            catch { return null; }
        }

        static UiaNode Read(AutomationElement el, int depth)
        {
            var n = new UiaNode();
            n.El = el; n.Depth = depth;
            var ct = C(el, AutomationElement.ControlTypeProperty) as ControlType;
            if (ct != null) n.Type = ct.ProgrammaticName.Replace("ControlType.", "");
            n.Name = ((C(el, AutomationElement.NameProperty) as string) ?? "").Trim();
            n.AutomationId = (C(el, AutomationElement.AutomationIdProperty) as string) ?? "";
            n.Class = (C(el, AutomationElement.ClassNameProperty) as string) ?? "";
            var r = C(el, AutomationElement.BoundingRectangleProperty);
            if (r is System.Windows.Rect) n.Rect = (System.Windows.Rect)r;
            var en = C(el, AutomationElement.IsEnabledProperty); n.Enabled = !(en is bool) || (bool)en;
            var off = C(el, AutomationElement.IsOffscreenProperty); n.Offscreen = off is bool && (bool)off;
            var pw = C(el, AutomationElement.IsPasswordProperty); n.Password = pw is bool && (bool)pw;
            var nh = C(el, AutomationElement.NativeWindowHandleProperty); n.Native = nh is int ? (int)nh : 0;
            if (Flag(el, AutomationElement.IsInvokePatternAvailableProperty)) n.Patterns.Add("invoke");
            if (Flag(el, AutomationElement.IsValuePatternAvailableProperty)) { n.Patterns.Add("value"); n.HasValue = true; }
            if (Flag(el, AutomationElement.IsTogglePatternAvailableProperty)) n.Patterns.Add("toggle");
            if (Flag(el, AutomationElement.IsSelectionItemPatternAvailableProperty)) n.Patterns.Add("select");
            if (Flag(el, AutomationElement.IsExpandCollapsePatternAvailableProperty)) n.Patterns.Add("expand");
            if (Flag(el, AutomationElement.IsScrollPatternAvailableProperty)) n.Patterns.Add("scroll");
            if (n.HasValue && !n.Password) n.Value = C(el, ValuePattern.ValueProperty) as string;
            return n;
        }

        static bool Flag(AutomationElement el, AutomationProperty p) { var v = C(el, p); return v is bool && (bool)v; }

        // hark-uiacache: 一次跨进程调用取回整棵控件视图子树（CacheRequest TreeScope.Subtree，参考 omni-desktop-mcp 的
        // FindAllBuildCache 做法），之后在本进程里遍历。逐个 GetFirstChild/GetNextSibling 每个节点都是一次跨进程调用。
        // 取不到 / 超出时间预算（超大界面）返回 null，调用方退回逐个遍历。ALLDE_UIA_FASTWALK=0 关闭。
        static readonly bool FastWalkOn = Environment.GetEnvironmentVariable("ALLDE_UIA_FASTWALK") != "0";
        static List<UiaNode> FastWalk(IntPtr hwnd, int maxNodes, int maxDepth, int budgetMs, bool includeValue)
        {
            if (!FastWalkOn) return null;
            AutomationElement root = null;
            Exception err = null;
            var t = new Thread(delegate ()
            {
                try
                {
                    var cr = MakeCache(includeValue);
                    cr.TreeScope = TreeScope.Subtree;
                    cr.TreeFilter = Automation.ControlViewCondition;   // 与 TreeWalker.ControlViewWalker 同一棵树
                    using (cr.Activate()) root = AutomationElement.FromHandle(hwnd);
                }
                catch (Exception e) { err = e; }
            });
            t.IsBackground = true;
            t.SetApartmentState(ApartmentState.MTA);
            t.Start();
            if (!t.Join(budgetMs) || err != null || root == null) return null;
            var list = new List<UiaNode>();
            var stack = new Stack<UiaNode>();
            stack.Push(Read(root, 0));
            while (stack.Count > 0 && list.Count < maxNodes)
            {
                var node = stack.Pop();
                list.Add(node);
                if (node.Depth >= maxDepth) continue;
                AutomationElementCollection kids;
                try { kids = node.El.CachedChildren; } catch { kids = null; }
                if (kids == null) continue;
                int n = Math.Min(kids.Count, 2000);
                for (int i = n - 1; i >= 0; i--) stack.Push(Read(kids[i], node.Depth + 1));
            }
            return list;
        }

        // 深度优先遍历控件视图；超出节点数 / 深度 / 时间即停
        public static List<UiaNode> Walk(IntPtr hwnd, int maxNodes, int maxDepth, int timeMs, bool includeValue = false)
        {
            var fast = FastWalk(hwnd, maxNodes, maxDepth, Math.Min(2500, Math.Max(800, timeMs / 3)), includeValue);
            if (fast != null) return fast;
            return SlowWalk(hwnd, maxNodes, maxDepth, timeMs, includeValue);
        }

        public static List<UiaNode> SlowWalk(IntPtr hwnd, int maxNodes, int maxDepth, int timeMs, bool includeValue = false)
        {
            var list = new List<UiaNode>();
            var cr = MakeCache(includeValue);
            AutomationElement root;
            root = null;
            for (int attempt = 0; ; attempt++)
            {
                try { using (cr.Activate()) root = AutomationElement.FromHandle(hwnd); break; }
                catch (System.Runtime.InteropServices.COMException) { if (attempt >= 2) throw; Thread.Sleep(150); } // 偶发 E_FAIL：稍后重试
            }
            var walker = TreeWalker.ControlViewWalker;
            var stack = new Stack<UiaNode>();
            stack.Push(Read(root, 0));
            long deadline = Guard.Now + timeMs;
            while (stack.Count > 0 && list.Count < maxNodes && Guard.Now < deadline)
            {
                var node = stack.Pop();
                list.Add(node);
                if (node.Depth >= maxDepth) continue;
                var kids = new List<UiaNode>();
                try
                {
                    var child = walker.GetFirstChild(node.El, cr);
                    while (child != null && kids.Count < 2000)
                    {
                        kids.Add(Read(child, node.Depth + 1));
                        child = walker.GetNextSibling(child, cr);
                    }
                }
                catch { }
                for (int i = kids.Count - 1; i >= 0; i--) stack.Push(kids[i]);
            }
            return list;
        }

        // 在独立 MTA 线程里跑 UIA：控件提供者卡住（例如按钮同步弹出模态框）只会卡住那条线程
        public static bool Run<T>(Func<T> fn, int timeoutMs, out T value)
        {
            T box = default(T);
            Exception err = null;
            var t = new Thread(delegate () { try { box = fn(); } catch (Exception e) { err = e; } });
            t.IsBackground = true;
            t.SetApartmentState(ApartmentState.MTA);
            t.Start();
            if (!t.Join(timeoutMs)) { value = default(T); return false; }
            if (err != null)
            {
                if (err is ToolError) throw err;
                if (err is ElementNotAvailableException) throw new ToolError("STALE_SNAPSHOT", "控件已不存在（界面已变化），请重新 desktop_inspect。");
                throw new ToolError("UIA_FAILED", err.GetType().Name + ": " + err.Message + TopFrame(err));
            }
            value = box;
            return true;
        }

        static string TopFrame(Exception e)
        {
            var st = (e.StackTrace ?? "").Split('\n');
            foreach (var l in st) if (l.Contains("AllDe.WinCtl")) return "（" + l.Trim() + "）";
            return "";
        }

        public static List<UiaNode> Controls(WinInfo w, bool includeDisabled, out int walked)
        {
            var all = Walk(w.Hwnd, 5000, 50, 8000, false);
            walked = all.Count;
            var outList = new List<UiaNode>();
            foreach (var n in all)
            {
                if (!Interactive.Contains(n.Type) || n.Offscreen || !n.HasRect) continue;
                if (!n.Enabled && !includeDisabled) continue;
                outList.Add(n);
            }
            for (int i = 0; i < outList.Count; i++) outList[i].Label = i + 1;
            lock (snaps)
            {
                if (snaps.Count > 32) snaps.Clear();
                var s = new Snapshot(); s.At = Guard.Now; s.Controls = outList;
                snaps[w.Id] = s;
            }
            return outList;
        }

        static readonly char[] Invisible = { '\u200B', '\u200C', '\u200D', '\u200E', '\u200F', '\u202A', '\u202B', '\u202C', '\u202D', '\u202E', '\uFEFF' };
        static string Clean(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            var sb = new StringBuilder(s.Length);
            foreach (var c in s) if (Array.IndexOf(Invisible, c) < 0) sb.Append(c);
            return sb.ToString().Trim();
        }

        public static string Text(WinInfo w, int maxChars)
        {
            var all = Walk(w.Hwnd, 6000, 50, 10000, true);
            var parts = new List<string>();
            int total = 0; string last = "";
            foreach (var n in all)
            {
                if (!TextTypes.Contains(n.Type) || n.Password) continue;
                string t = n.Name;
                if ((n.Type == "Edit" || n.Type == "Document") && !string.IsNullOrEmpty(n.Value)) t = n.Value;
                t = Clean(t);
                if (t.Length == 0 || t == last) continue;
                last = t; parts.Add(t); total += t.Length + 1;
                if (total > maxChars * 2) break;
            }
            string joined = string.Join("\n", parts);
            return joined.Length > maxChars ? joined.Substring(joined.Length - maxChars) : joined; // 聊天/日志窗口最新内容在末尾
        }

        public static string Tree(WinInfo w, int maxNodes, int maxDepth)
        {
            var all = Walk(w.Hwnd, maxNodes, maxDepth, 10000, false);
            var sb = new StringBuilder();
            foreach (var n in all)
            {
                sb.Append(new string(' ', Math.Min(n.Depth, 30) * 2)).Append(n.Type);
                if (n.Name.Length > 0) sb.Append(' ').Append(WinInfo.Quote(WinInfo.Clip(n.Name, 60)));
                if (n.AutomationId.Length > 0) sb.Append(" id=").Append(WinInfo.Quote(n.AutomationId));
                if (n.HasRect) sb.Append(" @").Append(n.Cx).Append(',').Append(n.Cy);
                if (!n.Enabled) sb.Append(" (禁用)");
                sb.Append('\n');
            }
            if (all.Count >= maxNodes) sb.Append("…（已达 max_nodes=" + maxNodes + "，更深/更多节点未列出）\n");
            return sb.ToString();
        }

        static string StripMnemonic(string s)
        {
            s = System.Text.RegularExpressions.Regex.Replace(s ?? "", @"\(&?[A-Za-z0-9]\)$", "");
            return s.Replace("&", "").Trim();
        }

        // target：上一次 desktop_inspect 的标签（12 / "#12"），或控件名字；automation_id 进一步限定
        public static UiaNode Find(WinInfo w, string target, string automationId)
        {
            string t = (target ?? "").Trim();
            int label;
            if (t.Length > 0 && int.TryParse(t.TrimStart('#'), out label))
            {
                Snapshot s;
                lock (snaps) snaps.TryGetValue(w.Id, out s);
                if (s == null) throw new ToolError("STALE_SNAPSHOT", "还没有读过 hwnd:" + w.Id + " 的控件，请先 desktop_inspect。");
                var entry = s.Controls.Find(c => c.Label == label);
                if (entry == null) throw new ToolError("NOT_FOUND", "#" + label + " 不在 hwnd:" + w.Id + " 上一次的控件列表里。");
                string now;
                try { now = (entry.El.Current.Name ?? "").Trim(); }
                catch (ElementNotAvailableException) { throw new ToolError("STALE_SNAPSHOT", "#" + label + "（" + entry.Desc + "）已经不存在，请重新 desktop_inspect。"); }
                if (now != entry.Name) throw new ToolError("STALE_SNAPSHOT", "#" + label + " 原来是 " + WinInfo.Quote(entry.Name) + "，现在是 " + WinInfo.Quote(now) + "，请重新 desktop_inspect。");
                try { entry.Rect = entry.El.Current.BoundingRectangle; entry.Enabled = entry.El.Current.IsEnabled; } catch { }
                return entry;
            }
            var all = Walk(w.Hwnd, 8000, 60, 12000);
            var cands = all.FindAll(n => Interactive.Contains(n.Type) && (string.IsNullOrEmpty(automationId) || n.AutomationId == automationId));
            if (t.Length > 0)
            {
                var exact = cands.FindAll(n => n.Name == t || StripMnemonic(n.Name) == t);
                if (exact.Count == 0) exact = cands.FindAll(n => n.Name.IndexOf(t, StringComparison.OrdinalIgnoreCase) >= 0);
                cands = exact;
            }
            if (cands.Count == 0) throw new ToolError("NOT_FOUND", "没有控件匹配 target=" + WinInfo.Quote(t) + (string.IsNullOrEmpty(automationId) ? "" : " automation_id=" + WinInfo.Quote(automationId)) + "。");
            if (cands.Count > 1)
            {
                var sb = new StringBuilder(cands.Count + " 个控件匹配，请用 desktop_inspect 的标签或 automation_id 区分：");
                for (int i = 0; i < cands.Count && i < 8; i++) sb.Append("\n  " + cands[i].Desc + (cands[i].AutomationId.Length > 0 ? " id=" + WinInfo.Quote(cands[i].AutomationId) : "") + (cands[i].HasRect ? " @" + cands[i].Cx + "," + cands[i].Cy : ""));
                throw new ToolError("AMBIGUOUS_TARGET", sb.ToString());
            }
            return cands[0];
        }

        static T Pat<T>(AutomationElement el, AutomationPattern p) where T : class
        {
            object o;
            return el.TryGetCurrentPattern(p, out o) ? o as T : null;
        }

        public static string Norm(string s)
        {
            var sb = new StringBuilder();
            foreach (var c in s ?? "") if (!char.IsWhiteSpace(c)) sb.Append(c);
            return sb.ToString();
        }

        // 执行一个控件操作；started 表示请求已经发出（超时多半是弹出了模态框）
        public static string Act(UiaNode n, string action, string value, string direction, string amount, ref bool started)
        {
            var el = n.El;
            bool enabled;
            try { enabled = el.Current.IsEnabled; } catch (ElementNotAvailableException) { throw new ToolError("STALE_SNAPSHOT", n.Desc + " 已经不存在，请重新 desktop_inspect。"); }
            if (!enabled && action != "focus") throw new ToolError("CONTROL_DISABLED", n.Desc + " 已禁用。");
            switch (action)
            {
                case "invoke":
                    {
                        if (n.Native != 0 && n.Class.Equals("Button", StringComparison.OrdinalIgnoreCase) && n.Type == "Button")
                        {
                            N.PostMessage(new IntPtr(n.Native), N.BM_CLICK, IntPtr.Zero, IntPtr.Zero); // 真 Win32 按钮：投递 BM_CLICK，不会被模态框卡住
                            return "OK: 已点击 " + n.Desc + "（BM_CLICK）";
                        }
                        var ip = Pat<InvokePattern>(el, InvokePattern.Pattern);
                        if (ip != null) { started = true; ip.Invoke(); return "OK: 已触发 " + n.Desc; }
                        var tp = Pat<TogglePattern>(el, TogglePattern.Pattern);
                        if (tp != null) { started = true; tp.Toggle(); return "OK: 已切换 " + n.Desc + "（无 invoke，改用 toggle）"; }
                        var sp = Pat<SelectionItemPattern>(el, SelectionItemPattern.Pattern);
                        if (sp != null) { started = true; sp.Select(); return "OK: 已选中 " + n.Desc + "（无 invoke，改用 select）"; }
                        var ep = Pat<ExpandCollapsePattern>(el, ExpandCollapsePattern.Pattern);
                        if (ep != null) { started = true; ep.Expand(); return "OK: 已展开 " + n.Desc + "（无 invoke，改用 expand）"; }
                        throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 不支持后台触发；可用 desktop_click 传同样的 window + target 点它。");
                    }
                case "set_value":
                    {
                        var vp = Pat<ValuePattern>(el, ValuePattern.Pattern);
                        if (vp == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 没有 value 模式；请用 desktop_send_text。");
                        if (vp.Current.IsReadOnly) throw new ToolError("CONTROL_DISABLED", n.Desc + " 是只读的。");
                        started = true;
                        vp.SetValue(value ?? "");
                        if (n.Password) return "OK: 已设置 " + n.Desc;
                        string now = vp.Current.Value ?? "";
                        return Norm(now) == Norm(value) ? "OK: 已设置 " + n.Desc + "，回读一致" : "OK: 已设置 " + n.Desc + "；回读为 " + WinInfo.Quote(WinInfo.Clip(now, 80));
                    }
                case "toggle":
                    {
                        var tp = Pat<TogglePattern>(el, TogglePattern.Pattern);
                        if (tp == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 没有 toggle 模式。");
                        started = true; tp.Toggle();
                        return "OK: 已切换 " + n.Desc + "，现在 " + tp.Current.ToggleState;
                    }
                case "select":
                    {
                        var sp = Pat<SelectionItemPattern>(el, SelectionItemPattern.Pattern);
                        if (sp == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 没有 select 模式。");
                        started = true; sp.Select();
                        return "OK: 已选中 " + n.Desc;
                    }
                case "expand":
                case "collapse":
                    {
                        var ep = Pat<ExpandCollapsePattern>(el, ExpandCollapsePattern.Pattern);
                        if (ep == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 不能" + (action == "expand" ? "展开" : "折叠") + "。");
                        started = true;
                        if (action == "expand") ep.Expand(); else ep.Collapse();
                        return "OK: 已" + (action == "expand" ? "展开 " : "折叠 ") + n.Desc;
                    }
                case "scroll_into_view":
                    {
                        var sp = Pat<ScrollItemPattern>(el, ScrollItemPattern.Pattern);
                        if (sp == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 没有 scroll_into_view 模式。");
                        sp.ScrollIntoView();
                        return "OK: 已把 " + n.Desc + " 滚动到可见处";
                    }
                case "scroll":
                    {
                        // 目标自身或最近的可滚动祖先
                        AutomationElement cur = el;
                        ScrollPattern sp = null;
                        for (int i = 0; i < 12 && cur != null && sp == null; i++)
                        {
                            sp = Pat<ScrollPattern>(cur, ScrollPattern.Pattern);
                            if (sp == null) cur = TreeWalker.ControlViewWalker.GetParent(cur);
                        }
                        if (sp == null) throw new ToolError("PATTERN_UNSUPPORTED", n.Desc + " 及其上层都不支持后台滚动；请用 desktop_scroll。");
                        bool large = (amount ?? "").ToLowerInvariant() == "page" || (amount ?? "").ToLowerInvariant() == "large";
                        string d = (direction ?? "down").ToLowerInvariant();
                        var inc = large ? ScrollAmount.LargeIncrement : ScrollAmount.SmallIncrement;
                        var dec = large ? ScrollAmount.LargeDecrement : ScrollAmount.SmallDecrement;
                        if (d == "down") sp.ScrollVertical(inc);
                        else if (d == "up") sp.ScrollVertical(dec);
                        else if (d == "right") sp.ScrollHorizontal(inc);
                        else if (d == "left") sp.ScrollHorizontal(dec);
                        else throw new ToolError("INVALID_ARGUMENT", "direction 只能是 up / down / left / right。");
                        return "OK: 已向" + (d == "down" ? "下" : d == "up" ? "上" : d == "left" ? "左" : "右") + "滚动，竖直位置 " + Math.Round(sp.Current.VerticalScrollPercent) + "%";
                    }
                case "focus":
                    el.SetFocus();
                    return "OK: 已聚焦 " + n.Desc;
            }
            throw new ToolError("INVALID_ARGUMENT", "未知 action：" + action);
        }

        // 读一个元素的当前文字（ValuePattern 优先，其次 TextPattern）；读不到返回 null
        public static string ReadText(AutomationElement el)
        {
            if (el == null) return null;
            try
            {
                var vp = Pat<ValuePattern>(el, ValuePattern.Pattern);
                if (vp != null) return vp.Current.Value ?? "";
                var tp = Pat<TextPattern>(el, TextPattern.Pattern);
                if (tp != null) return tp.DocumentRange.GetText(-1);
            }
            catch { }
            return null;
        }

        public static UiaNode NodeOf(AutomationElement el)
        {
            var cr = MakeCache(true);
            AutomationElement c;
            using (cr.Activate()) c = el.GetUpdatedCache(cr);
            return Read(c, 0);
        }
    }
}

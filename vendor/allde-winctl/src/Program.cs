// hark-winctl: AllDe 桌面控制助手 —— 入口与 JSON 行协议
// 协议：stdin 每行一个请求 {"id":1,"cmd":"desktop_windows", ...参数}；
//       stdout 每行一个回复 {"id":1,"ok":true,"text":"...","data":{...}} 或 {"id":1,"ok":false,"code":"...","text":"..."}；
//       另有事件行 {"event":"ready"|"control", ...}。stdin 关闭即退出。
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

namespace AllDe.WinCtl
{
    // 工具错误：code 为固定英文代码（便于模型与扩展判断），text 为说明
    internal class ToolError : Exception
    {
        public readonly string Code;
        public ToolError(string code, string text) : base(text) { Code = code; }
    }

    internal static class Json
    {
        public static readonly JavaScriptSerializer S = Make();
        static JavaScriptSerializer Make()
        {
            var s = new JavaScriptSerializer();
            s.MaxJsonLength = int.MaxValue;
            s.RecursionLimit = 64;
            return s;
        }
        public static string Str(Dictionary<string, object> a, string k)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return null;
            return Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture);
        }
        public static bool Bool(Dictionary<string, object> a, string k, bool def)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return def;
            if (v is bool) return (bool)v;
            var s = Convert.ToString(v).Trim().ToLowerInvariant();
            if (s == "true" || s == "1" || s == "yes") return true;
            if (s == "false" || s == "0" || s == "no") return false;
            return def;
        }
        public static double Num(Dictionary<string, object> a, string k, double def)
        {
            object v;
            if (a == null || !a.TryGetValue(k, out v) || v == null) return def;
            try { return Convert.ToDouble(v, System.Globalization.CultureInfo.InvariantCulture); } catch { return def; }
        }
        public static bool Has(Dictionary<string, object> a, string k)
        {
            object v;
            return a != null && a.TryGetValue(k, out v) && v != null;
        }
        public static int Int(Dictionary<string, object> a, string k, int def, int min, int max)
        {
            double d = Num(a, k, def);
            if (double.IsNaN(d)) d = def;
            int i = (int)Math.Round(d);
            return Math.Max(min, Math.Min(max, i));
        }
        // [x,y] 或 "x,y"
        public static int[] Point(object v)
        {
            if (v == null) return null;
            var arr = v as System.Collections.IList;
            if (arr != null && arr.Count >= 2)
                return new[] { (int)Math.Round(Convert.ToDouble(arr[0])), (int)Math.Round(Convert.ToDouble(arr[1])) };
            var s = Convert.ToString(v);
            var parts = s.Trim().Trim('[', ']', '(', ')').Split(',');
            if (parts.Length >= 2)
            {
                double x, y;
                if (double.TryParse(parts[0].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out x)
                    && double.TryParse(parts[1].Trim(), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out y))
                    return new[] { (int)Math.Round(x), (int)Math.Round(y) };
            }
            return null;
        }
    }

    internal static class Program
    {
        public const string Version = "2.1.0";
        static readonly object OutLock = new object();
        static TextWriter Out;
        static int inflight;

        public static void Emit(Dictionary<string, object> obj)
        {
            string line = Json.S.Serialize(obj);
            lock (OutLock)
            {
                Out.Write(line);
                Out.Write('\n');
                Out.Flush();
            }
        }

        public static void Log(string msg)
        {
            try { Console.Error.WriteLine("[winctl] " + msg); } catch { }
        }

        [STAThread]
        static int Main(string[] args)
        {
            // 物理像素坐标：每显示器 DPI 感知 v2，失败退回系统 DPI 感知
            try { if (!N.SetProcessDpiAwarenessContext(new IntPtr(-4))) N.SetProcessDPIAware(); }
            catch { try { N.SetProcessDPIAware(); } catch { } }

            var utf8 = new UTF8Encoding(false);
            Out = new StreamWriter(Console.OpenStandardOutput(), utf8);
            var input = new StreamReader(Console.OpenStandardInput(), utf8);

            bool selftest = Array.IndexOf(args, "--selftest") >= 0;
            bool noHooks = Array.IndexOf(args, "--no-hooks") >= 0 || selftest;
            bool noOverlay = Array.IndexOf(args, "--no-overlay") >= 0 || selftest;
            Overlay.ExcludeFromCapture = Array.IndexOf(args, "--capture-overlay") < 0;
            for (int i = 0; i < args.Length - 1; i++)
                if (args[i] == "--enabled") Guard.Enabled = args[i + 1] != "0" && args[i + 1] != "false";

            if (!noOverlay) Overlay.Start();
            if (!noHooks) Guard.Start();

            var ready = new Dictionary<string, object>();
            ready["event"] = "ready";
            ready["version"] = Version;
            ready["pid"] = System.Diagnostics.Process.GetCurrentProcess().Id;
            ready["enabled"] = Guard.Enabled;
            ready["hooks"] = Guard.HooksInstalled;
            Emit(ready);

            string line;
            while ((line = input.ReadLine()) != null)
            {
                line = line.Trim();
                if (line.Length == 0) continue;
                Dictionary<string, object> req;
                try { req = Json.S.Deserialize<Dictionary<string, object>>(line); }
                catch (Exception e)
                {
                    var bad = new Dictionary<string, object>();
                    bad["id"] = null; bad["ok"] = false; bad["code"] = "BAD_REQUEST"; bad["text"] = "请求不是合法 JSON：" + e.Message;
                    Emit(bad);
                    continue;
                }
                if (Json.Str(req, "cmd") == "shutdown") break;
                var captured = req;
                Interlocked.Increment(ref inflight);
                ThreadPool.QueueUserWorkItem(delegate { try { Handle(captured); } finally { Interlocked.Decrement(ref inflight); } });
            }
            // stdin 关闭：等正在执行的请求结束（最多 30 秒）再退出
            for (int i = 0; i < 300 && Interlocked.CompareExchange(ref inflight, 0, 0) > 0; i++) Thread.Sleep(100);
            Vision.StopHotWatch();
            PromptOverlay.CancelAll("shutdown");
            Guard.Stop();
            Overlay.Stop();
            return 0;
        }

        static void Handle(Dictionary<string, object> req)
        {
            var reply = new Dictionary<string, object>();
            object id;
            req.TryGetValue("id", out id);
            reply["id"] = id;
            string cmd = Json.Str(req, "cmd") ?? "";
            try
            {
                var r = Commands.Run(cmd, req);
                reply["ok"] = true;
                reply["text"] = r.Text;
                if (r.Data != null) reply["data"] = r.Data;
            }
            catch (ToolError te)
            {
                reply["ok"] = false;
                reply["code"] = te.Code;
                reply["text"] = te.Code + ": " + te.Message;
            }
            catch (Exception e)
            {
                reply["ok"] = false;
                reply["code"] = "UNEXPECTED";
                reply["text"] = "UNEXPECTED: " + e.GetType().Name + ": " + e.Message;
            }
            Emit(reply);
        }
    }

    internal class Result
    {
        public string Text;
        public Dictionary<string, object> Data;
        public Result(string text) { Text = text; }
        public Result(string text, Dictionary<string, object> data) { Text = text; Data = data; }
    }
}

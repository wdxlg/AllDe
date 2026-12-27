// hark-winctl: 窗口取像 + Windows 自带离线 OCR（Windows.Media.Ocr），给自绘界面（微信、启动器等）读字、按文字点击
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace AllDe.WinCtl
{
    internal class OcrWord { public string Text; public int L, T, R, B; }
    internal class OcrLine
    {
        public string Text; public List<OcrWord> Words = new List<OcrWord>(); public int L, T, R, B;
        public int Cx { get { return (L + R) / 2; } }
        public int Cy { get { return (T + B) / 2; } }
    }
    internal class OcrHit { public int Line; public string Text; public int L, T, R, B; public int Cx { get { return (L + R) / 2; } } public int Cy { get { return (T + B) / 2; } } }

    internal static class Ocr
    {
        static readonly object Lock = new object();
        static readonly Dictionary<string, OcrEngine> engines = new Dictionary<string, OcrEngine>();

        static T Await<T>(Windows.Foundation.IAsyncOperation<T> op)
        {
            if (op.Status == Windows.Foundation.AsyncStatus.Started)
            {
                using (var ev = new ManualResetEventSlim(false))
                {
                    op.Completed = delegate { try { ev.Set(); } catch { } };
                    if (op.Status == Windows.Foundation.AsyncStatus.Started && !ev.Wait(20000))
                    {
                        try { op.Cancel(); } catch { }
                        throw new ToolError("OCR_FAILED", "OCR 超时。");
                    }
                }
            }
            if (op.Status != Windows.Foundation.AsyncStatus.Completed) throw new ToolError("OCR_FAILED", "OCR 失败：" + (op.ErrorCode != null ? op.ErrorCode.Message : op.Status.ToString()));
            return op.GetResults();
        }

        public static List<string> Languages()
        {
            var l = new List<string>();
            try { foreach (var x in OcrEngine.AvailableRecognizerLanguages) l.Add(x.LanguageTag); } catch { }
            return l;
        }

        static OcrEngine Engine(string lang)
        {
            string key = lang ?? "";
            lock (engines)
            {
                OcrEngine e;
                if (engines.TryGetValue(key, out e)) return e;
                e = null;
                if (!string.IsNullOrEmpty(lang))
                {
                    try
                    {
                        var language = new Windows.Globalization.Language(lang);
                        if (OcrEngine.IsLanguageSupported(language)) e = OcrEngine.TryCreateFromLanguage(language);
                    }
                    catch { }
                }
                if (e == null) e = OcrEngine.TryCreateFromUserProfileLanguages();
                if (e == null) throw new ToolError("OCR_FAILED", "系统没有安装 OCR 语言（设置 › 时间和语言 › 语言）。");
                engines[key] = e;
                return e;
            }
        }

        // 取窗口像素：PrintWindow(PW_RENDERFULLCONTENT) 能读被遮挡的窗口；全黑（部分 GPU 界面）时退回屏幕截取
        public static Bitmap Capture(WinInfo w, out string source)
        {
            var r = w.Rect;
            int width = r.Right - r.Left, height = r.Bottom - r.Top;
            if (width <= 0 || height <= 0) throw new ToolError("NOT_VISIBLE", w.Short + " 没有可见区域（最小化了？）。");
            N.RECT full;
            N.GetWindowRect(w.Hwnd, out full);
            int fw = full.Right - full.Left, fh = full.Bottom - full.Top;
            Bitmap img = null;
            if (fw > 0 && fh > 0)
            {
                var bmp = new Bitmap(fw, fh, PixelFormat.Format32bppArgb);
                bool ok;
                using (var g = Graphics.FromImage(bmp))
                {
                    IntPtr dc = g.GetHdc();
                    try { ok = N.PrintWindow(w.Hwnd, dc, 2); }
                    finally { g.ReleaseHdc(dc); }
                }
                if (ok)
                {
                    int ox = r.Left - full.Left, oy = r.Top - full.Top;
                    var crop = new Rectangle(Math.Max(0, ox), Math.Max(0, oy), Math.Min(width, fw - Math.Max(0, ox)), Math.Min(height, fh - Math.Max(0, oy)));
                    if (crop.Width > 0 && crop.Height > 0) img = bmp.Clone(crop, PixelFormat.Format32bppArgb);
                }
                bmp.Dispose();
            }
            if (img != null && !MostlyBlack(img)) { source = "printwindow"; return img; }
            if (img != null) img.Dispose();
            var grab = new Bitmap(width, height, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(grab)) g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(width, height));
            source = "screen";
            return grab;
        }

        static bool MostlyBlack(Bitmap img)
        {
            int w = img.Width, h = img.Height;
            if (w <= 0 || h <= 0) return true;
            var bd = img.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                int dark = 0, total = 0;
                const int grid = 16;
                var row = new byte[bd.Stride];
                for (int gy = 0; gy < grid; gy++)
                {
                    int py = Math.Min(h - 1, gy * h / grid);
                    Marshal.Copy(new IntPtr(bd.Scan0.ToInt64() + (long)py * bd.Stride), row, 0, bd.Stride);
                    for (int gx = 0; gx < grid; gx++)
                    {
                        int px = Math.Min(w - 1, gx * w / grid);
                        int o = px * 4;
                        total++;
                        if (row[o] <= 8 && row[o + 1] <= 8 && row[o + 2] <= 8) dark++;
                    }
                }
                return dark >= total * 0.9;
            }
            finally { img.UnlockBits(bd); }
        }

        static bool IsWide(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            char c = s[0];
            return (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3) || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6);
        }

        // 拼行：中日韩字之间不加空格；词与词之间只有真的隔开（间距超过字高的 0.3 倍）才加空格
        static string JoinWords(List<OcrWord> words)
        {
            var sb = new System.Text.StringBuilder();
            OcrWord prev = null;
            foreach (var w in words)
            {
                if (prev != null)
                {
                    int h = Math.Max(1, Math.Max(prev.B - prev.T, w.B - w.T));
                    bool cjk = IsWide(prev.Text.Substring(prev.Text.Length - 1)) || IsWide(w.Text);
                    if (!cjk && w.L - prev.R > h * 0.3) sb.Append(' ');
                }
                sb.Append(w.Text);
                prev = w;
            }
            return sb.ToString();
        }

        public static List<OcrLine> Recognize(WinInfo w, string lang, out string usedLang, out string source)
        {
            Bitmap img = Capture(w, out source);
            try
            {
                return RecognizeBitmap(img, w.Rect.Left, w.Rect.Top, lang, out usedLang);
            }
            finally { img.Dispose(); }
        }

        // 直接对已截取的 Bitmap 做离线 OCR（避免 desktop_see annotate="ocr" 重复 PrintWindow/截屏），不释放调用方传入的 srcBmp
        public static List<OcrLine> RecognizeBitmap(Bitmap srcBmp, int originX, int originY, string lang, out string usedLang)
        {
            Bitmap img = srcBmp;
            bool ownImg = false;
            try
            {
                // 仅对中小窗口（最大边 < 1200px）适度放大到 <= 1920px 提高小字识别率；1080p 及以上直接原图识别，避免 4K 无效放大与 4x 耗时
                double scale = 1.0;
                int maxDim = Math.Max(img.Width, img.Height);
                if (maxDim > 0 && maxDim < 1200)
                {
                    scale = Math.Min(1.75, 1920.0 / maxDim);
                    int nw = Math.Max(1, (int)Math.Round(img.Width * scale));
                    int nh = Math.Max(1, (int)Math.Round(img.Height * scale));
                    var big = new Bitmap(nw, nh, PixelFormat.Format32bppArgb);
                    using (var g = Graphics.FromImage(big))
                    {
                        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
                        g.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighSpeed;
                        g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.Half;
                        g.DrawImage(img, 0, 0, nw, nh);
                    }
                    img = big;
                    ownImg = true;
                }
                int wpx = img.Width, hpx = img.Height;
                if (Math.Max(wpx, hpx) > OcrEngine.MaxImageDimension)
                    throw new ToolError("OCR_FAILED", "窗口太大（" + wpx + "x" + hpx + "），超过 OCR 上限 " + OcrEngine.MaxImageDimension + "。");
                var bd = img.LockBits(new Rectangle(0, 0, wpx, hpx), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                var bytes = new byte[bd.Stride * hpx];
                Marshal.Copy(bd.Scan0, bytes, 0, bytes.Length);
                img.UnlockBits(bd);
                var writer = new DataWriter();
                writer.WriteBytes(bytes);
                IBuffer buf = writer.DetachBuffer();
                OcrResult res;
                lock (Lock)
                {
                    var sb = SoftwareBitmap.CreateCopyFromBuffer(buf, BitmapPixelFormat.Bgra8, wpx, hpx, BitmapAlphaMode.Premultiplied);
                    var engine = Engine(lang);
                    usedLang = engine.RecognizerLanguage.LanguageTag;
                    res = Await(engine.RecognizeAsync(sb));
                    sb.Dispose();
                }
                var lines = new List<OcrLine>();
                foreach (var ln in res.Lines)
                {
                    var line = new OcrLine();
                    foreach (var wd in ln.Words)
                    {
                        var b = wd.BoundingRect;
                        var ow = new OcrWord();
                        ow.Text = wd.Text;
                        ow.L = (int)Math.Round(originX + b.X / scale); ow.T = (int)Math.Round(originY + b.Y / scale);
                        ow.R = (int)Math.Round(originX + (b.X + b.Width) / scale); ow.B = (int)Math.Round(originY + (b.Y + b.Height) / scale);
                        line.Words.Add(ow);
                    }
                    if (line.Words.Count == 0) continue;
                    line.L = int.MaxValue; line.T = int.MaxValue; line.R = int.MinValue; line.B = int.MinValue;
                    foreach (var ow in line.Words) { line.L = Math.Min(line.L, ow.L); line.T = Math.Min(line.T, ow.T); line.R = Math.Max(line.R, ow.R); line.B = Math.Max(line.B, ow.B); }
                    line.Text = JoinWords(line.Words);
                    lines.Add(line);
                }
                lines.Sort(delegate (OcrLine a, OcrLine b)
                {
                    int c = (a.T / 8).CompareTo(b.T / 8);
                    return c != 0 ? c : a.L.CompareTo(b.L);
                });
                return lines;
            }
            finally { if (ownImg) img.Dispose(); }
        }

        static string Fold(string s)
        {
            var sb = new System.Text.StringBuilder();
            foreach (var c in s ?? "") if (!char.IsWhiteSpace(c)) sb.Append(char.ToLower(c, CultureInfo.InvariantCulture));
            return sb.ToString();
        }

        // 每一处出现 query 的位置（跨词匹配，忽略空白与大小写）
        public static List<OcrHit> Find(List<OcrLine> lines, string query)
        {
            var hits = new List<OcrHit>();
            string q = Fold(query);
            if (q.Length == 0) return hits;
            for (int li = 0; li < lines.Count; li++)
            {
                var ln = lines[li];
                var chars = new System.Text.StringBuilder();
                var owner = new List<int>();
                for (int wi = 0; wi < ln.Words.Count; wi++)
                    foreach (var c in Fold(ln.Words[wi].Text)) { chars.Append(c); owner.Add(wi); }
                string stream = chars.ToString();
                int start = stream.IndexOf(q, StringComparison.Ordinal);
                while (start >= 0)
                {
                    var h = new OcrHit();
                    h.Line = li; h.Text = ln.Text;
                    h.L = int.MaxValue; h.T = int.MaxValue; h.R = int.MinValue; h.B = int.MinValue;
                    for (int i = start; i < start + q.Length; i++)
                    {
                        var wd = ln.Words[owner[i]];
                        h.L = Math.Min(h.L, wd.L); h.T = Math.Min(h.T, wd.T); h.R = Math.Max(h.R, wd.R); h.B = Math.Max(h.B, wd.B);
                    }
                    hits.Add(h);
                    start = stream.IndexOf(q, start + 1, StringComparison.Ordinal);
                }
            }
            return hits;
        }
    }
}

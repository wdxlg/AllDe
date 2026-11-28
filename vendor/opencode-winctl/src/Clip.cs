// hark-winctl: 剪贴板读写；发文字用的“私有剪贴板”（不进 Win+V 历史与云剪贴板，用完恢复原内容）
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace OpenCode.WinCtl
{
    internal static class Clip
    {
        static bool Open()
        {
            for (int i = 0; i < 40; i++) { if (N.OpenClipboard(IntPtr.Zero)) return true; Thread.Sleep(25); }
            return false;
        }

        static IntPtr Alloc(byte[] data)
        {
            IntPtr h = N.GlobalAlloc(N.GMEM_MOVEABLE, new UIntPtr((uint)Math.Max(1, data.Length)));
            if (h == IntPtr.Zero) return h;
            IntPtr p = N.GlobalLock(h);
            Marshal.Copy(data, 0, p, data.Length);
            N.GlobalUnlock(h);
            return h;
        }

        static byte[] TextBytes(string s)
        {
            var b = System.Text.Encoding.Unicode.GetBytes(s ?? "");
            var z = new byte[b.Length + 2];
            Buffer.BlockCopy(b, 0, z, 0, b.Length);
            return z;
        }

        public static string GetText()
        {
            if (!Open()) throw new ToolError("CLIPBOARD_BUSY", "剪贴板被其他程序占用。");
            try
            {
                if (!N.IsClipboardFormatAvailable(N.CF_UNICODETEXT)) return null;
                IntPtr h = N.GetClipboardData(N.CF_UNICODETEXT);
                if (h == IntPtr.Zero) return null;
                IntPtr p = N.GlobalLock(h);
                try { return Marshal.PtrToStringUni(p); }
                finally { N.GlobalUnlock(h); }
            }
            finally { N.CloseClipboard(); }
        }

        public static void SetText(string text)
        {
            if (!Open()) throw new ToolError("CLIPBOARD_BUSY", "剪贴板被其他程序占用。");
            try
            {
                N.EmptyClipboard();
                IntPtr h = Alloc(TextBytes(text));
                if (N.SetClipboardData(N.CF_UNICODETEXT, h) == IntPtr.Zero) { N.GlobalFree(h); throw new ToolError("CLIPBOARD_BUSY", "写剪贴板失败。"); }
            }
            finally { N.CloseClipboard(); }
        }

        // ---- 私有剪贴板 ----
        public class Saved
        {
            public List<KeyValuePair<uint, byte[]>> Items = new List<KeyValuePair<uint, byte[]>>();
            public int Skipped;
        }

        static readonly HashSet<uint> NotCopyable = new HashSet<uint> { 2, 3, 9, 14, 0x80, 0x82, 0x8E }; // GDI 句柄 / 所有者绘制

        public static Saved Save()
        {
            if (!Open()) return null;
            var s = new Saved();
            try
            {
                uint fmt = 0;
                while ((fmt = N.EnumClipboardFormats(fmt)) != 0)
                {
                    if (NotCopyable.Contains(fmt)) { s.Skipped++; continue; }
                    try
                    {
                        IntPtr h = N.GetClipboardData(fmt);
                        if (h == IntPtr.Zero) { s.Skipped++; continue; }
                        int size = (int)N.GlobalSize(h).ToUInt64();
                        IntPtr p = N.GlobalLock(h);
                        if (p == IntPtr.Zero || size <= 0) { s.Skipped++; continue; }
                        var data = new byte[size];
                        Marshal.Copy(p, data, 0, size);
                        N.GlobalUnlock(h);
                        s.Items.Add(new KeyValuePair<uint, byte[]>(fmt, data));
                    }
                    catch { s.Skipped++; }
                }
            }
            finally { N.CloseClipboard(); }
            return s;
        }

        public static bool PutPrivate(string text)
        {
            if (!Open()) return false;
            try
            {
                N.EmptyClipboard();
                N.SetClipboardData(N.CF_UNICODETEXT, Alloc(TextBytes(text)));
                var zero = new byte[4];
                N.SetClipboardData(N.RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing"), Alloc(new byte[] { 0 }));
                N.SetClipboardData(N.RegisterClipboardFormat("CanIncludeInClipboardHistory"), Alloc(zero));
                N.SetClipboardData(N.RegisterClipboardFormat("CanUploadToCloudClipboard"), Alloc(zero));
                return true;
            }
            finally { N.CloseClipboard(); }
        }

        public static bool Restore(Saved s)
        {
            if (s == null || !Open()) return false;
            try
            {
                N.EmptyClipboard();
                foreach (var kv in s.Items)
                {
                    IntPtr h = Alloc(kv.Value);
                    if (N.SetClipboardData(kv.Key, h) == IntPtr.Zero) { N.GlobalFree(h); s.Skipped++; }
                }
                return true;
            }
            finally { N.CloseClipboard(); }
        }
    }
}

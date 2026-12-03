// AllDe: replace the main icon group of a Windows .exe with the icons from an .ico file.
// Usage: set-exe-icon.exe <target.exe> <icon.ico>
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

static class SetExeIcon
{
    const uint LOAD_LIBRARY_AS_DATAFILE = 0x2;
    static readonly IntPtr RT_ICON = (IntPtr)3, RT_GROUP_ICON = (IntPtr)14;

    delegate bool EnumNameProc(IntPtr h, IntPtr type, IntPtr name, IntPtr param);
    delegate bool EnumLangProc(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr param);

    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string f, IntPtr h, uint flags);
    [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr h);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool EnumResourceNames(IntPtr h, IntPtr type, EnumNameProc cb, IntPtr p);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern bool EnumResourceLanguages(IntPtr h, IntPtr type, IntPtr name, EnumLangProc cb, IntPtr p);
    [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr FindResourceEx(IntPtr h, IntPtr type, IntPtr name, ushort lang);
    [DllImport("kernel32")] static extern IntPtr LoadResource(IntPtr h, IntPtr res);
    [DllImport("kernel32")] static extern IntPtr LockResource(IntPtr h);
    [DllImport("kernel32")] static extern uint SizeofResource(IntPtr h, IntPtr res);
    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string f, bool del);
    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint len);
    [DllImport("kernel32", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);

    static int Main(string[] a)
    {
        if (a.Length != 2) { Console.Error.WriteLine("usage: set-exe-icon <exe> <ico>"); return 2; }
        string exe = a[0];
        byte[] ico = File.ReadAllBytes(a[1]);
        int count = BitConverter.ToUInt16(ico, 4);

        // Find the first icon group (the one Explorer shows) and its language, and the RT_ICON ids it uses.
        IntPtr groupName = IntPtr.Zero; ushort lang = 1033; string groupStr = null; var oldIds = new List<ushort>();
        IntPtr lib = LoadLibraryEx(exe, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
        if (lib == IntPtr.Zero) { Console.Error.WriteLine("cannot load " + exe); return 1; }
        EnumResourceNames(lib, RT_GROUP_ICON, (h, t, n, p) => {
            if (((long)n >> 16) == 0) groupName = n; else { groupStr = Marshal.PtrToStringUni(n); }
            return false;
        }, IntPtr.Zero);
        if (groupName == IntPtr.Zero && groupStr == null) { FreeLibrary(lib); Console.Error.WriteLine("no icon group"); return 1; }
        IntPtr gname = groupName != IntPtr.Zero ? groupName : Marshal.StringToHGlobalUni(groupStr);
        EnumResourceLanguages(lib, RT_GROUP_ICON, gname, (h, t, n, l, p) => { lang = l; return false; }, IntPtr.Zero);
        IntPtr r = FindResourceEx(lib, RT_GROUP_ICON, gname, lang);
        if (r != IntPtr.Zero) {
            uint sz = SizeofResource(lib, r); byte[] g = new byte[sz];
            Marshal.Copy(LockResource(LoadResource(lib, r)), g, 0, (int)sz);
            int n = BitConverter.ToUInt16(g, 4);
            for (int i = 0; i < n; i++) oldIds.Add(BitConverter.ToUInt16(g, 6 + i * 14 + 12));
        }
        FreeLibrary(lib);

        IntPtr up = BeginUpdateResource(exe, false);
        if (up == IntPtr.Zero) { Console.Error.WriteLine("BeginUpdateResource failed " + Marshal.GetLastWin32Error()); return 1; }
        foreach (ushort id in oldIds) UpdateResource(up, RT_ICON, (IntPtr)id, lang, null, 0);

        var grp = new MemoryStream(); var w = new BinaryWriter(grp);
        w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)count);
        for (int i = 0; i < count; i++)
        {
            int e = 6 + i * 16;
            uint size = BitConverter.ToUInt32(ico, e + 8), off = BitConverter.ToUInt32(ico, e + 12);
            byte[] img = new byte[size]; Array.Copy(ico, off, img, 0, size);
            ushort id = (ushort)(i + 1);
            if (!UpdateResource(up, RT_ICON, (IntPtr)id, lang, img, size)) { Console.Error.WriteLine("RT_ICON failed"); EndUpdateResource(up, true); return 1; }
            w.Write(ico, e, 12); w.Write(id);
        }
        byte[] gd = grp.ToArray();
        if (!UpdateResource(up, RT_GROUP_ICON, gname, lang, gd, (uint)gd.Length)) { Console.Error.WriteLine("RT_GROUP_ICON failed"); EndUpdateResource(up, true); return 1; }
        if (!EndUpdateResource(up, false)) { Console.Error.WriteLine("EndUpdateResource failed " + Marshal.GetLastWin32Error()); return 1; }
        Console.WriteLine("icon replaced: group=" + (groupStr ?? ((long)groupName).ToString()) + " lang=" + lang + " images=" + count + " removed=" + oldIds.Count);
        return 0;
    }
}

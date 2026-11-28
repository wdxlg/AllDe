// hark-winctl: AI 桌面控制开关与“让用户优先”
// - Ctrl+Shift+Alt+Backspace：切换 AI 桌面控制开关（只吞掉这一次 Backspace，其余键鼠一律放行，不拦截用户输入）
// - 用户有物理键鼠输入时，输入类操作每一步前先等用户静止 3 秒；连续 60 秒不静止返回 USER_ACTIVE
// - 低级钩子只记录时间戳，绝不等待其他线程
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace OpenCode.WinCtl
{
    internal static class Guard
    {
        public static volatile bool Enabled = true;
        public static volatile bool HooksInstalled;
        public const int IdleMs = 3000;
        public const int MaxWaitMs = 60000;

        static readonly Stopwatch Clock = Stopwatch.StartNew();
        public static long Now { get { return Clock.ElapsedMilliseconds; } }

        static long lastPhysical = -100000;
        public static long LastPhysical { get { return Interlocked.Read(ref lastPhysical); } }
        public static long IdleFor { get { return Now - LastPhysical; } }

        // 自己用 SetCursorPos 校正光标时，钩子会看到一条不带注入标记的移动：按坐标 + 时间窗忽略它
        static int expectX = int.MinValue, expectY = int.MinValue;
        static long expectUntil;
        public static void ExpectSelfMove(int x, int y) { expectX = x; expectY = y; expectUntil = Now + 250; }

        static Thread hookThread;
        static uint hookThreadId;
        static IntPtr kbHook = IntPtr.Zero, msHook = IntPtr.Zero;
        static N.HookProc kbProc, msProc; // 防止委托被回收
        static bool ctrl, shift, alt, swallowBackUp, backDown;
        static int mouseDownMask;

        public static void Start()
        {
            var ready = new ManualResetEvent(false);
            hookThread = new Thread(delegate ()
            {
                hookThreadId = N.GetCurrentThreadId();
                kbProc = KeyProc;
                msProc = MouseProc;
                IntPtr mod = N.GetModuleHandle(null);
                kbHook = N.SetWindowsHookEx(13, kbProc, mod, 0);
                msHook = N.SetWindowsHookEx(14, msProc, mod, 0);
                HooksInstalled = kbHook != IntPtr.Zero && msHook != IntPtr.Zero;
                if (!HooksInstalled) Program.Log("低级键鼠钩子安装失败：" + Marshal.GetLastWin32Error());
                ready.Set();
                N.MSG msg;
                while (N.GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
                {
                    N.TranslateMessage(ref msg);
                    N.DispatchMessage(ref msg);
                }
                if (kbHook != IntPtr.Zero) N.UnhookWindowsHookEx(kbHook);
                if (msHook != IntPtr.Zero) N.UnhookWindowsHookEx(msHook);
                HooksInstalled = false;
            });
            hookThread.IsBackground = true;
            hookThread.Name = "winctl-hooks";
            hookThread.Start();
            ready.WaitOne(3000);
        }

        public static void Stop()
        {
            if (hookThreadId != 0) N.PostThreadMessage(hookThreadId, 0x0012, IntPtr.Zero, IntPtr.Zero);
        }

        static IntPtr KeyProc(int code, IntPtr wParam, IntPtr lParam)
        {
            if (code >= 0)
            {
                try
                {
                    var k = (N.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(N.KBDLLHOOKSTRUCT));
                    if ((k.flags & 0x10) == 0) // 非注入：用户的物理按键
                    {
                        Interlocked.Exchange(ref lastPhysical, Now);
                        int msg = wParam.ToInt32();
                        bool down = msg == 0x100 || msg == 0x104;
                        uint vk = k.vkCode;
                        if (vk == 0x11 || vk == 0xA2 || vk == 0xA3) ctrl = down;
                        else if (vk == 0x10 || vk == 0xA0 || vk == 0xA1) shift = down;
                        else if (vk == 0x12 || vk == 0xA4 || vk == 0xA5) alt = down;
                        else if (vk == 0x08)
                        {
                            if (down)
                            {
                                bool repeat = backDown;
                                backDown = true;
                                if (ctrl && shift && alt)
                                {
                                    swallowBackUp = true;
                                    if (!repeat) ThreadPool.QueueUserWorkItem(delegate { Toggle(); });
                                    return new IntPtr(1); // 只吞掉这一次组合键里的 Backspace
                                }
                            }
                            else
                            {
                                backDown = false;
                                if (swallowBackUp) { swallowBackUp = false; return new IntPtr(1); }
                            }
                        }
                    }
                }
                catch { }
            }
            return N.CallNextHookEx(kbHook, code, wParam, lParam);
        }

        static IntPtr MouseProc(int code, IntPtr wParam, IntPtr lParam)
        {
            if (code >= 0)
            {
                try
                {
                    var m = (N.MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(N.MSLLHOOKSTRUCT));
                    if ((m.flags & 0x3) == 0) // 非注入
                    {
                        int msg = wParam.ToInt32();
                        bool self = msg == 0x200 && m.pt.X == expectX && m.pt.Y == expectY && Now <= expectUntil;
                        if (!self)
                        {
                            Interlocked.Exchange(ref lastPhysical, Now);
                            if (msg == 0x201) mouseDownMask |= 1; else if (msg == 0x202) mouseDownMask &= ~1;
                            else if (msg == 0x204) mouseDownMask |= 2; else if (msg == 0x205) mouseDownMask &= ~2;
                            else if (msg == 0x207) mouseDownMask |= 4; else if (msg == 0x208) mouseDownMask &= ~4;
                        }
                    }
                }
                catch { }
            }
            return N.CallNextHookEx(msHook, code, wParam, lParam);
        }

        public static void Toggle() { SetEnabled(!Enabled, "hotkey"); }

        public static void SetEnabled(bool on, string source)
        {
            Enabled = on;
            var ev = new System.Collections.Generic.Dictionary<string, object>();
            ev["event"] = "control";
            ev["enabled"] = on;
            ev["source"] = source;
            Program.Emit(ev);
            Overlay.ShowToggle(on);
        }

        static bool PhysicalButtonHeld()
        {
            if (mouseDownMask == 0) return false;
            // 漏掉抬起消息时以实际按键状态为准
            bool any = (N.GetAsyncKeyState(0x01) & 0x8000) != 0 || (N.GetAsyncKeyState(0x02) & 0x8000) != 0 || (N.GetAsyncKeyState(0x04) & 0x8000) != 0;
            if (!any) mouseDownMask = 0;
            return any;
        }

        public static void RequireEnabled()
        {
            if (!Enabled)
            {
                Overlay.ShowToggle(false);
                throw new ToolError("CONTROL_OFF", "AI 桌面控制已被用户用 Ctrl+Shift+Alt+Backspace 关闭；用户再按一次才会恢复。不要重试，请告诉用户。");
            }
        }

        // 每个输入步骤之前调用：等用户静止 3 秒；60 秒内仍在操作则返回 USER_ACTIVE
        public static void WaitForUser()
        {
            RequireEnabled();
            if (!HooksInstalled) return;
            long start = Now;
            bool showed = false;
            while (true)
            {
                RequireEnabled();
                if (IdleFor >= IdleMs && !PhysicalButtonHeld()) break;
                if (Now - start >= MaxWaitMs)
                {
                    Overlay.SetWaiting(false);
                    throw new ToolError("USER_ACTIVE", "用户一直在使用键鼠（60 秒内没有静止 3 秒），本步未执行。稍后再试，或先问用户。");
                }
                if (!showed) { Overlay.SetWaiting(true); showed = true; }
                Thread.Sleep(100);
            }
            if (showed) Overlay.SetWaiting(false);
        }
    }
}

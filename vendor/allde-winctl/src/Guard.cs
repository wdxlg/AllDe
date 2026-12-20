// hark-winctl v2 (Skydive Engine): AI 桌面控制开关、双击 Esc 急停、快速让行与批处理即时接管
// - Ctrl+Shift+Alt+Backspace：全局切换 AI 桌面控制开关（只吞掉这一次 Backspace，其余键鼠一律放行）
// - 连按两次 Esc（450ms 内）：当 AI 正在操作时立刻暂停控制并中断当前动作；当屏幕有引导标注时清除标注
// - 用户有物理键鼠输入时，输入类操作前先等用户静止 1.5 秒；连续 60 秒不静止返回 USER_ACTIVE
// - 批处理（desktop_act）执行期间，如用户物理按键、点击或大幅移动鼠标（>28px），立刻中断并交还控制权（USER_INTERRUPTED）
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

namespace AllDe.WinCtl
{
    internal static class Guard
    {
        public static volatile bool Enabled = true;
        public static volatile bool HooksInstalled;
        public static volatile bool VoiceHold;
        public static volatile bool InBatch;
        static long voiceHoldUntil;
        public const int IdleMs = 200;
        public const int MaxWaitMs = 60000;

        public static void SetVoiceHold(bool hold, int maxMs)
        {
            VoiceHold = hold;
            Interlocked.Exchange(ref voiceHoldUntil, hold ? Now + Math.Max(500, Math.Min(20000, maxMs)) : 0);
            Overlay.SetVoiceListening(hold);
            if (hold) ActionStage.Clear();
            var ev = new System.Collections.Generic.Dictionary<string, object>();
            ev["event"] = "voice_hold";
            ev["hold"] = hold;
            Program.Emit(ev);
        }

        public static bool IsVoiceHeld
        {
            get
            {
                if (!VoiceHold) return false;
                if (Now >= Interlocked.Read(ref voiceHoldUntil))
                {
                    VoiceHold = false;
                    Overlay.SetVoiceListening(false);
                    return false;
                }
                return true;
            }
        }

        static readonly Stopwatch Clock = Stopwatch.StartNew();
        public static long Now { get { return Clock.ElapsedMilliseconds; } }

        static long lastPhysical = -100000;
        static long lastPhysicalInput = -100000; // 物理按键或鼠标点击
        static long lastPhysicalMove = -100000;
        static int lastPhysMoveX, lastPhysMoveY;
        public static long LastPhysical { get { return Interlocked.Read(ref lastPhysical); } }
        public static long IdleFor { get { return Now - LastPhysical; } }

        // 自己用 SetCursorPos / SendInput 移动光标时，记录预期坐标 + 时间窗避免误判为用户抢占
        static int expectX = int.MinValue, expectY = int.MinValue;
        static long expectUntil;
        public static void ExpectSelfMove(int x, int y)
        {
            expectX = x; expectY = y;
            Interlocked.Exchange(ref expectUntil, Now + 300);
        }

        // 批处理接管检测基准
        static long batchStartAt;
        static int batchRefX, batchRefY;
        public static void BeginBatch()
        {
            N.POINT pt;
            if (N.GetCursorPos(out pt)) { batchRefX = pt.X; batchRefY = pt.Y; }
            Interlocked.Exchange(ref batchStartAt, Now);
            InBatch = true;
        }

        public static void EndBatch()
        {
            InBatch = false;
        }

        public static void UpdateBatchCursor(int x, int y)
        {
            batchRefX = x; batchRefY = y;
            ExpectSelfMove(x, y);
        }

        public static void CheckBatchInterrupt(int completedSteps, int totalSteps)
        {
            if (!Enabled)
            {
                Overlay.ShowToggle(false);
                throw new ToolError("USER_INTERRUPTED", "用户已暂停 AI 桌面控制（已完成 " + completedSteps + "/" + totalSteps + " 步）。不要重试，请先询问用户。");
            }
            if (IsVoiceHeld)
            {
                ActionStage.Clear();
                throw new ToolError("VOICE_BARGE_IN", "检测到用户开口说话插话（已完成 " + completedSteps + "/" + totalSteps + " 步），已暂停剩余动作并等待新语音指令。");
            }
            if (!HooksInstalled) return;
            long started = Interlocked.Read(ref batchStartAt);
            long inp = Interlocked.Read(ref lastPhysicalInput);
            if (inp > started)
            {
                Overlay.ShowInterrupted();
                throw new ToolError("USER_INTERRUPTED", "检测到用户物理键鼠操作，已立即中断并交还控制权（已完成 " + completedSteps + "/" + totalSteps + " 步）。不要自动重试，请先看屏幕或询问用户。");
            }
            long mv = Interlocked.Read(ref lastPhysicalMove);
            if (mv > started && mv > Interlocked.Read(ref expectUntil))
            {
                int dx = lastPhysMoveX - batchRefX;
                int dy = lastPhysMoveY - batchRefY;
                if (dx * dx + dy * dy > 28 * 28)
                {
                    Overlay.ShowInterrupted();
                    throw new ToolError("USER_INTERRUPTED", "检测到用户移动鼠标接管，已立即中断剩余步骤（已完成 " + completedSteps + "/" + totalSteps + " 步）。");
                }
            }
        }

        static Thread hookThread;
        static uint hookThreadId;
        static IntPtr kbHook = IntPtr.Zero, msHook = IntPtr.Zero;
        static N.HookProc kbProc, msProc; // 防止委托被回收
        static bool ctrl, shift, alt, swallowBackUp, backDown, escDown;
        static long lastEscDown = -10000;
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
                        long now = Now;
                        Interlocked.Exchange(ref lastPhysical, now);
                        int msg = wParam.ToInt32();
                        bool down = msg == 0x100 || msg == 0x104;
                        if (down) Interlocked.Exchange(ref lastPhysicalInput, now);
                        uint vk = k.vkCode;
                        if (vk == 0x11 || vk == 0xA2 || vk == 0xA3) ctrl = down;
                        else if (vk == 0x10 || vk == 0xA0 || vk == 0xA1) shift = down;
                        else if (vk == 0x12 || vk == 0xA4 || vk == 0xA5) alt = down;
                        else if (vk == 0x1B) // Esc：连按两次急停 AI 或清除引导标注
                        {
                            if (down)
                            {
                                if (!escDown)
                                {
                                    escDown = true;
                                    if (now - lastEscDown <= 450)
                                    {
                                        lastEscDown = -10000;
                                        if (Overlay.IsActingNow)
                                        {
                                            ThreadPool.QueueUserWorkItem(delegate
                                            {
                                                Overlay.ClearGuide();
                                                SetEnabled(false, "double_esc");
                                            });
                                        }
                                        else if (PromptOverlay.HasActive)
                                        {
                                            ThreadPool.QueueUserWorkItem(delegate { PromptOverlay.CancelAll("esc"); });
                                        }
                                        else if (Overlay.HasGuideNow)
                                        {
                                            ThreadPool.QueueUserWorkItem(delegate { Overlay.ClearGuide(); });
                                        }
                                    }
                                    else
                                    {
                                        lastEscDown = now;
                                    }
                                }
                            }
                            else escDown = false;
                        }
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
                        long now = Now;
                        int msg = wParam.ToInt32();
                        bool self = msg == 0x200 && Math.Abs(m.pt.X - expectX) <= 2 && Math.Abs(m.pt.Y - expectY) <= 2 && now <= Interlocked.Read(ref expectUntil);
                        if (!self)
                        {
                            Interlocked.Exchange(ref lastPhysical, now);
                            if (msg == 0x200)
                            {
                                lastPhysMoveX = m.pt.X;
                                lastPhysMoveY = m.pt.Y;
                                Interlocked.Exchange(ref lastPhysicalMove, now);
                            }
                            else if (msg == 0x201 || msg == 0x204 || msg == 0x207 || msg == 0x20A || msg == 0x20E)
                            {
                                Interlocked.Exchange(ref lastPhysicalInput, now);
                            }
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
            bool any = (N.GetAsyncKeyState(0x01) & 0x8000) != 0 || (N.GetAsyncKeyState(0x02) & 0x8000) != 0 || (N.GetAsyncKeyState(0x04) & 0x8000) != 0;
            if (!any) mouseDownMask = 0;
            return any;
        }

        public static void RequireEnabled()
        {
            if (!Enabled)
            {
                Overlay.ShowToggle(false);
                throw new ToolError("CONTROL_OFF", "AI 桌面控制已被用户暂停（连按 Esc 或 Ctrl+Shift+Alt+Backspace）；需用户按 Ctrl+Shift+Alt+Backspace 恢复。不要重试，请告诉用户。");
            }
        }

        // 每个输入步骤之前调用：等用户静止 0.2 秒（批处理内部已在入口检查过且每步有 CheckBatchInterrupt，不重复阻塞）；60 秒内仍在操作则返回 USER_ACTIVE
        public static void WaitForUser()
        {
            RequireEnabled();
            if (!HooksInstalled) return;
            if (InBatch && !IsVoiceHeld && !PhysicalButtonHeld()) return;
            long start = Now;
            bool showed = false;
            while (true)
            {
                RequireEnabled();
                if (IsVoiceHeld)
                {
                    if (showed) Overlay.SetWaiting(false);
                    ActionStage.Clear();
                    throw new ToolError("VOICE_BARGE_IN", "用户正在语音说话插话，当前动作已暂停以听取新指令。");
                }
                if (IdleFor >= IdleMs && !PhysicalButtonHeld()) break;
                if (Now - start >= MaxWaitMs)
                {
                    Overlay.SetWaiting(false);
                    throw new ToolError("USER_ACTIVE", "用户一直在使用键鼠（60 秒内没有静止 0.2 秒），本步未执行。稍后再试，或先问用户。");
                }
                if (!showed) { Overlay.SetWaiting(true); showed = true; }
                Thread.Sleep(25);
            }
            if (showed) Overlay.SetWaiting(false);
        }
    }
}

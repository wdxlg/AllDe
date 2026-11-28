# opencode-winctl（hark-winctl）

OpenCode 自带的 Windows 桌面控制助手，取代原来的外部 MCP「Windows-MCP」（Python + uvx）。

- 源码：`src/*.cs`（C# 5，只用 Windows 自带的 .NET Framework 4.x：WinForms、UIAutomationClient、Windows.Media.Ocr）。
- 编译：`node vendor/opencode-winctl/build.cjs`（调用 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`，需要 .NET Framework 引用程序集的 Facades）。
  产物 `bin/opencode-winctl.exe` 随源码保存；`scripts/build-recovered.cjs` 只把它复制到 `extensions/opencode/runtime/winctl/`，不编译。
- 协议：stdin/stdout 每行一个 JSON。请求 `{"id":1,"cmd":"desktop_windows",...参数}`，回复 `{"id":1,"ok":true,"text":"...","data":{...}}`
  或 `{"id":1,"ok":false,"code":"USER_ACTIVE","text":"..."}`；事件行 `{"event":"ready"|"control",...}`。stdin 关闭即退出。
- 扩展侧：`recovered/shared/desktop-control.mjs`（工具定义 + 进程管理），登记在 `module-0030` 的文件工具表里，名字为 `desktop_*`。

## 行为
- **Ctrl+Shift+Alt+Backspace**：切换 AI 桌面控制开关（只吞掉这一次 Backspace，其余键鼠一律放行）。关闭后输入类工具返回 `CONTROL_OFF`。
- 用户有物理键鼠输入时，输入类操作每一步前先等用户静止 3 秒；60 秒内仍不静止返回 `USER_ACTIVE`。不拦截用户键鼠。
- 界面（VS Code 深色风格）：AI 操作时屏幕细边框 + 顶部角标（含「Ctrl+Shift+Alt+Backspace 停止」）、点击处小圆点、暂停状态。
  窗口均为 `WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST`，并用 `WDA_EXCLUDEFROMCAPTURE` 排除在截图之外。
- 自检参数：`--selftest`（不装钩子、不显示界面）、`--capture-overlay`（界面可被截图，便于检查）、命令 `overlay_test`。

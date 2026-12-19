# allde-winctl v2（Skydive Engine）

AllDe 新一代原生 Windows 桌面感知、视觉引导与低延迟操控助手。

- 源码：`src/*.cs`（C# 5，只用 Windows 自带的 .NET Framework 4.x：WinForms、UIAutomationClient、Windows.Media.Ocr，零外部依赖）。
- 编译：`node vendor/allde-winctl/build.cjs`（调用 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`）。
  产物 `bin/allde-winctl.exe` 随源码保存；`scripts/build-recovered.cjs` 只把它复制到 `extensions/allde/runtime/winctl/`，不编译。
- 协议：stdin/stdout 每行一个 JSON。请求 `{"id":1,"cmd":"desktop_see",...}`，回复 `{"id":1,"ok":true,"text":"...","data":{...}}`
  或 `{"id":1,"ok":false,"code":"USER_INTERRUPTED","text":"..."}`；事件行 `{"event":"ready"|"control",...}`。stdin 关闭即退出。
- 扩展侧：`recovered/shared/desktop-control.mjs`（8 个精简高能工具定义 + 多模态图像包装 + 进程管理），登记在 `module-0030` 文件工具表里：
  - **查看 / 引导（screen 权限）**：`desktop_see`（零依赖截图 + Set-of-Mark UIA/OCR/坐标网格标注 + 帧变化检测）、`desktop_inspect`（controls/text/tree/ocr/windows/status + query 过滤）、`desktop_guide`（屏幕透明高亮框/箭头/聚光环/步骤横幅）、`desktop_wait`（含 `screen_change` / `screen_stable`）
  - **操控（desktop 权限）**：`desktop_act`（1～30 步低延迟复合动作流水线 + 实时进度条 + 操作后自动附带 `after_see` 截图）、`desktop_uia`（后台控件操作不动鼠标）、`desktop_send_text`（私有剪贴板安全发送 + 回读核对）、`desktop_app`（应用启动 / 窗口管理 / WM_CLOSE / 剪贴板）

## 交互与安全守卫
- **连按两次 Esc（450ms 内）**：AI 正在操作电脑时立刻暂停控制并中断剩余步骤；有 `desktop_guide` 标注时立刻清除标注。
- **Ctrl+Shift+Alt+Backspace**：全局切换 AI 桌面控制开关（只吞掉这一次 Backspace，其余键鼠一律放行）。
- **用户优先与即时接管**：用户正在使用键鼠时先等静止 1.5 秒；`desktop_act` 批处理期间检测到用户物理按键、点击或大幅移动鼠标（>28px）立即中断并返回 `USER_INTERRUPTED`。
- **界面**：逐像素透明分层窗口（`WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST` + `WDA_EXCLUDEFROMCAPTURE`），不抢焦点、鼠标穿透、不进入截图。
- 自检参数：`--selftest`（不装钩子、不显示界面）、`--no-hooks`、`--capture-overlay`（界面可被截图）。

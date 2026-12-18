# 让一台服务器常驻一个 AllDe 工作台

常驻工作台运行的是桌面程序、原生 Chat 和扩展宿主。手机、电脑进入同一个 `/web/?lite=1`，它们不是运行任务的进程。用网页发起新任务；现有 SSH 窗口或本机尚未完成的回合不能搬过来。旧的「SSH 一键部署」只安装文件服务及远程扩展，不安装这里的桌面运行环境。

## 1 · 在桌面运行版目录导出

在包含 `AllDe.exe`、`ALLDE-RELEASE.json` 的目录用 Node.js 22 执行一条命令。选**尚不存在**的目标，保留完整目录结构，私下传到自己的服务器。只使用经授权的运行环境，不上传本机 data、用户目录或凭据。导出失败请勿部署半成品。

```text
node cloud-server/resident/export.cjs windows D:/AllDe-Windows-Kit
node cloud-server/resident/export.cjs linux D:/AllDe-Linux-Kit
```

- Windows Server 桌面体验：推荐。直接使用 Windows 导出目录，普通专用账号，需有交互桌面及 Node.js 22。不是 Session 0 系统服务。
- Linux x64 / arm64：适配路径，非现成 Linux 安装包。自行提供可信且可合法使用的同版本、同架构 Linux **桌面**基础目录（版本取导出包 `resources/app/package.json`，不是 AllDe 发布号），带 Electron、原生模块、系统图形库、沙箱和密钥环。不能用 Windows DLL、Server 或纯浏览器版替代。以非 root 用户在导出目录运行 `node cloud-server/resident/assemble-linux.cjs /path/to/linux-desktop "$HOME/allde-resident"`，切换到新组装目录。不要关闭沙箱；缺少平台依赖时先补齐。Windows 桌面控制、专用二进制与本机外设不能保证在 Linux 上可用。

## 2 · 在服务器配置一次

在导出或组装好的**程序根目录**运行。项目必须在服务器上存在，放在独立目录，不能包含程序目录或常驻配置；示例路径和域名需要替换。一个服务器账号只配置一个工作台。以下两种方式任选其一：

```text
node cloud-server/resident/host.cjs init D:/Projects/MyApp 17891 https://ide.example.com
node cloud-server/resident/host.cjs init /srv/projects/myapp 17891
```

在账号主目录 `.allde-resident` 中生成 `host.json`、`web.key`。只允许该账号读取，尤其注意 Windows ACL。不要把口令填进网址、脚本、日志或同步目录。浏览器登录后可执行该账号权限下的终端命令，仅供可信的单用户使用。修改来源或端口要先正常停止工作台，编辑 `host.json`；换口令时使用新的 24 字节随机数，编码为 48 个小写十六进制字符，保持文件私有，再启动。

在服务器的**可交互桌面**首次运行 `node cloud-server/resident/host.cjs run`。在这个独立配置中核对项目，确认信任，配置模型、工具权限、MCP、Skills、协作和项目依赖；不能依赖个人电脑上的本地代理。另开终端执行 `node cloud-server/resident/host.cjs status`。它只检查常驻入口及命令注册，不能证明模型可用或项目能构建。未就绪先查服务器 AllDe 输出面板的「常驻工作台」、工作区信任和端口冲突。

## 3 · 保持工作台运行

- Windows：保持以上进程及桌面登录，远程桌面选择**断开**，不能注销、关闭程序或休眠。检查系统是否在断开后自动注销。可由管理员在任务计划程序中设置专用账号登录时运行 `node`，参数为 `cloud-server/resident/host.cjs run`，起始目录为程序根目录，选择仅用户登录时运行、已有实例不重复启动、无运行时长限制。
- Linux：可保留真实桌面，或在初始化并正常退出桌面后，使用同一账号的 `allde-resident.service` 示例。先确认 `/usr/bin/node`、`/usr/bin/xvfb-run`、xauth、DBus、沙箱及密钥环可用，核对路径后由管理员按需启用用户服务。若要求退出 SSH 后运行，须让用户服务管理器继续存在（linger）。虚拟桌面上需要人工处理的系统弹窗应从受保护的服务器桌面操作。不要同时在真实与虚拟桌面打开同一配置。

## 4 · 两台设备连接同一入口

只监听服务器回环端口，访问始终要求口令。不要向公网暴露原始端口、Bridge、MCP 或调试接口。

- 指定 HTTPS 来源时：在服务器用专用 HTTPS 域名和可信反向代理，仅转发 `/web/` 到 `http://127.0.0.1:17891`，保留原始 Host（含非默认端口）与 Origin，覆盖 `X-Forwarded-Proto: https`、清洗客户端传入的转发头，关闭响应缓冲并允许 SSE 长连接。建议限制在私网或 VPN 内。电脑和手机都打开 `https://ide.example.com/web/?lite=1`。
- 未指定 HTTPS 来源时：每台设备各自通过自己的 SSH 连接转发，例如 `ssh -N -L 127.0.0.1:17891:127.0.0.1:17891 user@server`，打开 `http://127.0.0.1:17891/web/?lite=1`。手机必须有自己的转发，不能依赖已关机的电脑。
- 电脑也可以从「云工作区 → 云端托管 → 常驻工作台 → 打开工作台」填写上述来源（不含查询参数）。这是当前服务器实例的网页遥控界面，不是另一份完整桌面。对话、工具和审批走原工作台；某些系统界面仍需服务器桌面。切勿用旧的独立网页根地址代替。

## 5 · 正式使用前验证

使用可丢弃项目，在电脑网页发起需要子智能体和文件操作的任务，确认服务器已收到再关掉浏览器。用手机登录，选择原会话，核对执行进度，手动答复确认或反问；再回电脑核对项目文件和任务记录。若工具或提供商超时，先检查实际结果，不要盲目重发。浏览器断开不会请求停止；主动停止、服务器重启、注销、进程崩溃、模型断网不是同一种情况，不能保证未完成回合会自动恢复。升级完整工作台需等任务结束，正常退出后换新程序目录，保留账号的私有数据；SSH 的版本跟随不替换常驻桌面。

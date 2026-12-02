# OpenCode Cloud Server

把 **OpenCode 扩展宿主（AI 对话、协作画布、MCP、终端、项目编译与运行）** 和 **项目代码** 常驻部署在云服务器（Linux x64/arm64、Windows x64、macOS 均支持）上。

电脑端打开 `OpenCode.exe` 后，只需点击左下角状态栏的 **「本地运行 / 云端运行」** 开关即可无缝切换：
- **关闭云端**：完全在本地电脑运行。
- **开启云端**：桌面 `OpenCode.exe` 通过单端口 HTTPS/WSS 原生直连云服务器，所有耗资源的工作（AI、MCP、终端、编译、运行）全在云端执行，电脑端仅负责界面显示和**实时双向增量同步**（把云端对项目的改动同步回本地，本地改动也同步到云端，冲突自动备份不丢代码）。

## 快速部署

### 方式一：Docker（推荐，Linux 云服务器）

先在电脑端导出独立部署包（运行源码根目录的 `导出云服务器部署包.cmd` 或 `node scripts/export-cloud-server.cjs`），上传到云服务器后执行：

```bash
cd OpenCode-Cloud-Server-*
docker compose up -d
docker logs opencode-cloud-server   # 查看自动生成的连接 Token
```

### 方式二：Linux 一键 systemd 安装

```bash
cd OpenCode-Cloud-Server-*
sudo bash install-linux.sh
```

脚本会自动注册 `opencode-cloud.service` 开机自启，并打印连接地址和 Token。

### 方式三：Windows 云服务器

解压后直接运行：

```bat
Start-Cloud-Server.cmd
```

## 常用命令行参数与环境变量

| 参数 / 环境变量 | 默认值 | 说明 |
|---|---|---|
| `--host` / `OPENCODE_CLOUD_HOST` | `0.0.0.0` | 监听地址 |
| `--port` / `OPENCODE_CLOUD_PORT` | `8760` | 对外服务端口（`port+1` 仅监听 `127.0.0.1` 供内部 VS Code Server 使用） |
| `--home` / `OPENCODE_CLOUD_HOME` | `~/.opencode-cloud-server` | 服务端配置、Token、VS Code Server 与日志目录 |
| `--projects` / `OPENCODE_CLOUD_PROJECTS` | `<home>/projects` | 云端项目根目录 |
| `--token` / `OPENCODE_CLOUD_TOKEN` | 自动生成 | 访问令牌（`node server.cjs --print-token` 查看，`--rotate-token` 重置） |
| `--https-cert` / `--https-key` | 关闭 | 直接启用 HTTPS/WSS（也推荐在前面套 Nginx / Caddy / Cloudflare Tunnel / Tailscale） |

## 配合 HTTPS 反向代理（Nginx / Caddy / Cloudflare Tunnel / Tailscale）

所有桌面连接（VS Code Remote 隧道 + 文件同步 + SSE 实时监听）都复用**同一个 HTTP/WebSocket 端口（默认 8760）**，只需将反向代理转发到 `http://127.0.0.1:8760` 并允许 WebSocket Upgrade 即可：

- Nginx 记得加上 `proxy_http_version 1.1; proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade"; proxy_buffering off;`
- 电脑端在 **OpenCode：云服务器控制台** 中填入 `https://your-domain` 和 Token，点击「测试连接」→「切换到云端运行」。

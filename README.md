<p align="center">
  <img src="docs/readme/hero.svg" alt="OpenCode" width="960">
</p>

<p align="center">
  <a href="https://github.com/wdxlg/Opencode-mcp/releases/latest"><img alt="下载" src="https://img.shields.io/github/v/release/wdxlg/Opencode-mcp?label=%E4%B8%8B%E8%BD%BD&style=for-the-badge&color=3794ff"></a>
  <img alt="平台" src="https://img.shields.io/badge/Windows-x64-4ec9b0?style=for-the-badge&logo=windows&logoColor=white">
  <img alt="基于" src="https://img.shields.io/badge/Code--OSS-1.136.1-6f7f95?style=for-the-badge&logo=visualstudiocode&logoColor=white">
  <img alt="MCP" src="https://img.shields.io/badge/MCP-Bridge-d7ba7d?style=for-the-badge">
</p>

<p align="center">
  <b>把规则、MCP 和多智能体协作做进编辑器本身。</b><br>
  外部 AI 通过 MCP 接入后遵守同一套规则；多个 AI 成员在画布上分工协作；值守中的 AI 还能直接当成模型来用。
</p>

<p align="center">
  <a href="#-快速开始">快速开始</a> ·
  <a href="#-功能一览">功能一览</a> ·
  <a href="#-协作画布">协作画布</a> ·
  <a href="#-值守-ai">值守 AI</a> ·
  <a href="#-从源码构建">从源码构建</a>
</p>

---

## 🚀 快速开始

1. 从 [Releases](https://github.com/wdxlg/Opencode-mcp/releases/latest) 下载 `OpenCode-*-win-x64.zip`
2. 解压到任意目录，运行 `OpenCode.exe`
3. 想和已有配置完全隔开时，用 `Start-Isolated.cmd` 启动

> 便携版，不需要安装。压缩包里不含账号、密钥和聊天记录。

## ✨ 功能一览

| | 功能 | 说明 |
| :---: | --- | --- |
| 📐 | **规则中心** | 多套规则组，每条可单独启用、排序；工作区用通用组或绑定指定组；规则放在共享目录，升级不丢 |
| 🔌 | **MCP Bridge** | 外部 AI 客户端接入后先读规则、确认，再动工作区；文件、终端、搜索、任务卡、协作工具开箱即用 |
| 🖥️ | **桌面控制** | 内置 opencode-winctl：键鼠、窗口、控件识别，AI 可以直接操作 Windows 程序 |
| 🧩 | **协作画布** | 像 ComfyUI 一样搭团队，成员、模型、权限、工具包、工作区都是可以接线的节点 |
| 🛎️ | **值守 AI** | 值守中的外部 AI 出现在模型列表里，一次接一单，断线保留、取消会通知 |
| 💬 | **Chat** | 多渠道 API（Chat Completions / Responses 自动协商），模型选择器、上下文、任务卡、听写 |
| 🎈 | **悬浮球** | 独立小窗随时发消息，支持麦克风或电脑声音语音输入，模型单独设置 |
| 🛡️ | **工具守卫** | 调用超时、长输出落盘、重复调用提醒；终端不会卡在分页或密码提示上 |
| ☁️ | **云服务器模式** | 把 OpenCode 与项目常驻部署在 Linux/Windows 云服务器，电脑端一键切换本地/云端运行，并实时双向增量同步项目改动 |

## 🧩 协作画布

<p align="center">
  <img src="docs/readme/canvas-tour.gif" alt="协作画布" width="900">
</p>

- **连线即关系**：下端口连下属，左右端口连协作；接口节点接到成员上就覆盖它的设置，断开即恢复
- **双击搜索添加**，右键分类菜单；接口节点直接在节点上改参数
- **分组、折叠、跳过、中继点**，框选、多选连线、复制粘贴
- **活动回放**：派活、交付、打回、临时协作都会在画布上播出来

<details>
<summary><b>画布快捷键</b></summary>

| 操作 | 快捷键 |
| --- | --- |
| 添加节点 | 双击空白处 |
| 分组 / 改名 | `Ctrl+G` / `F2` |
| 选中组内所有节点 | 双击分组 |
| 折叠 / 跳过 | `Alt+C` / `Ctrl+B` |
| 复制 / 粘贴（带连线） | `Ctrl+C` / `Ctrl+V`（`Ctrl+Shift+V`） |
| 加中继点 | 双击连线 |

</details>

### 成员

<p align="center">
  <img src="docs/readme/member.png" alt="成员设置" width="900">
</p>

每个成员可以单独设岗位、头像、目标和专长。模型参数只保留真正有用的：**并行数**、模型自带的**强度**档位、模型自带的**开关**，以及**子代理**。越权写文件会被拒绝，需要批准的操作先弹窗。

每个对话可以单独选择工作区和权限，也可以开启**隔离沙箱**，让成员的终端命令在沙箱里运行。

## 🛎️ 值守 AI

把任何支持 MCP 的外部 AI 变成 OpenCode 里的一个模型：

```text
外部 AI ──duty_wait──▶ OpenCode 模型列表出现「值守 AI」
Chat / 协作 选它当模型 ──▶ 请求排队交给它 ──▶ duty_report 交付结果
```

- 一次只做一单，其余排队，不会并发打架
- 断线后按保留时间（默认 60 分钟）等它重连，模型列表会标出「断线等待中」
- 请求被取消或失效时，它下次交付会收到 `DUTY_CANCELLED` / `DUTY_EXPIRED`，不会白干
- 断线重连、换会话不会被误判成抢名字

## 🔨 从源码构建

需要 **Node.js 22+**。以下本地依赖不在仓库里，需要自己准备：

| 路径 | 内容 |
| --- | --- |
| `vendor/base/` | Code-OSS 基础运行时 |
| `vendor/git-runtime/` | 内置 Git |
| `toolchain/node_modules/` | 在 `toolchain/` 下执行 `npm ci` |

```bat
打包.cmd                         :: 编译并校验，写入不可变软件包，不动运行实例
node scripts\apply-pending-update.cjs  :: 源码运行目录离线后应用已准备的版本
同步更新到运行版.cmd               :: 默认 E:\opencode，忙时只排队；空闲时再运行以应用
导出分发版.cmd                    :: 单独导出便携版，不等于更新正在运行的程序
导出云服务器部署包.cmd             :: 导出可上传到 Linux/Windows 云服务器的独立部署包（含 OpenCode 扩展）
```

“更新到源码新版”只选择并排队经校验的包，不退出窗口、不热替换文件，也不启停 MCP。打包产物路径在 `reports/runtime-update.json` 的 `stagedAt`；相同包按内容复用，外部安装已选定的版本不会被后一次构建换掉（用户重新选择版本除外）。正常退出目标及使用该目录的服务后再应用；源码运行版也可使用 `opencode\Start-Isolated.cmd`。外部安装可指定 `node scripts/sync-external-runtime.cjs --apply-pending --target "目标目录"`。从旧版首次迁移时不要点击旧版的“更新并重启”按钮。

<details>
<summary><b>仓库结构</b></summary>

| 目录 | 内容 |
| --- | --- |
| `recovered/` | 源码：扩展、工作台、共享模块、独立页面、web-shim |
| `assets/` | 打包资源 |
| `defaults/` | 自带的 skill 和 rea-backend |
| `OpenCode-Skills/` | 自带 skill 的源文件 |
| `vendor/` | 内置工具：桌面控制（opencode-winctl）、语音识别（hark-asr） |
| `scripts/` | 构建、校验、发布、回滚脚本 |
| `toolchain/` | 构建工具链（esbuild） |
| `reports/` | 构建清单 |
| `docs/readme/` | 本页图片 |

</details>

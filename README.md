<p align="center">
  <img src="docs/readme/hero.svg" alt="AllDe — Windows 原生全栈 AI 工作台与多智能体协同平台" width="960">
</p>

<p align="center">
  <a href="https://github.com/wdxlg/AllDe/releases/latest"><img alt="最新下载" src="https://img.shields.io/github/v/release/wdxlg/AllDe?label=%E6%9C%80%E6%96%B0%E7%89%88%E6%9C%AC&style=for-the-badge&color=3b82f6"></a>
  <img alt="平台" src="https://img.shields.io/badge/Windows-x64%20%E4%BE%BF%E6%90%BA%E7%89%88-14b8a6?style=for-the-badge&logo=windows&logoColor=white">
  <img alt="运行时" src="https://img.shields.io/badge/Node.js-22%2B-6366f1?style=for-the-badge&logo=nodedotjs&logoColor=white">
  <img alt="MCP Bridge" src="https://img.shields.io/badge/MCP-Bridge%20%26%20Duty%20AI-f59e0b?style=for-the-badge">
</p>

<p align="center">
  <b>把对话、蓝图、多智能体协作、桌面/浏览器操控、实时语音与云端常驻，整合进同一套桌面工作台。</b><br>
  开箱即用的便携免安装包，原生打通全端 AI 会话互通、权限审批与代码快照回滚。
</p>

<p align="center">
  <a href="#快速开始">快速开始</a> ·
  <a href="#系统架构">系统架构</a> ·
  <a href="#核心能力">核心能力</a> ·
  <a href="#安全与隐私">安全与隐私</a> ·
  <a href="#从源码构建">从源码构建</a>
</p>

---

## 快速开始

1. 前往 [Releases](https://github.com/wdxlg/AllDe/releases/latest) 下载最新的 `AllDe-*-win-x64.zip`
2. 解压到任意目录（支持中文路径），运行 `AllDe.exe`
3. 按需使用随包附带的快捷启动脚本：
   - `Start-Isolated.cmd`：独立隔离配置启动，不与本机现有配置混用
   - `Start-AllDe-Web.cmd` / `Stop-AllDe-Web.cmd`：开启或关闭远程网页版工作台
   - `Start-Cloud-Server.cmd` / `Stop-Cloud-Server.cmd`：启动或停止云端常驻服务

> 便携免安装，直接解压即可使用。发行压缩包不含任何个人账号、API 密钥、聊天记录、日志或缓存。

---

## 系统架构

<p align="center">
  <img src="docs/readme/architecture.svg" alt="AllDe 系统架构" width="960">
</p>

---

## 核心能力

### 1. 原生 AI 对话与目标模式（Chat & Goal Mode）
- **多渠道模型接入**：兼容 OpenAI Chat Completions / Responses、Anthropic 等主流接口，自动发现本地模型助手并同步额度概览。
- **动态参数配置系统**：内置单选、多选、开关、滑块/步进、文本、多行、JSON、文件/图片 8 种控件，支持自定义请求体、请求头、URL 参数与并列参数段。
- **目标模式（Goal Mode）**：按需创建并随时修订整体任务清单与动态步数，支持悬停任务卡、中断暂停自恢复与多阶段持续推进。
- **编辑安全与容错**：默认开启改前单文件快照与单步无冲突回滚（Checkpoints）、网络/限流自动重试、右键引用消息或选区原文回跳，以及独立子代理并发窗口。

### 2. 全端跨会话 AI 互通（AI Bus）与自控审批（AllDe Control）
- **四端会话互通**：Chat、团队协作、蓝图、桌面悬浮球四大模块中的 AI 可互相列出会话、新建对话、发送消息与读取上下文。
- **两阶段即时流式交互**：跨会话发送与回复实时流式渲染为原生引用卡片，支持双向点击直接跳转并定位原对话。
- **受控自管理**：AI 修改 AllDe 自身配置、规则或模型前必须经过原生弹窗审批；读取配置时自动对密钥与凭据脱敏。

### 3. 蓝图工作流（Blueprint）与协作画布（Collaboration Canvas）
- **可视化节点编排**：支持无限多进多出 DAG 连线、成员/模型/权限/工具包/工作区绑定、便签节点、分组折叠、中继点与 RunGraph 活动回放。
- **对齐原生 Chat 体验**：蓝图节点对话完全复用原生 Chat 底座，支持运行期常驻输入框、提议自动批准开关、反问/审批双向同步、编辑重发，并与任务栏四色运行状态实时联动。
- **精细隔离控制**：每个团队成员与对话可独立绑定模型、思考强度、岗位人设、工作区路径以及隔离终端沙箱。

### 4. 桌面操控 · 内置可视浏览器 · 安卓模拟器
- **桌面操控（Skydive 引擎 / `allde-winctl` v2）**：零依赖实时看屏、Set-of-Mark 控件与 OCR 标注、低延迟复合动作流、屏幕透明教学引导（框选/箭头/步骤卡），连按 `Esc` 立即急停接管。
- **内置可视浏览器与多平台信息搜集**：基于原生 BrowserView 与 CDP 实时画面流，支持主编辑区直接打开标签页、批量去重打开、分站点登录态自动感知与跨 AI 共享（内置 `info-collector` 多平台搜索技能）、中文动作标注以及统一 5 分钟闲置自动回收。
- **安卓模拟器直控**：双通道零拷贝 gRPC RGBA8888 高清画面流与毫秒级触控，配备同款可视化操作动效、双向存活联动与 5 分钟闲置自动关闭。

### 5. 桌面悬浮球 & AllDe Voice v2 实时语音
- **独立轻量浮窗**：聚焦即时问答、语音指令与桌面操控，主动剥离重型编程上下文，响应更迅速。
- **AllDe Voice v2**：内置 SenseVoiceSmall 毫秒级本地语音识别、Silero 神经网络 VAD 与 Edge 流式自然语音合成，支持麦克风或系统音频输入、实时桌面字幕与音频水波纹边框。

### 6. 远程网页版（Web Remote）与云服务器常驻
- **随时随地接入**：通过桌面浏览器或手机访问原生 AllDe 工作台与电脑操控悬浮球，完整支持断线宽限与保活。
- **全平台云端常驻**：支持将 AllDe 与项目常驻部署在 Linux / Windows 云服务器，一键切换本地/云端执行并实时双向增量同步项目改动。

### 7. 规则中心 · MCP Bridge · 值守 AI（Duty AI）
- **规则中心**：支持多套规则组按条启停与排序，工作区自动匹配通用规则或绑定专属规则，升级不丢失。
- **MCP Bridge 与隧道代理**：外部 AI 客户端接入后统一遵守规则与权限范围（整机 / 工作区 / 只读三档写入控制），开箱提供文件、终端、搜索、文件预占登记、任务卡与工具守卫能力；内置 Mihomo 隧道代理支持 `VLESS xhttp / HTTPS / TUIC / WireGuard / AnyTLS / 多行 YAML` 全协议导入、模型助手按源逐一同步，以及优先当前节点源与当前页面从上到下流式测速。
- **值守 AI（Duty AI）**：支持任意 MCP 客户端注册为 AllDe 内的可用模型，串行排队接单、断线按保留期等待重连，并支持一键无损交接班（`duty_takeover`）。

---

## 安全与隐私

- **三档写入范围**：Chat、MCP 与协作统一采用「整机 / 工作区 / 只读」写入边界，并针对高风险操作提供独立审批策略。
- **文件级回滚保护**：AI 修改文件前自动留存快照，支持单步回滚与文件回收站恢复。
- **洁净分发机制**：通过 `导出分发版.cmd` 生成的便携包严格按发布清单拷贝程序文件，并自动剥离导出者的账号、API 密钥、聊天记录、历史、日志、缓存与本机路径。

---

## 从源码构建

需要 **Node.js 22+**，并提前准备好以下本地构建依赖（不随源码仓库分发）：

| 路径 | 说明 |
| --- | --- |
| `vendor/base/` | 桌面基础运行时 |
| `vendor/git-runtime/` | 内置 Git 运行时 |
| `toolchain/node_modules/` | 在 `toolchain/` 目录下执行 `npm ci` 安装 |

### 常用脚本

```bat
打包.cmd                     :: 编译、校验并发布到 allde\ 目录（不影响正在运行的实例）
导出分发版.cmd               :: 导出脱敏后的独立便携分发版目录（可附加 --out <目录> --verify）
导出云服务器部署包.cmd       :: 导出可上传至 Linux / Windows 云服务器的独立部署包
同步更新到运行版.cmd         :: 将构建产物安全同步到本机运行目录
```

<details>
<summary><b>仓库目录结构</b></summary>

| 目录 | 说明 |
| --- | --- |
| `recovered/` | 核心源码（扩展、工作台、共享模块、独立页面、Web Shim、云端扩展） |
| `assets/` | 静态界面资源、样式与品牌图标 |
| `defaults/` | 内置默认技能与运行时资产 |
| `AllDe-Skills/` | 内置技能源文件 |
| `vendor/` | 内置原生工具（桌面控制 `allde-winctl`、本地语音识别 `hark-asr`） |
| `scripts/` | 构建、校验、分发导出、云端导出与自动化测试脚本 |
| `toolchain/` | 构建工具链（esbuild） |
| `docs/` | 项目文档、UI 设计规范与主页视觉资源 |

</details>

---
name: info-collector
description: 全网热点聚合、特定平台（Bilibili/抖音/快手/小红书/知乎/微博/百度/头条/YouTube/TikTok/GitHub/HackerNews）关键词搜索与网页正文提取技能。当用户提到“近期热点”、“热搜”、“去某平台搜索”、“搜集信息”或“结合热点做视频选题”时使用此 Skill。
---

## AllDe 本地适配与授权边界

- 本 Skill 只是按需读取的指南与本地脚本，**不是新增 MCP 工具**，也不授予任何执行权限。系统、用户和项目规则优先。
- **只读合规边界**：仅访问公开热榜与公开搜索结果，不绕过付费墙或私密权限，不读取、不外传登录态目录下的 Cookie。
- **不自动登录、不自动安装依赖**：`login` 子命令会弹出可见浏览器窗口由用户本人完成扫码/登录；安装 Playwright 需要用户明确授权。
- 脚本只把数据写到自己的运行目录（见下），不修改项目文件、不启停其他进程。

---

## 一、运行目录与依赖

脚本自包含，不依赖任何外部项目目录。

| 用途 | 位置 |
|---|---|
| 脚本本体 | `<Skill 目录>/scripts/info_cli.py`（用 `list_skills` 返回的路径为准） |
| 运行目录（登录态 / 配置） | `%ALLDE_DATA_ROOT%/info-collector/`，否则 `%LOCALAPPDATA%\AllDe\Data\info-collector\`；可用 `INFO_COLLECTOR_HOME` 覆盖 |
| 浏览器登录态 | 运行目录下的 `profiles/default_cn`（国内平台）与 `profiles/default_global`（海外平台） |

依赖分两档：

- **仅标准库**：热榜聚合、GitHub / HackerNews 搜索、静态网页正文提取。
- **需 Playwright + 本机 Microsoft Edge**：社交平台站内搜索、动态网页渲染、`login`。

先跑一次环境自检确认可用范围：

```bash
PY="python"                       # 或用 INFO_COLLECTOR_PYTHON 指定解释器
CLI="<Skill 目录>/scripts/info_cli.py"
"$PY" "$CLI" doctor
```

Windows 下也可用 `scripts\info.cmd` 直接调用（它会自动定位 Python 并强制 UTF-8 输出）。

---

## 二、四个子命令

### 1. `hot` —— 多平台实时热榜（免登录）

支持 `bilibili`、`douyin`、`weibo`、`baidu`、`toutiao`、`github`、`hackernews`，以及 TrendRadar 风格三层过滤（`+必含词`、`!排除词`、`普通匹配词`）：

```bash
"$PY" "$CLI" hot --platforms cn --limit 15                 # 国内五平台
"$PY" "$CLI" hot --platforms global --limit 15             # GitHub + HackerNews
"$PY" "$CLI" hot --platforms all --limit 30 --filter "!广告 游戏,我的世界,MC,独立游戏,AI"
```

### 2. `search` —— 去指定平台搜关键词

- `github` / `hackernews` 走官方 API，最快最稳；
- `bilibili`、`douyin`、`kuaishou`、`xiaohongshu`、`zhihu`、`weibo`、`youtube`、`tiktok`、`bing` 用本机 Edge 持久化登录态渲染搜索页，按平台专属选择器提取标题与链接。

```bash
"$PY" "$CLI" search --platform github --query "social-auto-upload" --limit 10
"$PY" "$CLI" search --platform bilibili --query "我的世界 电子斗蛐蛐" --limit 12
"$PY" "$CLI" search --platform xiaohongshu --query "独立游戏宣传" --limit 12
```

返回值里的 `status` 含义：

| status | 含义 | 处理 |
|---|---|---|
| `ok` | 成功，`data.items` 有结果 | 正常汇总 |
| `blocked` | 被验证码 / 风控 / 登录墙拦截，`blockedReason` 给出原因 | 执行 `login` 后重试 |
| `empty` | 页面打开但没提取到条目 | 换关键词或改用 `fetch --browser` |
| `error` | 网络 / 参数 / 依赖错误 | 看 `error` 原文 |

未配置的平台会**直接报错并列出支持列表**，不会静默退回搜索引擎。

### 3. `login` —— 人工登录一次，登录态长期复用

```bash
"$PY" "$CLI" login --platform xiaohongshu --wait 180
```

会弹出可见 Edge 窗口停在平台首页，由用户本人扫码或账号登录；Cookie 落盘到运行目录后，后续无头 `search` 自动复用，直到过期或被风控。

### 4. `fetch` —— 提取指定网页正文

```bash
"$PY" "$CLI" fetch --url "https://example.com/article" --max-chars 6000           # 静态页
"$PY" "$CLI" fetch --url "https://www.bilibili.com/video/BVxxxx" --browser        # 动态页
```

静态模式会自动剔除脚本/样式/导航/页脚并优先取 `<article>` / `<main>`，同时按 `Content-Encoding` 与 gzip 魔数自动解压。

---

## 三、标准工作流

1. **“最近有什么热点”** → `hot --platforms cn`（或 `all`）加 `--filter`，按热度与平台交叉对比，输出话题、平台、热度与直达链接。
2. **“去 XX 平台搜一下 YY”** → `search --platform <平台> --query "<关键词>"`；若 `status` 为 `blocked`，先 `login` 再重试；需要看前 2～3 条详情时用 `fetch --browser`。
3. **“看这条链接写了什么”** → `fetch --url "<链接>"`，动态页加 `--browser`。

汇总时如实区分：热榜/搜索是**实时抓到的数据**，登录态失效、被风控拦截、未提取到条目都要照实说明，不能拿不到就编造结果。

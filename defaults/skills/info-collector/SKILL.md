---
name: info-collector
description: 全网热点聚合、特定平台（Bilibili/抖音/快手/小红书/知乎/微博/百度/头条/YouTube/TikTok/GitHub/HackerNews）关键词搜索与网页正文提取技能。当用户提到“近期热点”、“热搜”、“去某平台搜索”、“搜集信息”或“结合热点做视频选题”时使用此 Skill。
---

## AllDe 本地适配与授权边界

- 本 Skill 只是按需读取的指南与本地脚本，**不是新增 MCP 工具**，也不授予任何执行权限。系统、用户和项目规则优先。
- **只读合规边界**：仅访问公开热榜与公开搜索结果，不绕过付费墙或私密权限，不读取、不外传任何 Cookie。
- **绝不启动外部浏览器窗口**：脚本只用 Python 标准库，**不会**在用户桌面上拉起 Edge / Chrome 等窗口。社交平台页面一律交给 AllDe 内置可视浏览器（`visible_browser` 工具）打开，登录态保留在 AllDe 内。
- **不自动登录、不自动安装依赖**：登录由用户本人在 AllDe 内置可视浏览器面板里扫码完成；脚本不安装任何依赖。
- 脚本只把配置写到自己的运行目录（见下），不修改项目文件、不启停其他进程。

---

## 一、运行目录与依赖

脚本自包含，不依赖任何外部项目目录，**只使用 Python 标准库**（无需 Playwright、无需本机浏览器）。

| 用途 | 位置 |
|---|---|
| 脚本本体 | `<Skill 目录>/scripts/info_cli.py`（用 `list_skills` 返回的路径为准） |
| 运行目录（配置） | `%ALLDE_DATA_ROOT%/info-collector/`，否则 `%LOCALAPPDATA%\AllDe\Data\info-collector\`；可用 `INFO_COLLECTOR_HOME` 覆盖 |
| 登录态 | **不落盘到脚本目录**，由 AllDe 内置可视浏览器自己保管 |

先跑一次环境自检确认可用范围：

```bash
PY="python"                       # 或用 INFO_COLLECTOR_PYTHON 指定解释器
CLI="<Skill 目录>/scripts/info_cli.py"
"$PY" "$CLI" doctor
```

Windows 下也可用 `scripts\info.cmd` 直接调用（它会自动定位 Python 并强制 UTF-8 输出）。

---

## 二、五个子命令

### 1. `hot` —— 多平台实时热榜（免登录，纯 HTTP）

支持 `bilibili`、`douyin`、`weibo`、`baidu`、`toutiao`、`github`、`hackernews`，以及 TrendRadar 风格三层过滤（`+必含词`、`!排除词`、`普通匹配词`）：

```bash
"$PY" "$CLI" hot --platforms cn --limit 15                 # 国内五平台
"$PY" "$CLI" hot --platforms global --limit 15             # GitHub + HackerNews
"$PY" "$CLI" hot --platforms all --limit 30 --filter "!广告 游戏,我的世界,MC,独立游戏,AI"
```

### 2. `search` —— 返回平台搜索页的交接指令

- `github` / `hackernews` 走官方 API，**直接返回结果**（最快最稳）；
- `bilibili`、`douyin`、`kuaishou`、`xiaohongshu`、`zhihu`、`weibo`、`youtube`、`tiktok`、`bing` 返回 `status: handoff`，内含 `steps`（`visible_browser` 的 `open` + `read`）与 `parse.cmd`（拿到页面内容后如何解析）。

```bash
"$PY" "$CLI" search --platform github --query "social-auto-upload" --limit 10   # 直接出结果
"$PY" "$CLI" search --platform xiaohongshu --query "独立游戏宣传" --limit 12     # 返回交接指令
```

未配置的平台会**直接报错并列出支持列表**，不会静默退回搜索引擎。

### 3. `parse` —— 解析内置浏览器读回的页面内容

用 `visible_browser` 打开搜索页并 `read` 之后，把读回的内容通过标准输入（或 `--file`）交给本命令解析成结构化条目：

```bash
"$PY" "$CLI" parse --platform xiaohongshu --query "独立游戏宣传" --limit 12 < 页面内容.txt
"$PY" "$CLI" parse --platform bilibili --limit 12 --file snapshot.txt
```

返回值 `status` 含义：

| status | 含义 | 处理 |
|---|---|---|
| `ok` | 成功，`items` 有结果 | 正常汇总 |
| `blocked` | 被验证码 / 风控 / 登录墙拦截，`blockedReason` 给出原因 | 先在内置浏览器里登录或过验证，再重新 `read` + `parse` |
| `empty` | 页面打开了但没解析到条目 | 先 `scroll` 再 `read`；纯前端渲染可能需要多读几次 |
| `error` | 平台未配置 / 没读到内容 | 看 `error` 原文 |

### 4. `login` —— 返回登录交接指令

```bash
"$PY" "$CLI" login --platform xiaohongshu
```

返回 `status: handoff` 与平台首页地址。请用 `visible_browser` 打开它，由**用户本人在 AllDe 内置可视浏览器面板里扫码或输入账号**完成登录。登录态留在 AllDe 内，之后直接 `search` → `read` → `parse` 即可复用。

### 5. `fetch` —— 提取指定网页正文

```bash
"$PY" "$CLI" fetch --url "https://example.com/article" --max-chars 6000           # 静态页，直接出正文
"$PY" "$CLI" fetch --url "https://www.bilibili.com/video/BVxxxx" --browser        # 动态页：返回交接指令
"$PY" "$CLI" fetch --url "https://www.bilibili.com/video/BVxxxx" --stdin < 页面内容.txt   # 解析内置浏览器读回的内容
```

静态模式会自动剔除脚本/样式/导航/页脚并优先取 `<article>` / `<main>`，同时按 `Content-Encoding` 与 gzip 魔数自动解压。

---

## 三、标准工作流

1. **“最近有什么热点”** → `hot --platforms cn`（或 `all`）加 `--filter`，按热度与平台交叉对比，输出话题、平台、热度与直达链接。
2. **“去 XX 平台搜一下 YY”** →
   - `search --platform <平台> --query "<关键词>"` 拿到交接指令；
   - 用 `visible_browser` 按 `steps` 打开页面并 `read`；
   - 若被拦（`blocked`），先 `login` 交接后在内置浏览器里登录，再重新 `read`；
   - 把读回内容交给 `parse` 得到结构化条目。
3. **“看这条链接写了什么”** → `fetch --url "<链接>"`；动态页用 `--browser` 拿交接指令，内置浏览器 `read` 后用 `--stdin` 解析。

汇总时如实区分：热榜/搜索是**实时抓到的数据**，登录态失效、被风控拦截、未解析到条目都要照实说明，不能拿不到就编造结果。

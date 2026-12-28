---
name: info-collector
description: 全网热点聚合、特定平台（Bilibili/抖音/快手/小红书/知乎/微博/百度/头条/YouTube/TikTok/GitHub/HackerNews）关键词搜索与网页正文提取技能。当用户提到“近期热点”、“热搜”、“去某平台搜索”、“搜集信息”或“结合热点做视频选题”时使用此 Skill。
---

## AllDe 本地适配与授权边界

- 本 Skill 只是按需读取的指南与本地脚本，**不是新增 MCP 工具**，也不授予任何执行权限。系统、用户和项目规则优先。
- **只读合规边界**：仅访问公开热榜与公开搜索结果，不绕过付费墙或私密权限，不读取、不外传任何 Cookie。
- **绝不启动外部浏览器窗口**：脚本只用 Python 标准库，**不会**在用户桌面上拉起 Edge / Chrome 等窗口。社交平台页面一律交给 AllDe 内置可视浏览器（`visible_browser` 工具）打开。
- **按站点记录并跨 AI 复用登录态归属**：本技能在 `config.json` 的 `login_states` 中持久化记录**每个平台/网站对应的登录态归属**（承载工具 `tool`、浏览器模式 `mode`、具体模型助手实例 `instance` 或代理节点 `node`、是否在主区打开 `open_in_editor`、可选账号标签 `account` 与状态 `status`；绝不记录 Cookie/密码）。未单独记录的站点回退到全局默认绑定（初始为 `mode="instance"`、`instance="视频"`、`open_in_editor=true`）。
  - **自动感知 + 登录时登记**：AllDe 内置可视浏览器（`visible_browser`）在模型助手实例中检测到有效站点登录 Cookie 时，会**自动**把该平台/域名对应的工具与实例写入 `login_states`（`status="logged_in"`，仅记归属不存 Cookie 值）；通过 `info_cli.py login --platform <平台> --instance "<实例名>"`（或 `--url <网址>`）也会立即登记，且后续 `parse` 成功拿到结果会自动转正为 `logged_in`、遇 `login_required` 会自动标为 `expired`。
  - **跨对话/其他 AI 自动复用**：`search` / `fetch --browser` 会自动按目标平台或域名命中 `login_states` 并在 `steps` 与 `loginState` 中返回精确参数；其他 AI 即使直接调用 `visible_browser(action="open", url=...)` 且未指定 `mode`/`instance`，AllDe 也会自动复用该站点已记录的模型助手实例。
- **不自动登录、不自动安装依赖**：登录由用户本人在 AllDe 内置可视浏览器面板里扫码完成；脚本不安装任何依赖。
- 脚本只把配置写到自己的运行目录（见下），不修改项目文件、不启停其他进程。

---

## 一、运行目录与依赖

脚本自包含，不依赖任何外部项目目录，**只使用 Python 标准库**（无需 Playwright、无需本机浏览器）。

| 用途 | 位置 |
|---|---|
| 脚本本体 | `<Skill 目录>/scripts/info_cli.py`（用 `list_skills` 返回的路径为准） |
| 运行目录（配置与归属台账） | `%ALLDE_DATA_ROOT%/info-collector/config.json`，否则 `%LOCALAPPDATA%\AllDe\Data\info-collector\config.json`；可用 `INFO_COLLECTOR_HOME` 覆盖 |
| 分站点登录态归属 | 保存在上述 `config.json` 的 `login_states` 字段中，按平台键（如 `xiaohongshu`、`x`、`xianyu`）或站点域名（如 `example.com`）记录对应的 `tool` / `mode` / `instance` / `node` / `status`；优先于全局默认配置生效 |
| 全局默认兜底 | 默认 `mode="instance"`、`instance="视频"`、`open_in_editor=true`；可用 `config` 子命令持久化修改，或用环境变量 `INFO_COLLECTOR_BROWSER_MODE` / `INFO_COLLECTOR_BROWSER_INSTANCE` / `INFO_COLLECTOR_BROWSER_NODE` / `INFO_COLLECTOR_OPEN_IN_EDITOR` 覆盖 |
| 实际 Cookie / 会话 | **不落盘到脚本目录**，由对应模型助手实例或 AllDe 内置可视浏览器自动同步保管，本台账仅记录“哪个网站用哪个工具/实例”的映射 |

先跑一次环境自检确认可用范围：

```bash
PY="python"                       # 或用 INFO_COLLECTOR_PYTHON 指定解释器
CLI="<Skill 目录>/scripts/info_cli.py"
"$PY" "$CLI" doctor
```

Windows 下也可用 `scripts\info.cmd` 直接调用（它会自动定位 Python 并强制 UTF-8 输出）。

---

## 二、七个子命令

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

### 4. `login` —— 返回登录交接指令并自动记录站点归属

```bash
"$PY" "$CLI" login --platform xiaohongshu --instance "小红书号"          # 指定模型助手实例登录并自动写入 login_states
"$PY" "$CLI" login --url "https://example.com/login" --instance "工作号"  # 自定义网站登录并记录域名归属
"$PY" "$CLI" login --platform douyin,zhihu,kuaishou,tiktok              # 多平台批量打开（不同实例自动分组）
"$PY" "$CLI" login --platform all                                       # 全部社交平台批量打开
```

返回 `status: handoff`、平台/站点登录页地址与 `recordedLoginState` / `confirmCmd`（传入 `--instance` 时自动推导 `mode="instance"`，传入 `--node` 时自动推导 `mode="node"`；默认立即将归属关系以 `pending_login` 写入 `config.json`，传 `--confirmed` 直接标为 `logged_in`，传 `--no-save` 跳过写入）。由**用户本人在 AllDe 内置可视浏览器里扫码或输入账号**完成登录，之后运行返回的 `confirmCmd` 确认，其他 AI 换新对话即可自动按该站点命中对应模型助手实例。

### 5. `fetch` —— 提取指定网页正文

```bash
"$PY" "$CLI" fetch --url "https://example.com/article" --max-chars 6000           # 静态页，直接出正文
"$PY" "$CLI" fetch --url "https://www.bilibili.com/video/BVxxxx" --browser        # 动态页：返回交接指令
"$PY" "$CLI" fetch --url "https://www.bilibili.com/video/BVxxxx" --stdin < 页面内容.txt   # 解析内置浏览器读回的内容
```

静态模式会自动剔除脚本/样式/导航/页脚并优先取 `<article>` / `<main>`，同时按 `Content-Encoding` 与 gzip 魔数自动解压。

### 6. `auth`（别名 `sessions`）—— 管理各平台/网站的登录态归属台账

```bash
"$PY" "$CLI" auth list                                                               # 查看全部已记录站点对应的工具与模型助手实例
"$PY" "$CLI" auth get --platform xiaohongshu                                         # 查询某平台应使用的 visible_browser 参数
"$PY" "$CLI" auth get --url "https://x.com/home"                                     # 按网址查询对应实例与参数
"$PY" "$CLI" auth set --platform x --instance "美区助手" --account "主号"              # 手动登记（如直接用 visible_browser 登录后补记）
"$PY" "$CLI" auth set --url "https://example.com" --browser-mode default             # 登记自定义网站使用 AllDe 默认全局浏览器
"$PY" "$CLI" auth confirm --platform xiaohongshu                                     # 确认已完成登录（status -> logged_in）
"$PY" "$CLI" auth expire --platform xiaohongshu                                      # 标记登录态已失效（status -> expired）
"$PY" "$CLI" auth remove --platform xiaohongshu                                      # 移除单站点归属（回退到全局默认配置）
```

### 7. `config` —— 查看或修改全局默认兜底浏览器配置

```bash
"$PY" "$CLI" config                                              # 查看当前绑定与配置文件路径
"$PY" "$CLI" config --mode instance --instance "视频" --open-in-editor  # 持久化绑定到指定实例
"$PY" "$CLI" config --reset                                      # 恢复默认兜底绑定（视频 + 主编辑区；保留分站点 login_states）
```

---

## 三、标准工作流

1. **“最近有什么热点”** → `hot --platforms cn`（或 `all`）加 `--filter`，按热度与平台交叉对比，输出话题、平台、热度与直达链接。
2. **“去 XX 平台搜一下 YY”** →
   - `search --platform <平台> --query "<关键词>"` 拿到交接指令（脚本会自动读取该平台在 `login_states` 里记录的工具与模型助手实例）；
   - 严格按 `steps` 里的 `mode` / `instance`（或 `node`）/ `open_in_editor` 调用 `visible_browser` 打开页面并 `read`；
   - 若被拦（`blocked`），按返回的 `reloginCmd` / `loginState` 在对应实例里重新 `login` 并在登录后 `auth confirm`，再重新 `read`；
   - 把读回内容交给 `parse` 得到结构化条目。
3. **“用模型助手 XXX 帮我登录某平台/网站”** →
   - 运行 `login --platform <平台> --instance "<实例名>"`（或 `--url "<网址>" --instance "<实例名>"`），自动把登录态归属写入 `config.json`；
   - 按返回的 `steps` 调用 `visible_browser` 打开登录页，等用户扫码/登录完成后运行 `auth confirm`；
   - 后续其他 AI 使用该站点时，通过 `search` / `fetch --browser` / `auth get` 即可自动知道并复用该模型助手实例。
4. **“看这条链接写了什么”** → `fetch --url "<链接>"`；动态页用 `--browser` 拿交接指令（自动按域名匹配已记录的站点登录态实例），内置浏览器 `read` 后用 `--stdin` 解析。

汇总时如实区分：热榜/搜索是**实时抓到的数据**，登录态失效、被风控拦截、未解析到条目都要照实说明，不能拿不到就编造结果。

#!/usr/bin/env python3
"""info_cli.py - 多平台实时热榜聚合 + 指定平台关键词搜索 + 网页正文提取 + 登录态维护。

自包含实现，不依赖任何外部项目目录：
  - 热榜 / GitHub / HackerNews 搜索 / 静态网页提取：仅用 Python 标准库走 HTTP
  - 社交平台站内搜索 / 动态网页提取：Playwright + 本机 Microsoft Edge（持久化登录态）

登录态与配置统一放在 AllDe 数据目录下：
  %ALLDE_DATA_ROOT%/info-collector/  或  %LOCALAPPDATA%/AllDe/Data/info-collector/
可用环境变量 INFO_COLLECTOR_HOME 覆盖。
"""
from __future__ import annotations

import argparse
import gzip
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zlib
from typing import Any, Dict, List, Optional

sys.dont_write_bytecode = True

# 中文 Windows 默认 GBK 输出，直接打印 JSON 会抛 UnicodeEncodeError，这里强制 UTF-8。
for _name in ("stdout", "stderr"):
    _stream = getattr(sys, _name, None)
    if _stream is not None and hasattr(_stream, "reconfigure"):
        try:
            _stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0"
)

CN_PLATFORMS = {"bilibili", "douyin", "kuaishou", "xiaohongshu", "zhihu", "weibo"}
GLOBAL_PLATFORMS = {"youtube", "tiktok", "instagram"}

EDGE_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/microsoft-edge",
    "/usr/bin/microsoft-edge-stable",
]


# ---------------------------------------------------------------------------
# 运行目录与配置
# ---------------------------------------------------------------------------
def home_dir() -> str:
    override = (os.environ.get("INFO_COLLECTOR_HOME") or "").strip()
    if override:
        return os.path.abspath(override)
    data_root = (os.environ.get("ALLDE_DATA_ROOT") or "").strip()
    if data_root:
        base = os.path.abspath(data_root)
    elif sys.platform == "win32":
        base = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "AllDe", "Data")
    elif sys.platform == "darwin":
        base = os.path.join(os.path.expanduser("~"), "Library", "Application Support", "AllDe", "Data")
    else:
        base = os.path.join(
            os.environ.get("XDG_DATA_HOME") or os.path.join(os.path.expanduser("~"), ".local", "share"),
            "allde",
        )
    return os.path.join(base, "info-collector")


def load_config() -> Dict[str, Any]:
    for path in (os.path.join(home_dir(), "config.json"), os.path.join(SCRIPT_DIR, "config.json")):
        if os.path.isfile(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                return {}
    return {}


def profile_dir(account: str, platform: str) -> str:
    group = "global" if platform in GLOBAL_PLATFORMS else "cn"
    path = os.path.join(home_dir(), "profiles", f"{account}_{group}")
    os.makedirs(path, exist_ok=True)
    return path


def find_edge(cfg: Dict[str, Any]) -> str:
    configured = (cfg.get("edge_executable") or "").strip()
    if configured and os.path.isfile(configured):
        return configured
    for candidate in EDGE_CANDIDATES:
        if os.path.isfile(candidate):
            return candidate
    return ""


# ---------------------------------------------------------------------------
# HTTP 基础
# ---------------------------------------------------------------------------
def _decode_body(resp: Any) -> str:
    """读取响应体并按 Content-Encoding / 魔数自动解压，避免拿到 gzip 乱码。"""
    raw = resp.read()
    enc = (resp.headers.get("Content-Encoding") or "").lower()
    if "gzip" in enc or raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    elif "deflate" in enc:
        try:
            raw = zlib.decompress(raw)
        except zlib.error:
            raw = zlib.decompress(raw, -zlib.MAX_WBITS)
    charset = ""
    try:
        charset = resp.headers.get_content_charset() or ""
    except Exception:
        charset = ""
    return raw.decode(charset or "utf-8", errors="replace")


def _open(url: str, headers: Dict[str, str], proxy: str, timeout: int, retries: int = 2) -> Any:
    req = urllib.request.Request(url, headers=headers)
    handlers = []
    if proxy:
        handlers.append(urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
    opener = urllib.request.build_opener(*handlers)
    last: Optional[Exception] = None
    for attempt in range(retries + 1):
        try:
            return opener.open(req, timeout=timeout)
        except urllib.error.HTTPError as e:
            last = e
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                time.sleep(1.5 * (attempt + 1))
                continue
            raise
        except Exception as e:  # 网络抖动重试
            last = e
            if attempt < retries:
                time.sleep(1.0 * (attempt + 1))
                continue
            raise
    raise last if last else RuntimeError("unreachable")


def http_get_json(url: str, headers: Optional[Dict[str, str]] = None, proxy: str = "", timeout: int = 12) -> Any:
    hdrs = {"User-Agent": USER_AGENT, "Accept": "application/json, text/plain, */*"}
    if headers:
        hdrs.update(headers)
    with _open(url, hdrs, proxy, timeout) as resp:
        return json.loads(_decode_body(resp))


def http_get_text(url: str, headers: Optional[Dict[str, str]] = None, proxy: str = "", timeout: int = 12) -> str:
    hdrs = {"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"}
    if headers:
        hdrs.update(headers)
    with _open(url, hdrs, proxy, timeout) as resp:
        return _decode_body(resp)


# ---------------------------------------------------------------------------
# 1. 实时热榜（免登录公开接口）
# ---------------------------------------------------------------------------
def fetch_hot_bilibili(limit: int = 20) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    try:
        data = http_get_json(
            "https://app.bilibili.com/x/v2/search/trending/ranking?limit=30",
            headers={"Referer": "https://www.bilibili.com/"},
        )
        for idx, row in enumerate(data.get("data", {}).get("list", [])[:limit], 1):
            kw = row.get("keyword") or row.get("show_name") or ""
            if kw:
                items.append({
                    "rank": idx,
                    "title": kw,
                    "url": f"https://search.bilibili.com/all?keyword={urllib.parse.quote(kw)}",
                    "hot": row.get("heat_score", ""),
                    "type": "trending_keyword",
                })
        if items:
            return items
    except Exception:
        pass

    data = http_get_json(
        f"https://api.bilibili.com/x/web-interface/popular?ps={min(limit, 50)}&pn=1",
        headers={"Referer": "https://www.bilibili.com/"},
    )
    for idx, v in enumerate(data.get("data", {}).get("list", [])[:limit], 1):
        items.append({
            "rank": idx,
            "title": v.get("title", ""),
            "author": v.get("owner", {}).get("name", ""),
            "url": v.get("short_link_v2") or f"https://www.bilibili.com/video/{v.get('bvid', '')}",
            "views": v.get("stat", {}).get("view", 0),
            "likes": v.get("stat", {}).get("like", 0),
            "rcmd_reason": v.get("rcmd_reason", {}).get("content", ""),
            "type": "popular_video",
        })
    return items


def fetch_hot_weibo(limit: int = 20) -> List[Dict[str, Any]]:
    data = http_get_json("https://weibo.com/ajax/side/hotSearch", headers={"Referer": "https://weibo.com/"})
    items = []
    for idx, row in enumerate(data.get("data", {}).get("realtime", [])[:limit], 1):
        word = row.get("word") or row.get("note") or ""
        if not word:
            continue
        items.append({
            "rank": len(items) + 1,
            "title": word,
            "url": f"https://s.weibo.com/weibo?q={urllib.parse.quote('#' + word + '#')}",
            "hot": row.get("num", ""),
            "category": row.get("category", ""),
        })
    return items


def fetch_hot_douyin(limit: int = 20) -> List[Dict[str, Any]]:
    data = http_get_json(
        "https://www.iesdouyin.com/web/api/v2/hotsearch/billboard/word/",
        headers={"Referer": "https://www.douyin.com/"},
    )
    items = []
    for row in data.get("word_list", []):
        word = row.get("word", "")
        if not word:
            continue
        items.append({
            "rank": len(items) + 1,
            "title": word,
            "url": f"https://www.douyin.com/search/{urllib.parse.quote(word)}",
            "hot": row.get("hot_value", ""),
        })
        if len(items) >= limit:
            break
    return items


def fetch_hot_baidu(limit: int = 20) -> List[Dict[str, Any]]:
    """百度热榜：pc 接口条目完整；wise 接口会把真实条目再包一层 content。"""

    def flatten(data: Dict[str, Any]) -> List[Dict[str, Any]]:
        rows: List[Dict[str, Any]] = []
        for card in data.get("data", {}).get("cards", []) or []:
            content = card.get("content") or []
            if not isinstance(content, list):
                continue
            for row in content:
                if not isinstance(row, dict):
                    continue
                nested = row.get("content")
                if isinstance(nested, list):
                    rows.extend([r for r in nested if isinstance(r, dict)])
                else:
                    rows.append(row)
        return rows

    last_err: Optional[Exception] = None
    for api in (
        "https://top.baidu.com/api/board?platform=pc&tab=realtime",
        "https://top.baidu.com/api/board?platform=wise&tab=realtime",
    ):
        try:
            data = http_get_json(api, headers={"Referer": "https://top.baidu.com/board"})
        except Exception as e:
            last_err = e
            continue
        items: List[Dict[str, Any]] = []
        for row in flatten(data):
            word = row.get("word") or row.get("query") or ""
            if not word:
                continue
            items.append({
                "rank": len(items) + 1,
                "title": word,
                "desc": row.get("desc", "") or "",
                "url": row.get("url") or row.get("rawUrl") or f"https://www.baidu.com/s?wd={urllib.parse.quote(word)}",
                "hot": row.get("hotScore", ""),
            })
            if len(items) >= limit:
                break
        if items:
            return items
    if last_err:
        raise last_err
    raise RuntimeError("百度热榜解析失败：未取到任何有效条目")


def fetch_hot_toutiao(limit: int = 20) -> List[Dict[str, Any]]:
    data = http_get_json("https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc")
    items = []
    for row in data.get("data", []):
        title = row.get("Title", "")
        if not title:
            continue
        items.append({
            "rank": len(items) + 1,
            "title": title,
            "url": row.get("Url", ""),
            "hot": row.get("HotValue", ""),
        })
        if len(items) >= limit:
            break
    return items


def fetch_hot_hackernews(limit: int = 20, proxy: str = "") -> List[Dict[str, Any]]:
    data = http_get_json(
        f"https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage={limit}",
        proxy=proxy,
    )
    items = []
    for idx, row in enumerate(data.get("hits", [])[:limit], 1):
        items.append({
            "rank": idx,
            "title": row.get("title", ""),
            "url": row.get("url") or f"https://news.ycombinator.com/item?id={row.get('objectID')}",
            "points": row.get("points", 0),
            "comments": row.get("num_comments", 0),
        })
    return items


def fetch_hot_github(limit: int = 20, proxy: str = "") -> List[Dict[str, Any]]:
    week_ago = time.strftime("%Y-%m-%d", time.gmtime(time.time() - 7 * 86400))
    url = f"https://api.github.com/search/repositories?q=created:>{week_ago}&sort=stars&order=desc&per_page={limit}"
    data = http_get_json(url, proxy=proxy)
    items = []
    for idx, repo in enumerate(data.get("items", [])[:limit], 1):
        items.append({
            "rank": idx,
            "title": repo.get("full_name", ""),
            "desc": repo.get("description") or "",
            "url": repo.get("html_url", ""),
            "stars": repo.get("stargazers_count", 0),
            "language": repo.get("language") or "",
        })
    return items


HOT_PROVIDERS = {
    "bilibili": fetch_hot_bilibili,
    "weibo": fetch_hot_weibo,
    "douyin": fetch_hot_douyin,
    "baidu": fetch_hot_baidu,
    "toutiao": fetch_hot_toutiao,
    "hackernews": fetch_hot_hackernews,
    "github": fetch_hot_github,
}


def apply_trendradar_filter(items: List[Dict[str, Any]], filter_expr: str) -> List[Dict[str, Any]]:
    """TrendRadar 风格三层过滤：+必含 / !排除 / 普通词任一命中。"""
    if not filter_expr or not filter_expr.strip():
        return items
    tokens = [t.strip() for t in re.split(r"[\s,，]+", filter_expr.strip()) if t.strip()]
    must_words = [t[1:].lower() for t in tokens if t.startswith("+") and len(t) > 1]
    ban_words = [t[1:].lower() for t in tokens if t.startswith("!") and len(t) > 1]
    any_words = [t.lower() for t in tokens if not t.startswith("+") and not t.startswith("!")]

    matched = []
    for it in items:
        blob = f"{it.get('title', '')} {it.get('desc', '')} {it.get('rcmd_reason', '')}".lower()
        if any(bw in blob for bw in ban_words):
            continue
        if any(mw not in blob for mw in must_words):
            continue
        if any_words and not any(aw in blob for aw in any_words):
            continue
        matched.append(it)
    return matched


def cmd_hot(args: argparse.Namespace) -> int:
    cfg = load_config()
    proxy = args.proxy if args.proxy is not None else (cfg.get("global_proxy", "") if cfg.get("use_global_proxy") else "")
    raw = args.platforms.strip().lower()
    if raw == "all":
        plats = list(HOT_PROVIDERS.keys())
    elif raw == "cn":
        plats = ["bilibili", "douyin", "weibo", "baidu", "toutiao"]
    elif raw == "global":
        plats = ["github", "hackernews"]
    else:
        plats = [p.strip() for p in raw.split(",") if p.strip()]

    results: Dict[str, Any] = {}
    for p in plats:
        if p not in HOT_PROVIDERS:
            results[p] = {"status": "error", "error": f"未知热榜平台: {p}，支持: {list(HOT_PROVIDERS.keys())}"}
            continue
        try:
            if p in ("hackernews", "github"):
                try:
                    rows = HOT_PROVIDERS[p](args.limit, proxy=proxy)
                except Exception:
                    rows = HOT_PROVIDERS[p](args.limit, proxy="")
            else:
                rows = HOT_PROVIDERS[p](args.limit)
            filtered = apply_trendradar_filter(rows, args.filter)
            results[p] = {"status": "ok", "total": len(rows), "matched": len(filtered), "items": filtered}
        except Exception as e:
            results[p] = {"status": "error", "error": f"{type(e).__name__}: {e}"}

    print(json.dumps({"status": "ok", "filter": args.filter, "platforms": results}, ensure_ascii=False, indent=2))
    return 0


# ---------------------------------------------------------------------------
# 2. 指定平台搜索
# ---------------------------------------------------------------------------
PLATFORM_SPECS: Dict[str, Dict[str, Any]] = {
    "bilibili": {
        "group": "cn",
        "search_url": "https://search.bilibili.com/all?keyword={q}",
        "home": "https://www.bilibili.com/",
        "item_selectors": [".bili-video-card", ".video-list-item", "[class*='bili-video-card']"],
        "title_selectors": ["h3", ".bili-video-card__info--tit", "a[title]"],
        "link_patterns": [r"bilibili\.com/video/", r"bilibili\.com/opus/", r"bilibili\.com/read/"],
        "wait_selector": ".bili-video-card, .video-list-item",
    },
    "douyin": {
        "group": "cn",
        "search_url": "https://www.douyin.com/search/{q}",
        "home": "https://www.douyin.com/",
        "item_selectors": ["[data-e2e='scroll-list'] li", "li[class*='waterfall']"],
        "title_selectors": ["[data-e2e='video-card-title']", "p", "a[title]"],
        "link_patterns": [r"douyin\.com/video/", r"douyin\.com/note/", r"douyin\.com/user/"],
        "wait_selector": "[data-e2e='scroll-list']",
    },
    "kuaishou": {
        "group": "cn",
        "search_url": "https://www.kuaishou.com/search/video?searchKey={q}",
        "home": "https://www.kuaishou.com/",
        "item_selectors": [".video-card", "[class*='video-card']", ".card-item"],
        "title_selectors": [".card-item-title", "h3", "a[title]"],
        "link_patterns": [r"kuaishou\.com/short-video/", r"kuaishou\.com/profile/"],
        "wait_selector": ".video-card",
    },
    "xiaohongshu": {
        "group": "cn",
        "search_url": "https://www.xiaohongshu.com/search_result?keyword={q}",
        "home": "https://www.xiaohongshu.com/explore",
        "item_selectors": ["section.note-item", "[class*='note-item']"],
        "title_selectors": [".footer span", "a[title]", "span"],
        "link_patterns": [r"xiaohongshu\.com/explore/", r"xiaohongshu\.com/discovery/item/"],
        "wait_selector": "section.note-item",
    },
    "zhihu": {
        "group": "cn",
        "search_url": "https://www.zhihu.com/search?type=content&q={q}",
        "home": "https://www.zhihu.com/",
        "item_selectors": [".SearchResult-Card", ".Card.SearchResult-Card", "[class*='SearchResult']"],
        "title_selectors": ["h2", ".ContentItem-title", "a[title]"],
        "link_patterns": [r"zhihu\.com/question/", r"zhihu\.com/p/", r"zhihu\.com/topic/"],
        "wait_selector": ".SearchResult-Card",
    },
    "weibo": {
        "group": "cn",
        "search_url": "https://s.weibo.com/weibo?q={q}",
        "home": "https://weibo.com/",
        "item_selectors": [".card-wrap", "[class*='card-wrap']"],
        "title_selectors": ["p.txt", "a[title]", "p"],
        "link_patterns": [r"s\.weibo\.com/weibo\?", r"weibo\.com/\d+/", r"weibo\.com/detail/"],
        "wait_selector": ".card-wrap",
    },
    "youtube": {
        "group": "global",
        "search_url": "https://www.youtube.com/results?search_query={q}",
        "home": "https://www.youtube.com/",
        "item_selectors": ["ytd-video-renderer", "ytd-rich-item-renderer"],
        "title_selectors": ["#video-title", "#video-title-link", "h3"],
        "link_patterns": [r"youtube\.com/watch\?", r"youtube\.com/shorts/", r"youtu\.be/"],
        "wait_selector": "ytd-video-renderer",
    },
    "tiktok": {
        "group": "global",
        "search_url": "https://www.tiktok.com/search?q={q}",
        "home": "https://www.tiktok.com/",
        "item_selectors": ["[data-e2e='search_top_item']", "[data-e2e='search_video-item']", "div[class*='DivItemContainer']"],
        "title_selectors": ["[data-e2e='search-card-video-caption']", "p", "a[title]"],
        "link_patterns": [r"tiktok\.com/@[^/]+/video/", r"tiktok\.com/t/"],
        "wait_selector": "[data-e2e='search_top_item']",
    },
    "bing": {
        "group": "cn",
        "search_url": "https://cn.bing.com/search?q={q}",
        "home": "https://cn.bing.com/",
        "item_selectors": ["li.b_algo"],
        "title_selectors": ["h2 a", "h2", "a[title]"],
        "link_patterns": [r"^https?://(?!cn\.bing\.com|www\.bing\.com|go\.microsoft\.com|support\.microsoft\.com)"],
        "wait_selector": "li.b_algo",
    },
}

API_PLATFORMS = {"github", "hackernews"}

BLOCK_SIGNALS = [
    ("captcha", ["验证码中间页", "请完成下列验证", "安全验证", "人机验证", "captcha"]),
    ("risk_control", ["安全限制", "当前网络存在风险", "error_code=300012", "300012", "访问过于频繁"]),
    ("login_required", ["passport.weibo.com", "扫码登录", "请先登录", "登录后查看", "sign in to continue"]),
    ("rate_limited", ["40362", "请求存在异常", "too many requests", "rate limit"]),
]

EXTRACT_JS = r"""
(cfg) => {
  const out = [];
  const seen = new Set();
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const patterns = (cfg.linkPatterns || []).map(p => new RegExp(p, 'i'));
  const allowed = (url) => !patterns.length || patterns.some(p => p.test(url));
  const push = (title, url, source) => {
    if (!url || !/^https?:/i.test(url) || seen.has(url) || !allowed(url)) return;
    seen.add(url);
    out.push({ title: clean(title).slice(0, 200), url: url, source: source });
  };
  const pickTitle = (root, a) => {
    for (const sel of (cfg.titleSelectors || [])) {
      const el = root.querySelector(sel);
      if (el) {
        const t = clean(el.getAttribute('title') || el.textContent);
        if (t && t.length >= 4) return t;
      }
    }
    return clean(a.getAttribute('title') || a.textContent || '');
  };
  for (const sel of (cfg.itemSelectors || [])) {
    for (const root of document.querySelectorAll(sel)) {
      const a = root.matches('a[href]') ? root : root.querySelector('a[href]');
      if (!a) continue;
      push(pickTitle(root, a), a.href, sel);
      if (out.length >= cfg.limit) break;
    }
    if (out.length >= cfg.limit) break;
  }
  if (out.length < cfg.limit) {
    for (const a of document.querySelectorAll('a[href]')) {
      const t = clean(a.getAttribute('title') || a.textContent || '');
      if (t.length < 6) continue;
      push(t, a.href, 'anchor');
      if (out.length >= cfg.limit) break;
    }
  }
  const body = document.body ? document.body.innerText : '';
  return {
    items: out,
    pageTitle: document.title || '',
    url: location.href,
    textSnippet: clean(body).slice(0, 2500),
  };
}
"""


def detect_block(page_title: str, url: str, text: str) -> Optional[str]:
    blob = f"{page_title}\n{url}\n{text}".lower()
    for reason, needles in BLOCK_SIGNALS:
        if any(n.lower() in blob for n in needles):
            return reason
    return None


def launch_edge(pw: Any, cfg: Dict[str, Any], account: str, platform: str, headless: bool, proxy_override: Optional[str]):
    kwargs: Dict[str, Any] = {
        "user_data_dir": profile_dir(account, platform),
        "headless": headless,
        "viewport": {"width": 1440, "height": 900},
        "args": [
            "--disable-blink-features=AutomationControlled",
            "--no-default-browser-check",
            "--no-first-run",
        ],
    }
    edge = find_edge(cfg)
    if edge:
        kwargs["executable_path"] = edge
    else:
        kwargs["channel"] = cfg.get("edge_channel", "msedge")
    if platform in GLOBAL_PLATFORMS:
        proxy_url = proxy_override if proxy_override is not None else (
            cfg.get("global_proxy") if cfg.get("use_global_proxy", False) else ""
        )
        if proxy_url:
            kwargs["proxy"] = {"server": proxy_url}
    ctx = pw.chromium.launch_persistent_context(**kwargs)
    ctx.add_init_script("Object.defineProperty(navigator, 'webdriver', {get: () => undefined});")
    return ctx


def import_playwright() -> Any:
    try:
        from playwright.sync_api import sync_playwright  # noqa: WPS433
        return sync_playwright
    except Exception as e:
        raise RuntimeError(
            "未安装 Playwright，无法使用浏览器搜索/渲染。请先执行：pip install playwright"
            f"（原始错误：{type(e).__name__}: {e}）"
        )


def search_via_browser(platform: str, query: str, limit: int, headless: bool, proxy_override: Optional[str]) -> Dict[str, Any]:
    spec = PLATFORM_SPECS[platform]
    cfg = load_config()
    sync_playwright = import_playwright()
    target = spec["search_url"].format(q=urllib.parse.quote(query))

    with sync_playwright() as pw:
        ctx = launch_edge(pw, cfg, cfg.get("default_account", "default"), platform, headless, proxy_override)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            page.goto(target, wait_until="domcontentloaded", timeout=45000)
            try:
                page.wait_for_selector(spec.get("wait_selector", ""), timeout=12000)
            except Exception:
                pass
            for _ in range(2):
                try:
                    page.mouse.wheel(0, 2000)
                    time.sleep(1.0)
                except Exception:
                    break
            extracted = page.evaluate(
                EXTRACT_JS,
                {
                    "limit": limit,
                    "itemSelectors": spec.get("item_selectors", []),
                    "titleSelectors": spec.get("title_selectors", []),
                    "linkPatterns": spec.get("link_patterns", []),
                },
            )
            blocked = detect_block(extracted.get("pageTitle", ""), extracted.get("url", ""), extracted.get("textSnippet", ""))
            result: Dict[str, Any] = {
                "platform": platform,
                "query": query,
                "data": extracted,
                "itemCount": len(extracted.get("items", [])),
            }
            if blocked:
                result["status"] = "blocked"
                result["blockedReason"] = blocked
                result["hint"] = (
                    f"平台返回「{blocked}」页面。请执行 login 子命令在可见窗口中登录一次："
                    f"info_cli.py login --platform {platform} --wait 180"
                )
            elif not extracted.get("items"):
                result["status"] = "empty"
                result["hint"] = "页面已打开但未提取到结果，可能是纯前端渲染或选择器已变更。"
            else:
                result["status"] = "ok"
            return result
        except Exception as e:
            return {"status": "error", "platform": platform, "query": query, "error": f"{type(e).__name__}: {e}"}
        finally:
            try:
                ctx.close()
            except Exception:
                pass


def search_github_api(query: str, limit: int = 10, proxy: str = "") -> List[Dict[str, Any]]:
    url = f"https://api.github.com/search/repositories?q={urllib.parse.quote(query)}&sort=stars&order=desc&per_page={limit}"
    try:
        data = http_get_json(url, proxy=proxy)
    except Exception:
        data = http_get_json(url, proxy="")
    return [{
        "title": r.get("full_name", ""),
        "desc": r.get("description") or "",
        "url": r.get("html_url", ""),
        "stars": r.get("stargazers_count", 0),
        "updated_at": r.get("updated_at", ""),
    } for r in data.get("items", [])[:limit]]


def search_hackernews_api(query: str, limit: int = 10, proxy: str = "") -> List[Dict[str, Any]]:
    data = http_get_json(
        f"https://hn.algolia.com/api/v1/search?query={urllib.parse.quote(query)}&hitsPerPage={limit}",
        proxy=proxy,
    )
    return [{
        "title": h.get("title") or h.get("story_title") or "",
        "url": h.get("url") or f"https://news.ycombinator.com/item?id={h.get('objectID')}",
        "points": h.get("points", 0),
        "author": h.get("author", ""),
        "created_at": h.get("created_at", ""),
    } for h in data.get("hits", [])[:limit]]


def cmd_search(args: argparse.Namespace) -> int:
    cfg = load_config()
    proxy = args.proxy if args.proxy is not None else (cfg.get("global_proxy", "") if cfg.get("use_global_proxy") else "")
    p = args.platform.strip().lower()
    q = args.query.strip()
    supported = sorted(list(PLATFORM_SPECS.keys()) + list(API_PLATFORMS))

    if p not in PLATFORM_SPECS and p not in API_PLATFORMS:
        print(json.dumps({
            "status": "error",
            "platform": p,
            "query": q,
            "error": f"未配置该平台的搜索地址（不会静默退回搜索引擎），支持: {supported}",
        }, ensure_ascii=False, indent=2))
        return 1

    if p == "github" and not args.browser:
        items = search_github_api(q, args.limit, proxy=proxy)
        print(json.dumps({"status": "ok", "platform": p, "mode": "api", "query": q, "items": items}, ensure_ascii=False, indent=2))
        return 0

    if p == "hackernews" and not args.browser:
        items = search_hackernews_api(q, args.limit, proxy=proxy)
        print(json.dumps({"status": "ok", "platform": p, "mode": "api", "query": q, "items": items}, ensure_ascii=False, indent=2))
        return 0

    res = search_via_browser(p, q, args.limit, headless=not args.headed, proxy_override=args.proxy)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res.get("status") == "ok" else 1


def cmd_login(args: argparse.Namespace) -> int:
    """打开可见浏览器停在平台首页，供人工扫码/登录，Cookie 落盘后长期复用。"""
    p = args.platform.strip().lower()
    if p not in PLATFORM_SPECS:
        print(json.dumps({
            "status": "error",
            "error": f"未配置该平台，支持: {sorted(PLATFORM_SPECS.keys())}",
        }, ensure_ascii=False, indent=2))
        return 1

    cfg = load_config()
    sync_playwright = import_playwright()
    spec = PLATFORM_SPECS[p]
    with sync_playwright() as pw:
        ctx = launch_edge(pw, cfg, cfg.get("default_account", "default"), p, headless=False, proxy_override=args.proxy)
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        try:
            page.goto(spec["home"], wait_until="domcontentloaded", timeout=45000)
            deadline = time.time() + max(5, args.wait)
            while time.time() < deadline:
                time.sleep(2)
            cookies = ctx.cookies()
            domains = sorted({c.get("domain", "") for c in cookies})
            print(json.dumps({
                "status": "ok",
                "platform": p,
                "profileDir": profile_dir(cfg.get("default_account", "default"), p),
                "cookieCount": len(cookies),
                "cookieDomains": domains[:40],
                "hint": "登录完成后重新执行 search 即可复用该登录态。",
            }, ensure_ascii=False, indent=2))
            return 0
        except Exception as e:
            print(json.dumps({"status": "error", "platform": p, "error": f"{type(e).__name__}: {e}"}, ensure_ascii=False, indent=2))
            return 1
        finally:
            try:
                ctx.close()
            except Exception:
                pass


# ---------------------------------------------------------------------------
# 3. 网页正文提取
# ---------------------------------------------------------------------------
NOISE_BLOCKS = ("script", "style", "noscript", "template", "nav", "header", "footer", "aside", "form", "svg")


def html_to_text(raw: str) -> str:
    cleaned = re.sub(r"<!--[\s\S]*?-->", " ", raw)
    for tag in NOISE_BLOCKS:
        cleaned = re.sub(rf"<{tag}\b[\s\S]*?</{tag}>", " ", cleaned, flags=re.IGNORECASE)
    # 优先取正文容器，避免整页导航噪音
    for pattern in (r"<article\b[\s\S]*?</article>", r"<main\b[\s\S]*?</main>", r"<body\b[\s\S]*?</body>"):
        m = re.search(pattern, cleaned, flags=re.IGNORECASE)
        if m:
            cleaned = m.group(0)
            break
    cleaned = re.sub(r"<br\s*/?>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"</(p|div|li|h[1-6]|tr)>", "\n", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    cleaned = re.sub(r"[ \t\u00a0]+", " ", cleaned)
    cleaned = re.sub(r"\n\s*\n+", "\n", cleaned)
    return cleaned.strip()


def cmd_fetch(args: argparse.Namespace) -> int:
    url = args.url.strip()
    cfg = load_config()
    if args.browser:
        sync_playwright = import_playwright()
        is_global = any(d in url.lower() for d in ("youtube.com", "tiktok.com", "instagram.com", "reddit.com", "x.com", "twitter.com"))
        platform = "youtube" if is_global else "bilibili"
        with sync_playwright() as pw:
            ctx = launch_edge(pw, cfg, cfg.get("default_account", "default"), platform, headless=not args.headed, proxy_override=args.proxy)
            page = ctx.pages[0] if ctx.pages else ctx.new_page()
            try:
                page.goto(url, wait_until="domcontentloaded", timeout=45000)
                time.sleep(2.5)
                title = page.title()
                text = page.evaluate("() => document.body ? document.body.innerText : ''")
                print(json.dumps({
                    "status": "ok",
                    "url": url,
                    "mode": "browser",
                    "title": title,
                    "content": text[: args.max_chars],
                }, ensure_ascii=False, indent=2))
                return 0
            except Exception as e:
                print(json.dumps({"status": "error", "url": url, "error": f"{type(e).__name__}: {e}"}, ensure_ascii=False, indent=2))
                return 1
            finally:
                try:
                    ctx.close()
                except Exception:
                    pass

    try:
        raw = http_get_text(url, proxy=args.proxy or "")
    except Exception as e:
        print(json.dumps({"status": "error", "url": url, "error": f"{type(e).__name__}: {e}"}, ensure_ascii=False, indent=2))
        return 1
    title_m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.IGNORECASE | re.DOTALL)
    title = html.unescape(title_m.group(1).strip()) if title_m else ""
    print(json.dumps({
        "status": "ok",
        "url": url,
        "mode": "static",
        "title": title,
        "content": html_to_text(raw)[: args.max_chars],
    }, ensure_ascii=False, indent=2))
    return 0


# ---------------------------------------------------------------------------
# 4. 环境自检
# ---------------------------------------------------------------------------
def cmd_doctor(args: argparse.Namespace) -> int:
    cfg = load_config()
    try:
        import playwright  # noqa: F401,WPS433
        playwright_ok = True
    except Exception:
        playwright_ok = False
    info = {
        "status": "ok",
        "python": sys.version.split()[0],
        "homeDir": home_dir(),
        "configFound": bool(cfg),
        "edgeExecutable": find_edge(cfg),
        "playwrightInstalled": playwright_ok,
        "searchPlatforms": sorted(list(PLATFORM_SPECS.keys()) + list(API_PLATFORMS)),
        "hotPlatforms": sorted(HOT_PROVIDERS.keys()),
        "notes": [
            "热榜、GitHub/HackerNews 搜索、静态网页提取不需要 Playwright。",
            "社交平台站内搜索与动态页渲染需要 Playwright + 本机 Edge。",
            "国内平台通常需要先执行 login 子命令完成一次人工登录。",
        ],
    }
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="info", description="多平台热榜聚合 + 指定平台搜索 + 网页提取 + 登录态维护")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_hot = sub.add_parser("hot", help="获取多平台实时热搜榜并支持关键词过滤")
    p_hot.add_argument("--platforms", default="cn", help="all | cn | global | 逗号分隔平台名")
    p_hot.add_argument("--limit", type=int, default=15, help="每个平台返回条数")
    p_hot.add_argument("--filter", default="", help="TrendRadar 风格过滤，如 '+游戏 !广告 我的世界,独立游戏'")
    p_hot.add_argument("--proxy", default=None, help="可选代理地址")
    p_hot.set_defaults(func=cmd_hot)

    p_search = sub.add_parser("search", help="在指定平台搜索关键词")
    p_search.add_argument("--platform", required=True, help="目标平台名称")
    p_search.add_argument("--query", required=True, help="搜索关键词")
    p_search.add_argument("--limit", type=int, default=12, help="最大返回结果数")
    p_search.add_argument("--browser", action="store_true", help="强制使用浏览器渲染（github/hackernews 默认走 API）")
    p_search.add_argument("--headed", action="store_true", help="弹出可见浏览器窗口")
    p_search.add_argument("--proxy", default=None, help="可选代理覆盖")
    p_search.set_defaults(func=cmd_search)

    p_login = sub.add_parser("login", help="打开可见浏览器停在平台首页，供人工登录并保存登录态")
    p_login.add_argument("--platform", required=True, help="目标平台名称")
    p_login.add_argument("--wait", type=int, default=180, help="保持窗口打开的秒数")
    p_login.add_argument("--proxy", default=None, help="可选代理覆盖")
    p_login.set_defaults(func=cmd_login)

    p_fetch = sub.add_parser("fetch", help="提取指定网页的正文内容")
    p_fetch.add_argument("--url", required=True, help="目标网页 URL")
    p_fetch.add_argument("--browser", action="store_true", help="使用本机 Edge 渲染动态网页")
    p_fetch.add_argument("--headed", action="store_true", help="弹出可见浏览器窗口")
    p_fetch.add_argument("--max-chars", type=int, default=6000, help="最大返回正文字符数")
    p_fetch.add_argument("--proxy", default=None, help="可选代理覆盖")
    p_fetch.set_defaults(func=cmd_fetch)

    p_doctor = sub.add_parser("doctor", help="检查运行环境与可用平台")
    p_doctor.set_defaults(func=cmd_doctor)

    return parser


if __name__ == "__main__":
    parser = build_parser()
    ns = parser.parse_args()
    sys.exit(ns.func(ns))

#!/usr/bin/env python3
"""info_cli.py - 多平台实时热榜聚合 + 指定平台关键词搜索 + 网页正文提取。

只用 Python 标准库，自包含，不依赖任何外部项目目录。
本脚本**永远不会**在用户桌面上拉起 Edge / Chrome 等外部浏览器窗口：
  - 热榜 / GitHub / HackerNews 搜索 / 静态网页提取：直接走 HTTP
  - 社交平台站内搜索 / 动态页：只输出「交接指令」，由 AllDe 内置可视浏览器
    （visible_browser 工具）打开页面并读回内容，再交给本脚本的 parse 子命令解析。

配置统一放在 AllDe 数据目录下：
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

DEFAULT_BROWSER_MODE = "instance"
DEFAULT_BROWSER_INSTANCE = "视频"
DEFAULT_BROWSER_OPEN_IN_EDITOR = True
VALID_BROWSER_MODES = ("default", "instance", "instance_node", "node", "isolated")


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


def config_path() -> str:
    return os.path.join(home_dir(), "config.json")


def _read_json_file(path: str) -> Dict[str, Any]:
    if not os.path.isfile(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def load_config() -> Dict[str, Any]:
    merged: Dict[str, Any] = {}
    merged.update(_read_json_file(os.path.join(SCRIPT_DIR, "config.json")))
    merged.update(_read_json_file(config_path()))
    return merged


def save_config(cfg: Dict[str, Any]) -> str:
    path = config_path()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cfg, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return path


def _parse_bool(val: Any, default: bool) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, str):
        low = val.strip().lower()
        if low in ("1", "true", "yes", "on"):
            return True
        if low in ("0", "false", "no", "off"):
            return False
    return default


def resolve_browser_settings(
    cfg: Optional[Dict[str, Any]] = None,
    mode_override: Optional[str] = None,
    instance_override: Optional[str] = None,
    open_in_editor_override: Optional[bool] = None,
) -> Dict[str, Any]:
    data = cfg if cfg is not None else load_config()
    env_mode = (os.environ.get("INFO_COLLECTOR_BROWSER_MODE") or "").strip()
    env_instance = (os.environ.get("INFO_COLLECTOR_BROWSER_INSTANCE") or "").strip()
    env_editor = (os.environ.get("INFO_COLLECTOR_OPEN_IN_EDITOR") or "").strip()

    mode = (mode_override or env_mode or str(data.get("browser_mode") or DEFAULT_BROWSER_MODE)).strip()
    if mode not in VALID_BROWSER_MODES:
        mode = DEFAULT_BROWSER_MODE

    instance = (
        instance_override
        if instance_override is not None
        else (env_instance if env_instance else str(data.get("browser_instance", DEFAULT_BROWSER_INSTANCE)))
    ).strip()

    if open_in_editor_override is not None:
        open_in_editor = open_in_editor_override
    elif env_editor:
        open_in_editor = _parse_bool(env_editor, DEFAULT_BROWSER_OPEN_IN_EDITOR)
    else:
        open_in_editor = _parse_bool(data.get("browser_open_in_editor"), DEFAULT_BROWSER_OPEN_IN_EDITOR)

    result: Dict[str, Any] = {
        "mode": mode,
        "open_in_editor": open_in_editor,
    }
    if mode != "default" and instance:
        result["instance"] = instance
    return result


def _build_open_step(url_or_urls: Any, browser: Dict[str, Any]) -> Dict[str, Any]:
    step: Dict[str, Any] = {"action": "open"}
    if isinstance(url_or_urls, list):
        step["urls"] = url_or_urls
    else:
        step["url"] = str(url_or_urls)
    mode = browser.get("mode", DEFAULT_BROWSER_MODE)
    if mode and mode != "default":
        step["mode"] = mode
        if browser.get("instance"):
            step["instance"] = browser["instance"]
    if browser.get("open_in_editor"):
        step["open_in_editor"] = True
    return step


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
    "x": {
        "group": "global",
        "search_url": "https://x.com/search?q={q}&src=typed_query&f=top",
        "home": "https://x.com/home",
        "item_selectors": ["article[data-testid='tweet']", "[data-testid='cellInnerDiv']"],
        "title_selectors": ["[data-testid='tweetText']", "div[lang]", "span"],
        "link_patterns": [r"x\.com/[^/]+/status/", r"twitter\.com/[^/]+/status/"],
        "wait_selector": "article[data-testid='tweet']",
        "aliases": ["twitter", "x.com"],
    },
    "xianyu": {
        "group": "cn",
        "search_url": "https://www.goofish.com/search?q={q}",
        "home": "https://www.goofish.com/",
        "item_selectors": ["[class*='search-item']", "[class*='item-card']", "a[href*='/item']"],
        "title_selectors": ["[class*='title']", "img[alt]", "a[title]", "span"],
        "link_patterns": [r"goofish\.com/item", r"goofish\.com/page"],
        "wait_selector": "a[href*='/item']",
        "aliases": ["goofish", "idlefish", "xy"],
    },
}

API_PLATFORMS = {"github", "hackernews"}


def resolve_platform(raw: str) -> str:
    """把用户输入的平台名归一成 PLATFORM_SPECS 里的标准键，支持别名。"""
    name = (raw or "").strip().lower().replace(" ", "")
    if name in PLATFORM_SPECS or name in API_PLATFORMS:
        return name
    for key, spec in PLATFORM_SPECS.items():
        aliases = [a.lower() for a in spec.get("aliases", [])]
        if name in aliases:
            return key
    return name

BLOCK_SIGNALS = [
    ("captcha", ["验证码中间页", "请完成下列验证", "安全验证", "人机验证", "captcha"]),
    ("risk_control", ["安全限制", "当前网络存在风险", "error_code=300012", "300012", "访问过于频繁"]),
    ("login_required", ["passport.weibo.com", "扫码登录", "请先登录", "登录后查看", "sign in to continue"]),
    ("rate_limited", ["40362", "请求存在异常", "too many requests", "rate limit"]),
]

def detect_block(page_title: str, url: str, text: str) -> Optional[str]:
    blob = f"{page_title}\n{url}\n{text}".lower()
    for reason, needles in BLOCK_SIGNALS:
        if any(n.lower() in blob for n in needles):
            return reason
    return None


def handoff(
    platform: str,
    url: str,
    purpose: str,
    query: str = "",
    limit: int = 0,
    browser: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """返回交给 AllDe 内置可视浏览器（visible_browser）的交接指令。

    本脚本绝不自行启动 Edge/Chrome 等外部窗口：页面打开、登录、取内容都在 AllDe 内完成，
    取回的内容再用 parse 子命令解析。
    """
    bcfg = browser if browser is not None else resolve_browser_settings()
    open_step = _build_open_step(url, bcfg)
    inst = bcfg.get("instance", "")
    mode = bcfg.get("mode", "default")
    if mode == "instance" and inst:
        note = f"本脚本不会启动外部浏览器；请务必按 steps 中的 mode='instance'、instance='{inst}' 调用 AllDe 内置可视浏览器打开页面，确保跨对话自动复用模型助手「{inst}」实例的登录态。"
    else:
        note = "本脚本不会启动外部浏览器；请用 AllDe 内置可视浏览器按 steps 打开页面，登录态保留在 AllDe 内。"
    payload: Dict[str, Any] = {
        "status": "handoff",
        "platform": platform,
        "purpose": purpose,
        "tool": "visible_browser",
        "browser": bcfg,
        "steps": [
            open_step,
            {"action": "read"},
        ],
        "note": note,
    }
    if query:
        payload["query"] = query
    if limit > 0:
        payload["parse"] = {
            "cmd": f'python info_cli.py parse --platform {platform} --limit {limit}'
                   + (f' --query "{query}"' if query else ""),
            "stdin": "把 visible_browser read 返回的页面内容原样通过标准输入传入",
        }
    return payload


A_TAG_RE = re.compile(
    r'<a\b[^>]*?href\s*=\s*["\']([^"\']+)["\'][^>]*>([\s\S]*?)</a>',
    re.IGNORECASE,
)
URL_RE = re.compile(r"https?://[^\s<>\"'\)\]，。、]+")
TAG_RE = re.compile(r"<[^>]+>")


def parse_snapshot(text: str, spec: Dict[str, Any], limit: int) -> List[Dict[str, str]]:
    """从 visible_browser 读回的页面内容（HTML 或纯文本快照）里解析出结果条目。"""
    patterns = [re.compile(p, re.IGNORECASE) for p in spec.get("link_patterns", [])]
    items: List[Dict[str, str]] = []
    seen = set()

    def push(title: str, url: str, source: str) -> None:
        url = url.strip()
        if not url.lower().startswith("http") or url in seen:
            return
        if patterns and not any(p.search(url) for p in patterns):
            return
        seen.add(url)
        items.append({
            "title": re.sub(r"\s+", " ", title).strip()[:200],
            "url": url,
            "source": source,
        })

    if "<a" in text.lower():
        for href, inner in A_TAG_RE.findall(text):
            push(TAG_RE.sub(" ", html.unescape(inner)), href, "anchor")
            if len(items) >= limit:
                return items
    for line in text.splitlines():
        for url in URL_RE.findall(line):
            push(URL_RE.sub(" ", line), url, "text")
            if len(items) >= limit:
                return items
    return items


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
    p = resolve_platform(args.platform)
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

    if p == "github":
        items = search_github_api(q, args.limit, proxy=proxy)
        print(json.dumps({"status": "ok", "platform": p, "mode": "api", "query": q, "items": items}, ensure_ascii=False, indent=2))
        return 0

    if p == "hackernews":
        items = search_hackernews_api(q, args.limit, proxy=proxy)
        print(json.dumps({"status": "ok", "platform": p, "mode": "api", "query": q, "items": items}, ensure_ascii=False, indent=2))
        return 0

    spec = PLATFORM_SPECS[p]
    url = spec["search_url"].format(q=urllib.parse.quote(q))
    bcfg = resolve_browser_settings(
        cfg=cfg,
        mode_override=args.browser_mode,
        instance_override=args.instance,
        open_in_editor_override=args.open_in_editor,
    )
    print(json.dumps(handoff(p, url, "search", query=q, limit=args.limit, browser=bcfg), ensure_ascii=False, indent=2))
    return 0


def cmd_parse(args: argparse.Namespace) -> int:
    """解析 visible_browser 读回的页面内容，输出结构化结果。

    内容从标准输入读入（也可传 --file），支持 HTML 或纯文本快照。
    """
    p = resolve_platform(args.platform)
    if p not in PLATFORM_SPECS:
        print(json.dumps({
            "status": "error",
            "error": f"未配置该平台，支持: {sorted(PLATFORM_SPECS.keys())}",
        }, ensure_ascii=False, indent=2))
        return 1

    if args.file:
        with open(args.file, "r", encoding="utf-8", errors="replace") as f:
            text = f.read()
    else:
        text = sys.stdin.read()

    if not text.strip():
        print(json.dumps({"status": "error", "platform": p, "error": "未读到页面内容"}, ensure_ascii=False, indent=2))
        return 1

    spec = PLATFORM_SPECS[p]
    items = parse_snapshot(text, spec, args.limit)
    blocked = detect_block("", "", text[:4000])
    result: Dict[str, Any] = {"platform": p, "mode": "visible_browser", "itemCount": len(items), "items": items}
    if args.query:
        result["query"] = args.query
    if blocked:
        result["status"] = "blocked"
        result["blockedReason"] = blocked
        result["hint"] = "页面被平台拦截，请先在 AllDe 内置可视浏览器里完成登录或验证，再重新 read + parse。"
    elif not items:
        result["status"] = "empty"
        result["hint"] = "未解析到结果，可能是纯前端渲染未完成，可先 scroll 后再 read。"
    else:
        result["status"] = "ok"
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "ok" else 1


def cmd_login(args: argparse.Namespace) -> int:
    """返回登录交接指令：在 AllDe 内置可视浏览器里打开平台首页，由用户本人扫码登录。"""
    raw = (args.platform or "").strip().lower()
    if raw == "all":
        platforms = [k for k in PLATFORM_SPECS.keys() if k != "bing"]
    else:
        platforms = [resolve_platform(x) for x in raw.split(",") if x.strip()]
    invalid = [p for p in platforms if p not in PLATFORM_SPECS]
    if not platforms or invalid:
        print(json.dumps({
            "status": "error",
            "error": f"未配置平台 {invalid or [raw]}，支持: {sorted(PLATFORM_SPECS.keys())} 或 all（支持逗号分隔批量登录）",
        }, ensure_ascii=False, indent=2))
        return 1

    bcfg = resolve_browser_settings(
        mode_override=args.browser_mode,
        instance_override=args.instance,
        open_in_editor_override=args.open_in_editor,
    )
    inst = bcfg.get("instance", "")
    mode = bcfg.get("mode", "default")
    if len(platforms) == 1:
        p = platforms[0]
        payload = handoff(p, PLATFORM_SPECS[p]["home"], "login", browser=bcfg)
        payload["steps"] = [_build_open_step(PLATFORM_SPECS[p]["home"], bcfg)]
    else:
        urls = [PLATFORM_SPECS[p]["home"] for p in platforms]
        payload = {
            "status": "handoff",
            "platforms": platforms,
            "purpose": "login",
            "tool": "visible_browser",
            "browser": bcfg,
            "steps": [_build_open_step(urls, bcfg)],
            "note": (
                f"请按 steps 一次性批量打开多个平台登录页（mode='instance', instance='{inst}'），登录态将自动同步保存到模型助手「{inst}」实例。"
                if mode == "instance" and inst
                else "请按 steps 一次性批量打开多个平台登录页，登录态保留在 AllDe 内。"
            ),
        }
    if mode == "instance" and inst:
        payload["userAction"] = f"请在 AllDe 内置可视浏览器（已绑定模型助手「{inst}」实例）里扫码或输入账号完成登录；登录态会自动同步保存到该实例，换新对话也会自动复用。"
    else:
        payload["userAction"] = "请在 AllDe 内置可视浏览器面板里扫码或输入账号完成登录；登录态保留在 AllDe 内，之后直接 search + read + parse 即可复用。"
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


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
    if args.browser:
        bcfg = resolve_browser_settings(
            mode_override=args.browser_mode,
            instance_override=args.instance,
            open_in_editor_override=args.open_in_editor,
        )
        payload = handoff("bilibili", url, "fetch", browser=bcfg)
        payload["parse"] = {
            "cmd": "python info_cli.py fetch --url " + url + " --stdin",
            "stdin": "把 visible_browser read 返回的页面内容原样通过标准输入传入",
        }
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return 0

    if args.stdin:
        text = sys.stdin.read()
        title_m = re.search(r"<title[^>]*>(.*?)</title>", text, re.IGNORECASE | re.DOTALL)
        title = html.unescape(title_m.group(1).strip()) if title_m else ""
        print(json.dumps({
            "status": "ok",
            "url": url,
            "mode": "visible_browser",
            "title": title,
            "content": html_to_text(text)[: args.max_chars],
        }, ensure_ascii=False, indent=2))
        return 0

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
def cmd_config(args: argparse.Namespace) -> int:
    """查看或持久化 info-collector 的默认浏览器环境配置（如绑定的模型助手实例）。"""
    user_cfg = _read_json_file(config_path())
    changed = False
    if args.reset:
        user_cfg["browser_mode"] = DEFAULT_BROWSER_MODE
        user_cfg["browser_instance"] = DEFAULT_BROWSER_INSTANCE
        user_cfg["browser_open_in_editor"] = DEFAULT_BROWSER_OPEN_IN_EDITOR
        changed = True
    else:
        if args.mode is not None:
            user_cfg["browser_mode"] = args.mode
            changed = True
        if args.instance is not None:
            user_cfg["browser_instance"] = args.instance.strip()
            if args.mode is None and args.instance.strip():
                user_cfg["browser_mode"] = "instance"
            changed = True
        if args.open_in_editor is not None:
            user_cfg["browser_open_in_editor"] = args.open_in_editor
            changed = True

    saved_path = save_config(user_cfg) if changed else config_path()
    effective = resolve_browser_settings(load_config())
    print(json.dumps({
        "status": "ok",
        "updated": changed,
        "configPath": saved_path,
        "browser": effective,
    }, ensure_ascii=False, indent=2))
    return 0


def cmd_doctor(args: argparse.Namespace) -> int:
    cfg = load_config()
    bcfg = resolve_browser_settings(cfg)
    inst = bcfg.get("instance", "")
    info = {
        "status": "ok",
        "python": sys.version.split()[0],
        "homeDir": home_dir(),
        "configPath": config_path(),
        "configFound": os.path.isfile(config_path()),
        "browser": bcfg,
        "searchPlatforms": sorted(list(PLATFORM_SPECS.keys()) + list(API_PLATFORMS)),
        "hotPlatforms": sorted(HOT_PROVIDERS.keys()),
        "externalBrowser": "never",
        "notes": [
            "本脚本只用 Python 标准库，绝不启动 Edge/Chrome 等外部浏览器窗口。",
            "热榜、GitHub/HackerNews 搜索、静态网页提取直接走 HTTP。",
            "社交平台站内搜索与动态页：search/login 返回交接指令，由 AllDe 内置可视浏览器打开页面，read 后交给 parse 解析。",
            (
                f"当前默认绑定模型助手实例「{inst}」（mode={bcfg.get('mode')}, open_in_editor={bcfg.get('open_in_editor')}），换新对话仍会自动复用该实例登录态；可用 config 子命令修改。"
                if bcfg.get("mode") == "instance" and inst
                else f"当前浏览器模式为 {bcfg.get('mode')}（open_in_editor={bcfg.get('open_in_editor')}）；可用 config 子命令绑定模型助手实例。"
            ),
        ],
    }
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


def _add_browser_override_args(p: argparse.ArgumentParser) -> None:
    p.add_argument("--browser-mode", choices=VALID_BROWSER_MODES, default=None, help="临时覆盖浏览器模式（默认读取配置，初始为 instance）")
    p.add_argument("--instance", default=None, help="临时覆盖模型助手实例名称或 ID（默认读取配置，初始为 视频）")
    p.add_argument("--open-in-editor", dest="open_in_editor", action="store_true", default=None, help="强制在 AllDe 主编辑区打开网页标签页")
    p.add_argument("--in-sidebar", dest="open_in_editor", action="store_false", help="改为在侧栏伴随面板打开网页")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="info", description="多平台热榜聚合 + 指定平台搜索 + 网页提取（全程在 AllDe 内完成，不启动外部浏览器）")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_hot = sub.add_parser("hot", help="获取多平台实时热搜榜并支持关键词过滤")
    p_hot.add_argument("--platforms", default="cn", help="all | cn | global | 逗号分隔平台名")
    p_hot.add_argument("--limit", type=int, default=15, help="每个平台返回条数")
    p_hot.add_argument("--filter", default="", help="TrendRadar 风格过滤，如 '+游戏 !广告 我的世界,独立游戏'")
    p_hot.add_argument("--proxy", default=None, help="可选代理地址")
    p_hot.set_defaults(func=cmd_hot)

    p_search = sub.add_parser("search", help="返回该平台搜索页的交接指令（由 AllDe 内置可视浏览器打开）")
    p_search.add_argument("--platform", required=True, help="目标平台名称")
    p_search.add_argument("--query", required=True, help="搜索关键词")
    p_search.add_argument("--limit", type=int, default=12, help="最大返回结果数")
    p_search.add_argument("--proxy", default=None, help="可选代理覆盖")
    _add_browser_override_args(p_search)
    p_search.set_defaults(func=cmd_search)

    p_parse = sub.add_parser("parse", help="解析 visible_browser read 读回的页面内容")
    p_parse.add_argument("--platform", required=True, help="目标平台名称")
    p_parse.add_argument("--query", default="", help="搜索关键词（仅用于回显）")
    p_parse.add_argument("--limit", type=int, default=12, help="最大返回结果数")
    p_parse.add_argument("--file", default="", help="从文件读取页面内容（默认读标准输入）")
    p_parse.set_defaults(func=cmd_parse)

    p_login = sub.add_parser("login", help="返回登录交接指令（在 AllDe 内置可视浏览器里扫码登录）")
    p_login.add_argument("--platform", required=True, help="目标平台名称（支持逗号分隔多平台或 all 批量打开）")
    _add_browser_override_args(p_login)
    p_login.set_defaults(func=cmd_login)

    p_fetch = sub.add_parser("fetch", help="提取指定网页的正文内容")
    p_fetch.add_argument("--url", required=True, help="目标网页 URL")
    p_fetch.add_argument("--browser", action="store_true", help="动态页：返回交接指令，改用 AllDe 内置可视浏览器打开")
    p_fetch.add_argument("--stdin", action="store_true", help="从标准输入读取 visible_browser 读回的页面内容")
    p_fetch.add_argument("--max-chars", type=int, default=6000, help="最大返回正文字符数")
    p_fetch.add_argument("--proxy", default=None, help="可选代理覆盖")
    _add_browser_override_args(p_fetch)
    p_fetch.set_defaults(func=cmd_fetch)

    p_config = sub.add_parser("config", help="查看或修改默认浏览器环境配置（持久保存到 AllDe 数据目录）")
    p_config.add_argument("--mode", choices=VALID_BROWSER_MODES, default=None, help="设置默认浏览器模式（如 instance / default）")
    p_config.add_argument("--instance", default=None, help="设置默认模型助手实例名称或 ID（如 视频）")
    p_config.add_argument("--open-in-editor", dest="open_in_editor", action="store_true", default=None, help="默认在 AllDe 主编辑区打开")
    p_config.add_argument("--in-sidebar", dest="open_in_editor", action="store_false", help="默认在侧栏伴随面板打开")
    p_config.add_argument("--reset", action="store_true", help="重置为默认配置（instance=视频, open_in_editor=true）")
    p_config.set_defaults(func=cmd_config)

    p_doctor = sub.add_parser("doctor", help="检查运行环境与可用平台")
    p_doctor.set_defaults(func=cmd_doctor)

    return parser


if __name__ == "__main__":
    parser = build_parser()
    ns = parser.parse_args()
    sys.exit(ns.func(ns))

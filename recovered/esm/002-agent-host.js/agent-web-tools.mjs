// dsh-web-tools: Native headless web_search & web_fetch tools for AllDe agent-host.
// Modeled after DeepSeek Harness (packages/web/tool-web + web-fetch-http + pluggable search backend):
// - Zero-config headless HTTP search (Bing -> DuckDuckGo HTML/Lite -> Wikipedia fallback) with 5-min LRU cache,
//   plus optional API-key backends (Tavily / Brave / Exa / SearXNG) when configured in env.
// - Anonymous local HTTP(S) page fetch with SSRF guard, redirect cap (5), 5 MB body cap, 25s timeout,
//   binary content rejection, and HTML-to-readable-text extraction.
import net from "node:net";

var WEB_SEARCH_TOOL_NAME = "web_search";
var WEB_FETCH_TOOL_NAME = "web_fetch";
var WEB_TOOL_NAMES = /* @__PURE__ */ new Set([WEB_SEARCH_TOOL_NAME, WEB_FETCH_TOOL_NAME]);

var WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
var MAX_FETCH_BYTES = 5 * 1024 * 1024;
var MAX_REDIRECTS = 5;
var DEFAULT_FETCH_TIMEOUT_MS = 25e3;
var DEFAULT_SEARCH_TIMEOUT_MS = 18e3;
var SEARCH_CACHE_TTL_MS = 5 * 60 * 1e3;
var SEARCH_CACHE_MAX = 64;

var webSearchCache = /* @__PURE__ */ new Map();

function webSearchToolDefinition() {
  return {
    name: WEB_SEARCH_TOOL_NAME,
    alwaysLoad: true,
    description: "Search the live web headlessly (no browser window) and return ranked results with titles, URLs, and snippets. Proactively call this whenever the user asks about current/recent events, latest versions, release notes, live prices/weather/news, official docs, or any external fact you are not completely certain about—do NOT guess from stale memory or wait for the user to ask to search. Follow up with web_fetch on promising URLs when full page content is needed.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Search query keywords (supports English and Chinese)." },
        count: { type: "integer", minimum: 1, maximum: 20, description: "Maximum number of results to return (default 8)." },
        engine: { type: "string", enum: ["auto", "so360", "bing", "duckduckgo", "wikipedia"], description: "Search engine backend (default auto: uses configured API key if set; otherwise 360 Search for Chinese queries and Bing/DuckDuckGo for English, with automatic fallback)." }
      },
      required: ["query"],
      additionalProperties: false
    }
  };
}

function webFetchToolDefinition() {
  return {
    name: WEB_FETCH_TOOL_NAME,
    alwaysLoad: true,
    description: "Fetch and read the text content of an HTTP(S) web page headlessly (no browser window). Strips HTML boilerplate into clean readable text. Use to read documentation, articles, or URLs returned by web_search.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full http:// or https:// URL to fetch." },
        max_length: { type: "integer", minimum: 1e3, maximum: 1e5, description: "Maximum characters of page text to return (default 30000)." }
      },
      required: ["url"],
      additionalProperties: false
    }
  };
}

function webToolsInstructions(hasSearch, hasFetch) {
  const names = [hasSearch ? WEB_SEARCH_TOOL_NAME : "", hasFetch ? WEB_FETCH_TOOL_NAME : ""].filter(Boolean).join(", ");
  if (!names) return "";
  if (hasSearch) {
    return `Web research (${names}): PROACTIVELY call \`${WEB_SEARCH_TOOL_NAME}\` (without waiting to be told to search) whenever a question involves current/recent events, today/latest/year-specific facts, software/API/model versions or releases, prices/stocks/weather/news, external products/docs, or any non-local fact you are not 100% certain about—never guess from outdated memory. ${hasFetch ? `Use \`${WEB_FETCH_TOOL_NAME}\` to read full pages or user-provided URLs. ` : ""}Fast headless HTTP (no browser popup); only use \`visible_browser\` when the user explicitly asks to open a browser, log in, or interact with a dynamic page.`;
  }
  return `Headless page fetch (\`${WEB_FETCH_TOOL_NAME}\`): call directly to read user-provided URLs or full web pages (fast headless HTTP, no browser popup); only use \`visible_browser\` when the user explicitly asks to open a browser, log in, or interact with a dynamic page.`;
}

function isBuiltinWebTool(name) {
  return WEB_TOOL_NAMES.has(String(name ?? "").trim());
}

function combineAbortSignals(parentSignal, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${Math.round(timeoutMs / 1e3)}s`)), timeoutMs);
  const onParentAbort = () => controller.abort(parentSignal?.reason ?? new Error("Aborted"));
  if (parentSignal) {
    if (parentSignal.aborted) {
      clearTimeout(timer);
      controller.abort(parentSignal.reason ?? new Error("Aborted"));
    } else {
      parentSignal.addEventListener("abort", onParentAbort, { once: true });
    }
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener("abort", onParentAbort);
  };
  return { signal: controller.signal, cleanup };
}

function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  const ipVer = net.isIP(h);
  if (ipVer === 4) {
    const parts = h.split(".").map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    return false;
  }
  if (ipVer === 6) {
    if (h === "::1" || h === "::" || h.startsWith("fe80:") || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("::ffff:127.") || h.startsWith("::ffff:10.") || h.startsWith("::ffff:192.168.")) return true;
    return false;
  }
  return false;
}

function validatePublicHttpUrl(rawUrl) {
  let u;
  try {
    u = new URL(String(rawUrl || "").trim());
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${u.protocol} (only http/https allowed)`);
  }
  if (isPrivateOrBlockedHost(u.hostname)) {
    throw new Error(`Refused to fetch private/loopback host: ${u.hostname}`);
  }
  return u;
}

function decodeHtmlEntities(input) {
  if (!input) return "";
  return String(input)
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&(amp|lt|gt|quot|apos|nbsp|ensp|emsp|thinsp|mdash|ndash|hellip|copy|reg|trade|middot|bull);/gi, (m, name) => {
      switch (name.toLowerCase()) {
        case "amp": return "&";
        case "lt": return "<";
        case "gt": return ">";
        case "quot": return "\"";
        case "apos": return "'";
        case "nbsp":
        case "ensp":
        case "emsp":
        case "thinsp": return " ";
        case "middot": return "·";
        case "bull": return "•";
        case "mdash": return "—";
        case "ndash": return "–";
        case "hellip": return "…";
        case "copy": return "©";
        case "reg": return "®";
        case "trade": return "™";
        default: return m;
      }
    });
}

function stripTagsInline(html) {
  return decodeHtmlEntities(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function htmlToReadableText(html) {
  const raw = String(html || "");
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
  const title = titleMatch ? stripTagsInline(titleMatch[1]).slice(0, 300) : "";
  let body = raw;
  const mainMatch = /<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)>/i.exec(raw);
  if (mainMatch && mainMatch[1].length > 400) {
    body = mainMatch[1];
  } else {
    const bodyMatch = /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(raw);
    if (bodyMatch) body = bodyMatch[1];
  }
  body = body
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|template|svg|iframe|canvas|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, lvl, inner) => `\n\n${"#".repeat(Number(lvl))} ${stripTagsInline(inner)}\n\n`)
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => `\n- ${stripTagsInline(inner)}`)
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|section|article|header|footer|aside|blockquote|pre|tr|ul|ol|dl|dt|dd|table|figure|figcaption)>/gi, "\n")
    .replace(/<(?:td|th)\b[^>]*>/gi, " | ")
    .replace(/<[^>]+>/g, " ");
  const text = decodeHtmlEntities(body)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title, text };
}

function isTextContentType(ct) {
  const lower = String(ct || "").toLowerCase().split(";")[0].trim();
  if (!lower) return true;
  if (lower.startsWith("text/")) return true;
  if (/(?:json|xml|javascript|ecmascript|xhtml|rss|atom|yaml|csv|markdown)/i.test(lower)) return true;
  return false;
}

async function readResponseTextCapped(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== "function") {
    const txt = await res.text();
    return { text: txt.slice(0, maxBytes), byteTruncated: txt.length > maxBytes };
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  let byteTruncated = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      if (total + value.byteLength > maxBytes) {
        const remain = Math.max(0, maxBytes - total);
        if (remain > 0) chunks.push(value.subarray(0, remain));
        byteTruncated = true;
        try { await reader.cancel(); } catch {}
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try { reader.releaseLock(); } catch {}
  }
  const merged = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  return { text: merged.toString("utf8"), byteTruncated };
}

async function fetchWithSafeRedirects(rawUrl, options, parentSignal, timeoutMs) {
  let current = validatePublicHttpUrl(rawUrl);
  const { signal, cleanup } = combineAbortSignals(parentSignal, timeoutMs);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      const res = await fetch(current.toString(), {
        method: options.method || "GET",
        headers: options.headers,
        body: options.body,
        redirect: "manual",
        signal
      });
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get("location");
        if (!loc) return { res, finalUrl: current.toString() };
        if (hop === MAX_REDIRECTS) throw new Error(`Too many redirects (>${MAX_REDIRECTS})`);
        current = validatePublicHttpUrl(new URL(loc, current).toString());
        continue;
      }
      return { res, finalUrl: current.toString() };
    }
    throw new Error(`Too many redirects (>${MAX_REDIRECTS})`);
  } finally {
    cleanup();
  }
}

function decodeBingRedirectUrl(href) {
  if (!href) return "";
  try {
    const u = new URL(href, "https://www.bing.com");
    if (/(?:^|\.)bing\.com$/i.test(u.hostname) && u.pathname.startsWith("/ck/a")) {
      const encoded = u.searchParams.get("u");
      if (encoded && encoded.startsWith("a1")) {
        const b64 = encoded.slice(2).replace(/-/g, "+").replace(/_/g, "/");
        const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - b64.length % 4);
        const decoded = Buffer.from(b64 + pad, "base64").toString("utf8");
        if (/^https?:\/\//i.test(decoded)) return decoded;
      }
    }
    return u.toString();
  } catch {
    return href;
  }
}

function decodeDdgRedirectUrl(href) {
  if (!href) return "";
  try {
    const full = href.startsWith("//") ? `https:${href}` : href;
    const u = new URL(full, "https://duckduckgo.com");
    const uddg = u.searchParams.get("uddg");
    if (uddg && /^https?:\/\//i.test(uddg)) return uddg;
    if (/^https?:\/\//i.test(u.toString()) && !/(?:^|\.)duckduckgo\.com$/i.test(u.hostname)) return u.toString();
    return "";
  } catch {
    return "";
  }
}

function normalizeSearchResults(items, limit) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of items) {
    if (!item || typeof item.url !== "string") continue;
    let url = item.url.trim();
    if (!/^https?:\/\//i.test(url)) continue;
    try {
      const parsed = new URL(url);
      if (isPrivateOrBlockedHost(parsed.hostname)) continue;
      url = parsed.toString();
    } catch {
      continue;
    }
    const key = url.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const title = String(item.title || "").replace(/\s+/g, " ").trim() || url;
    const snippet = String(item.snippet || "").replace(/\s+/g, " ").trim().slice(0, 320);
    out.push({ title, url, snippet });
    if (out.length >= limit) break;
  }
  return out;
}

async function searchViaTavily(query, count, signal) {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) return null;
  const { res } = await fetchWithSafeRedirects("https://api.tavily.com/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": WEB_UA },
    body: JSON.stringify({ api_key: key, query, max_results: count, search_depth: "basic" })
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
  const data = await res.json();
  const items = (Array.isArray(data?.results) ? data.results : []).map((r) => ({
    title: r?.title,
    url: r?.url,
    snippet: r?.content || r?.snippet
  }));
  return { engine: "tavily", results: normalizeSearchResults(items, count) };
}

async function searchViaBrave(query, count, signal) {
  const key = process.env.BRAVE_API_KEY?.trim();
  if (!key) return null;
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${count}`;
  const { res } = await fetchWithSafeRedirects(url, {
    headers: { "Accept": "application/json", "X-Subscription-Token": key, "User-Agent": WEB_UA }
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`Brave HTTP ${res.status}`);
  const data = await res.json();
  const items = (Array.isArray(data?.web?.results) ? data.web.results : []).map((r) => ({
    title: r?.title,
    url: r?.url,
    snippet: r?.description
  }));
  return { engine: "brave", results: normalizeSearchResults(items, count) };
}

async function searchViaExa(query, count, signal) {
  const key = process.env.EXA_API_KEY?.trim();
  if (!key) return null;
  const { res } = await fetchWithSafeRedirects("https://api.exa.ai/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": key, "User-Agent": WEB_UA },
    body: JSON.stringify({ query, numResults: count, contents: { highlights: { numSentences: 2 } } })
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`Exa HTTP ${res.status}`);
  const data = await res.json();
  const items = (Array.isArray(data?.results) ? data.results : []).map((r) => ({
    title: r?.title,
    url: r?.url,
    snippet: Array.isArray(r?.highlights) ? r.highlights.join(" ") : r?.text || ""
  }));
  return { engine: "exa", results: normalizeSearchResults(items, count) };
}

async function searchViaSearxng(query, count, signal) {
  const base = process.env.SEARXNG_URL?.trim();
  if (!base) return null;
  const endpoint = `${base.replace(/\/+$/, "")}/search?q=${encodeURIComponent(query)}&format=json`;
  const { res } = await fetchWithSafeRedirects(endpoint, {
    headers: { "Accept": "application/json", "User-Agent": WEB_UA }
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`SearXNG HTTP ${res.status}`);
  const data = await res.json();
  const items = (Array.isArray(data?.results) ? data.results : []).map((r) => ({
    title: r?.title,
    url: r?.url,
    snippet: r?.content
  }));
  return { engine: "searxng", results: normalizeSearchResults(items, count) };
}

async function searchViaBing(query, count, signal) {
  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=${Math.min(20, Math.max(10, count + 2))}${hasCjk ? "&setlang=zh-Hans" : ""}`;
  const { res } = await fetchWithSafeRedirects(url, {
    headers: {
      "User-Agent": WEB_UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": hasCjk ? "zh-CN,zh;q=0.9,en;q=0.8" : "en-US,en;q=0.9,zh-CN;q=0.7"
    }
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`Bing HTTP ${res.status}`);
  const { text: html } = await readResponseTextCapped(res, 2 * 1024 * 1024);
  const items = [];
  const blockRe = /<li\b[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  for (const m of html.matchAll(blockRe)) {
    const block = m[1];
    const linkMatch = /<h2\b[^>]*>[\s\S]*?<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;
    const rawHref = decodeHtmlEntities(linkMatch[1]);
    const realUrl = decodeBingRedirectUrl(rawHref);
    const title = stripTagsInline(linkMatch[2]);
    let snippet = "";
    const pMatch = /<div\b[^>]*class="[^"]*\bb_caption\b[^"]*"[^>]*>[\s\S]*?<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block)
      || /<p\b[^>]*class="[^"]*\bb_lineclamp\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(block)
      || /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(block);
    if (pMatch) snippet = stripTagsInline(pMatch[1]);
    if (realUrl && title) items.push({ title, url: realUrl, snippet });
  }
  return { engine: "bing", results: normalizeSearchResults(items, count) };
}

async function searchViaSo360(query, count, signal) {
  const url = `https://www.so.com/s?q=${encodeURIComponent(query)}`;
  const { res } = await fetchWithSafeRedirects(url, {
    headers: {
      "User-Agent": WEB_UA,
      "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7"
    }
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`So360 HTTP ${res.status}`);
  const { text: html } = await readResponseTextCapped(res, 2 * 1024 * 1024);
  const primary = [];
  const secondary = [];
  const blockRe = /<li\b[^>]*class="[^"]*\bres-list\b[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  for (const m of html.matchAll(blockRe)) {
    const block = m[1];
    const h3 = /<h3\b[^>]*>([\s\S]*?)<\/h3>/i.exec(block);
    if (!h3) continue;
    const a = /<a\b([^>]*)>([\s\S]*?)<\/a>/i.exec(h3[1]);
    if (!a) continue;
    const attrs = a[1];
    const rawUrl = decodeHtmlEntities(/data-mdurl="([^"]+)"/i.exec(attrs)?.[1] || /href="([^"]+)"/i.exec(attrs)?.[1] || "");
    if (!/^https?:\/\//i.test(rawUrl)) continue;
    const title = stripTagsInline(a[2]);
    if (!title || /^(?:其他人还搜了|相关搜索)$/.test(title)) continue;
    const descMatch = /<p\b[^>]*class="[^"]*\bres-desc\b[^"]*"[^>]*>([\s\S]*?)<\/p>/i.exec(block)
      || /<div\b[^>]*class="[^"]*\bres-rich\b[^"]*"[^>]*>([\s\S]*?)<\/div>/i.exec(block);
    const rawSnippet = descMatch
      ? stripTagsInline(descMatch[1])
      : stripTagsInline(block.replace(/<h3\b[\s\S]*?<\/h3>/i, "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ""));
    const snippet = rawSnippet.replace(/\s*(?:[a-z0-9.-]+\.[a-z]{2,}\s+)?(?:反馈|快照|举报|查看更多)\s*$/i, "").trim();
    const entry = { title, url: rawUrl, snippet };
    if (/^https?:\/\/(?:image\.so\.com|tv\.360kan\.com|v\.360kan\.com|ai\.so\.com|www\.so\.com\/link)/i.test(rawUrl)) {
      secondary.push(entry);
    } else {
      primary.push(entry);
    }
  }
  return { engine: "so360", results: normalizeSearchResults([...primary, ...secondary], count) };
}

async function searchViaDuckDuckGo(query, count, signal) {
  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const headers = {
    "User-Agent": WEB_UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": hasCjk ? "zh-CN,zh;q=0.9,en;q=0.8" : "en-US,en;q=0.9"
  };
  const endpoints = [
    `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
    `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`
  ];
  let lastErr;
  for (const endpoint of endpoints) {
    try {
      const { res } = await fetchWithSafeRedirects(endpoint, { headers }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
      if (!res.ok) {
        lastErr = new Error(`DuckDuckGo HTTP ${res.status}`);
        continue;
      }
      const { text: html } = await readResponseTextCapped(res, 15e5);
      const items = [];
      if (endpoint.includes("/html/")) {
        const links = [...html.matchAll(/<a\b[^>]*class="[^"]*\bresult__a\b[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
        const snippets = [...html.matchAll(/<(?:a|div)\b[^>]*class="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi)];
        for (let i = 0; i < links.length; i += 1) {
          const url = decodeDdgRedirectUrl(decodeHtmlEntities(links[i][1]));
          const title = stripTagsInline(links[i][2]);
          const snippet = snippets[i] ? stripTagsInline(snippets[i][1]) : "";
          if (url && title) items.push({ title, url, snippet });
        }
      } else {
        const links = [...html.matchAll(/<a\b[^>]*class="[^"]*\bresult-link\b[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)];
        const snippets = [...html.matchAll(/<td\b[^>]*class="[^"]*\bresult-snippet\b[^"]*"[^>]*>([\s\S]*?)<\/td>/gi)];
        for (let i = 0; i < links.length; i += 1) {
          const url = decodeDdgRedirectUrl(decodeHtmlEntities(links[i][1]));
          const title = stripTagsInline(links[i][2]);
          const snippet = snippets[i] ? stripTagsInline(snippets[i][1]) : "";
          if (url && title) items.push({ title, url, snippet });
        }
      }
      const normalized = normalizeSearchResults(items, count);
      if (normalized.length > 0) return { engine: "duckduckgo", results: normalized };
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return { engine: "duckduckgo", results: [] };
}

async function searchViaWikipedia(query, count, signal) {
  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const host = hasCjk ? "zh.wikipedia.org" : "en.wikipedia.org";
  const url = `https://${host}/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${Math.min(10, count)}&utf8=1&format=json`;
  const { res } = await fetchWithSafeRedirects(url, {
    headers: { "User-Agent": "AllDe-WebSearch/1.0 (https://allde.app)", "Accept": "application/json" }
  }, signal, DEFAULT_SEARCH_TIMEOUT_MS);
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  const data = await res.json();
  const hits = Array.isArray(data?.query?.search) ? data.query.search : [];
  const items = hits.map((h) => ({
    title: String(h?.title || ""),
    url: `https://${host}/wiki/${encodeURIComponent(String(h?.title || "").replace(/ /g, "_"))}`,
    snippet: stripTagsInline(h?.snippet || "")
  }));
  return { engine: "wikipedia", results: normalizeSearchResults(items, count) };
}

function getCachedSearch(key) {
  const entry = webSearchCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > SEARCH_CACHE_TTL_MS) {
    webSearchCache.delete(key);
    return null;
  }
  webSearchCache.delete(key);
  webSearchCache.set(key, entry);
  return entry.value;
}

function setCachedSearch(key, value) {
  if (webSearchCache.has(key)) webSearchCache.delete(key);
  webSearchCache.set(key, { at: Date.now(), value });
  while (webSearchCache.size > SEARCH_CACHE_MAX) {
    const oldest = webSearchCache.keys().next().value;
    if (oldest === void 0) break;
    webSearchCache.delete(oldest);
  }
}

async function runWebSearch(args, signal) {
  const query = typeof args?.query === "string" ? args.query.trim() : "";
  if (!query) return { isError: true, text: "web_search requires a non-empty `query` string." };
  const count = Number.isInteger(args?.count) ? Math.min(20, Math.max(1, args.count)) : 8;
  const engine = typeof args?.engine === "string" && ["auto", "so360", "bing", "duckduckgo", "wikipedia"].includes(args.engine) ? args.engine : "auto";
  const cacheKey = `${engine}\0${count}\0${query.toLowerCase()}`;
  const cached = getCachedSearch(cacheKey);
  if (cached) return { isError: false, text: cached };

  const hasCjk = /[\u4e00-\u9fff]/.test(query);
  const providers = engine === "so360"
    ? [searchViaSo360]
    : engine === "bing"
      ? [searchViaBing]
      : engine === "duckduckgo"
        ? [searchViaDuckDuckGo]
        : engine === "wikipedia"
          ? [searchViaWikipedia]
          : hasCjk
            ? [searchViaTavily, searchViaBrave, searchViaExa, searchViaSearxng, searchViaSo360, searchViaBing, searchViaDuckDuckGo, searchViaWikipedia]
            : [searchViaTavily, searchViaBrave, searchViaExa, searchViaSearxng, searchViaBing, searchViaDuckDuckGo, searchViaSo360, searchViaWikipedia];

  const errors = [];
  for (const provider of providers) {
    signal?.throwIfAborted();
    try {
      const res = await provider(query, count, signal);
      if (!res) continue;
      if (Array.isArray(res.results) && res.results.length > 0) {
        const blocks = res.results.map((r, i) => [
          `${i + 1}. ${r.title}`,
          `   URL: ${r.url}`,
          r.snippet ? `   ${r.snippet}` : ""
        ].filter(Boolean).join("\n"));
        const text = `Search results for "${query}" (engine: ${res.engine}, ${res.results.length} results):\n\n${blocks.join("\n\n")}`;
        setCachedSearch(cacheKey, text);
        return { isError: false, text };
      }
    } catch (err) {
      if (signal?.aborted) throw err;
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  const errNote = errors.length ? ` (${errors.slice(0, 3).join("; ")})` : "";
  return { isError: false, text: `No web search results found for "${query}"${errNote}. Try rephrasing the query or fetching a known URL with web_fetch.` };
}

async function runWebFetch(args, signal) {
  const rawUrl = typeof args?.url === "string" ? args.url.trim() : "";
  if (!rawUrl) return { isError: true, text: "web_fetch requires a non-empty `url` string." };
  const maxLength = Number.isInteger(args?.max_length) ? Math.min(1e5, Math.max(1e3, args.max_length)) : 3e4;
  try {
    const { res, finalUrl } = await fetchWithSafeRedirects(rawUrl, {
      headers: {
        "User-Agent": WEB_UA,
        "Accept": "text/html,application/xhtml+xml,text/plain,application/json,application/xml;q=0.9,*/*;q=0.5",
        "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7"
      }
    }, signal, DEFAULT_FETCH_TIMEOUT_MS);
    const contentType = res.headers.get("content-type") || "";
    if (!res.ok) {
      return { isError: true, text: `web_fetch failed: HTTP ${res.status} ${res.statusText || ""} (${finalUrl})`.trim() };
    }
    if (!isTextContentType(contentType)) {
      return { isError: true, text: `web_fetch skipped non-text content (${contentType}) at ${finalUrl}.` };
    }
    const { text: rawText, byteTruncated } = await readResponseTextCapped(res, MAX_FETCH_BYTES);
    const isHtml = /html/i.test(contentType) || /^\s*<(?:!doctype|html|head|body)\b/i.test(rawText.slice(0, 512));
    let title = "";
    let body = rawText;
    if (isHtml) {
      const extracted = htmlToReadableText(rawText);
      title = extracted.title;
      body = extracted.text;
    } else {
      body = rawText.replace(/\r\n?/g, "\n").trim();
    }
    const totalLen = body.length;
    const truncated = totalLen > maxLength || byteTruncated;
    const clipped = totalLen > maxLength ? body.slice(0, maxLength) : body;
    const header = [
      title ? `Title: ${title}` : "",
      `URL: ${finalUrl}`,
      `Status: ${res.status}`
    ].filter(Boolean).join("\n");
    const footer = truncated ? `\n\n[Truncated at ${clipped.length} chars${byteTruncated ? " (5MB raw cap)" : `; total ${totalLen} chars`}]` : "";
    return { isError: false, text: `${header}\n\n${clipped || "(empty page body)"}${footer}` };
  } catch (err) {
    if (signal?.aborted) throw err;
    return { isError: true, text: `web_fetch error for ${rawUrl}: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function executeBuiltinWebTool({ call, toolName, args, signal, startedAt }) {
  const t0 = startedAt ?? Date.now();
  try {
    const out = toolName === WEB_SEARCH_TOOL_NAME
      ? await runWebSearch(args, signal)
      : await runWebFetch(args, signal);
    return {
      call,
      toolName,
      toolResult: { isError: Boolean(out.isError) },
      toolText: out.text,
      toolImages: [],
      durationMs: Date.now() - t0
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    return {
      call,
      toolName,
      toolResult: { isError: true },
      toolText: `${toolName} failed: ${err instanceof Error ? err.message : String(err)}`,
      toolImages: [],
      durationMs: Date.now() - t0
    };
  }
}

export {
  WEB_SEARCH_TOOL_NAME,
  WEB_FETCH_TOOL_NAME,
  WEB_TOOL_NAMES,
  webSearchToolDefinition,
  webFetchToolDefinition,
  webToolsInstructions,
  isBuiltinWebTool,
  runWebSearch,
  runWebFetch,
  executeBuiltinWebTool
};

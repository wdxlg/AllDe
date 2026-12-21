// AllDe: Bridge 页「隧道代理」区块（tunnel-proxy-step01）。
// 导入订阅 / 节点链接，选择系统代理、直连或某个节点给隧道程序使用，并显示每个节点到
// Cloudflare 边缘、Tailscale 控制面、Tailscale DERP 的延迟。数据与操作都在扩展端（allde.bridge.tunnelProxy.*）。
// proxy-ui-20261128: 版式按 Arena 模型助手 v1425 代理页重排（统计胶囊 + 右侧操作、紧凑「代理方式」卡、节点源卡 + 居中添加弹窗、
// 单行筛选、地区标签、勾选后才出现的批量栏、固定列宽表格 + 延迟胶囊、分页）。命令与参数不变，只改界面。
// proxy-ui-fix-20261128: 按真实主题（Dark 2026 / Light 2026，125% 缩放）修整：表格不再自带滚动条（随页面滚动，表头吸顶）；
// 按钮改用 VS Code 原生按钮变量（主按钮 / 次按钮 + 描边），不再被页面的「透明次按钮」规则盖掉；卡片间距、筛选下拉宽度统一；
// 「节点」卡未选时只显示一行灰字；节点源提示最多两行。
import { Disposable } from "./module-0012.mjs";
import { $, addDisposableListener, append, clearNode } from "./module-0075.mjs";
import { Button } from "./module-0546.mjs";
import { defaultButtonStyles } from "./module-0513.mjs";
import { Codicon } from "./module-0085.mjs";

var TUNNEL_PROXY_GET_STATE = "allde.bridge.tunnelProxy.getState";
var TUNNEL_PROXY_SET_MODE = "allde.bridge.tunnelProxy.setMode";
var TUNNEL_PROXY_IMPORT = "allde.bridge.tunnelProxy.import";
var TUNNEL_PROXY_UPDATE_SOURCE = "allde.bridge.tunnelProxy.updateSource";
var TUNNEL_PROXY_REMOVE_SOURCE = "allde.bridge.tunnelProxy.removeSource";
var TUNNEL_PROXY_TEST = "allde.bridge.tunnelProxy.test";
var TUNNEL_PROXY_PICK_DIRECTORY = "allde.bridge.tunnelProxy.pickDirectory";
var TUNNEL_PROXY_REMOVE_NODES = "allde.bridge.tunnelProxy.removeNodes";
var TUNNEL_PROXY_REMOVE_TIMED_OUT = "allde.bridge.tunnelProxy.removeTimedOut";
// tunnel-proxy-import-step01: 导入方式与 Arena 模型助手一致（订阅链接 / HTTP / HTTPS / SOCKS5 / v2rayN / Clash），另保留粘贴分享链接。
var IMPORT_TYPES = [
  { type: "subscription", label: "订阅链接" },
  { type: "text", label: "分享链接 / 文本" },
  { type: "http", label: "HTTP" },
  { type: "https", label: "HTTPS" },
  { type: "socks5", label: "SOCKS5" },
  { type: "v2rayn", label: "v2rayN" },
  { type: "clash", label: "Clash" }
];
var SOURCE_KIND_LABELS = { subscription: "订阅", text: "手动", http: "HTTP", https: "HTTPS", socks5: "SOCKS5", v2rayn: "v2rayN 目录", clash: "Clash 目录" };
// proxy-ui-20261128: 表头用短名，完整名称和用途放在悬停提示里。
var TARGET_SHORT_LABELS = { cloudflare: "CF 边缘", trycloudflare: "快速隧道", tailscale: "TS 控制面", derp: "TS DERP" };
var PAGE_SIZES = [50, 100, 200];
var PAGE_SIZE_KEY = "allde.bridge.tunnelProxy.pageSize";
var REGION_TOP = 8;

function styleInput(input) {
  input.style.width = "100%";
  input.style.boxSizing = "border-box";
  input.style.marginTop = "6px";
  return input;
}

// proxy-ui-20261128: 按节点名称归类地区（与 Arena 模型助手相同的规则：先看国旗，再看中英文地名，最后看地区代码），不做任何网络查询。
var REGION_RULES = [
  ["HK", "香港", /香港|hong[\s-]?kong/i, "HK"], ["TW", "台湾", /台湾|台灣|台北|taiwan/i, "TW"],
  ["JP", "日本", /日本|东京|東京|大阪|\bjapan\b|\btokyo\b|\bosaka\b/i, "JP|JPN"],
  ["SG", "新加坡", /新加坡|狮城|獅城|singapore/i, "SG|SGP"],
  ["US", "美国", /美国|美國|洛杉矶|洛杉磯|圣何塞|硅谷|纽约|紐約|西雅图|芝加哥|达拉斯|united[\s-]?states|\bamerica\b|los[\s-]?angeles|san[\s-]?jose|\bseattle\b/i, "US|USA"],
  ["KR", "韩国", /韩国|韓國|首尔|首爾|\bkorea\b|\bseoul\b/i, "KR|KOR"],
  ["GB", "英国", /英国|英國|伦敦|倫敦|united[\s-]?kingdom|\bbritain\b|\blondon\b/i, "UK|GB|GBR"],
  ["DE", "德国", /德国|德國|法兰克福|\bgermany\b|\bfrankfurt\b/i, "DE|DEU"],
  ["FR", "法国", /法国|法國|巴黎|\bfrance\b|\bparis\b/i, "FR|FRA"],
  ["NL", "荷兰", /荷兰|荷蘭|阿姆斯特丹|netherlands|amsterdam/i, "NL"],
  ["CA", "加拿大", /加拿大|多伦多|温哥华|\bcanada\b|\btoronto\b|\bvancouver\b/i, "CA"],
  ["AU", "澳大利亚", /澳大利亚|澳大利亞|澳洲|悉尼|\baustralia\b|\bsydney\b/i, "AU"],
  ["RU", "俄罗斯", /俄罗斯|俄羅斯|莫斯科|\brussia\b|\bmoscow\b/i, "RU"],
  ["IN", "印度", /印度(?!尼)|孟买|\bindia\b|\bmumbai\b/i, "IN"],
  ["TR", "土耳其", /土耳其|\bturkey\b|\bturkiye\b/i, "TR"],
  ["MY", "马来西亚", /马来西亚|馬來西亞|吉隆坡|malaysia/i, "MY"],
  ["TH", "泰国", /泰国|泰國|曼谷|thailand|bangkok/i, "TH"], ["VN", "越南", /越南|vietnam/i, "VN"],
  ["PH", "菲律宾", /菲律宾|菲律賓|philippines/i, "PH"], ["ID", "印度尼西亚", /印尼|印度尼西亚|印度尼西亞|indonesia/i, ""],
  ["BR", "巴西", /巴西|\bbrazil\b/i, "BR"], ["AR", "阿根廷", /阿根廷|argentina/i, "AR"],
  ["MO", "澳门", /澳门|澳門|\bmacau\b|\bmacao\b/i, "MO"],
  ["CN", "中国大陆", /中国|中國|大陆|大陸|北京|上海|广州|深圳|\bchina\b|\bshanghai\b|\bbeijing\b/i, "CN"],
  ["CH", "瑞士", /瑞士|switzerland|\bzurich\b/i, "CH"], ["SE", "瑞典", /瑞典|\bsweden\b|stockholm/i, "SE"],
  ["FI", "芬兰", /芬兰|芬蘭|finland|helsinki/i, "FI"], ["NO", "挪威", /挪威|\bnorway\b|\boslo\b/i, "NO"],
  ["ES", "西班牙", /西班牙|\bspain\b|\bmadrid\b/i, "ES"], ["IT", "意大利", /意大利|義大利|\bitaly\b|\bmilan\b/i, "IT"],
  ["IE", "爱尔兰", /爱尔兰|愛爾蘭|\bireland\b|\bdublin\b/i, "IE"], ["NZ", "新西兰", /新西兰|紐西蘭|new[\s-]?zealand/i, "NZ"],
  ["AE", "阿联酋", /阿联酋|阿聯酋|迪拜|dubai|united[\s-]?arab[\s-]?emirates/i, "AE|UAE"],
  ["ZA", "南非", /南非|south[\s-]?africa/i, "ZA"], ["MX", "墨西哥", /墨西哥|\bmexico\b/i, "MX"],
  ["PL", "波兰", /波兰|波蘭|\bpoland\b/i, "PL"]
].map(([key, label, words, code]) => ({ key, label, words, code: code ? new RegExp("(^|[^A-Za-z0-9])(?:" + code + ")(?=$|[^A-Za-z])", ["IN", "NO", "IT"].includes(key) ? "" : "i") : null }));
var REGION_NAMES = { other: "其他" };
for (const rule of REGION_RULES) REGION_NAMES[rule.key] = rule.label;
var REGION_CACHE = new Map();
var regionDisplay;
try { regionDisplay = typeof Intl !== "undefined" && Intl.DisplayNames ? new Intl.DisplayNames(["zh-CN"], { type: "region" }) : void 0; } catch { regionDisplay = void 0; }
function regionLabel(key) {
  if (REGION_NAMES[key]) return REGION_NAMES[key];
  try { const label = regionDisplay?.of(key); if (label && label !== key && key !== "ZZ") return REGION_NAMES[key] = label; } catch { }
  return "";
}
function nodeRegion(name) {
  name = String(name ?? "");
  if (REGION_CACHE.has(name)) return REGION_CACHE.get(name);
  let key = "";
  for (const flag of name.match(/[\u{1F1E6}-\u{1F1FF}]{2}/gu) ?? []) {
    const code = Array.from(flag).map((c) => String.fromCharCode(c.codePointAt(0) - 0x1F1E6 + 65)).join("");
    if (regionLabel(code)) { key = code; break; }
  }
  if (!key) {
    const bare = name.replace(/\d+(?:\.\d+)?\s*(?:GB|TB|MB)\b/gi, " "); // 「剩余流量：128 GB」不算英国
    const rule = REGION_RULES.find((r) => r.words.test(bare)) ?? REGION_RULES.find((r) => r.code && r.code.test(bare));
    key = rule ? rule.key : "other";
  }
  if (REGION_CACHE.size >= 20000) REGION_CACHE.clear();
  REGION_CACHE.set(name, key);
  return key;
}

// tunnel-proxy-latency-fix-step01: 节点表滚动条用编辑器主题色（细条、无白底、无箭头），表格不再横向溢出。
// proxy-ui-20261128: 整块样式重写；颜色全部取编辑器主题变量，日间 / 夜间主题都可用。
var TABLE_STYLE_ID = "allde-bridge-tunnel-proxy-style";
var STYLE_VERSION = "proxy-ui-fix-20261221-fluent";
var P = ".allde-bridge-tunnel-proxy";
var T = ".allde-bridge-tunnel-proxy-table";
// proxy-ui-fix-20261128: 按钮规则要压过 Bridge 页的 .allde-bridge.allde-bridge … .monaco-button（!important），所以前缀加重。
var B = `.allde-bridge ${P}${P}`;
var BORDER = "var(--ad-surface-stroke, color-mix(in srgb, var(--vscode-foreground) 8%, transparent))";
var HOVER_BORDER = "var(--ad-line-hover, color-mix(in srgb, var(--vscode-foreground) 16%, transparent))";
var SOFT_BORDER = "var(--ad-line-subtle, color-mix(in srgb, var(--vscode-foreground) 6%, transparent))";
var MUTED = "var(--vscode-descriptionForeground)";
var HOVER = "var(--ad-bg-hover, var(--vscode-toolbar-hoverBackground, rgba(90,93,94,.22)))";
var GOOD = "var(--vscode-testing-iconPassed, #73c991)";
var WARN = "var(--vscode-editorWarning-foreground, #cca700)";
var BAD = "var(--vscode-errorForeground, #f14c4c)";
function ensureTableStyle(doc) {
  if (!doc) return;
  const old = doc.getElementById(TABLE_STYLE_ID);
  if (old && old.dataset.v === STYLE_VERSION) return;
  old?.remove(); // oc-mcp-page-ui-20261128: 新样式替换旧样式
  const style = doc.createElement("style");
  style.id = TABLE_STYLE_ID;
  style.dataset.v = STYLE_VERSION;
  style.textContent = [
    // 头部：标题 + 统计胶囊，右侧操作
    `${P} { display: flex; flex-direction: column; gap: 12px; min-width: 0; }`,
    `${P} .oc-tp-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; margin: 0; }`,
    `${P} .oc-tp-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; flex: 0 1 auto; min-width: 0; }`,
    `${P} .oc-tp-title > .allde-bridge-label { margin: 0 4px 0 0; font-size: 13px !important; }`,
    `${P} .oc-tp-stat { display: inline-flex; align-items: center; gap: 4px; height: 20px; padding: 0 8px; border-radius: 6px; font-size: 11px; color: ${MUTED}; border: 1px solid ${BORDER}; background: var(--ad-bg-1, transparent); white-space: nowrap; font-variant-numeric: tabular-nums; }`,
    `${P} .oc-tp-stat b { color: var(--vscode-foreground); font-weight: 600; }`,
    `${P} .oc-tp-stat.oc-tp-good b { color: ${GOOD}; }`,
    `${P} .oc-tp-stat.oc-tp-mode-chip { color: var(--vscode-textLink-foreground); border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 42%, transparent); background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 10%, transparent); max-width: 260px; overflow: hidden; text-overflow: ellipsis; }`,
    `${P} .oc-tp-toolbar { display: flex; flex: none; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 0 auto !important; padding: 0 !important; }`,
    // 统一按钮：26px 高、6px 圆角；主按钮 = button-background，次按钮 = 轻量填充 + 柔和描边。
    `${B} .monaco-button { box-sizing: border-box !important; display: inline-flex !important; align-items: center !important; justify-content: center !important; gap: 5px !important; flex: none !important; width: auto !important; min-width: 0 !important; height: 26px !important; min-height: 26px !important; line-height: normal !important; padding: 0 10px !important; margin: 0 !important; font-size: 12px !important; border-radius: 6px !important; white-space: nowrap !important; box-shadow: none !important; outline: none !important; background: var(--vscode-button-background) !important; color: var(--vscode-button-foreground) !important; border: 1px solid transparent !important; transition: background-color 120ms ease, border-color 120ms ease !important; }`,
    `${B} .monaco-button:hover:not(.disabled) { background: var(--vscode-button-hoverBackground, var(--vscode-button-background)) !important; }`,
    `${B} .monaco-button:focus-visible { outline: 1px solid ${HOVER_BORDER} !important; outline-offset: 1px !important; }`,
    `${B} .monaco-button.secondary { background: var(--ad-bg-2, color-mix(in srgb, var(--vscode-foreground) 6.5%, transparent)) !important; color: var(--vscode-foreground) !important; border-color: ${BORDER} !important; }`,
    `${B} .monaco-button.secondary:hover:not(.disabled) { background: ${HOVER} !important; border-color: ${HOVER_BORDER} !important; }`,
    `${B} .monaco-button .codicon { margin: 0 !important; font-size: 14px !important; color: inherit !important; }`,
    `${B} .monaco-button.oc-tp-icon-btn { width: 26px !important; padding: 0 !important; }`,
    `${B} .monaco-button.disabled { opacity: .5 !important; cursor: default !important; }`,
    `${B} button.allde-bridge-copy-url { box-sizing: border-box !important; height: 26px !important; min-height: 26px !important; padding: 0 10px !important; margin: 0 !important; border-radius: 6px !important; font-size: 12px !important; background: var(--ad-bg-2, color-mix(in srgb, var(--vscode-foreground) 6.5%, transparent)) !important; color: var(--vscode-foreground) !important; border: 1px solid ${BORDER} !important; box-shadow: none !important; }`,
    `${B} button.allde-bridge-copy-url:hover { background: ${HOVER} !important; border-color: ${HOVER_BORDER} !important; }`,
    `${B} button.allde-bridge-copy-url[aria-checked=true] { border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 48%, transparent) !important; background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 14%, transparent) !important; color: var(--vscode-foreground) !important; font-weight: 600; }`,
    `.vs-dark ${P} input[type=checkbox], .vs-dark ${P} select, .hc-black ${P} input[type=checkbox], .hc-black ${P} select { color-scheme: dark; }`,
    `${P} .oc-tp-sep { width: 1px; height: 14px; background: color-mix(in srgb, var(--vscode-foreground) 14%, transparent); margin: 0 2px; }`,
    `${P} .oc-tp-title .oc-tp-info { margin: 0 4px 0 -4px; }`,
    `${P} .oc-tp-info { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; color: ${MUTED}; cursor: help; border-radius: 6px; }`,
    `${P} .oc-tp-info:hover { color: var(--vscode-foreground); background: ${HOVER}; }`,
    `${P} .oc-tp-info .codicon { font-size: 14px; }`,
    // 代理方式卡 + 节点源卡
    `${P} .oc-tp-card { border: 1px solid ${BORDER}; border-radius: 8px; padding: 10px 12px 12px; background: var(--ad-bg-1, color-mix(in srgb, var(--vscode-foreground) 3%, var(--vscode-editor-background))); min-width: 0; transition: border-color 120ms ease; }`,
    `${P} .oc-tp-card:hover { border-color: ${HOVER_BORDER}; }`,
    `${P} .oc-tp-card-head { display: flex; align-items: center; gap: 6px; margin: 0 0 10px; min-height: 26px; }`,
    `${P} .oc-tp-card-head h4 { margin: 0 !important; font-size: 12px !important; font-weight: 600 !important; color: var(--vscode-foreground) !important; }`,
    `${P} .oc-tp-card-head .oc-tp-grow { flex: 1 1 auto; }`,
    `${P} .oc-tp-card-head .oc-tp-count-badge { font-size: 11px; color: ${MUTED}; font-variant-numeric: tabular-nums; }`,
    `${P} .oc-tp-modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: 1fr; align-items: stretch; gap: 8px; }`,
    `${P} button.oc-tp-mode { box-sizing: border-box; display: flex; flex-direction: column; justify-content: flex-start; align-items: stretch; gap: 6px; min-width: 0; min-height: 56px; margin: 0; padding: 8px 10px; text-align: left; font: inherit; font-size: 12px; color: var(--vscode-foreground); background: var(--vscode-editor-background); border: 1px solid ${BORDER}; border-radius: 6px; cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; }`,
    `${P} button.oc-tp-mode:hover:not(:disabled) { background: ${HOVER}; border-color: ${HOVER_BORDER}; }`,
    `${P} button.oc-tp-mode.oc-tp-on { border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 48%, transparent); box-shadow: inset 2.5px 0 0 var(--ad-accent, var(--vscode-focusBorder)); background: var(--ad-bg-selected, color-mix(in srgb, var(--vscode-focusBorder) 9%, transparent)); cursor: default; }`,
    `${P} button.oc-tp-mode:disabled:not(.oc-tp-on) { opacity: .55; cursor: default; }`,
    `${P} .oc-tp-mode-top { display: flex; align-items: center; gap: 6px; min-width: 0; }`,
    `${P} .oc-tp-mode-top .codicon { font-size: 14px; color: ${MUTED}; flex: none; }`,
    `${P} button.oc-tp-mode.oc-tp-on .oc-tp-mode-top .codicon { color: var(--ad-accent, var(--vscode-focusBorder)); }`,
    `${P} .oc-tp-mode-name { font-weight: 600; flex: none; }`,
    `${P} .oc-tp-mode-detail { color: ${MUTED}; font-size: 11px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
    `${P} .oc-tp-mini { display: flex; gap: 4px; flex-wrap: nowrap; overflow: hidden; min-height: 18px; align-items: center; }`,
    `${P} .oc-tp-mode-empty { display: flex; align-items: center; min-height: 18px; color: ${MUTED}; font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
    `${P} .oc-tp-sources { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }`,
    `${P} .oc-tp-source { position: relative; display: flex; flex-direction: column; gap: 4px; min-width: 0; padding: 8px 10px; border: 1px solid ${BORDER}; border-radius: 6px; background: var(--vscode-editor-background); cursor: pointer; font-size: 12px; transition: background-color 120ms ease, border-color 120ms ease; }`,
    `${P} .oc-tp-source:hover { background: ${HOVER}; border-color: ${HOVER_BORDER}; }`,
    `${P} .oc-tp-source.oc-tp-on { border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 48%, transparent); background: var(--ad-bg-selected, color-mix(in srgb, var(--vscode-focusBorder) 9%, transparent)); }`,
    `${P} .oc-tp-src-top { display: flex; align-items: center; gap: 6px; min-width: 0; }`,
    `${P} .oc-tp-src-top strong { font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
    `${P} .oc-tp-src-top .oc-tp-grow { flex: 1 1 auto; }`,
    `${P} .oc-tp-src-sub { display: flex; align-items: center; gap: 4px; min-width: 0; color: ${MUTED}; font-size: 11px; }`,
    `${P} .oc-tp-src-sub span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`,
    `${P} .oc-tp-src-sub .oc-tp-grow { flex: 1 1 auto; }`,
    `${P} .oc-tp-src-warn { color: ${WARN}; font-size: 11px; line-height: 16px; white-space: normal; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; }`,
    `${P} .oc-tp-count { color: ${MUTED}; font-variant-numeric: tabular-nums; }`,
    `${P} .oc-tp-tag { display: inline-flex; align-items: center; height: 16px; padding: 0 6px; border-radius: 6px; font-size: 10px; letter-spacing: .2px; color: ${MUTED}; border: 1px solid ${BORDER}; white-space: nowrap; flex: none; text-transform: uppercase; }`,
    `${P} .oc-tp-empty { color: ${MUTED}; font-size: 12px; padding: 6px 2px; }`,
    // 筛选行 + 地区标签 + 批量栏
    `${P} .oc-tp-filter { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }`,
    `${P} .oc-tp-search { position: relative; flex: 1 1 220px; min-width: 160px; }`,
    `${P} .oc-tp-search .codicon { position: absolute; left: 8px; top: 50%; transform: translateY(-50%); font-size: 13px; color: ${MUTED}; pointer-events: none; }`,
    `${P} .oc-tp-search input.allde-bridge-input { display: block; width: 100%; height: 26px !important; min-height: 26px !important; margin: 0 !important; box-sizing: border-box; padding: 0 8px 0 26px !important; font-size: 12px; line-height: 24px; color: var(--vscode-input-foreground); border-radius: 6px !important; }`,
    `${P} label.oc-tp-select { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 4px 0 8px; box-sizing: border-box; border: 1px solid ${BORDER}; border-radius: 6px; background: var(--ad-bg-input, var(--vscode-dropdown-background, var(--vscode-input-background))); font-size: 11px; color: ${MUTED}; flex: none; transition: border-color 120ms ease; }`,
    `${P} label.oc-tp-select:hover, ${P} label.oc-tp-select:focus-within { border-color: ${HOVER_BORDER}; }`,
    `${P} .oc-tp-selects { flex: 1 1 520px; min-width: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }`,
    `${P} .oc-tp-selects label.oc-tp-select { width: auto; min-width: 0; }`,
    `${P} .oc-tp-selects label.oc-tp-select > span { flex: none; }`,
    `${P} .oc-tp-selects label.oc-tp-select select { flex: 1 1 auto; width: 0; min-width: 0; max-width: none; text-overflow: ellipsis; }`,
    `@container (max-width: 480px) { ${P} .oc-tp-selects { grid-template-columns: repeat(2, minmax(0, 1fr)); } }`,
    `${P} label.oc-tp-select select { height: 24px; max-width: 128px; margin: 0; padding: 0 2px; border: 0; outline: 0; background: transparent; color: var(--vscode-dropdown-foreground, var(--vscode-foreground)); font: inherit; font-size: 12px; cursor: pointer; }`,
    `${P} label.oc-tp-select select option { background: var(--vscode-dropdown-listBackground, var(--vscode-dropdown-background)); color: var(--vscode-dropdown-foreground, var(--vscode-foreground)); }`,
    `${P} .oc-tp-chips { display: flex; flex-wrap: wrap; gap: 6px 4px; align-items: center; margin-top: -4px; }`,
    `${P} .oc-tp-chips:empty { display: none; }`,
    `${P} button.oc-tp-chip { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 8px; font: inherit; font-size: 12px; color: var(--vscode-foreground); background: transparent; border: 1px solid ${BORDER}; border-radius: 6px; cursor: pointer; white-space: nowrap; }`,
    `${P} button.oc-tp-chip:hover { background: ${HOVER}; border-color: ${HOVER_BORDER}; }`,
    `${P} button.oc-tp-chip.oc-tp-on { border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 45%, transparent); background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 12%, transparent); color: var(--vscode-foreground); font-weight: 600; }`,
    `${P} button.oc-tp-chip .oc-tp-code { font-size: 9px; font-weight: 700; letter-spacing: .3px; padding: 0 4px; border-radius: 4px; color: ${MUTED}; background: color-mix(in srgb, var(--vscode-foreground) 9%, transparent); }`,
    `${P} button.oc-tp-chip .oc-tp-count { font-size: 11px; }`,
    `${P} button.oc-tp-chip.oc-tp-more { color: ${MUTED}; border-style: dashed; }`,
    `${P} .oc-tp-chip-sep { width: 1px; height: 14px; background: color-mix(in srgb, var(--vscode-foreground) 14%, transparent); margin: 0 2px; }`,
    `${P} .oc-tp-selbar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: 30px; padding: 2px 6px 2px 10px; box-sizing: border-box; border-radius: 6px; font-size: 12px; background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 10%, transparent); border: 1px solid color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 38%, transparent); }`,
    `${P} .oc-tp-selbar[hidden] { display: none; }`,
    `${P} .oc-tp-selbar .oc-tp-grow { flex: 1 1 auto; }`,
    `${P} .oc-tp-selbar b { font-variant-numeric: tabular-nums; }`,
    `${B} button.oc-tp-btn { box-sizing: border-box; height: 24px; margin: 0; padding: 0 10px; font: inherit; font-size: 12px; color: var(--vscode-foreground); background: var(--ad-bg-2, color-mix(in srgb, var(--vscode-foreground) 6.5%, transparent)); border: 1px solid ${BORDER}; border-radius: 6px; cursor: pointer; white-space: nowrap; }`,
    `${B} button.oc-tp-btn:hover:not(:disabled) { background: ${HOVER}; border-color: ${HOVER_BORDER}; }`,
    `${B} button.oc-tp-btn.oc-tp-danger { color: ${BAD}; border-color: color-mix(in srgb, ${BAD} 40%, transparent); }`,
    `${B} button.oc-tp-btn.oc-tp-danger.oc-tp-armed { color: var(--vscode-button-foreground); background: ${BAD}; border-color: transparent; }`,
    `${B} button.oc-tp-btn:disabled { opacity: .45; cursor: default; }`,
    // hark-node-scroll-20261128: 用户要求节点表固定高度、在框内上下滚动（不再随行数无限变长）；表头在框内吸顶。
    `${T} { border: 1px solid ${BORDER}; border-radius: 8px; overflow-x: hidden; overflow-y: auto; max-height: min(480px, 60vh); overscroll-behavior: contain; }`,
    `${T} > table { overflow: visible !important; max-width: none !important; margin: 0; }`,
    // 外层「连接设置」卡片是 overflow: hidden，会让表头只相对卡片吸顶（等于不吸顶）；换成同样裁边、但不成为滚动容器的 clip。
    `.allde-bridge details.allde-bridge-card:has(${P}) { overflow: clip; }`,
    `${T} table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12px; font-variant-numeric: tabular-nums; }`,
    `${T} th::before { content: ""; position: absolute; left: -1px; right: -1px; bottom: 100%; height: 12px; background: inherit; pointer-events: none; }`,
    `${T} th::after { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 1px; background: ${BORDER}; pointer-events: none; }`,
    `${T} th { position: sticky; top: 0; z-index: 2; height: 30px; padding: 0 8px; text-align: left; font-weight: 500; font-size: 11px; color: ${MUTED}; white-space: nowrap; overflow: visible; background: var(--vscode-editorWidget-background, var(--vscode-editor-background)); border-bottom: 1px solid ${BORDER}; }`,
    `${T} td { height: 38px; padding: 0 8px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; border-bottom: 1px solid ${SOFT_BORDER}; }`,
    `${T} tbody tr:last-child td { border-bottom: none; }`,
    `${T} th.oc-tp-c, ${T} td.oc-tp-c { text-align: center; padding: 0; }`,
    `${T} th.oc-tp-num, ${T} td.oc-tp-num { text-align: right; }`,
    `${T} input[type=checkbox] { margin: 0; vertical-align: middle; cursor: pointer; accent-color: var(--vscode-button-background); }`,
    `${T} tbody tr:hover td { background: var(--vscode-list-hoverBackground); }`,
    `${T} tbody tr.oc-tp-selectable { cursor: pointer; }`,
    `${T} tbody tr.oc-tp-checked td { background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 9%, transparent); }`,
    `${T} tr.oc-tp-active td { background: var(--ad-bg-selected, var(--vscode-list-inactiveSelectionBackground, rgba(128,128,128,.14))); }`,
    `${T} tr.oc-tp-active td:first-child { box-shadow: inset 2.5px 0 0 var(--ad-accent, var(--vscode-focusBorder)); }`,
    `${T} tr.oc-tp-active .oc-tp-node-name { font-weight: 600; }`,
    `${T} .oc-tp-node { display: flex; align-items: center; gap: 6px; min-width: 0; }`,
    `${T} .oc-tp-node .oc-tp-code { flex: none; width: 20px; font-size: 9px; font-weight: 700; letter-spacing: .3px; color: ${MUTED}; text-align: center; }`,
    `${T} .oc-tp-node-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 0 1 auto; }`,
    `${T} .oc-tp-node .oc-tp-src { flex: 0 10 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: ${MUTED}; font-size: 11px; }`,
    `${T} .oc-tp-tag { display: inline-flex; align-items: center; height: 16px; padding: 0 6px; border-radius: 6px; font-size: 10px; color: ${MUTED}; border: 1px solid ${BORDER}; white-space: nowrap; flex: none; text-transform: uppercase; }`,
    `${T} td.oc-tp-actions { text-align: right; padding-right: 6px; }`,
    `${T} .oc-tp-badge { display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 7px; border-radius: 6px; font-size: 11px; color: ${GOOD}; background: color-mix(in srgb, ${GOOD} 16%, transparent); }`,
    `${T} .oc-tp-badge .codicon { font-size: 12px; }`,
    `${T} tbody tr .oc-tp-hover { visibility: hidden; }`,
    `${T} tbody tr:hover .oc-tp-hover, ${T} tbody tr:focus-within .oc-tp-hover { visibility: visible; }`,
    `${T} .oc-tp-empty-row td { height: 72px; text-align: center; color: ${MUTED}; white-space: normal; }`,
    // 延迟胶囊（表格与代理方式卡共用）
    `${P} .oc-tp-pill { display: inline-flex; align-items: center; justify-content: center; min-width: 46px; height: 20px; padding: 0 7px; box-sizing: border-box; border-radius: 6px; font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }`,
    `${P} .oc-tp-pill.oc-tp-good { color: ${GOOD}; background: color-mix(in srgb, ${GOOD} 15%, transparent); }`,
    `${P} .oc-tp-pill.oc-tp-warn { color: ${WARN}; background: color-mix(in srgb, ${WARN} 15%, transparent); }`,
    `${P} .oc-tp-pill.oc-tp-bad { color: ${BAD}; background: color-mix(in srgb, ${BAD} 13%, transparent); }`,
    `${P} .oc-tp-pill.oc-tp-none { color: ${MUTED}; background: transparent; font-weight: 400; }`,
    `${P} .oc-tp-pill.oc-tp-pending { color: ${MUTED}; background: color-mix(in srgb, var(--vscode-foreground) 6%, transparent); font-weight: 400; }`,
    `${P} .oc-tp-mini .oc-tp-pill { min-width: 0; height: 16px; padding: 0 5px; font-size: 10px; }`,
    // 底部：匹配数 + 分页
    `${P} .oc-tp-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; font-size: 12px; color: ${MUTED}; }`,
    `${P} .oc-tp-foot .oc-tp-grow { flex: 1 1 auto; }`,
    `${P} .oc-tp-foot .oc-tp-page { font-variant-numeric: tabular-nums; min-width: 40px; text-align: center; color: var(--vscode-foreground); }`,
    `${P} .oc-tp-link { background: none; border: none; padding: 0 6px; height: 22px; font: inherit; font-size: 12px; color: var(--vscode-textLink-foreground); cursor: pointer; border-radius: 6px; }`,
    `${P} .oc-tp-link:hover { background: ${HOVER}; }`,
    `${P} .oc-tp-icon { display: inline-flex; align-items: center; justify-content: center; width: 24px; height: 24px; padding: 0; background: none; border: none; color: var(--vscode-icon-foreground, var(--vscode-foreground)); cursor: pointer; border-radius: 6px; vertical-align: middle; flex: none; }`,
    `${P} .oc-tp-icon:hover { background: ${HOVER}; }`,
    `${P} .oc-tp-link:disabled, ${P} .oc-tp-icon:disabled { opacity: .4; cursor: default; }`,
    `${P} .oc-tp-error { color: var(--vscode-errorForeground); font-size: 12px; white-space: pre-line; }`,
    `${P} .oc-tp-error:empty { display: none; }`,
    // 添加节点源：居中弹窗（<dialog> 顶层显示，不撑长页面）
    `${P} dialog.oc-tp-dialog { width: min(560px, calc(100vw - 48px)); max-height: calc(100vh - 80px); overflow: auto; box-sizing: border-box; padding: 0; color: var(--vscode-foreground); background: var(--vscode-editorWidget-background, var(--vscode-editor-background)); border: 1px solid ${HOVER_BORDER}; border-radius: 12px; box-shadow: var(--ad-shadow-modal, 0 24px 64px rgba(0,0,0,.46)); }`,
    `${P} dialog.oc-tp-dialog::backdrop { background: rgba(0,0,0,.44); backdrop-filter: blur(6px); }`,
    `${P} .oc-tp-dialog-head { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 10px 0 16px; border-bottom: 1px solid ${BORDER}; }`,
    `${P} .oc-tp-dialog-head h4 { flex: 1 1 auto; margin: 0 !important; font-size: 13px !important; color: var(--vscode-foreground) !important; }`,
    `${P} .allde-bridge-tunnel-proxy-import { padding: 12px 16px 16px; font-size: 12px; }`,
    `${P} .allde-bridge-tunnel-proxy-types { display: flex; flex-wrap: wrap; gap: 6px !important; }`,
    `${P} .allde-bridge-tunnel-proxy-types button.allde-bridge-copy-url { height: 26px !important; padding: 0 10px !important; border-radius: 6px !important; }`,
    `${P} .allde-bridge-tunnel-proxy-types button.allde-bridge-copy-url[aria-checked=true] { border-color: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 48%, transparent) !important; background: color-mix(in srgb, var(--ad-accent, var(--vscode-focusBorder)) 14%, transparent) !important; }`,
    `${P} .oc-tp-dialog-help { color: ${MUTED}; font-size: 11px; margin-top: 6px; }`,
    `${P} .oc-tp-dialog-actions { display: flex; justify-content: flex-end; gap: 8px !important; margin-top: 14px; }`,
    `${B} .oc-tp-dialog-actions .monaco-button { height: 28px !important; min-height: 28px !important; padding: 0 14px !important; }`,
    // 窄宽度：代理方式改成单列，节点源列隐藏
    `@container (max-width: 620px) { ${P} .oc-tp-modes { grid-template-columns: minmax(0, 1fr); } ${T} .oc-tp-src { display: none; } }`
  ].join("\n");
  (doc.head ?? doc.documentElement).appendChild(style);
}

function delayText(value) {
  if (value === void 0 || value === null) return "—";
  return Number(value) > 0 ? `${Number(value)} ms` : "超时";
}

// 门限沿用本区块原来的语义：<300 ms 绿、<800 ms 黄、更高或超时红、未测灰。
function delayTone(value) {
  const ms = Number(value);
  if (value === void 0 || value === null) return "oc-tp-none";
  if (!(ms > 0)) return "oc-tp-bad";
  if (ms < 300) return "oc-tp-good";
  if (ms < 800) return "oc-tp-warn";
  return "oc-tp-bad";
}

function delayColor(value) {
  const ms = Number(value);
  if (value === void 0 || value === null) return "var(--vscode-descriptionForeground)";
  if (!(ms > 0)) return "var(--vscode-errorForeground)";
  if (ms < 300) return "var(--vscode-testing-iconPassed)";
  if (ms < 800) return "var(--vscode-editorWarning-foreground)";
  return "var(--vscode-errorForeground)";
}

function bestDelay(row) {
  const values = Object.values(row.delays ?? {}).map(Number).filter((v) => v > 0);
  return values.length ? Math.min(...values) : Number.POSITIVE_INFINITY;
}

/** proxy-ui-20261128: 可用 = 至少一个地址测通；超时 = 测过且全部不通；未测 = 没有任何结果。 */
function rowStatus(row) {
  const values = Object.values(row.delays ?? {});
  if (!values.length) return "untested";
  return values.some((v) => Number(v) > 0) ? "ok" : "dead";
}

function timeText(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function codicon(id) {
  return $(`span.codicon.codicon-${id}`);
}

function readPageSize() {
  try { const value = Number(globalThis.localStorage?.getItem(PAGE_SIZE_KEY)); if (PAGE_SIZES.includes(value)) return value; } catch { }
  return 100;
}

var AllDeTunnelProxySection = class extends Disposable {
  static _cachedState = void 0;
  constructor(parent, commandService) {
    super();
    this.commandService = commandService;
    this.busy = false;
    this.state = void 0;
    this.disposed = false;
    this.pollTimer = void 0;
    this.rowOrder = [];
    // proxy-ui-20261128: 纯界面状态（筛选、勾选、分页），不发任何命令。
    this.view = { q: "", source: "", proto: "", status: "", sort: "delay", sortDir: "asc", region: "", page: 0, pageSize: readPageSize(), regionsOpen: false };
    this.selected = new Set();
    this.deleteArmTimer = void 0;
    this._register({ dispose: () => { this.disposed = true; clearTimeout(this.pollTimer); clearTimeout(this.deleteArmTimer); if (this.importDialog?.open) this.importDialog.close(); } });
    const field = append(parent, $(".allde-bridge-field.allde-bridge-tunnel-proxy"));
    this.field = field; // hark-proxy-per-mode
    ensureTableStyle(field.ownerDocument);

    // ── 头部：标题 + 统计胶囊 │ ⓘ 刷新 清理 更新节点源 [测速]
    const head = append(field, $(".oc-tp-head"));
    const title = append(head, $(".oc-tp-title"));
    append(title, $("label.allde-bridge-label", void 0, "隧道代理"));
    this.infoIcon = append(title, $("span.oc-tp-info", { tabindex: "0", role: "img", "aria-label": "说明" })); // proxy-ui-fix-20261128: ⓘ 跟在标题后面，不混在操作按钮里
    append(this.infoIcon, codicon("info"));
    this.stats = append(title, $(".oc-tp-stats"));
    this.stats.style.display = "contents";
    this.summary = $("span"); // 说明文字不挂到页面上，放进 ⓘ 提示
    const controls = append(head, $(".oc-tp-toolbar")); // proxy-ui-fix-20261128: 不用 .allde-bridge-controls（页面会把里面的按钮刷成透明次按钮）
    this.refreshButton = this._register(new Button(controls, { ...defaultButtonStyles, supportIcons: true, secondary: true, title: "刷新" }));
    this.refreshButton.label = `$(${Codicon.refresh.id})`;
    this.refreshButton.element.classList.add("oc-tp-icon-btn");
    this._register(this.refreshButton.onDidClick(() => void this.refresh()));
    // hark-node-delete: 一键清理上次测速里所有目标都超时的节点。
    this.cleanButton = this._register(new Button(controls, { ...defaultButtonStyles, supportIcons: true, secondary: true, title: "删除上次测速中到每个地址都超时的节点（没测过的不动；只从列表删除，不改订阅本身）" }));
    this.cleanButton.label = `$(${Codicon.trash.id})`;
    this.cleanButton.element.classList.add("oc-tp-icon-btn");
    append(controls, $("span.oc-tp-sep")); // proxy-ui-fix-20261128: 图标按钮 │ 文字按钮
    this.updateAllButton = this._register(new Button(controls, { ...defaultButtonStyles, supportIcons: true, secondary: true, title: "依次重新读取每个订阅 / v2rayN / Clash 节点源" }));
    this.updateAllButton.label = `$(sync) 更新节点源`;
    this._register(this.updateAllButton.onDidClick(() => void this.updateAllSources()));
    this._register(this.cleanButton.onDidClick(() => void this.run(TUNNEL_PROXY_REMOVE_TIMED_OUT)));
    this.testButton = this._register(new Button(controls, { ...defaultButtonStyles, supportIcons: true, title: "测系统代理、直连和每个节点到隧道会用到的每个地址（Cloudflare 边缘、快速隧道 API、Tailscale 控制面、Tailscale DERP）的延迟" }));
    this.testButton.element.classList.add("oc-tp-primary");
    this.testButton.label = `$(${Codicon.pulse.id}) 测速`;
    this._register(this.testButton.onDidClick(() => void this.run(TUNNEL_PROXY_TEST)));

    // ── 代理方式卡
    const modeCard = append(field, $(".oc-tp-card.oc-tp-mode-card"));
    const modeHead = append(modeCard, $(".oc-tp-card-head"));
    append(modeHead, $("h4", void 0, "代理方式"));
    const modeInfo = append(modeHead, $("span.oc-tp-info", { tabindex: "0", role: "img", "aria-label": "说明" }));
    append(modeInfo, codicon("info"));
    modeInfo.title = "隧道程序（cloudflared、tailscaled）连外网时用的代理；ngrok 不走这里。\n系统代理：使用 Windows 当前的系统代理，没有就等同直连。\n直连：不经过任何代理。\n节点：由内置 mihomo 内核在本机开一个端口，转发到所选节点；在下方节点表点一行即可换节点。\n小胶囊是上次测速到各地址的延迟，悬停看地址。";
    append(modeHead, $("span.oc-tp-grow"));
    this.modeNote = append(modeHead, $("span.oc-tp-count-badge"));
    this.modeList = append(modeCard, $(".oc-tp-modes"));

    // ── 节点源卡
    const sourceCard = append(field, $(".oc-tp-card.oc-tp-source-card"));
    const sourceHead = append(sourceCard, $(".oc-tp-card-head"));
    append(sourceHead, $("h4", void 0, "节点源"));
    this.sourceCount = append(sourceHead, $("span.oc-tp-count-badge"));
    append(sourceHead, $("span.oc-tp-grow"));
    this.importToggleButton = this._register(new Button(sourceHead, { ...defaultButtonStyles, supportIcons: true, secondary: true, title: "导入订阅链接、分享链接 / Clash YAML、HTTP / HTTPS / SOCKS5 代理，或读取 v2rayN / Clash 目录" }));
    this.importToggleButton.label = `$(${Codicon.add.id}) 添加`;
    this._register(this.importToggleButton.onDidClick(() => this.toggleImport()));
    this.sourceList = append(sourceCard, $(".allde-bridge-tunnel-proxy-sources.oc-tp-sources"));

    // ── 添加节点源弹窗（同一套表单，原来是内嵌面板）
    const doc = field.ownerDocument ?? document;
    this.importDialog = append(field, doc.createElement("dialog"));
    this.importDialog.className = "oc-tp-dialog";
    this.importDialog.setAttribute("aria-label", "添加节点源");
    this._register(addDisposableListener(this.importDialog, "keydown", (event) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.toggleImport(false); }
    }));
    this._register(addDisposableListener(this.importDialog, "mousedown", (event) => {
      if (event.target === this.importDialog) this.toggleImport(false); // 点遮罩关闭
    }));
    const dialogHead = append(this.importDialog, $(".oc-tp-dialog-head"));
    append(dialogHead, $("h4", void 0, "添加节点源"));
    const closeDialog = append(dialogHead, $("button.oc-tp-icon", { type: "button", title: "关闭", "aria-label": "关闭" }));
    append(closeDialog, codicon(Codicon.close.id));
    closeDialog.onclick = () => this.toggleImport(false);
    this.importPanel = append(this.importDialog, $(".allde-bridge-tunnel-proxy-import"));
    this.importType = "subscription";
    const typeRow = append(this.importPanel, $(".allde-bridge-controls.allde-bridge-tunnel-proxy-types"));
    typeRow.setAttribute("role", "radiogroup");
    typeRow.setAttribute("aria-label", "导入方式");
    typeRow.style.flexWrap = "wrap";
    this.importTypeButtons = new Map();
    for (const { type, label } of IMPORT_TYPES) {
      const button = append(typeRow, $("button.allde-bridge-copy-url", void 0, label));
      button.type = "button";
      button.setAttribute("role", "radio");
      button.onclick = () => this.setImportType(type);
      this.importTypeButtons.set(type, button);
    }
    this.importName = styleInput(append(this.importPanel, $("input.allde-bridge-input")));
    this.importName.type = "text";
    this.importName.placeholder = "名称（可选，如：日常节点）";
    this.importName.maxLength = 80;
    this.urlFields = append(this.importPanel, $("div"));
    this.importUrl = styleInput(append(this.urlFields, $("input.allde-bridge-input")));
    this.importUrl.type = "password";
    this.importUrl.autocomplete = "off";
    this.importUrl.spellcheck = false;
    this.importUrl.placeholder = "订阅链接 https://…（默认隐藏）";
    this.textFields = append(this.importPanel, $("div"));
    this.importText = styleInput(append(this.textFields, $("textarea.allde-bridge-input")));
    this.importText.rows = 4;
    this.importText.spellcheck = false;
    this.importText.placeholder = "一行一个节点链接（ss:// vmess:// vless:// trojan:// hysteria2:// …），或 Base64 订阅内容、Clash YAML";
    this.importText.style.resize = "vertical";
    this.hostFields = append(this.importPanel, $("div"));
    const hostRow = append(this.hostFields, $("div"));
    hostRow.style.display = "flex";
    hostRow.style.gap = "6px";
    this.importHost = styleInput(append(hostRow, $("input.allde-bridge-input")));
    this.importHost.placeholder = "主机地址（IP 或主机名）";
    this.importHost.spellcheck = false;
    this.importHost.style.flex = "1";
    this.importPort = styleInput(append(hostRow, $("input.allde-bridge-input")));
    this.importPort.placeholder = "端口";
    this.importPort.inputMode = "numeric";
    this.importPort.maxLength = 5;
    this.importPort.style.width = "90px";
    this.importPort.style.flex = "0 0 90px";
    this.importUser = styleInput(append(this.hostFields, $("input.allde-bridge-input")));
    this.importUser.placeholder = "用户名（可选）";
    this.importUser.autocomplete = "off";
    this.importPassword = styleInput(append(this.hostFields, $("input.allde-bridge-input")));
    this.importPassword.type = "password";
    this.importPassword.autocomplete = "off";
    this.importPassword.placeholder = "密码（可选）";
    this.dirFields = append(this.importPanel, $("div"));
    const dirRow = append(this.dirFields, $("div"));
    dirRow.style.display = "flex";
    dirRow.style.gap = "6px";
    dirRow.style.alignItems = "center";
    this.importDirectory = styleInput(append(dirRow, $("input.allde-bridge-input")));
    this.importDirectory.spellcheck = false;
    this.importDirectory.style.flex = "1";
    const pick = append(dirRow, $("button.allde-bridge-copy-url", void 0, "选择目录…"));
    pick.type = "button";
    pick.style.marginTop = "6px";
    pick.onclick = () => void this.pickDirectory();
    this.dirHelp = append(this.dirFields, $(".oc-tp-dialog-help")); // proxy-ui-20261128: 弹窗里有空间，说明重新显示
    const importActions = append(this.importPanel, $(".oc-tp-dialog-actions")); // proxy-ui-fix-20261128: 同上，「导入」保持主按钮
    const cancelImport = this._register(new Button(importActions, { ...defaultButtonStyles, secondary: true }));
    cancelImport.label = "取消";
    this._register(cancelImport.onDidClick(() => this.toggleImport(false)));
    this.importButton = this._register(new Button(importActions, { ...defaultButtonStyles, supportIcons: true }));
    this.importButton.label = `$(${Codicon.cloudDownload.id}) 导入`;
    this._register(this.importButton.onDidClick(() => void this.importNodes()));
    this.setImportType("subscription");

    // ── 单行筛选：搜索 + 节点源 / 协议 / 状态 / 排序
    const filter = append(field, $(".oc-tp-filter"));
    const search = append(filter, $(".oc-tp-search"));
    append(search, codicon("search"));
    this.searchInput = append(search, $("input.allde-bridge-input"));
    this.searchInput.type = "search";
    this.searchInput.placeholder = "搜索节点名称或协议";
    this.searchInput.spellcheck = false;
    this._register(addDisposableListener(this.searchInput, "input", () => { this.view.q = this.searchInput.value.trim().toLowerCase(); this.view.page = 0; this.renderRows(); }));
    const selects = append(filter, $(".oc-tp-selects")); // proxy-ui-fix-20261128: 四个下拉等宽一组，窄时整组换到下一行
    const makeSelect = (label, key, options) => {
      const wrap = append(selects, $("label.oc-tp-select"));
      append(wrap, $("span", void 0, label));
      const select = append(wrap, $("select"));
      this.enhanceSelect(select, wrap); // hark-themed-select
      this.fillSelect(select, options, this.view[key]);
      this._register(addDisposableListener(select, "change", () => {
        this.view[key] = select.value;
        if (key === "sort") this.view.sortDir = "asc"; // hark-col-sort
        if (key !== "sort") this.view.page = 0;
        if (key === "source") this.renderSources();
        this.renderRows();
      }));
      return select;
    };
    this.sourceSelect = makeSelect("节点源", "source", [["", "全部"]]);
    this.protoSelect = makeSelect("协议", "proto", [["", "全部"]]);
    this.statusSelect = makeSelect("状态", "status", [["", "全部"], ["ok", "可用"], ["dead", "超时"], ["untested", "未测"]]);
    this.sortSelect = makeSelect("排序", "sort", [["delay", "最快延迟"], ["t:cloudflare", "CF 边缘"], ["t:trycloudflare", "快速隧道"], ["t:tailscale", "TS 控制面"], ["t:derp", "TS DERP"], ["name", "名称"], ["source", "节点源"], ["import", "导入顺序"]]); // hark-col-sort

    // ── 地区标签、批量栏
    this.chips = append(field, $(".oc-tp-chips"));
    this.selbar = append(field, $(".oc-tp-selbar"));
    this.selbar.hidden = true;
    this.selText = append(this.selbar, $("span"));
    const clearSel = append(this.selbar, $("button.oc-tp-link", { type: "button" }, "清除选择"));
    clearSel.onclick = () => { this.selected.clear(); this.renderRows(); };
    append(this.selbar, $("span.oc-tp-grow"));
    this.selUse = append(this.selbar, $("button.oc-tp-btn", { type: "button" }, "使用此节点"));
    this.selUse.onclick = () => { const [name] = this.selected; if (name) void this.run(TUNNEL_PROXY_SET_MODE, "node", name); };
    this.selDelete = append(this.selbar, $("button.oc-tp-btn.oc-tp-danger", { type: "button" }, "删除已选"));
    this.selDelete.title = "只从列表删除，不改订阅本身";
    this.selDelete.onclick = () => this.deleteSelected();

    // ── 节点表（proxy-ui-fix-20261128: 不设高度、不自带滚动条，跟页面一起滚动；表头相对页面吸顶）
    const tableWrap = append(field, $(".allde-bridge-tunnel-proxy-table"));
    this.tableWrap = tableWrap;
    this.table = append(tableWrap, $("table"));
    // hark-node-delete: 全局样式 .allde-bridge table{display:block} 让表格按内容变宽，最后的「使用」列被挤出可视区，节点就选不了了。
    this.table.style.display = "table";
    this.table.style.overflow = "visible"; // proxy-ui-fix-20261128: 全局 .allde-bridge table{overflow-x:auto} 会让表格自己成为滚动容器，表头就吸不了顶
    this.table.style.tableLayout = "fixed";
    this.table.style.width = "100%";
    this.table.style.borderCollapse = "collapse";
    this.table.style.fontSize = "12px";

    // ── 底部：匹配数 │ 每页 · 翻页
    const foot = append(field, $(".oc-tp-foot"));
    this.matchText = append(foot, $("span"));
    append(foot, $("span.oc-tp-grow"));
    const sizeWrap = append(foot, $("label.oc-tp-select"));
    append(sizeWrap, $("span", void 0, "每页"));
    this.pageSizeSelect = append(sizeWrap, $("select"));
    this.enhanceSelect(this.pageSizeSelect, sizeWrap); // hark-themed-select
    this.fillSelect(this.pageSizeSelect, PAGE_SIZES.map((n) => [String(n), String(n)]), String(this.view.pageSize));
    this._register(addDisposableListener(this.pageSizeSelect, "change", () => {
      this.view.pageSize = Number(this.pageSizeSelect.value) || 100;
      this.view.page = 0;
      try { globalThis.localStorage?.setItem(PAGE_SIZE_KEY, String(this.view.pageSize)); } catch { }
      this.renderRows();
    }));
    this.prevPage = append(foot, $("button.oc-tp-icon", { type: "button", title: "上一页", "aria-label": "上一页" }));
    append(this.prevPage, codicon("chevron-left"));
    this.prevPage.onclick = () => { if (this.view.page > 0) { this.view.page--; this.renderRows(); } };
    this.pageText = append(foot, $("span.oc-tp-page"));
    this.nextPage = append(foot, $("button.oc-tp-icon", { type: "button", title: "下一页", "aria-label": "下一页" }));
    append(this.nextPage, codicon("chevron-right"));
    this.nextPage.onclick = () => { this.view.page++; this.renderRows(); };

    this.error = append(field, $(".oc-tp-error"));
    const details = parent.closest?.("details");
    if (details) this._register(addDisposableListener(details, "toggle", () => { if (details.open) void this.refresh(); }));
    if (AllDeTunnelProxySection._cachedState) this.render(AllDeTunnelProxySection._cachedState);
    void this.refresh();
  }

  /** hark-themed-select: 原生下拉弹出的是系统白色列表，和主题不搭；改成按主题绘制的弹出菜单。
   *  原 <select> 仍是数据和显示本体（value / change 事件不变），只把弹出列表换掉。 */
  enhanceSelect(select, wrap) {
    select.style.appearance = "none";
    select.style.webkitAppearance = "none";
    select.style.cursor = "pointer";
    select.style.paddingRight = "2px";
    select.style.outline = "none"; // hark-themed-select-v2: 去掉选中框里那个内框，焦点只显示在外框上
    if (wrap.parentElement?.classList.contains("oc-tp-selects")) { wrap.style.width = "100%"; select.style.flex = "1 1 auto"; select.style.width = "0"; select.style.minWidth = "0"; select.style.maxWidth = "none"; }
    wrap.style.cursor = "pointer";
    const chevron = append(wrap, codicon(Codicon.chevronDown.id));
    chevron.style.fontSize = "12px";
    chevron.style.opacity = "0.7";
    chevron.style.marginRight = "6px";
    chevron.style.pointerEvents = "none";
    chevron.style.flex = "none";
    const doc = select.ownerDocument ?? document;
    let menu;
    const close = () => {
      if (!menu) return;
      menu.remove();
      menu = void 0;
      doc.removeEventListener("mousedown", onOutside, true);
      doc.defaultView?.removeEventListener("blur", close);
      doc.removeEventListener("scroll", close, true);
      wrap.style.borderColor = "";
    };
    const onOutside = (event) => { if (menu && !menu.contains(event.target) && !wrap.contains(event.target)) close(); };
    const pick = (value) => {
      close();
      if (select.value === value) return;
      select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const open = () => {
      if (menu) { close(); return; }
      if (select.disabled) return;
      const rect = wrap.getBoundingClientRect();
      menu = doc.createElement("div");
      menu.setAttribute("role", "listbox");
      Object.assign(menu.style, {
        position: "fixed", zIndex: "10000", left: rect.left + "px", minWidth: rect.width + "px", maxHeight: "300px", overflowY: "auto",
        boxSizing: "border-box", padding: "4px", borderRadius: "6px", fontSize: "12px",
        background: "var(--vscode-dropdown-background, var(--vscode-editorWidget-background, #252526))",
        color: "var(--vscode-dropdown-foreground, var(--vscode-foreground, #cccccc))",
        border: "1px solid var(--vscode-dropdown-border, var(--vscode-widget-border, #454545))",
        fontFamily: "var(--vscode-font-family)",
        boxShadow: "0 4px 16px var(--vscode-widget-shadow, rgba(0,0,0,.36))"
      });
      for (const option of [...select.options]) {
        const item = doc.createElement("div");
        item.setAttribute("role", "option");
        const selected = option.value === select.value;
        Object.assign(item.style, { display: "flex", alignItems: "center", gap: "6px", height: "26px", padding: "0 10px 0 6px", borderRadius: "4px", cursor: "pointer", whiteSpace: "nowrap" });
        const mark = append(item, codicon(Codicon.check.id));
        mark.style.fontSize = "12px";
        mark.style.visibility = selected ? "visible" : "hidden";
        append(item, $("span", void 0, option.textContent ?? ""));
        if (selected) item.style.color = "var(--vscode-textLink-foreground)";
        item.addEventListener("mouseenter", () => { item.style.background = "var(--vscode-list-hoverBackground, rgba(255,255,255,.08))"; });
        item.addEventListener("mouseleave", () => { item.style.background = ""; item.style.color = selected ? "var(--vscode-textLink-foreground)" : ""; });
        item.addEventListener("mousedown", (event) => { event.preventDefault(); pick(option.value); });
        menu.appendChild(item);
      }
      // hark-themed-select-v2: 主题颜色变量挂在 .monaco-workbench 上，菜单放进去才拿得到（放 body 会透明）。
      (wrap.closest(".monaco-workbench") ?? doc.body).appendChild(menu);
      const height = menu.offsetHeight;
      const viewH = doc.defaultView?.innerHeight ?? 800;
      menu.style.top = (rect.bottom + 4 + height > viewH && rect.top - 4 - height > 0 ? rect.top - 4 - height : rect.bottom + 4) + "px";
      wrap.style.borderColor = "var(--vscode-focusBorder)";
      doc.addEventListener("mousedown", onOutside, true);
      doc.defaultView?.addEventListener("blur", close);
      doc.addEventListener("scroll", close, true);
    };
    this._register(addDisposableListener(wrap, "mousedown", (event) => { if (event.button !== 0) return; event.preventDefault(); select.focus(); open(); }));
    this._register(addDisposableListener(select, "keydown", (event) => {
      if (event.key === "Escape" && menu) { event.preventDefault(); close(); }
      else if ((event.key === "Enter" || event.key === " " || (event.altKey && event.key === "ArrowDown")) && !menu) { event.preventDefault(); open(); }
    }));
    this._register({ dispose: close });
  }
  fillSelect(select, options, value) {
    const key = options.map(([v, l]) => v + "\u0000" + l).join("\u0001");
    if (select.dataset.key !== key) {
      clearNode(select);
      for (const [v, l] of options) { const option = append(select, $("option", void 0, l)); option.value = v; }
      select.dataset.key = key;
    }
    select.value = options.some(([v]) => v === value) ? value : options[0]?.[0] ?? "";
    return select.value;
  }

  toggleImport(force) {
    const dialog = this.importDialog;
    const show = force ?? !dialog.open;
    if (show && !dialog.open) {
      try { dialog.showModal(); } catch { dialog.setAttribute("open", ""); }
    } else if (!show && dialog.open) {
      try { dialog.close(); } catch { dialog.removeAttribute("open"); }
    }
    if (show) this.focusImport();
  }

  setImportType(type) {
    this.importType = type;
    for (const [key, button] of this.importTypeButtons) {
      const on = key === type;
      button.setAttribute("aria-checked", String(on));
      button.style.fontWeight = on ? "600" : "";
    }
    const isHost = type === "http" || type === "https" || type === "socks5";
    const isDir = type === "v2rayn" || type === "clash";
    this.urlFields.style.display = type === "subscription" ? "" : "none";
    this.textFields.style.display = type === "text" ? "" : "none";
    this.hostFields.style.display = isHost ? "" : "none";
    this.dirFields.style.display = isDir ? "" : "none";
    if (isHost && !this.importPort.value) this.importPort.placeholder = type === "socks5" ? "1080" : type === "https" ? "443" : "8080";
    this.importDirectory.placeholder = type === "v2rayn" ? "v2rayN 程序目录（含 guiConfigs\\guiNDB.db），可粘贴绝对路径" : "Clash 配置目录（含 *.yaml 或 profiles），可粘贴绝对路径";
    this.dirHelp.textContent = type === "v2rayn" ? "只读取 v2rayN 节点库，不修改该目录；之后点「更新」重新读取。" : "只读取 Clash 配置里的 proxies，不执行规则、不修改该目录；之后点「更新」重新读取。";
    if (this.importDialog.open) this.focusImport();
  }

  focusImport() {
    const type = this.importType;
    (type === "subscription" ? this.importUrl : type === "text" ? this.importText : type === "v2rayn" || type === "clash" ? this.importDirectory : this.importHost).focus();
  }

  async pickDirectory() {
    try {
      const picked = await this.commandService.executeCommand(TUNNEL_PROXY_PICK_DIRECTORY, this.importType);
      if (typeof picked === "string" && picked) this.importDirectory.value = picked;
    } catch (error) {
      this.showError(error);
    }
  }

  /** hark-proxy-per-mode: ngrok 不走代理，整块从页面上拿掉（不是隐藏）；换模式后重新读取该模式自己的代理选择。 */
  setProvider(provider) {
    const show = provider !== "ngrok";
    if (!this.placeholder) this.placeholder = (this.field.ownerDocument ?? document).createComment("allde-tunnel-proxy");
    if (show && this.placeholder.isConnected) this.placeholder.replaceWith(this.field);
    else if (!show && this.field.isConnected) { if (this.importDialog?.open) this.toggleImport(false); this.field.replaceWith(this.placeholder); }
    if (provider !== this.provider) {
      const first = this.provider === void 0;
      this.provider = provider;
      if (show && !first) void this.refresh();
    }
  }
  async refresh() {
    if (this.busy) { this.schedulePoll(this.state); return; }
    try {
      const state = await this.commandService.executeCommand(TUNNEL_PROXY_GET_STATE);
      if (!this.disposed && state) this.render(state);
    } catch (error) {
      if (!this.disposed) this.showError(error);
    }
  }

  /** tunnel-proxy-stream-step01：测速在扩展端后台进行，这里每 700 ms 取一次状态，结果边出边显示。 */
  schedulePoll(state) {
    clearTimeout(this.pollTimer);
    this.pollTimer = void 0;
    if (this.disposed || !state?.testing) return;
    this.pollTimer = setTimeout(() => { this.pollTimer = void 0; void this.refresh(); }, 700);
  }

  async run(command, ...args) {
    if (this.busy) return void 0;
    this.busy = true;
    this.showError(void 0);
    this.updateControls(command);
    try {
      const state = await this.commandService.executeCommand(command, ...args);
      if (!this.disposed && state) this.render(state);
      return state;
    } catch (error) {
      if (!this.disposed) this.showError(error);
      return void 0;
    } finally {
      this.busy = false;
      if (!this.disposed) this.updateControls();
    }
  }

  /** proxy-ui-20261128:「更新节点源」= 对每个可更新的节点源依次调用原有的 updateSource 命令（扩展端不变）。 */
  async updateAllSources() {
    const sources = (this.state?.sources ?? []).filter((s) => s.updatable ?? s.kind === "subscription");
    if (this.busy || !sources.length) { if (!sources.length) this.showError(new Error("没有可更新的节点源（订阅、v2rayN 或 Clash 目录）。")); return; }
    this.busy = true;
    this.showError(void 0);
    this.updateControls(TUNNEL_PROXY_UPDATE_SOURCE);
    const errors = [];
    let last;
    try {
      for (const source of sources) {
        if (this.disposed) break;
        try { last = await this.commandService.executeCommand(TUNNEL_PROXY_UPDATE_SOURCE, source.id) ?? last; }
        catch (error) { errors.push(`${source.name}：${error instanceof Error ? error.message : String(error)}`); }
      }
    } finally {
      this.busy = false;
      if (!this.disposed) {
        if (last) this.render(last);
        if (errors.length) this.showError(new Error(errors.join("\n")));
        this.updateControls();
      }
    }
  }

  async importNodes() {
    const type = this.importType;
    const spec = { type, name: this.importName.value.trim() };
    if (type === "subscription") spec.url = this.importUrl.value.trim();
    else if (type === "text") spec.text = this.importText.value.trim();
    else if (type === "v2rayn" || type === "clash") spec.directory = this.importDirectory.value.trim();
    else Object.assign(spec, { host: this.importHost.value.trim(), port: this.importPort.value.trim() || this.importPort.placeholder, username: this.importUser.value, password: this.importPassword.value });
    const missing = type === "subscription" ? !spec.url : type === "text" ? !spec.text : type === "v2rayn" || type === "clash" ? !spec.directory : !spec.host;
    if (missing) { this.showError(new Error(type === "subscription" ? "请填写订阅链接。" : type === "text" ? "请粘贴节点链接或 Clash YAML。" : type === "v2rayn" || type === "clash" ? "请选择目录。" : "请填写主机地址。")); this.focusImport(); return; }
    const state = await this.run(TUNNEL_PROXY_IMPORT, spec);
    if (state) {
      for (const input of [this.importName, this.importUrl, this.importText, this.importHost, this.importPort, this.importUser, this.importPassword, this.importDirectory]) input.value = "";
      this.toggleImport(false);
    }
  }

  /** 批量删除：第一次点只「上膛」，3 秒内再点才真正删（只从列表删除，不改订阅）。 */
  deleteSelected() {
    const names = [...this.selected];
    if (!names.length || this.busy) return;
    if (!this.selDelete.classList.contains("oc-tp-armed")) {
      this.selDelete.classList.add("oc-tp-armed");
      this.selDelete.textContent = `确认删除 ${names.length} 个`;
      clearTimeout(this.deleteArmTimer);
      this.deleteArmTimer = setTimeout(() => this.disarmDelete(), 3000);
      return;
    }
    this.disarmDelete();
    void this.run(TUNNEL_PROXY_REMOVE_NODES, names).then((state) => { if (state) { this.selected.clear(); this.renderRows(); } });
  }

  disarmDelete() {
    clearTimeout(this.deleteArmTimer);
    this.deleteArmTimer = void 0;
    this.selDelete.classList.remove("oc-tp-armed");
    this.selDelete.textContent = "删除已选";
  }

  showError(error) {
    this.error.textContent = error ? (error instanceof Error ? error.message : String(error)) : "";
  }

  updateControls(running) {
    const busy = this.busy;
    const testing = Boolean(this.state?.testing);
    this.testButton.enabled = !busy && !testing;
    this.importButton.enabled = !busy;
    this.importToggleButton.enabled = !busy;
    this.refreshButton.enabled = !busy;
    if (this.cleanButton) this.cleanButton.enabled = !busy && !testing;
    if (this.updateAllButton) this.updateAllButton.enabled = !busy && (this.state?.sources ?? []).some((s) => s.updatable ?? s.kind === "subscription");
    const progress = this.state?.progress;
    this.testButton.label = testing || (busy && running === TUNNEL_PROXY_TEST)
      ? `$(${Codicon.loading.id}~spin) 测速中${progress?.total ? ` ${progress.done}/${progress.total}` : "…"}`
      : `$(${Codicon.pulse.id}) 测速`;
    this.importButton.label = busy && running === TUNNEL_PROXY_IMPORT ? `$(${Codicon.loading.id}~spin) 导入中…` : `$(${Codicon.cloudDownload.id}) 导入`;
    if (this.updateAllButton) this.updateAllButton.label = busy && running === TUNNEL_PROXY_UPDATE_SOURCE ? `$(${Codicon.loading.id}~spin) 更新中…` : `$(sync) 更新节点源`;
    for (const button of this.table.querySelectorAll("button, input")) button.disabled = busy;
    for (const button of this.sourceList.querySelectorAll("button")) button.disabled = busy;
    for (const button of this.modeList.querySelectorAll("button")) button.disabled = busy || button.classList.contains("oc-tp-on") || button.dataset.blocked === "1";
    this.selUse.disabled = busy || this.selected.size !== 1;
    this.selDelete.disabled = busy;
  }

  render(state) {
    if (state && typeof state === "object") AllDeTunnelProxySection._cachedState = state;
    this.state = state;
    const current = state.mode === "node" ? `节点「${state.node}」` : state.mode === "direct" ? "直连" : `系统代理（${state.systemProxy || "未检测到，等同直连"}）`;
    const nodeRows = state.rows.filter((r) => r.kind === "node");
    const nodeCount = nodeRows.length;
    this.summary.textContent = (state.providerLabel ? `${state.providerLabel} 单独设置 · ` : "") + `当前：${current}${state.mode === "node" ? `，本机端口 ${state.proxyUrl || "未就绪"}` : ""} · 已导入 ${nodeCount} 个节点${state.testedAt ? ` · 上次测速 ${timeText(state.testedAt)}` : ""}${state.coreAvailable ? "" : " · 缺少内置 mihomo 内核"}`;
    this.infoIcon.title = [
      this.summary.textContent,
      "",
      "导入订阅 / 节点链接，选择系统代理、直连或某个节点给隧道程序使用。测速显示每个节点到隧道会用到的每个地址的延迟：",
      ...state.targets.map((t) => `· ${t.label}：${t.usedBy || ""}`),
      "",
      "删除节点只从列表隐藏，不改订阅 / 目录本身。地区按节点名称归类，不做网络查询。"
    ].join("\n");
    this.showError(state.lastError ? new Error(state.lastError) : void 0);

    // 统计胶囊
    clearNode(this.stats);
    const okCount = nodeRows.filter((r) => rowStatus(r) === "ok").length;
    const chip = (cls, value, label, tip) => { const el = append(this.stats, $(`span.oc-tp-stat${cls}`)); if (value !== void 0) append(el, $("b", void 0, String(value))); append(el, $("span", void 0, label)); if (tip) el.title = tip; return el; };
    chip("", nodeCount, "节点");
    chip(".oc-tp-good", okCount, "可用", "上次测速至少有一个地址测通的节点");
    chip("", state.sources.length, "节点源");
    const modeLabel = state.mode === "node" ? `节点 · ${state.node}` : state.mode === "direct" ? "直连" : "系统代理";
    chip(".oc-tp-mode-chip", void 0, modeLabel, this.summary.textContent);
    if (!state.coreAvailable) chip("", void 0, "缺少 mihomo 内核", "导入的节点需要内置 mihomo 内核才能使用和测速");

    this.renderModes(state);
    this.renderSources();
    this.renderRows();
    this.updateControls();
    this.schedulePoll(state);
  }

  /** 代理方式卡：系统代理 / 直连 / 节点 三选一，每项带上次测速到各地址的小胶囊。 */
  renderModes(state) {
    clearNode(this.modeList);
    const fixed = new Map(state.rows.filter((r) => r.kind !== "node").map((r) => [r.kind, r]));
    const nodeRow = state.node ? state.rows.find((r) => r.kind === "node" && r.name === state.node) : void 0;
    this.modeNote.textContent = state.testedAt ? `上次测速 ${timeText(state.testedAt)}` : "";
    const items = [
      { kind: "system", icon: "globe", name: "系统代理", detail: fixed.get("system")?.detail || state.systemProxy || "未检测到，等同直连", row: fixed.get("system") },
      { kind: "direct", icon: "arrow-right", name: "直连", detail: fixed.get("direct")?.detail || "不经过代理", row: fixed.get("direct") },
      { kind: "node", icon: "server", name: "节点", detail: state.node ? `${state.node}${state.mode === "node" ? ` · ${state.proxyUrl || "端口未就绪"}` : ""}` : "未选择节点", row: nodeRow }
    ];
    for (const item of items) {
      const on = state.mode === item.kind;
      const blocked = item.kind === "node" && !state.node;
      const button = append(this.modeList, $("button.oc-tp-mode", { type: "button" }));
      if (on) button.classList.add("oc-tp-on");
      if (blocked) button.dataset.blocked = "1";
      button.setAttribute("aria-pressed", String(on));
      button.title = on ? `正在使用：${item.name}` : blocked ? "先在下方节点表里选一个节点" : `改用${item.name}${item.kind === "node" ? `「${state.node}」` : ""}`;
      const top = append(button, $(".oc-tp-mode-top"));
      append(top, codicon(on ? "pass-filled" : "circle-large-outline"));
      append(top, $("span.oc-tp-mode-name", void 0, item.name));
      const detail = append(top, $("span.oc-tp-mode-detail", void 0, item.detail));
      detail.title = item.detail;
      // proxy-ui-fix-20261128: 没选节点 / 从没测过时只显示一行灰字，不画一排「—」
      const hasDelay = Boolean(item.row && state.targets.some((t) => item.row.delays?.[t.key] !== void 0 && item.row.delays?.[t.key] !== null));
      if (blocked || (!hasDelay && !(state.testing && item.row))) {
        append(button, $(".oc-tp-mode-empty", void 0, blocked ? "在下方节点表点一行选择" : "还没测速"));
        button.disabled = this.busy || on || blocked;
        button.onclick = () => { if (!on && !blocked) void this.run(TUNNEL_PROXY_SET_MODE, item.kind, item.kind === "node" ? state.node : void 0); };
        continue;
      }
      const mini = append(button, $(".oc-tp-mini"));
      for (const target of state.targets) {
        const value = item.row?.delays?.[target.key];
        const pending = state.testing && item.row && (value === void 0 || value === null);
        const pill = append(mini, $(`span.oc-tp-pill.${pending ? "oc-tp-pending" : delayTone(value)}`, void 0, pending ? "…" : value === void 0 || value === null ? "—" : Number(value) > 0 ? String(Number(value)) : "超时"));
        pill.title = `${target.label}：${pending ? "测速中" : delayText(value)}`;
      }
      button.disabled = this.busy || on || blocked;
      button.onclick = () => { if (!on && !blocked) void this.run(TUNNEL_PROXY_SET_MODE, item.kind, item.kind === "node" ? state.node : void 0); };
    }
  }

  renderSources() {
    const state = this.state;
    if (!state) return;
    clearNode(this.sourceList);
    this.sourceCount.textContent = state.sources.length ? String(state.sources.length) : "";
    for (const source of state.sources) { // oc-mcp-page-ui-20261128 → proxy-ui-20261128: 紧凑卡片，点卡片按节点源筛选表格
      const card = append(this.sourceList, $(".allde-bridge-tunnel-proxy-source.oc-tp-source"));
      if (this.view.source === source.id) card.classList.add("oc-tp-on");
      card.title = [`${source.name} · ${SOURCE_KIND_LABELS[source.kind] ?? source.kind} · ${source.count} 个节点`, source.updatedAt ? timeText(source.updatedAt) : "", source.note || "", source.detail || "", this.view.source === source.id ? "再点一次取消筛选" : "点击只看这个节点源"].filter(Boolean).join("\n");
      card.onclick = (event) => {
        if (event.target?.closest?.("button")) return;
        this.view.source = this.view.source === source.id ? "" : source.id;
        this.view.page = 0;
        this.renderSources();
        this.renderRows();
      };
      const top = append(card, $(".oc-tp-src-top"));
      const name = append(top, $("strong", void 0, source.name));
      name.title = source.name;
      append(top, $("span.oc-tp-tag", void 0, SOURCE_KIND_LABELS[source.kind] ?? source.kind));
      append(top, $("span.oc-tp-grow"));
      append(top, $("span.oc-tp-count", void 0, String(source.count)));
      const sub = append(card, $(".oc-tp-src-sub"));
      append(sub, $("span", void 0, source.detail || (source.updatedAt ? timeText(source.updatedAt) : "")));
      append(sub, $("span.oc-tp-grow"));
      if (source.updatable ?? source.kind === "subscription") {
        const update = append(sub, $("button.oc-tp-icon", void 0));
        update.type = "button";
        update.title = "更新";
        update.setAttribute("aria-label", "更新");
        append(update, codicon(Codicon.refresh.id));
        update.onclick = () => void this.run(TUNNEL_PROXY_UPDATE_SOURCE, source.id);
      }
      const remove = append(sub, $("button.oc-tp-icon", void 0));
      remove.type = "button";
      remove.title = "删除";
      remove.setAttribute("aria-label", "删除");
      append(remove, codicon(Codicon.close.id));
      remove.onclick = () => void this.run(TUNNEL_PROXY_REMOVE_SOURCE, source.id);
      if (source.note) { const warn = append(card, $(".oc-tp-src-warn", void 0, "⚠ " + source.note)); warn.title = source.note; }
    }
    if (!state.sources.length) append(this.sourceList, $(".oc-tp-empty", void 0, "还没有节点源 · 点「添加」导入订阅、分享链接、HTTP / SOCKS5 代理，或读取 v2rayN / Clash 目录"));
    for (const button of this.sourceList.querySelectorAll("button")) button.disabled = this.busy;
  }

  renderRows() {
    const state = this.state;
    if (!state) return;
    const view = this.view;
    const sourceName = new Map(state.sources.map((s) => [s.id, s.name]));
    const sourceIndex = new Map(state.sources.map((s, i) => [s.id, i]));
    let nodes = state.rows.filter((r) => r.kind === "node");
    const importOrder = new Map(nodes.map((r, i) => [r.name, i]));

    // 下拉选项随数据更新（保留当前选择）
    view.source = this.fillSelect(this.sourceSelect, [["", "全部"], ...state.sources.map((s) => [s.id, `${s.name}（${s.count}）`])], view.source);
    const protos = [...new Set(nodes.map((r) => String(r.detail ?? "")).filter(Boolean))].sort();
    view.proto = this.fillSelect(this.protoSelect, [["", "全部"], ...protos.map((p) => [p, p])], view.proto);

    // 排序：测速进行中保持原顺序，不让行跳来跳去；测完再按所选方式排序。
    if (state.testing && this.rowOrder.length && (view.sort === "delay" || String(view.sort).startsWith("t:"))) {
      const order = new Map(this.rowOrder.map((name, index) => [name, index]));
      nodes.sort((a, b) => (order.get(a.name) ?? 1e9) - (order.get(b.name) ?? 1e9));
    } else if (view.sort === "name") {
      nodes.sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
    } else if (view.sort === "source") {
      nodes.sort((a, b) => (sourceIndex.get(a.sourceId) ?? 1e9) - (sourceIndex.get(b.sourceId) ?? 1e9) || (importOrder.get(a.name) - importOrder.get(b.name)));
    } else if (view.sort === "import") {
      // 保持扩展端给出的顺序
    } else if (String(view.sort).startsWith("t:")) {
      // hark-col-sort: 按某一列的延迟排序；正序快的在前，倒序慢的在前；未测 / 超时始终排最后。
      const colKey = String(view.sort).slice(2);
      const dir = view.sortDir === "desc" ? -1 : 1;
      const val = (r) => { const v = Number(r.delays?.[colKey]); return v > 0 ? v : null; };
      nodes.sort((a, b) => { const x = val(a), y = val(b); if (x === null && y === null) return 0; if (x === null) return 1; if (y === null) return -1; return (x - y) * dir; });
    } else {
      nodes.sort((a, b) => bestDelay(a) - bestDelay(b));
    }
    this.rowOrder = nodes.map((r) => r.name);

    // 过滤（地区之外的条件先算，地区标签上的数字基于它）
    const q = view.q;
    const base = nodes.filter((r) => (!view.source || r.sourceId === view.source)
      && (!view.proto || String(r.detail ?? "") === view.proto)
      && (!view.status || rowStatus(r) === view.status)
      && (!q || r.name.toLowerCase().includes(q) || String(r.detail ?? "").toLowerCase().includes(q) || String(sourceName.get(r.sourceId) ?? "").toLowerCase().includes(q)));
    const regionCounts = new Map();
    for (const r of base) { const key = nodeRegion(r.name); regionCounts.set(key, (regionCounts.get(key) ?? 0) + 1); }
    if (view.region && view.region !== "ok" && !regionCounts.has(view.region)) view.region = "";
    const list = base.filter((r) => !view.region || (view.region === "ok" ? rowStatus(r) === "ok" : nodeRegion(r.name) === view.region));
    this.renderChips(base, regionCounts);

    // 勾选只保留仍存在的节点
    const names = new Set(nodes.map((r) => r.name));
    for (const name of [...this.selected]) if (!names.has(name)) this.selected.delete(name);

    // 分页
    const pageSize = view.pageSize;
    const pages = Math.max(1, Math.ceil(list.length / pageSize));
    if (view.page >= pages) view.page = pages - 1;
    if (view.page < 0) view.page = 0;
    const pageRows = list.slice(view.page * pageSize, view.page * pageSize + pageSize);
    this.matchText.textContent = list.length === nodes.length ? `${nodes.length} 个节点` : `${list.length} 个匹配节点（共 ${nodes.length}）`;
    this.pageText.textContent = `${view.page + 1} / ${pages}`;
    this.prevPage.disabled = view.page <= 0;
    this.nextPage.disabled = view.page >= pages - 1;
    this.pageSizeSelect.value = String(pageSize);

    // 表格
    const scrollTop = this.tableWrap.scrollTop;
    clearNode(this.table);
    const colgroup = append(this.table, $("colgroup"));
    const widths = ["32px", "", ...state.targets.map(() => "78px"), "88px"];
    for (const width of widths) { const col = append(colgroup, $("col")); if (width) col.style.width = width; }
    const head = append(append(this.table, $("thead")), $("tr"));
    const allTh = append(head, $("th.oc-tp-c"));
    const all = append(allTh, $("input", { type: "checkbox", "aria-label": "全选本页" }));
    const pageChecked = pageRows.filter((r) => this.selected.has(r.name)).length;
    all.checked = pageRows.length > 0 && pageChecked === pageRows.length;
    all.indeterminate = pageChecked > 0 && pageChecked < pageRows.length;
    all.title = "全选 / 取消本页";
    all.onchange = () => { for (const r of pageRows) { if (all.checked) this.selected.add(r.name); else this.selected.delete(r.name); } this.renderRows(); };
    append(head, $("th", void 0, "节点"));
    for (const target of state.targets) { // oc-mcp-page-ui-20261128: 表头样式在 CSS 里；延迟列右对齐
      const colLabel = TARGET_SHORT_LABELS[target.key] ?? target.label;
      const sortKey = "t:" + target.key;
      const sorted = this.view.sort === sortKey;
      const th = append(head, $("th.oc-tp-num", void 0, colLabel + (sorted ? (this.view.sortDir === "desc" ? " ▼" : " ▲") : "")));
      th.title = `${target.label}${target.usedBy ? "：" + target.usedBy : ""}\n点击按这一列延迟排序（再点一次倒序）`;
      // hark-col-sort: 点一次正序（快的在前），再点一次倒序。
      th.style.cursor = "pointer";
      th.style.userSelect = "none";
      if (sorted) th.style.color = "var(--vscode-textLink-foreground)";
      th.addEventListener("click", () => {
        if (this.view.sort === sortKey) this.view.sortDir = this.view.sortDir === "desc" ? "asc" : "desc";
        else { this.view.sort = sortKey; this.view.sortDir = "asc"; }
        if (this.sortSelect) this.sortSelect.value = sortKey;
        this.view.page = 0;
        this.renderRows();
      });
    }
    append(head, $("th.oc-tp-num", void 0, "操作"));
    const body = append(this.table, $("tbody"));
    for (const row of pageRows) {
      const active = state.mode === "node" && state.node === row.name;
      const checked = this.selected.has(row.name);
      const tr = append(body, $("tr"));
      if (checked) tr.classList.add("oc-tp-checked");
      // hark-node-delete: 点整行即选用（按钮之外的地方）。
      if (!active) {
        tr.classList.add("oc-tp-selectable");
        tr.title = "点击使用";
        tr.addEventListener("click", (event) => {
          if (this.busy || event.target?.closest?.("button, input, td.oc-tp-c")) return;
          void this.run(TUNNEL_PROXY_SET_MODE, row.kind, row.kind === "node" ? row.name : void 0);
        });
      }
      if (active) tr.classList.add("oc-tp-active"); // oc-mcp-page-ui-20261128
      const checkCell = append(tr, $("td.oc-tp-c"));
      const box = append(checkCell, $("input", { type: "checkbox", "aria-label": "选择 " + row.name }));
      box.checked = checked;
      box.disabled = this.busy;
      box.onchange = () => { if (box.checked) this.selected.add(row.name); else this.selected.delete(row.name); this.renderRows(); };
      checkCell.onclick = (event) => { if (event.target === checkCell && !box.disabled) { box.checked = !box.checked; box.onchange(); } };
      const nameCell = append(tr, $("td"));
      const node = append(nameCell, $(".oc-tp-node"));
      const region = nodeRegion(row.name);
      // 名称里已有国旗（Windows 上显示成两个字母）时不再重复地区代码
      const code = append(node, $("span.oc-tp-code", void 0, region === "other" || /[\u{1F1E6}-\u{1F1FF}]/u.test(row.name) ? "" : region));
      code.title = regionLabel(region);
      const name = append(node, $("span.oc-tp-node-name", void 0, row.name));
      name.title = row.name;
      if (row.detail) append(node, $("span.oc-tp-tag", void 0, row.detail));
      const src = sourceName.get(row.sourceId);
      if (src) append(node, $("span.oc-tp-src", void 0, src));
      for (const target of state.targets) {
        const value = row.delays?.[target.key];
        const pending = state.testing && (value === void 0 || value === null);
        const cell = append(tr, $("td.oc-tp-num"));
        const pill = append(cell, $(`span.oc-tp-pill.${pending ? "oc-tp-pending" : delayTone(value)}`, void 0, pending ? "…" : value === void 0 || value === null ? "未测" : delayText(value)));
        pill.title = `${target.label}：${pending ? "测速中" : delayText(value)}`;
      }
      const actionCell = append(tr, $("td.oc-tp-actions"));
      if (active) {
        const badge = append(actionCell, $("span.oc-tp-badge"));
        append(badge, codicon(Codicon.check.id));
        append(badge, $("span", void 0, "使用中"));
      } else {
        const use = append(actionCell, $("button.oc-tp-link.oc-tp-hover", void 0, "使用"));
        use.type = "button";
        use.disabled = this.busy;
        use.onclick = () => void this.run(TUNNEL_PROXY_SET_MODE, row.kind, row.kind === "node" ? row.name : void 0);
      }
      const del = append(actionCell, $("button.oc-tp-icon.oc-tp-hover", void 0));
      del.type = "button";
      del.title = "删除节点";
      del.setAttribute("aria-label", "删除节点");
      append(del, codicon(Codicon.trash.id));
      del.disabled = this.busy;
      del.onclick = () => void this.run(TUNNEL_PROXY_REMOVE_NODES, [row.name]);
    }
    if (!pageRows.length) {
      const tr = append(body, $("tr.oc-tp-empty-row"));
      const td = append(tr, $("td", void 0, !nodes.length ? (state.sources.length ? (state.coreAvailable ? "节点源里还没有可用节点，试试「更新节点源」。" : "缺少内置 mihomo 内核，无法读取节点。") : "还没有节点。点节点源里的「添加」导入订阅或节点链接。") : "没有符合筛选条件的节点。"));
      td.colSpan = widths.length;
    }
    this.tableWrap.scrollTop = scrollTop;
    this.renderSelection();
  }

  /** 地区标签：全部 · 可用 │ 前 8 个地区（代码 + 名称 + 数量）+ 更多 N；当前选中的地区折叠时也显示。 */
  renderChips(base, regionCounts) {
    clearNode(this.chips);
    if (!base.length && !this.view.region) return;
    const view = this.view;
    const add = (key, label, count, code) => {
      const button = append(this.chips, $("button.oc-tp-chip", { type: "button" }));
      if (view.region === key) button.classList.add("oc-tp-on");
      if (code) append(button, $("span.oc-tp-code", void 0, code));
      append(button, $("span", void 0, label));
      append(button, $("span.oc-tp-count", void 0, String(count)));
      button.onclick = () => { view.region = key; view.page = 0; this.renderRows(); };
      return button;
    };
    add("", "全部", base.length);
    add("ok", "可用", base.filter((r) => rowStatus(r) === "ok").length);
    const regions = [...regionCounts.entries()].filter(([key]) => key !== "other").sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    if (regionCounts.has("other")) regions.push(["other", regionCounts.get("other")]);
    if (regions.length <= 1 && (!regions.length || regions[0][0] === "other")) return;
    append(this.chips, $("span.oc-tp-chip-sep"));
    const shown = view.regionsOpen ? regions : regions.slice(0, REGION_TOP);
    if (!view.regionsOpen && view.region && view.region !== "ok" && !shown.some(([key]) => key === view.region)) {
      const hit = regions.find(([key]) => key === view.region);
      if (hit) shown.push(hit);
    }
    for (const [key, count] of shown) add(key, regionLabel(key) || key, count, key === "other" ? "" : key);
    if (regions.length > REGION_TOP) {
      const more = append(this.chips, $("button.oc-tp-chip.oc-tp-more", { type: "button" }, view.regionsOpen ? "收起" : `更多 ${regions.length - REGION_TOP}`));
      append(more, codicon(view.regionsOpen ? "chevron-up" : "chevron-down"));
      more.onclick = () => { view.regionsOpen = !view.regionsOpen; this.renderRows(); };
    }
  }

  renderSelection() {
    const count = this.selected.size;
    this.selbar.hidden = count === 0;
    clearNode(this.selText);
    append(this.selText, $("span", void 0, "已选 "));
    append(this.selText, $("b", void 0, String(count)));
    append(this.selText, $("span", void 0, " 个节点"));
    this.selUse.style.display = count === 1 ? "" : "none";
    if (!count) this.disarmDelete();
    else if (!this.selDelete.classList.contains("oc-tp-armed")) this.selDelete.textContent = `删除已选 ${count}`;
    this.selUse.disabled = this.busy || count !== 1;
    this.selDelete.disabled = this.busy;
  }
};

export { AllDeTunnelProxySection };

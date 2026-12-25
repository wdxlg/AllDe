// usage-ledger-step01: 模型用量统计（像 Cursor 的 Usage 页）。
// 原生对话每轮结束时把 token 用量记到 ~/.allde/usage/YYYY-MM.jsonl（只记数字、模型和时间，不记内容）；
// 命令「AllDe：模型用量统计」按今天 / 近 7 天 / 近 30 天、按模型汇总，在编辑器里显示。
import { __toESM } from "./module-0000.mjs";
var vscodeU = __toESM(require("vscode"));
var fsU = __toESM(require("node:fs"));
var pathU = __toESM(require("node:path"));
var osU = __toESM(require("node:os"));

export const USAGE_DIR = pathU.join(osU.homedir(), ".allde", "usage");

function monthFile(date, dir = USAGE_DIR) {
  return pathU.join(dir, `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}.jsonl`);
}
const n = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

export function recordUsage(entry, options = {}) {
  try {
    const at = options.now ? options.now() : new Date();
    const dir = options.dir || USAGE_DIR;
    const row = {
      at: at.toISOString(),
      source: String(entry.source || "native-chat"),
      provider: entry.provider ? String(entry.provider).slice(0, 80) : void 0,
      models: (Array.isArray(entry.models) && entry.models.length ? entry.models : [entry.model || "unknown"]).map((m) => String(m).slice(0, 120)).slice(0, 4),
      input: n(entry.input), output: n(entry.output), cacheRead: n(entry.cacheRead), cacheWrite: n(entry.cacheWrite), reasoning: n(entry.reasoning),
      total: n(entry.total) || void 0, steps: n(entry.steps), durationMs: n(entry.durationMs)
    };
    fsU.mkdirSync(dir, { recursive: true });
    fsU.appendFileSync(monthFile(at, dir), JSON.stringify(row) + "\n");
    return row;
  } catch {
    return void 0;
  }
}

export function readUsage(days, options = {}) {
  const dir = options.dir || USAGE_DIR;
  const now = options.now ? options.now() : new Date();
  const since = new Date(now.getTime() - days * 864e5);
  const rows = [];
  for (let d = new Date(since.getFullYear(), since.getMonth(), 1); d <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    let text = "";
    try { text = fsU.readFileSync(monthFile(d, dir), "utf8"); } catch { continue; }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try { const row = JSON.parse(line); if (new Date(row.at) >= since) rows.push(row); } catch {}
    }
  }
  return rows;
}

export function summarizeUsage(rows) {
  const byModel = new Map();
  const total = { turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0 };
  for (const r of rows) {
    const key = r.models?.[0] || "unknown";
    const m = byModel.get(key) || { model: key, provider: r.provider, turns: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, tokens: 0 };
    for (const t of [m, total]) {
      t.turns += 1; t.input += r.input || 0; t.output += r.output || 0; t.cacheRead += r.cacheRead || 0; t.cacheWrite += r.cacheWrite || 0;
      t.tokens += n(r.total) || (r.input || 0) + (r.output || 0) + (r.cacheRead || 0) + (r.cacheWrite || 0);
    }
    byModel.set(key, m);
  }
  return { total, models: [...byModel.values()].sort((a, b) => b.tokens - a.tokens) };
}

const fmt = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : String(v));

export function usageReportMarkdown(options = {}) {
  const sections = [["今天", 1], ["近 7 天", 7], ["近 30 天", 30]];
  const out = ["# AllDe 模型用量", "", "统计原生对话每一轮的 token（输入 / 输出 / 缓存读 / 缓存写），只记数字。外部 AI 通过 MCP 驱动时的用量算在它自己的账上，不在这里。", ""];
  for (const [label, days] of sections) {
    const s = summarizeUsage(readUsage(days, options));
    out.push(`## ${label}：${s.total.turns} 轮 · ${fmt(s.total.tokens)} tokens（输入 ${fmt(s.total.input)} · 输出 ${fmt(s.total.output)} · 缓存读 ${fmt(s.total.cacheRead)}）`, "");
    if (s.models.length) {
      out.push("| 模型 | 轮数 | 输入 | 输出 | 缓存读 | 缓存写 | 合计 |", "|---|---:|---:|---:|---:|---:|---:|");
      for (const m of s.models) out.push(`| ${m.model}${m.provider ? `（${m.provider}）` : ""} | ${m.turns} | ${fmt(m.input)} | ${fmt(m.output)} | ${fmt(m.cacheRead)} | ${fmt(m.cacheWrite)} | ${fmt(m.tokens)} |`);
      out.push("");
    }
  }
  out.push(`数据目录：${options.dir || USAGE_DIR}`);
  return out.join("\n");
}

// oc-unified-ui-v1: 用量统计改为自绘页面（原 markdown 预览打开为空白）
const escU = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function usageReportHtml(options = {}) {
  const sections = [["今天", 1], ["近 7 天", 7], ["近 30 天", 30]];
  const parts = [];
  sections.forEach(([label, days], i) => {
    const s = summarizeUsage(readUsage(days, options));
    const rows = s.models.map((m) => `<tr><td>${escU(m.model)}${m.provider ? `<span class="prov">${escU(m.provider)}</span>` : ""}</td><td>${m.turns}</td><td>${fmt(m.input)}</td><td>${fmt(m.output)}</td><td>${fmt(m.cacheRead)}</td><td>${fmt(m.cacheWrite)}</td><td><b>${fmt(m.tokens)}</b></td></tr>`).join("");
    parts.push(`<section><header><h2>${label}</h2><div class="kpis"><span><b>${s.total.turns}</b> 轮</span><span><b>${fmt(s.total.tokens)}</b> tokens</span><span>输入 ${fmt(s.total.input)}</span><span>输出 ${fmt(s.total.output)}</span><span>缓存读 ${fmt(s.total.cacheRead)}</span></div></header>${rows ? `<table><thead><tr><th>模型</th><th>轮数</th><th>输入</th><th>输出</th><th>缓存读</th><th>缓存写</th><th>合计</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="empty">这段时间还没有用量。</p>`}</section>`);
  });
  const css = `*{box-sizing:border-box}body{font-family:var(--vscode-font-family,"Segoe UI Variable Text","Segoe UI","HarmonyOS Sans SC","Microsoft YaHei UI",system-ui,sans-serif);font-size:13px;color:var(--vscode-foreground);background:var(--ad-bg-canvas,var(--vscode-editor-background));margin:0;padding:0;-webkit-font-smoothing:antialiased;display:flex;flex-direction:column;min-height:100vh}.top{position:sticky;top:0;z-index:10;display:flex;align-items:center;gap:10px;flex-wrap:wrap;min-height:38px;padding:0 16px;background:color-mix(in srgb,var(--vscode-editor-background) 92%,transparent);backdrop-filter:blur(12px);border-bottom:1px solid var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 7%,transparent))}.top-ic{display:inline-flex;width:15px;height:15px;color:var(--vscode-icon-foreground,var(--vscode-foreground));opacity:.88}h1{font-size:13px;font-weight:600;margin:0;white-space:nowrap}.sub{font-size:11.5px;color:var(--vscode-descriptionForeground)}main{width:100%;max-width:960px;margin:0 auto;padding:16px 20px 36px;display:flex;flex-direction:column;gap:12px;flex:1}section{border:1px solid var(--ad-surface-stroke,color-mix(in srgb,var(--vscode-foreground) 5.5%,transparent));border-radius:var(--ad-radius-l,12px);background:var(--ad-bg-1,color-mix(in srgb,var(--vscode-foreground) 3.8%,var(--vscode-editor-background)));padding:14px 16px;transition:border-color var(--ad-ease,140ms cubic-bezier(.2,0,0,1))}section:hover{border-color:var(--ad-line-hover,rgba(255,255,255,.15))}header{display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:10px}h2{font-size:13.5px;font-weight:600;margin:0}.kpis{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--vscode-descriptionForeground);font-variant-numeric:tabular-nums}.kpis b{color:var(--vscode-foreground);font-weight:600}table{width:100%;border-collapse:collapse;font-size:12.5px;font-variant-numeric:tabular-nums}th,td{text-align:right;padding:7px 9px;border-bottom:1px solid var(--ad-line-subtle,color-mix(in srgb,var(--vscode-foreground) 6%,transparent))}th:first-child,td:first-child{text-align:left}th{font-size:11.5px;font-weight:500;color:var(--vscode-descriptionForeground)}tbody tr{transition:background-color 120ms ease-out}tbody tr:hover{background:var(--ad-bg-hover,color-mix(in srgb,var(--vscode-foreground) 6%,transparent))}tbody tr:last-child td{border-bottom:0}.prov{margin-left:7px;font-size:11px;padding:1px 6px;border-radius:var(--ad-radius-s,6px);background:color-mix(in srgb,var(--vscode-foreground) 6.5%,transparent);color:var(--vscode-descriptionForeground)}.empty{margin:0;font-size:12px;color:var(--vscode-descriptionForeground)}.foot{font-size:11.5px;color:var(--vscode-descriptionForeground);margin:2px 0 0}code{font-family:var(--vscode-editor-font-family);padding:2px 6px;border-radius:var(--ad-radius-s,6px);background:var(--ad-bg-1,color-mix(in srgb,var(--vscode-foreground) 4%,transparent))}@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}`;
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline';"><style>${css}</style></head><body><header class="top"><svg class="top-ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 14h13M3.8 11V7M8 11V2.5M12.2 11V5"/></svg><h1>模型用量</h1><span class="sub">原生对话每轮 token 统计（外部 MCP 调用不计入）</span></header><main>${parts.join("")}<p class="foot">数据目录：<code>${escU(options.dir || USAGE_DIR)}</code></p></main></body></html>`;
}

export function registerUsageCommand() {
  if (globalThis.__ocUsageCommand) return;
  globalThis.__ocUsageCommand = true;
  // update-lossless-20261226: preserve usage panel across restarts instead of disposing it.
  try {
    vscodeU.window.registerWebviewPanelSerializer?.("allde.usage", {
      async deserializeWebviewPanel(panel) {
        panel.iconPath = new vscodeU.ThemeIcon("graph");
        let lastHtml = "";
        const render = () => { const next = usageReportHtml(); if (next === lastHtml) return; lastHtml = next; panel.webview.html = next; };
        render();
        panel.onDidChangeViewState((e) => { if (e.webviewPanel.visible) render(); });
      }
    });
  } catch {}
  vscodeU.commands.registerCommand("allde.usage.show", async () => {
    const panel = vscodeU.window.createWebviewPanel("allde.usage", "模型用量", vscodeU.ViewColumn.Active, { enableScripts: false, retainContextWhenHidden: false });
    panel.iconPath = new vscodeU.ThemeIcon("graph");
    let lastHtml = "";
    const render = () => { const next = usageReportHtml(); if (next === lastHtml) return; lastHtml = next; panel.webview.html = next; };
    render();
    panel.onDidChangeViewState((e) => { if (e.webviewPanel.visible) render(); });
  });
}

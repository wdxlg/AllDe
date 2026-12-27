// allde-media-20261210：富内容（图片 / 音视频 / PDF / 文档 / 代码 / 网页）的扩展宿主侧。
// 运行图、团队协作和「网页预览」面板共用：
//   · richLocalRoots / richCsp：webview 能读的本地目录与内容安全策略补充（媒体、PDF、iframe 网页预览）；
//   · richAction：页面里 AllDeRich 发来的 { op } 请求——解析本地文件为 webview 地址、读文本、打开 / 预览 / 在文件夹中显示、
//     外部浏览器、内置浏览器、网页预览面板、检查网站是否允许被嵌入；
//   · registerWebPreview：命令 allde.webPreview.open(url)——allde-browser-20261210 起默认就是 AllDe 内置浏览器
//     （主进程 WebContentsView 的真实浏览器标签：任何网站都能打开、登录持久、完整历史、下载、开发者工具），
//     { inline: true } 或 allde.webPreview.openInline 才用轻量的 iframe 预览面板；iframe 被网站禁止嵌入时自动转内置浏览器。
// 只接受真实存在的本地绝对路径（不接受 UNC，避免向网络共享发起认证），只打开 http(s) 网址。
const vscode = require('vscode');
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import http from 'node:http';

export const RICH_MEDIA_VERSION = 'allde-media-20261210';
const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', apng: 'image/apng', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', m4v: 'video/mp4',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg', weba: 'audio/webm',
  pdf: 'application/pdf', md: 'text/markdown', markdown: 'text/markdown', json: 'application/json', html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml; charset=utf-8',
  css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', cjs: 'text/javascript; charset=utf-8',
  wasm: 'application/wasm', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', xml: 'application/xml; charset=utf-8',
  csv: 'text/csv; charset=utf-8', tsv: 'text/tab-separated-values; charset=utf-8', txt: 'text/plain; charset=utf-8'
};

// ---------------- 本地 HTML / 媒体回环预览服务（127.0.0.1 随机端口 + 会话令牌） ----------------
// 解决 VS Code webview 中 <iframe src="vscode-resource://...html"> 无法运行脚本/加载相对资源导致白屏的问题。
const previewToken = crypto.randomBytes(16).toString('hex');
const dirToMountId = new Map();
const mountIdToDir = new Map();
let previewServerPromise = null;

function registerPreviewDir(absDir) {
  const normalized = path.resolve(absDir);
  const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  const existing = dirToMountId.get(key);
  if (existing) return existing;
  const id = crypto.randomBytes(6).toString('hex');
  dirToMountId.set(key, id);
  mountIdToDir.set(id, normalized);
  if (mountIdToDir.size > 96) {
    const oldestId = mountIdToDir.keys().next().value;
    const oldestDir = mountIdToDir.get(oldestId);
    mountIdToDir.delete(oldestId);
    if (oldestDir) dirToMountId.delete(process.platform === 'win32' ? oldestDir.toLowerCase() : oldestDir);
  }
  return id;
}

function isPathInsideDir(baseDir, targetPath) {
  const rel = path.relative(baseDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function ensurePreviewServer() {
  if (previewServerPromise) return previewServerPromise;
  previewServerPromise = new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
        const segs = urlObj.pathname.split('/').filter(Boolean);
        if (segs.length < 4 || segs[0] !== 'p' || segs[1] !== previewToken) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
        const baseDir = mountIdToDir.get(segs[2]);
        if (!baseDir) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Mount not found');
          return;
        }
        const relParts = segs.slice(3).map(s => { try { return decodeURIComponent(s); } catch { return s; } });
        const absFile = path.resolve(baseDir, ...relParts);
        if (!isPathInsideDir(baseDir, absFile)) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Forbidden');
          return;
        }
        let st;
        try { st = fs.statSync(absFile); } catch { st = null; }
        if (!st || !st.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Not found');
          return;
        }
        const mime = richMime(absFile) || 'application/octet-stream';
        const commonHeaders = {
          'Content-Type': mime,
          'Cache-Control': 'no-store, must-revalidate',
          'Access-Control-Allow-Origin': '*',
          'Accept-Ranges': 'bytes'
        };
        if (req.method !== 'HEAD' && /^text\/html\b/i.test(mime) && st.size <= 4 * 1024 * 1024) {
          let htmlText = fs.readFileSync(absFile, 'utf8');
          const scrollStyle = '<style data-allde-scrollbar>/* AllDe scrollbar-round-20261217：与 module-0471 OC_SCROLLBAR_CSS 同参数的副本 */:root{color-scheme:dark}*{scrollbar-color:auto!important}::-webkit-scrollbar{width:10px;height:10px;background:transparent}::-webkit-scrollbar-button{display:none;width:0;height:0}::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent;border:0}::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent;border-radius:999px;background-clip:padding-box;background-image:none;box-shadow:none;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))}::-webkit-scrollbar-thumb:hover{border-width:1px;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))}::-webkit-scrollbar-thumb:active{border-width:1px;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))}</style>';
          const inspectorScript = '<script data-allde-inspector>(function(){if(window.__alldeInspectorHooked)return;window.__alldeInspectorHooked=1;var hasExtFile=function(e){var dt=e&&e.dataTransfer;if(!dt)return false;var ts=dt.types?Array.prototype.slice.call(dt.types):[];return ts.indexOf("Files")>=0||ts.indexOf("text/uri-list")>=0||(dt.files&&dt.files.length>0);};var guardDrop=function(e){if(!hasExtFile(e))return;var t=e.target;if(t&&t.tagName==="INPUT"&&t.type==="file")return;e.preventDefault();if(e.type==="dragover"&&e.dataTransfer){try{e.dataTransfer.dropEffect="none";}catch(_){}}};window.addEventListener("dragover",guardDrop,true);window.addEventListener("drop",guardDrop,true);const ID=/^[A-Za-z_$][\\w$]*$/;window.addEventListener("message",function(e){var d=e&&e.data;if(!d)return;if(d.type==="allde:captureCanvas"){var dataUrl="";try{var cvs=document.querySelectorAll("canvas");var best=null,bestArea=0;for(var i=0;i<cvs.length;i++){var c=cvs[i],a=(c.width||0)*(c.height||0);if(a>bestArea){best=c;bestArea=a;}}if(best)dataUrl=best.toDataURL("image/png");}catch(_){}try{if(e.source&&e.source.postMessage)e.source.postMessage({type:"allde:canvasSnapshot",id:d.id,dataUrl:dataUrl},"*");}catch(_){}return;}if(d.type!=="allde:triggerSfx")return;var ok=false;try{var name=String(d.name||""),obj=String(d.obj||"");var ovKey=(obj?obj+".":"")+name;var ovMap=window.__ALLDE_SFX_OVERRIDES__;if(ovMap&&ovMap[ovKey]){var au=new Audio(ovMap[ovKey]);au.currentTime=0;au.play().catch(function(){});ok=true;}else{var fn=null,ctx=window;if(obj&&ID.test(obj)&&ID.test(name)){var host=eval("typeof "+obj+"!==\\"undefined\\"?("+obj+"):window["+JSON.stringify(obj)+"]");if(host&&typeof host[name]==="function"){ctx=host;fn=host[name];}}else if(!obj&&ID.test(name)){var f=eval("typeof "+name+"!==\\"undefined\\"?("+name+"):window["+JSON.stringify(name)+"]");if(typeof f==="function")fn=f;}if(fn){var args=[];if(/win|star|level/i.test(name))args=[3];else if(/graze|combo/i.test(name))args=[0.8,2];else if(/shoot|fire|launch|charge|hit/i.test(name))args=[0.7];fn.apply(ctx,args);ok=true;if(/^start/i.test(name)){var stopName="stop"+name.slice(5);if(ID.test(stopName)){setTimeout(function(){try{var sf=eval("typeof "+stopName+"!==\\"undefined\\"?("+stopName+"):window["+JSON.stringify(stopName)+"]");if(typeof sf==="function")sf();}catch(_){}},850);}}}}}catch(_){}try{if(e.source&&e.source.postMessage)e.source.postMessage({type:"allde:sfxResult",id:d.id,ok:ok},"*");}catch(_){}});})();</script>';
          if (!htmlText.includes('data-allde-scrollbar')) {
            htmlText = /<\/head>/i.test(htmlText)
              ? htmlText.replace(/<\/head>/i, m => scrollStyle + m)
              : scrollStyle + htmlText;
          }
          if (!htmlText.includes('data-allde-inspector')) {
            htmlText = /<\/body>/i.test(htmlText)
              ? htmlText.replace(/<\/body>/i, m => inspectorScript + m)
              : htmlText + inspectorScript;
          }
          const outBuf = Buffer.from(htmlText, 'utf8');
          res.writeHead(200, { ...commonHeaders, 'Content-Length': String(outBuf.length) });
          res.end(outBuf);
          return;
        }
        const range = req.headers.range;
        if (range && /^bytes=\d*-\d*$/i.test(range)) {
          const [sStr, eStr] = range.replace(/^bytes=/i, '').split('-');
          const start = sStr ? Math.min(st.size - 1, Math.max(0, parseInt(sStr, 10))) : 0;
          const end = eStr ? Math.min(st.size - 1, Math.max(start, parseInt(eStr, 10))) : st.size - 1;
          res.writeHead(206, {
            ...commonHeaders,
            'Content-Range': `bytes ${start}-${end}/${st.size}`,
            'Content-Length': String(end - start + 1)
          });
          fs.createReadStream(absFile, { start, end }).pipe(res);
          return;
        }
        res.writeHead(200, { ...commonHeaders, 'Content-Length': String(st.size) });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(absFile).pipe(res);
      } catch {
        try { res.writeHead(500); res.end('Internal Error'); } catch {}
      }
    });
    server.on('error', (err) => {
      previewServerPromise = null;
      reject(err);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      server.unref?.();
      resolve({ server, port: addr && typeof addr === 'object' ? addr.port : 0 });
    });
  });
  return previewServerPromise;
}

async function previewUrlForLocalFile(absPath, mtimeMs, { search = '', hash = '' } = {}) {
  const { port } = await ensurePreviewServer();
  if (!port) return '';
  const dir = path.dirname(absPath);
  const mountId = registerPreviewDir(dir);
  const name = encodeURIComponent(path.basename(absPath));
  const q = search ? search : (mtimeMs ? `?v=${Math.floor(mtimeMs)}` : '');
  return `http://127.0.0.1:${port}/p/${previewToken}/${mountId}/${name}${q}${hash || ''}`;
}

/** 将 http(s) 网址、file:// URI 或本地绝对路径统一解析为内置浏览器可直接打开的 http(s) 地址（本地文件自动走内置回环静态服务，支持相对资源与 ES 模块）。 */
export async function resolveBrowserUrl(raw) {
  const input = str(raw).trim();
  if (!input || input.length > 4096 || input.includes('\0')) richFail('RICH_BAD_URL', '网址或本地路径无效。');
  if (isWeb(input)) {
    let parsed;
    try { parsed = new URL(input); } catch { richFail('RICH_BAD_URL', '网址格式无效。'); }
    if (!/^https?:$/i.test(parsed.protocol)) richFail('RICH_BAD_URL', '不支持的协议。');
    return { url: parsed.toString(), localPath: null };
  }
  let search = '', hash = '', localInput = input;
  if (/^file:\/\//i.test(input)) {
    try {
      const u = new URL(input);
      search = u.search || '';
      hash = u.hash || '';
      localInput = `${u.protocol}//${u.host}${u.pathname}`;
    } catch {
      richFail('RICH_BAD_URL', 'file:// 地址格式无效。');
    }
  } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    richFail('RICH_BAD_URL', '只支持 http(s) 网址、file:// 或本地绝对路径。');
  }
  let absPath = richLocalPath(localInput, { mustExist: false });
  let st;
  try { st = fs.statSync(absPath); } catch { richFail('RICH_NO_FILE', '文件不存在：' + absPath); }
  if (st.isDirectory()) {
    const idx = ['index.html', 'index.htm'].map((f) => path.join(absPath, f)).find((cand) => {
      try { return fs.statSync(cand).isFile(); } catch { return false; }
    });
    if (!idx) richFail('RICH_NOT_FILE', '目录中未找到 index.html：' + absPath);
    absPath = idx;
    st = fs.statSync(absPath);
  } else if (!st.isFile()) {
    richFail('RICH_NOT_FILE', '不是文件：' + absPath);
  }
  const url = await previewUrlForLocalFile(absPath, st.mtimeMs, { search, hash });
  if (!url) richFail('RICH_PREVIEW_UNAVAILABLE', '本地预览服务启动失败。');
  return { url, localPath: absPath };
}
const TEXT_MAX = 4 * 1024 * 1024;
const str = (v) => String(v ?? '');
const isWeb = (u) => /^https?:\/\/[^\s]+$/i.test(str(u));
export const richMime = (p) => MIME[path.extname(str(p)).slice(1).toLowerCase()] || '';

function richFail(code, message) { const e = new Error(message); e.code = code; throw e; }

/** 解析并校验本地路径：绝对路径或 file:// URI，不接受 UNC / 设备路径，必须是存在的普通文件。 */
export function richLocalPath(raw, { mustExist = true } = {}) {
  let p = str(raw).trim();
  if (!p || p.length > 4096 || p.includes('\0')) richFail('RICH_BAD_PATH', '路径无效。');
  if (/^file:\/\//i.test(p)) { try { const u = vscode.Uri.parse(p); if (u.authority && u.authority !== 'localhost') richFail('RICH_BAD_PATH', '不支持网络路径。'); p = u.fsPath; } catch (e) { if (e.code) throw e; richFail('RICH_BAD_PATH', '路径无效。'); } }
  if (/^(?:\\\\|\/\/)/.test(p)) richFail('RICH_BAD_PATH', '不支持网络共享路径。');
  if (!path.isAbsolute(p)) richFail('RICH_BAD_PATH', '只能打开绝对路径的文件。');
  p = path.normalize(p);
  if (mustExist) { let st; try { st = fs.statSync(p); } catch { richFail('RICH_NO_FILE', '文件不存在：' + p); } if (!st.isFile()) richFail('RICH_NOT_FILE', '不是文件：' + p); }
  return p;
}

/** webview 可读的本地目录：工作区、用户目录、临时目录、扩展存储，以及 Windows 上现有的盘符根（AI 的产物可能在任何盘上）。 */
export function richLocalRoots(context, extra = []) {
  const roots = [...extra];
  const add = (p) => { try { if (p && fs.existsSync(p)) roots.push(vscode.Uri.file(p)); } catch {} };
  for (const f of vscode.workspace.workspaceFolders || []) if (f.uri.scheme === 'file') roots.push(f.uri);
  add(os.homedir()); add(os.tmpdir());
  if (context?.globalStorageUri) roots.push(context.globalStorageUri);
  if (process.platform === 'win32') { for (let c = 67; c <= 90; c++) add(String.fromCharCode(c) + ':\\'); }
  else add('/');
  const seen = new Set(); return roots.filter((u) => { const k = u.toString().toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

/** 内容安全策略补充：媒体、PDF（pdf.js 以 blob 模块 / worker 运行）、本地 HTML 与网页的 iframe。 */
export function richCsp(webview) {
  const s = webview.cspSource;
  return { img: `${s} data: blob: https: http:`, media: `media-src ${s} data: blob: https: http:`, frame: `frame-src ${s} https: http: data: blob:; child-src ${s} https: http: data: blob:`, connect: `connect-src ${s} blob: data:`, worker: `worker-src blob:`, script: 'blob:' };
}

export function pdfjsDir(context) { return vscode.Uri.joinPath(context.extensionUri, 'media', 'pdfjs'); }
export function richMediaDir(context) { return vscode.Uri.joinPath(context.extensionUri, 'media', 'task-workbench'); }

/** allde-browser-20261210：打开 AllDe 内置浏览器标签。opts.beside 在旁边的编辑组打开，opts.preserveFocus 不抢焦点。 */
export async function openBrowser(url, opts = {}) {
  const resolved = await resolveBrowserUrl(url);
  const targetUrl = resolved.url;
  // 1) AllDe 内置浏览器（Integrated Browser，可完整操作）；2) Simple Browser；3) 外部浏览器
  const viewColumn = opts.beside ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active;
  try { if (typeof vscode.window.openBrowserTab === 'function') { await vscode.window.openBrowserTab(targetUrl, { viewColumn, preserveFocus: !!opts.preserveFocus }); return { ok: true, via: 'browser', url: targetUrl, localPath: resolved.localPath }; } } catch {}
  try { await vscode.commands.executeCommand('workbench.action.browser.open', { url: targetUrl }); return { ok: true, via: 'browser', url: targetUrl, localPath: resolved.localPath }; } catch {}
  try { await vscode.commands.executeCommand('simpleBrowser.api.open', vscode.Uri.parse(targetUrl), { viewColumn: vscode.ViewColumn.Active, preserveFocus: false }); return { ok: true, via: 'simpleBrowser', url: targetUrl, localPath: resolved.localPath }; } catch {}
  try { await vscode.commands.executeCommand('simpleBrowser.show', targetUrl); return { ok: true, via: 'simpleBrowser', url: targetUrl, localPath: resolved.localPath }; } catch {}
  await vscode.env.openExternal(vscode.Uri.parse(targetUrl)); return { ok: true, via: 'external', url: targetUrl, localPath: resolved.localPath };
}

/** 网站是否允许被 iframe 嵌入（X-Frame-Options / CSP frame-ancestors）。网络错误时 frameable 为 null，由页面照常尝试。 */
export async function richFrameCheck(url, { timeoutMs = 8000, fetchImpl = globalThis.fetch } = {}) {
  if (!isWeb(url)) richFail('RICH_BAD_URL', '只能预览 http(s) 网址。');
  if (typeof fetchImpl !== 'function') return { frameable: null, error: 'fetch 不可用' };
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), timeoutMs); t.unref?.();
  try {
    const res = await fetchImpl(url, { method: 'GET', redirect: 'follow', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) AllDe Chrome/130 Safari/537.36', accept: 'text/html,application/xhtml+xml,*/*;q=0.8' } });
    try { await res.body?.cancel?.(); } catch {}
    return { ...richFrameVerdict(res.headers), status: res.status, finalUrl: res.url || url };
  } catch (e) { return { frameable: null, error: str(e?.name === 'AbortError' ? '超时' : e?.cause?.code || e?.message || e).slice(0, 160) }; }
  finally { clearTimeout(t); }
}
/** 只看响应头判断（纯函数，便于测试）。headers 可以是 Headers 或普通对象。 */
export function richFrameVerdict(headers) {
  const get = (k) => { try { return typeof headers?.get === 'function' ? headers.get(k) : headers?.[k] ?? headers?.[k.toLowerCase()]; } catch { return null; } };
  const xfo = str(get('x-frame-options')).trim().toLowerCase();
  if (xfo && /deny|sameorigin|allow-from/.test(xfo)) return { frameable: false, reason: 'X-Frame-Options: ' + xfo.toUpperCase() };
  const csp = str(get('content-security-policy'));
  const m = csp.match(/(?:^|;)\s*frame-ancestors\s+([^;]*)/i);
  if (m) { const v = m[1].trim().toLowerCase(); if (!/(^|\s)(\*|https?:)(\s|$)/.test(v)) return { frameable: false, reason: 'frame-ancestors ' + (v || "'none'") }; }
  return { frameable: true };
}

function parseAssetOverrides(htmlText) {
  const m = String(htmlText || '').match(/\/\*ALLDE_ASSETS_JSON:start\*\/([\s\S]*?)\/\*ALLDE_ASSETS_JSON:end\*\//);
  if (!m) return { sfx: {}, visual: {} };
  try {
    const parsed = JSON.parse(m[1]);
    return {
      sfx: parsed?.sfx && typeof parsed.sfx === 'object' ? parsed.sfx : {},
      visual: parsed?.visual && typeof parsed.visual === 'object' ? parsed.visual : {}
    };
  } catch { return { sfx: {}, visual: {} }; }
}

/** 静态解析本地 HTML 文件内的音效、配色变量、内嵌画布/SVG/图片与核心配置，供画布预览卡快捷试听与定位编辑。 */
function inspectHtmlFile(absPath) {
  const st = fs.statSync(absPath);
  const maxBytes = 1536 * 1024;
  const fd = fs.openSync(absPath, 'r');
  let text = '';
  try {
    const n = Math.min(st.size, maxBytes);
    const buf = Buffer.alloc(n);
    fs.readSync(fd, buf, 0, n, 0);
    text = buf.toString('utf8');
  } finally {
    fs.closeSync(fd);
  }
  const lines = text.split(/\r?\n/);
  const lineAt = (idx) => {
    let ln = 1;
    for (let i = 0; i < idx && i < text.length; i++) if (text.charCodeAt(i) === 10) ln++;
    return ln;
  };
  const commentHint = (lineNo) => {
    const cur = lines[lineNo - 1] || '';
    const next = lines[lineNo] || '';
    const prev = lines[lineNo - 2] || '';
    for (const s of [cur, next, prev]) {
      const m = s.match(/\/\/\s*([^\r\n]{2,28})/);
      if (m) {
        const cleaned = m[1].replace(/[=*-]{3,}/g, '').trim();
        if (cleaned) return cleaned;
      }
    }
    return '';
  };

  const extractBlock = (srcText, braceIdx, maxLen = 4000) => {
    if (braceIdx < 0 || srcText[braceIdx] !== '{') return '';
    let depth = 1;
    let i = braceIdx + 1;
    while (i < srcText.length && depth > 0 && i - braceIdx < maxLen) {
      if (srcText[i] === '{') depth++;
      else if (srcText[i] === '}') depth--;
      i++;
    }
    return srcText.slice(braceIdx + 1, i - 1);
  };

  const numOf = (expr, fallback) => {
    const s = String(expr || '').trim();
    if (!s) return fallback;
    const m = s.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : fallback;
  };

  const parseSfxSteps = (fnBody) => {
    const steps = [];
    const toneRe = /\btone\s*\(([^)]{1,140})\)/g;
    let tm;
    while ((tm = toneRe.exec(fnBody)) && steps.length < 12) {
      const parts = tm[1].split(',');
      const freq = Math.max(40, Math.min(4000, numOf(parts[0], 440)));
      const dur = Math.max(0.04, Math.min(1.5, numOf(parts[1], 0.2)));
      const waveMatch = (parts[2] || '').match(/['"](sine|triangle|sawtooth|square)['"]/);
      const wave = waveMatch ? waveMatch[1] : 'sine';
      const vol = Math.max(0.02, Math.min(0.4, numOf(parts[3], 0.12)));
      const slideTo = parts[4] ? Math.max(30, Math.min(4000, numOf(parts[4], freq))) : 0;
      const delay = parts[5] ? Math.max(0, Math.min(1.2, numOf(parts[5], 0))) : 0;
      steps.push({ t: 'tone', freq, dur, wave, vol, slideTo, delay });
    }
    const noiseRe = /\bnoiseBurst\s*\(([^)]{1,140})\)/g;
    let nm;
    while ((nm = noiseRe.exec(fnBody)) && steps.length < 16) {
      const parts = nm[1].split(',');
      const dur = Math.max(0.05, Math.min(1.2, numOf(parts[0], 0.25)));
      const f1 = Math.max(80, Math.min(6000, numOf(parts[1], 1200)));
      const f2 = Math.max(60, Math.min(6000, numOf(parts[2], 300)));
      const q = Math.max(0.4, Math.min(8, numOf(parts[3], 1.2)));
      const vol = Math.max(0.02, Math.min(0.35, numOf(parts[4], 0.12)));
      const delay = parts[5] ? Math.max(0, Math.min(1.2, numOf(parts[5], 0))) : 0;
      steps.push({ t: 'noise', dur, f1, f2, q, vol, delay });
    }
    return steps;
  };

  const audio = [];
  const audioSeen = new Set();
  const pushAudio = (item) => {
    const key = `${item.obj || ''}.${item.name || item.src || ''}`;
    if (audioSeen.has(key) || audio.length >= 24) return;
    audioSeen.add(key);
    audio.push(item);
  };

  // 1) 扫描音效对象字面量（如 const sfx = { shoot(p){...}, boom(){...} }）
  const sfxObjRe = /\b(?:const|let|var)\s+(sfx|sound|sounds|audio|audioEngine|sfxEngine|soundFx)\s*=\s*\{/gi;
  let om;
  while ((om = sfxObjRe.exec(text))) {
    const objName = om[1];
    let depth = 1;
    let i = om.index + om[0].length;
    const bodyStart = i;
    while (i < text.length && depth > 0 && i - bodyStart < 30000) {
      const ch = text[i];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      i++;
    }
    const body = text.slice(bodyStart, i - 1);
    let d = 0;
    let pos = 0;
    while (pos < body.length) {
      const ch = body[pos];
      if (ch === '{') { d++; pos++; continue; }
      if (ch === '}') { d = Math.max(0, d - 1); pos++; continue; }
      if (d === 0) {
        const sub = body.slice(pos, pos + 120);
        const mm = sub.match(/^([A-Za-z_$][\w$]*)\s*(?:\([^)]*\)\s*\{|:\s*(?:function\s*\([^)]*\)\s*\{|\([^)]*\)\s*=>))/);
        if (mm && !/^(?:if|for|while|switch|catch|return|function|const|let|var|get|set)$/.test(mm[1])) {
          const ln = lineAt(bodyStart + pos);
          const bracePos = bodyStart + pos + mm[0].lastIndexOf('{');
          const fnBody = mm[0].endsWith('{') ? extractBlock(text, bracePos) : body.slice(pos, pos + 320);
          pushAudio({ kind: 'webaudio', obj: objName, name: mm[1], label: commentHint(ln), line: ln, steps: parseSfxSteps(fnBody) });
          pos += mm[0].length;
          if (mm[0].endsWith('{')) d++;
          continue;
        }
      }
      pos++;
    }
  }

  // 2) 扫描独立 WebAudio 音效函数（如 function startChargeSound() / function playJump()）
  const fnRe = /\bfunction\s+((?:play|sfx|trigger)[A-Z][\w$]*|start[A-Z][\w$]*Sound|[a-z][\w$]*(?:Sfx|Sound))\s*\(/g;
  let fm;
  while ((fm = fnRe.exec(text))) {
    const fnName = fm[1];
    if (/^(?:stop|update|ensure|apply|mute|toggle|init|setup|create)/i.test(fnName)) continue;
    const ln = lineAt(fm.index);
    const bracePos = text.indexOf('{', fm.index + fm[0].length);
    const fnBody = bracePos >= 0 && bracePos - fm.index < 120 ? extractBlock(text, bracePos) : '';
    pushAudio({ kind: 'webaudio', obj: '', name: fnName, label: commentHint(ln), line: ln, steps: parseSfxSteps(fnBody) });
  }

  // 3) 扫描 <audio src="...">
  const audioTagRe = /<audio\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let am;
  while ((am = audioTagRe.exec(text))) {
    const src = am[1];
    const ln = lineAt(am.index);
    pushAudio({ kind: 'tag', obj: '', name: path.basename(src.split('?')[0]) || 'audio', src, label: '音频标签', line: ln });
  }

  // 4) 扫描 :root 配色变量
  const palette = [];
  const rootRe = /:root\s*\{([^}]{1,4000})\}/gi;
  let rm;
  while ((rm = rootRe.exec(text)) && palette.length < 12) {
    const blockStart = rm.index + rm[0].indexOf('{') + 1;
    const varRe = /(--[A-Za-z0-9_-]+)\s*:\s*(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\))/g;
    let vm;
    while ((vm = varRe.exec(rm[1])) && palette.length < 12) {
      palette.push({ name: vm[1], value: vm[2].trim(), line: lineAt(blockStart + vm.index) });
    }
  }

  // 5) 扫描画布 / 内嵌 SVG / 图片
  const visuals = [];
  const cvRe = /<canvas\b([^>]*)>/gi;
  let cm;
  while ((cm = cvRe.exec(text)) && visuals.length < 8) {
    const attrs = cm[1] || '';
    const id = (attrs.match(/\bid\s*=\s*["']([^"']+)["']/i) || [])[1] || 'canvas';
    const w = (attrs.match(/\bwidth\s*=\s*["']?(\d+)/i) || [])[1];
    const h = (attrs.match(/\bheight\s*=\s*["']?(\d+)/i) || [])[1];
    visuals.push({ kind: 'canvas', name: '#' + id, detail: w && h ? `${w}×${h}` : 'Canvas', line: lineAt(cm.index) });
  }
  const svgRe = /<svg\b[^>]*>[\s\S]{1,3500}?<\/svg>/gi;
  let sm;
  let svgIdx = 0;
  while ((sm = svgRe.exec(text)) && visuals.length < 14) {
    svgIdx++;
    const rawSvg = sm[0];
    const openTag = (rawSvg.match(/^<svg\b[^>]*>/i) || [''])[0];
    const titleM = rawSvg.match(/<title[^>]*>([^<]{1,40})<\/title>/i);
    const ariaM = openTag.match(/\baria-label\s*=\s*["']([^"']{1,40})["']/i);
    const idM = openTag.match(/\bid\s*=\s*["']([^"']{1,40})["']/i);
    const svgName = (titleM?.[1] || ariaM?.[1] || idM?.[1] || '').trim() || `SVG #${svgIdx}`;
    visuals.push({ kind: 'svg', name: svgName, snippet: rawSvg, line: lineAt(sm.index) });
  }
  const imgRe = /<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let im;
  while ((im = imgRe.exec(text)) && visuals.length < 16) {
    const src = im[1];
    visuals.push({ kind: 'img', name: src.startsWith('data:') ? '内嵌图片' : path.basename(src.split('?')[0]), line: lineAt(im.index) });
  }

  // 6) 扫描关卡 / 配置数组
  const configs = [];
  const cfgRe = /\b(?:const|let|var)\s+(LEVELS|STAGES|MAPS|ENEMIES|WEAPONS|THEMES|PRESETS|ITEMS|CARDS|SHADERS)\s*=\s*\[/g;
  let gm;
  while ((gm = cfgRe.exec(text)) && configs.length < 6) {
    configs.push({ name: gm[1], line: lineAt(gm.index) });
  }

  // 7) 扫描关卡结构（如 LEVELS = [ { name:'...', sling:{x,y}, gate:{x,y,r}, bodies:[P(...),R(...),B(...)] } ]），用于画布关卡缩略图预览
  const levels = [];
  const levelsStart = text.search(/\b(?:const|let|var)\s+LEVELS\s*=\s*\[/);
  if (levelsStart >= 0) {
    const arrOpen = text.indexOf('[', levelsStart);
    let depth = 1;
    let i = arrOpen + 1;
    while (i < text.length && depth > 0 && i - arrOpen < 40000) {
      if (text[i] === '[') depth++;
      else if (text[i] === ']') depth--;
      i++;
    }
    const arrBody = text.slice(arrOpen + 1, i - 1);
    const lvRe = /\{\s*name\s*:\s*['"]([^'"]+)['"][\s\S]*?(?=\n\s*\{\s*name\s*:|\s*$)/g;
    let lm;
    while ((lm = lvRe.exec(arrBody)) && levels.length < 18) {
      const chunk = lm[0];
      const ln = lineAt(arrOpen + 1 + lm.index);
      const slingM = chunk.match(/sling\s*:\s*\{\s*x\s*:\s*(\d+)\s*,\s*y\s*:\s*(\d+)/);
      const gateM = chunk.match(/gate\s*:\s*\{\s*x\s*:\s*(\d+)\s*,\s*y\s*:\s*(\d+)(?:\s*,\s*r\s*:\s*(\d+))?/);
      const bodies = [];
      const bRe = /\b([PRB])\s*\(\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*(\d+))?([^)]*)\)/g;
      let bm;
      while ((bm = bRe.exec(chunk)) && bodies.length < 10) {
        const kind = bm[1];
        const bx = Number(bm[2]);
        const by = Number(bm[3]);
        const br = kind === 'R' ? 32 : Math.max(18, Math.min(72, Number(bm[4] || 36)));
        const colM = (bm[5] || '').match(/['"](#[0-9a-fA-F]{3,8})['"]/);
        const color = colM ? colM[1] : (kind === 'B' ? '#f97316' : kind === 'R' ? '#c084fc' : '#38bdf8');
        bodies.push({ kind, x: bx, y: by, r: br, color });
      }
      levels.push({
        name: lm[1],
        line: ln,
        sling: slingM ? { x: Number(slingM[1]), y: Number(slingM[2]) } : null,
        gate: gateM ? { x: Number(gateM[1]), y: Number(gateM[2]), r: Number(gateM[3] || 25) } : null,
        bodies
      });
    }
  }

  const overrides = parseAssetOverrides(text);
  const slots = [];
  const hasCanvas = visuals.some(v => v.kind === 'canvas');
  const htmlDir = path.dirname(absPath);
  const resolveLocalAsset = (rawSrc) => {
    if (!rawSrc || rawSrc.startsWith('data:') || /^https?:\/\//i.test(rawSrc)) return '';
    const clean = rawSrc.split(/[?#]/)[0].trim();
    if (!clean) return '';
    try {
      const candidate = path.isAbsolute(clean) ? clean : path.resolve(htmlDir, clean);
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {}
    return '';
  };
  let bgCss = '';
  const bgRuleRe = /(?:^|[}\s])(?:body|html|canvas|#game|#app)\s*\{([^}]{1,1200})\}/gi;
  let bgm;
  while ((bgm = bgRuleRe.exec(text)) && !bgCss) {
    const decls = bgm[1] || '';
    const bm = decls.match(/\bbackground(?:-image|-color)?\s*:\s*([^;}{]{2,260})/i);
    if (bm && bm[1] && !/^(?:none|transparent|inherit)$/i.test(bm[1].trim())) {
      bgCss = bm[1].trim();
    }
  }
  if (!bgCss) {
    const bgPal = palette.find(p => /^--(?:bg|background|canvas|surface)/i.test(p.name));
    if (bgPal?.value) bgCss = bgPal.value;
  }
  let bgResolvedPath = '';
  if (bgCss) {
    const bgUrlM = bgCss.match(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/i);
    if (bgUrlM?.[1]) bgResolvedPath = resolveLocalAsset(bgUrlM[1]);
  }
  slots.push({
    id: 'bg:main',
    kind: 'bg',
    label: hasCanvas ? '画布 / 页面背景' : '页面背景',
    desc: hasCanvas ? '替换游戏画布与页面背景图' : '替换页面背景图',
    bgCss: bgCss || '',
    resolvedPath: bgResolvedPath || '',
    line: 1,
    override: overrides.visual['bg:main'] || null
  });
  let imgSlotIdx = 0;
  const imgSlotRe = /<img\b([^>]*)>/gi;
  let ism;
  while ((ism = imgSlotRe.exec(text)) && imgSlotIdx < 16) {
    const attrs = ism[1] || '';
    if (/data-allde-svg-slot=/i.test(attrs)) continue;
    const srcM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
    if (!srcM) continue;
    imgSlotIdx++;
    const altM = attrs.match(/\balt\s*=\s*["']([^"']+)["']/i);
    const id = `img:${imgSlotIdx}`;
    const src = srcM[1];
    slots.push({
      id,
      kind: 'img',
      label: (altM && altM[1].trim()) || (src.startsWith('data:') ? `内嵌图片 #${imgSlotIdx}` : path.basename(src.split('?')[0]) || `图片 #${imgSlotIdx}`),
      src,
      resolvedPath: resolveLocalAsset(src),
      line: lineAt(ism.index),
      override: overrides.visual[id] || null
    });
  }
  let svgSlotIdx = 0;
  for (const v of visuals) {
    if (v.kind !== 'svg') continue;
    svgSlotIdx++;
    const id = `svg:${svgSlotIdx}`;
    slots.push({
      id,
      kind: 'svg',
      label: v.name || `SVG #${svgSlotIdx}`,
      svg: v.snippet || '',
      line: v.line || 1,
      override: overrides.visual[id] || null
    });
  }
  for (const [sid, ov] of Object.entries(overrides.visual || {})) {
    if (sid.startsWith('svg:') && !slots.some(s => s.id === sid)) {
      slots.push({
        id: sid,
        kind: 'svg',
        label: `SVG #${sid.slice(4)}`,
        line: 1,
        override: ov
      });
    }
  }
  const urlSeen = new Set();
  let urlSlotIdx = 0;
  const cssImgRe = /(?:url\s*\(\s*['"]?([^'")\s]+\.(?:png|jpe?g|webp|gif|svg|avif)(?:\?[^'")\s]*)?)['"]?\s*\)|\.src\s*=\s*['"]([^'"]+\.(?:png|jpe?g|webp|gif|svg|avif)(?:\?[^'"]*)?)['"])/gi;
  let um;
  while ((um = cssImgRe.exec(text)) && urlSlotIdx < 12) {
    const u = (um[1] || um[2] || '').trim();
    if (!u || u.startsWith('data:') || urlSeen.has(u)) continue;
    urlSeen.add(u);
    urlSlotIdx++;
    const id = `url:${urlSlotIdx}`;
    slots.push({
      id,
      kind: 'url',
      label: path.basename(u.split('?')[0]) || `贴图 #${urlSlotIdx}`,
      src: u,
      resolvedPath: resolveLocalAsset(u),
      line: lineAt(um.index),
      override: overrides.visual[id] || null
    });
  }

  return {
    ok: true,
    path: absPath,
    hasWebAudio: /\b(?:AudioContext|webkitAudioContext)\b/.test(text),
    audio,
    palette,
    visuals,
    configs,
    levels,
    slots,
    overrides
  };
}

function defaultAssetsBaseDir(targetDir) {
  if (targetDir) {
    try {
      const resolved = path.resolve(str(targetDir));
      const st = fs.statSync(resolved);
      const base = st.isDirectory() ? resolved : path.dirname(resolved);
      return path.join(base, 'assets');
    } catch {}
  }
  const ws = (globalThis.__ocActiveFolder?.() ?? vscode.workspace.workspaceFolders?.[0])?.uri?.fsPath;
  if (ws) return path.join(ws, 'allde-assets');
  return path.join(os.tmpdir(), 'allde-assets');
}

function safeAssetFilename(rawName) {
  const base = path.basename(str(rawName || 'asset.bin')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return base || ('asset_' + Date.now() + '.bin');
}

function ensureAssetInDir(srcPath, destDir, preferredName) {
  fs.mkdirSync(destDir, { recursive: true });
  const cleanName = safeAssetFilename(preferredName || path.basename(srcPath));
  const ext = path.extname(cleanName);
  const stem = cleanName.slice(0, cleanName.length - ext.length) || 'asset';
  let dest = path.join(destDir, cleanName);
  if (path.resolve(dest).toLowerCase() === path.resolve(srcPath).toLowerCase()) return dest;
  if (fs.existsSync(dest)) {
    try {
      const s1 = fs.statSync(srcPath);
      const s2 = fs.statSync(dest);
      if (s1.size === s2.size) return dest;
    } catch {}
    dest = path.join(destDir, `${stem}_${Date.now().toString(36)}${ext}`);
  }
  fs.copyFileSync(srcPath, dest);
  return dest;
}

function importAssetToWorkspace(input, webview) {
  const targetDir = str(input.targetDir || input.htmlPath || '');
  const destDir = defaultAssetsBaseDir(targetDir);
  fs.mkdirSync(destDir, { recursive: true });
  let destPath = '';
  if (input.sourcePath && fs.existsSync(str(input.sourcePath))) {
    const src = richLocalPath(str(input.sourcePath));
    destPath = isPathInsideDir(path.dirname(destDir), src) ? src : ensureAssetInDir(src, destDir, input.name);
  } else if (typeof input.dataBase64 === 'string' && input.dataBase64.length) {
    const raw = input.dataBase64.replace(/^data:[^;]+;base64,/, '');
    const buf = Buffer.from(raw, 'base64');
    if (buf.length > 25 * 1024 * 1024) richFail('RICH_TOO_LARGE', '素材文件不能超过 25MB。');
    const cleanName = safeAssetFilename(input.name);
    const ext = path.extname(cleanName);
    const stem = cleanName.slice(0, cleanName.length - ext.length) || 'asset';
    destPath = path.join(destDir, cleanName);
    if (fs.existsSync(destPath)) {
      try {
        if (fs.statSync(destPath).size !== buf.length) {
          destPath = path.join(destDir, `${stem}_${Date.now().toString(36)}${ext}`);
        }
      } catch {}
    }
    fs.writeFileSync(destPath, buf);
  } else {
    richFail('RICH_BAD_ASSET', '缺少有效的素材数据或路径。');
  }
  const st = fs.statSync(destPath);
  const ws = (globalThis.__ocActiveFolder?.() ?? vscode.workspace.workspaceFolders?.[0])?.uri?.fsPath || '';
  const relPath = ws && isPathInsideDir(ws, destPath) ? path.relative(ws, destPath).replace(/\\/g, '/') : path.basename(destPath);
  return {
    ok: true,
    path: destPath,
    relPath,
    name: path.basename(destPath),
    url: webview.asWebviewUri(vscode.Uri.file(destPath)).toString(),
    size: st.size,
    mtime: st.mtimeMs,
    mime: richMime(destPath) || str(input.mime || 'application/octet-stream')
  };
}

function buildAssetOverrideScript(overrides) {
  const sfxEntries = overrides?.sfx && typeof overrides.sfx === 'object' ? overrides.sfx : {};
  const visEntries = overrides?.visual && typeof overrides.visual === 'object' ? overrides.visual : {};
  if (!Object.keys(sfxEntries).length && !Object.keys(visEntries).length) return '';
  const safeJson = JSON.stringify({ sfx: sfxEntries, visual: visEntries }).replace(/<\/script/gi, '<\\/script');
  return `<script data-allde-assets>(function(){var OV=/*ALLDE_ASSETS_JSON:start*/${safeJson}/*ALLDE_ASSETS_JSON:end*/;window.__ALLDE_ASSET_OVERRIDES__=OV;var sfxMap={};for(var k in (OV.sfx||{})){if(OV.sfx[k]&&OV.sfx[k].url)sfxMap[k]=OV.sfx[k].url;}window.__ALLDE_SFX_OVERRIDES__=sfxMap;var playUrl=function(u){try{var a=new Audio(u);a.currentTime=0;a.play().catch(function(){});}catch(_){}};var ID=/^[A-Za-z_$][\\w$]*$/;var patchSfx=function(){for(var key in sfxMap){var url=sfxMap[key];var parts=key.split(".");try{if(parts.length===2&&ID.test(parts[0])&&ID.test(parts[1])){var host=eval("typeof "+parts[0]+"!==\\"undefined\\"?("+parts[0]+"):window["+JSON.stringify(parts[0])+"]");if(host&&typeof host[parts[1]]==="function"&&!host[parts[1]].__alldeOv){var fn=(function(u){return function(){playUrl(u);};})(url);fn.__alldeOv=true;host[parts[1]]=fn;}}else if(parts.length===1&&ID.test(parts[0])){if(typeof window[parts[0]]==="function"&&!window[parts[0]].__alldeOv){var fn2=(function(u){return function(){playUrl(u);};})(url);fn2.__alldeOv=true;window[parts[0]]=fn2;}}}catch(_){}}};patchSfx();document.addEventListener("DOMContentLoaded",patchSfx);setTimeout(patchSfx,120);var bgOv=OV.visual&&OV.visual["bg:main"]&&OV.visual["bg:main"].url;if(bgOv){var st=document.querySelector("style[data-allde-bg]")||document.createElement("style");st.setAttribute("data-allde-bg","1");st.textContent="html,body{background-image:url("+JSON.stringify(bgOv)+")!important;background-size:cover!important;background-position:center!important;background-attachment:fixed!important;}canvas{background:transparent!important;}";(document.head||document.documentElement).appendChild(st);var bgImg=new Image();bgImg.src=bgOv;if(!window.__ALLDE_BG_HOOKED__){window.__ALLDE_BG_HOOKED__=true;var origFill=CanvasRenderingContext2D.prototype.fillRect;CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){origFill.call(this,x,y,w,h);try{var c=this.canvas;if(c&&bgImg.complete&&bgImg.naturalWidth>0&&x<=2&&y<=2&&w>=c.width*0.92&&h>=c.height*0.92){var scale=Math.max(w/bgImg.naturalWidth,h/bgImg.naturalHeight);var dw=bgImg.naturalWidth*scale,dh=bgImg.naturalHeight*scale;var dx=(w-dw)/2,dy=(h-dh)/2;this.save();this.globalAlpha=0.88;this.drawImage(bgImg,dx,dy,dw,dh);this.fillStyle="rgba(4,8,20,0.26)";origFill.call(this,x,y,w,h);this.restore();}}catch(_){}};}}})();</script>`;
}

function upsertAssetScript(htmlText, overrides) {
  let out = String(htmlText || '').replace(/\r?\n?<script\s+data-allde-assets\b[^>]*>[\s\S]*?<\/script>/gi, '');
  const block = buildAssetOverrideScript(overrides);
  if (!block) return out;
  if (/<\/body>/i.test(out)) return out.replace(/<\/body>/i, m => '\n' + block + '\n' + m);
  return out + '\n' + block;
}

function replaceHtmlAsset(input) {
  const htmlPath = richLocalPath(str(input.htmlPath));
  const rawAsset = richLocalPath(str(input.assetPath));
  const htmlDir = path.dirname(htmlPath);
  const finalAsset = isPathInsideDir(htmlDir, rawAsset)
    ? rawAsset
    : ensureAssetInDir(rawAsset, path.join(htmlDir, 'assets'));
  const relUrl = './' + path.relative(htmlDir, finalAsset).replace(/\\/g, '/');
  let htmlText = fs.readFileSync(htmlPath, 'utf8');
  const overrides = parseAssetOverrides(htmlText);
  const slotType = str(input.slotType);
  const slotId = str(input.slotId);
  const slotMeta = input.slotMeta && typeof input.slotMeta === 'object' ? input.slotMeta : {};

  if (slotType === 'audio') {
    if (slotMeta.kind === 'tag' && slotMeta.src) {
      const escaped = String(slotMeta.src).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      htmlText = htmlText.replace(new RegExp(`(<audio\\b[^>]*\\bsrc\\s*=\\s*["'])${escaped}(["'])`, 'i'), `$1${relUrl}$2`);
    }
    overrides.sfx[slotId] = { url: relUrl, assetPath: finalAsset, name: path.basename(finalAsset), origSrc: slotMeta.src || '' };
  } else if (slotType === 'visual') {
    if (slotId === 'bg:main') {
      overrides.visual['bg:main'] = { url: relUrl, assetPath: finalAsset, name: path.basename(finalAsset) };
    } else if (slotId.startsWith('img:')) {
      const targetIdx = Number(slotId.slice(4)) || 1;
      let seen = 0;
      htmlText = htmlText.replace(/<img\b([^>]*)>/gi, (whole, attrs) => {
        if (/data-allde-svg-slot=/i.test(attrs)) return whole;
        if (!/\bsrc\s*=\s*["'][^"']+["']/i.test(attrs)) return whole;
        seen++;
        if (seen !== targetIdx) return whole;
        const origM = attrs.match(/\bdata-allde-orig-src\s*=\s*["']([^"']+)["']/i);
        const curM = attrs.match(/\bsrc\s*=\s*["']([^"']+)["']/i);
        const origSrc = origM ? origM[1] : (curM ? curM[1] : '');
        let nextAttrs = attrs.replace(/\bsrc\s*=\s*["'][^"']+["']/i, `src="${relUrl}"`);
        if (!origM && origSrc) nextAttrs = ` data-allde-orig-src="${origSrc.replace(/"/g, '&quot;')}"` + nextAttrs;
        overrides.visual[slotId] = { url: relUrl, assetPath: finalAsset, name: path.basename(finalAsset), origSrc };
        return `<img${nextAttrs}>`;
      });
    } else if (slotId.startsWith('svg:')) {
      const existingRe = new RegExp(`<img\\b[^>]*data-allde-svg-slot=["']${slotId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["'][^>]*>`, 'i');
      if (existingRe.test(htmlText)) {
        htmlText = htmlText.replace(existingRe, (m) => m.replace(/\bsrc\s*=\s*["'][^"']+["']/i, `src="${relUrl}"`));
      } else {
        const targetIdx = Number(slotId.slice(4)) || 1;
        let seen = 0;
        htmlText = htmlText.replace(/<svg\b[^>]*>[\s\S]{1,3500}?<\/svg>/gi, (whole) => {
          seen++;
          if (seen !== targetIdx) return whole;
          return `<img data-allde-svg-slot="${slotId}" src="${relUrl}" style="max-width:100%;max-height:100%;object-fit:contain"><template data-allde-orig-svg="${slotId}">${whole}</template>`;
        });
      }
      overrides.visual[slotId] = { url: relUrl, assetPath: finalAsset, name: path.basename(finalAsset) };
    } else if (slotId.startsWith('url:')) {
      const prevOv = overrides.visual[slotId];
      const findStr = (prevOv && prevOv.url) || str(slotMeta.src);
      const origSrc = (prevOv && prevOv.origSrc) || str(slotMeta.src);
      if (findStr) {
        htmlText = htmlText.split(findStr).join(relUrl);
        overrides.visual[slotId] = { url: relUrl, assetPath: finalAsset, name: path.basename(finalAsset), origSrc };
      }
    }
  }
  htmlText = upsertAssetScript(htmlText, overrides);
  fs.writeFileSync(htmlPath, htmlText, 'utf8');
  const st = fs.statSync(htmlPath);
  return { ok: true, htmlPath, assetPath: finalAsset, relUrl, overrides, mtime: st.mtimeMs };
}

function resetHtmlAsset(input) {
  const htmlPath = richLocalPath(str(input.htmlPath));
  let htmlText = fs.readFileSync(htmlPath, 'utf8');
  const overrides = parseAssetOverrides(htmlText);
  const slotType = str(input.slotType);
  const slotId = str(input.slotId);
  if (slotType === 'audio') {
    const prev = overrides.sfx[slotId];
    if (prev?.origSrc && prev?.url) htmlText = htmlText.split(prev.url).join(prev.origSrc);
    delete overrides.sfx[slotId];
  } else if (slotType === 'visual') {
    const prev = overrides.visual[slotId];
    if (slotId.startsWith('img:')) {
      const targetIdx = Number(slotId.slice(4)) || 1;
      let seen = 0;
      htmlText = htmlText.replace(/<img\b([^>]*)>/gi, (whole, attrs) => {
        if (/data-allde-svg-slot=/i.test(attrs)) return whole;
        if (!/\bsrc\s*=\s*["'][^"']+["']/i.test(attrs)) return whole;
        seen++;
        if (seen !== targetIdx) return whole;
        const origM = attrs.match(/\bdata-allde-orig-src\s*=\s*["']([^"']+)["']/i);
        if (!origM) return whole;
        const nextAttrs = attrs
          .replace(/\bsrc\s*=\s*["'][^"']+["']/i, `src="${origM[1]}"`)
          .replace(/\s*\bdata-allde-orig-src\s*=\s*["'][^"']*["']/i, '');
        return `<img${nextAttrs}>`;
      });
    } else if (slotId.startsWith('svg:')) {
      const escId = slotId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`<img\\b[^>]*data-allde-svg-slot=["']${escId}["'][^>]*><template\\s+data-allde-orig-svg=["']${escId}["']>([\\s\\S]*?)<\\/template>`, 'i');
      htmlText = htmlText.replace(re, '$1');
    } else if (slotId.startsWith('url:') && prev?.origSrc && prev?.url) {
      htmlText = htmlText.split(prev.url).join(prev.origSrc);
    }
    delete overrides.visual[slotId];
  }
  htmlText = upsertAssetScript(htmlText, overrides);
  fs.writeFileSync(htmlPath, htmlText, 'utf8');
  const st = fs.statSync(htmlPath);
  return { ok: true, htmlPath, overrides, mtime: st.mtimeMs };
}

/**
 * 页面里 AllDeRich 发来的请求。webview：发请求的那个 webview（用于 asWebviewUri）。
 * 返回值会原样回给页面；错误用 throw（页面显示为小提示）。
 */
export async function richAction(context, webview, input = {}) {
  const op = str(input.op);
  switch (op) {
    case 'resolve': {
      const p = richLocalPath(input.path); const st = fs.statSync(p);
      const ext = path.extname(p).slice(1).toLowerCase();
      let previewUrl = '';
      if (ext === 'html' || ext === 'htm' || ext === 'xhtml' || input.httpPreview) {
        try { previewUrl = await previewUrlForLocalFile(p, st.mtimeMs); } catch {}
      }
      return { ok: true, url: webview.asWebviewUri(vscode.Uri.file(p)).toString(), ...(previewUrl ? { previewUrl } : {}), path: p, name: path.basename(p), size: st.size, mtime: st.mtimeMs, mime: richMime(p) };
    }
    case 'read': {
      const p = richLocalPath(input.path); const st = fs.statSync(p);
      const max = Math.max(1024, Math.min(TEXT_MAX, Number(input.max) || 512 * 1024));
      const fd = fs.openSync(p, 'r'); try { const n = Math.min(st.size, max); const buf = Buffer.alloc(n); fs.readSync(fd, buf, 0, n, 0); if (buf.subarray(0, Math.min(n, 8000)).includes(0)) richFail('RICH_BINARY', '这是二进制文件，不能按文本显示。'); return { text: buf.toString('utf8'), size: st.size, truncated: st.size > n }; } finally { fs.closeSync(fd); }
    }
    case 'writeText': {
      const p = richLocalPath(input.path);
      const content = String(input.text ?? '');
      if (Buffer.byteLength(content, 'utf8') > 2 * 1024 * 1024) richFail('RICH_TOO_LARGE', '文件过大，请在编辑器中修改。');
      fs.writeFileSync(p, content, 'utf8');
      const st = fs.statSync(p);
      return { ok: true, path: p, size: st.size, mtime: st.mtimeMs };
    }
    case 'inspectHtml': {
      const p = richLocalPath(input.path);
      return inspectHtmlFile(p);
    }
    case 'importAsset': {
      return importAssetToWorkspace(input, webview);
    }
    case 'pickAsset': {
      const kind = str(input.kind || 'all');
      const filters = kind === 'audio'
        ? { '音频素材': ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'], '所有文件': ['*'] }
        : kind === 'image'
          ? { '图片素材': ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif'], '所有文件': ['*'] }
          : { '媒体素材': ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp3', 'wav', 'ogg', 'm4a', 'flac', 'mp4', 'webm', 'html'], '所有文件': ['*'] };
      const picked = await vscode.window.showOpenDialog({ canSelectMany: input.multiple !== false, openLabel: '导入到画布', filters });
      if (!picked || !picked.length) return { ok: true, cancelled: true, assets: [] };
      const assets = picked.map(u => importAssetToWorkspace({ sourcePath: u.fsPath, targetDir: input.targetDir || input.htmlPath || '' }, webview));
      return { ok: true, assets };
    }
    case 'replaceAsset': {
      return replaceHtmlAsset(input);
    }
    case 'resetAsset': {
      return resetHtmlAsset(input);
    }
    case 'open': {
      const p = richLocalPath(input.path);
      const line = Number(input.line);
      const uri = vscode.Uri.file(p);
      const opts = { preview: true, viewColumn: vscode.ViewColumn.Active };
      if (Number.isFinite(line) && line >= 1) opts.selection = new vscode.Range(line - 1, 0, line - 1, 0);
      await vscode.commands.executeCommand('vscode.open', uri, opts);
      return { ok: true };
    }
    case 'preview': {
      const p = richLocalPath(input.path); const list = [];
      if (Array.isArray(input.list)) for (const s of input.list.slice(0, 64)) { try { const q = richLocalPath(s); if (path.dirname(q).toLowerCase() === path.dirname(p).toLowerCase()) list.push(vscode.Uri.file(q)); } catch {} }
      let ok; try { ok = await vscode.commands.executeCommand('allde.previewFile', vscode.Uri.file(p), list); } catch { ok = false; }
      if (ok === false) await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(p), { preview: true });
      return { ok: true };
    }
    case 'reveal': { const p = richLocalPath(input.path); await vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(p)); return { ok: true }; }
    case 'openDefault': { const p = richLocalPath(input.path); await vscode.env.openExternal(vscode.Uri.file(p)); return { ok: true }; }
    case 'external': { const u = str(input.url); if (!isWeb(u)) richFail('RICH_BAD_URL', '只能打开 http(s) 网址。'); await vscode.env.openExternal(vscode.Uri.parse(u)); return { ok: true }; }
    case 'browser': return openBrowser(str(input.url), { beside: !!input.beside });
    case 'browserFile': {
      const p = richLocalPath(input.path);
      try {
        const resolved = await resolveBrowserUrl(p);
        if (typeof vscode.window.openBrowserTab === 'function') { await vscode.window.openBrowserTab(resolved.url); return { ok: true, via: 'browser', url: resolved.url, localPath: p }; }
      } catch {}
      try { if (typeof vscode.window.openBrowserTab === 'function') { await vscode.window.openBrowserTab(vscode.Uri.file(p).toString()); return { ok: true, via: 'browser' }; } } catch {}
      let ok; try { ok = await vscode.commands.executeCommand('allde.previewFile', vscode.Uri.file(p)); } catch { ok = false; }
      if (ok === false) await vscode.env.openExternal(vscode.Uri.file(p));
      return { ok: true, via: 'preview' };
    }
    // allde-browser-20261210：「在编辑区打开」也用内置浏览器（旁边的编辑组），不再是 iframe 面板
    case 'panel': { const u = str(input.url); if (!isWeb(u)) richFail('RICH_BAD_URL', '只能预览 http(s) 网址。'); return openBrowser(u, { beside: true }); }
    case 'frame': return richFrameCheck(str(input.url));
    case 'pdfjs': { const d = pdfjsDir(context); return { lib: webview.asWebviewUri(vscode.Uri.joinPath(d, 'pdf.lib.txt')).toString(), worker: webview.asWebviewUri(vscode.Uri.joinPath(d, 'pdf.worker.txt')).toString() }; }
    case 'copy': { await vscode.env.clipboard.writeText(str(input.text)); return { ok: true }; }
  }
  richFail('RICH_BAD_OP', '不支持的操作：' + op);
}

/** codicon 字体的 @font-face（页面没有自带时用）。 */
export function richCodiconFace(webview, nonce) { const d = richCodiconDir(); return d ? `<style nonce="${nonce}">@font-face{font-family:"codicon";font-display:block;src:url("${webview.asWebviewUri(vscode.Uri.joinPath(d, 'codicon.ttf'))}") format("truetype")}</style>` : ''; }
/** 给已有页面加载共享渲染器：在 HTML 里替换 rich-content.css / rich-content.js 的地址并带上 nonce。 */
export function richInjectAssets(html, webview, directory, nonce) {
  const css = webview.asWebviewUri(vscode.Uri.joinPath(directory, 'rich-content.css')), js = webview.asWebviewUri(vscode.Uri.joinPath(directory, 'rich-content.js'));
  return html.replace('href="rich-content.css"', 'href="' + css + '"').replace('src="rich-content.js"', 'nonce="' + nonce + '" src="' + js + '"');
}

// ---------------- 网页预览面板 ----------------
const previews = new Set();
function webPreviewHtml(webview, context, url, nonce) {
  const dir = richMediaDir(context), c = richCsp(webview);
  const css = webview.asWebviewUri(vscode.Uri.joinPath(dir, 'rich-content.css')), js = webview.asWebviewUri(vscode.Uri.joinPath(dir, 'rich-content.js'));
  const esc = (s) => str(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${c.img}; ${c.media}; style-src ${webview.cspSource} 'nonce-${nonce}'; font-src ${webview.cspSource}; script-src 'nonce-${nonce}'; ${c.frame}; ${c.connect}; base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="${css}"><style nonce="${nonce}">html,body{margin:0;height:100%;background:var(--vscode-editor-background);color:var(--vscode-foreground);font-family:var(--vscode-font-family);font-size:13px;overflow:hidden}</style></head><body><div id="rx-root" data-url="${esc(url)}"></div><script nonce="${nonce}" src="${js}"></script></body></html>`;
}
/** VS Code 自带的 codicon 字体目录（应用 out/media），找不到返回 null。 */
export function richCodiconDir() { try { const p = path.join(vscode.env.appRoot, 'out', 'media'); return fs.existsSync(path.join(p, 'codicon.ttf')) ? vscode.Uri.file(p) : null; } catch { return null; } }
export function openWebPreview(context, url, opts = {}) {
  if (!isWeb(url)) richFail('RICH_BAD_URL', '只能预览 http(s) 网址。');
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return '网页'; } })();
  const codicons = richCodiconDir();
  const panel = vscode.window.createWebviewPanel('allde.webPreview', '网页 · ' + host, opts.beside ? { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true } : vscode.ViewColumn.Active, { enableScripts: true, enableFindWidget: true, retainContextWhenHidden: true, localResourceRoots: codicons ? [richMediaDir(context), codicons] : [richMediaDir(context)] });
  const nonce = crypto.randomBytes(18).toString('base64');
  let html = webPreviewHtml(panel.webview, context, url, nonce);
  if (codicons) html = html.replace('</head>', () => `<style nonce="${nonce}">@font-face{font-family:"codicon";font-display:block;src:url("${panel.webview.asWebviewUri(vscode.Uri.joinPath(codicons, 'codicon.ttf'))}") format("truetype")}.codicon{font:normal normal normal 16px/1 codicon;display:inline-block;text-rendering:auto;-webkit-font-smoothing:antialiased}</style></head>`);
  panel.webview.html = html;
  panel.onDidDispose(() => previews.delete(panel));
  previews.add(panel);
  panel.webview.onDidReceiveMessage(async (m) => {
    if (!m || typeof m !== 'object') return;
    if (m.type === 'navigated' && isWeb(m.url)) { try { panel.title = '网页 · ' + new URL(m.url).hostname.replace(/^www\./, ''); } catch {} return; }
    // allde-browser-20261210：网站禁止被嵌入 → 自动换成内置浏览器标签（同一编辑组），关掉这个 iframe 面板
    if (m.type === 'blocked' && isWeb(m.url)) { try { await openBrowser(m.url); panel.dispose(); } catch {} return; }
    if (m.type !== 'action' || m.action !== 'rich' || typeof m.id !== 'string') return;
    const safePost = (msg) => { try { void Promise.resolve(panel.webview.postMessage(msg)).catch(() => {}); } catch {} };
    try { const value = await richAction(context, panel.webview, m.input && typeof m.input === 'object' ? m.input : {}); safePost({ type: 'result', id: m.id, value: value ?? null }); }
    catch (e) { safePost({ type: 'result', id: m.id, error: str(e?.message || e) }); }
  });
  return panel;
}
export function registerWebPreview(context) {
  context.subscriptions.push(
    // allde-browser-20261210：默认打开内置浏览器（真实浏览器）；{ inline: true } 才是 iframe 预览面板
    vscode.commands.registerCommand('allde.webPreview.open', async (arg, opts) => { const url = str(arg?.url || arg?.toString?.() || arg); const o = opts && typeof opts === 'object' ? opts : {}; if (o.inline) return openWebPreview(context, url, o) ? true : false; await openBrowser(url, o); return true; }),
    vscode.commands.registerCommand('allde.webPreview.openInline', (arg, opts) => { const url = str(arg?.url || arg?.toString?.() || arg); return openWebPreview(context, url, opts && typeof opts === 'object' ? opts : {}) ? true : false; }),
    vscode.commands.registerCommand('allde.webPreview.openInBrowser', (arg, opts) => openBrowser(str(arg?.url || arg?.toString?.() || arg), opts && typeof opts === 'object' ? opts : {})),
    { dispose() { for (const p of previews) { try { p.dispose(); } catch {} } previews.clear(); } }
  );
}

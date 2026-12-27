(() => {
'use strict';
// allde-media-20261210：运行图 / 团队协作 / 网页预览共用的富内容渲染器（webview 侧）。
// 识别 MIME、扩展名、data URI、本地路径、file:// 与 http(s) 链接，按类型画出：
//   图片（缩略图 + 大图查看：滚轮缩放、拖动、1:1 / 适应、左右切换）、视频 / 音频（原生播放器）、PDF（内置 pdf.js 逐页）、
//   Markdown、带语法高亮和行号的代码、可折叠的 JSON 树、CSV 表格、HTML（沙箱 iframe）、通用文件卡片（打开 / 预览 / 在文件夹中显示）、
//   网页（链接卡片 + 实时预览：地址栏、后退 / 前进 / 刷新、在内置浏览器中操作、外部浏览器；网站禁止嵌入时如实说明并给出内置浏览器）。
// 本地文件一律经扩展宿主解析（只接受存在的绝对路径，转成 webview 资源地址），不在页面里拼路径。
// 页面自己负责 acquireVsCodeApi，这里只用页面传入的 host（rich(op, input) → Promise）。
if (window.AllDeRich) return;

const EXT = {
  image: 'png jpg jpeg jfif gif webp bmp ico avif apng svg',
  video: 'mp4 webm ogv mov m4v',
  audio: 'mp3 wav ogg oga flac m4a aac opus weba',
  pdf: 'pdf',
  markdown: 'md markdown mdx mkd mdown',
  json: 'json jsonc json5 geojson jsonl ndjson ipynb',
  html: 'html htm xhtml',
  csv: 'csv tsv',
  code: 'js mjs cjs ts tsx jsx mts cts py pyw rs go java kt kts c h cc cpp hpp cxx cs css scss less sass vue svelte rb php swift dart lua sh bash zsh fish ps1 psm1 bat cmd sql yaml yml toml xml xsd xsl ini cfg conf properties gradle r pl pm scala groovy m mm fs fsx ex exs erl hs clj elm zig nim v sol proto graphql gql dockerfile makefile cmake tf hcl diff patch',
  text: 'txt log text out err env gitignore editorconfig'
};
const KIND_BY_EXT = {};
for (const [k, list] of Object.entries(EXT)) for (const e of list.split(' ')) KIND_BY_EXT[e] = k;
const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', apng: 'image/apng', svg: 'image/svg+xml',
  mp4: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', m4v: 'video/mp4',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/ogg', weba: 'audio/webm', pdf: 'application/pdf'
};
// 自动预览时（扫描正文里的路径 / 链接）只挑「看得见的产物」，避免把每个源码路径都变成卡片
const AUTO_KINDS = new Set(['image', 'video', 'audio', 'pdf', 'html']);
const LANG_ALIAS = { js: 'js', mjs: 'js', cjs: 'js', jsx: 'js', ts: 'js', tsx: 'js', mts: 'js', cts: 'js', javascript: 'js', typescript: 'js', java: 'js', kt: 'js', kts: 'js', c: 'js', h: 'js', cc: 'js', cpp: 'js', hpp: 'js', cxx: 'js', cs: 'js', csharp: 'js', go: 'js', rs: 'js', rust: 'js', swift: 'js', dart: 'js', scala: 'js', groovy: 'js', gradle: 'js', php: 'js', sol: 'js', zig: 'js', v: 'js', proto: 'js', css: 'css', scss: 'css', less: 'css', sass: 'css', py: 'py', pyw: 'py', python: 'py', rb: 'py', ruby: 'py', r: 'py', pl: 'py', pm: 'py', ex: 'py', exs: 'py', elm: 'py', nim: 'py', sh: 'sh', bash: 'sh', zsh: 'sh', fish: 'sh', shell: 'sh', ps1: 'sh', psm1: 'sh', powershell: 'sh', bat: 'sh', cmd: 'sh', dockerfile: 'sh', makefile: 'sh', cmake: 'sh', yaml: 'yaml', yml: 'yaml', toml: 'yaml', ini: 'yaml', cfg: 'yaml', conf: 'yaml', properties: 'yaml', env: 'yaml', hcl: 'yaml', tf: 'yaml', sql: 'sql', json: 'json', jsonc: 'json', json5: 'json', geojson: 'json', html: 'xml', htm: 'xml', xhtml: 'xml', xml: 'xml', xsd: 'xml', xsl: 'xml', svg: 'xml', vue: 'xml', svelte: 'xml', md: 'md', markdown: 'md', diff: 'diff', patch: 'diff' };
const KW = {
  js: 'abstract as async await break case catch class const continue debugger default defer delete do else enum export extends false final finally fn for from func function go if impl implements import in instanceof interface let loop match mod module mut namespace new nil null of override package private protected pub public readonly return self static struct super switch this throw throws trait true try type typeof undefined use var void while with yield string number boolean int long float double char bool byte short unsigned signed auto template typename using virtual extern inline def',
  py: 'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self end do then begin rescue ensure unless module require puts print',
  sh: 'if then else elif fi for while until do done case esac in function return local export echo exit set unset source alias cd ls rm cp mv mkdir test true false param foreach where select new-object write-host',
  sql: 'select from where insert into values update set delete create table index view drop alter add join left right inner outer full on group by order having limit offset as and or not null is in like between distinct union all case when then else end primary key foreign references default unique exists',
  css: 'important media supports keyframes import from to and not only screen print',
  yaml: 'true false null yes no on off',
  json: 'true false null'
};
const KW_SET = {}; for (const [k, v] of Object.entries(KW)) KW_SET[k] = new Set(v.split(' '));

// ---------- 小工具 ----------
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = String(text); return n; };
const icon = (name) => { const s = el('span', 'codicon codicon-' + name); s.setAttribute('aria-hidden', 'true'); return s; };
const baseName = (p) => { let s = String(p || '').replace(/[?#].*$/, '').replace(/[\\/]+$/, ''); s = s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1); try { s = decodeURIComponent(s); } catch {} return s; };
const extOf = (p) => { const b = baseName(p).toLowerCase(); if (b === 'dockerfile' || b === 'makefile') return b; const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i + 1) : ''; };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const fmtSize = (n) => { if (typeof n !== 'number' || !isFinite(n) || n < 0) return ''; if (n < 1024) return n + ' B'; const u = ['KB', 'MB', 'GB']; let v = n / 1024, i = 0; while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; } return (v >= 100 ? Math.round(v) : v.toFixed(1)) + ' ' + u[i]; };
const hue = (s) => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `hsl(${h % 360} 55% 42%)`; };
const isAbsLocal = (p) => /^[a-zA-Z]:[\\/]/.test(p) || (/^\/[^/]/.test(p) && !/^\/\//.test(p));
const isWebUrl = (u) => /^https?:\/\/[^\s]+$/i.test(String(u || ''));
function fileUrlToPath(u) { try { const x = new URL(u); if (x.protocol !== 'file:' || (x.host && x.host !== 'localhost')) return ''; let p = decodeURIComponent(x.pathname); if (/^\/[a-zA-Z]:\//.test(p)) p = p.slice(1).replace(/\//g, '\\'); return p; } catch { return ''; } }
function kindOfMime(m) {
  m = String(m || '').toLowerCase().split(';')[0].trim(); if (!m) return '';
  if (m.startsWith('image/')) return 'image'; if (m.startsWith('video/')) return 'video'; if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf') return 'pdf'; if (m === 'text/markdown') return 'markdown'; if (/json/.test(m)) return 'json';
  if (m === 'text/html' || m === 'application/xhtml+xml') return 'html'; if (m === 'text/csv' || m === 'text/tab-separated-values') return 'csv';
  if (m.startsWith('text/')) return 'text'; return '';
}

// 把各种写法统一成 { kind, src, path?, url?, data?, mime?, name, text?, lang? }
function detect(ref) {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === 'string') ref = { src: ref };
  const r = { ...ref };
  let src = String(r.dataUrl || r.url || r.uri || r.path || r.src || r.href || '').trim();
  const mime = String(r.mime || r.mimeType || '');
  if (!src && typeof r.text === 'string') {
    const lang = String(r.lang || r.language || '').toLowerCase();
    let kind = r.kind && r.kind !== 'text' ? r.kind : '';
    if (!kind) kind = lang === 'json' ? 'json' : /^(md|markdown)$/.test(lang) ? 'markdown' : /^(html|htm)$/.test(lang) ? 'html' : lang === 'csv' ? 'csv' : kindOfMime(mime) || (lang ? 'code' : 'text');
    return { kind, text: r.text, lang, name: r.name || r.title || '', inline: true };
  }
  if (!src) return null;
  if (/^data:/i.test(src)) { const m = src.match(/^data:([^;,]+)/i); const mm = (m && m[1]) || mime; return { kind: kindOfMime(mm) || 'file', src, data: src, mime: mm, name: r.name || r.title || (kindOfMime(mm) === 'image' ? '图片' : '内容') }; }
  if (/^file:\/\//i.test(src)) { const p = fileUrlToPath(src); if (!p) return null; src = p; }
  if (/^https?:\/\//i.test(src)) {
    const e = extOf(src); let kind = kindOfMime(mime) || KIND_BY_EXT[e] || '';
    if (!kind || !['image', 'video', 'audio', 'pdf'].includes(kind)) kind = 'web';
    return { kind, src, url: src, mime: mime || MIME[e] || '', name: r.name || r.title || (kind === 'web' ? hostOf(src) : baseName(src)), title: r.title || '' };
  }
  if (isAbsLocal(src) || r.kind === 'file' || r.kind === 'image') {
    const e = extOf(src);
    const kind = (r.kind && r.kind !== 'file' && KIND_BY_EXT[e] !== 'code' ? r.kind : '') || kindOfMime(mime) || KIND_BY_EXT[e] || 'file';
    return { kind, src, path: src, mime: mime || MIME[e] || '', name: r.name || r.title || baseName(src), size: r.size };
  }
  return null;
}

// 从一段文字里找出能预览的东西：data URI、markdown 图片、http(s) 链接、file:// 链接、本地绝对路径
const PATH_EXT = Object.keys(KIND_BY_EXT).filter((e) => AUTO_KINDS.has(KIND_BY_EXT[e]) || KIND_BY_EXT[e] === 'markdown' || KIND_BY_EXT[e] === 'json' || KIND_BY_EXT[e] === 'csv').join('|');
const RE_DATA = /data:(?:image|video|audio)\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{40,}|data:application\/pdf;base64,[A-Za-z0-9+/=]{40,}/gi;
const RE_URL = /\bhttps?:\/\/[^\s"'<>`\]\)）】，。；]+/gi;
const RE_FILEURL = /\bfile:\/\/\/[^\s"'<>`\]\)）]+/gi;
const RE_WIN = new RegExp('(?:^|[\\s"\'`(（\\[<:：=])([a-zA-Z]:[\\\\/][^\\s"\'`<>|*?\\r\\n()（）]*?\\.(?:' + PATH_EXT + '))(?=$|[\\s"\'`),，。；;:）\\]>])', 'gi');
const RE_POSIX = new RegExp('(?:^|[\\s"\'`(（\\[<=])(\\/(?:[\\w.\\-@+~ ]+\\/)*[\\w.\\-@+~]+\\.(?:' + PATH_EXT + '))(?=$|[\\s"\'`),，。；;:）\\]>])', 'gi');
function scan(text, opts = {}) {
  // JSON 文本里的路径是转义过的（C:\\\\a\\\\b.png），先还原成单个反斜杠
  const s = String(text || '').replace(/\\\\/g, '\\'); if (!s) return [];
  const out = [], seen = new Set(), max = opts.max || 8;
  const add = (ref) => { const d = detect(ref); if (!d) return; const key = d.path ? d.path.toLowerCase() : d.src; if (seen.has(key)) return; if (d.kind === 'web' && opts.web === false) return; if (d.path && !AUTO_KINDS.has(d.kind) && !(opts.docs && ['markdown', 'json', 'csv'].includes(d.kind))) return; seen.add(key); out.push(d); };
  for (const m of s.matchAll(RE_DATA)) { if (out.length >= max) break; add(m[0]); }
  for (const m of s.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) { if (out.length >= max) break; add(m[1]); }
  for (const m of s.matchAll(RE_FILEURL)) { if (out.length >= max) break; add(m[0]); }
  for (const m of s.matchAll(RE_WIN)) { if (out.length >= max) break; add(m[1]); }
  if (opts.posix !== false) for (const m of s.matchAll(RE_POSIX)) { if (out.length >= max) break; add(m[1]); }
  for (const m of s.matchAll(RE_URL)) { if (out.length >= max) break; add(m[0].replace(/[.,;:!?'"]+$/, '')); }
  return out;
}

// ---------- 宿主适配 ----------
// actionHost：运行图 / 网页预览面板（{type:'action'} → {type:'result'}）；canvasHost：团队协作（{type:'canvas'} → {type:'canvasResult'}）
function makeHost(vs, type, resultType, prefix) {
  const pending = new Map(); let seq = 0;
  window.addEventListener('message', (ev) => { const m = ev.data; if (!m || m.type !== resultType || typeof m.id !== 'string' || !m.id.startsWith(prefix)) return; const p = pending.get(m.id); if (!p) return; pending.delete(m.id); if (m.error) p.reject(new Error(m.error)); else p.resolve(m.value); });
  const rich = (op, input = {}) => new Promise((resolve, reject) => { const id = prefix + (++seq); pending.set(id, { resolve, reject }); vs.postMessage({ type, id, action: 'rich', input: { ...input, op } }); setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('超时')); } }, op === 'frame' ? 20000 : 30000); });
  return wrapHost(rich);
}
function wrapHost(rich) {
  const cache = new Map();
  const bustUrl = (r) => {
    if (!r || !r.ok || !r.url || !r.mtime) return r;
    const sep = r.url.includes('?') ? '&' : '?';
    return { ...r, url: r.url + sep + 'v=' + encodeURIComponent(String(Math.floor(r.mtime))) };
  };
  const host = {
    rich,
    resolve: (path, fresh) => { const k = String(path || '').toLowerCase(); if (fresh) cache.delete(k); if (!cache.has(k)) { const p = rich('resolve', { path }).then(bustUrl).catch((e) => ({ ok: false, error: String(e.message || e) })); cache.set(k, p); p.then((r) => { if (!r || !r.ok) setTimeout(() => cache.delete(k), 4000); }); if (cache.size > 300) cache.delete(cache.keys().next().value); } return cache.get(k); },
    resolveFresh: (path) => host.resolve(path, true),
    read: (path, max) => rich('read', { path, max }),
    writeText: (path, text) => rich('writeText', { path, text }),
    inspectHtml: (path) => rich('inspectHtml', { path }).catch(() => ({ ok: false })),
    importAsset: (input) => rich('importAsset', input || {}),
    pickAsset: (input) => rich('pickAsset', input || {}),
    replaceAsset: (input) => rich('replaceAsset', input || {}),
    resetAsset: (input) => rich('resetAsset', input || {}),
    open: (path, line) => rich('open', line ? { path, line } : { path }).catch(note),
    preview: (path, list) => rich('preview', { path, list }).catch(note),
    reveal: (path) => rich('reveal', { path }).catch(note),
    external: (url) => rich('external', { url }).catch(note),
    browser: (url) => rich('browser', { url }).catch(note),
    panel: (url) => rich('panel', { url }).catch(note),
    frame: (url) => rich('frame', { url }).catch(() => ({ frameable: null })),
    copy: (text) => { try { navigator.clipboard.writeText(String(text)); } catch { rich('copy', { text }).catch(() => {}); } },
    pdfjs: () => host._pdf || (host._pdf = rich('pdfjs', {}).catch((e) => { host._pdf = null; throw e; }))
  };
  return host;
}
function note(e) { flash(String((e && e.message) || e || '操作失败'), true); }
let flashEl = null, flashT = 0;
function flash(text, bad) { if (!flashEl) { flashEl = el('div', 'rx-flash'); document.body.append(flashEl); } flashEl.textContent = text; flashEl.classList.toggle('bad', !!bad); flashEl.classList.add('show'); clearTimeout(flashT); flashT = setTimeout(() => flashEl.classList.remove('show'), 2600); }

// ---------- 结构 ----------
function btn(label, ic, onClick, title) { const b = el('button', 'rx-btn'); b.type = 'button'; if (ic) b.append(icon(ic)); if (label) b.append(el('span', '', label)); if (title) b.title = title; b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(e); }); return b; }
const KIND_ICON = { image: 'file-media', video: 'device-camera-video', audio: 'unmute', pdf: 'file-pdf', markdown: 'markdown', json: 'json', html: 'code', csv: 'table', code: 'file-code', text: 'file-text', web: 'globe', file: 'file' };
const KIND_LABEL = { image: '图片', video: '视频', audio: '音频', pdf: 'PDF', markdown: 'Markdown', json: 'JSON', html: 'HTML', csv: '表格', code: '代码', text: '文本', web: '网页', file: '文件' };
function frame(d, host, opts) {
  const box = el('div', 'rx rx-' + d.kind + (opts.compact ? ' compact' : ''));
  const head = el('div', 'rx-head');
  head.append(icon(KIND_ICON[d.kind] || 'file'));
  const nm = el('span', 'rx-name', d.name || KIND_LABEL[d.kind]); nm.title = d.path || d.url || d.name || ''; head.append(nm);
  const meta = el('span', 'rx-meta', [KIND_LABEL[d.kind], fmtSize(d.size)].filter(Boolean).join(' · ')); head.append(meta);
  const acts = el('span', 'rx-acts');
  if (d.path) {
    acts.append(btn('', 'eye', () => host.preview(d.path, opts.group && opts.group.filter((x) => x.path).map((x) => x.path)), '在预览层打开'));
    acts.append(btn('', 'go-to-file', () => host.open(d.path), '在编辑器中打开'));
    acts.append(btn('', 'folder-opened', () => host.reveal(d.path), '在文件夹中显示'));
    acts.append(btn('', 'copy', () => { host.copy(d.path); flash('已复制路径'); }, '复制路径'));
  } else if (d.url) {
    acts.append(btn('', 'link-external', () => host.external(d.url), '在外部浏览器打开'));
    acts.append(btn('', 'copy', () => { host.copy(d.url); flash('已复制链接'); }, '复制链接'));
  } else if (d.inline && typeof d.text === 'string') {
    acts.append(btn('', 'copy', () => { host.copy(d.text); flash('已复制'); }, '复制内容'));
  }
  head.append(acts);
  const body = el('div', 'rx-body');
  if (opts && opts.headless) {
    box.classList.add('is-headless');
    box.append(body);
  } else {
    box.append(head, body);
  }
  box._meta = meta; box._d = d;
  return { box, body, meta };
}
function setMeta(f, d, extra) { f.meta.textContent = [KIND_LABEL[d.kind], fmtSize(d.size), extra].filter(Boolean).join(' · '); }
function fail(body, text) { body.replaceChildren(el('div', 'rx-muted', text)); }
// 从正文里自动找到的路径：文件不存在就不显示卡片（避免一堆「文件不存在」）；明确给出的附件仍然显示原因
function missing(f, e, opts, text) { if (opts.auto) { f.box.remove(); grown(opts); return; } fail(f.body, text || String((e && e.message) || e)); grown(opts); }
const grown = (opts) => { if (opts && typeof opts.onResize === 'function') { try { opts.onResize(); } catch {} } };

// 本地文件 → webview 地址；网络 / data 地址原样
async function srcFor(d, host) {
  if (d.data) return { url: d.data };
  if (d.url) return { url: d.url };
  const r = await host.resolve(d.path);
  if (!r || !r.ok) throw new Error((r && r.error) || '文件不存在');
  if (typeof r.size === 'number') d.size = r.size;
  if (r.mime && !d.mime) d.mime = r.mime;
  return r;
}

// ---------- 各类型 ----------
function renderImage(d, host, opts) {
  const f = frame(d, host, opts);
  const img = new Image(); img.alt = d.name || ''; img.decoding = 'async'; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer'; img.className = 'rx-img';
  const wrap = el('button', 'rx-imgwrap'); wrap.type = 'button'; wrap.title = '点击查看大图'; wrap.append(img);
  wrap.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (d.path && host?.preview) {
      const list = (opts.group || []).filter((x) => x.kind === 'image' && x.path).map((x) => x.path);
      host.preview(d.path, list.length ? list : undefined);
      return;
    }
    lightbox(d, host, (opts.group || []).filter((x) => x.kind === 'image'));
  });
  f.body.append(wrap);
  img.onload = () => { setMeta(f, d, img.naturalWidth ? img.naturalWidth + '×' + img.naturalHeight : ''); grown(opts); };
  img.onerror = () => { fail(f.body, '图片无法显示' + (d.url ? '（网站可能禁止外链）' : '')); grown(opts); };
  srcFor(d, host).then((r) => { img.src = r.url; }).catch((e) => missing(f, e, opts));
  return f.box;
}
function renderMedia(d, host, opts) {
  const f = frame(d, host, opts);
  const m = document.createElement(d.kind === 'video' ? 'video' : 'audio');
  m.controls = true; m.preload = 'metadata'; m.className = 'rx-' + d.kind + 'el rx-noz';
  if (d.kind === 'video') m.playsInline = true;
  m.addEventListener('loadedmetadata', () => { const t = isFinite(m.duration) ? Math.floor(m.duration / 60) + ':' + String(Math.floor(m.duration % 60)).padStart(2, '0') : ''; setMeta(f, d, [m.videoWidth ? m.videoWidth + '×' + m.videoHeight : '', t].filter(Boolean).join(' · ')); grown(opts); });
  m.addEventListener('error', () => { fail(f.body, (d.kind === 'video' ? '视频' : '音频') + '无法播放（格式或编码不受支持）'); if (d.path) f.body.append(btn('用系统程序打开', 'link-external', () => host.rich('openDefault', { path: d.path }).catch(note))); grown(opts); });
  f.body.append(m);
  srcFor(d, host).then((r) => { m.src = r.url; }).catch((e) => missing(f, e, opts));
  return f.box;
}
let pdfLib = null;
async function loadPdfjs(host) {
  if (pdfLib) return pdfLib;
  const u = await host.pdfjs();
  const blobOf = async (url, type) => URL.createObjectURL(new Blob([await (await fetch(url)).text()], { type }));
  const lib = await import(await blobOf(u.lib, 'text/javascript'));
  lib.GlobalWorkerOptions.workerSrc = await blobOf(u.worker, 'text/javascript');
  pdfLib = lib; return lib;
}
function renderPdf(d, host, opts) {
  const f = frame(d, host, opts);
  const pages = el('div', 'rx-pdf rx-noz'); f.body.append(el('div', 'rx-muted', '正在加载 PDF…'));
  const cap = opts.open ? 30 : 2;
  (async () => {
    let r; try { r = await srcFor(d, host); } catch (e) { missing(f, e, opts); return; }
    const lib = await loadPdfjs(host);
    const data = new Uint8Array(await (await fetch(r.url)).arrayBuffer());
    const doc = await lib.getDocument({ data, isEvalSupported: false }).promise;
    setMeta(f, d, doc.numPages + ' 页');
    f.body.replaceChildren(pages);
    const w = Math.max(200, Math.min(opts.width || 520, 900)), dpr = window.devicePixelRatio || 1;
    const draw = async (from, to) => {
      for (let i = from; i <= to; i++) {
        const page = await doc.getPage(i); const s = w / page.getViewport({ scale: 1 }).width; const vp = page.getViewport({ scale: s * dpr });
        const c = document.createElement('canvas'); c.width = Math.floor(vp.width); c.height = Math.floor(vp.height); c.style.width = Math.floor(vp.width / dpr) + 'px'; c.style.height = Math.floor(vp.height / dpr) + 'px';
        pages.append(c); await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; grown(opts);
      }
    };
    await draw(1, Math.min(cap, doc.numPages));
    if (doc.numPages > cap) { const more = btn('显示其余 ' + (doc.numPages - cap) + ' 页', 'chevron-down', async () => { more.remove(); await draw(cap + 1, Math.min(doc.numPages, 200)); }); f.body.append(more); grown(opts); }
  })().catch((e) => { fail(f.body, 'PDF 显示失败：' + String((e && e.message) || e)); if (d.path) f.body.append(btn('在预览层打开', 'eye', () => host.preview(d.path))); grown(opts); });
  return f.box;
}
async function textOf(d, host, max) {
  if (d.inline) return { text: d.text, truncated: false };
  if (d.data) { const b = d.data.split(',')[1] || ''; let t = ''; try { t = decodeURIComponent(escape(atob(b))); } catch { t = atob(b); } return { text: t }; }
  if (d.path) { const r = await host.read(d.path, max || 512 * 1024); if (typeof r?.size === 'number') d.size = r.size; return r; }
  throw new Error('没有内容');
}
function renderTextual(d, host, opts) {
  const f = frame(d, host, opts);
  f.body.append(el('div', 'rx-muted', '正在读取…'));
  textOf(d, host).then((r) => {
    const text = String(r.text || '');
    setMeta(f, d, r.truncated ? '只显示前 ' + fmtSize(text.length) : '');
    let view;
    if (d.kind === 'markdown') view = markdown(text, { host, dir: d.path ? d.path.replace(/[\\/][^\\/]*$/, '') : '', onResize: opts.onResize });
    else if (d.kind === 'json') view = jsonView(text, opts);
    else if (d.kind === 'csv') view = csvView(text, extOf(d.path || d.name) === 'tsv' ? '\t' : ',', opts);
    else view = codeView(text, d.lang || extOf(d.path || d.name), opts);
    f.body.replaceChildren(view); grown(opts);
  }).catch((e) => missing(f, e, opts));
  return f.box;
}
function renderHtml(d, host, opts) {
  const f = frame(d, host, opts);
  const ifr = document.createElement('iframe'); ifr.className = 'rx-html rx-noz'; ifr.title = d.name || 'HTML';
  if (opts && opts.height === '100%') {
    ifr.style.height = '100%';
    ifr.style.flex = '1';
  } else {
    ifr.style.height = (opts.htmlHeight || 320) + 'px';
  }
  if (d.inline) {
    // 内联 HTML 继承本页的内容安全策略：脚本不会运行，只做静态预览
    ifr.setAttribute('sandbox', ''); ifr.srcdoc = String(d.text || '');
    f.body.append(ifr, el('div', 'rx-muted small', '静态预览（脚本不运行）'));
  } else {
    // 本地 HTML：优先走扩展宿主 127.0.0.1 回环预览服务（完整支持脚本、Canvas、WebAudio 与相对路径素材）
    ifr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads');
    ifr.setAttribute('allow', 'autoplay; fullscreen; clipboard-read; clipboard-write; encrypted-media');
    const loadTip = el('div', 'rx-muted small', '正在加载 HTML 预览…');
    loadTip.style.padding = '8px 10px';
    ifr.addEventListener('load', () => { loadTip.remove(); });
    f.body.append(loadTip, ifr);
    if (!opts || !opts.headless) {
      const tb = el('div', 'rx-tb');
      tb.append(btn('刷新', 'refresh', () => { ifr.src = 'about:blank'; host.resolveFresh(d.path).then((r) => { if (r?.ok) ifr.src = r.previewUrl || r.url; }).catch(() => {}); }), btn('在内置浏览器中打开', 'browser', () => host.rich('browserFile', { path: d.path }).catch(note)));
      f.body.append(tb);
    }
    (opts.fresh ? host.resolveFresh(d.path) : srcFor(d, host)).then((r) => {
      let targetUrl = r?.previewUrl || r?.url;
      if (!targetUrl) throw new Error((r && r.error) || '文件不存在');
      if (opts && opts.fresh && d.updatedAt) {
        const sep = targetUrl.includes('?') ? '&' : '?';
        targetUrl = `${targetUrl}${sep}_b=${encodeURIComponent(String(Math.floor(d.updatedAt)))}`;
      }
      ifr.src = targetUrl;
    }).catch((e) => { loadTip.remove(); missing(f, e, opts); });
  }
  return f.box;
}
function renderFile(d, host, opts) {
  const f = frame(d, host, opts);
  f.box.classList.add('rx-filecard');
  if (d.path) host.resolve(d.path).then((r) => { if (r && r.ok) { d.size = r.size; setMeta(f, d, r.mime || ''); } else setMeta(f, d, '不存在'); });
  f.body.remove();
  return f.box;
}

// 网页：卡片 + 实时预览
const favCache = new Map();
function fav(url, size) {
  const h = hostOf(url), w = el('span', 'rx-fav'); w.style.width = w.style.height = (size || 16) + 'px';
  const letter = el('span', 'rx-favl', (h.replace(/^[^a-z0-9]+/i, '')[0] || '?').toUpperCase()); letter.style.background = hue(h); w.append(letter);
  if (!h || favCache.get(h) === 'bad') return w;
  const srcs = favCache.has(h) ? [favCache.get(h)] : ['https://www.google.com/s2/favicons?sz=64&domain=' + encodeURIComponent(h), 'https://icons.duckduckgo.com/ip3/' + encodeURIComponent(h) + '.ico'];
  const next = (i) => { if (i >= srcs.length) { favCache.set(h, 'bad'); return; } const img = new Image(); img.alt = ''; img.referrerPolicy = 'no-referrer'; img.onload = () => { if (img.naturalWidth > 1) { favCache.set(h, srcs[i]); w.replaceChildren(img); } else next(i + 1); }; img.onerror = () => next(i + 1); img.src = srcs[i]; };
  next(0); return w;
}
function renderWeb(d, host, opts) {
  const box = el('div', 'rx rx-web' + (opts.compact ? ' compact' : ''));
  const card = el('div', 'rx-webcard');
  const t = el('div', 'rx-webtop'); t.append(fav(d.url, 16), el('span', 'rx-dom', hostOf(d.url)));
  const ttl = el('div', 'rx-webttl', d.title || d.url); ttl.title = d.url;
  const acts = el('div', 'rx-acts');
  let live = null;
  const liveBtn = btn('实时预览', 'preview', () => { if (live) { live.destroy(); live = null; liveBtn.classList.remove('on'); grown(opts); return; } live = webView(d.url, host, { height: opts.webHeight || 420, onResize: opts.onResize, inline: true }); box.append(live.el); liveBtn.classList.add('on'); grown(opts); }, '在这里实时打开网页，可以直接点击、输入、滚动');
  acts.append(liveBtn, btn('', 'browser', () => host.browser(d.url), '在内置浏览器中打开（可完整操作）'), btn('', 'split-horizontal', () => host.panel(d.url), '在旁边的编辑组用内置浏览器打开'), btn('', 'link-external', () => host.external(d.url), '在外部浏览器打开'), btn('', 'copy', () => { host.copy(d.url); flash('已复制链接'); }, '复制链接'));
  card.append(t, ttl, acts);
  if (d.snip) card.append(el('div', 'rx-websnip', d.snip));
  box.append(card);
  if (opts.live) liveBtn.click();
  return box;
}
// 实时网页视图：地址栏 + 后退 / 前进 / 刷新 + iframe；网站禁止被嵌入时说明原因，并提供内置浏览器（完整可操作）
function webView(url, host, opts = {}) {
  const root = el('div', 'rx-wv' + (opts.full ? ' full' : '') + ' rx-noz');
  const bar = el('div', 'rx-wvbar');
  const back = btn('', 'arrow-left', () => go(-1), '后退'), fwd = btn('', 'arrow-right', () => go(1), '前进'), reload = btn('', 'refresh', () => load(cur(), false), '刷新');
  const addr = el('input', 'rx-addr'); addr.type = 'text'; addr.spellcheck = false; addr.placeholder = '输入网址，回车打开';
  const goBtn = btn('', 'arrow-right', () => submit(), '打开');
  const inBrowser = btn('内置浏览器', 'browser', () => host.browser(cur()), '在 AllDe 内置浏览器中打开当前网址（可完整操作，适合禁止嵌入的网站）');
  const ext = btn('', 'link-external', () => host.external(cur()), '在外部浏览器打开');
  const extra = [];
  if (!opts.full) extra.push(btn('', 'split-horizontal', () => host.panel(cur()), '在旁边的编辑组用内置浏览器打开'));
  bar.append(back, fwd, reload, addr, goBtn, inBrowser, ...extra, ext);
  const stage = el('div', 'rx-wvstage');
  if (!opts.full) stage.style.height = (opts.height || 420) + 'px';
  const status = el('div', 'rx-wvstatus'); status.hidden = true;
  let ifr = null;
  root.append(bar, stage, status);
  const hist = [], state = { i: -1, token: 0 };
  const cur = () => hist[state.i] || url;
  const sync = () => { back.disabled = state.i <= 0; fwd.disabled = state.i >= hist.length - 1; if (document.activeElement !== addr) addr.value = cur(); if (typeof opts.onNavigate === 'function') opts.onNavigate(cur()); };
  function normalize(v) { v = String(v || '').trim(); if (!v) return ''; if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = (/^(localhost|127\.|\[::1\])/i.test(v) ? 'http://' : 'https://') + v; return isWebUrl(v) ? v : ''; }
  function submit() { const v = normalize(addr.value); if (!v) { flash('只支持 http(s) 网址', true); return; } push(v); }
  function push(v) { hist.splice(state.i + 1); hist.push(v); state.i = hist.length - 1; load(v, true); }
  function go(delta) { const j = state.i + delta; if (j < 0 || j >= hist.length) return; state.i = j; load(hist[j], true); }
  function showBlocked(u, reason) {
    // allde-browser-20261210：宿主可以接管（网页预览面板：自动换成内置浏览器标签）
    if (typeof opts.onBlocked === 'function') { try { if (opts.onBlocked(u, reason) === true) return; } catch {} }
    status.hidden = false; status.replaceChildren();
    const m = el('div', 'rx-wvblock'); m.append(icon('shield'), el('div', '', '这个网站不允许被嵌入预览' + (reason ? '（' + reason + '）' : '') + '。可以在内置浏览器里完整打开和操作。'));
    const row = el('div', 'rx-tb'); row.append(btn('在内置浏览器中打开', 'browser', () => host.browser(u)), btn('仍然尝试嵌入', 'debug-restart', () => { status.hidden = true; mount(u); }), btn('外部浏览器', 'link-external', () => host.external(u)));
    m.append(row); status.append(m); stage.replaceChildren(); if (ifr) ifr = null; grown(opts);
  }
  function mount(u) {
    ifr = document.createElement('iframe'); ifr.className = 'rx-wvframe';
    ifr.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock allow-presentation');
    ifr.setAttribute('allow', 'autoplay; fullscreen; clipboard-read; clipboard-write; encrypted-media; picture-in-picture');
    ifr.setAttribute('allowfullscreen', ''); ifr.referrerPolicy = 'no-referrer-when-downgrade'; ifr.title = u;
    stage.replaceChildren(ifr); ifr.src = u; grown(opts);
  }
  async function load(u, check) {
    sync(); const token = ++state.token; status.hidden = true;
    stage.replaceChildren(el('div', 'rx-muted rx-wvload', '正在打开 ' + hostOf(u) + ' …'));
    let fr = null; if (check !== false) { try { fr = await host.frame(u); } catch {} }
    if (token !== state.token) return;
    if (fr && fr.frameable === false) { showBlocked(fr.finalUrl || u, fr.reason); return; }
    if (fr && fr.error) { status.hidden = false; status.replaceChildren(el('div', 'rx-muted', '连接失败：' + fr.error + '。仍然尝试加载…')); }
    mount(u);
  }
  addr.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); submit(); } if (e.key === 'Escape') { addr.value = cur(); addr.blur(); } });
  addr.addEventListener('pointerdown', (e) => e.stopPropagation());
  addr.addEventListener('focus', () => addr.select());
  push(url);
  return { el: root, navigate: (u) => { const v = normalize(u); if (v) push(v); }, url: cur, destroy: () => { state.token++; root.remove(); } };
}

// ---------- 大图查看器 ----------
let lbEl = null;
function lightbox(d, host, group) {
  group = Array.isArray(group) && group.length ? group : [d];
  let idx = Math.max(0, group.findIndex((x) => (x.path || x.src) === (d.path || d.src)));
  if (!lbEl) { lbEl = el('div', 'rx-lb'); lbEl.tabIndex = -1; document.body.append(lbEl); }
  const close = () => { lbEl.hidden = true; lbEl.replaceChildren(); };
  const show = () => {
    const it = group[idx]; let z = 1, x = 0, y = 0, fit = true, drag = null;
    lbEl.hidden = false; lbEl.replaceChildren();
    const bar = el('div', 'rx-lbbar'), stage = el('div', 'rx-lbstage'), img = new Image(); img.className = 'rx-lbimg'; img.alt = it.name || ''; img.referrerPolicy = 'no-referrer'; img.draggable = false;
    const pct = el('span', 'rx-lbpct', '适应');
    const apply = () => { img.style.transform = `translate(${x}px,${y}px) scale(${z})`; img.classList.toggle('fit', fit); pct.textContent = fit ? '适应' : Math.round(z * 100) + '%'; };
    const zoom = (k) => { fit = false; z = Math.min(16, Math.max(0.05, z * k)); apply(); };
    bar.append(el('span', 'rx-lbname', (it.name || '') + (group.length > 1 ? `  (${idx + 1}/${group.length})` : '')), el('span', 'rx-grow'));
    if (group.length > 1) bar.append(btn('', 'chevron-left', () => { idx = (idx - 1 + group.length) % group.length; show(); }, '上一张（←）'), btn('', 'chevron-right', () => { idx = (idx + 1) % group.length; show(); }, '下一张（→）'));
    bar.append(btn('', 'zoom-out', () => zoom(0.8), '缩小'), pct, btn('', 'zoom-in', () => zoom(1.25), '放大'), btn('1:1', '', () => { fit = false; z = 1; x = y = 0; apply(); }, '原始大小'), btn('适应', '', () => { fit = true; z = 1; x = y = 0; apply(); }, '适应窗口'));
    if (it.path) bar.append(btn('', 'go-to-file', () => host.open(it.path), '在编辑器中打开'), btn('', 'folder-opened', () => host.reveal(it.path), '在文件夹中显示'));
    else if (it.url) bar.append(btn('', 'link-external', () => host.external(it.url), '在外部浏览器打开'));
    bar.append(btn('', 'close', close, '关闭（Esc）'));
    stage.append(img); lbEl.append(bar, stage);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); if (fit) { fit = false; z = img.getBoundingClientRect().width / (img.naturalWidth || 1); } zoom(e.deltaY < 0 ? 1.15 : 0.87); }, { passive: false });
    img.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); if (fit) { fit = false; z = img.getBoundingClientRect().width / (img.naturalWidth || 1); apply(); } drag = { sx: e.clientX - x, sy: e.clientY - y }; img.setPointerCapture?.(e.pointerId); });
    img.addEventListener('pointermove', (e) => { if (!drag) return; x = e.clientX - drag.sx; y = e.clientY - drag.sy; apply(); });
    img.addEventListener('pointerup', () => { drag = null; });
    img.addEventListener('dblclick', () => { if (fit) { fit = false; z = 1; } else { fit = true; z = 1; x = y = 0; } apply(); });
    stage.addEventListener('click', (e) => { if (e.target === stage) close(); });
    apply();
    srcFor(it, host).then((r) => { img.src = r.url; }).catch((e) => stage.replaceChildren(el('div', 'rx-muted', String(e.message || e))));
    lbEl.focus({ preventScroll: true });
  };
  lbEl.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'ArrowLeft' && group.length > 1) { idx = (idx - 1 + group.length) % group.length; show(); } else if (e.key === 'ArrowRight' && group.length > 1) { idx = (idx + 1) % group.length; show(); } };
  lbEl.onpointerdown = (e) => e.stopPropagation();
  show();
}

// ---------- 代码高亮 ----------
function tokenize(text, lang) {
  const fam = LANG_ALIAS[String(lang || '').toLowerCase()] || '';
  if (!fam || text.length > 400000) return null;
  if (fam === 'xml') return tokXml(text);
  if (fam === 'diff') return text.split('\n').map((l, i, a) => [[/^\+(?!\+\+)/.test(l) ? 'a' : /^-(?!--)/.test(l) ? 'd' : /^@@/.test(l) ? 'h' : '', l + (i < a.length - 1 ? '\n' : '')]]).flat();
  if (fam === 'md') return [['', text]];
  const kw = KW_SET[fam === 'yaml' ? 'yaml' : fam] || KW_SET.js;
  const lineC = fam === 'py' || fam === 'sh' || fam === 'yaml' ? '#' : fam === 'sql' ? '--' : fam === 'css' || fam === 'json' ? null : '//';
  const block = fam === 'js' || fam === 'css' || fam === 'sql';
  const out = [], rest = text.startsWith.bind(text); let i = 0, plain = '';
  const flush = () => { if (plain) { out.push(['', plain]); plain = ''; } };
  while (i < text.length) {
    const c = text[i];
    if (lineC && rest(lineC, i) && !(fam === 'sh' && i > 0 && /[\w$]/.test(text[i - 1]))) { flush(); let j = text.indexOf('\n', i); if (j < 0) j = text.length; out.push(['c', text.slice(i, j)]); i = j; continue; }
    if (block && rest('/*', i)) { flush(); let j = text.indexOf('*/', i + 2); j = j < 0 ? text.length : j + 2; out.push(['c', text.slice(i, j)]); i = j; continue; }
    if (fam === 'py' && (rest('"""', i) || rest("'''", i))) { flush(); const q = text.substr(i, 3); let j = text.indexOf(q, i + 3); j = j < 0 ? text.length : j + 3; out.push(['s', text.slice(i, j)]); i = j; continue; }
    if (c === '"' || c === "'" || (c === '`' && fam === 'js')) { flush(); let j = i + 1; while (j < text.length && text[j] !== c && !(text[j] === '\n' && c !== '`')) { if (text[j] === '\\') j++; j++; } j = Math.min(text.length, j + 1); const s = text.slice(i, j); out.push([fam === 'json' && /^\s*:/.test(text.slice(j, j + 3)) ? 'p' : 's', s]); i = j; continue; }
    if (/[0-9]/.test(c) && !/[\w$]/.test(text[i - 1] || '')) { flush(); const m = text.slice(i).match(/^(0x[0-9a-f_]+|\d[\d_]*(\.\d+)?(e[+-]?\d+)?[a-z]*)/i); out.push(['n', m[0]]); i += m[0].length; continue; }
    if (/[A-Za-z_$@]/.test(c)) { const m = text.slice(i).match(/^[A-Za-z_$@][\w$-]*/); let w = m[0]; if (fam !== 'css' && fam !== 'sh') w = w.replace(/-.*$/, ''); flush(); const lw = fam === 'sql' ? w.toLowerCase() : w; if (kw.has(lw)) out.push(['k', w]); else if (text[i + w.length] === '(' ) out.push(['f', w]); else if (fam === 'yaml' && /^\s*:/.test(text.slice(i + w.length, i + w.length + 2)) && /(^|\n)\s*(- )?$/.test(text.slice(Math.max(0, i - 40), i))) out.push(['p', w]); else if (/^[A-Z][A-Za-z0-9_]*$/.test(w) && fam !== 'sql') out.push(['t', w]); else out.push(['', w]); i += w.length; continue; }
    plain += c; i++;
  }
  flush(); return out;
}
function tokXml(text) {
  const out = []; const re = /(<!--[\s\S]*?-->)|(<\/?[\w:.-]+)|(\s[\w:.-]+)(?==)|("[^"]*"|'[^']*')|(\/?>)/g; let last = 0, inTag = false;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(['', text.slice(last, m.index)]);
    if (m[1]) out.push(['c', m[1]]); else if (m[2]) { out.push(['t', m[2]]); inTag = true; } else if (m[3] && inTag) out.push(['p', m[3]]); else if (m[4] && inTag) out.push(['s', m[4]]); else if (m[5]) { out.push(['t', m[5]]); inTag = false; } else out.push(['', m[0]]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(['', text.slice(last)]);
  return out;
}
function highlight(text, lang, into) {
  const toks = tokenize(text, lang); const box = into || document.createDocumentFragment();
  if (!toks) { box.append(document.createTextNode(text)); return box; }
  for (const [k, v] of toks) box.append(k ? el('span', 'rx-t' + k, v) : document.createTextNode(v));
  return box;
}
function codeView(text, lang, opts = {}) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n'); if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  const cap = opts.open ? 3000 : (opts.codeLines || 24);
  const wrap = el('div', 'rx-code rx-noz');
  const draw = (n) => {
    const shown = lines.slice(0, n), gut = el('div', 'rx-gut'), pre = el('pre', 'rx-pre'), code = el('code');
    gut.textContent = shown.map((_, i) => i + 1).join('\n'); highlight(shown.join('\n'), lang, code); pre.append(code);
    const row = el('div', 'rx-coderow'); row.append(gut, pre); wrap.replaceChildren(row);
    if (lines.length > n) { const m = btn('展开其余 ' + (lines.length - n) + ' 行', 'chevron-down', () => { draw(Math.min(lines.length, 5000)); grown(opts); }); wrap.append(m); }
  };
  draw(cap); return wrap;
}

// ---------- JSON 树 ----------
function jsonView(text, opts = {}) {
  let v; const raw = String(text);
  try { v = JSON.parse(raw); } catch {
    const ls = raw.split(/\r?\n/).filter((l) => l.trim()); // JSON Lines
    try { if (ls.length > 1) v = ls.slice(0, 2000).map((l) => JSON.parse(l)); else throw 0; } catch { return codeView(raw, 'json', opts); }
  }
  const box = el('div', 'rx-json rx-noz');
  const tb = el('div', 'rx-tb');
  tb.append(btn('全部展开', 'expand-all', () => { for (const d of box.querySelectorAll('details')) d.open = true; grown(opts); }), btn('全部折叠', 'collapse-all', () => { for (const d of box.querySelectorAll('details')) d.open = false; box.querySelector('details') && (box.querySelector('details').open = true); grown(opts); }), btn('复制', 'copy', () => { try { navigator.clipboard.writeText(JSON.stringify(v, null, 2)); flash('已复制'); } catch {} }));
  box.append(tb, jsonNode(v, '', 0, opts)); return box;
}
function jsonLeaf(v) {
  if (v === null) return el('span', 'rx-tk', 'null');
  if (typeof v === 'string') { const s = el('span', 'rx-ts', JSON.stringify(v.length > 2000 ? v.slice(0, 2000) + '…' : v)); return s; }
  if (typeof v === 'number') return el('span', 'rx-tn', String(v));
  if (typeof v === 'boolean') return el('span', 'rx-tk', String(v));
  return el('span', '', String(v));
}
function jsonNode(v, key, depth, opts) {
  const keyEl = key !== '' ? el('span', 'rx-tp', key + ': ') : null;
  if (v === null || typeof v !== 'object') { const r = el('div', 'rx-jrow'); if (keyEl) r.append(keyEl); r.append(jsonLeaf(v)); return r; }
  const arr = Array.isArray(v), ents = arr ? v.map((x, i) => [String(i), x]) : Object.entries(v);
  const d = document.createElement('details'); d.className = 'rx-jnode'; d.open = depth < (opts.jsonDepth ?? 1);
  const sm = document.createElement('summary'); if (keyEl) sm.append(keyEl);
  sm.append(el('span', 'rx-jbr', arr ? '[' : '{'), el('span', 'rx-jcnt', arr ? ents.length + ' 项' : ents.length + ' 个字段'), el('span', 'rx-jbr', arr ? ']' : '}'));
  d.append(sm);
  let filled = false;
  const fill = () => { if (filled) return; filled = true; const kids = el('div', 'rx-jkids'); const cap = 500; for (const [k, x] of ents.slice(0, cap)) kids.append(jsonNode(x, k, depth + 1, opts)); if (ents.length > cap) kids.append(el('div', 'rx-muted', '…另外 ' + (ents.length - cap) + ' 项')); d.append(kids); };
  if (d.open) fill();
  d.addEventListener('toggle', () => { if (d.open) fill(); grown(opts); });
  return d;
}

// ---------- CSV ----------
function csvParse(text, sep) { const rows = []; let row = [], f = '', q = false; for (let i = 0; i < text.length; i++) { const c = text[i]; if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; if (rows.length > 2000) break; } else f += c; } if (f || row.length) { row.push(f); rows.push(row); } return rows; }
function csvView(text, sep, opts = {}) {
  const rows = csvParse(String(text), sep); const cap = opts.open ? 500 : 12; const wrap = el('div', 'rx-tablewrap rx-noz'); const t = el('table', 'rx-table');
  rows.slice(0, cap).forEach((r, ri) => { const tr = el('tr'); for (const c of r.slice(0, 40)) tr.append(el(ri ? 'td' : 'th', '', c)); t.append(tr); });
  wrap.append(t); if (rows.length > cap) wrap.append(el('div', 'rx-muted', '共 ' + rows.length + ' 行，显示前 ' + cap + ' 行')); return wrap;
}

// ---------- Markdown ----------
function inlineMd(s, into, ctx) {
  const re = /(`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|~~[^~]+~~|!\[[^\]]*\]\([^)\s]+\)|\[[^\]]+\]\([^)\s]+\)|https?:\/\/[^\s<>()（）]+)/g; let last = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > last) into.append(document.createTextNode(s.slice(last, m.index)));
    const t = m[0];
    if (t[0] === '`') into.append(el('code', 'rx-ic', t.slice(1, -1)));
    else if (t.startsWith('**') || t.startsWith('__')) into.append(el('b', '', t.slice(2, -2)));
    else if (t.startsWith('~~')) into.append(el('s', '', t.slice(2, -2)));
    else if (t[0] === '*') into.append(el('i', '', t.slice(1, -1)));
    else if (t[0] === '!' && ctx?.inlineImages === false) into.append(document.createTextNode(t));
    else if (t[0] === '!') { const mm = t.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/); let src = mm[2]; if (!/^(https?:|data:|file:|[a-zA-Z]:[\\/]|\/)/i.test(src) && ctx && ctx.dir) src = ctx.dir + (ctx.dir.includes('\\') ? '\\' : '/') + src.replace(/^\.[\\/]/, '').replace(/\//g, ctx.dir.includes('\\') ? '\\' : '/'); const d = detect({ src, name: mm[1] }); if (d && ctx && ctx.host && d.kind === 'image') into.append(renderImage(d, ctx.host, { compact: true, onResize: ctx.onResize })); else into.append(document.createTextNode(t)); }
    else { const mm = t.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/); const href = mm ? mm[2] : t, label = mm ? mm[1] : t; const a = el('a', 'rx-link', label); a.href = '#'; a.title = href; a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (!ctx || !ctx.host) return; if (isWebUrl(href)) ctx.host.panel(href); else if (isAbsLocal(href)) ctx.host.preview(href); }); into.append(a); }
    last = m.index + m[0].length;
  }
  if (last < s.length) into.append(document.createTextNode(s.slice(last)));
  return into;
}
function markdown(text, ctx = {}) {
  const lines = String(text).replace(/\r/g, '').split('\n'), box = el('div', 'rx-md'); let i = 0;
  while (i < lines.length) {
    const l = lines[i]; let m;
    if ((m = l.match(/^\s*(```|~~~)\s*([\w+#.-]*)/))) { const fence = m[1], lang = m[2]; const buf = []; i++; while (i < lines.length && !lines[i].trim().startsWith(fence)) buf.push(lines[i++]); i++; const c = codeView(buf.join('\n'), lang, { codeLines: 40, onResize: ctx.onResize }); if (lang) c.prepend(el('div', 'rx-lang', lang)); box.append(c); continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1] || '')) { const rows = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) { rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())); i++; } rows.splice(1, 1); const t = el('table', 'rx-table'); rows.forEach((r, ri) => { const tr = el('tr'); for (const c of r) tr.append(inlineMd(c, el(ri ? 'td' : 'th'), ctx)); t.append(tr); }); const w = el('div', 'rx-tablewrap'); w.append(t); box.append(w); continue; }
    if ((m = l.match(/^(#{1,6})\s+(.*)$/))) box.append(inlineMd(m[2], el('div', 'rx-h rx-h' + m[1].length), ctx));
    else if (/^\s*(---+|\*\*\*+|___+)\s*$/.test(l)) box.append(el('hr', 'rx-hr'));
    else if ((m = l.match(/^\s*[-*+]\s+\[( |x|X)\]\s+(.*)$/))) { const r = el('div', 'rx-li'); r.append(icon(m[1] !== ' ' ? 'pass-filled' : 'circle-large-outline'), inlineMd(m[2], el('span'), ctx)); box.append(r); }
    else if ((m = l.match(/^(\s*)([-*+•]|\d+[.)])\s+(.*)$/))) { const r = el('div', 'rx-li'); r.style.paddingLeft = (Math.min(m[1].length, 12) * 6 + 4) + 'px'; r.append(el('span', 'rx-bul', /\d/.test(m[2]) ? m[2] : '•'), inlineMd(m[3], el('span'), ctx)); box.append(r); }
    else if ((m = l.match(/^>\s?(.*)$/))) box.append(inlineMd(m[1], el('div', 'rx-quote'), ctx));
    else if (l.trim()) box.append(inlineMd(l, el('p', 'rx-p'), ctx));
    i++;
  }
  return box;
}

// ---------- 入口 ----------
function render(ref, host, opts = {}) {
  const d = ref && ref.kind && (ref.path || ref.url || ref.data || ref.inline) ? ref : detect(ref); if (!d) return null;
  try {
    switch (d.kind) {
      case 'image': return renderImage(d, host, opts);
      case 'video': case 'audio': return renderMedia(d, host, opts);
      case 'pdf': return renderPdf(d, host, opts);
      case 'markdown': case 'json': case 'csv': case 'code': case 'text': return renderTextual(d, host, opts);
      case 'html': return renderHtml(d, host, opts);
      case 'web': return renderWeb(d, host, opts);
      default: return renderFile(d, host, opts);
    }
  } catch (e) { console.warn('[AllDeRich]', e); return null; }
}
// 一段文字里能预览的东西 → 一组卡片；没有则返回 null
function previews(text, host, opts = {}) {
  const explicit = new Set((opts.items || []).filter(Boolean));
  const items = (opts.items || []).concat(scan(text, opts)).filter(Boolean);
  const uniq = []; const seen = new Set(); let webs = 0; for (const d of items) { const k = (d.path || d.src || d.url || '').toLowerCase(); if (!k || seen.has(k) || (!explicit.has(d) && opts.skip && opts.skip.has(k))) continue; if (d.kind === 'web' && ++webs > (opts.webMax ?? 8)) continue; seen.add(k); uniq.push(d); }
  if (!uniq.length) return null;
  const box = el('div', 'rx-list');
  const group = uniq.filter((d) => d.kind === 'image');
  for (const d of uniq.slice(0, opts.max || 8)) { const n = render(d, host, { ...opts, group, auto: !explicit.has(d) }); if (n) box.append(n); }
  return box.childNodes.length ? box : null;
}
// 网页预览面板（编辑区里的独立页面）
function bootPanel() {
  const root = document.getElementById('rx-root'); if (!root) return;
  const vs = acquireVsCodeApi(); const host = makeHost(vs, 'action', 'result', 'rxp_');
  const st = vs.getState() || {};
  const start = st.url || root.dataset.url || 'about:blank';
  const v = webView(start, host, { full: true, onNavigate: (u) => { vs.setState({ url: u }); vs.postMessage({ type: 'navigated', url: u }); }, onBlocked: (u) => { vs.postMessage({ type: 'blocked', url: u }); return false; } });
  root.append(v.el);
  window.addEventListener('message', (ev) => { const m = ev.data; if (m && m.type === 'navigate' && typeof m.url === 'string') v.navigate(m.url); });
}

window.AllDeRich = {
  version: 'allde-media-20261210', detect, scan, render, previews, lightbox, webView, highlight, codeView, jsonView, markdown, fav,
  actionHost: (vs, prefix) => makeHost(vs, 'action', 'result', prefix || 'rxa_'),
  canvasHost: (vs, prefix) => makeHost(vs, 'canvas', 'canvasResult', prefix || 'rxc_'),
  wrapHost, kindOfName: (n) => KIND_BY_EXT[extOf(n)] || 'file', AUTO_KINDS
};
if (document.getElementById('rx-root')) bootPanel();
})();

// OpenCode maintained module (not a recovered original module).
// hark-file-preview: 文件左键预览。Chat（附件、回复里的文件链接）和团队协作里点文件时，
// 不再直接开编辑器标签页，而是在窗口正中弹出预览层：外圈阴影、背后画面模糊、点空白处或 Esc 关闭。
// 中键保留原来的打开方式（在编辑器里打开）。命令：opencode.previewFile(uri | 绝对路径)。
// HTML/SVG/图片/音视频/PDF 用内置 webview 显示（HTML 可运行脚本，相对路径资源从文件所在目录加载）；
// Markdown 渲染成富文本；PDF 用内置 pdf.js 逐页渲染；其它文本按原文显示；二进制文件提示用中键打开。
// 界面里的入口直接调 ocPreviewFile(uri)（启动时由工作台贡献拿到实例化服务）；扩展/命令面板走命令。
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IFileService } from "./module-0269.mjs";
import { IWebviewService } from "./module-1043.mjs";
import { asWebviewUri } from "./module-1888.mjs";
import { URI } from "./module-0032.mjs";
import { FileAccess } from "./module-0033.mjs";
import { mainWindow } from "./module-0002.mjs";
import { getActiveWindow } from "./module-0075.mjs";
import { renderMarkdown } from "./module-0468.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { INotificationService } from "./module-0336.mjs";
import { WorkbenchPhase, registerWorkbenchContribution2 } from "./module-0872.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";

var OC_FP_ID = "opencode.previewFile";
var OC_FP_TEXT_LIMIT = 100 * 1024 * 1024; // 预览读取上限 100MB（原 2MB）
var OC_FP_IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif|apng)$/i;
var OC_FP_VIDEO = /\.(mp4|webm|ogv|mov|m4v)$/i;
var OC_FP_AUDIO = /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus)$/i;
var OC_FP_HTML = /\.(html?|xhtml|svg)$/i;
var OC_FP_PDF = /\.pdf$/i;
var OC_FP_MD = /\.(md|markdown|mdx)$/i;
var ocFpCurrent = null;

function ocFpToUri(arg) {
  if (!arg) return void 0;
  if (URI.isUri(arg)) return arg;
  if (typeof arg === "string") {
    if (/^[a-z][a-z0-9+.-]+:\/\//i.test(arg) && !/^[a-zA-Z]:[\\/]/.test(arg)) { try { return URI.parse(arg); } catch { return void 0; } }
    return URI.file(arg);
  }
  if (arg.uri) return ocFpToUri(arg.uri);
  if (arg.scheme && arg.path !== void 0) { try { return URI.revive(arg); } catch { return void 0; } }
  return void 0;
}

// 能预览的：本地/远程文件（不是文件夹、不是终端/笔记本单元格/浏览器标签等特殊资源）
function ocCanPreviewFile(uri) {
  uri = ocFpToUri(uri);
  if (!uri) return false;
  if (!["file", "vscode-remote", "vscode-userdata"].includes(uri.scheme)) return false;
  if (!uri.path || uri.path.endsWith("/")) return false;
  return true;
}

function ocFpBase(uri) { const p = uri.path; return decodeURIComponent(p.slice(p.lastIndexOf("/") + 1)) || p; }
function ocFpDir(uri) { const p = uri.path; return uri.with({ path: p.slice(0, p.lastIndexOf("/") + 1) || "/", query: "", fragment: "" }); }
function ocFpPdfjsDir() { return URI.joinPath(FileAccess.asFileUri(""), "..", "extensions", "opencode", "media", "pdfjs"); }
function ocFpEsc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

// 预览层 z-index 2540：低于通知(2545)、快速选择(2550)、对话框(2575)、右键菜单(2600)，不会挡住确认弹窗
function ocFpEnsureStyle(doc) {
  if (doc.getElementById("oc-fp-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-fp-style";
  st.textContent = `
.oc-fp-backdrop{position:fixed;inset:0;z-index:2540;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:oc-fp-in .14s ease-out}
.oc-fp-panel{position:relative;display:flex;flex-direction:column;width:min(1100px,86vw);height:min(820px,84vh);border-radius:10px;overflow:hidden;background:var(--vscode-editor-background,#1e1e1e);border:1px solid var(--vscode-widget-border,rgba(128,128,128,.3));box-shadow:0 18px 60px rgba(0,0,0,.55),0 2px 10px rgba(0,0,0,.35)}
.oc-fp-panel.oc-fp-media{width:auto;height:auto;max-width:90vw;max-height:88vh;min-width:240px}
.oc-fp-panel.oc-fp-fit{width:auto;height:auto;min-width:420px;max-width:min(1100px,86vw);max-height:84vh}
.oc-fp-panel.oc-fp-fit .oc-fp-body{overflow:auto}
.oc-fp-panel.oc-fp-audio{width:min(460px,86vw);height:auto}
.oc-fp-body audio{display:block;width:100%}
.oc-fp-panel.oc-fp-wvmedia{width:auto;height:auto;max-width:90vw;max-height:88vh}
.oc-fp-panel.oc-fp-wvmedia .oc-fp-body,.oc-fp-panel.oc-fp-audio .oc-fp-body{flex:none;overflow:hidden}
.oc-fp-head{flex:none;display:flex;align-items:center;gap:8px;height:34px;padding:0 6px 0 12px;font-size:12px;color:var(--vscode-foreground);background:var(--vscode-editorGroupHeader-tabsBackground,var(--vscode-sideBar-background,#252526));border-bottom:1px solid var(--vscode-widget-border,rgba(128,128,128,.22))}
.oc-fp-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.oc-fp-hint{flex:none;color:var(--vscode-descriptionForeground);font-size:11px}
.oc-fp-close{flex:none;width:26px;height:26px;border:0;border-radius:5px;background:transparent;color:var(--vscode-foreground);cursor:pointer;font-size:16px;line-height:26px;padding:0}
.oc-fp-close:hover{background:var(--vscode-toolbar-hoverBackground,rgba(90,93,94,.31))}
.oc-fp-body{position:relative;flex:1 1 auto;min-height:0;overflow:auto}
.oc-fp-body iframe,.oc-fp-body webview{width:100%;height:100%;border:0;display:block}
.oc-fp-panel.oc-fp-media .oc-fp-body{display:flex;align-items:center;justify-content:center;overflow:hidden}
.oc-fp-body img.oc-fp-img{display:block;max-width:90vw;max-height:calc(88vh - 34px);object-fit:contain}
.oc-fp-text{margin:0;padding:12px 16px;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:var(--vscode-editor-font-size,13px);line-height:1.5;white-space:pre;tab-size:4;color:var(--vscode-editor-foreground)}
.oc-fp-md{padding:16px 28px;font-size:14px;line-height:1.6;color:var(--vscode-foreground)}
.oc-fp-md pre{padding:8px 12px;border-radius:6px;background:var(--vscode-textCodeBlock-background,rgba(128,128,128,.12));overflow:auto}
.oc-fp-md code{font-family:var(--vscode-editor-font-family,Consolas,monospace)}
.oc-fp-md img{max-width:100%}
.oc-fp-msg{padding:28px;text-align:center;color:var(--vscode-descriptionForeground);font-size:13px}
@keyframes oc-fp-in{from{opacity:0}to{opacity:1}}
.monaco-reduce-motion .oc-fp-backdrop{animation:none}`;
  doc.head.append(st);
}

function ocFpClose() {
  const cur = ocFpCurrent;
  ocFpCurrent = null;
  if (!cur) return;
  try { cur.disposeMsg?.dispose(); } catch {}
  try { cur.webview?.dispose(); } catch {}
  for (const u of cur.urls || []) { try { URL.revokeObjectURL(u); } catch {} }
  try { cur.win.removeEventListener("keydown", cur.onKey, true); } catch {}
  cur.root.remove();
}

function ocFpWebviewHtml(uri, kind) {
  const src = asWebviewUri(uri).toString(true);
  const base = `<style>html,body{margin:0;height:100%;background:var(--vscode-editor-background);color:var(--vscode-foreground)}body{display:flex;align-items:center;justify-content:center}</style>`;
  if (kind === "image") return `<!doctype html><html><head>${base}</head><body><img src="${ocFpEsc(src)}" style="max-width:100%;max-height:100%;object-fit:contain"></body></html>`;
  const report = `<script>const vs=acquireVsCodeApi(),m=document.getElementById("m");m.addEventListener("loadedmetadata",()=>vs.postMessage({type:"oc-fp-size",w:m.videoWidth||0,h:m.videoHeight||0}));m.addEventListener("error",()=>vs.postMessage({type:"oc-fp-error"}));</script>`;
  if (kind === "video") return `<!doctype html><html><head>${base}<style>body{background:#000}</style></head><body><video id="m" src="${ocFpEsc(src)}" controls autoplay style="display:block;width:100%;height:100%;object-fit:contain"></video>${report}</body></html>`;
  if (kind === "audio") return `<!doctype html><html><head>${base}<style>body{padding:0 14px}</style></head><body><audio id="m" src="${ocFpEsc(src)}" controls autoplay style="width:100%"></audio>${report}</body></html>`;
  if (kind === "pdf") {
    const lib = asWebviewUri(URI.joinPath(ocFpPdfjsDir(), "pdf.lib.txt")).toString(true);
    const worker = asWebviewUri(URI.joinPath(ocFpPdfjsDir(), "pdf.worker.txt")).toString(true);
    return `<!doctype html><html><head><style>html,body{margin:0;background:#525659;color:#ddd;font:13px system-ui,sans-serif}#pages{display:flex;flex-direction:column;align-items:center;gap:10px;padding:12px 0}canvas{background:#fff;box-shadow:0 2px 8px rgba(0,0,0,.4)}#msg{padding:24px;text-align:center}</style></head><body><div id="msg">正在加载 PDF…</div><div id="pages"></div><script type="module">
const msg=document.getElementById("msg"),pages=document.getElementById("pages");
try{
  const blobOf=async(u)=>URL.createObjectURL(new Blob([await (await fetch(u)).text()],{type:"text/javascript"}));
  const pdfjs=await import(await blobOf(${JSON.stringify(lib)}));
  pdfjs.GlobalWorkerOptions.workerSrc=await blobOf(${JSON.stringify(worker)});
  const data=new Uint8Array(await (await fetch(${JSON.stringify(src)})).arrayBuffer());
  const doc=await pdfjs.getDocument({data}).promise;
  msg.remove();
  const dpr=window.devicePixelRatio||1;
  for(let i=1;i<=doc.numPages;i++){
    const page=await doc.getPage(i);const w1=page.getViewport({scale:1}).width;
    const css=Math.min(window.innerWidth-32,1000)/w1;const vp=page.getViewport({scale:css*dpr});
    const c=document.createElement("canvas");c.width=Math.floor(vp.width);c.height=Math.floor(vp.height);c.style.width=Math.floor(vp.width/dpr)+"px";c.style.height=Math.floor(vp.height/dpr)+"px";
    pages.append(c);await page.render({canvasContext:c.getContext("2d"),viewport:vp}).promise;
  }
}catch(e){msg.textContent="PDF 显示失败："+(e&&e.message||e)+"。中键点文件可在编辑器中打开。";}
</script></body></html>`;
  }
  return "";
}

function ocFpMountWebview(webviewService, body, uri, html, title, win) {
  const dir = ocFpDir(uri);
  const webview = webviewService.createWebviewElement({
    title,
    providedViewType: "opencode.filePreview",
    options: { enableFindWidget: false, tryRestoreScrollPosition: false, retainContextWhenHidden: false },
    contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [dir, ocFpPdfjsDir()] },
    extension: void 0
  });
  webview.mountTo(body, win);
  webview.setHtml(html);
  return webview;
}

var OC_FP_BINARY = /\.(zip|7z|rar|gz|tgz|bz2|xz|tar|zst|exe|dll|bin|iso|img|dmg|msi|msix|appx|class|jar|war|so|dylib|o|obj|lib|a|pdb|node|wasm|woff2?|ttf|otf|eot|docx?|xlsx?|pptx?|odt|ods|odp|psd|ai|sketch|fig|blend|fbx|glb|gltf|unitypackage|sqlite|db|mdb|pak|dat)$/i;

function ocFpIsBinary(bytes) {
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

// 先判断能不能预览、用哪种方式，再建预览层；真的预览不了就只弹 OpenCode 提示
async function ocShowFilePreview(accessor, arg) {
  const uri = ocFpToUri(arg);
  if (!uri) return false;
  const fileService = accessor.get(IFileService);
  const webviewService = accessor.get(IWebviewService);
  const notificationService = accessor.get(INotificationService);
  const name = ocFpBase(uri);
  const p = uri.path;
  const cantPreview = (why) => { try { notificationService.info(`「${name}」${why || "无法预览"}。中键点文件可在编辑器中打开。`); } catch {} return true; };
  let kind, data = null, stat = null;
  try {
    if (OC_FP_IMAGE.test(p) && uri.scheme === "file") kind = "image";
    else if (OC_FP_HTML.test(p)) kind = "html";
    else if (OC_FP_VIDEO.test(p)) kind = "video";
    else if (OC_FP_AUDIO.test(p)) kind = "audio";
    else if (OC_FP_PDF.test(p)) kind = "pdf";
    else if (OC_FP_IMAGE.test(p)) kind = "image-webview";
    else if (OC_FP_BINARY.test(p)) return cantPreview("不是能预览的文件类型");
    else {
      stat = await fileService.stat(uri);
      if (stat.isDirectory) return false;
      data = await fileService.readFile(uri, { length: OC_FP_TEXT_LIMIT });
      if (ocFpIsBinary(data.value.buffer)) return cantPreview("不是文本文件，无法预览");
      kind = OC_FP_MD.test(p) ? "md" : "text";
    }
  } catch (err) {
    return cantPreview("打不开（" + (err?.message || String(err)) + "）");
  }
  ocFpClose();
  const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
  const doc = win.document;
  ocFpEnsureStyle(doc);
  const root = doc.createElement("div");
  root.className = "oc-fp-backdrop";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", name);
  const panel = doc.createElement("div");
  panel.className = "oc-fp-panel";
  const head = doc.createElement("div");
  head.className = "oc-fp-head";
  const nm = doc.createElement("span");
  nm.className = "oc-fp-name";
  nm.textContent = name;
  nm.title = uri.scheme === "file" ? uri.fsPath : uri.toString(true);
  const hint = doc.createElement("span");
  hint.className = "oc-fp-hint";
  hint.textContent = "中键文件可在编辑器中打开";
  const close = doc.createElement("button");
  close.className = "oc-fp-close";
  close.type = "button";
  close.textContent = "\u2715";
  close.title = "关闭 (Esc)";
  close.setAttribute("aria-label", "关闭预览");
  head.append(nm, hint, close);
  const body = doc.createElement("div");
  body.className = "oc-fp-body";
  panel.append(head, body);
  root.append(panel);
  const cur = { root, win, webview: null, onKey: null, urls: [] };
  cur.onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ocFpClose(); } };
  win.addEventListener("keydown", cur.onKey, true);
  let downOnBackdrop = false;
  root.addEventListener("mousedown", (e) => { downOnBackdrop = e.target === root; });
  root.addEventListener("click", (e) => { if (e.target === root && downOnBackdrop) ocFpClose(); });
  close.addEventListener("click", () => ocFpClose());
  // 放进 .monaco-workbench 里，主题颜色变量才生效（标题文字等）
  (doc.querySelector(".monaco-workbench") || doc.body).append(root);
  ocFpCurrent = cur;
  close.focus();
  const msg = (text) => { body.replaceChildren(); const m = doc.createElement("div"); m.className = "oc-fp-msg"; m.textContent = text; body.append(m); };
  const blobOf = async (mime) => { const d = await fileService.readFile(uri); const u = URL.createObjectURL(new Blob([d.value.buffer], { type: mime })); cur.urls.push(u); return u; };
  const ext = p.slice(p.lastIndexOf(".") + 1).toLowerCase();
  try {
    if (kind === "image") {
      panel.classList.add("oc-fp-media");
      const mime = ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : ext === "svg" ? "image/svg+xml" : "image/" + ext;
      const src = await blobOf(mime);
      if (ocFpCurrent !== cur) return true;
      const img = doc.createElement("img");
      img.className = "oc-fp-img";
      img.alt = name;
      img.onerror = () => { panel.classList.remove("oc-fp-media"); body.replaceChildren(); cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, "image"), name, win); };
      img.src = src;
      body.append(img);
      return true;
    }
    if (kind === "video" || kind === "audio") {
      // 工作台的内容安全策略不允许直接播 blob 音视频，所以放进 webview；webview 读到视频尺寸后回传，预览框按视频实际大小调整
      const isVideo = kind === "video";
      panel.classList.add(isVideo ? "oc-fp-wvmedia" : "oc-fp-audio");
      if (isVideo) { body.style.width = "640px"; body.style.height = "360px"; } else { body.style.height = "64px"; }
      cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, kind), name, win);
      try {
        cur.disposeMsg = cur.webview.onMessage((e) => {
          const m = e && (e.message ?? e);
          if (!m || ocFpCurrent !== cur) return;
          if (m.type === "oc-fp-size" && isVideo && m.w > 0 && m.h > 0) {
            const maxW = win.innerWidth * 0.9 - 2, maxH = win.innerHeight * 0.88 - 36;
            const k = Math.min(1, maxW / m.w, maxH / m.h);
            body.style.width = Math.round(m.w * k) + "px";
            body.style.height = Math.round(m.h * k) + "px";
          } else if (m.type === "oc-fp-error") {
            ocFpClose();
            try { notificationService.info(`「${name}」的${isVideo ? "视频编码" : "音频格式"}这里放不了。中键点文件可在编辑器中打开。`); } catch {}
          }
        });
      } catch {}
      return true;
    }
    if (kind === "html") {
      const d = await fileService.readFile(uri);
      if (ocFpCurrent !== cur) return true;
      let html = d.value.toString();
      const baseHref = asWebviewUri(ocFpDir(uri)).toString(true);
      const baseTag = `<base href="${ocFpEsc(baseHref.endsWith("/") ? baseHref : baseHref + "/")}">`;
      if (/\.svg$/i.test(p)) html = `<!doctype html><html><head>${baseTag}<style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center}svg{max-width:100%;max-height:100%}</style></head><body>${html}</body></html>`;
      else if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + baseTag);
      else html = baseTag + html;
      cur.webview = ocFpMountWebview(webviewService, body, uri, html, name, win);
      return true;
    }
    if (kind === "pdf" || kind === "image-webview") {
      cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, kind === "pdf" ? "pdf" : "image"), name, win);
      return true;
    }
    // text / markdown: 面板按内容大小来，最大不超过屏幕
    panel.classList.add("oc-fp-fit");
    const text = data.value.toString();
    const truncated = stat && stat.size > OC_FP_TEXT_LIMIT;
    if (!text.length) { msg("（空文件）"); return true; }
    if (kind === "md") {
      try {
        const r = renderMarkdown({ value: text, isTrusted: false, supportHtml: false, supportThemeIcons: false });
        const wrap = doc.createElement("div");
        wrap.className = "oc-fp-md";
        wrap.append(r.element);
        body.append(wrap);
        if (truncated) { const t = doc.createElement("div"); t.className = "oc-fp-msg"; t.textContent = "文件较大，只显示了前 2 MB。"; body.append(t); }
        return true;
      } catch {}
    }
    const pre = doc.createElement("pre");
    pre.className = "oc-fp-text";
    pre.textContent = truncated ? text + "\n\n…（文件较大，只显示了前 2 MB）" : text;
    body.append(pre);
    return true;
  } catch (err) {
    if (ocFpCurrent === cur) msg("打不开这个文件：" + (err?.message || String(err)));
    return true;
  }
}

CommandsRegistry.registerCommand(OC_FP_ID, (accessor, arg) => ocShowFilePreview(accessor, arg));
CommandsRegistry.registerCommand("opencode.closeFilePreview", () => ocFpClose());

// 界面入口（Chat 附件、文件链接、引用列表、改动文件列表、产物卡片）直接调用，不必各自注入命令服务
var ocFpInsta = null;
var OcFilePreviewContribution = class {
  static { this.ID = "workbench.contrib.opencodeFilePreview"; }
  constructor(instantiationService) { ocFpInsta = instantiationService; }
};
OcFilePreviewContribution = __decorateClass([__decorateParam(0, IInstantiationService)], OcFilePreviewContribution);
registerWorkbenchContribution2(OcFilePreviewContribution.ID, OcFilePreviewContribution, WorkbenchPhase.BlockRestore);

// 打开预览；没拿到服务时返回 false，调用方退回原来的打开方式
function ocPreviewFile(arg) {
  const uri = ocFpToUri(arg);
  if (!ocFpInsta || !uri) return false;
  ocFpInsta.invokeFunction((accessor) => ocShowFilePreview(accessor, uri)).catch?.(() => {});
  return true;
}

// 列表/卡片的「打开」：鼠标左键（无修饰键）或键盘回车/空格算预览；中键、Ctrl/Alt/Shift 点击不算
function ocFpIsPlainOpen(ev) {
  if (!ev) return true;
  if (typeof ev.button === "number") return ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey;
  return true;
}

export { OC_FP_ID, ocCanPreviewFile, ocShowFilePreview, ocFpToUri, ocPreviewFile, ocFpIsPlainOpen };

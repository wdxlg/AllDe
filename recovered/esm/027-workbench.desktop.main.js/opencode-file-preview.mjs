// OpenCode maintained module (not a recovered original module).
// hark-file-preview: 文件左键预览。Chat（附件、回复里的文件链接）和团队协作里点文件时，
// 不再直接开编辑器标签页，而是在窗口正中弹出预览层：外圈阴影、背后画面模糊、点空白处或 Esc 关闭。
// 中键保留原来的打开方式（在编辑器里打开）。命令：opencode.previewFile(uri | 绝对路径)。
// HTML/SVG/图片/音视频/PDF 用内置 webview 显示（HTML 可运行脚本，相对路径资源从文件所在目录加载）；
// Markdown 渲染成富文本；其它文本按原文显示；二进制文件提示用中键打开。
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IFileService } from "./module-0269.mjs";
import { IWebviewService } from "./module-1042.mjs";
import { asWebviewUri } from "./module-1911.mjs";
import { URI } from "./module-0032.mjs";
import { mainWindow } from "./module-0002.mjs";
import { getActiveWindow } from "./module-0075.mjs";
import { renderMarkdown } from "./module-0468.mjs";

var OC_FP_ID = "opencode.previewFile";
var OC_FP_TEXT_LIMIT = 2 * 1024 * 1024;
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
function ocFpEsc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }

function ocFpEnsureStyle(doc) {
  if (doc.getElementById("oc-fp-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-fp-style";
  st.textContent = `
.oc-fp-backdrop{position:fixed;inset:0;z-index:2600;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.32);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:oc-fp-in .14s ease-out}
.oc-fp-panel{position:relative;display:flex;flex-direction:column;width:min(1100px,86vw);height:min(820px,84vh);border-radius:10px;overflow:hidden;background:var(--vscode-editor-background,#1e1e1e);border:1px solid var(--vscode-widget-border,rgba(128,128,128,.3));box-shadow:0 18px 60px rgba(0,0,0,.55),0 2px 10px rgba(0,0,0,.35)}
.oc-fp-panel.oc-fp-media{width:auto;height:auto;max-width:90vw;max-height:88vh;min-width:240px}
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
  try { cur.webview?.dispose(); } catch {}
  try { cur.win.removeEventListener("keydown", cur.onKey, true); } catch {}
  cur.root.remove();
}

function ocFpWebviewHtml(uri, kind) {
  const src = asWebviewUri(uri).toString(true);
  const base = `<style>html,body{margin:0;height:100%;background:var(--vscode-editor-background);color:var(--vscode-foreground)}body{display:flex;align-items:center;justify-content:center}</style>`;
  if (kind === "image") return `<!doctype html><html><head>${base}</head><body><img src="${ocFpEsc(src)}" style="max-width:100%;max-height:100%;object-fit:contain"></body></html>`;
  if (kind === "video") return `<!doctype html><html><head>${base}</head><body><video src="${ocFpEsc(src)}" controls autoplay style="max-width:100%;max-height:100%"></video></body></html>`;
  if (kind === "audio") return `<!doctype html><html><head>${base}</head><body><audio src="${ocFpEsc(src)}" controls autoplay></audio></body></html>`;
  if (kind === "pdf") return `<!doctype html><html><head>${base}</head><body><embed src="${ocFpEsc(src)}" type="application/pdf" style="width:100%;height:100%"></body></html>`;
  return "";
}

function ocFpMountWebview(webviewService, body, uri, html, title, win) {
  const dir = ocFpDir(uri);
  const webview = webviewService.createWebviewElement({
    title,
    providedViewType: "opencode.filePreview",
    options: { enableFindWidget: false, tryRestoreScrollPosition: false, retainContextWhenHidden: false },
    contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [dir] },
    extension: void 0
  });
  webview.mountTo(body, win);
  webview.setHtml(html);
  return webview;
}

async function ocShowFilePreview(accessor, arg) {
  const uri = ocFpToUri(arg);
  if (!uri) return false;
  const fileService = accessor.get(IFileService);
  const webviewService = accessor.get(IWebviewService);
  const commandService = accessor.get(ICommandService);
  ocFpClose();
  const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
  const doc = win.document;
  ocFpEnsureStyle(doc);
  const name = ocFpBase(uri);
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
  const cur = { root, win, webview: null, onKey: null };
  cur.onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); ocFpClose(); } };
  win.addEventListener("keydown", cur.onKey, true);
  // 只有按在空白处（遮罩本身）才关闭；在面板里拖选文字后松开不算
  let downOnBackdrop = false;
  root.addEventListener("mousedown", (e) => { downOnBackdrop = e.target === root; });
  root.addEventListener("click", (e) => { if (e.target === root && downOnBackdrop) ocFpClose(); });
  close.addEventListener("click", () => ocFpClose());
  doc.body.append(root);
  ocFpCurrent = cur;
  close.focus();
  const msg = (text) => { body.replaceChildren(); const m = doc.createElement("div"); m.className = "oc-fp-msg"; m.textContent = text; body.append(m); };
  try {
    const p = uri.path;
    if (OC_FP_IMAGE.test(p) && uri.scheme === "file") {
      // 图片：直接读成 blob 显示，面板按图片大小收缩
      const data = await fileService.readFile(uri);
      if (ocFpCurrent !== cur) return true;
      const ext = p.slice(p.lastIndexOf(".") + 1).toLowerCase();
      const mime = ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : "image/" + ext;
      const blobUrl = URL.createObjectURL(new Blob([data.value.buffer], { type: mime }));
      const img = doc.createElement("img");
      img.className = "oc-fp-img";
      img.alt = name;
      img.onerror = () => { URL.revokeObjectURL(blobUrl); cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, "image"), name, win); };
      img.src = blobUrl;
      panel.classList.add("oc-fp-media");
      body.append(img);
      return true;
    }
    if (OC_FP_HTML.test(p)) {
      const data = await fileService.readFile(uri);
      if (ocFpCurrent !== cur) return true;
      let html = data.value.toString();
      const baseHref = asWebviewUri(ocFpDir(uri)).toString(true);
      const baseTag = `<base href="${ocFpEsc(baseHref.endsWith("/") ? baseHref : baseHref + "/")}">`;
      if (/\.svg$/i.test(p)) html = `<!doctype html><html><head>${baseTag}<style>html,body{margin:0;height:100%;display:flex;align-items:center;justify-content:center}svg{max-width:100%;max-height:100%}</style></head><body>${html}</body></html>`;
      else if (/<head[^>]*>/i.test(html)) html = html.replace(/<head[^>]*>/i, (m) => m + baseTag);
      else html = baseTag + html;
      cur.webview = ocFpMountWebview(webviewService, body, uri, html, name, win);
      return true;
    }
    if (OC_FP_VIDEO.test(p) || OC_FP_AUDIO.test(p) || OC_FP_PDF.test(p) || OC_FP_IMAGE.test(p)) {
      const kind = OC_FP_VIDEO.test(p) ? "video" : OC_FP_AUDIO.test(p) ? "audio" : OC_FP_PDF.test(p) ? "pdf" : "image";
      cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, kind), name, win);
      return true;
    }
    const stat = await fileService.stat(uri);
    if (ocFpCurrent !== cur) return true;
    if (stat.isDirectory) { ocFpClose(); return false; }
    const data = await fileService.readFile(uri, { length: OC_FP_TEXT_LIMIT });
    if (ocFpCurrent !== cur) return true;
    const bytes = data.value.buffer;
    const probe = bytes.subarray(0, Math.min(bytes.length, 8192));
    if (probe.includes(0)) { msg("这个文件不是文本，没法在这里预览。中键点文件可在编辑器中打开。"); return true; }
    const text = data.value.toString();
    const truncated = stat.size > OC_FP_TEXT_LIMIT;
    if (OC_FP_MD.test(p)) {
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

export { OC_FP_ID, ocCanPreviewFile, ocShowFilePreview, ocFpToUri };

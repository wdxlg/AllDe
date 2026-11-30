// No renderer privileges for generated HTML: extract the drawing as text and display it in
// SVG image mode. No document navigation, script execution, file: iframe or workbench innerHTML.
const MAX_BYTES = 2 * 1024 * 1024;
export function ocChoosePelicanUri(uris) {
  const local = uris.filter(u => u?.scheme === "file" && !u.authority && !u.query && !u.fragment && !/^[\\/]{2}/.test(u.fsPath || u.path) && /\.(?:html?|svg)$/i.test(u.path || ""));
  return local.find(u => /(?:pelican|鹈鹕)/i.test(u.path.split("/").pop())) ?? local[0];
}
function inlineDrawing(source) {
  const clean = source.replace(/<!--[\s\S]*?-->/g, "").replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "");
  const tags = /<svg(?=[\s/>])[^>]*>|<\/svg\s*>/gi;
  let depth = 0, start = 0, bestStart = -1, bestLen = 0;
  for (let m; (m = tags.exec(clean));) {
    if (m[0][1] !== "/") {
      if (/\/\s*>$/.test(m[0])) continue;
      if (!depth++) start = m.index;
    } else if (depth && !--depth && tags.lastIndex - start > bestLen) {
      bestStart = start; bestLen = tags.lastIndex - start;
    }
  }
  if (bestStart < 0) return undefined;
  let svg = clean.slice(bestStart, bestStart + bestLen);
  const outside = clean.slice(0, bestStart) + "\n" + clean.slice(bestStart + bestLen);
  let css = Array.from(outside.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi), m => m[1]).join("\n");
  const bodyBg = /(?:html|body)[^{]*\{[^}]*\b(background(?:-color|-image)?\s*:[^;!}]+)/i.exec(css)?.[1];
  if (bodyBg && !/svg[^{]*\{[^}]*\bbackground/i.test(css)) css += `\nsvg{${bodyBg}}`;
  svg = svg.replace(/^<svg\b[^>]*>/i, open => {
    if (!/\sxmlns\s*=/i.test(open)) open = open.replace(/>$/, ' xmlns="http://www.w3.org/2000/svg">');
    return css ? open + "<style><![CDATA[" + css.replaceAll("]]>", "]]]]><![CDATA[>") + "]]></style>" : open;
  });
  return svg;
}
export async function ocReadPelicanDrawing(fileService, uri) {
  if (!ocChoosePelicanUri([uri])) return { note: "本轮尚未交付可预览的 HTML 或 SVG 文件" };
  const stat = await fileService.stat(uri);
  if (!stat.isFile || stat.size > MAX_BYTES) return { note: "文件过大或不是普通文件，无法预览" };
  const data = await fileService.readFile(uri, { length: MAX_BYTES + 1 });
  if (data.value.byteLength > MAX_BYTES) return { note: "文件超过预览大小限制" };
  const svg = inlineDrawing(data.value.toString());
  return svg ? { svg, name: uri.path.split("/").pop() } : { note: "该文件未包含可直接预览的内联 SVG" };
}
export function ocPelicanKey(tick) {
  return tick?.ocPelican ? JSON.stringify([tick.requestId, tick.ocPelicanUri, tick.stat?.fileCount, tick.stat?.added, tick.stat?.removed]) : "";
}
export function ocPelicanStyle(doc) {
  if (doc.getElementById("oc-pelican-turn-style")) return;
  const style = doc.createElement("style"); style.id = "oc-pelican-turn-style";
  style.textContent = `
.prompt-timeline-rail-ruler .prompt-timeline-ruler-mark .prompt-timeline-ruler-bar.oc-pelican-blue,.prompt-timeline-gutter-dot.oc-pelican-blue{background-color:#3b82f6!important}
.prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:hover .prompt-timeline-ruler-bar.oc-pelican-blue{background-color:#60a5fa!important}
.prompt-timeline-rail-ruler .prompt-timeline-ruler-mark:is(.active,:focus-visible) .prompt-timeline-ruler-bar.oc-pelican-blue{box-shadow:0 0 7px rgba(59,130,246,.55)!important}
.prompt-timeline-gutter-row.oc-pelican-blue .prompt-timeline-gutter-row-label{color:#3b82f6}
.prompt-timeline-card.oc-pelican-open{width:min(320px,60vw);max-width:calc(100vw - 32px);padding:4px}
.prompt-timeline-gutter-row.oc-pelican-open{height:auto;flex-wrap:wrap}
.oc-pelican-preview{position:relative;box-sizing:border-box;display:grid;place-items:center;grid-column:1/-1;flex-basis:100%;width:100%;min-width:0;aspect-ratio:16/10;overflow:hidden;border-radius:4px;background:var(--vscode-editor-background);color:var(--vscode-descriptionForeground);pointer-events:none}
.oc-pelican-preview>img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}.oc-pelican-preview>span{font-size:12px;text-align:center;padding:8px}`;
  (doc.head || doc.documentElement).appendChild(style);
}
export function ocMountPelicanPreview(parent, tick) {
  const doc = parent.ownerDocument, win = doc.defaultView;
  ocPelicanStyle(doc);
  const box = doc.createElement("div"), label = doc.createElement("span");
  box.className = "oc-pelican-preview"; label.textContent = "正在读取本轮图稿…";
  box.appendChild(label); parent.appendChild(box); parent.classList.add("oc-pelican-open");
  let disposed = false, url;
  Promise.resolve().then(() => tick.loadPelicanPreview()).then(result => {
    if (disposed) return;
    if (!result?.svg) { label.textContent = result?.note || "本轮没有可预览的图稿"; return; }
    const img = doc.createElement("img"); img.alt = result.name || "鹈鹕图稿"; img.draggable = false;
    img.addEventListener("error", () => { if (!disposed) { img.remove(); label.textContent = "无法显示这份 SVG 图稿"; } }, { once: true });
    url = win.URL.createObjectURL(new win.Blob([result.svg], { type: "image/svg+xml" }));
    label.textContent = ""; box.appendChild(img); img.src = url;
  }).catch(() => { if (!disposed) label.textContent = "文件已移动或无法读取"; });
  return { dispose() { disposed = true; box.remove(); parent.classList.remove("oc-pelican-open"); if (url) win.URL.revokeObjectURL(url); } };
}

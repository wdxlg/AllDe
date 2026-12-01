// OpenCode maintained module (not a recovered original module).
// hark-file-preview: 文件左键预览。Chat（附件、回复里的文件链接）和团队协作里点文件时，
// 不再直接开编辑器标签页，而是在窗口正中弹出预览层：外圈阴影、背后画面模糊、点空白处或 Esc 关闭。
// 中键保留原来的打开方式（在编辑器里打开）。命令：opencode.previewFile(uri | 绝对路径)。
// HTML/SVG/图片/音视频/PDF 用内置 webview 显示（HTML 可运行脚本，相对路径资源从文件所在目录加载）；
// Markdown 渲染成富文本；PDF 用内置 pdf.js 逐页渲染；其它文本按原文显示；二进制文件提示用中键打开。
// 界面里的入口直接调 ocPreviewFile(uri)（启动时由工作台贡献拿到实例化服务）；扩展/命令面板走命令。
import { CommandsRegistry, ICommandService } from "./module-0087.mjs";
import { IFileService } from "./module-0269.mjs";
import { IDialogService } from "./module-0267.mjs";
import { INativeHostService } from "./module-2566.mjs";
import { IWorkspaceTrustManagementService } from "./module-0854.mjs";
import { IConfigurationService } from "./module-0132.mjs";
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
import { IWebviewWorkbenchService } from "./module-1121.mjs";
import { Action2, MenuId, registerAction2 } from "./module-0092.mjs";
import { Codicon } from "./module-0085.mjs";
// Internal desktop UI helpers, deliberately not registered as commands, URL handlers or Bridge tools.
function ocDriveArtifact(uri) {
  return !!uri && uri.scheme === "file" && !uri.authority && !uri.query && !uri.fragment && /^[a-z]:[\\/]/i.test(uri.fsPath);
}
export function ocPresentedExeUri(uri) { return ocDriveArtifact(uri) && /\.exe$/i.test(uri.path); }
export async function ocDecorateArtifactIcon(slot,uri,insta,alive) {
  if (!ocDriveArtifact(uri)) return false;
  try {
    const native = insta.invokeFunction(a=>a.get(INativeHostService));
    const data = await native.ocPresentedFileIcon(uri.fsPath);
    if (!alive() || typeof data!=="string" || data.length>65570 || !data.startsWith("data:image/png;base64,iVBORw0KGgo")) return false;
    const img=slot.ownerDocument.createElement("img"); img.alt=""; img.draggable=false;
    img.style.cssText="display:block;width:100%;height:100%;object-fit:contain";
    img.src=data; await img.decode(); if (!alive()) return false;
    slot.replaceChildren(img);return true;
  } catch { return false; }
}
const ocProgramReviews = new WeakSet();
export async function ocAskToOpenPresentedExe(ev,uri,insta) {
  // This route is only called by the button/row on an explicitly delivered file.
  const left = ev?.type==="click" && ev.button===0;
  const keyboard = ev?.type==="keydown" && !ev.repeat && (ev.key==="Enter" || ev.key===" ");
  if (ev?.isTrusted!==true || (!left && !keyboard) || !ocPresentedExeUri(uri)) return;
  const view = ev.currentTarget?.ownerDocument?.defaultView || getActiveWindow();
  if (!view || ocProgramReviews.has(view)) return;
  ocProgramReviews.add(view);
  let notify;
  try {
    const {host,trust,notes,dialogs}=insta.invokeFunction(a=>({host:a.get(INativeHostService),trust:a.get(IWorkspaceTrustManagementService),notes:a.get(INotificationService),dialogs:a.get(IDialogService)}));notify=notes;
    if (!trust.isWorkspaceTrusted()) {notify.warn("受限工作区不能从对话启动程序。可使用“在文件夹中显示”查看文件。");return;}
    const file = uri.fsPath;
    if (/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(file)) { notify.warn("不能打开含控制字符的文件路径。"); return; }
    // Same in-workbench dialog service/style as shutdown. The default action only reveals the file.
    const {result:choice} = await dialogs.prompt({
      type:"warning", custom:true, message:"打开本地程序：" + file.split(/[\\/]/).pop(),
      detail:file + "\n\n可先在文件夹中检查文件。若选择运行，仍需在本机安全提示中确认。",
      buttons:[{label:"在文件夹中显示",run:()=>"reveal"},{label:"继续运行…",run:()=>"review"}],
      cancelButton:{label:"取消",run:()=>"cancel"}
    });
    if (choice === "reveal") { await host.showItemInFolder(file); return; }
    if (choice !== "review" || !trust.isWorkspaceTrusted() || view.closed) return;
    const result=await host.ocConfirmPresentedProgram(file);
    const why={changed:"确认期间文件已变化，未打开。请重新检查文件。",invalid:"仅支持未重定向的本地 EXE 文件。",unavailable:"请在活动的桌面窗口中打开程序。",failed:"Windows 未能打开此程序。"};
    if (why[result]) notify.warn(why[result]);
  } catch {notify?.warn("无法打开程序。可使用“在文件夹中显示”查看文件。");}
  finally { ocProgramReviews.delete(view); }
}

var OC_FP_ID = "opencode.previewFile";
var OC_FP_TEXT_LIMIT = 100 * 1024 * 1024;
var OC_FP_IMAGE = /\.(png|jpe?g|gif|webp|bmp|ico|avif|apng)$/i;
var OC_FP_VIDEO = /\.(mp4|webm|ogv|mov|m4v)$/i;
var OC_FP_AUDIO = /\.(mp3|wav|ogg|oga|flac|m4a|aac|opus)$/i;
var OC_FP_HTML = /\.(html?|xhtml|svg)$/i;
var OC_FP_PDF = /\.pdf$/i;
var OC_FP_MD = /\.(md|markdown|mdx)$/i;
var OC_FP_CSV = /\.(csv|tsv)$/i;
var OC_FP_ZIP = /\.(zip|vsix|jar|whl)$/i;
var OC_FP_CODE = /\.(js|mjs|cjs|ts|tsx|jsx|py|rs|go|java|c|h|cpp|hpp|cs|css|scss|less|json|jsonc|yaml|yml|toml|xml|sql|sh|bash|ps1|bat|cmd|vue|svelte|rb|php|kt|swift|dart|lua)$/i;
var OC_FP_BINARY = /\.(7z|rar|gz|tgz|bz2|xz|tar|zst|exe|dll|bin|iso|img|dmg|msi|msix|appx|class|war|so|dylib|o|obj|lib|a|pdb|node|wasm|woff2?|ttf|otf|eot|doc|xls|ppt|odt|ods|odp|psd|ai|sketch|fig|blend|fbx|glb|gltf|unitypackage|sqlite|db|mdb|pak|dat)$/i;

var OC_FP_OFFICE = /\.(xlsx|docx|pptx)$/i;

function ocXmlDecode(s) {
  if (!s) return "";
  return String(s).replace(/&(#x?[0-9a-fA-F]+|lt|gt|amp|quot|apos);/g, (m, code) => {
    if (code === "lt") return "<";
    if (code === "gt") return ">";
    if (code === "amp") return "&";
    if (code === "quot") return '"';
    if (code === "apos") return "'";
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) && n > 0 ? String.fromCodePoint(n) : m;
    }
    return m;
  });
}

async function ocFpUnzipMap(u8, filterFn) {
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const len = u8.byteLength;
  let eocd = -1;
  const minPos = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const cdSize = view.getUint32(eocd + 12, true);
  const cdOffset = view.getUint32(eocd + 16, true);
  if (cdOffset + cdSize > len) return null;
  const dec = new TextDecoder("utf-8", { fatal: false });
  const out = new Map();
  let p = cdOffset;
  while (p + 46 <= len) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const compSize = view.getUint32(p + 20, true);
    const fnLen = view.getUint16(p + 28, true);
    const exLen = view.getUint16(p + 30, true);
    const cmLen = view.getUint16(p + 32, true);
    const lfhOff = view.getUint32(p + 42, true);
    if (p + 46 + fnLen > len) break;
    const name = dec.decode(u8.subarray(p + 46, p + 46 + fnLen));
    p += 46 + fnLen + exLen + cmLen;
    if (filterFn && !filterFn(name)) continue;
    if (lfhOff + 30 > len || view.getUint32(lfhOff, true) !== 0x04034b50) continue;
    const lFnLen = view.getUint16(lfhOff + 26, true);
    const lExLen = view.getUint16(lfhOff + 28, true);
    const dataStart = lfhOff + 30 + lFnLen + lExLen;
    if (dataStart + compSize > len) continue;
    const slice = u8.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      out.set(name, slice);
    } else if (method === 8 && typeof DecompressionStream === "function") {
      try {
        const ab = await new Response(new Blob([slice]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
        out.set(name, new Uint8Array(ab));
      } catch {}
    }
  }
  return out;
}

function ocExcelColIdx(ref) {
  const m = /^([A-Z]+)/i.exec(String(ref || ""));
  if (!m) return -1;
  const s = m[1].toUpperCase();
  let n = 0;
  for (let i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n - 1;
}

async function ocFpRenderOfficePreview(doc, body, metaSpan, ext, u8, sizeStr, urlPool) {
  const dec = new TextDecoder("utf-8", { fatal: false });
  const textOf = (map, k) => {
    const b = map.get(k);
    return b ? dec.decode(b) : "";
  };

  if (ext === "xlsx") {
    const files = await ocFpUnzipMap(u8, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/i.test(n));
    if (!files) return false;
    const shared = [];
    const ssXml = textOf(files, "xl/sharedStrings.xml");
    if (ssXml) {
      for (const sm of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
        let val = "";
        for (const tm of sm[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) val += ocXmlDecode(tm[1]);
        shared.push(val);
      }
    }
    const rels = new Map();
    const relXml = textOf(files, "xl/_rels/workbook.xml.rels");
    for (const rm of relXml.matchAll(/<Relationship\b[^>]*?Id="([^"]+)"[^>]*?Target="([^"]+)"/g)) {
      let tgt = rm[2].replace(/^\/+/, "");
      if (!tgt.startsWith("xl/")) tgt = "xl/" + tgt.replace(/^\.\//, "");
      rels.set(rm[1], tgt);
    }
    for (const rm of relXml.matchAll(/<Relationship\b[^>]*?Target="([^"]+)"[^>]*?Id="([^"]+)"/g)) {
      let tgt = rm[1].replace(/^\/+/, "");
      if (!tgt.startsWith("xl/")) tgt = "xl/" + tgt.replace(/^\.\//, "");
      if (!rels.has(rm[2])) rels.set(rm[2], tgt);
    }
    const sheets = [];
    const wbXml = textOf(files, "xl/workbook.xml");
    for (const shm of wbXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
      const attrs = shm[1];
      const nm = (attrs.match(/\bname="([^"]*)"/) || [])[1];
      const rid = (attrs.match(/\br:id="([^"]*)"/) || [])[1];
      const pathKey = (rid && rels.get(rid)) || `xl/worksheets/sheet${sheets.length + 1}.xml`;
      if (files.has(pathKey)) sheets.push({ name: ocXmlDecode(nm || `Sheet${sheets.length + 1}`), path: pathKey });
    }
    if (!sheets.length) {
      for (const k of [...files.keys()].filter((x) => /^xl\/worksheets\//i.test(x)).sort()) {
        sheets.push({ name: k.split("/").pop().replace(/\.xml$/i, ""), path: k });
      }
    }
    if (!sheets.length) return false;

    const parseSheet = (shXml) => {
      const rows = [];
      let maxCols = 0, totalRows = 0;
      for (const rm of shXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        totalRows++;
        if (rows.length >= 400) continue;
        const rowArr = [];
        let nextCol = 0;
        for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
          const ca = cm[1] || "", inner = cm[2] || "";
          const ref = (ca.match(/\br="([A-Z]+\d+)"/i) || [])[1];
          const col = ref ? ocExcelColIdx(ref) : nextCol;
          nextCol = col + 1;
          const t = (ca.match(/\bt="([^"]+)"/) || [])[1] || "";
          let cellTxt = "";
          if (t === "inlineStr") {
            for (const tm of inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) cellTxt += ocXmlDecode(tm[1]);
          } else {
            const vm = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
            const rawV = vm ? ocXmlDecode(vm[1]) : "";
            if (t === "s") cellTxt = shared[Number(rawV)] ?? rawV;
            else if (t === "b") cellTxt = rawV === "1" ? "TRUE" : "FALSE";
            else cellTxt = rawV;
          }
          while (rowArr.length < col) rowArr.push("");
          rowArr[col] = cellTxt;
        }
        if (rowArr.some((x) => x !== "")) {
          if (rowArr.length > maxCols) maxCols = rowArr.length;
          rows.push(rowArr);
        }
      }
      return { rows, maxCols: Math.max(1, maxCols), totalRows };
    };

    const bar = doc.createElement("div");
    bar.className = "oc-fp-table-bar";
    const tabWrap = doc.createElement("div");
    tabWrap.style.cssText = "display:flex;align-items:center;gap:4px;flex-wrap:wrap;flex:1;min-width:0;";
    const info = doc.createElement("span");
    info.style.cssText = "font-size:12px;color:var(--vscode-descriptionForeground);margin-left:6px;";
    const filterInput = doc.createElement("input");
    filterInput.className = "oc-fp-table-filter";
    filterInput.placeholder = "筛选工作表行…";
    bar.append(tabWrap, info, filterInput);

    const tblHost = doc.createElement("div");
    let activeIdx = 0;

    const renderActiveSheet = () => {
      tblHost.replaceChildren();
      tabWrap.replaceChildren();
      if (sheets.length > 1) {
        sheets.forEach((sh, idx) => {
          const tb = doc.createElement("button");
          tb.type = "button";
          tb.textContent = sh.name;
          tb.style.cssText = `height:24px;padding:0 9px;border-radius:4px;font-size:12px;cursor:pointer;border:1px solid ${idx === activeIdx ? "var(--vscode-focusBorder,#0078d4)" : "rgba(128,128,128,0.25)"};background:${idx === activeIdx ? "color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 18%,transparent)" : "transparent"};color:var(--vscode-foreground);`;
          tb.onclick = () => { activeIdx = idx; renderActiveSheet(); };
          tabWrap.appendChild(tb);
        });
      }
      const parsed = parseSheet(textOf(files, sheets[activeIdx].path));
      metaSpan.textContent = `${sheets.length} 表 · ${parsed.totalRows} 行 × ${parsed.maxCols} 列${sizeStr ? " · " + sizeStr : ""}`;
      const tbl = doc.createElement("table");
      tbl.className = "oc-fp-table";
      const thead = doc.createElement("thead");
      const htr = doc.createElement("tr");
      htr.appendChild(doc.createElement("th")).textContent = "#";
      const headRow = parsed.rows[0] || [];
      for (let ci = 0; ci < parsed.maxCols; ci++) {
        const th = doc.createElement("th");
        th.textContent = headRow[ci] || String.fromCharCode(65 + (ci % 26));
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      const tbody = doc.createElement("tbody");
      const dataRows = parsed.rows.slice(1);
      const paint = (kw) => {
        tbody.replaceChildren();
        const q = kw.trim().toLowerCase();
        let shown = 0;
        dataRows.forEach((r, ri) => {
          if (q && !r.some((c) => String(c || "").toLowerCase().includes(q))) return;
          shown++;
          const tr = doc.createElement("tr");
          tr.appendChild(doc.createElement("td")).textContent = String(ri + 1);
          for (let ci = 0; ci < parsed.maxCols; ci++) {
            const td = doc.createElement("td");
            td.textContent = r[ci] ?? "";
            td.title = r[ci] ?? "";
            tr.appendChild(td);
          }
          tbody.appendChild(tr);
        });
        info.textContent = q ? `匹配 ${shown} / ${dataRows.length} 行` : `${sheets[activeIdx].name}（${parsed.totalRows} 行）`;
      };
      paint(filterInput.value);
      filterInput.oninput = () => paint(filterInput.value);
      tbl.append(thead, tbody);
      tblHost.appendChild(tbl);
    };
    renderActiveSheet();
    body.append(bar, tblHost);
    return true;
  }

  if (ext === "docx") {
    const files = await ocFpUnzipMap(u8, (n) => /^word\/(document\.xml|_rels\/document\.xml\.rels|media\/[^/]+)$/i.test(n));
    if (!files || !files.has("word/document.xml")) return false;
    const relMedia = new Map();
    const relXml = textOf(files, "word/_rels/document.xml.rels");
    for (const rm of relXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
      const id = (rm[1].match(/\bId="([^"]+)"/) || [])[1];
      const tgt = (rm[1].match(/\bTarget="([^"]+)"/) || [])[1];
      if (id && tgt) {
        const key = "word/" + tgt.replace(/^\/+|^\.\//, "");
        const imgBytes = files.get(key);
        if (imgBytes) {
          const iExt = ocFpExt(key);
          const mime = iExt === "png" ? "image/png" : iExt === "gif" ? "image/gif" : iExt === "svg" ? "image/svg+xml" : "image/jpeg";
          const bUrl = URL.createObjectURL(new Blob([imgBytes], { type: mime }));
          urlPool.push(bUrl);
          relMedia.set(id, bUrl);
        }
      }
    }
    const docXml = textOf(files, "word/document.xml");
    const wrap = doc.createElement("div");
    wrap.className = "oc-fp-md";
    let blockCount = 0;
    const paraText = (pxml) => {
      let s = "";
      for (const tm of pxml.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g)) {
        if (tm[1] !== void 0) s += ocXmlDecode(tm[1]);
        else if (tm[0].includes("tab")) s += "\t";
        else s += "\n";
      }
      return s.trim();
    };
    for (const bm of docXml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>|<w:p\b[\s\S]*?<\/w:p>/g)) {
      const blk = bm[0];
      if (blk.startsWith("<w:tbl")) {
        const tbl = doc.createElement("table");
        tbl.className = "oc-fp-table";
        tbl.style.marginBottom = "14px";
        const tb = doc.createElement("tbody");
        let rIdx = 0;
        for (const trm of blk.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/g)) {
          const tr = doc.createElement("tr");
          for (const tcm of trm[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/g)) {
            const cellEl = doc.createElement(rIdx === 0 ? "th" : "td");
            const cellParas = [];
            for (const pm of tcm[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/g)) {
              const pt = paraText(pm[0]);
              if (pt) cellParas.push(pt);
            }
            cellEl.textContent = cellParas.join(" ");
            tr.appendChild(cellEl);
          }
          tb.appendChild(tr);
          rIdx++;
        }
        tbl.appendChild(tb);
        wrap.appendChild(tbl);
        blockCount++;
      } else {
        for (const emb of blk.matchAll(/r:embed="(rId[^"]+)"/g)) {
          const imgUrl = relMedia.get(emb[1]);
          if (imgUrl) {
            const im = doc.createElement("img");
            im.src = imgUrl;
            im.style.cssText = "max-width:100%;max-height:360px;border-radius:6px;margin:8px 0;display:block;";
            wrap.appendChild(im);
            blockCount++;
          }
        }
        const txt = paraText(blk);
        if (!txt) continue;
        const styleVal = (blk.match(/<w:pStyle\b[^>]*w:val="([^"]+)"/i) || [])[1] || "";
        const isList = /<w:numPr\b/.test(blk);
        let tag = "p";
        if (/^(?:Heading1|Title|1)$/i.test(styleVal)) tag = "h2";
        else if (/^(?:Heading2|Subtitle|2)$/i.test(styleVal)) tag = "h3";
        else if (/^Heading[3-6]$/i.test(styleVal)) tag = "h4";
        const el = doc.createElement(tag);
        el.style.margin = tag === "p" ? "0 0 10px" : "16px 0 8px";
        el.textContent = isList ? "• " + txt : txt;
        wrap.appendChild(el);
        blockCount++;
      }
    }
    if (!blockCount) return false;
    metaSpan.textContent = `Word 文档 · ${blockCount} 段/表${sizeStr ? " · " + sizeStr : ""}`;
    body.appendChild(wrap);
    return true;
  }

  if (ext === "pptx") {
    const files = await ocFpUnzipMap(u8, (n) => /^ppt\/(slides\/slide\d+\.xml|slides\/_rels\/slide\d+\.xml\.rels|media\/[^/]+)$/i.test(n));
    if (!files) return false;
    const slideKeys = [...files.keys()]
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => Number((a.match(/(\d+)/) || [0, 0])[1]) - Number((b.match(/(\d+)/) || [0, 0])[1]));
    if (!slideKeys.length) return false;
    const wrap = doc.createElement("div");
    wrap.style.cssText = "padding:16px 24px;display:flex;flex-direction:column;gap:14px;";
    slideKeys.forEach((sk, idx) => {
      const sNum = (sk.match(/slide(\d+)\.xml/i) || [])[1] || String(idx + 1);
      const relXml = textOf(files, `ppt/slides/_rels/slide${sNum}.xml.rels`);
      const slideImgs = [];
      for (const rm of relXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
        const tgt = (rm[1].match(/\bTarget="([^"]+)"/) || [])[1] || "";
        if (/media\//i.test(tgt)) {
          const mKey = "ppt/media/" + tgt.split("/").pop();
          const mb = files.get(mKey);
          if (mb) {
            const iExt = ocFpExt(mKey);
            const mime = iExt === "png" ? "image/png" : iExt === "svg" ? "image/svg+xml" : "image/jpeg";
            const bUrl = URL.createObjectURL(new Blob([mb], { type: mime }));
            urlPool.push(bUrl);
            slideImgs.push(bUrl);
          }
        }
      }
      const sXml = textOf(files, sk);
      const card = doc.createElement("div");
      card.style.cssText = "border:1px solid var(--vscode-widget-border,rgba(128,128,128,0.24));border-radius:8px;padding:14px 18px;background:color-mix(in srgb,var(--vscode-editorWidget-background,#202024) 75%,transparent);display:flex;flex-direction:column;gap:8px;";
      const hdr = doc.createElement("div");
      hdr.style.cssText = "font-size:11px;font-weight:600;color:var(--vscode-descriptionForeground);letter-spacing:0.03em;";
      hdr.textContent = `SLIDE ${idx + 1} / ${slideKeys.length}`;
      card.appendChild(hdr);
      let lineIdx = 0;
      for (const pm of sXml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)) {
        let pt = "";
        for (const tm of pm[0].matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)) pt += ocXmlDecode(tm[1]);
        pt = pt.trim();
        if (!pt) continue;
        const pEl = doc.createElement("div");
        pEl.style.cssText = lineIdx === 0 ? "font-size:15px;font-weight:600;color:var(--vscode-foreground);" : "font-size:13px;color:var(--vscode-foreground);opacity:0.9;padding-left:6px;";
        pEl.textContent = lineIdx === 0 ? pt : "• " + pt;
        card.appendChild(pEl);
        lineIdx++;
      }
      if (slideImgs.length) {
        const imgRow = doc.createElement("div");
        imgRow.style.cssText = "display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;";
        for (const iu of slideImgs.slice(0, 4)) {
          const im = doc.createElement("img");
          im.src = iu;
          im.style.cssText = "max-height:180px;max-width:100%;border-radius:5px;object-fit:contain;";
          imgRow.appendChild(im);
        }
        card.appendChild(imgRow);
      }
      wrap.appendChild(card);
    });
    metaSpan.textContent = `PPT 演示文稿 · 共 ${slideKeys.length} 页${sizeStr ? " · " + sizeStr : ""}`;
    body.appendChild(wrap);
    return true;
  }
  return false;
}


var ocFpCurrent = null;
var ocFpCollator = new Intl.Collator(void 0, { numeric: true, sensitivity: "base" });

function ocFpToUri(arg) {
  if (!arg) return void 0;
  if (URI.isUri(arg)) return arg;
  if (typeof arg === "string") {
    if (/^[a-z][a-z0-9+.-]+:\/\//i.test(arg) && !/^[a-zA-Z]:[\\/]/.test(arg)) {
      try { return URI.parse(arg); } catch { return void 0; }
    }
    return URI.file(arg);
  }
  if (arg.uri) return ocFpToUri(arg.uri);
  if (arg.scheme && arg.path !== void 0) {
    try { return URI.revive(arg); } catch { return void 0; }
  }
  return void 0;
}

function ocFpUriKey(u) {
  if (!u) return "";
  return (u.scheme === "file" ? u.fsPath.replace(/\\/g, "/") : u.toString()).toLowerCase();
}

function ocCanPreviewFile(uri) {
  uri = ocFpToUri(uri);
  if (!uri) return false;
  if (!["file", "vscode-remote", "vscode-userdata"].includes(uri.scheme)) return false;
  if (!uri.path || uri.path.endsWith("/")) return false;
  return true;
}

function ocFpBase(uri) {
  const p = uri.path;
  return decodeURIComponent(p.slice(p.lastIndexOf("/") + 1)) || p;
}
function ocFpDir(uri) {
  const p = uri.path;
  return uri.with({ path: p.slice(0, p.lastIndexOf("/") + 1) || "/", query: "", fragment: "" });
}
function ocFpExt(name) {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(i + 1).toLowerCase() : "";
}
function ocFpFormatSize(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes)) return "";
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024, u = 0;
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++; }
  return (v >= 100 ? Math.round(v) : v.toFixed(1)) + " " + units[u];
}
function ocFpPdfjsDir() {
  return URI.joinPath(FileAccess.asFileUri(""), "..", "extensions", "opencode", "media", "pdfjs");
}
function ocFpEsc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// A synthetic directory base can turn <use href="#wheel"> into an external SVG request.
// Only omit it for static, in-document drawings; scripted pages and sibling assets keep their base.
function ocStaticSvgUsesOnlyFragments(html) {
  if (!/<svg\b/i.test(html) || /<(?:script|link|iframe|object|embed|img|image|audio|video|source|form|a|foreignObject)\b|\s(?:on[\w:-]+|src|srcset|poster|data|action|xml:base)\s*=|@import\b|image-set\s*\(|http-equiv\s*=|attributeName\s*=\s*["'](?:href|xlink:href|src)["']/i.test(html)) return false;
  for (const ref of html.matchAll(/(?:\bhref\s*=\s*|\burl\(\s*)(?:"([^"]*)"|'([^']*)'|([^\s)>]+))/gi)) {
    if (!(ref[1] ?? ref[2] ?? ref[3]).trim().startsWith("#")) return false;
  }
  return true;
}

function ocInjectHtmlBase(rawHtml, baseHref, extraHeadHtml = "") {
  const html = String(rawHtml ?? "");
  const cleanHref = baseHref ? (baseHref.endsWith("/") ? baseHref : baseHref + "/") : "";
  const hasBase = /<base\b[^>]*href\s*=/i.test(html);
  const inject = (cleanHref && !hasBase && !ocStaticSvgUsesOnlyFragments(html) ? `<base href="${ocFpEsc(cleanHref)}">` : "") + (extraHeadHtml || "");
  if (!inject) return html;
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (m) => m + inject);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (m) => m + `<head>${inject}</head>`);
  }
  if (/<!doctype\b[^>]*>/i.test(html)) {
    return html.replace(/<!doctype\b[^>]*>/i, (m) => `${m}<html><head><meta charset="utf-8">${inject}</head>`) + "</html>";
  }
  return `<!doctype html><html><head><meta charset="utf-8">${inject}</head><body>${html}</body></html>`;
}


// Both chat card types use the native WebviewElement, not a same-origin iframe.
// Outer iframe 'load' is a normal part of boot, not a signal that the port died.
export function ocCreateInlineHtmlPreview({ stage, placeholder, read, create, onRead, onMounted }) {
  let generation = 0, disposed = false, started = false, remountQueued = false;
  let view, attachObserver, readyObserver, fatalListener, bootTimer, spin;
  const doc = stage.ownerDocument;
  placeholder.setAttribute("role", "status");
  const message = (text, busy) => {
    placeholder.textContent = text;
    placeholder.style.display = text ? "flex" : "none";
    stage.setAttribute("aria-busy", String(busy));
  };
  const endAttach = () => { attachObserver?.disconnect(); attachObserver = undefined; };
  const endReady = () => { clearTimeout(bootTimer); readyObserver?.disconnect(); readyObserver = undefined; };
  const dropView = () => {
    endReady(); fatalListener?.dispose(); fatalListener = undefined;
    const old = view; view = undefined; old?.dispose();
  };
  const suspend = () => { ++generation; started = false; endAttach(); dropView(); };
  const reload = async () => {
    if (disposed) return;
    started = true;
    const id = ++generation;
    const current = () => !disposed && id === generation;
    endAttach();
    message("正在加载预览…", true);
    try {
      const data = await read();
      if (!current()) return;
      onRead?.(data);
      const mount = () => {
        if (!current() || !stage.isConnected) return;
        endAttach();
        try {
          // A remounted chat row can still have a contentWindow but a dead port.
          // A user refresh / real remount always gets a fresh transport, even for unchanged HTML.
          dropView();
          const win = stage.ownerDocument.defaultView;
          const next = view = create();
          fatalListener = next.onFatalError?.(() => {
            if (!current() || view !== next) return;
            endReady(); message("预览加载失败，请点击刷新重试。", false);
          });
          const ready = () => {
            if (!current() || view !== next || !next.element?.classList.contains("ready")) return;
            endReady(); message("", false);
          };
          readyObserver = new win.MutationObserver(ready);
          readyObserver.observe(next.element, { attributes: true, attributeFilter: ["class"] });
          bootTimer = setTimeout(() => {
            if (current() && view === next) message("预览尚未就绪，点击刷新可重试。", false);
          }, 15000);
          next.mountTo(stage, win);
          next.setHtml(data.html);
          ready(); onMounted?.();
        } catch {
          if (current()) { dropView(); message("预览无法启动，请点击刷新重试。", false); }
        }
      };
      if (stage.isConnected) mount();
      else {
        // Virtual rows may stay detached for minutes. Observe only until connection or disposal.
        attachObserver = new doc.defaultView.MutationObserver(mount);
        attachObserver.observe(doc.documentElement, { childList: true, subtree: true });
      }
    } catch {
      if (current()) { dropView(); message("预览文件读取失败，请刷新或在编辑器中打开。", false); }
    }
  };
  return {
    reload, suspend,
    remount() {
      if (!started || disposed || remountQueued) return;
      remountQueued = true;
      queueMicrotask(() => { remountQueued = false; if (started && !disposed) void reload(); });
    },
    clickFeedback(button) {
      spin?.cancel();
      if (button?.animate && !doc.defaultView.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        spin = button.animate([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], { duration: 480, easing: "ease-out" });
      }
    },
    dispose() { disposed = true; spin?.cancel(); suspend(); }
  };
}

function ocFpParseCsv(text, sep, maxRows = 400) {
  const rows = [];
  let row = [], cur = "", inQ = false;
  const n = text.length;
  for (let i = 0; i < n; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cur += ch;
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === sep) {
      row.push(cur); cur = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
      if (rows.length >= maxRows) break;
    } else {
      cur += ch;
    }
  }
  if ((cur || row.length) && rows.length < maxRows) {
    row.push(cur);
    rows.push(row);
  }
  const totalLines = text.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
  return { rows, totalRows: Math.max(0, totalLines - 1) };
}

function ocFpParseZipEntries(u8, sliceOffset = 0) {
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const len = u8.byteLength;
  let eocd = -1;
  const minPos = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) return null;
  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const rawCdOffset = view.getUint32(eocd + 16, true);
  const localCdOffset = rawCdOffset - (Number(sliceOffset) || 0);
  if (localCdOffset < 0 || localCdOffset + cdSize > len) return { totalEntries, entries: [], truncated: true };
  const dec = new TextDecoder("utf-8", { fatal: false });
  const entries = [];
  let p = localCdOffset;
  while (p + 46 <= len && entries.length < 300) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const compSize = view.getUint32(p + 20, true);
    const uncompSize = view.getUint32(p + 24, true);
    const fnLen = view.getUint16(p + 28, true);
    const exLen = view.getUint16(p + 30, true);
    const cmLen = view.getUint16(p + 32, true);
    if (p + 46 + fnLen > len) break;
    const name = dec.decode(u8.subarray(p + 46, p + 46 + fnLen));
    entries.push({ name, compSize, uncompSize, isDir: name.endsWith("/") });
    p += 46 + fnLen + exLen + cmLen;
  }
  return { totalEntries, entries, truncated: entries.length < totalEntries };
}

var OC_HL_RE = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(import|export|from|default|function|async|await|return|const|let|var|class|extends|new|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|typeof|instanceof|in|of|true|false|null|undefined|void|def|elif|except|lambda|yield|with|as|pass|None|True|False|fn|pub|mut|impl|struct|enum|match|package|interface|type|select|where|insert|update|delete|create|table|join|order|group|by)\b|\b(\d+(?:\.\d+)?)\b/g;

function ocFpHighlightCodeHtml(code) {
  let out = "", last = 0;
  OC_HL_RE.lastIndex = 0;
  let m;
  while ((m = OC_HL_RE.exec(code)) !== null) {
    if (m.index > last) out += ocFpEsc(code.slice(last, m.index));
    const tok = ocFpEsc(m[0]);
    if (m[1]) out += `<span class="oc-hl-cmt">${tok}</span>`;
    else if (m[2]) out += `<span class="oc-hl-str">${tok}</span>`;
    else if (m[3]) out += `<span class="oc-hl-kw">${tok}</span>`;
    else if (m[4]) out += `<span class="oc-hl-num">${tok}</span>`;
    else out += tok;
    last = m.index + m[0].length;
  }
  if (last < code.length) out += ocFpEsc(code.slice(last));
  return out;
}

// Trusted-Types-safe DOM syntax highlighter (no innerHTML in workbench main window)
function ocFpAppendHighlightedCode(doc, container, code) {
  const frag = doc.createDocumentFragment();
  let last = 0;
  OC_HL_RE.lastIndex = 0;
  let m;
  while ((m = OC_HL_RE.exec(code)) !== null) {
    if (m.index > last) frag.appendChild(doc.createTextNode(code.slice(last, m.index)));
    const span = doc.createElement("span");
    span.className = m[1] ? "oc-hl-cmt" : m[2] ? "oc-hl-str" : m[3] ? "oc-hl-kw" : "oc-hl-num";
    span.textContent = m[0];
    frag.appendChild(span);
    last = m.index + m[0].length;
  }
  if (last < code.length) frag.appendChild(doc.createTextNode(code.slice(last)));
  container.replaceChildren(frag);
}

function ocFpEnsureStyle(doc) {
  if (doc.getElementById("oc-fp-style")) return;
  const st = doc.createElement("style");
  st.id = "oc-fp-style";
  st.textContent = `
.oc-fp-backdrop{position:fixed;inset:0;z-index:2540;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.44);backdrop-filter:blur(7px);-webkit-backdrop-filter:blur(7px);animation:oc-fp-in .14s ease-out;user-select:none}
.oc-fp-panel{position:relative;display:flex;flex-direction:column;width:min(1140px,86vw);height:min(840px,86vh);border-radius:12px;overflow:hidden;background:var(--vscode-editor-background,#1e1e1e);border:1px solid var(--vscode-widget-border,rgba(255,255,255,.14));box-shadow:0 22px 68px rgba(0,0,0,.6),0 2px 12px rgba(0,0,0,.35);user-select:text}
.oc-fp-panel.oc-fp-media{width:min(1120px,86vw);height:min(820px,85vh);min-width:340px}
.oc-fp-panel.oc-fp-fit{width:min(1080px,86vw);height:auto;min-width:440px;max-height:85vh}
.oc-fp-panel.oc-fp-fit .oc-fp-body{overflow:auto}
.oc-fp-panel.oc-fp-audio{width:min(520px,86vw);height:auto}
.oc-fp-panel.oc-fp-wvmedia{width:auto;height:auto;max-width:86vw;max-height:86vh}
.oc-fp-panel.oc-fp-wvmedia .oc-fp-body,.oc-fp-panel.oc-fp-audio .oc-fp-body{flex:none;overflow:hidden}
.oc-fp-head{flex:none;display:flex;align-items:center;gap:8px;height:38px;padding:0 8px 0 12px;font-size:12px;color:var(--vscode-foreground);background:var(--vscode-editorGroupHeader-tabsBackground,var(--vscode-sideBar-background,#252526));border-bottom:1px solid var(--vscode-widget-border,rgba(128,128,128,.22));user-select:none}
.oc-fp-ext-pill{flex:none;font-size:10.5px;font-weight:700;letter-spacing:.3px;padding:1px 6px;border-radius:4px;text-transform:uppercase;background:color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 22%,transparent);color:var(--vscode-focusBorder,#4daafc)}
.oc-fp-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;font-size:12.5px}
.oc-fp-meta{flex:none;color:var(--vscode-descriptionForeground);font-size:11.5px;font-variant-numeric:tabular-nums}
.oc-fp-nav-group{flex:none;display:inline-flex;align-items:center;gap:3px;padding:2px 4px;border-radius:6px;background:rgba(128,128,128,.12);border:1px solid rgba(128,128,128,.18)}
.oc-fp-nav-group.hidden{display:none}
.oc-fp-nav-btn,.oc-fp-icon-btn,.oc-fp-close{flex:none;width:26px;height:26px;border:0;border-radius:5px;background:transparent;color:var(--vscode-foreground);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-size:14px;padding:0}
.oc-fp-nav-btn:hover,.oc-fp-icon-btn:hover,.oc-fp-close:hover{background:var(--vscode-toolbar-hoverBackground,rgba(90,93,94,.35))}
.oc-fp-counter{font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums;padding:0 6px;color:var(--vscode-foreground)}
.oc-fp-hint{flex:none;color:var(--vscode-descriptionForeground);font-size:11px}
.oc-fp-side-nav{position:fixed;top:50%;transform:translateY(-50%);z-index:2542;width:44px;height:44px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(24,24,28,.76);color:#fff;font-size:22px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 4px 18px rgba(0,0,0,.45);backdrop-filter:blur(8px);transition:background .12s ease,transform .12s ease}
.oc-fp-side-nav:hover{background:var(--vscode-focusBorder,#0078d4);border-color:transparent;transform:translateY(-50%) scale(1.06)}
.oc-fp-side-nav.prev{left:18px}
.oc-fp-side-nav.next{right:18px}
.oc-fp-side-nav.hidden{display:none}
.oc-fp-body{position:relative;flex:1 1 auto;min-height:0;overflow:auto}
.oc-fp-body iframe,.oc-fp-body webview{width:100%;height:100%;border:0;display:block}
.oc-fp-panel.oc-fp-media .oc-fp-body{display:flex;align-items:center;justify-content:center;overflow:hidden;background-color:#161618;background-image:linear-gradient(45deg,rgba(255,255,255,.03) 25%,transparent 25%),linear-gradient(-45deg,rgba(255,255,255,.03) 25%,transparent 25%),linear-gradient(45deg,transparent 75%,rgba(255,255,255,.03) 75%),linear-gradient(-45deg,transparent 75%,rgba(255,255,255,.03) 75%);background-size:20px 20px;background-position:0 0,0 10px,10px -10px,-10px 0;cursor:grab}
.oc-fp-panel.oc-fp-media .oc-fp-body.dragging{cursor:grabbing}
.oc-fp-body img.oc-fp-img{display:block;max-width:100%;max-height:100%;object-fit:contain;transform-origin:center center;transition:transform 60ms ease-out;user-select:none;-webkit-user-drag:none}
.oc-fp-zoom-pill{position:absolute;bottom:12px;right:14px;padding:3px 9px;border-radius:99px;font-size:11px;font-variant-numeric:tabular-nums;background:rgba(20,20,24,.82);color:#ddd;border:1px solid rgba(255,255,255,.15);pointer-events:none}
.oc-fp-code-wrap{display:grid;grid-template-columns:auto 1fr;margin:0;padding:12px 0;font-family:var(--vscode-editor-font-family,Consolas,monospace);font-size:12.5px;line-height:1.55}
.oc-fp-gutter{padding:0 12px 0 14px;text-align:right;color:var(--vscode-editorLineNumber-foreground,#6e7681);user-select:none;border-right:1px solid rgba(128,128,128,.16);white-space:pre}
.oc-fp-code{margin:0;padding:0 16px;white-space:pre;overflow-x:auto;tab-size:4;color:var(--vscode-editor-foreground,#d4d4d4)}
.oc-hl-kw{color:#569cd6;font-weight:500}.oc-hl-str{color:#ce9178}.oc-hl-cmt{color:#6a9955;font-style:italic}.oc-hl-num{color:#b5cea8}
.oc-fp-table-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 14px;border-bottom:1px solid rgba(128,128,128,.2);background:var(--vscode-sideBar-background,#1f1f22);position:sticky;top:0;z-index:2}
.oc-fp-table-filter{width:240px;padding:4px 9px;border-radius:6px;border:1px solid var(--vscode-widget-border,rgba(128,128,128,.35));background:var(--vscode-input-background,#2a2a2d);color:var(--vscode-input-foreground,#ccc);font-size:12px;outline:none}
.oc-fp-table-filter:focus{border-color:var(--vscode-focusBorder,#0078d4)}
.oc-fp-table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.oc-fp-table th{position:sticky;top:41px;z-index:1;text-align:left;padding:7px 12px;font-weight:600;background:var(--vscode-editorGroupHeader-tabsBackground,#252528);border-bottom:1px solid rgba(128,128,128,.3);white-space:nowrap}
.oc-fp-table td{padding:6px 12px;border-bottom:1px solid rgba(128,128,128,.12);max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.oc-fp-table tr:nth-child(even) td{background:rgba(128,128,128,.04)}
.oc-fp-table tr:hover td{background:color-mix(in srgb,var(--vscode-focusBorder,#0078d4) 10%,transparent)}
.oc-fp-md{padding:18px 30px;font-size:14px;line-height:1.65;color:var(--vscode-foreground)}
.oc-fp-md pre{padding:10px 14px;border-radius:8px;background:var(--vscode-textCodeBlock-background,rgba(128,128,128,.14));overflow:auto}
.oc-fp-md code{font-family:var(--vscode-editor-font-family,Consolas,monospace)}
.oc-fp-md img{max-width:100%;border-radius:6px}
.oc-fp-msg{padding:28px;text-align:center;color:var(--vscode-descriptionForeground);font-size:13px}
@keyframes oc-fp-in{from{opacity:0}to{opacity:1}}
.monaco-reduce-motion .oc-fp-backdrop{animation:none}`;
  doc.head.append(st);
}

function ocFpCleanupItem(cur) {
  if (!cur) return;
  try { cur.mdDispose?.dispose(); cur.mdDispose = null; } catch {}
  try { cur.disposeMsg?.dispose(); cur.disposeMsg = null; } catch {}
  try { cur.webview?.dispose(); cur.webview = null; } catch {}
  for (const u of cur.urls || []) { try { URL.revokeObjectURL(u); } catch {} }
  cur.urls = [];
}

function ocFpClose() {
  const cur = ocFpCurrent;
  ocFpCurrent = null;
  if (!cur) return;
  ocFpCleanupItem(cur);
  try { cur.win.removeEventListener("keydown", cur.onKey, true); } catch {}
  cur.root.remove();
}

var OC_FP_WV_NAV_SCRIPT = `<script>(function(){try{const vs=typeof acquireVsCodeApi==="function"?acquireVsCodeApi():null;if(!vs)return;window.__ocVsApi=vs;window.addEventListener("keydown",function(e){const t=e.target&&e.target.tagName;if(t==="INPUT"||t==="TEXTAREA"||t==="SELECT"||e.target?.isContentEditable)return;if(e.ctrlKey||e.altKey||e.metaKey)return;if(e.key==="Escape"){e.preventDefault();vs.postMessage({type:"oc-fp-nav",dir:"close"});}else if(e.key==="ArrowLeft"||e.code==="Numpad4"||(e.location===3&&e.key==="4")){e.preventDefault();vs.postMessage({type:"oc-fp-nav",dir:"prev"});}else if(e.key==="ArrowRight"||e.code==="Numpad6"||(e.location===3&&e.key==="6")){e.preventDefault();vs.postMessage({type:"oc-fp-nav",dir:"next"});}},true);}catch{}})();</script>`;

function ocFpWebviewHtml(uri, kind) {
  const src = asWebviewUri(uri).toString(true);
  const base = `<style>html,body{margin:0;height:100%;background:var(--vscode-editor-background);color:var(--vscode-foreground)}body{display:flex;align-items:center;justify-content:center}</style>`;
  if (kind === "image") return `<!doctype html><html><head>${base}</head><body><img src="${ocFpEsc(src)}" style="max-width:100%;max-height:100%;object-fit:contain">${OC_FP_WV_NAV_SCRIPT}</body></html>`;
  const report = `${OC_FP_WV_NAV_SCRIPT}<script>const vs=window.__ocVsApi||acquireVsCodeApi(),m=document.getElementById("m");m.addEventListener("loadedmetadata",()=>vs.postMessage({type:"oc-fp-size",w:m.videoWidth||0,h:m.videoHeight||0}));m.addEventListener("error",()=>vs.postMessage({type:"oc-fp-error"}));</script>`;
  if (kind === "video") return `<!doctype html><html><head>${base}<style>body{background:#000}</style></head><body><video id="m" src="${ocFpEsc(src)}" controls autoplay style="display:block;width:100%;height:100%;object-fit:contain"></video>${report}</body></html>`;
  if (kind === "audio") return `<!doctype html><html><head>${base}<style>body{padding:0 16px}</style></head><body><audio id="m" src="${ocFpEsc(src)}" controls autoplay style="width:100%"></audio>${report}</body></html>`;
  if (kind === "pdf") {
    const lib = asWebviewUri(URI.joinPath(ocFpPdfjsDir(), "pdf.lib.txt")).toString(true);
    const worker = asWebviewUri(URI.joinPath(ocFpPdfjsDir(), "pdf.worker.txt")).toString(true);
    return `<!doctype html><html><head><style>html,body{margin:0;background:#323639;color:#ddd;font:13px system-ui,sans-serif}#pages{display:flex;flex-direction:column;align-items:center;gap:12px;padding:14px 0}canvas{background:#fff;box-shadow:0 3px 12px rgba(0,0,0,.45);border-radius:2px}#msg{padding:24px;text-align:center}</style></head><body><div id="msg">正在加载 PDF…</div><div id="pages"></div>${OC_FP_WV_NAV_SCRIPT}<script type="module">
const msg=document.getElementById("msg"),pages=document.getElementById("pages");
try{
  const blobOf=async(u)=>URL.createObjectURL(new Blob([await (await fetch(u)).text()],{type:"text/javascript"}));
  const pdfjs=await import(await blobOf(${JSON.stringify(lib)}));
  pdfjs.GlobalWorkerOptions.workerSrc=await blobOf(${JSON.stringify(worker)});
  const data=new Uint8Array(await (await fetch(${JSON.stringify(src)})).arrayBuffer());
  const doc=await pdfjs.getDocument({data}).promise;
  msg.remove();
  window.__ocVsApi?.postMessage({type:"oc-fp-meta",meta:"共 "+doc.numPages+" 页"});
  const dpr=window.devicePixelRatio||1;
  for(let i=1;i<=doc.numPages;i++){
    const page=await doc.getPage(i);const w1=page.getViewport({scale:1}).width;
    const css=Math.min(window.innerWidth-36,980)/w1;const vp=page.getViewport({scale:css*dpr});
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
    options: { enableFindWidget: true, tryRestoreScrollPosition: false, retainContextWhenHidden: false },
    contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [dir, ocFpPdfjsDir()] },
    extension: void 0
  });
  webview.mountTo(body, win);
  webview.setHtml(html);
  return webview;
}

function ocFpIsBinary(bytes) {
  const n = Math.min(bytes.length, 8192);
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return true;
  return false;
}

function ocNormalizePlaylist(initialUri, rawList) {
  const out = [];
  const seen = new Set();
  const push = (item) => {
    const u = ocFpToUri(item);
    if (!u || !ocCanPreviewFile(u)) return;
    const k = ocFpUriKey(u);
    if (seen.has(k)) return;
    seen.add(k);
    out.push(u);
  };
  if (Array.isArray(rawList)) {
    for (const x of rawList) push(x);
  }
  const initKey = ocFpUriKey(initialUri);
  if (!seen.has(initKey)) {
    return { list: [initialUri], idx: 0 };
  }
  const idx = Math.max(0, out.findIndex((u) => ocFpUriKey(u) === initKey));
  return { list: out, idx };
}

async function ocShowFilePreview(accessor, arg, listArg) {
  const rawObj = arg && typeof arg === "object" && !URI.isUri(arg) && arg.uri ? arg : null;
  const uri0 = ocFpToUri(rawObj ? rawObj.uri : arg);
  const explicitList = listArg ?? rawObj?.list;
  if (!uri0) return false;
  const fileService = accessor.get(IFileService);
  const webviewService = accessor.get(IWebviewService);
  const notificationService = accessor.get(INotificationService);
  const commandService = accessor.get(ICommandService);

  const checkPreviewable = async (u) => {
    const p = u.path;
    if (OC_FP_IMAGE.test(p) || OC_FP_HTML.test(p) || OC_FP_VIDEO.test(p) || OC_FP_AUDIO.test(p) || OC_FP_PDF.test(p) || OC_FP_ZIP.test(p) || OC_FP_OFFICE.test(p)) {
      const st = await fileService.stat(u);
      if (st.isDirectory) return { ok: false };
      return { ok: true, stat: st };
    }
    if (OC_FP_BINARY.test(p)) return { ok: false, reason: "不是能直接预览的二进制文件类型" };
    const st = await fileService.stat(u);
    if (st.isDirectory) return { ok: false };
    const d = await fileService.readFile(u, { length: Math.min(st.size || OC_FP_TEXT_LIMIT, OC_FP_TEXT_LIMIT) });
    if (ocFpIsBinary(d.value.buffer)) return { ok: false, reason: "包含二进制内容，无法按文本预览" };
    return { ok: true, stat: st, data: d };
  };

  let firstCheck;
  try {
    firstCheck = await checkPreviewable(uri0);
  } catch (err) {
    try { notificationService.info(`「${ocFpBase(uri0)}」打不开（${err?.message || String(err)}）。`); } catch {}
    return true;
  }
  if (!firstCheck.ok) {
    if (firstCheck.reason) {
      try { notificationService.info(`「${ocFpBase(uri0)}」${firstCheck.reason}。中键点文件可在编辑器中打开。`); } catch {}
      return true;
    }
    return false;
  }

  ocFpClose();
  const win = (() => { try { return getActiveWindow() || mainWindow; } catch { return mainWindow; } })();
  const doc = win.document;
  ocFpEnsureStyle(doc);

  const { list: initList, idx: initIdx } = ocNormalizePlaylist(uri0, explicitList);
  const root = doc.createElement("div");
  root.className = "oc-fp-backdrop";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");

  const prevSide = doc.createElement("button");
  prevSide.type = "button";
  prevSide.className = "oc-fp-side-nav prev";
  prevSide.textContent = "\u2039";
  prevSide.title = "上一个文件 (← 或小键盘 4)";

  const nextSide = doc.createElement("button");
  nextSide.type = "button";
  nextSide.className = "oc-fp-side-nav next";
  nextSide.textContent = "\u203A";
  nextSide.title = "下一个文件 (→ 或小键盘 6)";

  const panel = doc.createElement("div");
  panel.className = "oc-fp-panel";
  const head = doc.createElement("div");
  head.className = "oc-fp-head";
  const extPill = doc.createElement("span");
  extPill.className = "oc-fp-ext-pill";
  const nm = doc.createElement("span");
  nm.className = "oc-fp-name";
  const metaSpan = doc.createElement("span");
  metaSpan.className = "oc-fp-meta";

  const navGroup = doc.createElement("div");
  navGroup.className = "oc-fp-nav-group";
  const prevHead = doc.createElement("button");
  prevHead.type = "button";
  prevHead.className = "oc-fp-nav-btn";
  prevHead.textContent = "‹";
  prevHead.title = "上一个文件 (← / 小键盘 4)";
  const counterEl = doc.createElement("span");
  counterEl.className = "oc-fp-counter";
  const nextHead = doc.createElement("button");
  nextHead.type = "button";
  nextHead.className = "oc-fp-nav-btn";
  nextHead.textContent = "›";
  nextHead.title = "下一个文件 (→ / 小键盘 6)";
  navGroup.append(prevHead, counterEl, nextHead);

  const hint = doc.createElement("span");
  hint.className = "oc-fp-hint";
  hint.textContent = "←/→ 切换 · Esc 关闭";

  const revealBtn = doc.createElement("button");
  revealBtn.type = "button";
  revealBtn.className = "oc-fp-icon-btn codicon codicon-folder-opened";
  revealBtn.title = "在资源管理器中定位";

  const besideBtn = doc.createElement("button");
  besideBtn.type = "button";
  besideBtn.className = "oc-fp-icon-btn codicon codicon-split-horizontal hidden";
  besideBtn.title = "固定到右侧分栏实时画布";

  const openEdBtn = doc.createElement("button");
  openEdBtn.type = "button";
  openEdBtn.className = "oc-fp-icon-btn codicon codicon-go-to-file";
  openEdBtn.title = "在编辑器中打开";

  const close = doc.createElement("button");
  close.className = "oc-fp-close";
  close.type = "button";
  close.textContent = "✕";
  close.title = "关闭 (Esc)";

  head.append(extPill, nm, metaSpan, navGroup, hint, besideBtn, revealBtn, openEdBtn, close);
  const body = doc.createElement("div");
  body.className = "oc-fp-body";
  panel.append(head, body);
  root.append(prevSide, panel, nextSide);

  const cur = { root, win, webview: null, disposeMsg: null, onKey: null, urls: [], list: initList, idx: initIdx, loadSeq: 0 };

  const syncNavVisibility = () => {
    const multi = cur.list.length > 1;
    navGroup.classList.toggle("hidden", !multi);
    for (const [button, available] of [[prevSide, cur.idx > 0], [prevHead, cur.idx > 0], [nextSide, cur.idx + 1 < cur.list.length], [nextHead, cur.idx + 1 < cur.list.length]]) {
      button.disabled = !available;
      button.style.display = available ? "" : "none";
    }
    if (multi) {
      counterEl.textContent = `${cur.idx + 1} / ${cur.list.length}`;
      hint.textContent = "←/→ 或小键盘 4/6 切换";
    } else {
      hint.textContent = "中键可在编辑器打开";
    }
  };
  syncNavVisibility();

  const navigate = (delta) => {
    const target = cur.idx + delta;
    if (target < 0 || target >= cur.list.length) return;
    cur.idx = target;
    syncNavVisibility();
    void renderActiveItem();
  };

  prevSide.addEventListener("click", (e) => { e.stopPropagation(); navigate(-1); });
  nextSide.addEventListener("click", (e) => { e.stopPropagation(); navigate(1); });
  prevHead.addEventListener("click", (e) => { e.stopPropagation(); navigate(-1); });
  nextHead.addEventListener("click", (e) => { e.stopPropagation(); navigate(1); });

  revealBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const u = cur.list[cur.idx];
    if (u) { try { void commandService.executeCommand("revealFileInOS", u); } catch {} }
  });
  besideBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const u = cur.list[cur.idx];
    if (u) { ocFpClose(); try { void commandService.executeCommand("opencode.openLivePreviewBeside", u); } catch {} }
  });
  openEdBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const u = cur.list[cur.idx];
    if (u) { ocFpClose(); try { void commandService.executeCommand("vscode.open", u); } catch {} }
  });

  cur.onKey = (e) => {
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation(); ocFpClose(); return;
    }
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "ArrowLeft" || e.code === "Numpad4" || (e.location === 3 && e.key === "4")) {
      if (cur.list.length > 1) { e.preventDefault(); e.stopPropagation(); navigate(-1); }
    } else if (e.key === "ArrowRight" || e.code === "Numpad6" || (e.location === 3 && e.key === "6")) {
      if (cur.list.length > 1) { e.preventDefault(); e.stopPropagation(); navigate(1); }
    }
  };
  win.addEventListener("keydown", cur.onKey, true);

  let downOnBackdrop = false;
  root.addEventListener("mousedown", (e) => { downOnBackdrop = e.target === root; });
  root.addEventListener("click", (e) => { if (e.target === root && downOnBackdrop) ocFpClose(); });
  close.addEventListener("click", () => ocFpClose());

  (doc.querySelector(".monaco-workbench") || doc.body).append(root);
  ocFpCurrent = cur;
  close.focus();

  const wireWebviewMessages = (isVideo) => {
    if (!cur.webview) return;
    try {
      cur.disposeMsg = cur.webview.onMessage((e) => {
        const m = e && (e.message ?? e);
        if (!m || ocFpCurrent !== cur) return;
        if (m.type === "oc-fp-nav") {
          if (m.dir === "close") ocFpClose();
          else if (m.dir === "prev") navigate(-1);
          else if (m.dir === "next") navigate(1);
        } else if (m.type === "oc-fp-meta" && m.meta) {
          metaSpan.textContent = m.meta;
        } else if (m.type === "oc-fp-size" && isVideo && m.w > 0 && m.h > 0) {
          const maxW = win.innerWidth * 0.84 - 2, maxH = win.innerHeight * 0.84 - 40;
          const k = Math.min(1, maxW / m.w, maxH / m.h);
          body.style.width = Math.round(m.w * k) + "px";
          body.style.height = Math.round(m.h * k) + "px";
        }
      });
    } catch {}
  };

  const renderActiveItem = async (preloaded) => {
    const seq = ++cur.loadSeq;
    ocFpCleanupItem(cur);
    body.replaceChildren();
    body.style.width = "";
    body.style.height = "";
    panel.className = "oc-fp-panel";
    const uri = cur.list[cur.idx];
    const name = ocFpBase(uri);
    const p = uri.path;
    const ext = ocFpExt(name);
    extPill.textContent = (ext || "file").toUpperCase();
    nm.textContent = name;
    nm.title = uri.scheme === "file" ? uri.fsPath : uri.toString(true);
    root.setAttribute("aria-label", name);
    metaSpan.textContent = "";
    besideBtn.classList.toggle("hidden", !OC_FP_HTML.test(p));

    const showMsg = (txt) => {
      body.replaceChildren();
      const m = doc.createElement("div");
      m.className = "oc-fp-msg";
      m.textContent = txt;
      body.append(m);
    };

    try {
      const chk = preloaded || await checkPreviewable(uri);
      if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
      if (!chk.ok) {
        showMsg(`「${name}」${chk.reason || "无法在此直接预览"}（可点右上角图标在编辑器或目录中打开）。`);
        return;
      }
      const stat = chk.stat;
      const sizeStr = stat?.size !== undefined ? ocFpFormatSize(stat.size) : "";
      metaSpan.textContent = sizeStr;

      if (OC_FP_IMAGE.test(p) && uri.scheme === "file") {
        panel.classList.add("oc-fp-media");
        const rawData = await fileService.readFile(uri);
        if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
        const mime = ext === "jpg" ? "image/jpeg" : ext === "ico" ? "image/x-icon" : ext === "svg" ? "image/svg+xml" : "image/" + ext;
        const src = URL.createObjectURL(new Blob([rawData.value.buffer], { type: mime }));
        cur.urls.push(src);
        const img = doc.createElement("img");
        img.className = "oc-fp-img";
        img.alt = name;
        const zoomPill = doc.createElement("div");
        zoomPill.className = "oc-fp-zoom-pill";
        zoomPill.textContent = "滚轮缩放 · 双击 1:1";
        let scale = 1, tx = 0, ty = 0, dragging = false, sx = 0, sy = 0;
        const applyTf = () => {
          img.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
          zoomPill.textContent = `${Math.round(scale * 100)}% · 滚轮缩放 · 双击还原`;
        };
        img.onload = () => {
          if (img.naturalWidth && img.naturalHeight) {
            metaSpan.textContent = `${img.naturalWidth}×${img.naturalHeight}${sizeStr ? " · " + sizeStr : ""}`;
          }
        };
        img.onerror = () => {
          panel.classList.remove("oc-fp-media");
          body.replaceChildren();
          cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, "image"), name, win);
          wireWebviewMessages(false);
        };
        body.onwheel = (we) => {
          we.preventDefault();
          const factor = we.deltaY < 0 ? 1.15 : 1 / 1.15;
          scale = Math.min(8, Math.max(0.25, scale * factor));
          if (Math.abs(scale - 1) < 0.04) { scale = 1; tx = 0; ty = 0; }
          applyTf();
        };
        body.ondblclick = () => {
          if (scale !== 1 || tx !== 0 || ty !== 0) { scale = 1; tx = 0; ty = 0; }
          else scale = 2;
          applyTf();
        };
        body.onmousedown = (me) => {
          if (me.button !== 0) return;
          dragging = true; sx = me.clientX - tx; sy = me.clientY - ty;
          body.classList.add("dragging");
          const onMv = (mv) => { if (!dragging) return; tx = mv.clientX - sx; ty = mv.clientY - sy; applyTf(); };
          const onUp = () => { dragging = false; body.classList.remove("dragging"); win.removeEventListener("mousemove", onMv); win.removeEventListener("mouseup", onUp); };
          win.addEventListener("mousemove", onMv);
          win.addEventListener("mouseup", onUp);
        };
        img.src = src;
        body.append(img, zoomPill);
        return;
      }

      if (OC_FP_VIDEO.test(p) || OC_FP_AUDIO.test(p)) {
        const isVideo = OC_FP_VIDEO.test(p);
        panel.classList.add(isVideo ? "oc-fp-wvmedia" : "oc-fp-audio");
        if (isVideo) { body.style.width = "680px"; body.style.height = "382px"; } else { body.style.height = "72px"; }
        cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, isVideo ? "video" : "audio"), name, win);
        wireWebviewMessages(isVideo);
        return;
      }

      if (OC_FP_HTML.test(p)) {
        const d = await fileService.readFile(uri);
        if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
        const rawText = d.value.toString();
        const lineCnt = rawText ? rawText.split(/\r?\n/).length : 0;
        if (lineCnt > 0) metaSpan.textContent = `${lineCnt} 行${sizeStr ? " · " + sizeStr : ""}`;
        const baseHref = asWebviewUri(ocFpDir(uri)).toString(true);
        let html;
        if (/\.svg$/i.test(p)) {
          const cleanHref = baseHref.endsWith("/") ? baseHref : baseHref + "/";
          html = `<!doctype html><html><head><meta charset="utf-8"><base href="${ocFpEsc(cleanHref)}">${OC_FP_WV_NAV_SCRIPT}<style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:transparent}svg{width:min(100%,92vw);height:min(100%,80vh);max-width:100%;max-height:100%}</style></head><body>${rawText}</body></html>`;
        } else {
          html = ocInjectHtmlBase(rawText, baseHref, OC_FP_WV_NAV_SCRIPT);
        }
        cur.webview = ocFpMountWebview(webviewService, body, uri, html, name, win);
        wireWebviewMessages(false);
        return;
      }

      if (OC_FP_PDF.test(p) || OC_FP_IMAGE.test(p)) {
        cur.webview = ocFpMountWebview(webviewService, body, uri, ocFpWebviewHtml(uri, OC_FP_PDF.test(p) ? "pdf" : "image"), name, win);
        wireWebviewMessages(false);
        return;
      }

      if (OC_FP_OFFICE.test(p)) {
        panel.classList.add("oc-fp-fit");
        const maxOfficeBytes = Math.min(stat?.size || 25 * 1024 * 1024, 30 * 1024 * 1024);
        const d = await fileService.readFile(uri, { length: maxOfficeBytes });
        if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
        const okOffice = await ocFpRenderOfficePreview(doc, body, metaSpan, ext, d.value.buffer, sizeStr, cur.urls);
        if (!okOffice) {
          showMsg(`「${name}」结构特殊无法内联解析（可点右上角图标在外部或编辑器中打开）。`);
        }
        return;
      }

      if (OC_FP_ZIP.test(p)) {
        panel.classList.add("oc-fp-fit");
        const totalSz = stat?.size || 0;
        const tailLen = totalSz > 0 ? Math.min(totalSz, 4 * 1024 * 1024) : 2 * 1024 * 1024;
        const sliceOffset = totalSz > tailLen ? totalSz - tailLen : 0;
        const d = await fileService.readFile(uri, sliceOffset > 0 ? { position: sliceOffset, length: tailLen } : { length: tailLen });
        if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
        const parsed = ocFpParseZipEntries(d.value.buffer, sliceOffset);
        if (!parsed || !parsed.entries.length) {
          showMsg(`压缩包 (${sizeStr}) — 无法直接读取内部目录头。`);
          return;
        }
        metaSpan.textContent = `共 ${parsed.totalEntries} 项${sizeStr ? " · " + sizeStr : ""}`;
        const tbl = doc.createElement("table");
        tbl.className = "oc-fp-table";
        const thead = doc.createElement("thead");
        const htr = doc.createElement("tr");
        for (const hLabel of ["#", "内部路径", "原始大小", "压缩后"]) {
          const th = doc.createElement("th");
          th.textContent = hLabel;
          htr.appendChild(th);
        }
        thead.appendChild(htr);
        const tb = doc.createElement("tbody");
        parsed.entries.forEach((en, i) => {
          const tr = doc.createElement("tr");
          const c0 = doc.createElement("td"); c0.textContent = String(i + 1);
          const c1 = doc.createElement("td"); c1.textContent = (en.isDir ? "📁 " : "📄 ") + en.name;
          const c2 = doc.createElement("td"); c2.textContent = en.isDir ? "—" : ocFpFormatSize(en.uncompSize);
          const c3 = doc.createElement("td"); c3.textContent = en.isDir ? "—" : ocFpFormatSize(en.compSize);
          tr.append(c0, c1, c2, c3);
          tb.appendChild(tr);
        });
        tbl.append(thead, tb);
        body.append(tbl);
        return;
      }

      panel.classList.add("oc-fp-fit");
      const rawData = chk.data || await fileService.readFile(uri, { length: OC_FP_TEXT_LIMIT });
      if (ocFpCurrent !== cur || cur.loadSeq !== seq) return;
      const text = rawData.value.toString();
      if (!text.length) { showMsg("（空文件）"); return; }

      if (OC_FP_CSV.test(p)) {
        const sep = /\.tsv$/i.test(p) ? "\t" : ",";
        const { rows, totalRows } = ocFpParseCsv(text, sep, 500);
        if (rows.length) {
          const cols = Math.max(...rows.map((r) => r.length));
          metaSpan.textContent = `${totalRows} 行 × ${cols} 列${sizeStr ? " · " + sizeStr : ""}`;
          const bar = doc.createElement("div");
          bar.className = "oc-fp-table-bar";
          const info = doc.createElement("span");
          info.style.cssText = "font-size:12px;color:var(--vscode-descriptionForeground)";
          info.textContent = `展示前 ${Math.max(0, rows.length - 1)} 行数据`;
          const filterInput = doc.createElement("input");
          filterInput.className = "oc-fp-table-filter";
          filterInput.placeholder = "输入关键词快速筛选行…";
          bar.append(info, filterInput);
          const tbl = doc.createElement("table");
          tbl.className = "oc-fp-table";
          const thead = doc.createElement("thead");
          const htr = doc.createElement("tr");
          htr.appendChild(doc.createElement("th")).textContent = "#";
          (rows[0] || []).forEach((h, ci) => {
            const th = doc.createElement("th");
            th.textContent = h || `列 ${ci + 1}`;
            htr.appendChild(th);
          });
          thead.appendChild(htr);
          const tbody = doc.createElement("tbody");
          const dataRows = rows.slice(1);
          const paintRows = (kw) => {
            tbody.replaceChildren();
            const q = kw.trim().toLowerCase();
            let shown = 0;
            dataRows.forEach((r, ri) => {
              if (q && !r.some((c) => String(c).toLowerCase().includes(q))) return;
              shown++;
              const tr = doc.createElement("tr");
              tr.appendChild(doc.createElement("td")).textContent = String(ri + 1);
              for (let ci = 0; ci < cols; ci++) {
                const td = doc.createElement("td");
                td.textContent = r[ci] ?? "";
                td.title = r[ci] ?? "";
                tr.appendChild(td);
              }
              tbody.appendChild(tr);
            });
            info.textContent = q ? `匹配 ${shown} / ${dataRows.length} 行` : `共 ${totalRows} 行 × ${cols} 列`;
          };
          paintRows("");
          filterInput.oninput = () => paintRows(filterInput.value);
          tbl.append(thead, tbody);
          body.append(bar, tbl);
          return;
        }
      }

      if (OC_FP_MD.test(p)) {
        try {
          const mdLines = text.split(/\r?\n/).length;
          metaSpan.textContent = `${mdLines} 行${sizeStr ? " · " + sizeStr : ""}`;
          const r = renderMarkdown({ value: text, isTrusted: false, supportHtml: false, supportThemeIcons: true }, { baseUrl: FileAccess.asBrowserUri(ocFpDir(uri)) });
          cur.mdDispose = r;
          const wrap = doc.createElement("div");
          wrap.className = "oc-fp-md";
          wrap.append(r.element);
          body.append(wrap);
          return;
        } catch {}
      }

      const lines = text.split(/\r?\n/);
      metaSpan.textContent = `${lines.length} 行${sizeStr ? " · " + sizeStr : ""}`;
      const codeWrap = doc.createElement("div");
      codeWrap.className = "oc-fp-code-wrap";
      const gutter = doc.createElement("div");
      gutter.className = "oc-fp-gutter";
      const maxShowLines = Math.min(lines.length, 4000);
      gutter.textContent = Array.from({ length: maxShowLines }, (_, i) => String(i + 1)).join("\n");
      const pre = doc.createElement("pre");
      pre.className = "oc-fp-code";
      const sliceTxt = maxShowLines < lines.length ? lines.slice(0, maxShowLines).join("\n") + "\n\n…（后略，可在编辑器打开完整文件）" : text;
      if (OC_FP_CODE.test(p) && sliceTxt.length <= 350000) {
        ocFpAppendHighlightedCode(doc, pre, sliceTxt);
      } else {
        pre.textContent = sliceTxt;
      }
      codeWrap.append(gutter, pre);
      body.append(codeWrap);
    } catch (err) {
      if (ocFpCurrent === cur && cur.loadSeq === seq) {
        showMsg("打不开这个文件：" + (err?.message || String(err)));
      }
    }
  };

  await renderActiveItem(firstCheck);
  return true;
}


var ocLiveCanvasEditors = /* @__PURE__ */ new Map();
async function ocOpenLivePreviewBeside(accessor, rawArg) {
  const uri = ocFpToUri(rawArg && typeof rawArg === "object" && !URI.isUri(rawArg) && rawArg.uri ? rawArg.uri : rawArg);
  if (!uri) return false;
  let webviewWorkbenchService = null;
  try { webviewWorkbenchService = accessor.get(IWebviewWorkbenchService); } catch {}
  if (!webviewWorkbenchService || typeof webviewWorkbenchService.openWebview !== "function") {
    return ocShowFilePreview(accessor, uri);
  }
  const fileService = accessor.get(IFileService);
  const key = ocFpUriKey(uri);
  const name = ocFpBase(uri);
  const dir = ocFpDir(uri);
  const buildLiveHtml = async () => {
    const raw = await fileService.readFile(uri);
    const rawHtml = raw.value.toString();
    const baseHref = asWebviewUri(dir).toString(true);
    const cleanHref = baseHref.endsWith("/") ? baseHref : baseHref + "/";
    if (/\.svg$/i.test(uri.path)) {
      return `<!doctype html><html><head><meta charset="utf-8"><base href="${ocFpEsc(cleanHref)}"><style>html,body{margin:0;width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:var(--vscode-editor-background,#18181b)}svg{width:100%;height:100%;max-width:100%;max-height:100%}</style></head><body>${rawHtml}</body></html>`;
    }
    return ocInjectHtmlBase(rawHtml, cleanHref);
  };
  try {
    const existing = ocLiveCanvasEditors.get(key);
    if (existing && !existing.isDisposed?.()) {
      existing.webview.setHtml(await buildLiveHtml());
      webviewWorkbenchService.revealWebview(existing, -2, true);
      return true;
    }
    const wvInput = webviewWorkbenchService.openWebview(
      {
        providedViewType: "opencode.liveCanvas",
        title: "实时预览 · " + name,
        options: { enableFindWidget: true, retainContextWhenHidden: true },
        contentOptions: { allowScripts: true, allowForms: true, localResourceRoots: [dir, ocFpPdfjsDir()] },
        extension: void 0
      },
      "opencode.liveCanvas",
      "实时预览 · " + name,
      void 0,
      { group: -2, preserveFocus: true }
    );
    ocLiveCanvasEditors.set(key, wvInput);
    wvInput.webview.setHtml(await buildLiveHtml());
    let reloadTimer = null;
    const sub = fileService.onDidFilesChange((e) => {
      if (!e.affects(dir)) return;
      if (reloadTimer) clearTimeout(reloadTimer);
      reloadTimer = setTimeout(async () => {
        reloadTimer = null;
        if (ocLiveCanvasEditors.get(key) !== wvInput) return;
        try { wvInput.webview.setHtml(await buildLiveHtml()); } catch {}
      }, 150);
    });
    wvInput.onWillDispose?.(() => {
      if (reloadTimer) clearTimeout(reloadTimer);
      sub.dispose();
      if (ocLiveCanvasEditors.get(key) === wvInput) ocLiveCanvasEditors.delete(key);
    });
    return true;
  } catch {
    return ocShowFilePreview(accessor, uri);
  }
}

CommandsRegistry.registerCommand(OC_FP_ID, (accessor, arg, listArg) => ocShowFilePreview(accessor, arg, listArg));
CommandsRegistry.registerCommand("opencode.openLivePreviewBeside", (accessor, arg) => ocOpenLivePreviewBeside(accessor, arg));
CommandsRegistry.registerCommand("opencode.closeFilePreview", () => ocFpClose());
var ocRendererSyncCache = { dstUri: "", dstMap: null, dstCommit: null, srcUri: "", srcMtime: -1, srcSize: -1, info: null };
async function ocRendererDiffReceipts(fileService, srcDirPath, dstDirPath) {
  const srcUri = URI.file(srcDirPath.replace(/[\\/]+$/, "") + "/OPENCODE-RELEASE.json");
  const dstUri = URI.file(dstDirPath.replace(/[\\/]+$/, "") + "/OPENCODE-RELEASE.json");
  const dstKey = dstUri.toString();
  if (!ocRendererSyncCache.dstMap || ocRendererSyncCache.dstUri !== dstKey) {
    const dstRaw = (await fileService.readFile(dstUri)).value.toString();
    const dstObj = JSON.parse(dstRaw);
    if (!Array.isArray(dstObj?.files)) return null;
    const m = new Map();
    for (const f of dstObj.files) {
      const k = String(f.path || f.rel || "").replaceAll("\\", "/");
      if (k) m.set(k, f);
    }
    ocRendererSyncCache.dstUri = dstKey;
    ocRendererSyncCache.dstMap = m;
    ocRendererSyncCache.dstCommit = dstObj.sourceCommit || null;
  }
  const srcStat = await fileService.stat(srcUri);
  const srcKey = srcUri.toString();
  if (ocRendererSyncCache.srcUri === srcKey && ocRendererSyncCache.srcMtime === srcStat.mtime && ocRendererSyncCache.srcSize === srcStat.size && ocRendererSyncCache.info && ocRendererSyncCache.dstUri === dstKey) {
    return ocRendererSyncCache.info;
  }
  const srcRaw = (await fileService.readFile(srcUri)).value.toString();
  const srcObj = JSON.parse(srcRaw);
  if (!Array.isArray(srcObj?.files)) return null;
  let changedFiles = 0, unchangedFiles = 0, copyBytes = 0, totalManagedFiles = 0;
  for (const meta of srcObj.files) {
    const relKey = String(meta?.path || meta?.rel || "").replaceAll("\\", "/");
    if (!relKey || relKey.toLowerCase() === "opencode-release.json") continue;
    totalManagedFiles++;
    const prev = ocRendererSyncCache.dstMap.get(relKey);
    if (prev && prev.sha256 === meta.sha256 && prev.bytes === meta.bytes) unchangedFiles++;
    else { changedFiles++; copyBytes += meta.bytes || 0; }
  }
  const info = {
    ok: true,
    sourceCommit: srcObj.sourceCommit || "unknown",
    previousCommit: ocRendererSyncCache.dstCommit,
    changedFiles,
    removedFiles: 0,
    unchangedFiles,
    totalManagedFiles,
    copyBytes
  };
  ocRendererSyncCache.srcUri = srcKey;
  ocRendererSyncCache.srcMtime = srcStat.mtime;
  ocRendererSyncCache.srcSize = srcStat.size;
  ocRendererSyncCache.info = info;
  return info;
}

registerAction2(class OpenCodeUpdateFromSourceAction extends Action2 {
  constructor() {
    super({
      id: "workbench.action.opencode.updateFromSource",
      title: { value: "\u66F4\u65B0\u5230\u6E90\u7801\u65B0\u7248\u2026", original: "Update from Source Build..." },
      icon: Codicon.sync,
      f1: true,
      menu: [
        { id: MenuId.GlobalActivity, group: "7_update", order: 0.5 },
        { id: MenuId.MenubarPreferencesMenu, group: "7_update", order: 0.5 }
      ]
    });
  }
  async run(accessor) {
    const commandService = accessor.get(ICommandService);
    const dialogService = accessor.get(IDialogService);
    const configService = accessor.get(IConfigurationService);
    const fileService = accessor.get(IFileService);
    // Warm up extension host in parallel without blocking modal display!
    void commandService.executeCommand("opencode.warmupSyncExternal").catch(() => {});
    try {
      let targetUri = FileAccess.asFileUri("");
      while (/[/\\](?:out|app|resources)$/i.test(targetUri.fsPath.replace(/[/\\]+$/, ""))) {
        targetUri = URI.joinPath(targetUri, "..");
      }
      const targetDir = targetUri.fsPath.replace(/[\\/]+$/, "");
      const defaultRepo = "E:\\OpenCode-Source";
      const repoRoot = String(configService.getValue("opencode.update.sourceRepoPath") || defaultRepo).trim().replace(/[\\/]+$/, "");
      const srcRuntimeDir = repoRoot + "\\opencode";
      if (srcRuntimeDir.toLowerCase() === targetDir.toLowerCase()) {
        let curCommit = "";
        try {
          const rj = JSON.parse((await fileService.readFile(URI.joinPath(targetUri, "OPENCODE-RELEASE.json"))).value.toString());
          curCommit = rj?.sourceCommit ? String(rj.sourceCommit).slice(0, 8) : "";
        } catch {}
        await dialogService.prompt({
          type: "info",
          message: "\u5F53\u524D\u7A97\u53E3\u8FD0\u884C\u7684\u6B63\u662F\u6E90\u7801\u6784\u5EFA\u7248\u672C\u8EAB",
          detail: `\u5F53\u524D\u8FDB\u7A0B\u76EE\u5F55\uFF1A${targetDir}${curCommit ? ` (commit ${curCommit})` : ""}\n\u65E0\u9700\u81EA\u6211\u540C\u6B65\u3002\u82E5\u9700\u5C06\u672C\u6E90\u7801\u65B0\u7248\u540C\u6B65\u5230\u5916\u90E8 E:\\opencode\uFF0C\u53EF\u5728 E:\\opencode \u7A97\u53E3\u4E2D\u70B9\u51FB\u672C\u6309\u94AE\u6216\u8FD0\u884C \u540C\u6B65\u66F4\u65B0\u5230\u8FD0\u884C\u7248.cmd\u3002`,
          buttons: [{ label: "\u786E\u5B9A", run: () => "ok" }]
        });
        return;
      }
      const info = await ocRendererDiffReceipts(fileService, srcRuntimeDir, targetDir);
      if (info) {
        if (!info.changedFiles && !info.removedFiles) {
          const resSame = await dialogService.prompt({
            type: "info",
            message: "\u5F53\u524D\u8FD0\u884C\u7248\u5DF2\u4E0E\u6E90\u7801\u65B0\u7248\u4E00\u81F4",
            detail: `\u9ED8\u8BA4\u6E90\u7801\u8DEF\u5F84\uFF1A${srcRuntimeDir}${info.sourceCommit ? `\n\u6E90\u7801\u63D0\u4EA4\uFF1A${String(info.sourceCommit).slice(0, 8)}` : ""}\n\u5F53\u524D\u8FD0\u884C\u76EE\u5F55\uFF1A${targetDir}\n\u6838\u9A8C\u53D7\u7BA1\u6587\u4EF6\uFF1A${info.totalManagedFiles || info.unchangedFiles} \u4E2A\u5168\u90E8\u4E00\u81F4\uFF080 \u4E2A\u5F85\u66F4\u65B0\uFF09\u3002`,
            buttons: [
              { label: "\u786E\u5B9A", run: () => "ok" },
              { label: "\u66F4\u6539\u6E90\u7801\u8DEF\u5F84\u2026", run: () => "change" }
            ],
            cancelButton: true
          });
          if (resSame.result === "change") {
            const changed = await commandService.executeCommand("opencode.selectSourceRepoFolder");
            if (changed) return this.run(accessor);
          }
          return;
        }
        const resUpd = await dialogService.prompt({
          type: "info",
          message: "\u786E\u8BA4\u4ECE\u6E90\u7801\u65B0\u7248\u66F4\u65B0 OpenCode \u5E76\u91CD\u542F\u5417\uFF1F",
          detail: `\u6E90\u7801\u65B0\u7248\u8DEF\u5F84\uFF1A${srcRuntimeDir}${info.sourceCommit ? ` (commit ${String(info.sourceCommit).slice(0, 8)})` : ""}\n\u5F53\u524D\u8FD0\u884C\u76EE\u5F55\uFF1A${targetDir}\n\u672C\u6B21\u53D8\u66F4\u660E\u7EC6\uFF1A\u65B0\u589E/\u66F4\u65B0 ${info.changedFiles} \u4E2A\u6587\u4EF6\uff08\u5171 ${((info.copyBytes || 0) / 1024 / 1024).toFixed(1)} MB\uff09\n\u6570\u636E\u5B89\u5168\u4FDD\u969C\uFF1A\u5386\u53F2\u5BF9\u8BDD\u3001\u8BBE\u7F6E\u3001\u5BC6\u94A5\u4E0E MCP/Skill \u6570\u636E 100% \u539F\u6837\u4FDD\u7559\uff0c\u5931\u8D25\u81EA\u52A8\u56DE\u6EDA\u3002`,
          buttons: [
            { label: "\u786E\u8BA4\u66F4\u65B0\u5E76\u91CD\u542F", run: () => "confirm" },
            { label: "\u66F4\u6539\u6E90\u7801\u8DEF\u5F84\u2026", run: () => "change" }
          ],
          cancelButton: true
        });
        if (resUpd.result === "change") {
          const changed = await commandService.executeCommand("opencode.selectSourceRepoFolder");
          if (changed) return this.run(accessor);
          return;
        }
        if (resUpd.result !== "confirm") return;
        return commandService.executeCommand("opencode.syncExternalRuntime", { skipConfirm: true, wsFolder: repoRoot });
      }
    } catch {}
    return commandService.executeCommand("opencode.syncExternalRuntime");
  }
});

var ocFpInsta = null;
var OcFilePreviewContribution = class {
  static { this.ID = "workbench.contrib.opencodeFilePreview"; }
  constructor(instantiationService) {
    ocFpInsta = instantiationService;
    setTimeout(() => {
      try {
        instantiationService.invokeFunction((acc) => {
          const fs2 = acc.get(IFileService), cfg2 = acc.get(IConfigurationService);
          let tUri = FileAccess.asFileUri(""); while (/[/\\](?:out|app|resources)$/i.test(tUri.fsPath.replace(/[/\\]+$/, ""))) tUri = URI.joinPath(tUri, ".."); const tDir = tUri.fsPath.replace(/[\\/]+$/, "");
          const rRoot = String(cfg2.getValue("opencode.update.sourceRepoPath") || "E:\\OpenCode-Source").trim().replace(/[\\/]+$/, "");
          if ((rRoot + "\\opencode").toLowerCase() !== tDir.toLowerCase()) {
            void ocRendererDiffReceipts(fs2, rRoot + "\\opencode", tDir).catch(() => {});
          }
        });
      } catch {}
    }, 500);
  }
};
OcFilePreviewContribution = __decorateClass([__decorateParam(0, IInstantiationService)], OcFilePreviewContribution);
registerWorkbenchContribution2(OcFilePreviewContribution.ID, OcFilePreviewContribution, WorkbenchPhase.BlockRestore);

function ocPreviewFile(arg, listArg) {
  const rawObj = arg && typeof arg === "object" && !URI.isUri(arg) && arg.uri ? arg : null;
  const uri = ocFpToUri(rawObj ? rawObj.uri : arg);
  if (!ocFpInsta || !uri) return false;
  ocFpInsta.invokeFunction((accessor) => ocShowFilePreview(accessor, uri, listArg ?? rawObj?.list)).catch?.((err) => { try { console.error("[OpenCode FilePreview]", err); } catch {} });
  return true;
}

function ocFpIsPlainOpen(ev) {
  if (!ev) return true;
  if (typeof ev.button === "number") return ev.button === 0 && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey;
  return true;
}

export { OC_FP_ID, ocCanPreviewFile, ocShowFilePreview, ocFpToUri, ocPreviewFile, ocFpIsPlainOpen, ocFpParseCsv, ocFpParseZipEntries, ocFpHighlightCodeHtml, ocFpAppendHighlightedCode, ocInjectHtmlBase };

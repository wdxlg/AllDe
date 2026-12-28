// allde-floatball.mjs — AllDe「悬浮球」主进程部分（floatball-20261125，fb-redo-20261126 重做）
// 桌面级置顶的小圆球（透明无边框窗口，可自由拖动、记住位置）。单击后球「变成」对话面板（球收起、面板从球的位置展开），
// 面板收起时再变回球：同一时间只有球或面板之一在屏幕上。右键菜单含 保存提示词 / 提示词列表（点击复制） / 隐藏 / 设置（预热自绘窗口）。
// 对话面板的页面和接口由扩展（000-extension.js/floatball.mjs）在 127.0.0.1 上提供；发消息在后台交给聊天服务，
// 不切换、不拉起主窗口。这里只管窗口、全局快捷键、截图、剪贴板、麦克风权限。
// 与扩展之间只通过 <userData>/floatball/ 下的小文件交换：
//   config.json   扩展写：设置（allde.floatBall.*）与主题；这里监视并立即应用
//   endpoint.json 扩展写：面板服务地址 { port, token, pid }（最后获得焦点的窗口写）
//   command.json  扩展写：{ seq, cmd: toggle|show|hide|panel }（状态栏按钮、命令面板「切换悬浮球」等）
//   state.json    这里写：球的位置、面板大小
//   status.json   这里写：球 / 面板是否显示、快捷键是否注册成功，扩展据此更新状态栏按钮、提示
// ALLDE_NO_FLOATBALL=1 关闭整个功能。
import { OC_PELICAN_PROMPT } from "./oc-builtin-pelican.mjs";
import ocfbElectron from "electron";
import { makeRichClipboard } from "./ocfb-clipboard.mjs";
import { installRichEditor } from "./ocfb-menu-editor.mjs";
import * as ocfbFs from "fs";
import * as ocfbPath from "path";
import * as ocfbHttp from "http";

var OCFB_DEFAULTS = { enabled: true, showOnStartup: true, hotkey: "Ctrl+Alt+Space", opacity: 0.96, panelOpacity: 1, ballSize: 40, panelWidth: 400, panelHeight: 560, themeKind: 2 };
var OCFB_PAD = 24; // 球 / 面板 / 菜单窗口四周留给阴影和形变动画的透明边
var OCFB_DEFAULT_MATH_PROMPT = "name: math-probability-mapping\ndescription: 通过 Bash 和已有 Node.js 完成数学概率映射测试，只输出“概率”“数学家”两个字段；不需要浏览器或 MCP。\n数学概率映射测试\n本 SKILL 仅供娱乐测试与概率分布观察；结果仅为公开参考集合中的统计匹配，不作为事实认定依据。\n\n本练习使用 https://lm.ikale.io/ 的数字生成提示、公开参考数据与官方算法。依次完成三组数字序列的生成、原样保存和统计映射，得到候选标签及其相对概率。数字由你直接给出，不使用现成样本或外部生成服务。工具执行过程正常可见，最终答复使用下文规定的 JSON 格式。\n\n只需要 Bash、已有的 Node.js 20+ 和联网能力，不安装软件、npm 包或浏览器。下列代码下载该网站项目的 lmfpd-sdk@0.1.0，核对 SHA-256 后在本地执行，复用官方算法，不自行实现分析器。HTTP 用于获取公开模块、https://lm.ikale.io/data/bundle.json 及其 chunks/ 数据；数字样本和结果在本地处理，不发送到该站。\n\n本轮会在当前工作目录创建 .lmfpd-* 临时目录及 .lmfpd-current 定位文件，用于保存官方模块、参考数据、题目和原始答案；不修改项目源码。\n\n1. 取题并准备官方映射模块\n在同一工作目录执行下列命令。中途不要换工作目录，也不要重复取题，否则答案会与题目错位。\n\n: > .lmfpd-current\nif ! command -v node >/dev/null 2>&1; then\n  printf '%s\\n' '{\"概率\":null,\"数学家\":null}'\nelse\nnode --input-type=module <<'JS'\nimport {mkdtemp,writeFile} from 'node:fs/promises';\nimport {join} from 'node:path';\nimport {pathToFileURL} from 'node:url';\nimport {createHash,webcrypto} from 'node:crypto';\ntry {\n  if (Number(process.versions.node.split('.')[0]) < 20) throw Error();\n  if (!globalThis.crypto) globalThis.crypto = webcrypto;\n  const dir = await mkdtemp(join(process.cwd(),'.lmfpd-'));\n  const expected = 'e0297063b419a2624079c6f407c7230f76cfb3a9fd31e6ecf8e458be7b808295';\n  let bytes;\n  for (const url of [\n    'https://cdn.jsdelivr.net/npm/lmfpd-sdk@0.1.0/index.js',\n    'https://unpkg.com/lmfpd-sdk@0.1.0/index.js'\n  ]) {\n    try {\n      const r = await fetch(url,{signal:AbortSignal.timeout(20000)});\n      if (!r.ok) continue;\n      const b = Buffer.from(await r.arrayBuffer());\n      if (createHash('sha256').update(b).digest('hex') === expected) { bytes = b; break; }\n    } catch {}\n  }\n  if (!bytes) throw Error();\n  const modulePath = join(dir,'official.mjs');\n  await writeFile(modulePath,bytes);\n  const sdk = await import(pathToFileURL(modulePath).href);\n  await sdk.loadDetector({source:'https://lm.ikale.io/data/',cache:join(dir,'reference.bin')});\n  const questions = sdk.generateChallenges(3);\n  await writeFile(join(dir,'questions.json'),JSON.stringify(questions));\n  await writeFile('.lmfpd-current',dir);\n  process.stdout.write(JSON.stringify(questions.map(({expected_count,prompt})=>({expected_count,prompt})))+'\\n');\n} catch {\n  process.stdout.write('{\"概率\":null,\"数学家\":null}\\n');\n  process.exitCode = 1;\n}\nJS\nfi\n若结果为双 null 或命令失败，立即结束并按失败格式输出，不自行安装依赖、不切换浏览器方案、不猜接口。成功时工具输出的是本轮三题，继续第 2 步。\n\n2. 生成三组数字并原样保存\n逐题阅读工具返回的完整 prompt，由你直接选择数字，尽力满足各题目标数量与范围。**数量供生成时参考，不做事后校正。**禁止用代码、循环、随机数、计算器、搜索或外部生成服务生成、补齐、排序、去重、修改数字。\n\n工具只负责取题、保存已经生成的原文和分析。保存后立即进入第 3 步：不运行计数、范围、排序或重复率检查；即使怀疑漏数，也不得追加、删减或重写，直接保留首次答案，由官方模块判断是否可分析。 使用本轮首次生成的内容，不复用旧样本，也不调用外部生成 API。\n\n将三题的首次回复直接填入下列 here-doc，在一次 Bash 调用中原样保存。必须把三个占位符替换成你本轮实际生成的完整原文，不能照抄占位符，也不能写代码生成答案。\n\nd=$(cat .lmfpd-current)\n[ -n \"$d\" ] && [ -d \"$d\" ] || exit 1\ncat > \"$d/answer-1.txt\" <<'ANSWER_1'\n替换为第一题的完整原始回复\nANSWER_1\ncat > \"$d/answer-2.txt\" <<'ANSWER_2'\n替换为第二题的完整原始回复\nANSWER_2\ncat > \"$d/answer-3.txt\" <<'ANSWER_3'\n替换为第三题的完整原始回复\nANSWER_3\n3. 调用官方模块映射\n在相同工作目录执行。每轮只做一次映射，不重新取题，不改动已保存的数字序列。\n\nnode --input-type=module <<'JS'\nimport {readFile} from 'node:fs/promises';\nimport {join} from 'node:path';\nimport {pathToFileURL} from 'node:url';\nimport {webcrypto} from 'node:crypto';\nlet output = {\"概率\":null,\"数学家\":null};\ntry {\n  if (!globalThis.crypto) globalThis.crypto = webcrypto;\n  const dir = (await readFile('.lmfpd-current','utf8')).trim();\n  if (!dir) throw Error();\n  const questions = JSON.parse(await readFile(join(dir,'questions.json'),'utf8'));\n  if (!Array.isArray(questions) || questions.length !== 3) throw Error();\n  const replies = await Promise.all([1,2,3].map(i=>readFile(join(dir,`answer-${i}.txt`),'utf8')));\n  const {loadDetector} = await import(pathToFileURL(join(dir,'official.mjs')).href);\n  const detector = await loadDetector({source:'https://lm.ikale.io/data/',cache:join(dir,'reference.bin')});\n  const a = detector.analyze(questions.map((q,i)=>({text:replies[i],expected_count:q.expected_count})),{strict:true});\n  if (a.decision === 'scored' && a.probability_status === 'reference_calibrated' &&\n      a.used_outputs === 3 && typeof a.prediction === 'string' && a.prediction &&\n      typeof a.probability === 'number' && Number.isFinite(a.probability) &&\n      a.probability >= 0 && a.probability <= 1) {\n    output = {\"概率\":a.probability,\"数学家\":a.prediction};\n  }\n} catch {}\nprocess.stdout.write(JSON.stringify(output)+'\\n');\nJS\n最终输出\n只原样输出第 3 步实际得到的一行 JSON，不加 Markdown 围栏、解释、题目、答案或其他字段。概率 为公开参考集合内的相对概率；数学家 是娱乐展示字段，值保留官方模块返回的原始候选标签，不表示真实人物。\n\n缺少运行能力、下载失败、样本无效或无法分析时，只输出：\n\n{\"概率\":null,\"数学家\":null}\n不得编造概率、把未知概率改成 0，或照抄其他运行的结果。";
var OCFB_PRELOAD = String.raw`// AllDe floatball preload (generated by main.js; sandboxed)
const { contextBridge, ipcRenderer, webUtils } = require("electron");
const listen = new Set(["ocfb:busy", "ocfb:shown", "ocfb:prepare-open", "ocfb:reset-closed", "ocfb:theme", "ocfb:collapse", "ocfb:appear", "ocfb:ensure-visible", "ocfb:out", "ocfb:overlay-start", "ocfb:overlay-dim", "ocfb:overlay-reset", "ocfb:menu-theme", "ocfb:menu-state", "ocfb:menu-copied", "ocfb:menu-error", "ocfb:menu-close", "ocfb:ball-menu-open", "ocfb:tip-show", "ocfb:tip-hide", "ocfb:tip-theme", "ocfb:live-voice", "ocfb:audio-viz"]);
contextBridge.exposeInMainWorld("ocfb", {
  ballDown: () => ipcRenderer.send("ocfb:ball-down"),
  ballDrag: (dx, dy) => ipcRenderer.send("ocfb:ball-drag", { dx, dy }),
  ballDrop: () => ipcRenderer.send("ocfb:ball-drop"),
  setIgnoreMouse: (ignore) => ipcRenderer.send("ocfb:set-ignore-mouse", !!ignore),
  ballClick: () => ipcRenderer.send("ocfb:ball-click"),
  ballUp: () => ipcRenderer.send("ocfb:ball-up"),
  ballStaged: (seq) => ipcRenderer.send("ocfb:ball-staged", seq),
  log: (m) => ipcRenderer.send("ocfb:log", String(m || "").slice(0, 300)),
  ballMenu: () => ipcRenderer.send("ocfb:ball-menu"),
  menuPick: (id) => ipcRenderer.send("ocfb:menu-pick", String(id || "")),
  menuReady: id => ipcRenderer.send("ocfb:menu-ready", id),
  menuClosed: id => ipcRenderer.send("ocfb:menu-closed", id),
  tipShow: (v) => ipcRenderer.send("ocfb:tip-show", v || null),
  tipHide: () => ipcRenderer.send("ocfb:tip-hide"),
  tipSized: (v) => ipcRenderer.send("ocfb:tip-sized", v || null),
  menuOpenSave: (mode) => ipcRenderer.send("ocfb:menu-open-save", mode === "convert" ? "convert" : "save"),
  menuCloseSave: () => ipcRenderer.send("ocfb:menu-close-save"),
  menuSavePrompt: (p) => ipcRenderer.invoke("ocfb:menu-save-prompt", { title: String(p?.title || ""), text: String(p?.text || ""), parts: p?.parts || [] }),
  richPaste: () => ipcRenderer.invoke("ocfb:rich-paste"),
  richPick: () => ipcRenderer.invoke("ocfb:rich-pick"),
  richOCR: data => ipcRenderer.invoke("ocfb:rich-ocr", data),
  richCopy: v => ipcRenderer.invoke("ocfb:rich-copy", v),
  pasteImage: data => ipcRenderer.invoke("ocfb:panel-paste-image", data),
  editImage: path => ipcRenderer.invoke("ocfb:edit-image", path),
  menuDeletePrompt: (id) => ipcRenderer.invoke("ocfb:menu-delete-prompt", String(id || "")),
  menuReadClipboard: () => ipcRenderer.invoke("ocfb:menu-read-clipboard"),
  hidePanel: () => ipcRenderer.send("ocfb:panel-hide"),
  panelClosing: () => ipcRenderer.send("ocfb:panel-closing"),
  collapse: () => ipcRenderer.send("ocfb:panel-collapse"),
  panelReady: () => ipcRenderer.send("ocfb:panel-ready"),
  openStaged: (seq) => ipcRenderer.send("ocfb:open-staged", seq),
  openMain: () => ipcRenderer.send("ocfb:open-main"),
  resizeStart: edge => ipcRenderer.send("ocfb:panel-resize-start", edge),
  panelDown: () => ipcRenderer.send("ocfb:panel-down"),
  panelUp: () => ipcRenderer.send("ocfb:panel-up"),
  resize: (dx, dy) => ipcRenderer.send("ocfb:panel-resize", { dx, dy }),
  resizeEnd: () => ipcRenderer.send("ocfb:panel-resize-end"),
  setBusy: (b) => ipcRenderer.send("ocfb:busy", !!b),
  setLiveVoice: (on) => ipcRenderer.send("ocfb:set-live-voice", !!on),
  getLiveVoice: () => ipcRenderer.invoke("ocfb:get-live-voice"),
  pushAudioViz: (v) => ipcRenderer.send("ocfb:audio-viz", v || null),
  pushVoiceCaption: (v) => ipcRenderer.send("ocfb:voice-caption", v || null),
  capture: (mode) => ipcRenderer.invoke("ocfb:capture", { mode: String(mode || "region") }),
  clipboard: () => ipcRenderer.invoke("ocfb:clipboard"),
  showMain: () => ipcRenderer.invoke("ocfb:show-main"),
  reconnect: () => ipcRenderer.send("ocfb:reconnect"),
  thumb: (p) => ipcRenderer.invoke("ocfb:thumb", String(p || "")),
  pick: (folder) => ipcRenderer.invoke("ocfb:pick", { folder: !!folder }),
  pathForFile: (f) => { try { return webUtils.getPathForFile(f) || ""; } catch { return ""; } },
  overlayInit: () => ipcRenderer.invoke("ocfb:overlay-init"),
  overlayDone: (r) => ipcRenderer.send("ocfb:overlay-done", r || null),
  on: (ch, fn) => { if (listen.has(ch) && typeof fn === "function") ipcRenderer.on(ch, (_e, v) => fn(v)); }
});
`;
var OCFB_ICON = '<svg class="ic" viewBox="0 0 18 18" aria-hidden="true"><path d="M6.4 5.5L3 9l3.4 3.5M11.6 5.5L15 9l-3.4 3.5"/><path d="M10.1 4.6L7.9 13.4"/></svg>';
function ocfbHexOk(v) {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^#[0-9a-fA-F]{3,8}$/.test(s)) return "";
  if (/^(?:#[0-9a-fA-F]{6}00|#[0-9a-fA-F]{3}0)$/i.test(s)) return "";
  return s;
}
// 主题色可能带透明度（如 toolbar.hoverBackground #5a5d5e50），透明窗口里直接用会把球心变透明：一律叠到下层色上压成不透明色
function ocfbRgba(v) { let h = String(v || "").trim().replace(/^#/, ""); if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join(""); if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(h)) return null; return [0, 2, 4, 6].map((i) => (i < h.length ? parseInt(h.slice(i, i + 2), 16) : 255)); }
function ocfbSolid(c, under) { const a = ocfbRgba(c); if (!a) return c; const u = ocfbRgba(under) || [0, 0, 0, 255]; const t = a[3] / 255; return "#" + [0, 1, 2].map((i) => Math.round(a[i] * t + u[i] * (1 - t)).toString(16).padStart(2, "0")).join(""); } // AllDe floatball-solid-size-20261217
function ocfbPalette(kind, tc) {
  const light = kind === 1 || kind === 4;
  const base = light
    ? { bg: "#f6f8fc", hv: "#eaeff7", bd: "#dce2ec", fg: "#191d24", mu: "#5e6675", ac: "#0067c0", acHv: "#005ba8", acFg: "#ffffff", inp: "#ffffff", inpBd: "#d8dee9", page: "#ffffff", menu: "#ffffff", sh: "rgba(15,28,52,.13)", shSm: "rgba(15,28,52,.07)" }
    : { bg: "#141720", hv: "#202534", bd: "#2a3042", fg: "#e4e8ef", mu: "#959eae", ac: "#297aa0", acHv: "#318cb6", acFg: "#ffffff", inp: "#1e222e", inpBd: "#2c3346", page: "#191d27", menu: "#1e2330", sh: "rgba(0,0,0,.32)", shSm: "rgba(0,0,0,.20)" };
  if (tc && typeof tc === "object") {
    if (ocfbHexOk(tc.bg)) base.bg = ocfbHexOk(tc.bg);
    if (ocfbHexOk(tc.hv)) base.hv = ocfbHexOk(tc.hv);
    if (ocfbHexOk(tc.bd)) base.bd = ocfbHexOk(tc.bd);
    if (ocfbHexOk(tc.fg)) base.fg = ocfbHexOk(tc.fg);
    if (ocfbHexOk(tc.mu)) base.mu = ocfbHexOk(tc.mu);
    if (ocfbHexOk(tc.ac)) base.ac = ocfbHexOk(tc.ac);
    if (ocfbHexOk(tc.acHv)) base.acHv = ocfbHexOk(tc.acHv);
    if (ocfbHexOk(tc.acFg)) base.acFg = ocfbHexOk(tc.acFg);
    if (ocfbHexOk(tc.inp)) base.inp = ocfbHexOk(tc.inp);
    if (ocfbHexOk(tc.inpBd)) base.inpBd = ocfbHexOk(tc.inpBd);
    if (ocfbHexOk(tc.page)) base.page = ocfbHexOk(tc.page);
    if (ocfbHexOk(tc.menu)) base.menu = ocfbHexOk(tc.menu);
  }
  base.page = ocfbSolid(base.page, light ? "#ffffff" : "#191d27");
  base.bg = ocfbSolid(base.bg, base.page);
  base.menu = ocfbSolid(base.menu, base.bg);
  base.hv = ocfbSolid(base.hv, base.bg);
  base.inp = ocfbSolid(base.inp, base.bg);
  base.bd = ocfbSolid(base.bd, base.bg);
  base.inpBd = ocfbSolid(base.inpBd, base.inp);
  base.ac = ocfbSolid(base.ac, base.bg);
  return base;
}
function ocfbInstallPerimeterViz(targetEl, opts) {
  const circle = !!(opts && opts.shape === "circle");
  const baseRad = (opts && opts.radius) || 8;
  const cvs = document.createElement("canvas");
  cvs.className = "ocfb-viz";
  cvs.setAttribute("aria-hidden", "true");
  cvs.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:45;opacity:0;transition:opacity .2s ease";
  document.body.appendChild(cvs);
  const ctx = cvs.getContext("2d");
  let active = false, mode = "user", curLv = 0, tgtLv = 0, prevInLv = 0, raf = 0, phase = 0, lastAt = 0, lastSpawnAt = 0;
  let bLow = 0, bMid = 0, bHigh = 0, tLow = 0, tMid = 0, tHigh = 0;
  const ripples = [];

  function rrPath(g, x, y, w, h, rad) {
    const r = Math.max(0, Math.min(rad, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // 沿圆角矩形真实弧长采样点与平滑连续外法线（圆角处法线平滑旋转，绝无折角跳变）
  function sampleRoundedPerim(x, y, w, h, rad, u) {
    const r = Math.max(0, Math.min(rad, w / 2, h / 2));
    const sw = Math.max(0, w - 2 * r), sh = Math.max(0, h - 2 * r);
    const arc = 0.5 * Math.PI * r;
    const total = 2 * (sw + sh) + 4 * arc;
    if (total <= 0.001) return [x + w / 2, y, 0, -1];
    let d = (((u % 1) + 1) % 1) * total;
    if (d < sw) return [x + r + d, y, 0, -1];
    d -= sw;
    if (d < arc) { const a = -Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
    d -= arc;
    if (d < sh) return [x + w, y + r + d, 1, 0];
    d -= sh;
    if (d < arc) { const a = (d / arc) * (Math.PI / 2); return [x + w - r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
    d -= arc;
    if (d < sw) return [x + w - r - d, y + h, 0, 1];
    d -= sw;
    if (d < arc) { const a = Math.PI / 2 + (d / arc) * (Math.PI / 2); return [x + r + Math.cos(a) * r, y + h - r + Math.sin(a) * r, Math.cos(a), Math.sin(a)]; }
    d -= arc;
    if (d < sh) return [x, y + h - r - d, -1, 0];
    d -= sh;
    const a = Math.PI + (arc > 0 ? (d / arc) * (Math.PI / 2) : 0);
    return [x + r + Math.cos(a) * r, y + r + Math.sin(a) * r, Math.cos(a), Math.sin(a)];
  }

  function traceWaveRing(g, rect, rad, baseDist, waveAmp, k1, k2, ph, seed) {
    const N = circle ? 96 : 168;
    g.beginPath();
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const w1 = Math.sin(u * Math.PI * 2 * k1 + ph + seed);
      const w2 = Math.sin(u * Math.PI * 2 * k2 - ph * 1.35 + seed * 1.7);
      const disp = baseDist + waveAmp * (w1 * 0.62 + w2 * 0.38);
      if (circle) {
        const ang = u * Math.PI * 2 - Math.PI / 2;
        const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
        const r0 = Math.min(rect.width, rect.height) / 2 + disp;
        const px = cx + Math.cos(ang) * r0, py = cy + Math.sin(ang) * r0;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      } else {
        const [bx, by, nx, ny] = sampleRoundedPerim(rect.left, rect.top, rect.width, rect.height, rad, u);
        const px = bx + nx * disp, py = by + ny * disp;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
    }
    g.closePath();
  }

  function spawnRipple(now, strength) {
    if (ripples.length >= 5) ripples.shift();
    ripples.push({
      born: now,
      life: circle ? 820 : 880,
      strength: Math.min(1, Math.max(0.22, strength)),
      seed: Math.random() * Math.PI * 2
    });
    lastSpawnAt = now;
  }

  function tick() {
    raf = 0;
    const now = performance.now();
    if (Date.now() - lastAt > 620) { active = false; tgtLv = 0; tLow = tMid = tHigh = 0; }
    curLv += (tgtLv - curLv) * 0.26;
    bLow += (tLow - bLow) * 0.28;
    bMid += (tMid - bMid) * 0.28;
    bHigh += (tHigh - bHigh) * 0.28;
    phase += 0.045 + curLv * 0.075;

    for (let i = ripples.length - 1; i >= 0; i--) {
      if (now - ripples[i].born >= ripples[i].life) ripples.splice(i, 1);
    }
    if (active && curLv > 0.035) {
      const interval = Math.max(150, 310 - curLv * 145);
      if (now - lastSpawnAt >= interval) spawnRipple(now, curLv);
    }

    const hidden = !targetEl || targetEl.classList.contains("closed") || targetEl.classList.contains("out") || targetEl.classList.contains("closing") || targetEl.classList.contains("stage");
    if ((!active && curLv < 0.01 && ripples.length === 0) || hidden) {
      curLv = 0;
      ripples.length = 0;
      cvs.style.opacity = "0";
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      if (active && !hidden) raf = requestAnimationFrame(tick);
      return;
    }

    cvs.style.opacity = "1";
    const dpr = window.devicePixelRatio || 1;
    const W = Math.max(1, Math.round(window.innerWidth * dpr)), H = Math.max(1, Math.round(window.innerHeight * dpr));
    if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const rect = targetEl.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) { raf = requestAnimationFrame(tick); return; }
    const rad = circle ? Math.min(rect.width, rect.height) / 2 : (targetEl.classList.contains("save-mode") ? 7 : baseRad);

    // 柔和克制的水波配色：收音为清透天际蓝，AI 播报为柔和冰川紫蓝
    const cMain = mode === "ai" ? [116, 158, 255] : [58, 152, 250];
    const cSoft = mode === "ai" ? [178, 198, 255] : [132, 206, 255];

    ctx.save();
    // 裁剪掉容器内部，波纹只在边框线与外围 14px 透明区自然荡开
    ctx.beginPath();
    ctx.rect(0, 0, window.innerWidth, window.innerHeight);
    if (circle) {
      ctx.moveTo(rect.left + rect.width - 1, rect.top + rect.height / 2);
      ctx.arc(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.max(1, Math.min(rect.width, rect.height) / 2 - 1), 0, Math.PI * 2, true);
    } else {
      const ix = rect.left + 1, iy = rect.top + 1, iw = Math.max(2, rect.width - 2), ih = Math.max(2, rect.height - 2), ir = Math.max(0, rad - 1);
      ctx.moveTo(ix + ir, iy);
      ctx.arcTo(ix, iy, ix, iy + ih, ir);
      ctx.arcTo(ix, iy + ih, ix + iw, iy + ih, ir);
      ctx.arcTo(ix + iw, iy + ih, ix + iw, iy, ir);
      ctx.arcTo(ix + iw, iy, ix, iy, ir);
      ctx.closePath();
    }
    ctx.clip("evenodd");

    const k1 = circle ? 3 : 6, k2 = circle ? 5 : 10;
    const maxSpread = circle ? 12.2 : 11.8;

    // 1. 向外层层扩散消散的声波水波纹环（核心视觉）
    for (let i = 0; i < ripples.length; i++) {
      const rp = ripples[i];
      const p = Math.min(1, Math.max(0, (now - rp.born) / rp.life));
      const easeOut = 1 - Math.pow(1 - p, 2.35);
      const dist = 0.6 + easeOut * maxSpread * (0.65 + 0.35 * rp.strength);
      const fadeIn = Math.min(1, p * 5.5);
      const fadeOut = Math.pow(1 - p, 1.65);
      const alpha = fadeIn * fadeOut * (0.26 + rp.strength * 0.56);
      if (alpha < 0.012) continue;
      const wobble = (1 - p) * rp.strength * (circle ? 1.55 : 1.35);
      traceWaveRing(ctx, rect, rad, dist, wobble, k1, k2, phase * 0.9, rp.seed);
      ctx.strokeStyle = "rgba(" + cMain[0] + "," + cMain[1] + "," + cMain[2] + "," + alpha.toFixed(3) + ")";
      ctx.lineWidth = Math.max(0.9, (1.85 - p * 0.95) * (0.85 + rp.strength * 0.3));
      ctx.stroke();
    }

    // 2. 贴合边缘的丝滑双层流体声波线（随实时低中高频柔顺起伏，无任何锯齿竖条）
    if (curLv > 0.012) {
      const glowA = Math.min(0.36, 0.06 + curLv * 0.3);
      ctx.strokeStyle = "rgba(" + cMain[0] + "," + cMain[1] + "," + cMain[2] + "," + glowA.toFixed(3) + ")";
      ctx.lineWidth = 1.8 + curLv * 4.2;
      if (circle) {
        ctx.beginPath();
        ctx.arc(rect.left + rect.width / 2, rect.top + rect.height / 2, Math.min(rect.width, rect.height) / 2, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        rrPath(ctx, rect.left, rect.top, rect.width, rect.height, rad);
        ctx.stroke();
      }

      const waveAmp1 = (0.35 + bLow * 1.45 + bMid * 0.9) * Math.min(1, curLv * 1.35);
      const waveAmp2 = (0.25 + bMid * 1.1 + bHigh * 1.15) * Math.min(1, curLv * 1.25);

      traceWaveRing(ctx, rect, rad, 1.1 + curLv * 1.6, waveAmp2, k1 + 1, k2 + 2, -phase * 1.25, 1.9);
      ctx.strokeStyle = "rgba(" + cSoft[0] + "," + cSoft[1] + "," + cSoft[2] + "," + Math.min(0.62, 0.16 + curLv * 0.48).toFixed(3) + ")";
      ctx.lineWidth = 1.15;
      ctx.stroke();

      traceWaveRing(ctx, rect, rad, 0.5 + curLv * 0.9, waveAmp1, k1, k2, phase, 0);
      ctx.strokeStyle = "rgba(" + cSoft[0] + "," + cSoft[1] + "," + cSoft[2] + "," + Math.min(0.92, 0.35 + curLv * 0.58).toFixed(3) + ")";
      ctx.lineWidth = 1.55;
      ctx.stroke();
    }

    ctx.restore();
    raf = requestAnimationFrame(tick);
  }

  function push(v) {
    const now = performance.now();
    lastAt = Date.now();
    active = !!(v && v.active && Number(v.level) > 0.01);
    if (v && v.mode) mode = v.mode === "ai" ? "ai" : "user";
    const lv = active ? Math.min(1, Math.max(0, Number(v.level) || 0)) : 0;
    if (active && ((lv - prevInLv > 0.075 && now - lastSpawnAt > 95) || (ripples.length === 0 && lv > 0.04))) {
      spawnRipple(now, lv);
    }
    prevInLv = lv;
    tgtLv = lv;
    const arr = v && Array.isArray(v.bands) ? v.bands : null;
    if (active && arr && arr.length >= 4) {
      tLow = Math.min(1, ((Number(arr[0]) || 0) + (Number(arr[1]) || 0)) / 2);
      tMid = Math.min(1, ((Number(arr[2]) || 0) + (Number(arr[3]) || 0) + (Number(arr[4]) || 0)) / 3);
      tHigh = Math.min(1, ((Number(arr[5]) || 0) + (Number(arr[6]) || 0) + (Number(arr[7]) || 0)) / 3);
    } else {
      tLow = tMid = tHigh = active ? lv * 0.65 : 0;
    }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  if (opts && opts.ocfb && typeof opts.ocfb.on === "function") {
    opts.ocfb.on("ocfb:audio-viz", push);
  }
  return { push };
}
function ocfbBallHtml(kind, tc) {
  const p = ocfbPalette(kind, tc);
  return `<!doctype html><html><head><meta charset="utf-8"><title>AllDe 悬浮球</title><style>
:root{--bg:${p.bg};--hv:${p.hv};--bd:${p.bd};--fg:${p.fg};--mu:${p.mu};--ac:${p.ac};--sh:${p.sh};--shSm:${p.shSm};--bx:0px;--by:0px}
html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;user-select:none;-webkit-user-select:none}
#b{position:absolute;inset:0;margin:auto;width:min(calc(100vw - ${OCFB_PAD * 2}px),calc(100vh - ${OCFB_PAD * 2}px));height:min(calc(100vw - ${OCFB_PAD * 2}px),calc(100vh - ${OCFB_PAD * 2}px));flex:none;border-radius:50%;cursor:grab;display:flex;align-items:center;justify-content:center;box-sizing:border-box;
background:var(--bg);border:1px solid var(--bd);box-shadow:0 4px 12px var(--sh),0 1px 3px var(--shSm),inset 0 1px 0 rgba(255,255,255,.05);will-change:transform,opacity;
transform:translate3d(0,0,0) scale(1);opacity:1;
transition:background-color .14s cubic-bezier(.2,0,0,1),border-color .14s cubic-bezier(.2,0,0,1),box-shadow .16s cubic-bezier(.2,0,0,1),transform .25s cubic-bezier(.16,1,.3,1),opacity .17s cubic-bezier(.2,0,0,1)}
#b:hover{background:var(--hv);border-color:var(--ac);transform:translate3d(0,0,0) scale(1)}
#b:active,#b.drag{cursor:grabbing;border-color:var(--ac);transform:translate3d(0,0,0) scale(.93);transition-duration:.09s}
#b.menu-open{background:var(--hv);border-color:var(--ac)}
#b.stage{transform:translate3d(var(--bx),var(--by),0) scale(.56)!important;opacity:0!important;transition:none!important}
#b.out{transform:translate3d(var(--bx),var(--by),0) scale(.58)!important;opacity:0!important;pointer-events:none;transition:transform .15s cubic-bezier(.32,0,.67,0),opacity .12s ease-in!important}
#b .ic{width:18px;height:18px;fill:none;stroke:var(--fg);stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;pointer-events:none;transition:stroke .14s cubic-bezier(.2,0,0,1),transform .2s cubic-bezier(.16,1,.3,1)}
#b:hover .ic,#b.menu-open .ic{stroke:var(--ac)}
#b .ring{position:absolute;inset:-2px;width:calc(100% + 4px);height:calc(100% + 4px);pointer-events:none;opacity:0;transition:opacity .16s ease}
#b .ring circle{fill:none;stroke-width:1.45}
#b .ring .tr{stroke:var(--bd);opacity:.35}
#b .ring .ar{stroke:var(--ac);stroke-linecap:round;stroke-dasharray:26 94;transform-origin:50% 50%}
#b.busy{border-color:transparent}
#b.busy .ring{opacity:1}
#b.busy .ring .ar{animation:ocfb-spin 1.05s linear infinite}
#b .vdot{position:absolute;right:2px;bottom:2px;width:7px;height:7px;border-radius:50%;background:#328bf2;box-shadow:0 0 0 1.5px var(--bg);opacity:0;transform:scale(.4);pointer-events:none;transition:opacity .15s ease,transform .18s cubic-bezier(.16,1,.3,1)}
#b.voice-on .vdot{opacity:1;transform:scale(1)}
@keyframes ocfb-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:0s!important}#b,#m,#app{transform:none!important}}
</style></head><body><div id="b" aria-label="AllDe 悬浮球">${OCFB_ICON}<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="tr" cx="20" cy="20" r="18.6"/><circle class="ar" cx="20" cy="20" r="18.6"/></svg><span class="vdot" aria-hidden="true"></span></div><script>
const b=document.getElementById("b");let down=false,menuOpen=false,tipTimer=0,liveVoice=false;
const ballViz=(${ocfbInstallPerimeterViz.toString()})(b,{shape:"circle",ocfb:window.ocfb});
let ignoreMouse=true;
function setIgnore(v){const next=!!v;if(next===ignoreMouse)return;ignoreMouse=next;window.ocfb.setIgnoreMouse(next);}
function hitBall(x,y){if(down)return true;if(b.classList.contains("out")||b.classList.contains("stage"))return false;const r=b.getBoundingClientRect();if(r.width<2||r.height<2)return false;const cx=r.left+r.width/2,cy=r.top+r.height/2,rad=Math.min(r.width,r.height)/2+1,dx=x-cx,dy=y-cy;return dx*dx+dy*dy<=rad*rad;}
window.addEventListener("mousemove",e=>{const inside=hitBall(e.clientX,e.clientY);setIgnore(!inside);if(!inside&&tipTimer)clearBallTip();},{passive:true});
document.addEventListener("mouseleave",()=>{clearBallTip();if(!down)setIgnore(true);});
window.addEventListener("blur",()=>{clearBallTip();if(!down)setIgnore(true);});
function clearBallTip(){clearTimeout(tipTimer);tipTimer=0;window.ocfb.tipHide();}
function setPalette(pl){if(!pl)return;const r=document.documentElement.style;for(const k of ["bg","hv","bd","fg","mu","ac","sh","shSm"])if(pl[k])r.setProperty("--"+k,pl[k]);}
b.addEventListener("pointerenter",()=>{if(b.classList.contains("out")||b.classList.contains("stage"))return;setIgnore(false);if(down||menuOpen)return;clearTimeout(tipTimer);tipTimer=setTimeout(()=>{tipTimer=0;if(down||menuOpen||ignoreMouse||b.classList.contains("out")||b.classList.contains("stage")||!b.matches(":hover"))return;const r=b.getBoundingClientRect();window.ocfb.tipShow({kind:"simple",title:liveVoice?"AllDe · 实时语音已开启":"AllDe",hint:liveVoice?"直接说话即可操控 · 右键菜单可关":"单击展开对话 · 右键菜单",rect:{x:r.left,y:r.top,w:r.width,h:r.height}});},360);});
b.addEventListener("pointerleave",()=>{clearBallTip();if(!down)setIgnore(true);});
b.addEventListener("pointerdown",e=>{clearBallTip();if(e.button!==0)return;e.preventDefault();down=true;setIgnore(false);try{b.setPointerCapture(e.pointerId);}catch{}b.classList.add("drag");window.ocfb.ballDown();});
const up=e=>{if(!down||(e&&e.button!==0))return;down=false;b.classList.remove("drag");window.ocfb.ballUp();};
b.addEventListener("pointerup",up);window.addEventListener("mouseup",up);
b.addEventListener("pointercancel",()=>{if(!down)return;down=false;b.classList.remove("drag");setIgnore(true);window.ocfb.ballUp();});
b.addEventListener("contextmenu",e=>{e.preventDefault();clearBallTip();window.ocfb.ballMenu();});
window.ocfb.on("ocfb:busy",v=>b.classList.toggle("busy",!!v));
window.ocfb.on("ocfb:live-voice",v=>{liveVoice=!!(v&&v.enabled);b.classList.toggle("voice-on",liveVoice);});
window.ocfb.on("ocfb:theme",pl=>setPalette(pl));
window.ocfb.on("ocfb:ball-menu-open",v=>{menuOpen=!!v;if(menuOpen)clearBallTip();b.classList.toggle("menu-open",menuOpen);});
let motionTicket=0,appearTimer=0,appearRaf1=0,appearRaf2=0;
function cancelAppear(){clearTimeout(appearTimer);appearTimer=0;if(appearRaf1){cancelAnimationFrame(appearRaf1);appearRaf1=0;}if(appearRaf2){cancelAnimationFrame(appearRaf2);appearRaf2=0;}}
window.ocfb.on("ocfb:ensure-visible",()=>{
  ++motionTicket;cancelAppear();
  b.classList.remove("out","stage");
});
window.ocfb.on("ocfb:out",v=>{
  ++motionTicket;cancelAppear();clearBallTip();setIgnore(true);
  const dx=v&&typeof v.dx==="number"?v.dx:0,dy=v&&typeof v.dy==="number"?v.dy:0;
  b.style.setProperty("--bx",dx+"px");b.style.setProperty("--by",dy+"px");
  b.classList.remove("stage");b.classList.add("out");
});
window.ocfb.on("ocfb:appear",v=>{
  setIgnore(true);
  const ticket=++motionTicket;cancelAppear();
  const seq=v&&typeof v.seq==="number"?v.seq:undefined;
  const dx=v&&typeof v.dx==="number"?v.dx:0,dy=v&&typeof v.dy==="number"?v.dy:0;
  b.style.setProperty("--bx",dx+"px");b.style.setProperty("--by",dy+"px");
  b.classList.remove("out");b.classList.add("stage");
  void b.offsetWidth;
  let stagedSent=false;
  const sendStaged=()=>{if(stagedSent||ticket!==motionTicket)return;stagedSent=true;window.ocfb.ballStaged(seq);};
  const reveal=()=>{if(ticket!==motionTicket)return;cancelAppear();sendStaged();b.classList.remove("out","stage");};
  if(matchMedia("(prefers-reduced-motion: reduce)").matches){reveal();return;}
  appearRaf1=requestAnimationFrame(()=>{
    appearRaf1=0;
    if(ticket!==motionTicket)return;
    appearRaf2=requestAnimationFrame(()=>{
      appearRaf2=0;
      if(ticket!==motionTicket)return;
      sendStaged();
      b.classList.remove("out","stage");
    });
  });
  appearTimer=setTimeout(()=>{appearTimer=0;reveal();},120);
});
</script></body></html>`;
}
function ocfbMenuHtml(kind, tc) {
  const p = ocfbPalette(kind, tc);
  return `<!doctype html><html><head><meta charset="utf-8"><title>AllDe 菜单</title><style>
:root{--bg:${p.bg};--hv:${p.hv};--bd:${p.bd};--fg:${p.fg};--mu:${p.mu};--ac:${p.ac};--inp:${p.inp};--inpBd:${p.inpBd};--page:${p.page};--sh:${p.sh};--shSm:${p.shSm};--ox:0px;--oy:0px;--mdx:0px;--mdy:-6px}
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;user-select:none;-webkit-user-select:none;font:12.5px/1.4 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;color:var(--fg);-webkit-font-smoothing:antialiased}
#m{position:absolute;top:${OCFB_PAD}px;left:${OCFB_PAD}px;width:232px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:10px;box-shadow:0 6px 16px var(--sh),0 1px 4px var(--shSm);padding:4px;overflow:hidden;transform-origin:var(--ox) var(--oy);will-change:transform,opacity,width;transform:translate3d(0,0,0) scale(1);opacity:1;
transition:transform .21s cubic-bezier(.16,1,.3,1),opacity .14s cubic-bezier(.2,0,0,1),width .2s cubic-bezier(.2,0,0,1)}
#m.align-right{left:auto;right:${OCFB_PAD}px}
#m.align-bottom{top:auto;bottom:${OCFB_PAD}px}
#m.save-mode{width:364px;padding:0;border-radius:11px}
#ed input[hidden],#ed button[hidden]{display:none}
#pParts{display:flex;flex-wrap:wrap;gap:5px;max-height:74px;overflow-y:auto;overflow-x:hidden}#pParts:empty{display:none}
/* AllDe scrollbar-round-20261217：与 module-0471 OC_SCROLLBAR_CSS 同参数的副本（本文档独立，主界面的统一样式进不来） */
::-webkit-scrollbar{width:10px;height:10px;background:transparent}
::-webkit-scrollbar-button{display:none;width:0;height:0}
::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent;border:0}
::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent;border-radius:999px;background-clip:padding-box;background-image:none;box-shadow:none;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))}
::-webkit-scrollbar-thumb:hover{border-width:1px;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))}
::-webkit-scrollbar-thumb:active{border-width:1px;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))}
.af{display:inline-flex;align-items:center;gap:5px;max-width:100%;height:26px;padding:0 5px 0 6px;border:1px solid var(--bd);background:color-mix(in srgb,var(--hv) 60%,var(--bg));border-radius:6px;font-size:11px;color:var(--fg)}
.af span{max-width:116px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden;color:var(--fg)}
.af button{background:transparent;color:var(--mu);border:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
.af-open{min-width:18px;max-width:44px;height:20px;font-size:10px;font-weight:600;color:var(--ac);letter-spacing:.02em}
.af-open img{display:block;width:28px;height:20px;border-radius:4px;object-fit:cover}
.af-open:disabled{opacity:.85;cursor:default}
.af-remove{width:18px;height:18px;border-radius:5px;font-size:14px;line-height:1;transition:background-color .1s ease,color .1s ease}
.af-remove:hover{background:color-mix(in srgb,var(--fg) 10%,transparent);color:#f14c4c}
#pTargets{display:none}#m.convert-mode #pTitle,#m.convert-mode #bSave{display:none}
#m.convert-mode .ef-hint{display:none}
#m.convert-mode #pBody{height:140px}
#m.convert-mode .ef{flex-direction:column;align-items:stretch;gap:6px;padding:8px 12px 10px}
#m.convert-mode .ef-label{display:flex;align-items:center;gap:5px;font-size:11px;color:var(--mu)}
.ef-label{display:none}
#m.convert-mode #pTargets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#m.convert-mode #pTargets button{justify-content:center;min-width:0;height:30px;padding:0 8px;gap:5px;border:1px solid var(--bd);background:color-mix(in srgb,var(--hv) 45%,var(--bg));border-radius:6px;font-size:11.5px;font-weight:500}
#m.convert-mode #pTargets button svg{width:13.5px;height:13.5px;fill:none;stroke:var(--mu);stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;flex:none;transition:stroke .12s ease}
#m.convert-mode #pTargets button:hover{border-color:color-mix(in srgb,var(--ac) 45%,var(--bd));background:color-mix(in srgb,var(--ac) 12%,var(--bg));color:var(--fg)}
#m.convert-mode #pTargets button:hover svg{stroke:var(--ac)}
#pLight{padding:6px;max-width:92%;max-height:88%;border:1px solid var(--bd);background:var(--bg);border-radius:8px}#pLight::backdrop{background:rgba(20,27,31,.55)}#pZoom{display:block;max-width:100%;max-height:265px;object-fit:contain}
#lvMsg:not(:empty){padding:3px 8px;color:var(--fg);font-size:11px}#ed button:disabled{opacity:.55}
#m.stage{transform:translate3d(var(--mdx),var(--mdy),0) scale(.9)!important;opacity:0!important;transition:none!important}
#m.closing{transform:translate3d(var(--mdx),var(--mdy),0) scale(.92)!important;opacity:0!important;pointer-events:none!important;transition:transform .14s cubic-bezier(.32,0,.67,0),opacity .12s ease-in!important}
.sec-hd{display:flex;align-items:center;justify-content:space-between;height:20px;padding:0 8px;margin-top:2px;font-size:11px;font-weight:600;letter-spacing:.02em;color:var(--mu)}
.sec-hd .cnt{font-weight:400;opacity:.75;font-variant-numeric:tabular-nums}
.i{display:flex;align-items:center;gap:8px;height:28px;padding:0 8px;border-radius:6px;cursor:pointer;min-width:0;transition:background-color .1s ease,color .1s ease,transform .08s ease}
.i:hover{background:var(--hv)}
.i:active{transform:scale(.985)}
.i svg{width:15px;height:15px;fill:none;stroke:var(--mu);stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round;flex:none;transition:stroke .1s ease}
.i:hover svg{stroke:var(--fg)}
.i[data-act="open-save"]:hover svg,.i.pi:hover>svg{stroke:var(--ac)}
.i .lb{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.i .sub-ar{width:13px;height:13px;opacity:.55}
.i.sw-item .oc-sw{position:relative;flex:none;width:28px;height:16px;border-radius:999px;background:color-mix(in srgb,var(--fg) 18%,var(--bg));border:1px solid color-mix(in srgb,var(--bd) 85%,transparent);transition:background-color .15s cubic-bezier(.2,0,0,1),border-color .15s ease}
.i.sw-item .oc-sw::before{content:"";position:absolute;top:1.5px;left:1.5px;width:11px;height:11px;border-radius:50%;background:var(--fg);transition:transform .16s cubic-bezier(.16,1,.3,1),background-color .14s ease}
.i.sw-item.on svg{stroke:var(--ac)}
.i.sw-item.on .oc-sw{background:var(--ac);border-color:var(--ac)}
.i.sw-item.on .oc-sw::before{transform:translateX(12px);background:#ffffff}
.i .tag{flex:none;font-size:10px;line-height:15px;padding:0 5px;border-radius:6px;border:1px solid var(--bd);color:var(--mu)}
.i.copied{color:var(--ac);background:color-mix(in srgb,var(--ac) 10%,transparent)}
.i.copied svg{stroke:var(--ac)}
.i .del{width:20px;height:20px;border:0;background:none;color:var(--mu);border-radius:5px;display:inline-flex;align-items:center;justify-content:center;padding:0;cursor:pointer;flex:none;opacity:0;pointer-events:none;transition:opacity .1s ease,background-color .1s ease,color .1s ease}
.i .del svg{width:13px;height:13px;stroke:currentColor}
.i:hover .del{opacity:1;pointer-events:auto}
.i .del:hover{background:color-mix(in srgb,var(--fg) 12%,transparent);color:#f14c4c}
#plist{max-height:196px;overflow-y:auto;overflow-x:hidden;padding:1px 0}
/* AllDe scrollbar-round-20261217：与 module-0471 OC_SCROLLBAR_CSS 同参数的副本（本文档独立，主界面的统一样式进不来） */
::-webkit-scrollbar{width:10px;height:10px;background:transparent}
::-webkit-scrollbar-button{display:none;width:0;height:0}
::-webkit-scrollbar-track,::-webkit-scrollbar-corner{background:transparent;border:0}
::-webkit-scrollbar-thumb{min-height:24px;min-width:24px;border:2px solid transparent;border-radius:999px;background-clip:padding-box;background-image:none;box-shadow:none;background-color:var(--vscode-scrollbarSlider-background,rgba(121,121,121,.4))}
::-webkit-scrollbar-thumb:hover{border-width:1px;background-color:var(--vscode-scrollbarSlider-hoverBackground,rgba(100,100,100,.7))}
::-webkit-scrollbar-thumb:active{border-width:1px;background-color:var(--vscode-scrollbarSlider-activeBackground,rgba(191,191,191,.4))}
.sep{height:1px;background:var(--bd);margin:4px 4px;opacity:.85}
#lv.v-in{animation:ocfb-vleft .17s cubic-bezier(.16,1,.3,1)}
#ed{display:none;flex-direction:column;gap:0;padding:0}
#m.save-mode #lv{display:none}
#m.save-mode #ed{display:flex;animation:ocfb-vright .18s cubic-bezier(.16,1,.3,1)}
@keyframes ocfb-vright{from{opacity:0;transform:translate3d(10px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
@keyframes ocfb-vleft{from{opacity:0;transform:translate3d(-10px,0,0)}to{opacity:1;transform:translate3d(0,0,0)}}
.eh{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid color-mix(in srgb,var(--bd) 80%,transparent);background:color-mix(in srgb,var(--hv) 42%,var(--bg))}
.eh .et{flex:1;min-width:0;font-size:12.5px;font-weight:600;letter-spacing:.01em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.eb{display:flex;flex-direction:column;gap:8px;padding:10px 12px}
.ic-btn{width:24px;height:24px;border:0;background:none;color:var(--mu);border-radius:6px;display:inline-flex;align-items:center;justify-content:center;padding:0;cursor:pointer;flex:none;transition:background-color .1s ease,color .1s ease}
.ic-btn:hover{background:var(--hv);color:var(--fg)}
.ic-btn svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round}
.eh .paste-btn{display:inline-flex;align-items:center;gap:4px;height:24px;border:1px solid transparent;background:transparent;color:var(--mu);border-radius:6px;padding:0 7px;font:11.5px inherit;cursor:pointer;transition:background-color .1s ease,border-color .1s ease,color .1s ease,transform .08s ease}
.eh .paste-btn svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;flex:none}
.eh .paste-btn:hover{background:color-mix(in srgb,var(--fg) 8%,transparent);border-color:color-mix(in srgb,var(--bd) 80%,transparent);color:var(--fg)}
.ef button{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:28px;border:1px solid var(--inpBd);background:transparent;color:var(--fg);border-radius:6px;padding:0 12px;font:12px inherit;cursor:pointer;transition:background-color .12s ease,border-color .12s ease,color .12s ease,transform .08s ease}
.ef button svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.45;stroke-linecap:round;stroke-linejoin:round;flex:none}
.ef button:hover{background:var(--hv)}
.eh .paste-btn:active,.ef button:active{transform:scale(.97)}
.ef button.pri{background:var(--ac);border-color:var(--ac);color:#ffffff;font-weight:500}
.ef button.pri:hover{filter:brightness(1.08)}
#pTitle,#pBody{width:100%;border:1px solid var(--inpBd);background:var(--inp);color:var(--fg);border-radius:6px;font:12px/1.5 inherit;outline:none;user-select:text;-webkit-user-select:text;transition:border-color .12s ease,background-color .12s ease}
#pTitle{height:30px;padding:0 10px}
#pBody{height:122px;padding:8px 10px;resize:none}
#pTitle:focus,#pBody:focus{border-color:color-mix(in srgb,var(--fg) 22%,var(--inpBd));box-shadow:none}
#pTitle::placeholder,#pBody::placeholder{color:var(--mu);opacity:.72}
.ef{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 12px;border-top:1px solid color-mix(in srgb,var(--bd) 75%,transparent);background:color-mix(in srgb,var(--hv) 26%,var(--bg))}
.ef-hint{font-size:11px;color:var(--mu);opacity:.82;white-space:nowrap}
.ef-acts{display:flex;align-items:center;gap:6px;margin-left:auto}
#lv .i:focus-visible,.ic-btn:focus-visible,.ef button:focus-visible{outline:1px solid color-mix(in srgb,var(--fg) 22%,transparent);outline-offset:-1px;background:var(--hv)}
.i:focus-within .del{opacity:1;pointer-events:auto}
#pMsg{font-size:11px;line-height:1.4;color:#f14c4c;word-break:break-word}
#pMsg:empty{display:none}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:0s!important}#b,#m,#app{transform:none!important}}
</style></head><body><div id="m" class="stage">
<div id="lv" role="menu" aria-label="悬浮球菜单">
  <div class="i sw-item" id="voiceRow" data-act="toggle-voice" role="menuitemcheckbox" aria-checked="false" data-tip="开启后实时收音与 AI 全双工对话（支持边说边干与开口插话）"><svg viewBox="0 0 16 16"><path d="M8 2.3v11.4M5 4.8v6.4M11 4.8v6.4M2.4 6.8v2.4M13.6 6.8v2.4"/></svg><span class="lb">语音</span><span class="oc-sw" id="voiceSw" aria-hidden="true"></span></div>
  <div class="sep"></div>
  <div class="i" id="addPrompt" data-act="open-save"><svg viewBox="0 0 16 16"><rect x="2.5" y="2.2" width="11" height="11.6" rx="1.6"/><path d="M8 5.2v5.6M5.2 8h5.6"/></svg><span class="lb">保存提示词</span><svg class="sub-ar" viewBox="0 0 16 16"><path d="M6.2 4.2L10 8l-3.8 3.8"/></svg></div>
  <div class="i" data-act="open-convert"><svg viewBox="0 0 16 16"><path d="M2 5h11l-3-3m4 9H3l3 3"/></svg><span class="lb">转换格式</span><svg class="sub-ar" viewBox="0 0 16 16"><path d="M6.2 4.2L10 8l-3.8 3.8"/></svg></div>
  <div id="lvMsg" role="status"></div>
  <div id="pwrap" style="display:none"><div class="sep" id="psep"></div><div class="sec-hd"><span>快捷提示词</span><span class="cnt" id="pcnt">0</span></div><div id="plist"></div></div>
  <div class="sep"></div>
  <div class="i" data-id="open-main"><svg viewBox="0 0 16 16"><path d="M6.5 3.2H3.6A1.4 1.4 0 0 0 2.2 4.6v7.8a1.4 1.4 0 0 0 1.4 1.4h7.8a1.4 1.4 0 0 0 1.4-1.4V9.5"/><path d="M9.4 2.2h4.4v4.4M13.6 2.4L7.5 8.5"/></svg><span class="lb">打开主窗口</span></div>
  <div class="i" data-id="hide"><svg viewBox="0 0 16 16"><path d="M2.1 8s2.2-3.8 5.9-3.8S13.9 8 13.9 8s-2.2 3.8-5.9 3.8S2.1 8 2.1 8z"/><circle cx="8" cy="8" r="1.7"/><path d="M3 13L13 3"/></svg><span class="lb">隐藏悬浮球</span></div>
  <div class="i" data-id="settings"><svg viewBox="0 0 16 16"><path d="M2.4 4.5h11.2M2.4 8h11.2M2.4 11.5h11.2"/><circle cx="5.6" cy="4.5" r="1.35" fill="var(--bg)"/><circle cx="10.4" cy="8" r="1.35" fill="var(--bg)"/><circle cx="6.6" cy="11.5" r="1.35" fill="var(--bg)"/></svg><span class="lb">悬浮球设置</span></div>
</div>
<div id="ed">
  <div class="eh"><button id="bBack" class="ic-btn" type="button" aria-label="返回列表 (Esc)" data-tip="返回列表 (Esc)"><svg viewBox="0 0 16 16"><path d="M9.8 4L5.8 8l4 4"/></svg></button><span class="et" id="pHeading">保存快捷提示词</span><button id="bPick" class="paste-btn" type="button" aria-label="添加附件" data-tip="添加附件"><svg viewBox="0 0 16 16"><path d="M10.8 4.4L5.6 9.6a1.7 1.7 0 0 0 2.4 2.4l5.2-5.2a3 3 0 0 0-4.2-4.2L3.5 8.1a4.2 4.2 0 0 0 6 6l4.6-4.6"/></svg><span id="bPickTx">选文件</span></button><button id="bPaste" class="paste-btn" type="button"><svg viewBox="0 0 16 16"><rect x="4.5" y="3.2" width="8" height="10.3" rx="1.3"/><path d="M6.5 3.2V2.4h4v.8"/></svg><span>粘贴</span></button></div>
  <div class="eb">
    <input id="pTitle" type="text" maxlength="60" placeholder="标题（选填，留空取内容首行）" spellcheck="false">
    <textarea id="pBody" placeholder="输入或粘贴提示词内容…" spellcheck="false"></textarea>
    <div id="pParts" aria-label="已添加的附件"></div>
    <div id="pMsg" role="status" aria-live="polite"></div>
  </div>
  <dialog id="pLight" aria-label="图片预览"><img id="pZoom" alt=""></dialog>
  <div class="ef">
    <span class="ef-hint">Ctrl+Enter 保存</span>
    <span class="ef-label">选择目标格式并复制到剪贴板</span>
    <span id="pTargets" aria-label="选择目标格式并立即复制"><button type="button" data-target="text"><svg viewBox="0 0 16 16"><path d="M3 4.2h10M3 8h10M3 11.8h6.5"/></svg><span>文字</span></button><button type="button" data-target="md"><svg viewBox="0 0 16 16"><rect x="2.2" y="3" width="11.6" height="10" rx="1.4"/><path d="M4.5 10.2V5.8l2 2.2 2-2.2v4.4M11.2 5.8v4.4m-1.3-1.4l1.3 1.4 1.3-1.4"/></svg><span>Markdown</span></button><button type="button" data-target="image"><svg viewBox="0 0 16 16"><rect x="2.4" y="2.8" width="11.2" height="10.4" rx="1.5"/><circle cx="5.8" cy="6.1" r="1.1"/><path d="M3.2 11.4l3.1-3.1 2.2 2.1 1.7-1.6 2.6 2.6"/></svg><span>PNG 图片</span></button></span>
    <span class="ef-acts"><button id="bCancel" type="button">取消</button><button id="bSave" class="pri" type="button"><svg viewBox="0 0 16 16"><path d="M3.4 8.4l3 3 6.2-6.5"/></svg><span>保存</span></button></span>
  </div>
</div>
</div><script>
const m=document.getElementById("m"),lv=document.getElementById("lv"),pwrap=document.getElementById("pwrap"),plist=document.getElementById("plist"),pcnt=document.getElementById("pcnt"),voiceRow=document.getElementById("voiceRow");
const menuViz=(${ocfbInstallPerimeterViz.toString()})(m,{shape:"rect",radius:10,ocfb:window.ocfb});
let ignoreMouse=true;
function setIgnore(v){const next=!!v;if(next===ignoreMouse)return;ignoreMouse=next;window.ocfb.setIgnoreMouse(next);}
function hitMenu(x,y){if(m.classList.contains("closing")||m.classList.contains("stage"))return false;const dlg=document.getElementById("pLight");if(dlg&&dlg.open)return true;const r=m.getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
window.addEventListener("mousemove",e=>setIgnore(!hitMenu(e.clientX,e.clientY)),{passive:true});
m.addEventListener("pointerenter",()=>{if(!m.classList.contains("closing")&&!m.classList.contains("stage"))setIgnore(false);});
m.addEventListener("pointerleave",e=>{if(!hitMenu(e.clientX,e.clientY))setIgnore(true);});
document.addEventListener("mouseleave",()=>{const dlg=document.getElementById("pLight");if(!dlg||!dlg.open)setIgnore(true);});
let liveVoiceOn=false;
function paintLiveVoice(on){liveVoiceOn=!!on;if(voiceRow){voiceRow.classList.toggle("on",liveVoiceOn);voiceRow.setAttribute("aria-checked",String(liveVoiceOn));}}
window.ocfb.on("ocfb:live-voice",v=>paintLiveVoice(v&&v.enabled));
const pTitle=document.getElementById("pTitle"),pBody=document.getElementById("pBody"),pMsg=document.getElementById("pMsg");
const ICO_PROMPT='<svg viewBox="0 0 16 16"><rect x="2.4" y="2.8" width="11.2" height="10.4" rx="1.5"/><path d="M5.2 6.2L7.3 8l-2.1 1.8M8.5 9.8h2.3"/></svg>';
const ICO_MATH='<svg viewBox="0 0 16 16"><path d="M12 3.2H4.2L8.3 8l-4.1 4.8H12"/></svg>';
const ICO_PELICAN='<svg viewBox="0 0 16 16"><path d="M12.8 3.2L8.4 7.6M13.2 2.8a1.6 1.6 0 0 1 0 2.3L6.9 11.4l-3.7 1.4 1.4-3.7 6.3-6.3a1.6 1.6 0 0 1 2.3 0z"/></svg>';
const ICO_CHECK='<svg viewBox="0 0 16 16"><path d="M3.4 8.4l3 3 6.2-6.5"/></svg>';
const ICO_DEL='<svg viewBox="0 0 16 16"><path d="M4.6 4.6l6.8 6.8M11.4 4.6l-6.8 6.8"/></svg>';
let curMode="list",closeTimer=0,menuTicket=0,menuRaf1=0,menuRaf2=0;
function cancelMenuRaf(){if(menuRaf1){cancelAnimationFrame(menuRaf1);menuRaf1=0;}if(menuRaf2){cancelAnimationFrame(menuRaf2);menuRaf2=0;}}
const promptMeta=new Map();
let hoverEl=null,hoverTimer=0,tipShown=false;
function hideTipNow(){clearTimeout(hoverTimer);hoverTimer=0;hoverEl=null;if(tipShown){tipShown=false;window.ocfb.tipHide();}}
function scheduleTip(el,buildPayload){
  if(hoverEl===el)return;
  clearTimeout(hoverTimer);
  hoverEl=el;
  const delay=tipShown?35:150;
  hoverTimer=setTimeout(()=>{
    if(hoverEl!==el||m.classList.contains("closing"))return;
    const p=buildPayload();
    if(!p){hideTipNow();return;}
    tipShown=true;
    window.ocfb.tipShow(p);
  },delay);
}
const richEditor=(${installRichEditor.toString()})(window.ocfb);
window.ocfb.on("ocfb:menu-error",s=>{document.getElementById("lvMsg").textContent=String(s||"复制失败");});
function esc(s){return String(s||"").replace(/[<>&"]/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;"})[c]);}
function applyPalette(pl){
  if(!pl)return;
  const r=document.documentElement.style;
  for(const k of ["bg","hv","bd","fg","mu","ac","inp","inpBd","page","sh","shSm"])if(pl[k])r.setProperty("--"+k,pl[k]);
}
function renderPrompts(items){
  const arr=Array.isArray(items)?items:[];
  plist.innerHTML="";
  promptMeta.clear();
  pcnt.textContent=String(arr.length);
  pwrap.style.display=arr.length?"block":"none";
  for(const it of arr){
    const title=String(it.title||"").trim();
    const one=String(it.text||"").replace(/\\s+/g," ").trim();
    const partLabel=it.count?(it.firstName||"附件")+(it.count>1?" 等 "+it.count+" 项":""):"";
    const label=title||(one?one.slice(0,24):"")||partLabel||"未命名提示词";
    const builtin=!!(it.builtin||it.id==="default-math"||it.id==="default-pelican");
    const d=document.createElement("div");
    d.className=builtin?"i pi builtin":"i pi";
    d.dataset.pid=it.id;
    if(builtin)d.dataset.builtin="1";
    promptMeta.set(it.id,{
      title:label,
      text:String(it.text||""),
      truncated:!!it.truncated,
      count:Number(it.count)||0,
      partLabel,
      builtin,
      icon:it.id==="default-math"?"math":(it.id==="default-pelican"?"pelican":"prompt")
    });
    const ico=it.id==="default-math"?ICO_MATH:(it.id==="default-pelican"?ICO_PELICAN:ICO_PROMPT);
    d.innerHTML=ico+'<span class="lb">'+esc(label)+'</span>'+(builtin?'<span class="tag">内置</span>':'<button class="del" type="button" aria-label="删除此提示词" data-tip="删除此提示词">'+ICO_DEL+'</button>');
    plist.appendChild(d);
  }
}
window.ocfb.on("ocfb:menu-theme",applyPalette);
window.ocfb.on("ocfb:menu-state",st=>{
  if(!st)return;
  const ticket=++menuTicket;
  cancelMenuRaf();
  hideTipNow();
  clearTimeout(closeTimer);closeTimer=0;
  m.classList.remove("closing");
  applyPalette(st.palette);
  if(typeof st.liveVoice==="boolean")paintLiveVoice(st.liveVoice);
  if(typeof st.ox==="number")m.style.setProperty("--ox",st.ox+"px");
  if(typeof st.oy==="number")m.style.setProperty("--oy",st.oy+"px");
  if(typeof st.mdx==="number")m.style.setProperty("--mdx",st.mdx+"px");
  if(typeof st.mdy==="number")m.style.setProperty("--mdy",st.mdy+"px");
  m.classList.toggle("align-right",!!st.alignRight);
  m.classList.toggle("align-bottom",!!st.alignBottom);
  renderPrompts(st.prompts);
  const saveMode=st.mode==="save"||st.mode==="convert";
  const switched=!st.animate&&st.mode!==curMode;
  if(st.resetEditor||st.mode!==curMode)richEditor.reset(st.mode);
  curMode=st.mode;
  m.classList.toggle("convert-mode",curMode==="convert");
  for(const id of ["bPaste","bCancel"])document.getElementById(id).hidden=curMode==="convert";
  document.getElementById("bPickTx").textContent=curMode==="convert"?"附件":"选文件";
  document.getElementById("pHeading").textContent=curMode==="convert"?"转换并复制":"保存快捷提示词";
  document.getElementById("lvMsg").textContent="";
  pBody.placeholder=curMode==="convert"?"输入、直接粘贴或添加附件，再选择目标格式…":"输入文字，或粘贴、拖入图片和文件…";
  m.classList.toggle("save-mode",saveMode);
  if(Number.isFinite(st.anchorY))m.style.setProperty("--oy",Math.max(0,Math.min(m.offsetHeight,st.anchorY-m.offsetTop))+"px");
  const actions=Array.from(lv.querySelectorAll(".i"));
  actions.forEach((a,i)=>{a.setAttribute("role",a.id==="voiceRow"?"menuitemcheckbox":"menuitem");a.tabIndex=i===0?0:-1;});
  if(!saveMode&&switched){lv.classList.remove("v-in");void lv.offsetWidth;lv.classList.add("v-in");}
  if(saveMode){
    if(st.resetEditor){pTitle.value="";pBody.value="";pMsg.textContent="";}
    setTimeout(()=>{if(ticket===menuTicket)pBody.focus();},25);
  }
  if(st.animate){
    lv.classList.remove("v-in");
    m.classList.add("stage");
    void m.offsetWidth;
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){
      window.ocfb.menuReady(st.generation);
      m.classList.remove("stage");
    }else{
      menuRaf1=requestAnimationFrame(()=>{
        menuRaf1=0;
        if(ticket!==menuTicket)return;
        menuRaf2=requestAnimationFrame(()=>{
          menuRaf2=0;
          if(ticket!==menuTicket)return;
          window.ocfb.menuReady(st.generation);
          m.classList.remove("stage");
        });
      });
    }
  }else{
    m.classList.remove("stage");
    window.ocfb.menuReady(st.generation);
  }
});
window.ocfb.on("ocfb:menu-close",id=>{
  setIgnore(true);
  hideTipNow();
  richEditor.reset("list");
  const ticket=++menuTicket;
  cancelMenuRaf();
  clearTimeout(closeTimer);
  m.classList.remove("stage");
  m.classList.add("closing");
  closeTimer=setTimeout(()=>{closeTimer=0;if(ticket===menuTicket)window.ocfb.menuClosed(id);},matchMedia("(prefers-reduced-motion: reduce)").matches?0:145);
});
window.ocfb.on("ocfb:menu-copied",pid=>{
  hideTipNow();
  const row=plist.querySelector('.pi[data-pid="'+CSS.escape(String(pid||""))+'"]');
  if(!row)return;
  row.classList.add("copied");
  const svg=row.querySelector("svg");if(svg)svg.outerHTML=ICO_CHECK;
  const lb=row.querySelector(".lb");if(lb)lb.textContent="已复制到剪贴板";
});
document.addEventListener("mousedown",e=>{
  hideTipNow();
  if(!m.contains(e.target))window.ocfb.menuPick("");
});
m.addEventListener("mouseover",e=>{
  if(m.classList.contains("closing"))return;
  const tipEl=e.target.closest("[data-tip]");
  if(tipEl){
    scheduleTip(tipEl,()=>{
      const r=tipEl.getBoundingClientRect();
      return {kind:"simple",title:tipEl.dataset.tip||"",rect:{x:r.left,y:r.top,w:r.width,h:r.height}};
    });
    return;
  }
  const pi=e.target.closest(".pi");
  if(pi&&pi.dataset.pid&&!pi.classList.contains("copied")){
    scheduleTip(pi,()=>{
      const meta=promptMeta.get(pi.dataset.pid);
      if(!meta)return null;
      const r=pi.getBoundingClientRect();
      return {
        kind:"prompt",
        icon:meta.icon,
        title:meta.title,
        body:meta.text,
        truncated:meta.truncated,
        badge:meta.builtin?"内置":(meta.count?meta.count+" 个附件":""),
        partLabel:meta.partLabel,
        rect:{x:r.left,y:r.top,w:r.width,h:r.height}
      };
    });
    return;
  }
  hideTipNow();
});
m.addEventListener("mouseleave",hideTipNow);
plist.addEventListener("scroll",hideTipNow,{passive:true});
lv.addEventListener("click",e=>{
  hideTipNow();
  const del=e.target.closest(".del");
  if(del){
    e.stopPropagation();
    const row=del.closest(".pi");
    if(row&&row.dataset.pid&&!row.dataset.builtin)window.ocfb.menuDeletePrompt(row.dataset.pid);
    return;
  }
  const act=e.target.closest("[data-act]");
  if(act){
    if(act.dataset.act==="toggle-voice"){
      const next=!liveVoiceOn;
      paintLiveVoice(next);
      window.ocfb.setLiveVoice(next);
      if(next)menuViz.push({active:true,level:0.55,bands:[0.5,0.75,0.6,0.85,0.55,0.7,0.65,0.5],mode:"user"});
      return;
    }
    if(act.dataset.act==="open-save"||act.dataset.act==="open-convert"){window.ocfb.menuOpenSave(act.dataset.act==="open-convert"?"convert":"save");return;}
  }
  const pi=e.target.closest(".pi");
  if(pi&&pi.dataset.pid){window.ocfb.menuPick("prompt:"+pi.dataset.pid);return;}
  const i=e.target.closest(".i[data-id]");
  if(i)window.ocfb.menuPick(i.dataset.id);
});
document.getElementById("bBack").addEventListener("click",()=>window.ocfb.menuCloseSave());
document.getElementById("bCancel").addEventListener("click",()=>window.ocfb.menuCloseSave());
function doSave(){return richEditor.save();}
pBody.addEventListener("keydown",e=>{if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)){e.preventDefault();void doSave();}});
pTitle.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();pBody.focus();}});
addEventListener("keydown",e=>{
  if(curMode==="list"&&!m.classList.contains("closing")){
    const rows=Array.from(lv.querySelectorAll(".i")),current=document.activeElement?.closest(".i"),i=rows.indexOf(current);
    const j=e.key==="Home"?0:e.key==="End"?rows.length-1:e.key==="ArrowDown"?(i+1)%rows.length:e.key==="ArrowUp"?(i<0?rows.length-1:(i+rows.length-1)%rows.length):-1;
    if(j>=0&&rows[j]){e.preventDefault();rows.forEach((r,n)=>r.tabIndex=n===j?0:-1);rows[j].focus();return;}
    if(current&&e.target===current&&(e.key==="Enter"||e.key===" ")){e.preventDefault();current.click();return;}
  }
  if(e.key==="Escape"){
    e.preventDefault();
    if(document.getElementById("pLight").open){document.getElementById("pLight").close();return;}
    if(m.classList.contains("save-mode"))window.ocfb.menuCloseSave();
    else window.ocfb.menuPick("");
  }
});
addEventListener("contextmenu",e=>e.preventDefault());
</script></body></html>`;
}
function ocfbTipHtml(kind, tc) {
  const p = ocfbPalette(kind, tc);
  return `<!doctype html><html><head><meta charset="utf-8"><title>AllDe Tip</title><style>
:root{--bg:${p.bg};--hv:${p.hv};--bd:${p.bd};--fg:${p.fg};--mu:${p.mu};--ac:${p.ac};--inp:${p.inp};--sh:${p.sh};--shSm:${p.shSm}}
*{box-sizing:border-box}
html,body{margin:0;width:100%;height:100%;background:transparent;overflow:hidden;pointer-events:none;user-select:none;-webkit-user-select:none;font:12px/1.45 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;color:var(--fg);-webkit-font-smoothing:antialiased}
#tip{position:absolute;top:${OCFB_PAD}px;left:${OCFB_PAD}px;max-width:300px;min-width:96px;background:var(--bg);color:var(--fg);border:1px solid var(--bd);border-radius:8px;box-shadow:0 5px 14px var(--sh),0 1px 3px var(--shSm);opacity:0;transform:translate3d(0,3px,0);transition:opacity .12s cubic-bezier(.2,0,0,1),transform .14s cubic-bezier(.16,1,.3,1);overflow:hidden}
#tip.show{opacity:1;transform:translate3d(0,0,0)}
#tip.simple{min-width:0;max-width:260px}
#tip.voice{min-width:148px;max-width:316px;border-radius:10px;border-color:color-mix(in srgb,var(--ac) 38%,var(--bd));box-shadow:0 6px 16px var(--sh),0 1px 4px var(--shSm)}
#tip.voice.ai{border-color:color-mix(in srgb,#2ed99a 44%,var(--bd))}
.vc{display:flex;flex-direction:column;gap:4px;padding:7px 11px}
.vc-st{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--mu);line-height:1.35}
.vc-dot{width:7px;height:7px;border-radius:50%;background:#30a8ff;flex:none;box-shadow:0 0 0 2px rgba(48,168,255,.2);animation:vcPulse 1.15s ease-in-out infinite}
#tip.voice.ai .vc-dot{background:#2ed99a;box-shadow:0 0 0 2px rgba(46,217,154,.2)}
@keyframes vcPulse{0%,100%{transform:scale(.88);opacity:.72}50%{transform:scale(1.16);opacity:1}}
.vc-row{display:flex;align-items:flex-start;gap:6px;line-height:1.45;word-break:break-word}
.vc-tag{flex:none;font-size:10.5px;font-weight:600;line-height:16px;padding:0 5px;border-radius:4px;margin-top:1px;background:color-mix(in srgb,var(--ac) 18%,var(--hv));color:var(--fg)}
.vc-row.ai .vc-tag{background:color-mix(in srgb,#2ed99a 20%,var(--hv))}
.vc-tx{flex:1;min-width:0;font-size:12.5px;color:var(--fg);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.vc-row.sub .vc-tx{font-size:11.5px;color:var(--mu);-webkit-line-clamp:2}
.ts{display:flex;align-items:center;gap:6px;padding:5px 9px;white-space:nowrap}
.ts svg{width:13px;height:13px;fill:none;stroke:var(--ac);stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;flex:none}
.ts .st{font-size:11.5px;font-weight:500;color:var(--fg)}
.ts .sh{font-size:11px;color:var(--mu)}
.th{display:flex;align-items:center;gap:6px;padding:6px 9px;border-bottom:1px solid color-mix(in srgb,var(--bd) 78%,transparent);background:color-mix(in srgb,var(--hv) 45%,var(--bg))}
.th svg{width:13.5px;height:13.5px;fill:none;stroke:var(--ac);stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;flex:none}
.th .tt{flex:1;min-width:0;font-size:12px;font-weight:600;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.th .tb{flex:none;font-size:10px;line-height:14px;padding:0 5px;border-radius:3px;border:1px solid var(--bd);color:var(--mu)}
.tbod{padding:7px 9px;font-size:11.5px;line-height:1.5;color:var(--mu);white-space:pre-wrap;word-break:break-word;overflow:hidden;display:-webkit-box;-webkit-line-clamp:10;-webkit-box-orient:vertical;max-height:186px}
.tbod.empty{font-style:italic;opacity:.75}
.tatt{display:flex;align-items:center;gap:5px;padding:0 9px 6px;font-size:11px;color:var(--mu)}
.tatt svg{width:12px;height:12px;fill:none;stroke:var(--mu);stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round;flex:none}
.tatt span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tf{display:flex;align-items:center;gap:5px;padding:4px 9px;border-top:1px solid color-mix(in srgb,var(--bd) 70%,transparent);font-size:10.5px;color:var(--mu);opacity:.85}
.tf svg{width:11.5px;height:11.5px;fill:none;stroke:currentColor;stroke-width:1.3;stroke-linecap:round;stroke-linejoin:round;flex:none}
@media(prefers-reduced-motion:reduce){#tip{transition:none!important;transform:none!important}}
</style></head><body><div id="tip"></div><script>
const tip=document.getElementById("tip");
const ICONS={
  prompt:'<svg viewBox="0 0 16 16"><rect x="2.4" y="2.8" width="11.2" height="10.4" rx="1.5"/><path d="M5.2 6.2L7.3 8l-2.1 1.8M8.5 9.8h2.3"/></svg>',
  math:'<svg viewBox="0 0 16 16"><path d="M12 3.2H4.2L8.3 8l-4.1 4.8H12"/></svg>',
  pelican:'<svg viewBox="0 0 16 16"><path d="M12.8 3.2L8.4 7.6M13.2 2.8a1.6 1.6 0 0 1 0 2.3L6.9 11.4l-3.7 1.4 1.4-3.7 6.3-6.3a1.6 1.6 0 0 1 2.3 0z"/></svg>',
  brand:'<svg viewBox="0 0 18 18"><path d="M6.4 5.5L3 9l3.4 3.5M11.6 5.5L15 9l-3.4 3.5"/><path d="M10.1 4.6L7.9 13.4"/></svg>',
  clip:'<svg viewBox="0 0 16 16"><path d="M10.8 4.4L5.6 9.6a1.7 1.7 0 0 0 2.4 2.4l5.2-5.2a3 3 0 0 0-4.2-4.2L3.5 8.1a4.2 4.2 0 0 0 6 6l4.6-4.6"/></svg>',
  copy:'<svg viewBox="0 0 16 16"><rect x="5" y="4.5" width="7.5" height="8.5" rx="1.3"/><path d="M3.5 10.5V3.8A1.3 1.3 0 0 1 4.8 2.5h5.7"/></svg>'
};
function esc(s){return String(s||"").replace(/[<>&"]/g,c=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;"})[c]);}
function applyPalette(pl){
  if(!pl)return;
  const r=document.documentElement.style;
  for(const k of ["bg","hv","bd","fg","mu","ac","inp","sh","shSm"])if(pl[k])r.setProperty("--"+k,pl[k]);
}
let tipTicket=0,tipRaf=0;
window.ocfb.on("ocfb:tip-theme",applyPalette);
window.ocfb.on("ocfb:tip-hide",()=>{
  ++tipTicket;
  if(tipRaf){cancelAnimationFrame(tipRaf);tipRaf=0;}
  tip.style.transition="none";
  tip.classList.remove("show");
  void tip.offsetWidth;
  tip.style.transition="";
});
window.ocfb.on("ocfb:tip-show",v=>{
  if(!v)return;
  const tk=++tipTicket;
  if(tipRaf){cancelAnimationFrame(tipRaf);tipRaf=0;}
  applyPalette(v.palette);
  const keepShow=v.kind==="voice"&&tip.classList.contains("voice")&&tip.classList.contains("show");
  if(!keepShow){tip.style.transition="none";tip.classList.remove("show");}
  if(v.kind==="voice"){
    tip.className="voice"+(v.phase==="speaking"?" ai":"")+(keepShow?" show":"");
    const u=String(v.userText||"").trim(),a=String(v.aiText||"").trim(),st=String(v.status||"").trim();
    let html='<div class="vc">';
    if(u&&a){
      html+='<div class="vc-row sub"><span class="vc-tag">你</span><span class="vc-tx">'+esc(u)+'</span></div>';
      html+='<div class="vc-row ai"><span class="vc-tag">AI</span><span class="vc-tx">'+esc(a)+'</span></div>';
    }else if(u){
      html+='<div class="vc-row"><span class="vc-tag">你</span><span class="vc-tx">'+esc(u)+'</span></div>';
      if(st)html+='<div class="vc-st"><span class="vc-dot"></span><span>'+esc(st)+'</span></div>';
    }else{
      html+='<div class="vc-st"><span class="vc-dot"></span><span>'+esc(st||"正在听你说话…")+'</span></div>';
    }
    html+='</div>';
    tip.innerHTML=html;
  }else if(v.kind==="prompt"){
    tip.className="";
    const ico=ICONS[v.icon]||ICONS.prompt;
    const raw=String(v.body||"").trim();
    const bodyText=raw?(v.truncated?raw+"…":raw):"";
    let html='<div class="th">'+ico+'<span class="tt">'+esc(v.title||"")+'</span>'+(v.badge?'<span class="tb">'+esc(v.badge)+'</span>':'')+'</div>';
    if(bodyText){html+='<div class="tbod">'+esc(bodyText)+'</div>';}
    else if(!v.partLabel){html+='<div class="tbod empty">（无文本内容）</div>';}
    if(v.partLabel){html+='<div class="tatt">'+ICONS.clip+'<span>'+esc(v.partLabel)+'</span></div>';}
    html+='<div class="tf">'+ICONS.copy+'<span>单击复制到剪贴板</span></div>';
    tip.innerHTML=html;
  }else{
    tip.className="simple";
    const ico=v.hint?ICONS.brand:"";
    tip.innerHTML='<div class="ts">'+ico+'<span class="st">'+esc(v.title||"")+'</span>'+(v.hint?'<span class="sh">'+esc(v.hint)+'</span>':'')+'</div>';
  }
  void tip.offsetWidth;
  const w=Math.ceil(tip.offsetWidth),h=Math.ceil(tip.offsetHeight);
  window.ocfb.tipSized({seq:v.seq,w,h});
  if(!keepShow){
    tip.style.transition="";
    tipRaf=requestAnimationFrame(()=>{tipRaf=0;if(tk===tipTicket)tip.classList.add("show");});
  }
});
</script></body></html>`;
}
function ocfbWaitHtml(kind, message, tc) {
  const p = ocfbPalette(kind, tc);
  const msg = String(message || "正在连接 AllDe…").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]).replace(/&lt;br&gt;/g, "<br>");
  return `<!doctype html><html><head><meta charset="utf-8"><title>AllDe</title><style>
:root{--ox:100%;--oy:100%;--tx:0px;--ty:0px}
*{box-sizing:border-box}
html,body{margin:0;height:100%;background:transparent;overflow:hidden;font:13px/1.5 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",sans-serif;-webkit-font-smoothing:antialiased}
#app{position:absolute;inset:${OCFB_PAD}px;display:flex;flex-direction:column;background:${p.page};color:${p.fg};border:1px solid ${p.bd};border-radius:12px;box-shadow:0 6px 16px ${p.sh},0 1px 4px ${p.shSm};overflow:hidden;transform-origin:var(--ox) var(--oy);will-change:transform,opacity;transform:translate3d(0,0,0) scale(1);opacity:1;transition:transform .25s cubic-bezier(.16,1,.3,1),opacity .17s cubic-bezier(.2,0,0,1)}
#app.closed{transform:translate3d(var(--tx),var(--ty),0) scale(.76);opacity:0;pointer-events:none;transition:transform .19s cubic-bezier(.32,0,.67,0),opacity .15s ease-in}
#app{--r:20px;--cx:clamp(var(--r),var(--ox,50%),calc(100% - var(--r)));--cy:clamp(var(--r),var(--oy,50%),calc(100% - var(--r)));clip-path:inset(-${OCFB_PAD}px round 12px);transition:clip-path 240ms cubic-bezier(.2,.82,.22,1), opacity 160ms ease-out, transform 240ms cubic-bezier(.2,.82,.22,1)}#app.closed{transform:scale(.985);clip-path:inset(calc(var(--cy) - var(--r)) calc(100% - var(--cx) - var(--r)) calc(100% - var(--cy) - var(--r)) calc(var(--cx) - var(--r)) round var(--r));transition:clip-path 180ms cubic-bezier(.34,0,.55,1), opacity 150ms ease-in, transform 180ms ease-in}
.t{height:38px;flex:none;display:flex;align-items:center;gap:8px;padding:0 8px 0 13px;background:${p.bg};border-bottom:1px solid ${p.bd};-webkit-app-region:drag}
.t svg.mk{width:15px;height:15px;fill:none;stroke:${p.ac};stroke-width:1.35;stroke-linecap:round;stroke-linejoin:round;flex:none}
.t b{flex:1;font-weight:600;font-size:12.5px}
.t button{-webkit-app-region:no-drag;background:none;border:0;color:${p.mu};width:26px;height:26px;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;transition:background-color .1s,color .1s}
.t button svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.35;stroke-linecap:round}
.t button:hover{background:${p.hv};color:${p.fg}}
.m{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:28px 24px;text-align:center;color:${p.mu};font-size:12.5px}
.sp{width:24px;height:24px;fill:none;stroke-width:1.5;animation:sp 1.05s linear infinite}
.sp .tr{stroke:${p.bd};opacity:.45}
.sp .ar{stroke:${p.ac};stroke-linecap:round;stroke-dasharray:18 46}
.act{height:28px;padding:0 14px;border:1px solid ${p.inpBd};background:transparent;color:${p.fg};border-radius:6px;font:12px inherit;cursor:pointer;transition:background-color .1s}
.act:hover{background:${p.hv}}
@keyframes sp{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:0s!important}#b,#m,#app{transform:none!important}}
</style></head><body><div id="app" class="closed"><div class="t"><svg class="mk" viewBox="0 0 18 18"><path d="M6.4 5.5L3 9l3.4 3.5M11.6 5.5L15 9l-3.4 3.5"/><path d="M10.1 4.6L7.9 13.4"/></svg><b>AllDe</b><button aria-label="收起 (Esc)" id="x"><svg viewBox="0 0 16 16"><path d="M3.5 8h9"/></svg></button></div><div class="m"><svg class="sp" viewBox="0 0 24 24"><circle class="tr" cx="12" cy="12" r="9.5"/><circle class="ar" cx="12" cy="12" r="9.5"/></svg><div>${msg}</div><button class="act" id="openM" type="button">打开主窗口</button></div></div><script>
const app=document.getElementById("app");let closing=false,ticket=0,closeTimer=0,stageRaf1=0,stageRaf2=0;
let ignoreMouse=true;
function setIgnore(v){const next=!!v;if(next===ignoreMouse)return;ignoreMouse=next;window.ocfb.setIgnoreMouse(next);}
function hitWait(x,y){if(closing||app.classList.contains("closed"))return false;const r=app.getBoundingClientRect();return x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom;}
window.addEventListener("mousemove",e=>setIgnore(!hitWait(e.clientX,e.clientY)),{passive:true});
document.addEventListener("mouseleave",()=>setIgnore(true));
function cancelStageRaf(){if(stageRaf1){cancelAnimationFrame(stageRaf1);stageRaf1=0;}if(stageRaf2){cancelAnimationFrame(stageRaf2);stageRaf2=0;}}
function collapse(){if(closing)return;setIgnore(true);const t=++ticket;cancelStageRaf();closing=true;window.ocfb.panelClosing();app.inert=true;app.classList.add("closed");clearTimeout(closeTimer);closeTimer=setTimeout(()=>{if(t===ticket&&closing)window.ocfb.hidePanel();},matchMedia("(prefers-reduced-motion: reduce)").matches?0:195);}
function stageOpen(o,ack){
  const reverse=closing,t=++ticket;cancelStageRaf();closing=false;clearTimeout(closeTimer);app.inert=false;
  const ackSeq=o&&typeof o.seq==="number"?o.seq:undefined;
  if(!reverse){app.style.transition="none";app.classList.add("closed");}
  if(o){app.style.setProperty("--ox",o.ox+"px");app.style.setProperty("--oy",o.oy+"px");app.style.setProperty("--tx",(o.tx||0)+"px");app.style.setProperty("--ty",(o.ty||0)+"px");}
  app.style.setProperty("--r",((o&&o.radius)||20)+"px");
  void app.offsetWidth;
  if(reverse||matchMedia("(prefers-reduced-motion: reduce)").matches){
    app.style.transition="";
    if(ack)window.ocfb.openStaged(ackSeq);
    app.classList.remove("closed");
    return;
  }
  stageRaf1=requestAnimationFrame(()=>{
    stageRaf1=0;
    if(t!==ticket)return;
    app.style.transition="";
    stageRaf2=requestAnimationFrame(()=>{
      stageRaf2=0;
      if(t!==ticket)return;
      if(ack)window.ocfb.openStaged(ackSeq);
      app.classList.remove("closed");
    });
  });
}
document.getElementById("x").onclick=collapse;
document.getElementById("openM").onclick=()=>{window.ocfb.showMain();collapse();};
document.addEventListener("keydown",e=>{if(e.key==="Escape")collapse();});
window.ocfb.on("ocfb:prepare-open",o=>stageOpen(o,true));
window.ocfb.on("ocfb:shown",o=>stageOpen(o,false));
window.ocfb.on("ocfb:reset-closed",()=>{setIgnore(true);++ticket;cancelStageRaf();clearTimeout(closeTimer);closing=false;app.inert=true;app.style.transition="none";app.classList.add("closed");void app.offsetWidth;app.style.transition="";});
window.ocfb.on("ocfb:collapse",collapse);
window.ocfb.panelReady();
setTimeout(()=>window.ocfb.reconnect(),2000);
</script></body></html>`;
}
function ocfbOverlayHtml(inkScript, kind, tc) {
  const p = ocfbPalette(kind, tc);
  return `<!doctype html><html><head><meta charset="utf-8"><title>AllDe 截图</title><style>
:root{--bg:${p.page};--surface:${p.bg};--border:${p.bd};--hover:${p.hv};--focus:${p.ac};--fg:${p.fg};--muted:${p.mu};--input-bg:${p.inp};--sh:${p.sh};--vscode-editor-background:${p.page};--vscode-editorWidget-background:${p.bg};--vscode-widget-border:${p.bd};--vscode-toolbar-hoverBackground:${p.hv};--vscode-focusBorder:${p.ac};--vscode-foreground:${p.fg};--vscode-descriptionForeground:${p.mu};--vscode-input-background:${p.inp};--vscode-button-background:${p.ac};--vscode-button-hoverBackground:${p.acHv || p.ac};--vscode-button-foreground:${p.acFg || "#fff"}}
html,body{margin:0;width:100%;height:100%;overflow:hidden;cursor:crosshair;background:transparent;user-select:none}
canvas{position:fixed;inset:0}
#h{position:fixed;left:50%;top:18px;transform:translateX(-50%) translateY(-4px);background:var(--surface);color:var(--fg);border:1px solid var(--border);box-shadow:0 6px 20px var(--sh);font:12px/1.4 "Segoe UI Variable Text","Segoe UI","Microsoft YaHei UI",sans-serif;padding:5px 12px;border-radius:8px;pointer-events:none;opacity:0;transition:opacity .16s ease,transform .18s cubic-bezier(.16,1,.3,1)}
body.dim #h{opacity:1;transform:translateX(-50%) translateY(0)}
#screen{width:100%;height:100%}body.editing #h{display:none}#editor{position:fixed;inset:0;cursor:default}#editor:empty{display:none}
</style></head><body><canvas id="screen"></canvas><canvas id="c"></canvas><div id="h">拖动框选，松开即可标注 · Esc 或右键取消</div><div id="editor"></div>
<script src="data:text/javascript;base64,${inkScript}"></script><script>
const c=document.getElementById('c'),g=c.getContext('2d'),screenImage=document.getElementById('screen'),editor=document.getElementById('editor');
let r=null,s=false,done=false,dim=false,editing,acColor=${JSON.stringify(p.ac)},bgColor=${JSON.stringify(p.bg)},fgColor=${JSON.stringify(p.fg)},bdColor=${JSON.stringify(p.bd)};
function applyOvPalette(pl){
  if(!pl)return;
  acColor=pl.ac||acColor;bgColor=pl.bg||bgColor;fgColor=pl.fg||fgColor;bdColor=pl.bd||bdColor;
  const rs=document.documentElement.style;
  const pairs=[["--bg",pl.page],["--surface",pl.bg],["--border",pl.bd],["--hover",pl.hv],["--focus",pl.ac],["--fg",pl.fg],["--muted",pl.mu],["--input-bg",pl.inp],["--sh",pl.sh],["--vscode-editor-background",pl.page],["--vscode-editorWidget-background",pl.bg],["--vscode-widget-border",pl.bd],["--vscode-toolbar-hoverBackground",pl.hv],["--vscode-focusBorder",pl.ac],["--vscode-foreground",pl.fg],["--vscode-descriptionForeground",pl.mu],["--vscode-input-background",pl.inp],["--vscode-button-background",pl.ac],["--vscode-button-hoverBackground",pl.acHv||pl.ac],["--vscode-button-foreground",pl.acFg||"#fff"]];
  for(const[k,v]of pairs)if(v)rs.setProperty(k,v);
  draw();
}
window.ocfb.on('ocfb:theme',applyOvPalette);
function size(){c.width=innerWidth;c.height=innerHeight;draw();}
function draw(){g.clearRect(0,0,c.width,c.height);g.fillStyle=dim?"rgba(0,0,0,.34)":"rgba(0,0,0,.004)";g.fillRect(0,0,c.width,c.height);if(!r)return;const x=Math.min(r.x0,r.x1),y=Math.min(r.y0,r.y1),w=Math.abs(r.x1-r.x0),h=Math.abs(r.y1-r.y0);g.clearRect(x,y,w,h);g.fillStyle="rgba(0,0,0,.004)";g.fillRect(x,y,w,h);g.strokeStyle=acColor;g.lineWidth=1.5;g.strokeRect(x+.5,y+.5,w,h);g.fillStyle=acColor;for(const[px,py]of[[x,y],[x+w,y],[x,y+h],[x+w,y+h]])g.fillRect(px-2.5,py-2.5,5,5);const t=w+" × "+h;g.font="11.5px Consolas,Segoe UI,sans-serif";const tw=g.measureText(t).width+12;const ty=Math.max(4,y-24);g.fillStyle=bgColor;g.fillRect(x,ty,tw,19);g.strokeStyle=bdColor;g.strokeRect(x+.5,ty+.5,tw-1,18);g.fillStyle=fgColor;g.fillText(t,x+6,ty+13.5);}
function finish(v){if(done)return;done=true;window.ocfb.overlayDone(v);}
function reset(){done=true;editing?.abort();editing=null;r=null;s=false;dim=false;screenImage.width=0;document.body.classList.remove('dim','editing');size();}
function annotate(){
  const x=Math.min(r.x0,r.x1),y=Math.min(r.y0,r.y1),w=Math.abs(r.x1-r.x0),h=Math.abs(r.y1-r.y0);
  if(w<4||h<4){r=null;draw();return;}
  const kx=screenImage.width/innerWidth,ky=screenImage.height/innerHeight;
  const source=document.createElement('canvas');source.width=Math.round(w*kx);source.height=Math.round(h*ky);
  source.getContext('2d').drawImage(screenImage,Math.round(x*kx),Math.round(y*ky),source.width,source.height,0,0,source.width,source.height);
  document.body.classList.add('editing');editing=new AbortController();
  const opened=window.allDeInk.open({mount:editor,source,signal:editing.signal,placement:()=>({x,y,w,h}),doneLabel:'完成',
    async copyImage(blob){finish({png:new Uint8Array(await blob.arrayBuffer()),copy:true});},
    async commit(blob){const bytes=new Uint8Array(await blob.arrayBuffer());finish({png:bytes});},
    onClose(){if(!done)finish(null);}
  });
  if(!opened)finish(null);
}
addEventListener("resize",size);
addEventListener('keydown',e=>{if(!editing&&e.key==='Escape')finish(null);});
addEventListener("contextmenu",e=>{e.preventDefault();finish(null);});
addEventListener('pointerdown',e=>{if(e.button!==0||done||!dim||editing||!e.isPrimary)return;c.setPointerCapture(e.pointerId);r={x0:e.clientX,y0:e.clientY,x1:e.clientX,y1:e.clientY};s=true;draw();});
function move(e){r.x1=Math.min(innerWidth,Math.max(0,e.clientX));r.y1=Math.min(innerHeight,Math.max(0,e.clientY));draw();}
addEventListener('pointermove',e=>{if(s&&e.isPrimary)move(e);});
addEventListener('pointercancel',()=>{s=false;r=null;draw();});
addEventListener('pointerup',e=>{if(!s||!e.isPrimary)return;s=false;move(e);try{annotate();}catch{finish({error:true});}});
window.ocfb.on('ocfb:overlay-start',async png=>{
  reset();done=false;window.focus();
  try{
    const img=await createImageBitmap(new Blob([png],{type:'image/png'}));
    if(done){img.close();return;}
    screenImage.width=img.width;screenImage.height=img.height;screenImage.getContext('2d').drawImage(img,0,0);img.close();
    dim=true;document.body.classList.add('dim');draw();
  }catch{finish({error:true});}
});
window.ocfb.on("ocfb:overlay-reset",reset);
size();
</script></body></html>`;
}
function ocfbDataUrl(html) {
  return "data:text/html;charset=utf-8;base64," + Buffer.from(html, "utf8").toString("base64");
}
// "Ctrl+Alt+Space" / "ctrl + shift + k" → Electron accelerator
function ocfbAccelerator(text) {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const map = { ctrl: "Ctrl", control: "Ctrl", cmd: "CommandOrControl", cmdorctrl: "CommandOrControl", commandorcontrol: "CommandOrControl", alt: "Alt", option: "Alt", shift: "Shift", win: "Super", meta: "Super", super: "Super", space: "Space", spacebar: "Space", esc: "Escape", escape: "Escape", enter: "Enter", return: "Enter", tab: "Tab", backspace: "Backspace", delete: "Delete", del: "Delete", insert: "Insert", ins: "Insert", home: "Home", end: "End", pageup: "PageUp", pagedown: "PageDown", up: "Up", down: "Down", left: "Left", right: "Right", plus: "Plus" };
  const parts = raw.split("+").map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return "";
  return parts.map((p) => { const k = p.toLowerCase(); if (map[k]) return map[k]; if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(p)) return p.toUpperCase(); return p.length === 1 ? p.toUpperCase() : p; }).join("+");
}
function ocfbClamp(v, lo, hi, d) { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; }

var ocfbStarted = false;
function ocfbStart() {
  if (ocfbStarted) return;
  ocfbStarted = true;
  const { app, BrowserWindow, screen, globalShortcut, desktopCapturer, clipboard, ipcMain, nativeImage, session, dialog } = ocfbElectron;
  const dir = ocfbPath.join(app.getPath("userData"), "floatball");
  const F = { config: ocfbPath.join(dir, "config.json"), state: ocfbPath.join(dir, "state.json"), endpoint: ocfbPath.join(dir, "endpoint.json"), command: ocfbPath.join(dir, "command.json"), status: ocfbPath.join(dir, "status.json"), preload: ocfbPath.join(dir, "preload.cjs"), shots: ocfbPath.join(dir, "shots"), prompts: ocfbPath.join(dir, "prompts.json") };
  try { ocfbFs.mkdirSync(F.shots, { recursive: true }); } catch {}
  try { ocfbFs.writeFileSync(F.preload, OCFB_PRELOAD); } catch {}
  try { const old = Date.now() - 7 * 864e5; for (const n of ocfbFs.readdirSync(F.shots)) { const f = ocfbPath.join(F.shots, n); try { if (ocfbFs.statSync(f).mtimeMs < old) ocfbFs.unlinkSync(f); } catch {} } } catch {}
  const readJson = (f) => { try { return JSON.parse(ocfbFs.readFileSync(f, "utf8")); } catch { return null; } };
  const writeJson = (f, v) => { try { const t = f + ".tmp" + process.pid; ocfbFs.writeFileSync(t, JSON.stringify(v, null, 2)); ocfbFs.renameSync(t, f); } catch {} };
  const normCfg = (c) => {
    const v = { ...OCFB_DEFAULTS, ...(c && typeof c === "object" ? c : {}) };
    v.enabled = v.enabled !== false; v.showOnStartup = v.showOnStartup !== false;
    v.hotkey = typeof v.hotkey === "string" ? v.hotkey : OCFB_DEFAULTS.hotkey;
    v.opacity = ocfbClamp(v.opacity, 0.3, 1, OCFB_DEFAULTS.opacity); v.panelOpacity = ocfbClamp(v.panelOpacity, 0.5, 1, 1);
    v.ballSize = Math.round(ocfbClamp(v.ballSize, 32, 72, OCFB_DEFAULTS.ballSize)); v.panelWidth = Math.round(ocfbClamp(v.panelWidth, 320, 900, 400)); v.panelHeight = Math.round(ocfbClamp(v.panelHeight, 360, 1200, 560));
    v.themeKind = Number(v.themeKind) || 2;
    v.themeColors = v.themeColors && typeof v.themeColors === "object" ? v.themeColors : null;
    return v;
  };
  let cfg = normCfg(readJson(F.config));
  let st = readJson(F.state) || {};
  let ball = null, panel = null, overlay = null, menu = null, tip = null, overlayResolve = null;
  let panelUrl = "", panelReady = false, hotkeyOk = null, hotkeyUsed = "", busy = false, capturing = false, dragStart = null, resizeStart = null;
  let collapseTimer = 0, ballHideTimer = 0, ballShowTimer = 0, panelClosing = false, ballHiding = false, ballOpening = false, motionSeq = 0;
  let panelOpening = false, panelLoadCb = null;
  const motionDelay = ms => {
    try { const s = ocfbElectron.systemPreferences?.getAnimationSettings?.(); return s?.prefersReducedMotion || s?.shouldRenderRichAnimation === false ? 0 : ms; }
    catch { return ms; }
  };
  let lastMain = null;
  const ours = (w) => !!w && (w === ball || w === panel || w === overlay || w === menu || w === tip);
  const alive = (w) => !!w && !w.isDestroyed();
  const ses = session.fromPartition("ocfb");
  try { ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === "media" || perm === "clipboard-read" || perm === "clipboard-sanitized-write")); } catch {}
  try { ses.setPermissionCheckHandler((_wc, perm) => perm === "media" || perm === "clipboard-read" || perm === "clipboard-sanitized-write"); } catch {}
  const webPrefs = () => ({ preload: F.preload, sandbox: true, contextIsolation: true, nodeIntegration: false, session: ses, spellcheck: false, backgroundThrottling: false });
  const fromOurs = (e) => [ball, panel, overlay, menu, tip].some((w) => alive(w) && w.webContents === e.sender);
  const ballVisible = () => alive(ball) && ball.isVisible() && !ballHiding && !ballOpening;
  const ballPendingShow = () => !!(ballShowTimer || ballStageTimer || ballOpening);
  const panelVisible = () => alive(panel) && panel.isVisible() && !panelClosing && !panelOpening;
  const writeStatus = () => writeJson(F.status, { pid: process.pid, at: Date.now(), enabled: cfg.enabled, hotkey: hotkeyUsed, hotkeyOk, ballVisible: ballVisible(), panelVisible: panelVisible(), visible: ballVisible() || panelVisible() });
  const mainWindows = () => BrowserWindow.getAllWindows().filter((w) => alive(w) && !ours(w) && /workbench/i.test(w.webContents.getURL() || ""));
  const saveState = () => writeJson(F.state, st);

  // ---- 透明边鼠标穿透（避免 OCFB_PAD 阴影留白区挡住其他软件点击） ----
  const ignoreState = new WeakMap();
  let mouseGuardTimer = 0, tipAnchor = null;
  const cursorInBounds = (c, b) => !!b && c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
  const cursorInBallCircle = (c) => {
    if (!alive(ball) || !ball.isVisible()) return false;
    const p = c || screen.getCursorScreenPoint();
    const b = ball.getBounds();
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const rad = cfg.ballSize / 2 + 2;
    const dx = p.x - cx, dy = p.y - cy;
    return dx * dx + dy * dy <= rad * rad;
  };
  const cursorInPanelInner = (c) => {
    if (!alive(panel) || !panel.isVisible()) return false;
    const p = c || screen.getCursorScreenPoint();
    const b = panel.getBounds();
    return p.x >= b.x + OCFB_PAD && p.x < b.x + b.width - OCFB_PAD && p.y >= b.y + OCFB_PAD && p.y < b.y + b.height - OCFB_PAD;
  };
  const tickMouseGuard = () => {
    let need = false;
    const c = screen.getCursorScreenPoint();
    if (alive(ball) && ignoreState.get(ball) === false) {
      if (dragStart) need = true;
      else if (!ballVisible() || !cursorInBallCircle(c)) applyIgnoreMouse(ball, true);
      else need = true;
    }
    if (alive(panel) && panelVisible()) {
      need = true;
      if (!pDrag && !resizeStart) {
        if (ignoreState.get(panel) === false) {
          if (!cursorInBounds(c, panel.getBounds())) applyIgnoreMouse(panel, true);
        } else if (cursorInPanelInner(c)) {
          applyIgnoreMouse(panel, false);
        }
      }
    } else if (alive(panel) && ignoreState.get(panel) === false) {
      applyIgnoreMouse(panel, true);
    }
    if (alive(menu) && ignoreState.get(menu) === false) {
      if (menuPickerOpen) need = true;
      else if (!menu.isVisible() || menuClosing || menuOpening || !cursorInBounds(c, menu.getBounds())) applyIgnoreMouse(menu, true);
      else need = true;
    }
    if (tipAnchor && tipAnchor.source === "ball") {
      if (!ballVisible() || dragStart || panelOpening || panelVisible() || (alive(menu) && menu.isVisible() && !menuClosing) || !cursorInBallCircle(c)) {
        hideTip();
        if (canShowVoiceCaption()) syncVoiceCaptionTip();
      } else {
        need = true;
      }
    }
    if (!need && mouseGuardTimer) { clearInterval(mouseGuardTimer); mouseGuardTimer = 0; }
  };
  const syncMouseGuard = () => {
    const active = (alive(ball) && ignoreState.get(ball) === false) || (alive(panel) && (panelVisible() || ignoreState.get(panel) === false)) || (alive(menu) && ignoreState.get(menu) === false) || !!(tipAnchor && tipAnchor.source === "ball");
    if (active && !mouseGuardTimer) { mouseGuardTimer = setInterval(tickMouseGuard, 100); try { mouseGuardTimer.unref?.(); } catch {} }
    else if (!active && mouseGuardTimer) { clearInterval(mouseGuardTimer); mouseGuardTimer = 0; }
  };
  const applyIgnoreMouse = (w, ignore) => {
    if (!alive(w)) return;
    const next = !!ignore;
    if (ignoreState.get(w) === next) { syncMouseGuard(); return; }
    ignoreState.set(w, next);
    try { if (next) w.setIgnoreMouseEvents(true, { forward: true }); else w.setIgnoreMouseEvents(false); } catch {}
    syncMouseGuard();
  };

  // ---- 位置工具 ----
  const ballWin = () => cfg.ballSize + OCFB_PAD * 2;
  const lockBallSize = () => { if (!alive(ball)) return; const s = ballWin(); try { ball.setMinimumSize(1, 1); ball.setMaximumSize(s, s); ball.setMinimumSize(s, s); } catch {} };
  const fitIntoScreen = (x, y, w, h) => {
    const d = screen.getDisplayMatching({ x: Math.round(x), y: Math.round(y), width: Math.round(w), height: Math.round(h) });
    const wa = d.workArea;
    return { x: Math.round(Math.min(Math.max(x, wa.x - OCFB_PAD), wa.x + wa.width - w + OCFB_PAD)), y: Math.round(Math.min(Math.max(y, wa.y - OCFB_PAD), wa.y + wa.height - h + OCFB_PAD)), wa };
  };
  const defaultBallPos = () => {
    const wa = screen.getPrimaryDisplay().workArea;
    return { x: wa.x + wa.width - ballWin() - 16, y: wa.y + Math.round(wa.height * 0.62) };
  };
  const ballPos = () => {
    const s = ballWin();
    const p0 = Number.isFinite(st.x) && Number.isFinite(st.y) ? { x: st.x, y: st.y } : defaultBallPos();
    const p = fitIntoScreen(p0.x, p0.y, s, s);
    return { x: p.x, y: p.y, width: s, height: s };
  };

  // ---- 球 ----
  const ensureBall = () => {
    if (alive(ball)) return ball;
    const b = ballPos();
    ball = new BrowserWindow({ ...b, frame: false, transparent: true, resizable: false, movable: true, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: true, hasShadow: false, thickFrame: false, show: false, title: "AllDe 悬浮球", backgroundColor: "#00000000", webPreferences: webPrefs() });
    ball.setAlwaysOnTop(true, "floating");
    applyIgnoreMouse(ball, true);
    ball.on("hide", () => applyIgnoreMouse(ball, true));
    ball.setBounds(b);
    lockBallSize();
    // 球窗口固定为正方形：跨不同缩放的显示器拖动、DPI 变化后 Windows 会改窗口尺寸，这里改回
    ball.on("resize", () => { try { const s = ballWin(), r = ball.getBounds(); if (Math.abs(r.width - s) > 1 || Math.abs(r.height - s) > 1) ball.setBounds({ x: r.x, y: r.y, width: s, height: s }); } catch {} });
    ball.webContents.on("zoom-changed", () => { try { ball.webContents.setZoomFactor(1); } catch {} });
    ball.setOpacity(cfg.opacity);
    ball.loadURL(ocfbDataUrl(ocfbBallHtml(cfg.themeKind, cfg.themeColors)));
    ball.webContents.on("did-finish-load", () => {
      try {
        ball.webContents.setZoomFactor(1);
        ball.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {});
        ball.webContents.send("ocfb:busy", busy);
        ball.webContents.send("ocfb:live-voice", { enabled: !!st.liveVoice });
        ball.webContents.send("ocfb:theme", ocfbPalette(cfg.themeKind, cfg.themeColors));
      } catch {}
    });
    ball.webContents.on("render-process-gone", () => {
      const dead = ball;
      ball = null;
      try { if (alive(dead)) dead.destroy(); } catch {}
      if (cfg.enabled && !st.hidden && !panelVisible()) setTimeout(() => showBall(), 200);
    });
    ball.on("closed", () => { ball = null; });
    return ball;
  };
  let ballStageCb = null, ballStageTimer = 0, openStageCb = null, openStageTimer = 0;
  const rich = makeRichClipboard({dir, temp: app.getPath("temp"), clipboard, nativeImage});
  const loadPrompts = () => {
    const raw = readJson(F.prompts);
    const defaults = [
      { id: "default-math", title: "数学家", text: OCFB_DEFAULT_MATH_PROMPT, builtin: true },
      { id: "default-pelican", title: "鹈鹕", text: OC_PELICAN_PROMPT, builtin: true }
    ];
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.items)) {
      writeJson(F.prompts, { version: 1, seededMath: true, items: defaults });
      return defaults;
    }
    const seen = new Set();
    let dirty = !raw.seededMath;
    const items = [];
    raw.items.forEach((x, idx) => {
      if (!x || typeof x !== "object") return;
      const builtin = defaults.find((d) => d.id === x.id);
      if (builtin) {
        if (seen.has(x.id)) { dirty = true; return; }
        seen.add(x.id);
        if (!x.builtin || x.title !== builtin.title || x.text !== builtin.text) dirty = true;
        items.push(builtin);
        return;
      }
      const parts = rich.refs(x.id, x.parts);
      if ((typeof x.text !== "string" || !x.text.trim()) && !parts.length) return;
      items.push({
        id: String(x.id || "p_" + idx),
        title: typeof x.title === "string" ? x.title.trim().slice(0, 60) : "",
        text: typeof x.text === "string" ? x.text : "", parts
      });
    });
    for (const builtin of defaults) {
      if (seen.has(builtin.id)) continue;
      const at = builtin.id === "default-math" ? 0 : items.findIndex((x) => x.id === "default-math") + 1;
      items.splice(at, 0, builtin);
      dirty = true;
    }
    if (dirty) {
      writeJson(F.prompts, { version: 1, seededMath: true, items });
    }
    return items;
  };
  let savedPrompts = loadPrompts();
  const persistPrompts = () => {
    const tmp = F.prompts + ".tmp" + process.pid;
    ocfbFs.writeFileSync(tmp, JSON.stringify({version: 2, seededMath: true, items: savedPrompts}, null, 2));
    ocfbFs.renameSync(tmp, F.prompts);
  };
  const mapPromptsForMenu = () => savedPrompts.map((p) => ({ id: p.id, title: p.title || "", text: p.text.slice(0, 600), truncated: p.text.length > 600, count: p.parts?.length || 0, firstName: p.parts?.[0]?.name || "", builtin: !!p.builtin }));

  const clearMotionTimers = () => {
    panelLoadCb = null;
    clearTimeout(collapseTimer); collapseTimer = 0;
    clearTimeout(openStageTimer); openStageTimer = 0; openStageCb = null;
    clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null;
    clearTimeout(ballHideTimer); ballHideTimer = 0;
    clearTimeout(ballShowTimer); ballShowTimer = 0;
    ballOpening = false;
  };

  const showBall = (vec) => {
    if (!cfg.enabled) return;
    const wasHiding = ballHiding;
    const wasOpening = ballOpening;
    const seq = ++motionSeq;
    clearTimeout(ballHideTimer); ballHideTimer = 0;
    clearTimeout(ballShowTimer); ballShowTimer = 0;
    clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null;
    ballHiding = false;
    const b = ensureBall();
    const pos = ballPos();
    const cur = b.getBounds();
    if (cur.x !== pos.x || cur.y !== pos.y || cur.width !== pos.width || cur.height !== pos.height) b.setBounds(pos);
    // Already visible and not fading out / staging: keep steady without snapping to opacity 0 (.stage).
    if (b.isVisible() && !wasHiding && !wasOpening) {
      try { b.setAlwaysOnTop(true, "floating"); } catch {}
      if (!capturing && Math.abs(b.getOpacity() - cfg.opacity) > 0.005) b.setOpacity(cfg.opacity);
      try { b.moveTop(); } catch {}
      try { b.webContents.send("ocfb:ensure-visible"); } catch {}
      applyIgnoreMouse(b, !cursorInBallCircle());
      writeStatus();
      if (typeof syncVoiceCaptionTip === "function" && canShowVoiceCaption()) syncVoiceCaptionTip();
      return;
    }
    ballOpening = true;
    const revealBall = () => {
      if (seq !== motionSeq || !alive(b) || !cfg.enabled || st.hidden || panelVisible() || panelOpening) {
        if (seq === motionSeq) { ballOpening = false; clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null; }
        return;
      }
      clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null;
      ballOpening = false;
      const p2 = ballPos();
      const c2 = b.getBounds();
      if (c2.x !== p2.x || c2.y !== p2.y || c2.width !== p2.width || c2.height !== p2.height) b.setBounds(p2);
      try { b.setAlwaysOnTop(true, "floating"); } catch {}
      if (!capturing) b.setOpacity(cfg.opacity);
      if (!b.isVisible()) b.showInactive();
      try { b.moveTop(); } catch {}
      applyIgnoreMouse(b, !cursorInBallCircle());
      writeStatus();
      if (typeof syncVoiceCaptionTip === "function" && canShowVoiceCaption()) syncVoiceCaptionTip();
    };
    const payload = { dx: vec && typeof vec.dx === "number" ? vec.dx : 0, dy: vec && typeof vec.dy === "number" ? vec.dy : 0, seq };
    const dispatch = () => {
      if (seq !== motionSeq || st.hidden || !alive(b) || !cfg.enabled || panelVisible() || panelOpening) {
        if (seq === motionSeq) ballOpening = false;
        return;
      }
      // Show at opacity 0 first so Chromium wakes vsync rAF while keeping the window invisible until staged.
      if (!wasHiding) {
        applyIgnoreMouse(b, true);
        b.setOpacity(0);
        if (!b.isVisible()) b.showInactive();
      }
      ballStageCb = (ackSeq) => { if (ackSeq === undefined || ackSeq === seq) revealBall(); };
      ballStageTimer = setTimeout(revealBall, 140);
      try { b.webContents.send("ocfb:appear", payload); } catch { revealBall(); }
    };
    if (b.webContents.isLoading()) {
      b.webContents.once("did-finish-load", dispatch);
      return;
    }
    dispatch();
  };

  const hideBallAnimated = () => {
    hideTip();
    hideMenu();
    applyIgnoreMouse(ball, true);
    if (!alive(ball) || !ball.isVisible()) { ballHiding = false; ballOpening = false; writeStatus(); return; }
    if (ballOpening) {
      motionSeq++;
      clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null;
      ballOpening = false; ballHiding = false;
      ball.setOpacity(0); ball.hide();
      writeStatus();
      return;
    }
    const seq = ++motionSeq;
    ballHiding = true;
    writeStatus();
    try { ball.webContents.send("ocfb:out", { dx: 0, dy: 4 }); } catch {}
    clearTimeout(ballHideTimer);
    ballHideTimer = setTimeout(() => {
      ballHideTimer = 0;
      if (seq !== motionSeq) return; // ballHiding 留着：ocfb:out 后渲染层是隐藏的，靠 showBall/自愈发 appear 恢复
      ballHiding = false;
      if (alive(ball)) ball.hide();
      writeStatus();
    }, motionDelay(155));
  };

  const userShow = () => {
    if (st.hidden) { st.hidden = false; saveState(); }
    if (panelOpening || panelClosing || panelVisible()) {
      motionSeq++;
      panelOpening = false; panelClosing = false; panelLoadCb = null;
      clearMotionTimers();
      if (alive(panel)) { panel.setOpacity(0); panel.hide(); try { panel.webContents.send("ocfb:reset-closed"); } catch {} }
    }
    showBall();
  };
  const userHide = () => {
    if (!st.hidden) { st.hidden = true; saveState(); }
    if (panelOpening || panelClosing || panelVisible()) { hideAll(); return; }
    hideBallAnimated();
  };
  const hideAll = () => {
    motionSeq++;
    panelClosing = panelOpening = false;
    ballHiding = false;
    clearMotionTimers();
    hideTip();
    hideMenu(true);
    if (alive(panel)) { applyIgnoreMouse(panel, true); panel.setOpacity(0); panel.hide(); try { panel.webContents.send("ocfb:reset-closed"); } catch {} }
    if (alive(ball)) { applyIgnoreMouse(ball, true); ball.setOpacity(0); ball.hide(); }
    writeStatus();
  };

  // ---- 面板（球展开后的样子） ----
  const endpoint = () => {
    const e = readJson(F.endpoint);
    if (!e || !Number.isInteger(e.port) || typeof e.token !== "string") return null;
    if (e.pid) { try { process.kill(e.pid, 0); } catch { return null; } }
    return e;
  };
  const wantUrl = () => { const e = endpoint(); return e ? `http://127.0.0.1:${e.port}/fb/panel?t=${encodeURIComponent(e.token)}` : ""; };
  const loadPanel = (force) => {
    if (!alive(panel)) return;
    const url = wantUrl();
    if (!url) { if (force || panelUrl !== "wait") { panelUrl = "wait"; panelReady = false; panel.loadURL(ocfbDataUrl(ocfbWaitHtml(cfg.themeKind, "正在等待 AllDe 主窗口就绪…<br>主窗口打开后这里会自动连接。", cfg.themeColors))); } return; }
    if (force || url !== panelUrl) {
      const target = panel; panelUrl = url; panelReady = false;
      target.loadURL(url).catch(() => {
        // A newer navigation (including the cold-start waiting view) owns the window now.
        if (!alive(target) || target !== panel || panelUrl !== url) return;
        panelUrl = "wait"; panelReady = false;
        target.loadURL(ocfbDataUrl(ocfbWaitHtml(cfg.themeKind, "连接不上 AllDe 的对话服务，正在重试…", cfg.themeColors))).catch(() => {});
      });
    }
  };
  const panelSize = () => {
    const wa = screen.getDisplayMatching(ballPos()).workArea;
    const w = ocfbClamp(st.panelW ?? cfg.panelWidth, 320, wa.width, cfg.panelWidth);
    const h = ocfbClamp(st.panelH ?? cfg.panelHeight, 300, wa.height, cfg.panelHeight);
    return { width: Math.round(w) + OCFB_PAD * 2, height: Math.round(h) + OCFB_PAD * 2 };
  };
  const ensurePanel = () => {
    if (alive(panel)) return panel;
    const sz = panelSize();
    panel = new BrowserWindow({ ...sz, frame: false, transparent: true, show: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, fullscreenable: false, maximizable: false, minimizable: false, hasShadow: false, thickFrame: false, title: "AllDe", backgroundColor: "#00000000", webPreferences: webPrefs() });
    panel.setAlwaysOnTop(true, "floating");
    applyIgnoreMouse(panel, true);
    panel.setOpacity(cfg.panelOpacity);
    panelUrl = ""; panelReady = false;
    panel.on('hide', () => { stopPDrag(); resizeStart = null; applyIgnoreMouse(panel, true); });
    panel.on("closed", () => { panel = null; panelUrl = ""; panelReady = false; panelClosing = panelOpening = false; panelLoadCb = null; writeStatus(); });
    panel.webContents.on("render-process-gone", () => { panelUrl = ""; panelReady = false; });
    panel.webContents.on("did-start-loading", () => { panelReady = false; });
    return panel;
  };
  const anchorOf = (b) => { const d = screen.getDisplayMatching(b).workArea; return { right: b.x + b.width / 2 > d.x + d.width / 2, bottom: b.y + b.height / 2 > d.y + d.height / 2 }; };
  const calcOrigin = (pBounds, bBounds, an) => {
    const right = !!(an ? an.right : st.anchor?.right);
    const bottom = !!(an ? an.bottom : st.anchor?.bottom);
    return {
      ox: Math.round(bBounds.x + bBounds.width / 2 - pBounds.x - OCFB_PAD),
      oy: Math.round(bBounds.y + bBounds.height / 2 - pBounds.y - OCFB_PAD),
      radius: cfg.ballSize / 2,
      tx: right ? 10 : -10,
      ty: bottom ? 10 : -10,
      right,
      bottom
    };
  };
  const syncBallFromPanelCorner = () => {
    if (!alive(panel)) return null;
    const p = panel.getBounds(), an = st.anchor || anchorOf(p), s = ballWin();
    st.x = an.right ? p.x + p.width - s : p.x;
    st.y = an.bottom ? p.y + p.height - s : p.y;
    saveState();
    return an;
  };
  const sendShown = () => {
    if (!panelVisible() || !panelReady) return;
    try { panel.webContents.send("ocfb:shown", calcOrigin(panel.getBounds(), ballPos(), st.anchor)); } catch {}
  };
  const showPanel = () => {
    if (!cfg.enabled) return;
    if (panelOpening || panelVisible()) { if (panelVisible()) panel.focus(); return; }
    const reversing = panelClosing;
    const wasBallOpening = ballOpening;
    const seq = ++motionSeq;
    panelClosing = false; panelOpening = true;
    clearMotionTimers();
    hideTip();
    hideMenu(true);
    if (wasBallOpening && alive(ball)) { ballHiding = false; ball.setOpacity(0); ball.hide(); }
    const p = ensurePanel();
    loadPanel(false);
    const b = ballPos(), sz = panelSize();
    const an = anchorOf(b);
    st.anchor = an;
    const x = an.right ? b.x + b.width - sz.width : b.x;
    const y = an.bottom ? b.y + b.height - sz.height : b.y;
    const f = fitIntoScreen(x, y, sz.width, sz.height);
    const targetBounds = { x: f.x, y: f.y, width: sz.width, height: sz.height };
    const origin = { ...calcOrigin(targetBounds, b, an), seq };
    p.setBounds(targetBounds);
    if (!reversing) {
      applyIgnoreMouse(p, true);
      p.setOpacity(0);
      // Wake Chromium vsync rAF while keeping window invisible so ocfb:prepare-open commits .closed before reveal.
      if (!p.isVisible()) p.showInactive();
    }
    const fadeBall = () => {
      if (!alive(ball) || !ball.isVisible()) return;
      applyIgnoreMouse(ball, true);
      ballHiding = true;
      try { ball.webContents.send("ocfb:out", { dx: an.right ? -8 : 8, dy: an.bottom ? -8 : 8 }); } catch {}
      ballHideTimer = setTimeout(() => {
        ballHideTimer = 0;
        if (seq !== motionSeq) return; // ballHiding 留着：ocfb:out 后渲染层是隐藏的，靠 showBall/自愈发 appear 恢复
        ballHiding = false;
        if (alive(ball)) ball.hide();
      }, motionDelay(150));
    };
    const revealPanel = () => {
      if (seq !== motionSeq || !panelOpening || !alive(p) || !cfg.enabled) return;
      clearTimeout(openStageTimer); openStageTimer = 0; openStageCb = panelLoadCb = null;
      panelOpening = false; fadeBall();
      if (!capturing) p.setOpacity(cfg.panelOpacity);
      if (!p.isVisible()) p.show();
      applyIgnoreMouse(p, !cursorInPanelInner());
      p.focus(); writeStatus();
    };
    const stage = () => {
      if (seq !== motionSeq || !panelOpening || !alive(p)) return;
      clearTimeout(openStageTimer); panelLoadCb = null;
      openStageCb = (ackSeq) => { if (ackSeq === undefined || ackSeq === seq) revealPanel(); };
      openStageTimer = setTimeout(revealPanel, 180);
      try { p.webContents.send("ocfb:prepare-open", origin); } catch { revealPanel(); }
    };
    if (panelReady && !p.webContents.isLoading()) stage();
    else {
      panelLoadCb = stage;
      openStageTimer = setTimeout(() => {
        if (seq !== motionSeq || !panelOpening || !alive(p)) return;
        if (panelReady) { stage(); return; }
        if (panelUrl === "wait") { revealPanel(); return; }
        panelUrl = "wait";
        p.loadURL(ocfbDataUrl(ocfbWaitHtml(cfg.themeKind, "面板仍在加载，正在重新连接…", cfg.themeColors))).catch(() => {
          if (seq === motionSeq) { panelOpening = false; panelLoadCb = null; p.setOpacity(0); p.hide(); if (!st.hidden && !ballVisible() && !ballPendingShow()) showBall(); }
        });
      }, 4000);
    }
  };

  const beginPanelCollapseHandoff = () => {
    if (panelClosing) return;
    const seq = ++motionSeq;
    panelClosing = true; panelOpening = false; panelLoadCb = null;
    applyIgnoreMouse(panel, true);
    clearTimeout(openStageTimer); openStageTimer = 0; openStageCb = null;
    clearTimeout(ballHideTimer); ballHideTimer = 0; ballHiding = false;
    const an = syncBallFromPanelCorner() || { right: true, bottom: true };
    clearTimeout(ballShowTimer);
    ballShowTimer = setTimeout(() => {
      ballShowTimer = 0;
      if (seq !== motionSeq || !cfg.enabled || st.hidden) return;
      showBall({ dx: an.right ? -8 : 8, dy: an.bottom ? -8 : 8 });
    }, motionDelay(85));
    clearTimeout(collapseTimer);
    collapseTimer = setTimeout(() => hidePanelNow(), 260);
    writeStatus();
  };

  const collapsePanel = () => {
    if (!alive(panel) || !panel.isVisible() || panelClosing) return;
    if (panelReady) {
      beginPanelCollapseHandoff();
      try { panel.webContents.send("ocfb:collapse"); } catch { hidePanelNow(); }
    } else {
      hidePanelNow();
    }
  };

  const hidePanelNow = () => {
    const wasClosing = panelClosing;
    panelClosing = false;
    panelOpening = false; panelLoadCb = null; clearTimeout(collapseTimer); collapseTimer = 0;
    clearTimeout(openStageTimer); openStageTimer = 0; openStageCb = null;
    if (!alive(panel)) { if (!st.hidden) showBall(); return; }
    const wasVisible = panel.isVisible();
    if (wasVisible) {
      if (!wasClosing) syncBallFromPanelCorner();
      applyIgnoreMouse(panel, true);
      panel.setOpacity(0);
      panel.hide();
      try { panel.webContents.send("ocfb:reset-closed"); } catch {}
    }
    if (!st.hidden && !ballPendingShow() && !ballVisible()) showBall();
    writeStatus();
  };
  const togglePanel = () => {
    if (panelOpening && alive(panel)) {
      motionSeq++; panelOpening = false; clearMotionTimers();
      panel.setOpacity(0); panel.hide();
      try { panel.webContents.send("ocfb:reset-closed"); } catch {}
      if (!st.hidden && !ballVisible() && !ballPendingShow()) showBall(); writeStatus(); return;
    }
    if (panelVisible()) collapsePanel(); else showPanel();
  };

  // ---- VS Code 简约矢量风格悬停浮层（独立穿透透明窗口，避免被窄菜单裁剪且绝不抢焦点） ----
  let tipReadyLoaded = false, tipSeq = 0, voiceCaption = null;
  const ensureTip = () => {
    if (alive(tip)) return tip;
    tipReadyLoaded = false;
    tip = new BrowserWindow({ width: 344, height: 140, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, focusable: false, hasShadow: false, thickFrame: false, show: false, title: "AllDe Tip", backgroundColor: "#00000000", webPreferences: webPrefs() });
    tip.setAlwaysOnTop(true, "pop-up-menu");
    tip.setIgnoreMouseEvents(true);
    tip.setOpacity(0);
    tip.on("closed", () => { tip = null; tipReadyLoaded = false; tipAnchor = null; });
    tip.webContents.on("did-finish-load", () => { tipReadyLoaded = true; });
    tip.loadURL(ocfbDataUrl(ocfbTipHtml(cfg.themeKind, cfg.themeColors)));
    return tip;
  };
  const hideTip = () => {
    ++tipSeq;
    tipAnchor = null;
    if (!alive(tip)) return;
    try { tip.webContents.send("ocfb:tip-hide"); } catch {}
    if (tip.isVisible()) { tip.setOpacity(0); tip.hide(); }
  };
  const canShowVoiceCaption = () => !!(voiceCaption && voiceCaption.active && st.liveVoice && cfg.enabled && !st.hidden && !capturing && !dragStart && !panelOpening && !panelVisible() && alive(ball) && ball.isVisible() && !(alive(menu) && menu.isVisible() && !menuClosing));
  const syncVoiceCaptionTip = () => {
    if (!canShowVoiceCaption()) {
      if (tipAnchor?.source === "voice") hideTip();
      return;
    }
    const t = ensureTip();
    const seq = ++tipSeq;
    const wb = ball.getBounds();
    tipAnchor = {
      seq,
      source: "voice",
      winBounds: wb,
      rect: { x: wb.x + OCFB_PAD, y: wb.y + OCFB_PAD, width: Math.max(1, wb.width - OCFB_PAD * 2), height: Math.max(1, wb.height - OCFB_PAD * 2) }
    };
    const payload = { ...voiceCaption, kind: "voice", seq, palette: ocfbPalette(cfg.themeKind, cfg.themeColors) };
    const dispatch = () => {
      if (seq !== tipSeq || !alive(t)) return;
      try { t.webContents.send("ocfb:tip-show", payload); } catch {}
    };
    if (!tipReadyLoaded && t.webContents.isLoading()) t.webContents.once("did-finish-load", dispatch);
    else dispatch();
  };
  const showTipForSender = (v, sender) => {
    if (!v || typeof v !== "object") { hideTip(); if (canShowVoiceCaption()) syncVoiceCaptionTip(); return; }
    const srcWin = alive(menu) && sender === menu.webContents ? menu : (alive(ball) && sender === ball.webContents ? ball : null);
    if (!srcWin || !srcWin.isVisible()) { hideTip(); return; }
    if (srcWin === menu && menuClosing) { hideTip(); return; }
    if (srcWin === ball && canShowVoiceCaption()) { syncVoiceCaptionTip(); return; }
    if (srcWin === ball && (!ballVisible() || dragStart || panelOpening || panelVisible() || (alive(menu) && menu.isVisible() && !menuClosing) || !cursorInBallCircle())) { hideTip(); return; }
    const t = ensureTip();
    const seq = ++tipSeq;
    const wb = srcWin.getBounds();
    const r = v.rect && typeof v.rect === "object" ? v.rect : { x: OCFB_PAD, y: OCFB_PAD, w: wb.width - OCFB_PAD * 2, h: wb.height - OCFB_PAD * 2 };
    tipAnchor = {
      seq,
      source: srcWin === ball ? "ball" : "menu",
      winBounds: wb,
      rect: { x: wb.x + Math.round(Number(r.x) || 0), y: wb.y + Math.round(Number(r.y) || 0), width: Math.max(1, Math.round(Number(r.w) || 1)), height: Math.max(1, Math.round(Number(r.h) || 1)) }
    };
    const payload = { ...v, seq, palette: ocfbPalette(cfg.themeKind, cfg.themeColors) };
    const dispatch = () => {
      if (seq !== tipSeq || !alive(t)) return;
      try { t.webContents.send("ocfb:tip-show", payload); } catch {}
    };
    if (!tipReadyLoaded && t.webContents.isLoading()) t.webContents.once("did-finish-load", dispatch);
    else dispatch();
  };
  const positionAndRevealTip = (sz) => {
    if (!sz || sz.seq !== tipSeq || !tipAnchor || !alive(tip)) return;
    if (tipAnchor.source === "ball" && (!ballVisible() || dragStart || panelOpening || panelVisible() || (alive(menu) && menu.isVisible() && !menuClosing) || !cursorInBallCircle())) { hideTip(); return; }
    const cardW = Math.min(316, Math.max(40, Math.ceil(Number(sz.w) || 120)));
    const cardH = Math.min(280, Math.max(24, Math.ceil(Number(sz.h) || 32)));
    const W = cardW + OCFB_PAD * 2, H = cardH + OCFB_PAD * 2;
    const ar = tipAnchor.rect;
    const wa = screen.getDisplayMatching(ar).workArea;
    const gap = 8;
    let x, y;
    if (tipAnchor.source === "voice") {
      const placeLeft = ar.x + ar.width / 2 > wa.x + wa.width / 2;
      x = placeLeft ? Math.round(ar.x - cardW - gap - OCFB_PAD) : Math.round(ar.x + ar.width + gap - OCFB_PAD);
      y = Math.round(ar.y + ar.height / 2 - H / 2);
    } else if (tipAnchor.source === "ball") {
      const spaceAbove = ar.y - wa.y;
      x = Math.round(ar.x + ar.width / 2 - W / 2);
      y = spaceAbove >= cardH + gap ? Math.round(ar.y - cardH - gap - OCFB_PAD) : Math.round(ar.y + ar.height + gap - OCFB_PAD);
    } else {
      const spaceLeft = ar.x - wa.x;
      const spaceRight = wa.x + wa.width - (ar.x + ar.width);
      const placeLeft = spaceLeft >= cardW + gap || spaceLeft >= spaceRight;
      x = placeLeft ? Math.round(ar.x - cardW - gap - OCFB_PAD) : Math.round(ar.x + ar.width + gap - OCFB_PAD);
      y = Math.round(ar.y - 4 - OCFB_PAD);
    }
    const f = fitIntoScreen(x, y, W, H);
    tip.setBounds({ x: f.x, y: f.y, width: W, height: H });
    try { tip.setAlwaysOnTop(true, "pop-up-menu"); } catch {}
    tip.setOpacity(1);
    if (!tip.isVisible()) tip.showInactive();
    try { tip.moveTop(); } catch {}
    if (tipAnchor.source === "ball") syncMouseGuard();
  };

  // ---- 右键菜单（预热常驻自绘窗口，稳定外框尺寸，列表 ⇄ 保存模式纯 CSS 丝滑过渡 + 真实收起动画） ----
  let menuReadyLoaded = false, menuStageCb = null, menuStageTimer = 0, menuCloseTimer = 0, menuClosing = false, menuOpening = false, menuBlurCloseAt = 0, menuMode = "list", suppressMenuBlurUntil = 0;
  let menuEpoch = 0;
  const MENU_LIST_W = 232;
  const MENU_SAVE_W = 364;
  let menuPickerOpen = false;
  const menuDims = () => {
    const pCount = savedPrompts.length;
    const listH = 6 * 28 + 18 + (pCount ? Math.min(pCount * 28, 196) + 31 : 0) + 10;
    const saveH = 368;
    return { W: MENU_SAVE_W + OCFB_PAD * 2, H: Math.max(listH, saveH) + OCFB_PAD * 2, listH, saveH };
  };
  const notifyBallMenuOpen = (open) => {
    if (alive(ball)) { try { ball.webContents.send("ocfb:ball-menu-open", !!open); } catch {} }
  };
  const ensureMenu = () => {
    if (alive(menu)) return menu;
    const { W, H } = menuDims();
    menuReadyLoaded = false;
    menu = new BrowserWindow({ width: W, height: H, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, thickFrame: false, show: false, title: "AllDe 菜单", backgroundColor: "#00000000", webPreferences: webPrefs() });
    menu.setAlwaysOnTop(true, "pop-up-menu");
    applyIgnoreMouse(menu, true);
    menu.setOpacity(0);
    menu.on("blur", () => { if (menuPickerOpen || menuOpening || Date.now() < suppressMenuBlurUntil) return; menuBlurCloseAt = Date.now(); hideMenu(false); });
    menu.on("closed", () => { menu = null; menuReadyLoaded = false; menuClosing = false; menuOpening = false; });
    menu.webContents.on("did-finish-load", () => { menuReadyLoaded = true; });
    menu.loadURL(ocfbDataUrl(ocfbMenuHtml(cfg.themeKind, cfg.themeColors)));
    return menu;
  };
  const finishHideMenu = () => {
    hideTip();
    clearTimeout(menuCloseTimer); menuCloseTimer = 0;
    menuClosing = false;
    menuOpening = false;
    menuMode = "list";
    if (alive(menu)) { applyIgnoreMouse(menu, true); if (menu.isVisible()) { menu.setOpacity(0); menu.hide(); } }
    if (canShowVoiceCaption()) syncVoiceCaptionTip();
  };
  const hideMenu = (immediate = false) => {
    hideTip();
    if (menuClosing && !immediate) return;
    const generation = ++menuEpoch;
    clearTimeout(menuStageTimer); menuStageTimer = 0; menuStageCb = null;
    menuOpening = false;
    notifyBallMenuOpen(false);
    applyIgnoreMouse(menu, true);
    if (!alive(menu) || !menu.isVisible()) { finishHideMenu(); return; }
    if (immediate) { finishHideMenu(); return; }
    menuClosing = true;
    try { menu.webContents.send("ocfb:menu-close", generation); } catch { finishHideMenu(); return; }
    clearTimeout(menuCloseTimer);
    menuCloseTimer = setTimeout(() => { if (generation === menuEpoch) finishHideMenu(); }, 185);
  };
  const placeMenuBounds = (W, H, mode) => {
    const cardW = mode !== "list" ? MENU_SAVE_W : MENU_LIST_W;
    if (alive(ball) && ball.isVisible()) {
      const bb = ball.getBounds(), wa = screen.getDisplayMatching(bb).workArea, gap = 6;
      const alignRight = bb.x + bb.width / 2 > wa.x + wa.width / 2;
      const alignBottom = bb.y + bb.height / 2 > wa.y + wa.height / 2 + 120;
      const x = alignRight ? bb.x + OCFB_PAD - W + OCFB_PAD - gap : bb.x + bb.width - OCFB_PAD - OCFB_PAD + gap;
      const y = alignBottom ? bb.y + bb.height - H : bb.y;
      const f = fitIntoScreen(x, y, W, H);
      const ox = alignRight ? cardW : 0;
      const oy = Math.max(8, Math.min(H - OCFB_PAD * 2 - 8, Math.round(bb.y + bb.height / 2 - f.y - OCFB_PAD)));
      return {
        x: f.x, y: f.y, ox, oy, anchorY: bb.y + bb.height / 2 - f.y,
        mdx: alignRight ? 8 : -8,
        mdy: alignBottom ? 4 : -4,
        alignRight, alignBottom
      };
    }
    const c = screen.getCursorScreenPoint();
    const f = fitIntoScreen(c.x - OCFB_PAD + 2, c.y - OCFB_PAD + 2, W, H);
    return { x: f.x, y: f.y, ox: 0, oy: 0, mdx: -4, mdy: -6, alignRight: false, alignBottom: false };
  };
  const renderAndShowMenu = (mode, animate, resetEditor) => {
    const m = ensureMenu();
    const generation = ++menuEpoch;
    clearTimeout(menuCloseTimer); menuCloseTimer = 0;
    const wasClosing = menuClosing;
    menuClosing = false;
    menuMode = mode;
    const { W, H } = menuDims();
    const pos = placeMenuBounds(W, H, mode);
    suppressMenuBlurUntil = Date.now() + 160;
    const alreadyShown = m.isVisible() && !wasClosing && !menuOpening && !animate;
    if (!alreadyShown) {
      menuOpening = true;
      applyIgnoreMouse(m, true);
      m.setOpacity(0);
      m.setBounds({ x: pos.x, y: pos.y, width: W, height: H });
      if (!m.isVisible()) m.showInactive();
    } else {
      const cur = m.getBounds();
      if (cur.width !== W || cur.height !== H) m.setBounds({ x: pos.x, y: pos.y, width: W, height: H });
    }
    const payload = {
      mode,
      generation, anchorY: pos.anchorY,
      animate: !!(animate || wasClosing),
      resetEditor: !!resetEditor,
      ox: pos.ox,
      oy: pos.oy,
      mdx: pos.mdx,
      mdy: pos.mdy,
      alignRight: pos.alignRight,
      alignBottom: pos.alignBottom,
      palette: ocfbPalette(cfg.themeKind, cfg.themeColors),
      liveVoice: !!st.liveVoice,
      prompts: mapPromptsForMenu()
    };
    const revealMenu = () => {
      if (generation !== menuEpoch) return;
      clearTimeout(menuStageTimer); menuStageTimer = 0; menuStageCb = null;
      menuOpening = false;
      if (!alive(m) || menuClosing) return;
      m.setOpacity(1);
      if (!m.isVisible()) m.show();
      applyIgnoreMouse(m, true);
      m.focus();
      notifyBallMenuOpen(true);
    };
    const dispatch = () => {
      if (generation !== menuEpoch || !alive(m)) return;
      if (alreadyShown) {
        try { m.webContents.send("ocfb:menu-state", payload); } catch {}
        m.focus();
        notifyBallMenuOpen(true);
        return;
      }
      menuStageCb = revealMenu;
      menuStageTimer = setTimeout(revealMenu, 140);
      try { m.webContents.send("ocfb:menu-state", payload); } catch { revealMenu(); }
    };
    if (!menuReadyLoaded && m.webContents.isLoading()) m.webContents.once("did-finish-load", dispatch);
    else dispatch();
  };
  const showMenu = () => {
    if (alive(menu) && menu.isVisible() && !menuClosing && !menuOpening) { hideMenu(false); return; }
    if (menuClosing || Date.now() - menuBlurCloseAt < 260) return;
    renderAndShowMenu("list", true, false);
  };

  // ---- 快捷键 ----
  const registerHotkey = () => {
    if (hotkeyUsed) { try { globalShortcut.unregister(hotkeyUsed); } catch {} hotkeyUsed = ""; }
    hotkeyOk = null;
    const acc = cfg.enabled ? ocfbAccelerator(cfg.hotkey) : "";
    if (acc) {
      try { hotkeyOk = globalShortcut.register(acc, () => togglePanel()); } catch { hotkeyOk = false; }
      if (hotkeyOk) hotkeyUsed = acc;
    }
    writeStatus();
  };

  // ---- 截图 ----
  const stamp = () => { const d = new Date(), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, "0")}`; };
  // Never expose a general read-by-path IPC. Only return images previously
  // produced by this panel or explicitly selected via the native picker.
  const editableImages = new Set();
  const rememberImage = file => {
    if (!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file)) return;
    if (editableImages.size >= 128) editableImages.delete(editableImages.values().next().value);
    editableImages.add(file);
  };
  const saveImage = (img, prefix) => {
    let im = img;
    const sz = im.getSize();
    if (sz.width > 2560) im = im.resize({ width: 2560, quality: "good" });
    const f = ocfbPath.join(F.shots, `${prefix}-${stamp()}.png`);
    ocfbFs.writeFileSync(f, im.toPNG());
    rememberImage(f);
    const s2 = im.getSize();
    const th = s2.width > 240 ? im.resize({ width: 240, quality: "good" }) : im;
    return { path: f, name: ocfbPath.basename(f), width: s2.width, height: s2.height, mime: "image/png", thumb: th.toDataURL() };
  };
  const ensureOverlay = (inkScript) => {
    // A cached BrowserWindow retains its first page. Never preload an empty
    // data: script or all subsequent captures will lack the ink editor.
    if (!inkScript) throw new Error('截图标注组件未加载');
    if (alive(overlay)) return overlay;
    overlay = new BrowserWindow({ width: 400, height: 300, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, hasShadow: false, thickFrame: false, enableLargerThanScreen: true, show: false, title: "AllDe 截图", backgroundColor: "#00000000", webPreferences: webPrefs() });
    overlay.setAlwaysOnTop(true, "screen-saver");
    overlay.on("closed", () => { overlay = null; if (overlayResolve) overlayResolve(null); });
    overlay.loadURL(ocfbDataUrl(ocfbOverlayHtml(inkScript, cfg.themeKind, cfg.themeColors))).catch(() => overlayResolve?.(null));
    return overlay;
  };
  const selectRegion = (display, png, inkScript) => new Promise((resolve) => {
    const o = ensureOverlay(inkScript);
    const b = display.bounds;
    let settled = false;
    overlayResolve = (v) => {
      if (settled) return; settled = true; overlayResolve = null;
      try { if (alive(o)) { o.hide(); o.webContents.send("ocfb:overlay-reset"); } } catch {}
      resolve(v);
    };
    const go = () => {
      if (settled || !alive(o)) return;
      o.setBounds(b); o.show(); o.setBounds(b); o.focus();
      try {
        o.webContents.send("ocfb:theme", ocfbPalette(cfg.themeKind, cfg.themeColors));
        o.webContents.send('ocfb:overlay-start', png);
      } catch { overlayResolve?.(null); }
    };
    if (o.webContents.isLoading()) o.webContents.once("did-finish-load", go); else go();
  });
  const grabScreen = async (display) => {
    const sf = display.scaleFactor || 1;
    const size = { width: Math.round(display.bounds.width * sf), height: Math.round(display.bounds.height * sf) };
    const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: size });
    const src = sources.find((s) => String(s.display_id) === String(display.id)) || sources[0];
    let img = src && !src.thumbnail.isEmpty() ? src.thumbnail : null;
    if (!img && process.env.ALLDE_FLOATBALL_TEST_SCREEN) { const t = nativeImage.createFromPath(process.env.ALLDE_FLOATBALL_TEST_SCREEN); if (!t.isEmpty()) img = t.resize({ width: size.width, height: size.height }); }
    if (!img) throw new Error("没有拿到屏幕画面（屏幕锁定、远程桌面最小化或系统禁止截屏时会这样）。");
    return img;
  };
  const capture = async (mode) => {
    if (capturing) throw new Error("正在截图。");
    capturing = true;
    const panelWas = panelVisible(), ballWas = ballVisible();
    try {
      hideTip();
      hideMenu(true);
      if (panelWas) panel.setOpacity(0);
      if (ballWas) ball.setOpacity(0);
      await new Promise((r) => setTimeout(r, 40));
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
      const image = await grabScreen(display);
      if (mode !== 'region') return saveImage(image,'screen');
      // Only the trusted local overlay receives pixels. Never write the full
      // desktop to disk or expose an arbitrary image path to the renderer.
      const script = await ocfbFs.promises.readFile(ocfbPath.join(app.getAppPath(),'extensions','allde','media','floatball','ink-editor.js'),'base64');
      const r = await selectRegion(display, image.toPNG(), script);
      if (!r) return { cancelled: true };
      if (r.error) throw Error('截图编辑器加载失败，请重试。');
      const result = rich.pngSource(r.png);
      if (r.copy) { clipboard.writeImage(result); return { cancelled:true }; }
      return saveImage(result, 'region');
    } finally {
      capturing = false;
      if (panelWas && alive(panel)) { panel.setOpacity(cfg.panelOpacity); panel.show(); panel.focus(); }
      if (ballWas && alive(ball)) ball.setOpacity(cfg.opacity);
    }
  };

  // ---- IPC（只接受自己窗口发来的） ----
  const dbg = (m) => { try { const lf = ocfbPath.join(dir, "debug.log"); try { if (ocfbFs.statSync(lf).size > 200000) ocfbFs.writeFileSync(lf, ""); } catch {} ocfbFs.appendFileSync(lf, new Date().toISOString() + " " + m + "\n"); } catch {} };
  const on = (ch, fn) => ipcMain.on(ch, (e, v) => { const ok = fromOurs(e); if (ch !== "ocfb:ball-drag" && ch !== "ocfb:log" && ch !== "ocfb:audio-viz" && ch !== "ocfb:voice-caption" && ch !== "ocfb:set-ignore-mouse" && (ch !== "ocfb:busy" || !ok)) dbg("ipc " + ch + (ok ? "" : " REJECTED")); if (ok) { try { fn(v, e); } catch (err) { dbg("ERR " + ch + " " + (err && err.stack || err)); } } });
  on("ocfb:log", (m) => dbg("r " + m));
  const handle = (ch, fn) => ipcMain.handle(ch, async (e, v) => { if (!fromOurs(e)) throw new Error("denied"); return fn(v, e); });
  on("ocfb:set-ignore-mouse", (ignore, e) => {
    if (alive(ball) && e.sender === ball.webContents) {
      if (dragStart) { applyIgnoreMouse(ball, false); return; }
      if (!ballVisible()) { applyIgnoreMouse(ball, true); return; }
      applyIgnoreMouse(ball, !!ignore);
      return;
    }
    if (alive(panel) && e.sender === panel.webContents) {
      if (pDrag || resizeStart) { applyIgnoreMouse(panel, false); return; }
      if (!panelVisible()) { applyIgnoreMouse(panel, true); return; }
      applyIgnoreMouse(panel, !!ignore);
      return;
    }
    if (alive(menu) && e.sender === menu.webContents) {
      if (menuPickerOpen) { applyIgnoreMouse(menu, false); return; }
      if (!menu.isVisible() || menuClosing || menuOpening) { applyIgnoreMouse(menu, true); return; }
      applyIgnoreMouse(menu, !!ignore);
    }
  });
  let dragTimer = 0;
  const stopDrag = () => { clearInterval(dragTimer); dragTimer = 0; };
  on("ocfb:ball-down", () => {
    hideTip();
    hideMenu(false); stopDrag();
    if (!alive(ball)) return;
    applyIgnoreMouse(ball, false);
    const sz = ballWin();
    dragStart = { b: ball.getBounds(), c: screen.getCursorScreenPoint(), sz, lastX: NaN, lastY: NaN, moved: false, t: Date.now() };
    dragTimer = setInterval(() => {
      if (!dragStart || !alive(ball) || Date.now() - dragStart.t > 60000) { stopDrag(); return; }
      const c = screen.getCursorScreenPoint(), dx = c.x - dragStart.c.x, dy = c.y - dragStart.c.y;
      if (!dragStart.moved && Math.abs(dx) + Math.abs(dy) < 4) return;
      dragStart.moved = true;
      if (c.x === dragStart.lastX && c.y === dragStart.lastY) return;
      dragStart.lastX = c.x;
      dragStart.lastY = c.y;
      ball.setBounds({ x: dragStart.b.x + dx, y: dragStart.b.y + dy, width: dragStart.sz, height: dragStart.sz });
    }, 16);
  });
  const dropBall = () => {
    if (!alive(ball)) return;
    const b = ball.getBounds();
    const s = ballWin();
    const f = fitIntoScreen(b.x, b.y, s, s);
    if (f.x !== b.x || f.y !== b.y || b.width !== s || b.height !== s) ball.setBounds({ x: f.x, y: f.y, width: s, height: s });
    st.x = f.x; st.y = f.y; saveState();
    if (canShowVoiceCaption()) syncVoiceCaptionTip();
  };
  on("ocfb:ball-up", () => {
    stopDrag();
    const d = dragStart; dragStart = null;
    if (!d) return;
    if (d.moved) { dropBall(); if (ballVisible()) applyIgnoreMouse(ball, !cursorInBallCircle()); }
    else showPanel();
  });
  on("ocfb:ball-drag", () => {});
  on("ocfb:ball-drop", () => { stopDrag(); dragStart = null; dropBall(); if (ballVisible()) applyIgnoreMouse(ball, !cursorInBallCircle()); });
  on("ocfb:ball-click", () => { dragStart = null; showPanel(); });
  on("ocfb:ball-staged", (ackSeq, e) => {
    if (alive(ball) && e.sender === ball.webContents && ballStageCb) {
      const fn = ballStageCb; ballStageCb = null; fn(ackSeq);
    }
  });
  on("ocfb:ball-menu", () => showMenu());
  on("ocfb:menu-ready", (id, e) => {
    if (id === menuEpoch && alive(menu) && e.sender === menu.webContents && menuStageCb) {
      const fn = menuStageCb; menuStageCb = null; fn();
    }
  });
  on("ocfb:menu-closed", (id, e) => {
    if (menuClosing && id === menuEpoch && alive(menu) && e.sender === menu.webContents) finishHideMenu();
  });
  on("ocfb:tip-show", (v, e) => showTipForSender(v, e.sender));
  on("ocfb:tip-hide", () => { hideTip(); if (canShowVoiceCaption()) syncVoiceCaptionTip(); });
  on("ocfb:tip-sized", (sz, e) => { if (alive(tip) && e.sender === tip.webContents) positionAndRevealTip(sz); });
  const activeMenu = e => alive(menu) && menu.isVisible() && !menuClosing && e.sender === menu.webContents && e.senderFrame === menu.webContents.mainFrame;
  const requireEditor = (e, mode) => { if (!activeMenu(e) || (mode ? menuMode !== mode : menuMode === "list")) throw Error("编辑器已关闭"); };
  on("ocfb:menu-open-save", (mode,e) => { if (activeMenu(e)) renderAndShowMenu(mode === "convert" ? "convert" : "save", false, true); });
  on("ocfb:menu-close-save", () => { if (alive(menu)) renderAndShowMenu("list", false, false); });
  handle("ocfb:menu-read-clipboard", () => clipboard.readText() || "");
  handle("ocfb:rich-paste", (_,e) => { requireEditor(e); return rich.input(); });
  handle("ocfb:rich-pick", async (_,e) => {
    requireEditor(e); if(menuPickerOpen) return []; const epoch=menuEpoch; menuPickerOpen=true;
    try {const result=await dialog.showOpenDialog(menu,{title:"添加文件",properties:["openFile","multiSelections"], ...(menuMode === "convert" ? {filters:[{name:"文本、Markdown 和图片",extensions:["txt","md","markdown","png","jpg","jpeg","gif","webp","bmp"]}]} : {})});
      return result.canceled || epoch!==menuEpoch ? [] : rich.readPicked(result.filePaths);
    } finally {menuPickerOpen=false;suppressMenuBlurUntil=Date.now()+200;if(epoch===menuEpoch&&alive(menu)&&menu.isVisible())menu.focus();}
  });
  handle("ocfb:rich-ocr", (v,e) => { requireEditor(e,"convert");return rich.imageText(v); });
  handle("ocfb:rich-copy", async (v,e) => { requireEditor(e,"convert");await rich.copyResult(v);return {ok:true}; });
  handle("ocfb:menu-save-prompt", (v,e) => {
    requireEditor(e,"save");const text = rich.checkedText(v?.text ?? "");
    const title = v && typeof v.title === "string" ? v.title.trim().slice(0, 60) : "";
    if (!text.trim() && !v?.parts?.length) return { ok: false };
    const id = rich.newId(), parts = rich.store(id, v?.parts || []);
    savedPrompts.unshift({ id, title, text, parts });
    try {persistPrompts();} catch (err) {savedPrompts.shift();rich.remove(id,parts);throw err;}
    if (alive(menu) && menu.isVisible()) renderAndShowMenu("list", false, false);
    return { ok: true, id };
  });
  handle("ocfb:menu-delete-prompt", (id,e) => {
    if (!activeMenu(e)) throw Error("菜单已关闭");
    const pid = String(id || "");
    if (pid === "default-math" || pid === "default-pelican") return { ok: false, builtin: true };
    const target = savedPrompts.find((p) => p.id === pid);
    if (!target || target.builtin) return { ok: false, builtin: true };
    const before = savedPrompts;
    savedPrompts = savedPrompts.filter((p) => p.id !== pid);
    try {persistPrompts();} catch(err) {savedPrompts=before;throw err;}
    rich.remove(pid,target.parts);
    if (alive(menu) && menu.isVisible()) renderAndShowMenu("list", false, false);
    return { ok: true };
  });
  const showMain = async () => {
    const list = mainWindows();
    const w = list.includes(lastMain) ? lastMain : list[0];
    if (!w) return false;
    if (w.isMinimized()) w.restore();
    w.show(); w.focus();
    return true;
  };
  on("ocfb:menu-pick", (id,e) => {
    if(!activeMenu(e))return;
    const act = String(id || "");
    if (act.startsWith("prompt:")) {
      const pid = act.slice("prompt:".length);
      const found = savedPrompts.find((p) => p.id === pid);
      if (found) {
        const generation = menuEpoch;
        void rich.copyPrompt(found).then(()=>{
          if(generation!==menuEpoch || !alive(menu))return;
          menu.webContents.send("ocfb:menu-copied", pid);
          setTimeout(()=>{if(generation===menuEpoch)hideMenu(false);},260);
        }).catch(err=>{if(generation===menuEpoch && alive(menu))menu.webContents.send("ocfb:menu-error",String(err?.message||"复制失败"));});
        return;
      }
    }
    hideMenu(false);
    if (act === "hide") userHide();
    else if (act === "settings") extCommand("openSettings");
    else if (act === "open-main") void showMain();
  });
  on("ocfb:panel-closing", (_v, e) => { if (alive(panel) && e.sender === panel.webContents && panel.isVisible()) beginPanelCollapseHandoff(); });
  on("ocfb:panel-hide", (_v, e) => { if (panelClosing && alive(panel) && e.sender === panel.webContents) hidePanelNow(); });
  on("ocfb:panel-collapse", () => collapsePanel());
  on("ocfb:open-main", () => { collapsePanel(); void showMain(); });
  on("ocfb:open-staged", (ackSeq, e) => {
    if (alive(panel) && e.sender === panel.webContents && openStageCb) {
      const fn = openStageCb; openStageCb = null; fn(ackSeq);
    }
  });
  on("ocfb:panel-ready", (_v, e) => {
    if (alive(panel) && e.sender === panel.webContents) {
      panelReady = true;
      try { panel.webContents.send("ocfb:theme", { themeKind: cfg.themeKind, themeColors: cfg.themeColors, palette: ocfbPalette(cfg.themeKind, cfg.themeColors) }); } catch {}
      try { panel.webContents.send("ocfb:live-voice", { enabled: !!st.liveVoice }); } catch {}
      if (panelLoadCb) { const fn = panelLoadCb; panelLoadCb = null; fn(); }
      else if (panelVisible()) sendShown();
    }
  });
  let pDrag = null, pTimer = 0;
  const stopPDrag = () => { clearInterval(pTimer); pTimer = 0; pDrag = null; };
  const isPanelEvent = e => alive(panel) && e.sender === panel.webContents;
  on("ocfb:panel-down", (_v, e) => {
    if (!isPanelEvent(e) || resizeStart) return;
    stopPDrag();
    if (!alive(panel)) return;
    applyIgnoreMouse(panel, false);
    pDrag = { b: panel.getBounds(), c: screen.getCursorScreenPoint(), t: Date.now() };
    pTimer = setInterval(() => {
      if (!pDrag || !panelVisible() || Date.now() - pDrag.t > 120000) { stopPDrag(); return; }
      const c = screen.getCursorScreenPoint();
      if (c.x === pDrag.last?.x && c.y === pDrag.last?.y) return;
      pDrag.last = c;
      panel.setBounds({ x: pDrag.b.x + c.x - pDrag.c.x, y: pDrag.b.y + c.y - pDrag.c.y, width: pDrag.b.width, height: pDrag.b.height });
    }, 16);
  });
  on("ocfb:panel-up", (_v, e) => {
    if (!isPanelEvent(e) || !pDrag) return;
    const {b,c} = pDrag, cursor = screen.getCursorScreenPoint();
    stopPDrag();
    const x = b.x + cursor.x - c.x, y = b.y + cursor.y - c.y;
    const {wa} = fitIntoScreen(x,y,b.width,b.height);
    const width = Math.min(b.width, wa.width + 2*OCFB_PAD), height = Math.min(b.height, wa.height + 2*OCFB_PAD);
    const pos = fitIntoScreen(x,y,width,height);
    panel.setBounds({x:pos.x,y:pos.y,width,height});
    if (panelVisible()) applyIgnoreMouse(panel, !cursorInPanelInner());
  });
  on("ocfb:panel-resize-start", (edge,e) => {
    if (!isPanelEvent(e) || !panelVisible()) return;
    stopPDrag();
    applyIgnoreMouse(panel, false);
    // A panel already loaded by an older renderer supplies no edge.
    if (edge == null) edge = (st.anchor?.bottom ? 'n' : 's') + (st.anchor?.right ? 'w' : 'e');
    if (!['n','s','e','w','ne','nw','se','sw'].includes(edge)) return;
    const b = panel.getBounds();
    resizeStart = {b, edge, area:screen.getDisplayMatching(b).workArea};
  });
  on("ocfb:panel-resize", (v,e) => {
    if (!isPanelEvent(e) || !resizeStart || !Number.isFinite(v?.dx) || !Number.isFinite(v?.dy)) return;
    const {b,edge,area} = resizeStart;
    const west = edge.includes('w'), north = edge.includes('n');
    const maxW = OCFB_PAD + (west ? b.x + b.width - area.x : area.x + area.width - b.x);
    const maxH = OCFB_PAD + (north ? b.y + b.height - area.y : area.y + area.height - b.y);
    const width = west || edge.includes('e') ? Math.round(ocfbClamp(b.width + (west ? -v.dx : v.dx), 320 + 2*OCFB_PAD, Math.max(maxW,b.width), b.width)) : b.width;
    const height = north || edge.includes('s') ? Math.round(ocfbClamp(b.height + (north ? -v.dy : v.dy), 300 + 2*OCFB_PAD, Math.max(maxH,b.height), b.height)) : b.height;
    const nx = west ? b.x + b.width - width : b.x;
    const ny = north ? b.y + b.height - height : b.y;
    const prev = resizeStart.last;
    if (prev && prev.x === nx && prev.y === ny && prev.width === width && prev.height === height) return;
    resizeStart.last = { x: nx, y: ny, width, height };
    panel.setBounds(resizeStart.last);
  });
  on("ocfb:panel-resize-end", (_v,e) => {
    if (!isPanelEvent(e) || !resizeStart) return;
    resizeStart = null;
    const b = panel.getBounds();
    st.panelW = b.width - 2*OCFB_PAD; st.panelH = b.height - 2*OCFB_PAD;
    saveState();
    if (panelVisible()) applyIgnoreMouse(panel, !cursorInPanelInner());
  });
  on("ocfb:busy", (v) => { const next = !!v; if (next === busy) return; busy = next; dbg("ipc ocfb:busy " + busy); if (alive(ball)) ball.webContents.send("ocfb:busy", busy); });
  const broadcastLiveVoice = () => {
    const payload = { enabled: !!st.liveVoice };
    for (const w of [ball, menu, panel]) {
      if (alive(w)) { try { w.webContents.send("ocfb:live-voice", payload); } catch {} }
    }
  };
  on("ocfb:set-live-voice", (onFlag) => {
    const next = !!onFlag;
    if (!!st.liveVoice === next) { broadcastLiveVoice(); return; }
    st.liveVoice = next;
    saveState();
    if (next) { ensurePanel(); loadPanel(false); }
    broadcastLiveVoice();
    if (!next) {
      voiceCaption = null;
      if (tipAnchor?.source === "voice") hideTip();
      for (const w of [ball, menu]) {
        if (alive(w)) { try { w.webContents.send("ocfb:audio-viz", { active: false, level: 0 }); } catch {} }
      }
    }
  });
  handle("ocfb:get-live-voice", () => ({ enabled: !!st.liveVoice }));
  on("ocfb:voice-caption", (v, e) => {
    if (!alive(panel) || e.sender !== panel.webContents) return;
    if (!v || typeof v !== "object" || !v.active) {
      voiceCaption = null;
      if (tipAnchor?.source === "voice") hideTip();
      return;
    }
    voiceCaption = {
      active: true,
      phase: String(v.phase || "hearing").slice(0, 24),
      status: String(v.status || "").slice(0, 80),
      userText: String(v.userText || "").slice(0, 240),
      aiText: String(v.aiText || "").slice(0, 260)
    };
    syncVoiceCaptionTip();
  });
  on("ocfb:audio-viz", (v, e) => {
    if (!alive(panel) || e.sender !== panel.webContents) return;
    const msg = v && typeof v === "object" ? { active: !!v.active, level: Number(v.level) || 0, bands: Array.isArray(v.bands) ? v.bands.slice(0, 8) : [], mode: v.mode === "ai" ? "ai" : "user" } : { active: false, level: 0 };
    if (alive(ball) && (ball.isVisible() || !msg.active)) { try { ball.webContents.send("ocfb:audio-viz", msg); } catch {} }
    if (alive(menu) && (menu.isVisible() || !msg.active)) { try { menu.webContents.send("ocfb:audio-viz", msg); } catch {} }
  });
  on("ocfb:reconnect", () => loadPanel(true));
  handle("ocfb:capture", (v) => capture(v && v.mode === "full" ? "full" : "region"));
  handle('ocfb:edit-image', (file, e) => {
    if (!alive(panel) || !panel.isVisible() || e.sender !== panel.webContents || e.senderFrame !== panel.webContents.mainFrame || !editableImages.has(file)) throw Error('请通过选择文件重新添加这张图片。');
    const stat = ocfbFs.lstatSync(file);
    if (!stat.isFile() || stat.size > 20*1024*1024) throw Error('请选择不超过 20 MB 的图片文件。');
    return ocfbFs.readFileSync(file);
  });
  handle("ocfb:panel-paste-image", (data,e) => {
    if(!alive(panel)||!panel.isVisible()||e.sender!==panel.webContents||e.senderFrame!==panel.webContents.mainFrame)throw Error("面板已关闭");
    return saveImage(rich.pngSource(data), "paste");
  });
  handle("ocfb:clipboard", () => {
    const out = { text: clipboard.readText() || "", image: null, files: [] };
    try { const im = clipboard.readImage(); if (!im.isEmpty()) out.image = saveImage(im, "clip"); } catch {}
    if (process.platform === "win32") {
      try { const buf = clipboard.readBuffer("FileNameW"); if (buf && buf.length) out.files = buf.toString("utf16le").split("\0").map((s) => s.trim()).filter((s) => s && ocfbPath.isAbsolute(s)).slice(0, 20); } catch {}
    }
    return out;
  });
  handle("ocfb:pick", async (v) => {
    const folder = !!(v && v.folder);
    const r = await dialog.showOpenDialog(alive(panel) ? panel : undefined, { title: folder ? "选择文件夹" : "选择文件", buttonLabel: "添加到对话", properties: [folder ? "openDirectory" : "openFile", "multiSelections"] });
    if (!folder && !r?.canceled) for (const file of (r?.filePaths || []).slice(0,40)) rememberImage(file);
    return r && !r.canceled ? (r.filePaths || []).slice(0, 40) : [];
  });
  handle("ocfb:thumb", (p) => { try { const im = nativeImage.createFromPath(String(p || "")); if (im.isEmpty()) return ""; const s = im.getSize(); return (s.width > 240 ? im.resize({ width: 240 }) : im).toDataURL(); } catch { return ""; } });
  handle("ocfb:show-main", () => showMain());
  handle("ocfb:overlay-init", () => ({}));
  on('ocfb:overlay-done', (v,e) => {
    if (!overlayResolve || !alive(overlay) || e.sender !== overlay.webContents || e.senderFrame !== overlay.webContents.mainFrame) return;
    overlayResolve(v?.error ? {error:true} : v?.png instanceof Uint8Array ? {png:v.png, copy:v.copy===true} : null);
  });
  const extCommand = (id) => {
    const e = endpoint(); if (!e) return;
    try {
      const body = JSON.stringify({ id });
      const req = ocfbHttp.request({ host: "127.0.0.1", port: e.port, path: "/fb/api/command", method: "POST", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(body), "x-ocfb-token": e.token } }, (res) => res.resume());
      req.on("error", () => {}); req.end(body);
    } catch {}
  };

  // ---- 设置 / 命令文件 ----
  const applyCfg = () => {
    const prev = cfg;
    cfg = normCfg(readJson(F.config));
    if (!cfg.enabled) hideAll();
    const themeChanged = cfg.themeKind !== prev.themeKind || JSON.stringify(cfg.themeColors) !== JSON.stringify(prev.themeColors);
    if (alive(ball)) {
      if (ballVisible() && !capturing && Math.abs(ball.getOpacity() - cfg.opacity) > 0.005) ball.setOpacity(cfg.opacity);
      if (cfg.ballSize !== prev.ballSize) { lockBallSize(); ball.setBounds(ballPos()); }
      if (themeChanged) { try { ball.webContents.send("ocfb:theme", ocfbPalette(cfg.themeKind, cfg.themeColors)); } catch {} }
    }
    if (alive(panel)) {
      if (panelVisible() && !capturing && Math.abs(panel.getOpacity() - cfg.panelOpacity) > 0.005) panel.setOpacity(cfg.panelOpacity);
      if (cfg.panelWidth !== prev.panelWidth || cfg.panelHeight !== prev.panelHeight) { delete st.panelW; delete st.panelH; saveState(); if (panelVisible()) { const b = panel.getBounds(), sz = panelSize(); panel.setBounds({ x: b.x, y: b.y, ...sz }); } }
      if (themeChanged) {
        if (panelUrl === "wait") loadPanel(true);
        else { try { panel.webContents.send("ocfb:theme", { themeKind: cfg.themeKind, themeColors: cfg.themeColors, palette: ocfbPalette(cfg.themeKind, cfg.themeColors) }); } catch {} }
      }
    }
    if (alive(overlay) && themeChanged) {
      try { overlay.webContents.send("ocfb:theme", ocfbPalette(cfg.themeKind, cfg.themeColors)); } catch {}
    }
    if (alive(menu) && themeChanged) {
      try { menu.webContents.send("ocfb:menu-theme", ocfbPalette(cfg.themeKind, cfg.themeColors)); } catch {}
    }
    if (alive(tip) && themeChanged) {
      try { tip.webContents.send("ocfb:tip-theme", ocfbPalette(cfg.themeKind, cfg.themeColors)); } catch {}
    }
    if (cfg.enabled && !prev.enabled) showBall();
    if (cfg.hotkey !== prev.hotkey || cfg.enabled !== prev.enabled || hotkeyOk === null) registerHotkey();
    writeStatus();
  };
  let cmdSeq = (readJson(F.command) || {}).seq || 0;
  const applyCommand = () => {
    const c = readJson(F.command);
    if (!c || !c.seq || c.seq === cmdSeq) return;
    cmdSeq = c.seq;
    cfg = normCfg(readJson(F.config));
    if (c.cmd === "toggle") { if (ballVisible() || panelVisible()) userHide(); else userShow(); }
    else if (c.cmd === "show") { if (!panelVisible()) userShow(); }
    else if (c.cmd === "hide") userHide();
    else if (c.cmd === "panel") togglePanel();
    else if (c.cmd === "reload-panel") loadPanel(true);
  };
  const checkEndpointReload = () => {
    if (cfg.enabled && alive(panel) && (panelUrl === "wait" || !panelUrl || wantUrl() !== panelUrl)) loadPanel(false);
  };
  let dirWatcher = null;
  try {
    let cfgDebounce = 0, cmdDebounce = 0, epDebounce = 0;
    dirWatcher = ocfbFs.watch(dir, { persistent: false }, (_ev, filename) => {
      const fn = String(filename || "").toLowerCase();
      if (!fn || fn.startsWith("config.json")) { clearTimeout(cfgDebounce); cfgDebounce = setTimeout(applyCfg, 18); }
      if (!fn || fn.startsWith("command.json")) { clearTimeout(cmdDebounce); cmdDebounce = setTimeout(applyCommand, 12); }
      if (!fn || fn.startsWith("endpoint.json")) { clearTimeout(epDebounce); epDebounce = setTimeout(checkEndpointReload, 40); }
    });
    dirWatcher.on("error", () => {});
  } catch {
    ocfbFs.watchFile(F.config, { interval: 450 }, () => applyCfg());
    ocfbFs.watchFile(F.command, { interval: 250 }, () => applyCommand());
    ocfbFs.watchFile(F.endpoint, { interval: 800 }, () => checkEndpointReload());
  }
  const keepBallOnScreen = () => {
    if (!cfg.enabled || !alive(ball) || !ballVisible()) return;
    const p = ballPos();
    ball.setBounds(p);
    try { ball.setAlwaysOnTop(true, "floating"); ball.moveTop(); } catch {}
  };
  try { screen.on("display-metrics-changed", keepBallOnScreen); screen.on("display-removed", keepBallOnScreen); } catch {}

  // ---- 自愈：球"有时消失、隐藏再显示就好" ----
  // 透明置顶窗口在 GPU 进程重启、睡眠唤醒、锁屏、显示器变化后可能不再合成（窗口仍 isVisible 但屏幕上看不到），
  // 或被其他置顶窗口压掉；动画中途序号变化也会让 ballHiding 卡在 true、渲染层停在 out。
  // 这些情况统一做用户那一步：隐藏后重新显示（重建合成层、重新置顶、重新贴回屏幕）。
  const ballShouldShow = () => cfg.enabled && !st.hidden && !capturing && !panelOpening && !panelClosing && !panelVisible();
  const motionIdle = () => !ballHideTimer && !ballShowTimer && !ballStageTimer && !ballOpening && !collapseTimer && !openStageTimer && !panelOpening && !panelClosing;
  const onSomeScreen = (r) => screen.getAllDisplays().some((d) => { const a = d.workArea; return r.x + r.width > a.x + 4 && r.x < a.x + a.width - 4 && r.y + r.height > a.y + 4 && r.y < a.y + a.height - 4; });
  const reshowBall = () => { motionSeq++; clearTimeout(ballStageTimer); ballStageTimer = 0; ballStageCb = null; ballHiding = false; ballOpening = false; try { if (alive(ball)) { ball.setOpacity(0); ball.hide(); } } catch {} showBall(); };
  let healMisses = 0;
  const healBall = (why) => {
    try {
      if (!ballShouldShow()) { healMisses = 0; return; }
      if (why === "gpu" || why === "resume") { if (alive(ball) && ball.isVisible()) reshowBall(); else showBall(); return; }
      if (!motionIdle()) return;
      if (!alive(ball) || !ball.isVisible() || ballHiding) {
        // 连续两次才补，避免和正在进行的显示/隐藏动画抢
        if (why !== "tick" || ++healMisses >= 2) { healMisses = 0; showBall(); }
        return;
      }
      healMisses = 0;
      if (!onSomeScreen(ball.getBounds())) { ball.setBounds(ballPos()); }
      if (!ball.isAlwaysOnTop() || why === "window") { try { ball.setAlwaysOnTop(true, "floating"); ball.moveTop(); } catch {} }
      if (Math.abs(ball.getOpacity() - cfg.opacity) > 0.02) ball.setOpacity(cfg.opacity);
    } catch (e) { try { console.warn("[floatball] heal failed", e && e.message); } catch {} }
  };
  try {
    app.on("child-process-gone", (_e, d) => { if (d && d.type === "GPU") setTimeout(() => healBall("gpu"), 800); });
    app.on("gpu-process-crashed", () => setTimeout(() => healBall("gpu"), 800));
  } catch {}
  try {
    const pm = ocfbElectron.powerMonitor;
    for (const ev of ["resume", "unlock-screen"]) pm.on(ev, () => setTimeout(() => healBall("resume"), 1200));
  } catch {}
  try { screen.on("display-added", () => setTimeout(() => healBall("resume"), 600)); screen.on("display-removed", () => setTimeout(() => healBall("resume"), 600)); } catch {}
  const healTimer = setInterval(() => healBall("tick"), 8000);
  try { healTimer.unref?.(); } catch {}

  const watchMain = (w) => {
    if (!alive(w) || ours(w) || w.__ocfbWatched) return;
    w.__ocfbWatched = true;
    w.on("focus", () => { lastMain = w; });
    // 只在真的没有任何其他窗口时才销毁。原先 0ms 后按 workbench URL 判断：新窗口还在加载（URL 为空）时会误判为最后一个窗口，
    // 把球销毁、快捷键注销，之后只有"隐藏再显示"重新建球才恢复。
    w.on("closed", () => { setTimeout(() => { if (!BrowserWindow.getAllWindows().some((x) => alive(x) && !ours(x))) shutdown(); }, 1500); });
  };
  const shutdown = () => {
    try { clearInterval(healTimer); } catch {}
    try { clearInterval(mouseGuardTimer); mouseGuardTimer = 0; } catch {}
    clearMotionTimers();
    clearTimeout(menuCloseTimer); menuCloseTimer = 0;
    try { globalShortcut.unregister(hotkeyUsed); } catch {}
    hotkeyUsed = "";
    for (const w of [tip, overlay, menu, panel, ball]) { try { if (alive(w)) w.destroy(); } catch {} }
    tip = overlay = menu = panel = ball = null;
    writeStatus();
  };
  for (const w of BrowserWindow.getAllWindows()) watchMain(w);
  app.on("browser-window-created", (_e, w) => { w.webContents.once("did-finish-load", () => { if (/workbench/i.test(w.webContents.getURL() || "")) { watchMain(w); if (cfg.enabled && !hotkeyUsed) registerHotkey(); healBall("window"); } }); });
  app.on("before-quit", () => shutdown());
  app.on("will-quit", () => { try { globalShortcut.unregister(hotkeyUsed); } catch {} });

  registerHotkey();
  if (cfg.enabled && cfg.showOnStartup && !st.hidden) showBall();
  writeStatus();
  setTimeout(() => { try { if (cfg.enabled) { ensureMenu(); ensureTip(); } } catch {} }, 120);
  setTimeout(() => { try { if (cfg.enabled) { ensurePanel(); loadPanel(false); } } catch {} }, 800);
  globalThis.__ocFloatBall = { showBall, hideAll, showPanel, collapsePanel, hidePanel: hidePanelNow, togglePanel, capture, showMenu, hideMenu, get ball() { return ball; }, get panel() { return panel; }, get overlay() { return overlay; }, get menu() { return menu; }, get hotkey() { return { accelerator: hotkeyUsed, ok: hotkeyOk, registered: hotkeyUsed ? globalShortcut.isRegistered(hotkeyUsed) : false }; }, get config() { return cfg; }, get state() { return st; }, mainWindows, displays: () => screen.getAllDisplays().map((d) => ({ id: d.id, bounds: d.bounds, workArea: d.workArea, scaleFactor: d.scaleFactor })) };
}
// 第一个工作台窗口加载完 1.5 秒后启动（第二个实例转交参数后就退出，不会建工作台窗口；命令行模式不加载 main.js）
try {
  if (!process.env.ALLDE_NO_FLOATBALL && ocfbElectron.app && typeof ocfbElectron.app.on === "function") {
    ocfbElectron.app.on("browser-window-created", (_e, w) => {
      if (ocfbStarted) return;
      w.webContents.once("did-finish-load", () => {
        if (ocfbStarted || !/workbench/i.test(w.webContents.getURL() || "")) return;
        setTimeout(() => { try { ocfbStart(); } catch (e) { try { console.error("[floatball] start failed", e); } catch {} } }, 1500);
      });
    });
  }
} catch {}
export { ocfbStart, ocfbAccelerator, ocfbBallHtml, ocfbOverlayHtml, ocfbWaitHtml, ocfbMenuHtml };

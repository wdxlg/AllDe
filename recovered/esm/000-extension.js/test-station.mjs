// AllDe: 测试站（hark-test-station-20261212）。
// Bridge 页「测试站」开关打开后，在 Bridge 的同一个端口（也就是同一条公网隧道）上提供 /lab/<令牌>/：
//   /lab/<令牌>/            测试站页面（醍醐 / 指纹 两个分类，结果按时间排列，自动刷新）
//   /lab/<令牌>/tihu        醍醐任务说明（纯文本，给 AI 读）
//   /lab/<令牌>/fp          指纹任务（纯文本）。一次只给一题，题目是 lm.ikale.io 官方 SDK 原样生成的提示词；
//                           同一组三题依次发给三次打开（建议每次新对话），三题都上传后合成一条记录自动判定
//   /lab/<令牌>/fp?run=<编号>&n=<1|3>  按本轮编号单独出题（fp-run-20261212）：同一编号自成一组，题数 n（默认 3），
//                           这一组只发给带这个编号的打开，n 题都上传后立即判定（n=1 时上传即判）；
//                           api/run/<编号> 直接取这一组的状态和判定。不带 run 时行为不变。
//   /lab/<令牌>/api/submit  上传结果（POST 原文或 JSON；也接受 GET ?content= 方便只能打开网址的 AI）
//   /lab/<令牌>/api/results 结果列表；/lab/<令牌>/r/<id> 醍醐结果页面（沙箱，不能联网）
// 地址里带随机令牌，不知道地址的人访问不到；令牌存在 globalState，重开不变。
// 结果存在数据目录 test-station/ 下（ALLDE_DATA_ROOT / VSCODE_PORTABLE，否则扩展 globalStorage）。
// 指纹结果上传后由网站调用官方检测模块自动判定，页面显示判定的模型和概率。
const tsFs = require("node:fs");
const tsPath = require("node:path");
const tsCrypto = require("node:crypto");

const TS_KEY_ENABLED = "allde.testStation.enabled";
const TS_KEY_TOKEN = "allde.testStation.token";
const TS_MAX_BODY = 2 * 1024 * 1024;
const TS_MAX_ITEMS = 300;
const TS_KINDS = ["tihu", "fp"];
// 能力标记：api/prompts 里返回，调用方据此判断这一版支持按编号出题和题数（旧版没有这个字段）
const TS_FEATURES = ["fp-run", "fp-count"];
const TS_RUN_RE = /^[a-z0-9]{8,40}$/i;

const TS_TIHU_TASK = "创建一个新 HTML，使用 SVG 绘制一个鹈鹕骑自行车的 2D 动画。页面中只展示自动播放、循环播放的动画，不要解释、说明文字、按钮、菜单或任何交互功能，不需要任何测试。";

function tsRandInt(lo, hi) { return lo + tsCrypto.randomInt(hi - lo + 1); }
function tsId() { return Date.now().toString(36) + tsCrypto.randomBytes(4).toString("hex"); }
function tsEsc(s) { return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]); }
function tsCleanModel(v) { return String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80); }

// 指纹：用 lm.ikale.io 官方 lmfpd-sdk@0.1.0 出题和判定，结果由网站算出来，不让 AI 自己判断。
// SDK 首次使用时下载并核对 SHA-256，存在 test-station/lmfpd/；参考数据（约 3.6 MB）由 SDK 自己下载并缓存在同一目录。
// 出题和分析都在子进程里跑（AllDe.exe 以 Node 模式运行），不占扩展进程。
const TS_SDK_SHA256 = "e0297063b419a2624079c6f407c7230f76cfb3a9fd31e6ecf8e458be7b808295";
const TS_SDK_URLS = [
  "https://cdn.jsdelivr.net/npm/lmfpd-sdk@0.1.0/index.js",
  "https://cdn.jsdmirror.com/npm/lmfpd-sdk@0.1.0/index.js",
  "https://unpkg.com/lmfpd-sdk@0.1.0/index.js"
];
const TS_FP_SEPARATOR = "=====";
const TS_RUNNER = `import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const [, , sdkPath, cachePath, inputPath] = process.argv;
const done = (v) => { process.stdout.write(JSON.stringify(v) + "\\n"); };
try {
  const input = JSON.parse(readFileSync(inputPath, "utf8"));
  const sdk = await import(pathToFileURL(sdkPath).href);
  if (input.cmd === "challenges") done({ ok: true, challenges: sdk.generateChallenges(input.count === 1 || input.count === 2 ? input.count : 3) });
  else {
    const detector = await sdk.loadDetector({ cache: cachePath });
    done({ ok: true, analysis: detector.analyze(input.outputs, { strict: false }) });
  }
} catch (e) { done({ ok: false, error: e && e.message ? e.message : String(e) }); }
`;

function tsSha256(buf) { return tsCrypto.createHash("sha256").update(buf).digest("hex"); }

function ocCreateFpAnalyzer({ dir, log }) {
  const libDir = tsPath.join(dir, "lmfpd");
  const sdkFile = tsPath.join(libDir, "lmfpd-sdk-0.1.0.mjs");
  const runnerFile = tsPath.join(libDir, "runner.mjs");
  const cacheFile = tsPath.join(libDir, "reference.bin");
  let sdkReady = null;

  const ensureSdk = () => {
    if (sdkReady) return sdkReady;
    sdkReady = (async () => {
      tsFs.mkdirSync(libDir, { recursive: true });
      let ok = false;
      try { ok = tsSha256(tsFs.readFileSync(sdkFile)) === TS_SDK_SHA256; } catch {}
      if (!ok) {
        let last = "";
        for (const url of TS_SDK_URLS) {
          try {
            const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
            if (!r.ok) { last = `${url} HTTP ${r.status}`; continue; }
            const b = Buffer.from(await r.arrayBuffer());
            if (tsSha256(b) !== TS_SDK_SHA256) { last = `${url} 校验不符`; continue; }
            tsFs.writeFileSync(sdkFile, b);
            ok = true; break;
          } catch (e) { last = `${url} ${e instanceof Error ? e.message : String(e)}`; }
        }
        if (!ok) throw new Error("官方检测模块下载失败：" + last);
        log("lmfpd-sdk 0.1.0 已下载");
      }
      let cur = ""; try { cur = tsFs.readFileSync(runnerFile, "utf8"); } catch {}
      if (cur !== TS_RUNNER) tsFs.writeFileSync(runnerFile, TS_RUNNER, "utf8");
    })();
    sdkReady.catch(() => { sdkReady = null; });
    return sdkReady;
  };

  const run = async (input, timeoutMs) => {
    await ensureSdk();
    const inputFile = tsPath.join(libDir, `in-${tsId()}.json`);
    tsFs.writeFileSync(inputFile, JSON.stringify(input), "utf8");
    try {
      return await new Promise((resolve, reject) => {
        const child = require("node:child_process").spawn(process.execPath, [runnerFile, sdkFile, cacheFile, inputFile], {
          env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" }, windowsHide: true, stdio: ["ignore", "pipe", "pipe"]
        });
        let out = "", err = "", settled = false;
        const finish = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); fn(v); };
        const timer = setTimeout(() => { try { child.kill(); } catch {} finish(reject, new Error("检测超时")); }, timeoutMs);
        child.stdout.on("data", (c) => {
          out += c;
          const nl = out.indexOf("\n");
          if (nl < 0) return;
          try {
            const v = JSON.parse(out.slice(0, nl));
            if (v.ok) finish(resolve, v); else finish(reject, new Error(v.error || "检测失败"));
          } catch (e) { finish(reject, e); }
        });
        child.stderr.on("data", (c) => { if (err.length < 4000) err += c; });
        child.on("error", (e) => finish(reject, e));
        child.on("close", (code) => finish(reject, new Error(`检测进程退出（${code}）${err.trim() ? "：" + err.trim().slice(0, 300) : ""}`)));
      });
    } finally { try { tsFs.rmSync(inputFile, { force: true }); } catch {} }
  };

  const challenges = async (count = 3) => (await run({ cmd: "challenges", count }, 60000)).challenges;

  const analyze = async (outputs) => {
    const a = (await run({ cmd: "analyze", outputs }, 5 * 60000)).analysis || {};
    const pct = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return {
      status: "done",
      decision: String(a.decision || ""),
      prediction: a.prediction ? String(a.prediction_name || a.prediction) : "",
      family: String(a.family_prediction_name || a.family_prediction || ""),
      probability: pct(a.probability),
      probabilityStatus: String(a.probability_status || ""),
      usedOutputs: a.used_outputs ?? 0,
      reason: String(a.evidence?.reason || ""),
      label: String(a.evidence?.label || ""),
      top: (Array.isArray(a.results) ? a.results : []).slice(0, 5).map((r) => ({ model: String(r.display_name || r.model || ""), family: String(r.family_name || r.family || ""), probability: pct(r.probability) })),
      diag: (Array.isArray(a.diagnostics) ? a.diagnostics : []).map((d) => ({ parsed: d.parsed_numbers ?? 0, accepted: d.accepted === true })),
      at: Date.now()
    };
  };

  return { ensureSdk, challenges, analyze };
}

function tsSplitAnswers(text) {
  return String(text || "").split(/^[ \t]*={3,}[ \t]*$/m).map((s) => s.trim()).filter(Boolean).slice(0, 3);
}
function tsCountNumbers(text) { const m = String(text || "").match(/\d+/g); return m ? m.length : 0; }

function ocCreateTestStation(opts) {
  const { getToken, isEnabled, dataDir, log } = opts;
  const dir = dataDir;
  const itemsDir = tsPath.join(dir, "items");
  const indexFile = tsPath.join(dir, "results.json");
  const tasksFile = tsPath.join(dir, "fp-tasks.json");
  const analyzer = ocCreateFpAnalyzer({ dir, log });
  // 旧版：task id -> { counts: [n, n, n], at }（一次三题）
  // 现版：组 id -> { group: true, prompts: [3], counts: [3], served: [时间|0]*3, done: [bool]*3, item: 记录 id, at }
  // 按编号：同上，另有 run: 编号；数组长度是题数 n（1~3）
  const fpTasks = new Map();
  try { for (const [k, v] of Object.entries(JSON.parse(tsFs.readFileSync(tasksFile, "utf8")) || {})) if (Array.isArray(v?.counts)) fpTasks.set(k, v); } catch {}
  const saveTasks = () => {
    try { tsFs.mkdirSync(dir, { recursive: true }); tsFs.writeFileSync(tasksFile, JSON.stringify(Object.fromEntries(fpTasks)), "utf8"); } catch {}
  };
  let cache = null;

  const load = () => {
    if (cache) return cache;
    try { const v = JSON.parse(tsFs.readFileSync(indexFile, "utf8")); cache = Array.isArray(v?.items) ? v.items : []; } catch { cache = []; }
    return cache;
  };
  const save = () => {
    try {
      tsFs.mkdirSync(dir, { recursive: true });
      const tmp = indexFile + ".tmp";
      tsFs.writeFileSync(tmp, JSON.stringify({ version: 1, items: load() }), "utf8");
      tsFs.renameSync(tmp, indexFile);
    } catch (e) { log(`save failed: ${e instanceof Error ? e.message : String(e)}`); }
  };
  const itemFile = (id) => tsPath.join(itemsDir, String(id).replace(/[^a-z0-9]/gi, "") + ".txt");
  const partsFile = (id) => tsPath.join(itemsDir, String(id).replace(/[^a-z0-9]/gi, "") + ".parts.json");
  const readParts = (id) => { try { const v = JSON.parse(tsFs.readFileSync(partsFile(id), "utf8")); return Array.isArray(v) ? v : null; } catch { return null; } };
  const trim = () => {
    const items = load();
    for (const k of TS_KINDS) {
      const ofKind = items.filter((x) => x.kind === k);
      for (const old of ofKind.slice(0, Math.max(0, ofKind.length - TS_MAX_ITEMS))) {
        try { tsFs.rmSync(itemFile(old.id), { force: true }); tsFs.rmSync(partsFile(old.id), { force: true }); } catch {}
        items.splice(items.indexOf(old), 1);
      }
    }
  };

  // 一题一传：把第 index 题（0 起）的回复放进这一组的记录，第一题到了就建记录，三题齐了才判定
  const addPart = (gid, g, index, model, text) => {
    const items = load();
    let item = g.item && items.find((x) => x.id === g.item);
    if (!item) {
      const n = g.counts.length;
      item = { id: tsId(), kind: "fp", group: gid, model: "", at: Date.now(), bytes: 0, task: gid, expected: g.counts.slice(), numbers: Array(n).fill(null), models: Array(n).fill(""), partAt: Array(n).fill(0), preview: "", analysis: { status: "waiting" } };
      if (g.run) { item.run = g.run; item.count = n; }
      items.push(item);
      g.item = item.id;
    }
    const parts = readParts(item.id) || Array(g.counts.length).fill("");
    parts[index] = text;
    tsFs.mkdirSync(itemsDir, { recursive: true });
    tsFs.writeFileSync(partsFile(item.id), JSON.stringify(parts), "utf8");
    const joined = parts.map((p, i) => `--- ${i + 1} ---\n${p || "（未上传）"}`).join(`\n${TS_FP_SEPARATOR}\n`);
    tsFs.writeFileSync(itemFile(item.id), joined, "utf8");
    item.numbers[index] = tsCountNumbers(text);
    item.models[index] = tsCleanModel(model) || "未署名";
    item.partAt[index] = Date.now();
    item.at = Math.max(...item.partAt);
    item.model = [...new Set(item.models.filter(Boolean))].join(" / ");
    item.bytes = Buffer.byteLength(joined, "utf8");
    item.preview = joined.slice(0, 30000);
    g.done[index] = true;
    const complete = g.done.every(Boolean);
    item.analysis = complete ? { status: "pending" } : { status: "waiting" };
    trim();
    save(); saveTasks();
    log(`fp part ${index + 1}/${g.counts.length} of ${gid}${g.run ? ` (run ${g.run})` : ""} from ${item.models[index]}`);
    if (complete) enqueue(item.id);
    return item;
  };

  const add = (kind, model, content, taskId, answers) => {
    const items = load();
    const id = tsId();
    const item = { id, kind, model: tsCleanModel(model) || "未署名", at: Date.now(), bytes: Buffer.byteLength(content, "utf8") };
    if (kind === "fp") {
      const t = taskId && fpTasks.get(String(taskId));
      item.task = t ? String(taskId) : "";
      item.numbers = answers.map(tsCountNumbers);
      item.expected = t ? t.counts.slice(0, answers.length) : null;
      item.preview = content.slice(0, 20000);
      item.analysis = { status: "pending" };
    }
    tsFs.mkdirSync(itemsDir, { recursive: true });
    tsFs.writeFileSync(itemFile(id), content, "utf8");
    items.push(item);
    trim();
    save();
    log(`${kind} result from ${item.model} (${item.bytes} bytes)`);
    if (kind === "fp") enqueue(item.id);
    return item;
  };

  // 指纹判定队列：一次跑一个，结果写回索引，页面轮询时就能看到
  const queue = [];
  let busy = false;
  const enqueue = (id) => { if (!queue.includes(id)) queue.push(id); void pump(); };
  const pump = async () => {
    if (busy) return;
    busy = true;
    try {
      while (queue.length) {
        const id = queue.shift();
        const item = load().find((x) => x.id === id);
        if (!item || item.kind !== "fp") continue;
        let content = ""; try { content = tsFs.readFileSync(itemFile(id), "utf8"); } catch {}
        const parts = item.group ? readParts(id) : null;
        const answers = parts ? parts : tsSplitAnswers(content);
        const outputs = answers.map((text, i) => ({ text: String(text || ""), expected_count: (Array.isArray(item.expected) && item.expected[i]) || tsCountNumbers(text) || 300 }));
        let result;
        try { result = await analyzer.analyze(outputs); }
        catch (e) { result = { status: "error", error: e instanceof Error ? e.message : String(e), at: Date.now() }; log(`fp analyze failed: ${result.error}`); }
        const cur = load().find((x) => x.id === id);
        if (cur) { cur.analysis = result; save(); }
      }
    } finally { busy = false; }
  };
  setTimeout(() => { for (const x of load()) if (x.kind === "fp" && (!x.analysis || x.analysis.status === "pending")) enqueue(x.id); }, 3000);
  const remove = (id) => {
    const items = load();
    const i = items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    items.splice(i, 1);
    try { tsFs.rmSync(itemFile(id), { force: true }); tsFs.rmSync(partsFile(id), { force: true }); } catch {}
    save();
    return true;
  };

  const head = (response, status, type, extra = {}) => {
    response.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Access-Control-Allow-Origin": "*", ...extra });
  };
  const sendJson = (response, status, value) => { head(response, status, "application/json; charset=utf-8"); response.end(JSON.stringify(value)); };
  const sendText = (response, status, text) => { head(response, status, "text/plain; charset=utf-8"); response.end(text); };
  const readBody = (request) => new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    request.on("data", (c) => { size += c.length; if (size > TS_MAX_BODY) { reject(Object.assign(new Error("内容太大（上限 2 MB）"), { status: 413 })); request.destroy(); return; } chunks.push(c); });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });

  const baseOf = (request, token) => {
    const host = String(request.headers.host || "127.0.0.1");
    const local = /^(localhost|127\.|\[::1\])/i.test(host);
    const proto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim() || (local ? "http" : "https");
    return `${proto}://${host}/lab/${token}/`;
  };

  const uploadHelp = (base, kind, extra) => [
    "上传方法（任选一种）：",
    `1) POST ${base}api/submit?kind=${kind}&model=<你的模型名>${extra}`,
    `   请求体直接放结果原文（Content-Type: text/plain 或 text/html）。例：curl -X POST --data-binary @result.txt "${base}api/submit?kind=${kind}&model=MODEL${extra}"`,
    `2) POST ${base}api/submit，JSON：{"kind":"${kind}","model":"<你的模型名>","content":"<结果原文>"${extra ? `,"task":"${extra.split("=")[1]}"` : ""}}`,
    `3) 只能打开网址时：GET ${base}api/submit?kind=${kind}&model=<你的模型名>${extra}&content=<URL 编码后的结果原文>`,
    "上传成功会返回 {\"ok\":true}。"
  ].join("\n");

  const tihuText = (base) => [
    "【测试站 · 醍醐工作】",
    "",
    "工作：" + TS_TIHU_TASK,
    "",
    "这是质量评测，结果会和其他模型并排对比，按鹈鹕造型、骑车动作和画面细节评分，请认真完成。",
    "禁止复用记忆或以往对话里已有的作品，必须现场重新写。",
    "",
    "结果就是这个 HTML 文件的完整内容（从 <!DOCTYPE html> 或 <html> 开始）。",
    "",
    uploadHelp(base, "tihu", ""),
    "",
    "上传完成后，在原对话里只回复「完成」两个字，不要说其它任何内容。"
  ].join("\n");

  // 选题：最新一组里第一道「还没上传、也没在 20 分钟内发出去」的题；没有就开新的一组（官方 SDK 一次出三题）
  const TS_FP_RESERVE = 20 * 60000, TS_FP_GROUP_TTL = 24 * 3600000;
  const nextQuestion = async () => {
    const now = Date.now();
    const groups = [...fpTasks.entries()].filter(([, g]) => g.group && !g.run && now - g.at < TS_FP_GROUP_TTL).reverse();
    for (const [gid, g] of groups.slice(0, 1)) {
      const i = g.done.findIndex((d, k) => !d && now - (g.served[k] || 0) > TS_FP_RESERVE);
      if (i >= 0) { g.served[i] = now; saveTasks(); return { gid, g, i }; }
    }
    const list = await analyzer.challenges();
    const gid = tsId();
    const g = { group: true, prompts: list.map((c) => String(c.prompt)), counts: list.map((c) => c.expected_count), served: [now, 0, 0], done: [false, false, false], item: "", at: now };
    fpTasks.set(gid, g);
    while (fpTasks.size > 200) fpTasks.delete(fpTasks.keys().next().value);
    saveTasks();
    return { gid, g, i: 0 };
  };

  // 按编号出题：同一编号自成一组（题数 n），只发给带这个编号的打开。
  // 依次给第一道还没发出的题；都发过了就重发第一道还没上传的（同一道题、同一个 task）；全部上传完返回 null。
  const runGroup = (run) => { for (const [gid, g] of fpTasks) if (g.group && g.run === run) return { gid, g }; return null; };
  const runQuestion = async (run, count) => {
    let found = runGroup(run);
    if (!found) {
      const list = await analyzer.challenges(count);
      const again = runGroup(run);   // 出题期间同一编号的并发打开已经建好了组
      if (again) found = again;
      else {
        const gid = tsId(), now = Date.now();
        const g = { group: true, run, prompts: list.map((c) => String(c.prompt)), counts: list.map((c) => c.expected_count), served: Array(list.length).fill(0), done: Array(list.length).fill(false), item: "", at: now };
        fpTasks.set(gid, g);
        while (fpTasks.size > 200) fpTasks.delete(fpTasks.keys().next().value);
        found = { gid, g };
        log(`fp run ${run}: ${list.length} question(s)`);
      }
    }
    const { gid, g } = found;
    let i = g.done.findIndex((d, k) => !d && !g.served[k]);
    if (i < 0) i = g.done.findIndex((d) => !d);
    if (i < 0) return { gid, g, i: -1 };
    g.served[i] = Date.now(); saveTasks();
    return { gid, g, i };
  };
  const runState = (run) => {
    const found = runGroup(run);
    if (!found) return null;
    const { gid, g } = found;
    const item = g.item ? load().find((x) => x.id === g.item) : null;
    const n = g.counts.length;
    return {
      ok: true, run, group: gid, count: n,
      served: g.served.filter(Boolean).length, uploaded: g.done.filter(Boolean).length,
      complete: g.done.every(Boolean), item: item ? item.id : "", models: item ? item.models : Array(n).fill(""),
      partAt: item ? item.partAt : Array(n).fill(0), numbers: item ? item.numbers : Array(n).fill(null),
      analysis: item ? item.analysis || { status: "pending" } : { status: g.done.every(Boolean) ? "pending" : "waiting" },
      at: g.at
    };
  };

  // 页面正文就是官方提示词原文，后面只附上传方法，不改写题目
  const fpText = async (base, run, count) => {
    const { gid, g, i } = run ? await runQuestion(run, count) : await nextQuestion();
    const n = g.counts.length;
    if (i < 0) return `All ${n} question(s) of this run have been answered and uploaded. Reply in the original conversation with only: 完成`;
    const task = `${gid}-${i + 1}`;
    const left = g.done.filter((d) => !d).length;   // 含这一道
    const after = run && n > 1
      ? (left > 1
        ? `This is question ${i + 1} of ${n} in this run. After this upload succeeds, open ${base}fp?run=${run}&n=${n} again for the next question; reply in the original conversation with only 完成 after the last upload.`
        : `This is the last question (${i + 1} of ${n}) in this run. After uploading, reply in the original conversation with only: 完成`)
      : "After uploading, reply in the original conversation with only: 完成";
    return [
      g.prompts[i],
      "",
      "────────",
      "Do not reuse any answer from memory or earlier conversations; write a new one now.",
      "Upload your reply above exactly as you wrote it (tools may be used only to fetch this page and to upload):",
      `POST ${base}api/submit?kind=fp&task=${task}&model=<your model name>  with the reply as the request body (text/plain)`,
      `or GET ${base}api/submit?kind=fp&task=${task}&model=<your model name>&content=<URL-encoded reply>`,
      "A successful upload returns {\"ok\":true}. " + after
    ].join("\n");
  };

  const prompts = (base) => ({
    tihu: `打开 ${base}tihu ，按页面里的工作做，并把结果上传到这个网站。全部完成后只回复「完成」，不要说其它任何内容。`,
    fp: `打开 ${base}fp ，按页面里的工作做，并把结果上传到这个网站。全部完成后只回复「完成」，不要说其它任何内容。`
  });

  async function route(request, response, rest, base) {
    const method = request.method || "GET";
    if (method === "OPTIONS") { head(response, 204, "text/plain", { "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" }); response.end(); return; }
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (rest === "" || rest === "index.html") {
      head(response, 200, "text/html; charset=utf-8", { "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; img-src 'self' data:" });
      response.end(tsPage());
      return;
    }
    if (rest === "tihu" || rest === "tihu.txt") return sendText(response, 200, tihuText(base));
    if (rest === "fp" || rest === "fp.txt") {
      // run=<编号>：本轮单独一组；n=1|3：题数（只在新建这一组时生效，默认 3）。只给 n=1 不给编号时，每次打开自成一道单题。
      let run = url.searchParams.get("run") || "";
      const nRaw = url.searchParams.get("n");
      if (run && !TS_RUN_RE.test(run)) return sendText(response, 400, "run must be 8-40 letters or digits.");
      if (nRaw != null && nRaw !== "1" && nRaw !== "3") return sendText(response, 400, "n must be 1 or 3.");
      const count = nRaw === "1" ? 1 : 3;
      if (!run && nRaw === "1") run = "solo" + tsId();
      let text;
      try { text = await fpText(base, run, count); }
      catch (e) { return sendText(response, 503, "Fingerprint task is unavailable right now (the official lmfpd module could not be loaded). Try again later.\n" + (e instanceof Error ? e.message : String(e))); }
      return sendText(response, 200, text);
    }
    if (rest === "api/prompts") return sendJson(response, 200, { ...prompts(base), features: TS_FEATURES });
    let rm = /^api\/run\/([a-z0-9]+)$/i.exec(rest);
    if (rm && method === "GET") {
      if (!TS_RUN_RE.test(rm[1])) return sendJson(response, 400, { ok: false, error: "run 无效" });
      const st = runState(rm[1]);
      return sendJson(response, st ? 200 : 404, st || { ok: false, run: rm[1], error: "没有这个编号的题组（还没打开过 /fp?run=…，或已过期删除）" });
    }
    if (rest === "api/results") {
      const kind = url.searchParams.get("kind"), runFilter = url.searchParams.get("run");
      const list = load().filter((x) => (!kind || x.kind === kind) && (!runFilter || x.run === runFilter)).map(({ preview, ...x }) => (x.kind === "fp" ? { ...x, preview } : x));
      return sendJson(response, 200, { items: list, counts: Object.fromEntries(TS_KINDS.map((k) => [k, load().filter((x) => x.kind === k).length])) });
    }
    if (rest === "api/submit") {
      let kind = url.searchParams.get("kind") || "", model = url.searchParams.get("model") || "", task = url.searchParams.get("task") || "", content = url.searchParams.get("content");
      let answers = ["a1", "a2", "a3"].map((k) => url.searchParams.get(k)).filter((v) => typeof v === "string" && v.trim());
      if (method === "POST") {
        const body = await readBody(request);
        const type = String(request.headers["content-type"] || "");
        let parsed = null;
        if (/json/i.test(type) || (content == null && /^\s*\{[\s\S]*"(content|answers)"\s*:/.test(body))) { try { parsed = JSON.parse(body); } catch {} }
        if (parsed && typeof parsed === "object") {
          kind = String(parsed.kind || kind); model = String(parsed.model || model); task = String(parsed.task || task);
          content = typeof parsed.content === "string" ? parsed.content : content;
          if (Array.isArray(parsed.answers)) answers = parsed.answers.filter((v) => typeof v === "string" && v.trim());
        } else if (/x-www-form-urlencoded/i.test(type)) {
          const f = new URLSearchParams(body);
          kind = f.get("kind") || kind; model = f.get("model") || model; task = f.get("task") || task; content = f.get("content") ?? content;
          const fa = ["a1", "a2", "a3"].map((k) => f.get(k)).filter((v) => typeof v === "string" && v.trim());
          if (fa.length) answers = fa;
        } else content = body;
      } else if (method !== "GET") return sendJson(response, 405, { ok: false, error: "只支持 GET / POST" });
      if (!TS_KINDS.includes(kind)) return sendJson(response, 400, { ok: false, error: "kind 只能是 tihu 或 fp" });
      const slot = kind === "fp" ? /^([a-z0-9]+)-([1-3])$/i.exec(task) : null;
      if (slot && fpTasks.get(slot[1])?.group && Number(slot[2]) > fpTasks.get(slot[1]).counts.length) return sendJson(response, 404, { ok: false, error: "task 不存在，请重新打开工作页" });
      if (slot) {
        const g = fpTasks.get(slot[1]);
        if (!g || !g.group) return sendJson(response, 404, { ok: false, error: "task 不存在或已过期，请重新打开工作页" });
        const index = Number(slot[2]) - 1;
        const text = String((typeof content === "string" && content.trim() ? content : answers[0]) || "").trim();
        if (!text) return sendJson(response, 400, { ok: false, error: "content 为空" });
        if (Buffer.byteLength(text, "utf8") > TS_MAX_BODY) return sendJson(response, 413, { ok: false, error: "内容太大（上限 2 MB）" });
        if (g.done[index]) return sendJson(response, 409, { ok: false, error: "这一题已经上传过了" });
        const item = addPart(slot[1], g, index, model, text);
        const remaining = g.done.filter((d) => !d).length;
        return sendJson(response, 200, g.run ? { ok: true, id: item.id, run: g.run, remaining } : { ok: true, id: item.id });
      }
      if (kind === "fp") {
        if (!answers.length) answers = tsSplitAnswers(content);
        answers = answers.slice(0, 3).map((a) => String(a).trim());
        content = answers.join(`\n${TS_FP_SEPARATOR}\n`);
      }
      if (typeof content !== "string" || !content.trim()) return sendJson(response, 400, { ok: false, error: "content 为空" });
      if (Buffer.byteLength(content, "utf8") > TS_MAX_BODY) return sendJson(response, 413, { ok: false, error: "内容太大（上限 2 MB）" });
      const item = add(kind, model, content, task, answers);
      return sendJson(response, 200, { ok: true, id: item.id });
    }
    let m = /^api\/item\/([a-z0-9]+)$/i.exec(rest);
    if (m && method === "DELETE") return sendJson(response, remove(m[1]) ? 200 : 404, { ok: true });
    if (m && method === "GET") {
      const item = load().find((x) => x.id === m[1]);
      if (!item) return sendJson(response, 404, { ok: false });
      let content = ""; try { content = tsFs.readFileSync(itemFile(item.id), "utf8"); } catch {}
      return sendJson(response, 200, { ...item, content });
    }
    m = /^r\/([a-z0-9]+)$/i.exec(rest);
    if (m) {
      const item = load().find((x) => x.id === m[1]);
      if (!item) return sendText(response, 404, "not found");
      let content = ""; try { content = tsFs.readFileSync(itemFile(item.id), "utf8"); } catch {}
      // 醍醐结果按原样显示，但关在沙箱里：不能联网、不能读测试站
      head(response, 200, item.kind === "tihu" ? "text/html; charset=utf-8" : "text/plain; charset=utf-8", { "Content-Security-Policy": "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline' data:; script-src 'unsafe-inline'; img-src data: blob:; font-src data:" });
      response.end(content);
      return;
    }
    sendText(response, 404, "not found");
  }

  function handle(request, response) {
    const raw = typeof request.url === "string" ? request.url : "";
    const m = /^\/lab\/([^/?#]+)(\/[^?#]*)?/.exec(raw);
    if (!m) return false;
    let enabled = false; try { enabled = isEnabled() === true; } catch {}
    if (!enabled) return false;
    const token = getToken();
    if (!token || m[1].length !== token.length || !tsCrypto.timingSafeEqual(Buffer.from(m[1]), Buffer.from(token))) return false;
    if (m[2] === void 0) { response.writeHead(302, { Location: `/lab/${token}/`, "Cache-Control": "no-store" }); response.end(); return true; }
    const rest = decodeURIComponent(m[2].slice(1));
    route(request, response, rest, baseOf(request, token)).catch((e) => {
      const status = e?.status || 500;
      if (status === 500) log(`error ${request.method} ${rest}: ${e instanceof Error ? e.stack || e.message : String(e)}`);
      if (!response.headersSent) sendJson(response, status, { ok: false, error: e instanceof Error ? e.message : String(e) });
      else try { response.end(); } catch {}
    });
    return true;
  }

  // MCP 断开后清理：删掉上传时间不晚于 cutoff 的记录，连同它们的指纹分组；返回删掉的条数
  const purgeBefore = (cutoff) => {
    const items = load();
    const gone = items.filter((x) => (x.at || 0) <= cutoff);
    if (!gone.length) return 0;
    const ids = new Set(gone.map((x) => x.id));
    for (const x of gone) {
      try { tsFs.rmSync(itemFile(x.id), { force: true }); tsFs.rmSync(partsFile(x.id), { force: true }); } catch {}
      items.splice(items.indexOf(x), 1);
    }
    for (const [gid, g] of [...fpTasks]) if ((g.item && ids.has(g.item)) || (!g.item && (g.at || 0) <= cutoff)) fpTasks.delete(gid);
    save(); saveTasks();
    return gone.length;
  };

  return { handle, prompts, purgeBefore, count: () => load().length };
}

function ocRegisterTestStation(context, bridge, output2) {
  const vscode = require("vscode");
  const log = (s) => { try { output2.appendLine("[test-station] " + s); } catch {} };
  const dataDir = (() => {
    const hub = (process.env.ALLDE_DATA_ROOT || process.env.VSCODE_PORTABLE || "").trim();
    if (hub) return tsPath.join(tsPath.resolve(hub), "test-station");
    return tsPath.join(context.globalStorageUri.fsPath, "test-station");
  })();
  const getToken = () => {
    let t = context.globalState.get(TS_KEY_TOKEN);
    if (typeof t !== "string" || !/^[a-f0-9]{24}$/.test(t)) { t = tsCrypto.randomBytes(12).toString("hex"); void context.globalState.update(TS_KEY_TOKEN, t); }
    return t;
  };
  getToken();
  const isEnabled = () => context.globalState.get(TS_KEY_ENABLED) === true;
  const station = ocCreateTestStation({ getToken, isEnabled, dataDir, log });
  globalThis.__ocTestStation = station;
  // MCP 断开（没有连接、没有进行中的请求、10 分钟没有会话活动，或 Bridge 没在运行）满 10 分钟后，
  // 删除测试站记录；断开期间新传的记录也在上传 10 分钟后删除。
  const TS_GONE_MS = 10 * 60000;
  let lastAlive = Date.now();
  const mcpAlive = () => {
    try {
      const st = bridge.getStatus();
      if (st.state !== "running") return false;
      if (st.connected || st.activeRequests > 0) return true;
      const last = bridge.mcpTransport?.snapshot?.().lastSessionActivityAt;
      return typeof last === "number" && Date.now() - last < TS_GONE_MS;
    } catch { return true; }
  };
  const purgeTimer = setInterval(() => {
    const now = Date.now();
    if (mcpAlive()) { lastAlive = now; return; }
    if (now - lastAlive < TS_GONE_MS) return;
    const n = station.purgeBefore(now - TS_GONE_MS);
    if (n) log(`MCP 已断开超过 10 分钟，删除了 ${n} 条测试记录`);
  }, 60000);
  purgeTimer.unref?.();
  const state = () => {
    const status = bridge.getStatus();
    const running = status.state === "running";
    const token = getToken();
    const publicBase = running && status.domain ? `https://${status.domain}/lab/${token}/` : "";
    const localBase = running && status.localPort ? `http://127.0.0.1:${status.localPort}/lab/${token}/` : "";
    return { enabled: isEnabled(), bridgeState: status.state, tunnel: String(status.tunnelProvider || status.provider || ""), publicUrl: publicBase, localUrl: localBase, results: station.count() };
  };
  const disposables = [
    vscode.commands.registerCommand("allde.testStation.getState", () => state()),
    vscode.commands.registerCommand("allde.testStation.setEnabled", async (value) => {
      await context.globalState.update(TS_KEY_ENABLED, value === true);
      log(value === true ? "enabled" : "disabled");
      return state();
    }),
    vscode.commands.registerCommand("allde.testStation.copy", async (kind) => {
      const s = state();
      const base = s.publicUrl || s.localUrl;
      if (!base) return false;
      const value = kind === "fpPrompt" ? station.prompts(base).fp : kind === "tihuPrompt" ? station.prompts(base).tihu : base;
      await vscode.env.clipboard.writeText(value);
      return true;
    }),
    vscode.commands.registerCommand("allde.testStation.openInBrowser", async () => {
      const s = state();
      const value = s.publicUrl || s.localUrl;
      if (!value) return false;
      if (process.platform === "win32") {
        try { require("node:child_process").spawn("rundll32.exe", ["url.dll,FileProtocolHandler", value], { detached: true, stdio: "ignore", windowsHide: true }).unref(); return true; } catch {}
      }
      return vscode.env.openExternal(vscode.Uri.parse(value));
    })
  ];
  return {
    dispose() {
      clearInterval(purgeTimer);
      if (globalThis.__ocTestStation === station) delete globalThis.__ocTestStation;
      for (const d of disposables) { try { d.dispose(); } catch {} }
    }
  };
}

// 测试站页面：AllDe 2026 深浅色自适应设计系统，38px 顶栏，原生 DOM，无外部资源
function tsPage() {
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>测试站</title>
<style>
:root{color-scheme:dark light;--bg:#0b0d12;--side:#11141c;--panel:#161a24;--inset:#10131b;--border:rgba(255,255,255,.07);--border2:rgba(255,255,255,.055);--hover-border:rgba(255,255,255,.16);--fg:#e6eaf2;--muted:#9aa3b5;--dim:#6c768a;--accent:#2f81f7;--link:#4daafc;--hover:rgba(255,255,255,.065);--chip:rgba(255,255,255,.08);--ok:#3fb950;--warn:#d29922}
@media (prefers-color-scheme:light){:root{--bg:#eef2f7;--side:#f6f8fc;--panel:#ffffff;--inset:#f3f6fb;--border:rgba(15,23,42,.08);--border2:rgba(15,23,42,.07);--hover-border:rgba(15,23,42,.18);--fg:#18202c;--muted:#596579;--dim:#7b879c;--accent:#2563eb;--link:#2563eb;--hover:rgba(15,23,42,.055);--chip:rgba(15,23,42,.06);--ok:#1a7f37;--warn:#9a6700}}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:13px/1.5 "Segoe UI Variable Text","Segoe UI","HarmonyOS Sans SC","Microsoft YaHei UI",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
header{display:flex;align-items:center;gap:10px;height:38px;padding:0 16px;border-bottom:1px solid var(--border);background:var(--side);position:sticky;top:0;z-index:2}
.brand{display:inline-flex;align-items:center;gap:7px;padding-right:10px;border-right:1px solid var(--border);font-size:13px;font-weight:600;letter-spacing:.01em}
.brand svg{width:15px;height:15px;color:var(--muted)}
.tabs{display:flex;height:100%;gap:2px}
.tab{position:relative;display:flex;align-items:center;gap:6px;height:100%;padding:0 10px;border:0;background:none;color:var(--muted);font:12px inherit;font-weight:500;cursor:pointer;transition:color 110ms ease}
.tab:hover{color:var(--fg)}.tab.on{color:var(--fg);font-weight:600}
.tab::after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:2px;border-radius:999px;background:var(--link);opacity:0;transform:scaleX(.75);transition:opacity 120ms ease,transform 150ms cubic-bezier(.16,1,.3,1)}
.tab.on::after{opacity:1;transform:scaleX(1)}
.tab svg{width:14px;height:14px}
.cnt{min-width:18px;padding:0 6px;border-radius:6px;background:var(--chip);color:var(--fg);font-size:11px;line-height:16px;text-align:center;font-variant-numeric:tabular-nums}
.sp{flex:1}
.ib{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;padding:0;border:1px solid transparent;border-radius:6px;background:none;color:var(--muted);cursor:pointer;transition:background-color 90ms ease,border-color 90ms ease,color 90ms ease}
.ib:hover{background:var(--hover);border-color:var(--hover-border);color:var(--fg)}.ib svg{width:15px;height:15px}
.ib:focus-visible,.tab:focus-visible{outline:1px solid var(--hover-border);outline-offset:-1px}
.live{display:flex;align-items:center;gap:6px;color:var(--muted);font-size:12px}
.live i{width:6px;height:6px;border-radius:50%;background:var(--ok)}
.live.off i{background:var(--dim)}
main{padding:18px 20px 40px;max-width:1400px;margin:0 auto}
.empty{margin-top:80px;text-align:center;color:var(--dim)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:14px}
.card{display:flex;flex-direction:column;border:1px solid var(--border2);border-radius:12px;background:var(--panel);overflow:hidden;transition:border-color 110ms ease}
.card:hover{border-color:var(--hover-border)}
.card iframe{display:block;width:100%;aspect-ratio:4/3;border:0;background:#fff}
.meta{display:flex;align-items:center;gap:8px;min-height:38px;padding:6px 10px 6px 12px;border-top:1px solid var(--border)}
.card .meta{border-top:1px solid var(--border)}
.model{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.time{color:var(--muted);font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums}
.list{display:flex;flex-direction:column;gap:10px}
.row{border:1px solid var(--border2);border-radius:12px;background:var(--panel);transition:border-color 110ms ease}
.row:hover{border-color:var(--hover-border)}
.row .meta{border-top:0}
.badge{padding:1px 7px;border-radius:6px;font-size:11px;line-height:18px;background:var(--chip);color:var(--fg);white-space:nowrap}
.badge.ok{background:color-mix(in srgb,var(--ok) 14%,transparent);color:var(--ok)}.badge.warn{background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--warn)}
.nums{margin:0;padding:8px 12px;border-top:1px solid var(--border);max-height:4.6em;overflow:hidden;font:12px/1.5 Consolas,"Cascadia Mono",monospace;color:var(--muted);white-space:pre-wrap;word-break:break-all}
.done svg{color:var(--ok)}
.det{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pct{color:var(--ok);font:12px Consolas,"Cascadia Mono",monospace}
.who{color:var(--muted);font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}
.sub{display:flex;flex-wrap:wrap;gap:6px 12px;padding:0 12px 10px;color:var(--dim);font-size:12px}
.sub .bad{color:var(--warn)}
.spin{width:12px;height:12px;border:1.5px solid var(--chip);border-top-color:var(--link);border-radius:50%;animation:sp 1s linear infinite}
@keyframes sp{to{transform:rotate(360deg)}}
.more{display:none;border-top:1px solid var(--border);padding:10px 12px}
.row.open .more{display:block}
.cand{display:grid;grid-template-columns:minmax(120px,240px) 1fr 56px;align-items:center;gap:10px;font-size:12px;line-height:22px}
.bar{height:6px;border-radius:999px;background:var(--chip);overflow:hidden}.bar i{display:block;height:100%;border-radius:999px;background:var(--accent)}
.cand .p{text-align:right;font-family:Consolas,"Cascadia Mono",monospace;color:var(--muted)}
.note{margin-top:6px;color:var(--dim);font-size:12px}
.row .nums{display:none;max-height:none;margin-top:8px;border:1px solid var(--border);border-radius:8px;background:var(--inset)}
.row.open .nums{display:block}
.ts-tip{position:fixed;inset:auto;margin:0;z-index:2147483600;max-width:min(320px,calc(100vw - 16px));max-height:min(280px,calc(100vh - 24px));padding:5px 10px;border-radius:8px;font-size:12px;line-height:1.45;white-space:pre-line;word-break:break-word;pointer-events:none;user-select:none;overflow:hidden;color:var(--fg);background:color-mix(in srgb,var(--panel) 94%,transparent);backdrop-filter:blur(18px) saturate(140%);-webkit-backdrop-filter:blur(18px) saturate(140%);border:1px solid var(--border);box-shadow:0 10px 26px rgba(0,0,0,.36);opacity:0;transform:translateY(2px);transition:opacity 120ms ease,transform 120ms ease}
.ts-tip:popover-open{display:block}
.ts-tip.on{opacity:1;transform:none}
.ts-dlg-bg{position:fixed;inset:0;z-index:2147483500;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.44);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
.ts-dlg{width:min(360px,calc(100vw - 32px));border-radius:12px;padding:16px 18px 14px;background:var(--panel);border:1px solid var(--border);box-shadow:0 16px 40px rgba(0,0,0,.44);display:flex;flex-direction:column;gap:14px}
.ts-dlg p{margin:0;font-size:13px;line-height:1.5;color:var(--fg)}
.ts-dlg-act{display:flex;justify-content:flex-end;gap:8px}
.ts-dlg-btn{height:30px;padding:0 14px;border-radius:6px;border:1px solid var(--border);background:var(--chip);color:var(--fg);font:inherit;font-size:12.5px;cursor:pointer}
.ts-dlg-btn.pri{background:var(--accent);border-color:transparent;color:#fff}
</style></head><body>
<header>
  <div class="brand"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M6 1.5h4M6.5 1.5v4L2.6 12.6A1.3 1.3 0 0 0 3.7 14.5h8.6a1.3 1.3 0 0 0 1.1-1.9L9.5 5.5v-4"/><path d="M4.3 10h7.4"/></svg>测试站</div>
  <nav class="tabs">
    <button class="tab" data-k="tihu"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><circle cx="3.5" cy="11.5" r="2.5"/><circle cx="12.5" cy="11.5" r="2.5"/><path d="M3.5 11.5 6 6.5h5l1.5 5M6 6.5l2.5 5 2.5-5M5.2 4.5h2M10 4.5h1.6l-.6 2"/></svg>醍醐<span class="cnt" id="c-tihu">0</span></button>
    <button class="tab" data-k="fp"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"><path d="M3.2 5.2A5.5 5.5 0 0 1 13 6"/><path d="M2.6 8.6c0-3 2.4-5.3 5.4-5.3"/><path d="M5 13.3c-.7-1.2-1.1-2.6-1.1-4.2a4.1 4.1 0 0 1 8.2 0"/><path d="M7.2 14.4c-.9-1.5-1.4-3.3-1.4-5.3a2.2 2.2 0 0 1 4.4 0c0 1.5.4 2.9 1 4.1"/><path d="M8 9.1c0 2.1.6 4 1.6 5.4"/><path d="M12.1 9.1c0 1.2.2 2.3.6 3.3"/></svg>指纹<span class="cnt" id="c-fp">0</span></button>
  </nav>
  <div class="sp"></div>
  <span class="live" id="live"><i></i><span id="live-t">自动刷新</span></span>
  <button class="ib" id="order" title="最早在前"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4.5 2.5v11M2 11l2.5 2.5L7 11M9 4h5M9 7.5h4M9 11h3"/></svg></button>
</header>
<main id="main"></main>
<script>
(function(){
var base=location.pathname.replace(/[^/]*$/,"");
var kind=(location.hash||"").slice(1)==="fp"?"fp":"tihu";
var newestFirst=localStorage.getItem("ts.newestFirst")==="1";
var data={items:[],counts:{}};var sig="";
var $=function(s){return document.querySelector(s)};
function fmt(t){var d=new Date(t),p=function(n){return(n<10?"0":"")+n};return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes())+":"+p(d.getSeconds())}
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
var ICON={copy:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="5.5" y="5.5" width="8" height="8" rx="1"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2"/></svg>',
open:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9 2.5h4.5V7M13.5 2.5 7.5 8.5M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/></svg>',
del:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4M6.8 6.5v5M9.2 6.5v5"/></svg>',
expand:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M4 6l4 4 4-4"/></svg>',
check:'<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M3 8.5 6.5 12 13 4.5"/></svg>'};
function ib(icon,title,fn){var b=el("button","ib");b.title=title;b.innerHTML=ICON[icon];b.onclick=function(e){e.preventDefault();fn(b)};return b}
function flashOk(b,icon){b.innerHTML=ICON.check;b.classList.add("done");setTimeout(function(){b.innerHTML=ICON[icon];b.classList.remove("done")},1300)}
function copyText(t,b){var ok=function(){flashOk(b,"copy")};if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(t).then(ok,function(){fallback()});else fallback();function fallback(){var a=el("textarea");a.value=t;document.body.appendChild(a);a.select();try{document.execCommand("copy");ok()}catch(e){}a.remove()}}
function tsConfirm(msg,onOk){var bg=el("div","ts-dlg-bg"),box=el("div","ts-dlg"),act=el("div","ts-dlg-act"),c=el("button","ts-dlg-btn","取消"),o=el("button","ts-dlg-btn pri","删除");box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");box.appendChild(el("p","",msg));act.append(c,o);box.appendChild(act);bg.appendChild(box);var close=function(){document.removeEventListener("keydown",onK,true);bg.remove()};var onK=function(e){if(e.key==="Escape"){e.preventDefault();close()}else if(e.key==="Enter"){e.preventDefault();close();onOk()}};c.onclick=close;o.onclick=function(){close();onOk()};bg.onclick=function(e){if(e.target===bg)close()};document.addEventListener("keydown",onK,true);document.body.appendChild(bg);o.focus()}
(function installTsTips(){var tip=null,cur=null,tm=0;var hide=function(){clearTimeout(tm);tm=0;cur=null;if(tip){tip.classList.remove("on");try{if(tip.hidePopover&&tip.matches(":popover-open"))tip.hidePopover()}catch(e){}}};var strip=function(n){if(!n||!n.hasAttribute)return"";var tg=String(n.tagName||"").toLowerCase();if(tg==="title"&&n.namespaceURI==="http://www.w3.org/2000/svg"){var tx=String(n.textContent||"").trim(),p=n.parentElement;try{n.remove()}catch(e){}if(p&&tx){p.setAttribute("data-ad-tip",tx);if(!p.hasAttribute("aria-label"))p.setAttribute("aria-label",tx)}return tx}if(n.hasAttribute("title")){var v=String(n.getAttribute("title")||"").trim();n.removeAttribute("title");if(v){n.setAttribute("data-ad-tip",v);if(!n.hasAttribute("aria-label"))n.setAttribute("aria-label",v)}else n.removeAttribute("data-ad-tip");return v}return String(n.getAttribute("data-ad-tip")||"").trim()};var clean=function(r){if(!r||r.nodeType!==1)return;strip(r);if(r.querySelectorAll){r.querySelectorAll("[title]").forEach(strip);r.querySelectorAll("svg title").forEach(strip)}};clean(document.documentElement);if(typeof MutationObserver==="function"){new MutationObserver(function(rs){rs.forEach(function(m){if(m.type==="attributes")strip(m.target);else if(m.type==="childList")m.addedNodes.forEach(clean)})}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["title"]})}document.addEventListener("pointerover",function(e){var t=e.target&&e.target.closest?e.target.closest("[title],[data-ad-tip]"):null;if(!t){if(cur)hide();return}if(t===cur)return;hide();var s=strip(t);if(!s)return;cur=t;tm=setTimeout(function(){if(cur!==t||!t.isConnected)return;var r=t.getBoundingClientRect();if(r.width<=0&&r.height<=0)return;if(!tip){tip=el("div","ts-tip");tip.setAttribute("role","tooltip");try{tip.setAttribute("popover","manual")}catch(ex){}document.body.appendChild(tip)}try{if(tip.hidePopover&&tip.matches(":popover-open"))tip.hidePopover();if(tip.showPopover)tip.showPopover()}catch(ex){}tip.textContent=s;tip.style.left="0px";tip.style.top="0px";var tw=tip.offsetWidth||120,th=tip.offsetHeight||26;tip.style.left=Math.max(8,Math.min(Math.round(r.left+r.width/2-tw/2),innerWidth-tw-8))+"px";var top=Math.round(r.bottom+6);tip.style.top=(top+th+8>innerHeight&&r.top-th-6>=6?Math.round(r.top-th-6):Math.max(8,Math.min(top,innerHeight-th-8)))+"px";tip.classList.add("on")},240)},true);document.addEventListener("pointerout",function(e){if(cur&&(!e.relatedTarget||!cur.contains(e.relatedTarget)))hide()},true);["pointerdown","click","keydown","scroll","wheel","blur"].forEach(function(ev){window.addEventListener(ev,hide,true)})})();
function del(id){tsConfirm("删除这条结果？",function(){fetch(base+"api/item/"+id,{method:"DELETE"}).then(load)})}
function sorted(){var l=data.items.filter(function(x){return x.kind===kind});l.sort(function(a,b){return newestFirst?b.at-a.at:a.at-b.at});return l}
function render(){
  document.querySelectorAll(".tab").forEach(function(t){t.classList.toggle("on",t.dataset.k===kind)});
  $("#c-tihu").textContent=data.counts.tihu||0;$("#c-fp").textContent=data.counts.fp||0;
  $("#order").title=newestFirst?"最新在前（点击改为最早在前）":"最早在前（点击改为最新在前）";
  $("#order").style.transform=newestFirst?"scaleY(-1)":"";
  var main=$("#main");main.textContent="";var list=sorted();
  if(!list.length){main.appendChild(el("div","empty",kind==="tihu"?"还没有醍醐结果。复制醍醐提示词发给 AI，结果会出现在这里。":"还没有指纹结果。复制指纹提示词发给 AI，结果会出现在这里。"));return}
  if(kind==="tihu"){var g=el("div","grid");list.forEach(function(x){var c=el("div","card");var f=el("iframe");f.setAttribute("sandbox","allow-scripts");f.loading="lazy";f.src=base+"r/"+x.id;c.appendChild(f);var m=el("div","meta");var n=el("span","model",x.model);n.title=x.model;m.appendChild(n);m.appendChild(el("span","time",fmt(x.at)));m.appendChild(el("span","sp"));m.appendChild(ib("open","新窗口打开",function(){window.open(base+"r/"+x.id,"_blank","noopener")}));m.appendChild(ib("del","删除",function(){del(x.id)}));c.appendChild(m);g.appendChild(c)});main.appendChild(g);return}
  var L=el("div","list");list.forEach(function(x){
    var r=el("div","row"),m=el("div","meta"),a=x.analysis||{status:"pending"};
    var got=[].concat(x.numbers==null?[]:x.numbers).filter(function(n){return n!=null}).length;
    var tot=[].concat(x.numbers==null?[]:x.numbers).length||3;
    if(a.status==="waiting"){m.appendChild(el("span","badge","已收 "+got+" / "+tot+" 题"));m.appendChild(el("span","det","等待其余题目"))}
    else if(a.status==="pending"){var sp=el("span","spin");m.appendChild(sp);m.appendChild(el("span","det","分析中…"))}
    else if(a.status==="error"){m.appendChild(el("span","badge warn","分析失败"));var er=el("span","who",a.error||"");er.title=a.error||"";m.appendChild(er)}
    else if(a.prediction){var dn=el("span","det",a.prediction);dn.title=a.family?a.family:"";m.appendChild(dn);if(a.probability!=null)m.appendChild(el("span","pct",(a.probability*100).toFixed(1)+"%"));if(a.decision!=="scored")m.appendChild(el("span","badge warn",a.decision==="partial"?(tot<3?"单题排名 · 无置信度":"不完整"):a.decision))}
    else{m.appendChild(el("span","badge warn",a.decision==="not_model"?"不像模型":"无法判断"))}
    var w=el("span","who","上传："+x.model);w.title=x.model;m.appendChild(w);
    m.appendChild(el("span","time",fmt(x.at)));m.appendChild(el("span","sp"));
    m.appendChild(ib("copy","复制原始回复",function(b){copyText(x.preview||"",b)}));
    m.appendChild(ib("expand","展开 / 收起",function(){r.classList.toggle("open")}));
    m.appendChild(ib("del","删除",function(){del(x.id)}));
    r.appendChild(m);
    var sub=el("div","sub"),nums=[].concat(x.numbers==null?[]:x.numbers),exp=[].concat(x.expected==null?[]:x.expected),dg=a.diag||[];
    nums.forEach(function(n,i){if(n==null){sub.appendChild(el("span","","第"+(i+1)+"题 未上传"));return}var ok=dg[i]?dg[i].accepted:true;var who=x.models&&x.models[i]&&x.models.filter(function(v){return v}).length>1&&new Set(x.models.filter(function(v){return v})).size>1?" · "+x.models[i]:"";sub.appendChild(el("span",ok?"":"bad","第"+(i+1)+"题 "+(dg[i]?dg[i].parsed:n)+(exp[i]?" / "+exp[i]:"")+(ok?"":" 无效")+who))});
    if(!x.group&&nums.length<3)sub.appendChild(el("span","bad","只收到 "+nums.length+" / 3 题"));
    if(a.family)sub.appendChild(el("span","","系列 "+a.family));
    r.appendChild(sub);
    var mo=el("div","more");
    (a.top||[]).forEach(function(c){var row=el("div","cand");row.appendChild(el("span","",c.model+(c.family?" · "+c.family:"")));var b=el("div","bar"),bi=el("i");bi.style.width=((c.probability||0)*100).toFixed(1)+"%";b.appendChild(bi);row.appendChild(b);row.appendChild(el("span","p",c.probability!=null?(c.probability*100).toFixed(1)+"%":"—"));mo.appendChild(row)});
    if(a.reason)mo.appendChild(el("div","note",a.reason));
    mo.appendChild(el("pre","nums",x.preview||""));
    r.appendChild(mo);L.appendChild(r)});main.appendChild(L)}
function load(){return fetch(base+"api/results",{cache:"no-store"}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){$("#live").classList.remove("off");$("#live-t").textContent="自动刷新";var s=JSON.stringify(d.items.map(function(x){return x.id+(x.analysis?":"+x.analysis.status:"")+":"+(x.numbers||[]).join(",")}));if(s===sig&&JSON.stringify(d.counts)===JSON.stringify(data.counts))return;sig=s;data=d;render()}).catch(function(){$("#live").classList.add("off");$("#live-t").textContent="连接中断"})}
document.querySelectorAll(".tab").forEach(function(t){t.onclick=function(){kind=t.dataset.k;history.replaceState(null,"","#"+kind);render()}});
$("#order").onclick=function(){newestFirst=!newestFirst;localStorage.setItem("ts.newestFirst",newestFirst?"1":"0");render()};
render();load();setInterval(function(){if(!document.hidden)load()},3000);
})();
</script></body></html>`;
}

export { ocCreateTestStation, ocRegisterTestStation, ocCreateFpAnalyzer, tsSplitAnswers };

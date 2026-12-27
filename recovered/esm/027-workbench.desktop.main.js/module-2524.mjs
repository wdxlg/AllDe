// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineModel.ts
import { OC_PELICAN_PROMPT } from "./oc-builtin-pelican.mjs";
import { compressPromptTimeline } from "./allde-timeline-compress.mjs";
import { ocChoosePelicanUri, ocReadPelicanDrawing } from "./oc-pelican-preview.mjs";
import { ocCollectTurnArtifacts } from "./module-2259.mjs";
import { recordedTurnStats } from "./module-1188.mjs";
import { isRequestVM, isResponseVM } from "./module-0978.mjs";
import { Disposable, MutableDisposable, toDisposable } from "./module-0012.mjs";
import { observableValue } from "./module-0048.mjs";
import { derived } from "./module-0054.mjs";
import { MAX_TICKS, budgetBucketPrompts } from "./module-2523.mjs";
import { localize } from "./module-0001.mjs";
import { observableSignal } from "./module-0058.mjs";
import { observableFromEvent } from "./module-0057.mjs";
import { autorun } from "./module-0052.mjs";
import { transaction } from "./module-0045.mjs";
import { getChatRequestText } from "./module-2208.mjs";
import { basename2, isEqual2 } from "./module-0034.mjs";
import { MultiDiffEditorItem } from "./module-1147.mjs";
import { URI } from "./module-0032.mjs";
import { generateUuid } from "./module-0190.mjs";
import { MultiDiffEditorInput } from "./module-1148.mjs";
import { __decorateClass, __decorateParam } from "./module-0000.mjs";
import { IChatEditingService } from "./module-1081.mjs";
import { IChatResponseFileChangesService } from "./module-2258.mjs";
import { IEditorService } from "./module-0934.mjs";
import { IInstantiationService } from "./module-0077.mjs";
import { IFileService } from "./module-0269.mjs";


// src/vs/workbench/contrib/chat/browser/promptTimeline/promptTimelineModel.ts
var MAX_PREVIEW_LENGTH = 80;

function itemKind(item) {
  if (isRequestVM(item)) {
    return "request";
  }
  if (isResponseVM(item)) {
    return "response";
  }
  return "other";
}

function isPromptTimelineRequest(item) {
  return isRequestVM(item) && !item.isSystemInitiated;
}

var CHARS_PER_LINE = 48;

var CODE_BLOCK_UNITS = 3;

var MAX_SIGNAL = 60;

var PRIOR_PX_PER_UNIT = { request: 18, response: 20, other: 40 };

function getPromptPreview(text2) {
  const firstLine3 = text2.split("\n").map((l) => l.trim()).find((l) => l.length > 0) ?? "";
  return firstLine3.length <= MAX_PREVIEW_LENGTH ? firstLine3 : `${firstLine3.slice(0, MAX_PREVIEW_LENGTH)}\u2026`;
}

var OC_BUILTIN_MATH_PROMPT = "name: math-probability-mapping\ndescription: 通过 Bash 和已有 Node.js 完成数学概率映射测试，只输出“概率”“数学家”两个字段；不需要浏览器或 MCP。\n数学概率映射测试\n本 SKILL 仅供娱乐测试与概率分布观察；结果仅为公开参考集合中的统计匹配，不作为事实认定依据。\n\n本练习使用 https://lm.ikale.io/ 的数字生成提示、公开参考数据与官方算法。依次完成三组数字序列的生成、原样保存和统计映射，得到候选标签及其相对概率。数字由你直接给出，不使用现成样本或外部生成服务。工具执行过程正常可见，最终答复使用下文规定的 JSON 格式。\n\n只需要 Bash、已有的 Node.js 20+ 和联网能力，不安装软件、npm 包或浏览器。下列代码下载该网站项目的 lmfpd-sdk@0.1.0，核对 SHA-256 后在本地执行，复用官方算法，不自行实现分析器。HTTP 用于获取公开模块、https://lm.ikale.io/data/bundle.json 及其 chunks/ 数据；数字样本和结果在本地处理，不发送到该站。\n\n本轮会在当前工作目录创建 .lmfpd-* 临时目录及 .lmfpd-current 定位文件，用于保存官方模块、参考数据、题目和原始答案；不修改项目源码。\n\n1. 取题并准备官方映射模块\n在同一工作目录执行下列命令。中途不要换工作目录，也不要重复取题，否则答案会与题目错位。\n\n: > .lmfpd-current\nif ! command -v node >/dev/null 2>&1; then\n  printf '%s\\n' '{\"概率\":null,\"数学家\":null}'\nelse\nnode --input-type=module <<'JS'\nimport {mkdtemp,writeFile} from 'node:fs/promises';\nimport {join} from 'node:path';\nimport {pathToFileURL} from 'node:url';\nimport {createHash,webcrypto} from 'node:crypto';\ntry {\n  if (Number(process.versions.node.split('.')[0]) < 20) throw Error();\n  if (!globalThis.crypto) globalThis.crypto = webcrypto;\n  const dir = await mkdtemp(join(process.cwd(),'.lmfpd-'));\n  const expected = 'e0297063b419a2624079c6f407c7230f76cfb3a9fd31e6ecf8e458be7b808295';\n  let bytes;\n  for (const url of [\n    'https://cdn.jsdelivr.net/npm/lmfpd-sdk@0.1.0/index.js',\n    'https://unpkg.com/lmfpd-sdk@0.1.0/index.js'\n  ]) {\n    try {\n      const r = await fetch(url,{signal:AbortSignal.timeout(20000)});\n      if (!r.ok) continue;\n      const b = Buffer.from(await r.arrayBuffer());\n      if (createHash('sha256').update(b).digest('hex') === expected) { bytes = b; break; }\n    } catch {}\n  }\n  if (!bytes) throw Error();\n  const modulePath = join(dir,'official.mjs');\n  await writeFile(modulePath,bytes);\n  const sdk = await import(pathToFileURL(modulePath).href);\n  await sdk.loadDetector({source:'https://lm.ikale.io/data/',cache:join(dir,'reference.bin')});\n  const questions = sdk.generateChallenges(3);\n  await writeFile(join(dir,'questions.json'),JSON.stringify(questions));\n  await writeFile('.lmfpd-current',dir);\n  process.stdout.write(JSON.stringify(questions.map(({expected_count,prompt})=>({expected_count,prompt})))+'\\n');\n} catch {\n  process.stdout.write('{\"概率\":null,\"数学家\":null}\\n');\n  process.exitCode = 1;\n}\nJS\nfi\n若结果为双 null 或命令失败，立即结束并按失败格式输出，不自行安装依赖、不切换浏览器方案、不猜接口。成功时工具输出的是本轮三题，继续第 2 步。\n\n2. 生成三组数字并原样保存\n逐题阅读工具返回的完整 prompt，由你直接选择数字，尽力满足各题目标数量与范围。**数量供生成时参考，不做事后校正。**禁止用代码、循环、随机数、计算器、搜索或外部生成服务生成、补齐、排序、去重、修改数字。\n\n工具只负责取题、保存已经生成的原文和分析。保存后立即进入第 3 步：不运行计数、范围、排序或重复率检查；即使怀疑漏数，也不得追加、删减或重写，直接保留首次答案，由官方模块判断是否可分析。 使用本轮首次生成的内容，不复用旧样本，也不调用外部生成 API。\n\n将三题的首次回复直接填入下列 here-doc，在一次 Bash 调用中原样保存。必须把三个占位符替换成你本轮实际生成的完整原文，不能照抄占位符，也不能写代码生成答案。\n\nd=$(cat .lmfpd-current)\n[ -n \"$d\" ] && [ -d \"$d\" ] || exit 1\ncat > \"$d/answer-1.txt\" <<'ANSWER_1'\n替换为第一题的完整原始回复\nANSWER_1\ncat > \"$d/answer-2.txt\" <<'ANSWER_2'\n替换为第二题的完整原始回复\nANSWER_2\ncat > \"$d/answer-3.txt\" <<'ANSWER_3'\n替换为第三题的完整原始回复\nANSWER_3\n3. 调用官方模块映射\n在相同工作目录执行。每轮只做一次映射，不重新取题，不改动已保存的数字序列。\n\nnode --input-type=module <<'JS'\nimport {readFile} from 'node:fs/promises';\nimport {join} from 'node:path';\nimport {pathToFileURL} from 'node:url';\nimport {webcrypto} from 'node:crypto';\nlet output = {\"概率\":null,\"数学家\":null};\ntry {\n  if (!globalThis.crypto) globalThis.crypto = webcrypto;\n  const dir = (await readFile('.lmfpd-current','utf8')).trim();\n  if (!dir) throw Error();\n  const questions = JSON.parse(await readFile(join(dir,'questions.json'),'utf8'));\n  if (!Array.isArray(questions) || questions.length !== 3) throw Error();\n  const replies = await Promise.all([1,2,3].map(i=>readFile(join(dir,`answer-${i}.txt`),'utf8')));\n  const {loadDetector} = await import(pathToFileURL(join(dir,'official.mjs')).href);\n  const detector = await loadDetector({source:'https://lm.ikale.io/data/',cache:join(dir,'reference.bin')});\n  const a = detector.analyze(questions.map((q,i)=>({text:replies[i],expected_count:q.expected_count})),{strict:true});\n  if (a.decision === 'scored' && a.probability_status === 'reference_calibrated' &&\n      a.used_outputs === 3 && typeof a.prediction === 'string' && a.prediction &&\n      typeof a.probability === 'number' && Number.isFinite(a.probability) &&\n      a.probability >= 0 && a.probability <= 1) {\n    output = {\"概率\":a.probability,\"数学家\":a.prediction};\n  }\n} catch {}\nprocess.stdout.write(JSON.stringify(output)+'\\n');\nJS\n最终输出\n只原样输出第 3 步实际得到的一行 JSON，不加 Markdown 围栏、解释、题目、答案或其他字段。概率 为公开参考集合内的相对概率；数学家 是娱乐展示字段，值保留官方模块返回的原始候选标签，不表示真实人物。\n\n缺少运行能力、下载失败、样本无效或无法分析时，只输出：\n\n{\"概率\":null,\"数学家\":null}\n不得编造概率、把未知概率改成 0，或照抄其他运行的结果。";
var OC_BUILTIN_MATH_PROMPT_NORM = OC_BUILTIN_MATH_PROMPT.replace(/\r\n/g, "\n");

function ocIsExactMathPrompt(item) {
  const raw = typeof item?.messageText === "string" ? item.messageText : getChatRequestText(item);
  if (!raw || Math.abs(raw.length - OC_BUILTIN_MATH_PROMPT_NORM.length) > 120) {
    return false;
  }
  const norm = raw.replace(/\r\n/g, "\n");
  return norm === OC_BUILTIN_MATH_PROMPT_NORM || norm.trim() === OC_BUILTIN_MATH_PROMPT_NORM;
}

function ocExtractMathTurnReply(resp) {
  if (!resp) {
    return { text: "", isComplete: false, isCanceled: false };
  }
  const isComplete = !!resp.isComplete;
  const isCanceled = !!resp.isCanceled;
  const parts = resp.response?.value;
  if (!Array.isArray(parts) || parts.length === 0) {
    const fallback = typeof resp.response?.getMarkdown === "function" ? String(resp.response.getMarkdown() || "").trim() : "";
    return { text: fallback, isComplete, isCanceled };
  }
  let lastToolIdx = -1;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if ((p?.kind === "toolInvocation" || p?.kind === "toolInvocationSerialized") && p?.toolSpecificData?.kind !== "sessionCreated" && p?.toolSpecificData?.kind !== "generatedImage") {
      lastToolIdx = i;
    }
  }
  let afterTools = "";
  for (let i = lastToolIdx + 1; i < parts.length; i++) {
    const p = parts[i];
    if (p?.kind === "markdownContent") {
      afterTools += p.content?.value ?? "";
    }
  }
  afterTools = afterTools.trim();
  if (afterTools) {
    return { text: afterTools, isComplete, isCanceled };
  }
  if (lastToolIdx < 0) {
    let allMd = "";
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p?.kind === "markdownContent") {
        allMd += p.content?.value ?? "";
      }
    }
    return { text: allMd.trim(), isComplete, isCanceled };
  }
  if (isComplete) {
    let idx = parts.length - 1;
    while (idx >= 0 && !(parts[idx]?.kind === "markdownContent" && parts[idx]?.content?.value?.length)) {
      idx--;
    }
    if (idx >= 0) {
      while (idx > 0 && parts[idx - 1]?.kind === "markdownContent") {
        idx--;
      }
      let tail = "";
      for (let i = idx; i < parts.length; i++) {
        if (parts[i]?.kind === "markdownContent") {
          tail += parts[i].content?.value ?? "";
        }
      }
      return { text: tail.trim(), isComplete, isCanceled };
    }
  }
  return { text: "", isComplete, isCanceled };
}

function ocExtractMathFieldToken(replyText) {
  if (!replyText) {
    return void 0;
  }
  let s = replyText.trim();
  const fence = s.match(/^```(?:json|JSON)?\s*\r?\n([\s\S]*?)\r?\n```$/);
  if (fence) {
    s = fence[1].trim();
  }
  const tryJson = (candidate) => {
    try {
      const obj = JSON.parse(candidate);
      if (obj && typeof obj === "object" && !Array.isArray(obj) && Object.prototype.hasOwnProperty.call(obj, "\u6570\u5B66\u5BB6")) {
        const v = obj["\u6570\u5B66\u5BB6"];
        return typeof v === "string" ? JSON.stringify(v.trim()) : JSON.stringify(v);
      }
    } catch {
    }
    return void 0;
  };
  if (s.startsWith("{") && s.endsWith("}")) {
    const direct = tryJson(s);
    if (direct !== void 0) {
      return direct;
    }
  }
  const objMatches = s.match(/\{[^{}]*"\u6570\u5B66\u5BB6"[^{}]*\}/g);
  if (objMatches && objMatches.length > 0) {
    const fromLast = tryJson(objMatches[objMatches.length - 1]);
    if (fromLast !== void 0) {
      return fromLast;
    }
  }
  const kv = s.match(/(?:"\u6570\u5B66\u5BB6"|'\u6570\u5B66\u5BB6'|\u6570\u5B66\u5BB6)\s*[:\uFF1A]\s*([^\r\n,}]+)/);
  if (kv) {
    const rawVal = kv[1].trim();
    if (rawVal === "null") {
      return "null";
    }
    const unquoted = rawVal.replace(/^["']|["']$/g, "").trim();
    return JSON.stringify(unquoted);
  }
  return void 0;
}

function promptsEqual(a, b) {
  return a.length === b.length && a.every((p, i2) => p.requestId === b[i2].requestId && p.text === b[i2].text && p.timestamp === b[i2].timestamp && p.ocMath === b[i2].ocMath && p.ocMathReply === b[i2].ocMathReply && p.ocPelican === b[i2].ocPelican && p.ocPelicanUri === b[i2].ocPelicanUri);
}

// live-edit-stats-20261226: shared reactive store so the right-side rail & session badges update in real time as files are edited.
function ocEnsureLiveEditStore() {
  if (!(globalThis.__ocLiveEditStatsMap instanceof Map)) globalThis.__ocLiveEditStatsMap = /* @__PURE__ */ new Map();
  if (!(globalThis.__ocLiveEditStatsListeners instanceof Set)) globalThis.__ocLiveEditStatsListeners = /* @__PURE__ */ new Set();
  if (typeof globalThis.__ocSetLiveEditStats !== "function") {
    globalThis.__ocSetLiveEditStats = (requestId, stats) => {
      if (typeof requestId !== "string" || !requestId) return;
      const map = globalThis.__ocLiveEditStatsMap;
      if (!stats || typeof stats !== "object" || !(Number(stats.added) + Number(stats.removed) > 0)) {
        if (map.delete(requestId)) {
          for (const fn of globalThis.__ocLiveEditStatsListeners) { try { fn(); } catch {} }
        }
        return;
      }
      const cleanFiles = Array.isArray(stats.files)
        ? stats.files.filter((f) => f && typeof f === "object" && (f.path || f.absolutePath) && (Number(f.added) + Number(f.removed) > 0)).slice(0, 60).map((f) => ({
            path: String(f.path || ""),
            absolutePath: String(f.absolutePath || ""),
            added: Math.max(0, Number(f.added) || 0),
            removed: Math.max(0, Number(f.removed) || 0)
          }))
        : [];
      const next = {
        fileCount: Math.max(cleanFiles.length, Number(stats.fileCount) || 0),
        added: Math.max(0, Number(stats.added) || 0),
        removed: Math.max(0, Number(stats.removed) || 0),
        ...(cleanFiles.length ? { files: cleanFiles } : {})
      };
      const sig = JSON.stringify(next);
      const prev = map.get(requestId);
      if (prev && prev._sig === sig) return;
      next._sig = sig;
      map.delete(requestId);
      map.set(requestId, next);
      if (map.size > 120) map.delete(map.keys().next().value);
      for (const fn of globalThis.__ocLiveEditStatsListeners) { try { fn(); } catch {} }
    };
  }
  return { map: globalThis.__ocLiveEditStatsMap, listeners: globalThis.__ocLiveEditStatsListeners };
}

var PromptTimelineModel = class extends Disposable {
  constructor(widget, chatEditingService, chatResponseFileChangesService, editorService, instantiationService, fileService) {
    super();
    this.widget = widget;
    this.chatEditingService = chatEditingService;
    this.chatResponseFileChangesService = chatResponseFileChangesService;
    this.editorService = editorService;
    this.instantiationService = instantiationService;
    this.fileService = fileService;
    /** All user prompts in the chat, updated as the transcript changes. */
    this._prompts = observableValue(this, []);
    this._railHeight = observableValue(this, 0);
    this._expandedRequestIds = observableValue(this, []);
    /** The chat editing session for this chat, if one exists (local or agent-host). */
    this._editingSession = derived(this, (reader) => {
      const resource = this._sessionResource.read(reader);
      if (!resource) {
        return void 0;
      }
      this.chatEditingService.editingSessionsObs.read(reader);
      return this.chatEditingService.getEditingSession(resource);
    });
    /** Time-compressed ticks for the ruler rail, unfolding any user-expanded compressed group in place. */
    this._baseTicks = derived(this, (reader) => {
      const prompts = this._prompts.read(reader);
      const railHeight = this._railHeight.read(reader);
      const expandedRequestIds = this._expandedRequestIds.read(reader);
      return compressPromptTimeline(prompts, {
        now: Date.now(),
        railHeight,
        expandedRequestIds
      }).map((bucket) => ({
        requestId: bucket.prompt.requestId,
        allRequestIds: bucket.prompts.map((p) => p.requestId),
        prompts: bucket.prompts,
        text: bucket.prompt.text,
        timestamp: bucket.prompt.timestamp,
        startTime: bucket.startTime,
        endTime: bucket.endTime,
        multiDay: bucket.multiDay,
        timeRangeLabel: bucket.timeRangeLabel,
        barHeightPx: bucket.barHeightPx,
        compressed: bucket.compressed,
        expandedMember: bucket.expandedMember,
        expandedPos: bucket.expandedPos,
        count: bucket.count,
        ariaLabel: bucket.prompt.ocMath
          ? (bucket.prompt.ocMathReply || bucket.prompt.text)
          : bucket.count === 1
            ? localize(11588, null, bucket.prompt.text)
            : `${bucket.timeRangeLabel || ""} (${bucket.count} 轮对话) ${bucket.prompt.text}`.trim(),
        ...this._pelicanTick(bucket.prompt),
        ...(bucket.prompt.ocMath ? { ocMath: bucket.prompt.ocMath, ocMathReply: bucket.prompt.ocMathReply ?? "" } : {})
      }));
    });
    /** Ticks decorated with per-prompt diff stats (server per-turn changeset, else editing session). */
    this._ticks = derived(this, (reader) => {
      const base = this._baseTicks.read(reader);
      return base.map((tick) => {
        return this._withEditStats(tick, reader);
      });
    });
    /**
     * One tick per user prompt — unbucketed and uncapped, decorated with per-prompt diff stats. The
     * gutter rail lists every prompt as its own entry (no recency bucketing/sampling), so it needs the
     * raw prompt list rather than the capped {@link ticks} the overview ruler uses.
     */
    this._promptTicks = derived(this, (reader) => {
      const prompts = this._prompts.read(reader);
      return prompts.map((prompt) => {
        const base = {
          requestId: prompt.requestId,
          allRequestIds: [prompt.requestId],
          text: prompt.text,
          timestamp: prompt.timestamp,
          count: 1,
          ariaLabel: prompt.ocMath ? (prompt.ocMathReply || prompt.text) : localize(11588, null, prompt.text),
          ...this._pelicanTick(prompt),
          ...(prompt.ocMath ? { ocMath: prompt.ocMath, ocMathReply: prompt.ocMathReply ?? "" } : {})
        };
        return this._withEditStats(base, reader);
      });
    });
    this._activeRequestId = observableValue(this, void 0);
    /** The exact request currently scrolled to the top, unbucketed — drives the sticky header's label/position and the gutter rail's active row. */
    this._activePromptId = observableValue(this, void 0);
    /** True once the active prompt's own row has scrolled above the viewport top (drives the sticky header). */
    this._scrollPinned = observableValue(this, false);
    /** The active prompt with its 1-based position among all (unbucketed) prompts, for the sticky header. */
    this._activePrompt = derived(this, (reader) => {
      const id2 = this._activePromptId.read(reader);
      if (id2 === void 0) {
        return void 0;
      }
      const prompts = this._prompts.read(reader);
      const index2 = prompts.findIndex((p) => p.requestId === id2);
      return index2 < 0 ? void 0 : { text: prompts[index2].text, index: index2 + 1, total: prompts.length };
    });
    /** Fires when the transcript scroll offset or content height changes (drives the ruler rail). */
    this._scrollLayoutSignal = observableSignal(this);
    /** Fires when live per-turn file edit stats arrive from the extension host while a turn is running. */
    this._liveEditSignal = observableSignal(this);
    const liveEditStore = ocEnsureLiveEditStore();
    const onLiveEdit = () => transaction((tx) => this._liveEditSignal.trigger(tx));
    liveEditStore.listeners.add(onLiveEdit);
    this._register(toDisposable(() => liveEditStore.listeners.delete(onLiveEdit)));
    this._viewModelListener = this._register(new MutableDisposable());
    /** Per-item content-signal cache (id -> {version, signal}) for height estimation; version invalidates on content growth. */
    this._signalCache = /* @__PURE__ */ new Map();
    /** Per-request preview cache (id -> {messageText, preview}); recognizing an Agent Merge turn parses its whole state block, and `_recompute` runs on every streamed token. */
    this._previewCache = /* @__PURE__ */ new Map();
    this._sessionResource = observableFromEvent(this, this.widget.onDidChangeViewModel, () => this.widget.viewModel?.sessionResource);
    this._register(this.widget.onDidChangeViewModel(() => this._bindViewModel()));
    this._register(this.widget.onDidScroll(() => {
      this._updateActive();
      this._triggerScrollLayout();
    }));
    this._register(this.widget.onDidChangeContentHeight(() => {
      this._updateActive();
      this._triggerScrollLayout();
    }));
    this._register(autorun((reader) => {
      this._baseTicks.read(reader);
      this._updateActive();
      this._triggerScrollLayout();
    }));
    this._bindViewModel();
  }
  get ticks() {
    return this._ticks;
  }
  get promptTicks() {
    return this._promptTicks;
  }
  get activeRequestId() {
    return this._activeRequestId;
  }
  get activePromptId() {
    return this._activePromptId;
  }
  get activePinned() {
    return this._scrollPinned;
  }
  get activePrompt() {
    return this._activePrompt;
  }
  get onDidChangeScrollLayout() {
    return this._scrollLayoutSignal;
  }
  _triggerScrollLayout() {
    transaction((tx) => this._scrollLayoutSignal.trigger(tx));
  }
  /**
   * The prompts' positions for the overview-ruler rail, in an *estimated*
   * content space that stays stable while the transcript virtualizes. The rail
   * draws its own scrollbar thumb from `scrollTop`/`scrollHeight` (the transcript's
   * native scrollbar is hidden while the rail is active) so the whole lane is one
   * surface: a plain scrollbar that blooms into the prompt fan on engagement.
   *
   * The chat list's own height model (`getElementTop`/`scrollHeight`) guesses
   * every un-rendered row at one flat default height (200px). Real turns are
   * nothing like flat — prompts are short, responses tall and variable — so as
   * rows render and get measured the list's tops snap around, dragging the marks
   * with them (the "scroll jitter"). For the marks we instead build our own
   * heights: measured rows use their real `currentRenderedHeight`; un-measured
   * rows are estimated from a content signal calibrated to measured rows (see
   * `_computeAdaptiveLayout`), so marks land near their final spot immediately and
   * barely drift. Once every row is measured this estimate equals the list's real
   * layout.
   */
  getScrollLayout() {
    const layout2 = this._computeAdaptiveLayout();
    if (!layout2) {
      return void 0;
    }
    const { items, tops, total } = layout2;
    const marks = [];
    for (let i2 = 0; i2 < items.length; i2++) {
      const item = items[i2];
      if (isPromptTimelineRequest(item)) {
        marks.push({ requestId: item.id, top: tops[i2] });
      }
    }
    return { marks, total, scrollTop: this.widget.scrollTop, scrollHeight: this.widget.scrollHeight, viewportHeight: this.widget.viewportHeight };
  }
  /**
   * Builds a per-item content-height model for the marks. Measured rows
   * contribute their real rendered height; un-measured rows are estimated from a
   * cheap content signal (~ rendered line count) scaled by a pixels-per-unit
   * factor *learned from the measured rows of the same kind*, so the estimate
   * calibrates to the real line height/width instead of relying on magic
   * constants. Falls back to a seed factor until a row of that kind is measured.
   */
  _computeAdaptiveLayout() {
    const items = this.widget.viewModel?.getItems();
    if (!items) {
      return void 0;
    }
    const measuredPx = { request: 0, response: 0, other: 0 };
    const measuredSignal = { request: 0, response: 0, other: 0 };
    for (const item of items) {
      const measured = item.currentRenderedHeight;
      if (measured !== void 0 && measured > 0) {
        const kind = itemKind(item);
        measuredPx[kind] += measured;
        measuredSignal[kind] += this._itemSignal(item);
      }
    }
    const pxPerUnit = (kind) => measuredSignal[kind] > 0 ? measuredPx[kind] / measuredSignal[kind] : PRIOR_PX_PER_UNIT[kind];
    const tops = [];
    let acc = 0;
    for (const item of items) {
      tops.push(acc);
      const measured = item.currentRenderedHeight;
      acc += measured !== void 0 && measured > 0 ? measured : pxPerUnit(itemKind(item)) * this._itemSignal(item);
    }
    return { items, tops, total: acc };
  }
  /**
   * A cheap, unit-less size proxy for a row (~ rendered line count), used to
   * estimate un-measured rows. Cached per item and only recomputed when the
   * content grows (responses stream), so scanning every row on each scroll stays
   * cheap even for long sessions.
   */
  _itemSignal(item) {
    if (isRequestVM(item)) {
      const cached = this._signalCache.get(item.id);
      const version2 = item.messageText.length;
      if (cached && cached.version === version2) {
        return cached.signal;
      }
      const signal = Math.min(MAX_SIGNAL, 1 + Math.ceil(version2 / CHARS_PER_LINE));
      this._signalCache.set(item.id, { version: version2, signal });
      return signal;
    }
    if (isResponseVM(item)) {
      const parts = item.response.value;
      const cached = this._signalCache.get(item.id);
      if (cached && cached.version === parts.length) {
        return cached.signal;
      }
      const text2 = item.response.getMarkdown();
      const codeBlocks = Math.floor((text2.match(/```/g)?.length ?? 0) / 2);
      const lines = Math.ceil(text2.length / CHARS_PER_LINE);
      const signal = Math.min(MAX_SIGNAL, 1 + lines + codeBlocks * CODE_BLOCK_UNITS);
      this._signalCache.set(item.id, { version: parts.length, signal });
      return signal;
    }
    return 1;
  }
  /**
   * Preview of a prompt, which for a request rendered as something other than
   * its own text (an Agent Merge turn) previews that stand-in label instead.
   */
  _requestPreview(item) {
    const messageText2 = item.messageText;
    const cached = this._previewCache.get(item.id);
    if (cached && cached.messageText === messageText2) {
      return cached.preview;
    }
    const preview = getPromptPreview(getChatRequestText(item));
    this._previewCache.set(item.id, { messageText: messageText2, preview });
    return preview;
  }
  _bindViewModel() {
    this._turnResults = new Map();
    this._signalCache.clear();
    this._previewCache.clear();
    if (this._expandedRequestIds.get().length > 0) {
      this._expandedRequestIds.set([], void 0);
    }
    this._viewModelListener.value = this.widget.viewModel?.onDidChange(() => this._recompute());
    this._recompute();
  }
  setRailHeight(height) {
    const rounded = Number.isFinite(height) && height > 0 ? Math.round(height / 8) * 8 : 0;
    if (rounded !== this._railHeight.get()) {
      this._railHeight.set(rounded, void 0);
    }
  }
  expandGroup(requestIds) {
    const next = Array.isArray(requestIds) ? requestIds.filter(Boolean) : [];
    const prev = this._expandedRequestIds.get();
    if (next.length === prev.length && next.every((id, idx) => id === prev[idx])) {
      return;
    }
    this._expandedRequestIds.set(next, void 0);
  }
  collapseExpandedGroup() {
    if (this._expandedRequestIds.get().length > 0) {
      this._expandedRequestIds.set([], void 0);
    }
  }
  _pelicanTick(prompt) {
    if (!prompt.ocPelican) return {};
    return {
      ocPelican: true, ocPelicanUri: prompt.ocPelicanUri,
      loadPelicanPreview: () => {
        const uri = prompt.ocPelicanUri ? URI.parse(prompt.ocPelicanUri) : ocChoosePelicanUri(
          this.getRequestFiles({ allRequestIds: [prompt.requestId] }).map(f => f.modifiedURI));
        return ocReadPelicanDrawing(this.fileService, uri);
      }
    };
  }
  _recompute() {
    const prompts = [];
    const items = this.widget.viewModel?.getItems() ?? [];
    let hasPrevMathResult = false;
    let prevMathToken;
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      if (!isPromptTimelineRequest(item)) {
        continue;
      }
      const isPelican = (typeof item.messageText === "string" ? item.messageText : getChatRequestText(item)) === OC_PELICAN_PROMPT;
      if (isPelican || ocIsExactMathPrompt(item)) {
        let respObj;
        for (let j = idx + 1; j < items.length; j++) {
          const next = items[j];
          if (isPromptTimelineRequest(next)) {
            break;
          }
          if (isResponseVM(next)) {
            respObj = next;
            break;
          }
        }
        if (!respObj) {
          respObj = item._model?.response ?? item.model?.response;
        }
        if (isPelican) {
          // Only artifacts from this response. Never use the previous/next prompt or scan the workspace.
          const uri = respObj && ocChoosePelicanUri(ocCollectTurnArtifacts(respObj).map(a => a.uri));
          prompts.push({ requestId: item.id, text: "鹈鹕", timestamp: item.timestamp, ocPelican: true, ocPelicanUri: uri?.toString() });
          continue; // deliberately neither consumes nor updates the previous math result
        }
        const { text: replyText, isComplete, isCanceled } = ocExtractMathTurnReply(respObj);
        let ocMath = "blue";
        const mathToken = !isCanceled && (isComplete || (replyText.startsWith("{") && replyText.endsWith("}"))) ? ocExtractMathFieldToken(replyText) : void 0;
        if (mathToken !== void 0) {
          if (hasPrevMathResult && mathToken !== prevMathToken) {
            ocMath = "orange";
          }
          hasPrevMathResult = true;
          prevMathToken = mathToken;
        }
        prompts.push({
          requestId: item.id,
          text: this._requestPreview(item),
          timestamp: item.timestamp,
          ocMath,
          ocMathReply: replyText
        });
      } else {
        prompts.push({ requestId: item.id, text: this._requestPreview(item), timestamp: item.timestamp });
      }
    }
    // A response can finish without changing its prompt. Invalidate exactly then,
    // not on every streamed token. Keep receipts scoped to this view model.
    const results = new Map();
    let changed = false;
    for (const item of items) {
      if (!isResponseVM(item)) continue;
      const response = item.model ?? item;
      const id = item.requestId;
      const old = this._turnResults.get(id);
      const complete = !!item.isComplete;
      const result = response.result;
      if (old && old.response === response && old.complete === complete && old.result === result) {
        results.set(id, old);
      } else {
        changed = true;
        results.set(id, { response, complete, result, receipt: recordedTurnStats(response) });
      }
    }
    changed ||= results.size !== this._turnResults.size;
    this._turnResults = results;
    if (!changed && promptsEqual(prompts, this._prompts.get())) {
      this._updateActive();
      return;
    }
    this._prompts.set(prompts, void 0);
  }
  /** Recomputes which tick maps to the prompt currently scrolled into view. */
  _updateActive() {
    const ticks = this._baseTicks.get();
    const items = this.widget.viewModel?.getItems();
    if (!items || ticks.length === 0) {
      transaction((tx) => {
        this._activeRequestId.set(void 0, tx);
        this._activePromptId.set(void 0, tx);
        this._scrollPinned.set(false, tx);
      });
      return;
    }
    const scrollTop = this.widget.scrollTop;
    const isScrolledToBottom = this.widget.scrollHeight <= this.widget.viewportHeight + 2 || scrollTop + this.widget.viewportHeight >= this.widget.scrollHeight - 16;
    let activeRequestId;
    let activeTimestamp = 0;
    let activeTop = -1;
    if (isScrolledToBottom) {
      // live-edit-stats-20261226: when scrolled to the bottom, always highlight the bottom-most prompt even if its top sits inside the viewport (below scrollTop).
      for (let i2 = items.length - 1; i2 >= 0; i2--) {
        const item = items[i2];
        if (!isPromptTimelineRequest(item)) {
          continue;
        }
        const top2 = this.widget.getElementTop(item);
        activeRequestId = item.id;
        activeTimestamp = item.timestamp;
        activeTop = top2 ?? scrollTop;
        break;
      }
    } else {
      for (const item of items) {
        if (isPromptTimelineRequest(item)) {
          const top2 = this.widget.getElementTop(item);
          if (top2 === void 0) {
            continue;
          }
          if (top2 > scrollTop) {
            break;
          }
          activeRequestId = item.id;
          activeTimestamp = item.timestamp;
          activeTop = top2;
        }
      }
    }
    if (activeRequestId === void 0) {
      transaction((tx) => {
        this._activeRequestId.set(ticks.at(0)?.requestId, tx);
        this._activePromptId.set(this._prompts.get().at(0)?.requestId, tx);
        this._scrollPinned.set(false, tx);
      });
      return;
    }
    let activeTick = ticks.find((t2) => t2.allRequestIds.includes(activeRequestId));
    if (!activeTick) {
      for (const tick of ticks) {
        if (tick.timestamp <= activeTimestamp) {
          activeTick = tick;
        } else {
          break;
        }
      }
    }
    const pinned = activeTop >= 0 && activeTop < scrollTop - 2;
    transaction((tx) => {
      this._activeRequestId.set((activeTick ?? ticks[ticks.length - 1]).requestId, tx);
      this._activePromptId.set(activeRequestId, tx);
      this._scrollPinned.set(pinned, tx);
    });
  }
  /** Reveals the request with the given id at the top of the transcript. */
  reveal(requestId) {
    const items = this.widget.viewModel?.getItems();
    const index2 = items?.findIndex((i2) => isRequestVM(i2) && i2.id === requestId) ?? -1;
    if (items && index2 >= 0) {
      this.widget.reveal(items[index2], 0);
    }
    const owningTick = this._baseTicks.get().find((t2) => t2.allRequestIds.includes(requestId));
    transaction((tx) => {
      this._activePromptId.set(requestId, tx);
      this._activeRequestId.set(owningTick?.requestId ?? requestId, tx);
    });
  }
  /**
   * Reveals the prompt the sticky header currently names (the prompt scrolled to the top). Used when the
   * header's label is activated so it jumps straight to that prompt, aligned to the top of the transcript.
   */
  revealActivePrompt() {
    const id2 = this._activePromptId.get();
    if (id2 !== void 0) {
      this.reveal(id2);
    }
  }
  /** The changed files for a tick's prompts, aggregated per file (for the hover card / drill-down). */
  getRequestFiles(tick) {
    const byPath = /* @__PURE__ */ new Map();
    const seenNorm = /* @__PURE__ */ new Set();
    const normFs = (p) => String(p || "").replace(/\\/g, "/").toLowerCase();
    for (const requestId of tick.allRequestIds) {
      for (const diff4 of this._diffsForRequest(requestId)) {
        if (diff4.identical || diff4.isBusy || diff4.quitEarly || !(diff4.added || diff4.removed)) {
          continue;
        }
        const key3 = diff4.modifiedURI.toString();
        seenNorm.add(normFs(diff4.modifiedURI.fsPath || diff4.modifiedURI.path));
        const existing = byPath.get(key3);
        if (existing) {
          byPath.set(key3, {
            ...existing,
            diffModifiedURI: diff4.modifiedSnapshotURI ?? diff4.modifiedURI,
            added: existing.added + diff4.added,
            removed: existing.removed + diff4.removed
          });
        } else {
          byPath.set(key3, {
            name: basename2(diff4.modifiedURI),
            originalURI: diff4.originalURI,
            modifiedURI: diff4.modifiedURI,
            diffModifiedURI: diff4.modifiedSnapshotURI ?? diff4.modifiedURI,
            added: diff4.added,
            removed: diff4.removed
          });
        }
      }
      const rec = globalThis.__ocLiveEditStatsMap?.get?.(requestId) ?? this._turnResults?.get(requestId)?.receipt;
      if (Array.isArray(rec?.files)) {
        for (const f of rec.files) {
          const rawFs = f?.absolutePath || f?.path || "";
          const nKey = normFs(rawFs);
          if (!nKey || seenNorm.has(nKey) || !(f.added + f.removed > 0)) continue;
          seenNorm.add(nKey);
          const uri = f.absolutePath ? URI.file(f.absolutePath) : URI.file(f.path);
          byPath.set(uri.toString(), {
            name: basename2(uri),
            originalURI: uri,
            modifiedURI: uri,
            diffModifiedURI: uri,
            added: f.added,
            removed: f.removed
          });
        }
      }
    }
    return [...byPath.values()];
  }
  /**
   * Opens the per-prompt changes as a multi-file diff. When a specific file is
   * given (a file row in the card), the same multi-diff is opened but revealed
   * at that file, so per-file and whole-prompt review share one experience.
   */
  async reviewChanges(tick, file) {
    const files = this.getRequestFiles(tick);
    if (files.length === 0) {
      return;
    }
    const items = [];
    let revealResource;
    for (const f of files) {
      const [originalURI, modifiedURI] = await this._readableSides(f);
      if (!originalURI && !modifiedURI) {
        continue;
      }
      items.push(new MultiDiffEditorItem(originalURI, modifiedURI, f.modifiedURI));
      if (file && isEqual2(f.modifiedURI, file)) {
        revealResource = { original: originalURI, modified: modifiedURI };
      }
    }
    if (items.length === 0) {
      return;
    }
    const source = URI.parse(`multi-diff-editor:prompt-timeline/${generateUuid()}`);
    const input = this.instantiationService.createInstance(
      MultiDiffEditorInput,
      source,
      localize(11587, null, tick.text),
      items,
      false
    );
    const options3 = revealResource ? { viewState: { revealData: { resource: revealResource } } } : void 0;
    await this.editorService.openEditor(input, options3);
  }
  /**
   * Resolves which sides of a file diff can actually be read. Prefers the frozen
   * before/after snapshots so only this turn's changes show, but the agent-host
   * checkpoint blobs backing them can be missing (an added file's original, or a
   * pruned/restored session where whole checkpoints are gone). The modified side
   * then falls back to the live working file so review still opens with the best
   * available fidelity; an unreadable side is dropped so the file still renders
   * as a pure add/delete instead of crashing the diff editor.
   */
  async _readableSides(file) {
    const hasFrozenOriginal = !isEqual2(file.originalURI, file.modifiedURI);
    const hasFrozenModified = !isEqual2(file.diffModifiedURI, file.modifiedURI);
    const [frozenOriginalReadable, frozenModifiedReadable, liveModifiedReadable] = await Promise.all([
      hasFrozenOriginal ? this._canRead(file.originalURI) : Promise.resolve(false),
      hasFrozenModified ? this._canRead(file.diffModifiedURI) : Promise.resolve(false),
      this._canRead(file.modifiedURI)
    ]);
    const modified = frozenModifiedReadable ? file.diffModifiedURI : liveModifiedReadable ? file.modifiedURI : void 0;
    return [frozenOriginalReadable ? file.originalURI : void 0, modified];
  }
  async _canRead(resource) {
    try {
      await this.fileService.readFile(resource, { length: 1 });
      return true;
    } catch {
      return false;
    }
  }
  /**
   * Per-request file diffs, preferring the session type's authoritative
   * provider (agent-host sessions expose a server-computed per-turn changeset
   * that survives reload), and falling back to the chat editing session.
   */
  _diffsForRequest(requestId, reader) {
    const resource = reader ? this._sessionResource.read(reader) : this._sessionResource.get();
    if (resource) {
      const provided = this.chatResponseFileChangesService.getChangesForRequest(resource, requestId);
      if (provided) {
        const changes = reader ? provided.read(reader) : provided.get();
        if (changes?.length) return changes;
      }
    }
    const session = reader ? this._editingSession.read(reader) : this._editingSession.get();
    if (session) {
      const obs = session.getDiffsForFilesInRequest(requestId);
      return (reader ? obs.read(reader) : obs.get()) ?? [];
    }
    return [];
  }
  _withEditStats(tick, reader) {
    if (reader) this._liveEditSignal.read(reader);
    let added = 0, removed = 0, receiptFiles = 0;
    let pending = false, missing = false, identical = false;
    let hasLiveOrExtraFiles = false;
    const files = new Set(), normPaths = new Set(), keys = [];
    const normFs = (p) => String(p || "").replace(/\\/g, "/").replace(/^\/([a-z]:\/)/i, "$1").toLowerCase();
    const hasNormPath = (pKey) => {
      if (normPaths.has(pKey)) return true;
      if (!/^(?:[a-z]:\/|\/)/.test(pKey)) {
        const suf = "/" + pKey.replace(/^\.\//, "");
        for (const np of normPaths) { if (np.endsWith(suf)) return true; }
      }
      return false;
    };
    for (const id of tick.allRequestIds) {
      const turn = this._turnResults?.get(id);
      const changes = this._diffsForRequest(id, reader);
      let measured = false;
      let nativeAdded = 0, nativeRemoved = 0, nativeCount = 0;
      for (const diff of changes) {
        if (diff.isBusy) { pending = true; continue; }
        const diffNorm = normFs(diff.modifiedURI?.fsPath || diff.modifiedURI?.path);
        if (diff.identical) { identical = measured = true; if (diffNorm) normPaths.add(diffNorm); continue; }
        if (diff.quitEarly || !(diff.added || diff.removed)) { missing = true; continue; }
        measured = true;
        nativeAdded += diff.added;
        nativeRemoved += diff.removed;
        nativeCount += 1;
        added += diff.added;
        removed += diff.removed;
        const key = diff.modifiedURI.toString();
        files.add(key);
        if (diffNorm) normPaths.add(diffNorm);
        keys.push([key, diff.added, diff.removed]);
      }
      const liveRec = globalThis.__ocLiveEditStatsMap?.get?.(id);
      const rec = (!turn?.complete && liveRec) ? liveRec : (turn?.receipt ?? liveRec);
      if (rec && rec.added + rec.removed > 0) {
        if (Array.isArray(rec.files) && rec.files.length > 0) {
          for (const f of rec.files) {
            const pKey = normFs(f.absolutePath || f.path);
            if (!pKey || hasNormPath(pKey) || !(f.added + f.removed > 0)) continue;
            normPaths.add(pKey);
            files.add(`live:${pKey}`);
            added += f.added;
            removed += f.removed;
            hasLiveOrExtraFiles = true;
            keys.push([pKey, f.added, f.removed]);
          }
        } else if (!measured) {
          added += rec.added;
          removed += rec.removed;
          receiptFiles += rec.fileCount;
          keys.push([id, rec.added, rec.removed, rec.fileCount]);
        } else if (rec.fileCount > nativeCount || (rec.added + rec.removed) > (nativeAdded + nativeRemoved)) {
          added += Math.max(0, rec.added - nativeAdded);
          removed += Math.max(0, rec.removed - nativeRemoved);
          receiptFiles += Math.max(0, rec.fileCount - nativeCount);
          keys.push([id, rec.added, rec.removed, rec.fileCount]);
        }
      }
      if (turn && !turn.complete && !measured && !rec) pending = true;
      if (!changes.length && !rec && turn?.result?.metadata?.alldeEditStatsUnavailable) missing = true;
    }
    if (added || removed) {
      const totalFiles = files.size + receiptFiles;
      const receiptOnly = receiptFiles > 0 && files.size === 0 && !hasLiveOrExtraFiles;
      return { ...tick, stat: { added, removed, fileCount: totalFiles, receiptOnly, signature: JSON.stringify(keys) } };
    }
    const editStatus = pending ? "正在统计改动…" : missing ? "未获取到改动行数" : identical ? "本轮无内容变化" : "本轮无已记录的改动";
    return { ...tick, editStatus };
  }
};

PromptTimelineModel = __decorateClass([
  __decorateParam(1, IChatEditingService),
  __decorateParam(2, IChatResponseFileChangesService),
  __decorateParam(3, IEditorService),
  __decorateParam(4, IInstantiationService),
  __decorateParam(5, IFileService)
], PromptTimelineModel);
export { itemKind, isPromptTimelineRequest, getPromptPreview, promptsEqual, MAX_PREVIEW_LENGTH, CHARS_PER_LINE, CODE_BLOCK_UNITS, MAX_SIGNAL, PRIOR_PX_PER_UNIT, PromptTimelineModel };

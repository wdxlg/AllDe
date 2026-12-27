// split-0029-step02: 从 module-0029 拆出的模型响应解析（SSE 流处理器、非流式解析、usage 归一化），三种协议共用。
// module-0029 原样 re-export 这些名字，对外接口不变。
import { redactModelEndpointForLog } from "./module-0030.mjs";
import ocMediaFs from "node:fs";
import ocMediaOs from "node:os";
import ocMediaPath from "node:path";
import { pathToFileURL as ocMediaFileUrl } from "node:url";

// media-out-20261213: 模型直接返回的图片/音频（base64 数据、images 字段、内容数组、Responses 的 image_generation_call）以前被丢掉或显示成一串文字；
// 现在存成本地文件，以 markdown 图片/链接的形式放进回复正文（聊天窗口能直接显示 file: 图片，历史里也只留短链接）。
const OC_MEDIA_EXT = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/webp": "webp", "image/gif": "gif", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/ogg": "ogg", "audio/flac": "flac", "audio/aac": "aac", "video/mp4": "mp4", "video/webm": "webm" };
function ocSniffMediaExt(buf) {
  if (buf[0] === 137 && buf[1] === 80) return "png";
  if (buf[0] === 255 && buf[1] === 216) return "jpg";
  if (buf[0] === 71 && buf[1] === 73 && buf[2] === 70) return "gif";
  if (buf[0] === 82 && buf[1] === 73 && buf.slice(8, 12).toString() === "WEBP") return "webp";
  if (buf[0] === 82 && buf[1] === 73 && buf.slice(8, 12).toString() === "WAVE") return "wav";
  if (buf.slice(0, 3).toString() === "ID3" || buf[0] === 255 && (buf[1] & 224) === 224) return "mp3";
  if (buf.slice(0, 4).toString() === "OggS") return "ogg";
  if (buf.slice(4, 8).toString() === "ftyp") return "mp4";
  return "";
}
function ocSaveMediaMarkdown(b64, mime) {
  try {
    const buf = Buffer.from(String(b64 || "").replace(/\s+/g, ""), "base64");
    if (buf.length < 16) return "";
    const ext = OC_MEDIA_EXT[String(mime || "").toLowerCase().split(";")[0]] || ocSniffMediaExt(buf) || "bin";
    const dir = process.env.ALLDE_MEDIA_DIR || ocMediaPath.join(ocMediaOs.homedir(), ".allde", "media");
    ocMediaFs.mkdirSync(dir, { recursive: true });
    const file = ocMediaPath.join(dir, "model-" + new Date().toISOString().replace(/[:.]/g, "-") + "-" + Math.random().toString(36).slice(2, 6) + "." + ext);
    ocMediaFs.writeFileSync(file, buf);
    const url = ocMediaFileUrl(file).href;
    if (["png", "jpg", "gif", "webp"].includes(ext)) return "\n\n![image](" + url + ")\n\n";
    const label = ["mp4", "webm"].includes(ext) ? "\u{1F3AC} \u89C6\u9891" : ["wav", "mp3", "ogg", "flac", "aac"].includes(ext) ? "\u{1F50A} \u97F3\u9891" : "\u{1F4CE} \u6587\u4EF6";
    return "\n\n[" + label + "\uFF08\u70B9\u51FB\u6253\u5F00\uFF09](" + url + ")\n\n";
  } catch (error2) {
    console.warn("[media-out] save failed: " + (error2?.message ?? error2));
    return "";
  }
}
function ocMediaFromUrl(url, type = "image") {
  if (typeof url !== "string" || !url) return "";
  const m = url.match(/^data:([^;,]+)?(?:;[^,]*)?;base64,(.*)$/s);
  if (m) return ocSaveMediaMarkdown(m[2], m[1]);
  if (/^https?:\/\//i.test(url)) {
    const label = /video/i.test(type) ? "[视频]" : /audio/i.test(type) ? "[音频]" : "![image]";
    return `\n\n${label}(${url.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, encodeURIComponent)})\n\n`;
  }
  return "";
}
function ocMediaPartText(part) {
  if (typeof part === "string") return part;
  if (!part || typeof part !== "object") return "";
  if ((part.type === "text" || part.type === "output_text") && typeof part.text === "string") return part.text;
  if (typeof part.refusal === "string") return part.refusal;
  const video = part.video_url ?? part.videoUrl;
  if (video) return ocMediaFromUrl(typeof video === "string" ? video : video.url, "video");
  const audio = part.audio_url ?? part.audioUrl;
  if (audio) return ocMediaFromUrl(typeof audio === "string" ? audio : audio.url, "audio");
  if (/^(output_)?video$/.test(part.type) && (part.data || part.b64_json)) return ocSaveMediaMarkdown(part.data || part.b64_json, part.mime_type || `video/${part.format || "mp4"}`);
  const iu = part.image_url ?? part.imageUrl;
  if (iu) return ocMediaFromUrl(typeof iu === "string" ? iu : iu.url);
  if (typeof part.b64_json === "string") return ocSaveMediaMarkdown(part.b64_json, part.mime_type ?? "image/png");
  const inline = part.inline_data ?? part.inlineData;
  if (inline?.data) return ocSaveMediaMarkdown(inline.data, inline.mime_type ?? inline.mimeType);
  if (part.source?.type === "base64" && part.source.data) return ocSaveMediaMarkdown(part.source.data, part.source.media_type);
  if (typeof part.source?.url === "string") return ocMediaFromUrl(part.source.url, part.source.media_type || part.type);
  if (part.type === "output_audio" || part.type === "input_audio") return ocSaveMediaMarkdown(part.data ?? part.input_audio?.data, "audio/" + (part.format ?? part.input_audio?.format ?? "wav"));
  if (typeof part.url === "string" && /^(data:|https?:)/i.test(part.url) && /image|video|audio/i.test(String(part.type || ""))) return ocMediaFromUrl(part.url, part.type);
  return "";
}
function ocMediaExtrasText(message) {
  let out = "";
  for (const [type, parts] of [["image", message?.images], ["video", message?.videos], ["audio", message?.audios]]) {
    for (const part of Array.isArray(parts) ? parts : []) {
      out += typeof part === "string" ? ocMediaFromUrl(part, type) : ocMediaPartText({ type, ...part });
    }
  }
  if (message?.video_url || message?.videoUrl || message?.audio_url || message?.audioUrl) out += ocMediaPartText(message);
  return out;
}

var ModelStreamTimeoutError = class extends Error {
  constructor(timeoutKind, timeoutMs, attempt) {
    super(`Model stream timed out waiting for ${timeoutKind.replace("_", " ")} after ${timeoutMs} ms.`);
    this.timeoutKind = timeoutKind;
    this.timeoutMs = timeoutMs;
    this.attempt = attempt;
    this.name = "ModelStreamTimeoutError";
  }
  timeoutKind;
  timeoutMs;
  attempt;
  code = "MODEL_STREAM_TIMEOUT";
  partialAnswer = "";
};
async function readResponseText(response, timers, markAsToken) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const chunk = await readChunk(reader, { signal: timers?.signal });
      if (chunk.done) break;
      if (markAsToken) timers.markFirstToken();
      else timers.markActivity();
      text += decoder.decode(chunk.value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    await releaseStreamReader(reader, timers?.signal?.aborted);
  }
}
function looksLikeEventStream(raw) {
  return /(^|\r?\n)[ \t]*data[ \t]*:/.test(raw);
}
// reply-stuck: 模型已给出结束原因（Chat 的 finish_reason、Anthropic 的 stop_reason / message_stop）后，有的中转站
// 既不发 [DONE] 也不断开连接（还在发心跳，或干脆挂着）。以前会一直等到对方关连接：界面上回复已经写完，却一直「运行中」、
// 计时一直涨、本步用量迟迟不到（显示 0 tok）；下一步工具调用也被拖住，看起来就是「卡在思考不动」。
// 现在：结束原因到达后，只再等 STREAM_FINISH_GRACE_MS 内的真实 data 事件（用量块、[DONE] 等）；这段时间没有新数据就当
// 本步已结束并主动断开连接。只看「有没有新数据」，不限总时长、不限输出长度；没结束前的卡住仍由首 token / 空闲超时报错。
var STREAM_FINISH_GRACE_MS = 3e3;
var STREAM_READ_TIMED_OUT = Symbol("stream-read-timed-out");
// 读一块：ms 到了返回 STREAM_READ_TIMED_OUT；signal（首 token / 空闲超时、用户停止）一中止就立刻以其原因失败——
// 不依赖 fetch 实现把中止传到正文流上（有的实现/代理不会，读取就会一直挂着，超时等于没设）。
function readChunk(reader, { ms, signal } = {}) {
  const abortReason = () => signal?.reason instanceof Error ? signal.reason : new Error("Model stream aborted.");
  if (signal?.aborted) return Promise.reject(abortReason());
  const hasLimit = typeof ms === "number" && Number.isFinite(ms);
  if (!signal && !hasLimit) return reader.read();
  let timer;
  let onAbort;
  const read = reader.read();
  read.catch(() => void 0);
  const racers = [read];
  if (hasLimit) racers.push(new Promise((resolve) => {
    timer = setTimeout(() => resolve(STREAM_READ_TIMED_OUT), Math.max(0, ms));
  }));
  if (signal) racers.push(new Promise((_, reject) => {
    onAbort = () => reject(abortReason());
    signal.addEventListener("abort", onAbort, { once: true });
  }));
  return Promise.race(racers).finally(() => {
    clearTimeout(timer);
    if (onAbort) signal.removeEventListener("abort", onAbort);
  });
}
async function releaseStreamReader(reader, cancel) {
  if (cancel) await reader.cancel().catch(() => void 0);
  try {
    reader.releaseLock();
  } catch {
  }
}
// 结束原因已到时按宽限读取；返回 STREAM_READ_TIMED_OUT 表示宽限内没有新数据。
async function readStreamChunk(reader, processor, graceUntil, signal) {
  if (!processor.finished) return readChunk(reader, { signal });
  const left = graceUntil - Date.now();
  return left > 0 ? readChunk(reader, { ms: left, signal }) : STREAM_READ_TIMED_OUT;
}
function usageNumber(value) {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : void 0;
}
const promptUsageKeysSeen = /* @__PURE__ */ new Set();
function notePromptUsageKeys(raw) {
  try {
    const details = raw.prompt_tokens_details ?? raw.input_tokens_details;
    const keys = [...Object.keys(raw), ...details && typeof details === "object" ? Object.keys(details).map((k) => `details.${k}`) : []].sort().join(",");
    if (promptUsageKeysSeen.has(keys) || promptUsageKeysSeen.size > 32) return;
    promptUsageKeysSeen.add(keys);
    const hasCache = /prompt_cache_hit_tokens|cached_tokens|cache_read_input_tokens/.test(keys);
    console.error(`[prompt-cache] provider usage keys=${keys} cacheField=${hasCache ? "yes" : "NO (provider does not report cache hits)"}`);
  } catch { }
}
// hark-turn-cost-20261214: 提供商在响应用量里直接回报的花费（OpenRouter 等的 usage.cost，美元）或积分（credits），原样带上；没有就不带，绝不估算
function ocUsageCostNumber(value) {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : void 0;
}
function ocReportedUsageCost(raw) {
  const out = {};
  const cost = ocUsageCostNumber(raw.costUsd ?? raw.cost_usd ?? raw.hark_official_usage?.costUsd) ?? ocUsageCostNumber(raw.cost) ?? ocUsageCostNumber(raw.total_cost);
  if (cost !== void 0 && !/estimat|unavailable/i.test(raw.cost_source || "")) out.costUsd = cost;
  const credits = ocUsageCostNumber(raw.credits_used ?? raw.creditsUsed ?? raw.consumed_credits ?? raw.consumedCredits) ?? ocUsageCostNumber(raw.credits) ?? ocUsageCostNumber(raw.points);
  if (credits !== void 0 && !/estimat|unavailable/i.test(raw.credits_source || "")) out.credits = credits;
  return out;
}
function normalizeModelUsage(raw, kind) {
  if (!raw || typeof raw !== "object") return void 0;
  notePromptUsageKeys(raw);
  let input;
  let cacheRead;
  let cacheWrite;
  let output;
  let reasoning;
  const official = raw.hark_official_usage;
  // Token 来源按分项判断，积分和官方费用可独立于任何 Token 字段回报。
  const source = raw.usage_source || raw.hark_usage_source || raw.gx_usage_source || "";
  const estimated = raw.estimated === true || raw.estimated === "true" || /estimat|unavailable/i.test(source);
  const reported = (flag) => flag ? flag === "official" || flag === "reported" : !estimated;
  const hasInput = reported(raw.input_source || raw.hark_input_source);
  const hasOutput = reported(raw.output_source || raw.hark_output_source);
  const total = usageNumber(official?.totalTokens ?? (reported(raw.total_source) ? raw.total_tokens ?? raw.totalTokens ?? raw.totalTokenCount ?? raw.total_token_count : void 0));
  const gemini = raw.promptTokenCount != null || raw.candidatesTokenCount != null || raw.prompt_token_count != null || raw.candidates_token_count != null;
  if (gemini && raw.prompt_tokens == null && raw.input_tokens == null) {
    const prompt = usageNumber(raw.promptTokenCount ?? raw.prompt_token_count);
    cacheRead = usageNumber(raw.cachedContentTokenCount ?? raw.cached_content_token_count);
    input = prompt === void 0 ? void 0 : Math.max(0, prompt - (cacheRead ?? 0));
    const candidates = usageNumber(raw.candidatesTokenCount ?? raw.candidates_token_count);
    reasoning = usageNumber(raw.thoughtsTokenCount ?? raw.thoughts_token_count);
    if (candidates !== void 0) output = candidates + (reasoning ?? 0);
  } else if (kind === "anthropic" && !official && raw.prompt_tokens == null && raw.completion_tokens == null) {
    input = usageNumber(raw.input_tokens);
    cacheRead = usageNumber(raw.cache_read_input_tokens);
    cacheWrite = usageNumber(raw.cache_creation_input_tokens);
    output = usageNumber(raw.output_tokens);
  } else {
    const prompt = usageNumber(official?.inputTokens ?? raw.prompt_tokens ?? raw.input_tokens ?? raw.inputTokens ?? raw.promptTokens);
    output = usageNumber(official?.outputTokens ?? raw.completion_tokens ?? raw.output_tokens ?? raw.outputTokens ?? raw.completionTokens);
    const promptDetails = raw.prompt_tokens_details ?? raw.input_tokens_details;
    const outputDetails = raw.completion_tokens_details ?? raw.output_tokens_details;
    const hit = usageNumber(raw.prompt_cache_hit_tokens);
    const miss = usageNumber(raw.prompt_cache_miss_tokens);
    cacheRead = hit ?? usageNumber(promptDetails?.cached_tokens) ?? usageNumber(raw.cache_read_input_tokens ?? raw.cached_tokens ?? raw.cachedTokens ?? raw.cachedInputTokens ?? official?.cachedInputTokens ?? official?.cacheReadTokens);
    cacheWrite = usageNumber(promptDetails?.cache_creation_tokens) ?? usageNumber(promptDetails?.cache_write_tokens) ?? usageNumber(raw.cache_creation_input_tokens ?? raw.prompt_cache_write_tokens ?? raw.cache_write_tokens ?? raw.cacheWriteTokens);
    if (prompt !== void 0) {
      cacheRead = Math.min(cacheRead ?? 0, prompt);
      cacheWrite = Math.min(cacheWrite ?? 0, prompt - cacheRead);
      input = prompt - cacheRead - cacheWrite;
    } else if (hit !== void 0 && miss !== void 0) input = Math.max(0, miss - (cacheWrite ?? 0));
    reasoning = usageNumber(outputDetails?.reasoning_tokens ?? raw.reasoning_tokens ?? raw.reasoningTokens ?? official?.reasoningTokens);
  }
  if (!hasInput && usageNumber(official?.inputTokens) === void 0) input = cacheRead = cacheWrite = void 0;
  if (!hasOutput && usageNumber(official?.outputTokens) === void 0) output = reasoning = void 0;
  const charges = ocReportedUsageCost(raw);
  const sum = (input ?? 0) + (output ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0);
  if (!sum && !total) {
    return Object.keys(charges).length ? { ...charges, costOnly: true } : void 0;
  }
  const usage = { input: input ?? 0, cacheRead: cacheRead ?? 0, cacheWrite: cacheWrite ?? 0, output: output ?? 0 };
  if (reasoning !== void 0) usage.reasoning = reasoning;
  usage.total = Math.max(total ?? 0, sum);
  if (!total && (input === void 0 || output === void 0 || source === "partial")) usage.partial = true;
  if (output === void 0) usage.outputMissing = true;
  Object.assign(usage, charges);
  return usage;
}
function normalizeEstimatedModelUsage(raw, kind, officialUsage) {
  if (!raw || typeof raw !== "object") return void 0;
  if (officialUsage && !officialUsage.costOnly && !officialUsage.partial) return void 0;
  const source = String(raw.usage_source || raw.hark_usage_source || raw.gx_usage_source || "");
  const inSrc = String(raw.input_source || raw.hark_input_source || "");
  const outSrc = String(raw.output_source || raw.hark_output_source || "");
  const isEst = raw.estimated === true || raw.estimated === "true" || /estimat/i.test(`${source}|${inSrc}|${outSrc}`);
  if (!isEst) return void 0;
  let input, cacheRead, cacheWrite, output, reasoning;
  const gemini = raw.promptTokenCount != null || raw.candidatesTokenCount != null || raw.prompt_token_count != null || raw.candidates_token_count != null;
  if (gemini && raw.prompt_tokens == null && raw.input_tokens == null) {
    const prompt = usageNumber(raw.promptTokenCount ?? raw.prompt_token_count);
    cacheRead = usageNumber(raw.cachedContentTokenCount ?? raw.cached_content_token_count);
    input = prompt === void 0 ? void 0 : Math.max(0, prompt - (cacheRead ?? 0));
    const candidates = usageNumber(raw.candidatesTokenCount ?? raw.candidates_token_count);
    reasoning = usageNumber(raw.thoughtsTokenCount ?? raw.thoughts_token_count);
    if (candidates !== void 0) output = candidates + (reasoning ?? 0);
  } else if (kind === "anthropic" && raw.prompt_tokens == null && raw.completion_tokens == null) {
    input = usageNumber(raw.input_tokens);
    cacheRead = usageNumber(raw.cache_read_input_tokens);
    cacheWrite = usageNumber(raw.cache_creation_input_tokens);
    output = usageNumber(raw.output_tokens);
  } else {
    const prompt = usageNumber(raw.prompt_tokens ?? raw.input_tokens ?? raw.inputTokens ?? raw.promptTokens);
    output = usageNumber(raw.completion_tokens ?? raw.output_tokens ?? raw.outputTokens ?? raw.completionTokens);
    const promptDetails = raw.prompt_tokens_details ?? raw.input_tokens_details;
    const outputDetails = raw.completion_tokens_details ?? raw.output_tokens_details;
    cacheRead = usageNumber(raw.prompt_cache_hit_tokens) ?? usageNumber(promptDetails?.cached_tokens) ?? usageNumber(raw.cache_read_input_tokens ?? raw.cached_tokens ?? raw.cachedTokens);
    cacheWrite = usageNumber(promptDetails?.cache_creation_tokens) ?? usageNumber(promptDetails?.cache_write_tokens) ?? usageNumber(raw.cache_creation_input_tokens ?? raw.prompt_cache_write_tokens ?? raw.cache_write_tokens);
    if (prompt !== void 0) {
      cacheRead = Math.min(cacheRead ?? 0, prompt);
      cacheWrite = Math.min(cacheWrite ?? 0, prompt - cacheRead);
      input = prompt - cacheRead - cacheWrite;
    }
    reasoning = usageNumber(outputDetails?.reasoning_tokens ?? raw.reasoning_tokens ?? raw.reasoningTokens);
  }
  const rawTotal = usageNumber(raw.total_tokens ?? raw.totalTokens ?? raw.totalTokenCount ?? raw.total_token_count);
  const sum = (input ?? 0) + (output ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0);
  const total = Math.max(rawTotal ?? 0, sum);
  if (!(total > 0)) return void 0;
  return {
    input: input ?? 0,
    cacheRead: cacheRead ?? 0,
    cacheWrite: cacheWrite ?? 0,
    output: output ?? 0,
    ...(reasoning !== void 0 ? { reasoning } : {}),
    total,
    estimated: true
  };
}
function mergeUsageRecord(target, source) {
  if (!source || typeof source !== "object") return target;
  const next = { ...target ?? {} };
  for (const [key, value] of Object.entries(source)) {
    if (value === null || value === void 0) continue;
    if (typeof value === "number" && value === 0 && typeof next[key] === "number" && next[key] > 0) continue;
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    next[key] = /_tokens_details$|^hark_official_usage$/.test(key) && typeof value === "object" ? { ...next[key], ...value } : value;
  }
  return next;
}
// 消息只取本轮协议指定的用量字段。流式帧为累积快照，同一字段不相加。
function responseUsage(payload, previous) {
  let record = previous;
  for (const part of [payload?.usageMetadata, payload?.usage_metadata, payload?.message?.usage, payload?.choices?.[0]?.message?.usage, payload?.choices?.[0]?.usage, payload?.response?.usage, payload?.usage]) {
    if (part && typeof part === "object") record = mergeUsageRecord(record, part);
  }
  return record;
}
function ocExtractReasoningDelta(delta) {
  if (!delta || typeof delta !== "object") return "";
  for (const key of ["reasoning_content", "reasoning", "reasoning_text", "thinking"]) {
    if (typeof delta[key] === "string" && delta[key]) return delta[key];
  }
  if (Array.isArray(delta.reasoning_details)) {
    const parts = [];
    for (const item of delta.reasoning_details) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.text === "string" && item.text) parts.push(item.text);
      else if (typeof item.summary === "string" && item.summary) parts.push(item.summary);
    }
    if (parts.length) return parts.join("");
  }
  return "";
}
function ocCreateLeadingThinkSplitter(emitContent, emitReasoning, hasNativeReasoning) {
  let state = "init";
  let pending = "";
  let thinkBuf = "";
  const OPEN_TAG = "<think>";
  const CLOSE_TAG = "</think>";
  const pushInThink = (chunk) => {
    if (!chunk) return;
    thinkBuf += chunk;
    const closeIdx = thinkBuf.indexOf(CLOSE_TAG);
    if (closeIdx >= 0) {
      const before = thinkBuf.slice(0, closeIdx);
      if (before) emitReasoning(before);
      const after = thinkBuf.slice(closeIdx + CLOSE_TAG.length).replace(/^(?:\r?\n)+/, "");
      thinkBuf = "";
      state = "passthrough";
      if (after) emitContent(after);
      return;
    }
    let hold = 0;
    const maxHold = Math.min(CLOSE_TAG.length - 1, thinkBuf.length);
    for (let k = maxHold; k >= 1; k -= 1) {
      if (CLOSE_TAG.startsWith(thinkBuf.slice(thinkBuf.length - k))) {
        hold = k;
        break;
      }
    }
    const safeEnd = thinkBuf.length - hold;
    if (safeEnd > 0) {
      emitReasoning(thinkBuf.slice(0, safeEnd));
      thinkBuf = thinkBuf.slice(safeEnd);
    }
  };
  return {
    push(text) {
      if (!text) return;
      if (state === "passthrough") {
        emitContent(text);
        return;
      }
      if (state === "inThink") {
        pushInThink(text);
        return;
      }
      if (hasNativeReasoning()) {
        state = "passthrough";
        if (pending) {
          const prev = pending;
          pending = "";
          emitContent(prev);
        }
        emitContent(text);
        return;
      }
      pending += text;
      const trimmed = pending.replace(/^\s+/, "");
      if (!trimmed) {
        if (pending.length >= 32) {
          const prev = pending;
          pending = "";
          state = "passthrough";
          emitContent(prev);
        }
        return;
      }
      if (OPEN_TAG.startsWith(trimmed) && trimmed.length < OPEN_TAG.length) {
        return;
      }
      if (trimmed.startsWith(OPEN_TAG)) {
        const rest = trimmed.slice(OPEN_TAG.length).replace(/^\r?\n/, "");
        pending = "";
        state = "inThink";
        pushInThink(rest);
        return;
      }
      const prev = pending;
      pending = "";
      state = "passthrough";
      emitContent(prev);
    },
    flush() {
      if (state === "init" && pending) {
        const prev = pending;
        pending = "";
        state = "passthrough";
        emitContent(prev);
      } else if (state === "inThink" && thinkBuf) {
        const rest = thinkBuf;
        thinkBuf = "";
        state = "passthrough";
        emitReasoning(rest);
      }
    }
  };
}
function ocParseSseJsonPayloads(data, errorPrefix) {
  try {
    return [JSON.parse(data)];
  } catch {
    if (data.includes("\n")) {
      const items = [];
      let allValid = true;
      for (const rawLine of data.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line === "[DONE]") {
          items.push("[DONE]");
          continue;
        }
        try {
          items.push(JSON.parse(line));
        } catch {
          allValid = false;
          break;
        }
      }
      if (allValid && items.length > 0) return items;
    }
    throw new Error(`${errorPrefix}: ${data.slice(0, 1e3)}`);
  }
}
function createChatEventStreamProcessor(timers, onContentDelta, onReasoningDelta) {
  const toolCalls = /* @__PURE__ */ new Map();
  const streamCreatedAt = Date.now();
  let buffer = "";
  let content = "";
  let reasoningContent = "";
  let nativeReasoningSeen = false;
  let finishReason;
  let emittedContent = false;
  let done = false;
  let usage, usageRecord;
  let dataEvents = 0;
  let audioB64 = "", audioFormat = "wav"; // media-out-20261213
  const thinkSplitter = ocCreateLeadingThinkSplitter(
    (piece) => {
      content += piece;
      emittedContent = true;
      onContentDelta(piece);
    },
    (piece) => {
      reasoningContent += piece;
      onReasoningDelta(piece);
    },
    () => nativeReasoningSeen
  );
  const processSinglePayload = (payload) => {
    if (payload === "[DONE]") {
      done = true;
      return true;
    }
    if (payload?.error) throw new Error(String(payload.error?.message ?? payload.error));
    const record = responseUsage(payload, usageRecord);
    if (record !== usageRecord) {
      usageRecord = record;
      usage = normalizeModelUsage(record, "openai");
    }
    for (const choice of Array.isArray(payload?.choices) ? payload.choices : []) {
      const delta = choice?.delta ?? choice?.message;
      if (!delta) continue;
      if (choice?.finish_reason !== void 0 && choice.finish_reason !== null) finishReason = choice.finish_reason;
      const reasoning = ocExtractReasoningDelta(delta);
      if (reasoning) {
        nativeReasoningSeen = true;
        reasoningContent += reasoning;
        onReasoningDelta(reasoning);
      }
      if (typeof delta.content === "string" && delta.content) {
        thinkSplitter.push(delta.content);
      }
      if (typeof delta.refusal === "string" && delta.refusal) {
        thinkSplitter.push(delta.refusal);
      }
      // media-out-20261213
      if (Array.isArray(delta.content)) { for (const part of delta.content) { const t = ocMediaPartText(part); if (t) thinkSplitter.push(t); } }
      { const t = ocMediaExtrasText(delta); if (t) thinkSplitter.push(t); }
      if (delta.audio && typeof delta.audio === "object") { if (typeof delta.audio.data === "string") audioB64 += delta.audio.data; if (typeof delta.audio.format === "string") audioFormat = delta.audio.format; if (typeof delta.audio.transcript === "string" && delta.audio.transcript) thinkSplitter.push(delta.audio.transcript); }
      for (const [fallbackIndex, call] of (Array.isArray(delta.tool_calls) ? delta.tool_calls : []).entries()) {
        const index = Number.isInteger(call?.index) ? Number(call.index) : fallbackIndex;
        const current = toolCalls.get(index) ?? { name: "", arguments: "", fallbackId: `tool-${streamCreatedAt}-${index}` };
        const hasNameDelta = typeof call?.function?.name === "string" && Boolean(call.function.name);
        const hasArgsDelta = typeof call?.function?.arguments === "string" && Boolean(call.function.arguments);
        if (typeof call?.id === "string" && call.id) current.id = call.id;
        if (hasNameDelta) {
          if (!current.name) {
            current.name = call.function.name;
          } else if (current.name.endsWith(call.function.name)) {
          } else if (call.function.name.startsWith(current.name)) {
            current.name = call.function.name;
          } else {
            current.name += call.function.name;
          }
        }
        if (hasArgsDelta) {
          if (call.function.arguments.length > current.arguments.length && call.function.arguments.startsWith(current.arguments)) {
            current.arguments = call.function.arguments;
          } else if (call.function.arguments !== current.arguments) {
            current.arguments += call.function.arguments;
          }
        }
        toolCalls.set(index, current);
        // dsh-metrics-20261119 (AH): tool-call delta counts toward TTFT + live tool card streaming.
        if (hasNameDelta || hasArgsDelta) {
          onContentDelta?.onToolCallDelta?.({
            id: current.id ?? current.fallbackId,
            index,
            name: current.name,
            argumentsText: current.arguments
          });
        }
      }
    }
    return false;
  };
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data) return false;
    dataEvents += 1;
    if (data === "[DONE]") {
      done = true;
      return true;
    }
    timers.markFirstToken();
    const payloads = ocParseSseJsonPayloads(data, "Model stream returned invalid JSON");
    for (const item of payloads) {
      if (processSinglePayload(item)) return true;
    }
    return false;
  };
  return {
    get done() {
      return done;
    },
    // reply-stuck: 已收到结束原因（之后只按宽限等用量块 / [DONE]）
    get finished() {
      return Boolean(finishReason);
    },
    get dataEvents() {
      return dataEvents;
    },
    get partialContent() {
      return content;
    },
    append(chunk) {
      buffer += chunk;
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) {
        if (processEvent(event)) break;
      }
    },
    flush() {
      if (buffer.trim()) processEvent(buffer);
      buffer = "";
      thinkSplitter.flush();
    },
    result() {
      if (audioB64) { const t = ocSaveMediaMarkdown(audioB64, "audio/" + audioFormat); audioB64 = ""; if (t) thinkSplitter.push(t); } // media-out-20261213
      thinkSplitter.flush();
      const completedToolCalls = [...toolCalls.entries()].sort((a, b) => a[0] - b[0]).filter(([, call]) => call.name).map(([index, call]) => ({
        id: call.id ?? call.fallbackId ?? `tool-${streamCreatedAt}-${index}`,
        type: "function",
        function: { name: call.name, arguments: call.arguments || "{}" }
      }));
      const est = normalizeEstimatedModelUsage(usageRecord, "openai", usage);
      return {
        message: {
          role: "assistant",
          content: content || null,
          ...reasoningContent ? { reasoning_content: reasoningContent } : {},
          ...completedToolCalls.length ? { tool_calls: completedToolCalls } : {}
        },
        finishReason,
        ...!done && !finishReason ? { streamUnfinished: true } : {},
        emittedContent,
        ...usage ? { usage } : {},
        ...est ? { estimatedUsage: est } : {}
      };
    }
  };
}
async function parseChatCompletionResponse(response, endpoint, timers, onContentDelta, onReasoningDelta) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/event-stream")) {
    const raw = await readResponseText(response, timers, true);
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      if (looksLikeEventStream(raw)) {
        const processor2 = createChatEventStreamProcessor(timers, onContentDelta, onReasoningDelta);
        processor2.append(raw);
        processor2.flush();
        return { ...processor2.result(), nonStreaming: true };
      }
      const redirect = response.url && response.url !== endpoint ? ` redirected=${redactModelEndpointForLog(response.url)}` : "";
      console.warn(`[model-endpoint] Chat Completions non-JSON endpoint=${redactModelEndpointForLog(endpoint)}${redirect} status=${response.status} content-type=${contentType.slice(0, 120) || "(none)"}`);
      throw new Error(`Model endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    if (payload?.error) throw new Error(String(payload.error?.message ?? payload.error));
    const choice = payload?.choices?.[0];
    const message = choice?.message;
    if (!message) throw new Error("Invalid Chat Completions response: missing message. Check the API Base URL and protocol in provider settings.");
    let reasoning = ocExtractReasoningDelta(message);
    let content = typeof message.content === "string" ? message.content : Array.isArray(message.content) ? message.content.map(ocMediaPartText).join("") : "";
    if (!content && typeof message.refusal === "string" && message.refusal) {
      content = message.refusal;
    }
    content += ocMediaExtrasText(message) + (message.audio?.data ? (message.audio.transcript && !content ? message.audio.transcript : "") + ocSaveMediaMarkdown(message.audio.data, "audio/" + (message.audio.format ?? "wav")) : ""); // media-out-20261213
    if (!reasoning && content) {
      const m = content.match(/^\s*<think>\r?\n?([\s\S]*?)<\/think>(?:\r?\n)*/);
      if (m) {
        reasoning = m[1];
        content = content.slice(m[0].length);
      }
    }
    if (reasoning) onReasoningDelta(reasoning);
    if (content) onContentDelta(content);
    const ocMediaMsg = Array.isArray(message.content) || message.images || message.audio || message.videos || message.audios || message.video_url || message.videoUrl || message.audio_url || message.audioUrl
      ? { ...message, content: content || null, images: void 0, audio: void 0, videos: void 0, audios: void 0, video_url: void 0, videoUrl: void 0, audio_url: void 0, audioUrl: void 0 } : message;
    const normalizedMessage = reasoning && !message.reasoning_content ? { ...ocMediaMsg, content: content || null, reasoning_content: reasoning } : content !== message.content && (typeof message.content === "string" || ocMediaMsg !== message) ? { ...ocMediaMsg, content: content || null } : message;
    const rawUsage = responseUsage(payload);
    const usage = normalizeModelUsage(rawUsage, "openai");
    const est = normalizeEstimatedModelUsage(rawUsage, "openai", usage);
    return { message: normalizedMessage, finishReason: choice?.finish_reason, emittedContent: Boolean(content), nonStreaming: true, ...usage ? { usage } : {}, ...est ? { estimatedUsage: est } : {} };
  }
  if (!response.body) throw new Error("Model endpoint returned an empty event stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const processor = createChatEventStreamProcessor(timers, onContentDelta, onReasoningDelta);
  let closeEarly = false;
  let graceExpired = false;
  try {
    let graceUntil = 0;
    while (true) {
      const chunk = await readStreamChunk(reader, processor, graceUntil, timers.signal);
      if (chunk === STREAM_READ_TIMED_OUT) {
        closeEarly = graceExpired = true;
        break;
      }
      if (chunk.done) break;
      timers.markActivity();
      const seen = processor.dataEvents;
      processor.append(decoder.decode(chunk.value, { stream: true }));
      if (processor.done) {
        closeEarly = true;
        break;
      }
      if (processor.finished && processor.dataEvents !== seen) graceUntil = Date.now() + STREAM_FINISH_GRACE_MS;
    }
    if (!graceExpired) {
      processor.append(decoder.decode());
      processor.flush();
    }
  } catch (error2) {
    const normalized = timers.normalizeError(error2);
    if (normalized instanceof ModelStreamTimeoutError) normalized.partialAnswer = processor.partialContent;
    throw normalized;
  } finally {
    await releaseStreamReader(reader, closeEarly || timers.signal?.aborted);
  }
  return processor.result();
}
function ocResponseMedia(item) {
  if (item?.type === "image_generation_call" && typeof item.result === "string" && item.result) return ocSaveMediaMarkdown(item.result, "image/" + (item.output_format ?? "png"));
  if (item?.type === "message") return (Array.isArray(item.content) ? item.content : []).filter(part => part && typeof part === "object" && !["output_text", "text", "refusal"].includes(part.type)).map(ocMediaPartText).join("");
  return /^(?:output_)?(?:image|video|audio)(?:_url)?$/.test(item?.type) ? ocMediaPartText(item) : "";
}
function codexOutputSnapshot(payload, collectMedia = ocResponseMedia) {
  const content = [];
  const reasoning = [];
  const toolCalls = [];
  const response = payload?.response ?? payload;
  for (const [index, item] of (Array.isArray(response?.output) ? response.output : []).entries()) {
    if (item?.type === "message") {
      for (const part of Array.isArray(item.content) ? item.content : []) {
        if (part?.type === "output_text" && typeof part.text === "string") content.push(part.text);
        if (part?.type === "refusal" && typeof part.refusal === "string") content.push(part.refusal);
        if (part?.type === "text" && typeof part.text === "string") content.push(part.text);
      }
    }
    const media = collectMedia(item, index);
    if (media) content.push(media);
    if (item?.type === "reasoning") {
      for (const part of Array.isArray(item.summary) ? item.summary : []) {
        if (typeof part?.text === "string" && part.text) reasoning.push(part.text);
      }
      for (const part of Array.isArray(item.content) ? item.content : []) {
        if (typeof part?.text === "string" && part.text) reasoning.push(part.text);
      }
    }
    if (item?.type === "function_call" && typeof item.name === "string") {
      toolCalls.push({
        id: typeof item.call_id === "string" ? item.call_id : typeof item.id === "string" ? item.id : void 0,
        function: {
          name: item.name,
          arguments: typeof item.arguments === "string" ? item.arguments : JSON.stringify(item.arguments ?? {})
        }
      });
    }
  }
  if (content.length === 0 && typeof response?.output_text === "string") content.push(response.output_text);
  return { content: content.join(""), reasoning: reasoning.join(""), toolCalls };
}
function createCodexEventStreamProcessor(timers, onContentDelta, onReasoningDelta, requireCompletedEvent) {
  let receivedDone = false;
  const toolCalls = /* @__PURE__ */ new Map();
  // output_item.done 与 response.completed 经常包含相同的文件；只写入一次。
  const mediaItems = new Set();
  const emitMedia = (item, index) => {
    const key = item?.id ?? index;
    if (mediaItems.has(key)) return;
    const markdown = ocResponseMedia(item);
    if (!markdown) return;
    mediaItems.add(key);
    content += markdown;
    onContentDelta(markdown);
  };
  let buffer = "";
  let content = "";
  let emittedContent = false;
  let emittedReasoning = false;
  let finishReason;
  let usage, usageRecord;
  const mergeToolCall = (item, fallbackKey, emitStreamDelta = false, outputIndex = void 0) => {
    if (!item || item.type !== "function_call") return;
    const existingKeyForCallId = typeof item.call_id === "string" ? [...toolCalls.entries()].find(([, call]) => call.id === item.call_id)?.[0] : void 0;
    const key = typeof item.id === "string" ? item.id : existingKeyForCallId ?? (typeof item.call_id === "string" ? item.call_id : fallbackKey);
    const current = toolCalls.get(key) ?? { arguments: "" };
    if (typeof item.call_id === "string") current.id = item.call_id;
    if (typeof item.name === "string") current.name = item.name;
    if (typeof item.arguments === "string") current.arguments = item.arguments;
    if (Number.isInteger(outputIndex)) current.index = outputIndex;
    toolCalls.set(key, current);
    if (emitStreamDelta && current.name) {
      onContentDelta?.onToolCallDelta?.({
        id: current.id ?? key,
        index: current.index ?? 0,
        name: current.name,
        argumentsText: current.arguments
      });
    }
  };
  const processPayload = (payload) => {
    if (payload?.error || payload?.type === "error") {
      throw new Error(String(payload?.error?.message ?? payload?.message ?? payload?.error ?? "Codex Responses stream error."));
    }
    const record = responseUsage(payload, usageRecord);
    if (record !== usageRecord) {
      usageRecord = record;
      usage = normalizeModelUsage(record, "openai");
    }
    const type = typeof payload?.type === "string" ? payload.type : "";
    if (type === "response.output_text.delta" && typeof payload.delta === "string" && payload.delta) {
      content += payload.delta;
      emittedContent = true;
      onContentDelta(payload.delta);
      return;
    }
    if ((type === "response.reasoning_text.delta" || type === "response.reasoning_summary_text.delta" || type === "response.reasoning.delta") && typeof payload.delta === "string" && payload.delta) {
      emittedReasoning = true;
      onReasoningDelta(payload.delta);
      return;
    }
    if (type === "response.output_item.done") emitMedia(payload.item, payload.output_index);
    if (type === "response.output_item.added" || type === "response.output_item.done") {
      mergeToolCall(payload.item, `item-${payload.output_index ?? toolCalls.size}`, type === "response.output_item.added", payload.output_index);
      return;
    }
    if (type === "response.function_call_arguments.delta") {
      const key = typeof payload.item_id === "string" ? payload.item_id : `item-${payload.output_index ?? 0}`;
      const current = toolCalls.get(key) ?? { arguments: "" };
      if (typeof payload.delta === "string") current.arguments += payload.delta;
      if (Number.isInteger(payload.output_index)) current.index = payload.output_index;
      toolCalls.set(key, current);
      // dsh-metrics-20261119 (AH): tool-call delta counts toward TTFT + live tool card streaming.
      if (typeof payload.delta === "string" && payload.delta) {
        onContentDelta?.onToolCallDelta?.({
          id: current.id ?? key,
          index: current.index ?? payload.output_index ?? 0,
          name: current.name ?? "",
          argumentsText: current.arguments
        });
      }
      return;
    }
    if (type === "response.completed" || type === "response.failed" || type === "response.incomplete") {
      const responsePayload = payload.response ?? payload;
      finishReason = responsePayload?.status ?? type;
      if (type === "response.failed" || responsePayload?.status === "failed") {
        throw new Error(String(responsePayload?.error?.message ?? "Codex Responses request failed."));
      }
      if (type === "response.incomplete" || responsePayload?.status === "incomplete") {
        const reason = responsePayload?.incomplete_details?.reason;
        throw new Error(`Codex Responses request incomplete${typeof reason === "string" ? `: ${reason}` : "."}`);
      }
      const snapshot = codexOutputSnapshot(responsePayload, emitMedia);
      if (!emittedReasoning && snapshot.reasoning) {
        emittedReasoning = true;
        onReasoningDelta(snapshot.reasoning);
      }
      if (!emittedContent && snapshot.content) {
        content += snapshot.content;
        emittedContent = true;
        onContentDelta(snapshot.content);
      }
      if (mediaItems.size) emittedContent = true;
      snapshot.toolCalls.forEach((call, index) => mergeToolCall({
        type: "function_call",
        call_id: call.id,
        name: call.function?.name,
        arguments: call.function?.arguments
      }, `snapshot-${index}`));
    }
  };
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data) return;
    if (data === "[DONE]") { receivedDone = true; return; }
    timers.markFirstToken();
    const payloads = ocParseSseJsonPayloads(data, "Codex Responses stream returned invalid JSON");
    for (const item of payloads) {
      if (item === "[DONE]") { receivedDone = true; return; }
      processPayload(item);
    }
  };
  return {
    get completed() {
      return finishReason === "completed";
    },
    get partialContent() {
      return content;
    },
    append(chunk) {
      buffer += chunk;
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) processEvent(event);
    },
    flush() {
      if (buffer.trim()) processEvent(buffer);
      buffer = "";
    },
    result() {
      if (requireCompletedEvent && finishReason !== "completed") {
        throw Object.assign(new Error("Codex Responses stream closed before response.completed."), { code: 'OC_UNFINISHED_STREAM' });
      }
      const completedToolCalls = [...toolCalls.entries()].filter(([, call]) => call.name).map(([key, call]) => ({
        id: call.id ?? key,
        type: "function",
        function: { name: call.name, arguments: call.arguments || "{}" }
      }));
      const est = normalizeEstimatedModelUsage(usageRecord, "openai", usage);
      return {
        message: {
          role: "assistant",
          content: content || null,
          ...completedToolCalls.length ? { tool_calls: completedToolCalls } : {}
        },
        finishReason,
        ...!receivedDone && !finishReason ? { streamUnfinished: true } : {},
        emittedContent,
        ...usage ? { usage } : {},
        ...est ? { estimatedUsage: est } : {}
      };
    }
  };
}
async function parseCodexResponse(response, timers, onContentDelta, onReasoningDelta, requireCompletedEvent) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/event-stream")) {
    const raw = await readResponseText(response, timers, true);
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      if (looksLikeEventStream(raw)) {
        const processor2 = createCodexEventStreamProcessor(timers, onContentDelta, onReasoningDelta, requireCompletedEvent);
        processor2.append(raw);
        processor2.flush();
        return { ...processor2.result(), nonStreaming: true };
      }
      throw new Error(`Codex Responses endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    if (payload?.error || payload?.status === "failed") {
      throw new Error(String(payload?.error?.message ?? payload?.error ?? "Codex Responses request failed."));
    }
    if (payload?.status === "incomplete") {
      const reason = payload?.incomplete_details?.reason;
      throw new Error(`Codex Responses request incomplete${typeof reason === "string" ? `: ${reason}` : "."}`);
    }
    const snapshot = codexOutputSnapshot(payload);
    if (snapshot.reasoning) onReasoningDelta(snapshot.reasoning);
    if (snapshot.content) onContentDelta(snapshot.content);
    const rawUsage = responseUsage(payload);
    const usage = normalizeModelUsage(rawUsage, "openai");
    const est = normalizeEstimatedModelUsage(rawUsage, "openai", usage);
    return {
      message: {
        role: "assistant",
        content: snapshot.content || null,
        ...snapshot.toolCalls.length ? { tool_calls: snapshot.toolCalls.map((call) => ({ ...call, type: "function" })) } : {}
      },
      finishReason: payload?.status,
      emittedContent: Boolean(snapshot.content),
      nonStreaming: true,
      ...usage ? { usage } : {},
      ...est ? { estimatedUsage: est } : {}
    };
  }
  if (!response.body) throw new Error("Codex Responses endpoint returned an empty event stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const processor = createCodexEventStreamProcessor(timers, onContentDelta, onReasoningDelta, requireCompletedEvent);
  try {
    while (true) {
      let chunk;
      try {
        chunk = await readChunk(reader, { signal: timers.signal });
      } catch (error2) {
        const normalized = timers.normalizeError(error2);
        if (!requireCompletedEvent || timers.signal.aborted || normalized instanceof ModelStreamTimeoutError) throw normalized;
        throw new Error(`Codex Responses stream disconnected before response.completed: ${normalized.message}. Check the selected proxy and network route; no direct fallback was attempted.`, { cause: normalized });
      }
      if (chunk.done) break;
      timers.markActivity();
      processor.append(decoder.decode(chunk.value, { stream: true }));
      if (processor.completed) break;
    }
    processor.append(decoder.decode());
    processor.flush();
  } catch (error2) {
    const normalized = timers.normalizeError(error2);
    if (normalized instanceof ModelStreamTimeoutError) normalized.partialAnswer = processor.partialContent;
    throw normalized;
  } finally {
    await releaseStreamReader(reader, processor.completed || timers.signal?.aborted);
  }
  return processor.result();
}
function anthropicStopReason(reason) {
  if (reason === "tool_use") return "tool_calls";
  if (reason === "max_tokens") return "length";
  if (reason === "refusal") return "content_filter";
  return "stop";
}
function anthropicMessageSnapshot(payload) {
  const content = [];
  const toolCalls = [];
  const thinking = [];
  for (const block of Array.isArray(payload?.content) ? payload.content : []) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string" && block.text) {
      content.push(block.text);
    } else if (block.type === "thinking") {
      thinking.push({
        thinking: typeof block.thinking === "string" ? block.thinking : "",
        signature: typeof block.signature === "string" ? block.signature : ""
      });
    } else if (block.type === "tool_use" && typeof block.name === "string" && block.name) {
      toolCalls.push({
        id: typeof block.id === "string" && block.id ? block.id : `anthropic-tool-${toolCalls.length}`,
        type: "function",
        function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) }
      });
    }
  }
  return {
    content: content.join("\n"),
    toolCalls,
    thinking,
    stopReason: typeof payload?.stop_reason === "string" ? payload.stop_reason : void 0
  };
}
function createAnthropicEventStreamProcessor(timers, onContentDelta, onReasoningDelta) {
  const toolCalls = /* @__PURE__ */ new Map();
  const thinkingBlocks = /* @__PURE__ */ new Map();
  let buffer = "";
  let content = "";
  let emittedContent = false;
  let finishReason;
  let usageRecord;
  let messageStopped = false;
  let receivedDone = false;
  let dataEvents = 0;
  const processPayload = (payload) => {
    if (payload?.type === "error" || payload?.error) {
      throw new Error(String(payload?.error?.message ?? payload?.message ?? payload?.error ?? "Anthropic Messages stream error."));
    }
    const type = typeof payload?.type === "string" ? payload.type : "";
    usageRecord = responseUsage(payload, usageRecord);
    // reply-stuck: message_stop 就是本条消息的结束，不再等连接关闭
    if (type === "message_stop") {
      messageStopped = true;
      return;
    }
    if (type === "message_start") {
      return;
    }
    if (type === "content_block_start") {
      const block = payload.content_block;
      if (block?.type === "tool_use") {
        const entry = {
          id: typeof block.id === "string" && block.id ? block.id : `anthropic-tool-${payload.index}`,
          name: typeof block.name === "string" ? block.name : void 0,
          arguments: ""
        };
        toolCalls.set(payload.index, entry);
        // dsh-metrics-20261119 (AH): tool-call delta counts toward TTFT (hook set by module-0029 on onContentDelta).
        if (entry.name) {
          onContentDelta?.onToolCallDelta?.({
            id: entry.id,
            index: payload.index,
            name: entry.name,
            argumentsText: entry.arguments
          });
        }
      } else if (block?.type === "thinking") {
        thinkingBlocks.set(payload.index, { thinking: "", signature: "" });
      }
      return;
    }
    if (type === "content_block_delta") {
      const delta = payload.delta;
      if (delta?.type === "text_delta" && typeof delta.text === "string" && delta.text) {
        content += delta.text;
        emittedContent = true;
        onContentDelta(delta.text);
        return;
      }
      if (delta?.type === "thinking_delta" && typeof delta.thinking === "string" && delta.thinking) {
        const current = thinkingBlocks.get(payload.index) ?? { thinking: "", signature: "" };
        current.thinking += delta.thinking;
        thinkingBlocks.set(payload.index, current);
        onReasoningDelta(delta.thinking);
        return;
      }
      if (delta?.type === "signature_delta" && typeof delta.signature === "string" && delta.signature) {
        const current = thinkingBlocks.get(payload.index) ?? { thinking: "", signature: "" };
        current.signature += delta.signature;
        thinkingBlocks.set(payload.index, current);
        return;
      }
      if (delta?.type === "input_json_delta" && typeof delta.partial_json === "string" && delta.partial_json) {
        const current = toolCalls.get(payload.index) ?? { id: `anthropic-tool-${payload.index}`, arguments: "" };
        current.arguments += delta.partial_json;
        toolCalls.set(payload.index, current);
        onContentDelta?.onToolCallDelta?.({
          id: current.id ?? `anthropic-tool-${payload.index}`,
          index: payload.index,
          name: current.name ?? "",
          argumentsText: current.arguments
        });
      }
      return;
    }
    if (type === "message_delta") {
      if (typeof payload.delta?.stop_reason === "string" && payload.delta.stop_reason) {
        finishReason = anthropicStopReason(payload.delta.stop_reason);
      }
      return;
    }
  };
  const processEvent = (event) => {
    const data = event.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trimStart()).join("\n").trim();
    if (!data) return;
    if (data === "[DONE]") { receivedDone = true; return; }
    dataEvents += 1;
    timers.markFirstToken();
    const payloads = ocParseSseJsonPayloads(data, "Anthropic Messages stream returned invalid JSON");
    for (const item of payloads) {
      if (item === "[DONE]") { receivedDone = true; return; }
      processPayload(item);
    }
  };
  return {
    get done() {
      return messageStopped;
    },
    get finished() {
      return messageStopped || Boolean(finishReason);
    },
    get dataEvents() {
      return dataEvents;
    },
    get partialContent() {
      return content;
    },
    append(chunk) {
      buffer += chunk;
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? "";
      for (const event of events) processEvent(event);
    },
    flush() {
      if (buffer.trim()) processEvent(buffer);
      buffer = "";
    },
    result() {
      const completedToolCalls = [...toolCalls.entries()].filter(([, call]) => call.name).map(([key, call]) => ({
        id: call.id ?? `anthropic-tool-${key}`,
        type: "function",
        function: { name: call.name, arguments: call.arguments || "{}" }
      }));
      const retainedThinking = [...thinkingBlocks.values()].filter((block) => block.thinking || block.signature);
      const usage = normalizeModelUsage(usageRecord, "anthropic");
      const est = normalizeEstimatedModelUsage(usageRecord, "anthropic", usage);
      return {
        message: {
          role: "assistant",
          content: content || null,
          ...completedToolCalls.length ? { tool_calls: completedToolCalls } : {},
          ...retainedThinking.length ? { anthropic_thinking: retainedThinking } : {}
        },
        ...!messageStopped && !receivedDone && !finishReason ? { streamUnfinished: true } : {},
        finishReason: finishReason ?? (completedToolCalls.length ? "tool_calls" : "stop"),
        emittedContent,
        ...usage ? { usage } : {},
        ...est ? { estimatedUsage: est } : {}
      };
    }
  };
}
async function parseAnthropicResponse(response, timers, onContentDelta, onReasoningDelta) {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.includes("text/event-stream")) {
    const raw = await readResponseText(response, timers, true);
    let payload;
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      if (looksLikeEventStream(raw)) {
        const processor2 = createAnthropicEventStreamProcessor(timers, onContentDelta, onReasoningDelta);
        processor2.append(raw);
        processor2.flush();
        return { ...processor2.result(), nonStreaming: true };
      }
      throw new Error(`Anthropic Messages endpoint returned non-JSON (${response.status}). Check the API Base URL and protocol in provider settings; the response body was not displayed.`);
    }
    if (payload?.type === "error" || payload?.error) {
      throw new Error(String(payload?.error?.message ?? payload?.error ?? "Anthropic Messages request failed."));
    }
    const snapshot = anthropicMessageSnapshot(payload);
    const thinkingText = snapshot.thinking.map((block) => block.thinking).filter(Boolean).join("");
    if (thinkingText) onReasoningDelta(thinkingText);
    if (snapshot.content) onContentDelta(snapshot.content);
    const rawUsage = responseUsage(payload);
    const usage = normalizeModelUsage(rawUsage, "anthropic");
    const est = normalizeEstimatedModelUsage(rawUsage, "anthropic", usage);
    return {
      message: {
        role: "assistant",
        content: snapshot.content || null,
        ...snapshot.toolCalls.length ? { tool_calls: snapshot.toolCalls } : {},
        ...snapshot.thinking.length ? { anthropic_thinking: snapshot.thinking } : {}
      },
      finishReason: snapshot.stopReason ? anthropicStopReason(snapshot.stopReason) : snapshot.toolCalls.length ? "tool_calls" : "stop",
      emittedContent: Boolean(snapshot.content),
      nonStreaming: true,
      ...usage ? { usage } : {},
      ...est ? { estimatedUsage: est } : {}
    };
  }
  if (!response.body) throw new Error("Anthropic Messages endpoint returned an empty event stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const processor = createAnthropicEventStreamProcessor(timers, onContentDelta, onReasoningDelta);
  let closeEarly = false;
  let graceExpired = false;
  try {
    let graceUntil = 0;
    while (true) {
      const chunk = await readStreamChunk(reader, processor, graceUntil, timers.signal);
      if (chunk === STREAM_READ_TIMED_OUT) {
        closeEarly = graceExpired = true;
        break;
      }
      if (chunk.done) break;
      timers.markActivity();
      const seen = processor.dataEvents;
      processor.append(decoder.decode(chunk.value, { stream: true }));
      if (processor.done) {
        closeEarly = true;
        break;
      }
      if (processor.finished && processor.dataEvents !== seen) graceUntil = Date.now() + STREAM_FINISH_GRACE_MS;
    }
    if (!graceExpired) {
      processor.append(decoder.decode());
      processor.flush();
    }
  } catch (error2) {
    const normalized = timers.normalizeError(error2);
    if (normalized instanceof ModelStreamTimeoutError) normalized.partialAnswer = processor.partialContent;
    throw normalized;
  } finally {
    await releaseStreamReader(reader, closeEarly || timers.signal?.aborted);
  }
  return processor.result();
}

export { ModelStreamTimeoutError, readResponseText, looksLikeEventStream, usageNumber, promptUsageKeysSeen, notePromptUsageKeys, normalizeModelUsage, normalizeEstimatedModelUsage, mergeUsageRecord, createChatEventStreamProcessor, parseChatCompletionResponse, codexOutputSnapshot, createCodexEventStreamProcessor, parseCodexResponse, anthropicStopReason, anthropicMessageSnapshot, createAnthropicEventStreamProcessor, parseAnthropicResponse };

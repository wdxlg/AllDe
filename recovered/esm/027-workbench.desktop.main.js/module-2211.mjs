// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/out/vs/workbench/workbench.desktop.main.js
// Original module marker: src/vs/workbench/contrib/chat/common/chatProgressFormatting.ts
import { fromNow, safeIntl } from "./module-0120.mjs";
import { language } from "./module-0014.mjs";
import { localize } from "./module-0001.mjs";


// src/vs/workbench/contrib/chat/common/chatProgressFormatting.ts
var dayInMilliseconds = 24 * 60 * 60 * 1e3;

var chatRequestTimeFormatter = safeIntl.DateTimeFormat(language, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
});

var chatRequestFullDateTimeFormatter = safeIntl.DateTimeFormat(language, {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false
});

// dsh-timing-ui: 时长格式照搬 DeepSeek Harness（https://github.com/deepseek-ai/deepseek-harness，MIT License，Copyright (c) 2026 DeepSeek）
//   packages/client/ui-chat/src/client/chat/message-chrome.ts formatRunDuration 与中文词典 duration.secondUnit/minuteUnit/hourUnit（秒/分/小时）：
//   向下取整到秒，「15秒」「2分5秒」「1小时5分3秒」，无前导零、无空格。本轮用时同 dsh TurnProcessNodeView / RunningStatus 至少 1 秒。
//   不足 1 秒的单步（思考等）用 dsh 词典 duration.milliseconds「{milliseconds}毫秒」。
//   统计面板（首 token / 模型用时 / 工具调用用时）同 dsh StatsPills formatDuration：<60 秒一位小数「45.2秒」，否则「2分42秒」。
//   运行中计时：同样的单位、秒带一位小数（dsh 为整秒、1000ms 刷新；按用户要求改为实时变化）。
function formatDshRunDuration(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1e3));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = total % 60;
  return `${hours > 0 ? `${hours}\u5C0F\u65F6` : ""}${total >= 60 ? `${minutes}\u5206` : ""}${seconds}\u79D2`;
}
function formatRealDuration(ms) {
  const n = Math.max(0, Number(ms) || 0);
  return n < 1e3 ? `${Math.round(n)}\u6BEB\u79D2` : formatDshRunDuration(n);
}
function formatDshTurnDuration(ms) {
  return formatDshRunDuration(Math.max(1e3, Number(ms) || 0));
}
function formatDshStatsDuration(ms) {
  const s = Math.max(0, Number(ms) || 0) / 1e3;
  if (s < 60) return `${Math.round(s * 10) / 10}\u79D2`;
  const whole = Math.round(s);
  return `${Math.floor(whole / 60)}\u5206${whole % 60}\u79D2`;
}
function formatDshLiveDuration(ms) {
  const d = Math.max(0, Math.floor((Number(ms) || 0) / 100));
  const total = Math.floor(d / 10);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  return `${hours > 0 ? `${hours}\u5C0F\u65F6` : ""}${total >= 60 ? `${minutes}\u5206` : ""}${total % 60}.${d % 10}\u79D2`;
}

function formatElapsedTime(ms) {
  return formatRealDuration(ms);
}

function formatChatResponseElapsedTime(elapsedMs) {
  return typeof elapsedMs === "number" && Number.isFinite(elapsedMs) && elapsedMs >= 0 ? formatDshTurnDuration(elapsedMs) : void 0;
}

function formatChatRequestTimestamp(timestamp) {
  if (timestamp === void 0 || !Number.isFinite(timestamp) || timestamp <= 0) {
    return void 0;
  }
  const date = new Date(timestamp);
  const age = Date.now() - timestamp;
  const isRelative = age > dayInMilliseconds;
  return {
    text: isRelative ? fromNow(timestamp, false, true) : chatRequestTimeFormatter.value.format(date),
    fullText: chatRequestFullDateTimeFormatter.value.format(date),
    dateTime: date.toISOString(),
    isRelative
  };
}

// allde-footer-duration-20261215: 回答完成页脚（对话面板 / Agents 窗口 / 网页端 / 协作页同一口径）——默认显示「用时 X」，
//   完成时间只在悬停用时时显示，并且是完整的「YYYY-MM-DD HH:mm:ss」。用时取 response.elapsedMs；没有（旧记录 / 远程会话）时
//   用扩展端写进回复的 alldeTurnUsage.durationMs；两者都没有或无效（NaN / 负数）才退回显示完成时间（悬停同样是完整时间）。
function formatChatFullTimestamp(timestamp) {
  const n = typeof timestamp === "number" ? timestamp : NaN;
  if (!Number.isFinite(n) || n <= 0) {
    return void 0;
  }
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) {
    return void 0;
  }
  const p = (v) => (v < 10 ? "0" : "") + v;
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function formatChatResponseFooterTiming(completedAt, elapsedMs, fallbackDurationMs) {
  const fallback = typeof fallbackDurationMs === "number" && Number.isFinite(fallbackDurationMs) && fallbackDurationMs > 0 ? fallbackDurationMs : void 0;
  const elapsed = formatChatResponseElapsedTime(elapsedMs) ?? (fallback !== void 0 ? formatDshTurnDuration(fallback) : void 0);
  const completion = formatChatRequestTimestamp(completedAt);
  const fullText = completion ? formatChatFullTimestamp(completedAt) : void 0;
  const hoverText = fullText ? "\u5B8C\u6210\u4E8E " + fullText : void 0;
  if (elapsed) {
    return { kind: "duration", text: "\u7528\u65F6 " + elapsed, elapsed, fullText, hoverText, dateTime: completion?.dateTime };
  }
  if (completion) {
    return { kind: "time", text: completion.text, elapsed: void 0, fullText, hoverText, dateTime: completion.dateTime };
  }
  return void 0;
}

function formatChatResponseDetails(details, timing) {
  const parts = timing ? [timing] : [];
  if (details) {
    parts.push(details);
  }
  return parts.join(" \u2022 ");
}
export { formatRealDuration, formatDshRunDuration, formatDshTurnDuration, formatDshStatsDuration, formatDshLiveDuration, formatElapsedTime, formatChatResponseElapsedTime, formatChatRequestTimestamp, formatChatFullTimestamp, formatChatResponseFooterTiming, formatChatResponseDetails, dayInMilliseconds, chatRequestTimeFormatter, chatRequestFullDateTimeFormatter };

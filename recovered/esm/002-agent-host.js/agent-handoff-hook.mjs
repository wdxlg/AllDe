// handoff-compaction stage2: 上下文压缩与 handoff 交接卡的自动衔接（只用于 AllDe 内置 agent 的压缩流程）。
// - 压缩前/时：把本次压缩摘要自动存为 .allde-project/HANDOFF.auto.json（不覆盖 AI 亲手写的 HANDOFF.json，
//   因为自动摘要没有经过 verified/not_verified 校验）；
// - 压缩后：把 HANDOFF.json 交接卡渲染成短文本，随压缩摘要一起注入新上下文，等同于自动执行一次 handoff(action="start")。
// 全部失败安全：任何读写错误都只记日志并返回空，绝不阻塞或打断压缩。
import fs from "node:fs";
import path from "node:path";
import { writeFileDurable } from "./secret-redact.mjs";

const HANDOFF_CARD_FILE = "HANDOFF.json";
const HANDOFF_AUTO_FILE = "HANDOFF.auto.json";
const HANDOFF_AUTO_FORMAT = "allde-handoff-auto-v1";
const HANDOFF_INJECT_MAX_CHARS = 6000;
const HANDOFF_AUTO_SUMMARY_MAX_CHARS = 60000;
const HANDOFF_INJECT_MARK = "【交接卡（压缩后自动注入，等同 handoff start）】";

function handoffMemoryDirOf(workspaceRoot) {
  // 只处理真实工作区的项目记忆；临时/整机模式（scratch 桶）由 MCP 侧按会话路由，这里不猜测目录。
  if (typeof workspaceRoot !== "string" || !workspaceRoot.trim()) return void 0;
  const root = workspaceRoot.trim();
  if (root === "scratch" || root === "global" || root === "subagent") return void 0;
  try {
    const dir = path.join(root, ".allde-project");
    return fs.statSync(dir).isDirectory() ? dir : void 0;
  } catch {
    return void 0;
  }
}

function clipText(text, max) {
  const value = String(text ?? "");
  return value.length > max ? `${value.slice(0, Math.max(0, max - 1))}…` : value;
}

function listLines(title, items, maxItems = 8, maxItemChars = 300) {
  if (!Array.isArray(items) || !items.length) return [];
  const shown = items.slice(0, maxItems).map((item) => `- ${clipText(item, maxItemChars)}`);
  if (items.length > maxItems) shown.push(`- …另有 ${items.length - maxItems} 条，调用 handoff(action="start") 查看完整卡`);
  return [`${title}：`, ...shown];
}

function readHandoffCardFile(dir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(dir, HANDOFF_CARD_FILE), "utf8"));
    const card = raw && typeof raw === "object" && raw.card && typeof raw.card === "object" ? raw.card : void 0;
    if (!card || typeof card.goal !== "string") return void 0;
    return { card, savedAt: raw.saved_at_local || raw.saved_at || "", owner: raw.owner || "" };
  } catch {
    return void 0;
  }
}

// 压缩后注入用的交接卡文本；没有卡时返回空串。
function renderHandoffInjection(workspaceRoot, maxChars = HANDOFF_INJECT_MAX_CHARS) {
  const dir = handoffMemoryDirOf(workspaceRoot);
  if (!dir) return "";
  const found = readHandoffCardFile(dir);
  if (!found) return "";
  const { card, savedAt } = found;
  const lines = [
    HANDOFF_INJECT_MARK,
    `保存时间：${savedAt || "未知"}（这是上一次 handoff save 的内容，可能早于本次压缩；与上面的压缩摘要冲突时以较新的事实为准）`,
    `目标：${clipText(card.goal, 400)}`,
    ...listLines("进行中", card.in_progress),
    ...listLines("下一步", card.next_steps),
    ...listLines("规则", card.rules),
    ...listLines("未决问题", card.open_questions),
    ...listLines("未验证", card.not_verified),
    ...listLines("关键文件", card.files, 10, 200),
    "继续工作前不必再调用 handoff start；本轮结束、受阻或上下文再次快满前，调用 handoff(action=\"save\") 更新交接卡。"
  ];
  return clipText(lines.join("\n"), maxChars);
}

// 把压缩摘要自动存成 HANDOFF.auto.json；成功返回文件路径，否则 undefined。
function saveCompactionHandoff(workspaceRoot, info = {}) {
  const dir = handoffMemoryDirOf(workspaceRoot);
  if (!dir) return void 0;
  const summary = typeof info.summary === "string" ? info.summary.trim() : "";
  if (!summary) return void 0;
  const file = path.join(dir, HANDOFF_AUTO_FILE);
  try {
    const now = new Date();
    const payload = {
      format: HANDOFF_AUTO_FORMAT,
      source: "auto-compaction",
      saved_at: now.toISOString(),
      compaction_count: Number.isInteger(info.count) ? info.count : void 0,
      reason: typeof info.reason === "string" ? info.reason : void 0,
      mode: typeof info.mode === "string" ? info.mode : void 0,
      failed: info.failed === true,
      model: typeof info.model === "string" ? info.model : void 0,
      transcript: typeof info.transcript === "string" ? info.transcript : void 0,
      note: "压缩时自动生成，内容未经 AI 校验（不代表任何事项已验证）；正式交接以 HANDOFF.json 为准。",
      summary: clipText(summary, HANDOFF_AUTO_SUMMARY_MAX_CHARS)
    };
    // AllDe impl-secret: 压缩摘要可能带出命令里的 token/密码，写盘前脱敏；tmp → fsync → rename（Windows 覆盖兜底见 secret-redact.mjs）。
    writeFileDurable(file, `${JSON.stringify(payload, null, 2)}\n`, { redact: true });
    return file;
  } catch (error) {
    console.error(`[agent-host] auto handoff save failed: ${error instanceof Error ? error.message : String(error)}`);
    return void 0;
  }
}

export { HANDOFF_AUTO_FILE, HANDOFF_AUTO_FORMAT, HANDOFF_INJECT_MARK, handoffMemoryDirOf, renderHandoffInjection, saveCompactionHandoff };

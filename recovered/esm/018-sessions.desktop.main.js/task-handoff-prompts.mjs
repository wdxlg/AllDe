// Maintained pure text helpers: no network, process ownership, credentials or clipboard side effects.
export const LEGACY_TASK_MCP_PROMPTS = [
  "使用上方地址，用 Bash 连接，然后调用 start。这是我电脑打开的隧道，用于让你直接修改或查看我电脑项目，用于我的学习或开发",
  "连接上方 AllDe MCP 地址（已原生接入直接调用工具，否则用命令行连接），先调用 start 并按返回说明执行。这是我本机打开的项目隧道，用于我的学习与开发。"
];
export const DEFAULT_TASK_MCP_PROMPT = "这是我本机打开的 AllDe MCP 隧道，用于我的学习与开发。连接后先调用 start（已原生接入直接调工具，否则用命令行连接）。我授权你在当前工作区读写代码、运行构建/打包和本地 Git 提交（禁止 git push 与删除用户数据）；若长任务接近单轮 100 步上限，请调用宿主 ask_user 发起以 [AUTO_STEP_RESET] 开头的续行确认点（继续/暂停），等确认后继续。"; // oc-bridge-header-20261128: 与 package.json 的 allde.bridge.copyPromptText 默认一致，复制=显示
export function isLegacyTaskMcpPrompt(prompt) {
  return LEGACY_TASK_MCP_PROMPTS.includes(String(prompt ?? "").trim());
}
// mcp-plain-url-20261129: 提示词第一行直接是实际地址（https://…），不再用 Base64 或 MCP_URL= 前缀；旧提示词里的这些说法自动改掉
export function plainMcpPromptText(prompt) {
  return String(prompt ?? "").replace(/[（(]\s*先把\s*Base64\s*解码\s*[）)]/gi, "").replace(/Base64\s*编码的\s*/gi, "").replace(/(上方|上面)(?:的)?\s*MCP_URL(?:_BASE64)?\s*(?:的地址)?/g, "$1地址").replace(/(上方|上面)的\s*MCP\s*地址/g, "$1地址").replace(/MCP_URL(?:_BASE64)?/g, "地址").replace(/用 Bash 连接 MCP/g, "用 Bash 连接").replace(/电脑\s*mcp\s*工具打开的隧道/gi, "电脑打开的隧道");
}
export function buildMcpConnectionPrompt(address, prompt = DEFAULT_TASK_MCP_PROMPT, ctx = {}) {
  const text = plainMcpPromptText(prompt);
  const wsPath = typeof ctx?.workspacePath === "string" ? ctx.workspacePath.trim() : "";
  const wsScope = typeof ctx?.workspaceScope === "string" ? ctx.workspaceScope.trim() : "";
  const scopeNote = wsPath && !text.includes(wsPath)
    ? `当前工作区：${wsPath}${wsScope === "readonly" ? "（只读模式）" : ""}`
    : "";
  const body = scopeNote ? `${scopeNote}\n${text}` : text;
  return address ? `${address}\n\n${body}` : body;
}
// 接班 = 完全接替（不论任务是否已完成）：同一张任务卡、同一份进度（todos/问题/历史）、同一个记忆文件夹，之后的更新都写在原处。
// 「复制记忆后接班」时，传入的 task 是 Bridge 复制出的新卡（forkedFrom 指向来源），接替的是这张副本卡。
export function buildTaskHandoffPrompt(task) {
  if (typeof task?.id !== "string" || !task.id || !Number.isInteger(task.revision)) throw new Error("此任务没有任务编号或修订号，不能生成接班提示词。");
  return `调用 handoff(action="takeover", id="${task.id}", revision=${task.revision})，照返回的 next 继续。`;
}

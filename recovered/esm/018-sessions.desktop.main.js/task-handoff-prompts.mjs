// Maintained pure text helpers: no network, process ownership, credentials or clipboard side effects.
export const DEFAULT_TASK_MCP_PROMPT = "使用上方 MCP_URL_BASE64，用 Bash 连接 MCP，然后调用 start。这是我电脑mcp工具打开的隧道，用于让你直接修改或查看我电脑项目，用于我的学习或开发"; // oc-bridge-header-20261128: 与 package.json 的 opencode.bridge.copyPromptText 默认一致，复制=显示
export function buildMcpConnectionPrompt(encodedAddress, prompt = DEFAULT_TASK_MCP_PROMPT) {
  return encodedAddress ? `MCP_URL_BASE64=${encodedAddress}\n\n${prompt}` : prompt;
}
// 接班 = 完全接替（不论任务是否已完成）：同一张任务卡、同一份进度（todos/问题/历史）、同一个记忆文件夹，之后的更新都写在原处。
// 「复制记忆后接班」时，传入的 task 是 Bridge 复制出的新卡（forkedFrom 指向来源），接替的是这张副本卡。
export function buildTaskHandoffPrompt(task) {
  if (typeof task?.id !== "string" || !task.id || !Number.isInteger(task.revision)) throw new Error("此任务没有任务编号或修订号，不能生成接班提示词。");
  return `调用 handoff(action="takeover", id="${task.id}", revision=${task.revision})，照返回的 next 继续。`;
}

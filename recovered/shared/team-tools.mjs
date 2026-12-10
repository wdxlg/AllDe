// team-tools-20261210: Chat、协作成员、外部 AI 共用的团队工具。定义在这里，实现由团队协作工作台登记到 globalThis.__ocTeamTools。
const projectProp = { type: "string", maxLength: 400, description: "项目：工作区 id、项目名或项目文件夹路径。协作成员省略即可（就是自己所在的团队）；Chat 省略时用协作页当前选中的项目。" };
export const TEAM_TOOL_DEFINITIONS = [
  {
    name: "team_inspect",
    title: "查看团队与其他 AI",
    description: "只读：查看团队协作里其他 AI 的情况。不带 member/task_id：列出成员（名字、类型、岗位、是否在画布、是否正在回复）和最近的团队任务及状态。带 member：看这个成员最近在群聊里说了什么、它的子代理和最近结果；私聊内容只有 Chat、团队负责人（画布上管理别人的成员）和该成员自己能看。带 task_id：看这条任务的状态、结果和实时执行轨迹（工具调用、输出摘要）。",
    inputSchema: { type: "object", additionalProperties: false, properties: { project: projectProp, member: { type: "string", maxLength: 80, description: "成员名字（不带 @）。" }, task_id: { type: "string", maxLength: 120 }, limit: { type: "integer", minimum: 1, maximum: 60, default: 20, description: "最多返回多少条消息。" } } }
  },
  {
    name: "team_assign",
    title: "给团队成员派任务",
    description: "正式给团队里的某个成员派一条任务，效果等同群聊里写「#任务 @名字 标题：要求」：模型成员在后台执行，做完进入待验收；Chat 成员交给主对话 Chat 去做。goal 要写完整（目标、路径、要求、交付形式）。要等别的任务做完再开始，在 goal 末尾加（等待：任务标题）。",
    inputSchema: { type: "object", additionalProperties: false, required: ["member", "title", "goal"], properties: { project: projectProp, member: { type: "string", minLength: 1, maxLength: 80, description: "成员名字（不带 @）。" }, title: { type: "string", minLength: 1, maxLength: 200 }, goal: { type: "string", minLength: 1, maxLength: 12000 } } }
  },
  {
    name: "team_task",
    title: "跟进派出的任务",
    description: "跟进团队任务。action=status 看状态、结果和执行轨迹；stop 停下正在跑的模型循环（不保证终端命令已停）；cancel 停下并取消任务记录；revise 停下旧任务，按补充要求重新派一条（原要求 + text）。stop/cancel/revise 只有派任务的人、Chat 和团队负责人能用。",
    inputSchema: { type: "object", additionalProperties: false, required: ["task_id", "action"], properties: { project: projectProp, task_id: { type: "string", minLength: 1, maxLength: 120 }, action: { type: "string", enum: ["status", "stop", "cancel", "revise"] }, text: { type: "string", maxLength: 8000, description: "revise 时的补充要求。" } } }
  }
];
export const TEAM_TOOL_NAMES = new Set(TEAM_TOOL_DEFINITIONS.map((d) => d.name));

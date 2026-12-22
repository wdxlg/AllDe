// team-tools-20261210: Chat、协作成员、外部 AI 共用的结构化团队协作工具。定义在这里，实现由团队协作工作台登记到 globalThis.__ocTeamTools。
const projectProp = { type: "string", maxLength: 400, description: "项目：团队 id、团队名或项目文件夹路径。协作成员省略即可（就是自己所在的团队）；Chat 省略时用协作页当前选中的团队。" };
export const TEAM_TOOL_DEFINITIONS = [
  {
    name: "team_inspect",
    title: "查看团队与其他 AI",
    description: "只读：查看团队协作里其他成员、共享看板与任务情况。不带 member/task_id：列出成员（名字、类型、岗位、是否在画布、是否正在回复）、共享看板和最近的团队任务。带 member：看这个成员最近的发言、子代理和任务；私聊内容只有 Chat、团队负责人和该成员自己能看。带 task_id：看这条任务的状态、结果和实时执行轨迹。",
    inputSchema: { type: "object", additionalProperties: false, properties: { project: projectProp, member: { type: "string", maxLength: 80, description: "成员名字（不带 @）。" }, task_id: { type: "string", maxLength: 120 }, limit: { type: "integer", minimum: 1, maximum: 60, default: 20, description: "最多返回多少条消息。" } } }
  },
  {
    name: "team_assign",
    title: "给团队成员派任务",
    description: "正式给团队里的某个成员派一条异步任务卡：模型成员在后台独立执行，完成后进入待验收；外部 MCP 成员可在客户端领取。goal 要写完整（目标、路径、约束、交付验证标准）。若需等前置任务完成后再启动，可传 depends_on（前置任务标题或 ID 数组）或在 goal 末尾写（等待：任务标题）。",
    inputSchema: { type: "object", additionalProperties: false, required: ["member", "title", "goal"], properties: { project: projectProp, member: { type: "string", minLength: 1, maxLength: 80, description: "成员名字（不带 @）。" }, title: { type: "string", minLength: 1, maxLength: 200 }, goal: { type: "string", minLength: 1, maxLength: 12000 }, depends_on: { type: "array", items: { type: "string", maxLength: 200 }, maxItems: 12, description: "可选：前置任务的 task_id 或完整标题，全部验收后自动启动。" } } }
  },
  {
    name: "team_task",
    title: "跟进派出的任务",
    description: "跟进团队任务。action=status 看状态、结果和执行轨迹；stop 停下正在跑的模型循环；cancel 停下并取消任务记录；revise 停下旧任务并按补充要求重派（原要求 + text）。stop/cancel/revise 只有派任务的人、Chat 和团队负责人能用。",
    inputSchema: { type: "object", additionalProperties: false, required: ["task_id", "action"], properties: { project: projectProp, task_id: { type: "string", minLength: 1, maxLength: 120 }, action: { type: "string", enum: ["status", "stop", "cancel", "revise"] }, text: { type: "string", maxLength: 8000, description: "revise 时的补充要求。" } } }
  },
  {
    name: "team_review",
    title: "验收或打回团队任务",
    description: "对已交付待验收（status=review）的团队任务给出结构化审查结论：verdict=pass 验收通过并归档；verdict=reject 打回并自动按 note 创建返工任务交给原执行成员。",
    inputSchema: { type: "object", additionalProperties: false, required: ["task_id", "verdict"], properties: { project: projectProp, task_id: { type: "string", minLength: 1, maxLength: 200, description: "待审查任务的 task_id（或完整任务标题）。" }, verdict: { type: "string", enum: ["pass", "reject"], description: "pass=验收通过；reject=打回返工。" }, note: { type: "string", maxLength: 6000, description: "审查意见；reject 时必填具体修改要求。" } } }
  },
  {
    name: "team_board",
    title: "读写团队共享看板",
    description: "读取或向团队画布上的「共享看板」节点追加关键决定、接口约定与进度交接。action=read 读取看板条目；action=append 追加一条或多条共享记录，接了同一块看板的成员都会自动看到。",
    inputSchema: { type: "object", additionalProperties: false, properties: { project: projectProp, action: { type: "string", enum: ["read", "append"], default: "read" }, board: { type: "string", maxLength: 120, description: "可选：看板节点 ID 或名称；省略时优先使用当前成员连线的看板或团队中的唯一看板。" }, text: { type: "string", maxLength: 8000, description: "action=append 时要写入看板的内容。" } } }
  }
];
export const TEAM_TOOL_NAMES = new Set(TEAM_TOOL_DEFINITIONS.map((d) => d.name));

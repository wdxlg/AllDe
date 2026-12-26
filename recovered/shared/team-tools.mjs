// team-tools-20261210: Chat、协作成员、外部 AI 共用的结构化团队协作工具。定义在这里，实现由团队协作工作台登记到 globalThis.__ocTeamTools。
const projectProp = { type: "string", maxLength: 400, description: "团队 ID、名称或项目路径（省略用自身所在或当前选中团队）。" };
export const TEAM_TOOL_DEFINITIONS = [
  {
    name: "team_inspect",
    title: "查看团队与其他 AI",
    description: "只读查看团队状态与群聊记录：无参列成员/看板/话题/近期任务；传 channel（如 \"group\"、\"all\" 或话题 ID/标题）按需读取群聊或话题消息；传 member 看该成员发言、子代理与任务（私聊仅权限方可见）；传 task_id 看任务状态、结果与实时轨迹。",
    inputSchema: { type: "object", additionalProperties: false, properties: { project: projectProp, channel: { type: "string", maxLength: 120, description: "按需读取群聊或话题记录：\"group\" 读主群聊，\"all\" 读全部群聊与话题，或传话题 ID/标题（如 \"t:xxx\"）。" }, member: { type: "string", maxLength: 80, description: "成员名字（免 @）。" }, task_id: { type: "string", maxLength: 120 }, limit: { type: "integer", minimum: 1, maximum: 60, default: 20, description: "最大消息条数。" } } }
  },
  {
    name: "team_assign",
    title: "给团队成员派任务",
    description: "向团队成员派发需要产出文件/修改代码的异步任务卡（API 成员在群聊并行执行或在私聊后台执行，MCP 成员客户端领取）。注意：单纯给其他成员发消息、传话、提醒、反馈或沟通请用 allde_ai_chat，不要用 team_assign。goal 须写明目标、路径、约束与验收标准；depends_on 指定前置任务 ID/标题。",
    inputSchema: { type: "object", additionalProperties: false, required: ["member", "title", "goal"], properties: { project: projectProp, member: { type: "string", minLength: 1, maxLength: 80, description: "成员名字（免 @）。" }, title: { type: "string", minLength: 1, maxLength: 200 }, goal: { type: "string", minLength: 1, maxLength: 12000 }, depends_on: { type: "array", items: { type: "string", maxLength: 200 }, maxItems: 12, description: "前置 task_id 或完整标题，全部验收后自动启动。" } } }
  },
  {
    name: "team_task",
    title: "跟进派出的任务",
    description: "跟进团队任务：status 查状态/结果/轨迹；stop 停模型循环；cancel 取消任务；revise 停旧任务并按补充 text 重派（stop/cancel/revise 仅派单方/Chat/负责人可用）。",
    inputSchema: { type: "object", additionalProperties: false, required: ["task_id", "action"], properties: { project: projectProp, task_id: { type: "string", minLength: 1, maxLength: 120 }, action: { type: "string", enum: ["status", "stop", "cancel", "revise"] }, text: { type: "string", maxLength: 8000, description: "revise 补充要求。" } } }
  },
  {
    name: "team_review",
    title: "验收或打回团队任务",
    description: "审查待验收（status=review）团队任务：verdict=pass 通过归档；verdict=reject 按 note 自动生成返工单交原成员。",
    inputSchema: { type: "object", additionalProperties: false, required: ["task_id", "verdict"], properties: { project: projectProp, task_id: { type: "string", minLength: 1, maxLength: 200, description: "task_id 或完整任务标题。" }, verdict: { type: "string", enum: ["pass", "reject"], description: "pass=通过；reject=打回。" }, note: { type: "string", maxLength: 6000, description: "审查意见（reject 必填具体要求）。" } } }
  },
  {
    name: "team_board",
    title: "读写团队共享看板",
    description: "读写画布「共享看板」节点（read 读取；append 追加关键决定/接口约定/交接，同连线成员自动可见）。",
    inputSchema: { type: "object", additionalProperties: false, properties: { project: projectProp, action: { type: "string", enum: ["read", "append"], default: "read" }, board: { type: "string", maxLength: 120, description: "看板节点 ID 或名称（省略自动匹配）。" }, text: { type: "string", maxLength: 8000, description: "append 内容。" } } }
  }
];
export const TEAM_TOOL_NAMES = new Set(TEAM_TOOL_DEFINITIONS.map((d) => d.name));

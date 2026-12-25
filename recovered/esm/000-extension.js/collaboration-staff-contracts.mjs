// Staff configuration and team runs are independent of the shared rules schema.
import { cleanText, requiredText, modelReference, fail } from './collaboration-contracts.mjs';
import { memberCustomInput, publicMemberCustom } from './member-custom.mjs';

export const STAFF_FORMAT = 'allde.employees-and-teams';
export const STAFF_SCHEMA = 1;
export const STAFF_TASK_PREFIX = 'staffjob_';
export const STAFF_READ_TOOLS = new Set(['bridge_list_employees', 'bridge_get_team', 'bridge_read_task_result', 'bridge_read_artifact', 'bridge_wait_team']);
export const STAFF_MANAGER_TOOLS = new Set(['bridge_delegate_task', 'bridge_review_task', 'bridge_integrate_task', 'bridge_publish_team']);
export const STAFF_TOOL_NAMES = new Set(['bridge_join_employee', ...STAFF_READ_TOOLS, ...STAFF_MANAGER_TOOLS]);
export const STAFF_RECEIPT_TOOLS = new Set(['bridge_read_task_result', 'bridge_read_artifact']);
export const STAFF_NATIVE_HIDDEN = new Set(['bridge_join_employee', 'bridge_create_task']);
const id = { type: 'string', minLength: 1, maxLength: 100 };
const requestId = { type: 'string', minLength: 1, maxLength: 200, description: 'Idempotency key: reuse on retries of the same logical request only.' };
const managerFields = { manager_task_id: { ...id, description: '经理任务 ID（staffjob_*）；单连接唯一持有时可省略自动填充。' }, lease: { ...id, description: '当前 claim/resume 返回的 lease；可省略自动填充。' } };
function tool(name, title, description, properties, required, readOnly = true) {
  return { name, title, description, inputSchema: { type: 'object', properties, required, additionalProperties: false }, outputSchema: { type: 'object', additionalProperties: true }, annotations: { title, readOnlyHint: readOnly, destructiveHint: ['bridge_integrate_task', 'bridge_publish_team'].includes(name), idempotentHint: true, openWorldHint: false } };
}
export const STAFF_TOOL_DEFINITIONS = [
  tool('bridge_join_employee', '连接为 MCP 员工', '外部 MCP 代理绑定本地已配置员工（凭本地绑定或一次性 enrollment_token 授权，配对后重读确认规则）。', { employee_id: id, enrollment_token: { type: 'string', minLength: 1, maxLength: 200, description: '一次性配对码（严禁写入正文/日志）；本地已绑定可省。' } }, ['employee_id'], false),
  tool('bridge_list_employees', '读取团队员工', '只读返回本团队获准成员、配置引用与连接状态（不含密钥或其他团队）。', { run_id: id }, []),
  tool('bridge_get_team', '读取团队进展', '只读返回所属团队授权范围、预算及派工/审查/整合状态。', { run_id: id, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 50 } }, []),
  tool('bridge_delegate_task', '经理派工', '经理向授权团队内员工派工（不可新建员工/越权扩预算；rework_of 仅限已知终态任务，未知副作用禁止重放；API 员工宿主驱动，MCP 员工须主动接单）。', { ...managerFields, employee_id: id, title: { type: 'string', minLength: 1, maxLength: 200 }, goal: { type: 'string', minLength: 1, maxLength: 16000 }, dependencies: { type: 'array', maxItems: 30, items: id }, category_id: id, skills: { type: 'array', maxItems: 12, items: id }, max_turns: { type: 'integer', minimum: 1, maximum: 12 }, required_artifacts: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 4096 } }, rework_of: id, client_request_id: requestId }, ['employee_id', 'title', 'goal', 'client_request_id'], false),
  tool('bridge_read_task_result', '读取员工结构化结果', '读取同团队任务结果、验证状态与产物清单并生成读取回执（关键事实仍须核对真实产物）。', { task_id: id }, ['task_id']),
  tool('bridge_read_artifact', '读取已交付产物', '按产物索引校验路径与 SHA-256 后分段读取同团队 UTF-8 文本产物并生成回执。', { task_id: id, artifact_index: { type: 'integer', minimum: 0, maximum: 59 }, offset: { type: 'integer', minimum: 0 }, limit: { type: 'integer', minimum: 1, maximum: 32000 } }, ['task_id', 'artifact_index']),
  tool('bridge_wait_team', '等待员工进展', '事件驱动等待未结束员工任务状态变化（免空转轮询；原生经理宿主挂起，外部 MCP 默认等 25s，超 ~85s 返回 call_id 用 wait_result 续等）。', { ...managerFields, timeout_ms: { type: 'integer', minimum: 0, description: '等待毫秒数（默认 25000，0=立即返回，不封顶）。' } }, []),
  tool('bridge_review_task', '经理审查交付', '审查已结束员工任务：accept 必须引用经理本人读取结果与实际产物的成功回执；rework 退回重派并保留原记录。', { ...managerFields, task_id: id, expected_revision: { type: 'integer', minimum: 1 }, decision: { type: 'string', enum: ['accept', 'rework'] }, note: { type: 'string', minLength: 1, maxLength: 16000 }, evidence: { type: 'array', minItems: 1, maxItems: 40, items: id }, client_request_id: requestId }, ['task_id', 'expected_revision', 'decision', 'note', 'evidence', 'client_request_id'], false),
  tool('bridge_integrate_task', '整合员工变更', '将经理已 accept 且无未知副作用的交付逐文件校验后整合进经理副本（冲突/二进制/超大变更自动阻塞，不强覆盖、不自动 commit）。', { ...managerFields, task_id: id, expected_revision: { type: 'integer', minimum: 1 }, client_request_id: requestId }, ['task_id', 'expected_revision', 'client_request_id'], false),
  tool('bridge_publish_team', '应用整合结果到原项目', '仅当团队明确授权回写原项目时可用：逐文件校验原项目基线后单写者应用已整合文本改动（不自动 commit/测试/安装）。', { ...managerFields, client_request_id: requestId }, ['client_request_id'], false)
];
export function scopePaths(value) {
  const source = value == null || value === '' ? ['.'] : Array.isArray(value) ? value : cleanText(value, 8000).split(/\r?\n/);
  if (source.length > 30) fail('STAFF_SCOPE_INVALID', '每名员工最多 30 项写入目录。');
  const result = [...new Set(source.map(item => cleanText(item, 4096).trim()).filter(Boolean).map(item => item.replaceAll('\\', '/').replace(/\/+$/, '')))];
  if (!result.length) return ['.'];
  if (result.some(item => item !== '.' && (item.startsWith('/') || /^[a-z]:/i.test(item) || item.split('/').some(part => ['..', '.', '.git'].includes(part))))) fail('STAFF_SCOPE_INVALID', '写入范围必须是项目内的规范相对路径，不接受绝对路径、.. 或 .git。');
  return result.includes('.') ? ['.'] : result;
}
export function employeeInput(input) {
  if (!['api', 'mcp', 'chat'].includes(input.kind)) fail('STAFF_KIND_INVALID', '员工后端必须是 api、mcp 或 chat。'); // chat-collab-20261210: chat = AllDe 主对话 Chat 作为成员
  if (typeof input.enabled !== 'boolean' || typeof input.canManage !== 'boolean') fail('STAFF_CONFIG_INVALID', '启用与经理能力必须明确选择。');
  const model = input.kind === 'api' ? modelReference(input.model) : null;
  if (input.kind === 'api' && !model) fail('STAFF_MODEL_REQUIRED', 'API员工须选择现有提供方中的真实模型引用，先用模型/API设置配置账号，不把密钥写进职位。');
  return { name: requiredText(input.name), kind: input.kind, roleId: requiredText(input.roleId, 100), model, enabled: input.enabled, canManage: input.canManage, allowedPaths: scopePaths(input.allowedPaths), allowShell: input.allowShell === true, ...memberCustomInput(input) };
}
export function integer(value, low, high, label) { if (!Number.isSafeInteger(value) || value < low || value > high) fail('STAFF_BUDGET_INVALID', label + '必须在 ' + low + '–' + high + ' 之间。'); return value; }
export function isStaffTask(id) { return typeof id === 'string' && id.startsWith(STAFF_TASK_PREFIX); }
export function taskHandleKind(id) { return isStaffTask(id) ? 'staff-job' : typeof id === 'string' && /^task_|^[0-9a-f-]{36}$/i.test(id) ? 'collaboration-task-or-card' : 'unknown'; }
export function publicEmployee(value, connection = {}) {
  return { id: value.id, name: value.name, kind: value.kind, roleId: value.roleId, model: value.model, enabled: value.enabled, canManage: value.canManage, allowedPaths: value.allowedPaths, allowShell: value.allowShell === true, ...publicMemberCustom(value), version: value.version, ...connection };
}
export const MANAGER_INSTRUCTIONS = `你是本地授权的团队经理：
1. 先用 bridge_get_team / bridge_list_employees 查真实成员与预算，按独立文件边界拆分任务并用 bridge_delegate_task 派工（禁用 bridge_create_task 绕过；API 员工由宿主执行，MCP 员工须外部主动接单）。
2. 有在途员工任务时调 bridge_wait_team 挂起等待，严禁空转；已知失败可审查后用 rework_of 重派，未知副作用必须阻塞。
3. 逐单调 bridge_read_task_result 与 bridge_read_artifact 核对真实产物后，引用本人成功回执调 bridge_review_task（经理 accept ≠ 测试通过；needs_user 汇总交用户决定）。
4. 按团队授权执行 bridge_integrate_task（冲突/超大/二进制变更阻塞，严禁强覆盖）及可选 bridge_publish_team；不自动 commit/安装/测试/启停实例，收尾前核实全部派工、审查与整合闭环。`;

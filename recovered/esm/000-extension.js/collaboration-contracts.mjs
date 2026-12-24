// Cooperative execution contracts. Model choice and task categories never grant tools.
import crypto from 'node:crypto';

export const now = () => new Date().toISOString();
export const digest = value => crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex');
export const publicAgentId = owner => 'agent_' + digest(owner).slice(0, 24);
export const EXECUTION_SCOPED_TOOLS = new Set(['read_files', 'read_image', 'find_files', 'search_files', 'list_directory', 'get_diagnostics', 'lsp', 'apply_patch', 'write_files', 'run_command', 'get_command_output', 'send_command_input', 'cancel_command']);
export function fail(code, message, details) { throw Object.assign(new Error(`${code}: ${message}`), { code, details }); }
export function cleanText(value, max = 32000) {
  if (typeof value !== 'string' || value.length > max || value.includes('\0')) fail('INVALID_TEXT', '文字无效或过长。');
  return value;
}
export function requiredText(value, max = 200) {
  const result = cleanText(value, max).trim();
  if (!result) fail('INVALID_TEXT', '文字不能为空。');
  return result;
}
export function modelReference(value) {
  if (value == null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('MODEL_REFERENCE_INVALID', '模型必须提供 vendor 和 id，不接受显示名称作为身份。');
  return { vendor: requiredText(value.vendor, 100), id: requiredText(value.id, 300) };
}
export function skillNames(value = []) {
  if (!Array.isArray(value) || value.length > 12) fail('TASK_SKILLS_INVALID', '每次任务最多选择 12 项已安装的 Skill。');
  return [...new Set(value.map(name => requiredText(name, 160)))];
}
export function turnBudget(value = 12) {
  if (!Number.isSafeInteger(value) || value < 1) fail('TASK_BUDGET_INVALID', '模型轮次必须是正整数。');
  return value;
}
export function defaultCategories() {
  return [
    ['explore', '只读调查'], ['implementation', '实现'], ['review', '审查'], ['writing', '文档']
  ].map(([id, name]) => ({ id, name, model: null, skills: [], maxTurns: 12, version: 1 }));
}
export function taskOptions(input, state, roleId) {
  const categoryId = input.category_id || (roleId === 'reviewer' ? 'review' : roleId === 'documentation' ? 'writing' : ['observer', 'planner', 'tester'].includes(roleId) ? 'explore' : 'implementation');
  if (!state.taskCategories.some(category => category.id === categoryId)) fail('TASK_CATEGORY_UNKNOWN', '类别必须来自协作页面或任务清单。');
  const isolation = input.isolation || 'auto';
  if (!['auto', 'worktree', 'single-writer', 'parallel'].includes(isolation)) fail('TASK_ISOLATION_INVALID', '隔离方式必须是 auto、worktree、single-writer 或 parallel。');
  const artifacts = input.required_artifacts || [];
  if (!Array.isArray(artifacts) || artifacts.length > 30) fail('TASK_ARTIFACTS_INVALID', '必须交付的文件最多 30 项。');
  return { categoryId, model: modelReference(input.model), skills: input.skills === undefined ? null : skillNames(input.skills), maxTurns: input.max_turns === undefined ? null : turnBudget(input.max_turns), isolation, requiredArtifacts: artifacts.map(file => requiredText(file, 4096)) };
}
export function resolveTaskRoute(task, state) {
  const category = state.taskCategories.find(item => item.id === task.categoryId);
  if (!category) fail('TASK_CATEGORY_UNKNOWN', '任务类别不存在，不能静默改用其他模型。');
  const route = { categoryId: category.id, categoryVersion: category.version, model: modelReference(task.model || category.model), skills: skillNames(task.skills ?? category.skills), maxTurns: turnBudget(task.maxTurns ?? category.maxTurns) };
  return { ...route, hash: digest(route) };
}
export const MODEL_SCHEMA = { type: 'object', properties: { vendor: { type: 'string', minLength: 1, maxLength: 100 }, id: { type: 'string', minLength: 1, maxLength: 300 } }, required: ['vendor', 'id'], additionalProperties: false };
export const TASK_OPTION_FIELDS = {
  category_id: { type: 'string', minLength: 1, maxLength: 100, description: 'Task category ID (never alters role/permissions).' },
  model: MODEL_SCHEMA,
  skills: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 160 }, maxItems: 12, description: 'Override installed/enabled skills ([] = none).' },
  max_turns: { type: 'integer', minimum: 1 },
  isolation: { type: 'string', enum: ['auto', 'worktree', 'single-writer', 'parallel'], description: 'auto uses git worktree at repo root, parallel shares workspace with file-level locks, else single-writer (not an OS sandbox).' },
  required_artifacts: { type: 'array', maxItems: 30, items: { type: 'string', minLength: 1, maxLength: 4096 }, description: 'Required files inside the task workspace.' }
};
const referenceList = { type: 'array', items: { type: 'string', minLength: 1, maxLength: 100 } };
// unlimit-2: no length/count caps on AI-written result text (summary, claims, checks, unverified, artifacts).
export const RESULT_SCHEMA = {
  type: 'object', additionalProperties: false,
  properties: {
    summary: { type: 'string', minLength: 1 },
    artifacts: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 4096 } },
    claims: { type: 'array', items: { type: 'object', properties: { text: { type: 'string', minLength: 1 }, critical: { type: 'boolean' }, evidence: referenceList }, required: ['text', 'critical', 'evidence'], additionalProperties: false } },
    checks: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', minLength: 1 }, kind: { type: 'string', enum: ['inspection', 'build', 'test'] }, status: { type: 'string', enum: ['passed', 'failed', 'not_run'] }, evidence: referenceList }, required: ['name', 'kind', 'status', 'evidence'], additionalProperties: false } },
    unverified: { type: 'array', items: { type: 'string', minLength: 1 } },
    needs_user: { type: 'array', items: { type: 'string', minLength: 1 } }
  }, required: ['summary', 'artifacts', 'claims', 'checks', 'unverified']
};
export const RESULT_INSTRUCTIONS = `最终回复必须仅为单个 JSON 对象（严禁用普通文本代替完成判定）：
{"outcome":"completed|blocked","summary":"实际完成摘要","artifacts":["实际文件路径"],"claims":[{"text":"关键事实","critical":true,"evidence":["receipt_id"]}],"checks":[{"name":"检查范围","kind":"inspection|build|test","status":"passed|failed|not_run","evidence":["receipt_id"]}],"unverified":["未验证项"],"needs_user":["需用户拍板事项"]}
规则：未跑检查填 not_run 且 evidence=[]；关键事实必须引用本次/恢复执行的真实成功回执（共识不代替证据；文件存在≠功能通过；构建≠测试）；未获授权不自动跑测试/装依赖/启停实例/git commit。`;
export function parseWorkerResult(text) {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let result;
  try { result = JSON.parse(stripped); } catch { fail('TASK_RESULT_REQUIRED', '最终回复不是结构化结果；已保留上下文，不把模型答完当作任务完成。'); }
  if (!['completed', 'blocked'].includes(result?.outcome)) fail('TASK_RESULT_REQUIRED', '结果必须声明 outcome=completed 或 blocked。');
  const { outcome, ...report } = result;
  return { outcome, report };
}
export function validateReportShape(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) fail('TASK_RESULT_REQUIRED', '提交完成必须提供结构化 result，不能只给 output。');
  const summary = requiredText(report.summary, Infinity);
  for (const key of ['artifacts', 'claims', 'checks', 'unverified']) if (!Array.isArray(report[key])) fail('TASK_RESULT_INVALID', `result.${key} 缺失。`);
  if (report.needs_user != null && !Array.isArray(report.needs_user)) fail('TASK_RESULT_INVALID', 'result.needs_user 必须是数组。');
  const refs = list => {
    if (!Array.isArray(list)) fail('TASK_EVIDENCE_INVALID', '证据必须是实际回执 ID 数组。');
    return [...new Set(list.map(value => requiredText(value, 100)))];
  };
  return {
    summary, artifacts: report.artifacts.map(value => requiredText(value, 4096)),
    claims: report.claims.map(item => {
      if (typeof item?.critical !== 'boolean') fail('TASK_RESULT_INVALID', '事实必须明确 critical 标记。');
      return { text: requiredText(item.text, Infinity), critical: item.critical, evidence: refs(item.evidence) };
    }),
    checks: report.checks.map(item => {
      if (!['inspection', 'build', 'test'].includes(item?.kind) || !['passed', 'failed', 'not_run'].includes(item?.status)) fail('TASK_RESULT_INVALID', '检查类型或状态无效。');
      return { name: requiredText(item.name, Infinity), kind: item.kind, status: item.status, evidence: refs(item.evidence) };
    }),
    unverified: report.unverified.map(value => requiredText(value, Infinity)),
    needs_user: (report.needs_user || []).map(value => requiredText(value, Infinity))
  };
}
export function evidenceAssessment(report, operations) {
  const receipts = new Map(operations.map(operation => [operation.id, operation]));
  const successful = id => { const item = receipts.get(id); return item && item.state === 'completed' && item.toolError !== true && (item.commandState == null || item.commandState === 'completed' && item.exitCode === 0) && item.partial !== true; };
  for (const claim of report.claims) {
    if (claim.evidence.some(id => !receipts.has(id))) fail('TASK_EVIDENCE_UNKNOWN', '事实引用了不存在的回执。');
    if (claim.critical && (!claim.evidence.length || !claim.evidence.every(successful))) fail('TASK_CRITICAL_EVIDENCE_REQUIRED', '关键事实即使所有模型一致，也必须有成功且范围完整的工具回执。');
  }
  for (const check of report.checks) {
    if (check.evidence.some(id => !receipts.has(id))) fail('TASK_EVIDENCE_UNKNOWN', '检查引用了不存在的回执。');
    if (check.status === 'not_run' && check.evidence.length) fail('TASK_CHECK_INVALID', '未运行检查不应引用已执行回执。');
    if (check.status !== 'not_run' && !check.evidence.length) fail('TASK_CHECK_EVIDENCE_REQUIRED', '已执行检查必须引用真实回执。');
    if (check.status === 'passed' && !check.evidence.every(successful)) fail('TASK_CHECK_NOT_PASSED', '失败、部分成功、未知或仍运行的回执不能证明检查通过。');
    if (check.status !== 'not_run' && ['build', 'test'].includes(check.kind) && !check.evidence.some(id => { const receipt = receipts.get(id); return ['run_command', 'get_command_output'].includes(receipt?.name) && receipt.purpose === check.kind && receipt.commandState !== 'running' && receipt.commandState != null && (check.status !== 'passed' || receipt.exitCode === 0); })) fail('TASK_CHECK_COMMAND_REQUIRED', '构建或测试必须引用对应类型的真实终态命令回执；通过还要求退出码为 0。无法识别的任意 Shell 或复合命令不认证为测试/构建，不能用 echo 或阅读文件充数。');
  }
  const executed = report.checks.filter(check => check.status !== 'not_run');
  return {
    validationState: executed.some(check => check.status === 'failed') ? 'failed' : !executed.length ? 'unverified' : report.unverified.length || report.checks.some(check => check.status !== 'passed') ? 'partial' : 'verified',
    validationScope: executed.filter(check => check.status === 'passed').map(check => check.name),
    testsRun: report.checks.some(check => check.kind === 'test' && check.status !== 'not_run'),
    testsPassed: report.checks.some(check => check.kind === 'test') && report.checks.filter(check => check.kind === 'test').every(check => check.status === 'passed')
  };
}

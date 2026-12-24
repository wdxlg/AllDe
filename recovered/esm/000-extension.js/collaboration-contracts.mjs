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
function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { const parsed = JSON.parse(stripped); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed; } catch {}
  const blocks = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map(m => m[1].trim()).reverse();
  for (const block of blocks) {
    try { const parsed = JSON.parse(block); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed; } catch {}
  }
  let depth = 0, start = -1, inStr = false, esc = false, candidate = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '{') { if (depth === 0) start = i; depth++; }
    else if (ch === '}') {
      depth--;
      if (depth === 0 && start >= 0) {
        try { const parsed = JSON.parse(raw.slice(start, i + 1)); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) candidate = parsed; } catch {}
        start = -1;
      }
    }
  }
  return candidate;
}
export function parseWorkerResult(text, options = {}) {
  const raw = String(text || '').trim();
  let result = extractJsonObject(raw);
  if (!result) {
    if (options.allowTextFallback && raw) {
      return { outcome: 'completed', report: { summary: raw.slice(0, 8000), artifacts: [], claims: [], checks: [], unverified: ['模型以自然语言汇报，未附带结构化 JSON 结果'], needs_user: [] }, fallbackFromText: true };
    }
    fail('TASK_RESULT_REQUIRED', '最终回复不是结构化结果；已保留上下文，不把模型答完当作任务完成。');
  }
  const outcome = ['completed', 'blocked'].includes(result.outcome) ? result.outcome : (result.blocked === true || result.status === 'blocked' ? 'blocked' : 'completed');
  const { outcome: _o, ...rest } = result;
  const report = {
    summary: typeof rest.summary === 'string' && rest.summary.trim() ? rest.summary : (raw.slice(0, 8000) || '已完成执行。'),
    artifacts: Array.isArray(rest.artifacts) ? rest.artifacts : [],
    claims: Array.isArray(rest.claims) ? rest.claims : [],
    checks: Array.isArray(rest.checks) ? rest.checks : [],
    unverified: Array.isArray(rest.unverified) ? rest.unverified : [],
    needs_user: Array.isArray(rest.needs_user) ? rest.needs_user : []
  };
  return { outcome, report };
}
export function validateReportShape(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) fail('TASK_RESULT_REQUIRED', '提交完成必须提供结构化 result，不能只给 output。');
  const summary = requiredText(report.summary, Infinity);
  const refs = list => {
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter(v => typeof v === 'string' && v.trim()).map(value => value.trim().slice(0, 100)))];
  };
  return {
    summary,
    artifacts: (Array.isArray(report.artifacts) ? report.artifacts : []).filter(v => typeof v === 'string' && v.trim()).map(value => cleanText(value, 4096).trim()),
    claims: (Array.isArray(report.claims) ? report.claims : []).filter(item => item && typeof item.text === 'string' && item.text.trim()).map(item => ({
      text: cleanText(item.text, Infinity).trim(),
      critical: typeof item.critical === 'boolean' ? item.critical : false,
      evidence: refs(item.evidence)
    })),
    checks: (Array.isArray(report.checks) ? report.checks : []).filter(item => item && typeof item.name === 'string' && item.name.trim()).map(item => ({
      name: cleanText(item.name, Infinity).trim(),
      kind: ['inspection', 'build', 'test'].includes(item.kind) ? item.kind : 'inspection',
      status: ['passed', 'failed', 'not_run'].includes(item.status) ? item.status : 'not_run',
      evidence: refs(item.evidence)
    })),
    unverified: (Array.isArray(report.unverified) ? report.unverified : []).filter(v => typeof v === 'string' && v.trim()).map(value => cleanText(value, Infinity).trim()),
    needs_user: (Array.isArray(report.needs_user) ? report.needs_user : []).filter(v => typeof v === 'string' && v.trim()).map(value => cleanText(value, Infinity).trim())
  };
}
export function evidenceAssessment(report, operations) {
  const receipts = new Map(operations.map(operation => [operation.id, operation]));
  const successful = id => { const item = receipts.get(id); return item && item.state === 'completed' && item.toolError !== true && (item.commandState == null || item.commandState === 'completed' && item.exitCode === 0) && item.partial !== true; };
  const noteUnverified = msg => { if (msg && !report.unverified.includes(msg)) report.unverified.push(msg); };
  for (const claim of report.claims) {
    claim.evidence = claim.evidence.filter(id => receipts.has(id));
    if (claim.critical && (!claim.evidence.length || !claim.evidence.every(successful))) {
      claim.critical = false;
      noteUnverified('未完整举证的声明：' + claim.text.slice(0, 120));
    }
  }
  for (const check of report.checks) {
    check.evidence = check.evidence.filter(id => receipts.has(id));
    if (check.status === 'not_run') { check.evidence = []; continue; }
    if (!check.evidence.length) { check.status = 'not_run'; noteUnverified('未附带有效回执的检查：' + check.name); continue; }
    if (check.status === 'passed' && !check.evidence.every(successful)) {
      const hadErr = check.evidence.some(id => { const r = receipts.get(id); return r?.toolError === true || (r?.exitCode != null && r.exitCode !== 0); });
      check.status = hadErr ? 'failed' : 'not_run';
      if (check.status === 'not_run') check.evidence = [];
      noteUnverified('检查回执未完整通过：' + check.name);
      continue;
    }
    if (['build', 'test'].includes(check.kind)) {
      const hasStrictCmd = check.evidence.some(id => { const receipt = receipts.get(id); return ['run_command', 'get_command_output'].includes(receipt?.name) && receipt.purpose === check.kind && receipt.commandState !== 'running' && receipt.commandState != null && (check.status !== 'passed' || receipt.exitCode === 0); });
      if (!hasStrictCmd) {
        const hasAnyCmd = check.evidence.some(id => { const receipt = receipts.get(id); return ['run_command', 'get_command_output'].includes(receipt?.name) && receipt.commandState !== 'running' && receipt.commandState != null && (check.status !== 'passed' || receipt.exitCode === 0); });
        if (hasAnyCmd) {
          noteUnverified(`命令检查（非标准${check.kind === 'test' ? '测试' : '构建'}框架）：${check.name}`);
          check.kind = 'inspection';
        } else {
          check.status = 'not_run'; check.evidence = [];
          noteUnverified('缺少对应终态命令回执的检查：' + check.name);
        }
      }
    }
  }
  const executed = report.checks.filter(check => check.status !== 'not_run');
  return {
    validationState: executed.some(check => check.status === 'failed') ? 'failed' : !executed.length ? 'unverified' : report.unverified.length || report.checks.some(check => check.status !== 'passed') ? 'partial' : 'verified',
    validationScope: executed.filter(check => check.status === 'passed').map(check => check.name),
    testsRun: report.checks.some(check => check.kind === 'test' && check.status !== 'not_run'),
    testsPassed: report.checks.some(check => check.kind === 'test') && report.checks.filter(check => check.kind === 'test').every(check => check.status === 'passed')
  };
}

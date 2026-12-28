// Separate, lazy staff ledger. Ordinary rules reads never load or migrate this file.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { withResourceLocks } from './concurrency-runtime.mjs';
import { CollaborationRuntime, validateCollaborationState, capCollaborationState, COLLAB_HARD_MESSAGES, isActiveSingleWriter } from './collaboration-runtime.mjs';
import { now, fail, publicAgentId } from './collaboration-contracts.mjs';
import { STAFF_FORMAT, STAFF_SCHEMA, STAFF_TASK_PREFIX } from './collaboration-staff-contracts.mjs';

const MAX_BYTES = 16 * 1024 * 1024;
const mutable = new Set(['tasks', 'messages', 'messageSequence', 'events', 'revision', 'staffRuns']);
function empty() { return { format: STAFF_FORMAT, schemaVersion: STAFF_SCHEMA, revision: 1, employees: [], runs: [], tasks: [], messages: [], messageSequence: 0, events: [] }; }
function envelope(state) { return JSON.stringify(Object.fromEntries(Object.entries(state).filter(([key]) => !mutable.has(key)))); }
/* hark-r5-staff-limits-20261129: 数量上限不再让账本「读不出来」。未完成的团队/任务不能被裁掉（capStaffState 只删已完成的），
 * 超过 100 个未完成团队时原来 valid() 直接抛错，连读取都失败、所有团队界面和任务一起瘫痪。现在：读取不按数量拒绝；写入时只拒绝
 * 「让超限的列表继续变长」的那一次（比如再建新团队），其他写入（推进、结束、删除旧团队）照常，数量回落后自然恢复。 */
const STAFF_MAX = { employees: 64, runs: 100, tasks: 500, messages: COLLAB_HARD_MESSAGES, events: 200 };
export function staffCounts(data) { return Object.fromEntries(Object.keys(STAFF_MAX).map(key => [key, Array.isArray(data?.[key]) ? data[key].length : 0])); }
function valid(data, before = null) {
  if (data?.format !== STAFF_FORMAT || data.schemaVersion !== STAFF_SCHEMA) fail('STAFF_SCHEMA_UNSUPPORTED', '员工账本格式不支持；不会改动或重置共享规则库。');
  for (const [key, max] of Object.entries(STAFF_MAX)) {
    if (!Array.isArray(data[key])) fail('STAFF_DATA_INVALID', '员工账本字段无效：' + key);
    if (before && data[key].length > max && data[key].length > (before[key] ?? 0)) fail('STAFF_LIMIT_REACHED', `员工账本「${key}」已达到保留上限 ${max}（未完成的记录不会被自动删除）；请先结束或删除不再需要的团队/任务后再新建。`);
  }
  if (!Number.isSafeInteger(data.revision) || !Number.isSafeInteger(data.messageSequence)) fail('STAFF_DATA_INVALID', '员工账本版本无效。');
  for (const key of ['employees', 'runs', 'tasks']) if (new Set(data[key].map(item => item?.id)).size !== data[key].length) fail('STAFF_DATA_INVALID', '员工账本 ID 重复。');
  for (const employee of data.employees) if (!/^employee_[a-f0-9-]{36}$/.test(employee.id) || !['api', 'mcp', 'chat'].includes(employee.kind) || !Number.isSafeInteger(employee.version) || !Array.isArray(employee.allowedPaths)) fail('STAFF_DATA_INVALID', '员工配置无效。');
  for (const run of data.runs) if (!/^team_[a-f0-9-]{36}$/.test(run.id) || !Array.isArray(run.memberIds) || !Number.isSafeInteger(run.version) || !Number.isSafeInteger(run.nativeRequests) || !Array.isArray(run.integrations)) fail('STAFF_DATA_INVALID', '团队记录无效。');
  for (const task of data.tasks) if (!task.id.startsWith(STAFF_TASK_PREFIX) || !data.runs.some(run => run.id === task.staff?.runId) || !data.employees.some(employee => employee.id === task.staff?.employeeId)) fail('STAFF_DATA_INVALID', '团队任务或员工引用无效。');
  return data;
}
/** hark-r3-20261129: keep the staff ledger inside the limits valid() enforces, the same way capCollaborationState does for
 *  the shared state — otherwise once messages/runs/tasks reach the cap every write fails and team jobs stall.
 *  Only finished history is dropped: oldest completed teams (with their tasks) that hold no ownership, no unknown side
 *  effects and no unreconciled integration; unread messages are kept as long as possible (capCollaborationState). */
const STAFF_LIMITS = { runs: 100, tasks: 500, messages: 1000, events: 200 };
function staffRunRemovable(data, run, allowEmptyDraft = false) {
  if (allowEmptyDraft && run?.phase === 'draft') {
    return !(run.integrations || []).length && !data.tasks.some(task => task.staff?.runId === run.id);
  }
  if (run?.phase !== 'completed') return false;
  if ((run.integrations || []).some(item => ['issued', 'unknown', 'partial'].includes(item?.state) && !item.reconciled)) return false;
  return !data.tasks.some(task => task.staff?.runId === run.id && (task.owner || task.status === 'running' || task.status === 'queued' || (task.attempts || []).some(attempt => (attempt?.operations || []).some(op => op?.state === 'issued' || op?.state === 'unknown'))));
}
export function capStaffState(data) {
  if (!data || typeof data !== 'object') return data;
  capCollaborationState(data);
  if (Array.isArray(data.events) && data.events.length > STAFF_LIMITS.events) data.events = data.events.slice(-STAFF_LIMITS.events);
  if (!Array.isArray(data.runs) || !Array.isArray(data.tasks)) return data;
  const stamp = run => Date.parse(run.updatedAt || run.createdAt || '') || 0;
  while (data.runs.length > STAFF_LIMITS.runs || data.tasks.length > STAFF_LIMITS.tasks) {
    const victim = (data.runs.filter(run => staffRunRemovable(data, run, false)).sort((a, b) => stamp(a) - stamp(b))[0])
      || (data.runs.length > STAFF_LIMITS.runs ? data.runs.filter(run => staffRunRemovable(data, run, true)).sort((a, b) => stamp(a) - stamp(b))[0] : null);
    if (!victim) break;
    data.runs = data.runs.filter(run => run !== victim);
    const gone = new Set(data.tasks.filter(task => task.staff?.runId === victim.id).map(task => task.id));
    data.tasks = data.tasks.filter(task => !gone.has(task.id));
    for (const task of data.tasks) if (Array.isArray(task.dependencies)) task.dependencies = task.dependencies.filter(id => !gone.has(id));
    data.trimmedRuns = (Number.isSafeInteger(data.trimmedRuns) ? data.trimmedRuns : 0) + 1;
  }
  return data;
}
export class StaffStore {
  constructor(parent) { this.parent = parent; this.directory = path.join(parent.directory, 'staff'); this.file = path.join(this.directory, 'employees-and-teams.v1.json'); this.seen = false; this._readCache = null; }
  _readCached() {
    try {
      const dirSt = fs.lstatSync(this.directory);
      const fileSt = fs.lstatSync(this.file, { bigint: true });
      if (dirSt.isSymbolicLink() || fileSt.isSymbolicLink()) fail('STAFF_DATA_LINK', '员工账本不能是链接。');
      const statKey = `${fileSt.mtimeNs}:${fileSt.size}:${fileSt.ino}`;
      if (this._readCache && this._readCache.key === statKey) return this._readCache.data;
      const bytes = fs.readFileSync(this.file); if (bytes.length > MAX_BYTES) fail('STAFF_DATA_TOO_LARGE', '员工账本超过 16 MiB，不截断或重置。');
      let data; try { data = JSON.parse(bytes.toString('utf8')); } catch { fail('STAFF_DATA_INVALID', '员工账本 JSON 无法解析，保留原文件。'); }
      capStaffState(data); valid(data); this.seen = true;
      this._readCache = { key: statKey, data };
      return data;
    } catch (error) { if (error.code === 'ENOENT' && !this.seen) { this._readCache = null; return empty(); } if (error.code === 'ENOENT') fail('STAFF_DATA_MISSING', '使用中的员工账本已缺失；不重置或重放任务。'); throw error; }
  }
  readPeek() {
    return this._readCached();
  }
  read() {
    return structuredClone(this._readCached());
  }
  async mutate(kind, action) {
    const value = await withResourceLocks([this.parent.file, this.file], async () => {
      const data = this.read(), before = staffCounts(data), result = await action(data); data.revision++; data.events.push({ id: crypto.randomUUID(), kind, at: now() }); data.events = data.events.slice(-200); capStaffState(data); valid(data, before);
      if (Buffer.byteLength(JSON.stringify(data)) > MAX_BYTES) fail('STAFF_DATA_TOO_LARGE', '员工账本达到 16 MiB；请明确归档，不自动删除历史。');
      await this.parent.atomic(this.file, data); this._readCache = null; this.seen = true; return result;
    });
    this.parent.emit(kind.startsWith('staff')?kind:'staff-'+kind); return value;
  }
}
export function createStaffFacade(parent, staff) {
  // Reuse the existing execution engine without writing team jobs into the shared rules JSON.
  const facade = Object.assign(Object.create(Object.getPrototypeOf(parent)), parent);
  /* hark-r5-ack-shared-20261129: Object.assign 只拷贝了创建那一刻的属性；规则/任务确认记录（issued、acknowledged、ackTaskHashes、
     takeoverWorkspaces）有的是之后才懒创建的，团队那份和主库各存一份、互相看不到。这里改成直接读写主库的同一份。 */
  for (const key of ['issued', 'acknowledged', 'ackTaskHashes', 'takeoverWorkspaces']) Object.defineProperty(facade, key, { configurable: true, enumerable: true, get: () => key === 'takeoverWorkspaces' ? parent[key] : (parent[key] ??= new Map()), set: value => { parent[key] = value; } });
  facade.file = staff.store.file; facade.taskIdPrefix = STAFF_TASK_PREFIX; facade.staffRegistry = staff; facade.isStaffService = true;
  facade.readPeek = () => join(staff.store.readPeek(), true);
  facade.read = () => join(staff.store.read(), false);
  function join(data, readOnly = false) {
    const base = readOnly && typeof parent.readPeek === 'function' ? parent.readPeek() : parent.read(), agents = { ...base.agents };
    for (const [owner, binding] of staff.bindings) {
      const employee = data.employees.find(item => item.id === binding.employeeId);
      if (employee) agents[publicAgentId(owner)] = { id: publicAgentId(owner), name: employee.name, roleId: employee.enabled ? employee.roleId : 'observer', kind: employee.kind, employeeId: employee.id };
    }
    return { ...base, tasks: data.tasks, messages: data.messages, messageSequence: data.messageSequence, events: data.events, revision: data.revision, agents, staffRuns: data.runs, staffEmployees: data.employees };
  }
  facade.mutate = (kind, action) => staff.store.mutate(kind, async data => {
    const state = join(data), before = envelope(state), value = await action(state);
    if (envelope(state) !== before) fail('STAFF_RULES_IMMUTABLE', '团队执行不允许改写共享职位、规则、绑定或模型配置。');
    capCollaborationState(state); validateCollaborationState(state);
    for (const key of ['tasks', 'messages', 'messageSequence', 'events']) data[key] = state[key]; data.runs = state.staffRuns;
    return value;
  });
  facade.currentMcpConnections=()=>parent.currentMcpConnections();
  facade.sourceIdentityFor=owner=>parent.sourceIdentityFor(owner);
  facade.sourceIdentityById=id=>parent.sourceIdentityById(id);
  facade.registerWorkspace = (...args) => parent.registerWorkspace(...args);
  facade.forCaller = () => facade;
  facade.collaboration = new CollaborationRuntime(facade);
  facade.collaboration.contextRoot = path.join(parent.directory, 'staff', 'executions');
  facade.collaboration.worktreeHome = parent.directory + '-staff-worktrees';
  facade.supplementalWriterTasks = () => parent.read().tasks;
  facade.beforeClaimTask = (task, owner, state) => staff.beforeClaim(task, owner, state);
  facade.adjustWorkspacePlan = (task, plan) => task.staff?.manager && plan.mode === 'single-writer' ? { ...plan, mode: 'read-only', reason: '经理在单写者项目中只协调与核对；员工串行写入，不让经理长期占用写者。' } : plan;
  facade.beforeModelRequest = (task, owner, state) => staff.beforeModelRequest(task, owner, state);
  facade.assertTaskPaths = (task, name, args, readOnly) => staff.assertPaths(task, name, args, readOnly);
  facade.allowEmptyDelivery = (task, owner) => task.staff?.publication === true && task.staff.noFileChanges === true && staff.bindings.get(owner)?.internalPublication === true;
  facade.prepareTaskDelivery=(task,artifacts)=>staff.prepareDelivery(task,artifacts);
  facade.finalizeTaskDelivery=(task,delivery)=>staff.finalizeDelivery(task,delivery);
  facade.beforeTaskCompletion = (task, owner, state) => staff.beforeComplete(task, owner, state);
  facade.decorateReceipt = (receipt, name, args) => { if (['bridge_read_task_result', 'bridge_read_artifact'].includes(name)) receipt.sourceTaskId = args.task_id; };
  facade.recordControlTool = name => ['bridge_read_task_result', 'bridge_read_artifact'].includes(name);
  facade.decorateNewTask = (task, input, owner, state, allocation) => staff.decorateTask(task, input, owner, state, allocation);
  facade.beforeNativeRun = (owner, task, entry) => staff.bindNative(owner, task, entry);
  facade.afterNativeRun = owner => staff.unbindNative(owner);
  facade.isManagerTask = task => task.staff?.manager === true;
  facade.queueBlocked = (task, entry, state) => { const others=[...state.tasks,...parent.read().tasks];if(state.tasks.some(other=>other.id!==task.id&&other.owner&&other.staff.employeeId===task.staff.employeeId))return true;if(task.dependencies.some(id=>state.tasks.find(other=>other.id===id)?.staff.review?.decision!=='accept'))return true;if(entry.waitingWriter){return others.some(other=>other.id!==task.id&&other.workspaceId===task.workspaceId&&isActiveSingleWriter(other));}return false; };
  facade.authorizeWorkerEntries = (entries, resume) => staff.authorizeEntries(entries, resume);
  facade.workerInstructions = (task, owner) => staff.instructions(task, owner);
  // member-custom: the employee record behind a team job (personal prompt, tool/write limits, model params, fallback model).
  facade.memberForTask = task => { try { return task?.staff?.employeeId ? staff.employee(staff.store.read(), task.staff.employeeId) : null; } catch { return null; } };
  facade.allowNativeTool = (name, task) => staff.allowNativeTool(name, task);
  facade.nativeToolDefinition = (tool, task) => staff.nativeToolDefinition(tool, task);
  facade.nativeToolInput = (name, input, task, lease, callId) => staff.nativeToolInput(name, input, task, lease, callId);
  facade.waitForTeam = (task, owner, lease, signal) => staff.waitForTeam(task, owner, lease, signal);
  const originalHandle = parent.handleTool;
  facade.handleTool = async (name, args, owner, extra = {}) => {
    if(name==='bridge_join_collaboration')return {content:[{type:'text',text:JSON.stringify(staff.infoFor(owner))}],structuredContent:staff.infoFor(owner)};
    if(name==='bridge_update_task'&&args.status==='blocked'){const filled=facade.collaboration.fillTaskHandles(name,args,owner);let value=await facade.updateTask(filled.args,owner);if(filled.normalized.length)value={...value,normalized:filled.normalized};return {content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value};}
    // Either handle kind: an ordinary collaboration task ID is resolved in the shared rules store.
    if(name==='bridge_get_execution'&&typeof args?.task_id==='string'&&!args.task_id.startsWith(STAFF_TASK_PREFIX)&&parent.read().tasks.some(task=>task.id===args.task_id))return originalHandle.call(parent, name, args, owner, extra);
    if (name === 'bridge_create_task') fail('STAFF_ASSIGNMENT_REQUIRED', '团队任务必须用 bridge_delegate_task 指定员工与稳定请求键。');
    const result = await originalHandle.call(facade, name, args, owner, extra);
    if (name === 'bridge_get_collaboration') {
      const extra = staff.infoFor(owner), allowed = new Set(extra.runs.map(run => run.id)); result.structuredContent.tasks = result.structuredContent.tasks.filter(task => allowed.has(task.staff?.runId)); result.structuredContent.staff = extra; result.content = [{ type: 'text', text: JSON.stringify(result.structuredContent, null, 2) }];
    }
    return result;
  };
  facade.role = (owner, state = facade.read()) => { const role = parent.role.call(facade, owner, state), binding = staff.bindings.get(owner), employee = binding && state.staffEmployees.find(item => item.id === binding.employeeId); return role && employee ? { ...role, instructions: role.instructions + '\n当前员工：' + employee.name + ' (' + employee.id + ')；写入目录：' + employee.allowedPaths.join('、') + '；Shell：' + (employee.allowShell ? '明确启用，非OS沙箱' : '未启用') + '。员工仍须领取实际分配的团队任务；不能靠名称、API或模型选择提权。' } : role; };
  facade.readOnlyOperation = (name, args) => staff.isReadTool(name) || parent.readOnlyOperation(name, args);
  facade.guard = async (name, args, owner) => { staff.guardCall(name, args, owner); return parent.guard.call(facade, name, args, owner); };
  return facade;
}

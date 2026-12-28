// Recovered JavaScript implementation; original TS types are not recovered.
// Artifact: resources/app/extensions/allde/dist/extension.js
// Original module marker: src/bridge-coordination-validation.ts
import { init_define_ALLDE_BUILD_INFO } from "./module-0000.mjs";


// src/bridge-coordination-validation.ts
init_define_ALLDE_BUILD_INFO();

function asRecord2(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

const TODO_STATUS_ALIASES = {
  pending: "pending",
  todo: "pending",
  not_started: "pending",
  "not-started": "pending",
  open: "pending",
  queued: "pending",
  waiting: "pending",
  in_progress: "in_progress",
  "in-progress": "in_progress",
  inprogress: "in_progress",
  active: "in_progress",
  doing: "in_progress",
  running: "in_progress",
  started: "in_progress",
  completed: "completed",
  complete: "completed",
  done: "completed",
  finished: "completed",
  success: "completed"
};

function normalizeTodoStatus(status, scope) {
  const key = typeof status === "string" ? status.trim().toLowerCase() : "";
  const mapped = TODO_STATUS_ALIASES[key];
  if (!mapped) {
    throw new Error(`${scope}.status must be pending, in_progress, or completed.`);
  }
  return mapped;
}

function assertTodoStatus(status, scope) {
  normalizeTodoStatus(status, scope);
}

function assertSingleInProgress(todos, toolName) {
  let seenInProgress = false;
  for (const todo of todos) {
    if (todo.status === "in_progress") {
      if (seenInProgress) todo.status = "pending";
      else seenInProgress = true;
    }
  }
}

function parseBridgeTodos(value, maxTodos) {
  const input = asRecord2(value);
  if (!Array.isArray(input.todos)) throw new Error("set_todos.todos must be an array.");
  const rawTodos = input.todos.slice(0, maxTodos);
  const seen = /* @__PURE__ */ new Set();
  const todos = rawTodos.map((raw, index) => {
    const item = asRecord2(raw);
    let id = typeof item.id === "string" ? item.id.trim().slice(0, 80) : (typeof item.id === "number" ? String(item.id) : "");
    if (!id) {
      let n = index + 1;
      while (seen.has(`s${n}`)) n += 1;
      id = `s${n}`;
    } else if (seen.has(id)) {
      let suffix = 2;
      const base = id.slice(0, 74);
      while (seen.has(`${base}_${suffix}`)) suffix += 1;
      id = `${base}_${suffix}`;
    }
    seen.add(id);
    const rawTitle = typeof item.title === "string" ? item.title.trim() : (typeof item.step === "string" ? item.step.trim() : "");
    const title = rawTitle.slice(0, 400);
    if (!title) throw new Error(`set_todos.todos[${index}].title must be 1-400 characters.`);
    const status = normalizeTodoStatus(item.status ?? "pending", `set_todos.todos[${index}]`);
    return { id, title, status };
  });
  assertSingleInProgress(todos, "set_todos");
  return todos;
}

function parseBridgePlan(value, maxTodos) {
  const input = asRecord2(value);
  if (!Array.isArray(input.plan)) throw new Error("update_plan.plan must be an array.");
  const rawPlan = input.plan.slice(0, maxTodos);
  const todos = rawPlan.map((raw, index) => {
    const item = asRecord2(raw);
    const rawTitle = typeof item.step === "string" ? item.step.trim() : (typeof item.title === "string" ? item.title.trim() : "");
    const title = rawTitle.slice(0, 400);
    if (!title) {
      throw new Error(`update_plan.plan[${index}].step must be 1-400 characters.`);
    }
    const status = normalizeTodoStatus(item.status ?? "pending", `update_plan.plan[${index}]`);
    return {
      id: `plan-${index + 1}`,
      title,
      status
    };
  });
  assertSingleInProgress(todos, "update_plan");
  return todos;
}

function parseBridgeProgress(value, todos) {
  const input = asRecord2(value);
  const message2 = (typeof input.message === "string" ? input.message.trim() : "").slice(0, 2e3);
  if (!message2) throw new Error("report_progress.message must be a non-empty string.");
  const phase = typeof input.phase === "string" ? input.phase.trim().slice(0, 160) : void 0;
  let percent;
  if (input.percent !== void 0 && input.percent !== null && input.percent !== "") {
    const parsed = typeof input.percent === "number" ? input.percent : Number(String(input.percent).trim());
    if (!Number.isFinite(parsed)) {
      throw new Error("report_progress.percent must be an integer from 0 to 100.");
    }
    percent = Math.max(0, Math.min(100, Math.round(parsed)));
  }
  const requestedTodoId = typeof input.todo_id === "string" ? input.todo_id.trim() : "";
  let linkedTodo;
  if (requestedTodoId) {
    linkedTodo = todos.find((todo) => todo.id === requestedTodoId) ?? todos.find((todo) => todo.status === "in_progress");
  } else {
    linkedTodo = todos.find((todo) => todo.status === "in_progress");
  }
  return { message: message2, phase, percent, linkedTodo };
}
export { asRecord2, assertTodoStatus, assertSingleInProgress, parseBridgeTodos, parseBridgePlan, parseBridgeProgress };

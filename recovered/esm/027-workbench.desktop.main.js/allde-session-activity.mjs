// One message clock for live sessions, stored transcripts and Workspace Hub frames.
// File mtime, snapshot arrival and model hydration are not conversation activity.
const time = value => Number.isFinite(value) && value > 0 ? value : 0;

export function sessionTiming(created, started, replied, completed, pending = false) {
  const lastRequestStarted = time(started) || void 0;
  const lastRequestEnded = pending ? void 0 : time(completed) || time(replied) || void 0;
  const activity = Math.max(lastRequestStarted || 0, lastRequestEnded || 0);
  return { created: time(created) || activity, lastRequestStarted, lastRequestEnded, updated: activity || time(created) };
}

export function displayModelLabel(...values) {
  for (const value of values) {
    if (typeof value !== 'string') continue;
    let label = value.trim();
    // Only strip provider namespaces, not arbitrary punctuation in custom names.
    label = label.replace(/^(?:.*[/.])?(?:(?:managed|group)-[^:]+|[a-f\d]{16}(?:-\d+)?)::/i, '');
    if (/%[a-f\d]{2}/i.test(label)) {
      try { label = decodeURIComponent(label); } catch { continue; }
    }
    label = label.replace(/\s+/g, ' ').trim();
    if (!label || /[\u0000-\u001f\ufffd]/.test(label) || /^(?:[a-f\d]{16,}|[a-f\d-]{36})(?:-\d+)?$/i.test(label)) continue;
    return label.slice(0, 220);
  }
}

export function sessionModelLabel(selected, last, fallback) {
  return displayModelLabel(selected?.metadata?.name, last?.modelMetadata?.name, fallback,
    selected?.metadata?.id, selected?.identifier, last?.modelId);
}

export function snapshotActivity(data, pending, previous, fallbackDate) {
  const last = Array.isArray(data.requests) ? data.requests.at(-1) : void 0;
  const state = last?.modelState?.value;
  const timing = sessionTiming(data.creationDate || previous?.timing?.created, last?.timestamp,
    last?.responseTimestamp, last?.modelState?.completedAt, pending);
  if (!timing.updated) timing.updated = timing.created = time(previous?.lastMessageDate) || time(data.lastMessageDate) || time(fallbackDate);
  const sameTurn = last?.requestId && previous?.ocLastRequestId
    ? last.requestId === previous.ocLastRequestId
    : timing.lastRequestStarted && timing.lastRequestStarted === previous?.timing?.lastRequestStarted;
  const prior = sameTurn && previous?.lastResponseState;
  const error = last?.result?.errorDetails || last?.responseErrorDetails;
  const lastResponseState = pending ? 0 : state === 2 || last?.isCanceled || error?.code === 'canceled' ? 2
    : error || state === 3 ? 3 : state === 1 ? 1 : prior || 1;
  return {
    timing, lastMessageDate: timing.updated, lastResponseState, ocLastRequestId: last?.requestId,
    ocModelLabel: sessionModelLabel(data.inputState?.selectedModel, last,
      data.ocModelLabel || (sameTurn || !last?.modelId ? previous?.ocModelLabel : void 0))
  };
}

// An older frame must not replace a newer turn, even when saved more recently.
// Old indexes conflated start/end with file times: allow the transcript to repair
// those when the request itself matches, not by taking max(old, incoming).
export function olderActivity(next, previous) {
  if (!previous) return false;
  const start = next.timing?.lastRequestStarted;
  const oldStart = previous.timing?.lastRequestStarted;
  if (next.ocLastRequestId && !previous.ocLastRequestId && start && oldStart) {
    if (start === oldStart) return false;
    // Previous Hub indexes used the same last-message value for BOTH ends.
    if (oldStart === previous.timing.lastRequestEnded && next.lastMessageDate === oldStart) return false;
  }
  if (start && oldStart && start !== oldStart) return start < oldStart;
  return next.lastMessageDate < previous.lastMessageDate;
}

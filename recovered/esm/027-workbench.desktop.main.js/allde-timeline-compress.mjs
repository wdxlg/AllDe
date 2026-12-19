// AllDe Antigravity-style Prompt Timeline Compression & In-Place Expansion
// Shared across workbench.desktop.main.js and sessions.desktop.main.js via sync-shared.cjs.

const WEEKDAYS_ZH = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const SYNTHETIC_TURN_STEP_MS = 120_000;
const MIN_PLAUSIBLE_TS = 946_684_800_000; // 2000-01-01T00:00:00Z

function pad2(n) {
  return n < 10 ? `0${n}` : String(n);
}

export function isSameLocalDay(tsA, tsB) {
  if (!tsA || !tsB) return true;
  const a = new Date(tsA);
  const b = new Date(tsB);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function formatTurnClock(ts, multiDay = false) {
  if (!Number.isFinite(ts) || ts <= 0) return "";
  const d = new Date(ts);
  const hm = `${d.getHours()}:${pad2(d.getMinutes())}`;
  if (!multiDay) return hm;
  return `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

export function formatClusterTimeRange(startTs, endTs, now = Date.now()) {
  if (!Number.isFinite(startTs) || startTs <= 0) {
    return "合并对话";
  }
  const safeEnd = Number.isFinite(endTs) && endTs >= startTs ? endTs : startTs;
  const s = new Date(startTs);
  const e = new Date(safeEnd);
  const n = new Date(Number.isFinite(now) && now > 0 ? now : Date.now());
  const sHM = `${s.getHours()}:${pad2(s.getMinutes())}`;
  const eHM = `${e.getHours()}:${pad2(e.getMinutes())}`;

  if (isSameLocalDay(startTs, safeEnd)) {
    const yearPrefix = s.getFullYear() !== n.getFullYear() ? `${s.getFullYear()}年` : "";
    const dayLabel = `${yearPrefix}${s.getMonth() + 1}月${s.getDate()}日${WEEKDAYS_ZH[s.getDay()]}`;
    return sHM === eHM ? `${dayLabel}, ${sHM}` : `${dayLabel}, ${sHM} \u2013 ${eHM}`;
  }

  if (s.getFullYear() === e.getFullYear() && s.getFullYear() === n.getFullYear()) {
    return `${s.getMonth() + 1}月${s.getDate()}日${WEEKDAYS_ZH[s.getDay()]} ${sHM} \u2013 ${e.getMonth() + 1}月${e.getDate()}日${WEEKDAYS_ZH[e.getDay()]} ${eHM}`;
  }

  return `${s.getFullYear()}年${s.getMonth() + 1}月${s.getDate()}日 \u2013 ${e.getFullYear()}年${e.getMonth() + 1}月${e.getDate()}日`;
}

export function normalizePromptTimestamps(prompts, now = Date.now()) {
  const n = prompts.length;
  if (n === 0) return [];
  const raw = prompts.map((p) => {
    const t = Number(p?.timestamp);
    return Number.isFinite(t) && t >= MIN_PLAUSIBLE_TS ? t : 0;
  });

  const hasAnyValid = raw.some((t) => t > 0);
  if (!hasAnyValid) {
    const base = (Number.isFinite(now) && now > 0 ? now : Date.now()) - n * SYNTHETIC_TURN_STEP_MS;
    return prompts.map((_, i) => base + i * SYNTHETIC_TURN_STEP_MS);
  }

  const out = raw.slice();
  let firstValid = out.findIndex((t) => t > 0);
  for (let i = firstValid - 1; i >= 0; i--) {
    out[i] = Math.max(1, out[i + 1] - SYNTHETIC_TURN_STEP_MS);
  }
  for (let i = firstValid + 1; i < n; i++) {
    if (out[i] <= 0) {
      let nextValid = -1;
      for (let j = i + 1; j < n; j++) {
        if (out[j] > 0) {
          nextValid = j;
          break;
        }
      }
      if (nextValid > i && out[nextValid] > out[i - 1]) {
        const span = out[nextValid] - out[i - 1];
        const steps = nextValid - (i - 1);
        out[i] = Math.round(out[i - 1] + span / steps);
      } else {
        out[i] = out[i - 1] + SYNTHETIC_TURN_STEP_MS;
      }
    } else if (out[i] < out[i - 1]) {
      out[i] = out[i - 1];
    }
  }
  return out;
}

export function computeClusterBarHeight(count) {
  if (!count || count <= 1) return 2;
  return Math.round(Math.min(8, 4.6 + Math.log2(count) * 1.1) * 10) / 10;
}

function makeBucket(items, now, expandedMember = false, expandedPos = undefined) {
  const first = items[0];
  const last = items[items.length - 1];
  const count = items.length;
  const startTime = first.normTs;
  const endTime = last.normTs;
  const multiDay = count > 1 && !isSameLocalDay(startTime, endTime);
  const prompts = items.map((it) => ({
    ...it.prompt,
    normTs: it.normTs,
    clockLabel: formatTurnClock(it.normTs, multiDay)
  }));
  return {
    prompt: prompts[0],
    prompts,
    count,
    compressed: count > 1,
    startTime,
    endTime,
    multiDay,
    timeRangeLabel: count > 1 ? formatClusterTimeRange(startTime, endTime, now) : formatTurnClock(startTime, false),
    barHeightPx: computeClusterBarHeight(count),
    expandedMember,
    expandedPos,
    pinned: items.some((it) => it.pinned),
    recentTail: items.some((it) => it.recentTail)
  };
}

function splitLargeDayRun(dayItems, maxBucketSize) {
  if (dayItems.length <= maxBucketSize) {
    return [dayItems];
  }
  const partsNeeded = Math.ceil(dayItems.length / maxBucketSize);
  const candidateBreaks = [];
  for (let i = 0; i < dayItems.length - 1; i++) {
    const gap = Math.max(0, dayItems[i + 1].normTs - dayItems[i].normTs);
    // Slight preference for balanced chunk sizes when gaps are similar
    const idealPos = Math.round(((candidateBreaks.length + 1) * dayItems.length) / partsNeeded) - 1;
    const balanceScore = 1 - Math.abs(i - idealPos) / dayItems.length * 0.15;
    candidateBreaks.push({ index: i, score: (gap + 30_000) * balanceScore });
  }
  candidateBreaks.sort((a, b) => b.score - a.score);
  const chosen = [];
  const minChunk = Math.max(2, Math.floor(maxBucketSize * 0.35));
  for (const br of candidateBreaks) {
    if (chosen.length >= partsNeeded - 1) break;
    if (br.index + 1 < minChunk || dayItems.length - (br.index + 1) < minChunk) continue;
    if (chosen.some((c) => Math.abs(c - br.index) < minChunk)) continue;
    chosen.push(br.index);
  }
  if (chosen.length < partsNeeded - 1) {
    chosen.length = 0;
    for (let k = 1; k < partsNeeded; k++) {
      chosen.push(Math.round((k * dayItems.length) / partsNeeded) - 1);
    }
  }
  chosen.sort((a, b) => a - b);
  const chunks = [];
  let start = 0;
  for (const cut of chosen) {
    if (cut >= start && cut < dayItems.length - 1) {
      chunks.push(dayItems.slice(start, cut + 1));
      start = cut + 1;
    }
  }
  if (start < dayItems.length) {
    chunks.push(dayItems.slice(start));
  }
  return chunks;
}

/**
 * Compresses chronological user prompts into single-turn thin bars and multi-turn thick bars by time
 * when the conversation grows beyond the comfortable threshold, and unfolds any group matching
 * `expandedRequestIds` in-place into individual horizontal bars.
 */
export function compressPromptTimeline(prompts, options = {}) {
  if (!Array.isArray(prompts) || prompts.length === 0) {
    return [];
  }
  const now = Number.isFinite(options.now) && options.now > 0 ? options.now : Date.now();
  const railHeight = Number.isFinite(options.railHeight) && options.railHeight > 0 ? options.railHeight : 0;
  const expandedSet = options.expandedRequestIds instanceof Set
    ? options.expandedRequestIds
    : new Set(Array.isArray(options.expandedRequestIds) ? options.expandedRequestIds : []);

  const fitCapacity = railHeight > 0 ? Math.max(8, Math.floor((railHeight - 24) / 13)) : 18;
  const compressThreshold = Math.max(6, Math.min(14, fitCapacity));
  const normTsList = normalizePromptTimestamps(prompts, now);

  if (prompts.length <= compressThreshold) {
    return prompts.map((p, idx) => makeBucket([{
      prompt: p,
      normTs: normTsList[idx],
      pinned: !!(p?.ocPelican || p?.ocMath),
      recentTail: false
    }], now, false, undefined));
  }

  const nowDate = new Date(now);
  const startOfToday = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate()).getTime();
  const recentTailCount = prompts.length > fitCapacity * 2 ? 1 : 2;
  const targetTicks = Math.min(fitCapacity, Math.max(6, Math.min(14, Math.ceil(prompts.length * 0.5))));
  const maxBucketSize = Math.max(10, Math.min(16, Math.ceil(prompts.length / Math.max(4, targetTicks - 2))));
  const maxPastDaySize = Math.max(14, maxBucketSize);

  const annotated = prompts.map((p, idx) => ({
    prompt: p,
    normTs: normTsList[idx],
    pinned: !!(p?.ocPelican || p?.ocMath),
    recentTail: idx >= prompts.length - recentTailCount
  }));

  // Phase 1: Group past calendar days naturally (like Antigravity's per-day turn clusters),
  // splitting only unusually heavy past days (>14 turns) at their largest internal pauses.
  const rawGroups = [];
  let dayRun = [];
  const flushDayRun = () => {
    if (dayRun.length === 0) return;
    for (const chunk of splitLargeDayRun(dayRun, maxPastDaySize)) {
      rawGroups.push(chunk);
    }
    dayRun = [];
  };

  for (const item of annotated) {
    const isPastDay = item.normTs < startOfToday && !item.pinned && !item.recentTail;
    if (!isPastDay) {
      flushDayRun();
      rawGroups.push([item]);
      continue;
    }
    if (dayRun.length === 0 || isSameLocalDay(dayRun[dayRun.length - 1].normTs, item.normTs)) {
      dayRun.push(item);
    } else {
      flushDayRun();
      dayRun.push(item);
    }
  }
  flushDayRun();

  // Phase 2: Agglomerative time-proximity clustering when still above targetTicks
  // (e.g. many turns today, or many distinct past days).
  while (rawGroups.length > targetTicks) {
    const hardOverflow = rawGroups.length > fitCapacity;
    let bestIdx = -1;
    let bestCost = Number.POSITIVE_INFINITY;

    for (let i = 0; i < rawGroups.length - 1; i++) {
      const left = rawGroups[i];
      const right = rawGroups[i + 1];
      const leftPinned = left.some((x) => x.pinned);
      const rightPinned = right.some((x) => x.pinned);
      if ((leftPinned || rightPinned) && !hardOverflow) {
        continue;
      }
      const touchesTail = left.some((x) => x.recentTail) || right.some((x) => x.recentTail);
      if (touchesTail && !hardOverflow) {
        continue;
      }

      const leftEnd = left[left.length - 1].normTs;
      const rightStart = right[0].normTs;
      const gapMs = Math.max(0, rightStart - leftEnd);
      const spanMs = Math.max(0, right[right.length - 1].normTs - left[0].normTs);
      const sameDay = isSameLocalDay(leftEnd, rightStart);
      const combined = left.length + right.length;
      const overCapFactor = combined > maxBucketSize ? 35 * (combined - maxBucketSize + 1) : 1;
      const crossDayPenalty = sameDay ? 0 : 12 * 3600 * 1000;
      const tailPenalty = touchesTail ? 48 * 3600 * 1000 : 0;
      const pinPenalty = leftPinned || rightPinned ? 96 * 3600 * 1000 : 0;

      const cost = (gapMs + 0.15 * spanMs + 30_000 + crossDayPenalty + tailPenalty + pinPenalty)
        * (1 + 0.28 * combined)
        * overCapFactor;

      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) {
      break;
    }
    rawGroups.splice(bestIdx, 2, [...rawGroups[bestIdx], ...rawGroups[bestIdx + 1]]);
  }

  // Phase 3: Unfold any compressed group whose prompts match `expandedSet` into individual horizontal bars.
  const finalBuckets = [];
  for (const group of rawGroups) {
    if (group.length > 1 && group.some((it) => expandedSet.has(it.prompt.requestId))) {
      // Unfold the entire compressed group in-place so all of its inner turns show as horizontal bars
      const len = group.length;
      for (let i = 0; i < len; i++) {
        const pos = len === 1 ? "only" : i === 0 ? "first" : i === len - 1 ? "last" : "middle";
        finalBuckets.push(makeBucket([group[i]], now, true, pos));
      }
    } else {
      finalBuckets.push(makeBucket(group, now, false, undefined));
    }
  }

  return finalBuckets;
}

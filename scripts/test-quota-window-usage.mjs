// Synthetic fixtures only: no model requests or real account records.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQuotaChipView, diffCostMetrics, extractRateLimitHeaders } from '../recovered/shared/provider-insights.mjs';
import { normalizeModelUsage, createChatEventStreamProcessor } from '../recovered/esm/002-agent-host.js/agent-stream-parsers.mjs';

function codex(primary, secondary) {
  const fields = {};
  for (const [s, w, min] of [['primary', primary, 300], ['secondary', secondary, 10080]]) {
    fields[`x-codex-${s}-window-minutes`] = min;
    fields[`x-codex-${s}-used-percent`] = w.used;
    if (w.left != null) fields[`x-codex-${s}-remaining-tokens`] = w.left;
  }
  const rateLimits = extractRateLimitHeaders(new Headers(fields));
  return buildQuotaChipView({ recognition: { label: 'Codex' }, usage: { rateLimits } }, { model: 'codex/gpt-5' });
}

test('79% / 62%: short period wins without comparable absolute amounts', () => {
  assert.equal(codex({ used: 21 }, { used: 38 }).ratio, 0.79);
  assert.equal(codex({ used: 21, left: 70 }, { used: 38 }).ratio, 0.79);
  assert.equal(codex({ used: 21, left: 70 }, { used: 38, left: 70 }).ratio, 0.79);
  assert.equal(codex({ used: 21, left: 70 }, { used: 38, left: 80 }).ratio, 0.79);
  assert.equal(codex({ used: 21, left: 70 }, { used: 38, left: 50 }).ratio, 0.62);
});

test('only successful bound instances, no cross-period deductions or double counting', () => {
  const window = (label, remain) => ({ id: label, label, instance: 'one', account: 'demo', unit: 'tok', remain, limit: 200 });
  const base = { arenaTurn: 'turn', arenaKind: 'hark', metrics: [window('每月', 80), window('每日', 40)] };
  const now = { ...base, instances: ['one'], metrics: [window('每月', 75), window('每日', 35)] };
  assert.equal(diffCostMetrics(base, now).text, '每日 -5 tok');
  assert.equal(diffCostMetrics(base, { ...now, instances: ['two'] }), null);
  assert.equal(diffCostMetrics(base, { ...now, arenaTurn: 'other' }), null);
  assert.equal(diffCostMetrics({ ...base, metrics: base.metrics.map(m => ({ ...m, resetAt: 1 })) }, now), null);
});

test('streaming input, output and credit snapshots merge once', () => {
  const noop = () => {};
  const p = createChatEventStreamProcessor({ markFirstToken: noop, markActivity: noop }, noop, noop);
  for (const usage of [{ prompt_tokens: 120, cached_tokens: 30, prompt_cache_write_tokens: 10 }, { completion_tokens: 12 }, { completion_tokens: 12 }, { credits_used: 1.25 }]) {
    p.append(`data: ${JSON.stringify({ choices: [], usage })}\n\n`);
  }
  p.flush();
  const u = p.result().usage;
  assert.deepEqual([u.input, u.cacheRead, u.cacheWrite, u.output, u.total, u.credits], [80, 30, 10, 12, 132, 1.25]);
});

test('total only, Gemini, Hark mixed and unavailable usage', () => {
  const usage = x => normalizeModelUsage(x, 'openai');
  assert.equal(usage({ total_tokens: 28 }).total, 28);
  assert.equal(usage({ promptTokenCount: 12, candidatesTokenCount: 5, thoughtsTokenCount: 2, cachedContentTokenCount: 4, totalTokenCount: 19 }).total, 19);
  assert.equal(usage({ hark_usage_source: 'mixed_official_estimated', hark_input_source: 'official', prompt_tokens: 10, completion_tokens: 12, total_tokens: 22 }).total, 10);
  assert.equal(usage({ estimated: true, prompt_tokens: 45 }), undefined);
  assert.equal(usage({ total_tokens: 0 }), undefined);
  assert.equal(usage({ credits_used: 1.25 }).costOnly, true);
});

test('gateway: estimates are not billing data; partial and independent credits survive', () => {
  const usage = x => normalizeModelUsage(x, 'openai');
  assert.equal(usage({ gx_usage_source: 'estimated', input_tokens: 20, output_tokens: 5 }), undefined);
  assert.equal(usage({ estimated: true, prompt_tokens: 20, completion_tokens: 8, total_tokens: 28, output_source: 'official' }).total, 8);
  assert.equal(usage({ estimated: true, input_source: 'official', input_tokens: 20, output_tokens: 9, total_tokens: 24, total_source: 'official' }).total, 24);
  assert.deepEqual(usage({ usage_source: 'unavailable', credits_used: 0.23 }), { credits: 0.23, costOnly: true });
  assert.equal(usage({ cost_source: 'estimated', cost_usd: 0.05 }), undefined);
  const mixed = normalizeModelUsage({ usage_source: 'mixed_official_estimated', input_source: 'official', input_tokens: 9, cache_read_input_tokens: 4, output_tokens: 13 }, 'anthropic');
  assert.equal(mixed.total, 13);
  assert.equal(mixed.partial, true);
});

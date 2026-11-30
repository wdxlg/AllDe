import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

globalThis.__filename = fileURLToPath(import.meta.url);
globalThis.__dirname = path.dirname(globalThis.__filename);
globalThis.require = createRequire(import.meta.url);

const {
  isDutyModelInput,
  contextCompactionSettings,
  DSH_COMPACTION_INSTRUCTION,
  CONTEXT_COMPACTION_SYSTEM
} = await import('../recovered/esm/002-agent-host.js/agent-context.mjs');
const { runOpenAICompatibleAgent } = await import('../recovered/esm/002-agent-host.js/module-0029.mjs');
const { createCollabAgentEngine } = await import('../recovered/shared/collab-agent-engine.mjs');

function jsonChatResponse(content, toolCalls) {
  const message = { role: 'assistant', content };
  if (toolCalls) message.tool_calls = toolCalls;
  const body = JSON.stringify({
    id: 'chatcmpl-test',
    object: 'chat.completion',
    choices: [{ index: 0, message, finish_reason: toolCalls ? 'tool_calls' : 'stop' }],
    usage: { prompt_tokens: 180000, completion_tokens: 64, total_tokens: 180064 }
  });
  return new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/json' }
  });
}

function ocDutyHash(x) {
  return crypto.createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 12);
}

function extractConvForDuty(messages) {
  return messages
    .filter((m) => m && m.role !== 'system')
    .map((m) => ({
      role: m.role,
      t: typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')
    }));
}

test('isDutyModelInput and contextCompactionSettings always disable auto compaction for duty models', () => {
  assert.equal(isDutyModelInput({ dutyModel: true }), true);
  assert.equal(isDutyModelInput({ providerKey: 'oc-duty', model: 'bash-mcp-client-dc92' }), true);
  assert.equal(isDutyModelInput({ modelId: 'oc-duty:bash-mcp-client-dc92', model: 'bash-mcp-client-dc92' }), true);
  assert.equal(isDutyModelInput({ model: 'oc-duty:bash-mcp-client-dc92' }), true);
  assert.equal(isDutyModelInput({ providerKey: 'openai', model: 'gpt-5.2' }), false);

  assert.equal(
    contextCompactionSettings({ dutyModel: true, contextCompaction: { auto: true } }).auto,
    false
  );
  assert.equal(
    contextCompactionSettings({ providerKey: 'oc-duty', contextCompaction: { auto: true } }).auto,
    false
  );
  assert.equal(
    contextCompactionSettings({ providerKey: 'openai', contextCompaction: { auto: true } }).auto,
    true
  );
});

test('duty model turns never trigger history/threshold/tool-trim compaction and preserve full prefix across >40 turns', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-duty-nocompact-'));
  try {
    // Build 46 turns (92 items > MAX_GENERIC_HISTORY_ITEMS = 40) with large text exceeding contextWindow=8192
    const longHistory = [];
    for (let i = 1; i <= 46; i += 1) {
      longHistory.push({ role: 'user', content: `Turn ${i} user message: ${'A'.repeat(600)}` });
      longHistory.push({ role: 'assistant', content: `Turn ${i} assistant reply: ${'B'.repeat(600)}` });
    }

    const capturedPayloads = [];
    const traceEvents = [];

    const res1 = await runOpenAICompatibleAgent(
      {
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:43999/v1',
        apiKey: 'oc-duty',
        model: 'bash-mcp-client-dc92',
        providerKey: 'oc-duty',
        dutyModel: true,
        contextWindow: 8192,
        maxOutputTokens: 1024,
        // Even if caller mistakenly passed auto: true + a stale checkpoint, duty model must ignore both:
        contextCompaction: { auto: true },
        contextCheckpoint: { summary: 'OLD COMPACT SUMMARY', covered: 10, hash: 'deadbeef', count: 1 },
        workspaceRoot: tmpDir,
        allowedTools: [],
        history: longHistory,
        prompt: 'Turn 47 incremental follow-up question',
        onTrace: (ev) => traceEvents.push(ev)
      },
      {
        fetch: async (_url, init) => {
          const body = JSON.parse(String(init?.body || '{}'));
          capturedPayloads.push(body);
          return jsonChatResponse('Turn 47 duty reply');
        }
      }
    );

    assert.equal(res1.status, 'completed');
    assert.equal(res1.answer, 'Turn 47 duty reply');
    assert.equal(res1.contextCheckpoint, undefined);
    // Exactly 1 model request (zero compaction summarization calls!)
    assert.equal(capturedPayloads.length, 1);
    const sentText = JSON.stringify(capturedPayloads[0].messages);
    assert.equal(sentText.includes(DSH_COMPACTION_INSTRUCTION), false);
    assert.equal(sentText.includes(CONTEXT_COMPACTION_SYSTEM), false);
    assert.equal(sentText.includes('OLD COMPACT SUMMARY'), false);
    assert.equal(sentText.includes('<conversation_history_summary>'), false);
    // Zero compaction, learned-window, or context_live traces emitted
    assert.equal(traceEvents.some((e) => e.type === 'context_compaction'), false);
    assert.equal(traceEvents.some((e) => e.type === 'context_learned'), false);
    assert.equal(traceEvents.some((e) => e.type === 'context_live'), false);

    // Verify ocDutyPrompt incremental prefix hash stays 100% intact on Turn 48!
    const conv47 = extractConvForDuty(capturedPayloads[0].messages);
    assert.ok(conv47[0].t.startsWith('Turn 1 user message:'), 'firstUser must stay intact beyond 40 turns');
    conv47.push({ role: 'assistant', t: 'Turn 47 duty reply' });
    const savedSentCount = conv47.length;
    const savedPrefixHash = ocDutyHash(conv47.map((x) => `${x.role}:${x.t}`));

    const history48 = [
      ...longHistory,
      { role: 'user', content: 'Turn 47 incremental follow-up question', replayUser: res1.replay?.user },
      { role: 'assistant', content: 'Turn 47 duty reply', replay: res1.replay?.messages, replayModel: res1.replay?.model }
    ];
    await runOpenAICompatibleAgent(
      {
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:43999/v1',
        apiKey: 'oc-duty',
        model: 'bash-mcp-client-dc92',
        providerKey: 'oc-duty',
        contextWindow: 8192,
        maxOutputTokens: 1024,
        workspaceRoot: tmpDir,
        allowedTools: [],
        history: history48,
        prompt: 'Turn 48 incremental follow-up question'
      },
      {
        fetch: async (_url, init) => {
          const body = JSON.parse(String(init?.body || '{}'));
          capturedPayloads.push(body);
          return jsonChatResponse('Turn 48 duty reply');
        }
      }
    );
    assert.equal(capturedPayloads.length, 2);
    const conv48 = extractConvForDuty(capturedPayloads[1].messages);
    const prefix48 = ocDutyHash(conv48.slice(0, savedSentCount).map((x) => `${x.role}:${x.t}`));
    assert.equal(prefix48, savedPrefixHash, 'ocDutyPrompt prefixOk hash must match on subsequent turn');
    assert.equal(conv48.slice(savedSentCount).length, 1, 'delta should contain only the single new user turn');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('duty model manual /compact (compactOnly) short-circuits without calling fetch and overflow error never triggers compaction', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-duty-manual-'));
  try {
    let fetchCount = 0;
    const compactRes = await runOpenAICompatibleAgent(
      {
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:43999/v1',
        apiKey: 'oc-duty',
        model: 'bash-mcp-client-dc92',
        dutyModel: true,
        compactOnly: true,
        workspaceRoot: tmpDir,
        allowedTools: [],
        history: [
          { role: 'user', content: 'hello' },
          { role: 'assistant', content: 'hi' }
        ],
        prompt: '/compact'
      },
      {
        fetch: async () => {
          fetchCount += 1;
          return jsonChatResponse('unexpected');
        }
      }
    );
    assert.equal(fetchCount, 0);
    assert.equal(compactRes.compactTurn, true);
    assert.equal(compactRes.contextCheckpoint, undefined);
    assert.match(compactRes.answer, /值守模型/);

    // Overflow-looking error from duty server must NOT trigger overflow compaction retry
    let overflowCalls = 0;
    const traces = [];
    await assert.rejects(
      () =>
        runOpenAICompatibleAgent(
          {
            protocol: 'chat-completions',
            baseUrl: 'http://127.0.0.1:43999/v1',
            apiKey: 'oc-duty',
            model: 'bash-mcp-client-dc92',
            providerKey: 'oc-duty',
            contextWindow: 8192,
            maxOutputTokens: 1024,
            workspaceRoot: tmpDir,
            allowedTools: [],
            history: [{ role: 'user', content: 'x'.repeat(5000) }, { role: 'assistant', content: 'y'.repeat(5000) }],
            prompt: 'check',
            onTrace: (e) => traces.push(e)
          },
          {
            fetch: async () => {
              overflowCalls += 1;
              return new Response(
                JSON.stringify({ error: { message: "This model's maximum context length is 4096 tokens" } }),
                { status: 400, headers: { 'content-type': 'application/json' } }
              );
            }
          }
        ),
      /maximum context length/
    );
    assert.equal(overflowCalls, 1, 'must fail immediately without overflow compaction retries');
    assert.equal(traces.some((e) => e.type === 'context_compaction' || e.type === 'context_learned'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('standard non-duty API model still performs automatic context compaction normally', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-api-compact-'));
  try {
    const traces = [];
    let callIdx = 0;
    const history = [];
    for (let i = 1; i <= 12; i += 1) {
      history.push({ role: 'user', content: `API turn ${i}: ${'X'.repeat(1200)}` });
      history.push({ role: 'assistant', content: `API reply ${i}: ${'Y'.repeat(1200)}` });
    }
    const res = await runOpenAICompatibleAgent(
      {
        protocol: 'chat-completions',
        baseUrl: 'http://127.0.0.1:43998/v1',
        apiKey: 'sk-test',
        model: 'gpt-4o',
        providerKey: 'openai',
        dutyModel: false,
        contextWindow: 8192,
        maxOutputTokens: 1024,
        contextCompaction: { auto: true },
        workspaceRoot: tmpDir,
        allowedTools: [],
        history,
        prompt: 'Continue standard API task',
        onTrace: (e) => traces.push(e)
      },
      {
        fetch: async () => {
          callIdx += 1;
          if (callIdx === 1) {
            return jsonChatResponse('<summary>Compacted API summary</summary>');
          }
          return jsonChatResponse('Final API answer');
        }
      }
    );
    assert.equal(res.status, 'completed');
    assert.equal(res.answer, 'Final API answer');
    assert.equal(traces.some((e) => e.type === 'context_compaction' && e.data?.phase === 'end'), true);
    assert.ok(res.contextCheckpoint?.summary.includes('Compacted API summary'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('collabAgentEngine forces dutyModel=true and auto=false and strips contextCheckpoint for oc-duty models', async () => {
  let capturedAgentInput = null;
  const engine = createCollabAgentEngine({
    runtime: {
      runAgent: async (agentInput) => {
        capturedAgentInput = agentInput;
        return { status: 'completed', answer: 'collab duty ok' };
      }
    },
    resolveModel: async (ref) => ({
      label: ref.name || ref.id,
      protocol: 'chat-completions',
      baseUrl: 'http://127.0.0.1:43999/v1',
      apiKey: 'oc-duty',
      model: 'bash-mcp-client-dc92',
      providerKey: 'oc-duty',
      dutyModel: true,
      contextWindow: 200000,
      maxOutputTokens: 32768,
      contextCompaction: { auto: false }
    })
  });

  await engine.run({
    model: { vendor: 'oc-duty', id: 'oc-duty:bash-mcp-client-dc92', name: 'bash-mcp-client-dc92' },
    prompt: 'Team task',
    history: [],
    tools: [],
    executeTool: async () => '',
    contextCompaction: { auto: true },
    contextCheckpoint: { summary: 'should not pass', covered: 2, hash: 'abc' }
  });

  assert.ok(capturedAgentInput);
  assert.equal(capturedAgentInput.dutyModel, true);
  assert.equal(capturedAgentInput.providerKey, 'oc-duty');
  assert.deepEqual(capturedAgentInput.contextCompaction, { auto: false });
  assert.equal(capturedAgentInput.contextCheckpoint, undefined);
});

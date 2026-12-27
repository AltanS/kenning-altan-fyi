/** What two small questions show about a model. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { NO_USAGE, type AskRequest, type AskResult } from '#app/lib/ai/model/port';
import { probeModel } from '#app/lib/ai/model/probe';

const NUMBERS = 'one two three four five six seven eight nine ten eleven twelve';

type Reply = { text: string; outputTokens?: number | null; level?: 'strict' | 'json' | 'none'; finish?: 'stop' | 'length' } | { problem: Extract<AskResult, { ok: false }>['problem'] };

function resultOf(reply: Reply, request: AskRequest): AskResult {
  if ('problem' in reply) return { ok: false, problem: reply.problem, usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false };
  for (const piece of reply.text.split(' ')) request.onDelta?.(piece);
  return {
    ok: true,
    text: reply.text,
    finish: reply.finish ?? 'stop',
    usage: { ...NO_USAGE, outputTokens: reply.outputTokens ?? null },
    schemaLevel: request.json === undefined ? null : (reply.level ?? 'strict'),
    model: 'm',
    ms: { first: 400, total: 2400 },
  };
}

/** The answers in turn: the text, once more the text when the stream failed, the JSON. */
async function probe(...replies: Reply[]) {
  const asked: AskRequest[] = [];
  const found = await probeModel({
    at: 7,
    ask: (request) => {
      const reply = replies[asked.length];
      asked.push(request);
      assert.ok(reply !== undefined, 'one question too many');
      return Promise.resolve(resultOf(reply, request));
    },
  });
  return { found, asked };
}

describe('the test of a model', () => {
  it('measures the first word and the speed, and sees a model that holds a schema', async () => {
    const { found, asked } = await probe({ text: NUMBERS, outputTokens: 24 }, { text: '{"word":"ok"}' });
    assert.deepEqual(found, { at: 7, schema: 'strict', streams: true, thinkingOff: true, firstMs: 400, tokensPerSecond: 12, problem: null });
    assert.deepEqual(asked.map(({ thinking }) => thinking), ['off', 'off']);
  });

  it('sees that a model thinks although it was told not to, and counts the time of that too', async () => {
    const { found } = await probe({ text: NUMBERS, outputTokens: 900 }, { text: '{"word":"ok"}' });
    assert.deepEqual([found.thinkingOff, found.tokensPerSecond], [false, 375]);
  });

  it('asks once more without a stream where the stream failed', async () => {
    const { found, asked } = await probe({ problem: 'failed' }, { text: NUMBERS, outputTokens: 60 }, { text: '{"word":"ok"}', level: 'json' });
    assert.deepEqual([found.streams, found.schema, asked[1]?.onDelta], [false, 'json', undefined]);
  });

  it('does not believe a level whose answer does not fit', async () => {
    assert.equal((await probe({ text: NUMBERS }, { text: 'ok' })).found.schema, 'none');
    const cut = (await probe({ text: NUMBERS }, { text: '{"wo', finish: 'length' })).found;
    assert.deepEqual([cut.schema, cut.problem], [null, 'cut-off']);
  });

  it('learns from an answer that was only thinking', async () => {
    const { found } = await probe({ problem: 'cut-off' });
    assert.deepEqual([found.problem, found.streams, found.thinkingOff], ['cut-off', true, false]);
  });

  it('stops at the first problem', async () => {
    const { found, asked } = await probe({ problem: 'no-funds' });
    assert.deepEqual([found.problem, found.schema, asked.length], ['no-funds', null, 1]);
  });
});

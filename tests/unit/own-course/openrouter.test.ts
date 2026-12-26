import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createOpenRouter } from '#app/lib/own-course/worker/openrouter';
import type { AskInput } from '#app/lib/own-course/run';

const INPUT: AskInput = { step: 'part:1.1', model: 'a/writer', schema: { type: 'object' }, prompt: { system: 's', user: 'u' }, effort: 'medium', maxTokens: 100 };
const OPTIONS = { key: 'sk-test', signal: new AbortController().signal };

function answering(...replies: Response[]) {
  const sent: RequestInit[] = [];
  const router = createOpenRouter(async (_address, init) => {
    sent.push(init ?? {});
    const reply = replies.shift();
    if (reply === undefined) throw new TypeError('no network');
    return reply;
  });
  return { router, sent };
}

const json = (body: string, init?: ResponseInit): Response => new Response(body, init);
const done = (content: string) => json(JSON.stringify({ choices: [{ message: { content } }], usage: { cost: 0.01, cost_details: { upstream_inference_cost: 0.02 } } }));
const failed = (status: number, headers?: Record<string, string>) => json(JSON.stringify({ error: { code: status, message: 'provider words' } }), { status, headers });

describe('the calls to openrouter.ai', () => {
  it('reads the text without its fence and takes the higher cost', async () => {
    const { router, sent } = answering(done('```json\n{"a":1}\n```'));

    assert.deepEqual(await router.ask(INPUT, OPTIONS), { ok: true, usd: 0.02, text: '{"a":1}' });
    assert.equal(sent[0]?.referrerPolicy, 'no-referrer');
    assert.deepEqual(Object.keys(sent[0]?.headers ?? {}), ['Authorization', 'Content-Type']);
  });

  it('asks again without response_format when a provider takes no strict schema', async () => {
    const { router, sent } = answering(failed(404), done('{}'));

    assert.equal((await router.ask(INPUT, OPTIONS)).ok, true);
    assert.doesNotMatch(String(sent[1]?.body), /response_format/u);
    assert.match(String(sent[1]?.body), /fit this JSON schema/u);
  });

  const CASES = [
    { name: '401', reply: () => failed(401), problem: 'key-ended', retryAfterMs: null },
    { name: '402', reply: () => failed(402), problem: 'no-money', retryAfterMs: null },
    { name: '429 with Retry-After', reply: () => failed(429, { 'Retry-After': '7' }), problem: 'busy', retryAfterMs: 7000 },
    { name: 'an error inside a 200', reply: () => json('{"error":{"code":429,"message":"x"}}'), problem: 'busy', retryAfterMs: 3000 },
    { name: 'a cut body', reply: () => json('{"choices":[{"mess'), problem: 'unreadable', retryAfterMs: 0 },
    { name: 'a cut answer', reply: () => json('{"choices":[{"finish_reason":"length","message":{"content":"{"}}]}'), problem: 'unreadable', retryAfterMs: 0 },
    { name: 'a refusal', reply: () => json('{"choices":[{"message":{"content":null,"refusal":"no"}}]}'), problem: 'refused', retryAfterMs: 0 },
  ];

  for (const { name, reply, problem, retryAfterMs } of CASES) {
    it(`turns ${name} into a reason without words of the provider`, async () => {
      const { router } = answering(reply());

      assert.deepEqual(await router.ask(INPUT, OPTIONS), { ok: false, usd: 0, problem, retryAfterMs });
    });
  }

  it('says "network" when nothing answers', async () => {
    const { router } = answering();

    assert.deepEqual(await router.ask(INPUT, OPTIONS), { ok: false, usd: 0, problem: 'network', retryAfterMs: 3000 });
  });
});

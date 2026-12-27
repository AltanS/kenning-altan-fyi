/**
 * What only the protocol of Anthropic has. Everything that holds for every protocol is in port-conformance.test.ts,
 * and that table runs through this adapter too.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createWireAdapter } from '#app/lib/ai/model/adapters/wire';
import { defaultCaps, dialectOf, type AskRequest, type Effort, type ModelInfo } from '#app/lib/ai/model/port';
import type { Surroundings } from '#app/lib/ai/model/surroundings';
import type { JsonObject } from '#app/lib/json';
import { FAKE_USAGE, JSON_SAID, modelOf, SAID, THOUGHT, type CaseName } from '../../support/fake-providers/cases';
import { asFetch, GOOD_KEY } from '../../support/fake-providers/fake';
import { createFakeMessages } from '../../support/fake-providers/messages';

const DIALECT = dialectOf('anthropic');
const PRICE = { prompt: 1 / 1e6, completion: 4 / 1e6 };
const SCHEMA = { type: 'object', properties: { word: { type: 'string' } }, required: ['word'], additionalProperties: false } satisfies NonNullable<AskRequest['json']>['schema'];
const PLAIN: AskRequest = { purpose: 'test', system: 'You help.', messages: [{ role: 'user', content: 'What is the weather?' }], maxTokens: 500, thinking: 'off' };
const STOPS: readonly Effort[] = ['none', 'low', 'medium', 'high'];
const ALWAYS_THINKS: readonly Effort[] = ['low', 'medium', 'high'];

function bench(send?: typeof fetch) {
  const fake = createFakeMessages();
  const waits: number[] = [];
  const surroundings: Surroundings = { isOnline: () => true, permission: () => Promise.resolve('unknown'), now: () => 0, sleep: (ms) => Promise.resolve(void waits.push(ms)), random: () => 0.5 };
  const adapter = createWireAdapter({ send: send ?? asFetch(fake), dialect: DIALECT, place: 'cloud', baseUrl: 'https://api.anthropic.com/v1', readKey: () => GOOD_KEY, surroundings });
  return { adapter, fake, waits };
}

const infoOf = (id: string, effort: readonly Effort[] = STOPS): ModelInfo => ({ id, name: null, caps: { ...defaultCaps(DIALECT), effort }, capsFrom: 'provider', price: PRICE, priceFrom: 'bundled' });

/** What the provider got for this question. */
async function sent({ model = modelOf('plain'), effort, request = PLAIN }: { model?: string; effort?: readonly Effort[]; request?: AskRequest } = {}) {
  const { adapter, fake } = bench();
  await adapter.ask({ info: infoOf(model, effort), request });
  const [asked] = fake.asked;
  assert.ok(asked?.body);
  return { ...asked, body: asked.body };
}

/** An adapter in front of a provider that always answers this. */
const answering = (body: JsonObject, status = 200) => {
  let asked = 0;
  const { adapter, waits } = bench(() => {
    asked += 1;
    return Promise.resolve(Response.json(body, { status }));
  });
  return { ask: (request: AskRequest = PLAIN) => adapter.ask({ info: infoOf('claude-x'), request }), waits, questions: () => asked };
};
const refusal = (type: string, message: string, code?: string): JsonObject => ({ type: 'error', error: { type, message, ...(code === undefined ? null : { details: { error_code: code } }) }, request_id: 'req_1' });
const message = (reason: string, text: string): JsonObject => ({ type: 'message', model: 'claude-x', content: text === '' ? [] : [{ type: 'text', text }], stop_reason: reason, usage: { input_tokens: 10, output_tokens: 5 } });

describe('a question in the protocol Messages', () => {
  it('goes out with the key, the version and the word that lets a page in, and with nothing that names this app', async () => {
    const { path, headers } = await sent();
    assert.equal(path, '/v1/messages');
    assert.deepEqual([...headers.keys()].toSorted(), ['anthropic-dangerous-direct-browser-access', 'anthropic-version', 'content-type', 'x-api-key']);
    assert.deepEqual([headers.get('x-api-key'), headers.get('anthropic-version'), headers.get('anthropic-dangerous-direct-browser-access')], [GOOD_KEY, '2023-06-01', 'true']);
  });

  it('holds these fields and no other, also when the caller gives a temperature', async () => {
    const { body } = await sent({ request: { ...PLAIN, temperature: 0.4 } });
    assert.deepEqual(body, { model: 'case:plain', max_tokens: 500, messages: PLAIN.messages, system: 'You help.', thinking: { type: 'disabled' } });
  });

  it('leaves an empty system text out', async () => {
    assert.equal('system' in (await sent({ request: { ...PLAIN, system: '' } })).body, false);
  });

  it('switches thinking off in the way that each model takes, and turns it down where nobody can', async () => {
    const thinkingAt = async (asked: Parameters<typeof sent>[0]) => {
      const { body } = await sent(asked);
      return [body['thinking'] ?? null, body['output_config'] ?? null];
    };
    assert.deepEqual(await thinkingAt({ model: 'claude-opus-5' }), [{ type: 'disabled' }, null]);
    assert.deepEqual(await thinkingAt({ model: 'claude-sonnet-5-5' }), [{ type: 'between_tools' }, null]);
    assert.deepEqual(await thinkingAt({ model: 'anthropic/claude-sonnet-5.5' }), [{ type: 'between_tools' }, null]);
    assert.deepEqual(await thinkingAt({ model: 'claude-opus-5-6', effort: ALWAYS_THINKS }), [{ type: 'adaptive' }, { effort: 'low' }]);
    assert.deepEqual(await thinkingAt({ model: 'claude-opus-5', request: { ...PLAIN, thinking: 'low' } }), [{ type: 'adaptive' }, { effort: 'low' }]);
    assert.deepEqual(await thinkingAt({ model: 'claude-opus-5', request: { ...PLAIN, thinking: 'medium' } }), [{ type: 'adaptive' }, { effort: 'medium' }]);
    // A model of the time before "adaptive" does not think unless it gets a budget, and it gets none.
    assert.deepEqual(await thinkingAt({ model: 'claude-haiku-4-5', effort: ['none'], request: { ...PLAIN, thinking: 'low' } }), [null, null]);
  });

  it('asks for JSON with a schema beside the effort', async () => {
    const { body } = await sent({ model: 'claude-opus-5-6', effort: ALWAYS_THINKS, request: { ...PLAIN, json: { name: 'word', schema: SCHEMA } } });
    assert.deepEqual(body['output_config'], { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } });
    assert.equal(body['system'], 'You help.');
  });
});

describe('an answer in the protocol Messages', () => {
  const askWhole = async (name: CaseName, request: AskRequest = PLAIN) => {
    const { adapter, fake, waits } = bench();
    return { result: await adapter.ask({ info: infoOf(modelOf(name)), request }), fake, waits };
  };

  it('is read as a whole and as a stream, with the same text and the same bill', async () => {
    const usage = { inputTokens: FAKE_USAGE.inputTokens, outputTokens: FAKE_USAGE.outputTokens, usd: FAKE_USAGE.inputTokens * PRICE.prompt + FAKE_USAGE.outputTokens * PRICE.completion, usdFrom: 'computed' };
    const heard: string[] = [];
    const whole = await askWhole('thinks-in-list');
    const streamed = await askWhole('thinks-in-list', { ...PLAIN, onDelta: (words) => heard.push(words) });
    assert.deepEqual([whole.fake.asked[0]?.body?.['stream'], streamed.fake.asked[0]?.body?.['stream']], [undefined, true]);
    for (const { result } of [whole, streamed]) {
      assert.ok(result.ok);
      assert.deepEqual([result.text, result.finish, result.model, result.usage], [SAID, 'stop', 'case:thinks-in-list', usage]);
    }
    assert.equal(heard.join(''), SAID);
    assert.doesNotMatch(heard.join(''), new RegExp(THOUGHT, 'u'));
  });

  it('has the bill of OpenRouter, where OpenRouter gives one', async () => {
    const { result } = await askWhole('bill');
    assert.deepEqual([result.usage.usd, result.usage.usdFrom], [FAKE_USAGE.usd, 'provider']);
  });

  it('that fails before a stream is a status, and is asked again', async () => {
    const { result, waits } = await askWhole('fails-before-words');
    assert.ok(result.ok);
    assert.deepEqual(waits, [2000]);
  });

  it('has no price when it was ended in the middle: the count at the start is not the count of the answer', async () => {
    const { adapter } = bench();
    const result = await adapter.ask({ info: infoOf(modelOf('plain'), ALWAYS_THINKS), request: { ...PLAIN, maxTokens: 2 } });
    assert.ok(result.ok);
    assert.deepEqual([result.finish, result.usage.outputTokens, result.usage.usdFrom], ['length', null, 'unknown']);
  });

  it('ends for the reasons that Anthropic has', async () => {
    const finishFor = async (reason: string) => {
      const result = await answering(message(reason, 'Hallo')).ask();
      return result.ok ? result.finish : result.problem;
    };
    assert.deepEqual(await Promise.all(['end_turn', 'stop_sequence', 'max_tokens', 'model_context_window_exceeded', 'refusal'].map(finishFor)), ['stop', 'stop', 'length', 'length', 'refused']);
  });

  it('that did not fit the schema is on the bill, so it goes to the caller and is not asked again', async () => {
    for (const text of ['', '{"wo']) {
      const provider = answering(message('schema_enforcement_failed', text));
      const result = await provider.ask({ ...PLAIN, json: { name: 'word', schema: SCHEMA } });
      assert.ok(result.ok);
      assert.deepEqual([result.text, provider.questions(), provider.waits], [text, 1, []]);
    }
  });

  it('may hold events that nobody here knows', async () => {
    const events = [{ type: 'brand_new_event', index: 0 }, { type: 'content_block_delta', delta: { type: 'brand_new_delta', text: 'x' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hallo' } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' } }, { type: 'message_stop' }];
    const { adapter } = bench(() => Promise.resolve(new Response(events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } })));
    const result = await adapter.ask({ info: infoOf('claude-x'), request: { ...PLAIN, onDelta: () => {} } });
    assert.equal(result.ok && result.text, 'Hallo');
  });

  it('is JSON without a field for it, once the schema was refused', async () => {
    const { result, fake } = await askWhole('no-json', { ...PLAIN, json: { name: 'word', schema: SCHEMA } });
    assert.ok(result.ok);
    assert.deepEqual([result.text, result.schemaLevel], [JSON_SAID, 'none']);
    assert.match(String(fake.asked[1]?.body?.['system']), /fit this JSON schema/u);
  });
});

describe('an error of Anthropic', () => {
  const problemAt = async (status: number, body: JsonObject) => {
    const provider = answering(body, status);
    const result = await provider.ask();
    return [result.ok ? null : result.problem, provider.questions()];
  };

  it('of status 429 is a wait, or a limit that no wait helps', async () => {
    assert.deepEqual(await problemAt(429, refusal('rate_limit_error', 'Slow down.')), ['rate-limited', 3]);
    assert.deepEqual(await problemAt(429, refusal('rate_limit_error', 'You have reached your API usage limits.', 'enforced_spend_limit_reached')), ['no-funds', 1]);
    assert.deepEqual(await problemAt(429, refusal('rate_limit_error', 'Slow down.', 'ramp_limit_exceeded')), ['rate-limited', 3]);
  });

  it('of status 401 is a bad key, or a good one in an organisation that lets no page in', async () => {
    assert.deepEqual(await problemAt(401, refusal('authentication_error', 'invalid x-api-key')), ['key-rejected', 1]);
    assert.deepEqual(await problemAt(401, refusal('authentication_error', 'CORS requests are not allowed for this Organization because of its settings.')), ['not-supported', 1]);
  });

  it('of every other status has its problem', async () => {
    assert.deepEqual(await problemAt(402, refusal('billing_error', 'There is an issue with your billing.')), ['no-funds', 1]);
    assert.deepEqual(await problemAt(400, refusal('invalid_request_error', 'Your credit balance is too low to access the Anthropic API.')), ['no-funds', 1]);
    assert.deepEqual(await problemAt(400, refusal('invalid_request_error', 'prompt is too long: 208310 tokens > 200000 maximum')), ['too-long', 1]);
    assert.deepEqual(await problemAt(413, refusal('request_too_large', 'Request exceeds the maximum size')), ['too-long', 1]);
    assert.deepEqual(await problemAt(404, refusal('not_found_error', 'model: claude-x')), ['model-not-found', 1]);
    assert.deepEqual(await problemAt(529, refusal('overloaded_error', 'Overloaded')), ['overloaded', 3]);
    assert.deepEqual(await problemAt(500, refusal('api_error', 'Internal server error')), ['overloaded', 3]);
  });
});

describe('the list of models of Anthropic', () => {
  it('is read whole, and says what each model takes', async () => {
    const { adapter, fake } = bench();
    const check = await adapter.check();
    assert.ok(check.ok);
    assert.ok(check.models.length > 20, 'only the first page was read');
    assert.equal(fake.asked.length, 1);
    const [stops, stopsInItsWay, alwaysThinks] = check.models;
    assert.deepEqual(stops, {
      id: 'case:plain',
      name: 'Fake case:plain',
      caps: { schema: 'strict', effort: STOPS, canStream: true, canStreamWithSchema: true, contextTokens: 1_000_000, maxOutputTokens: 128_000 },
      capsFrom: 'provider',
      price: null,
      priceFrom: 'unknown',
    });
    assert.deepEqual([stopsInItsWay?.caps.effort, alwaysThinks?.caps.effort], [STOPS, ALWAYS_THINKS]);
  });

  it('without the abilities leaves them to what is known elsewhere', async () => {
    const { adapter } = bench(() => Promise.resolve(Response.json({ data: [{ type: 'model', id: 'claude-x', display_name: 'Claude X', max_input_tokens: null, max_tokens: null, capabilities: null }] })));
    const check = await adapter.check();
    assert.ok(check.ok);
    assert.deepEqual([check.models[0]?.capsFrom, check.models[0]?.caps.contextTokens], ['default', null]);
  });
});

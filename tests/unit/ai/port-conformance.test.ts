/**
 * One table for every adapter. Each case of the fake providers goes through each protocol, as a whole answer and as a
 * stream, and the result has to be the one of EXPECTED. A new adapter has to pass the same table.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { z } from 'zod';

import { createWireAdapter, type WireAdapter } from '#app/lib/ai/model/adapters/wire';
import { startingCaps } from '#app/lib/ai/model/caps';
import { placeOf } from '#app/lib/ai/model/place';
import { dialectOf, isLocal, THINKING_ROOM, type AiProblem, type AskRequest, type AskResult, type ModelInfo, type ProviderId, type SchemaLevel } from '#app/lib/ai/model/port';
import type { Surroundings } from '#app/lib/ai/model/surroundings';
import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import { FAKE_USAGE, JSON_SAID, modelOf, SAID, THOUGHT, type CaseName } from '../../support/fake-providers/cases';
import { createFakeProvider } from '../../support/fake-providers/any';
import { createFakeChat } from '../../support/fake-providers/chat';
import { serveFake } from '../../support/fake-providers/serve';
import { ALL_VISIBLE, asFetch, GOOD_KEY, type FakeProvider, type Visibility } from '../../support/fake-providers/fake';

const PRICE = { prompt: 1 / 1e6, completion: 4 / 1e6 };
const SCHEMA = {
  type: 'object',
  properties: { word: { type: 'string' }, article: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
  required: ['word', 'article'],
  additionalProperties: false,
} satisfies NonNullable<AskRequest['json']>['schema'];

const PLAIN: AskRequest = { purpose: 'test', system: 'You help.', messages: [{ role: 'user', content: 'What is the weather?' }], maxTokens: 500, thinking: 'off' };
const JSON_REQUEST: AskRequest = { ...PLAIN, json: { name: 'test:word', schema: SCHEMA } };

interface Bench {
  adapter: WireAdapter;
  fake: FakeProvider;
  /** The waits between two tries, in ms. */
  waits: number[];
  info: (name: CaseName) => ModelInfo;
}

interface BenchInput {
  provider: ProviderId;
  sees?: Visibility;
  key?: string | null;
  around?: Partial<Surroundings>;
  send?: typeof fetch;
}

function benchOf({ provider, sees = ALL_VISIBLE, key = GOOD_KEY, around = {}, send }: BenchInput): Bench {
  const dialect = dialectOf(provider);
  const fake = createFakeProvider(provider);
  const waits: number[] = [];
  let clock = 0;
  const surroundings: Surroundings = {
    isOnline: () => true,
    permission: () => Promise.resolve('unknown'),
    now: () => (clock += 10),
    sleep: (ms) => {
      waits.push(ms);
      return Promise.resolve();
    },
    random: () => 0.5,
    ...around,
  };
  const isFree = isLocal(dialect.place);
  return {
    fake,
    waits,
    adapter: createWireAdapter({ send: send ?? asFetch(fake, sees), dialect, place: dialect.place, baseUrl: dialect.baseUrl ?? 'https://ai.example.test/v1', readKey: () => key, surroundings }),
    info: (name) => ({ id: modelOf(name), name: null, caps: { ...startingCaps(dialect), schema: 'strict', effort: ['low', 'medium', 'high'] }, capsFrom: 'bundled', price: isFree ? null : PRICE, priceFrom: isFree ? 'free' : 'bundled' }),
  };
}

const questionsTo = (fake: FakeProvider) => fake.asked.filter(({ method }) => method === 'POST');
const lastBody = (fake: FakeProvider) => questionsTo(fake).at(-1)?.body ?? {};

// ───────────────────────── the table ─────────────────────────

interface Expected {
  /** Asks for JSON. */
  json?: true;
  text?: string;
  problem?: AiProblem;
  finish?: 'length';
  level?: SchemaLevel;
  /** Questions that reached the provider, the refused ones included. */
  questions?: number;
  waits?: readonly number[];
  mayHaveRun?: true;
  temperature?: number;
}

const EXPECTED = {
  plain: { text: SAID },
  'thinks-apart': { text: SAID },
  'thinks-in-list': { text: SAID },
  'thinks-in-text': { text: SAID },
  'strict-json': { json: true, text: JSON_SAID, level: 'strict' },
  'json-only': { json: true, text: JSON_SAID, level: 'json', questions: 2 },
  'no-json': { json: true, text: JSON_SAID, level: 'none', questions: 3 },
  'code-fence': { json: true, text: JSON_SAID, level: 'strict' },
  cut: { text: SAID, finish: 'length' },
  'only-thinks': { problem: 'cut-off' },
  'only-thinks-and-stops': { problem: 'cut-off' },
  refusal: { problem: 'refused' },
  bill: { text: SAID },
  'no-numbers': { text: SAID },
  'no-temperature': { text: SAID, questions: 2, temperature: 0.2 },
  'bad-key': { problem: 'key-rejected' },
  'no-funds': { problem: 'no-funds' },
  'unknown-model': { problem: 'model-not-found' },
  'too-long': { problem: 'too-long' },
} as const satisfies Partial<Record<CaseName, Expected>>;

/** Where money is at stake: what waits, and what is never asked again. */
const EXPECTED_CLOUD = {
  'fails-in-stream': { problem: 'overloaded', mayHaveRun: true },
  'rate-limit-then-ok': { text: SAID, questions: 2, waits: [7000] },
  'rate-limit': { problem: 'rate-limited', questions: 3, waits: [2000, 6000] },
  'overloaded-then-ok': { text: SAID, questions: 2, waits: [2000] },
  'in-flight-then-ok': { text: SAID, questions: 2, waits: [2000] },
  'fails-before-words': { text: SAID, questions: 2, waits: [2000] },
} as const satisfies Partial<Record<CaseName, Expected>>;

/** Messages has a schema or nothing, and it never gets a temperature. */
const EXPECTED_MESSAGES = {
  'json-only': { json: true, text: JSON_SAID, level: 'none', questions: 2 },
  'no-json': { json: true, text: JSON_SAID, level: 'none', questions: 2 },
  'no-temperature': { text: SAID, temperature: 0.2 },
} as const satisfies Partial<Record<CaseName, Expected>>;

function checkResult(result: AskResult, expected: Expected): void {
  if (expected.problem !== undefined) {
    assert.ok(!result.ok, 'it answered');
    assert.equal(result.problem, expected.problem);
    assert.equal(result.mayHaveRun, expected.mayHaveRun === true);
    return;
  }
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.text, expected.text);
  assert.equal(result.finish, expected.finish ?? 'stop');
  assert.equal(result.schemaLevel, expected.level ?? null);
}

const PROVIDERS = ['openrouter', 'anthropic', 'openai', 'google', 'mistral', 'ollama', 'llamacpp', 'custom'] as const satisfies readonly ProviderId[];

for (const provider of PROVIDERS) {
  const isFree = isLocal(dialectOf(provider).place);
  const own = dialectOf(provider).protocol === 'anthropic-messages' ? EXPECTED_MESSAGES : null;
  // Where no field says how much to think, there is none to refuse.
  const noEffort: Expected = { text: SAID, questions: dialectOf(provider).effortField === null ? 1 : 2 };
  const table: [string, Expected][] = Object.entries({ ...EXPECTED, 'no-effort': noEffort, ...(isFree ? null : EXPECTED_CLOUD), ...own });
  describe('the adapter for ' + provider, () => {
    for (const [name, expected] of table) {
      for (const isStream of [false, true]) {
        it(`"${name}"${isStream ? ' as a stream' : ''}`, async () => {
          const { adapter, fake, waits, info } = benchOf({ provider });
          const pieces: string[] = [];
          const request: AskRequest = { ...(expected.json ? JSON_REQUEST : PLAIN), ...(expected.temperature === undefined ? null : { temperature: expected.temperature }) };
          const result = await adapter.ask({ info: { ...info('plain'), id: 'case:' + name }, request: isStream ? { ...request, onDelta: (words) => pieces.push(words) } : request });

          checkResult(result, expected);
          assert.equal(questionsTo(fake).length, expected.questions ?? 1);
          assert.deepEqual(waits, expected.waits ?? []);
          assert.doesNotMatch(pieces.join('') + JSON.stringify(result), new RegExp(THOUGHT + '|think>', 'u'));
          if (isStream && result.ok && expected.json === undefined) assert.equal(pieces.join(''), result.text);
        });
      }
    }
  });
}

// ───────────────────────── what the table cannot say ─────────────────────────

describe('the bill of an answer', () => {
  const usageOf = async (provider: ProviderId, name: CaseName) => {
    const { adapter, info } = benchOf({ provider });
    return (await adapter.ask({ info: info(name), request: PLAIN })).usage;
  };
  const { inputTokens, outputTokens, usd } = FAKE_USAGE;

  it('is the one of the provider, the dearer of its two numbers', async () => {
    assert.deepEqual(await usageOf('openrouter', 'bill'), { inputTokens, outputTokens, usd, usdFrom: 'provider' });
  });

  it('is computed from the tokens, with the thinking that Google counts in the total alone', async () => {
    const computed = { inputTokens, outputTokens, usd: inputTokens * PRICE.prompt + outputTokens * PRICE.completion, usdFrom: 'computed' };
    assert.deepEqual(await usageOf('openai', 'plain'), computed);
    assert.deepEqual(await usageOf('google', 'plain'), computed);
  });

  it('is unknown without numbers, and nothing at a local place', async () => {
    assert.deepEqual(await usageOf('openai', 'no-numbers'), { inputTokens: null, outputTokens: null, usd: null, usdFrom: 'unknown' });
    assert.deepEqual(await usageOf('ollama', 'plain'), { inputTokens, outputTokens, usd: 0, usdFrom: 'free' });
  });
});

describe('an answer that was only thinking', () => {
  it('is on the bill, and counts with the worst case where nobody says what it cost', async () => {
    const ask = async (price: ModelInfo['price']) => {
      const { adapter, info } = benchOf({ provider: 'openai' });
      const result = await adapter.ask({ info: { ...info('only-thinks'), price }, request: PLAIN });
      assert.ok(!result.ok);
      return [result.problem, result.usage.outputTokens, result.mayHaveRun];
    };
    assert.deepEqual(await ask(PRICE), ['cut-off', FAKE_USAGE.outputTokens, false]);
    assert.deepEqual(await ask(null), ['cut-off', FAKE_USAGE.outputTokens, true]);
  });
});

describe('a question that loses its answer', () => {
  const askSlowly = async (input: BenchInput) => {
    const { adapter, fake, info } = benchOf({ send: () => Promise.reject(new TypeError('Failed to fetch')), ...input });
    return { result: await adapter.ask({ info: info('plain'), request: PLAIN }), fake };
  };
  const problemAt = async (input: BenchInput) => {
    const { result } = await askSlowly(input);
    assert.ok(!result.ok);
    return { problem: result.problem, mayHaveRun: result.mayHaveRun };
  };

  it('is never asked again at a paid place, because it may be on the bill', async () => {
    for (const name of ['stream-breaks', 'fails-in-stream'] as const) {
      const { adapter, fake, waits, info } = benchOf({ provider: 'openrouter' });
      const result = await adapter.ask({ info: info(name), request: { ...PLAIN, onDelta: () => {} } });
      assert.ok(!result.ok);
      assert.equal(result.mayHaveRun, true, name);
      assert.equal(result.retryAfterMs, null);
      assert.equal(questionsTo(fake).length, 1);
      assert.deepEqual(waits, []);
    }
    assert.deepEqual(await problemAt({ provider: 'mistral' }), { problem: 'unreachable', mayHaveRun: true });
  });

  it('is asked once more at a local place, but not behind words that were already shown', async () => {
    const { adapter, waits, info } = benchOf({ provider: 'ollama', send: () => Promise.reject(new TypeError('Failed to fetch')) });
    const result = await adapter.ask({ info: info('plain'), request: PLAIN });
    assert.ok(!result.ok);
    assert.deepEqual([result.problem, result.mayHaveRun, waits], ['unreachable', false, [1000]]);

    const broken = benchOf({ provider: 'ollama' });
    await broken.adapter.ask({ info: broken.info('stream-breaks'), request: { ...PLAIN, onDelta: () => {} } });
    assert.equal(questionsTo(broken.fake).length, 1);
  });

  it('has a reason where the browser gives one', async () => {
    // Online when the question leaves, and no longer when its answer should come.
    const online = [true];
    assert.deepEqual(await problemAt({ provider: 'openrouter', around: { isOnline: () => online.pop() ?? false } }), { problem: 'offline', mayHaveRun: true });
    assert.deepEqual(await problemAt({ provider: 'openrouter', around: { isOnline: () => false } }), { problem: 'offline', mayHaveRun: false });
    assert.deepEqual(await problemAt({ provider: 'ollama', around: { permission: () => Promise.resolve('prompt') } }), { problem: 'permission-needed', mayHaveRun: false });
    assert.deepEqual(await problemAt({ provider: 'ollama', around: { permission: () => Promise.resolve('denied') } }), { problem: 'permission-denied', mayHaveRun: false });
    // At a typed address the permission says "prompt" also when the host is a public one, so it explains nothing.
    assert.deepEqual(await problemAt({ provider: 'custom', around: { permission: () => Promise.resolve('prompt') } }), { problem: 'unreachable', mayHaveRun: true });
    // A computer without the internet still reaches the server on it.
    const local = benchOf({ provider: 'ollama', around: { isOnline: () => false } });
    assert.equal((await local.adapter.ask({ info: local.info('plain'), request: PLAIN })).ok, true);
  });

  it('is opaque where the provider hides its errors and the list of models can still be read', async () => {
    const hidden: Visibility = { errors: false, retryAfter: false };
    const { adapter, info } = benchOf({ provider: 'openai', sees: hidden });
    const result = await adapter.ask({ info: info('no-funds'), request: PLAIN });
    assert.ok(!result.ok);
    assert.equal(result.problem, 'opaque');

    const stranger = benchOf({ provider: 'openai', sees: hidden, key: 'wrong' });
    const refused = await stranger.adapter.ask({ info: stranger.info('plain'), request: PLAIN });
    assert.ok(!refused.ok);
    assert.deepEqual([refused.problem, refused.mayHaveRun], ['key-rejected', false]);
  });
});

describe('a question that the caller stops', () => {
  it('ends at once, before and after it was sent', async () => {
    const { adapter, fake, info } = benchOf({ provider: 'openrouter' });
    const early = await adapter.ask({ info: info('plain'), request: { ...PLAIN, signal: AbortSignal.abort() } });
    assert.ok(!early.ok);
    assert.deepEqual([early.problem, early.mayHaveRun, fake.asked.length], ['stopped', false, 0]);

    const stop = new AbortController();
    const slow = adapter.ask({ info: info('slow'), request: { ...PLAIN, signal: stop.signal } });
    setImmediate(() => stop.abort());
    const late = await slow;
    assert.ok(!late.ok);
    assert.deepEqual([late.problem, late.mayHaveRun], ['stopped', true]);
  });

  it('leaves the row without a request when it was still waiting', async () => {
    const { adapter, fake, info } = benchOf({ provider: 'ollama' });
    const first = new AbortController();
    const second = new AbortController();
    const running = adapter.ask({ info: info('slow'), request: { ...PLAIN, signal: first.signal } });
    const waiting = adapter.ask({ info: info('plain'), request: { ...PLAIN, signal: second.signal } });
    second.abort();
    assert.deepEqual((({ ok }) => ok)(await waiting), false);
    first.abort();
    await running;
    assert.equal(questionsTo(fake).length, 1);
  });
});

describe('what is sent', () => {
  const sent = async (provider: ProviderId, { name = 'plain', request = PLAIN, change = {} }: { name?: CaseName; request?: AskRequest; change?: Partial<ModelInfo['caps']> } = {}) => {
    const { adapter, fake, info } = benchOf({ provider });
    const model = info(name);
    await adapter.ask({ info: { ...model, caps: { ...model.caps, ...change } }, request });
    return { body: lastBody(fake), headers: questionsTo(fake)[0]?.headers ?? new Headers() };
  };

  it('is the key, the type of the body, and no header that names this app', async () => {
    const { headers } = await sent('openrouter');
    assert.deepEqual([...headers.keys()].toSorted(), ['authorization', 'content-type']);
    assert.equal(headers.get('Authorization'), 'Bearer ' + GOOD_KEY);
  });

  it('asks OpenRouter for no provider that keeps prompts, and for one that holds the schema', async () => {
    assert.deepEqual((await sent('openrouter')).body['provider'], { data_collection: 'deny' });
    assert.deepEqual((await sent('openrouter', { name: 'strict-json', request: JSON_REQUEST })).body['provider'], { data_collection: 'deny', require_parameters: true });
    assert.deepEqual((await sent('openrouter', { name: 'json-only', request: JSON_REQUEST })).body['provider'], { data_collection: 'deny' });
  });

  it('drops temperature and keeps strict schema when OpenRouter returns 404 for require_parameters with temperature', async () => {
    const calls: JsonObject[] = [];
    const send: typeof fetch = (_input, init) => {
      const body = z.record(z.string(), jsonValueSchema).parse(JSON.parse(String(init?.body ?? '{}')));
      calls.push(body);
      if (body['temperature'] !== undefined) {
        return Promise.resolve(Response.json({ error: { code: 404, message: 'No endpoints found that can handle the requested parameters.' } }, { status: 404 }));
      }
      return Promise.resolve(Response.json({ choices: [{ message: { content: JSON_SAID }, finish_reason: 'stop' }] }));
    };
    const { adapter, info } = benchOf({ provider: 'openrouter', send });
    const result = await adapter.ask({ info: info('strict-json'), request: { ...JSON_REQUEST, temperature: 0 } });
    assert.ok(result.ok);
    assert.equal(result.schemaLevel, 'strict');
    assert.equal(calls.length, 2);
    assert.equal(calls[0]?.['temperature'], 0);
    assert.equal(calls[1]?.['temperature'], undefined);
    assert.deepEqual(calls[1]?.['provider'], { data_collection: 'deny', require_parameters: true });

    // When the provider list already reports takesTemperature: false, temperature is omitted on the first try.
    calls.length = 0;
    const model = info('strict-json');
    const direct = await adapter.ask({ info: { ...model, caps: { ...model.caps, takesTemperature: false } }, request: { ...JSON_REQUEST, temperature: 0 } });
    assert.ok(direct.ok);
    assert.equal(direct.schemaLevel, 'strict');
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.['temperature'], undefined);
  });

  it('puts the schema into the text where the model would not see it', async () => {
    const systemOf = async (provider: ProviderId, name: CaseName) => JSON.stringify((await sent(provider, { name, request: JSON_REQUEST })).body['messages']);
    assert.doesNotMatch(await systemOf('openai', 'strict-json'), /fit this JSON schema/u);
    assert.match(await systemOf('openai', 'json-only'), /fit this JSON schema/u);
    assert.match(await systemOf('ollama', 'strict-json'), /fit this JSON schema/u);
  });

  it('leaves room for thinking that nobody can switch off, and keeps to the longest answer', async () => {
    const limitWith = async (change: Partial<ModelInfo['caps']>, provider: ProviderId = 'openrouter') => (await sent(provider, { change })).body['max_tokens'];
    assert.equal(await limitWith({ effort: ['low', 'high'] }), 500 + THINKING_ROOM);
    assert.equal(await limitWith({ effort: ['none', 'low'] }), 500);
    assert.equal(await limitWith({ effort: ['low'], maxOutputTokens: 800 }), 800);
    assert.equal(await limitWith({ effort: [] }), 500);
    assert.equal(await limitWith({ effort: [] }, 'custom'), 500 + THINKING_ROOM);
    // A test on this device has seen that it thinks all the same.
    assert.equal(await limitWith({ effort: ['none', 'low'], alwaysThinks: true }), 500 + THINKING_ROOM);
  });

  it('gives the room to the thinking only: the words end at the limit of the caller, as a stream and as a whole', async () => {
    const answerWith = async ({ effort, maxTokens, onDelta }: { effort: ModelInfo['caps']['effort']; maxTokens: number; onDelta?: (words: string) => void }) => {
      const { adapter, fake, info } = benchOf({ provider: 'openrouter' });
      const model = info('plain');
      const result = await adapter.ask({ info: { ...model, caps: { ...model.caps, effort } }, request: { ...PLAIN, maxTokens, onDelta } });
      assert.ok(result.ok);
      return { text: result.text, finish: result.finish, isStream: lastBody(fake)['stream'] === true, usd: result.usage.usdFrom };
    };
    // Two tokens are twelve letters at most. Nobody listens, and it still streams, because only a stream can be ended.
    assert.deepEqual(await answerWith({ effort: ['low'], maxTokens: 2 }), { text: SAID.slice(0, 12), finish: 'length', isStream: true, usd: 'unknown' });
    const pieces: string[] = [];
    await answerWith({ effort: ['low'], maxTokens: 2, onDelta: (words) => pieces.push(words) });
    assert.equal(pieces.join(''), SAID.slice(0, 12));
    assert.equal((await answerWith({ effort: ['low'], maxTokens: 500 })).text, SAID);
    // Where thinking is off, the provider keeps to the limit, and there is a bill for the whole answer.
    assert.deepEqual(await answerWith({ effort: ['none', 'low'], maxTokens: 2 }), { text: SAID, finish: 'stop', isStream: false, usd: 'computed' });
  });

  it('is nothing when the text cannot fit', async () => {
    const { adapter, fake, info } = benchOf({ provider: 'openrouter' });
    const model = info('plain');
    const result = await adapter.ask({ info: { ...model, caps: { ...model.caps, contextTokens: 1000 } }, request: { ...PLAIN, system: 'x'.repeat(3000) } });
    assert.ok(!result.ok);
    assert.deepEqual([result.problem, fake.asked.length], ['too-long', 0]);
  });

  it('reaches fetch without an owner, as a browser asks for it', async () => {
    let owner: string | undefined;
    const send: typeof fetch = function send(this: { name?: string } | undefined) {
      owner = this === undefined ? 'nobody' : 'somebody';
      return Promise.resolve(Response.json({ choices: [{ message: { content: 'x' }, finish_reason: 'stop' }] }));
    };
    const { adapter, info } = benchOf({ provider: 'openrouter', send });
    await adapter.ask({ info: info('plain'), request: PLAIN });
    assert.equal(owner, 'nobody');
  });
});

const page: typeof fetch = () => Promise.resolve(new Response('<html></html>', { headers: { 'Content-Type': 'text/html' } }));

describe('the check of a connection', () => {
  const checkOf = (input: BenchInput) => benchOf(input).adapter.check();

  it('reads what OpenRouter says about the key and the models', async () => {
    const check = await checkOf({ provider: 'openrouter' });
    assert.ok(check.ok);
    assert.deepEqual(check.account, { limitUsd: 5, leftUsd: 4.5, endsAt: '2027-01-26T00:00:00Z' });
    assert.deepEqual(check.models[0], {
      id: 'case:plain',
      name: 'Fake: case:plain',
      caps: { schema: 'strict', effort: ['low', 'medium', 'high'], canStream: true, canStreamWithSchema: true, alwaysThinks: true, contextTokens: 90_000, maxOutputTokens: 8000 },
      capsFrom: 'provider',
      price: { prompt: 0.000001, completion: 0.000004 },
      priceFrom: 'provider',
    });
  });

  it('refuses a bad key everywhere, also where the list is open or the status is 400', async () => {
    for (const provider of ['openrouter', 'anthropic', 'openai', 'google', 'mistral'] as const) {
      assert.deepEqual(await checkOf({ provider, key: 'wrong' }), { ok: false, problem: 'key-rejected' }, provider);
      assert.deepEqual(await checkOf({ provider, key: null }), { ok: false, problem: 'needs-key' }, provider);
    }
  });

  it('names a model as the others do, and offers none that cannot answer', async () => {
    const google = await checkOf({ provider: 'google' });
    assert.ok(google.ok);
    assert.equal(google.models[0]?.id, 'case:plain');
    assert.equal(google.models.some(({ id }) => id.includes('embed')), false);
  });

  it('names every model so that a question with this name is answered', async () => {
    for (const provider of PROVIDERS) {
      const { adapter } = benchOf({ provider });
      const check = await adapter.check();
      const plain = check.ok ? check.models.find(({ id }) => id.includes('plain')) : undefined;
      assert.ok(plain !== undefined, provider);
      const result = await adapter.ask({ info: plain, request: PLAIN });
      assert.equal(result.ok && result.text, SAID, provider);
    }
  });

  it('knows a file of llama.cpp by its name and not by its path', async () => {
    const check = await checkOf({ provider: 'llamacpp', key: null });
    assert.ok(check.ok);
    assert.equal(check.models[0]?.name, 'plain');
    assert.equal(check.models[0]?.caps.contextTokens, 8192);
    assert.equal(check.models[0]?.priceFrom, 'free');
  });

  it('waits as long as the learner reads the question of the browser, and else no longer than it has to', async () => {
    const limitWith = async (provider: ProviderId, state: 'prompt' | 'granted') => {
      let signal: AbortSignal | null | undefined;
      const send: typeof fetch = (_input, init) => {
        signal = init?.signal;
        return Promise.resolve(Response.json({ data: [] }));
      };
      await checkOf({ provider, send, around: { permission: () => Promise.resolve(state) } });
      return signal ?? null;
    };
    assert.deepEqual([await limitWith('ollama', 'prompt'), await limitWith('custom', 'prompt')], [null, null]);
    assert.ok((await limitWith('ollama', 'granted')) !== null);
  });

  it('says unreachable for an address where nothing speaks this protocol', async () => {
    assert.deepEqual(await checkOf({ provider: 'custom', send: page }), { ok: false, problem: 'unreachable' });
  });
});

describe('over a real connection', () => {
  it('streams, breaks and stops as it does in the table', async () => {
    const fake = createFakeChat('ollama');
    const { baseUrl, close } = await serveFake({ fake });
    const { info } = benchOf({ provider: 'ollama' });
    const surroundings: Surroundings = { isOnline: () => true, permission: () => Promise.resolve('unknown'), now: () => performance.now(), sleep: () => Promise.resolve(), random: () => 0.5 };
    const adapter = createWireAdapter({ send: fetch, dialect: dialectOf('ollama'), place: 'this-computer', baseUrl, readKey: () => null, surroundings });
    const problemOf = async (request: AskRequest, name: CaseName) => {
      const result = await adapter.ask({ info: info(name), request });
      return result.ok ? null : result.problem;
    };
    try {
      const pieces: string[] = [];
      const result = await adapter.ask({ info: info('thinks-in-text'), request: { ...PLAIN, onDelta: (words) => pieces.push(words) } });
      assert.ok(result.ok);
      assert.deepEqual([result.text, pieces.join('')], [SAID, SAID]);
      assert.equal(await problemOf({ ...PLAIN, onDelta: () => {} }, 'stream-breaks'), 'unreachable');
      assert.equal(await problemOf({ ...PLAIN, signal: AbortSignal.timeout(50) }, 'slow'), 'stopped');
    } finally {
      await close();
    }
    assert.deepEqual(await adapter.check(), { ok: false, problem: 'unreachable' });
  });
});

describe('the place of a gate', () => {
  it('follows from its target', () => {
    assert.deepEqual((['openrouter', 'loopback:11434', 'https://ai.example.test', 'http://192.168.1.10:11434'] as const).map(placeOf), ['cloud', 'this-computer', 'address', 'home-network']);
  });
});

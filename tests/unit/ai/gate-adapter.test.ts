/**
 * A gate with the real adapter, and the fake provider of LAYER behind it. What an adapter does alone is in
 * port-conformance.test.ts. Here is what only shows when a page, a gate and an adapter work together.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { adapterFor } from '#app/lib/ai/model/adapter-for';
import { linkGate } from '#app/lib/ai/model/gate-link';
import type { GateHostPorts } from '#app/lib/ai/model/gate-host';
import type { GateTarget } from '#app/lib/ai/model/gate-rpc';
import type { AskResult, ModelInfo, PortableSchema, ProviderId } from '#app/lib/ai/model/port';
import { FAKE_USAGE, JSON_SAID, modelOf, SAID, type CaseName } from '../../support/fake-providers/cases';
import { createFakeProvider } from '../../support/fake-providers/any';
import { createFakeChat } from '../../support/fake-providers/chat';
import { GOOD_KEY } from '../../support/fake-providers/fake';
import { ASK, channelTo, infoOf, inTheCloud, memoryKeys, unanswered } from './gate-fakes';

const { stream: _stream, ...REQUEST } = ASK;
const WORD: PortableSchema = {
  type: 'object',
  properties: { word: { type: 'string' }, article: { type: 'string' } },
  required: ['word', 'article'],
  additionalProperties: false,
};

const modelFor = (name: CaseName, more: Partial<ModelInfo> = {}): ModelInfo => ({ ...infoOf(modelOf(name)), ...more });
const textOf = (result: AskResult): string => (result.ok ? result.text : result.problem);

interface Setting {
  provider?: ProviderId;
  target?: GateTarget;
  baseUrl?: string;
  ports?: Partial<GateHostPorts>;
}

/** Ollama on this computer, when nothing else is said. */
function connect({ provider = 'ollama', target = 'loopback:11434', baseUrl = 'http://localhost:11434/v1', ports = {} }: Setting = {}) {
  const fake = createFakeProvider(provider);
  const { openChannel } = channelTo({
    makeAdapter: adapterFor(target),
    send: (input, init) => fake.answer(new Request(input, init)),
    ...ports,
  });
  return { fake, gate: linkGate({ connection: { id: 'c1', provider, baseUrl, target }, database: 'db', openChannel }) };
}

const ANTHROPIC: Setting = { provider: 'anthropic', target: 'anthropic', baseUrl: 'https://api.anthropic.com/v1', ports: { makeAdapter: inTheCloud } };
const OPENAI: Setting = { provider: 'openai', target: 'openai', baseUrl: 'https://api.openai.com/v1', ports: { makeAdapter: inTheCloud } };

const noAdapter = (): never => {
  throw new Error('No adapter');
};

describe('a gate with the real adapter', () => {
  it('answers, streams, and gives strict JSON', async () => {
    const { gate, fake } = connect();
    assert.equal(textOf(await gate.ask(modelFor('plain'), REQUEST)), SAID);

    const heard: string[] = [];
    assert.equal(textOf(await gate.ask(modelFor('plain'), { ...REQUEST, onDelta: (text) => heard.push(text) })), SAID);
    assert.ok(heard.length > 1, 'it came in one piece');
    assert.equal(heard.join(''), SAID);

    const caps = { ...infoOf('m').caps, schema: 'strict' } as const;
    const word = await gate.ask(modelFor('strict-json', { caps }), { ...REQUEST, json: { name: 'word', schema: WORD } });
    assert.deepEqual([textOf(word), word.ok && word.schemaLevel], [JSON_SAID, 'strict']);
    assert.ok(JSON.stringify(fake.asked.at(-1)?.body).includes('json_schema'));
  });

  it('counts with the price that the page knows', async () => {
    const { gate } = connect({ ...OPENAI, ports: { ...OPENAI.ports, keysIn: () => memoryKeys({ c1: GOOD_KEY }).store } });
    const { usage } = await gate.ask(modelFor('plain', { price: { prompt: 0.01, completion: 0.1 }, priceFrom: 'bundled' }), REQUEST);
    assert.deepEqual(usage, { inputTokens: FAKE_USAGE.inputTokens, outputTokens: FAKE_USAGE.outputTokens, usd: 3, usdFrom: 'computed' });
  });

  it('asks a server on this computer one question at a time', async () => {
    let atOnce = 0;
    let most = 0;
    const fake = createFakeChat('ollama');
    const { gate } = connect({
      ports: {
        send: async (input, init) => {
          atOnce += 1;
          most = Math.max(most, atOnce);
          const response = await fake.answer(new Request(input, init));
          atOnce -= 1;
          return response;
        },
      },
    });
    const answers = await Promise.all([1, 2, 3].map(() => gate.ask(modelFor('plain'), REQUEST)));
    assert.deepEqual([answers.map((answer) => textOf(answer)), most], [[SAID, SAID, SAID], 1]);
  });

  it('stops a question that waits for its first word', async () => {
    const controller = new AbortController();
    const { gate } = connect({
      ports: {
        send: (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
            controller.abort();
          }),
      },
    });
    assert.deepEqual(await gate.ask(modelFor('slow'), { ...REQUEST, signal: controller.signal }), unanswered('stopped'));
  });

  it('drops a bad key, and works with the good one after it', async () => {
    const { gate, fake } = connect(OPENAI);
    assert.deepEqual(await gate.giveKey('wrong-key', { stay: false }), { ok: false, problem: 'key-rejected' });
    assert.equal(gate.state()?.hasKey, false);
    const before = fake.asked.length;
    assert.deepEqual(await gate.ask(modelFor('plain'), REQUEST), unanswered('needs-key'));
    assert.equal(fake.asked.length, before, 'a question left without a key');
    assert.equal((await gate.giveKey(GOOD_KEY, { stay: false })).ok, true);
    assert.equal(textOf(await gate.ask(modelFor('plain'), REQUEST)), SAID);
  });

  it('speaks the protocol of Anthropic: checks the key, streams, and gives strict JSON', async () => {
    const { gate, fake } = connect(ANTHROPIC);
    assert.deepEqual(await gate.giveKey('wrong-key', { stay: false }), { ok: false, problem: 'key-rejected' });
    const check = await gate.giveKey(GOOD_KEY, { stay: false });
    assert.equal(check.ok && check.models.length > 20, true);

    const heard: string[] = [];
    assert.equal(textOf(await gate.ask(modelFor('plain'), { ...REQUEST, onDelta: (text) => heard.push(text) })), SAID);
    assert.equal(heard.join(''), SAID);
    const word = await gate.ask(modelFor('strict-json'), { ...REQUEST, json: { name: 'word', schema: WORD } });
    assert.deepEqual([textOf(word), word.ok && word.schemaLevel], [JSON_SAID, 'strict']);
    assert.equal(fake.asked.at(-1)?.headers.get('x-api-key'), GOOD_KEY);
  });

  it('sends nothing where no adapter speaks the protocol, and can still forget the key', async () => {
    const { held, store } = memoryKeys({ c1: 'sk' });
    const { gate, fake } = connect({ ...ANTHROPIC, ports: { keysIn: () => store, makeAdapter: noAdapter } });
    assert.deepEqual(await gate.check(), { ok: false, problem: 'failed' });
    assert.equal(textOf(await gate.ask(modelFor('plain'), REQUEST)), 'failed');
    assert.equal(fake.asked.length, 0);
    await gate.forget();
    assert.equal(held.size, 0);
  });
});

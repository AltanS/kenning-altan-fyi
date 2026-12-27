/** The model that the browser brings itself, over a Prompt API that does what Chrome 159 does. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createBrowserModel } from '#app/lib/ai/model/adapters/browser';
import type { Desk } from '#app/lib/ai/model/desks';
import { keepConnections } from '#app/lib/ai/model/kept-connections';
import { infoOf } from '#app/lib/ai/model/model-info';
import { createModelLayer } from '#app/lib/ai/model/model-layer';
import { dialectOf, type AskRequest, type AskResult, type Connection, type ModelInfo } from '#app/lib/ai/model/port';
import { createRouter } from '#app/lib/ai/model/router';
import { problemLineOf } from '#app/lib/ai/tutor/copy-keys';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { createMemoryStore } from '#app/lib/store/memory';
import { createFakeLanguageModel, type FakeLanguageModelInput } from '../../support/fake-language-model';

const NANO: ModelInfo = infoOf({ id: 'gemini-nano', dialect: dialectOf('browser'), place: 'browser', listed: null, bundled: null, probe: null });
const FREE = { inputTokens: null, outputTokens: null, usd: 0, usdFrom: 'free' };
const REQUEST: AskRequest = {
  purpose: 'test',
  system: 'You teach German.',
  messages: [
    { role: 'user', content: 'What is "Baum"?' },
    { role: 'assistant', content: 'A tree.' },
    { role: 'user', content: 'And "Regen"?' },
  ],
  maxTokens: 100,
  thinking: 'off',
  langs: ['de', 'en'],
};
const SCHEMA = { type: 'object', properties: { word: { type: 'string' } }, required: ['word'], additionalProperties: false } satisfies NonNullable<AskRequest['json']>['schema'];
const JSON_REQUEST: AskRequest = { ...REQUEST, json: { name: 'word', schema: SCHEMA } };

function setup(input: FakeLanguageModelInput = {}) {
  const fake = createFakeLanguageModel(input);
  return { fake, model: createBrowserModel(fake.env) };
}

const problemOf = (result: AskResult) => (result.ok ? null : result.problem);

describe('whether the browser has a model', () => {
  it('is said without a download', async () => {
    const answers = [
      { availability: 'available', state: 'ready', problem: null },
      { availability: 'downloadable', state: 'needs-download', problem: 'not-installed' },
      { availability: 'downloading', state: 'needs-download', problem: 'not-installed' },
      { availability: 'unavailable', state: 'unavailable', problem: 'not-supported' },
    ] as const;
    for (const { availability, state, problem } of answers) {
      const { fake, model } = setup({ availability });
      assert.deepEqual(await model.status(['de', 'en']), { state });
      const check = await model.check();
      assert.equal(check.ok ? null : check.problem, problem);
      assert.equal(problemOf(await model.ask(NANO, REQUEST)), problem);
      assert.equal(fake.availability, availability);
    }
  });

  it('is no in a browser without the API', async () => {
    const model = createBrowserModel({ ...createFakeLanguageModel().env, api: () => null });
    assert.deepEqual(await model.status(['en']), { state: 'unavailable' });
    assert.deepEqual(await model.check(), { ok: false, problem: 'not-supported' });
    assert.equal(problemOf(await model.ask(NANO, REQUEST)), 'not-supported');
  });

  it('is one free model with its languages, and another name in Edge', async () => {
    const check = await setup().model.check();
    assert.ok(check.ok);
    assert.deepEqual(check.models, [{ ...NANO, name: 'Gemini Nano' }]);
    assert.deepEqual(check.models[0]?.langs, ['en', 'es', 'de']);
    const inEdge = await setup({ isEdge: true }).model.check();
    assert.deepEqual(inEdge.ok && inEdge.models.map(({ id, name }) => [id, name]), [['aion-instruct', 'Aion Instruct']]);
  });
});

describe('the download', () => {
  it('starts in the same tick as the tap, tells how far it is, and leaves no session behind', async () => {
    const { fake, model } = setup({ availability: 'downloadable', isTapped: true });
    const progress: number[] = [];
    const api = fake.env.api();
    assert.ok(api);
    let isCreated = false;
    const watched = createBrowserModel({ ...fake.env, api: () => ({ ...api, create: (options) => {
      isCreated = true;
      return api.create(options);
    } }) });
    const done = watched.download(['de', 'en'], { onProgress: (loaded) => progress.push(loaded) });
    assert.equal(isCreated, true);
    assert.equal((await watched.status(['de', 'en'])).state, 'downloading');
    await done;
    assert.deepEqual(progress, [0, 0.5, 1]);
    assert.deepEqual(await watched.status(['de', 'en']), { state: 'ready' });
    assert.deepEqual(fake.sessions.map(({ isDestroyed }) => isDestroyed), [true]);
    assert.equal(problemOf(await model.ask(NANO, REQUEST)), null);
  });

  it('needs a tap, and stops with its signal', async () => {
    const { fake, model } = setup({ availability: 'downloadable' });
    // Chrome 159 starts one without a tap too, so the browser must not even be asked.
    const isAsked = createBrowserModel({ ...fake.env, api: () => ({ ...fake.env.api(), availability: async () => 'downloadable', create: () => assert.fail('the browser was asked') }) });
    await assert.rejects(isAsked.download(['en']), new EngineError('needs-tap'));
    assert.deepEqual(await isAsked.status(['en']), { state: 'needs-download' });
    await assert.rejects(model.download(['en']), new EngineError('needs-tap'));
    await assert.rejects(setup({ availability: 'downloadable', isTapped: true }).model.download(['en'], { signal: AbortSignal.abort() }), { name: 'AbortError' });
  });
});

describe('a question to the model of the browser', () => {
  it('is one session with what was said before, and streams', async () => {
    const { fake, model } = setup({ replies: [{ words: ['It is ', '"rain".'] }] });
    const heard: string[] = [];
    const result = await model.ask(NANO, { ...REQUEST, onDelta: (words) => heard.push(words) });
    assert.deepEqual(result, { ok: true, text: 'It is "rain".', finish: 'stop', usage: FREE, schemaLevel: null, model: 'gemini-nano', ms: { first: 10, total: 20 } });
    assert.deepEqual(heard, ['It is ', '"rain".']);

    const [session] = fake.sessions;
    assert.ok(session);
    const text = [{ type: 'text', languages: ['de', 'en'] }];
    assert.deepEqual([session.options.expectedInputs, session.options.expectedOutputs], [text, text]);
    assert.deepEqual(session.options.initialPrompts, [{ role: 'system', content: 'You teach German.' }, ...REQUEST.messages.slice(0, 2)]);
    assert.deepEqual(session.prompts.map(({ input }) => input), ['And "Regen"?']);
    assert.equal(session.isDestroyed, true);
  });

  it('knows nothing of the question before it', async () => {
    const { fake, model } = setup();
    await model.ask(NANO, REQUEST);
    await model.ask(NANO, REQUEST);
    assert.deepEqual(fake.sessions.map(({ prompts }) => prompts.length), [1, 1]);
  });

  it('waits for the one before it, and lets a tap go first', async () => {
    const { model } = setup();
    const order: string[] = [];
    const ask = async (name: string, more: Partial<AskRequest> = {}) => {
      await model.ask(NANO, { ...REQUEST, ...more });
      order.push(name);
    };
    await Promise.all([ask('first'), ask('course', { background: true }), ask('tap')]);
    assert.deepEqual(order, ['first', 'tap', 'course']);
  });

  it('stops with the signal of the caller, also while it waits', async () => {
    const { fake, model } = setup({ replies: [{ words: ['It'], hangs: true }] });
    const stop = new AbortController();
    const running = model.ask(NANO, { ...REQUEST, signal: stop.signal, onDelta: () => stop.abort() });
    const waiting = model.ask(NANO, { ...REQUEST, signal: stop.signal });
    assert.deepEqual([problemOf(await running), problemOf(await waiting)], ['stopped', 'stopped']);
    assert.deepEqual(fake.sessions.map(({ isDestroyed }) => isDestroyed), [true]);
  });

  it('is cut where it goes round in circles, because the browser takes no limit', async () => {
    const { fake, model } = setup({ replies: [{ words: Array.from({ length: 50 }, () => 'again '), hangs: true }] });
    const heard: string[] = [];
    const result = await model.ask(NANO, { ...REQUEST, maxTokens: 10, onDelta: (words) => heard.push(words) });
    assert.ok(result.ok);
    assert.deepEqual([result.finish, result.text.length, heard.join('')], ['length', 60, result.text]);
    assert.equal(fake.sessions[0]?.isDestroyed, true);
  });

  it('that fails has a problem, no price, and may be asked again', async () => {
    const problems = [
      ['QuotaExceededError', 'too-long'],
      ['NotReadableError', 'refused'],
      ['UnknownError', 'device-failed'],
      ['InvalidStateError', 'device-failed'],
    ] as const;
    for (const [error, problem] of problems) {
      const { fake, model } = setup({ replies: [{ words: ['It'], error }] });
      assert.deepEqual(await model.ask(NANO, REQUEST), { ok: false, problem, usage: FREE, retryAfterMs: null, mayHaveRun: false });
      assert.equal(fake.sessions[0]?.isDestroyed, true);
    }
  });
});

describe('JSON from the model of the browser', () => {
  it('is held to the schema by the browser', async () => {
    const { fake, model } = setup({ replies: [{ words: ['{"word":', '"Regen"}'] }] });
    const result = await model.ask(NANO, JSON_REQUEST);
    assert.ok(result.ok);
    assert.deepEqual([result.text, result.schemaLevel], ['{"word":"Regen"}', 'strict']);
    assert.deepEqual(fake.sessions[0]?.prompts[0]?.options.responseConstraint, SCHEMA);
    assert.equal(fake.sessions[0]?.options.initialPrompts?.[0]?.content, 'You teach German.');
  });

  it('is asked for in words when the browser does not take the schema', async () => {
    const { fake, model } = setup({ replies: [{ error: 'NotSupportedError' }, { words: ['```json\n{"word":"Regen"}\n```'] }] });
    const result = await model.ask(NANO, JSON_REQUEST);
    assert.ok(result.ok);
    assert.deepEqual([result.text, result.schemaLevel], ['{"word":"Regen"}', 'none']);
    assert.equal(fake.sessions[1]?.prompts[0]?.options.responseConstraint, undefined);
    assert.match(fake.sessions[1]?.options.initialPrompts?.[0]?.content ?? '', /fit this JSON schema/u);
    assert.deepEqual(fake.sessions.map(({ isDestroyed }) => isDestroyed), [true, true]);
  });
});

describe('Turkish, which this model does not know', () => {
  const CONNECTION: Connection = { id: 'b', provider: 'browser', protocol: 'prompt-api', place: 'browser', baseUrl: null, target: null, label: 'This browser', addedAt: 0 };

  it('is refused before anything is asked, with a line that leads to another model', async () => {
    const { fake, model } = setup();
    const port = createRouter({ find: async () => CONNECTION, desks: { of: () => model }, infos: { of: async () => NANO }, onResult: () => {} });
    const ref = { connectionId: 'b', model: 'gemini-nano' };
    for (const langs of [['tr', 'en'], ['de', 'tr'], ['tr']] as const) assert.equal(problemOf(await port.ask(ref, { ...REQUEST, langs })), 'no-language');
    assert.equal(fake.sessions.length, 0);
    assert.equal(problemOf(await port.ask(ref, REQUEST)), null);
    assert.deepEqual((await port.info(ref))?.langs, ['en', 'es', 'de']);
    assert.deepEqual(problemLineOf('no-language'), { key: 'tutor:problem.noLanguage', action: 'settings' });
  });

  it('is refused by the browser too, for whoever asks the model without the router', async () => {
    const { fake, model } = setup();
    assert.equal(problemOf(await model.ask(NANO, { ...REQUEST, langs: ['tr', 'en'] })), 'no-language');
    assert.equal(fake.sessions.length, 0);
  });
});

describe('the browser among the connections', () => {
  function layerWith(input: FakeLanguageModelInput) {
    const { fake, model } = setup(input);
    const store = createMemoryStore();
    const none: Desk = { check: () => Promise.resolve({ ok: false, problem: 'not-supported' }), ask: () => Promise.reject(new Error('Nobody asks this one.')) };
    const layer = createModelLayer({
      kept: keepConnections(store.kv),
      live: store.live,
      linkGate: () => assert.fail('A model of the browser needs no gate.'),
      engines: { device: none, browser: model },
      permission: () => Promise.resolve('unknown'),
      findBundled: () => null,
      now: () => 1000,
      newId: () => 'new',
    });
    return { ...layer, fake, model };
  }

  it('is there as soon as its model can answer, and a list starts no download', async () => {
    const { connections, fake, model } = layerWith({ availability: 'downloadable', isTapped: true });
    assert.deepEqual(await connections.list(), []);
    assert.deepEqual([fake.availability, fake.sessions.length], ['downloadable', 0]);
    await model.download(['en', 'es', 'de']);
    const [browser, ...others] = await connections.list();
    assert.deepEqual([browser?.id, browser?.status, others], ['browser', { state: 'ready', account: null, isKeyKept: false, models: 1 }, []]);
  });

  it('answers as the tutor in a language that it knows, and says no to another one', async () => {
    const { connections, port, fake } = layerWith({});
    const ref = { connectionId: 'browser', model: 'gemini-nano' };
    await connections.setRole('tutor', ref);
    assert.deepEqual((await connections.roles()).tutor, ref);
    assert.equal(problemOf(await port.ask(ref, REQUEST)), null);
    assert.equal(problemOf(await port.ask(ref, { ...REQUEST, langs: ['tr', 'en'] })), 'no-language');
    assert.equal(fake.sessions.length, 1);
    // Chrome takes the model away when the disk is full.
    fake.availability = 'downloadable';
    assert.equal(problemOf(await port.ask(ref, REQUEST)), 'not-installed');
  });
});

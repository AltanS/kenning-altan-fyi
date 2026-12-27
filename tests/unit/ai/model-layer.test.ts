/**
 * The connections and the router together, over real gates with a fake provider behind them. What a gate does alone is
 * in gate-host.test.ts, what an adapter does in port-conformance.test.ts.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';

import type { Desk } from '#app/lib/ai/model/desks';
import { startingCaps } from '#app/lib/ai/model/caps';
import { linkGate } from '#app/lib/ai/model/gate-link';
import type { GateHostPorts } from '#app/lib/ai/model/gate-host';
import { keepConnections } from '#app/lib/ai/model/kept-connections';
import { createModelLayer, type ModelLayerDeps } from '#app/lib/ai/model/model-layer';
import { dialectOf, NO_USAGE, type AiProblem, type AskRequest, type ModelRef } from '#app/lib/ai/model/port';
import { bundledModel } from '#app/lib/ai/model/prices';
import { keepStoppedFiles } from '#app/lib/ai/model/stopped-files';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { modelOf, SAID } from '../../support/fake-providers/cases';
import { createFakeChat } from '../../support/fake-providers/chat';
import { asFetch, GOOD_KEY } from '../../support/fake-providers/fake';
import { fakePacks } from '../model/fakes';
import { channelTo, inTheCloud, memoryKeys } from './gate-fakes';

const REQUEST: AskRequest = { purpose: 'test', system: 'You help.', messages: [{ role: 'user', content: 'Hallo' }], maxTokens: 500, thinking: 'off' };
const MODEL = modelOf('plain');

const silent: Desk = {
  check: () => Promise.resolve({ ok: false, problem: 'not-installed' }),
  ask: () => Promise.resolve({ ok: false, problem: 'not-installed', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false }),
};

interface PageInput {
  store?: Store;
  held?: ReturnType<typeof memoryKeys>;
  ports?: Partial<GateHostPorts>;
  deps?: Partial<ModelLayerDeps>;
}

/** One page of the app, with a provider that takes GOOD_KEY. A second page over the same store is a second tab. */
function openPage({ store = createMemoryStore(), held = memoryKeys(), ports = {}, deps = {} }: PageInput = {}) {
  const fake = createFakeChat('openrouter');
  const { openChannel, channels } = channelTo({ makeAdapter: inTheCloud, keysIn: () => held.store, send: asFetch(fake), ...ports });
  let lastId = 0;
  const layer = createModelLayer({
    kept: keepConnections(store.kv),
    live: store.live,
    linkGate: (connection) => linkGate({ connection, database: 'db', openChannel }),
    engines: { device: silent, browser: silent },
    permission: () => Promise.resolve('unknown'),
    findBundled: bundledModel,
    now: () => 1000,
    newId: () => 'id-' + (lastId += 1),
    ...deps,
  });
  return { ...layer, fake, channels, store, held };
}

type Page = ReturnType<typeof openPage>;

async function connected(page: Page, { stay = true }: { stay?: boolean } = {}): Promise<ModelRef> {
  const { id } = await page.connections.add({ provider: 'openrouter' });
  assert.equal((await page.connections.giveKey(id, GOOD_KEY, { stay })).ok, true);
  return { connectionId: id, model: MODEL };
}

const statusOf = async ({ connections }: Page) => (await connections.list())[0]?.status;
const problemOf = async (page: Page, ref: ModelRef): Promise<AiProblem | null> => {
  const result = await page.port.ask(ref, REQUEST);
  return result.ok ? null : result.problem;
};

describe('a connection', () => {
  it('is checked with its key, and then answers', async () => {
    const page = openPage();
    const { id, status, label, target } = await page.connections.add({ provider: 'openrouter' });
    assert.deepEqual([status, label, target], [{ state: 'unchecked', since: null }, 'OpenRouter', 'openrouter']);
    assert.equal(page.channels.length, 0, 'a gate started before anybody needed it');

    const check = await page.connections.giveKey(id, GOOD_KEY, { stay: true });
    assert.ok(check.ok);
    assert.ok(check.models.some((model) => model.id === MODEL));
    assert.deepEqual(await statusOf(page), { state: 'ready', account: { limitUsd: 5, leftUsd: 4.5, endsAt: '2027-01-26T00:00:00Z' }, isKeyKept: true, models: check.models.length });

    const result = await page.port.ask({ connectionId: id, model: MODEL }, REQUEST);
    assert.ok(result.ok);
    assert.equal(result.text, SAID);
    assert.equal(page.channels.length, 1);
  });

  it('streams through the router and stops with the signal of the caller', async () => {
    const page = openPage();
    const ref = await connected(page);
    const pieces: string[] = [];
    await page.port.ask(ref, { ...REQUEST, onDelta: (words) => pieces.push(words) });
    assert.equal(pieces.join(''), SAID);
    assert.ok(pieces.length > 1);

    const stop = new AbortController();
    const slow = page.port.ask({ ...ref, model: modelOf('slow') }, { ...REQUEST, signal: stop.signal });
    setTimeout(() => stop.abort(), 5);
    const result = await slow;
    assert.ok(!result.ok);
    assert.equal(result.problem, 'stopped');
  });

  it('comes back in the next page with a kept key, and asks for it where it was not kept', async () => {
    const first = openPage();
    const ref = await connected(first);
    const second = openPage({ store: first.store, held: first.held });
    assert.deepEqual(await statusOf(second), { state: 'unchecked', since: null });
    assert.equal(await problemOf(second, ref), null);
    const answered = await statusOf(second);
    assert.ok(answered?.state === 'ready');
    assert.equal(answered.models, 0, 'an answer has listed no models');

    await second.connections.setStay(false);
    const third = openPage({ store: first.store, held: first.held });
    assert.deepEqual(await statusOf(third), { state: 'needs-key' });
    assert.equal(third.channels.length, 0);
    assert.equal(await problemOf(third, ref), 'needs-key');
  });

  it('says what is wrong with a bad key, and keeps none', async () => {
    const page = openPage();
    const { id } = await page.connections.add({ provider: 'openrouter' });
    assert.deepEqual(await page.connections.giveKey(id, 'wrong', { stay: true }), { ok: false, problem: 'key-rejected' });
    assert.deepEqual(await statusOf(page), { state: 'problem', problem: 'key-rejected' });
    assert.equal(page.held.held.size, 0);
  });

  it('learns from a question that the account is empty, and from the next answer that it is not', async () => {
    const page = openPage();
    const ref = await connected(page);
    assert.equal(await problemOf(page, { ...ref, model: modelOf('no-funds') }), 'no-funds');
    assert.deepEqual(await statusOf(page), { state: 'problem', problem: 'no-funds' });
    assert.equal(await problemOf(page, ref), null);
    const again = await statusOf(page);
    assert.ok(again?.state === 'ready' && again.models > 0, 'the number of the last check is lost');
    // One unknown model says nothing about the connection.
    assert.equal(await problemOf(page, { ...ref, model: modelOf('unknown-model') }), 'model-not-found');
    assert.equal((await statusOf(page))?.state, 'ready');
  });

  it('is unchecked after its gate crashed, and says when it was checked', async () => {
    const page = openPage();
    await connected(page);
    page.channels[0]?.break();
    assert.deepEqual(await statusOf(page), { state: 'unchecked', since: 1000 });
  });

  it('says in the next page when one of its models was tested', async () => {
    const first = openPage();
    await first.connections.test(await connected(first));
    const second = openPage({ store: first.store, held: first.held, deps: { now: () => 2000 } });
    assert.deepEqual(await statusOf(second), { state: 'unchecked', since: 1000 });
  });

  it('is made once for one address', async () => {
    const { connections } = openPage();
    const [one, other] = await Promise.all([connections.add({ provider: 'ollama' }), connections.add({ provider: 'ollama' })]);
    assert.equal(one.id, other.id);
    await connections.add({ provider: 'ollama', baseUrl: 'http://127.0.0.1:9999/v1/' });
    assert.deepEqual((await connections.list()).map(({ baseUrl }) => baseUrl), ['http://localhost:11434/v1', 'http://127.0.0.1:9999/v1']);
  });
});

describe('the end of a connection', () => {
  it('takes the key, the roles, and what is known about its models', async () => {
    const page = openPage();
    const ref = await connected(page);
    await page.connections.setRole('tutor', ref);
    await page.connections.test(ref);
    assert.equal(page.held.held.size, 1);

    await page.connections.remove(ref.connectionId);
    assert.deepEqual([page.held.held.size, page.channels[0]?.isStopped()], [0, true]);
    assert.deepEqual(await page.connections.list(), []);
    assert.deepEqual(await page.connections.roles(), { tutor: null, fast: null, advanced: null });
    assert.deepEqual(await page.store.kv.get('aiProbes'), {});
    assert.equal(await problemOf(page, ref), 'not-connected');
    assert.equal(await page.port.info(ref), null);
  });

  it('does not happen when the key could not be deleted', async () => {
    const held = memoryKeys();
    const page = openPage({ held: { ...held, store: { ...held.store, forget: () => (held.held.size > 0 ? Promise.reject(new Error('blocked')) : Promise.resolve()) } } });
    const ref = await connected(page);
    await assert.rejects(page.connections.remove(ref.connectionId), /may still be on this device/u);
    assert.equal((await page.connections.list()).length, 1);
    await assert.rejects(page.connections.setStay(false), /may still be on this device/u);
  });

  it('in another tab ends the gate here, with the key in its memory', async () => {
    const page = openPage();
    const ref = await connected(page, { stay: false });
    const other = openPage({ store: page.store, held: page.held });
    await other.connections.remove(ref.connectionId);
    assert.equal(await problemOf(page, ref), 'not-connected');
    assert.equal(page.channels[0]?.isStopped(), true);
  });
});

describe('the roles', () => {
  it('are empty at first, and take only a model of a connection that is there', async () => {
    const page = openPage();
    const ref = await connected(page);
    assert.deepEqual(await page.connections.roles(), { tutor: null, fast: null, advanced: null });
    await Promise.all([page.connections.setRole('fast', ref), page.connections.setRole('advanced', ref)]);
    assert.deepEqual(await page.connections.roles(), { tutor: null, fast: ref, advanced: ref });
    await assert.rejects(page.connections.setRole('tutor', { connectionId: 'gone', model: 'm' }), /No connection/u);
  });

  it('tell the listeners when they change, in another tab too', async () => {
    const page = openPage();
    const ref = await connected(page);
    let calls = 0;
    const stop = page.connections.subscribe(() => {
      calls += 1;
    });
    await pause(5);
    const before = calls;
    await openPage({ store: page.store, held: page.held }).connections.setRole('tutor', ref);
    await pause(5);
    assert.ok(calls > before);
    stop();
    const after = calls;
    await page.connections.setRole('tutor', null);
    await pause(5);
    assert.equal(calls, after);
  });
});

const FILE = 'gemma-4-E4B-it-web@3904d826';
const OTHER_FILE = 'gemma-4-12B-it-gpu@c5906aeb';

/** An engine of this page. 'models' is read at every call, so a test can take one away. */
function engineWith(models: string[]): Desk {
  const caps = startingCaps(dialectOf('device'));
  return {
    check: () => Promise.resolve(models.length === 0 ? { ok: false, problem: 'not-installed' } : { ok: true, account: null, models: models.map((id) => ({ id, name: 'Local', caps, capsFrom: 'default', price: null, priceFrom: 'free' })) }),
    ask: ({ id }) => Promise.resolve({ ok: true, text: 'from ' + id, finish: 'stop', usage: { ...NO_USAGE, usd: 0, usdFrom: 'free' }, schemaLevel: null, model: id, ms: { first: 1, total: 2 } }),
  };
}

describe('the engines of this page', () => {
  it('are in the list while they can answer, and nobody has to add them', async () => {
    const models = [FILE];
    const page = openPage({ deps: { engines: { device: engineWith(models), browser: silent } } });
    const seen = async () => (await page.connections.list()).map(({ id, provider, status }) => [id, provider, status]);
    assert.deepEqual(await seen(), [['device', 'device', { state: 'ready', account: null, isKeyKept: false, models: 1 }]]);
    models.push(OTHER_FILE);
    assert.deepEqual(await seen(), [['device', 'device', { state: 'ready', account: null, isKeyKept: false, models: 2 }]]);
    models.length = 0;
    assert.deepEqual(await seen(), []);
  });

  it('answer in the next page too, without a check before', async () => {
    const engines = { device: engineWith([FILE]), browser: silent };
    const first = openPage({ deps: { engines } });
    const { id } = await first.connections.add({ provider: 'device' });
    const ref = { connectionId: id, model: FILE };
    await first.connections.setRole('tutor', ref);
    const second = openPage({ store: first.store, deps: { engines } });
    const result = await second.port.ask(ref, REQUEST);
    assert.equal(result.ok && result.text, 'from ' + FILE);
    assert.equal((await second.port.info(ref))?.priceFrom, 'free');
    assert.equal(second.channels.length, 0, 'a gate started for a model of this device');
  });

  it('are kept as soon as a role uses them, because the tutor reads the kept connections', async () => {
    const page = openPage({ deps: { engines: { device: engineWith([FILE]), browser: silent } } });
    const [device] = await page.connections.list();
    assert.equal(await page.store.kv.get('aiConnections'), undefined);
    await page.connections.setRole('tutor', { connectionId: device?.id ?? '', model: FILE });
    assert.deepEqual((await page.store.kv.get('aiConnections'))?.map(({ id, provider }) => [id, provider]), [['device', 'device']]);
    assert.equal((await page.connections.list()).length, 1);
  });

  it('say why they do not answer', async () => {
    const ref = { connectionId: 'device', model: FILE };
    assert.equal(await problemOf(openPage(), ref), 'not-installed');
    const stopped: Desk = { ...silent, check: () => Promise.resolve({ ok: false, problem: 'device-failed' }) };
    assert.equal(await problemOf(openPage({ deps: { engines: { device: stopped, browser: silent } } }), ref), 'device-failed');
    // Another file is here, and not this one.
    assert.equal(await problemOf(openPage({ deps: { engines: { device: engineWith([OTHER_FILE]), browser: silent } } }), ref), 'not-installed');
  });
});

describe('a model file that broke twice', () => {
  const LAPTOP = { tier: 'c', reason: 'laptop', webgpu: true, mobile: false, browserTranslator: false, isolated: false, cores: 16, memoryGB: 32, freeBytes: null, persisted: true } as const;

  it('stays off, and its roles go to the other file', async () => {
    const { kv } = createMemoryStore();
    const kept = keepConnections(kv);
    await kept.setRole('tutor', { connectionId: 'device', model: OTHER_FILE });
    await kept.setRole('advanced', { connectionId: 'cloud', model: 'big' });
    const stopped = keepStoppedFiles({ kept, packs: fakePacks(), capability: async () => LAPTOP });
    await stopped.add('lm-gemma-4-12b-gpu');
    assert.deepEqual(await stopped.list(), ['lm-gemma-4-12b-gpu']);
    const roles = await kept.roles();
    assert.equal(roles.tutor?.connectionId, 'device');
    assert.notEqual(roles.tutor?.model, OTHER_FILE);
    assert.deepEqual([roles.fast, roles.advanced], [null, { connectionId: 'cloud', model: 'big' }]);
  });

  it('keeps its roles when there is no other file', async () => {
    const { kv } = createMemoryStore();
    const kept = keepConnections(kv);
    const ref = { connectionId: 'device', model: FILE };
    await kept.setRole('tutor', ref);
    await kv.set('aiDeviceModel', { chosen: 'lm-gemma-4-e4b-web', failed: [] });
    const all = fakePacks();
    const packs = { installed: async (id: string) => (id === 'lm-gemma-4-e4b-web' ? all.installed(id) : null) };
    await keepStoppedFiles({ kept, packs, capability: async () => LAPTOP }).add('lm-gemma-4-e4b-web');
    assert.deepEqual((await kept.roles()).tutor, ref);
    assert.deepEqual(await kv.get('aiDeviceModel'), { chosen: 'lm-gemma-4-e4b-web', failed: ['lm-gemma-4-e4b-web'] });
  });
});

describe('the test of a model', () => {
  it('is kept, and decides from then on how the model is asked', async () => {
    const page = openPage();
    const ref = { ...(await connected(page)), model: modelOf('json-only') };
    const probe = await page.connections.test(ref);
    assert.deepEqual([probe.schema, probe.streams, probe.problem, probe.at], ['json', true, null, 1000]);
    const info = await page.port.info(ref);
    assert.deepEqual([info?.capsFrom, info?.caps.schema], ['probe', 'json']);
  });

  it('is not kept when it broke off, and the connection says why', async () => {
    const page = openPage();
    const ref = { ...(await connected(page)), model: modelOf('no-funds') };
    assert.equal((await page.connections.test(ref)).problem, 'no-funds');
    assert.equal(await page.store.kv.get('aiProbes'), undefined);
    assert.deepEqual(await statusOf(page), { state: 'problem', problem: 'no-funds' });
  });
});

describe('the question of the browser about local servers', () => {
  it('comes from a check, and a closed one is no yes', async () => {
    for (const [answer, expected] of [['granted', 'granted'], ['denied', 'denied'], ['prompt', 'denied'], ['unknown', 'granted']] as const) {
      const asked: string[] = [];
      const page = openPage({
        deps: {
          permission: (place) => {
            asked.push(place);
            return Promise.resolve(answer);
          },
        },
      });
      const { id } = await page.connections.add({ provider: 'custom', baseUrl: 'https://nas.example.org/v1' });
      assert.equal(await page.connections.askPermission(id), expected);
      assert.deepEqual([page.fake.asked.length, asked], [1, ['address']]);
    }
  });
});

describe('the key', () => {
  it('is in nothing that the page keeps or gives back', async () => {
    const page = openPage();
    const ref = await connected(page);
    await page.connections.test(ref);
    const said = JSON.stringify([await page.connections.list(), await page.connections.check(ref.connectionId), await page.port.ask(ref, REQUEST), await page.store.kv.get('aiConnections'), await page.store.kv.get('aiProbes')]);
    assert.ok(!said.includes(GOOD_KEY));
  });

  it('goes to no door and to no engine of this page', async () => {
    const page = openPage();
    const door = await page.connections.add({ provider: 'custom', baseUrl: 'http://192.168.1.10:11434/v1' });
    const device = await page.connections.add({ provider: 'device' });
    for (const { id } of [door, device]) await assert.rejects(page.connections.giveKey(id, GOOD_KEY, { stay: true }), /No key goes to/u);
    assert.equal(page.channels.length, 0);
    await page.connections.remove(door.id);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

import { createBergamotEngine, type BergamotEngineEnv } from '#app/lib/ai/translate/bergamot';
import { IDLE_MS } from '#app/lib/ai/translate/bergamot-client';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { createSentenceCache } from '#app/lib/ai/translate/run-pieces';
import { LANGS } from '#app/lib/lang';
import type { PackState } from '#app/lib/packs/manifest';
import type { BergamotRequest } from '#app/lib/ai/translate/bergamot-protocol';
import { echo, fakePacks, fakeTimers, fakeWorkers, settle } from './support';

const DE_TR = ['engine-bergamot', 'mt-de-en', 'mt-en-tr'];

function setup(options: Parameters<typeof fakePacks>[0] = { ready: DE_TR }, extra: Partial<BergamotEngineEnv> = {}) {
  const packs = fakePacks(options);
  const workers = fakeWorkers();
  const { timers, pending } = fakeTimers();
  const hidden: (() => void)[] = [];
  const engine = createBergamotEngine({
    packs: packs.packs,
    spawn: workers.spawn,
    mobile: async () => false,
    cache: createSentenceCache(),
    timers,
    onHidden: (listener) => void hidden.push(listener),
    ...extra,
  });
  return { engine, packs, workers, pending, hide: () => hidden.forEach((listener) => listener()) };
}

describe('Bergamot status', () => {
  it('says what is missing in both directions', async () => {
    const { engine } = setup({ ready: ['engine-bergamot', 'mt-de-en'] });
    assert.deepEqual(await engine.status('de', 'tr'), { state: 'needs-download', bytes: 30, bytesReverse: 60 });
  });

  it('is ready when all packs of the route are there, with the way back still to fetch', async () => {
    const { engine } = setup();
    assert.deepEqual(await engine.status('de', 'tr'), { state: 'ready', bytesReverse: 60 });
  });

  it('maps the state of the packs', async () => {
    const cases: { state: PackState; status: object }[] = [
      { state: { state: 'paused', received: 4, total: 30 }, status: { state: 'needs-download', bytes: 56 } },
      { state: { state: 'other-tab' }, status: { state: 'downloading', reason: 'other-tab', bytes: 60 } },
      {
        state: { state: 'failed', failure: 'no-room', received: 0 },
        status: { state: 'failed', reason: 'no-room', bytes: 60 },
      },
    ];
    for (const { state, status } of cases) {
      const { engine } = setup({ ready: ['engine-bergamot'], states: new Map([['mt-de-en', state]]) });
      assert.deepEqual(await engine.status('de', 'tr'), { ...status, bytesReverse: 60 });
    }
  });

  it('is unavailable with no manifest and no packs, and ready with no manifest and all packs', async () => {
    assert.deepEqual(await setup({ offline: true }).engine.status('de', 'en'), { state: 'unavailable' });
    assert.deepEqual(await setup({ offline: true, ready: DE_TR }).engine.status('de', 'tr'), { state: 'ready' });
  });
});

describe('Bergamot prepare', () => {
  it('downloads the missing packs with one progress, then proves the engine with a sentence', async () => {
    const { engine, packs, workers } = setup({ ready: ['mt-de-en'] });
    const progress: number[] = [];
    await engine.prepare('de', 'tr', { onProgress: (value) => progress.push(value) });
    assert.deepEqual(packs.downloads, ['engine-bergamot', 'mt-en-tr']);
    assert.deepEqual(progress, [0, 1 / 35, 5 / 35, 6 / 35, 1]);
    assert.equal(workers.spawned[0]?.requests[0]?.text, 'Hallo.');
  });

  it('does not report ready when the test sentence fails', async () => {
    const workers = fakeWorkers(({ id }) => ({ id, ok: false, message: 'bad', reason: 'evicted' }));
    const { engine } = setup({ ready: DE_TR }, { spawn: workers.spawn });
    await assert.rejects(engine.prepare('de', 'tr'), new EngineError('evicted'));
    assert.equal(workers.spawned[0]?.terminated, true);
  });
});

describe('Bergamot translate', () => {
  it('goes through English with a route of two directions and keeps the middle step', async () => {
    const { engine, workers } = setup();
    const parts: string[] = [];
    const result = await engine.translate({
      text: 'Hallo.\n- Danke.',
      from: 'de',
      to: 'tr',
      onPart: (text) => parts.push(text),
    });
    assert.equal(result.text, 'tr(Hallo.)\n- tr(Danke.)');
    assert.deepEqual(result.pivot, { via: 'en', text: 'en(Hallo.)\n- en(Danke.)' });
    assert.deepEqual(parts, ['tr(Hallo.)', 'tr(Hallo.)\n- tr(Danke.)']);
    const [request] = workers.spawned[0]?.requests ?? [];
    assert.deepEqual(
      request?.route.map((step) => step.direction),
      ['de-en', 'en-tr'],
    );
    assert.equal(request?.route[0]?.lex, '/packs/de-en.lex.gz');
    assert.equal(request?.wasmUrl, '/packs/bergamot.wasm');
    assert.equal(request?.maxBytes, 700_000_000);
  });

  it('uses one direction next to English and takes less memory on a phone', async () => {
    const { engine, workers } = setup({ ready: DE_TR }, { mobile: async () => true });
    const result = await engine.translate({ text: 'Hallo.', from: 'de', to: 'en' });
    assert.equal(result.pivot, null);
    assert.equal(result.registerUnknown, false);
    assert.equal(workers.spawned[0]?.requests[0]?.route.length, 1);
    assert.equal(workers.spawned[0]?.requests[0]?.maxBytes, 310_000_000);
  });

  it('marks the register as unknown when the English step addresses a person', async () => {
    const { engine } = setup();
    const ask = (text: string) => engine.translate({ text, from: 'de', to: 'tr' });
    assert.equal((await ask('Can you come?')).registerUnknown, true);
    assert.equal((await ask('Come!')).registerUnknown, true);
    assert.equal((await ask('The youth is here.')).registerUnknown, false);
  });

  it('does not ask the worker twice for the same sentence', async () => {
    const { engine, workers } = setup();
    await engine.translate({ text: 'Hallo. Hallo.', from: 'de', to: 'tr' });
    assert.equal(workers.spawned[0]?.requests.length, 1);
  });

  it('stops between two sentences on an abort', async () => {
    const { engine, workers } = setup();
    const stop = new AbortController();
    const reason = new Error('new input');
    const run = engine.translate({
      text: 'Eins. Zwei. Drei.',
      from: 'de',
      to: 'tr',
      signal: stop.signal,
      onPart: () => stop.abort(reason),
    });
    await assert.rejects(run, reason);
    assert.equal(workers.spawned[0]?.requests.length, 1);
  });

  it('tries a job once more in a new worker when the engine breaks', async () => {
    let calls = 0;
    const workers = fakeWorkers((request) => {
      calls += 1;
      return calls === 1 ? { id: request.id, ok: false, message: 'memory access out of bounds', reason: null } : echo(request);
    });
    const { engine } = setup({ ready: DE_TR }, { spawn: workers.spawn });
    assert.equal((await engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' })).text, 'tr(Hallo.)');
    assert.deepEqual(
      workers.spawned.map((worker) => [worker.terminated, worker.requests.length]),
      [[true, 1], [false, 1]],
    );
  });

  it('gives up after the second try, and starts anew next time', async () => {
    let silent = true;
    const workers = fakeWorkers((request) => (silent ? null : echo(request)));
    const { engine } = setup({ ready: DE_TR }, { spawn: workers.spawn });
    const run = engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' });
    const failed = assert.rejects(run, /worker stopped/u);
    await settle();
    workers.spawned[0]?.crash();
    await settle();
    workers.spawned[1]?.crash();
    await failed;
    assert.equal(workers.spawned.length, 2);
    silent = false;
    assert.equal((await engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' })).text, 'tr(Hallo.)');
    assert.equal(workers.spawned.length, 3);
  });

  it('does not try again when a file is gone', async () => {
    const workers = fakeWorkers(({ id }) => ({ id, ok: false, message: 'gone', reason: 'evicted' }));
    const { engine } = setup({ ready: DE_TR }, { spawn: workers.spawn });
    await assert.rejects(engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' }), new EngineError('evicted'));
    assert.equal(workers.spawned.length, 1);
  });

  it('ends the worker after five minutes without a call', async () => {
    const { engine, workers, pending } = setup();
    await engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' });
    const [timer] = pending;
    assert.equal(timer?.ms, IDLE_MS);
    assert.equal(IDLE_MS, 300_000);
    assert.equal(workers.spawned[0]?.terminated, false);
    timer?.task();
    assert.equal(workers.spawned[0]?.terminated, true);
  });

  it('ends the worker at once when a phone hides the page, and not on a laptop', async () => {
    for (const mobile of [true, false]) {
      const { engine, workers, hide } = setup({ ready: DE_TR }, { mobile: async () => mobile });
      await engine.translate({ text: 'Hallo.', from: 'de', to: 'tr' });
      hide();
      await settle();
      assert.equal(workers.spawned[0]?.terminated, mobile);
    }
  });
});

/** tr to en turns out larger at its third sentence than it was before. */
function grown(request: BergamotRequest) {
  const reply = echo(request);
  const isGrown = request.route[0]?.direction === 'tr-en' && request.text === 'Satz 3.';
  return reply?.ok && isGrown ? { ...reply, heapBytes: 200_000_000 } : reply;
}

/** Every worker is larger than the limit of a phone. */
function huge(request: BergamotRequest) {
  const reply = echo(request);
  return reply?.ok ? { ...reply, heapBytes: 900_000_000 } : reply;
}

describe('the memory of the Bergamot workers', () => {
  const PACKS = ['engine-bergamot', 'mt-de-en', 'mt-en-de', 'mt-tr-en', 'mt-en-tr', 'mt-es-en'];

  function device(mobile: boolean, answer = echo) {
    const workers = fakeWorkers(answer);
    const { engine } = setup({ ready: PACKS }, { mobile: async () => mobile, spawn: workers.spawn });
    let asked = 0;
    // A new text each time, so the cache answers none of them.
    const say = (pair: string) => {
      const [from, to] = z.tuple([z.enum(LANGS), z.enum(LANGS)]).parse(pair.split('-'));
      asked += 1;
      return engine.translate({ text: `Satz ${asked}.`, from, to });
    };
    const live = () =>
      workers.spawned
        .filter((worker) => !worker.terminated)
        .map((worker) => worker.requests[0]?.route.map((step) => step.direction).join(' '));
    return { workers, say, live };
  }

  it('keeps en to tr and tr to en side by side on a phone, once it knows their size', async () => {
    const { workers, say, live } = device(true);
    for (const pair of ['en-tr', 'tr-en', 'en-tr']) await say(pair);
    const started = workers.spawned.length;
    for (const pair of ['tr-en', 'en-tr', 'tr-en']) await say(pair);
    assert.deepEqual(live().toSorted(), ['en-tr', 'tr-en']);
    assert.equal(workers.spawned.length, started);
  });

  it('keeps only one of de to en and en to de on a phone', async () => {
    const { say, live } = device(true);
    for (const pair of ['de-en', 'en-de', 'de-en']) await say(pair);
    assert.deepEqual(live(), ['de-en']);
  });

  it('keeps a route of two directions alone on a phone', async () => {
    const { say, live } = device(true);
    for (const pair of ['en-tr', 'de-tr']) await say(pair);
    assert.deepEqual(live(), ['de-en en-tr']);
    await say('en-tr');
    assert.deepEqual(live(), ['en-tr']);
  });

  it('keeps three routes of one direction on a laptop', async () => {
    const { say, live } = device(false);
    for (const pair of ['de-en', 'en-de', 'es-en']) await say(pair);
    assert.deepEqual(live(), ['de-en', 'en-de', 'es-en']);
    await say('en-tr');
    assert.deepEqual(live(), ['en-de', 'es-en', 'en-tr']);
  });

  it('ends older workers when one turns out larger than it was guessed to be', async () => {
    const { say, live } = device(true, grown);
    for (const pair of ['en-tr', 'tr-en']) await say(pair);
    await say('tr-en');
    assert.deepEqual(live(), ['tr-en']);
  });

  it('starts a worker that is larger than the limit all by itself', async () => {
    const { workers, say, live } = device(true, huge);
    await say('en-tr');
    await say('en-tr');
    assert.deepEqual(live(), ['en-tr']);
    assert.equal(workers.spawned.length, 1);
  });

  it('runs the second try with no other worker beside it', async () => {
    let isBroken = false;
    const { say, live } = device(false, (request) => {
      if (!isBroken || request.route[0]?.direction !== 'en-de') return echo(request);
      isBroken = false;
      return { id: request.id, ok: false, message: 'memory access out of bounds', reason: null };
    });
    for (const pair of ['de-en', 'en-de']) await say(pair);
    isBroken = true;
    await say('en-de');
    assert.deepEqual(live(), ['en-de']);
  });
});

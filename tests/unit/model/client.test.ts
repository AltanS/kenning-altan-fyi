import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_IDS, MODEL_PACKS, ModelError, modelIdOf, type ModelRequest } from '#app/lib/ai/lm/client';
import { ENTRIES, fakePacks, flush, setup } from './fakes';

function ask(text: string, extra: Partial<ModelRequest> = {}): ModelRequest {
  return { system: 'S', messages: [{ role: 'user', content: text }], maxTokens: 20, ...extra };
}

const askedTexts = (jobs: { job: { messages: { content: string }[] } }[]) =>
  jobs.map((entry) => entry.job.messages[0]?.content);

const hasReason = (reason: string | null) => (error: Error) => error instanceof ModelError && error.reason === reason;

/** The entries with another model file under the LiteRT pack id. */
function entriesWithFile(url: string) {
  return ENTRIES.map((pack) => {
    if (pack.id !== 'lm-gemma-4-e4b-web') return pack;
    return Object.assign({}, pack, { files: [{ url, bytes: 1, sha256: 'x' }] });
  });
}

describe('the model id', () => {
  it('is the pack file name of the plan, without ending, with the hash', () => {
    assert.equal(MODEL_IDS.litert, modelIdOf('/packs/gemma-4-E4B-it-web.3904d826.litertlm'));
    assert.equal(MODEL_IDS.wllama, modelIdOf('/packs/gemma-4-E4B-it-qat-UD-Q4_K_XL.df0fd4ee.gguf'));
    assert.equal(MODEL_IDS.litert, 'gemma-4-E4B-it-web@3904d826');
    assert.equal(MODEL_PACKS.litert.model, 'lm-gemma-4-e4b-web');
    assert.equal(MODEL_PACKS.wllama.model, 'lm-gemma-4-e4b-gguf');
  });

  it('refuses another file under the same pack id', async () => {
    const url = '/packs/gemma-4-E4B-it-web.00000000.litertlm';
    const other = entriesWithFile(url);
    const { model } = setup({ packs: fakePacks({}, other) });
    await assert.rejects(model.load(), hasReason('hash'));
  });
});

describe('load', () => {
  for (const runtime of ['litert', 'wllama'] as const) {
    it(`hands the ${runtime} worker its wasm and model files and reports progress`, async () => {
      const { model, workers } = setup({ runtime });
      const seen: number[] = [];
      await model.load({ onProgress: (progress) => seen.push(progress) });
      assert.ok(workers[0]?.files?.wasmUrl.endsWith(MODEL_PACKS[runtime].wasmEnding));
      assert.equal(modelIdOf(workers[0]?.files?.modelUrl ?? ''), MODEL_IDS[runtime]);
      assert.deepEqual(seen, [0.5]);
      assert.equal((await model.status()).state, 'ready');
    });
  }

  it('rejects a missing pack, downloads nothing and leaves the status to the packs', async () => {
    const { model, workers } = setup({ packs: fakePacks({ 'lm-gemma-4-e4b-web': { state: 'absent' } }) });
    await assert.rejects(model.load(), hasReason(null));
    assert.ok(workers.every((worker) => worker.isTerminated && worker.posted.length === 0));
    assert.deepEqual(await model.status(), { state: 'needs-download', bytes: 100 });
  });

  it('maps a failed or running download', async () => {
    const failed = setup({
      packs: fakePacks({ 'engine-litert': { state: 'failed', failure: 'no-room', received: 1 } }),
    });
    assert.deepEqual(await failed.model.status(), { state: 'failed', reason: 'no-room', bytes: 200 });
    const running = setup({
      packs: fakePacks({ 'lm-gemma-4-e4b-web': { state: 'downloading', received: 25, total: 100 } }),
    });
    assert.deepEqual(await running.model.status(), { state: 'downloading', progress: 0.25 });
  });

  it('says other-tab when the lock is busy, ends the worker and never gives up for it', async () => {
    const { model, workers, options } = setup();
    options.isLockFree = false;
    for (let attempt = 0; attempt < 3; attempt += 1) await assert.rejects(model.load(), hasReason('other-tab'));
    assert.equal(workers[0]?.isTerminated, true);
    assert.deepEqual(await model.status(), { state: 'failed', reason: 'other-tab' });
    options.isLockFree = true;
    await model.load();
    assert.equal((await model.status()).state, 'ready');
  });

  it('keeps the reason of the runtime', async () => {
    const { model, options } = setup({ runtime: 'wllama' });
    options.loadError = new ModelError('not-isolated', 'one thread');
    await assert.rejects(model.load(), hasReason('not-isolated'));
    assert.deepEqual(await model.status(), { state: 'failed', reason: 'not-isolated' });
  });

  it('reads an out of memory error', async () => {
    const { model, options } = setup();
    options.loadError = new RangeError('WebAssembly.Memory(): could not allocate, out of memory');
    await assert.rejects(model.load(), hasReason('too-little-memory'));
  });

  it('ends the worker when the only waiting load is aborted', async () => {
    const { model, workers } = setup();
    const controller = new AbortController();
    const loading = model.load({ signal: controller.signal });
    controller.abort(new Error('left the page'));
    await assert.rejects(loading, /left the page/);
    assert.equal(workers[0]?.isTerminated, true);
    assert.equal((await model.status()).state, 'ready');
  });
});

describe('the queue', () => {
  it('runs one request at a time and a tap before a waiting background request', async () => {
    const { model, workers } = setup();
    const first = model.generate(ask('first'));
    const background = model.generate(ask('background', { background: true }));
    const tap = model.generate(ask('tap'));
    await flush();
    const jobs = workers[0]?.jobs ?? [];
    assert.deepEqual(askedTexts(jobs), ['first']);
    jobs[0]?.finish('1');
    await flush();
    jobs[1]?.finish('2');
    await flush();
    jobs[2]?.finish('3');
    await Promise.all([first, background, tap]);
    assert.deepEqual(askedTexts(jobs), ['first', 'tap', 'background']);
    assert.equal(workers.length, 1);
  });

  it('takes an aborted waiting request out at once', async () => {
    const { model, workers } = setup();
    const running = model.generate(ask('running'));
    const controller = new AbortController();
    const waiting = model.generate(ask('waiting', { signal: controller.signal }));
    await flush();
    controller.abort();
    assert.deepEqual((await waiting).finish, 'abort');
    workers[0]?.jobs[0]?.finish('done');
    await running;
    await flush();
    assert.equal(workers[0]?.jobs.length, 1);
  });

  it('gives the text so far when the running request is aborted', async () => {
    const { model, workers } = setup();
    const controller = new AbortController();
    const chunks: string[] = [];
    const result = model.generate(ask('x', { signal: controller.signal, onToken: (chunk) => chunks.push(chunk) }));
    await flush();
    workers[0]?.jobs[0]?.token('Hal');
    controller.abort();
    assert.deepEqual([(await result).finish, (await result).text], ['abort', 'Hal']);
    assert.deepEqual(chunks, ['Hal']);
    assert.equal(workers[0]?.isTerminated, false);
  });
});

describe('unload', () => {
  it('terminates the worker and settles what was open', async () => {
    const { model, workers } = setup();
    const running = model.generate(ask('a'));
    const waiting = model.generate(ask('b'));
    await flush();
    await model.unload();
    assert.equal(workers[0]?.isTerminated, true);
    assert.equal((await running).finish, 'abort');
    assert.equal((await waiting).finish, 'abort');
    assert.equal((await model.status()).state, 'ready');
  });

  it('during a load is no failed load', async () => {
    const { model } = setup();
    const loading = model.load();
    await model.unload();
    await assert.rejects(loading, ModelError);
    assert.equal((await model.status()).state, 'ready');
  });

  it('happens after five minutes without a request, or after the given time', async () => {
    for (const [idleMs, limit] of [
      [undefined, 5 * 60_000],
      [15 * 60_000, 15 * 60_000],
    ] as const) {
      const { model, workers, time } = setup({ idleMs });
      await model.load();
      time.advance(limit - 1);
      assert.equal(workers[0]?.isTerminated, false);
      time.advance(1);
      assert.equal(workers[0].isTerminated, true);
    }
  });

  it('does not count the time of a running request as idle', async () => {
    const { model, workers, time } = setup();
    await model.load();
    const result = model.generate(ask('long'));
    await flush();
    time.advance(20 * 60_000);
    assert.equal(workers[0]?.isTerminated, false);
    workers[0].jobs[0]?.finish('ok');
    await result;
  });
});

describe('a hidden page', () => {
  it('lets the running answer finish, starts no new one and unloads after 60 s', async () => {
    const { model, workers, time, view } = setup();
    const running = model.generate(ask('a'));
    const next = model.generate(ask('b'));
    await flush();
    view.hide(true);
    time.advance(60_000);
    assert.equal(workers[0]?.isTerminated, false);
    workers[0].jobs[0]?.finish('finished');
    assert.equal((await running).text, 'finished');
    await flush();
    assert.equal(workers[0].isTerminated, true);
    assert.equal(workers.length, 1);
    view.hide(false);
    await flush();
    workers[1]?.jobs[0]?.finish('later');
    assert.equal((await next).text, 'later');
  });

  it('keeps the model when the page comes back in time', async () => {
    const { model, workers, time, view } = setup();
    await model.load();
    view.hide(true);
    time.advance(59_000);
    view.hide(false);
    time.advance(2_000);
    assert.equal(workers[0]?.isTerminated, false);
  });
});

describe('a broken worker', () => {
  async function breakOnce(kit: ReturnType<typeof setup>, how: 'crash' | 'lost'): Promise<void> {
    const result = kit.model.generate(ask('x'));
    const rejected = assert.rejects(result, hasReason(how === 'lost' ? 'device-lost' : null));
    await flush();
    const worker = kit.workers.at(-1);
    if (how === 'crash') worker?.crash();
    if (how === 'lost') worker?.events?.deviceLost('gone');
    await rejected;
    assert.equal(worker?.isTerminated, true);
  }

  it('rejects the request, starts a new worker next time, and stays off after two failures', async () => {
    const kit = setup();
    await breakOnce(kit, 'crash');
    assert.equal((await kit.model.status()).state, 'ready');
    await breakOnce(kit, 'lost');
    assert.equal(kit.workers.length, 2);
    assert.deepEqual(await kit.model.status(), { state: 'failed', reason: 'device-lost' });
    await assert.rejects(kit.model.generate(ask('x')), hasReason('device-lost'));
    await assert.rejects(kit.model.load(), ModelError);
    assert.equal(kit.workers.length, 2);
  });

  it('forgets a failure after ten minutes', async () => {
    const kit = setup();
    await breakOnce(kit, 'crash');
    kit.time.advance(10 * 60_000);
    await breakOnce(kit, 'crash');
    assert.equal((await kit.model.status()).state, 'ready');
  });

  it('counts an error of a request and goes on with the waiting one', async () => {
    const { model, workers } = setup();
    const bad = model.generate(ask('a'));
    const good = model.generate(ask('b'));
    const rejected = assert.rejects(bad, ModelError);
    await flush();
    workers[0]?.jobs[0]?.fail(new Error('boom'));
    await rejected;
    await flush();
    workers[1]?.jobs[0]?.finish('fine');
    assert.equal((await good).text, 'fine');
  });
});

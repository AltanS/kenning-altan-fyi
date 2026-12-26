import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { createBrowserEngine } from '#app/lib/ai/translate/browser';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { createSentenceCache } from '#app/lib/ai/translate/run-pieces';
import { fakeChrome } from './chrome';

function setup(options: Parameters<typeof fakeChrome>[0] = {}) {
  const chrome = fakeChrome(options);
  const waits: number[] = [];
  const engine = createBrowserEngine({
    api: () => chrome.api,
    wait: async (ms) => void waits.push(ms),
    cache: createSentenceCache(),
  });
  return { engine, chrome, waits };
}

describe('browser status', () => {
  it('follows what Chrome says', async () => {
    const answers = [
      { availability: 'unavailable', state: 'unavailable' },
      { availability: 'downloadable', state: 'needs-download' },
      { availability: 'downloading', state: 'needs-download' },
      { availability: 'available', state: 'ready' },
    ] as const;
    for (const { availability, state } of answers) {
      assert.deepEqual(await setup({ availability }).engine.status('de', 'en'), { state });
    }
    const missing = createBrowserEngine({ api: () => null, wait: async () => {} });
    assert.deepEqual(await missing.status('de', 'en'), { state: 'unavailable' });
  });
});

describe('browser prepare', () => {
  it('calls create in the same tick, and is ready after it', async () => {
    const { engine, chrome } = setup({ availability: 'downloadable' });
    const progress: number[] = [];
    const done = engine.prepare('de', 'en', { onProgress: (value) => progress.push(value) });
    chrome.log.push('after prepare');
    assert.deepEqual(chrome.log, ['create de-en', 'after prepare']);
    assert.equal((await engine.status('de', 'en')).state, 'downloading');
    await done;
    assert.deepEqual(progress, [0.5]);
    assert.deepEqual(await engine.status('de', 'en'), { state: 'ready' });
  });

  it('says that it needs a tap', async () => {
    const { engine } = setup({ failures: ['NotAllowedError'] });
    await assert.rejects(engine.prepare('de', 'en'), new EngineError('needs-tap'));
  });

  it('tries NotSupportedError two more times', async () => {
    const twice = setup({ failures: ['NotSupportedError', 'NotSupportedError'] });
    await twice.engine.prepare('de', 'en');
    assert.deepEqual(twice.waits, [300, 300]);
    const thrice = setup({ failures: ['NotSupportedError', 'NotSupportedError', 'NotSupportedError'] });
    await assert.rejects(thrice.engine.prepare('de', 'en'), { name: 'NotSupportedError' });
    assert.equal(thrice.chrome.log.length, 3);
  });
});

describe('browser translate', () => {
  it('creates the object when the pair is available, one call for each sentence, with no signal', async () => {
    const { engine, chrome } = setup();
    const result = await engine.translate({
      text: 'Eins. Zwei.',
      from: 'de',
      to: 'en',
      signal: new AbortController().signal,
    });
    assert.equal(result.text, 'en(Eins.) en(Zwei.)');
    assert.equal(result.pivot, null);
    assert.deepEqual(chrome.log, ['create de-en', 'translate Eins.', 'translate Zwei.']);
    assert.deepEqual(chrome.argumentCounts, [1, 1]);
  });

  it('makes a destroyed object again and repeats once', async () => {
    const { engine, chrome } = setup({ stale: 1 });
    await engine.prepare('de', 'en');
    assert.equal((await engine.translate({ text: 'Eins.', from: 'de', to: 'en' })).text, 'en(Eins.)');
    assert.equal(chrome.log.filter((line) => line === 'create de-en').length, 2);
    const broken = setup({ stale: 2 });
    await assert.rejects(broken.engine.translate({ text: 'Eins.', from: 'de', to: 'en' }), {
      name: 'InvalidStateError',
    });
  });

  it('stops between two sentences on an abort', async () => {
    const { engine, chrome } = setup();
    const stop = new AbortController();
    const reason = new Error('new input');
    const run = engine.translate({
      text: 'Eins. Zwei.',
      from: 'de',
      to: 'en',
      signal: stop.signal,
      onPart: () => stop.abort(reason),
    });
    await assert.rejects(run, reason);
    assert.ok(!chrome.log.includes('translate Zwei.'));
  });

  it('destroys its objects on release', async () => {
    const { engine, chrome } = setup();
    await engine.prepare('de', 'en');
    await engine.release();
    assert.equal(chrome.log.at(-1), 'destroy');
  });
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { EngineError } from '#app/lib/ai/translate/engine-error';
import { getPair } from '#app/lib/page/get-pair';
import { setErrorReporter } from '#app/lib/report-error';
import { fakeTranslator, type EngineScript } from './fixtures';

const NEEDS = { state: 'needs-download', bytes: 20_000_000 } as const;
const get = (translator: ReturnType<typeof fakeTranslator>, isOnline = true, seen: number[] = []) =>
  getPair({ translator, direction: { from: 'tr', to: 'en' }, isOnline, onProgress: (part) => seen.push(part) });
const failing = (cause: Error): EngineScript => ({
  status: NEEDS,
  prepare: async () => {
    throw cause;
  },
});

describe('getting the engine that can guess a word', () => {
  it('starts inside the tap, before anything is awaited', async () => {
    const translator = fakeTranslator({ status: NEEDS, prepare: async (onProgress) => onProgress(0.5) });
    const seen: number[] = [];
    const ended = get(translator, true, seen);
    assert.deepEqual(
      translator.calls.map(({ method, from, to }) => [method, from, to]),
      [['prepare', 'tr', 'en']],
    );
    assert.equal(await ended, 'here');
    assert.deepEqual(seen, [0.5]);
  });

  it('asks for one more tap when the browser wants it, and reports no error', async (test) => {
    const reported: unknown[] = [];
    setErrorReporter((cause) => reported.push(cause));
    test.after(() => setErrorReporter(null));
    assert.equal(await get(fakeTranslator(failing(new EngineError('needs-tap')))), 'tap-again');
    assert.equal(reported.length, 0);
    assert.equal(await get(fakeTranslator(failing(new EngineError('network')))), 'failed');
    assert.equal(reported.length, 1);
  });

  it('is not tried without a network', async () => {
    const translator = fakeTranslator({ status: NEEDS });
    assert.equal(await get(translator, false), 'offline');
    assert.deepEqual(translator.calls, []);
  });
});

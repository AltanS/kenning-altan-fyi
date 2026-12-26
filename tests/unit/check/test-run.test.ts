import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TEST_SENTENCES } from '#app/components/check/sentences';
import { failureOf, runPairTest, runTest, type PairTestInput, type TestInput } from '#app/components/check/test-run';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { TranslatorNotReady } from '#app/lib/ai/translate/translator';
import { LANGS } from '#app/lib/lang';

interface Faked {
  calls: string[];
  value: TestInput;
}

function input(changes: Partial<TestInput> = {}): Faked {
  const calls: string[] = [];
  const value: TestInput = {
    translator: {
      prepare: async () => void calls.push('prepare'),
      translate: async ({ text }) => {
        calls.push(text);
        return { text: text.toUpperCase(), engine: 'bergamot', role: 'first', weak: false, pivot: null, registerUnknown: false, ms: 5 };
      },
    },
    from: 'de',
    to: 'en',
    sentences: ['eins', 'zwei'],
    signal: new AbortController().signal,
    now: () => 0,
    getReady: true,
    onProgress: () => undefined,
    onFirstAnswer: () => undefined,
    onSentence: () => undefined,
    ...changes,
  };
  return { calls, value };
}

describe('runTest', () => {
  it('reaches prepare before its first await, so the tap still counts', () => {
    const { calls, value } = input();

    void runTest(value);

    assert.deepEqual(calls, ['prepare']);
  });

  it('asks what is installed at once, and passes its offer on', async () => {
    const offers: (string | null)[] = [];
    const { calls, value } = input({
      getReady: false,
      translator: {
        prepare: async () => assert.fail('nothing has to be got ready'),
        translate: async ({ text }) => ({
          text,
          engine: 'bergamot',
          role: 'first',
          weak: false,
          pivot: null,
          registerUnknown: false,
          ms: 1,
          offer: { engine: 'browser', needs: 'tap' },
        }),
      },
      onSentence: ({ offer }) => offers.push(offer?.needs ?? null),
    });

    await runTest(value);

    assert.deepEqual([calls, offers], [[], ['tap', 'tap']]);
  });

  it('reports each sentence with its time, one after the other', async () => {
    const seen: string[] = [];
    const { value } = input({ onSentence: ({ source, text, ms }) => seen.push(`${source} ${text} ${ms}`) });

    await runTest(value);

    assert.deepEqual(seen, ['eins EINS 5', 'zwei ZWEI 5']);
  });

  it('stops between two sentences on an abort', async () => {
    const controller = new AbortController();
    const { calls, value } = input({ signal: controller.signal, onSentence: () => controller.abort() });

    await assert.rejects(runTest(value), { name: 'AbortError' });
    assert.deepEqual(calls, ['prepare', 'eins']);
  });

  it('names a failure by its reason', () => {
    assert.equal(failureOf(new EngineError('no-room')), 'no-room');
    assert.equal(failureOf(new TranslatorNotReady({ state: 'needs-download' })), 'not-ready');
    assert.equal(failureOf(new Error('boom')), 'unknown');
  });

  it('has twelve sentences in every language', () => {
    for (const lang of LANGS) assert.equal(new Set(TEST_SENTENCES[lang]).size, 12, lang);
  });
});

describe('runPairTest', () => {
  interface FakedPair {
    seen: string[];
    value: PairTestInput;
  }

  function pairInput(prepareError: Error): FakedPair {
    const seen: string[] = [];
    const { value } = input();
    const { translator: working, ...rest } = value;
    return {
      seen,
      value: {
        ...rest,
        onBrowserRefused: () => seen.push('refused'),
        createTranslator: ({ withBrowser }) => ({
          translator: {
            ...working,
            status: async () => ({ state: 'ready' }),
            second: async () => ({ state: 'absent' }),
            prepare: async () => {
              seen.push(withBrowser ? 'with browser' : 'without browser');
              if (withBrowser) throw prepareError;
            },
          },
          release: async () => void seen.push('released'),
        }),
      },
    };
  }

  it("tests Kenning's translator when the browser's keeps asking for a tap", async () => {
    const { seen, value } = pairInput(new EngineError('needs-tap'));

    await runPairTest(value);

    assert.deepEqual(seen, ['with browser', 'released', 'refused', 'without browser', 'released']);
  });

  it('reports every other failure as it is', async () => {
    const { seen, value } = pairInput(new EngineError('no-room'));

    await assert.rejects(runPairTest(value), { reason: 'no-room' });
    assert.deepEqual(seen, ['with browser', 'released']);
  });
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { EngineStatus, SecondAnswer, TranslationEngine, TranslationResult } from '#app/lib/ai/contracts';
import { ENGINE_TABLE } from '#app/lib/ai/engine-table';
import { createBrowserEngine } from '#app/lib/ai/translate/browser';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { createTranslator, TranslatorNotReady } from '#app/lib/ai/translate/translator';
import { fakeChrome } from './chrome';

interface Behaviour {
  status?: EngineStatus;
  prepare?: () => Promise<void>;
  translate?: () => Promise<string>;
}

function fakeEngine(id: 'browser' | 'bergamot', log: string[], behaviour: Behaviour = {}): TranslationEngine {
  return {
    id,
    status: async () => behaviour.status ?? { state: 'ready' },
    prepare() {
      log.push(`${id} prepare`);
      return behaviour.prepare?.() ?? Promise.resolve();
    },
    async translate(): Promise<TranslationResult> {
      log.push(`${id} translate`);
      const text = behaviour.translate === undefined ? id : await behaviour.translate();
      return { text, engine: id, role: 'first', weak: false, pivot: null, registerUnknown: false, ms: 1 };
    },
    async release() {},
  };
}

const SAME: SecondAnswer = { state: 'same' };

function setup(browser: Behaviour = {}, bergamot: Behaviour = {}) {
  const log: string[] = [];
  const translator = createTranslator({
    engines: { browser: fakeEngine('browser', log, browser), bergamot: fakeEngine('bergamot', log, bergamot) },
    table: ENGINE_TABLE,
    tier: async () => 'a',
    second: async () => SAME,
  });
  return { translator, log };
}

const fail = (message: string) => () => Promise.reject(new Error(message));

describe('translate', () => {
  it('takes the first ready engine of the list and marks it weak from the table', async () => {
    assert.equal((await setup().translator.translate({ text: 'a', from: 'de', to: 'tr' })).weak, false);
    const second = setup({ status: { state: 'needs-download' } });
    const result = await second.translator.translate({ text: 'a', from: 'de', to: 'tr' });
    assert.deepEqual([result.engine, result.weak, result.role], ['bergamot', true, 'first']);
    assert.deepEqual(second.log, ['bergamot translate']);
  });

  it('gives the whole text to the next ready engine when the first fails', async () => {
    const { translator, log } = setup({ translate: fail('broken') });
    assert.equal((await translator.translate({ text: 'a', from: 'de', to: 'en' })).engine, 'bergamot');
    assert.deepEqual(log, ['browser translate', 'bergamot translate']);
  });

  it('gives the error when all ready engines fail', async () => {
    const { translator } = setup({ translate: fail('one') }, { translate: fail('two') });
    await assert.rejects(translator.translate({ text: 'a', from: 'de', to: 'en' }), /two/u);
  });

  it('does not fall back after an abort', async () => {
    const stop = new AbortController();
    const reason = new Error('new input');
    const { translator, log } = setup({
      translate: () => {
        stop.abort(reason);
        return Promise.reject(reason);
      },
    });
    await assert.rejects(translator.translate({ text: 'a', from: 'de', to: 'en', signal: stop.signal }), reason);
    assert.deepEqual(log, ['browser translate']);
  });

  it('names the status of the browser engine when none is ready, else that of Bergamot', async () => {
    const download: EngineStatus = { state: 'needs-download' };
    const bytes: EngineStatus = { state: 'needs-download', bytes: 30 };
    const cases = [
      { browser: download, expected: download },
      { browser: { state: 'unavailable' } as const, expected: bytes },
    ];
    for (const { browser, expected } of cases) {
      const { translator } = setup({ status: browser }, { status: bytes });
      await assert.rejects(translator.translate({ text: 'a', from: 'de', to: 'en' }), new TranslatorNotReady(expected));
      assert.deepEqual(await translator.status('de', 'en'), expected);
    }
  });

  it('returns the same text for the same language without an engine', async () => {
    const { translator, log } = setup();
    assert.equal((await translator.translate({ text: 'a', from: 'de', to: 'de' })).text, 'a');
    assert.deepEqual(await translator.second({ text: 'a', from: 'de', to: 'de', first: 'a' }), { state: 'absent' });
    assert.deepEqual(await translator.second({ text: 'a', from: 'de', to: 'tr', first: 'a' }), SAME);
    assert.deepEqual(log, []);
  });
});

const tap = () => Promise.reject(new EngineError('needs-tap'));

describe('an installed engine answers at once, the better one is an offer', () => {
  const request = { text: 'a', from: 'de', to: 'en' } as const;

  it('answers with Bergamot when Chrome needs a tap, and offers Chrome', async () => {
    const { translator, log } = setup({ translate: tap, prepare: tap });

    const result = await translator.translate(request);
    await translator.prepare('de', 'en');

    assert.deepEqual([result.engine, result.offer], ['bergamot', { engine: 'browser', needs: 'tap' }]);
    assert.deepEqual(log, ['browser translate', 'bergamot translate', 'browser prepare']);
  });

  it('offers Chrome while its pack is not downloaded', async () => {
    const { translator } = setup({ status: { state: 'needs-download' } });

    assert.deepEqual((await translator.translate(request)).offer, { engine: 'browser', needs: 'download' });
  });

  it('offers nothing when Chrome is ready', async () => {
    const result = await setup().translator.translate(request);

    assert.equal(result.engine, 'browser');
    assert.equal('offer' in result, false);
  });

  it('asks for the tap only when nothing is ready', async () => {
    const missing = { status: { state: 'needs-download' } } as const;
    const { translator } = setup({ ...missing, prepare: tap }, missing);

    await assert.rejects(translator.translate(request), TranslatorNotReady);
    await assert.rejects(translator.prepare('de', 'en'), new EngineError('needs-tap'));
  });

  it('answers in the same request when Chrome fails while running, with no offer', async () => {
    const result = await setup({ translate: fail('broken') }).translator.translate(request);

    assert.equal(result.engine, 'bergamot');
    assert.equal('offer' in result, false);
  });
});

const echo = async () => 'Je voudrais une baguette!';

describe('a sentence that comes back as it went in', () => {
  const request = { text: 'je voudrais une baguette.', from: 'de', to: 'en' } as const;

  it('is no answer of an engine, so the next one is asked', async () => {
    const { translator } = setup({ translate: echo });

    assert.equal((await translator.translate(request)).engine, 'bergamot');
  });

  it('is an error when every engine gives it back', async () => {
    const { translator } = setup({ translate: echo }, { translate: echo });

    await assert.rejects(translator.translate(request), /gave the text back/u);
  });

  it('stands for one or two words', async () => {
    const { translator } = setup({ translate: async () => 'Berlin Mitte' });

    assert.equal((await translator.translate({ text: 'Berlin Mitte', from: 'de', to: 'en' })).engine, 'browser');
  });
});

describe('prepare', () => {
  it('reaches the browser engine before it returns', async () => {
    const { translator, log } = setup();
    const done = translator.prepare('de', 'en');
    log.push('returned');
    assert.deepEqual(log, ['browser prepare', 'returned']);
    await done;
  });

  it('reaches Chrome in the same tick', async () => {
    const chrome = fakeChrome({ availability: 'downloadable' });
    const translator = createTranslator({
      engines: {
        browser: createBrowserEngine({ api: () => chrome.api, wait: async () => {} }),
        bergamot: fakeEngine('bergamot', []),
      },
      table: ENGINE_TABLE,
      tier: async () => 'a',
      second: async () => SAME,
    });
    await translator.status('de', 'en');
    const done = translator.prepare('de', 'en');
    chrome.log.push('returned');
    assert.deepEqual(chrome.log, ['create de-en', 'returned']);
    await done;
  });

  it('goes on with Bergamot when the browser engine fails, but does not download it for a missing tap', async () => {
    const broken = setup({ prepare: fail('broken') });
    await broken.translator.prepare('de', 'en');
    assert.deepEqual(broken.log, ['browser prepare', 'bergamot prepare']);
    const waiting = setup({ prepare: () => Promise.reject(new EngineError('needs-tap')) }, { status: { state: 'needs-download' } });
    await assert.rejects(waiting.translator.prepare('de', 'en'), new EngineError('needs-tap'));
    assert.deepEqual(waiting.log, ['browser prepare']);
  });

  it('goes straight to Bergamot when the last status said there is no browser engine', async () => {
    const { translator, log } = setup({ status: { state: 'unavailable' } });
    await translator.status('de', 'en');
    await translator.prepare('de', 'en');
    assert.deepEqual(log, ['bergamot prepare']);
  });
});

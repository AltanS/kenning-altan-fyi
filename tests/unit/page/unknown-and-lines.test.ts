import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { detectLanguage } from '#app/lib/ai/detect';
import { detectedLanguage, readRequest } from '#app/lib/page/request';
import { lineTokens } from '#app/lib/page/tokens';
import { createTranslateRun } from '#app/lib/page/translate-run';
import { fakeServices, MONDAY, pageStore, restOf } from './fixtures';

const FRENCH = "Bonjour, je voudrais une baguette, s'il vous plaît.";
const asked = { pair: { from: 'detect', to: 'en' }, ui: 'en', lexicon: null, detect: detectLanguage } as const;

describe('a text in a language Kenning does not know', () => {
  it('gets no detected language and needs no engine', () => {
    const request = readRequest({ ...asked, text: FRENCH });

    assert.deepEqual([request.isUnknownLanguage, request.needsEngine], [true, false]);
    assert.equal(detectedLanguage({ ...asked, text: FRENCH }), null);
  });

  it('is translated anyway when the reader chose the language', () => {
    const request = readRequest({ ...asked, pair: { from: 'de', to: 'en' }, text: FRENCH });

    assert.equal(request.isUnknownLanguage, undefined);
  });

  it('is not translated and not kept', async () => {
    const store = pageStore({ now: MONDAY });
    const services = fakeServices({ script: { status: { state: 'ready' } } });
    const run = createTranslateRun({
      store,
      translator: services.translator,
      lookUp: services.lookUp,
      lexicon: services.lexicon,
      ui: 'en',
      now: () => MONDAY,
      isOnline: () => true,
      wait: async () => undefined,
    });

    for (const start of [() => run.submit(readRequest({ ...asked, text: FRENCH }), { state: 'ready' }), () => run.open(readRequest({ ...asked, text: FRENCH }))]) {
      start();
      await restOf(run);
      assert.equal(run.state().step, 'unknown-language');
    }
    assert.deepEqual(await store.rows.history.list(), []);
  });
});

describe('line breaks in the words of a line', () => {
  it('stand with the word that starts the line, an empty line included', () => {
    const tokens = lineTokens('One two.\n\nThree\nfour');

    assert.deepEqual(
      tokens.map(({ word, breaks }) => [word, breaks]),
      [['One', 0], ['two', 0], ['Three', 2], ['four', 1]],
    );
  });
});

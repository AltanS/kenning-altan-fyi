/** The box of Translate follows the language that the reader learns. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { keepLearningPair, learningPair } from '#app/components/page/learning-pair';
import { MONDAY, pageStore } from './fixtures';

describe('the pair for a learned language', () => {
  it('goes from the language of the interface into it', () => {
    assert.deepEqual(learningPair({ lang: 'de', ui: 'en', from: 'tr' }), { from: 'en', to: 'de' });
    assert.deepEqual(learningPair({ lang: 'es', ui: 'de', from: null }), { from: 'de', to: 'es' });
  });

  it('never has one language on both sides', () => {
    assert.deepEqual(learningPair({ lang: 'en', ui: 'en', from: null }), { from: 'de', to: 'en' });
    assert.deepEqual(learningPair({ lang: 'de', ui: 'de', from: 'de' }), { from: 'en', to: 'de' });
  });

  it('keeps "Detect", which the reader has picked', () => {
    assert.deepEqual(learningPair({ lang: 'es', ui: 'en', from: 'detect' }), { from: 'detect', to: 'es' });
  });
});

describe('the pair that is kept for the next visit', () => {
  it('follows a new learned language', async () => {
    const store = pageStore({ now: MONDAY });
    await Promise.all([store.kv.set('sourceLanguage', 'en'), store.kv.set('targetLanguage', 'tr')]);
    await keepLearningPair(store, { lang: 'de', ui: 'en' });
    assert.equal(await store.kv.get('sourceLanguage'), 'en');
    assert.equal(await store.kv.get('targetLanguage'), 'de');
  });

  it('is not made up for a reader who never picked one', async () => {
    const store = pageStore({ now: MONDAY });
    await keepLearningPair(store, { lang: 'de', ui: 'en' });
    assert.equal(await store.kv.get('sourceLanguage'), undefined);
    assert.equal(await store.kv.get('targetLanguage'), undefined);
  });
});

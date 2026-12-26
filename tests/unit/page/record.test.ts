import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { WordAnswer } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { learnerWord, type LearnerWord } from '#app/lib/page/learner-word';
import { leaveOut, practiceState, takeBack } from '#app/lib/page/practice-mark';
import { learnWord, pickMeaning, takesLookups, toggleStar } from '#app/lib/page/record';
import { learnerItemId, type LearnerItem, type Store } from '#app/lib/store/ports';
import { DAY, fakeServices, HOUR, MONDAY, pageStore } from './fixtures';

const ownFile = { 'tr-en okul': { headword: 'okul', translations: ['school'], attribution: 'WikDict' } };

const wordFrom = (
  answer: WordAnswer,
  studied: Lang,
  input: { conceptId?: string; isFirst?: boolean } = {},
): LearnerWord => {
  const word = learnerWord({
    answer,
    studied,
    conceptId: input.conceptId ?? null,
    lexicon: null,
    isFirst: input.isFirst ?? false,
  });
  assert.ok(word);
  return word;
};

async function onlyItem(store: Store): Promise<LearnerItem> {
  const [item, ...others] = await store.rows.items.list();
  assert.ok(item);
  assert.equal(others.length, 0);
  return item;
}

const CONTEXT = { sentence: 'En yakın durak nerede?', gloss: 'Where is the nearest stop?', form: 'durak' };

describe('a word opened in a sentence', () => {
  it('writes one row with the sentence, its translation and the form as it stands there', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices();
    const answer = await lookUp({ surface: 'hesabı', lang: 'tr', into: 'en' });
    const context = { sentence: 'Hesabı alabilir miyim?', gloss: 'Can I have the bill?', form: 'Hesabı' };
    await learnWord(store, { word: wordFrom(answer, 'tr'), source: 'opened', entryId: 'e1', context, now: MONDAY });

    const {
      lang,
      lemma,
      glossLang,
      gloss,
      glossSource,
      conceptId,
      source,
      entryId,
      context: sentence,
      contextGloss,
      contextForm,
      lookups,
    } = await onlyItem(store);
    assert.deepEqual(
      {
        lang,
        lemma,
        glossLang,
        gloss,
        glossSource,
        conceptId,
        source,
        entryId,
        sentence,
        contextGloss,
        contextForm,
        lookups,
      },
      {
        lang: 'tr',
        lemma: 'hesap',
        glossLang: 'en',
        gloss: 'bill',
        glossSource: 'list',
        conceptId: 'bill',
        source: 'opened',
        entryId: 'e1',
        sentence: 'Hesabı alabilir miyim?',
        contextGloss: 'Can I have the bill?',
        contextForm: 'Hesabı',
        lookups: 1,
      },
    );
    assert.deepEqual(await store.rows.history.list(), []);
  });

  it('counts one lookup for a day, and one more on another day', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices();
    const word = wordFrom(await lookUp({ surface: 'durak', lang: 'tr', into: 'en' }), 'tr');
    const open = (now: number) => learnWord(store, { word, source: 'opened', entryId: null, context: CONTEXT, now });
    await open(MONDAY);
    await open(MONDAY + HOUR);
    assert.equal((await onlyItem(store)).lookups, 1);
    await open(MONDAY + DAY);
    const item = await onlyItem(store);
    assert.equal(item.lookups, 2);
    assert.equal(item.addedAt, MONDAY);
  });

  it('keeps a word of the guess without the capital of the sentence, except in German', async () => {
    const { lookUp } = fakeServices({ script: { status: { state: 'ready' }, translate: () => ({ text: 'guess' }) } });
    const lemma = async (surface: string, lang: Lang) =>
      wordFrom(await lookUp({ surface, lang, into: 'en' }), lang, { isFirst: true }).lemma;
    assert.equal(await lemma('Istanbullu', 'tr'), 'ıstanbullu');
    assert.equal(await lemma('Regenschirm', 'de'), 'Regenschirm');
  });

  it('keeps text of the own dictionary file in the part of the row that never leaves the device', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices({ ownFile, script: { status: { state: 'unavailable' } } });
    const word = wordFrom(await lookUp({ surface: 'okul', lang: 'tr', into: 'en' }), 'tr');
    await learnWord(store, { word, source: 'opened', entryId: null, context: null, now: MONDAY });
    await toggleStar(store, { word, entryId: null, context: null, now: MONDAY });
    const item = await onlyItem(store);
    const [star] = await store.rows.favorites.list();
    assert.equal(item.gloss, '');
    assert.equal(item.local?.gloss, 'school');
    assert.equal(star?.translationSnapshot, '');
    assert.equal(star?.local?.translationSnapshot, 'school');
  });
});

describe('the word to learn', () => {
  it('is the one of the language the reader studies, also when they typed the other one', async () => {
    const { lookUp, lexicon } = fakeServices();
    const answer = await lookUp({ surface: 'bill', lang: 'en', into: 'tr' });
    const word = learnerWord({ answer, studied: 'tr', conceptId: null, lexicon: await lexicon() });
    assert.equal(word?.lemma, 'hesap');
    assert.equal(word?.gloss, 'bill');
  });

  it('is none when only the engine knows how it is called in the studied language', async () => {
    const { lookUp, lexicon } = fakeServices({
      script: { status: { state: 'ready' }, translate: () => ({ text: 'şemsiye' }) },
    });
    const answer = await lookUp({ surface: 'umbrella', lang: 'en', into: 'tr' });
    assert.equal(learnerWord({ answer, studied: 'tr', conceptId: null, lexicon: await lexicon() }), null);
  });
});

describe('the meaning the reader picks', () => {
  it('replaces the first one on the same row, and a later lookup keeps it', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices();
    const answer = await lookUp({ surface: 'Schloss', lang: 'de', into: 'en' });
    const first = wordFrom(answer, 'de');
    await learnWord(store, { word: first, source: 'looked-up', entryId: null, context: null, now: MONDAY });
    await pickMeaning(store, wordFrom(answer, 'de', { conceptId: 'lock' }));
    await learnWord(store, { word: first, source: 'looked-up', entryId: null, context: null, now: MONDAY + DAY });
    const item = await onlyItem(store);
    assert.equal(item.conceptId, 'lock');
    assert.equal(item.gloss, 'lock');
  });
});

describe('the star', () => {
  it('saves the word with its day and puts it into practice, and a second tap takes only the star away', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices();
    const word = wordFrom(await lookUp({ surface: 'durak', lang: 'tr', into: 'en' }), 'tr');
    const star = () => toggleStar(store, { word, entryId: null, context: CONTEXT, now: MONDAY });
    assert.equal(await star(), 'starred');
    const [favorite] = await store.rows.favorites.list();
    assert.equal(favorite?.lemma, 'durak');
    assert.equal(favorite?.addedAt, MONDAY);
    assert.equal((await onlyItem(store)).source, 'starred');
    assert.equal(await star(), 'unstarred');
    assert.deepEqual(await store.rows.favorites.list(), []);
    assert.equal((await store.rows.items.list()).length, 1);
  });
});

describe('the setting for words that were looked up', () => {
  it('is on until the reader turns it off', async () => {
    const store = pageStore({ now: MONDAY });
    assert.equal(await takesLookups(store), true);
    await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: false });
    assert.equal(await takesLookups(store), false);
  });
});

describe('leave it out', () => {
  it('takes the word out of practice and back in, and the row stays', async () => {
    const store = pageStore({ now: MONDAY });
    const { lookUp } = fakeServices();
    const word = wordFrom(await lookUp({ surface: 'durak', lang: 'tr', into: 'en' }), 'tr');
    await learnWord(store, { word, source: 'opened', entryId: null, context: null, now: MONDAY });
    const row = await store.rows.items.get(learnerItemId(word));
    assert.ok(row);
    assert.deepEqual(await practiceState(store, row, MONDAY), { state: 'in', inDays: 1 });
    await leaveOut(store, row, MONDAY);
    assert.deepEqual(await practiceState(store, row, MONDAY), { state: 'out' });
    await takeBack(store, row, MONDAY + 1);
    assert.equal((await practiceState(store, row, MONDAY + 1)).state, 'in');
    assert.equal((await store.rows.items.list()).length, 1);
  });
});

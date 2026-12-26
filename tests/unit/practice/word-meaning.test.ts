/** What stands on a word card: the meaning of the sentence, in the one meaning language. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pickGloss, withMeaning } from '#app/components/practice/learner/learner-setup';
import { rowMeaning } from '#app/components/practice/learner/word-meaning';
import { learnerItemId, type LearnerItem } from '#app/lib/store/ports';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';
import { word } from './helpers';
import { realContent } from './real-content';

const content = realContent('de');
/** "sein" as a tap keeps it: with the first meaning of the list, whatever the sentence says. */
const sein = (more: Partial<LearnerItem> = {}): LearnerItem =>
  word('sein', { lang: 'de', conceptId: 'be', gloss: 'be', context: 'Wo ist mein Schlüssel?', ...more });
const inEnglish = (row: LearnerItem) => rowMeaning(row, { content, glossLang: 'en' });
const inSpanish = (row: LearnerItem) => rowMeaning(row, { content, glossLang: 'es' });

/** As the word list has it, so that a better text there breaks nothing here. */
function hintOf(conceptId: string, lang: 'en' | 'es'): string {
  return content.conceptOf(conceptId)?.hint?.[lang] ?? assert.fail(`${conceptId} has no hint`);
}

describe('the meaning of a word with two meanings', () => {
  it('says "be" and not which one, when the translation fits both', () => {
    const meaning = inEnglish(sein({ contextGloss: 'Where is my key?' }));
    assert.deepEqual([meaning?.gloss?.text, meaning?.hint], ['be', null]);
  });

  it('is the meaning that the translation of the sentence proves', () => {
    const place = inSpanish(sein({ glossLang: 'es', gloss: 'ser', contextGloss: '¿Dónde está mi llave?' }));
    assert.deepEqual([place?.gloss?.text, place?.hint], ['estar', hintOf('be.state', 'es')]);
    const kind = inSpanish(sein({ glossLang: 'es', gloss: 'ser', contextGloss: 'Mi hermano es médico.' }));
    assert.deepEqual([kind?.gloss?.text, kind?.hint], ['ser', hintOf('be', 'es')]);
  });

  it('names both when the sentence has no translation', () => {
    const meaning = inSpanish(sein({ glossLang: 'es', gloss: 'ser', contextGloss: null }));
    assert.deepEqual([meaning?.gloss?.text, meaning?.hint], ['ser, estar', null]);
  });

  it('takes "esta" for no form of "estar"', () => {
    const meaning = inSpanish(sein({ glossLang: 'es', gloss: 'ser', contextGloss: 'Esta mujer es mi madre.' }));
    assert.equal(meaning?.gloss?.text, 'ser');
  });

  it('is the one that the learner picked', () => {
    const meaning = inEnglish(sein({ conceptId: 'be.state', contextGloss: 'Where is my key?' }));
    assert.equal(meaning?.hint, hintOf('be.state', 'en'));
  });

  it('keeps its hint when the word was looked up without a sentence', () => {
    assert.equal(inEnglish(sein({ context: null }))?.hint, hintOf('be', 'en'));
  });
});

describe('a meaning in another language', () => {
  const key = { lang: 'de', conceptId: 'key.lock', context: null } as const;

  it('comes from the word list when the word was looked up in another one', () => {
    const inTurkish = word('Schlüssel', { ...key, glossLang: 'tr', gloss: 'anahtar' });
    assert.deepEqual(inEnglish(inTurkish)?.gloss, { text: 'key', lang: 'en' });
  });

  it('is none at all when the list does not know the word', () => {
    const unknown = word('Quatsch', { lang: 'de', glossLang: 'tr', gloss: 'saçmalık', glossSource: 'own' });
    assert.equal(inEnglish(unknown), null);
    assert.deepEqual(rowMeaning(unknown, { content, glossLang: 'tr' })?.gloss, { text: 'saçmalık', lang: 'tr' });
  });
});

const row = (lemma: string, glossLang: 'en' | 'de', addedAt: number) =>
  word(lemma, { id: learnerItemId({ lang: 'tr', lemma, glossLang }), glossLang, addedAt });

describe('a text of the course without a meaning in the language of the learner', () => {
  it('is left out, and never shown with a meaning in another language', () => {
    const both = { gloss: { en: 'key', de: 'Schlüssel' } };
    const onlyGerman = { gloss: { de: 'Brot' } };
    assert.equal(pickGloss(onlyGerman.gloss, { glossLang: 'en' }), null);
    assert.deepEqual(withMeaning([both, onlyGerman], { glossLang: 'en' }), [
      { entry: both, meaning: { text: 'key', lang: 'en' } },
    ]);
  });
});

describe('the meaning language before the learner set one', () => {
  it('is the one most words were looked up in, and the earlier one of two that are even', () => {
    const rows = [row('ekmek', 'en', 1), row('anahtar', 'de', 2)];
    assert.equal(glossLangOf({ lang: 'tr', profile: null, rows }), 'en');
    assert.equal(glossLangOf({ lang: 'tr', profile: null, rows: [...rows, row('ev', 'de', 3)] }), 'de');
    assert.equal(glossLangOf({ lang: 'tr', profile: { glossLang: 'es' }, rows }), 'es');
    assert.equal(glossLangOf({ lang: 'es', profile: null, rows }), null);
  });
});

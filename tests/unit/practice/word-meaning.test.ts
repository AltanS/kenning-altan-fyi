/** What stands on a word card: the meaning of the sentence, in the one meaning language. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { I18nextProvider } from 'react-i18next';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { learnerSetup, pickGloss, withMeaning } from '#app/components/practice/learner/learner-setup';
import { rowMeaning } from '#app/components/practice/learner/word-meaning';
import { TypedExercise } from '#app/components/practice/session/exercise/typed-exercise';
import type { WordView } from '#app/components/practice/session/task';
import { MeetWord } from '#app/components/practice/session/word-card';
import { meetTask } from '#app/components/practice/session/word-view';
import { learnerItemId, type LearnerItem } from '#app/lib/store/ports';
import { glossLangOf } from '#app/lib/tutor/own-words/gloss-lang';
import { i18n, person, word } from './helpers';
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

/** The word of the list as the card shows it to somebody who learns the language of `from`. */
function listedWord(itemKey: string, from: LanguageContent): WordView {
  const task = meetTask(itemKey, {
    content: from,
    setup: { glossLang: 'en' },
    rows: [],
    cardOf: () => null,
    hidden: new Set(),
  });
  assert.ok(task?.kind === 'meet');
  return task.word;
}

const draw = (element: ReactElement): string => renderToStaticMarkup(createElement(I18nextProvider, { i18n }, element));
const nothing = (): void => undefined;

describe('a note about the learned language', () => {
  const turkish = realContent('tr');
  const have = word('var', { conceptId: 'have', gloss: 'have', context: null });

  it('comes with the Turkish words that need it, whoever they come from', () => {
    const said = [{ lang: 'tr', text: 'In Turkish {var} and an ending: {evim var}' }];
    assert.deepEqual(rowMeaning(have, { content: turkish, glossLang: 'en' })?.notes, said);
    assert.deepEqual(listedWord('c:have:tr:r', turkish).notes, said);
    for (const id of ['be', 'be.state', 'can']) assert.ok(listedWord(`c:${id}:tr:r`, turkish).notes, id);
  });

  it('is not shown to a learner of German', () => {
    assert.equal(inEnglish(sein({ context: null }))?.notes, undefined);
    for (const id of ['be', 'be.state', 'have', 'can'])
      assert.equal(listedWord(`c:${id}:de:r`, content).notes, undefined, id);
  });

  it('stands on the card that shows the word, and not on the question for it', () => {
    const shown = listedWord('c:have:tr:p', turkish);
    const card = draw(createElement(MeetWord, { word: shown, lang: 'tr', onNext: nothing, leaveOut: null }));
    assert.match(card, /In Turkish <b lang="tr"[^>]*>var<\/b>/);
    const setup = learnerSetup({ profiles: [person], items: [], uiLanguage: 'en' });
    const question = draw(
      createElement(TypedExercise, {
        task: { kind: 'recall', word: shown },
        lang: 'tr',
        setup,
        isHinted: false,
        nudge: null,
        isAnswered: false,
        settled: null,
        onCheck: nothing,
        onHint: nothing,
        onReveal: nothing,
      }),
    );
    assert.match(question, /a car or a brother, for example/);
    assert.doesNotMatch(question, /evim var/);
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

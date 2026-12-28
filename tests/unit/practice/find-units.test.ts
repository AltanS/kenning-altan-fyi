/** The filter of the Grammar section, over the real courses: a learner types a rule by its name and finds it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { unitsOf } from '#app/components/practice/content/language-content';
import { findUnits } from '#app/components/practice/course/find-units';
import { grammarOf } from '#app/components/practice/course/grammar-topics';
import { unitStates } from '#app/components/practice/course/unit-states';
import type { Lang } from '#app/lib/lang';
import { copy } from './helpers';
import { realContent } from './real-content';

const contents = new Map<Lang, LanguageContent>();
function contentOf(lang: Lang): LanguageContent {
  const known = contents.get(lang) ?? realContent(lang);
  contents.set(lang, known);
  return known;
}

function found(lang: Lang, query: string, ui: 'en' | 'de' = 'en'): string[] {
  const rows = unitStates({ units: unitsOf(contentOf(lang)), cards: new Map(), profile: null });
  const t = copy('course', ui);
  return findUnits(rows, { query, nameOf: (key) => t(key) }).map(({ unit }) => unit.id);
}

const PAST = {
  de: ['de.a1.12'],
  en: ['en.a1.10', 'en.a1.11'],
  es: ['es.a1.12'],
  tr: ['tr.a1.11'],
} as const;

describe('the filter of the grammar topics', () => {
  it('knows what every unit is about', () => {
    const nameless = (['de', 'en', 'es', 'tr'] as const).flatMap((lang) =>
      unitsOf(contentOf(lang)).flatMap(({ id }) => (grammarOf(id).topics.length === 0 ? [id] : [])),
    );
    assert.deepEqual(nameless, []);
  });

  for (const lang of ['de', 'en', 'es', 'tr'] as const) {
    it(`finds the past tense in the course for ${lang}, in both languages of the page`, () => {
      for (const query of ['past tense', 'Past', 'the past tense', 'learn about the past tense', 'Vergangenheit', 'vergangenheitsform', 'Perfekt'])
        assert.deepEqual(found(lang, query), PAST[lang], query);
    });
  }

  it('finds cases by their names, and one case alone', () => {
    assert.deepEqual(found('de', 'cases'), ['de.a1.05', 'de.a1.10', 'de.a1.11']);
    assert.deepEqual(found('de', 'Fälle', 'de'), ['de.a1.05', 'de.a1.10', 'de.a1.11']);
    assert.deepEqual(found('de', 'dativ'), ['de.a1.10', 'de.a1.11']);
    assert.deepEqual(found('tr', 'accusative'), ['tr.a1.08']);
  });

  it('finds plurals and the present tense', () => {
    assert.deepEqual(found('tr', 'plural'), ['tr.a1.01']);
    assert.deepEqual(found('es', 'Mehrzahl'), ['es.a1.02']);
    assert.deepEqual(found('en', 'plurals'), ['en.a1.02']);
    assert.deepEqual(found('de', 'present tense'), ['de.a1.02']);
    assert.deepEqual(found('es', 'Gegenwart'), ['es.a1.04', 'es.a1.10']);
  });

  it('needs no accents and no capitals, and finds a word of the title', () => {
    assert.deepEqual(found('es', 'PRETERITO'), ['es.a1.12']);
    assert.deepEqual(found('tr', 'degil'), ['tr.a1.02']);
    assert.deepEqual(found('de', 'möchte'), ['de.a1.07']);
    assert.deepEqual(found('de', 'mochte'), ['de.a1.07']);
  });

  it('shows the whole course for an empty field, and nothing for what no unit has', () => {
    assert.equal(found('de', '').length, 12);
    assert.equal(found('de', '  ?').length, 12);
    assert.deepEqual(found('de', 'subjunctive'), []);
  });
});

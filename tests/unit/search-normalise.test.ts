/**
 * What becomes of a text that somebody typed or pasted before it is looked up in a device dictionary.
 *
 * It must not repair spelling. A quiet correction reads as a wrong translation, and nothing on the screen would
 * say that it happened.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { normalizeForLanguage, normalizeQuery } from '#app/lib/dictionary/normalize';
import { LANGS, type Lang } from '#app/lib/lang';

interface Case {
  lang: Lang;
  input: string;
  /** The word that was meant, as a dictionary writes it. */
  meant: string;
  isPhrase?: true;
}

const FOUND: readonly Case[] = [
  { lang: 'de', input: 'Haus ', meant: 'Haus' },
  { lang: 'de', input: '"Haus"', meant: 'Haus' },
  { lang: 'de', input: 'STRASSE', meant: 'Straße' },
  { lang: 'de', input: 'Guten   Tag!', meant: 'Guten Tag', isPhrase: true },
  { lang: 'en', input: 'Café.', meant: 'café' },
  { lang: 'en', input: '  the   old   man  ', meant: 'the old man', isPhrase: true },
  // The one that a rule without a language gets wrong: it makes another word of it.
  { lang: 'tr', input: 'IŞIK', meant: 'ışık' },
  { lang: 'tr', input: 'igdir', meant: 'Iğdır' },
  { lang: 'es', input: 'ano ', meant: 'año' },
  { lang: 'es', input: '¿Cómo estás?', meant: 'cómo estás', isPhrase: true },
];

const MISSPELT: readonly Case[] = [
  { lang: 'de', input: 'Hauss', meant: 'Haus' },
  { lang: 'en', input: 'freind', meant: 'friend' },
  { lang: 'tr', input: 'issik', meant: 'ışık' },
  { lang: 'es', input: 'gracais', meant: 'gracias' },
];

describe('a text that is looked up', () => {
  for (const { lang, input, meant, isPhrase = false } of FOUND) {
    it(`${lang}: "${input}" finds "${meant}"`, () => {
      assert.deepEqual(normalizeQuery(input, lang), { normalized: normalizeForLanguage(meant, lang), isPhrase });
    });
  }

  for (const { lang, input, meant } of MISSPELT) {
    it(`${lang}: "${input}" is not quietly read as "${meant}"`, () => {
      assert.notEqual(normalizeQuery(input, lang).normalized, normalizeForLanguage(meant, lang));
    });
  }

  it('is in every language of the app above', () => {
    for (const cases of [FOUND, MISSPELT]) assert.deepEqual(LANGS.filter((lang) => !cases.some((one) => one.lang === lang)), []);
  });

  it('is empty when it holds no letter, and is no phrase then', () => {
    assert.deepEqual(normalizeQuery('   ...   ', 'de'), { normalized: '', isPhrase: false });
  });

  it('is one word when a mark stands alone beside it', () => {
    assert.equal(normalizeQuery('Haus -', 'de').isPhrase, false);
  });
});

/**
 * A right answer must never count as wrong. Every lemma, form and synonym of the word list is typed back.
 * The fixture is a copy of content/lexicon, one line per word and language.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { z } from 'zod';

import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import { LANGS, type Lang } from '#app/lib/lang';
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { toKnownForms } from '#app/lib/tutor/check/normalise';
import type { RecallKey } from '#app/lib/tutor/types';

const wordSchema = z.object({
  lang: z.enum(LANGS),
  lemma: z.string(),
  article: z.string().nullable(),
  gender: z.enum(['m', 'f', 'n']).nullable(),
  also: z.array(z.string()),
  near: z.array(z.string()),
  forms: z.array(z.string()),
});

const WORDS = z.array(wordSchema).parse(JSON.parse(readFileSync(new URL('./fixtures/word-list.json', import.meta.url), 'utf8')));
const PLURAL_ARTICLE = { en: 'the', de: 'die', es: 'los', tr: 'bir' } as const satisfies Record<Lang, string>;

/** As written, in lower case and with a final mark. */
function writings(text: string, lang: Lang): string[] {
  return [text, lowerCaseFor(text, lang), `${text}.`, `${text}!`];
}

function missed({ key, typed, lang, knownForms }: { key: RecallKey; typed: string; lang: Lang; knownForms: ReadonlySet<string> }): string[] {
  return writings(typed, lang).flatMap((written) => {
    const result = checkRecall(key, written, { lang, knownForms, nudged: false });
    return result.kind === 'verdict' && result.verdict.kind === 'miss' ? [`${lang} ${key.lemma}: ${written}`] : [];
  });
}

describe('the whole word list', () => {
  it('holds words of all four languages', () => {
    for (const lang of LANGS) assert.ok(WORDS.filter((word) => word.lang === lang).length > 200, lang);
  });

  for (const lang of LANGS) {
    const words = WORDS.filter((word) => word.lang === lang);
    const knownForms = toKnownForms(words.flatMap((word) => [word.lemma, ...word.also, ...word.near, ...word.forms]), lang);

    it(`never calls an exact answer wrong in ${lang}`, () => {
      const misses = words.flatMap(({ lemma, article, gender, also, near, forms }) => {
        const key: RecallKey = { lemma, article, gender, also, near };
        const withArticle = article === null ? [] : [`${article} ${lemma}`];
        const own = [lemma, ...withArticle, ...also].flatMap((typed) => missed({ key, typed, lang, knownForms }));
        // A form or a synonym that is the key itself, as a learner's own row would hold it.
        const others = [...forms, ...also].flatMap((other) => {
          const otherKey: RecallKey = { lemma: other, article: null, gender: null, also: [], near: [] };
          return [other, `${PLURAL_ARTICLE[lang]} ${other}`].flatMap((typed) => missed({ key: otherKey, typed, lang, knownForms }));
        });
        return own.concat(others);
      });
      assert.deepEqual(misses.slice(0, 20), [], `${misses.length} misses`);
    });
  }
});

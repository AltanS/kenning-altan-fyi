/**
 * A right answer that counts as wrong is the worst error this tutor can make. Every accepted answer of the
 * four sample units is typed here the way a person types, and every one of them must be right.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { Lang } from '#app/lib/lang';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise, toKnownForms } from '#app/lib/tutor/check/normalise';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { ExerciseItem, Unit } from '#app/lib/tutor/types';

const FILES = { de: 'de.a1.08', en: 'en.a1.04', es: 'es.a1.09', tr: 'tr.a1.05' } as const satisfies Record<Lang, string>;

function load(lang: Lang): Unit {
  return JSON.parse(readFileSync(new URL(`./fixtures/${FILES[lang]}.json`, import.meta.url), 'utf8'));
}

type Variation = (text: string) => string;

function replaced(pairs: readonly (readonly [RegExp, string])[]): Variation {
  return (text) => pairs.reduce((out, [from, to]) => out.replace(from, to), text);
}

/** How one language is mistyped without being wrong. */
const KEYBOARD = {
  en: [replaced([[/\bcan't\b/gu, 'can not'], [/n't/gu, ' not']]), replaced([[/'/gu, '']]), replaced([[/\bcan't\b/gu, 'cannot']]), replaced([[/ not\b/gu, "n't"]])],
  de: [
    replaced([[/ä/gu, 'ae'], [/ö/gu, 'oe'], [/ü/gu, 'ue'], [/ß/gu, 'ss']]),
    replaced([[/ä/gu, 'a'], [/ö/gu, 'o'], [/ü/gu, 'u']]),
    replaced([[/\bsieben\b/gu, '7']]),
    replaced([[/\b7\b/gu, 'sieben']]),
  ],
  es: [replaced([[/á/gu, 'a'], [/é/gu, 'e'], [/í/gu, 'i'], [/ó/gu, 'o'], [/ú/gu, 'u']]), replaced([[/[¿¡]/gu, '']])],
  tr: [
    replaced([[/ı/gu, 'i'], [/İ/gu, 'I'], [/ş/gu, 's'], [/Ş/gu, 'S'], [/ç/gu, 'c'], [/Ç/gu, 'C'], [/ğ/gu, 'g'], [/ö/gu, 'o'], [/ü/gu, 'u']]),
    replaced([[/İ/gu, 'I']]),
    replaced([[/'/gu, '']]),
  ],
} as const satisfies Record<Lang, readonly Variation[]>;

function typings(answer: string, lang: Lang): string[] {
  const everyone: Variation[] = [
    (text) => text,
    (text) => text.replace(/[.?!]+$/u, ''),
    (text) => lowerCaseFor(text, lang),
    (text) => `  ${text.replaceAll(' ', '  ')} `,
    (text) => text.replaceAll("'", '’'),
    (text) => text.replaceAll("'", '‘'),
    (text) => `${text.replace(/[.?!]+$/u, '')} .`,
  ];
  const once = [...everyone, ...KEYBOARD[lang]].map((vary) => vary(answer));
  // A phone does several of these at once.
  const together = once.map((text) => lowerCaseFor(text.replace(/[.?!]+$/u, ''), lang));
  return [...new Set([...once, ...together])];
}

interface Case {
  item: ExerciseItem;
  typed: string;
}

function casesOf(item: ExerciseItem, lang: Lang): Case[] {
  // Where the mark is the lesson, the author names the form without it as a wrong answer.
  const lessons = new Set(item.wrong.flatMap((wrong) => expand(wrong.answer, lang)).map((text) => normalise(text, lang)));
  const answers = item.accepted.flatMap((pattern) => expand(pattern, lang));
  const whole = answers.flatMap((answer) => typings(answer, lang));
  const mode = item.type === 'gap' || item.type === 'form' ? resolveAnswerMode(item, lang) : { mode: 'whole' as const };
  const endings = mode.mode === 'ending' ? answers.flatMap((answer) => typings(answer.slice(mode.stem.length), lang)) : [];
  return [...whole.filter((typed) => !lessons.has(normalise(typed, lang))), ...endings].map((typed) => ({ item, typed }));
}

function knownFormsOf(unit: Unit, lang: Lang): Set<string> {
  const texts = unit.items.flatMap((item) => [...item.accepted.flatMap((pattern) => expand(pattern, lang)), 'sentence' in item ? item.sentence : '']);
  return toKnownForms(texts.flatMap((text) => text.split(/[\s.,?!¿¡]+/u)).filter(Boolean), lang);
}

describe('right answers of the sample units', () => {
  for (const lang of ['de', 'en', 'es', 'tr'] as const) {
    it(`${lang}: no way of typing a right answer is a miss`, () => {
      const unit = load(lang);
      const knownForms = knownFormsOf(unit, lang);
      const cases = unit.items.flatMap((item) => casesOf(item, lang));
      assert.ok(cases.length >= 40, `${cases.length} cases`);
      const refused = cases.flatMap(({ item, typed }) => {
        const result = checkItem(item, typed, { lang, knownForms, nudged: true });
        const isRight = result.kind === 'verdict' && result.verdict.kind === 'correct';
        return isRight ? [] : [`${item.id} "${typed}" ${JSON.stringify(result)}`];
      });
      assert.deepEqual(refused, []);
    });
  }
});

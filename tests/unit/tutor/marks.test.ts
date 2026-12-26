/**
 * A mark that was left off inside the stem is a letter slip, whichever keyboard the learner has. In an ending it is
 * grammar, and stays strict where the typed text proves that the learner had the key.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coursePackOf, type LanguageContent } from '#app/components/practice/content/language-content';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { couldType } from '#app/lib/tutor/check/compare';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise, toKnownForms } from '#app/lib/tutor/check/normalise';
import { stemLength } from '#app/lib/tutor/check/stem';
import type { CheckContext, CheckResult, ExerciseItem } from '#app/lib/tutor/types';
import { realContent } from '../practice/real-content';

const gap = (answer: string, rest: { cue?: string; strict?: true } = {}): ExerciseItem => ({ id: 'x', gloss: {}, type: 'gap', sentence: '___', accepted: [answer], wrong: [], ...rest });

function grade(result: CheckResult): string {
  if (result.kind === 'nudge') return `nudge ${result.reason}`;
  return result.verdict.kind === 'correct' ? (result.verdict.slip ?? 'right') : result.verdict.kind;
}

const isListed = (word: string): boolean => word === 'büyük';

describe('a mark that was left off', () => {
  const rows: [answer: string, cue: string | undefined, typed: string, expected: string][] = [
    // In the stem: a letter slip, also where another letter proves the key.
    ['büyük', 'büyük', 'buyuk', 'letter'],
    ['büyük', 'büyük', 'büyuk', 'letter'],
    ['büyük', undefined, 'büyuk', 'letter'],
    ['büyükler', 'büyük', 'büyukler', 'letter'],
    ['gözlük', 'gözlük', 'gozlük', 'letter'],
    ['şişeler', 'şişe', 'şiseler', 'letter'],
    // In an ending: grammar, where the key is proven, and a letter where it is not.
    ['büyüğü', 'büyük', 'büyüğu', 'miss'],
    ['büyüğü', 'büyük', 'buyugu', 'letter'],
    ['üzümlü', 'üzüm', 'üzümlu', 'miss'],
    ["İstanbul'dan", undefined, "Istanbul'dan", 'mark'],
    ['kapıyı', 'kapı', 'kapıyi', 'miss'],
  ];
  for (const [answer, cue, typed, expected] of rows) {
    it(`${answer} <- ${typed}: ${expected}`, () => {
      const item = gap(answer, cue === undefined ? {} : { cue });
      assert.equal(grade(checkItem(item, typed, { lang: 'tr', knownForms: new Set(), isBaseForm: isListed, nudged: true })), expected);
    });
  }

  it('is a miss where the bare form is another word and the key is proven, and on a strict item', () => {
    const context: CheckContext = { lang: 'tr', knownForms: toKnownForms(['on', 'ön', 'oldu'], 'tr'), nudged: true };
    assert.equal(grade(checkItem(gap('şu ön'), 'şu on', context)), 'miss');
    assert.equal(grade(checkItem(gap('ön', { cue: 'ön' }), 'on', context)), 'letter');
    assert.equal(grade(checkItem(gap('büyük', { cue: 'büyük', strict: true }), 'büyuk', context)), 'miss');
  });
});

/** Better is lower. */
const RANK = new Map([['right', 0], ['mark', 1], ['letter', 2], ['typo', 3], ['nudge near', 4], ['not-checked', 4], ['miss', 5]]);
const rankOf = (graded: string): number => RANK.get(graded) ?? 9;
type Marked = 'de' | 'es' | 'tr';
const MARKED = {
  de: { ä: 'a', ö: 'o', ü: 'u', Ä: 'A', Ö: 'O', Ü: 'U' },
  es: { ñ: 'n', á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u', ü: 'u' },
  tr: { ı: 'i', ç: 'c', ğ: 'g', ö: 'o', ş: 's', ü: 'u', İ: 'I', Ç: 'C', Ö: 'O', Ş: 'S', Ü: 'U' },
};
const bareOf = (letter: string, lang: Marked): string | undefined => new Map(Object.entries(MARKED[lang])).get(letter);
/** 2 to the power of this many ways of one answer. Past it the later marks stay as they are. */
const MAX_MARKS = 8;

interface Way {
  typed: string;
  /** One bit for each mark that was left off. */
  left: number;
}

function waysOf(answer: string, lang: Marked): Way[] {
  const letters = Array.from(answer);
  const places = letters.flatMap((letter, index) => (bareOf(letter, lang) === undefined ? [] : [index])).slice(0, MAX_MARKS);
  return Array.from({ length: 2 ** places.length }, (_, left) => {
    const typed = letters.map((letter, index) => ((left >> places.indexOf(index)) & 1 && places.includes(index) ? (bareOf(letter, lang) ?? letter) : letter));
    return { typed: typed.join(''), left };
  });
}

interface Graded extends Way {
  item: ExerciseItem;
  answer: string;
  grade: string;
}

interface Course {
  lang: Marked;
  content: LanguageContent;
  context: CheckContext;
}

/** Why a grade may get better with one more mark left off. null when nothing allows it. */
function exceptionFor(closer: Graded, { lang, content, context }: Course): 'named wrong answer' | 'proven key, mark in an ending' | 'proven key, another word' | null {
  const isNamed = closer.item.wrong.some(({ answer }) => expand(answer, lang).some((wrong) => normalise(wrong, lang) === normalise(closer.typed, lang)));
  if (isNamed) return 'named wrong answer';
  const words = closer.answer.split(' ');
  const typed = closer.typed.split(' ');
  const base = closer.item.type === 'form' ? closer.item.lemma : closer.item.type === 'gap' ? (closer.item.cue ?? null) : null;
  for (const [index, word] of words.entries()) {
    const written = Array.from(typed[index] ?? '');
    const stem = stemLength({ word: word.replace(/[.,!?]/gu, ''), base, isBaseForm: context.isBaseForm, lang });
    const proven = Array.from(word).flatMap((letter, at) => (written[at] !== letter && couldType({ letter: letter.toLocaleLowerCase(lang), typed: closer.typed, lang }) ? [at] : []));
    if (proven.length === 0) continue;
    if (proven.some((at) => at >= stem)) return 'proven key, mark in an ending';
    if (content.knownForms.has(normalise(written.join('').replace(/[.,!?]/gu, ''), lang))) return 'proven key, another word';
  }
  return null;
}

function gradedOf(course: Course): Graded[][] {
  const items = coursePackOf(course.content)?.units.flatMap((unit) => unit.items) ?? [];
  const written = items.filter((item) => item.type !== 'choose');
  return written.flatMap((item) =>
    item.accepted
      .flatMap((pattern) => expand(pattern, course.lang))
      .map((answer) => waysOf(answer, course.lang).map(({ typed, left }) => ({ typed, left, item, answer, grade: grade(checkItem(item, typed, course.context)) }))),
  );
}

describe('the real courses', () => {
  for (const lang of ['tr', 'de', 'es'] as const) {
    it(`${lang}: an answer that is one mark closer to the key never gets a worse grade`, (test) => {
      const content = realContent(lang);
      const context: CheckContext = { lang, knownForms: content.knownForms, isBaseForm: (word) => content.wordOf(word) !== null, nudged: true };
      const course = { lang, content, context };
      const kept = new Map<string, number>();
      const worse: string[] = [];
      let pairs = 0;
      for (const ways of gradedOf(course)) {
        for (const farther of ways) {
          // Every way with one of its marks put back.
          for (let bit = 1; bit <= farther.left; bit <<= 1) {
            const closer = (farther.left & bit) === 0 ? undefined : ways[farther.left ^ bit];
            if (closer === undefined) continue;
            pairs += 1;
            if (rankOf(closer.grade) <= rankOf(farther.grade)) continue;
            const why = exceptionFor(closer, course);
            if (why === null) worse.push(`${closer.item.id}: ${closer.typed} is ${closer.grade}, ${farther.typed} is ${farther.grade}`);
            if (why !== null) kept.set(why, (kept.get(why) ?? 0) + 1);
          }
        }
      }
      test.diagnostic(`${pairs} pairs, kept exceptions: ${JSON.stringify(Object.fromEntries(kept))}`);
      assert.ok(pairs > 100, `only ${pairs} pairs`);
      assert.deepEqual(worse.slice(0, 20), []);
    });
  }
});

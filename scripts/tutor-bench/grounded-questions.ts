/**
 * The hard questions that are asked with our own rules and word forms as facts, 30 per learned language. The rule and
 * miss cases name a real unit of the course. Numbers pick a case of moves-questions.ts, so both benches ask the same.
 */
import type { Lang } from '#app/lib/lang';

/** index in QUESTIONS[lang].words or .sentences */
export type Picked = number;
/** index in QUESTIONS[lang].rules or .misses, and the number of the unit */
export type InUnit = readonly [index: number, unit: number];
/** also the error tag */
export type Missed = readonly [index: number, unit: number, errorTag: string | null];

export interface GroundedSet {
  words: readonly Picked[];
  sentences: readonly Picked[];
  rules: readonly InUnit[];
  misses: readonly Missed[];
}

export const GROUNDED = {
  tr: {
    words: [0, 1, 2, 3, 4, 5, 11, 12],
    sentences: [0, 1, 2, 3, 4, 7, 8, 18],
    rules: [[0, 1], [2, 4], [3, 5], [4, 8], [12, 5], [13, 8], [16, 4]],
    misses: [[0, 5, null], [1, 4, 'tr.loc.consonant'], [3, 1, 'tr.plural.after-number'], [4, 10, 'tr.gen.missing'], [6, 8, 'tr.soft.consonant'], [7, 2, 'tr.be.negative'], [9, 6, 'tr.case.missing-abl']],
  },
  de: {
    words: [0, 1, 6, 7, 8, 15, 18, 19],
    sentences: [0, 1, 2, 5, 8, 10, 12, 18],
    rules: [[0, 11], [1, 10], [2, 4], [3, 4], [4, 12], [7, 6], [13, 7]],
    misses: [[0, 11, 'de.case.wo-wohin'], [1, 10, 'de.case.dat-verb'], [2, 12, 'de.perf.haben-sein'], [3, 4, 'de.order.verb-last'], [5, 6, 'de.neg.kein-nicht'], [8, 4, null], [14, 7, null]],
  },
  es: {
    words: [0, 2, 4, 8, 9, 11, 14, 15],
    sentences: [0, 1, 2, 7, 8, 9, 14, 16],
    rules: [[0, 5], [3, 12], [5, 11], [7, 9], [8, 10], [14, 7], [16, 6]],
    misses: [[0, 5, 'es.ser-for-estar'], [1, 5, null], [7, 9, 'es.gustar.agree'], [8, 2, 'es.gender.article'], [10, 5, 'es.ser-for-estar'], [14, 4, 'es.verb.ending'], [18, 6, 'es.hay-estar']],
  },
  en: {
    words: [0, 1, 6, 7, 13, 15, 18, 19],
    sentences: [0, 1, 2, 9, 10, 13, 14, 17],
    rules: [[1, 7], [4, 5], [5, 2], [6, 3], [9, 4], [3, 2], [17, 2]],
    misses: [[1, 3, 'en.verb.third-s'], [2, 7, 'en.tense.simple-for-now'], [3, 11, 'en.did.double-past'], [4, 5, null], [5, 2, 'en.article.a-an'], [9, 8, 'en.prep.time'], [16, 4, 'en.do.missing']],
  },
} as const satisfies Record<Lang, GroundedSet>;

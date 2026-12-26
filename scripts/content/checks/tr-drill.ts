/**
 * The two-way endings of the dative and locative drill, and what each named wrong answer must look like.
 * Zemberek proves the right forms. It says nothing about wrong ones, so this checks that a wrong answer
 * really shows the error its tag names. Ported from the validator of the design.
 */
import type { ExerciseItem } from '#app/lib/tutor/types';
import { collector, type Finding } from '../report';
import type { PlacedItem } from '../items';

const DRILL_TAGS = new Set(['tr.case.loc-for-dat', 'tr.case.dat-for-loc']);

export function turkishEnding(base: string, wanted: 'dat' | 'loc', flip = false): string {
  const lower = base.toLocaleLowerCase('tr');
  const vowel = [...lower].findLast((letter) => 'aeıioöuü'.includes(letter)) ?? 'e';
  const a = ('eiöü'.includes(vowel) !== flip) ? 'e' : 'a';
  const endsInVowel = 'aeıioöuü'.includes(lower.at(-1) ?? '');
  const link = /^\p{Lu}/u.test(base) ? "'" : '';
  if (wanted === 'dat') return base + link + (endsInVowel ? 'y' : '') + a;
  return base + link + ('fstkçşhp'.includes(lower.at(-1) ?? '') ? 't' : 'd') + a;
}

function drillFindings(item: ExerciseItem): string[] {
  const base = item.type === 'form' ? item.lemma : item.type === 'gap' ? item.cue : undefined;
  if (base === undefined || !item.wrong.some((entry) => DRILL_TAGS.has(entry.tag))) return [];
  const wanted = item.wrong.some((entry) => entry.tag === 'tr.case.dat-for-loc') ? 'loc' : 'dat';
  const right = turkishEnding(base, wanted);
  const stem = wanted === 'dat' && right.length === base.length + 2 + (right.includes("'") && !base.includes("'") ? 1 : 0);
  const expected = new Map([
    ['tr.case.loc-for-dat', turkishEnding(base, 'loc')],
    ['tr.case.dat-for-loc', turkishEnding(base, 'dat')],
    ['tr.harmony.two', turkishEnding(base, wanted, true)],
    ['tr.case.missing-dat', base],
    ['tr.buffer.y', stem ? right.slice(0, -2) + right.slice(-1) : `${right.slice(0, -1)}y${right.slice(-1)}`],
    ['tr.loc.consonant', right.replace(/t(.)$/u, 'd$1')],
  ]);
  const key = item.accepted[0] === right ? [] : [`key ${item.accepted[0]}, the rule gives ${right}`];
  const wrongs = item.wrong
    .filter((entry) => expected.get(entry.tag) !== entry.answer)
    .map((entry) => `${entry.answer} is not the form for ${entry.tag} (${expected.get(entry.tag)})`);
  return [...key, ...wrongs];
}

export function checkTurkishDrill(items: readonly PlacedItem[], into: Finding[]): void {
  for (const { file, item, lang, isTarget } of items) {
    if (lang !== 'tr' || !isTarget) continue;
    for (const message of drillFindings(item)) collector('forms', file, into)(item.id, message);
  }
}

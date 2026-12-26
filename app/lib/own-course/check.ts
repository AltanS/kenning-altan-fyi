/**
 * What code can prove about an exercise of an own course, with the checker that the learner gets.
 * It runs on the device after each answer of a model, and on the server before a shared course is stored.
 */
import type { Lang } from '#app/lib/lang';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { expand } from '#app/lib/tutor/check/expand';
import { normalise } from '#app/lib/tutor/check/normalise';
import { GAP_MARK, type ExerciseItem, type Other, type Wrong } from '#app/lib/tutor/types';
import type { ItemDraft } from './draft';

const MAX_WORDS = 14;
const NO_FORMS: ReadonlySet<string> = new Set();

/** The exercise as the lesson player and the checker know it. */
export function toExercise({ id, item, explainIn }: { id: string; item: ItemDraft; explainIn: 'en' | 'de' }): ExerciseItem {
  const wrong: Wrong[] = item.wrong.map((entry) => ({ answer: entry.answer, tag: entry.mistake }));
  const why = item.why === null ? undefined : { en: item.why, de: item.why };
  const other: Other[] = item.other.map((entry) => ({ answer: entry.answer, says: { en: entry.says, de: entry.says } }));
  const { before } = item;
  const base = {
    id,
    gloss: { [explainIn]: item.meaning },
    wrong,
    other,
    why,
    before: before === null ? undefined : { who: before.who, text: before.text, meaning: { en: before.meaning, de: before.meaning } },
  };
  switch (item.type) {
    case 'choose':
      return { ...base, type: 'choose', sentence: item.sentence, accepted: [item.answer], cue: item.hint ?? undefined };
    case 'gap':
      return { ...base, type: 'gap', sentence: item.sentence, accepted: item.answers, cue: item.hint ?? undefined };
    case 'order':
      return { ...base, type: 'order', tokens: item.chips, accepted: item.answers };
    case 'translate':
      return { ...base, type: 'translate', accepted: item.answers };
  }
}

function sortedWords(text: string, lang: Lang): string {
  return normalise(text, lang).split(' ').toSorted().join(' ');
}

function structureFaults(exercise: ExerciseItem, lang: Lang): string[] {
  const faults: string[] = [];
  if (exercise.accepted.length === 0) faults.push('it has no right answer');
  if (exercise.type === 'choose' && (exercise.wrong.length < 2 || exercise.wrong.length > 3)) faults.push(`"choose" needs 2 or 3 wrong options, it has ${exercise.wrong.length}`);
  if (exercise.type === 'gap' || exercise.type === 'choose') {
    if (exercise.sentence.split(GAP_MARK).length !== 2) faults.push('the sentence does not have exactly one ___');
    if (exercise.sentence.split(/\s+/).length > MAX_WORDS) faults.push(`the sentence has more than ${MAX_WORDS} words`);
  }
  if (exercise.type === 'order') {
    const chips = sortedWords(exercise.tokens.join(' '), lang);
    const patterns = [...exercise.accepted, ...[...exercise.wrong, ...(exercise.other ?? [])].map((entry) => entry.answer)];
    for (const answer of patterns.flatMap((pattern) => expand(pattern, lang))) {
      if (sortedWords(answer, lang) !== chips) faults.push(`the chips do not make "${answer}"`);
    }
  }
  return faults;
}

/** Every fault in plain words. The same words go back to the model that wrote the exercise. */
export function faultsOf({ exercise, lang, mistakes }: { exercise: ExerciseItem; lang: Lang; mistakes: readonly string[] }): string[] {
  const faults = structureFaults(exercise, lang);
  const context = { lang, knownForms: NO_FORMS, nudged: true };
  for (const key of exercise.accepted.flatMap((pattern) => expand(pattern, lang))) {
    const result = checkItem(exercise, key, context);
    if (result.kind !== 'verdict' || result.verdict.kind !== 'correct') faults.push(`the app does not accept the right answer "${key}"`);
  }
  for (const entry of exercise.wrong) {
    if (!mistakes.includes(entry.tag)) faults.push(`the mistake "${entry.tag}" is not in the list of mistakes`);
    for (const answer of expand(entry.answer, lang)) {
      const result = checkItem(exercise, answer, context);
      if (result.kind !== 'verdict' || result.verdict.kind !== 'miss') faults.push(`the wrong answer "${answer}" counts as right, it is too close to a right one`);
    }
  }
  for (const answer of (exercise.other ?? []).flatMap((entry) => expand(entry.answer, lang))) {
    const result = checkItem(exercise, answer, context);
    if (result.kind !== 'nudge' || !(result.reason instanceof Object)) faults.push(`the "other" answer "${answer}" counts as right, it is too close to a right one`);
  }
  return faults;
}

/** True when any answer of the solver, not only the first, is one of the named wrong answers. */
export function isNamedWrong({ exercise, answers, lang }: { exercise: ExerciseItem; answers: readonly string[]; lang: Lang }): boolean {
  return answers.some((answer) => {
    const result = checkItem(exercise, answer, { lang, knownForms: NO_FORMS, nudged: true });
    return result.kind === 'verdict' && result.verdict.kind === 'miss' && result.verdict.errorTag !== null;
  });
}

/** True when the first answer of a solver, who saw no key, is one that the app accepts. */
export function isSolved({ exercise, answers, lang }: { exercise: ExerciseItem; answers: readonly string[]; lang: Lang }): boolean {
  const [first] = answers;
  if (first === undefined) return false;
  const result = checkItem(exercise, first, { lang, knownForms: NO_FORMS, nudged: true });
  return result.kind === 'verdict' && result.verdict.kind === 'correct';
}

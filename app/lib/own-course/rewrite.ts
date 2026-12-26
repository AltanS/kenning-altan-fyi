/** Writing one part of a saved course again. Its id stays, its exercises are new, and the course counts one up. */
import { fitCourse, withOwnMistakeIds } from './assemble';
import type { PlanDraft } from './draft';
import type { OwnCourse, OwnPart } from './format';

/** The course as the plan that the writer of a part reads. */
export function planOf(course: OwnCourse): PlanDraft {
  const { title, goal, name, level, assumes, notHere, tags, rough, parts } = course;
  return {
    answer: 'course',
    reply: null,
    choices: null,
    title,
    goal,
    name,
    level,
    assumes,
    notHere,
    tags,
    rough,
    parts: parts.map((part) => ({ title: part.title, goal: part.goal, teaches: part.rule.short, leavesOut: 'What the other parts teach.', scene: '' })),
  };
}

/** Model names as the file takes them: each once, in at most 100 letters. */
export function joinNames(names: readonly string[]): string {
  const unique = [...new Set(names.flatMap((name) => name.split(', ')))];
  while (unique.length > 1 && unique.join(', ').length > 100) unique.pop();
  return unique.join(', ').slice(0, 100);
}

export interface Rewritten {
  part: OwnPart;
  solvedBlind: number;
  changed: number;
  dropped: number;
  keptAgainst: number;
  /** Only the last part writes one. */
  dialogue: OwnCourse['dialogue'];
  advanced: readonly string[];
  fast: readonly string[];
}

export function withNewPart(course: OwnCourse, index: number, rewritten: Rewritten): OwnCourse | null {
  const { part, solvedBlind, changed, dropped, keptAgainst, dialogue, advanced, fast } = rewritten;
  const old = course.parts[index];
  if (old === undefined) return null;
  return fitCourse({
    ...course,
    version: course.version + 1,
    parts: withOwnMistakeIds(course.parts.with(index, { ...part, id: old.id })),
    dialogue: dialogue ?? course.dialogue,
    madeBy: {
      ...course.madeBy,
      advanced: joinNames([course.madeBy.advanced, ...advanced]),
      fast: joinNames([...(course.madeBy.fast === null ? [] : [course.madeBy.fast]), ...fast]) || null,
    },
    checked: {
      // The file does not say which part the count came from, so it takes off the most that the old one can have had.
      solvedBlind: Math.max(0, course.checked.solvedBlind - old.items.length) + solvedBlind,
      changed: course.checked.changed + changed,
      dropped: course.checked.dropped + dropped,
      keptAgainst: course.checked.keptAgainst + keptAgainst,
      checks: course.checked.checks.includes('solved') ? course.checked.checks : [...course.checked.checks, 'solved'],
    },
  });
}

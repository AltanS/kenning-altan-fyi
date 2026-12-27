/** Writing one part of a saved course again. Its id stays, its exercises are new, and the course counts one up. */
import { fitCourse, withOwnMistakeIds } from './assemble';
import type { PlanDraft } from './draft';
import { CHECKS, type OwnCheck, type OwnCourse, type OwnPart, type Writer } from './format';
import { joinWriters } from './writers';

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

export interface Rewritten {
  part: OwnPart;
  solvedBlind: number;
  changed: number;
  dropped: number;
  keptAgainst: number;
  /** Only the last part writes one. */
  dialogue: OwnCourse['dialogue'];
  advanced: readonly Writer[];
  fast: readonly Writer[];
  /** The checks that ran to their end in this part. */
  checks: readonly OwnCheck[];
  isUnfinished: boolean;
}

export function withNewPart(course: OwnCourse, index: number, rewritten: Rewritten): OwnCourse | null {
  const { part, solvedBlind, changed, dropped, keptAgainst, dialogue, advanced, fast, checks, isUnfinished } = rewritten;
  const old = course.parts[index];
  if (old === undefined) return null;
  return fitCourse({
    ...course,
    version: course.version + 1,
    parts: withOwnMistakeIds(course.parts.with(index, { ...part, id: old.id })),
    dialogue: dialogue ?? course.dialogue,
    madeBy: {
      ...course.madeBy,
      advanced: joinWriters([course.madeBy.advanced, ...advanced]) ?? course.madeBy.advanced,
      fast: joinWriters([...(course.madeBy.fast === null ? [] : [course.madeBy.fast]), ...fast]),
    },
    checked: {
      // The file does not say which part the count came from, so it takes off the most that the old one can have had.
      solvedBlind: Math.max(0, course.checked.solvedBlind - old.items.length) + solvedBlind,
      changed: course.checked.changed + changed,
      dropped: course.checked.dropped + dropped,
      keptAgainst: course.checked.keptAgainst + keptAgainst,
      checks: CHECKS.filter((name) => {
        const isNew = checks.includes(name);
        const isOfOthers = course.parts.length > 1 && course.checked.checks.includes(name);
        // One solved part is enough for "solved". Of every other check a course says one thing for all its parts.
        return name === 'solved' ? isNew || isOfOthers : isNew && (isOfOthers || course.parts.length === 1);
      }),
      unfinished: [...course.checked.unfinished.filter((id) => id !== old.id), ...(isUnfinished ? [old.id] : [])],
    },
  });
}

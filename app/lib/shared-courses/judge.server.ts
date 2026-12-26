/**
 * What the server proves about a course before it stores one. The sender is not trusted: the device ran the same
 * checks, but a request does not have to come from our app.
 *
 * THE WORK IS BOUNDED BEFORE IT IS DONE. The checker compares every right and wrong answer with every other one,
 * so its cost grows with the square of their number, and an answer such as "[a|b] [c|d] [e|f]" stands for many. A
 * small body that is written for it would keep the server busy for minutes. So an exercise has a limit on its
 * answers, and other requests get their turn between two exercises.
 */
import { createHash } from 'node:crypto';
import { setImmediate as othersFirst } from 'node:timers/promises';

import type { JsonValue } from '#app/lib/json';
import type { Lang } from '#app/lib/lang';
import { faultsOf, toExercise } from '#app/lib/own-course/check';
import type { ItemDraft } from '#app/lib/own-course/draft';
import { OWN_COURSE_BYTES, ownCourseSchema, type OwnCourse, type OwnItem, type OwnPart } from '#app/lib/own-course/format';
import { COURSE_LIMITS, type CourseFault } from '#app/lib/shared-courses/contract';
import { expand } from '#app/lib/tutor/check/expand';

/**
 * Answers written out, right and wrong together. In the courses of the first trials an exercise had 39 at most and
 * a whole course 310. At these limits a check takes about two seconds.
 */
const ANSWERS = { exercise: 64, course: 700 } as const;
/** One for every exercise that a course can have. */
const FAULTS_SENT = 64;

export type Judged =
  | { ok: true; course: OwnCourse; bytes: number; contentHash: string }
  | { ok: false; error: 'invalid-course' | 'course-too-large'; faults: CourseFault[] };

/** The course as it will be stored, or why it will not be. */
export async function judgeCourse(sent: JsonValue): Promise<Judged> {
  const read = ownCourseSchema.safeParse(sent);
  if (!read.success) return invalid(read.error.issues.map((issue) => ({ at: issue.path.join('.'), says: issue.message })));

  // Only the owner of the server says that a person has read a course. A sender may not.
  const course: OwnCourse = { ...read.data, checked: { ...read.data.checked, readBy: null } };
  const text = JSON.stringify(course);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > OWN_COURSE_BYTES) return { ok: false, error: 'course-too-large', faults: [] };

  const outside = [...storageFaults({ course, text }), ...idFaults(course)];
  if (outside.length > 0) return invalid(outside);

  const tooMany = answerFaults(course);
  if (tooMany.length > 0) return invalid(tooMany);

  const { faults } = await checkExercises(course);
  if (faults.length > 0) return invalid(faults);
  return { ok: true, course, bytes, contentHash: contentHash(course) };
}

function invalid(faults: CourseFault[]): Judged {
  return { ok: false, error: 'invalid-course', faults: faults.slice(0, FAULTS_SENT) };
}

/** What the schema lets through and Postgres does not take. */
function storageFaults({ course, text }: { course: OwnCourse; text: string }): CourseFault[] {
  const faults: CourseFault[] = [];
  if (course.version > COURSE_LIMITS.version) faults.push({ at: 'version', says: `it is above ${COURSE_LIMITS.version}` });
  // JSON.stringify writes half of a surrogate pair as an escape, and jsonb refuses it.
  if (/(?<!\\)(?:\\\\)*\\ud[89a-f][0-9a-f]{2}/.test(text)) faults.push({ at: '', says: 'it holds half of a character' });
  return faults;
}

/** An id that stands twice would give the answers of a learner to the wrong exercise. */
function idFaults(course: OwnCourse): CourseFault[] {
  return [
    ...repeated(course.parts.map((part) => part.id), 'part'),
    ...repeated(course.parts.flatMap((part) => part.items.map((item) => item.id)), 'exercise'),
    ...course.parts.flatMap((part) => repeated(part.mistakes.map((mistake) => mistake.id), 'mistake')),
  ];
}

function repeated(ids: readonly string[], what: string): CourseFault[] {
  return ids.filter((id, place) => ids.indexOf(id) !== place).map((id) => ({ at: id, says: `this ${what} id stands there twice` }));
}

/** Counted first, because counting is cheap and checking is not. */
function answerFaults({ parts, lang }: OwnCourse): CourseFault[] {
  const faults: CourseFault[] = [];
  let inCourse = 0;
  for (const item of parts.flatMap((part) => part.items)) {
    const written = writtenOut(item, lang);
    if (written > ANSWERS.exercise) faults.push({ at: item.id, says: `its answers stand for more than ${ANSWERS.exercise} texts` });
    inCourse += written;
  }
  if (inCourse > ANSWERS.course) faults.push({ at: '', says: `the answers of all exercises stand for more than ${ANSWERS.course} texts` });
  return faults;
}

function writtenOut(item: OwnItem, lang: Lang): number {
  try {
    const patterns = [...item.answers, ...item.wrong.map((wrong) => wrong.answer)];
    return patterns.reduce((sum, pattern) => sum + expand(pattern, lang).length, 0);
  } catch {
    // `expand` throws when one single answer stands for too many. It has no other reason to.
    return Number.POSITIVE_INFINITY;
  }
}

export interface ExerciseCheck {
  total: number;
  /** The first fault of every exercise that has one. */
  faults: CourseFault[];
}

/** What the checker of the app says about every exercise. Also for a course that is stored: the checker can change. */
export async function checkExercises(course: OwnCourse): Promise<ExerciseCheck> {
  const faults: CourseFault[] = [];
  let total = 0;
  for (const part of course.parts) {
    for (const item of part.items) {
      await othersFirst();
      const [says] = faultsOfItem({ course, part, item });
      if (says !== undefined) faults.push({ at: item.id, says });
      total += 1;
    }
  }
  return { total, faults };
}

function faultsOfItem({ course, part, item }: { course: OwnCourse; part: OwnPart; item: OwnItem }): string[] {
  const { lang, explainIn } = course;
  const exercise = toExercise({ id: item.id, item: toDraft(item), explainIn });
  return faultsOf({ exercise, lang, mistakes: part.mistakes.map((mistake) => mistake.id) });
}

/** The one difference between a stored exercise and what `toExercise` takes: "choose" has one answer, not a list. */
function toDraft(item: OwnItem): ItemDraft {
  if (item.type !== 'choose') return item;
  const [answer = ''] = item.answers;
  const { type, sentence, hint, situation, meaning, wrong, why } = item;
  return { type, sentence, hint, situation, meaning, wrong, why, answer };
}

/** The same for the same course under another id, from another day or by another model. */
function contentHash({ lang, explainIn, level, title, goal, name, assumes, parts }: OwnCourse): string {
  return createHash('sha256')
    .update(JSON.stringify([lang, explainIn, level, title, goal, name, assumes, parts]))
    .digest('base64url');
}

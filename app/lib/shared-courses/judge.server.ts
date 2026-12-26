/**
 * What the server proves about a course before it stores one. The sender is not trusted: the device ran the same
 * checks, but a request does not have to come from our app.
 *
 * THE WORK IS BOUNDED BEFORE IT IS DONE. The checker compares every right and wrong answer with every other one, so
 * `ownCourseSchema` counts the answers written out before anything is checked. A course at all limits still takes
 * seconds, so other requests get their turn between two answers.
 */
import { createHash } from 'node:crypto';
import { setImmediate as othersFirst } from 'node:timers/promises';

import type { JsonValue } from '#app/lib/json';
import { faultSteps, toExercise } from '#app/lib/own-course/check';
import type { ItemDraft } from '#app/lib/own-course/draft';
import { OWN_COURSE_BYTES, ownCourseSchema, type OwnCourse, type OwnItem, type OwnPart } from '#app/lib/own-course/format';
import { COURSE_LIMITS, type CourseFault } from '#app/lib/shared-courses/contract';

/** One for every exercise that a course can have. */
const FAULTS_SENT = 64;

export type Judged =
  | { ok: true; course: OwnCourse; bytes: number; contentHash: string }
  | { ok: false; error: 'invalid-course' | 'course-too-large'; faults: CourseFault[] };

/** The course as it will be stored, or why it will not be. */
export async function judgeCourse(sent: JsonValue): Promise<Judged> {
  const read = ownCourseSchema.safeParse(sent);
  if (!read.success) return invalid(read.error.issues.map((issue) => ({ at: issue.path.join('.'), says: issue.message })));

  const course: OwnCourse = read.data;
  const text = JSON.stringify(course);
  const bytes = Buffer.byteLength(text, 'utf8');
  if (bytes > OWN_COURSE_BYTES) return { ok: false, error: 'course-too-large', faults: [] };

  const outside = storageFaults({ course, text });
  if (outside.length > 0) return invalid(outside);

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
      const [says] = await faultsOfItem({ course, part, item });
      if (says !== undefined) faults.push({ at: item.id, says });
      total += 1;
    }
  }
  return { total, faults };
}

async function faultsOfItem({ course, part, item }: { course: OwnCourse; part: OwnPart; item: OwnItem }): Promise<string[]> {
  const { lang, explainIn } = course;
  const exercise = toExercise({ id: item.id, item: toDraft(item), explainIn });
  const steps = faultSteps({ exercise, lang, mistakes: part.mistakes.map((mistake) => mistake.id) });
  let step = steps.next();
  while (step.done !== true) {
    await othersFirst();
    step = steps.next();
  }
  return step.value;
}

/** The one difference between a stored exercise and what `toExercise` takes: "choose" has one answer, not a list. */
function toDraft(item: OwnItem): ItemDraft {
  if (item.type !== 'choose') return item;
  const [answer = ''] = item.answers;
  const { type, sentence, hint, before, situation, meaning, wrong, other, why } = item;
  return { type, sentence, hint, before, situation, meaning, wrong, other, why, answer };
}

/** The same for the same course under another id, from another day or by another model. */
function contentHash({ lang, explainIn, level, title, goal, name, assumes, tags, notHere, rough, parts, dialogue }: OwnCourse): string {
  return createHash('sha256')
    .update(JSON.stringify([lang, explainIn, level, title, goal, name, assumes, tags, notHere, rough, parts, dialogue]))
    .digest('base64url');
}

/** Whole courses, for the tests of the store, the shelf and the plan. */
import { toOwnItem } from '#app/lib/own-course/assemble';
import { courseRowId, type CourseOrigin } from '#app/lib/own-course/course-row';
import { ownCourseSchema, type OwnCourse, type OwnItem, type OwnPart } from '#app/lib/own-course/format';
import type { DocumentRow } from '#app/lib/store/ports';
import { NOW } from '../store/fixtures';
import { item, PART } from './fixtures';

export const COURSE_ID = 'abcdefgh12345678';

const PLACES = ['Ankara', 'İzmir', 'Bursa', 'Konya', 'Adana', 'Mersin', 'Sivas', 'Kars'];

/** The exercise ids are "p1.1" to "p1.8". */
export function aPart(id: string, fields: Partial<OwnPart> = {}): OwnPart {
  return {
    id,
    title: `Part ${id}`,
    goal: 'Say where you are.',
    rule: PART.rule,
    mistakes: PART.mistakes,
    words: [],
    items: PLACES.map((place, index) => toOwnItem(`${id}.${index + 1}`, item(place))),
    dialogue: null,
    ...fields,
  };
}

/** Turkish, explained in English, with one part, in its first version. */
export function aCourse(fields: Partial<OwnCourse> = {}): OwnCourse {
  return ownCourseSchema.parse({
    schema: 1,
    kind: 'own-course',
    id: COURSE_ID,
    version: 1,
    lang: 'tr',
    explainIn: 'en',
    level: 'A1',
    title: 'Where something is',
    goal: 'Say where a thing is.',
    name: 'locative',
    assumes: [],
    parts: [aPart('p1')],
    madeBy: { advanced: 'a/writer', fast: 'b/solver', promptVersion: 1, day: '2026-12-26' },
    checked: { solvedBlind: 8, changed: 0, dropped: 0, readBy: null },
    ...fields,
  });
}

export function aCourseRow(course: OwnCourse, origin: CourseOrigin = { from: 'made' }): DocumentRow {
  const { id, title, lang, explainIn } = course;
  return { id: courseRowId(id), kind: 'own-course', at: NOW, title, from: lang, to: explainIn, body: course, origin };
}

export function bytesOf(course: OwnCourse): number {
  return new TextEncoder().encode(JSON.stringify(course)).length;
}

function longItem(index: number): OwnItem {
  return { ...toOwnItem(`x.${index}`, item('Ankara')), meaning: 'm'.repeat(200), why: 'w'.repeat(200), situation: 's'.repeat(240) };
}

/** A course that the schema takes, with exactly this size. For sizes around the limit of 60,000. */
export function courseOfBytes(bytes: number): OwnCourse {
  const parts = ['p1', 'p2', 'p3', 'p4'].map((id) => {
    const words = Array.from({ length: 16 }, () => ({ word: 'w', meaning: 'm' }));
    return aPart(id, { items: Array.from({ length: 16 }, (_none, index) => longItem(index)), words });
  });
  const course = aCourse({ parts });
  let missing = bytes - bytesOf(course);
  for (const word of course.parts.flatMap((part) => part.words)) {
    const more = Math.min(119, missing);
    word.meaning += 'm'.repeat(more);
    missing -= more;
  }
  if (missing !== 0) throw new Error(`The fixture cannot make a course of ${bytes} bytes.`);
  return ownCourseSchema.parse(course);
}

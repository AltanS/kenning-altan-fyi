/** Whole courses, for the tests of the store, the shelf and the plan. */
import { toOwnItem } from '#app/lib/own-course/assemble';
import type { ItemDraft } from '#app/lib/own-course/draft';
import { courseRowId, type CourseOrigin } from '#app/lib/own-course/course-row';
import { ownCourseSchema, type OwnCourse, type OwnItem, type OwnPart } from '#app/lib/own-course/format';
import type { DocumentRow } from '#app/lib/store/ports';
import { NOW } from '../store/fixtures';
import { item, PART } from './fixtures';

export const COURSE_ID = 'abcdefgh12345678';

const PLACES = ['Ankara', 'İzmir', 'Bursa', 'Konya', 'Adana', 'Mersin', 'Sivas', 'Kars'];

function mistaken(draft: ItemDraft, part: string): ItemDraft {
  if (part === 'p1') return draft;
  return { ...draft, wrong: draft.wrong.map(({ answer, mistake }) => ({ answer, mistake: `${mistake}-${part}` })) };
}

/** The exercise ids are "p1ex01" to "p1ex08" for the part "p1". */
export function aPart(id: string, fields: Partial<OwnPart> = {}): OwnPart {
  return {
    id,
    title: `Part ${id}`,
    goal: 'Say where you are.',
    rule: PART.rule,
    // The ids of mistakes are unique in a course.
    mistakes: PART.mistakes.map((mistake) => Object.assign({}, mistake, { id: id === 'p1' ? mistake.id : `${mistake.id}-${id}` })),
    words: [],
    items: PLACES.map((place, index) => toOwnItem(`${id}ex0${index + 1}`, mistaken(item(place), id))),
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
    tags: [],
    notHere: '',
    rough: false,
    from: null,
    parts: [aPart('p1')],
    dialogue: null,
    madeBy: { advanced: { via: 'openrouter', model: 'a/writer' }, fast: { via: 'openrouter', model: 'b/solver' }, how: 'run', promptVersion: 1, day: '2026-12-26' },
    checked: { solvedBlind: 8, changed: 0, dropped: 0, checks: ['code', 'solved'], keptAgainst: 0 },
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

function longItem(part: string, index: number): OwnItem {
  return { ...toOwnItem(`${part}ex${String(index).padStart(2, '0')}`, mistaken(item('Ankara'), part)), meaning: 'm'.repeat(200), why: 'w'.repeat(200), situation: 's'.repeat(240) };
}

/** A course that the schema takes, with exactly this size. For sizes around the limit of 60,000. */
export function courseOfBytes(bytes: number): OwnCourse {
  const parts = ['p1', 'p2', 'p3', 'p4'].map((id) => {
    const words = Array.from({ length: 16 }, () => ({ word: 'w', meaning: 'm' }));
    return aPart(id, { items: Array.from({ length: 16 }, (_none, index) => longItem(id, index)), words });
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

/**
 * The one place where a finished course leaves the maker's screen for the shelf of the reader.
 *
 * Resolves when the course is saved for good: the run is discarded right after, so a save that only started
 * would lose a paid course. Throws when it could not save, and the run then stays.
 */
import { appStore } from '#app/lib/store/app-store';
import { isSameValue } from '#app/lib/store/same-value';
import { fitCourse, withOwnMistakeIds } from './assemble';
import type { CourseOrigin } from './course-row';
import type { OwnCourse, OwnPart } from './format';
import { createShelf, type Shelf } from './shelf';

export type SaveMade = (course: OwnCourse) => Promise<void>;

const ORIGINS = { run: 'made', paste: 'pasted', file: 'file' } as const satisfies Record<OwnCourse['madeBy']['how'], CourseOrigin['from']>;

export function createSaveMade(shelf: Pick<Shelf, 'get' | 'save' | 'replace'>): SaveMade {
  return async (course) => {
    const saved = await shelf.save({ course, origin: { from: ORIGINS[course.madeBy.how] } });
    if (saved === 'added') return;
    // Also for a course by hand: it still comes from where it came from.
    if (saved === 'older-version-here') return shelf.replace({ course });
    const here = await shelf.get(course.id);
    const joined = here === null ? null : withNewParts(here.course, course);
    if (joined !== null) await shelf.replace({ course: joined });
  };
}

export const saveMade: SaveMade = (course) => createSaveMade(createShelf({ store: appStore }))(course);

/**
 * The learner took an exercise out while a part was written again. So the course here has the version of the new one
 * or a later one, and both have something to keep: the new part, and the other parts as they are here.
 *
 * null when the course here has everything already, as after a save that was not followed by its "discard".
 */
function withNewParts(here: OwnCourse, made: OwnCourse): OwnCourse | null {
  if (isSameValue(here, made)) return null;
  const parts = made.parts.map((part) => partHere(here, part) ?? part);
  if (parts.length === here.parts.length && parts.every((part, index) => part === here.parts[index])) return null;
  const joined = fitCourse({ ...made, version: here.version + 1, parts: withOwnMistakeIds(parts) });
  if (joined === null) throw new Error('The course with the new part is too large.');
  return joined;
}

/** The part as it is here, unless it was written again: then no exercise of it is an old one. */
function partHere(here: OwnCourse, made: OwnPart): OwnPart | undefined {
  const ids = new Set(made.items.map((item) => item.id));
  return here.parts.find((part) => part.id === made.id && part.items.some((item) => ids.has(item.id)));
}

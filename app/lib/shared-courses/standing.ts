/** A course of the community beside what the learner has, and what adding it does. The list and the page both ask here. */
import { contentHash, copyId, type CourseMark } from '#app/lib/own-course/copy';
import { originOfOwn, type CourseOrigin } from '#app/lib/own-course/course-row';
import type { OwnCourse } from '#app/lib/own-course/format';
import type { Saved, Shelf, ShelfCourse } from '#app/lib/own-course/shelf';
import { hereOf } from './course-facts';

export type Standing =
  | { kind: 'absent' }
  /** On this device, or a newer version of it is. The id is another one when it is here as a copy. */
  | { kind: 'here'; id: string }
  | { kind: 'older'; local: ShelfCourse }
  /** The same version is here with other content. */
  | { kind: 'other' };

export async function standingOf(shelf: Pick<Shelf, 'get'>, offered: CourseMark): Promise<Standing> {
  const local = await shelf.get(offered.id);
  if (local === null) return { kind: 'absent' };
  const { course } = local;
  if (hereOf({ local: course.version, offered: offered.version }) === 'older') return { kind: 'older', local };
  if (course.version > offered.version || contentHash(course) === offered.contentHash) return { kind: 'here', id: course.id };
  const id = copyId(offered);
  return (await shelf.get(id)) === null ? { kind: 'other' } : { kind: 'here', id };
}

export interface CardStanding {
  id: string;
  kind: Standing['kind'];
}

/** For the lines of the list. A course that only a newer app can read is not in the answer. */
export async function standingsOf(shelf: Pick<Shelf, 'get' | 'list'>, cards: readonly CourseMark[]): Promise<CardStanding[]> {
  const { courses } = await shelf.list();
  const readable = new Set(courses.map(({ id }) => id));
  const here = cards.filter(({ id }) => readable.has(id));
  return Promise.all(here.map(async (card) => ({ id: card.id, kind: (await standingOf(shelf, card)).kind })));
}

export interface TakeCourse {
  shelf: Pick<Shelf, 'save' | 'replace'>;
  course: OwnCourse;
  standing: Standing;
  /** The account that reads this shared it itself. */
  isOwn: boolean;
}

/**
 * Puts the course on the shelf, or in the place of the older one here. A course here from elsewhere keeps its origin.
 * A course that the reader shared comes back as their own, also as a copy, so they can go on with it.
 */
export async function takeCourse({ shelf, course, standing, isOwn }: TakeCourse): Promise<Saved> {
  const origin: CourseOrigin = isOwn ? originOfOwn(course) : { from: 'community', version: course.version };
  if (standing.kind !== 'older') return (await shelf.save({ course, origin })).saved;
  const isFromCommunity = standing.local.origin.from === 'community';
  await shelf.replace({ course, origin: isFromCommunity ? origin : standing.local.origin });
  return 'added';
}

/** A course of the community beside what the learner has, and what adding it does. */
import { copyOf, isSameCourse } from '#app/lib/own-course/copy';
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

export async function standingOf(shelf: Pick<Shelf, 'get'>, course: OwnCourse): Promise<Standing> {
  const local = await shelf.get(course.id);
  if (local === null) return { kind: 'absent' };
  if (hereOf({ local: local.course.version, offered: course.version }) === 'older') return { kind: 'older', local };
  if (local.course.version > course.version || isSameCourse(local.course, course)) return { kind: 'here', id: course.id };
  const { id } = copyOf(course);
  return (await shelf.get(id)) === null ? { kind: 'other' } : { kind: 'here', id };
}

export interface TakeCourse {
  shelf: Pick<Shelf, 'save' | 'replace'>;
  course: OwnCourse;
  standing: Standing;
}

/** Puts the course on the shelf, or in the place of the older one here. A course here from elsewhere keeps its origin. */
export async function takeCourse({ shelf, course, standing }: TakeCourse): Promise<Saved> {
  const origin = { from: 'community', version: course.version } as const;
  if (standing.kind !== 'older') return (await shelf.save({ course, origin })).saved;
  const isFromCommunity = standing.local.origin.from === 'community';
  await shelf.replace({ course, origin: isFromCommunity ? origin : standing.local.origin });
  return 'added';
}

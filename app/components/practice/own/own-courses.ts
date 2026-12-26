/** The own courses of one language, as the plan and the lesson screens read them. */
import { ownPartOf } from '#app/lib/tutor/plan/item-key';
import { createShelf, type ShelfCourse, type ShelfDeps } from '#app/lib/own-course/shelf';
import { toUnit } from '#app/lib/own-course/to-unit';
import type { ErrorTag, Unit } from '#app/lib/tutor/types';
import type { Lang } from '#app/lib/lang';
import type { LearnerSetup } from '../learner/learner-setup';

export interface OwnCourses {
  units: readonly Unit[];
  /** The named mistakes of all parts. */
  tags: readonly ErrorTag[];
  /** By the id of the course. */
  courses: ReadonlyMap<string, ShelfCourse>;
}

export const NO_OWN_COURSES: OwnCourses = { units: [], tags: [], courses: new Map() };

/** The newest course first, and the parts of each one in their order. */
export async function readOwnCourses(store: ShelfDeps['store'], lang: Lang): Promise<OwnCourses> {
  const shelf = createShelf({ store });
  const { courses } = await shelf.list();
  const read = await Promise.all(courses.filter((entry) => entry.lang === lang).map(({ id }) => shelf.get(id)));
  const found = read.filter((entry) => entry !== null);
  const parts = found.flatMap(({ course }) => course.parts.map((part) => toUnit(course, part)));
  return {
    units: parts.map(({ unit }) => unit),
    tags: parts.flatMap(({ tags }) => tags),
    courses: new Map(found.map((entry) => [entry.course.id, entry])),
  };
}

/** The own course behind a unit. null for a unit of our courses. */
export function ownCourseOf({ courses }: OwnCourses, unit: Pick<Unit, 'id'> | null): ShelfCourse | null {
  const part = unit === null ? null : ownPartOf(unit.id);
  return part === null ? null : (courses.get(part.courseId) ?? null);
}

/** A course that somebody else shared. It is read and practised, and never changed here. */
export function isByOthers({ origin }: Pick<ShelfCourse, 'origin'>): boolean {
  return origin.from === 'community';
}

/** The same learner in an own course: it is written in one language, whatever language they read meanings in. */
export function setupForCourse<Setup extends Pick<LearnerSetup, 'glossLang'>>(
  setup: Setup,
  own: Pick<ShelfCourse, 'course'> | null,
): Setup {
  if (own === null) return setup;
  const { explainIn } = own.course;
  return { ...setup, explainIn, glossLang: explainIn };
}

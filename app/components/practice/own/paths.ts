/** The addresses of own courses. */
import { madeCoursePath as ownCoursePath } from '#app/lib/own-course/addresses';
import { ownPartOf } from '#app/lib/tutor/plan/item-key';

export { ownCoursePath };

export const SHARED_COURSES_PATH = '/practice/shared';

export function ownPartPath(courseId: string, partId: string): string {
  return `${ownCoursePath(courseId)}/${partId}`;
}

export function ownDialoguePath(courseId: string): string {
  return `${ownCoursePath(courseId)}/dialogue`;
}

/** Where the rule of a unit stands, of our course or of an own one. */
export function rulePath(unitId: string): string {
  const own = ownPartOf(unitId);
  return own === null ? `/practice/course/${unitId}` : ownPartPath(own.courseId, own.partId);
}

export function practisePath(unitId: string): string {
  return `/practice/session?unit=${unitId}`;
}

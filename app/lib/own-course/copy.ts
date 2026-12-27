/**
 * When the learner has one course twice.
 *
 * A course counts its own versions. So two devices that know nothing of each other can both write version 3, and
 * a file or the community can bring one more. One of them keeps the id, and with it the answers of the learner.
 * Each of the others becomes a course of its own, and its `from` names the old one.
 *
 * The new id is made out of the content. So all devices that see the two make the same copy, and whoever opens a
 * file twice finds the copy that is there.
 */
import { shortHash } from '#app/lib/store/short-hash';
import type { OwnCourse } from './format';

/**
 * What the learner reads and practises: not the number, and not how the course got here. Only for a course that
 * went through `ownCourseSchema`, because the database of the server mixes the order of the fields.
 */
function contentOf({ id: _id, version: _version, from: _from, madeBy: { how: _how, ...madeBy }, ...content }: OwnCourse): string {
  return JSON.stringify([content, madeBy]);
}

export function isSameCourse(one: OwnCourse, other: OwnCourse): boolean {
  return contentOf(one) === contentOf(other);
}

/** The name of one content of a course, for the list of what a version was made from. */
export function contentName(course: OwnCourse): string {
  return shortHash(contentOf(course));
}

function copyId(course: OwnCourse, { id, version }: NonNullable<OwnCourse['from']>): string {
  return shortHash(`${id} ${version} ${contentOf(course)}`);
}

export function copyOf(course: OwnCourse): OwnCourse {
  const from = { id: course.id, version: course.version };
  return { ...course, id: copyId(course, from), version: 1, from };
}

/** The course under the name that the community knows. It knows nothing of a copy that this app made. */
export function asShared(course: OwnCourse): OwnCourse {
  const { from } = course;
  return from !== null && course.id === copyId(course, from) ? { ...course, ...from } : course;
}

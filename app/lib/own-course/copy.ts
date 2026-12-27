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
import { sha256 } from '#app/lib/sha256';
import { shortHash } from '#app/lib/store/short-hash';
import type { OwnCourse } from './format';

/**
 * What the learner reads and practises: not the id and the number, not who wrote it and what was checked, and not
 * how the course got here. Only for a course that went through `ownCourseSchema`, because the database of the
 * server mixes the order of the fields.
 *
 * The server keeps the hash of this text beside every shared course. With another text here, all of them are wrong.
 */
function contentOf({ lang, explainIn, level, title, goal, name, assumes, tags, notHere, rough, parts, dialogue }: OwnCourse): string {
  return JSON.stringify([lang, explainIn, level, title, goal, name, assumes, tags, notHere, rough, parts, dialogue]);
}

/** The server finds the same content under another id with it, and a device compares it with the list of the community. */
export function contentHash(course: OwnCourse): string {
  return sha256(contentOf(course));
}

export function isSameCourse(one: OwnCourse, other: OwnCourse): boolean {
  return contentOf(one) === contentOf(other);
}

/** The name of one content of a course, for the list of what a version was made from. */
export function contentName(course: OwnCourse): string {
  return shortHash(contentOf(course));
}

/** One version of a course in short, as the list of the community names it. */
export interface CourseMark {
  id: string;
  version: number;
  contentHash: string;
}

export function markOf(course: OwnCourse): CourseMark {
  return { id: course.id, version: course.version, contentHash: contentHash(course) };
}

/** The id that the copy of this version has. */
export function copyId({ id, version, contentHash: hash }: CourseMark): string {
  return shortHash(`${id} ${version} ${hash}`);
}

export function copyOf(course: OwnCourse): OwnCourse {
  return { ...course, id: copyId(markOf(course)), version: 1, from: { id: course.id, version: course.version } };
}

/** The course under the name that the community knows. It knows nothing of a copy that this app made. */
export function asShared(course: OwnCourse): OwnCourse {
  const { from } = course;
  return from !== null && course.id === copyId({ ...from, contentHash: contentHash(course) }) ? { ...course, ...from } : course;
}

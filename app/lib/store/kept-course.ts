/**
 * No course is lost without a word.
 *
 * Of two rows of one course one keeps the place (course-versions.ts). The other one becomes a copy with an id of
 * its own (own-course/copy.ts), unless nothing is lost with it: the winner says the same, or was made from it, or
 * the loser stands in the community as it is.
 *
 * As with a text (kept-text.ts), every device that holds both rows finds this out by itself, and all of them make
 * the same row. The stamp is the one of the row that lost, so a copy that was deleted stays deleted.
 */
import { z } from 'zod';

import { contentName, copyOf, isSameCourse } from '#app/lib/own-course/copy';
import { courseOriginSchema, courseRowId, readCourse, type CourseRowFields } from '#app/lib/own-course/course-row';
import { OWN_COURSE_KIND, type OwnCourse } from '#app/lib/own-course/format';
import { versionLead } from './course-versions';
import { isLive, UNSENT, type LiveRow, type SavedRow } from './saved-row';

export interface Meeting<T extends CourseRowFields> {
  winner: SavedRow<CourseRowFields>;
  loser: SavedRow<T>;
}

/**
 * The course that would be lost, as a row of its own. null when there is none, against a deletion, and for a
 * course of a newer app: this build cannot give it another id, and the devices that wrote the two can.
 */
export function keptCourse<T extends CourseRowFields>({ winner, loser }: Meeting<T>): LiveRow<T> | null {
  if (!isLive(winner) || !isLive(loser)) return null;
  if (winner.kind !== OWN_COURSE_KIND || loser.kind !== OWN_COURSE_KIND) return null;
  const read = readCourse(loser.body ?? null);
  if (!read.ok) return null;
  const { course } = read;
  if (isSameCourseRow(winner, loser) || wasMadeFrom({ winner, course })) return null;
  if (versionLead(winner, loser) > 0 && isAsShared({ loser, course })) return null;
  const copy = copyOf(course);
  const next: LiveRow<T> = { ...loser, id: courseRowId(copy.id), body: copy, dirty: UNSENT };
  delete next.refused;
  return next;
}

/** Whatever their numbers are. False for two courses that this build cannot read. */
export function isSameCourseRow(one: CourseRowFields, other: CourseRowFields): boolean {
  const [left, right] = [readCourse(one.body ?? null), readCourse(other.body ?? null)];
  return left.ok && right.ok && isSameCourse(left.course, right.course);
}

const namesSchema = z.array(z.string()).catch([]);

function wasMadeFrom({ winner, course }: { winner: CourseRowFields; course: OwnCourse }): boolean {
  return namesSchema.parse(winner.before).includes(contentName(course));
}

/** Nobody changes a course of the community here, so this version can be had again there. */
function isAsShared({ loser, course }: { loser: CourseRowFields; course: OwnCourse }): boolean {
  const { data: origin } = courseOriginSchema.safeParse(loser.origin);
  return origin?.from === 'community' && origin.version === course.version;
}

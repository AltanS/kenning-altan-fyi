/**
 * One course as a file that the reader keeps or gives away. It holds the course and nothing else: not where it
 * came from, no answer of the learner, and not the wish.
 *
 * The export file of Settings is another one. It holds everything on this device, the courses among it.
 */
import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { readCourse, type ReadCourse } from './course-row';
import { OWN_COURSE_BYTES, type OwnCourse } from './format';

export interface CourseFile {
  name: string;
  text: string;
}

/** Somebody may have made the file easier to read. More than this is no spaces and line ends. */
const TEXT_MAX = 10 * OWN_COURSE_BYTES;

/** "kenning-course-Where-something-is.json" */
export function toCourseFile(course: OwnCourse): CourseFile {
  // Letters of every language stay. What a file system may not take, and every space, becomes one line.
  const title = course.title.replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, '-').replaceAll(/^-|-$/gu, '');
  return { name: `kenning-course-${title === '' ? course.id : title}.json`, text: JSON.stringify(course) };
}

/** Save what comes out with `shelf.save` and the origin `{ from: 'file' }`. */
export function readCourseFile(text: string): ReadCourse {
  if (text.length > TEXT_MAX) return { ok: false, refusal: 'too-large' };
  const read = readCourse(parsedJson(text));
  if (!read.ok) return read;
  // Only the owner of the server says that a person has read a course. Anybody can write it into a file.
  const { course } = read;
  return { ok: true, course: { ...course, checked: { ...course.checked, readBy: null } } };
}

/** null when it is no JSON, which is no course either. */
function parsedJson(text: string): JsonValue {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

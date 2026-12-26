/** A course from a file the reader opens. The same schema as everywhere, so a file can do no more than a paste. */
import { OWN_COURSE_BYTES, ownCourseSchema, type OwnCourse } from './format';

/** null for a file that is not a course. */
export function readCourseFile(text: string): OwnCourse | null {
  if (new TextEncoder().encode(text).length > OWN_COURSE_BYTES) return null;
  try {
    const read = ownCourseSchema.safeParse(JSON.parse(text));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

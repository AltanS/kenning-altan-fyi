/**
 * An own course as a row of the store. The device and the server judge it with this one file, wherever such a
 * row comes in: a save, a pull, a push, an export file, a row that an older build had to set aside.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';
import { OWN_COURSE_BYTES, OWN_COURSE_KIND, ownCourseSchema, type OwnCourse } from './format';

/**
 * Where the course on this device came from. A type and not an interface, because a row that holds one is JSON.
 * `version`: the one that was added. A newer one in the community is offered and never taken by itself.
 */
export type CourseOrigin = { from: 'made' | 'pasted' | 'file' } | { from: 'community'; version: number };

export const courseOriginSchema = z.discriminatedUnion('from', [
  z.object({ from: z.enum(['made', 'pasted', 'file']) }),
  z.object({ from: z.literal('community'), version: z.int().min(1) }),
]) satisfies z.ZodType<CourseOrigin>;

const ORIGINS = { run: 'made', paste: 'pasted', file: 'file' } as const satisfies Record<OwnCourse['madeBy']['how'], CourseOrigin['from']>;

/** Where a course of the learner's own came from, as the course says it. */
export function originOfOwn({ madeBy }: Pick<OwnCourse, 'madeBy'>): CourseOrigin {
  return { from: ORIGINS[madeBy.how] };
}

/** The same course has the same row on every device, so adding it twice makes one row. */
export function courseRowId(courseId: string): string {
  return `${OWN_COURSE_KIND}:${courseId}`;
}

export type CourseRefusal = 'invalid' | 'too-large';
export type ReadCourse = { ok: true; course: OwnCourse } | { ok: false; refusal: CourseRefusal };

/** The one way in for a course that this code did not make: its size, then `ownCourseSchema`. */
export function readCourse(value: JsonValue): ReadCourse {
  // First, because counting is cheap.
  if (new TextEncoder().encode(JSON.stringify(value)).length > OWN_COURSE_BYTES) return { ok: false, refusal: 'too-large' };
  const read = ownCourseSchema.safeParse(value);
  return read.success ? { ok: true, course: read.data } : { ok: false, refusal: 'invalid' };
}

/** What this file reads of a row. Every row of the store fits, also one of another collection. */
export interface CourseRowFields {
  id: string;
  kind?: JsonValue;
  title?: JsonValue;
  from?: JsonValue;
  to?: JsonValue;
  body?: JsonValue;
  origin?: JsonValue;
}

/**
 * Why nobody may store this row. null for a good one, and for every row that is no course.
 *
 * What stands outside must be what stands inside. A row under another id would be the same course twice, and a
 * list shows the title without opening the course.
 */
export function courseRowRefusal({ id, kind, title, from, to, body, origin }: CourseRowFields): CourseRefusal | null {
  if (kind !== OWN_COURSE_KIND) return null;
  const read = readCourse(body ?? null);
  if (!read.ok) return read.refusal;
  const { course } = read;
  const isNamedRight = id === courseRowId(course.id) && title === course.title;
  const isInItsLanguages = from === course.lang && to === course.explainIn;
  return isNamedRight && isInItsLanguages && courseOriginSchema.safeParse(origin).success ? null : 'invalid';
}

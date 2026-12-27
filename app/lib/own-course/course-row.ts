/**
 * An own course as a row of the store. The device and the server judge it with this one file, wherever such a
 * row comes in: a save, a pull, a push, an export file, a row that an older build had to set aside.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';
import { newerCourseSchema, OWN_COURSE_BYTES, OWN_COURSE_KIND, ownCourseSchema, type OwnCourse } from './format';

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
/** `newer-app`: it is a course, in a form that only a newer version of this app knows. */
export type ReadCourse = { ok: true; course: OwnCourse } | { ok: false; refusal: CourseRefusal | 'newer-app' };

/** The one way in for a course that this code did not make: its size, then `ownCourseSchema`. */
export function readCourse(value: JsonValue): ReadCourse {
  // First, because a newer form may have another limit.
  if (newerCourseSchema.safeParse(value).success) return { ok: false, refusal: 'newer-app' };
  // Then the size, because counting is cheap.
  if (bytesOf(value) > OWN_COURSE_BYTES) return { ok: false, refusal: 'too-large' };
  const read = ownCourseSchema.safeParse(value);
  return read.success ? { ok: true, course: read.data } : { ok: false, refusal: 'invalid' };
}

/** Without `from`, so that the copy of the largest course is not too large (copy.ts). */
function bytesOf(value: JsonValue): number {
  const counted = value instanceof Object && !Array.isArray(value) ? { ...value, from: null } : value;
  return new TextEncoder().encode(JSON.stringify(counted)).length;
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
  before?: JsonValue;
}

/**
 * Why nobody may store this row. null for a good one, and for every row that is no course.
 *
 * What stands outside must be what stands inside. A row under another id would be the same course twice, and a
 * list shows the title without opening the course.
 *
 * A course of a newer app is a good one too: it is kept and sent as it is, and only its id can be judged here.
 */
export function courseRowRefusal({ id, kind, title, from, to, body, origin }: CourseRowFields): CourseRefusal | null {
  if (kind !== OWN_COURSE_KIND) return null;
  const newer = newerCourseSchema.safeParse(body);
  if (newer.success) return id === courseRowId(newer.data.id) ? null : 'invalid';
  const read = readCourse(body ?? null);
  if (!read.ok) return read.refusal === 'newer-app' ? null : read.refusal;
  const { course } = read;
  const isNamedRight = id === courseRowId(course.id) && title === course.title;
  const isInItsLanguages = from === course.lang && to === course.explainIn;
  return isNamedRight && isInItsLanguages && courseOriginSchema.safeParse(origin).success ? null : 'invalid';
}

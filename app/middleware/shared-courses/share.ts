/**
 * A reader gives a course to the community. It waits until the owner has read it.
 *
 * THE LICENCE IS AN INPUT. The route passes `COURSE_LICENCE`, and a test passes one of its own, so what happens
 * after the community opens is tested before it does.
 *
 * The checks around it are those of the sync endpoints. What the course must be is in
 * `app/lib/shared-courses/judge.server.ts`, and who may share it is in `app/models/shared-courses.server.ts`.
 * The account comes from the session only, and nothing of the body is logged.
 */
import { z } from 'zod';

import { parsePublicName } from '#app/lib/authorship/public-name';
import type { JsonValue } from '#app/lib/json';
import { OWN_COURSE_BYTES } from '#app/lib/own-course/format';
import { COURSE_LIMITS, type CourseFault, type CourseLicence, type ShareAnswer, type ShareRefusal } from '#app/lib/shared-courses/contract';
import { judgeCourse } from '#app/lib/shared-courses/judge.server';
import { spendRequest } from '#app/middleware/rate-limit';
import { readJsonBody } from '#app/middleware/sync/read-json';
import { serveSync, syncJson, type SyncCaller } from '#app/middleware/sync/serve';
import { shareCourse } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

const HOUR_MS = 60 * 60 * 1000;
/** The course and the few characters around it. */
const BODY_BYTES = OWN_COURSE_BYTES + 2_000;

/** The course is any JSON here. `judgeCourse` reads it. */
const bodySchema = z.strictObject({
  course: z.custom<JsonValue>((sent) => sent !== undefined),
  publicName: z.string().nullable(),
  licence: z.string(),
});

const STATUS = {
  'not-open-yet': 403,
  'other-licence': 409,
  'invalid-course': 400,
  'invalid-name': 400,
  'course-too-large': 413,
  'name-taken': 409,
  'id-taken': 409,
  'same-content': 409,
  'old-version': 409,
  'too-many-waiting': 409,
  'too-fast': 429,
} as const satisfies Record<ShareRefusal, number>;

export interface ShareRoute {
  request: Request;
  /** `null`: the community is not open yet. */
  licence: CourseLicence | null;
}

export function serveShare({ request, licence }: ShareRoute): Promise<Response> {
  return serveSync({
    request,
    method: 'POST',
    answer: async (caller) => (licence === null ? refuse('not-open-yet') : share({ request, licence, caller })),
  });
}

async function share({ request, licence, caller }: { request: Request; licence: CourseLicence; caller: SyncCaller }): Promise<Response> {
  const { userId } = caller;
  const read = await readJsonBody({ request, maxBytes: BODY_BYTES });
  if (read.state === 'too-large') return refuse('course-too-large');
  const body = read.state === 'read' ? bodySchema.safeParse(read.json) : null;
  if (body === null || !body.success) {
    return refuse('invalid-course', { faults: [{ at: '', says: 'this is not a course, a public name and a licence' }] });
  }
  if (body.data.licence !== licence.id) return refuse('other-licence');

  const publicName = body.data.publicName === null ? null : parsePublicName(body.data.publicName);
  if (publicName === null && body.data.publicName !== null) return refuse('invalid-name');

  // Counted here, right before the expensive part.
  const wait = spendRequest({ key: `course-share:${userId}`, limit: COURSE_LIMITS.sharesPerHour, windowMs: HOUR_MS });
  if (wait !== null) return refuse('too-fast', { headers: { 'Retry-After': String(wait) } });

  const judged = await judgeCourse(body.data.course);
  if (!judged.ok) return refuse(judged.error, { faults: judged.faults });

  const { course, bytes, contentHash } = judged;
  const outcome = await shareCourse(getRawDb(), { userId, course, publicName, bytes, contentHash, licence: licence.id });
  if (!outcome.taken) return refuse(outcome.error);
  return syncJson({ id: course.id, version: course.version, state: outcome.state } satisfies ShareAnswer);
}

function refuse(error: ShareRefusal, { faults, headers }: { faults?: CourseFault[]; headers?: Record<string, string> } = {}): Response {
  return syncJson({ error, ...(faults !== undefined && { faults }) }, { status: STATUS[error], headers });
}

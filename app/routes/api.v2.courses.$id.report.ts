/**
 * `POST /api/v2/courses/:id/report`: anybody says that something is wrong with a course or with one exercise.
 *
 * NO SESSION IS READ, unless the person wants an answer. The network address is counted in the memory of the
 * limiter and is stored nowhere, and neither the text nor the address is logged.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { COURSE_LIMITS, courseIdSchema, reportRequestSchema } from '#app/lib/shared-courses/contract';
import { resolveUser } from '#app/middleware/auth';
import { clientNetwork, spendRequest } from '#app/middleware/rate-limit';
import { freshJson, servePublic } from '#app/middleware/serve-public';
import { readJsonBody } from '#app/middleware/sync/read-json';
import { reportCourse } from '#app/models/course-reports.server';
import { OWNER_NOTICES, tellOwner } from '#app/services/owner-notice.server';
import { getRawDb } from '#drizzle/db';

const HOUR_MS = 60 * 60 * 1000;
/** 500 characters can be 3000 bytes when every one of them is escaped. */
const BODY_BYTES = 4_000;

/** Here only so that a GET gets the refusal in JSON instead of a page. */
export function loader(args: LoaderFunctionArgs): Promise<Response> {
  return serveReport(args);
}

export function action(args: ActionFunctionArgs): Promise<Response> {
  return serveReport(args);
}

function serveReport({ request, params }: Pick<LoaderFunctionArgs, 'request' | 'params'>): Promise<Response> {
  return servePublic({ request, method: 'POST', answer: () => report(request, params.id) });
}

async function report(request: Request, sentId: string | undefined): Promise<Response> {
  const read = await readJsonBody({ request, maxBytes: BODY_BYTES });
  const body = read.state === 'read' ? reportRequestSchema.safeParse(read.json) : null;
  if (body === null || !body.success) return freshJson({ error: 'invalid-body' }, { status: 400 });
  const { version, exercise, reason, text, wantsAnswer } = body.data;

  const user = wantsAnswer ? await resolveUser(request) : null;
  if (wantsAnswer && user === null) return freshJson({ error: 'unauthorized' }, { status: 401 });

  const wait = spendRequest({ key: `course-report:${clientNetwork(request)}`, limit: COURSE_LIMITS.reportsPerHour, windowMs: HOUR_MS });
  if (wait !== null) return freshJson({ error: 'too-fast' }, { status: 429, headers: { 'Retry-After': String(wait) } });

  const id = courseIdSchema.safeParse(sentId);
  if (!id.success) return freshJson({ error: 'not-found' }, { status: 404 });

  const outcome = await reportCourse(getRawDb(), { courseId: id.data, version, exerciseId: exercise, reason, text, reporterUserId: user?.id ?? null });
  switch (outcome) {
    case 'not-found':
      return freshJson({ error: 'not-found' }, { status: 404 });
    case 'unknown-exercise':
      return freshJson({ error: 'invalid-body' }, { status: 400 });
    case 'stored':
      return freshJson({ received: true });
    case 'stored-first':
      await tellOwner(OWNER_NOTICES.report);
      return freshJson({ received: true });
  }
}

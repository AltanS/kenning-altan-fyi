/**
 * `POST /api/v2/courses/:id/take-back`: an author takes a course back, every version of it. No body.
 * A copy that a learner has on a device stays there.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { courseIdSchema, type TakeBackAnswer } from '#app/lib/shared-courses/contract';
import { serveSync, syncJson, type SyncCaller } from '#app/middleware/sync/serve';
import { takeBackCourse } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

/** Here only so that a GET gets the refusal in JSON instead of a page. */
export function loader(args: LoaderFunctionArgs): Promise<Response> {
  return serveTakeBack(args);
}

export function action(args: ActionFunctionArgs): Promise<Response> {
  return serveTakeBack(args);
}

function serveTakeBack({ request, params }: Pick<LoaderFunctionArgs, 'request' | 'params'>): Promise<Response> {
  return serveSync({ request, method: 'POST', answer: (caller) => takeBack(params.id, caller) });
}

async function takeBack(sentId: string | undefined, { userId }: SyncCaller): Promise<Response> {
  const id = courseIdSchema.safeParse(sentId);
  if (!id.success) return syncJson({ error: 'not-found' }, { status: 404 });

  const outcome = await takeBackCourse(getRawDb(), { userId, courseId: id.data });
  switch (outcome) {
    case 'not-found':
      return syncJson({ error: 'not-found' }, { status: 404 });
    case 'already-decided':
      return syncJson({ error: 'already-decided' }, { status: 409 });
    case 'withdrawn':
      return syncJson({ id: id.data, state: 'withdrawn' } satisfies TakeBackAnswer);
  }
}

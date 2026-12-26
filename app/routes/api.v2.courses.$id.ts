/**
 * `GET /api/v2/courses/:id`: one public course. No session, and the same bytes for everybody. A course that waits,
 * was refused or was taken away is a 404 like one that never was.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { courseIdSchema } from '#app/lib/shared-courses/contract';
import { cacheableJson, freshJson, servePublic } from '#app/middleware/serve-public';
import { readPublicCourse } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

export function loader(args: LoaderFunctionArgs): Promise<Response> {
  return serveCourse(args);
}

/** Here only so that a POST gets the refusal in JSON instead of a page. */
export function action(args: ActionFunctionArgs): Promise<Response> {
  return serveCourse(args);
}

function serveCourse({ request, params }: Pick<LoaderFunctionArgs, 'request' | 'params'>): Promise<Response> {
  return servePublic({
    request,
    method: 'GET',
    answer: async () => {
      const id = courseIdSchema.safeParse(params.id);
      const found = id.success ? await readPublicCourse(getRawDb(), id.data) : null;
      return found === null ? freshJson({ error: 'not-found' }, { status: 404 }) : cacheableJson({ request, body: found });
    },
  });
}

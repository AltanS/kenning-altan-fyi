/**
 * `GET /api/v2/courses`: the public list of shared courses, newest first. Filters: `lang`, `level`, `explainIn`.
 * No session, and the same bytes for everybody.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { courseQuerySchema } from '#app/lib/shared-courses/contract';
import { cacheableJson, freshJson, servePublic } from '#app/middleware/serve-public';
import { listPublicCourses } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveList(request);
}

/** Here only so that a POST gets the refusal in JSON instead of a page. */
export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveList(request);
}

function serveList(request: Request): Promise<Response> {
  return servePublic({
    request,
    method: 'GET',
    answer: async () => {
      const query = courseQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
      if (!query.success) return freshJson({ error: 'invalid-query' }, { status: 400 });
      return cacheableJson({ request, body: await listPublicCourses(getRawDb(), query.data) });
    },
  });
}

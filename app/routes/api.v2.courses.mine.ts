/**
 * `GET /api/v2/courses/mine`: what the signed-in reader has shared, with the state and the reason of the owner.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import type { OwnSharedCourses } from '#app/lib/shared-courses/contract';
import { serveSync, syncJson } from '#app/middleware/sync/serve';
import { listOwnCourses } from '#app/models/shared-courses.server';
import { getRawDb } from '#drizzle/db';

export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveMine(request);
}

/** Here only so that a POST gets the refusal in JSON instead of a page. */
export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveMine(request);
}

function serveMine(request: Request): Promise<Response> {
  return serveSync({
    request,
    method: 'GET',
    answer: async ({ userId }) => syncJson({ courses: await listOwnCourses(getRawDb(), userId) } satisfies OwnSharedCourses),
  });
}

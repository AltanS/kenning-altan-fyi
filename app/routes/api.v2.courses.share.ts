/**
 * `POST /api/v2/courses/share`: a reader gives a course to the community. The work is in
 * `app/middleware/shared-courses/share.ts`.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { serveShare } from '#app/middleware/shared-courses/share';

/** Here only so that a GET gets the refusal in JSON instead of a page. */
export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveShare(request);
}

export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveShare(request);
}

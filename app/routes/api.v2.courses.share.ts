/**
 * `POST /api/v2/courses/share`: a reader gives a course to the community. The work is in
 * `app/middleware/shared-courses/share.ts`. While `COURSE_LICENCE` is `null`, the answer is `not-open-yet`.
 */
import type { ActionFunctionArgs, LoaderFunctionArgs } from 'react-router';

import { COURSE_LICENCE } from '#app/lib/shared-courses/contract';
import { serveShare } from '#app/middleware/shared-courses/share';

/** Here only so that a GET gets the refusal in JSON instead of a page. */
export function loader({ request }: LoaderFunctionArgs): Promise<Response> {
  return serveShare({ request, licence: COURSE_LICENCE });
}

export function action({ request }: ActionFunctionArgs): Promise<Response> {
  return serveShare({ request, licence: COURSE_LICENCE });
}

import { data, type HeadersArgs } from 'react-router';

import { endedAnswer } from '#app/lib/ended-answer.server';

/**
 * `/browse/explanations` and `/browse/explanations/:id`, where questions and
 * their answers were public. Nothing is published any more, and the rows stay in
 * the database.
 *
 * 410 AND NOT 404: a search engine drops a page that is gone for good sooner. The
 * words come from `_public.tsx`, in the language of the reader.
 */
export function loader() {
  // A browser keeps a 410 for good unless it is told not to. The old image is the way back.
  throw data(null, { status: 410, headers: { 'Cache-Control': 'no-store' } });
}

/** For the route data that an old tab asks for. The document gets the same from `_public.tsx`. */
export function headers({ errorHeaders }: HeadersArgs): HeadersInit {
  return errorHeaders ?? {};
}

/** A report from a page that was open before. The old page says that the report was not sent. */
export function action(): Response {
  return endedAnswer({ fields: { success: false } });
}

export default function EndedPage() {
  return null;
}

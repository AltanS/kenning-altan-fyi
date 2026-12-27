import { redirect } from 'react-router';

/**
 * `/super` lands on the shared courses that wait for the owner, the one screen there with work on it.
 *
 * TEMPORARY, not a 301: a browser would keep that longer than this small area keeps its shape. The check for
 * the owner runs before it, on `routes/_super.tsx`.
 */
export function loader(): Response {
  return redirect('/super/courses');
}

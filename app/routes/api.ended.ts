/**
 * Every address of the old app that has ended, see `app/lib/ended-routes.ts`.
 *
 * NOTHING OF THE REQUEST IS READ: no session, no text, no recording. So nothing is
 * stored, nothing is counted, and nothing can be sent on.
 */
import { endedAnswer } from '#app/lib/ended-answer.server';
import { ENDED_ROUTES } from '#app/lib/ended-routes';

const BY_PATH = new Map(ENDED_ROUTES.map((route) => [route.path, route]));

function answer({ pattern }: { pattern: string }): Response {
  const route = BY_PATH.get(pattern);
  if (route === undefined) throw new Error(`${pattern} is served by api.ended.ts and is not in ENDED_ROUTES`);
  return endedAnswer(route);
}

export const loader = answer;
export const action = answer;

/**
 * Keeps each document in its own world.
 *
 * The router knows every route, so a tap in the app on a link to `/account`
 * could render that page inside the app document. That document has no analytics,
 * no nonce and no copy for the legal pages, and the other way round a screen with
 * typed text would sit in a page that loads the tracker. So a change of world is
 * always a new document.
 *
 * `components/link.tsx` already writes such links as plain ones. This is the
 * second line: it catches a `navigate()`, a redirect of an action and the back
 * button. It runs before any loader, so nothing is fetched twice.
 *
 * ONLY A GET. The sign-out form posts from the app to a server route, and turning
 * that into a page load would drop the post.
 */
import { redirectDocument, type MiddlewareFunction } from 'react-router';

import type { World } from './document-info';
import { readDocumentInfo } from './read-document-info';

/** The `clientMiddleware` entry of a layout whose routes belong to `world`. */
export function stayInWorld(world: World): MiddlewareFunction {
  return ({ request }, next) => {
    const isAtHome = readDocumentInfo(document.documentElement).world === world;
    if (isAtHome || request.method !== 'GET') return next();
    const { pathname, search } = new URL(request.url);
    throw redirectDocument(`${pathname}${search}`);
  };
}

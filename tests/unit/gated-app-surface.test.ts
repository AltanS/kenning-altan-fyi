/**
 * What a visitor with no account can reach, read off the routing tree itself.
 *
 * WHAT WENT WRONG ONCE, AND WHY A TEST HOLDS THE SHAPE
 *   An open `/?q=` once let a stranger start paid work, and screens with one
 *   reader's rows depended on a two-word edit in `app/routes.ts` that no
 *   typecheck, lint or build notices. So this file walks the REAL config.
 *
 * WHAT IT GUARDS NOW
 *   The app paths are one static file with nobody's data in it:
 *   `shell/app-routes.test.ts` holds that they have no server half. So every page
 *   that has one is on the short list below, with its reason. A new one fails here
 *   until somebody has thought about who may open it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readAppFile, serverExportsOf, servedRoutes } from './shell/route-tree';

const OPERATOR_LAYOUT = 'routes/_super.tsx';

/** The pages with a loader or an action that anybody may open. */
const OPEN_PAGES = [
  // Says "nobody" to a stranger, and shows one reader their own account.
  '/account',
  // Inline-gated by CONFIG.mcp.enabled and resolveUser (redirects anonymous callers to /sign-in).
  '/account/access',
  // The questions that were public. Says 410.
  '/browse/explanations/:id?',
  // The account doors. A reader at one of them has no session yet.
  '/forgot-password',
  // OAuth 2.1 consent door, inline-gated by CONFIG.mcp.enabled and resolveUser (redirects to /sign-in).
  '/oauth/authorize',
  '/reset-password',
  '/sign-in',
  '/sign-up',
  '/verify-email',
  // Ends a session, so it must work from any state.
  '/sign-out',
  // Says 404.
  '*',
];

const pages = servedRoutes().filter(({ path }) => !path.startsWith('/api/') && path !== '/healthcheck');
const pagesWithServerHalf = pages.filter(({ file }) => serverExportsOf(readAppFile(file)).length > 0);

describe('the pages that anybody can open', () => {
  it('have a server half only where somebody decided so', () => {
    const open = pagesWithServerHalf.filter(({ layouts }) => !layouts.includes(OPERATOR_LAYOUT)).map(({ path }) => path);
    assert.deepEqual(open.toSorted(), OPEN_PAGES.toSorted());
  });
});

describe('the operator screens', () => {
  it('sit under a layout with a gate', () => {
    assert.ok(pages.some(({ layouts }) => layouts.includes(OPERATOR_LAYOUT)));
    assert.deepEqual(pages.filter(({ path, layouts }) => path.startsWith('/super') && !layouts.includes(OPERATOR_LAYOUT)), []);
    assert.match(readAppFile(OPERATOR_LAYOUT), /export const middleware[^=]*= \[.*[mM]iddleware.*\]/);
  });
});

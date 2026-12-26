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
 *   `shell/app-routes.test.ts` holds that they have no server half. The old
 *   screens behind the account gate are not served any more. So every page that
 *   still has a server half is on the short list below, with its reason. A new one
 *   fails here until somebody has thought about who may open it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ROUTE_CLASSIFICATION } from '../../app/lib/route-classification';
import { readAppFile, serverExportsOf, servedRoutes } from './shell/route-tree';

const OPERATOR_LAYOUT = 'routes/_super.tsx';

/** The pages with a loader or an action that anybody may open. */
const OPEN_PAGES = [
  // Says "nobody" to a stranger, and shows one reader their own account.
  '/account',
  // Names the sources of the dictionary, which their licences ask for.
  '/attribution',
  // The public list of answers, and one answer.
  '/browse/explanations',
  '/browse/explanations/:id',
  // The account doors. A reader at one of them has no session yet.
  '/forgot-password',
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

  it('are not the old screens, whose gate was a layout that is gone too', () => {
    const served = new Set(pages.flatMap(({ file, layouts }) => [file, ...layouts]));
    const unlinked = Object.entries(ROUTE_CLASSIFICATION)
      .filter(([, { access }]) => access === 'unlinked')
      .map(([file]) => `routes/${file}`);

    assert.ok(unlinked.includes('routes/_app.gated.tsx'), 'the list of old screens is empty or wrong');
    assert.deepEqual(unlinked.filter((file) => served.has(file)), []);
  });
});

describe('the operator screens', () => {
  it('sit under a layout with a gate', () => {
    assert.ok(pages.some(({ layouts }) => layouts.includes(OPERATOR_LAYOUT)));
    assert.deepEqual(pages.filter(({ path, layouts }) => path.startsWith('/super') && !layouts.includes(OPERATOR_LAYOUT)), []);
    assert.match(readAppFile(OPERATOR_LAYOUT), /export const middleware[^=]*= \[.*[mM]iddleware.*\]/);
  });
});

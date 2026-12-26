/**
 * What a visitor with no account can reach, read off the routing tree itself
 * (M199, moved to the static shell).
 *
 * WHAT WENT WRONG ONCE, AND WHY A TEST HOLDS THE SHAPE
 *   A visitor without an account was handed screens whose every control refused
 *   them, and an open `/?q=` once let a stranger start paid work. Moving a route
 *   out of the gated block is a two-word edit in `app/routes.ts` that no
 *   typecheck, lint or build notices. So this file walks the REAL config.
 *
 * WHAT CHANGED WITH THE SHELL
 *   `/` and the other app paths are one static file with nobody's data in it, so
 *   they need no gate: `shell/app-routes.test.ts` holds that they have no server
 *   half at all. What still needs an account are the earlier screens that read a
 *   loader, and they are what is checked here.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { WELCOME_PATH } from '../../app/lib/auth/paths';
import { SERVER_SCREENS } from '../../app/lib/shell/contract';
import { layoutsOf, readAppFile } from './shell/route-tree';

const DOCUMENT_LAYOUT = 'routes/_doc.tsx';
const SCREENS_LAYOUT = 'routes/_doc.screens.tsx';
const GATED_LAYOUT = 'routes/_app.gated.tsx';
const PUBLIC_LAYOUT = 'routes/_public.tsx';

/** These two decide per request, and the cases below say how. */
const GATED_BY_THEIR_LOADER = new Set(['/translate', WELCOME_PATH]);

describe('the gated app surface', () => {
  for (const path of SERVER_SCREENS.filter((screen) => !GATED_BY_THEIR_LOADER.has(screen))) {
    it(`keeps ${path} under the gated layout`, () => {
      assert.deepEqual(
        layoutsOf(path),
        [DOCUMENT_LAYOUT, SCREENS_LAYOUT, GATED_LAYOUT],
        `${path} reads rows of one account or can start paid work, so it has to sit under ${GATED_LAYOUT}.`,
      );
    });
  }

  it('has a gate in the gated layout', () => {
    assert.match(readAppFile(GATED_LAYOUT), /export const middleware[^=]*= \[.*[mM]iddleware.*\]/);
  });

  it(`keeps ${WELCOME_PATH} in the public layout, with no gate in front of it`, () => {
    assert.deepEqual(
      layoutsOf(WELCOME_PATH),
      [DOCUMENT_LAYOUT, PUBLIC_LAYOUT],
      `${WELCOME_PATH} is where a visitor without an account is sent, so a gate in front of it is a redirect loop.`,
    );
  });

  it('leaves /translate outside the gated layout, where its own loader gates it', () => {
    assert.deepEqual(
      layoutsOf('/translate'),
      [DOCUMENT_LAYOUT, SCREENS_LAYOUT],
      'Behind the gated layout a stranger who opens the app lands on a sign-in form instead of the front door.',
    );
  });

  it('gates /translate at the top of its loader', () => {
    // A SOURCE READ, because no other tier can make this claim without a database.
    const source = readAppFile('routes/translate.tsx');
    assert.match(
      source,
      /throw redirect\(WELCOME_PATH\)/,
      'app/routes/translate.tsx no longer sends a visitor without an account to the front door. No layout does it instead.',
    );
    assert.match(
      source,
      /SIGN_IN_PATH\}\?next=/,
      'The `?next=` sign-in redirect is gone. A shared result link then loses the result: the reader signs in and lands ' +
        'on the home screen with nothing typed.',
    );
  });
});

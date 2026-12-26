/**
 * A visitor on an old `/entry/:headwordId` address starts no paid work, and the
 * account gate still tells a stranger from a reader.
 *
 * WHAT IS LEFT OF THE FIRST CLAIM
 *   The entry page enqueued enrichment through the same trigger as the search
 *   screen, so it sat behind `authMiddleware`. It is not served any more: the
 *   address is an app path that sends the browser to `/`. So the claim is that
 *   nothing with a server half answers it, read off the real `app/routes.ts`.
 *
 * WHY THE GATE IS STILL RUN HERE
 *   `authMiddleware` has no route in `app/routes.ts` left, and the unlinked
 *   screens still name it. Whoever links one again trusts it to refuse a request
 *   without a session and to admit a real one.
 *
 * ISOLATION
 *   One account and one invite, from the shared fixture, removed in `after()`.
 *   Nothing else is written and nothing pre-existing is read.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { RouterContextProvider, type MiddlewareFunction } from 'react-router';

import type { RouteConfigEntry } from '@react-router/dev/routes';

import routes from '../../app/routes';
import { closePool, poolInitialized } from '../../drizzle/db';
import { authMiddleware } from '../../app/middleware/auth';
import * as redirects from '../../app/routes/redirects';
import { SIGN_IN_PATH } from '../../app/lib/auth/paths';
import { createTestUserSession, type TestUserSession } from '../fixtures/user-session';

const DB_HOST = process.env.DB_HOST;

const ENTRY_ROUTE_FILE = 'routes/entry.$headwordId.tsx';
const ENTRY_ADDRESS = '/entry/:headwordId';

let session: TestUserSession | null = null;

/** Every entry of the real config, at any depth. */
function flat(entries: readonly RouteConfigEntry[]): RouteConfigEntry[] {
  return entries.flatMap((entry) => [entry, ...flat(entry.children ?? [])]);
}

/**
 * Runs the gate over one request, and reports what it did.
 *
 * The middleware is called the way the router calls it. `next` is the rest of
 * the chain: reaching it means the caller was admitted, which is the only
 * positive answer this function can observe, because an admitted middleware
 * returns nothing at all.
 */
async function runGate(cookie: string | null): Promise<'admitted' | Response> {
  const request = new Request('https://kenning.altan.fyi/entry/00000000-0000-0000-0000-000000000000', {
    headers: cookie === null ? {} : { cookie },
  });
  const middleware: MiddlewareFunction = authMiddleware;
  try {
    await middleware(
      {
        request,
        url: new URL(request.url),
        params: { headwordId: '00000000-0000-0000-0000-000000000000' },
        pattern: '/entry/:headwordId',
        context: new RouterContextProvider(),
      },
      async () => new Response(null),
    );
    return 'admitted';
  } catch (cause) {
    // A `redirect()` is a `Response`, and that is the only refusal this gate
    // has. Anything else is a real fault, and rethrowing it here keeps a
    // database outage from being reported as a successful refusal.
    if (cause instanceof Response) return cause;
    throw cause;
  }
}

before(async () => {
  if (!DB_HOST) return;
  session = await createTestUserSession('entry-gate');
});

after(async () => {
  if (session !== null) await session.dispose();
  // THE POOL FINISHES OPENING BEFORE IT IS CLOSED. `drizzle/db.ts` kicks off
  // `ensureHostIndexes` behind `poolInitialized` at import time, and a short
  // test file can reach `closePool()` first, which turns a passing run into
  // "Cannot use a pool after calling end on the pool" reported as a failure.
  await poolInitialized;
  await closePool();
});

describe('an old entry address', () => {
  it('is answered by a redirect in the browser, and the page behind it is served nowhere', { skip: !DB_HOST ? 'DB_HOST not set' : false }, () => {
    const served = flat(routes);

    assert.deepEqual(
      served.filter((entry) => entry.file === ENTRY_ROUTE_FILE),
      [],
      `${ENTRY_ROUTE_FILE} is served again. It enqueues enrichment, so it needs a gate in front of it.`,
    );
    assert.deepEqual(served.filter((entry) => entry.path === ENTRY_ADDRESS).map((entry) => entry.file), ['routes/redirects.tsx']);
    assert.equal('loader' in redirects || 'action' in redirects, false, 'the redirect runs on the server now');
  });
});

describe('the account gate', () => {
  it('refuses an anonymous request with a redirect to sign in', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const outcome = await runGate(null);

    assert.ok(outcome instanceof Response, 'the gate admitted a request carrying no session at all');
    assert.equal(outcome.status, 302);
    // THE PATH, NOT THE WHOLE HEADER. The gate carries `?next=` since M191 so
    // the reader lands back where they were refused, and an assertion on the
    // full string would read as a broken gate the first time that changed.
    assert.equal(new URL(outcome.headers.get('location') ?? '', 'https://kenning.altan.fyi').pathname, SIGN_IN_PATH);
  });

  it('admits a real invited session', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    // THE MEASUREMENT CHAIN AGAIN. A gate that refused everybody would pass the
    // case above and lock every invited reader out of the product, which is the
    // failure this milestone can most easily ship by accident.
    assert.ok(session !== null, 'the fixture account was not created, so this case would prove nothing');

    const outcome = await runGate(session.cookie);

    assert.equal(
      outcome,
      'admitted',
      'the gate refused a real, invited, signed-in account. The gate that used to do exactly this was ' +
        '`authMiddleware`, which also demanded a linked `users` row; it went with that table in M189.',
    );
  });
});

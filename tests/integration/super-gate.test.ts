/**
 * The two gates in front of `/super`, with real sessions: a stranger goes to the sign-in page, a reader finds
 * nothing there, and only the operator gets in.
 *
 * THE PRECONDITION IS A REACHABLE DATABASE. `DB_HOST`, nothing else. One account is made and removed again.
 */
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';
import { RouterContextProvider } from 'react-router';

import { closePool, db, poolInitialized } from '../../drizzle/db';
import { users } from '../../drizzle/schema';
import { SIGN_IN_PATH } from '../../app/lib/auth/paths';
import { middleware } from '../../app/routes/_super';
import { createTestUserSession, type TestUserSession } from '../fixtures/user-session';

const DB_HOST = process.env.DB_HOST;
const ADDRESS = 'https://kenning.altan.fyi/super/courses';

let session: TestUserSession;

/** Runs the gates of the layout one after the other, as the router does, up to the first refusal. */
async function runGates(cookie?: string): Promise<'admitted' | Response> {
  const request = new Request(ADDRESS, { headers: cookie === undefined ? {} : { cookie } });
  const args = { request, url: new URL(ADDRESS), params: {}, pattern: '/super/courses', context: new RouterContextProvider() };
  try {
    for (const gate of middleware) await gate(args, async () => new Response(null));
    return 'admitted';
  } catch (cause) {
    // A refusal is a `Response`. Anything else is a fault, for example a database that does not answer.
    if (cause instanceof Response) return cause;
    throw cause;
  }
}

before(async () => {
  if (!DB_HOST) return;
  session = await createTestUserSession('super-gate');
});

after(async () => {
  if (DB_HOST) await session.dispose();
  await poolInitialized;
  await closePool();
});

describe('the gates of /super', () => {
  it('send a request without a session to the sign-in page', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const outcome = await runGates();
    assert.ok(outcome instanceof Response, 'a stranger got in');
    assert.equal(outcome.status, 302);
    assert.equal(outcome.headers.get('location'), `${SIGN_IN_PATH}?next=${encodeURIComponent('/super/courses')}`);
  });

  it('tell a signed-in reader that there is nothing', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const outcome = await runGates(session.cookie);
    assert.ok(outcome instanceof Response, 'a reader got in');
    assert.equal(outcome.status, 404);
  });

  it('let the operator in', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    await db.update(users).set({ isSuperadmin: true }).where(eq(users.id, session.userId));
    assert.equal(await runGates(session.cookie), 'admitted');
  });
});

/**
 * The whole way in: get a link, choose a password, sign in, hold a session.
 *
 * WHY THIS IS ONE CASE AND NOT FIVE. Each step is already covered on its own,
 * and every one of them can pass while the chain is broken: a link minted one way
 * and read another, `signIn` refusing a user it just made, a cookie the
 * middleware will not accept. The defect this closes is an account a person can
 * create and never open, which is exactly what a green gate shipped before.
 *
 * THE LINK COMES FROM AN INVITATION, because this file may run against a database
 * that lives longer than the test, and an invitation is not counted. The form,
 * its mails and its quota have a database of their own in `signup/`. There is
 * also the case that a known and an unknown address get the same answer.
 *
 * ISOLATION. Every user and every request this file creates is deleted by
 * address in `after()`.
 */
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { eq } from 'drizzle-orm';

import { closePool, db, poolInitialized } from '../../drizzle/db';
import { signupRequests, users } from '../../drizzle/schema';
import { resolveUser } from '../../app/middleware/auth';
import { completeSignUp, inviteToSignUp, signIn } from '../../app/services/auth.server';

/**
 * Every case self-skips on this, INLINE rather than through a shared constant.
 * `tests/unit/integration-tests-self-skip.test.ts` reads the source text and
 * wants the precondition visible at the case, because a guard hidden behind a
 * name is a guard the next reader deletes without noticing.
 */
const DB_HOST = process.env.DB_HOST;

const ORIGIN = 'https://kenning.altan.fyi';
const PASSWORD = 'a long enough password';

const createdEmails: string[] = [];

/** A fresh address per case. `.invalid` is reserved by the RFC, so nothing here can ever reach a real inbox. */
function freshEmail(label: string): string {
  const email = `zzsignup-${label}-${Date.now()}-${createdEmails.length}@example.invalid`;
  createdEmails.push(email);
  return email;
}

/** The token out of a fresh link, read the way the page reads it. */
async function tokenFor(email: string): Promise<string> {
  const invitation = await inviteToSignUp({ email, language: 'en' });
  assert.ok(invitation.status === 'invited', 'the address already had an account');
  return new URL(invitation.url).searchParams.get('token') ?? '';
}

function choosePassword(rawToken: string, password = PASSWORD) {
  return completeSignUp({ rawToken, password, request: new Request(`${ORIGIN}/verify-email`) });
}

/** A request carrying the cookie a `Set-Cookie` header just handed out, which is what the browser sends back. */
function requestWithCookie(setCookie: string): Request {
  return new Request(`${ORIGIN}/account`, { headers: { cookie: setCookie.split(';')[0] ?? '' } });
}

after(async () => {
  for (const email of createdEmails) {
    await db.delete(users).where(eq(users.email, email));
    await db.delete(signupRequests).where(eq(signupRequests.email, email));
  }
  await poolInitialized;
  await closePool();
});

describe('get a link, choose a password, sign in', () => {
  it('walks a stranger from a link to a usable session', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const email = freshEmail('happy');
    const token = await tokenFor(email);

    // Before the password is chosen there is no account.
    assert.deepEqual(await signIn({ email, password: PASSWORD }), { status: 'refused' });

    const made = await choosePassword(token);
    assert.ok(made.status === 'ok', 'the link did not work');

    // The session of the page behind the link, read back by the middleware that
    // guards every gated screen.
    const resolved = await resolveUser(requestWithCookie(made.setCookie));
    assert.equal(resolved?.id, made.userId);
    assert.equal(resolved?.isSuperadmin, false, 'a new account arrived with the superadmin flag set');

    // And the same account from another device.
    const attempt = await signIn({ email, password: PASSWORD });
    assert.ok(attempt.status === 'ok', 'a new account could not sign in');
    assert.equal(attempt.user.id, made.userId);
    assert.equal(attempt.user.email, email);
  });

  it('refuses an unknown address and a wrong password identically', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const confirmed = freshEmail('confirmed');
    await choosePassword(await tokenFor(confirmed));

    // THE PAIR THAT MUST BE INDISTINGUISHABLE: an address nobody holds, and one
    // that is on file with the wrong password. If these two differed, the form
    // would be a list of who holds an account.
    const [unknownAddress, wrongPassword] = await Promise.all([
      signIn({ email: 'zznobody@example.invalid', password: PASSWORD }),
      signIn({ email: confirmed, password: 'the wrong password entirely' }),
    ]);
    assert.deepEqual(unknownAddress, wrongPassword);
    assert.deepEqual(unknownAddress, { status: 'refused' });

    // The contrast case. Without it the assertions above would pass on a build
    // where `signIn` refuses everybody.
    assert.equal((await signIn({ email: confirmed, password: PASSWORD })).status, 'ok', 'nothing can sign in at all');
  });

  it('refuses a password under the floor, and creates nothing', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const email = freshEmail('short');
    assert.deepEqual(await choosePassword(await tokenFor(email), 'short'), { status: 'invalid-password' });

    const row = await db.query.users.findFirst({ where: eq(users.email, email) });
    assert.equal(row, undefined, 'a refused password still wrote a user row');
  });

  it('spends a sign-up link once', { skip: !DB_HOST ? 'DB_HOST not set' : false }, async () => {
    const token = await tokenFor(freshEmail('twice'));
    assert.equal((await choosePassword(token)).status, 'ok');
    assert.equal((await choosePassword(token)).status, 'invalid-token');
  });
});

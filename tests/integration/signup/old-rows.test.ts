/**
 * The accounts that the old sign-up left behind: an address and a password typed
 * by anybody, never confirmed. They stay in the table, and no way in may open
 * them except a new sign-up link.
 */
import { mails, OLD_PASSWORD, oldUnconfirmedUser, PASSWORD, post, userByEmail, visit } from './harness';
import { cli, send } from '../sync/harness';

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { eq } from 'drizzle-orm';

import { expiryFor, generateToken, hashToken } from '../../../app/lib/auth/tokens';
import { resolveUser } from '../../../app/middleware/auth';
import * as pushRoute from '../../../app/routes/api.v2.sync.push';
import * as forgot from '../../../app/routes/forgot-password';
import * as reset from '../../../app/routes/reset-password';
import * as signIn from '../../../app/routes/sign-in';
import * as verify from '../../../app/routes/verify-email';
import { commitUserSession } from '../../../app/services/session.server';
import { getRawDb } from '../../../drizzle/db';
import { userTokens, type SelectUser, type UserTokenKind } from '../../../drizzle/schema';

let old: SelectUser;

beforeEach(async () => {
  old = await oldUnconfirmedUser();
});

/** A link as the old version mailed it. */
async function oldLink(kind: UserTokenKind): Promise<string> {
  const token = generateToken();
  await getRawDb()
    .insert(userTokens)
    .values({ userId: old.id, kind, tokenHash: hashToken(token), expiresAt: expiryFor({ kind, now: new Date() }) });
  return token;
}

async function assertUnchanged(): Promise<void> {
  assert.deepEqual(await userByEmail(old.email), old);
}

describe('a row that was never confirmed', () => {
  it('cannot sign in, not even with its own password', async () => {
    const fields = { email: old.email, password: OLD_PASSWORD, next: '/' };
    const answer = await post(signIn.action, { path: '/sign-in', fields });
    const stranger = await post(signIn.action, { path: '/sign-in', fields: { ...fields, email: 'nobody@example.invalid' } });
    assert.deepEqual(answer, { code: 200, status: 'failed', location: null, cookie: null });
    assert.deepEqual(answer, stranger, 'the answer says that the address is known');
  });

  it('gets no mail and no link from the form for a forgotten password', async () => {
    const answer = await post(forgot.action, { path: '/forgot-password', fields: { email: old.email } });
    assert.equal(answer.status, 'mailed', 'the answer is the one that everybody gets');
    assert.equal(mails.messages.length, 0);
    assert.equal(await getRawDb().$count(userTokens, eq(userTokens.userId, old.id)), 0);
  });

  it('is not opened by a reset link that exists all the same', async () => {
    const token = await oldLink('reset');
    const fields = { token, password: PASSWORD, passwordConfirm: PASSWORD };
    assert.equal((await post(reset.action, { path: '/reset-password', fields })).status, 'invalid-token');
    await assertUnchanged();
  });

  it('is not confirmed by a link that was mailed before', async () => {
    const token = await oldLink('verify');
    assert.equal((await visit(verify.loader, { path: `/verify-email?token=${token}` })).email, null);
    const fields = { token, password: PASSWORD, passwordConfirm: PASSWORD };
    assert.equal((await post(verify.action, { path: '/verify-email', fields })).status, 'invalid-token');
    await assertUnchanged();
  });

  it('has no session, whatever its cookie says', async () => {
    const setCookie = await commitUserSession({ request: new Request('https://any.test/'), userId: old.id });
    const cookie = setCookie.split(';')[0] ?? '';
    assert.equal(await resolveUser(new Request('https://any.test/', { headers: { cookie } })), null);

    const reader = { userId: old.id, email: old.email, cookie, dispose: async () => {} };
    const json = { deviceId: 'device-a', epoch: null, rows: [] };
    assert.equal((await send(pushRoute, { path: '/api/v2/sync/push', reader, json })).status, 401);
  });

  it('is not made an operator', async () => {
    const { code } = await cli('account', 'grant-superadmin', old.email);
    assert.equal(code, 1);
    await assertUnchanged();
  });
});

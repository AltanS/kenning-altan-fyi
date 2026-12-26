/**
 * The door while it is closed, which is how it stands when nobody sets anything,
 * and the one key to it.
 */
import {
  freshEmail,
  linkIn,
  mails,
  OLD_PASSWORD,
  oldUnconfirmedUser,
  PASSWORD,
  post,
  signUpFields,
  userByEmail,
  visit,
} from './harness';
import { cli } from '../sync/harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import * as signIn from '../../../app/routes/sign-in';
import * as signUp from '../../../app/routes/sign-up';
import * as verify from '../../../app/routes/verify-email';
import { getRawDb } from '../../../drizzle/db';
import { abuseCounters, signupRequests, users } from '../../../drizzle/schema';

function choosePassword(token: string) {
  return post(verify.action, { path: '/verify-email', fields: { token, password: PASSWORD, passwordConfirm: PASSWORD } });
}

function signInWith(email: string, password: string) {
  return post(signIn.action, { path: '/sign-in', fields: { email, password, next: '/' } });
}

describe('sign-up, when SIGN_UP is not set', () => {
  it('shows no form, and hands out no token for one', async () => {
    assert.deepEqual(await visit(signUp.loader, { path: '/sign-up?form' }), { mode: 'invite', formToken: null });
  });

  it('refuses a posted form, and writes and sends nothing', async () => {
    const before = await getRawDb().$count(signupRequests);
    const email = freshEmail();
    assert.equal((await post(signUp.action, { path: '/sign-up', fields: signUpFields(email) })).status, 'closed');
    assert.equal(mails.messages.length, 0);
    assert.equal(await getRawDb().$count(signupRequests), before);
    assert.equal(await getRawDb().$count(abuseCounters), 0);
    assert.equal(await userByEmail(email), undefined);
  });
});

describe('pnpm cli invite', () => {
  it('prints a link that makes an account while sign-up is closed', async () => {
    const email = freshEmail('invited');
    // As somebody types it.
    const { code, output } = await cli('invite', ` ${email.toUpperCase()} `);
    assert.equal(code, 0, output);
    const link = linkIn(output);
    assert.equal(link.origin, 'https://app.example');

    const path = `${link.pathname}${link.search}`;
    assert.equal((await visit(verify.loader, { path })).email, email);
    assert.equal(await userByEmail(email), undefined, 'the link alone made an account');
    assert.equal((await choosePassword(link.searchParams.get('token') ?? '')).location, '/');
    assert.equal((await signInWith(email, PASSWORD)).location, '/');
    assert.equal(mails.messages.length, 0);
    assert.equal(await getRawDb().$count(abuseCounters), 0, 'an invitation is not counted');
  });

  it('gives an old unconfirmed row to the reader of the link, with a new password', async () => {
    const old = await oldUnconfirmedUser();
    const { output } = await cli('invite', old.email);
    await choosePassword(linkIn(output).searchParams.get('token') ?? '');

    assert.equal((await userByEmail(old.email))?.id, old.id);
    assert.equal((await signInWith(old.email, OLD_PASSWORD)).status, 'failed');
    assert.equal((await signInWith(old.email, PASSWORD)).location, '/');
  });

  it('refuses an address that has an account, and something that is no address', async () => {
    const email = freshEmail('has-one');
    await getRawDb().insert(users).values({ email, passwordHash: 'x', emailVerifiedAt: new Date() });
    for (const address of [email, 'no address']) {
      const { code, output } = await cli('invite', address);
      assert.equal(code, 1);
      assert.doesNotMatch(output, /https?:/);
    }
  });
});

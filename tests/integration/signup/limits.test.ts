/**
 * Several people behind one address: who is slowed down, and what they are told.
 */
import { freshEmail, PASSWORD, post, type Posted } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import bcrypt from 'bcryptjs';

import * as forgot from '../../../app/routes/forgot-password';
import * as signIn from '../../../app/routes/sign-in';
import { getRawDb } from '../../../drizzle/db';
import { users } from '../../../drizzle/schema';

const HOME = '203.0.113.20';

function signInWith(email: string, password: string, network = HOME): Promise<Posted> {
  return post(signIn.action, { path: '/sign-in', fields: { email, password, next: '/lists' }, network });
}

async function reader(): Promise<string> {
  const email = freshEmail();
  await getRawDb()
    .insert(users)
    .values({ email, passwordHash: await bcrypt.hash(PASSWORD, 4), emailVerifiedAt: new Date() });
  return email;
}

describe('two readers behind one address', () => {
  it('lets the second one sign in when the first has used up their tries', async () => {
    const [first, second] = [await reader(), await reader()];
    for (let mistake = 0; mistake < 10; mistake += 1) {
      assert.equal((await signInWith(first, 'mistyped password')).status, 'failed');
    }
    // Refused before the password is looked at, or the limit would be no limit.
    assert.deepEqual(await signInWith(first, PASSWORD), {
      code: 429,
      status: 'too-many-tries',
      location: null,
      cookie: null,
    });
    assert.equal((await signInWith(second, PASSWORD)).location, '/lists');
    assert.equal((await signInWith(first, PASSWORD, '198.51.100.1')).location, '/lists', 'from another network');
  });

  it('stops a list of addresses after thirty tries, also inside one IPv6 home', async () => {
    const answers: (string | null)[] = [];
    for (let index = 0; index < 31; index += 1) {
      answers.push((await signInWith(freshEmail(), PASSWORD, `2001:db8:9:9::${index.toString(16)}`)).status);
    }
    assert.deepEqual(new Set(answers.slice(0, 30)), new Set(['failed']));
    assert.equal(answers[30], 'too-many-tries');
  });
});

describe('the form for a forgotten password', () => {
  it('tells the eleventh try of a network to wait', async () => {
    const ask = () => post(forgot.action, { path: '/forgot-password', fields: { email: freshEmail() }, network: HOME });
    for (let index = 0; index < 10; index += 1) assert.equal((await ask()).status, 'mailed');
    assert.equal((await ask()).status, 'too-many-tries');
  });
});

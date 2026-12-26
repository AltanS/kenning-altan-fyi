/**
 * From the form to the first signed-in page, through the real routes: what goes
 * out, what is written when, and what a stranger can learn.
 */
import { freshEmail, linkIn, mails, onlyMail, PASSWORD, post, signUpFields, userByEmail, visit } from './harness';
import { cli } from '../sync/harness';

import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { beforeEach, describe, it } from 'node:test';
import { setImmediate } from 'node:timers/promises';

import { eq, sql } from 'drizzle-orm';

import { MAIL_LIMITS, takeSignUpMail } from '../../../app/models/mail-quota.server';
import { issueFormToken } from '../../../app/middleware/form-token.server';
import { resolveUser } from '../../../app/middleware/auth';
import { deleteAccount, mailsSettled, requestSignUp } from '../../../app/services/auth.server';
import { setTransportForTests, type EmailMessage } from '../../../app/services/email.server';
import * as signUp from '../../../app/routes/sign-up';
import * as verify from '../../../app/routes/verify-email';
import { getRawDb } from '../../../drizzle/db';
import { abuseCounters, signupRequests, users } from '../../../drizzle/schema';

function askForLink(email: string, network?: string) {
  return post(signUp.action, { path: '/sign-up', fields: signUpFields(email), network });
}

function choosePassword(token: string, password = PASSWORD) {
  return post(verify.action, { path: '/verify-email', fields: { token, password, passwordConfirm: password } });
}

function tokenOf(link: URL): string {
  return link.searchParams.get('token') ?? '';
}

function openLink(link: URL) {
  return visit(verify.loader, { path: `${link.pathname}${link.search}` });
}

function madeAgo(ms: number): string {
  return issueFormToken(new Date(Date.now() - ms));
}

/** Everything a link could change, as one value to compare. */
async function rowsOf(email: string) {
  const requests = await getRawDb().select().from(signupRequests).where(eq(signupRequests.email, email));
  return { requests, user: await userByEmail(email) };
}

async function confirmedReader(): Promise<string> {
  const email = freshEmail('confirmed');
  await askForLink(email);
  await choosePassword(tokenOf(onlyMail().link));
  mails.clear();
  return email;
}

describe('sign-up, while it is open', () => {
  beforeEach(() => {
    process.env.SIGN_UP = 'open';
  });

  it('writes no account until a password is chosen, and then signs in', async () => {
    const email = freshEmail();
    assert.equal((await askForLink(email)).status, 'on-its-way');
    assert.equal(await userByEmail(email), undefined, 'typing an address made an account');

    const { to, link } = onlyMail();
    assert.equal(to, email);
    assert.equal(link.origin, 'http://localhost:3000', 'the link starts with APP_URL, not with the host of the request');
    assert.equal(link.pathname, '/verify-email');

    const signedIn = await choosePassword(tokenOf(link));
    assert.equal(signedIn.location, '/');
    const user = await resolveUser(new Request('https://any.test/', { headers: { cookie: signedIn.cookie ?? '' } }));
    assert.equal(user?.email, email);
    assert.equal(user?.isSuperadmin, false);
  });

  it('changes nothing when the link is opened, as mail scanners do', async () => {
    const email = freshEmail();
    await askForLink(email);
    const { link } = onlyMail();
    const before = await rowsOf(email);

    for (let opened = 0; opened < 3; opened += 1) assert.equal((await openLink(link)).email, email);
    assert.deepEqual(await rowsOf(email), before);
    assert.equal((await choosePassword(tokenOf(link))).location, '/', 'an opened link still works');
  });

  it('keeps no link in the database, only its digest', async () => {
    const email = freshEmail();
    await askForLink(email);
    const [request] = (await rowsOf(email)).requests;
    assert.ok(request?.mailedAt, 'the mail that went out is noted');
    assert.notEqual(request?.tokenHash, tokenOf(onlyMail().link));
  });

  it('tells nobody whether an address has an account', async () => {
    const known = await confirmedReader();
    await getRawDb().delete(abuseCounters);

    const answers = [await askForLink(known), await askForLink(freshEmail())];
    assert.deepEqual(answers[0], answers[1]);
    // Only the owner of the address learns it, from the mail.
    const [toKnown, toStranger] = mails.messages;
    assert.equal(linkIn(toKnown?.text ?? '').pathname, '/sign-in');
    assert.equal(linkIn(toStranger?.text ?? '').pathname, '/verify-email');
  });

  it('answers before the mail is written, so a clock tells nothing either', async () => {
    const sent: EmailMessage[] = [];
    const slowService = new EventEmitter();
    setTransportForTests({
      send: async (message) => {
        await once(slowService, 'ready');
        sent.push(message);
        return { messageId: 'slow' };
      },
    });
    const { email, formToken } = signUpFields(freshEmail());
    const answer = await requestSignUp({ email, language: 'en', network: '198.51.100.4', formToken, trap: '' });
    assert.deepEqual({ answer, sent: sent.length }, { answer: 'on-its-way', sent: 0 });

    while (slowService.listenerCount('ready') === 0) await setImmediate();
    slowService.emit('ready');
    await mailsSettled();
    assert.equal(sent.length, 1);
  });

  it('sends a second mail to nobody on the same day, and does not say so', async () => {
    const email = freshEmail();
    assert.deepEqual(await askForLink(email), await askForLink(email));
    assert.equal(mails.messages.length, 1);
  });

  it('sends the thirtieth mail of a day and not the next one', async () => {
    const at = new Date();
    for (let taken = 1; taken < MAIL_LIMITS.signUp.allPerDay; taken += 1) {
      const stranger = { email: freshEmail(), network: `n${taken}`, form: { id: `f${taken}`, issuedAt: at }, at };
      assert.equal(await takeSignUpMail(getRawDb(), stranger), null);
    }
    assert.equal((await askForLink(freshEmail())).status, 'on-its-way');
    assert.equal((await askForLink(freshEmail())).status, 'closed-today');
    assert.equal(mails.messages.length, 1);
  });

  it('gives one household three links an hour, and tells the fourth person why', async () => {
    // The last half of an IPv6 address is free for the caller to choose.
    const answers: (string | null)[] = [];
    for (const device of ['a', 'b', 'c', 'd']) {
      answers.push((await askForLink(freshEmail(), `2001:db8:1:2::${device}`)).status);
    }
    assert.deepEqual(answers, ['on-its-way', 'on-its-way', 'on-its-way', 'network-busy']);
    assert.equal((await askForLink(freshEmail(), '2001:db8:1:3::a')).status, 'on-its-way', 'the next house has its own');
  });

  it('refuses a robot that posts without the page, too fast, too late or twice', async () => {
    const used = signUpFields(freshEmail());
    await post(signUp.action, { path: '/sign-up', fields: used });
    mails.clear();
    const tokens = ['', 'made up', madeAgo(500), madeAgo(61 * 60 * 1000), used.formToken, madeAgo(10_000).slice(0, -1)];
    for (const formToken of tokens) {
      const answer = await post(signUp.action, { path: '/sign-up', fields: { ...signUpFields(freshEmail()), formToken } });
      assert.equal(answer.status, 'form-refused', `accepted the token "${formToken}"`);
    }
    assert.equal(mails.messages.length, 0);
    const [refused] = await getRawDb().select().from(abuseCounters).where(eq(abuseCounters.key, 'signup-refused-token'));
    assert.equal(refused?.count, tokens.length - 1, 'the used token is counted by the quota, the others here');
  });

  it('answers a robot that fills the hidden field like everybody, and sends nothing', async () => {
    const fields = { ...signUpFields(freshEmail()), leave_empty: 'https://spam.example' };
    const honest = await askForLink(freshEmail());
    mails.clear();
    assert.deepEqual(await post(signUp.action, { path: '/sign-up', fields }), honest);
    assert.equal(mails.messages.length, 0);
  });

  it('hands out a form token only to a script that asks for it', async () => {
    assert.equal((await visit(signUp.loader, { path: '/sign-up' })).formToken, null);
    assert.notEqual((await visit(signUp.loader, { path: '/sign-up?form' })).formToken, null);
  });
});

describe('a sign-up link', () => {
  beforeEach(() => {
    process.env.SIGN_UP = 'open';
  });

  it('lets one of two clicks at the same moment through', async () => {
    const email = freshEmail();
    await askForLink(email);
    const token = tokenOf(onlyMail().link);
    const clicks = await Promise.all([choosePassword(token), choosePassword(token, 'another long password')]);
    assert.deepEqual(clicks.map(({ status }) => status).toSorted(), ['invalid-token', null]);
  });

  it('is dead after a day', async () => {
    const email = freshEmail();
    await askForLink(email);
    const { link } = onlyMail();
    await getRawDb()
      .update(signupRequests)
      .set({ expiresAt: sql`now()` })
      .where(eq(signupRequests.email, email));
    assert.equal((await openLink(link)).email, null);
    assert.equal((await choosePassword(tokenOf(link))).status, 'invalid-token');
    assert.equal(await userByEmail(email), undefined);
  });

  it('is not used up by a password that is refused', async () => {
    const email = freshEmail();
    await askForLink(email);
    const token = tokenOf(onlyMail().link);
    assert.equal((await choosePassword(token, 'short')).status, 'invalid-password');
    const mismatch = { token, password: PASSWORD, passwordConfirm: `${PASSWORD}.` };
    assert.equal((await post(verify.action, { path: '/verify-email', fields: mismatch })).status, 'password-mismatch');
    assert.equal(await userByEmail(email), undefined);
    assert.equal((await choosePassword(token)).location, '/');
  });

  it('cannot change the password of an account that another link has made', async () => {
    const email = freshEmail();
    await askForLink(email);
    const { output } = await cli('invite', email);
    const invited = linkIn(output);
    await choosePassword(tokenOf(onlyMail().link));
    const made = await userByEmail(email);

    assert.equal((await openLink(invited)).email, null);
    assert.equal((await choosePassword(tokenOf(invited), 'a password of the attacker')).status, 'invalid-token');
    assert.deepEqual(await userByEmail(email), made);
    assert.equal(await getRawDb().$count(users, eq(users.email, email)), 1);
  });

  it('does not bring back an account that its reader has deleted', async () => {
    const email = freshEmail();
    await askForLink(email);
    const token = tokenOf(onlyMail().link);
    await choosePassword(token);
    const made = await userByEmail(email);
    assert.deepEqual(await deleteAccount({ userId: made?.id ?? 0, password: PASSWORD }), { status: 'ok' });
    assert.equal((await choosePassword(token)).status, 'invalid-token');
    assert.equal(await userByEmail(email), undefined);
  });

  it('makes one account when two links for one address are used at once', async () => {
    const email = freshEmail();
    const links = [linkIn((await cli('invite', email)).output), linkIn((await cli('invite', email)).output)];
    const answers = await Promise.all(links.map((link) => choosePassword(tokenOf(link))));
    assert.deepEqual(answers.map(({ status }) => status).toSorted(), ['invalid-token', null]);
  });
});

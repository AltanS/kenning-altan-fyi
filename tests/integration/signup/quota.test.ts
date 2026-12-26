/**
 * The mail quota under pressure: it is exact, it gives back what a refused try
 * took, and it names nobody.
 */
import { freshEmail } from './harness';

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it } from 'node:test';

import { and, eq, like, sum } from 'drizzle-orm';

import {
  isFirstCapOfDay,
  MAIL_LIMITS,
  takeResetMail,
  takeSignUpMail,
  type MailRefusal,
} from '../../../app/models/mail-quota.server';
import { getRawDb } from '../../../drizzle/db';
import { abuseCounters } from '../../../drizzle/schema';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const noon = new Date('2026-12-01T12:00:00.000Z');

function later(ms: number): Date {
  return new Date(noon.getTime() + ms);
}

interface Try {
  email?: string;
  network?: string;
  formId?: string;
  at?: Date;
}

/** One try. What a case does not name is new, so it cannot be what refuses the try. */
function ask({ email = freshEmail(), network = randomUUID(), formId = randomUUID(), at = noon }: Try = {}) {
  return takeSignUpMail(getRawDb(), { email, network, form: { id: formId, issuedAt: at }, at });
}

/** How often each answer came. */
function tally(answers: readonly (MailRefusal | null)[]) {
  const counts = new Map<string, number>();
  for (const answer of answers) counts.set(answer ?? 'granted', (counts.get(answer ?? 'granted') ?? 0) + 1);
  return Object.fromEntries(counts);
}

/** What all counters of one kind hold together. */
async function counted(prefix: string): Promise<number> {
  const [row] = await getRawDb()
    .select({ total: sum(abuseCounters.count).mapWith(Number) })
    .from(abuseCounters)
    .where(like(abuseCounters.key, `${prefix}%`));
  return row?.total ?? 0;
}

describe('the sign-up mail quota', () => {
  it('lets exactly 30 of 200 tries through that come at once', async () => {
    const answers = await Promise.all(Array.from({ length: 200 }, () => ask()));
    assert.deepEqual(tally(answers), { granted: MAIL_LIMITS.signUp.allPerDay, all: 200 - MAIL_LIMITS.signUp.allPerDay });
    // The 170 refused tries took a place in four other counters first.
    for (const prefix of ['signup-all-day', 'signup-form', 'signup-address-day', 'signup-address-total', 'signup-network']) {
      assert.equal(await counted(prefix), MAIL_LIMITS.signUp.allPerDay, `${prefix} kept what a refused try took`);
    }
  });

  it('lets one of 200 tries for the same address through', async () => {
    const email = freshEmail();
    const answers = await Promise.all(Array.from({ length: 200 }, () => ask({ email })));
    assert.deepEqual(tally(answers), { granted: 1, address: 199 });
    assert.equal(await counted('signup-all-day'), 1);
  });

  it('gives an address one mail a day and three in all, however many years pass', async () => {
    const email = freshEmail();
    const days = [0, 0, 1, 2, 3, 400];
    const answers: (MailRefusal | null)[] = [];
    for (const day of days) answers.push(await ask({ email, at: later(day * DAY_MS) }));
    assert.deepEqual(answers, [null, 'address', null, null, 'address', 'address']);
  });

  it('gives a network three mails an hour, and the next hour again', async () => {
    const network = '203.0.113.9';
    const answers: (MailRefusal | null)[] = [];
    for (let index = 0; index < 4; index += 1) answers.push(await ask({ network }));
    answers.push(await ask({ network, at: later(HOUR_MS) }));
    assert.deepEqual(answers, [null, null, null, 'network', null]);
  });

  it('takes a form once', async () => {
    const formId = randomUUID();
    assert.equal(await ask({ formId }), null);
    assert.equal(await ask({ formId }), 'form');
  });

  it('starts again on the next day', async () => {
    await Promise.all(Array.from({ length: MAIL_LIMITS.signUp.allPerDay }, () => ask()));
    assert.equal(await ask(), 'all');
    assert.equal(await ask({ at: later(DAY_MS) }), null);
  });

  it('says once a day that the day is used up', async () => {
    const db = getRawDb();
    assert.deepEqual(
      [await isFirstCapOfDay(db, noon), await isFirstCapOfDay(db, noon), await isFirstCapOfDay(db, later(DAY_MS))],
      [true, false, true],
    );
  });

  it('stores no address and no network', async () => {
    const email = freshEmail('visible');
    await ask({ email, network: '203.0.113.77' });
    const keys = await getRawDb().select({ key: abuseCounters.key }).from(abuseCounters);
    assert.equal(keys.length, 5);
    for (const { key } of keys) assert.doesNotMatch(key, /visible|203\.0/);
  });
});

describe('the reset mail quota', () => {
  it('has three a day for an address and a hundred for all', async () => {
    const db = getRawDb();
    const email = freshEmail();
    const same = await Promise.all(Array.from({ length: 10 }, () => takeResetMail(db, { email, at: noon })));
    assert.deepEqual(tally(same), { granted: 3, address: 7 });

    const others = await Promise.all(
      Array.from({ length: 120 }, () => takeResetMail(db, { email: freshEmail(), at: noon })),
    );
    assert.deepEqual(tally(others), { granted: 97, all: 23 });
  });

  it('still has room on a day when sign-up is used up', async () => {
    const day = new Date('2026-12-01T00:00:00.000Z');
    await getRawDb().insert(abuseCounters).values({ key: 'signup-all-day', windowStart: day, count: 30 });
    assert.equal(await ask(), 'all');
    assert.equal(await takeResetMail(getRawDb(), { email: freshEmail(), at: noon }), null);
    const [row] = await getRawDb()
      .select()
      .from(abuseCounters)
      .where(and(eq(abuseCounters.key, 'signup-all-day'), eq(abuseCounters.windowStart, day)));
    assert.equal(row?.count, 30, 'the test wrote the counter that the quota reads');
  });
});

/**
 * What is forgotten, and when.
 */
import { freshEmail } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { forgetOldSignUpData } from '../../../app/middleware/daily-cleaning.server';
import { takeSignUpMail } from '../../../app/models/mail-quota.server';
import { getRawDb } from '../../../drizzle/db';
import { abuseCounters, signupRequests } from '../../../drizzle/schema';

const DAY_MS = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-01T12:00:00.000Z');

function daysAgo(days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

describe('the daily cleaning', () => {
  it('forgets an address a week after its link ended, and the request after a month', async () => {
    const db = getRawDb();
    await db.insert(signupRequests).values(
      [-1, 6, 8, 31].map((days) => ({
        email: `ended-${days}@example.invalid`,
        tokenHash: `ended ${days}`,
        language: 'en' as const,
        expiresAt: daysAgo(days),
      })),
    );
    await forgetOldSignUpData(db, now);
    const left = await db
      .select({ token: signupRequests.tokenHash, email: signupRequests.email })
      .from(signupRequests)
      .orderBy(signupRequests.expiresAt);
    assert.deepEqual(left, [
      { token: 'ended 8', email: null },
      { token: 'ended 6', email: 'ended-6@example.invalid' },
      { token: 'ended -1', email: 'ended--1@example.invalid' },
    ]);
  });

  it('removes old counters, but not the one that makes three mails the end', async () => {
    const db = getRawDb();
    const email = freshEmail();
    const ask = (id: string, at: Date) => takeSignUpMail(db, { email, network: id, form: { id, issuedAt: at }, at });
    for (const days of [90, 80, 70]) assert.equal(await ask(`form ${days}`, daysAgo(days)), null);
    await db.insert(abuseCounters).values({ key: 'ip:recent', windowStart: daysAgo(29), count: 1 });

    await forgetOldSignUpData(db, now);
    const kinds = (await db.select().from(abuseCounters)).map(({ key }) => key.split(':')[0]);
    assert.deepEqual(kinds.toSorted(), ['ip', 'signup-address-total']);
    assert.equal(await ask('form today', now), 'address');
  });
});

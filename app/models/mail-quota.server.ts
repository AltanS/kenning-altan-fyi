/**
 * How many mails may go out, counted in the database.
 *
 * ONE QUOTA FOR EVERY DOOR. Each form used to count its own mails in memory, so
 * three doors had three allowances and every deploy gave them back. Here all
 * mails of one kind share one budget, whatever asked for them.
 *
 * ALL COUNTERS OF ONE MAIL, OR NONE. They are taken in one transaction. When one
 * is full, the others get theirs back: a refused try costs its reader nothing.
 * They are always taken in the same order, so two tries cannot wait for each
 * other, and the busiest row is locked last.
 *
 * THE LIMIT IS IN THE STATEMENT. A read followed by a write lets two tries see
 * the same number. `ON CONFLICT DO UPDATE ... WHERE count < limit` waits for the
 * other one and then looks again, so the quota holds however many come at once.
 *
 * NOTHING HERE NAMES ANYBODY. As every row of `abuse_counters`, a key is a
 * peppered hash. Refused robots are counted without even that.
 *
 * SOMEBODY CAN USE UP A DAY ON PURPOSE. Then nobody signs up until midnight UTC.
 * Reset mails have a budget of their own, so existing accounts do not notice.
 */
import { and, lt, notLike, sql } from 'drizzle-orm';

import { counterKey } from '#app/lib/abuse/rate-limit.server';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { abuseCounters } from '#drizzle/schema';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export const MAIL_LIMITS = {
  signUp: { addressPerDay: 1, addressInTotal: 3, networkPerHour: 3, allPerDay: 30 },
  reset: { addressPerDay: 3, allPerDay: 100 },
} as const;

/** The window of a counter that never starts again. */
const FOREVER = new Date(0);

/** The one kind of counter that has to outlive the cleaning, see {@link forgetOldCounters}. */
const TOTAL_PREFIX = 'signup-address-total:';
const COUNTERS_KEPT_DAYS = 30;

/** Which limit was met. `form`: the form token was used before. `all`: the budget of the day. */
export type MailRefusal = 'form' | 'address' | 'network' | 'all';

interface Counter {
  refusal: MailRefusal;
  key: string;
  windowStart: Date;
  limit: number;
}

/** Thrown inside the transaction, so that Postgres gives back what was taken before. */
class CounterFullError extends Error {
  constructor(readonly refusal: MailRefusal) {
    super(`mail quota: ${refusal}`);
  }
}

export interface SignUpMailInput {
  email: string;
  network: string;
  /** The form this try came from. It works once. */
  form: { id: string; issuedAt: Date };
  at: Date;
}

/** Takes one sign-up mail out of every budget it touches. `null` means it may go out. */
export function takeSignUpMail(db: DictionaryDb, input: SignUpMailInput): Promise<MailRefusal | null> {
  const { email, network, form, at } = input;
  const { addressPerDay, addressInTotal, networkPerHour, allPerDay } = MAIL_LIMITS.signUp;
  const day = floorTo(at, DAY_MS);
  return takeAll(db, [
    { refusal: 'form', key: counterKey('signup-form', form.id), windowStart: floorTo(form.issuedAt, DAY_MS), limit: 1 },
    { refusal: 'address', key: counterKey('signup-address-day', email), windowStart: day, limit: addressPerDay },
    { refusal: 'address', key: counterKey('signup-address-total', email), windowStart: FOREVER, limit: addressInTotal },
    {
      refusal: 'network',
      key: counterKey('signup-network-hour', network),
      windowStart: floorTo(at, HOUR_MS),
      limit: networkPerHour,
    },
    { refusal: 'all', key: 'signup-all-day', windowStart: day, limit: allPerDay },
  ]);
}

/** Takes one reset mail. Its budgets are apart from sign-up, so a flood there locks nobody out here. */
export function takeResetMail(db: DictionaryDb, input: { email: string; at: Date }): Promise<MailRefusal | null> {
  const { addressPerDay, allPerDay } = MAIL_LIMITS.reset;
  const day = floorTo(input.at, DAY_MS);
  return takeAll(db, [
    { refusal: 'address', key: counterKey('reset-address-day', input.email), windowStart: day, limit: addressPerDay },
    { refusal: 'all', key: 'reset-all-day', windowStart: day, limit: allPerDay },
  ]);
}

/** Whether this is the first time today that sign-up ran out of mails. The log line is written once a day. */
export function isFirstCapOfDay(db: DictionaryDb, at: Date): Promise<boolean> {
  return take(db, { key: 'signup-cap-reached', windowStart: floorTo(at, DAY_MS), limit: 1 });
}

/** The two ways a robot gives itself away on the form. */
export type FormRefusal = 'trap' | 'token';

/** Counts a refused form, so that a week of numbers can say what kind of robots come. */
export async function countFormRefusal(db: DictionaryDb, input: { kind: FormRefusal; at: Date }): Promise<void> {
  await db
    .insert(abuseCounters)
    .values({ key: `signup-refused-${input.kind}`, windowStart: floorTo(input.at, DAY_MS), count: 1 })
    .onConflictDoUpdate({
      target: [abuseCounters.key, abuseCounters.windowStart],
      set: { count: sql`${abuseCounters.count} + 1` },
    });
}

/**
 * Removes the counters nobody will ask for again.
 *
 * THE TOTAL PER ADDRESS STAYS. It is what makes "three in total" true. It holds
 * a keyed hash and a small number, never the address.
 */
export async function forgetOldCounters(db: DictionaryDb, at: Date): Promise<void> {
  const oldest = new Date(at.getTime() - COUNTERS_KEPT_DAYS * DAY_MS);
  await db
    .delete(abuseCounters)
    .where(and(lt(abuseCounters.windowStart, oldest), notLike(abuseCounters.key, `${TOTAL_PREFIX}%`)));
}

async function takeAll(db: DictionaryDb, counters: readonly Counter[]): Promise<MailRefusal | null> {
  try {
    await db.transaction(async (tx) => {
      for (const counter of counters) {
        if (!(await take(tx, counter))) throw new CounterFullError(counter.refusal);
      }
    });
    return null;
  } catch (cause) {
    if (cause instanceof CounterFullError) return cause.refusal;
    throw cause;
  }
}

/** One statement. No row back means that the counter is full. */
async function take(db: DictionaryDb, { key, windowStart, limit }: Omit<Counter, 'refusal'>): Promise<boolean> {
  const taken = await db
    .insert(abuseCounters)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [abuseCounters.key, abuseCounters.windowStart],
      set: { count: sql`${abuseCounters.count} + 1` },
      setWhere: lt(abuseCounters.count, limit),
    })
    .returning({ count: abuseCounters.count });
  return taken.length > 0;
}

function floorTo(at: Date, windowMs: number): Date {
  return new Date(Math.floor(at.getTime() / windowMs) * windowMs);
}

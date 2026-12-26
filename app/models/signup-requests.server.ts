/**
 * The links that make an account: writing one, reading one, using one.
 *
 * READING A LINK CHANGES NOTHING. Mail programs and scanners open links before
 * their reader does. Only {@link confirmSignUp} writes, and only a posted
 * password calls it.
 *
 * AN ADDRESS THAT HAS A CONFIRMED ACCOUNT CANNOT BE TAKEN OVER. A second link for
 * the same address dies the moment the first one is used, because the statement
 * that writes the user refuses to touch a confirmed one.
 *
 * AN OLD USER ROW THAT NEVER CONFIRMED IS REPLACED. Whoever typed its password
 * was never shown to own the address, so that password is thrown away.
 *
 * THE DATABASE IS A PARAMETER, NEVER AN IMPORT, as in the other models.
 */
import { and, eq, gt, isNotNull, isNull, lt } from 'drizzle-orm';

import type { LanguageCode } from '#app/i18n/language-prefs';
import { expiryFor, generateToken, hashToken } from '#app/lib/auth/tokens';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { signupRequests, users } from '#drizzle/schema';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Counted from the end of the link's life. */
const ADDRESS_KEPT_DAYS = 7;
const REQUEST_KEPT_DAYS = 30;

export interface SignUpLink {
  id: string;
  /** The raw token. It exists here and in the link, and nowhere else. */
  token: string;
  expiresAt: Date;
}

export async function createSignUpRequest(
  db: DictionaryDb,
  { email, language, at }: { email: string; language: LanguageCode; at: Date },
): Promise<SignUpLink> {
  const token = generateToken();
  const expiresAt = expiryFor({ kind: 'verify', now: at });
  const [created] = await db
    .insert(signupRequests)
    .values({ email, language, tokenHash: hashToken(token), createdAt: at, expiresAt })
    .returning({ id: signupRequests.id });
  if (created === undefined) throw new Error('The sign-up request was not written');
  return { id: created.id, token, expiresAt };
}

export async function markMailed(db: DictionaryDb, { id, at }: { id: string; at: Date }): Promise<void> {
  await db.update(signupRequests).set({ mailedAt: at }).where(eq(signupRequests.id, id));
}

/** The address behind a link that can still be used, else `null`. */
export async function readSignUpRequest(
  db: DictionaryDb,
  { token, at }: { token: string; at: Date },
): Promise<string | null> {
  const [request] = await db
    .select({ email: signupRequests.email })
    .from(signupRequests)
    .leftJoin(users, and(eq(users.email, signupRequests.email), isNotNull(users.emailVerifiedAt)))
    .where(and(isUsable({ token, at }), isNull(users.id)));
  return request?.email ?? null;
}

/** Thrown inside the transaction, so that the link is not used up for nothing. */
class AddressTakenError extends Error {}

/**
 * Uses a link: writes the account, confirmed and with this password.
 *
 * Marking the link is one statement with its test in it, so of two clicks at the
 * same moment exactly one goes on.
 *
 * @returns the id of the user, or `null` for a link that is used, expired, unknown or overtaken.
 */
export async function confirmSignUp(
  db: DictionaryDb,
  { token, passwordHash, at }: { token: string; passwordHash: string; at: Date },
): Promise<number | null> {
  try {
    return await db.transaction(async (tx) => {
      const [request] = await tx
        .update(signupRequests)
        .set({ confirmedAt: at })
        .where(isUsable({ token, at }))
        .returning({ email: signupRequests.email });
      if (request === undefined || request.email === null) return null;

      const proven = { passwordHash, emailVerifiedAt: at, passwordChangedAt: at };
      const [user] = await tx
        .insert(users)
        .values({ email: request.email, ...proven })
        .onConflictDoUpdate({ target: users.email, set: { ...proven, updatedAt: at }, setWhere: isNull(users.emailVerifiedAt) })
        .returning({ id: users.id });
      if (user === undefined) throw new AddressTakenError();
      return user.id;
    });
  } catch (cause) {
    if (cause instanceof AddressTakenError) return null;
    throw cause;
  }
}

/** Forgets the address of a link a week after its end, and the whole request some weeks later. */
export async function forgetOldRequests(db: DictionaryDb, at: Date): Promise<void> {
  await db.delete(signupRequests).where(lt(signupRequests.expiresAt, daysBefore(at, REQUEST_KEPT_DAYS)));
  await db
    .update(signupRequests)
    .set({ email: null })
    .where(and(isNotNull(signupRequests.email), lt(signupRequests.expiresAt, daysBefore(at, ADDRESS_KEPT_DAYS))));
}

function isUsable({ token, at }: { token: string; at: Date }) {
  return and(
    eq(signupRequests.tokenHash, hashToken(token)),
    isNotNull(signupRequests.email),
    isNull(signupRequests.confirmedAt),
    gt(signupRequests.expiresAt, at),
  );
}

function daysBefore(at: Date, days: number): Date {
  return new Date(at.getTime() - days * DAY_MS);
}

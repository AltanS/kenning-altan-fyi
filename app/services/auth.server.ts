/**
 * The server half of the account: sign up, sign in, reset, change, delete.
 *
 * ── It never says which half of a credential was wrong ────────────────────
 *
 * {@link signIn} answers the same for an unknown address, a wrong password and
 * an address nobody ever confirmed. {@link requestSignUp} and
 * {@link requestPasswordReset} answer the same whether or not the address is on
 * file, and they answer BEFORE they look, so a stopwatch learns nothing either.
 * Every one of those is a decision made HERE rather than in a screen, because
 * an enumeration oracle is built by the one caller that forgets to be careful.
 *
 * ── There is no account before the link ───────────────────────────────────
 *
 * Asking for an account writes no user. The mailed link does, and only when a
 * password is posted from it. So a typed address is worth nothing to a robot,
 * and a mail scanner that opens links makes nobody an account.
 *
 * ROWS FROM BEFORE THAT RULE STILL EXIST: users whose address was never
 * confirmed. They are inert. They cannot sign in, they get no mail, no link that
 * was mailed to them works any more, and the one way to turn such a row into an
 * account is a new sign-up link, which throws their old password away.
 *
 * ── A token is consumed in one statement ──────────────────────────────────
 *
 * Spending a link is a single UPDATE with the "unused and unexpired" test in the
 * WHERE clause. Zero rows means used, expired or unknown, and the three are
 * indistinguishable on purpose. A read-then-write pair here would let two clicks
 * on the same link both pass the read, which for a reset link means two
 * different new passwords both being accepted.
 *
 * ── A password change is a session epoch ──────────────────────────────────
 *
 * {@link changePassword} and {@link resetPassword} bump
 * `users.password_changed_at` and hand back a FRESH session cookie, so the tab
 * that made the change stays signed in and every other session dies on its next
 * request (`app/middleware/auth.ts` compares the cookie's `issuedAt` against
 * that column). There is no session table to sweep and nothing to get out of
 * step.
 */
import bcrypt from 'bcryptjs';
import { and, eq, exists, isNotNull, isNull, sql } from 'drizzle-orm';

import { getRawDb } from '#drizzle/db';
import { appSettings, appSettingsAudit, users, userTokens, type SelectUser } from '#drizzle/schema';
import { CONFIG } from '#app/config';
import { existingAccountTemplate } from '#app/emails/existing-account';
import { getServerT } from '#app/emails/i18n.server';
import { resetPasswordTemplate } from '#app/emails/reset-password';
import { verifyEmailTemplate } from '#app/emails/verify-email';
import type { LanguageCode } from '#app/i18n/language-prefs';
import { normalizeEmail } from '#app/lib/auth/email';
import { isAcceptablePassword } from '#app/lib/auth/password-rule';
import { SIGN_IN_PATH } from '#app/lib/auth/paths';
import { buildTokenUrl, expiryFor, generateToken, hashToken } from '#app/lib/auth/tokens';
import { createComponentLogger } from '#app/lib/logger';
import { revokeAllOAuthForUser } from '#app/lib/mcp/tokens.server';
import { readFormToken } from '#app/middleware/form-token.server';
import { countFormRefusal, isFirstCapOfDay, takeResetMail, takeSignUpMail } from '#app/models/mail-quota.server';
import { confirmSignUp, createSignUpRequest, markMailed, readSignUpRequest } from '#app/models/signup-requests.server';
import { MailError, sendMail } from '#app/services/email.server';
import { commitUserSession } from '#app/services/session.server';

const log = createComponentLogger('Auth');

/** bcryptjs work factor. Ten is the reference implementation's, and it is what the stored hashes are written with. */
const BCRYPT_COST = 10;

/** Where the two mailed links land. */
const VERIFY_PATH = '/verify-email';
const RESET_PATH = '/reset-password';

/**
 * What the sign-up form is told.
 *
 * `on-its-way` SAYS NOTHING ABOUT THE ADDRESS. It covers a new one, one with an
 * account, one that has had its mail for today, and a robot that filled the
 * hidden field. The other answers are about this installation, this network or
 * this form, and are safe to say.
 */
export type SignUpAnswer = 'on-its-way' | 'closed' | 'closed-today' | 'network-busy' | 'form-refused';

export interface SignUpInput {
  /** As `parseEmail` returned it. */
  email: string;
  language: LanguageCode;
  /** From `clientNetwork`. */
  network: string;
  /** The token that the page's script fetched. */
  formToken: string;
  /** The field no person can see. */
  trap: string;
}

/** The outcome of using a sign-up link or a reset link. */
export type NewPasswordResult =
  | { status: 'ok'; userId: number; setCookie: string }
  | { status: 'invalid-token' }
  | { status: 'invalid-password' };

/** The outcome of a sign-in attempt. One refusal for every cause, see {@link signIn}. */
export type SignInResult = { status: 'ok'; user: SelectUser } | { status: 'refused' };

/** The outcome of closing an account. */
export type DeleteResult = { status: 'ok' } | { status: 'wrong-password' };

/** The outcome of changing a password while signed in. */
export type ChangeResult = { status: 'ok'; setCookie: string } | { status: 'wrong-password' } | { status: 'invalid-password' };

/** Asks for a sign-up link. The mail is written after the answer. */
export async function requestSignUp(input: SignUpInput): Promise<SignUpAnswer> {
  if (CONFIG.signUp.mode !== 'open') return 'closed';

  const db = getRawDb();
  const at = new Date();
  if (input.trap !== '') {
    await countFormRefusal(db, { kind: 'trap', at });
    // The robot is told what everybody is told. A refusal would teach it.
    return 'on-its-way';
  }
  const form = readFormToken(input.formToken, at);
  if (form === null) {
    await countFormRefusal(db, { kind: 'token', at });
    return 'form-refused';
  }

  const refusal = await takeSignUpMail(db, { email: input.email, network: input.network, form, at });
  switch (refusal) {
    case null:
      afterTheAnswer(() => mailSignUpLink({ email: input.email, language: input.language }));
      return 'on-its-way';
    case 'address':
      return 'on-its-way';
    case 'form':
      return 'form-refused';
    case 'network':
      return 'network-busy';
    case 'all':
      if (await isFirstCapOfDay(db, at)) log.warn('signup_mail_cap_reached');
      return 'closed-today';
  }
}

/** What {@link inviteToSignUp} hands to whoever invites. */
export type Invitation = { status: 'invited'; url: string; expiresAt: Date } | { status: 'has-account' };

/**
 * A sign-up link for one address, for an operator to hand over. No mail goes out
 * and no quota is touched, so it works on a day when sign-up is closed, and for
 * an address that has had its three mails.
 */
export async function inviteToSignUp(input: { email: string; language: LanguageCode }): Promise<Invitation> {
  const email = normalizeEmail(input.email);
  if ((await findConfirmedUser(email)) !== null) return { status: 'has-account' };

  const link = await createSignUpRequest(getRawDb(), { email, language: input.language, at: new Date() });
  return { status: 'invited', url: mailedUrl({ path: VERIFY_PATH, token: link.token }), expiresAt: link.expiresAt };
}

/** The address a sign-up link was made for, or `null` for a link that does not work any more. It uses nothing up. */
export function readSignUpLink(rawToken: string): Promise<string | null> {
  return readSignUpRequest(getRawDb(), { token: rawToken, at: new Date() });
}

/**
 * Makes the account behind a sign-up link and signs its reader in.
 *
 * A LINK IS LOOKED UP BEFORE THE PASSWORD IS HASHED, because the hash is the
 * expensive part and an invented token must not buy one.
 */
export async function completeSignUp(input: {
  rawToken: string;
  password: string;
  request: Request;
}): Promise<NewPasswordResult> {
  if (!isAcceptablePassword(input.password)) return { status: 'invalid-password' };
  if ((await readSignUpLink(input.rawToken)) === null) return { status: 'invalid-token' };

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  const at = new Date();
  const userId = await confirmSignUp(getRawDb(), { token: input.rawToken, passwordHash, at });
  if (userId === null) return { status: 'invalid-token' };

  log.info('Account made', { userId });
  return { status: 'ok', userId, setCookie: await commitUserSession({ request: input.request, userId, issuedAt: at }) };
}

/**
 * The user behind an address and password.
 *
 * ONE REFUSAL FOR EVERY CAUSE: an unknown address, a wrong password, and a row
 * whose address was never confirmed. The last one is refused even with the right
 * password. Anybody could write such a row for anybody's address, so knowing its
 * password proves nothing, and the way on is a sign-up link, not this form.
 *
 * THE BCRYPT COMPARISON ALWAYS RUNS, also when there is no row at all, so the
 * causes cost the same time as well. Without it "no such user" returns in
 * microseconds and "wrong password" in ~80ms, which is an enumeration oracle
 * with a stopwatch.
 *
 * @param input.email the address as typed.
 * @param input.password the password as typed.
 * @returns the user, or the one refusal.
 */
export async function signIn(input: { email: string; password: string }): Promise<SignInResult> {
  const user = await findUser(normalizeEmail(input.email));
  const matches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);

  if (user === undefined || !matches || user.emailVerifiedAt === null) return { status: 'refused' };
  return { status: 'ok', user };
}

/**
 * Asks for a reset link. It returns before anything is looked up, and the mail,
 * if there is one, goes out on its own.
 *
 * Only a confirmed account is mailed. An address that never confirmed gets
 * nothing here: a reset link would turn that row into an account, past the
 * switch that closes sign-up.
 */
export function requestPasswordReset(input: { email: string; language: LanguageCode }): void {
  afterTheAnswer(() => mailResetLink({ email: normalizeEmail(input.email), language: input.language }));
}

/**
 * Spends a reset link, sets the new password, and hands back a fresh session.
 *
 * THE RETURNED COOKIE IS WHY THE CHANGING TAB SURVIVES. Bumping
 * `password_changed_at` invalidates every session issued earlier, this one
 * included, so the caller must set the cookie this function returns or it signs
 * the reader out of the browser they just proved themselves in.
 *
 * @param input.rawToken the token from the URL.
 * @param input.password the new password as typed.
 * @param input.request the incoming request, for the cookie this returns.
 * @returns the user id and a `Set-Cookie` value, or a refusal.
 */
export async function resetPassword(input: {
  rawToken: string;
  password: string;
  request: Request;
}): Promise<NewPasswordResult> {
  if (!isAcceptablePassword(input.password)) return { status: 'invalid-password' };

  const userId = await consumeResetToken(input.rawToken);
  if (userId === null) return { status: 'invalid-token' };

  const issuedAt = await writeNewPassword({ userId, password: input.password });
  const setCookie = await commitUserSession({ request: input.request, userId, issuedAt });
  return { status: 'ok', userId, setCookie };
}

/**
 * Replaces a signed-in user's password, keeping this browser signed in.
 *
 * @param input.userId the signed-in user.
 * @param input.current the current password, as typed.
 * @param input.next the new password, as typed.
 * @param input.request the incoming request, for the cookie this returns.
 * @returns a `Set-Cookie` value, or a refusal.
 */
export async function changePassword(input: {
  userId: number;
  current: string;
  next: string;
  request: Request;
}): Promise<ChangeResult> {
  if (!isAcceptablePassword(input.next)) return { status: 'invalid-password' };

  const user = await getRawDb().query.users.findFirst({ where: eq(users.id, input.userId) });
  if (!user || !(await bcrypt.compare(input.current, user.passwordHash))) return { status: 'wrong-password' };

  const issuedAt = await writeNewPassword({ userId: input.userId, password: input.next });
  const setCookie = await commitUserSession({ request: input.request, userId: input.userId, issuedAt });
  return { status: 'ok', setCookie };
}

/**
 * Removes a user and everything hanging off them, on proof of the password.
 *
 * THE PASSWORD IS THE CONFIRMATION, and it replaces the "type DELETE to
 * confirm" dialog this screen used to carry. A dialog asks whether the person
 * at the keyboard meant it; the password asks whether the person at the
 * keyboard is the owner, which is the question that matters on a phone somebody
 * left unlocked on a table.
 *
 * EVERY TABLE WITH A ROW OF THIS PERSON POINTS AT `users`, and the database
 * deletes those rows in the same statement. So there is no cleanup job to forget,
 * and no window in which a row outlives its owner. That holds for the tables of
 * the old app too. `account-deletion.test.ts` fails for a new table that it does
 * not know.
 *
 * TWO OLD TABLES NAME THE OWNER IN PLAIN COLUMNS, who changed a setting of the old
 * app. No constraint reaches those, so they are emptied here, in the same
 * transaction.
 *
 * WHAT STAYS NAMES NOBODY. The questions and sentences that the old app put into
 * its shared record stay there without a link to an account, as the privacy page
 * says. A public course is gone from the caches of others five minutes later.
 *
 * @param input.userId the signed-in user.
 * @param input.password the current password, as typed.
 * @returns `ok`, or `wrong-password` with nothing removed.
 */
export async function deleteAccount(input: { userId: number; password: string }): Promise<DeleteResult> {
  const user = await getRawDb().query.users.findFirst({ where: eq(users.id, input.userId) });
  if (!user || !(await bcrypt.compare(input.password, user.passwordHash))) return { status: 'wrong-password' };

  await getRawDb().transaction(async (tx) => {
    const actor = String(input.userId);
    await tx.update(appSettings).set({ updatedBy: null }).where(eq(appSettings.updatedBy, actor));
    await tx.update(appSettingsAudit).set({ actorUserId: null, actorEmail: null }).where(eq(appSettingsAudit.actorUserId, actor));
    await tx.delete(users).where(eq(users.id, input.userId));
  });
  return { status: 'ok' };
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

/**
 * A bcrypt hash of a value nobody holds, compared against when no user row
 * exists. Generated once at module load rather than written as a literal, so it
 * cannot be recognised in a source dump as "the unknown-user branch".
 */
const DUMMY_HASH = bcrypt.hashSync('this password authenticates nobody', BCRYPT_COST);

function findUser(email: string): Promise<SelectUser | undefined> {
  return getRawDb().query.users.findFirst({ where: eq(users.email, email) });
}

/** A user who may be told that they exist. */
async function findConfirmedUser(email: string): Promise<SelectUser | null> {
  const user = await findUser(email);
  return user === undefined || user.emailVerifiedAt === null ? null : user;
}

/**
 * The link of a mail. It starts with `APP_URL` and never with the host of the
 * request: whoever sends the request writes that host, and could have our mail
 * point at a page of their own.
 */
function mailedUrl(input: { path: string; token: string }): string {
  return buildTokenUrl({ origin: CONFIG.app.url, ...input });
}

/** The mails that are being written right now. Only a test waits for them. */
const underway = new Set<Promise<void>>();

/**
 * Does the part of a request whose length would give something away, without
 * keeping the answer waiting.
 *
 * A FAILURE IS LOGGED AND NOT RETRIED. The reader has their answer already, and a
 * queue would be a second thing that can be wrong about whether a mail went out.
 * The log names no address.
 */
function afterTheAnswer(work: () => Promise<void>): void {
  const task = tryOnce(work).finally(() => underway.delete(task));
  underway.add(task);
}

async function tryOnce(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (cause) {
    // The text of a mail service can repeat the address it refused, so only its code is logged.
    const reason = cause instanceof MailError ? cause.code : String(cause);
    log.error('A mail did not go out', { reason });
  }
}

/** Resolves when no mail is being written. For tests. */
export async function mailsSettled(): Promise<void> {
  await Promise.all(underway);
}

/** The sign-up link, or the news that there is an account already. Both come out of the same quota. */
async function mailSignUpLink({ email, language }: { email: string; language: LanguageCode }): Promise<void> {
  const t = getServerT(language);
  if ((await findConfirmedUser(email)) !== null) {
    await sendMail({ to: email, ...existingAccountTemplate(t, { url: new URL(SIGN_IN_PATH, CONFIG.app.url).href }) });
    return;
  }

  const db = getRawDb();
  const link = await createSignUpRequest(db, { email, language, at: new Date() });
  await sendMail({ to: email, ...verifyEmailTemplate(t, { url: mailedUrl({ path: VERIFY_PATH, token: link.token }) }) });
  await markMailed(db, { id: link.id, at: new Date() });
}

async function mailResetLink({ email, language }: { email: string; language: LanguageCode }): Promise<void> {
  const user = await findConfirmedUser(email);
  if (user === null) return;

  const refusal = await takeResetMail(getRawDb(), { email, at: new Date() });
  if (refusal !== null) {
    log.warn('A reset mail was held back by its quota', { userId: user.id, refusal });
    return;
  }
  const token = await mintResetToken(user.id);
  await sendMail({ to: email, ...resetPasswordTemplate(getServerT(language), { url: mailedUrl({ path: RESET_PATH, token }) }) });
}

/** Writes a reset token and returns the raw value, which exists nowhere else afterwards. */
async function mintResetToken(userId: number): Promise<string> {
  const token = generateToken();
  await getRawDb().insert(userTokens).values({
    userId,
    kind: 'reset',
    tokenHash: hashToken(token),
    expiresAt: expiryFor({ kind: 'reset', now: new Date() }),
  });
  return token;
}

/**
 * Spends a reset token, atomically, and returns its user.
 *
 * ONE STATEMENT. The "unused and unexpired" test is in the WHERE clause and the
 * row is stamped in the same UPDATE, so two concurrent clicks on the same link
 * cannot both succeed: exactly one of them matches a row.
 *
 * ONLY FOR A CONFIRMED USER, whatever the token says. No such token is written
 * for anybody else, and a row that was written some other way opens nothing.
 *
 * Tokens of the kind `verify` still lie in this table from the old sign-up.
 * Nothing reads them, so the links in those mails are dead.
 */
async function consumeResetToken(rawToken: string): Promise<number | null> {
  const db = getRawDb();
  const confirmedOwner = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.id, userTokens.userId), isNotNull(users.emailVerifiedAt)));
  const [row] = await db
    .update(userTokens)
    .set({ usedAt: sql`now()` })
    .where(
      and(
        eq(userTokens.tokenHash, hashToken(rawToken)),
        eq(userTokens.kind, 'reset'),
        isNull(userTokens.usedAt),
        sql`${userTokens.expiresAt} > now()`,
        exists(confirmedOwner),
      ),
    )
    .returning({ userId: userTokens.userId });

  // Used, expired or never existed. The three are one answer on purpose: a
  // caller that could tell them apart would be telling an attacker too.
  return row?.userId ?? null;
}

/** Writes the new hash and moves the session epoch. Returns the instant the caller's fresh session must carry. */
async function writeNewPassword(input: { userId: number; password: string }): Promise<Date> {
  const passwordChangedAt = new Date();
  await getRawDb()
    .update(users)
    .set({ passwordHash: await bcrypt.hash(input.password, BCRYPT_COST), passwordChangedAt })
    .where(eq(users.id, input.userId));
  await revokeAllOAuthForUser(getRawDb(), input.userId);
  return passwordChangedAt;
}

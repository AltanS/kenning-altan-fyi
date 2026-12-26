/**
 * The database of the sync tests, mails that are only collected, and posts to the
 * real account routes.
 *
 * IMPORT THIS FILE FIRST, for the reason `../sync/harness` gives.
 */
import '../sync/harness';

import assert from 'node:assert/strict';
import { after, beforeEach } from 'node:test';

import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { RouterContextProvider, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';

import { CLIENT_IP_HEADER, resetRateLimits } from '../../../app/middleware/rate-limit';
import { issueFormToken } from '../../../app/middleware/form-token.server';
import { mailsSettled } from '../../../app/services/auth.server';
import { createMemoryTransport, setTransportForTests } from '../../../app/services/email.server';
import { getRawDb } from '../../../drizzle/db';
import { abuseCounters, users, type SelectUser } from '../../../drizzle/schema';

export const PASSWORD = 'a long enough password';
export const OLD_PASSWORD = 'typed by nobody in particular';

/** Not the address of the app. A link in a mail must never start with it. */
const REQUEST_ORIGIN = 'https://host-the-caller-made-up.test';

export const mails = createMemoryTransport();

beforeEach(async () => {
  setTransportForTests(mails);
  mails.clear();
  resetRateLimits();
  delete process.env.SIGN_UP;
  await getRawDb().delete(abuseCounters);
});

after(() => {
  setTransportForTests(null);
  delete process.env.SIGN_UP;
});

let lastNumber = 0;

function nextNumber(): number {
  lastNumber += 1;
  return lastNumber;
}

export function freshEmail(label = 'reader'): string {
  return `${label}-${nextNumber()}@example.invalid`;
}

/** A network nobody else in this file uses, so that only the case that wants to meets its limit. */
function freshNetwork(): string {
  const number = nextNumber();
  return `10.${Math.floor(number / 250)}.${number % 250}.7`;
}

function argsFor(request: Request): LoaderFunctionArgs & ActionFunctionArgs {
  const url = new URL(request.url);
  return { request, url, pattern: url.pathname, params: {}, context: new RouterContextProvider() };
}

/** What a loader gives back for one address. */
export function visit<T>(
  loader: (args: LoaderFunctionArgs) => T,
  { path, cookie }: { path: string; cookie?: string },
): T {
  const headers = new Headers(cookie === undefined ? {} : { cookie });
  return loader(argsFor(new Request(new URL(path, REQUEST_ORIGIN), { headers })));
}

interface FormAnswer {
  status: string;
}

/** What an action can give back: a redirect, a body with a status, or a body alone. */
type ActionResult = Response | FormAnswer | { data: FormAnswer; init: ResponseInit | null };

export interface Posted {
  code: number;
  /** What the form is told. `null` after a redirect. */
  status: string | null;
  location: string | null;
  /** As a browser sends it back. `null` when no session was opened. */
  cookie: string | null;
}

/** Posts a form as a browser does, and waits until the mail it asked for is written. */
export async function post(
  action: (args: ActionFunctionArgs) => Promise<ActionResult>,
  { path, fields, network = freshNetwork() }: { path: string; fields: Record<string, string>; network?: string },
): Promise<Posted> {
  const request = new Request(new URL(path, REQUEST_ORIGIN), {
    method: 'POST',
    body: new URLSearchParams(fields),
    headers: { [CLIENT_IP_HEADER]: network },
  });
  const answer = readAnswer(await action(argsFor(request)));
  await mailsSettled();
  return answer;
}

function readAnswer(result: ActionResult): Posted {
  if (result instanceof Response) {
    const cookie = result.headers.get('Set-Cookie')?.split(';')[0] ?? null;
    return { code: result.status, status: null, location: result.headers.get('Location'), cookie };
  }
  if ('data' in result) {
    return { code: result.init?.status ?? 200, status: result.data.status, location: null, cookie: null };
  }
  return { code: 200, status: result.status, location: null, cookie: null };
}

/** The sign-up form as a person sends it: fetched ten seconds ago, the hidden field left alone. */
export function signUpFields(email: string) {
  return { email, formToken: issueFormToken(new Date(Date.now() - 10_000)), leave_empty: '' };
}

/** The one link in a mail. */
export function linkIn(text: string): URL {
  const links = text.match(/https?:\/\/\S+/g) ?? [];
  assert.equal(links.length, 1, `a mail carries exactly one link:\n${text}`);
  return new URL(links[0] ?? '');
}

/** The one mail that went out in this case, with its link. */
export function onlyMail() {
  const [mail, ...others] = mails.messages;
  assert.ok(mail !== undefined && others.length === 0, `expected one mail, got ${mails.messages.length}`);
  return { to: mail.to, link: linkIn(mail.text) };
}

/** A row as the old sign-up left it: somebody typed an address and a password, and nobody ever confirmed. */
export async function oldUnconfirmedUser(): Promise<SelectUser> {
  const [user] = await getRawDb()
    .insert(users)
    .values({ email: freshEmail('old'), passwordHash: await bcrypt.hash(OLD_PASSWORD, 4) })
    .returning();
  assert.ok(user);
  return user;
}

export function userByEmail(email: string): Promise<SelectUser | undefined> {
  return getRawDb().query.users.findFirst({ where: eq(users.email, email) });
}

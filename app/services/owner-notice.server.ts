/**
 * The mail that tells the owner of the server that a queue of `/super/courses` has something in it again.
 *
 * ONE MAIL PER QUEUE, NOT PER ENTRY. The callers send it only for the first entry of an empty queue, so a flood of
 * courses or reports is one mail until the owner has cleared it. It names no course, no author and no reporter.
 */
import { eq } from 'drizzle-orm';

import { CONFIG } from '#app/config';
import { createComponentLogger } from '#app/lib/logger';
import { sendMail } from '#app/services/email.server';
import { getRawDb } from '#drizzle/db';
import { users } from '#drizzle/schema';

const log = createComponentLogger('OwnerNotice');

/** English, like every `/super/` screen. */
export const OWNER_NOTICES = {
  waiting: { subject: 'A shared course waits for you', line: 'A course waits for your decision.' },
  report: { subject: 'Somebody reported a course', line: 'A shared course was reported.' },
} as const;

export type OwnerNotice = (typeof OWNER_NOTICES)[keyof typeof OWNER_NOTICES];

/**
 * Never throws: what the person sent is stored already, and a mail service that is down must not turn that into an
 * error for them. The failure goes to the error log.
 */
export async function tellOwner({ subject, line }: OwnerNotice): Promise<void> {
  try {
    const owners = await getRawDb().select({ email: users.email }).from(users).where(eq(users.isSuperadmin, true));
    if (owners.length === 0) log.warn('Nobody is the owner of this server, so no mail was sent', { subject });
    const url = new URL('/super/courses', CONFIG.app.url).href;
    await Promise.all(owners.map(({ email }) => sendMail({ to: email, subject, text: `${line}\n\n${url}\n` })));
  } catch (cause) {
    log.error('The mail to the owner was not sent', { subject, reason: cause instanceof Error ? cause.message : String(cause) });
  }
}

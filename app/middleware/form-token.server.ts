/**
 * Proof that a page's own script fetched the form, a moment ago.
 *
 * WHAT IT STOPS AND WHAT IT DOES NOT. It stops a robot that posts to an address
 * without running the page, which is the cheap kind. It does not stop one that
 * drives a browser. The mail quota is what holds then.
 *
 * IT IS SIGNED, NOT STORED. The server keeps nothing for a form that is only
 * looked at. That a form works once is counted with the mail it asks for.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import { CONFIG } from '#app/config';

/** Nobody types an address faster. A script does. */
const YOUNGEST_MS = 3_000;
const OLDEST_MS = 60 * 60 * 1000;

const TOKEN_PATTERN = /^(\d{13})\.([0-9a-f-]{36})\.([0-9a-f]{64})$/;

export interface FormStamp {
  id: string;
  issuedAt: Date;
}

export function issueFormToken(now: Date): string {
  const head = `${now.getTime()}.${randomUUID()}`;
  return `${head}.${signatureOf(head)}`;
}

/** The stamp of a token that this server signed between three seconds and one hour ago, else `null`. */
export function readFormToken(raw: string, now: Date): FormStamp | null {
  const [, issued = '', id = '', signature = ''] = TOKEN_PATTERN.exec(raw) ?? [];
  if (id === '') return null;
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(signatureOf(`${issued}.${id}`)))) return null;

  const issuedAt = new Date(Number(issued));
  const age = now.getTime() - issuedAt.getTime();
  return age >= YOUNGEST_MS && age <= OLDEST_MS ? { id, issuedAt } : null;
}

/** The label keeps this signature from being a valid one anywhere else the same secret signs. */
function signatureOf(head: string): string {
  return createHmac('sha256', CONFIG.session.secret).update(`signup-form:${head}`).digest('hex');
}

/**
 * The request limiter: a fixed number of tries per key per window.
 *
 * IT IS IN MEMORY, AND IT RESETS ON EVERY DEPLOY. That is accepted: this app
 * runs as ONE container, so a process-local map is the whole population, and a
 * limiter that survived restarts would need a table and a sweeper for a
 * defence whose job is to slow a script down rather than to be exact. What has
 * to be exact, the mails that go out, is counted in the database instead
 * (`app/models/mail-quota.server.ts`).
 *
 * IT KEYS ON THE ADDRESS EXPRESS DERIVED, NEVER ON A FORWARDING HEADER. Behind
 * Traefik the forwarding header is a list the client can prepend to, so
 * counting it hands an attacker a fresh bucket per attempt. `server.ts` deletes
 * any incoming `x-client-ip`, resolves `req.ip` under the configured
 * `trust proxy` hop count, and writes the result into that header; this module
 * reads it and nothing else. A request that arrives without one is counted
 * under a single shared key rather than waved through, so a misconfiguration
 * fails closed.
 *
 * TWO PEOPLE BEHIND ONE ADDRESS. A household or an office is one address here.
 * So a form never counts only the address: it counts the address together with
 * the account that is tried, tightly, and the address alone, widely. One person
 * who mistypes does not use up the tries of the person beside them. A refusal is
 * a sentence on the form, with the minutes to wait, never an error page.
 */
import { data } from 'react-router';

import { networkOf } from './client-network';

/**
 * The header `server.ts` writes the proxy-resolved client address into.
 *
 * LOWER CASE, because Node normalizes incoming header names to lower case and
 * `delete req.headers[...]` has to match that form to remove a forged one.
 */
export const CLIENT_IP_HEADER = 'x-client-ip';

/** What a request with no resolvable address is counted under. One shared bucket, so the limiter fails closed. */
const UNKNOWN_CLIENT_KEY = 'unknown';

/** The tries still inside the window. */
interface Bucket {
  at: number[];
  windowMs: number;
}

const buckets = new Map<string, Bucket>();

/** Above this many keys the ones with no recent try are dropped, so nobody can grow the map without end. */
const MAX_BUCKETS = 10_000;

/**
 * Counts one request against a bucket, if there is room for it.
 *
 * @param input.key the whole bucket name, for example `sync:7`.
 * @returns `null` when the request may go on, else the seconds to wait.
 */
export function spendRequest(input: { key: string; limit: number; windowMs: number }): number | null {
  const now = Date.now();
  const recent = (buckets.get(input.key)?.at ?? []).filter((at) => now - at < input.windowMs);

  if (recent.length >= input.limit) {
    buckets.set(input.key, { at: recent, windowMs: input.windowMs });
    const oldest = recent[0] ?? now;
    return Math.max(Math.ceil((input.windowMs - (now - oldest)) / 1000), 1);
  }

  if (buckets.size >= MAX_BUCKETS) dropQuietBuckets(now);
  recent.push(now);
  buckets.set(input.key, { at: recent, windowMs: input.windowMs });
  return null;
}

function dropQuietBuckets(now: number): void {
  for (const [key, { at, windowMs }] of buckets) {
    if (at.every((time) => now - time >= windowMs)) buckets.delete(key);
  }
}

/** Drops every bucket. For tests, which must not inherit another case's counts. */
export function resetRateLimits(): void {
  buckets.clear();
}

/** What this request's tries are counted under. See the module header for why it is this header and no other. */
export function clientNetwork(request: Request): string {
  const address = request.headers.get(CLIENT_IP_HEADER);
  return address === null || address === '' ? UNKNOWN_CLIENT_KEY : networkOf(address);
}

/** What a form is told when the tries are used up. */
export interface TooManyTries {
  status: 'too-many-tries';
  minutes: number;
}

export type RefusedTry = ReturnType<typeof data<TooManyTries>>;

/** The answer of a form's action, with the status and the header a program understands. */
export function tooManyTries(seconds: number): RefusedTry {
  return data(
    { status: 'too-many-tries', minutes: Math.ceil(seconds / 60) },
    { status: 429, headers: { 'Retry-After': String(seconds) } },
  );
}

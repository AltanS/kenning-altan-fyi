/**
 * The key of one row in `abuse_counters`.
 *
 * THE ROW NAMES NOBODY. An address, a network and a form id are hashed here with a secret that is not in the
 * database, and are never stored, logged or returned. Who holds the table cannot tell whom it counts.
 *
 * THE KEY MUST NOT CHANGE. The counters of an address in total outlive every release.
 */
import { createHash } from 'node:crypto';

/** 128 bits. Far past the point where two addresses share a counter, and short enough to index. */
const KEY_HASH_LENGTH = 32;

/** For a checkout with no environment. `assertStartConfig` refuses to start production without `SESSION_SECRET`. */
const DEVELOPMENT_PEPPER = 'translate-altan-fyi-development-pepper';

function readPepper(): string {
  const configured = process.env.ABUSE_HASH_PEPPER ?? process.env.SESSION_SECRET ?? '';
  return configured === '' ? DEVELOPMENT_PEPPER : configured;
}

export type CounterScope =
  | 'signup-form'
  | 'signup-address-day'
  | 'signup-address-total'
  | 'signup-network-hour'
  | 'reset-address-day';

/** The scope stands in front of the hash and inside it, so one value counted twice gives two unrelated keys. */
export function counterKey(scope: CounterScope, value: string): string {
  const digest = createHash('sha256').update(`${readPepper()}:${scope}:${value}`).digest('hex');
  return `${scope}:${digest.slice(0, KEY_HASH_LENGTH)}`;
}

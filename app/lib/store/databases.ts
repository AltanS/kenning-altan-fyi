/**
 * One database per account.
 *
 * The first database of this browser is `kenning`. Whoever signs in first takes it over, with everything a
 * guest wrote before. When somebody else signs in, they get a database of their own, and the first one stays
 * where it is, closed, until its owner comes back. When its account is deleted, it belongs to nobody, and
 * the next account does not take it over by itself (left-over.ts).
 *
 * This register says whose is which and which one is open. It is in localStorage, because the name has to be
 * known before a database is. Losing it loses nothing: each database holds its owner too, and
 * account-databases.ts looks there.
 */
import { z } from 'zod';

import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { STORE_NAME } from './ports';

const ACCOUNT_PREFIX = `${STORE_NAME}-account-`;

/** Rows of the old build that can be anybody's (migrate-legacy.ts). It never gets an owner. */
export const LEFT_OVER_DATABASE = `${STORE_NAME}-left-over`;

const registerSchema = z.object({
  open: z.string().refine((name) => isStoreDatabase(name)),
  /** The user id by the name of the database. null: nobody's. Its name stays, because old browsers cannot list databases. */
  owners: z.record(z.string(), z.number().int().nullable()),
});
export type DatabaseRegister = z.infer<typeof registerSchema>;

export function isStoreDatabase(name: string): boolean {
  return name === STORE_NAME || name === LEFT_OVER_DATABASE || isAccountDatabase(name);
}

/** Made for an account that found another one here. */
export function isAccountDatabase(name: string): boolean {
  return name.startsWith(ACCOUNT_PREFIX);
}

export function accountDatabase(userId: number): string {
  return `${ACCOUNT_PREFIX}${userId}`;
}

export function readDatabases(): DatabaseRegister {
  try {
    const text = globalThis.localStorage?.getItem(STORAGE_KEYS.databases) ?? null;
    const parsed = registerSchema.safeParse(text === null ? null : JSON.parse(text));
    if (parsed.success) return parsed.data;
  } catch {
    // Blocked storage, or a text that somebody else wrote.
  }
  return { open: STORE_NAME, owners: {} };
}

/** False when the browser did not keep it. Then the next page would open the old database again. */
export function writeDatabases(register: DatabaseRegister): boolean {
  try {
    localStorage.setItem(STORAGE_KEYS.databases, JSON.stringify(register));
  } catch {
    return false;
  }
  return readDatabases().open === register.open;
}

/** Who owns a database. null: nobody any more, because the account was deleted. */
export function noteOwner({ name, userId }: { name: string; userId: number | null }): void {
  const { open, owners } = readDatabases();
  writeDatabases({ open, owners: { ...owners, [name]: userId } });
}

/** After an Erase there is no database to know about. */
export function forgetDatabases(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.databases);
  } catch {
    // Blocked storage never held one.
  }
}

/** Calls back when another tab opened the database of another account. */
export function watchOpenDatabase({ open, onOther }: { open: string; onOther: () => void }): void {
  globalThis.window?.addEventListener('storage', (event) => {
    const isOurs = event.key === null || event.key === STORAGE_KEYS.databases;
    if (isOurs && readDatabases().open !== open) onOther();
  });
}

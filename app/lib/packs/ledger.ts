/**
 * What this browser has of the packs, as one JSON string. `installed` is the entry that is complete. It makes
 * "ready" work with no network and tells "the browser removed it" from "never had it". `started` is an entry
 * whose download did not finish, so its files can still be counted and removed when the manifest moved on.
 */
import { z } from 'zod';

import type { PackEntry } from '#app/lib/packs/manifest';
import { packEntrySchema } from '#app/lib/packs/manifest-schema';
import type { TextStore } from '#app/lib/packs/ports';

export interface LedgerRow {
  installed: PackEntry | null;
  started: PackEntry | null;
}

const rowSchema = z.object({
  installed: packEntrySchema.nullable().catch(null),
  started: packEntrySchema.nullable().catch(null),
});
const ledgerSchema = z.object({ rows: z.array(rowSchema.nullable().catch(null)) });

const idOf = (row: LedgerRow): string | undefined => (row.installed ?? row.started)?.id;

export function createLedger(store: TextStore) {
  const rows = (): LedgerRow[] => {
    const text = store.read();
    if (text === null) return [];
    try {
      return ledgerSchema.parse(JSON.parse(text)).rows.flatMap((row) => (row && idOf(row) ? [row] : []));
    } catch {
      // A broken ledger only loses the memory of what is there, a new download finds the files again.
      return [];
    }
  };
  const set = (id: string, row: LedgerRow | null): void => {
    const others = rows().filter((other) => idOf(other) !== id);
    store.write(JSON.stringify({ rows: row ? [...others, row] : others }));
  };
  return {
    rows,
    get: (id: string): LedgerRow | null => rows().find((row) => idOf(row) === id) ?? null,
    set,
  };
}

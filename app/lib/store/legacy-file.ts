/** Reads the TinyBase database of the old build. It never writes to it. */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { withinTime } from './within-time';

export const OLD_DATABASE = 'translate-primary';

/** One row as the old build saved it: JSON text under its row id. */
export interface OldText {
  id: string;
  text: string;
}

export type OldTables = ReadonlyMap<string, readonly OldText[]>;

export interface OldContent {
  tables: OldTables;
  values: ReadonlyMap<string, JsonValue>;
}

const tableRecords = z.array(z.object({ k: z.string(), v: z.record(z.string(), z.object({ entity: jsonValueSchema }).catch({ entity: null })) }));
const valueRecords = z.array(z.object({ k: z.string(), v: jsonValueSchema }));

const TIMEOUT_MS = 5000;

/** null when there is no old database, or one that never got a row. TinyBase creates it empty at its first start. */
export function readOldDatabase(name = OLD_DATABASE): Promise<OldContent | null> {
  // Every other call of the store waits for this one. An Erase that another tab blocks can hold it up.
  return withinTime({ ms: TIMEOUT_MS, work: read(name), late: () => new Error('The old database did not open in time.') });
}

function read(name: string): Promise<OldContent | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    let isMissing = false;
    // Opening a missing database creates it, so that upgrade is rolled back.
    request.addEventListener('upgradeneeded', () => {
      isMissing = true;
      request.transaction?.abort();
    });
    request.addEventListener('error', () => {
      if (isMissing) resolve(null);
      if (!isMissing) reject(new Error('The old database did not open.', { cause: request.error }));
    });
    request.addEventListener('success', () => {
      const database = request.result;
      database.addEventListener('versionchange', () => database.close());
      if (!database.objectStoreNames.contains('t') || !database.objectStoreNames.contains('v')) {
        database.close();
        resolve(null);
        return;
      }
      const transaction = database.transaction(['t', 'v'], 'readonly');
      const tables = transaction.objectStore('t').getAll();
      const values = transaction.objectStore('v').getAll();
      transaction.addEventListener('complete', () => {
        database.close();
        try {
          resolve(contentOf({ tables: tables.result, values: values.result }));
        } catch (cause) {
          reject(new Error('The old database has an unknown format.', { cause }));
        }
      });
      transaction.addEventListener('abort', () => {
        database.close();
        reject(new Error('The old database could not be read.', { cause: transaction.error }));
      });
    });
  });
}

function contentOf(records: { tables: unknown; values: unknown }): OldContent {
  const tables = tableRecords.parse(records.tables).map(({ k, v }) => {
    const rows = Object.entries(v).map(([id, { entity }]) => ({ id, text: String(entity) }));
    return [k, rows] as const;
  });
  return { tables: new Map(tables), values: new Map(valueRecords.parse(records.values).map(({ k, v }) => [k, v] as const)) };
}

/**
 * Changes when any cell changes. A count of rows or the highest lamport would miss an edit: lamport is per
 * row, so an old tab can move one row from 2 to 3 while another one stands at 9. FNV-1a over the sorted cells.
 */
export function fingerprintOf({ tables }: OldContent): string {
  const cells = [...tables].flatMap(([table, rows]) => rows.map(({ id, text }) => `${table}\u0000${id}\u0000${text}\u0001`));
  let hash = 0x811c9dc5;
  let length = 0;
  for (const cell of cells.toSorted()) {
    for (let index = 0; index < cell.length; index += 1) {
      hash = Math.imul(hash ^ cell.charCodeAt(index), 0x01000193) >>> 0;
    }
    length += cell.length;
  }
  return `${hash.toString(16)}:${length}`;
}

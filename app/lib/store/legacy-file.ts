/**
 * Reads the TinyBase database of the old build. It never writes to it.
 *
 * Every table is read alone. One that is no table of rows is set aside as it is, and the others come over.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { ASIDE, type QuarantinedRow } from './db';
import { withinTime } from './within-time';

export const OLD_DATABASE = 'translate-primary';
/** The second one holds what the old build had still to send, once more. */
export const OLD_DATABASES = [OLD_DATABASE, 'translate-outbox'] as const;

/** One row as the old build saved it: JSON text under its row id. */
export interface OldText {
  id: string;
  text: string;
}

export type OldTables = ReadonlyMap<string, readonly OldText[]>;

export interface OldContent {
  tables: OldTables;
  values: ReadonlyMap<string, JsonValue>;
  /** Tables that are none. */
  broken: QuarantinedRow[];
}

const tableRecord = z.object({ k: z.string(), v: z.record(z.string(), z.object({ entity: jsonValueSchema }).catch({ entity: null })) });
const valueRecord = z.object({ k: z.string(), v: jsonValueSchema });
const withKey = z.object({ k: z.string() });

const TIMEOUT_MS = 5000;

/** null when there is no old database, or one that never got a row. TinyBase creates it empty at its first start. */
export function readOldDatabase(name = OLD_DATABASE): Promise<OldContent | null> {
  // Every other call of the store waits for this one. An Erase that another tab blocks can hold it up.
  return withinTime({ ms: TIMEOUT_MS, work: read(name), late });
}

function late(): Error {
  return new Error('The old database did not open in time.');
}

async function read(name: string): Promise<OldContent | null> {
  const records = await recordsOf(name);
  if (records === null || !records.has('t') || !records.has('v')) return null;
  const tables = (records.get('t') ?? []).map((record, index) => ({ record, index, parsed: tableRecord.safeParse(record).data }));
  return {
    tables: new Map(tables.flatMap(({ parsed }) => (parsed === undefined ? [] : [[parsed.k, textsOf(parsed.v)] as const]))),
    values: new Map((records.get('v') ?? []).flatMap((record) => {
      const { data } = valueRecord.safeParse(record);
      return data === undefined ? [] : [[data.k, data.v] as const];
    })),
    broken: tables.flatMap(({ record, index, parsed }) => {
      if (parsed !== undefined) return [];
      const table = withKey.safeParse(record).data?.k ?? '';
      return [{ source: `${ASIDE.oldDatabase}:${table}`, id: `#${index}`, text: JSON.stringify(record) }];
    }),
  };
}

function textsOf(table: z.infer<typeof tableRecord>['v']): OldText[] {
  return Object.entries(table).map(([id, { entity }]) => ({ id, text: String(entity) }));
}

/** The whole old database as text, for a reader who wants to keep it. null when there is none. */
export async function dumpOldDatabase(name = OLD_DATABASE): Promise<string | null> {
  const records = await withinTime({ ms: TIMEOUT_MS, work: recordsOf(name), late });
  return records === null ? null : JSON.stringify(Object.fromEntries(records));
}

/** Every record of every table of the database. null when there is no such database. */
function recordsOf(name: string): Promise<Map<string, unknown[]> | null> {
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
      const names = [...database.objectStoreNames];
      if (names.length === 0) {
        database.close();
        resolve(new Map());
        return;
      }
      const transaction = database.transaction(names, 'readonly');
      const requests = names.map((store) => [store, transaction.objectStore(store).getAll()] as const);
      transaction.addEventListener('complete', () => {
        database.close();
        resolve(new Map(requests.map(([store, { result }]) => [store, result])));
      });
      transaction.addEventListener('abort', () => {
        database.close();
        reject(new Error('The old database could not be read.', { cause: transaction.error }));
      });
    });
  });
}

/**
 * Changes when any cell changes. A count of rows or the highest lamport would miss an edit: lamport is per
 * row, so an old tab can move one row from 2 to 3 while another one stands at 9. FNV-1a over the sorted cells.
 */
export function fingerprintOf({ tables }: Pick<OldContent, 'tables'>): string {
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

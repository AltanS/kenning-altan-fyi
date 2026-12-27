/**
 * Reads the TinyBase database of the old build. The one thing that it ever takes out is what the reader has erased.
 *
 * Every table is read alone. One that is no table of rows is set aside as it is, and the others come over.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { ASIDE, type QuarantinedRow } from './db';
import { isKnownMissing } from './listed-databases';
import { shortHash } from './short-hash';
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

/** The browser is busy, or another tab is in the way. Nothing says yet that the old words cannot be read. */
export class OldDatabaseLateError extends Error {
  /** Settles when the browser answers after all. */
  readonly answer: Promise<unknown>;

  constructor(answer: Promise<unknown>) {
    super('The old database did not open in time.');
    this.name = 'OldDatabaseLateError';
    this.answer = answer;
  }
}

/** null when there is no old database, or one that never got a row. TinyBase creates it empty at its first start. */
export function readOldDatabase(name = OLD_DATABASE): Promise<OldContent | null> {
  // Every other call of the store waits for this one. An Erase that another tab blocks can hold it up.
  return inTime(read(name));
}

function inTime<T>(work: Promise<T>): Promise<T> {
  return withinTime({ ms: TIMEOUT_MS, work, late: () => new OldDatabaseLateError(work) });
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
  const records = await inTime(recordsOf(name));
  return records === null ? null : JSON.stringify(Object.fromEntries(records));
}

/** Every record of every table of the database. null when there is no such database. */
async function recordsOf(name: string): Promise<Map<string, unknown[]> | null> {
  return (await isKnownMissing(name)) ? null : openedRecords(name);
}

function openedRecords(name: string): Promise<Map<string, unknown[]> | null> {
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

/** One row of the old database, or one table that is none. */
export interface OldCell extends OldText {
  table: string;
  isBroken: boolean;
  /** Changes when the row changes. A count of rows, or the highest lamport, would miss an edit. */
  hash: string;
}

export function cellsOf({ tables, broken }: Pick<OldContent, 'tables' | 'broken'>): OldCell[] {
  return [
    ...[...tables].flatMap(([table, rows]) => rows.map((row) => cellOf({ ...row, table, isBroken: false }))),
    ...broken.map(({ source, id, text }) => cellOf({ table: source.slice(source.indexOf(':') + 1), id, text, isBroken: true })),
  ];
}

function cellOf({ table, id, text, isBroken }: Omit<OldCell, 'hash'>): OldCell {
  return { table, id, text, isBroken, hash: shortHash(`${table}\u0000${id}\u0000${text}`) };
}

const timeSchema = z.object({ updatedAt: z.number().optional(), at: z.number().optional() });

/** Epoch ms. null for a row that does not say it. */
export function lastChange({ text }: Pick<OldCell, 'text'>): number | null {
  try {
    const { updatedAt, at } = timeSchema.parse(JSON.parse(text));
    return updatedAt ?? at ?? null;
  } catch {
    return null;
  }
}

export interface TakeOut {
  isErased: (cell: OldCell) => boolean;
  name?: string;
}

/** Takes rows out. It is one transaction, so a row that an old tab writes at the same moment stays. */
export function takeOutOldRows({ isErased, name = OLD_DATABASE }: TakeOut): Promise<void> {
  return inTime(rewriteTables({ name, isErased }));
}

function rewriteTables({ name, isErased }: Required<TakeOut>): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.addEventListener('error', () => reject(new Error('The old database did not open.', { cause: request.error })));
    request.addEventListener('success', () => {
      const database = request.result;
      database.addEventListener('versionchange', () => database.close());
      const transaction = database.transaction('t', 'readwrite');
      const store = transaction.objectStore('t');
      const records = store.getAll();
      records.addEventListener('success', () => {
        for (const record of records.result) {
          const { data } = tableRecord.safeParse(record);
          if (data === undefined) continue;
          const all = Object.entries(data.v);
          const kept = all.filter(([id, { entity }]) => !isErased(cellOf({ table: data.k, id, text: String(entity), isBroken: false })));
          if (kept.length < all.length) store.put({ k: data.k, v: Object.fromEntries(kept) });
        }
      });
      transaction.addEventListener('complete', () => {
        database.close();
        resolve();
      });
      transaction.addEventListener('abort', () => {
        database.close();
        reject(new Error('The old database could not be changed.', { cause: transaction.error }));
      });
    });
  });
}

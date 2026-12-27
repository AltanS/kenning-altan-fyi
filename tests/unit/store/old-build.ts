/**
 * A tab of the last old build, as far as its database goes: what it wrote, and where.
 *
 * The code of that build is gone from this repository. `tests/fixtures/old-build/recorded.json` is what it
 * really left in a browser and in its export file, and `old-build.test.ts` holds these functions to it.
 */
import 'fake-indexeddb/auto';
import { z } from 'zod';

import { jsonValueSchema, type JsonObject, type JsonValue } from '#app/lib/json';
import { OLD_DATABASE } from '#app/lib/store/legacy-file';
import { DAY_MS } from '#app/lib/tutor/types';
import { NOW } from './fixtures';

const DATABASE_VERSION = 2;
const SCHEMA_VERSION = 3;
const TABLES = ['lists', 'listItems', 'notes', 'reviewState', 'favorites'] as const;

const tableRecord = z.object({ k: z.string(), v: z.record(z.string(), z.object({ entity: z.string() })) });
const valueRecord = z.object({ k: z.string(), v: jsonValueSchema });
const rowSchema = z.record(z.string(), jsonValueSchema);

/** The rows of the tab, as JSON text under table and id, and the values beside them. */
export class OldStore {
  readonly tables = new Map<string, Map<string, string>>();
  readonly values = new Map<string, JsonValue>();

  table(name: string): Map<string, string> {
    const found = this.tables.get(name) ?? new Map<string, string>();
    this.tables.set(name, found);
    return found;
  }

  rows(name: string): JsonObject[] {
    return [...this.table(name).values()].map((text) => rowSchema.parse(JSON.parse(text)));
  }

  row({ table, id }: { table: string; id: string }): JsonObject | null {
    const text = this.table(table).get(id);
    return text === undefined ? null : rowSchema.parse(JSON.parse(text));
  }
}

interface WriteOptions {
  store: OldStore;
  now?: () => number;
}

interface Write extends WriteOptions {
  table: (typeof TABLES)[number];
  row: JsonObject & { id: string };
  deleted?: boolean;
}

/** The old build counted the edits of each row, and signed them with one id per browser. */
function writeRow({ store, now = Date.now, table, row, deleted = false }: Write): void {
  const lamport = z.number().parse(store.row({ table, id: row.id })?.lamport ?? 0) + 1;
  const deviceId = store.values.get('deviceId') ?? crypto.randomUUID();
  store.values.set('deviceId', deviceId);
  store.values.set('schemaVersion', SCHEMA_VERSION);
  store.table(table).set(row.id, JSON.stringify({ ...row, lamport, deviceId, updatedAt: now(), deleted }));
}

export function putLocalList(row: { id: string; name: string; languagePair: string }, options: WriteOptions): void {
  writeRow({ ...options, table: 'lists', row });
}

interface OldWord {
  headwordId: string;
  senseId: string | null;
  lemma: string;
  translationSnapshot: string;
}

export function putLocalListItem(row: OldWord & { id: string; listId: string; note: string }, options: WriteOptions): void {
  writeRow({ ...options, table: 'listItems', row: { ...row } });
}

export function deleteLocalListItem(id: string, options: WriteOptions): void {
  const row = options.store.row({ table: 'listItems', id });
  if (row === null) throw new Error(`There is no item ${id}.`);
  writeRow({ ...options, table: 'listItems', row: { ...row, id }, deleted: true });
}

export function putLocalNote(row: { id: string; headwordId: string; text: string }, options: WriteOptions): void {
  writeRow({ ...options, table: 'notes', row });
}

interface OldTally {
  id: string;
  gotItCount: number;
  stillLearningCount: number;
  lastReviewedAt: number;
}

export function putLocalReviewState(row: OldTally, options: WriteOptions): void {
  writeRow({ ...options, table: 'reviewState', row: { ...row } });
}

export function putFavorite(word: OldWord & { from: string; to: string }, options: WriteOptions): void {
  const id = `${word.headwordId}::${word.senseId ?? ''}::${word.to}`;
  writeRow({ ...options, table: 'favorites', row: { ...word, id } });
}

interface OldSearch {
  query: string;
  from: string;
  to: string;
  headwordId: string | null;
  translation: string | null;
}

/** The log had no stamp, and a random id for each search. */
export function recordSearch(search: OldSearch, { store, now = Date.now }: WriteOptions): void {
  const id = crypto.randomUUID();
  store.table('history').set(id, JSON.stringify({ ...search, id, at: now() }));
}

export function listHistory({ store }: { store: OldStore }): JsonObject[] {
  return store.rows('history');
}

export function clearHistory({ store }: { store: OldStore }): void {
  store.tables.delete('history');
}

/** The file that "Export" of the old build gave the reader. */
export function exportOldFile({ store, now = Date.now }: WriteOptions): string {
  const data = Object.fromEntries([...TABLES, 'history'].map((table) => [table, store.rows(table)]));
  return JSON.stringify({ schemaVersion: SCHEMA_VERSION, exportedAt: new Date(now()).toISOString(), data });
}

/** Opens the old database, lets `work` write to it, saves, and closes the tab. */
export async function inOldTab(work: (options: { store: OldStore }) => void | Promise<void>): Promise<void> {
  const database = await openOldDatabase();
  const store = new OldStore();
  for (const record of await opened(database.transaction('t').objectStore('t').getAll())) {
    const { k, v } = tableRecord.parse(record);
    store.tables.set(k, new Map(Object.entries(v).map(([id, { entity }]) => [id, entity])));
  }
  for (const record of await opened(database.transaction('v').objectStore('v').getAll())) {
    const { k, v } = valueRecord.parse(record);
    store.values.set(k, v);
  }
  await work({ store });
  await save(database, store);
  database.close();
}

function openOldDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(OLD_DATABASE, DATABASE_VERSION);
  request.addEventListener('upgradeneeded', () => {
    for (const name of ['t', 'v']) request.result.createObjectStore(name, { keyPath: 'k' });
  });
  return opened(request);
}

function save(database: IDBDatabase, store: OldStore): Promise<void> {
  const transaction = database.transaction(['t', 'v'], 'readwrite');
  const [tables, values] = [transaction.objectStore('t'), transaction.objectStore('v')];
  tables.clear();
  for (const [k, rows] of store.tables) {
    tables.put({ k, v: Object.fromEntries([...rows].map(([id, entity]) => [id, { entity }])) });
  }
  for (const [k, v] of store.values) values.put({ k, v });
  return new Promise((resolve, reject) => {
    transaction.addEventListener('complete', () => resolve());
    transaction.addEventListener('abort', () => reject(new Error('The old tab could not save.', { cause: transaction.error })));
  });
}

const word = { headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev' };

/** A bit of everything, as the old screens wrote it, one day before `NOW`. */
export async function fillOldBuild(): Promise<void> {
  await inOldTab(({ store }) => {
    const options = { store, now: () => NOW - DAY_MS };
    putLocalList({ id: 'l1', name: 'Kurs', languagePair: '' }, options);
    putLocalList({ id: 'l1', name: 'Kurs B1', languagePair: '' }, options);
    putLocalListItem({ id: 'i1', listId: 'l1', note: '', ...word }, options);
    putLocalListItem({ id: 'i2', listId: 'l1', note: '', ...word, lemma: 'Baum' }, options);
    deleteLocalListItem('i2', options);
    putLocalNote({ id: 'n1', headwordId: 'hw1', text: 'Merken' }, options);
    putFavorite({ ...word, from: 'de', to: 'tr' }, options);
    putLocalReviewState({ id: 'i1', gotItCount: 0, stillLearningCount: 2, lastReviewedAt: NOW - DAY_MS }, options);
    recordSearch({ query: 'Haus', from: 'de', to: 'tr', headwordId: 'hw1', translation: 'ev' }, options);
    store.values.set('sourceLanguage', 'detect');
    store.values.set('targetLanguage', 'tr');
    store.values.set('nudgeShownOn', '2026-12-25');
  });
}

/** Every record of the database as text, to compare it before and after. */
export async function dumpOldDatabase(): Promise<string> {
  const database = await opened(indexedDB.open(OLD_DATABASE));
  const names = [...database.objectStoreNames];
  const records: Record<string, unknown[]> = {};
  for (const name of names) records[name] = await opened(database.transaction(name).objectStore(name).getAll());
  const { version } = database;
  database.close();
  return JSON.stringify({ version, records });
}

export async function forgetOldDatabase(): Promise<void> {
  await opened(indexedDB.deleteDatabase(OLD_DATABASE));
}

export function opened<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(new Error('IndexedDB refused', { cause: request.error })));
  });
}

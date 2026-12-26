/**
 * The export file, and the way back in.
 *
 * The file holds everything on this device, also what this build cannot read. Two things are not in it:
 * text of an imported dictionary, which must not leave the device, and what the reader deleted.
 *
 * A row that comes back is a NEW EDIT of this device. The reader asks for it now, so it wins over what
 * other devices have, also over a deletion. A file is read to its end before the first row is written.
 */
import { z } from 'zod';

import { jsonValueSchema } from '#app/lib/json';
import type { ReviewEvent } from '#app/lib/tutor/types';
import type { QuarantinedRow, Tally } from './db';
import type { DeviceStore } from './dexie-store';
import { readOldRows } from './legacy-rows';
import type { LocalOnly, RowCollection, Rows, Store, Stored } from './ports';
import { eventSchema, rowSchemas } from './row-schemas';
import { isLive } from './saved-row';

/** Versions 1 to 3 are files of the old build. */
export const BACKUP_VERSION = 4;

type RowLists = { [C in RowCollection]: Rows[C][] };

export interface BackupData extends RowLists {
  reviews: ReviewEvent[];
  tallies: Tally[];
  /** Rows that this build could not read, as text. */
  unreadable: QuarantinedRow[];
}

export interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  data: BackupData;
}

/** What the file is made of. The store alone does not know the tallies and the unreadable rows. */
export type BackupSource = Pick<DeviceStore, 'store' | 'tallies' | 'unreadable'>;

export async function readBackup({ source, now }: { source: BackupSource; now: () => number }): Promise<BackupFile> {
  const { store, tallies, unreadable } = source;
  return {
    schemaVersion: BACKUP_VERSION,
    exportedAt: new Date(now()).toISOString(),
    data: {
      lists: await rowsOf(store, 'lists'),
      listItems: await rowsOf(store, 'listItems'),
      notes: await rowsOf(store, 'notes'),
      favorites: await rowsOf(store, 'favorites'),
      history: await rowsOf(store, 'history'),
      documents: await rowsOf(store, 'documents'),
      profile: await rowsOf(store, 'profile'),
      items: await rowsOf(store, 'items'),
      reviews: await store.reviews.since(0),
      tallies: await tallies.list(),
      unreadable: await unreadable(),
    },
  };
}

export function isEmptyBackup({ data }: BackupFile): boolean {
  return Object.values(data).every((rows) => rows.length === 0);
}

async function rowsOf<C extends RowCollection>(store: Store, name: C): Promise<Rows[C][]> {
  const rows: Stored<Rows[C]>[] = await store.rows[name].list();
  return rows.map((row) => withoutLocal(row));
}

function withoutLocal<T extends { id: string; local?: LocalOnly }>(row: T): T {
  const copy = { ...row };
  delete copy.local;
  return copy;
}

const tallySchema = z.object({
  id: z.string().min(1),
  gotItCount: z.int().nonnegative(),
  stillLearningCount: z.int().nonnegative(),
  lastReviewedAt: z.int(),
}) satisfies z.ZodType<Tally>;

const dataSchema = z.object({
  lists: z.array(rowSchemas.lists).default([]),
  listItems: z.array(rowSchemas.listItems).default([]),
  notes: z.array(rowSchemas.notes).default([]),
  favorites: z.array(rowSchemas.favorites).default([]),
  history: z.array(rowSchemas.history).default([]),
  documents: z.array(rowSchemas.documents).default([]),
  profile: z.array(rowSchemas.profile).default([]),
  items: z.array(rowSchemas.items).default([]),
  reviews: z.array(eventSchema).default([]),
  tallies: z.array(tallySchema).default([]),
  unreadable: z.array(z.object({ source: z.string(), id: z.string(), text: z.string() })).default([]),
}) satisfies z.ZodType<BackupData>;

const fileSchema = z.object({ schemaVersion: z.int().positive(), exportedAt: z.string(), data: jsonValueSchema });
const oldDataSchema = z.record(z.string(), z.array(z.looseObject({ id: z.string() })));

/** Throws on a file that is not whole, and on one of a newer build. */
export async function parseBackup(text: string): Promise<BackupFile> {
  const { schemaVersion, exportedAt, data } = fileSchema.parse(JSON.parse(text));
  if (schemaVersion > BACKUP_VERSION) {
    throw new Error(`The backup has version ${schemaVersion}. This build reads up to version ${BACKUP_VERSION}.`);
  }
  const current = schemaVersion === BACKUP_VERSION ? data : await fromOldFile(oldDataSchema.parse(data));
  return { schemaVersion: BACKUP_VERSION, exportedAt, data: dataSchema.parse(current) };
}

/** The old build also exported what was deleted. Nothing brings that back. */
async function fromOldFile(data: z.infer<typeof oldDataSchema>) {
  const tables = Object.entries(data).map(([table, rows]) => {
    return [table, rows.map((row) => ({ id: row.id, text: JSON.stringify(row) }))] as const;
  });
  const { rows, tallies, unreadable } = await readOldRows({ tables: new Map(tables), source: 'backup', deviceId: 'backup' });
  const [bad] = unreadable;
  if (bad !== undefined) throw new Error(`The backup holds a row that cannot be read: ${bad.source} ${bad.id}.`);
  const live = [...rows].map(([collection, list]) => [collection, list.filter((row) => isLive(row))] as const);
  return { ...Object.fromEntries(live), tallies: tallies.filter((tally) => isLive(tally)) };
}

/** Rows under `unreadable` stay in the file only. This build could not read them, so it has nowhere to put them. */
export async function writeBackup({ target, file }: { target: BackupSource; file: BackupFile }): Promise<void> {
  const { store, tallies } = target;
  const { data } = file;
  await putAll({ store, name: 'lists', rows: data.lists });
  await putAll({ store, name: 'listItems', rows: data.listItems });
  await putAll({ store, name: 'notes', rows: data.notes });
  await putAll({ store, name: 'favorites', rows: data.favorites });
  await putAll({ store, name: 'history', rows: data.history });
  await putAll({ store, name: 'documents', rows: data.documents });
  await putAll({ store, name: 'profile', rows: data.profile });
  await putAll({ store, name: 'items', rows: data.items });
  // The log is insert-only, so an answer that is here already stays as it is.
  const known = new Set((await store.reviews.since(0)).map((event) => event.id));
  for (const event of data.reviews) {
    if (!known.has(event.id)) await store.reviews.append(event);
  }
  await tallies.restore(data.tallies);
}

async function putAll<C extends RowCollection>({ store, name, rows }: { store: Store; name: C; rows: readonly Rows[C][] }): Promise<void> {
  for (const row of rows) await store.rows[name].put(row);
}

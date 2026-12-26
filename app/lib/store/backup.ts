/**
 * The export file, and the way back in.
 *
 * The file holds everything on this device, also what this build cannot read. Two things are not in it:
 * text of an imported dictionary, which must not leave the device, and what the reader deleted.
 *
 * How the rows of a file meet the ones that are here stands in restore.ts.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import type { ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { ASIDE, type QuarantinedRow, type Tally } from './db';
import type { DeviceStore } from './dexie-store';
import type { OldText } from './legacy-file';
import { readOldRows } from './legacy-rows';
import type { LocalOnly, RowCollection, Rows, Store, Stored } from './ports';
import { readFileRows, type FileRows, type FileTables } from './restore';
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

const fileSchema = z.object({
  schemaVersion: z.int().positive(),
  exportedAt: z.string(),
  data: z.record(z.string(), z.array(jsonValueSchema)),
});
const withId = z.object({ id: z.string() });
const asideSchema = z.object({ source: z.string(), id: z.string(), text: z.string() }) satisfies z.ZodType<QuarantinedRow>;

/** A file that was read, before its rows are. */
export interface ParsedBackup {
  schemaVersion: number;
  exportedAt: string;
  tables: FileTables;
  /** What the device that made the file could not read. */
  unreadable: QuarantinedRow[];
}

/** Why a file cannot come in. The message holds nothing of the file, because that can be anything. */
export class BackupError extends Error {
  /** 'not-ours': no export of this app, or a damaged one. 'newer': made by a newer build. */
  readonly kind: 'not-ours' | 'newer';

  constructor({ kind, message }: { kind: BackupError['kind']; message: string }) {
    super(message);
    this.name = 'BackupError';
    this.kind = kind;
  }
}

/** Throws a {@link BackupError}. A single bad row is no reason to. */
export function parseBackup(text: string): ParsedBackup {
  const file = fileSchema.safeParse(parsedJson(text));
  if (!file.success) throw new BackupError({ kind: 'not-ours', message: 'The file is no export of this app, or it is damaged.' });
  const { schemaVersion, exportedAt, data } = file.data;
  if (schemaVersion > BACKUP_VERSION) {
    throw new BackupError({ kind: 'newer', message: `The backup has version ${schemaVersion}. This build reads up to version ${BACKUP_VERSION}.` });
  }
  const { unreadable = [], ...rows } = data;
  return {
    schemaVersion,
    exportedAt,
    tables: new Map(Object.entries(rows).map(([table, values]) => [table, values.map((value, index) => textOf(value, index))] as const)),
    unreadable: unreadable.map((value, index) => asideSchema.safeParse(value).data ?? unnamed(value, index)),
  };
}

/** null when it is no JSON, which is no file of this app either. */
function parsedJson(text: string): JsonValue {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

function unnamed(value: JsonValue, index: number): QuarantinedRow {
  const { id, text } = textOf(value, index);
  return { source: `${ASIDE.file}:unreadable`, id, text };
}

function textOf(value: JsonValue, index: number): OldText {
  return { id: withId.safeParse(value).data?.id ?? `#${index}`, text: JSON.stringify(value) };
}

/** Reads the rows of a file, of this build or of the old one. */
export async function rowsOfBackup({ backup, clock, deviceId }: { backup: ParsedBackup; clock: Clock; deviceId: string }): Promise<FileRows> {
  const { schemaVersion, tables, unreadable } = backup;
  if (schemaVersion === BACKUP_VERSION) {
    const file = readFileRows({ tables, clock, deviceId });
    return { ...file, unreadable: [...file.unreadable, ...unreadable] };
  }
  // The old build also exported what was deleted. Nothing brings that back.
  const old = await readOldRows({ tables, source: ASIDE.oldFile, deviceId });
  return {
    rows: new Map([...old.rows].map(([collection, rows]) => [collection, rows.filter((row) => isLive(row))] as const)),
    reviews: [],
    tallies: old.tallies.filter((tally) => isLive(tally)),
    unreadable: [...old.unreadable, ...unreadable],
  };
}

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
import { OLD_TABLES, readOldRows } from './legacy-rows';
import type { LocalOnly, RowCollection, Rows, Store, Stored } from './ports';
import { isPossible } from './possible-time';
import { notAhead, readFileRows, type FileRows, type FileTables } from './restore';
import { isLive, ROW_COLLECTIONS, type LiveRow, type SavedRow } from './saved-row';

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
  const again = onceMore(unreadable);
  const isOfOldBuild = schemaVersion !== BACKUP_VERSION;
  const file = readFileRows({ tables: isOfOldBuild ? again.file : joined(tables, again.file), clock, deviceId });
  const old = await readOldRows({ tables: isOfOldBuild ? joined(tables, again.old) : again.old, source: ASIDE.oldFile, deviceId });

  let tooLate = 0;
  // The old build also exported what was deleted. Nothing brings that back.
  const usable = <T>(saved: readonly SavedRow<T>[]): LiveRow<T>[] =>
    saved.flatMap((row) => {
      if (!isLive(row)) return [];
      if (isPossible({ row, clock })) return [notAhead({ row, clock })];
      tooLate += 1;
      return [];
    });
  const rows = new Map(
    [...file.rows].map(([collection, own]) => [collection, [...own, ...usable(old.rows.get(collection) ?? [])]] as const),
  );
  const tallies = [...file.tallies, ...usable(old.tallies)];
  return { rows, reviews: file.reviews, tallies, unreadable: file.unreadable + old.unreadable.length + tooLate + again.unknown };
}

const FILE_TABLES: ReadonlySet<string> = new Set([...ROW_COLLECTIONS, 'reviews', 'tallies']);
/** A row as the server sent it. What was deleted there has no `p`. */
const sentSchema = z.object({ id: z.string(), l: z.number(), d: z.string(), u: z.number(), p: z.record(z.string(), jsonValueSchema) });

interface OnceMore {
  file: FileTables;
  old: FileTables;
  /** Of a table that this build does not know. */
  unknown: number;
}

/**
 * What the device that made the file could not read. This build may be a newer one, so it tries once, now. Such
 * a row says where it came from, and nobody believes that: it comes in like every other row of the file.
 */
function onceMore(unreadable: readonly QuarantinedRow[]): OnceMore {
  const file = new Map<string, OldText[]>();
  const old = new Map<string, OldText[]>();
  let unknown = 0;
  for (const { source, id, text } of unreadable) {
    const [place = '', table = ''] = source.split(':');
    const isAsSent = place === ASIDE.server || place === ASIDE.leftOver;
    const isOurs = isAsSent || place === ASIDE.file;
    if (!(isOurs ? FILE_TABLES.has(table) : OLD_TABLES.includes(table))) {
      unknown += 1;
      continue;
    }
    const tables = isOurs ? file : old;
    tables.set(table, [...(tables.get(table) ?? []), { id, text: isAsSent ? asFileRow({ table, text }) : text }]);
  }
  return { file, old, unknown };
}

function asFileRow({ table, text }: { table: string; text: string }): string {
  const sent = sentSchema.safeParse(parsedJson(text)).data;
  if (sent === undefined) return text;
  const { id, l: lamport, d: deviceId, u: updatedAt, p } = sent;
  return JSON.stringify(table === 'reviews' ? { ...p, id } : { ...p, id, lamport, deviceId, updatedAt });
}

function joined(tables: FileTables, more: FileTables): FileTables {
  return new Map([...new Set([...tables.keys(), ...more.keys()])].map((name) => [name, [...(tables.get(name) ?? []), ...(more.get(name) ?? [])]]));
}

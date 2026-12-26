/**
 * Brings the rows of an export file back in.
 *
 * One transaction, so a file is here as a whole or not at all, also when the browser dies in the middle.
 * Every row is read alone: one that nobody can read is counted and set aside, and the rest comes in.
 *
 * A row keeps the stamp that it had in the file. So a file from January does not replace what was written in
 * June, not here and not on another device. A row that was deleted HERE comes back as a new edit, because
 * bringing it back is what the reader asks for.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import type { FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { ASIDE, type KenningDb, type QuarantinedRow, type Tally } from './db';
import { pruneHistory } from './history-limit';
import { fillLanguages } from './item-languages';
import { parseKv } from './kv-values';
import type { OldText } from './legacy-file';
import { addEvents } from './merge-rows';
import { tablesOf } from './migrate-legacy';
import { isNewer, type RowCollection } from './ports';
import { eventSchema, isReadableRow } from './row-schemas';
import { isSameValue } from './same-value';
import {
  editBy,
  editedRow,
  isLive,
  LAST_SECOND,
  ROW_COLLECTIONS,
  secondsOf,
  UNSENT,
  visible,
  type AnyRow,
  type Edit,
  type LiveRow,
  type SavedRow,
} from './saved-row';
import { wellFormedRow } from './well-formed';
import { asLive } from './wire-rows';

/** What a file holds, read as rows of this build. */
export interface FileRows {
  rows: ReadonlyMap<RowCollection, readonly LiveRow<AnyRow>[]>;
  reviews: readonly ReviewEvent[];
  tallies: readonly LiveRow<Tally>[];
  unreadable: readonly QuarantinedRow[];
}

export interface ImportResult {
  /** Rows that were not here, or that are newer in the file. */
  added: number;
  /** Rows that read differently here, and that somebody changed after the file was made. They stayed. */
  newerHere: number;
  /** Rows that this build cannot read. They are set aside and in the next export. */
  unreadable: number;
}

/** The tables of a file of this build, each row as text. */
export type FileTables = ReadonlyMap<string, readonly OldText[]>;

export interface ReadFileRows {
  tables: FileTables;
  clock: Clock;
  deviceId: string;
}

const stampSchema = z.object({
  lamport: z.int().nonnegative(),
  deviceId: z.string().min(1).max(64),
  updatedAt: z.int().nonnegative(),
});

const tallySchema = z.object({
  id: z.string().min(1),
  gotItCount: z.int().nonnegative(),
  stillLearningCount: z.int().nonnegative(),
  lastReviewedAt: z.int(),
}) satisfies z.ZodType<Tally>;

const rowSchema = z.object({ id: z.string().min(1), deleted: z.boolean().optional() }).catchall(jsonValueSchema);

export function readFileRows({ tables, clock, deviceId }: ReadFileRows): FileRows {
  const unreadable: QuarantinedRow[] = [];
  const read = <T>(table: string, readOne: (value: JsonValue) => T | null): T[] =>
    (tables.get(table) ?? []).flatMap((old) => {
      const row = readOne(parseJson(old.text));
      if (row === null) unreadable.push({ source: `${ASIDE.file}:${table}`, ...old });
      return row ?? [];
    });
  const stampOf = (value: JsonValue) => sane({ stamp: stampSchema.safeParse(value).data ?? { lamport: 0, deviceId, updatedAt: clock.now() }, clock });

  const rows = new Map(
    ROW_COLLECTIONS.map((collection) => [
      collection,
      read(collection, (value) => {
        const parsed = rowSchema.safeParse(value);
        if (!parsed.success || parsed.data.deleted === true) return null;
        const row = wellFormedRow(asLive({ content: parsed.data, stamp: { id: parsed.data.id, ...stampOf(value) } }));
        return isReadableRow({ collection, row }) ? row : null;
      }),
    ] as const),
  );
  const reviews = read('reviews', (value) => {
    const parsed = eventSchema.safeParse(value);
    return parsed.success ? wellFormedRow(parsed.data) : null;
  });
  const tallies = read('tallies', (value) => {
    const parsed = tallySchema.safeParse(value);
    return parsed.success ? { ...parsed.data, ...stampOf(value), deleted: false as const } : null;
  });
  return { rows, reviews, tallies, unreadable };
}

type RowStamp = z.infer<typeof stampSchema>;

/** A stamp far in the future would win over every edit that is still to come. */
function sane({ stamp, clock }: { stamp: RowStamp; clock: Clock }): RowStamp {
  const last = clock.isConfirmed() ? secondsOf(clock.now()) + SLACK_S : LAST_SECOND;
  return { ...stamp, lamport: Math.min(stamp.lamport, last) };
}

/** Many edits in one second count ahead of the time. */
const SLACK_S = 3600;

function parseJson(text: string): JsonValue {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

export interface WriteFileRows {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  file: FileRows;
}

/** Every table that {@link writeFileRows} touches. */
export function fileTablesOf(db: KenningDb) {
  return [...tablesOf(db), db.synced('documents'), db.synced('profile'), db.synced('items')];
}

export async function importRows(options: WriteFileRows): Promise<ImportResult> {
  // `async` is not decoration. Dexie keeps a transaction open over an `await` only in a function that is marked so.
  return options.db.transaction('rw', fileTablesOf(options.db), async () => writeFileRows(options));
}

/** Call it inside a read-write transaction on {@link fileTablesOf}. */
export async function writeFileRows({ db, clock, fold, file }: WriteFileRows): Promise<ImportResult> {
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');
  const edit = editBy({ deviceId, clock });

  let added = 0;
  let newerHere = 0;
  for (const [collection, incoming] of file.rows) {
    const table = db.synced(collection);
    const newest = newestOfEach(incoming);
    const mine = await table.bulkGet(newest.map((row) => row.id));
    const verdicts = newest.map((row, index) => judge({ row, current: mine[index], edit }));
    await table.bulkPut(verdicts.flatMap((verdict) => (verdict.kind === 'take' ? [verdict.row] : [])));
    added += verdicts.filter(({ kind }) => kind === 'take').length;
    newerHere += verdicts.filter(({ kind }) => kind === 'newer-here').length;
  }
  await pruneHistory(db.rows('history'), clock);
  // The log is insert-only, so an answer that is here already stays as it is.
  added += (await addEvents({ db, clock, fold, events: file.reviews })).length;
  await addTallies({ db, tallies: file.tallies });
  await fillLanguages({ db, clock, fold });
  await db.quarantine.bulkPut(file.unreadable);
  return { added, newerHere, unreadable: file.unreadable.length };
}

/** A file that somebody put together by hand can name a row twice. */
function newestOfEach(rows: readonly LiveRow<AnyRow>[]): LiveRow<AnyRow>[] {
  const newest = new Map<string, LiveRow<AnyRow>>();
  for (const row of rows) {
    const seen = newest.get(row.id);
    if (seen === undefined || isNewer(row, seen)) newest.set(row.id, row);
  }
  return [...newest.values()];
}

type Verdict = { kind: 'take'; row: SavedRow<AnyRow> } | { kind: 'same' } | { kind: 'newer-here' };

function judge({ row, current, edit }: { row: LiveRow<AnyRow>; current: SavedRow<AnyRow> | undefined; edit: Edit }): Verdict {
  // Whoever made the file had seen the row as it is in there, so no other text has to be kept beside it.
  const fromFile: LiveRow<AnyRow> = { ...row, dirty: UNSENT, writtenOver: { lamport: row.lamport, deviceId: row.deviceId } };
  if (current === undefined) return { kind: 'take', row: fromFile };
  if (!isLive(current)) return { kind: 'take', row: editedRow({ row: contentOf(row), current, edit }) };
  if (isSameValue(new Map(Object.entries(contentOf(row)).toSorted()), new Map(Object.entries(contentOf(current)).toSorted()))) return { kind: 'same' };
  if (!isNewer(row, current)) return { kind: 'newer-here' };
  return { kind: 'take', row: current.local === undefined ? fromFile : { ...fromFile, local: current.local } };
}

/** The row without its stamp and without the text that never leaves this device. */
function contentOf(row: LiveRow<AnyRow>): AnyRow {
  const { lamport: _lamport, deviceId: _deviceId, updatedAt: _updatedAt, deleted: _deleted, refused: _refused, local: _local, ...content } = visible(row);
  return content;
}

async function addTallies({ db, tallies }: { db: KenningDb; tallies: readonly LiveRow<Tally>[] }): Promise<void> {
  const mine = await db.tallies().bulkGet(tallies.map((tally) => tally.id));
  await db.tallies().bulkPut(
    tallies.filter((tally, index) => {
      const known = mine[index];
      return !isLive(known) || tally.lastReviewedAt > known.lastReviewedAt;
    }),
  );
}

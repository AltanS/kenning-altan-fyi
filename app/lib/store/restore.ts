/**
 * Brings the rows of an export file back in.
 *
 * One transaction, so a file is here as a whole or not at all, also when the browser dies in the middle.
 * Every row is read alone: one that nobody can read is counted, and the rest comes in. Nothing of it stays
 * behind to be tried later, because the file is still there and can say anything.
 *
 * A FILE IS NOT THE SERVER. Anybody can write one. Every row of it counts as unsent, no row of it deletes
 * anything, and it does not say what its writer had seen. So a text that it replaces is kept beside it.
 *
 * A row keeps the stamp that it had in the file. So a file from January does not replace what was written in
 * June, not here and not on another device. A row that was deleted HERE comes back as a new edit, because
 * bringing it back is what the reader asks for.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import type { FoldCard, ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { isNewerRow, versionLead } from './course-versions';
import type { KenningDb, Tally } from './db';
import { withPlace } from './history-limit';
import { fillLanguages } from './item-languages';
import { holdsText, keepTexts, keptText, type KeptNote } from './kept-text';
import { parseKv } from './kv-values';
import type { OldText } from './legacy-file';
import { isSameCourseRow, keptCourse } from './kept-course';
import { addEvents, mergeRows } from './merge-rows';
import { tablesOf } from './old-rows';
import type { RowCollection } from './ports';
import { isPossible, isPossibleEvent } from './possible-time';
import { countForReader, isCourse, wordOf, wordsOf, type ReaderCounts, type RowOf } from './reader-counts';
import { eventSchema, isReadableRow } from './row-schemas';
import { isSameValue } from './same-value';
import {
  editBy,
  editedRow,
  isLive,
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
  /** How many this build cannot read, or that name a time that lies ahead (possible-time.ts). */
  unreadable: number;
}

export interface ImportResult {
  /** What was not here, or is newer in the file. */
  added: ReaderCounts;
  /** What was here already. A word counts once, so one that came in with another row is not in here. */
  here: ReaderCounts;
  /** Rows that read differently here, and that somebody changed after the file was made. They stayed. */
  newerHere: number;
  /** Lookups that had no place (history-limit.ts). */
  noPlace: number;
  /** Rows that this build cannot read. They are still in the file. */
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
  let unreadable = 0;
  const read = <T>(table: string, readOne: (value: JsonValue) => T | null): T[] =>
    (tables.get(table) ?? []).flatMap((old) => {
      const row = readOne(parseJson(old.text));
      if (row === null) unreadable += 1;
      return row ?? [];
    });
  const stampOf = (value: JsonValue) => stampSchema.safeParse(value).data ?? { lamport: 0, deviceId, updatedAt: clock.now() };

  const rows = new Map(
    ROW_COLLECTIONS.map((collection) => [
      collection,
      read(collection, (value) => {
        const parsed = rowSchema.safeParse(value);
        if (!parsed.success || parsed.data.deleted === true) return null;
        const row = wellFormedRow(asLive({ content: parsed.data, stamp: { id: parsed.data.id, ...stampOf(value) } }));
        return isReadableRow({ collection, row }) && isPossible({ row, clock }) ? notAhead({ row, clock }) : null;
      }),
    ] as const),
  );
  const reviews = read('reviews', (value) => {
    const parsed = eventSchema.safeParse(value);
    return parsed.success && isPossibleEvent({ event: parsed.data, clock }) ? wellFormedRow(parsed.data) : null;
  });
  const tallies = read('tallies', (value) => {
    const parsed = tallySchema.safeParse(value);
    if (!parsed.success) return null;
    const tally = { ...parsed.data, ...stampOf(value), deleted: false as const };
    return isPossible({ row: tally, clock }) ? tally : null;
  });
  return { rows, reviews, tallies, unreadable };
}

/** A stamp of tomorrow would win over every edit of today. */
export function notAhead<T extends { lamport: number }>({ row, clock }: { row: T; clock: Clock }): T {
  if (!clock.isConfirmed()) return row;
  return { ...row, lamport: Math.min(row.lamport, secondsOf(clock.now()) + SLACK_S) };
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

  const taken: RowOf[] = [];
  const stayed: RowOf[] = [];
  const kept: KeptNote[] = [];
  const copies: LiveRow<AnyRow>[] = [];
  let newerHere = 0;
  let noPlace = 0;

  /** Returns the courses that get no place of their own, as copies. */
  const take = async (collection: RowCollection, incoming: readonly LiveRow<AnyRow>[]): Promise<LiveRow<AnyRow>[]> => {
    const beside: LiveRow<AnyRow>[] = [];
    const table = db.synced(collection);
    const newest = newestOfEach(incoming);
    const mine = await table.bulkGet(newest.map((row) => row.id));
    const known = new Map(mine.flatMap((row) => (row === undefined ? [] : [[row.id, row] as const])));
    const fresh = newest.filter((row) => !isLive(known.get(row.id)));
    const placed = collection === 'history' ? await withPlace({ table: db.rows('history'), clock, entries: fresh }) : null;

    const written: LiveRow<AnyRow>[] = [];
    for (const row of newest) {
      const current = known.get(row.id);
      if (placed !== null && !isLive(current) && !placed.has(row.id)) {
        noPlace += 1;
        continue;
      }
      const verdict = judge({ collection, row, current, edit });
      if (verdict.kind === 'beside') {
        beside.push(verdict.row);
        continue;
      }
      if (verdict.kind === 'newer-here') newerHere += 1;
      if (verdict.kind !== 'take') {
        stayed.push({ collection, row });
        continue;
      }
      taken.push({ collection, row });
      written.push(verdict.row);
      if (current === undefined) continue;
      const text = keptText({ collection, winner: verdict.row, loser: current });
      if (text !== null) kept.push(text);
      const copy = keptCourse({ winner: verdict.row, loser: current });
      if (copy !== null) copies.push(copy);
    }
    await table.bulkPut(written);
    return beside;
  };

  for (const [collection, incoming] of file.rows) {
    const beside = await take(collection, incoming);
    // A copy is new here, or the reader has it already, so it is judged like every row of the file.
    if (beside.length > 0) await take(collection, beside);
  }
  await keepTexts(db, kept);
  await mergeRows({ db, clock, collection: 'documents', rows: copies, from: 'copy' });
  // The log is insert-only, so an answer that is here already stays as it is.
  const fresh = await addEvents({ db, clock, fold, events: file.reviews });
  await addTallies({ db, tallies: file.tallies });
  await fillLanguages({ db, clock, fold });

  const cameIn = wordsOf(taken);
  const freshIds = new Set(fresh.map((event) => event.id));
  return {
    added: countForReader({ rows: taken, events: fresh }),
    here: countForReader({
      rows: stayed.filter(({ row }) => {
        const word = wordOf(row);
        return word === null || !cameIn.has(word);
      }),
      events: file.reviews.filter((event) => !freshIds.has(event.id)),
    }),
    newerHere,
    noPlace,
    unreadable: file.unreadable,
  };
}

/** A file that somebody put together by hand can name a row twice. */
function newestOfEach(rows: readonly LiveRow<AnyRow>[]): LiveRow<AnyRow>[] {
  const newest = new Map<string, LiveRow<AnyRow>>();
  for (const row of rows) {
    const seen = newest.get(row.id);
    const [winner, loser] = seen === undefined || isNewerRow(row, seen) ? [row, seen] : [seen, row];
    newest.set(winner.id, winner);
    const copy = loser === undefined ? null : keptCourse({ winner, loser });
    if (copy !== null && !newest.has(copy.id)) newest.set(copy.id, copy);
  }
  return [...newest.values()];
}

/** 'beside': a course that comes in as a copy, because the one here keeps its place. */
type Verdict = { kind: 'take' | 'beside'; row: LiveRow<AnyRow> } | { kind: 'same' } | { kind: 'newer-here' };

interface Judge {
  collection: RowCollection;
  row: LiveRow<AnyRow>;
  current: SavedRow<AnyRow> | undefined;
  edit: Edit;
}

function judge({ collection, row, current, edit }: Judge): Verdict {
  const seen = holdsText(collection) ? {} : undefined;
  const fromFile: LiveRow<AnyRow> = { ...row, dirty: UNSENT };
  if (seen !== undefined) fromFile.seen = seen;
  if (current === undefined) return { kind: 'take', row: fromFile };
  if (!isLive(current)) return { kind: 'take', row: editedRow({ row: contentOf(row), current, edit, seen }) };
  if (isSameValue(new Map(Object.entries(contentOf(row)).toSorted()), new Map(Object.entries(contentOf(current)).toSorted()))) return { kind: 'same' };
  if (isCourse(row) && versionLead(row, current) <= 0) return judgeCourse({ row, current });
  if (!isNewerRow(row, current)) return { kind: 'newer-here' };
  // A newer version of a course can stand in the file under an older stamp. It has to win on the server too.
  if (versionLead(row, current) > 0) return { kind: 'take', row: editedRow({ row: contentOf(row), current, edit, seen }) };
  return { kind: 'take', row: current.local === undefined ? fromFile : { ...fromFile, local: current.local } };
}

/** The file has no newer version than this device, so the course here stays where it is, whatever the stamps say. */
function judgeCourse({ row, current }: { row: LiveRow<AnyRow>; current: LiveRow<AnyRow> }): Verdict {
  const copy = keptCourse({ winner: current, loser: row });
  if (copy !== null) return { kind: 'beside', row: copy };
  return isSameCourseRow(row, current) ? { kind: 'same' } : { kind: 'newer-here' };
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

/**
 * Rows of the old build, read as rows of this one. The old database of this browser and the one document
 * on the server hold the same rows in the same shape, so both come through here.
 *
 * Every row is read alone. One that this build cannot read goes to the quarantine with its text.
 *
 * The old build only counted the edits of a row. The newest edit wins now, so each lamport is raised to the
 * time of the edit. That depends on nothing but the row, so every device reads the same stamp.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { entryId, utcDay } from './entry-id';
import type { QuarantinedRow, Tally } from './db';
import type { OldTables, OldText } from './legacy-file';
import type { RowCollection } from './ports';
import { isReadableRow } from './row-schemas';
import { datedLamport, type AnyRow, type LiveRow, type SavedRow } from './saved-row';
import { wellFormedRow } from './well-formed';
import { asLive } from './wire-rows';

const STAMPED = ['lists', 'listItems', 'notes', 'favorites'] as const satisfies readonly RowCollection[];
type Stamped = (typeof STAMPED)[number];

/** Every table of the old build that holds rows. */
export const OLD_TABLES: readonly string[] = [...STAMPED, 'reviewState', 'history'];

export interface OldRows {
  rows: ReadonlyMap<RowCollection, SavedRow<AnyRow>[]>;
  tallies: SavedRow<Tally>[];
  unreadable: QuarantinedRow[];
}

export interface ReadOldRows {
  tables: OldTables;
  /** Names the place in the quarantine, one of ASIDE. */
  source: string;
  /** Old searches carry no stamp. This device signs them. */
  deviceId: string;
}

const stampedSchema = z
  .object({
    id: z.string().min(1),
    lamport: z.int().nonnegative(),
    deviceId: z.string().min(1),
    updatedAt: z.int(),
    deleted: z.boolean(),
  })
  .catchall(jsonValueSchema);

const tallySchema = stampedSchema.extend({
  gotItCount: z.int().nonnegative(),
  stillLearningCount: z.int().nonnegative(),
  lastReviewedAt: z.int(),
});

const searchSchema = z.object({
  query: z.string(),
  from: z.string(),
  to: z.string(),
  headwordId: z.string().nullable().default(null),
  translation: z.string().nullable().default(null),
  at: z.int(),
});

export async function readOldRows({ tables, source, deviceId }: ReadOldRows): Promise<OldRows> {
  const unreadable: QuarantinedRow[] = [];
  const rows = new Map<RowCollection, SavedRow<AnyRow>[]>();

  for (const collection of STAMPED) {
    const read = (tables.get(collection) ?? []).map((old) => ({ old, row: readStamped({ collection, old }) }));
    rows.set(collection, read.flatMap(({ row }) => row ?? []));
    const bad = read.filter(({ row }) => row === null);
    unreadable.push(...bad.map(({ old }) => ({ source: `${source}:${collection}`, id: old.id, text: old.text })));
  }

  const tallies: SavedRow<Tally>[] = [];
  for (const old of tables.get('reviewState') ?? []) {
    const tally = readTally(old);
    if (tally !== null) tallies.push(tally);
    if (tally === null) unreadable.push({ source: `${source}:reviewState`, ...old });
  }

  const newest = new Map<string, LiveRow<AnyRow>>();
  for (const old of tables.get('history') ?? []) {
    const row = await readSearch({ old, deviceId });
    if (row === null) unreadable.push({ source: `${source}:history`, ...old });
    if (row !== null && row.updatedAt > (newest.get(row.id)?.updatedAt ?? -Infinity)) newest.set(row.id, row);
  }
  rows.set('history', [...newest.values()]);
  return { rows, tallies, unreadable };
}

function readStamped({ collection, old }: { collection: Stamped; old: OldText }): SavedRow<AnyRow> | null {
  const parsed = stampedSchema.safeParse(parseJson(old.text));
  if (!parsed.success || parsed.data.id !== old.id) return null;
  const { id, lamport, deviceId, updatedAt, deleted, ...content } = parsed.data;
  const stamp = { id, lamport: datedLamport({ lamport, updatedAt }), deviceId, updatedAt };
  // The old build kept the text of a deleted row. This one does not.
  if (deleted) return { ...stamp, deleted: true };
  // An old list item says nothing about its languages. item-languages.ts finds them.
  const live = asLive({ content: collection === 'listItems' ? { from: null, to: null, ...content } : content, stamp });
  const row = wellFormedRow(live);
  return isReadableRow({ collection, row }) ? row : null;
}

function readTally(old: OldText): SavedRow<Tally> | null {
  const parsed = tallySchema.safeParse(parseJson(old.text));
  if (!parsed.success || parsed.data.id !== old.id) return null;
  const { id, lamport, deviceId, updatedAt, deleted, gotItCount, stillLearningCount, lastReviewedAt } = parsed.data;
  const stamp = { id, lamport: datedLamport({ lamport, updatedAt }), deviceId, updatedAt };
  if (deleted) return { ...stamp, deleted: true };
  return { ...stamp, deleted: false, gotItCount, stillLearningCount, lastReviewedAt };
}

/** Old searches had random ids. The new id follows from day, direction and text, so it is the same on every device. */
async function readSearch({ old, deviceId }: { old: OldText; deviceId: string }): Promise<LiveRow<AnyRow> | null> {
  const parsed = searchSchema.safeParse(parseJson(old.text));
  if (!parsed.success) return null;
  const search = parsed.data;
  const day = utcDay(search.at);
  const id = await entryId({ day, from: search.from, to: search.to, query: search.query });
  const stamp = { id, lamport: datedLamport({ lamport: 1, updatedAt: search.at }), deviceId, updatedAt: search.at };
  const row = wellFormedRow(asLive({ content: { ...search, day }, stamp }));
  return isReadableRow({ collection: 'history', row }) ? row : null;
}

/** null for text that is no JSON, which no schema above accepts. */
function parseJson(text: string): JsonValue {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

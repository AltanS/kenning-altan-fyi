/**
 * Rows that a build of this app could not read. They were set aside with their text, and the export file
 * holds them. The next build may read them, and the server does not send a row twice. So each start tries again.
 */
import { z } from 'zod';

import { jsonValueSchema, type JsonValue } from '#app/lib/json';
import { SYNC_COLLECTIONS, type WireRow } from '#app/lib/sync/wire';
import type { FoldCard } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { ASIDE, type KenningDb, type QuarantinedRow } from './db';
import { parseKv } from './kv-values';
import type { OldTables, OldText } from './legacy-file';
import { OLD_TABLES, readOldRows } from './legacy-rows';
import { addOldRows } from './migrate-legacy';
import { applyEvents, applyRows } from './replica';
import { fileTablesOf, readFileRows, writeFileRows } from './restore';
import { ROW_COLLECTIONS, type RowSource } from './saved-row';

const head = { c: z.enum(SYNC_COLLECTIONS), id: z.string(), l: z.number(), d: z.string(), u: z.number() };
const wireRowSchema = z.discriminatedUnion('del', [
  z.object({ ...head, del: z.literal(true), p: z.null() }),
  z.object({ ...head, del: z.literal(false), p: z.record(z.string(), jsonValueSchema) }),
]) satisfies z.ZodType<WireRow>;

/** The rows of the old build, and how each place of theirs is merged. */
const OLD_PLACES: readonly { place: string; from: RowSource }[] = [
  { place: ASIDE.oldDatabase, from: 'old-database' },
  { place: ASIDE.oldDocument, from: 'old-document' },
  { place: ASIDE.oldFile, from: 'old-document' },
];
const FILE_TABLES: ReadonlySet<string> = new Set([...ROW_COLLECTIONS, 'reviews', 'tallies']);

export async function readAgain({ db, clock, fold }: { db: KenningDb; clock: Clock; fold: FoldCard }): Promise<void> {
  const aside = (await db.quarantine.toArray()).map((row) => {
    const [place = '', table = ''] = row.source.split(':');
    return { row, place, table };
  });
  if (aside.length === 0) return;
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');

  const wire = aside.flatMap(({ row, place }) => {
    const sent = place === ASIDE.server ? wireRowSchema.safeParse(parsed(row.text)).data : undefined;
    return sent === undefined ? [] : [{ row, sent }];
  });
  const fromFile = aside.filter(({ place, table }) => place === ASIDE.file && FILE_TABLES.has(table));
  const old = OLD_PLACES.map(({ place, from }) => {
    return { place, from, rows: aside.filter((each) => each.place === place && OLD_TABLES.includes(each.table)) };
  });
  // Before the transaction, because the ids of old searches come from crypto.subtle, which it does not wait for.
  const readOld = await Promise.all(
    old.map(async ({ place, from, rows }) => ({ from, rows: await readOldRows({ tables: tablesOf(rows), source: place, deviceId }) })),
  );
  const file = readFileRows({ tables: tablesOf(fromFile), clock, deviceId });

  await db.transaction('rw', fileTablesOf(db), async () => {
    // What is still unreadable is set aside again below.
    const tried = [...wire, ...fromFile, ...old.flatMap(({ rows }) => rows)].map(({ row }) => row);
    await db.quarantine.bulkDelete(tried.map(({ source, id }) => [source, id]));
    const rows = wire.map(({ sent }) => sent);
    for (const collection of ROW_COLLECTIONS) await applyRows({ db, clock, collection, rows });
    await applyEvents({ db, clock, fold, rows });
    for (const each of readOld) await addOldRows({ db, clock, ...each });
    await writeFileRows({ db, clock, fold, file });
  });
}

function tablesOf(rows: readonly { row: QuarantinedRow; table: string }[]): OldTables {
  const tables = new Map<string, OldText[]>();
  for (const { row, table } of rows) tables.set(table, [...(tables.get(table) ?? []), { id: row.id, text: row.text }]);
  return tables;
}

function parsed(text: string): JsonValue {
  try {
    return jsonValueSchema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

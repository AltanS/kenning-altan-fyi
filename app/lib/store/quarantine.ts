/**
 * Rows that a build of this app could not read. They were set aside with their text, and the export file
 * holds them. The next build may read them, and the server does not send a row twice. So each start tries again.
 *
 * Only what the server sent and what the old build wrote gets here. A row of an export file never does,
 * because a file can say anything (restore.ts).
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
import { addEvents, mergeRows } from './merge-rows';
import { addOldRows } from './old-rows';
import { applyEvents, applyRows } from './replica';
import { fileTablesOf } from './restore';
import { isReadableRow } from './row-schemas';
import { forNextAccount, isLive, ROW_COLLECTIONS, type RowSource } from './saved-row';
import { eventFromWire, rowFromWire } from './wire-rows';

const seenSchema = z.record(z.string(), z.array(z.number()));
const head = { c: z.enum(SYNC_COLLECTIONS), id: z.string(), l: z.number(), d: z.string(), u: z.number(), s: seenSchema.optional() };
const wireRowSchema = z.discriminatedUnion('del', [
  z.object({ ...head, del: z.literal(true), p: z.null() }),
  z.object({ ...head, del: z.literal(false), p: z.record(z.string(), jsonValueSchema) }),
]) satisfies z.ZodType<WireRow>;

/** The rows of the old build, and how each place of theirs is merged. */
const OLD_PLACES: readonly { place: string; from: RowSource }[] = [
  { place: ASIDE.oldDatabase, from: 'old-database' },
  { place: ASIDE.oldDocument, from: 'old-document' },
];

export async function readAgain({ db, clock, fold }: { db: KenningDb; clock: Clock; fold: FoldCard }): Promise<void> {
  const aside = (await db.quarantine.toArray()).map((row) => {
    const [place = '', table = ''] = row.source.split(':');
    return { row, place, table };
  });
  if (aside.length === 0) return;
  const record = await db.kv.get('deviceId');
  const deviceId = parseKv('deviceId', record?.value);
  if (deviceId === undefined) throw new Error('The store has no device id.');

  const wireOf = (wanted: string) =>
    aside.flatMap(({ row, place }) => {
      const sent = place === wanted ? wireRowSchema.safeParse(parsed(row.text)).data : undefined;
      return sent === undefined ? [] : [{ row, sent }];
    });
  const wire = wireOf(ASIDE.server);
  const leftOver = wireOf(ASIDE.leftOver).filter(({ sent }) => isReadable(sent));
  const old = OLD_PLACES.map(({ place, from }) => {
    return { place, from, rows: aside.filter((each) => each.place === place && OLD_TABLES.includes(each.table)) };
  });
  // Before the transaction, because the ids of old searches come from crypto.subtle, which it does not wait for.
  const readOld = await Promise.all(
    old.map(async ({ place, from, rows }) => ({ from, rows: await readOldRows({ tables: tablesOf(rows), source: place, deviceId }) })),
  );

  await db.transaction('rw', fileTablesOf(db), async () => {
    // What is still unreadable is set aside again below.
    const tried = [...wire, ...leftOver, ...old.flatMap(({ rows }) => rows)].map(({ row }) => row);
    await db.quarantine.bulkDelete(tried.map(({ source, id }) => [source, id]));
    const rows = wire.map(({ sent }) => sent);
    for (const collection of ROW_COLLECTIONS) await applyRows({ db, clock, collection, rows });
    await applyEvents({ db, clock, fold, rows });
    for (const each of readOld) await addOldRows({ db, clock, ...each });
    await addLeftOver({ db, clock, fold, rows: leftOver.map(({ sent }) => sent) });
  });
}

function isReadable(sent: WireRow): boolean {
  if (sent.c === 'reviews') return eventFromWire(sent) !== null;
  const row = rowFromWire(sent);
  return isLive(row) && isReadableRow({ collection: sent.c, row });
}

interface AddLeftOver {
  db: KenningDb;
  clock: Clock;
  fold: FoldCard;
  rows: readonly WireRow[];
}

/** Another account got these from the server. The one that has them now has to send them. */
async function addLeftOver({ db, clock, fold, rows }: AddLeftOver): Promise<void> {
  for (const collection of ROW_COLLECTIONS) {
    const saved = rows.filter((row) => row.c === collection).map((row) => rowFromWire(row));
    await mergeRows({ db, clock, collection, rows: saved.flatMap((row) => (isLive(row) ? [forNextAccount(row)] : [])), from: 'left-over' });
  }
  await addEvents({ db, clock, fold, events: rows.filter((row) => row.c === 'reviews').flatMap((row) => eventFromWire(row) ?? []) });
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

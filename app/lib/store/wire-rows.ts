/** Rows and events as they go over the wire (app/lib/sync/wire.ts), and back. */
import type { JsonObject, JsonValue } from '#app/lib/json';
import type { SyncCollection, WireHead, WireRow } from '#app/lib/sync/wire';
import type { ReviewEvent } from '#app/lib/tutor/types';
import { holdsText } from './kept-text';
import type { RowCollection } from './ports';
import { eventSchema } from './row-schemas';
import { isLive, type AnyRow, type LiveRow, type SavedEvent, type SavedRow } from './saved-row';

/**
 * Fields of a saved row that are no content. `local` holds text of a dictionary that the reader imported,
 * and that text never leaves the device (ADR-0013). None of them is believed when it comes from outside.
 * `writtenOver` was written by a build that was never released.
 */
const NO_CONTENT = new Set([
  'id',
  'lamport',
  'deviceId',
  'updatedAt',
  'deleted',
  'dirty',
  'refused',
  'local',
  'undated',
  'seen',
  'takenIn',
  'writtenOver',
]);
/** The device of an event is part of the event. */
const NO_EVENT_CONTENT = new Set(['id', 'dirty', 'refused']);

export function rowToWire({ collection, row }: { collection: RowCollection; row: SavedRow<AnyRow> }): WireRow {
  const head: WireHead = { c: collection, id: row.id, l: row.lamport, d: row.deviceId, u: row.updatedAt };
  // Only its writer knows what it had seen, and every device needs to know (kept-text.ts).
  if (row.seen !== undefined) head.s = row.seen;
  if (!isLive(row)) return { ...head, del: true, p: null };
  return { ...head, del: false, p: contentOf(row, NO_CONTENT) };
}

/** The log is insert-only, so every event has the same lamport. */
export function eventToWire(event: SavedEvent): WireRow {
  const head = { c: 'reviews', id: event.id, l: 1, d: event.deviceId, u: event.at } as const;
  return { ...head, del: false, p: contentOf({ ...event }, NO_EVENT_CONTENT) };
}

export function rowFromWire(row: WireRow): SavedRow<AnyRow> {
  const stamp = { id: row.id, lamport: row.l, deviceId: row.d, updatedAt: row.u };
  const saved: SavedRow<AnyRow> = row.del ? { ...stamp, deleted: true } : asLive({ content: row.p, stamp });
  if (row.s !== undefined && row.c !== 'reviews' && holdsText(row.c)) saved.seen = row.s;
  return saved;
}

/** null for an event that this build cannot read. */
export function eventFromWire(row: WireRow): ReviewEvent | null {
  const parsed = eventSchema.safeParse({ ...contentOf(row.p ?? {}, NO_EVENT_CONTENT), id: row.id });
  return parsed.success ? parsed.data : null;
}

/** Fields by name, as they came out of JSON or out of a table. */
type Content = Readonly<Record<string, JsonValue | undefined>>;

interface LiveParts {
  content: Content;
  stamp: { id: string; lamport: number; deviceId: string; updatedAt: number };
}

/** A live row out of content that this device did not write. */
export function asLive({ content, stamp }: LiveParts): LiveRow<AnyRow> {
  return Object.assign(contentOf(content, NO_CONTENT), stamp, { deleted: false as const });
}

function contentOf(source: Content, leftOut: ReadonlySet<string>): JsonObject {
  return Object.fromEntries(
    Object.entries(source).flatMap(([key, value]) => (value === undefined || leftOut.has(key) ? [] : [[key, value] as const])),
  );
}

export function wireKey(row: { c: SyncCollection; id: string }): string {
  return `${row.c}\u0000${row.id}`;
}

/** Rows and events as they go over the wire (app/lib/sync/wire.ts), and back. */
import type { JsonObject, JsonValue } from '#app/lib/json';
import type { SyncCollection, WireRow } from '#app/lib/sync/wire';
import type { ReviewEvent } from '#app/lib/tutor/types';
import { holdsText, versionFrom } from './kept-text';
import type { RowCollection } from './ports';
import { eventSchema } from './row-schemas';
import { isLive, type AnyRow, type LiveRow, type SavedEvent, type SavedRow } from './saved-row';

/**
 * Fields of a saved row that are no content. `local` holds text of a dictionary that the reader imported,
 * and that text never leaves the device (ADR-0013). None of them is believed when it comes from outside.
 *
 * `writtenOver` is the exception. A note and a list item carry it to the other devices, because only the writer
 * knows which version it had seen (kept-text.ts). The server keeps it like any field that it does not know.
 */
const NO_CONTENT = new Set(['id', 'lamport', 'deviceId', 'updatedAt', 'deleted', 'dirty', 'refused', 'local', 'undated', 'writtenOver']);
/** The device of an event is part of the event. */
const NO_EVENT_CONTENT = new Set(['id', 'dirty', 'refused']);

export function rowToWire({ collection, row }: { collection: RowCollection; row: SavedRow<AnyRow> }): WireRow {
  const head = { c: collection, id: row.id, l: row.lamport, d: row.deviceId, u: row.updatedAt };
  if (!isLive(row)) return { ...head, del: true, p: null };
  const content = contentOf(row, NO_CONTENT);
  if (holdsText(collection) && row.writtenOver !== undefined) content.writtenOver = row.writtenOver;
  return { ...head, del: false, p: content };
}

/** The log is insert-only, so every event has the same lamport. */
export function eventToWire(event: SavedEvent): WireRow {
  const head = { c: 'reviews', id: event.id, l: 1, d: event.deviceId, u: event.at } as const;
  return { ...head, del: false, p: contentOf({ ...event }, NO_EVENT_CONTENT) };
}

export function rowFromWire(row: WireRow): SavedRow<AnyRow> {
  const stamp = { id: row.id, lamport: row.l, deviceId: row.d, updatedAt: row.u };
  if (row.del) return { ...stamp, deleted: true };
  const live = asLive({ content: row.p, stamp });
  const writtenOver = versionFrom(row.p.writtenOver);
  return writtenOver === undefined ? live : { ...live, writtenOver };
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

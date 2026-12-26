/**
 * What a row looks like inside the store, and the rules that both stores share.
 *
 * Pure on purpose: the Dexie store and the in-memory store call these functions, so a stamp or a
 * tombstone cannot come out one way in a test and another way on a device.
 */
import type { JsonValue } from '#app/lib/json';
import { SYNC_COLLECTIONS } from '#app/lib/sync/wire';
import type { ReviewEvent } from '#app/lib/tutor/types';
import type { Clock } from './clock';
import { isNewer, STORE_TABLES_V1, type RowCollection, type Stamp, type Stored } from './ports';
import { StoreError } from './store-error';
import { wellFormedRow } from './well-formed';

/** The next sync sends it. */
export const UNSENT = 1;
/** The server does not take it. It stays on this device until the reader changes it. */
export const REFUSED = 2;

/** The stamp of a version of a row. A type and not an interface, because a row that holds one is JSON. */
export type VersionRef = { lamport: number; deviceId: string };

interface SendState {
  /** Absent when the server has the row, never 0. An absent field is not in the index, so the index holds only these rows. */
  dirty?: typeof UNSENT | typeof REFUSED;
  /** Why the server refused the row. The next edit clears it, because the new text may be fine. */
  refused?: string;
  /** Written while nobody had confirmed the clock. The stamp only counts then, and gets its time later. */
  undated?: 1;
  /**
   * The newest version from outside that the writer had seen. null: there was none. Absent: an older build
   * wrote the row and cannot say. It tells two texts that did not know of each other (kept-text.ts).
   */
  writtenOver?: VersionRef | null;
}

export type LiveRow<T> = T & Stamp & { deleted: false } & SendState;

/** A deleted row. It has no field for content, so deleted text cannot stay behind. */
export interface Tombstone extends Stamp, Omit<SendState, 'refused'> {
  id: string;
  deleted: true;
}

export type SavedRow<T> = LiveRow<T> | Tombstone;

/** All collections that hold stamped rows. The review log is the one synced thing that does not. */
export const ROW_COLLECTIONS = SYNC_COLLECTIONS.filter((name) => name !== 'reviews');

/** A row of any collection, for code that moves rows and never looks into them. */
export interface AnyRow {
  id: string;
  [field: string]: JsonValue | undefined;
}

/** Events carry no stamp of their own: on the wire the lamport is 1 and the device is the event's. */
export type SavedEvent = ReviewEvent & Pick<SendState, 'dirty' | 'refused'>;

/** Who writes, and when. */
export interface Edit {
  deviceId: string;
  at: number;
  /** The server has confirmed the time. */
  isConfirmed: boolean;
}

export function editBy({ deviceId, clock }: { deviceId: string; clock: Clock }): Edit {
  return { deviceId, at: clock.now(), isConfirmed: clock.isConfirmed() };
}

/** What a stamp counts in, so that the newer one of two edits wins also when neither device saw the other. */
export function secondsOf(time: number): number {
  return Math.floor(time / 1000);
}

/** The current version of a row, as an edit sees it. */
type Version = VersionRef & SendState;

function stampOf({ current, edit }: { current: Version | undefined; edit: Edit }) {
  const next = (current?.lamport ?? 0) + 1;
  const stamp = {
    // Never less than what this device has seen, whatever the clocks say.
    lamport: edit.isConfirmed ? Math.max(next, secondsOf(edit.at)) : next,
    deviceId: edit.deviceId,
    updatedAt: edit.at,
    dirty: UNSENT,
    writtenOver: seenBy(current),
  } as const;
  return edit.isConfirmed ? stamp : { ...stamp, undated: 1 as const };
}

/** An unsent version is this device's own, so it does not count as seen from outside. */
function seenBy(current: Version | undefined): VersionRef | null {
  if (current === undefined) return null;
  const isOwn = current.dirty !== undefined && current.writtenOver !== undefined;
  return isOwn ? (current.writtenOver ?? null) : { lamport: current.lamport, deviceId: current.deviceId };
}

/** The row as a local write saves it. A stamp the caller passes along, such as the one it just read, does not count. */
export function editedRow<T extends { id: string }>({
  row,
  current,
  edit,
}: {
  row: T;
  current: Version | undefined;
  edit: Edit;
}): LiveRow<T> {
  const next: LiveRow<T> = { ...wellFormedRow(row), deleted: false, ...stampOf({ current, edit }) };
  delete next.refused;
  if (edit.isConfirmed) delete next.undated;
  return next;
}

export function tombstoneOf(current: Version & { id: string }, edit: Edit): Tombstone {
  return { id: current.id, deleted: true, ...stampOf({ current, edit }) };
}

/** An edit from before the clock was confirmed gets the time at which it was made. */
export function datedRow<T extends SavedRow<AnyRow>>(row: T, clock: Clock): T {
  const updatedAt = clock.correct(row.updatedAt);
  const next = { ...row, updatedAt, lamport: Math.max(row.lamport, secondsOf(updatedAt)) };
  delete next.undated;
  return next;
}

/**
 * Where a row with a stamp of its own comes from.
 * 'old-database' is the TinyBase database of this browser, 'old-document' the one document that the old
 * build kept on the server, 'left-over' a database that belongs to no account any more (left-over.ts). No
 * new server knows their rows, so all three come in unsent.
 */
export type RowSource = 'server' | 'old-database' | 'old-document' | 'left-over';

export interface Merge {
  incoming: SavedRow<AnyRow>;
  current: SavedRow<AnyRow> | undefined;
  from: RowSource;
}

/** The row to save, or null when the device already holds the right one. The greater stamp wins, whole. */
export function mergedRow({ incoming, current, from }: Merge): SavedRow<AnyRow> | null {
  if (current === undefined || wins({ incoming, current, from })) return takenOver({ incoming, current, from });
  if (from !== 'server') return null;

  const isSettled = current.dirty === undefined && refusalOf(current) === undefined;
  if (!isNewer(current, incoming)) return isSettled ? null : withoutSendState(current);
  // The server holds an older row than the one it once took from this device, so it lost something.
  return isSettled ? { ...current, dirty: UNSENT } : null;
}

export function wins({ incoming, current, from }: Merge & { current: VersionRef & { updatedAt: number } }): boolean {
  if (from !== 'old-database') return isNewer(incoming, current);
  // Both were written in this browser, by the same clock. So the time decides also when the current row
  // only counts, or lost its lamport in `forNextAccount`.
  return isNewer(incoming, { ...current, lamport: datedLamport(current) });
}

/** The lamport of a row that may come from a build that only counted the edits. The same on every device. */
export function datedLamport({ lamport, updatedAt }: { lamport: number; updatedAt: number }): number {
  const seconds = secondsOf(updatedAt);
  return seconds <= LAST_SECOND ? Math.max(lamport, seconds) : lamport;
}

/** Of the year 2100. A time after it is no time, and a stamp that high would leave the server no room. */
export const LAST_SECOND = 4_102_444_800;

function takenOver({ incoming, current, from }: Merge): SavedRow<AnyRow> {
  const next = withoutSendState(incoming);
  if (from !== 'server') next.dirty = UNSENT;
  if (isLive(next) && isLive(current) && current.local !== undefined) next.local = current.local;
  return next;
}

function withoutSendState(row: SavedRow<AnyRow>): SavedRow<AnyRow> {
  const next = { ...row };
  delete next.dirty;
  delete next.undated;
  if (isLive(next)) {
    delete next.refused;
    return next;
  }
  delete next.writtenOver;
  return next;
}

function refusalOf(row: SavedRow<AnyRow>): string | undefined {
  return isLive(row) ? row.refused : undefined;
}

/**
 * The row of an account that is gone, ready for the next one. Many ids are made from content, so the next
 * account can hold the same id. Lamport 0 loses against every row of that account, also against one that
 * the server copied from its old tables: 'legacy' sorts after every device id. A row that the next
 * account does not have goes in as it is.
 */
export function forNextAccount<T>(row: LiveRow<T>): LiveRow<T> {
  const next: LiveRow<T> = { ...row, lamport: 0, dirty: UNSENT };
  delete next.refused;
  delete next.undated;
  return next;
}

export function isLive<T>(saved: SavedRow<T> | undefined): saved is LiveRow<T> {
  return saved?.deleted === false;
}

/** The row as a caller sees it. What sync needs to know about it is the store's own business. */
export function visible<T>(saved: LiveRow<T>): Stored<T> {
  const row = { ...saved };
  delete row.dirty;
  delete row.undated;
  delete row.writtenOver;
  return row;
}

/** null for a missing and for a deleted row. */
export function toStored<T>(saved: SavedRow<T> | undefined): Stored<T> | null {
  return isLive(saved) ? visible(saved) : null;
}

/** The live rows, sorted by id, which is the order both stores promise for every list. */
export function toStoredList<T extends { id: string }>(saved: readonly SavedRow<T>[]): Stored<T>[] {
  return saved
    .filter((row) => isLive(row))
    .map((row) => visible(row))
    .toSorted((a, b) => compareIds(a.id, b.id));
}

export function toEvent(saved: SavedEvent): ReviewEvent {
  const event = { ...saved };
  delete event.dirty;
  delete event.refused;
  return event;
}

/** By code unit, as IndexedDB orders its keys. `localeCompare` would give each device its own order. */
export function compareIds(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The index that can answer `where(field)`: the field's own, or a compound one that starts with it. */
export function indexFor({ collection, field }: { collection: RowCollection; field: string }): string {
  const index = STORE_TABLES_V1[collection].split(', ').find((key) => key === field || key.startsWith(`[${field}+`));
  if (index === undefined) {
    throw new StoreError({ kind: 'not-indexed', message: `"${collection}" has no index on "${field}". Read list() and filter it.` });
  }
  return index;
}

export function duplicateEvent(id: string): StoreError {
  return new StoreError({ kind: 'duplicate-event', message: `The review log already holds the event "${id}".` });
}

/** The owner after `adopt`. The rows of one person never go to the account of another. */
export function adoptedOwner({ current, userId }: { current: number | null; userId: number }): number {
  if (current !== null && current !== userId) {
    throw new StoreError({ kind: 'other-owner', message: 'This device holds the rows of another account.' });
  }
  return userId;
}

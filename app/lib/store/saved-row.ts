/**
 * What a row looks like inside the store, and the rules that both stores share.
 *
 * Pure on purpose: the Dexie store and the in-memory store call these functions, so a stamp or a
 * tombstone cannot come out one way in a test and another way on a device.
 */
import type { ReviewEvent } from '#app/lib/tutor/types';
import { STORE_TABLES_V1, type RowCollection, type Stamp, type StampRef, type Stored } from './ports';
import { StoreError } from './store-error';

/** `dirty` is 1 or absent, never 0. An absent field is not in the index, so the index holds only unsent rows. */
interface SendState {
  dirty?: 1;
  /** Why the server refused the row. The next edit clears it, because the new text may be fine. */
  refused?: string;
}

export type LiveRow<T> = T & Stamp & { deleted: false } & SendState;

/** A deleted row. It has no field for content, so deleted text cannot stay behind. */
export interface Tombstone extends Stamp {
  id: string;
  deleted: true;
  dirty?: 1;
}

export type SavedRow<T> = LiveRow<T> | Tombstone;

/** Events carry no stamp of their own: on the wire the lamport is 1 and the device is the event's. */
export type SavedEvent = ReviewEvent & SendState;

/** Who writes, and when. */
export interface Edit {
  deviceId: string;
  at: number;
}

/** The row as a local write saves it. A stamp the caller passes along, such as the one it just read, does not count. */
export function editedRow<T extends { id: string }>({
  row,
  current,
  edit,
}: {
  row: T;
  current: StampRef | undefined;
  edit: Edit;
}): LiveRow<T> {
  const next: LiveRow<T> = {
    ...row,
    lamport: (current?.lamport ?? 0) + 1,
    deviceId: edit.deviceId,
    updatedAt: edit.at,
    deleted: false,
    dirty: 1,
  };
  delete next.refused;
  return next;
}

export function tombstoneOf(current: { id: string; lamport: number }, edit: Edit): Tombstone {
  return {
    id: current.id,
    lamport: current.lamport + 1,
    deviceId: edit.deviceId,
    updatedAt: edit.at,
    deleted: true,
    dirty: 1,
  };
}

export function isLive<T>(saved: SavedRow<T> | undefined): saved is LiveRow<T> {
  return saved?.deleted === false;
}

/** The row as a caller sees it. The dirty flag is the store's own business. */
export function visible<T>(saved: LiveRow<T>): Stored<T> {
  const row = { ...saved };
  delete row.dirty;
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

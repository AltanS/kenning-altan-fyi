/**
 * Nobody loses a text that they wrote.
 *
 * A note is the only long text in this app, and two devices can write the same one without having seen each
 * other. One of them wins the place, as with every row. The other text becomes a note of its own that says
 * where it comes from.
 *
 * Every device that holds both versions finds this out by itself, and all of them make the same row: its id
 * and its stamp come from the text that lost. So the copy is there once, and deleting it deletes it everywhere.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';
import type { KenningDb } from './db';
import { isNewer, type NoteRow, type RowCollection } from './ports';
import { isLive, UNSENT, type AnyRow, type LiveRow, type SavedRow, type VersionRef } from './saved-row';

const TEXT_FIELDS: ReadonlyMap<RowCollection, string> = new Map([
  ['notes', 'text'],
  ['listItems', 'note'],
]);

/** The server takes no longer id. */
const ID_CHARS = 200;

export function holdsText(collection: RowCollection): boolean {
  return TEXT_FIELDS.has(collection);
}

const versionSchema = z.object({ lamport: z.number(), deviceId: z.string() }).nullable().optional().catch(undefined);

/** What a row from outside says about the version it was written over. */
export function versionFrom(value: JsonValue | undefined): VersionRef | null | undefined {
  return versionSchema.parse(value);
}

export interface Meeting {
  collection: RowCollection;
  winner: SavedRow<AnyRow>;
  loser: SavedRow<AnyRow>;
}

/** The text that would be lost, as a note of its own. null when there is none, or when the winner had seen it. */
export function keptText({ collection, winner, loser }: Meeting): (NoteRow & LiveRow<{ id: string }>) | null {
  const field = TEXT_FIELDS.get(collection);
  if (field === undefined || !isLive(loser)) return null;
  const text = String(loser[field] ?? '');
  if (text.trim() === '' || hasSeen({ winner, loser })) return null;
  if (isLive(winner) && String(winner[field] ?? '').includes(text.trim())) return null;
  const { lamport, deviceId, updatedAt } = loser;
  return {
    id: `kept:${lamport}:${deviceId}:${loser.id}`.slice(0, ID_CHARS),
    headwordId: textOrNull(loser.headwordId),
    text,
    keptFrom: { collection: collection === 'notes' ? 'notes' : 'listItems', id: loser.id, word: textOrNull(loser.lemma) },
    ...entryOf(loser),
    lamport,
    deviceId,
    updatedAt,
    deleted: false,
    dirty: UNSENT,
    writtenOver: null,
  };
}

function hasSeen({ winner, loser }: Omit<Meeting, 'collection'>): boolean {
  // The next account on this device cannot have seen what was written before it signed in.
  if (loser.lamport === 0 && loser.dirty !== undefined) return false;
  // Its own earlier version.
  if (loser.deviceId === winner.deviceId) return true;
  if (winner.writtenOver === null) return false;
  if (winner.writtenOver !== undefined) return !isNewer(loser, winner.writtenOver);
  // An older build wrote the winner, or another device deleted the row. Neither says what it had seen. Two
  // rows of older builds are as they always were: the newer one stays. No older build ever saw a text of
  // this one, and nobody has seen one that is still unsent.
  if (loser.writtenOver === undefined) return true;
  return loser.dirty === undefined && !isLive(winner);
}

function entryOf(loser: AnyRow): Pick<NoteRow, 'entryId'> {
  const entryId = textOrNull(loser.entryId);
  return entryId === null ? {} : { entryId };
}

function textOrNull(value: JsonValue | undefined): string | null {
  return value === undefined || value === null ? null : String(value);
}

/** Call it inside a read-write transaction on notes. A copy that is here already stays as it is, also a deleted one. */
export async function keepTexts(db: KenningDb, notes: readonly NonNullable<ReturnType<typeof keptText>>[]): Promise<void> {
  if (notes.length === 0) return;
  const table = db.rows('notes');
  const known = await table.bulkGet(notes.map((note) => note.id));
  await table.bulkPut(notes.filter((_note, index) => known[index] === undefined));
}

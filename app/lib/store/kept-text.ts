/**
 * Nobody loses a text that they wrote.
 *
 * A note is the only long text in this app, and two devices can write the same one without having seen each
 * other. So can one device: a field that stands open while another tab or a sync writes. One text wins the
 * place, as with every row. The other one becomes a note of its own that says where it comes from.
 *
 * It goes without a copy only when the writer of the winner had it in front of them (seen.ts), or when the
 * winner is the same text with lines added. In doubt the copy stays: one too many costs a tap, a lost text
 * cannot be brought back.
 *
 * Every device that holds both versions finds this out by itself, and all of them make the same row: its id
 * and its stamp come from the text that lost. So the copy is there once, and deleting it deletes it everywhere.
 */
import type { JsonValue } from '#app/lib/json';
import type { SeenVersions } from '#app/lib/sync/wire';
import type { KenningDb } from './db';
import type { NoteRow, RowCollection, Stored } from './ports';
import { isLive, UNSENT, type LiveRow, type SavedRow } from './saved-row';
import { hasSeen, seenUpTo, seenWith } from './seen';
import { shortHash } from './short-hash';

/** What this file reads of a row. Every row fits, also one of a collection without a text. */
export interface TextFields {
  id: string;
  text?: JsonValue;
  note?: JsonValue;
  headwordId?: JsonValue;
  lemma?: JsonValue;
  entryId?: JsonValue;
}

const TEXT_FIELDS: ReadonlyMap<RowCollection, 'text' | 'note'> = new Map([
  ['notes', 'text'],
  ['listItems', 'note'],
]);

export function holdsText(collection: RowCollection): boolean {
  return TEXT_FIELDS.has(collection);
}

/** Empty for a deleted row, and in a collection that holds no text. */
export function textOf({ collection, row }: { collection: RowCollection; row: SavedRow<TextFields> | undefined }): string {
  const field = TEXT_FIELDS.get(collection);
  return field === undefined || !isLive(row) ? '' : String(row[field] ?? '');
}

export interface Meeting {
  collection: RowCollection;
  winner: SavedRow<TextFields>;
  loser: SavedRow<TextFields>;
}

export type KeptNote = LiveRow<NoteRow>;

/** The text that would be lost, as a note of its own. null when there is none, or when the winner had seen it. */
export function keptText({ collection, winner, loser }: Meeting): KeptNote | null {
  if (!isLive(loser)) return null;
  const text = textOf({ collection, row: loser });
  if (text.trim() === '' || isContinued({ text, by: textOf({ collection, row: winner }) })) return null;
  if (hadSeen({ winner, loser })) return null;
  const { lamport, deviceId, updatedAt } = loser;
  return {
    // With the text in it, because a text that is over the limit of `seen` must never meet another one here.
    id: `kept:${lamport}:${deviceId}:${shortHash(`${loser.id}\u0000${text}`)}`,
    headwordId: textOrNull(loser.headwordId),
    text,
    keptFrom: { collection: collection === 'notes' ? 'notes' : 'listItems', id: loser.id, word: textOrNull(loser.lemma) },
    ...entryOf(loser),
    lamport,
    deviceId,
    updatedAt,
    deleted: false,
    dirty: UNSENT,
    seen: {},
  };
}

/** Only whole lines at an end. "no" also stands in "I do not know", and there it is another thought. */
function isContinued({ text, by }: { text: string; by: string }): boolean {
  const [part, whole] = [text.trim(), by.trim()];
  return whole === part || whole.startsWith(`${part}\n`) || whole.endsWith(`\n${part}`);
}

function hadSeen({ winner, loser }: Omit<Meeting, 'collection'>): boolean {
  if (winner.seen !== undefined) return hasSeen(winner.seen, loser);
  // An older build wrote the winner and cannot say. But two versions that the older build of one browser
  // wrote stood in one database, one after the other.
  return loser.seen === undefined && loser.deviceId === winner.deviceId;
}

function entryOf(loser: TextFields): Pick<NoteRow, 'entryId'> {
  const entryId = textOrNull(loser.entryId);
  return entryId === null ? {} : { entryId };
}

function textOrNull(value: JsonValue | undefined): string | null {
  return value === undefined || value === null ? null : String(value);
}

export interface Writing {
  collection: RowCollection;
  /** What stands in the row now. */
  current: SavedRow<TextFields> | undefined;
  /** What stood on the screen when the reader began to write. null: nothing. Absent: what stands there now. */
  over: Stored<TextFields> | null | undefined;
}

/** What an edit of this device is based on. undefined in a collection that holds no text. */
export function seenBefore({ collection, current, over }: Writing): SeenVersions | undefined {
  if (!holdsText(collection)) return undefined;
  if (over === undefined || isOnScreen({ collection, current, over })) return current === undefined ? {} : seenWith(current);
  if (over === null) return {};
  const chain = current?.seen !== undefined && hasSeen(current.seen, over) ? seenUpTo(current.seen, over) : {};
  return seenWith({ ...over, seen: chain });
}

/** The same text may have another stamp by now: the word moved to another list, or the clock was set right. */
function isOnScreen({ collection, current, over }: Writing): boolean {
  const seen = over === null || over === undefined ? undefined : ({ ...over, deleted: false } as const);
  return textOf({ collection, row: seen }) === textOf({ collection, row: current });
}

/** Call it inside a read-write transaction on notes. A copy that is here already stays as it is, also a deleted one. */
export async function keepTexts(db: KenningDb, notes: readonly KeptNote[]): Promise<void> {
  if (notes.length === 0) return;
  const table = db.rows('notes');
  const known = await table.bulkGet(notes.map((note) => note.id));
  await table.bulkPut(notes.filter((_note, index) => known[index] === undefined));
}

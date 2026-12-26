/** The reader's own line on a lookup. */
import { lookupKey } from '#app/lib/page/days';
import type { NoteRow, Store, Stored } from '#app/lib/store/ports';

type OnEntry = Stored<NoteRow> & { entryId: string };

/** A text that another device replaced names its entry too, but it does not stand there. It is kept under Notes. */
function standsOnEntry(note: Stored<NoteRow>): note is OnEntry {
  return note.entryId !== undefined && note.keptFrom === undefined;
}

/** One note per entry, so writing it again changes the same row on every device. */
function entryNote(entryId: string, text: string): NoteRow {
  return { id: `n:${entryId}`, headwordId: null, text, entryId };
}

/** The text on each entry that has one. */
export function notesByEntry(notes: readonly Stored<NoteRow>[]): ReadonlyMap<string, string> {
  return new Map(notes.filter(standsOnEntry).map(({ entryId, text }) => [entryId, text]));
}

/** The rows that stand on this entry and on no other one. */
export async function notesOnEntry(store: Store, entryId: string): Promise<Stored<NoteRow>[]> {
  return (await store.rows.notes.list()).filter((note) => standsOnEntry(note) && note.entryId === entryId);
}

/**
 * The note to show with an entry: its own, else the newest one on the same text on another day. The full entry shows
 * the newest day, and a note from an older day must be there too.
 */
export async function noteOnLookup(store: Store, entryId: string): Promise<Stored<NoteRow> | null> {
  const notes = (await store.rows.notes.list()).filter(standsOnEntry);
  const own = notes.find((note) => note.entryId === entryId);
  if (own !== undefined) return own;
  const entry = await store.rows.history.get(entryId);
  if (entry === null || notes.length === 0) return null;
  const others = await Promise.all(
    notes.map(async (note) => ({ note, on: await store.rows.history.get(note.entryId) })),
  );
  const same = others.flatMap(({ note, on }) =>
    on !== null && lookupKey(on) === lookupKey(entry) ? [{ note, at: on.at }] : [],
  );
  return same.toSorted((a, b) => b.at - a.at)[0]?.note ?? null;
}

export interface NoteEdit {
  entryId: string;
  /** The note that stood in the field when the reader opened it, null for a new one. Another tab can have changed it since. */
  found: Stored<NoteRow> | null;
  text: string;
}

/** Writes the note where it stands. An empty text takes it away. */
export async function writeEntryNote(store: Store, { entryId, found, text }: NoteEdit): Promise<void> {
  if (text !== '') {
    const { id, headwordId, entryId: on } = found ?? entryNote(entryId, text);
    await store.rows.notes.put({ id, headwordId, text, entryId: on ?? entryId }, { over: found });
    return;
  }
  if (found !== null) await store.rows.notes.remove(found.id, { over: found });
}

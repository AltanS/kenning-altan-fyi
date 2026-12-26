/**
 * Every note the reader wrote, for the Notes tab: on a lookup, on a saved word, and those with no place any more,
 * because their lookup is gone, they come from the old app, or a newer text took their place.
 */
import { entryAddress } from '#app/lib/page/fragment';
import type { ListItemRow, NoteRow, Store, Stored } from '#app/lib/store/ports';
import { loadSavedPage } from './load-saved';
import type { Undo } from './saved-actions';
import { notesOf, savedAt, wordNoteId, wordOfNoteId, type SavedWord } from './saved-model';
import { stripStamp } from './strip-stamp';

export interface WrittenNote {
  id: string;
  text: string;
  at: number;
  /** The word or the sentence that the note is about, when a row still knows it. */
  word: string | null;
  /** A newer text, often from another device, stands where this one stood. */
  isKept: boolean;
  /** The page on which it stands with its word. null when that place is gone. */
  place: string | null;
  /** The rows that hold the text, as the reader saw them. A word on two lists can hold it twice. */
  rows: { notes: Stored<NoteRow>[]; listItems: Stored<ListItemRow>[] };
}

const SAVED = '/saved';

export async function writtenNotes(store: Store): Promise<WrittenNote[]> {
  const [{ words }, notes] = await Promise.all([loadSavedPage({ store }), store.rows.notes.list()]);
  const placed = new Set(words.flatMap((word) => wordNoteId(word) ?? []));
  const others = notes.filter((note) => !placed.has(note.id));
  return [
    ...words.flatMap((word) => notesOnWord(word, notes)),
    ...(await Promise.all(others.map((note) => noteElsewhere({ store, note, words })))),
  ];
}

/** A word can have one text for all its lists, or another one on each. */
function notesOnWord(word: SavedWord, notes: readonly Stored<NoteRow>[]): WrittenNote[] {
  const own = notes.find((note) => note.id === wordNoteId(word));
  return notesOf(word, null).map((text) => {
    const items = word.items.filter((item) => item.note === text);
    const ownHere = own?.text === text ? [own] : [];
    return {
      id: `${word.key} ${text}`,
      text,
      at: Math.max(...[...items, ...ownHere].map((row) => row.updatedAt)),
      word: word.lemma,
      isKept: false,
      place: SAVED,
      rows: { notes: ownHere, listItems: items },
    };
  });
}

async function noteElsewhere({ store, note, words }: { store: Store; note: Stored<NoteRow>; words: readonly SavedWord[] }): Promise<WrittenNote> {
  const entry = note.entryId === undefined ? null : await store.rows.history.get(note.entryId);
  const isKept = note.keptFrom !== undefined;
  return {
    id: note.id,
    text: note.text,
    at: note.updatedAt,
    word: note.keptFrom?.word ?? entry?.query ?? wordOfNoteId(note.keptFrom?.id ?? note.id) ?? wordOf(note, words),
    isKept,
    place: entry === null || isKept ? null : entryAddress(entry),
    rows: { notes: [note], listItems: [] },
  };
}

/** The old app wrote a note on a word of the server. A saved row of the same word can name it. */
function wordOf({ headwordId }: NoteRow, words: readonly SavedWord[]): string | null {
  if (headwordId === null) return null;
  const named = words.find(({ favorite, items }) => favorite?.headwordId === headwordId || items.some((item) => item.headwordId === headwordId));
  return named?.lemma ?? null;
}

/**
 * A note is a row of its own, except on a list: there the text in the row of the word is emptied. A row that
 * holds another text by now stays. The reader deleted the one that they saw.
 *
 * THE UNDO BRINGS BACK WHAT THE READER SAW, also when it was gone before the delete came to it: a sync brought
 * the delete of another device while the list still showed the note, or the button was tapped twice. The page
 * says "deleted" and offers the way back then too. Only a word that has left its list does not come back.
 */
export async function deleteNote({ store, note }: { store: Store; note: WrittenNote }): Promise<Undo> {
  const read = await Promise.all(note.rows.notes.map(async (seen) => ({ seen, now: await store.rows.notes.get(seen.id) })));
  const rows = read.filter(({ now }) => now === null || now.text === note.text);
  const items = (await Promise.all(note.rows.listItems.map(({ id }) => store.rows.listItems.get(id)))).flatMap((item) =>
    item?.note === note.text || item?.note === '' ? [item] : [],
  );
  for (const { now } of rows) if (now !== null) await store.rows.notes.remove(now.id, { over: now });
  for (const item of items) {
    if (item.note !== '') await store.rows.listItems.put({ ...stripStamp(item), addedAt: savedAt(item), note: '' }, { over: item });
  }
  return async () => {
    for (const { seen, now } of rows) await store.rows.notes.put(stripStamp(now ?? seen), { over: now ?? seen });
    for (const item of items) await store.rows.listItems.put({ ...stripStamp(item), addedAt: savedAt(item), note: note.text }, { over: item });
  };
}

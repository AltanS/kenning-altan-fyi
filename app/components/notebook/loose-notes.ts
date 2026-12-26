/**
 * The notes that have no other place to stand: their lookup or their saved word is gone, they come from the old
 * app, or a newer text took their place.
 */
import type { Store } from '#app/lib/store/ports';
import type { Undo } from './saved-actions';
import { wordNoteId, wordOfNoteId } from './saved-model';
import { stripStamp } from './strip-stamp';

export interface LooseNote {
  id: string;
  text: string;
  at: number;
  /** The word that the note was about, when a row still knows it. */
  word: string | null;
  /** A newer text, often from another device, stands where this one stood. */
  isKept: boolean;
}

export async function looseNotes(store: Store): Promise<LooseNote[]> {
  const found: LooseNote[] = [];
  const placed = await notesOnSavedWords(store);
  for (const note of await store.rows.notes.list()) {
    if (placed.has(note.id)) continue;
    const entry = note.entryId === undefined ? null : await store.rows.history.get(note.entryId);
    if (entry !== null && note.keptFrom === undefined) continue;
    const named = note.keptFrom?.word ?? entry?.query ?? wordOfNoteId(note.keptFrom?.id ?? note.id);
    const word = named ?? (await wordOf({ store, headwordId: note.headwordId }));
    found.push({ id: note.id, text: note.text, at: note.updatedAt, word, isKept: note.keptFrom !== undefined });
  }
  return found;
}

/** The ids that a note on a saved word has. Those notes stand with their word. */
async function notesOnSavedWords(store: Store): Promise<ReadonlySet<string>> {
  const [favorites, items] = await Promise.all([store.rows.favorites.list(), store.rows.listItems.list()]);
  return new Set([...favorites, ...items].flatMap((row) => wordNoteId(row) ?? []));
}

/** The old app wrote a note on a word of the server. A saved row of the same word can name it. */
async function wordOf({ store, headwordId }: { store: Store; headwordId: string | null }): Promise<string | null> {
  if (headwordId === null) return null;
  const [favorites, items] = await Promise.all([store.rows.favorites.list(), store.rows.listItems.list()]);
  return [...favorites, ...items].find((row) => row.headwordId === headwordId)?.lemma ?? null;
}

export async function deleteNote({ store, id }: { store: Store; id: string }): Promise<Undo> {
  const before = await store.rows.notes.get(id);
  if (before === null) return async () => undefined;
  await store.rows.notes.remove(id);
  return async () => void (await store.rows.notes.put(stripStamp(before)));
}

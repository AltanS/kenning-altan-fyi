/**
 * The writes of /saved. Each destructive one returns how to take it back. None of them touches the review
 * log: saving, sorting and covering are not answers.
 */
import { favoriteId, type FavoriteRow, type ListItemRow, type ListRow, type Store } from '#app/lib/store/ports';
import { savedAt, wordNoteId, type NotePlace, type SavedWord } from './saved-model';
import { stripStamp } from './strip-stamp';

export type Undo = () => Promise<void>;

/**
 * Writes the word's first day into the rows that stay, when the row that carried it goes or when an old row
 * has none. Without it "newest first" would move the word.
 */
async function keepPlace({ store, word, favorite, items }: { store: Store; word: SavedWord; favorite: SavedWord['favorite']; items: SavedWord['items'] }): Promise<void> {
  if (favorite !== null && favorite.addedAt !== word.at) await store.rows.favorites.put({ ...stripStamp(favorite), addedAt: word.at });
  for (const item of items.filter((row) => row.addedAt !== word.at)) await store.rows.listItems.put({ ...stripStamp(item), addedAt: word.at });
}

/** Takes the word off the star and every list, with its notes. */
export async function deleteWord({ store, word }: { store: Store; word: SavedWord }): Promise<Undo> {
  const noteId = wordNoteId(word);
  const note = noteId === null ? null : await store.rows.notes.get(noteId);
  if (word.favorite !== null) await store.rows.favorites.remove(word.favorite.id);
  for (const item of word.items) await store.rows.listItems.remove(item.id);
  if (note !== null) await store.rows.notes.remove(note.id);
  return async () => {
    if (note !== null) await store.rows.notes.put(stripStamp(note));
    if (word.favorite !== null) await store.rows.favorites.put(stripStamp(word.favorite));
    for (const item of word.items) await store.rows.listItems.put(stripStamp(item));
  };
}

/** Stars the word, or gives the star back. A word without languages cannot be starred. */
export async function toggleStar({ store, word }: { store: Store; word: SavedWord }): Promise<void> {
  if (word.favorite !== null) {
    await keepPlace({ store, word, favorite: null, items: word.items });
    return store.rows.favorites.remove(word.favorite.id);
  }
  const [item] = word.items;
  if (item === undefined || word.from === null || word.to === null) return;
  const favorite: FavoriteRow = {
    id: favoriteId({ lemma: word.lemma, from: word.from, to: word.to }),
    headwordId: item.headwordId,
    senseId: item.senseId,
    lemma: word.lemma,
    translationSnapshot: item.translationSnapshot,
    from: word.from,
    to: word.to,
    addedAt: word.at,
  };
  if (item.local !== undefined) favorite.local = item.local;
  await store.rows.favorites.put(favorite);
}

/** The word ends up in exactly this list. */
export async function moveToList({ store, word, listId }: { store: Store; word: SavedWord; listId: string }): Promise<Undo> {
  const [first] = word.items;
  const before = word.items;
  const source = first ?? word.favorite;
  if (source === null || source === undefined) throw new Error(`Saved word ${word.lemma} has no row to move`);
  const added = word.items.some((item) => item.listId === listId) ? null : crypto.randomUUID();
  if (added !== null) {
    const row: ListItemRow = {
      id: added,
      listId,
      headwordId: source.headwordId,
      senseId: source.senseId,
      lemma: word.lemma,
      translationSnapshot: source.translationSnapshot,
      note: first?.note ?? '',
      from: word.from,
      to: word.to,
      addedAt: word.at,
    };
    if (source.local !== undefined) row.local = source.local;
    await store.rows.listItems.put(row);
  }
  const leaving = before.filter((item) => item.listId !== listId);
  await keepPlace({ store, word, favorite: word.favorite, items: word.items.filter((item) => item.listId === listId) });
  for (const item of leaving) await store.rows.listItems.remove(item.id);
  return async () => {
    if (added !== null) await store.rows.listItems.remove(added);
    for (const item of leaving) await store.rows.listItems.put(stripStamp(item));
  };
}

export async function removeFromList({ store, word, listId }: { store: Store; word: SavedWord; listId: string }): Promise<Undo> {
  const leaving = word.items.filter((item) => item.listId === listId);
  await keepPlace({ store, word, favorite: word.favorite, items: word.items.filter((item) => item.listId !== listId) });
  for (const item of leaving) await store.rows.listItems.remove(item.id);
  return async () => {
    for (const item of leaving) await store.rows.listItems.put(stripStamp(item));
  };
}

/** An empty note on a word goes away. In the row of a list the text is only emptied. */
export async function writeNote({ store, place, note }: { store: Store; place: NotePlace; note: string }): Promise<void> {
  const text = note.trim();
  if (place.item !== null) {
    await store.rows.listItems.put({ ...stripStamp(place.item), addedAt: savedAt(place.item), note: text });
    return;
  }
  if (text === '') return store.rows.notes.remove(place.noteId);
  await store.rows.notes.put({ id: place.noteId, headwordId: null, text });
}

export async function createList({ store, name }: { store: Store; name: string }): Promise<string> {
  const id = crypto.randomUUID();
  await store.rows.lists.put({ id, name, languagePair: '' });
  return id;
}

export async function renameList({ store, list, name }: { store: Store; list: ListRow; name: string }): Promise<void> {
  await store.rows.lists.put({ id: list.id, name, languagePair: list.languagePair });
}

/** The store removes a list's items with it, so undo puts both back. */
export async function deleteList({ store, listId }: { store: Store; listId: string }): Promise<Undo> {
  const list = await store.rows.lists.get(listId);
  if (list === null) throw new Error(`No list ${listId}`);
  const items = await store.rows.listItems.where('listId', listId);
  await store.rows.lists.remove(listId);
  return async () => {
    await store.rows.lists.put(stripStamp(list));
    for (const item of items) await store.rows.listItems.put(stripStamp(item));
  };
}

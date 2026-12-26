/**
 * The writes of /saved. Each destructive one returns how to take it back. None of them touches the review
 * log: saving, sorting and covering are not answers.
 *
 * A row of a list holds a text of the reader. So each write says which version of the row the reader saw
 * (`over`). When another one stands there by now, the store keeps its text.
 */
import { favoriteId, type FavoriteRow, type ListItemRow, type ListRow, type Store, type Stored } from '#app/lib/store/ports';
import { savedAt, type NotePlace, type SavedWord } from './saved-model';
import { stripStamp } from './strip-stamp';

export type Undo = () => Promise<void>;

/**
 * Writes the word's first day into the rows that stay, when the row that carried it goes or when an old row
 * has none. Without it "newest first" would move the word.
 */
async function keepPlace({ store, word, favorite, items }: { store: Store; word: SavedWord; favorite: SavedWord['favorite']; items: SavedWord['items'] }): Promise<void> {
  if (favorite !== null && favorite.addedAt !== word.at) await store.rows.favorites.put({ ...stripStamp(favorite), addedAt: word.at });
  for (const item of items.filter((row) => row.addedAt !== word.at)) await store.rows.listItems.put({ ...stripStamp(item), addedAt: word.at }, { over: item });
}

/** The way back. The rows come back as they were. */
async function putBack({ store, items }: { store: Store; items: readonly Stored<ListItemRow>[] }): Promise<void> {
  for (const item of items) await store.rows.listItems.put(stripStamp(item), { over: item });
}

/** Takes the word off the star and every list, with its notes. */
export async function deleteWord({ store, word }: { store: Store; word: SavedWord }): Promise<Undo> {
  const note = word.noteRow;
  if (word.favorite !== null) await store.rows.favorites.remove(word.favorite.id);
  for (const item of word.items) await store.rows.listItems.remove(item.id, { over: item });
  if (note !== null) await store.rows.notes.remove(note.id, { over: note });
  return async () => {
    if (note !== null) await store.rows.notes.put(stripStamp(note), { over: note });
    if (word.favorite !== null) await store.rows.favorites.put(stripStamp(word.favorite));
    await putBack({ store, items: word.items });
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

/** The word ends up in exactly this list. When it had another note on each list, one goes along and the others are kept under Notes. */
export async function moveToList({ store, word, listId }: { store: Store; word: SavedWord; listId: string }): Promise<Undo> {
  const [first] = word.items;
  const before = word.items;
  const source = first ?? word.favorite;
  if (source === null || source === undefined) throw new Error(`Saved word ${word.lemma} has no row to move`);
  const there = word.items.find((item) => item.listId === listId);
  const added = there === undefined ? crypto.randomUUID() : null;
  const note = (there ?? first)?.note ?? '';
  if (added !== null) {
    const row: ListItemRow = {
      id: added,
      listId,
      headwordId: source.headwordId,
      senseId: source.senseId,
      lemma: word.lemma,
      translationSnapshot: source.translationSnapshot,
      note,
      from: word.from,
      to: word.to,
      addedAt: word.at,
    };
    if (source.local !== undefined) row.local = source.local;
    await store.rows.listItems.put(row);
  }
  const leaving = before.filter((item) => item.listId !== listId);
  await keepPlace({ store, word, favorite: word.favorite, items: word.items.filter((item) => item.listId === listId) });
  // With `over` null the store keeps the text that goes.
  for (const item of leaving) await store.rows.listItems.remove(item.id, { over: item.note === note ? item : null });
  return async () => {
    if (added !== null) await store.rows.listItems.remove(added);
    await putBack({ store, items: leaving });
  };
}

export async function removeFromList({ store, word, listId }: { store: Store; word: SavedWord; listId: string }): Promise<Undo> {
  const leaving = word.items.filter((item) => item.listId === listId);
  await keepPlace({ store, word, favorite: word.favorite, items: word.items.filter((item) => item.listId !== listId) });
  for (const item of leaving) await store.rows.listItems.remove(item.id, { over: item });
  return () => putBack({ store, items: leaving });
}

/** An empty note on a word goes away. In the row of a list the text is only emptied. A note that is as it was changes nothing. */
export async function writeNote({ store, place, note }: { store: Store; place: NotePlace; note: string }): Promise<void> {
  const text = note.trim();
  if (text === place.text) return;
  if (place.item !== null) {
    // Only the note is of the reader. The rest of the row can have changed while the field was open.
    const row = (await store.rows.listItems.get(place.item.id)) ?? place.item;
    await store.rows.listItems.put({ ...stripStamp(row), addedAt: savedAt(row), note: text }, { over: place.item });
    return;
  }
  const { noteId: id, noteRow: over } = place;
  if (text === '') return store.rows.notes.remove(id, { over });
  await store.rows.notes.put({ id, headwordId: null, text }, { over });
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
    await putBack({ store, items });
  };
}

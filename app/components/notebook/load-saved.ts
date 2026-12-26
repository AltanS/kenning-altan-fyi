/** Everything /saved reads, in one query, so that a change of any of it draws the page again. */
import type { ListRow, Store } from '#app/lib/store/ports';
import { buildSavedWords, type SavedWord } from './saved-model';

export interface SavedPage {
  lists: ListRow[];
  words: SavedWord[];
}

export async function loadSavedPage({ store }: { store: Store }): Promise<SavedPage> {
  const [favorites, listItems, lists, notes] = await Promise.all([
    store.rows.favorites.list(),
    store.rows.listItems.list(),
    store.rows.lists.list(),
    store.rows.notes.list(),
  ]);
  return { lists: lists.toSorted((a, b) => a.name.localeCompare(b.name)), words: buildSavedWords({ favorites, listItems, notes }) };
}

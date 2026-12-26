/** Everything /saved reads, in one query, so that a change of any of it draws the page again. */
import type { ListRow, Store } from '#app/lib/store/ports';
import { buildSavedWords, cardKeysOf, practiceStatus, type PracticeStatus, type SavedWord } from './saved-model';

export interface SavedPage {
  lists: ListRow[];
  entries: { word: SavedWord; status: PracticeStatus }[];
}

export async function loadSavedPage({ store, today }: { store: Store; today: number }): Promise<SavedPage> {
  const [favorites, listItems, lists, items] = await Promise.all([
    store.rows.favorites.list(),
    store.rows.listItems.list(),
    store.rows.lists.list(),
    store.rows.items.list(),
  ]);
  const words = buildSavedWords({ favorites, listItems });
  const keys = [...new Set(words.flatMap((word) => cardKeysOf(word, items)))];
  const found = await store.cards.getMany(keys);
  const cards = new Map(found.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
  return {
    lists: lists.toSorted((a, b) => a.name.localeCompare(b.name)),
    entries: words.map((word) => ({ word, status: practiceStatus({ word, items, cards, today }) })),
  };
}

/** What /saved shows, computed from the store's rows. No store access, no writes. */
import type { Lang } from '#app/lib/lang';
import { learnerItemId, type ListItemRow, type FavoriteRow, type Stored } from '#app/lib/store/ports';

export interface SavedWord {
  key: string;
  lemma: string;
  /** null on rows copied from the old app whose language is not known yet. */
  from: Lang | null;
  to: Lang | null;
  meaning: string;
  favorite: Stored<FavoriteRow> | null;
  items: Stored<ListItemRow>[];
  /** When it was first saved, for "newest first". */
  at: number;
}

/** Rows copied from the old app have no `addedAt`: there the last write stands in. */
export function savedAt(row: { addedAt?: number; updatedAt: number }): number {
  return row.addedAt ?? row.updatedAt;
}

export type ListFilter = { kind: 'all' } | { kind: 'starred' } | { kind: 'list'; listId: string };
export type SortOrder = 'newest' | 'az';

function wordIdentity(row: { lemma: string; from: Lang | null; to: Lang | null }): string {
  return [row.from ?? '?', row.to ?? '?', row.lemma].join('\u0000');
}

/** An imported dictionary's text is kept in `local` and the plain field is empty. */
function meaningOf(row: { translationSnapshot: string; local?: { translationSnapshot?: string } }): string {
  return row.translationSnapshot || (row.local?.translationSnapshot ?? '');
}

/** One entry per word and direction of translation, whether it is starred, listed or both. */
export function buildSavedWords({
  favorites,
  listItems,
}: {
  favorites: readonly Stored<FavoriteRow>[];
  listItems: readonly Stored<ListItemRow>[];
}): SavedWord[] {
  const words = new Map<string, SavedWord>();
  for (const favorite of favorites) {
    const key = wordIdentity(favorite);
    words.set(key, {
      key,
      lemma: favorite.lemma,
      from: favorite.from,
      to: favorite.to,
      meaning: meaningOf(favorite),
      favorite,
      items: [],
      at: savedAt(favorite),
    });
  }
  for (const item of listItems) {
    const key = wordIdentity(item);
    const word = words.get(key) ?? {
      key,
      lemma: item.lemma,
      from: item.from,
      to: item.to,
      meaning: meaningOf(item),
      favorite: null,
      items: [],
      at: savedAt(item),
    };
    words.set(key, { ...word, meaning: word.meaning || meaningOf(item), items: [...word.items, item], at: Math.min(word.at, savedAt(item)) });
  }
  return [...words.values()];
}

/** Case folding per language, so that Turkish "I" finds "ı". */
function fold(text: string, lang: Lang | null): string {
  return text.normalize('NFC').toLocaleLowerCase(lang ?? undefined);
}

/** The rows that carry the word's note: the item of the list looked at, else every item. */
function noteRows(word: SavedWord, listId: string | null): Stored<ListItemRow>[] {
  return listId === null ? word.items : word.items.filter((item) => item.listId === listId);
}

/** The notes to read, each text once. */
export function notesOf(word: SavedWord, listId: string | null): string[] {
  return [...new Set(noteRows(word, listId).map((item) => item.note).filter((note) => note !== ''))];
}

/** The one item an edit writes to: the one whose note reads first, so no other note is overwritten. null for a word on no list. */
export function noteItem(word: SavedWord, listId: string | null): Stored<ListItemRow> | null {
  const rows = noteRows(word, listId);
  return rows.find((item) => item.note !== '') ?? rows[0] ?? null;
}

export function matchesQuery(word: SavedWord, query: string): boolean {
  const needle = query.trim();
  if (needle === '') return true;
  return fold(word.lemma, word.from).includes(fold(needle, word.from)) || fold(word.meaning, word.to).includes(fold(needle, word.to));
}

function inFilter(word: SavedWord, filter: ListFilter): boolean {
  if (filter.kind === 'starred') return word.favorite !== null;
  if (filter.kind === 'list') return word.items.some((item) => item.listId === filter.listId);
  return true;
}

export function selectWords({
  words,
  filter,
  query,
  order,
}: {
  words: readonly SavedWord[];
  filter: ListFilter;
  query: string;
  order: SortOrder;
}): SavedWord[] {
  const shown = words.filter((word) => inFilter(word, filter) && matchesQuery(word, query));
  if (order === 'az') return shown.toSorted((a, b) => a.lemma.localeCompare(b.lemma, a.from ?? undefined) || a.key.localeCompare(b.key));
  return shown.toSorted((a, b) => b.at - a.at || a.key.localeCompare(b.key));
}

/** The word as it stands in practice, null for one that never went in. */
export function practisedAs(word: SavedWord): string | null {
  return word.from === null || word.to === null ? null : learnerItemId({ lang: word.from, lemma: word.lemma, glossLang: word.to });
}

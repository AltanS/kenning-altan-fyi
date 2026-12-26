/** What /saved shows, computed from the store's rows. No store access, no writes. */
import type { Lang } from '#app/lib/lang';
import type { LearnerItem, ListItemRow, FavoriteRow, Stored } from '#app/lib/store/ports';
import { conceptKey, wordKey, type Card, type Direction } from '#app/lib/tutor/types';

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

export type PracticeStatus =
  | { kind: 'none' }
  | { kind: 'waiting' }
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'days'; days: number };

const DIRECTIONS = ['r', 'p'] as const satisfies readonly Direction[];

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

function itemsOf(word: SavedWord, items: readonly LearnerItem[]): LearnerItem[] {
  return items.filter((item) => item.lemma === word.lemma && item.lang === word.from && item.glossLang === word.to);
}

/** The card keys a saved word can have. A word with a concept is keyed by the concept. */
export function cardKeysOf(word: SavedWord, items: readonly LearnerItem[]): string[] {
  return itemsOf(word, items).flatMap((item) =>
    DIRECTIONS.map((direction) =>
      item.conceptId === null
        ? wordKey({ lang: item.lang, lemma: item.lemma, glossLang: item.glossLang, direction })
        : conceptKey({ conceptId: item.conceptId, lang: item.lang, direction }),
    ),
  );
}

/** When the word comes back: the earlier of its two cards. A word without a card is waiting for its first turn. */
export function practiceStatus({
  word,
  items,
  cards,
  today,
}: {
  word: SavedWord;
  items: readonly LearnerItem[];
  cards: ReadonlyMap<string, Card>;
  today: number;
}): PracticeStatus {
  if (itemsOf(word, items).length === 0) return { kind: 'none' };
  const own = cardKeysOf(word, items).flatMap((key) => cards.get(key) ?? []);
  if (own.length === 0) return { kind: 'waiting' };
  const active = own.filter((card) => card.status === 'active');
  // A card that is known or hidden has no next day.
  if (active.length === 0) return { kind: 'none' };
  const days = Math.min(...active.map((card) => card.dueDay)) - today;
  if (days <= 0) return { kind: 'today' };
  if (days === 1) return { kind: 'tomorrow' };
  return { kind: 'days', days };
}

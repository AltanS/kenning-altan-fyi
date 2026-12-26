/** What /saved shows, computed from the store's rows. No store access, no writes. */
import type { Lang } from '#app/lib/lang';
import { favoriteId, learnerItemId, type FavoriteRow, type ListItemRow, type NoteRow, type Stored } from '#app/lib/store/ports';

export interface SavedWord {
  key: string;
  lemma: string;
  /** null on rows copied from the old app whose language is not known yet. */
  from: Lang | null;
  to: Lang | null;
  meaning: string;
  favorite: Stored<FavoriteRow> | null;
  items: Stored<ListItemRow>[];
  /** The note on the word itself, for a word that is on no list. */
  note: string;
  /** The row that holds it. null when there is none. */
  noteRow: Stored<NoteRow> | null;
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

type WordOfRow = Pick<SavedWord, 'lemma' | 'from' | 'to'>;

const WORD_NOTE = 'n:';

/** The server takes no longer id. */
const ID_CHARS = 200;

/**
 * One note per word and direction, so writing it again changes the same row on every device. It belongs to the
 * word and not to its star: it stays when the word moves to a list, and it is there again after a new star.
 */
export function wordNoteId({ lemma, from, to }: WordOfRow): string | null {
  if (from === null || to === null) return null;
  const id = `${WORD_NOTE}${favoriteId({ lemma, from, to })}`;
  return id.length > ID_CHARS ? null : id;
}

/** The word of such a note, read from its id: the row of the word can be gone. null for every other note. */
export function wordOfNoteId(id: string): string | null {
  return /^n:f:[a-z]{2}:[a-z]{2}:(?<lemma>.+)$/su.exec(id)?.groups?.lemma ?? null;
}

/** One entry per word and direction of translation, whether it is starred, listed or both. */
export function buildSavedWords({
  favorites,
  listItems,
  notes = [],
}: {
  favorites: readonly Stored<FavoriteRow>[];
  listItems: readonly Stored<ListItemRow>[];
  notes?: readonly Stored<NoteRow>[];
}): SavedWord[] {
  const words = new Map<string, SavedWord>();
  const byId = new Map(notes.map((note) => [note.id, note]));
  const noteOn = (row: WordOfRow): Pick<SavedWord, 'note' | 'noteRow'> => {
    const noteRow = byId.get(wordNoteId(row) ?? '') ?? null;
    return { note: noteRow?.text ?? '', noteRow };
  };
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
      ...noteOn(favorite),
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
      ...noteOn(item),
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
  const texts = [...noteRows(word, listId).map((item) => item.note), word.note];
  return [...new Set(texts.filter((note) => note !== ''))];
}

/**
 * Where a note is written: into the row of a list, or as a note on the word itself. With what stood there when
 * the reader opened the field, because a sync or another tab can change it before they save.
 */
export type NotePlace = { text: string } & ({ item: Stored<ListItemRow> } | { item: null; noteId: string; noteRow: Stored<NoteRow> | null });

/**
 * The one place an edit writes to: the note that reads first, so no other note is overwritten. A word on no list
 * has a note of its own. null when nothing can name that one: the language of an old row is not known yet, or the
 * word is as long as a paragraph.
 */
export function notePlace(word: SavedWord, listId: string | null): NotePlace | null {
  const rows = noteRows(word, listId);
  const noteId = wordNoteId(word);
  const written = rows.find((item) => item.note !== '');
  if (written !== undefined) return { item: written, text: written.note };
  const [first] = rows;
  if (first !== undefined && word.note === '') return { item: first, text: '' };
  return noteId === null ? null : { item: null, noteId, noteRow: word.noteRow, text: word.note };
}

export function matchesQuery(word: SavedWord, query: string): boolean {
  const needle = query.trim();
  if (needle === '') return true;
  const holds = (text: string, lang: Lang | null): boolean => fold(text, lang).includes(fold(needle, lang));
  if (holds(word.lemma, word.from) || holds(word.meaning, word.to)) return true;
  return notesOf(word, null).some((note) => holds(note, word.from) || holds(note, word.to));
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

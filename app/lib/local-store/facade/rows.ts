/** Lists, list items, notes and flashcard tallies, as the old screens call them. */
import { appDevice } from '#app/lib/store/app-device';
import type { ListItemRow, NoteRow, Store, Stored } from '#app/lib/store/ports';
import type { Tallies } from '#app/lib/store/tallies';
import type { LocalList, LocalListItem, LocalNote, LocalReviewState, SyncStamp } from '../schema';

export interface StoreOption {
  store?: Store;
}

export interface TalliesOption {
  tallies?: Tallies;
}

type Unstamped<T> = Omit<T, keyof SyncStamp>;
export type LocalListInput = Unstamped<LocalList>;
export type LocalListItemInput = Unstamped<LocalListItem>;
export type LocalNoteInput = Unstamped<LocalNote>;
export type LocalReviewStateInput = Unstamped<LocalReviewState>;

export async function putLocalList(list: LocalListInput, { store = appDevice.store }: StoreOption = {}): Promise<LocalList> {
  return store.rows.lists.put(list);
}

export async function listLocalLists({ store = appDevice.store }: StoreOption = {}): Promise<LocalList[]> {
  return store.rows.lists.list();
}

export async function getLocalList(id: string, { store = appDevice.store }: StoreOption = {}): Promise<LocalList | null> {
  return store.rows.lists.get(id);
}

/** Its items go with it, in the same transaction. */
export async function deleteLocalList(id: string, { store = appDevice.store }: StoreOption = {}): Promise<void> {
  await store.rows.lists.remove(id);
}

export async function putLocalListItem(
  item: LocalListItemInput,
  { store = appDevice.store }: StoreOption = {},
): Promise<LocalListItem> {
  // The old screens do not say which languages the word is in. The sync client asks the server.
  const known = await store.rows.listItems.get(item.id);
  const saved = await store.rows.listItems.put({ from: null, to: null, ...known, ...item });
  return { ...saved, headwordId: item.headwordId };
}

export async function listLocalListItems({ store = appDevice.store }: StoreOption = {}): Promise<LocalListItem[]> {
  return (await store.rows.listItems.list()).filter((item) => hasHeadword(item));
}

export async function deleteLocalListItem(id: string, { store = appDevice.store }: StoreOption = {}): Promise<void> {
  await store.rows.listItems.remove(id);
}

export async function putLocalNote(note: LocalNoteInput, { store = appDevice.store }: StoreOption = {}): Promise<LocalNote> {
  const known = await store.rows.notes.get(note.id);
  const saved = await store.rows.notes.put({ ...known, ...note });
  return { ...saved, headwordId: note.headwordId };
}

export async function listLocalNotes({ store = appDevice.store }: StoreOption = {}): Promise<LocalNote[]> {
  return (await store.rows.notes.list()).filter((note) => hasHeadword(note));
}

export async function putLocalReviewState(
  reviewState: LocalReviewStateInput,
  { tallies = appDevice.tallies }: TalliesOption = {},
): Promise<LocalReviewState> {
  return tallies.put(reviewState);
}

export async function listLocalReviewState({ tallies = appDevice.tallies }: TalliesOption = {}): Promise<LocalReviewState[]> {
  return tallies.list();
}

export async function getLocalReviewState(
  id: string,
  { tallies = appDevice.tallies }: TalliesOption = {},
): Promise<LocalReviewState | null> {
  return tallies.get(id);
}

function hasHeadword<T extends Stored<ListItemRow> | Stored<NoteRow>>(row: T): row is T & { headwordId: string } {
  return row.headwordId !== null;
}

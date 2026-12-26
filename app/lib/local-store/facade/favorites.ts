/** The star of the old screens. */
import { isLang } from '#app/lib/lang';
import { appDevice } from '#app/lib/store/app-device';
import type { LocalFavorite, SyncStamp } from '../schema';
import type { StoreOption } from './rows';

export type LocalFavoriteInput = Omit<LocalFavorite, keyof SyncStamp | 'id'>;

interface FavoriteKey {
  headwordId: string;
  senseId: string | null;
  to: string;
}

/** The id that the old build gave a star, so that a star from back then is found again. */
export function favoriteId({ headwordId, senseId, to }: FavoriteKey): string {
  return `${headwordId}::${senseId ?? ''}::${to}`;
}

export async function putFavorite(
  { from, to, ...input }: LocalFavoriteInput,
  { store = appDevice.store }: StoreOption = {},
): Promise<LocalFavorite> {
  if (!isLang(from) || !isLang(to)) throw new Error(`A star needs two served languages, not "${from}" and "${to}".`);
  const id = favoriteId({ ...input, to });
  const known = await store.rows.favorites.get(id);
  const saved = await store.rows.favorites.put({ ...known, ...input, id, from, to });
  return { ...saved, headwordId: input.headwordId };
}

export async function removeFavorite(id: string, { store = appDevice.store }: StoreOption = {}): Promise<void> {
  await store.rows.favorites.remove(id);
}

export async function listFavorites({ store = appDevice.store }: StoreOption = {}): Promise<LocalFavorite[]> {
  const favorites = await store.rows.favorites.list();
  return favorites.flatMap(({ headwordId, ...rest }) => (headwordId === null ? [] : [{ ...rest, headwordId }]));
}

export async function isFavorite(key: FavoriteKey, { store = appDevice.store }: StoreOption = {}): Promise<boolean> {
  return (await store.rows.favorites.get(favoriteId(key))) !== null;
}

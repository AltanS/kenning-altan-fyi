/**
 * The old function names, on the new store (app/lib/store).
 *
 * The screens of the old app still import from here. New code reads the store through `useStore`. When the
 * last of these screens is gone, this file and `facade/` go too. The old barrel is `tinybase.ts`.
 *
 * An old screen knows a word only by its headword id on the server. Rows that were saved from an answer of
 * this device have none, so the old screens do not list them.
 */
export type { LocalFavorite, LocalHistoryEntry, LocalList, LocalListItem, LocalNote, LocalReviewState } from './schema';
export { HISTORY_CAP } from './schema';
export {
  deleteLocalList,
  deleteLocalListItem,
  getLocalList,
  getLocalReviewState,
  listLocalListItems,
  listLocalLists,
  listLocalNotes,
  listLocalReviewState,
  putLocalList,
  putLocalListItem,
  putLocalNote,
  putLocalReviewState,
} from './facade/rows';
export { favoriteId, isFavorite, listFavorites, putFavorite, removeFavorite } from './facade/favorites';
export { clearHistory, listHistory } from './facade/history';
export { getLanguagePair, getNudgeShownOn, markNudgeShown, persistLanguagePair, setLanguagePair } from './facade/preferences';
export { localDateKey, shouldShowNudge } from './nudge-day';
export { shouldFallbackOffline } from './offline-fallback';
export { wipeDeviceStore } from '#app/lib/store/app-device';
/** A store of its own, for a test. */
export { createMemoryStore as createPrimaryStore } from '#app/lib/store/memory';

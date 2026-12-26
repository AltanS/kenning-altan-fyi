/**
 * The one store of the app, and the only place where it is put together: the
 * database, the scheduler, and what happens when another tab takes it away.
 *
 * `_app.tsx` hands it to the screens. A screen calls `useStore()` and never
 * imports this file.
 *
 * The build renders the layout on a server, and that is fine: nothing touches
 * IndexedDB before the first read.
 */
import { createStore } from '#app/lib/store/dexie-store';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { showReloadNotice } from './reload-notice';

export const appStore = createStore({
  fold: foldCard,
  // The imported dictionary. "Erase everything" has to mean it, and the store may not know that name itself.
  alsoErase: ['kenning-device-dictionary'],
  onClosed: showReloadNotice,
});

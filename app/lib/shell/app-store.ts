/**
 * The one store of the app, as the shell uses it.
 *
 * `_app.tsx` hands it to the screens. A screen calls `useStore()` and never
 * imports this file. The store is put together in `lib/store/app-device.ts`; what
 * the shell adds is the notice for a tab that lost the database to another tab.
 */
import { whenStoreCloses } from '#app/lib/store/app-device';
import { showReloadNotice } from './reload-notice';

whenStoreCloses(showReloadNotice);

export { appStore } from '#app/lib/store/app-store';

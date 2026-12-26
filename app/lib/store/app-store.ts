/** The store that the whole app shares. `_app.tsx` hands it to `StoreProvider`. */
import { eraseDevice } from '#app/lib/sync/client/erase-device';
import { appDevice } from './app-device';
import type { Store } from './ports';

export const appStore: Store = {
  ...appDevice.store,
  // The databases are half of an Erase. The other half is what lies beside them in this browser.
  device: { ...appDevice.store.device, erase: () => eraseDevice() },
};

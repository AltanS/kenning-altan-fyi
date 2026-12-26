/** A device with its own database, and one sync cycle of it against a server. */
import 'fake-indexeddb/auto';

import type { Store } from '#app/lib/store/ports';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { runCycle, type PushScope } from '#app/lib/sync/client/cycle';
import { createSyncHttp } from '#app/lib/sync/client/http';
import { countingFold, NOW } from '../store/fixtures';

export const ME = 4;

export interface Phone extends DeviceStore {
  name: string;
  store: Store;
  sync: (options?: { scope?: PushScope }) => Promise<void>;
  /** What stands between this device and the server from now on. */
  setFetch: (fetch: typeof globalThis.fetch) => void;
}

let phones = 0;

/** A device that nobody signed in on yet. */
export function newDevice(): DeviceStore & { name: string } {
  phones += 1;
  const name = `phone-${phones}`;
  return { ...createDeviceStore({ fold: countingFold, now: () => NOW, name }), name };
}

export async function newPhone(server: { fetch: typeof globalThis.fetch }, userId = ME): Promise<Phone> {
  const device = newDevice();
  await device.store.device.adopt(userId);
  let { fetch } = server;
  const http = createSyncHttp({ userId, signal: new AbortController().signal, fetch: (input, init) => fetch(input, init) });
  const sync: Phone['sync'] = ({ scope = 'all' } = {}) =>
    runCycle({ userId, replica: device.replicaOf(userId), kv: device.store.kv, http, scope });
  return {
    ...device,
    sync,
    setFetch: (next) => {
      fetch = next;
    },
  };
}

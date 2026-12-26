/** A device with its own database and its own clock, and one sync cycle of it against a server. */
import 'fake-indexeddb/auto';

import type { Store } from '#app/lib/store/ports';
import { createDeviceClock, type DeviceClock } from '#app/lib/store/clock';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { runCycle, type PushScope } from '#app/lib/sync/client/cycle';
import { createSyncHttp } from '#app/lib/sync/client/http';
import type { FoldCard } from '#app/lib/tutor/types';
import { countingFold, NOW } from '../store/fixtures';

export const ME = 4;

export interface NewDevice {
  /** What the clock of the device shows. Set `time.now` to let time pass. */
  time?: { now: number };
  fold?: FoldCard;
  name?: string;
}

export interface TestDevice extends DeviceStore {
  name: string;
  time: { now: number };
  clock: DeviceClock;
}

export interface Phone extends TestDevice {
  store: Store;
  sync: (options?: { scope?: PushScope }) => Promise<void>;
  /** What stands between this device and the server from now on. */
  setFetch: (fetch: typeof globalThis.fetch) => void;
}

let phones = 0;

/** A device that nobody signed in on yet, and that has seen no server. */
export function newDevice({ time = { now: NOW }, fold = countingFold, name }: NewDevice = {}): TestDevice {
  phones += 1;
  const own = name ?? `phone-${phones}`;
  const kept = new Map<string, string>();
  const storage = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value) };
  const clock = createDeviceClock({ storage: () => storage, deviceNow: () => time.now });
  return { ...createDeviceStore({ fold, clock, name: own }), name: own, time, clock };
}

export async function newPhone(server: { fetch: typeof globalThis.fetch }, userId = ME, options: NewDevice = {}): Promise<Phone> {
  const device = newDevice(options);
  await device.store.device.adopt(userId);
  let { fetch } = server;
  const http = createSyncHttp({ userId, signal: new AbortController().signal, clock: device.clock, fetch: (input, init) => fetch(input, init) });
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

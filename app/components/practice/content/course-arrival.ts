/**
 * The course of the learned language comes to this device by itself.
 *
 * NOBODY IS ASKED FOR A FILE SMALLER THAN A PHOTO. The first plan needs the course, so a screen waits a little for
 * it. A reader whose browser saves data is asked first, and without a network nothing starts.
 */
import { reportError } from '#app/lib/report-error';
import type { CourseOffer } from './course-offer';

/** What the browser says about the connection, and the clock. */
export interface Device {
  isOnline: () => boolean;
  /** The reader told the browser to save data. */
  isSavingData: () => boolean;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

export type Held = 'saving' | 'offline' | 'failed';

export type Arrival = { state: 'here' } | { state: 'held'; why: Held } | { state: 'arriving'; settled: Promise<void> };

/** A screen without the course is worse than a short wait, and a wait without an end is worse than that screen. */
const PATIENCE_MS = 8000;
/** After a download that failed. Every screen asks for the course, and the server must not hear each of them. */
const ASK_AGAIN_MS = 60_000;

export interface Arrivals {
  /** Gets a pack when that may be done without asking, and says how it went. */
  bring: (id: string) => Promise<Arrival>;
  /** The same for a pack that no screen waits for. */
  bringQuietly: (id: string) => Promise<void>;
}

export function createArrivals({ offer, device }: { offer: CourseOffer; device: Device }): Arrivals {
  const running = new Map<string, Promise<boolean>>();
  const failedAt = new Map<string, number>();

  const fetchPack = async (id: string): Promise<boolean> => {
    try {
      await offer.get(id, () => undefined);
      failedAt.delete(id);
      return true;
    } catch (cause) {
      failedAt.set(id, device.now());
      reportError(cause, { operation: 'bring-pack', pack: id });
      return false;
    }
  };

  const heldBack = (id: string): Held | null => {
    if (!device.isOnline()) return 'offline';
    if (device.isSavingData()) return 'saving';
    const last = failedAt.get(id);
    return last !== undefined && device.now() - last < ASK_AGAIN_MS ? 'failed' : null;
  };

  const start = (id: string): Promise<boolean> => {
    const known = running.get(id);
    if (known !== undefined) return known;
    const run = fetchPack(id).finally(() => running.delete(id));
    running.set(id, run);
    return run;
  };

  return {
    bring: async (id) => {
      const why = heldBack(id);
      if (why !== null) return { state: 'held', why };
      const run = start(id);
      const end = await Promise.race([run, device.wait(PATIENCE_MS).then(() => null)]);
      if (end === null) return { state: 'arriving', settled: run.then(() => undefined) };
      return end ? { state: 'here' } : { state: 'held', why: 'failed' };
    },
    bringQuietly: async (id) => {
      if (heldBack(id) !== null) return;
      // Whoever has no network and no kept list gets the pack another day.
      const bytes = await offer.bytesToGet(id).catch(() => null);
      if (bytes !== null && bytes > 0) await start(id);
    },
  };
}

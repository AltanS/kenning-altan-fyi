/**
 * One Web Lock covers a sync cycle and Erase, so one tab syncs, and no page of the server lands in a store
 * that is being deleted. A browser without Web Locks gets a queue in this tab. That is enough for the data,
 * because every row has a stamp. Two tabs then only send some rows twice.
 */
import { SYNC_LOCK } from '#app/lib/sync/wire';

let queue: Promise<void> = Promise.resolve();

export async function withSyncLock<T>(work: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks !== undefined) return navigator.locks.request(SYNC_LOCK, work);
  const mine = queue.then(work);
  // The next one waits for the end of this one, however it ends.
  queue = mine.then(
    () => undefined,
    () => undefined,
  );
  return mine;
}

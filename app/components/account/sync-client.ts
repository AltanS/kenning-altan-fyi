/** Sync now, for a screen that asks for it. The triggers that run by themselves are in app/lib/sync/scheduler.ts. */
import { syncOnce } from '#app/lib/sync/client/sync-once';

/** False when nobody is signed in on this page or sync is paused. Throws `SyncFailed`. */
export function syncNow(): Promise<boolean> {
  return syncOnce();
}

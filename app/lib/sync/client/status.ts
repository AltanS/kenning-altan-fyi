/** What the sync client is doing, for a screen that wants to say so. */
import type { SyncFailure } from '#app/lib/sync/wire';

export interface SyncStatus {
  isRunning: boolean;
  /** Why the last cycle did not finish. null after one that did. */
  failure: SyncFailure | null;
  lastSyncedAt: number | null;
}

let status: SyncStatus = { isRunning: false, failure: null, lastSyncedAt: null };
const listeners = new Set<() => void>();

/** The same object until something changes, as `useSyncExternalStore` wants it. */
export function getSyncStatus(): SyncStatus {
  return status;
}

export function subscribeSyncStatus(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

export function setSyncStatus(change: Partial<SyncStatus>): void {
  status = { ...status, ...change };
  for (const listener of listeners) listener();
}

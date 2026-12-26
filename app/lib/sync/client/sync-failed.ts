/** A sync request that did not do its work, and what that means for the next one. The table is in wire.ts. */
import type { SyncFailure } from '#app/lib/sync/wire';

export class SyncFailed extends Error {
  readonly failure: SyncFailure;
  /** What `Retry-After` said. */
  readonly waitMs: number | null;

  constructor({ failure, message, waitMs = null, cause }: SyncFailedInput) {
    super(message, { cause });
    this.name = 'SyncFailed';
    this.failure = failure;
    this.waitMs = waitMs;
  }
}

export interface SyncFailedInput {
  failure: SyncFailure;
  message: string;
  waitMs?: number | null;
  cause?: unknown;
}

export function isSyncFailed(cause: unknown): cause is SyncFailed {
  return cause instanceof SyncFailed;
}

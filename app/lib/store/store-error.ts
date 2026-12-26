/** Why the store refused. A screen may branch on `kind`. The message is for the log, never for the reader. */
export type StoreErrorKind =
  /** `where` on a field that has no index in STORE_TABLES_V1. A bug in the caller. */
  | 'not-indexed'
  /** The review log is insert-only and already holds an event with this id. */
  | 'duplicate-event'
  /** The rows on this device belong to another account. */
  | 'other-owner'
  /** Another open tab still holds a database that Erase has to delete. */
  | 'erase-blocked'
  /** The store was erased. The page has to load again. */
  | 'closed';

export class StoreError extends Error {
  readonly kind: StoreErrorKind;

  constructor({ kind, message }: { kind: StoreErrorKind; message: string }) {
    super(message);
    this.name = 'StoreError';
    this.kind = kind;
  }
}

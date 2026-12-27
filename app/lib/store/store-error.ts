/** Why the store refused. A screen may branch on `kind`. The message is for the log, never for the reader. */
export type StoreErrorKind =
  /** `where` on a field that has no index in STORE_TABLES_V1. A bug in the caller. */
  | 'not-indexed'
  /** The review log is insert-only and already holds an event with this id. */
  | 'duplicate-event'
  /** The rows on this device belong to another account. */
  | 'other-owner'
  /** The row says that it is an own course, and `ownCourseSchema` does not agree. */
  | 'course-invalid'
  /** A course over OWN_COURSE_BYTES. It would not reach the other devices of the reader. */
  | 'course-too-large'
  /** The course is here in this version or in a newer one. */
  | 'course-not-newer'
  /** There is no such course to replace. */
  | 'course-missing'
  /** A newer version of the app wrote the course that is here. It stays, and this build cannot read it. */
  | 'course-newer-app'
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

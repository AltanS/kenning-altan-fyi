/**
 * The two values of the course maker in `kv`. They are NOT among `KvValues`, and must never be: everything that
 * reads or copies what a reader has knows only those. maker-store.ts writes them, left-over.ts deletes them, and
 * tests/unit/store/maker-secrets.test.ts looks for them in everything that leaves this device or this reader.
 */
export const MAKER_KEYS = {
  /** The key to the reader's account at the model provider. */
  key: 'openrouterKey',
  /** The course that is being made. It holds the wish, which can be private. */
  run: 'ownCourseRun',
} as const;

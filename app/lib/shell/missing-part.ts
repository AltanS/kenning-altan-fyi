/**
 * Says that a file of this page's own build did not arrive.
 *
 * ONE SIDE SAYS IT, ANOTHER SHOWS IT, and they do not know each other. The late
 * parts of the translate page say it here, and the update store shows its ribbon.
 * That store asks the server for its build, and the translate page must not reach
 * a module that opens a connection (`tests/unit/page/routes.test.ts`).
 */
let isMissing = false;
const listeners = new Set<() => void>();

export function noticeMissingPart(): void {
  isMissing = true;
  for (const listener of listeners) listener();
}

/** It stays true: the part is missing until the page loads again. */
export function isPartMissing(): boolean {
  return isMissing;
}

/** Returns the way to stop listening. */
export function onMissingPart(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

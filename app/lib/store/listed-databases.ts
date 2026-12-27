/**
 * Which databases this browser has, asked without opening one.
 *
 * Opening a database that is missing makes it, and taking that back is an upgrade. The browser runs one upgrade
 * at a time, for all pages together. With many pages open, each of them waited for all the others only to hear
 * that there is nothing.
 */

/** null when the browser cannot say it, as Firefox before version 126. */
export async function listDatabases(): Promise<ReadonlySet<string> | null> {
  const listed = await globalThis.indexedDB?.databases?.();
  return listed === undefined ? null : new Set(listed.flatMap(({ name }) => name ?? []));
}

/** False also when nobody can say it. Then only opening it tells. */
export async function isKnownMissing(name: string): Promise<boolean> {
  const listed = await listDatabases();
  return listed !== null && !listed.has(name);
}

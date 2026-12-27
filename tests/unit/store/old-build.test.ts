/**
 * The old tab of these tests writes what the real one wrote.
 *
 * The recording was made on 2026-12-26 with the code of the last old build: the same writes, in its own store,
 * saved by its own persister and exported by its own button. Only the ids it draws at random are different.
 */
import 'fake-indexeddb/auto';
import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { OLD_DATABASE } from '#app/lib/store/legacy-file';
import { NOW } from './fixtures';
import { exportOldFile, fillOldBuild, inOldTab, opened } from './old-build';

const RANDOM_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** The same text with "id 1", "id 2" in place of the random ids, in the order they appear. */
function withoutRandomIds(text: string): string {
  const seen: string[] = [];
  return text.replaceAll(RANDOM_ID, (id) => {
    if (!seen.includes(id)) seen.push(id);
    return `id ${seen.indexOf(id) + 1}`;
  });
}

const recorded = JSON.parse(readFileSync(new URL('../../fixtures/old-build/recorded.json', import.meta.url), 'utf8'));

it('the old tab of these tests leaves the database and the file that the real one left', async () => {
  await fillOldBuild();
  let backup = '';
  await inOldTab(({ store }) => {
    backup = exportOldFile({ store, now: () => NOW });
  });

  const database = await opened(indexedDB.open(OLD_DATABASE));
  const stores: typeof recorded.stores = {};
  for (const name of database.objectStoreNames) {
    const store = database.transaction(name).objectStore(name);
    stores[name] = { keyPath: store.keyPath, records: await opened(store.getAll()) };
  }
  const { version } = database;
  database.close();

  assert.equal(withoutRandomIds(JSON.stringify({ version, stores, backup: JSON.parse(backup) })), withoutRandomIds(JSON.stringify(recorded)));
});

/**
 * The page opens the database that the register names, and the words of the old build do not get into it.
 *
 * The register is read once per page, before the store exists. So it is written here before the import.
 */
import 'fake-indexeddb/auto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { putLocalList } from '#app/lib/local-store/tinybase';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { FakePage, installLocalStorage } from '../sync/browser';
import { inOldTab } from './old-build';

const BEN = 9;
const values = installLocalStorage();
values.set(STORAGE_KEYS.databases, JSON.stringify({ open: 'kenning-account-9', owners: { kenning: 4, 'kenning-account-9': BEN } }));
values.set('kenning-signed-in-hint', JSON.stringify({ userId: BEN }));
await inOldTab(async ({ store }) => {
  await putLocalList({ id: 'l1', name: 'Of Anna', languagePair: '' }, { store });
});
const page = new FakePage();
page.install();
let loads = 0;
Object.defineProperty(globalThis, 'location', { configurable: true, value: { reload: () => void (loads += 1) } });
const { appDevice, OPEN_DATABASE } = await import('#app/lib/store/app-device');
const { findLeftOver } = await import('#app/lib/store/account-databases');

/** What the browser says in this tab when another one has written to localStorage. */
function changedElsewhere(key: string | null): void {
  window.dispatchEvent(Object.assign(new Event('storage'), { key }));
}

describe('the store of the page', () => {
  it('is the one of the account, without the words of the old build', async () => {
    assert.equal(OPEN_DATABASE, 'kenning-account-9');
    assert.deepEqual(await appDevice.store.rows.lists.list(), []);
    const names = new Set((await indexedDB.databases()).map(({ name }) => name));
    assert.deepEqual([names.has('kenning-account-9'), names.has('kenning-left-over')], [true, true]);
    const [found] = await findLeftOver(OPEN_DATABASE);
    assert.deepEqual([found?.name, found?.isEmpty, found?.leftBy], ['kenning-left-over', false, []], 'Ben is asked about the list of Anna');
  });

  it('loads the page again when somebody else signs in in another tab, and for nothing else', () => {
    changedElsewhere(STORAGE_KEYS.databases);
    changedElsewhere('something-else');
    assert.equal(loads, 0);
    values.set(STORAGE_KEYS.databases, JSON.stringify({ open: 'kenning', owners: {} }));
    changedElsewhere('something-else');
    assert.equal(loads, 0);
    changedElsewhere(STORAGE_KEYS.databases);
    assert.equal(loads, 1);
  });
});

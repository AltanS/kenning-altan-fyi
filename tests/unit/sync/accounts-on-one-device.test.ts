/**
 * Two people on one device. Each account has a database of its own, so no word of one can reach the account
 * of the other, and nobody has to erase anything to make room. What happens to the words of an account that
 * was deleted is in left-over-words.test.ts.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readSignedInHint } from '#app/lib/auth/signed-in-hint';
import { putLocalNote } from '#app/lib/local-store/tinybase';
import { setErrorReporter } from '#app/lib/report-error';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { accountDatabase, readDatabases } from '#app/lib/store/databases';
import { STORE_NAME } from '#app/lib/store/ports';
import { openAccount } from '#app/lib/sync/client/open-account';
import { syncOnce } from '#app/lib/sync/client/sync-once';
import { setSyncSession } from '#app/lib/sync/sync-session';
import { list, NOW } from '../store/fixtures';
import { inOldTab } from '../store/old-build';
import type { FakeServer } from './fake-server';
import { names, newPage, newSharedDevice, type SharedDevice } from './shared-device';

const ANNA = 4;
const BEN = 9;

let server: FakeServer;
let values: Map<string, string>;
let visit: SharedDevice['visit'];
let signOut: SharedDevice['signOut'];
const reported: unknown[] = [];
setErrorReporter((cause) => void reported.push(cause));

beforeEach(async () => {
  ({ server, values, visit, signOut } = await newSharedDevice());
  reported.length = 0;
});

/** Anna has used this device, and has signed out with one change that never went out. */
async function annaWasHere(): Promise<void> {
  server.cookieUser = ANNA;
  const page = await visit();
  await page.store.rows.lists.put(list('a', 'Of Anna'));
  await signOut(page);
  assert.equal(server.cookieUser, null);
}

describe('the first account', () => {
  it('takes over what a guest wrote', async () => {
    await (await visit()).store.rows.lists.put(list('g', 'Of a guest'));
    server.cookieUser = ANNA;
    const page = await visit();
    assert.equal(readDatabases().open, STORE_NAME);
    assert.deepEqual(await names(page), ['Of a guest']);
    assert.deepEqual(server.live(ANNA), ['lists/g']);
  });

  it('keeps the device after a sign-out: its words are shown, and new ones are added to them', async () => {
    await annaWasHere();
    const page = await visit();
    assert.deepEqual(await names(page), ['Of Anna']);
    await page.store.rows.lists.put(list('b', 'Later'));
    server.cookieUser = ANNA;
    await visit();
    assert.deepEqual(server.live(ANNA), ['lists/a', 'lists/b']);
  });
});

describe('a second account', () => {
  it('starts with its own words, and neither sees nor sends those of the first', async () => {
    await annaWasHere();
    server.write(BEN, [{ c: 'lists', id: 'b', l: 1, d: 'laptop', u: NOW, del: false, p: { name: 'Of Ben', languagePair: '' } }]);
    server.cookieUser = BEN;
    const page = await visit();
    assert.deepEqual(await names(page), ['Of Ben']);
    assert.deepEqual(server.live(BEN), ['lists/b']);
    assert.deepEqual(server.live(ANNA), []);
    assert.deepEqual(readSignedInHint(), { userId: BEN }, 'and nothing holds its sync back');
    assert.deepEqual(await page.store.device.otherAccounts(), { count: 1, unsent: 1 });
  });

  it('leaves everything as it was for the first one, and finds its own again later', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    const benjamin = await visit();
    await benjamin.store.rows.lists.put(list('b', 'Of Ben'));
    await signOut(benjamin);

    server.cookieUser = ANNA;
    const anna = await visit();
    assert.deepEqual(await names(anna), ['Of Anna']);
    assert.deepEqual(server.live(ANNA), ['lists/a'], 'the change that waited has gone out');
    await signOut(anna);

    server.cookieUser = BEN;
    assert.deepEqual(await names(await visit()), ['Of Ben']);
    assert.deepEqual(server.live(BEN), ['lists/b']);
  });

  it('does not get the words of a first one whose first sync never came', async () => {
    const page = newPage();
    await page.device.store.rows.lists.put(list('a', 'Of Anna'));
    // The hint names her, the database does not yet.
    values.set('kenning-signed-in-hint', JSON.stringify({ userId: ANNA }));
    server.cookieUser = BEN;
    assert.deepEqual(await names(await visit()), []);
    assert.deepEqual(server.live(BEN), []);
    server.cookieUser = ANNA;
    assert.deepEqual(await names(await visit()), ['Of Anna']);
  });

  it('gets nothing from a tab of the old build that is still open', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    await visit();
    await inOldTab(async ({ store }) => {
      await putLocalNote({ id: 'n1', headwordId: 'hw', text: 'A private note of Anna' }, { store, now: () => NOW + 60_000 });
    });
    const page = await visit();
    assert.deepEqual(await page.store.rows.notes.list(), []);
    assert.deepEqual(server.live(BEN), []);
  });
});

describe('a register that got lost', () => {
  it('loses no database: each one still knows its owner', async () => {
    await annaWasHere();
    server.cookieUser = BEN;
    await (await visit()).store.rows.lists.put(list('b', 'Of Ben'));
    for (const text of [null, 'nonsense', '{"open":"translate-local","owners":{}}']) {
      values.delete(STORAGE_KEYS.databases);
      if (text !== null) values.set(STORAGE_KEYS.databases, text);
      assert.deepEqual(await names(await visit()), ['Of Ben']);
      assert.equal(readDatabases().open, accountDatabase(BEN));
    }
    values.clear();
    server.cookieUser = ANNA;
    assert.deepEqual(await names(await visit()), ['Of Anna']);
    assert.deepEqual([server.live(ANNA), server.live(BEN)], [['lists/a'], ['lists/b']]);
  });
});

describe('a browser that keeps no register', () => {
  it('leaves the page as it is, syncs nothing, and does not load again and again', async () => {
    await annaWasHere();
    const setItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (key, value) => {
      if (key === STORAGE_KEYS.databases) throw new DOMException('full', 'QuotaExceededError');
      setItem(key, value);
    };
    let loads = 0;
    const { device, name } = newPage();
    const outcome = await openAccount({ userId: BEN, device: device.store.device, open: name, loadAgain: () => void (loads += 1) });
    assert.deepEqual([outcome, loads], ['stuck', 0]);
    assert.equal(reported.length, 1);
    setSyncSession({ userId: BEN });
    assert.equal(await syncOnce({ device, fetch: server.fetch }), false);
    assert.deepEqual([server.live(ANNA), server.live(BEN)], [[], []]);
  });
});

/**
 * The words of an account that is signed out here and that nobody will ever sign in to again. No question comes
 * up about them, so Settings has to say that they are here, and has to be able to delete them.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { readDatabases } from '#app/lib/store/databases';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import { createClosedWords, type ClosedWords } from '#app/lib/sync/client/closed-words';
import { emptyForGood, keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { list } from '../store/fixtures';
import { names, newPage, newSharedDevice, openOn, type SharedDevice } from './shared-device';

const ANNA = 4;
const BEN = 9;

let device: SharedDevice;
beforeEach(async () => {
  device = await newSharedDevice();
});

async function signInAs(userId: number): Promise<DeviceStore> {
  device.server.cookieUser = userId;
  return device.visit();
}

/** What Settings shows on the page that is open now. */
function closedOnPage(): ClosedWords {
  return createClosedWords({ open: readDatabases().open, empty: (name) => emptyForGood(name, async () => undefined) });
}

async function annaWritesAndSignsOut(): Promise<void> {
  const anna = await signInAs(ANNA);
  await anna.store.rows.lists.put(list('a', 'Of Anna'));
  await device.signOut(anna);
}

describe('the words of an account that is signed out', () => {
  it('are announced to the next reader, and deleted when that one says so', async () => {
    await annaWritesAndSignsOut();
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    assert.equal(await closedOnPage().areHere(), true);
    await closedOnPage().remove();
    assert.equal(await closedOnPage().areHere(), false);
    assert.deepEqual(await names(ben), ['Of Ben']);
    await device.signOut(ben);
    assert.deepEqual(await names(await signInAs(ANNA)), [], 'what never reached her account is gone, as the question says');
  });

  it('come back from the account when they had reached it', async () => {
    const anna = await signInAs(ANNA);
    await anna.store.rows.lists.put(list('a', 'Of Anna'));
    await device.signOut(await device.visit());
    await device.signOut(await signInAs(BEN));
    await closedOnPage().remove();
    assert.deepEqual(await names(await signInAs(ANNA)), ['Of Anna']);
  });

  it('stay when their owner signs in in a second tab before they are deleted, and so do those of the reader who deletes', async () => {
    await annaWritesAndSignsOut();
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    const tabOfBen = closedOnPage();

    device.server.cookieUser = ANNA;
    // Both wait for the same lock, and the sign-in is first.
    const [signIn] = await Promise.all([openOn(newPage(), ANNA), tabOfBen.remove()]);
    assert.equal(signIn, 'moved');
    assert.deepEqual(await names(newPage().device), ['Of Anna'], 'what was never sent is still here');
    assert.deepEqual(await names(ben), ['Of Ben']);
    assert.equal(await tabOfBen.areHere(), false, 'nothing is closed for the tab of Ben');
    assert.equal(await closedOnPage().areHere(), true, 'and for the one of Anna the words of Ben are');
  });

  it('are counted when no server has them, over all accounts that are closed and not the open one', async () => {
    const anna = await signInAs(ANNA);
    await anna.store.rows.lists.put(list('sent', 'Sent'));
    await device.visit();
    assert.equal(await closedOnPage().unsentCount(), 0);
    await anna.store.rows.lists.put(list('unsent', 'Never sent'));
    await anna.store.rows.lists.remove('sent');
    await device.signOut(anna);
    const ben = await signInAs(BEN);
    await ben.store.rows.lists.put(list('b', 'Of Ben'));
    await device.signOut(ben);

    const carl = await signInAs(12);
    await carl.store.rows.lists.put(list('c', 'Of Carl'));
    assert.equal(await closedOnPage().unsentCount(), 3, 'a list and a deletion of Anna, and a list of Ben');
    await closedOnPage().remove();
    assert.equal(await closedOnPage().unsentCount(), 0);
  });

  it('are not spoken of on their own page, when there are none, or when they are left over', async () => {
    await annaWritesAndSignsOut();
    assert.equal(await closedOnPage().areHere(), false, 'the page still shows them');
    const ben = await signInAs(BEN);
    await keepDataWithoutAccount({ userId: ANNA, device: ben.store.device, open: readDatabases().open });
    assert.equal(await closedOnPage().areHere(), false, 'Ben is asked about those');
    await device.signOut(ben);
    await signInAs(12);
    assert.equal(await closedOnPage().areHere(), false, 'Ben has written nothing');
  });
});

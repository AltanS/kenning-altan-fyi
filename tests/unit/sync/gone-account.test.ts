/**
 * The account was deleted on another device, and this one says so.
 *
 * THE GUARANTEE. The reader is told once: from the moment this device lets go of the words until they close the
 * notice, also on the next page, and never again. A page on which nothing was let go of says nothing.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { replaceSignedInHint } from '#app/lib/auth/signed-in-hint';
import { STORAGE_KEYS } from '#app/lib/shell/contract';
import { emptyDatabaseOf } from '#app/lib/store/account-databases';
import { appDevice, OPEN_DATABASE } from '#app/lib/store/app-device';
import { eraseDevice } from '#app/lib/sync/client/erase-device';
import { forgetAccountGone, isAccountGoneUntold, subscribeAccountGone } from '#app/lib/sync/client/gone-account';
import { keepDataWithoutAccount } from '#app/lib/sync/client/keep-data-without-account';
import { leftOverWords } from '#app/lib/sync/client/left-over-words';
import { settleReader } from '#app/lib/sync/client/settle-reader';
import { list } from '../store/fixtures';
import { installLocalStorage } from './browser';
import { FakeServer } from './fake-server';

const ANNA = 4;
const BEN = 9;
/** `/api/me` names the deleted account for as long as its cookie is there, so with every page. */
const GONE = { isKnown: true, userId: null, goneUserId: ANNA };

const { store } = appDevice;

let values: Map<string, string>;
beforeEach(async () => {
  values = installLocalStorage();
  await emptyDatabaseOf(OPEN_DATABASE);
  await store.device.adopt(ANNA);
  await store.rows.lists.put(list('a'));
  replaceSignedInHint(ANNA);
});

describe('an account that was deleted on another device', () => {
  it('is said until the reader closes it, and not again with the next answer', async () => {
    assert.equal(isAccountGoneUntold(), false);
    await settleReader(GONE);
    assert.equal(isAccountGoneUntold(), true);
    await settleReader(GONE);
    assert.equal(isAccountGoneUntold(), true, 'the next page still says it');
    forgetAccountGone();
    await settleReader(GONE);
    assert.equal(isAccountGoneUntold(), false);
  });

  it('reaches the screen in the same moment, and the other tabs', async () => {
    let calls = 0;
    const stop = subscribeAccountGone(() => {
      calls += 1;
    });
    await settleReader(GONE);
    assert.equal(calls, 1);
    forgetAccountGone();
    assert.equal(calls, 2);
    stop();
    await settleReader(GONE);
    assert.equal(calls, 2);
    assert.equal(values.has(STORAGE_KEYS.accountGone), false);
  });

  it('is not said on the device where the reader deleted it', async () => {
    await keepDataWithoutAccount({ userId: ANNA });
    await settleReader(GONE);
    assert.equal(isAccountGoneUntold(), false);
  });

  it('is not said on a device that held nothing of it', async () => {
    await settleReader({ ...GONE, goneUserId: BEN });
    assert.equal(isAccountGoneUntold(), false);
  });
});

describe('the notice is over', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  beforeEach(() => settleReader(GONE));

  it('when somebody signs in, who is asked about the words then', async () => {
    let loads = 0;
    Object.defineProperty(globalThis, 'location', { configurable: true, value: { reload: () => (loads += 1) } });
    await settleReader({ isKnown: true, userId: BEN, goneUserId: null });
    Reflect.deleteProperty(globalThis, 'location');
    assert.equal(loads, 1, 'the page goes to the words of the new account');
    assert.equal(isAccountGoneUntold(), false);
    assert.deepEqual((await leftOverWords.find()).map(({ lists }) => lists), [1]);
  });

  it('when the reader deletes the words', async () => {
    await leftOverWords.remove([OPEN_DATABASE]);
    assert.equal(isAccountGoneUntold(), false);
  });

  it('after an Erase', async () => {
    globalThis.fetch = new FakeServer().fetch;
    await eraseDevice({ wipe: async () => undefined });
    assert.equal(isAccountGoneUntold(), false);
  });
});

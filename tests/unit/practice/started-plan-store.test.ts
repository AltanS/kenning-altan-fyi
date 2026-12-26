/** The started plan belongs to one account on one device. It is in the browser's database, and nowhere else. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { readBackup } from '#app/lib/store/backup';
import { readDatabases } from '#app/lib/store/databases';
import type { DeviceStore } from '#app/lib/store/dexie-store';
import type { StartedPlan } from '#app/lib/tutor/today/started-plan';
import { list, NOW } from '../store/fixtures';
import { newSharedDevice, type SharedDevice } from '../sync/shared-device';
import { wordKeyOf } from './helpers';

const ANNA = 4;
const BEN = 9;
const plan: StartedPlan = {
  day: 20_000,
  lang: 'tr',
  settings: 'own normal ',
  mode: 'normal',
  done: 3,
  rest: [{ step: { kind: 'review-word', itemKey: wordKeyOf('durak') }, isRepeat: false, wordKey: null }],
};

let shared: SharedDevice;
beforeEach(async () => {
  shared = await newSharedDevice();
});

const planOf = async ({ store }: DeviceStore) => (await store.kv.get('startedPlan')) ?? null;

async function annaStopped(): Promise<DeviceStore> {
  shared.server.cookieUser = ANNA;
  const page = await shared.visit();
  await page.store.rows.lists.put(list('a', 'Of Anna'));
  await page.store.kv.set('startedPlan', plan);
  return page;
}

describe('the plan that was started', () => {
  it('is there after a reload', async () => {
    await annaStopped();
    assert.deepEqual(await planOf(await shared.visit()), plan);
  });

  it('goes with everything else when the device is erased', async () => {
    const page = await annaStopped();
    await page.store.device.erase();
    assert.equal(await planOf(await shared.visit()), null);
  });

  it('never moves to another account', async () => {
    await shared.signOut(await annaStopped());
    shared.server.cookieUser = BEN;
    const benjamin = await shared.visit();
    assert.equal(await planOf(benjamin), null);
    await shared.signOut(benjamin);
    shared.server.cookieUser = ANNA;
    assert.deepEqual(await planOf(await shared.visit()), plan);
  });

  it('does not come along when an account takes in the words that a deleted one left', async () => {
    const page = await annaStopped();
    const name = readDatabases().open;
    await page.store.device.detach();
    shared.server.cookieUser = BEN;
    const benjamin = await shared.visit();
    await benjamin.takeIn({ name, userId: BEN });
    assert.deepEqual(
      (await benjamin.store.rows.lists.list()).map((row) => row.name),
      ['Of Anna'],
    );
    assert.equal(await planOf(benjamin), null);
  });

  it('is in no export and is not sent', async () => {
    const page = await annaStopped();
    const backup = await readBackup({ source: page, now: () => NOW });
    assert.equal(backup.data.lists.length, 1);
    assert.ok(!JSON.stringify(backup).includes('durak'));
    await shared.visit();
    assert.deepEqual(shared.server.live(ANNA), ['lists/a']);
    assert.equal(await page.store.device.unsentCount(), 0);
  });
});

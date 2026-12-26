/** What moves from words that are left over into an account, and what stays where it was. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { emptyDatabase, readRemains, removeArrived, takeIn } from '#app/lib/store/left-over';
import { LEFT_OVER_DATABASE } from '#app/lib/store/databases';
import { HISTORY_KEEP } from '#app/lib/store/ports';
import { answer, confirmedClock, countingFold, entry, list, NOW } from './fixtures';

const ANNA = 4;
const BEN = 9;
const shared = { clock: confirmedClock(), fold: countingFold, userId: BEN };

let count = 0;
let gone: DeviceStore;
let ben: DeviceStore;
let from: KenningDb;
let db: KenningDb;

function start(name: string): DeviceStore {
  return createDeviceStore({ fold: countingFold, clock: confirmedClock(), name });
}

/** The account of Anna is gone, and her words are still there. Ben is signed in. */
beforeEach(async () => {
  count += 1;
  const names = { gone: `gone-${count}`, ben: `ben-${count}` };
  gone = start(names.gone);
  await gone.store.device.adopt(ANNA);
  ben = start(names.ben);
  await ben.store.device.adopt(BEN);
  from = new KenningDb({ name: names.gone });
  db = new KenningDb({ name: names.ben });
});

/** Lookups that are here already, without the cost of writing each one like a reader does. */
async function fillHistory(target: KenningDb, { who, size, at }: { who: string; size: number; at: number }): Promise<void> {
  const rows = Array.from({ length: size }, (_, index) => ({ ...entry(`${who}-${index}`, at + index), lamport: 5, deviceId: who, updatedAt: at, deleted: false as const }));
  await target.rows('history').bulkPut(rows);
}

const idsOf = async (store: DeviceStore, who: string): Promise<number> => (await store.store.rows.history.list()).filter((row) => row.id.startsWith(who)).length;

describe('while the words move', () => {
  it('what another tab writes there stays there, and only what arrived goes', async () => {
    for (const id of ['moves', 'changes']) await gone.store.rows.lists.put(list(id, 'Before'));
    await gone.store.reviews.append(answer('e1'));
    await gone.store.device.detach();
    const arrived = await takeIn({ ...shared, db, from });
    await gone.store.rows.lists.put(list('changes', 'Typed in the other tab'));
    await gone.store.rows.lists.put(list('late', 'Late'));
    await gone.store.reviews.append(answer('e2'));
    await removeArrived({ ...shared, from, arrived });

    assert.deepEqual((await ben.store.rows.lists.list()).map((row) => row.name), ['Before', 'Before']);
    assert.deepEqual((await gone.store.rows.lists.list()).map((row) => row.name).toSorted(), ['Late', 'Typed in the other tab']);
    assert.deepEqual((await gone.store.reviews.since(0)).map((event) => event.id), ['e2']);
    assert.equal((await gone.store.cards.get('c:house:de:r'))?.reps, 1);
    assert.deepEqual((await readRemains(from)).leftBy, [], 'and Ben is asked about the rest');
  });
});

describe('a history that is nearly full', () => {
  it('keeps every lookup of its own, takes the newest of the others, and the rest stays and is counted', async () => {
    await gone.store.device.detach();
    await fillHistory(from, { who: 'anna', size: 30, at: NOW - 1_000 });
    await fillHistory(db, { who: 'ben', size: HISTORY_KEEP - 10, at: NOW - 9_000_000 });
    const { noPlace } = await ben.takeIn({ name: from.name, userId: BEN });
    assert.equal(noPlace, 20);
    assert.deepEqual([await idsOf(ben, 'ben'), await idsOf(ben, 'anna')], [HISTORY_KEEP - 10, 10]);
    assert.ok((await ben.store.rows.history.get('anna-29')) !== null, 'the newest one is there');
    assert.equal(await idsOf(gone, 'anna'), 20);
    assert.deepEqual((await readRemains(from)).leftBy, [BEN], 'Ben has said yes to them, so he is not asked again');
  });
});

describe('the database for rows that can be of anybody', () => {
  it('is left over also when it is empty, so no account ever takes it over', async () => {
    const beside = new KenningDb({ name: LEFT_OVER_DATABASE });
    await emptyDatabase(beside);
    await emptyDatabase(from);
    assert.deepEqual([(await beside.kv.get('leftOver'))?.value, await from.kv.get('leftOver')], [{ leftBy: [] }, undefined]);
    beside.close();
  });
});

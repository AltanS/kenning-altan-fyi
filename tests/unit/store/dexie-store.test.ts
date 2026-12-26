/**
 * The store on IndexedDB: the contract suite, and what only a real database has, which is a second tab,
 * a second start, an older build and a delete that can be blocked.
 */
import 'fake-indexeddb/auto';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { KenningDb } from '#app/lib/store/db';
import { createStore, openStore } from '#app/lib/store/dexie-store';
import { STORE_NAME, type Store } from '#app/lib/store/ports';
import { isLive } from '#app/lib/store/saved-row';
import { answer, countingFold, list, NOW } from './fixtures';
import { quiet, until } from '../until';
import { describeStoreContract } from './store-contract';

let devices = 0;

/** A database name nobody used yet, which is another device. */
function newName(): string {
  devices += 1;
  return `device-${devices}`;
}

interface TabOptions {
  name: string;
  onClosed?: () => void;
  alsoErase?: readonly string[];
}

/** One tab on the device `name`. */
function tab({ name, onClosed, alsoErase = [] }: TabOptions): Store {
  return createStore({ fold: countingFold, now: () => NOW, name, onClosed, alsoErase: async () => alsoErase });
}

async function databaseNames(): Promise<(string | undefined)[]> {
  return (await indexedDB.databases()).map((database) => database.name);
}

/** What the sync client does after a push: the row was refused, the event was accepted. */
async function markSent(db: KenningDb): Promise<void> {
  await db.rows('lists').toCollection().modify((row) => {
    delete row.dirty;
    if (isLive(row)) row.refused = 'too-large';
  });
  await db.reviews.toCollection().modify((event) => {
    delete event.dirty;
  });
}

describeStoreContract('the store on IndexedDB', (deps) => createStore({ ...deps, name: newName() }));

describe('what lies in the database', () => {
  it('a tombstone keeps the stamp and what its writer had seen, and no content', async () => {
    const name = newName();
    const store = tab({ name });
    await store.rows.notes.put({ id: 'n', headwordId: 'h', text: 'my secret' });
    await store.rows.notes.remove('n');
    const deviceId = await store.kv.get('deviceId');
    const saved = await new KenningDb({ name }).rows('notes').toArray();
    assert.deepEqual(saved, [{ id: 'n', lamport: 2, deviceId, updatedAt: NOW, deleted: true, dirty: 1, undated: 1, seen: { [String(deviceId)]: [1] } }]);
  });

  it('detach marks rows and events unsent again and forgets the refusal', async () => {
    const name = newName();
    const store = tab({ name });
    const db = new KenningDb({ name });
    await store.rows.lists.put(list('a'));
    await store.reviews.append(answer('e1'));
    await markSent(db);
    assert.equal(await store.device.unsentCount(), 0);
    assert.equal((await store.rows.lists.get('a'))?.refused, 'too-large');
    await store.device.detach();
    assert.equal(await store.device.unsentCount(), 2);
    assert.equal((await store.rows.lists.get('a'))?.refused, undefined);
  });

  it('a value that this build cannot read counts as never set, but an unreadable owner throws', async () => {
    const name = newName();
    const store = tab({ name });
    const db = new KenningDb({ name });
    await db.kv.bulkPut([
      { key: 'tier', value: 'from a newer build' },
      { key: 'ownerUserId', value: 'three' },
    ]);
    assert.equal(await store.kv.get('tier'), undefined);
    await assert.rejects(store.device.owner());
    await assert.rejects(store.device.adopt(4));
  });
});

describe('two tabs on one device', () => {
  it('lose no write to the same row', async () => {
    const name = newName();
    const [one, two] = [tab({ name }), tab({ name })];
    await Promise.all(
      Array.from({ length: 100 }, (_, n) => (n % 2 === 0 ? one : two).rows.lists.put(list('same', `name ${n}`))),
    );
    assert.equal((await one.rows.lists.get('same'))?.lamport, 100);
    assert.equal(await one.kv.get('deviceId'), await two.kv.get('deviceId'));
  });

  it('hear of each other\'s writes', async () => {
    const name = newName();
    const [one, two] = [tab({ name }), tab({ name })];
    const seen: number[] = [];
    const stop = two.live.watch(() => two.device.unsentCount(), (count) => seen.push(count));
    await until('the first answer', () => seen.length > 0);
    await one.rows.lists.put(list('a'));
    await until('the news from the other tab', () => seen.length > 1);
    stop();
    assert.deepEqual(seen, [0, 1]);
  });
});

describe('a second start', () => {
  it('finds the rows, the cards and the device id', async () => {
    const name = newName();
    const first = tab({ name });
    await first.rows.lists.put(list('a'));
    await first.reviews.append(answer('e1'));
    const second = await openStore({ fold: countingFold, name });
    assert.equal((await second.rows.lists.get('a'))?.name, 'List a');
    assert.equal(await second.cards.countDue(100), 1);
    assert.equal(await second.kv.get('deviceId'), await first.kv.get('deviceId'));
  });

  it('runs under the name of the contract when nobody names a database', async () => {
    await openStore({ fold: countingFold });
    assert.ok((await databaseNames()).includes(STORE_NAME));
  });
});

/** The database as a later release will open it: more tables and indexes, nothing renamed or removed. */
class NextDb extends KenningDb {
  constructor(name: string) {
    super({ name });
    this.version(2).stores({ extra: 'id', lists: 'id, dirty, name' });
  }
}

describe('two builds on one device', () => {
  it('an open tab lets a newer build upgrade, says so, and stays closed', async () => {
    const name = newName();
    let closed = 0;
    const old = tab({
      name,
      onClosed: () => {
        closed += 1;
      },
    });
    await old.rows.lists.put(list('a'));
    const next = new NextDb(name);
    assert.equal(await next.rows('lists').where('name').equals('List a').count(), 1);
    assert.equal(closed, 1);
    await assert.rejects(old.rows.lists.list(), { name: 'DatabaseClosedError' });
    next.close();
  });

  it('after a rollback the older build reads and writes the newer database', async () => {
    const name = newName();
    const next = new NextDb(name);
    await next.open();
    next.close();
    const old = tab({ name });
    await old.rows.lists.put(list('a'));
    assert.equal((await old.rows.lists.list()).length, 1);
  });
});

describe('Erase', () => {
  it('deletes the store, the databases of the old build and the ones it was told about', async () => {
    const name = newName();
    for (const other of ['translate-primary', 'translate-outbox', 'imported', 'unrelated']) await createDatabase(other);
    const store = tab({ name, alsoErase: ['imported'] });
    await store.rows.lists.put(list('a'));
    await store.device.erase();
    const left = await databaseNames();
    assert.deepEqual(
      [name, 'translate-primary', 'translate-outbox', 'imported', 'unrelated'].filter((known) => left.includes(known)),
      ['unrelated'],
    );
  });

  it('is not undone by a call in the same tab or by another open tab', async () => {
    const name = newName();
    let closed = 0;
    const store = tab({ name });
    const other = tab({
      name,
      onClosed: () => {
        closed += 1;
      },
    });
    await other.rows.lists.put(list('a'));
    await store.device.erase();
    await assert.rejects(other.rows.lists.list(), { name: 'DatabaseClosedError' });
    await assert.rejects(store.rows.lists.list(), { name: 'DatabaseClosedError' });
    assert.equal(closed, 1);
    assert.equal((await databaseNames()).includes(name), false);
  });

  it('starts empty and with another device id after that', async () => {
    const name = newName();
    const before = tab({ name });
    await before.rows.lists.put(list('a'));
    const oldId = await before.kv.get('deviceId');
    await before.device.erase();
    const after = tab({ name });
    assert.deepEqual(await after.rows.lists.list(), []);
    assert.notEqual(await after.kv.get('deviceId'), oldId);
  });

  it('says so when another tab blocks it, and keeps the store until it can finish', async () => {
    const name = newName();
    const held = await createDatabase('held', { keepOpen: true });
    const store = tab({ name, alsoErase: ['held'] });
    await store.rows.lists.put(list('a'));
    await assert.rejects(store.device.erase(), { kind: 'erase-blocked' });
    assert.equal((await store.rows.lists.list()).length, 1);
    held.close();
    await store.device.erase();
    assert.equal((await databaseNames()).includes(name), false);
  });

  it('leaves no delete in the queue of the browser when it gives up', async () => {
    const name = newName();
    const old = await createDatabase('translate-primary');
    old.close();
    const held = await createDatabase('held-too', { keepOpen: true });
    const store = tab({ name, alsoErase: ['held-too'] });
    await store.rows.lists.put(list('a'));
    await assert.rejects(store.device.erase(), { kind: 'erase-blocked' });
    // The other tab closes later, and the reader works on in this one.
    held.close();
    await store.rows.lists.put(list('b'));
    await quiet();
    const left = await databaseNames();
    assert.deepEqual(['translate-primary', 'held-too', name].filter((known) => left.includes(known)), ['translate-primary', 'held-too', name]);
    assert.equal((await store.rows.lists.list()).length, 2);
    await store.device.erase();
  });

  it('gives up without loss when a tab holds the store itself and does not react', async () => {
    const name = newName();
    const store = tab({ name });
    await store.rows.lists.put(list('a'));
    const deaf = await openDeaf(name);
    await assert.rejects(store.device.erase(), { kind: 'erase-blocked' });
    const waiting = store.rows.lists.put(list('b'));
    deaf.close();
    await waiting;
    await quiet();
    assert.equal((await store.rows.lists.list()).length, 2);
  });
});

/** A tab that keeps its connection when it is asked to let go. */
function openDeaf(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name);
    request.addEventListener('error', () => reject(new Error(`could not open ${name}`)));
    request.addEventListener('success', () => resolve(request.result));
  });
}

/** A database that is not ours, made without Dexie. */
function createDatabase(name: string, { keepOpen = false } = {}): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.addEventListener('error', () => reject(new Error(`could not create ${name}`)));
    request.addEventListener('success', () => {
      if (!keepOpen) request.result.close();
      resolve(request.result);
    });
  });
}

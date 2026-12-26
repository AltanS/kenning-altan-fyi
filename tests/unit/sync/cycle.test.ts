/** Several devices of one reader against one server: what one of them wrote reaches the others, and nothing gets lost. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { JsonValue } from '#app/lib/json';
import { KenningDb } from '#app/lib/store/db';
import { HISTORY_KEEP } from '#app/lib/store/ports';
import { SYNC_PATHS, type WireRow } from '#app/lib/sync/wire';
import { answer, entry, list, listItem, NOW, NOW_S } from '../store/fixtures';
import { FakeServer, json } from './fake-server';
import { ME, newPhone, type Phone } from './phone';

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

async function names(phone: Phone): Promise<string[]> {
  return (await phone.store.rows.lists.list()).map((row) => row.name);
}

/** Every row of a device as it lies in the database, without what only that device needs to know. */
async function contentOf(phone: Phone) {
  const db = new KenningDb({ name: phone.name });
  const lists = await db.rows('lists').toArray();
  const items = await db.rows('listItems').toArray();
  const events = await db.reviews.toArray();
  const cards = await db.cards.toArray();
  db.close();
  return { lists, items, events, cards };
}

describe('two devices', () => {
  it('agree on edits, deletions and practice answers', async () => {
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    await phone.store.rows.lists.put(list('a', 'From the phone'));
    await phone.store.rows.listItems.put(listItem('i1', { listId: 'a' }));
    await phone.store.reviews.append(answer('e1'));
    await phone.sync();
    await laptop.store.rows.lists.put(list('b', 'From the laptop'));
    await laptop.sync();
    await laptop.store.rows.lists.remove('a');
    await laptop.sync();
    await phone.sync();
    assert.deepEqual(await names(phone), ['From the laptop']);
    assert.deepEqual(await contentOf(phone), await contentOf(laptop));
    assert.equal((await laptop.store.cards.get('c:house:de:r'))?.reps, 1);
    assert.equal(await phone.store.device.unsentCount(), 0);
  });

  it('agree on one of two edits that were made without a network', async () => {
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    await phone.store.rows.lists.put(list('a'));
    await phone.sync();
    await laptop.sync();
    await phone.store.rows.lists.put(list('a', 'Phone'));
    await laptop.store.rows.lists.put(list('a', 'Laptop'));
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    assert.deepEqual(await names(phone), await names(laptop));
  });
});

describe('a row that another device wrote between the pull and the push', () => {
  it('comes with the same cycle, and is not skipped for ever', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a', 'Phone'));
    let hasWritten = false;
    server.intercept = ({ path }) => {
      if (path === SYNC_PATHS.push && !hasWritten) {
        hasWritten = true;
        const { id, ...payload } = list('b', 'Laptop');
        server.write(ME, [{ c: 'lists', id, l: 1, d: 'laptop', u: NOW, del: false, p: payload }]);
      }
      return undefined;
    };
    await phone.sync();
    assert.deepEqual(await names(phone), ['Phone', 'Laptop']);
  });
});

async function syncUntilDone(device: Phone, attempts: number): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      await device.sync();
      return;
    } catch {
      // The next attempt goes on where this one stopped. That is what this case is about.
    }
  }
}

describe('three devices and a network that loses every third answer', () => {
  it('end with the same rows, and none is missing', async () => {
    const devices = [await newPhone(server), await newPhone(server), await newPhone(server)];
    let requests = 0;
    server.intercept = () => {
      requests += 1;
      return requests % 3 === 0 ? 'lose-answer' : undefined;
    };
    for (let round = 0; round < 12; round += 1) {
      for (const [index, device] of devices.entries()) {
        await device.store.rows.lists.put(list(`own-${index}-${round}`));
        await device.store.rows.lists.put(list('shared', `${index} ${round}`));
        if (round % 4 === 3) await device.store.rows.lists.remove(`own-${index}-${round - 1}`);
        await device.store.reviews.append(answer(`e-${index}-${round}`, { at: NOW + round }));
        await syncUntilDone(device, 3);
      }
    }
    server.intercept = () => undefined;
    for (const device of [...devices, ...devices]) await device.sync();

    const [first, second, third] = await Promise.all(devices.map((device) => contentOf(device)));
    assert.deepEqual(first, second);
    assert.deepEqual(second, third);
    assert.equal(first?.lists.filter((row) => !row.deleted).length, 36 - 9 + 1);
    assert.equal(first?.events.length, 36);
    assert.equal(first?.cards[0]?.reps, 36);
  });
});

describe('a server that lost the account', () => {
  it('gets every row back, also from a device that had nothing unsent', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a'));
    await phone.store.reviews.append(answer('e1'));
    await phone.sync();
    server.accounts.delete(ME);
    await phone.sync();
    assert.deepEqual(server.live(ME), ['lists/a', 'reviews/e1']);
    assert.equal(await phone.store.device.unsentCount(), 0);
  });

  it('is asked to start over once per cycle, not for ever', async () => {
    const phone = await newPhone(server);
    server.intercept = ({ path }) => (path === SYNC_PATHS.pull ? json({ error: 'epoch-changed', epoch: 'x' }, 409) : undefined);
    await assert.rejects(phone.sync(), { failure: 'epoch-changed' });
    assert.equal(server.count(SYNC_PATHS.pull), 2);
  });
});

describe('the first sync of an account', () => {
  const legacy: WireRow = {
    c: 'history',
    id: 'h:1',
    l: 0,
    d: 'legacy',
    u: NOW,
    del: false,
    p: { day: '2026-12-26', at: NOW, query: 'Haus', from: 'de', to: 'tr', headwordId: null, translation: 'ev' },
  };

  it('has the old tables copied once, and brings the rows', async () => {
    server.legacy = [legacy];
    const phone = await newPhone(server);
    await phone.sync();
    await phone.sync();
    assert.equal((await phone.store.rows.history.get('h:1'))?.query, 'Haus');
    assert.equal(server.count(SYNC_PATHS.carryOver), 1);
  });

  it('never replaces a row that this device has', async () => {
    server.legacy = [legacy];
    const phone = await newPhone(server);
    await phone.store.rows.history.put({ ...entry('h:1', NOW), translation: 'mine' });
    await phone.sync();
    assert.equal((await phone.store.rows.history.get('h:1'))?.translation, 'mine');
  });
});

describe('large amounts', () => {
  it('10,000 answers in pages of 500 give the same cards on both devices', async () => {
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    const rows = Array.from({ length: 10_000 }, (_none, index): WireRow => {
      const { id, ...event } = answer(`e${index}`, { itemKey: `c:word-${index % 300}:de:r`, at: NOW + index, day: 100 + (index % 40) });
      return { c: 'reviews', id, l: 1, d: event.deviceId, u: event.at, del: false, p: { ...event } };
    });
    server.write(ME, rows);
    await Promise.all([phone.sync(), laptop.sync()]);
    assert.equal(server.count(SYNC_PATHS.pull), 40);
    const cards = await phone.store.cards.due(10_000, 1000);
    assert.equal(cards.length, 300);
    assert.equal(cards.reduce((sum, card) => sum + card.reps, 0), 10_000);
    assert.deepEqual(cards, await laptop.store.cards.due(10_000, 1000));
  });

  it('sends more rows than one push takes, the oldest page entries first', async () => {
    const phone = await newPhone(server);
    const db = new KenningDb({ name: phone.name });
    await db.open();
    await db.rows('history').bulkPut(
      Array.from({ length: 1200 }, (_none, index) => {
        return { ...entry(`h${index}`, NOW - index), lamport: 1, deviceId: 'phone', updatedAt: NOW, deleted: false as const, dirty: 1 as const };
      }),
    );
    db.close();
    await phone.sync();
    assert.equal(server.count(SYNC_PATHS.push), 3);
    const sent = [...server.account(ME).rows.values()].toSorted((a, b) => a.seq - b.seq);
    assert.equal(sent.at(0)?.id, 'h1199');
    assert.equal(sent.at(-1)?.id, 'h0');
    assert.ok(sent.length < HISTORY_KEEP);
  });
});

describe('what the server will not take', () => {
  it('sends half as many rows when a body is too large, down to one, and marks that one', async () => {
    const phone = await newPhone(server);
    for (const id of ['a', 'b', 'c', 'd', 'e']) await phone.store.rows.lists.put(list(id));
    server.intercept = ({ rows }) => (rows > 1 ? json({ error: 'body-too-large' }, 413) : undefined);
    await phone.sync();
    assert.equal(server.live(ME).length, 5);

    server.intercept = ({ rows }) => (rows > 0 ? json({ error: 'body-too-large' }, 413) : undefined);
    await phone.store.rows.lists.put(list('f'));
    await phone.sync();
    assert.equal((await phone.store.rows.lists.get('f'))?.refused, 'too-large');
  });

  it('keeps a row that is too large here, says so, and sends the others', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a', 'x'.repeat(9000)));
    await phone.store.rows.lists.put(list('b'));
    await phone.sync();
    assert.deepEqual(server.live(ME), ['lists/b']);
    assert.equal((await phone.store.rows.lists.get('a'))?.refused, 'too-large');
    assert.equal(await phone.store.device.unsentCount(), 1, 'it is on no other device');
    const pushes = server.count(SYNC_PATHS.push);
    await phone.sync();
    assert.equal(server.count(SYNC_PATHS.push), pushes, 'and it is not sent again as it is');
  });
});

describe('a full account', () => {
  let phone: Phone;
  beforeEach(async () => {
    phone = await newPhone(server);
    for (const id of ['a', 'b', 'c']) await phone.store.rows.lists.put(list(id));
    await phone.store.reviews.append(answer('e1'));
    await phone.sync();
    server.accountRows = 4;
  });

  it('gets the deletes of the same moment, and none of what is new', async () => {
    await phone.store.rows.lists.remove('a');
    await phone.store.rows.lists.put(list('d'));
    await phone.store.rows.lists.put(list('e'));
    await assert.rejects(phone.sync(), { failure: 'account-full' });
    assert.deepEqual(server.live(ME), ['lists/b', 'lists/c', 'reviews/e1']);
    assert.equal(await phone.store.device.unsentCount(), 2, 'the new ones wait on this device');

    await phone.sync();
    assert.deepEqual(server.live(ME), ['lists/b', 'lists/c', 'reviews/e1', 'lists/d', 'lists/e'], 'the next start finds room');
    assert.equal(await phone.store.device.unsentCount(), 0);
  });

  it('goes on getting deletes only, and what other devices write still comes in', async () => {
    await phone.store.rows.lists.put(list('d'));
    await phone.store.reviews.append(answer('e2'));
    await assert.rejects(phone.sync(), { failure: 'account-full' });
    server.write(ME, [{ c: 'lists', id: 'b', l: NOW_S + 9, d: 'laptop', u: NOW, del: false, p: { name: 'From the laptop', languagePair: '' } }]);
    await phone.store.rows.lists.remove('a');
    await phone.sync({ scope: 'deletes' });
    assert.deepEqual(server.live(ME), ['lists/b', 'lists/c', 'reviews/e1']);
    assert.deepEqual(await names(phone), ['From the laptop', 'List c', 'List d']);
    assert.equal(await phone.store.device.unsentCount(), 2);
  });

  it('says so when it takes no deletes either, and then nothing goes out', async () => {
    server.accountRows = 0;
    await phone.store.rows.lists.remove('a');
    await assert.rejects(phone.sync({ scope: 'deletes' }), { failure: 'account-full' });
    const pushes = server.count(SYNC_PATHS.push);
    await phone.sync({ scope: 'none' });
    assert.equal(server.count(SYNC_PATHS.push), pushes);
    assert.equal(await phone.store.device.unsentCount(), 1);
  });
});

/** The document as the old build frames it. */
function documentOf(snapshot: { [table: string]: JsonValue }): JsonValue {
  return { payloadSchemaVersion: 3, blobVersion: 1, payload: { snapshot, syncMeta: { perEntity: {}, tombstones: [] } } };
}

describe('an old tab or an old installed app', () => {
  const stamp = { deviceId: 'old-phone', updatedAt: NOW, deleted: false };

  it('reaches the new devices through the old document, each version once', async () => {
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    await phone.store.rows.lists.put(list('a', 'New'));
    await phone.sync();
    // The old build only counts. The time of its edit says that it is the newer one.
    const old = { ...stamp, updatedAt: NOW + 60_000, id: 'a', lamport: 3, name: 'Edited on the old app', languagePair: '' };
    server.oldDocument = { blobVersion: 7, payload: documentOf({ lists: [old], listItems: [], notes: [], reviewState: [], favorites: [] }) };
    await phone.sync();
    await phone.sync();
    await laptop.sync();
    assert.equal((await phone.store.rows.lists.get('a'))?.lamport, NOW_S + 60);
    assert.deepEqual(await names(laptop), ['Edited on the old app']);
    assert.equal(server.count(SYNC_PATHS.blobV1), 2, 'once per device');

    const deleted = { ...old, updatedAt: NOW + 120_000, lamport: 4, deleted: true };
    server.oldDocument = { blobVersion: 8, payload: documentOf({ lists: [deleted] }) };
    await laptop.sync();
    await phone.sync();
    assert.deepEqual([await names(phone), await names(laptop)], [[], []]);
  });

  it('cannot take a newer edit back', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a', 'New'));
    server.oldDocument = { blobVersion: 1, payload: documentOf({ lists: [{ ...stamp, updatedAt: NOW - 60_000, id: 'a', lamport: 30, name: 'Old', languagePair: '' }] }) };
    await phone.sync();
    assert.deepEqual(await names(phone), ['New'], 'also when the old one was edited more often');
  });

  it('a document that nobody can read stops nothing, and is kept', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a'));
    server.oldDocument = { blobVersion: 2, payload: 'v0: something else' };
    await phone.sync();
    await phone.sync();
    assert.deepEqual(server.live(ME), ['lists/a']);
    assert.equal(server.count(SYNC_PATHS.blobV1), 1);
    assert.deepEqual((await phone.unreadable()).map((row) => row.source), ['old-document']);
  });

  it('gives practice the flashcard results of an old list item, once the languages are known', async () => {
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    for (const device of [phone, laptop]) await device.store.kv.set('targetLanguage', 'tr');
    const item = { ...stamp, id: 'i1', lamport: 1, listId: 'l', headwordId: 'hw1', senseId: null, lemma: 'Haus', translationSnapshot: 'ev', note: '' };
    const tally = { ...stamp, id: 'i1', lamport: 2, gotItCount: 3, stillLearningCount: 1, lastReviewedAt: NOW };
    server.oldDocument = { blobVersion: 1, payload: documentOf({ listItems: [item], reviewState: [tally] }) };
    server.languages = { hw1: 'de' };
    for (const device of [phone, laptop, phone, laptop]) await device.sync();
    const filled = await laptop.store.rows.listItems.get('i1');
    assert.deepEqual([filled?.from, filled?.to], ['de', 'tr']);
    const card = await laptop.store.cards.get('w:de:Haus:tr:r');
    assert.equal(card?.reps, 1);
    assert.equal(card?.lastRating, 'good');
    assert.equal(server.live(ME).filter((row) => row.startsWith('reviews/')).join(), 'reviews/legacy-review:i1');
  });
});

describe('another account', () => {
  it('gets no row of the owner, whatever this page believes', async () => {
    const phone = await newPhone(server);
    await phone.store.rows.lists.put(list('a'));
    server.cookieUser = ME + 1;
    await assert.rejects(phone.sync(), { failure: 'other-account' });
    assert.equal(server.count(SYNC_PATHS.push), 0);
    assert.equal(server.accounts.has(ME + 1), false);
    assert.equal(await phone.store.device.unsentCount(), 1);
  });
});

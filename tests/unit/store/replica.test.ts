/**
 * The side of the store that the sync client sees: pages come in, unsent rows go out, and neither can
 * lose what the reader writes in the meantime.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { z } from 'zod';

import { jsonValueSchema, type JsonObject } from '#app/lib/json';
import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import { HISTORY_KEEP, HISTORY_MAX_AGE_DAYS } from '#app/lib/store/ports';
import type { Replica } from '#app/lib/store/replica';
import { ROW_BYTES, SYNC_LIMITS, type WireRow } from '#app/lib/sync/wire';
import { DAY_MS } from '#app/lib/tutor/types';
import { answer, confirmedClock, countingFold, entry, list, listItem, NOW, NOW_S } from './fixtures';

const ALL = { rows: SYNC_LIMITS.pushRows, bytes: SYNC_LIMITS.pushBytesClient };
const ME = 4;

interface Phone extends DeviceStore {
  name: string;
  replica: Replica;
}

let phones = 0;

async function newPhone(userId = ME): Promise<Phone> {
  phones += 1;
  const name = `replica-${phones}`;
  // Every page comes with the time of the server.
  const opened = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name });
  await opened.store.device.adopt(userId);
  return { ...opened, name, replica: opened.replicaOf(userId) };
}

interface Incoming {
  c?: WireRow['c'];
  id: string;
  l?: number;
  d?: string;
  p: JsonObject | null;
}

let seq = 0;

/** A row as the server sends it. No content means that it was deleted. */
function fromServer({ c = 'lists', id, l = 1, d = 'laptop', p }: Incoming): WireRow & { seq: number } {
  seq += 1;
  const head = { c, id, l, d, u: NOW, seq };
  return p === null ? { ...head, del: true, p } : { ...head, del: false, p };
}

function named(name: string): JsonObject {
  return { name, languagePair: '' };
}

function pageOf(rows: (WireRow & { seq: number })[]) {
  return { epoch: 'e1', rows, cursor: seq };
}

function payloadOf<T extends { id: string }>(row: T): JsonObject {
  const payload = z.record(z.string(), jsonValueSchema).parse(JSON.parse(JSON.stringify(row)));
  delete payload.id;
  return payload;
}

/** Sends everything, and the server takes everything. */
async function sendAll(replica: Replica): Promise<WireRow[]> {
  const sent = await replica.unsent(ALL);
  await replica.settle({ sent, rejected: [] });
  return sent;
}

describe('a page of the server', () => {
  let phone: Phone;
  beforeEach(async () => {
    phone = await newPhone();
  });

  it('brings rows, deletions and the cursor', async () => {
    const { store, replica } = phone;
    await store.rows.lists.put(list('b'));
    await sendAll(replica);
    await replica.applyPage(pageOf([fromServer({ id: 'a', p: named('From the laptop') }), fromServer({ id: 'b', l: NOW_S + 1, p: null })]));
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.name), ['From the laptop']);
    assert.deepEqual(await replica.cursor(), { epoch: 'e1', seq });
    assert.equal(await store.device.unsentCount(), 0);
  });

  it('never replaces a newer edit of this device, and that edit still goes out', async () => {
    const { store, replica } = phone;
    await store.rows.lists.put(list('a'));
    await store.rows.lists.put(list('a', 'Mine'));
    await replica.applyPage(pageOf([fromServer({ id: 'a', l: 1, p: named('Older') })]));
    assert.equal((await store.rows.lists.get('a'))?.name, 'Mine');
    assert.equal(await store.device.unsentCount(), 1);
  });

  it('settles a row that the server already has, because the answer to its push got lost', async () => {
    const { store, replica } = phone;
    const mine = await store.rows.lists.put(list('a'));
    const [sent] = await replica.unsent(ALL);
    assert.ok(sent);
    await replica.applyPage(pageOf([{ ...sent, seq: 1 }]));
    assert.equal(await store.device.unsentCount(), 0);
    assert.equal((await store.rows.lists.get('a'))?.lamport, mine.lamport);
  });

  it('sends a row again when the server holds an older one than it once took', async () => {
    const { store, replica } = phone;
    await store.rows.lists.put(list('a'));
    await store.rows.lists.put(list('a', 'Mine'));
    await sendAll(replica);
    await replica.applyPage(pageOf([fromServer({ id: 'a', l: 1, p: named('From a backup of the server') })]));
    assert.equal(await store.device.unsentCount(), 1);
  });

  it('keeps text of an imported dictionary that stands on the row here, and believes none from outside', async () => {
    const { store, replica } = phone;
    await store.rows.listItems.put(listItem('i1', { local: { translationSnapshot: 'only here' } }));
    const [sent] = await sendAll(replica);
    assert.equal(JSON.stringify(sent).includes('only here'), false);
    const payload = payloadOf(listItem('i1', { note: 'new', local: { translationSnapshot: 'planted' } }));
    await replica.applyPage(pageOf([fromServer({ c: 'listItems', id: 'i1', l: NOW_S + 5, p: payload })]));
    const row = await store.rows.listItems.get('i1');
    assert.equal(row?.note, 'new');
    assert.equal(row?.local?.translationSnapshot, 'only here');
  });

  it('keeps fields that only a newer build knows, also through an edit and a push', async () => {
    const { store, replica } = phone;
    await replica.applyPage(pageOf([fromServer({ id: 'a', p: { ...named('One'), colour: 'red' } })]));
    const row = await store.rows.lists.get('a');
    assert.ok(row);
    await store.rows.lists.put({ ...row, name: 'Two' });
    const [sent] = await replica.unsent(ALL);
    assert.deepEqual(sent?.p, { name: 'Two', languagePair: '', colour: 'red' });
  });

  it('sets a row aside that this build cannot read, and takes the rest', async () => {
    const { store, replica, name } = phone;
    await replica.applyPage(pageOf([fromServer({ id: 'bad', p: { name: 7 } }), fromServer({ id: 'good', p: named('Good') })]));
    assert.deepEqual((await store.rows.lists.list()).map((row) => row.id), ['good']);
    const [aside] = await new KenningDb({ name }).quarantine.toArray();
    assert.equal(aside?.source, 'server:lists');
    assert.equal(aside?.id, 'bad');
  });

  it('writes nothing for an account that is not the owner any more', async () => {
    const { store, replica } = phone;
    const page = pageOf([fromServer({ id: 'a', p: named('Not yours') })]);
    await assert.rejects(phone.replicaOf(ME + 1).applyPage(page), { kind: 'other-owner' });
    await store.device.detach();
    await assert.rejects(replica.applyPage(page), { kind: 'other-owner' });
    assert.deepEqual(await store.rows.lists.list(), []);
    assert.deepEqual(await replica.cursor(), { epoch: null, seq: 0 });
  });
});

describe('the limits of the history hold for a page too', () => {
  function entries(count: number, at: (index: number) => number): (WireRow & { seq: number })[] {
    return Array.from({ length: count }, (_none, index) =>
      fromServer({ c: 'history', id: `h${String(index).padStart(5, '0')}`, p: payloadOf(entry(`h${index}`, at(index))) }),
    );
  }

  it('takes no entry that is too old, and does not ask for it again', async () => {
    const { store, replica } = await newPhone();
    const old = NOW - (HISTORY_MAX_AGE_DAYS + 1) * DAY_MS;
    await replica.applyPage(pageOf(entries(2, (index) => (index === 0 ? old : NOW))));
    assert.deepEqual((await store.rows.history.list()).map((row) => row.id), ['h00001']);
    assert.equal((await replica.cursor()).seq, seq);
    assert.equal(await store.device.unsentCount(), 0, 'and tells no other device to delete it');
  });

  it('keeps the newest of too many', async () => {
    const { store, replica } = await newPhone();
    await replica.applyPage(pageOf(entries(HISTORY_KEEP + 5, (index) => NOW - index * 1000)));
    const kept = await store.rows.history.list();
    assert.equal(kept.length, HISTORY_KEEP);
    assert.equal(kept.at(-1)?.id, `h${String(HISTORY_KEEP - 1).padStart(5, '0')}`);
  });

  it('a deletion always goes out, however old the entry was', async () => {
    const { store, replica } = await newPhone();
    await store.rows.history.put(entry('h1', NOW - 364 * DAY_MS));
    await store.rows.history.remove('h1');
    await replica.applyPage(pageOf(entries(HISTORY_KEEP + 5, () => NOW)));
    const unsent = await replica.unsent(ALL);
    assert.deepEqual(unsent.map((row) => [row.id, row.del]), [['h1', true]]);
  });
});

describe('what goes out', () => {
  it('sends the oldest page entries first, because the server lets go of the ones that came first', async () => {
    const { store, replica } = await newPhone();
    await store.rows.history.put(entry('a', NOW));
    await store.rows.history.put(entry('b', NOW - DAY_MS));
    await store.rows.history.put(entry('c', NOW - 2 * DAY_MS));
    assert.deepEqual((await replica.unsent(ALL)).map((row) => row.id), ['c', 'b', 'a']);
  });

  it('fits the limits, and always holds at least one row', async () => {
    const { store, replica } = await newPhone();
    for (const id of ['a', 'b', 'c']) await store.rows.lists.put(list(id, 'x'.repeat(1000)));
    assert.equal((await replica.unsent({ ...ALL, rows: 2 })).length, 2);
    assert.equal((await replica.unsent({ ...ALL, bytes: 2500 })).length, 2);
    assert.equal((await replica.unsent({ ...ALL, bytes: 10 })).length, 1);
    assert.ok(ROW_BYTES.lists < ALL.bytes);
  });

  it('can be deletes only, of every collection, and as many as fit', async () => {
    const { store, replica } = await newPhone();
    for (const id of ['a', 'b', 'c']) await store.rows.lists.put(list(id));
    for (const id of ['x', 'y']) await store.rows.history.put(entry(id, NOW));
    await store.reviews.append(answer('e1'));
    for (const id of ['b', 'c']) await store.rows.lists.remove(id);
    await store.rows.history.remove('y');
    const deletes = await replica.unsent({ ...ALL, onlyDeletes: true });
    assert.deepEqual(deletes.map(({ c, id, del }) => [c, id, del]), [['lists', 'b', true], ['lists', 'c', true], ['history', 'y', true]]);
    assert.equal((await replica.unsent({ ...ALL, rows: 1, onlyDeletes: true })).length, 1);
    assert.equal((await replica.unsent(ALL)).length, 6);
  });

  it('leaves a row unsent that was edited while the push was on its way', async () => {
    const { store, replica } = await newPhone();
    await store.rows.lists.put(list('a', 'First'));
    const sent = await replica.unsent(ALL);
    await store.rows.lists.put(list('a', 'Second'));
    await replica.settle({ sent, rejected: [] });
    assert.equal(await store.device.unsentCount(), 1);
    assert.equal((await store.rows.lists.get('a'))?.name, 'Second');
  });

  it('marks a refused row and does not send it again until it changes', async () => {
    const { store, replica } = await newPhone();
    await store.rows.lists.put(list('a'));
    await replica.settle({ sent: await replica.unsent(ALL), rejected: [{ c: 'lists', id: 'a', reason: 'too-large' }] });
    assert.equal((await store.rows.lists.get('a'))?.refused, 'too-large');
    assert.deepEqual(await replica.unsent(ALL), []);
    assert.equal(await store.device.unsentCount(), 1, 'it is only on this device, and sign-out and Erase say so');
    assert.deepEqual(await store.device.refusedCount(), { tooLong: 1, unreadable: 0 });
    await store.rows.lists.put(list('a', 'Shorter'));
    assert.equal((await replica.unsent(ALL)).length, 1);
    assert.deepEqual(await store.device.refusedCount(), { tooLong: 0, unreadable: 0 });
  });

  it('moves the cursor past its own rows only when no other device wrote in between', async () => {
    const { replica } = await newPhone();
    assert.equal(await replica.advance({ epoch: 'e1', before: 0, after: 3 }), true);
    assert.equal(await replica.advance({ epoch: 'e1', before: 5, after: 9 }), false);
    assert.deepEqual(await replica.cursor(), { epoch: 'e1', seq: 3 });
  });

  it('sends everything again to a server that lost the account', async () => {
    const { store, replica } = await newPhone();
    await store.rows.lists.put(list('a'));
    await store.rows.lists.put(list('b'));
    await store.rows.lists.remove('b');
    await store.reviews.append(answer('e1'));
    await sendAll(replica);
    await replica.restart();
    assert.equal(await store.device.unsentCount(), 3);
    assert.deepEqual(await replica.cursor(), { epoch: null, seq: 0 });
  });
});

describe('practice answers of other devices', () => {
  it('fold the cards again from the whole log, also when they come late', async () => {
    const { store, replica } = await newPhone();
    await store.reviews.append(answer('b', { at: NOW, day: 100 }));
    const late = payloadOf(answer('a', { at: NOW - 5 * DAY_MS, day: 95, deviceId: 'laptop' }));
    await replica.applyPage(pageOf([fromServer({ c: 'reviews', id: 'a', p: late })]));
    const card = await store.cards.get('c:house:de:r');
    assert.equal(card?.reps, 2);
    assert.equal(card?.firstDay, 95);
  });

  it('the copy of the server is final when two devices used one id', async () => {
    const { store, replica } = await newPhone();
    await store.reviews.append(answer('same', { itemKey: 'c:mine:de:r' }));
    const theirs = payloadOf(answer('same', { itemKey: 'c:theirs:de:r', deviceId: 'laptop' }));
    await replica.applyPage(pageOf([fromServer({ c: 'reviews', id: 'same', p: theirs })]));
    assert.equal(await store.cards.get('c:mine:de:r'), null);
    assert.equal((await store.cards.get('c:theirs:de:r'))?.reps, 1);
    assert.equal(await store.device.unsentCount(), 0);
  });
});

describe('an account that takes in what is left over from another one', () => {
  const NEXT = ME + 1;

  // The reader can answer before the first page of the account is here, or long after it.
  for (const isAnsweredFirst of [true, false]) {
    it(`keeps its own rows, and gets the ones it does not have, ${isAnsweredFirst ? 'before' : 'after'} its first page`, async () => {
      const gone = await newPhone();
      for (const text of ['1', '2', '3']) await gone.store.rows.lists.put(list('shared-id', `Old account ${text}`));
      await gone.store.rows.lists.put(list('only-old'));
      await gone.store.rows.lists.put(list('deleted-in-old'));
      await gone.store.rows.lists.remove('deleted-in-old');
      await gone.store.device.detach();

      const { store, replica, takeIn } = await newPhone(NEXT);
      if (isAnsweredFirst) await takeIn({ name: gone.name, userId: NEXT });
      await replica.applyPage(
        pageOf([
          fromServer({ id: 'shared-id', l: 1, p: named('New account') }),
          fromServer({ id: 'deleted-in-old', l: 1, p: named('Still wanted') }),
        ]),
      );
      if (!isAnsweredFirst) await takeIn({ name: gone.name, userId: NEXT });
      const names = (await store.rows.lists.list()).map((row) => row.name);
      assert.deepEqual(names.toSorted(), ['List only-old', 'New account', 'Still wanted']);
      assert.deepEqual((await replica.unsent(ALL)).map((row) => row.id), ['only-old']);
      assert.equal((await gone.store.rows.lists.list()).length, 2, 'and it only reads the other database');
    });
  }

  it('loses to a row that the server copied from the old tables of that account', async () => {
    const gone = await newPhone();
    await gone.store.rows.history.put(entry('h:1', NOW));
    await gone.store.device.detach();
    const { store, replica, takeIn } = await newPhone(NEXT);
    await takeIn({ name: gone.name, userId: NEXT });
    const theirs = { ...payloadOf(entry('h:1', NOW)), translation: 'theirs' };
    await replica.applyPage(pageOf([fromServer({ c: 'history', id: 'h:1', l: 0, d: 'legacy', p: theirs })]));
    assert.equal((await store.rows.history.get('h:1'))?.translation, 'theirs');
  });

  it('keeps the note of both when they wrote about the same word', async () => {
    const gone = await newPhone();
    await gone.store.rows.notes.put({ id: 'n', headwordId: null, text: 'from the old account' });
    await gone.store.device.detach();
    const { store, takeIn } = await newPhone(NEXT);
    await store.rows.notes.put({ id: 'n', headwordId: null, text: 'my own' });
    await takeIn({ name: gone.name, userId: NEXT });
    const text = (await store.rows.notes.list()).map((row) => row.text).join('\n');
    assert.match(text, /my own/);
    assert.match(text, /from the old account/);
  });
});

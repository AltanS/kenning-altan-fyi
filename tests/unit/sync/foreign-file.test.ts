/**
 * An export file that somebody else made, by hand or with a wrong clock. It can say anything about itself. It
 * brings rows in and nothing else: it deletes nothing, it counts as nothing that the server said, and what the
 * reader has here stays.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { JsonObject } from '#app/lib/json';
import { parseBackup, type ParsedBackup } from '#app/lib/store/backup';
import { HISTORY_KEEP } from '#app/lib/store/ports';
import { DAY_MS } from '#app/lib/tutor/types';
import { answer, entry, list, NOW, NOW_S } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { newPhone, type Phone } from './phone';

const FAR = Date.UTC(9999, 0, 1);
const stamp = { lamport: NOW_S - 60, deviceId: 'stranger', updatedAt: NOW - 60_000 };

function fileWith(data: { [table: string]: readonly object[] }): ParsedBackup {
  return parseBackup(JSON.stringify({ schemaVersion: 4, exportedAt: new Date(NOW).toISOString(), data }));
}

/** An entry of `unreadable`, which a build that knows less would have set aside. */
function setAside({ place, row }: { place: string; row: JsonObject }): JsonObject {
  return { source: `${place}:${String(row['c'])}`, id: String(row['id']), text: JSON.stringify({ l: 9e15, d: 'zzz', u: 1, del: false, p: null, ...row }) };
}

let server: FakeServer;
let phone: Phone;
let laptop: Phone;

beforeEach(async () => {
  server = new FakeServer();
  phone = await newPhone(server);
  laptop = await newPhone(server);
  await phone.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'Three years of work' });
  await phone.store.rows.lists.put(list('l1', 'Mine'));
  for (const device of [phone, laptop]) await device.sync();
});

async function contentOf(device: Phone): Promise<string[]> {
  const [notes, lists] = await Promise.all([device.store.rows.notes.list(), device.store.rows.lists.list()]);
  return [...notes.map((row) => row.text), ...lists.map((row) => row.name)];
}

/** The next start of the app on the same device. */
function nextStart(): Promise<Phone> {
  return newPhone(server, undefined, { name: phone.name, time: phone.time });
}

describe('rows that say they come from the server', () => {
  const places = ['server', 'left-over', 'file'];
  for (const place of places) {
    it(`delete nothing and replace nothing, now, at the next start or on another device (${place})`, async () => {
      const result = await phone.importBackup(
        fileWith({
          unreadable: [
            setAside({ place, row: { c: 'notes', id: 'n1', del: true } }),
            setAside({ place, row: { c: 'lists', id: 'l1', p: { name: 'Pay here', languagePair: '' } } }),
          ],
        }),
      );
      assert.equal(result.unreadable, 2);
      const later = await nextStart();
      for (const device of [later, laptop]) {
        await device.sync();
        assert.deepEqual(await contentOf(device), ['Three years of work', 'Mine']);
      }
      const saved = await later.store.rows.notes.put({ id: 'n1', headwordId: null, text: 'The next edit' });
      assert.ok(saved.lamport <= NOW_S + 3600, 'and no stamp of the file pushes the next one up');
    });
  }

  it('come in as rows of this device when this build can read them, so they reach the account', async () => {
    const row = { c: 'lists', id: 'l9', l: NOW_S - 100, d: 'old-phone', u: NOW, p: { name: 'From the old phone', languagePair: '' } };
    const result = await phone.importBackup(fileWith({ unreadable: [setAside({ place: 'server', row })] }));
    assert.deepEqual([result.added.lists, result.unreadable], [1, 0]);
    assert.equal(await phone.store.device.unsentCount(), 1);
    for (const device of [phone, laptop]) await device.sync();
    assert.deepEqual(await contentOf(laptop), ['Three years of work', 'Mine', 'From the old phone']);
  });
});

describe('a time more than one day ahead', () => {
  it('makes a row unreadable, in every field that holds a time', async () => {
    const good = { ...list('good'), ...stamp };
    const lookup = { ...entry('h', NOW), ...stamp };
    const result = await phone.importBackup(
      fileWith({
        lists: [good, { ...good, id: 'a', lamport: FAR / 1000 }, { ...good, id: 'b', updatedAt: FAR }],
        history: [{ ...lookup, id: 'c', at: FAR }, { ...lookup, id: 'd', day: '9999-01-01' }],
        reviews: [answer('e', { at: FAR }), answer('f', { day: 3_000_000 }), answer('g', { day: -5 }), answer('h', { day: 1.5 })],
      }),
    );
    assert.equal(result.unreadable, 8);
    assert.deepEqual((await phone.store.rows.lists.list()).map((row) => row.id), ['good', 'l1']);
    assert.deepEqual([await phone.store.rows.history.list(), await phone.store.reviews.since(0)], [[], []]);
  });

  it('is allowed up to that day, because the clock of the other device can have been fast', async () => {
    const soon = NOW + DAY_MS / 2;
    const result = await phone.importBackup(fileWith({ lists: [{ ...list('soon'), ...stamp, lamport: Math.floor(soon / 1000), updatedAt: soon }] }));
    assert.deepEqual([result.added.lists, result.unreadable], [1, 0]);
    const saved = await phone.store.rows.lists.get('soon');
    assert.ok((saved?.lamport ?? Infinity) <= NOW_S + 3600, 'but it does not win over the edits of the next hours');
  });
});

/** How many of the reader's own lookups a device still has. */
async function mineOn(device: Phone): Promise<number> {
  return (await device.store.rows.history.list()).filter((row) => row.id.startsWith('mine')).length;
}

describe('a file with more lookups than there is room', () => {
  it('takes none of the reader away, here, on the server or on another device, and says how many did not fit', async () => {
    for (let index = 0; index < 5; index += 1) await phone.store.rows.history.put(entry(`mine-${index}`, NOW - index * DAY_MS));
    await phone.sync();
    const history = Array.from({ length: HISTORY_KEEP }, (_, index) => ({ ...entry(`theirs-${index}`, NOW - index), ...stamp }));
    const result = await phone.importBackup(fileWith({ history }));
    assert.deepEqual([result.noPlace, result.added.words, result.unreadable], [5, HISTORY_KEEP - 5, 0]);
    assert.equal(await mineOn(phone), 5);
    for (const device of [phone, laptop]) await device.sync();
    assert.deepEqual([await mineOn(phone), await mineOn(laptop)], [5, 5]);
  });
});

describe('a text of the file that wins', () => {
  it('leaves the one that was here beside it', async () => {
    await phone.importBackup(fileWith({ notes: [{ id: 'n1', headwordId: null, text: 'Newer, from the file', ...stamp, lamport: NOW_S + 60 }] }));
    for (const device of [phone, laptop]) await device.sync();
    for (const device of [phone, laptop]) assert.deepEqual((await contentOf(device)).toSorted(), ['Mine', 'Newer, from the file', 'Three years of work']);
  });
});

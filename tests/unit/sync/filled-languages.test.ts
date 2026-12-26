/**
 * A list item of the old build has no language, and a program looks it up. That is no edit of the reader, so
 * it must never win over one.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { WireRow } from '#app/lib/sync/wire';
import { NOW, NOW_S } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { ME, newPhone } from './phone';

/** An item of the old build. The languages of one headword are asked for once per page, so each test takes its own. */
function oldItem(headwordId: string): WireRow {
  const p = { listId: 'l1', headwordId, senseId: null, lemma: 'Haus', translationSnapshot: 'ev', note: 'old', from: null, to: null };
  return { c: 'listItems', id: 'i1', l: 1, d: 'old', u: NOW - 60_000, del: false, p };
}

describe('a language that the app fills in', () => {
  it('keeps the stamp of the row and is not sent', async () => {
    const server = new FakeServer();
    server.languages = { 'hw-keep': 'de' };
    server.write(ME, [oldItem('hw-keep')]);
    const phone = await newPhone(server);
    await phone.store.kv.set('targetLanguage', 'tr');
    await phone.sync();
    const item = await phone.store.rows.listItems.get('i1');
    assert.deepEqual([item?.from, item?.to, item?.lamport, item?.deviceId], ['de', 'tr', 1, 'old']);
    assert.equal(await phone.store.device.unsentCount(), 0);
  });

  it('never takes the place of what the reader wrote on another device', async () => {
    const server = new FakeServer();
    server.languages = { 'hw-lose': 'de' };
    server.write(ME, [oldItem('hw-lose')]);
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    for (const { store } of [phone, laptop]) await store.kv.set('targetLanguage', 'tr');
    await laptop.sync();
    const item = await laptop.store.rows.listItems.get('i1');
    assert.ok(item);
    await laptop.store.rows.listItems.put({ ...item, note: 'What I wrote' });
    // The phone fills in later than that, and has not seen it.
    phone.time.now = NOW + 60_000;
    for (const device of [phone, laptop, phone, laptop]) await device.sync();
    for (const { store } of [phone, laptop]) {
      const row = await store.rows.listItems.get('i1');
      assert.deepEqual([row?.note, row?.from, row?.to], ['What I wrote', 'de', 'tr']);
      assert.equal(row?.lamport, NOW_S);
    }
  });
});

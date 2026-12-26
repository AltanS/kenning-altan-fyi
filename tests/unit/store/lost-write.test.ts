/**
 * A write that lands while a sync cycle is on its way stays.
 *
 * The old cycle read the device once, talked to the server, and then replaced every table with what it had
 * read plus what came back. A list that the reader made in between was gone, and nothing said so.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ListRow, Stored } from '#app/lib/store/ports';
import { SYNC_PATHS } from '#app/lib/sync/wire';
import { list } from './fixtures';
import { FakeServer } from '../sync/fake-server';
import { newPhone, type Phone } from '../sync/phone';

let server: FakeServer;
beforeEach(() => {
  server = new FakeServer();
});

interface CycleOptions {
  phone: Phone;
  /** The request that is on the wire when the reader taps. */
  path: string;
  tap: () => Promise<Stored<ListRow> | void>;
}

async function syncWithTap({ phone, path, tap }: CycleOptions): Promise<void> {
  let tapped: ReturnType<typeof tap> | null = null;
  const { fetch } = server;
  phone.setFetch(async (input, init) => {
    const answer = await fetch(input, init);
    if (String(input).startsWith(path)) tapped ??= tap();
    await tapped;
    return answer;
  });
  await phone.sync();
  assert.notEqual(tapped, null, `no request went to ${path}`);
  phone.setFetch(fetch);
}

async function names(phone: Phone): Promise<string[]> {
  return (await phone.store.rows.lists.list()).map((row) => row.name);
}

for (const path of [SYNC_PATHS.pull, SYNC_PATHS.push]) {
  describe(`a write while ${path} is on the wire`, () => {
    it('keeps a list that was created, and brings it to the other device', async () => {
      const [phone, laptop] = [await newPhone(server), await newPhone(server)];
      await phone.store.rows.lists.put(list('a', 'Before'));
      await syncWithTap({ phone, path, tap: () => phone.store.rows.lists.put(list('b', 'During')) });
      assert.deepEqual(await names(phone), ['Before', 'During']);
      await phone.sync();
      await laptop.sync();
      assert.deepEqual(await names(laptop), ['Before', 'During']);
    });

    it('keeps a rename, and brings it to the other device', async () => {
      const [phone, laptop] = [await newPhone(server), await newPhone(server)];
      await phone.store.rows.lists.put(list('a', 'Old name'));
      await syncWithTap({ phone, path, tap: () => phone.store.rows.lists.put(list('a', 'New name')) });
      assert.deepEqual(await names(phone), ['New name']);
      await phone.sync();
      await laptop.sync();
      assert.deepEqual(await names(laptop), ['New name']);
    });

    it('keeps a deletion', async () => {
      const [phone, laptop] = [await newPhone(server), await newPhone(server)];
      await phone.store.rows.lists.put(list('a', 'Gone soon'));
      await syncWithTap({ phone, path, tap: () => phone.store.rows.lists.remove('a') });
      assert.deepEqual(await names(phone), []);
      await phone.sync();
      await laptop.sync();
      assert.deepEqual(await names(laptop), []);
      assert.deepEqual(server.live(4), []);
    });
  });
}

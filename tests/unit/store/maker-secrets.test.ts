/**
 * The course that is being made never leaves this device or this reader. The keys to models have the same tests in
 * tests/unit/ai/gate-secrets.test.ts: the maker holds none.
 *
 * WHEN A TEST HERE FAILS, SOMEBODY HAS ADDED THE RUN TO SOMETHING. The wish in it can be private. It lies in `kv`,
 * beside values that other code copies, so each way out is looked at as a whole: for the texts, and not for the names
 * of fields.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { setErrorReporter } from '#app/lib/report-error';
import { KenningDb } from '#app/lib/store/db';
import { exportFile } from '#app/lib/store/device-files';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { emptyDatabase } from '#app/lib/store/left-over';
import { HIDDEN_KV, MAKER_KEYS, REMOVED_KV } from '#app/lib/store/maker-keys';
import { makerStore } from '#app/lib/store/maker-store';
import type { KvValues } from '#app/lib/store/ports';
import { SYNC_PATHS } from '#app/lib/sync/wire';
import { newState, WISH } from '../own-course/fixtures';
import { FakeServer } from '../sync/fake-server';
import { ME, newDevice, newPhone, type Phone } from '../sync/phone';
import { confirmedClock, countingFold, list, NOW } from './fixtures';

const WISH_TEXT = 'the planted wish of a reader';
const ANSWER = 'the planted answer of a model';
const PLANTED = [WISH_TEXT, ANSWER];
const RUN = newState({ wish: { ...WISH, request: WISH_TEXT }, answers: { plan: ANSWER } });
/** Something that has to be there, so that a test cannot pass because it looked at nothing. */
const WORD = 'a list of the reader';

let server: FakeServer;
let phone: Phone;
/** What the page said about its errors. */
let reports: string[];

beforeEach(async () => {
  reports = [];
  setErrorReporter((cause, context) => reports.push([String(cause), cause instanceof Error ? cause.stack : '', JSON.stringify(context)].join(' ')));
  server = new FakeServer();
  phone = await newPhone(server);
  await phone.store.rows.lists.put(list('l1', WORD));
  await plant(phone.name);
});

afterEach(() => {
  assertNothingPlanted(reports.join(' '));
  setErrorReporter(null);
});

async function plant(name: string): Promise<void> {
  await makerStore(name).writeRun(RUN);
}

/** Every row of every table, also those that no port shows. */
async function everythingIn(name: string): Promise<string> {
  const db = new KenningDb({ name });
  try {
    return JSON.stringify(await Promise.all(db.tables.map((table) => table.toArray())));
  } finally {
    db.close();
  }
}

function assertNothingPlanted(text: string): void {
  for (const secret of [...PLANTED, ...Object.values(MAKER_KEYS)]) assert.equal(text.includes(secret), false, `"${secret}" is in it`);
}

/** Fails to compile when one of the two becomes a value that every screen can read. */
const NOT_AMONG_THE_VALUES: Extract<keyof KvValues, (typeof MAKER_KEYS)[keyof typeof MAKER_KEYS]> extends never ? true : false = true;

describe('the run of the maker', () => {
  it('lies in the database of the reader, or the tests below prove nothing', async () => {
    const text = await everythingIn(phone.name);
    for (const secret of [...PLANTED, WORD]) assert.equal(text.includes(secret), true, secret);
    assert.deepEqual(await makerStore(phone.name).readRun(), RUN);
    assert.equal(NOT_AMONG_THE_VALUES, true);
  });

  it('is in no export file', async () => {
    const saved: string[] = [];
    await exportFile({ source: phone, now: () => NOW, save: ({ text }) => saved.push(text) });
    assert.match(saved.join(''), new RegExp(WORD));
    assertNothingPlanted(saved.join(''));
  });

  it('is in nothing that goes to the server', async () => {
    const sent: string[] = [];
    phone.setFetch(async (input, init) => {
      sent.push(String(input), JSON.stringify([...new Headers(init?.headers)]), await new Response(init?.body).text());
      return server.fetch(input, init);
    });
    await phone.sync();
    assert.equal(server.count(SYNC_PATHS.push), 1);
    assert.match(sent.join(' '), new RegExp(WORD));
    assertNothingPlanted(sent.join(' '));
  });

  it('is gone from the words that are left over when an account ends, and never reaches the next one', async () => {
    await phone.store.device.detach();
    const left = await everythingIn(phone.name);
    assert.match(left, new RegExp(WORD));
    assertNothingPlanted(left);

    const next = newDevice();
    await next.store.device.adopt(ME + 1);
    await next.takeIn({ name: phone.name, userId: ME + 1 });
    const taken = await everythingIn(next.name);
    assert.match(taken, new RegExp(WORD));
    assertNothingPlanted(taken);
  });

  it('does not come back there when it was still on its way', async () => {
    await phone.store.device.detach();
    await plant(phone.name);
    assertNothingPlanted(await everythingIn(phone.name));
    assert.equal(await makerStore(phone.name).readRun(), null);
  });

  it('goes when the reader deletes the words of the account', async () => {
    await emptyDatabase(new KenningDb({ name: phone.name }));
    assertNothingPlanted(await everythingIn(phone.name));
  });

  it('goes with an Erase, and one that is still on its way makes no new database', async () => {
    await phone.store.device.erase();
    await assert.rejects(plant(phone.name), { kind: 'closed' });
    assert.equal(await makerStore(phone.name).readRun(), null);
    assert.equal((await indexedDB.databases()).some(({ name }) => name === phone.name), false);
  });

  it('is in no error, also when it cannot be read', async () => {
    const db = new KenningDb({ name: phone.name });
    await db.kv.put({ key: MAKER_KEYS.run, value: `${WISH_TEXT}, cut in the mid` });
    db.close();
    assert.equal(await makerStore(phone.name).readRun(), null, 'an error would quote the text');
    await db.open();
    await db.kv.put({ key: MAKER_KEYS.run, value: JSON.stringify({ ...RUN, version: 99 }) });
    db.close();
    assert.equal(await makerStore(phone.name).readRun(), null);
  });

  it('stays with its reader through a new start', async () => {
    createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: phone.name });
    assert.deepEqual(await makerStore(phone.name).readRun(), RUN);
  });
});

describe('what the first builds of course mode kept', () => {
  it('is deleted at the next start, the key to OpenRouter with it, and the run stays', async () => {
    const db = new KenningDb({ name: phone.name });
    const old = [HIDDEN_KV.oldKey, ...REMOVED_KV];
    await db.kv.bulkPut(old.map((key) => ({ key, value: 'planted-key-0123456789' })));
    db.close();

    const { store } = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: phone.name });
    await store.rows.lists.list();

    const text = await everythingIn(phone.name);
    for (const gone of ['planted-key-0123456789', ...old]) assert.equal(text.includes(gone), false, gone);
    assert.deepEqual(await makerStore(phone.name).readRun(), RUN);
  });
});

/** The values of the model layer on this device: what a screen may read, what it must never find, and what goes. */
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { keyName } from '#app/lib/ai/model/gate-rpc';
import type { Connection } from '#app/lib/ai/model/port';
import { KenningDb } from '#app/lib/store/db';
import { createStore } from '#app/lib/store/dexie-store';
import { letGo } from '#app/lib/store/left-over';
import { HIDDEN_KV, REMOVED_KV } from '#app/lib/store/maker-keys';
import { forgetOldAiValues } from '#app/lib/store/old-ai-values';
import type { KvValues, Store } from '#app/lib/store/ports';
import { rowSchemas } from '#app/lib/store/row-schemas';
import { checkRows } from '#app/middleware/sync/push-body';
import { confirmedClock, countingFold, document, learnerItem } from './fixtures';

const HOME: Connection = {
  id: 'home',
  provider: 'ollama',
  protocol: 'chat-completions',
  place: 'this-computer',
  baseUrl: 'http://localhost:11434/v1',
  target: 'loopback:11434',
  label: 'Ollama on this computer',
  addedAt: 1,
};

/** Fails to compile when a hidden value becomes one that every screen can read. */
type Hidden = (typeof HIDDEN_KV)[keyof typeof HIDDEN_KV];
const NOT_AMONG_THE_VALUES: Extract<keyof KvValues, Hidden> extends never ? true : false = true;

let store: Store;
let db: KenningDb;
let count = 0;

beforeEach(() => {
  count += 1;
  const name = `ai-values-${count}`;
  store = createStore({ fold: countingFold, clock: confirmedClock(), name });
  db = new KenningDb({ name });
});

const keysOfDb = async (): Promise<string[]> => db.kv.toCollection().primaryKeys();

describe('the values of the model layer', () => {
  it('come back as they were written', async () => {
    await store.kv.set('aiConnections', [HOME]);
    await store.kv.set('aiRoles', { tutor: { connectionId: 'home', model: 'gemma4:e4b' }, fast: null, advanced: null });
    assert.deepEqual(await store.kv.get('aiConnections'), [HOME]);
    assert.equal((await store.kv.get('aiRoles'))?.tutor?.model, 'gemma4:e4b');
  });

  it('count as never set when they name a provider or an address that this build does not know', async () => {
    for (const wrong of [{ provider: 'new-one' }, { target: 'https://evil.com https://more.com' }, { target: 'loopback:0' }]) {
      await db.kv.put({ key: 'aiConnections', value: [{ ...HOME, ...wrong }] });
      assert.equal(await store.kv.get('aiConnections'), undefined, JSON.stringify(wrong));
    }
  });

  it('hold no key, no wish and no talk', () => {
    assert.equal(NOT_AMONG_THE_VALUES, true);
  });
});

describe('forgetting the values of the first builds', () => {
  it('deletes the old choices and the old key, and nothing else', async () => {
    await store.kv.set('aiStay', false);
    const old = [...REMOVED_KV, HIDDEN_KV.oldKey];
    await db.kv.bulkPut([...old, keyName('home'), HIDDEN_KV.makerRun].map((key) => ({ key, value: 'x' })));
    await forgetOldAiValues(db);
    const left = await keysOfDb();
    assert.deepEqual(old.filter((key) => left.includes(key)), []);
    for (const key of ['deviceId', 'aiStay', keyName('home'), HIDDEN_KV.makerRun]) assert.ok(left.includes(key), key);
    // A second start finds nothing to do.
    await forgetOldAiValues(db);
    assert.deepEqual(await keysOfDb(), left);
  });
});

describe('words that are left over', () => {
  it('keep no key of any connection, no run and no talk', async () => {
    const hidden = [keyName('home'), keyName('second'), HIDDEN_KV.makerRun, HIDDEN_KV.tutorDraft, HIDDEN_KV.oldKey];
    await db.kv.bulkPut(hidden.map((key) => ({ key, value: 'planted' })));
    await letGo(db);
    const left = await keysOfDb();
    assert.deepEqual(hidden.filter((key) => left.includes(key)), []);
    assert.ok(left.includes('deviceId'));
  });
});

describe('the rows of the tutor', () => {
  const note = document('note', { kind: 'tutor-note', body: { schema: 1 } });
  const item = { ...learnerItem('i:tr:de:kapı', 'tr'), source: 'tutor' } as const;

  it('are rows to the device and to the server', () => {
    assert.deepEqual([rowSchemas.documents.safeParse(note).success, rowSchemas.items.safeParse(item).success], [true, true]);
    const sent = [{ c: 'documents', row: note }, { c: 'items', row: item }] as const;
    const wire = sent.map(({ c, row: { id, ...payload } }) => ({ c, id, l: 1, d: 'phone', u: 1, del: false, p: payload }));
    assert.deepEqual(checkRows(wire).rejected, []);
  });
});

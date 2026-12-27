/**
 * The keys of the learner's model connections never leave their gate, this device or this reader.
 *
 * WHEN A TEST HERE FAILS, SOMEBODY HAS OPENED A WAY OUT FOR A KEY. A key opens an account that costs the learner
 * money. So every way out is looked at as a whole, for the text of the key and not for the names of fields.
 * tests/unit/store/maker-secrets.test.ts does the same for the course that is being made.
 */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';

import { linkGate, type GatedConnection } from '#app/lib/ai/model/gate-link';
import type { WireAdapter } from '#app/lib/ai/model/adapters/wire';
import type { MakeAdapter } from '#app/lib/ai/model/gate-host';
import { KEY_PREFIX, keyName, type GateTarget } from '#app/lib/ai/model/gate-rpc';
import { setErrorReporter } from '#app/lib/report-error';
import { KenningDb } from '#app/lib/store/db';
import { exportFile } from '#app/lib/store/device-files';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { forgetAllKeys, keyStore } from '#app/lib/store/key-store';
import { emptyDatabase } from '#app/lib/store/left-over';
import type { KvValues } from '#app/lib/store/ports';
import { SYNC_PATHS } from '#app/lib/sync/wire';
import { FakeServer } from '../sync/fake-server';
import { ME, newDevice, newPhone, type Phone } from '../sync/phone';
import { confirmedClock, countingFold, list, NOW } from '../store/fixtures';
import { ASK, channelTo, fakeAdapter, GOOD_CHECK, infoOf, inTheCloud, unanswered } from './gate-fakes';

const KEY = 'planted-key-0123456789';
const VERIFIER = 'planted-verifier-987654';
const CODE = 'planted-code-555';
const PLANTED = [KEY, VERIFIER, CODE];
/** Something that has to be there, so that a test cannot pass because it looked at nothing. */
const WORD = 'a list of the learner';
const TARGET: GateTarget = 'openrouter';
const CONNECTION: GatedConnection = { id: 'c1', provider: 'openrouter', baseUrl: 'https://openrouter.ai/api/v1', target: TARGET };
const { stream: _stream, ...REQUEST } = ASK;

let server: FakeServer;
let phone: Phone;
/** What the page said about its errors, and what anybody wrote to the console. */
let said: string[];

beforeEach(async () => {
  said = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const) mock.method(console, name, (...parts: unknown[]) => void said.push(inspect(parts, { depth: 9 })));
  setErrorReporter((cause, context) => said.push(inspect([cause, context], { depth: 9 })));
  server = new FakeServer();
  phone = await newPhone(server);
  await phone.store.rows.lists.put(list('l1', WORD));
});

afterEach(() => {
  mock.restoreAll();
  setErrorReporter(null);
  assertNothingPlanted(said.join(' '));
});

const kept = (database: string) => keyStore({ database, target: TARGET });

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
  for (const secret of [...PLANTED, KEY_PREFIX]) assert.equal(text.includes(secret), false, `"${secret}" is in it`);
}

/** The gate of this phone, with its key store in the real database. */
function openGate(answers: Partial<WireAdapter> = {}) {
  return openGateWith({ makeAdapter: fakeAdapter(answers).makeAdapter, send: () => Promise.resolve(Response.json({ key: KEY })) });
}

function openGateWith({ makeAdapter, send }: { makeAdapter: MakeAdapter; send: typeof fetch }) {
  const { openChannel, channels } = channelTo({ keysIn: (database) => kept(database), makeAdapter, send });
  const gate = linkGate({ connection: CONNECTION, database: phone.name, openChannel });
  return { gate, events: () => channels.flatMap(({ events }) => events) };
}

/** Fails to compile when the name of a kept key becomes a value that every screen can read. */
const NOT_AMONG_THE_VALUES: Extract<keyof KvValues, `${typeof KEY_PREFIX}${string}`> extends never ? true : false = true;

describe('a key', () => {
  it('lies in the database of the learner, or the tests below prove nothing', async () => {
    const { gate } = openGate();
    assert.deepEqual(await gate.giveKey(KEY, { stay: true }), GOOD_CHECK);
    const text = await everythingIn(phone.name);
    for (const there of [KEY, keyName('c1'), WORD]) assert.ok(text.includes(there), there);
    assert.equal(await kept(phone.name).read('c1'), KEY);
    assert.equal(NOT_AMONG_THE_VALUES, true);
  });

  it('goes in through every command and comes out in no event', async () => {
    const { gate, events } = openGate();
    await gate.giveKey(KEY, { stay: true });
    await gate.ask(infoOf('m'), { ...REQUEST, onDelta: () => {} });
    gate.setStay(false);
    gate.setStay(true);
    await gate.finishSignIn({ code: CODE, verifier: VERIFIER }, { stay: true });
    assert.equal(await kept(phone.name).read('c1'), KEY, 'the exchange gave no key');
    await gate.forget();
    const heard = events();
    assert.deepEqual(new Set(heard.map(({ type }) => type)), new Set(['state', 'checked', 'answer']));
    assertNothingPlanted(JSON.stringify(heard));
  });

  it('is in no event when the adapter breaks with the key in its error', async () => {
    const broken = () => Promise.reject(new Error(`header "Bearer ${KEY}" is not allowed`));
    const { gate, events } = openGate({ check: broken, ask: broken });
    assert.deepEqual(await gate.giveKey(KEY, { stay: true }), { ok: false, problem: 'failed' });
    assert.deepEqual(await gate.ask(infoOf('m'), REQUEST), { ...unanswered('failed'), mayHaveRun: true });
    assertNothingPlanted(JSON.stringify(events()));
  });

  it('is in no event when the provider writes it back', async () => {
    const quoted = JSON.stringify({ error: { message: `Incorrect key: ${KEY}`, code: KEY, metadata: { raw: KEY } } });
    for (const status of [200, 400, 401, 402, 403, 404, 429, 500]) {
      const sent: string[] = [];
      const { gate, events } = openGateWith({
        makeAdapter: inTheCloud,
        send: (_input, init) => {
          sent.push(new Headers(init?.headers).get('Authorization') ?? '');
          return Promise.resolve(new Response(quoted, { status, statusText: KEY, headers: { 'Content-Type': 'application/json' } }));
        },
      });
      assert.equal((await gate.giveKey(KEY, { stay: true })).ok, false, String(status));
      assert.equal((await gate.ask(infoOf('m'), REQUEST)).ok, false, String(status));
      assert.ok(sent.includes(`Bearer ${KEY}`), String(status));
      assertNothingPlanted(JSON.stringify(events()));
      gate.stop();
    }
  });

  it('is in no export file', async () => {
    await openGate().gate.giveKey(KEY, { stay: true });
    const saved: string[] = [];
    await exportFile({ source: phone, now: () => NOW, save: ({ text }) => saved.push(text) });
    assert.match(saved.join(''), new RegExp(WORD));
    assertNothingPlanted(saved.join(''));
  });

  it('is in nothing that goes to the server', async () => {
    await openGate().gate.giveKey(KEY, { stay: true });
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
    const { gate } = openGate();
    await gate.giveKey(KEY, { stay: true });
    await phone.store.device.detach();
    const left = await everythingIn(phone.name);
    assert.match(left, new RegExp(WORD));
    assertNothingPlanted(left);

    const next = newDevice();
    await next.store.device.adopt(ME + 1);
    await next.takeIn({ name: phone.name, userId: ME + 1 });
    assertNothingPlanted(await everythingIn(next.name));

    // The gate is still open and has the key in its memory. It must not write it there again.
    gate.setStay(true);
    await gate.check();
    assert.deepEqual([gate.state()?.hasKey, gate.state()?.isKept], [true, false]);
    assertNothingPlanted(await everythingIn(phone.name));
  });

  it('is gone after "Disconnect"', async () => {
    const { gate } = openGate();
    await gate.giveKey(KEY, { stay: true });
    await gate.forget();
    assertNothingPlanted(await everythingIn(phone.name));
    assert.equal(gate.state()?.hasKey, false);
  });

  it('is gone after a sign-out, together with the key of a connection that nobody knows any more', async () => {
    await openGate().gate.giveKey(KEY, { stay: true });
    await kept(phone.name).write('lost', KEY);
    await forgetAllKeys(phone.name);
    const text = await everythingIn(phone.name);
    assert.match(text, new RegExp(WORD));
    assertNothingPlanted(text);
  });

  it('is gone when the learner deletes the words of the account', async () => {
    await openGate().gate.giveKey(KEY, { stay: true });
    await emptyDatabase(new KenningDb({ name: phone.name }));
    assertNothingPlanted(await everythingIn(phone.name));
  });

  it('is gone after Erase, and an open gate makes no new database', async () => {
    const { gate } = openGate();
    await gate.giveKey(KEY, { stay: true });
    await phone.store.device.erase();
    assert.deepEqual(await gate.giveKey(KEY, { stay: true }), GOOD_CHECK);
    assert.equal(gate.state()?.isKept, false);
    await gate.forget();
    await forgetAllKeys(phone.name);
    assert.equal(await kept(phone.name).read('c1'), null);
    assert.equal((await indexedDB.databases()).some(({ name }) => name === phone.name), false);
  });

  it('stays with its learner through a new start', async () => {
    await openGate().gate.giveKey(KEY, { stay: true });
    createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: phone.name });
    const { gate } = openGate();
    assert.deepEqual(await gate.check(), GOOD_CHECK);
    assert.deepEqual([gate.state()?.hasKey, gate.state()?.isKept], [true, true]);
  });

  it('is never used for another address than the one it was given for', async () => {
    await kept(phone.name).write('c1', KEY);
    assert.equal(await keyStore({ database: phone.name, target: 'https://evil.example' }).read('c1'), null);
  });

  it('is in no error when what lies there cannot be read', async () => {
    const db = new KenningDb({ name: phone.name });
    for (const value of [`{"key":"${KEY}`, KEY, JSON.stringify({ key: KEY })]) {
      await db.kv.put({ key: keyName('c1'), value });
      assert.equal(await kept(phone.name).read('c1'), null, 'an error would quote the text');
    }
    db.close();
  });
});

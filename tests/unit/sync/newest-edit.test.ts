/**
 * The newest edit wins, whoever made it and however often the others were made.
 *
 * Several devices write at random moments, with clocks that are wrong by up to two years, and some of them
 * are offline for days. One old installed app writes its one document and only counts its edits. At the end
 * every device has to show the write that was the last one on the wall clock.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { JsonObject, JsonValue } from '#app/lib/json';
import { DAY_MS } from '#app/lib/tutor/types';
import { list, NOW } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { newPhone, type Phone } from './phone';

const IDS = ['a', 'b', 'c'] as const;
type Id = (typeof IDS)[number];

/** The same numbers for the same seed, so that a run that fails can be run again. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) % 2_147_483_648;
    return Math.abs(state) / 2_147_483_648;
  };
}

/** The last release on a phone that never updates. It knows only its own document. */
class OldApp {
  readonly #rows = new Map<Id, JsonObject>();
  #version = 0;

  write({ id, name, at, server }: { id: Id; name: string | null; at: number; server: FakeServer }): void {
    const lamport = Number(this.#rows.get(id)?.lamport ?? 0) + 1;
    const stamp = { lamport, deviceId: 'old-app', updatedAt: at, deleted: name === null };
    this.#rows.set(id, { id, name: name ?? '', languagePair: '', ...stamp });
    this.#version += 1;
    const payload: JsonValue = { payload: { snapshot: { lists: [...this.#rows.values()] } } };
    server.oldDocument = { blobVersion: this.#version, payload };
  }
}

async function namesOn(phone: Phone): Promise<(string | null)[]> {
  return Promise.all(IDS.map(async (id) => (await phone.store.rows.lists.get(id))?.name ?? null));
}

interface Run {
  seed: number;
  /** How far the clock of a device may be off. */
  skewDays: number;
}

/** What every device shows at the end, and what was written last. */
async function run({ seed, skewDays }: Run) {
  const random = randomFrom(seed);
  const upTo = (limit: number): number => Math.floor(random() * limit);
  let wall = NOW;
  const server = new FakeServer();
  server.now = () => wall;
  const oldApp = new OldApp();
  const devices: { phone: Phone; time: { now: number }; skew: number }[] = [];
  for (let count = 0; count < 3; count += 1) {
    const skew = Math.round((random() - 0.5) * 2 * skewDays) * DAY_MS;
    const time = { now: wall + skew };
    devices.push({ phone: await newPhone(server, undefined, { time }), time, skew });
  }

  const last = new Map<Id, string | null>();
  for (let step = 0; step < 40; step += 1) {
    wall += 60_000 + upTo(DAY_MS);
    const device = devices[upTo(devices.length)];
    const id = IDS[upTo(IDS.length)];
    if (device === undefined || id === undefined) throw new Error('out of range');
    for (const { time, skew } of devices) time.now = wall + skew;
    const name = random() < 0.2 ? null : `write ${step}`;
    const { lists } = device.phone.store.rows;
    const choice = random();
    if (choice < 0.2) {
      oldApp.write({ id, name, at: wall, server });
      last.set(id, name);
    }
    if (choice >= 0.2 && (name !== null || (await lists.get(id)) !== null)) {
      await (name === null ? lists.remove(id) : lists.put(list(id, name)));
      last.set(id, name);
    }
    if (random() < 0.4) await device.phone.sync();
  }
  for (const { phone } of [...devices, ...devices]) await phone.sync();
  return {
    shown: await Promise.all(devices.map(({ phone }) => namesOn(phone))),
    expected: IDS.map((id) => last.get(id) ?? null),
  };
}

describe('the last write on the wall clock', () => {
  for (const skewDays of [0, 730]) {
    it(`stands on every device, with clocks that are off by up to ${skewDays} days`, async () => {
      for (let seed = 1; seed <= 25; seed += 1) {
        const { shown, expected } = await run({ seed, skewDays });
        for (const names of shown) assert.deepEqual(names, expected, `seed ${seed}`);
      }
    });
  }
});

describe('many small edits', () => {
  it('made offline on Monday do not beat the one of Friday', async () => {
    const server = new FakeServer();
    const [phone, laptop] = [await newPhone(server), await newPhone(server)];
    await phone.store.rows.lists.put(list('a', '1'));
    await phone.sync();
    await laptop.sync();
    for (const name of ['1.', '1..', '1...']) await phone.store.rows.lists.put(list('a', name));
    laptop.time.now = NOW + 4 * DAY_MS;
    await laptop.store.rows.lists.put(list('a', 'Friday'));
    server.now = () => NOW + 5 * DAY_MS;
    for (const device of [laptop, phone]) device.time.now = NOW + 5 * DAY_MS;
    for (const device of [laptop, phone, laptop]) await device.sync();
    for (const device of [laptop, phone]) assert.equal((await device.store.rows.lists.get('a'))?.name, 'Friday');
  });
});

/**
 * A device whose clock is two years ahead. It deletes nothing, and no word leaves practice for two years.
 * The first answer of the server says what time it is.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { foldCard } from '#app/lib/tutor/schedule/fold';
import { DAY_MS, learningDay } from '#app/lib/tutor/types';
import { answer, entry, list, NOW, NOW_S } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { ME, newPhone, type NewDevice } from './phone';

const YEARS = 730 * DAY_MS;
const WORD = 'w:tr:ev:de:r';

function phoneAhead(server: FakeServer, options: NewDevice = {}) {
  return newPhone(server, ME, { time: { now: NOW + YEARS }, ...options });
}

describe('a clock that is two years ahead', () => {
  it('deletes no lookup, before and after the server was heard', async () => {
    const server = new FakeServer();
    const phone = await phoneAhead(server);
    for (let day = 0; day < 5; day += 1) await phone.store.rows.history.put(entry(`h${day}`, NOW - day * DAY_MS));
    await phone.store.rows.history.put(entry('ahead', NOW + YEARS));
    assert.equal((await phone.store.rows.history.list()).length, 6);
    await phone.sync();
    await phone.store.rows.history.put(entry('after', NOW));
    assert.equal((await phone.store.rows.history.list()).length, 7);
    assert.equal(server.live(ME).length, 6);
  });

  it('writes no stamp from the future, which would win over every later edit', async () => {
    const server = new FakeServer();
    const [phone, laptop] = [await phoneAhead(server), await newPhone(server)];
    await phone.store.rows.lists.put(list('a', 'Ahead'));
    await phone.sync();
    assert.equal((await phone.store.rows.lists.get('a'))?.lamport, NOW_S);
    await laptop.sync();
    for (const { time } of [phone, laptop]) time.now += 60_000;
    server.now = () => laptop.time.now;
    await laptop.store.rows.lists.put(list('a', 'A minute later'));
    for (const device of [laptop, phone]) await device.sync();
    assert.equal((await phone.store.rows.lists.get('a'))?.name, 'A minute later');
  });

  it('gives an answer of practice its real day before it leaves the device', async () => {
    const server = new FakeServer();
    const [phone, laptop] = [await phoneAhead(server, { fold: foldCard }), await newPhone(server, ME, { fold: foldCard })];
    const at = NOW + YEARS;
    for (const [index, id] of ['e1', 'e2'].entries()) {
      await phone.store.reviews.append(answer(id, { itemKey: WORD, at: at + index, day: learningDay(at) }));
    }
    for (const device of [phone, laptop]) await device.sync();
    const today = learningDay(NOW);
    for (const { store } of [phone, laptop]) {
      assert.deepEqual((await store.reviews.forItem(WORD)).map((event) => [event.id, event.day]), [['e1', today], ['e2', today]]);
      const card = await store.cards.get(WORD);
      assert.ok(card !== null && card.dueDay >= today && card.dueDay < today + 60, `due on day ${card?.dueDay}, today is ${today}`);
    }
  });

  it('does not take a word out of practice when a newer answer of another device is wrong by years', async () => {
    const server = new FakeServer();
    const [phone, laptop] = [await newPhone(server, ME, { fold: foldCard }), await newPhone(server, ME, { fold: foldCard })];
    await phone.sync();
    const today = learningDay(NOW);
    await phone.store.reviews.append(answer('e1', { itemKey: WORD, at: NOW, day: today }));
    await phone.sync();
    // An older build sends what its clock says.
    const wrong = answer('e2', { itemKey: WORD, at: NOW + YEARS, day: today + 730, rating: 'again', verdict: 'miss' });
    const { id, ...payload } = wrong;
    server.write(ME, [{ c: 'reviews', id, l: 0, d: 'old', u: NOW, del: false, p: payload }]);
    for (const device of [phone, laptop]) await device.sync();
    assert.equal((await laptop.store.reviews.forItem(WORD)).length, 2);
    const cards = await Promise.all([phone, laptop].map(({ store }) => store.cards.get(WORD)));
    assert.deepEqual(cards[0], cards[1]);
    assert.ok((cards[0]?.dueDay ?? Infinity) < today + 30);
  });
});

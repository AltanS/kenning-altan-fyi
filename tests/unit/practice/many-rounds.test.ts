/**
 * A learner who comes back to many due words and takes "A few more" again and again. However many rounds the day
 * has had, there is a plan, both devices have the same, and it costs the same reads to make.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { currentEntry } from '#app/components/practice/session/session-state';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { FakeServer } from '../sync/fake-server';
import { ME, newPhone, type Phone } from '../sync/phone';
import { answer } from '../tutor/events';
import { language, NOW, person, plannerFor, TODAY, word, wordKeyOf } from './helpers';
import { left, names, openPage, solve, type OpenPage } from './session-driver';

const ROUNDS = 24;

async function fill(store: Store, due: number): Promise<void> {
  await store.kv.set('deviceId', 'phone');
  await store.rows.profile.put(person);
  await store.rows.profile.put(language('course'));
  for (let index = 0; index < due; index += 1) {
    const lemma = `kelime${index}`;
    await store.rows.items.put(word(lemma));
    await store.reviews.append(answer({ id: lemma, itemKey: wordKeyOf(lemma), day: TODAY - 30 }));
  }
}

/** Lines of the page, one in five missed at its first try. */
async function walk({ store, page, lines, now }: { store: Store; page: OpenPage; lines: number; now: { at: number } }): Promise<OpenPage> {
  let next = page;
  for (let count = 0; count < lines && currentEntry(next.state) !== null; count += 1) {
    now.at += 1000;
    const isFirstTry = next.state.queue[next.state.index]?.isRepeat !== true;
    next = await solve(store, next, { isMiss: isFirstTry && count % 5 === 1, now: now.at });
  }
  return next;
}

interface Reads {
  log: number;
  due: number;
}

interface Counted {
  store: Store;
  reads: Reads;
}

/** The store, and how often the planner asks it for the log of one item and for the due cards. */
function counted(store: Store): Counted {
  const reads = { log: 0, due: 0 };
  const forItem: Store['reviews']['forItem'] = (itemKey) => {
    reads.log += 1;
    return store.reviews.forItem(itemKey);
  };
  const due: Store['cards']['due'] = (day, limit) => {
    reads.due += 1;
    return store.cards.due(day, limit);
  };
  return { reads, store: { ...store, reviews: { ...store.reviews, forItem }, cards: { ...store.cards, due } } };
}

async function syncBoth(from: Phone, to: Phone): Promise<void> {
  await from.sync();
  await to.sync();
}

async function cost(store: Store, now: number) {
  const { store: watched, reads } = counted(store);
  const today = await plannerFor(watched).planToday(now);
  return { today, reads };
}

describe(`${ROUNDS} rounds on one day`, () => {
  it('always have a plan, and the last one costs no more reads than the third', async () => {
    const now = { at: NOW };
    const store = createMemoryStore({ fold: foldCard, now: () => now.at });
    await fill(store, 300);
    const costs: Reads[] = [];
    for (let round = 1; round <= ROUNDS; round += 1) {
      const { today, reads } = await cost(store, now.at);
      assert.ok(today.full.steps.length > 0, `round ${round} has no plan`);
      costs.push(reads);
      const page = await openPage(store, { now: now.at, request: { kind: 'plan', isShort: true } });
      await walk({ store, page, lines: Number.POSITIVE_INFINITY, now });
    }
    const [third, last] = [costs[2], costs.at(-1)];
    assert.ok(third && last);
    // One read of the due cards for the day as it stands, one for the round that runs.
    assert.ok(costs.every(({ due }) => due <= 2), JSON.stringify(costs.map(({ due }) => due)));
    assert.ok(last.log <= third.log + 10, `${third.log} reads of a log in round 3, ${last.log} in round ${ROUNDS}`);
    assert.equal((await plannerFor(store).planToday(now.at)).card.state, 'done');
  });

  it('taken in turns on two devices, past 100 answers, agree at every stop', async () => {
    const server = new FakeServer();
    const phones = [await newPhone(server, ME, { fold: foldCard }), await newPhone(server, ME, { fold: foldCard })] as const;
    await fill(phones[0].store, 120);
    await syncBoth(...phones);
    const now = { at: NOW };
    let answers = 0;
    for (let round = 1; answers < 100 || round <= 8; round += 1) {
      // The device changes in the middle of each round, and the next round begins where this one ended.
      let [mine, other] = round % 2 === 0 ? [phones[1], phones[0]] : phones;
      let page = await openPage(mine.store, { now: now.at });
      assert.ok(page.state.queue.length > 0, `round ${round} has no plan`);
      for (let line = 0; currentEntry(page.state) !== null; line += 1) {
        answers += 1;
        page = await walk({ store: mine.store, page, lines: 1, now });
        await syncBoth(mine, other);
        const elsewhere = await openPage(other.store, { now: now.at });
        if (currentEntry(page.state) === null) break;
        assert.deepEqual(names(elsewhere.started.queue), left(page), `round ${round}, after line ${line + 1}`);
        if (line % 4 !== 3) continue;
        [mine, other] = [other, mine];
        page = elsewhere;
      }
      const states = await Promise.all(phones.map(async ({ store }) => (await plannerFor(store).planToday(now.at)).card.state));
      assert.deepEqual(states, ['done', 'done'], `after round ${round}`);
    }
  });
});

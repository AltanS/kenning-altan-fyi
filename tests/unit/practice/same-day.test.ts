/**
 * One account, two devices: what is left of a day follows from what travels, and from nothing that one device
 * wrote down for itself. Each case is from the walk that found it, with the real planner and the real store.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { stripOf } from '#app/lib/page/strip';
import type { Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { FakeServer } from '../sync/fake-server';
import { ME, newPhone, type Phone } from '../sync/phone';
import { answer } from '../tutor/events';
import { language, NOW, person, TODAY, word, wordKeyOf } from './helpers';
import { finish, hasAnswer, openPage, planPage, solve, type OpenPage } from './session-driver';

const DUE = ['durak', 'kitap', 'pencere', 'okul', 'ev'];

async function fill(store: Store, { source = 'course', due = DUE, fresh = ['yeni', 'eski'] }: { source?: 'own' | 'course'; due?: readonly string[]; fresh?: readonly string[] } = {}): Promise<void> {
  await store.rows.profile.put(person);
  await store.rows.profile.put(language(source));
  for (const lemma of [...due, ...fresh]) await store.rows.items.put(word(lemma));
  for (const lemma of due) await store.reviews.append(answer({ id: lemma, itemKey: wordKeyOf(lemma), day: TODAY - 4 }));
}

async function twoDevices(options: Parameters<typeof fill>[1] = {}): Promise<{ a: Phone; b: Phone; sync: () => Promise<void> }> {
  const server = new FakeServer();
  const [a, b] = [await newPhone(server, ME, { fold: foldCard }), await newPhone(server, ME, { fold: foldCard })];
  const sync = async (): Promise<void> => {
    for (const device of [a, b, a]) await device.sync();
  };
  await fill(a.store, options);
  await sync();
  return { a, b, sync };
}

/** What both the page of the day and the line on the translate page say. */
async function dayOn({ store }: Phone) {
  const { today } = await planPage(store);
  const items = (await store.rows.items.list()).map((item) => ({ addedAt: item.addedAt }));
  const strip = stripOf({ today, isOff: false, hiddenDay: null, items, now: NOW });
  return { state: today.card.state, steps: today.full.steps.map((step) => JSON.stringify(step)), strip: strip?.full.steps ?? null };
}

/** Some lines of the page, the first line that asks something right and the second one "Show me". */
async function stopAfter(store: Store, count: number): Promise<OpenPage> {
  let page = await openPage(store);
  let asked = 0;
  for (let line = 0; line < count && page.state.queue[page.state.index] !== undefined; line += 1) {
    const entry = page.state.queue[page.state.index];
    const isMiss = entry !== undefined && hasAnswer(entry) && (asked += 1) % 2 === 0;
    page = await solve(store, page, { isMiss });
  }
  return page;
}

const linesLeft = ({ state }: OpenPage): number => state.queue.length - state.index;

describe('a day with a miss that was stopped on A and finished on B (fault 1)', () => {
  it('is done on A too', async () => {
    const { a, b, sync } = await twoDevices();
    await stopAfter(a.store, 3);
    await sync();
    await finish(b.store, await openPage(b.store));
    await sync();
    const [onA, onB] = [await dayOn(a), await dayOn(b)];
    assert.equal(onB.state, 'done');
    assert.deepEqual(onA, onB);
  });

  it('has the same rest on both, wherever it stopped, with the second try of the miss', async () => {
    for (const source of ['own', 'course'] as const) {
      const whole = linesLeft(await openPage((await twoDevices({ source })).a.store));
      for (let count = 1; count <= whole + 1; count += 1) {
        const { a, b, sync } = await twoDevices({ source });
        const stopped = await stopAfter(a.store, count);
        await sync();
        const [onA, onB] = [await dayOn(a), await dayOn(b)];
        assert.deepEqual(onB, onA, `${source}, stopped after ${count}`);
        if (linesLeft(stopped) > 0) assert.equal(onA.steps.length, linesLeft(stopped), `${source}, ${count}`);
        else assert.equal(onA.state, 'done', `${source}, ${count}`);
      }
    }
  });
});

describe('a line without a grade (fault 2)', () => {
  it('is behind the learner on both devices', async () => {
    const { a, b, sync } = await twoDevices({ source: 'own', due: [], fresh: ['yeni'] });
    const page = await openPage(a.store);
    assert.deepEqual([page.started.queue.length, page.started.queue[0]?.task.kind], [2, 'meet']);
    await solve(a.store, page);
    await sync();
    const onA = await dayOn(a);
    assert.deepEqual([onA.state, onA.steps.length], ['started', 1]);
    assert.deepEqual(await dayOn(b), onA);
  });
});

describe('"Only a few minutes" that was stopped', () => {
  it('leaves the short rest on both devices, not the long one', async () => {
    const { a, b, sync } = await twoDevices({ due: Array.from({ length: 14 }, (_, index) => `kelime${index}`) });
    const short = await openPage(a.store, { request: { kind: 'plan', isShort: true } });
    const after = await solve(a.store, short);
    await sync();
    const onA = await dayOn(a);
    assert.equal(onA.steps.length, linesLeft(after));
    assert.deepEqual(await dayOn(b), onA);
  });
});

describe('words that only the other device knew', () => {
  it('are never called done while they are due and unseen', async () => {
    const { a, b, sync } = await twoDevices({ source: 'own', fresh: [] });
    await a.store.rows.items.put(word('gizli'));
    await a.store.reviews.append(answer({ id: 'gizli', itemKey: wordKeyOf('gizli'), day: TODAY - 4 }));
    await finish(b.store, await openPage(b.store));
    await sync();
    for (const device of [a, b]) {
      const { state, steps } = await dayOn(device);
      assert.deepEqual([state, steps], ['started', [JSON.stringify({ kind: 'review-word', itemKey: wordKeyOf('gizli') })]]);
    }
  });
});

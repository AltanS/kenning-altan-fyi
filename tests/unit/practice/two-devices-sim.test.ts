/**
 * Random days, stopped before every line: what a device that only has the synced rows leaves of the day is what the
 * device in the middle of its session has left, line by line. A miss stands for "Show me" too, it writes the same.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { coursePackOf, type LanguageContent } from '#app/components/practice/content/language-content';
import { currentEntry } from '#app/components/practice/session/session-state';
import { learnWord } from '#app/lib/page/record';
import { createSeededRandom } from '#app/lib/tutor/plan/random';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { NOW, person, plannerFor } from './helpers';
import { concepts, realContent } from './real-content';
import { left, openPage, solve, type OpenPage } from './session-driver';

const DAY = 86_400_000;
const RUNS = 3;
const DAYS = 9;
/** Far fewer than the walk makes, so that a walk that stops early fails. */
const MIN_STOPS = 300;

interface World {
  store: Store;
  content: LanguageContent;
  random: () => number;
  now: number;
}

/** A new word, or one time in four one that was looked up before. */
async function lookUp(world: World): Promise<void> {
  const known = await world.store.rows.items.list();
  const again = world.random() < 0.25 ? known[Math.floor(world.random() * known.length)] : undefined;
  const lemma = again?.lemma ?? concepts[Math.floor(world.random() * concepts.length)]?.words.de?.lemma ?? 'Haus';
  const asked = { lang: 'de', lemma, glossLang: 'en', gloss: lemma, glossSource: 'guess', conceptId: null } as const;
  await learnWord(world.store, { word: asked, source: 'looked-up', entryId: null, context: null, now: world.now });
}

async function begin(run: number): Promise<World> {
  const world: World = { content: realContent('de'), random: createSeededRandom(run), now: NOW, store: createMemoryStore({ fold: foldCard, now: () => world.now }) };
  await world.store.kv.set('deviceId', 'phone');
  await world.store.rows.profile.put({ ...person, activeLang: 'de' });
  if (run % 3 !== 0) await world.store.rows.profile.put({ id: 'de', kind: 'language', glossLang: 'en', size: 'normal', source: 'course', startUnit: 'de.a1.01' });
  return world;
}

/** The next line is done, missed one time in four at its first try. */
async function step(world: World, page: OpenPage): Promise<OpenPage> {
  world.now += 1000;
  const isFirstTry = page.state.queue[page.state.index]?.isRepeat !== true;
  return solve(world.store, page, { isMiss: isFirstTry && world.random() < 0.25, now: world.now });
}

/** A unit practised by hand, before the plan of the day. */
async function practiseUnit(world: World): Promise<void> {
  const unit = coursePackOf(world.content)?.units[0];
  assert.ok(unit);
  let page = await openPage(world.store, { from: world.content, now: world.now, request: { kind: 'unit', unitId: unit.id } });
  while (currentEntry(page.state) !== null) page = await step(world, page);
}

const sorted = (lines: readonly string[]): string[] => lines.map((line) => line.replace(/,"exerciseId":"[^"]*"/u, '')).toSorted();

/** What the other device would offer now. */
async function elsewhere(world: World): Promise<{ state: string; rest: string[] }> {
  const today = await plannerFor(world.store, world.content).planToday(world.now);
  const rest = today.full.steps.map((line, index) => `${JSON.stringify(line)} ${today.resumed?.isRepeat[index] ?? false}`);
  return { state: today.card.state, rest };
}

const tally = { stops: 0, agree: 0, days: 0, done: 0, more: 0 };

/** One round, from its first line to its last. `isStarted` says whether the card of the other device can say so. */
async function walkRound(world: World, { isStarted }: { isStarted: boolean }): Promise<boolean> {
  const request = { kind: 'plan', isShort: world.random() < 0.2 } as const;
  let page = await openPage(world.store, { from: world.content, now: world.now, request });
  if (page.state.queue.length === 0) return false;
  const reloads = world.random() < 0.5;
  for (let line = 0; currentEntry(page.state) !== null; line += 1) {
    if (line > 0) {
      const other = await elsewhere(world);
      tally.stops += 1;
      if (JSON.stringify(sorted(other.rest)) === JSON.stringify(sorted(left(page))) && (!isStarted || other.state === 'started')) tally.agree += 1;
      if (reloads && world.random() < 0.3) page = await openPage(world.store, { from: world.content, now: world.now });
    }
    if (currentEntry(page.state) === null) break;
    // A word looked up in the middle of a round, after its first line.
    if (line > 0 && world.random() < 0.08) {
      // The driver dates its events a tick each after the clock, so this is well past the last of them.
      world.now += 100_000;
      await lookUp(world);
    }
    page = await step(world, page);
  }
  tally.days += 1;
  if ((await elsewhere(world)).state === 'done') tally.done += 1;
  return true;
}

/** The plan of the day, and sometimes "A few more" once or twice. */
async function walkDay(world: World): Promise<void> {
  for (let count = Math.floor(world.random() * 3); count > 0; count -= 1) await lookUp(world);
  const isByHand = world.random() < 0.15;
  if (isByHand) await practiseUnit(world);
  if (!(await walkRound(world, { isStarted: !isByHand }))) return;
  for (let more = Math.floor(world.random() * 4) - 1; more > 0; more -= 1) {
    world.now += 1000;
    // Another round counts as done, so its card does not say "started".
    if (await walkRound(world, { isStarted: false })) tally.more += 1;
  }
}

describe('two devices, stopped before every line', () => {
  it('leave the same of every day', async (test) => {
    for (let run = 1; run <= RUNS; run += 1) {
      const world = await begin(run);
      for (let count = 0; count < 3; count += 1) await lookUp(world);
      for (let day = 0; day < DAYS; day += 1) {
        world.now = NOW + day * DAY;
        await walkDay(world);
      }
    }
    test.diagnostic(`${tally.agree} of ${tally.stops} stops agree, ${tally.done} of ${tally.days} finished rounds are done on both, ${tally.more} of them "A few more"`);
    assert.ok(tally.stops > MIN_STOPS && tally.more > 5, `only ${tally.stops} stops and ${tally.more} more rounds`);
    assert.deepEqual({ agree: tally.agree, done: tally.done }, { agree: tally.stops, done: tally.days });
  });
});

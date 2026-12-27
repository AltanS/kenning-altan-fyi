/** The lesson of the week: which lines it has, what it writes into the log, and what it says at the end. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { withOwnCourses } from '#app/components/practice/content/language-content';
import { NO_OWN_COURSES } from '#app/components/practice/own/own-courses';
import { sessionRequest } from '#app/components/practice/session/session-screen';
import type { WrittenLine } from '#app/components/practice/session/written-line';
import { WEEK_SESSION_PATH } from '#app/components/practice/week/paths';
import { readWeekPage, weekFacts, weekOf, weekResults } from '#app/components/practice/week/week-topics';
import type { WeekLesson } from '#app/lib/ai/tutor/contracts';
import { skillKey } from '#app/lib/tutor/types';
import { content, NOW, storeWith, unit } from './helpers';
import { openPage, solve, type OpenPage } from './session-driver';

const [first, second] = [unit(1), unit(2)];
const lesson: WeekLesson = {
  week: 2967,
  lang: 'tr',
  topics: [
    { unitId: first.id, errorTag: null, misses: 4, exerciseIds: [`${first.id}.3`, `${first.id}.1`] },
    { unitId: second.id, errorTag: null, misses: 2, exerciseIds: [`${second.id}.2`] },
  ],
};
const WEEK = { kind: 'week' } as const;
const keyOfUnit = (id: string): string => skillKey('tr', id);

function lineAt(itemKey: string, status: WrittenLine['status']): WrittenLine {
  return { id: `${itemKey} ${status}`, itemKey, status, parts: [], gloss: null, authors: [] };
}

const idsOf = ({ state }: OpenPage): string[] =>
  state.queue.map(({ task, isRepeat }) => {
    if (task.kind === 'topic') return `${task.unit.id} ${task.n}/${task.total}`;
    return task.kind === 'exercise' ? `${task.item.id}${isRepeat ? ' again' : ''}` : task.kind;
  });

describe('the lesson of the week', () => {
  it('is asked for in the address, and is no plan of the day', () => {
    const { searchParams } = new URL(WEEK_SESSION_PATH, 'https://example.org');
    assert.deepEqual(sessionRequest(searchParams), WEEK);
  });

  it('shows each rule in short before its exercises, in the order of the tutor', async () => {
    const page = await openPage(await storeWith({ source: 'course' }), { request: WEEK, week: lesson });
    const expected = [`${first.id} 1/2`, `${first.id}.3`, `${first.id}.1`, `${second.id} 2/2`, `${second.id}.2`];
    assert.deepEqual(idsOf(page), expected);
    assert.equal(page.started.countsForDay, false);
    assert.ok(page.state.queue.every(({ task, reason }) => (reason?.kind === 'week') === (task.kind === 'exercise')));
  });

  it('writes an answer under its rule like every other exercise, and nothing for the card of a rule', async () => {
    const store = await storeWith({ source: 'course' });
    const opened = await openPage(store, { request: WEEK, week: lesson });
    const read = await solve(store, opened);
    assert.deepEqual(await store.reviews.recent(10), []);
    await solve(store, read, { isMiss: true });
    const [event, ...others] = await store.reviews.recent(10);
    assert.equal(others.length, 0);
    assert.ok(event?.kind === 'answer');
    assert.deepEqual(
      [event.itemKey, event.exerciseId, event.verdict, event.retry],
      [keyOfUnit(first.id), `${first.id}.3`, 'miss', false],
    );
  });

  it('brings a miss back once at the end, with another sentence of the rule', async () => {
    const store = await storeWith({ source: 'course' });
    const read = await solve(store, await openPage(store, { request: WEEK, week: lesson }));
    const missed = await solve(store, read, { isMiss: true });
    const last = idsOf(missed).at(-1) ?? '';
    assert.match(last, new RegExp(`^${first.id}\\.\\d+ again$`, 'u'));
    assert.ok(!idsOf(read).includes(last.replace(' again', '')), 'the same exercise comes twice');
  });

  it('is empty when the address is opened in a week without a lesson', async () => {
    const page = await openPage(await storeWith({ source: 'course' }), { request: WEEK, week: null });
    assert.deepEqual(page.state.queue, []);
  });
});

describe('what the plan knows of the week', () => {
  const from = withOwnCourses(content(), NO_OWN_COURSES);
  const read = async (found: WeekLesson | null, closed?: number) => {
    const store = await storeWith({ source: 'course' });
    if (closed !== undefined) await store.kv.set('weekLessonClosed', closed);
    return readWeekPage({ store, readWeek: async () => found, content: from, now: NOW });
  };

  it('is one line until it is closed, and the next week has its own', async () => {
    assert.equal((await read(lesson))?.isClosed, false);
    assert.equal((await read(lesson, lesson.week))?.isClosed, true);
    assert.equal((await read(lesson, lesson.week - 1))?.isClosed, false);
  });

  it('is nothing without enough misses, and nothing for another language', async () => {
    assert.equal(await read(null), null);
    assert.equal(await read({ ...lesson, lang: 'de' }), null);
  });

  it('leaves out a rule that is gone, or has no exercise left', () => {
    const gone = { unitId: 'own:c1:p1', errorTag: null, misses: 3, exerciseIds: ['x'] };
    const bare = { unitId: second.id, errorTag: null, misses: 3, exerciseIds: ['x'] };
    const units = [first, second];
    assert.deepEqual(weekOf({ ...lesson, topics: [gone, ...lesson.topics] }, units)?.topics.length, 2);
    assert.equal(weekOf({ ...lesson, topics: [gone, bare] }, units), null);
  });

  it('counts the exercises and says about how long they take', () => {
    const week = weekOf(lesson, [first, second]);
    assert.ok(week !== null);
    const { count, minutes } = weekFacts(week);
    assert.equal(count, 3);
    assert.ok(minutes >= 1 && minutes <= 3);
  });
});

describe('the end of the week', () => {
  const week = weekOf(lesson, [first, second]);
  const [one, two] = [keyOfUnit(first.id), keyOfUnit(second.id)];

  it('takes the first try of each exercise, and the word of the learner', () => {
    const lines = [
      lineAt(one, 'missed'),
      lineAt(one, 'right'),
      lineAt(two, 'judged'),
      // The second try was good. It does not undo the first one.
      lineAt(one, 'repeat'),
    ];
    const { better, still } = weekResults(week?.topics ?? [], lines);
    assert.deepEqual(
      [still, better].map((results) => results.map(({ unit: { id }, right, total }) => [id, right, total])),
      [[[first.id, 1, 2]], [[second.id, 1, 1]]],
    );
  });

  it('says nothing about a rule whose exercises were all taken out', () => {
    assert.deepEqual(weekResults(week?.topics ?? [], [lineAt(two, 'right')]).still, []);
  });
});

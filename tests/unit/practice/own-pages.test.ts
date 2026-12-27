/** The pages of own courses, their rows in Practice, and an answer that is right language but not what is asked. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { hiddenIn, hideExercise } from '#app/components/practice/own/hide-exercise';
import { openRunOf, savedRunOf, type RunSaid } from '#app/components/practice/own/open-run';
import { readOwnCoursePage } from '#app/components/practice/own/use-own-course';
import { readShelfRows } from '#app/components/practice/own/use-shelf-rows';
import { sessionReducer } from '#app/components/practice/session/session-state';
import { copyOf } from '#app/lib/own-course/copy';
import { courseRowId } from '#app/lib/own-course/course-row';
import { NOT_STARTED } from '#app/lib/own-course/run';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import type { Store } from '#app/lib/store/ports';
import { DAY_MS, skillKey } from '#app/lib/tutor/types';
import { aCourse, aPart, COURSE_ID } from '../own-course/courses';
import { newState, PLAN, WISH } from '../own-course/fixtures';
import { NOW, storeWith } from './helpers';
import { finish, openPage } from './session-driver';

const P1 = ownUnitId(COURSE_ID, 'p1');
const TWO_PARTS = aCourse({ parts: [aPart('p1'), aPart('p2')] });

let store: Store;
let shelf: Shelf;

beforeEach(async () => {
  store = await storeWith();
  shelf = createShelf({ store, now: () => NOW });
});

const save = () => shelf.save({ course: TWO_PARTS, origin: { from: 'made' } });
const openPart = (unitId = P1, now = NOW) => openPage(store, { request: { kind: 'unit', unitId }, now });

/** On two days, which is what the next part waits for. */
async function practiseTwice(unitId = P1): Promise<void> {
  for (const now of [NOW, NOW + DAY_MS]) await finish(store, await openPart(unitId, now), { now });
}

describe('the page of an own course', () => {
  const statesOf = async () => {
    const page = await readOwnCoursePage(store, COURSE_ID);
    return page.state === 'here' ? page.rows.map(({ state }) => state) : page.state;
  };

  it('has every part open from the start, and says where the learner is', async () => {
    await save();
    assert.deepEqual(await statesOf(), ['start', 'later']);
    await finish(store, await openPart());
    assert.deepEqual(await statesOf(), ['now', 'later']);
    await practiseTwice();
    assert.deepEqual(await statesOf(), ['practising', 'now']);
  });

  it('goes on from the part that was opened first, like the plan', async () => {
    await shelf.save({ course: aCourse({ parts: [aPart('p1'), aPart('p2'), aPart('p3')] }), origin: { from: 'made' } });
    await practiseTwice(ownUnitId(COURSE_ID, 'p2'));
    assert.deepEqual(await statesOf(), ['later', 'practising', 'now']);
  });

  it('says that a course is gone, or that this version cannot read it', async () => {
    assert.equal(await statesOf(), 'gone');
    await save();
    const row = await store.rows.documents.get(courseRowId(COURSE_ID));
    assert.ok(row !== null);
    // As a newer version of the app would write it.
    const documents = { ...store.rows.documents, get: async () => ({ ...row, body: { schema: 2 } }) };
    const newer = { ...store, rows: { ...store.rows, documents } };
    assert.deepEqual(await readOwnCoursePage(newer, COURSE_ID), { state: 'unreadable' });
  });
});

describe('the own courses in Practice', () => {
  it('stand there with the part that comes next, those of the chosen language first', async () => {
    await shelf.save({
      course: aCourse({ id: 'b'.repeat(16), lang: 'es', title: 'Por o para' }),
      origin: { from: 'made' },
    });
    await save();
    await practiseTwice();
    const rowsFor = async (lang: 'tr' | 'es') =>
      (await readShelfRows(store, lang)).map(({ title, n, total }) => ({ title, n, total }));
    const [turkish, spanish] = [
      { title: TWO_PARTS.title, n: 2, total: 2 },
      { title: 'Por o para', n: 1, total: 1 },
    ];
    assert.deepEqual(await rowsFor('tr'), [turkish, spanish]);
    assert.deepEqual(await rowsFor('es'), [spanish, turkish]);
  });
});

const saidBy = (patch: Partial<RunSaid>): RunSaid => ({
  status: 'making',
  plan: PLAN,
  wish: WISH,
  parts: [],
  rewrite: null,
  ...patch,
});

describe('a course that is here twice', () => {
  const other = aCourse({ parts: [aPart('p1')] });
  const copyId = copyOf(other).id;
  const originalOn = async (id: string) => {
    const page = await readOwnCoursePage(store, id);
    return page.state === 'here' ? page.original : page.state;
  };

  it('says which one is the copy, on its page and in the list, as long as the other one is here', async () => {
    await save();
    await shelf.save({ course: other, origin: { from: 'file' } });
    assert.deepEqual([await originalOn(COURSE_ID), await originalOn(copyId)], [null, COURSE_ID]);
    const copies = async () => (await readShelfRows(store, 'tr')).filter((row) => row.isCopy).map(({ id }) => id);
    assert.deepEqual(await copies(), [copyId]);
    await shelf.remove(COURSE_ID);
    assert.equal(await originalOn(copyId), null);
    assert.deepEqual(await copies(), []);
  });

  it('keeps the answers of the learner with the one that has the place', async () => {
    await save();
    await finish(store, await openPart());
    await shelf.save({ course: other, origin: { from: 'file' } });
    const states = async (id: string) => {
      const page = await readOwnCoursePage(store, id);
      return page.state === 'here' ? page.rows.map(({ state }) => state) : page.state;
    };
    assert.deepEqual(await states(COURSE_ID), ['now', 'later']);
    assert.deepEqual(await states(copyId), ['start']);
  });
});

describe('the course that is being written', () => {
  const parts = [
    { ...NOT_STARTED, title: 'one', step: 'done' as const },
    { ...NOT_STARTED, title: 'two' },
  ];

  it('is named by its plan, and by the wish before there is one', () => {
    assert.equal(openRunOf(saidBy({})).title, PLAN.title);
    assert.deepEqual(openRunOf(saidBy({ status: 'planning', plan: null })), {
      title: WISH.request,
      state: 'unplanned',
      ready: { done: 0, total: 0 },
    });
  });

  it('counts its parts, but not the one part that is written again', () => {
    assert.deepEqual(openRunOf(saidBy({ parts })).ready, { done: 1, total: 2 });
    const again = openRunOf(saidBy({ parts, rewrite: { courseId: COURSE_ID, partId: 'p1' } }));
    assert.deepEqual(again, { title: PLAN.title, state: 'again', ready: null });
    const rewrite = { course: TWO_PARTS, partId: 'p1', note: null };
    const saved = savedRunOf(newState({ answers: {}, approved: true, rewrite }));
    assert.deepEqual(saved, { title: TWO_PARTS.title, state: 'again', ready: null });
  });

  it('is known after the tab was closed, without a worker', () => {
    const plan = JSON.stringify(PLAN);
    assert.deepEqual(savedRunOf(newState({ answers: {}, approved: false })), {
      title: WISH.request,
      state: 'unplanned',
      ready: null,
    });
    assert.deepEqual(savedRunOf(newState({ answers: { plan }, approved: false })), {
      title: PLAN.title,
      state: 'planned',
      ready: null,
    });
    assert.deepEqual(savedRunOf(newState({ answers: { plan }, approved: true })), {
      title: PLAN.title,
      state: 'stopped',
      ready: null,
    });
    assert.equal(savedRunOf(newState({ answers: { plan, course: '{}' }, approved: true })).state, 'done');
    // A row that a crash cut off is still a run that the learner can open.
    assert.equal(savedRunOf(newState({ answers: { plan: '{"answer":' }, approved: true })).title, WISH.request);
  });
});

describe('an exercise that was hidden on the page of its part', () => {
  it('is not asked, until the learner takes it back', async () => {
    await save();
    const itemKey = skillKey('tr', P1);
    const exerciseId = (await openPart()).started.content.own.units[0]?.items[0]?.id;
    assert.ok(exerciseId !== undefined);
    const undo = await hideExercise(store, { itemKey, exerciseId, now: () => NOW });
    assert.deepEqual(await hiddenIn(store, itemKey), [exerciseId]);
    assert.ok((await openPart()).started.hidden.has(exerciseId));
    await undo();
    assert.deepEqual(await hiddenIn(store, itemKey), []);
  });
});

describe('an answer that is right, but not what is asked', () => {
  it('leaves the one second look for a near answer', async () => {
    await save();
    const { state } = await openPart();
    const other = sessionReducer(state, {
      type: 'nudge',
      reason: { says: { en: 'That is what you saw yourself.', de: '' } },
    });
    assert.notEqual(other.nudge, null);
    assert.equal(other.isNudged, false);
    assert.equal(other.index, state.index);
    assert.equal(sessionReducer(other, { type: 'nudge', reason: 'near' }).isNudged, true);
  });
});

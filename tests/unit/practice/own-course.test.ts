/** A part of an own course in the lesson and in the plan: it is asked, it comes back, and it counts for tomorrow. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { learnerSetup } from '#app/components/practice/learner/learner-setup';
import { ownCourseOf } from '#app/components/practice/own/own-courses';
import { ownPartPath, practisePath, rulePath } from '#app/components/practice/own/paths';
import { itemIdOf, takeOut } from '#app/components/practice/own/take-out';
import { planLineTexts } from '#app/components/practice/plan/plan-lines';
import type { PlanPage } from '#app/components/practice/plan/read-plan';
import type { EndFacts } from '#app/components/practice/session/end-session';
import { setupForTask, type ExerciseTask } from '#app/components/practice/session/task';
import { countSteps } from '#app/components/practice/text/count-text';
import { planHeadline } from '#app/components/practice/text/plan-headline';
import { reasonText } from '#app/components/practice/text/reason-text';
import { ITEMS_PER_PART, type OwnCourse } from '#app/lib/own-course/format';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { ownUnitId } from '#app/lib/own-course/to-unit';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { DAY_MS, partOf, skillKey, type StepReason } from '#app/lib/tutor/types';
import { aCourse, aPart, COURSE_ID } from '../own-course/courses';
import { copy, NOW, storeWith } from './helpers';
import { finish, openPage, planPage, solve, type OpenPage } from './session-driver';

const TITLE = 'Wo etwas ist?';
const P1 = ownUnitId(COURSE_ID, 'p1');
const P2 = ownUnitId(COURSE_ID, 'p2');
const TOMORROW = NOW + DAY_MS;

const course = (fields: Partial<OwnCourse> = {}): OwnCourse =>
  aCourse({ title: TITLE, parts: [aPart('p1'), aPart('p2')], ...fields });

let store: Store;
let shelf: Shelf;

beforeEach(async () => {
  store = await storeWith();
  shelf = createShelf({ store, now: () => NOW });
  await shelf.save({ course: course(), origin: { from: 'made' } });
});

const openPart = (unitId = P1, now = NOW): Promise<OpenPage> =>
  openPage(store, { request: { kind: 'unit', unitId }, now });

/** The rule, two misses, and the rest right. Two of four bring a rule back on the next day. */
async function practiseWithMiss(): Promise<EndFacts> {
  const first = await solve(store, await openPart());
  const second = await solve(store, first, { isMiss: true });
  return finish(store, await solve(store, second, { isMiss: true }));
}

const exercisesOf = ({ state }: OpenPage): ExerciseTask[] =>
  state.queue.flatMap(({ task }) => (task.kind === 'exercise' ? [task] : []));

const newLineOf = (page: PlanPage) =>
  planLineTexts({
    today: page.today,
    newWords: page.newWords,
    units: page.own.units,
    own: page.own,
    explainIn: 'en',
    language: 'Turkish',
    t: copy('practice'),
  }).find(({ part }) => part === 'new');

describe('a part of an own course', () => {
  it('is practised from its rule to its last exercise', async () => {
    const page = await openPart();
    assert.equal(page.state.queue[0]?.task.kind, 'rule');
    assert.ok(exercisesOf(page).length >= 4);
    assert.ok(exercisesOf(page).every(({ unit }) => unit?.id === P1));
  });

  it('counts for tomorrow, and is asked tomorrow', async () => {
    const facts = await practiseWithMiss();
    assert.deepEqual(facts.tomorrow, { words: 0, rules: 1 });
    const { today } = await planPage(store, { now: TOMORROW });
    const due = today.full.steps.filter((step) => partOf(step) === 'bring-back');
    assert.deepEqual([...new Set(due.map(({ itemKey }) => itemKey))], [skillKey('tr', P1)]);
  });

  it('is one rule in the headline of the plan, however many exercises it has', async () => {
    await practiseWithMiss();
    const { today } = await planPage(store, { now: TOMORROW });
    assert.ok(today.full.steps.length > 1);
    assert.equal(planHeadline({ today, uiLanguage: 'en', t: copy('practice') }).title, '1 rule');
  });

  it('is counted by its whole name, also when that looks like the direction of a word', () => {
    const steps = ['p', 'r'].map((partId) => ({
      kind: 'rule' as const,
      itemKey: skillKey('tr', ownUnitId(COURSE_ID, partId)),
      form: 'full' as const,
    }));
    assert.deepEqual(countSteps(steps), { words: 0, rules: 2 });
  });

  it('does not count when the course was deleted', async () => {
    await practiseWithMiss();
    assert.deepEqual((await planPage(store)).dueTomorrow, { words: 0, rules: 1 });
    await shelf.remove(COURSE_ID);
    const page = await planPage(store);
    assert.deepEqual(page.dueTomorrow, { words: 0, rules: 0 });
    assert.equal(page.next, null);
  });

  it('starts no course of ours', async () => {
    await openPart();
    const profile = await store.rows.profile.get('tr');
    assert.equal(profile?.kind === 'language' && profile.source, 'own');
  });

  it('gives a learner without a language the language of the course, so that something plans tomorrow', async () => {
    store = createMemoryStore({ fold: foldCard, now: () => NOW });
    shelf = createShelf({ store, now: () => NOW });
    await store.kv.set('deviceId', 'phone');
    await shelf.save({ course: course(), origin: { from: 'file' } });
    await practiseWithMiss();
    const [profiles, items] = await Promise.all([store.rows.profile.list(), store.rows.items.list()]);
    assert.equal(learnerSetup({ profiles, items, uiLanguage: 'en' }).person?.activeLang, 'tr');
    const { today } = await planPage(store, { now: TOMORROW });
    assert.ok(today.full.steps.some(({ itemKey }) => itemKey === skillKey('tr', P1)));
  });
});

describe('the language of an own course', () => {
  it('is that of the course, whatever language the learner reads meanings in', async () => {
    await shelf.replace({ course: course({ version: 2, explainIn: 'de' }) });
    const page = await openPart();
    const [task] = exercisesOf(page);
    assert.ok(task !== undefined);
    const setup = learnerSetup({ profiles: await store.rows.profile.list(), items: [], uiLanguage: 'en' });
    const read = setupForTask(task, { content: page.started.content, setup });
    assert.equal(setup.glossLang, 'en');
    assert.equal(read.glossLang, 'de');
    assert.equal(read.explainIn, 'de');
  });

  it('is also that of a line which is written again after a stop', async () => {
    await shelf.replace({ course: course({ version: 2, explainIn: 'de' }) });
    const first = await openPart();
    const rule = await solve(store, first);
    await solve(store, rule);
    const again = await openPart();
    assert.equal(again.started.lines.length, 1);
    assert.notEqual(again.started.lines[0]?.gloss, null);
  });
});

describe('the words about an own course', () => {
  it('names the course as the reason of its new rule, without a second full stop', async () => {
    await finish(store, await openPart(P1, NOW), { now: NOW });
    await finish(store, await openPart(P1, TOMORROW), { now: TOMORROW });
    const line = newLineOf(await planPage(store, { now: TOMORROW + DAY_MS }));
    assert.equal(line?.newUnit?.id, P2);
    assert.deepEqual(line?.details, ['Part p2']);
    assert.deepEqual(line?.why, ['From Wo etwas ist.']);
  });

  it('names the course at the line of the lesson', async () => {
    const { content } = (await openPart()).started;
    const textFor = (reason: StepReason): string =>
      reasonText(reason, {
        today: 1,
        uiLanguage: 'en',
        explainIn: 'en',
        units: content.own.units,
        ownTitle: ownCourseOf(content.own, { id: P1 })?.course.title ?? null,
        t: copy('practice'),
      });
    assert.equal(textFor({ kind: 'rule', unitId: P1, isNew: false }), 'From Wo etwas ist?');
    assert.equal(textFor({ kind: 'make', from: 'unit' }), 'From Wo etwas ist?');
    assert.equal(textFor({ kind: 'missed', day: 0 }), 'Was hard yesterday. From Wo etwas ist?');
  });

  it('leads to its own pages', () => {
    assert.equal(rulePath(P1), ownPartPath(COURSE_ID, 'p1'));
    assert.equal(rulePath('tr.a1.01'), '/practice/course/tr.a1.01');
    assert.equal(practisePath(P1), `/practice/session?unit=${P1}`);
  });
});

describe('taking an exercise out', () => {
  const idsOf = async (): Promise<string[]> =>
    ((await shelf.get(COURSE_ID))?.course.parts[0]?.items ?? []).map(({ id }) => id);
  const target = { courseId: COURSE_ID, partId: 'p1', itemId: 'p1ex03' };

  async function withSpare(): Promise<void> {
    const part = aPart('p1');
    const spare = aPart('p1')
      .items.slice(0, 1)
      .map((item) => Object.assign(item, { id: 'spare1' }));
    await shelf.replace({ course: course({ version: 2, parts: [{ ...part, items: [...part.items, ...spare] }] }) });
  }

  it('leaves it in the course when the part has no exercise to spare', async () => {
    const before = await idsOf();
    assert.equal(before.length, ITEMS_PER_PART.min);
    assert.deepEqual(await takeOut(shelf, target), { isOut: false });
    assert.deepEqual(await idsOf(), before);
  });

  it('gives the course a new version without it, and puts it back where it was', async () => {
    await withSpare();
    const before = await idsOf();
    const { solvedBlind: solved } = course().checked;
    const taken = await takeOut(shelf, target);
    assert.deepEqual(
      await idsOf(),
      before.filter((id) => id !== 'p1ex03'),
    );
    assert.equal((await shelf.get(COURSE_ID))?.course.version, 3);
    // The page says "solved 8 of 8 exercises", and never more than there are.
    assert.equal((await shelf.get(COURSE_ID))?.course.checked.solvedBlind, solved - 1);
    assert.ok(taken.isOut);
    await taken.putBack();
    assert.deepEqual(await idsOf(), before);
    assert.equal((await shelf.get(COURSE_ID))?.course.version, 4);
  });

  it('does not bring back an exercise into a course that was deleted meanwhile', async () => {
    await withSpare();
    const taken = await takeOut(shelf, target);
    await shelf.remove(COURSE_ID);
    assert.ok(taken.isOut);
    await taken.putBack();
    assert.equal(await shelf.get(COURSE_ID), null);
  });

  it('knows the exercise by the last piece of its id', async () => {
    const [task] = exercisesOf(await openPart());
    assert.ok(task !== undefined);
    assert.ok((await idsOf()).includes(itemIdOf(task.item.id)));
  });
});

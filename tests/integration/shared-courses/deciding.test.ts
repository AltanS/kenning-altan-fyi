/**
 * The owner of the server: who may decide, what a decision changes, and what happens when two meet.
 */
import {
  decide,
  isPublic,
  mine,
  newOperator,
  newReader,
  openPage,
  publish,
  report,
  rowsOf,
  share,
  shareOk,
  statesOf,
  takeBack,
  thrownStatus,
  today,
  visitCourse,
  visitList,
} from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { eq } from 'drizzle-orm';

import { COURSE_LICENCE, publicCourseSchema } from '../../../app/lib/shared-courses/contract';
import { publishCourse, refuseCourse, takeBackCourse } from '../../../app/models/shared-courses.server';
import { getRawDb } from '../../../drizzle/db';
import { courseReports, users } from '../../../drizzle/schema';
import { newId, sampleCourse } from '../../fixtures/own-course';

/** One person can hold more than five in these cases, so each course gets an author of its own. */
async function waitingCourse() {
  const [author, course] = [await newReader(), sampleCourse()];
  await shareOk(author, course);
  return { author, course };
}

function shownCourse(id: string) {
  return openPage(`/api/v2/courses/${id}`).then(async (answer) => publicCourseSchema.parse(await answer.json()));
}

describe('the pages of the owner', () => {
  it('are not there for anybody else, not even without their layout', async () => {
    const { author, course } = await waitingCourse();
    const reader = await newReader();
    for (const visitor of [undefined, reader, author]) {
      assert.equal(await thrownStatus(visitList(visitor)), 404);
      assert.equal(await thrownStatus(visitCourse(visitor, course.id)), 404);
      assert.equal(await thrownStatus(decide(visitor, course.id, { intent: 'publish', version: '1' })), 404);
    }
    assert.equal(await isPublic(course.id), false);
  });

  it('show what waits, oldest first', async () => {
    const operator = await newOperator();
    const [older, newer] = [await waitingCourse(), await waitingCourse()];
    const { waiting } = await visitList(operator);
    const places = [older, newer].map(({ course }) => waiting.findIndex((line) => line.courseId === course.id));
    assert.ok(places[0] !== -1 && Number(places[0]) < Number(places[1]), String(places));
  });

  it('show everything of a course, and what the author has done so far, without an address', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    const [good, bad] = [sampleCourse(), sampleCourse()];
    await shareOk(author, good, 'Ayşe K.');
    await shareOk(author, bad);
    await publish(operator, good);
    await decide(operator, bad.id, { intent: 'refuse', version: '1', reason: 'advert' });

    const { course: shown, ...facts } = await visitCourse(operator, course.id);
    assert.deepEqual(shown, course);
    assert.deepEqual(facts, {
      courseId: course.id,
      version: 1,
      state: 'waiting',
      title: course.title,
      day: today(),
      changedDay: null,
      check: { total: 8, faults: [] },
      bytes: Buffer.byteLength(JSON.stringify(course)),
      rough: false,
      publicName: null,
      reason: null,
      licence: COURSE_LICENCE.id,
      publicVersion: null,
      news: null,
      author: { public: 1, refused: 1, takenDown: 0, accountSince: today() },
      reports: [],
    });
    const everything = JSON.stringify([await visitList(operator), await visitCourse(operator, course.id)]);
    assert.ok(!everything.includes('@'), 'a mail address reached the page');
  });

  it('open the version that waits, or the one that is asked for', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    await publish(operator, course);
    await shareOk(author, { ...course, version: 2, title: `Second ${course.id}` });
    const { version, publicVersion } = await visitCourse(operator, course.id);
    assert.deepEqual([version, publicVersion], [2, 1]);
    // Only the title is another one, so nothing in it has to be read again.
    assert.deepEqual((await visitCourse(operator, course.id)).news, { parts: [], exercises: [], isDialogueNew: false });
    assert.equal((await visitCourse(operator, course.id, '?version=1')).news, null);
    assert.equal((await visitCourse(operator, course.id, '?version=1')).state, 'public');
    assert.equal(await thrownStatus(visitCourse(operator, course.id, '?version=9')), 404);
    for (const id of [newId(), 'x', '%00']) assert.equal(await thrownStatus(visitCourse(operator, id)), 404);
  });
});

describe('a decision', () => {
  it('makes a course public', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    await publish(operator, course);
    assert.deepEqual(await shownCourse(course.id), { course, sharedBy: null, readBy: null, rough: false, day: today(), licence: COURSE_LICENCE.id });
    assert.deepEqual(await statesOf(author, course.id), ['v1 public']);
    const [row] = await rowsOf(course.id);
    assert.equal(row?.decidedBy, operator.userId);
  });

  it('never says that a person has read it, whatever the form says', async () => {
    const operator = await newOperator();
    const { course } = await waitingCourse();
    assert.equal(await decide(operator, course.id, { intent: 'publish', version: '1', hasRead: 'on', readBy: 'Deniz' }), null);
    assert.equal((await shownCourse(course.id)).readBy, null);
  });

  it('marks rough words for learners, for the next version too, and leaves the file of the author alone', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    const mark = (version: number, rough: string) => decide(operator, course.id, { intent: 'rough', version: String(version), rough });
    const shown = async () => {
      const answer = await shownCourse(course.id);
      return [answer.rough, answer.course.rough];
    };

    assert.equal(await mark(1, 'yes'), null);
    assert.equal((await visitCourse(operator, course.id)).rough, true);
    await publish(operator, course);
    assert.deepEqual(await shown(), [true, false]);
    assert.deepEqual(await shownCourse(course.id).then((answer) => answer.course), course);

    const second = { ...course, version: 2, title: `Second ${course.id}` };
    await shareOk(author, second);
    assert.equal((await visitCourse(operator, course.id)).rough, true);
    assert.equal(await mark(2, 'no'), null);
    await publish(operator, second);
    assert.deepEqual(await shown(), [false, false]);

    // Nobody can read these any more.
    assert.match(String(await mark(1, 'yes')), /not in that state/);
    assert.match(String(await mark(2, 'maybe')), /could not be read/);
    assert.equal(await thrownStatus(decide(author, course.id, { intent: 'rough', version: '2', rough: 'yes' })), 404);
    assert.deepEqual(await shown(), [false, false]);
  });

  it('says what the author says about rough words, and the owner cannot deny it', async () => {
    const [operator, author, course] = [await newOperator(), await newReader(), sampleCourse({ rough: true })];
    await shareOk(author, course);
    assert.equal((await visitCourse(operator, course.id)).rough, true);
    assert.equal(await decide(operator, course.id, { intent: 'rough', version: '1', rough: 'no' }), null);
    assert.equal((await visitCourse(operator, course.id)).rough, true);
  });

  it('refuses a course only with a reason, and the author reads it', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    const form = { intent: 'refuse', version: '1' };
    const incomplete: Record<string, string>[] = [{}, { reason: 'else' }, { reason: 'other', text: ' ' }, { reason: 'language', text: 'x'.repeat(501) }];
    for (const reason of incomplete) assert.match(String(await decide(operator, course.id, { ...form, ...reason })), /Nothing was changed/);
    assert.equal(await decide(operator, course.id, { ...form, reason: 'language', text: 'See exercise 1.02.' }), null);
    const [own] = await mine(author);
    assert.deepEqual([own?.state, own?.reason, own?.day], ['refused', 'The language in it is wrong. See exercise 1.02.', today()]);
    assert.equal(await isPublic(course.id), false);
  });

  it('stands when the same course is sent again', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    await decide(operator, course.id, { intent: 'refuse', version: '1', reason: 'copied' });
    const other = await newReader();
    assert.equal((await share(author, course)).said, 'same-content');
    assert.equal((await share(author, { ...course, version: 2 })).said, 'same-content');
    assert.equal((await share(author, { ...course, id: newId() })).said, 'same-content');
    assert.equal((await share(other, { ...course, id: newId() })).said, 'same-content');
    assert.equal((await share(author, { ...course, title: `New ${course.id}` })).said, 'old-version');
    assert.deepEqual(await takeBack(author, course.id), { status: 409, body: { error: 'already-decided' } });
    assert.deepEqual(await statesOf(author, course.id), ['v1 refused']);

    // A better one gets its chance.
    await shareOk(author, { ...course, version: 2, title: `New ${course.id}` });
    assert.deepEqual(await statesOf(author, course.id), ['v2 waiting', 'v1 refused']);
  });

  it('keeps the old version public until the new one is', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    const second = { ...course, version: 2, title: `Second ${course.id}` };
    const shownVersion = async () => (await shownCourse(course.id)).course.version;
    await publish(operator, course);
    await shareOk(author, second);
    assert.equal(await shownVersion(), 1);

    assert.equal(await decide(operator, course.id, { intent: 'refuse', version: '2', reason: 'other', text: 'Worse.' }), null);
    assert.equal(await shownVersion(), 1);

    const third = { ...course, version: 3, title: `Third ${course.id}` };
    await shareOk(author, third);
    await publish(operator, third);
    assert.equal(await shownVersion(), 3);
    assert.deepEqual(await statesOf(author, course.id), ['v3 public', 'v2 refused']);
    assert.deepEqual((await rowsOf(course.id)).map((row) => row.state), ['replaced', 'refused', 'public']);
  });

  it('takes a public course away for good, with its reports', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    const form = { intent: 'take-down', version: '1', reason: 'copied', text: 'From a book.' };
    assert.match(String(await decide(operator, course.id, form)), /Nothing was changed/);
    await publish(operator, course);
    await report({ id: course.id, json: { version: 1, exercise: null, reason: 'copied', text: null, wantsAnswer: false } });
    assert.equal(await decide(operator, course.id, form), null);
    assert.equal(await isPublic(course.id), false);
    const [own] = await mine(author);
    assert.deepEqual([own?.state, own?.reason], ['taken-down', 'It is copied. From a book.']);
    assert.equal((await share(author, { ...course, id: newId() })).said, 'same-content');
    assert.deepEqual(await takeBack(author, course.id), { status: 409, body: { error: 'already-decided' } });
    const reports = await getRawDb().select().from(courseReports).where(eq(courseReports.courseId, course.id));
    assert.deepEqual(reports.map(({ state }) => state), ['done']);
  });

  it('is about the version that was read, not about the one that came since', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    await shareOk(author, { ...course, version: 2, title: `Quietly changed ${course.id}` });
    assert.match(String(await decide(operator, course.id, { intent: 'publish', version: '1' })), /Nothing was changed/);
    assert.equal(await isPublic(course.id), false);
  });

  it('is made once when two arrive at the same time', async () => {
    const [first, second] = await Promise.all([newOperator(), newOperator()]);
    const db = getRawDb();
    for (let round = 0; round < 5; round += 1) {
      const { course } = await waitingCourse();
      const about = { courseId: course.id, version: 1 };
      const outcomes = await Promise.all([
        publishCourse(db, { ...about, decidedBy: first.userId }),
        refuseCourse(db, { ...about, decidedBy: second.userId, reason: 'No.' }),
      ]);
      assert.deepEqual(outcomes.toSorted(), ['done', 'too-late']);
      const [row] = await rowsOf(course.id);
      const isFirst = outcomes[0] === 'done';
      assert.deepEqual([row?.state, row?.decidedBy], isFirst ? ['public', first.userId] : ['refused', second.userId]);
    }
  });

  it('never publishes what the author takes back in the same moment', async () => {
    const operator = await newOperator();
    for (let round = 0; round < 5; round += 1) {
      const { author, course } = await waitingCourse();
      const [, back] = await Promise.all([
        publishCourse(getRawDb(), { courseId: course.id, version: 1, decidedBy: operator.userId }),
        takeBackCourse(getRawDb(), { courseId: course.id, userId: author.userId }),
      ]);
      assert.equal(back, 'withdrawn');
      assert.equal(await isPublic(course.id), false);
    }
  });
});

describe('an account that is deleted', () => {
  it('takes its courses and the reports about them with it', async () => {
    const operator = await newOperator();
    const { author, course } = await waitingCourse();
    await publish(operator, course);
    await shareOk(author, { ...course, version: 2, title: `Second ${course.id}` });
    await report({ id: course.id, json: { version: 1, exercise: 'ex0001', reason: 'mistake', text: 'x', wantsAnswer: false } });

    await getRawDb().delete(users).where(eq(users.id, author.userId));
    assert.deepEqual(await rowsOf(course.id), []);
    assert.deepEqual(await getRawDb().select().from(courseReports).where(eq(courseReports.courseId, course.id)), []);
    assert.equal(await isPublic(course.id), false);
  });

  it('leaves what it decided and what it reported about others', async () => {
    const [operator, reporter] = await Promise.all([newOperator(), newReader()]);
    const { course } = await waitingCourse();
    await publish(operator, course);
    await report({ id: course.id, reader: reporter, json: { version: 1, exercise: null, reason: 'other', text: 'Hello', wantsAnswer: true } });
    for (const { userId } of [operator, reporter]) await getRawDb().delete(users).where(eq(users.id, userId));
    assert.equal(await isPublic(course.id), true);
    assert.equal((await rowsOf(course.id))[0]?.decidedBy, null);
    const [left] = await getRawDb().select().from(courseReports).where(eq(courseReports.courseId, course.id));
    assert.deepEqual([left?.text, left?.reporterUserId], ['Hello', null]);
  });
});

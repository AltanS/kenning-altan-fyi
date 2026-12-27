/**
 * The whole way of one course under the licence of the community: a learner shares it, the owner lets it through,
 * a reader without an account reads and reports it, the learner sends a new version and takes the course back.
 * And what the learner hears and sees on the way: a mail with each decision, the list of their shared courses,
 * and a newer version that takes the place of the waiting one.
 */
import { decide, isPublic, mails, mine, newOperator, newReader, openPage, publish, report, rowsOf, shareOk, statesOf, takeBack, visitList } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COURSE_LICENCE, publicCourseSchema } from '../../../app/lib/shared-courses/contract';
import { sharedByMe } from '../../../app/lib/shared-courses/mine';
import { sampleCourse } from '../../fixtures/own-course';

/** The subject of each mail so far to this address. */
function mailsTo(email: string): string[] {
  return mails.messages.filter(({ to }) => to === email).map(({ subject }) => subject);
}

async function readAsStranger(id: string) {
  return publicCourseSchema.parse(await (await openPage(`/api/v2/courses/${id}`)).json());
}

describe('the whole way of a shared course', () => {
  it('goes from the learner to a stranger, through a report and a new version, and back', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const course = sampleCourse();
    const newer = { ...course, version: 2, title: `${course.title} again` };

    await shareOk(author, course, 'Ayşe K.');
    await shareOk(author, course, 'Ayşe K.');
    assert.deepEqual(mailsTo(operator.email), ['A shared course waits for you'], 'one mail, also when the request is repeated');
    assert.match(mails.messages[0]?.text ?? '', /\/super\/courses/);
    assert.equal(await isPublic(course.id), false);

    await publish(operator, course);
    const first = await readAsStranger(course.id);
    assert.deepEqual([first.course.version, first.licence, first.sharedBy], [1, COURSE_LICENCE.id, 'Ayşe K.']);

    const complaint = { id: course.id, json: { version: 1, exercise: null, reason: 'language', text: 'One word is wrong.', wantsAnswer: false } };
    assert.equal((await report(complaint)).status, 200);
    assert.equal((await report(complaint)).status, 200);
    assert.deepEqual(mailsTo(operator.email), ['A shared course waits for you', 'Somebody reported a course']);
    assert.equal(await isPublic(course.id), true, 'a report changes nothing by itself');

    await shareOk(author, newer, 'Ayşe K.');
    assert.equal(mailsTo(operator.email).length, 3, 'the queue was empty again, so the owner hears of it');
    assert.equal((await readAsStranger(course.id)).course.version, 1, 'the old version stays public while the new one waits');
    await publish(operator, newer);
    assert.equal((await readAsStranger(course.id)).course.title, newer.title);

    assert.equal((await takeBack(author, course.id)).status, 200);
    assert.equal(await isPublic(course.id), false);
    assert.deepEqual(await statesOf(author, course.id), ['v2 withdrawn', 'v1 withdrawn']);
    const published = 'Your course is public';
    assert.deepEqual(mailsTo(author.email), [published, published], 'one mail for each decision about a version');
    assert.match(mails.messages.find(({ to }) => to === author.email)?.text ?? '', /\/practice\/shared\/mine/);
  });

  it('tells the author why it was refused or taken down, in the language of their app', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const german = { ...author, cookie: `${author.cookie}; translate-language=de` };
    const course = sampleCourse({ title: 'Kurs eins' });
    await shareOk(german, course);
    assert.equal(await decide(operator, course.id, { intent: 'refuse', version: '1', reason: 'copied', text: 'Page 4.' }), null);

    const refused = mails.messages.find(({ to }) => to === author.email);
    assert.equal(refused?.subject, 'Dein Kurs wurde nicht veröffentlicht');
    const [stored] = await rowsOf(course.id);
    assert.ok(refused?.text.includes(stored?.reason ?? 'no reason'), 'the reason of the owner is in the mail');
    assert.match(refused.text, /Kurs eins[\s\S]*Rechtsweg/);
    assert.equal(sharedByMe(await mine(author))[0]?.versions[0]?.reason, stored?.reason);

    const other = sampleCourse();
    await shareOk(author, other);
    await publish(operator, other);
    assert.equal(await decide(operator, other.id, { intent: 'take-down', version: '1', reason: 'copied', text: '' }), null);
    assert.equal(mailsTo(author.email).at(-1), 'We took your course down');
    assert.match(mails.messages.at(-1)?.text ?? '', /Our reason:[\s\S]*write to/);
  });

  it('lets a newer version take the place of the waiting one, and tells the owner that it changed', async () => {
    const [author, later, operator] = await Promise.all([newReader(), newReader(), newOperator()]);
    const course = sampleCourse();
    const newer = { ...course, version: 2, title: 'A better title' };
    await shareOk(author, course);
    await shareOk(later, sampleCourse());
    const [first] = await rowsOf(course.id);
    await shareOk(author, newer);

    const rows = await rowsOf(course.id);
    assert.deepEqual(await statesOf(author, course.id), ['v2 waiting']);
    assert.equal(rows[0]?.sharedAt.getTime(), first?.sharedAt.getTime(), 'the place in the queue stays');
    const { waiting } = await visitList(operator);
    const ids = waiting.map(({ courseId }) => courseId);
    assert.ok(ids.indexOf(course.id) < ids.length - 1, 'it did not move to the end');
    assert.ok(waiting.find(({ courseId }) => courseId === course.id)?.changedDay);
    assert.equal(await decide(operator, course.id, { intent: 'publish', version: '1' }) === null, false, 'the old page decides nothing');
    assert.deepEqual(mailsTo(author.email), []);
  });
});


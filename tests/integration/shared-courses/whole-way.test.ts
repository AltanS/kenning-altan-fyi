/**
 * The whole way of one course under the licence of the community: a learner shares it, the owner lets it through,
 * a reader without an account reads and reports it, the learner sends a new version and takes the course back.
 */
import { isPublic, mails, newOperator, newReader, openPage, publish, report, shareOk, statesOf, takeBack } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COURSE_LICENCE, publicCourseSchema } from '../../../app/lib/shared-courses/contract';
import { sampleCourse } from '../../fixtures/own-course';

/** The subject of each mail so far, and whether it went to the address of the owner. */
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
    assert.deepEqual(mailsTo(author.email), [], 'the author reads the decision beside the course, and gets no mail');
  });
});

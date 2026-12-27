/**
 * A course that two models of two places wrote goes the whole way: the maker makes it on a device, the learner shares
 * it, and a stranger reads who wrote it and who checked it.
 */
import { newOperator, newReader, openPage, publish, shareOk } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createRun } from '../../../app/lib/own-course/run';
import { shownWriter } from '../../../app/lib/own-course/writers';
import { publicCourseSchema } from '../../../app/lib/shared-courses/contract';
import { newId } from '../../fixtures/own-course';
import { DEVICE_READS, fakePorts, HAPPY, newState } from '../../unit/own-course/fixtures';

describe('a course written through two fakes', () => {
  it('is shared and shows its writers', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const made = await createRun(newState({ courseId: newId(), models: DEVICE_READS }), fakePorts(HAPPY).ports).make();
    // The database outlives this run, and it refuses the same content twice.
    const course = { ...made, title: `Where ${newId()} is` };
    await shareOk(author, course);
    await publish(operator, course);

    const shared = publicCourseSchema.parse(await (await openPage(`/api/v2/courses/${course.id}`)).json());

    assert.deepEqual(shared.course.madeBy, course.madeBy);
    const { advanced, fast } = shared.course.madeBy;
    assert.deepEqual(shownWriter(advanced), { place: 'provider', model: 'Claude Sonnet 5.6', provider: 'Anthropic' });
    assert.equal(fast === null ? null : shownWriter(fast).place, 'device');
  });
});

/** "My shared courses": which versions of a course it shows. Whose a course is that comes back is in standing.test.ts. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { OwnSharedCourse } from '#app/lib/shared-courses/contract';
import { sharedByMe } from '#app/lib/shared-courses/mine';
import { sampleCourse } from '../../fixtures/own-course';

const course = sampleCourse();

function entry(state: OwnSharedCourse['state'], version: number, id = course.id): OwnSharedCourse {
  const { title, lang, level, explainIn } = course;
  return { id, title, lang, level, explainIn, state, version, sharedBy: null, reason: null, day: '2026-12-27' };
}

describe('what the account has shared', () => {
  it('shows one entry for each course, with the versions that still matter', () => {
    const other = 'bbbbbbbbbbbbbbbb';
    const listed = sharedByMe([entry('waiting', 3), entry('public', 2), entry('refused', 1), entry('withdrawn', 1, other)]);
    assert.deepEqual(
      listed.map(({ id, versions, canTakeBack }) => [id, versions.map(({ version }) => version), canTakeBack]),
      [
        [course.id, [3, 2], true],
        [other, [1], false],
      ],
    );
  });
});

/** "My shared courses": which versions of a course it shows, and whose a course is that comes back. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { takeCourse } from '#app/components/shared-courses/add-action';
import type { Shelf, ShelfCourse } from '#app/lib/own-course/shelf';
import type { OwnSharedCourse } from '#app/lib/shared-courses/contract';
import { sharedByMe } from '#app/lib/shared-courses/mine';
import { sampleCourse } from '../../fixtures/own-course';

const course = sampleCourse();

function entry(state: OwnSharedCourse['state'], version: number, id = course.id): OwnSharedCourse {
  const { title, lang, level, explainIn } = course;
  return { id, title, lang, level, explainIn, state, version, sharedBy: null, reason: null, day: '2026-12-27' };
}

const unused = () => Promise.reject(new Error('not used'));

/** What `takeCourse` writes to the shelf. */
async function written(here: ShelfCourse | null, isOwn: boolean): Promise<unknown[]> {
  const origins: unknown[] = [];
  const shelf: Partial<Shelf> = {
    save: async ({ origin }) => {
      origins.push(origin);
      return 'added';
    },
    replace: async ({ origin }) => {
      origins.push(origin);
    },
  };
  await takeCourse({ shelf: { get: unused, list: unused, remove: unused, parts: unused, save: unused, replace: unused, ...shelf }, course, here, isOwn });
  return origins;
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

describe('a course that comes back from the public list', () => {
  it('is the reader own course again when the account shared it', async () => {
    assert.deepEqual(await written(null, true), [{ from: 'made' }]);
  });

  it('is a course by somebody else otherwise', async () => {
    assert.deepEqual(await written(null, false), [{ from: 'community', version: course.version }]);
  });

  it('stops being by somebody else once the account is known to be the author', async () => {
    const here: ShelfCourse = { course, origin: { from: 'community', version: 1 }, addedAt: 0 };
    assert.deepEqual(await written(here, true), [{ from: 'made' }]);
  });
});

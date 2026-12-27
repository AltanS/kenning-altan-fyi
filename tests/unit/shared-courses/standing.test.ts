/** A course of the community beside the shelf: what the page offers, and what taking it does. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { asShared, copyOf } from '#app/lib/own-course/copy';
import type { OwnCourse } from '#app/lib/own-course/format';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { standingOf, takeCourse } from '#app/lib/shared-courses/standing';
import { createMemoryStore } from '#app/lib/store/memory';
import { aCourse, COURSE_ID } from '../own-course/courses';

let shelf: Shelf;

beforeEach(() => {
  shelf = createShelf({ store: createMemoryStore() });
});

const offered = aCourse({ version: 2 });
const take = async (course: OwnCourse) => takeCourse({ shelf, course, standing: await standingOf(shelf, course) });
const mine = (course: OwnCourse) => shelf.save({ course, origin: { from: 'made' } });

describe('a course of the community', () => {
  it('can be added, and then it is here', async () => {
    assert.deepEqual(await standingOf(shelf, offered), { kind: 'absent' });
    assert.equal(await take(offered), 'added');
    assert.deepEqual(await standingOf(shelf, offered), { kind: 'here', id: COURSE_ID });
    assert.deepEqual((await shelf.get(COURSE_ID))?.origin, { from: 'community', version: 2 });
  });

  it('takes the place of an older version, which keeps its origin when it did not come from there', async () => {
    await mine(aCourse());
    assert.equal((await standingOf(shelf, offered)).kind, 'older');
    assert.equal(await take(offered), 'added');
    assert.deepEqual([(await shelf.get(COURSE_ID))?.course.version, (await shelf.get(COURSE_ID))?.origin], [2, { from: 'made' }]);
    await take(aCourse({ version: 1 }));
    assert.deepEqual(await standingOf(shelf, aCourse({ version: 1 })), { kind: 'here', id: COURSE_ID });
  });

  it('comes in as a copy when the same version is here with other content, and leaves that one alone', async () => {
    const own = aCourse({ version: 2, goal: 'Changed on my other device.' });
    await mine(own);
    assert.deepEqual(await standingOf(shelf, offered), { kind: 'other' });
    assert.equal(await take(offered), 'added-as-copy');

    const { id } = copyOf(offered);
    assert.deepEqual(await standingOf(shelf, offered), { kind: 'here', id });
    assert.deepEqual((await shelf.get(COURSE_ID))?.course, own);
    const copy = await shelf.get(id);
    assert.deepEqual(copy?.origin, { from: 'community', version: 2 });
    // A report and "Look for a new version" name the course that the community knows.
    assert.equal(asShared(copy?.course ?? own).id, COURSE_ID);
  });
});

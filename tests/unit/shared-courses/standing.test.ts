/** A course of the community beside the shelf: what the page offers, and what taking it does. */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import { asShared, copyOf, markOf } from '#app/lib/own-course/copy';
import type { OwnCourse } from '#app/lib/own-course/format';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { standingOf, standingsOf, takeCourse } from '#app/lib/shared-courses/standing';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { aCourse, aCourseRow, COURSE_ID } from '../own-course/courses';

let store: Store;
let shelf: Shelf;

beforeEach(() => {
  store = createMemoryStore();
  shelf = createShelf({ store });
});

const offered = aCourse({ version: 2 });
const standing = (course: OwnCourse) => standingOf(shelf, markOf(course));
const take = async (course: OwnCourse, { isOwn = false } = {}) => takeCourse({ shelf, course, standing: await standing(course), isOwn });
const originHere = async (id = COURSE_ID) => (await shelf.get(id))?.origin;
const mine = (course: OwnCourse) => shelf.save({ course, origin: { from: 'made' } });

describe('a course of the community', () => {
  it('can be added, and then it is here', async () => {
    assert.deepEqual(await standing(offered), { kind: 'absent' });
    assert.equal(await take(offered), 'added');
    assert.deepEqual(await standing(offered), { kind: 'here', id: COURSE_ID });
    assert.deepEqual((await shelf.get(COURSE_ID))?.origin, { from: 'community', version: 2 });
  });

  it('takes the place of an older version, which keeps its origin when it did not come from there', async () => {
    await mine(aCourse());
    assert.equal((await standing(offered)).kind, 'older');
    assert.equal(await take(offered), 'added');
    assert.deepEqual([(await shelf.get(COURSE_ID))?.course.version, (await shelf.get(COURSE_ID))?.origin], [2, { from: 'made' }]);
    await take(aCourse({ version: 1 }));
    assert.deepEqual(await standing(aCourse({ version: 1 })), { kind: 'here', id: COURSE_ID });
  });

  it('comes in as a copy when the same version is here with other content, and leaves that one alone', async () => {
    const own = aCourse({ version: 2, goal: 'Changed on my other device.' });
    await mine(own);
    assert.deepEqual(await standing(offered), { kind: 'other' });
    assert.equal(await take(offered), 'added-as-copy');

    const { id } = copyOf(offered);
    assert.deepEqual(await standing(offered), { kind: 'here', id });
    assert.deepEqual((await shelf.get(COURSE_ID))?.course, own);
    const copy = await shelf.get(id);
    assert.deepEqual(copy?.origin, { from: 'community', version: 2 });
    // A report and "Look for a new version" name the course that the community knows.
    assert.equal(asShared(copy?.course ?? own).id, COURSE_ID);
  });
});

describe('a course that comes back from the public list', () => {
  it('is an own course again when the account shared it', async () => {
    await take(offered, { isOwn: true });
    assert.deepEqual(await originHere(), { from: 'made' });
  });

  it('stops being by somebody else once the account is known to be the author', async () => {
    await take(aCourse());
    assert.deepEqual(await originHere(), { from: 'community', version: 1 });
    await take(offered, { isOwn: true });
    assert.deepEqual(await originHere(), { from: 'made' });
  });

  it('is an own course also as a copy', async () => {
    await mine(aCourse({ version: 2, goal: 'Changed on my other device.' }));
    assert.equal(await take(offered, { isOwn: true }), 'added-as-copy');
    assert.deepEqual(await originHere(copyOf(offered).id), { from: 'made' });
  });
});

describe('the list of the community', () => {
  const kindInList = async () => (await standingsOf(shelf, [markOf(offered), markOf(aCourse({ id: 'z'.repeat(16) }))])).map(({ id, kind }) => [id, kind]);

  it('says the same as the page: not here, older, here', async () => {
    assert.deepEqual(await kindInList(), []);
    await mine(aCourse());
    assert.deepEqual(await kindInList(), [[COURSE_ID, 'older']]);
    await take(offered);
    assert.deepEqual(await kindInList(), [[COURSE_ID, 'here']]);
  });

  it('does not call a course here that has the number and not the content, until its copy is here', async () => {
    await mine(aCourse({ version: 2, goal: 'Changed on my other device.' }));
    assert.deepEqual(await kindInList(), [[COURSE_ID, 'other']]);
    await take(offered);
    assert.deepEqual(await kindInList(), [[COURSE_ID, 'here']]);
  });

  it('loads also when a course of a newer app is here', async () => {
    const row = aCourseRow(aCourse());
    await store.rows.documents.put({ ...row, body: { ...aCourse(), schema: 2 } });
    assert.deepEqual(await kindInList(), []);
  });
});

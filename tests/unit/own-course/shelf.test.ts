/** The shelf of own courses, and one course as a file. */
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isNoteDocument } from '#app/components/notebook/notes-model';
import { readCourseFile, toCourseFile } from '#app/lib/own-course/course-file';
import type { CourseRefusal } from '#app/lib/own-course/course-row';
import { OWN_COURSE_BYTES } from '#app/lib/own-course/format';
import { createShelf, type Shelf } from '#app/lib/own-course/shelf';
import { createMemoryStore } from '#app/lib/store/memory';
import type { Store } from '#app/lib/store/ports';
import { document, NOW } from '../store/fixtures';
import { aCourse, aPart, bytesOf, COURSE_ID, courseOfBytes } from './courses';

let store: Store;
let shelf: Shelf;
let now = NOW;

beforeEach(() => {
  now = NOW;
  store = createMemoryStore();
  shelf = createShelf({ store, now: () => now });
});

const made = { from: 'made' } as const;
const OTHER_ID = 'zzzzzzzzzzzzzzzz';

describe('the shelf', () => {
  it('lists the courses, the newest first, each with who wrote it and where it came from', async () => {
    await shelf.save({ course: aCourse({ parts: [aPart('p1'), aPart('p2')] }), origin: made });
    now += 1000;
    await shelf.save({ course: aCourse({ id: OTHER_ID, title: 'Später', version: 4 }), origin: { from: 'community', version: 4 } });

    const { courses, unreadable } = await shelf.list();
    assert.equal(unreadable, 0);
    assert.deepEqual(courses.map(({ title, version, parts, origin, addedAt }) => ({ title, version, parts, origin, addedAt })), [
      { title: 'Später', version: 4, parts: 1, origin: { from: 'community', version: 4 }, addedAt: NOW + 1000 },
      { title: 'Where something is', version: 1, parts: 2, origin: made, addedAt: NOW },
    ]);
    const { id, lang, explainIn, level, madeBy } = courses[1] ?? {};
    assert.deepEqual({ id, lang, explainIn, level, madeBy: madeBy?.advanced }, { id: COURSE_ID, lang: 'tr', explainIn: 'en', level: 'A1', madeBy: 'a/writer' });
  });

  it('gives a course back as it was saved, and null for one that is not here', async () => {
    await shelf.save({ course: aCourse(), origin: { from: 'pasted' } });
    assert.deepEqual(await shelf.get(COURSE_ID), { course: aCourse(), origin: { from: 'pasted' }, addedAt: NOW });
    assert.equal(await shelf.get(OTHER_ID), null);
  });

  it('holds a course once, and says which version is here instead of writing over it', async () => {
    assert.equal(await shelf.save({ course: aCourse({ version: 2 }), origin: made }), 'added');
    const again = (version: number) => shelf.save({ course: aCourse({ version, title: 'Other' }), origin: { from: 'file' } });
    assert.deepEqual([await again(2), await again(3), await again(1)], ['same-version-here', 'older-version-here', 'newer-version-here']);
    assert.deepEqual((await shelf.list()).courses.map(({ title, version, origin }) => ({ title, version, origin })), [{ title: 'Where something is', version: 2, origin: made }]);
  });

  it('replaces a course by a newer version in its place in the list, and only by a newer one', async () => {
    await shelf.save({ course: aCourse(), origin: { from: 'community', version: 1 } });
    now += 1000;
    await shelf.replace({ course: aCourse({ version: 2 }) });
    assert.deepEqual(await shelf.get(COURSE_ID), { course: aCourse({ version: 2 }), origin: { from: 'community', version: 1 }, addedAt: NOW });
    await shelf.replace({ course: aCourse({ version: 3 }), origin: { from: 'community', version: 3 } });
    assert.deepEqual((await shelf.get(COURSE_ID))?.origin, { from: 'community', version: 3 });

    for (const version of [2, 3]) await assert.rejects(shelf.replace({ course: aCourse({ version }) }), { kind: 'course-not-newer' });
    await assert.rejects(shelf.replace({ course: aCourse({ id: OTHER_ID, version: 9 }) }), { kind: 'course-missing' });
  });

  it('refuses a course that is too large, on saving and on replacing', async () => {
    const large = courseOfBytes(OWN_COURSE_BYTES + 1);
    await assert.rejects(shelf.save({ course: large, origin: made }), { kind: 'course-too-large' });
    await shelf.save({ course: aCourse(), origin: made });
    await assert.rejects(shelf.replace({ course: { ...large, version: 2 } }), { kind: 'course-too-large' });
    assert.equal((await shelf.get(COURSE_ID))?.course.version, 1);
  });

  it('forgets a course that is removed, and takes it again', async () => {
    await shelf.save({ course: aCourse(), origin: made });
    await shelf.remove(COURSE_ID);
    assert.deepEqual(await shelf.list(), { courses: [], unreadable: 0 });
    assert.equal(await shelf.save({ course: aCourse(), origin: made }), 'added');
  });

  it('is no note of the notebook, which has no page for it', async () => {
    await shelf.save({ course: aCourse(), origin: made });
    await store.rows.documents.put(document('d1'));
    assert.deepEqual((await store.rows.documents.list()).filter((row) => isNoteDocument(row)).map(({ id }) => id), ['d1']);
  });

  it('hands out the parts of one language only', async () => {
    await shelf.save({ course: aCourse({ parts: [aPart('p1'), aPart('p2')] }), origin: made });
    await shelf.save({ course: aCourse({ id: OTHER_ID, lang: 'de' }), origin: made });
    const { units, tags } = await shelf.parts('tr');
    assert.deepEqual(units.map(({ id }) => id), [`own:${COURSE_ID}:p1`, `own:${COURSE_ID}:p2`]);
    assert.deepEqual(tags.map(({ unit }) => unit), units.map(({ id }) => id));
  });
});

const nameOf = (title: string): string => toCourseFile(aCourse({ title })).name;

function refusalOf(text: string): CourseRefusal | null {
  const read = readCourseFile(text);
  return read.ok ? null : read.refusal;
}

describe('one course as a file', () => {
  it('has the name of the course, in any language and without what a file system refuses', () => {
    assert.equal(nameOf('Where something is'), 'kenning-course-Where-something-is.json');
    assert.equal(nameOf('Dedikodu: "-miş" / ../İşte?'), 'kenning-course-Dedikodu-miş-İşte.json');
    assert.equal(nameOf('???'), `kenning-course-${COURSE_ID}.json`);
  });

  it('comes back as the same course, and holds nothing about the reader', async () => {
    await shelf.save({ course: aCourse(), origin: { from: 'community', version: 1 } });
    const found = await shelf.get(COURSE_ID);
    const { text } = toCourseFile(found?.course ?? aCourse({ id: OTHER_ID }));
    assert.deepEqual(Object.keys(JSON.parse(text)).toSorted(), Object.keys(aCourse()).toSorted());
    assert.deepEqual(readCourseFile(text), { ok: true, course: aCourse() });
  });

  it('may be laid out for reading, also when that takes more room than a course may', () => {
    const course = courseOfBytes(OWN_COURSE_BYTES);
    const text = JSON.stringify(course, null, 2);
    assert.ok(text.length > bytesOf(course));
    assert.equal(readCourseFile(text).ok, true);
  });

  it('is refused with the reason when it is no course or too large', () => {
    assert.equal(refusalOf('Dear reader'), 'invalid');
    assert.equal(refusalOf('[]'), 'invalid');
    assert.equal(refusalOf(JSON.stringify({ ...aCourse(), wish: 'my private wish' })), 'invalid');
    assert.equal(refusalOf(JSON.stringify(courseOfBytes(OWN_COURSE_BYTES + 1))), 'too-large');
    assert.equal(refusalOf(' '.repeat(10_000_000)), 'too-large');
  });

  it('does not say that a person has read the course, because anybody can write that into a file', () => {
    const { checked } = aCourse();
    const read = readCourseFile(JSON.stringify(aCourse({ checked: { ...checked, readBy: 'A professor' } })));
    assert.equal(read.ok ? read.course.checked.readBy : 'refused', null);
  });
});

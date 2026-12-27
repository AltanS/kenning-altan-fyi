/** Two contents of one course under one number: what counts as the same, and what the copy is. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { asShared, contentHash, contentName, copyId, copyOf, isSameCourse, markOf } from '#app/lib/own-course/copy';
import { readCourse } from '#app/lib/own-course/course-row';
import { OWN_COURSE_BYTES, type OwnCourse } from '#app/lib/own-course/format';
import { aCourse, COURSE_ID, courseOfBytes } from './courses';

const fromFile = (course: OwnCourse): OwnCourse => ({ ...course, madeBy: { ...course.madeBy, how: 'file' } });
/** The hash of this course before the device knew it. The rows of the server keep theirs. */
const STORED_HASH = 'UjB3gNGIBGuNl4maQRKqCaRUzRHYFYlGm-XW_CRsFMA';

describe('the same course', () => {
  it('is the same by what a learner reads, whatever its number is and however it got here', () => {
    assert.ok(isSameCourse(aCourse(), fromFile(aCourse({ version: 7 }))));
    assert.equal(contentName(aCourse()), contentName(fromFile(aCourse({ version: 7 }))));
  });

  it('is the same when only who wrote it and what was checked differ', () => {
    const { madeBy, checked } = aCourse();
    const again = aCourse({ madeBy: { ...madeBy, advanced: { via: 'ollama', model: 'c/other' }, day: '2027-01-01' }, checked: { ...checked, changed: checked.changed + 3 } });
    assert.ok(isSameCourse(aCourse(), again));
    assert.equal(contentHash(again), contentHash(aCourse()));
  });

  it('has the hash that the server has stored for it', () => {
    assert.equal(contentHash(aCourse({ version: 9 })), STORED_HASH);
  });

  it('is another one after a single changed text', () => {
    assert.equal(isSameCourse(aCourse(), aCourse({ goal: 'Another goal.' })), false);
    assert.notEqual(contentName(aCourse()), contentName(aCourse({ goal: 'Another goal.' })));
  });
});

describe('the copy of a course', () => {
  const course = aCourse({ version: 3 });

  it('is a course of its own in its first version, and names the old one', () => {
    const copy = copyOf(course);
    assert.deepEqual(readCourse(copy), { ok: true, course: copy });
    assert.notEqual(copy.id, COURSE_ID);
    assert.deepEqual([copy.version, copy.from], [1, { id: COURSE_ID, version: 3 }]);
    assert.ok(isSameCourse(copy, course));
    assert.equal(copy.id, copyId(markOf(course)));
  });

  it('has the same id on every device, and another one for another content or number', () => {
    assert.equal(copyOf(course).id, copyOf(fromFile(course)).id);
    const others = [aCourse({ version: 4 }), aCourse({ version: 3, goal: 'Another goal.' }), aCourse({ version: 3, id: 'z'.repeat(16) })];
    assert.equal(new Set([course, ...others].map((each) => copyOf(each).id)).size, 4);
  });

  it('is never too large, also of the largest course', () => {
    const copy = copyOf(courseOfBytes(OWN_COURSE_BYTES));
    assert.deepEqual(readCourse(copy), { ok: true, course: copy });
    assert.deepEqual(readCourse(courseOfBytes(OWN_COURSE_BYTES + 1)), { ok: false, refusal: 'too-large' });
  });

  it('is known to the community under the old name, unless somebody shared it as a course of its own', () => {
    const { id, version } = asShared(copyOf(course));
    assert.deepEqual({ id, version }, { id: COURSE_ID, version: 3 });
    const theirs = aCourse({ id: 'y'.repeat(16), from: { id: COURSE_ID, version: 3 } });
    assert.equal(asShared(theirs).id, theirs.id);
    assert.equal(asShared(course).id, COURSE_ID);
  });
});

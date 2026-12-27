/** The server judges an own course like the device does, and says why it takes one not. */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { contentName, copyOf } from '#app/lib/own-course/copy';
import { OWN_COURSE_BYTES } from '#app/lib/own-course/format';
import type { DocumentRow } from '#app/lib/store/ports';
import { ROW_BYTES } from '#app/lib/sync/wire';
import { checkRows } from '#app/middleware/sync/push-body';
import { aCourse, aCourseRow, courseOfBytes } from '../own-course/courses';
import { document, NOW } from '../store/fixtures';

/** null: taken. */
function reasonOf({ id, ...p }: Omit<DocumentRow, 'kind'> & { kind: string }): string | null {
  const { accepted, rejected } = checkRows([{ c: 'documents', id, l: 1, d: 'phone', u: NOW, del: false, p: JSON.parse(JSON.stringify(p)) }]);
  assert.equal(accepted.length + rejected.length, 1);
  return rejected[0]?.reason ?? null;
}

const good: DocumentRow = aCourseRow(aCourse(), { from: 'community', version: 1 });

describe('a pushed own course', () => {
  it('is taken, up to its own limit', () => {
    assert.equal(reasonOf(good), null);
    assert.equal(reasonOf(aCourseRow(courseOfBytes(OWN_COURSE_BYTES))), null);
  });

  it('is too large over its own limit, although the row would fit', () => {
    const row = aCourseRow(courseOfBytes(OWN_COURSE_BYTES + 1));
    assert.ok(JSON.stringify(row).length < ROW_BYTES.documents);
    assert.equal(reasonOf(row), 'too-large');
  });

  it('is invalid when it is no course, or when the row says something else than the course', () => {
    assert.equal(reasonOf({ ...good, body: { kind: 'own-course' } }), 'invalid');
    assert.equal(reasonOf({ ...good, body: { ...aCourse(), wish: 'private' } }), 'invalid');
    assert.equal(reasonOf({ ...good, id: 'own-course:zzzzzzzzzzzzzzzz' }), 'invalid');
    assert.equal(reasonOf({ ...good, title: 'Another title' }), 'invalid');
    const { origin: _origin, ...withoutOrigin } = good;
    assert.equal(reasonOf(withoutOrigin), 'invalid');
  });

  it('is taken as a copy of the largest course too, with everything that it was made from', () => {
    const copy = aCourseRow(copyOf(courseOfBytes(OWN_COURSE_BYTES)), { from: 'community', version: 1 });
    assert.equal(reasonOf({ ...copy, before: Array.from({ length: 40 }, () => contentName(aCourse())) }), null);
  });

  it('is taken when a newer app wrote it, as long as it stands under its own id', () => {
    const newer = { ...good, body: { ...aCourse(), schema: 2, songs: ['one'] }, origin: { from: 'a place of next year' } };
    assert.equal(reasonOf(newer), null);
    assert.equal(reasonOf({ ...newer, id: 'own-course:zzzzzzzzzzzzzzzz' }), 'invalid');
    // A place that nobody knows is only the business of a newer app.
    assert.equal(reasonOf({ ...good, origin: newer.origin }), 'invalid');
  });

  it('is one kind of document among others, which are taken as before', () => {
    assert.equal(reasonOf(document('d1', { body: { anything: 1 } })), null);
    assert.equal(reasonOf({ ...good, kind: 'a kind of next year' }), 'invalid');
  });
});

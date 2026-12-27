/** The words between the screens and the server. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ownCourseSchema } from '#app/lib/own-course/format';
import { COURSE_LICENCE, courseIdSchema, courseQuerySchema, reportRequestSchema } from '#app/lib/shared-courses/contract';
import { sampleCourse } from '../../fixtures/own-course';

describe('the contract of the shared courses', () => {
  it('takes exactly the ids that a course can have', () => {
    for (const id of ['abcdefgh12345678', 'abcdefgh1234567', 'abcdefgh123456789', 'ABCDEFGH12345678', 'mine', 'abcdefgh1234567\u0000', '../../../../../..']) {
      assert.equal(courseIdSchema.safeParse(id).success, ownCourseSchema.safeParse(sampleCourse({ id })).success, id);
    }
  });

  it('reads a filter, and refuses one that it does not know', () => {
    assert.deepEqual(courseQuerySchema.parse({}), { page: 1 });
    assert.deepEqual(courseQuerySchema.parse({ lang: 'tr', level: 'B1', explainIn: 'de', page: '3', utm: 'x' }), { lang: 'tr', level: 'B1', explainIn: 'de', page: 3 });
    for (const wrong of [{ lang: 'xx' }, { level: 'C2' }, { explainIn: 'tr' }, { page: '0' }, { page: '1.5' }, { page: 'x' }, { page: '9999' }]) {
      assert.equal(courseQuerySchema.safeParse(wrong).success, false, JSON.stringify(wrong));
    }
  });

  it('opens the community under CC0, with a text and a deed in each language', () => {
    assert.equal(COURSE_LICENCE.id, 'cc0-1.0');
    for (const text of Object.values(COURSE_LICENCE.text)) assert.match(text, /CC0 1\.0 Universal/);
    for (const [language, deed] of Object.entries(COURSE_LICENCE.deed)) assert.equal(deed, `https://creativecommons.org/publicdomain/zero/1.0/deed.${language}`);
  });

  it('takes the unseen characters out of a report, and keeps the line breaks', () => {
    const report = { version: 1, exercise: null, reason: 'other', wantsAnswer: false };
    assert.equal(reportRequestSchema.parse({ ...report, text: ' one\u202e\ntwo\u0000 \ud83d ' }).text, 'one\ntwo');
    assert.equal(reportRequestSchema.parse({ ...report, text: ' \u200b ' }).text, null);
    assert.equal(reportRequestSchema.safeParse({ ...report, text: 'x'.repeat(501) }).success, false);
    assert.equal(reportRequestSchema.safeParse({ ...report, text: null, email: 'me@example.com' }).success, false);
  });
});

/**
 * What anybody may read, and what anybody may report.
 */
import { decide, newOperator, newReader, openPage, publish, report, routes, rowsOf, shareOk, takeBack, today, visitCourse, visitList } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { desc, eq } from 'drizzle-orm';
import { RouterContextProvider } from 'react-router';

import { COURSE_LIMITS, courseListSchema } from '../../../app/lib/shared-courses/contract';
import { contentHash } from '../../../app/lib/own-course/copy';
import { writerSchema } from '../../../app/lib/shared-courses/writer';
import { readCourse } from '../../../app/lib/own-course/course-row';
import { ownCourseSchema } from '../../../app/lib/own-course/format';
import { getRawDb } from '../../../drizzle/db';
import { courseReports, sharedCourses } from '../../../drizzle/schema';
import { newId, sampleCourse } from '../../fixtures/own-course';

async function publicCourse(over: Parameters<typeof sampleCourse>[0] = {}, publicName: string | null = null) {
  const [author, operator, course] = [await newReader(), await newOperator(), sampleCourse(over)];
  await shareOk(author, course, publicName);
  await publish(operator, course);
  return { author, operator, course };
}

async function list(search: string) {
  const response = await openPage(`/api/v2/courses${search}`);
  assert.equal(response.status, 200);
  return courseListSchema.parse(await response.json());
}

describe('the public list', () => {
  it('names a course with what a learner needs to choose, and nothing else', async () => {
    const { course } = await publicCourse({ lang: 'es', level: 'C1', explainIn: 'de', rough: true }, 'Marta');
    const response = await openPage('/api/v2/courses?lang=es&level=C1&explainIn=de');
    assert.deepEqual((await response.json()).courses, [
      {
        id: course.id,
        version: 1,
        title: course.title,
        goal: course.goal,
        lang: 'es',
        level: 'C1',
        explainIn: 'de',
        parts: 1,
        exercises: 8,
        sharedBy: 'Marta',
        readBy: null,
        rough: true,
        writer: writerSchema.parse(ownCourseSchema.parse(course).madeBy.advanced),
        contentHash: contentHash(ownCourseSchema.parse(course)),
        day: today(),
      },
    ]);
  });

  it('carries the hash that a device finds for the course that it gets, so the two can be compared', async () => {
    const { course } = await publicCourse({ level: 'B1' });
    const card = (await list('?level=B1')).courses.find(({ id }) => id === course.id);
    const got = readCourse((await (await openPage(`/api/v2/courses/${course.id}`)).json()).course);
    assert.ok(got.ok);
    assert.equal(card?.contentHash, contentHash(got.course));
  });

  it('filters, has pages, and begins with the newest', async () => {
    const { course, operator, author } = await publicCourse({ level: 'B2' });
    const [row] = await rowsOf(course.id);
    assert.ok(row);
    const more = COURSE_LIMITS.page + 1;
    await getRawDb()
      .insert(sharedCourses)
      .values(Array.from({ length: more }, (_, index) => Object.assign({}, row, { courseId: newId(), contentHash: newId(), decidedAt: new Date(1_800_000_000_000 + index), decidedBy: operator.userId, userId: author.userId })));

    const first = await list('?level=B2');
    const second = await list('?level=B2&page=2');
    assert.deepEqual([first.total, first.pages, first.page, first.courses.length], [more + 1, 2, 1, COURSE_LIMITS.page]);
    assert.equal(new Set([...first.courses, ...second.courses].map(({ id }) => id)).size, more + 1);
    const rows = await getRawDb().select({ id: sharedCourses.courseId }).from(sharedCourses).where(eq(sharedCourses.level, 'B2')).orderBy(desc(sharedCourses.decidedAt));
    assert.deepEqual([...first.courses, ...second.courses].map(({ id }) => id), rows.map(({ id }) => id), 'the newest is first, also over two pages');
    assert.deepEqual((await list('?level=B2&page=9')).courses, []);
    assert.deepEqual(await list('?level=B2&lang=de'), { courses: [], page: 1, pages: 1, total: 0 });
    for (const wrong of ['?lang=xx', '?page=0', '?level=%00', '?page=-1']) {
      const refused = await openPage(`/api/v2/courses${wrong}`);
      assert.deepEqual([refused.status, refused.headers.get('Cache-Control')], [400, 'no-store'], wrong);
    }
  });
});

describe('a public answer', () => {
  it('is the same bytes for everybody, and may be kept', async () => {
    const { course, author } = await publicCourse();
    for (const path of [`/api/v2/courses/${course.id}`, '/api/v2/courses?lang=tr']) {
      const [stranger, writer] = [await openPage(path), await openPage(path, { reader: author })];
      assert.equal(stranger.headers.get('Cache-Control'), 'public, max-age=300');
      assert.equal(stranger.headers.get('Set-Cookie'), null);
      assert.match(stranger.headers.get('Content-Type') ?? '', /^application\/json/);
      const tag = stranger.headers.get('ETag') ?? '';
      assert.equal(writer.headers.get('ETag'), tag);
      assert.equal(await writer.text(), await stranger.text());

      const again = await openPage(path, { headers: { 'If-None-Match': `"other", ${tag}` } });
      assert.deepEqual([again.status, await again.text()], [304, '']);
    }
  });

  it('knows only what is public', async () => {
    const author = await newReader();
    const course = sampleCourse();
    await shareOk(author, course);
    for (const id of [course.id, newId(), 'x', '%00', '%27%20or%201%3D1']) {
      const answer = await openPage(`/api/v2/courses/${id}`, { reader: author });
      assert.deepEqual([answer.status, answer.headers.get('Cache-Control'), await answer.json()], [404, 'no-store', { error: 'not-found' }], id);
    }
  });

  it('says no to another method in JSON', async () => {
    const request = new Request('https://kenning.test/api/v2/courses', { method: 'POST', body: '{}' });
    const args = { request, url: new URL(request.url), pattern: '/api/v2/courses', params: {}, context: new RouterContextProvider() };
    for (const route of [routes.listRoute, routes.courseRoute]) {
      const answer = await route.action(args);
      assert.deepEqual([answer.status, await answer.json()], [405, { error: 'method-not-allowed' }]);
    }
  });
});

const about = { version: 1, exercise: null, reason: 'language', text: null, wantsAnswer: false };

function stored(id: string) {
  return getRawDb().select().from(courseReports).where(eq(courseReports.courseId, id));
}

async function statusOfReport(id: string, over: Partial<{ version: number; exercise: string }> = {}): Promise<number> {
  return (await report({ id, json: { ...about, ...over } })).status;
}

describe('a report', () => {
  it('needs no account, and keeps no trace of who sent it', async () => {
    const { course, operator, author } = await publicCourse();
    const json = { ...about, exercise: 'ex0002', text: ' <b>Wrong</b>\u202e, it is "-da". ' };
    // Signed in, but not asking for an answer: the account is not stored either.
    assert.deepEqual(await report({ id: course.id, json, reader: author }), { status: 200, body: { received: true } });
    const [row] = await stored(course.id);
    assert.ok(row);
    const { id, createdAt, ...rest } = row;
    assert.ok(id && createdAt);
    assert.deepEqual(rest, {
      courseId: course.id,
      version: 1,
      exerciseId: 'ex0002',
      reason: 'language',
      text: '<b>Wrong</b>, it is "-da".',
      state: 'open',
      reporterUserId: null,
      doneAt: null,
    });

    const { reports } = await visitCourse(operator, course.id);
    assert.deepEqual(reports, [{ id, courseId: course.id, version: 1, title: course.title, exerciseId: 'ex0002', reason: 'language', text: rest.text, answerTo: null, day: today() }]);
    assert.ok((await visitList(operator)).reports.some((line) => line.id === id));
    assert.equal(await decide(operator, course.id, { intent: 'report-done', reportId: id }), null);
    assert.equal((await visitList(operator)).reports.some((line) => line.id === id), false);
  });

  it('names a person only when that person wants an answer', async () => {
    const { course, operator } = await publicCourse();
    const reader = await newReader('curious');
    const json = { ...about, wantsAnswer: true };
    assert.deepEqual(await report({ id: course.id, json }), { status: 401, body: { error: 'unauthorized' } });
    assert.deepEqual(await stored(course.id), []);
    assert.equal((await report({ id: course.id, json, reader })).status, 200);
    assert.equal((await stored(course.id))[0]?.reporterUserId, reader.userId);
    assert.equal((await visitCourse(operator, course.id)).reports[0]?.answerTo, reader.userId);
  });

  it('is about something that can be read, or was until the next version', async () => {
    const { course, author, operator } = await publicCourse();
    const waiting = sampleCourse();
    await shareOk(author, waiting);
    for (const id of [waiting.id, newId(), '%00']) assert.equal(await statusOfReport(id), 404);
    assert.equal(await statusOfReport(course.id, { version: 2 }), 404);
    assert.equal(await statusOfReport(course.id, { exercise: '9.99' }), 400);

    const second = { ...course, version: 2, title: `Second ${course.id}` };
    await shareOk(author, second);
    assert.equal(await statusOfReport(course.id, { version: 2 }), 404);
    await publish(operator, second);
    assert.deepEqual([await statusOfReport(course.id), await statusOfReport(course.id, { version: 2 })], [200, 200]);

    await takeBack(author, course.id);
    assert.equal(await statusOfReport(course.id), 404);
    assert.deepEqual((await stored(course.id)).map(({ state }) => state), ['done', 'done']);
  });

  it('is about nothing any more when the course was taken down, whatever the version', async () => {
    const { course, author, operator } = await publicCourse();
    const second = { ...course, version: 2, title: `Second ${course.id}` };
    await shareOk(author, second);
    await publish(operator, second);
    await decide(operator, course.id, { intent: 'take-down', version: '2', reason: 'insult' });
    assert.deepEqual([await statusOfReport(course.id), await statusOfReport(course.id, { version: 2 })], [404, 404]);
  });

  it('is refused when it is no report', async () => {
    const { course } = await publicCourse();
    const hostile = [null, [], { ...about, reason: 'x' }, { ...about, text: 'x'.repeat(501) }, { ...about, version: '1' }, { ...about, email: 'me@example.com' }, { ...about, text: 'x'.repeat(10_000) }];
    for (const json of hostile) assert.deepEqual(await report({ id: course.id, json }), { status: 400, body: { error: 'invalid-body' } });
    assert.deepEqual(await stored(course.id), []);
  });

  it('can be sent a few times an hour from one address', async () => {
    const { course } = await publicCourse();
    const send = async (address: string) => (await report({ id: course.id, json: about, address })).status;
    for (let sent = 0; sent < COURSE_LIMITS.reportsPerHour; sent += 1) assert.equal(await send(`2001:db8:0:7::${sent}`), 200);
    assert.equal(await send('2001:db8:0:7:ffff::1'), 429);
    assert.equal(await send('2001:db8:0:8::1'), 200);
  });

  it('is not stored any more when the owner has enough to read', async () => {
    const { course } = await publicCourse();
    await getRawDb().insert(courseReports).values(Array.from({ length: COURSE_LIMITS.openReports }, () => ({ courseId: course.id, version: 1, reason: 'other' as const })));
    assert.equal((await report({ id: course.id, json: about })).status, 200);
    assert.equal((await stored(course.id)).length, COURSE_LIMITS.openReports);
  });
});

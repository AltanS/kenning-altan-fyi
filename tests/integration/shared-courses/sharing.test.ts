/**
 * Giving a course to the community, and taking it back.
 */
import { isPublic, LICENCE, mine, newOperator, newReader, publish, routes, rowsOf, share, shareOk, statesOf, takeBack, today, type Reader } from './harness';

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { COURSE_LICENCE, COURSE_LIMITS } from '../../../app/lib/shared-courses/contract';
import { serveShare } from '../../../app/middleware/shared-courses/share';
import { getRawDb } from '../../../drizzle/db';
import { sharedCourses } from '../../../drizzle/schema';
import { newId, sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';
import { read, send } from '../sync/harness';
import { refusal } from '../sync/schemas';

/** The headers of a request that the sync guard lets through. */
function signedIn(reader: Reader) {
  return { Cookie: reader.cookie, 'X-Kenning-Sync': '2', 'X-Kenning-Expected-User': String(reader.userId) };
}

/** Straight to the route, because `share` empties the limiter first. */
async function shareNonsense(reader: Reader): Promise<number> {
  const json = { course: 'x', publicName: null, licence: LICENCE.id };
  return (await send(routes.openShareRoute, { path: '/api/v2/courses/share', reader, json })).status;
}

interface PostgresError {
  constraint?: string;
  cause?: { constraint?: string };
}

function refusedBy(constraint: string): (error: PostgresError) => boolean {
  return (error) => (error.constraint ?? error.cause?.constraint) === constraint;
}

describe('sharing a course', () => {
  it('puts it in front of its author and the owner, and of nobody else', async () => {
    const [author, other] = await Promise.all([newReader(), newReader()]);
    const course = sampleCourse({ checked: { solvedBlind: 8, changed: 0, dropped: 0, readBy: 'Somebody Famous' } });
    await shareOk(author, course, 'Ayşe K.');

    assert.equal(await isPublic(course.id), false);
    assert.deepEqual(await mine(other), []);
    assert.deepEqual(await mine(author), [
      { id: course.id, version: 1, title: course.title, lang: 'tr', level: 'A1', explainIn: 'en', sharedBy: 'Ayşe K.', state: 'waiting', reason: null, day: today() },
    ]);
    const [row] = await rowsOf(course.id);
    assert.equal(row?.userId, author.userId);
    assert.equal(row.body?.checked.readBy, null);
    assert.equal(row.readBy, null);
    assert.equal(row.licence, LICENCE.id);
    assert.ok(Date.now() - row.licenceAgreedAt.getTime() < 60_000);
  });

  it('needs a licence, and the one of today', async () => {
    const reader = await newReader();
    const course = sampleCourse();
    const path = '/api/v2/courses/share';
    const said = async (route: typeof routes.shareRoute | typeof routes.openShareRoute, licence: string | null) => {
      const response = await send(route, { path, reader, json: { course, publicName: null, licence } });
      return { status: response.status, body: await response.json() };
    };
    const answer = await said(routes.openShareRoute, 'cc-by-1');
    assert.deepEqual(answer, { status: 409, body: { error: 'other-licence' } });
    assert.equal((await said(routes.openShareRoute, null)).status, 400);

    const closed = await serveShare({ request: new Request(`https://kenning.test${path}`, { method: 'POST', headers: signedIn(reader), body: '{' }), licence: null });
    assert.deepEqual([closed.status, await closed.json()], [403, { error: 'not-open-yet' }]);
    // The real route says what the constant says.
    assert.equal((await said(routes.shareRoute, LICENCE.id)).status, COURSE_LICENCE === null ? 403 : 409);
    assert.deepEqual(await mine(reader), []);
  });

  it('refuses in the order of the sync endpoints', async () => {
    const [reader, other] = await Promise.all([newReader(), newReader()]);
    const { mineRoute, openShareRoute, shareRoute, takeBackRoute } = routes;
    const asked = [
      { route: shareRoute, path: '/api/v2/courses/share', method: 'POST', wrongMethod: 'GET' },
      { route: openShareRoute, path: '/api/v2/courses/share', method: 'POST', wrongMethod: 'GET' },
      { route: mineRoute, path: '/api/v2/courses/mine', method: 'GET', wrongMethod: 'POST' },
      { route: takeBackRoute, path: '/api/v2/courses/abcdefgh12345678/take-back', method: 'POST', wrongMethod: 'GET' },
    ] as const;
    for (const { route, path, method, wrongMethod } of asked) {
      const refused = async (call: Omit<Parameters<typeof send>[1], 'path'>) => read(await send(route, { path, ...call }), refusal);
      const otherAccount = { 'X-Kenning-Expected-User': String(other.userId) };
      assert.deepEqual(await refused({ method: wrongMethod }), { status: 405, body: { error: 'method-not-allowed' } });
      assert.deepEqual(await refused({ method, headers: { 'X-Kenning-Sync': '1' } }), { status: 426, body: { error: 'client-too-old' } });
      assert.deepEqual(await refused({ method }), { status: 401, body: { error: 'unauthorized' } });
      assert.deepEqual(await refused({ method, reader, headers: otherAccount }), { status: 412, body: { error: 'account-mismatch' } });
    }
  });

  it('stores nothing of a hostile body, and never fails on one', async () => {
    const reader = await newReader();
    const good = sampleCourse();
    const manyItems = samplePart({ items: Array.from({ length: 10_000 }, () => sampleItem('1.01')) });
    const hostile = {
      'not a course': 'x',
      'nothing': null,
      'an address': { ...good, title: 'http://example.com' },
      'a hidden character': { ...good, title: 'paypal\u202emoc.lapyap' },
      'a zero byte': { ...good, title: 'a\u0000b' },
      'half of a character': { ...good, title: 'a\ud83d' },
      'an unknown field': { ...good, state: 'public', userId: 1 },
      'an id of another form': { ...good, id: "'; drop table users; --" },
      'a version beyond the column': { ...good, version: 2 ** 40 },
      'an id twice': { ...good, parts: [samplePart(), samplePart()] },
      'an unknown mistake': { ...good, parts: [samplePart({ mistakes: [{ id: 'else', say: 'Else.' }] })] },
      'a course explained in itself': { ...good, lang: 'en' },
    };
    for (const [name, course] of Object.entries(hostile)) {
      const said = await share(reader, course);
      assert.deepEqual([said.status, said.said, said.faults > 0], [400, 'invalid-course', true], name);
    }
    assert.deepEqual(await share(reader, { ...good, parts: [manyItems] }), { status: 413, said: 'course-too-large', faults: 0 });

    const raw = async (body: string) => (await send(routes.openShareRoute, { path: '/api/v2/courses/share', reader, body })).status;
    const brackets = 25_000;
    assert.equal(await raw('{'), 400);
    assert.equal(await raw(`{"course":${'['.repeat(brackets)}${']'.repeat(brackets)},"publicName":null,"licence":"test-1"}`), 400);
    assert.equal(await raw(JSON.stringify({ course: good, publicName: null, licence: LICENCE.id, userId: 1 })), 400);
    assert.equal(await raw(JSON.stringify({ course: good, licence: LICENCE.id })), 400);
    assert.deepEqual(await mine(reader), []);
  });

  it('gives a tag back as the text that it is', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const course = sampleCourse({ title: '<img src=x onerror=alert(1)>' });
    await shareOk(author, course);
    await publish(operator, course);
    assert.equal((await mine(author))[0]?.title, course.title);
  });

  it('answers the same when the first answer got lost', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const course = sampleCourse();
    await shareOk(author, course);
    await shareOk(author, course);
    await publish(operator, course);
    assert.deepEqual(await share(author, course), { status: 200, said: 'public', faults: 0 });
    assert.equal((await rowsOf(course.id)).length, 1);
  });
});

describe('an id and a content that are there already', () => {
  it('leaves an id with the account that shared it first', async () => {
    const [author, other] = await Promise.all([newReader(), newReader()]);
    const course = sampleCourse();
    await shareOk(author, course);
    assert.equal((await share(other, sampleCourse({ id: course.id, version: 2 }))).said, 'id-taken');
    assert.deepEqual(await takeBack(other, course.id), { status: 404, body: { error: 'not-found' } });
    assert.deepEqual(await statesOf(author, course.id), ['v1 waiting']);

    // Also after the author took it back.
    await takeBack(author, course.id);
    assert.equal((await share(other, sampleCourse({ id: course.id, version: 2 }))).said, 'id-taken');
  });

  it('takes the same content once, whoever sends it and under whatever id', async () => {
    const [author, other] = await Promise.all([newReader(), newReader()]);
    const course = sampleCourse();
    await shareOk(author, course);
    for (const reader of [author, other]) {
      assert.deepEqual(await share(reader, { ...course, id: newId() }), { status: 409, said: 'same-content', faults: 0 });
    }
    assert.equal((await share(author, { ...course, version: 2 })).said, 'same-content');

    // What an author took back comes again from the author or not at all.
    await takeBack(author, course.id);
    assert.equal((await share(other, { ...course, id: newId() })).said, 'same-content');
    await shareOk(author, course);
    assert.deepEqual(await statesOf(author, course.id), ['v1 waiting']);
  });

  it('stores one of two copies that arrive at the same time', async () => {
    const readers = await Promise.all([newReader(), newReader(), newReader()]);
    const course = sampleCourse();
    const said = await Promise.all(readers.map((reader) => share(reader, { ...course, id: newId() })));
    assert.deepEqual(said.map((answer) => answer.said).toSorted(), ['same-content', 'same-content', 'waiting']);
  });

  it('takes a version only once, and only upwards', async () => {
    const author = await newReader();
    const course = sampleCourse({ version: 3 });
    await shareOk(author, course);
    for (const version of [1, 3]) {
      assert.equal((await share(author, { ...course, version, title: `Changed ${newId()}` })).said, 'old-version');
    }
    // Nobody has read version 3 yet, so version 4 takes its place in the queue.
    await shareOk(author, { ...course, version: 4, title: `Better ${course.id}` });
    assert.deepEqual(await statesOf(author, course.id), ['v4 waiting']);
  });
});

describe('the limits of one account', () => {
  it(`lets ${COURSE_LIMITS.waiting} courses wait, also when all arrive at once`, async () => {
    const author = await newReader();
    const courses = Array.from({ length: COURSE_LIMITS.waiting + 3 }, () => sampleCourse());
    const said = await Promise.all(courses.map((course) => share(author, course)));
    assert.equal(said.filter((answer) => answer.said === 'waiting').length, COURSE_LIMITS.waiting);
    assert.equal(said.filter((answer) => answer.said === 'too-many-waiting').length, 3);

    // A better version of one that waits is no sixth course.
    const [first] = await mine(author);
    assert.ok(first);
    await shareOk(author, sampleCourse({ id: first.id, version: 2 }));
    await takeBack(author, first.id);
    await shareOk(author, sampleCourse());
  });

  it('checks some courses an hour and no more', async () => {
    const [busy, quiet] = await Promise.all([newReader(), newReader()]);
    for (let sent = 0; sent < COURSE_LIMITS.sharesPerHour; sent += 1) assert.equal(await shareNonsense(busy), 400);
    assert.equal(await shareNonsense(busy), 429);
    assert.equal(await shareNonsense(quiet), 400);
  });
});

describe('the public name', () => {
  it('belongs to one account, and is never a title of authority', async () => {
    const [author, other] = await Promise.all([newReader(), newReader()]);
    const name = `Deniz ${newId().slice(0, 6)}`;
    await shareOk(author, sampleCourse(), name);
    await shareOk(author, sampleCourse(), name);
    assert.deepEqual(await share(other, sampleCourse(), name.toUpperCase()), { status: 409, said: 'name-taken', faults: 0 });
    for (const wrong of ['', 'x', 'Admin', 'Kenning', '<b>me</b>', 'a\u202eb', 'x'.repeat(33)]) {
      assert.equal((await share(other, sampleCourse(), wrong)).said, 'invalid-name', wrong);
    }
  });
});

describe('taking a course back', () => {
  it('takes every version away, and its content off the server', async () => {
    const [author, operator] = await Promise.all([newReader(), newOperator()]);
    const course = sampleCourse();
    await shareOk(author, course);
    await publish(operator, course);
    await shareOk(author, { ...course, version: 2, title: `Second ${course.id}` });
    await publish(operator, { id: course.id, version: 2 });
    await shareOk(author, { ...course, version: 3, title: `Third ${course.id}` });
    assert.equal(await isPublic(course.id), true);

    assert.deepEqual(await takeBack(author, course.id), { status: 200, body: { id: course.id, state: 'withdrawn' } });
    assert.equal(await isPublic(course.id), false);
    assert.deepEqual(await statesOf(author, course.id), ['v3 withdrawn', 'v2 withdrawn', 'v1 withdrawn']);
    assert.deepEqual((await rowsOf(course.id)).map((row) => row.body), [null, null, null]);
    // The second tap says the same.
    assert.equal((await takeBack(author, course.id)).status, 200);
  });

  it('knows no course that never was', async () => {
    const reader = await newReader();
    for (const id of [newId(), 'x', '%00']) assert.equal((await takeBack(reader, id)).status, 404);
  });
});

describe('the tables themselves', () => {
  it('hold one public version, one waiting version and one copy, whatever the code does', async () => {
    const author = await newReader();
    const [first, second] = [sampleCourse(), sampleCourse()];
    await shareOk(author, first);
    await shareOk(author, second);
    const [row] = await rowsOf(first.id);
    assert.ok(row);
    const insert = (over: Partial<typeof row>) => getRawDb().insert(sharedCourses).values({ ...row, version: 2, contentHash: newId(), ...over });
    await assert.rejects(insert({}), refusedBy('shared_courses_one_waiting_idx'));
    await assert.rejects(insert({ state: 'refused', contentHash: row.contentHash }), refusedBy('shared_courses_content_idx'));
    await assert.rejects(insert({ state: 'withdrawn' }), refusedBy('shared_courses_body_check'));
    await assert.rejects(insert({ state: 'refused', readBy: 'Me' }), refusedBy('shared_courses_read_by_check'));
    await insert({ state: 'public' });
    await assert.rejects(insert({ version: 3, state: 'public' }), refusedBy('shared_courses_one_public_idx'));
  });
});

/** The client of the community believes no answer: a schema for each, and the checks of the device for a course. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { JsonValue } from '#app/lib/json';
import type { OwnCourse } from '#app/lib/own-course/format';
import { createCoursesClient } from '#app/lib/shared-courses/client';
import { sampleCourse, sampleItem, samplePart } from '../../fixtures/own-course';

const course = sampleCourse();

interface Seen {
  path: string;
  init: RequestInit;
}

interface Canned {
  status?: number;
  body?: JsonValue;
  /** An answer that is no JSON. */
  text?: string;
  seen?: Seen[];
}

function clientFor({ status = 200, body = null, text, seen = [] }: Canned) {
  return createCoursesClient(async (input, init = {}) => {
    seen.push({ path: String(input), init });
    return new Response(text ?? JSON.stringify(body), { status });
  });
}

const answerFor = (sent: JsonValue): JsonValue => ({ course: sent, sharedBy: null, readBy: 'Deniz', rough: false, day: '2026-12-26', licence: 'cc0-1.0' });
const asJson = (value: OwnCourse): JsonValue => JSON.parse(JSON.stringify(value));

describe('one course from the community', () => {
  it('is taken when it passes the schema and the checks', async () => {
    const answer = await clientFor({ body: answerFor(asJson(course)) }).get(course.id);
    assert.equal(answer.ok && answer.value.course.id, course.id);
  });

  it('is refused when it breaks the format or a check of the device', async () => {
    const [part] = course.parts;
    assert.ok(part !== undefined);
    const badAnswer = { ...sampleItem('1.01'), wrong: [{ answer: 'x', mistake: 'not-in-the-list' }] };
    const broken = [
      { ...course, title: 'see https://example.com' },
      Object.assign({}, course, { extra: true }),
      sampleCourse({ parts: [samplePart(), samplePart()] }),
      sampleCourse({ parts: [samplePart({ items: [...part.items.slice(1), badAnswer] })] }),
    ];
    for (const sent of broken) {
      const answer = await clientFor({ body: answerFor(asJson(sent)) }).get(course.id);
      assert.deepEqual(answer, { ok: false, problem: 'bad-course' });
    }
  });

  it('says that a newer app wrote it, instead of calling it broken', async () => {
    const newer = Object.assign({}, asJson(course), { schema: 2, songs: [] });
    assert.deepEqual(await clientFor({ body: answerFor(newer) }).get(course.id), { ok: false, problem: 'newer-app' });
  });

  it('is refused under another id than the one asked for, so it cannot replace a course here', async () => {
    const answer = await clientFor({ body: answerFor(asJson(course)) }).get('bbbbbbbbbbbbbbbb');
    assert.deepEqual(answer, { ok: false, problem: 'bad-course' });
  });

  it('says what went wrong when no course came', async () => {
    const cases: (Canned & { problem: string })[] = [
      { status: 404, body: { error: 'not-found' }, problem: 'not-found' },
      { status: 500, body: { error: 'server-error' }, problem: 'failed' },
      { status: 200, text: '<html>a hotel</html>', problem: 'failed' },
      { status: 200, body: { course: 1 }, problem: 'failed' },
    ];
    for (const { problem, ...reply } of cases) assert.deepEqual(await clientFor(reply).get(course.id), { ok: false, problem });
    const offline = createCoursesClient(async () => {
      throw new TypeError('no network');
    });
    assert.deepEqual(await offline.get(course.id), { ok: false, problem: 'offline' });
  });
});

describe('the headers of a call', () => {
  it('sends the session only where the reader is named', async () => {
    const seen: Seen[] = [];
    const client = clientFor({ body: { courses: [], page: 1, pages: 1, total: 0 }, seen });
    await client.list({ lang: 'tr', page: 2 });
    await client.mine({ userId: 7 });
    const [list, mine] = seen;
    assert.equal(list?.path, '/api/v2/courses?lang=tr&page=2');
    assert.equal(list?.init.credentials, 'omit');
    assert.equal(new Headers(list?.init.headers).get('X-Kenning-Expected-User'), null);
    assert.equal(mine?.init.credentials, 'same-origin');
    assert.equal(new Headers(mine?.init.headers).get('X-Kenning-Expected-User'), '7');
  });
});

describe('sharing, taking back and reporting', () => {
  const request = { course, publicName: null, licence: 'cc0-1.0' };

  it('passes on a refusal with its faults, and nothing that is no refusal of ours', async () => {
    const faults = [{ at: '1.01', says: 'no' }];
    const refused = await clientFor({ status: 400, body: { error: 'invalid-course', faults } }).share({ userId: 1, request });
    assert.deepEqual(refused, { ok: false, problem: 'invalid-course', faults });
    const signedOut = await clientFor({ status: 401, body: { error: 'unauthorized' } }).share({ userId: 1, request });
    assert.deepEqual(signedOut, { ok: false, problem: 'signed-out', faults: [] });
    const strange = await clientFor({ body: { id: 'x', version: 1, state: 'public' } }).share({ userId: 1, request });
    assert.deepEqual(strange, { ok: false, problem: 'failed', faults: [] });
  });

  it('knows a course that is decided already, and a report that was not received', async () => {
    const decided = await clientFor({ status: 409, body: { error: 'already-decided' } }).takeBack({ userId: 1, courseId: course.id });
    assert.deepEqual(decided, { ok: false, problem: 'already-decided' });
    const report = { version: 1, exercise: null, reason: 'other', text: null, wantsAnswer: false } as const;
    assert.deepEqual(await clientFor({ body: { received: false } }).report({ courseId: course.id, request: report }), { ok: false, problem: 'failed' });
    assert.deepEqual(await clientFor({ status: 429, body: {} }).report({ courseId: course.id, request: report }), { ok: false, problem: 'too-fast' });
  });
});

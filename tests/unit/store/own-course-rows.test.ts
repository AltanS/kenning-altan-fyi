/**
 * An own course gets into the store only when it is one, by whatever door it comes: a save, the server, a file,
 * or a row that a build before this one set aside. Each door says so when it takes nothing.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { JsonObject } from '#app/lib/json';
import { contentName, copyOf } from '#app/lib/own-course/copy';
import { courseRowId } from '#app/lib/own-course/course-row';
import { OWN_COURSE_BYTES, ownCourseSchema, type OwnCourse } from '#app/lib/own-course/format';
import { parseBackup, readBackup } from '#app/lib/store/backup';
import { KenningDb } from '#app/lib/store/db';
import { createDeviceStore, type DeviceStore } from '#app/lib/store/dexie-store';
import type { DocumentRow } from '#app/lib/store/ports';
import type { WireRow } from '#app/lib/sync/wire';
import { aCourse, aCourseRow, courseOfBytes, COURSE_ID } from '../own-course/courses';
import { confirmedClock, countingFold, document, NOW, NOW_S } from './fixtures';

const ME = 4;
const ROW_ID = `own-course:${COURSE_ID}`;

let devices = 0;
let name = '';
let device: DeviceStore;

beforeEach(async () => {
  devices += 1;
  name = `course-${devices}`;
  device = start();
  await device.store.device.adopt(ME);
});

function start(on = name): DeviceStore {
  return createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: on });
}

const good = aCourseRow(aCourse());
const { body: _body, ...outside } = good;

/** One thing wrong with each. */
const BAD = {
  'a body that is no course': { ...outside, body: { kind: 'own-course', title: good.title } },
  'no body': { ...outside, body: null },
  'an address of another site in it': aCourseRow({ ...aCourse(), goal: 'See www.example.com' }),
  'a field that a course does not have, such as the wish': { ...outside, body: { ...aCourse(), wish: 'my private wish' } },
  'the id of another course': { ...good, id: 'own-course:zzzzzzzzzzzzzzzz' },
  'another title outside than inside': { ...good, title: 'Another title' },
  'another language outside than inside': { ...good, from: 'de' },
  'a place that nobody knows': { ...outside, body: aCourse(), origin: { from: 'somewhere' } },
} as const satisfies Record<string, JsonObject | DocumentRow>;

function sent({ id, ...payload }: { id: string }): WireRow {
  return { c: 'documents', id, l: NOW_S, d: 'laptop', u: NOW, del: false, p: JSON.parse(JSON.stringify(payload)) };
}

async function pull(rows: readonly WireRow[], to = device): Promise<void> {
  await to.replicaOf(ME).applyPage({ epoch: 'e', rows: rows.map((row, index) => ({ ...row, seq: index + 1 })), cursor: rows.length });
}

describe('an own course that is saved', () => {
  it('is a document with the course in it, and says where it came from', async () => {
    await device.store.rows.documents.put(good);
    const saved = await device.store.rows.documents.get(ROW_ID);
    assert.deepEqual(saved?.body, aCourse());
    assert.deepEqual(saved?.origin, { from: 'made' });
  });

  it('is refused when it is no course, and nothing of it stays', async () => {
    const { documents } = device.store.rows;
    await assert.rejects(documents.put({ ...good, body: { kind: 'own-course' } }), { name: 'StoreError', kind: 'course-invalid' });
    assert.deepEqual(await documents.list(), []);
  });

  it('is refused with a reason of its own when it is too large, at exactly one byte too many', async () => {
    const { documents } = device.store.rows;
    await documents.put(aCourseRow(courseOfBytes(OWN_COURSE_BYTES)));
    await documents.remove(ROW_ID);
    await assert.rejects(documents.put(aCourseRow(courseOfBytes(OWN_COURSE_BYTES + 1))), { kind: 'course-too-large' });
    assert.deepEqual(await documents.list(), []);
  });

  it('leaves every other document as it was', async () => {
    const other = document('d1', { body: { anything: ['goes', 1] } });
    await device.store.rows.documents.put(other);
    assert.deepEqual((await device.store.rows.documents.get('d1'))?.body, other.body);
  });
});

describe('an own course from the server', () => {
  it('comes in', async () => {
    await pull([sent(good)]);
    assert.deepEqual((await device.store.rows.documents.get(ROW_ID))?.body, aCourse());
    assert.deepEqual(await device.unreadable(), []);
  });

  for (const [what, row] of Object.entries(BAD)) {
    it(`with ${what} is set aside with its text, and the page goes on`, async () => {
      await pull([sent(row), sent(document('d1'))]);
      assert.deepEqual((await device.store.rows.documents.list()).map(({ id }) => id), ['d1']);
      const [aside, ...more] = await device.unreadable();
      assert.deepEqual([aside?.source, aside?.id, more.length], ['server:documents', row.id, 0]);
    });
  }

  it('that is too large is set aside too', async () => {
    await pull([sent(aCourseRow(courseOfBytes(OWN_COURSE_BYTES + 1)))]);
    assert.deepEqual(await device.store.rows.documents.list(), []);
    assert.equal((await device.unreadable()).length, 1);
  });

  it('that a build before this one set aside is read at the next start', async () => {
    const db = new KenningDb({ name });
    await db.quarantine.bulkPut([sent(good), sent(BAD['another title outside than inside'])].map((row, index) => ({ source: 'server:documents', id: `${row.id}${index}`, text: JSON.stringify(row) })));
    db.close();
    const next = start();
    assert.deepEqual((await next.store.rows.documents.list()).map(({ id }) => id), [ROW_ID]);
    assert.equal((await next.unreadable()).length, 1, 'the bad one is still set aside');
  });
});

const now = () => NOW;

const NEWER = { ...good, body: { ...aCourse(), schema: 2, songs: ['one'] }, origin: { from: 'a place of next year' } };

async function only(from: DeviceStore) {
  const [row, ...more] = await from.store.rows.documents.list();
  assert.equal(more.length, 0);
  return { body: row?.body, origin: row?.origin };
}

describe('an own course of a newer app', () => {
  const { body, origin } = NEWER;

  it('comes in from the server as it is, and is not set aside', async () => {
    await pull([sent(NEWER)]);
    assert.deepEqual(await only(device), { body, origin });
    assert.deepEqual(await device.unreadable(), []);
  });

  it('is set aside under the id of another course, like every other one', async () => {
    await pull([sent({ ...NEWER, id: 'own-course:zzzzzzzzzzzzzzzz' })]);
    assert.deepEqual(await device.store.rows.documents.list(), []);
    assert.equal((await device.unreadable()).length, 1);
  });

  it('that a build before this one set aside comes in at the next start', async () => {
    const db = new KenningDb({ name });
    await db.quarantine.put({ source: 'server:documents', id: ROW_ID, text: JSON.stringify(sent(NEWER)) });
    db.close();
    const next = start();
    assert.deepEqual(await only(next), { body, origin });
    assert.deepEqual(await next.unreadable(), []);
  });

  it('goes through an export file without a change', async () => {
    await pull([sent(NEWER)]);
    const text = JSON.stringify(await readBackup({ source: device, now }));
    const other = start(`${name}-other`);
    assert.equal((await other.importBackup(parseBackup(text))).unreadable, 0);
    assert.deepEqual(await only(other), { body, origin });
  });

  it('is not written over by an old one, whatever its number is', async () => {
    await pull([sent(NEWER)]);
    await assert.rejects(device.store.rows.documents.put(aCourseRow(aCourse({ version: 9 }))), { kind: 'course-not-newer' });
    assert.deepEqual(await only(device), { body, origin });
  });
});

const stamped = (course: OwnCourse, lamport: number) => ({ ...aCourseRow(course), lamport, deviceId: 'laptop', updatedAt: NOW });

describe('an own course in the export file', () => {
  it('is in the full export as a document, and comes back whole', async () => {
    const community = aCourseRow(aCourse({ version: 3 }), { from: 'community', version: 2 });
    await device.store.rows.documents.put(community);
    const text = JSON.stringify(await readBackup({ source: device, now }));
    const other = start(`${name}-other`);
    const result = await other.importBackup(parseBackup(text));

    assert.deepEqual(result.added, { words: 0, lists: 0, notes: 0, courses: 1, answers: 0 });
    const { id, kind, at, title, from, to, body, origin } = (await other.store.rows.documents.get(ROW_ID)) ?? document('missing');
    assert.deepEqual({ id, kind, at, title, from, to, body, origin }, community);
  });

  for (const [what, row] of Object.entries(BAD)) {
    it(`with ${what} is counted as unreadable, and the rest of the file comes in`, async () => {
      const file = await readBackup({ source: device, now });
      const text = JSON.stringify({ ...file, data: { ...file.data, documents: [row, document('d1')] } });
      const result = await device.importBackup(parseBackup(text));
      assert.equal(result.unreadable, 1);
      assert.deepEqual((await device.store.rows.documents.list()).map(({ id }) => id), ['d1']);
    });
  }

  /** The goals of all courses, the copies marked. */
  const goals = async (): Promise<string[]> => {
    const rows = await device.store.rows.documents.list();
    return rows.map(({ body }) => ownCourseSchema.parse(body)).map(({ goal, from }) => (from === null ? goal : `copy: ${goal}`)).toSorted();
  };
  const read = async (rows: readonly DocumentRow[]) => {
    const file = await readBackup({ source: device, now });
    const { added, here, newerHere } = await device.importBackup(parseBackup(JSON.stringify({ ...file, data: { ...file.data, documents: rows } })));
    return { added: added.courses, here: here.courses, newerHere };
  };
  const mine = aCourse({ version: 2, goal: 'Mine' });
  const inFile = aCourse({ version: 2, goal: 'In the file' });

  for (const [what, lamport] of [['later', NOW_S + 60], ['earlier', 1]] as const) {
    it(`comes in beside the one here when both have one number, also when it was written ${what}`, async () => {
      await device.store.rows.documents.put(aCourseRow(mine));
      assert.deepEqual(await read([stamped(inFile, lamport)]), { added: 1, here: 0, newerHere: 0 });
      assert.deepEqual(await goals(), ['Mine', 'copy: In the file']);
      assert.deepEqual(await read([stamped(inFile, lamport)]), { added: 0, here: 1, newerHere: 0 });
      assert.deepEqual(await goals(), ['Mine', 'copy: In the file']);
    });
  }

  it('comes back as a copy after the learner deleted that copy, because reading the file asks for it', async () => {
    await device.store.rows.documents.put(aCourseRow(mine));
    await read([stamped(inFile, 1)]);
    await device.store.rows.documents.remove(courseRowId(copyOf(inFile).id));
    assert.deepEqual(await goals(), ['Mine']);
    assert.deepEqual(await read([stamped(inFile, 1)]), { added: 1, here: 0, newerHere: 0 });
    assert.deepEqual(await goals(), ['Mine', 'copy: In the file']);
  });

  it('takes the place with a higher number, and the one here stays as a copy, unless the new one was made from it', async () => {
    await device.store.rows.documents.put(aCourseRow(mine));
    const next = aCourse({ version: 3, goal: 'Next' });
    await read([{ ...stamped(next, 1), before: [contentName(mine)] }]);
    assert.deepEqual(await goals(), ['Next']);
    await read([stamped(aCourse({ version: 4, goal: 'Of another line' }), 1)]);
    assert.deepEqual(await goals(), ['Of another line', 'copy: Next']);
  });

  it('that stands in the file twice loses neither', async () => {
    assert.equal((await read([stamped(mine, 1), stamped(inFile, 2)])).added, 2);
    assert.deepEqual(await goals(), ['In the file', 'copy: Mine']);
  });

  it('of an older build that had set it aside comes in with this one', async () => {
    const file = await readBackup({ source: device, now });
    const unreadable = [{ source: 'server:documents', id: ROW_ID, text: JSON.stringify(sent(good)) }];
    const result = await device.importBackup(parseBackup(JSON.stringify({ ...file, data: { ...file.data, unreadable } })));
    assert.equal(result.added.courses, 1);
    assert.deepEqual((await device.store.rows.documents.get(ROW_ID))?.body, aCourse());
  });
});

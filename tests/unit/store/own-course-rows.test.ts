/**
 * An own course gets into the store only when it is one, by whatever door it comes: a save, the server, a file,
 * or a row that a build before this one set aside. Each door says so when it takes nothing.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { JsonObject } from '#app/lib/json';
import { OWN_COURSE_BYTES } from '#app/lib/own-course/format';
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

  it('of an older build that had set it aside comes in with this one', async () => {
    const file = await readBackup({ source: device, now });
    const unreadable = [{ source: 'server:documents', id: ROW_ID, text: JSON.stringify(sent(good)) }];
    const result = await device.importBackup(parseBackup(JSON.stringify({ ...file, data: { ...file.data, unreadable } })));
    assert.equal(result.added.courses, 1);
    assert.deepEqual((await device.store.rows.documents.get(ROW_ID))?.body, aCourse());
  });
});

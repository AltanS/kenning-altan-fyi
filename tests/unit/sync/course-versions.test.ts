/**
 * Two devices change the same own course. The newer version of the course wins, whatever the clocks say, and
 * every device ends up with the same one. Deleting follows the rule of every other row: the later act wins.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { OwnCourse } from '#app/lib/own-course/format';
import { createShelf } from '#app/lib/own-course/shelf';
import { parseBackup, readBackup } from '#app/lib/store/backup';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { SYNC_PATHS } from '#app/lib/sync/wire';
import { aCourse, aCourseRow, COURSE_ID } from '../own-course/courses';
import { confirmedClock, countingFold, NOW } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { ME, newPhone, type NewDevice, type Phone } from './phone';

const ROW_ID = `own-course:${COURSE_ID}`;
const HOUR = 3_600_000;

let server: FakeServer;
let phone: Phone;
let laptop: Phone;
/** What the clocks show, also the one of the server. */
let time: Required<NewDevice>['time'];

beforeEach(async () => {
  time = { now: NOW };
  server = new FakeServer();
  server.now = () => time.now;
  phone = await newPhone(server, ME, { time });
  laptop = await newPhone(server, ME, { time });
  await save(phone, aCourse());
  await syncAll();
});

const version = (number: number, more: Partial<OwnCourse> = {}): OwnCourse => aCourse({ version: number, goal: `Version ${number}`, ...more });

/** As the screens do it, so each version says what it was made from. */
async function save({ store }: Phone, course: OwnCourse): Promise<void> {
  time.now += HOUR;
  const shelf = createShelf({ store, now: () => time.now });
  if ((await shelf.get(COURSE_ID)) === null) return void (await shelf.save({ course, origin: { from: 'made' } }));
  await shelf.replace({ course });
}

async function remove({ store }: Phone): Promise<void> {
  time.now += HOUR;
  await store.rows.documents.remove(ROW_ID);
}

async function syncAll(): Promise<void> {
  for (const device of [phone, laptop, phone, laptop]) await device.sync();
}

/** The goal says which version it is. null: the course is not there. */
async function goalOn({ store }: Phone) {
  const row = await store.rows.documents.get(ROW_ID);
  const { goal } = Object(row?.body ?? {});
  return goal ?? null;
}

async function goals() {
  const onServer = server.account(ME).rows.get(`documents/${ROW_ID}`);
  return { phone: await goalOn(phone), laptop: await goalOn(laptop), server: onServer?.p === null ? null : Object(onServer?.p?.body).goal };
}

const everywhere = (goal: string | null) => ({ phone: goal, laptop: goal, server: goal });

describe('two versions of one course', () => {
  it('the newer version wins, also when the older one was written later', async () => {
    await save(phone, version(3));
    await save(laptop, version(2));
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 3'));
  });

  it('it wins in whatever order they sync', async () => {
    await save(phone, version(3));
    await save(laptop, version(2));
    // The older version reaches the server first, and under the greater stamp.
    for (const device of [laptop, phone, laptop]) await device.sync();
    assert.deepEqual(await goals(), everywhere('Version 3'));
  });

  it('it comes back when the server took the older one over it', async () => {
    await save(phone, version(3));
    await save(laptop, version(2));
    // The phone gets in between the pull and the push of the laptop.
    let isFirst = true;
    server.intercept = ({ path }) => {
      if (path !== SYNC_PATHS.push || !isFirst) return undefined;
      isFirst = false;
      return new Response(null, { status: 503 });
    };
    await assert.rejects(laptop.sync());
    const pulled = await laptop.replicaOf(ME).unsent({ rows: 10, bytes: 1e6 });
    await phone.sync();
    server.write(ME, pulled);
    assert.equal((await goals()).server, 'Version 2', 'the server goes by the stamp');

    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 3'));
  });

  it('and then nothing more is sent', async () => {
    await save(phone, version(3));
    await save(laptop, version(2));
    await syncAll();
    const before = server.count(SYNC_PATHS.push);
    await syncAll();
    assert.equal(server.count(SYNC_PATHS.push), before);
    assert.deepEqual([await phone.store.device.unsentCount(), await laptop.store.device.unsentCount()], [0, 0]);
  });

  it('of the same number, the later one wins, because nothing says which is newer', async () => {
    await save(phone, version(2, { goal: 'Of the phone' }));
    await save(laptop, version(2, { goal: 'Of the laptop' }));
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Of the laptop'));
  });

  it('an older one is not even written over a newer one that is here', async () => {
    await save(phone, version(3));
    await assert.rejects(phone.store.rows.documents.put(aCourseRow(version(2))), { kind: 'course-not-newer' });
    assert.equal(await goalOn(phone), 'Version 3');
  });
});

describe('a course that one device removes', () => {
  it('goes everywhere when it was removed last, whatever its version', async () => {
    await save(phone, version(3));
    await remove(laptop);
    await syncAll();
    assert.deepEqual(await goals(), everywhere(null));
  });

  it('comes back when the other device wrote a version later', async () => {
    await remove(laptop);
    await save(phone, version(2));
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 2'));
  });

  it('can be added again, also in an older version', async () => {
    await save(phone, version(3));
    await syncAll();
    await remove(phone);
    await syncAll();
    await save(phone, version(2));
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 2'));
  });
});

describe('two versions meet on one device', () => {
  const fileWith = async (course: OwnCourse, at: number): Promise<string> => {
    const other = createDeviceStore({ fold: countingFold, clock: confirmedClock(() => at), name: `file-${course.version}-${at}-${phone.name}` });
    await other.store.rows.documents.put(aCourseRow(course));
    return JSON.stringify(await readBackup({ source: other, now: () => at }));
  };

  it('the newer one of an old file comes in, and reaches the other device', async () => {
    const result = await phone.importBackup(parseBackup(await fileWith(version(2), NOW - 24 * HOUR)));
    assert.deepEqual([result.added.courses, result.newerHere], [1, 0]);
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 2'));
  });

  it('the older one of a new file stays out, and the reader is told', async () => {
    await save(phone, version(2));
    await save(phone, version(3));
    time.now += 2 * HOUR;
    const result = await phone.importBackup(parseBackup(await fileWith(version(2), time.now - HOUR)));
    assert.deepEqual([result.added.courses, result.newerHere], [0, 1]);
    assert.equal(await goalOn(phone), 'Version 3');
  });

  it('the newer one of the words that are left over wins over the one of the account, there and on the server', async () => {
    const gone = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: `gone-${phone.name}` });
    await gone.store.rows.documents.put(aCourseRow(version(4)));
    await gone.store.device.detach();
    await phone.takeIn({ name: `gone-${phone.name}`, userId: ME });
    assert.equal(await goalOn(phone), 'Version 4');
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 4'));
  });

  it('the older one of the words that are left over does not', async () => {
    await save(phone, version(3));
    const gone = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name: `gone-${phone.name}` });
    await gone.store.rows.documents.put(aCourseRow(version(2)));
    await gone.store.device.detach();
    await phone.takeIn({ name: `gone-${phone.name}`, userId: ME });
    await syncAll();
    assert.deepEqual(await goals(), everywhere('Version 3'));
  });
});

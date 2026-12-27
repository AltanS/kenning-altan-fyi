/**
 * Two devices write a course without knowing of each other. One version keeps the place (course-versions.test.ts),
 * and this file is about the other one: it is there as a copy, once, on every device. No copy is made when
 * nothing would be lost.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { contentName, copyOf } from '#app/lib/own-course/copy';
import { readCourse, type CourseOrigin } from '#app/lib/own-course/course-row';
import { OWN_COURSE_KIND, type OwnCourse } from '#app/lib/own-course/format';
import { createShelf } from '#app/lib/own-course/shelf';
import { createDeviceStore } from '#app/lib/store/dexie-store';
import { SYNC_PATHS, type WireRow } from '#app/lib/sync/wire';
import { aCourse, aCourseRow, COURSE_ID } from '../own-course/courses';
import { confirmedClock, countingFold, NOW } from '../store/fixtures';
import { FakeServer } from './fake-server';
import { ME, newPhone, type NewDevice, type Phone } from './phone';

const ROW_ID = `own-course:${COURSE_ID}`;
const HOUR = 3_600_000;

let server: FakeServer;
let phone: Phone;
let laptop: Phone;
let time: Required<NewDevice>['time'];

const shelfOf = ({ store }: Pick<Phone, 'store'>) => createShelf({ store, now: () => time.now });

/** As the screens do it: a course that is here is replaced by its next version. */
async function save(device: Pick<Phone, 'store'>, course: OwnCourse, origin: CourseOrigin = { from: 'made' }): Promise<void> {
  time.now += HOUR;
  const shelf = shelfOf(device);
  if ((await shelf.get(course.id)) === null) return void (await shelf.save({ course, origin }));
  await shelf.replace({ course });
}

async function sync(...devices: Phone[]): Promise<void> {
  for (const device of devices) await device.sync();
}

/** The goal says which version it is. */
const version = (number: number, goal: string): OwnCourse => aCourse({ version: number, goal });

const theirs = (number: number): OwnCourse => aCourse({ id: 'c'.repeat(16), version: number, goal: `Theirs, ${number}` });

/** Every course, as "goal", and "goal, copy of 2" for a copy. */
async function on(device: Pick<Phone, 'store'>): Promise<string[]> {
  const rows = await device.store.rows.documents.where('kind', OWN_COURSE_KIND);
  return rows.map((row) => nameOf(row.body ?? null)).toSorted();
}

function onServer(): string[] {
  return [...server.account(ME).rows.values()].flatMap((row) => (row.del ? [] : [nameOf(row.p.body ?? null)])).toSorted();
}

function nameOf(body: Parameters<typeof readCourse>[0]): string {
  const read = readCourse(body);
  if (!read.ok) return read.refusal;
  const { goal, from } = read.course;
  return from === null ? goal : `${goal}, copy of ${from.version}`;
}

async function everywhere(...expected: string[]): Promise<void> {
  assert.deepEqual({ phone: await on(phone), laptop: await on(laptop), server: onServer() }, { phone: expected, laptop: expected, server: expected });
}

beforeEach(async () => {
  time = { now: NOW };
  server = new FakeServer();
  server.now = () => time.now;
  phone = await newPhone(server, ME, { time });
  laptop = await newPhone(server, ME, { time });
  await save(phone, version(1, 'First'));
  await sync(phone, laptop);
});

describe('two devices write the same version', () => {
  const orders = {
    'the one that wrote first syncs first': () => sync(phone, laptop, phone, laptop),
    'the one that wrote last syncs first': () => sync(laptop, phone, laptop, phone),
  };
  for (const [what, syncAll] of Object.entries(orders)) {
    it(`and both are there: ${what}`, async () => {
      await save(phone, version(2, 'Of the phone'));
      await save(laptop, version(2, 'Of the laptop'));
      await syncAll();
      await everywhere('Of the laptop', 'Of the phone, copy of 2');
    });
  }

  it('and after that nothing more is sent, and no second copy is made', async () => {
    await save(phone, version(2, 'Of the phone'));
    await save(laptop, version(2, 'Of the laptop'));
    await sync(phone, laptop, phone, laptop);
    const before = server.count(SYNC_PATHS.push);
    await sync(phone, laptop, phone, laptop);
    assert.equal(server.count(SYNC_PATHS.push), before);
    await everywhere('Of the laptop', 'Of the phone, copy of 2');
  });

  it('and a third device that comes late has both', async () => {
    await save(phone, version(2, 'Of the phone'));
    await save(laptop, version(2, 'Of the laptop'));
    await sync(phone, laptop, phone);
    const tablet = await newPhone(server, ME, { time });
    await sync(tablet);
    assert.deepEqual(await on(tablet), ['Of the laptop', 'Of the phone, copy of 2']);
  });

  it('and there is no copy when both did the same', async () => {
    await save(phone, version(2, 'Of both'));
    await save(laptop, version(2, 'Of both'));
    await sync(phone, laptop, phone, laptop);
    await everywhere('Of both');
  });

  it('and a copy that was deleted before the other device made it stays deleted', async () => {
    await save(phone, version(2, 'Of the phone'));
    await save(laptop, version(2, 'Of the laptop'));
    await sync(phone, laptop);
    time.now += HOUR;
    await shelfOf(laptop).remove(copyOf(version(2, 'Of the phone')).id);
    await sync(laptop, phone, laptop);
    await everywhere('Of the laptop');
  });

  it('and a copy that was changed keeps the change', async () => {
    await save(phone, version(2, 'Of the phone'));
    await save(laptop, version(2, 'Of the laptop'));
    await sync(phone, laptop);
    await save(laptop, { ...copyOf(version(2, 'Of the phone')), version: 2, goal: 'Changed' });
    await sync(laptop, phone, laptop);
    await everywhere('Changed, copy of 2', 'Of the laptop');
  });
});

describe('two devices write a different number of versions', () => {
  it('and the shorter line is there as a copy, in whatever order they sync', async () => {
    await save(laptop, version(2, 'Laptop, second'));
    await save(laptop, version(3, 'Laptop, third'));
    await save(phone, version(2, 'Of the phone'));
    await sync(phone, laptop, phone);
    await everywhere('Laptop, third', 'Of the phone, copy of 2');
  });

  it('and a device that only slept through some versions gets no copy', async () => {
    await save(laptop, version(2, 'Second'));
    await sync(laptop);
    await save(laptop, version(3, 'Third'));
    await sync(laptop, phone);
    await everywhere('Third');
  });

  it('and an old version of the community is no loss, because nobody here has changed it', async () => {
    await save(phone, theirs(1), { from: 'community', version: 1 });
    await save(laptop, theirs(2), { from: 'community', version: 2 });
    await sync(phone, laptop, phone);
    await everywhere('First', 'Theirs, 2');
  });

  it('but of the same number it stays as a copy, because this device cannot know what the community has now', async () => {
    await save(phone, theirs(1), { from: 'community', version: 1 });
    await save(laptop, { ...theirs(1), goal: 'Of the laptop' });
    await sync(phone, laptop, phone);
    await everywhere('First', 'Of the laptop', 'Theirs, 1, copy of 1');
  });
});

describe('a course that is left over from another account', () => {
  it('comes in as a copy when the account has the same version with other content', async () => {
    const name = `gone-${phone.name}`;
    const gone = createDeviceStore({ fold: countingFold, clock: confirmedClock(), name });
    await save(gone, version(1, 'Left over'));
    await gone.store.device.detach();
    await phone.takeIn({ name, userId: ME });
    await sync(phone, laptop);
    await everywhere('First', 'Left over, copy of 1');
  });
});

describe('a course that a newer app wrote', () => {
  const { body: _body, id, ...row } = aCourseRow(aCourse());
  const newer: WireRow = {
    c: 'documents',
    id,
    l: 1,
    d: 'tablet',
    u: NOW,
    del: false,
    p: {
      ...row,
      body: { ...aCourse(), schema: 2, version: 2, songs: ['one'] },
      origin: { from: 'a place of next year' },
      before: [contentName(version(1, 'First'))],
    },
  };
  const bodyOf = async ({ store }: Phone) => (await store.rows.documents.get(ROW_ID))?.body;

  it('comes in as it is, is not set aside, and wins over every version in the old form, which stays as a copy', async () => {
    await save(phone, version(2, 'Second'));
    await save(phone, version(3, 'Third'));
    server.account(ME).rows.set(`documents/${ROW_ID}`, { ...newer, seq: (server.account(ME).lastSeq += 1) });
    await sync(phone, laptop, phone, laptop);

    await everywhere('Third, copy of 3', 'newer-app');
    for (const device of [phone, laptop]) {
      assert.deepEqual(await bodyOf(device), newer.p?.body);
      assert.deepEqual(await device.unreadable(), []);
    }
    // The stamp may have changed, and nothing else.
    assert.deepEqual(server.account(ME).rows.get(`documents/${ROW_ID}`)?.p, newer.p);
  });

  it('can be deleted here, and then it goes everywhere', async () => {
    server.write(ME, [{ ...newer, l: Math.floor(time.now / 1000) + 10 }]);
    await sync(phone, laptop);
    time.now += HOUR;
    await shelfOf(phone).remove(COURSE_ID);
    await sync(phone, laptop);
    await everywhere();
  });
});

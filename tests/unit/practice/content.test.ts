import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createContentSource, type ContentSource } from '#app/components/practice/content/content-source';
import type { Device } from '#app/components/practice/content/course-arrival';
import {
  courseOfferOf,
  type CourseOffer,
  type OfferPacks,
  type OnProgress,
} from '#app/components/practice/content/course-offer';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { PackEntry } from '#app/lib/packs/manifest';
import { COURSE_FLOOR, createLearning, type Learning } from '#app/lib/page/learning';
import type { CoursePack } from '#app/lib/tutor/types';
import { content, NOW, pack, storeWith, unit } from './helpers';

const units = (count: number, items: number) =>
  Array.from({ length: count }, (_, index) => unit(index + 1, { items: unit(index + 1).items.slice(0, items) }));

const NO_OFFER: CourseOffer = {
  bytesToGet: async () => null,
  get: async () => undefined,
  getAgain: async () => undefined,
};
const PUBLISHED: CourseOffer = { ...NO_OFFER, bytesToGet: async () => 1200 };

const offline = async (): Promise<number> => {
  throw new Error('offline');
};

const never = new Promise<void>(() => undefined);

/** Online, not saving data, and with more patience than any of these downloads needs. */
const DEVICE: Device = { isOnline: () => true, isSavingData: () => false, now: () => NOW, wait: async () => never };
/** No wait takes time, so a download is always slower than the screen. */
const HASTY: Device = { ...DEVICE, wait: async () => undefined };
const SAVING: Device = { ...DEVICE, isSavingData: () => true };

/** One learning per store, over whatever course is on the device. */
async function learningWith(course: () => CoursePack | null): Promise<Learning> {
  const read = async (): Promise<CoursePack | null> => course();
  return createLearning({
    store: await storeWith(),
    buildTime: NOW,
    content: {
      lexiconPack: async () => null,
      isLexiconComing: () => false,
      course: read,
      planner: { course: read, topicWords: async () => [], lemmaOf: async () => null, bankSentences: async () => [] },
    },
  });
}

/** The source as the app makes it. */
async function sourceWith(
  course: () => CoursePack | null,
  offer: CourseOffer = NO_OFFER,
  device: Device = DEVICE,
): Promise<ContentSource> {
  return createContentSource({ learning: await learningWith(course), offer, device });
}

const courseWith = async (course: CoursePack | null, offer?: CourseOffer, device?: Device) =>
  (await (await sourceWith(() => course, offer, device)).load('tr')).course;

const entry = (id: string, bytes: number, requires: string[] = []): PackEntry => ({
  id,
  kind: id === 'lexicon' ? 'lexicon' : 'course',
  version: '1',
  files: [{ url: `/packs/${id}.json`, bytes, sha256: 'x' }],
  requires,
  resumable: false,
  licence: 'x',
  attribution: 'x',
});
const entries = [entry('lexicon', 100), entry('course-tr', 40, ['lexicon'])];

function packsWith(ready: Set<string>): OfferPacks {
  return {
    listed: async () => ({ manifestVersion: 1, generatedAt: '2026-12-26T00:00:00Z', packs: entries }),
    installed: async (id) => (ready.has(id) ? (entries.find((one) => one.id === id) ?? null) : null),
    download: async () => undefined,
    remove: async () => undefined,
  };
}

const downloadInTwoSteps: OfferPacks['download'] = async (_id, opts) => {
  opts?.onProgress?.(100, 140);
  opts?.onProgress?.(140, 140);
};

const listNoun = (id: string, lemma: string, more: Partial<Concept['words']['de']> = {}): Concept => {
  const plain = { lemma: id, forms: {} };
  return {
    id,
    topic: 'town',
    band: 1,
    pos: 'noun',
    words: { en: plain, tr: plain, es: plain, de: { lemma, forms: {}, article: 'der', gender: 'm', ...more } },
    example: { en: id, de: lemma, tr: id, es: id },
    exampleForm: { en: id, de: lemma, tr: id, es: id },
  };
};

function synonymKeysOf(first: Concept, ...others: Concept[]) {
  const german = content({ lang: 'de', course: { state: 'none' }, concepts: [first, ...others] });
  return german.factsOf(first.words.de).alsoKeys;
}

/** A pack client that writes down what it is told to do. */
function watchedPacks(done: string[]): OfferPacks {
  return {
    ...packsWith(new Set(['lexicon', 'course-tr'])),
    download: async (id) => void done.push(`download ${id}`),
    remove: async (id) => void done.push(`remove ${id}`),
  };
}

/** A device whose course can arrive while the app is open. */
class OpenApp {
  course: CoursePack | null = null;
}

describe('the floor of a course', () => {
  it('shows a course at the floor', async () => {
    const { state } = await courseWith(pack(units(COURSE_FLOOR.units, COURSE_FLOOR.itemsPerUnit)));
    assert.equal(state, 'ready');
  });

  it('shows no course with one unit too few', async () => {
    const { state } = await courseWith(pack(units(COURSE_FLOOR.units - 1, COURSE_FLOOR.itemsPerUnit)));
    assert.equal(state, 'none');
  });

  it('does not count a unit with too few exercises', async () => {
    const { state } = await courseWith(pack(units(COURSE_FLOOR.units, COURSE_FLOOR.itemsPerUnit - 1)));
    assert.equal(state, 'none');
  });

  it('does not offer the download of a course that is here and too small', async () => {
    const offer = courseOfferOf(packsWith(new Set(['lexicon', 'course-tr'])));
    assert.deepEqual(await courseWith(pack(units(1, 1)), offer), { state: 'none' });
  });

  it('keeps the plan free of it as well', async () => {
    const small = await sourceWith(() => pack(units(COURSE_FLOOR.units - 1, COURSE_FLOOR.itemsPerUnit)));
    const full = await sourceWith(() => pack());
    assert.equal((await small.planner.planToday(NOW)).card.courseOffer, null);
    assert.notEqual((await full.planner.planToday(NOW)).card.courseOffer, null);
  });
});

describe('the state of the course on this device', () => {
  it('is absent, with its size, for a reader who saves data', async () => {
    assert.deepEqual(await courseWith(null, PUBLISHED, SAVING), { state: 'absent', bytes: 1200, why: 'saving' });
  });

  it('is none when nobody published one', async () => {
    assert.deepEqual(await courseWith(null), { state: 'none' });
  });

  it('is unreadable, not none, when its file is here and cannot be read', async () => {
    const offer = courseOfferOf(packsWith(new Set(['lexicon', 'course-tr'])));
    assert.deepEqual(await courseWith(null, offer), { state: 'unreadable' });
  });

  it('is ready after the broken file was replaced', async () => {
    const here = new OpenApp();
    const getAgain = async (): Promise<void> => {
      here.course = pack();
    };
    const source = await sourceWith(() => here.course, { ...NO_OFFER, bytesToGet: async () => 0, getAgain });
    assert.equal((await source.load('tr')).course.state, 'unreadable');
    await source.getCourseAgain('tr', () => undefined);
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('is unknown, not none, when the list cannot be read', async () => {
    const course = await courseWith(null, { ...NO_OFFER, bytesToGet: offline }, HASTY);
    assert.deepEqual(course, { state: 'unknown' });
  });

  it('is found by a second look when the network needed a moment', async () => {
    let looks = 0;
    const bytesToGet = async (): Promise<number> => {
      looks += 1;
      return looks === 1 ? offline() : 1200;
    };
    assert.equal((await courseWith(null, { ...PUBLISHED, bytesToGet }, HASTY)).state, 'arriving');
  });

  it('is not here, with nothing to tap, when there is no network either', async () => {
    const device: Device = { ...DEVICE, isOnline: () => false };
    const course = await courseWith(null, { ...NO_OFFER, bytesToGet: offline }, device);
    assert.deepEqual(course, { state: 'absent', why: 'offline' });
  });

  it('is ready after the download', async () => {
    const here = new OpenApp();
    const get = async (): Promise<void> => {
      here.course = pack();
    };
    const source = await sourceWith(() => here.course, { ...PUBLISHED, get }, SAVING);
    assert.equal((await source.load('tr')).course.state, 'absent');
    await source.getCourse('tr', () => undefined);
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('is ready at the next visit when the course arrived through Settings', async () => {
    const here = new OpenApp();
    const source = await sourceWith(() => here.course, PUBLISHED, SAVING);
    assert.equal((await source.load('tr')).course.state, 'absent');
    here.course = pack();
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('is prepared once', async () => {
    const source = await sourceWith(() => pack());
    assert.equal(await source.load('tr'), await source.load('tr'));
  });
});

/** A server that sends the course, or that breaks off, and a list of what it was asked for. */
class Server {
  readonly asked: string[] = [];
  readonly here = new OpenApp();
  isBroken = false;

  readonly offer: CourseOffer = {
    ...PUBLISHED,
    get: async (id) => {
      this.asked.push(id);
      if (this.isBroken) throw new Error('the connection broke off');
      if (id === 'course-tr') this.here.course = pack();
    },
  };

  source(device: Device = DEVICE): Promise<ContentSource> {
    return sourceWith(() => this.here.course, this.offer, device);
  }
}

/** A connection that hangs until it is opened. */
class SlowLine {
  open: () => void = () => undefined;
  readonly isOpen = new Promise<void>((resolve) => {
    this.open = resolve;
  });
}

describe('a course that is not on this device', () => {
  it('comes by itself, and the first plan already has it', async () => {
    const server = new Server();
    const source = await server.source();
    assert.equal((await source.load('tr')).course.state, 'ready');
    assert.notEqual((await source.planner.planToday(NOW)).card.courseOffer, null);
  });

  it('brings the sentences of its language after it', async () => {
    const server = new Server();
    await (await server.source()).load('tr');
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(server.asked, ['course-tr', 'sentences-tr']);
  });

  it('names the price of the course alone, once the word list has come by itself', async () => {
    const ready = new Set<string>();
    const lexiconPack = async (): Promise<null> => {
      ready.add('lexicon');
      return null;
    };
    const { content: packs, ...learning } = await learningWith(() => null);
    const source = createContentSource({
      learning: { ...learning, content: { ...packs, lexiconPack } },
      offer: courseOfferOf(packsWith(ready)),
      device: SAVING,
    });
    assert.deepEqual((await source.load('tr')).course, { state: 'absent', bytes: 40, why: 'saving' });
  });

  it('loads nothing for a reader who saves data, and nothing without a network', async () => {
    const server = new Server();
    await (await server.source(SAVING)).load('tr');
    const { course } = await (await server.source({ ...DEVICE, isOnline: () => false })).load('tr');
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(course, { state: 'absent', why: 'offline' });
    assert.deepEqual(server.asked, []);
  });

  it('is asked for once a minute at most after a failed download, and a tap asks at once', async () => {
    const server = new Server();
    server.isBroken = true;
    let now = NOW;
    const source = await server.source({ ...DEVICE, now: () => now });
    const courseAsked = (): number => server.asked.filter((id) => id === 'course-tr').length;
    assert.deepEqual((await source.load('tr')).course, { state: 'absent', why: 'failed' });
    now += 30_000;
    assert.deepEqual((await source.load('tr')).course, { state: 'absent', why: 'failed' });
    assert.equal(courseAsked(), 1);
    await assert.rejects(source.getCourse('tr', () => undefined));
    assert.equal(courseAsked(), 2);
    now += 31_000;
    server.isBroken = false;
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('does not hold the screen for ever, and says when it has come', async () => {
    const server = new Server();
    const line = new SlowLine();
    const get: CourseOffer['get'] = async (id, onProgress) => {
      await line.isOpen;
      await server.offer.get(id, onProgress);
    };
    const source = await sourceWith(() => server.here.course, { ...PUBLISHED, get }, HASTY);
    const { course } = await source.load('tr');
    assert.equal(course.state, 'arriving');
    line.open();
    if (course.state === 'arriving') await course.settled;
    assert.equal((await source.load('tr')).course.state, 'ready');
  });
});

describe('what is left to download for a course', () => {
  it('counts the packs it needs, without the ones that are here', async () => {
    assert.equal(await courseOfferOf(packsWith(new Set())).bytesToGet('course-tr'), 140);
    assert.equal(await courseOfferOf(packsWith(new Set(['lexicon']))).bytesToGet('course-tr'), 40);
    assert.equal(await courseOfferOf(packsWith(new Set())).bytesToGet('course-es'), null);
  });

  it('does not take a list that is not known for a list without the course', async () => {
    const offer = courseOfferOf({ ...packsWith(new Set()), listed: async () => null });
    await assert.rejects(offer.bytesToGet('course-tr'));
  });

  it('drops a broken file before it gets the course again, because a pack that is here is not fetched', async () => {
    const done: string[] = [];
    await courseOfferOf(watchedPacks(done)).getAgain('course-tr', () => undefined);
    assert.deepEqual(done, ['remove course-tr', 'download course-tr']);
  });

  it('shows the progress of the packs client, which counts what the course needs', async () => {
    const seen: number[] = [];
    const show: OnProgress = (received, total) => seen.push(received / total);
    await courseOfferOf({ ...packsWith(new Set()), download: downloadInTwoSteps }).get('course-tr', show);
    assert.deepEqual(seen, [100 / 140, 1]);
  });
});

describe('the synonyms of a noun', () => {
  it('bring their own article when they are words of the list', () => {
    const lift = listNoun('lift', 'Aufzug', { also: ['Fahrstuhl', 'Lift'] });
    assert.deepEqual(synonymKeysOf(lift, listNoun('elevator', 'Fahrstuhl')), [
      { lemma: 'Fahrstuhl', article: 'der', gender: 'm' },
    ]);
  });

  it('bring none when the list has the word with two articles', () => {
    const water = listNoun('water', 'Meer', { also: ['See'] });
    const lake = listNoun('lake', 'See');
    const sea = listNoun('sea', 'See', { article: 'die', gender: 'f' });
    assert.deepEqual(synonymKeysOf(water, lake, sea), []);
  });
});

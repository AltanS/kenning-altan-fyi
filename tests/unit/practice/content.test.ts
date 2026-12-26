import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createContentSource, type ContentSource } from '#app/components/practice/content/content-source';
import {
  courseOfferOf,
  type CourseOffer,
  type OfferPacks,
  type OnProgress,
} from '#app/components/practice/content/course-offer';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { PackEntry } from '#app/lib/packs/manifest';
import { COURSE_FLOOR, createLearning } from '#app/lib/page/learning';
import type { CoursePack } from '#app/lib/tutor/types';
import { content, NOW, pack, storeWith, unit } from './helpers';

const units = (count: number, items: number) =>
  Array.from({ length: count }, (_, index) => unit(index + 1, { items: unit(index + 1).items.slice(0, items) }));

const NO_OFFER: CourseOffer = { bytesToGet: async () => null, get: async () => undefined };
const PUBLISHED: CourseOffer = { ...NO_OFFER, bytesToGet: async () => 1200 };

const offline = async (): Promise<number> => {
  throw new Error('offline');
};

/** The source as the app makes it: one learning per store, over whatever packs are on the device. */
async function sourceWith(course: () => CoursePack | null, offer: CourseOffer = NO_OFFER): Promise<ContentSource> {
  const read = async (): Promise<CoursePack | null> => course();
  const learning = createLearning({
    store: await storeWith(),
    buildTime: NOW,
    content: {
      lexiconPack: async () => null,
      isLexiconComing: () => false,
      course: read,
      planner: { course: read, topicWords: async () => [], lemmaOf: async () => null, bankSentences: async () => [] },
    },
  });
  return createContentSource({ learning, offer });
}

const courseWith = async (course: CoursePack | null, offer?: CourseOffer) =>
  (await (await sourceWith(() => course, offer)).load('tr')).course;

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

/** A device whose course can arrive while the app is open. */
class Device {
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
  it('is absent, with its size, when it is published and not here', async () => {
    assert.deepEqual(await courseWith(null, PUBLISHED), { state: 'absent', bytes: 1200 });
  });

  it('is none when nobody published one', async () => {
    assert.deepEqual(await courseWith(null), { state: 'none' });
  });

  it('is unknown, not none, when the list cannot be read', async () => {
    assert.deepEqual(await courseWith(null, { ...NO_OFFER, bytesToGet: offline }), { state: 'unknown' });
  });

  it('is ready after the download', async () => {
    const here = new Device();
    const get = async (): Promise<void> => {
      here.course = pack();
    };
    const source = await sourceWith(() => here.course, { ...PUBLISHED, get });
    assert.equal((await source.load('tr')).course.state, 'absent');
    await source.getCourse('tr', () => undefined);
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('is ready at the next visit when the course arrived through Settings', async () => {
    const here = new Device();
    const source = await sourceWith(() => here.course, PUBLISHED);
    assert.equal((await source.load('tr')).course.state, 'absent');
    here.course = pack();
    assert.equal((await source.load('tr')).course.state, 'ready');
  });

  it('is prepared once', async () => {
    const source = await sourceWith(() => pack());
    assert.equal(await source.load('tr'), await source.load('tr'));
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

import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';

import type { PackEntry } from '#app/lib/packs/manifest';
import { createContentPacks, parseLexicon } from '#app/lib/page/content-packs';
import { setErrorReporter } from '#app/lib/report-error';
import { LEXICON } from './fixtures';

const CONCEPTS = LEXICON.concepts.filter((concept) => ['castle', 'lock'].includes(concept.id));
const FILE = { schema: 1, version: 'v1', concepts: CONCEPTS };

function entryOf(id: string): PackEntry {
  return {
    id,
    kind: 'lexicon',
    version: 'v1',
    files: [{ url: `/packs/${id}.json`, bytes: 1, sha256: '0' }],
    requires: [],
    resumable: false,
    licence: 'MIT',
    attribution: '',
  };
}

/** A device whose word list arrives with a download, unless `arrives` is false. */
function device({
  here = false,
  isOnline = true,
  arrives = true,
}: { here?: boolean; isOnline?: boolean; arrives?: boolean } = {}) {
  const state = { here, now: 0, downloads: 0 };
  const packs = createContentPacks({
    packs: {
      installed: async (id) => (state.here && id === 'lexicon' ? entryOf(id) : null),
      download: async () => {
        state.downloads += 1;
        if (!arrives) throw new Error('no answer');
        state.here = true;
      },
    },
    isOnline: () => isOnline,
    now: () => state.now,
    wait: () => new Promise(() => undefined),
    readFile: async () => new TextEncoder().encode(JSON.stringify(FILE)).slice().buffer,
  });
  return { state, packs };
}

describe('the word list of this device', () => {
  afterEach(() => setErrorReporter(null));

  it('is read from the device without a download when it is there', async () => {
    const { state, packs } = device({ here: true });
    assert.equal((await packs.lexiconPack())?.concepts.length, 2);
    assert.equal(state.downloads, 0);
  });

  it('comes once for everybody who asks at the same time', async () => {
    const { state, packs } = device();
    const [first, second] = await Promise.all([packs.lexiconPack(), packs.lexiconPack()]);
    assert.equal(first?.version, 'v1');
    assert.equal(second, first);
    assert.equal(state.downloads, 1);
  });

  it('is still on its way when a lookup stopped waiting for it', async () => {
    const waits: (() => void)[] = [];
    const arrivals: (() => void)[] = [];
    const state = { here: false };
    const packs = createContentPacks({
      packs: {
        installed: async (id) => (state.here && id === 'lexicon' ? entryOf(id) : null),
        download: () => new Promise((resolve) => arrivals.push(resolve)),
      },
      isOnline: () => true,
      now: () => 0,
      wait: () => new Promise((resolve) => waits.push(resolve)),
      readFile: async () => new TextEncoder().encode(JSON.stringify(FILE)).slice().buffer,
    });
    assert.equal(packs.isLexiconComing(), false);
    const first = packs.lexiconPack();
    await new Promise((resolve) => setImmediate(resolve));
    waits[0]?.();
    assert.equal(await first, null);
    assert.equal(packs.isLexiconComing(), true);

    const second = packs.lexiconPack();
    await new Promise((resolve) => setImmediate(resolve));
    state.here = true;
    arrivals[0]?.();
    assert.equal((await second)?.version, 'v1');
    assert.equal(packs.isLexiconComing(), false);
  });

  it('is not asked for without a network', async () => {
    const { state, packs } = device({ isOnline: false });
    assert.equal(await packs.lexiconPack(), null);
    assert.equal(state.downloads, 0);
  });

  it('is not asked for at every tap after a download that failed', async () => {
    setErrorReporter(() => undefined);
    const { state, packs } = device({ arrives: false });
    assert.equal(await packs.lexiconPack(), null);
    assert.equal(await packs.lexiconPack(), null);
    assert.equal(state.downloads, 1);
    state.now = 61_000;
    await packs.lexiconPack();
    assert.equal(state.downloads, 2);
  });

  it('keeps the concepts it can read when a newer list holds another kind', () => {
    const { concepts } = parseLexicon({
      ...FILE,
      concepts: [{ id: 'new', kind: 'other' }, ...FILE.concepts.map((concept) => JSON.parse(JSON.stringify(concept)))],
    });
    assert.deepEqual(
      concepts.map((concept) => concept.id),
      ['castle', 'lock'],
    );
  });
});

describe('a sentence of the bank', () => {
  it('keeps the author of both of its texts', async () => {
    const [castle] = CONCEPTS;
    assert.ok(castle);
    const pair = { lang: 'en', id: '8', text: 'The castle is old.', author: 'Ben', licence: 'CC BY 2.0 FR' };
    const sentences = {
      schema: 1,
      sentences: [
        {
          id: '7',
          lang: 'de',
          text: 'Das Schloss ist alt.',
          author: 'Ada',
          licence: 'CC BY 2.0 FR',
          concepts: ['castle'],
          pairs: [pair, { ...pair, id: '9', text: 'The castle is ancient.', author: 'Cem' }],
        },
      ],
    };
    const packs = createContentPacks({
      packs: { installed: async (id) => entryOf(id), download: async () => undefined },
      isOnline: () => false,
      now: () => 0,
      wait: () => new Promise(() => undefined),
      readFile: async (url) =>
        new TextEncoder().encode(JSON.stringify(url.includes('lexicon') ? FILE : sentences)).slice().buffer,
    });
    assert.deepEqual(await packs.planner.bankSentences('de', castle.words.de.lemma), [
      {
        id: '7',
        target: 'Das Schloss ist alt.',
        gloss: { en: 'The castle is old.' },
        credit: { target: { id: '7', author: 'Ada' }, gloss: { en: { id: '8', author: 'Ben' } } },
      },
    ]);
  });
});

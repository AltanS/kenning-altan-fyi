/** The meaning that the reader has marked for a word and a direction holds until they mark another one. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LexiconPack } from '#app/lib/dictionary/contracts';
import { createLexicon } from '#app/lib/dictionary/lexicon';
import { learnerWord } from '#app/lib/page/learner-word';
import { pickMeaning, toggleStar } from '#app/lib/page/record';
import type { PageRequest } from '#app/lib/page/request';
import { createTranslateRun, type RunState } from '#app/lib/page/translate-run';
import type { Store } from '#app/lib/store/ports';
import { checkRows } from '#app/middleware/sync/push-body';
import { concept, DAY, fakeServices, HOUR, MONDAY, pageStore, restOf } from './fixtures';

const PACK: LexiconPack = {
  schema: 1,
  version: 'test',
  phrases: [],
  concepts: [
    concept({ id: 'lamp', words: { en: { lemma: 'light', also: ['lite'] }, de: 'Licht', tr: 'ışık', es: 'luz' } }),
    concept({
      id: 'weight',
      pos: 'adj',
      words: { en: { lemma: 'light', also: ['lite'] }, de: 'leicht', tr: 'hafif', es: 'ligero' },
    }),
    concept({ id: 'face', words: { en: 'face', de: 'Gesicht', tr: 'yüz', es: 'cara' } }),
    concept({ id: 'hundred', pos: 'function', words: { en: 'hundred', de: 'hundert', tr: 'yüz', es: 'cien' } }),
  ],
};
const lexicon = createLexicon(PACK);

const wordRequest = (text: string, from: PageRequest['from'], to: PageRequest['to']): PageRequest => ({
  text,
  from,
  to,
  kind: 'word',
  written: null,
  needsEngine: false,
});
const LIGHT = wordRequest('light', 'en', 'tr');
const YUZ = wordRequest('yüz', 'tr', 'en');

type WordState = Extract<RunState, { step: 'word' }>;

/** One device of somebody who learns Turkish. */
function device() {
  const clock = { now: MONDAY };
  const store = pageStore(clock);
  const services = fakeServices({ lexiconPack: async () => PACK });
  const run = createTranslateRun({
    store,
    translator: services.translator,
    lookUp: services.lookUp,
    lexicon: services.lexicon,
    ui: 'en',
    now: () => clock.now,
    isOnline: () => true,
    wait: async () => undefined,
  });
  const answered = async (): Promise<WordState> => {
    const state = await restOf(run);
    assert.ok(state.step === 'word');
    return state;
  };
  return {
    clock,
    store,
    /** The button. */
    look: (request: PageRequest) => {
      run.submit(request, null);
      return answered();
    },
    /** The address, as after a reload. */
    open: (request: PageRequest) => {
      run.open(request);
      return answered();
    },
    /** A tap on another meaning of the card. */
    mark: async ({ answer, word, entryId }: WordState, conceptId: string) => {
      const picked = learnerWord({ answer, studied: 'tr', conceptId, lexicon });
      assert.ok(picked);
      clock.now += HOUR;
      await pickMeaning(store, { word: picked, before: word, entryId, now: clock.now });
      return picked;
    },
  };
}

const markOf = (state: WordState): string | null => state.word?.conceptId ?? null;
const practised = async (store: Store): Promise<string[]> =>
  (await store.rows.items.list()).map((row) => row.lemma).toSorted();

describe('a marked meaning', () => {
  it('holds at a new lookup on the same day and on another day, and practice keeps it', async () => {
    const { clock, store, look, mark } = device();
    const first = await look(LIGHT);
    assert.equal(markOf(first), 'lamp');
    await mark(first, 'weight');
    assert.equal(markOf(await look(LIGHT)), 'weight');
    clock.now += DAY;
    assert.equal(markOf(await look(LIGHT)), 'weight');
    clock.now += DAY;
    assert.equal(markOf(await look({ ...LIGHT, text: 'Light' })), 'weight');
    assert.deepEqual(await practised(store), ['hafif']);
  });

  it('holds after a reload', async () => {
    const { look, open, mark } = device();
    await mark(await look(LIGHT), 'weight');
    assert.equal(markOf(await open(LIGHT)), 'weight');
  });

  it('holds when the first word stays in practice, because it has a star', async () => {
    const { clock, store, look, open, mark } = device();
    const first = await look(LIGHT);
    assert.ok(first.word);
    await toggleStar(store, { word: first.word, entryId: first.entryId, context: null, now: clock.now });
    await mark(first, 'weight');
    assert.deepEqual(await practised(store), ['hafif', 'ışık']);
    assert.equal(markOf(await open(LIGHT)), 'weight');
    assert.equal(markOf(await look(LIGHT)), 'weight');
  });

  it('holds when Settings keeps lookups out of practice', async () => {
    const { store, look, mark } = device();
    await store.rows.profile.put({ id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: false });
    await mark(await look(LIGHT), 'weight');
    assert.equal(markOf(await look(LIGHT)), 'weight');
    assert.deepEqual(await practised(store), []);
  });

  it('gives way to the one that is marked last, also when that was done on an older entry', async () => {
    const { clock, look, mark } = device();
    const monday = await look(LIGHT);
    clock.now += DAY;
    const tuesday = await look(LIGHT);
    const picked = await mark(tuesday, 'weight');
    await mark({ ...monday, word: picked }, 'lamp');
    clock.now += DAY;
    assert.equal(markOf(await look(LIGHT)), 'lamp');
  });

  it('belongs to its word and its direction', async () => {
    const { look, mark } = device();
    await mark(await look(LIGHT), 'weight');
    assert.equal(markOf(await look({ ...LIGHT, to: 'de' })), 'lamp');
    assert.equal(markOf(await look({ ...LIGHT, text: 'lite' })), 'lamp');
  });

  it('is only a mark: a word that is in practice for another reason is none', async () => {
    const { look } = device();
    await look(wordRequest('hafif', 'tr', 'en'));
    assert.equal(markOf(await look(LIGHT)), 'lamp');
  });

  it('of one Turkish word with two meanings is the one that practice asks for, also when the pages are cleared', async () => {
    const { store, look, mark } = device();
    const first = await look(YUZ);
    assert.equal(markOf(first), 'face');
    await mark(first, 'hundred');
    assert.equal(markOf(await look(YUZ)), 'hundred');
    await store.rows.history.remove(first.entryId);
    const again = await look(YUZ);
    assert.equal(markOf(again), 'hundred');
    assert.deepEqual(
      (await store.rows.items.list()).map((row) => row.conceptId),
      ['hundred'],
    );
  });

  it('reaches the other device with the entry, in a field that the server takes', async () => {
    const [phone, laptop] = [device(), device()];
    await phone.mark(await phone.look(LIGHT), 'weight');
    const rows = await phone.store.rows.history.list();
    const sent = rows.map(({ id, lamport: l, deviceId: d, updatedAt: u, ...p }) => {
      return { c: 'history' as const, id, l, d, u, del: false, p };
    });
    assert.deepEqual(checkRows(sent).rejected, []);
    await Promise.all(rows.map((row) => laptop.store.rows.history.put(row)));
    assert.equal(markOf(await laptop.look(LIGHT)), 'weight');
    assert.equal(markOf(await laptop.open(LIGHT)), 'weight');
  });
});

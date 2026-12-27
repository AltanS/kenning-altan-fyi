/** A new word keeps its place in the plan of a day, beside the words of the course. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { learnWord } from '#app/lib/page/record';
import type { Store } from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { createMemoryStore } from '#app/lib/store/memory';
import { language, NOW, person, plannerFor } from './helpers';

const HOUR = 3_600_000;

async function lookUp(store: Store, lemma: string, now: number): Promise<void> {
  const word = { lang: 'tr', lemma, glossLang: 'en', gloss: `${lemma} in English`, glossSource: 'guess', conceptId: null } as const;
  await learnWord(store, { word, source: 'looked-up', entryId: null, context: null, now });
}

/** The words that the plan shows for the first time, in its order. */
async function newWords(store: Store, now: number): Promise<string[]> {
  const { full } = await plannerFor(store).planToday(now);
  return full.steps.flatMap((step) => (step.kind === 'meet-word' || step.kind === 'first-recall' ? [step.itemKey] : []));
}

describe('own words and course words in one plan', () => {
  it('every own word that the plan has held stays in it through later lookups of the day', async () => {
    const store = createMemoryStore({ fold: foldCard, now: () => NOW });
    await store.kv.set('deviceId', 'phone');
    await store.rows.profile.put(person);
    await store.rows.profile.put(language('course'));
    const held = new Set<string>();
    const lemmas = ['bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz'];
    for (const [index, lemma] of lemmas.entries()) {
      const now = NOW + index * 1000;
      await lookUp(store, lemma, now);
      // And the first one once more.
      await lookUp(store, 'bir', now + 1);
      const planned = new Set(await newWords(store, now + HOUR));
      assert.deepEqual([...held].filter((itemKey) => !planned.has(itemKey)), [], `after ${lemma}`);
      for (const itemKey of planned) if (itemKey.startsWith('w:')) held.add(itemKey);
    }
    assert.ok(held.size >= 2 && held.size < lemmas.length, `${held.size} own words held`);
  });
});

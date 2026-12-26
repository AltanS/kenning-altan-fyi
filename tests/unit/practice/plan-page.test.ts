import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { startCourse } from '#app/components/practice/learner/profile-writes';
import { planLineTexts, type PlanLineText } from '#app/components/practice/plan/plan-lines';
import { readPlan, type PlanPage } from '#app/components/practice/plan/read-plan';
import type { Store } from '#app/lib/store/ports';
import { skillKey, type StepReason } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { content, copy, NOW, plannerFor, storeWith, TODAY, unit, word, wordKeyOf } from './helpers';

const LEMMAS = ['durak', 'kitap', 'pencere'];
const words = LEMMAS.map((lemma) => word(lemma));

async function read(
  store: Store,
  from: LanguageContent = content(),
): Promise<{ page: PlanPage; lines: PlanLineText[] }> {
  const row = await store.rows.profile.get('tr');
  const profile = row?.kind === 'language' ? row : null;
  const page = await readPlan(store, {
    planner: plannerFor(store, from),
    content: from,
    profile,
    glossLang: 'en',
    now: NOW,
  });
  const units = page.units.map((state) => state.unit);
  return {
    page,
    lines: planLineTexts({ today: page.today, units, explainIn: 'en', language: 'Turkish', t: copy('practice') }),
  };
}

/** Three words that were met four days ago and are due now. */
async function withDueWords(source: 'own' | 'course' = 'own'): Promise<Store> {
  const store = await storeWith({ source, words });
  for (const [index, lemma] of LEMMAS.entries())
    await store.reviews.append(answer({ id: `a${index}`, itemKey: wordKeyOf(lemma), day: TODAY - 4 }));
  return store;
}

describe('the five states of the day', () => {
  it('is a first day without steps for a new learner', async () => {
    const { page, lines } = await read(await storeWith());
    assert.equal(page.today.card.state, 'first');
    assert.deepEqual(lines, []);
    assert.equal(page.next, null);
  });

  it('is ready with what is due', async () => {
    const { page, lines } = await read(await withDueWords());
    assert.equal(page.today.card.state, 'ready');
    assert.deepEqual(lines[0]?.details, ['3 words']);
  });

  it('is started after the first answer of today, and holds only the rest', async () => {
    const store = await withDueWords();
    await store.reviews.append(answer({ id: 'now', itemKey: wordKeyOf('durak'), day: TODAY }));
    const { page, lines } = await read(store);
    assert.equal(page.today.card.state, 'started');
    assert.deepEqual(lines[0]?.details, ['2 words']);
  });

  it('is done after the finished plan, and counts tomorrow', async () => {
    const store = await withDueWords();
    for (const lemma of LEMMAS)
      await store.reviews.append(
        answer({ id: `again-${lemma}`, itemKey: wordKeyOf(lemma), day: TODAY, rating: 'again' }),
      );
    // A finished plan has had the second try of each miss too.
    for (const lemma of LEMMAS)
      await store.reviews.append(answer({ id: `second-${lemma}`, itemKey: wordKeyOf(lemma), day: TODAY, retry: true }));
    const { page } = await read(store);
    assert.equal(page.today.card.state, 'done');
    assert.deepEqual(page.dueTomorrow, { words: 3, rules: 0 });
  });

  it('is quiet when nothing is due, and names the real next day', async () => {
    const store = await storeWith({ words: [word('durak')] });
    await store.reviews.append(answer({ id: 'a', itemKey: wordKeyOf('durak'), day: TODAY - 1 }));
    const card = await store.cards.get(wordKeyOf('durak'));
    const { page } = await read(store);
    assert.equal(page.today.card.state, 'quiet');
    assert.deepEqual(page.next, { day: card?.dueDay, hasWords: true });
  });
});

describe('the lines of the plan', () => {
  it('never name a due word or its meaning', async () => {
    const { lines } = await read(await withDueWords('course'));
    const said = JSON.stringify(lines.map(({ title, details, why }) => ({ title, details, why })));
    assert.ok(lines.some((line) => line.part === 'bring-back'));
    for (const { lemma, gloss } of words) {
      assert.ok(!said.includes(lemma), `${lemma} is on the card`);
      assert.ok(!said.includes(gloss), `${gloss} is on the card`);
    }
  });

  it('count words and rules apart', async () => {
    const store = await withDueWords('course');
    await store.reviews.append(
      answer({
        id: 's',
        itemKey: skillKey('tr', 'tr.a1.01'),
        day: TODAY - 5,
        exercise: 'gap',
        exerciseId: 'tr.a1.01.1',
      }),
    );
    const { lines } = await read(store);
    assert.deepEqual(lines[0]?.details, ['3 words and 1 rule']);
  });

  it('say every reason of the engine in both languages', async () => {
    const page = (await read(await withDueWords())).page;
    const origin = { entryId: null, day: null } as const;
    const reasons: StepReason[] = [
      { kind: 'due' },
      { kind: 'missed', day: TODAY - 1 },
      { kind: 'origin', origin: { kind: 'page', ...origin }, lookups: 1 },
      { kind: 'origin', origin: { kind: 'starred' }, lookups: 1 },
      { kind: 'origin', origin: { kind: 'topic', topic: 'food' }, lookups: 0 },
      { kind: 'rule', unitId: 'tr.a1.01', isNew: true },
      { kind: 'rule', unitId: 'tr.a1.01', isNew: false },
      { kind: 'weak-spot', unitId: 'tr.a1.01' },
      { kind: 'make', from: 'unit' },
      { kind: 'make', from: 'own-sentence' },
      { kind: 'make', from: 'sentence-bank' },
    ];
    for (const lng of ['en', 'de'] as const) {
      for (const reason of reasons) {
        const { card, full } = page.today;
        const today = {
          full,
          card: { ...card, parts: { ...card.parts, 'bring-back': { ...card.parts['bring-back'], reasons: [reason] } } },
        };
        const [line] = planLineTexts({
          today,
          units: [unit(1)],
          explainIn: lng,
          language: 'Turkish',
          t: copy('practice', lng),
        });
        const [why = ''] = line?.why ?? [];
        assert.match(why, /^\p{Lu}.*\.$/u, `${lng} ${JSON.stringify(reason)}`);
      }
    }
  });
});

describe('the course in the plan', () => {
  it('is offered in one line and adds no step while the learner has not started it', async () => {
    const { page } = await read(await storeWith({ words }));
    assert.deepEqual(page.today.card.courseOffer, { unitId: 'tr.a1.01' });
    assert.ok(page.today.full.steps.every((step) => step.itemKey.startsWith('w:')));
  });

  it('joins the plan after the tap on the offer', async () => {
    const store = await storeWith({ words });
    await startCourse(store, { lang: 'tr', unitId: 'tr.a1.01', explainIn: 'en' });
    const row = await store.rows.profile.get('tr');
    assert.ok(row?.kind === 'language' && row.source === 'course' && row.startUnit === 'tr.a1.01');
    const { page, lines } = await read(store);
    assert.equal(page.today.card.courseOffer, null);
    assert.ok(page.today.full.steps.some((step) => step.kind === 'rule'));
    assert.equal(lines.find((line) => line.part === 'new')?.newUnit?.id, 'tr.a1.01');
  });

  it('keeps the place of a learner who practises another unit', async () => {
    const store = await storeWith({ source: 'course' });
    await startCourse(store, { lang: 'tr', unitId: 'tr.a1.05', explainIn: 'en' });
    const row = await store.rows.profile.get('tr');
    assert.equal(row?.kind === 'language' ? row.startUnit : null, 'tr.a1.01');
  });

  it('is not needed: own words fill the plan without a pack', async () => {
    const { page, lines } = await read(await withDueWords(), content({ course: { state: 'none' } }));
    assert.equal(page.today.card.courseOffer, null);
    assert.deepEqual(page.units, []);
    assert.deepEqual(lines[0]?.details, ['3 words']);
  });
});

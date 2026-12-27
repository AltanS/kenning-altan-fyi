import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageContent } from '#app/components/practice/content/language-content';
import { startCourse } from '#app/components/practice/learner/profile-writes';
import { planLineTexts, type PlanLineText } from '#app/components/practice/plan/plan-lines';
import { readPlan, type PlanPage } from '#app/components/practice/plan/read-plan';
import { endSession } from '#app/components/practice/session/end-session';
import { SLOT } from '#app/components/practice/text/fill';
import { planHeadline } from '#app/components/practice/text/plan-headline';
import { practiceStates, readPractice } from '#app/lib/page/practice-mark';
import type { Store } from '#app/lib/store/ports';
import { skillKey, type StepReason, type Today } from '#app/lib/tutor/types';
import { answer } from '../tutor/events';
import { content, copy, NOW, plannerFor, storeWith, TODAY, unit, word, wordKeyOf } from './helpers';

const LEMMAS = ['durak', 'kitap', 'pencere'];
const words = LEMMAS.map((lemma) => word(lemma));

async function read(
  store: Store,
  from: LanguageContent = content(),
): Promise<{ page: PlanPage; lines: PlanLineText[]; title: string }> {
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
  const { today, newWords } = page;
  const t = copy('practice');
  return {
    page,
    lines: planLineTexts({ today, newWords, units, own: page.own, explainIn: 'en', language: 'Turkish', t }),
    title: planHeadline({ today, uiLanguage: 'en', t }).title,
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
    const { page } = await read(await missedDay());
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

/** Every due word was missed once and then known. */
async function missedDay(): Promise<Store> {
  const store = await withDueWords();
  for (const lemma of LEMMAS)
    await store.reviews.append(
      answer({ id: `again-${lemma}`, itemKey: wordKeyOf(lemma), day: TODAY, rating: 'again' }),
    );
  // A finished plan has had the second try of each miss too.
  for (const lemma of LEMMAS)
    await store.reviews.append(answer({ id: `second-${lemma}`, itemKey: wordKeyOf(lemma), day: TODAY, retry: true }));
  return store;
}

/** The words that Saved calls "Comes back tomorrow". */
async function savedForTomorrow(store: Store): Promise<number> {
  const rows = await store.rows.items.list();
  const { planToday } = plannerFor(store);
  const states = await practiceStates({ rows, cards: await readPractice(store, rows), planToday, now: NOW });
  return [...states.values()].filter((state) => state.state === 'in' && state.inDays === 1).length;
}

describe('what Practice says about tomorrow', () => {
  /** The day is done, and four words were looked up after it. */
  async function doneWithNewWords(): Promise<Store> {
    const store = await missedDay();
    for (const lemma of ['nehir', 'ekmek', 'su', 'ev'])
      await store.rows.items.put(word(lemma, { addedAt: NOW, lastLookupAt: NOW }));
    return store;
  }

  it('counts the new words of tomorrow too, as many as Saved names', async () => {
    const store = await doneWithNewWords();
    const { page } = await read(store);
    assert.equal(page.today.card.state, 'done');
    assert.equal(await savedForTomorrow(store), 7);
    assert.deepEqual(page.dueTomorrow, { words: 7, rules: 0 });
  });

  it('is the same at the end of the session', async () => {
    const store = await doneWithNewWords();
    const planner = plannerFor(store);
    const { tomorrow } = await endSession({ store, planner, before: new Map(), itemKeys: [], now: NOW });
    assert.deepEqual(tomorrow, (await read(store)).page.dueTomorrow);
  });

  it('leaves out what today still holds, as Saved does, when the end comes before the day is done', async () => {
    const store = await storeWith({ words: LEMMAS.map((lemma) => word(lemma)) });
    const planner = plannerFor(store);
    assert.equal((await planner.planToday(NOW)).full.steps.length > 0, true);
    const { tomorrow } = await endSession({ store, planner, before: new Map(), itemKeys: [], now: NOW });
    assert.equal(await savedForTomorrow(store), 0);
    assert.deepEqual(tomorrow, { words: 0, rules: 0 });
  });

  it('is the next day on a quiet day when only new words wait for it', async () => {
    const store = await withDueWords();
    const { today } = (await read(store)).page;
    const quiet: Today = { ...today, card: { ...today.card, state: 'quiet' }, full: { ...today.full, steps: [] } };
    const step = { kind: 'meet-word', itemKey: wordKeyOf('nehir') } as const;
    const withNew: Today = { ...today, full: { ...today.full, steps: [step] } };
    const nextOn = async (tomorrow: Today) => {
      const planner = { planToday: async (at: number) => (at === NOW ? quiet : tomorrow) };
      const page = await readPlan(store, { planner, content: content(), profile: null, glossLang: 'en', now: NOW });
      return page.next;
    };
    assert.deepEqual(await nextOn(withNew), { day: TODAY + 1, hasWords: true });
    assert.equal(await nextOn(quiet), null);
  });
});

describe('the lines of the plan', () => {
  it('never name a due word or its meaning', async () => {
    const { lines } = await read(await withDueWords('course'));
    const said = JSON.stringify(lines.map(({ title, details, named, why }) => ({ title, details, named, why })));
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

  it('name the new words, so that the learner knows what waits', async () => {
    const { lines } = await read(await storeWith({ words: [word('istasyon'), word('hesap')] }));
    const line = lines.find(({ part }) => part === 'new');
    assert.equal(line?.named?.text, `2 new words: ${SLOT}`);
    assert.deepEqual(line?.named?.names.split(', ').toSorted(), ['hesap', 'istasyon']);
    assert.deepEqual(line?.details, []);
  });

  it('count the new words as soon as one was met, because then its name is the answer', async () => {
    const store = await storeWith({ words: [word('istasyon'), word('hesap')] });
    const { page, lines } = await read(store);
    const met = page.today.full.steps.filter((step) => step.kind === 'first-recall');
    assert.equal(met.length, 2);
    const [first] = met;
    const steps = page.today.full.steps.filter((step) => step.kind !== 'meet-word' || step.itemKey !== first?.itemKey);
    const rest = { ...page.today, full: { ...page.today.full, steps } };
    const planner = { planToday: async () => rest };
    const next = await readPlan(store, { planner, content: content(), profile: null, glossLang: 'en', now: NOW });
    assert.deepEqual(next.newWords, []);
    const [line] = planLineTexts({
      today: rest,
      newWords: next.newWords,
      units: [],
      own: next.own,
      explainIn: 'en',
      language: 'Turkish',
      t: copy('practice'),
    });
    assert.deepEqual([line?.named, line?.details], [null, ['2 new words']]);
    assert.notEqual(lines[0]?.named, null);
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
          newWords: [],
          units: [unit(1)],
          own: page.own,
          explainIn: lng,
          language: 'Turkish',
          t: copy('practice', lng),
        });
        const [why = ''] = line?.why ?? [];
        assert.match(why, /^\p{Lu}.*\.$/u, `${lng} ${JSON.stringify(reason)}`);
      }
    }
  });

  it('say "it" of one rule with three exercises, and "some" of two things', async () => {
    const { page } = await read(await withDueWords());
    const { card, full } = page.today;
    const whyOf = (itemKeys: readonly string[]): string | undefined => {
      const steps = itemKeys.map((itemKey) => ({ kind: 'exercise', itemKey, exerciseId: 'x', why: 'due' }) as const);
      const part = { ...card.parts['bring-back'], steps: steps.length, reasons: [{ kind: 'missed', day: TODAY - 1 } as const] };
      const today = { full: { ...full, steps }, card: { ...card, parts: { ...card.parts, 'bring-back': part } } };
      const [line] = planLineTexts({ today, newWords: [], units: [], own: page.own, explainIn: 'en', language: 'Turkish', t: copy('practice') });
      return line?.why[0];
    };
    const [first, second] = [skillKey('tr', 'tr.a1.01'), skillKey('tr', 'tr.a1.02')];
    assert.equal(whyOf([first, first, first]), 'It was hard last time.');
    assert.equal(whyOf([first, second]), 'Some were hard last time.');
  });
});

describe('the headline', () => {
  it('counts words and not the steps they take', async () => {
    const { page, title } = await read(await storeWith({ words: [word('istasyon'), word('hesap')] }));
    assert.equal(page.today.full.steps.length, 4);
    assert.equal(title, '2 words');
  });

  it('counts a rule once, with all its exercises, and leaves out the sentence at the end', async () => {
    const store = await storeWith({ source: 'course', words });
    const { page, title } = await read(store);
    assert.ok(page.today.full.steps.length > 6);
    assert.equal(title, '3 words and 1 rule');
  });

  it('counts a word once that is asked in both directions', async () => {
    const { page } = await read(await withDueWords());
    const steps = ['w:tr:durak:en:r', 'w:tr:durak:en:p'].map((itemKey) => ({ kind: 'review-word' as const, itemKey }));
    const today = { ...page.today, full: { ...page.today.full, steps } };
    assert.equal(planHeadline({ today, uiLanguage: 'en', t: copy('practice') }).title, '1 word');
  });

  it('names the sentence when that is all', async () => {
    const { page } = await read(await withDueWords());
    const step = { kind: 'exercise', itemKey: 's:tr:tr.a1.01', exerciseId: 'x', why: 'production' } as const;
    const today = { ...page.today, full: { ...page.today.full, steps: [step] } };
    const titles = (['en', 'de'] as const).map(
      (lng) => planHeadline({ today, uiLanguage: lng, t: copy('practice', lng) }).title,
    );
    assert.deepEqual(titles, ['One sentence into Turkish', 'Ein Satz auf Türkisch']);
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

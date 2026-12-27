import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { EntryRow, LanguageProfile, LearnerItem, PersonProfile } from '#app/lib/store/ports';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import type { PlannerDeps } from '#app/lib/tutor/today/ports';
import { DAY_MS, learningDay, partOf, type CoursePack, type Today, type Unit } from '#app/lib/tutor/types';
import { answer } from './events';
import { fakeStore, type FakeContent } from './store-fake';

const NOW = Date.UTC(2026, 11, 26, 12);
const TODAY = learningDay(NOW);
const text = { en: 'x', de: 'x' };

const unit: Unit = {
  schema: 1,
  id: 'de.a1.01',
  lang: 'de',
  order: 1,
  level: 'A1',
  title: text,
  goal: text,
  requires: [],
  rule: { short: text, body: text, examples: [], contrast: {} },
  tags: [],
  vocab: ['home.house'],
  items: [
    { id: 'g1', type: 'gap', gloss: {}, sentence: '___', accepted: ['a'], wrong: [] },
    { id: 'g2', type: 'gap', gloss: {}, sentence: '___', accepted: ['b'], wrong: [] },
    { id: 't1', type: 'translate', gloss: { en: 'I am here.' }, accepted: ['Ich bin da.'], wrong: [] },
  ],
  checks: [],
};
const pack: CoursePack = { schema: 1, lang: 'de', version: '1', units: [unit], tags: [], scenes: [] };

const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
const profile = (source: 'own' | 'course'): LanguageProfile => ({ id: 'de', kind: 'language', glossLang: 'en', size: 'normal', source, startUnit: source === 'own' ? null : unit.id });

function word(lemma: string, more: Partial<LearnerItem> = {}): LearnerItem {
  return {
    id: `i:de:en:${lemma}`,
    lang: 'de',
    lemma,
    glossLang: 'en',
    gloss: `${lemma} in English`,
    glossSource: 'list',
    conceptId: null,
    source: 'looked-up',
    entryId: null,
    context: null,
    contextGloss: null,
    contextForm: null,
    addedAt: NOW,
    lookups: 1,
    lastLookupAt: NOW - DAY_MS,
    ...more,
  };
}

const entry: EntryRow = { id: 'h:1', day: '2026-12-25', at: NOW - DAY_MS, query: 'Der Hund schläft.', from: 'de', to: 'en', headwordId: null, translation: 'The dog sleeps.' };
const opened = word('Hund', { entryId: entry.id, context: 'Der Hund schläft.', contextGloss: 'The dog sleeps.' });

async function plan(content: FakeContent, { now = NOW, ...more }: Partial<PlannerDeps> & { now?: number } = {}) {
  const planner = createPlanner({
    store: fakeStore({ ...content, profile: content.profile ?? [person, profile('own')] }),
    buildTime: now - DAY_MS,
    course: async () => pack,
    topicWords: async () => [{ conceptId: 'first.yes', topic: 'first words' }],
    lemmaOf: async () => null,
    bankSentences: async () => [],
    ...more,
  });
  return { planner, today: await planner.planToday(now) };
}

const keysOf = (today: Today): string[] => today.full.steps.map((step) => step.itemKey);

function makeStep(today: Today) {
  const step = today.full.steps.find((candidate) => partOf(candidate) === 'make');
  assert.ok(step?.kind === 'exercise', 'no make step');
  return step;
}

describe('plan of today, own words only', () => {
  it('holds at most 5 own words, no course step, no topic word, and offers the course', async () => {
    const items = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((lemma) => word(lemma));
    const { today } = await plan({ items });
    assert.equal(today.card.state, 'first');
    assert.equal(today.full.steps.filter((step) => step.kind === 'meet-word').length, 3, 'a first day takes three');
    assert.ok(keysOf(today).every((key) => key.startsWith('w:de:')));
    assert.deepEqual(today.card.courseOffer, { unitId: unit.id });

    const later = await plan({ items, events: [answer({ id: 'a', itemKey: 'w:de:Z:en:r', day: TODAY - 1 })] });
    assert.equal(later.today.full.steps.filter((step) => step.kind === 'meet-word').length, 5);
    assert.ok(keysOf(later.today).every((key) => key.startsWith('w:de:')));
  });

  it('shows the offer alone when no word waits', async () => {
    const { today } = await plan({});
    assert.equal(today.card.parts.new.steps, 0);
    assert.deepEqual(today.card.courseOffer, { unitId: unit.id });
  });

  it('gives a looked-up word its page and day', async () => {
    const { today } = await plan({ items: [opened], history: [entry] });
    assert.deepEqual(today.card.parts.new.reasons, [{ kind: 'origin', origin: { kind: 'page', entryId: 'h:1', day: '2026-12-25' }, lookups: 1 }]);
  });

  it('drops an old lookup, unless it is starred or lookups count', async () => {
    const old = word('Alt', { lastLookupAt: NOW - 31 * DAY_MS });
    assert.deepEqual(keysOf((await plan({ items: [old] })).today), []);
    const favorite = { id: 'f', headwordId: null, senseId: null, lemma: 'Alt', translationSnapshot: '', from: 'de', to: 'en' } as const;
    assert.ok(keysOf((await plan({ items: [old], favorites: [favorite] })).today).length > 0);
    assert.deepEqual(keysOf((await plan({ items: [word('Neu')], profile: [{ ...person, lookupsIn: false }, profile('own')] })).today), []);
  });

  it('drops an old lookup between two learning days, and never in the middle of one', async () => {
    const early = word('Früh', { lastLookupAt: new Date(2026, 10, 25, 4, 30).getTime() });
    const isPlanned = async (...time: [day: number, hour: number, minute: number]): Promise<boolean> =>
      keysOf((await plan({ items: [early] }, { now: new Date(2026, 11, ...time).getTime() })).today).length > 0;
    assert.deepEqual([await isPlanned(25, 4, 0), await isPlanned(25, 12, 0), await isPlanned(26, 3, 59)], [true, true, true], 'the 30th day after it');
    assert.equal(await isPlanned(26, 4, 0), false);
  });

  it('never plans a word that was left out', async () => {
    const itemKey = 'w:de:Weg:en:r';
    const events = [{ kind: 'hide', ref: itemKey, itemKey, id: 'h', at: NOW, day: TODAY, deviceId: 'phone' } as const];
    assert.deepEqual(keysOf((await plan({ items: [word('Weg')], events })).today), []);
  });
});

describe('plan of today, with the course', () => {
  it('opens the unit, and draws no offer', async () => {
    const { today } = await plan({ profile: [person, profile('course')] });
    assert.equal(today.card.parts.new.unitId, unit.id);
    assert.equal(today.card.courseOffer, null);
    assert.ok(today.full.steps.some((step) => step.kind === 'rule' && step.form === 'full'));
  });
});

async function bankSentences() {
  return [{ id: '7', target: 'Das Haus ist alt.', gloss: { en: 'The house is old.' }, credit: { target: { id: '7', author: 'Ada' }, gloss: { en: { id: '8', author: 'Ben' } } } }];
}

/** A sentence is only asked for from the second day on. */
const yesterday = answer({ id: 'y', itemKey: 'w:de:Z:en:r', day: TODAY - 1 });

describe('make a sentence', () => {
  const skill = 's:de:de.a1.01';
  const twoDays = [answer({ id: 'a', itemKey: skill, day: TODAY - 8 }), answer({ id: 'b', itemKey: skill, day: TODAY - 1 })];

  it('takes a translate item of a skill with two good days', async () => {
    const { planner, today } = await plan({ profile: [person, profile('course')], events: twoDays, items: [opened], history: [entry] });
    const step = makeStep(today);
    assert.deepEqual([step.itemKey, step.exerciseId], [skill, 't1']);
    assert.equal(planner.resolveExercise(step)?.recordKey, skill);
  });

  it('never hands out a gap: a translate item seen this week gives way to the next source', async () => {
    const seen = [...twoDays, answer({ id: 'c', itemKey: skill, day: TODAY - 2, exerciseId: 't1' })];
    const content = { profile: [person, profile('course')], events: seen, items: [opened], history: [entry] };
    const { today } = await plan(content);
    assert.equal(makeStep(today).exerciseId, 'own:i:de:en:Hund');

    const askedYesterday = answer({ id: 'd', itemKey: 'w:de:Z:en:r', day: TODAY - 1, exerciseId: 'own:i:de:en:Hund' });
    const bank = await plan({ ...content, events: [...seen, askedYesterday] }, { bankSentences });
    assert.equal(makeStep(bank.today).exerciseId, 'bank:7');

    const nothing = await plan({ profile: content.profile, events: seen });
    assert.equal(nothing.today.card.parts.make.steps, 0);
  });

  it('else takes a sentence the reader typed, recorded against the word', async () => {
    const { planner, today } = await plan({ items: [opened], history: [entry], events: [yesterday] });
    const step = makeStep(today);
    const resolved = planner.resolveExercise(step);
    assert.deepEqual([resolved?.recordKey, resolved?.item.id, resolved?.item.type], ['w:de:Hund:en:r', 'own:i:de:en:Hund', 'translate']);
    assert.equal(resolved?.credit, undefined);
    assert.deepEqual(today.reasons.at(-1), { kind: 'make', from: 'own-sentence' });
  });

  it('never takes a sentence typed in the gloss language', async () => {
    const { today } = await plan({ items: [opened], history: [{ ...entry, from: 'en', to: 'de' }], events: [yesterday] });
    assert.equal(today.card.parts.make.steps, 0);
  });

  it('falls back to the sentence bank', async () => {
    const { planner, today } = await plan({ items: [word('Haus')], events: [yesterday] }, { bankSentences });
    const step = makeStep(today);
    const resolved = planner.resolveExercise(step);
    assert.deepEqual([step.exerciseId, resolved?.recordKey], ['bank:7', 'w:de:Haus:en:r']);
    assert.deepEqual([resolved?.credit?.target.author, resolved?.credit?.gloss.en?.author], ['Ada', 'Ben']);
  });

  it('draws two lines when there is nothing to write', async () => {
    const { today } = await plan({ items: [word('Haus')], events: [yesterday] });
    assert.equal(today.card.parts.make.steps, 0);
  });
});

describe('day states and the short plan', () => {
  const itemKey = 'w:de:Haus:en:r';
  const items = [word('Haus')];
  const earlier = answer({ id: 'a', itemKey, day: TODAY - 9 });

  it('is ready, started, done or quiet', async () => {
    const state = async (content: FakeContent): Promise<string> => (await plan(content)).today.card.state;
    assert.equal(await state({ items, events: [earlier] }), 'ready');
    const other = answer({ id: 'b', itemKey: 'w:de:Z:en:r', day: TODAY, at: NOW });
    assert.equal(await state({ items, events: [earlier, other] }), 'started');
    const answered = answer({ id: 'd', itemKey, day: TODAY, at: NOW });
    assert.equal(await state({ items: [], events: [earlier, answered] }), 'done');
    assert.equal(await state({ events: [answer({ id: 'c', itemKey, day: TODAY })] }), 'quiet');
  });

  it('draws no short button when the short plan is the same', async () => {
    const { today } = await plan({ events: [earlier] });
    assert.deepEqual([today.short, today.card.shortMinutes], [null, null]);
  });

  it('offers a short plan without new words when the full one has them', async () => {
    const { today } = await plan({ items: [word('Haus'), word('Baum')], events: [earlier] });
    assert.ok(today.short !== null && today.card.shortMinutes !== null);
    assert.deepEqual(today.short.steps.filter((step) => partOf(step) === 'new'), []);
  });
});

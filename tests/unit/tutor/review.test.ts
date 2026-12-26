/** What an independent review reproduced. Each case failed before its fix. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { EntryRow, LanguageProfile, LearnerItem, PersonProfile } from '#app/lib/store/ports';
import type { Lang } from '#app/lib/lang';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { toKnownForms } from '#app/lib/tutor/check/normalise';
import { unitGate } from '#app/lib/tutor/plan/unit-gate';
import { repairFutureEvents } from '#app/lib/tutor/schedule/clock';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import {
  DAY_MS,
  learningDay,
  partOf,
  type Card,
  type CheckResult,
  type CoursePack,
  type ExerciseItem,
  type MarkEvent,
  type RecallKey,
  type ReviewEvent,
  type Today,
  type Unit,
} from '#app/lib/tutor/types';
import { answer } from './events';
import { fakeStore } from './store-fake';

const NOW = Date.UTC(2026, 11, 26, 12);
const TODAY = learningDay(NOW);
const text = { en: 'x', de: 'x' };

function key(lemma: string, more: Partial<RecallKey> = {}): RecallKey {
  return { lemma, gender: null, article: null, also: [], near: [], ...more };
}

function outcome(result: CheckResult): string {
  if (result.kind === 'nudge') return 'nudge';
  if (result.verdict.kind === 'correct') return result.verdict.slip === null ? 'right' : result.verdict.slip;
  return result.verdict.kind;
}

const recall = (lang: Lang, wanted: RecallKey, typed: string): string => outcome(checkRecall(wanted, typed, { lang, knownForms: new Set(), nudged: true }));

function gap(accepted: string, more: { strict?: true } = {}): ExerciseItem {
  return { id: 'x', type: 'gap', gloss: {}, sentence: '___', accepted: [accepted], wrong: [], ...more };
}

function sentence(accepted: string): ExerciseItem {
  return { id: 'x', type: 'translate', gloss: {}, accepted: [accepted], wrong: [] };
}

interface Typed {
  lang: Lang;
  item: ExerciseItem;
  typed: string;
}

function checked({ lang, item, typed }: Typed, known: string[] = []): string {
  return outcome(checkItem(item, typed, { lang, knownForms: toKnownForms(known, lang), nudged: true }));
}

describe('the exact key is never a miss', () => {
  it('takes a word that starts with an article as it is', () => {
    const cases: [Lang, string][] = [['tr', 'bir şey'], ['en', 'a lot'], ['de', 'ein bisschen'], ['es', 'una vez'], ['de', 'der Hund'], ['es', 'las gafas']];
    for (const [lang, lemma] of cases) assert.equal(recall(lang, key(lemma), lemma), 'right', lemma);
  });

  it('knows the plural articles of Spanish', () => {
    assert.equal(recall('es', key('gafas', { gender: 'f', article: 'las' }), 'las gafas'), 'right');
    assert.equal(recall('es', key('padres'), 'los padres'), 'right');
  });

  it('does not take half of such a word', () => {
    assert.equal(recall('en', key('a lot'), 'lot'), 'miss');
  });
});

describe('a missing accent is a mark', () => {
  it('counts in a synonym, a noun and a Turkish circumflex', () => {
    assert.equal(recall('es', key('bus', { also: ['autobús'] }), 'autobus'), 'mark');
    assert.equal(recall('de', key('Café', { gender: 'n', article: 'das' }), 'das Cafe'), 'mark');
    assert.equal(recall('tr', key('dükkân'), 'dükkan'), 'mark');
    assert.equal(recall('en', key('café'), 'cafe'), 'mark');
    assert.equal(recall('tr', key('lamba', { also: ['ışık'] }), 'isik'), 'letter');
    assert.equal(recall('de', key('Mädel', { also: ['Mädchen'] }), 'Madchen'), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('dükkânda'), typed: 'dükkanda' }), 'mark');
  });

  it('is a miss on a strict item', () => {
    assert.equal(checked({ lang: 'es', item: gap('él', { strict: true }), typed: 'el' }), 'miss');
  });
});

describe('wrong is not called right', () => {
  it('forgives a mark that was left off, never one that was added', () => {
    assert.equal(checked({ lang: 'tr', item: gap('okulu'), typed: 'okulü' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('evi'), typed: 'evı' }), 'miss');
    assert.equal(checked({ lang: 'es', item: gap('mano'), typed: 'maño' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('gözlük'), typed: 'gozluk' }), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('kapıyı'), typed: 'kapiyi' }), 'letter');
  });

  it('holds ı and ü to account when the learner typed a Turkish vowel', () => {
    assert.equal(checked({ lang: 'tr', item: gap('otobüse biniyoruz'), typed: 'otobüse biniyorüz' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('gözlük'), typed: 'gözluk' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('gözlük'), typed: 'gozlük' }), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('ışık'), typed: 'işik' }), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap("İstanbul'a"), typed: "ıstanbul'a" }), 'letter');
  });

  it('is not sure about a typo that may be another form', () => {
    const cases: [string, string][] = [
      ['Wir schauen abends fern.', 'Wir schauten abends fern.'],
      ['Wir sehen abends fern.', 'Wir sahen abends fern.'],
      ['Ich telefoniere mit ihrem Bruder.', 'Ich telefoniere mit ihren Bruder.'],
      ['Ich muss morgen früh aufstehen.', 'Ich muss morgen früh ausstehen.'],
      ['Ich muss morgen früh aufstehen.', 'Ich muss morgen früh auf stehen.'],
    ];
    for (const [accepted, typed] of cases) assert.equal(checked({ lang: 'de', item: sentence(accepted), typed }), 'not-checked', typed);
  });

  it('still forgives swapped and doubled letters in a sentence', () => {
    assert.equal(checked({ lang: 'de', item: sentence('Ich komme heute.'), typed: 'Ich komme huete.' }), 'typo');
    assert.equal(checked({ lang: 'de', item: sentence('Ich komme heute.'), typed: 'Ich kome heute.' }), 'typo');
  });

  it('does not split or join German words for free', () => {
    assert.equal(checked({ lang: 'de', item: gap('aufstehen'), typed: 'auf stehen' }), 'miss');
  });

  it('gives a strict item its spaces and apostrophes', () => {
    assert.equal(checked({ lang: 'tr', item: gap('geliyor musun', { strict: true }), typed: 'geliyormusun' }), 'miss');
    assert.equal(checked({ lang: 'en', item: gap("it's", { strict: true }), typed: 'its' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('ben de', { strict: true }), typed: 'bende' }), 'miss');
  });
});

const ITEM = 'w:tr:kapı:de:r';
const mark = (id: string, ref: string, day = TODAY): MarkEvent => ({ kind: 'void', id, ref, itemKey: ITEM, at: day * DAY_MS, day, deviceId: 'phone' });

describe('clock repair', () => {
  const good = answer({ id: 'p', itemKey: ITEM, day: TODAY - 3 });
  const ahead = answer({ id: 'x', itemKey: ITEM, day: TODAY + 400, rating: 'again' });
  const phone = repairFutureEvents({ events: [good, ahead], today: TODAY, deviceId: 'phone' });
  const later = repairFutureEvents({ events: [good, ahead], today: TODAY + 2, deviceId: 'phone' });

  it('never takes back an answer of another device, whose clock may be the right one', () => {
    assert.deepEqual(repairFutureEvents({ events: [good, ahead], today: TODAY, deviceId: 'laptop' }), []);
  });

  it('writes the same records on every day', () => {
    assert.deepEqual(phone, later);
    assert.deepEqual(foldCard(ITEM, [good, ahead, ...phone]), foldCard(ITEM, [good]));
  });

  it('keeps a slip the learner took back', () => {
    assert.deepEqual(foldCard(ITEM, [good, ahead, mark('v', 'x'), ...phone]), foldCard(ITEM, [good]));
  });

  it('leaves a clock that is only days ahead to heal itself', () => {
    const near = answer({ id: 'n', itemKey: ITEM, day: TODAY + 20 });
    assert.deepEqual(repairFutureEvents({ events: [near], today: TODAY, deviceId: 'phone' }), []);
  });

  it('does not take the repaired answer for the newest one', async () => {
    const old = answer({ id: 'o', itemKey: 'w:de:Z:en:r', day: TODAY - 30 });
    const bad = answer({ id: 'x2', itemKey: 'w:de:Z:en:r', day: TODAY + 400 });
    const events = [old, bad, ...repairFutureEvents({ events: [old, bad], today: TODAY, deviceId: 'phone' })];
    const planner = createPlanner({ ...deps, store: fakeStore({ profile: [person, profile('own')], items: [word('Haus')], events }) });
    const today = await planner.planToday(NOW);
    assert.equal(today.full.mode, 'return');
  });
});

describe('a void of a void', () => {
  it('brings the answer back, and a second void of the same answer still holds', () => {
    const given = answer({ id: 'a', itemKey: ITEM, day: TODAY });
    assert.deepEqual(foldCard(ITEM, [given, mark('v1', 'a'), mark('v2', 'v1')]), foldCard(ITEM, [given]));
    assert.equal(foldCard(ITEM, [given, mark('v1', 'a'), mark('v2', 'v1'), mark('v3', 'a')]), null);
  });
});

const card = (itemKey: string, more: Partial<Card> = {}): Card => ({
  itemKey, kind: 'skill', status: 'active', firstDay: 1, lastDay: 1, dueDay: 2, stability: 1, difficulty: 5, reps: 1, lapses: 0, lastRating: 'again', ...more,
});

const order = ['u1', 'u2', 'u3', 'u4'];
const chain = new Map([['u2', ['u1']], ['u3', ['u2']], ['u4', ['u3']]]);
const gate = (cards: Card[], startAt = 0, empty: string[] = []): string | null =>
  unitGate({ order, requires: chain, cards: new Map(cards.map((entry) => [entry.itemKey, entry])), startAt, empty: new Set(empty) });

describe('the unit gate', () => {
  it('opens the chosen unit whatever else is unpassed', () => {
    assert.equal(gate([card('u3')], 0), 'u1');
  });

  it('is not blocked by a unit that was left out', () => {
    assert.equal(gate([card('u1', { status: 'hidden' })]), 'u2');
  });

  it('judges the unit met last, not the highest one', () => {
    assert.equal(gate([card('u3'), card('u1', { firstDay: 9, reps: 2, lastRating: 'good' })]), 'u2');
  });

  it('steps over a unit with no exercise left', () => {
    assert.equal(gate([card('u1', { reps: 2, lastRating: 'good' })], 0, ['u2']), 'u3');
    assert.equal(gate([], 0, ['u1']), 'u2');
  });
});

const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
const profile = (source: 'own' | 'course', startUnit: string | null = null): LanguageProfile => ({ id: 'de', kind: 'language', glossLang: 'en', size: 'normal', source, startUnit });

function word(lemma: string, more: Partial<LearnerItem> = {}): LearnerItem {
  return {
    id: `i:de:en:${lemma}`, lang: 'de', lemma, glossLang: 'en', gloss: `${lemma} in English`, glossSource: 'list', conceptId: null, source: 'looked-up',
    entryId: null, context: null, contextGloss: null, contextForm: null, addedAt: NOW, lookups: 1, lastLookupAt: NOW - DAY_MS, ...more,
  };
}

function unit(n: number): Unit {
  return {
    schema: 1, id: `de.u${n}`, lang: 'de', order: n, level: 'A1', title: text, goal: text, requires: n === 1 ? [] : [`de.u${n - 1}`],
    rule: { short: text, body: text, examples: [], contrast: {} }, tags: [], vocab: n === 1 ? ['home.house'] : [],
    items: Array.from({ length: 6 }, (_, index): ExerciseItem => ({ id: `u${n}.${index}`, type: 'gap', gloss: {}, sentence: '___', accepted: ['a'], wrong: [] })),
    checks: [],
  };
}

const pack: CoursePack = { schema: 1, lang: 'de', version: '1', units: [unit(1), unit(2)], tags: [], scenes: [] };
const deps = { buildTime: NOW - 30 * DAY_MS, course: async () => pack, topicWords: async () => [], lemmaOf: async () => 'Haus', bankSentences: async () => [] };

interface World {
  items?: LearnerItem[];
  events?: ReviewEvent[];
  history?: EntryRow[];
  source?: 'own' | 'course';
}

async function planned({ items = [], events = [], history = [], source = 'own' }: World) {
  const store = fakeStore({ profile: [person, profile(source)], items, events, history });
  const planner = createPlanner({ ...deps, store });
  return { planner, store, today: await planner.planToday(NOW) };
}

const keys = (today: Today): string[] => today.full.steps.map((step) => step.itemKey);
const yesterday = answer({ id: 'y', itemKey: 'w:de:Z:en:r', day: TODAY - 1 });

describe('own words', () => {
  it('meets a concept once, although two rows hold it', async () => {
    const rows = [word('Schloss', { conceptId: 'town.castle' }), word('Schloss', { id: 'i:de:tr:Schloss', glossLang: 'tr', conceptId: 'town.castle' })];
    const { today } = await planned({ items: rows, events: [yesterday] });
    assert.equal(today.full.steps.filter((step) => step.kind === 'meet-word').length, 1);
  });

  it('gives a stable word its second direction, however old the lookup is', async () => {
    const itemKey = 'w:de:Haus:en:r';
    const events = [-60, -45, -1].map((day) => answer({ id: `a${day}`, itemKey, day: TODAY + day }));
    const { today } = await planned({ items: [word('Haus', { lastLookupAt: NOW - 90 * DAY_MS })], events });
    assert.ok(keys(today).includes('w:de:Haus:en:p'), keys(today).join(' '));
  });

  it('leaves the course its word when the lookup dropped out', async () => {
    const old = word('Haus', { conceptId: 'home.house', lastLookupAt: NOW - 40 * DAY_MS });
    const met = answer({ id: 'm', itemKey: 's:de:de.u1', day: TODAY - 1 });
    const { today } = await planned({ items: [old], events: [met], source: 'course' });
    assert.ok(keys(today).includes('c:home.house:de:p'), keys(today).join(' '));
  });

  const entry: EntryRow = { id: 'h:1', day: '2026-12-01', at: NOW, query: 'Der Hund schläft.', from: 'de', to: 'en', headwordId: null, translation: 'The dog sleeps.' };
  const opened = word('Hund', { entryId: entry.id, context: 'Der Hund schläft.', contextGloss: 'The dog sleeps.' });
  const itemKey = 'w:de:Hund:en:r';

  it('never brings a hidden sentence back, however old the mark is', async () => {
    const hidden: MarkEvent = { kind: 'hide', id: 'h', ref: 'own:i:de:en:Hund', itemKey, at: NOW - 90 * DAY_MS, day: TODAY - 90, deviceId: 'phone' };
    const { today } = await planned({ items: [opened], history: [entry], events: [hidden, answer({ id: 'a', itemKey, day: TODAY - 9 })] });
    assert.equal(today.card.parts.make.steps, 0);
  });

  it('still resolves the sentence after the plan was made again', async () => {
    const events = [answer({ id: 'a', itemKey, day: TODAY - 9 })];
    const { planner, today } = await planned({ items: [opened], history: [entry], events });
    const step = today.full.steps.find((candidate) => partOf(candidate) === 'make');
    assert.ok(step?.kind === 'exercise');
    // Answering the sentence rests it, so the new plan does not draw it.
    events.push(answer({ id: 'b', itemKey, day: TODAY, at: NOW, exerciseId: 'own:i:de:en:Hund' }));
    const again = await planner.planToday(NOW);
    assert.equal(again.card.parts.make.steps, 0);
    assert.equal(planner.resolveExercise(step)?.item.id, 'own:i:de:en:Hund');
  });
});

const rules = (today: Today): string[] => today.full.steps.flatMap((step) => (step.kind === 'rule' ? [step.itemKey] : []));

describe('a unit with every exercise hidden', () => {
  const hides = unit(1).items.map((item): MarkEvent => ({ kind: 'hide', id: `h${item.id}`, ref: item.id, itemKey: 's:de:de.u1', at: NOW - DAY_MS, day: TODAY - 1, deviceId: 'phone' }));

  it('is stepped over, not shown as a bare rule', async () => {
    const { today } = await planned({ events: hides, source: 'course' });
    assert.deepEqual(rules(today), ['s:de:de.u2']);
  });

  it('is not due and takes no room', async () => {
    const met = answer({ id: 'm', itemKey: 's:de:de.u1', day: TODAY - 5 });
    const { today } = await planned({ events: [met, ...hides], source: 'course' });
    assert.equal(today.full.dueShown, 0);
    assert.deepEqual(rules(today), ['s:de:de.u2']);
  });
});

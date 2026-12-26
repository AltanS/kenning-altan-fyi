/** The rulings of the second review. Each case failed before its change. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { LanguageProfile, LearnerItem, PersonProfile } from '#app/lib/store/ports';
import type { Lang } from '#app/lib/lang';
import { checkItem, readAnswer } from '#app/lib/tutor/check/check-item';
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { toKnownForms } from '#app/lib/tutor/check/normalise';
import { repairFutureEvents, serverOffsetOf, trueNow } from '#app/lib/tutor/schedule/clock';
import { createPlanner } from '#app/lib/tutor/today/create-planner';
import {
  DAY_MS,
  learningDay,
  type CheckResult,
  type CoursePack,
  type ExerciseItem,
  type MarkEvent,
  type RecallKey,
  type ReviewEvent,
  type Today,
  type Unit,
  type Wrong,
} from '#app/lib/tutor/types';
import { answer } from './events';
import { fakeStore } from './store-fake';

function outcome(result: CheckResult): string {
  if (result.kind === 'nudge') return `nudge ${result.reason}`;
  if (result.verdict.kind === 'correct') return result.verdict.slip ?? 'right';
  if (result.verdict.kind === 'miss') return result.verdict.errorTag ?? 'miss';
  return 'not-checked';
}

function gap(accepted: string, more: { cue?: string; strict?: true; wrong?: Wrong[] } = {}): ExerciseItem {
  return { id: 'x', type: 'gap', gloss: {}, sentence: '___', accepted: [accepted], wrong: [], ...more };
}

function sentence(accepted: string): ExerciseItem {
  return { id: 'x', type: 'translate', gloss: {}, accepted: [accepted], wrong: [] };
}

interface Typed {
  lang: Lang;
  item: ExerciseItem;
  typed: string;
  known?: string[];
}

function checked({ lang, item, typed, known = [] }: Typed): string {
  return outcome(checkItem(item, typed, { lang, knownForms: toKnownForms(known, lang), nudged: true }));
}

function key(lemma: string, more: Partial<RecallKey> = {}): RecallKey {
  return { lemma, gender: null, article: null, also: [], near: [], ...more };
}

interface Recalled {
  lang: Lang;
  wanted: RecallKey;
  typed: string;
  nudged?: boolean;
}

const recalled = ({ lang, wanted, typed, nudged = true }: Recalled): string => outcome(checkRecall(wanted, typed, { lang, knownForms: new Set(), nudged }));

describe('1, a printed stem and a word of its own', () => {
  const item = gap('[zur|zu der]', { cue: 'zu', wrong: [{ answer: 'zu die', tag: 'de.case' }] });

  it('reads the typed word apart from the stem too, and keeps the tag of a named wrong answer', () => {
    const read = readAnswer({ item, typed: 'der', context: { lang: 'de', knownForms: new Set(), nudged: true } });
    assert.deepEqual([outcome(read.result), read.written], ['right', 'zu der']);
    assert.equal(checked({ lang: 'de', item, typed: 'die' }), 'de.case');
  });
});

describe('1, a stem that is part of the word', () => {
  const item = gap('biliyor musun', { cue: 'bilmek', wrong: [{ answer: 'biliyormusun', tag: 'tr.question.joined' }] });

  it('is not read apart, so a named wrong answer is not forgiven as a space', () => {
    assert.equal(checked({ lang: 'tr', item, typed: 'iyormusun' }), 'tr.question.joined');
  });
});

describe('2, what proves a Turkish keyboard', () => {
  const day = (typed: string): string => checked({ lang: 'tr', item: gap('günaydın'), typed });

  it('takes ö, ü and ç as proof of themselves only', () => {
    assert.equal(day('günaydin'), 'letter');
    assert.equal(day('gunaydın'), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('gözlük'), typed: 'gözluk' }), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('üzümlü'), typed: 'üzümlu' }), 'miss');
  });

  it('takes ı, ş, ğ and İ as proof of the keyboard', () => {
    assert.equal(checked({ lang: 'tr', item: gap('ışığı'), typed: 'ışıği' }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('İyi kapı'), typed: 'İyi kapi' }), 'miss');
  });

  it('reads a text in capitals with I as ı and as i', () => {
    assert.equal(checked({ lang: 'tr', item: gap('denize'), typed: 'DENIZE' }), 'right');
    assert.equal(checked({ lang: 'tr', item: sentence('İyi günler.'), typed: 'IYI GUNLER' }), 'letter');
    assert.equal(recalled({ lang: 'tr', wanted: key('diş'), typed: 'DIŞ' }), 'right');
    assert.equal(recalled({ lang: 'tr', wanted: key('kapı'), typed: 'KAPI' }), 'right');
  });
});

describe('2, capitals letter by letter', () => {
  const inCapitals = (lemma: string, typed: string): string => recalled({ lang: 'tr', wanted: key(lemma), typed });

  it('reads each I as the key has that letter', () => {
    assert.equal(inCapitals('kitaplık', 'KITAPLIK'), 'right');
    assert.equal(inCapitals('alışveriş', 'ALISVERIS'), 'letter');
    assert.equal(inCapitals('diş', 'BIR DIŞ'), 'right');
  });

  it('keeps a slip in a text in capitals a slip', () => {
    assert.equal(inCapitals('kışın', 'KIŞŞIN'), 'typo');
  });
});

describe('3, a left-off mark and a listed bare form', () => {
  it('is no miss, unless the keyboard is proved or the item is strict', () => {
    assert.equal(checked({ lang: 'tr', item: gap('işe'), typed: 'ise', known: ['ise', 'işe'] }), 'letter');
    assert.equal(checked({ lang: 'tr', item: gap('sınıfta işe'), typed: 'sınıfta ise', known: ['ise'] }), 'miss');
    assert.equal(checked({ lang: 'tr', item: gap('işe', { strict: true }), typed: 'ise', known: ['ise'] }), 'miss');
  });
});

describe('3, another real word', () => {
  it('is no typo', () => {
    const wanted = key('perro');
    assert.equal(recalled({ lang: 'es', wanted, typed: 'pero' }), 'typo');
    assert.equal(outcome(checkRecall(wanted, 'pero', { lang: 'es', knownForms: toKnownForms(['pero'], 'es'), nudged: true })), 'miss');
  });
});

describe('4, ei and ie swapped', () => {
  it('is not sure, in a word, a gap and a sentence', () => {
    assert.equal(checked({ lang: 'de', item: sentence('Wir bleiben zu Hause.'), typed: 'Wir blieben zu Hause.' }), 'not-checked');
    assert.equal(checked({ lang: 'de', item: gap('bleiben'), typed: 'blieben' }), 'not-checked');
    assert.equal(recalled({ lang: 'de', wanted: key('die Leiter'), typed: 'die Lieter', nudged: false }), 'not-checked');
    assert.equal(recalled({ lang: 'de', wanted: key('Arbeit', { article: 'die', gender: 'f' }), typed: 'die Arbiet' }), 'not-checked');
  });

  it('keeps the other swaps', () => {
    assert.equal(checked({ lang: 'de', item: sentence('Ich komme heute.'), typed: 'Ich komme huete.' }), 'typo');
    assert.equal(checked({ lang: 'en', item: sentence('I receive it.'), typed: 'I recieve it.' }), 'typo');
  });

  it('is a German rule only', () => {
    assert.equal(checked({ lang: 'en', item: gap('receive'), typed: 'recieve' }), 'miss');
  });

  it('does not excuse another wrong word beside the swap', () => {
    assert.equal(checked({ lang: 'de', item: gap('mein Bein'), typed: 'mien Hund' }), 'miss');
  });
});

describe('5, joined and separate words', () => {
  it('takes the wrong one of a pair for a miss, in a gap and in a sentence', () => {
    assert.equal(checked({ lang: 'es', item: sentence('¿Por qué no vienes?'), typed: '¿Porque no vienes?' }), 'miss');
    assert.equal(checked({ lang: 'es', item: gap('porque'), typed: 'por qué' }), 'miss');
    assert.equal(checked({ lang: 'es', item: gap('también'), typed: 'tan bien' }), 'miss');
    assert.equal(checked({ lang: 'es', item: gap('si no'), typed: 'sino' }), 'miss');
    assert.equal(checked({ lang: 'en', item: gap('every day'), typed: 'everyday' }), 'miss');
    assert.equal(checked({ lang: 'en', item: sentence('Maybe it rains.'), typed: 'May be it rains.' }), 'miss');
  });

  it('leaves joining free for other words', () => {
    assert.equal(checked({ lang: 'en', item: gap('ice cream'), typed: 'icecream' }), 'mark');
    assert.equal(checked({ lang: 'es', item: gap('por qué'), typed: 'por que' }), 'mark');
  });
});

describe('6, articles', () => {
  const parents = key('Eltern', { article: 'die' });
  const gafas = key('gafas', { article: 'las', gender: 'f' });
  const de = (typed: string, nudged = true): string => recalled({ lang: 'de', wanted: parents, typed, nudged });

  it('wants the plural article of a plural word', () => {
    for (const typed of ['der Eltern', 'das Eltern', 'ein Eltern', 'Eltern']) assert.equal(de(typed), 'de.gender.article', typed);
    assert.equal(de('die Eltern'), 'right');
    assert.equal(de('Eltern', false), 'nudge article');
    assert.equal(recalled({ lang: 'es', wanted: gafas, typed: 'una gafas' }), 'es.gender.article');
    assert.equal(recalled({ lang: 'es', wanted: gafas, typed: 'unas gafas' }), 'right');
    assert.equal(recalled({ lang: 'es', wanted: key('padres', { article: 'los', gender: 'm' }), typed: 'el padres' }), 'es.gender.article');
  });

  const hospital = key('Krankenhaus', { article: 'das', gender: 'n', also: ['Klinik', 'Spital'], alsoKeys: [{ lemma: 'Klinik', article: 'die', gender: 'f' }] });
  const at = (typed: string, nudged = true): string => recalled({ lang: 'de', wanted: hospital, typed, nudged });
  const isUnchecked = (typed: string): boolean => {
    const result = checkRecall(hospital, typed, { lang: 'de', knownForms: new Set(), nudged: true });
    return result.kind === 'verdict' && result.isArticleUnchecked === true;
  };

  it('judges a synonym by its own article when the list has the word', () => {
    assert.equal(at('die Klinik'), 'right');
    assert.equal(at('der Klinik'), 'de.gender.article');
    assert.equal(at('Klinik', false), 'nudge article');
  });

  it('else judges the word alone, and says that the article was not checked', () => {
    assert.equal(at('der Spital'), 'right');
    assert.equal(isUnchecked('der Spital'), true);
    assert.equal(isUnchecked('die Klinik'), false);
  });
});

const NOW = Date.UTC(2026, 11, 26, 12);
const TODAY = learningDay(NOW);
const text = { en: 'x', de: 'x' };
const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'de', explainIn: 'en', lookupsIn: true };
const profile = (source: 'own' | 'course'): LanguageProfile => ({ id: 'de', kind: 'language', glossLang: 'en', size: 'normal', source, startUnit: null });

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
    items: Array.from({ length: 8 }, (_, index): ExerciseItem => ({ id: `u${n}.${index}`, type: 'gap', gloss: {}, sentence: '___', accepted: ['a'], wrong: [] })),
    checks: [],
  };
}

const pack: CoursePack = { schema: 1, lang: 'de', version: '1', units: [unit(1), unit(2), unit(3)], tags: [], scenes: [] };

interface World {
  items?: LearnerItem[];
  events?: ReviewEvent[];
  source?: 'own' | 'course';
  lookupsIn?: boolean;
  now?: number;
  buildTime?: number;
}

async function planned({ items = [], events = [], source = 'own', lookupsIn = true, now = NOW, buildTime = NOW - 90 * DAY_MS }: World): Promise<Today> {
  const planner = createPlanner({
    store: fakeStore({ profile: [{ ...person, lookupsIn }, profile(source)], items, events }),
    buildTime,
    course: async () => pack,
    topicWords: async () => [],
    lemmaOf: async () => 'Haus',
    bankSentences: async () => [],
  });
  return planner.planToday(now);
}

const met = (today: Today): string[] => today.full.steps.flatMap((step) => (step.kind === 'meet-word' ? [step.itemKey] : []));
const keys = (today: Today): string[] => today.full.steps.map((step) => step.itemKey);
const given = (id: string, itemKey: string, days: number): ReviewEvent => answer({ id, itemKey, day: TODAY + days });
const hide = (itemKey: string): MarkEvent => ({ kind: 'hide', id: `h${itemKey}`, ref: itemKey, itemKey, at: NOW - DAY_MS, day: TODAY - 1, deviceId: 'phone' });

describe('7, new words', () => {
  const house = { conceptId: 'home.house' };
  const both = [word('Haus', house), word('Haus', { ...house, id: 'i:de:tr:Haus', glossLang: 'tr' })];
  const unitMet = given('m', 's:de:de.u1', -1);
  const recent = given('z', 'w:de:Z:en:r', -1);
  const ofHouse = (today: Today): string[] => keys(today).filter((itemKey) => itemKey.includes('ouse') || itemKey.includes('Haus'));

  it('leaves out a concept under every key once it is left out under one', async () => {
    for (const itemKey of ['w:de:Haus:en:r', 'c:home.house:de:r', 'c:home.house:de:p']) {
      assert.deepEqual(ofHouse(await planned({ items: both, events: [recent, unitMet, hide(itemKey)], source: 'course' })), [], itemKey);
    }
  });

  it('also drops the other direction of a course word, that no row of the learner holds', async () => {
    const events = [given('a', 'c:castle:de:p', -30), hide('c:castle:de:r')];
    assert.deepEqual(keys(await planned({ events })), []);
  });

  it('does not review the other direction of a left-out concept either', async () => {
    const events = [given('a', 'c:home.house:de:r', -30), given('b', 'c:home.house:de:p', -30), hide('c:home.house:de:r')];
    assert.deepEqual(ofHouse(await planned({ items: both, events })), []);
  });

  it('never meets a concept that has a card again', async () => {
    const events = [recent, given('a', 'w:de:Haus:en:r', -20)];
    assert.deepEqual(met(await planned({ items: both, events })), []);
  });

  const strong = (itemKey: string): ReviewEvent[] => [given(`a${itemKey}`, itemKey, -30), given(`b${itemKey}`, itemKey, -12)];

  it('adds the second direction of a practised word once', async () => {
    assert.deepEqual(met(await planned({ items: both, events: [recent, ...strong('w:de:Haus:en:r')] })), ['c:home.house:de:p']);
    const events = [recent, ...strong('w:de:Haus:tr:r'), given('p', 'w:de:Haus:en:p', -20)];
    assert.deepEqual(met(await planned({ items: both, events })), []);
  });

  it('keeps a concept that is left out under one row out of the second direction of another', async () => {
    const events = [recent, ...strong('w:de:Haus:en:r'), hide('w:de:Haus:tr:r')];
    assert.deepEqual(ofHouse(await planned({ items: both, events })), []);
  });

  it('keeps what was left out in one language open in another', async () => {
    const today = await planned({ events: [unitMet, hide('c:home.house:es:r')], source: 'course' });
    assert.deepEqual(met(today), ['c:home.house:de:p']);
  });

  it('does not meet a course word whose concept has a card and no word of the learner', async () => {
    assert.deepEqual(met(await planned({ events: [unitMet, given('a', 'c:home.house:de:r', -20)], source: 'course' })), []);
  });

  it('does not take the card of another language for one of this one', async () => {
    assert.deepEqual(met(await planned({ events: [unitMet, given('a', 'c:home.house:es:r', -20)], source: 'course' })), ['c:home.house:de:p']);
  });

  it('does not count the reviews of a left-out concept against new words', async () => {
    const events = Array.from({ length: 70 }, (_, index) => [given(`g${index}`, `c:x${index}:de:p`, -1), hide(`c:x${index}:de:r`)]).flat();
    const today = await planned({ items: [word('Baum')], events: [recent, ...events] });
    assert.deepEqual(met(today), ['w:de:Baum:en:r']);
  });

  it("does not let the course's card pull in an old lookup or one that is switched off", async () => {
    const events = [unitMet, given('c', 'c:home.house:de:p', -1)];
    const old = word('Haus', { ...house, lastLookupAt: NOW - 40 * DAY_MS });
    assert.deepEqual(met(await planned({ items: [old], events, source: 'course' })), []);
    assert.deepEqual(met(await planned({ items: [word('Haus', house)], events, source: 'course', lookupsIn: false })), []);
  });
});

const offset = (days: number): number => days * DAY_MS;

interface Repair {
  events: ReviewEvent[];
  now: number;
  isClockConfirmed?: boolean;
}
const repaired = ({ events, now, isClockConfirmed = true }: Repair): string[] =>
  repairFutureEvents({ events, today: learningDay(now), isClockConfirmed }).map((event) => (event.kind === 'void' ? event.ref : event.id));

describe('8, the clock', () => {
  it('takes the server time when the device is more than ten minutes off', () => {
    assert.equal(trueNow({ deviceNow: NOW, serverOffsetMs: null }), NOW);
    assert.equal(trueNow({ deviceNow: NOW, serverOffsetMs: 9 * 60_000 }), NOW);
    assert.equal(trueNow({ deviceNow: NOW, serverOffsetMs: -offset(45) }), NOW - offset(45));
    assert.equal(serverOffsetOf({ dateHeader: new Date(NOW + offset(1)).toUTCString(), deviceNow: NOW }), offset(1));
    assert.equal(serverOffsetOf({ dateHeader: null, deviceNow: NOW }), null);
    assert.equal(serverOffsetOf({ dateHeader: 'soon', deviceNow: NOW }), null);
  });

  const real = [given('r1', 'w:de:Haus:en:r', -9), given('r2', 'w:de:Haus:en:r', -3)];
  it('voids what a clock 20 days ahead wrote, once the server confirms the time', () => {
    const events = [...real, given('x', 'w:de:Haus:en:r', 20)];
    assert.deepEqual(repaired({ events, now: trueNow({ deviceNow: NOW + offset(20), serverOffsetMs: -offset(20) }) }), ['x']);
    assert.deepEqual(repaired({ events, now: NOW + offset(20), isClockConfirmed: false }), []);
  });

  it('writes nothing for a clock set 45 days back, confirmed or not', () => {
    const back = NOW - offset(45);
    assert.deepEqual(repaired({ events: real, now: back, isClockConfirmed: false }), []);
    assert.deepEqual(repaired({ events: real, now: trueNow({ deviceNow: back, serverOffsetMs: offset(45) }) }), []);
  });

  it('leaves an answer of tomorrow, another time zone may have written it', () => {
    assert.deepEqual(repaired({ events: [...real, given('t', 'w:de:Haus:en:r', 1)], now: NOW }), []);
  });

  it('judges no date while the clock is behind the build', async () => {
    const passed = [given('a', 's:de:de.u1', -5), given('b', 's:de:de.u1', -3)];
    const today = await planned({ events: passed, source: 'course', now: NOW - offset(45), buildTime: NOW - offset(1) });
    assert.equal(today.card.parts.new.unitId, 'de.u2');
  });

  it('voids what another device wrote 365 days ahead, with its own device id', () => {
    const far: ReviewEvent = { ...given('far', 'w:de:Haus:en:r', 365), deviceId: 'tablet' };
    const [first] = repairFutureEvents({ events: [...real, far], today: TODAY, isClockConfirmed: true });
    assert.deepEqual([first?.kind === 'void' && first.ref, first?.deviceId], ['far', 'tablet']);
  });

  it('does not count an answer from the future as the newest while unconfirmed', async () => {
    const events = [given('old', 'w:de:Haus:en:r', -30), given('x', 'w:de:Z:en:r', 20)];
    assert.equal((await planned({ items: [word('Haus')], events })).full.mode, 'return');
    const onlyAhead = await planned({ events: [given('x', 'w:de:Haus:en:r', 20)] });
    assert.notEqual(onlyAhead.card.state, 'first');
    assert.notEqual(onlyAhead.full.mode, 'first');
  });

  it('does not let an answer from the future open or block a unit', async () => {
    const skill = 's:de:de.u1';
    const passed = [given('a', skill, -5), given('b', skill, -3)];
    const failed = answer({ id: 'x', itemKey: skill, day: TODAY + 20, rating: 'again' });
    assert.equal((await planned({ events: [...passed, failed], source: 'course' })).card.parts.new.unitId, 'de.u2');
    const onlyOnce = await planned({ events: [given('f1', skill, -5), given('f2', skill, 22)], source: 'course' });
    assert.notEqual(onlyOnce.card.parts.new.unitId, 'de.u2');
    assert.equal((await planned({ events: [given('f3', skill, 22)], source: 'course' })).card.parts.new.unitId, 'de.u1');
  });
});

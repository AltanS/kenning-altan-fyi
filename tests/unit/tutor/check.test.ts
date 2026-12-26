/** One case per row of the tables in design/O3/ENGINE.md sections 3.3 and 3.5. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Lang } from '#app/lib/lang';
import { checkItem } from '#app/lib/tutor/check/check-item';
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { expand } from '#app/lib/tutor/check/expand';
import { toKnownForms } from '#app/lib/tutor/check/normalise';
import type { CheckResult, ExerciseItem, RecallKey, Slip, Wrong } from '#app/lib/tutor/types';

const base = { id: 'x', gloss: {} };
const gap = (accepted: string[], wrong: Wrong[] = []): ExerciseItem => ({ ...base, type: 'gap', sentence: '___', accepted, wrong });
const translate = (accepted: string[], wrong: Wrong[] = []): ExerciseItem => ({ ...base, type: 'translate', accepted, wrong });

const KNOWN = {
  tr: ['oldu', 'öldü', 'okul', 'okulda'],
  de: ['schon', 'schön', 'fahrt', 'fährt', 'neu', 'neue'],
  es: ['año', 'ano', 'hablo', 'habló', 'está', 'esta'],
  en: ['do', 'does', 'work', 'color', 'colour'],
} satisfies Record<Lang, string[]>;

function summary(result: CheckResult): string {
  if (result.kind === 'nudge') return `nudge ${result.reason}`;
  if (result.verdict.kind === 'correct') return `correct ${result.verdict.slip}`;
  if (result.verdict.kind === 'miss') return `miss ${result.verdict.errorTag}`;
  return 'not-checked';
}

const correct = (slip: Slip | null = null): string => `correct ${slip}`;

type Row = [item: ExerciseItem, typed: string, expected: string];

function table(lang: Lang, rows: Row[]): void {
  const knownForms = toKnownForms(KNOWN[lang], lang);
  for (const [item, typed, expected] of rows) {
    it(`${item.accepted[0]} <- ${typed}: ${expected}`, () => {
      assert.equal(summary(checkItem(item, typed, { lang, knownForms, nudged: true })), expected);
    });
  }
}

describe('Turkish', () => {
  const okula = gap(['okula'], [{ answer: 'okulda', tag: 'tr.case.loc-for-dat' }, { answer: 'okule', tag: 'tr.harmony.two' }]);
  const istanbul = gap(["İstanbul'a"]);
  const isik = gap(['ışık']);
  table('tr', [
    [okula, 'OKULA', correct()],
    [okula, 'okulda', 'miss tr.case.loc-for-dat'],
    [okula, 'okule', 'miss tr.harmony.two'],
    [istanbul, "Istanbul'a", correct('mark')],
    [istanbul, 'İstanbula', correct('mark')],
    [isik, 'isik', correct('letter')],
    // ş proves a Turkish keyboard, so the missing ı is a mistake (ruling of review round 2).
    [isik, 'işik', 'miss null'],
    [isik, 'IŞIK', correct()],
    // A left-off mark is no miss only because the bare form is a word too (ruling of review round 2).
    [gap(['öldü']), 'oldu', correct('letter')],
    [translate(['Arkadaşım geliyor.']), 'arkadasim geliyr', 'not-checked'],
  ]);
});

describe('German', () => {
  const sentence = translate(['Ich stehe um [sieben|7] (Uhr) auf.'], [{ answer: 'Ich aufstehe um sieben Uhr.', tag: 'de.sep.not-split' }]);
  table('de', [
    [gap(['schön']), 'schoen', correct()],
    [gap(['schön']), 'schon', correct('letter')],
    [gap(['Straße']), 'strasse', correct()],
    [gap(['Straße']), 'STRASSE', correct()],
    [gap(['fährt']), 'faehrt', correct()],
    [gap(['fährt'], [{ answer: 'fahrt', tag: 'de.verb.stem-vowel' }]), 'fahrt', 'miss de.verb.stem-vowel'],
    [sentence, 'ich stehe um 7 auf', correct()],
    [sentence, 'Ich aufstehe um sieben Uhr.', 'miss de.sep.not-split'],
    [sentence, 'Ich stehe um siben Uhr auf', correct('typo')],
    [translate(['Ich habe einen Hund.']), 'Ich habe einem Hund', 'not-checked'],
    [gap(['Häuser']), 'Hauser', correct('letter')],
    [gap(['neue']), 'neu', 'miss null'],
    [gap(['Dauer']), 'Daur', 'miss null'],
  ]);
});

describe('Spanish', () => {
  const clitic = translate(['(Lo) quiero comprar(lo)']);
  table('es', [
    [gap(['está']), 'esta', correct('mark')],
    [gap(['habló'], [{ answer: 'hablo', tag: 'es.past.accent' }]), 'hablo', 'miss es.past.accent'],
    [gap(['año']), 'ano', correct('letter')],
    [clitic, 'lo quiero comprar', correct()],
    [clitic, 'quiero comprarlo', correct()],
    [clitic, 'quiero lo comprar', 'not-checked'],
    [translate(['quiero lo comprar'].map(() => 'Lo quiero.'), [{ answer: 'Quiero lo', tag: 'es.clitic.position' }]), 'quiero lo', 'miss es.clitic.position'],
    [translate(['¿Dónde está?']), 'donde esta', correct('mark')],
  ]);
});

describe('English', () => {
  const work = gap(["doesn't work"], [{ answer: "don't work", tag: 'en.do.agree' }]);
  table('en', [
    [work, 'does not work', correct()],
    [work, 'doesnt work', correct('mark')],
    [work, "don't work", 'miss en.do.agree'],
    [gap(['[colour|color]']), 'color', correct()],
  ]);
});

describe('nudges and limits', () => {
  const context = { lang: 'de' as const, knownForms: new Set<string>(), nudged: false };

  it('asks for a second look once, then counts the same answer', () => {
    const item = gap(['Schlüssel']);
    assert.equal(summary(checkItem(item, 'Schlüsel', context)), 'nudge near');
    assert.equal(summary(checkItem(item, 'Schlüsel', { ...context, nudged: true })), 'miss null');
    assert.equal(summary(checkItem(item, '  ', context)), 'nudge empty');
  });

  it('forgives nothing in a strict item', () => {
    const strict: ExerciseItem = { ...gap(['schön']), strict: true };
    assert.equal(summary(checkItem(strict, 'schon', { ...context, nudged: true })), 'miss null');
  });

  it('treats an open gap as not checked', () => {
    const open: ExerciseItem = { ...base, type: 'gap', sentence: '___', accepted: ['Haus'], wrong: [], open: true };
    assert.equal(summary(checkItem(open, 'Zelt', context)), 'not-checked');
  });

  it('refuses a pattern with too many variants', () => {
    assert.throws(() => expand('(a)(b)(c)(d)(e)(f)(g)', 'en'));
    assert.deepEqual(expand('(Ich) [bin|war] da.', 'de'), ['Bin da.', 'War da.', 'Ich bin da.', 'Ich war da.']);
  });
});

function plainKey(lemma: string): RecallKey {
  return { lemma, gender: null, article: null, also: [], near: [] };
}

describe('recall of one word', () => {
  const key: RecallKey = { lemma: 'Schlüssel', gender: 'm', article: 'der', also: [], near: ['Code'] };
  const agua: RecallKey = { lemma: 'agua', gender: 'f', article: 'el', also: [], near: [] };
  const rows: [Lang, RecallKey, string, boolean, string][] = [
    ['de', key, 'der Schluessel', false, correct()],
    ['de', key, 'Schlüssel', false, 'nudge article'],
    ['de', key, 'Schlüssel', true, 'miss de.gender.article'],
    ['de', key, 'die Schlüssel', false, 'miss de.gender.article'],
    ['de', key, 'ein Schlüssel', false, 'nudge article'],
    ['de', key, 'Code', false, 'nudge synonym'],
    ['de', key, 'Code', true, 'miss null'],
    ['es', agua, 'la agua', false, 'miss es.gender.article'],
    ['es', agua, 'un agua', false, correct()],
    ['en', plainKey('key'), 'the key', false, correct()],
    ['en', plainKey('key'), 'a key', false, correct()],
    ['tr', plainKey('ışık'), 'bir ışık', false, correct()],
  ];
  for (const [lang, recallKey, typed, nudged, expected] of rows) {
    it(`${recallKey.lemma} <- ${typed}: ${expected}`, () => {
      assert.equal(summary(checkRecall(recallKey, typed, { lang, nudged, knownForms: new Set() })), expected);
    });
  }
});

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Both, Lang } from '#app/lib/lang';
import { checkItem, readAnswer } from '#app/lib/tutor/check/check-item';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import { chooseOptions } from '#app/lib/tutor/exercise/choose-options';
import { wordHint } from '#app/lib/tutor/exercise/hint';
import { buildFeedback } from '#app/lib/tutor/feedback/build-feedback';
import type { ChooseItem, ErrorTag, ExerciseItem, FormItem, GapItem, Unit } from '#app/lib/tutor/types';

const both = (en: string): Both => ({ en, de: `de: ${en}` });
const gap = (accepted: string[], cue?: string): GapItem => ({ id: 'x', gloss: {}, type: 'gap', sentence: '___', cue, accepted, wrong: [] });
const form = (lemma: string, accepted: string[]): FormItem => ({ id: 'x', gloss: {}, type: 'form', lemma, slot: 's', accepted, wrong: [] });

const unit: Unit = {
  schema: 1,
  id: 'u',
  lang: 'de',
  order: 1,
  level: 'A1',
  title: both('t'),
  goal: both('g'),
  requires: [],
  rule: { short: both('short rule'), body: both('b'), examples: [], contrast: {} },
  tags: [],
  vocab: [],
  items: [],
  checks: [],
};

describe('miss message', () => {
  const tags = new Map<string, ErrorTag>([['de.sep.not-split', { id: 'de.sep.not-split', unit: 'u', say: both('The first part comes last.') }]]);

  function message({ item, typed, lang }: { item: ExerciseItem; typed: string; lang: Lang }) {
    const result = checkItem(item, typed, { lang, knownForms: new Set(), nudged: true });
    assert.equal(result.kind, 'verdict');
    const feedback = buildFeedback({ result, typed, lang, explainIn: 'en', tags, unit, why: null });
    return { ...feedback, marked: feedback.diff.filter((token) => token.isChanged).map((token) => token.text) };
  }

  const rows: [Lang, string, string, string[]][] = [
    ['tr', 'Şimdi otobüste biniyoruz', 'Şimdi otobüse biniyoruz', ['otobüse']],
    ['de', 'Ich stehe auf um 7 Uhr', 'Ich stehe um 7 Uhr auf.', ['auf.']],
    ['en', "Anna doesn't works here", "Anna doesn't work here.", ['work']],
    ['es', 'A Ana le gusta los libros', 'A Ana le gustan los libros.', ['gustan']],
  ];
  for (const [lang, typed, right, marked] of rows) {
    it(`marks ${marked.join(' ')} in the right answer`, () => {
      const item: ExerciseItem = { id: 'x', gloss: {}, type: 'translate', accepted: [right], wrong: [{ answer: typed, tag: 'none' }] };
      const feedback = message({ item, typed, lang });
      assert.deepEqual([feedback.frame, feedback.given, feedback.right, feedback.marked], ['different', typed, right, marked]);
    });
  }

  it('says why with the tag text, else with the short rule', () => {
    const item: ExerciseItem = { id: 'x', gloss: {}, type: 'gap', sentence: '___', accepted: ['auf'], wrong: [{ answer: 'aufstehe', tag: 'de.sep.not-split' }] };
    assert.equal(message({ item, typed: 'aufstehe', lang: 'de' }).say, 'The first part comes last.');
    assert.equal(message({ item, typed: 'an', lang: 'de' }).say, 'short rule');
  });

  it('never calls an unchecked sentence a mistake', () => {
    const item: ExerciseItem = { id: 'x', gloss: {}, type: 'translate', accepted: ['Ich bin da.'], wrong: [] };
    const feedback = message({ item, typed: 'Ich bin hier', lang: 'de' });
    assert.deepEqual([feedback.frame, feedback.say], ['not-checked', null]);
  });
});

describe('answer mode', () => {
  it('prints the stem when every accepted answer starts with the cue', () => {
    assert.deepEqual(resolveAnswerMode(gap(['okula'], 'okul'), 'tr'), { mode: 'ending', stem: 'okul' });
    assert.deepEqual(resolveAnswerMode(gap(['Okula'], 'okul'), 'tr'), { mode: 'ending', stem: 'Okul' });
    assert.deepEqual(resolveAnswerMode(form('gelmek', ['geliyorum']), 'tr'), { mode: 'ending', stem: 'gel' });
  });

  it('asks for the whole form when the stem changes or there is none', () => {
    assert.deepEqual(resolveAnswerMode(gap(['durağa'], 'durak'), 'tr'), { mode: 'whole' });
    assert.deepEqual(resolveAnswerMode(gap(['okula', 'mektebe'], 'okul'), 'tr'), { mode: 'whole' });
    assert.deepEqual(resolveAnswerMode(gap(['okula']), 'tr'), { mode: 'whole' });
    assert.deepEqual(resolveAnswerMode(gap(['okul'], 'okul'), 'tr'), { mode: 'whole' });
  });

  it('does not cut a noun that looks like a verb', () => {
    assert.deepEqual(resolveAnswerMode(form('ekmek', ['ekmeği']), 'tr'), { mode: 'whole' });
    assert.deepEqual(resolveAnswerMode(form('ekmek', ['ekmekler']), 'tr'), { mode: 'ending', stem: 'ekmek' });
  });
});

describe('a printed stem', () => {
  const context = { lang: 'tr' as const, knownForms: new Set<string>(), nudged: true };
  const item: GapItem = { ...gap(['okula'], 'okul'), wrong: [{ answer: 'okulda', tag: 'loc' }, { answer: 'okule', tag: 'harmony' }] };
  const read = (typed: string, of: GapItem = item) => {
    const { written, result } = readAnswer({ item: of, typed, context });
    assert.equal(result.kind, 'verdict');
    const { verdict } = result;
    return [verdict.kind === 'miss' ? `miss ${verdict.errorTag}` : verdict.kind, written];
  };

  it('takes the ending or the whole word, typed or joined by the caller', () => {
    for (const typed of ['a', 'okula', ' Okula ', 'okulokula', '-a']) assert.equal(read(typed)[0], 'correct', typed);
  });

  it('names the same mistake for the wrong ending and the wrong whole word', () => {
    assert.deepEqual(read('da'), ['miss loc', 'okulda']);
    assert.deepEqual(read('okulda'), ['miss loc', 'okulda']);
    assert.deepEqual(read('e'), ['miss harmony', 'okule']);
    assert.deepEqual(read('okule'), ['miss harmony', 'okule']);
    assert.deepEqual(read('okulu'), ['miss null', 'okulu']);
  });

  it('takes the whole word when the stem changes', () => {
    const durak: GapItem = { ...gap(['durağa'], 'durak'), wrong: [{ answer: 'durakta', tag: 'loc' }] };
    assert.deepEqual(read('durağa', durak), ['correct', 'durağa']);
    assert.deepEqual(read('duraga', durak), ['correct', 'duraga']);
    assert.deepEqual(read('durakta', durak), ['miss loc', 'durakta']);
  });

  it('reads any article before the whole word as the whole word', () => {
    const rows: [Lang, GapItem, string[]][] = [
      ['de', gap(['Tür'], 'T'), ['Tür', 'die Tür', 'Die Tür', 'der Tür', 'eine  Tür', 'die tür']],
      ['es', gap(['casas'], 'casa'), ['las casas', 'unas casas', 'la casas']],
      ['en', gap(['cities'], 'cit'), ['the cities', 'a cities']],
      ['tr', gap(['okula'], 'okul'), ['bir okula']],
    ];
    for (const [lang, of, answers] of rows) {
      for (const typed of answers) {
        const { written, result } = readAnswer({ item: of, typed, context: { ...context, lang } });
        assert.equal(result.kind === 'verdict' && result.verdict.kind, 'correct', typed);
        assert.equal(written.includes(' '), false, typed);
      }
    }
  });

  it('keeps the article where the exercise asks for it', () => {
    const teachers: GapItem = { ...gap(['teachers'], 'teacher'), wrong: [{ answer: '[a teacher|a teachers]', tag: 'a-many' }] };
    const { result } = readAnswer({ item: teachers, typed: 'a teachers', context: { ...context, lang: 'en' } });
    assert.deepEqual(result.kind === 'verdict' && result.verdict, { kind: 'miss', errorTag: 'a-many' });
  });

  it('shows the word alone when it is another one than the key', () => {
    const { written } = readAnswer({ item: gap(['Tür'], 'T'), typed: 'die Tasse', context: { ...context, lang: 'de' } });
    assert.equal(written, 'Tasse');
  });

  it('reads a proper name without its apostrophe', () => {
    const city: GapItem = { ...gap(["İstanbul'a"], 'İstanbul'), wrong: [{ answer: "İstanbul'da", tag: 'loc' }] };
    for (const typed of ['a', "'a", '’a', "İstanbul'a", 'Istanbula']) assert.equal(read(typed, city)[0], 'correct', typed);
    assert.deepEqual(read('da', city), ['miss loc', 'İstanbulda']);
  });
});

describe('choose', () => {
  it('shows the key and every wrong answer, in the same order for the same seed', () => {
    const item: ChooseItem = { id: 'c', gloss: {}, type: 'choose', sentence: '___', accepted: ['dem'], wrong: [{ answer: 'den', tag: 't' }, { answer: 'der', tag: 't' }] };
    const options = chooseOptions({ item, lang: 'de', seed: 'phone:1:0' });
    assert.deepEqual(options.toSorted(), ['dem', 'den', 'der']);
    assert.deepEqual(chooseOptions({ item, lang: 'de', seed: 'phone:1:0' }), options);
  });
});

describe('hint', () => {
  it('gives the first letter and the length', () => {
    assert.deepEqual(wordHint('ışık'), { firstLetter: 'ı', length: 4 });
  });
});

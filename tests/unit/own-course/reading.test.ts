/** The reading of every text that no solving reads: what is read, what comes back, and how it gets into the part. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PartDraft } from '#app/lib/own-course/draft';
import { findingsOf, linesOf, readItemOf, withTexts } from '#app/lib/own-course/reading';
import { createRun, type MakerState } from '#app/lib/own-course/run';
import type { KnownWord } from '#app/lib/own-course/forms/known-words';
import { fakePorts, HAPPY, item, newState, PART, type Script } from './fixtures';

/** A part with one text on every shelf, and the same wrong form in three of them. */
const RICH: PartDraft = {
  ...PART,
  rule: {
    short: 'After {yüz} the ending is {-abil}.',
    body: 'You say {yüzabilirim}.',
    table: { head: ['who', 'form'], rows: [['I', 'yüz|abil|irim'], ['not a form', '-abil']] },
    examples: [...PART.rule.examples, { target: 'Yüz|abil|irim.', meaning: 'I can swim.' }],
    mixUp: { one: { target: 'Yüz|er|im.', meaning: 'I swim.', says: 'Often.' }, other: { target: 'Yüz|üyor|um.', meaning: 'I am swimming.', says: 'Now, not {yüzabilirim}.' } },
  },
  words: [{ word: 'havuz', meaning: 'pool' }],
  dialogue: { title: 'At the pool', setting: 'Two friends.', lines: [{ who: 'Ada', text: 'Yüz|abil|ir misin?', meaning: 'Can you swim?' }, { who: 'Can', text: 'Evet.', meaning: 'Yes.' }] },
};

const linesOfRich = () => linesOf({ card: RICH, items: [{ ...readItemOf('1.01', item('Ankara')), answers: ['[oturuyor|yaşıyor]'], before: 'Yüzabilirim!' }], lang: 'tr' });

describe('the lines to read', () => {
  it('are every text in the course language, with each answer in its sentence, and each text once', () => {
    assert.deepEqual(linesOfRich().map(({ n, shelf, text }) => `${n} ${shelf} ${text}`), [
      '1 rule yüz',
      '2 rule yüzabilirim',
      '3 rule Evdeyim.',
      '4 rule Okuldasın.',
      '5 rule Yüzerim.',
      '6 rule Yüzüyorum.',
      '7 table not a form',
      '8 words havuz',
      '9 exercises Ali Ankara oturuyor.',
      '10 exercises Ali Ankara yaşıyor.',
      '11 dialogue Yüzabilir misin?',
      '12 dialogue Evet.',
    ]);
  });

  it('know every place that says them, as it was written there', () => {
    const line = linesOfRich().find(({ n }) => n === 2);

    assert.deepEqual([line?.items, line?.cards.map(({ text }) => text)], [['1.01'], ['yüzabilirim', 'Yüz|abil|irim.', 'yüz|abil|irim']]);
  });

  it('leave out the wrong answers, which are wrong on purpose', () => {
    assert.ok(!linesOfRich().some(({ text }) => text.includes('oturuyorum')));
  });
});

describe('what was found', () => {
  it('goes to the exercise and to each text of the card, and says who found it', () => {
    const forms = new Map([['yüzabilirim', [{ word: 'yüzabilirim', right: 'yüzebilirim' }]]]);
    const { items, texts } = findingsOf({ lines: linesOfRich(), forms, marked: [{ n: 2, why: 'The vowel is wrong.', right: 'yüzebilirim' }] });

    assert.deepEqual([...items.keys()], ['1.01']);
    assert.deepEqual(texts.map(({ n, text }) => [n, text]), [[1, 'yüzabilirim'], [2, 'Yüz|abil|irim.'], [3, 'yüz|abil|irim']]);
    assert.match(texts[0]?.found ?? '', /a program calls "yüzabilirim" .* probably wrong and expects "yüzebilirim"\. a reader marks .*The vowel is wrong/u);
  });

  it('is nothing when a reader gives a line back as it was, or a line that is not there', () => {
    const { items, texts } = findingsOf({ lines: linesOfRich(), forms: new Map(), marked: [{ n: 12, why: 'right', right: 'evet' }, { n: 99, why: 'x', right: 'y' }] });

    assert.deepEqual([items.size, texts], [0, []]);
  });
});

describe('a text that was ruled on', () => {
  it('is put right in every place that says it, and nothing else changes', () => {
    const now = withTexts(RICH, new Map([['yüzabilirim', 'yüzebilirim'], ['yüz|abil|irim', 'yüz|ebil|irim'], ['Yüz|abil|irim.', 'Yüz|ebil|irim.']]));

    assert.equal(now.rule.body, 'You say {yüzebilirim}.');
    assert.equal(now.rule.mixUp?.other.says, 'Now, not {yüzebilirim}.');
    assert.deepEqual(now.rule.table?.rows, [['I', 'yüz|ebil|irim'], ['not a form', '-abil']]);
    assert.equal(now.rule.examples.at(-1)?.target, 'Yüz|ebil|irim.');
    assert.deepEqual([now.items, now.dialogue, now.rule.short], [RICH.items, RICH.dialogue, RICH.rule.short]);
  });
});

/** An ending on a wrong vowel, in an example that no exercise shows. */
const SPOILT: PartDraft = { ...PART, rule: { ...PART.rule, examples: [...PART.rule.examples, { target: 'Araba|de|yız.', meaning: 'We are in the car.' }] } };
const MARKED = { wrong: [{ n: 3, why: 'After a the ending is -da.', right: 'Arabadayız.' }] };
const RULED = { rulings: [], texts: [{ n: 1, because: 'The vowel before it is a.', right: 'Araba|da|yız.' }] };

async function made(script: Script, { state = newState(), words = null }: { state?: MakerState; words?: KnownWord[] | null } = {}) {
  const { ports, port, asked } = fakePorts({ ...HAPPY, ...script }, { words: async () => words });
  const run = createRun(state, ports);
  const course = await run.make();
  const toldTo = (step: string): string => port.asked.find(({ request }) => request.purpose === step)?.request.messages[0]?.content ?? '';
  return { course, asked, toldTo, state };
}

describe('a run with a wrong form on the card', () => {
  it('has it ruled on by the writer, also when every exercise was solved', async () => {
    const { course, asked, toldTo } = await made({ 'part:1.1': SPOILT, 'read:1.1': MARKED, 'rule:1.1.1': RULED });

    assert.deepEqual(asked, ['plan', 'part:1.1', 'solve:1.1.1', 'wrong:1.1', 'read:1.1', 'rule:1.1.1']);
    assert.match(toldTo('read:1.1'), /3\. Arabadeyız\./u);
    assert.match(toldTo('rule:1.1.1'), /Araba\|de\|yız.*After a the ending is -da/su);
    assert.equal(course.parts[0]?.rule.examples[2]?.target, 'Araba|da|yız.');
    assert.deepEqual([course.checked.solvedBlind, course.checked.unfinished], [10, []]);
  });

  it('takes what code suspects there too, when the reader saw nothing', async () => {
    const { course, toldTo } = await made({ 'part:1.1': SPOILT, 'rule:1.1.1': RULED });

    assert.match(toldTo('rule:1.1.1'), /a program calls \\"Arabadeyız\\" .* probably wrong and expects \\"Arabadayız/u);
    assert.equal(course.parts[0]?.rule.examples[2]?.target, 'Araba|da|yız.');
  });

  it('keeps the text when the writer says that it is right', async () => {
    const { course } = await made({ 'part:1.1': SPOILT, 'rule:1.1.1': { rulings: [], texts: [{ n: 1, because: 'A loan word.', right: null }] } });

    assert.equal(course.parts[0]?.rule.examples[2]?.target, 'Araba|de|yız.');
    assert.deepEqual(course.checked.unfinished, []);
  });

  it('says that the part was not looked at to the end when nobody ruled on it', async () => {
    const { course } = await made({ 'part:1.1': SPOILT, 'read:1.1': MARKED, 'rule:1.1.1': { rulings: [], texts: [] } });

    assert.deepEqual([course.parts[0]?.rule.examples.length, course.checked.unfinished], [3, ['p1']]);
  });
});

describe('a wrong form in an exercise', () => {
  const [first] = PART.items;
  const before = { who: 'Ada', text: 'Arabade kim var?', meaning: 'Who is in the car?' };
  const part = { ...PART, items: PART.items.map((entry, at) => (at === 0 ? { ...entry, before } : entry)) };

  it('goes to the ruling with the exercise, which is solved again after it', async () => {
    const { course, asked } = await made({
      'part:1.1': part,
      'read:1.1': { wrong: [{ n: 3, why: 'After a the ending is -da.', right: 'Arabada kim var?' }] },
      'rule:1.1.1': { rulings: [{ id: '1.01', ruling: 'replace', because: 'The vowel.', item: { ...first, before: { ...before, text: 'Arabada kim var?' } } }] },
      'solve:1.1.2': { solved: [{ id: '1.01', answers: ['oturuyor'], remark: null }] },
    });

    assert.equal(asked.at(-1), 'solve:1.1.2');
    assert.equal(course.parts[0]?.items[0]?.before?.text, 'Arabada kim var?');
    assert.deepEqual([course.checked.changed, course.checked.dropped], [1, 0]);
  });

  it('never leaves the part only because code suspects it: the part says that something is open', async () => {
    const wrong = { rulings: [{ id: '1.01', ruling: 'replace', because: 'Clearer.', item: { ...first, before } }] };
    const words: KnownWord[] = [{ kind: 'noun', lemma: 'araba', also: [], article: null, gender: null, forms: ['araba|lar|'] }];
    const { course } = await made(
      { 'part:1.1': part, 'rule:1.1.1': wrong, 'solve:1.1.2': { solved: [{ id: '1.01', answers: ['oturuyor'], remark: null }] }, 'rule:1.1.2': wrong, 'solve:1.1.3': { solved: [{ id: '1.01', answers: ['oturuyor'], remark: null }] } },
      { words },
    );

    assert.deepEqual([course.parts[0]?.items.length, course.checked.dropped, course.checked.unfinished], [10, 0, ['p1']]);
  });
});

describe('what code found', () => {
  it('stays as it was when the word list comes to the device later', async () => {
    const words: KnownWord[] = [{ kind: 'noun', lemma: 'masa', also: [], article: null, gender: null, forms: ['masa|lar|'] }];
    const { state, course } = await made({ 'part:1.1': { ...PART, words: [{ word: 'masade', meaning: 'on the table' }] } });

    const { ports, asked } = fakePorts({}, { words: async () => words });
    const again = await createRun(state, ports).make();

    assert.deepEqual([asked, again], [[], course]);
  });

  it('is found with the word list, and costs no question to a reader', async () => {
    const words: KnownWord[] = [{ kind: 'noun', lemma: 'okul', also: [], article: null, gender: null, forms: ['okul|lar|'] }];
    const spoilt = { ...PART, words: [{ word: 'Okulde', meaning: 'at school' }], items: PART.items };
    const { course } = await made({ 'part:1.1': spoilt, 'rule:1.1.1': { rulings: [], texts: [{ n: 1, because: 'The vowel.', right: 'Okulda' }] } }, { words });

    assert.deepEqual(course.parts[0]?.words, [{ word: 'Okulda', meaning: 'at school' }]);
  });
});

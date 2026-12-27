import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { Hashes } from '../../../scripts/ai-gates/hash';
import type { Key } from '../../../scripts/ai-gates/blind';
import { isFallbackTurn, outputsOf } from '../../../scripts/ai-gates/outputs';
import type { RunLine, RunTurn } from '../../../scripts/ai-gates/lines';
import { scoreFileSchema, type ScoreFile } from '../../../scripts/ai-gates/judge';
import { joinKeys, resultOf, score, table, type ReaderFile } from '../../../scripts/ai-gates/score';
import { resultsSchema } from '#app/lib/ai/tutor/results-schema';

const E4B = 'gemma-4-E4B-it-web@3904d826';
const [PROMPT, ITEMS] = ['a'.repeat(64), 'b'.repeat(64)];
const hashes: Hashes = { prompt: () => PROMPT, items: () => ITEMS };

function line(n: number, over: Partial<RunLine> = {}): RunLine {
  return {
    tier: 'c',
    modelId: E4B,
    feature: 'explain-sentence',
    target: 'de',
    source: 'en',
    itemId: `s${n}`,
    promptHash: PROMPT,
    itemsHash: ITEMS,
    shown: 'a = b',
    failure: null,
    raw: [],
    tokens: 1,
    ms: n,
    startedAt: '',
    ...over,
  };
}

const lines = Array.from({ length: 60 }, (_, index) => line(index + 1));
const who = { modelId: E4B, tier: 'c' } as const;
const key: Key = {
  seed: 1,
  items: Object.fromEntries(lines.map((one, index) => [index + 1, { id: outputsOf(one)[0].id, A: who }])),
};

function reader(over: Partial<ReaderFile> = {}, wrong = 0): ReaderFile {
  const answers = lines.map((_, index) => ({
    n: index + 1,
    letter: 'A' as const,
    verdict: index < wrong ? ('wrong' as const) : ('fine' as const),
    note: '',
  }));
  return {
    reader: 'Ada',
    readAt: '2026-12-26',
    feature: 'explain-sentence',
    lang: 'de',
    source: 'en',
    answers,
    ...over,
  };
}

type Verdict = ScoreFile['rows'][number]['verdict'];

/** Every row is fine but the ones named, by their number. */
function judged(judge: string, over: Record<number, Verdict> = {}, rows = lines.length): ScoreFile {
  return scoreFileSchema.parse({
    file: 'parts-de',
    judge,
    rows: Array.from({ length: rows }, (_, index) => ({ n: index + 1, verdict: over[index + 1] ?? 'fine', note: '' })),
  });
}

const some = (judge: string, rows: { n: number; line?: number; verdict: Verdict }[]): ScoreFile => ({
  file: 'f',
  judge,
  rows: rows.map((row) => ({ ...row, note: '' })),
});

type Given = Partial<Parameters<typeof score>[0]>;
const scored = (input: Given) => score({ lines, hashes, key, ...input });
const rowFor = (input: Given) => scored(input).rows[0];

describe('score', () => {
  it('takes a named reader of every output', () => {
    const row = rowFor({ readers: [reader({}, 1)] });
    assert.deepEqual(
      [row.readBy, row.readAt, row.samples, row.wrong, row.isJudged],
      ['Ada', '2026-12-26', 60, 1, true],
    );
  });

  it('has no reader and no count without one, for another language, or with a gap', () => {
    const partial = reader();
    partial.answers.pop();
    for (const readers of [[], [reader({ lang: 'en' })], [partial]]) {
      const row = rowFor({ readers });
      assert.deepEqual([row.readBy, row.readAt, row.isJudged, row.wrong], ['', '', false, 0]);
    }
  });

  it('gives no reader to another feature, target or source', () => {
    for (const other of [{ feature: 'translate' }, { lang: 'es' }, { source: 'tr' }, { source: null }] as const) {
      const row = rowFor({ readers: [reader(other, 2)] });
      assert.deepEqual([row.readBy, row.readAt, row.isJudged, row.wrong], ['', '', false, 0], JSON.stringify(other));
    }
  });

  it('counts what two judges agree on, odd as misfit, and sets no reader', () => {
    const judges = [judged('a', { 1: 'wrong', 2: 'odd' }), judged('b', { 1: 'wrong', 2: 'odd' })];
    const row = rowFor({ judges });
    assert.deepEqual([row.wrong, row.misfit, row.differ, row.isJudged], [1, 1, 0, true]);
    assert.deepEqual([row.readBy, row.readAt, row.judges], ['', '', ['a', 'b']]);
  });

  it('takes the worse verdict where judges differ, and counts the difference', () => {
    const row = rowFor({ judges: [judged('a', { 1: 'odd' }), judged('b', { 1: 'wrong' })] });
    assert.deepEqual([row.wrong, row.misfit, row.differ], [1, 0, 1]);
    assert.match(table([row]), /60 +60 +- +\d+ +1 +0 +1 +within$/);
    assert.match(
      table([rowFor({ judges: [judged('a', { 1: 'wrong', 2: 'wrong' }), judged('b')] })]),
      / 2 +0 +2 +over$/,
    );
  });

  it('lets a settled row decide alone, also towards fine', () => {
    const judges = [judged('a', { 1: 'wrong', 2: 'wrong' }), judged('b', { 2: 'wrong' })];
    const settled = [
      some('c', [
        { n: 1, verdict: 'fine' },
        { n: 2, verdict: 'odd' },
      ]),
    ];
    const row = rowFor({ judges, settled });
    assert.deepEqual([row.wrong, row.misfit, row.differ], [0, 1, 0]);
    assert.throws(() => scored({ judges, settled: [...settled, some('d', [{ n: 1, verdict: 'wrong' }])] }), /settled/);
  });

  it('calls a run not judged with one judge or one missing row', () => {
    const wrong = { 1: 'wrong' } as const;
    for (const judges of [[judged('a', wrong)], [judged('a', wrong), judged('b', wrong, 59)]]) {
      const row = rowFor({ judges });
      assert.deepEqual([row.isJudged, row.wrong, row.misfit], [false, 0, 0]);
      assert.match(table([row]), /60 +60 +- +\d+ +- +- +- +-$/);
    }
  });

  it('takes several files of a judge, but no row twice from one name', () => {
    const rest = judged('b');
    const halves = [
      { ...rest, rows: rest.rows.slice(0, 30) },
      { ...rest, rows: rest.rows.slice(30) },
    ];
    assert.equal(rowFor({ judges: [judged('a'), ...halves] }).isJudged, true);
    assert.throws(() => scored({ judges: [judged('a'), judged('a')] }), /a judged row 1 twice/);
  });

  it('keeps the worse count of the judges and of a reader', () => {
    const twoWrong = [judged('a', { 1: 'wrong', 2: 'wrong' }), judged('b', { 1: 'wrong', 2: 'wrong' })];
    const kept = rowFor({ judges: twoWrong, readers: [reader()] });
    assert.deepEqual([kept.wrong, kept.readBy], [2, 'Ada']);
    assert.equal(rowFor({ judges: [judged('a'), judged('b')], readers: [reader({}, 2)] }).wrong, 2);
  });

  it('counts a refused answer as not shown, with its reason', () => {
    const refused = lines.map((one, index) => (index < 2 ? { ...one, shown: null, failure: 'markup' } : one));
    const row = rowFor({ lines: refused });
    assert.deepEqual([row.samples, row.asked, row.refused.get('markup')], [58, 60, 2]);
    assert.match(table([row]), /markup 2/);
  });

  it('leaves out lines of an older prompt', () => {
    const result = scored({ lines: [...lines, line(61, { promptHash: 'old' })] });
    assert.deepEqual([result.stale, result.rows[0].asked], [1, 60]);
  });

  it('makes two sentences of a phrase two outputs', () => {
    const row = rowFor({ lines: [line(1, { feature: 'more-examples', source: null, shown: 'Eins.' })] });
    assert.deepEqual([row.asked, row.samples], [2, 1]);
  });
});

const turn = (over: Partial<RunTurn>): RunTurn => ({
  says: 'Hallo.',
  line: 'Guten Tag. Was möchten Sie?',
  aside: null,
  ended: false,
  by: ['Guten Tag. Was möchten Sie?'],
  ms: 5,
  ...over,
});

describe('a talk', () => {
  const talk = line(1, {
    feature: 'talk',
    source: null,
    shown: null,
    turns: [
      turn({}),
      turn({ line: null, aside: 'off-scene', by: [] }),
      turn({ line: 'Gern.', by: ['Das macht 5 Euro.', 'Das macht 6 Euro.'] }),
    ],
  });
  const talkKey: Key = { seed: 1, items: { 1: { id: outputsOf(talk)[0].id, A: who } } };

  it('counts one sample per partner line and the written ones as not shown', () => {
    const row = rowFor({ lines: [talk], key: talkKey });
    assert.deepEqual([row.samples, row.asked, row.refused.get('written-line')], [2, 2, 1]);
  });

  it('takes a verdict per partner line from judges and from a reader', () => {
    const rows = [
      { n: 1, line: 0, verdict: 'odd' as const },
      { n: 1, line: 2, verdict: 'wrong' as const },
    ];
    const byJudges = rowFor({ lines: [talk], key: talkKey, judges: [some('a', rows), some('b', rows)] });
    assert.deepEqual([byJudges.wrong, byJudges.misfit], [1, 1]);
    const short = [some('a', rows), some('b', rows.slice(0, 1))];
    assert.equal(rowFor({ lines: [talk], key: talkKey, judges: short }).isJudged, false);
    const silent = [some('a', [{ n: 1, line: 1, verdict: 'fine' }])];
    assert.throws(() => scored({ lines: [talk], key: talkKey, judges: silent }), /no output on line 1/);
    const answers = [
      { n: 1, letter: 'A' as const, line: 0, verdict: 'fine' as const, note: '' },
      { n: 1, letter: 'A' as const, line: 2, verdict: 'odd' as const, note: '' },
    ];
    const read = rowFor({ lines: [talk], key: talkKey, readers: [reader({ answers, feature: 'talk', source: null })] });
    assert.deepEqual([read.readBy, read.misfit, read.wrong, read.samples], ['Ada', 1, 0, 2]);
  });

  it('knows a written line from a line of the model', () => {
    assert.equal(isFallbackTurn(turn({})), false);
    assert.equal(isFallbackTurn(turn({ by: [] })), false);
    assert.equal(isFallbackTurn(turn({ line: 'Guten Tag. Tschüss.', by: ['Guten Tag. Und?'] })), false);
    assert.equal(isFallbackTurn(turn({ line: 'Gern.', by: ['Nein, falsch.'] })), true);
  });
});

describe('two keys', () => {
  const part = (from: number, to: number): Key => ({
    seed: from,
    items: Object.fromEntries(Object.entries(key.items).slice(from, to)),
  });

  it('are joined', () => {
    const joined = joinKeys([part(0, 30), part(30, 60)]);
    assert.deepEqual(joined.items, key.items);
    assert.equal(rowFor({ key: joined, readers: [reader()] }).readBy, 'Ada');
  });

  it('may not give one number twice', () => {
    assert.throws(() => joinKeys([part(0, 30), part(29, 60)]), /item 30/);
  });
});

describe('the result of a run', () => {
  it('is what the app may say about the model, in the shape of the file', () => {
    const judges = [judged('a', { 1: 'wrong' }), judged('b', { 2: 'odd' })];
    const result = resultOf(rowFor({ judges, readers: [reader()] }), hashes);
    assert.deepEqual(result, {
      family: 'gemma-4-e4b',
      modelId: E4B,
      via: 'device',
      move: 'sentence-parts',
      lang: 'de',
      source: 'en',
      samples: 60,
      wrong: 1,
      misfit: 1,
      askHash: PROMPT,
      itemsHash: ITEMS,
      judges: ['a', 'b'],
      readBy: 'Ada',
      readAt: '2026-12-26',
    });
    assert.deepEqual(resultsSchema.parse([result]), [result]);
  });

  it('stays out while nobody has judged every output, and when there is none to judge', () => {
    assert.equal(resultOf(rowFor({}), hashes), null);
    assert.equal(resultOf(rowFor({ judges: [judged('a')] }), hashes), null);
    const refused = lines.map((_, index) => line(index + 1, { shown: null, failure: 'markup' }));
    assert.equal(resultOf(rowFor({ lines: refused, judges: [judged('a', {}, 0), judged('b', {}, 0)] }), hashes), null);
  });
});

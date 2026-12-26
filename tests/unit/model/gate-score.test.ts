import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { Hashes } from '../../../scripts/ai-gates/hash';
import type { Key } from '../../../scripts/ai-gates/blind';
import { isFallbackTurn, outputsOf } from '../../../scripts/ai-gates/outputs';
import type { RunLine, RunTurn } from '../../../scripts/ai-gates/lines';
import { scoreFileSchema, type ScoreFile } from '../../../scripts/ai-gates/judge';
import {
  canOpen,
  cannotPassOf,
  joinKeys,
  meetsRules,
  score,
  table,
  type Counts,
  type ReaderFile,
} from '../../../scripts/ai-gates/score';
import { createGate, gateFileSchema } from '../../../app/lib/ai/gates';

const good: Counts = { samples: 60, asked: 60, notShown: 0, wrong: 0, misfit: 0, fresh: 60 };
const meets = (over: Partial<Counts>) => meetsRules({ ...good, ...over });
const hundred = { samples: 100, asked: 100, fresh: 100 };

describe('the rules of a pass', () => {
  it('allows 1 wrong in 60 and 3 in 100', () => {
    assert.equal(meets({ wrong: 1 }), true);
    assert.equal(meets({ wrong: 2 }), false);
    assert.equal(meets({ ...hundred, wrong: 3 }), true);
    assert.equal(meets({ ...hundred, wrong: 4 }), false);
  });

  it('needs 60 samples', () => {
    assert.equal(meets({ samples: 59, asked: 59, fresh: 59 }), false);
  });

  it('allows exactly 10% misfit and 10% not shown', () => {
    assert.equal(meets({ misfit: 6 }), true);
    assert.equal(meets({ misfit: 7 }), false);
    const run = { samples: 72, asked: 80, fresh: 80 };
    assert.equal(meets({ ...run, notShown: 8 }), true);
    assert.equal(meets({ ...run, samples: 71, notShown: 9 }), false);
  });

  it('needs two thirds of the items never tuned or seen', () => {
    assert.equal(meets({ fresh: 40 }), true);
    assert.equal(meets({ fresh: 39 }), false);
  });
});

const hashes: Hashes = { prompt: () => 'p', items: () => 'i' };

function line(n: number, over: Partial<RunLine> = {}): RunLine {
  return {
    tier: 'c',
    modelId: 'm@1',
    feature: 'explain-sentence',
    target: 'de',
    source: 'en',
    itemId: `s${n}`,
    promptHash: 'p',
    itemsHash: 'i',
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
const who = { modelId: 'm@1', tier: 'c' } as const;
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

const scored = (input: Partial<Parameters<typeof score>[0]>) =>
  score({ lines, hashes, isFresh: () => true, key, ...input });

const entryFor = (input: Partial<Parameters<typeof score>[0]>) => scored(input).rows[0].entry;

describe('score', () => {
  it('passes for a named reader of every output', () => {
    const entry = entryFor({ readers: [reader({}, 1)] });
    assert.deepEqual(
      [entry.readBy, entry.readAt, entry.samples, entry.clean, entry.wrong, entry.pass],
      ['Ada', '2026-12-26', 60, 59, 1, true],
    );
    assert.equal(entryFor({ readers: [reader({}, 2)] }).pass, false);
  });

  it('has no reader and no pass without one, for another language, or with a gap', () => {
    const partial = reader();
    partial.answers.pop();
    for (const readers of [[], [reader({ lang: 'en' })], [partial]]) {
      const entry = entryFor({ readers });
      assert.deepEqual([entry.readBy, entry.readAt, entry.pass, entry.wrong], ['', '', false, 0]);
    }
  });

  it('gives no reader to another feature, target or source', () => {
    for (const other of [{ feature: 'translate' }, { lang: 'es' }, { source: 'tr' }, { source: null }] as const) {
      const entry = entryFor({ readers: [reader(other, 2)] });
      assert.deepEqual(
        [entry.readBy, entry.readAt, entry.pass, entry.wrong],
        ['', '', false, 0],
        JSON.stringify(other),
      );
    }
  });

  it('counts what two judges agree on, odd as misfit, and sets no pass or reader', () => {
    const judges = [judged('a', { 1: 'wrong', 2: 'odd' }), judged('b', { 1: 'wrong', 2: 'odd' })];
    const [row] = scored({ judges }).rows;
    assert.deepEqual([row.entry.wrong, row.entry.misfit, row.entry.clean, row.differ], [1, 1, 58, 0]);
    assert.deepEqual([row.isJudged, row.entry.pass, row.entry.readBy, row.entry.readAt], [true, false, '', '']);
    const clean = scored({ judges: [judged('a'), judged('b')] }).rows[0].entry;
    assert.deepEqual([clean.clean, clean.pass, clean.readBy], [60, false, '']);
  });

  it('takes the worse verdict where judges differ, and counts the difference', () => {
    const [row] = scored({ judges: [judged('a', { 1: 'odd' }), judged('b', { 1: 'wrong' })] }).rows;
    assert.deepEqual([row.entry.wrong, row.entry.misfit, row.differ], [1, 0, 1]);
    assert.match(table([row]), /60 +60 +- +\d+ +1 +0 +1 +no +-/);
  });

  it('lets a settled row decide alone, also towards fine', () => {
    const judges = [judged('a', { 1: 'wrong', 2: 'wrong' }), judged('b', { 2: 'wrong' })];
    const settled = [
      some('c', [
        { n: 1, verdict: 'fine' },
        { n: 2, verdict: 'odd' },
      ]),
    ];
    const [row] = scored({ judges, settled }).rows;
    assert.deepEqual([row.entry.wrong, row.entry.misfit, row.entry.clean, row.differ], [0, 1, 59, 0]);
    assert.throws(() => scored({ judges, settled: [...settled, some('d', [{ n: 1, verdict: 'wrong' }])] }), /settled/);
  });

  it('calls an entry not judged with one judge or one missing row', () => {
    const wrong = { 1: 'wrong' } as const;
    for (const judges of [[judged('a', wrong)], [judged('a', wrong), judged('b', wrong, 59)]]) {
      const [row] = scored({ judges }).rows;
      assert.deepEqual([row.isJudged, row.entry.clean, row.entry.wrong, row.entry.misfit], [false, 0, 0, 0]);
      assert.match(table([row]), /60 +60 +- +\d+ +- +- +- +no/);
    }
  });

  it('takes several files of a judge, but no row twice from one name', () => {
    const rest = judged('b');
    const halves = [
      { ...rest, rows: rest.rows.slice(0, 30) },
      { ...rest, rows: rest.rows.slice(30) },
    ];
    assert.equal(scored({ judges: [judged('a'), ...halves] }).rows[0].isJudged, true);
    assert.throws(() => scored({ judges: [judged('a'), judged('a')] }), /a judged row 1 twice/);
  });

  it('lets a reader close what the judges passed, and not open what they failed', () => {
    const twoWrong = [judged('a', { 1: 'wrong', 2: 'wrong' }), judged('b', { 1: 'wrong', 2: 'wrong' })];
    const kept = entryFor({ judges: twoWrong, readers: [reader()] });
    assert.deepEqual([kept.pass, kept.readBy], [false, 'Ada']);
    assert.equal(kept.cannotPass, 'the judges found 2 wrong and 0 misfit of 60');
    const fine = [judged('a'), judged('b')];
    const passed = entryFor({ judges: fine, readers: [reader()] });
    assert.deepEqual([passed.pass, passed.cannotPass], [true, undefined]);
    const closed = entryFor({ judges: fine, readers: [reader({}, 2)] });
    assert.deepEqual([closed.pass, closed.wrong], [false, 2]);
  });

  it('calls nothing clean that nobody has judged', () => {
    const [row] = scored({}).rows;
    assert.deepEqual([row.isJudged, row.entry.samples, row.entry.clean], [false, 60, 0]);
    assert.match(table([row]), /60 +60 +- +\d+ +- +- +- +no +-/);
  });

  it('counts a refused answer as not shown, with its reason', () => {
    const refused = lines.map((one, index) => (index < 2 ? { ...one, shown: null, failure: 'markup' } : one));
    const [row] = scored({ lines: refused }).rows;
    assert.deepEqual([row.entry.samples, row.asked, row.refused.get('markup')], [58, 60, 2]);
    assert.match(table([row]), /markup 2/);
  });

  it('leaves out lines of an older prompt', () => {
    const result = scored({ lines: [...lines, line(61, { promptHash: 'old' })] });
    assert.deepEqual([result.stale, result.rows[0].asked], [1, 60]);
  });

  it('makes two sentences of a phrase two outputs', () => {
    const [row] = scored({ lines: [line(1, { feature: 'more-examples', source: null, shown: 'Eins.' })] }).rows;
    assert.deepEqual([row.asked, row.entry.samples], [2, 1]);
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
    const [row] = scored({ lines: [talk], key: talkKey }).rows;
    assert.deepEqual([row.entry.samples, row.asked, row.refused.get('written-line')], [2, 2, 1]);
  });

  it('takes a verdict per partner line from judges and from a reader', () => {
    const rows = [
      { n: 1, line: 0, verdict: 'odd' as const },
      { n: 1, line: 2, verdict: 'wrong' as const },
    ];
    const byJudges = entryFor({ lines: [talk], key: talkKey, judges: [some('a', rows), some('b', rows)] });
    assert.deepEqual([byJudges.wrong, byJudges.misfit], [1, 1]);
    const short = [some('a', rows), some('b', rows.slice(0, 1))];
    assert.equal(scored({ lines: [talk], key: talkKey, judges: short }).rows[0].isJudged, false);
    const silent = [some('a', [{ n: 1, line: 1, verdict: 'fine' }])];
    assert.throws(() => scored({ lines: [talk], key: talkKey, judges: silent }), /no output on line 1/);
    const answers = [
      { n: 1, letter: 'A' as const, line: 0, verdict: 'fine' as const, note: '' },
      { n: 1, letter: 'A' as const, line: 2, verdict: 'odd' as const, note: '' },
    ];
    const read = entryFor({
      lines: [talk],
      key: talkKey,
      readers: [reader({ answers, feature: 'talk', source: null })],
    });
    assert.deepEqual([read.readBy, read.misfit, read.clean], ['Ada', 1, 1]);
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
    assert.equal(entryFor({ key: joined, readers: [reader()] }).pass, true);
  });

  it('may not give one number twice', () => {
    assert.throws(() => joinKeys([part(0, 30), part(29, 60)]), /item 30/);
  });
});

describe('what can still open', () => {
  const open = (input: Partial<Parameters<typeof score>[0]>) => canOpen(scored(input).rows[0]);
  const both = (over: Record<number, Verdict>) => ({ judges: [judged('a', over), judged('b', over)] });

  it('is a run that nobody has judged, or that the judges found good enough', () => {
    assert.equal(open({}), true);
    assert.equal(open(both({ 1: 'wrong' })), true);
  });

  it('is not a run with too many faults or one that cannot pass', () => {
    assert.equal(open(both({ 1: 'wrong', 2: 'wrong' })), false);
    assert.equal(open(both({ 1: 'odd', 2: 'odd', 3: 'odd', 4: 'odd', 5: 'odd', 6: 'odd', 7: 'odd' })), false);
    assert.equal(open({ isFresh: () => false }), false);
  });
});

describe('a run that cannot pass', () => {
  const written = (input: Partial<Parameters<typeof score>[0]>) =>
    gateFileSchema.parse({ generatedAt: '', entries: [entryFor({ readers: [reader()], ...input })] });

  it('says nothing for 60 fresh outputs', () => {
    const [entry] = written({}).entries;
    assert.deepEqual([entry.cannotPass, entry.pass], [undefined, true]);
    assert.equal('cannotPass' in entry, false);
  });

  it('names refusals over the limit and too few outputs', () => {
    assert.equal(cannotPassOf({ ...good, samples: 70, asked: 80, fresh: 80, notShown: 8 }), undefined);
    assert.equal(cannotPassOf({ ...good, samples: 72, notShown: 10 }), '10 of 60 refused, the limit is 10%');
    assert.equal(cannotPassOf({ ...good, samples: 58 }), '58 outputs to read, 60 are needed');
  });

  it('names too few fresh items, keeps the reason in the file, and no reader can open it', () => {
    const file = written({ isFresh: () => false });
    const [entry] = file.entries;
    assert.equal(entry.cannotPass, '0 of 60 on items that no prompt was tuned on, two thirds are needed');
    assert.deepEqual([entry.readBy, entry.pass], ['Ada', false]);
    const context = { modelId: 'm@1', feature: 'explain-sentence', target: 'de', source: 'en' } as const;
    assert.equal(createGate(file, 'preview').decide(context), 'closed');
  });

  it('joins all reasons, in the table too', () => {
    const refused = lines.map((_, index) => line(index + 1, index < 7 ? { shown: null, failure: 'markup' } : {}));
    const [row] = scored({ lines: refused, isFresh: () => false }).rows;
    const expected = [
      '7 of 60 refused, the limit is 10%',
      '53 outputs to read, 60 are needed',
      '0 of 60 on items that no prompt was tuned on, two thirds are needed',
    ].join('; ');
    assert.equal(row.entry.cannotPass, expected);
    assert.ok(table([row]).endsWith(expected));
  });
});

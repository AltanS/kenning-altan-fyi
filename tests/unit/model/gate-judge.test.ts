import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { Blind } from '../../../scripts/ai-gates/blind';
import { disputedRows, judgeFiles, rowName, scoreFileSchema, type ScoreFile } from '../../../scripts/ai-gates/judge';

type Item = Blind['items'][number];

const single = (n: number, over: Partial<Item> = {}): Item => ({
  n,
  feature: 'explain-sentence',
  target: 'de',
  source: 'en',
  given: 'German: Satz\nEnglish: Sentence',
  A: `Teil ${n} = part`,
  ...over,
});

const talk = single(2, {
  feature: 'talk',
  source: null,
  given: { role: 'Verkäuferin', facts: [], opening: 'Guten Tag!' },
  A: [
    { learner: 'Hallo.', partner: 'Bitte?' },
    { learner: 'Wie sagt man das?', partner: null },
    { learner: 'Ein Brot.', partner: 'Gern.' },
  ],
});

const blindOf = (items: Item[]): Blind => ({
  instructions: { what: '', features: {}, scale: '', record: '' },
  items,
});

const allRows = (items: Item[]) => judgeFiles(blindOf(items)).flatMap((file) => file.rows);

const many = (from: number, count: number, over: Partial<Item> = {}) =>
  Array.from({ length: count }, (_, index) => single(from + index, over));

describe('the files for judges', () => {
  it('leave out a refused output', () => {
    const files = judgeFiles(blindOf([single(1, { A: null }), single(2)]));
    assert.deepEqual(
      files.flatMap((file) => file.tasks.map((task) => task.n)),
      [2],
    );
    assert.deepEqual(judgeFiles(blindOf([single(1, { A: null })])), []);
  });

  it('give a talk one row per partner line and none for a silent turn', () => {
    assert.deepEqual(allRows([talk]), [
      { n: 2, line: 0 },
      { n: 2, line: 2 },
    ]);
  });

  it('put languages together while they fit in 250 rows', () => {
    const items = [...many(1, 100), ...many(101, 100, { target: 'en' }), ...many(201, 100, { target: 'es' })];
    const files = judgeFiles(blindOf(items));
    assert.deepEqual(
      files.map((file) => [file.name, file.rows.length]),
      [
        ['parts-de-en', 200],
        ['parts-es', 100],
      ],
    );
  });

  it('take exactly 250 rows in a file and no more', () => {
    assert.equal(judgeFiles(blindOf(many(1, 250)))[0].rows.length, 250);
    assert.throws(() => judgeFiles(blindOf(many(1, 251))), /251 rows/);
  });

  it('refuse an export of two runs', () => {
    assert.throws(() => judgeFiles(blindOf([single(1, { B: 'x = y' })])), /one run/);
  });

  it('keep only the wanted rows', () => {
    const files = judgeFiles(blindOf([single(1), talk]), (row) => rowName(row) === '2.2');
    assert.deepEqual(
      files.map((file) => [file.name, file.rows, file.tasks.map((task) => task.n)]),
      [['talk-de', [{ n: 2, line: 2 }], [2]]],
    );
  });
});

describe('an empty score file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'gate-judge-'));
  after(() => rmSync(folder, { recursive: true, force: true }));

  it('has no verdict in any row and does not parse', () => {
    const blind = join(folder, 'blind.json');
    const out = join(folder, 'out');
    writeFileSync(blind, JSON.stringify(blindOf([single(1), talk])));
    execFileSync(process.execPath, ['--import', 'tsx', 'scripts/ai-gates/judge.ts', '--blind', blind, '--out', out]);
    const names = readdirSync(out).filter((name) => name.startsWith('score-'));
    assert.equal(names.length, 2);
    for (const name of names) {
      const file = JSON.parse(readFileSync(join(out, name), 'utf8'));
      assert.deepEqual([...new Set(file.rows.map((row: { verdict: unknown }) => row.verdict))], [null]);
      assert.equal(scoreFileSchema.safeParse({ ...file, judge: 'a' }).success, false);
    }
  });
});

const judged = (judge: string, rows: ScoreFile['rows']): ScoreFile => ({ file: 'f', judge, rows });
const row = (n: number, verdict: 'fine' | 'odd' | 'wrong', line?: number) => ({ n, line, verdict, note: '' });

describe('the rows for a third judge', () => {
  it('are those that one judge calls wrong and another does not', () => {
    const one = judged('a', [row(1, 'fine'), row(2, 'odd', 0), row(2, 'fine', 2), row(3, 'wrong'), row(4, 'wrong')]);
    const other = judged('b', [row(1, 'odd'), row(2, 'wrong', 0), row(2, 'fine', 2), row(3, 'fine'), row(4, 'wrong')]);
    assert.deepEqual([...disputedRows([one, other])], ['2.0', '3']);
  });
});

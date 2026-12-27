/**
 * Counts what judges and readers said about a run, and writes the test results that the app shows as information. The
 * results of other models and other ways of testing stay in the file.
 *
 *   score.ts --runs run-c.jsonl ... --key key.json ... --judges score-*.json ... [--settled third/score-*.json ...]
 *            [--reader verdicts-*.json ...] [--without talk ...] [--out app/lib/ai/tutor/results.json]
 *
 * --key takes the key of every blind export that was answered. Their numbers must differ (blind.ts --first).
 * --judges takes the score files of judge.ts, --settled those of the judge who decided where the others differ.
 * --reader takes the files that the reading page of read.ts saves. One counts only for the entry of its own feature,
 * target and source. A reader or a judge who says odd counts as misfit.
 * Only a person sets readBy. A run that nobody has judged to the end gives no result.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { isWithinLimits, rowOf, type TestResult } from '#app/lib/ai/tutor/ask-table';
import { LANGS, type Lang } from '#app/lib/lang';
import { one, parseFlags } from './args';
import { keySchema, type Key } from './blind';
import { REPO_HASHES, computedOnce, isCurrent, type Hashes } from './hash';
import { FEATURES, MOVE_OF, type TestedFeature } from './items';
import { VERDICTS, rowName, scoreFileSchema, type ScoreFile } from './judge';
import { readRunLines, type RunLine } from './lines';
import { outputsOf, runKey, type Output } from './outputs';
import { keepResults, RESULTS_FILE } from './results-file';

export const readerSchema = z.strictObject({
  reader: z.string().min(1),
  readAt: z.iso.date(),
  feature: z.enum(FEATURES),
  /** The target language. */
  lang: z.enum(LANGS),
  /** The source or explanation language, null where the feature has none. */
  source: z.enum(LANGS).nullable(),
  answers: z.array(
    z.strictObject({
      n: z.number().int(),
      letter: z.enum(['A', 'B']),
      line: z.number().int().optional(),
      verdict: z.enum(VERDICTS),
      note: z.string(),
    }),
  ),
});
export type ReaderFile = z.infer<typeof readerSchema>;

/** One judge alone can miss a fault, or see one that is not there. */
const MIN_JUDGES = 2;

interface Faults {
  wrong: number;
  misfit: number;
}

const unitKey = (id: string, run: Output['run']) => `${id}|${runKey(run)}`;

/** The items of several blind exports as one key. */
export function joinKeys(keys: readonly Key[]): Pick<Key, 'items'> {
  const items: Key['items'] = {};
  for (const [n, item] of keys.flatMap((key) => Object.entries(key.items))) {
    if (items[n] !== undefined) throw new Error(`Two keys have an item ${n}. Export again with blind.ts --first.`);
    items[n] = item;
  }
  return { items };
}

/** Which output of which run an answer on n and letter is about. */
function placeOf(key: Pick<Key, 'items'>, n: number, letter: 'A' | 'B'): string {
  const item = key.items[n];
  const run = item?.[letter];
  if (item === undefined || run === undefined) throw new Error(`No key has an item ${n} ${letter}.`);
  return unitKey(item.id, run);
}

type Verdict = ReaderFile['answers'][number]['verdict'];

/** Per output of a run: the verdict on each of its lines. Two readers of one line: the worse one counts. */
function readVerdicts(key: Pick<Key, 'items'>, readers: readonly ReaderFile[]) {
  const found = new Map<string, Map<number, Verdict>>();
  for (const { answers } of readers) {
    for (const { n, letter, line = 0, verdict } of answers) {
      const place = placeOf(key, n, letter);
      const lines = found.get(place) ?? new Map<number, Verdict>();
      found.set(place, lines);
      const before = lines.get(line);
      if (before === undefined || VERDICTS.indexOf(verdict) > VERDICTS.indexOf(before)) lines.set(line, verdict);
    }
  }
  return found;
}

type Judgement = ScoreFile['rows'][number]['verdict'];
/** Output of a run, then line, then judge. */
type Judgements = Map<string, Map<number, Map<string, Judgement>>>;

function judgements(key: Pick<Key, 'items'>, files: readonly ScoreFile[]): Judgements {
  const found: Judgements = new Map();
  for (const { judge, rows } of files) {
    for (const { n, line, verdict } of rows) {
      // A score file has no letter: judge.ts takes the export of one run, which has only A.
      const place = placeOf(key, n, 'A');
      const lines = found.get(place) ?? new Map<number, Map<string, Judgement>>();
      found.set(place, lines);
      const given = lines.get(line ?? 0) ?? new Map<string, Judgement>();
      lines.set(line ?? 0, given);
      if (given.has(judge)) throw new Error(`${judge} judged row ${rowName({ n, line })} twice.`);
      given.set(judge, verdict);
    }
  }
  return found;
}

/** The line numbers that a verdict can be about. */
function sampleLines({ content, samples }: Output): number[] {
  if (!Array.isArray(content)) return samples === 0 ? [] : [0];
  return content.flatMap((turn, line) => (turn.partner === null ? [] : [line]));
}

/** A verdict on a line that has no output means that the key or the score file is of another run. */
function linesOf(found: Judgements, output: Output) {
  const lines = found.get(unitKey(output.id, output.run)) ?? new Map<number, Map<string, Judgement>>();
  const samples = sampleLines(output);
  const stray = [...lines.keys()].find((line) => !samples.includes(line));
  if (stray !== undefined) throw new Error(`${output.id} has no output on line ${stray}, but a judge judged it.`);
  return { samples, lines };
}

interface Ruling {
  verdict: Judgement;
  /** The judges differ and nobody has settled it. */
  isOpen: boolean;
}

/** null: too few judges have seen it. */
function rulingOf(given: ReadonlyMap<string, Judgement>, settled: readonly Judgement[]): Ruling | null {
  if (settled.length > 1) throw new Error('A row is settled more than once.');
  if (given.size < MIN_JUDGES) return null;
  const [decided] = settled;
  if (decided !== undefined) return { verdict: decided, isOpen: false };
  const verdicts = [...given.values()];
  const worst = verdicts.reduce((a, b) => (VERDICTS.indexOf(b) > VERDICTS.indexOf(a) ? b : a));
  return { verdict: worst, isOpen: new Set(verdicts).size > 1 };
}

interface JudgedCounts extends Faults {
  differ: number;
  isComplete: boolean;
}

function countsOfJudges(outputs: readonly Output[], judged: Judgements, settled: Judgements): JudgedCounts {
  const rulings = outputs.flatMap((output) => {
    const own = linesOf(judged, output);
    const third = linesOf(settled, output);
    return own.samples.map((line) =>
      rulingOf(own.lines.get(line) ?? new Map(), [...(third.lines.get(line)?.values() ?? [])]),
    );
  });
  const found = rulings.filter((ruling) => ruling !== null);
  return {
    wrong: found.filter(({ verdict }) => verdict === 'wrong').length,
    misfit: found.filter(({ verdict }) => verdict === 'odd').length,
    differ: found.filter(({ isOpen }) => isOpen).length,
    // Without a sample there is nothing that anybody has judged.
    isComplete: rulings.length > 0 && found.length === rulings.length,
  };
}

export interface Row extends Faults {
  modelId: string;
  tier: 'c' | 'd';
  feature: TestedFeature;
  target: Lang;
  source: Lang | null;
  samples: number;
  /** false: neither a reader nor enough judges have seen every output, so no count of faults means anything. */
  isJudged: boolean;
  judges: string[];
  readBy: string;
  readAt: string;
  /** Outputs on which the judges differ and that nobody has settled. */
  differ: number;
  asked: number;
  refused: Map<string, number>;
  medianMs: number;
}

/** null: there is nothing honest to say about this run yet. */
export function resultOf(row: Row, hashes: Hashes): TestResult | null {
  const { modelId, feature, target, source, samples, wrong, misfit, judges, readBy, readAt, isJudged } = row;
  if (!isJudged) return null;
  return {
    family: rowOf(modelId, 'device').family,
    modelId,
    via: 'device',
    move: MOVE_OF[feature],
    lang: target,
    source,
    samples,
    wrong,
    misfit,
    askHash: hashes.prompt(feature),
    itemsHash: hashes.items(feature, target),
    judges,
    readBy,
    readAt,
  };
}

export interface ScoreInput {
  lines: readonly RunLine[];
  hashes: Hashes;
  key?: Pick<Key, 'items'>;
  readers?: readonly ReaderFile[];
  judges?: readonly ScoreFile[];
  /** Score files of the judge who decides where the others differ. */
  settled?: readonly ScoreFile[];
}

function median(values: readonly number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return Math.round(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
}

const sum = <Value>(values: readonly Value[], count: (value: Value) => number) =>
  values.reduce((total, value) => total + count(value), 0);

function refusedByReason(outputs: readonly Output[]): Map<string, number> {
  const reasons = new Map<string, number>();
  for (const output of outputs) {
    if (output.notShown === 0) continue;
    const reason = output.failure ?? 'written-line';
    reasons.set(reason, (reasons.get(reason) ?? 0) + output.notShown);
  }
  return reasons;
}

function countsOfVerdicts(
  outputs: readonly Output[],
  verdicts: ReadonlyMap<string, ReadonlyMap<number, string>>,
): Faults & { isComplete: boolean } {
  let wrong = 0;
  let misfit = 0;
  let judged = 0;
  for (const output of outputs) {
    const lines = [...(verdicts.get(unitKey(output.id, output.run))?.values() ?? [])];
    judged += Math.min(lines.length, output.samples);
    wrong += lines.filter((verdict) => verdict === 'wrong').length;
    misfit += lines.filter((verdict) => verdict === 'odd').length;
  }
  return { wrong, misfit, isComplete: judged === sum(outputs, (output) => output.samples) };
}

function rowOfOutputs(outputs: readonly Output[], input: ScoreInput): Row {
  const [{ run, feature, target, source }] = outputs;
  const { key = { items: {} }, readers = [], judges = [], settled = [] } = input;
  // Only a person who read this feature in this pair counts, and only one who has judged every output.
  const own = readers.filter(
    (reader) => reader.feature === feature && reader.lang === target && reader.source === source,
  );
  const samples = sum(outputs, (output) => output.samples);
  const read = countsOfVerdicts(outputs, readVerdicts(key, own));
  const isRead = own.length > 0 && samples > 0 && read.isComplete;
  const judged = countsOfJudges(outputs, judgements(key, judges), judgements(key, settled));
  // Half a judging would make the rest look clean.
  const counted = [...(isRead ? [read] : []), ...(judged.isComplete ? [judged] : [])];
  const readDates = own.map((reader) => reader.readAt).toSorted();
  return {
    modelId: run.modelId,
    tier: run.tier,
    feature,
    target,
    source,
    samples,
    // A person may find more than the judges, and does not make good what they found.
    wrong: Math.max(0, ...counted.map(({ wrong }) => wrong)),
    misfit: Math.max(0, ...counted.map(({ misfit }) => misfit)),
    isJudged: counted.length > 0,
    judges: judged.isComplete ? [...new Set([...judges, ...settled].map(({ judge }) => judge))].toSorted() : own.map(({ reader }) => reader),
    readBy: isRead ? own.map((reader) => reader.reader).join(', ') : '',
    readAt: isRead ? (readDates.at(-1) ?? '') : '',
    differ: judged.differ,
    asked: sum(outputs, (output) => output.asked),
    refused: refusedByReason(outputs),
    medianMs: median(outputs.flatMap((output) => output.ms)),
  };
}

export interface Score {
  rows: Row[];
  /** Lines of another prompt or other items. They count for nothing. */
  stale: number;
}

export function score(input: ScoreInput): Score {
  const current = input.lines.filter((line) => isCurrent(line, input.hashes));
  const groups = new Map<string, Output[]>();
  for (const output of current.flatMap(outputsOf)) {
    const { run, feature, target, source } = output;
    const name = [runKey(run), feature, target, source ?? '-'].join('|');
    const group = groups.get(name) ?? [];
    groups.set(name, group);
    group.push(output);
  }
  const rows = [...groups.keys()].toSorted().map((name) => rowOfOutputs(groups.get(name) ?? [], input));
  return { rows, stale: input.lines.length - current.length };
}

export function table(rows: readonly Row[]): string {
  const head = [
    'feature',
    'pair',
    'tier',
    'asked',
    'samples',
    'refused',
    'median ms',
    'wrong',
    'misfit',
    'differ',
    'limits',
  ];
  const body = rows.map(({ isJudged, differ, asked, refused, medianMs, ...row }) => [
    row.feature,
    row.source === null ? row.target : `${row.target}<${row.source}`,
    row.tier,
    String(asked),
    String(row.samples),
    [...refused].map(([reason, count]) => `${reason} ${count}`).join(', ') || '-',
    String(medianMs),
    ...(isJudged ? [String(row.wrong), String(row.misfit), String(differ), isWithinLimits(row) ? 'within' : 'over'] : ['-', '-', '-', '-']),
  ]);
  const all = [head, ...body];
  const widths = head.map((_, column) => Math.max(...all.map((row) => row[column].length)));
  return all
    .map((row) =>
      row
        .map((cell, column) => cell.padEnd(widths[column]))
        .join('  ')
        .trimEnd(),
    )
    .join('\n');
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['runs', 'key', 'reader', 'judges', 'settled', 'without', 'out']);
  const without = z.array(z.enum(FEATURES)).parse(flags.get('without') ?? []);
  const out = one(flags, 'out') ?? RESULTS_FILE;
  const keys = (flags.get('key') ?? []).map((path) => keySchema.parse(readJson(path)));
  const readers = (flags.get('reader') ?? []).map((path) => readerSchema.parse(readJson(path)));
  const scoresOf = (flag: string) => (flags.get(flag) ?? []).map((path) => scoreFileSchema.parse(readJson(path)));
  const judges = scoresOf('judges');
  const settled = scoresOf('settled');
  if (keys.length === 0 && readers.length + judges.length + settled.length > 0) throw new Error('Answers need --key.');
  const lines = (flags.get('runs') ?? []).flatMap(readRunLines).filter((line) => !without.includes(line.feature));
  if (lines.length === 0) throw new Error('No run lines. Give --runs.');
  const hashes = computedOnce(REPO_HASHES);
  const { rows, stale } = score({ lines, hashes, key: joinKeys(keys), readers, judges, settled });
  const results = rows.map((row) => resultOf(row, hashes)).filter((result) => result !== null);
  keepResults(results, out);
  console.log(table(rows));
  console.log(`${results.length} of ${rows.length} rows are judged to the end and stand in ${out}.`);
  if (stale > 0) console.log(`${stale} lines are of an older prompt or older items and were left out.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));

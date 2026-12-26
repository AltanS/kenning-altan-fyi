/**
 * Computes the entries of the gate file (DESIGN.md 11.1). The file is written whole, so give it every run that
 * should have an entry.
 *
 *   score.ts --runs run-c.jsonl ... [--key key.json ... --reader verdicts-*.json ...]
 *            [--judges score-*.json ... --settled third/score-*.json ...] [--without talk ...] [--openable yes]
 *            --out app/lib/ai/gates.json
 *
 * --key takes the key of every blind export that was answered. Their numbers must differ (blind.ts --first).
 * --judges takes the score files of judge.ts, --settled those of the judge who decided where the others differ.
 * --reader takes the files that the reading page of read.ts saves. One counts only for the entry of its own feature,
 * target and source. A reader or a judge who says odd counts as misfit.
 * Judges count wrong and misfit outputs, they never set readBy or pass. What they fail no reader can open.
 * --openable yes leaves out what no reader can open any more. Without an entry a feature is closed everywhere.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { gateFileSchema, type GateRecord, type GateRecords } from '#app/lib/ai/gates';
import { LANGS } from '#app/lib/lang';
import { must, one, parseFlags } from './args';
import { keySchema, type Key } from './blind';
import { REPO_HASHES, computedOnce, isCurrent, type Hashes } from './hash';
import { FEATURES, loadItems } from './items';
import { VERDICTS, rowName, scoreFileSchema, type ScoreFile } from './judge';
import { readRunLines, type RunLine } from './lines';
import { outputsOf, runKey, type Output } from './outputs';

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

const MIN_SAMPLES = 60;
/** From this many samples the share counts, below it one wrong output is the limit. */
const SHARE_FROM = 100;
const WRONG_PERCENT = 3;
const MISFIT_PERCENT = 10;
const NOT_SHOWN_PERCENT = 10;
const FRESH = { parts: 2, of: 3, words: 'two thirds' } as const;
/** One judge alone can miss a fault, or see one that is not there. */
const MIN_JUDGES = 2;

export interface Counts {
  samples: number;
  asked: number;
  notShown: number;
  wrong: number;
  misfit: number;
  /** Asked outputs of items that no prompt was tuned on. */
  fresh: number;
}

/** What the run alone rules out, so that no reading of it can lead to a pass. */
export function cannotPassOf({ samples, asked, notShown, fresh }: Counts): string | undefined {
  const reasons = [
    notShown * 100 > asked * NOT_SHOWN_PERCENT && `${notShown} of ${asked} refused, the limit is ${NOT_SHOWN_PERCENT}%`,
    samples < MIN_SAMPLES && `${samples} outputs to read, ${MIN_SAMPLES} are needed`,
    fresh * FRESH.of < asked * FRESH.parts &&
      `${fresh} of ${asked} on items that no prompt was tuned on, ${FRESH.words} are needed`,
  ].filter((reason) => reason !== false);
  return reasons.length === 0 ? undefined : reasons.join('; ');
}

/** The rules of DESIGN.md 11.1 without the reader, who is asked about in `entryOf`. Whole numbers, no rounding. */
export function meetsRules(counts: Counts): boolean {
  return cannotPassOf(counts) === undefined && hasFewFaults(counts);
}

/** A person's reading may close what the judges passed. It may not open what they failed. */
function failedByJudges(counts: Pick<Counts, 'samples' | 'wrong' | 'misfit'>): string | undefined {
  if (hasFewFaults(counts)) return undefined;
  return `the judges found ${counts.wrong} wrong and ${counts.misfit} misfit of ${counts.samples}`;
}

function hasFewFaults({ samples, wrong, misfit }: Pick<Counts, 'samples' | 'wrong' | 'misfit'>): boolean {
  const allowedWrong = samples < SHARE_FROM ? 1 : Math.floor((samples * WRONG_PERCENT) / 100);
  return wrong <= allowedWrong && misfit * 100 <= samples * MISFIT_PERCENT;
}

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

export interface Row {
  entry: GateRecord;
  /** false: neither a reader nor enough judges have seen every output, so no count of faults means anything. */
  isJudged: boolean;
  /** Outputs on which the judges differ and that nobody has settled. */
  differ: number;
  asked: number;
  refused: Map<string, number>;
  medianMs: number;
}

/** false: the run or its judges have already ruled it out, so a fluent person need not read it. */
export function canOpen({ entry }: Pick<Row, 'entry'>): boolean {
  return entry.cannotPass === undefined;
}

export interface ScoreInput {
  lines: readonly RunLine[];
  hashes: Hashes;
  /** false: the item file is known or the item was used to tune a prompt. */
  isFresh: (output: Output) => boolean;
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

function entryOf(outputs: readonly Output[], input: ScoreInput): Row {
  const [{ run, feature, target, source }] = outputs;
  const { key = { items: {} }, readers = [], judges = [], settled = [], hashes } = input;
  const samples = sum(outputs, (output) => output.samples);
  const asked = sum(outputs, (output) => output.asked);
  // Only a person who read this feature in this pair counts, and only one who has judged every output.
  const own = readers.filter(
    (reader) => reader.feature === feature && reader.lang === target && reader.source === source,
  );
  const read = countsOfVerdicts(outputs, readVerdicts(key, own));
  const isRead = own.length > 0 && samples > 0 && read.isComplete;
  const judged = countsOfJudges(outputs, judgements(key, judges), judgements(key, settled));
  const isJudged = isRead || judged.isComplete;
  // Half a judging would make the rest look clean.
  const { wrong, misfit } =
    isRead ? read
    : judged.isComplete ? judged
    : { wrong: 0, misfit: 0 };
  const counts: Counts = {
    samples,
    asked,
    notShown: sum(outputs, (output) => output.notShown),
    wrong,
    misfit,
    fresh: sum(outputs, (output) => (input.isFresh(output) ? output.asked : 0)),
  };
  const cannotPass =
    [cannotPassOf(counts), judged.isComplete ? failedByJudges({ samples, ...judged }) : undefined]
      .filter((reason) => reason !== undefined)
      .join('; ') || undefined;
  const entry: GateRecord = {
    modelId: run.modelId,
    feature,
    target,
    source,
    tier: run.tier,
    samples,
    clean: isJudged ? samples - wrong - misfit : 0,
    wrong,
    misfit,
    promptHash: hashes.prompt(feature),
    itemsHash: hashes.items(feature, target),
    readBy: isRead ? own.map((reader) => reader.reader).join(', ') : '',
    readAt:
      isRead ?
        (own
          .map((reader) => reader.readAt)
          .toSorted()
          .at(-1) ?? '')
      : '',
    pass: isRead && cannotPass === undefined && meetsRules(counts),
  };
  if (cannotPass !== undefined) entry.cannotPass = cannotPass;
  return {
    entry,
    isJudged,
    differ: judged.differ,
    asked,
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
  const rows = [...groups.keys()].toSorted().map((name) => entryOf(groups.get(name) ?? [], input));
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
    'pass',
    'cannot pass',
  ];
  const body = rows.map(({ entry, isJudged, differ, asked, refused, medianMs }) => [
    entry.feature,
    entry.source === null ? entry.target : `${entry.target}<${entry.source}`,
    entry.tier,
    String(asked),
    String(entry.samples),
    [...refused].map(([reason, count]) => `${reason} ${count}`).join(', ') || '-',
    String(medianMs),
    isJudged ? String(entry.wrong) : '-',
    isJudged ? String(entry.misfit) : '-',
    isJudged ? String(differ) : '-',
    entry.pass ? 'yes' : 'no',
    entry.cannotPass ?? '-',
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

function freshness(output: Output): boolean {
  const file = loadItems(output.feature, output.target);
  if (file.seen) return false;
  if (file.feature !== 'more-examples') return true;
  return file.items.find((item) => item.id === output.itemId)?.tuned !== true;
}

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['runs', 'key', 'reader', 'judges', 'settled', 'without', 'openable', 'out']);
  const without = z.array(z.enum(FEATURES)).parse(flags.get('without') ?? []);
  const onlyOpenable = z.literal('yes').optional().parse(one(flags, 'openable')) === 'yes';
  const out = must(flags, 'out');
  const keys = (flags.get('key') ?? []).map((path) => keySchema.parse(readJson(path)));
  const readers = (flags.get('reader') ?? []).map((path) => readerSchema.parse(readJson(path)));
  const scoresOf = (flag: string) => (flags.get(flag) ?? []).map((path) => scoreFileSchema.parse(readJson(path)));
  const judges = scoresOf('judges');
  const settled = scoresOf('settled');
  if (keys.length === 0 && readers.length + judges.length + settled.length > 0) throw new Error('Answers need --key.');
  const lines = (flags.get('runs') ?? []).flatMap(readRunLines).filter((line) => !without.includes(line.feature));
  if (lines.length === 0) throw new Error('No run lines. Give --runs.');
  const { rows, stale } = score({
    lines,
    hashes: computedOnce(REPO_HASHES),
    isFresh: freshness,
    key: joinKeys(keys),
    readers,
    judges,
    settled,
  });
  const kept = onlyOpenable ? rows.filter(canOpen) : rows;
  const file: GateRecords = { generatedAt: new Date().toISOString(), entries: kept.map((row) => row.entry) };
  writeFileSync(out, `${JSON.stringify(gateFileSchema.parse(file), null, 2)}\n`);
  console.log(table(rows));
  if (onlyOpenable) console.log(`${kept.length} of ${rows.length} rows can still open and have an entry.`);
  if (stale > 0) console.log(`${stale} lines are of an older prompt or older items and were left out.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));

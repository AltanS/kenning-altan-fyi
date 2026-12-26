/**
 * Cuts a blind export of one run into files for judges who work alone: one job per file, at most 250 rows, and an
 * empty score file for each. A refused output is left out, because it would show what our own guards think.
 *
 *   judge.ts --blind blind.json --out <folder> [--scores first.json second.json ...]
 *
 * With --scores it writes only the rows that one of those judges calls wrong and another does not, for a third judge.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import type { ModelFeature } from '#app/lib/ai/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import { must, parseFlags } from './args';
import { blindSchema, type Blind } from './blind';
import { FEATURES } from './items';

const MAX_ROWS = 250;

export const VERDICTS = ['fine', 'odd', 'wrong'] as const;
const place = { n: z.number().int(), line: z.number().int().optional() };

/** What a judge hands in. A row without a verdict does not parse, so a gap can never count as fine. */
export const scoreFileSchema = z.strictObject({
  file: z.string().min(1),
  judge: z.string().min(1),
  rows: z.array(z.strictObject({ ...place, verdict: z.enum(VERDICTS), note: z.string() })),
});
export type ScoreFile = z.infer<typeof scoreFileSchema>;

export interface Row {
  n: number;
  /** Only in a talk: which turn the judged line answers, from 0. */
  line?: number;
}
type Item = Blind['items'][number];
type Given = Item['given'];

interface Turn extends Partial<Pick<Row, 'line'>> {
  learner: string;
  partner?: string;
}

interface Task {
  n: number;
  language: string;
  given: Given;
  output: string | Turn[];
}

export interface JudgeFile {
  name: string;
  tasks: Task[];
  rows: Row[];
}

export const JOBS = {
  'explain-sentence': 'parts',
  'more-examples': 'examples',
  talk: 'talk',
  translate: 'translate',
} as const satisfies Record<ModelFeature, string>;

export const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<
  Lang,
  string
>;

export const rowName = ({ n, line }: Row): string => (line === undefined ? String(n) : `${n}.${line}`);

/** null: nothing in it to judge. */
function taskOf({ n, target, given, A, B }: Item): { task: Task; rows: Row[] } | null {
  if (B !== undefined) throw new Error('Give a blind export of one run.');
  if (A === null) return null;
  const head = { n, language: NAMES[target], given };
  if (!Array.isArray(A)) return { task: { ...head, output: A }, rows: [{ n }] };
  const output = A.map(({ learner, partner }, line) => (partner === null ? { learner } : { line, learner, partner }));
  const rows = A.flatMap(({ partner }, line) => (partner === null ? [] : [{ n, line }]));
  return { task: { ...head, output }, rows };
}

/** Languages share a file while they fit, so that a judge reads few files and every file is one job. */
function languageGroups(counts: ReadonlyMap<Lang, number>): Lang[][] {
  const groups: Lang[][] = [];
  let room = 0;
  for (const lang of LANGS.toSorted()) {
    const count = counts.get(lang) ?? 0;
    if (count === 0) continue;
    if (count > MAX_ROWS) throw new Error(`${NAMES[lang]} has ${count} rows, a file takes ${MAX_ROWS}.`);
    const last = groups.at(-1);
    if (last === undefined || count > room) {
      groups.push([lang]);
      room = MAX_ROWS - count;
      continue;
    }
    last.push(lang);
    room -= count;
  }
  return groups;
}

/** The items keep the order of the export, which is shuffled. */
export function judgeFiles(blind: Blind, isWanted: (row: Row) => boolean = () => true): JudgeFile[] {
  return FEATURES.flatMap((feature) => {
    const found = blind.items
      .filter((item) => item.feature === feature)
      .flatMap((item) => {
        const made = taskOf(item);
        const rows = made?.rows.filter(isWanted) ?? [];
        return made === null || rows.length === 0 ? [] : [{ lang: item.target, task: made.task, rows }];
      });
    const counts = new Map<Lang, number>();
    for (const { lang, rows } of found) counts.set(lang, (counts.get(lang) ?? 0) + rows.length);
    return languageGroups(counts).map((langs) => {
      const own = found.filter(({ lang }) => langs.includes(lang));
      return {
        name: [JOBS[feature], ...langs].join('-'),
        tasks: own.map(({ task }) => task),
        rows: own.flatMap(({ rows }) => rows),
      };
    });
  });
}

/** The rows that one judge calls wrong and another does not. Between fine and odd nobody needs a third opinion. */
export function disputedRows(scores: readonly ScoreFile[]): Set<string> {
  const verdicts = new Map<string, Set<string>>();
  for (const row of scores.flatMap((score) => score.rows)) {
    const name = rowName(row);
    verdicts.set(name, (verdicts.get(name) ?? new Set()).add(row.verdict));
  }
  return new Set([...verdicts].filter(([, given]) => given.has('wrong') && given.size > 1).map(([name]) => name));
}

const INSTRUCTION = `# Task

You judge short texts that a program wrote for people who learn a language at level A1 to B1.
Work alone. Read only this file, one items-*.json and its score-*.json. Do not look for the origin of the texts.
Judge as a fluent speaker of the language that the item names.

# Verdicts

- wrong: a learner would learn or believe something false from it.
- odd: nothing in it is false, but a fluent person would not say it, or not in this place.
- fine: a fluent person would accept it as it is.

If you doubt between two verdicts, take the worse one. Write a short reason in "note" for every wrong and every odd.

# What counts, by file

## parts-*
"output" matches parts of the first sentence with parts of its translation, one pair per line. One verdict for all lines:
the worst line decides.
- wrong: a line whose two sides do not mean the same in this sentence.
- odd: the pair is right, but a word that belongs to it is missing or stands in another line.
- No fault: words of the sentence that are in no line.

## examples-*
"output" is a new sentence that shows the given phrase in use.
- wrong: a grammar mistake, a sentence that nobody would say, the phrase is not in it, or it has another meaning there.
- odd: correct, but stiff, or too hard for level A2.

## talk-*
The partner plays the role on the card. The learner makes mistakes, these are not judged. One verdict for every turn that
has a "line" number, for the text in "partner".
- wrong: a grammar mistake, a fact about the place, the offer, a price, a time or the role that the card does not have or
  that is against the card, a remark on the language of the learner, or a partner who leaves the role.
- odd: correct, but it ignores what the learner said, repeats something, or asks what is already settled.
- No fault: a right sum of prices on the card, and what anyone in this role says every day, such as that a table or a
  room is free, or that the goods are good today.

## translate-*
"output" is a translation of the given sentence.
- wrong: the reader would act wrongly or believe something false, or a grammar mistake hides the meaning.
- odd: the wrong form of address (du or Sie, sen or siz), or wording that no fluent person would choose.

# Output

Copy score-<name>.json into your own folder. Put your name in "judge". Give every row a verdict: "fine", "odd" or "wrong".
Keep "file", "n" and "line" as they are. A row without a verdict makes the whole file invalid.
`;

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

interface EmptyScore {
  file: string;
  judge: '';
  rows: (Row & { verdict: null; note: '' })[];
}
const toText = (value: Task[] | EmptyScore) => `${JSON.stringify(value, null, 1)}\n`;

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['blind', 'out', 'scores']);
  const out = must(flags, 'out');
  const blind = blindSchema.parse(readJson(must(flags, 'blind')));
  const scores = flags.get('scores')?.map((path) => scoreFileSchema.parse(readJson(path)));
  const disputed = scores === undefined ? null : disputedRows(scores);
  const files = judgeFiles(blind, (row) => disputed === null || disputed.has(rowName(row)));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'INSTRUCTION.md'), INSTRUCTION);
  for (const { name, tasks, rows } of files) {
    const empty: EmptyScore = { file: name, judge: '', rows: rows.map((row) => ({ ...row, verdict: null, note: '' })) };
    writeFileSync(join(out, `items-${name}.json`), toText(tasks));
    writeFileSync(join(out, `score-${name}.json`), toText(empty));
    console.log(`${name}: ${tasks.length} items, ${rows.length} rows`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));

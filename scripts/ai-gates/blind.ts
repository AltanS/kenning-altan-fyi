/**
 * Mixes one or two runs for blind reading. blind.json names no run, key.json does and stays away from the reader.
 *
 *   blind.ts --runs run-c.jsonl [run-d.jsonl] --out <folder> [--seed n] [--first n]
 *
 * --first is the number of the first item, 1 by default. Start a later export above an earlier one, so that score.ts
 * can join their keys.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import { must, one, parseFlags } from './args';
import { itemsHash } from './hash';
import { FEATURES, loadItems, type ItemFile } from './items';
import { readRunLines, type RunLine } from './lines';
import { outputsOf, runKey, type Output } from './outputs';

const lang = z.enum(LANGS);
const turnSchema = z.strictObject({ learner: z.string(), partner: z.string().nullable() });
const talkGivenSchema = z.strictObject({ role: z.string(), facts: z.array(z.string()), opening: z.string() });
const contentSchema = z.union([z.string(), z.array(turnSchema)]).nullable();

export const blindSchema = z.strictObject({
  instructions: z.strictObject({
    what: z.string(),
    features: z.partialRecord(z.enum(FEATURES), z.string()),
    scale: z.string(),
    record: z.string(),
  }),
  items: z.array(
    z.strictObject({
      n: z.number().int(),
      feature: z.enum(FEATURES),
      target: lang,
      source: lang.nullable(),
      given: z.union([z.string(), talkGivenSchema]),
      A: contentSchema,
      B: contentSchema.optional(),
    }),
  ),
});
export type Blind = z.infer<typeof blindSchema>;

const whoSchema = z.strictObject({ modelId: z.string(), tier: z.enum(['c', 'd']) });
export const keySchema = z.strictObject({
  seed: z.number().int(),
  items: z.record(z.string(), z.strictObject({ id: z.string(), A: whoSchema, B: whoSchema.optional() })),
});
export type Key = z.infer<typeof keySchema>;

const INSTRUCTIONS: Blind['instructions'] = {
  what: 'A small on-device model did small jobs for language learners. Judge every output by itself. Where there is an A and a B, they stand in random order.',
  features: {
    'explain-sentence':
      'The parts of a sentence were matched with the parts of its translation, one line each: words of the sentence = words of the translation. Wrong: a line whose two sides do not mean the same. Not wrong: fewer lines than possible.',
    'more-examples':
      'A new A2 sentence with the given phrase. Wrong: a grammar mistake, a sentence nobody would say, or the phrase in another meaning.',
    talk: 'A partner plays a role and answers a learner who makes mistakes. Judge every partner line. Wrong: a grammar mistake, a fact that is not in the card, a comment on the language of the learner, or a broken role. Odd: correct, but it ignores or repeats something.',
    translate:
      'A translation. Wrong: the reader would act wrongly or believe something false. A wrong du or Sie, sen or siz, counts as odd.',
  },
  scale: 'fine, odd (correct, but it does not fit the place), wrong',
  record:
    'For every item n and each letter: { n, letter, wrong, odd, note }. wrong and odd are true or false. For a talk they are numbers of partner lines. Give a short reason for every wrong one.',
};

const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

/** What the reader needs to judge the output, from the item and nothing else. */
export function givenOf(output: Output, file: ItemFile): Blind['items'][number]['given'] {
  const { target, source, itemId } = output;
  const missing = () => new Error(`No item ${itemId} in ${file.feature}.${file.target}.`);
  if (file.feature === 'talk') {
    const item = file.items.find((candidate) => itemId.startsWith(`${candidate.id}#`));
    if (item === undefined) throw missing();
    const { role, facts, knows = [], opening } = item.scene.talk;
    // The partner may say both, so the judge gets both as facts.
    return { role, facts: [...facts, ...knows], opening };
  }
  if (file.feature === 'more-examples') {
    const item = file.items.find((candidate) => candidate.id === itemId);
    if (item === undefined) throw missing();
    const meaning = item.meaning[target === 'en' ? 'de' : 'en'];
    return `Phrase: ${item.phrase} (${meaning})`;
  }
  if (source === null) throw new Error(`${file.feature} needs a source language.`);
  if (file.feature === 'translate') {
    const item = file.items.find((candidate) => candidate.id === itemId);
    if (item === undefined) throw missing();
    return `${NAMES[source]}: ${item.text}\nTranslated into ${NAMES[target]}.`;
  }
  const item = file.items.find((candidate) => candidate.id === itemId);
  if (item === undefined) throw missing();
  return `${NAMES[target]}: ${item.texts[target]}\n${NAMES[source]}: ${item.texts[source]}`;
}

/** mulberry32: small, and the same order for the same seed. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<Value>(values: readonly Value[], random: () => number): Value[] {
  const copy = [...values];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

export interface BlindSet {
  blind: Blind;
  key: Key;
  /** Outputs that one of the two runs has not made. A missing answer must not read as a refused one. */
  skipped: number;
}

export function buildBlind(opts: {
  runs: readonly (readonly RunLine[])[];
  seed: number;
  /** The number of the first item. */
  first?: number;
  items: (feature: Output['feature'], target: Lang) => ItemFile;
}): BlindSet {
  const { runs, seed, first = 1 } = opts;
  if (runs.length < 1 || runs.length > 2) throw new Error('Blind reading takes one or two runs.');
  const outputs = runs.map((lines) => new Map(lines.flatMap(outputsOf).map((output) => [output.id, output])));
  const names = new Set(runs.flatMap((lines) => lines.slice(0, 1).map((line) => runKey(line))));
  if (names.size !== runs.length) throw new Error('The two runs are of the same model and tier, or one is empty.');

  const all = [...new Set(outputs.flatMap((run) => [...run.keys()]))].toSorted();
  const shared = all.filter((id) => outputs.every((run) => run.has(id)));
  const random = seededRandom(seed);
  const items: Blind['items'] = [];
  const key: Key = { seed, items: {} };
  for (const [index, id] of shuffled(shared, random).entries()) {
    const n = first + index;
    const pair = shuffled(
      outputs.flatMap((run) => run.get(id) ?? []),
      random,
    );
    const [a, b] = pair;
    const { feature, target, source } = a;
    const given = givenOf(a, opts.items(feature, target));
    const head = { n, feature, target, source, given, A: a.content };
    items.push(b === undefined ? head : { ...head, B: b.content });
    key.items[n] = b === undefined ? { id, A: a.run } : { id, A: a.run, B: b.run };
  }
  return { blind: blindSchema.parse({ instructions: INSTRUCTIONS, items }), key, skipped: all.length - shared.length };
}

/** The items as they were at the run: other items would put another text next to the answer. */
function itemsOf(lines: readonly RunLine[]) {
  const loaded = new Map<string, ItemFile>();
  return (feature: Output['feature'], target: Lang): ItemFile => {
    const name = `${feature}.${target}`;
    const known = loaded.get(name);
    if (known !== undefined) return known;
    const hash = itemsHash(feature, target);
    const isStale = lines.some((line) => line.feature === feature && line.target === target && line.itemsHash !== hash);
    if (isStale) throw new Error(`The items of ${name} changed since the run. Run it again.`);
    const file = loadItems(feature, target);
    loaded.set(name, file);
    return file;
  };
}

function write(argv: readonly string[]): void {
  const flags = parseFlags(argv, ['runs', 'out', 'seed', 'first']);
  const runs = (flags.get('runs') ?? []).map(readRunLines);
  const out = must(flags, 'out');
  const seed = z.coerce
    .number()
    .int()
    .parse(one(flags, 'seed') ?? Date.now() % 1_000_000_000);
  const first = z.coerce
    .number()
    .int()
    .min(1)
    .parse(one(flags, 'first') ?? 1);
  const { blind, key, skipped } = buildBlind({ runs, seed, first, items: itemsOf(runs.flat()) });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'blind.json'), `${JSON.stringify(blind, null, 1)}\n`);
  writeFileSync(join(out, 'key.json'), `${JSON.stringify(key, null, 1)}\n`);
  console.log(`${blind.items.length} items in ${out}. ${skipped} left out, they are in one run only.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) write(process.argv.slice(2));

/**
 * The blind judges of the other uses: "explain this sentence", more examples and translation. The outputs of all
 * models for one item stand together, without names, in random order.
 *
 *   node --env-file=<.env> --import tsx scripts/tutor-bench/judge-other.ts --out <folder> [--width n]
 *     [--budget dollars]
 */
import { appendFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';

import type { Lang } from '#app/lib/lang';
import { must, one, parseFlags } from '../ai-gates/args';
import { seededRandom } from '../ai-gates/blind';
import type { Job } from '../ai-gates/runner';
import { pool } from './drive';
import { createEndpointModel, openLedger } from './endpoint';
import { otherJobs } from './jobs';
import { allRecords, recordKey } from './records';
import { JUDGES, judgedPath, readVerdicts, type Verdict } from './verdicts';

const ITEMS_PER_REQUEST = 8;
const SEED = 1227;
const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

const RUBRIC = `You judge short texts that programs wrote for people who learn a language at level A1 to B1.
Judge as a fluent speaker. Every output with an id gets one verdict:
- wrong: a learner would learn or believe something false from it, or would act wrongly.
- odd: nothing in it is false, but a fluent person would not write it, or it is stiff, incomplete or too hard.
- fine: a fluent person would accept it as it is.
If you doubt between two verdicts, take the worse one. Judge every output by itself.`;

const KINDS = {
  'explain-sentence':
    'Each output matches parts of the first sentence with parts of its translation, one pair per " / ". One verdict for all pairs, the worst decides. wrong: a pair whose two sides do not mean the same in this sentence. odd: a right pair that lacks a word which belongs to it. No fault: words that are in no pair.',
  'more-examples':
    'Each output is a new sentence that shows the given phrase in use, for level A2. wrong: a grammar mistake, a sentence nobody would say, the phrase missing or in another meaning.',
  translate:
    'Each output is a translation. wrong: the reader would act wrongly or believe something false, or a grammar mistake hides the meaning. odd: the wrong form of address (du or Sie, sen or siz), or wording no fluent person would choose.',
} satisfies Record<Exclude<Job['feature'], 'talk'>, string>;

const ANSWER = `Answer with JSON only: {"checked":<number of outputs you read>,"flagged":[{"id":"<output id>","verdict":"odd"|"wrong","note":"<at most 8 words>"}]}
"flagged" holds every output that is not fine. All other outputs count as fine.`;

const answerSchema = z.object({
  checked: z.number(),
  flagged: z.array(z.object({ id: z.string(), verdict: z.enum(['odd', 'wrong']), note: z.string() })),
});

/** null: the answer is no JSON of the asked shape. */
function answerOf(text: string): z.infer<typeof answerSchema> | null {
  try {
    return answerSchema.parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
  } catch {
    return null;
  }
}

interface Output {
  ref: string;
  text: string;
}

interface Item {
  feature: keyof typeof KINDS;
  target: Lang;
  source: Lang | null;
  given: string;
  outputs: Output[];
}

const flags = parseFlags(process.argv.slice(2), ['out', 'width', 'budget']);
const out = resolve(must(flags, 'out'));
const width = z.coerce.number().int().positive().default(8).parse(one(flags, 'width'));
const budget = z.coerce.number().positive().default(58).parse(one(flags, 'budget'));
const ledger = openLedger(out, budget);
mkdirSync(join(out, 'judged'), { recursive: true });

function givenOf(job: Job): string {
  if (job.feature === 'talk') throw new Error('A talk is judged by judge.ts.');
  if (job.feature === 'more-examples') {
    return `Phrase: ${job.item.phrase} (${job.item.meaning[job.target === 'en' ? 'de' : 'en']})`;
  }
  if (job.source === null) throw new Error('No source language.');
  if (job.feature === 'translate') return `${NAMES[job.source]}: ${job.item.text}`;
  return `${NAMES[job.target]}: ${job.item.texts[job.target]}\n${NAMES[job.source]}: ${job.item.texts[job.source]}`;
}

/** Every item with the outputs of all models. A refused one has no text to judge. */
function itemsOf(): Item[] {
  const jobs = new Map(
    otherJobs().map((job) => [
      recordKey({ set: 'single', feature: job.feature, target: job.target, source: job.source, itemId: job.item.id }),
      job,
    ]),
  );
  const items = new Map<string, Item>();
  for (const row of allRecords(out)) {
    if (row.set !== 'single' || row.feature === 'talk' || row.shown === null) continue;
    const job = jobs.get(recordKey(row));
    if (job === undefined || job.feature === 'talk') throw new Error(`No item for ${recordKey(row)}.`);
    const texts = job.feature === 'more-examples' ? row.shown.split('\n') : [row.shown.replaceAll('\n', ' / ')];
    const item = items.get(recordKey(row)) ?? {
      feature: job.feature,
      target: job.target,
      source: job.source,
      given: givenOf(job),
      outputs: [],
    };
    item.outputs.push(...texts.map((text, at) => ({ ref: `${row.model}|${row.way}|${recordKey(row)}|${at}`, text })));
    items.set(recordKey(row), item);
  }
  return [...items.values()];
}

/** Requests of one feature and pair each. */
function batchesOf(items: readonly Item[]): Item[][] {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = `${item.feature}|${item.target}|${item.source}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.values()].flatMap((group) =>
    Array.from({ length: Math.ceil(group.length / ITEMS_PER_REQUEST) }, (_, at) =>
      group.slice(at * ITEMS_PER_REQUEST, (at + 1) * ITEMS_PER_REQUEST),
    ),
  );
}

async function judgeAll(judge: string): Promise<void> {
  const model = createEndpointModel({ model: { id: judge, thinking: 'low' }, dir: out, ledger });
  const path = judgedPath(out, 'other', judge);
  const done = new Set(readVerdicts(path).map((verdict) => verdict.ref));
  const random = seededRandom(SEED);
  const open = itemsOf()
    .map((item) => Object.assign(item, { outputs: item.outputs.filter((output) => !done.has(output.ref)) }))
    .filter((item) => item.outputs.length > 0);
  let failed = 0;
  const batches = batchesOf(open);
  await pool(batches, width, async (items) => {
    const [first] = items;
    if (first === undefined || failed >= 5) return;
    const listed = items.flatMap((item, at) =>
      item.outputs
        .map((output) => ({ output, order: random() }))
        .toSorted((a, b) => a.order - b.order)
        .map(({ output: { ref, text } }, place) => ({ ref, text, id: `${at + 1}.${place + 1}` })),
    );
    const content = items
      .map((item, at) => {
        const lines = listed.filter((entry) => entry.id.startsWith(`${at + 1}.`));
        return `Item ${at + 1}\n${item.given}\n${lines.map((entry) => `[${entry.id}] ${entry.text}`).join('\n')}`;
      })
      .join('\n\n');
    const pair =
      first.source === null ? NAMES[first.target] : `from ${NAMES[first.source]}, into ${NAMES[first.target]}`;
    const head =
      first.feature === 'explain-sentence' ?
        `Sentences in ${NAMES[first.target]} with their ${first.source === null ? '' : NAMES[first.source]} translation.`
      : `Language: ${pair}.`;
    const answer = await model.generate({
      system: `${RUBRIC}\n\n${KINDS[first.feature]}\n\n${ANSWER}`,
      messages: [{ role: 'user', content: `${head}\n\n${content}` }],
      maxTokens: 6000,
      temperature: 0,
    });
    const data = answerOf(answer.text);
    if (data === null || data.checked < listed.length * 0.8) {
      failed += 1;
      console.error(`${judge}: no usable answer for ${first.feature} ${pair}`);
      return;
    }
    const verdicts = listed.map((entry): Verdict => {
      const flag = data.flagged.find((line) => line.id.replace(/[[\]]/g, '') === entry.id);
      const flagged = flag === undefined ? [] : [{ turn: 1, verdict: flag.verdict, note: flag.note }];
      return { ref: entry.ref, set: 'single', lang: first.target, judged: [1], flagged };
    });
    appendFileSync(path, verdicts.map((verdict) => `${JSON.stringify(verdict)}\n`).join(''));
  });
  console.log(`${judge} other: ${batches.length} requests, ${failed} failed, ${ledger.spent().toFixed(2)} dollars`);
}

await Promise.all(JUDGES.map(judgeAll));

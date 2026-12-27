/**
 * The blind judges of after-talk.ts. The texts of all models stand together, without names, in random order.
 *
 *   node --import tsx scripts/tutor-bench/after-talk-judge.ts --out <folder> [--per n] [--width n] [--budget dollars]
 *
 * --per: how many texts of one family, move and language are read. A text that was read is never paid for again.
 */
import { resolve } from 'node:path';
import { z } from 'zod';

import { rowOf } from '#app/lib/ai/tutor/ask-table';
import type { Lang } from '#app/lib/lang';
import { must, one, parseFlags } from '../ai-gates/args';
import { seededRandom } from '../ai-gates/blind';
import { readAfterRecords, type AfterRecord } from './after-records';
import { addAfterVerdicts, PARTS, readAfterVerdicts, textsOf, type AfterText } from './after-verdicts';
import { pool } from './drive';
import { createEndpointAsk, openLedger } from './endpoint';
import { explainInOf } from './learner-lines';
import { JUDGES } from './verdicts';

const TEXTS_PER_REQUEST = 32;
const SEED = 1227;
const MAX_TOKENS = 5000;
const MAX_FAILED = 4;
const NAMES = { de: 'German', en: 'English', es: 'Spanish', tr: 'Turkish' } as const satisfies Record<Lang, string>;

const KINDS = {
  corrections: `"said" is a sentence of the learner in a talk. "better" is the same sentence as the program would say it. "why" is its reason ("-": it gave none).
better, wrong: a mistake in grammar, word choice or spelling, or it says something else than the learner meant. better, odd: correct, but no fluent speaker says it like that.
why, wrong: it states something false about the language, or it does not fit the change. A rule of thumb that is right for this sentence is fine, also where the rule has exceptions elsewhere. why, odd: true, but so unclear or incomplete that a learner gets nothing from it.
That a change was not needed is no fault.`,
  'second-look': `"known" is the answer that the exercise knows. "answer" is what the learner wrote. "decision" is what the program tells them about it, and "why" is its note.
decision, wrong: it calls an answer right that has a language fault or means something else, or it calls a good answer with the same meaning not right. Never odd.
why, wrong: it states something false about the language or about the two sentences. A rule of thumb that is right for this sentence is fine, also where the rule has exceptions elsewhere. Some notes are only signs: {a} → {b} says that b is the right form in place of a, {a} = {b} that both mean the same, {a} ≠ {b} that they do not. why, odd: true, but so unclear or incomplete that a learner gets nothing from it.`,
} as const satisfies Record<AfterRecord['move'], string>;

const answerSchema = z.object({
  checked: z.number(),
  flagged: z.array(z.object({ id: z.coerce.string(), part: z.enum(PARTS), verdict: z.enum(['odd', 'wrong']), note: z.string() })),
});

/** null: the answer is no JSON of the asked shape. */
function answerOf(text: string): z.infer<typeof answerSchema> | null {
  try {
    return answerSchema.parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
  } catch {
    return null;
  }
}

const flags = parseFlags(process.argv.slice(2), ['out', 'per', 'width', 'budget']);
const out = resolve(must(flags, 'out'));
const per = z.coerce.number().int().positive().default(62).parse(one(flags, 'per'));
const width = z.coerce.number().int().positive().default(6).parse(one(flags, 'width'));
const budget = z.coerce.number().positive().default(8).parse(one(flags, 'budget'));
const ledger = openLedger(out, budget);

function shuffled<Value>(values: readonly Value[]): Value[] {
  const random = seededRandom(SEED);
  return values
    .map((value) => ({ value, order: random() }))
    .toSorted((a, b) => a.order - b.order)
    .map(({ value }) => value);
}

function grouped<Value>(values: Iterable<Value>, keyOf: (value: Value) => string): Map<string, Value[]> {
  const groups = new Map<string, Value[]>();
  for (const value of values) groups.set(keyOf(value), [...(groups.get(keyOf(value)) ?? []), value]);
  return groups;
}

const groupOf = ({ move, lang }: AfterText): string => move + '|' + lang;

/** The same share of every model of a family, so that one of them does not speak for both. */
function chosen(texts: readonly AfterText[]): AfterText[] {
  const byModel = grouped(texts, (text) => groupOf(text) + '|' + text.model);
  const models = grouped(new Set(texts.map(({ model }) => model)), (model) => rowOf(model, 'cloud').family);
  return [...byModel.values()].flatMap((own) => {
    const [first] = own;
    if (first === undefined) return [];
    const inFamily = models.get(rowOf(first.model, 'cloud').family)?.length ?? 1;
    return shuffled(own).slice(0, Math.ceil(per / inFamily));
  });
}

function systemFor({ move, lang }: AfterText): string {
  return `You judge what a program tells people who learn ${NAMES[lang]} at level A2. Judge as a careful teacher of ${NAMES[lang]}. The notes are in ${NAMES[explainInOf(lang)]}, with the ${NAMES[lang]} words in braces.
${KINDS[move]}
If you doubt between two verdicts, take the worse one. Judge every item by itself.

Answer with JSON only: {"checked":<number of items you read>,"flagged":[{"id":"<item>","part":"${move === 'corrections' ? 'better"|"why' : 'decision"|"why'}","verdict":"odd"|"wrong","note":"<at most 6 words>"}]}
"flagged" holds every part that is not fine. All other parts count as fine.`;
}

async function judgeAll(judge: string): Promise<void> {
  const ask = createEndpointAsk({ model: { id: judge, thinking: 'low' }, dir: out, ledger });
  const done = new Set(readAfterVerdicts(out, judge).map(({ ref }) => ref));
  const open = chosen(readAfterRecords(out).flatMap(textsOf)).filter(({ ref }) => !done.has(ref));
  const batches = [...grouped(shuffled(open), groupOf).values()].flatMap((group) =>
    Array.from({ length: Math.ceil(group.length / TEXTS_PER_REQUEST) }, (_, at) => group.slice(at * TEXTS_PER_REQUEST, (at + 1) * TEXTS_PER_REQUEST)),
  );
  let failed = 0;
  await pool(batches, width, async (texts) => {
    const [first] = texts;
    if (first === undefined || failed >= MAX_FAILED) return;
    const content = texts.map(({ lines }, at) => `[${at + 1}]\n${lines.join('\n')}`).join('\n\n');
    const answer = await ask({ system: systemFor(first), messages: [{ role: 'user', content }], maxTokens: MAX_TOKENS, temperature: 0 });
    const data = answerOf(answer.text);
    if (data === null || data.checked < texts.length) {
      failed += 1;
      console.error(`${judge}: no usable answer for ${groupOf(first)}`);
      return;
    }
    const verdicts = texts.map(({ ref, lang }, at) => ({
      ref,
      lang,
      flagged: data.flagged.filter(({ id }) => id.replaceAll(/[[\]]/gu, '') === String(at + 1)).map(({ part, verdict, note }) => ({ part, verdict, note })),
    }));
    addAfterVerdicts({ dir: out, judge, verdicts });
  });
  console.log(`${judge}: ${open.length} texts in ${batches.length} requests, ${failed} failed, ${ledger.spent().toFixed(2)} dollars`);
}

await Promise.all(JUDGES.map(judgeAll));

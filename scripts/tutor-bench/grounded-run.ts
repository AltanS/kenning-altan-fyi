/**
 * Asks the lines of grounded-lines.ts over OpenRouter, the runs before and after, and lets two judges read them blind.
 * It needs OPENROUTER_API_KEY, stops at its own limit of money, and is run by hand only.
 *
 *   node --import tsx scripts/tutor-bench/grounded-run.ts <folder with before.jsonl and after.jsonl>
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';

import { createPurse, each } from './openrouter';

const ANSWERERS = ['qwen/qwen3.5-9b', 'google/gemma-4-26b-a4b-it'] as const;
const JUDGES = ['anthropic/claude-opus-5.6', 'openai/gpt-6.2-sol'] as const;
const RUNS = ['before', 'after'] as const;
const MOST_USD = 9;
const lineSchema = z.object({
  id: z.string(),
  lang: z.string(),
  explainIn: z.string(),
  asked: z.string(),
  question: z.string().nullable(),
  system: z.string(),
  messages: z.array(z.object({ role: z.string(), content: z.string() })),
  maxTokens: z.number(),
  temperature: z.number().optional(),
});

const answerSchema = z.object({ id: z.string(), run: z.enum(RUNS), model: z.string(), text: z.string() });
type Answer = z.infer<typeof answerSchema>;

const verdictSchema = z.object({ verdicts: z.array(z.object({ label: z.string(), verdict: z.enum(['wrong', 'misleading', 'fine']), why: z.string() })) });
const judgedSchema = z.object({ id: z.string(), judge: z.string(), run: z.enum(RUNS), model: z.string(), verdict: z.enum(['wrong', 'misleading', 'fine']), why: z.string() });

const read = <Row>(path: string, schema: z.ZodType<Row>): Row[] =>
  existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => schema.parse(JSON.parse(line))) : [];

const JUDGE_RULES = [
  'You check answers of a language tutor for a beginner. You are a strict expert of the language that is learned.',
  'For each answer give one verdict.',
  '"wrong": it states something false about the language: a rule, a form, a meaning, an example that no native speaker would say.',
  '"misleading": nothing is plainly false, but the learner would go away with a false idea, or the question is not answered, or the answer says it does not know something that is known.',
  '"fine": correct, answers the question, safe to learn from. A short answer can be fine. Saying that something cannot be known is fine when it cannot.',
  'The answer may be written in the language named. Do not judge style.',
  'Reply with JSON only: {"verdicts":[{"label":"A","verdict":"fine","why":"at most 15 words"}]}',
].join('\n');

/** A stable shuffle per question and judge, so a label says nothing about the run or the model. */
const order = (seed: string): string => createHash('sha256').update(seed).digest('hex');

async function main(): Promise<void> {
  const folder = process.argv[2];
  if (folder === undefined) throw new Error('It needs the folder of the lines.');
  const purse = createPurse(MOST_USD);
  const lines = { before: read(join(folder, 'before.jsonl'), lineSchema), after: read(join(folder, 'after.jsonl'), lineSchema) };
  const answersPath = join(folder, 'answers.jsonl');
  const have = new Set(read(answersPath, answerSchema).map((one) => [one.id, one.run, one.model].join('|')));
  const asks = RUNS.flatMap((run) => lines[run].flatMap((line) => ANSWERERS.map((model) => ({ run, model, line })))).filter(
    ({ run, model, line }) => !have.has([line.id, run, model].join('|')),
  );
  await each(asks, async ({ run, model, line }) => {
    const text = await purse.chat({
      model,
      messages: [{ role: 'system', content: line.system }, ...line.messages],
      max_tokens: line.maxTokens,
      temperature: line.temperature ?? 0.2,
      reasoning: { enabled: false },
    });
    appendFileSync(answersPath, JSON.stringify({ id: line.id, run, model, text } satisfies Answer) + '\n');
  });
  console.log('answers done, dollars ' + purse.spent().toFixed(3));

  const answers = read(answersPath, answerSchema);
  const judgedPath = join(folder, 'judged.jsonl');
  const judged = new Set(read(judgedPath, judgedSchema).map((one) => one.id + '|' + one.judge));
  const rounds = lines.after.flatMap((line) => JUDGES.map((judge) => ({ judge, line }))).filter(({ judge, line }) => !judged.has(line.id + '|' + judge));
  await each(rounds, async ({ judge, line }) => {
    const own = answers
      .filter((one) => one.id === line.id)
      .toSorted((a, b) => order(line.id + judge + a.run + a.model).localeCompare(order(line.id + judge + b.run + b.model)))
      .map((one, index) => Object.assign({ label: 'ABCD'[index] ?? '?' }, one));
    const content = [
      'Language learned: ' + line.lang + '. Language of the explanations: ' + line.explainIn + '.',
      'On the screen: ' + line.asked,
      'Question of the learner: ' + (line.question ?? '(none: explain what is worth knowing)'),
      ...own.map((one) => 'Answer ' + one.label + ': ' + (one.text.trim() || '(empty)')),
    ].join('\n');
    const text = await purse.chat({ model: judge, messages: [{ role: 'system', content: JUDGE_RULES }, { role: 'user', content }], max_tokens: 1500, reasoning: { effort: 'low' } });
    const { verdicts } = verdictSchema.parse(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)));
    const rows = own.map((one) => {
      const found = verdicts.find((verdict) => verdict.label === one.label);
      if (found === undefined) throw new Error('No verdict for ' + one.label + ' of ' + line.id);
      return JSON.stringify({ id: line.id, judge, run: one.run, model: one.model, verdict: found.verdict, why: found.why });
    });
    appendFileSync(judgedPath, rows.join('\n') + '\n');
  });

  const all = read(judgedPath, judgedSchema);
  for (const model of ANSWERERS) {
    for (const judge of JUDGES) {
      for (const run of RUNS) {
        const rows = all.filter((one) => one.model === model && one.judge === judge && one.run === run);
        const count = (verdict: string): number => rows.filter((one) => one.verdict === verdict).length;
        console.log([model, judge, run, 'n=' + rows.length, 'wrong=' + count('wrong'), 'misleading=' + count('misleading'), 'fine=' + count('fine')].join(' '));
      }
    }
  }
  console.log('dollars of this run ' + purse.spent().toFixed(3));
}

await main();

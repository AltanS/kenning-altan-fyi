/**
 * How many sentences of finished courses are wrong, judged blind. Every text in the course language, with each accepted
 * answer in its sentence, goes to the judges as one mixed list without a word on where it comes from. A judge says
 * "right" or "wrong" to every line. It spends money: about 0.2 dollars for 100 lines with two large judges. Usage:
 *   OPENROUTER_API_KEY=... node --import tsx scripts/own-course/judge.ts <out.json> before=<maker-try.json> after=<maker-try.json> ...
 * JUDGES names the models, with commas between them. The answers are kept in <out.json>, so a second call with more
 * courses pays only for lines that no judge has seen.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import { z } from 'zod';

import { jsonAskOf } from '#app/lib/own-course/draft';
import { ownCourseSchema, type OwnCourse, type OwnItem } from '#app/lib/own-course/format';
import { linesOf, type ReadItem } from '#app/lib/own-course/reading';
import { createAdapterModels, refOf } from './adapter-models';

const LINES_AT_ONCE = 50;
const [out = '', ...sources] = process.argv.slice(2);
if (sources.length === 0) throw new Error('see the usage at the top of the file');
const judges = (process.env.JUDGES ?? 'openrouter:anthropic/claude-opus-5.6,openrouter:openai/gpt-6.2-sol').split(',');

const verdictDraft = z.strictObject({
  lines: z.array(
    z.strictObject({
      n: z.number(),
      verdict: z.enum(['right', 'wrong', 'other-language']).describe('"other-language": the line is not in the language that you judge, or it is only a label.'),
      why: z.string().nullable().describe('For "wrong" the right form and the reason, in a few words. Else null.'),
    }),
  ),
});
const keptSchema = z.record(z.string(), z.record(z.string(), z.object({ verdict: z.string(), why: z.string().nullable() })));

/** The answers by the judge and the line. */
const kept = existsSync(out) ? keptSchema.parse(JSON.parse(readFileSync(out, 'utf8'))) : {};

const readItem = (item: OwnItem): ReadItem => ({
  id: item.id,
  sentence: 'sentence' in item ? item.sentence : null,
  answers: [...item.answers, ...item.other.map(({ answer }) => answer)],
  before: item.before?.text ?? null,
});

function textsOf({ parts, dialogue, lang }: OwnCourse): string[] {
  const texts = parts.flatMap((part, at) =>
    linesOf({ card: { ...part, dialogue: at === parts.length - 1 ? dialogue : null }, items: part.items.map(readItem), lang }).map(({ text }) => text),
  );
  return [...new Set(texts)];
}

const courses = sources.map((source) => {
  const at = source.indexOf('=');
  const { view } = z.object({ view: z.object({ course: ownCourseSchema }) }).parse(JSON.parse(readFileSync(source.slice(at + 1), 'utf8')));
  return { name: source.slice(0, at), lang: view.course.lang, texts: textsOf(view.course) };
});
const [{ lang } = { lang: 'tr' as const }] = courses;
if (courses.some((course) => course.lang !== lang)) throw new Error('One call judges one language.');

/** A number out of the letters. */
const place = (text: string): number => [...text].reduce((sum, letter) => (Math.imul(sum, 31) + (letter.codePointAt(0) ?? 0)) >>> 0, 7);

/** The same order for every judge, and none that shows what belongs together. */
function mixed(texts: readonly string[]): string[] {
  return texts.toSorted((a, b) => place(a) - place(b));
}

const language = new Intl.DisplayNames('en', { type: 'language' }).of(lang);
const system = `You judge ${language} for a publisher of textbooks. Each line is one text of a textbook in ${language}: a sentence, a form or a word. Every line stands alone. Judge each one by the grammar and the spelling of the standard written language.
"wrong": a letter, an accent, an ending, a form, a case, a gender or the order of the words is not correct, two words are written as one, a word stands there twice, or a needed word is missing.
"right": everything else, also when the style is not yours, when it is a short answer or a form alone, and when a capital at the start or a mark at the end is missing.
Say it for every line, by its number.`;

let usd = 0;
const port = createAdapterModels({ onAnswer: ({ result }) => void (usd += result.usage.usd ?? 0) });
const all = mixed([...new Set(courses.flatMap(({ texts }) => texts))]);

async function judge(name: string): Promise<void> {
  const known = (kept[name] ??= {});
  const open = all.filter((text) => known[text] === undefined);
  const batches = Array.from({ length: Math.ceil(open.length / LINES_AT_ONCE) }, (_none, at) => open.slice(at * LINES_AT_ONCE, (at + 1) * LINES_AT_ONCE));
  await Promise.all(
    batches.map(async (batch) => {
      const result = await port.ask(refOf(name), {
        purpose: 'judge',
        system,
        messages: [{ role: 'user', content: batch.map((text, at) => `${at + 1}. ${text}`).join('\n') }],
        maxTokens: 20_000,
        thinking: 'medium',
        json: jsonAskOf('judge', verdictDraft),
      });
      if (!result.ok) {
        console.log(name, 'did not answer:', result.problem);
        return;
      }
      for (const { n, verdict, why } of verdictDraft.parse(JSON.parse(result.text)).lines) {
        const text = batch[n - 1];
        if (text !== undefined) known[text] = { verdict, why };
      }
      writeFileSync(out, JSON.stringify(kept, null, 1));
    }),
  );
}

await Promise.all(judges.map(judge));

const verdictOf = (name: string, text: string): string | undefined => kept[name]?.[text]?.verdict;
for (const { name, texts } of courses) {
  const judged = texts.filter((text) => judges.every((one) => verdictOf(one, text) !== undefined && verdictOf(one, text) !== 'other-language'));
  const wrongBy = judges.map((one) => judged.filter((text) => verdictOf(one, text) === 'wrong').length);
  const byAll = judged.filter((text) => judges.every((one) => verdictOf(one, text) === 'wrong'));
  const per100 = (count: number): string => ((100 * count) / judged.length).toFixed(1);
  console.log(`${name}: ${judged.length} lines of ${texts.length}, wrong per 100: ${judges.map((one, at) => `${one.split('/').at(-1)} ${per100(wrongBy[at] ?? 0)}`).join(', ')}, all judges ${per100(byAll.length)} (${byAll.length})`);
  for (const text of judged.filter((line) => judges.some((one) => verdictOf(one, line) === 'wrong'))) {
    console.log(`   ${text}  |  ${judges.map((one) => (verdictOf(one, text) === 'wrong' ? kept[one]?.[text]?.why : 'right')).join('  |  ')}`);
  }
}
console.log(`${usd.toFixed(3)} dollars`);

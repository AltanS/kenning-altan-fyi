/**
 * Does the second reader find mistakes? Plants faults into finished courses and counts what is found.
 *   OPENROUTER_API_KEY=... node --import tsx scripts/own-course/planted.ts <solver model> <course.json> [...]
 */
import { readFileSync } from 'node:fs';
import { z } from 'zod';

import { isLang } from '#app/lib/lang';
import { isSolved, toExercise } from '#app/lib/own-course/check';
import { itemDraft, solverDraft, type ItemDraft } from '#app/lib/own-course/draft';
import { solverPrompt, solverTask } from '#app/lib/own-course/prompts';

const fileSchema = z.object({ wish: z.object({ lang: z.string(), explainIn: z.enum(['en', 'de']) }), parts: z.array(z.object({ items: z.record(z.string(), itemDraft) })) });

/** The key says the first named wrong answer, and the right answer stands among the wrong ones. */
function plant(item: ItemDraft): ItemDraft | null {
  const [wrong, ...others] = item.wrong;
  if (wrong === undefined) return null;
  if (item.type === 'choose') return { ...item, answer: wrong.answer, wrong: [{ answer: item.answer, mistake: wrong.mistake }, ...others] };
  return { ...item, answers: [wrong.answer], wrong: others };
}

const [model = '', ...files] = process.argv.slice(2);
for (const file of files) {
  const course = fileSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  const { lang, explainIn } = course.wish;
  if (!isLang(lang)) throw new Error(lang);
  const results = await Promise.all(course.parts.map(async (part) => {
    const planted = new Map<string, boolean>();
    const items = Object.entries(part.items).map(([id, item], place) => {
      const fault = place % 3 === 0 ? plant(item) : null;
      planted.set(id, fault !== null);
      return { id, item: fault ?? item };
    });
    const prompt = solverPrompt({ wish: { lang, explainIn }, tasks: items.map(({ id, item }) => solverTask(id, item)) });
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ''}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }], reasoning: { effort: 'medium' }, max_tokens: 30_000, provider: { require_parameters: true, data_collection: 'deny' }, response_format: { type: 'json_schema', json_schema: { name: 'solved', strict: true, schema: z.toJSONSchema(solverDraft) } } }),
    });
    const reply = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })) }).parse(await response.json());
    const { solved } = solverDraft.parse(JSON.parse(reply.choices[0]?.message.content ?? '{}'));
    return items.map(({ id, item }) => ({ id, planted: planted.get(id) === true, found: !isSolved({ exercise: toExercise({ id, item, explainIn }), answers: solved.find((entry) => entry.id === id)?.answers ?? [], lang }), said: solved.find((entry) => entry.id === id) }));
  }));
  const all = results.flat();
  const bad = all.filter((entry) => entry.planted);
  const good = all.filter((entry) => !entry.planted);
  console.log(model, file.split('/').at(-1), `planted ${bad.length}, found ${bad.filter((entry) => entry.found).length}. Good ${good.length}, doubted ${good.filter((entry) => entry.found).length}`, JSON.stringify(good.filter((entry) => entry.found).map((entry) => [entry.id, entry.said?.answers])));
}

/**
 * Runs the whole chain of an own course from the command line, to compare models and prompts.
 * It spends money: about one course per run. Usage:
 *   OPENROUTER_API_KEY=... node --import tsx scripts/own-course/try.ts <out.json> <advanced> <fast> <lang> <explainIn> <level|-> "<wish>"
 */
import { writeFileSync } from 'node:fs';
import { z } from 'zod';

import { isLang } from '#app/lib/lang';
import { faultsOf, isSolved, toExercise } from '#app/lib/own-course/check';
import { partDraft, planDraft, rulingDraft, solverDraft, type ItemDraft } from '#app/lib/own-course/draft';
import { partPrompt, planPrompt, rulingPrompt, solverPrompt, solverTask, type CourseWish, type Doubt } from '#app/lib/own-course/prompts';

const [out = '', advanced = '', fast = '', lang = '', explain = '', level = '-', request = ''] = process.argv.slice(2);
if (!isLang(lang) || request === '') throw new Error('see the usage at the top of the file');
const explainIn = explain === 'de' ? 'de' : 'en';
const wish: CourseWish = { request, lang, explainIn, level: z.enum(['A1', 'A2', 'B1', 'B2', 'C1']).nullable().parse(level === '-' ? null : level) };
const replySchema = z.object({ choices: z.array(z.object({ finish_reason: z.string().nullish(), message: z.object({ content: z.string().nullable() }) })), usage: z.object({ cost: z.number().nullish(), cost_details: z.object({ upstream_inference_cost: z.number().nullish() }).nullish(), completion_tokens: z.number() }) });
const calls: { step: string; model: string; seconds: number; usd: number; tokens: number }[] = [];

async function ask<Schema extends z.ZodType>(step: string, model: string, schema: Schema, prompt: { system: string; user: string }, effort: 'low' | 'medium' | 'high'): Promise<z.infer<Schema>> {
  const start = Date.now();
  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'system', content: prompt.system }, { role: 'user', content: prompt.user }],
      response_format: { type: 'json_schema', json_schema: { name: step.replace(/\W/g, '_'), strict: true, schema: z.toJSONSchema(schema) } },
      reasoning: { effort },
      max_tokens: 40_000,
      provider: { require_parameters: true, data_collection: 'deny' },
    }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${step} ${model}: ${response.status} ${text.slice(0, 600)}`);
  const reply = replySchema.safeParse(JSON.parse(text));
  if (!reply.success) throw new Error(`${step} ${model}: ${text.slice(0, 600)}`);
  calls.push({ step, model, seconds: Math.round((Date.now() - start) / 1000), usd: Math.max(reply.data.usage.cost ?? 0, reply.data.usage.cost_details?.upstream_inference_cost ?? 0), tokens: reply.data.usage.completion_tokens });
  const content = reply.data.choices[0]?.message.content ?? '';
  return schema.parse(JSON.parse(content.replace(/^\s*```(?:json)?|```\s*$/g, '')));
}

const plan = await ask('plan', advanced, planDraft, planPrompt(wish, { writer: 'capable', size: 'course' }), 'medium');
if (plan.answer !== 'course') {
  writeFileSync(out, JSON.stringify({ wish, plan, calls }, null, 1));
  process.exit(0);
}
const parts = await Promise.all(plan.parts.map(async (_, index) => {
  const part = await ask(`part ${index + 1}`, advanced, partDraft, partPrompt({ wish, plan, index, writer: 'capable' }), 'medium');
  const mistakes = part.mistakes.map((mistake) => mistake.id);
  const items = new Map<string, ItemDraft>(part.items.map((item, place) => [`${index + 1}.${String(place + 1).padStart(2, '0')}`, item]));
  const log: { id: string; round: number; found: string; ruling: string; because: string }[] = [];
  let open = [...items.keys()];
  for (let round = 1; round <= 2 && open.length > 0; round += 1) {
    const solved = await ask(`solve ${index + 1}.${round}`, fast, solverDraft, solverPrompt({ wish, tasks: open.flatMap((id) => { const item = items.get(id); return item === undefined ? [] : [solverTask(id, item)]; }) }), 'medium');
    const doubts: Doubt[] = open.flatMap((id) => {
      const item = items.get(id);
      if (item === undefined) return [];
      const exercise = toExercise({ id, item, explainIn });
      const faults = faultsOf({ exercise, lang, mistakes });
      const solution = solved.solved.find((entry) => entry.id === id);
      if (!isSolved({ exercise, answers: solution?.answers ?? [], lang })) faults.push(`the second reader answered: ${(solution?.answers ?? []).join(' / ') || 'nothing'}`);
      if (solution?.remark) faults.push(`the second reader says: ${solution.remark}`);
      return faults.length === 0 ? [] : [{ id, item, found: faults.join('. ') }];
    });
    if (doubts.length === 0) { open = []; break; }
    const { rulings } = await ask(`rule ${index + 1}.${round}`, advanced, rulingDraft, rulingPrompt({ wish, part, doubts, texts: [] }), 'medium');
    open = [];
    for (const doubt of doubts) {
      const ruling = rulings.find((entry) => entry.id === doubt.id);
      log.push({ id: doubt.id, round, found: doubt.found, ruling: ruling?.ruling ?? 'missing', because: ruling?.because ?? '' });
      if (ruling?.ruling === 'replace' && ruling.item !== null) { items.set(doubt.id, ruling.item); open.push(doubt.id); }
      else if (ruling?.ruling !== 'keep') items.delete(doubt.id);
    }
  }
  for (const [id, item] of items) {
    const faults = faultsOf({ exercise: toExercise({ id, item, explainIn }), lang, mistakes });
    if (faults.length === 0) continue;
    log.push({ id, round: 3, found: faults.join('. '), ruling: 'dropped by code', because: '' });
    items.delete(id);
  }
  return { ...part, items: Object.fromEntries(items), first: part.items, log };
}));
const usd = calls.reduce((sum, call) => sum + call.usd, 0);
writeFileSync(out, JSON.stringify({ wish, plan, parts, calls, usd }, null, 1));
console.log(advanced, fast, `$${usd.toFixed(3)}`, `${parts.length} parts`, parts.map((part) => `${Object.keys(part.items).length}/${part.first.length}`).join(' '), `${parts.flatMap((part) => part.log).length} doubts`);

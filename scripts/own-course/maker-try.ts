/**
 * Runs the maker of the app from the command line: the same code as in the worker, with the store in memory and the
 * models straight behind their adapter (adapter-models.ts).
 * It spends money: about one course per run, plus one cheap call for the pasted way. Usage:
 *   OPENROUTER_API_KEY=... node --import tsx scripts/own-course/maker-try.ts <out.json> <lang> "<wish>"
 * ADVANCED and FAST name the models, SIZE=lesson asks for one part, PASTE=<model> tries the pasted way too, and
 * REWRITE="what was wrong" writes the first part of the finished course once more, with that note.
 */
import { writeFileSync } from 'node:fs';

import { z } from 'zod';

import { isLang } from '#app/lib/lang';
import { newCourseId } from '#app/lib/own-course/assemble';
import { LEVELS } from '#app/lib/own-course/format';
import { pastePrompt, readPasted } from '#app/lib/own-course/paste';
import type { MakerState } from '#app/lib/own-course/run';
import { createMaker, type MakerStore } from '#app/lib/own-course/worker/maker';
import type { MakerEvent, RunView } from '#app/lib/own-course/worker/protocol';
import { createAdapterModels, refOf } from './adapter-models';

const [out = '', lang = '', request = ''] = process.argv.slice(2);
if (!isLang(lang) || request === '') throw new Error('see the usage at the top of the file');
const { ADVANCED = 'openrouter:anthropic/claude-sonnet-5.6', FAST = 'openrouter:google/gemini-3.8-flash', LEVEL = 'A2', PASTE, REWRITE, SIZE } = process.env;
const wish = { request, lang, explainIn: 'en', level: z.enum(LEVELS).parse(LEVEL) } as const;
const models = { advanced: refOf(ADVANCED), fast: refOf(FAST) };
const started = Date.now();
const seconds = (): number => Math.round((Date.now() - started) / 1000);
/** What each call cost, by the name of its step. */
const calls: { step: string; model: string; usd: number | null; from: string; level: string | null; problem: string | null }[] = [];
const port = createAdapterModels({
  onAnswer: ({ purpose, ref, result }) =>
    void calls.push({
      step: purpose,
      model: ref.model,
      usd: result.usage.usd,
      from: result.usage.usdFrom,
      level: result.ok ? result.schemaLevel : null,
      problem: result.ok ? null : result.problem,
    }),
});

let kept: MakerState | null = null;
let view: RunView | null = null;
let seen = '';
const store: MakerStore = {
  readRun: async () => kept,
  writeRun: async (state) => void (kept = structuredClone(state)),
};
const maker = createMaker({
  models: port,
  store: () => store,
  emit: ({ run }: MakerEvent) => {
    view = run;
    const line = run === null ? 'none' : `${run.status} ${run.parts.map((part) => part.step).join(',')} $${run.spentUsd.toFixed(3)} ${run.problem ?? ''}`;
    if (line !== seen) console.log(`${seconds()}s ${line}`);
    seen = line;
  },
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  random: Math.random,
  lock: (work) => work(),
});

await maker.handle({ type: 'open', database: 'memory' });
await maker.handle({ type: 'plan', wish, models, limitUsd: 1.5, size: SIZE === 'lesson' ? 'lesson' : 'course' });
await maker.handle({ type: 'go' });

/** The callback of the maker sets the view, which the type checker cannot see at the top level. */
const shown = (): RunView | null => view;
const made = shown()?.course ?? null;
if (REWRITE !== undefined && made !== null) {
  await maker.handle({ type: 'rewrite', course: made, partId: 'p1', note: REWRITE, models, limitUsd: 1 });
  const again = shown()?.course;
  const before = new Set(made.parts[0]?.items.map((item) => item.id));
  const reused = again?.parts[0]?.items.filter((item) => before.has(item.id)).length;
  console.log('rewritten', `version ${again?.version}, ${again?.parts[0]?.items.length} exercises, ${reused} ids used before`);
}

let pasted = null;
if (PASTE !== undefined) {
  const answer = await port.ask(refOf(PASTE), {
    purpose: 'paste',
    system: 'Answer with JSON.',
    messages: [{ role: 'user', content: pastePrompt(wish) }],
    thinking: 'low',
    maxTokens: 30_000,
  });
  pasted = answer.ok ? readPasted(answer.text, { wish, courseId: newCourseId(Math.random), day: '2026-12-27' }) : answer;
  console.log('pasted', pasted.ok && 'course' in pasted ? `ok, ${pasted.course.parts.map((part) => part.items.length).join(' ')} exercises, ${pasted.course.checked.dropped} dropped` : JSON.stringify(pasted));
}
const spent = (kind: string): string => calls.filter((call) => call.step.startsWith(kind)).reduce((sum, call) => sum + (call.usd ?? 0), 0).toFixed(3);
console.log('cost', ['plan', 'part', 'solve', 'wrong', 'rule'].map((kind) => `${kind} ${spent(kind)}`).join(', '));
writeFileSync(out, JSON.stringify({ view, pasted, state: kept, calls }, null, 1));

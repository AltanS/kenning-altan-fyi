/**
 * Runs the maker of the app from the command line: the same code as in the worker, with the store in memory.
 * It spends money: about one course per run, plus one cheap call for the pasted way. Usage:
 *   OPENROUTER_API_KEY=... node --import tsx scripts/own-course/maker-try.ts <out.json> <lang> "<wish>" [paste-model]
 * REWRITE="what was wrong" writes the first part of the finished course once more, with that note.
 */
import { writeFileSync } from 'node:fs';

import { z } from 'zod';

import { isLang } from '#app/lib/lang';
import { LEVELS } from '#app/lib/own-course/format';
import { newCourseId } from '#app/lib/own-course/assemble';
import { pastePrompt, readPasted } from '#app/lib/own-course/paste';
import type { MakerState } from '#app/lib/own-course/run';
import { createMaker, type MakerStore } from '#app/lib/own-course/worker/maker';
import { createOpenRouter, type OpenRouter } from '#app/lib/own-course/worker/openrouter';
import type { MakerEvent, RunView } from '#app/lib/own-course/worker/protocol';

const [out = '', lang = '', request = '', pasteModel = ''] = process.argv.slice(2);
if (!isLang(lang) || request === '') throw new Error('see the usage at the top of the file');
const apiKey = process.env.OPENROUTER_API_KEY ?? '';
const wish = { request, lang, explainIn: 'en', level: z.enum(LEVELS).parse(process.env.LEVEL ?? 'A2') } as const;
const started = Date.now();
const seconds = (): number => Math.round((Date.now() - started) / 1000);
const real = createOpenRouter(fetch);
/** What each call cost, by the name of its step. */
const calls: { step: string; model: string; usd: number }[] = [];
const router: OpenRouter = {
  ...real,
  ask: async (input, options) => {
    const answer = await real.ask(input, options);
    calls.push({ step: input.step, model: input.model, usd: answer.usd });
    return answer;
  },
};

let kept: MakerState | null = null;
let view: RunView | null = null;
let seen = '';
const store: MakerStore = {
  readKey: async () => null,
  writeKey: async () => undefined,
  readRun: async () => kept,
  writeRun: async (state) => void (kept = structuredClone(state)),
};
const maker = createMaker({
  router,
  store: () => store,
  emit: (event: MakerEvent) => {
    if (event.type === 'account') console.log('account', event.account.connected, event.problem ?? '');
    if (event.type !== 'run') return;
    view = event.run;
    const line = view === null ? 'none' : `${view.status} ${view.parts.map((part) => part.step).join(',')} $${view.spentUsd.toFixed(3)} ${view.problem ?? ''}`;
    if (line !== seen) console.log(`${seconds()}s ${line}`);
    seen = line;
  },
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: Date.now,
  random: Math.random,
  lock: (work) => work(),
});

await maker.handle({ type: 'open', database: 'memory' });
await maker.handle({ type: 'paste-key', key: apiKey, stay: false });
await maker.handle({ type: 'plan', wish, models: { advanced: 'anthropic/claude-sonnet-5.6', fast: 'google/gemini-3.8-flash' }, limitUsd: 1.5 });
await maker.handle({ type: 'go' });

const rewriteNote = process.env.REWRITE ?? '';
/** The callback of the maker sets the view, which the type checker cannot see at the top level. */
const shown = (): RunView | null => view;
const made = shown()?.course ?? null;
if (rewriteNote !== '' && made !== null) {
  const models = { advanced: 'anthropic/claude-sonnet-5.6', fast: 'google/gemini-3.8-flash' };
  await maker.handle({ type: 'rewrite', course: made, partId: 'p1', note: rewriteNote, models, limitUsd: 1 });
  const again = shown()?.course;
  const before = new Set(made.parts[0]?.items.map((item) => item.id));
  const reused = again?.parts[0]?.items.filter((item) => before.has(item.id)).length;
  console.log('rewritten', `version ${again?.version}, ${again?.parts[0]?.items.length} exercises, ${reused} ids used before`);
}

let pasted = null;
if (pasteModel !== '') {
  const answer = await router.ask(
    { step: 'paste', model: pasteModel, schema: { type: 'object' }, prompt: { system: 'Answer with JSON.', user: pastePrompt(wish) }, effort: 'low', maxTokens: 30_000 },
    { key: apiKey, signal: new AbortController().signal },
  );
  pasted = answer.ok ? readPasted(answer.text, { wish, courseId: newCourseId(Math.random), day: '2026-12-26' }) : answer;
  console.log('pasted', answer.usd.toFixed(3), pasted.ok && 'course' in pasted ? `ok, ${pasted.course.parts.map((part) => part.items.length).join(' ')} exercises, ${pasted.course.checked.dropped} dropped` : JSON.stringify(pasted));
}
const spent = (kind: string): string => calls.filter((call) => call.step.startsWith(kind)).reduce((sum, call) => sum + call.usd, 0).toFixed(3);
console.log('cost', ['plan', 'part', 'solve', 'wrong', 'rule'].map((kind) => `${kind} ${spent(kind)}`).join(', '));
writeFileSync(out, JSON.stringify({ view, pasted, state: kept, calls }, null, 1));

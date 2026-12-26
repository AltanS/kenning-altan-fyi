/**
 * The blind solve (SPEC 9): models solve every item without the key, once per gloss language, and every
 * answer they give must be a key. It asks any OpenAI-compatible endpoint. It costs money, so it runs only
 * when asked for:  BLIND_BASE_URL, BLIND_MODELS ("family-a/model,family-b/model"), BLIND_API_KEY.
 * A solver's answer is never copied into a key. The author reads the finding and decides.
 */
import { z } from 'zod';

import { LANGS, type Lang } from '#app/lib/lang';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { checkItem, normalise } from '../engine';
import { keysOf, type PlacedItem } from '../items';
import { collector, type Finding } from '../report';

/** SPEC 9: all other orders are offered up to this many chips. */
const MAX_PERMUTED_CHIPS = 6;
const TIMEOUT_MS = 180_000;

export interface BlindConfig {
  baseUrl: string;
  apiKey: string;
  models: string[];
}

const configSchema = z.object({
  BLIND_BASE_URL: z.url(),
  BLIND_API_KEY: z.string().default(''),
  BLIND_MODELS: z.string().transform((list) => list.split(',').map((model) => model.trim()).filter(Boolean)),
});

/** The configured endpoint, or the reason why there is none. */
export function blindConfig(env: NodeJS.ProcessEnv): BlindConfig | { reason: string } {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success) return { reason: 'set BLIND_BASE_URL and BLIND_MODELS (and BLIND_API_KEY if the endpoint needs one)' };
  const models = parsed.data.BLIND_MODELS;
  if (new Set(models.map(familyOf)).size < 2) return { reason: 'BLIND_MODELS needs two models of different families, as "family/model"' };
  return { baseUrl: parsed.data.BLIND_BASE_URL.replace(/\/+$/u, ''), apiKey: parsed.data.BLIND_API_KEY, models };
}

function familyOf(model: string): string {
  return model.split(/[/:-]/u)[0] ?? model;
}

export interface Batch {
  owner: string;
  lang: Lang;
  glossLang: Lang;
  items: PlacedItem[];
}

/** One call per unit (or scene), gloss language and model. */
export function batches(items: readonly PlacedItem[]): Batch[] {
  const owners = new Map<string, PlacedItem[]>();
  for (const placed of items.filter((candidate) => candidate.isTarget)) owners.set(placed.owner, [...(owners.get(placed.owner) ?? []), placed]);
  return [...owners].flatMap(([owner, placed]) => {
    const lang = placed[0]?.lang ?? 'en';
    return LANGS.filter((glossLang) => glossLang !== lang).map((glossLang) => ({ owner, lang, glossLang, items: placed }));
  });
}

interface Task {
  id: string;
  type: ExerciseItem['type'];
  meaning: string;
  sentence?: string;
  hint?: string;
  word?: string;
  form?: string;
  options?: string[];
  chips?: string[];
  otherOrders?: string[];
}

function permutations(chips: readonly string[]): string[][] {
  if (chips.length <= 1) return [[...chips]];
  return chips.flatMap((chip, index) => permutations(chips.toSpliced(index, 1)).map((rest) => [chip].concat(rest)));
}

/** What the learner sees, and nothing of the key. */
export function taskOf(item: ExerciseItem, lang: Lang, glossLang: Lang): Task {
  const base = { id: item.id, type: item.type, meaning: item.gloss[glossLang] ?? '' };
  if (item.type === 'gap') return { ...base, sentence: item.sentence, hint: item.cue };
  if (item.type === 'choose') {
    return { ...base, sentence: item.sentence, hint: item.cue, options: [item.accepted[0], ...item.wrong.map((entry) => entry.answer)].toSorted() };
  }
  if (item.type === 'form') return { ...base, word: item.lemma, form: item.slot };
  if (item.type === 'translate') return base;
  const chips = item.tokens.toSorted();
  if (chips.length > MAX_PERMUTED_CHIPS) return { ...base, chips };
  const keys = new Set(keysOf(item, lang).map((key) => normalise(key, lang)));
  const others = new Map(permutations(chips).map((order) => order.join(' ')).map((order) => [normalise(order, lang), order]));
  return { ...base, chips, otherOrders: [...others].filter(([normal]) => !keys.has(normal)).map(([, order]) => order) };
}

const INSTRUCTION = `You solve exercises of a language course. You see no answer key.
For each exercise give every correct answer you can think of, in the course language.
"gap" and "choose": only the text that fills ___. "choose": only from "options". "form": the asked form of "word".
"order": the sentence made of all chips. "otherOrders": name in "alsoRight" each of them that is also correct with this meaning.
Answer with JSON only: {"items":[{"id":"...","answers":["..."],"alsoRight":["..."]}]}`;

const replySchema = z.looseObject({ choices: z.array(z.looseObject({ message: z.looseObject({ content: z.string() }) })).min(1) });
const solutionSchema = z.object({
  items: z.array(z.looseObject({ id: z.string(), answers: z.array(z.string()), alsoRight: z.array(z.string()).optional() })),
});

async function ask(config: BlindConfig, model: string, batch: Batch): Promise<z.infer<typeof solutionSchema>> {
  const tasks = batch.items.map(({ item }) => taskOf(item, batch.lang, batch.glossLang));
  const headers = new Headers({ 'content-type': 'application/json' });
  if (config.apiKey !== '') headers.set('authorization', `Bearer ${config.apiKey}`);
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: INSTRUCTION },
        { role: 'user', content: JSON.stringify({ courseLanguage: batch.lang, meaningLanguage: batch.glossLang, exercises: tasks }) },
      ],
    }),
  });
  if (!response.ok) throw new Error(`The solver ${model} answered HTTP ${response.status}`);
  const [choice] = replySchema.parse(await response.json()).choices;
  const content = (choice?.message.content ?? '').replace(/^\s*```(?:json)?|```\s*$/gu, '');
  return solutionSchema.parse(JSON.parse(content));
}

export async function checkBlind(
  items: readonly PlacedItem[],
  config: BlindConfig,
  knownForms: (lang: Lang) => ReadonlySet<string>,
  into: Finding[],
): Promise<void> {
  for (const model of config.models) {
    for (const batch of batches(items)) {
      const solution = await ask(config, model, batch);
      const solved = new Map(solution.items.map((entry) => [entry.id, entry]));
      const context = { lang: batch.lang, knownForms: knownForms(batch.lang), nudged: true };
      for (const { file, item } of batch.items) {
        const say = collector('blind2', file, into);
        const entry = solved.get(item.id);
        const who = `${model}, meaning in ${batch.glossLang}`;
        if (entry === undefined || entry.answers.length === 0) {
          say(item.id, `${who}: no answer`);
          continue;
        }
        for (const answer of entry.answers) {
          const result = checkItem(item, answer, context);
          if (result.kind !== 'verdict' || result.verdict.kind !== 'correct') say(item.id, `${who}: answered "${answer}", which is no key`);
        }
        for (const order of entry.alsoRight ?? []) say(item.id, `${who}: also right "${order}", which is no key`);
      }
    }
  }
}

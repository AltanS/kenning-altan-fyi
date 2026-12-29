/**
 * Capable-model structured moves for the Translate desk: verify a shown translation and explore
 * an entry in the studied language. Both use the capable role with a single plain-JSON retry.
 */
import type { JsonAsk } from '#app/lib/ai/model/port';
import { systemWithSchema } from '#app/lib/ai/model/schema';
import type { TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { TutorAnswer, TutorModel } from '#app/lib/ai/tutor/contracts';
import {
  buildCheckTranslationPrompt,
  CHECK_TRANSLATION_JSON,
  parseCheckTranslation,
  type CheckTranslationRequest,
  type CheckTranslationResult,
} from '#app/lib/ai/tutor/moves/check-translation';
import {
  buildExploreEntryPrompt,
  EXPLORE_ENTRY_JSON,
  parseExploreEntry,
  type ExploreEntryRequest,
  type ExploreEntryResult,
} from '#app/lib/ai/tutor/moves/explore-entry';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import { markOf, type MoveDeps } from '#app/lib/ai/tutor/run-move';
import type { ExplainLang, Lang } from '#app/lib/lang';

export interface CapableMovesDeps {
  port: MoveDeps['port'];
  info: MoveDeps['info'];
  capableModel: () => Promise<TutorModel | null>;
  explainIn: () => Promise<ExplainLang>;
}

const MAX_SOURCE_LENGTH = 600;
const CHECK_MAX_TOKENS = 650;
const EXPLORE_MAX_TOKENS = 900;
const CHECK_TEMPERATURE = 0.2;
const EXPLORE_TEMPERATURE = 0.3;
const RETRY_TEMPERATURE = 0.1;

interface StructuredRun<Value> {
  purpose: string;
  move: TutorMove;
  markLang: Lang;
  langs: readonly Lang[];
  prompt: Prompt;
  json: JsonAsk;
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
  parse: (raw: string) => Value | null;
}

function uniqueLangs(langs: readonly Lang[]): Lang[] {
  return [...new Set(langs)];
}

function glossLangFor({ from, to, studied }: Pick<ExploreEntryRequest, 'from' | 'to' | 'studied'>, explainIn: ExplainLang): Lang {
  if (from === studied && to !== studied) return to;
  if (to === studied && from !== studied) return from;
  if (explainIn !== studied) return explainIn;
  return from === studied ? to : from;
}

async function runStructuredMove<Value>(
  deps: CapableMovesDeps,
  model: TutorModel,
  run: StructuredRun<Value>,
): Promise<TutorAnswer<Value>> {
  const { purpose, move, markLang, langs, prompt, json, maxTokens, temperature, signal, parse } = run;
  const first = await deps.port.ask(model.ref, {
    purpose,
    system: prompt.system,
    messages: prompt.messages,
    maxTokens,
    temperature,
    thinking: 'off',
    langs,
    json,
    signal,
  });
  if (!first.ok) return { state: 'problem', problem: first.problem };
  const parsedFirst = parse(first.text);
  if (parsedFirst !== null) {
    return { state: 'ok', value: parsedFirst, mark: markOf({ model, move, lang: markLang, info: deps.info }) };
  }
  if (signal?.aborted === true) return { state: 'problem', problem: 'stopped' };

  // Retry once at lower temperature without native structured mode in case the provider struggled with it.
  const second = await deps.port.ask(model.ref, {
    purpose,
    system: systemWithSchema(prompt.system, json),
    messages: prompt.messages,
    maxTokens,
    temperature: RETRY_TEMPERATURE,
    thinking: 'off',
    langs,
    signal,
  });
  if (!second.ok) return { state: 'problem', problem: second.problem };
  const parsedSecond = parse(second.text);
  if (parsedSecond !== null) {
    return { state: 'ok', value: parsedSecond, mark: markOf({ model, move, lang: markLang, info: deps.info }) };
  }
  return { state: 'refused', failure: 'markup' };
}

export function createCheckTranslation(deps: CapableMovesDeps) {
  return async (request: CheckTranslationRequest): Promise<TutorAnswer<CheckTranslationResult>> => {
    const model = await deps.capableModel();
    if (model === null) return { state: 'no-model' };
    const { source, from, to, shown, isWord, signal } = request;
    if (source.trim() === '' || source.length > MAX_SOURCE_LENGTH) return { state: 'refused', failure: 'too-long' };
    const explainIn = await deps.explainIn();
    const prompt = buildCheckTranslationPrompt({ source, from, to, shown, isWord, explainIn });
    return runStructuredMove(deps, model, {
      purpose: 'tutor:check-translation',
      move: 'second-translation',
      markLang: to,
      langs: uniqueLangs([from, to, explainIn]),
      prompt,
      json: CHECK_TRANSLATION_JSON,
      maxTokens: CHECK_MAX_TOKENS,
      temperature: CHECK_TEMPERATURE,
      signal,
      parse: parseCheckTranslation,
    });
  };
}

export function createExploreEntry(deps: CapableMovesDeps) {
  return async (request: ExploreEntryRequest): Promise<TutorAnswer<ExploreEntryResult>> => {
    const model = await deps.capableModel();
    if (model === null) return { state: 'no-model' };
    const { source, from, to, studied, translation, isWord, signal } = request;
    if (source.trim() === '' || source.length > MAX_SOURCE_LENGTH) return { state: 'refused', failure: 'too-long' };
    const explainIn = await deps.explainIn();
    const glossLang = glossLangFor({ from, to, studied }, explainIn);
    const prompt = buildExploreEntryPrompt({ source, from, to, studied, translation, isWord, explainIn, glossLang });
    return runStructuredMove(deps, model, {
      purpose: 'tutor:explore-entry',
      move: isWord ? 'ask-word' : 'ask-sentence',
      markLang: studied,
      langs: uniqueLangs([from, to, studied, glossLang, explainIn]),
      prompt,
      json: EXPLORE_ENTRY_JSON,
      maxTokens: EXPLORE_MAX_TOKENS,
      temperature: EXPLORE_TEMPERATURE,
      signal,
      parse: parseExploreEntry,
    });
  };
}

/**
 * The two models a course is written with, and the most that one course may cost. The choice is kept on the
 * device. The short list holds only models that were tried (docs/own-courses.md).
 */
import type { MakerState } from './run';

export type Models = MakerState['models'];
export type Tier = keyof Models;

export interface ModelOption {
  id: string;
  name: string;
}

export const SHORT_LIST = {
  advanced: [
    { id: 'anthropic/claude-sonnet-5.6', name: 'Claude Sonnet 5.6' },
    { id: 'openai/gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    { id: 'anthropic/claude-opus-5.6', name: 'Claude Opus 5.6' },
  ],
  fast: [
    { id: 'google/gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
    { id: 'mistralai/mistral-5-flash', name: 'Mistral 5 Flash' },
  ],
} as const satisfies Record<Tier, readonly ModelOption[]>;

export const DEFAULT_MODELS: Models = { advanced: SHORT_LIST.advanced[0].id, fast: SHORT_LIST.fast[0].id };

/** No more than a new key may spend, and the worker refuses more (`LIMIT_MAX_USD`). */
export const LIMITS_USD = [1, 2, 5] as const;
export const DEFAULT_LIMIT_USD = 2;

/** What we suggest that a new key may spend, as `startConnect` asks for it. */
export const KEY_LIMIT_USD = 5;

const NAMES: ReadonlyMap<string, string> = new Map([...SHORT_LIST.advanced, ...SHORT_LIST.fast].map(({ id, name }) => [id, name]));

/** The name from our list, else null: the screen then shows the id in the mono face. */
export function knownName(id: string): string | null {
  return NAMES.get(id) ?? null;
}

export function modelName(id: string): string {
  return knownName(id) ?? id;
}

const COMPANIES: ReadonlyMap<string, string> = new Map([
  ['anthropic', 'Anthropic'],
  ['openai', 'OpenAI'],
  ['google', 'Google'],
  ['mistralai', 'Mistral'],
]);

function vendorOf(id: string): string {
  return id.split('/')[0] ?? id;
}

/** The company both models come from, or null when they come from two. */
export function sameCompany({ advanced, fast }: Models): string | null {
  const vendor = vendorOf(advanced);
  if (vendor !== vendorOf(fast)) return null;
  return COMPANIES.get(vendor) ?? vendor;
}

/** An id as OpenRouter writes it: "vendor/model". */
export function isModelId(text: string): boolean {
  return /^[\w.-]+\/[\w.:-]+$/u.test(text);
}

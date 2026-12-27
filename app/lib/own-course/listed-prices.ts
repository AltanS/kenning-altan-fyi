/**
 * What the models of our short list cost on 2026-12-26, in dollars per token, from the open price list of OpenRouter.
 *
 * For the price of a course before the learner has connected a model, and for the old screens of Settings. A run counts
 * with the price of the model layer (`ModelInfo`).
 */
import type { Price } from '#app/lib/ai/model/port';
import { guessPrice } from './estimate';
import { DEFAULT_MODELS } from './model-choice';

const MILLION = 1_000_000;

export const LISTED_PRICES: ReadonlyMap<string, Price> = new Map([
  ['anthropic/claude-sonnet-5.6', { prompt: 2 / MILLION, completion: 10 / MILLION }],
  ['openai/gpt-6.2-sol', { prompt: 2 / MILLION, completion: 10 / MILLION }],
  ['anthropic/claude-opus-5.6', { prompt: 4 / MILLION, completion: 20 / MILLION }],
  ['google/gemini-3.8-flash', { prompt: 0.825 / MILLION, completion: 4.125 / MILLION }],
  ['mistralai/mistral-5-flash', { prompt: 0.084 / MILLION, completion: 0.24 / MILLION }],
]);

/** What a usual course costs at OpenRouter with the two models that we suggest. */
export function suggestedCourseUsd(): number | null {
  const { advanced, fast } = DEFAULT_MODELS;
  const price = guessPrice({ advanced: LISTED_PRICES.get(advanced), fast: LISTED_PRICES.get(fast) }, 'course');
  return price === null ? null : price.writerUsd + price.checkerUsd;
}

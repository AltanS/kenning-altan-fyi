/**
 * What the models of our short list cost on 2026-12-26, in dollars per token, from the open price list of OpenRouter.
 *
 * NOTHING IS ASKED OF OPENROUTER BEFORE THE LEARNER CONNECTS. Until then the guess comes from these numbers, and a model
 * that is not here has no price. With a key the maker reads the prices of today.
 */
import type { Price } from './estimate';

const MILLION = 1_000_000;

export const LISTED_PRICES: ReadonlyMap<string, Price> = new Map([
  ['anthropic/claude-sonnet-5.6', { prompt: 2 / MILLION, completion: 10 / MILLION }],
  ['openai/gpt-6.2-sol', { prompt: 2 / MILLION, completion: 10 / MILLION }],
  ['anthropic/claude-opus-5.6', { prompt: 4 / MILLION, completion: 20 / MILLION }],
  ['google/gemini-3.8-flash', { prompt: 0.825 / MILLION, completion: 4.125 / MILLION }],
  ['mistralai/mistral-5-flash', { prompt: 0.084 / MILLION, completion: 0.24 / MILLION }],
]);

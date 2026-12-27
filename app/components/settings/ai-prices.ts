/** What a model costs, in the two units that a learner can picture: a course, and a hundred questions. */
import type { ModelInfo, Price, Role } from '#app/lib/ai/model/port';
import { guessPrice } from '#app/lib/own-course/estimate';

/** A question with what the tutor tells the model about the learner, and an answer of a few sentences. */
const QUESTION_TOKENS = { input: 1000, output: 270 };
const QUESTIONS = 100;
/** "About $0.00" would say that it is free. */
const LEAST_USD = 0.01;

export type ModelPrice =
  | { kind: 'course'; usd: number }
  | { kind: 'questions'; usd: number }
  | { kind: 'free' }
  /** The provider does not say. Never shown as 0. */
  | { kind: 'unknown' };

function usdFor(role: Role, price: Price): number {
  if (role === 'tutor') return QUESTIONS * (QUESTION_TOKENS.input * price.prompt + QUESTION_TOKENS.output * price.completion);
  const guess = guessPrice({ advanced: price, fast: price }, 'course');
  if (guess === null) throw new Error('A price gave no guess.');
  return role === 'advanced' ? guess.writerUsd : guess.checkerUsd;
}

export function modelPrice(role: Role, { price, priceFrom }: Pick<ModelInfo, 'price' | 'priceFrom'>): ModelPrice {
  if (priceFrom === 'free') return { kind: 'free' };
  if (price === null) return { kind: 'unknown' };
  return { kind: role === 'tutor' ? 'questions' : 'course', usd: Math.max(LEAST_USD, usdFor(role, price)) };
}

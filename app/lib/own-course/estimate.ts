/**
 * What a course costs and how long it takes, from what 16 real runs with 10 writers used (2026-12-26 and 27): the middle of
 * each step. A guess and no promise: how long a model thinks is its own, so the same lesson took 3,000 tokens of one
 * writer and 40,000 of another. A model whose price is unknown gives null and never 0.
 */
import type { Price } from '#app/lib/ai/model/port';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import { EXERCISES_ASKED } from './prompts';
import type { MakerSize, MakerTier } from './run';

export type Prices = Record<MakerTier, Price | undefined>;

interface Tokens {
  input: number;
  output: number;
}

export const STEP_TOKENS = {
  plan: { input: 2300, output: 2900 },
  part: { input: 5500, output: 12_500 },
  /** All rounds of one part together, as for the ruling. */
  solve: { input: 3200, output: 2000 },
  wrong: { input: 1500, output: 1000 },
  read: { input: 1600, output: 1900 },
  /** Nearly every part has a doubt that goes to the advanced model. */
  rule: { input: 11_000, output: 4500 },
} as const satisfies Record<string, Tokens>;

/** The dearest of the real runs cost 4.7 times the middle: it thought for long, and its first part did not pass. */
const LONG_THINKER = 5;
/** One part with its thinking, for a window. A model at home mostly writes without much of it. */
const PART_WINDOW = { input: 7500, output: 15_500 } as const satisfies Tokens;
const PARTS = { course: 3, lesson: 1 } as const satisfies Record<MakerSize, number>;

function usual(price: Price, { input, output }: Tokens): number {
  return input * price.prompt + output * price.completion;
}

/** What the second model does for one part. */
const READING = [STEP_TOKENS.solve, STEP_TOKENS.wrong, STEP_TOKENS.read] as const;

function readersUsd(fast: Price): number {
  return READING.reduce((sum, tokens) => sum + usual(fast, tokens), 0);
}

/** The readers of one part, and the ruling on what they doubt. */
function checkUsd({ advanced, fast }: { advanced: Price; fast: Price }): number {
  return readersUsd(fast) + usual(advanced, STEP_TOKENS.rule);
}

export interface PriceGuess {
  planUsd: number;
  /** One part: also what writing a part again costs. */
  partUsd: number;
  /** What comes after the plan, for the usual number of parts. */
  restUsd: number;
  /** A usual course, split between the two models: "about ... a course" in Settings. */
  writerUsd: number;
  checkerUsd: number;
}

export function guessPrice({ advanced, fast }: Prices, size: MakerSize): PriceGuess | null {
  if (advanced === undefined || fast === undefined) return null;
  const partUsd = usual(advanced, STEP_TOKENS.part) + checkUsd({ advanced, fast });
  const planUsd = usual(advanced, STEP_TOKENS.plan);
  const restUsd = PARTS[size] * partUsd;
  const checkerUsd = PARTS[size] * readersUsd(fast);
  return { planUsd, partUsd, restUsd, writerUsd: planUsd + restUsd - checkerUsd, checkerUsd };
}

/** What the same work costs with a model that thinks for a long time. The writing stops at the limit. */
export function longUsd(usd: number, limitUsd: number): number {
  return Math.min(LONG_THINKER * usd, limitUsd);
}

/** What is left to pay: `isWritten` says for each unfinished part whether its text is there already. */
export function guessRest({ advanced, fast }: Prices, unfinished: readonly { isWritten: boolean }[]): number | null {
  if (advanced === undefined || fast === undefined) return null;
  const check = checkUsd({ advanced, fast });
  return unfinished.reduce((sum, { isWritten }) => sum + check + (isWritten ? 0 : usual(advanced, STEP_TOKENS.part)), 0);
}

/** A small writer is asked for fewer exercises. */
function shareOfPart(writer: ModelClass): number {
  return EXERCISES_ASKED[writer].all / EXERCISES_ASKED.capable.all;
}

export interface TimeInput {
  /** Tokens per second, as the test of each model measured them. null: not measured. */
  speeds: Record<MakerTier, number | null>;
  parts: number;
  writer: ModelClass;
}

/** Minutes for the whole course, for models that work one after the other. null when one was not measured. */
export function guessMinutes({ speeds: { advanced, fast }, parts, writer }: TimeInput): number | null {
  if (!advanced || !fast) return null;
  const written = STEP_TOKENS.plan.output + parts * (shareOfPart(writer) * STEP_TOKENS.part.output + STEP_TOKENS.rule.output);
  const read = parts * READING.reduce((sum, { output }) => sum + output, 0);
  return Math.max(1, Math.round((written / advanced + read / fast) / 60));
}

/** The room that the question and the answer of one part need, in whole thousands of tokens. */
export function windowTokens(writer: ModelClass): number {
  return Math.ceil((PART_WINDOW.input + shareOfPart(writer) * PART_WINDOW.output) / 1000) * 1000;
}

/** How many parts a course has as a rule, before there is a plan. */
export function usualParts(size: MakerSize): number {
  return PARTS[size];
}

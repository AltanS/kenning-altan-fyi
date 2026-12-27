/**
 * What a course costs and how long it takes, from what real runs of 2026-12-26 paid (the middle and the largest of each step, the
 * runs with prompt version 3 counted back from dollars to tokens). A guess and no promise. A model whose price is unknown gives null and never 0.
 */
import type { Price } from '#app/lib/ai/model/port';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import { EXERCISES_ASKED } from './prompts';
import type { MakerSize, MakerTier } from './run';

export type Prices = Record<MakerTier, Price | undefined>;

interface Tokens {
  input: number;
  output: number;
  largest: number;
}

export const STEP_TOKENS = {
  plan: { input: 2200, output: 2900, largest: 3500 },
  part: { input: 7500, output: 12_500, largest: 15_500 },
  /** Both rounds of one part together. */
  solve: { input: 800, output: 2000, largest: 3500 },
  wrong: { input: 1500, output: 200, largest: 800 },
  rule: { input: 5000, output: 2500, largest: 6000 },
} as const satisfies Record<string, Tokens>;

/** Most parts have a doubt that goes to the advanced model. */
const RULE_SHARE = 0.75;
const PARTS = { course: { usual: 3, most: 4 }, lesson: { usual: 1, most: 1 } } as const satisfies Record<MakerSize, { usual: number; most: number }>;

function usual(price: Price, { input, output }: Tokens): number {
  return input * price.prompt + output * price.completion;
}

function most(price: Price, { input, largest }: Tokens): number {
  return input * price.prompt + largest * price.completion;
}

/** Both readers of one part, and the ruling on what they doubt. */
function checkUsd({ advanced, fast }: { advanced: Price; fast: Price }): number {
  return usual(fast, STEP_TOKENS.solve) + usual(fast, STEP_TOKENS.wrong) + RULE_SHARE * usual(advanced, STEP_TOKENS.rule);
}

export interface PriceGuess {
  planUsd: number;
  /** One part: also what writing a part again costs. */
  partUsd: number;
  /** After the plan: from one part as usual to as many as there can be, and all of them long. */
  lowUsd: number;
  highUsd: number;
  /** A usual course, split between the two models: "about ... a course" in Settings. */
  writerUsd: number;
  checkerUsd: number;
}

export function guessPrice({ advanced, fast }: Prices, size: MakerSize): PriceGuess | null {
  if (advanced === undefined || fast === undefined) return null;
  const partUsd = usual(advanced, STEP_TOKENS.part) + checkUsd({ advanced, fast });
  const long = most(advanced, STEP_TOKENS.part) + most(fast, STEP_TOKENS.solve) + most(fast, STEP_TOKENS.wrong) + most(advanced, STEP_TOKENS.rule);
  const planUsd = usual(advanced, STEP_TOKENS.plan);
  const { usual: usualCount, most: mostCount } = PARTS[size];
  const checkerUsd = usualCount * (usual(fast, STEP_TOKENS.solve) + usual(fast, STEP_TOKENS.wrong));
  const writerUsd = planUsd + usualCount * partUsd - checkerUsd;
  return { planUsd, partUsd, lowUsd: partUsd, highUsd: mostCount * long, writerUsd, checkerUsd };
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
  const written = STEP_TOKENS.plan.output + parts * (shareOfPart(writer) * STEP_TOKENS.part.output + RULE_SHARE * STEP_TOKENS.rule.output);
  const read = parts * (STEP_TOKENS.solve.output + STEP_TOKENS.wrong.output);
  return Math.max(1, Math.round((written / advanced + read / fast) / 60));
}

/** The room that the question and the answer of one part need, in whole thousands of tokens. */
export function windowTokens(writer: ModelClass): number {
  return Math.ceil((STEP_TOKENS.part.input + shareOfPart(writer) * STEP_TOKENS.part.largest) / 1000) * 1000;
}

/** How many parts a course has as a rule, before there is a plan. */
export function usualParts(size: MakerSize): number {
  return PARTS[size].usual;
}

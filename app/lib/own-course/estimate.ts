/**
 * What a course costs, from the tokens that real runs used (14 runs of 2026-12-26, the middle and the largest of
 * each step). A guess and no promise. A model whose price is unknown gives null and never 0.
 */

/** Dollars per token. */
export interface Price {
  prompt: number;
  completion: number;
}

export interface Prices {
  advanced: Price | undefined;
  fast: Price | undefined;
}

interface Tokens {
  input: number;
  output: number;
  largest: number;
}

export const STEP_TOKENS = {
  plan: { input: 2200, output: 1900, largest: 2300 },
  part: { input: 7500, output: 8000, largest: 11_600 },
  /** Both rounds of one part together. */
  solve: { input: 800, output: 1400, largest: 3500 },
  rule: { input: 5000, output: 700, largest: 2300 },
} as const satisfies Record<string, Tokens>;

/** About one part in four has a doubt that goes to the advanced model. */
const RULE_SHARE = 0.25;
const MOST_PARTS = 4;
const USUAL_PARTS = 3;

function usual(price: Price, { input, output }: Tokens): number {
  return input * price.prompt + output * price.completion;
}

function most(price: Price, { input, largest }: Tokens): number {
  return input * price.prompt + largest * price.completion;
}

export interface PriceGuess {
  planUsd: number;
  /** One part: also what writing a part again costs. */
  partUsd: number;
  /** After the plan: from one part as usual to four that run long. */
  lowUsd: number;
  highUsd: number;
  /** A usual course, split between the two models: "about ... a course" in Settings. */
  writerUsd: number;
  checkerUsd: number;
}

export function guessPrice({ advanced, fast }: Prices): PriceGuess | null {
  if (advanced === undefined || fast === undefined) return null;
  const partUsd = usual(advanced, STEP_TOKENS.part) + usual(fast, STEP_TOKENS.solve) + RULE_SHARE * usual(advanced, STEP_TOKENS.rule);
  const long = most(advanced, STEP_TOKENS.part) + most(fast, STEP_TOKENS.solve) + most(advanced, STEP_TOKENS.rule);
  const planUsd = usual(advanced, STEP_TOKENS.plan);
  const checkerUsd = USUAL_PARTS * usual(fast, STEP_TOKENS.solve);
  const writerUsd = planUsd + USUAL_PARTS * partUsd - checkerUsd;
  return { planUsd, partUsd, lowUsd: partUsd, highUsd: MOST_PARTS * long, writerUsd, checkerUsd };
}

/** What is left to pay: `isWritten` says for each unfinished part whether its text is there already. */
export function guessRest({ advanced, fast }: Prices, unfinished: readonly { isWritten: boolean }[]): number | null {
  if (advanced === undefined || fast === undefined) return null;
  const check = usual(fast, STEP_TOKENS.solve) + RULE_SHARE * usual(advanced, STEP_TOKENS.rule);
  return unfinished.reduce((sum, { isWritten }) => sum + check + (isWritten ? 0 : usual(advanced, STEP_TOKENS.part)), 0);
}

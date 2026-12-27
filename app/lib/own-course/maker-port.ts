/**
 * The rules between a run and the models it asks: how each kind of step is asked, what a writer of each class can
 * hold, and what a call counts for under the limit. Pure. The run asks through the port of app/lib/ai/model/port.ts.
 */
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { AskResult, Price, Thinking } from '#app/lib/ai/model/port';
import type { RunProblem } from './problem';

/** What a learner gets with OpenRouter and no other choice (docs/own-courses.md, decision 2). Only a default. */
export const OPENROUTER_DEFAULTS = { advanced: 'anthropic/claude-sonnet-5.6', fast: 'google/gemini-3.8-flash' } as const;

export type MakerStepKind = 'plan' | 'part' | 'solve' | 'wrong' | 'rule';

/** As today: the wrong answers are read with little thought, which found more and cost a tenth. */
export const MAKER_THINKING = { plan: 'medium', part: 'medium', solve: 'medium', wrong: 'low', rule: 'medium' } as const satisfies Record<MakerStepKind, Thinking>;

/**
 * What differs for a small writer. The prompt builders take these numbers, so the hash of the prompts covers
 * them. A small model writes fewer exercises in one answer and gets the schema in its prompt.
 */
export const WRITER_FORM = {
  capable: { itemsPerPart: 14, partsAtOnce: 4, schemaInPrompt: false },
  middle: { itemsPerPart: 14, partsAtOnce: 4, schemaInPrompt: false },
  small: { itemsPerPart: 8, partsAtOnce: 1, schemaInPrompt: true },
} as const satisfies Record<ModelClass, { itemsPerPart: number; partsAtOnce: number; schemaInPrompt: boolean }>;

/** What the run gets back for one question (Answer of run.ts). */
export type MakerAnswer =
  | { ok: true; text: string; usd: number; isUsdExact: boolean }
  /** 'retryAfterMs' null: asking again makes no sense, or needs the learner's "Go on". */
  | { ok: false; problem: RunProblem; usd: number; retryAfterMs: number | null };

export interface CountedCost {
  usd: number;
  /** false: from tokens and a price, or the worst case. */
  isExact: boolean;
}

/**
 * What one call counts for under the limit. The bill of the provider where there is one, else tokens times the
 * price, else the worst case that was reserved. Never less than the truth as far as we know it.
 */
export function usdOf(result: AskResult, opts: { price: Price; reservedUsd: number }): CountedCost {
  const { usage } = result;
  if (usage.usdFrom === 'free') return { usd: 0, isExact: true };
  if (usage.usd !== null && usage.usdFrom === 'provider') return { usd: usage.usd, isExact: true };
  if (usage.inputTokens !== null && usage.outputTokens !== null) {
    return { usd: usage.inputTokens * opts.price.prompt + usage.outputTokens * opts.price.completion, isExact: false };
  }
  // An answer without numbers was still worked on. A refusal before any work costs nothing.
  const wasWorkedOn = result.ok || result.mayHaveRun || result.problem === 'refused' || result.problem === 'cut-off';
  return { usd: wasWorkedOn ? opts.reservedUsd : 0, isExact: false };
}

/** The answer of the port as the run reads it. A cut answer is no answer, and the run may ask once more. */
export function makerAnswerOf(result: AskResult, opts: { price: Price; reservedUsd: number }): MakerAnswer {
  const { usd, isExact } = usdOf(result, opts);
  if (!result.ok) {
    // No answer came back and the provider may have billed: only the learner starts it again.
    return { ok: false, problem: result.problem, usd, retryAfterMs: result.mayHaveRun ? null : result.retryAfterMs };
  }
  if (result.finish === 'length') return { ok: false, problem: 'cut-off', usd, retryAfterMs: 0 };
  return { ok: true, text: result.text, usd, isUsdExact: isExact };
}

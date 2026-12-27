/**
 * The rules between a run and the models it asks: how each kind of step is asked, what a writer of each class can
 * hold, and what a call counts for under the limit. Pure. The run asks through the port of app/lib/ai/model/port.ts.
 */
import type { AskResult, ModelCaps, Price, Thinking } from '#app/lib/ai/model/port';
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { RunProblem } from './problem';
import { EXERCISES_ASKED } from './prompts';

/** What a learner gets with OpenRouter and no other choice (docs/own-courses.md, decision 2). Only a default. */
export const OPENROUTER_DEFAULTS = { advanced: 'anthropic/claude-sonnet-5.6', fast: 'google/gemini-3.8-flash' } as const;

export type MakerStepKind = 'plan' | 'part' | 'solve' | 'wrong' | 'read' | 'rule';

/** As today: the wrong answers are read with little thought, which found more and cost a tenth. */
export const MAKER_THINKING = { plan: 'medium', part: 'medium', solve: 'medium', wrong: 'low', read: 'medium', rule: 'medium' } as const satisfies Record<MakerStepKind, Thinking>;

/** What differs for a small writer, besides the exercises that it is asked for (`EXERCISES_ASKED`): most run on one computer, which writes one text at a time. */
export const WRITER_FORM = {
  capable: { partsAtOnce: 4 },
  middle: { partsAtOnce: 4 },
  small: { partsAtOnce: 1 },
} as const satisfies Record<ModelClass, { partsAtOnce: number }>;

/**
 * Room for the thinking and the answer. Most answers of the real runs need a half of it. More room for the few that
 * need it all would be paid by a model that never ends: it fills what it gets. The limit of a course reserves this much.
 */
const MAX_TOKENS = { plan: 8000, part: 32_000, solve: 8000, rule: 16_000, wrong: 6000, read: 8000 } as const satisfies Record<MakerStepKind, number>;

/** A small writer is asked for fewer exercises, and its window is small too. Whole thousands. */
export function maxTokensOf(kind: MakerStepKind, writer: ModelClass): number {
  if (kind !== 'part') return MAX_TOKENS[kind];
  return Math.ceil((MAX_TOKENS.part * EXERCISES_ASKED[writer].all) / EXERCISES_ASKED.capable.all / 1000) * 1000;
}

/** How much one question may think, and the room for the thinking and the answer together. */
export interface AskWay {
  thinking: Thinking;
  maxTokens: number;
}

export interface AskWayInput {
  cls: ModelClass;
  caps: Pick<ModelCaps, 'effort' | 'maxOutputTokens'>;
  /** How often this model was cut at this kind of question. Each cut leads to one more way. */
  cuts: number;
}

/** Less thinking than before, by the values that this model takes. Without any, nothing that we say changes how it thinks. */
function lessThinking(thinking: Thinking, efforts: ModelCaps['effort']): Thinking {
  if (efforts.length === 0) return thinking;
  // Some models know "none" and "high" and nothing between them.
  const hasLittle = efforts.includes('low') || efforts.includes('minimal');
  return thinking === 'medium' && hasLittle ? 'low' : 'off';
}

/**
 * Thinking counts against the same room as the answer, and some models think for longer than they write. So after a
 * cut the next try thinks less where the model can, and gets twice the room where the model has it. After a second cut
 * it thinks still less, in the same room: an answer that is longer than that does not end.
 */
export function askWayOf(kind: MakerStepKind, { cls, caps, cuts }: AskWayInput): AskWay {
  const usual = MAKER_THINKING[kind];
  const room = maxTokensOf(kind, cls) * (cuts === 0 ? 1 : 2);
  return {
    // From "medium" there are two steps down and no more.
    thinking: Array.from({ length: Math.min(cuts, 2) }).reduce<Thinking>((thinking) => lessThinking(thinking, caps.effort), usual),
    maxTokens: Math.min(room, caps.maxOutputTokens ?? Infinity),
  };
}

/** What the run gets back for one question (Answer of run.ts). */
export type MakerAnswer =
  /** 'isCut': it ended at the limit. Some models fill the rest with blanks after a whole answer, so it is read first. */
  | { ok: true; text: string; usd: number; isUsdExact: boolean; isCut: boolean }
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

/** The answer of the port as the run reads it. */
export function makerAnswerOf(result: AskResult, opts: { price: Price; reservedUsd: number }): MakerAnswer {
  const { usd, isExact } = usdOf(result, opts);
  if (!result.ok) {
    // After a cut the next try is put in another way, so it makes sense at once.
    const retryAfterMs = result.problem === 'cut-off' ? 0 : result.retryAfterMs;
    // No answer came back and the provider may have billed: only the learner starts it again.
    return { ok: false, problem: result.problem, usd, retryAfterMs: result.mayHaveRun ? null : retryAfterMs };
  }
  return { ok: true, text: result.text, usd, isUsdExact: isExact, isCut: result.finish === 'length' };
}

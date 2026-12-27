/**
 * F4 CONTRACT 6 of 7. Owner after the fan-out: MAKER.
 *
 * The code of today still has other things under the same names, so the contract waits in a file of its own. MAKER
 * moves the commands to worker/protocol.ts, MakerModels and MakerAnswer to run.ts and MadeBy to format.ts.
 *
 * COURSE MODE MOVES ON TO THE MODEL LAYER AND KEEPS ITS RULES (docs/own-courses.md):
 *   - No finished step is paid twice: the run still saves every answer under the name of its step before
 *     anything else, and reads it back instead of asking. Nothing of that is in this file, and nothing changes.
 *   - The limit per course: the run reserves the worst cost of a call before it asks. The price now comes from
 *     ModelInfo. A model without a price counts as a dear one, a local model counts as free.
 *   - One run at a time over all tabs: the Web Lock 'own-course-run' stays in the maker worker.
 *   - The hash of the prompts: PROMPT_VERSION and its test stay. WRITER_FORM below is part of what is hashed.
 * WHAT CHANGES: the maker worker holds no key and reaches no network (MAKER_POLICY in gate-rpc.ts). It asks
 * through a ModelPort whose other end is the router of the page, so a course can be written by any connection,
 * also by the model of the device.
 *
 * 'Wish' and 'Course' stand for CourseWish (prompts.ts) and OwnCourse (format.ts).
 */
import type { ModelClass } from '#app/lib/ai/tutor/ask-table';
import type { WireAsk } from '#app/lib/ai/model/gate-rpc';
import type { AiProblem, AskResult, ModelInfo, ModelRef, Price, ProviderId, Thinking } from '#app/lib/ai/model/port';

// ───────────────────────── the models of a run ─────────────────────────

/** Replaces { advanced: string; fast: string } in MakerState, in the commands and in the kv value. */
export interface MakerModels {
  advanced: ModelRef;
  fast: ModelRef;
}

export type MakerTier = keyof MakerModels;

/** What a learner gets with OpenRouter and no other choice (docs/own-courses.md, decision 2). Only a default. */
export const OPENROUTER_DEFAULTS = { advanced: 'anthropic/claude-sonnet-5.6', fast: 'google/gemini-3.8-flash' } as const;

// ───────────────────────── who wrote a course ─────────────────────────

/**
 * 'via' null: a pasted answer or a file, where the name of the model is only a claim.
 * No address ever stands here: a typed host is 'custom', and the format refuses an address anywhere in a course.
 */
export interface Writer {
  via: ProviderId | null;
  /** At most 100 characters. */
  model: string;
}

/** Replaces 'madeBy' of ownCourseSchema. 'schema' stays 1: nothing of course mode was released. */
export interface MadeBy {
  advanced: Writer;
  /** null: no second reader saw it. */
  fast: Writer | null;
  how: 'run' | 'paste' | 'file';
  promptVersion: number;
  /** YYYY-MM-DD. */
  day: string;
}

// ───────────────────────── the commands ─────────────────────────

/** 'lesson': one part, for the tutor ("Make a short lesson on this"). The plan still comes first. */
export type MakerSize = 'course' | 'lesson';

/**
 * Page to maker worker. The commands about the account are gone: connect, paste-key, stay, disconnect and
 * refresh now go to the gate of a connection (gate-rpc.ts).
 * 'open' is sent with one transferred MessagePort. The maker asks every model through it (PortCall).
 */
export type MakerCommand<Wish, Course> =
  | { type: 'open'; database: string }
  | { type: 'plan'; wish: Wish; models: MakerModels; limitUsd: number; size: MakerSize }
  | { type: 'go'; limitUsd?: number; models?: MakerModels }
  | { type: 'finish' }
  | { type: 'rewrite'; course: Course; partId: string; note: string | null; models: MakerModels; limitUsd: number }
  | { type: 'price'; models: MakerModels }
  | { type: 'stop' }
  | { type: 'discard' };

/** Maker worker to the router of the page, over the port of 'open'. */
export type PortCall =
  | { type: 'ask'; id: number; ref: ModelRef; request: WireAsk }
  | { type: 'abort'; id: number }
  | { type: 'info'; id: number; ref: ModelRef };

export type PortReply =
  | { type: 'answer'; id: number; result: AskResult }
  | { type: 'info'; id: number; info: ModelInfo | null };

// ───────────────────────── one step ─────────────────────────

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

export type MakerProblem =
  | AiProblem
  /** The next call could pass the limit of the course. */
  | 'limit'
  /** A part kept fewer exercises than a part needs. */
  | 'part-failed';

/** What the run gets back for one question (Answer of run.ts). */
export type MakerAnswer =
  | { ok: true; text: string; usd: number; isUsdExact: boolean }
  /** 'retryAfterMs' null: asking again makes no sense, or needs the learner's "Go on". */
  | { ok: false; problem: MakerProblem; usd: number; retryAfterMs: number | null };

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

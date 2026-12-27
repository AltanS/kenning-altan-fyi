/** Waiting: how many questions run at once, and when one is asked again. The numbers stand in BACKOFF. */
import { NO_USAGE, waitBefore, type AskResult, type BackoffPolicy } from './port';

// ───────────────────────── how many at once ─────────────────────────

export interface Turn {
  /** Goes behind every question of a tap. */
  isBackground: boolean;
  signal: AbortSignal | undefined;
}

export interface Slots {
  /** Resolves when it is this question's turn, with the function that ends the turn. null: the caller stopped before. */
  take: (turn: Turn) => Promise<(() => void) | null>;
}

interface Waiting {
  isBackground: boolean;
  settle: (release: (() => void) | null) => void;
}

export function createSlots(parallel: number): Slots {
  let free = parallel;
  let queue: Waiting[] = [];

  function next(): void {
    if (free === 0) return;
    const chosen = queue.find((one) => !one.isBackground) ?? queue[0];
    if (chosen === undefined) return;
    queue = queue.filter((one) => one !== chosen);
    free -= 1;
    chosen.settle(release);
  }

  function release(): void {
    free += 1;
    next();
  }

  /** Does nothing to a question that has had its turn. */
  function leave(waiting: Waiting): void {
    if (!queue.includes(waiting)) return;
    queue = queue.filter((one) => one !== waiting);
    waiting.settle(null);
  }

  return {
    take({ isBackground, signal }) {
      if (signal?.aborted === true) return Promise.resolve(null);
      return new Promise((resolve) => {
        const waiting: Waiting = { isBackground, settle: resolve };
        queue.push(waiting);
        signal?.addEventListener('abort', () => leave(waiting), { once: true });
        next();
      });
    },
  };
}

// ───────────────────────── asking again ─────────────────────────

/** Resolves after the time, or at once when the caller stops. */
export function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  if (signal?.aborted === true) return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    // The timer goes too, or it would hold a worker that has nothing left to do.
    signal?.addEventListener('abort', () => resolve(clearTimeout(timer)), { once: true });
  });
}

export interface Patience {
  policy: BackoffPolicy;
  ask: () => Promise<AskResult>;
  /** false as soon as a word reached the screen: a second answer would be written behind the first. */
  canRepeat: () => boolean;
  sleep: typeof sleep;
  /** 0 to 1. */
  random: () => number;
  signal: AbortSignal | undefined;
}

const STOPPED: AskResult = { ok: false, problem: 'stopped', usage: NO_USAGE, retryAfterMs: null, mayHaveRun: false };

export async function askPatiently({ policy, ask, canRepeat, random, signal, ...clock }: Patience): Promise<AskResult> {
  // What may have run is never asked again by itself: it may be on the bill already.
  const isWorthIt = (result: AskResult): boolean => !result.ok && !result.mayHaveRun && canRepeat() && policy.retryOn.includes(result.problem);
  const waitOf = (result: AskResult, attempt: number): number => waitBefore(policy, { attempt, retryAfterMs: result.ok ? null : result.retryAfterMs, random: random() });

  let result = await ask();
  for (let attempt = 2; attempt <= policy.tries && isWorthIt(result); attempt += 1) {
    await clock.sleep(waitOf(result, attempt), signal);
    if (signal?.aborted === true) return STOPPED;
    result = await ask();
  }
  if (result.ok || !isWorthIt(result)) return result;
  return { ...result, retryAfterMs: waitOf(result, policy.tries + 1) };
}

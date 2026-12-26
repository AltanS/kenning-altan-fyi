import type { Translator } from '#app/lib/ai/contracts';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import type { Direction } from '#app/lib/page/pair';
import { reportError } from '#app/lib/report-error';

/** What a tap on "get it" came to, when the engine is not here after it. */
export type GetOutcome = 'tap-again' | 'failed' | 'offline';

/** The browser starts its own download only in a tap, and it can want one more. That is no fault. */
export function wantsTap(cause: unknown): boolean {
  return cause instanceof EngineError && cause.reason === 'needs-tap';
}

export interface GetPairInput {
  translator: Pick<Translator, 'prepare' | 'status'>;
  direction: Direction;
  isOnline: boolean;
  onProgress: (progress: number) => void;
}

/** Gets the engine of one direction. Call it inside the tap: nothing is awaited before `prepare`. */
export async function getPair({
  translator,
  direction: { from, to },
  isOnline,
  onProgress,
}: GetPairInput): Promise<'here' | GetOutcome> {
  if (!isOnline) return 'offline';
  try {
    await translator.prepare(from, to, { onProgress });
  } catch (cause) {
    if (wantsTap(cause)) return 'tap-again';
    reportError(cause, { operation: 'get-pair' });
    return 'failed';
  }
  const { state } = await translator.status(from, to);
  return state === 'ready' ? 'here' : 'tap-again';
}

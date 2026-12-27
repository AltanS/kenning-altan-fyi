/**
 * What Chrome's own models have in common, the Translator and the language model: one way to say whether a model is
 * there, and one way to make an object of it, which also downloads the model. Main thread only: no worker has them.
 */
import type { EngineStatus } from './contracts';
import { EngineError } from './translate/engine-error';

export interface MakeBuiltIn<Made> {
  /** Has to call `create` of the browser at once: Chrome wants a tap before it downloads a model. */
  make: (monitor: (monitor: ChromeDownloadMonitor) => void) => Promise<Made>;
  /** 0 to 1. */
  onProgress?: (progress: number) => void;
  wait: (ms: number) => Promise<void>;
}

const RETRIES = 2;
const RETRY_DELAY_MS = 300;

export async function makeBuiltIn<Made>(input: MakeBuiltIn<Made>, attempt = 0): Promise<Made> {
  const { make, onProgress, wait } = input;
  try {
    return await make((monitor) => monitor.addEventListener('downloadprogress', ({ loaded }) => onProgress?.(loaded)));
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    if (error.name === 'NotAllowedError') throw new EngineError('needs-tap', { cause: error });
    // Chrome can still be loading its list of languages at the first call.
    if (error.name !== 'NotSupportedError' || attempt >= RETRIES) throw error;
    await wait(RETRY_DELAY_MS);
    return makeBuiltIn(input, attempt + 1);
  }
}

/** A browser that cannot even answer has no model for us. */
export async function builtInStatus(availability: Promise<ChromeAvailability>): Promise<EngineStatus> {
  const answer = await availability.catch(() => 'unavailable' as const);
  if (answer === 'unavailable') return { state: 'unavailable' };
  return { state: answer === 'available' ? 'ready' : 'needs-download' };
}

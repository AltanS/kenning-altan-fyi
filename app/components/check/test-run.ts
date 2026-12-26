/**
 * The translation test: twelve sentences, one at a time. What is installed
 * answers at once, so a pair is only got ready first when nothing answers yet, or
 * when the reader asked for the better translator.
 */
import type { EngineOffer, EngineReason, TranslationEngineId, Translator } from '#app/lib/ai/contracts';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { TranslatorNotReady } from '#app/lib/ai/translate/translator';
import type { TestTranslator } from './engines';
import type { Direction } from './pairs';

export interface TestedSentence {
  source: string;
  text: string;
  ms: number;
  engine: TranslationEngineId;
  /** A better translator than the one that answered this sentence. */
  offer: EngineOffer | null;
}

export interface TestInput extends Direction {
  translator: Pick<Translator, 'prepare' | 'translate'>;
  sentences: readonly string[];
  signal: AbortSignal;
  now: () => number;
  /** Call `prepare` before the first sentence. */
  getReady: boolean;
  /** 0 to 1 while the pair gets ready. */
  onProgress: (progress: number) => void;
  /** The time from the tap to the first answer, a download and a load included. */
  onFirstAnswer: (ms: number) => void;
  onSentence: (sentence: TestedSentence) => void;
}

/**
 * Call it straight from the tap: with `getReady`, `prepare` runs before the first
 * await, which is what lets the browser's own translator download its pack.
 */
export async function runTest(input: TestInput): Promise<void> {
  const { translator, from, to, sentences, signal, now, getReady, onProgress, onFirstAnswer, onSentence } = input;
  const started = now();
  if (getReady) await translator.prepare(from, to, { signal, onProgress });
  for (const [index, source] of sentences.entries()) {
    signal.throwIfAborted();
    const result = await translator.translate({ text: source, from, to, signal });
    if (index === 0) onFirstAnswer(now() - started);
    onSentence({ source, text: result.text, ms: result.ms, engine: result.engine, offer: result.offer ?? null });
  }
}

export type TestFailure = EngineReason | 'not-ready' | 'unknown';

export function failureOf(error: Error): TestFailure {
  if (error instanceof EngineError) return error.reason;
  if (error instanceof TranslatorNotReady) return error.status.reason ?? 'not-ready';
  return 'unknown';
}

export interface PairTestInput extends Omit<TestInput, 'translator'> {
  createTranslator: (options: { withBrowser: boolean }) => TestTranslator;
  onBrowserRefused: () => void;
}

/**
 * One test. When nothing is installed and the browser's translator asks for
 * another tap, a second one gets Kenning's ready and uses it alone: Chrome can ask
 * that for ever, and ours needs no tap. Call it straight from the tap, as `runTest`.
 */
export async function runPairTest(input: PairTestInput): Promise<void> {
  const first = input.createTranslator({ withBrowser: true });
  try {
    await runTest({ ...input, translator: first.translator });
    return;
  } catch (error) {
    if (!(error instanceof EngineError) || error.reason !== 'needs-tap') throw error;
  } finally {
    await first.release();
  }
  input.signal.throwIfAborted();
  input.onBrowserRefused();
  const second = input.createTranslator({ withBrowser: false });
  try {
    await runTest({ ...input, translator: second.translator, getReady: true });
  } finally {
    await second.release();
  }
}

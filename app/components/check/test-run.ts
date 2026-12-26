/** The translation test: get the pair ready, then twelve sentences, one at a time. */
import type { EngineReason, TranslationEngineId, Translator } from '#app/lib/ai/contracts';
import { EngineError } from '#app/lib/ai/translate/engine-error';
import { TranslatorNotReady } from '#app/lib/ai/translate/translator';
import type { TestTranslator } from './engines';
import type { Direction } from './pairs';

export interface TestedSentence {
  source: string;
  text: string;
  ms: number;
  engine: TranslationEngineId;
}

export interface TestInput extends Direction {
  translator: Pick<Translator, 'prepare' | 'translate'>;
  sentences: readonly string[];
  signal: AbortSignal;
  now: () => number;
  /** 0 to 1 while the pair gets ready. */
  onProgress: (progress: number) => void;
  /** How long the pair took to get ready, a download included. */
  onReady: (ms: number) => void;
  onSentence: (sentence: TestedSentence) => void;
}

/**
 * Call it straight from the tap: `prepare` runs before the first await, which
 * is what lets the browser's own translator download its pack.
 */
export async function runTest({ translator, from, to, sentences, signal, now, onProgress, onReady, onSentence }: TestInput): Promise<void> {
  const started = now();
  await translator.prepare(from, to, { signal, onProgress });
  onReady(now() - started);
  for (const source of sentences) {
    signal.throwIfAborted();
    const result = await translator.translate({ text: source, from, to, signal });
    onSentence({ source, text: result.text, ms: result.ms, engine: result.engine });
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
 * One test, and a second one with Kenning's translator alone when the browser's
 * asks for another tap. Chrome can ask that for ever, and ours needs no tap.
 * Call it straight from the tap, as `runTest`.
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
    await runTest({ ...input, translator: second.translator });
  } finally {
    await second.release();
  }
}

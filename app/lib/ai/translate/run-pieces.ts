/**
 * One text through one engine, one sentence at a time. An abort is honoured between two sentences, because an
 * aborted call inside an engine blocks the next one (design 6.2).
 */
import type { TranslationEngineId } from '#app/lib/ai/contracts';
import type { Lang } from '#app/lib/lang';
import { forEngine, fromEngine, pieces } from './segment';

export interface PieceResult {
  text: string;
  /** The English middle step of this piece. */
  pivot: string | null;
}

export interface SentenceCache {
  get(key: string): PieceResult | undefined;
  set(key: string, result: PieceResult): void;
}

export const CACHE_SIZE = 200;

/** Least recently used goes first. A Map keeps the order of insertion, so a read inserts again. */
export function createSentenceCache(size = CACHE_SIZE): SentenceCache {
  const entries = new Map<string, PieceResult>();
  const set = (key: string, result: PieceResult): void => {
    entries.delete(key);
    entries.set(key, result);
    const [oldest] = entries.keys();
    if (entries.size > size && oldest !== undefined) entries.delete(oldest);
  };
  return {
    get(key) {
      const found = entries.get(key);
      if (found !== undefined) set(key, found);
      return found;
    },
    set,
  };
}

/** One cache for the page. The engine is part of the key. */
export const sentenceCache = createSentenceCache();

export interface PieceRun {
  engine: TranslationEngineId;
  text: string;
  from: Lang;
  to: Lang;
  signal?: AbortSignal;
  onPart?: (textSoFar: string) => void;
  cache: SentenceCache;
  translatePiece(text: string): Promise<PieceResult>;
}

async function translateOne(run: PieceRun, piece: string): Promise<PieceResult> {
  const key = JSON.stringify([run.engine, run.from, run.to, piece]);
  const known = run.cache.get(key);
  if (known !== undefined) return known;
  const prepared = forEngine(piece, run.from);
  const answer = await run.translatePiece(prepared.text);
  const result: PieceResult = {
    text: fromEngine(answer.text, prepared, run.to),
    pivot: answer.pivot === null ? null : fromEngine(answer.pivot, prepared, 'en'),
  };
  run.cache.set(key, result);
  return result;
}

export async function runPieces(run: PieceRun): Promise<PieceResult> {
  let text = '';
  let pivot = '';
  let hasPivot = false;
  for (const piece of pieces(run.text, run.from)) {
    run.signal?.throwIfAborted();
    if (piece.kind === 'keep') {
      text += piece.text;
      pivot += piece.text;
      continue;
    }
    const result = await translateOne(run, piece.text);
    // A text that was replaced while this sentence ran must not reach the screen.
    run.signal?.throwIfAborted();
    hasPivot ||= result.pivot !== null;
    text += result.text;
    pivot += result.pivot ?? '';
    run.onPart?.(text);
  }
  return { text, pivot: hasPivot ? pivot : null };
}

/** The adapter for Chrome's own Translator (design 6.2). Main thread only. */
import { builtInStatus, makeBuiltIn } from '#app/lib/ai/built-in';
import type { EngineStatus, TranslationEngine } from '#app/lib/ai/contracts';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import { abortable } from './abortable';
import { runPieces, sentenceCache, type SentenceCache } from './run-pieces';

export interface BrowserEngineEnv {
  /** null where the browser has no Translator. */
  api(): ChromeTranslatorApi | null;
  wait(ms: number): Promise<void>;
  cache?: SentenceCache;
}

export function browserTranslatorEnv(): BrowserEngineEnv {
  return {
    api: () => ('Translator' in globalThis ? Translator : null),
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

export function createBrowserEngine(env: BrowserEngineEnv): TranslationEngine {
  const cache = env.cache ?? sentenceCache;
  const held = new Map<PairKey, ChromeTranslatorObject>();
  const preparing = new Map<PairKey, number>();

  async function create(
    api: ChromeTranslatorApi,
    { from, to, onProgress }: { from: Lang; to: Lang; onProgress?: (progress: number) => void },
  ): Promise<ChromeTranslatorObject> {
    const key = pairKey(from, to);
    const made = await makeBuiltIn({
      make: (monitor) => api.create({ sourceLanguage: from, targetLanguage: to, monitor }),
      onProgress: (progress) => {
        if (preparing.has(key)) preparing.set(key, progress);
        onProgress?.(progress);
      },
      wait: env.wait,
    });
    held.set(key, made);
    return made;
  }

  async function status(from: Lang, to: Lang): Promise<EngineStatus> {
    const api = env.api();
    if (api === null) return { state: 'unavailable' };
    const key = pairKey(from, to);
    if (held.has(key)) return { state: 'ready' };
    const progress = preparing.get(key);
    if (progress !== undefined) return { state: 'downloading', progress };
    return builtInStatus(api.availability({ sourceLanguage: from, targetLanguage: to }));
  }

  async function obtain(from: Lang, to: Lang): Promise<ChromeTranslatorObject> {
    const made = held.get(pairKey(from, to));
    if (made !== undefined) return made;
    const api = env.api();
    if (api === null || (await status(from, to)).state !== 'ready') {
      throw new Error(`The browser translator is not ready for ${from} to ${to}`);
    }
    return create(api, { from, to });
  }

  /** Out of the map first: nothing may get this object again, also when Chrome cannot destroy it. */
  function discard(key: PairKey, translator: ChromeTranslatorObject): void {
    if (held.get(key) === translator) held.delete(key);
    try {
      translator.destroy();
    } catch {
      // It is broken already, and nobody holds it now.
    }
  }

  async function translateWithHeld(text: string, from: Lang, to: Lang): Promise<string> {
    const translator = await obtain(from, to);
    try {
      return await translator.translate(text);
    } catch (error) {
      discard(pairKey(from, to), translator);
      throw error;
    }
  }

  /**
   * An object that failed once can fail for ever ("UnknownError"), so any failure throws it away and a new one
   * tries. A new one takes some ten milliseconds. When that fails too, the caller goes to another engine.
   */
  async function translatePiece(text: string, from: Lang, to: Lang): Promise<string> {
    try {
      return await translateWithHeld(text, from, to);
    } catch {
      return translateWithHeld(text, from, to);
    }
  }

  return {
    id: 'browser',
    status,
    prepare(from, to, opts = {}) {
      const api = env.api();
      if (api === null) return Promise.reject(new Error('This browser has no Translator'));
      const key = pairKey(from, to);
      if (held.has(key)) return Promise.resolve();
      preparing.set(key, 0);
      const made = create(api, { from, to, onProgress: opts.onProgress }).finally(() => preparing.delete(key));
      return abortable(made, opts.signal).then(() => undefined);
    },
    async translate({ text, from, to, signal, onPart }) {
      const started = performance.now();
      const result = await runPieces({
        engine: 'browser',
        text,
        from,
        to,
        signal,
        onPart,
        cache,
        translatePiece: async (piece) => ({ text: await translatePiece(piece, from, to), pivot: null }),
      });
      return {
        text: result.text,
        engine: 'browser',
        role: 'first',
        weak: false,
        pivot: null,
        registerUnknown: false,
        ms: performance.now() - started,
      };
    },
    async release() {
      for (const translator of held.values()) translator.destroy();
      held.clear();
    },
  };
}

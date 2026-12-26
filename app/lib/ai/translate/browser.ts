/** The adapter for Chrome's own Translator (design 6.2). Main thread only. */
import type { EngineStatus, TranslationEngine } from '#app/lib/ai/contracts';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import { abortable } from './abortable';
import { EngineError } from './engine-error';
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

const RETRIES = 2;
const RETRY_DELAY_MS = 300;

export function createBrowserEngine(env: BrowserEngineEnv): TranslationEngine {
  const cache = env.cache ?? sentenceCache;
  const held = new Map<PairKey, ChromeTranslatorObject>();
  const preparing = new Map<PairKey, number>();

  /** Calls `create` before the first await: Chrome only downloads inside the tap. */
  async function create(
    api: ChromeTranslatorApi,
    wanted: { from: Lang; to: Lang; onProgress?: (progress: number) => void },
    attempt = 0,
  ): Promise<ChromeTranslatorObject> {
    const { from, to, onProgress } = wanted;
    const key = pairKey(from, to);
    try {
      const made = await api.create({
        sourceLanguage: from,
        targetLanguage: to,
        monitor: (monitor) =>
          monitor.addEventListener('downloadprogress', ({ loaded }) => {
            if (preparing.has(key)) preparing.set(key, loaded);
            onProgress?.(loaded);
          }),
      });
      held.set(key, made);
      return made;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (error.name === 'NotAllowedError') throw new EngineError('needs-tap', { cause: error });
      // Chrome can still be loading its list of languages at the first call.
      if (error.name !== 'NotSupportedError' || attempt >= RETRIES) throw error;
      await env.wait(RETRY_DELAY_MS);
      return create(api, wanted, attempt + 1);
    }
  }

  async function status(from: Lang, to: Lang): Promise<EngineStatus> {
    const api = env.api();
    if (api === null) return { state: 'unavailable' };
    const key = pairKey(from, to);
    if (held.has(key)) return { state: 'ready' };
    const progress = preparing.get(key);
    if (progress !== undefined) return { state: 'downloading', progress };
    // A browser that cannot even answer has no engine for us.
    const availability = await api
      .availability({ sourceLanguage: from, targetLanguage: to })
      .catch(() => 'unavailable' as const);
    if (availability === 'unavailable') return { state: 'unavailable' };
    return { state: availability === 'available' ? 'ready' : 'needs-download' };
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

  async function translatePiece(text: string, from: Lang, to: Lang): Promise<string> {
    const translator = await obtain(from, to);
    try {
      return await translator.translate(text);
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'InvalidStateError') throw error;
      // Chrome destroyed the object behind our back. A new one takes some ten milliseconds.
      if (held.get(pairKey(from, to)) === translator) held.delete(pairKey(from, to));
      return (await obtain(from, to)).translate(text);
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

/** The adapter for our own CPU engine (design 6.3). Lives in the page, the work runs in one worker. */
import type { TranslationEngine } from '#app/lib/ai/contracts';
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackFile } from '#app/lib/packs/manifest';
import { createBergamotClient, type BergamotWorker, type Timers } from './bergamot-client';
import {
  ENGINE_PACK,
  bergamotStatus,
  mtPackId,
  packBytes,
  packIds,
  packStates,
  reasonOf,
  routeOf,
} from './bergamot-packs';
import type { BergamotJob } from './bergamot-protocol';
import { EngineError } from './engine-error';
import { runPieces, sentenceCache, type SentenceCache } from './run-pieces';

export interface BergamotEngineEnv {
  packs: DevicePacks;
  spawn: () => BergamotWorker;
  /** A question and not a value: the page makes the engine before it knows the device. */
  mobile: () => Promise<boolean>;
  cache?: SentenceCache;
  timers?: Timers;
  /** Calls `listener` each time the page is hidden. */
  onHidden?: (listener: () => void) => void;
}

/**
 * How much memory the engines may hold together. A phone ends a page that holds much, and then the reader loses more
 * than the second or so that loading a direction again takes. One direction takes 134 to 206 million bytes and a
 * route of two takes 261 to 304 (measured). So every route fits on a phone, and en to tr stays beside tr to en.
 */
const MAX_BYTES = { mobile: 310_000_000, laptop: 700_000_000 };

const TEST_SENTENCES = { en: 'Hello.', de: 'Hallo.', tr: 'Merhaba.', es: 'Hola.' } satisfies Record<Lang, string>;

/** The English step speaks to a person, so du and Sie, sen and siz may be mixed up. */
const ADDRESSES_A_PERSON = /\b(?:you|your|please)\b|!/iu;

export function spawnBergamotWorker(): Worker {
  return new Worker(new URL('./bergamot.worker.ts', import.meta.url), { type: 'module' });
}

const browserTimers: Timers = {
  after(ms, task) {
    const timer = setTimeout(task, ms);
    return () => clearTimeout(timer);
  },
};

function onPageHidden(listener: () => void): void {
  if (!('document' in globalThis)) return;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') listener();
  });
}

function fileUrl(files: PackFile[], suffix: string): string {
  const found = files.find((file) => file.url.endsWith(suffix));
  if (found === undefined) throw new Error(`The pack has no ${suffix} file`);
  return found.url;
}

export function createBergamotEngine(env: BergamotEngineEnv): TranslationEngine {
  const { packs, mobile } = env;
  const cache = env.cache ?? sentenceCache;
  const client = createBergamotClient({ spawn: env.spawn, timers: env.timers ?? browserTimers });
  const preparing = new Map<PairKey, number>();
  (env.onHidden ?? onPageHidden)(() => {
    // A phone ends a hidden page that holds much memory, and then the text on the screen is gone.
    void mobile().then((isMobile) => isMobile && client.release());
  });

  async function installedFiles(id: string): Promise<PackFile[]> {
    const entry = await packs.installed(id);
    if (entry === null) throw new Error(`The pack ${id} is not on this device`);
    return entry.files;
  }

  async function jobFor(from: Lang, to: Lang): Promise<Omit<BergamotJob, 'text'>> {
    const engineFiles = await installedFiles(ENGINE_PACK);
    const route = await Promise.all(
      routeOf(from, to).map(async ({ direction, from: source, to: target }) => {
        const files = await installedFiles(mtPackId({ direction, from: source, to: target }));
        return {
          direction,
          from: source,
          to: target,
          model: fileUrl(files, '.model.gz'),
          lex: fileUrl(files, '.lex.gz'),
          vocab: fileUrl(files, '.vocab.gz'),
        };
      }),
    );
    const maxBytes = (await mobile()) ? MAX_BYTES.mobile : MAX_BYTES.laptop;
    return { wasmUrl: fileUrl(engineFiles, '.wasm'), maxBytes, route };
  }

  async function download(
    from: Lang,
    to: Lang,
    opts: { signal?: AbortSignal; onProgress: (progress: number) => void },
  ): Promise<void> {
    const found = await packStates(packs, packIds(from, to));
    const missing = found.filter((pack) => pack.state.state !== 'ready').map((pack) => pack.id);
    if (missing.length === 0) return;
    const manifest = await packs.listed();
    if (manifest === null) throw new EngineError('network');
    const sizes = missing.map((id) => ({ id, bytes: packBytes(manifest, id) ?? 0 }));
    const total = sizes.reduce((sum, pack) => sum + pack.bytes, 0);
    let done = 0;
    for (const { id, bytes } of sizes) {
      opts.signal?.throwIfAborted();
      try {
        await packs.download(id, {
          signal: opts.signal,
          onProgress: (received, all) => {
            // The packs that this one requires are in `received` and in `all`, and `done` has them already.
            const own = Math.max(0, received - (all - bytes));
            opts.onProgress(total === 0 ? 0 : (done + own) / total);
          },
        });
      } catch (error) {
        opts.signal?.throwIfAborted();
        const reason = reasonOf(await packs.state(id));
        if (reason === null) throw error;
        throw new EngineError(reason, { cause: error });
      }
      done += bytes;
    }
  }

  return {
    id: 'bergamot',
    async status(from, to) {
      const progress = preparing.get(pairKey(from, to));
      if (progress !== undefined) return { state: 'downloading', progress };
      return bergamotStatus(packs, from, to);
    },
    async prepare(from, to, opts = {}) {
      const key = pairKey(from, to);
      const report = (progress: number): void => {
        preparing.set(key, progress);
        opts.onProgress?.(progress);
      };
      preparing.set(key, 0);
      try {
        await download(from, to, { signal: opts.signal, onProgress: report });
        opts.signal?.throwIfAborted();
        // One real sentence proves that the files load and the engine runs.
        const proof = await client.run({ ...(await jobFor(from, to)), text: TEST_SENTENCES[from] });
        if (proof.text.trim() === '') throw new Error('The engine gave an empty test translation');
        opts.onProgress?.(1);
      } finally {
        preparing.delete(key);
      }
    },
    async translate({ text, from, to, signal, onPart }) {
      const started = performance.now();
      const job = await jobFor(from, to);
      const result = await runPieces({
        engine: 'bergamot',
        text,
        from,
        to,
        signal,
        onPart,
        cache,
        translatePiece: async (piece) => {
          const answer = await client.run({ ...job, text: piece });
          return { text: answer.text, pivot: answer.via };
        },
      });
      return {
        text: result.text,
        engine: 'bergamot',
        role: 'first',
        weak: false,
        pivot: result.pivot === null ? null : { via: 'en', text: result.pivot },
        registerUnknown: result.pivot !== null && ADDRESSES_A_PERSON.test(result.pivot),
        ms: performance.now() - started,
      };
    },
    async release() {
      client.release();
    },
  };
}

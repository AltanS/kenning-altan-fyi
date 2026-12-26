/**
 * The language model as the features see it: one per tab. It owns the queue, the timers and the restarts.
 * It downloads nothing.
 */
import type { EngineReason, EngineStatus, GenerateRequest, GenerateResult, LanguageModel } from '#app/lib/ai/contracts';
import { ModelError } from '#app/lib/ai/lm/errors';
import { createSession, type LmWorker, type Session } from '#app/lib/ai/lm/session';
import type { ModelFiles } from '#app/lib/ai/lm/protocol';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackFailure, PackState } from '#app/lib/packs/manifest';
import { fileNameOf } from '#app/lib/packs/read';

export { ModelError };
export type { LmWorker };

/** A background request (the second translation) waits behind every request of a tap. */
export interface ModelRequest extends GenerateRequest {
  background?: boolean;
}

export type ModelRuntime = LanguageModel['runtime'];

export const MODEL_PACKS = {
  litert: { model: 'lm-gemma-4-e4b-web', engine: 'engine-litert', wasmEnding: '.js' },
  wllama: { model: 'lm-gemma-4-e4b-gguf', engine: 'engine-wllama', wasmEnding: '.wasm' },
} as const satisfies Record<ModelRuntime, { model: string; engine: string; wasmEnding: string }>;

/** The gate file is keyed on this, and a screen needs it before the download. A test holds it to the pack names. */
export const MODEL_IDS = {
  litert: 'gemma-4-E4B-it-web@3904d826',
  wllama: 'gemma-4-E4B-it-qat-UD-Q4_K_XL@df0fd4ee',
} as const satisfies Record<ModelRuntime, string>;

/** `/packs/name.hash.ending` gives `name@hash`. */
export function modelIdOf(url: string): string {
  const parts = fileNameOf(url).split('.');
  return `${parts.slice(0, -2).join('.')}@${parts.at(-2)}`;
}

export interface Clock {
  now(): number;
  /** Returns the function that cancels the timer. */
  after(ms: number, run: () => void): () => void;
}

export interface PageVisibility {
  isHidden(): boolean;
  onChange(listener: () => void): void;
}

export interface LanguageModelDeps {
  packs: DevicePacks;
  runtime: ModelRuntime;
  spawn: () => LmWorker;
  /** A talk passes 15 minutes. */
  idleMs?: number;
  clock?: Clock;
  page?: PageVisibility;
}

const IDLE_MS = 5 * 60_000;
const HIDDEN_MS = 60_000;
const FAILURE_WINDOW_MS = 10 * 60_000;
const FAILURES_TO_GIVE_UP = 2;
/** These say that the device or the tab cannot run the model now. Nothing broke. */
const NOT_A_BREAKDOWN = new Set<EngineReason | null>(['other-tab', 'not-isolated', 'evicted']);

const browserClock: Clock = {
  now: () => Date.now(),
  after(ms, run) {
    const timer = setTimeout(run, ms);
    return () => clearTimeout(timer);
  },
};

const browserPage: PageVisibility = {
  isHidden: () => document.visibilityState === 'hidden',
  onChange: (listener) => document.addEventListener('visibilitychange', listener),
};

/** A cancelled download has no entry: the pack is simply still to get. */
const PACK_REASONS = new Map<PackFailure, EngineReason>([
  ['network', 'network'],
  ['hash', 'hash'],
  ['no-room', 'no-room'],
  ['evicted', 'evicted'],
]);

interface Job {
  request: ModelRequest;
  resolve: (result: GenerateResult) => void;
  reject: (error: Error) => void;
  text: string;
  isSettled: boolean;
  abort: (() => void) | null;
}

interface Running {
  session: Session;
  ready: Promise<void>;
  isReady: boolean;
  /** true when the worker failed by itself, not when the client ended it. */
  isBroken: boolean;
  listeners: Set<(progress: number) => void>;
}

function settle(job: Job, outcome: GenerateResult | Error): void {
  if (job.isSettled) return;
  job.isSettled = true;
  if (outcome instanceof Error) {
    job.reject(outcome);
    return;
  }
  job.resolve(outcome);
}

const nothing = () => {};

function abortedResult(text: string): GenerateResult {
  return { text, finish: 'abort', stats: { ttftMs: 0, tokens: 0, tps: 0 } };
}

export function createLanguageModel(deps: LanguageModelDeps): LanguageModel {
  const { packs, runtime, spawn, idleMs = IDLE_MS, clock = browserClock, page = browserPage } = deps;
  const names = MODEL_PACKS[runtime];
  const waiting: Job[] = [];
  let active: Job | null = null;
  let current: Running | null = null;
  let loadFailure: ModelError | null = null;
  let failures: number[] = [];
  let isOff = false;
  let isUnloadDue = false;
  let cancelIdle = nothing;
  let cancelHidden = nothing;

  function drop(error: ModelError): void {
    cancelIdle();
    isUnloadDue = false;
    const ended = current;
    current = null;
    ended?.session.end(error);
  }

  function recordBreakdown(running: Running, error: ModelError): void {
    running.isBroken = true;
    if (current === running) current = null;
    if (NOT_A_BREAKDOWN.has(error.reason)) return;
    const now = clock.now();
    failures = [...failures.filter((time) => now - time < FAILURE_WINDOW_MS), now];
    if (failures.length < FAILURES_TO_GIVE_UP) return;
    isOff = true;
    loadFailure = error;
  }

  async function installedFiles(): Promise<ModelFiles> {
    const [model, engine] = await Promise.all([packs.installed(names.model), packs.installed(names.engine)]);
    const modelUrl = model?.files[0]?.url;
    const wasmUrl = engine?.files.find((file) => file.url.endsWith(names.wasmEnding))?.url;
    if (modelUrl === undefined || wasmUrl === undefined) {
      throw new ModelError(null, 'The model is not on this device.');
    }
    // Another file under the same id would be judged by the gate entries of the old one.
    if (modelIdOf(modelUrl) !== MODEL_IDS[runtime]) {
      throw new ModelError('hash', `The model file ${modelUrl} is not ${MODEL_IDS[runtime]}.`);
    }
    return { wasmUrl, modelUrl };
  }

  async function loadInto(running: Running): Promise<void> {
    try {
      const files = await installedFiles();
      await running.session.load(files, (progress) => running.listeners.forEach((listener) => listener(progress)));
      running.isReady = true;
      loadFailure = null;
    } catch (error) {
      const failure =
        error instanceof ModelError ? error : new ModelError(null, error instanceof Error ? error.message : 'load');
      // A missing pack or an unload is no failed load: the status says what the packs say.
      if (failure.reason !== null || running.isBroken) loadFailure = failure;
      running.session.end(failure);
      if (current === running) current = null;
      throw failure;
    }
  }

  function start(): Running {
    const session = createSession(spawn(), (error) => recordBreakdown(running, error));
    const running: Running = {
      session,
      listeners: new Set(),
      isReady: false,
      isBroken: false,
      ready: Promise.resolve(),
    };
    running.ready = loadInto(running);
    return running;
  }

  function ensureLoaded(): Running {
    if (isOff) throw new ModelError(loadFailure?.reason ?? null, 'The model broke twice and stays off.');
    if (current !== null) return current;
    loadFailure = null;
    current = start();
    return current;
  }

  function armIdle(): void {
    cancelIdle();
    if (current === null || active !== null || waiting.length > 0) return;
    cancelIdle = clock.after(idleMs, () => drop(new ModelError(null, 'Unloaded after a pause.')));
  }

  async function run(job: Job): Promise<void> {
    const { request } = job;
    const running = ensureLoaded();
    await running.ready;
    if (job.isSettled) return;
    const call = running.session.generate(
      {
        system: request.system,
        messages: request.messages,
        maxTokens: request.maxTokens,
        temperature: request.temperature ?? 0,
      },
      (chunk) => {
        job.text += chunk;
        request.onToken?.(chunk);
      },
    );
    job.abort = call.abort;
    settle(job, await call.done);
  }

  function pump(): void {
    if (active !== null || page.isHidden()) return;
    const job = waiting.shift();
    if (job === undefined) {
      armIdle();
      return;
    }
    cancelIdle();
    active = job;
    run(job)
      .catch((error: Error) => settle(job, error))
      .finally(() => {
        if (active !== job) return;
        active = null;
        if (isUnloadDue) drop(new ModelError(null, 'Unloaded while the page was hidden.'));
        pump();
      });
  }

  /** A tap goes before the first background request that waits. */
  function enqueue(job: Job): void {
    const firstBackground = waiting.findIndex((other) => other.request.background === true);
    if (job.request.background === true || firstBackground === -1) {
      waiting.push(job);
      return;
    }
    waiting.splice(firstBackground, 0, job);
  }

  function abort(job: Job): void {
    const place = waiting.indexOf(job);
    if (place !== -1) waiting.splice(place, 1);
    // The running one answers itself, with the text it has.
    if (job === active && job.abort !== null) {
      job.abort();
      return;
    }
    settle(job, abortedResult(job.text));
  }

  page.onChange(() => {
    cancelHidden();
    if (!page.isHidden()) {
      isUnloadDue = false;
      pump();
      return;
    }
    cancelHidden = clock.after(HIDDEN_MS, () => {
      if (active !== null) {
        isUnloadDue = true;
        return;
      }
      drop(new ModelError(null, 'Unloaded while the page was hidden.'));
    });
  });

  async function missingBytes(ids: string[]): Promise<number | undefined> {
    // With no network there is no list, and the status is still right without a size.
    const manifest = await packs.listed();
    if (manifest === null) return undefined;
    const files = manifest.packs.filter((pack) => ids.includes(pack.id)).flatMap((pack) => pack.files);
    return files.reduce((sum, file) => sum + file.bytes, 0);
  }

  async function packStatus(states: { id: string; state: PackState }[]): Promise<EngineStatus | null> {
    const missing = states.filter((pack) => pack.state.state !== 'ready');
    const first = missing[0]?.state;
    if (first === undefined) return null;
    if (first.state === 'downloading') return { state: 'downloading', progress: first.received / first.total };
    if (first.state === 'other-tab') return { state: 'downloading', reason: 'other-tab' };
    const bytes = await missingBytes(missing.map((pack) => pack.id));
    const reason = first.state === 'failed' ? PACK_REASONS.get(first.failure) : undefined;
    if (reason === undefined) return { state: 'needs-download', bytes };
    return { state: 'failed', reason, bytes };
  }

  return {
    modelId: MODEL_IDS[runtime],
    runtime,
    async status() {
      if (isOff) return { state: 'failed', reason: loadFailure?.reason ?? undefined };
      const states = await Promise.all(
        [names.model, names.engine].map(async (id) => ({ id, state: await packs.state(id) })),
      );
      const fromPacks = await packStatus(states);
      if (fromPacks !== null) return fromPacks;
      if (loadFailure !== null) return { state: 'failed', reason: loadFailure.reason ?? undefined };
      return { state: 'ready' };
    },
    async load(opts) {
      opts?.signal?.throwIfAborted();
      const running = ensureLoaded();
      const listener = opts?.onProgress;
      if (listener) running.listeners.add(listener);
      cancelIdle();
      let giveUp: (reason: Error) => void = nothing;
      const aborted = new Promise<never>((_, reject) => {
        giveUp = reject;
      });
      const onAbort = () => {
        giveUp(opts?.signal?.reason);
        // Nobody else waits for this load, so its memory goes back.
        if (current === running && !running.isReady && active === null && waiting.length === 0) {
          drop(new ModelError(null, 'The load was aborted.'));
        }
      };
      opts?.signal?.addEventListener('abort', onAbort, { once: true });
      try {
        await Promise.race([running.ready, aborted]);
        armIdle();
      } finally {
        opts?.signal?.removeEventListener('abort', onAbort);
        if (listener) running.listeners.delete(listener);
      }
    },
    generate(request: ModelRequest) {
      return new Promise<GenerateResult>((resolve, reject) => {
        const job: Job = { request, resolve, reject, text: '', isSettled: false, abort: null };
        const { signal } = request;
        if (signal?.aborted) {
          settle(job, abortedResult(''));
          return;
        }
        signal?.addEventListener('abort', () => abort(job), { once: true });
        enqueue(job);
        pump();
      });
    },
    async unload() {
      for (const job of waiting.splice(0)) settle(job, abortedResult(''));
      if (active !== null) settle(active, abortedResult(active.text));
      active = null;
      drop(new ModelError(null, 'Unloaded.'));
    },
  };
}

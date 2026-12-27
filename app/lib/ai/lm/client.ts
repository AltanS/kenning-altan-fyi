/**
 * The language models of this device as the page sees them: one engine per tab, for every file of device-models.ts.
 * It owns the queue, the timers and the restarts. ONE FILE IS IN MEMORY: a question to another file, or one that
 * needs a longer window, ends the worker and starts a new one. It downloads nothing.
 */
import type { EngineReason, EngineStatus, GenerateRequest, GenerateResult, LanguageModel } from '#app/lib/ai/contracts';
import { DEVICE_RULES, modelIdOf, windowFor, type DeviceModel, type DeviceRuntime } from '#app/lib/ai/lm/device-models';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { ModelFiles } from '#app/lib/ai/lm/protocol';
import { createSession, type LmWorker, type Session } from '#app/lib/ai/lm/session';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackFailure, PackState } from '#app/lib/packs/manifest';
import { fileNameOf } from '#app/lib/packs/read';

export { ModelError };
export type { LmWorker };

export interface ModelRequest extends GenerateRequest {
  /** It waits behind every request of a tap: a course, or the second translation. */
  background?: boolean;
  /** How long the model stays in memory after it. A talk needs more than the usual five minutes. */
  idleMs?: number;
  /** The tokens of the question, as well as the caller can guess them. Left out: it fits the short window. */
  inputTokens?: number;
}

/** What the engine of a runtime loads first. */
const WASM_ENDING = { litert: '.js', wllama: '.wasm' } as const satisfies Record<DeviceRuntime, string>;

/** `/packs/name.hash.ending` gives `name@hash`, the same id that modelIdOf() gives for its row. */
export function idOfUrl(url: string): string {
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

/** The files that broke twice on this device. A tap in Settings takes one off the list again. */
export interface StoppedFiles {
  list: () => Promise<readonly string[]>;
  add: (packId: string) => Promise<void>;
}

export interface DeviceEngineDeps {
  packs: DevicePacks;
  spawn: Readonly<Record<DeviceRuntime, () => LmWorker>>;
  clock?: Clock;
  page?: PageVisibility;
}

export interface DeviceEngine {
  /** One file as a model. Every file shares the queue and the memory with the others. */
  of: (file: DeviceModel) => LanguageModel & { generate: (request: ModelRequest) => Promise<GenerateResult> };
  /** The longest window here. Less than the file carries after the long one broke twice on this page. */
  mostTokens: (file: DeviceModel) => number;
  /** Where the stopped files are kept from now on. Without it only this page knows of them. */
  keepStopped: (files: StoppedFiles) => void;
  unload: () => Promise<void>;
}

const FAILURE_WINDOW_MS = 10 * 60_000;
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

/** One thing that somebody waits for: an answer, or only that the model is in memory. */
interface Task {
  file: DeviceModel;
  contextTokens: number;
  isBackground: boolean;
  idleMs: number;
  /** The model is in memory now. */
  run: (session: Session) => Promise<void>;
  fail: (error: Error) => void;
  /** It ends with what it has. */
  leave: () => void;
  onProgress?: ((progress: number) => void) | undefined;
  isOver: boolean;
}

interface Running {
  file: DeviceModel;
  contextTokens: number;
  session: Session;
  ready: Promise<void>;
  isReady: boolean;
  /** true when the worker failed by itself, not when the client ended it. */
  isBroken: boolean;
}

const nothing = () => {};

function abortedResult(text: string): GenerateResult {
  return { text, finish: 'abort', stats: { ttftMs: 0, tokens: 0, tps: 0 } };
}

function pageOnly(): StoppedFiles {
  const packIds = new Set<string>();
  return { list: () => Promise.resolve([...packIds]), add: (packId) => Promise.resolve(void packIds.add(packId)) };
}

export function createDeviceEngine(deps: DeviceEngineDeps): DeviceEngine {
  const { packs, spawn, clock = browserClock, page = browserPage } = deps;
  const waiting: Task[] = [];
  /** By pack id: why the last load failed. */
  const loadFailures = new Map<string, ModelError>();
  /** By pack id and window: when it broke. */
  const breakdowns = new Map<string, number[]>();
  /** The pack ids whose long window broke twice. The file itself is good. */
  const isShortOnly = new Set<string>();
  const models = new Map<string, ReturnType<DeviceEngine['of']>>();
  let stopped = pageOnly();
  /** The last write to the list. The next start waits for it, and hears of it when it failed. */
  let stopping: Promise<void> = Promise.resolve();
  let active: Task | null = null;
  let current: Running | null = null;
  let isUnloadDue = false;
  let keepUntil = 0;
  let cancelIdle = nothing;
  let cancelHidden = nothing;

  const mostTokens = (file: DeviceModel): number => (isShortOnly.has(file.packId) ? Math.min(DEVICE_RULES.shortTokens, file.mostTokens) : file.mostTokens);

  function drop(error: ModelError): void {
    cancelIdle();
    isUnloadDue = false;
    keepUntil = 0;
    const ended = current;
    current = null;
    ended?.session.end(error);
  }

  function recordBreakdown(running: Running, error: ModelError): void {
    const { packId } = running.file;
    running.isBroken = true;
    if (current === running) current = null;
    if (NOT_A_BREAKDOWN.has(error.reason)) return;
    const now = clock.now();
    const key = packId + ' ' + running.contextTokens;
    const times = [...(breakdowns.get(key) ?? []).filter((time) => now - time < FAILURE_WINDOW_MS), now];
    breakdowns.set(key, times);
    if (times.length < DEVICE_RULES.failuresToStop) return;
    // It starts at zero when somebody lets the file run again.
    breakdowns.delete(key);
    if (running.contextTokens > DEVICE_RULES.shortTokens) {
      isShortOnly.add(packId);
      return;
    }
    loadFailures.set(packId, error);
    stopping = stopped.add(packId);
    stopping.catch(nothing);
  }

  async function installedFiles(file: DeviceModel): Promise<ModelFiles> {
    const [model, engine] = await Promise.all([packs.installed(file.packId), packs.installed(file.enginePackId)]);
    const modelUrl = model?.files[0]?.url;
    const wasmUrl = engine?.files.find(({ url }) => url.endsWith(WASM_ENDING[file.runtime]))?.url;
    if (modelUrl === undefined || wasmUrl === undefined) {
      throw new ModelError(null, 'The model is not on this device.');
    }
    // Another file under the same id would get the test results of the old one.
    if (idOfUrl(modelUrl) !== modelIdOf(file)) {
      throw new ModelError('hash', `The model file ${modelUrl} is not ${modelIdOf(file)}.`);
    }
    return { wasmUrl, modelUrl };
  }

  function tellProgress(file: DeviceModel, progress: number): void {
    for (const task of [active, ...waiting]) if (task?.file === file) task.onProgress?.(progress);
  }

  async function loadInto(running: Running): Promise<void> {
    const { file, contextTokens, session } = running;
    try {
      const files = await installedFiles(file);
      await session.load({ ...files, contextTokens }, (progress) => tellProgress(file, progress));
      running.isReady = true;
      loadFailures.delete(file.packId);
    } catch (error) {
      const failure =
        error instanceof ModelError ? error : new ModelError(null, error instanceof Error ? error.message : 'load');
      // A missing pack or an unload is no failed load: the status says what the packs say.
      if (failure.reason !== null || running.isBroken) loadFailures.set(file.packId, failure);
      session.end(failure);
      if (current === running) current = null;
      throw failure;
    }
  }

  function start(file: DeviceModel, contextTokens: number): Running {
    const session = createSession(spawn[file.runtime](), (error) => recordBreakdown(running, error));
    const running: Running = { file, contextTokens, session, isReady: false, isBroken: false, ready: Promise.resolve() };
    loadFailures.delete(file.packId);
    running.ready = loadInto(running);
    return running;
  }

  /** The window that is open is good for every shorter question to the same file. */
  function ensureLoaded({ file, contextTokens }: Task): Running {
    if (current !== null && current.file === file && current.contextTokens >= contextTokens) return current;
    if (current !== null) drop(new ModelError(null, 'Another model, or a longer window, took its place.'));
    current = start(file, contextTokens);
    return current;
  }

  async function work(task: Task): Promise<void> {
    await stopping;
    const { packId } = task.file;
    if ((await stopped.list()).includes(packId)) {
      throw new ModelError(loadFailures.get(packId)?.reason ?? null, 'The model broke twice and stays off.');
    }
    // Nobody waits any more: an abort or an unload came while the list was read.
    if (task.isOver) return;
    const running = ensureLoaded(task);
    await running.ready;
    if (!task.isOver) await task.run(running.session);
  }

  function armIdle(): void {
    cancelIdle();
    if (current === null || active !== null || waiting.length > 0) return;
    cancelIdle = clock.after(Math.max(0, keepUntil - clock.now()), () => drop(new ModelError(null, 'Unloaded after a pause.')));
  }

  function pump(): void {
    if (active !== null || page.isHidden()) return;
    const task = waiting.shift();
    if (task === undefined) {
      armIdle();
      return;
    }
    cancelIdle();
    active = task;
    work(task)
      .catch(task.fail)
      .finally(() => {
        if (active !== task) return;
        active = null;
        keepUntil = Math.max(keepUntil, clock.now() + task.idleMs);
        if (isUnloadDue) drop(new ModelError(null, 'Unloaded while the page was hidden.'));
        pump();
      });
  }

  /** A tap goes before the first background task that waits. */
  function enqueue(task: Task): void {
    const firstBackground = waiting.findIndex((other) => other.isBackground);
    const place = task.isBackground || firstBackground === -1 ? waiting.length : firstBackground;
    waiting.splice(place, 0, task);
    pump();
  }

  function leave(task: Task): void {
    const place = waiting.indexOf(task);
    if (place !== -1) waiting.splice(place, 1);
    task.isOver = true;
    task.leave();
  }

  page.onChange(() => {
    cancelHidden();
    if (!page.isHidden()) {
      isUnloadDue = false;
      pump();
      return;
    }
    cancelHidden = clock.after(DEVICE_RULES.hiddenMs, () => {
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

  async function status({ packId, enginePackId }: DeviceModel): Promise<EngineStatus> {
    const failure = loadFailures.get(packId);
    if ((await stopped.list()).includes(packId)) return { state: 'failed', reason: failure?.reason ?? undefined };
    const states = await Promise.all([packId, enginePackId].map(async (id) => ({ id, state: await packs.state(id) })));
    const fromPacks = await packStatus(states);
    if (fromPacks !== null) return fromPacks;
    if (failure !== undefined) return { state: 'failed', reason: failure.reason ?? undefined };
    return { state: 'ready' };
  }

  function load(file: DeviceModel, { signal, onProgress }: NonNullable<Parameters<LanguageModel['load']>[0]>): Promise<void> {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const task: Task = {
        file,
        contextTokens: Math.min(DEVICE_RULES.shortTokens, file.mostTokens),
        isBackground: false,
        idleMs: DEVICE_RULES.idleMs,
        run: async () => resolve(),
        fail: reject,
        leave: () => reject(signal?.aborted === true ? signal.reason : new ModelError(null, 'Unloaded.')),
        onProgress,
        isOver: false,
      };
      signal?.addEventListener('abort', () => {
        const isAlone = active === task && waiting.length === 0;
        leave(task);
        // Nobody else waits for this load, so its memory goes back.
        if (isAlone && current?.isReady === false) drop(new ModelError(null, 'The load was aborted.'));
      }, { once: true });
      enqueue(task);
    });
  }

  function generate(file: DeviceModel, request: ModelRequest): Promise<GenerateResult> {
    const { signal, maxTokens, inputTokens = 0 } = request;
    return new Promise((resolve, reject) => {
      let text = '';
      let abort: (() => void) | null = null;
      const task: Task = {
        file,
        contextTokens: windowFor(inputTokens + maxTokens, mostTokens(file)),
        isBackground: request.background === true,
        idleMs: request.idleMs ?? DEVICE_RULES.idleMs,
        async run(session) {
          const job = { system: request.system, messages: request.messages, maxTokens, temperature: request.temperature ?? 0 };
          const call = session.generate(job, (chunk) => {
            text += chunk;
            request.onToken?.(chunk);
          });
          abort = call.abort;
          resolve(await call.done);
        },
        fail: reject,
        leave: () => resolve(abortedResult(text)),
        isOver: false,
      };
      if (signal?.aborted === true) {
        task.leave();
        return;
      }
      // The running one answers itself, with the text it has.
      signal?.addEventListener('abort', () => (abort === null ? leave(task) : abort()), { once: true });
      enqueue(task);
    });
  }

  async function unload(): Promise<void> {
    for (const task of [...waiting, ...(active === null ? [] : [active])]) leave(task);
    active = null;
    drop(new ModelError(null, 'Unloaded.'));
  }

  function modelOf(file: DeviceModel): ReturnType<DeviceEngine['of']> {
    const modelId = modelIdOf(file);
    if (modelId === null) throw new Error('No hash is set for ' + file.packId);
    return {
      modelId,
      runtime: file.runtime,
      status: () => status(file),
      load: (opts) => load(file, opts ?? {}),
      generate: (request) => generate(file, request),
      unload,
    };
  }

  return {
    of(file) {
      const known = models.get(file.packId);
      if (known !== undefined) return known;
      const model = modelOf(file);
      models.set(file.packId, model);
      return model;
    },
    mostTokens,
    keepStopped(files) {
      stopped = files;
    },
    unload,
  };
}

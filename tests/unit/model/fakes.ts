/** Stand-ins behind the ports of the model client: a worker that runs the real host, packs, time and the page. */
import { setImmediate } from 'node:timers/promises';
import type { GenerateResult } from '#app/lib/ai/contracts';
import { createDeviceEngine, type Clock, type DeviceEngineDeps, type PageVisibility } from '#app/lib/ai/lm/client';
import { DEVICE_MODELS, modelIdOf, type DeviceModel } from '#app/lib/ai/lm/device-models';
import type { ClientMessage, GenerateJob, LoadJob, WorkerMessage } from '#app/lib/ai/lm/protocol';
import type { LmWorker } from '#app/lib/ai/lm/session';
import { serveModel, type LoadEvents } from '#app/lib/ai/lm/worker-host';
import type { DevicePacks } from '#app/lib/packs/client';
import type { PackEntry, PackState } from '#app/lib/packs/manifest';

/** Lets every promise and queued message run. */
export async function flush(): Promise<void> {
  for (let turn = 0; turn < 3; turn += 1) await setImmediate();
}

export interface FakeJob {
  job: GenerateJob;
  token(chunk: string): void;
  finish(text: string): void;
  /** The whole result, for an end that is not an ordinary one. */
  end(result: GenerateResult): void;
  fail(error: Error): void;
}

type Listener = (event: MessageEvent<WorkerMessage>) => void;

export interface FakeOptions {
  isLockFree: boolean;
  loadError: Error | null;
}

export class FakeWorker implements LmWorker {
  isTerminated = false;
  readonly posted: ClientMessage[] = [];
  readonly jobs: FakeJob[] = [];
  loaded: LoadJob | null = null;
  events: LoadEvents | null = null;
  private readonly listeners = new Map<'message' | 'error', Listener>();
  private readonly handle: (message: ClientMessage) => void;

  constructor(options: FakeOptions) {
    this.handle = serveModel({
      takeLock: async () => options.isLockFree,
      post: (data) => this.emit('message', data),
      runtime: {
        load: async (job, events) => {
          this.loaded = job;
          this.events = events;
          events.progress(0.5);
          if (options.loadError) throw options.loadError;
        },
        generate: (job, onToken, signal) =>
          new Promise<GenerateResult>((resolve, reject) => {
            let text = '';
            const stats = { ttftMs: 1, tokens: 1, tps: 1 };
            signal.addEventListener('abort', () => resolve({ text, finish: 'abort', stats }), { once: true });
            this.jobs.push({
              job,
              token: (chunk) => {
                text += chunk;
                onToken(chunk);
              },
              finish: (end) => resolve({ text: end, finish: 'stop', stats }),
              end: resolve,
              fail: reject,
            });
          }),
      },
    });
  }

  postMessage(message: ClientMessage): void {
    this.posted.push(message);
    queueMicrotask(() => {
      if (!this.isTerminated) this.handle(message);
    });
  }

  terminate(): void {
    this.isTerminated = true;
  }

  addEventListener(type: 'message' | 'error', listener: Listener): void {
    this.listeners.set(type, listener);
  }

  crash(): void {
    this.emit('error', { type: 'device-lost', message: 'unused' });
  }

  private emit(type: 'message' | 'error', data: WorkerMessage): void {
    if (!this.isTerminated) this.listeners.get(type)?.(new MessageEvent(type, { data }));
  }
}

export function fakeClock() {
  let now = 0;
  let timers: { at: number; run: () => void }[] = [];
  const clock: Clock = {
    now: () => now,
    after(ms, run) {
      const timer = { at: now + ms, run };
      timers.push(timer);
      return () => {
        timers = timers.filter((other) => other !== timer);
      };
    },
  };
  return {
    clock,
    advance(ms: number) {
      now += ms;
      const due = timers.filter((timer) => timer.at <= now);
      timers = timers.filter((timer) => timer.at > now);
      for (const timer of due) timer.run();
    },
  };
}

export function fakePage() {
  let isHidden = false;
  const listeners: (() => void)[] = [];
  const page: PageVisibility = { isHidden: () => isHidden, onChange: (listener) => listeners.push(listener) };
  return {
    page,
    hide(value: boolean) {
      isHidden = value;
      for (const listener of listeners) listener();
    },
  };
}

/** The row of a pack, as the app has it. */
export function fileOfPack(packId: string): DeviceModel {
  const found = DEVICE_MODELS.find((file) => file.packId === packId);
  if (found === undefined) throw new Error('no file ' + packId);
  return found;
}

/** The address of a model file: its name, its hash and its ending. */
export function urlOf({ file, sha256 }: Pick<DeviceModel, 'file' | 'sha256'>): string {
  return '/packs/' + (modelIdOf({ file, sha256 }) ?? '').replace('@', '.') + '.' + (file.split('.').at(-1) ?? '');
}

function entry(id: string, urls: string[]): PackEntry {
  const files = urls.map((url) => ({ url, bytes: 100, sha256: 'x' }));
  return { id, kind: 'lm', version: '1', files, requires: [], resumable: true, licence: 'x', attribution: 'x' };
}

export const ENTRIES: PackEntry[] = [
  entry('engine-litert', [
    '/packs/litert-lm.aaaaaaaa/litertlm_wasm_internal.wasm',
    '/packs/litert-lm.aaaaaaaa/litertlm_wasm_internal.js',
  ]),
  entry('engine-wllama', ['/packs/wllama.bbbbbbbb.wasm']),
  ...DEVICE_MODELS.map((file) => entry(file.packId, [urlOf(file)])),
];

export function fakePacks(states: Record<string, PackState> = {}, entries: PackEntry[] = ENTRIES): DevicePacks {
  const stateOf = (id: string): PackState => states[id] ?? { state: 'ready', version: '1' };
  return {
    manifest: async () => ({ manifestVersion: 1, generatedAt: '', packs: entries }),
    listed: async () => ({ manifestVersion: 1, generatedAt: '', packs: entries }),
    state: async (id) => stateOf(id),
    installed: async (id) => (stateOf(id).state === 'ready' ? (entries.find((pack) => pack.id === id) ?? null) : null),
    download: async () => mustNotCall('download'),
    remove: async () => mustNotCall('remove'),
    usedBytes: async () => 0,
  };
}

function mustNotCall(call: string): never {
  throw new Error(`the model client must not call ${call}`);
}

/** The file that most tests ask. */
export const E4B = fileOfPack('lm-gemma-4-e4b-web');

export function setup({ file = E4B, ...deps }: Partial<DeviceEngineDeps> & { file?: DeviceModel } = {}) {
  const workers: FakeWorker[] = [];
  const options: FakeOptions = { isLockFree: true, loadError: null };
  const time = fakeClock();
  const view = fakePage();
  const spawn = () => {
    const worker = new FakeWorker({ ...options });
    workers.push(worker);
    return worker;
  };
  const engine = createDeviceEngine({
    packs: fakePacks(),
    spawn: { litert: spawn, wllama: spawn },
    clock: time.clock,
    page: view.page,
    ...deps,
  });
  return { engine, model: engine.of(file), workers, options, time, view };
}

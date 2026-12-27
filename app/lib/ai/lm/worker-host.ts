/**
 * The part of a model worker that does not depend on the runtime: the lock, the order of messages, abort and
 * errors. It takes its browser parts as arguments, so node:test runs the same code as the worker.
 */
import { LM_LOCK, type GenerateResult } from '#app/lib/ai/contracts';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { ClientMessage, GenerateJob, LoadJob, WorkerMessage } from '#app/lib/ai/lm/protocol';
import { PackFileMissing } from '#app/lib/packs/read';

export interface LoadEvents {
  progress: (progress: number) => void;
  deviceLost: (message: string) => void;
}

export interface LmRuntime {
  load(job: LoadJob, events: LoadEvents): Promise<void>;
  /** Resolves only when the runtime is free again, also after an abort. */
  generate(job: GenerateJob, onToken: (chunk: string) => void, signal: AbortSignal): Promise<GenerateResult>;
}

export interface WorkerPorts {
  runtime: LmRuntime;
  /** false: another tab holds the model. */
  takeLock: () => Promise<boolean>;
  post: (message: WorkerMessage) => void;
}

/** The browser needs a moment to free the lock of a worker that this tab has just ended for another file. */
const LOCK_WAIT_MS = 2000;

/** The lock stays until the worker ends, so ending the worker is the only release there is. */
export function takeModelLock(locks: LockManager): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(LOCK_WAIT_MS);
    locks
      .request(LM_LOCK, { signal }, () => {
        resolve(true);
        return new Promise<never>(() => {});
      })
      .catch((error: Error) => (signal.aborted ? resolve(false) : reject(error)));
  });
}

const OUT_OF_MEMORY = /out of memory|\boom\b|memory access out of bounds|cannot enlarge memory|allocation failed/i;

function errorMessage(id: number, error: Error): WorkerMessage {
  if (error instanceof ModelError) return { type: 'error', id, reason: error.reason, message: error.message };
  // The browser cleared the file after the client saw it.
  if (error instanceof PackFileMissing) return { type: 'error', id, reason: 'evicted', message: error.message };
  const reason = OUT_OF_MEMORY.test(error.message) ? 'too-little-memory' : null;
  return { type: 'error', id, reason, message: error.message.slice(0, 600) };
}

/** Returns the handler for the messages of the client. */
export function serveModel({ runtime, takeLock, post }: WorkerPorts): (message: ClientMessage) => void {
  const running = new Map<number, AbortController>();
  let queue = Promise.resolve();

  async function load(id: number, job: LoadJob): Promise<void> {
    if (!(await takeLock())) throw new ModelError('other-tab', 'The model is open in another tab.');
    await runtime.load(job, {
      progress: (progress) => post({ type: 'progress', id, progress }),
      deviceLost: (message) => post({ type: 'device-lost', message }),
    });
    post({ type: 'result', id, result: null });
  }

  async function generate(id: number, job: GenerateJob, signal: AbortSignal): Promise<void> {
    const result = await runtime.generate(job, (chunk) => post({ type: 'token', id, chunk }), signal);
    post({ type: 'result', id, result });
  }

  async function runAfter(previous: Promise<void>, id: number, task: () => Promise<void>): Promise<void> {
    await previous;
    try {
      await task();
    } catch (error) {
      post(errorMessage(id, error instanceof Error ? error : new Error(String(error))));
    } finally {
      running.delete(id);
    }
  }

  function enqueue(id: number, task: () => Promise<void>): void {
    queue = runAfter(queue, id, task);
  }

  return (message) => {
    // An abort must not wait behind the request that it stops.
    if (message.type === 'abort') {
      running.get(message.id)?.abort();
      return;
    }
    if (message.type === 'load') {
      enqueue(message.id, () => load(message.id, message.job));
      return;
    }
    const controller = new AbortController();
    running.set(message.id, controller);
    enqueue(message.id, () => generate(message.id, message.job, controller.signal));
  };
}

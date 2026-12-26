/**
 * Owns the Bergamot worker: starts it at the first call, ends it when it failed, was released or was not used for
 * some time. The next call starts a new one.
 */
import { deferred, type Deferred } from './deferred';
import { EngineError } from './engine-error';
import type { BergamotJob, BergamotReply, BergamotRequest } from './bergamot-protocol';

/** The part of Worker that is used. */
export interface BergamotWorker {
  postMessage(message: BergamotRequest, transfer: Transferable[]): void;
  addEventListener(type: 'message', listener: (event: { data: BergamotReply }) => void): void;
  addEventListener(type: 'error', listener: () => void): void;
  terminate(): void;
}

export interface Timers {
  /** Runs `task` once after `ms`. The answer cancels it. */
  after(ms: number, task: () => void): () => void;
}

export const IDLE_MS = 5 * 60_000;

export interface Translated {
  text: string;
  via: string | null;
}

export interface BergamotClient {
  run(job: BergamotJob): Promise<Translated>;
  release(): void;
}

export function createBergamotClient({
  spawn,
  timers,
}: {
  spawn: () => BergamotWorker;
  timers: Timers;
}): BergamotClient {
  let worker: BergamotWorker | null = null;
  let cancelIdle: (() => void) | null = null;
  let lastId = 0;
  const waiting = new Map<number, Deferred<Translated>>();

  function end(error: Error): void {
    cancelIdle?.();
    cancelIdle = null;
    worker?.terminate();
    worker = null;
    for (const call of waiting.values()) call.reject(error);
    waiting.clear();
  }

  function release(): void {
    end(new Error('The translation worker was released'));
  }

  function receive(reply: BergamotReply): void {
    const call = waiting.get(reply.id);
    if (call === undefined) return;
    if (!reply.ok) {
      // A failed engine can be left broken, so it is not used again.
      end(reply.reason === null ? new Error(reply.message) : new EngineError(reply.reason));
      return;
    }
    waiting.delete(reply.id);
    if (waiting.size === 0) cancelIdle = timers.after(IDLE_MS, release);
    call.resolve({ text: reply.text, via: reply.via });
  }

  function start(): BergamotWorker {
    const made = spawn();
    // A late event of a worker that was ended must not hit its successor.
    made.addEventListener('message', ({ data }) => {
      if (made === worker) receive(data);
    });
    made.addEventListener('error', () => {
      if (made === worker) end(new Error('The translation worker stopped'));
    });
    return made;
  }

  return {
    run(job) {
      cancelIdle?.();
      cancelIdle = null;
      worker ??= start();
      lastId += 1;
      const call = deferred<Translated>();
      waiting.set(lastId, call);
      worker.postMessage({ ...job, id: lastId }, []);
      return call.promise;
    },
    release,
  };
}

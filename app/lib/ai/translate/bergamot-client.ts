/**
 * Owns the Bergamot workers, one for each route that is in use: a worker never changes its route, see
 * bergamot-core.ts. It ends them when they failed, were released or were not used for some time.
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

/**
 * What a route that never ran is expected to take, a little above the largest one that was measured: 206 million
 * bytes for one direction and 304 for two.
 */
const GUESSED_BYTES = { one: 210_000_000, two: 310_000_000 };

export interface Translated {
  text: string;
  via: string | null;
}

export interface BergamotClient {
  run(job: BergamotJob): Promise<Translated>;
  release(): void;
}

/** The engine broke, not the files: a new worker can do the same job. */
class EngineBroke extends Error {}

function released(): Error {
  return new Error('The translation worker was released');
}

interface Held {
  worker: BergamotWorker;
  /** The guess until the first reply, then what the worker said. */
  bytes: number;
}

interface Call {
  id: number;
  route: string;
  maxBytes: number;
  worker: BergamotWorker;
  answer: Deferred<Translated>;
}

export function createBergamotClient({
  spawn,
  timers,
}: {
  spawn: () => BergamotWorker;
  timers: Timers;
}): BergamotClient {
  /** By route, in order of last use, the oldest first. */
  const held = new Map<string, Held>();
  /** The last size of each route. It stays when the worker is ended. */
  const sizes = new Map<string, number>();
  let call: Call | null = null;
  let tail: Promise<unknown> = Promise.resolve();
  let cancelIdle: (() => void) | null = null;
  let lastId = 0;
  let open = 0;
  /** Counts the releases. A job from before a release is not started after it. */
  let releases = 0;

  function end(worker: BergamotWorker, error: Error): void {
    worker.terminate();
    for (const [route, entry] of held) if (entry.worker === worker) held.delete(route);
    if (call?.worker !== worker) return;
    call.answer.reject(error);
    call = null;
  }

  function endAll(error: Error): void {
    for (const { worker } of held.values()) end(worker, error);
  }

  function release(): void {
    cancelIdle?.();
    cancelIdle = null;
    releases += 1;
    endAll(released());
  }

  function receive(worker: BergamotWorker, reply: BergamotReply): void {
    if (call === null || call.worker !== worker || call.id !== reply.id) return;
    if (!reply.ok) {
      // A failed engine can be left broken, so it is not used again.
      end(worker, reply.reason === null ? new EngineBroke(reply.message) : new EngineError(reply.reason));
      return;
    }
    sizes.set(call.route, reply.heapBytes);
    const own = held.get(call.route);
    if (own !== undefined) own.bytes = reply.heapBytes;
    // It can be larger than was guessed, so others may have to go now.
    makeRoom(call.maxBytes, worker);
    call.answer.resolve({ text: reply.text, via: reply.via });
    call = null;
  }

  /** Ends workers, the oldest first, until the rest fits. `kept` stays, even when it alone is over the limit. */
  function makeRoom(maxBytes: number, kept: BergamotWorker | null): void {
    let total = 0;
    for (const { bytes } of held.values()) total += bytes;
    for (const { worker, bytes } of held.values()) {
      if (total <= maxBytes) return;
      if (worker === kept) continue;
      total -= bytes;
      end(worker, released());
    }
  }

  function start(): BergamotWorker {
    const made = spawn();
    made.addEventListener('message', ({ data }) => receive(made, data));
    made.addEventListener('error', () => end(made, new EngineBroke('The translation worker stopped')));
    return made;
  }

  /** The worker of this route. A new one gets its room before it starts. */
  function workerFor(key: string, { route, maxBytes }: BergamotJob): BergamotWorker {
    const known = held.get(key);
    if (known !== undefined) {
      held.delete(key);
      held.set(key, known);
      return known.worker;
    }
    const bytes = sizes.get(key) ?? (route.length === 1 ? GUESSED_BYTES.one : GUESSED_BYTES.two);
    makeRoom(maxBytes - bytes, null);
    const worker = start();
    held.set(key, { worker, bytes });
    return worker;
  }

  function attempt(job: BergamotJob): Promise<Translated> {
    const route = job.route.map((files) => files.direction).join(' ');
    const worker = workerFor(route, job);
    lastId += 1;
    call = { id: lastId, route, maxBytes: job.maxBytes, worker, answer: deferred<Translated>() };
    const { promise } = call.answer;
    worker.postMessage({ ...job, id: lastId }, []);
    return promise;
  }

  /** One more try in a new worker, never a third. A translation changes nothing, so doing it again is safe. */
  async function answer(job: BergamotJob, born: number): Promise<Translated> {
    if (born !== releases) throw released();
    try {
      return await attempt(job);
    } catch (error) {
      if (!(error instanceof EngineBroke) || born !== releases) throw error;
      // Short memory can be what broke it, so the second try runs with no other worker beside it.
      endAll(released());
      return attempt(job);
    }
  }

  function afterJob(): void {
    open -= 1;
    if (open === 0 && held.size > 0) cancelIdle = timers.after(IDLE_MS, release);
  }

  return {
    // One job at a time: two loads side by side would pass the limit of memory.
    run(job) {
      cancelIdle?.();
      cancelIdle = null;
      open += 1;
      const born = releases;
      const reply = tail.then(() => answer(job, born));
      tail = reply.then(afterJob, afterJob);
      return reply;
    },
    release,
  };
}

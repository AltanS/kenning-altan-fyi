/** One worker from start to end: it matches answers to requests. Ending it ends every request it holds. */
import type { GenerateResult } from '#app/lib/ai/contracts';
import { ModelError } from '#app/lib/ai/lm/errors';
import type { ClientMessage, GenerateJob, ModelFiles, WorkerMessage } from '#app/lib/ai/lm/protocol';

/** The parts of a Worker that are used here, so a test can stand in for it. */
export interface LmWorker {
  /** Nothing is transferred. The list is there because lint reads a lone argument as a window message. */
  postMessage(message: ClientMessage, transfer: Transferable[]): void;
  terminate(): void;
  /** An 'error' listener gets no data and reads none. */
  addEventListener(type: 'message' | 'error', listener: (event: MessageEvent<WorkerMessage>) => void): void;
}

export interface Session {
  load(files: ModelFiles, onProgress: (progress: number) => void): Promise<void>;
  generate(job: GenerateJob, onToken: (chunk: string) => void): { done: Promise<GenerateResult>; abort: () => void };
  end(error: ModelError): void;
}

interface Pending {
  progress: (progress: number) => void;
  token: (chunk: string) => void;
  resolve: (result: GenerateResult | null) => void;
  reject: (error: ModelError) => void;
}

const ignore = () => {};

/** `onBroken` is called once, when the worker itself or one of its requests failed. */
export function createSession(worker: LmWorker, onBroken: (error: ModelError) => void): Session {
  const pending = new Map<number, Pending>();
  let nextId = 0;
  let endedWith: ModelError | null = null;

  function end(error: ModelError): void {
    if (endedWith !== null) return;
    endedWith = error;
    worker.terminate();
    for (const request of pending.values()) request.reject(error);
    pending.clear();
  }

  function broke(error: ModelError): void {
    if (endedWith !== null) return;
    end(error);
    onBroken(error);
  }

  function receive(message: WorkerMessage): void {
    if (endedWith !== null) return;
    if (message.type === 'device-lost') {
      broke(new ModelError('device-lost', message.message));
      return;
    }
    // A runtime in an unknown state is not used again, whatever the error was.
    if (message.type === 'error') {
      broke(new ModelError(message.reason, message.message));
      return;
    }
    const request = pending.get(message.id);
    if (request === undefined) return;
    if (message.type === 'progress') {
      request.progress(message.progress);
      return;
    }
    if (message.type === 'token') {
      request.token(message.chunk);
      return;
    }
    pending.delete(message.id);
    request.resolve(message.result);
  }

  worker.addEventListener('message', (event) => receive(event.data));
  worker.addEventListener('error', () => broke(new ModelError(null, 'The model worker crashed.')));

  function call(message: ClientMessage, handlers: Pick<Pending, 'progress' | 'token'>): Promise<GenerateResult | null> {
    return new Promise((resolve, reject) => {
      if (endedWith !== null) {
        reject(endedWith);
        return;
      }
      pending.set(message.id, { ...handlers, resolve, reject });
      worker.postMessage(message, []);
    });
  }

  return {
    async load(files, onProgress) {
      nextId += 1;
      await call({ type: 'load', id: nextId, files }, { progress: onProgress, token: ignore });
    },
    generate(job, onToken) {
      nextId += 1;
      const id = nextId;
      const done = call({ type: 'generate', id, job }, { progress: ignore, token: onToken }).then((result) => {
        if (result === null) throw new ModelError(null, 'The worker answered a request with no result.');
        return result;
      });
      return { done, abort: () => worker.postMessage({ type: 'abort', id }, []) };
    },
    end,
  };
}

/**
 * Runs a service worker file in Node, with a cache and a network that a test controls.
 *
 * The worker is plain browser JavaScript that no bundler and no typechecker reads.
 * So it is run here as it is, in a vm context, and a test asks it what a browser
 * would ask: install, activate, answer this request.
 */
import { createContext, Script } from 'node:vm';

export const ORIGIN = 'https://kenning.example.test';

/** What a worker reads of a request. Node cannot make a `Request` with the mode 'navigate'. */
export class WorkerRequest {
  constructor(
    readonly url: string,
    readonly method = 'GET',
    readonly mode = 'no-cors',
    readonly headers = new Headers(),
  ) {}

  /** A cache and a `fetch` take a request or an address. This makes the two read the same. */
  toString(): string {
    return this.url;
  }
}

interface WorkerEvent {
  request?: WorkerRequest;
  data?: { type: string };
  waitUntil: (work: Promise<unknown>) => void;
  respondWith: (answer: Promise<Response>) => void;
}

type EventName = 'install' | 'activate' | 'fetch' | 'message';
type Asked = string | WorkerRequest;

const urlOf = (asked: Asked): string => new URL(asked.toString(), ORIGIN).href;

/** One named cache. A `Map` keyed by the full address, like the real one without `Vary`. */
class FakeCache {
  readonly held = new Map<string, Response>();

  match(asked: Asked): Promise<Response | undefined> {
    return Promise.resolve(this.held.get(urlOf(asked))?.clone());
  }
  put(asked: Asked, response: Response): Promise<void> {
    this.held.set(urlOf(asked), response);
    return Promise.resolve();
  }
  delete(asked: Asked): Promise<boolean> {
    return Promise.resolve(this.held.delete(urlOf(asked)));
  }
  keys(): Promise<WorkerRequest[]> {
    return Promise.resolve([...this.held.keys()].map((url) => new WorkerRequest(url)));
  }
}

class FakeCacheStorage {
  readonly byName = new Map<string, FakeCache>();

  open(name: string): Promise<FakeCache> {
    const cache = this.byName.get(name) ?? new FakeCache();
    this.byName.set(name, cache);
    return Promise.resolve(cache);
  }
  match(asked: Asked, { cacheName }: { cacheName: string }): Promise<Response | undefined> {
    return this.byName.get(cacheName)?.match(asked) ?? Promise.resolve(undefined);
  }
  keys(): Promise<string[]> {
    return Promise.resolve([...this.byName.keys()]);
  }
  delete(name: string): Promise<boolean> {
    return Promise.resolve(this.byName.delete(name));
  }
}

export interface OpenPage {
  url: string;
  navigate: (url: string) => Promise<void>;
}

export interface AskInit {
  method?: string;
  mode?: string;
  headers?: Headers;
}

export interface WorkerSandbox {
  caches: FakeCacheStorage;
  /** Fires an event and waits for everything the worker promised for it. */
  fire: (name: Exclude<EventName, 'fetch'>, data?: { type: string }) => Promise<void>;
  /** What the worker answers, or `null` when it leaves the request to the browser. */
  ask: (address: string, init?: AskInit) => Promise<Response | null>;
  /** The addresses the worker has asked the network for, in order. */
  asked: string[];
  hasSkippedWaiting: () => boolean;
}

export interface SandboxOptions {
  source: string;
  network: (url: URL) => Promise<Response>;
  caches?: FakeCacheStorage;
  pages?: OpenPage[];
  /** Runs instead of the real timer, so no test waits for a timeout. */
  setTimeout?: (callback: () => void, ms: number) => number;
}

export function newCaches(): FakeCacheStorage {
  return new FakeCacheStorage();
}

/** Builds the sandbox and loads the worker file into it. */
export function runWorker({ source, network, caches = newCaches(), pages = [], setTimeout: timer }: SandboxOptions): WorkerSandbox {
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const asked: string[] = [];
  let hasSkipped = false;

  const context = createContext({
    self: {
      location: { origin: ORIGIN },
      addEventListener: (name: string, listener: (event: WorkerEvent) => void) => listeners.set(name, listener),
      skipWaiting: () => {
        hasSkipped = true;
        return Promise.resolve();
      },
      clients: { claim: () => Promise.resolve(), matchAll: () => Promise.resolve(pages) },
    },
    caches,
    fetch: (request: Asked) => {
      const url = new URL(urlOf(request));
      asked.push(url.pathname + url.search);
      return network(url);
    },
    setTimeout: timer ?? (() => 0),
    clearTimeout: () => undefined,
    crypto,
    Headers,
    Response,
    URL,
  });
  new Script(source, { filename: 'sw.js' }).runInContext(context);

  async function dispatch(name: EventName, detail: Pick<WorkerEvent, 'request' | 'data'>): Promise<Response | null> {
    const promised: Array<Promise<unknown>> = [];
    const answers: Array<Promise<Response>> = [];
    listeners.get(name)?.({
      ...detail,
      waitUntil: (work) => promised.push(work),
      respondWith: (answer) => answers.push(answer),
    });
    await Promise.all(promised);
    const [answer] = answers;
    return answer === undefined ? null : await answer;
  }

  return {
    caches,
    asked,
    hasSkippedWaiting: () => hasSkipped,
    fire: async (name, data) => {
      await dispatch(name, { data });
    },
    ask: (address, { method, mode, headers } = {}) =>
      dispatch('fetch', { request: new WorkerRequest(urlOf(address), method, mode, headers) }),
  };
}

/**
 * The rules that a big and a small download share: one range request with a stall limit, and when to try again.
 */
import type { PackFailure } from '#app/lib/packs/manifest';
import type { Net } from '#app/lib/packs/ports';

const STALL_MS = 30_000;
const FIRST_PAUSE_MS = 500;
const MAX_PAUSE_MS = 60_000;
const MAX_FAILURES = 6;
const MAX_REFETCHES = 3;
const REPORT_EVERY_MS = 250;

/** The end of a transfer. Anything that is not one of these is tried again. */
export class TransferError extends Error {
  readonly failure: PackFailure;

  constructor(failure: PackFailure) {
    super(`pack transfer failed: ${failure}`);
    this.name = 'TransferError';
    this.failure = failure;
  }
}

/** The bytes arrived but they are not the bytes of the manifest. */
export class WrongBytes extends Error {}

class HttpFailure extends Error {
  readonly status: number;
  readonly retryAfterMs: number | null;

  constructor(response: Response) {
    super(`pack request answered ${response.status}`);
    this.status = response.status;
    const seconds = Number.parseInt(response.headers.get('retry-after') ?? '', 10);
    this.retryAfterMs = response.status === 429 && seconds >= 0 ? Math.min(seconds * 1000, MAX_PAUSE_MS) : null;
  }
}

/** A disk or cache that refuses is a full one for the reader, and asking the server again would not help. */
export async function onDevice<T>(action: () => T | Promise<T>): Promise<T> {
  try {
    return await action();
  } catch {
    throw new TransferError('no-room');
  }
}

export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new TransferError('cancelled');
}

/** One request from byte `from`. `accept` gets the pieces as they arrive. */
export async function streamFrom(opts: {
  url: string;
  from: number;
  net: Net;
  signal?: AbortSignal;
  accept: (piece: Uint8Array<ArrayBuffer>) => Promise<void>;
}): Promise<void> {
  const { url, from, net, signal, accept } = opts;
  const request = new AbortController();
  const stop = (): void => request.abort();
  signal?.addEventListener('abort', stop, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (): void => {
    clearTimeout(timer);
    timer = setTimeout(stop, net.stallMs ?? STALL_MS);
  };
  try {
    throwIfAborted(signal);
    arm();
    const response = await net.fetch(url, {
      headers: { Range: `bytes=${from}-` },
      cache: 'no-store',
      signal: request.signal,
    });
    // A 200 is the whole file, so it is only usable when the whole file was asked for.
    if (response.status !== 206 && !(response.status === 200 && from === 0)) {
      request.abort();
      throw new HttpFailure(response);
    }
    const reader = response.body?.getReader();
    if (!reader) return;
    for (;;) {
      arm();
      const { done, value } = await reader.read();
      if (done) return;
      // The time for hashing and writing is not a stall of the server.
      clearTimeout(timer);
      await accept(value);
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
    // Ends the connection when `accept` gave up in the middle of the body.
    request.abort();
  }
}

async function pause(ms: number, net: Net, signal: AbortSignal | undefined): Promise<void> {
  throwIfAborted(signal);
  const settled = new AbortController();
  const aborted = new Promise<void>((resolve) => {
    signal?.addEventListener('abort', () => resolve(), { once: true, signal: settled.signal });
  });
  try {
    await Promise.race([net.sleep(ms), aborted]);
  } finally {
    settled.abort();
  }
  throwIfAborted(signal);
}

const backoff = (attempt: number): number => Math.min(FIRST_PAUSE_MS * 2 ** (attempt - 1), MAX_PAUSE_MS);

/** Counts what went wrong since the last good bytes. It waits, or it throws the end of the transfer. */
export function createRetries(net: Net, signal: AbortSignal | undefined) {
  let failures = 0;
  let wrong = 0;
  return {
    reset(): void {
      failures = 0;
      wrong = 0;
    },
    async after(error: Error): Promise<void> {
      throwIfAborted(signal);
      if (error instanceof TransferError) throw error;
      if (error instanceof WrongBytes) {
        wrong += 1;
        if (wrong > MAX_REFETCHES) throw new TransferError('hash');
        return pause(backoff(wrong), net, signal);
      }
      const http = error instanceof HttpFailure ? error : null;
      if (http?.status === 404 || http?.status === 410) throw new TransferError('network');
      failures += 1;
      if (failures >= MAX_FAILURES) throw new TransferError('network');
      return pause(http?.retryAfterMs ?? backoff(failures), net, signal);
    },
  };
}

export const asError = (thrown: Error | DOMException | string): Error =>
  thrown instanceof Error ? thrown : new Error(String(thrown));

/** At most about four reports per second. `flush` gives the last number. */
export function createReporter(net: Net, report: (received: number) => void) {
  let last = Number.NEGATIVE_INFINITY;
  let latest = 0;
  return {
    at(received: number): void {
      latest = received;
      const now = net.now();
      if (now - last < REPORT_EVERY_MS) return;
      last = now;
      report(received);
    },
    flush(): void {
      report(latest);
    },
  };
}

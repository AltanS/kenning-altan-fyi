/** What every fake provider has in common, and how a test reaches one: as fetch, with the blindness of a browser. */
import type { JsonObject } from '#app/lib/json';

export const GOOD_KEY = 'test-key';

export interface FakeAsked {
  method: string;
  path: string;
  headers: Headers;
  /** null: a request without a body. */
  body: JsonObject | null;
}

export interface FakeProvider {
  answer: (request: Request) => Promise<Response>;
  /** Every request, the oldest first. */
  readonly asked: readonly FakeAsked[];
}

/** What a server lets a script of another origin see. The same switches as in serve.ts, there as real headers. */
export interface Visibility {
  /** false: a failed POST has no CORS header, so fetch throws (OpenAI). */
  errors: boolean;
  /** false: Retry-After is not in Access-Control-Expose-Headers (most providers). */
  retryAfter: boolean;
}

export const ALL_VISIBLE: Visibility = { errors: true, retryAfter: true };

/** As fetch rejects: the reason of the signal, or a TypeError that says nothing. */
async function untilAborted(answer: Promise<Response>, signal: AbortSignal): Promise<Response> {
  signal.throwIfAborted();
  const aborted = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
  });
  return Promise.race([answer, aborted]);
}

/** A copy of what a script may read. Its body breaks when the caller stops. */
function asSeen(response: Response, { signal, sees }: { signal: AbortSignal; sees: Visibility }): Response {
  const headers = new Headers(response.headers);
  if (!sees.retryAfter) headers.delete('Retry-After');
  const body = response.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>(), { signal }) ?? null;
  return new Response(body, { status: response.status, headers });
}

/** The fake as the fetch of an adapter. */
export function asFetch(fake: FakeProvider, sees: Visibility = ALL_VISIBLE): typeof fetch {
  return async (input, init) => {
    const request = new Request(input, init);
    const response = await untilAborted(fake.answer(request), request.signal);
    if (!response.ok && !sees.errors && request.method === 'POST') throw new TypeError('Failed to fetch');
    return asSeen(response, { signal: request.signal, sees });
  };
}

/** A body that comes in pieces, and that can break instead of ending. */
export function inPieces(pieces: readonly string[], { breaks }: { breaks: boolean }): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let at = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const piece = pieces[at];
      at += 1;
      if (piece !== undefined) return controller.enqueue(encoder.encode(piece));
      return breaks ? controller.error(new TypeError('terminated')) : controller.close();
    },
  });
}

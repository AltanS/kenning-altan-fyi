/**
 * A request body as JSON, with a hard stop at a number of bytes.
 *
 * `request.json()` and `request.text()` read whatever arrives, so the sender
 * chooses how much memory the server spends. This reader stops counting at the
 * limit, whether or not the sender declared a length.
 */
import { z } from 'zod';

import type { JsonValue } from '#app/lib/json';

export type JsonBody =
  | { state: 'read'; json: JsonValue }
  | { state: 'too-large' }
  | { state: 'not-json' };

/**
 * Anything `JSON.parse` returns. It names the type and checks nothing, because
 * the parser cannot produce anything else, and a recursive check would run out
 * of stack on a body made of brackets.
 */
const parsedJsonSchema = z.custom<JsonValue>();

export async function readJsonBody({ request, maxBytes }: { request: Request; maxBytes: number }): Promise<JsonBody> {
  // The honest sender is refused before the upload starts.
  if (Number(request.headers.get('content-length')) > maxBytes) return { state: 'too-large' };

  const bytes = await readBytes({ request, maxBytes });
  if (bytes === null) return { state: 'too-large' };

  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { state: 'read', json: parsedJsonSchema.parse(JSON.parse(text)) };
  } catch {
    return { state: 'not-json' };
  }
}

/** The whole body, or `null` when it is longer than the limit. */
async function readBytes({ request, maxBytes }: { request: Request; maxBytes: number }): Promise<Uint8Array | null> {
  if (request.body === null) return new Uint8Array();

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    size += part.value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(part.value);
  }
  return Buffer.concat(chunks, size);
}

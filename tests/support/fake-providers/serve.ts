/**
 * A fake provider as a server on this computer, for a browser and for a test over a real connection. The switches are
 * the ones of Visibility, here as real CORS headers. It binds 127.0.0.1 and nothing else.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { buffer } from 'node:stream/consumers';

import { ALL_VISIBLE, type FakeProvider, type Visibility } from './fake';

export interface ServedFake {
  /** With "/v1", as the address of a connection. */
  baseUrl: string;
  close: () => Promise<void>;
}

export interface ServeInput {
  fake: FakeProvider;
  /** 0: any free one. */
  port?: number;
  sees?: Visibility;
  /** false: no CORS header at all, as Ollama answers an origin that it does not know. */
  allowsOrigins?: boolean;
}

const ALLOWED_HEADERS = 'authorization, content-type, x-api-key, anthropic-version, anthropic-dangerous-direct-browser-access';

async function requestOf(incoming: IncomingMessage, signal: AbortSignal): Promise<Request> {
  const headers = new Headers(Object.entries(incoming.headers).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)] satisfies [string, string]])));
  const body = incoming.method === 'POST' ? await buffer(incoming) : null;
  return new Request('http://' + (incoming.headers.host ?? 'localhost') + (incoming.url ?? '/'), { method: incoming.method ?? 'GET', headers, body, signal });
}

export function serveFake({ fake, port = 0, sees = ALL_VISIBLE, allowsOrigins = true }: ServeInput): Promise<ServedFake> {
  function cors(outgoing: ServerResponse, isHidden: boolean): void {
    if (!allowsOrigins || isHidden) return;
    outgoing.setHeader('Access-Control-Allow-Origin', '*');
    outgoing.setHeader('Access-Control-Allow-Headers', ALLOWED_HEADERS);
    if (sees.retryAfter) outgoing.setHeader('Access-Control-Expose-Headers', 'Retry-After');
  }

  async function answer(incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
    if (incoming.method === 'OPTIONS') {
      cors(outgoing, false);
      outgoing.writeHead(204).end();
      return;
    }
    const gone = new AbortController();
    outgoing.on('close', () => gone.abort());
    const response = await fake.answer(await requestOf(incoming, gone.signal));
    cors(outgoing, !response.ok && incoming.method === 'POST' && !sees.errors);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    // A case that breaks its stream ends the connection, as a real server that dies.
    await pipeline(Readable.from(response.body ?? []), outgoing).catch(() => outgoing.destroy());
  }

  const server = createServer((incoming, outgoing) => void answer(incoming, outgoing));
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const bound = address instanceof Object ? address.port : port;
      resolve({
        baseUrl: `http://127.0.0.1:${bound}/v1`,
        close: () =>
          new Promise((closed) => {
            server.closeAllConnections();
            server.close(() => closed());
          }),
      });
    });
  });
}

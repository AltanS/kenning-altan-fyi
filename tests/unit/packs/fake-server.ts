/** A real HTTP server on 127.0.0.1 that can cut, stall, refuse and damage, like a bad network does. */
import { createHash } from 'node:crypto';
import { createServer, type ServerResponse } from 'node:http';

import type { PackEntry, PackFile, PackManifest } from '#app/lib/packs/manifest';

export interface Fault {
  /** Close the socket after this many bytes of the body. */
  cutAfter?: number;
  status?: number;
  retryAfter?: number;
  /** Flip the byte at this offset of the file. */
  corruptAt?: number;
  /** Send this many bytes and then nothing. */
  stallAfter?: number;
  ignoreRange?: boolean;
}

export const sha = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

export const bytesOf = (length: number, seed = 1): Uint8Array<ArrayBuffer> =>
  Uint8Array.from({ length }, (_, index) => (index * 31 + seed * 7 + (index >> 8)) % 251);

function send(response: ServerResponse, data: Uint8Array, range: string, fault: Fault): void {
  if (fault.status) {
    const headers = fault.retryAfter === undefined ? {} : { 'retry-after': String(fault.retryAfter) };
    response.writeHead(fault.status, headers).end();
    return;
  }
  const from = fault.ignoreRange ? 0 : Number(/^bytes=(\d+)-$/.exec(range)?.[1] ?? 0);
  const full = Uint8Array.from(data);
  if (fault.corruptAt !== undefined) full[fault.corruptAt] = (full[fault.corruptAt] ?? 0) ^ 1;
  const body = full.subarray(from);
  response.writeHead(fault.ignoreRange ? 200 : 206, { 'content-length': body.length });
  if (fault.cutAfter !== undefined) {
    response.write(body.subarray(0, fault.cutAfter), () => setImmediate(() => response.destroy()));
    return;
  }
  if (fault.stallAfter !== undefined) {
    response.write(body.subarray(0, fault.stallAfter));
    return;
  }
  response.end(body);
}

export async function startServer() {
  const contents = new Map<string, Uint8Array>();
  const faults = new Map<string, { fault: Fault; times: number }[]>();
  const seen: { url: string; range: string }[] = [];
  let packs: PackEntry[] = [];

  const server = createServer((request, response) => {
    const url = request.url ?? '';
    if (url === '/packs/manifest.json') {
      const manifest: PackManifest = { manifestVersion: 1, generatedAt: 'now', packs };
      response.writeHead(200).end(JSON.stringify(manifest));
      return;
    }
    const range = request.headers.range ?? '';
    seen.push({ url, range });
    const data = contents.get(url);
    if (!data) {
      response.writeHead(404).end();
      return;
    }
    const queue = faults.get(url) ?? [];
    const next = queue[0];
    if (next && --next.times === 0) queue.shift();
    send(response, data, range, next?.fault ?? {});
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || !(address instanceof Object)) throw new Error('no port');

  const file = (url: string, data: Uint8Array, chunk?: number): PackFile => {
    contents.set(url, data);
    const base = { url, bytes: data.length, sha256: sha(data) };
    if (!chunk) return base;
    const count = Math.ceil(data.length / chunk);
    const chunkSha256 = Array.from({ length: count }, (_, i) => sha(data.subarray(i * chunk, (i + 1) * chunk)));
    return { ...base, chunk, chunkSha256 };
  };

  return {
    base: `http://127.0.0.1:${address.port}`,
    seen,
    file,
    publish(entries: PackEntry[]): void {
      packs = entries;
    },
    /** The next `times` requests for the url go wrong in this way. */
    fail(url: string, fault: Fault, times = 1): void {
      faults.set(url, [...(faults.get(url) ?? []), { fault, times }]);
    },
    ranges: (url: string): string[] => seen.filter((request) => request.url === url).map((request) => request.range),
    async close(): Promise<void> {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

export type FakeServer = Awaited<ReturnType<typeof startServer>>;

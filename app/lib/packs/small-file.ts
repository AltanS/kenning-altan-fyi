/**
 * One small file: fetched whole, checked, and only then put into the cache. A retry starts again from zero.
 */
import type { PackFile } from '#app/lib/packs/manifest';
import type { JobStorage, Net } from '#app/lib/packs/ports';
import { createReporter, createRetries, onDevice, streamFrom, WrongBytes } from '#app/lib/packs/transfer';

const CONTENT_TYPES = [
  ['.wasm', 'application/wasm'],
  ['.js', 'text/javascript'],
  ['.gz', 'application/gzip'],
] as const;

const contentTypeOf = (url: string): string =>
  CONTENT_TYPES.find(([ending]) => url.endsWith(ending))?.[1] ?? 'application/octet-stream';

export async function downloadSmallFile(opts: {
  file: PackFile;
  cache: Pick<JobStorage, 'putSmall'>;
  net: Net;
  signal?: AbortSignal;
  onProgress?: (received: number) => void;
}): Promise<void> {
  const { file, cache, net, signal } = opts;
  const buffer = new Uint8Array(file.bytes);
  const reporter = createReporter(net, (received) => opts.onProgress?.(received));
  const retries = createRetries(net, signal);
  let filled = 0;

  const accept = async (piece: Uint8Array<ArrayBuffer>): Promise<void> => {
    if (filled + piece.length > file.bytes) throw new WrongBytes(`${file.url} is too long`);
    buffer.set(piece, filled);
    filled += piece.length;
    reporter.at(filled);
  };

  for (let done = false; !done;) {
    filled = 0;
    try {
      await streamFrom({ url: file.url, from: 0, net, signal, accept });
      if (filled < file.bytes) throw new Error('the connection ended early');
      if ((await net.sha256(buffer)) !== file.sha256) throw new WrongBytes(`wrong bytes in ${file.url}`);
      done = true;
    } catch (error) {
      // SAFETY: fetch, the stream and our own code only throw Error objects.
      await retries.after(error as Error);
    }
  }
  reporter.flush();

  // A new 200 answer, because the Cache API refuses the status 206 of the server's answer.
  const headers = { 'content-type': contentTypeOf(file.url), 'content-length': String(file.bytes) };
  await onDevice(() => cache.putSmall(file.url, new Response(buffer, { status: 200, headers })));
}

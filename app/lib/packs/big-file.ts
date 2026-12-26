/**
 * Resumable download of one big file. A chunk is checked before it is written, so the file on the disk only ever
 * holds good chunks, plus at most one torn chunk after a crash, which the next run cuts off.
 */
import type { PackFile } from '#app/lib/packs/manifest';
import type { DiskFile, Net } from '#app/lib/packs/ports';
import {
  createReporter,
  createRetries,
  onDevice,
  streamFrom,
  TransferError,
  WrongBytes,
} from '#app/lib/packs/transfer';

export async function downloadBigFile(opts: {
  file: PackFile;
  disk: DiskFile;
  net: Net;
  signal?: AbortSignal;
  onProgress?: (received: number) => void;
}): Promise<void> {
  const { file, disk, net, signal } = opts;
  const { chunk, chunkSha256 } = file;
  // The schema refuses such an entry, so this is a bug of the caller and not of the network.
  if (!chunk || !chunkSha256) throw new Error(`no chunk hashes for ${file.url}`);

  let at = await onDevice(() => resumePoint(disk, file.bytes, chunk));
  let filled = 0;
  const buffer = new Uint8Array(Math.min(chunk, file.bytes));
  const reporter = createReporter(net, (received) => opts.onProgress?.(received));
  const retries = createRetries(net, signal);
  reporter.at(at);

  const writeChunk = async (length: number): Promise<void> => {
    const data = buffer.subarray(0, length);
    if ((await net.sha256(data)) !== chunkSha256[at / chunk]) throw new WrongBytes(`wrong chunk at ${at}`);
    await onDevice(() => {
      if (disk.write(data, at) !== length) throw new TransferError('no-room');
      disk.flush();
    });
    at += length;
    filled = 0;
    retries.reset();
  };

  const accept = async (piece: Uint8Array<ArrayBuffer>): Promise<void> => {
    let rest = piece;
    while (rest.length > 0 && at < file.bytes) {
      const want = Math.min(chunk, file.bytes - at);
      const taken = rest.subarray(0, want - filled);
      buffer.set(taken, filled);
      filled += taken.length;
      rest = rest.subarray(taken.length);
      reporter.at(at + filled);
      if (filled === want) await writeChunk(want);
    }
  };

  try {
    while (at < file.bytes) {
      filled = 0;
      try {
        await streamFrom({ url: file.url, from: at, net, signal, accept });
        if (at < file.bytes) throw new Error('the connection ended early');
      } catch (error) {
        // SAFETY: fetch, the stream and our own code only throw Error objects.
        await retries.after(error as Error);
      }
    }
  } finally {
    reporter.flush();
  }
}

/** The byte to go on from. Cuts a torn last chunk off. */
function resumePoint(disk: DiskFile, bytes: number, chunk: number): number {
  const size = disk.size();
  if (size === bytes) return bytes;
  const keep = size > bytes ? 0 : size - (size % chunk);
  if (keep !== size) disk.truncate(keep);
  return keep;
}

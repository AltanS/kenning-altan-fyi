/** One job is one pack entry: all its files, under one lock. */
import { downloadBigFile } from '#app/lib/packs/big-file';
import { fileNameOf } from '#app/lib/packs/read';
import type { PackEntry, PackFile } from '#app/lib/packs/manifest';
import type { JobResult } from '#app/lib/packs/messages';
import { lockNameOf, type JobStorage, type Net, type WithLock } from '#app/lib/packs/ports';
import { downloadSmallFile } from '#app/lib/packs/small-file';
import { onDevice, throwIfAborted, TransferError } from '#app/lib/packs/transfer';

interface JobDeps {
  storage: JobStorage;
  withLock: WithLock;
  net: Net;
  signal?: AbortSignal;
  /** Bytes of this entry that are there, also inside a file. */
  onProgress: (received: number) => void;
}

export async function runJob(entry: PackEntry, deps: JobDeps): Promise<JobResult> {
  const result = await deps.withLock(lockNameOf(entry.id), () => fetchEntry(entry, deps));
  return result ?? { ok: false, reason: 'other-tab' };
}

async function fetchEntry(entry: PackEntry, deps: JobDeps): Promise<JobResult> {
  let before = 0;
  try {
    for (const file of entry.files) {
      throwIfAborted(deps.signal);
      const onProgress = (received: number): void => deps.onProgress(before + received);
      await (entry.resumable ? fetchBig(file, deps, onProgress) : fetchSmall(file, deps, onProgress));
      before += file.bytes;
      deps.onProgress(before);
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof TransferError) return { ok: false, reason: error.failure };
    throw error;
  }
}

async function fetchBig(file: PackFile, deps: JobDeps, onProgress: (received: number) => void): Promise<void> {
  const { storage, net, signal } = deps;
  const name = fileNameOf(file.url);
  if ((await onDevice(() => storage.bigSize(name))) === file.bytes) return;
  const disk = await onDevice(() => storage.openPart(name));
  try {
    await downloadBigFile({ file, disk, net, signal, onProgress });
  } finally {
    disk.close();
  }
  await onDevice(() => storage.finishPart(name));
}

async function fetchSmall(file: PackFile, deps: JobDeps, onProgress: (received: number) => void): Promise<void> {
  const { storage, net, signal } = deps;
  if (await onDevice(() => storage.hasSmall(file.url, file.bytes))) return;
  await downloadSmallFile({ file, cache: storage, net, signal, onProgress });
}

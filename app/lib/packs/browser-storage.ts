/** The real Cache API, OPFS and Web Locks. Runs in the page and in the download worker. */
import { PACKS_CACHE } from '#app/lib/packs/manifest';
import type { JobResult } from '#app/lib/packs/messages';
import type { JobStorage, PackStorage } from '#app/lib/packs/ports';
import { OPFS_FOLDER } from '#app/lib/packs/read';

const PART = '.part';

const folder = async (): Promise<FileSystemDirectoryHandle> =>
  (await navigator.storage.getDirectory()).getDirectoryHandle(OPFS_FOLDER, { create: true });

const isMissing = (error: Error): boolean => error.name === 'NotFoundError';

async function sizeOf(name: string): Promise<number | null> {
  try {
    const handle = await (await folder()).getFileHandle(name);
    return (await handle.getFile()).size;
  } catch (error) {
    // SAFETY: the file system API rejects with a DOMException, which is an Error.
    if (isMissing(error as Error)) return null;
    throw error;
  }
}

async function removeFile(name: string): Promise<void> {
  try {
    await (await folder()).removeEntry(name);
  } catch (error) {
    // SAFETY: the file system API rejects with a DOMException, which is an Error.
    if (!isMissing(error as Error)) throw error;
  }
}

export function browserPackStorage(): PackStorage {
  return {
    async hasSmall(url, bytes) {
      const kept = await (await caches.open(PACKS_CACHE)).match(url);
      // The header is ours, small-file.ts writes it after the size was checked.
      return kept?.headers.get('content-length') === String(bytes);
    },
    bigSize: sizeOf,
    partSize: (name) => sizeOf(name + PART),
    async deleteSmall(url) {
      await (await caches.open(PACKS_CACHE)).delete(url);
    },
    async deleteBig(name) {
      await removeFile(name);
      await removeFile(name + PART);
    },
  };
}

export function browserJobStorage(): JobStorage {
  return {
    ...browserPackStorage(),
    async putSmall(url, response) {
      await (await caches.open(PACKS_CACHE)).put(url, response);
    },
    async openPart(name) {
      const file = await (await folder()).getFileHandle(name + PART, { create: true });
      const handle = await file.createSyncAccessHandle();
      return {
        size: () => handle.getSize(),
        truncate: (size) => handle.truncate(size),
        write: (data, at) => handle.write(data, { at }),
        flush: () => handle.flush(),
        close: () => handle.close(),
      };
    },
    async finishPart(name) {
      const file = await (await folder()).getFileHandle(name + PART);
      await removeFile(name);
      await file.move(name);
    },
  };
}

export async function sha256Hex(data: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function withWebLock(name: string, work: () => Promise<JobResult>): Promise<JobResult | null> {
  return navigator.locks.request(name, { ifAvailable: true }, async (lock) => (lock ? work() : null));
}

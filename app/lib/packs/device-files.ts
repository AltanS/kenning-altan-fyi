/** Questions about the files of pack entries. */
import type { PackEntry, PackFile } from '#app/lib/packs/manifest';
import type { PackStorage } from '#app/lib/packs/ports';
import { fileNameOf } from '#app/lib/packs/read';

interface StoredFile {
  file: PackFile;
  resumable: boolean;
}

/** Two entries may share a file, and a big file is found by its name. */
const keyOf = ({ file, resumable }: StoredFile): string => (resumable ? fileNameOf(file.url) : file.url);

export function uniqueFiles(entries: readonly PackEntry[]): Map<string, StoredFile> {
  const stored = entries.flatMap((entry) => entry.files.map((file) => ({ file, resumable: entry.resumable })));
  return new Map(stored.map((item) => [keyOf(item), item]));
}

export function createDeviceFiles(storage: PackStorage) {
  const bytesOf = async ({ file, resumable }: StoredFile): Promise<number> => {
    if (!resumable) return (await storage.hasSmall(file.url, file.bytes)) ? file.bytes : 0;
    const name = fileNameOf(file.url);
    return (await storage.bigSize(name)) ?? (await storage.partSize(name)) ?? 0;
  };
  return {
    async bytes(entries: readonly PackEntry[]): Promise<number> {
      const sizes = await Promise.all([...uniqueFiles(entries).values()].map(bytesOf));
      return sizes.reduce((sum, size) => sum + size, 0);
    },
    /** Every file is there with its full size. */
    async complete(entry: PackEntry): Promise<boolean> {
      const present = await Promise.all(
        entry.files.map(async (file) =>
          entry.resumable ?
            (await storage.bigSize(fileNameOf(file.url))) === file.bytes
          : storage.hasSmall(file.url, file.bytes),
        ),
      );
      return present.every(Boolean);
    },
    async hasPart(entry: PackEntry): Promise<boolean> {
      if (!entry.resumable) return false;
      const sizes = await Promise.all(entry.files.map((file) => storage.partSize(fileNameOf(file.url))));
      const done = await Promise.all(entry.files.map((file) => storage.bigSize(fileNameOf(file.url))));
      return [...sizes, ...done].some((size) => size !== null);
    },
    /** Deletes the files of `old` that no entry of `keep` uses. */
    async drop(old: readonly PackEntry[], keep: readonly PackEntry[]): Promise<void> {
      const kept = uniqueFiles(keep);
      for (const [key, { resumable }] of uniqueFiles(old)) {
        if (kept.has(key)) continue;
        await (resumable ? storage.deleteBig(key) : storage.deleteSmall(key));
      }
    },
  };
}

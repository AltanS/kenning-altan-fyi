/** How an engine reads a pack. Works in the page and in workers. */
import { PACKS_CACHE, PACKS_PATH } from '#app/lib/packs/manifest';

/** Folder in OPFS for big files. The name is not free: wllama reads fast only from its own folder "cache". */
export const OPFS_FOLDER = 'cache';

export class PackFileMissing extends Error {
  constructor(url: string) {
    super(`pack file is not on this device: ${url}`);
    this.name = 'PackFileMissing';
  }
}

/** The last path segment. */
export function fileNameOf(url: string): string {
  return url.slice(url.lastIndexOf('/') + 1);
}

type OpenCache = () => Promise<Pick<Cache, 'match'>>;

const openPacksCache: OpenCache = () => caches.open(PACKS_CACHE);

/** A small pack file from the Cache API, unpacked when its name ends with .gz. */
export async function readPackFile(url: string, open: OpenCache = openPacksCache): Promise<ArrayBuffer> {
  const response = await (await open()).match(url);
  if (!response?.body) throw new PackFileMissing(url);
  if (!url.endsWith('.gz')) return response.arrayBuffer();
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

/** The finished big file. */
export async function openBigFile(url: string): Promise<File> {
  try {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle(OPFS_FOLDER);
    return await (await folder.getFileHandle(fileNameOf(url))).getFile();
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') throw new PackFileMissing(url);
    throw error;
  }
}

/**
 * In a worker: requests for /packs/ are answered from the packs cache first, so a runtime that calls fetch itself
 * works offline. Only the path counts, a runtime may build a full URL with a query.
 */
export function servePacksFromCache(scope: { fetch: typeof fetch }, open: OpenCache = openPacksCache): void {
  const network = scope.fetch.bind(scope);
  scope.fetch = async (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    const { pathname } = new URL(address, 'http://packs.invalid');
    const kept = pathname.startsWith(PACKS_PATH) ? await (await open()).match(pathname) : undefined;
    return kept ?? network(input, init);
  };
}

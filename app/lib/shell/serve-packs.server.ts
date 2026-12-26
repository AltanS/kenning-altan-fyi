/**
 * `/packs/`: the language packs, engines and models that a reader downloads on
 * purpose. They are files in a folder beside the app, named by `PACKS_DIR`.
 *
 * IT SITS BEFORE COMPRESSION, THE SESSION AND THE LOG. The files are compressed
 * already, a download resumes by byte ranges that a second compression would
 * break, and which pack somebody fetched is nobody's business.
 *
 * WITHOUT `PACKS_DIR` every address here answers 404, and the app says that a
 * download is not available.
 */
import { stat } from 'node:fs/promises';
import { basename, join, normalize } from 'node:path';

import express, { Router, type RequestHandler, type Response } from 'express';

/**
 * A name with a content hash in it never changes its content. `no-transform`
 * keeps a proxy from compressing it, which would break the byte ranges.
 */
const IMMUTABLE = 'public, max-age=31536000, immutable, no-transform';

/** The manifest, and any file whose name does not prove that it is immutable. */
const ALWAYS_ASK = 'no-cache';

/** Eight or more hex digits between dots or dashes: `en-de.3f2a9c1d.bin`. */
const HASHED_NAME = /(?:^|[.-])[0-9a-f]{8,64}(?=[.-]|$)/;

/** Above this size a file holds a connection for minutes. */
export const LARGE_FILE_BYTES = 100_000_000;

/** One download and one that resumes after a cut the server has not noticed yet. */
export const MAX_LARGE_DOWNLOADS = 2;

const RETRY_AFTER_SECONDS = 30;

function setPackHeaders(res: Response, path: string): void {
  res.setHeader('Cache-Control', HASHED_NAME.test(basename(path)) ? IMMUTABLE : ALWAYS_ASK);
}

/** The size of a requested file, or 0 when there is none. `express.static` answers for a missing file. */
async function sizeOf({ directory, path }: { directory: string; path: string }): Promise<number> {
  try {
    // A leading slash makes `normalize` stop at the root, so no path leaves the folder.
    const stats = await stat(join(directory, normalize(`/${decodeURIComponent(path)}`)));
    return stats.size;
  } catch {
    return 0;
  }
}

/**
 * At most {@link MAX_LARGE_DOWNLOADS} large files at a time per address, so one
 * client cannot take the whole line. The count is in memory and has no name in it.
 */
function limitLargeDownloads({ directory, largeFileBytes }: { directory: string; largeFileBytes: number }): RequestHandler {
  const openDownloads = new Map<string, number>();

  function release(address: string): void {
    const remaining = (openDownloads.get(address) ?? 1) - 1;
    if (remaining > 0) openDownloads.set(address, remaining);
    if (remaining <= 0) openDownloads.delete(address);
  }

  return async (req, res, next) => {
    const address = req.ip ?? '';
    const isLarge = req.method === 'GET' && (await sizeOf({ directory, path: req.path })) > largeFileBytes;
    if (!isLarge) {
      next();
      return;
    }
    const open = openDownloads.get(address) ?? 0;
    if (open >= MAX_LARGE_DOWNLOADS) {
      res.status(429).setHeader('Retry-After', String(RETRY_AFTER_SECONDS)).end();
      return;
    }
    openDownloads.set(address, open + 1);
    // `close` comes once for a finished answer and once for a reader who left.
    res.once('close', () => release(address));
    next();
  };
}

/**
 * @param directory `PACKS_DIR`, or nothing when this installation has no packs.
 * @param largeFileBytes only a test sets it, because no test wants to write 100 MB.
 */
export function servePacks({
  directory,
  largeFileBytes = LARGE_FILE_BYTES,
}: {
  directory: string | undefined;
  largeFileBytes?: number;
}): Router {
  const router = Router();
  if (directory !== undefined && directory !== '') {
    router.use(limitLargeDownloads({ directory, largeFileBytes }));
    router.use(
      express.static(directory, {
        cacheControl: false,
        dotfiles: 'ignore',
        index: false,
        redirect: false,
        setHeaders: setPackHeaders,
      }),
    );
  }
  // Nothing after this may see the request: the app would answer with a page.
  router.use((_req, res) => {
    res.status(404).setHeader('Cache-Control', 'no-store').end();
  });
  return router;
}

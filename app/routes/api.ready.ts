/**
 * `GET /api/ready`: are the files of the pack manifest there, with the right size?
 *
 * The packs live on a volume that a copy command fills, not in the image. So a
 * deploy can look healthy and serve no translator. This answers that question
 * for a person or a deploy script. IT IS NOT WIRED TO THE RESTART RULE, which
 * stays on `/healthcheck`: a restart cannot bring a missing file back.
 *
 * It compares names and sizes, not hashes. Hashing gigabytes on a request would
 * be a gift to anybody who wants to keep this server busy, and the copy command
 * and every browser check the hash already.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { SERVER_BUILD } from '#app/lib/build-info.server';
import { PACKS_PATH } from '#app/lib/packs/manifest';
import { CONFIG } from '#config';

/** The part of `PackManifest` that can be compared with a folder. */
const manifestSchema = z.object({
  manifestVersion: z.literal(1),
  packs: z.array(z.object({ files: z.array(z.object({ url: z.string().startsWith(PACKS_PATH), bytes: z.number() })) })),
});

type ListedFile = z.infer<typeof manifestSchema>['packs'][number]['files'][number];

type PackProblem =
  | { problem: 'no-manifest' }
  | { problem: 'bad-manifest' }
  | { problem: 'missing'; url: string }
  | { problem: 'wrong-size'; url: string; expected: number; found: number };

export async function loader(): Promise<Response> {
  const problems = await findProblems(CONFIG.packs.dir);
  const ready = problems.length === 0;
  return Response.json(
    { ready, build: SERVER_BUILD.sha, problems },
    { status: ready ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}

async function findProblems(dir: string): Promise<PackProblem[]> {
  const text = await absentAsNull(readFile(join(dir, 'manifest.json'), 'utf8'));
  if (text === null) return [{ problem: 'no-manifest' }];

  const manifest = manifestSchema.safeParse(parseOrNull(text));
  if (!manifest.success) return [{ problem: 'bad-manifest' }];

  const files = manifest.data.packs.flatMap((pack) => pack.files);
  const problems = await Promise.all(files.map((file) => findProblem(dir, file)));
  return problems.filter((problem) => problem !== null);
}

async function findProblem(dir: string, { url, bytes }: ListedFile): Promise<PackProblem | null> {
  const found = await absentAsNull(stat(join(dir, url.slice(PACKS_PATH.length))));
  if (found === null || !found.isFile()) return { problem: 'missing', url };
  if (found.size !== bytes) return { problem: 'wrong-size', url, expected: bytes, found: found.size };
  return null;
}

const absentErrorSchema = z.object({ code: z.enum(['ENOENT', 'ENOTDIR']) });

/** Only "not there" becomes `null`. A folder this process may not read is a fault of the server, and says so. */
async function absentAsNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (cause) {
    if (absentErrorSchema.safeParse(cause).success) return null;
    throw cause;
  }
}

function parseOrNull(text: string): ReturnType<typeof JSON.parse> {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

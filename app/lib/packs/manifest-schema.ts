/**
 * The manifest comes over the network and from storage, so it is parsed. One broken or unknown entry is dropped
 * and the rest stays, because a new pack kind on the server must not take the old packs away from an old app.
 */
import { z } from 'zod';

import { LANGS } from '#app/lib/lang';
import { PACKS_PATH, type PackEntry, type PackManifest } from '#app/lib/packs/manifest';

const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/);
const lang = z.enum(LANGS);

const fileSchema = z.object({
  url: z
    .string()
    .startsWith(PACKS_PATH)
    .refine((url) => !url.includes('..') && !url.endsWith('/')),
  bytes: z.int().positive(),
  sha256: sha256Schema,
  chunk: z.int().positive().optional(),
  chunkSha256: z.array(sha256Schema).optional(),
});

export const packEntrySchema: z.ZodType<PackEntry> = z
  .object({
    id: z.string().min(1),
    kind: z.enum(['engine', 'mt', 'lexicon', 'course', 'sentences', 'lm']),
    version: z.string().min(1),
    files: z.array(fileSchema).min(1),
    pair: z.object({ from: lang, to: lang }).optional(),
    lang: lang.optional(),
    requires: z.array(z.string()),
    resumable: z.boolean(),
    runtime: z.enum(['litert', 'wllama']).optional(),
    licence: z.string(),
    attribution: z.string(),
  })
  .refine(
    (entry) =>
      !entry.resumable ||
      entry.files.every(
        (file) => file.chunk !== undefined && file.chunkSha256?.length === Math.ceil(file.bytes / file.chunk),
      ),
    { message: 'a resumable file needs one hash per chunk' },
  );

const manifestSchema = z.object({
  manifestVersion: z.literal(1),
  generatedAt: z.string(),
  packs: z.array(z.json()),
});

const jsonText = z.string().transform((text, context) => {
  try {
    return z.json().parse(JSON.parse(text));
  } catch {
    context.addIssue({ code: 'custom', message: 'not JSON' });
    return z.NEVER;
  }
});

/** null when the text is no manifest at all. */
export function parseManifest(text: string): PackManifest | null {
  const parsed = jsonText.pipe(manifestSchema).safeParse(text);
  if (!parsed.success) return null;
  const packs = parsed.data.packs.flatMap((raw) => {
    const entry = packEntrySchema.safeParse(raw);
    return entry.success ? [entry.data] : [];
  });
  return { ...parsed.data, packs };
}

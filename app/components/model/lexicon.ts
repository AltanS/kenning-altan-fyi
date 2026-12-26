/** The concepts of the word list pack, for the screens that pick a phrase from it. */
import { z } from 'zod';

import type { Concept } from '#app/lib/dictionary/contracts';
import type { DevicePacks } from '#app/lib/packs/client';
import { conceptSchema } from '../../../content/schema';

const packSchema = z.object({ concepts: z.array(conceptSchema) });

export interface LexiconSource {
  packs: Pick<DevicePacks, 'listed' | 'installed'>;
  read: (url: string) => Promise<ArrayBuffer>;
}

/** null while the word list is not on this device. It starts no download. */
export async function readConcepts({ packs, read }: LexiconSource): Promise<Concept[] | null> {
  const manifest = await packs.listed();
  const listed = manifest?.packs.find((pack) => pack.kind === 'lexicon');
  if (listed === undefined) return null;
  const url = (await packs.installed(listed.id))?.files[0]?.url;
  if (url === undefined) return null;
  const text = new TextDecoder().decode(await read(url));
  return packSchema.parse(JSON.parse(text)).concepts;
}

/**
 * The fingerprint of the way of asking: the row of the table, its guards, and the code that builds the prompt and reads
 * the answer. A result of another way says nothing about this one. The page has no source code to read, so
 * scripts/ai-gates/ask-hashes.ts writes the values down, and a test tells when they are old.
 */
import { z } from 'zod';

import type { ModelClass, TutorMove } from '#app/lib/ai/tutor/ask-table';
import { askHashKey } from './ask-hash-key';
import hashesFile from './ask-hashes.json';

const HASHES = z.record(z.string(), z.string().length(64)).parse(hashesFile);

export function askHashOf(asked: { move: TutorMove; cls: ModelClass; family: string }): string {
  const found = HASHES[askHashKey(asked, asked.family)] ?? HASHES[askHashKey(asked)];
  if (found === undefined) throw new Error('ask-hashes.json has no value for "' + askHashKey(asked) + '".');
  return found;
}

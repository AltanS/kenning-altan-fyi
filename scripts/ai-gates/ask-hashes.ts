/**
 * Writes app/lib/ai/tutor/ask-hashes.json, the fingerprints of the ways of asking. Run it after a change of a row of the
 * ask table, of a prompt or of a guard. Results with another fingerprint are then no longer shown.
 *
 *   node --import tsx scripts/ai-gates/ask-hashes.ts
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { allAskHashes, REPO_DIR } from './hash';

export const ASK_HASHES_FILE = join(REPO_DIR, 'app/lib/ai/tutor/ask-hashes.json');

export const askHashesText = (): string => `${JSON.stringify(allAskHashes(), null, 2)}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const before = readFileSync(ASK_HASHES_FILE, 'utf8');
  const now = askHashesText();
  writeFileSync(ASK_HASHES_FILE, now);
  console.log(before === now ? 'Nothing has changed.' : 'The file is new. Look which results of results.json still count.');
}

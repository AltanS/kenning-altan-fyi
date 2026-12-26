import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { readRequest, type PageRequest, type ReadRequestInput } from '#app/lib/page/request';

/** A slow word list is not waited for longer than this. A tap still counts as a tap for the browser after it. */
const LIST_PATIENCE_MS = 1500;

export interface ReadPatientlyInput extends Omit<ReadRequestInput, 'lexicon'> {
  readLexicon: () => Promise<Lexicon | null>;
}

/**
 * What the reader asked for, while the word list is still on its way. The list decides whether an engine is
 * needed, so it is asked first: nobody should pay for a download when the phrasebook has the answer.
 */
export async function readPatiently({ readLexicon, ...asked }: ReadPatientlyInput): Promise<PageRequest> {
  const lexicon = await Promise.race([
    readLexicon(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), LIST_PATIENCE_MS)),
  ]);
  return readRequest({ ...asked, lexicon });
}

import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { readRequest, type PageRequest, type ReadRequestInput } from '#app/lib/page/request';
import type { PageServices } from '#app/lib/page/services';

/** With an engine on the device a slow word list is not waited for longer than this: the engine can answer. */
const ENGINE_WAITS_MS = 1500;
/**
 * Without one the other answer is a download of 20 MB, and the list is a hundredth of that. So the tap waits for
 * the list, but not for ever: a download can hang, and then the reader must see what else is possible.
 */
const LIST_PATIENCE_MS = 8000;

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** The word list, waited for as long as it is on its way. null only when it does not come. */
export async function arrivingLexicon(
  services: Pick<PageServices, 'lexicon' | 'isLexiconComing'>,
): Promise<Lexicon | null> {
  const list = await services.lexicon();
  return list === null && services.isLexiconComing() ? arrivingLexicon(services) : list;
}

export interface ReadPatientlyInput extends Omit<ReadRequestInput, 'lexicon'> {
  readLexicon: () => Promise<Lexicon | null>;
  /** Whether the engine for this request is on the device. */
  isEngineReady: (request: PageRequest) => Promise<boolean>;
}

/**
 * What the reader asked for, while the word list is still on its way. The list decides whether an engine is
 * needed, so it is asked first: nobody should pay for a download when the phrasebook has the answer.
 */
export async function readPatiently({
  readLexicon,
  isEngineReady,
  ...asked
}: ReadPatientlyInput): Promise<PageRequest> {
  const withoutList = readRequest({ ...asked, lexicon: null });
  const giveUp = async (): Promise<null> => {
    await pause(ENGINE_WAITS_MS);
    if (!(await isEngineReady(withoutList))) await pause(LIST_PATIENCE_MS - ENGINE_WAITS_MS);
    return null;
  };
  return readRequest({ ...asked, lexicon: await Promise.race([readLexicon(), giveUp()]) });
}

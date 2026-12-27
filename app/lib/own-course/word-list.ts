/** The word list of this device for the code checks of the maker. The worker reaches no file, so the page reads it. */
import type { Lang } from '#app/lib/lang';
import { deviceLearning } from '#app/lib/page/device-services';
import { appStore } from '#app/lib/store/app-store';
import { knownWords, type KnownWord } from './forms/known-words';

/** null while the list is not on this device. */
export async function wordsHere(lang: Lang): Promise<KnownWord[] | null> {
  const pack = await deviceLearning(appStore).content.lexiconPack();
  return pack === null ? null : knownWords(pack.concepts, lang);
}

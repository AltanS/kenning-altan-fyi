/** Values of this device that the old screens keep: the language pair, and the day of the last nudge. */
import { writeLanguagePairCookie, type LanguagePair } from '#app/lib/dictionary/language-pair';
import { reportError } from '#app/lib/report-error';
import { appDevice } from '#app/lib/store/app-device';
import type { StoreOption } from './rows';

/** Both sides or neither. Half a pair would send the reader into a direction that nobody chose. */
export async function getLanguagePair({ store = appDevice.store }: StoreOption = {}): Promise<LanguagePair | null> {
  const [source, target] = await Promise.all([store.kv.get('sourceLanguage'), store.kv.get('targetLanguage')]);
  return source === undefined || target === undefined ? null : { source, target };
}

export async function setLanguagePair(pair: LanguagePair, { store = appDevice.store }: StoreOption = {}): Promise<void> {
  await store.kv.set('sourceLanguage', pair.source);
  await store.kv.set('targetLanguage', pair.target);
}

/**
 * The one writer of the pair. The cookie goes first and at once, because the next document of the server
 * reads it. A store that does not open costs the reader a preference, so it is reported and goes no further.
 */
export async function persistLanguagePair(pair: LanguagePair, options: StoreOption = {}): Promise<void> {
  writeLanguagePairCookie(pair);
  try {
    await setLanguagePair(pair, options);
  } catch (cause) {
    reportError(cause, { scope: 'persist-language-pair' });
  }
}

export async function getNudgeShownOn({ store = appDevice.store }: StoreOption = {}): Promise<string | null> {
  return (await store.kv.get('nudgeShownOn')) ?? null;
}

export async function markNudgeShown(today: string, { store = appDevice.store }: StoreOption = {}): Promise<void> {
  await store.kv.set('nudgeShownOn', today);
}

/** One entry of the dictionary file the reader added. It is read here, on this device, and shown. It goes nowhere else. */
import type { WordQuery } from '#app/lib/dictionary/contracts';
import type { DeviceAnswer } from '#app/lib/dictionary/lookup';
import { pairKey } from '#app/lib/lang';
import { lookupDeviceEntry, type DictionaryStorage } from '#app/lib/local-dictionary/device-dictionary-store';

export async function readDeviceEntry(
  storage: DictionaryStorage,
  { surface, lang, into }: WordQuery,
): Promise<DeviceAnswer | null> {
  const hit = await lookupDeviceEntry(storage, { pair: pairKey(lang, into), from: lang, query: surface });
  if (hit === null || hit.entry.translations.length === 0) return null;
  const { entry, meta } = hit;
  // The licence asks for the credit wherever the data is shown, so it travels with the answer.
  return {
    headword: entry.written,
    translations: entry.translations,
    attribution: `${meta.sourceName}, ${meta.sourceLicence}`,
  };
}

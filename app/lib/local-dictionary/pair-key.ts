/** Reads the key of a device dictionary, such as `en-de`, back into its two languages. */
import { isLang, type Lang } from '#app/lib/lang';

const PAIR_KEY_PATTERN = /^(?<from>[a-z]{2})-(?<to>[a-z]{2})$/u;

/** A dictionary answers one direction: `en-de` has English words with German meanings and nothing for the reverse. */
export interface DictionaryDirection {
  from: Lang;
  to: Lang;
}

/** `null` for everything that is not two served, different languages. */
export function parsePairKey(value: string): DictionaryDirection | null {
  const groups = PAIR_KEY_PATTERN.exec(value)?.groups;
  if (groups === undefined) return null;
  const { from, to } = groups;
  if (from === undefined || to === undefined || !isLang(from) || !isLang(to)) return null;
  if (from === to) return null;
  return { from, to };
}

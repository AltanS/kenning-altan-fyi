/** A second translation beside the one of the engine, for every pair of the four languages. */
import { pairKey, type Lang, type PairKey } from '#app/lib/lang';
import { LANGUAGE_NAMES, type Prompt } from './move';

const MEANING = 'Keep the meaning exactly, including negation, who does what, time and quantities.';
const IDIOMS = 'Translate idioms and fixed phrases with the natural equivalent in the target language, never word for word.';

const TURKISH_GERMAN =
  'Keep the register: German du is Turkish sen. German Sie (formal you) and ihr (several people) are Turkish siz. Turkish sen is German du. Turkish siz is German Sie when one person is addressed politely, and ihr when several friends are addressed.';
const REGISTER = 'Keep the register: informal stays informal (du, tú, sen), polite stays polite (Sie, usted, siz).';

/** The pairs where the blind test found its own rule for "you". */
const OWN_REGISTER: ReadonlySet<PairKey> = new Set<PairKey>(['de-tr', 'tr-de']);

export interface TranslationInput {
  text: string;
  from: Lang;
  to: Lang;
}

export function secondTranslation({ text, from, to }: TranslationInput): Prompt {
  const source = LANGUAGE_NAMES[from];
  const target = LANGUAGE_NAMES[to];
  const register = OWN_REGISTER.has(pairKey(from, to)) ? TURKISH_GERMAN : REGISTER;
  return {
    system: `You are a professional translator between ${source} and ${target}. ${MEANING} ${register} ${IDIOMS}`,
    messages: [{ role: 'user', content: `Translate from ${source} to ${target}. Reply with the translation only.\n\n${text}` }],
  };
}

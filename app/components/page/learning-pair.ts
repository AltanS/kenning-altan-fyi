/**
 * The Translate box follows the language that is learned. Who switches to German in the sidebar translates into
 * German next, and need not say it a second time. The box keeps any other pair that is picked there after that.
 */
import type { Lang } from '#app/lib/lang';
import { partnerLanguage, type Pair } from '#app/lib/page/pair';
import type { Store } from '#app/lib/store/ports';

export interface LearningPairInput {
  /** The language that is learned. */
  lang: Lang;
  /** The language of the interface. */
  ui: Lang;
  /** What stands on the left now. "Detect" was picked by the reader, and it works for every language. */
  from: Pair['from'] | null;
}

/** From the language of the interface into the learned one. Who learns that very language gets the other way round. */
export function learningPair({ lang, ui, from }: LearningPairInput): Pair {
  if (from === 'detect') return { from, to: lang };
  return { from: lang === ui ? partnerLanguage(lang) : ui, to: lang };
}

/** For the next time that Translate opens. A reader who never picked a pair has none to change. */
export async function keepLearningPair(
  store: Pick<Store, 'kv'>,
  { lang, ui }: Omit<LearningPairInput, 'from'>,
): Promise<void> {
  const from = await store.kv.get('sourceLanguage');
  if (from === undefined) return;
  const pair = learningPair({ lang, ui, from });
  await Promise.all([store.kv.set('sourceLanguage', pair.from), store.kv.set('targetLanguage', pair.to)]);
}

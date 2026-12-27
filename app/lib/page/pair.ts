/** The two languages of the box, and which one of them the reader studies. */
import type { Lang } from '#app/lib/lang';

export interface Pair {
  from: Lang | 'detect';
  to: Lang;
}

export interface Direction {
  from: Lang;
  to: Lang;
}

/** The other side when both sides are the same language. */
export function partnerLanguage(language: Lang): Lang {
  return language === 'en' ? 'de' : 'en';
}

/** For a first visit: from the language of the interface into Turkish, as the example under the box. */
export function firstPair(ui: Lang): Pair {
  return { from: ui, to: ui === 'tr' ? 'en' : 'tr' };
}

/** A language cannot stand on both sides. The side that was not touched gives way, to the old language when it can. */
export function withFrom(pair: Pair, from: Pair['from']): Pair {
  if (from !== pair.to) return { from, to: pair.to };
  return { from, to: pair.from === 'detect' || pair.from === from ? partnerLanguage(from) : pair.from };
}

export function withTo(pair: Pair, to: Lang): Pair {
  if (to !== pair.from) return { from: pair.from, to };
  return { from: pair.to === to ? partnerLanguage(to) : pair.to, to };
}

/** `detected` is the language of the text in the box, null while nobody knows. */
export function swapped(pair: Pair, detected: Lang | null, ui: Lang): Pair {
  const source = pair.from === 'detect' ? (detected ?? ui) : pair.from;
  return { from: pair.to, to: source === pair.to ? partnerLanguage(pair.to) : source };
}

/** Text that is already in the target language goes the other way: the reader wants to understand it. */
export function directionOf(pair: Pair, detected: Lang, ui: Lang): Direction {
  if (pair.from !== 'detect') return { from: pair.from, to: pair.to };
  if (detected !== pair.to) return { from: detected, to: pair.to };
  return { from: detected, to: detected === ui ? partnerLanguage(ui) : ui };
}

/**
 * The language whose words can be tapped, on either side of the arrow: the one the reader is learning,
 * else the one that is not the language of the interface.
 */
export function studiedSide({ from, to }: Direction, { active, ui }: { active: Lang | null; ui: Lang }): Lang {
  if (active === from || active === to) return active;
  return to === ui ? from : to;
}

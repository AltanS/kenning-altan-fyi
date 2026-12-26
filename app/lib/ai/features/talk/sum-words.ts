/** What code reads in an order: numbers, units, "another", "a few". The patterns are in the letters of `keyOf`. */
import { hasNegation, tellingWords } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer } from '#app/lib/tutor/types';

const numbers = (pairs: string) =>
  new Map(
    pairs.split(' ').map((pair) => {
      const [word, value] = pair.split(':');
      return [word, Number(value)] as const;
    }),
  );

const NUMBER = {
  de: numbers('ein:1 eine:1 einen:1 einem:1 eins:1 zwei:2 drei:3 vier:4 funf:5 sechs:6 sieben:7 acht:8 neun:9 zehn:10'),
  en: numbers('a:1 an:1 one:1 two:2 three:3 four:4 five:5 six:6 seven:7 eight:8 nine:9 ten:10'),
  es: numbers('un:1 una:1 uno:1 dos:2 tres:3 cuatro:4 cinco:5 seis:6 siete:7 ocho:8 nueve:9 diez:10'),
  tr: numbers('bir:1 iki:2 uc:3 dort:4 bes:5 alti:6 yedi:7 sekiz:8 dokuz:9 on:10'),
} satisfies Record<Lang, Map<string, number>>;

/** "A half", "a few", "one and a half": code gives the single prices then. */
export const VAGUE = {
  de: /\b(halb\w*|paar|ein(ige|ein)?halb|einige|mehrere|dutzend)\b/,
  en: /\b(half|few|some|several|couple|dozen)\b/,
  es: /\b(medi[oa]|par|algun\w*|vari[oa]s|docena)\b/,
  tr: /\b(yarim|bucuk|birkac|biraz|duzine)\b/,
} satisfies Record<Lang, RegExp>;

export const MORE = {
  de: /\b(noch|weitere\w*|auch)\b/,
  en: /\b(another|more|too|also)\b/,
  es: /\b(otr[oa]s?|mas|tambien)\b/,
  tr: /\b(daha|da|de)\b/,
} satisfies Record<Lang, RegExp>;

export const UNITS = {
  de: /^(kilo|stucke?|mal|portion(en)?|tasse[n]?|glas|glaser)$/,
  en: /^(kilos?|pieces?|slices?|cups?|glass(es)?|times)$/,
  es: /^(kilos?|trozos?|tazas?|vasos?|veces)$/,
  tr: /^(kilo|dilim|parca|tane|bardak|fincan|porsiyon)$/,
} satisfies Record<Lang, RegExp>;

export const NIGHTS = {
  de: /^(nacht|nachte|nachten)$/,
  en: /^nights?$/,
  es: /^noches?$/,
  tr: /^gece(lik|ligine)?$/,
} satisfies Record<Lang, RegExp>;

export const PEOPLE = {
  de: /^(person|personen|leute|erwachsene)$/,
  en: /^(person|persons|people|adults?)$/,
  es: /^(personas?|adultos?)$/,
  tr: /^kisi\w*$/,
} satisfies Record<Lang, RegExp>;

export const FOR = { de: /^fur$/, en: /^for$/, es: /^para$/, tr: /^$/ } satisfies Record<Lang, RegExp>;

/** What may stand between a number and its thing: "zwei Kilo Äpfel", "two big coffees". A joiner ends the search. */
export const JOINERS = new Set(['und', 'and', 'y', 'e', 've', 'mit', 'with', 'con', 'ile', 'oder', 'or', 'o']);

export function numberOf(word: string, lang: Lang): number | undefined {
  return NUMBER[lang].get(word) ?? (/^\d{1,2}$/.test(word) ? Number(word) : undefined);
}

/** The words that name a thing of the card, without the phrases that refuse it. */
export function thingWords(answer: TalkAnswer, lang: Lang): Set<string> {
  const phrases = answer.phrases.filter((phrase) => !hasNegation(phrase, lang));
  return tellingWords(phrases.join(' ').replaceAll('*', ' '), lang);
}

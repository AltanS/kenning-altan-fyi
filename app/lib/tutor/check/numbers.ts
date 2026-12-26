import type { Lang } from '#app/lib/lang';

/** 0 to 20 as written in each language, German already with ae, oe, ue. "1" stays a digit: ein, eine and one are articles too. */
const NUMBERS = {
  en: 'zero 1 two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty',
  de: 'null 1 zwei drei vier fuenf sechs sieben acht neun zehn elf zwoelf dreizehn vierzehn fuenfzehn sechzehn siebzehn achtzehn neunzehn zwanzig',
  es: 'cero 1 dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte',
  tr: 'sıfır 1 iki üç dört beş altı yedi sekiz dokuz on on_bir on_iki on_üç on_dört on_beş on_altı on_yedi on_sekiz on_dokuz yirmi',
} as const satisfies Record<Lang, string>;

/** Writes the digits of normalised text as words, so "um 7 Uhr" and "um sieben Uhr" are one answer. */
export function spellDigits(text: string, lang: Lang): string {
  const words = NUMBERS[lang].split(' ');
  return text.replace(/\d+/gu, (digits) => words[Number(digits)]?.replace('_', ' ') ?? digits);
}

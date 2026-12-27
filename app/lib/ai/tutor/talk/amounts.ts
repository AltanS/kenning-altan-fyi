/** The sums that a partner may say without the card holding them: "zwei Nächte" for a price of one night. */

/** "3", "2 Euro 50", "3.20". */
const AMOUNT = /(\d+)(?:[.,:](\d{2})(?!\d)|\s+(?:euros?|pounds?|dollars?|lira)\s+(\d{2})(?!\d))?/giu;
/** Half of an amount, and up to six of a thing: nobody in a scene of ours orders more. */
const FACTORS = [0.5, 1, 2, 3, 4, 5, 6];

function centsIn(text: string): number[] {
  return [...text.matchAll(AMOUNT)].map(([, whole, small, after]) => Number(whole) * 100 + Number(small ?? after ?? 0));
}

const written = (cents: number): string => {
  const small = cents % 100;
  return small === 0 ? String(cents / 100) : `${Math.floor(cents / 100)} ${String(small).padStart(2, '0')}`;
};

/**
 * Every number of the texts, two to six times it, half of it, and two of these together. In 7,900 lines of the bench
 * the guard without these stopped 131, and the judges found nothing wrong in 92 of them.
 */
export function sumsOf(texts: readonly string[]): string {
  const known = [...new Set(texts.flatMap(centsIn))];
  const single = [...new Set(known.flatMap((cents) => FACTORS.map((factor) => cents * factor)))].filter(Number.isInteger);
  const pairs = single.flatMap((one) => single.map((other) => one + other));
  return [...new Set([...single, ...pairs])].map(written).join(' ');
}

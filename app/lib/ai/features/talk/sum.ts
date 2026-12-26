/** What the learner has to pay. Code adds it up, because the model adds up wrong. */
import type { TalkLine } from '#app/lib/ai/contracts';
import { asksForSomething, asksHowItIs } from '#app/lib/ai/features/talk/question';
import { thingWords } from '#app/lib/ai/features/talk/sum-words';
import { timesOf } from '#app/lib/ai/features/talk/times';
import { hasNegation, keyOf, sentencesOf, tellingWords } from '#app/lib/ai/features/talk/words';
import type { Lang } from '#app/lib/lang';
import type { TalkAnswer } from '#app/lib/tutor/types';

/** "2 Euro 50", "3.20 euros". */
const MONEY = /(\d+)(?:[.,](\d{2}))?\s*(euros?|pounds?|dollars?|lira)(?:\s+(\d{2})(?!\d))?/giu;

export interface Amount {
  cents: number;
  unit: string;
}

/** null: the price sentence holds no amount, or more than one. */
export function amountIn(price: string): Amount | null {
  const found = [...price.matchAll(MONEY)];
  const [match] = found;
  if (match === undefined || found.length !== 1) return null;
  const [, whole, decimals, unit, small] = match;
  return { cents: Number(whole) * 100 + Number(decimals ?? small ?? 0), unit: unit.toLowerCase().replace(/s$/, '') };
}

function written({ cents, unit }: Amount, lang: Lang): string {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  // "1 euro", "2 euros". German and Turkish keep one form.
  const plural = (lang === 'en' || lang === 'es') && whole !== 1 ? `${unit}s` : unit;
  const word = lang === 'de' ? plural.slice(0, 1).toUpperCase() + plural.slice(1) : plural;
  const small = rest === 0 ? '' : ` ${String(rest).padStart(2, '0')}`;
  return `${whole} ${word}${small}`;
}

const TOTAL = {
  de: (sum) => `Das macht zusammen ${sum}.`,
  en: (sum) => `That is ${sum} altogether.`,
  es: (sum) => `En total son ${sum}.`,
  tr: (sum) => `Hepsi ${sum}.`,
} satisfies Record<Lang, (sum: string) => string>;

/** A wish for a thing. In the letters of `keyOf`. */
const WISH = {
  de: /\b(nehm\w*|nimmt|mocht\w*|hatten?|will|wollen|brauch\w*|bekomm\w*|trink\w*|bitte)\b/,
  en: /\b(take|takes|want|wants|would like|need|needs|will have|has|have|get|please)\b/,
  es: /\b(tom[ao]\w*|quier\w*|quer\w*|llev\w*|necesit\w*|pon\w*|para|por favor)\b/,
  tr: /\b(istiyor\w*|ister\w*|al[ai]\w*|aliyor\w*|olsun|lutfen|icin|icece\w*)\b/,
} satisfies Record<Lang, RegExp>;

interface Bill {
  /** The settled answers. */
  answers: readonly TalkAnswer[];
  /** Every answer of the card. */
  all?: readonly TalkAnswer[];
  lines: readonly TalkLine[];
  lang: Lang;
}

/** "Mein Bruder nimmt Kuchen." when no phrase of the card settled the cake: a total without it would be wrong. */
function overheard({ answers, all = answers, lines, lang }: Bill): TalkAnswer[] {
  const open = all.filter((answer) => answer.price !== undefined && !answers.includes(answer));
  const things = new Map(all.map((answer) => [answer, thingWords(answer, lang)]));
  const wished = lines
    .filter((line) => line.who === 'learner')
    .flatMap((line) => sentencesOf(line.text, lang))
    .filter(
      (sentence) =>
        !asksForSomething(sentence, lang) &&
        !asksHowItIs(sentence, lang) &&
        !hasNegation(sentence, lang) &&
        WISH[lang].test(keyOf(sentence, lang)),
    )
    .flatMap((sentence) => Array.from(tellingWords(sentence, lang)))
    .filter((word) => !WISH[lang].test(word));
  return open.filter((answer) =>
    wished.some(
      (word) =>
        things.get(answer)?.has(word) === true &&
        all.every((other) => other === answer || things.get(other)?.has(word) !== true),
    ),
  );
}

/** null: nothing with a price is settled. Without a sure count the single prices stand, and no total. */
export function sumLine(bill: Bill): string | null {
  const { answers, lines, lang } = bill;
  const priced = answers.filter((answer) => answer.price !== undefined);
  const extra = overheard(bill);
  if (extra.length > 0) return [...priced, ...extra].map((answer) => answer.price).join(' ');
  if (priced.length === 0) return null;
  const prices = [...new Set(priced.flatMap((answer) => answer.price ?? []))].join(' ');
  const times = timesOf({ answers: priced, lines, lang });
  const amounts = priced.map((answer) => ({ id: answer.id, amount: amountIn(answer.price ?? '') }));
  const unit = amounts[0]?.amount?.unit;
  if (times === null || unit === undefined || amounts.some(({ amount }) => amount?.unit !== unit)) return prices;
  const cents = amounts.reduce((sum, { id, amount }) => sum + (amount?.cents ?? 0) * (times.get(id) ?? 1), 0);
  return TOTAL[lang](written({ cents, unit }, lang));
}

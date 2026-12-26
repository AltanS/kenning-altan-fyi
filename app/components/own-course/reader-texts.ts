/** What stands on the page for one exercise that is read and not solved. */
import type { Lang, MarkedPart } from '#app/lib/lang';
import type { OwnItem } from '#app/lib/own-course/format';
import { expand } from '#app/lib/tutor/check/expand';
import { GAP_MARK } from '#app/lib/tutor/types';

export interface ItemTexts {
  /** The whole sentence. The answer in it is the inked part. */
  solved: MarkedPart[];
  /** Every other answer that the app takes. */
  alsoRight: string[];
  /** The wrong answers that the course has foreseen. */
  mistakes: string[];
  /** Answers that are no mistake and not what the exercise asks for, each with what the app says to it. */
  others: { answers: string[]; says: string }[];
}

export function itemTexts(item: OwnItem, lang: Lang): ItemTexts {
  const [answer = '', ...alsoRight] = writtenOut(item.answers, lang);
  const mistakes = writtenOut(item.wrong.map((wrong) => wrong.answer), lang);
  const others = item.other.map((other) => ({ answers: writtenOut([other.answer], lang), says: other.says }));
  return { solved: solvedSentence(item, answer), alsoRight, mistakes, others };
}

/** "(Ben) geldim." stands for "Geldim." and "Ben geldim.", and both are shown. */
function writtenOut(patterns: readonly string[], lang: Lang): string[] {
  return [...new Set(patterns.flatMap((pattern) => expand(pattern, lang)))];
}

function solvedSentence(item: OwnItem, answer: string): MarkedPart[] {
  const inked = { text: answer, inked: true };
  if (item.type === 'order' || item.type === 'translate') return [inked];
  const [before = '', ...after] = item.sentence.split(GAP_MARK);
  return [{ text: before, inked: false }, inked, { text: after.join(GAP_MARK), inked: false }];
}

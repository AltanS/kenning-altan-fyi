/**
 * Marks the part of a form that a learner has to look at (content/STYLE.md, "Inked parts").
 * The bars go around the ending and around a vowel that changes: "steh|e|", "f|ä|hr|t|", "H|ä|us|er|".
 */
import { INK_MARK, type Marked } from '#app/lib/lang';

/** Below this share of kept letters the whole word is new ("go, went"), and nothing is marked. */
const MIN_KEPT = 0.5;
/** A changed middle is a vowel or two ("o" to "ue"). A longer gap means another word. */
const MAX_CHANGE = 3;

function bar(text: string): Marked {
  return text === '' ? '' : INK_MARK + text + INK_MARK;
}

/** Joins two inked neighbours, so that "|ge||ge|" is one mark. */
export function joinInk(...parts: readonly string[]): Marked {
  return parts.join('').replaceAll(INK_MARK + INK_MARK, '');
}

export function ending(stem: string, suffix: string): Marked {
  return stem + bar(suffix);
}

export function inked(text: string): Marked {
  return bar(text);
}

function commonPrefix(a: string, b: string): number {
  let length = 0;
  while (length < Math.min(a.length, b.length) && a[length] === b[length]) length += 1;
  return length;
}

/** Compares a form with its stem and marks what is different. Equal texts carry no mark. */
export function ink(stem: string, form: string): Marked {
  if (stem === '') return form;
  const kept = commonPrefix(stem, form);
  if (kept === stem.length) return ending(stem, form.slice(kept));
  const head = form.slice(0, kept);
  const stemRest = stem.slice(kept);
  const formRest = form.slice(kept);
  for (let skip = 1; skip < stemRest.length; skip += 1) {
    const tail = stemRest.slice(skip);
    const at = formRest.indexOf(tail);
    const isShortChange = at > 0 && at <= MAX_CHANGE;
    if (isShortChange && (kept + tail.length) / stem.length >= MIN_KEPT) {
      return joinInk(head, bar(formRest.slice(0, at)), tail, bar(formRest.slice(at + tail.length)));
    }
  }
  return kept / stem.length >= MIN_KEPT ? ending(head, formRest) : form;
}

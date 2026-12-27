/** Which words of a line are the other ones, and whether that one word can be practised. */
import type { Suggestion } from '#app/lib/ai/tutor/contracts';
import type { MarkedPart } from '#app/lib/lang';

/** A longer line gives no gap that can be read at once (PracticeDoor). */
const MOST_WORDS = 14;

const LETTER = /[\p{L}\p{N}]/u;
const EDGES = /^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu;

const wordsOf = (text: string): string[] => text.split(/\s+/u).filter((word) => LETTER.test(word));

/** The place of these words as whole words: "un" is not in "algún". */
function placeOf(text: string, words: string): number {
  if (words === '') return -1;
  for (let at = text.indexOf(words); at !== -1; at = text.indexOf(words, at + 1)) {
    const isInside = LETTER.test(text.charAt(at - 1)) || LETTER.test(text.charAt(at + words.length));
    if (!isInside) return at;
  }
  return -1;
}

/** The line with the changed words in ink. They come in the order of the line. */
export function inkChanges(line: string, changed: readonly string[]): MarkedPart[] {
  const parts: MarkedPart[] = [];
  let rest = line;
  for (const words of changed) {
    const at = placeOf(rest, words);
    if (at === -1) continue;
    parts.push({ text: rest.slice(0, at), inked: false }, { text: words, inked: true });
    rest = rest.slice(at + words.length);
  }
  return [...parts, { text: rest, inked: false }].filter(({ text }) => text !== '');
}

/** The one word that is different, as the learner will meet it. null: this line gives no gap to practise. */
export function practiceWord({ changed, better }: Pick<Suggestion, 'changed' | 'better'>): string | null {
  const [change, ...others] = changed;
  if (change === undefined || others.length > 0) return null;
  const isOneWord = wordsOf(change.to).length === 1 && wordsOf(change.from).length <= 1;
  if (!isOneWord || wordsOf(better).length > MOST_WORDS) return null;
  return change.to.replaceAll(EDGES, '');
}

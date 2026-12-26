import { lowerCaseFor } from '#app/lib/dictionary/locale-fold';
import type { LearnerItem } from '#app/lib/store/ports';
import { GAP_MARK, type GapItem } from '#app/lib/tutor/types';

const MAX_SENTENCE_WORDS = 14;
const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu;

/**
 * The sentence a word was opened in, with that word cut out. Only when the word as it stands there is
 * known and stands there exactly once, else the card is a recall card. The first letter is shown.
 * Another word is "not checked".
 */
export function gapFromContext(row: LearnerItem): GapItem | null {
  const sentence = row.context?.normalize('NFC') ?? '';
  const tokens = [...sentence.matchAll(WORD)];
  const form = (row.contextForm?.normalize('NFC').match(WORD) ?? []).map((word) => lowerCaseFor(word, row.lang));
  if (form.length === 0 || tokens.length === 0 || tokens.length > MAX_SENTENCE_WORDS) return null;
  const words = tokens.map((token) => lowerCaseFor(token[0], row.lang));
  const size = form.length;
  const found = words.flatMap((_, start) => (words.slice(start, start + size).join(' ') === form.join(' ') ? [{ start, size }] : []));
  const [only] = found;
  if (only === undefined || found.length !== 1) return null;
  const first = tokens[only.start];
  const last = tokens[only.start + only.size - 1];
  if (first === undefined || last === undefined) return null;
  const end = last.index + last[0].length;
  const answer = sentence.slice(first.index, end);
  const gloss: GapItem['gloss'] = {};
  if (row.contextGloss !== null) gloss[row.glossLang] = row.contextGloss;
  return {
    type: 'gap',
    id: `own:${row.id}`,
    sentence: sentence.slice(0, first.index) + GAP_MARK + sentence.slice(end),
    cue: Array.from(answer)[0] ?? '',
    gloss,
    accepted: [answer],
    wrong: [],
    open: true,
  };
}

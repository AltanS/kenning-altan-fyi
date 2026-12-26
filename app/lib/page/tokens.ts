/** Cuts a sentence into the words a reader can tap and the marks around them. */
export interface LineToken {
  /** Stable while the sentence is the same. */
  key: string;
  before: string;
  /** Empty for a token that is only a mark, such as a dash between two words. */
  word: string;
  after: string;
  /** Line breaks of the text right before this token: 1 starts a new line, 2 leaves one empty. */
  breaks: number;
}

const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su;

export function lineTokens(sentence: string): LineToken[] {
  // With a capturing group, `split` gives token, space, token, space: the space before a token stands before it.
  const parts = sentence.normalize('NFC').trim().split(/(\s+)/u);
  return parts
    .flatMap((part, at) => (at % 2 === 0 && part !== '' ? [{ token: part, space: parts[at - 1] ?? '' }] : []))
    .map(({ token, space }, position) => {
      const [, before = '', word = '', after = ''] = EDGES.exec(token) ?? [];
      return { key: `${position} ${token}`, before, word, after, breaks: space.split('\n').length - 1 };
    });
}

/** Where the arrow keys lead inside a line. null for a key that is not ours. */
export function nextWord(key: string, { at, count }: { at: number; count: number }): number | null {
  if (key === 'ArrowRight') return Math.min(at + 1, count - 1);
  if (key === 'ArrowLeft') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  return key === 'End' ? count - 1 : null;
}

/** One word, or a text of the word list such as "guten Morgen", is looked up. Everything else is translated. */
export function isSingleWord(text: string): boolean {
  return lineTokens(text).filter((token) => token.word !== '').length === 1;
}

/** Cuts a sentence into the words a reader can tap and the marks around them. */
export interface LineToken {
  /** Stable while the sentence is the same. */
  key: string;
  before: string;
  /** Empty for a token that is only a mark, such as a dash between two words. */
  word: string;
  after: string;
}

const EDGES = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su;

export function lineTokens(sentence: string): LineToken[] {
  return sentence
    .normalize('NFC')
    .split(/\s+/u)
    .filter((token) => token !== '')
    .map((token, position) => {
      const [, before = '', word = '', after = ''] = EDGES.exec(token) ?? [];
      return { key: `${position} ${token}`, before, word, after };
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

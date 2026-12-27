/**
 * Thinking that stands in the text. A local server that does not know the marks of its model leaves them in, always
 * at the start: "<think>...</think>answer". Nothing of it may reach a learner, also not for a moment in a stream.
 */
const OPEN = '<think>';
const CLOSE = '</think>';

export interface ThoughtFilter {
  /** What of these words may be shown now. */
  push: (words: string) => string;
  /** What was held back and turned out to be answer, once the text is over. */
  end: () => string;
}

export function createThoughtFilter(): ThoughtFilter {
  let phase: 'start' | 'thinking' | 'gap' | 'answer' = 'start';
  let held = '';

  function afterStart(): string {
    const text = held.trimStart();
    // Too short to tell.
    if (OPEN.startsWith(text)) return '';
    if (text.startsWith(OPEN)) {
      phase = 'thinking';
      return whileThinking();
    }
    phase = 'answer';
    return held;
  }

  function whileThinking(): string {
    const end = held.indexOf(CLOSE);
    if (end === -1) return '';
    phase = 'gap';
    return inGap(held.slice(end + CLOSE.length));
  }

  function inGap(words: string): string {
    const text = words.trimStart();
    if (text !== '') phase = 'answer';
    return text;
  }

  return {
    push(words) {
      if (phase === 'answer') return words;
      if (phase === 'gap') return inGap(words);
      held += words;
      return phase === 'start' ? afterStart() : whileThinking();
    },
    end: () => (phase === 'start' ? held : ''),
  };
}

/** Some templates write the opening mark into the question, so only the closing one comes back. */
export function withoutThoughts(text: string): string {
  const end = text.lastIndexOf(CLOSE);
  return end === -1 ? text : text.slice(end + CLOSE.length).trimStart();
}

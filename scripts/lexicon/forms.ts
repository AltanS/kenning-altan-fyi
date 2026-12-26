/** Slot id to marked form. The slot ids are listed in content/lexicon/AUTHORING.md. */
import type { Marked } from '#app/lib/lang';

export type Forms = Record<string, Marked>;

/** "am bist ist" against six slot names. A list of another length is a mistake in a table. */
export function zipForms(slots: readonly string[], list: string): Forms {
  const words = list.split(' ');
  if (words.length !== slots.length) throw new Error('Expected ' + slots.length + ' forms, got: ' + list);
  return Object.fromEntries(slots.map((slot, index) => [slot, words[index] ?? '']));
}

export interface LastWord {
  before: string;
  word: string;
}

export function lastWord(text: string): LastWord {
  const at = text.lastIndexOf(' ') + 1;
  return { before: text.slice(0, at), word: text.slice(at) };
}

export interface FirstWord {
  word: string;
  after: string;
}

export function firstWord(text: string): FirstWord {
  const at = text.indexOf(' ');
  return at === -1 ? { word: text, after: '' } : { word: text.slice(0, at), after: text.slice(at) };
}

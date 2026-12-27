/** What a reader has, in the words of a reader. A number that is zero is never said. */
import type { TFunction } from 'i18next';

import type { ReaderCounts } from '#app/lib/store/reader-counts';

interface CountPart {
  count: number;
  /** "24 practice answers" */
  text: string;
}

export function countParts({ words, lists, notes, courses, answers }: ReaderCounts, t: TFunction<'settings'>): CountPart[] {
  const parts = [
    { count: words, text: t('countWords', { count: words }) },
    { count: lists, text: t('countLists', { count: lists }) },
    { count: notes, text: t('countNotes', { count: notes }) },
    { count: courses, text: t('countCourses', { count: courses }) },
    { count: answers, text: t('countAnswers', { count: answers }) },
  ];
  return parts.filter(({ count }) => count > 0);
}

/** For a sentence with `{{what}}` in it. */
export interface CountsPhrase {
  /** "1 word and 24 practice answers" */
  what: string;
  /** How many things that are together, for "is" and "are". 0: nothing of it can be counted. */
  count: number;
}

export interface PhraseOptions {
  counts: ReaderCounts;
  t: TFunction<'settings'>;
  /** The language of `t`. */
  language: string;
}

export function countsPhrase({ counts, t, language }: PhraseOptions): CountsPhrase {
  const parts = countParts(counts, t);
  // Plain "en" writes a comma before the last "and", and the rest of the copy does not.
  const list = new Intl.ListFormat(language === 'en' ? 'en-GB' : language, { type: 'conjunction' });
  return {
    what: list.format(parts.map(({ text }) => text)),
    count: parts.reduce((sum, { count }) => sum + count, 0),
  };
}

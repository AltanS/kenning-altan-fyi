import { useEffect } from 'react';

import type { Lexicon } from '#app/lib/dictionary/lexicon';
import { LANGS } from '#app/lib/lang';

/** Between two languages the page can draw and take a tap. */
const PAUSE_MS = 60;

/**
 * Makes the phrasebook searchable before the first letter is typed. It takes a moment on a phone, and at the
 * first letter the reader would feel it. One language at a time, so that nothing waits for all four.
 */
export function useReadyPhrases(list: Lexicon | null | undefined): void {
  useEffect(() => {
    if (list === null || list === undefined) return;
    const timers = LANGS.map((lang, turn) => setTimeout(() => list.phrase('', lang), (turn + 1) * PAUSE_MS));
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [list]);
}

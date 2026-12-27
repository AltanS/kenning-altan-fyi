/** How far the page moves for the line that is being written. Pure, in pixels of the screen. */

export interface LinePlace {
  line: { top: number; bottom: number };
  /** The bar that stays at the top of the screen. Above it can still be the head of the app, which scrolls away. */
  bar: { top: number; height: number };
  /** How far the page is scrolled now. */
  scrolled: number;
  /** The lower edge of what the learner sees: the end of the screen, or the keyboard. */
  viewBottom: number;
  /** A line that has just come. A line that only grew, because its answer is in, moves no further than it must. */
  isNew: boolean;
  /** The lower edge of the button that goes on, once the answer is in. It comes before the top of the line. */
  nextBottom: number | null;
}

/** Below zero is up. 0 while the whole line can be seen: a page that fills like a notebook does not jump. */
export function scrollFor({ line, bar, scrolled, viewBottom, isNew, nextBottom }: LinePlace): number {
  // The browser moves back by itself when a long rule becomes one short line, and can stop in the middle of the head.
  const isHeadCut = bar.top > 0 && scrolled > 0;
  if (isNew && isHeadCut && line.bottom + scrolled <= viewBottom) return -scrolled;
  const isUnderBar = line.top < bar.top + bar.height;
  if (!isUnderBar && line.bottom <= viewBottom) return 0;
  const toTop = line.top - bar.height;
  // At least until the bar is at the top, so that the head of the app is never cut in half.
  const by = isUnderBar || isNew ? toTop : Math.min(toTop, Math.max(line.bottom - viewBottom, bar.top));
  return nextBottom === null ? by : Math.max(by, nextBottom - viewBottom);
}

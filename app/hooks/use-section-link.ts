/**
 * An address like `/settings#data` leads to a section of the screen.
 *
 * THE ROUTER SCROLLS ONCE, when the screen is drawn, and that is too early here: what is above the section has not
 * been read yet, and some sections are not there at all. So the page stays at the section until everything has
 * arrived, or until the reader does something (`stay-at.ts`).
 *
 * WITH BACK THE READER RETURNS TO WHERE THEY WERE, when they had moved away from the section. Only this document
 * remembers that. After a new one the address counts again.
 *
 * THE FOCUS GOES TO THE HEADING OF THE SECTION, once, so that a keyboard and a screen reader go on from there.
 */
import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';

import { browserView, stayAt } from '#app/lib/shell/stay-at';

/** Sections that had another name once. A link that somebody kept still leads there. */
const OLD_NAMES: ReadonlyMap<string, string> = new Map([['model', 'ai']]);

/** The id of the section that the end of an address names, or null. */
export function sectionIdOf(hash: string): string | null {
  const name = hash.replace(/^#/u, '');
  return name === '' ? null : (OLD_NAMES.get(name) ?? name);
}

/** Where the reader left an entry of the history, by its key. */
const leftAt = new Map<string, number>();

export function useSectionLink(): void {
  const { hash, key } = useLocation();
  const hasTakenOver = useRef(false);

  const begin = useEffectEvent(() => {
    const id = sectionIdOf(hash);
    if (id === null) return;
    const y = leftAt.get(key);
    let isFocused = false;
    hasTakenOver.current = false;
    return stayAt({
      view: browserView,
      goThere: () => {
        const section = document.getElementById(id);
        if (y === undefined) section?.scrollIntoView({ block: 'start', behavior: 'instant' });
        if (y !== undefined) globalThis.scrollTo({ top: y, behavior: 'instant' });
        if (isFocused || section === null) return;
        section.querySelector('h2')?.focus({ preventScroll: true });
        isFocused = true;
      },
      onReader: () => {
        hasTakenOver.current = true;
      },
    });
  });

  useEffect(() => begin(), [hash, key]);

  // Before the next screen is drawn, because the page has another height then.
  useLayoutEffect(
    () => () => {
      if (hasTakenOver.current) leftAt.set(key, globalThis.scrollY);
    },
    [key],
  );
}

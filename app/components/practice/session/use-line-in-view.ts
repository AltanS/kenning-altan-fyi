import { useCallback, useEffect, useRef, type RefObject } from 'react';

import { scrollFor } from './line-scroll';

/** A keyboard takes much more than this from the screen, the address bar of a browser much less. */
const KEYBOARD_MIN = 120;
/** Between the button that goes on and the end of the screen. */
const NEXT_ROOM = 16;

type Moment = 'new' | 'grown' | 'answered';

/** An answer hands the focus to "Go on", and what has the focus must be in sight. */
function nextBottomOf(line: Element): number | null {
  const next = document.activeElement;
  return next !== null && line.contains(next) ? next.getBoundingClientRect().bottom + NEXT_ROOM : null;
}

export interface LineInView {
  /** Changes with every new line. */
  lineId: string;
  /** The first line of an empty page stays where it is. */
  isFirst: boolean;
  /** What stands above the line belongs to it, as the words of the partner in a talk do. It stays in sight if it can. */
  hasLead?: boolean;
  /** The answer is in, and what stands under it makes the line longer. */
  isAnswered: boolean;
}

export interface LineRefs {
  lineRef: RefObject<HTMLElement | null>;
  /** Stays empty where nothing sticks to the top. */
  barRef: RefObject<HTMLElement | null>;
}

/** Moves the page only when the line cannot be seen whole. After an answer "Go on" is always in sight. */
export function useLineInView({ lineId, isFirst, hasLead = false, isAnswered }: LineInView): LineRefs {
  const lineRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLElement>(null);

  const show = useCallback((element: Element | null, moment: Moment): void => {
    if (element === null) return;
    const { top, bottom } = element.getBoundingClientRect();
    const room = Number.parseFloat(getComputedStyle(element).scrollMarginBottom);
    const line = { top, bottom: bottom + room };
    const bar = barRef.current?.getBoundingClientRect() ?? { top: 0, height: 0 };
    const view = globalThis.visualViewport;
    const seen = view === null ? globalThis.innerHeight : view.offsetTop + view.height;
    const isAnswer = moment === 'answered';
    const by = scrollFor({
      line,
      bar,
      scrolled: globalThis.scrollY,
      // The field has given the focus away, so the keyboard is about to close.
      viewBottom: isAnswer ? Math.max(seen, document.documentElement.clientHeight) : seen,
      isNew: moment === 'new',
      nextBottom: isAnswer ? nextBottomOf(element) : null,
    });
    if (by === 0) return;
    const isStill = matchMedia('(prefers-reduced-motion: reduce)').matches;
    globalThis.scrollBy({ top: by, behavior: isStill ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    if (!isFirst) show(lineRef.current, hasLead ? 'grown' : 'new');
  }, [lineId, isFirst, hasLead, show]);

  useEffect(() => {
    if (isAnswered) show(lineRef.current, 'answered');
  }, [isAnswered, show]);

  // The keyboard comes after the line. It covers half of a phone, and the browser only looks after the field and not
  // after the question above it and the button under it.
  useEffect(() => {
    const view = globalThis.visualViewport;
    if (view === null) return;
    // With the zoom taken out, because a reader who zooms in sees less and has no keyboard.
    const heightNow = (): number => view.height * view.scale;
    let tallest = heightNow();
    const onResize = (): void => {
      tallest = Math.max(tallest, heightNow());
      const isKeyboard = heightNow() < tallest - KEYBOARD_MIN;
      const form = document.activeElement?.closest('form') ?? null;
      if (isKeyboard && lineRef.current?.contains(form) === true) show(form, 'grown');
    };
    view.addEventListener('resize', onResize);
    return () => view.removeEventListener('resize', onResize);
  }, [show]);

  return { lineRef, barRef };
}

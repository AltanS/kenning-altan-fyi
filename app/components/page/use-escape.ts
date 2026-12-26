import { useEffect, useRef, type RefObject } from 'react';

/**
 * Escape closes what is open inside `area`. The key is taken where it was pressed, so with two open notes
 * it closes the one the reader is in, and an entry that holds an open note stays open the first time.
 */
export function useEscape(area: RefObject<HTMLElement | null>, isOpen: boolean, close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  }, [close]);

  useEffect(() => {
    const element = area.current;
    if (!isOpen || element === null) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      latest.current();
    };
    element.addEventListener('keydown', onKey);
    return () => element.removeEventListener('keydown', onKey);
  }, [area, isOpen]);
}

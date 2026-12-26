/**
 * Keeps the page at one place while parts of it still arrive.
 *
 * A screen reads the store and the network after it is drawn, so it grows, and the place that the router scrolled to
 * is pushed away. This goes back there after each change of the layout, without a motion.
 *
 * IT ENDS WITH THE FIRST THING THAT THE READER DOES: a tap, a key, a scroll. From then on the page is theirs, and
 * nothing here moves it again.
 */
export interface PageEvents {
  onLayout: () => void;
  onScroll: () => void;
  onReader: () => void;
}

export interface PageView {
  y: () => number;
  height: () => number;
  /** Returns the function that stops it. */
  watch: (events: PageEvents) => () => void;
}

export interface StayAtOptions {
  view: PageView;
  /** Scrolls there, or as near as the page lets it. */
  goThere: () => void;
  /** Once, when the reader has taken over. */
  onReader?: () => void;
}

/** Returns the function that ends it, for a screen that goes away. */
export function stayAt({ view, goThere, onReader }: StayAtOptions): () => void {
  let left = { y: view.y(), height: view.height() };
  const settle = (): void => {
    goThere();
    left = { y: view.y(), height: view.height() };
  };
  const handOver = (): void => {
    end();
    onReader?.();
  };
  const end = view.watch({
    onLayout: settle,
    onScroll: () => {
      // The scroll bar sends nothing else. A page that got shorter moves too, and its new layout is still to come.
      if (view.height() === left.height && view.y() !== left.y) handOver();
    },
    onReader: handOver,
  });
  settle();
  return end;
}

/** A screen reader sends a click without a pointer, and dictation sends an input without a key. */
const READER_EVENTS = ['pointerdown', 'wheel', 'keydown', 'click', 'input'] as const;

export const browserView: PageView = {
  y: () => globalThis.scrollY,
  height: () => document.documentElement.scrollHeight,
  watch: ({ onLayout, onScroll, onReader }) => {
    const listening = new AbortController();
    const passive = { signal: listening.signal, passive: true, capture: true };
    for (const name of READER_EVENTS) window.addEventListener(name, onReader, passive);
    window.addEventListener('scroll', onScroll, passive);
    const sizes = new ResizeObserver(onLayout);
    sizes.observe(document.body);
    // Some browsers move the page themselves when something above grows. Two that do it add up to a wrong place.
    const { style } = document.documentElement;
    style.setProperty('overflow-anchor', 'none');
    return () => {
      listening.abort();
      sizes.disconnect();
      style.removeProperty('overflow-anchor');
    };
  },
};

/**
 * Marks `<html>` from the first paint of "/" until its screen is drawn: `first` on
 * a device that was never here, else `again`. The head script sets it, and the
 * static frame shows its box by it (`in-data-start:` in `translate-frame.tsx`).
 */
export const START_ATTRIBUTE = 'data-start';

/** Whether this page is the first one that this device opens. Then its store is empty, and nobody has to read it to know. */
export function isFirstStart(): boolean {
  return document.documentElement.getAttribute(START_ATTRIBUTE) === 'first';
}

/** The screen is drawn. Who comes back to "/" later sees no frame. */
export function endStart(): void {
  document.documentElement.removeAttribute(START_ATTRIBUTE);
}

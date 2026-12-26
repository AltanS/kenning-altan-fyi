import { useEffect } from 'react';

/** 1 to `count` pick an answer while no field has the focus. */
export function useNumberKeys({
  count,
  isActive,
  onPick,
}: {
  count: number;
  isActive: boolean;
  onPick: (index: number) => void;
}): void {
  useEffect(() => {
    if (!isActive) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      // A dialog over the page has the keyboard for itself.
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, [role="dialog"], [role="alertdialog"]') !== null
      )
        return;
      const index = Number.parseInt(event.key, 10) - 1;
      if (!(index >= 0 && index < count)) return;
      event.preventDefault();
      onPick(index);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [count, isActive, onPick]);
}

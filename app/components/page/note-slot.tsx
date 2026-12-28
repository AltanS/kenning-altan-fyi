/**
 * Where the note of a tapped word opens. Under its line on a phone, so that it is where the thumb is. On a wide screen
 * under both panes, because half a desk is too narrow for a word with its forms.
 */
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react';

/** Tailwind's `lg`, from which the two panes stand side by side. */
const WIDE = '(min-width: 1024px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function useIsWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

const NoteSlot = createContext<HTMLElement | null>(null);

/** The answer, and the place under it. */
export function WithNoteSlot({ children }: { children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <NoteSlot value={slot}>
      {children}
      <div ref={setSlot} className="min-w-0 empty:hidden lg:col-span-2" />
    </NoteSlot>
  );
}

/** null where the note opens in the text itself. */
export function useNoteSlot(): HTMLElement | null {
  const slot = useContext(NoteSlot);
  return useIsWide() ? slot : null;
}

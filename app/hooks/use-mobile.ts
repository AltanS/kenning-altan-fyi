import { useSyncExternalStore } from 'react';

/** Below Tailwind's `md`. */
const MOBILE = '(max-width: 767px)';

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia(MOBILE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/**
 * Whether the screen is narrower than `md`. Known in the first render of an app
 * screen, so a phone never draws the sidebar of a desktop first. A page that a
 * server wrote starts with false, because the server cannot know.
 */
export function useIsMobile(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(MOBILE).matches,
    () => false,
  );
}

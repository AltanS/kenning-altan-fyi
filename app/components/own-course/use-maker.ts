/** The maker as the page sees it. */
import { useSyncExternalStore } from 'react';

import { maker, type MakerSnapshot } from '#app/lib/own-course/client';

export function useRun(): MakerSnapshot {
  return useSyncExternalStore(maker.subscribe, maker.snapshot, maker.serverSnapshot);
}

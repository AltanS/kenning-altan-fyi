/**
 * The answer of `GET /api/me`, followed as it arrives. See `me-store.ts`.
 *
 * The server and the first render of a hydrating page both see "unknown", so
 * their markup agrees.
 */
import { useSyncExternalStore } from 'react';

import { meStore, type MeState } from '#app/lib/shell/me-store';

const SERVER_SNAPSHOT: MeState = { status: 'unknown' };

export function useMe(): MeState {
  return useSyncExternalStore(meStore.subscribe, meStore.getSnapshot, () => SERVER_SNAPSHOT);
}

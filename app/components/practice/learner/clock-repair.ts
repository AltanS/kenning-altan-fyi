import { useEffect } from 'react';

import { reportError } from '#app/lib/report-error';
import { StoreError } from '#app/lib/store/store-error';
import type { Store } from '#app/lib/store/ports';
import { useStore } from '#app/lib/store/use-live';
import { repairFutureEvents } from '#app/lib/tutor/schedule/clock';
import { learningDay } from '#app/lib/tutor/types';
import { readClock, type Clock } from './clock';

/** A clock that ran ahead wrote its answers at the newest end of the log. */
const LOOK_BACK = 500;

/**
 * Takes out the answers a device wrote while its clock ran far ahead, so that their words come up again.
 * A second run finds nothing to do.
 */
export async function repairClock(store: Pick<Store, 'reviews'>, { now, isConfirmed }: Clock): Promise<void> {
  const repairs = repairFutureEvents({
    events: await store.reviews.recent(LOOK_BACK),
    today: learningDay(now),
    isClockConfirmed: isConfirmed,
  });
  for (const event of repairs) {
    try {
      await store.reviews.append(event);
    } catch (error) {
      // Another tab made the same repair.
      if (!(error instanceof StoreError) || error.kind !== 'duplicate-event') throw error;
    }
  }
}

/** Runs the repair when a screen opens. A session does it itself, before it plans. */
export function useClockRepair(): void {
  const store = useStore();
  useEffect(() => {
    repairClock(store, readClock()).catch((error: Error) => reportError(error, { operation: 'repair-clock' }));
  }, [store]);
}

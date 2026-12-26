/**
 * The daily nudge's day boundary: one device-local calendar date, stored as a
 * store VALUE.
 *
 * This module has NO upstream counterpart, so it carries no provenance header.
 *
 * THE READER'S CLOCK IS THE ONLY CLOCK THERE IS. The server cannot read this
 * person's words, so it cannot decide when their day starts either, and the
 * device may be offline from one midnight to the next. The boundary is
 * therefore the device's own calendar date, formatted here and compared as
 * text, so a nudge shown at 23:59 does not reappear at 00:01 as "the same
 * day" and does not stay suppressed for a full 24 hours either.
 *
 * IT IS NOT SYNCED, AND THAT IS DELIBERATE. `nudgeShownOn` is a value rather
 * than an entity, it carries no sync stamp, and the blob projection
 * (`blob-schema.ts`) carries collections only. A shared marker would let a
 * phone opened at breakfast silence the laptop opened at lunch, and the person
 * would simply never see the nudge on their second device.
 *
 * THE DATE IS WRITTEN WHEN THE NUDGE IS SHOWN, not when it is dismissed. Those
 * are the same rule stated once: the nudge appears at most once per local day,
 * so dismissing it is what the reader does to the card in front of them, and
 * the marker is what keeps it away tomorrow morning rather than this afternoon.
 * A nudge that comes back after a dismissal is how an app gets its
 * notifications turned off, and this one has none to turn off.
 */
import type { Store } from 'tinybase';
import { z } from 'zod';
import { NUDGE_SHOWN_ON_VALUE } from './store';
import { getPrimaryStore } from './persist';

export { localDateKey, shouldShowNudge } from './nudge-day';

/** A local calendar date, `YYYY-MM-DD`, as it comes back off the store. */
const shownOnSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

interface StoreOption {
  store?: Store;
}

async function resolveStore(store: Store | undefined): Promise<Store> {
  return store ?? (await getPrimaryStore());
}

/** The local date the nudge was last shown on this device, or null. */
export async function getNudgeShownOn({ store }: StoreOption = {}): Promise<string | null> {
  const parsed = shownOnSchema.safeParse((await resolveStore(store)).getValue(NUDGE_SHOWN_ON_VALUE));
  return parsed.success ? parsed.data : null;
}

/** Records that the nudge was shown on `today`, so it does not come back until tomorrow. */
export async function markNudgeShown(today: string, { store }: StoreOption = {}): Promise<void> {
  (await resolveStore(store)).setValue(NUDGE_SHOWN_ON_VALUE, today);
}

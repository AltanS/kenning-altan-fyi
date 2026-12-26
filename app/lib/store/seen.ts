/**
 * Which versions of a text its writer had in front of them.
 *
 * A TIME CANNOT SAY THAT. Two devices without a network write in any order, and the later one has not seen
 * the earlier one. So every version of a text carries the names of the versions before it: the one that
 * stood on the screen, and what that one had carried. A version is named by its stamp, and no two have the same.
 *
 * The list has a limit. Past it the oldest names go, and then a text counts as not seen. That costs a copy too
 * many, never a text.
 */
import { SYNC_LIMITS, type SeenVersions } from '#app/lib/sync/wire';
import { isNewer, type StampRef } from './ports';

export interface Version extends StampRef {
  seen?: SeenVersions;
}

export function hasSeen(seen: SeenVersions, { lamport, deviceId }: StampRef): boolean {
  return Object.hasOwn(seen, deviceId) && (seen[deviceId] ?? []).includes(lamport);
}

/** What the writer of the next version has seen when this one was on the screen. */
export function seenWith(version: Version): SeenVersions {
  return namesOf([version, ...versionsIn(version.seen ?? {})]);
}

/** The versions in `seen` that are not newer than `version`. */
export function seenUpTo(seen: SeenVersions, version: StampRef): SeenVersions {
  return namesOf(versionsIn(seen).filter((each) => !isNewer(each, version)));
}

function versionsIn(seen: SeenVersions): StampRef[] {
  const versions = Object.entries(seen).flatMap(([deviceId, lamports]) => lamports.map((lamport) => ({ lamport, deviceId })));
  return versions.toSorted((a, b) => (isNewer(a, b) ? -1 : 1));
}

function namesOf(newestFirst: readonly StampRef[]): SeenVersions {
  const byDevice = new Map<string, number[]>();
  let count = 0;
  for (const { deviceId, lamport } of newestFirst) {
    const known = byDevice.get(deviceId);
    const isFull = count >= SYNC_LIMITS.seenVersions || (known === undefined && byDevice.size >= SYNC_LIMITS.seenDevices);
    if (isFull || known?.includes(lamport) === true) continue;
    byDevice.set(deviceId, [...(known ?? []), lamport]);
    count += 1;
  }
  return Object.fromEntries(byDevice);
}

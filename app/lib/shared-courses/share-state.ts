/** Where one course on this device stands in the community, from what the server says about the author's courses. */
import type { OwnSharedCourse } from './contract';

export type ShareState =
  | { kind: 'none' }
  /** `isNewerHere`: this device has a newer version than the one that waits, which can take its place. */
  | { kind: 'waiting'; day: string; isNewerHere: boolean }
  | { kind: 'public'; day: string; name: string | null }
  | { kind: 'changed'; version: number }
  | { kind: 'new-waiting'; next: number; version: number; isNewerHere: boolean }
  | { kind: 'refused'; reason: string | null }
  | { kind: 'withdrawn'; day: string }
  | { kind: 'taken-down'; day: string; reason: string | null };

export type SheetView = 'closed' | 'unsure' | 'account' | 'form';

/** What the share sheet shows. `meStatus` 'unknown' with no user means that the server has not answered. */
export function sheetViewOf({ isOpen, userId, meStatus }: { isOpen: boolean; userId: number | null; meStatus: 'known' | 'unknown' }): SheetView {
  if (!isOpen) return 'closed';
  if (userId !== null) return 'form';
  return meStatus === 'known' ? 'account' : 'unsure';
}

/** The send button of the row, when there is something to send. */
export function sendActionOf(state: ShareState): 'share' | 'again' | 'new' | 'newer' | null {
  if (state.kind === 'waiting' || state.kind === 'new-waiting') return state.isNewerHere ? 'newer' : null;
  const { kind } = state;
  if (kind === 'none') return 'share';
  if (kind === 'changed') return 'new';
  return kind === 'refused' || kind === 'withdrawn' || kind === 'taken-down' ? 'again' : null;
}

export interface ShareStanding {
  state: ShareState;
  /** Something is public or waiting, so the author can take it back. */
  canTakeBack: boolean;
  /** The public name of the last send, to start the next one with. */
  lastName: string | null;
}

export function shareStandingOf({ versions, courseId, localVersion }: { versions: readonly OwnSharedCourse[]; courseId: string; localVersion: number }): ShareStanding {
  const own = versions.filter((entry) => entry.id === courseId).toSorted((a, b) => b.version - a.version);
  return {
    state: stateOf(own, localVersion),
    canTakeBack: own.some((entry) => entry.state === 'public' || entry.state === 'waiting'),
    lastName: own[0]?.sharedBy ?? null,
  };
}

/** `own` is newest first. */
function stateOf(own: readonly OwnSharedCourse[], localVersion: number): ShareState {
  const [newest] = own;
  if (newest === undefined) return { kind: 'none' };
  const published = own.find((entry) => entry.state === 'public');
  const waiting = own.find((entry) => entry.state === 'waiting');
  if (waiting !== undefined) {
    const isNewerHere = localVersion > waiting.version;
    return published === undefined ?
        { kind: 'waiting', day: waiting.day, isNewerHere }
      : { kind: 'new-waiting', next: waiting.version, version: published.version, isNewerHere };
  }
  if (newest.state === 'refused') return { kind: 'refused', reason: newest.reason };
  if (published !== undefined) {
    return localVersion > published.version ?
        { kind: 'changed', version: published.version }
      : { kind: 'public', day: published.day, name: published.sharedBy };
  }
  if (newest.state === 'taken-down') return { kind: 'taken-down', day: newest.day, reason: newest.reason };
  return { kind: 'withdrawn', day: newest.day };
}

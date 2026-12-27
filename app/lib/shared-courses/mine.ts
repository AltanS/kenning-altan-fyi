/** What the account has shared, one entry for each course, from what `/api/v2/courses/mine` answers. */
import { groupBy } from '#app/lib/page/group-by';
import type { OwnSharedCourse } from './contract';
import type { ShareState } from './share-state';

export interface SharedByMe {
  id: string;
  /** The title of the newest version. */
  title: string;
  lang: OwnSharedCourse['lang'];
  level: OwnSharedCourse['level'];
  /** What still matters, newest first: the newest version, the one that waits and the one that is public. */
  versions: OwnSharedCourse[];
  /** Something is public or waiting. */
  canTakeBack: boolean;
}

function isLive({ state }: OwnSharedCourse): boolean {
  return state === 'public' || state === 'waiting';
}

/** `versions` comes newest sent first, and so do the courses. */
export function sharedByMe(versions: readonly OwnSharedCourse[]): SharedByMe[] {
  return [...groupBy(versions, (entry) => entry.id)].flatMap(([id, entries]) => {
    const own = entries.toSorted((a, b) => b.version - a.version);
    const [newest] = own;
    if (newest === undefined) return [];
    const { title, lang, level } = newest;
    return [{ id, title, lang, level, versions: own.filter((entry) => entry === newest || isLive(entry)), canTakeBack: own.some(isLive) }];
  });
}

/** One version in the words of the share row of a course page. */
export function stateOfVersion({ state, day, sharedBy, reason }: OwnSharedCourse): ShareState {
  switch (state) {
    case 'waiting':
      return { kind: 'waiting', day, isNewerHere: false };
    case 'public':
      return { kind: 'public', day, name: sharedBy };
    case 'refused':
      return { kind: 'refused', reason };
    case 'withdrawn':
      return { kind: 'withdrawn', day };
    case 'taken-down':
      return { kind: 'taken-down', day, reason };
  }
}

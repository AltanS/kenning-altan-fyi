import { useCallback } from 'react';

import { courseRowId } from '#app/lib/own-course/course-row';
import { createShelf, type ShelfCourse } from '#app/lib/own-course/shelf';
import { toUnit } from '#app/lib/own-course/to-unit';
import type { Store } from '#app/lib/store/ports';
import { StoreError } from '#app/lib/store/store-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { skillKey } from '#app/lib/tutor/types';
import { unitStates, type UnitRow } from '../course/unit-states';

export type OwnCoursePage =
  /** `original`: the course that this one is a copy of, when it is here too. */
  | { state: 'here'; own: ShelfCourse; rows: UnitRow[]; original: string | null }
  | { state: 'gone' }
  /** A newer version of the app wrote it. The course stays on this device. */
  | { state: 'unreadable' };

/** The parts, and where the learner is. Any part can be opened, so none of them waits for another one. */
export async function readPartRows(
  { cards }: Pick<Store, 'cards'>,
  { course }: Pick<ShelfCourse, 'course'>,
): Promise<UnitRow[]> {
  const units = course.parts.map((part) => toUnit(course, part).unit);
  const found = await cards.getMany(units.map((unit) => skillKey(unit.lang, unit.id)));
  const byKey = new Map(found.flatMap((card) => (card === null ? [] : [[card.itemKey, card] as const])));
  // As in the plan: a course goes on from the first part that the learner has opened.
  const begun = units.find((unit) => byKey.has(skillKey(unit.lang, unit.id)));
  const profile = begun === undefined ? null : ({ source: 'own', startUnit: begun.id } as const);
  return unitStates({ units, cards: byKey, profile }).map(({ unit, n, state }) => ({
    unit,
    n,
    state: state === 'next' ? 'later' : state,
  }));
}

/** null for a course that is no copy, and when the other one is gone: then there is nothing to tell apart. */
export async function readOriginal({ rows }: Pick<Store, 'rows'>, { course }: Pick<ShelfCourse, 'course'>): Promise<string | null> {
  if (course.from === null) return null;
  const row = await rows.documents.get(courseRowId(course.from.id));
  return row === null ? null : course.from.id;
}

export async function readOwnCoursePage(store: Store, courseId: string): Promise<OwnCoursePage> {
  let own: ShelfCourse | null;
  try {
    own = await createShelf({ store }).get(courseId);
  } catch (cause) {
    if (cause instanceof StoreError && cause.kind === 'course-newer-app') return { state: 'unreadable' };
    throw cause;
  }
  if (own === null) return { state: 'gone' };
  return { state: 'here', own, rows: await readPartRows(store, own), original: await readOriginal(store, own) };
}

/** null while the store answers for the first time. */
export function useOwnCourse(courseId: string): OwnCoursePage | null {
  const store = useStore();
  return useLive<OwnCoursePage | null>(
    useCallback(() => readOwnCoursePage(store, courseId), [store, courseId]),
    null,
  );
}

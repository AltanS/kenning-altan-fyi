import { useCallback } from 'react';

import { createShelf, type ShelfCourse } from '#app/lib/own-course/shelf';
import { toUnit } from '#app/lib/own-course/to-unit';
import type { Store } from '#app/lib/store/ports';
import { StoreError } from '#app/lib/store/store-error';
import { useLive, useStore } from '#app/lib/store/use-live';
import { skillKey } from '#app/lib/tutor/types';
import { unitStates, type UnitRow } from '../course/unit-states';

export type OwnCoursePage =
  | { state: 'here'; own: ShelfCourse; rows: UnitRow[] }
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

export async function readOwnCoursePage(store: Store, courseId: string): Promise<OwnCoursePage> {
  let own: ShelfCourse | null;
  try {
    own = await createShelf({ store }).get(courseId);
  } catch (cause) {
    if (cause instanceof StoreError && cause.kind === 'course-invalid') return { state: 'unreadable' };
    throw cause;
  }
  return own === null ? { state: 'gone' } : { state: 'here', own, rows: await readPartRows(store, own) };
}

/** null while the store answers for the first time. */
export function useOwnCourse(courseId: string): OwnCoursePage | null {
  const store = useStore();
  return useLive<OwnCoursePage | null>(
    useCallback(() => readOwnCoursePage(store, courseId), [store, courseId]),
    null,
  );
}

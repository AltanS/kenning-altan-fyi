/**
 * The content packs with the one planner over them, for every screen that asks what to practise.
 *
 * ONE PLANNER PER STORE. The strip on the translate page and the practice screens must count the same steps, and
 * the word list is too big to be read twice.
 */
import type { ContentPacks } from '#app/lib/page/content-packs';
import { createPlanner, type Planner } from '#app/lib/tutor/today/create-planner';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import type { CoursePack, Unit } from '#app/lib/tutor/types';

/**
 * Below this a course is not shown at all (F1 section 4.11). The pack build holds back such a course too.
 * It is checked again here, because a half course that looks finished is worse than no course.
 */
export const COURSE_FLOOR = { units: 8, itemsPerUnit: 16 } as const;

export function isOverFloor(units: readonly Unit[]): boolean {
  return units.filter((unit) => unit.items.length >= COURSE_FLOOR.itemsPerUnit).length >= COURSE_FLOOR.units;
}

export interface Learning {
  content: ContentPacks;
  planner: Planner;
}

export interface LearningParts {
  store: PlannerStore;
  buildTime: number;
  content: ContentPacks;
}

export function createLearning({ store, buildTime, content }: LearningParts): Learning {
  const course = async (...[lang]: Parameters<ContentPacks['course']>): Promise<CoursePack | null> => {
    const pack = await content.course(lang);
    return pack !== null && isOverFloor(pack.units) ? pack : null;
  };
  return {
    content: { ...content, course },
    planner: createPlanner({ store, buildTime, ...content.planner, course }),
  };
}

/** The wish for the course maker, written by code from the rule on the screen. The learner reads and may change it. */
import { missFacts } from '#app/lib/ai/tutor/anchor-facts';
import { readExplainLang, type TutorReading } from '#app/lib/ai/tutor/content';
import type { ReadWeek, Tutor, TutorLevel } from '#app/lib/ai/tutor/contracts';
import type { ExplainLang } from '#app/lib/lang';

/** The limit of a wish of the maker. */
const MOST_LETTERS = 300;

export interface WishText {
  key: 'tutor:wish.rule' | 'tutor:wish.miss' | 'tutor:wish.week';
  values: { title: string };
  /** The language of the explanations, which the wish is written in. */
  lang: ExplainLang;
}

export interface CourseWishDeps extends TutorReading {
  readWeek: ReadWeek;
  now: () => number;
  /** The copy of the app in one language. */
  wishText: (wish: WishText) => string;
  level: (anchor: Parameters<Tutor['courseWish']>[0]) => Promise<TutorLevel>;
}

export function createCourseWish(deps: CourseWishDeps): Tutor['courseWish'] {
  return async (anchor) => {
    const explainIn = await readExplainLang(deps.store);
    const { units } = await deps.content.units(anchor.lang);
    const unitsOf = async (): Promise<string[]> => {
      switch (anchor.kind) {
        case 'rule':
          return [anchor.unitId];
        case 'miss': {
          const { unit } = await missFacts(deps, anchor);
          return unit === null ? [] : [unit.id];
        }
        case 'week':
          return (await deps.readWeek(deps.now()))?.topics.map((topic) => topic.unitId) ?? [];
      }
    };
    const titles = (await unitsOf()).flatMap((id) => units.find((unit) => unit.id === id)?.title[explainIn] ?? []);
    if (titles.length === 0) return null;
    const request = deps.wishText({ key: `tutor:wish.${anchor.kind}`, values: { title: titles.join(', ') }, lang: explainIn });
    return { request: request.slice(0, MOST_LETTERS), lang: anchor.lang, explainIn, level: await deps.level(anchor) };
  };
}

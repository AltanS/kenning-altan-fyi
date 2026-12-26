/**
 * The content packs with the one planner over them, for every screen that asks what to practise.
 *
 * ONE PLANNER PER STORE. The strip on the translate page and the practice screens must count the same steps, and
 * the word list is too big to be read twice.
 */
import type { Lang } from '#app/lib/lang';
import { createShelf, type ShelfDeps } from '#app/lib/own-course/shelf';
import type { ContentPacks } from '#app/lib/page/content-packs';
import { createReach, FIRST_TOPIC, type IsWithinReach } from '#app/lib/page/within-reach';
import { createPlanner, type Planner } from '#app/lib/tutor/today/create-planner';
import type { BankSentence, PlannerStore, TopicWord } from '#app/lib/tutor/today/ports';
import type { CoursePack, Unit } from '#app/lib/tutor/types';

/**
 * Below this a course is not shown at all (F1 section 4.11). The pack build holds back such a course too.
 * It is checked again here, because a half course that looks finished is worse than no course.
 */
export const COURSE_FLOOR = { units: 8, itemsPerUnit: 16 } as const;

export function isOverFloor(units: readonly Unit[]): boolean {
  return units.filter((unit) => unit.items.length >= COURSE_FLOOR.itemsPerUnit).length >= COURSE_FLOOR.units;
}

/** "Hello", "please" and "yes". Without this rule the first topic of the list came first, and that is the body. */
function firstWordsFirst(words: readonly TopicWord[]): TopicWord[] {
  return [...words.filter(({ topic }) => topic === FIRST_TOPIC), ...words.filter(({ topic }) => topic !== FIRST_TOPIC)];
}

export interface Learning {
  content: ContentPacks;
  planner: Planner;
  /** The course as it lies on the device, also one below the floor. */
  courseOnDevice: ContentPacks['course'];
}

export interface LearningParts {
  store: PlannerStore & ShelfDeps['store'];
  buildTime: number;
  content: ContentPacks;
}

export function createLearning({ store, buildTime, content }: LearningParts): Learning {
  const course = async (...[lang]: Parameters<ContentPacks['course']>): Promise<CoursePack | null> => {
    const pack = await content.course(lang);
    return pack !== null && isOverFloor(pack.units) ? pack : null;
  };
  const topicWords = async (...[lang]: Parameters<ContentPacks['planner']['topicWords']>): Promise<TopicWord[]> =>
    firstWordsFirst(await content.planner.topicWords(lang));
  const { parts: ownParts } = createShelf({ store });
  const reach = new Map<Lang, IsWithinReach>();
  const bankSentences = async (lang: Lang, lemma: string): Promise<BankSentence[]> => {
    const [sentences, lexicon] = await Promise.all([content.planner.bankSentences(lang, lemma), content.lexiconPack()]);
    if (lexicon === null) return [];
    const isWithinReach = reach.get(lang) ?? createReach(lexicon.concepts, lang);
    reach.set(lang, isWithinReach);
    return sentences.filter((sentence) => isWithinReach(lemma, sentence));
  };
  return {
    content: { ...content, course },
    planner: createPlanner({ store, buildTime, ...content.planner, topicWords, bankSentences, course, ownParts }),
    courseOnDevice: content.course,
  };
}

/** The one door between Practice and the content packs. The learner's own words work without any pack. */
import type { Lang } from '#app/lib/lang';
import type { Learning } from '#app/lib/page/learning';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import type { CourseOffer, OnProgress } from './course-offer';
import { buildLanguageContent, type CourseState, type LanguageContent } from './language-content';

/** Reads a sentence back into the learner's language with the translator of this device. null when it cannot. */
export type ReadBack = (input: { text: string; from: Lang; to: Lang }) => Promise<string | null>;

export interface ContentSource {
  /** The planner of the whole app, over the same packs. */
  planner: Planner;
  load: (lang: Lang) => Promise<LanguageContent>;
  /** Downloads the course of a language. The next `load` holds it. */
  getCourse: (lang: Lang, onProgress: OnProgress) => Promise<void>;
  readBack: ReadBack;
}

export interface ContentSourceParts {
  learning: Learning;
  offer: CourseOffer;
  readBack?: ReadBack;
}

const courseId = (lang: Lang): string => `course-${lang}`;

export function createContentSource({
  learning: { content, planner },
  offer,
  readBack = async () => null,
}: ContentSourceParts): ContentSource {
  const loaded = new Map<Lang, Promise<LanguageContent>>();

  const courseOf = async (lang: Lang): Promise<CourseState> => {
    const pack = await content.course(lang);
    if (pack !== null) return { state: 'ready', pack };
    try {
      const bytes = await offer.bytesToGet(courseId(lang));
      // Nothing left to get, and still no course: it is on the device and under the floor.
      return bytes === null || bytes === 0 ? { state: 'none' } : { state: 'absent', bytes };
    } catch {
      // No network and no kept list. That is a normal day on a train, not an error to report.
      return { state: 'unknown' };
    }
  };

  const read = async (lang: Lang): Promise<LanguageContent> => {
    const [course, lexicon] = await Promise.all([courseOf(lang), content.lexiconPack()]);
    return buildLanguageContent({
      lang,
      course,
      concepts: lexicon?.concepts ?? [],
      sentencesWith: (lemma) => content.planner.bankSentences(lang, lemma),
    });
  };

  return {
    planner,
    load: (lang) => {
      const known = loaded.get(lang) ?? read(lang);
      loaded.set(lang, known);
      // Without a course the next visit asks again: it can arrive through Settings, or the reader comes online.
      const forget = (): void => {
        if (loaded.get(lang) === known) loaded.delete(lang);
      };
      known.then(({ course }) => course.state === 'ready' || forget(), forget);
      return known;
    },
    getCourse: async (lang, onProgress) => {
      await offer.get(courseId(lang), onProgress);
      loaded.clear();
    },
    readBack,
  };
}

/** The one door between Practice and the content packs. The learner's own words work without any pack. */
import type { Lang } from '#app/lib/lang';
import { isOverFloor, type Learning } from '#app/lib/page/learning';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { createArrivals, type Device } from './course-arrival';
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
  /** The same for a course whose file on this device cannot be read. */
  getCourseAgain: (lang: Lang, onProgress: OnProgress) => Promise<void>;
  readBack: ReadBack;
}

export interface ContentSourceParts {
  learning: Learning;
  offer: CourseOffer;
  device: Device;
  readBack?: ReadBack;
}

/** A browser says "online" a moment before the first request gets through. */
const SECOND_LOOK_MS = 2000;

const courseId = (lang: Lang): string => `course-${lang}`;
const sentencesId = (lang: Lang): string => `sentences-${lang}`;

export function createContentSource({
  learning: { content, planner, courseOnDevice },
  offer,
  device,
  readBack = async () => null,
}: ContentSourceParts): ContentSource {
  const loaded = new Map<Lang, Promise<LanguageContent>>();

  const arrivals = createArrivals({ offer, device });

  const bytesOf = async (lang: Lang): Promise<number | null> => {
    const ask = (): Promise<number | null> => offer.bytesToGet(courseId(lang));
    try {
      return await ask();
    } catch (cause) {
      if (!device.isOnline()) throw cause;
      await device.wait(SECOND_LOOK_MS);
      return ask();
    }
  };

  /** null when no course can be read here. */
  const courseHere = async (lang: Lang): Promise<CourseState | null> => {
    const pack = await courseOnDevice(lang);
    if (pack === null) return null;
    return isOverFloor(pack.units) ? { state: 'ready', pack } : { state: 'none' };
  };

  /** Without the word list, which comes by itself: the button must not name its size as the price of the course. */
  const priceOf = async (lang: Lang): Promise<number | null> => {
    await content.lexiconPack();
    return offer.bytesToGet(courseId(lang));
  };

  const missingCourse = async (lang: Lang, bytes: number): Promise<CourseState> => {
    const arrival = await arrivals.bring(courseId(lang));
    switch (arrival.state) {
      case 'here':
        return (await courseHere(lang)) ?? { state: 'unreadable' };
      case 'held':
        if (arrival.why !== 'saving') return { state: 'absent', why: arrival.why };
        return { state: 'absent', why: 'saving', bytes: (await priceOf(lang)) ?? bytes };
      case 'arriving':
        return arrival;
    }
  };

  const courseOf = async (lang: Lang): Promise<CourseState> => {
    const here = await courseHere(lang);
    if (here !== null) return here;
    let bytes: number | null;
    try {
      bytes = await bytesOf(lang);
    } catch {
      // No network and no kept list. That is a normal day on a train, not an error to report.
      return device.isOnline() ? { state: 'unknown' } : { state: 'absent', why: 'offline' };
    }
    if (bytes === null) return { state: 'none' };
    // Nothing left to get, and still no course: the file is here and broken. Whoever read it has reported why.
    return bytes === 0 ? { state: 'unreadable' } : missingCourse(lang, bytes);
  };

  const read = async (lang: Lang): Promise<LanguageContent> => {
    const [course, lexicon] = await Promise.all([courseOf(lang), content.lexiconPack()]);
    // After the course, so that the first plan does not share the connection with it. The next plan finds them.
    void arrivals.bringQuietly(sentencesId(lang));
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
    getCourseAgain: async (lang, onProgress) => {
      await offer.getAgain(courseId(lang), onProgress);
      loaded.clear();
    },
    readBack,
  };
}

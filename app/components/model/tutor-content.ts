import { createShelf, type ShelfDeps } from '#app/lib/own-course/shelf';
import type { TutorContent } from '#app/lib/ai/tutor/content';
import type { PageServices } from '#app/lib/page/services';

export interface TutorContentInput extends Pick<PageServices, 'course' | 'lexicon'> {
  store: ShelfDeps['store'];
}

/** What the tutor reads: our course and the word list of this device, and the parts of the learner's own courses. */
export function createTutorContent({ store, course, lexicon }: TutorContentInput): TutorContent {
  const shelf = createShelf({ store });
  return {
    units: async (lang) => {
      const [ours, own] = await Promise.all([course(lang), shelf.parts(lang)]);
      return { units: [...(ours?.units ?? []), ...own.units], tags: [...(ours?.tags ?? []), ...own.tags] };
    },
    scenes: async (lang) => (await course(lang))?.scenes ?? [],
    lexicon,
    teacherNotes: async (lang) => (await course(lang))?.teacherNotes ?? null,
  };
}

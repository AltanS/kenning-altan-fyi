/**
 * The tutor with everything it reads, for the start of the app (start-ai.ts) and for the tests. Nothing here needs a
 * browser. It is no part of app/lib/ai, because it holds the whole store, and nothing in there may reach a writer.
 */
import { readExplainLang, type TutorContent } from '#app/lib/ai/tutor/content';
import { checkText } from '#app/lib/ai/tutor/guards';
import { createReadLearnerCard } from '#app/lib/ai/tutor/learner-card';
import { readTutorModel } from '#app/lib/ai/tutor/model';
import { createTutorNotes } from '#app/lib/ai/tutor/notes';
import { createPracticeDoor, type PracticeDoorDeps } from '#app/lib/ai/tutor/practice-door';
import { infoOf } from '#app/lib/ai/tutor/results';
import { createTalk } from '#app/lib/ai/tutor/talk/open-talk';
import { createTutor } from '#app/lib/ai/tutor/tutor';
import { createReadWeek } from '#app/lib/ai/tutor/week';
import type { ModelPort } from '#app/lib/ai/model/port';
import type { Store } from '#app/lib/store/ports';
import type { ComingParts } from './coming-parts';
import type { ExplainCopy } from './explain-copy';
import type { TutorServices } from './tutor-services';

export interface TutorPartsInput {
  store: Store;
  /** The name of the open database. */
  database: string;
  port: ModelPort;
  content: TutorContent;
  /** The translation engine of the app, never the model of the tutor. */
  translate: PracticeDoorDeps['translate'];
  copy: ExplainCopy;
  coming: ComingParts;
  now: () => number;
}

export type TutorParts = Pick<TutorServices, 'tutor' | 'notes' | 'door' | 'drafts' | 'speechIn'>;

export function createTutorParts({ store, database, port, content, translate, copy, coming, now }: TutorPartsInput): TutorParts {
  const model = () => readTutorModel({ kv: store.kv, port });
  const readCard = createReadLearnerCard({ store, content, readWeek: createReadWeek({ store, content }) });
  const talk = createTalk({ port, model, readCard, content, now });
  const { wishText, slotText } = copy;
  const tutor = createTutor({ store, content, port, check: checkText, info: infoOf, model, talk, wishText, slotText, now });
  const loadCopy = async (): Promise<void> => copy.load(await readExplainLang(store));

  return {
    tutor: {
      ...tutor,
      // These two put texts of the app into what they say, and read them without waiting.
      written: async (anchor) => {
        await loadCopy();
        return tutor.written(anchor);
      },
      courseWish: async (anchor) => {
        await loadCopy();
        return tutor.courseWish(anchor);
      },
    },
    notes: createTutorNotes({ store, content, now }),
    door: createPracticeDoor({ store, lexicon: content.lexicon, translate, now }),
    drafts: coming.talkDrafts(database),
    speechIn: coming.createSpeechIn(),
  };
}

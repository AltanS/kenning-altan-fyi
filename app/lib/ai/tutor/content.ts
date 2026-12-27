/** What the tutor reads. All of it is on the device, and none of it is written here. */
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { ExplainLang, Lang } from '#app/lib/lang';
import type { PersonProfile, Stored } from '#app/lib/store/ports';
import type { PlannerStore } from '#app/lib/tutor/today/ports';
import type { ErrorTag, Scene, TeacherNotesMap, Unit } from '#app/lib/tutor/types';

export type TutorStore = Pick<PlannerStore, 'rows' | 'reviews' | 'cards'>;

export interface TutorContent {
  /** The units of our course and the parts of the learner's own courses, with their tags. Empty when none is here. */
  units: (lang: Lang) => Promise<{ units: readonly Unit[]; tags: readonly ErrorTag[] }>;
  /** The scenes of the course pack. Empty when none is here. */
  scenes: (lang: Lang) => Promise<readonly Scene[]>;
  /** null while the word list is not on this device. */
  lexicon: () => Promise<Lexicon | null>;
  /** Verified teacher's notes of the course pack, keyed by "word:<conceptId>" or "unit:<unitId>". */
  teacherNotes?: (lang: Lang) => Promise<TeacherNotesMap | null>;
}

export interface TutorReading {
  store: TutorStore;
  content: TutorContent;
}

export async function readExplainLang(store: Pick<PlannerStore, 'rows'>): Promise<ExplainLang> {
  const person = (await store.rows.profile.list()).find((row): row is Stored<PersonProfile> => row.kind === 'person');
  return person?.explainIn ?? 'en';
}

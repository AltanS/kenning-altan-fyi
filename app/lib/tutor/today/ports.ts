import type { Gloss, Lang } from '#app/lib/lang';
import type { Cards, Kv, ReviewLog, Rows, Collection } from '#app/lib/store/ports';
import type { CoursePack, SentenceCredit } from '#app/lib/tutor/types';

/** The part of the store the planner reads. A `Store` satisfies it. It writes nothing. */
export interface PlannerStore {
  rows: {
    profile: Pick<Collection<Rows['profile']>, 'list'>;
    items: Pick<Collection<Rows['items']>, 'list'>;
    favorites: Pick<Collection<Rows['favorites']>, 'list'>;
    history: Pick<Collection<Rows['history']>, 'get'>;
  };
  reviews: Pick<ReviewLog, 'recent' | 'since' | 'forItem'>;
  cards: Pick<Cards, 'due' | 'upcoming' | 'getMany'>;
  kv: Pick<Kv, 'get'>;
}

export interface TopicWord {
  conceptId: string;
  topic: string;
}

export interface BankSentence {
  id: string;
  /** In the learned language. Never a machine translation into it. */
  target: string;
  gloss: Gloss;
  credit: SentenceCredit;
}

export interface PlannerDeps {
  store: PlannerStore;
  buildTime: number;
  /** Learner UTC offset in minutes (e.g. 60 for UTC+1). Undefined uses host timezone. */
  offsetMinutes?: number;
  /** null when the course of the language is absent or under its floor. */
  course: (lang: Lang) => Promise<CoursePack | null>;
  /**
   * The parts of the learner's own courses, `parts` of app/lib/own-course/shelf.ts. A part that the learner has
   * opened comes back when it is due, and the next one of its course can be the new rule of a day (next-rule.ts).
   * No course begins by itself, and no own part opens a unit of our course.
   */
  ownParts?: (lang: Lang) => Promise<Pick<CoursePack, 'units' | 'tags'>>;
  /** Topic words of the word list, best first. */
  topicWords: (lang: Lang) => Promise<TopicWord[]>;
  /** The word of a concept of the word list in this language, null when the list is not there. */
  lemmaOf: (conceptId: string, lang: Lang) => Promise<string | null>;
  /** Pairs of the sentence bank that hold this word. */
  bankSentences: (lang: Lang, lemma: string) => Promise<BankSentence[]>;
}

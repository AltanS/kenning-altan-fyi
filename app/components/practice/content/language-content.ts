/**
 * What the content packs of one language hold, ready to be asked while a screen is drawn. It is built once
 * per language and kept in memory.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import { plain, type Lang } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import { toKnownForms } from '#app/lib/tutor/check/normalise';
import type { WordFacts } from '#app/lib/tutor/own-words/recall-items';
import type { BankSentence } from '#app/lib/tutor/today/ports';
import type { CoursePack, ErrorTag, Unit } from '#app/lib/tutor/types';
import { NO_OWN_COURSES, type OwnCourses } from '../own/own-courses';
import type { Held } from './course-arrival';

export type CourseState =
  | { state: 'ready'; pack: CoursePack }
  /** Not on this device, and why it did not come by itself. A reader who saves data sees what it costs. */
  | { state: 'absent'; why: 'saving'; bytes: number }
  | { state: 'absent'; why: Exclude<Held, 'saving'> }
  /** On its way for longer than a screen waits. `settled` ends with the download, also with a failed one. */
  | { state: 'arriving'; settled: Promise<void> }
  /** On this device, but its file cannot be read. A new download is the way out. */
  | { state: 'unreadable' }
  /** The list of packs did not load, so nobody knows if there is a course. */
  | { state: 'unknown' }
  /** This language has no course that may be shown. */
  | { state: 'none' };

export type ListWord = Concept['words'][Lang];

export interface LanguageContent {
  lang: Lang;
  course: CourseState;
  /** The learner's own courses. Empty until a screen adds them, because they can change at any time. */
  own: OwnCourses;
  tags: ReadonlyMap<string, ErrorTag>;
  /** The whole word list, in its order. Empty until its file is on this device. */
  concepts: readonly Concept[];
  conceptOf: (conceptId: string) => Concept | null;
  /** Every meaning the word list has for a dictionary form, in its order. A lookup keeps the first one. */
  sensesOf: (lemma: string) => readonly Concept[];
  /** The word list entry of a dictionary form, for its table of forms. */
  wordOf: (lemma: string) => ListWord | null;
  /** What the word list knows about a word, in the form the answer check takes it. */
  factsOf: (word: ListWord) => WordFacts;
  sentencesWith: (lemma: string) => Promise<BankSentence[]>;
  /** Every form of the word list and the course. It stops a slip from passing for another real word. */
  knownForms: ReadonlySet<string>;
}

export interface LanguageFiles {
  lang: Lang;
  course: CourseState;
  concepts: readonly Concept[];
  sentencesWith?: LanguageContent['sentencesWith'];
}

function formsOfUnits(units: readonly Unit[], lang: Lang): string[] {
  const texts = units.flatMap((unit) =>
    unit.items.flatMap((item) => item.accepted.flatMap((pattern) => expand(pattern, lang))),
  );
  return texts.flatMap((text) => text.split(/[\s.,?!¿¡]+/u)).filter((word) => word !== '');
}

function formsOfWord(word: ListWord): string[] {
  return [word.lemma, ...(word.also ?? []), ...Object.values(word.forms).map(plain)];
}

/**
 * The synonyms that are words of the list themselves, with their own article. One that the list has with two
 * articles, as "der See" and "die See", is left out: which of the two is meant nobody can say.
 */
function synonymsOf({ also = [] }: ListWord, words: readonly ListWord[]): NonNullable<WordFacts['alsoKeys']> {
  return also.flatMap((lemma) => {
    const nouns = words.filter((word) => word.lemma === lemma && word.article !== undefined);
    const [noun] = nouns;
    if (noun?.article === undefined || nouns.some((other) => other.article !== noun.article)) return [];
    return [{ lemma, article: noun.article, gender: noun.gender ?? null }];
  });
}

export function buildLanguageContent({
  lang,
  course,
  concepts,
  sentencesWith = async () => [],
}: LanguageFiles): LanguageContent {
  const pack = course.state === 'ready' ? course.pack : null;
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  const words = concepts.map((concept) => concept.words[lang]);
  const byLemma = new Map(words.map((word) => [word.lemma, word]));
  const senses = new Map<string, Concept[]>();
  for (const concept of concepts) {
    const { lemma } = concept.words[lang];
    senses.set(lemma, [...(senses.get(lemma) ?? []), concept]);
  }
  return {
    lang,
    course,
    own: NO_OWN_COURSES,
    tags: new Map((pack?.tags ?? []).map((tag) => [tag.id, tag])),
    concepts,
    conceptOf: (conceptId) => byId.get(conceptId) ?? null,
    sensesOf: (lemma) => senses.get(lemma) ?? [],
    wordOf: (lemma) => byLemma.get(lemma) ?? null,
    factsOf: (word) => ({
      gender: word.gender ?? null,
      article: word.article ?? null,
      also: word.also ?? [],
      near: word.near ?? [],
      alsoKeys: synonymsOf(word, words),
    }),
    sentencesWith,
    knownForms: toKnownForms([...formsOfUnits(pack?.units ?? [], lang), ...words.flatMap(formsOfWord)], lang),
  };
}

export function coursePackOf(content: LanguageContent | null): CoursePack | null {
  return content?.course.state === 'ready' ? content.course.pack : null;
}

/** The same content with the own courses in it: their mistakes, and the forms of their answers. */
export function withOwnCourses(content: LanguageContent, own: OwnCourses): LanguageContent {
  const forms = toKnownForms(formsOfUnits(own.units, content.lang), content.lang);
  return {
    ...content,
    own,
    tags: new Map([...content.tags, ...own.tags.map((tag) => [tag.id, tag] as const)]),
    knownForms: new Set([...content.knownForms, ...forms]),
  };
}

/** Everything that can be asked: the units of our course, then the parts of the own ones. */
export function unitsOf(content: LanguageContent): readonly Unit[] {
  return [...(coursePackOf(content)?.units ?? []), ...content.own.units];
}

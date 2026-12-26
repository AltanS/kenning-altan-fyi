import { createInstance, type TFunction } from 'i18next';

import {
  buildLanguageContent,
  coursePackOf,
  type LanguageContent,
  type LanguageFiles,
} from '#app/components/practice/content/language-content';
import courseDe from '#app/locales/de/course.json';
import practiceDe from '#app/locales/de/practice.json';
import sessionDe from '#app/locales/de/session.json';
import courseEn from '#app/locales/en/course.json';
import practiceEn from '#app/locales/en/practice.json';
import sessionEn from '#app/locales/en/session.json';
import { COURSE_FLOOR, createLearning } from '#app/lib/page/learning';
import { createMemoryStore } from '#app/lib/store/memory';
import {
  learnerItemId,
  type LanguageProfile,
  type LearnerItem,
  type PersonProfile,
  type Store,
} from '#app/lib/store/ports';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import type { Planner } from '#app/lib/tutor/today/create-planner';
import { DAY_MS, GAP_MARK, learningDay, type CoursePack, type ExerciseItem, type Unit } from '#app/lib/tutor/types';

export const NOW = Date.UTC(2026, 11, 26, 12);
export const TODAY = learningDay(NOW);

/** For a test that draws a component. */
export const i18n = createInstance();
await i18n.init({
  resources: {
    en: { practice: practiceEn, session: sessionEn, course: courseEn },
    de: { practice: practiceDe, session: sessionDe, course: courseDe },
  },
  lng: 'en',
  interpolation: { escapeValue: false },
});

/** The real copy, so a sentence that is missing or false shows up in the tests. */
export function copy<Ns extends 'practice' | 'session' | 'course'>(
  namespace: Ns,
  lng: 'en' | 'de' = 'en',
): TFunction<Ns> {
  return i18n.getFixedT(lng, namespace);
}

export function gap(id: string, more: Partial<Extract<ExerciseItem, { type: 'gap' }>> = {}): ExerciseItem {
  return {
    id,
    type: 'gap',
    gloss: { en: 'I am going home.' },
    sentence: `${GAP_MARK} gidiyorum.`,
    cue: 'ev',
    accepted: ['eve'],
    wrong: [],
    ...more,
  };
}

export function unit(n: number, more: Partial<Unit> = {}): Unit {
  const id = `tr.a1.${String(n).padStart(2, '0')}`;
  const title = `Unit title ${n}`;
  return {
    schema: 1,
    id,
    lang: 'tr',
    order: n,
    level: 'A1',
    title: { en: title, de: title },
    goal: { en: 'x', de: 'x' },
    requires: [],
    rule: {
      short: { en: 'The goal takes -e or -a.', de: 'Das Ziel nimmt -e oder -a.' },
      body: { en: 'x', de: 'x' },
      examples: [],
      contrast: {},
    },
    tags: [],
    vocab: [],
    items: Array.from({ length: COURSE_FLOOR.itemsPerUnit }, (_, index) => gap(`${id}.${index + 1}`)),
    checks: [],
    ...more,
  };
}

export function pack(
  units: Unit[] = Array.from({ length: COURSE_FLOOR.units }, (_, index) => unit(index + 1)),
): CoursePack {
  return { schema: 1, lang: 'tr', version: '1', units, tags: [], scenes: [] };
}

export function content(more: Partial<LanguageFiles> = {}): LanguageContent {
  return buildLanguageContent({
    lang: 'tr',
    course: { state: 'ready', pack: pack() },
    concepts: [],
    ...more,
  });
}

/** One meaning of the word list, with a lemma for each language that a test names. */
export function concept(id: string, lemmas: Partial<Record<Lang, string>>, more: Partial<Concept> = {}): Concept {
  const listWord = (lang: Lang) => ({ lemma: lemmas[lang] ?? `${id}-${lang}`, forms: {} });
  return {
    id,
    topic: 'home',
    band: 1,
    pos: 'noun',
    words: { tr: listWord('tr'), en: listWord('en'), de: listWord('de'), es: listWord('es') },
    example: { tr: '', en: '', de: '', es: '' },
    exampleForm: { tr: '', en: '', de: '', es: '' },
    ...more,
  };
}

export function word(lemma: string, more: Partial<LearnerItem> = {}): LearnerItem {
  return {
    id: learnerItemId({ lang: 'tr', lemma, glossLang: 'en' }),
    lang: 'tr',
    lemma,
    glossLang: 'en',
    gloss: `${lemma} in English`,
    glossSource: 'list',
    conceptId: null,
    source: 'looked-up',
    entryId: null,
    context: null,
    contextGloss: null,
    contextForm: null,
    addedAt: NOW - DAY_MS,
    lookups: 1,
    lastLookupAt: NOW - DAY_MS,
    ...more,
  };
}

export const wordKeyOf = (lemma: string): string => `w:tr:${lemma}:en:r`;

export const person: PersonProfile = { id: 'me', kind: 'person', activeLang: 'tr', explainIn: 'en', lookupsIn: true };
export const language = (source: 'own' | 'course'): LanguageProfile => ({
  id: 'tr',
  kind: 'language',
  glossLang: 'en',
  size: 'normal',
  source,
  startUnit: source === 'own' ? null : 'tr.a1.01',
});

export async function storeWith({
  source = 'own',
  words = [],
}: { source?: 'own' | 'course'; words?: LearnerItem[] } = {}): Promise<Store> {
  const store = createMemoryStore({ fold: foldCard, now: () => NOW });
  await store.kv.set('deviceId', 'phone');
  await store.rows.profile.put(person);
  await store.rows.profile.put(language(source));
  for (const row of words) await store.rows.items.put(row);
  return store;
}

/** The planner of the app over the packs behind this content. */
export function plannerFor(store: Store, from: LanguageContent = content()): Planner {
  const course = async (lang: string): Promise<CoursePack | null> => (lang === from.lang ? coursePackOf(from) : null);
  return createLearning({
    store,
    buildTime: NOW - DAY_MS,
    content: {
      lexiconPack: async () => null,
      isLexiconComing: () => false,
      course,
      planner: {
        course,
        topicWords: async () => [],
        lemmaOf: async (conceptId, lang) => from.conceptOf(conceptId)?.words[lang].lemma ?? null,
        bankSentences: async (_lang, lemma) => from.sentencesWith(lemma),
      },
    },
  }).planner;
}

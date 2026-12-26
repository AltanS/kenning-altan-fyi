/**
 * What the page needs besides the store, as one value in a context.
 *
 *   <StoreProvider value={store}><PageServicesProvider value={services}><Outlet /></PageServicesProvider></StoreProvider>
 *
 * `createPageServices` puts it together from the engines, the packs and the planner. A test or a harness
 * hands in its own object. Nothing here starts a download: only a tap on the button does.
 */
import { createContext, useContext } from 'react';

import type { Speech, Translator } from '#app/lib/ai/contracts';
import type { LexiconPack, LookUpWord, WordQuery } from '#app/lib/dictionary/contracts';
import { createLexicon, type Lexicon } from '#app/lib/dictionary/lexicon';
import { createLookUpWord, type DeviceAnswer, type GuessAnswer } from '#app/lib/dictionary/lookup';
import type { Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import type { CoursePack, PlanToday } from '#app/lib/tutor/types';

export interface DetectHints {
  /** Headword hits of the word list, per language. */
  hits?: Partial<Record<Lang, number>>;
  /** The language of the interface. It loses a tie. */
  ui?: Lang;
}

/** `detectLanguage` of app/lib/ai/detect.ts fits. */
export type DetectText = (text: string, hints?: DetectHints) => { lang: Lang; sure: boolean; known?: boolean };

export interface PageServices {
  translator: Translator;
  speech: Speech;
  /** null while the word list is not on this device. */
  lexicon: () => Promise<Lexicon | null>;
  /** True while the word list is on its way, also when `lexicon` stopped waiting for it. */
  isLexiconComing: () => boolean;
  course: (lang: Lang) => Promise<CoursePack | null>;
  lookUp: LookUpWord;
  detect: DetectText;
  planToday: PlanToday;
}

export interface PageServiceParts extends Pick<
  PageServices,
  'translator' | 'speech' | 'course' | 'detect' | 'planToday'
> {
  /** The content of the word list pack, null while it is not on this device. */
  lexiconPack: () => Promise<LexiconPack | null>;
  isLexiconComing: () => boolean;
  /** One entry of the reader's own dictionary file. */
  deviceEntry: (query: WordQuery) => Promise<DeviceAnswer | null>;
  /** The language of the app at this moment. */
  appLang: () => Lang;
}

/** One word is a short job. A busy engine must not hold back what the word list already knows. */
const GUESS_LIMIT_MS = 2500;
/** The first word of a direction also starts its engine, which takes seconds on a phone. */
const LONE_GUESS_LIMIT_MS = 20_000;

/** What the engine makes of the word alone. It never starts a download. */
async function guessWith(
  translator: Translator,
  { surface, lang, into }: WordQuery,
  isAlone: boolean,
): Promise<GuessAnswer | null> {
  const { state } = await translator.status(lang, into);
  if (state !== 'ready') return null;
  const { text, engine } = await translator.translate({
    text: surface,
    from: lang,
    to: into,
    signal: AbortSignal.timeout(isAlone ? LONE_GUESS_LIMIT_MS : GUESS_LIMIT_MS),
  });
  return text.trim() === '' ? null : { text, engine };
}

/** A source that fails has nothing to say, and the others still answer. */
function orNothing<Args extends unknown[], T>(
  source: string,
  ask: (...args: Args) => Promise<T | null>,
): (...args: Args) => Promise<T | null> {
  return async (...args) => {
    try {
      return await ask(...args);
    } catch (cause) {
      reportError(cause, { operation: 'look-up-word', source });
      return null;
    }
  };
}

export function createPageServices(parts: PageServiceParts): PageServices {
  const { translator, speech, course, detect, planToday, lexiconPack, isLexiconComing, deviceEntry, appLang } = parts;
  let loaded: Promise<Lexicon | null> | null = null;

  const readLexicon = async (): Promise<Lexicon | null> => {
    const pack = await lexiconPack();
    // Asked again next time: the pack can arrive while the page is open.
    if (pack === null) loaded = null;
    return pack === null ? null : createLexicon(pack);
  };
  const lexicon = orNothing('list', () => {
    loaded ??= readLexicon().catch((cause: Error) => {
      loaded = null;
      throw cause;
    });
    return loaded;
  });
  const lookUp = createLookUpWord({
    lexicon,
    device: orNothing('device', deviceEntry),
    guess: orNothing('guess', (query: WordQuery, isAlone: boolean) => guessWith(translator, query, isAlone)),
    hintLang: appLang,
    unitOfSlot: orNothing('course', async (lang: Lang, slot: string) => {
      const pack = await course(lang);
      return pack?.units.find((unit) => unit.triggers?.slots.includes(slot))?.id ?? null;
    }),
  });
  return { translator, speech, lexicon, isLexiconComing, course, lookUp, detect, planToday };
}

const PageServicesContext = createContext<PageServices | null>(null);

export const PageServicesProvider = PageServicesContext.Provider;

export function usePageServices(): PageServices {
  const services = useContext(PageServicesContext);
  if (services === null) throw new Error('usePageServices needs a <PageServicesProvider> above it.');
  return services;
}

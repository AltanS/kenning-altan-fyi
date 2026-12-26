/** A small word list, a reader's dictionary file and engines that end the way a test wants. */
import type { EngineStatus, Speech, TranslationResult, Translator } from '#app/lib/ai/contracts';
import type { Concept, LexiconPack, PartOfSpeech, Phrase, Word } from '#app/lib/dictionary/contracts';
import type { DeviceAnswer } from '#app/lib/dictionary/lookup';
import { LANGS, type Lang } from '#app/lib/lang';
import { createPageServices, type PageServiceParts, type PageServices } from '#app/lib/page/services';
import type { RunState, TranslateRun } from '#app/lib/page/translate-run';
import { createMemoryStore } from '#app/lib/store/memory';
import { foldCard } from '#app/lib/tutor/schedule/fold';
import type { Store } from '#app/lib/store/ports';
import type { Today, Unit } from '#app/lib/tutor/types';

type Words = Record<Lang, string | (Omit<Word, 'forms'> & { forms?: Word['forms'] })>;

interface ConceptInput {
  id: string;
  /** 1 is the common half of the list. */
  band?: Concept['band'];
  pos?: PartOfSpeech;
  words: Words;
  hint?: Record<Lang, string>;
  notes?: Concept['notes'];
  example?: Record<Lang, string>;
}

function wordOf(input: Words[Lang]): Word {
  return input instanceof Object ? { forms: {}, ...input } : { lemma: input, forms: {} };
}

export function concept({ id, band = 1, pos = 'noun', words, hint, notes, example }: ConceptInput): Concept {
  const all = { en: wordOf(words.en), de: wordOf(words.de), tr: wordOf(words.tr), es: wordOf(words.es) };
  const made: Concept = {
    id,
    topic: 'town',
    band,
    pos,
    words: all,
    example: example ?? { en: all.en.lemma, de: all.de.lemma, tr: all.tr.lemma, es: all.es.lemma },
    exampleForm: { en: all.en.lemma, de: all.de.lemma, tr: all.tr.lemma, es: all.es.lemma },
  };
  if (hint !== undefined) made.hint = hint;
  if (notes !== undefined) made.notes = notes;
  return made;
}

function turkishNoun(lemma: string, forms: Word['forms']) {
  return { lemma, forms };
}

const CASTLE = 'Schloss';
const CASTLE_FORMS = { pl: 'Schl|ö|ss|er|', 'dat.pl': 'Schl|ö|ss|ern|' };

export const LEXICON: LexiconPack = {
  schema: 1,
  version: 'test',
  phrases: [],
  concepts: [
    concept({
      id: 'bill',
      words: {
        en: { lemma: 'bill', forms: { pl: 'bill|s|' } },
        de: { lemma: 'Rechnung', article: 'die', gender: 'f', forms: { pl: 'Rechnung|en|' } },
        tr: turkishNoun('hesap', { 'acc.sg': 'hesab|ı|', 'dat.sg': 'hesab|a|', pl: 'hesap|lar|' }),
        es: { lemma: 'cuenta', article: 'la', gender: 'f', forms: { pl: 'cuenta|s|' } },
      },
      hint: { en: 'what you pay', de: 'was du bezahlst', tr: 'ödenen para', es: 'lo que pagas' },
      example: {
        en: 'The bill, please.',
        de: 'Die Rechnung, bitte.',
        tr: 'Hesap, lütfen.',
        es: 'La cuenta, por favor.',
      },
    }),
    concept({
      id: 'castle',
      words: {
        en: { lemma: 'castle', also: ['palace'] },
        de: { lemma: CASTLE, article: 'das', gender: 'n', forms: CASTLE_FORMS },
        tr: turkishNoun('kale', { 'acc.sg': 'kale|yi|' }),
        es: 'castillo',
      },
      example: {
        en: 'The castle stands on a mountain.',
        de: 'Das Schloss steht auf einem Berg.',
        tr: 'Kale bir dağda.',
        es: 'El castillo está en una montaña.',
      },
    }),
    concept({
      id: 'lock',
      words: {
        en: 'lock',
        de: { lemma: CASTLE, article: 'das', gender: 'n', forms: CASTLE_FORMS },
        tr: 'kilit',
        es: 'cerradura',
      },
      example: {
        en: 'The lock on the door is broken.',
        de: 'Das Schloss an der Tür ist kaputt.',
        tr: 'Kapıdaki kilit bozuk.',
        es: 'La cerradura está rota.',
      },
    }),
    concept({
      id: 'key',
      words: {
        en: 'key',
        de: 'Schlüssel',
        tr: turkishNoun('anahtar', { 'acc.sg': 'anahtar|ı|', 'poss.3sg': 'anahtar|ı|', 'dat.sg': 'anahtar|a|' }),
        es: 'llave',
      },
    }),
    concept({
      id: 'stop',
      words: {
        en: 'stop',
        de: { lemma: 'Haltestelle', article: 'die', gender: 'f' },
        tr: turkishNoun('durak', { 'dat.sg': 'dura|ğa|', 'loc.sg': 'durak|ta|' }),
        es: 'parada',
      },
      example: {
        en: 'The stop is here.',
        de: 'Die Haltestelle ist hier.',
        tr: 'Durak burada.',
        es: 'La parada está aquí.',
      },
    }),
    concept({
      id: 'near',
      pos: 'adj',
      words: { en: { lemma: 'near', also: ['close'] }, de: 'nah', tr: 'yakın', es: 'cerca' },
    }),
    concept({ id: 'most', pos: 'adv', words: { en: 'most', de: 'am meisten', tr: 'en', es: 'más' } }),
    concept({ id: 'where', pos: 'function', words: { en: 'where', de: 'wo', tr: 'nerede', es: 'dónde' } }),
    concept({ id: 'please', pos: 'adv', words: { en: 'please', de: 'bitte', tr: 'lütfen', es: 'por favor' } }),
    concept({
      id: 'tomato',
      words: {
        en: 'tomato',
        de: { lemma: 'Tomate', article: 'die', gender: 'f', forms: { pl: 'Tomate|n|' } },
        tr: turkishNoun('domates', { 'acc.sg': 'domates|i|' }),
        es: 'tomate',
      },
    }),
    concept({
      id: 'lift',
      words: {
        en: 'lift',
        de: { lemma: 'Aufzug', article: 'der', gender: 'm', also: ['Fahrstuhl'], forms: { pl: 'Aufz|ü|g|e|' } },
        tr: 'asansör',
        es: 'ascensor',
      },
    }),
    concept({
      id: 'good-morning',
      pos: 'phrase',
      words: { en: 'good morning', de: 'guten Morgen', tr: 'günaydın', es: 'buenos días' },
    }),
    concept({ id: 'countryside', words: { en: 'countryside', de: 'Land', tr: 'kır', es: 'campo' } }),
    concept({ id: 'dirt', words: { en: 'dirt', de: 'Schmutz', tr: 'kir', es: 'suciedad' } }),
    concept({ id: 'light', words: { en: 'light', de: 'Licht', tr: 'ışık', es: 'luz' } }),
    concept({
      id: 'food',
      words: { en: 'food', de: { lemma: 'Essen', article: 'das', gender: 'n' }, tr: 'yemek', es: 'comida' },
    }),
    concept({
      id: 'eat',
      pos: 'verb',
      words: {
        en: { lemma: 'eat', forms: { 'pres.she': 'eat|s|' } },
        de: { lemma: 'essen', forms: { 'pres.ich': 'ess|e|', 'pres.wir': 'ess|en|' } },
        tr: { lemma: 'yemek', forms: { 'yor.1sg': 'yi|yorum|' } },
        es: 'comer',
      },
    }),
  ],
};

const PHRASES: Phrase[] = [
  {
    id: 'cafe.bill',
    topic: 'food',
    texts: {
      en: [{ text: 'Could I have the bill, please?' }],
      de: [{ text: 'Könnte ich bitte die Rechnung haben?' }],
      tr: [{ text: 'Hesabı alabilir miyim?' }],
      es: [{ text: '¿Me trae la cuenta, por favor?' }],
    },
    also: { en: ['Can I have the bill, please?', 'The bill, please.'], tr: ['Hesap, lütfen.'] },
  },
  {
    // The formal text first, so that a test sees who puts the informal one there.
    id: 'people.how-are-you',
    topic: 'people',
    texts: {
      en: [{ text: 'How are you?' }],
      de: [
        { text: 'Wie geht es Ihnen?', register: 'formal' },
        { text: 'Wie geht es dir?', register: 'informal' },
      ],
      tr: [
        { text: 'Nasılsınız?', register: 'formal' },
        { text: 'Nasılsın?', register: 'informal' },
      ],
      es: [
        { text: '¿Cómo está?', register: 'formal' },
        { text: '¿Cómo estás?', register: 'informal' },
      ],
    },
  },
  {
    // In the word list too.
    id: 'people.good-morning',
    topic: 'people',
    texts: {
      en: [{ text: 'Good morning!' }],
      de: [{ text: 'Guten Morgen!' }],
      tr: [{ text: 'Günaydın!' }],
      es: [{ text: '¡Buenos días!' }],
    },
  },
  {
    id: 'town.late',
    topic: 'town',
    texts: {
      en: [{ text: "I'm going to be late." }],
      de: [{ text: 'Ich komme zu spät.' }],
      tr: [{ text: 'Geç kalacağım.' }],
      es: [{ text: 'Llego tarde.' }],
    },
  },
  {
    id: 'people.marry-me',
    topic: 'people',
    texts: {
      en: [{ text: 'Will you marry me?' }],
      de: [{ text: 'Willst du mich heiraten?', register: 'informal' }],
      tr: [{ text: 'Benimle evlenir misin?', register: 'informal' }],
      es: [{ text: '¿Quieres casarte conmigo?', register: 'informal' }],
    },
  },
  {
    id: 'people.no',
    topic: 'people',
    texts: { en: [{ text: 'No.' }], de: [{ text: 'Nein.' }], tr: [{ text: 'Hayır.' }], es: [{ text: 'No.' }] },
  },
  {
    // Shares a text with the first phrase, which shows it.
    id: 'cafe.pay',
    topic: 'food',
    texts: {
      en: [{ text: 'I would like to pay.' }],
      de: [{ text: 'Ich möchte zahlen.' }],
      tr: [{ text: 'Ödemek istiyorum.' }],
      es: [{ text: 'Quiero pagar.' }],
    },
    also: { en: ['Could I have the bill, please?'] },
  },
];

/** The word list with its phrasebook. */
export const PHRASEBOOK: LexiconPack = { ...LEXICON, phrases: PHRASES };

/** One unit per slot that a test needs. The rest of a unit is not read by the page. */
export function unitWith({
  id,
  lang,
  slots,
  title,
}: {
  id: string;
  lang: Lang;
  slots: string[];
  title: Unit['title'];
}): Unit {
  return {
    schema: 1,
    id,
    lang,
    order: 1,
    level: 'A1',
    title,
    goal: title,
    requires: [],
    rule: { short: title, body: title, examples: [], contrast: {} },
    tags: [],
    vocab: [],
    items: [],
    triggers: { slots, words: [] },
    checks: [],
  };
}

export const COURSE_UNITS = [
  unitWith({
    id: 'tr.a1.04',
    lang: 'tr',
    slots: ['acc.sg'],
    title: { en: 'The one you mean: -ı, -i, -u, -ü', de: 'Das Bestimmte: -ı, -i, -u, -ü' },
  }),
  unitWith({ id: 'tr.a1.05', lang: 'tr', slots: ['dat.sg'], title: { en: 'To a place: -a, -e', de: 'Wohin: -a, -e' } }),
];

/** What an engine reports and does, changed by the test as it goes. */
export interface EngineScript {
  status: EngineStatus;
  /** Ends the download. Left out: it succeeds at once and the engine is ready. */
  prepare?: (onProgress: (progress: number) => void, signal: AbortSignal | undefined) => Promise<void>;
  translate?: (text: string, to: Lang) => Partial<TranslationResult> | Error;
}

export interface FakeTranslator extends Translator {
  calls: { method: 'prepare' | 'translate'; text: string | null; from: Lang; to: Lang }[];
}

export function fakeTranslator(script: EngineScript): FakeTranslator {
  const calls: FakeTranslator['calls'] = [];
  return {
    calls,
    status: async () => script.status,
    async prepare(from, to, opts) {
      calls.push({ method: 'prepare', text: null, from, to });
      await script.prepare?.(opts?.onProgress ?? (() => undefined), opts?.signal);
      opts?.signal?.throwIfAborted();
      script.status = { state: 'ready' };
    },
    async translate({ text, from, to }) {
      calls.push({ method: 'translate', text, from, to });
      const made = script.translate?.(text, to) ?? { text: `[${to}] ${text}` };
      if (made instanceof Error) throw made;
      return {
        text: '',
        engine: 'bergamot',
        role: 'first',
        weak: false,
        pivot: null,
        registerUnknown: false,
        ms: 1,
        ...made,
      };
    },
    second: async () => ({ state: 'absent' }),
  };
}

export const NO_SPEECH: Speech = { localVoices: async () => [], speak: async () => undefined, cancel: () => undefined };

const NOTHING_TODAY: Today = {
  card: {
    day: 0,
    state: 'quiet',
    parts: {
      'bring-back': { steps: 0, reasons: [], unitId: null },
      new: { steps: 0, reasons: [], unitId: null },
      make: { steps: 0, reasons: [], unitId: null },
    },
    minutes: 0,
    shortMinutes: null,
    courseOffer: null,
  },
  full: { mode: 'normal', steps: [], dueShown: 0, seconds: 0 },
  short: null,
  reasons: [],
};

/** The words that point at one language. Enough for a test, and it names the language it was told to. */
export function fakeDetect(
  text: string,
  { hits = {}, ui = 'en' }: Parameters<PageServices['detect']>[1] = {},
): ReturnType<PageServices['detect']> {
  const letters = {
    en: /\b(?:the|where|could)\b/iu,
    de: /[äß]|\b(?:wo|ich|du|der|die|das)\b/iu,
    tr: /[ğışİ]|\b(?:bir|misin)\b/u,
    es: /[ñ¿]/u,
  } satisfies Record<Lang, RegExp>;
  const score = (lang: Lang): number => (letters[lang].test(text) ? 2 : 0) + (hits[lang] ?? 0);
  const [best = ui] = LANGS.toSorted((a, b) => score(b) - score(a) || Number(a === ui) - Number(b === ui));
  return { lang: best, sure: score(best) > 0 };
}

export interface ServicesInput extends Partial<PageServiceParts> {
  script?: EngineScript;
  /** The reader's own dictionary file: "<lang>-<into> <word in lower case>". */
  ownFile?: Record<string, DeviceAnswer>;
}

export function fakeServices({
  script = { status: { state: 'ready' } },
  ownFile = {},
  ...parts
}: ServicesInput = {}): PageServices & { translator: FakeTranslator } {
  const translator = fakeTranslator(script);
  const services = createPageServices({
    speech: NO_SPEECH,
    detect: fakeDetect,
    planToday: async () => NOTHING_TODAY,
    appLang: () => 'en',
    lexiconPack: async () => LEXICON,
    isLexiconComing: () => false,
    deviceEntry: async ({ surface, lang, into }) =>
      ownFile[`${lang}-${into} ${surface.toLocaleLowerCase(lang)}`] ?? null,
    course: async (lang) =>
      lang === 'tr' ? { schema: 1, lang, version: 'test', units: COURSE_UNITS, tags: [], scenes: [] } : null,
    ...parts,
    translator,
  });
  return { ...services, translator };
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function isBusy(state: RunState): boolean {
  if (state.step === 'sentence') return state.better !== null && state.better.progress !== null;
  return state.step === 'working' || state.step === 'getting';
}

/** The state in which a run comes to rest. It looks a little longer, so a late answer that draws over it shows up. */
export async function restOf(run: Pick<TranslateRun, 'state'>): Promise<RunState> {
  for (let look = 0; look < 500 && isBusy(run.state()); look += 1) await pause(1);
  await pause(3);
  return run.state();
}

/** 14 December 2026, ten in the morning, wherever the test runs. */
export const MONDAY = new Date(2026, 11, 14, 10).getTime();
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export function pageStore(clock: { now: number }): Store {
  return createMemoryStore({ fold: foldCard, now: () => clock.now });
}

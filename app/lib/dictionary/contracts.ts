/**
 * CONTRACT 6 of 8. Target path in the app: app/lib/dictionary/contracts.ts
 * Owner after the fan-out: lead. Filled by the content owner (word list), read by the page and tutor owners.
 *
 * The lookup types are those of design/O1 section 11, "new contract 8" (WordLayer, WordAnswer, LookUpWord):
 * labelled layers that are never merged (ruling L2-2). Two changes against O1, each with its reason:
 *   1. `forms` is a list, not one `form`. One spelling can be two forms: in the sample word list
 *      "anahtarı" is both 'acc.sg' and 'poss.3sg'. One field would make the code pick one in silence.
 *   2. A form carries its inked parts and its slot, not a ready sentence. The label comes from the
 *      locale file by slot, and the rule from the unit, in the reader's explanation language.
 * The word list types are those of design/O3/CONTENT-SPEC.md section 6, with form tables as Marked text.
 */
import type { TranslationEngineId } from '#app/lib/ai/contracts';
import type { Lang, Marked, MarkedPart } from '#app/lib/lang';

// ───────────────────────── the word list ─────────────────────────

export type TopicId =
  | 'first-words'
  | 'people'
  | 'home'
  | 'food'
  | 'shopping'
  | 'town'
  | 'time'
  | 'work'
  | 'body'
  | 'free-time'
  | 'nature'
  | 'qualities';

export type PartOfSpeech = 'noun' | 'verb' | 'adj' | 'adv' | 'phrase' | 'function';

export interface Word {
  lemma: string;
  /** As spoken: der, la, and el for "el agua". */
  article?: string;
  gender?: 'm' | 'f' | 'n';
  /** German verbs: the helper of the past, "ich bin gegangen". */
  aux?: 'haben' | 'sein';
  /** German verbs in two parts: the part that goes to the end, "auf" for aufstehen. */
  sep?: string;
  /** A noun that nobody counts in this language (milk, people). It has no plural form, and the check asks for none. */
  uncountable?: true;
  /** Same meaning, same level: accepted as an answer. */
  also?: string[];
  /** A possible answer to the prompt, but not this word: a nudge. */
  near?: string[];
  /** Spelling variants: color for colour. */
  variants?: string[];
  /** Slot id to form, with the ending inked: { 'dat.sg': 'anahtar|a|' }. Built and checked at build time. */
  forms: Record<string, Marked>;
}

/** One meaning, not one word. */
export interface Concept {
  /** English word, dot, sense: 'key.lock'. The sense is left out when there is one. Never reused. */
  id: string;
  topic: TopicId;
  band: 1 | 2 | 3;
  pos: PartOfSpeech;
  /** Needed when the word has two common meanings in any of the four languages. */
  hint?: Record<Lang, string>;
  /**
   * What only one language does with this meaning: Turkish says "I am" with an ending. The key is that language, the
   * four texts are for its readers. A word of it stands in {braces}, as in a rule. It is here and not in `Word`,
   * because an app that does not know the field yet drops it here and would lose the whole concept there.
   */
  notes?: Partial<Record<Lang, Record<Lang, string>>>;
  words: Record<Lang, Word>;
  /** Four sentences that mean the same. */
  example: Record<Lang, string>;
  /** The form of the word in that sentence, exactly once. */
  exampleForm: Record<Lang, string>;
}

/** Who a sentence can be said to. Left out when it fits everybody. */
export type Register = 'informal' | 'formal';

export interface PhraseText {
  text: string;
  register?: Register;
}

/**
 * One everyday sentence in four languages, written and checked for this app: "Could I have the bill, please?".
 * Models wrote the first 400. No fluent reader has checked them, so no text of the app may say that a person did.
 * The small translation engine is weakest exactly here, so this answer comes first and needs no download.
 */
export interface Phrase {
  /** 'cafe.bill'. Never reused. */
  id: string;
  topic: TopicId;
  /** What is shown: one text, or an informal and a formal one where the language makes that difference. */
  texts: Record<Lang, PhraseText[]>;
  /** Other ways to say the same. Typed, they find this phrase. They are never shown as the translation. */
  also?: Partial<Record<Lang, string[]>>;
}

/** The content of the word list pack file. */
export interface LexiconPack {
  schema: 1;
  version: string;
  concepts: Concept[];
  phrases: Phrase[];
}

/** One row of the sentence bank. Text is from Tatoeba, with its author and licence. */
export interface SentenceRow {
  id: string;
  lang: Lang;
  text: string;
  author: string;
  licence: string;
  concepts: string[];
  pairs: { lang: Lang; id: string; text: string; author: string; licence: string }[];
}

/** The content of a sentence pack file, one language each. */
export interface SentencePack {
  schema: 1;
  lang: Lang;
  version: string;
  sentences: SentenceRow[];
}

// ───────────────────────── looking a word up ─────────────────────────

/** The four source marks of O1. One component draws them, so that no screen invents a fifth. */
export type SourceMark = 'list' | 'device' | 'guess' | 'model';

/** A note about the word in one language, in the language the reader reads. Its {cited words} are in `lang`. */
export interface LangNote {
  lang: Lang;
  text: string;
}

export interface ListSense {
  conceptId: string;
  gloss: string;
  hint: string | null;
  /** Only about the two languages of the lookup. Left out when there is none. */
  notes?: LangNote[];
  example: { target: Marked; gloss: string } | null;
}

/** Layers are shown in this order and are never merged into one answer. A guess looks like a guess: last place. */
export type WordLayer =
  | { source: 'list'; lemma: string; pos: PartOfSpeech; article: string | null; plural: string | null; senses: ListSense[] }
  | { source: 'device'; headword: string; translations: string[]; attribution: string }
  | { source: 'guess'; text: string; engine: TranslationEngineId };

/** The tapped form, found by a reverse lookup in the form tables. */
export interface FormMatch {
  lemma: string;
  /** Stem and inked ending: [{ okul }, { a, inked }]. */
  parts: MarkedPart[];
  /** The label comes from the locale file by this slot id. */
  slot: string;
  /** The unit whose `triggers.slots` holds this slot: "the rule behind the ending". */
  unitId: string | null;
}

export interface WordQuery {
  surface: string;
  lang: Lang;
  into: Lang;
}

export interface WordAnswer {
  surface: string;
  lang: Lang;
  into: Lang;
  layers: WordLayer[];
  /** Empty means: this exact form is not in our table. The word note says so. It never guesses an ending. */
  forms: FormMatch[];
}

/** Owner: page. The 'device' layer text never leaves the device and never enters a synced field. */
export type LookUpWord = (query: WordQuery) => Promise<WordAnswer>;

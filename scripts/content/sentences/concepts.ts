/**
 * Which concepts a bank sentence shows. A written form alone does not say: "nada" is "nothing" and "he
 * swims", "Sie" is "she", "they" and "you". For such a form the translations of the sentence decide.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import type { FunctionWords } from '../../../content/schema';
import { normalise } from '../engine';
import { formsOf } from '../words';

/**
 * Pronouns, question words and helping verbs that stand in the function words and in the word list with the
 * same meaning: "I" is "I". Any other concept that shares a form with a function word means something else
 * often enough ("daha" is "still" and "more", "como" is "I eat" and "like") that a translation has to decide.
 */
const SAME_AS_FUNCTION_WORD: ReadonlySet<string> = new Set([
  'i', 'you.one', 'you.several', 'you.formal', 'he', 'she', 'we', 'they', 'my', 'your', 'this', 'that',
  'who', 'what', 'where', 'when', 'why', 'how', 'which', 'not', 'be', 'be.state', 'have', 'do', 'can', 'must', 'want', 'like',
]);

/**
 * Greetings and polite answers made of everyday words: "a good day", "gracias por nada", "bu iyi bir şey
 * değil" say something else. Such a form is the greeting only when it is a whole part of the sentence, set
 * off by punctuation.
 */
const FORMULAS: ReadonlySet<string> = new Set([
  'good-morning', 'good-day', 'good-afternoon', 'good-evening', 'have-a-nice-day', 'have-a-nice-evening', 'you-are-welcome',
]);

/** One written form in a sentence, with every concept it can stand for. */
export interface Mention {
  ids: string[];
  /** More than one concept shares the form, or a concept and a function word that may mean something else. */
  isAmbiguous: boolean;
}

interface Span {
  start: number;
  end: number;
  form: string;
}

function isInside(inner: Span, outer: Span): boolean {
  return outer.start <= inner.start && inner.end <= outer.end && outer.end - outer.start > inner.end - inner.start;
}

/**
 * "it's" holds "is", and "he's got" holds "has". Only after words that take no possessive "'s", so "Tom's"
 * and "the dog's" are left alone.
 */
function spellOutS(text: string): string {
  return text.replace(/\b(it|he|she|that|there|here|what|who|where|how)'s\b(?=( got| been)?)/gu, (_, word: string, has?: string) => `${word} ${has === undefined ? 'is' : 'has'}`);
}

/** The word list has no past of "sein", "ser" and "estar" (English has "was"). Turkish puts it in an ending. */
const PAST_OF_BE = {
  en: [],
  de: ['war', 'warst', 'waren', 'wart'],
  es: ['era', 'eras', 'éramos', 'erais', 'eran', 'estaba', 'estabas', 'estábamos', 'estabais', 'estaban'],
  tr: [],
} satisfies Record<Lang, readonly string[]>;

/** The forms of the word list that stand whole in a text. "kız" inside a matched "kız arkadaş" is none. */
export function mentionFinder(concepts: readonly Concept[], lang: Lang, functionWords: readonly string[]): (text: string) => Mention[] {
  const byForm = new Map<string, Set<string>>();
  for (const concept of concepts) {
    // The article alone says nothing about the concept.
    const forms = formsOf(concept, lang).filter((form) => form !== '' && form !== concept.words[lang].article);
    for (const form of forms.map((value) => normalise(value, lang))) {
      byForm.set(form, (byForm.get(form) ?? new Set()).add(concept.id));
    }
  }
  const alsoFunction = new Set(functionWords.map((word) => normalise(word, lang)));
  const longest = Math.max(1, ...[...byForm.keys()].map((form) => form.split(' ').length));
  const read = (text: string): string => {
    const normalised = normalise(text, lang);
    return lang === 'en' ? spellOutS(normalised) : normalised;
  };
  return (text) => {
    const words = read(text).split(' ');
    const parts = new Set(text.split(/[.,!?;:…"„“”«»¿¡–—()]+/u).map((part) => read(part.trim())));
    const idsOf = (form: string): string[] => [...(byForm.get(form) ?? [])].filter((id) => parts.has(form) || !FORMULAS.has(id));
    const spans: Span[] = [];
    for (let start = 0; start < words.length; start += 1) {
      for (let end = start + 1; end <= Math.min(words.length, start + longest); end += 1) {
        const form = words.slice(start, end).join(' ');
        if (idsOf(form).length > 0) spans.push({ start, end, form });
      }
    }
    return spans
      .filter((span) => !spans.some((other) => isInside(span, other)))
      .map(({ form }) => {
        const ids = idsOf(form);
        const isOtherWord = alsoFunction.has(form) && !ids.every((id) => SAME_AS_FUNCTION_WORD.has(id));
        return { ids, isAmbiguous: ids.length > 1 || isOtherWord };
      });
  };
}

/** The concepts that the translations of a sentence show, each read in its own language. */
export function translatedFinder(concepts: readonly Concept[], functionWords: FunctionWords): (translations: readonly { lang: Lang; text: string }[]) => Set<string> {
  const finders = new Map(LANGS.map((lang) => [lang, mentionFinder(concepts, lang, functionWords[lang] ?? [])]));
  const shownBy = ({ lang, text }: { lang: Lang; text: string }): string[] => {
    const ids = (finders.get(lang)?.(text) ?? []).flatMap((mention) => mention.ids);
    const past = new Set(PAST_OF_BE[lang].map((word) => normalise(word, lang)));
    return normalise(text, lang).split(' ').some((word) => past.has(word)) ? [...ids, 'be', 'be.state'] : ids;
  };
  return (translations) => new Set(translations.flatMap(shownBy));
}

/**
 * The concepts of a sentence. A form of one concept stands for it. An ambiguous form stands only for the
 * concepts that a translation shows too, and for none when no translation shows one.
 */
export function supportedConcepts(mentions: readonly Mention[], translated: ReadonlySet<string>): string[] {
  const found = mentions.flatMap(({ ids, isAmbiguous }) => (isAmbiguous ? ids.filter((id) => translated.has(id)) : ids));
  return [...new Set(found)].toSorted();
}

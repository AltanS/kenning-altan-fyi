/**
 * What a word of the learner means, in the one language they read meanings in. The word card, the exercises and the
 * table of own words all ask here, so they cannot say different things.
 */
import type { Concept, LangNote } from '#app/lib/dictionary/contracts';
import { glossOf, notesOf } from '#app/lib/dictionary/lookup';
import { plain, type Lang } from '#app/lib/lang';
import type { LearnerItem } from '#app/lib/store/ports';
import { normalise } from '#app/lib/tutor/check/normalise';
import { unreadableKeys } from '#app/lib/tutor/own-words/gloss-lang';
import type { LanguageContent } from '../content/language-content';
import type { ShownGloss } from './learner-setup';

export interface RowMeaning {
  /** null when the meaning is in the right language and was not kept: it came from a dictionary of another device. */
  gloss: ShownGloss | null;
  /** Tells two meanings of the word apart. null when nobody knows which of them is meant. */
  hint: string | null;
  /** About the word in the learned language. Left out when there is none. */
  notes?: LangNote[];
  isMachineGuess: boolean;
}

export interface MeaningSources {
  content: Pick<LanguageContent, 'conceptOf' | 'sensesOf'>;
  glossLang: Lang;
}

/** True when the sentence holds the word of this meaning, in any of its forms. Accents count: "esta" is not "está". */
function holds(sentence: string, { concept, lang }: { concept: Concept; lang: Lang }): boolean {
  const { lemma, also = [], variants = [], forms } = concept.words[lang];
  const said = ` ${normalise(sentence, lang)} `;
  const written = [lemma, ...also, ...variants, ...Object.values(forms).map(plain)].map((form) =>
    normalise(form, lang),
  );
  return written.some((form) => form !== '' && said.includes(` ${form} `));
}

/**
 * The meanings the word can have where the learner met it. A lookup keeps the first one of the list when nobody
 * chooses, and the first one can be wrong for the sentence: "sein" is first "who or what you are", also in "Wo ist
 * mein Schlüssel?". So the translation of the sentence decides, as far as it can.
 */
function sensesMeant(row: LearnerItem, { concept, content }: { concept: Concept; content: MeaningSources['content'] }) {
  const senses = content.sensesOf(row.lemma);
  // A meaning that is not the first one was picked, and without a sentence the learner saw the list itself.
  if (row.context === null || senses[0]?.id !== concept.id) return [concept];
  const proven = senses.filter((sense) => holds(row.contextGloss ?? '', { concept: sense, lang: row.glossLang }));
  return proven.length === 0 ? senses : proven;
}

/** A meaning that is true for all of them: the words they share, else the word of each. */
function sharedGloss(senses: readonly Concept[], lang: Lang): string {
  const words = senses.map((sense) => [sense.words[lang].lemma, ...(sense.words[lang].also ?? [])]);
  const [first = []] = words;
  const shared = first.filter((word) => words.every((others) => others.includes(word)));
  return (shared.length > 0 ? shared : [...new Set(senses.map((sense) => sense.words[lang].lemma))]).join(', ');
}

/** One meaning of the word list, with `text` as the word for it. */
export function conceptMeaning(
  concept: Concept,
  { lang, glossLang, text }: { lang: Lang; glossLang: Lang; text: string },
): RowMeaning {
  const meaning: RowMeaning = {
    gloss: { text, lang: glossLang },
    hint: concept.hint?.[glossLang] ?? null,
    isMachineGuess: false,
  };
  const notes = notesOf(concept, { about: [lang], readIn: glossLang });
  if (notes.length > 0) meaning.notes = notes;
  return meaning;
}

function listMeaning(
  row: LearnerItem,
  { concept, content, glossLang }: MeaningSources & { concept: Concept },
): RowMeaning {
  const senses = sensesMeant(row, { concept, content });
  const [only] = senses;
  if (only === undefined || senses.length > 1)
    return { gloss: { text: sharedGloss(senses, glossLang), lang: glossLang }, hint: null, isMachineGuess: false };
  return conceptMeaning(only, { lang: row.lang, glossLang, text: glossOf({ concept: only }, glossLang) });
}

/** null when the word has no meaning in this language. Then it is left out: a meaning in another one never stands in. */
export function rowMeaning(row: LearnerItem, { content, glossLang }: MeaningSources): RowMeaning | null {
  const concept = row.conceptId === null ? null : content.conceptOf(row.conceptId);
  const isSameLanguage = row.glossLang === glossLang;
  const isOwnText = isSameLanguage && row.glossSource === 'own';
  if (concept !== null && !isOwnText) return listMeaning(row, { concept, content, glossLang });
  if (!isSameLanguage) return null;
  // The meaning from an imported dictionary stays on the device that has the dictionary.
  const text = row.gloss === '' ? (row.local?.gloss ?? '') : row.gloss;
  return {
    gloss: text === '' ? null : { text, lang: glossLang },
    hint: null,
    isMachineGuess: row.glossSource === 'guess',
  };
}

/** The cards that wait for another meaning language. The planner asks none of them, so no screen may count them. */
export function waitingKeys(rows: readonly LearnerItem[], sources: MeaningSources): ReadonlySet<string> {
  return unreadableKeys(rows, (row) => rowMeaning(row, sources) !== null);
}

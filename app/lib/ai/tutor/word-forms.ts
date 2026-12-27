/**
 * The forms of the words of a question, from the form tables of the word list. A model then reads "saatler" as a fact
 * and has nothing to remember.
 */
import type { Concept } from '#app/lib/dictionary/contracts';
import type { Lexicon, ListForm } from '#app/lib/dictionary/lexicon';
import { plain, type ExplainLang, type Lang } from '#app/lib/lang';
import { lineTokens } from '#app/lib/page/tokens';

/** More words than this and the facts are a word list, not an answer. */
const MOST_WORDS = 3;

const PARTS: ReadonlyMap<string, string> = new Map([
  ['pl', 'plural'],
  ['acc', 'accusative'],
  ['dat', 'dative'],
  ['loc', 'locative (where)'],
  ['abl', 'ablative (from where)'],
  ['gen', 'genitive (whose)'],
  ['poss', 'possessive'],
  ['pres', 'present'],
  ['yor', 'present in -yor'],
  ['past', 'past'],
  ['indef', 'simple past'],
  ['neg', 'negative'],
  ['question', 'question'],
  ['be', '"to be"'],
  ['inf', 'infinitive'],
  ['part', 'past participle'],
  ['ger', 'gerund'],
  ['ing', '-ing form'],
  ['comp', 'comparative'],
  ['sup', 'superlative'],
  ['f', 'feminine'],
  ['short', 'short form'],
  ['sg', ''],
  ['1sg', 'I'],
  ['2sg', 'you (one person)'],
  ['3sg', 'he, she, it'],
  ['1pl', 'we'],
  ['2pl', 'you (several)'],
  ['3pl', 'they'],
]);

/** "neg.past.2sg" reads "negative past, you (one person)". A part that is not listed is a person of the language. */
export function slotName(slot: string): string {
  const parts = slot.split('.');
  const last = parts.length > 1 && /^(?:\d(?:sg|pl)|yo|tu|el|nosotros|vosotros|ellos|ich|du|er|wir|ihr|sie|she)$/u.test(parts.at(-1) ?? '') ? parts.pop() : undefined;
  const name = parts.map((part) => PARTS.get(part) ?? part).filter((part) => part !== '').join(' ');
  return last === undefined ? name : name + ', ' + (PARTS.get(last) ?? last);
}

export function formsLine(concept: Concept, lang: Lang, explainIn: ExplainLang): string | null {
  const word = concept.words[lang];
  const forms = Object.entries(word.forms).map(([slot, form]) => slotName(slot) + ' "' + plain(form) + '"');
  if (forms.length === 0) return null;
  return 'Forms of "' + word.lemma + '" (' + concept.words[explainIn].lemma + '): ' + forms.join('; ') + '.';
}

export interface WordFormsInput {
  text: string;
  lang: Lang;
  explainIn: ExplainLang;
  lexicon: Lexicon;
}

export interface WordForms {
  /** Which form each written word is. */
  notes: string[];
  /** All forms of each word that was found. */
  tables: string[];
  /** The slots of the forms that stand in the text: they say which rule the text is about. */
  slots: ReadonlySet<string>;
}

/** Their forms fill the facts of every sentence and answer no question. */
const PERSONS = new Set(['ich', 'du', 'er', 'sie', 'wir', 'ihr', 'yo', 'tú', 'él', 'ella', 'nosotros', 'ellos', 'ben', 'sen', 'o', 'biz', 'siz', 'onlar', 'I', 'you', 'he', 'she', 'we', 'they']);

/** A preposition that reads like a form of a verb: "para" is no "parar" in a sentence about por and para. */
const PREPOSITIONS = { de: new Set(['wegen', 'trotz', 'statt', 'während']), en: new Set<string>(), es: new Set(['para', 'sobre', 'entre']), tr: new Set<string>() } satisfies Record<Lang, ReadonlySet<string>>;

/** Every word of the list that the text can be. "fui" is a form of "ser" and of "ir", and both are named. */
function readingsOf(lexicon: Lexicon, token: string, lang: Lang): { concept: Concept; forms: ListForm[] }[] {
  const readings = new Map<string, { concept: Concept; forms: ListForm[] }>();
  for (const form of lexicon.forms(token, lang)) {
    const reading = readings.get(form.concept.id) ?? { concept: form.concept, forms: [] };
    reading.forms.push(form);
    readings.set(form.concept.id, reading);
  }
  const own = lexicon.words(token, lang)[0]?.concept;
  if (readings.size === 0 && own !== undefined) readings.set(own.id, { concept: own, forms: [] });
  return [...readings.values()].filter(({ concept }) => !PERSONS.has(concept.words[lang].lemma));
}

/** One spelling can be two forms ("anahtarı"), so every one is named and none is picked. */
function noteOf(readings: readonly { concept: Concept; forms: ListForm[] }[], lang: Lang): string | null {
  const [first] = readings.flatMap(({ forms }) => forms);
  if (first === undefined) return null;
  const said = readings
    .filter(({ forms }) => forms.length > 0)
    .map(({ concept, forms }) => 'the ' + [...new Set(forms.map(({ slot }) => slotName(slot)))].join(' or the ') + ' of "' + concept.words[lang].lemma + '"');
  return '"' + plain(first.marked) + '" is ' + said.join(', or ') + '.';
}

/** The words of a text that the list knows, with their forms. */
export function wordForms({ text, lang, explainIn, lexicon }: WordFormsInput): WordForms {
  const lines = new Map<string, string>();
  const notes = new Set<string>();
  const slots = new Set<string>();
  for (const { word } of lineTokens(text)) {
    if (word.length < 2 || lines.size >= MOST_WORDS || PREPOSITIONS[lang].has(word.toLocaleLowerCase(lang))) continue;
    const readings = readingsOf(lexicon, word, lang);
    const note = noteOf(readings, lang);
    if (note !== null) notes.add(note);
    for (const { concept, forms } of readings) {
      for (const { slot } of forms) slots.add(slot);
      const line = formsLine(concept, lang, explainIn);
      if (line !== null) lines.set(concept.id, line);
    }
  }
  return { notes: [...notes], tables: [...lines.values()], slots };
}

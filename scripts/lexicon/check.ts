/**
 * The structural check of the word list. It proves shape, not language: a wrong gender passes here.
 * The official checker is scripts/content/**. This one runs on the authors' files and names the line to fix.
 */
import type { Concept, Word } from '#app/lib/dictionary/contracts';
import { isWellMarked, LANGS, type Lang, plain } from '#app/lib/lang';
import { type Entry, type InventoryRow, parseLemma, TOPICS } from './source.ts';

const BAND_SIZE = 500;
const FIRST_WORDS = 60;
const TOPIC_MIN = 100;
const TOPIC_MAX = 160;
const MAX_WORDS = 8;

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

function repeated<Item>(items: readonly Item[], keyOf: (item: Item) => string): [string, Item[]][] {
  return [...groupBy(items, keyOf)].filter(([, group]) => group.length > 1);
}

export function checkInventory(rows: readonly InventoryRow[]): string[] {
  const problems = repeated(rows, (row) => row.id).map(([id]) => 'inventory: the id ' + id + ' is there twice');
  for (const [band, group] of groupBy(rows, (row) => String(row.band))) {
    if (group.length !== BAND_SIZE) problems.push('inventory: band ' + band + ' has ' + group.length + ' concepts, not ' + BAND_SIZE);
  }
  for (const topic of TOPICS) {
    const size = rows.filter((row) => row.topic === topic).length;
    const isRight = topic === 'first-words' ? size === FIRST_WORDS : size >= TOPIC_MIN && size <= TOPIC_MAX;
    if (!isRight) problems.push('inventory: topic ' + topic + ' has ' + size + ' concepts');
  }
  for (const lang of LANGS) {
    const shared = repeated(rows, (row) => parseLemma(row[lang], lang, row.pos === 'noun').lemma.toLocaleLowerCase(lang));
    for (const [lemma, group] of shared) {
      const bare = group.filter((row) => row['hint.en'] === '');
      if (bare.length > 0) problems.push('inventory: ' + lang + ' "' + lemma + '" is ' + group.map((row) => row.id).join(', ') + ', so ' + bare.map((row) => row.id).join(', ') + ' needs a hint');
    }
  }
  return problems;
}

export function checkCoverage(rows: readonly InventoryRow[], entries: readonly Entry[], bands: readonly number[]): string[] {
  const written = new Map(entries.map((entry) => [entry.id, entry.file]));
  const known = new Map(rows.map((row) => [row.id, row.topic + '.' + row.band + '.txt']));
  return [
    ...repeated(entries, (entry) => entry.id).map(([id]) => 'entries: ' + id + ' is there twice'),
    ...entries.filter((entry) => known.get(entry.id) !== entry.file).map((entry) => 'entries: ' + entry.id + ' in ' + entry.file + ' belongs in ' + (known.get(entry.id) ?? 'no file, the inventory does not have it')),
    ...rows.filter((row) => bands.includes(row.band) && !written.has(row.id)).map((row) => 'entries: ' + row.id + ' has no entry'),
  ];
}

/** Nouns that people use without an article. The inventory leaves it out on purpose. */
const BARE_NOUNS = new Set([
  'internet',
  'Weihnachten',
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
]);

const LETTER = /[\p{L}\p{N}]/u;

/** How often `form` stands in the sentence as a whole word, in any case. */
export function occurrences(sentence: string, form: string, lang: Lang): number {
  const text = sentence.toLocaleLowerCase(lang);
  const wanted = form.toLocaleLowerCase(lang);
  let count = 0;
  for (let at = text.indexOf(wanted); at !== -1; at = text.indexOf(wanted, at + 1)) {
    const before = text[at - 1] ?? ' ';
    const after = text[at + wanted.length] ?? ' ';
    if (!LETTER.test(before) && !LETTER.test(after)) count += 1;
  }
  return count;
}

export function formsOf(word: Word): string[] {
  return [word.lemma, ...(word.also ?? []), ...(word.variants ?? []), ...Object.values(word.forms).map(plain)];
}

function checkSentence(concept: Concept, lang: Lang): string[] {
  const sentence = concept.example[lang];
  const form = concept.exampleForm[lang];
  const say = (text: string): string => concept.id + ' ' + lang + ': ' + text;
  const problems: string[] = [];
  const size = sentence.split(/\s+/u).length;
  if (size > MAX_WORDS) problems.push(say(size + ' words in "' + sentence + '"'));
  if (!/^[¿¡]?[\p{Lu}\p{N}]/u.test(sentence)) problems.push(say('no capital at the start of "' + sentence + '"'));
  if (!/[.?!]$/u.test(sentence)) problems.push(say('no final mark in "' + sentence + '"'));
  if (/[–—!]/u.test(sentence)) problems.push(say('a long dash or an exclamation mark in "' + sentence + '"'));
  if (lang === 'es' && sentence.includes('?') !== sentence.includes('¿')) problems.push(say('¿ and ? do not match'));
  if (occurrences(sentence, form, lang) !== 1) problems.push(say('"' + form + '" is not there exactly once in "' + sentence + '"'));
  // A screen that marks the word may search for plain text, so "day" must not stand in "Today" as well.
  if (sentence.split(form).length > 2) problems.push(say('"' + form + '" also stands inside another word of "' + sentence + '"'));
  const isKnown = formsOf(concept.words[lang]).some((known) => known.toLocaleLowerCase(lang) === form.toLocaleLowerCase(lang));
  if (!isKnown && lang !== 'tr') problems.push(say('"' + form + '" is not in the forms of "' + concept.words[lang].lemma + '"'));
  return problems;
}

function checkWord(concept: Concept, lang: Lang): string[] {
  const word = concept.words[lang];
  const say = (text: string): string => concept.id + ' ' + lang + ': ' + text;
  const others = [...(word.also ?? []), ...(word.near ?? []), ...(word.variants ?? [])];
  const problems = repeated([word.lemma, ...others], (text) => text.toLocaleLowerCase(lang)).map(([text]) => say('"' + text + '" is there twice'));
  const badMark = Object.entries(word.forms).find(([, form]) => !isWellMarked(form) || form.includes('||') || plain(form).trim() !== plain(form));
  if (badMark !== undefined) problems.push(say('the bars in ' + badMark[0] + ' "' + badMark[1] + '"'));
  const takesArticle = concept.pos === 'noun' && (lang === 'de' || lang === 'es') && !BARE_NOUNS.has(word.lemma);
  if (takesArticle && word.article === undefined) problems.push(say('a noun without an article'));
  return problems;
}

const CITED = /\{([^{}]+)\}/gu;

/** The note about one language cites words of it, so all four texts cite the same ones. */
function checkNote(concept: Concept, about: Lang): string[] {
  const note = concept.notes?.[about];
  if (note === undefined) return [];
  const cited = (text: string): string => [...text.matchAll(CITED)].map(([, word]) => word).join(', ');
  const say = (lang: Lang, text: string): string => concept.id + ' ' + about + ' note, ' + lang + ': ' + text;
  return LANGS.flatMap((lang) => [
    ...(/[–—!]/u.test(note[lang]) ? [say(lang, 'a long dash or an exclamation mark in "' + note[lang] + '"')] : []),
    ...(/[{}]/u.test(note[lang].replace(CITED, '')) ? [say(lang, 'a brace without its other half in "' + note[lang] + '"')] : []),
    ...(cited(note[lang]) === cited(note.en) ? [] : [say(lang, 'cites "' + cited(note[lang]) + '", and English cites "' + cited(note.en) + '"')]),
  ]);
}

export function checkConcepts(concepts: readonly Concept[]): string[] {
  const problems = concepts.flatMap((concept) => LANGS.flatMap((lang) => [...checkWord(concept, lang), ...checkSentence(concept, lang), ...checkNote(concept, lang)]));
  for (const lang of LANGS) {
    for (const [text, group] of repeated(concepts, (concept) => concept.example[lang])) problems.push(lang + ' "' + text + '" is the example of ' + group.map((concept) => concept.id).join(', '));
  }
  return problems;
}

/** Turkish endings can stand on each other (anahtar-ım-ı). These forms are outside the nine slots, so a person reads them. */
export function stackedForms(concepts: readonly Concept[]): string[] {
  return concepts
    .filter((concept) => !formsOf(concept.words.tr).some((form) => form.toLocaleLowerCase('tr') === concept.exampleForm.tr.toLocaleLowerCase('tr')))
    .map((concept) => concept.id + ': ' + concept.words.tr.lemma + ', ' + concept.exampleForm.tr);
}

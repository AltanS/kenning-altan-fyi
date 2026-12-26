/**
 * Turns Tatoeba's exports into bank rows (SPEC 7). Only pairs a person linked directly, every row with its
 * author and licence, and only words of the word list. Pure but for the line readers it is given.
 */
import type { Concept, SentenceRow } from '#app/lib/dictionary/contracts';
import { LANGS, type Lang } from '#app/lib/lang';
import type { FunctionWords } from '../../../content/schema';
import { normalise } from '../engine';
import { formsOf, wordSet } from '../words';
import { sentenceProblem, unknownWords } from './filters';
import { topicProblem } from './topics';

export const ISO3 = { en: 'eng', de: 'deu', tr: 'tur', es: 'spa' } as const satisfies Record<Lang, string>;

/** Enough sentences of one concept to vary a gap, few enough to keep the pack small. */
export const PER_CONCEPT = 5;

type Licence = 'CC BY 2.0 FR' | 'CC0 1.0';

interface Origin {
  id: string;
  lang: Lang;
  text: string;
  author: string;
  licence: Licence;
}

/** The exports of one language, as lines. */
export interface Exports {
  /** "id lang text username added modified", tab separated. */
  sentences: (lang: Lang) => AsyncIterable<string>;
  /** "sentenceId translationId", the direct links from one language to another. */
  links: (from: Lang, to: Lang) => AsyncIterable<string>;
  /** "id lang text modified": the sentences released under CC0. */
  cc0: (lang: Lang) => AsyncIterable<string>;
}

export interface BankInput {
  lang: Lang;
  concepts: readonly Concept[];
  functionWords: FunctionWords;
  names: readonly string[];
  exports: Exports;
  perConcept?: number;
}

interface Candidate {
  id: string;
  text: string;
  author: string;
  concepts: string[];
}

/** Which concepts a sentence shows: a form of one or more words that stands in it whole. */
function conceptFinder(concepts: readonly Concept[], lang: Lang): (text: string) => string[] {
  const byForm = new Map<string, Set<string>>();
  for (const concept of concepts) {
    // The article alone says nothing about the concept.
    const forms = formsOf(concept, lang).filter((form) => form !== '' && form !== concept.words[lang].article);
    for (const form of forms.map((value) => normalise(value, lang))) {
      byForm.set(form, (byForm.get(form) ?? new Set()).add(concept.id));
    }
  }
  const longest = Math.max(1, ...[...byForm.keys()].map((form) => form.split(' ').length));
  return (text) => {
    const words = normalise(text, lang).split(' ');
    const found = new Set<string>();
    for (let start = 0; start < words.length; start += 1) {
      for (let size = 1; size <= longest && start + size <= words.length; size += 1) {
        for (const id of byForm.get(words.slice(start, start + size).join(' ')) ?? []) found.add(id);
      }
    }
    return [...found].toSorted();
  };
}

function isFit(text: string, lang: Lang): boolean {
  return sentenceProblem(text) === null && topicProblem(text, lang) === null;
}

/** Tatoeba writes "\N" where a sentence has no owner. SPEC 7 leaves such rows out. */
function parseSentence(line: string): { id: string; text: string; author: string } | null {
  const [id = '', , text = '', author = ''] = line.split('\t');
  return id === '' || text === '' || author === '' || author === '\\N' ? null : { id, text, author };
}

async function candidates({ lang, concepts, functionWords, names, exports }: BankInput): Promise<Candidate[]> {
  const known = wordSet([...concepts.flatMap((concept) => formsOf(concept, lang)), ...(functionWords[lang] ?? []), ...names], lang);
  const conceptsIn = conceptFinder(concepts, lang);
  const byText = new Map<string, Candidate>();
  for await (const line of exports.sentences(lang)) {
    const sentence = parseSentence(line);
    if (sentence === null || !isFit(sentence.text, lang) || unknownWords(sentence.text, lang, known).length > 0) continue;
    const found = conceptsIn(sentence.text);
    if (found.length === 0) continue;
    const key = normalise(sentence.text, lang);
    if (!byText.has(key)) byText.set(key, { ...sentence, concepts: found });
  }
  return [...byText.values()];
}

/** For each candidate, the sentences a person linked to it, one per other language. */
async function pairsOf(ids: ReadonlySet<string>, lang: Lang, exports: Exports): Promise<Map<string, Origin[]>> {
  const pairs = new Map<string, Origin[]>();
  for (const other of LANGS.filter((candidate) => candidate !== lang)) {
    const wanted = new Map<string, string[]>();
    for await (const line of exports.links(lang, other)) {
      const [from = '', to = ''] = line.split('\t');
      if (ids.has(from)) wanted.set(to, [...(wanted.get(to) ?? []), from]);
    }
    if (wanted.size === 0) continue;
    const found = new Map<string, Origin>();
    const free = await cc0Among(new Set(wanted.keys()), other, exports);
    for await (const line of exports.sentences(other)) {
      const sentence = parseSentence(line);
      // A clean sentence with a translation that says something else is left without that pair.
      if (sentence === null || !wanted.has(sentence.id) || topicProblem(sentence.text, other) !== null) continue;
      for (const from of wanted.get(sentence.id) ?? []) {
        const before = found.get(from);
        // One pair per language: the shortest, then the oldest id, so two runs choose the same.
        if (before !== undefined && compareSentences(before, sentence) <= 0) continue;
        found.set(from, { ...sentence, lang: other, licence: free.has(sentence.id) ? 'CC0 1.0' : 'CC BY 2.0 FR' });
      }
    }
    for (const [from, origin] of found) pairs.set(from, [...(pairs.get(from) ?? []), origin]);
  }
  return pairs;
}

async function cc0Among(ids: ReadonlySet<string>, lang: Lang, exports: Exports): Promise<Set<string>> {
  const free = new Set<string>();
  for await (const line of exports.cc0(lang)) {
    const id = line.slice(0, line.indexOf('\t'));
    if (ids.has(id)) free.add(id);
  }
  return free;
}

function compareSentences(a: { id: string; text: string }, b: { id: string; text: string }): number {
  return a.text.length - b.text.length || Number(a.id) - Number(b.id);
}

export async function buildBank(input: BankInput): Promise<SentenceRow[]> {
  const { lang, exports, perConcept = PER_CONCEPT } = input;
  const all = await candidates(input);
  const pairs = await pairsOf(new Set(all.map((candidate) => candidate.id)), lang, exports);
  const used = new Map<string, number>();
  const chosen = all
    .filter((candidate) => pairs.has(candidate.id))
    .toSorted(compareSentences)
    .filter((candidate) => {
      if (candidate.concepts.every((id) => (used.get(id) ?? 0) >= perConcept)) return false;
      for (const id of candidate.concepts) used.set(id, (used.get(id) ?? 0) + 1);
      return true;
    });
  const free = await cc0Among(new Set(chosen.map((candidate) => candidate.id)), lang, exports);
  return chosen.map(({ id, text, author, concepts }) => ({
    id,
    lang,
    text,
    author,
    licence: free.has(id) ? 'CC0 1.0' : 'CC BY 2.0 FR',
    concepts,
    pairs: (pairs.get(id) ?? []).map((origin) => ({ lang: origin.lang, id: origin.id, text: origin.text, author: origin.author, licence: origin.licence })),
  }));
}

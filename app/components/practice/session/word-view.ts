import { langOfKey } from '#app/lib/tutor/plan/item-key';
import type { LearnerItem } from '#app/lib/store/ports';
import { candidateKeys, recallItems } from '#app/lib/tutor/own-words/recall-items';
import { GAP_MARK, type Card, type GapItem } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import { pickGloss, type LearnerSetup } from '../learner/learner-setup';
import type { Task, WordContext, WordView } from './task';

export interface WordSources {
  content: LanguageContent;
  setup: Pick<LearnerSetup, 'glossLang' | 'explainIn'>;
  rows: readonly LearnerItem[];
  cardOf: (itemKey: string) => Card | null;
  /** Exercises that the learner took out. */
  hidden: ReadonlySet<string>;
}

interface FoundWord {
  word: WordView;
  gap: GapItem | null;
}

function contextOf(row: LearnerItem): WordContext | null {
  const { context, contextForm, contextGloss, glossLang } = row;
  const at = context === null || contextForm === null || contextForm === '' ? -1 : context.indexOf(contextForm);
  if (context === null || contextForm === null || at < 0) return null;
  return {
    before: context.slice(0, at),
    form: contextForm,
    after: context.slice(at + contextForm.length),
    gloss: contextGloss === null || contextGloss === '' ? null : { text: contextGloss, lang: glossLang },
  };
}

function fromRow(row: LearnerItem, itemKey: string, { content, cardOf, setup }: WordSources): FoundWord | null {
  const concept = row.conceptId === null ? null : content.conceptOf(row.conceptId);
  const facts = concept === null ? null : content.factsOf(concept.words[content.lang]);
  const items = recallItems({ row, facts, cardOf });
  const item = items.find((candidate) => candidate.itemKey === itemKey) ?? items[0];
  if (item === undefined) return null;
  // The meaning from an imported dictionary stays on the device that has the dictionary.
  const meaning = item.gloss === '' ? (row.local?.gloss ?? '') : item.gloss;
  const word: WordView = {
    itemKey,
    lemma: row.lemma,
    article: item.key.article,
    gloss: meaning === '' ? null : { text: meaning, lang: row.glossLang },
    hint: concept?.hint?.[setup.glossLang] ?? null,
    isMachineGuess: item.isMachineGuess,
    key: item.key,
    context: contextOf(row),
  };
  return { word, gap: item.gap };
}

/** A topic word or a word of a unit. It lives in the word list and has no row of its own. */
function fromList(itemKey: string, { content, setup }: WordSources): FoundWord | null {
  const [kind, conceptId = ''] = itemKey.split(':');
  const concept = kind === 'c' ? content.conceptOf(conceptId) : null;
  if (concept === null) return null;
  const word = concept.words[content.lang];
  const facts = content.factsOf(word);
  const { glossLang } = setup;
  const example = concept.example[content.lang];
  const form = concept.exampleForm[content.lang];
  const at = example.indexOf(form);
  const view: WordView = {
    itemKey,
    lemma: word.lemma,
    article: facts.article,
    gloss: pickGloss({ [glossLang]: concept.words[glossLang].lemma }, setup),
    hint: concept.hint?.[glossLang] ?? null,
    isMachineGuess: false,
    key: { lemma: word.lemma, ...facts },
    context:
      at < 0 ? null : (
        {
          before: example.slice(0, at),
          form,
          after: example.slice(at + form.length),
          gloss: { text: concept.example[glossLang], lang: glossLang },
        }
      ),
  };
  return { word: view, gap: null };
}

function findWord(itemKey: string, sources: WordSources): FoundWord | null {
  if (langOfKey(itemKey) !== sources.content.lang) return null;
  const row = sources.rows.find((candidate) => candidateKeys(candidate).includes(itemKey));
  return row === undefined ? fromList(itemKey, sources) : fromRow(row, itemKey, sources);
}

/** The dictionary form behind an item key. null when the word is gone. */
export function lemmaOfKey(itemKey: string, sources: WordSources): string | null {
  return findWord(itemKey, sources)?.word.lemma ?? null;
}

/** The page a new word is met on. null when the word is gone, for example deleted on another device. */
export function meetTask(itemKey: string, sources: WordSources): Task | null {
  const found = findWord(itemKey, sources);
  return found === null ? null : { kind: 'meet', word: found.word };
}

/**
 * The question for a word: turn the card, or write the word. A word that the learner opened in a
 * sentence is asked in that sentence.
 */
export function wordTask(itemKey: string, sources: WordSources): Task | null {
  const found = findWord(itemKey, sources);
  if (found === null) return null;
  const { word, gap } = found;
  if (itemKey.endsWith(':r')) return { kind: 'flip', word };
  if (word.gloss === null) return { kind: 'flip', word };
  if (gap === null || sources.hidden.has(gap.id)) return { kind: 'recall', word };
  return { kind: 'exercise', item: gap, recordKey: itemKey, unit: null, word };
}

export interface GapParts {
  before: string;
  after: string;
}

export function splitGap(sentence: string): GapParts {
  const [before = '', after = ''] = sentence.split(GAP_MARK);
  return { before, after };
}

/** The gap is the whole sentence, so whole sentences are the choice and a blank would say nothing. */
export function isGapAll(sentence: string): boolean {
  return sentence.trim() === GAP_MARK;
}

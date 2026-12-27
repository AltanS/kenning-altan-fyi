/** The pool for "make a sentence" while no course skill is ready. See OWN_SENTENCES. */
import type { Lang } from '#app/lib/lang';
import type { EntryRow, LearnerItem } from '#app/lib/store/ports';
import type { BankSentence, PlannerDeps } from '#app/lib/tutor/today/ports';
import { bankSentenceId, ownSentenceId, type ResolvedExercise, type TranslateItem } from '#app/lib/tutor/types';

const MAX_WORDS = 14;
/** The characters that would make a sentence a key pattern. */
const PATTERN = /[()[\]]/u;

export interface PlanWord {
  itemKey: string;
  lemma: string;
  row: LearnerItem | null;
}

function sentenceTask(input: { id: string; target: string; gloss: TranslateItem['gloss']; recordKey: string }): ResolvedExercise {
  const { id, target, gloss, recordKey } = input;
  return { recordKey, item: { type: 'translate', id, gloss, accepted: [target], wrong: [] } };
}

/** A pair of the bank as an exercise. It keeps the names of its authors. */
export function bankTask({ sentence, recordKey }: { sentence: BankSentence; recordKey: string }): ResolvedExercise {
  const { id, target, gloss, credit } = sentence;
  return { ...sentenceTask({ id: bankSentenceId(id), target, gloss, recordKey }), credit };
}

/** The sentence a word was opened in, only when the reader typed it in the learned language. */
function ownTask({ word, entry, glossLang }: { word: PlanWord; entry: EntryRow | null; glossLang: Lang }): ResolvedExercise | null {
  const { row, itemKey } = word;
  const sentence = row?.context?.trim() ?? '';
  // A sentence of a model is never the key of a closed exercise. It is asked as an open gap only.
  if (row === null || row.source === 'tutor' || entry === null || entry.from !== row.lang || row.glossLang !== glossLang || sentence === '') return null;
  if (sentence.split(/\s+/u).length > MAX_WORDS || PATTERN.test(sentence)) return null;
  const meaning = row.contextGloss ?? entry.translation;
  if (meaning === null) return null;
  const gloss: TranslateItem['gloss'] = {};
  gloss[glossLang] = meaning;
  return sentenceTask({ id: ownSentenceId(row.id), target: sentence, gloss, recordKey: itemKey });
}

export interface SentenceInput {
  lang: Lang;
  /** The meaning is the whole question, so a sentence without one in this language is none. */
  glossLang: Lang;
  words: readonly PlanWord[];
  deps: PlannerDeps;
  /** False for a sentence that is hidden or was asked in the last days. */
  isUsable: (exerciseId: string) => boolean;
}

/** The reader's own sentences. When none is left, the pairs of the sentence bank. */
export async function sentenceTasks({ lang, glossLang, words, deps, isUsable }: SentenceInput): Promise<ResolvedExercise[]> {
  const own = await Promise.all(
    words.map(async (word) => {
      const entryId = word.row?.entryId ?? null;
      return ownTask({ word, entry: entryId === null ? null : await deps.store.rows.history.get(entryId), glossLang });
    }),
  );
  const typed = own.filter((task) => task !== null).filter((task) => isUsable(task.item.id));
  if (typed.length > 0) return typed;
  const banked = await Promise.all(
    words.map(async (word) =>
      (await deps.bankSentences(lang, word.lemma))
        .filter((sentence) => !PATTERN.test(sentence.target) && (sentence.gloss[glossLang] ?? '') !== '')
        .map((sentence) => bankTask({ sentence, recordKey: word.itemKey })),
    ),
  );
  return banked.flat().filter((task) => isUsable(task.item.id));
}

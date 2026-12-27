/** A solved exercise as it stands on the page: the whole sentence, with the answer in ink. */
import type { MarkedPart } from '#app/lib/lang';
import { expand } from '#app/lib/tutor/check/expand';
import type { Lang } from '#app/lib/lang';
import type { SentenceAuthor } from '#app/lib/tutor/types';
import { pickGloss, type LearnerSetup, type ShownGloss } from '../learner/learner-setup';
import { recordKeyOf, type Task, type WordView } from './task';
import { splitGap } from './word-view';

/**
 * 'right' and 'missed' are this one answer. The card can say less: one miss among several answers of a rule
 * does not reset the rule. 'judged': the learner said it is right. 'repeat': it was missed earlier in this session.
 */
export type LineStatus = 'right' | 'missed' | 'judged' | 'repeat';

export interface WrittenLine {
  id: string;
  itemKey: string;
  parts: MarkedPart[];
  gloss: ShownGloss | null;
  status: LineStatus;
  /** Who wrote the two texts of the line. Empty unless it is a sentence of the bank. */
  authors: SentenceAuthor[];
}

export function wordWithArticle({ article, lemma }: Pick<WordView, 'article' | 'lemma'>): string {
  return article === null ? lemma : `${article} ${lemma}`;
}

/** The model answer of a task: what stands on the page after a miss. */
export function rightAnswerOf(task: Task, lang: Lang): string {
  if (task.kind === 'rule' || task.kind === 'topic') return '';
  if (task.kind !== 'exercise') return wordWithArticle(task.word);
  const [first = ''] = task.item.accepted;
  return expand(first, lang)[0] ?? first;
}

function partsOf(task: Task, answer: string): MarkedPart[] {
  const item = task.kind === 'exercise' ? task.item : null;
  if (item?.type !== 'gap' && item?.type !== 'choose') return [{ text: answer, inked: true }];
  const { before, after } = splitGap(item.sentence);
  return [
    { text: before, inked: false },
    { text: answer, inked: true },
    { text: after, inked: false },
  ].filter((part) => part.text !== '');
}

/** The names that belong to what stands on the page now. The author of the answer comes with the answer. */
export function authorsOf(
  task: Task,
  { glossLang, isAnswered }: { glossLang: Lang | null; isAnswered: boolean },
): SentenceAuthor[] {
  if (task.kind !== 'exercise' || task.credit === undefined) return [];
  const { target, gloss } = task.credit;
  const asked = glossLang === null ? undefined : gloss[glossLang];
  return [...(asked === undefined ? [] : [asked]), ...(isAnswered ? [target] : [])];
}

export interface LineInput {
  id: string;
  task: Task;
  answer: string;
  status: LineStatus;
  setup: Pick<LearnerSetup, 'glossLang'>;
}

/** null for a rule or a new word: they are read, not written. */
export function writtenLine({ id, task, answer, status, setup }: LineInput): WrittenLine | null {
  const itemKey = recordKeyOf(task);
  if (itemKey === null || task.kind === 'rule' || task.kind === 'topic') return null;
  const own = task.kind === 'exercise' ? pickGloss(task.item.gloss, setup) : task.word.gloss;
  const authors = authorsOf(task, { glossLang: own?.lang ?? null, isAnswered: true });
  return { id, itemKey, parts: partsOf(task, answer), gloss: own ?? task.word?.gloss ?? null, status, authors };
}

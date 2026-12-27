/** What a step of the plan becomes on the page. */
import type { LangNote } from '#app/lib/dictionary/contracts';
import type { ExerciseItem, GapItem, RecallKey, SentenceCredit, Step, StepReason, Unit } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup, ShownGloss } from '../learner/learner-setup';
import { ownCourseOf, setupForCourse } from '../own/own-courses';

/** The sentence a word was opened in, with the word as it stands there. */
export interface WordContext {
  before: string;
  form: string;
  after: string;
  gloss: ShownGloss | null;
}

export interface WordView {
  itemKey: string;
  lemma: string;
  article: string | null;
  /** null when the meaning came from an imported dictionary of another device. */
  gloss: ShownGloss | null;
  /** Tells two words with the same meaning apart: "for a door". */
  hint: string | null;
  /** What the learned language does with the word. It can hold the answer, so only a card that shows the word shows it. */
  notes?: LangNote[];
  /** The meaning came from the translation engine, and the page says so. */
  isMachineGuess: boolean;
  key: RecallKey;
  context: WordContext | null;
}

export type Task =
  | { kind: 'rule'; unit: Unit; form: 'full' | 'recap' }
  /** In the lesson of the week: the rule in short, before its exercises. */
  | { kind: 'topic'; unit: Unit; n: number; total: number }
  | { kind: 'meet'; word: WordView }
  /** See the word, think of the meaning, turn the card, judge yourself. */
  | { kind: 'flip'; word: WordView }
  /** See the meaning, write the word. */
  | { kind: 'recall'; word: WordView }
  | {
      kind: 'exercise';
      item: ExerciseItem;
      /** The item key the answer is recorded against. */
      recordKey: string;
      /** null for a sentence of the learner's own or of the sentence bank. */
      unit: Unit | null;
      /** The word of an own gap sentence, whose meaning is part of the question. */
      word: WordView | null;
      /** Only for a sentence of the bank. */
      credit?: SentenceCredit;
    };

export type ExerciseTask = Extract<Task, { kind: 'exercise' }>;
export type WordTask = Extract<Task, { kind: 'recall' }>;

/** Why a line is on the page. The lesson of the week is no part of a plan, so the planner knows no reason for it. */
export type LineReason = StepReason | { kind: 'week' };

/** One line of the page that is still to be written. */
export interface Entry {
  id: string;
  task: Task;
  /** The step of the plan that the line stands for. null in a talk and in the lesson of the week, which have no plan. */
  step: Step | null;
  reason: LineReason | null;
  /** The repeat of a miss. It is recorded, and the schedule ignores it. */
  isRepeat: boolean;
}

/** null for a step that asks nothing. */
export function recordKeyOf(task: Task): string | null {
  if (task.kind === 'exercise') return task.recordKey;
  return task.kind === 'flip' || task.kind === 'recall' ? task.word.itemKey : null;
}

export function unitOf(task: Task): Unit | null {
  return task.kind === 'exercise' || task.kind === 'rule' || task.kind === 'topic' ? task.unit : null;
}

/** The languages one line is read in. A line of an own course is read in the language of that course. */
export function setupForTask<Setup extends Pick<LearnerSetup, 'glossLang'>>(
  task: Task,
  { content, setup }: { content: Pick<LanguageContent, 'own'>; setup: Setup },
): Setup {
  return setupForCourse(setup, ownCourseOf(content.own, unitOf(task)));
}
/** The learner writes the answer with the keyboard, letter by letter. */
export const isTyped = (task: Task): boolean =>
  task.kind === 'recall' || (task.kind === 'exercise' && task.item.type !== 'choose' && task.item.type !== 'order');

/** A gap in the learner's own sentence, built from the row and not from a pack. */
export function isOwnGap(task: Task): task is ExerciseTask & { item: GapItem } {
  return task.kind === 'exercise' && task.item.type === 'gap' && task.unit === null;
}

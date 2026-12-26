/** From the text of the field to the verdict on the page. Code decides, from the key of the exercise. */
import { checkRecall } from '#app/lib/tutor/check/check-recall';
import { readAnswer, type ReadAnswer } from '#app/lib/tutor/check/check-item';
import type { Lang } from '#app/lib/lang';
import { buildFeedback } from '#app/lib/tutor/feedback/build-feedback';
import type { CheckContext, CheckResult, Feedback, NudgeReason, Verdict } from '#app/lib/tutor/types';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { letterSlip, type LetterSlip } from './letter-slip';
import { isTyped, unitOf, type ExerciseTask, type WordTask } from './task';
import { rightAnswerOf } from './written-line';

/** A line that takes a written or a chosen answer. */
export type AnswerTask = ExerciseTask | WordTask;

export interface AnswerSources {
  content: LanguageContent;
  setup: Pick<LearnerSetup, 'explainIn'>;
}

export type Checked =
  | { kind: 'nudge'; reason: NudgeReason }
  | {
      kind: 'verdict';
      verdict: Verdict;
      feedback: Feedback;
      /** The word was right and nobody checked its article. The page must not make it look checked. */
      isArticleUnchecked: boolean;
      /** The letters that are different, when that is all there is to say. The feedback then holds no rule. */
      letters: LetterSlip | null;
    };

const wordCount = (text: string): number => text.trim().split(/\s+/u).length;

/** The engine says it of a synonym. Of a word without a known article it takes any article, so that is seen here. */
function hasUncheckedArticle(
  task: AnswerTask,
  { result, feedback, lang }: { result: Extract<CheckResult, { kind: 'verdict' }>; feedback: Feedback; lang: Lang },
): boolean {
  if (task.kind !== 'recall' || result.verdict.kind !== 'correct') return false;
  if (result.isArticleUnchecked === true) return true;
  const hasArticles = lang === 'de' || lang === 'es';
  return hasArticles && task.word.article === null && wordCount(feedback.given) > wordCount(feedback.right);
}

function readTask(task: AnswerTask, typed: string, context: CheckContext): ReadAnswer {
  if (task.kind === 'exercise') return readAnswer({ item: task.item, typed, context });
  return { written: typed, result: checkRecall(task.word.key, typed, context) };
}

function feedbackFor(
  task: AnswerTask,
  answer: { verdict: Verdict; closest: string; written: string },
  { content, setup }: AnswerSources,
): Feedback {
  return buildFeedback({
    result: { kind: 'verdict', verdict: answer.verdict, closest: answer.closest },
    typed: answer.written,
    lang: content.lang,
    explainIn: setup.explainIn,
    tags: content.tags,
    unit: unitOf(task),
    why: task.kind === 'exercise' ? (task.item.why ?? null) : null,
  });
}

/** The dictionary form that the exercise prints or asks for. null where it does not say. */
function baseOf(task: AnswerTask): string | null {
  if (task.kind === 'recall') return task.word.lemma;
  const { item, word } = task;
  if (item.type === 'form') return item.lemma;
  if (item.type !== 'gap' || item.open === true) return null;
  return item.cue ?? word?.lemma ?? null;
}

/** For a letter slip, and for a miss that has no name of its own. Never where the marks are what is asked. */
function lettersOf(
  task: AnswerTask,
  { verdict, feedback, content }: { verdict: Verdict; feedback: Feedback; content: LanguageContent },
): LetterSlip | null {
  const isStrict = task.kind === 'exercise' && task.item.strict === true;
  const isForgiven = verdict.kind === 'correct' && verdict.slip === 'letter';
  const isUnnamedMiss = verdict.kind === 'miss' && verdict.errorTag === null;
  if (!(isForgiven || isUnnamedMiss) || isStrict || !isTyped(task)) return null;
  const { lang, knownForms, wordOf } = content;
  return letterSlip({
    typed: feedback.given,
    right: feedback.right,
    lang,
    base: baseOf(task),
    isBaseForm: (word) => wordOf(word) !== null,
    knownForms,
    isForgiven,
  });
}

export function checkAnswer(
  task: AnswerTask,
  { typed, isNudged }: { typed: string; isNudged: boolean },
  sources: AnswerSources,
): Checked {
  const { content } = sources;
  const { written, result } = readTask(task, typed, {
    lang: content.lang,
    knownForms: content.knownForms,
    isBaseForm: (word) => content.wordOf(word) !== null,
    base: baseOf(task),
    nudged: isNudged,
  });
  if (result.kind === 'nudge') return result;
  const feedback = feedbackFor(task, { ...result, written }, sources);
  const isArticleUnchecked = hasUncheckedArticle(task, { result, feedback, lang: content.lang });
  const letters = lettersOf(task, { verdict: result.verdict, feedback, content });
  // The learner knew the word, so the rule of the unit would explain a mistake that nobody made.
  const said = letters === null ? feedback : { ...feedback, say: null, note: null, linkToRule: false };
  return { kind: 'verdict', verdict: result.verdict, feedback: said, isArticleUnchecked, letters };
}

/** "Show me": the answer without an answer. It counts as a miss, and nothing is said about what was typed. */
export function revealAnswer(task: AnswerTask, sources: AnswerSources): Feedback {
  return feedbackFor(
    task,
    { verdict: { kind: 'miss', errorTag: null }, closest: rightAnswerOf(task, sources.content.lang), written: '' },
    sources,
  );
}

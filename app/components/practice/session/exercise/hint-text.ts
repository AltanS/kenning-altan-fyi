import type { TFunction } from 'i18next';

import type { ExplainLang, Lang } from '#app/lib/lang';
import { ruleHint, wordHint } from '#app/lib/tutor/exercise/hint';
import type { AnswerTask } from '../check-answer';
import { isOwnGap } from '../task';
import { rightAnswerOf } from '../written-line';

/** The help before the answer: the short rule for a form, the first letter for a word, the first word for a sentence. */
export function hintText(
  task: AnswerTask,
  { lang, explainIn, t }: { lang: Lang; explainIn: ExplainLang; t: TFunction<'session'> },
): string {
  if (task.kind === 'recall') {
    const { firstLetter, length } = wordHint(task.word.lemma);
    return t('hintWord', { letter: firstLetter, count: length });
  }
  const answer = rightAnswerOf(task, lang);
  // The first letter of the learner's own gap is on the page already.
  if (isOwnGap(task)) return t('hintLength', { count: wordHint(answer).length });
  if (task.unit !== null && task.item.type !== 'order' && task.item.type !== 'translate')
    return ruleHint(task.unit, explainIn);
  return t('hintFirst', { letter: answer.split(' ')[0] ?? '' });
}

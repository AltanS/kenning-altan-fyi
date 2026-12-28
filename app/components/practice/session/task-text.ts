/**
 * What to do, and in which language: "Write the word in Turkish". Two languages are on the page, so a line that asks
 * for words names the one it wants.
 */
import type { TFunction } from 'i18next';

import type { Lang } from '#app/lib/lang';
import { resolveAnswerMode } from '#app/lib/tutor/exercise/answer-mode';
import type { ExerciseItem } from '#app/lib/tutor/types';
import { languageName } from '../text/language-name';
import type { Task } from './task';
import { isGapAll } from './word-view';

export interface TaskTextOptions {
  /** The learned language. */
  lang: Lang;
  uiLanguage: string;
  t: TFunction<'session'>;
}

function itemText(item: ExerciseItem, { lang, uiLanguage, t }: TaskTextOptions): string {
  const language = languageName(lang, uiLanguage);
  if (item.type === 'choose' && isGapAll(item.sentence)) return t('chooseSentence', { language });
  // With the stem printed before the field, only the rest of the word is missing.
  const isWholeWord = item.type === 'gap' && resolveAnswerMode(item, lang).mode !== 'ending';
  return isWholeWord ? t('gapWord', { language }) : t(item.type, { language });
}

export function taskText(task: Task, options: TaskTextOptions): string {
  const { lang, uiLanguage, t } = options;
  const language = languageName(lang, uiLanguage);
  switch (task.kind) {
    case 'rule':
      return t(task.form === 'full' ? 'ruleNew' : 'ruleRecap');
    case 'topic':
      return t('tutor:week.title');
    case 'recall':
      return t(task.word.article === null ? 'recall' : 'recallArticle', { language });
    case 'meet':
    case 'flip':
      return t(task.kind, { language });
    case 'exercise':
      return itemText(task.item, options);
  }
}

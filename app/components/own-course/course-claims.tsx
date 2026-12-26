/**
 * Who wrote a course, what was checked and who read it: one paragraph, the same everywhere. It comes from what
 * the course says about itself, except for the reader of it.
 */
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { modelName } from '#app/lib/own-course/model-choice';
import { courseCounts, PASTED_MODEL } from '#app/lib/shared-courses/course-facts';
import { formatDay } from '#app/lib/shared-courses/format-day';

export interface CourseClaimsProps {
  course: OwnCourse;
  /** The fluent person who read this version, or null. For a shared course it is the server's word, not the file's. */
  readBy: string | null;
}

export function CourseClaims({ course, readBy }: CourseClaimsProps) {
  const { t, i18n } = useTranslation('own');
  const { madeBy, checked, lang, rough } = course;
  const day = formatDay(madeBy.day, { uiLanguage: i18n.language, withYear: true });
  /** What a pasted course or a file says about its writer is only a claim, and is called one. */
  function writtenSentence(): string {
    const isClaim = madeBy.how !== 'run';
    if (madeBy.advanced === PASTED_MODEL) return t(isClaim ? 'writtenByChatFile' : 'writtenByChat', { day });
    return t(isClaim ? 'writtenByFile' : 'writtenBy', { model: modelName(madeBy.advanced), day });
  }

  const sentences = [
    writtenSentence(),
    checked.checks.includes('code') ? t('checkedByCode') : null,
    madeBy.fast === null || !checked.checks.includes('solved') ?
      t('noSecondModel')
    : t('solvedBy', { model: modelName(madeBy.fast), solved: checked.solvedBlind, total: courseCounts(course).items }),
    checked.checks.includes('wrong-answers') ? t('checkedWrong') : null,
    checked.changed > 0 ? t('stepChanged', { changed: checked.changed }) : null,
    checked.keptAgainst > 0 ? t('keptAgainst', { count: checked.keptAgainst }) : null,
    readBy === null ? t('readByNobody') : t('readBy', { name: readBy, language: languageName(lang, i18n.language) }),
    rough ? t('rough') : null,
  ];
  return <p className="mt-3 text-sm break-words">{sentences.filter((sentence) => sentence !== null).join(' ')}</p>;
}

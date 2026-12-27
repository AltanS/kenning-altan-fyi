/**
 * Who wrote a course, what was checked and who read it: one paragraph, the same everywhere. It comes from what
 * the course says about itself, except for the reader of it and the mark for rough words.
 */
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { solvedWords, writtenWords } from '#app/components/shared-courses/writer-words';
import { courseCounts } from '#app/lib/shared-courses/course-facts';
import { formatDay } from '#app/lib/shared-courses/format-day';

export interface CourseClaimsProps {
  course: OwnCourse;
  /** This device made it. What any other course says about its writer is only its own word. */
  isMadeHere: boolean;
  /**
   * The fluent person who read this version, or null when nobody has. For a shared course it is the server's word, not
   * the file's. Without it nothing is said, because this device does not know.
   */
  readBy?: string | null;
  /** Has rough words. For a shared course it is the server's word too, where the owner can add the mark. */
  rough: boolean;
}

/** The places of the parts that hold exercises whose check did not finish, as the learner counts them. */
function unfinishedParts({ parts, checked }: OwnCourse): string[] {
  return parts.flatMap(({ id }, at) => (checked.unfinished.includes(id) ? [String(at + 1)] : []));
}

export function CourseClaims({ course, isMadeHere, readBy, rough }: CourseClaimsProps) {
  const { t, i18n } = useTranslation(['own', 'tutor']);
  const { madeBy, checked, lang } = course;
  const unfinished = unfinishedParts(course);
  const day = formatDay(madeBy.day, { uiLanguage: i18n.language, withYear: true });
  const writer = madeBy.advanced;
  const solver = checked.checks.includes('solved') ? madeBy.fast : null;

  const sentences = [
    // A pasted answer, a file and a course by others can claim any model, so that is called a claim.
    writtenWords({ writer, day, isClaim: !isMadeHere || madeBy.how !== 'run' }, t),
    checked.checks.includes('code') ? t('checkedByCode') : null,
    solver === null ?
      t('noSecondModel')
    : solvedWords({ writer, solver, solved: checked.solvedBlind, total: courseCounts(course).items }, t),
    checked.checks.includes('wrong-answers') ? t('checkedWrong') : null,
    checked.checks.includes('read') ? t('checkedRead') : null,
    checked.changed > 0 ? t('stepChanged', { changed: checked.changed }) : null,
    checked.keptAgainst > 0 ? t('keptAgainst', { count: checked.keptAgainst }) : null,
    unfinished.length > 0 ? t('unfinished', { count: unfinished.length, parts: new Intl.ListFormat(i18n.language).format(unfinished) }) : null,
    readBy === null ? t('readByNobody') : null,
    readBy ? t('readBy', { name: readBy, language: languageName(lang, i18n.language) }) : null,
    rough ? t('rough') : null,
  ];
  return <p className="mt-3 text-sm break-words">{sentences.filter((sentence) => sentence !== null).join(' ')}</p>;
}

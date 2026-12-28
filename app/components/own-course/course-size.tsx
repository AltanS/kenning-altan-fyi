/** One line about a course: its language, its level, how much it holds and what it is explained in. */
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { OwnCourse } from '#app/lib/own-course/format';

export interface CourseSizeProps extends Pick<OwnCourse, 'lang' | 'level' | 'explainIn'> {
  parts: number;
  exercises: number;
}

export function CourseSize({ lang, level, explainIn, parts, exercises }: CourseSizeProps) {
  const { t, i18n } = useTranslation('own');
  const nameOf = (code: OwnCourse['lang']): string => languageName(code, i18n.language);
  return (
    <span className="tabular-nums">
      {t('courseSize', { language: nameOf(lang), level, count: parts, items: exercises, explained: nameOf(explainIn) })}
    </span>
  );
}

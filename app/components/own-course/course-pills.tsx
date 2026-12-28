/** What a course is, at a glance: its language, its level, how much it holds and what it is explained in. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import type { OwnCourse } from '#app/lib/own-course/format';
import { cn } from '#app/lib/utils';
import { LangPill, Pill } from './pill';

export interface CoursePillsProps extends Pick<OwnCourse, 'lang' | 'level' | 'explainIn'> {
  parts: number;
  exercises: number;
  className?: string;
  /** More pills, after the level. */
  children?: ReactNode;
}

export function CoursePills({ lang, level, explainIn, parts, exercises, className, children }: CoursePillsProps) {
  const { t, i18n } = useTranslation('own');
  return (
    <div className={cn('flex flex-wrap items-center gap-x-2 gap-y-1.5', className)}>
      <LangPill lang={lang} />
      <Pill tone="neutral" className="text-foreground">
        {level}
      </Pill>
      {children}
      <span className="basis-full text-sm text-muted-foreground tabular-nums">
        {t('courseSize', { count: parts, items: exercises, explained: languageName(explainIn, i18n.language) })}
      </span>
    </div>
  );
}
